import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Puck } from '@puckeditor/core';
import { ReactFlowProvider } from '@xyflow/react';
import { buildPuckConfig, StudioApiBridgeContext } from '@brick/bricks';
import {
  createDefaultPageApiConfig,
  createEmptyPageDocument,
  pageDocumentToPuckData,
  puckDataToPageDocument,
  reconcileBrickVersions,
  walkPageBlocks,
  type BrandThemeTokens,
  type CustomBrickSpec,
  type GoogleApiResponse,
  type MerchantLink,
  type PageApiConfig,
  type PageDocument,
  type PuckCompatibleData,
  type UploadedAsset,
} from '@brick/spec';
import { BottomAiDock } from '../features/agent-chat/BottomAiDock.js';
import { hydrateDocumentBlobsFromIndexedDb } from '../features/canvas/assetDb.js';
import { useCanvasStore } from '../features/canvas/canvasStore.js';
import { InfiniteCanvasWorkspace } from '../features/canvas/InfiniteCanvasWorkspace.js';
import {
  loadCachedCustomBricks,
  saveCachedCustomBricks,
  savePageDocument,
} from '../features/canvas/storage.js';
import { StudioContext } from '../features/canvas/StudioContext.js';
import { deleteProjectCamera } from '../features/canvas/workspacePrefs.js';
import { CustomBrickWorkbench } from '../features/custom-bricks/CustomBrickWorkbench.js';
import { PageApiConfigModal } from '../features/data-source/PageApiConfigModal.js';
import { downloadStandaloneHtml, downloadViteProjectZip } from '../features/exporter/exporters.js';
import { ExternalPackagesModal } from '../features/npm-pool/ExternalPackagesModal.js';
import { ProjectsModal } from '../features/projects/ProjectsModal.js';
import {
  createDefaultCanvasLayout,
  createProjectRecord,
  loadStudioProjects,
  persistProjectsToStorage,
  saveProjectState,
  updateProjectListInMemory,
  type ProjectCanvasLayout,
  type StudioProjectRecord,
} from '../features/projects/projectStore.js';
import { PublishModal } from '../features/publish/PublishModal.js';
import { CanvasActionBar } from '../features/studio-shell/CanvasActionBar.js';
import { CanvasToolRail } from '../features/studio-shell/CanvasToolRail.js';
import { CommandPalette } from '../features/studio-shell/CommandPalette.js';
import { FloatingInspector } from '../features/studio-shell/FloatingInspector.js';
import { ShortcutsDialog } from '../features/studio-shell/ShortcutsDialog.js';
import { StudioDrawerItem } from '../features/studio-shell/StudioDrawerItem.js';
import { StudioHeader } from '../features/studio-shell/StudioHeader.js';
import { StudioInspector } from '../features/studio-shell/StudioInspector.js';
import { STUDIO_DICTIONARY } from '../features/studio-shell/studioDictionary.js';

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
  const initialDoc = initialProject.document;
  const [projects, setProjects] = useState<StudioProjectRecord[]>(initialProjectBundle.projects);
  const [activeProjectId, setActiveProjectId] = useState<string>(initialProjectBundle.activeId);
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
  const [externalPackagesOpen, setExternalPackagesOpen] = useState(false);
  const [ejectedCodeDraft, setEjectedCodeDraft] = useState<{
    schemaSource: string;
    componentSource: string;
  } | null>(null);
  const [apiModalOpen, setApiModalOpen] = useState(false);
  const [publishModalOpen, setPublishModalOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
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
  const puckDispatchRef = useRef<((action: any) => void) | null>(null);
  useEffect(() => {
    currentDocRef.current = currentDoc;
  }, [currentDoc]);
  useEffect(() => {
    activeProjectIdRef.current = activeProjectId;
  }, [activeProjectId]);

  const registerPuckDispatch = useCallback((fn: ((action: any) => void) | null) => {
    puckDispatchRef.current = fn;
  }, []);

  const projectsRef = useRef(projects);
  useEffect(() => {
    projectsRef.current = projects;
  }, [projects]);

  const persistTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pendingDocToPersistRef = useRef<PageDocument | null>(null);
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
    const projRes = persistProjectsToStorage(updatedProjects, activeProjectIdRef.current);
    if (!projRes.ok && projRes.message) {
      setSaveError(projRes.message);
    }
  }, []);

  const flushPersistNow = useCallback((doc: PageDocument) => {
    if (persistTimerRef.current) {
      clearTimeout(persistTimerRef.current);
      persistTimerRef.current = null;
    }
    pendingDocToPersistRef.current = null;
    const res = savePageDocument(doc);
    const updatedProjects = updateProjectListInMemory(
      projectsRef.current,
      activeProjectIdRef.current,
      doc,
    );
    projectsRef.current = updatedProjects;
    setProjects(updatedProjects);
    const projRes = persistProjectsToStorage(updatedProjects, activeProjectIdRef.current);
    if (!res.ok) {
      setSaveError(res.message);
    } else if (!projRes.ok && projRes.message) {
      setSaveError(projRes.message);
    } else {
      setSaveError(null);
      setLastSavedAt(Date.now());
    }
  }, []);

  const persistDoc = useCallback(
    (doc: PageDocument) => {
      pendingDocToPersistRef.current = doc;
      if (persistTimerRef.current) {
        clearTimeout(persistTimerRef.current);
      }
      persistTimerRef.current = setTimeout(() => {
        persistTimerRef.current = null;
        if (pendingDocToPersistRef.current) {
          flushPersistNow(pendingDocToPersistRef.current);
        }
      }, 260);
    },
    [flushPersistNow],
  );

  // Persist document-level canvasLayout changes (`viewportPreset`, `dualArtboard`, `positions`)
  // into `StudioProjectRecord` without polluting `PageDocument`.
  useEffect(() => {
    let prevSeq = useCanvasStore.getState().layoutHydrationSeq;
    let prevSnap = {
      viewportPreset: useCanvasStore.getState().viewportPreset,
      dualArtboard: useCanvasStore.getState().dualArtboard,
      artboardPositions: useCanvasStore.getState().artboardPositions,
    };

    const unsub = useCanvasStore.subscribe((state) => {
      if (state.layoutHydrationSeq !== prevSeq) {
        prevSeq = state.layoutHydrationSeq;
        prevSnap = {
          viewportPreset: state.viewportPreset,
          dualArtboard: state.dualArtboard,
          artboardPositions: state.artboardPositions,
        };
        return;
      }
      if (
        state.viewportPreset === prevSnap.viewportPreset &&
        state.dualArtboard === prevSnap.dualArtboard &&
        state.artboardPositions === prevSnap.artboardPositions
      ) {
        return;
      }
      prevSnap = {
        viewportPreset: state.viewportPreset,
        dualArtboard: state.dualArtboard,
        artboardPositions: state.artboardPositions,
      };
      if (!state.activeProjectId || state.activeProjectId !== activeProjectIdRef.current) return;
      pendingLayoutToPersistRef.current = {
        projectId: state.activeProjectId,
        layout: {
          viewportPreset: state.viewportPreset,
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
        flushPersistNow(pendingDocToPersistRef.current);
      }
      flushLayoutNow();
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => {
      window.removeEventListener('beforeunload', onBeforeUnload);
      if (pendingDocToPersistRef.current) {
        flushPersistNow(pendingDocToPersistRef.current);
      }
      flushLayoutNow();
    };
  }, [flushLayoutNow, flushPersistNow]);

  const loadDocumentIntoStudio = useCallback(
    (doc: PageDocument, options?: { remountCanvas?: boolean }) => {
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
        setPuckDataForMount(nextPuckData);
        setPuckVersionKey((k) => k + 1);
      }
    },
    [],
  );

  // Hydrate any IndexedDB-offloaded image blobs on startup
  useEffect(() => {
    let active = true;
    void hydrateDocumentBlobsFromIndexedDb(initialDoc).then((hydrated) => {
      if (!active || hydrated === initialDoc) return;
      setUploadedAssets(hydrated.assets);
      setCurrentDoc(hydrated);
      setPuckDataForMount(pageDocumentToPuckData(hydrated));
      setPuckVersionKey((k) => k + 1);
    });
    return () => {
      active = false;
    };
  }, [initialDoc]);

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
      }),
    [brandTheme, customBricks, pageDataSource, liveApiResponse, canvasPreviewMode],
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
    persistDoc(synced);
  };

  const handleBrandThemeChange = useCallback(
    (nextTheme: BrandThemeTokens) => {
      setBrandTheme(nextTheme);
      setCurrentDoc((prev) => {
        const updated = { ...prev, theme: nextTheme };
        persistDoc(updated);
        return updated;
      });
    },
    [persistDoc],
  );

  const handleAssetsChange = useCallback(
    (nextAssets: UploadedAsset[]) => {
      setUploadedAssets(nextAssets);
      setCurrentDoc((prev) => {
        const updated = { ...prev, assets: nextAssets };
        persistDoc(updated);
        return updated;
      });
    },
    [persistDoc],
  );

  const handleLinksChange = useCallback(
    (nextLinks: MerchantLink[]) => {
      setMerchantLinks(nextLinks);
      setCurrentDoc((prev) => {
        const updated = { ...prev, links: nextLinks };
        persistDoc(updated);
        return updated;
      });
    },
    [persistDoc],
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
      persistDoc(updated);
      const nextPuckData = pageDocumentToPuckData(updated);
      if (puckDispatchRef.current) {
        puckDispatchRef.current({ type: 'setData', data: nextPuckData });
      } else {
        setPuckDataForMount(nextPuckData);
        setPuckVersionKey((k) => k + 1);
      }
    },
    [persistDoc],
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
      flushPersistNow(updated);
    },
    [flushPersistNow],
  );

  const openWorkbench = useCallback(() => {
    setEjectedCodeDraft(null);
    setWorkbenchSessionKey((k) => k + 1);
    setWorkbenchOpen(true);
  }, []);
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
  const openPreview = useCallback(() => {
    flushPersistNow(currentDocRef.current);
    onOpenPreview();
  }, [flushPersistNow, onOpenPreview]);

  const openPublishModal = useCallback(() => {
    flushPersistNow(currentDocRef.current);
    setPublishModalOpen(true);
  }, [flushPersistNow]);

  const handleExportHtml = useCallback(() => {
    void downloadStandaloneHtml(currentDoc, customBricks);
  }, [currentDoc, customBricks]);

  const handleExportZip = useCallback(async () => {
    setExportingZip(true);
    try {
      await downloadViteProjectZip(currentDoc, customBricks);
    } finally {
      setExportingZip(false);
    }
  }, [currentDoc, customBricks]);

  const handleAskAiForSelection = useCallback(() => {
    useCanvasStore.getState().requestAiFocus();
  }, []);

  const handleRestorePublishedDoc = useCallback(
    (doc: PageDocument) => {
      loadDocumentIntoStudio(doc, { remountCanvas: false });
      persistDoc(doc);
    },
    [loadDocumentIntoStudio, persistDoc],
  );

  const handleSwitchProject = useCallback(
    (projectId: string) => {
      if (pendingDocToPersistRef.current) {
        flushPersistNow(pendingDocToPersistRef.current);
      }
      flushLayoutNow();
      const target = projectsRef.current.find((p) => p.id === projectId);
      if (!target) return;
      activeProjectIdRef.current = projectId;
      setActiveProjectId(projectId);
      useCanvasStore.getState().hydrateProjectCanvasState(projectId, target.canvasLayout);
      saveProjectState(projectsRef.current, projectId, target.document);
      loadDocumentIntoStudio(target.document, { remountCanvas: true });
      void hydrateDocumentBlobsFromIndexedDb(target.document).then((hydrated) => {
        if (hydrated !== target.document && activeProjectIdRef.current === projectId) {
          loadDocumentIntoStudio(hydrated, { remountCanvas: true });
        }
      });
    },
    [flushLayoutNow, flushPersistNow, loadDocumentIntoStudio],
  );

  const handleCreateProjectFromTemplate = useCallback(
    (templateId: string) => {
      if (pendingDocToPersistRef.current) {
        flushPersistNow(pendingDocToPersistRef.current);
      }
      flushLayoutNow();
      const created = createProjectRecord(templateId);
      created.canvasLayout = createDefaultCanvasLayout();
      const nextList = [created, ...projectsRef.current];
      activeProjectIdRef.current = created.id;
      setActiveProjectId(created.id);
      useCanvasStore.getState().hydrateProjectCanvasState(created.id, created.canvasLayout);
      setProjects(saveProjectState(nextList, created.id, created.document, created.canvasLayout));
      loadDocumentIntoStudio(created.document, { remountCanvas: true });
    },
    [flushLayoutNow, flushPersistNow, loadDocumentIntoStudio],
  );

  const handleDuplicateProject = useCallback(
    (projectId: string) => {
      flushLayoutNow();
      const source = projectsRef.current.find((p) => p.id === projectId);
      if (!source) return;
      const now = new Date().toISOString();
      const copyDoc: PageDocument = structuredClone(source.document);
      copyDoc.title = `${source.name} (副本)`;
      const copy: StudioProjectRecord = {
        id: `proj_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`,
        name: copyDoc.title,
        templateId: source.templateId,
        createdAt: now,
        updatedAt: now,
        document: copyDoc,
        ...(source.canvasLayout ? { canvasLayout: structuredClone(source.canvasLayout) } : {}),
      };
      const nextList = [copy, ...projectsRef.current];
      setProjects(saveProjectState(nextList, activeProjectIdRef.current));
    },
    [flushLayoutNow],
  );

  const handleRenameProject = useCallback(
    (projectId: string, nextName: string) => {
      const nextList = projectsRef.current.map((p) =>
        p.id === projectId
          ? {
              ...p,
              name: nextName,
              updatedAt: new Date().toISOString(),
              document: { ...p.document, title: nextName },
            }
          : p,
      );
      setProjects(saveProjectState(nextList, activeProjectIdRef.current));
      if (projectId === activeProjectIdRef.current) {
        const updated = { ...currentDocRef.current, title: nextName };
        loadDocumentIntoStudio(updated, { remountCanvas: false });
      }
    },
    [loadDocumentIntoStudio],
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
      if (projectId === nextActive) {
        const nextProject = nextList[0]!;
        nextActive = nextProject.id;
        nextDoc = nextProject.document;
        activeProjectIdRef.current = nextActive;
        setActiveProjectId(nextActive);
        useCanvasStore
          .getState()
          .hydrateProjectCanvasState(nextActive, nextProject.canvasLayout);
        loadDocumentIntoStudio(nextDoc, { remountCanvas: true });
      }
      setProjects(saveProjectState(nextList, nextActive, nextDoc));
    },
    [loadDocumentIntoStudio],
  );

  const handleImportProjectDocument = useCallback(
    (doc: PageDocument) => {
      if (pendingDocToPersistRef.current) {
        flushPersistNow(pendingDocToPersistRef.current);
      }
      flushLayoutNow();
      const now = new Date().toISOString();
      const defaultLayout = createDefaultCanvasLayout();
      const created: StudioProjectRecord = {
        id: `proj_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`,
        name: doc.title || '导入活动页',
        createdAt: now,
        updatedAt: now,
        document: doc,
        canvasLayout: defaultLayout,
      };
      const nextList = [created, ...projectsRef.current];
      activeProjectIdRef.current = created.id;
      setActiveProjectId(created.id);
      useCanvasStore.getState().hydrateProjectCanvasState(created.id, defaultLayout);
      setProjects(saveProjectState(nextList, created.id, doc, defaultLayout));
      loadDocumentIntoStudio(doc, { remountCanvas: true });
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
    loadDocumentIntoStudio(emptyDoc, { remountCanvas: false });
    persistDoc(emptyDoc);
  }, [loadDocumentIntoStudio, persistDoc]);

  const componentBoundCount = useMemo(() => {
    let count = 0;
    walkPageBlocks(currentDoc, (b) => {
      if ((b.props as any)?.apiBinding?.enabled) count += 1;
    });
    return count;
  }, [currentDoc]);

  const studioCtx = useMemo(
    () => ({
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
      onOpenExternalPackages: openExternalPackages,
      onOpenApiConfig: openApiConfig,
      onOpenProjects: openProjectsModal,
      onOpenPreview: openPreview,
      onOpenPublish: openPublishModal,
      onOpenShortcuts: openShortcuts,
      onExportHtml: handleExportHtml,
      onExportZip: () => {
        void handleExportZip();
      },
      exportingZip,
      lastSavedAt,
      saveError,
      projectCount: projects.length,
      canvasPreviewMode,
      onCanvasPreviewModeChange: setCanvasPreviewMode,
      registerPuckDispatch,
      blockCount: currentDoc.blocks.length,
      componentBoundCount,
      onAskAiForSelection: handleAskAiForSelection,
    }),
    [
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
      openExternalPackages,
      openApiConfig,
      openProjectsModal,
      openPreview,
      openPublishModal,
      openShortcuts,
      handleExportHtml,
      handleExportZip,
      exportingZip,
      lastSavedAt,
      saveError,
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
      onOpenPageApiModal: openApiConfig,
    }),
    [pageDataSource, liveApiResponse, uploadedAssets, openApiConfig],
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
    <StudioContext.Provider value={studioCtx}>
      <StudioApiBridgeContext.Provider value={apiBridgeValue}>
        <div className="h-screen w-screen overflow-hidden bg-[#e9eaef]">
          <Puck
            key={puckVersionKey}
            config={puckConfig as any}
            data={puckDataForMount as any}
            height="100vh"
            onChange={handlePuckChange}
            dictionary={STUDIO_DICTIONARY}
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
          onRestoreDocument={handleRestorePublishedDoc}
        />
      )}

      <ShortcutsDialog open={shortcutsOpen} onClose={() => setShortcutsOpen(false)} />

      <ProjectsModal
        open={projectsModalOpen}
        onClose={() => setProjectsModalOpen(false)}
        projects={projects}
        activeProjectId={activeProjectId}
        currentDocument={currentDoc}
        onSwitchProject={handleSwitchProject}
        onCreateFromTemplate={handleCreateProjectFromTemplate}
        onDuplicateProject={handleDuplicateProject}
        onRenameProject={handleRenameProject}
        onDeleteProject={handleDeleteProject}
        onImportDocument={handleImportProjectDocument}
        onResetCurrentCanvas={handleResetCurrentCanvas}
      />
    </StudioContext.Provider>
  );
};
