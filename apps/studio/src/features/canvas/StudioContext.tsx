import { createContext, useContext } from 'react';
import type {
  BrandThemeTokens,
  CustomBrickSpec,
  GoogleApiResponse,
  MerchantLink,
  PageApiConfig,
  UploadedAsset,
} from '@brick/spec';

export type StudioNavigatorTab = 'blocks' | 'outline' | 'ai';

export interface StudioContextValue {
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
  onOpenExternalPackages: () => void;
  onOpenApiConfig: () => void;
  onOpenProjects: () => void;
  onOpenPreview: () => void;
  onOpenPublish: () => void;
  onOpenShortcuts: () => void;
  onExportHtml: () => void;
  onExportZip: () => void;
  exportingZip: boolean;
  lastSavedAt: number;
  saveError: string | null;
  projectCount: number;
  canvasPreviewMode: 'edit' | 'interactive';
  onCanvasPreviewModeChange: (mode: 'edit' | 'interactive') => void;
  registerPuckDispatch: (dispatch: ((action: any) => void) | null) => void;
  blockCount: number;
  componentBoundCount: number;
  activeNavigatorTab: StudioNavigatorTab;
  onActiveNavigatorTabChange: (tab: StudioNavigatorTab) => void;
  aiChatFocusSignal: number;
  onAskAiForSelection: () => void;
  blockSearchFocusSignal: number;
}

export const StudioContext = createContext<StudioContextValue | null>(null);

export function useStudioContext(): StudioContextValue {
  const ctx = useContext(StudioContext);
  if (!ctx) {
    throw new Error('useStudioContext must be used within StudioContext.Provider');
  }
  return ctx;
}
