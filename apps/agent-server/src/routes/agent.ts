import { generateObject } from 'ai';
import { Hono } from 'hono';
import { streamSSE } from 'hono/streaming';
import { z } from 'zod';
import {
  AgentRunRequestSchema,
  CustomBrickSpecSchema,
  evaluateCustomBrickCompliance,
  THEME_PRESETS,
  type AgentStreamEvent,
} from '@brick/spec';
import { getGatewayStatus, resolveModel } from '../llm/gateway.js';
import { runBuildPagePipeline } from '../orchestrator/build-page.js';
import { runBuildSitePipeline } from '../orchestrator/build-site.js';
import {
  designCustomBrickWithAgent,
  DesignCustomBrickRequestSchema,
} from '../orchestrator/design-brick.js';
import { runPatchPageAgent } from '../orchestrator/patch-page.js';
import {
  deleteCustomBrick,
  getMergedCatalog,
  listCustomBricks,
  saveCustomBrick,
} from '../store/custom-bricks.js';
import { getStorageTelemetry } from '../store/storage-adapter.js';

export const agentRoutes = new Hono();

agentRoutes.get('/health', (c) => {
  return c.json({
    ok: true,
    service: 'brick-agent-server',
    gateway: getGatewayStatus(),
    storage: getStorageTelemetry(),
  });
});

agentRoutes.get('/bricks', async (c) => {
  const { entries, customSpecs } = await getMergedCatalog();
  const query = (c.req.query('q') ?? '').trim().toLowerCase();
  const filtered = entries
    .filter((e) => !query || `${e.meta.name} ${e.meta.label} ${e.meta.description}`.toLowerCase().includes(query))
    .map((e) => ({
      ...e.meta,
      isCustom: customSpecs.some((s) => s.name === e.meta.name),
    }));
  return c.json({
    bricks: filtered,
    presets: Object.values(THEME_PRESETS),
  });
});

// --- Workflow Step 3: Recommend ideal brick stack (built-in + custom bricks) ---
const recommendReqSchema = z.object({
  prompt: z.string().min(2),
  campaignGoal: z.string().default(''),
  brandName: z.string().default(''),
});

const recommendResSchema = z.object({
  recommended: z
    .array(
      z.object({
        type: z.string(),
        reason: z.string().max(40),
      }),
    )
    .min(3)
    .max(7),
});

agentRoutes.post('/agent/recommend-bricks', async (c) => {
  const raw = await c.req.json().catch(() => null);
  const parsed = recommendReqSchema.safeParse(raw);
  if (!parsed.success) {
    return c.json({ error: '请先输入页面需求描述' }, 400);
  }

  const { entries, map, customSpecs } = await getMergedCatalog();
  const available = entries.filter((e) => e.meta.category !== 'layout');
  const resolved = resolveModel('patcher');

  if (!resolved) {
    return c.json({
      recommended: [
        { type: 'CountdownBar', reason: '营造限时活动紧迫氛围' },
        { type: 'HeroPromo', reason: '首屏直击核心活动卖点' },
        { type: 'CouponStrip', reason: '发券降低新客首单门槛' },
        { type: 'ProductShowcase', reason: '展示爆款商品与活动价' },
        { type: 'LeadForm', reason: '承接预约与线索收集' },
        { type: 'StickyBottomCta', reason: '移动端随时触达转化' },
      ],
    });
  }

  try {
    const listText = available
      .map((e) => `- ${e.meta.name} (${e.meta.label}${customSpecs.some((s) => s.name === e.meta.name) ? ' [用户定制]' : ''}): ${e.meta.description}`)
      .join('\n');

    const res = await generateObject({
      model: resolved.model,
      schema: recommendResSchema,
      temperature: 0.4,
      system: `你是营销页面策划顾问。根据商家需求和可用积木清单，挑选 5-6 个最合适的积木按页面从上到下顺序排列，并给每个积木写一句简短推荐理由（15字内）。若用户有相关的 [用户定制] 组件，优先推荐！`,
      prompt: `品牌：${parsed.data.brandName || '未指定'}\n转化目标：${parsed.data.campaignGoal || '综合营销'}\n页面需求：${parsed.data.prompt}\n\n可用积木：\n${listText}`,
    });

    const filtered = res.object.recommended.filter((item) => map.has(item.type));
    return c.json({ recommended: filtered });
  } catch (err: any) {
    return c.json({ error: err?.message || '推荐失败，请手动勾选积木' }, 500);
  }
});

// --- Custom Brick Studio CRUD & AI Design ---
agentRoutes.get('/custom-bricks', async (c) => {
  const items = await listCustomBricks();
  return c.json({ items });
});

agentRoutes.post('/custom-bricks/generate', async (c) => {
  const raw = await c.req.json().catch(() => null);
  const parsed = DesignCustomBrickRequestSchema.safeParse(raw);
  if (!parsed.success) {
    return c.json({ error: '参数校验失败', issues: parsed.error.issues }, 400);
  }
  try {
    const result = await designCustomBrickWithAgent(parsed.data);
    return c.json(result);
  } catch (err: any) {
    return c.json({ error: err?.message || '自定义组件生成失败' }, 500);
  }
});

