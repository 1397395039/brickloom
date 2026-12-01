import { generateObject } from 'ai';
import { z } from 'zod';
import {
  BUILTIN_ART_TOKENS,
  createDefaultPageApiConfig,
  generateSafeThemeFromSeed,
  sanitizeAndValidateBlock,
  ThemePresetIdSchema,
  type AgentRunRequest,
  type AgentStreamEvent,
  type BrickCatalogEntry,
  type BrickNode,
  type BuiltinArtToken,
  type GoogleApiResponse,
} from '@brick/spec';
import { resolveModel } from '../llm/gateway.js';
import { fetchAndValidateGoogleEndpoint } from '../routes/google-api.js';
import { getMergedCatalog } from '../store/custom-bricks.js';

const outlineBlockSchema = z.object({
  type: z.string().describe('必须严格从可用积木名称列表中选择'),
  goal: z.string().describe('这个积木在本次营销活动中的具体表达重点与文案方向'),
  artToken: z.enum(BUILTIN_ART_TOKENS).default('art://promo-burst').describe('最贴合该行业的内置视觉令牌'),
});

const campaignOutlineSchema = z.object({
  title: z.string().min(2).max(30).describe('活动网页标题'),
  description: z.string().max(80).describe('分享摘要'),
  brandName: z.string().min(1).max(20).describe('品牌或活动主名称'),
  suggestedPreset: ThemePresetIdSchema.describe(
    '最匹配该行业的预设风格：promo-vitality(旗舰快闪风) / minimal-editorial(高定画廊风) / tech-noir(精密黑金风：游戏/电竞/科技) / fresh-craft(东方茶室风)',
  ),
  buttonBgColor: z
    .string()
    .default('')
    .describe('可选：若用户明确指定全页按钮颜色，填 HEX 如 #E11D48，否则留空'),
  numberColor: z
    .string()
    .default('')
    .describe('可选：若用户明确指定数字/价格/倒计时颜色，填 HEX 如 #F97316，否则留空'),
  apiEndpoint: z
    .string()
    .default('')
    .describe('可选：若用户要求页面接入 Google 规范 API（如 /api/mock/google-campaign?scenario=flash-sale 或 https://...），填入该地址，否则留空'),
  blocks: z.array(outlineBlockSchema).min(3).max(8).describe('按转化漏斗排序的积木大纲'),
  summaryNote: z.string().describe('给用户的简短策划思路说明（2-3 句话）'),
});

function pickIndustryArt(prompt: string): BuiltinArtToken {
  if (/咖啡|烘|拿铁|挂耳/.test(prompt)) return 'art://coffee-roast';
  if (/茶|饮|果|植物|鲜花|护肤/.test(prompt)) return 'art://botanical-tea';
  if (/烘焙|蛋糕|面包|甜品/.test(prompt)) return 'art://bakery-warm';
  if (/游戏|lol|英雄联盟|电竞|赛事|皮肤|科技|AI|数码|软件|耳机|智能/i.test(prompt)) return 'art://tech-wave';
  if (/礼盒|送礼|节日/.test(prompt)) return 'art://gift-box';
  return 'art://promo-burst';
}

function normalizeOutlineBlocks(
  rawBlocks: Array<{ type: string; goal: string; artToken: BuiltinArtToken }>,
  catalogMap: ReadonlyMap<string, BrickCatalogEntry>,
  fallbackArt: BuiltinArtToken,
  lockedTypes: string[],
) {
  // If the user explicitly selected & ordered bricks in Workflow Step 3, honor their exact list!
  if (lockedTypes.length > 0) {
    const goalByType = new Map(rawBlocks.map((b) => [b.type, b]));
    return lockedTypes
      .filter((t) => catalogMap.has(t))
      .map((type) => {
        const match = goalByType.get(type);
        const entry = catalogMap.get(type)!;
        return {
          type,
          goal: match?.goal ?? `围绕本次活动主题定制「${entry.meta.label}」的高转化内容`,
          artToken: match?.artToken ?? fallbackArt,
        };
      });
  }

  const validBlocks = rawBlocks.filter((b) => catalogMap.has(b.type));
  let seenHero = false;
  let sticky: { type: string; goal: string; artToken: BuiltinArtToken } | null = null;
  const ordered: Array<{ type: string; goal: string; artToken: BuiltinArtToken }> = [];

  for (const item of validBlocks) {
    if (item.type === 'HeroPromo') {
      if (seenHero) continue;
      seenHero = true;
      ordered.unshift(item);
      continue;
    }
    if (item.type === 'StickyBottomCta') {
      sticky = item;
      continue;
    }
    ordered.push(item);
  }

  if (!seenHero) {
    ordered.unshift({ type: 'HeroPromo', goal: '突出本次活动核心卖点与主利益点', artToken: fallbackArt });
  }
  if (sticky) {
    ordered.push(sticky);
  }
  return ordered;
}

