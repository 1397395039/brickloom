import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Puck } from '@puckeditor/core';
import { ReactFlowProvider } from '@xyflow/react';
import { MotionConfig } from 'motion/react';
import { buildPuckConfig, scrollDocumentToBrickBlock, StudioApiBridgeContext } from '@brick/bricks';
import {
  createDefaultPageApiConfig,
  createEmptyPageDocument,
  createSitePageId,
  ensureUniquePageSlug,
  getSiteHomePage,
  migratePageToSiteDocument,
  normalizeSiteDocument,
  pageDocumentToPuckData,
  puckDataToPageDocument,
  reconcileBrickVersions,
  resolveSitePageBySlug,
  setSiteBlockLinkByFieldPath,
  toSitePageSummaries,
  walkPageBlocks,
  type BrandThemeTokens,
  type BrickLinkTarget,
  type CustomBrickSpec,
  type GoogleApiResponse,
  type MerchantLink,
  type PageApiConfig,
  type PageDocument,
  type PuckCompatibleData,
  type SiteDocument,
  type SitePage,
  type UploadedAsset,
} from '@brick/spec';
import { BottomAiDock } from '../features/agent-chat/BottomAiDock.js';
import { hydrateSiteBlobsFromIndexedDb } from '../features/canvas/assetDb.js';
import { useCanvasStore, VIEWPORT_PRESET_WIDTH } from '../features/canvas/canvasStore.js';
import { InfiniteCanvasWorkspace } from '../features/canvas/InfiniteCanvasWorkspace.js';
import { useSiteHistoryStore } from '../features/canvas/siteHistory.js';
import {
  loadCachedCustomBricks,
  saveCachedCustomBricks,
  savePageDocument,
  saveSiteDocument,
} from '../features/canvas/storage.js';
import { StudioContext } from '../features/canvas/StudioContext.js';
import { deleteProjectCamera } from '../features/canvas/workspacePrefs.js';
import { CustomBrickWorkbench } from '../features/custom-bricks/CustomBrickWorkbench.js';
import { PageApiConfigModal } from '../features/data-source/PageApiConfigModal.js';
import { downloadStandaloneHtml, downloadViteProjectZip } from '../features/exporter/exporters.js';
import { MarketplaceModal } from '../features/marketplace/MarketplaceModal.js';
import { ExternalPackagesModal } from '../features/npm-pool/ExternalPackagesModal.js';
import { ProjectsModal } from '../features/projects/ProjectsModal.js';
import {
  isProjectIndexedDbAvailable,
  loadProjectsFromIndexedDb,
  saveProjectsToIndexedDb,
} from '../features/projects/projectDb.js';
import {
  createDefaultCanvasLayout,
  createProjectRecord,
  createSitePageFromPreset,
  getProjectSite,
  loadStudioProjects,
  persistProjectsToStorage,
  saveProjectState,
  updateProjectListInMemory,
  type ProjectCanvasLayout,
  type StudioProjectRecord,
  type SubPagePresetId,
} from '../features/projects/projectStore.js';
import { PublishModal } from '../features/publish/PublishModal.js';
import { AdminAuthModal } from '../features/studio-shell/AdminAuthModal.js';
import { CanvasActionBar } from '../features/studio-shell/CanvasActionBar.js';
import { CanvasToolRail } from '../features/studio-shell/CanvasToolRail.js';
import { CommandPalette } from '../features/studio-shell/CommandPalette.js';
import { FloatingInspector } from '../features/studio-shell/FloatingInspector.js';
import { ShortcutsDialog } from '../features/studio-shell/ShortcutsDialog.js';
import { StudioDrawerItem } from '../features/studio-shell/StudioDrawerItem.js';
import { StudioHeader } from '../features/studio-shell/StudioHeader.js';
import { StudioInspector } from '../features/studio-shell/StudioInspector.js';
import { StudioSnackbar } from '../features/studio-shell/StudioSnackbar.js';
import { getStudioDictionary } from '../features/studio-shell/studioDictionary.js';
import { useLocaleStore } from '../i18n/index.js';

interface StudioPageProps {
  onOpenPreview: () => void;
}

