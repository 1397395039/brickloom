import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { BRICK_CATALOG_MAP } from '@brick/bricks/catalog';
import {
  buildPageLinkUrl,
  createDefaultPageApiConfig,
  createEmptyPageDocument,
  createEmptySitePage,
  generateSafeThemeFromSeed,
  SiteDocumentSchema,
  type SiteDocument,
} from '@brick/spec';
import { buildViteProjectFiles } from '../deploy/export-builder.js';
import { sanitizeSiteDocumentForPublic } from '../deploy/export-sanitizer.js';
import { deleteDeployedSite } from '../deploy/store.js';
import { createAgentApp } from '../index.js';
import { rewriteLinksToPageIds } from '../orchestrator/build-site.js';
import {
  JsonFileStorageAdapter,
  PostgresStorageAdapter,
  setStorageAdapter,
  SqliteStorageAdapter,
  type PostgresQueryExecutor,
} from '../store/storage-adapter.js';

function makeBrick(type: string, id: string, overrides: Record<string, unknown> = {}) {
  const entry = BRICK_CATALOG_MAP.get(type);
  const defaults = entry ? structuredClone(entry.defaultProps as Record<string, unknown>) : {};
  return { id, type, props: { ...defaults, ...overrides } };
}

function createSampleMultiPageSite(routingMode: 'hash' | 'clean' = 'hash'): SiteDocument {
  const theme = generateSafeThemeFromSeed({
    brandName: 'WaveTest',
    preset: 'tech-noir',
    seedHex: '#0071E3',
  });
  const homeDoc = createEmptyPageDocument({
    title: '活动主会场',
    theme,
    dataSource: {
      ...createDefaultPageApiConfig(),
      enabled: true,
      endpoint: 'https://api.example.com/campaign',
      headers: [{ key: 'Authorization', value: 'Bearer SUPER_SECRET_PAGE_TOKEN' }],
    },
    blocks: [
      makeBrick('SiteNavbar', 'nav-1', {
        brandText: 'WaveTest',
        links: [
          { label: '首页', linkUrl: buildPageLinkUrl('page_home') },
          { label: '定价', linkUrl: buildPageLinkUrl('page_pricing', 'pricing-pro') },
        ],
        ctaText: '立即预约',
        ctaUrl: buildPageLinkUrl('page_pricing', 'lead-form-1'),
      }),
      makeBrick('HeroPromo', 'hero-1', {
        headline: '测试主会场标题',
        subheadline: '验证脱敏与模块级路由跳转',
        imageUrl: 'art://tech-wave',
        ctaText: '查看套餐',
        ctaUrl: buildPageLinkUrl('page_pricing', 'pricing-pro'),
        apiBinding: {
          enabled: true,
          url: 'https://api.example.com/hero',
          method: 'GET',
          headers: [{ key: 'X-Api-Key', value: 'SUPER_SECRET_BLOCK_KEY' }],
          mappings: {},
        },
      }),
    ],
  });

  const pricingDoc = createEmptyPageDocument({
    title: '定价方案页',
    theme,
    blocks: [
      makeBrick('SiteNavbar', 'nav-2', {
        brandText: 'WaveTest',
        links: [
          { label: '首页', linkUrl: buildPageLinkUrl('page_home') },
          { label: '定价', linkUrl: buildPageLinkUrl('page_pricing') },
        ],
        ctaText: '去留资',
        ctaUrl: '#lead-form-1',
      }),
      makeBrick('PricingTiers', 'pricing-pro'),
      makeBrick('LeadForm', 'lead-form-1', {
        webhookUrl: 'https://open.feishu.cn/open-apis/bot/v2/hook/SUPER_SECRET_WEBHOOK',
      }),
    ],
  });

  return SiteDocumentSchema.parse({
    version: '2.0',
    name: 'WaveTest 多页站',
    homePageId: 'page_home',
    routingMode,
    sharedTheme: theme,
    sharedAssets: [],
    pages: [
      createEmptySitePage({
        id: 'page_home',
        slug: '/',
        title: '首页',
        isHome: true,
        document: homeDoc,
      }),
      createEmptySitePage({
        id: 'page_pricing',
        slug: '/pricing',
        title: '定价',
        isHome: false,
        document: pricingDoc,
      }),
    ],
  });
}

