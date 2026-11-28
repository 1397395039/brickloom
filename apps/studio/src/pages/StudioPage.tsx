import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Puck, type Plugin } from '@puckeditor/core';
import { Sparkles } from 'lucide-react';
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
import { AgentChatPanel } from '../features/agent-chat/AgentChatPanel.js';
import { hydrateDocumentBlobsFromIndexedDb } from '../features/canvas/assetDb.js';
import { StudioContext, type StudioNavigatorTab } from '../features/canvas/StudioContext.js';
import {
  loadCachedCustomBricks,
  saveCachedCustomBricks,
  savePageDocument,
} from '../features/canvas/storage.js';
import { CustomBrickWorkbench } from '../features/custom-bricks/CustomBrickWorkbench.js';
import { PageApiConfigModal } from '../features/data-source/PageApiConfigModal.js';
import { downloadStandaloneHtml, downloadViteProjectZip } from '../features/exporter/exporters.js';
import { ExternalPackagesModal } from '../features/npm-pool/ExternalPackagesModal.js';
import { ProjectsModal } from '../features/projects/ProjectsModal.js';
import {
  createProjectRecord,
  loadStudioProjects,
  persistProjectsToStorage,
  saveProjectState,
  updateProjectListInMemory,
  type StudioProjectRecord,
} from '../features/projects/projectStore.js';
import { PublishModal } from '../features/publish/PublishModal.js';
import { ShortcutsDialog } from '../features/studio-shell/ShortcutsDialog.js';
import { StudioHeader } from '../features/studio-shell/StudioHeader.js';
import { StudioInspector } from '../features/studio-shell/StudioInspector.js';
import { StudioDrawerItem, StudioNavigator } from '../features/studio-shell/StudioNavigator.js';
import { STUDIO_DICTIONARY } from '../features/studio-shell/studioDictionary.js';

interface StudioPageProps {
  onOpenPreview: () => void;
}

