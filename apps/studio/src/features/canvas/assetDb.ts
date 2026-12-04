import type { PageDocument, SiteDocument } from '@brick/spec';

const DB_NAME = 'brickloom_studio_assets_v1';
const STORE_NAME = 'blobs';

function isIndexedDbAvailable(): boolean {
  return typeof window !== 'undefined' && typeof window.indexedDB !== 'undefined';
}

let cachedDbPromise: Promise<IDBDatabase | null> | null = null;

function openAssetDb(): Promise<IDBDatabase | null> {
  if (!isIndexedDbAvailable()) return Promise.resolve(null);
  if (cachedDbPromise) return cachedDbPromise;

  cachedDbPromise = new Promise((resolve) => {
    try {
      const req = window.indexedDB.open(DB_NAME, 1);
      req.addEventListener('upgradeneeded', () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME);
        }
      });
      req.addEventListener('success', () => {
        const db = req.result;
        db.addEventListener('close', () => {
          cachedDbPromise = null;
        });
        resolve(db);
      });
      req.addEventListener('error', () => {
        cachedDbPromise = null;
        resolve(null);
      });
    } catch {
      cachedDbPromise = null;
      resolve(null);
    }
  });
  return cachedDbPromise;
}

export async function putAssetBlobDataUrl(assetId: string, dataUrl: string): Promise<boolean> {
  const db = await openAssetDb();
  if (!db) return false;
  return await new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put(dataUrl, assetId);
      tx.addEventListener('complete', () => resolve(true));
      tx.addEventListener('error', () => resolve(false));
    } catch {
      resolve(false);
    }
  });
}

export async function getAssetBlobDataUrl(assetId: string): Promise<string | null> {
  const db = await openAssetDb();
  if (!db) return null;
  return await new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).get(assetId);
      req.addEventListener('success', () => resolve(typeof req.result === 'string' ? req.result : null));
      req.addEventListener('error', () => resolve(null));
    } catch {
      resolve(null);
    }
  });
}

const IDB_REF_PREFIX = 'idb-asset://';

/**
 * Offloads large inline `data:image/*` blobs from `doc.assets` AND deduplicates any inline Base64
 * copies inside `blocks`/`zones`/`theme.logoUrl` into lightweight `asset://<id>` pointers so `localStorage`
 * never hits the ~5MB QuotaExceededError ceiling.
 */
export async function offloadDocumentBlobsToIndexedDb(doc: PageDocument): Promise<PageDocument> {
  if (!isIndexedDbAvailable()) return doc;
  let changed = false;
  const dataUrlToAssetRef = new Map<string, string>();

  const nextAssets = await Promise.all(
    doc.assets.map(async (asset) => {
      if (asset.dataUrl.startsWith('data:image/') && asset.dataUrl.length > 8_192) {
        dataUrlToAssetRef.set(asset.dataUrl, `asset://${asset.id}`);
        const ok = await putAssetBlobDataUrl(asset.id, asset.dataUrl);
        if (ok) {
          changed = true;
          return { ...asset, dataUrl: `${IDB_REF_PREFIX}${asset.id}` };
        }
      }
      return asset;
    }),
  );

  if (!changed && dataUrlToAssetRef.size === 0) return doc;

  const replaceInlineBlobs = (val: unknown): unknown => {
    if (typeof val === 'string') {
      const ref = dataUrlToAssetRef.get(val);
      if (ref) {
        changed = true;
        return ref;
      }
      return val;
    }
    if (Array.isArray(val)) return val.map(replaceInlineBlobs);
    if (val && typeof val === 'object') {
      const out: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(val as Record<string, unknown>)) {
        out[k] = replaceInlineBlobs(v);
      }
      return out;
    }
    return val;
  };

  const slimBlocks = replaceInlineBlobs(doc.blocks) as PageDocument['blocks'];
  const slimZones = doc.zones ? (replaceInlineBlobs(doc.zones) as PageDocument['zones']) : doc.zones;
  const slimLogo =
    doc.theme.logoUrl && dataUrlToAssetRef.has(doc.theme.logoUrl)
      ? dataUrlToAssetRef.get(doc.theme.logoUrl)!
      : doc.theme.logoUrl;

  if (!changed) return doc;
  return {
    ...doc,
    theme: slimLogo !== doc.theme.logoUrl ? { ...doc.theme, logoUrl: slimLogo } : doc.theme,
    assets: nextAssets,
    blocks: slimBlocks,
    zones: slimZones,
  };
}

/**
 * Hydrates any `idb-asset://<id>` references back to usable `data:image/*` URLs on Studio startup or project switch.
 */
