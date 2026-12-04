import { BRICK_CATALOG_MAP } from '@brick/bricks/catalog';
import {
  buildPageLinkUrl,
  createEmptyPageDocument,
  createEmptySitePage,
  ensureUniquePageSlug,
  generateSafeThemeFromSeed,
  getSiteHomePage,
  migratePageToSiteDocument,
  normalizeSiteDocument,
  PAGE_BACK_LINK,
  PageDocumentSchema,
  type PageDocument,
  type SiteDocument,
  type SitePage,
  type ThemePresetId,
} from '@brick/spec';
import {
  createStarterCampaignDocument,
  loadSavedPageDocument,
  savePageDocument,
  saveSiteDocument,
} from '../canvas/storage.js';

const PROJECTS_LIST_KEY = 'brick_studio_projects_v1';
const ACTIVE_PROJECT_KEY = 'brick_studio_active_project_v1';

export type ProjectViewportPreset = 'pc' | 'tablet' | 'h5';

export interface ProjectArtboardPositions {
  primary: { x: number; y: number };
  companion: { x: number; y: number } | null;
}

export interface ProjectCanvasLayout {
  viewportPreset: ProjectViewportPreset;
  customWidth?: number | null;
  dualArtboard: boolean;
  positions: ProjectArtboardPositions;
}

export interface StudioProjectRecord {
  id: string;
  name: string;
  templateId?: string;
  createdAt: string;
  updatedAt: string;
  document: PageDocument;
  site?: SiteDocument;
  canvasLayout?: ProjectCanvasLayout;
}

export function getProjectSite(project: Pick<StudioProjectRecord, 'name' | 'document' | 'site'>): SiteDocument {
  if (project.site) {
    try {
      return normalizeSiteDocument(project.site);
    } catch {
      // Fall through to migrating single-page document
    }
  }
  return migratePageToSiteDocument(project.document, { name: project.name });
}

export type SubPagePresetId = 'blank' | 'detail' | 'pricing' | 'lead';

export function createSitePageFromPreset(
  site: SiteDocument,
  preset: SubPagePresetId,
  artboardWidth = 1280,
): SitePage {
  const existingSlugs = site.pages.map((p) => p.slug);
  const homePage = getSiteHomePage(site);
  const homeUrl = buildPageLinkUrl(homePage.id);

  // Place new page neatly to the right of the rightmost existing artboard
  let maxRightX = 0;
  let baseY = 0;
  site.pages.forEach((p, idx) => {
    const pos = p.canvasPosition ?? { x: idx * (artboardWidth + 120), y: 0 };
    if (idx === 0) baseY = pos.y;
    maxRightX = Math.max(maxRightX, pos.x + artboardWidth);
  });
  const canvasPosition = { x: Math.round(maxRightX + 120), y: Math.round(baseY) };

  const makeNavBlock = (currentTitle: string) =>
    makeBlock('SiteNavbar', 0, {
      brandText: site.sharedTheme.brandName,
      links: [
        { label: homePage.title.slice(0, 8) || '首页', linkUrl: homeUrl },
        { label: currentTitle, linkUrl: '#hero' },
      ],
      ctaText: '返回首页',
      ctaUrl: PAGE_BACK_LINK,
    });

  if (preset === 'detail') {
    const title = '商品详情';
    const slug = ensureUniquePageSlug('/detail', existingSlugs, false);
    const doc = createEmptyPageDocument({
      title: `${site.sharedTheme.brandName} · ${title}`,
      theme: site.sharedTheme,
      assets: site.sharedAssets,
      blocks: [
        makeNavBlock(title),
        makeBlock('HeroPromo', 1, {
          headline: '星级旗舰单品深度拆解，一眼看懂核心工艺',
          subheadline: '严选原料与实验室级品控标准，支持 7 天无忧退换与顺丰直发',
          ctaText: '返回活动主会场',
          ctaUrl: homeUrl,
          secondaryCtaText: '返回上一页',
          secondaryCtaUrl: PAGE_BACK_LINK,
        }),
        makeBlock('FeatureBento', 2, { title: '核心工艺与参数对比', subtitle: '用真实细节说话' }),
        makeBlock('FaqAccordion', 3),
      ],
    });
    return createEmptySitePage({ title, slug, isHome: false, document: doc, canvasPosition });
  }

  if (preset === 'pricing') {
    const title = '套餐定价';
    const slug = ensureUniquePageSlug('/pricing', existingSlugs, false);
    const doc = createEmptyPageDocument({
      title: `${site.sharedTheme.brandName} · ${title}`,
      theme: site.sharedTheme,
      assets: site.sharedAssets,
      blocks: [
        makeNavBlock(title),
        makeBlock('PricingTiers', 1, {
          title: '选择适合你的版本方案',
          subtitle: '支持企业采购发票与专属客服顾问',
        }),
        makeBlock('MarqueeReviews', 2, { title: '老客户真实口碑' }),
        makeBlock('FaqAccordion', 3),
      ],
    });
    return createEmptySitePage({ title, slug, isHome: false, document: doc, canvasPosition });
  }

  if (preset === 'lead') {
    const title = '预约咨询';
    const slug = ensureUniquePageSlug('/contact', existingSlugs, false);
    const doc = createEmptyPageDocument({
      title: `${site.sharedTheme.brandName} · ${title}`,
      theme: site.sharedTheme,
      assets: site.sharedAssets,
      blocks: [
        makeNavBlock(title),
        makeBlock('LeadForm', 1, {
          title: '预约专属顾问与限时体验资格',
          submitText: '提交预约信息',
        }),
        makeBlock('FaqAccordion', 2),
      ],
    });
    return createEmptySitePage({ title, slug, isHome: false, document: doc, canvasPosition });
  }

  const title = `页面 ${site.pages.length + 1}`;
  const slug = ensureUniquePageSlug(`/page-${site.pages.length + 1}`, existingSlugs, false);
  const doc = createEmptyPageDocument({
    title,
    theme: site.sharedTheme,
    assets: site.sharedAssets,
    blocks: [makeNavBlock(title)],
  });
  return createEmptySitePage({ title, slug, isHome: false, document: doc, canvasPosition });
}

