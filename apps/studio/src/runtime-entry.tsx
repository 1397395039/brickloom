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

function resolvePageIdFromHash(site: SiteDocument, rawHash: string): string {
  const cleaned = rawHash.replace(/^#/, '').split('?')[0] ?? '';
  if (!cleaned || cleaned === '/') {
    return getSiteHomePage(site).id;
  }
  const matched = resolveSitePageBySlug(site, cleaned);
  return (matched ?? getSiteHomePage(site)).id;
}

function resolveBlockIdFromHash(rawHash: string): string | null {
  const queryIdx = rawHash.indexOf('?');
  if (queryIdx < 0) return null;
  const params = new URLSearchParams(rawHash.slice(queryIdx + 1));
  return params.get('block')?.trim() || null;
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
  const [hashSnapshot, setHashSnapshot] = useState<string>(() =>
    typeof window !== 'undefined' ? window.location.hash : '',
  );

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
    const onHashChange = () => {
      const nextHash = window.location.hash;
      const targetBlock = resolveBlockIdFromHash(nextHash);
      setHashSnapshot(nextHash);
      if (!targetBlock) {
        window.scrollTo({ top: 0, behavior: 'auto' });
      }
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  const activePage = useMemo(() => {
    if (!payload) return null;
    const pageId = resolvePageIdFromHash(payload.site, hashSnapshot);
    return payload.site.pages.find((p) => p.id === pageId) ?? getSiteHomePage(payload.site);
  }, [hashSnapshot, payload]);

  useEffect(() => {
    if (!activePage) return undefined;
    const targetBlock = resolveBlockIdFromHash(hashSnapshot);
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
  }, [activePage, hashSnapshot]);

  useEffect(() => {
    if (!activePage || !payload) return;
    document.title = activePage.title || payload.site.name;
  }, [activePage, payload]);

  const sitePages = useMemo(
    () => (payload ? toSitePageSummaries(payload.site) : []),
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
        const baseHash = dest.slug === '/' ? '#/' : `#${dest.slug}`;
        const nextHash = target.targetBlockId
          ? `${baseHash}?block=${encodeURIComponent(target.targetBlockId)}`
          : baseHash;
        if (window.location.hash !== nextHash) {
          window.location.hash = nextHash;
        } else {
          setHashSnapshot(nextHash);
          if (target.targetBlockId) {
            if (!scrollDocumentToBrickBlock(document, target.targetBlockId)) {
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }
          } else {
            window.scrollTo({ top: 0, behavior: 'smooth' });
          }
        }
        return;
      }
      if (target.kind === 'path') {
        const dest = resolveSitePageBySlug(payload.site, target.path);
        if (!dest) return;
        const nextHash = dest.slug === '/' ? '#/' : `#${dest.slug}`;
        window.location.hash = nextHash;
      }
    },
    [payload],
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
