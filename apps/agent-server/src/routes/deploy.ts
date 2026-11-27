import { readFile } from 'node:fs/promises';
import { extname, normalize, resolve } from 'node:path';
import { Hono } from 'hono';
import { z } from 'zod';
import {
  DeployProviderIdSchema,
  DeploymentVersionSchema,
  PageDocumentSchema,
} from '@brick/spec';
import { assembleStaticSite } from '../deploy/assembler.js';
import { runPreflightAudit } from '../deploy/preflight.js';
import { getDeployProvider, listDeployProviders } from '../deploy/providers.js';
import {
  deleteDeployedSite,
  findSiteById,
  findSiteByShortCode,
  findSiteBySlug,
  generateShortCode,
  generateSlug,
  getVersionOutputDir,
  incrementSiteVisits,
  listDeployedSites,
  readDeploymentVersionSchema,
  rollbackSiteVersion,
  upsertSiteDeployment,
} from '../deploy/store.js';

export const deployApiRoutes = new Hono();
export const publicSiteRoutes = new Hono();

const preflightReqSchema = z.object({
  document: PageDocumentSchema,
  provider: DeployProviderIdSchema.default('local'),
});

const publishReqSchema = z.object({
  document: PageDocumentSchema,
  provider: DeployProviderIdSchema.default('local'),
  siteId: z.string().optional(),
  slug: z.string().optional(),
  note: z.string().max(120).optional(),
  allowWarnings: z.boolean().default(true),
});

deployApiRoutes.get('/deploy/providers', (c) => {
  return c.json({ providers: listDeployProviders() });
});

deployApiRoutes.post('/deploy/preflight', async (c) => {
  const raw = await c.req.json().catch(() => null);
  const parsed = preflightReqSchema.safeParse(raw);
  if (!parsed.success) {
    return c.json({ error: '页面数据格式校验失败', issues: parsed.error.issues }, 400);
  }
  const report = await runPreflightAudit({
    document: parsed.data.document,
    provider: parsed.data.provider,
  });
  return c.json({ report });
});

deployApiRoutes.post('/deploy/publish', async (c) => {
  const raw = await c.req.json().catch(() => null);
  const parsed = publishReqSchema.safeParse(raw);
  if (!parsed.success) {
    return c.json({ error: '发布参数校验失败', issues: parsed.error.issues }, 400);
  }

  const { document: doc, provider: providerId, note, allowWarnings } = parsed.data;
  const provider = getDeployProvider(providerId);
  if (!provider.isConfigured()) {
    return c.json(
      {
        error: `发布渠道「${provider.displayName}」尚未配置环境变量：${provider.requiredEnvVars.join(', ')}`,
      },
      400,
    );
  }

  const preflight = await runPreflightAudit({ document: doc, provider: providerId });
  if (!preflight.canPublish) {
    return c.json(
      {
        error: `上线前体检发现 ${preflight.blockerCount} 项阻塞问题，已阻止发布，请先修复。`,
        preflight,
      },
      422,
    );
  }
  if (!allowWarnings && preflight.warningCount > 0) {
    return c.json(
      {
        error: `上线前体检存在 ${preflight.warningCount} 项警告，请确认后再次发布。`,
        preflight,
      },
      422,
    );
  }

  try {
    const existingSite = parsed.data.siteId ? await findSiteById(parsed.data.siteId) : null;
    const siteId = existingSite?.siteId ?? `site_${Date.now().toString(36)}`;
    const slug = existingSite?.slug ?? generateSlug(doc.theme.brandName || doc.title, parsed.data.slug);
    const shortCode = existingSite?.shortCode ?? generateShortCode();
    const nextVersionNumber = existingSite
      ? Math.max(0, ...existingSite.versions.map((v) => v.versionNumber)) + 1
      : 1;
    const versionId = `v${nextVersionNumber}`;

    const outputDir = getVersionOutputDir(siteId, versionId);
    const assembled = await assembleStaticSite({ document: doc, outputDir });

    const reqOrigin = new URL(c.req.url).origin;
    const deployed = await provider.deploy({
      siteId,
      slug,
      shortCode,
      versionId,
      requestOrigin: reqOrigin,
      assembled,
    });

    const versionRecord = DeploymentVersionSchema.parse({
      versionId,
      versionNumber: nextVersionNumber,
      siteId,
      slug,
      shortCode,
      provider: providerId,
      url: deployed.url,
      shortUrl: deployed.shortUrl,
      qrUrl: deployed.qrUrl,
      versionUrl: deployed.versionUrl,
      note: note?.trim() || (nextVersionNumber === 1 ? '首次上线发布' : `迭代发布 ${versionId}`),
      pageTitle: doc.title,
      blockCount: doc.blocks.length,
      customBricksUsed: assembled.customBricksUsed,
      preflightSummary: {
        passed: preflight.passed,
        score: preflight.score,
        blockerCount: preflight.blockerCount,
        warningCount: preflight.warningCount,
      },
      assetCount: assembled.assetCount,
      totalBytes: assembled.totalBytes,
      createdAt: new Date().toISOString(),
    });

    const site = await upsertSiteDeployment({
      siteId,
      slug,
      shortCode,
      title: doc.title,
      version: versionRecord,
    });

    return c.json({ site, version: versionRecord, preflight });
  } catch (err: any) {
    return c.json({ error: err?.message || '构建或发布站点失败' }, 500);
  }
});

