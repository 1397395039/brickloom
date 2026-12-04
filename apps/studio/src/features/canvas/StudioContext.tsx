import { createContext, useContext } from 'react';
import type {
  BrandThemeTokens,
  BrickLinkTarget,
  CustomBrickSpec,
  GoogleApiResponse,
  MerchantLink,
  PageApiConfig,
  PageDocument,
  SiteDocument,
  SitePage,
  SitePageSummary,
  UploadedAsset,
} from '@brick/spec';
import type { SubPagePresetId } from '../projects/projectStore.js';

export interface StudioContextValue {
  site: SiteDocument;
  activePageId: string;
  activePage: SitePage;
  sitePages: SitePageSummary[];
  onSelectPage: (pageId: string) => void;
  onCreatePage: (preset?: SubPagePresetId) => void;
  onDuplicatePage: (pageId: string, positionOverride?: { x: number; y: number }) => void;
  onUpdatePageMeta: (pageId: string, patch: { title?: string; slug?: string }) => void;
  onSetHomePage: (pageId: string) => void;
  onDeletePage: (pageId: string) => void;
  onUpdatePagePositions: (positions: Record<string, { x: number; y: number }>) => void;
  onUpdateBlockLink: (pageId: string, blockId: string, fieldPath: string, nextUrl: string) => void;
  onReplaceSite: (
    nextSite: SiteDocument,
    nextActivePageId?: string,
    options?: { remountCanvas?: boolean; persist?: boolean },
  ) => void;
  onNavigateLink: (target: BrickLinkTarget, rawHref: string) => void;
  canGoBackInCanvas: boolean;
  onCanvasGoBack: () => void;
  onSiteUndo: () => boolean;
  onSiteRedo: () => boolean;
  currentDoc: PageDocument;
  brandTheme: BrandThemeTokens;
  onBrandThemeChange: (next: BrandThemeTokens) => void;
  uploadedAssets: UploadedAsset[];
  onUploadedAssetsChange: (next: UploadedAsset[]) => void;
  merchantLinks: MerchantLink[];
  onMerchantLinksChange: (next: MerchantLink[]) => void;
  customBricks: CustomBrickSpec[];
  onCustomBricksChange: (next: CustomBrickSpec[]) => void;
  onCustomBrickCreated: (spec: CustomBrickSpec) => void;
  pageDataSource: PageApiConfig;
  liveApiResponse: GoogleApiResponse | null;
  onPageDataSourceChange: (next: PageApiConfig, latestResponse?: GoogleApiResponse | null) => void;
  onOpenBrickWorkbench: () => void;
  onOpenMarketplace: () => void;
  onOpenExternalPackages: () => void;
  onOpenApiConfig: () => void;
  onOpenProjects: () => void;
  onOpenPreview: () => void;
  onOpenPublish: () => void;
  onOpenShortcuts: () => void;
  onOpenAdminAuth: () => void;
  onExportHtml: () => void;
  onExportZip: () => void;
  exportingZip: boolean;
  lastSavedAt: number;
  saveError: string | null;
  onRetrySave: () => void;
  onSelectBlockById: (pageId: string, blockId: string) => void;
  projectCount: number;
  canvasPreviewMode: 'edit' | 'interactive';
  onCanvasPreviewModeChange: (mode: 'edit' | 'interactive') => void;
  registerPuckDispatch: (dispatch: ((action: any) => void) | null) => void;
  blockCount: number;
  componentBoundCount: number;
  onAskAiForSelection: () => void;
}

export const StudioContext = createContext<StudioContextValue | null>(null);

export function useStudioContext(): StudioContextValue {
  const ctx = useContext(StudioContext);
  if (!ctx) {
    throw new Error('useStudioContext must be used within StudioContext.Provider');
  }
  return ctx;
}
