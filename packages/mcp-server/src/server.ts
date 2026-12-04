import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import {
  BrickCategorySchema,
  BUILTIN_ART_TOKENS,
  DeployProviderIdSchema,
  extractSiteRouteEdges,
  normalizePageSlug,
  PageDocumentSchema,
  SiteDocumentSchema,
  THEME_PRESETS,
  validatePageDocument,
} from '@brick/spec';
import {
  getLiveBrickSchemas,
  resolveLiveCatalog,
  searchLiveBricks,
} from './catalog-loader.js';
import {
  deleteCustomBrickOnServer,
  deployPageDocumentOnServer,
  getBrickSpecDocument,
  listCustomBricksFromServer,
  preflightPageDocumentOnServer,
  publishBrickComponentToServer,
  rollbackCustomBrickOnServer,
  scaffoldBrickComponent,
  validateBrickComponent,
} from './tools/author.js';

/**
 * Brick MCP Server exposing the full end-to-end closed loop:
 * 1) Live Builder Discovery (search_bricks, get_brick_schemas, get_theme_tokens, validate_page_document)
 *    — dynamically federating built-in bricks + live published custom bricks from Brick Server
 * 2) Component Authoring & Lifecycle (get_brick_spec, scaffold_brick_component, validate_brick_component,
 *    publish_brick_component, list_custom_bricks, rollback_custom_brick, delete_custom_brick)
 * 3) Preflight & Deployment (preflight_page_document, deploy_page_document)
 */
