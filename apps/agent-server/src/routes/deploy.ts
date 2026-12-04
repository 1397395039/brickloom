import { readFile } from 'node:fs/promises';
import { extname, normalize, resolve, sep } from 'node:path';
import { Hono } from 'hono';
import { z } from 'zod';
import {
  DeployProviderIdSchema,
  DeploymentVersionSchema,
  getSiteHomePage,
  migratePageToSiteDocument,
  normalizeSiteDocument,
  PageDocumentSchema,
  SiteDocumentSchema,
} from '@brick/spec';
import { assembleStaticSite } from '../deploy/assembler.js';
import { getMimeType } from '../deploy/mime.js';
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
  saveDeploymentVersionSchema,
  upsertSiteDeployment,
} from '../deploy/store.js';

export const deployApiRoutes = new Hono();
export const publicSiteRoutes = new Hono();

const preflightReqSchema = z
  .object({
    document: PageDocumentSchema.optional(),
    site: SiteDocumentSchema.optional(),
    provider: DeployProviderIdSchema.default('local'),
  })
  .refine((v) => Boolean(v.site || v.document), {
    message: '必须提供 site 或 document',
  });

const publishReqSchema = z
  .object({
    document: PageDocumentSchema.optional(),
    site: SiteDocumentSchema.optional(),
    provider: DeployProviderIdSchema.default('local'),
    siteId: z.string().optional(),
    slug: z.string().optional(),
    note: z.string().max(120).optional(),
    allowWarnings: z.boolean().default(true),
  })
  .refine((v) => Boolean(v.site || v.document), {
    message: '必须提供 site 或 document',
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
  const site = parsed.data.site
    ? normalizeSiteDocument(parsed.data.site)
    : migratePageToSiteDocument(parsed.data.document!);
  const report = await runPreflightAudit({
    site,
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

  const sitePayload = parsed.data.site
    ? normalizeSiteDocument(parsed.data.site)
    : migratePageToSiteDocument(parsed.data.document!);
  const doc = getSiteHomePage(sitePayload).document;
  const { provider: providerId, note, allowWarnings } = parsed.data;
  const provider = getDeployProvider(providerId);
  if (!provider.isConfigured()) {
    return c.json(
      {
        error: `发布渠道「${provider.displayName}」尚未配置环境变量：${provider.requiredEnvVars.join(', ')}`,
      },
      400,
    );
  }

  const preflight = await runPreflightAudit({ site: sitePayload, provider: providerId });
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
    let slug =
      existingSite?.slug ??
      generateSlug(sitePayload.sharedTheme.brandName || sitePayload.name || doc.title, parsed.data.slug);
    if (!existingSite && parsed.data.slug?.trim()) {
      const slugConflict = await findSiteBySlug(slug);
      if (slugConflict) {
        return c.json(
          { error: `站点短路径 slug "${slug}" 已被「${slugConflict.title}」占用，请更换其他路径。` },
          409,
        );
      }
    } else if (!existingSite) {
      while (await findSiteBySlug(slug)) {
        slug = generateSlug(sitePayload.sharedTheme.brandName || sitePayload.name || doc.title);
      }
    }
    const shortCode = existingSite?.shortCode ?? generateShortCode();
    const nextVersionNumber = existingSite
      ? Math.max(0, ...existingSite.versions.map((v) => v.versionNumber)) + 1
      : 1;
    const versionId = `v${nextVersionNumber}`;

    const outputDir = getVersionOutputDir(siteId, versionId);
    const assembled = await assembleStaticSite({ site: sitePayload, outputDir, siteId });
    await saveDeploymentVersionSchema(
      siteId,
      versionId,
      sitePayload.pages.length > 1 || parsed.data.site ? sitePayload : doc,
    );

    const reqOrigin = new URL(c.req.url).origin;
    const deployed = await provider.deploy({
      siteId,
      slug,
      shortCode,
      versionId,
      requestOrigin: reqOrigin,
      assembled,
    });

    const totalBlocks = sitePayload.pages.reduce((sum, p) => sum + p.document.blocks.length, 0);
    const siteTitle =
      sitePayload.pages.length > 1
        ? `${sitePayload.name} (${sitePayload.pages.length}页)`
        : doc.title;

    const versionRecord = DeploymentVersionSchema.parse({
      versionId,
      versionNumber: nextVersionNumber,
      siteId,
      slug,
      shortCode,
      provider: providerId,
      providerDeploymentId: deployed.providerDeploymentId,
      url: deployed.url,
      shortUrl: deployed.shortUrl,
      qrUrl: deployed.qrUrl,
      versionUrl: deployed.versionUrl,
      note: note?.trim() || (nextVersionNumber === 1 ? '首次上线发布' : `迭代发布 ${versionId}`),
      pageTitle: siteTitle,
      blockCount: totalBlocks,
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
      title: siteTitle,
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
  const { site: archivedSite, ...plainDoc } = doc;
  return c.json({ document: plainDoc, ...(archivedSite ? { site: archivedSite } : {}) });
});

deployApiRoutes.post('/deploy/sites/:siteId/rollback', async (c) => {
  const siteId = c.req.param('siteId');
  const raw = await c.req.json().catch(() => null);
  const versionId = typeof raw?.versionId === 'string' ? raw.versionId.trim() : '';
  if (!versionId) return c.json({ error: '请提供目标 versionId' }, 400);

  try {
    const existing = await findSiteById(siteId);
    if (!existing) return c.json({ error: `未找到站点 ${siteId}` }, 404);
    const targetVer = existing.versions.find((v) => v.versionId === versionId);
    if (!targetVer) return c.json({ error: `未找到站点 ${siteId} 的发布版本 ${versionId}` }, 404);

    let overrides: { liveUrl?: string; versionUrl?: string } | undefined;
    const provider = getDeployProvider(targetVer.provider);
    if (provider.rollback) {
      overrides = await provider.rollback({ site: existing, targetVersion: targetVer });
    }

    const site = await rollbackSiteVersion(siteId, versionId, overrides);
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

const STATIC_ASSET_PREFIXES = ['assets/', 'custom-bricks/', 'external-packs/'];

function isCleanPathSpaRoute(normalizedSubPath: string): boolean {
  if (!normalizedSubPath || normalizedSubPath === 'index.html') return false;
  if (STATIC_ASSET_PREFIXES.some((prefix) => normalizedSubPath.startsWith(prefix))) {
    return false;
  }
  const clean = normalizedSubPath.replace(/\/+$/, '');
  if (!clean) return true;
  // Paths without a file extension (e.g. `pricing`, `products`, `about/team`) rewrite to index.html
  return extname(clean) === '';
}

async function serveStaticFromVersionDir(
  c: any,
  versionDir: string,
  rawSubPath: string,
  baseHref?: string,
) {
  const cleanSub = (rawSubPath || 'index.html').replace(/^\/+/, '') || 'index.html';
  const normalized = normalize(cleanSub);
  if (normalized.startsWith('..') || normalized.includes('..\\') || normalized.includes('../')) {
    return c.text('Forbidden', 403);
  }
  const absPath = resolve(versionDir, normalized);
  if (absPath !== versionDir && !absPath.startsWith(versionDir + sep)) {
    return c.text('Forbidden', 403);
  }

  try {
    const data = await readFile(absPath);
    const ext = extname(absPath).toLowerCase();
    c.header('Content-Type', getMimeType(absPath));
    if (ext === '.svg') {
      c.header('Content-Security-Policy', "default-src 'none'; style-src 'unsafe-inline'; sandbox");
    }
    c.header(
      'Cache-Control',
      ext === '.html' || ext === '.json'
        ? 'no-cache, no-store, must-revalidate'
        : 'public, max-age=31536000, immutable',
    );
    return c.body(data);
  } catch {
    // Clean Path SPA Rewrite: serve index.html with `<base href>` so nested `/p/:slug/pricing`
    // loads relative `./assets/*` cleanly with HTTP 200 instead of 404.
    if (isCleanPathSpaRoute(normalized)) {
      try {
        let html = await readFile(resolve(versionDir, 'index.html'), 'utf8');
        if (baseHref) {
          const safeBase = baseHref.replace(/"/g, '&quot;');
          if (!/<base\s/i.test(html)) {
            html = html.replace(/<head([^>]*)>/i, `<head$1>\n  <base href="${safeBase}" />`);
          }
          html = html.replace(
            'window.__BRICK_ASSET_BASE__="./";',
            `window.__BRICK_ASSET_BASE__=${JSON.stringify(baseHref)};`,
          );
        }
        c.header('Content-Type', 'text/html; charset=utf-8');
        c.header('Cache-Control', 'no-cache, no-store, must-revalidate');
        return c.body(html);
      } catch {
        return c.text('Not Found', 404);
      }
    }
    return c.text('Not Found', 404);
  }
}

function safeDecodeSubPath(encoded: string): string | null {
  try {
    return decodeURIComponent(encoded);
  } catch {
    return null;
  }
}

publicSiteRoutes.get('/s/:shortCode', async (c) => {
  const shortCode = c.req.param('shortCode');
  const site = await findSiteByShortCode(shortCode);
  if (!site) return c.text('短链不存在或已下线', 404);

  // For cloud-hosted deployments, count visit here and redirect directly to the live cloud URL.
  // For local-hosted deployments, /p/:slug/ counts the visit so a single click is never double-counted.
  if (site.activeProvider !== 'local' && /^https?:\/\//i.test(site.liveUrl)) {
    incrementSiteVisits(site.siteId);
    return c.redirect(site.liveUrl, 302);
  }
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
  const subPath = rawPath.startsWith(prefix) ? safeDecodeSubPath(rawPath.slice(prefix.length)) : 'index.html';
  if (subPath === null) return c.text('Bad Request: invalid URL encoding', 400);
  const versionDir = getVersionOutputDir(site.siteId, versionId);
  return await serveStaticFromVersionDir(c, versionDir, subPath, prefix);
});

publicSiteRoutes.get('/p/:slug/*', async (c) => {
  const slug = c.req.param('slug');
  const site = await findSiteBySlug(slug);
  if (!site) return c.text('站点不存在或尚未发布', 404);

  const prefix = `/p/${encodeURIComponent(slug)}/`;
  const rawPath = new URL(c.req.url).pathname;
  const subPath = rawPath.startsWith(prefix) ? safeDecodeSubPath(rawPath.slice(prefix.length)) : 'index.html';
  if (subPath === null) return c.text('Bad Request: invalid URL encoding', 400);
  if (!subPath || subPath === 'index.html' || isCleanPathSpaRoute(normalize(subPath.replace(/^\/+/, '')))) {
    incrementSiteVisits(site.siteId);
  }
  const versionDir = getVersionOutputDir(site.siteId, site.activeVersionId);
  return await serveStaticFromVersionDir(c, versionDir, subPath, prefix);
});
