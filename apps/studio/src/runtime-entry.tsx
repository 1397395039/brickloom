import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { Render } from '@puckeditor/core';
import { buildPuckConfig, scrollDocumentToBrickBlock } from '@brick/bricks';
import {
  getSiteHomePage,
  migratePageToSiteDocument,
  normalizeSiteDocument,
  pageDocumentToPuckData,
  PageDocumentSchema,
  resolveSitePageBySlug,
  toSitePageSummaries,
  type BrickLinkTarget,
  type CustomBrickSpec,
  type PageDocument,
  type SiteDocument,
} from '@brick/spec';
import './runtime.css';

interface BrickRuntimeBootPayload {
  doc?: PageDocument;
  site?: SiteDocument;
  customBricks?: CustomBrickSpec[];
  sandboxRuntimeBase?: string;
}

interface NormalizedRuntimePayload {
  site: SiteDocument;
  customBricks: CustomBrickSpec[];
  sandboxRuntimeBase: string;
}

declare global {
  interface Window {
    __BRICK_ASSET_BASE__?: string;
    __BRICK_BOOT__?: BrickRuntimeBootPayload;
  }
}

function detectCleanBasePath(): string {
  if (typeof window === 'undefined') return '/';
  const assetBase = window.__BRICK_ASSET_BASE__;
  if (assetBase && assetBase.startsWith('/')) {
    return assetBase.endsWith('/') ? assetBase : `${assetBase}/`;
  }
  const baseElHref = document.querySelector('base')?.getAttribute('href') || '';
  if (baseElHref.startsWith('/')) {
    return baseElHref.endsWith('/') ? baseElHref : `${baseElHref}/`;
  }
  const pathname = window.location.pathname || '/';
  const verMatch = /^(\/p\/[^/]+\/v\/[^/]+)(?:\/|$)/.exec(pathname);
  if (verMatch?.[1]) return `${verMatch[1]}/`;
  const slugMatch = /^(\/p\/[^/]+)(?:\/|$)/.exec(pathname);
  if (slugMatch?.[1]) return `${slugMatch[1]}/`;
  return '/';
}

function shouldUseCleanRouting(site: SiteDocument): boolean {
  if (typeof window === 'undefined') return false;
  if (site.routingMode !== 'clean') return false;
  return window.location.protocol === 'http:' || window.location.protocol === 'https:';
}

