import type { PageDocument } from '@brick/spec';

const DB_NAME = 'brickloom_studio_assets_v1';
const STORE_NAME = 'blobs';

function isIndexedDbAvailable(): boolean {
  return typeof window !== 'undefined' && typeof window.indexedDB !== 'undefined';
}

function openAssetDb(): Promise<IDBDatabase | null> {
  if (!isIndexedDbAvailable()) return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const req = window.indexedDB.open(DB_NAME, 1);
      req.addEventListener('upgradeneeded', () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME);
        }
      });
      req.addEventListener('success', () => resolve(req.result));
      req.addEventListener('error', () => resolve(null));
    } catch {
      resolve(null);
    }
  });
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
 * Offloads large inline `data:image/*` blobs from `doc.assets` into IndexedDB so `localStorage`
 * never hits the ~5MB QuotaExceededError ceiling while keeping fast synchronous editing in memory.
 */
export async function offloadDocumentBlobsToIndexedDb(doc: PageDocument): Promise<PageDocument> {
  if (!isIndexedDbAvailable()) return doc;
  let changed = false;
  const nextAssets = await Promise.all(
    doc.assets.map(async (asset) => {
      if (asset.dataUrl.startsWith('data:image/') && asset.dataUrl.length > 16_384) {
        const ok = await putAssetBlobDataUrl(asset.id, asset.dataUrl);
        if (ok) {
          changed = true;
          return { ...asset, dataUrl: `${IDB_REF_PREFIX}${asset.id}` };
        }
      }
      return asset;
    }),
  );
  if (!changed) return doc;
  return { ...doc, assets: nextAssets };
}

/**
 * Hydrates any `idb-asset://<id>` references back to usable `data:image/*` URLs on Studio startup.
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
