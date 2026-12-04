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
  build: () => PageDocument;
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
  const doc = tpl.build();
  if (customName?.trim()) {
    doc.title = customName.trim();
  }
  const now = new Date().toISOString();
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