export function createDefaultCanvasLayout(): ProjectCanvasLayout {
  return {
    viewportPreset: 'pc',
    dualArtboard: false,
    positions: {
      primary: { x: 0, y: 0 },
      companion: null,
    },
  };
}

function isFinitePoint(val: unknown): val is { x: number; y: number } {
  if (!val || typeof val !== 'object') return false;
  const p = val as Record<string, unknown>;
  return typeof p.x === 'number' && Number.isFinite(p.x) && typeof p.y === 'number' && Number.isFinite(p.y);
}

export function sanitizeCanvasLayout(raw: unknown): ProjectCanvasLayout | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
  const obj = raw as Record<string, unknown>;
  const viewportPreset: ProjectViewportPreset =
    obj.viewportPreset === 'pc' || obj.viewportPreset === 'tablet' || obj.viewportPreset === 'h5'
      ? obj.viewportPreset
      : 'pc';
  const dualArtboard = typeof obj.dualArtboard === 'boolean' ? obj.dualArtboard : false;
  const customWidth =
    typeof obj.customWidth === 'number' &&
    Number.isFinite(obj.customWidth) &&
    obj.customWidth >= 320 &&
    obj.customWidth <= 1920
      ? Math.round(obj.customWidth)
      : null;
  const rawPositions =
    obj.positions && typeof obj.positions === 'object' ? (obj.positions as Record<string, unknown>) : null;
  const primary = isFinitePoint(rawPositions?.primary)
    ? { x: Math.round(rawPositions.primary.x * 100) / 100, y: Math.round(rawPositions.primary.y * 100) / 100 }
    : { x: 0, y: 0 };
  const companion = isFinitePoint(rawPositions?.companion)
    ? { x: Math.round(rawPositions.companion.x * 100) / 100, y: Math.round(rawPositions.companion.y * 100) / 100 }
    : null;
  return {
    viewportPreset,
    ...(customWidth !== null ? { customWidth } : {}),
    dualArtboard,
    positions: { primary, companion },
  };
}