export function createBrickMcpServer(workspaceRoot?: string) {
  const server = new McpServer({
    name: 'brick-mcp-server',
    version: '0.0.5',
  });

  // --- 1. Builder / Live Discovery Side ---
  server.tool(
    'search_bricks',
    '按营销场景、关键词或终端类型检索 Brick 物料库（自动融合内置积木与本地已发布的自定义积木）',
    {
      query: z.string().optional().describe('关键词，如：倒计时、优惠券、商品、留资表单、评价'),
      category: BrickCategorySchema.optional().describe('按积木类别过滤'),
      viewport: z.enum(['h5', 'pc']).optional().describe('目标终端'),
      includeLayout: z.boolean().optional().describe('是否包含布局容器积木'),
      serverUrl: z.string().optional().describe('可选 Brick Server 地址，默认取 BRICK_SERVER_URL 或 http://127.0.0.1:8787'),
    },
    async ({ serverUrl, ...searchArgs }) => {
      const results = await searchLiveBricks(searchArgs, serverUrl);
      return {
        content: [{ type: 'text', text: JSON.stringify(results, null, 2) }],
      };
    },
  );

  server.tool(
    'get_brick_schemas',
    '批量获取指定积木（含已发布的自定义积木）的完整 JSON Schema 与默认 Mock Props，供建站 Agent 精准生成合规配置',
    {
      names: z.array(z.string()).min(1).describe('积木名称数组，如 ["HeroPromo", "ProductShowcase"]'),
      serverUrl: z.string().optional().describe('可选 Brick Server 地址'),
    },
    async ({ names, serverUrl }) => {
      const schemas = await getLiveBrickSchemas(names, serverUrl);
      return {
        content: [{ type: 'text', text: JSON.stringify(schemas, null, 2) }],
      };
    },
  );

  server.tool(
    'get_theme_tokens',
    '获取 Brick 品牌主题 Token 规范、预设营销风格包和内置可控视觉素材令牌',
    {},
    async () => {
      return {
        content: [
          {
            type: 'text',
            text: JSON.stringify(
              {
                presets: THEME_PRESETS,
                cssVariables: [
                  '--brick-primary',
                  '--brick-primary-hover',
                  '--brick-on-primary',
                  '--brick-primary-tint',
                  '--brick-accent',
                  '--brick-surface',
                  '--brick-surface-elevated',
                  '--brick-border',
                  '--brick-text',
                  '--brick-text-muted',
                  '--brick-radius',
                  '--brick-radius-lg',
                  '--brick-font-display',
                  '--brick-font-body',
                ],
                builtinArtTokens: BUILTIN_ART_TOKENS,
              },
              null,
              2,
            ),
          },
        ],
      };
    },
  );

  server.tool(
    'validate_page_document',
    '对完整页面 PageDocument JSON 执行两层校验（Layer 1 Zod 结构 + Layer 2 营销语义守卫，自动识别已发布的自定义积木）',
    {
      document: z.record(z.unknown()).describe('待校验的 PageDocument JSON 对象'),
      serverUrl: z.string().optional().describe('可选 Brick Server 地址，用于拉取实时自定义积木目录'),
    },
    async ({ document, serverUrl }) => {
      const parsed = PageDocumentSchema.safeParse(document);
      if (!parsed.success) {
        return {
          content: [
            {
              type: 'text',
              text: JSON.stringify({ valid: false, errors: parsed.error.issues }, null, 2),
            },
          ],
        };
      }
      const catalog = await resolveLiveCatalog(serverUrl);
      const report = validatePageDocument(parsed.data, catalog.entries);
      return {
        content: [
          {
            type: 'text',
            text: JSON.stringify(
              {
                ...report,
                catalogInfo: {
                  totalBricks: catalog.entries.length,
                  customBricksLoaded: catalog.customCount,
                  serverReachable: catalog.serverReachable,
                },
              },
              null,
              2,
            ),
          },
        ],
      };
    },
  );

  server.tool(
    'validate_site_document',
    '对多页面站点 SiteDocument v2.0 执行全站 Schema 校验、逐页营销语义校验与多页路由拓扑检查（重复 slug、死链、目标模块缺失、孤儿页）',
    {
      site: z.record(z.unknown()).describe('待校验的 SiteDocument v2.0 JSON 对象'),
      serverUrl: z.string().optional().describe('可选 Brick Server 地址，用于拉取实时自定义积木目录'),
    },
    async ({ site, serverUrl }) => {
      const parsed = SiteDocumentSchema.safeParse(site);
      if (!parsed.success) {
        return {
          content: [
            {
              type: 'text',
              text: JSON.stringify({ valid: false, errors: parsed.error.issues }, null, 2),
            },
          ],
        };
      }
      const catalog = await resolveLiveCatalog(serverUrl);
      const siteDoc = parsed.data;
      const pageReports = siteDoc.pages.map((page) => ({
        pageId: page.id,
        slug: page.slug,
        title: page.title,
        ...validatePageDocument(page.document, catalog.entries),
      }));

      const slugMap = new Map<string, string[]>();
      for (const p of siteDoc.pages) {
        const norm = normalizePageSlug(p.slug, p.id === siteDoc.homePageId || p.isHome).toLowerCase();
        const arr = slugMap.get(norm) ?? [];
        arr.push(p.id);
        slugMap.set(norm, arr);
      }
      const duplicateSlugs = Array.from(slugMap.entries())
        .filter(([, ids]) => ids.length > 1)
        .map(([slug, pageIds]) => ({ slug, pageIds }));

      const edges = extractSiteRouteEdges(siteDoc);
      const brokenEdges = edges.filter((e) => e.broken);
      const brokenBlockEdges = edges.filter((e) => !e.broken && e.brokenBlock);
      const incoming = new Set(
        edges
          .filter((e) => !e.broken && !e.samePage && e.sourcePageId !== e.targetPageId)
          .map((e) => e.targetPageId),
      );
      const orphanPages =
        siteDoc.pages.length > 1
          ? siteDoc.pages
              .filter((p) => p.id !== siteDoc.homePageId && !p.isHome && !incoming.has(p.id))
              .map((p) => ({ pageId: p.id, slug: p.slug, title: p.title }))
          : [];

      const valid =
        pageReports.every((r) => r.valid) &&
        duplicateSlugs.length === 0 &&
        brokenEdges.length === 0;

      return {
        content: [
          {
            type: 'text',
            text: JSON.stringify(
              {
                valid,
                pageCount: siteDoc.pages.length,
                edgeCount: edges.length,
                duplicateSlugs,
                brokenEdges,
                brokenBlockEdges,
                orphanPages,
                pageReports,
                catalogInfo: {
                  totalBricks: catalog.entries.length,
                  customBricksLoaded: catalog.customCount,
                  serverReachable: catalog.serverReachable,
                },
              },
              null,
              2,
            ),
          },
        ],
      };
    },
  );

  // --- 2. Authoring / Custom Component Lifecycle Side ---
  server.tool(
    'get_brick_spec',
    '获取 Brick 自定义营销积木开发规范（文件约定、依赖白名单、CSS Token 约束与安全红线），指导外部 AI 编写合规组件',
    {},
    async () => {
      return {
        content: [{ type: 'text', text: getBrickSpecDocument() }],
      };
    },
  );

  server.tool(
    'scaffold_brick_component',
    '根据组件名与营销场景一键生成符合 Brick 规范的 schema.ts 与 index.tsx 标准脚手架代码（支持 basic 与 interactive Base UI 模板）',
    {
      name: z.string().min(2).describe('大驼峰组件英文名，如 FlashSaleCard'),
      label: z.string().min(1).describe('面向商家的中文名称，如 闪购爆品卡'),
      category: BrickCategorySchema.describe('所属营销类别'),
      description: z.string().min(2).describe('一句话场景描述'),
      preset: z
        .enum(['basic', 'interactive'])
        .optional()
        .describe('模板预设：basic（精简营销卡片）或 interactive（含 Base UI Dialog + CVA + twMerge 互动模块）'),
    },
    async (args) => {
      const result = scaffoldBrickComponent(args);
      return {
        content: [{ type: 'text', text: JSON.stringify(result, null, 2) }],
      };
    },
  );

  server.tool(
    'validate_brick_component',
    '对自定义积木源码运行 AST 依赖白名单 + 安全沙箱审计 + TypeScript 类型检查 + Oxlint 校验 + 隔离 Schema 提取 + esbuild/Tailwind v4 预编译',
    {
      schemaSource: z.string().min(10).describe('schema.ts 源码内容'),
      componentSource: z.string().min(10).describe('index.tsx 源码内容'),
    },
    async ({ schemaSource, componentSource }) => {
      const result = await validateBrickComponent({
        schemaSource,
        componentSource,
        workspaceRoot,
      });
      return {
        content: [{ type: 'text', text: JSON.stringify(result, null, 2) }],
      };
    },
  );

  server.tool(
    'publish_brick_component',
    '将通过合规校验与编译的自定义 React/TSX 积木发布新版本到本地 Brick Studio 组件库，立即可在画布、纯预览与发布上线中使用',
    {
      schemaSource: z.string().min(10).describe('schema.ts 源码内容'),
      componentSource: z.string().min(10).describe('index.tsx 源码内容'),
      version: z.string().optional().describe('可选 SemVer 版本号如 1.0.0，留空自动递增'),
      changelog: z.string().optional().describe('本次版本更新说明'),
      serverUrl: z.string().optional().describe('可选 Brick Server 地址，默认 http://127.0.0.1:8787'),
    },
    async (args) => {
      const result = await publishBrickComponentToServer({
        ...args,
        workspaceRoot,
      });
      return {
        content: [{ type: 'text', text: JSON.stringify(result, null, 2) }],
      };
    },
  );

  server.tool(
    'list_custom_bricks',
    '列出当前 Brick Studio 组件库中所有已发布的自定义积木及其版本历史',
    {
      serverUrl: z.string().optional().describe('可选 Brick Server 地址'),
    },
    async ({ serverUrl }) => {
      const result = await listCustomBricksFromServer({ serverUrl });
      return {
        content: [{ type: 'text', text: JSON.stringify(result, null, 2) }],
      };
    },
  );

  server.tool(
    'rollback_custom_brick',
    '将指定源码自定义积木原子回滚到历史 SemVer 版本',
    {
      name: z.string().min(2).describe('大驼峰组件英文名，如 FlashSaleCard'),
      version: z.string().regex(/^\d+\.\d+\.\d+$/, '版本号需为 SemVer 格式如 1.0.0').describe('目标历史版本号'),
      serverUrl: z.string().optional().describe('可选 Brick Server 地址'),
    },
    async (args) => {
      const result = await rollbackCustomBrickOnServer(args);
      return {
        content: [{ type: 'text', text: JSON.stringify(result, null, 2) }],
      };
    },
  );

  server.tool(
    'delete_custom_brick',
    '从 Brick Studio 组件库中删除指定的自定义积木（支持传入组件 ID 或大驼峰英文名）',
    {
      idOrName: z.string().min(1).describe('自定义组件 ID 或大驼峰英文名'),
      serverUrl: z.string().optional().describe('可选 Brick Server 地址'),
    },
    async (args) => {
      const result = await deleteCustomBrickOnServer(args);
      return {
        content: [{ type: 'text', text: JSON.stringify(result, null, 2) }],
      };
    },
  );

  // --- 3. Preflight & Multi-Cloud Deploy Side ---
  server.tool(
    'preflight_page_document',
    '对单页 PageDocument 或多页 SiteDocument v2.0 执行上线前 5 维度自动体检（Schema/自定义组件、多页路由与死链/孤儿页、素材外链可达性、多协议 API 连通性、H5/WCAG 对比度）',
    {
      document: z.record(z.unknown()).optional().describe('待体检的单页 PageDocument JSON 对象（与 site 二选一）'),
      site: z.record(z.unknown()).optional().describe('待体检的多页 SiteDocument v2.0 JSON 对象（与 document 二选一）'),
      provider: DeployProviderIdSchema.optional().describe('目标托管渠道，默认 local'),
      serverUrl: z.string().optional().describe('可选 Brick Server 地址'),
    },
    async (args) => {
      const result = await preflightPageDocumentOnServer(args);
      return {
        content: [{ type: 'text', text: JSON.stringify(result, null, 2) }],
      };
    },
  );

  server.tool(
    'deploy_page_document',
    '将单页 PageDocument 或多页 SiteDocument v2.0 打包并一键发布上线至本地托管或已配置的云渠道（Cloudflare Pages / Vercel / Netlify / OSS/S3），返回在线 URL、短链与二维码地址',
    {
      document: z.record(z.unknown()).optional().describe('待发布的单页 PageDocument JSON 对象（与 site 二选一）'),
      site: z.record(z.unknown()).optional().describe('待发布的多页 SiteDocument v2.0 JSON 对象（与 document 二选一）'),
      provider: DeployProviderIdSchema.optional().describe('目标托管渠道，默认 local'),
      siteId: z.string().optional().describe('迭代更新已有站点时传入原 siteId'),
      slug: z.string().optional().describe('新建站点时的自定义短路径 slug'),
      note: z.string().max(120).optional().describe('本次发布版本说明'),
      allowWarnings: z.boolean().optional().describe('体检存在警告时是否允许继续发布，默认 true'),
      serverUrl: z.string().optional().describe('可选 Brick Server 地址'),
    },
    async (args) => {
      const result = await deployPageDocumentOnServer(args);
      return {
        content: [{ type: 'text', text: JSON.stringify(result, null, 2) }],
      };
    },
  );

  return server;
}
