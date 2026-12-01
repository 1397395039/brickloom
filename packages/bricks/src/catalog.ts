import { brickToJsonSchema, type BrickCatalogEntry, type BrickCategory } from '@brick/spec';
import { countdownBarCatalogEntry } from './blocks/countdown-bar/schema.js';
import { couponStripCatalogEntry } from './blocks/coupon-strip/schema.js';
import { faqAccordionCatalogEntry } from './blocks/faq-accordion/schema.js';
import { featureBentoCatalogEntry } from './blocks/feature-bento/schema.js';
import { heroPromoCatalogEntry } from './blocks/hero-promo/schema.js';
import { leadFormCatalogEntry } from './blocks/lead-form/schema.js';
import { marqueeReviewsCatalogEntry } from './blocks/marquee-reviews/schema.js';
import { pricingTiersCatalogEntry } from './blocks/pricing-tiers/schema.js';
import { productShowcaseCatalogEntry } from './blocks/product-showcase/schema.js';
import { sectionSplitCatalogEntry } from './blocks/section-split/schema.js';
import { siteNavbarCatalogEntry } from './blocks/site-navbar/schema.js';
import { stickyBottomCtaCatalogEntry } from './blocks/sticky-bottom-cta/schema.js';

/**
 * Pure TypeScript / Zod brick catalog — zero React/UI/DOM runtime imports!
 * Safe to import directly inside Node.js (agent-server & mcp-server).
 */
export const BRICK_CATALOG: readonly BrickCatalogEntry[] = [
  siteNavbarCatalogEntry,
  heroPromoCatalogEntry,
  countdownBarCatalogEntry,
  couponStripCatalogEntry,
  productShowcaseCatalogEntry,
  featureBentoCatalogEntry,
  marqueeReviewsCatalogEntry,
  pricingTiersCatalogEntry,
  leadFormCatalogEntry,
  faqAccordionCatalogEntry,
  stickyBottomCtaCatalogEntry,
  sectionSplitCatalogEntry,
];

export const BRICK_CATALOG_MAP: ReadonlyMap<string, BrickCatalogEntry> = new Map(
  BRICK_CATALOG.map((entry) => [entry.meta.name, entry]),
);

export interface SearchBricksParams {
  query?: string;
  category?: BrickCategory;
  viewport?: 'h5' | 'pc';
  includeLayout?: boolean;
}

export function searchBricks(params: SearchBricksParams = {}) {
  const q = (params.query ?? '').trim().toLowerCase();
  const tokens = q ? q.split(/[\s,，、]+/).filter(Boolean) : [];

  return BRICK_CATALOG.filter((entry) => {
    if (!params.includeLayout && entry.meta.category === 'layout') return false;
    if (params.category && entry.meta.category !== params.category) return false;
    if (params.viewport && !entry.meta.supportedViewports.includes(params.viewport)) return false;

    if (tokens.length === 0) return true;
    const haystack = [
      entry.meta.name,
      entry.meta.label,
      entry.meta.category,
      entry.meta.description,
      ...entry.meta.tags,
    ]
      .join(' ')
      .toLowerCase();

    return tokens.some((token) => haystack.includes(token));
  }).map((entry) => ({
    name: entry.meta.name,
    label: entry.meta.label,
    category: entry.meta.category,
    description: entry.meta.description,
    tags: entry.meta.tags,
    supportedViewports: entry.meta.supportedViewports,
    maxPerPage: entry.meta.maxPerPage,
    mustBeLast: entry.meta.mustBeLast,
    isConversionBlock: entry.meta.isConversionBlock,
  }));
}

export function getBrickSchemas(names: string[]) {
  return names
    .map((name) => BRICK_CATALOG_MAP.get(name))
    .filter((e): e is BrickCatalogEntry => Boolean(e))
    .map((entry) => ({
      name: entry.meta.name,
      label: entry.meta.label,
      description: entry.meta.description,
      jsonSchema: brickToJsonSchema(entry),
      defaultProps: entry.defaultProps,
    }));
}

export {
  heroPromoCatalogEntry,
  countdownBarCatalogEntry,
  couponStripCatalogEntry,
  productShowcaseCatalogEntry,
  featureBentoCatalogEntry,
  marqueeReviewsCatalogEntry,
  pricingTiersCatalogEntry,
  leadFormCatalogEntry,
  faqAccordionCatalogEntry,
  stickyBottomCtaCatalogEntry,
  sectionSplitCatalogEntry,
  siteNavbarCatalogEntry,
};