export async function runBuildPagePipeline(
  req: AgentRunRequest,
  emit: (event: AgentStreamEvent) => void,
  signal: AbortSignal,
) {
  const startedAt = Date.now();
  let inputTokens = 0;
  let outputTokens = 0;
  let retries = 0;

  const resolved = resolveModel('planner', req.modelOverride);
  const { entries: allEntries, map: catalogMap } = await getMergedCatalog();
  const availableBricks = allEntries.filter((e) => e.meta.category !== 'layout');
  const fallbackArt = pickIndustryArt(req.prompt);

  emit({
    type: 'stage',
    stage: 'analyzing_brand',
    message: '分析品牌视觉、素材链接与活动目标…',
  });

  if (!resolved) {
    emit({
      type: 'assistant_text',
      delta: '当前未配置大模型 API Key，已使用内置营销模板为你生成可交互演示页。',
    });
    const theme = generateSafeThemeFromSeed({
      seedHex: req.brandTheme.seedHex,
      preset: req.brandTheme.preset,
      brandName: req.brandTheme.brandName,
      logoUrl: req.brandTheme.logoUrl,
    });
    emit({ type: 'page_reset', title: `${theme.brandName} 限时营销专场`, description: req.prompt });
    emit({ type: 'theme_patch', theme });
    const defaults =
      req.lockedBrickTypes.length > 0
        ? req.lockedBrickTypes.filter((t) => catalogMap.has(t))
        : ['CountdownBar', 'HeroPromo', 'CouponStrip', 'ProductShowcase', 'LeadForm', 'StickyBottomCta'];
    for (let i = 0; i < defaults.length; i++) {
      const entry = catalogMap.get(defaults[i]!)!;
      emit({
        type: 'block_append',
        block: {
          id: `${entry.meta.name.toLowerCase()}-${Date.now()}-${i}`,
          type: entry.meta.name,
          props: entry.defaultProps as Record<string, unknown>,
        },
      });
    }
    emit({
      type: 'done',
      mode: 'build',
      usage: {
        provider: 'mock',
        model: 'builtin-template',
        inputTokens: 0,
        outputTokens: 0,
        latencyMs: Date.now() - startedAt,
        retries: 0,
      },
    });
    return;
  }

  emit({
    type: 'stage',
    stage: 'planning_outline',
    message:
      req.lockedBrickTypes.length > 0
        ? `已锁定你勾选的 ${req.lockedBrickTypes.length} 个积木，正在定制内容大纲…`
        : `正在调用 ${resolved.modelId} 策划页面结构与积木组合…`,
  });

  const mediaAssets = req.uploadedAssets.filter((a) => a.kind !== 'logo');
  const assetHint =
    mediaAssets.length > 0
      ? `用户已提供真实视觉素材（图片字段请优先使用以下 asset:// 令牌，严禁编造其他外部链接）：\n${mediaAssets
          .map((a) => `- asset://${a.id} (${a.kind}: ${a.name}${a.description ? ` - ${a.description}` : ''})`)
          .join('\n')}`
      : `用户暂未上传商品/主视觉图，图片字段请从内置视觉令牌中选择（严禁编造 http 链接）：${BUILTIN_ART_TOKENS.join(', ')}`;

  const linksHint =
    req.merchantLinks.length > 0
      ? `用户已配置真实业务跳转与通知链接（请在 CTA、商品购买或留资表单中精准填入对应 URL）：\n${req.merchantLinks
          .map((l) => `- [${l.kind}] ${l.label}: ${l.url}`)
          .join('\n')}`
      : '按钮跳转默认使用页内锚点（#products / #coupons / #lead-form / #pricing / #faq）。';

  const brickListText = availableBricks
    .map(
      (b) =>
        `- ${b.meta.name} (${b.meta.label}, 类别:${b.meta.category}${b.meta.maxPerPage ? `, 最多${b.meta.maxPerPage}个` : ''}${b.meta.mustBeLast ? ', 必须放末尾' : ''}): ${b.meta.description}`,
    )
    .join('\n');

  const lockedHint =
    req.lockedBrickTypes.length > 0
      ? `\n【重要】用户已在工作流中明确选定以下积木清单与顺序，请严格按此列表输出 blocks，不要增删改名：${req.lockedBrickTypes.join(' -> ')}`
      : '';

  const recentHistory = (req.conversationHistory ?? [])
    .filter((m) => m.content.trim().length > 0)
    .slice(-8)
    .map((m) => `${m.role === 'user' ? '用户' : '助手'}：${m.content.slice(0, 400)}`)
    .join('\n');
  const historyHint = recentHistory
    ? `\n历史对话上下文（请延续前期讨论的风格、目标与细节偏好）：\n${recentHistory}\n`
    : '';

  const outlineRes = await generateObject({
    model: resolved.model,
    schema: campaignOutlineSchema,
    abortSignal: signal,
    temperature: 0.6,
    system: `你是资深 C 端营销与活动宣传页架构师。根据用户需求、品牌风格与素材链接，从 Brick 物料库中规划高质量页面大纲。
