import { generateObject } from 'ai';
import { z } from 'zod';
import {
  BUILTIN_ART_TOKENS,
  buildPageLinkUrl,
  ensureUniquePageSlug,
  generateSafeThemeFromSeed,
  PAGE_BACK_LINK,
  sanitizeAndValidateBlock,
  ThemePresetIdSchema,
  type AgentRunRequest,
  type AgentStreamEvent,
  type BrandThemeTokens,
  type BrickCatalogEntry,
  type BrickNode,
  type BuiltinArtToken,
} from '@brick/spec';
import { resolveModel } from '../llm/gateway.js';
import { getMergedCatalog } from '../store/custom-bricks.js';

const sitePageBlockSchema = z.object({
  type: z.string().describe('必须严格从可用积木名称列表中选择（不含 SiteNavbar，系统会自动注入）'),
  goal: z.string().describe('该积木在本页面承担的表达重点与转化任务'),
  artToken: z.enum(BUILTIN_ART_TOKENS).default('art://promo-burst'),
});

const sitePagePlanSchema = z.object({
  key: z.string().min(1).max(24).describe('英文简短标识，如 home / products / pricing / contact'),
  slug: z.string().min(1).max(32).describe('页面路径，首页填 /，其余如 /products /pricing /contact'),
  title: z.string().min(2).max(16).describe('简短中文页面标题，如 活动首页 / 精选方案 / 预约咨询'),
  isHome: z.boolean().default(false),
  description: z.string().max(80).describe('页面摘要描述'),
  goal: z.string().max(80).describe('该页面在整站漏斗中的角色'),
  blocks: z.array(sitePageBlockSchema).min(2).max(6),
});

const siteOutlineSchema = z.object({
  siteName: z.string().min(2).max(30).describe('整站项目名称'),
  brandName: z.string().min(1).max(20).describe('品牌名称'),
  suggestedPreset: ThemePresetIdSchema,
  buttonBgColor: z.string().default(''),
  numberColor: z.string().default(''),
  summaryNote: z.string().describe('2-3句整站多页规划与路由跳转思路说明'),
  pages: z.array(sitePagePlanSchema).min(3).max(4).describe('规划 3~4 个页面，必须包含 1 个首页'),
});

interface PlannedPageNormalized {
  id: string;
  key: string;
  slug: string;
  title: string;
  isHome: boolean;
  description: string;
  goal: string;
  canvasPosition: { x: number; y: number };
  blocks: Array<{ type: string; goal: string; artToken: BuiltinArtToken }>;
}

function getViewportWidth(vp: AgentRunRequest['activeViewport']): number {
  if (vp === 'h5') return 375;
  if (vp === 'tablet') return 768;
  return 1280;
}

function pickIndustryArt(prompt: string): BuiltinArtToken {
  if (/咖啡|烘|拿铁|挂耳/.test(prompt)) return 'art://coffee-roast';
  if (/茶|饮|果|植物|鲜花|护肤/.test(prompt)) return 'art://botanical-tea';
  if (/烘焙|蛋糕|面包|甜品/.test(prompt)) return 'art://bakery-warm';
  if (/游戏|lol|英雄联盟|电竞|赛事|皮肤|科技|AI|数码|软件|耳机|智能/i.test(prompt)) return 'art://tech-wave';
  if (/礼盒|送礼|节日/.test(prompt)) return 'art://gift-box';
  return 'art://promo-burst';
}