export interface CampaignTemplateDef {
  id: string;
  name: string;
  tagline: string;
  preset: ThemePresetId;
  seedHex: string;
  pageCount?: number;
  build: () => PageDocument;
  buildSite?: () => SiteDocument;
}

function makeBlock(type: string, idx: number, propOverrides: Record<string, unknown> = {}) {
  const entry = BRICK_CATALOG_MAP.get(type);
  const defaults = entry ? structuredClone(entry.defaultProps as Record<string, unknown>) : {};
  return {
    id: `${type.toLowerCase()}-tpl-${idx + 1}`,
    type,
    props: { ...defaults, ...propOverrides },
  };
}

export const CAMPAIGN_TEMPLATES: readonly CampaignTemplateDef[] = [
  {
    id: 'multipage-ecommerce-funnel',
    name: '电商大促 3 页转化漏斗',
    tagline: '活动主会场 + 爆款与套餐方案 + 预约答疑，全站导航与跨页按钮已连线',
    preset: 'promo-vitality',
    seedHex: '#0052FF',
    pageCount: 3,
    build: () => createStarterCampaignDocument(),
    buildSite: () => {
      const theme = generateSafeThemeFromSeed({
        brandName: 'KŌHĪ 焙所',
        preset: 'promo-vitality',
        seedHex: '#0052FF',
      });
      const homeId = 'page_home';
      const productsId = 'page_products';
      const contactId = 'page_contact';
      const navLinks = [
        { label: '活动首页', linkUrl: buildPageLinkUrl(homeId) },
        { label: '爆款与方案', linkUrl: buildPageLinkUrl(productsId) },
        { label: '预约试饮', linkUrl: buildPageLinkUrl(contactId) },
      ];
      const makeNav = (idx: number, ctaTarget: string) =>
        makeBlock('SiteNavbar', idx, {
          brandText: theme.brandName,
          links: navLinks,
          ctaText: '立即预约',
          ctaUrl: ctaTarget,
          sticky: true,
        });
      const homeDoc = createEmptyPageDocument({
        title: 'KŌHĪ 焙所 · 双十一限时主会场',
        description: '48小时现烘精品咖啡挂耳限时买一送一',
        theme,
        blocks: [
          makeNav(0, buildPageLinkUrl(contactId)),
          makeBlock('CountdownBar', 1, { ctaText: '直达爆款会场', ctaUrl: buildPageLinkUrl(productsId) }),
          makeBlock('HeroPromo', 2, {
            headline: '现烘精品挂耳限时买一送一，双十一开抢',
            subheadline: '48 小时内新鲜烘焙直发，精选埃塞与哥伦比亚单一产地庄园豆',
            imageUrl: 'art://coffee-roast',
            ctaText: '选购爆款组合',
            ctaUrl: buildPageLinkUrl(productsId),
            secondaryCtaText: '预约企业试饮',
            secondaryCtaUrl: buildPageLinkUrl(contactId),
          }),
          makeBlock('CouponStrip', 3),
          makeBlock('FeatureBento', 4),
        ],
      });
      const prodDefaults = (BRICK_CATALOG_MAP.get('ProductShowcase')?.defaultProps ?? {}) as Record<string, any>;
      const tierDefaults = (BRICK_CATALOG_MAP.get('PricingTiers')?.defaultProps ?? {}) as Record<string, any>;
      const productsDoc = createEmptyPageDocument({
        title: '爆款与套餐方案',
        description: '多款精品挂耳组合与企业礼盒套餐对比',
        theme,
        blocks: [
          makeNav(10, buildPageLinkUrl(contactId)),
          makeBlock('ProductShowcase', 11, {
            products: Array.isArray(prodDefaults.products)
              ? prodDefaults.products.map((item: any) => ({ ...item, buyUrl: buildPageLinkUrl(contactId) }))
              : [],
          }),
          makeBlock('PricingTiers', 12, {
            tiers: Array.isArray(tierDefaults.tiers)
              ? tierDefaults.tiers.map((item: any) => ({ ...item, ctaUrl: buildPageLinkUrl(contactId) }))
              : [],
          }),
          makeBlock('StickyBottomCta', 13, {
            ctaText: '立即锁单预约',
            ctaUrl: buildPageLinkUrl(contactId),
          }),
        ],
      });
      const contactDoc = createEmptyPageDocument({
        title: '预约试饮与答疑',
        description: '在线预约试饮礼盒与活动常见问题',
        theme,
        blocks: [
          makeNav(20, '#lead-form'),
          makeBlock('LeadForm', 21, { title: '登记领取免费试饮装与大促专享券' }),
          makeBlock('MarqueeReviews', 22),
          makeBlock('FaqAccordion', 23),
        ],
      });
      return normalizeSiteDocument({
        version: '2.0',
        name: 'KŌHĪ 焙所 3页大促站点',
        homePageId: homeId,
        sharedTheme: theme,
        sharedAssets: [],
        pages: [
          { id: homeId, slug: '/', title: '活动首页', isHome: true, document: homeDoc, canvasPosition: { x: 0, y: 0 } },
          { id: productsId, slug: '/products', title: '爆款与方案', isHome: false, document: productsDoc, canvasPosition: { x: 1436, y: 0 } },
          { id: contactId, slug: '/contact', title: '预约试饮', isHome: false, document: contactDoc, canvasPosition: { x: 2872, y: 0 } },
        ],
      });
    },
  },
  {
    id: 'multipage-brand-flagship',
    name: '高定品牌 4 页旗舰官网',
    tagline: '品牌首页 + 系列画廊 + 版本定价 + 预约品鉴，极简高定视觉与完整导航路由',
    preset: 'minimal-editorial',
    seedHex: '#18181B',
    pageCount: 4,
    build: () => createStarterCampaignDocument(),
    buildSite: () => {
      const theme = generateSafeThemeFromSeed({
        brandName: 'ATELIER STUDIO',
        preset: 'minimal-editorial',
        seedHex: '#18181B',
      });
      const homeId = 'page_home';
      const collectionId = 'page_collection';
      const pricingId = 'page_pricing';
      const bookingId = 'page_booking';
      const navLinks = [
        { label: '首页', linkUrl: buildPageLinkUrl(homeId) },
        { label: '限定系列', linkUrl: buildPageLinkUrl(collectionId) },
        { label: '礼盒定价', linkUrl: buildPageLinkUrl(pricingId) },
        { label: '预约品鉴', linkUrl: buildPageLinkUrl(bookingId) },
      ];
      const makeNav = (idx: number) =>
        makeBlock('SiteNavbar', idx, {
          brandText: theme.brandName,
          links: navLinks,
          ctaText: '私享预约',
          ctaUrl: buildPageLinkUrl(bookingId),
          sticky: true,
        });
      return normalizeSiteDocument({
        version: '2.0',
        name: 'ATELIER 4页品牌官网',
        homePageId: homeId,
        sharedTheme: theme,
        sharedAssets: [],
        pages: [
          {
            id: homeId,
            slug: '/',
            title: '品牌首页',
            isHome: true,
            canvasPosition: { x: 0, y: 0 },
            document: createEmptyPageDocument({
              title: 'ATELIER STUDIO 旗舰官网',
              theme,
              blocks: [
                makeNav(0),
                makeBlock('HeroPromo', 1, {
                  headline: '建筑美学与器物工艺的新季限定系列',
                  subheadline: '限量编号出品 · 天然矿物釉面 · 线下空间私享品鉴',
                  imageUrl: 'art://minimal-arch',
                  ctaText: '浏览限定系列',
                  ctaUrl: buildPageLinkUrl(collectionId),
                  secondaryCtaText: '预约私享品鉴',
                  secondaryCtaUrl: buildPageLinkUrl(bookingId),
                }),
                makeBlock('FeatureBento', 2, { title: '工艺与材质哲学' }),
              ],
            }),
          },
          {
            id: collectionId,
            slug: '/collection',
            title: '限定系列',
            isHome: false,
            canvasPosition: { x: 1436, y: 0 },
            document: createEmptyPageDocument({
              title: '限定系列画廊',
              theme,
              blocks: [
                makeNav(10),
                makeBlock('ProductShowcase', 11, { title: '2026 限定器物陈列' }),
                makeBlock('MarqueeReviews', 12, { title: '藏家与设计师评价' }),
              ],
            }),
          },
          {
            id: pricingId,
            slug: '/pricing',
            title: '礼盒定价',
            isHome: false,
            canvasPosition: { x: 2872, y: 0 },
            document: createEmptyPageDocument({
              title: '礼盒版本与企业定制',
              theme,
              blocks: [
                makeNav(20),
                makeBlock('PricingTiers', 21, { title: '礼盒配置与定制方案' }),
                makeBlock('FaqAccordion', 22),
              ],
            }),
          },
          {
            id: bookingId,
            slug: '/booking',
            title: '预约品鉴',
            isHome: false,
            canvasPosition: { x: 4308, y: 0 },
            document: createEmptyPageDocument({
              title: '预约线下私享空间',
              theme,
              blocks: [
                makeNav(30),
                makeBlock('LeadForm', 31, { title: '预约空间顾问一对一品鉴', submitText: '锁定品鉴席位' }),
              ],
            }),
          },
        ],
      });
    },
  },
  {
    id: 'multipage-tech-launch',
    name: '科技旗舰 3 页发布盛典',
    tagline: '暗黑精密科技风：首发主会场 + 版本与参数对比 + 抢先预订与 FAQ',
    preset: 'tech-noir',
    seedHex: '#3B82F6',
    pageCount: 3,
    build: () => createStarterCampaignDocument(),
    buildSite: () => {
      const theme = generateSafeThemeFromSeed({
        brandName: 'SONIC LAB',
        preset: 'tech-noir',
        seedHex: '#3B82F6',
      });
      const homeId = 'page_home';
      const specsId = 'page_specs';
      const preorderId = 'page_preorder';
      const navLinks = [
        { label: '发布主会场', linkUrl: buildPageLinkUrl(homeId) },
        { label: '版本配置', linkUrl: buildPageLinkUrl(specsId) },
        { label: '抢先预订', linkUrl: buildPageLinkUrl(preorderId) },
      ];
      const makeNav = (idx: number) =>
        makeBlock('SiteNavbar', idx, {
          brandText: theme.brandName,
          links: navLinks,
          ctaText: '立即预订',
          ctaUrl: buildPageLinkUrl(preorderId),
          sticky: true,
        });
      return normalizeSiteDocument({
        version: '2.0',
        name: 'SONIC PRO 3页发布会',
        homePageId: homeId,
        sharedTheme: theme,
        sharedAssets: [],
        pages: [
          {
            id: homeId,
            slug: '/',
            title: '发布主会场',
            isHome: true,
            canvasPosition: { x: 0, y: 0 },
            document: createEmptyPageDocument({
              title: 'SONIC PRO 旗舰降噪耳机首发',
              theme,
              blocks: [
                makeNav(0),
                makeBlock('CountdownBar', 1, { title: '首销早鸟立减 ¥300 倒计时', ctaUrl: buildPageLinkUrl(preorderId) }),
                makeBlock('HeroPromo', 2, {
                  headline: '静谧之上，听见每一帧母带级声场',
                  subheadline: '自研 52dB 深度降噪芯片 · 48 小时续航 · 钛合金腔体',
                  imageUrl: 'art://tech-wave',
                  ctaText: '查看版本配置',
                  ctaUrl: buildPageLinkUrl(specsId),
                  secondaryCtaText: '立即预订立减 ¥300',
                  secondaryCtaUrl: buildPageLinkUrl(preorderId),
                }),
                makeBlock('FeatureBento', 3, { title: '核心声学指标' }),
              ],
            }),
          },
          {
            id: specsId,
            slug: '/specs',
            title: '版本配置',
            isHome: false,
            canvasPosition: { x: 1436, y: 0 },
            document: createEmptyPageDocument({
              title: '版本配置与首发权益',
              theme,
              blocks: [
                makeNav(10),
                makeBlock('PricingTiers', 11, { title: '选择你的版本配置' }),
                makeBlock('StickyBottomCta', 12, { priceText: '¥1,299', originalPriceText: '¥1,599', ctaUrl: buildPageLinkUrl(preorderId) }),
              ],
            }),
          },
          {
            id: preorderId,
            slug: '/preorder',
            title: '抢先预订',
            isHome: false,
            canvasPosition: { x: 2872, y: 0 },
            document: createEmptyPageDocument({
              title: '锁单预订与答疑',
              theme,
              blocks: [
                makeNav(20),
                makeBlock('LeadForm', 21, { title: '登记锁定首销立减 ¥300 资格', submitText: '立即锁单' }),
                makeBlock('FaqAccordion', 22),
              ],
            }),
          },
        ],
      });
    },
  },
  {
    id: 'ecommerce-flash',
    name: '电商限时大促专场',
    tagline: '倒计时 + 首屏 + 领券 + 爆款货架 + 口碑 + 吸底栏',
    preset: 'promo-vitality',
    seedHex: '#0052FF',
    build: () => createStarterCampaignDocument(),
  },
  {
    id: 'brand-launch',
    name: '高定新品首发画廊',
    tagline: '克制编辑风首屏 + 卖点 Bento + 套装对比 + 预约留资',
    preset: 'minimal-editorial',
    seedHex: '#18181B',
    build: () =>
      createEmptyPageDocument({
        title: 'ATELIER 新季限定系列首发',
        description: '设计感新品首发专场，限量编号发售与会员专属权益',
        theme: generateSafeThemeFromSeed({
          brandName: 'ATELIER STUDIO',
          preset: 'minimal-editorial',
          seedHex: '#18181B',
        }),
        blocks: [
          makeBlock('HeroPromo', 0, {
            headline: '新季限定系列，现已开启全球首发预订',
            subheadline: '严选天然工艺材质，每件附独立收藏编号与 30 天无忧品鉴保障',
            imageUrl: 'art://minimal-arch',
            ctaText: '预约首发席位',
            ctaUrl: '#lead-form',
          }),
          makeBlock('FeatureBento', 1, { title: '设计工艺与材质亮点', subtitle: '细节决定长期使用体验' }),
          makeBlock('PricingTiers', 2, { title: '首发版本与礼盒方案', subtitle: '支持企业定制刻字与专享顺丰直发' }),
          makeBlock('LeadForm', 3, { title: '登记首发品鉴与优先购资格' }),
          makeBlock('FaqAccordion', 4),
        ],
      }),
  },
  {
    id: 'tech-noir-launch',
    name: '数码旗舰黑金发布会',
    tagline: '暗黑精密科技风 + 核心参数 Bento + 规格价位 + 预购吸底',
    preset: 'tech-noir',
    seedHex: '#3B82F6',
    build: () =>
      createEmptyPageDocument({
        title: 'SONIC PRO 旗舰降噪耳机首发',
        description: '次世代声学架构，首销立减与 24 期免息权益',
        theme: generateSafeThemeFromSeed({
          brandName: 'SONIC LAB',
          preset: 'tech-noir',
          seedHex: '#3B82F6',
        }),
        blocks: [
          makeBlock('CountdownBar', 0, { title: '首销早鸟立减 ¥300 倒计时' }),
          makeBlock('HeroPromo', 1, {
            headline: '静谧之上，听见每一帧母带级声场',
            subheadline: '自研 52dB 深度降噪芯片 · 48 小时超长续航 · 钛合金轻量化机身',
            imageUrl: 'art://tech-wave',
            ctaText: '立即锁单立减 ¥300',
            ctaUrl: '#pricing',
          }),
          makeBlock('FeatureBento', 2, { title: '硬核声学指标一览', subtitle: '实验室实测数据' }),
          makeBlock('PricingTiers', 3, { title: '选择你的版本配置', subtitle: '首销期加赠官方皮质收纳盒' }),
          makeBlock('FaqAccordion', 4),
          makeBlock('StickyBottomCta', 5, { priceText: '¥1,299', originalPriceText: '¥1,599', ctaText: '立即预订' }),
        ],
      }),
  },
  {
    id: 'salon-lead',
    name: '东方茶室 / 线下活动报名',
    tagline: '自然雅致绿调 + 活动亮点 + 口碑背书 + 报名表单 + 问答',
    preset: 'fresh-craft',
    seedHex: '#1F5C4A',
    build: () =>
      createEmptyPageDocument({
        title: '山涧茶事 · 春季线下品鉴沙龙报名',
        description: '限量 30 席线下品鉴会，报名即赠随行茶礼',
        theme: generateSafeThemeFromSeed({
          brandName: '山涧茶事',
          preset: 'fresh-craft',
          seedHex: '#1F5C4A',
        }),
        blocks: [
          makeBlock('HeroPromo', 0, {
            headline: '春日头采新茶线下品鉴沙龙，限额 30 席',
            subheadline: '国家一级评茶师现场冲泡讲解，到场即赠定制春茶品鉴礼盒',
            imageUrl: 'art://botanical-tea',
            ctaText: '立即报名占座',
            ctaUrl: '#lead-form',
          }),
          makeBlock('FeatureBento', 1, { title: '本场沙龙专属体验', subtitle: '沉浸式品鉴与茶礼权益' }),
          makeBlock('MarqueeReviews', 2, { title: '往期茶友真实反馈', subtitle: '累计举办 42 场高口碑私享会' }),
          makeBlock('LeadForm', 3, { title: '填写信息锁定本场席位', submitText: '提交报名申请' }),
          makeBlock('FaqAccordion', 4),
        ],
      }),
  },
  {
    id: 'blank',
    name: '空白活动页',
    tagline: '从零开始自由拖拽积木或交给 AI 生成',
    preset: 'promo-vitality',
    seedHex: '#0052FF',
    build: () =>
      createEmptyPageDocument({
        title: '新建空白营销活动页',
        description: '',
        theme: generateSafeThemeFromSeed({ brandName: '新品牌', preset: 'promo-vitality', seedHex: '#0052FF' }),
        blocks: [],
      }),
  },
];

