import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { generateObject, streamText, tool } from 'ai';
import { z } from 'zod';
import { compileBrickComponent } from '@brick/compiler';
import {
  ApiResponseProtocolSchema,
  BrickApiBindingSchema,
  brickToJsonSchema,
  buildPageLinkUrl,
  ComponentClickInteractionSchema,
  ComponentPropMappingSchema,
  createDefaultPageApiConfig,
  createEmptyPageDocument,
  createEmptySitePage,
  createSitePageId,
  CustomApiAdapterSchema,
  ensureUniquePageSlug,
  FieldBindingSchema,
  flattenGoogleApiFields,
  getApiProtocolMeta,
  InteractionConditionSchema,
  InteractionRuleSchema,
  PAGE_BACK_LINK,
  sanitizeAndValidateBlock,
  ThemePresetIdSchema,
  type AgentRunRequest,
  type AgentStreamEvent,
  type BrickNode,
  type GoogleApiResponse,
  type PageApiConfig,
} from '@brick/spec';
import { resolveModel } from '../llm/gateway.js';
import { fetchAndValidateGoogleEndpoint } from '../routes/google-api.js';
import { getMergedCatalog, publishCodeBrickVersion, saveCustomBrick } from '../store/custom-bricks.js';
import { runBuildPagePipeline } from './build-page.js';
import { designCustomBrickWithAgent } from './design-brick.js';

const PATCH_WORKSPACE_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../../../..');

/**
 * Full-Page Autonomous Orchestration Agent:
 * Can inspect & mutate ANY block on the page, batch-recolor buttons/numbers, reorder/rebuild
 * the entire page, create & persist custom Brick-Spec components on the fly, AND inspect & bind
 * Google JSON Style Guide APIs + remote/local interaction rules!
 */