export const StudioPage: React.FC<StudioPageProps> = ({ onOpenPreview }) => {
  const initialProjectBundle = useMemo(() => loadStudioProjects(), []);
  const initialProject = useMemo(
    () =>
      initialProjectBundle.projects.find((p) => p.id === initialProjectBundle.activeId) ??
      initialProjectBundle.projects[0]!,
    [initialProjectBundle],
  );
  const initialSite = useMemo(() => getProjectSite(initialProject), [initialProject]);
  const initialHomePage = useMemo(() => getSiteHomePage(initialSite), [initialSite]);
  const initialDoc = initialHomePage.document;
  const [projects, setProjects] = useState<StudioProjectRecord[]>(initialProjectBundle.projects);
  const [activeProjectId, setActiveProjectId] = useState<string>(initialProjectBundle.activeId);
  const [site, setSite] = useState<SiteDocument>(initialSite);
  const [activePageId, setActivePageId] = useState<string>(initialHomePage.id);
  const [canvasNavHistory, setCanvasNavHistory] = useState<string[]>([]);
  const [projectsModalOpen, setProjectsModalOpen] = useState(false);

  const [currentDoc, setCurrentDoc] = useState<PageDocument>(initialDoc);
  const [brandTheme, setBrandTheme] = useState<BrandThemeTokens>(initialDoc.theme);
  const [uploadedAssets, setUploadedAssets] = useState<UploadedAsset[]>(initialDoc.assets);
  const [merchantLinks, setMerchantLinks] = useState<MerchantLink[]>(initialDoc.links);
  const [pageDataSource, setPageDataSource] = useState<PageApiConfig>(
    () => initialDoc.dataSource ?? createDefaultPageApiConfig(),
  );
  const [liveApiResponse, setLiveApiResponse] = useState<GoogleApiResponse | null>(
    () => initialDoc.dataSource?.fallbackResponse ?? null,
  );
  const [customBricks, setCustomBricks] = useState<CustomBrickSpec[]>(() =>
    loadCachedCustomBricks(),
  );
  const [workbenchOpen, setWorkbenchOpen] = useState(false);
  const [workbenchSessionKey, setWorkbenchSessionKey] = useState(0);
  const [marketplaceOpen, setMarketplaceOpen] = useState(false);
  const [externalPackagesOpen, setExternalPackagesOpen] = useState(false);
  const studioLocale = useLocaleStore((s) => s.locale);
  const [ejectedCodeDraft, setEjectedCodeDraft] = useState<{
    schemaSource: string;
    componentSource: string;
  } | null>(null);
  const [apiModalOpen, setApiModalOpen] = useState(false);
  const [publishModalOpen, setPublishModalOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [adminAuthOpen, setAdminAuthOpen] = useState(false);
  const [adminAuthReason, setAdminAuthReason] = useState('');
  const [exportingZip, setExportingZip] = useState(false);
  const [lastSavedAt, setLastSavedAt] = useState(0);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [canvasPreviewMode, setCanvasPreviewMode] = useState<'edit' | 'interactive'>('edit');
  const [puckVersionKey, setPuckVersionKey] = useState(0);
  const [puckDataForMount, setPuckDataForMount] = useState(() =>
    pageDocumentToPuckData(initialDoc),
  );

  useLayoutEffect(() => {
    useCanvasStore
      .getState()
      .hydrateProjectCanvasState(initialProject.id, initialProject.canvasLayout);
  }, [initialProject]);

  const currentDocRef = useRef(currentDoc);
  const activeProjectIdRef = useRef(activeProjectId);
  const siteRef = useRef(site);
  const activePageIdRef = useRef(activePageId);
  const canvasPreviewModeRef = useRef(canvasPreviewMode);
  const restoreInteractiveOnMountRef = useRef(false);
  const suppressHistoryRef = useRef(false);
  const puckDispatchRef = useRef<((action: any) => void) | null>(null);
  useEffect(() => {
    currentDocRef.current = currentDoc;
  }, [currentDoc]);
  useEffect(() => {
    activeProjectIdRef.current = activeProjectId;
  }, [activeProjectId]);
  useEffect(() => {
    siteRef.current = site;
  }, [site]);
  useEffect(() => {
    activePageIdRef.current = activePageId;
  }, [activePageId]);
  useEffect(() => {
    canvasPreviewModeRef.current = canvasPreviewMode;
  }, [canvasPreviewMode]);

  const registerPuckDispatch = useCallback((fn: ((action: any) => void) | null) => {
    puckDispatchRef.current = fn;
    if (fn && restoreInteractiveOnMountRef.current) {
      restoreInteractiveOnMountRef.current = false;
      fn({ type: 'setUi', ui: { previewMode: 'interactive' }, recordHistory: false });
    }
  }, []);

  const projectsRef = useRef(projects);
  useEffect(() => {
    projectsRef.current = projects;
  }, [projects]);

  const persistTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const persistMaxTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pendingDocToPersistRef = useRef<{ doc: PageDocument; site: SiteDocument } | null>(null);
  const layoutPersistTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pendingLayoutToPersistRef = useRef<{
    projectId: string;
    layout: ProjectCanvasLayout;
  } | null>(null);

  const flushLayoutNow = useCallback(() => {
    if (layoutPersistTimerRef.current) {
      clearTimeout(layoutPersistTimerRef.current);
      layoutPersistTimerRef.current = null;
    }
    const pending = pendingLayoutToPersistRef.current;
    if (!pending) return;
    pendingLayoutToPersistRef.current = null;
    const updatedProjects = updateProjectListInMemory(
      projectsRef.current,
      pending.projectId,
      undefined,
      pending.layout,
    );
    projectsRef.current = updatedProjects;
    setProjects(updatedProjects);
    void saveProjectsToIndexedDb(updatedProjects, activeProjectIdRef.current);
    const projRes = persistProjectsToStorage(updatedProjects, activeProjectIdRef.current);
    if (!projRes.ok && projRes.message && !isProjectIndexedDbAvailable()) {
      setSaveError(projRes.message);
    }
  }, []);

  const retrySaveRef = useRef<(() => void) | null>(null);

  const flushPersistNow = useCallback((doc: PageDocument, overrideSite?: SiteDocument): boolean => {
    if (persistTimerRef.current) {
      clearTimeout(persistTimerRef.current);
      persistTimerRef.current = null;
    }
    if (persistMaxTimerRef.current) {
      clearTimeout(persistMaxTimerRef.current);
      persistMaxTimerRef.current = null;
    }
    pendingDocToPersistRef.current = null;
    const nextSite = overrideSite ?? siteRef.current;
    const updatedProjects = updateProjectListInMemory(
      projectsRef.current,
      activeProjectIdRef.current,
      doc,
      undefined,
      nextSite,
    );
    projectsRef.current = updatedProjects;
    setProjects(updatedProjects);

    // Primary persistence: IndexedDB (unbounded multi-page project library)
    const idbAvailable = isProjectIndexedDbAvailable();
    if (idbAvailable) {
      void saveProjectsToIndexedDb(updatedProjects, activeProjectIdRef.current).then((idbRes) => {
        if (!idbRes.ok && idbRes.message) {
          setSaveError(idbRes.message);
        }
      });
    }

    // Compact localStorage mirror for instant sync boot & PreviewPage handoff
    const res = savePageDocument(doc);
    const siteRes = saveSiteDocument(nextSite);
    const projRes = persistProjectsToStorage(updatedProjects, activeProjectIdRef.current);
    const errMsg = idbAvailable
      ? null
      : !res.ok
        ? res.message
        : !siteRes.ok
          ? siteRes.message
          : !projRes.ok && projRes.message
            ? projRes.message
            : null;
    if (errMsg) {
      setSaveError(errMsg);
      useCanvasStore.getState().showCanvasToast(errMsg, {
        tone: 'warning',
        durationMs: 6500,
        action: {
          label: '重试保存',
          onAction: () => {
            retrySaveRef.current?.();
          },
        },
      });
      return false;
    }
    setSaveError(null);
    setLastSavedAt(Date.now());
    return true;
  }, []);

  const handleRetrySave = useCallback(() => {
    const ok = flushPersistNow(currentDocRef.current, siteRef.current);
    if (ok) {
      useCanvasStore.getState().showCanvasToast('本地草稿已重新保存', { tone: 'success' });
    }
  }, [flushPersistNow]);

  useEffect(() => {
    retrySaveRef.current = handleRetrySave;
  }, [handleRetrySave]);

  const persistDoc = useCallback(
    (doc: PageDocument, overrideSite?: SiteDocument) => {
      const targetSite = overrideSite ?? siteRef.current;
      pendingDocToPersistRef.current = { doc, site: targetSite };
      const totalBlocks = targetSite.pages.reduce((sum, p) => sum + p.document.blocks.length, 0);
      const debounceMs = targetSite.pages.length > 2 || totalBlocks > 16 ? 600 : 280;

      if (persistTimerRef.current) {
        clearTimeout(persistTimerRef.current);
      }
      persistTimerRef.current = setTimeout(() => {
        persistTimerRef.current = null;
        if (pendingDocToPersistRef.current) {
          const { doc: d, site: s } = pendingDocToPersistRef.current;
          flushPersistNow(d, s);
        }
      }, debounceMs);

      // Guarantee bounded save latency (maxWait: 1800ms) during continuous editing on large sites
      if (!persistMaxTimerRef.current) {
        persistMaxTimerRef.current = setTimeout(() => {
          persistMaxTimerRef.current = null;
          if (pendingDocToPersistRef.current) {
            const { doc: d, site: s } = pendingDocToPersistRef.current;
            flushPersistNow(d, s);
          }
        }, 1800);
      }
    },
    [flushPersistNow],
  );

  // Persist document-level canvasLayout changes (`viewportPreset`, `dualArtboard`, `positions`)
  // into `StudioProjectRecord` without polluting `PageDocument`.
  useEffect(() => {
    let prevSeq = useCanvasStore.getState().layoutHydrationSeq;
    let prevSnap = {
      viewportPreset: useCanvasStore.getState().viewportPreset,
      customArtboardWidth: useCanvasStore.getState().customArtboardWidth,
      dualArtboard: useCanvasStore.getState().dualArtboard,
      artboardPositions: useCanvasStore.getState().artboardPositions,
    };

    const unsub = useCanvasStore.subscribe((state) => {
      if (state.layoutHydrationSeq !== prevSeq) {
        prevSeq = state.layoutHydrationSeq;
        prevSnap = {
          viewportPreset: state.viewportPreset,
          customArtboardWidth: state.customArtboardWidth,
          dualArtboard: state.dualArtboard,
          artboardPositions: state.artboardPositions,
        };
        return;
      }
      if (
        state.viewportPreset === prevSnap.viewportPreset &&
        state.customArtboardWidth === prevSnap.customArtboardWidth &&
        state.dualArtboard === prevSnap.dualArtboard &&
        state.artboardPositions === prevSnap.artboardPositions
      ) {
        return;
      }
      prevSnap = {
        viewportPreset: state.viewportPreset,
        customArtboardWidth: state.customArtboardWidth,
        dualArtboard: state.dualArtboard,
        artboardPositions: state.artboardPositions,
      };
      if (!state.activeProjectId || state.activeProjectId !== activeProjectIdRef.current) return;
      pendingLayoutToPersistRef.current = {
        projectId: state.activeProjectId,
        layout: {
          viewportPreset: state.viewportPreset,
          customWidth: state.customArtboardWidth,
          dualArtboard: state.dualArtboard,
          positions: {
            primary: { ...state.artboardPositions.primary },
            companion: state.artboardPositions.companion
              ? { ...state.artboardPositions.companion }
              : null,
          },
        },
      };
      if (layoutPersistTimerRef.current) {
        clearTimeout(layoutPersistTimerRef.current);
      }
      layoutPersistTimerRef.current = setTimeout(() => {
        layoutPersistTimerRef.current = null;
        flushLayoutNow();
      }, 220);
    });

    return () => {
      unsub();
      flushLayoutNow();
    };
  }, [flushLayoutNow]);

  useEffect(() => {
    const onBeforeUnload = () => {
      if (pendingDocToPersistRef.current) {
        flushPersistNow(pendingDocToPersistRef.current.doc, pendingDocToPersistRef.current.site);
      }
      flushLayoutNow();
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => {
      window.removeEventListener('beforeunload', onBeforeUnload);
      if (pendingDocToPersistRef.current) {
        flushPersistNow(pendingDocToPersistRef.current.doc, pendingDocToPersistRef.current.site);
      }
      flushLayoutNow();
    };
  }, [flushLayoutNow, flushPersistNow]);

  const loadDocumentIntoStudio = useCallback(
    (doc: PageDocument, options?: { remountCanvas?: boolean; preserveInteractive?: boolean }) => {
      setBrandTheme(doc.theme);
      setUploadedAssets(doc.assets ?? []);
      setMerchantLinks(doc.links ?? []);
      const ds = doc.dataSource ?? createDefaultPageApiConfig();
      setPageDataSource(ds);
      setLiveApiResponse(ds.fallbackResponse ?? null);
      currentDocRef.current = doc;
      setCurrentDoc(doc);
      const nextPuckData = pageDocumentToPuckData(doc);
      if (!options?.remountCanvas && puckDispatchRef.current) {
        puckDispatchRef.current({ type: 'setData', data: nextPuckData });
      } else {
        restoreInteractiveOnMountRef.current = Boolean(options?.preserveInteractive);
        setPuckDataForMount(nextPuckData);
        setPuckVersionKey((k) => k + 1);
      }
    },
    [],
  );

  const patchActivePageInSite = useCallback(
    (updater: (page: SitePage, prevSite: SiteDocument) => SitePage, sitePatch?: Partial<SiteDocument>): SiteDocument => {
      const prevSite = siteRef.current;
      const targetId = activePageIdRef.current;
      const nextSite: SiteDocument = {
        ...prevSite,
        ...sitePatch,
        pages: prevSite.pages.map((p) => (p.id === targetId ? updater(p, prevSite) : p)),
      };
      siteRef.current = nextSite;
      setSite(nextSite);
      return nextSite;
    },
    [],
  );

  const activePage = useMemo(
    () => site.pages.find((p) => p.id === activePageId) ?? getSiteHomePage(site),
    [activePageId, site],
  );

  const sitePages = useMemo(() => toSitePageSummaries(site), [site]);

  const handleSelectPage = useCallback(
    (targetPageId: string, options?: { pushHistory?: boolean; preserveInteractive?: boolean }) => {
      if (pendingDocToPersistRef.current) {
        flushPersistNow(pendingDocToPersistRef.current.doc, pendingDocToPersistRef.current.site);
      }
      if (targetPageId === activePageIdRef.current) return;
      const target = siteRef.current.pages.find((p) => p.id === targetPageId);
      if (!target) return;
      if (options?.pushHistory) {
        const prevId = activePageIdRef.current;
        setCanvasNavHistory((h) => [...h.slice(-19), prevId]);
      } else {
        setCanvasNavHistory([]);
      }
      activePageIdRef.current = target.id;
      setActivePageId(target.id);
      loadDocumentIntoStudio(target.document, {
        remountCanvas: true,
        preserveInteractive: options?.preserveInteractive,
      });
    },
    [flushPersistNow, loadDocumentIntoStudio],
  );

  const handleCanvasGoBack = useCallback(() => {
    setCanvasNavHistory((prev) => {
      if (prev.length === 0) return prev;
      const nextHistory = prev.slice(0, -1);
      const backPageId = prev[prev.length - 1]!;
      const target = siteRef.current.pages.find((p) => p.id === backPageId);
      if (target) {
        activePageIdRef.current = target.id;
        setActivePageId(target.id);
        loadDocumentIntoStudio(target.document, {
          remountCanvas: true,
          preserveInteractive: canvasPreviewModeRef.current === 'interactive',
        });
      }
      return nextHistory;
    });
  }, [loadDocumentIntoStudio]);

  const handleNavigateLink = useCallback(
    (target: BrickLinkTarget) => {
      if (target.kind === 'back') {
        handleCanvasGoBack();
        return;
      }
      if (target.kind === 'page') {
        const isSamePage = target.pageId === activePageIdRef.current;
        if (!isSamePage) {
          handleSelectPage(target.pageId, {
            pushHistory: true,
            preserveInteractive: canvasPreviewModeRef.current === 'interactive',
          });
        }
        if (target.targetBlockId) {
          const blockId = target.targetBlockId;
          const tryScroll = () => {
            const iframe = document.getElementById('preview-frame') as HTMLIFrameElement | null;
            scrollDocumentToBrickBlock(iframe?.contentDocument, blockId);
            useCanvasStore.getState().requestFocusBlock(blockId);
          };
          if (isSamePage) {
            tryScroll();
          } else {
            window.setTimeout(tryScroll, 140);
            window.setTimeout(tryScroll, 320);
          }
        }
        return;
      }
      if (target.kind === 'path') {
        const matched = resolveSitePageBySlug(siteRef.current, target.path);
        if (matched) {
          handleSelectPage(matched.id, {
            pushHistory: true,
            preserveInteractive: canvasPreviewModeRef.current === 'interactive',
          });
        }
      }
    },
    [handleCanvasGoBack, handleSelectPage],
  );

  const recordSiteHistory = useCallback(
    (nextSite: SiteDocument, targetPageId: string, label: string, coalesce = false) => {
      if (suppressHistoryRef.current) return;
      useSiteHistoryStore.getState().record(nextSite, targetPageId, { label, coalesce });
    },
    [],
  );

  const applySiteHistoryEntry = useCallback(
    (entry: { site: SiteDocument; activePageId: string; label: string }, direction: 'undo' | 'redo') => {
      suppressHistoryRef.current = true;
      try {
        const normalized = normalizeSiteDocument(entry.site);
        const targetPage =
          normalized.pages.find((p) => p.id === entry.activePageId) ?? getSiteHomePage(normalized);
        const pageChanged = targetPage.id !== activePageIdRef.current;
        siteRef.current = normalized;
        setSite(normalized);
        activePageIdRef.current = targetPage.id;
        setActivePageId(targetPage.id);
        loadDocumentIntoStudio(targetPage.document, { remountCanvas: pageChanged });
        persistDoc(targetPage.document, normalized);
        useCanvasStore
          .getState()
          .showCanvasToast(
            direction === 'undo'
              ? `已撤销：${entry.label || '上一步操作'}`
              : `已重做：${entry.label || '下一步操作'}`,
            { tone: 'info', durationMs: 2200 },
          );
      } finally {
        window.setTimeout(() => {
          suppressHistoryRef.current = false;
        }, 60);
      }
    },
    [loadDocumentIntoStudio, persistDoc],
  );

  const handleSiteUndo = useCallback((): boolean => {
    const entry = useSiteHistoryStore.getState().undo();
    if (!entry) return false;
    applySiteHistoryEntry(entry, 'undo');
    return true;
  }, [applySiteHistoryEntry]);

  const handleSiteRedo = useCallback((): boolean => {
    const entry = useSiteHistoryStore.getState().redo();
    if (!entry) return false;
    applySiteHistoryEntry(entry, 'redo');
    return true;
  }, [applySiteHistoryEntry]);

  const handleUpdateBlockLink = useCallback(
    (pageId: string, blockId: string, fieldPath: string, nextUrl: string) => {
      const prevSite = siteRef.current;
      const nextSite = setSiteBlockLinkByFieldPath(prevSite, pageId, blockId, fieldPath, nextUrl);
      if (nextSite === prevSite) return;
      siteRef.current = nextSite;
      setSite(nextSite);
      const updatedActive =
        nextSite.pages.find((p) => p.id === activePageIdRef.current) ?? getSiteHomePage(nextSite);
      if (pageId === activePageIdRef.current) {
        currentDocRef.current = updatedActive.document;
        setCurrentDoc(updatedActive.document);
        if (puckDispatchRef.current) {
          puckDispatchRef.current({
            type: 'setData',
            data: pageDocumentToPuckData(updatedActive.document),
          });
        }
      }
      recordSiteHistory(nextSite, activePageIdRef.current, nextUrl ? '绑定路由连线' : '断开路由连线');
      persistDoc(updatedActive.document, nextSite);
    },
    [persistDoc, recordSiteHistory],
  );

  const handleCreatePage = useCallback(
    (preset: SubPagePresetId = 'blank') => {
      if (pendingDocToPersistRef.current) {
        flushPersistNow(pendingDocToPersistRef.current.doc, pendingDocToPersistRef.current.site);
      }
      const presetW = VIEWPORT_PRESET_WIDTH[useCanvasStore.getState().viewportPreset];
      const newPage = createSitePageFromPreset(siteRef.current, preset, presetW);
      useCanvasStore.getState().markPageRecentlyCreated(newPage.id);
      const nextSite: SiteDocument = {
        ...siteRef.current,
        pages: [...siteRef.current.pages, newPage],
      };
      siteRef.current = nextSite;
      setSite(nextSite);
      activePageIdRef.current = newPage.id;
      setActivePageId(newPage.id);
      setCanvasNavHistory([]);
      loadDocumentIntoStudio(newPage.document, { remountCanvas: true });
      recordSiteHistory(nextSite, newPage.id, `新建页面「${newPage.title}」`);
      flushPersistNow(newPage.document, nextSite);
      window.setTimeout(() => useCanvasStore.getState().requestFitView(), 60);
    },
    [flushPersistNow, loadDocumentIntoStudio, recordSiteHistory],
  );

  const handleDuplicatePage = useCallback(
    (pageId: string, positionOverride?: { x: number; y: number }) => {
      if (pendingDocToPersistRef.current) {
        flushPersistNow(pendingDocToPersistRef.current.doc, pendingDocToPersistRef.current.site);
      }
      const source = siteRef.current.pages.find((p) => p.id === pageId);
      if (!source) return;
      const presetW = VIEWPORT_PRESET_WIDTH[useCanvasStore.getState().viewportPreset];
      const existingSlugs = siteRef.current.pages.map((p) => p.slug);
      const copyTitle = `${source.title} 副本`;
      const copySlug = ensureUniquePageSlug(`${source.slug === '/' ? '/home' : source.slug}-copy`, existingSlugs, false);
      const copyDoc: PageDocument = structuredClone(source.document);
      copyDoc.title = copyTitle;
      const srcPos = source.canvasPosition ?? { x: 0, y: 0 };
      const copyPage: SitePage = {
        id: createSitePageId(),
        slug: copySlug,
        title: copyTitle,
        isHome: false,
        document: copyDoc,
        canvasPosition: positionOverride ?? {
          x: Math.round(srcPos.x + presetW + 120),
          y: Math.round(srcPos.y),
        },
      };
      const nextSite: SiteDocument = {
        ...siteRef.current,
        pages: [...siteRef.current.pages, copyPage],
      };
      siteRef.current = nextSite;
      setSite(nextSite);
      activePageIdRef.current = copyPage.id;
      setActivePageId(copyPage.id);
      loadDocumentIntoStudio(copyPage.document, { remountCanvas: true });
      recordSiteHistory(nextSite, copyPage.id, `复制页面「${copyPage.title}」`);
      flushPersistNow(copyPage.document, nextSite);
    },
    [flushPersistNow, loadDocumentIntoStudio, recordSiteHistory],
  );

  const handleUpdatePageMeta = useCallback(
    (pageId: string, patch: { title?: string; slug?: string }) => {
      const prevSite = siteRef.current;
      const otherSlugs = prevSite.pages.filter((p) => p.id !== pageId).map((p) => p.slug);
      const nextSite: SiteDocument = {
        ...prevSite,
        pages: prevSite.pages.map((p) => {
          if (p.id !== pageId) return p;
          const isHome = p.id === prevSite.homePageId || p.isHome;
          const nextTitle = patch.title !== undefined ? patch.title.trim() || p.title : p.title;
          const nextSlug =
            patch.slug !== undefined && !isHome
              ? ensureUniquePageSlug(patch.slug, otherSlugs, false)
              : p.slug;
          return {
            ...p,
            title: nextTitle,
            slug: nextSlug,
            document: { ...p.document, title: nextTitle },
          };
        }),
      };
      siteRef.current = nextSite;
      setSite(nextSite);
      const updatedActive =
        nextSite.pages.find((p) => p.id === activePageIdRef.current) ?? getSiteHomePage(nextSite);
      if (pageId === activePageIdRef.current) {
        currentDocRef.current = updatedActive.document;
        setCurrentDoc(updatedActive.document);
        if (puckDispatchRef.current) {
          puckDispatchRef.current({
            type: 'setData',
            data: pageDocumentToPuckData(updatedActive.document),
          });
        }
      }
      recordSiteHistory(nextSite, activePageIdRef.current, '更新页面信息');
      flushPersistNow(updatedActive.document, nextSite);
    },
    [flushPersistNow, recordSiteHistory],
  );

  const handleSetHomePage = useCallback(
    (pageId: string) => {
      const prevSite = siteRef.current;
      if (prevSite.homePageId === pageId) return;
      const takenSlugs = new Set<string>(['/']);
      const nextPages = prevSite.pages.map((p) => {
        if (p.id === pageId) {
          return { ...p, isHome: true, slug: '/' };
        }
        const slug =
          p.slug === '/'
            ? ensureUniquePageSlug('/page', takenSlugs, false)
            : ensureUniquePageSlug(p.slug, takenSlugs, false);
        takenSlugs.add(slug);
        return { ...p, isHome: false, slug };
      });
      const nextSite: SiteDocument = {
        ...prevSite,
        homePageId: pageId,
        pages: nextPages,
      };
      siteRef.current = nextSite;
      setSite(nextSite);
      recordSiteHistory(nextSite, activePageIdRef.current, '切换站点主页');
      flushPersistNow(currentDocRef.current, nextSite);
    },
    [flushPersistNow, recordSiteHistory],
  );

  const handleDeletePage = useCallback(
    (pageId: string) => {
      const prevSite = siteRef.current;
      if (prevSite.pages.length <= 1) return;
      const deletedIdx = prevSite.pages.findIndex((p) => p.id === pageId);
      const deletedPage = deletedIdx >= 0 ? prevSite.pages[deletedIdx]! : null;
      if (!deletedPage) return;
      const wasHome = prevSite.homePageId === pageId || deletedPage.isHome;
      const wasActive = activePageIdRef.current === pageId;
      const deletedSnapshot = structuredClone(deletedPage);

      const remaining = prevSite.pages.filter((p) => p.id !== pageId);
      const nextHomeId =
        prevSite.homePageId === pageId ? remaining[0]!.id : prevSite.homePageId;
      const nextPages = remaining.map((p) =>
        p.id === nextHomeId ? { ...p, isHome: true, slug: '/' } : p,
      );
      const nextSite: SiteDocument = {
        ...prevSite,
        homePageId: nextHomeId,
        pages: nextPages,
      };
      siteRef.current = nextSite;
      setSite(nextSite);

      if (wasActive) {
        const fallbackPage = nextPages.find((p) => p.id === nextHomeId) ?? nextPages[0]!;
        activePageIdRef.current = fallbackPage.id;
        setActivePageId(fallbackPage.id);
        setCanvasNavHistory([]);
        loadDocumentIntoStudio(fallbackPage.document, { remountCanvas: true });
        recordSiteHistory(nextSite, fallbackPage.id, `删除页面「${deletedSnapshot.title}」`);
        flushPersistNow(fallbackPage.document, nextSite);
      } else {
        recordSiteHistory(nextSite, activePageIdRef.current, `删除页面「${deletedSnapshot.title}」`);
        flushPersistNow(currentDocRef.current, nextSite);
      }

      useCanvasStore.getState().showCanvasToast(`已删除页面「${deletedSnapshot.title}」`, {
        tone: 'info',
        durationMs: 6000,
        action: {
          label: '撤销删除',
          onAction: () => {
            const currSite = siteRef.current;
            if (currSite.pages.some((p) => p.id === deletedSnapshot.id)) return;
            const otherSlugs = currSite.pages.map((p) => p.slug);
            const restoredSlug = wasHome
              ? '/'
              : ensureUniquePageSlug(deletedSnapshot.slug, otherSlugs, false);
            const restoredPage: SitePage = {
              ...deletedSnapshot,
              slug: restoredSlug,
              isHome: wasHome,
            };
            const basePages = wasHome
              ? currSite.pages.map((p) => ({
                  ...p,
                  isHome: false,
                  slug: p.slug === '/' ? ensureUniquePageSlug('/page', [restoredSlug, ...otherSlugs], false) : p.slug,
                }))
              : currSite.pages;
            const insertAt = Math.min(deletedIdx, basePages.length);
            const restoredPages = [...basePages];
            restoredPages.splice(insertAt, 0, restoredPage);
            const restoredSite: SiteDocument = {
              ...currSite,
              homePageId: wasHome ? restoredPage.id : currSite.homePageId,
              pages: restoredPages,
            };
            useCanvasStore.getState().markPageRecentlyCreated(restoredPage.id);
            siteRef.current = restoredSite;
            setSite(restoredSite);
            if (wasActive) {
              activePageIdRef.current = restoredPage.id;
              setActivePageId(restoredPage.id);
              loadDocumentIntoStudio(restoredPage.document, { remountCanvas: true });
              flushPersistNow(restoredPage.document, restoredSite);
            } else {
              flushPersistNow(currentDocRef.current, restoredSite);
            }
            useCanvasStore
              .getState()
              .showCanvasToast(`已恢复页面「${restoredPage.title}」`, { tone: 'success' });
          },
        },
      });
    },
    [flushPersistNow, loadDocumentIntoStudio, recordSiteHistory],
  );

  const handleSelectBlockById = useCallback(
    (targetPageId: string, blockId: string) => {
      const targetPage = siteRef.current.pages.find((p) => p.id === targetPageId);
      if (!targetPage) return;
      const idx = targetPage.document.blocks.findIndex((b) => b.id === blockId);
      const needsSwitch = targetPageId !== activePageIdRef.current;
      if (needsSwitch) {
        handleSelectPage(targetPageId);
      }
      window.setTimeout(
        () => {
          if (idx >= 0 && puckDispatchRef.current) {
            puckDispatchRef.current({
              type: 'setUi',
              ui: { itemSelector: { index: idx, zone: 'root:default-zone' } },
              recordHistory: false,
            });
          }
          useCanvasStore.getState().requestFocusPage(targetPageId);
          if (idx >= 0) {
            window.setTimeout(() => useCanvasStore.getState().requestFocusBlock(blockId), 80);
          }
        },
        needsSwitch ? 90 : 16,
      );
    },
    [handleSelectPage],
  );

  const handleUpdatePagePositions = useCallback(
    (positionsMap: Record<string, { x: number; y: number }>) => {
      const prevSite = siteRef.current;
      let changed = false;
      const nextPages = prevSite.pages.map((p) => {
        const nextPos = positionsMap[p.id];
        if (!nextPos) return p;
        if (p.canvasPosition?.x === nextPos.x && p.canvasPosition?.y === nextPos.y) return p;
        changed = true;
        return { ...p, canvasPosition: { x: nextPos.x, y: nextPos.y } };
      });
      if (!changed) return;
      const nextSite: SiteDocument = { ...prevSite, pages: nextPages };
      siteRef.current = nextSite;
      setSite(nextSite);
      persistDoc(currentDocRef.current, nextSite);
    },
    [persistDoc],
  );

  const handleReplaceSite = useCallback(
    (
      nextSite: SiteDocument,
      nextActivePageId?: string,
      options?: { remountCanvas?: boolean; persist?: boolean },
    ) => {
      const normalized = normalizeSiteDocument(nextSite);
      const prevActiveId = activePageIdRef.current;
      const targetPage =
        normalized.pages.find((p) => p.id === (nextActivePageId ?? prevActiveId)) ??
        getSiteHomePage(normalized);
      siteRef.current = normalized;
      setSite(normalized);
      activePageIdRef.current = targetPage.id;
      setActivePageId(targetPage.id);
      setBrandTheme(normalized.sharedTheme);
      setUploadedAssets(normalized.sharedAssets ?? []);
      const ds = targetPage.document.dataSource ?? createDefaultPageApiConfig();
      setPageDataSource(ds);
      setLiveApiResponse(ds.fallbackResponse ?? null);
      currentDocRef.current = targetPage.document;
      setCurrentDoc(targetPage.document);

      if (options?.remountCanvas) {
        setCanvasNavHistory([]);
        setPuckDataForMount(pageDocumentToPuckData(targetPage.document));
        setPuckVersionKey((k) => k + 1);
      } else if (puckDispatchRef.current && nextActivePageId && nextActivePageId !== prevActiveId) {
        puckDispatchRef.current({
          type: 'setData',
          data: pageDocumentToPuckData(targetPage.document),
        });
      }

      if (options?.persist !== false) {
        recordSiteHistory(normalized, targetPage.id, '更新站点结构');
        persistDoc(targetPage.document, normalized);
      }
    },
    [persistDoc, recordSiteHistory],
  );

  const dispatchBrickNavigate = useCallback((target: BrickLinkTarget) => {
    window.dispatchEvent(new CustomEvent<BrickLinkTarget>('brick:canvas-navigate', { detail: target }));
  }, []);

  useEffect(() => {
    const onCanvasNavigate = (e: Event) => {
      const target = (e as CustomEvent<BrickLinkTarget>).detail;
      if (target) {
        handleNavigateLink(target);
      }
    };
    window.addEventListener('brick:canvas-navigate', onCanvasNavigate);
    return () => window.removeEventListener('brick:canvas-navigate', onCanvasNavigate);
  }, [handleNavigateLink]);
  // Seed site-level undo/redo baseline and hydrate projects + all-page blobs from IndexedDB on boot
  useEffect(() => {
    useSiteHistoryStore.getState().reset(initialSite, initialHomePage.id, '打开项目');
    let active = true;

    void (async () => {
      const idbBundle = await loadProjectsFromIndexedDb();
      if (!active) return;

      let targetSite = initialSite;
      if (idbBundle && idbBundle.projects.length > 0) {
        const activeProj =
          idbBundle.projects.find((p) => p.id === idbBundle.activeId) ?? idbBundle.projects[0]!;
        projectsRef.current = idbBundle.projects;
        setProjects(idbBundle.projects);
        activeProjectIdRef.current = activeProj.id;
        setActiveProjectId(activeProj.id);
        targetSite = getProjectSite(activeProj);
        useCanvasStore
          .getState()
          .hydrateProjectCanvasState(activeProj.id, activeProj.canvasLayout);
      } else {
        // One-time seamless migration of legacy localStorage project library into IndexedDB
        void saveProjectsToIndexedDb(initialProjectBundle.projects, initialProjectBundle.activeId);
      }

      const hydratedSite = await hydrateSiteBlobsFromIndexedDb(targetSite);
      if (!active) return;

      const hydratedHome = getSiteHomePage(hydratedSite);
      const changedProjectOrBlobs = hydratedSite !== initialSite;
      if (changedProjectOrBlobs) {
        suppressHistoryRef.current = true;
        siteRef.current = hydratedSite;
        setSite(hydratedSite);
        activePageIdRef.current = hydratedHome.id;
        setActivePageId(hydratedHome.id);
        loadDocumentIntoStudio(hydratedHome.document, { remountCanvas: true });
        useSiteHistoryStore.getState().reset(hydratedSite, hydratedHome.id, '打开项目');
        window.setTimeout(() => {
          suppressHistoryRef.current = false;
        }, 60);
      }
    })();

    return () => {
      active = false;
    };
  }, [initialHomePage.id, initialProjectBundle, initialSite, loadDocumentIntoStudio]);

  // Listen for 401 auth-required notifications from same-origin `/api/*` requests
  useEffect(() => {
    const onAuthRequired = () => {
      setAdminAuthReason('服务端已启用 BRICK_ADMIN_TOKEN 访问控制，请输入有效令牌后继续操作。');
      setAdminAuthOpen(true);
    };
    window.addEventListener('brick:auth-required', onAuthRequired);
    return () => window.removeEventListener('brick:auth-required', onAuthRequired);
  }, []);

  // Sync persisted custom components from backend store on mount
  useEffect(() => {
    let active = true;
    fetch('/api/custom-bricks')
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (active && data?.items && Array.isArray(data.items)) {
          setCustomBricks(data.items as CustomBrickSpec[]);
          saveCachedCustomBricks(data.items as CustomBrickSpec[]);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  const puckConfig = useMemo(
    () =>
      buildPuckConfig(brandTheme, customBricks, {
        dataSource: pageDataSource,
        initialApiResponse: liveApiResponse,
        editMode: canvasPreviewMode === 'edit',
        sitePages,
        activePageId,
        onNavigate: dispatchBrickNavigate,
      }),
    [
      brandTheme,
      customBricks,
      pageDataSource,
      liveApiResponse,
      canvasPreviewMode,
      sitePages,
      activePageId,
      dispatchBrickNavigate,
    ],
  );

  const handlePuckChange = (nextData: any) => {
    const baseSynced = puckDataToPageDocument(nextData as PuckCompatibleData, {
      theme: brandTheme,
      assets: uploadedAssets,
      links: merchantLinks,
      dataSource: pageDataSource,
      brickVersions: currentDocRef.current.brickVersions,
    });
    const reconciledVersions = reconcileBrickVersions(
      baseSynced,
      customBricks,
      currentDocRef.current.brickVersions,
    );
    const synced: PageDocument = { ...baseSynced, brickVersions: reconciledVersions };
    currentDocRef.current = synced;
    setCurrentDoc(synced);
    const nextSite = patchActivePageInSite((p) => ({
      ...p,
      title: synced.title || p.title,
      document: synced,
    }));
    recordSiteHistory(nextSite, activePageIdRef.current, '编辑区块内容', true);
    persistDoc(synced, nextSite);
  };

  const handleBrandThemeChange = useCallback(
    (nextTheme: BrandThemeTokens) => {
      setBrandTheme(nextTheme);
      const updatedDoc = { ...currentDocRef.current, theme: nextTheme };
      currentDocRef.current = updatedDoc;
      setCurrentDoc(updatedDoc);
      const prevSite = siteRef.current;
      const nextSite: SiteDocument = {
        ...prevSite,
        sharedTheme: nextTheme,
        pages: prevSite.pages.map((p) => ({
          ...p,
          document: { ...p.document, theme: nextTheme },
        })),
      };
      siteRef.current = nextSite;
      setSite(nextSite);
      recordSiteHistory(nextSite, activePageIdRef.current, '切换品牌主题');
      persistDoc(updatedDoc, nextSite);
    },
    [persistDoc, recordSiteHistory],
  );

  const handleAssetsChange = useCallback(
    (nextAssets: UploadedAsset[]) => {
      setUploadedAssets(nextAssets);
      const updatedDoc = { ...currentDocRef.current, assets: nextAssets };
      currentDocRef.current = updatedDoc;
      setCurrentDoc(updatedDoc);
      const prevSite = siteRef.current;
      const nextSite: SiteDocument = {
        ...prevSite,
        sharedAssets: nextAssets,
        pages: prevSite.pages.map((p) => ({
          ...p,
          document: { ...p.document, assets: nextAssets },
        })),
      };
      siteRef.current = nextSite;
      setSite(nextSite);
      recordSiteHistory(nextSite, activePageIdRef.current, '切换品牌主题');
      persistDoc(updatedDoc, nextSite);
    },
    [persistDoc, recordSiteHistory],
  );

  const handleLinksChange = useCallback(
    (nextLinks: MerchantLink[]) => {
      setMerchantLinks(nextLinks);
      const updatedDoc = { ...currentDocRef.current, links: nextLinks };
      currentDocRef.current = updatedDoc;
      setCurrentDoc(updatedDoc);
      const nextSite = patchActivePageInSite((p) => ({ ...p, document: updatedDoc }));
      persistDoc(updatedDoc, nextSite);
    },
    [patchActivePageInSite, persistDoc],
  );

  const handleCustomBricksChange = useCallback((nextItems: CustomBrickSpec[]) => {
    setCustomBricks(nextItems);
    saveCachedCustomBricks(nextItems);
  }, []);

  const handleCustomBrickCreated = useCallback((spec: CustomBrickSpec) => {
    setCustomBricks((prev) => {
      const filtered = prev.filter((item) => item.id !== spec.id && item.name !== spec.name);
      const next = [spec, ...filtered];
      saveCachedCustomBricks(next);
      return next;
    });
  }, []);

  const handleInsertCustomBrick = useCallback(
    (spec: CustomBrickSpec) => {
      const prev = currentDocRef.current;
      const nextBlock = {
        id: `${spec.name.toLowerCase()}-${Date.now()}`,
        type: spec.name,
        props: structuredClone(spec.defaultProps as Record<string, unknown>),
      };
      const blocks = [...prev.blocks];
      const last = blocks[blocks.length - 1];
      if (last?.type === 'StickyBottomCta') {
        blocks.splice(blocks.length - 1, 0, nextBlock);
      } else {
        blocks.push(nextBlock);
      }
      const updated: PageDocument = {
        ...prev,
        blocks,
        brickVersions:
          spec.kind === 'code' && spec.codeMeta?.activeVersion
            ? { ...prev.brickVersions, [spec.name]: spec.codeMeta.activeVersion }
            : prev.brickVersions ?? {},
      };
      currentDocRef.current = updated;
      setCurrentDoc(updated);
      const nextSite = patchActivePageInSite((p) => ({ ...p, document: updated }));
      persistDoc(updated, nextSite);
      const nextPuckData = pageDocumentToPuckData(updated);
      if (puckDispatchRef.current) {
        puckDispatchRef.current({ type: 'setData', data: nextPuckData });
      } else {
        setPuckDataForMount(nextPuckData);
        setPuckVersionKey((k) => k + 1);
      }
    },
    [patchActivePageInSite, persistDoc],
  );

  const handleSaveApiConfig = useCallback(
    (nextConfig: PageApiConfig, latestResponse?: GoogleApiResponse | null) => {
      setPageDataSource(nextConfig);
      if (latestResponse !== undefined) {
        setLiveApiResponse(latestResponse);
      }
      const updated = { ...currentDocRef.current, dataSource: nextConfig };
      currentDocRef.current = updated;
      setCurrentDoc(updated);
      const nextSite = patchActivePageInSite((p) => ({ ...p, document: updated }));
      flushPersistNow(updated, nextSite);
    },
    [flushPersistNow, patchActivePageInSite],
  );

  const openWorkbench = useCallback(() => {
    setEjectedCodeDraft(null);
    setWorkbenchSessionKey((k) => k + 1);
    setWorkbenchOpen(true);
  }, []);
  const openMarketplace = useCallback(() => setMarketplaceOpen(true), []);
  const openExternalPackages = useCallback(() => setExternalPackagesOpen(true), []);
  const handleEjectToCodeWorkbench = useCallback(
    (draft: { schemaSource: string; componentSource: string }) => {
      setEjectedCodeDraft(draft);
      setWorkbenchSessionKey((k) => k + 1);
      setWorkbenchOpen(true);
    },
    [],
  );
  const openApiConfig = useCallback(() => setApiModalOpen(true), []);
  const openProjectsModal = useCallback(() => setProjectsModalOpen(true), []);
  const openShortcuts = useCallback(() => setShortcutsOpen(true), []);
  const openAdminAuth = useCallback(() => {
    setAdminAuthReason('');
    setAdminAuthOpen(true);
  }, []);
  const openPreview = useCallback(() => {
    flushPersistNow(currentDocRef.current);
    onOpenPreview();
  }, [flushPersistNow, onOpenPreview]);

  const openPublishModal = useCallback(() => {
    flushPersistNow(currentDocRef.current);
    setPublishModalOpen(true);
  }, [flushPersistNow]);

  const handleExportHtml = useCallback(() => {
    void downloadStandaloneHtml(site, customBricks)
      .then(() => {
        useCanvasStore.getState().showCanvasToast('已导出单文件 HTML', { tone: 'success' });
      })
      .catch(() => {
        useCanvasStore.getState().showCanvasToast('导出 HTML 失败，请重试', { tone: 'error' });
      });
  }, [site, customBricks]);

  const handleExportZip = useCallback(async () => {
    setExportingZip(true);
    try {
      await downloadViteProjectZip(site, customBricks);
      useCanvasStore.getState().showCanvasToast('已导出 React + Vite 源码包', { tone: 'success' });
    } catch {
      useCanvasStore.getState().showCanvasToast('导出源码包失败，请重试', { tone: 'error' });
    } finally {
      setExportingZip(false);
    }
  }, [site, customBricks]);

  const handleAskAiForSelection = useCallback(() => {
    useCanvasStore.getState().requestAiFocus();
  }, []);

  const handleRestorePublishedDoc = useCallback(
    (doc: PageDocument, restoredSite?: SiteDocument) => {
      if (restoredSite) {
        handleReplaceSite(restoredSite, getSiteHomePage(restoredSite).id, {
          remountCanvas: true,
          persist: true,
        });
        useCanvasStore.getState().showCanvasToast('已恢复历史发布版本到画布', { tone: 'success' });
        return;
      }
      const nextSite = patchActivePageInSite((p) => ({ ...p, document: doc }));
      loadDocumentIntoStudio(doc, { remountCanvas: false });
      persistDoc(doc, nextSite);
      useCanvasStore.getState().showCanvasToast('已恢复历史发布版本到画布', { tone: 'success' });
    },
    [handleReplaceSite, loadDocumentIntoStudio, patchActivePageInSite, persistDoc],
  );

  const handleSwitchProject = useCallback(
    (projectId: string) => {
      if (pendingDocToPersistRef.current) {
        flushPersistNow(pendingDocToPersistRef.current.doc, pendingDocToPersistRef.current.site);
      }
      flushLayoutNow();
      const target = projectsRef.current.find((p) => p.id === projectId);
      if (!target) return;
      const targetSite = getProjectSite(target);
      const targetHome = getSiteHomePage(targetSite);
      activeProjectIdRef.current = projectId;
      setActiveProjectId(projectId);
      siteRef.current = targetSite;
      setSite(targetSite);
      activePageIdRef.current = targetHome.id;
      setActivePageId(targetHome.id);
      setCanvasNavHistory([]);
      useCanvasStore.getState().hydrateProjectCanvasState(projectId, target.canvasLayout);
      saveProjectState(projectsRef.current, projectId, targetHome.document, undefined, targetSite);
      void saveProjectsToIndexedDb(projectsRef.current, projectId);
      useSiteHistoryStore.getState().reset(targetSite, targetHome.id, '切换项目');
      loadDocumentIntoStudio(targetHome.document, { remountCanvas: true });
      void hydrateSiteBlobsFromIndexedDb(targetSite).then((hydratedSite) => {
        if (hydratedSite !== targetSite && activeProjectIdRef.current === projectId) {
          const hydratedHome = getSiteHomePage(hydratedSite);
          siteRef.current = hydratedSite;
          setSite(hydratedSite);
          useSiteHistoryStore.getState().reset(hydratedSite, hydratedHome.id, '切换项目');
          loadDocumentIntoStudio(hydratedHome.document, { remountCanvas: true });
        }
      });
    },
    [flushLayoutNow, flushPersistNow, loadDocumentIntoStudio],
  );

  const handleCreateProjectFromTemplate = useCallback(
    (templateId: string) => {
      if (pendingDocToPersistRef.current) {
        flushPersistNow(pendingDocToPersistRef.current.doc, pendingDocToPersistRef.current.site);
      }
      flushLayoutNow();
      const created = createProjectRecord(templateId);
      created.canvasLayout = createDefaultCanvasLayout();
      const createdSite = getProjectSite(created);
      const createdHome = getSiteHomePage(createdSite);
      const nextList = [created, ...projectsRef.current];
      activeProjectIdRef.current = created.id;
      setActiveProjectId(created.id);
      siteRef.current = createdSite;
      setSite(createdSite);
      activePageIdRef.current = createdHome.id;
      setActivePageId(createdHome.id);
      setCanvasNavHistory([]);
      useCanvasStore.getState().hydrateProjectCanvasState(created.id, created.canvasLayout);
      const savedProjects = saveProjectState(
        nextList,
        created.id,
        createdHome.document,
        created.canvasLayout,
        createdSite,
      );
      setProjects(savedProjects);
      void saveProjectsToIndexedDb(savedProjects, created.id);
      useSiteHistoryStore.getState().reset(createdSite, createdHome.id, '新建项目');
      loadDocumentIntoStudio(createdHome.document, { remountCanvas: true });
    },
    [flushLayoutNow, flushPersistNow, loadDocumentIntoStudio],
  );

  const handleDuplicateProject = useCallback(
    (projectId: string) => {
      flushLayoutNow();
      const source = projectsRef.current.find((p) => p.id === projectId);
      if (!source) return;
      const now = new Date().toISOString();
      const copySite = structuredClone(getProjectSite(source));
      copySite.name = `${source.name} (副本)`;
      const copyDoc = getSiteHomePage(copySite).document;
      copyDoc.title = copySite.name;
      const copy: StudioProjectRecord = {
        id: `proj_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`,
        name: copySite.name,
        templateId: source.templateId,
        createdAt: now,
        updatedAt: now,
        document: copyDoc,
        site: copySite,
        ...(source.canvasLayout ? { canvasLayout: structuredClone(source.canvasLayout) } : {}),
      };
      const nextList = [copy, ...projectsRef.current];
      const savedProjects = saveProjectState(nextList, activeProjectIdRef.current);
      setProjects(savedProjects);
      void saveProjectsToIndexedDb(savedProjects, activeProjectIdRef.current);
    },
    [flushLayoutNow],
  );

  const handleRenameProject = useCallback(
    (projectId: string, nextName: string) => {
      const nextList = projectsRef.current.map((p) => {
        if (p.id !== projectId) return p;
        const baseSite = getProjectSite(p);
        const nextSite: SiteDocument = { ...baseSite, name: nextName };
        return {
          ...p,
          name: nextName,
          updatedAt: new Date().toISOString(),
          document: { ...p.document, title: nextName },
          site: nextSite,
        };
      });
      const savedProjects = saveProjectState(nextList, activeProjectIdRef.current);
      setProjects(savedProjects);
      void saveProjectsToIndexedDb(savedProjects, activeProjectIdRef.current);
      if (projectId === activeProjectIdRef.current) {
        const nextSite: SiteDocument = { ...siteRef.current, name: nextName };
        siteRef.current = nextSite;
        setSite(nextSite);
        saveSiteDocument(nextSite);
      }
    },
    [],
  );

  const handleDeleteProject = useCallback(
    (projectId: string) => {
      if (projectsRef.current.length <= 1) return;
      if (pendingLayoutToPersistRef.current?.projectId === projectId) {
        pendingLayoutToPersistRef.current = null;
      }
      deleteProjectCamera(projectId);
      const nextList = projectsRef.current.filter((p) => p.id !== projectId);
      let nextActive = activeProjectIdRef.current;
      let nextDoc: PageDocument | undefined;
      let nextSiteToSave: SiteDocument | undefined;
      if (projectId === nextActive) {
        const nextProject = nextList[0]!;
        nextActive = nextProject.id;
        nextSiteToSave = getProjectSite(nextProject);
        const nextHome = getSiteHomePage(nextSiteToSave);
        nextDoc = nextHome.document;
        activeProjectIdRef.current = nextActive;
        setActiveProjectId(nextActive);
        siteRef.current = nextSiteToSave;
        setSite(nextSiteToSave);
        activePageIdRef.current = nextHome.id;
        setActivePageId(nextHome.id);
        setCanvasNavHistory([]);
        useCanvasStore
          .getState()
          .hydrateProjectCanvasState(nextActive, nextProject.canvasLayout);
        loadDocumentIntoStudio(nextDoc, { remountCanvas: true });
      }
      const savedProjects = saveProjectState(nextList, nextActive, nextDoc, undefined, nextSiteToSave);
      setProjects(savedProjects);
      void saveProjectsToIndexedDb(savedProjects, nextActive);
      if (nextSiteToSave && nextDoc) {
        useSiteHistoryStore.getState().reset(nextSiteToSave, getSiteHomePage(nextSiteToSave).id, '切换项目');
      }
    },
    [loadDocumentIntoStudio],
  );

  const handleImportProjectDocument = useCallback(
    (doc: PageDocument, importedSite?: SiteDocument) => {
      if (pendingDocToPersistRef.current) {
        flushPersistNow(pendingDocToPersistRef.current.doc, pendingDocToPersistRef.current.site);
      }
      flushLayoutNow();
      const now = new Date().toISOString();
      const defaultLayout = createDefaultCanvasLayout();
      const nextSite = importedSite ?? migratePageToSiteDocument(doc, { name: doc.title || '导入活动页' });
      const home = getSiteHomePage(nextSite);
      const created: StudioProjectRecord = {
        id: `proj_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`,
        name: nextSite.name || home.document.title || '导入活动页',
        createdAt: now,
        updatedAt: now,
        document: home.document,
        site: nextSite,
        canvasLayout: defaultLayout,
      };
      const nextList = [created, ...projectsRef.current];
      activeProjectIdRef.current = created.id;
      setActiveProjectId(created.id);
      siteRef.current = nextSite;
      setSite(nextSite);
      activePageIdRef.current = home.id;
      setActivePageId(home.id);
      setCanvasNavHistory([]);
      useCanvasStore.getState().hydrateProjectCanvasState(created.id, defaultLayout);
      const savedProjects = saveProjectState(nextList, created.id, home.document, defaultLayout, nextSite);
      setProjects(savedProjects);
      void saveProjectsToIndexedDb(savedProjects, created.id);
      useSiteHistoryStore.getState().reset(nextSite, home.id, '导入项目');
      loadDocumentIntoStudio(home.document, { remountCanvas: true });
    },
    [flushLayoutNow, flushPersistNow, loadDocumentIntoStudio],
  );

  const handleResetCurrentCanvas = useCallback(() => {
    const emptyDoc = createEmptyPageDocument({
      title: currentDocRef.current.title,
      description: currentDocRef.current.description,
      theme: currentDocRef.current.theme,
      assets: currentDocRef.current.assets,
      links: currentDocRef.current.links,
      blocks: [],
      zones: {},
    });
    const nextSite = patchActivePageInSite((p) => ({ ...p, document: emptyDoc }));
    loadDocumentIntoStudio(emptyDoc, { remountCanvas: false });
    persistDoc(emptyDoc, nextSite);
  }, [loadDocumentIntoStudio, patchActivePageInSite, persistDoc]);

  const componentBoundCount = useMemo(() => {
    let count = 0;
    walkPageBlocks(currentDoc, (b) => {
      if ((b.props as any)?.apiBinding?.enabled) count += 1;
    });
    return count;
  }, [currentDoc]);

  const studioCtx = useMemo(
    () => ({
      site,
      activePageId,
      activePage,
      sitePages,
      onSelectPage: (pageId: string) => handleSelectPage(pageId),
      onCreatePage: handleCreatePage,
      onDuplicatePage: handleDuplicatePage,
      onUpdatePageMeta: handleUpdatePageMeta,
      onSetHomePage: handleSetHomePage,
      onDeletePage: handleDeletePage,
      onUpdatePagePositions: handleUpdatePagePositions,
      onUpdateBlockLink: handleUpdateBlockLink,
      onReplaceSite: handleReplaceSite,
      onNavigateLink: handleNavigateLink,
      canGoBackInCanvas: canvasNavHistory.length > 0,
      onCanvasGoBack: handleCanvasGoBack,
      onSiteUndo: handleSiteUndo,
      onSiteRedo: handleSiteRedo,
      currentDoc,
      brandTheme,
      onBrandThemeChange: handleBrandThemeChange,
      uploadedAssets,
      onUploadedAssetsChange: handleAssetsChange,
      merchantLinks,
      onMerchantLinksChange: handleLinksChange,
      customBricks,
      onCustomBricksChange: handleCustomBricksChange,
      onCustomBrickCreated: handleCustomBrickCreated,
      pageDataSource,
      liveApiResponse,
      onPageDataSourceChange: handleSaveApiConfig,
      onOpenBrickWorkbench: openWorkbench,
      onOpenMarketplace: openMarketplace,
      onOpenExternalPackages: openExternalPackages,
      onOpenApiConfig: openApiConfig,
      onOpenProjects: openProjectsModal,
      onOpenPreview: openPreview,
      onOpenPublish: openPublishModal,
      onOpenShortcuts: openShortcuts,
      onOpenAdminAuth: openAdminAuth,
      onExportHtml: handleExportHtml,
      onExportZip: () => {
        void handleExportZip();
      },
      exportingZip,
      lastSavedAt,
      saveError,
      onRetrySave: handleRetrySave,
      onSelectBlockById: handleSelectBlockById,
      projectCount: projects.length,
      canvasPreviewMode,
      onCanvasPreviewModeChange: setCanvasPreviewMode,
      registerPuckDispatch,
      blockCount: currentDoc.blocks.length,
      componentBoundCount,
      onAskAiForSelection: handleAskAiForSelection,
    }),
    [
      site,
      activePageId,
      activePage,
      sitePages,
      handleSelectPage,
      handleCreatePage,
      handleDuplicatePage,
      handleUpdatePageMeta,
      handleSetHomePage,
      handleDeletePage,
      handleUpdatePagePositions,
      handleUpdateBlockLink,
      handleReplaceSite,
      handleNavigateLink,
      canvasNavHistory.length,
      handleCanvasGoBack,
      handleSiteUndo,
      handleSiteRedo,
      currentDoc,
      brandTheme,
      handleBrandThemeChange,
      uploadedAssets,
      handleAssetsChange,
      merchantLinks,
      handleLinksChange,
      customBricks,
      handleCustomBricksChange,
      handleCustomBrickCreated,
      pageDataSource,
      liveApiResponse,
      handleSaveApiConfig,
      openWorkbench,
      openMarketplace,
      openExternalPackages,
      openApiConfig,
      openProjectsModal,
      openPreview,
      openPublishModal,
      openShortcuts,
      openAdminAuth,
      handleExportHtml,
      handleExportZip,
      exportingZip,
      lastSavedAt,
      saveError,
      handleRetrySave,
      handleSelectBlockById,
      projects.length,
      canvasPreviewMode,
      registerPuckDispatch,
      componentBoundCount,
      handleAskAiForSelection,
    ],
  );

  const apiBridgeValue = useMemo(
    () => ({
      pageDataSource,
      pageApiResponse: liveApiResponse,
      uploadedAssets,
      sitePages,
      activePageId,
      onOpenPageApiModal: openApiConfig,
    }),
    [pageDataSource, liveApiResponse, uploadedAssets, sitePages, activePageId, openApiConfig],
  );

  const puckOverrides = useMemo(
    () => ({
      drawerItem: ({ children, name }: { children: React.ReactNode; name: string }) => (
        <StudioDrawerItem name={name}>{children}</StudioDrawerItem>
      ),
      fields: ({
        children,
        isLoading,
        itemSelector,
        fields,
      }: {
        children: React.ReactNode;
        isLoading: boolean;
        itemSelector?: { index: number; zone?: string } | null;
        fields?: Partial<Record<string, React.ReactNode>>;
      }) => (
        <StudioInspector isLoading={isLoading} itemSelector={itemSelector} fields={fields}>
          {children}
        </StudioInspector>
      ),
      actionBar: ({
        label,
        children,
        parentAction,
        dragHandle,
      }: {
        label?: string;
        children: React.ReactNode;
        parentAction: React.ReactNode;
        dragHandle?: React.ReactNode;
      }) => (
        <CanvasActionBar label={label} parentAction={parentAction} dragHandle={dragHandle}>
          {children}
        </CanvasActionBar>
      ),
    }),
    [],
  );

  return (
    <MotionConfig reducedMotion="user">
      <StudioContext.Provider value={studioCtx}>
        <StudioApiBridgeContext.Provider value={apiBridgeValue}>
          <div className="brick-studio-chrome h-screen w-screen overflow-hidden bg-[#e9eaef]">
            <Puck
              key={puckVersionKey}
              config={puckConfig as any}
              data={puckDataForMount as any}
              height="100vh"
              onChange={handlePuckChange}
              dictionary={getStudioDictionary(studioLocale)}
              overrides={puckOverrides}
            >
              <ReactFlowProvider>
                <div className="relative h-screen w-screen overflow-hidden bg-[#e9eaef]">
                  <StudioHeader />
                  <InfiniteCanvasWorkspace />
                  <CanvasToolRail />
                  <FloatingInspector />
                  <BottomAiDock />
                  <CommandPalette />
                  <StudioSnackbar />
                </div>
              </ReactFlowProvider>
            </Puck>
          </div>
        </StudioApiBridgeContext.Provider>

      <CustomBrickWorkbench
        key={workbenchSessionKey}
        open={workbenchOpen}
        onClose={() => setWorkbenchOpen(false)}
        brandTheme={brandTheme}
        customBricks={customBricks}
        onSavedCustomBricks={handleCustomBricksChange}
        onInsertIntoCanvas={handleInsertCustomBrick}
        initialCodeDraft={ejectedCodeDraft}
      />

      {marketplaceOpen && (
        <MarketplaceModal
          open={marketplaceOpen}
          onClose={() => setMarketplaceOpen(false)}
          customBricks={customBricks}
          currentSite={site}
          onSavedCustomBricks={handleCustomBricksChange}
          onInsertIntoCanvas={handleInsertCustomBrick}
          onImportSite={handleImportProjectDocument}
        />
      )}

      <ExternalPackagesModal
        open={externalPackagesOpen}
        onClose={() => setExternalPackagesOpen(false)}
        onCustomBricksUpdated={handleCustomBricksChange}
        onEjectToCodeWorkbench={handleEjectToCodeWorkbench}
      />

      {apiModalOpen && (
        <PageApiConfigModal
          open={apiModalOpen}
          onClose={() => setApiModalOpen(false)}
          config={pageDataSource}
          blocks={currentDoc.blocks}
          onSave={handleSaveApiConfig}
        />
      )}

      {publishModalOpen && (
        <PublishModal
          open={publishModalOpen}
          onClose={() => setPublishModalOpen(false)}
          document={currentDoc}
          site={site}
          onRestoreDocument={handleRestorePublishedDoc}
          onChangeRoutingMode={(mode) => {
            const nextSite: SiteDocument = { ...siteRef.current, routingMode: mode };
            siteRef.current = nextSite;
            setSite(nextSite);
            recordSiteHistory(nextSite, activePageIdRef.current, `切换路由模式为 ${mode}`);
            flushPersistNow(currentDocRef.current, nextSite);
          }}
          onLocateIssue={(targetPageId, blockId) => {
            setPublishModalOpen(false);
            if (blockId) {
              handleSelectBlockById(targetPageId, blockId);
            } else {
              if (targetPageId !== activePageIdRef.current) {
                handleSelectPage(targetPageId);
              }
              window.setTimeout(() => useCanvasStore.getState().requestFocusPage(targetPageId), 60);
            }
          }}
        />
      )}

      {adminAuthOpen && (
        <AdminAuthModal
          open={adminAuthOpen}
          reason={adminAuthReason}
          onClose={() => setAdminAuthOpen(false)}
          onAuthenticated={() => {
            useCanvasStore.getState().showCanvasToast('服务端鉴权令牌已生效', { tone: 'success' });
            void fetch('/api/custom-bricks')
              .then((r) => (r.ok ? r.json() : null))
              .then((data) => {
                if (data?.items && Array.isArray(data.items)) {
                  setCustomBricks(data.items as CustomBrickSpec[]);
                  saveCachedCustomBricks(data.items as CustomBrickSpec[]);
                }
              })
              .catch(() => {});
          }}
        />
      )}

      <ShortcutsDialog open={shortcutsOpen} onClose={() => setShortcutsOpen(false)} />

      <ProjectsModal
        open={projectsModalOpen}
        onClose={() => setProjectsModalOpen(false)}
        projects={projects}
        activeProjectId={activeProjectId}
        currentDocument={currentDoc}
        currentSite={site}
        onSwitchProject={handleSwitchProject}
        onCreateFromTemplate={handleCreateProjectFromTemplate}
        onDuplicateProject={handleDuplicateProject}
        onRenameProject={handleRenameProject}
        onDeleteProject={handleDeleteProject}
        onImportDocument={handleImportProjectDocument}
        onResetCurrentCanvas={handleResetCurrentCanvas}
      />
      </StudioContext.Provider>
    </MotionConfig>
  );
};
