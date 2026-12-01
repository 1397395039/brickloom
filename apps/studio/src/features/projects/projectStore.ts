import { BRICK_CATALOG_MAP } from '@brick/bricks/catalog';
import {
  createEmptyPageDocument,
  generateSafeThemeFromSeed,
  PageDocumentSchema,
  type PageDocument,
  type ThemePresetId,
} from '@brick/spec';
import { createStarterCampaignDocument, loadSavedPageDocument, savePageDocument } from '../canvas/storage.js';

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
  canvasLayout?: ProjectCanvasLayout;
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
            return layout ? { ...p, canvasLayout: layout } : { ...p, canvasLayout: undefined };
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
): StudioProjectRecord[] {
  if (!updatedDoc && !updatedLayout) return projects;
  const now = new Date().toISOString();
  const safeLayout = updatedLayout ? sanitizeCanvasLayout(updatedLayout) : undefined;
  return projects.map((p) => {
    if (p.id !== activeId) return p;
    return {
      ...p,
      ...(updatedDoc
        ? {
            name: updatedDoc.title || p.name,
            updatedAt: now,
            document: updatedDoc,
          }
        : {}),
      ...(safeLayout ? { canvasLayout: safeLayout } : {}),
    };
  });
}

export function saveProjectState(
  projects: StudioProjectRecord[],
  activeId: string,
  updatedDoc?: PageDocument,
  updatedLayout?: ProjectCanvasLayout,
): StudioProjectRecord[] {
  const next = updateProjectListInMemory(projects, activeId, updatedDoc, updatedLayout);
  persistProjectsRaw(next, activeId);
  if (updatedDoc) {
    savePageDocument(updatedDoc);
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
  return {
    id: `proj_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`,
    name: doc.title || tpl.name,
    templateId: tpl.id,
    createdAt: now,
    updatedAt: now,
    document: doc,
  };
}

export function parseImportedPageJson(rawText: string): { ok: true; document: PageDocument } | { ok: false; error: string } {
  try {
    const parsed = JSON.parse(rawText);
    const checked = PageDocumentSchema.safeParse(parsed);
    if (!checked.success) {
      return {
        ok: false,
        error: `JSON 不符合 PageDocument 协议：${checked.error.issues[0]?.message || '结构错误'}`,
      };
    }
    return { ok: true, document: checked.data };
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