可用积木清单（含用户定制组件）：
${brickListText}

规则：
1. HeroPromo 最多 1 个；游戏、电竞、科技类活动优先选 tech-noir。
2. 如需 StickyBottomCta 必须放在最后。
3. 文案贴近真实商业语境，避免空洞套话和“·”中点堆砌。${lockedHint}`,
    prompt: `${historyHint}用户需求：${req.prompt}
${req.campaignGoal ? `核心转化目标：${req.campaignGoal}` : ''}
当前品牌名：${req.brandTheme.brandName}
当前已选预设风格：${req.brandTheme.preset}
当前是否已上传 Logo：${req.brandTheme.logoUrl ? '是' : '否'}
${linksHint}
目标视口：${req.activeViewport}`,
  });

  inputTokens += outlineRes.usage.promptTokens || 0;
  outputTokens += outlineRes.usage.completionTokens || 0;

  const outline = outlineRes.object;
  const orderedBlocks = normalizeOutlineBlocks(
    outline.blocks,
    catalogMap,
    fallbackArt,
    req.lockedBrickTypes,
  );

  // In workflow mode or when user uploaded logo / set custom preset, preserve their chosen visual identity!
  const preserveUserStyle = Boolean(req.brandTheme.logoUrl) || req.lockedBrickTypes.length > 0;
  const mergedTheme = generateSafeThemeFromSeed({
    seedHex: preserveUserStyle ? req.brandTheme.seedHex : undefined,
    preset: preserveUserStyle ? req.brandTheme.preset : outline.suggestedPreset,
    brandName:
      req.lockedBrickTypes.length > 0 && req.brandTheme.brandName.trim()
        ? req.brandTheme.brandName
        : outline.brandName || req.brandTheme.brandName,
    logoUrl: req.brandTheme.logoUrl,
    modeOverride: preserveUserStyle ? req.brandTheme.mode : undefined,
  });

  emit({ type: 'page_reset', title: outline.title, description: outline.description });
  emit({ type: 'theme_patch', theme: mergedTheme });

  // If the user asked to connect an API during whole-page build, configure & fetch it automatically (multi-protocol)!
  const requestedApiEndpoint = outline.apiEndpoint.trim();
  if (requestedApiEndpoint) {
    let latestResp: GoogleApiResponse | null = null;
    try {
      const fetched = await fetchAndValidateGoogleEndpoint({
        endpoint: requestedApiEndpoint,
        method: 'GET',
        protocol: 'auto',
      });
      if (fetched.parsed.ok && fetched.parsed.data) {
        latestResp = fetched.parsed.normalizedResponse ?? (fetched.raw as GoogleApiResponse);
      }
    } catch {
      // Ignore network hiccup, still bind endpoint
    }
    const nextDataSource = {
      ...(req.dataSource ?? createDefaultPageApiConfig()),
      enabled: true,
      endpoint: requestedApiEndpoint,
      method: 'GET' as const,
      responseProtocol: req.dataSource?.responseProtocol ?? ('auto' as const),
      allowRemoteRules: true,
      fallbackResponse: latestResp ?? req.dataSource?.fallbackResponse,
    };
    emit({
      type: 'data_source_patch',
      dataSource: nextDataSource,
      latestResponse: latestResp,
    });
  }

  emit({
    type: 'outline_ready',
    title: outline.title,
    blocks: orderedBlocks.map((b, index) => ({
      index,
      type: b.type,
      label: catalogMap.get(b.type)?.meta.label ?? b.type,
      goal: b.goal,
    })),
  });
  emit({
    type: 'assistant_text',
    delta: `${outline.summaryNote}\n`,
  });

  const webhookLink = req.merchantLinks.find((l) => l.kind === 'webhook')?.url;
  const primaryBuyLink =
    req.merchantLinks.find((l) => l.kind === 'buy')?.url ||
    req.merchantLinks.find((l) => l.kind === 'landing')?.url;

  const blockModel = resolveModel('patcher') ?? resolved;
  const CONCURRENCY = 3;
  const completedSlots: Array<{ block: BrickNode; usedFallback: boolean; label: string; typeName: string } | undefined> =
    Array.from({ length: orderedBlocks.length });
  let nextEmitIdx = 0;
  let nextWorkIdx = 0;

  const flushReadyOrderedBlocks = () => {
    while (nextEmitIdx < orderedBlocks.length && completedSlots[nextEmitIdx]) {
      const doneItem = completedSlots[nextEmitIdx]!;
      emit({ type: 'block_append', block: doneItem.block });
      emit({
        type: 'block_progress',
        index: nextEmitIdx,
        typeName: doneItem.typeName,
        label: doneItem.label,
        status: doneItem.usedFallback ? 'fallback' : 'done',
      });
      nextEmitIdx += 1;
    }
  };

  const generateSingleBlock = async (idx: number) => {
    if (signal.aborted) return;
    const step = orderedBlocks[idx]!;
    const entry = catalogMap.get(step.type);
    if (!entry) return;

    emit({
      type: 'stage',
      stage: 'generating',
      message: `正在并发装配积木（${Math.min(idx + 1, orderedBlocks.length)}/${orderedBlocks.length}）：${entry.meta.label}`,
    });
    emit({
      type: 'block_progress',
      index: idx,
      typeName: entry.meta.name,
      label: entry.meta.label,
      status: 'running',
    });

    let finalBlock: BrickNode | null = null;
    let usedFallback = false;
    let lastError = '';

    for (let attempt = 0; attempt < 2; attempt++) {
      if (signal.aborted) break;
      try {
        const blockPrompt = `活动标题：${outline.title}
