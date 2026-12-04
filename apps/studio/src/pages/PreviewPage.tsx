import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Render } from '@puckeditor/core';
import { ArrowLeft, ChevronLeft, FileDown, Files, Monitor, Smartphone } from 'lucide-react';
import { buildPuckConfig, scrollDocumentToBrickBlock } from '@brick/bricks';
import {
  getSiteHomePage,
  pageDocumentToPuckData,
  resolveSitePageBySlug,
  toSitePageSummaries,
  type BrickLinkTarget,
  type CustomBrickSpec,
  type SiteDocument,
} from '@brick/spec';
import { hydrateDocumentBlobsFromIndexedDb } from '../features/canvas/assetDb.js';
import {
  loadCachedCustomBricks,
  loadSavedSiteDocument,
  saveCachedCustomBricks,
} from '../features/canvas/storage.js';
import { downloadStandaloneHtml } from '../features/exporter/exporters.js';

interface PreviewPageProps {
  onBackToStudio: () => void;
}

function extractPreviewSubPath(hash: string): string {
  const withoutQuery = hash.split('?')[0] ?? '';
  if (!withoutQuery.startsWith('#/preview')) return '/';
  const sub = withoutQuery.slice('#/preview'.length);
  return sub.startsWith('/') ? sub : '/';
}

function extractTargetBlockFromHash(hash: string): string | null {
  const queryIdx = hash.indexOf('?');
  if (queryIdx < 0) return null;
  const params = new URLSearchParams(hash.slice(queryIdx + 1));
  return params.get('block')?.trim() || null;
}

