import { describe, expect, it } from 'vitest';
import { BRICK_CATALOG_MAP } from '@brick/bricks/catalog';
import {
  AgentRunRequestSchema,
  buildPageLinkUrl,
  createEmptyPageDocument,
  createEmptySitePage,
  generateSafeThemeFromSeed,
  SiteDocumentSchema,
  type AgentStreamEvent,
  type SiteDocument,
} from '@brick/spec';
import { buildViteProjectFiles } from '../deploy/export-builder.js';
import { runPreflightAudit } from '../deploy/preflight.js';
import { runBuildSitePipeline } from '../orchestrator/build-site.js';

function makeBrick(type: string, id: string, overrides: Record<string, unknown> = {}) {
  const entry = BRICK_CATALOG_MAP.get(type);
  const defaults = entry ? structuredClone(entry.defaultProps as Record<string, unknown>) : {};
  return { id, type, props: { ...defaults, ...overrides } };
}

function createSampleMultiPageSite(): SiteDocument {
  const theme = generateSafeThemeFromSeed({
    brandName: 'KŌHĪ Studio',
    preset: 'promo-vitality',
    seedHex: '#0052FF',
  });
  const homeId = 'page_home';
  const detailId = 'page_detail';

  const homePage = createEmptySitePage({
    id: homeId,
    slug: '/',
    title: '首页',
    isHome: true,
    document: createEmptyPageDocument({
      title: 'KŌHĪ 首页',
      theme,
      blocks: [
        makeBrick('SiteNavbar', 'nav-home', {
          brandText: 'KŌHĪ Studio',
          links: [
            { label: '首页', linkUrl: buildPageLinkUrl(homeId) },
            { label: '商品详情', linkUrl: buildPageLinkUrl(detailId) },
          ],
          ctaText: '看详情',
          ctaUrl: buildPageLinkUrl(detailId),
        }),
        makeBrick('HeroPromo', 'hero-home', {
          ctaText: '探索商品',
          ctaUrl: buildPageLinkUrl(detailId),
        }),
      ],
    }),
  });

  const detailPage = createEmptySitePage({
    id: detailId,
    slug: '/detail',
    title: '商品详情',
    isHome: false,
    document: createEmptyPageDocument({
      title: '商品详情页',
      theme,
      blocks: [
        makeBrick('SiteNavbar', 'nav-detail', {
          brandText: 'KŌHĪ Studio',
          links: [
            { label: '首页', linkUrl: buildPageLinkUrl(homeId) },
            { label: '商品详情', linkUrl: buildPageLinkUrl(detailId) },
          ],
          ctaText: '回首页',
          ctaUrl: buildPageLinkUrl(homeId),
        }),
        makeBrick('ProductShowcase', 'prod-detail'),
      ],
    }),
  });

  return SiteDocumentSchema.parse({
    version: '2.0',
    name: 'KŌHĪ 多页官网',
    homePageId: homeId,
    sharedTheme: theme,
    sharedAssets: [],
    pages: [homePage, detailPage],
  });
}

