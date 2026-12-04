import { z } from 'zod';
import {
  createEmptyPageDocument,
  PageDocumentSchema,
  UploadedAssetSchema,
  walkPageBlocks,
  type BrickNode,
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

export const SiteRoutingModeSchema = z.enum(['hash', 'clean']);
export type SiteRoutingMode = z.infer<typeof SiteRoutingModeSchema>;

export const SiteDocumentSchema = z.object({
  version: z.literal('2.0').default('2.0'),
  name: z.string().min(1).default('品牌营销应用'),
  homePageId: z.string().min(1),
  routingMode: SiteRoutingModeSchema.default('hash'),
  sharedTheme: BrandThemeTokensSchema,
  sharedAssets: z.array(UploadedAssetSchema).default([]),
  pages: z.array(SitePageSchema).min(1),
});
export type SiteDocument = z.infer<typeof SiteDocumentSchema>;

export interface SitePageBlockSummary {
  id: string;
  type: string;
  label: string;
}

export interface SitePageSummary {
  id: string;
  slug: string;
  title: string;
  isHome: boolean;
  blocks?: readonly SitePageBlockSummary[];
}

export type BrickLinkTarget =
  | { kind: 'page'; pageId: string; targetBlockId?: string }
  | { kind: 'back' }
  | { kind: 'anchor'; anchor: string }
  | { kind: 'external'; url: string }
  | { kind: 'path'; path: string }
  | { kind: 'empty' };

export function buildPageLinkUrl(pageId: string, targetBlockId?: string): string {
  const cleanPageId = pageId.trim();
  const cleanBlockId = (targetBlockId ?? '').trim().replace(/^#+/, '');
  return cleanBlockId
    ? `${PAGE_LINK_PREFIX}${cleanPageId}#${cleanBlockId}`
    : `${PAGE_LINK_PREFIX}${cleanPageId}`;
}

export function parseBrickLinkTarget(raw?: string | null): BrickLinkTarget {
  const trimmed = (raw ?? '').trim();
  if (!trimmed) return { kind: 'empty' };
  if (trimmed === PAGE_BACK_LINK) return { kind: 'back' };
  if (trimmed.startsWith(PAGE_LINK_PREFIX)) {
    const rest = trimmed.slice(PAGE_LINK_PREFIX.length).trim();
    if (!rest) return { kind: 'empty' };
    const hashIdx = rest.indexOf('#');
    const pageId = (hashIdx >= 0 ? rest.slice(0, hashIdx) : rest).trim();
    if (!pageId) return { kind: 'empty' };
    if (pageId === '__back__') return { kind: 'back' };
    const targetBlockId = hashIdx >= 0 ? rest.slice(hashIdx + 1).trim().replace(/^#+/, '') : '';
    return targetBlockId
      ? { kind: 'page', pageId, targetBlockId }
      : { kind: 'page', pageId };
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

function summarizeBlockLabelForSite(block: BrickNode): string {
  const props = (block.props ?? {}) as Record<string, unknown>;
  const candidates = [props.headline, props.title, props.brandText, props.priceText];
  for (const cand of candidates) {
    if (typeof cand === 'string' && cand.trim()) {
      return cand.trim().slice(0, 22);
    }
  }
  return block.type;
}

export function toSitePageSummaries(site: SiteDocument): SitePageSummary[] {
  return site.pages.map((p) => {
    const blocks: SitePageBlockSummary[] = [];
    walkPageBlocks(p.document, (block) => {
      blocks.push({
        id: block.id,
        type: block.type,
        label: summarizeBlockLabelForSite(block),
      });
    });
    return {
      id: p.id,
      slug: p.slug,
      title: p.title,
      isHome: p.id === site.homePageId || p.isHome,
      blocks,
    };
  });
}

export interface SiteRouteEdge {
  id: string;
  sourcePageId: string;
  targetPageId: string;
  targetBlockId?: string;
  samePage?: boolean;
  blockId: string;
  blockType: string;
  fieldPath: string;
  label: string;
  rawUrl?: string;
  broken: boolean;
  brokenBlock?: boolean;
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
 * Extracts all inter-page and same-page module routing edges across a SiteDocument
 * by inspecting every URL/Link field in every block (including nested array items and slots).
 */
export function extractSiteRouteEdges(site: SiteDocument): SiteRouteEdge[] {
  const pageIds = new Set(site.pages.map((p) => p.id));
  const slugToPageId = new Map(site.pages.map((p) => [p.slug, p.id]));
  const blockIdsByPage = new Map<string, Set<string>>();

  for (const page of site.pages) {
    const set = new Set<string>();
    walkPageBlocks(page.document, (b) => {
      if (b.id) set.add(b.id);
    });
    blockIdsByPage.set(page.id, set);
  }

  const edges: SiteRouteEdge[] = [];
  const seen = new Set<string>();

  for (const page of site.pages) {
    const currentPageBlockIds = blockIdsByPage.get(page.id) ?? new Set<string>();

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
            let targetBlockId: string | undefined;
            let broken = false;
            let brokenBlock = false;
            let samePage = false;

            if (parsed.kind === 'page') {
              targetPageId = parsed.pageId;
              targetBlockId = parsed.targetBlockId;
              const targetExists = pageIds.has(parsed.pageId);
              broken = !targetExists;
              if (targetExists && targetBlockId) {
                brokenBlock = !blockIdsByPage.get(parsed.pageId)?.has(targetBlockId);
              }
              samePage = targetPageId === page.id;
            } else if (parsed.kind === 'path') {
              const matched = slugToPageId.get(parsed.path);
              if (matched) {
                targetPageId = matched;
                samePage = matched === page.id;
              }
            } else if (parsed.kind === 'anchor') {
              const anchorId = parsed.anchor.slice(1).trim();
              if (anchorId && anchorId !== block.id && currentPageBlockIds.has(anchorId)) {
                targetPageId = page.id;
                targetBlockId = anchorId;
                samePage = true;
              }
            }

            const shouldEmit =
              Boolean(targetPageId) &&
              (!samePage || (Boolean(targetBlockId) && targetBlockId !== block.id));

            if (shouldEmit && targetPageId) {
              const targetKey = targetBlockId ? `${targetPageId}#${targetBlockId}` : targetPageId;
              const edgeKey = `${page.id}->${targetKey}:${block.id}:${fieldPath}`;
              if (!seen.has(edgeKey)) {
                seen.add(edgeKey);
                edges.push({
                  id: `route:${edgeKey}`,
                  sourcePageId: page.id,
                  targetPageId,
                  ...(targetBlockId ? { targetBlockId } : {}),
                  ...(samePage ? { samePage: true } : {}),
                  blockId: block.id,
                  blockType: block.type,
                  fieldPath,
                  label: pickSiblingLabel(obj, key, fallbackLabel),
                  rawUrl: val.trim(),
                  broken,
                  ...(brokenBlock ? { brokenBlock: true } : {}),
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

type FieldPathToken = { kind: 'key'; key: string } | { kind: 'index'; index: number };

function parseFieldPathTokens(fieldPath: string): FieldPathToken[] {
  const tokens: FieldPathToken[] = [];
  const trimmed = fieldPath.trim();
  if (!trimmed) return tokens;

  const pattern = /([^.[\]]+)|\[(\d+)\]/g;
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(trimmed)) !== null) {
    if (match[1] !== undefined) {
      tokens.push({ kind: 'key', key: match[1] });
    } else if (match[2] !== undefined) {
      tokens.push({ kind: 'index', index: Number(match[2]) });
    }
  }
  return tokens;
}

function setValueAtTokens(container: unknown, tokens: readonly FieldPathToken[], value: string): unknown {
  if (tokens.length === 0) return value;
  const [head, ...rest] = tokens;
  if (!head) return container;

  if (head.kind === 'index') {
    if (!Array.isArray(container) || head.index < 0 || head.index >= container.length) {
      return container;
    }
    const nextArr = [...container];
    nextArr[head.index] = setValueAtTokens(container[head.index], rest, value);
    return nextArr;
  }

  if (!container || typeof container !== 'object' || Array.isArray(container)) {
    return container;
  }
  const obj = container as Record<string, unknown>;
  if (rest.length === 0) {
    return { ...obj, [head.key]: value };
  }
  if (!(head.key in obj)) {
    return container;
  }
  const updatedChild = setValueAtTokens(obj[head.key], rest, value);
  if (updatedChild === obj[head.key]) return container;
  return { ...obj, [head.key]: updatedChild };
}

/**
 * Pure immutable helper that updates (or clears when nextUrl='') a block's link field
 * by dot/bracket fieldPath (e.g. 'ctaUrl', 'products[0].buyUrl', 'tiers[1].ctaUrl', 'links[2].linkUrl').
 */
export function setBlockLinkByFieldPath(
  blocks: readonly BrickNode[],
  blockId: string,
  fieldPath: string,
  nextUrl: string,
): BrickNode[] {
  const tokens = parseFieldPathTokens(fieldPath);
  if (!blockId || tokens.length === 0) return [...blocks];

  let changed = false;
  const nextBlocks = blocks.map((block) => {
    if (block.id !== blockId) return block;
    const nextProps = setValueAtTokens(block.props ?? {}, tokens, nextUrl);
    if (nextProps === block.props || !nextProps || typeof nextProps !== 'object' || Array.isArray(nextProps)) {
      return block;
    }
    changed = true;
    return {
      ...block,
      props: nextProps as Record<string, unknown>,
    };
  });

  return changed ? nextBlocks : [...blocks];
}

/**
 * Updates a block's link field inside a SiteDocument (checking both root blocks and slot zones).
 */
export function setSiteBlockLinkByFieldPath(
  site: SiteDocument,
  pageId: string,
  blockId: string,
  fieldPath: string,
  nextUrl: string,
): SiteDocument {
  let siteChanged = false;
  const nextPages = site.pages.map((page) => {
    if (page.id !== pageId) return page;
    const updatedRoot = setBlockLinkByFieldPath(page.document.blocks, blockId, fieldPath, nextUrl);
    const rootChanged = updatedRoot.some((b, idx) => b !== page.document.blocks[idx]);

    let zonesChanged = false;
    const nextZones: Record<string, BrickNode[]> = { ...page.document.zones };
    for (const [zoneKey, zoneBlocks] of Object.entries(page.document.zones ?? {})) {
      const updatedZone = setBlockLinkByFieldPath(zoneBlocks, blockId, fieldPath, nextUrl);
      if (updatedZone.some((b, idx) => b !== zoneBlocks[idx])) {
        nextZones[zoneKey] = updatedZone;
        zonesChanged = true;
      }
    }

    if (!rootChanged && !zonesChanged) return page;
    siteChanged = true;
    return {
      ...page,
      document: {
        ...page.document,
        blocks: rootChanged ? updatedRoot : page.document.blocks,
        zones: zonesChanged ? nextZones : page.document.zones,
      },
    };
  });

  return siteChanged ? { ...site, pages: nextPages } : site;
}
