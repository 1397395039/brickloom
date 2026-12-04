import { BRICK_CATALOG_MAP } from '@brick/bricks/catalog';
import {
  createDefaultPageApiConfig,
  createEmptyPageDocument,
  generateSafeThemeFromSeed,
  migratePageToSiteDocument,
  normalizeSiteDocument,
  PageApiConfigSchema,
  type CustomBrickSpec,
  type PageDocument,
  type SiteDocument,
} from '@brick/spec';
import { offloadDocumentBlobsToIndexedDb, offloadSiteBlobsToIndexedDb } from './assetDb.js';

const STORAGE_KEY = 'brick_studio_current_page_v2';
const SITE_STORAGE_KEY = 'brick_studio_current_site_v2';
const CUSTOM_BRICKS_CACHE_KEY = 'brick_studio_custom_bricks_v1';

let lastSavedPageSerialized = '';
let lastSavedSiteSerialized = '';

export type SaveDocumentResult =
  | { ok: true }
  | { ok: false; reason: 'quota' | 'unknown'; message: string };

export function createStarterCampaignDocument(): PageDocument {
  const theme = generateSafeThemeFromSeed({
    brandName: 'KŌHĪ 焙所',
    preset: 'promo-vitality',
    seedHex: '#0052FF',
  });

  const starterTypes = [
    'CountdownBar',
    'HeroPromo',
    'CouponStrip',
    'ProductShowcase',
    'FeatureBento',
    'MarqueeReviews',
    'LeadForm',
    'FaqAccordion',
    'StickyBottomCta',
  ];

  return createEmptyPageDocument({
    title: 'KŌHĪ 焙所 现烘精品挂耳限时专场',
    description: '48小时现烘精品咖啡挂耳限时买一送一，领券下单直降优惠',
    theme,
    blocks: starterTypes.map((type, idx) => ({
      id: `${type.toLowerCase()}-starter-${idx + 1}`,
      type,
      props: structuredClone(BRICK_CATALOG_MAP.get(type)!.defaultProps as Record<string, unknown>),
    })),
  });
}

export function loadSavedPageDocument(): PageDocument {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as PageDocument;
      if (parsed && Array.isArray(parsed.blocks) && parsed.theme) {
        return {
          ...parsed,
          assets: Array.isArray(parsed.assets) ? parsed.assets : [],
          links: Array.isArray(parsed.links) ? parsed.links : [],
          zones: parsed.zones && typeof parsed.zones === 'object' ? parsed.zones : {},
          brickVersions:
            parsed.brickVersions && typeof parsed.brickVersions === 'object' ? parsed.brickVersions : {},
          dataSource: parsed.dataSource
            ? PageApiConfigSchema.parse(parsed.dataSource)
            : createDefaultPageApiConfig(),
        };
      }
    }
  } catch {
    // Fallback to starter campaign
  }
  return createStarterCampaignDocument();
}

export function savePageDocument(doc: PageDocument): SaveDocumentResult {
  try {
    const serialized = JSON.stringify(doc);
    if (serialized === lastSavedPageSerialized) {
      return { ok: true };
    }
    window.localStorage.setItem(STORAGE_KEY, serialized);
    lastSavedPageSerialized = serialized;
    // Offload large Base64 assets to IndexedDB and write back the compact reference document
    void offloadDocumentBlobsToIndexedDb(doc)
      .then((compact) => {
        if (compact !== doc) {
          try {
            const compactStr = JSON.stringify(compact);
            window.localStorage.setItem(STORAGE_KEY, compactStr);
            lastSavedPageSerialized = compactStr;
          } catch {
            // Ignore secondary write error
          }
        }
      })
      .catch(() => {});
    return { ok: true };
  } catch (err: any) {
    const isQuota =
      err?.name === 'QuotaExceededError' ||
      err?.code === 22 ||
      err?.code === 1014 ||
      /quota/i.test(String(err?.message || ''));

    if (isQuota) {
      // Attempt immediate IndexedDB offload for large uploaded image assets, then retry compact save
      void offloadDocumentBlobsToIndexedDb(doc)
        .then((compact) => {
          try {
            window.localStorage.setItem(STORAGE_KEY, JSON.stringify(compact));
          } catch {
            // Still exceeded; caller already shows quota error
          }
        })
        .catch(() => {});
      return {
        ok: false,
        reason: 'quota',
        message: '浏览器本地存储空间已满，请减少大图或及时导出/发布页面',
      };
    }

    return {
      ok: false,
      reason: 'unknown',
      message: err?.message || '本地草稿保存失败',
    };
  }
}

export function loadCachedCustomBricks(): CustomBrickSpec[] {
  try {
    const raw = window.localStorage.getItem(CUSTOM_BRICKS_CACHE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed as CustomBrickSpec[];
    }
  } catch {
    // Ignore parse error
  }
  return [];
}

export function saveCachedCustomBricks(items: CustomBrickSpec[]) {
  try {
    window.localStorage.setItem(CUSTOM_BRICKS_CACHE_KEY, JSON.stringify(items));
  } catch {
    // Ignore storage error
  }
}

export function loadSavedSiteDocument(): SiteDocument {
  try {
    const raw = window.localStorage.getItem(SITE_STORAGE_KEY);
    if (raw) {
      return normalizeSiteDocument(JSON.parse(raw));
    }
  } catch {
    // Fallback to migrating single-page draft
  }
  return migratePageToSiteDocument(loadSavedPageDocument());
}

export function saveSiteDocument(site: SiteDocument): SaveDocumentResult {
  try {
    const serialized = JSON.stringify(site);
    if (serialized === lastSavedSiteSerialized) {
      return { ok: true };
    }
    window.localStorage.setItem(SITE_STORAGE_KEY, serialized);
    lastSavedSiteSerialized = serialized;
    // Proactively offload large Base64 blobs across sharedAssets & all pages into IndexedDB
    void offloadSiteBlobsToIndexedDb(site)
      .then((compactSite) => {
        if (compactSite !== site) {
          try {
            const compactStr = JSON.stringify(compactSite);
            window.localStorage.setItem(SITE_STORAGE_KEY, compactStr);
            lastSavedSiteSerialized = compactStr;
          } catch {
            // Ignore secondary compact mirror write error
          }
        }
      })
      .catch(() => {});
    return { ok: true };
  } catch (err: any) {
    const isQuota =
      err?.name === 'QuotaExceededError' ||
      err?.code === 22 ||
      err?.code === 1014 ||
      /quota/i.test(String(err?.message || ''));
    if (isQuota) {
      void offloadSiteBlobsToIndexedDb(site)
        .then((compactSite) => {
          try {
            const compactStr = JSON.stringify(compactSite);
            window.localStorage.setItem(SITE_STORAGE_KEY, compactStr);
            lastSavedSiteSerialized = compactStr;
          } catch {
            // Still exceeded; caller surfaces quota warning if IndexedDB also unavailable
          }
        })
        .catch(() => {});
      return {
        ok: false,
        reason: 'quota',
        message: '多页面站点本地存储空间已满，请减少大图或及时导出/发布页面',
      };
    }
    return {
      ok: false,
      reason: 'unknown',
      message: err?.message || '多页面站点保存失败',
    };
  }
}