describe('Day 2 Multi-page Preflight, AI Build-Site Pipeline & Vite Export', () => {
  it('passes routing preflight on a well-linked multi-page site', async () => {
    const site = createSampleMultiPageSite();
    const report = await runPreflightAudit({ site, provider: 'local', skipNetworkProbe: true });
    expect(report.canPublish).toBe(true);
    expect(report.blockerCount).toBe(0);
    expect(report.checks.some((c) => c.category === 'routing' && c.status === 'passed')).toBe(true);
  });

  it('flags broken dead link as blocker, duplicate slug as blocker, and orphan page as warning', async () => {
    const site = createSampleMultiPageSite();
    // Break home HeroPromo CTA to point at deleted page
    site.pages[0]!.document.blocks[1]!.props.ctaUrl = 'page://page_deleted_999';
    // Add an orphan page with duplicate slug
    const orphan = createEmptySitePage({
      id: 'page_orphan',
      slug: '/detail',
      title: '孤儿页',
      isHome: false,
      document: createEmptyPageDocument({
        title: '孤儿页',
        theme: site.sharedTheme,
        blocks: [makeBrick('FaqAccordion', 'faq-orphan')],
      }),
    });
    site.pages.push(orphan);

    const report = await runPreflightAudit({ site, provider: 'local', skipNetworkProbe: true });
    expect(report.canPublish).toBe(false);
    expect(report.checks.some((c) => c.id.startsWith('route-dead-') && c.status === 'blocker')).toBe(true);
    expect(report.checks.some((c) => c.id.startsWith('route-dup-slug-') && c.status === 'blocker')).toBe(true);
    expect(report.checks.some((c) => c.id === 'route-orphan-page_orphan' && c.status === 'warning')).toBe(true);
  });

  it('validates module-level page://<pageId>#<blockId> targets and warns (without blocking) when target block was deleted', async () => {
    const validSite = createSampleMultiPageSite();
    validSite.pages[0]!.document.blocks[1]!.props.ctaUrl = buildPageLinkUrl(
      'page_detail',
      'prod-detail',
    );
    const validReport = await runPreflightAudit({
      site: validSite,
      provider: 'local',
      skipNetworkProbe: true,
    });
    expect(validReport.canPublish).toBe(true);
    expect(validReport.checks.some((c) => c.id === 'route-all-ok' && c.status === 'passed')).toBe(
      true,
    );

    const missingBlockSite = createSampleMultiPageSite();
    missingBlockSite.pages[0]!.document.blocks[1]!.props.ctaUrl = buildPageLinkUrl(
      'page_detail',
      'deleted-module-99',
    );
    const warnReport = await runPreflightAudit({
      site: missingBlockSite,
      provider: 'local',
      skipNetworkProbe: true,
    });
    expect(warnReport.canPublish).toBe(true);
    expect(warnReport.blockerCount).toBe(0);
    expect(
      warnReport.checks.some(
        (c) => c.id.startsWith('route-missing-block-') && c.status === 'warning',
      ),
    ).toBe(true);
  });

  it('exports multi-page site.schema.json and Hash router App.tsx in Vite ZIP', async () => {
    const site = createSampleMultiPageSite();
    const files = await buildViteProjectFiles(site);
    const paths = files.map((f) => f.path);
    expect(paths).toContain('src/site.schema.json');
    expect(paths).toContain('src/page.schema.json');
    const appTsx = files.find((f) => f.path === 'src/App.tsx')!.contentText!;
    expect(appTsx).toContain('site.schema.json');
    expect(appTsx).toContain('hashchange');
    const rendererTsx = files.find((f) => f.path === 'src/components/BrickRenderer.tsx')!.contentText!;
    expect(rendererTsx).toContain("case 'SiteNavbar'");
  });

  it('streams fallback multi-page site with SiteNavbar and page:// routes when no API key is set', async () => {
    const prevDeepseek = process.env.DEEPSEEK_API_KEY;
    const prevOpenai = process.env.OPENAI_API_KEY;
    delete process.env.DEEPSEEK_API_KEY;
    delete process.env.OPENAI_API_KEY;

    try {
      const req = AgentRunRequestSchema.parse({
        prompt: '帮我做一个精品咖啡 3 页多页面官网',
        mode: 'build',
        generationScope: 'multi-page',
        activeViewport: 'pc',
        brandTheme: generateSafeThemeFromSeed({ brandName: 'KŌHĪ' }),
      });

      const events: AgentStreamEvent[] = [];
      const controller = new AbortController();
      await runBuildSitePipeline(req, (ev) => events.push(ev), controller.signal);

      expect(events.some((e) => e.type === 'site_outline_ready')).toBe(true);
      const created = events.filter((e) => e.type === 'page_created');
      const donePages = events.filter((e) => e.type === 'page_done');
      expect(created.length).toBe(3);
      expect(donePages.length).toBe(3);
      const appended = events.filter((e) => e.type === 'block_append');
      expect(appended.some((e) => e.type === 'block_append' && e.block.type === 'SiteNavbar')).toBe(true);
      expect(events[events.length - 1]?.type).toBe('done');
    } finally {
      if (prevDeepseek !== undefined) process.env.DEEPSEEK_API_KEY = prevDeepseek;
      if (prevOpenai !== undefined) process.env.OPENAI_API_KEY = prevOpenai;
    }
  });
});
