import { z } from 'zod';
import {
  createEmptyPageDocument,
  PageDocumentSchema,
  UploadedAssetSchema,
  walkPageBlocks,
  type PageDocument,
  type UploadedAsset,
} from './page.js';
import { BrandThemeTokensSchema, generateSafeThemeFromSeed, type BrandThemeTokens } from './theme.js';

export const PAGE_LINK_PREFIX = 'page://';
export const PAGE_BACK_LINK = 'page://__back__';

export const SitePageCanvasPositionSchema = z.object({
  x: z.number().finite(),
  y: z.number().finite(),
});
export type SitePageCanvasPosition = z.infer<typeof SitePageCanvasPositionSchema>;

export const SitePageSchema = z.object({
  id: z.string().min(1),
  slug: z.string().min(1).default('/'),
  title: z.string().min(1).default('未命名页面'),
  isHome: z.boolean().default(false),
  document: PageDocumentSchema,
  canvasPosition: SitePageCanvasPositionSchema.optional(),
});
export type SitePage = z.infer<typeof SitePageSchema>;

export const SiteDocumentSchema = z.object({
  version: z.literal('2.0').default('2.0'),
  name: z.string().min(1).default('品牌营销应用'),
  homePageId: z.string().min(1),
  sharedTheme: BrandThemeTokensSchema,
  sharedAssets: z.array(UploadedAssetSchema).default([]),
  pages: z.array(SitePageSchema).min(1),
});
export type SiteDocument = z.infer<typeof SiteDocumentSchema>;

export interface SitePageSummary {
  id: string;
  slug: string;
  title: string;
  isHome: boolean;
}

export type BrickLinkTarget =
  | { kind: 'page'; pageId: string }
  | { kind: 'back' }
  | { kind: 'anchor'; anchor: string }
  | { kind: 'external'; url: string }
  | { kind: 'path'; path: string }
  | { kind: 'empty' };

export function buildPageLinkUrl(pageId: string): string {
  return `${PAGE_LINK_PREFIX}${pageId.trim()}`;
}

export function parseBrickLinkTarget(raw?: string | null): BrickLinkTarget {
  const trimmed = (raw ?? '').trim();
  if (!trimmed) return { kind: 'empty' };
  if (trimmed === PAGE_BACK_LINK) return { kind: 'back' };
  if (trimmed.startsWith(PAGE_LINK_PREFIX)) {
    const pageId = trimmed.slice(PAGE_LINK_PREFIX.length).trim();
    if (!pageId) return { kind: 'empty' };
    if (pageId === '__back__') return { kind: 'back' };
    return { kind: 'page', pageId };
  }
  if (trimmed.startsWith('#')) {
    return { kind: 'anchor', anchor: trimmed };
  }
  if (/^https?:\/\//i.test(trimmed) || /^mailto:/i.test(trimmed) || /^tel:/i.test(trimmed)) {
    return { kind: 'external', url: trimmed };
  }
  if (trimmed.startsWith('/')) {
    return { kind: 'path', path: normalizePageSlug(trimmed, trimmed === '/') };
  }
  return { kind: 'external', url: trimmed };
}