export async function runPatchPageAgent(
  req: AgentRunRequest,
  emit: (event: AgentStreamEvent) => void,
  signal: AbortSignal,
) {
  const startedAt = Date.now();
  const resolved = resolveModel('patcher', req.modelOverride);
  const { entries: initialEntries, map: initialMap } = await getMergedCatalog();

  // Mutable live state across multi-step tool execution within this turn
  const catalogEntries = [...initialEntries];
  const catalogMap = new Map(initialMap);
  const blockMap = new Map<string, BrickNode>(req.currentBlocks.map((b) => [b.id, b]));
  let activeDataSource: PageApiConfig = req.dataSource
    ? structuredClone(req.dataSource)
    : createDefaultPageApiConfig();
  let delegatedRebuild = false;

  emit({
    type: 'stage',
    stage: 'patching',
    message: req.selectedBlock
      ? `正在操作选中积木「${catalogMap.get(req.selectedBlock.type)?.meta.label ?? req.selectedBlock.type}」及整页配置…`
      : '正在分析整页搭建与配置指令…',
  });

  if (!resolved) {
    emit({
      type: 'assistant_text',
      delta: '当前未配置 API Key，请在 apps/agent-server/.env 中配置 DEEPSEEK_API_KEY 后重试。',
    });
    emit({
      type: 'done',
      mode: 'patch',
      usage: {
        provider: 'mock',
        model: 'none',
        inputTokens: 0,
        outputTokens: 0,
        latencyMs: Date.now() - startedAt,
        retries: 0,
      },
    });
    return;
  }

  let appliedOps = 0;
  let toolSeq = 0;
  const nextToolId = () => `tool-${Date.now()}-${++toolSeq}`;

  const outlineText = req.pageOutline
    .map((item, i) => `[${i}] id="${item.id}" type="${item.type}" (${item.label}) — ${item.summary}`)
    .join('\n');

  const selectedContext = req.selectedBlock
    ? `\n当前用户在画布上选中的积木：\nid="${req.selectedBlock.id}", type="${req.selectedBlock.type}"\n当前完整 props:\n${JSON.stringify(req.selectedBlock.props, null, 2)}`
    : '\n当前未锁定单个积木，你可以自由操作整页任意区块、全局主题、按钮/数字颜色、自定义组件及页面级 Google API 数据源。';

  const apiContext = activeDataSource.enabled
    ? `\n当前页面 API 数据源已启用：${activeDataSource.method} ${activeDataSource.endpoint}（协议=${activeDataSource.responseProtocol ?? 'auto'}，字段绑定 ${activeDataSource.fieldBindings.length} 条，本地规则 ${activeDataSource.localRules.length} 条，允许接口下发规则=${String(activeDataSource.allowRemoteRules)}）`
    : '\n当前页面尚未开启 API 数据源（内置示例：企业规范 /api/mock/enterprise-campaign?format=enterprise-code，REST /api/mock/enterprise-campaign?format=rest-plain，JSON:API /api/mock/enterprise-campaign?format=json-api，Google 协议 /api/mock/google-campaign?scenario=flash-sale | vip-launch | sold-out）。';

  const sitePagesContext =
    req.sitePages.length > 0
      ? `\n当前站点全部页面（共 ${req.sitePages.length} 页，当前编辑页 ID="${req.activePageId || req.sitePages[0]?.id}"）：\n${req.sitePages
          .map(
            (p) =>
              `- id="${p.id}" slug="${p.slug}" title="${p.title}"${p.isHome ? ' [首页]' : ''} (${p.blockCount}块)${
                p.blocks.length > 0
                  ? `: ${p.blocks.map((b) => `${b.id}(${b.type}:${b.summary})`).join(', ')}`
                  : ''
              }`,
          )
          .join('\n')}`
      : '';

  const currentTurnPrompt = `当前页面标题：${req.pageTitle}
当前页面描述：${req.pageDescription || '未填写'}
当前视口：${req.activeViewport}
当前品牌主题：brandName="${req.brandTheme.brandName}", preset="${req.brandTheme.preset}", seedHex="${req.brandTheme.seedHex}", mode="${req.brandTheme.mode}"${apiContext}${sitePagesContext}
当前页面积木大纲（共 ${req.pageOutline.length} 块）：
${outlineText || '（空页面）'}
${selectedContext}
${
  req.uploadedAssets.length > 0
    ? `\n用户上传图片令牌：${req.uploadedAssets.map((a) => `asset://${a.id}(${a.kind}: ${a.name})`).join('、')}`
    : ''
}
${
  req.merchantLinks.length > 0
    ? `\n用户配置的真实链接：${req.merchantLinks.map((l) => `${l.label}(${l.kind}): ${l.url}`).join('；')}`
    : ''
}

用户指令：${req.prompt}`;

  // Convert prior turns into bounded CoreMessage[] so multi-turn follow-ups preserve full memory
  const historyMessages: Array<{ role: 'user' | 'assistant'; content: string }> = (
    req.conversationHistory ?? []
  )
    .filter((m) => (m.role === 'user' || m.role === 'assistant') && m.content.trim().length > 0)
    .slice(-10)
    .map((m) => ({
      role: m.role,
      content: m.content.trim().slice(0, 1000),
    }));

  const result = streamText({
    model: resolved.model,
    abortSignal: signal,
    maxSteps: 10,
    temperature: 0.35,
    system: `你是 Brick Studio 全页自主搭建与编排 Agent。你拥有操作【整个页面】的完整权限，包括：
- 整页重搭（rebuild_entire_page）、增删改排任意积木（insert_block / replace_block / update_block_props / move_block / reorder_blocks / remove_block）；
- 查看任意区块当前属性（inspect_page_blocks）、查询物料规范（search_available_bricks / get_brick_schema）；
- 全页或单块精准调整按钮颜色与数字颜色（batch_update_colors 或 update_block_props 中的 buttonBgColor / buttonTextColor / numberColor）；
- 修改页面标题/分享摘要（update_page_meta）与品牌主题风格（update_brand_theme）；
- 多页面跨页操作：新增站点子页（add_site_subpage，自动同步现有页面顶部 SiteNavbar 导航避免孤儿页）、跨页修改任意按钮跳转目标（update_site_link_target，支持顶层字段与嵌套数组路径如 products[0].buyUrl / tiers[1].ctaUrl / links[2].linkUrl，目标支持 page://<pageId> / page://<pageId>#<blockId> / page://__back__ / #<blockId>）、统一切换全站所有页面主题（update_site_theme）；
- 按内部 Brick 规范定制声明式自定义组件（design_and_insert_custom_brick），或编写并编译真实 React/TSX + Shadcn/Base UI 源码型互动组件（author_code_brick）；
- 探测并配置页面级多协议动态 API 数据源（inspect_google_api / configure_page_api，支持 auto 自动识别、国内企业 code/msg/data、Google JSON、原生 REST、JSend、JSON:API、GraphQL 与 custom 自定义路径映射），或将任意单个组件直接关联到页面主 API / 组件专属业务接口（bind_component_api，支持数组列表映射、显隐条件与点击交互）。

执行规范：
1. 若用户希望从头搭建/彻底重构整页，调用 rebuild_entire_page。
2. 若用户要求修改全页所有按钮颜色或数字/价格颜色，优先调用 batch_update_colors（target="*"）。
3. 若用户要求给【某个具体组件】关联 API 数据，优先调用 bind_component_api 直接把 apiBinding 写入该组件属性！内建组件示例接口为 /api/mock/enterprise-campaign?format=enterprise-code&brick=<组件名> 或 /api/mock/google-brick?brick=<组件名>。
4. 若用户要求接入【全页级】API 数据，先调用 inspect_google_api 查看返回的字段与列表结构（支持任意公司接口规范），再调用 configure_page_api 完成绑定并启用。
5. 若用户需要简单版式定制组件，调用 design_and_insert_custom_brick；若明确需要复杂交互逻辑/弹窗/抽奖/标签切换等源码组件，调用 author_code_brick（支持自动编译诊断修复）。
6. 图片字段严禁编造外部 http/https 链接，只允许用户提供的 asset:// 或内置 art:// 令牌。
7. 工具执行完毕后，用 1-3 句清晰自然的中文向用户汇报已完成的整页改动。`,
    messages: [...historyMessages, { role: 'user', content: currentTurnPrompt }],
    tools: {
      inspect_page_blocks: tool({
        description: '读取整页或指定 blockId 的当前完整属性（含文案、按钮色、数字色、链接）',
        parameters: z.object({
          blockId: z.string().optional().describe('可选；不传则返回整页所有积木摘要与关键属性'),
        }),
        execute: async ({ blockId }) => {
          const id = nextToolId();
          emit({
            type: 'tool_call',
            id,
            tool: 'inspect_page_blocks',
            summary: blockId ? `读取积木 ${blockId} 配置` : '扫描整页积木当前属性',
            status: 'running',
          });
          if (blockId) {
            const found = blockMap.get(blockId);
            emit({
              type: 'tool_call',
              id,
              tool: 'inspect_page_blocks',
              summary: found ? `已读取 ${found.type} 完整属性` : `未找到 ${blockId}`,
              status: found ? 'done' : 'error',
            });
            return found ?? { error: `未找到 blockId=${blockId}` };
          }
          const summaryList = Array.from(blockMap.values()).map((b) => ({
            id: b.id,
            type: b.type,
            props: b.props,
          }));
          emit({
            type: 'tool_call',
            id,
            tool: 'inspect_page_blocks',
            summary: `已读取整页 ${summaryList.length} 个积木状态`,
            status: 'done',
          });
          return {
            pageTitle: req.pageTitle,
            dataSourceEnabled: activeDataSource.enabled,
            dataSourceEndpoint: activeDataSource.endpoint,
            blocks: summaryList,
          };
        },
      }),
      search_available_bricks: tool({
        description: '检索可用积木名称和用途（包含内置组件和用户已存定制组件）',
        parameters: z.object({ query: z.string().optional() }),
        execute: async ({ query }) => {
          const id = nextToolId();
          emit({
            type: 'tool_call',
            id,
            tool: 'search_available_bricks',
            summary: `检索可用积木：${query || '全部'}`,
            status: 'running',
          });
          const q = (query ?? '').trim().toLowerCase();
          const res = catalogEntries
            .filter((e) => e.meta.category !== 'layout')
            .filter(
              (e) =>
                !q ||
                `${e.meta.name} ${e.meta.label} ${e.meta.description} ${e.meta.tags.join(' ')}`
                  .toLowerCase()
                  .includes(q),
            )
            .map((e) => ({
              name: e.meta.name,
              label: e.meta.label,
              category: e.meta.category,
              description: e.meta.description,
            }));
          emit({
            type: 'tool_call',
            id,
            tool: 'search_available_bricks',
            summary: `匹配到 ${res.length} 个可用积木`,
            status: 'done',
          });
          return res;
        },
      }),
      get_brick_schema: tool({
        description: '获取某个积木的 Props JSON Schema 与默认示例',
        parameters: z.object({ name: z.string() }),
        execute: async ({ name }) => {
          const id = nextToolId();
          emit({
            type: 'tool_call',
            id,
            tool: 'get_brick_schema',
            summary: `读取 ${name} 属性规范`,
            status: 'running',
          });
          const entry = catalogMap.get(name);
          const spec = entry
            ? {
                name: entry.meta.name,
                label: entry.meta.label,
                description: entry.meta.description,
                jsonSchema: brickToJsonSchema(entry),
                defaultProps: entry.defaultProps,
              }
            : null;
          emit({
            type: 'tool_call',
            id,
            tool: 'get_brick_schema',
            summary: spec ? `已加载 ${spec.label} 规范` : `未找到积木 ${name}`,
            status: spec ? 'done' : 'error',
          });
          return spec ?? { error: `未找到积木 ${name}` };
        },
      }),
      update_block_props: tool({
        description: '局部更新页面任意 blockId 的属性（支持文案、链接、visibility、buttonBgColor、buttonTextColor、numberColor 等）',
        parameters: z.object({
          blockId: z.string().describe('目标积木 ID'),
          blockType: z.string().describe('目标积木类型名'),
          patch: z.record(z.unknown()).describe('要合并更新的 props 字段对象'),
        }),
        execute: async ({ blockId, blockType, patch }) => {
          const id = nextToolId();
          const entry = catalogMap.get(blockType);
          const label = entry?.meta.label ?? blockType;
          emit({
            type: 'tool_call',
            id,
            tool: 'update_block_props',
            summary: `更新「${label}」属性…`,
            status: 'running',
          });

          if (!entry) {
            emit({
              type: 'tool_call',
              id,
              tool: 'update_block_props',
              summary: `未知积木类型 ${blockType}`,
              status: 'error',
            });
            return { ok: false, error: `未知积木类型 ${blockType}` };
          }
          const existingBlock =
            (req.selectedBlock && req.selectedBlock.id === blockId ? req.selectedBlock : null) ??
            blockMap.get(blockId);
          const baseProps = existingBlock
            ? existingBlock.props
            : (entry.defaultProps as Record<string, unknown>);
          const mergedCandidate: BrickNode = {
            id: blockId,
            type: blockType,
            props: { ...baseProps, ...patch },
          };
          const validated = sanitizeAndValidateBlock(mergedCandidate, catalogMap, req.uploadedAssets);
          if (!validated.ok) {
            const errMsg = validated.issues.map((i) => i.message).join('; ');
            emit({
              type: 'tool_call',
              id,
              tool: 'update_block_props',
              summary: `校验失败：${errMsg}`,
              status: 'error',
            });
            return { ok: false, error: errMsg };
          }

          const sanitizedPatch: Record<string, unknown> = {};
          for (const key of Object.keys(patch)) {
            sanitizedPatch[key] = validated.block.props[key];
          }

          blockMap.set(blockId, validated.block);
          appliedOps += 1;
          emit({
            type: 'canvas_patch',
            action: { kind: 'update_block_props', blockId, patch: sanitizedPatch },
          });
          emit({
            type: 'tool_call',
            id,
            tool: 'update_block_props',
            summary: `已更新「${label}」(${Object.keys(sanitizedPatch).join(', ')})`,
            status: 'done',
          });
          return { ok: true, updatedKeys: Object.keys(sanitizedPatch) };
        },
      }),
      batch_update_colors: tool({
        description: '一次性修改全页所有组件（target="*"）或指定类型组件的按钮背景色、按钮文字色或数字/价格颜色',
        parameters: z.object({
          target: z.string().default('*').describe('目标组件 ID、组件类型名，或 "*" 代表整页全部组件'),
          buttonBgColor: z.string().optional().describe('HEX 颜色如 #E11D48，传 "" 恢复跟随主题'),
          buttonTextColor: z.string().optional().describe('HEX 颜色如 #FFFFFF，留空自动按对比度计算'),
          numberColor: z.string().optional().describe('数字/价格/倒计时/指标颜色，HEX 如 #F97316，传 "" 恢复默认'),
        }),
        execute: async ({ target, buttonBgColor, buttonTextColor, numberColor }) => {
          const id = nextToolId();
          appliedOps += 1;
          emit({
            type: 'canvas_patch',
            action: {
              kind: 'batch_update_colors',
              target,
              buttonBgColor,
              buttonTextColor,
              numberColor,
            },
          });
          const parts = [
            buttonBgColor !== undefined ? `按钮底色=${buttonBgColor || '跟随主题'}` : '',
            buttonTextColor !== undefined ? `按钮字色=${buttonTextColor || '自动对比'}` : '',
            numberColor !== undefined ? `数字色=${numberColor || '默认'}` : '',
          ].filter(Boolean);
          emit({
            type: 'tool_call',
            id,
            tool: 'batch_update_colors',
            summary: `已批量调整 ${target === '*' ? '整页组件' : target}：${parts.join('、')}`,
            status: 'done',
          });
          return { ok: true, target, applied: parts };
        },
      }),
      insert_block: tool({
        description: '在页面指定索引位置插入一个新积木（支持所有内置积木与已存定制组件）',
        parameters: z.object({
          index: z.number().int().min(0),
          blockType: z.string(),
          props: z.record(z.unknown()),
        }),
        execute: async ({ index, blockType, props }) => {
          const id = nextToolId();
          const label = catalogMap.get(blockType)?.meta.label ?? blockType;
          emit({
            type: 'tool_call',
            id,
            tool: 'insert_block',
            summary: `插入「${label}」…`,
            status: 'running',
          });

          const candidate: BrickNode = {
            id: `${blockType.toLowerCase()}-${Date.now()}`,
            type: blockType,
            props,
          };
          const validated = sanitizeAndValidateBlock(candidate, catalogMap, req.uploadedAssets);
          if (!validated.ok) {
            const errMsg = validated.issues.map((i) => i.message).join('; ');
            emit({
              type: 'tool_call',
              id,
              tool: 'insert_block',
              summary: `插入失败：${errMsg}`,
              status: 'error',
            });
            return { ok: false, error: errMsg };
          }
          blockMap.set(validated.block.id, validated.block);
          appliedOps += 1;
          emit({
            type: 'canvas_patch',
            action: { kind: 'insert_block', index, block: validated.block },
          });
          emit({
            type: 'tool_call',
            id,
            tool: 'insert_block',
            summary: `已在第 ${index + 1} 位插入「${label}」`,
            status: 'done',
          });
          return { ok: true, blockId: validated.block.id };
        },
      }),
      replace_block: tool({
        description: '用一个新的积木替换指定 blockId 的区块',
        parameters: z.object({
          blockId: z.string(),
          blockType: z.string(),
          props: z.record(z.unknown()),
        }),
        execute: async ({ blockId, blockType, props }) => {
          const id = nextToolId();
          const label = catalogMap.get(blockType)?.meta.label ?? blockType;
          const candidate: BrickNode = {
            id: `${blockType.toLowerCase()}-${Date.now()}`,
            type: blockType,
            props,
          };
          const validated = sanitizeAndValidateBlock(candidate, catalogMap, req.uploadedAssets);
          if (!validated.ok) {
            const errMsg = validated.issues.map((i) => i.message).join('; ');
            emit({ type: 'tool_call', id, tool: 'replace_block', summary: `替换失败：${errMsg}`, status: 'error' });
            return { ok: false, error: errMsg };
          }
          blockMap.delete(blockId);
          blockMap.set(validated.block.id, validated.block);
          appliedOps += 1;
          emit({ type: 'canvas_patch', action: { kind: 'replace_block', blockId, block: validated.block } });
          emit({ type: 'tool_call', id, tool: 'replace_block', summary: `已替换为「${label}」`, status: 'done' });
          return { ok: true, newBlockId: validated.block.id };
        },
      }),
      move_block: tool({
        description: '移动某个积木到新的顺序位置',
        parameters: z.object({ blockId: z.string(), toIndex: z.number().int().min(0) }),
        execute: async ({ blockId, toIndex }) => {
          const id = nextToolId();
          appliedOps += 1;
          emit({ type: 'canvas_patch', action: { kind: 'move_block', blockId, toIndex } });
          emit({
            type: 'tool_call',
            id,
            tool: 'move_block',
            summary: `已将积木调整至第 ${toIndex + 1} 位`,
            status: 'done',
          });
          return { ok: true };
        },
      }),
      reorder_blocks: tool({
        description: '一次性按给定 blockIds 顺序重排整页所有积木',
        parameters: z.object({ blockIds: z.array(z.string()).min(1) }),
        execute: async ({ blockIds }) => {
          const id = nextToolId();
          appliedOps += 1;
          emit({ type: 'canvas_patch', action: { kind: 'reorder_blocks', blockIds } });
          emit({
            type: 'tool_call',
            id,
            tool: 'reorder_blocks',
            summary: `已重排整页 ${blockIds.length} 个区块顺序`,
            status: 'done',
          });
          return { ok: true };
        },
      }),
      remove_block: tool({
        description: '从画布中删除指定积木',
        parameters: z.object({ blockId: z.string() }),
        execute: async ({ blockId }) => {
          const id = nextToolId();
          blockMap.delete(blockId);
          appliedOps += 1;
          emit({ type: 'canvas_patch', action: { kind: 'remove_block', blockId } });
          emit({ type: 'tool_call', id, tool: 'remove_block', summary: '已移除指定积木', status: 'done' });
          return { ok: true };
        },
      }),
      update_page_meta: tool({
        description: '修改整个页面的标题与分享摘要',
        parameters: z.object({
          title: z.string().min(1).optional(),
          description: z.string().optional(),
        }),
        execute: async ({ title, description }) => {
          const id = nextToolId();
          appliedOps += 1;
          emit({ type: 'canvas_patch', action: { kind: 'update_page_meta', title, description } });
          emit({
            type: 'tool_call',
            id,
            tool: 'update_page_meta',
            summary: `已更新页面元信息${title ? `「${title}」` : ''}`,
            status: 'done',
          });
          return { ok: true };
        },
      }),
      update_brand_theme: tool({
        description: '更新全页品牌主色、营销风格预设、品牌名或亮暗模式',
        parameters: z.object({
          seedHex: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
          preset: ThemePresetIdSchema.optional(),
          brandName: z.string().optional(),
          mode: z.enum(['light', 'dark']).optional(),
        }),
        execute: async (params) => {
          const id = nextToolId();
          appliedOps += 1;
          emit({ type: 'canvas_patch', action: { kind: 'update_brand_theme', ...params } });
          emit({
            type: 'tool_call',
            id,
            tool: 'update_brand_theme',
            summary: '已同步更新整页品牌视觉风格',
            status: 'done',
          });
          return { ok: true };
        },
      }),
      inspect_google_api: tool({
        description:
          '实时探测并解析任意协议规范的业务 API 接口（自动识别企业 code/msg/data、Google JSON、REST、JSend、JSON:API、GraphQL 或自定义映射），查看归一化后的 fields / items / interactions 参数结构',
        parameters: z.object({
          endpoint: z
            .string()
            .min(1)
            .describe('接口 URL，如 /api/mock/enterprise-campaign?format=enterprise-code 或 https://...'),
          method: z.enum(['GET', 'POST']).default('GET'),
          protocol: ApiResponseProtocolSchema.default('auto').describe('响应协议规范，默认 auto 自动识别'),
          customAdapter: CustomApiAdapterSchema.optional().describe('protocol=custom 时的自定义路径配置'),
        }),
        execute: async ({ endpoint, method, protocol, customAdapter }) => {
          const id = nextToolId();
          emit({
            type: 'tool_call',
            id,
            tool: 'inspect_google_api',
            summary: `探测业务 API 接口 ${endpoint}`,
            status: 'running',
          });
          try {
            const res = await fetchAndValidateGoogleEndpoint({ endpoint, method, protocol, customAdapter });
            if (res.parsed.ok && res.parsed.data) {
              const fields = flattenGoogleApiFields(res.parsed.data);
              const protoLabel = getApiProtocolMeta(res.parsed.detectedProtocol).shortLabel;
              emit({
                type: 'tool_call',
                id,
                tool: 'inspect_google_api',
                summary: `${protoLabel} 解析通过（${fields.length} 字段，${res.parsed.data.items.length} 条列表）`,
                status: 'done',
              });
              return {
                ok: true,
                detectedProtocol: res.parsed.detectedProtocol,
                protocolValid: res.parsed.protocolValid,
                apiVersion: res.parsed.apiVersion,
                fields: fields.slice(0, 30),
                itemsCount: res.parsed.data.items.length,
                interactions: res.parsed.data.interactions,
              };
            }
            emit({
              type: 'tool_call',
              id,
              tool: 'inspect_google_api',
              summary: `接口返回异常 (${res.status})`,
              status: 'error',
            });
            return { ok: false, status: res.status, error: res.parsed.error, issues: res.parsed.issues };
          } catch (err: any) {
            emit({
              type: 'tool_call',
              id,
              tool: 'inspect_google_api',
              summary: `探测失败：${err?.message || '网络错误'}`,
              status: 'error',
            });
            return { ok: false, error: err?.message || '请求接口失败' };
          }
        },
      }),
      configure_page_api: tool({
        description:
          '配置并立即应用整个页面的动态 API 数据源（支持 auto / enterprise-code / google-json / rest-plain / jsend / json-api / graphql / custom）、字段映射绑定与交互规则',
        parameters: z.object({
          enabled: z.boolean().default(true),
          endpoint: z.string().optional().describe('API 地址，如 /api/mock/enterprise-campaign?format=enterprise-code'),
          method: z.enum(['GET', 'POST']).optional(),
          responseProtocol: ApiResponseProtocolSchema.optional().describe('协议规范，默认 auto 自动识别'),
          customAdapter: CustomApiAdapterSchema.optional().describe('私有协议自定义路径配置'),
          refreshIntervalSec: z.number().int().min(0).max(3600).optional(),
          allowRemoteRules: z.boolean().optional(),
          fieldBindings: z.array(FieldBindingSchema).optional().describe('覆盖或新增的字段映射列表'),
          localRules: z.array(InteractionRuleSchema).optional().describe('附加的本地条件交互规则'),
          replaceBindings: z.boolean().default(false),
        }),
        execute: async (params) => {
          const id = nextToolId();
          emit({
            type: 'tool_call',
            id,
            tool: 'configure_page_api',
            summary: params.enabled
              ? `配置页面动态 API：${params.endpoint || activeDataSource.endpoint}`
              : '关闭页面 API 动态驱动',
            status: 'running',
          });

          const nextEndpoint = params.endpoint ?? activeDataSource.endpoint;
          const nextMethod = params.method ?? activeDataSource.method;
          const nextProtocol = params.responseProtocol ?? activeDataSource.responseProtocol ?? 'auto';
          const nextAdapter = params.customAdapter ?? activeDataSource.customAdapter;
          let latestResponse: GoogleApiResponse | null = activeDataSource.fallbackResponse ?? null;

          if (params.enabled && nextEndpoint.trim()) {
            try {
              const fetched = await fetchAndValidateGoogleEndpoint({
                endpoint: nextEndpoint,
                method: nextMethod,
                protocol: nextProtocol,
                customAdapter: nextAdapter,
              });
              if (fetched.parsed.ok && fetched.parsed.data) {
                latestResponse = fetched.parsed.normalizedResponse ?? (fetched.raw as GoogleApiResponse);
              }
            } catch {
              // Keep existing fallback if live fetch fails
            }
          }

          activeDataSource = {
            ...activeDataSource,
            enabled: params.enabled,
            endpoint: nextEndpoint,
            method: nextMethod,
            responseProtocol: nextProtocol,
            customAdapter: nextAdapter,
            refreshIntervalSec: params.refreshIntervalSec ?? activeDataSource.refreshIntervalSec,
            allowRemoteRules: params.allowRemoteRules ?? activeDataSource.allowRemoteRules,
            fieldBindings: params.fieldBindings
              ? params.replaceBindings
                ? params.fieldBindings
                : [...activeDataSource.fieldBindings, ...params.fieldBindings]
              : activeDataSource.fieldBindings,
            localRules: params.localRules
              ? [...activeDataSource.localRules, ...params.localRules]
              : activeDataSource.localRules,
            fallbackResponse: latestResponse ?? activeDataSource.fallbackResponse,
          };

          appliedOps += 1;
          emit({
            type: 'data_source_patch',
            dataSource: activeDataSource,
            latestResponse,
          });
          emit({
            type: 'tool_call',
            id,
            tool: 'configure_page_api',
            summary: params.enabled
              ? `已启用并绑定动态 API（${activeDataSource.fieldBindings.length} 映射，${(latestResponse?.data?.interactions?.length ?? 0) + activeDataSource.localRules.length} 规则）`
              : '已停用页面 API 数据驱动',
            status: 'done',
          });
          return {
            ok: true,
            enabled: activeDataSource.enabled,
            endpoint: activeDataSource.endpoint,
            responseProtocol: activeDataSource.responseProtocol,
            bindingsCount: activeDataSource.fieldBindings.length,
            remoteRulesCount: latestResponse?.data?.interactions?.length ?? 0,
          };
        },
      }),
      bind_component_api: tool({
        description:
          '将页面中某个具体组件（blockId）直接关联到页面主 API 或组件独立多协议 API，支持属性/数组列表映射（如 coupons <- items, products <- items）、显隐条件和点击交互规则',
        parameters: z.object({
          blockId: z.string().describe('目标积木 ID'),
          blockType: z.string().describe('目标积木类型名，如 CouponStrip / ProductShowcase / HeroPromo'),
          enabled: z.boolean().default(true),
          sourceMode: z.enum(['page', 'custom']).default('custom').describe('page=复用页面主API；custom=本组件独立API'),
          endpoint: z
            .string()
            .optional()
            .describe('sourceMode=custom 时的接口 URL，如 /api/mock/enterprise-campaign?format=enterprise-code&brick=CouponStrip'),
          method: z.enum(['GET', 'POST']).default('GET'),
          responseProtocol: ApiResponseProtocolSchema.default('auto').describe('响应协议规范，默认 auto 自动识别'),
          customAdapter: CustomApiAdapterSchema.optional(),
          propMappings: z
            .array(ComponentPropMappingSchema)
            .default([])
            .describe('组件属性与接口字段的映射数组（支持 items 映射到 products/coupons/tiers/reviews/items）'),
          visibilityRule: InteractionConditionSchema.optional().describe('按接口字段控制该组件显隐的条件'),
          clickAction: ComponentClickInteractionSchema.optional().describe('点击该组件按钮触发的交互行为'),
        }),
        execute: async (params) => {
          const id = nextToolId();
          const label = catalogMap.get(params.blockType)?.meta.label ?? params.blockType;
          emit({
            type: 'tool_call',
            id,
            tool: 'bind_component_api',
            summary: `正在为「${label}」关联组件级 API…`,
            status: 'running',
          });

          let fallbackResponse: GoogleApiResponse | undefined;
          const endpoint =
            params.endpoint?.trim() ||
            (params.sourceMode === 'custom'
              ? `/api/mock/google-brick?brick=${encodeURIComponent(params.blockType)}`
              : '');

          if (params.enabled && params.sourceMode === 'custom' && endpoint) {
            try {
              const fetched = await fetchAndValidateGoogleEndpoint({
                endpoint,
                method: params.method,
                protocol: params.responseProtocol,
                customAdapter: params.customAdapter,
              });
              if (fetched.parsed.ok && fetched.parsed.data) {
                fallbackResponse = fetched.parsed.normalizedResponse ?? (fetched.raw as GoogleApiResponse);
              }
            } catch {
              // Still attach binding even if offline
            }
          }

          const apiBinding = BrickApiBindingSchema.parse({
            enabled: params.enabled,
            sourceMode: params.sourceMode,
            endpoint,
            method: params.method,
            responseProtocol: params.responseProtocol,
            customAdapter: params.customAdapter,
            allowRemoteRules: true,
            propMappings: params.propMappings,
            visibilityRule: params.visibilityRule,
            clickAction: params.clickAction,
            fallbackResponse,
          });

          const prev = blockMap.get(params.blockId);
          if (prev) {
            blockMap.set(params.blockId, { ...prev, props: { ...prev.props, apiBinding } });
          }

          appliedOps += 1;
          emit({
            type: 'canvas_patch',
            action: {
              kind: 'update_block_props',
              blockId: params.blockId,
              patch: { apiBinding },
            },
          });
          emit({
            type: 'tool_call',
            id,
            tool: 'bind_component_api',
            summary: `已为「${label}」绑定组件级 API（${params.sourceMode === 'custom' ? endpoint : '页面主API'}，${apiBinding.propMappings.length} 项属性映射）`,
            status: 'done',
          });
          return {
            ok: true,
            blockId: params.blockId,
            sourceMode: apiBinding.sourceMode,
            endpoint: apiBinding.endpoint,
            mappedProps: apiBinding.propMappings.map((m) => m.propPath),
          };
        },
      }),
      design_and_insert_custom_brick: tool({
        description: '按内部 Brick 规范定制设计一个全新自定义组件、持久化保存到组件库，并直接插入到当前页面指定位置',
        parameters: z.object({
          prompt: z.string().min(4).describe('对新组件的功能、结构与文案描述'),
          label: z.string().optional().describe('组件中文展示名'),
          insertIndex: z.number().int().min(0).default(1).describe('插入到页面的索引位置'),
          preferredLayout: z
            .enum(['media-split', 'editorial-banner', 'card-showcase', 'stat-spotlight', 'feature-strip'])
            .optional(),
        }),
        execute: async ({ prompt, label, insertIndex, preferredLayout }) => {
          const id = nextToolId();
          emit({
            type: 'tool_call',
            id,
            tool: 'design_and_insert_custom_brick',
            summary: `按规范定制新组件「${label || '定制模块'}」…`,
            status: 'running',
          });
          try {
            const firstAsset = req.uploadedAssets.find((a) => a.kind !== 'logo');
            const designed = await designCustomBrickWithAgent({
              prompt,
              label,
              preferredLayout,
              referenceImageUrl: firstAsset?.dataUrl ?? '',
              referenceImageName: firstAsset?.name ?? '',
            });
            await saveCustomBrick(designed.spec);
            const refreshed = await getMergedCatalog();
            const entry = refreshed.map.get(designed.spec.name);
            if (entry) {
              catalogMap.set(designed.spec.name, entry);
              catalogEntries.push(entry);
            }

            const newBlock: BrickNode = {
              id: `${designed.spec.name.toLowerCase()}-${Date.now()}`,
              type: designed.spec.name,
              props: designed.spec.defaultProps as Record<string, unknown>,
            };
            blockMap.set(newBlock.id, newBlock);
            appliedOps += 1;

            emit({ type: 'custom_brick_created', spec: designed.spec });
            emit({
              type: 'canvas_patch',
              action: { kind: 'insert_block', index: insertIndex, block: newBlock },
            });
            emit({
              type: 'tool_call',
              id,
              tool: 'design_and_insert_custom_brick',
              summary: `已生成合规组件「${designed.spec.label}」并插入第 ${insertIndex + 1} 位`,
              status: 'done',
            });
            return { ok: true, name: designed.spec.name, label: designed.spec.label, blockId: newBlock.id };
          } catch (err: any) {
            emit({
              type: 'tool_call',
              id,
              tool: 'design_and_insert_custom_brick',
              summary: `定制组件失败：${err?.message || '异常'}`,
              status: 'error',
            });
            return { ok: false, error: err?.message || '定制组件失败' };
          }
        },
      }),
      author_code_brick: tool({
        description:
          '生成真实 React 19 / TSX + Tailwind v4 + Base UI 源码型自定义互动组件，经 @brick/compiler 4阶段安全审计与编译（含最多2轮诊断自愈）后发布并插入画布',
        parameters: z.object({
          name: z.string().regex(/^[A-Z][a-zA-Z0-9]{2,36}$/).describe('大驼峰英文组件名，如 FlashLotteryCard'),
          label: z.string().min(1).max(20).describe('组件中文展示名'),
          prompt: z.string().min(6).describe('详细描述组件交互、数据结构与视觉要求'),
          insertIndex: z.number().int().min(0).default(1).describe('插入页面的索引位置'),
        }),
        execute: async ({ name, label, prompt, insertIndex }) => {
          const id = nextToolId();
          emit({
            type: 'tool_call',
            id,
            tool: 'author_code_brick',
            summary: `编写并编译源码组件「${label}」(${name})…`,
            status: 'running',
          });
          try {
            const codeGenSchema = z.object({
              schemaSource: z.string().min(40).describe('完整 schema.ts 源码'),
              componentSource: z.string().min(60).describe('完整 index.tsx 源码'),
            });
            let lastDiag = '';
            let compiled: Awaited<ReturnType<typeof compileBrickComponent>> | null = null;
            let finalSchemaSrc = '';
            let finalCompSrc = '';

            for (let attempt = 0; attempt < 3; attempt++) {
              const gen = await generateObject({
                model: resolved.model,
                schema: codeGenSchema,
                abortSignal: signal,
                temperature: attempt === 0 ? 0.35 : 0.15,
                system: `你是顶尖 React 19 + TypeScript + Tailwind CSS v4 + Base UI (@base-ui/react) 组件架构师。
请严格生成两份合规源码：
1. schema.ts：仅导入 zod 与 @brick/spec；基于 baseBrickPropsSchema.extend(...)；导出具名 BrickCatalogEntry（meta.name 必须等于 "${name}"，meta.label 为 "${label}"）。
2. index.tsx：仅允许导入 react / lucide-react / @base-ui/react(含子路径如 @base-ui/react/dialog) / class-variance-authority / tailwind-merge / clsx / @brick/spec / ./schema.js；导出具名组件 export const ${name}；根节点使用 visibilityClassName(visibility)；消费 var(--brick-surface)、var(--brick-text)、var(--brick-primary) 等主题变量并调用 resolveBrickColors；禁止 fetch / eval / localStorage / document.cookie / dangerouslySetInnerHTML。`,
                prompt: `需求：${prompt}${lastDiag ? `\n\n上一次编译未通过，请严格修复以下全部诊断问题：\n${lastDiag}` : ''}`,
              });
              finalSchemaSrc = gen.object.schemaSource;
              finalCompSrc = gen.object.componentSource;
              compiled = await compileBrickComponent({
                schemaSource: finalSchemaSrc,
                componentSource: finalCompSrc,
                workspaceRoot: PATCH_WORKSPACE_ROOT,
              });
              if (compiled.ok) break;
              lastDiag = [
                ...compiled.diagnostics.importErrors,
                ...compiled.diagnostics.securityErrors,
                ...compiled.diagnostics.contractErrors,
                ...compiled.diagnostics.typecheckErrors,
                ...compiled.diagnostics.schemaErrors,
                ...compiled.diagnostics.buildErrors,
                compiled.diagnostics.oxlintPassed ? '' : compiled.diagnostics.oxlintOutput,
              ]
                .filter(Boolean)
                .join('\n');
            }

            if (!compiled || !compiled.ok) {
              emit({
                type: 'tool_call',
                id,
                tool: 'author_code_brick',
                summary: `源码组件编译未通过：${lastDiag.slice(0, 120)}`,
                status: 'error',
              });
              return { ok: false, error: lastDiag || '源码组件编译校验未通过' };
            }

            const published = await publishCodeBrickVersion({
              compileResult: compiled,
              schemaSource: finalSchemaSrc,
              componentSource: finalCompSrc,
              changelog: `AI Agent 对话自动生成 (${label})`,
              sourceOrigin: 'ai',
            });
            const refreshed = await getMergedCatalog();
            const entry = refreshed.map.get(published.saved.name);
            if (entry) {
              catalogMap.set(published.saved.name, entry);
              catalogEntries.push(entry);
            }

            const newBlock: BrickNode = {
              id: `${published.saved.name.toLowerCase()}-${Date.now()}`,
              type: published.saved.name,
              props: published.saved.defaultProps as Record<string, unknown>,
            };
            blockMap.set(newBlock.id, newBlock);
            appliedOps += 1;

            emit({ type: 'custom_brick_created', spec: published.saved });
            emit({
              type: 'canvas_patch',
              action: { kind: 'insert_block', index: insertIndex, block: newBlock },
            });
            emit({
              type: 'tool_call',
              id,
              tool: 'author_code_brick',
              summary: `已编译发布源码组件「${published.saved.label}」v${published.version} 并插入第 ${insertIndex + 1} 位`,
              status: 'done',
            });
            return {
              ok: true,
              name: published.saved.name,
              version: published.version,
              blockId: newBlock.id,
            };
          } catch (err: any) {
            emit({
              type: 'tool_call',
              id,
              tool: 'author_code_brick',
              summary: `源码组件生成失败：${err?.message || '异常'}`,
              status: 'error',
            });
            return { ok: false, error: err?.message || '源码组件生成失败' };
          }
        },
      }),
      add_site_subpage: tool({
        description: '为当前多页站点新增一个子页面（自动注入 SiteNavbar 并布置在画布右侧）',
        parameters: z.object({
          title: z.string().min(1).max(20).describe('子页标题，如「品牌故事」「预约表单」「会员权益」'),
          slug: z.string().min(1).max(32).describe('路由路径，如 /about /pricing /contact'),
          description: z.string().default('').describe('子页摘要描述'),
          brickTypes: z
            .array(z.string())
            .min(1)
            .max(5)
            .default(['HeroPromo', 'FeatureBento', 'FaqAccordion'])
            .describe('子页包含的积木类型列表（不含 SiteNavbar，系统会自动在顶部注入）'),
        }),
        execute: async ({ title, slug, description, brickTypes }) => {
          const id = nextToolId();
          emit({
            type: 'tool_call',
            id,
            tool: 'add_site_subpage',
            summary: `正在新建站点子页「${title}」(${slug})…`,
            status: 'running',
          });

          const existingSlugs = req.sitePages.map((p) => p.slug);
          const uniqueSlug = ensureUniquePageSlug(slug, existingSlugs, false);
          const pageId = createSitePageId('page');
          const homePage = req.sitePages.find((p) => p.isHome) ?? req.sitePages[0];
          const homeUrl = homePage ? buildPageLinkUrl(homePage.id) : '/';

          const navEntry = catalogMap.get('SiteNavbar');
          const blocks: BrickNode[] = [];
          if (navEntry) {
            const navLinks = [
              ...req.sitePages.slice(0, 5).map((p) => ({
                label: p.title.slice(0, 10),
                linkUrl: buildPageLinkUrl(p.id),
              })),
              { label: title.slice(0, 10), linkUrl: buildPageLinkUrl(pageId) },
            ].slice(0, 6);
            blocks.push({
              id: `sitenavbar-${pageId}`,
              type: 'SiteNavbar',
              props: {
                ...(navEntry.defaultProps as Record<string, unknown>),
                brandText: req.brandTheme.brandName,
                links: navLinks,
                ctaText: '返回首页',
                ctaUrl: homeUrl,
              },
            });
          }

          for (let i = 0; i < brickTypes.length; i++) {
            const typeName = brickTypes[i]!;
            if (typeName === 'SiteNavbar') continue;
            const entry = catalogMap.get(typeName);
            if (!entry) continue;
            const props = structuredClone(entry.defaultProps as Record<string, unknown>);
            if (typeName === 'HeroPromo') {
              props.headline = `${req.brandTheme.brandName} · ${title}`;
              if (description) props.subheadline = description;
              props.secondaryCtaText = '返回上一页';
              props.secondaryCtaUrl = PAGE_BACK_LINK;
            }
            blocks.push({
              id: `${typeName.toLowerCase()}-${pageId}-${i}`,
              type: typeName,
              props,
            });
          }

          const artboardW = req.activeViewport === 'h5' ? 375 : req.activeViewport === 'tablet' ? 768 : 1280;
          const xOffset = Math.max(1, req.sitePages.length) * (artboardW + 156);
          const doc = createEmptyPageDocument({
            title: `${req.brandTheme.brandName} · ${title}`,
            description: description || `${title}专题子页`,
            theme: req.brandTheme,
            assets: req.uploadedAssets,
            blocks,
          });
          const newPage = createEmptySitePage({
            id: pageId,
            slug: uniqueSlug,
            title,
            isHome: false,
            document: doc,
            canvasPosition: { x: xOffset, y: 0 },
          });

          appliedOps += 1;
          emit({
            type: 'site_patch',
            action: { kind: 'add_subpage', page: newPage, syncNavbars: true },
          });
          emit({
            type: 'tool_call',
            id,
            tool: 'add_site_subpage',
            summary: `已新增子页「${title}」(${uniqueSlug})，共 ${blocks.length} 个区块，并已同步全站导航`,
            status: 'done',
          });
          return { ok: true, pageId: newPage.id, slug: newPage.slug, title: newPage.title };
        },
      }),
      update_site_link_target: tool({
        description:
          '跨页修改站点中任意页面指定积木的按钮或链接跳转目标（支持顶层属性如 ctaUrl / secondaryCtaUrl 与嵌套数组路径如 products[0].buyUrl / tiers[1].ctaUrl / links[2].linkUrl；目标支持 page://<pageId>、page://<pageId>#<blockId>、page://__back__、#<blockId> 或外链）',
        parameters: z.object({
          pageId: z.string().describe('目标页面 ID（可从当前站点页面列表中获取）'),
          blockId: z.string().describe('目标积木 ID'),
          propField: z
            .string()
            .default('ctaUrl')
            .describe('要更新的链接字段路径，如 ctaUrl / secondaryCtaUrl / products[0].buyUrl / tiers[1].ctaUrl / links[2].linkUrl'),
          targetUrl: z
            .string()
            .min(1)
            .describe('新的跳转目标，如 page://page_contact、page://page_pricing#pricing-1、page://__back__ 或 #lead-form'),
          ctaText: z.string().optional().describe('可选：同时修改顶层主按钮文案'),
        }),
        execute: async ({ pageId, blockId, propField, targetUrl, ctaText }) => {
          const id = nextToolId();
          appliedOps += 1;
          emit({
            type: 'site_patch',
            action: {
              kind: 'update_page_block_link',
              pageId,
              blockId,
              fieldPath: propField,
              targetUrl,
              ...(ctaText ? { ctaText } : {}),
            },
          });
          emit({
            type: 'tool_call',
            id,
            tool: 'update_site_link_target',
            summary: `已将页面 ${pageId} 区块 ${blockId} 的 ${propField} 绑定为 ${targetUrl}`,
            status: 'done',
          });
          return { ok: true, pageId, blockId, fieldPath: propField, targetUrl };
        },
      }),
      update_site_theme: tool({
        description: '统一切换全站所有页面的品牌视觉主题（seedHex、风格预设、品牌名或亮暗模式）',
        parameters: z.object({
          seedHex: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
          preset: ThemePresetIdSchema.optional(),
          brandName: z.string().optional(),
          mode: z.enum(['light', 'dark']).optional(),
        }),
        execute: async (params) => {
          const id = nextToolId();
          appliedOps += 1;
          emit({
            type: 'site_patch',
            action: { kind: 'update_site_theme', ...params },
          });
          emit({
            type: 'tool_call',
            id,
            tool: 'update_site_theme',
            summary: '已统一切换全站多页面品牌视觉主题',
            status: 'done',
          });
          return { ok: true, ...params };
        },
      }),
      rebuild_entire_page: tool({
        description: '按新的整页需求从头重新策划并流式搭建整个营销页面（替换现有全部积木）',
        parameters: z.object({
          prompt: z.string().min(4).describe('完整的整页搭建需求描述'),
          lockedBrickTypes: z.array(z.string()).default([]).describe('可选：指定页面要使用的积木顺序列表'),
        }),
        execute: async ({ prompt, lockedBrickTypes }) => {
          const id = nextToolId();
          emit({
            type: 'tool_call',
            id,
            tool: 'rebuild_entire_page',
            summary: '启动整页重新策划与流式装配…',
            status: 'running',
          });
          delegatedRebuild = true;
          await runBuildPagePipeline(
            {
              ...req,
              prompt,
              mode: 'build',
              lockedBrickTypes,
              dataSource: activeDataSource,
            },
            (ev) => {
              // Forward all structural/stream events except terminal `done` (outer agent closes stream)
              if (ev.type !== 'done') {
                emit(ev);
              }
            },
            signal,
          );
          appliedOps += 1;
          emit({
            type: 'tool_call',
            id,
            tool: 'rebuild_entire_page',
            summary: '整页重新搭建已完成',
            status: 'done',
          });
          return { ok: true, rebuilt: true };
        },
      }),
    },
  });

  // Stream text tokens live to the client!
  let streamedChars = 0;
  for await (const delta of result.textStream) {
    if (signal.aborted) break;
    if (delta) {
      streamedChars += delta.length;
      emit({ type: 'assistant_text', delta });
    }
  }

  const usage = await result.usage;

  if (streamedChars === 0 && !signal.aborted) {
    emit({
      type: 'assistant_text',
      delta:
        appliedOps > 0
          ? `已完成 ${appliedOps} 项整页操作，画布与配置已实时同步。`
          : '未识别到需要执行的具体改动，请告诉我想要调整的区块、颜色、组件或要接入的 Google 规范 API 地址。',
    });
  }

  emit({
    type: 'done',
    mode: delegatedRebuild ? 'build' : 'patch',
    usage: {
      provider: resolved.provider,
      model: resolved.modelId,
      inputTokens: usage.promptTokens || 0,
      outputTokens: usage.completionTokens || 0,
      latencyMs: Date.now() - startedAt,
      retries: 0,
    },
  });
}
