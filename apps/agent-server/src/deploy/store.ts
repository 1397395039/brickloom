import { randomBytes } from 'node:crypto';
import { copyFile, mkdir, readFile, rm } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  DeployedSiteSchema,
  getSiteHomePage,
  normalizeSiteDocument,
  PageDocumentSchema,
  type DeployedSite,
  type DeploymentVersion,
  type PageDocument,
  type SiteDocument,
} from '@brick/spec';
import { withFileLock, writeJsonAtomic } from '../store/atomic-json.js';

const currentDir = dirname(fileURLToPath(import.meta.url));
export const DEPLOYMENTS_ROOT = resolve(currentDir, '../../data/deployments');
const SITES_INDEX_PATH = resolve(DEPLOYMENTS_ROOT, 'sites.json');

const SAFE_ID_RE = /^[a-zA-Z0-9_-]{2,64}$/;

// In-memory write-through cache for O(1) static site lookup on `/p/:slug/*` & `/s/:code`
let cachedSites: DeployedSite[] | null = null;

// In-memory buffered visit counters to avoid disk thrashing and torn writes under concurrent page views
const pendingVisitDeltas = new Map<string, number>();
let flushTimer: ReturnType<typeof setTimeout> | null = null;

export function isSafeDeployId(id: string): boolean {
  return SAFE_ID_RE.test(id);
}

export function generateSlug(title: string, requestedSlug?: string): string {
  const base = (requestedSlug || title || 'campaign')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 24);
  if (requestedSlug && base.length >= 3) {
    return base;
  }
  const suffix = randomBytes(2).toString('hex');
  return `${base || 'page'}-${suffix}`;
}

export function generateShortCode(): string {
  const alphabet = '23456789abcdefghjkmnpqrstuvwxyz';
  const bytes = randomBytes(6);
  let out = '';
  for (const b of bytes) {
    out += alphabet[b % alphabet.length];
  }
  return out;
}

export function getVersionOutputDir(siteId: string, versionId: string): string {
  if (!isSafeDeployId(siteId) || !isSafeDeployId(versionId)) {
    throw new Error('非法站点或版本标识符');
  }
  return resolve(DEPLOYMENTS_ROOT, siteId, 'versions', versionId);
}

export function getVersionSnapshotPath(siteId: string, versionId: string): string {
  if (!isSafeDeployId(siteId) || !isSafeDeployId(versionId)) {
    throw new Error('非法站点或版本标识符');
  }
  return resolve(DEPLOYMENTS_ROOT, siteId, 'snapshots', `${versionId}.schema.json`);
}

async function ensureDeploymentsRoot() {
  await mkdir(DEPLOYMENTS_ROOT, { recursive: true });
}