品牌/主题名：${mergedTheme.brandName}
用户原始需求：${req.prompt}
${historyHint}${req.campaignGoal ? `转化目标：${req.campaignGoal}` : ''}
当前积木：${entry.meta.name}（${entry.meta.label}）
该积木策划目标：${step.goal}
目标视口：${req.activeViewport}
${assetHint}
${linksHint}
要求：
- 内容必须完全贴合「${outline.title}」，严禁残留无关默认文本。
- 图片字段严禁编造未提供的 http/https 链接，仅限上方列出的 asset:// 或内置 art:// 令牌（若该组件是用户自定义组件且自带参考图，可保留原图）。
${primaryBuyLink ? `- 主购买/行动链接优先使用：${primaryBuyLink}` : ''}
${webhookLink && entry.meta.name === 'LeadForm' ? `- webhookUrl 必须填写：${webhookLink}` : ''}
${lastError ? `\n上次校验未通过，请严格修正：\n${lastError}` : ''}`;

        const blockRes = await generateObject({
          model: blockModel.model,
          schema: entry.propsSchema,
          abortSignal: signal,
          temperature: attempt === 0 ? 0.65 : 0.25,
          system: `你是顶尖 C 端活动营销文案与结构配置专家。严格按给定 Zod Schema 生成「${entry.meta.label}」的高质量中文配置。`,
          prompt: blockPrompt,
        });

        inputTokens += blockRes.usage.promptTokens || 0;
        outputTokens += blockRes.usage.completionTokens || 0;

        const rawProps = blockRes.object as Record<string, unknown>;
        if (
          entry.meta.name.startsWith('Custom') &&
          typeof (entry.defaultProps as any)?.imageUrl === 'string' &&
          ((entry.defaultProps as any).imageUrl.startsWith('data:image/') ||
            (entry.defaultProps as any).imageUrl.startsWith('http')) &&
          typeof rawProps.imageUrl === 'string' &&
          rawProps.imageUrl.startsWith('art://')
        ) {
          rawProps.imageUrl = (entry.defaultProps as any).imageUrl;
        }
        if (entry.meta.name === 'LeadForm' && webhookLink && !rawProps.webhookUrl) {
          rawProps.webhookUrl = webhookLink;
        }
        if (outline.buttonBgColor && /^#[0-9a-fA-F]{6}$/.test(outline.buttonBgColor.trim()) && !rawProps.buttonBgColor) {
          rawProps.buttonBgColor = outline.buttonBgColor.trim();
        }
        if (outline.numberColor && /^#[0-9a-fA-F]{6}$/.test(outline.numberColor.trim()) && !rawProps.numberColor) {
          rawProps.numberColor = outline.numberColor.trim();
        }

        const candidate: BrickNode = {
          id: `${entry.meta.name.toLowerCase()}-${Date.now()}-${idx}`,
          type: entry.meta.name,
          props: rawProps,
        };

        const validated = sanitizeAndValidateBlock(candidate, catalogMap, req.uploadedAssets, step.artToken);
        if (validated.ok) {
          finalBlock = validated.block;
          break;
        }
        retries += 1;
        lastError = validated.issues.map((i) => i.message).join('; ');
      } catch (err: any) {
        if (signal.aborted) break;
        retries += 1;
        lastError = err?.message || '生成格式异常';
      }
    }

    if (signal.aborted) return;

    if (!finalBlock) {
      usedFallback = true;
      finalBlock = {
        id: `${entry.meta.name.toLowerCase()}-${Date.now()}-${idx}`,
        type: entry.meta.name,
        props: entry.defaultProps as Record<string, unknown>,
      };
    }

    completedSlots[idx] = {
      block: finalBlock,
      usedFallback,
      label: entry.meta.label,
      typeName: entry.meta.name,
    };
    flushReadyOrderedBlocks();
  };

  const workerCount = Math.min(CONCURRENCY, orderedBlocks.length);
  await Promise.all(
    Array.from({ length: workerCount }, async () => {
      while (!signal.aborted) {
        const myIdx = nextWorkIdx;
        if (myIdx >= orderedBlocks.length) break;
        nextWorkIdx += 1;
        await generateSingleBlock(myIdx);
      }
    }),
  );
  if (!signal.aborted) {
    flushReadyOrderedBlocks();
  }

  if (!signal.aborted) {
    emit({
      type: 'assistant_text',
      delta: `\n已完成「${outline.title}」全部 ${orderedBlocks.length} 个积木装配。你现在可以直接点选画布任意区块进入局部迭代微调。`,
    });
  }

  emit({
    type: 'done',
    mode: 'build',
    usage: {
      provider: resolved.provider,
      model: resolved.modelId,
      inputTokens,
      outputTokens,
      latencyMs: Date.now() - startedAt,
      retries,
    },
  });
}