export async function hydrateDocumentBlobsFromIndexedDb(doc: PageDocument): Promise<PageDocument> {
  if (!isIndexedDbAvailable()) return doc;
  let changed = false;
  const resolvedMap = new Map<string, string>();
  const nextAssets = await Promise.all(
    doc.assets.map(async (asset) => {
      if (asset.dataUrl.startsWith(IDB_REF_PREFIX)) {
        const id = asset.dataUrl.slice(IDB_REF_PREFIX.length);
        const raw = await getAssetBlobDataUrl(id);
        if (raw) {
          changed = true;
          resolvedMap.set(asset.dataUrl, raw);
          return { ...asset, dataUrl: raw };
        }
      }
      return asset;
    }),
  );
  if (!changed) return doc;

  const replaceRefs = (val: unknown): unknown => {
    if (typeof val === 'string') {
      return resolvedMap.get(val) ?? val;
    }
    if (Array.isArray(val)) return val.map(replaceRefs);
    if (val && typeof val === 'object') {
      const out: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(val as Record<string, unknown>)) {
        out[k] = replaceRefs(v);
      }
      return out;
    }
    return val;
  };

  return {
    ...(replaceRefs(doc) as PageDocument),
    assets: nextAssets,
  };
}

/**
 * Offloads large inline `data:image/*` blobs across `site.sharedAssets` AND every page inside a
 * multi-page `SiteDocument`, preventing localStorage/JSON bloat and duplicate Base64 storage.
 */
export async function offloadSiteBlobsToIndexedDb(site: SiteDocument): Promise<SiteDocument> {
  if (!isIndexedDbAvailable()) return site;
  let changed = false;
  const dataUrlToAssetRef = new Map<string, string>();

  const nextSharedAssets = await Promise.all(
    (site.sharedAssets ?? []).map(async (asset) => {
      if (asset.dataUrl.startsWith('data:image/') && asset.dataUrl.length > 8_192) {
        dataUrlToAssetRef.set(asset.dataUrl, `asset://${asset.id}`);
        const ok = await putAssetBlobDataUrl(asset.id, asset.dataUrl);
        if (ok) {
          changed = true;
          return { ...asset, dataUrl: `${IDB_REF_PREFIX}${asset.id}` };
        }
      }
      return asset;
    }),
  );

  const nextPages = await Promise.all(
    site.pages.map(async (page) => {
      const compactDoc = await offloadDocumentBlobsToIndexedDb(page.document);
      if (compactDoc !== page.document) {
        changed = true;
        return { ...page, document: compactDoc };
      }
      return page;
    }),
  );

  const slimSharedLogo =
    site.sharedTheme.logoUrl && dataUrlToAssetRef.has(site.sharedTheme.logoUrl)
      ? dataUrlToAssetRef.get(site.sharedTheme.logoUrl)!
      : site.sharedTheme.logoUrl;
  if (slimSharedLogo !== site.sharedTheme.logoUrl) {
    changed = true;
  }

  if (!changed) return site;
  return {
    ...site,
    sharedTheme:
      slimSharedLogo !== site.sharedTheme.logoUrl
        ? { ...site.sharedTheme, logoUrl: slimSharedLogo }
        : site.sharedTheme,
    sharedAssets: nextSharedAssets,
    pages: nextPages,
  };
}

/**
 * Hydrates all `idb-asset://<id>` references across `site.sharedAssets`, `sharedTheme.logoUrl`,
 * and every page in a multi-page `SiteDocument`.
 */
export async function hydrateSiteBlobsFromIndexedDb(site: SiteDocument): Promise<SiteDocument> {
  if (!isIndexedDbAvailable()) return site;
  let changed = false;
  const sharedResolved = new Map<string, string>();

  const nextSharedAssets = await Promise.all(
    (site.sharedAssets ?? []).map(async (asset) => {
      if (asset.dataUrl.startsWith(IDB_REF_PREFIX)) {
        const id = asset.dataUrl.slice(IDB_REF_PREFIX.length);
        const raw = await getAssetBlobDataUrl(id);
        if (raw) {
          changed = true;
          sharedResolved.set(asset.dataUrl, raw);
          return { ...asset, dataUrl: raw };
        }
      }
      return asset;
    }),
  );

  const nextPages = await Promise.all(
    site.pages.map(async (page) => {
      const hydrated = await hydrateDocumentBlobsFromIndexedDb(page.document);
      if (hydrated !== page.document) {
        changed = true;
        return { ...page, document: hydrated };
      }
      return page;
    }),
  );

  const hydratedSharedLogo =
    site.sharedTheme.logoUrl && sharedResolved.has(site.sharedTheme.logoUrl)
      ? sharedResolved.get(site.sharedTheme.logoUrl)!
      : site.sharedTheme.logoUrl;
  if (hydratedSharedLogo !== site.sharedTheme.logoUrl) {
    changed = true;
  }

  if (!changed) return site;
  return {
    ...site,
    sharedTheme:
      hydratedSharedLogo !== site.sharedTheme.logoUrl
        ? { ...site.sharedTheme, logoUrl: hydratedSharedLogo }
        : site.sharedTheme,
    sharedAssets: nextSharedAssets,
    pages: nextPages,
  };
}
