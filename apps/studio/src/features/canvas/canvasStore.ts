import { create } from 'zustand';
import type { AgentGenerationScope, BrickNode } from '@brick/spec';
import type {
  ProjectArtboardPositions,
  ProjectCanvasLayout,
  ProjectViewportPreset,
} from '../projects/projectStore.js';
import {
  loadWorkspacePrefs,
  updateWorkspaceUiPrefs,
  VIEWPORT_PRESET_WIDTH,
} from './workspacePrefs.js';

export type CanvasRailPanel = 'pages' | 'blocks' | 'outline' | 'theme' | 'assets' | null;
export type CanvasViewportPreset = ProjectViewportPreset;
export type CanvasToolMode = 'select' | 'hand';
export type AiDockExpandedView = 'none' | 'history' | 'workflow' | 'templates';
export type CanvasToastTone = 'info' | 'success' | 'warning' | 'error';

export interface CanvasToastAction {
  label: string;
  onAction: () => void;
}

export interface CanvasToastState {
  id: number;
  message: string;
  tone?: CanvasToastTone;
  action?: CanvasToastAction;
  durationMs?: number;
}

export interface LiveCameraState {
  projectId: string;
  x: number;
  y: number;
  zoom: number;
}

export { VIEWPORT_PRESET_WIDTH };

export const ARTBOARD_MIN_WIDTH = 320;
export const ARTBOARD_MAX_WIDTH = 1920;

export function clampArtboardWidth(width: number): number {
  if (!Number.isFinite(width)) return 1280;
  return Math.round(Math.min(ARTBOARD_MAX_WIDTH, Math.max(ARTBOARD_MIN_WIDTH, width)));
}

export function resolveEffectiveArtboardWidth(
  preset: CanvasViewportPreset,
  customWidth: number | null,
): number {
  return customWidth !== null ? clampArtboardWidth(customWidth) : VIEWPORT_PRESET_WIDTH[preset];
}

const initialWorkspacePrefs = loadWorkspacePrefs();

interface StudioCanvasState {
  activeProjectId: string;
  viewportPreset: CanvasViewportPreset;
  customArtboardWidth: number | null;
  dualArtboard: boolean;
  artboardPositions: ProjectArtboardPositions;
  layoutHydrationSeq: number;
  appliedHydrationSeq: number;
  liveCamera: LiveCameraState | null;
  canvasTool: CanvasToolMode;
  isSpacePressed: boolean;
  isCanvasPanning: boolean;
  zoomPercent: number;
  showMiniMap: boolean;
  showRouteEdges: boolean;
  wireMode: boolean;
  activeRailPanel: CanvasRailPanel;
  inspectorPinned: boolean;
  commandPaletteOpen: boolean;
  aiDockView: AiDockExpandedView;
  aiFocusSeq: number;
  aiRunRequest: {
    seq: number;
    prompt: string;
    generationScope?: AgentGenerationScope;
    mode?: 'auto' | 'build' | 'patch';
  } | null;
  primaryArtboardHeight: number;
  fitViewSeq: number;
  resetLayoutSeq: number;
  tidyLayoutRequest: { seq: number; mode: 'horizontal' | 'grid' } | null;
  zoomCommand: { seq: number; kind: 'in' | 'out' | 'reset' } | null;
  focusBlockRequest: { seq: number; blockId: string } | null;
  focusPageRequest: { seq: number; pageId: string } | null;
  renamePageRequest: { seq: number; pageId: string } | null;
  middlePanRequest: { seq: number; clientX: number; clientY: number } | null;
  copiedBlock: BrickNode | null;
  selectedPageIds: string[];
  lockedPageIds: Record<string, boolean>;
  recentlyCreatedPageIds: Record<string, number>;
  canvasToast: CanvasToastState | null;

