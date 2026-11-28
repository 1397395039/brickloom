import { BRICK_CATALOG, type SearchBricksParams } from '@brick/bricks/catalog';
import {
  brickToJsonSchema,
  CustomBrickSpecSchema,
  customBrickToCatalogEntry,
  type BrickCatalogEntry,
  type CustomBrickSpec,
} from '@brick/spec';

export const DEFAULT_BRICK_SERVER_URL = 'http://127.0.0.1:8787';

export function getBrickServerBaseUrl(serverUrl?: string): string {
  return (serverUrl || process.env.BRICK_SERVER_URL || DEFAULT_BRICK_SERVER_URL).replace(/\/+$/, '');
}

export function getBrickServerHeaders(
  extra?: Record<string, string>,
  targetBaseUrl?: string,
): Record<string, string> {
  const headers: Record<string, string> = { ...extra };
  const token = process.env.BRICK_ADMIN_TOKEN?.trim();
  if (token) {
    const trustedBase = (process.env.BRICK_SERVER_URL || DEFAULT_BRICK_SERVER_URL).replace(/\/+$/, '');
    const effective = (targetBaseUrl || trustedBase).replace(/\/+$/, '');
    let isTrusted = effective === trustedBase;
    if (!isTrusted) {
      try {
        const parsed = new URL(effective);
        isTrusted =
          parsed.hostname === '127.0.0.1' ||
          parsed.hostname === 'localhost' ||
          parsed.hostname.endsWith('.test');
      } catch {
        isTrusted = false;
      }
    }
    if (isTrusted) {
      headers.Authorization = `Bearer ${token}`;
    }
  }
  return headers;
}

export interface LiveCustomBricksResult {
  items: CustomBrickSpec[];
  reachable: boolean;
  serverUrl: string;
  error?: string;
}

/**
 * Fetches published custom bricks from a running Brick Agent Server with a short timeout,
 * degrading gracefully to an empty list when the server is offline.
 */
export async function fetchCustomBricksFromServer(
  serverUrl?: string,
  timeoutMs = 2500,
): Promise<LiveCustomBricksResult> {
  const baseUrl = getBrickServerBaseUrl(serverUrl);
  try {
    const res = await fetch(`${baseUrl}/api/custom-bricks`, {
      method: 'GET',
      headers: getBrickServerHeaders(undefined, baseUrl),
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!res.ok) {
      return {
        items: [],
        reachable: false,
        serverUrl: baseUrl,
        error: `Brick Server returned HTTP ${res.status}`,
      };
    }
    const payload = (await res.json().catch(() => null)) as { items?: unknown[] } | null;
    const rawItems = Array.isArray(payload?.items) ? payload.items : [];
    const items: CustomBrickSpec[] = [];
    for (const raw of rawItems) {
      const parsed = CustomBrickSpecSchema.safeParse(raw);
      if (parsed.success) {
        items.push(parsed.data);
      }
    }
    return { items, reachable: true, serverUrl: baseUrl };
  } catch (err: any) {
    return {
      items: [],
      reachable: false,
      serverUrl: baseUrl,
      error: err?.message || 'Unable to reach Brick Server',
    };
  }
}

export interface LiveCatalogSnapshot {
  entries: BrickCatalogEntry[];
  byName: Map<string, BrickCatalogEntry>;
  customByName: Map<string, CustomBrickSpec>;
  customCount: number;
  serverReachable: boolean;
}

/**
 * Merges the static built-in `BRICK_CATALOG` with live published custom bricks from the
 * running Brick Agent Server. Built-in names are never shadowed by custom entries.
 */
export async function resolveLiveCatalog(serverUrl?: string): Promise<LiveCatalogSnapshot> {
  const entries: BrickCatalogEntry[] = [...BRICK_CATALOG];
  const byName = new Map<string, BrickCatalogEntry>(entries.map((e) => [e.meta.name, e]));
  const customByName = new Map<string, CustomBrickSpec>();

  const live = await fetchCustomBricksFromServer(serverUrl);
  for (const spec of live.items) {
    if (byName.has(spec.name)) continue;
    const entry = customBrickToCatalogEntry(spec);
    entries.push(entry);
    byName.set(spec.name, entry);
    customByName.set(spec.name, spec);
  }

  return {
    entries,
    byName,
    customByName,
    customCount: customByName.size,
    serverReachable: live.reachable,
  };
}

export async function searchLiveBricks(
  params: SearchBricksParams = {},
  serverUrl?: string,
) {
  const catalog = await resolveLiveCatalog(serverUrl);
  const q = (params.query ?? '').trim().toLowerCase();
  const tokens = q ? q.split(/[\s,，、]+/).filter(Boolean) : [];

  return catalog.entries
    .filter((entry) => {
      if (!params.includeLayout && entry.meta.category === 'layout') return false;
      if (params.category && entry.meta.category !== params.category) return false;
      if (params.viewport && !entry.meta.supportedViewports.includes(params.viewport)) return false;

      if (tokens.length === 0) return true;
      const haystack = [
        entry.meta.name,
        entry.meta.label,
        entry.meta.category,
        entry.meta.description,
        ...entry.meta.tags,
      ]
        .join(' ')
        .toLowerCase();

      return tokens.some((token) => haystack.includes(token));
    })
    .map((entry) => {
      const custom = catalog.customByName.get(entry.meta.name);
      return {
        name: entry.meta.name,
        label: entry.meta.label,
        category: entry.meta.category,
        description: entry.meta.description,
        tags: entry.meta.tags,
        supportedViewports: entry.meta.supportedViewports,
        maxPerPage: entry.meta.maxPerPage,
        mustBeLast: entry.meta.mustBeLast,
        isConversionBlock: entry.meta.isConversionBlock,
        isCustom: Boolean(custom),
        ...(custom
          ? {
              customKind: custom.kind,
              activeVersion: custom.codeMeta?.activeVersion,
            }
          : {}),
      };
    });
}

export async function getLiveBrickSchemas(names: string[], serverUrl?: string) {
  const catalog = await resolveLiveCatalog(serverUrl);
  return names
    .map((name) => catalog.byName.get(name))
    .filter((e): e is BrickCatalogEntry => Boolean(e))
    .map((entry) => {
      const custom = catalog.customByName.get(entry.meta.name);
      return {
        name: entry.meta.name,
        label: entry.meta.label,
        description: entry.meta.description,
        jsonSchema:
          custom?.kind === 'code' && custom.codeMeta?.propsJsonSchema
            ? custom.codeMeta.propsJsonSchema
            : custom?.kind === 'external' && custom.externalMeta?.propsJsonSchema
              ? custom.externalMeta.propsJsonSchema
              : brickToJsonSchema(entry),
        defaultProps: entry.defaultProps,
        isCustom: Boolean(custom),
        ...(custom?.codeMeta?.activeVersion
          ? { activeVersion: custom.codeMeta.activeVersion }
          : {}),
      };
    });
}