agentRoutes.post('/custom-bricks', async (c) => {
  const raw = await c.req.json().catch(() => null);
  const parsed = CustomBrickSpecSchema.safeParse(raw);
  if (!parsed.success) {
    return c.json({ error: '组件规范校验未通过', issues: parsed.error.issues }, 400);
  }
  const spec = parsed.data;
  const compliance = evaluateCustomBrickCompliance({
    name: spec.name,
    label: spec.label,
    layout: spec.layout,
    defaultProps: spec.defaultProps,
  });
  if (!compliance.passed) {
    return c.json({ error: '组件未通过内部规范校验', compliance }, 400);
  }
  const savedSpec = { ...spec, compliance, updatedAt: new Date().toISOString() };
  const items = await saveCustomBrick(savedSpec);
  return c.json({ saved: savedSpec, items });
});

agentRoutes.delete('/custom-bricks/:id', async (c) => {
  const id = c.req.param('id');
  const items = await deleteCustomBrick(id);
  return c.json({ items });
});

const MULTI_PAGE_BUILD_RE =
  /多页|多页面|官网|品牌站|几个页面|详情页.*预约|首页.*详情|活动主会场.*子页|3页|4页|multi-page/i;
const CROSS_PAGE_PATCH_RE =
  /新增.{0,6}(子页|页面)|加一?个.{0,8}(子页|页面)|添加.{0,8}(子页|页面)|把.{0,12}(按钮|跳转|链接).{0,12}(改|换|指|跳)|全站.{0,8}(主题|换肤|风格|颜色)/;

// --- Main Agent Streaming Endpoint ---
function decideMode(req: {
  mode: 'auto' | 'build' | 'patch';
  generationScope: 'auto' | 'single-page' | 'multi-page';
  prompt: string;
  pageOutline: unknown[];
  selectedBlock: unknown | null;
  lockedBrickTypes: string[];
}): { mode: 'build' | 'patch'; isMultiPage: boolean } {
  const isCrossPagePatch = CROSS_PAGE_PATCH_RE.test(req.prompt);

  if (req.mode === 'patch') {
    return { mode: 'patch', isMultiPage: false };
  }
  if (req.mode === 'build') {
    const multi =
      req.lockedBrickTypes.length === 0 &&
      (req.generationScope === 'multi-page' ||
        (req.generationScope === 'auto' && MULTI_PAGE_BUILD_RE.test(req.prompt)));
    return { mode: 'build', isMultiPage: multi };
  }

  if (req.lockedBrickTypes.length > 0) {
    return { mode: 'build', isMultiPage: false };
  }
  if (req.selectedBlock || isCrossPagePatch) {
    return { mode: 'patch', isMultiPage: false };
  }
  if (req.generationScope === 'multi-page') {
    return { mode: 'build', isMultiPage: true };
  }
  if (req.pageOutline.length === 0) {
    return {
      mode: 'build',
      isMultiPage: req.generationScope === 'auto' && MULTI_PAGE_BUILD_RE.test(req.prompt),
    };
  }
  if (
    /重新生成|重做|从头|搭建|搭一?个|打一?个|新建|生成一?个|帮我.{0,6}(做|搭|打|建|写|生成).{0,10}(页|页面|官网|站点|活动)|做一?个.{0,12}(宣传页|营销页|活动页|落地页|专题页|官网|页面)/.test(
      req.prompt,
    )
  ) {
    return {
      mode: 'build',
      isMultiPage: req.generationScope === 'auto' && MULTI_PAGE_BUILD_RE.test(req.prompt),
    };
  }
  return { mode: 'patch', isMultiPage: false };
}

agentRoutes.post('/agent/run', async (c) => {
  let rawBody: unknown;
  try {
    rawBody = await c.req.json();
  } catch {
    return c.json({ error: '无效的 JSON 请求体' }, 400);
  }

  const parsed = AgentRunRequestSchema.safeParse(rawBody);
  if (!parsed.success) {
    return c.json({ error: '参数校验失败', issues: parsed.error.issues }, 400);
  }

  const req = parsed.data;
  const { mode: resolvedMode, isMultiPage } = decideMode(req);

  return streamSSE(c, async (stream) => {
    const controller = new AbortController();
    c.req.raw.signal.addEventListener('abort', () => controller.abort());

    let writeChain = Promise.resolve();
    const emit = (event: AgentStreamEvent) => {
      if (controller.signal.aborted) return;
      writeChain = writeChain
        .then(() =>
          stream.writeSSE({
            event: event.type,
            data: JSON.stringify(event),
          }),
        )
        .catch(() => {});
    };

    try {
      if (resolvedMode === 'build') {
        if (isMultiPage) {
          await runBuildSitePipeline(req, emit, controller.signal);
        } else {
          await runBuildPagePipeline(req, emit, controller.signal);
        }
      } else {
        await runPatchPageAgent(req, emit, controller.signal);
      }
    } catch (err: any) {
      if (!controller.signal.aborted) {
        emit({
          type: 'error',
          message: err?.message || 'Agent 生成过程中发生异常，请重试',
          recoverable: true,
        });
      }
    } finally {
      await writeChain;
    }
  });
});
