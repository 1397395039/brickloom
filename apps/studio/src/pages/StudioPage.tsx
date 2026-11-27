import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Puck, type Plugin } from '@puckeditor/core';
import { Sparkles } from 'lucide-react';
import { buildPuckConfig, StudioApiBridgeContext } from '@brick/bricks';
import {
  createDefaultPageApiConfig,
  pageDocumentToPuckData,
  puckDataToPageDocument,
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
import { StudioContext, type StudioNavigatorTab } from '../features/canvas/StudioContext.js';
import {
  loadCachedCustomBricks,
  loadSavedPageDocument,
  saveCachedCustomBricks,
  savePageDocument,
} from '../features/canvas/storage.js';
import { CustomBrickWorkbench } from '../features/custom-bricks/CustomBrickWorkbench.js';
import { PageApiConfigModal } from '../features/data-source/PageApiConfigModal.js';
import { downloadStandaloneHtml, downloadViteProjectZip } from '../features/exporter/exporters.js';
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
  const initialDoc = useMemo(() => loadSavedPageDocument(), []);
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
  const [apiModalOpen, setApiModalOpen] = useState(false);
  const [publishModalOpen, setPublishModalOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [exportingZip, setExportingZip] = useState(false);
  const [lastSavedAt, setLastSavedAt] = useState(0);
  const [activeNavigatorTab, setActiveNavigatorTab] = useState<StudioNavigatorTab>('blocks');
  const [aiChatFocusSignal, setAiChatFocusSignal] = useState(0);
  const [blockSearchFocusSignal, setBlockSearchFocusSignal] = useState(0);
  const [puckVersionKey, setPuckVersionKey] = useState(0);
  const [puckDataForMount, setPuckDataForMount] = useState(() => pageDocumentToPuckData(initialDoc));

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
        editMode: true,
      }),
    [brandTheme, customBricks, pageDataSource, liveApiResponse],
  );

  const handlePuckChange = (nextData: any) => {
    const synced = puckDataToPageDocument(nextData as PuckCompatibleData, {
      theme: brandTheme,
      assets: uploadedAssets,
      links: merchantLinks,
      dataSource: pageDataSource,
    });
    setCurrentDoc(synced);
    savePageDocument(synced);
    setLastSavedAt(Date.now());
  };

  const handleBrandThemeChange = useCallback((nextTheme: BrandThemeTokens) => {
    setBrandTheme(nextTheme);
    setCurrentDoc((prev) => {
      const updated = { ...prev, theme: nextTheme };
      savePageDocument(updated);
      return updated;
    });
    setLastSavedAt(Date.now());
  }, []);

  const handleAssetsChange = useCallback((nextAssets: UploadedAsset[]) => {
    setUploadedAssets(nextAssets);
    setCurrentDoc((prev) => {
      const updated = { ...prev, assets: nextAssets };
      savePageDocument(updated);
      return updated;
    });
    setLastSavedAt(Date.now());
  }, []);

  const handleLinksChange = useCallback((nextLinks: MerchantLink[]) => {
    setMerchantLinks(nextLinks);
    setCurrentDoc((prev) => {
      const updated = { ...prev, links: nextLinks };
      savePageDocument(updated);
      return updated;
    });
    setLastSavedAt(Date.now());
  }, []);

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

  const handleInsertCustomBrick = useCallback((spec: CustomBrickSpec) => {
    setCurrentDoc((prev) => {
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
      savePageDocument(updated);
      setPuckDataForMount(pageDocumentToPuckData(updated));
      return updated;
    });
    setLastSavedAt(Date.now());
    setPuckVersionKey((k) => k + 1);
  }, []);

  const handleSaveApiConfig = useCallback(
    (nextConfig: PageApiConfig, latestResponse?: GoogleApiResponse | null) => {
      setPageDataSource(nextConfig);
      if (latestResponse !== undefined) {
        setLiveApiResponse(latestResponse);
      }
      setCurrentDoc((prev) => {
        const updated = { ...prev, dataSource: nextConfig };
        savePageDocument(updated);
        return updated;
      });
      setLastSavedAt(Date.now());
    },
    [],
  );

  const openWorkbench = useCallback(() => setWorkbenchOpen(true), []);
  const openApiConfig = useCallback(() => setApiModalOpen(true), []);
  const openShortcuts = useCallback(() => setShortcutsOpen(true), []);
  const openPreview = useCallback(() => {
    savePageDocument(currentDoc);
    onOpenPreview();
  }, [currentDoc, onOpenPreview]);

  const openPublishModal = useCallback(() => {
    savePageDocument(currentDoc);
    setPublishModalOpen(true);
  }, [currentDoc]);

  const handleExportHtml = useCallback(() => {
    downloadStandaloneHtml(currentDoc, customBricks);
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

  const handleRestorePublishedDoc = useCallback((doc: PageDocument) => {
    setBrandTheme(doc.theme);
    setUploadedAssets(doc.assets ?? []);
    setMerchantLinks(doc.links ?? []);
    const ds = doc.dataSource ?? createDefaultPageApiConfig();
    setPageDataSource(ds);
    setLiveApiResponse(ds.fallbackResponse ?? null);
    setCurrentDoc(doc);
    savePageDocument(doc);
    setPuckDataForMount(pageDocumentToPuckData(doc));
    setLastSavedAt(Date.now());
    setPuckVersionKey((k) => k + 1);
  }, []);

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

  const componentBoundCount = useMemo(
    () => currentDoc.blocks.filter((b) => Boolean((b.props as any)?.apiBinding?.enabled)).length,
    [currentDoc.blocks],
  );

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
      onOpenApiConfig: openApiConfig,
      onOpenPreview: openPreview,
      onOpenPublish: openPublishModal,
      onOpenShortcuts: openShortcuts,
      onExportHtml: handleExportHtml,
      onExportZip: () => {
        void handleExportZip();
      },
      exportingZip,
      lastSavedAt,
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
      openApiConfig,
      openPreview,
      openPublishModal,
      openShortcuts,
      handleExportHtml,
      handleExportZip,
      exportingZip,
      lastSavedAt,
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
      onOpenPageApiModal: openApiConfig,
    }),
    [pageDataSource, liveApiResponse, openApiConfig],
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
        open={workbenchOpen}
        onClose={() => setWorkbenchOpen(false)}
        brandTheme={brandTheme}
        customBricks={customBricks}
        onSavedCustomBricks={handleCustomBricksChange}
        onInsertIntoCanvas={handleInsertCustomBrick}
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
    </StudioContext.Provider>
  );
};