export const PreviewPage: React.FC<PreviewPageProps> = ({ onBackToStudio }) => {
  const isEmbedded = useMemo(() => window.location.hash.includes('embed=1'), []);
  const [site, setSite] = useState<SiteDocument>(() => loadSavedSiteDocument());
  const [customBricks, setCustomBricks] = useState<CustomBrickSpec[]>(() => loadCachedCustomBricks());
  const [activePageId, setActivePageId] = useState<string>(() => {
    const initialSite = loadSavedSiteDocument();
    const subPath = extractPreviewSubPath(window.location.hash);
    return (resolveSitePageBySlug(initialSite, subPath) ?? getSiteHomePage(initialSite)).id;
  });
  const [routeHistory, setRouteHistory] = useState<string[]>([]);
  const [device, setDevice] = useState<'responsive' | 'h5'>('responsive');
  const [pendingScrollTarget, setPendingScrollTarget] = useState<{
    blockId: string;
    seq: number;
  } | null>(() => {
    const initialBlock = extractTargetBlockFromHash(window.location.hash);
    return initialBlock ? { blockId: initialBlock, seq: 1 } : null;
  });

  const activePage = useMemo(
    () => site.pages.find((p) => p.id === activePageId) ?? getSiteHomePage(site),
    [activePageId, site],
  );
  const doc = activePage.document;

  const scrollPreviewToTop = useCallback(() => {
    const h5El = document.getElementById('brick-preview-h5-scroll');
    if (h5El) {
      h5El.scrollTo({ top: 0, behavior: 'smooth' });
    } else {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  }, []);

  const scrollPreviewToBlockOrTop = useCallback(
    (blockId?: string | null) => {
      const h5El = document.getElementById('brick-preview-h5-scroll');
      if (blockId && scrollDocumentToBrickBlock(document, blockId, h5El)) {
        return;
      }
      scrollPreviewToTop();
    },
    [scrollPreviewToTop],
  );

  useEffect(() => {
    if (!pendingScrollTarget) return undefined;
    const { blockId } = pendingScrollTarget;
    let timerId = 0;
    const raf = window.requestAnimationFrame(() => {
      timerId = window.setTimeout(() => {
        scrollPreviewToBlockOrTop(blockId);
      }, 60);
    });
    return () => {
      window.cancelAnimationFrame(raf);
      if (timerId) window.clearTimeout(timerId);
    };
  }, [pendingScrollTarget, scrollPreviewToBlockOrTop]);

  // Sync hash changes (#/preview/slug) when user clicks browser back/forward
  useEffect(() => {
    const onHash = () => {
      if (!window.location.hash.startsWith('#/preview')) return;
      const subPath = extractPreviewSubPath(window.location.hash);
      const targetBlock = extractTargetBlockFromHash(window.location.hash);
      if (targetBlock) {
        setPendingScrollTarget((prev) => ({ blockId: targetBlock, seq: (prev?.seq ?? 0) + 1 }));
      }
      const matched = resolveSitePageBySlug(site, subPath) ?? getSiteHomePage(site);
      setActivePageId(matched.id);
    };
    window.addEventListener('hashchange', onHash);
    window.addEventListener('popstate', onHash);
    return () => {
      window.removeEventListener('hashchange', onHash);
      window.removeEventListener('popstate', onHash);
    };
  }, [site]);

  useEffect(() => {
    let active = true;
    void hydrateDocumentBlobsFromIndexedDb(doc).then((hydrated) => {
      if (active && hydrated !== doc) {
        setSite((prev) => ({
          ...prev,
          pages: prev.pages.map((p) =>
            p.id === activePage.id ? { ...p, document: hydrated } : p,
          ),
        }));
      }
    });
    return () => {
      active = false;
    };
  }, [activePage.id, doc]);

  useEffect(() => {
    let active = true;
    fetch('/api/custom-bricks')
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (active && Array.isArray(data?.items)) {
          setCustomBricks(data.items as CustomBrickSpec[]);
          saveCachedCustomBricks(data.items as CustomBrickSpec[]);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  const sitePages = useMemo(() => toSitePageSummaries(site), [site]);

  const navigateToPageId = useCallback(
    (nextPageId: string, pushHistory = true, targetBlockId?: string) => {
      if (nextPageId === activePage.id) {
        scrollPreviewToBlockOrTop(targetBlockId);
        return;
      }
      const dest = site.pages.find((p) => p.id === nextPageId);
      if (!dest) return;
      if (pushHistory) {
        setRouteHistory((h) => [...h.slice(-19), activePage.id]);
      }
      if (targetBlockId) {
        setPendingScrollTarget((prev) => ({ blockId: targetBlockId, seq: (prev?.seq ?? 0) + 1 }));
      } else {
        setPendingScrollTarget(null);
      }
      setActivePageId(dest.id);
      if (!isEmbedded) {
        const baseHash = dest.slug === '/' ? '#/preview' : `#/preview${dest.slug}`;
        const nextHash = targetBlockId
          ? `${baseHash}?block=${encodeURIComponent(targetBlockId)}`
          : baseHash;
        if (window.location.hash !== nextHash) {
          if (pushHistory) {
            window.history.pushState(null, '', nextHash);
          } else {
            window.history.replaceState(null, '', nextHash);
          }
        }
      }
      if (!targetBlockId) {
        scrollPreviewToTop();
      }
    },
    [activePage.id, isEmbedded, scrollPreviewToBlockOrTop, scrollPreviewToTop, site.pages],
  );

  const handleGoBack = useCallback(() => {
    setRouteHistory((prev) => {
      if (prev.length === 0) return prev;
      const targetId = prev[prev.length - 1]!;
      const dest = site.pages.find((p) => p.id === targetId);
      if (dest) {
        setActivePageId(dest.id);
        if (!isEmbedded) {
          const nextHash = dest.slug === '/' ? '#/preview' : `#/preview${dest.slug}`;
          window.history.replaceState(null, '', nextHash);
        }
        scrollPreviewToTop();
      }
      return prev.slice(0, -1);
    });
  }, [isEmbedded, scrollPreviewToTop, site.pages]);

  const handleNavigate = useCallback(
    (target: BrickLinkTarget) => {
      if (target.kind === 'back') {
        handleGoBack();
        return;
      }
      if (target.kind === 'page') {
        navigateToPageId(target.pageId, true, target.targetBlockId);
        return;
      }
      if (target.kind === 'path') {
        const matched = resolveSitePageBySlug(site, target.path);
        if (matched) navigateToPageId(matched.id, true);
      }
    },
    [handleGoBack, navigateToPageId, site],
  );

  const config = useMemo(
    () =>
      buildPuckConfig(doc.theme, customBricks, {
        dataSource: doc.dataSource,
        editMode: false,
        uploadedAssets: doc.assets,
        sitePages,
        activePageId: activePage.id,
        onNavigate: handleNavigate,
      }),
    [activePage.id, customBricks, doc.assets, doc.dataSource, doc.theme, handleNavigate, sitePages],
  );
  const puckData = useMemo(() => pageDocumentToPuckData(doc), [doc]);

  if (isEmbedded) {
    return (
      <div className="min-h-screen w-full overflow-x-hidden">
        <Render config={config as any} data={puckData as any} />
      </div>
    );
  }

  return (
    <div
      className="min-h-screen"
      style={{
        backgroundColor: '#ebebf0',
        backgroundImage: 'radial-gradient(rgba(29, 29, 31, 0.065) 1px, transparent 1px)',
        backgroundSize: '20px 20px',
      }}
    >
      {/* Apple macOS Frosted Preview Toolbar */}
      <div
        className="sticky top-0 z-50 flex h-[52px] items-center justify-between gap-3 border-b border-black/[0.08] bg-white/85 px-4 backdrop-blur-xl"
        style={{ WebkitBackdropFilter: 'saturate(180%) blur(20px)' }}
      >
        <div className="flex min-w-0 items-center gap-2.5">
          <button
            type="button"
            onClick={onBackToStudio}
            className="inline-flex h-8 shrink-0 cursor-pointer items-center gap-1.5 rounded-lg px-2.5 text-[12px] font-medium text-[#1d1d1f] transition hover:bg-black/[0.05] active:scale-[0.97]"
          >
            <ArrowLeft className="h-3.5 w-3.5 text-[#6e6e73]" />
            <span>返回工作台</span>
          </button>

          <span className="hidden h-4 w-px bg-black/[0.08] sm:inline-block" />

          {site.pages.length > 1 ? (
            <div className="flex min-w-0 items-center gap-1.5">
              {routeHistory.length > 0 && (
                <button
                  type="button"
                  onClick={handleGoBack}
                  title="返回上一页"
                  className="inline-flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded-lg bg-black/[0.05] text-[#1d1d1f] transition hover:bg-black/[0.09]"
                >
                  <ChevronLeft className="h-3.5 w-3.5" />
                </button>
              )}
              <div className="inline-flex items-center gap-1.5 rounded-lg bg-black/[0.045] px-2 py-1">
                <Files className="h-3.5 w-3.5 shrink-0 text-[#0071e3]" />
                <select
                  aria-label="切换预览页面"
                  value={activePage.id}
                  onChange={(e) => navigateToPageId(e.target.value, true)}
                  className="max-w-[180px] cursor-pointer bg-transparent text-[12px] font-semibold text-[#1d1d1f] outline-none"
                >
                  {site.pages.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.isHome ? '★ ' : ''}
                      {p.title} ({p.slug})
                    </option>
                  ))}
                </select>
              </div>
              <span className="hidden font-mono text-[11px] text-[#86868b] md:inline">
                #{activePage.slug}
              </span>
            </div>
          ) : (
            <span className="hidden truncate text-[12.5px] font-medium text-[#6e6e73] sm:inline">
              {doc.title}
            </span>
          )}
        </div>

        <div className="flex shrink-0 items-center gap-2">
          <div className="flex rounded-[9px] bg-black/[0.055] p-[2px]">
            <button
              type="button"
              onClick={() => setDevice('h5')}
              className={`inline-flex cursor-pointer items-center gap-1.5 rounded-[7px] px-2.5 py-1 text-[11.5px] transition ${
                device === 'h5'
                  ? 'bg-white font-semibold text-[#1d1d1f] shadow-[0_1px_2px_rgba(0,0,0,0.08)]'
                  : 'font-medium text-[#6e6e73] hover:text-[#1d1d1f]'
              }`}
            >
              <Smartphone className="h-3.5 w-3.5" />
              <span>H5 真机框</span>
            </button>
            <button
              type="button"
              onClick={() => setDevice('responsive')}
              className={`inline-flex cursor-pointer items-center gap-1.5 rounded-[7px] px-2.5 py-1 text-[11.5px] transition ${
                device === 'responsive'
                  ? 'bg-white font-semibold text-[#1d1d1f] shadow-[0_1px_2px_rgba(0,0,0,0.08)]'
                  : 'font-medium text-[#6e6e73] hover:text-[#1d1d1f]'
              }`}
            >
              <Monitor className="h-3.5 w-3.5" />
              <span>全屏自适应</span>
            </button>
          </div>

          <button
            type="button"
            onClick={() => downloadStandaloneHtml(site, customBricks)}
            className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg bg-[#0071e3] px-3.5 text-[12px] font-semibold text-white shadow-[0_1px_2px_rgba(0,113,227,0.3)] transition hover:bg-[#0077ed] active:scale-[0.97]"
          >
            <FileDown className="h-3.5 w-3.5" />
            <span>导出 HTML</span>
          </button>
        </div>
      </div>

      {device === 'h5' ? (
        <div className="flex justify-center py-8">
          <div className="relative w-[410px] overflow-hidden rounded-[48px] border-[10px] border-[#1d1d1f] bg-white shadow-[0_32px_80px_-18px_rgba(0,0,0,0.28),0_0_0_1px_rgba(255,255,255,0.12)_inset]">
            <div className="pointer-events-none mx-auto mt-2.5 mb-1.5 h-[22px] w-[96px] rounded-full bg-[#1d1d1f]" />
            <div
              id="brick-preview-h5-scroll"
              className="@container h-[78vh] w-[390px] overflow-y-auto overflow-x-hidden"
            >
              <Render config={config as any} data={puckData as any} />
            </div>
          </div>
        </div>
      ) : (
        <div className="w-full">
          <Render config={config as any} data={puckData as any} />
        </div>
      )}
    </div>
  );
};