export function persistProjectsToStorage(
  projects: StudioProjectRecord[],
  activeId: string,
): { ok: boolean; message?: string } {
  try {
    window.localStorage.setItem(PROJECTS_LIST_KEY, JSON.stringify(projects));
    window.localStorage.setItem(ACTIVE_PROJECT_KEY, activeId);
    return { ok: true };
  } catch (err: any) {
    return {
      ok: false,
      message: err?.name === 'QuotaExceededError'
        ? '多项目本地存储空间已接近上限，建议清理不再使用的旧项目或导出备份'
        : '项目列表保存失败',
    };
  }
}

function persistProjectsRaw(projects: StudioProjectRecord[], activeId: string): boolean {
  return persistProjectsToStorage(projects, activeId).ok;
}

export function loadStudioProjects(): { projects: StudioProjectRecord[]; activeId: string } {
  try {
    const raw = window.localStorage.getItem(PROJECTS_LIST_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) {
        const projects = parsed
          .filter((p: any) => p && typeof p.id === 'string' && p.document && Array.isArray(p.document.blocks))
          .map((p: any) => {
            const layout = sanitizeCanvasLayout(p.canvasLayout);
            let site: SiteDocument | undefined;
            if (p.site) {
              try {
                site = normalizeSiteDocument(p.site);
              } catch {
                site = migratePageToSiteDocument(p.document, { name: p.name });
              }
            }
            return {
              ...p,
              ...(site ? { site } : {}),
              canvasLayout: layout,
            };
          }) as StudioProjectRecord[];
        if (projects.length > 0) {
          const savedActive = window.localStorage.getItem(ACTIVE_PROJECT_KEY);
          const activeId = projects.some((p) => p.id === savedActive) ? savedActive! : projects[0]!.id;
          return { projects, activeId };
        }
      }
    }
  } catch {
    // Fall back to migrating existing single-page draft
  }

  const migratedDoc = loadSavedPageDocument();
  const now = new Date().toISOString();
  const initial: StudioProjectRecord = {
    id: 'proj_default',
    name: migratedDoc.title || '默认营销活动页',
    templateId: 'ecommerce-flash',
    createdAt: now,
    updatedAt: now,
    document: migratedDoc,
  };
  persistProjectsRaw([initial], initial.id);
  return { projects: [initial], activeId: initial.id };
}