function extractRouteSlugFromLocation(site: SiteDocument, locationKey: string): string {
  const [pathnamePart, searchAndHash = ''] = locationKey.split('||');
  const [searchPart = '', hashPart = ''] = searchAndHash.split('##');

  // If an explicit hash route is present (e.g. legacy link `#/pricing`), honor it
  if (hashPart && hashPart.startsWith('#/')) {
    return hashPart.replace(/^#/, '').split('?')[0] || '/';
  }
  if (shouldUseCleanRouting(site)) {
    const base = detectCleanBasePath();
    const rawPath = pathnamePart || '/';
    let rel = rawPath.startsWith(base) ? rawPath.slice(base.length) : rawPath.replace(/^\/+/, '');
    rel = rel.replace(/^index\.html$/i, '').replace(/\/+$/, '');
    return rel ? `/${rel}` : '/';
  }
  void searchPart;
  return hashPart.replace(/^#/, '').split('?')[0] || '/';
}

function extractBlockIdFromLocation(locationKey: string): string | null {
  const [, searchAndHash = ''] = locationKey.split('||');
  const [searchPart = '', hashPart = ''] = searchAndHash.split('##');
  if (searchPart) {
    const fromSearch = new URLSearchParams(searchPart.replace(/^\?/, '')).get('block')?.trim();
    if (fromSearch) return fromSearch;
  }
  const queryIdx = hashPart.indexOf('?');
  if (queryIdx >= 0) {
    const fromHash = new URLSearchParams(hashPart.slice(queryIdx + 1)).get('block')?.trim();
    if (fromHash) return fromHash;
  }
  return null;
}

function readCurrentLocationKey(): string {
  if (typeof window === 'undefined') return '/||##';
  return `${window.location.pathname}||${window.location.search}##${window.location.hash}`;
}

function normalizeBootPayload(raw?: BrickRuntimeBootPayload | null): NormalizedRuntimePayload | null {
  if (!raw) return null;
  if (raw.site) {
    return {
      site: normalizeSiteDocument(raw.site),
      customBricks: raw.customBricks ?? [],
      sandboxRuntimeBase: raw.sandboxRuntimeBase || './assets/sandbox',
    };
  }
  if (raw.doc) {
    return {
      site: migratePageToSiteDocument(PageDocumentSchema.parse(raw.doc)),
      customBricks: raw.customBricks ?? [],
      sandboxRuntimeBase: raw.sandboxRuntimeBase || './assets/sandbox',
    };
  }
  return null;
}

const StandaloneCampaignRuntime: React.FC = () => {
  const [payload, setPayload] = useState<NormalizedRuntimePayload | null>(() => {
    if (typeof window !== 'undefined') {
      try {
        return normalizeBootPayload(window.__BRICK_BOOT__);
      } catch {
        return null;
      }
    }
    return null;
  });
  const [loadError, setLoadError] = useState('');
  const [locationKey, setLocationKey] = useState<string>(() => readCurrentLocationKey());

  useEffect(() => {
    if (payload) return;
    let active = true;
    fetch('./site.schema.json')
      .then((r) => (r.ok ? r.json() : fetch('./page.schema.json').then((p) => {
        if (!p.ok) throw new Error(`加载页面配置失败 (${p.status})`);
        return p.json();
      })))
      .then((raw) => {
        if (!active) return;
        const site = normalizeSiteDocument(raw);
        setPayload({ site, customBricks: [], sandboxRuntimeBase: './assets/sandbox' });
      })
      .catch((err: any) => {
        if (active) setLoadError(err?.message || '页面数据加载失败');
      });
    return () => {
      active = false;
    };
  }, [payload]);

  useEffect(() => {
    const syncLocation = () => {
      const nextKey = readCurrentLocationKey();
      const targetBlock = extractBlockIdFromLocation(nextKey);
      setLocationKey(nextKey);
      if (!targetBlock) {
        window.scrollTo({ top: 0, behavior: 'auto' });
      }
    };
    window.addEventListener('hashchange', syncLocation);
    window.addEventListener('popstate', syncLocation);
    return () => {
      window.removeEventListener('hashchange', syncLocation);
      window.removeEventListener('popstate', syncLocation);
    };
  }, []);

  const activePage = useMemo(() => {
    if (!payload) return null;
    const slug = extractRouteSlugFromLocation(payload.site, locationKey);
    const matched = !slug || slug === '/' ? getSiteHomePage(payload.site) : resolveSitePageBySlug(payload.site, slug);
    return matched ?? getSiteHomePage(payload.site);
  }, [locationKey, payload]);

  useEffect(() => {
    if (!activePage) return undefined;
    const targetBlock = extractBlockIdFromLocation(locationKey);
    if (!targetBlock) return undefined;
    let timerId = 0;
    const raf = window.requestAnimationFrame(() => {
      timerId = window.setTimeout(() => {
        if (!scrollDocumentToBrickBlock(document, targetBlock)) {
          window.scrollTo({ top: 0, behavior: 'smooth' });
        }
      }, 60);
    });
    return () => {
      window.cancelAnimationFrame(raf);
      if (timerId) window.clearTimeout(timerId);
    };
  }, [activePage, locationKey]);

  useEffect(() => {
    if (!activePage || !payload) return;
    document.title = activePage.title || payload.site.name;
  }, [activePage, payload]);

  const sitePages = useMemo(
    () => (payload ? toSitePageSummaries(payload.site) : []),
    [payload],
  );

  const navigateToDestination = useCallback(
    (dest: SiteDocument['pages'][number], targetBlockId?: string) => {
      if (!payload) return;
      if (shouldUseCleanRouting(payload.site)) {
        const base = detectCleanBasePath();
        const sub = dest.slug === '/' ? '' : dest.slug.replace(/^\/+/, '');
        const cleanUrl = `${base}${sub}${targetBlockId ? `?block=${encodeURIComponent(targetBlockId)}` : ''}`;
        const currentUrl = `${window.location.pathname}${window.location.search}`;
        if (currentUrl !== cleanUrl) {
          window.history.pushState(null, '', cleanUrl);
          setLocationKey(readCurrentLocationKey());
          if (!targetBlockId) {
            window.scrollTo({ top: 0, behavior: 'auto' });
          }
        } else if (targetBlockId) {
          if (!scrollDocumentToBrickBlock(document, targetBlockId)) {
            window.scrollTo({ top: 0, behavior: 'smooth' });
          }
        } else {
          window.scrollTo({ top: 0, behavior: 'smooth' });
        }
        return;
      }

      const baseHash = dest.slug === '/' ? '#/' : `#${dest.slug}`;
      const nextHash = targetBlockId
        ? `${baseHash}?block=${encodeURIComponent(targetBlockId)}`
        : baseHash;
      if (window.location.hash !== nextHash) {
        window.location.hash = nextHash;
      } else {
        setLocationKey(readCurrentLocationKey());
        if (targetBlockId) {
          if (!scrollDocumentToBrickBlock(document, targetBlockId)) {
            window.scrollTo({ top: 0, behavior: 'smooth' });
          }
        } else {
          window.scrollTo({ top: 0, behavior: 'smooth' });
        }
      }
    },
    [payload],
  );

  const handleNavigate = useCallback(
    (target: BrickLinkTarget) => {
      if (!payload) return;
      if (target.kind === 'back') {
        window.history.back();
        return;
      }
      if (target.kind === 'page') {
        const dest = payload.site.pages.find((p) => p.id === target.pageId);
        if (!dest) return;
        navigateToDestination(dest, target.targetBlockId);
        return;
      }
      if (target.kind === 'path') {
        const dest = resolveSitePageBySlug(payload.site, target.path);
        if (!dest) return;
        navigateToDestination(dest);
      }
    },
    [navigateToDestination, payload],
  );

  const config = useMemo(() => {
    if (!payload || !activePage) return null;
    return buildPuckConfig(activePage.document.theme, payload.customBricks, {
      dataSource: activePage.document.dataSource,
      editMode: false,
      sandboxRuntimeBase: payload.sandboxRuntimeBase,
      uploadedAssets: activePage.document.assets,
      sitePages,
      activePageId: activePage.id,
      onNavigate: handleNavigate,
    });
  }, [activePage, handleNavigate, payload, sitePages]);

  const puckData = useMemo(
    () => (activePage ? pageDocumentToPuckData(activePage.document) : null),
    [activePage],
  );

  if (loadError) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-neutral-50 p-6 text-sm text-red-700">
        {loadError}
      </div>
    );
  }

  if (!payload || !activePage || !config || !puckData) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-white text-sm text-neutral-500">
        正在加载活动页面…
      </div>
    );
  }

  return (
    <div className="min-h-screen w-full overflow-x-hidden">
      <Render config={config as any} data={puckData as any} />
    </div>
  );
};

createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <StandaloneCampaignRuntime />
  </React.StrictMode>,
);