export function normalizePageSlug(raw: string, isHome = false): string {
  if (isHome) return '/';
  const cleaned = raw
    .trim()
    .toLowerCase()
    .replace(/^#+/, '')
    .replace(/^\/+|\/+$/g, '')
    .replace(/\s+/g, '-')
    .replace(/[^a-z0-9\u4e00-\u9fa5_-]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');
  if (!cleaned || cleaned === 'home' || cleaned === 'index') {
    return isHome ? '/' : `/${cleaned || 'page'}`;
  }
  return `/${cleaned}`;
}

export function ensureUniquePageSlug(
  desired: string,
  existingSlugs: Iterable<string>,
  isHome = false,
): string {
  if (isHome) return '/';
  const taken = new Set(Array.from(existingSlugs, (s) => s.trim().toLowerCase()));
  const base = normalizePageSlug(desired, false);
  if (base !== '/' && !taken.has(base)) {
    return base;
  }
  const stem = base === '/' ? '/page' : base;
  let suffix = 2;
  while (taken.has(`${stem}-${suffix}`)) {
    suffix += 1;
  }
  return `${stem}-${suffix}`;
}

export function createSitePageId(prefix = 'page'): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
}

export function createEmptySitePage(options: {
  id?: string;
  title?: string;
  slug?: string;
  isHome?: boolean;
  theme?: BrandThemeTokens;
  assets?: UploadedAsset[];
  document?: PageDocument;
  canvasPosition?: SitePageCanvasPosition;
}): SitePage {
  const isHome = Boolean(options.isHome);
  const title = (options.title ?? (isHome ? '首页' : '新页面')).trim() || '未命名页面';
  const slug = normalizePageSlug(options.slug ?? (isHome ? '/' : title), isHome);
  const doc =
    options.document ??
    createEmptyPageDocument({
      title,
      theme: options.theme ?? generateSafeThemeFromSeed({}),
      assets: options.assets ?? [],
      blocks: [],
    });

  return SitePageSchema.parse({
    id: options.id ?? createSitePageId(),
    slug,
    title,
    isHome,
    document: {
      ...doc,
      title: doc.title || title,
    },
    ...(options.canvasPosition ? { canvasPosition: options.canvasPosition } : {}),
  });
}

export function migratePageToSiteDocument(
  doc: PageDocument,
  options?: { name?: string; homePageId?: string },
): SiteDocument {
  const safeDoc = PageDocumentSchema.parse(doc);
  const homePageId = options?.homePageId || 'page_home';
  const siteName = (options?.name || safeDoc.title || '品牌营销活动页').trim();

  return SiteDocumentSchema.parse({
    version: '2.0',
    name: siteName,
    homePageId,
    sharedTheme: safeDoc.theme,
    sharedAssets: safeDoc.assets ?? [],
    pages: [
      {
        id: homePageId,
        slug: '/',
        title: safeDoc.title || '首页',
        isHome: true,
        document: safeDoc,
        canvasPosition: { x: 0, y: 0 },
      },
    ],
  });
}

export function normalizeSiteDocument(raw: unknown): SiteDocument {
  const v2 = SiteDocumentSchema.safeParse(raw);
  if (v2.success) {
    const parsed = v2.data;
    const validHome =
      parsed.pages.find((p) => p.id === parsed.homePageId) ??
      parsed.pages.find((p) => p.isHome) ??
      parsed.pages[0]!;
    const homePageId = validHome.id;
    const seenSlugs = new Set<string>(['/']);

    const pages: SitePage[] = parsed.pages.map((page) => {
      const isHome = page.id === homePageId;
      const slug = isHome ? '/' : ensureUniquePageSlug(page.slug, seenSlugs, false);
      seenSlugs.add(slug);
      return {
        ...page,
        isHome,
        slug,
        title: page.title.trim() || page.document.title || (isHome ? '首页' : '未命名页面'),
      };
    });

    return {
      ...parsed,
      homePageId,
      pages,
    };
  }

  const v1 = PageDocumentSchema.safeParse(raw);
  if (v1.success) {
    return migratePageToSiteDocument(v1.data);
  }

  throw new Error('文档不符合 PageDocument (v1.0) 或 SiteDocument (v2.0) 协议');
}

export function getSiteHomePage(site: SiteDocument): SitePage {
  return (
    site.pages.find((p) => p.id === site.homePageId) ??
    site.pages.find((p) => p.isHome) ??
    site.pages[0]!
  );
}

export function resolveSitePageBySlug(site: SiteDocument, rawSlug: string): SitePage | undefined {
  const cleaned = rawSlug.trim().replace(/^#/, '').split('?')[0] ?? '';
  if (!cleaned || cleaned === '/') {
    return getSiteHomePage(site);
  }
  const normalized = normalizePageSlug(cleaned, false);
  return site.pages.find((p) => p.slug === normalized || p.id === cleaned.replace(/^\//, ''));
}

export function toSitePageSummaries(site: SiteDocument): SitePageSummary[] {
  return site.pages.map((p) => ({
    id: p.id,
    slug: p.slug,
    title: p.title,
    isHome: p.id === site.homePageId || p.isHome,
  }));
}

export interface SiteRouteEdge {
  id: string;
  sourcePageId: string;
  targetPageId: string;
  blockId: string;
  blockType: string;
  fieldPath: string;
  label: string;
  broken: boolean;
}

const URL_KEY_RE = /^(?:url|href|link|.*(?:Url|Link|Href))$/;

function pickSiblingLabel(container: Record<string, unknown>, urlKey: string, fallback: string): string {
  const exactMap: Record<string, string[]> = {
    ctaUrl: ['ctaText', 'buttonText', 'label', 'name', 'title'],
    secondaryCtaUrl: ['secondaryCtaText', 'label'],
    buyUrl: ['buyButtonText', 'name', 'title'],
    linkUrl: ['label', 'title', 'text', 'name'],
    url: ['label', 'title', 'text', 'name'],
    href: ['label', 'title', 'text', 'name'],
  };
  const candidates = exactMap[urlKey] ?? ['ctaText', 'buttonText', 'label', 'title', 'name'];
  for (const key of candidates) {
    const val = container[key];
    if (typeof val === 'string' && val.trim()) {
      return val.trim().slice(0, 18);
    }
  }
  return fallback;
}

/**
 * Extracts all inter-page routing edges across a SiteDocument by inspecting every
 * URL/Link field in every block (including nested array items and slots).
 */
export function extractSiteRouteEdges(site: SiteDocument): SiteRouteEdge[] {
  const pageIds = new Set(site.pages.map((p) => p.id));
  const slugToPageId = new Map(site.pages.map((p) => [p.slug, p.id]));
  const edges: SiteRouteEdge[] = [];
  const seen = new Set<string>();

  for (const page of site.pages) {
    walkPageBlocks(page.document, (block) => {
      const scanRecord = (obj: Record<string, unknown>, pathPrefix: string, fallbackLabel: string) => {
        for (const [key, val] of Object.entries(obj)) {
          if (key === 'apiBinding' || key === 'styleConfig' || key === 'imageUrl' || key === 'logoUrl' || key === 'webhookUrl') {
            continue;
          }
          const fieldPath = pathPrefix ? `${pathPrefix}.${key}` : key;
          if (typeof val === 'string' && URL_KEY_RE.test(key)) {
            const parsed = parseBrickLinkTarget(val);
            let targetPageId: string | null = null;
            let broken = false;

            if (parsed.kind === 'page') {
              targetPageId = parsed.pageId;
              broken = !pageIds.has(parsed.pageId);
            } else if (parsed.kind === 'path') {
              const matched = slugToPageId.get(parsed.path);
              if (matched) {
                targetPageId = matched;
              }
            }

            if (targetPageId && targetPageId !== page.id) {
              const edgeKey = `${page.id}->${targetPageId}:${block.id}:${fieldPath}`;
              if (!seen.has(edgeKey)) {
                seen.add(edgeKey);
                edges.push({
                  id: `route:${edgeKey}`,
                  sourcePageId: page.id,
                  targetPageId,
                  blockId: block.id,
                  blockType: block.type,
                  fieldPath,
                  label: pickSiblingLabel(obj, key, fallbackLabel),
                  broken,
                });
              }
            }
          } else if (Array.isArray(val)) {
            val.forEach((item, idx) => {
              if (item && typeof item === 'object' && !Array.isArray(item)) {
                scanRecord(
                  item as Record<string, unknown>,
                  `${fieldPath}[${idx}]`,
                  fallbackLabel,
                );
              }
            });
          } else if (val && typeof val === 'object') {
            scanRecord(val as Record<string, unknown>, fieldPath, fallbackLabel);
          }
        }
      };

      const fallback =
        typeof block.props?.headline === 'string' && block.props.headline.trim()
          ? block.props.headline.trim().slice(0, 14)
          : block.type;
      scanRecord(block.props ?? {}, '', fallback);
    });
  }

  return edges;
}