export function updateProjectListInMemory(
  projects: StudioProjectRecord[],
  activeId: string,
  updatedDoc?: PageDocument,
  updatedLayout?: ProjectCanvasLayout,
  updatedSite?: SiteDocument,
): StudioProjectRecord[] {
  if (!updatedDoc && !updatedLayout && !updatedSite) return projects;
  const now = new Date().toISOString();
  const safeLayout = updatedLayout ? sanitizeCanvasLayout(updatedLayout) : undefined;
  return projects.map((p) => {
    if (p.id !== activeId) return p;
    const nextDoc = updatedDoc ?? (updatedSite ? getSiteHomePage(updatedSite).document : undefined);
    return {
      ...p,
      ...(nextDoc
        ? {
            name: updatedSite?.name || nextDoc.title || p.name,
            updatedAt: now,
            document: nextDoc,
          }
        : {}),
      ...(updatedSite ? { site: updatedSite, updatedAt: now } : {}),
      ...(safeLayout ? { canvasLayout: safeLayout } : {}),
    };
  });
}

export function saveProjectState(
  projects: StudioProjectRecord[],
  activeId: string,
  updatedDoc?: PageDocument,
  updatedLayout?: ProjectCanvasLayout,
  updatedSite?: SiteDocument,
): StudioProjectRecord[] {
  const next = updateProjectListInMemory(projects, activeId, updatedDoc, updatedLayout, updatedSite);
  persistProjectsRaw(next, activeId);
  if (updatedDoc) {
    savePageDocument(updatedDoc);
  }
  if (updatedSite) {
    saveSiteDocument(updatedSite);
  }
  return next;
}

