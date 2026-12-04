import { normalizeSiteDocument, migratePageToSiteDocument } from '@brick/spec';
import { sanitizeCanvasLayout, type StudioProjectRecord } from './projectStore.js';

const PROJECTS_DB_NAME = 'brickloom_studio_projects_db_v1';
const PROJECTS_DB_VERSION = 1;
const STORE_PROJECTS = 'projects';
const STORE_META = 'meta';

let cachedDbPromise: Promise<IDBDatabase | null> | null = null;

export function isProjectIndexedDbAvailable(): boolean {
  return typeof window !== 'undefined' && typeof window.indexedDB !== 'undefined';
}

function openProjectDb(): Promise<IDBDatabase | null> {
  if (!isProjectIndexedDbAvailable()) return Promise.resolve(null);
  if (cachedDbPromise) return cachedDbPromise;

  cachedDbPromise = new Promise((resolve) => {
    try {
      const req = window.indexedDB.open(PROJECTS_DB_NAME, PROJECTS_DB_VERSION);
      req.addEventListener('upgradeneeded', () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_PROJECTS)) {
          db.createObjectStore(STORE_PROJECTS, { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains(STORE_META)) {
          db.createObjectStore(STORE_META);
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

function normalizeStoredProject(raw: any): StudioProjectRecord | null {
  if (!raw || typeof raw !== 'object' || typeof raw.id !== 'string' || !raw.document) {
    return null;
  }
  const layout = sanitizeCanvasLayout(raw.canvasLayout);
  let site = raw.site;
  if (site) {
    try {
      site = normalizeSiteDocument(site);
    } catch {
      site = migratePageToSiteDocument(raw.document, { name: raw.name });
    }
  }
  return {
    ...raw,
    ...(site ? { site } : {}),
    ...(layout ? { canvasLayout: layout } : {}),
  } as StudioProjectRecord;
}

/**
 * Loads the complete multi-project workspace library and active project pointer from IndexedDB.
 * Returns `null` if IndexedDB is unavailable or not yet initialized.
 */
export async function loadProjectsFromIndexedDb(): Promise<{
  projects: StudioProjectRecord[];
  activeId: string;
} | null> {
  const db = await openProjectDb();
  if (!db) return null;

  return await new Promise((resolve) => {
    try {
      const tx = db.transaction([STORE_PROJECTS, STORE_META], 'readonly');
      const projReq = tx.objectStore(STORE_PROJECTS).getAll();
      const activeReq = tx.objectStore(STORE_META).get('activeProjectId');
      const orderReq = tx.objectStore(STORE_META).get('projectOrder');

      tx.addEventListener('complete', () => {
        const rawList = Array.isArray(projReq.result) ? projReq.result : [];
        if (rawList.length === 0) {
          resolve(null);
          return;
        }
        const byId = new Map<string, StudioProjectRecord>();
        for (const item of rawList) {
          const norm = normalizeStoredProject(item);
          if (norm) byId.set(norm.id, norm);
        }
        if (byId.size === 0) {
          resolve(null);
          return;
        }
        const order = Array.isArray(orderReq.result) ? (orderReq.result as string[]) : [];
        const ordered: StudioProjectRecord[] = [];
        for (const id of order) {
          const found = byId.get(id);
          if (found) {
            ordered.push(found);
            byId.delete(id);
          }
        }
        for (const rest of byId.values()) {
          ordered.push(rest);
        }
        const savedActive = typeof activeReq.result === 'string' ? activeReq.result : '';
        const activeId = ordered.some((p) => p.id === savedActive) ? savedActive : ordered[0]!.id;
        resolve({ projects: ordered, activeId });
      });
      tx.addEventListener('error', () => resolve(null));
    } catch {
      resolve(null);
    }
  });
}

/**
 * Atomically writes the full project library and active project pointer into IndexedDB,
 * removing the ~5MB localStorage ceiling for multi-page / image-heavy projects.
 */
export async function saveProjectsToIndexedDb(
  projects: readonly StudioProjectRecord[],
  activeId: string,
): Promise<{ ok: boolean; message?: string }> {
  const db = await openProjectDb();
  if (!db) {
    return { ok: false, message: 'IndexedDB 不可用' };
  }

  return await new Promise((resolve) => {
    try {
      const tx = db.transaction([STORE_PROJECTS, STORE_META], 'readwrite');
      const projStore = tx.objectStore(STORE_PROJECTS);
      const metaStore = tx.objectStore(STORE_META);

      projStore.clear();
      for (const proj of projects) {
        projStore.put(proj);
      }
      metaStore.put(activeId, 'activeProjectId');
      metaStore.put(
        projects.map((p) => p.id),
        'projectOrder',
      );
      metaStore.put(new Date().toISOString(), 'updatedAt');

      tx.addEventListener('complete', () => resolve({ ok: true }));
      tx.addEventListener('error', () =>
        resolve({ ok: false, message: tx.error?.message || 'IndexedDB 写入失败' }),
      );
    } catch (err: any) {
      resolve({ ok: false, message: err?.message || 'IndexedDB 写入异常' });
    }
  });
}