const tempDirs: string[] = [];
const publishedSiteIds: string[] = [];
const createdAdapters: Array<{ close: () => Promise<void> }> = [];

afterEach(async () => {
  setStorageAdapter(null);
  while (createdAdapters.length > 0) {
    const adapter = createdAdapters.pop();
    await adapter?.close().catch(() => {});
  }
  while (publishedSiteIds.length > 0) {
    const id = publishedSiteIds.pop();
    if (id) await deleteDeployedSite(id).catch(() => {});
  }
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir) await rm(dir, { recursive: true, force: true }).catch(() => {});
  }
});

describe('Waves 1-3 Backend Capabilities', () => {
  it('sanitizes all private credentials and emits Day 4 module routing + H5 menu in Vite ZIP export', async () => {
    const site = createSampleMultiPageSite('hash');
    const sanitized = sanitizeSiteDocumentForPublic(site);

    const sanitizedJson = JSON.stringify(sanitized);
    expect(sanitizedJson).not.toContain('SUPER_SECRET_PAGE_TOKEN');
    expect(sanitizedJson).not.toContain('SUPER_SECRET_BLOCK_KEY');
    expect(sanitizedJson).not.toContain('SUPER_SECRET_WEBHOOK');

    const files = await buildViteProjectFiles(site);
    const byPath = new Map(
      files.map((f) => [
        f.path,
        f.contentText ?? (f.contentBase64 ? Buffer.from(f.contentBase64, 'base64').toString('utf8') : ''),
      ]),
    );

    const siteSchemaText = byPath.get('src/site.schema.json') ?? '';
    expect(siteSchemaText).not.toContain('SUPER_SECRET_PAGE_TOKEN');
    expect(siteSchemaText).not.toContain('SUPER_SECRET_BLOCK_KEY');
    expect(siteSchemaText).not.toContain('SUPER_SECRET_WEBHOOK');

    const appSource = byPath.get('src/App.tsx') ?? '';
    expect(appSource).toContain('data-brick-id');
    expect(appSource).toContain('scrollToBrickTarget');
    expect(appSource).toContain('?block=');

    const rendererSource = byPath.get('src/components/BrickRenderer.tsx') ?? '';
    expect(rendererSource).toContain('mobileOpen');
    expect(rendererSource).toContain('data-brick-id');
  });

  it('preserves #<blockId> module anchors when rewriteLinksToPageIds rewrites AI links', () => {
    const keyToId = new Map([
      ['home', 'page_home'],
      ['pricing', 'page_pricing'],
    ]);
    const slugToId = new Map([
      ['/', 'page_home'],
      ['/pricing', 'page_pricing'],
    ]);
    const validIds = new Set(['page_home', 'page_pricing']);

    const rewritten = rewriteLinksToPageIds(
      {
        ctaUrl: 'page://pricing#pricing-pro',
        secondaryCtaUrl: '/pricing#lead-form-1',
        samePageAnchor: '#faq-1',
        nested: [{ linkUrl: 'page://page_pricing#tier-2' }],
      },
      keyToId,
      slugToId,
      validIds,
      'page_home',
    ) as any;

    expect(rewritten.ctaUrl).toBe('page://page_pricing#pricing-pro');
    expect(rewritten.secondaryCtaUrl).toBe('page://page_pricing#lead-form-1');
    expect(rewritten.samePageAnchor).toBe('#faq-1');
    expect(rewritten.nested[0].linkUrl).toBe('page://page_pricing#tier-2');
  });

  it('supports Clean Path SPA rewrite with <base href> injection while preserving 404 on missing assets', async () => {
    const app = createAgentApp();
    const slug = `clean-spa-${Date.now().toString(36)}`;
    const site = sanitizeSiteDocumentForPublic(createSampleMultiPageSite('clean'), { stripAssets: false });
    for (const page of site.pages) {
      if (page.document.dataSource) page.document.dataSource.enabled = false;
      for (const block of page.document.blocks) {
        if ((block.props as any)?.apiBinding) {
          (block.props as any).apiBinding.enabled = false;
        }
      }
    }

    const pubRes = await app.request('/api/deploy/publish', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        site,
        provider: 'local',
        slug,
        allowWarnings: true,
      }),
    });
    expect(pubRes.status).toBe(200);
    const pubJson = (await pubRes.json()) as any;
    if (pubJson?.site?.siteId) {
      publishedSiteIds.push(pubJson.site.siteId);
    }

    const subRouteRes = await app.request(`/p/${slug}/pricing`);
    expect(subRouteRes.status).toBe(200);
    const html = await subRouteRes.text();
    expect(html).toContain(`<base href="/p/${slug}/" />`);

    const missingAssetRes = await app.request(`/p/${slug}/assets/does-not-exist.js`);
    expect(missingAssetRes.status).toBe(404);
  });

  it('persists tenant-isolated KV records across JsonFile, native node:sqlite, and Postgres adapters', async () => {
    // 1. JsonFileStorageAdapter
    const tempDir = await mkdtemp(join(tmpdir(), 'brickloom-kv-'));
    tempDirs.push(tempDir);
    const jsonAdapter = new JsonFileStorageAdapter(tempDir);
    createdAdapters.push(jsonAdapter);

    await jsonAdapter.set('items', 'k1', { name: 'Alpha' }, 'tenant-a');
    await jsonAdapter.set('items', 'k1', { name: 'Beta' }, 'tenant-b');
    expect(await jsonAdapter.get<{ name: string }>('items', 'k1', 'tenant-a')).toEqual({ name: 'Alpha' });
    expect(await jsonAdapter.get<{ name: string }>('items', 'k1', 'tenant-b')).toEqual({ name: 'Beta' });
    expect((await jsonAdapter.list('items', 'tenant-a')).length).toBe(1);
    expect(await jsonAdapter.delete('items', 'k1', 'tenant-a')).toBe(true);
    expect(await jsonAdapter.get('items', 'k1', 'tenant-a')).toBeNull();

    // 2. SqliteStorageAdapter (Node 24 native `node:sqlite`)
    const sqliteAdapter = new SqliteStorageAdapter(':memory:');
    createdAdapters.push(sqliteAdapter);

    await sqliteAdapter.set('templates', 't1', { title: 'Tenant A Template' }, 'tenant-a');
    await sqliteAdapter.set('templates', 't1', { title: 'Tenant B Template' }, 'tenant-b');
    expect(await sqliteAdapter.get<{ title: string }>('templates', 't1', 'tenant-a')).toEqual({
      title: 'Tenant A Template',
    });
    expect(await sqliteAdapter.get<{ title: string }>('templates', 't1', 'tenant-b')).toEqual({
      title: 'Tenant B Template',
    });
    expect((await sqliteAdapter.list('templates', 'tenant-a')).length).toBe(1);
    expect(await sqliteAdapter.delete('templates', 't1', 'tenant-a')).toBe(true);
    expect(await sqliteAdapter.get('templates', 't1', 'tenant-a')).toBeNull();

    // 3. PostgresStorageAdapter with mock PostgresQueryExecutor
    const rows = new Map<string, { record_key: string; payload_json: unknown; updated_at: string }>();
    const mockPgClient: PostgresQueryExecutor = {
      async query(sql, params = []) {
        if (sql.includes('CREATE TABLE')) return { rows: [], rowCount: 0 };
        if (sql.includes('INSERT INTO brick_kv_store')) {
          const [tenant = '', ns = '', key = '', payload = 'null', updatedAt = ''] = params.map(String);
          rows.set(`${tenant}:${ns}:${key}`, {
            record_key: key,
            payload_json: JSON.parse(payload),
            updated_at: updatedAt,
          });
          return { rows: [], rowCount: 1 };
        }
        if (sql.includes('SELECT payload_json')) {
          const [tenant = '', ns = '', key = ''] = params.map(String);
          const found = rows.get(`${tenant}:${ns}:${key}`);
          return { rows: found ? [{ payload_json: found.payload_json }] : [], rowCount: found ? 1 : 0 };
        }
        if (sql.includes('SELECT record_key')) {
          const [tenant = '', ns = ''] = params.map(String);
          const prefix = `${tenant}:${ns}:`;
          const list = [...rows.entries()].filter(([k]) => k.startsWith(prefix)).map(([, v]) => v);
          return { rows: list, rowCount: list.length };
        }
        if (sql.includes('DELETE FROM brick_kv_store')) {
          const [tenant = '', ns = '', key = ''] = params.map(String);
          const existed = rows.delete(`${tenant}:${ns}:${key}`);
          return { rows: [], rowCount: existed ? 1 : 0 };
        }
        return { rows: [], rowCount: 0 };
      },
      async end() {},
    };
    const pgAdapter = new PostgresStorageAdapter({ client: mockPgClient });
    createdAdapters.push(pgAdapter);

    await pgAdapter.set('sites', 's1', { slug: 'a' }, 'org-1');
    await pgAdapter.set('sites', 's1', { slug: 'b' }, 'org-2');
    expect(await pgAdapter.get<{ slug: string }>('sites', 's1', 'org-1')).toEqual({ slug: 'a' });
    expect(await pgAdapter.get<{ slug: string }>('sites', 's1', 'org-2')).toEqual({ slug: 'b' });
    expect((await pgAdapter.list('sites', 'org-1')).length).toBe(1);
    expect(await pgAdapter.delete('sites', 's1', 'org-1')).toBe(true);
    expect(await pgAdapter.get('sites', 's1', 'org-1')).toBeNull();
  });

  it('serves community marketplace catalog and isolates tenant-published templates via X-Brick-Tenant', async () => {
    const sqliteAdapter = new SqliteStorageAdapter(':memory:');
    createdAdapters.push(sqliteAdapter);
    setStorageAdapter(sqliteAdapter);

    const app = createAgentApp();

    const healthRes = await app.request('/api/health');
    expect(healthRes.status).toBe(200);
    const healthJson = (await healthRes.json()) as any;
    expect(healthJson.storage.driver).toBe('sqlite');
    expect(healthJson.storage.multiTenantHeader).toBe('X-Brick-Tenant');

    const listRes = await app.request('/api/marketplace/items');
    expect(listRes.status).toBe(200);
    const listJson = (await listRes.json()) as any;
    expect(listJson.counts.bricks).toBeGreaterThanOrEqual(4);
    expect(listJson.counts.templates).toBeGreaterThanOrEqual(2);

    const site = createSampleMultiPageSite('hash');
    const pubRes = await app.request('/api/marketplace/publish', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Brick-Tenant': 'acme-growth',
      },
      body: JSON.stringify({
        kind: 'template',
        title: 'ACME 专属双页模板',
        category: 'team',
        description: '仅在 acme-growth 租户内可见的定制模板',
        author: 'ACME Team',
        tags: ['内部模板'],
        site,
      }),
    });
    expect(pubRes.status).toBe(200);
    const pubJson = (await pubRes.json()) as any;
    expect(pubJson.published.title).toBe('ACME 专属双页模板');

    const tenantAList = await (
      await app.request('/api/marketplace/items', { headers: { 'X-Brick-Tenant': 'acme-growth' } })
    ).json();
    const tenantBList = await (
      await app.request('/api/marketplace/items', { headers: { 'X-Brick-Tenant': 'other-org' } })
    ).json();

    expect((tenantAList as any).items.some((i: any) => i.title === 'ACME 专属双页模板')).toBe(true);
    expect((tenantBList as any).items.some((i: any) => i.title === 'ACME 专属双页模板')).toBe(false);
  });
});