function makeNavBlockForPage(
  brandName: string,
  allPages: readonly PlannedPageNormalized[],
  currentPage: PlannedPageNormalized,
  ctaTargetPageId: string,
  catalogMap: ReadonlyMap<string, BrickCatalogEntry>,
): BrickNode {
  const navEntry = catalogMap.get('SiteNavbar');
  const defaultProps = (navEntry?.defaultProps ?? {}) as Record<string, unknown>;
  const navLinks = allPages.slice(0, 6).map((p) => ({
    label: p.title.slice(0, 12),
    linkUrl: buildPageLinkUrl(p.id),
  }));
  const ctaPage = allPages.find((p) => p.id === ctaTargetPageId);
  const ctaUrl =
    currentPage.id === ctaTargetPageId
      ? '#lead-form'
      : buildPageLinkUrl(ctaTargetPageId);

  return {
    id: `sitenavbar-${currentPage.id}-${Date.now().toString(36)}`,
    type: 'SiteNavbar',
    props: {
      ...defaultProps,
      visibility: 'all',
      brandText: brandName,
      links: navLinks,
      ctaText: ctaPage ? ctaPage.title.slice(0, 8) : '立即预约',
      ctaUrl,
      sticky: true,
    },
  };
}

/**
 * Normalizes any raw `/slug` or `page://key` links emitted by the LLM so they resolve
 * deterministically to `page://<actualPageId>`.
 */
