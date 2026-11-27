import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import { BRICK_CATALOG, getBrickSchemas, searchBricks } from '@brick/bricks/catalog';
import {
  BrickCategorySchema,
  BUILTIN_ART_TOKENS,
  PageDocumentSchema,
  THEME_PRESETS,
  validatePageDocument,
} from '@brick/spec';
import {
  getBrickSpecDocument,
  publishBrickComponentToServer,
  scaffoldBrickComponent,
  validateBrickComponent,
} from './tools/author.js';

/**
 * Thin Brick MCP Server adapter exposing both:
 * 1) Builder discovery tools (search_bricks, get_brick_schemas, get_theme_tokens, validate_page_document)
 * 2) Component authoring & compliance gate tools (get_brick_spec, scaffold_brick_component, validate_brick_component)
 */
export function createBrickMcpServer(workspaceRoot?: string) {
  const server = new McpServer({
    name: 'brick-mcp-server',
    version: '0.0.1',
  });

  // --- Builder / Discovery Side ---
  server.tool(
    'search_bricks',
    '按营销场景、关键词或终端类型检索 Brick 物料库中的可用积木摘要（避免上下文溢出）',
    {
      query: z.string().optional().describe('关键词，如：倒计时、优惠券、商品、留资表单、评价'),
      category: BrickCategorySchema.optional().describe('按积木类别过滤'),
      viewport: z.enum(['h5', 'pc']).optional().describe('目标终端'),
      includeLayout: z.boolean().optional().describe('是否包含布局容器积木'),
    },
    async (args) => {
      const results = searchBricks(args);
      return {
        content: [{ type: 'text', text: JSON.stringify(results, null, 2) }],
      };
    },
  );

  server.tool(
    'get_brick_schemas',
    '批量获取指定积木的完整 JSON Schema 与默认 Mock Props，供建站 Agent 精准生成合规配置',
    {
      names: z.array(z.string()).min(1).describe('积木名称数组，如 ["HeroPromo", "ProductShowcase"]'),
    },
    async ({ names }) => {
      const schemas = getBrickSchemas(names);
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
    '对完整页面 PageDocument JSON 执行两层校验（Layer 1 Zod 结构 + Layer 2 营销语义守卫）',
    {
      document: z.record(z.unknown()).describe('待校验的 PageDocument JSON 对象'),
    },
    async ({ document }) => {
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
      const report = validatePageDocument(parsed.data, BRICK_CATALOG);
      return {
        content: [{ type: 'text', text: JSON.stringify(report, null, 2) }],
      };
    },
  );

  // --- Authoring / External AI Component Design Side ---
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
    '根据组件名与营销场景一键生成符合 Brick 规范的 schema.ts 与 index.tsx 标准脚手架代码',
    {
      name: z.string().min(2).describe('大驼峰组件英文名，如 FlashSaleCard'),
      label: z.string().min(2).describe('面向商家的中文名称，如 闪购爆品卡'),
      category: BrickCategorySchema.describe('所属营销类别'),
      description: z.string().min(4).describe('一句话场景描述'),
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
    '对自定义积木源码运行 AST 依赖白名单 + 安全沙箱审计 + Oxlint 校验 + 隔离 Schema 提取 + esbuild/Tailwind v4 预编译，不通过时返回精准错误供 AI 自愈修复',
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

  return server;
}