  hydrateProjectCanvasState: (projectId: string, layout?: ProjectCanvasLayout) => void;
  markHydrationApplied: (seq: number) => void;
  setLiveCamera: (camera: LiveCameraState | null) => void;
  setArtboardPositions: (positions: ProjectArtboardPositions) => void;
  setViewportPreset: (preset: CanvasViewportPreset) => void;
  setCustomArtboardWidth: (width: number | null) => void;
  setDualArtboard: (enabled: boolean) => void;
  toggleDualArtboard: () => void;
  setCanvasTool: (tool: CanvasToolMode) => void;
  setIsSpacePressed: (pressed: boolean) => void;
  setIsCanvasPanning: (panning: boolean) => void;
  setZoomPercent: (percent: number) => void;
  setShowMiniMap: (show: boolean) => void;
  toggleMiniMap: () => void;
  setShowRouteEdges: (show: boolean) => void;
  toggleRouteEdges: () => void;
  setWireMode: (enabled: boolean) => void;
  toggleWireMode: () => void;
  setActiveRailPanel: (panel: CanvasRailPanel) => void;
  toggleRailPanel: (panel: Exclude<CanvasRailPanel, null>) => void;
  setInspectorPinned: (pinned: boolean) => void;
  toggleInspectorPinned: () => void;
  setCommandPaletteOpen: (open: boolean) => void;
  setAiDockView: (view: AiDockExpandedView) => void;
  toggleAiDockView: (view: Exclude<AiDockExpandedView, 'none'>) => void;
  requestAiFocus: () => void;
  requestAiRun: (payload: {
    prompt: string;
    generationScope?: AgentGenerationScope;
    mode?: 'auto' | 'build' | 'patch';
  }) => void;
  setPrimaryArtboardHeight: (height: number) => void;
  requestFitView: () => void;
  requestResetLayout: () => void;
  requestTidyLayout: (mode: 'horizontal' | 'grid') => void;
  requestZoom: (kind: 'in' | 'out' | 'reset') => void;
  requestFocusBlock: (blockId: string) => void;
  requestFocusPage: (pageId: string) => void;
  requestRenamePage: (pageId: string) => void;
  requestMiddlePan: (clientX: number, clientY: number) => void;
  setCopiedBlock: (block: BrickNode | null) => void;
  setSelectedPageIds: (ids: string[]) => void;
  toggleSelectedPageId: (pageId: string) => void;
  togglePageLock: (pageId: string) => void;
  markPageRecentlyCreated: (pageId: string) => void;
  clearRecentlyCreatedPage: (pageId: string) => void;
  showCanvasToast: (
    message: string,
    options?: {
      tone?: CanvasToastTone;
      action?: CanvasToastAction;
      durationMs?: number;
    },
  ) => void;
  clearCanvasToast: () => void;
  closeTransientOverlays: () => void;
}