export function rewriteLinksToPageIds(
  val: unknown,
  keyToId: ReadonlyMap<string, string>,
  slugToId: ReadonlyMap<string, string>,
  validIds: ReadonlySet<string>,
  fallbackTargetId: string,
): unknown {
  if (typeof val === 'string') {
    const trimmed = val.trim();
    if (trimmed === PAGE_BACK_LINK) return PAGE_BACK_LINK;
    if (trimmed.startsWith('page://')) {
      const rest = trimmed.slice('page://'.length).trim();
      const hashIdx = rest.indexOf('#');
      const ref = (hashIdx >= 0 ? rest.slice(0, hashIdx) : rest).trim();
      const targetBlockId = hashIdx >= 0 ? rest.slice(hashIdx + 1).trim().replace(/^#+/, '') : undefined;
      if (validIds.has(ref)) return buildPageLinkUrl(ref, targetBlockId);
      const byKey = keyToId.get(ref.toLowerCase());
      if (byKey) return buildPageLinkUrl(byKey, targetBlockId);
      const bySlug = slugToId.get(`/${ref.replace(/^\/+/, '').toLowerCase()}`);
      if (bySlug) return buildPageLinkUrl(bySlug, targetBlockId);
      return buildPageLinkUrl(fallbackTargetId, targetBlockId);
    }
    if (trimmed.startsWith('/')) {
      const hashIdx = trimmed.indexOf('#');
      const rawPath = hashIdx >= 0 ? trimmed.slice(0, hashIdx) : trimmed;
      const targetBlockId = hashIdx >= 0 ? trimmed.slice(hashIdx + 1).trim().replace(/^#+/, '') : undefined;
      const normalized = `/${rawPath.replace(/^\/+/, '').toLowerCase()}`;
      const matched = slugToId.get(normalized === '/' ? '/' : normalized);
      if (matched) return buildPageLinkUrl(matched, targetBlockId);
    }
    return val;
  }
  if (Array.isArray(val)) {
    return val.map((item) => rewriteLinksToPageIds(item, keyToId, slugToId, validIds, fallbackTargetId));
  }
  if (val && typeof val === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(val as Record<string, unknown>)) {
      if (k === 'imageUrl' || k === 'logoUrl' || k === 'webhookUrl' || k === 'apiBinding') {
        out[k] = v;
      } else {
        out[k] = rewriteLinksToPageIds(v, keyToId, slugToId, validIds, fallbackTargetId);
      }
    }
    return out;
  }
  return val;
}

function buildFallbackPages(
  req: AgentRunRequest,
  theme: BrandThemeTokens,
  catalogMap: ReadonlyMap<string, BrickCatalogEntry>,
  fallbackArt: BuiltinArtToken,
): Array<{ page: PlannedPageNormalized; blocks: BrickNode[] }> {
  const artboardW = getViewportWidth(req.activeViewport);
  const gap = 156;
  const homeId = 'page_home';
  const productsId = 'page_products';
  const contactId = 'page_contact';

  const planned: PlannedPageNormalized[] = [
    {
      id: homeId,
      key: 'home',
      slug: '/',
      title: '活动首页',
      isHome: true,
      description: `${theme.brandName} 主会场与限时权益入口`,
      goal: '品牌首屏与优惠导流',
      canvasPosition: { x: 0, y: 0 },
      blocks: [
        { type: 'CountdownBar', goal: '活动倒计时氛围', artToken: fallbackArt },
        { type: 'HeroPromo', goal: '品牌首屏并引导进入精选方案页', artToken: fallbackArt },
        { type: 'CouponStrip', goal: '发放活动专属优惠券', artToken: fallbackArt },
        { type: 'FeatureBento', goal: '展示核心品牌亮点', artToken: fallbackArt },
      ],
    },
    {
      id: productsId,
      key: 'products',
      slug: '/products',
      title: '商品与方案',
      isHome: false,
      description: `${theme.brandName} 核心商品矩阵与价位方案`,
      goal: '商品对比与转化导流',
      canvasPosition: { x: artboardW + gap, y: 0 },
      blocks: [
        { type: 'ProductShowcase', goal: '展示核心爆款并跳转预约页', artToken: fallbackArt },
        { type: 'PricingTiers', goal: '多档套餐方案对比', artToken: fallbackArt },
        { type: 'StickyBottomCta', goal: '吸底转化按钮直达预约页', artToken: fallbackArt },
      ],
    },
    {
      id: contactId,
      key: 'contact',
      slug: '/contact',
      title: '预约咨询',
      isHome: false,
      description: `${theme.brandName} 在线预约与常见问题`,
      goal: '线索留资与答疑',
      canvasPosition: { x: (artboardW + gap) * 2, y: 0 },
      blocks: [
        { type: 'LeadForm', goal: '收集用户预约信息', artToken: fallbackArt },
        { type: 'MarqueeReviews', goal: '展示老客真实口碑增强信任', artToken: fallbackArt },
        { type: 'FaqAccordion', goal: '解答活动与交付常见疑问', artToken: fallbackArt },
      ],
    },
  ];

  const makeBlock = (type: string, pageId: string, idx: number, overrides: Record<string, unknown> = {}): BrickNode => {
    const entry = catalogMap.get(type);
    const defaults = entry ? structuredClone(entry.defaultProps as Record<string, unknown>) : {};
    return {
      id: `${type.toLowerCase()}-${pageId}-${Date.now().toString(36)}-${idx}`,
      type,
      props: { ...defaults, ...overrides },
    };
  };

  return planned.map((page, pageIdx) => {
    const navBlock = makeNavBlockForPage(theme.brandName, planned, page, contactId, catalogMap);
    let pageBlocks: BrickNode[] = [navBlock];

    if (pageIdx === 0) {
      pageBlocks = [
        navBlock,
        makeBlock('CountdownBar', page.id, 1, {
          ctaText: '看精选方案',
          ctaUrl: buildPageLinkUrl(productsId),
        }),
        makeBlock('HeroPromo', page.id, 2, {
          headline: `${theme.brandName} 限时专题活动`,
          subheadline: req.prompt.slice(0, 68),
          imageUrl: fallbackArt,
          ctaText: '探索精选方案',
          ctaUrl: buildPageLinkUrl(productsId),
          secondaryCtaText: '立即预约咨询',
          secondaryCtaUrl: buildPageLinkUrl(contactId),
        }),
        makeBlock('CouponStrip', page.id, 3),
        makeBlock('FeatureBento', page.id, 4),
      ];
    } else if (pageIdx === 1) {
      const prodDefaults = (catalogMap.get('ProductShowcase')?.defaultProps ?? {}) as Record<string, any>;
      const products = Array.isArray(prodDefaults.products)
        ? prodDefaults.products.map((item: any) => ({ ...item, buyUrl: buildPageLinkUrl(contactId) }))
        : [];
      const tierDefaults = (catalogMap.get('PricingTiers')?.defaultProps ?? {}) as Record<string, any>;
      const tiers = Array.isArray(tierDefaults.tiers)
        ? tierDefaults.tiers.map((item: any) => ({ ...item, ctaUrl: buildPageLinkUrl(contactId) }))
        : [];
      pageBlocks = [
        navBlock,
        makeBlock('ProductShowcase', page.id, 1, { products }),
        makeBlock('PricingTiers', page.id, 2, { tiers }),
        makeBlock('StickyBottomCta', page.id, 3, {
          ctaText: '立即预约下单',
          ctaUrl: buildPageLinkUrl(contactId),
        }),
      ];
    } else {
      pageBlocks = [
        navBlock,
        makeBlock('LeadForm', page.id, 1, {
          title: `预约「${theme.brandName}」专属权益`,
          submitText: '提交预约信息',
        }),
        makeBlock('MarqueeReviews', page.id, 2),
        makeBlock('FaqAccordion', page.id, 3),
      ];
    }

    return { page, blocks: pageBlocks };
  });
}

export async function runBuildSitePipeline(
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
  const availableBricks = allEntries.filter(
    (e) => e.meta.category !== 'layout' && e.meta.name !== 'SiteNavbar',
  );
  const fallbackArt = pickIndustryArt(req.prompt);

  emit({
    type: 'stage',
    stage: 'analyzing_brand',
    message: '正在分析多页站点架构、品牌视觉与跨页转化路由…',
  });

  if (!resolved) {
    emit({
      type: 'assistant_text',
      delta: '当前未配置大模型 API Key，已使用内置多页应用模板为你构建 3 页可交互站点（含顶部导航栏与跨页按钮路由）。\n',
    });
    const theme = generateSafeThemeFromSeed({
      seedHex: req.brandTheme.seedHex,
      preset: req.brandTheme.preset,
      brandName: req.brandTheme.brandName,
      logoUrl: req.brandTheme.logoUrl,
    });
    const fallbackBuilt = buildFallbackPages(req, theme, catalogMap, fallbackArt);

    emit({
      type: 'site_outline_ready',
      siteName: `${theme.brandName} 多页官网`,
      homePageId: fallbackBuilt[0]!.page.id,
      theme,
      pages: fallbackBuilt.map(({ page }) => ({
        id: page.id,
        slug: page.slug,
        title: page.title,
        isHome: page.isHome,
        goal: page.goal,
        blocks: page.blocks.map((b, idx) => ({
          index: idx,
          type: b.type,
          label: catalogMap.get(b.type)?.meta.label ?? b.type,
          goal: b.goal,
        })),
      })),
    });
    emit({ type: 'theme_patch', theme });

    for (const { page, blocks } of fallbackBuilt) {
      if (signal.aborted) break;
      emit({
        type: 'page_created',
        pageId: page.id,
        slug: page.slug,
        title: page.title,
        isHome: page.isHome,
        description: page.description,
        canvasPosition: page.canvasPosition,
      });
      for (const blk of blocks) {
        emit({ type: 'block_append', pageId: page.id, block: blk });
      }
      emit({
        type: 'page_done',
        pageId: page.id,
        title: page.title,
        blockCount: blocks.length,
      });
    }

    emit({
      type: 'done',
      mode: 'build',
      usage: {
        provider: 'mock',
        model: 'builtin-multipage-template',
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
    message: `正在调用 ${resolved.modelId} 规划 3~4 页全站结构与路由映射…`,
  });

  const mediaAssets = req.uploadedAssets.filter((a) => a.kind !== 'logo');
  const assetHint =
    mediaAssets.length > 0
      ? `用户已提供真实视觉素材（图片字段请优先使用以下 asset:// 令牌）：\n${mediaAssets
          .map((a) => `- asset://${a.id} (${a.kind}: ${a.name}${a.description ? ` - ${a.description}` : ''})`)
          .join('\n')}`
      : `图片字段请从内置视觉令牌中选择（严禁编造 http 链接）：${BUILTIN_ART_TOKENS.join(', ')}`;

  const brickListText = availableBricks
    .map(
      (b) =>
        `- ${b.meta.name} (${b.meta.label}, 类别:${b.meta.category}${b.meta.maxPerPage ? `, 最多${b.meta.maxPerPage}个` : ''}${b.meta.mustBeLast ? ', 必须放末尾' : ''}): ${b.meta.description}`,
    )
    .join('\n');

  const outlineRes = await generateObject({
    model: resolved.model,
    schema: siteOutlineSchema,
    abortSignal: signal,
    temperature: 0.55,
    system: `你是资深多页营销应用架构师。请为用户需求规划一个 3~4 页的完整站内多页应用（如：活动首页 / 商品方案页 / 详情介绍页 / 预约留资页）。
可用积木（系统会自动为每页顶部注入 SiteNavbar，请勿在 blocks 中重复包含 SiteNavbar）：
${brickListText}

规划准则：
1. 必须包含 3~4 个页面，其中恰好 1 个页面 isHome=true 且 slug="/"。
2. 每页包含 2~5 个精炼高转化积木，HeroPromo 每页最多 1 个，StickyBottomCta 只能放页面最后一个。
3. 风格要与行业高度匹配（游戏/电竞/科技优先 tech-noir）。`,
    prompt: `用户需求：${req.prompt}
${req.campaignGoal ? `核心转化目标：${req.campaignGoal}` : ''}
当前品牌名：${req.brandTheme.brandName}
当前预设风格：${req.brandTheme.preset}
目标视口：${req.activeViewport}`,
  });

  inputTokens += outlineRes.usage.promptTokens || 0;
  outputTokens += outlineRes.usage.completionTokens || 0;

  const rawOutline = outlineRes.object;
  const preserveUserStyle = Boolean(req.brandTheme.logoUrl);
  const sharedTheme = generateSafeThemeFromSeed({
    seedHex: preserveUserStyle ? req.brandTheme.seedHex : undefined,
    preset: preserveUserStyle ? req.brandTheme.preset : rawOutline.suggestedPreset,
    brandName: rawOutline.brandName || req.brandTheme.brandName,
    logoUrl: req.brandTheme.logoUrl,
    modeOverride: preserveUserStyle ? req.brandTheme.mode : undefined,
  });

  const artboardW = getViewportWidth(req.activeViewport);
  const pageGap = 156;
  const seenSlugs = new Set<string>(['/']);
  const homeRawIdx = Math.max(0, rawOutline.pages.findIndex((p) => p.isHome || p.slug === '/'));

  const plannedPages: PlannedPageNormalized[] = rawOutline.pages.map((p, idx) => {
    const isHome = idx === homeRawIdx;
    const cleanKey = p.key.toLowerCase().replace(/[^a-z0-9_-]/g, '') || `p${idx + 1}`;
    const id = isHome ? 'page_home' : `page_${cleanKey}_${idx}`;
    const slug = isHome ? '/' : ensureUniquePageSlug(p.slug || `/${cleanKey}`, seenSlugs, false);
    seenSlugs.add(slug);

    const validBlocks = p.blocks.filter((b) => catalogMap.has(b.type) && b.type !== 'SiteNavbar');
    const ordered: Array<{ type: string; goal: string; artToken: BuiltinArtToken }> = [];
    let stickyItem: { type: string; goal: string; artToken: BuiltinArtToken } | null = null;
    for (const blk of validBlocks) {
      if (blk.type === 'StickyBottomCta') {
        stickyItem = blk;
      } else {
        ordered.push(blk);
      }
    }
    if (ordered.length === 0) {
      ordered.push({ type: 'HeroPromo', goal: p.goal, artToken: fallbackArt });
    }
    if (stickyItem) ordered.push(stickyItem);

    return {
      id,
      key: cleanKey,
      slug,
      title: p.title.trim() || (isHome ? '首页' : `页面 ${idx + 1}`),
      isHome,
      description: p.description || '',
      goal: p.goal,
      canvasPosition: { x: idx * (artboardW + pageGap), y: 0 },
      blocks: ordered,
    };
  });

  // Sort so home page is first on the left
  plannedPages.sort((a, b) => (a.isHome ? -1 : b.isHome ? 1 : 0));
  plannedPages.forEach((p, idx) => {
    p.canvasPosition = { x: idx * (artboardW + pageGap), y: 0 };
  });

  const homePage = plannedPages[0]!;
  const secondaryPage = plannedPages[1] ?? homePage;
  const conversionPage =
    plannedPages.find((p) => /contact|lead|reserve|book|预约|咨询|报名/i.test(`${p.key} ${p.title}`)) ??
    plannedPages[plannedPages.length - 1] ??
    homePage;

  const keyToId = new Map<string, string>();
  const slugToId = new Map<string, string>();
  const validIds = new Set<string>();
  for (const p of plannedPages) {
    keyToId.set(p.key.toLowerCase(), p.id);
    slugToId.set(p.slug.toLowerCase(), p.id);
    validIds.add(p.id);
  }

  emit({
    type: 'site_outline_ready',
    siteName: rawOutline.siteName,
    homePageId: homePage.id,
    theme: sharedTheme,
    pages: plannedPages.map((p) => ({
      id: p.id,
      slug: p.slug,
      title: p.title,
      isHome: p.isHome,
      goal: p.goal,
      blocks: p.blocks.map((b, idx) => ({
        index: idx,
        type: b.type,
        label: catalogMap.get(b.type)?.meta.label ?? b.type,
        goal: b.goal,
      })),
    })),
  });
  emit({ type: 'theme_patch', theme: sharedTheme });
  emit({ type: 'assistant_text', delta: `${rawOutline.summaryNote}\n` });

  const routeMapHint = plannedPages
    .map((p) => `- 「${p.title}」(${p.slug}) -> ${buildPageLinkUrl(p.id)} [${p.goal}]`)
    .join('\n');

  const blockModel = resolveModel('patcher') ?? resolved;
  const CONCURRENCY = 3;

  for (let pIdx = 0; pIdx < plannedPages.length; pIdx++) {
    if (signal.aborted) break;
    const page = plannedPages[pIdx]!;
    const fallbackTargetId = page.isHome ? secondaryPage.id : conversionPage.id;

    emit({
      type: 'page_created',
      pageId: page.id,
      slug: page.slug,
      title: page.title,
      isHome: page.isHome,
      description: page.description,
      canvasPosition: page.canvasPosition,
    });

    const navBlock = makeNavBlockForPage(
      sharedTheme.brandName,
      plannedPages,
      page,
      conversionPage.id,
      catalogMap,
    );
    emit({ type: 'block_append', pageId: page.id, block: navBlock });

    const slots: Array<{ block: BrickNode; usedFallback: boolean; label: string; typeName: string } | undefined> =
      Array.from({ length: page.blocks.length });
    let nextEmitIdx = 0;
    let nextWorkIdx = 0;

    const flushSlots = () => {
      while (nextEmitIdx < page.blocks.length && slots[nextEmitIdx]) {
        const item = slots[nextEmitIdx]!;
        emit({ type: 'block_append', pageId: page.id, block: item.block });
        emit({
          type: 'block_progress',
          pageId: page.id,
          index: nextEmitIdx,
          typeName: item.typeName,
          label: item.label,
          status: item.usedFallback ? 'fallback' : 'done',
        });
        nextEmitIdx += 1;
      }
    };

    const generatePageBlock = async (idx: number) => {
      if (signal.aborted) return;
      const step = page.blocks[idx]!;
      const entry = catalogMap.get(step.type);
      if (!entry) return;

      emit({
        type: 'stage',
        stage: 'generating',
        message: `正在搭建第 ${pIdx + 1}/${plannedPages.length} 页「${page.title}」：${entry.meta.label}`,
      });
      emit({
        type: 'block_progress',
        pageId: page.id,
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
          const res = await generateObject({
            model: blockModel.model,
            schema: entry.propsSchema,
            abortSignal: signal,
            temperature: attempt === 0 ? 0.6 : 0.25,
            system: `你是资深多页营销网站内容与路由配置专家。严格按 Zod Schema 为「${page.title}」生成「${entry.meta.label}」的中文配置。`,
            prompt: `站点名称：${rawOutline.siteName}
品牌名称：${sharedTheme.brandName}
用户需求：${req.prompt}
当前页面：「${page.title}」(${page.slug}) — ${page.goal}
当前积木：${entry.meta.name}（${entry.meta.label}）— ${step.goal}
全站可用页面路由协议（CTA / buyUrl / secondaryCtaUrl 请优先绑定下方 page:// 地址形成多页跳转闭环，返回上一页可用 ${PAGE_BACK_LINK}）：
${routeMapHint}
${assetHint}
要求：
- 文案必须贴合「${page.title}」，不要编造外部 http 图片链接。
${lastError ? `\n上次校验未通过，请严格修正：\n${lastError}` : ''}`,
          });

          inputTokens += res.usage.promptTokens || 0;
          outputTokens += res.usage.completionTokens || 0;

          const rawProps = rewriteLinksToPageIds(
            res.object as Record<string, unknown>,
            keyToId,
            slugToId,
            validIds,
            fallbackTargetId,
          ) as Record<string, unknown>;

          if (
            rawOutline.buttonBgColor &&
            /^#[0-9a-fA-F]{6}$/.test(rawOutline.buttonBgColor.trim()) &&
            !rawProps.buttonBgColor
          ) {
            rawProps.buttonBgColor = rawOutline.buttonBgColor.trim();
          }
          if (
            rawOutline.numberColor &&
            /^#[0-9a-fA-F]{6}$/.test(rawOutline.numberColor.trim()) &&
            !rawProps.numberColor
          ) {
            rawProps.numberColor = rawOutline.numberColor.trim();
          }

          const candidate: BrickNode = {
            id: `${entry.meta.name.toLowerCase()}-${page.id}-${Date.now().toString(36)}-${idx}`,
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
          id: `${entry.meta.name.toLowerCase()}-${page.id}-${Date.now().toString(36)}-${idx}`,
          type: entry.meta.name,
          props: structuredClone(entry.defaultProps as Record<string, unknown>),
        };
      }

      slots[idx] = {
        block: finalBlock,
        usedFallback,
        label: entry.meta.label,
        typeName: entry.meta.name,
      };
      flushSlots();
    };

    const workers = Math.min(CONCURRENCY, page.blocks.length);
    await Promise.all(
      Array.from({ length: workers }, async () => {
        while (!signal.aborted) {
          const myIdx = nextWorkIdx;
          if (myIdx >= page.blocks.length) break;
          nextWorkIdx += 1;
          await generatePageBlock(myIdx);
        }
      }),
    );

    if (!signal.aborted) {
      flushSlots();
      emit({
        type: 'page_done',
        pageId: page.id,
        title: page.title,
        blockCount: page.blocks.length + 1,
      });
    }
  }

  if (!signal.aborted) {
    emit({
      type: 'assistant_text',
      delta: `\n已完成「${rawOutline.siteName}」全部 ${plannedPages.length} 个页面的构建与跨页按钮路由绑定。点击画布任意画板即可切换编辑或按 ⌘I 试玩跳转。`,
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
