import { existsSync } from 'node:fs';
import { mkdtemp, readFile, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { BRICK_CATALOG_MAP } from '@brick/bricks/catalog';
import {
  createDefaultPageApiConfig,
  createEmptyPageDocument,
  generateSafeThemeFromSeed,
} from '@brick/spec';
import { assembleStaticSite } from '../deploy/assembler.js';
import { runPreflightAudit } from '../deploy/preflight.js';
import { listDeployProviders } from '../deploy/providers.js';
import { deleteDeployedSite, readDeploymentVersionSchema, saveDeploymentVersionSchema } from '../deploy/store.js';

function createSampleValidPage() {
  const theme = generateSafeThemeFromSeed({
    brandName: 'KŌHĪ 焙所',
    preset: 'promo-vitality',
    seedHex: '#0052FF',
    // Minimal 1x1 transparent PNG to verify Base64 asset externalization
    logoUrl:
      'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=',
  });
  return createEmptyPageDocument({
    title: 'KŌHĪ 焙所双十一快闪专场',
    description: '48小时现烘精品挂耳咖啡限时买一送一',
    theme,
    blocks: [
      {
        id: 'hero-1',
        type: 'HeroPromo',
        props: structuredClone(BRICK_CATALOG_MAP.get('HeroPromo')!.defaultProps as Record<string, unknown>),
      },
      {
        id: 'products-1',
        type: 'ProductShowcase',
        props: structuredClone(BRICK_CATALOG_MAP.get('ProductShowcase')!.defaultProps as Record<string, unknown>),
      },
      {
        id: 'sticky-1',
        type: 'StickyBottomCta',
        props: structuredClone(BRICK_CATALOG_MAP.get('StickyBottomCta')!.defaultProps as Record<string, unknown>),
      },
    ],
  });
}

describe('Phase 2 Pre-flight Audit, Site Assembler & Deploy Providers', () => {
  it('passes pre-flight audit on a well-formed campaign page with Google API connected', async () => {
    const doc = createSampleValidPage();
    doc.dataSource = {
      ...createDefaultPageApiConfig(),
      enabled: true,
      endpoint: '/api/mock/google-campaign?scenario=flash-sale',
      method: 'GET',
      allowRemoteRules: true,
    };

    const report = await runPreflightAudit({
      document: doc,
      provider: 'local',
      skipNetworkProbe: true,
    });
    expect(report.canPublish).toBe(true);
    expect(report.blockerCount).toBe(0);
    expect(report.score).toBeGreaterThanOrEqual(90);
    expect(report.checks.some((c) => c.category === 'api' && c.status === 'passed')).toBe(true);
    expect(report.checks.some((c) => c.category === 'h5-wcag' && c.status === 'passed')).toBe(true);
  });

  it('blocks publishing when page is empty, all blocks are pc-only, or API returns AIP-193 error without fallback', async () => {
    const emptyDoc = createEmptyPageDocument({ blocks: [] });
    const emptyReport = await runPreflightAudit({ document: emptyDoc, skipNetworkProbe: true });
    expect(emptyReport.canPublish).toBe(false);
    expect(emptyReport.blockerCount).toBeGreaterThanOrEqual(1);

    const pcOnlyDoc = createSampleValidPage();
    pcOnlyDoc.blocks = pcOnlyDoc.blocks.map((b) => ({
      ...b,
      props: { ...b.props, visibility: 'pc-only' },
    }));
    pcOnlyDoc.dataSource = {
      ...createDefaultPageApiConfig(),
      enabled: true,
      endpoint: '/api/mock/google-campaign?error=404',
    };
    const pcOnlyReport = await runPreflightAudit({ document: pcOnlyDoc, skipNetworkProbe: true });
    expect(pcOnlyReport.canPublish).toBe(false);
    expect(pcOnlyReport.checks.some((c) => c.id === 'h5-visibility' && c.status === 'blocker')).toBe(true);
    expect(pcOnlyReport.checks.some((c) => c.category === 'api' && c.status === 'blocker')).toBe(true);
  });

  it('assembles a self-contained static site extracting data:image assets and preserving page.schema.json', async () => {
    const doc = createSampleValidPage();
    const tmpDir = await mkdtemp(join(tmpdir(), 'brick-deploy-test-'));
    try {
      const assembled = await assembleStaticSite({
        document: doc,
        outputDir: tmpDir,
      });

      expect(assembled.assetCount).toBeGreaterThan(5);
      expect(assembled.totalBytes).toBeGreaterThan(10_000);

      const indexHtml = await readFile(resolve(tmpDir, 'index.html'), 'utf8');
      expect(indexHtml).toContain(doc.title);
      expect(indexHtml).toContain('--brick-primary:');
      expect(indexHtml).toContain('window.__BRICK_BOOT__=');
      expect(indexHtml).toContain('./assets/media/');
      expect(indexHtml).toContain('./assets/campaigns/hero-coffee.jpg');

      // Raw page.schema.json is kept out of public outputDir and archived privately in snapshots/
      expect(existsSync(resolve(tmpDir, 'page.schema.json'))).toBe(false);
      const testSiteId = `site_phase2_${Date.now()}`;
      try {
        await saveDeploymentVersionSchema(testSiteId, 'v1', doc);
        const archived = await readDeploymentVersionSchema(testSiteId, 'v1');
        expect(archived?.title).toBe(doc.title);
      } finally {
        await deleteDeployedSite(testSiteId).catch(() => {});
      }

      const mediaFiles = assembled.files.filter((f) => f.relPath.startsWith('assets/media/'));
      expect(mediaFiles.length).toBe(1);
      const campaignImg = await stat(resolve(tmpDir, 'assets/campaigns/hero-coffee.jpg'));
      expect(campaignImg.size).toBeGreaterThan(1000);
    } finally {
      await rm(tmpDir, { recursive: true, force: true });
    }
  });

  it('registers local static host and extensible cloud deploy providers', () => {
    const providers = listDeployProviders();
    const ids = providers.map((p) => p.id);
    expect(ids).toEqual(['local', 'cloudflare-pages', 'vercel', 'netlify', 'oss']);
    expect(providers.find((p) => p.id === 'local')?.configured).toBe(true);
  });

  it('passes pre-flight audit for non-Google enterprise/JSON:API/custom endpoints and blocks on enterprise business error', async () => {
    const entDoc = createSampleValidPage();
    entDoc.dataSource = {
      ...createDefaultPageApiConfig(),
      enabled: true,
      endpoint: '/api/mock/enterprise-campaign?format=enterprise-code',
      method: 'GET',
      responseProtocol: 'auto',
      fieldBindings: [
        {
          id: 'b-ent-1',
          targetBlock: 'HeroPromo',
          propPath: 'headline',
          sourcePath: 'hero.headline',
          fallback: '',
        },
      ],
    };

    const entReport = await runPreflightAudit({
      document: entDoc,
      provider: 'local',
      skipNetworkProbe: true,
    });
    expect(entReport.canPublish).toBe(true);
    expect(entReport.checks.some((c) => c.category === 'api' && c.status === 'passed')).toBe(true);

    const errDoc = createSampleValidPage();
    errDoc.dataSource = {
      ...createDefaultPageApiConfig(),
      enabled: true,
      endpoint: '/api/mock/enterprise-campaign?format=enterprise-code&scenario=error',
      method: 'GET',
      responseProtocol: 'auto',
    };
    const errReport = await runPreflightAudit({
      document: errDoc,
      provider: 'local',
      skipNetworkProbe: true,
    });
    expect(errReport.canPublish).toBe(false);
    expect(errReport.checks.some((c) => c.category === 'api' && c.status === 'blocker')).toBe(true);
  });
});
