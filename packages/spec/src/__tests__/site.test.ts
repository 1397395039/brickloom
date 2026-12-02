import { describe, expect, it } from 'vitest';
import {
  buildPageLinkUrl,
  createEmptyPageDocument,
  createEmptySitePage,
  ensureUniquePageSlug,
  extractSiteRouteEdges,
  generateSafeThemeFromSeed,
  getSiteHomePage,
  migratePageToSiteDocument,
  normalizePageSlug,
  normalizeSiteDocument,
  PAGE_BACK_LINK,
  parseBrickLinkTarget,
  resolveSitePageBySlug,
  setBlockLinkByFieldPath,
  setSiteBlockLinkByFieldPath,
  toSitePageSummaries,
} from '../index.js';

describe('Multi-page SiteDocument schema, migration, link parsing, and route edges', () => {
  it('parses all BrickLink target syntaxes accurately', () => {
    expect(parseBrickLinkTarget('')).toEqual({ kind: 'empty' });
    expect(parseBrickLinkTarget('page://page_pricing')).toEqual({
      kind: 'page',
      pageId: 'page_pricing',
    });
    expect(parseBrickLinkTarget(buildPageLinkUrl('page_detail'))).toEqual({
      kind: 'page',
      pageId: 'page_detail',
    });
    expect(parseBrickLinkTarget(PAGE_BACK_LINK)).toEqual({ kind: 'back' });
    expect(parseBrickLinkTarget('#lead-form')).toEqual({ kind: 'anchor', anchor: '#lead-form' });
    expect(parseBrickLinkTarget('https://brickloom.dev/docs')).toEqual({
      kind: 'external',
      url: 'https://brickloom.dev/docs',
    });
    expect(parseBrickLinkTarget('/Pricing')).toEqual({ kind: 'path', path: '/pricing' });
  });

  it('normalizes and deduplicates page slugs cleanly', () => {
    expect(normalizePageSlug('pricing', true)).toBe('/');
    expect(normalizePageSlug('  /Pricing Plans/ ', false)).toBe('/pricing-plans');
    expect(normalizePageSlug('商品详情', false)).toBe('/商品详情');
    expect(ensureUniquePageSlug('/pricing', ['/', '/pricing'], false)).toBe('/pricing-2');
    expect(ensureUniquePageSlug('/pricing', ['/', '/pricing', '/pricing-2'], false)).toBe('/pricing-3');
  });

  it('losslessly migrates v1 PageDocument to v2 SiteDocument and normalizes malformed v2 sites', () => {
    const theme = generateSafeThemeFromSeed({ brandName: 'KŌHĪ 焙所', seedHex: '#0052FF' });
    const v1Doc = createEmptyPageDocument({
      title: '双十一主会场',
      theme,
      blocks: [
        {
          id: 'hero-1',
          type: 'HeroPromo',
          props: { headline: '限时买一送一', ctaText: '去选套餐', ctaUrl: '#pricing' },
        },
      ],
    });

    const migrated = migratePageToSiteDocument(v1Doc);
    expect(migrated.version).toBe('2.0');
    expect(migrated.pages).toHaveLength(1);
    expect(migrated.homePageId).toBe(migrated.pages[0]!.id);
    expect(migrated.pages[0]!.slug).toBe('/');
    expect(migrated.pages[0]!.isHome).toBe(true);
    expect(migrated.pages[0]!.document.blocks).toHaveLength(1);

    // normalizeSiteDocument accepts raw v1 as well as v2 with duplicate slugs or invalid homePageId
    const fromV1 = normalizeSiteDocument(v1Doc);
    expect(fromV1.version).toBe('2.0');
    expect(getSiteHomePage(fromV1).slug).toBe('/');

    const duplicateRaw = {
      ...migrated,
      homePageId: 'missing_id',
      pages: [
        migrated.pages[0]!,
        createEmptySitePage({ id: 'p2', title: '定价', slug: '/pricing', theme }),
        createEmptySitePage({ id: 'p3', title: '定价二', slug: '/pricing', theme }),
      ],
    };
    const normalized = normalizeSiteDocument(duplicateRaw);
    expect(normalized.homePageId).toBe(migrated.pages[0]!.id);
    expect(normalized.pages.map((p) => p.slug)).toEqual(['/', '/pricing', '/pricing-2']);
  });

  it('extracts cross-page route edges across blocks & nested arrays and flags broken links', () => {
    const theme = generateSafeThemeFromSeed({ brandName: 'Brick Demo' });
    const homePage = createEmptySitePage({
      id: 'page_home',
      title: '首页',
      slug: '/',
      isHome: true,
      document: createEmptyPageDocument({
        title: '首页',
        theme,
        blocks: [
          {
            id: 'nav-1',
            type: 'SiteNavbar',
            props: {
              links: [
                { label: '首页', linkUrl: 'page://page_home' }, // self-link ignored
                { label: '套餐定价', linkUrl: 'page://page_pricing' },
              ],
              ctaText: '立即预约',
              ctaUrl: '/contact',
            },
          },
          {
            id: 'hero-1',
            type: 'HeroPromo',
            props: {
              headline: '主视觉',
              ctaText: '查看方案',
              ctaUrl: 'page://page_pricing',
              secondaryCtaText: '旧活动页',
              secondaryCtaUrl: 'page://page_deleted',
            },
          },
        ],
      }),
    });
    const pricingPage = createEmptySitePage({
      id: 'page_pricing',
      title: '套餐定价',
      slug: '/pricing',
      document: createEmptyPageDocument({
        title: '套餐定价',
        theme,
        blocks: [
          {
            id: 'tiers-1',
            type: 'PricingTiers',
            props: {
              tiers: [
                { name: '专业版', ctaText: '预约演示', ctaUrl: 'page://page_contact' },
              ],
            },
          },
        ],
      }),
    });
    const contactPage = createEmptySitePage({
      id: 'page_contact',
      title: '预约咨询',
      slug: '/contact',
      document: createEmptyPageDocument({ title: '预约咨询', theme, blocks: [] }),
    });

    const site = normalizeSiteDocument({
      version: '2.0',
      name: '测试多页站',
      homePageId: 'page_home',
      sharedTheme: theme,
      sharedAssets: [],
      pages: [homePage, pricingPage, contactPage],
    });

    const edges = extractSiteRouteEdges(site);
    expect(edges).toHaveLength(5);
    expect(edges.some((e) => e.sourcePageId === 'page_home' && e.targetPageId === 'page_pricing' && e.label === '套餐定价')).toBe(true);
    expect(edges.some((e) => e.sourcePageId === 'page_home' && e.targetPageId === 'page_pricing' && e.label === '查看方案')).toBe(true);
    expect(edges.some((e) => e.sourcePageId === 'page_home' && e.targetPageId === 'page_contact' && e.label === '立即预约')).toBe(true);
    expect(edges.some((e) => e.sourcePageId === 'page_pricing' && e.targetPageId === 'page_contact' && e.label === '预约演示')).toBe(true);

    const brokenEdge = edges.find((e) => e.targetPageId === 'page_deleted');
    expect(brokenEdge).toBeDefined();
    expect(brokenEdge?.broken).toBe(true);
    expect(brokenEdge?.label).toBe('旧活动页');

    expect(resolveSitePageBySlug(site, '#/pricing')?.id).toBe('page_pricing');
    expect(resolveSitePageBySlug(site, '/')?.id).toBe('page_home');
    expect(resolveSitePageBySlug(site, '/non-existent')).toBeUndefined();
  });

  it('supports module-level page://<pageId>#<blockId> links, same-page #blockId routes, and brokenBlock detection', () => {
    expect(buildPageLinkUrl('page_detail', 'prod-1')).toBe('page://page_detail#prod-1');
    expect(parseBrickLinkTarget('page://page_detail#prod-1')).toEqual({
      kind: 'page',
      pageId: 'page_detail',
      targetBlockId: 'prod-1',
    });
    expect(parseBrickLinkTarget('page://page_detail#')).toEqual({
      kind: 'page',
      pageId: 'page_detail',
    });

    const theme = generateSafeThemeFromSeed({ brandName: 'Module Proto' });
    const homePage = createEmptySitePage({
      id: 'page_home',
      title: '首页',
      slug: '/',
      isHome: true,
      document: createEmptyPageDocument({
        title: '首页',
        theme,
        blocks: [
          {
            id: 'hero-1',
            type: 'HeroPromo',
            props: {
              headline: '主推活动',
              ctaText: '直达商品',
              ctaUrl: buildPageLinkUrl('page_detail', 'prod-1'),
              secondaryCtaText: '看同页表单',
              secondaryCtaUrl: '#lead-1',
            },
          },
          {
            id: 'lead-1',
            type: 'LeadForm',
            props: { title: '预约表单' },
          },
          {
            id: 'cta-broken',
            type: 'StickyBottomCta',
            props: {
              ctaText: '去旧模块',
              ctaUrl: buildPageLinkUrl('page_detail', 'deleted-blk'),
            },
          },
        ],
      }),
    });

    const detailPage = createEmptySitePage({
      id: 'page_detail',
      title: '商品详情',
      slug: '/detail',
      document: createEmptyPageDocument({
        title: '商品详情',
        theme,
        blocks: [
          {
            id: 'prod-1',
            type: 'ProductShowcase',
            props: {
              sectionTitle: '热卖单品',
              products: [{ name: '拿铁', buyButtonText: '购买', buyUrl: '' }],
            },
          },
        ],
      }),
    });

    const site = normalizeSiteDocument({
      version: '2.0',
      name: '模块级路由站',
      homePageId: 'page_home',
      sharedTheme: theme,
      sharedAssets: [],
      pages: [homePage, detailPage],
    });

    const summaries = toSitePageSummaries(site);
    expect(summaries[1]?.blocks).toHaveLength(1);
    expect(summaries[1]?.blocks?.[0]).toMatchObject({ id: 'prod-1', type: 'ProductShowcase' });

    const edges = extractSiteRouteEdges(site);
    const crossModuleEdge = edges.find((e) => e.fieldPath === 'ctaUrl' && e.blockId === 'hero-1');
    expect(crossModuleEdge).toMatchObject({
      sourcePageId: 'page_home',
      targetPageId: 'page_detail',
      targetBlockId: 'prod-1',
      broken: false,
    });
    expect(crossModuleEdge?.brokenBlock).toBeUndefined();

    const samePageEdge = edges.find((e) => e.fieldPath === 'secondaryCtaUrl' && e.blockId === 'hero-1');
    expect(samePageEdge).toMatchObject({
      sourcePageId: 'page_home',
      targetPageId: 'page_home',
      targetBlockId: 'lead-1',
      samePage: true,
      broken: false,
    });

    const brokenBlockEdge = edges.find((e) => e.blockId === 'cta-broken');
    expect(brokenBlockEdge).toMatchObject({
      targetPageId: 'page_detail',
      targetBlockId: 'deleted-blk',
      broken: false,
      brokenBlock: true,
    });
  });

  it('immutably updates top-level and array-indexed block link fields via setBlockLinkByFieldPath', () => {
    const theme = generateSafeThemeFromSeed({ brandName: 'Patch Demo' });
    const originalBlocks = [
      {
        id: 'hero-1',
        type: 'HeroPromo',
        props: { ctaUrl: '#old', secondaryCtaUrl: '' },
      },
      {
        id: 'prod-1',
        type: 'ProductShowcase',
        props: {
          products: [
            { name: 'A', buyUrl: '' },
            { name: 'B', buyUrl: 'https://example.com' },
          ],
        },
      },
      {
        id: 'tiers-1',
        type: 'PricingTiers',
        props: {
          tiers: [
            { name: '基础版', ctaUrl: '' },
            { name: '旗舰版', ctaUrl: '' },
          ],
        },
      },
      {
        id: 'nav-1',
        type: 'SiteNavbar',
        props: {
          links: [
            { label: '首页', linkUrl: 'page://p1' },
            { label: '定价', linkUrl: '' },
          ],
          ctaUrl: '',
        },
      },
    ];

    const step1 = setBlockLinkByFieldPath(originalBlocks, 'hero-1', 'ctaUrl', 'page://p2#tiers-1');
    expect(step1[0]?.props.ctaUrl).toBe('page://p2#tiers-1');
    expect(originalBlocks[0]?.props.ctaUrl).toBe('#old');

    const step2 = setBlockLinkByFieldPath(step1, 'prod-1', 'products[0].buyUrl', 'page://p2#lead-1');
    const step2Products = step2[1]!.props.products as Array<{ buyUrl: string }>;
    expect(step2Products[0]?.buyUrl).toBe('page://p2#lead-1');
    expect(step2Products[1]?.buyUrl).toBe('https://example.com');

    const step3 = setBlockLinkByFieldPath(step2, 'tiers-1', 'tiers[1].ctaUrl', '#lead-1');
    const step3Tiers = step3[2]!.props.tiers as Array<{ ctaUrl: string }>;
    expect(step3Tiers[1]?.ctaUrl).toBe('#lead-1');

    const step4 = setBlockLinkByFieldPath(step3, 'nav-1', 'links[1].linkUrl', 'page://p2');
    const step4Links = step4[3]!.props.links as Array<{ linkUrl: string }>;
    expect(step4Links[1]?.linkUrl).toBe('page://p2');

    // Clearing via empty string
    const cleared = setBlockLinkByFieldPath(step4, 'hero-1', 'ctaUrl', '');
    expect(cleared[0]?.props.ctaUrl).toBe('');

    const site = normalizeSiteDocument({
      version: '2.0',
      name: '站点写回测试',
      homePageId: 'p1',
      sharedTheme: theme,
      sharedAssets: [],
      pages: [
        createEmptySitePage({
          id: 'p1',
          title: '首页',
          slug: '/',
          isHome: true,
          document: createEmptyPageDocument({ title: '首页', theme, blocks: originalBlocks }),
        }),
      ],
    });
    const updatedSite = setSiteBlockLinkByFieldPath(site, 'p1', 'prod-1', 'products[0].buyUrl', 'page://p2');
    const updatedProducts = updatedSite.pages[0]!.document.blocks[1]!.props.products as Array<{
      buyUrl: string;
    }>;
    const origProducts = site.pages[0]!.document.blocks[1]!.props.products as Array<{
      buyUrl: string;
    }>;
    expect(updatedProducts[0]?.buyUrl).toBe('page://p2');
    expect(origProducts[0]?.buyUrl).toBe('');
  });
});
