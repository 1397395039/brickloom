import { resolve } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { searchBricks, getBrickSchemas } from '@brick/bricks/catalog';
import {
  deleteCustomBrickOnServer,
  deployPageDocumentOnServer,
  getBrickSpecDocument,
  getLiveBrickSchemas,
  listCustomBricksFromServer,
  preflightPageDocumentOnServer,
  rollbackCustomBrickOnServer,
  scaffoldBrickComponent,
  searchLiveBricks,
  validateBrickComponent,
} from '../index.js';

afterEach(() => {
  delete process.env.BRICK_ADMIN_TOKEN;
  vi.restoreAllMocks();
});

function createJsonResponse(payload: unknown, status = 200) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

describe('@brick/mcp-server authoring & discovery tools', () => {
  it('discovers curated marketing bricks and exports JSON schemas', () => {
    const promoBricks = searchBricks({ query: '优惠券 倒计时' });
    expect(promoBricks.length).toBeGreaterThanOrEqual(2);
    expect(promoBricks.some((b) => b.name === 'CouponStrip')).toBe(true);

    const schemas = getBrickSchemas(['HeroPromo', 'LeadForm']);
    expect(schemas).toHaveLength(2);
    expect(schemas[0]?.jsonSchema).toBeTruthy();
  });

  it('scaffolds basic and interactive Base UI brick components that pass full validation', async () => {
    const spec = getBrickSpecDocument();
    expect(spec).toContain('baseBrickPropsSchema');
    expect(spec).toContain('deploy_page_document');
    expect(spec).toContain('BrickLink');
    expect(spec).toContain('validate_site_document');

    const basicScaffold = scaffoldBrickComponent({
      name: 'FlashBanner',
      label: `双11'爆款"礼盒\\限免`,
      category: 'promotion',
      description: `支持多行\n与'单引号'"双引号"安全转义`,
      preset: 'basic',
    });

    const basicCheck = await validateBrickComponent({
      schemaSource: basicScaffold.schemaSource,
      componentSource: basicScaffold.componentSource,
      workspaceRoot: resolve(process.cwd()),
    });

    expect(basicCheck.contractErrors).toHaveLength(0);
    expect(basicCheck.securityErrors).toHaveLength(0);
    expect(basicCheck.schemaErrors).toHaveLength(0);
    expect(basicCheck.buildErrors).toHaveLength(0);
    expect(basicCheck.passed).toBe(true);

    const interactiveScaffold = scaffoldBrickComponent({
      name: 'InteractivePromoCard',
      label: '互动规则闪购卡',
      category: 'promotion',
      description: '内置 Base UI Dialog、CVA 变体与权益切换的互动组件',
      preset: 'interactive',
    });

    const interactiveCheck = await validateBrickComponent({
      schemaSource: interactiveScaffold.schemaSource,
      componentSource: interactiveScaffold.componentSource,
      workspaceRoot: resolve(process.cwd()),
    });

    expect(interactiveCheck.contractErrors).toHaveLength(0);
    expect(interactiveCheck.securityErrors).toHaveLength(0);
    expect(interactiveCheck.importErrors).toHaveLength(0);
    expect(interactiveCheck.schemaErrors).toHaveLength(0);
    expect(interactiveCheck.buildErrors).toHaveLength(0);
    expect(interactiveCheck.passed).toBe(true);
  }, 25_000);

  it('blocks insecure or non-compliant custom components (eval / missing tokens)', async () => {
    const badCheck = await validateBrickComponent({
      schemaSource: `import React from 'react'; export const s = {};`,
      componentSource: `export const Bad = () => { eval('1+1'); return <div>{document.cookie}</div>; };`,
      workspaceRoot: resolve(process.cwd()),
    });

    expect(badCheck.passed).toBe(false);
    expect(badCheck.contractErrors.length).toBeGreaterThan(0);
    expect(badCheck.securityErrors.length).toBeGreaterThanOrEqual(2);
  });

  it('federates live custom bricks and executes lifecycle/deploy tools with admin token forwarding', async () => {
    process.env.BRICK_ADMIN_TOKEN = 'mcp-secret-token';
    const seenAuthHeaders: string[] = [];
    const customSpec = {
      id: 'cb_live_vip_1',
      kind: 'code',
      name: 'VipGiftShowcase',
      label: '会员盲盒礼遇卡',
      category: 'promotion',
      description: '展示会员专属盲盒礼遇与限量角标',
      tags: ['会员', '盲盒'],
      layout: 'media-split',
      supportedViewports: ['h5', 'pc'],
      isConversionBlock: true,
      referenceImageUrl: '',
      designPrompt: '',
      defaultProps: { visibility: 'all', title: '会员专属盲盒' },
      compliance: { passed: true, checks: [] },
      codeMeta: {
        activeVersion: '1.2.0',
        bundleUrl: '/api/custom-bricks/code/VipGiftShowcase/versions/1.2.0/bundle.js',
        styleUrl: '/api/custom-bricks/code/VipGiftShowcase/versions/1.2.0/style.css',
        integritySha256: 'abc',
        bundleSizeBytes: 2048,
        usesBaseUi: true,
        usesMotion: false,
        propsJsonSchema: {
          type: 'object',
          properties: {
            visibility: { type: 'string', enum: ['all', 'h5-only', 'pc-only'] },
            title: { type: 'string' },
          },
        },
        versions: [
          {
            version: '1.2.0',
            changelog: 'Upgrade dialog',
            sourceOrigin: 'mcp',
            integritySha256: 'abc',
            bundleUrl: '/api/custom-bricks/code/VipGiftShowcase/versions/1.2.0/bundle.js',
            styleUrl: '/api/custom-bricks/code/VipGiftShowcase/versions/1.2.0/style.css',
            bundleSizeBytes: 2048,
            usesBaseUi: true,
            usesMotion: false,
            createdAt: '2026-11-27T00:00:00.000Z',
          },
        ],
      },
      createdAt: '2026-11-27T00:00:00.000Z',
      updatedAt: '2026-11-27T00:00:00.000Z',
    };

    const serverUrl = 'http://brick-server.test:8787';
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = typeof input === 'string' ? input : input.toString();
      const method = (init?.method || 'GET').toUpperCase();
      const headers = new Headers(init?.headers);
      const auth = headers.get('authorization');
      if (auth) seenAuthHeaders.push(auth);

      if (method === 'GET' && url === `${serverUrl}/api/custom-bricks`) {
        return createJsonResponse({ items: [customSpec] });
      }
      if (method === 'POST' && url === `${serverUrl}/api/custom-bricks/code/VipGiftShowcase/rollback`) {
        const parsed = JSON.parse(String(init?.body ?? '{}'));
        return createJsonResponse({
          rolledBack: {
            ...customSpec,
            codeMeta: { ...customSpec.codeMeta, activeVersion: parsed.version },
          },
          items: [customSpec],
        });
      }
      if (method === 'DELETE' && url === `${serverUrl}/api/custom-bricks/cb_live_vip_1`) {
        return createJsonResponse({ items: [] });
      }
      if (method === 'POST' && url === `${serverUrl}/api/deploy/preflight`) {
        return createJsonResponse({ report: { passed: true, canPublish: true, score: 98, checks: [] } });
      }
      if (method === 'POST' && url === `${serverUrl}/api/deploy/publish`) {
        return createJsonResponse({
          site: { siteId: 'site_1', slug: 'vip-promo', liveUrl: 'http://127.0.0.1:8787/p/vip-promo/' },
          version: { versionId: 'v1' },
          preflight: { passed: true, canPublish: true, score: 98 },
        });
      }
      return createJsonResponse({ error: `Unexpected ${method} ${url}` }, 404);
    });

    const found = await searchLiveBricks({ query: '盲盒' }, serverUrl);
    expect(found.some((b) => b.name === 'VipGiftShowcase' && b.isCustom)).toBe(true);

    const schemas = await getLiveBrickSchemas(['VipGiftShowcase'], serverUrl);
    expect(schemas).toHaveLength(1);
    expect(schemas[0]?.isCustom).toBe(true);
    expect(schemas[0]?.activeVersion).toBe('1.2.0');

    const listed = await listCustomBricksFromServer({ serverUrl });
    expect(listed.ok).toBe(true);
    expect(listed.count).toBe(1);
    expect(listed.items[0]?.name).toBe('VipGiftShowcase');

    const rolled = await rollbackCustomBrickOnServer({
      name: 'VipGiftShowcase',
      version: '1.0.0',
      serverUrl,
    });
    expect(rolled.ok).toBe(true);
    expect(rolled.activeVersion).toBe('1.0.0');

    // Deleting by component name should automatically resolve its ID (`cb_live_vip_1`)
    const deleted = await deleteCustomBrickOnServer({ idOrName: 'VipGiftShowcase', serverUrl });
    expect(deleted.ok).toBe(true);
    expect(deleted.deletedId).toBe('cb_live_vip_1');
    expect(deleted.remainingCount).toBe(0);

    const preflight = await preflightPageDocumentOnServer({ document: { title: 'Test' }, serverUrl });
    expect(preflight.ok).toBe(true);
    expect(preflight.report?.score).toBe(98);

    const deployed = await deployPageDocumentOnServer({
      document: { title: 'Test' },
      provider: 'local',
      slug: 'vip-promo',
      serverUrl,
    });
    expect(deployed.ok).toBe(true);
    expect(deployed.site?.slug).toBe('vip-promo');

    expect(seenAuthHeaders.length).toBeGreaterThanOrEqual(7);
    expect(seenAuthHeaders.every((h) => h === 'Bearer mcp-secret-token')).toBe(true);
  });

  it('forwards full multi-page SiteDocument v2.0 payloads in preflight and deploy MCP helpers', async () => {
    const seenBodies: any[] = [];
    const serverUrl = 'http://brick-server.test:8787';
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = typeof input === 'string' ? input : input.toString();
      seenBodies.push({ url, body: JSON.parse(String(init?.body ?? '{}')) });
      if (url.endsWith('/api/deploy/preflight')) {
        return createJsonResponse({ report: { passed: true, canPublish: true, score: 100, checks: [] } });
      }
      return createJsonResponse({
        site: { siteId: 'site_multi', slug: 'multi-demo', liveUrl: 'http://127.0.0.1:8787/p/multi-demo/' },
        version: { versionId: 'v1' },
        preflight: { passed: true, canPublish: true, score: 100 },
      });
    });

    const mockSite = { version: '2.0', name: 'MCP Multi-Page Site', homePageId: 'page_home', pages: [] };
    const pre = await preflightPageDocumentOnServer({ site: mockSite, serverUrl });
    expect(pre.ok).toBe(true);

    const dep = await deployPageDocumentOnServer({
      site: mockSite,
      provider: 'local',
      slug: 'multi-demo',
      serverUrl,
    });
    expect(dep.ok).toBe(true);
    expect(seenBodies[0]?.body?.site?.version).toBe('2.0');
    expect(seenBodies[1]?.body?.site?.version).toBe('2.0');
  });
});
