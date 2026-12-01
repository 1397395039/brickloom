import { create } from 'zustand';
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

export { VIEWPORT_PRESET_WIDTH };

const initialWorkspacePrefs = loadWorkspacePrefs();

interface StudioCanvasState {
  activeProjectId: string;
  viewportPreset: CanvasViewportPreset;
  dualArtboard: boolean;
  artboardPositions: ProjectArtboardPositions;
  layoutHydrationSeq: number;
  canvasTool: CanvasToolMode;
  isSpacePressed: boolean;
  isCanvasPanning: boolean;
  zoomPercent: number;
  showMiniMap: boolean;
  showRouteEdges: boolean;
  activeRailPanel: CanvasRailPanel;
  inspectorPinned: boolean;
  commandPaletteOpen: boolean;
  aiDockView: AiDockExpandedView;
  aiFocusSeq: number;
  primaryArtboardHeight: number;
  fitViewSeq: number;
  resetLayoutSeq: number;
  zoomCommand: { seq: number; kind: 'in' | 'out' | 'reset' } | null;
  focusBlockRequest: { seq: number; blockId: string } | null;
  middlePanRequest: { seq: number; clientX: number; clientY: number } | null;

  hydrateProjectCanvasState: (projectId: string, layout?: ProjectCanvasLayout) => void;
  setArtboardPositions: (positions: ProjectArtboardPositions) => void;
  setViewportPreset: (preset: CanvasViewportPreset) => void;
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
  setActiveRailPanel: (panel: CanvasRailPanel) => void;
  toggleRailPanel: (panel: Exclude<CanvasRailPanel, null>) => void;
  setInspectorPinned: (pinned: boolean) => void;
  toggleInspectorPinned: () => void;
  setCommandPaletteOpen: (open: boolean) => void;
  setAiDockView: (view: AiDockExpandedView) => void;
  toggleAiDockView: (view: Exclude<AiDockExpandedView, 'none'>) => void;
  requestAiFocus: () => void;
  setPrimaryArtboardHeight: (height: number) => void;
  requestFitView: () => void;
  requestResetLayout: () => void;
  requestZoom: (kind: 'in' | 'out' | 'reset') => void;
  requestFocusBlock: (blockId: string) => void;
  requestMiddlePan: (clientX: number, clientY: number) => void;
  closeTransientOverlays: () => void;
}

export const useCanvasStore = create<StudioCanvasState>((set) => ({
  activeProjectId: '',
  viewportPreset: 'pc',
  dualArtboard: false,
  artboardPositions: { primary: { x: 0, y: 0 }, companion: null },
  layoutHydrationSeq: 0,
  canvasTool: 'select',
  isSpacePressed: false,
  isCanvasPanning: false,
  zoomPercent: 78,
  showMiniMap: initialWorkspacePrefs.showMiniMap,
  showRouteEdges: true,
  activeRailPanel: null,
  inspectorPinned: initialWorkspacePrefs.inspectorPinned,
  commandPaletteOpen: false,
  aiDockView: 'none',
  aiFocusSeq: 0,
  primaryArtboardHeight: 880,
  fitViewSeq: 0,
  resetLayoutSeq: 0,
  zoomCommand: null,
  focusBlockRequest: null,
  middlePanRequest: null,

  hydrateProjectCanvasState: (projectId, layout) =>
    set((s) => ({
      activeProjectId: projectId,
      viewportPreset: layout?.viewportPreset ?? 'pc',
      dualArtboard: layout?.dualArtboard ?? false,
      artboardPositions: layout?.positions
        ? {
            primary: { ...layout.positions.primary },
            companion: layout.positions.companion ? { ...layout.positions.companion } : null,
          }
        : { primary: { x: 0, y: 0 }, companion: null },
      primaryArtboardHeight: s.activeProjectId === projectId ? s.primaryArtboardHeight : 880,
      layoutHydrationSeq: s.layoutHydrationSeq + 1,
    })),
  setArtboardPositions: (artboardPositions) => set({ artboardPositions }),
  setViewportPreset: (viewportPreset) => set({ viewportPreset }),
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
  setPrimaryArtboardHeight: (primaryArtboardHeight) =>
    set((s) =>
      Math.abs(s.primaryArtboardHeight - primaryArtboardHeight) > 2
        ? { primaryArtboardHeight }
        : s,
    ),
  requestFitView: () => set((s) => ({ fitViewSeq: s.fitViewSeq + 1 })),
  requestResetLayout: () => set((s) => ({ resetLayoutSeq: s.resetLayoutSeq + 1 })),
  requestZoom: (kind) =>
    set((s) => ({ zoomCommand: { seq: (s.zoomCommand?.seq ?? 0) + 1, kind } })),
  requestFocusBlock: (blockId) =>
    set((s) => ({
      focusBlockRequest: { seq: (s.focusBlockRequest?.seq ?? 0) + 1, blockId },
    })),
  requestMiddlePan: (clientX, clientY) =>
    set((s) => ({
      middlePanRequest: { seq: (s.middlePanRequest?.seq ?? 0) + 1, clientX, clientY },
      isCanvasPanning: true,
    })),
  closeTransientOverlays: () =>
    set({ activeRailPanel: null, aiDockView: 'none', commandPaletteOpen: false }),
}));