async function readSitesRaw(): Promise<DeployedSite[]> {
  if (cachedSites) {
    return cachedSites.map((s) => ({ ...s }));
  }
  let raw: string;
  try {
    raw = await readFile(SITES_INDEX_PATH, 'utf8');
  } catch (err: any) {
    if (err?.code === 'ENOENT') {
      cachedSites = [];
      return [];
    }
    throw err;
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch (parseErr) {
    await copyFile(SITES_INDEX_PATH, `${SITES_INDEX_PATH}.corrupt.${Date.now()}`).catch(() => {});
    throw parseErr;
  }

  if (!Array.isArray(parsed)) return [];
  const valid: DeployedSite[] = [];
  for (const item of parsed) {
    const res = DeployedSiteSchema.safeParse(item);
    if (res.success) valid.push(res.data);
  }
  cachedSites = valid;
  return valid.map((s) => ({ ...s }));
}

export async function listDeployedSites(): Promise<DeployedSite[]> {
  const sites = await readSitesRaw();
  if (pendingVisitDeltas.size === 0) return sites;
  return sites.map((s) => {
    const delta = pendingVisitDeltas.get(s.siteId) ?? 0;
    return delta > 0 ? { ...s, visits: (s.visits ?? 0) + delta } : s;
  });
}

async function writeSitesUnlocked(sites: DeployedSite[]) {
  await ensureDeploymentsRoot();
  await writeJsonAtomic(SITES_INDEX_PATH, sites);
  cachedSites = sites.map((s) => ({ ...s }));
}

export async function findSiteById(siteId: string): Promise<DeployedSite | null> {
  const sites = await listDeployedSites();
  return sites.find((s) => s.siteId === siteId) ?? null;
}

export async function findSiteBySlug(slug: string): Promise<DeployedSite | null> {
  const sites = await listDeployedSites();
  return sites.find((s) => s.slug === slug) ?? null;
}

export async function findSiteByShortCode(shortCode: string): Promise<DeployedSite | null> {
  const sites = await listDeployedSites();
  return sites.find((s) => s.shortCode === shortCode) ?? null;
}

export async function upsertSiteDeployment(params: {
  siteId: string;
  slug: string;
  shortCode: string;
  title: string;
  version: DeploymentVersion;
}): Promise<DeployedSite> {
  return await withFileLock(SITES_INDEX_PATH, async () => {
    const sites = await readSitesRaw();
    const now = new Date().toISOString();
    const idx = sites.findIndex((s) => s.siteId === params.siteId);

    let updated: DeployedSite;
    if (idx >= 0) {
      const existing = sites[idx]!;
      const pendingDelta = pendingVisitDeltas.get(existing.siteId) ?? 0;
      if (pendingDelta > 0) pendingVisitDeltas.delete(existing.siteId);
      updated = DeployedSiteSchema.parse({
        ...existing,
        title: params.title,
        visits: (existing.visits ?? 0) + pendingDelta,
        activeVersionId: params.version.versionId,
        activeProvider: params.version.provider,
        liveUrl: params.version.url,
        shortUrl: params.version.shortUrl,
        qrUrl: params.version.qrUrl,
        updatedAt: now,
        versions: [params.version, ...existing.versions.filter((v) => v.versionId !== params.version.versionId)],
      });
      sites[idx] = updated;
    } else {
      updated = DeployedSiteSchema.parse({
        siteId: params.siteId,
        slug: params.slug,
        shortCode: params.shortCode,
        title: params.title,
        activeVersionId: params.version.versionId,
        activeProvider: params.version.provider,
        liveUrl: params.version.url,
        shortUrl: params.version.shortUrl,
        qrUrl: params.version.qrUrl,
        visits: 0,
        createdAt: now,
        updatedAt: now,
        versions: [params.version],
      });
      sites.unshift(updated);
    }

    await writeSitesUnlocked(sites);
    return updated;
  });
}

export async function rollbackSiteVersion(
  siteId: string,
  versionId: string,
  overrides?: { liveUrl?: string; versionUrl?: string },
): Promise<DeployedSite> {
  return await withFileLock(SITES_INDEX_PATH, async () => {
    const sites = await readSitesRaw();
    const idx = sites.findIndex((s) => s.siteId === siteId);
    if (idx < 0) throw new Error(`未找到站点 ${siteId}`);
    const site = sites[idx]!;
    const targetVer = site.versions.find((v) => v.versionId === versionId);
    if (!targetVer) throw new Error(`未找到站点 ${siteId} 的发布版本 ${versionId}`);

    const updated = DeployedSiteSchema.parse({
      ...site,
      activeVersionId: targetVer.versionId,
      activeProvider: targetVer.provider,
      title: targetVer.pageTitle,
      liveUrl: overrides?.liveUrl ?? targetVer.url,
      shortUrl: targetVer.shortUrl,
      qrUrl: targetVer.qrUrl,
      updatedAt: new Date().toISOString(),
    });
    sites[idx] = updated;
    await writeSitesUnlocked(sites);
    return updated;
  });
}

export async function flushPendingVisits(): Promise<void> {
  if (flushTimer) {
    clearTimeout(flushTimer);
    flushTimer = null;
  }
  if (pendingVisitDeltas.size === 0) return;

  const snapshot = new Map(pendingVisitDeltas);
  pendingVisitDeltas.clear();

  await withFileLock(SITES_INDEX_PATH, async () => {
    const sites = await readSitesRaw();
    let dirty = false;
    for (let i = 0; i < sites.length; i++) {
      const s = sites[i]!;
      const delta = snapshot.get(s.siteId);
      if (delta && delta > 0) {
        sites[i] = { ...s, visits: (s.visits ?? 0) + delta };
        dirty = true;
      }
    }
    if (dirty) {
      await writeSitesUnlocked(sites);
    }
  });
}

export function incrementSiteVisits(siteId: string): void {
  pendingVisitDeltas.set(siteId, (pendingVisitDeltas.get(siteId) ?? 0) + 1);
  if (!flushTimer) {
    flushTimer = setTimeout(() => {
      flushTimer = null;
      void flushPendingVisits().catch(() => {});
    }, 5000);
    if (typeof flushTimer.unref === 'function') {
      flushTimer.unref();
    }
  }
}

export async function saveDeploymentVersionSchema(
  siteId: string,
  versionId: string,
  schema: PageDocument | SiteDocument,
): Promise<void> {
  const snapPath = getVersionSnapshotPath(siteId, versionId);
  await writeJsonAtomic(snapPath, schema);
}

function parseStoredVersionSchema(parsed: unknown): (PageDocument & { site?: SiteDocument }) | null {
  if (parsed && typeof parsed === 'object' && (parsed as any).version === '2.0') {
    const site = normalizeSiteDocument(parsed);
    return Object.assign(getSiteHomePage(site).document, { site });
  }
  return PageDocumentSchema.parse(parsed);
}

export async function readDeploymentVersionSchema(
  siteId: string,
  versionId: string,
): Promise<(PageDocument & { site?: SiteDocument }) | null> {
  try {
    const snapPath = getVersionSnapshotPath(siteId, versionId);
    const raw = await readFile(snapPath, 'utf8');
    return parseStoredVersionSchema(JSON.parse(raw));
  } catch {
    // Fallback for legacy releases that stored page.schema.json inside versions/<versionId>/
    try {
      const dir = getVersionOutputDir(siteId, versionId);
      const raw = await readFile(resolve(dir, 'page.schema.json'), 'utf8');
      return parseStoredVersionSchema(JSON.parse(raw));
    } catch {
      return null;
    }
  }
}

export async function deleteDeployedSite(siteId: string): Promise<DeployedSite[]> {
  if (!isSafeDeployId(siteId)) throw new Error('非法 siteId');
  pendingVisitDeltas.delete(siteId);
  return await withFileLock(SITES_INDEX_PATH, async () => {
    const sites = await readSitesRaw();
    const next = sites.filter((s) => s.siteId !== siteId);
    await writeSitesUnlocked(next);
    await rm(resolve(DEPLOYMENTS_ROOT, siteId), { recursive: true, force: true }).catch(() => {});
    return next;
  });
}
