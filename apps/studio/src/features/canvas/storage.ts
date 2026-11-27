import { BRICK_CATALOG_MAP } from '@brick/bricks/catalog';
import {
  createDefaultPageApiConfig,
  createEmptyPageDocument,
  generateSafeThemeFromSeed,
  PageApiConfigSchema,
  type CustomBrickSpec,
  type PageDocument,
} from '@brick/spec';

const STORAGE_KEY = 'brick_studio_current_page_v2';
const CUSTOM_BRICKS_CACHE_KEY = 'brick_studio_custom_bricks_v1';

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

export function savePageDocument(doc: PageDocument) {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(doc));
  } catch {
    // Ignore quota errors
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