deployApiRoutes.get('/deploy/sites', async (c) => {
  const sites = await listDeployedSites();
  return c.json({ sites });
});

deployApiRoutes.get('/deploy/sites/:siteId/versions/:versionId/schema', async (c) => {
  const siteId = c.req.param('siteId');
  const versionId = c.req.param('versionId');
  const doc = await readDeploymentVersionSchema(siteId, versionId);
  if (!doc) return c.json({ error: '未找到该版本的页面 Schema 快照' }, 404);
  return c.json({ document: doc });
});

deployApiRoutes.post('/deploy/sites/:siteId/rollback', async (c) => {
  const siteId = c.req.param('siteId');
  const raw = await c.req.json().catch(() => null);
  const versionId = typeof raw?.versionId === 'string' ? raw.versionId.trim() : '';
  if (!versionId) return c.json({ error: '请提供目标 versionId' }, 400);

  try {
    const site = await rollbackSiteVersion(siteId, versionId);
    return c.json({ site });
  } catch (err: any) {
    return c.json({ error: err?.message || '回滚失败' }, 400);
  }
});

deployApiRoutes.delete('/deploy/sites/:siteId', async (c) => {
  const siteId = c.req.param('siteId');
  try {
    const sites = await deleteDeployedSite(siteId);
    return c.json({ sites });
  } catch (err: any) {
    return c.json({ error: err?.message || '删除站点失败' }, 400);
  }
});

// ---------------------------------------------------------------------------
// Public Static Site Hosting & Short-Link Gateway (`/p/:slug/*` & `/s/:code`)
// ---------------------------------------------------------------------------

const MIME_MAP: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2',
  '.ico': 'image/x-icon',
};

async function serveStaticFromVersionDir(c: any, versionDir: string, rawSubPath: string) {
  const cleanSub = (rawSubPath || 'index.html').replace(/^\/+/, '') || 'index.html';
  const normalized = normalize(cleanSub);
  if (normalized.startsWith('..') || normalized.includes('..\\') || normalized.includes('../')) {
    return c.text('Forbidden', 403);
  }
  const absPath = resolve(versionDir, normalized);
  if (!absPath.startsWith(versionDir)) {
    return c.text('Forbidden', 403);
  }

  try {
    const data = await readFile(absPath);
    const ext = extname(absPath).toLowerCase();
    c.header('Content-Type', MIME_MAP[ext] ?? 'application/octet-stream');
    c.header(
      'Cache-Control',
      ext === '.html' || ext === '.json'
        ? 'no-cache, no-store, must-revalidate'
        : 'public, max-age=31536000, immutable',
    );
    return c.body(data);
  } catch {
    return c.text('Not Found', 404);
  }
}

publicSiteRoutes.get('/s/:shortCode', async (c) => {
  const shortCode = c.req.param('shortCode');
  const site = await findSiteByShortCode(shortCode);
  if (!site) return c.text('短链不存在或已下线', 404);
  void incrementSiteVisits(site.siteId);
  return c.redirect(`/p/${encodeURIComponent(site.slug)}/`, 302);
});

publicSiteRoutes.get('/p/:slug', (c) => {
  const slug = c.req.param('slug');
  return c.redirect(`/p/${encodeURIComponent(slug)}/`, 301);
});

publicSiteRoutes.get('/p/:slug/v/:versionId', (c) => {
  const slug = c.req.param('slug');
  const versionId = c.req.param('versionId');
  return c.redirect(`/p/${encodeURIComponent(slug)}/v/${encodeURIComponent(versionId)}/`, 301);
});

publicSiteRoutes.get('/p/:slug/v/:versionId/*', async (c) => {
  const slug = c.req.param('slug');
  const versionId = c.req.param('versionId');
  const site = await findSiteBySlug(slug);
  if (!site) return c.text('站点不存在', 404);

  const prefix = `/p/${encodeURIComponent(slug)}/v/${encodeURIComponent(versionId)}/`;
  const rawPath = new URL(c.req.url).pathname;
  const subPath = rawPath.startsWith(prefix) ? decodeURIComponent(rawPath.slice(prefix.length)) : 'index.html';
  const versionDir = getVersionOutputDir(site.siteId, versionId);
  return await serveStaticFromVersionDir(c, versionDir, subPath);
});

publicSiteRoutes.get('/p/:slug/*', async (c) => {
  const slug = c.req.param('slug');
  const site = await findSiteBySlug(slug);
  if (!site) return c.text('站点不存在或尚未发布', 404);

  const prefix = `/p/${encodeURIComponent(slug)}/`;
  const rawPath = new URL(c.req.url).pathname;
  const subPath = rawPath.startsWith(prefix) ? decodeURIComponent(rawPath.slice(prefix.length)) : 'index.html';
  if (!subPath || subPath === 'index.html') {
    void incrementSiteVisits(site.siteId);
  }
  const versionDir = getVersionOutputDir(site.siteId, site.activeVersionId);
  return await serveStaticFromVersionDir(c, versionDir, subPath);
});