export const StudioPage: React.FC<StudioPageProps> = ({ onOpenPreview }) => {
  const initialProjectBundle = useMemo(() => loadStudioProjects(), []);
  const initialDoc = useMemo(
    () =>
      initialProjectBundle.projects.find((p) => p.id === initialProjectBundle.activeId)?.document ??
      initialProjectBundle.projects[0]!.document,
    [initialProjectBundle],
  );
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
  const [customBricks, setCustomBricks] = useState<CustomBrickSpec[]>(() => loadCachedCustomBricks());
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
  const [activeNavigatorTab, setActiveNavigatorTab] = useState<StudioNavigatorTab>('blocks');
  const [aiChatFocusSignal, setAiChatFocusSignal] = useState(0);
  const [blockSearchFocusSignal, setBlockSearchFocusSignal] = useState(0);
  const [puckVersionKey, setPuckVersionKey] = useState(0);
  const [puckDataForMount, setPuckDataForMount] = useState(() => pageDocumentToPuckData(initialDoc));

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

  useEffect(() => {
    const onBeforeUnload = () => {
      if (pendingDocToPersistRef.current) {
        flushPersistNow(pendingDocToPersistRef.current);
      }
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => {
      window.removeEventListener('beforeunload', onBeforeUnload);
      if (pendingDocToPersistRef.current) {
        flushPersistNow(pendingDocToPersistRef.current);
      }
    };
  }, [flushPersistNow]);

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

  // Global Spotlight Block Search shortcut (⌘K / Ctrl+K)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && !e.altKey && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setActiveNavigatorTab('blocks');
        setBlockSearchFocusSignal((n) => n + 1);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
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
      // Dispatch directly into Puck so inserting a custom brick preserves Undo/Redo history!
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
    setActiveNavigatorTab('ai');
    setAiChatFocusSignal((n) => n + 1);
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
      const target = projects.find((p) => p.id === projectId);
      if (!target) return;
      if (pendingDocToPersistRef.current) {
        flushPersistNow(pendingDocToPersistRef.current);
      }
      activeProjectIdRef.current = projectId;
      setActiveProjectId(projectId);
      saveProjectState(projectsRef.current, projectId, target.document);
      loadDocumentIntoStudio(target.document, { remountCanvas: true });
      void hydrateDocumentBlobsFromIndexedDb(target.document).then((hydrated) => {
        if (hydrated !== target.document && activeProjectIdRef.current === projectId) {
          loadDocumentIntoStudio(hydrated, { remountCanvas: true });
        }
      });
    },
    [flushPersistNow, loadDocumentIntoStudio, projects],
  );

  const handleCreateProjectFromTemplate = useCallback(
    (templateId: string) => {
      const created = createProjectRecord(templateId);
      const nextList = [created, ...projects];
      activeProjectIdRef.current = created.id;
      setActiveProjectId(created.id);
      setProjects(saveProjectState(nextList, created.id, created.document));
      loadDocumentIntoStudio(created.document, { remountCanvas: true });
    },
    [loadDocumentIntoStudio, projects],
  );

  const handleDuplicateProject = useCallback(
    (projectId: string) => {
      const source = projects.find((p) => p.id === projectId);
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
      };
      const nextList = [copy, ...projects];
      setProjects(saveProjectState(nextList, activeProjectIdRef.current));
    },
    [projects],
  );

  const handleRenameProject = useCallback(
    (projectId: string, nextName: string) => {
      const nextList = projects.map((p) =>
        p.id === projectId
          ? { ...p, name: nextName, updatedAt: new Date().toISOString(), document: { ...p.document, title: nextName } }
          : p,
      );
      setProjects(saveProjectState(nextList, activeProjectIdRef.current));
      if (projectId === activeProjectIdRef.current) {
        const updated = { ...currentDocRef.current, title: nextName };
        loadDocumentIntoStudio(updated, { remountCanvas: false });
      }
    },
    [loadDocumentIntoStudio, projects],
  );

  const handleDeleteProject = useCallback(
    (projectId: string) => {
      if (projects.length <= 1) return;
      const nextList = projects.filter((p) => p.id !== projectId);
      let nextActive = activeProjectIdRef.current;
      let nextDoc: PageDocument | undefined;
      if (projectId === nextActive) {
        nextActive = nextList[0]!.id;
        nextDoc = nextList[0]!.document;
        activeProjectIdRef.current = nextActive;
        setActiveProjectId(nextActive);
        loadDocumentIntoStudio(nextDoc, { remountCanvas: true });
      }
      setProjects(saveProjectState(nextList, nextActive, nextDoc));
    },
    [loadDocumentIntoStudio, projects],
  );

  const handleImportProjectDocument = useCallback(
    (doc: PageDocument) => {
      const now = new Date().toISOString();
      const created: StudioProjectRecord = {
        id: `proj_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`,
        name: doc.title || '导入活动页',
        createdAt: now,
        updatedAt: now,
        document: doc,
      };
      const nextList = [created, ...projects];
      activeProjectIdRef.current = created.id;
      setActiveProjectId(created.id);
      setProjects(saveProjectState(nextList, created.id, doc));
      loadDocumentIntoStudio(doc, { remountCanvas: true });
    },
    [loadDocumentIntoStudio, projects],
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

  // Unified macOS 3-pane Navigator plugin (using Puck's legacy-side-bar slot hides the redundant 68px nav rail on desktop)
  // while keeping the mobile AI plugin accessible on compact screens.
  const studioPlugins: Plugin[] = useMemo(
    () => [
      {
        name: 'legacy-side-bar',
        label: '导航器',
        render: () => <StudioNavigator />,
      },
      {
        name: 'brick-ai-agent',
        label: 'AI 助手',
        icon: <Sparkles className="h-4 w-4" />,
        render: () => <AgentChatPanel />,
      },
    ],
    [],
  );

  const componentBoundCount = useMemo(() => {
    let count = 0;
    walkPageBlocks(currentDoc, (b) => {
      if ((b.props as any)?.apiBinding?.enabled) count += 1;
    });
    return count;
  }, [currentDoc]);

  const studioCtx = useMemo(
    () => ({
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
      activeNavigatorTab,
      onActiveNavigatorTabChange: setActiveNavigatorTab,
      aiChatFocusSignal,
      onAskAiForSelection: handleAskAiForSelection,
      blockSearchFocusSignal,
    }),
    [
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
      currentDoc.blocks.length,
      componentBoundCount,
      activeNavigatorTab,
      aiChatFocusSignal,
      handleAskAiForSelection,
      blockSearchFocusSignal,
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
      header: () => <StudioHeader />,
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
    }),
    [],
  );

  return (
    <StudioContext.Provider value={studioCtx}>
      <StudioApiBridgeContext.Provider value={apiBridgeValue}>
        <div className="h-screen w-screen overflow-hidden bg-[#ebebf0]">
          <Puck
            key={puckVersionKey}
            config={puckConfig as any}
            data={puckDataForMount as any}
            ui={{ leftSideBarWidth: 274, rightSideBarWidth: 308 }}
            onChange={handlePuckChange}
            plugins={studioPlugins}
            dictionary={STUDIO_DICTIONARY}
            viewports={[
              { width: 375, height: 'auto', label: '手机 H5 (375px)', icon: 'Smartphone' },
              { width: 768, height: 'auto', label: '平板 (768px)', icon: 'Tablet' },
              { width: 1280, height: 'auto', label: '桌面 PC (1280px)', icon: 'Monitor' },
            ]}
            headerTitle="Brick Studio"
            headerPath={brandTheme.brandName}
            overrides={puckOverrides}
          />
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