export const useCanvasStore = create<StudioCanvasState>((set) => ({
  activeProjectId: '',
  viewportPreset: 'pc',
  customArtboardWidth: null,
  dualArtboard: false,
  artboardPositions: { primary: { x: 0, y: 0 }, companion: null },
  layoutHydrationSeq: 0,
  appliedHydrationSeq: 0,
  liveCamera: null,
  canvasTool: 'select',
  isSpacePressed: false,
  isCanvasPanning: false,
  zoomPercent: 78,
  showMiniMap: initialWorkspacePrefs.showMiniMap,
  showRouteEdges: true,
  wireMode: false,
  activeRailPanel: null,
  inspectorPinned: initialWorkspacePrefs.inspectorPinned,
  commandPaletteOpen: false,
  aiDockView: 'none',
  aiFocusSeq: 0,
  aiRunRequest: null,
  primaryArtboardHeight: 880,
  fitViewSeq: 0,
  resetLayoutSeq: 0,
  tidyLayoutRequest: null,
  zoomCommand: null,
  focusBlockRequest: null,
  focusPageRequest: null,
  renamePageRequest: null,
  middlePanRequest: null,
  copiedBlock: null,
  selectedPageIds: [],
  lockedPageIds: {},
  recentlyCreatedPageIds: {},
  canvasToast: null,

  hydrateProjectCanvasState: (projectId, layout) =>
    set((s) => ({
      activeProjectId: projectId,
      viewportPreset: layout?.viewportPreset ?? 'pc',
      customArtboardWidth:
        typeof layout?.customWidth === 'number' ? clampArtboardWidth(layout.customWidth) : null,
      dualArtboard: layout?.dualArtboard ?? false,
      artboardPositions: layout?.positions
        ? {
            primary: { ...layout.positions.primary },
            companion: layout.positions.companion ? { ...layout.positions.companion } : null,
          }
        : { primary: { x: 0, y: 0 }, companion: null },
      primaryArtboardHeight: s.activeProjectId === projectId ? s.primaryArtboardHeight : 880,
      liveCamera: s.activeProjectId === projectId ? s.liveCamera : null,
      layoutHydrationSeq: s.layoutHydrationSeq + 1,
    })),
  markHydrationApplied: (appliedHydrationSeq) => set({ appliedHydrationSeq }),
  setLiveCamera: (liveCamera) => set({ liveCamera }),
  setArtboardPositions: (artboardPositions) => set({ artboardPositions }),
  setViewportPreset: (viewportPreset) => set({ viewportPreset, customArtboardWidth: null }),
  setCustomArtboardWidth: (width) =>
    set({ customArtboardWidth: width === null ? null : clampArtboardWidth(width) }),
  setDualArtboard: (dualArtboard) => set({ dualArtboard }),
  toggleDualArtboard: () => set((s) => ({ dualArtboard: !s.dualArtboard })),
  setCanvasTool: (canvasTool) => set({ canvasTool }),
  setIsSpacePressed: (isSpacePressed) => set({ isSpacePressed }),
  setIsCanvasPanning: (isCanvasPanning) => set({ isCanvasPanning }),
  setZoomPercent: (zoomPercent) =>
    set((s) => (s.zoomPercent === zoomPercent ? s : { zoomPercent })),
  setShowMiniMap: (showMiniMap) => {
    updateWorkspaceUiPrefs({ showMiniMap });
    set({ showMiniMap });
  },
  toggleMiniMap: () =>
    set((s) => {
      const next = !s.showMiniMap;
      updateWorkspaceUiPrefs({ showMiniMap: next });
      return { showMiniMap: next };
    }),
  setShowRouteEdges: (showRouteEdges) => set({ showRouteEdges }),
  toggleRouteEdges: () => set((s) => ({ showRouteEdges: !s.showRouteEdges })),
  setWireMode: (wireMode) =>
    set((s) => ({
      wireMode,
      showRouteEdges: wireMode ? true : s.showRouteEdges,
    })),
  toggleWireMode: () =>
    set((s) => {
      const next = !s.wireMode;
      return {
        wireMode: next,
        showRouteEdges: next ? true : s.showRouteEdges,
      };
    }),
  setActiveRailPanel: (activeRailPanel) => set({ activeRailPanel }),
  toggleRailPanel: (panel) =>
    set((s) => ({ activeRailPanel: s.activeRailPanel === panel ? null : panel })),
  setInspectorPinned: (inspectorPinned) => {
    updateWorkspaceUiPrefs({ inspectorPinned });
    set({ inspectorPinned });
  },
  toggleInspectorPinned: () =>
    set((s) => {
      const next = !s.inspectorPinned;
      updateWorkspaceUiPrefs({ inspectorPinned: next });
      return { inspectorPinned: next };
    }),
  setCommandPaletteOpen: (commandPaletteOpen) => set({ commandPaletteOpen }),
  setAiDockView: (aiDockView) => set({ aiDockView }),
  toggleAiDockView: (view) =>
    set((s) => ({ aiDockView: s.aiDockView === view ? 'none' : view })),
  requestAiFocus: () =>
    set((s) => ({
      aiFocusSeq: s.aiFocusSeq + 1,
      aiDockView: s.aiDockView === 'workflow' ? 'none' : s.aiDockView,
    })),
  requestAiRun: (payload) =>
    set((s) => ({
      aiRunRequest: {
        seq: (s.aiRunRequest?.seq ?? 0) + 1,
        prompt: payload.prompt,
        generationScope: payload.generationScope,
        mode: payload.mode,
      },
      aiDockView: 'none',
    })),
  setPrimaryArtboardHeight: (primaryArtboardHeight) =>
    set((s) =>
      Math.abs(s.primaryArtboardHeight - primaryArtboardHeight) > 2
        ? { primaryArtboardHeight }
        : s,
    ),
  requestFitView: () => set((s) => ({ fitViewSeq: s.fitViewSeq + 1 })),
  requestResetLayout: () => set((s) => ({ resetLayoutSeq: s.resetLayoutSeq + 1 })),
  requestTidyLayout: (mode) =>
    set((s) => ({ tidyLayoutRequest: { seq: (s.tidyLayoutRequest?.seq ?? 0) + 1, mode } })),
  requestZoom: (kind) =>
    set((s) => ({ zoomCommand: { seq: (s.zoomCommand?.seq ?? 0) + 1, kind } })),
  requestFocusBlock: (blockId) =>
    set((s) => ({
      focusBlockRequest: { seq: (s.focusBlockRequest?.seq ?? 0) + 1, blockId },
    })),
  requestFocusPage: (pageId) =>
    set((s) => ({
      focusPageRequest: { seq: (s.focusPageRequest?.seq ?? 0) + 1, pageId },
    })),
  requestRenamePage: (pageId) =>
    set((s) => ({
      renamePageRequest: { seq: (s.renamePageRequest?.seq ?? 0) + 1, pageId },
    })),
  requestMiddlePan: (clientX, clientY) =>
    set((s) => ({
      middlePanRequest: { seq: (s.middlePanRequest?.seq ?? 0) + 1, clientX, clientY },
      isCanvasPanning: true,
    })),
  setCopiedBlock: (copiedBlock) => set({ copiedBlock }),
  setSelectedPageIds: (selectedPageIds) => set({ selectedPageIds }),
  toggleSelectedPageId: (pageId) =>
    set((s) => ({
      selectedPageIds: s.selectedPageIds.includes(pageId)
        ? s.selectedPageIds.filter((id) => id !== pageId)
        : [...s.selectedPageIds, pageId],
    })),
  togglePageLock: (pageId) =>
    set((s) => ({
      lockedPageIds: {
        ...s.lockedPageIds,
        [pageId]: !s.lockedPageIds[pageId],
      },
    })),
  markPageRecentlyCreated: (pageId) =>
    set((s) => ({
      recentlyCreatedPageIds: {
        ...s.recentlyCreatedPageIds,
        [pageId]: Date.now(),
      },
    })),
  clearRecentlyCreatedPage: (pageId) =>
    set((s) => {
      if (!(pageId in s.recentlyCreatedPageIds)) return s;
      const { [pageId]: _drop, ...rest } = s.recentlyCreatedPageIds;
      return { recentlyCreatedPageIds: rest };
    }),
  showCanvasToast: (message, options) =>
    set({
      canvasToast: {
        id: Date.now() + Math.floor(Math.random() * 100),
        message,
        tone: options?.tone ?? 'info',
        action: options?.action,
        durationMs: options?.durationMs,
      },
    }),
  clearCanvasToast: () => set({ canvasToast: null }),
  closeTransientOverlays: () =>
    set({ activeRailPanel: null, aiDockView: 'none', commandPaletteOpen: false }),
}));