export function createProjectRecord(templateId: string, customName?: string): StudioProjectRecord {
  const tpl = CAMPAIGN_TEMPLATES.find((t) => t.id === templateId) ?? CAMPAIGN_TEMPLATES[0]!;
  const now = new Date().toISOString();
  if (tpl.buildSite) {
    const builtSite = tpl.buildSite();
    if (customName?.trim()) {
      builtSite.name = customName.trim();
    }
    const homeDoc = getSiteHomePage(builtSite).document;
    return {
      id: `proj_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`,
      name: builtSite.name || tpl.name,
      templateId: tpl.id,
      createdAt: now,
      updatedAt: now,
      document: homeDoc,
      site: builtSite,
    };
  }
  const doc = tpl.build();
  if (customName?.trim()) {
    doc.title = customName.trim();
  }
  const site = migratePageToSiteDocument(doc, { name: doc.title || tpl.name });
  return {
    id: `proj_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`,
    name: doc.title || tpl.name,
    templateId: tpl.id,
    createdAt: now,
    updatedAt: now,
    document: doc,
    site,
  };
}

export function parseImportedPageJson(
  rawText: string,
): { ok: true; document: PageDocument; site: SiteDocument } | { ok: false; error: string } {
  try {
    const parsed = JSON.parse(rawText);
    if (parsed && typeof parsed === 'object' && parsed.version === '2.0') {
      const site = normalizeSiteDocument(parsed);
      return { ok: true, document: getSiteHomePage(site).document, site };
    }
    const checked = PageDocumentSchema.safeParse(parsed);
    if (!checked.success) {
      return {
        ok: false,
        error: `JSON 不符合 PageDocument / SiteDocument 协议：${checked.error.issues[0]?.message || '结构错误'}`,
      };
    }
    const site = migratePageToSiteDocument(checked.data);
    return { ok: true, document: checked.data, site };
  } catch (err: any) {
    return { ok: false, error: `JSON 解析失败：${err?.message || '格式无效'}` };
  }
}

export function downloadPageDocumentJson(doc: PageDocument) {
  const blob = new Blob([JSON.stringify(doc, null, 2)], { type: 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  const safeName = (doc.title || 'page').replace(/[\\/:*?"<>|\s]+/g, '-');
  a.href = url;
  a.download = `${safeName}.schema.json`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export function downloadSiteDocumentJson(site: SiteDocument) {
  const blob = new Blob([JSON.stringify(site, null, 2)], { type: 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  const safeName = (site.name || 'site').replace(/[\\/:*?"<>|\s]+/g, '-');
  a.href = url;
  a.download = `${safeName}.site.schema.json`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}
