import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createUsePuck } from '@puckeditor/core';
import {
  Background,
  BackgroundVariant,
  MarkerType,
  MiniMap,
  ReactFlow,
  SelectionMode,
  useReactFlow,
  type Edge,
  type EdgeTypes,
  type Node,
  type NodeTypes,
  type OnNodeDrag,
  type OnNodesChange,
  type OnSelectionChangeFunc,
  type Viewport,
} from '@xyflow/react';
import {
  ChevronDown,
  GitBranch,
  Hand,
  LayoutGrid,
  LayoutList,
  Link2,
  Map as MapIcon,
  Maximize2,
  Minus,
  MousePointer2,
  Plus,
} from 'lucide-react';
import { extractSiteRouteEdges, toSitePageSummaries } from '@brick/spec';
import {
  computeArtboardTidyLayout,
  computeSnapAndAlignmentGuides,
  type AlignmentGuide,
  type ArtboardRect,
} from './artboardLayout.js';
import { AlignmentGuidesOverlay } from './AlignmentGuidesOverlay.js';
import { CanvasContextMenu, type ContextMenuState } from './CanvasContextMenu.js';
import {
  resolveEffectiveArtboardWidth,
  useCanvasStore,
  VIEWPORT_PRESET_WIDTH,
} from './canvasStore.js';
import type { ProjectArtboardPositions } from '../projects/projectStore.js';
import { useStudioContext } from './StudioContext.js';
import { useCanvasBlockShortcuts } from './useCanvasBlockShortcuts.js';
import {
  CANVAS_MAX_ZOOM,
  CANVAS_MIN_ZOOM,
  clampCanvasZoom,
  isEditableEventTarget,
} from './useIframeCanvasBridge.js';
import {
  ARTBOARD_GAP,
  clampViewportToArtboardBounds,
  loadWorkspacePrefs,
  saveProjectCamera,
} from './workspacePrefs.js';
import { PrimaryArtboardNode } from './PrimaryArtboardNode.js';
import { CompanionArtboardNode } from './CompanionArtboardNode.js';
import { InactivePageArtboardNode } from './InactivePageArtboardNode.js';
import {
  RouteFlowEdge,
  type DisconnectRouteEdgeDetail,
  type RouteFlowEdgeData,
} from './RouteFlowEdge.js';
import { RouteWiringOverlay, type RouteWireBindPayload } from './RouteWiringOverlay.js';
import { computePreciseRouteEndpoints, useRouteAnchorStore } from './routeAnchors.js';

const usePuckWorkspace = createUsePuck();

const COMPANION_NODE_ID = 'companion-artboard';
const PAGE_ARTBOARD_GAP = ARTBOARD_GAP + 36;

const NODE_TYPES: NodeTypes = {
  primaryArtboard: PrimaryArtboardNode,
  inactivePageArtboard: InactivePageArtboardNode,
  companionArtboard: CompanionArtboardNode,
};

const EDGE_TYPES: EdgeTypes = {
  routeFlow: RouteFlowEdge,
};

const EMPTY_NODE_DATA: Record<string, unknown> = {};
const EMPTY_EDGES: Edge[] = [];
const PRO_OPTIONS = { hideAttribution: true };
const DEFAULT_VIEWPORT: Viewport = { x: 100, y: 78, zoom: 0.78 };
const miniMapNodeColor = (n: Node) => {
  if (n.type === 'primaryArtboard') return '#0071e3';
  if (n.type === 'companionArtboard') return '#34c759';
  return '#64748b';
};

/**
 * Infinite Canvas Workspace powered by @xyflow/react (React Flow v13):
 * - Free pan & cursor-anchored zoom with dot-grid background and optional bird's-eye MiniMap
 * - Primary editable artboard node (Puck.Preview) + optional live synchronized dual-artboard node
 * - Drag artboard title bars to reposition freely; drag empty canvas / Space+drag / middle-mouse to pan
 * - Smart width-first Fit-to-View that keeps the Hero section sharp and front-and-center
 */
export const InfiniteCanvasWorkspace: React.FC = () => {
  const reactFlow = useReactFlow();
  const dispatch = usePuckWorkspace((s) => s.dispatch);
  const selectedItem = usePuckWorkspace((s) => s.selectedItem);
  const {
    site,
    activePageId,
    onSelectPage,
    onCreatePage,
    onDuplicatePage,
    onSetHomePage,
    onDeletePage,
    onUpdatePagePositions,
    onUpdateBlockLink,
    onSiteUndo,
    onSiteRedo,
  } = useStudioContext();

  const {
    copyBlockAtIndex,
    pasteBlockAt,
    duplicateBlockAtIndex,
    moveBlockAtIndex,
    deleteBlockAtIndex,
    handleKeyShortcut,
  } = useCanvasBlockShortcuts();
  const blockCount = usePuckWorkspace((s) => s.appState.data.content?.length ?? 0);

  const activeProjectId = useCanvasStore((s) => s.activeProjectId);
  const viewportPreset = useCanvasStore((s) => s.viewportPreset);
  const customArtboardWidth = useCanvasStore((s) => s.customArtboardWidth);
  const dualArtboard = useCanvasStore((s) => s.dualArtboard);
  const positions = useCanvasStore((s) => s.artboardPositions);
  const setPositions = useCanvasStore((s) => s.setArtboardPositions);
  const layoutHydrationSeq = useCanvasStore((s) => s.layoutHydrationSeq);
  const setLiveCamera = useCanvasStore((s) => s.setLiveCamera);
  const markHydrationApplied = useCanvasStore((s) => s.markHydrationApplied);
  const canvasTool = useCanvasStore((s) => s.canvasTool);
  const setCanvasTool = useCanvasStore((s) => s.setCanvasTool);
  const isSpacePressed = useCanvasStore((s) => s.isSpacePressed);
  const setIsSpacePressed = useCanvasStore((s) => s.setIsSpacePressed);
  const isCanvasPanning = useCanvasStore((s) => s.isCanvasPanning);
  const setIsCanvasPanning = useCanvasStore((s) => s.setIsCanvasPanning);
  const zoomPercent = useCanvasStore((s) => s.zoomPercent);
  const setZoomPercent = useCanvasStore((s) => s.setZoomPercent);
  const showMiniMap = useCanvasStore((s) => s.showMiniMap);
  const toggleMiniMap = useCanvasStore((s) => s.toggleMiniMap);
  const showRouteEdges = useCanvasStore((s) => s.showRouteEdges);
  const setShowRouteEdges = useCanvasStore((s) => s.setShowRouteEdges);
  const toggleRouteEdges = useCanvasStore((s) => s.toggleRouteEdges);
  const wireMode = useCanvasStore((s) => s.wireMode);
  const toggleWireMode = useCanvasStore((s) => s.toggleWireMode);
  const activeRailPanel = useCanvasStore((s) => s.activeRailPanel);
  const inspectorPinned = useCanvasStore((s) => s.inspectorPinned);
  const fitViewSeq = useCanvasStore((s) => s.fitViewSeq);
  const tidyLayoutRequest = useCanvasStore((s) => s.tidyLayoutRequest);
  const zoomCommand = useCanvasStore((s) => s.zoomCommand);
  const focusBlockRequest = useCanvasStore((s) => s.focusBlockRequest);
  const focusPageRequest = useCanvasStore((s) => s.focusPageRequest);
  const middlePanRequest = useCanvasStore((s) => s.middlePanRequest);
  const selectedPageIds = useCanvasStore((s) => s.selectedPageIds);
  const setSelectedPageIds = useCanvasStore((s) => s.setSelectedPageIds);
  const lockedPageIds = useCanvasStore((s) => s.lockedPageIds);
  const togglePageLock = useCanvasStore((s) => s.togglePageLock);
  const copiedBlock = useCanvasStore((s) => s.copiedBlock);
  const showCanvasToast = useCanvasStore((s) => s.showCanvasToast);
  const closeTransientOverlays = useCanvasStore((s) => s.closeTransientOverlays);

  const snapshotsByPageId = useRouteAnchorStore((s) => s.snapshotsByPageId);
  const hoveredEdgeId = useRouteAnchorStore((s) => s.hoveredEdgeId);
  const selectedEdgeId = useRouteAnchorStore((s) => s.selectedEdgeId);
  const setSelectedEdgeId = useRouteAnchorStore((s) => s.setSelectedEdgeId);

  const selectedBlockId = selectedItem?.props?.id ? String(selectedItem.props.id) : null;

  const [initialDefaultViewport] = useState<Viewport>(() => {
    const store = useCanvasStore.getState();
    if (
      store.liveCamera &&
      store.liveCamera.projectId === store.activeProjectId &&
      store.appliedHydrationSeq === store.layoutHydrationSeq
    ) {
      return {
        x: store.liveCamera.x,
        y: store.liveCamera.y,
        zoom: store.liveCamera.zoom,
      };
    }
    return DEFAULT_VIEWPORT;
  });

  const containerRef = useRef<HTMLDivElement | null>(null);
  const rfRef = useRef(reactFlow);
  useEffect(() => {
    rfRef.current = reactFlow;
  }, [reactFlow]);

  const primaryWidth = resolveEffectiveArtboardWidth(viewportPreset, customArtboardWidth);
  const companionPreset: 'h5' | 'pc' = viewportPreset === 'h5' ? 'pc' : 'h5';
  const companionWidth = VIEWPORT_PRESET_WIDTH[companionPreset];

  const [zoomMenuOpen, setZoomMenuOpen] = useState(false);
  const zoomMenuRef = useRef<HTMLDivElement | null>(null);
  const [contextMenu, setContextMenu] = useState<ContextMenuState | null>(null);
  const [alignmentGuides, setAlignmentGuides] = useState<AlignmentGuide[]>([]);
  const altDragOriginRef = useRef<{
    sourcePageId: string;
    originPos: { x: number; y: number };
    lastPos: { x: number; y: number };
  } | null>(null);
  const snapOverridePosRef = useRef<Record<string, { x: number; y: number }>>({});

  useEffect(() => {
    const onCtx = (e: Event) => {
      const detail = (e as CustomEvent<ContextMenuState>).detail;
      if (detail) setContextMenu(detail);
    };
    window.addEventListener('brick:canvas-context-menu', onCtx);
    return () => window.removeEventListener('brick:canvas-context-menu', onCtx);
  }, []);

  const activeProjectIdRef = useRef(activeProjectId);
  const cameraReadyRef = useRef(false);
  const hasManualCameraRef = useRef(false);
  const isProgrammaticFitRef = useRef(false);
  const cameraSaveTimerRef = useRef<number>(0);
  const pendingCameraRef = useRef<{ projectId: string; viewport: Viewport } | null>(null);

  const flushCameraSave = useCallback(() => {
    if (cameraSaveTimerRef.current) {
      window.clearTimeout(cameraSaveTimerRef.current);
      cameraSaveTimerRef.current = 0;
    }
    const pending = pendingCameraRef.current;
    if (!pending) return;
    pendingCameraRef.current = null;
    saveProjectCamera(pending.projectId, {
      ...pending.viewport,
      artboardHeight: useCanvasStore.getState().primaryArtboardHeight,
    });
  }, []);

  const scheduleCameraSave = useCallback(
    (viewport: Viewport) => {
      const pid = activeProjectIdRef.current;
      if (!cameraReadyRef.current || !pid) return;
      setLiveCamera({ projectId: pid, x: viewport.x, y: viewport.y, zoom: viewport.zoom });
      pendingCameraRef.current = { projectId: pid, viewport };
      if (cameraSaveTimerRef.current) {
        window.clearTimeout(cameraSaveTimerRef.current);
      }
      cameraSaveTimerRef.current = window.setTimeout(() => {
        cameraSaveTimerRef.current = 0;
        flushCameraSave();
      }, 280);
    },
    [flushCameraSave, setLiveCamera],
  );

  useEffect(() => {
    if (activeProjectIdRef.current && activeProjectIdRef.current !== activeProjectId) {
      flushCameraSave();
    }
    activeProjectIdRef.current = activeProjectId;
  }, [activeProjectId, flushCameraSave]);

  useEffect(() => {
    window.addEventListener('beforeunload', flushCameraSave);
    return () => {
      window.removeEventListener('beforeunload', flushCameraSave);
      flushCameraSave();
    };
  }, [flushCameraSave]);

  useEffect(() => {
    if (!zoomMenuOpen) return;
    const onOutside = (e: MouseEvent) => {
      if (!zoomMenuRef.current?.contains(e.target as globalThis.Node)) {
        setZoomMenuOpen(false);
      }
    };
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setZoomMenuOpen(false);
    };
    document.addEventListener('mousedown', onOutside);
    window.addEventListener('keydown', onEsc);
    return () => {
      document.removeEventListener('mousedown', onOutside);
      window.removeEventListener('keydown', onEsc);
    };
  }, [zoomMenuOpen]);

  // Track active manual drag-pan (Space+drag, Hand tool, or middle-mouse from iframe)
  const shieldPanRef = useRef<{
    active: boolean;
    startClientX: number;
    startClientY: number;
    originX: number;
    originY: number;
    originZoom: number;
  }>({
    active: false,
    startClientX: 0,
    startClientY: 0,
    originX: 0,
    originY: 0,
    originZoom: 1,
  });

  // Global mousemove/mouseup for shield/middle-mouse panning
  useEffect(() => {
    const onMove = (e: MouseEvent) => {
      const drag = shieldPanRef.current;
      if (!drag.active) return;
      const dx = e.clientX - drag.startClientX;
      const dy = e.clientY - drag.startClientY;
      void rfRef.current.setViewport({
        x: drag.originX + dx,
        y: drag.originY + dy,
        zoom: drag.originZoom,
      });
    };

    const onUp = () => {
      if (!shieldPanRef.current.active) return;
      shieldPanRef.current.active = false;
      setIsCanvasPanning(false);
    };

    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
    return () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
  }, [setIsCanvasPanning]);

  useEffect(() => {
    if (!middlePanRequest) return;
    const vp = rfRef.current.getViewport();
    shieldPanRef.current = {
      active: true,
      startClientX: middlePanRequest.clientX,
      startClientY: middlePanRequest.clientY,
      originX: vp.x,
      originY: vp.y,
      originZoom: vp.zoom,
    };
  }, [middlePanRequest]);

  // Retain React Flow's measured dimensions across controlled `nodes` rebuilds
  // (drag/preset/dual/page toggles) so `adoptUserNodes` never clears `handleBounds`
  // and snaps `.react-flow__node` back to `initialHeight` mid-ResizeObserver frame.
  const [measuredById, setMeasuredById] = useState<
    Record<string, { width?: number; height?: number }>
  >({});

  const pageLayoutPositions = useMemo(() => {
    const map: Record<string, { x: number; y: number }> = {};
    const isSingle = site.pages.length === 1;
    site.pages.forEach((page, idx) => {
      if (isSingle) {
        map[page.id] = page.canvasPosition ?? positions.primary;
      } else {
        map[page.id] = page.canvasPosition ?? {
          x: idx * (primaryWidth + PAGE_ARTBOARD_GAP),
          y: 0,
        };
      }
    });
    return map;
  }, [positions.primary, primaryWidth, site.pages]);

  const activePagePos = pageLayoutPositions[activePageId] ?? positions.primary;

  const pageNodes = useMemo<Node[]>(() => {
    return site.pages.map((page, idx) => {
      const isActive = page.id === activePageId;
      const pos = pageLayoutPositions[page.id] ?? {
        x: idx * (primaryWidth + PAGE_ARTBOARD_GAP),
        y: 0,
      };
      const isLocked = Boolean(lockedPageIds[page.id]);
      return {
        id: page.id,
        type: isActive ? 'primaryArtboard' : 'inactivePageArtboard',
        position: pos,
        initialWidth: primaryWidth,
        initialHeight: isActive ? 916 : 860,
        measured: measuredById[page.id],
        dragHandle: '.brick-artboard-drag-handle',
        draggable: !isLocked,
        selectable: true,
        selected: selectedPageIds.includes(page.id),
        data: isActive ? EMPTY_NODE_DATA : { page },
      };
    });
  }, [activePageId, lockedPageIds, measuredById, pageLayoutPositions, primaryWidth, selectedPageIds, site.pages]);

  const companionNode = useMemo<Node | null>(() => {
    if (!dualArtboard) return null;
    const defaultCompanionPos =
      site.pages.length > 1
        ? { x: activePagePos.x, y: activePagePos.y - 960 }
        : { x: activePagePos.x + primaryWidth + ARTBOARD_GAP, y: activePagePos.y };
    const companionPos = positions.companion ?? defaultCompanionPos;
    return {
      id: COMPANION_NODE_ID,
      type: 'companionArtboard',
      position: companionPos,
      initialWidth: companionWidth,
      initialHeight: 896,
      measured: measuredById[COMPANION_NODE_ID],
      dragHandle: '.brick-artboard-drag-handle',
      selectable: false,
      data: EMPTY_NODE_DATA,
    };
  }, [
    activePagePos.x,
    activePagePos.y,
    companionWidth,
    dualArtboard,
    measuredById,
    positions.companion,
    primaryWidth,
    site.pages.length,
  ]);

  const nodes = useMemo<Node[]>(
    () => (companionNode ? [...pageNodes, companionNode] : pageNodes),
    [companionNode, pageNodes],
  );

  // Prune stale anchor snapshots when pages are removed
  useEffect(() => {
    const validIds = new Set(site.pages.map((p) => p.id));
    const store = useRouteAnchorStore.getState();
    for (const id of Object.keys(store.snapshotsByPageId)) {
      if (!validIds.has(id)) {
        store.removePageSnapshot(id);
      }
    }
  }, [site.pages]);

  const routeEdges = useMemo<Edge[]>(() => {
    if (!showRouteEdges) return EMPTY_EDGES;
    const rawEdges = extractSiteRouteEdges(site);
    if (rawEdges.length === 0) return EMPTY_EDGES;

    const pageMap = new Map(site.pages.map((p) => [p.id, p]));
    const blockLabelMap = new Map<string, string>();
    for (const summary of toSitePageSummaries(site)) {
      for (const blk of summary.blocks ?? []) {
        blockLabelMap.set(`${summary.id}::${blk.id}`, blk.label);
      }
    }
    for (const snap of Object.values(snapshotsByPageId)) {
      for (const blk of snap.blocks) {
        blockLabelMap.set(`${snap.pageId}::${blk.blockId}`, blk.label);
      }
    }

    const hasFocus = Boolean(hoveredEdgeId || selectedEdgeId || selectedBlockId);
    const out: Edge<RouteFlowEdgeData>[] = [];

    for (const item of rawEdges) {
      const srcPage = pageMap.get(item.sourcePageId);
      const tgtPage = pageMap.get(item.targetPageId);
      if (!srcPage || !tgtPage) continue;

      const sourcePagePos = pageLayoutPositions[item.sourcePageId] ?? { x: 0, y: 0 };
      const targetPagePos = pageLayoutPositions[item.targetPageId] ?? { x: 0, y: 0 };
      const endpoints = computePreciseRouteEndpoints({
        edge: item,
        sourcePagePos,
        targetPagePos,
        sourceWidth: primaryWidth,
        targetWidth: primaryWidth,
        sourceSnapshot: snapshotsByPageId[item.sourcePageId],
        targetSnapshot: snapshotsByPageId[item.targetPageId],
      });

      const edgeId = item.id;
      const isSelected = selectedEdgeId === edgeId;
      const isHighlighted =
        isSelected ||
        hoveredEdgeId === edgeId ||
        Boolean(selectedBlockId && item.sourcePageId === activePageId && item.blockId === selectedBlockId);
      const isDimmed = hasFocus && !isHighlighted;
      const isBroken = Boolean(item.broken || item.brokenBlock);
      const strokeColor = isBroken ? '#f59e0b' : item.samePage ? '#5856d6' : '#0071e3';

      let targetBadge: string;
      if (item.brokenBlock) {
        targetBadge = '目标模块已删';
      } else if (item.targetBlockId) {
        const blkLabel =
          blockLabelMap.get(`${item.targetPageId}::${item.targetBlockId}`) ?? item.targetBlockId;
        targetBadge = item.samePage ? `同页 · ${blkLabel}` : `${tgtPage.title} · ${blkLabel}`;
      } else {
        targetBadge = `整页 · ${tgtPage.title}`;
      }

      out.push({
        id: edgeId,
        type: 'routeFlow',
        source: item.sourcePageId,
        target: item.targetPageId,
        sourceHandle: 'route-out',
        targetHandle: 'route-in',
        zIndex: isHighlighted ? 1002 : 1000,
        animated: false,
        markerEnd: {
          type: MarkerType.ArrowClosed,
          color: strokeColor,
          width: 14,
          height: 14,
        },
        data: {
          label: item.label || '跳转',
          targetBadge,
          sourcePageId: item.sourcePageId,
          targetPageId: item.targetPageId,
          targetBlockId: item.targetBlockId,
          samePage: item.samePage,
          blockId: item.blockId,
          fieldPath: item.fieldPath,
          rawUrl: item.rawUrl ?? '',
          broken: item.broken,
          brokenBlock: item.brokenBlock,
          highlighted: isHighlighted,
          selected: isSelected,
          dimmed: isDimmed,
          endpoints,
        },
      });
    }

    return out;
  }, [
    activePageId,
    hoveredEdgeId,
    pageLayoutPositions,
    primaryWidth,
    selectedBlockId,
    selectedEdgeId,
    showRouteEdges,
    site,
    snapshotsByPageId,
  ]);

  const routeEdgesRef = useRef(routeEdges);
  useEffect(() => {
    routeEdgesRef.current = routeEdges;
  }, [routeEdges]);

  const handleBindWireLink = useCallback(
    (payload: RouteWireBindPayload) => {
      if (payload.previousUrl === payload.nextUrl) return;
      onUpdateBlockLink(payload.sourcePageId, payload.blockId, payload.fieldPath, payload.nextUrl);
      setShowRouteEdges(true);
      showCanvasToast(`已将「${payload.label}」连线至 ${payload.targetSummary}`, {
        tone: 'success',
        action: {
          label: '撤销',
          onAction: () => {
            onUpdateBlockLink(
              payload.sourcePageId,
              payload.blockId,
              payload.fieldPath,
              payload.previousUrl,
            );
          },
        },
      });
    },
    [onUpdateBlockLink, setShowRouteEdges, showCanvasToast],
  );

  const disconnectRouteEdge = useCallback(
    (detail: DisconnectRouteEdgeDetail) => {
      onUpdateBlockLink(detail.sourcePageId, detail.blockId, detail.fieldPath, '');
      setSelectedEdgeId(null);
      showCanvasToast(`已断开「${detail.label}」路由连线`, {
        tone: 'info',
        action: {
          label: '撤销',
          onAction: () => {
            onUpdateBlockLink(
              detail.sourcePageId,
              detail.blockId,
              detail.fieldPath,
              detail.previousUrl,
            );
          },
        },
      });
    },
    [onUpdateBlockLink, setSelectedEdgeId, showCanvasToast],
  );

  useEffect(() => {
    const onDisconnect = (e: Event) => {
      const detail = (e as CustomEvent<DisconnectRouteEdgeDetail>).detail;
      if (detail) {
        disconnectRouteEdge(detail);
      }
    };
    window.addEventListener('brick:disconnect-route-edge', onDisconnect);
    return () => window.removeEventListener('brick:disconnect-route-edge', onDisconnect);
  }, [disconnectRouteEdge]);

  const nodesRef = useRef(nodes);
  useEffect(() => {
    nodesRef.current = nodes;
  }, [nodes]);

  const onNodesChange: OnNodesChange = useCallback(
    (changes) => {
      const dimUpdates: Record<string, { width?: number; height?: number }> = {};
      let hasDimUpdates = false;

      for (const ch of changes) {
        if (ch.type === 'dimensions' && ch.dimensions) {
          dimUpdates[ch.id] = { ...ch.dimensions };
          hasDimUpdates = true;
        }
      }

      if (hasDimUpdates) {
        setMeasuredById((prev) => {
          let changed = false;
          for (const [id, dims] of Object.entries(dimUpdates)) {
            if (prev[id]?.width !== dims.width || prev[id]?.height !== dims.height) {
              changed = true;
              break;
            }
          }
          if (!changed) return prev;
          return { ...prev, ...dimUpdates };
        });
      }

      const updated = changes.applyTo(nodesRef.current);
      const movedPages: Record<string, { x: number; y: number }> = {};
      let anyPageMoved = false;

      for (const node of updated) {
        if (node.id === COMPANION_NODE_ID) continue;
        const prevNode = nodesRef.current.find((n) => n.id === node.id);
        if (
          prevNode &&
          (prevNode.position.x !== node.position.x || prevNode.position.y !== node.position.y)
        ) {
          const snapped = snapOverridePosRef.current[node.id];
          const finalPos = snapped ?? node.position;
          movedPages[node.id] = {
            x: Math.round(finalPos.x * 100) / 100,
            y: Math.round(finalPos.y * 100) / 100,
          };
          anyPageMoved = true;
        }
      }

      if (anyPageMoved) {
        onUpdatePagePositions(movedPages);
      }

      const nextActivePos = movedPages[activePageId];
      const nextCompanion = updated.find((n) => n.id === COMPANION_NODE_ID)?.position;
      const prev = useCanvasStore.getState().artboardPositions;
      const pChanged =
        Boolean(nextActivePos) &&
        (nextActivePos!.x !== prev.primary.x || nextActivePos!.y !== prev.primary.y);
      const cChanged =
        Boolean(nextCompanion) &&
        (!prev.companion ||
          nextCompanion!.x !== prev.companion.x ||
          nextCompanion!.y !== prev.companion.y);

      if (pChanged || cChanged) {
        setPositions({
          primary: nextActivePos ?? prev.primary,
          companion: nextCompanion ?? prev.companion,
        });
      }
    },
    [activePageId, onUpdatePagePositions, setPositions],
  );

  // Sync Puck's viewport width metadata so AI Agent knows activeViewport ('h5' | 'tablet' | 'pc')
  useEffect(() => {
    dispatch({
      type: 'setUi',
      ui: {
        viewports: {
          current: { width: primaryWidth, height: 'auto' },
          controlsVisible: false,
          options: [],
        },
      },
      recordHistory: false,
    });
  }, [dispatch, primaryWidth]);

  // Smart width-first Fit-to-View: centers artboard(s) cleanly and anchors HeroPromo below top bar
  const fitCameraToArtboards = useCallback(
    (smooth = true, overridePositions?: ProjectArtboardPositions) => {
      const stage = containerRef.current;
      if (!stage) return;
      const rect = stage.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) return;

      const pos = overridePositions ?? positions;
      const pageBoxes = site.pages.map((p, idx) => {
        const pt =
          overridePositions && p.id === activePageId
            ? overridePositions.primary
            : pageLayoutPositions[p.id] ?? { x: idx * (primaryWidth + PAGE_ARTBOARD_GAP), y: 0 };
        return { minX: pt.x, maxX: pt.x + primaryWidth, minY: pt.y };
      });

      if (dualArtboard) {
        const compPos = pos.companion ?? {
          x: activePagePos.x + primaryWidth + ARTBOARD_GAP,
          y: activePagePos.y,
        };
        pageBoxes.push({
          minX: compPos.x,
          maxX: compPos.x + companionWidth,
          minY: compPos.y,
        });
      }

      const minX = Math.min(...pageBoxes.map((b) => b.minX));
      const maxX = Math.max(...pageBoxes.map((b) => b.maxX));
      const minY = Math.min(...pageBoxes.map((b) => b.minY));

      const contentSpanX = Math.max(320, maxX - minX);
      const leftPad = activeRailPanel ? 364 : 84;
      const rightPad = selectedItem || inspectorPinned ? 364 : 84;
      const topPad = 76;
      const availWidth = Math.max(320, rect.width - leftPad - rightPad);

      const maxPreferred =
        viewportPreset === 'h5' && !dualArtboard && site.pages.length === 1 ? 1 : 0.86;
      const nextZoom = clampCanvasZoom(Math.min(maxPreferred, availWidth / contentSpanX));
      const visualSpan = contentSpanX * nextZoom;
      const nextX = Math.round(leftPad + (availWidth - visualSpan) / 2 - minX * nextZoom);
      const nextY = Math.round(topPad - minY * nextZoom);

      const targetVp = { x: nextX, y: nextY, zoom: nextZoom };
      isProgrammaticFitRef.current = true;
      if (activeProjectIdRef.current) {
        setLiveCamera({ projectId: activeProjectIdRef.current, ...targetVp });
      }
      void rfRef.current
        .setViewport(targetVp, smooth ? { duration: 240 } : undefined)
        .finally(() => {
          isProgrammaticFitRef.current = false;
          cameraReadyRef.current = true;
          scheduleCameraSave(targetVp);
        });
      setZoomPercent(Math.round(nextZoom * 100));
    },
    [
      activePageId,
      activePagePos.x,
      activePagePos.y,
      activeRailPanel,
      companionWidth,
      dualArtboard,
      inspectorPinned,
      pageLayoutPositions,
      positions,
      primaryWidth,
      scheduleCameraSave,
      selectedItem,
      setLiveCamera,
      setZoomPercent,
      site.pages,
      viewportPreset,
    ],
  );

  const fitCameraRef = useRef(fitCameraToArtboards);
  useEffect(() => {
    fitCameraRef.current = fitCameraToArtboards;
  }, [fitCameraToArtboards]);

  // Restore saved per-project camera (with viewport bounds protection) on hydration,
  // preserve exact liveCamera across in-project page switches (zero jump),
  // or auto-fit cleanly when user switches viewportPreset / dualArtboard within the same project.
  const prevHydrationSeqRef = useRef<number>(-1);
  const layoutKey = `${viewportPreset}:${dualArtboard ? 'dual' : 'single'}`;
  const prevLayoutKeyRef = useRef<string | null>(null);
  useEffect(() => {
    if (layoutHydrationSeq === 0) return;

    const storeNow = useCanvasStore.getState();
    // Same-project page switch remount: keep exact liveCamera immediately without refit or jump
    if (
      prevHydrationSeqRef.current === -1 &&
      storeNow.appliedHydrationSeq === layoutHydrationSeq &&
      storeNow.liveCamera?.projectId === activeProjectId
    ) {
      prevHydrationSeqRef.current = layoutHydrationSeq;
      prevLayoutKeyRef.current = layoutKey;
      cameraReadyRef.current = true;
      hasManualCameraRef.current = true;
      setZoomPercent(Math.round(storeNow.liveCamera.zoom * 100));
      return;
    }

    const isHydration = prevHydrationSeqRef.current !== layoutHydrationSeq;
    if (!isHydration && prevLayoutKeyRef.current === layoutKey) return;

    if (isHydration) {
      cameraReadyRef.current = false;
      const savedCam = activeProjectId
        ? loadWorkspacePrefs().camerasByProject[activeProjectId]
        : undefined;

      const timer = window.setTimeout(() => {
        prevHydrationSeqRef.current = layoutHydrationSeq;
        prevLayoutKeyRef.current = layoutKey;
        markHydrationApplied(layoutHydrationSeq);
        const stage = containerRef.current;
        const rect = stage?.getBoundingClientRect();
        const latestStore = useCanvasStore.getState();

        if (savedCam && rect && rect.width > 0 && rect.height > 0) {
          const safeCam = clampViewportToArtboardBounds(savedCam, {
            stageWidth: rect.width,
            stageHeight: rect.height,
            viewportPreset: latestStore.viewportPreset,
            dualArtboard: latestStore.dualArtboard,
            positions: latestStore.artboardPositions,
            primaryHeight: Math.max(latestStore.primaryArtboardHeight, savedCam.artboardHeight ?? 760),
          });
          hasManualCameraRef.current = true;
          setZoomPercent(Math.round(safeCam.zoom * 100));
          setLiveCamera({ projectId: activeProjectId, ...safeCam });
          void rfRef.current.setViewport(safeCam).finally(() => {
            cameraReadyRef.current = true;
          });
          return;
        }

        hasManualCameraRef.current = false;
        fitCameraRef.current(false);
      }, 60);
      return () => window.clearTimeout(timer);
    }

    const timer = window.setTimeout(() => {
      prevLayoutKeyRef.current = layoutKey;
      fitCameraRef.current(true);
    }, 40);
    return () => window.clearTimeout(timer);
  }, [activeProjectId, layoutHydrationSeq, layoutKey, markHydrationApplied, setLiveCamera, setZoomPercent]);

  useEffect(() => {
    if (fitViewSeq > 0) {
      hasManualCameraRef.current = false;
      fitCameraRef.current(true);
    }
  }, [fitViewSeq]);

  const resetLayoutSeq = useCanvasStore((s) => s.resetLayoutSeq);
  useEffect(() => {
    if (resetLayoutSeq === 0) return;
    const fresh: ProjectArtboardPositions = { primary: { x: 0, y: 0 }, companion: null };
    const tidyPages = computeArtboardTidyLayout(site.pages, 'horizontal', primaryWidth);
    const timer = window.setTimeout(() => {
      hasManualCameraRef.current = false;
      setPositions(fresh);
      onUpdatePagePositions(tidyPages);
      fitCameraRef.current(true, fresh);
    }, 16);
    return () => window.clearTimeout(timer);
  }, [onUpdatePagePositions, primaryWidth, resetLayoutSeq, setPositions, site.pages]);

  useEffect(() => {
    if (!tidyLayoutRequest) return;
    const heightsMap = new Map<string, number>();
    for (const [id, dims] of Object.entries(measuredById)) {
      if (typeof dims.height === 'number') heightsMap.set(id, dims.height);
    }
    const tidyPages = computeArtboardTidyLayout(
      site.pages,
      tidyLayoutRequest.mode,
      primaryWidth,
      heightsMap,
    );
    const freshPrimary = tidyPages[activePageId] ?? { x: 0, y: 0 };
    const fresh: ProjectArtboardPositions = { primary: freshPrimary, companion: null };
    const timer = window.setTimeout(() => {
      hasManualCameraRef.current = false;
      setPositions(fresh);
      onUpdatePagePositions(tidyPages);
      fitCameraRef.current(true, fresh);
      showCanvasToast(
        tidyLayoutRequest.mode === 'grid' ? '已按网格整齐排布画板' : '已按横向流整齐排布画板',
      );
    }, 16);
    return () => window.clearTimeout(timer);
  }, [
    activePageId,
    measuredById,
    onUpdatePagePositions,
    primaryWidth,
    setPositions,
    showCanvasToast,
    site.pages,
    tidyLayoutRequest,
  ]);

  // Refit before manual interaction, or clamp camera bounds on significant viewport resize
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    let lastW = Math.round(el.getBoundingClientRect().width);
    let timer = 0;
    let raf = 0;
    const ro = new ResizeObserver((entries) => {
      const nextW = Math.round(entries[0]?.contentRect.width ?? lastW);
      if (Math.abs(nextW - lastW) < 24) return;
      lastW = nextW;
      window.clearTimeout(timer);
      if (raf) window.cancelAnimationFrame(raf);
      timer = window.setTimeout(() => {
        raf = window.requestAnimationFrame(() => {
          raf = 0;
          if (!hasManualCameraRef.current) {
            fitCameraRef.current(false);
            return;
          }
          const rect = el.getBoundingClientRect();
          if (rect.width <= 0 || rect.height <= 0) return;
          const storeNow = useCanvasStore.getState();
          const currentVp = rfRef.current.getViewport();
          const clamped = clampViewportToArtboardBounds(currentVp, {
            stageWidth: rect.width,
            stageHeight: rect.height,
            viewportPreset: storeNow.viewportPreset,
            dualArtboard: storeNow.dualArtboard,
            positions: storeNow.artboardPositions,
            primaryHeight: storeNow.primaryArtboardHeight,
          });
          if (Math.abs(clamped.x - currentVp.x) > 1 || Math.abs(clamped.y - currentVp.y) > 1) {
            void rfRef.current.setViewport(clamped);
            scheduleCameraSave(clamped);
          }
        });
      }, 120);
    });
    ro.observe(el);
    return () => {
      window.clearTimeout(timer);
      if (raf) window.cancelAnimationFrame(raf);
      ro.disconnect();
    };
  }, [scheduleCameraSave]);

  // Respond to zoom step / reset commands from HUD or keyboard shortcuts
  useEffect(() => {
    if (!zoomCommand) return;
    const rf = rfRef.current;
    const currentVp = rf.getViewport();
    const currentZoom = currentVp.zoom;
    hasManualCameraRef.current = true;
    if (zoomCommand.kind === 'in') {
      const next = clampCanvasZoom(currentZoom + 0.14);
      void rf.zoomTo(next, { duration: 180 }).finally(() => {
        scheduleCameraSave(rf.getViewport());
      });
      setZoomPercent(Math.round(next * 100));
    } else if (zoomCommand.kind === 'out') {
      const next = clampCanvasZoom(currentZoom - 0.14);
      void rf.zoomTo(next, { duration: 180 }).finally(() => {
        scheduleCameraSave(rf.getViewport());
      });
      setZoomPercent(Math.round(next * 100));
    } else {
      void rf.zoomTo(1, { duration: 200 }).finally(() => {
        scheduleCameraSave(rf.getViewport());
      });
      setZoomPercent(100);
    }
  }, [zoomCommand, scheduleCameraSave, setZoomPercent]);

  // Smoothly fly camera to a specific block when selected from Outline or Command Palette
  useEffect(() => {
    if (!focusBlockRequest?.blockId) return;
    const iframe = document.getElementById('preview-frame') as HTMLIFrameElement | null;
    const doc = iframe?.contentDocument;
    if (!doc) return;
    const escaped =
      typeof CSS !== 'undefined' && CSS.escape
        ? CSS.escape(focusBlockRequest.blockId)
        : focusBlockRequest.blockId;
    const blockEl = doc.querySelector(`[data-brick-id="${escaped}"]`) as HTMLElement | null;
    if (!blockEl) return;

    const primaryArtboard = rfRef.current.getNode(activePageId);
    const originX = primaryArtboard?.position.x ?? 0;
    const originY = primaryArtboard?.position.y ?? 0;
    const blockRect = blockEl.getBoundingClientRect();
    const blockCenterY =
      blockRect.top + (doc.documentElement.scrollTop || 0) + Math.min(blockRect.height / 2, 220);
    const vp = rfRef.current.getViewport();

    void rfRef.current.setCenter(originX + primaryWidth / 2, originY + blockCenterY + 36, {
      zoom: vp.zoom,
      duration: 280,
    });
  }, [activePageId, focusBlockRequest, primaryWidth]);

  // Smoothly fly camera to a specific page artboard (Shift+2 or Cmd+K page search)
  useEffect(() => {
    if (!focusPageRequest?.pageId) return;
    const targetNode = rfRef.current.getNode(focusPageRequest.pageId);
    const pos =
      targetNode?.position ?? pageLayoutPositions[focusPageRequest.pageId] ?? { x: 0, y: 0 };
    const stage = containerRef.current;
    const rect = stage?.getBoundingClientRect();
    const availW = Math.max(320, (rect?.width ?? 1280) - 168);
    const nextZoom = clampCanvasZoom(Math.min(0.9, availW / Math.max(320, primaryWidth)));
    hasManualCameraRef.current = true;
    const centerY = pos.y + Math.min(440, (rect?.height ?? 860) / (2 * nextZoom));
    void rfRef.current
      .setCenter(pos.x + primaryWidth / 2, centerY, {
        zoom: nextZoom,
        duration: 280,
      })
      .finally(() => {
        const vp = rfRef.current.getViewport();
        setZoomPercent(Math.round(vp.zoom * 100));
        scheduleCameraSave(vp);
      });
  }, [focusPageRequest, pageLayoutPositions, primaryWidth, scheduleCameraSave, setZoomPercent]);

  // Global host window keyboard shortcuts for infinite canvas navigation & block actions
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (isEditableEventTarget(e.target)) return;
      const store = useCanvasStore.getState();

      if (e.code === 'Space' && !e.repeat) {
        e.preventDefault();
        setIsSpacePressed(true);
        return;
      }

      if (e.key === 'Escape') {
        setContextMenu(null);
        store.setSelectedPageIds([]);
        if (store.wireMode) store.setWireMode(false);
        useRouteAnchorStore.getState().setSelectedEdgeId(null);
        store.closeTransientOverlays();
        dispatch({ type: 'setUi', ui: { itemSelector: null }, recordHistory: false });
        return;
      }

      if ((e.key === 'Delete' || e.key === 'Backspace') && !e.metaKey && !e.ctrlKey && !e.altKey) {
        const activeEdgeId = useRouteAnchorStore.getState().selectedEdgeId;
        if (activeEdgeId) {
          const edge = routeEdgesRef.current.find((ed) => ed.id === activeEdgeId);
          const data = edge?.data as RouteFlowEdgeData | undefined;
          if (data) {
            e.preventDefault();
            disconnectRouteEdge({
              sourcePageId: data.sourcePageId,
              blockId: data.blockId,
              fieldPath: data.fieldPath,
              label: data.label,
              previousUrl: data.rawUrl,
            });
            return;
          }
        }
      }

      if (handleKeyShortcut(e)) {
        return;
      }

      if (!e.metaKey && !e.ctrlKey && !e.altKey) {
        const key = e.key.toLowerCase();
        if (key === 'h') {
          store.setCanvasTool('hand');
        } else if (key === 'v') {
          store.setCanvasTool('select');
        } else if (key === 'w') {
          store.toggleWireMode();
        }
        return;
      }

      if ((e.metaKey || e.ctrlKey) && !e.altKey) {
        const key = e.key.toLowerCase();
        if (key === 'z') {
          if (e.shiftKey) {
            if (onSiteRedo()) {
              e.preventDefault();
              return;
            }
          } else if (onSiteUndo()) {
            e.preventDefault();
            return;
          }
        } else if (key === 'y' && !e.shiftKey) {
          if (onSiteRedo()) {
            e.preventDefault();
            return;
          }
        }
        if (key === 'k') {
          e.preventDefault();
          store.setCommandPaletteOpen(!store.commandPaletteOpen);
        } else if (key === 'j') {
          e.preventDefault();
          store.requestAiFocus();
        } else if (e.key === '0') {
          e.preventDefault();
          store.requestFitView();
        } else if (e.key === '1') {
          e.preventDefault();
          store.requestZoom('reset');
        } else if (e.key === '=' || e.key === '+') {
          e.preventDefault();
          store.requestZoom('in');
        } else if (e.key === '-') {
          e.preventDefault();
          store.requestZoom('out');
        }
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'Space') setIsSpacePressed(false);
    };

    const onBlur = () => setIsSpacePressed(false);

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
    };
  }, [disconnectRouteEdge, dispatch, handleKeyShortcut, onSiteRedo, onSiteUndo, setIsSpacePressed]);

  const handleViewportMove = useCallback(
    (_event: unknown, viewport: Viewport) => {
      setZoomPercent(Math.round(viewport.zoom * 100));
      if (cameraReadyRef.current && !isProgrammaticFitRef.current) {
        hasManualCameraRef.current = true;
      }
      if (cameraReadyRef.current && activeProjectIdRef.current) {
        setLiveCamera({
          projectId: activeProjectIdRef.current,
          x: viewport.x,
          y: viewport.y,
          zoom: viewport.zoom,
        });
      }
      scheduleCameraSave(viewport);
    },
    [scheduleCameraSave, setLiveCamera, setZoomPercent],
  );

  const handleViewportMoveEnd = useCallback(
    (_event: unknown, viewport: Viewport) => {
      setZoomPercent(Math.round(viewport.zoom * 100));
      if (cameraReadyRef.current && !isProgrammaticFitRef.current) {
        hasManualCameraRef.current = true;
      }
      if (cameraReadyRef.current && activeProjectIdRef.current) {
        setLiveCamera({
          projectId: activeProjectIdRef.current,
          x: viewport.x,
          y: viewport.y,
          zoom: viewport.zoom,
        });
      }
      scheduleCameraSave(viewport);
    },
    [scheduleCameraSave, setLiveCamera, setZoomPercent],
  );

  const handlePaneClick = useCallback(() => {
    setContextMenu(null);
    setSelectedPageIds([]);
    setSelectedEdgeId(null);
    dispatch({ type: 'setUi', ui: { itemSelector: null }, recordHistory: false });
    closeTransientOverlays();
  }, [closeTransientOverlays, dispatch, setSelectedEdgeId, setSelectedPageIds]);

  const handlePaneContextMenu = useCallback((event: MouseEvent | React.MouseEvent) => {
    event.preventDefault();
    setContextMenu({
      kind: 'canvas',
      x: event.clientX,
      y: event.clientY,
    });
  }, []);

  const handleSelectionChange = useCallback<OnSelectionChangeFunc>(
    ({ nodes: selectedNodes }) => {
      const ids = selectedNodes
        .map((n) => n.id)
        .filter((id) => id !== COMPANION_NODE_ID);
      setSelectedPageIds(ids);
    },
    [setSelectedPageIds],
  );

  const handleNodeDragStart = useCallback<OnNodeDrag>(
    (event, node) => {
      if (node.id !== COMPANION_NODE_ID && 'altKey' in event && event.altKey) {
        altDragOriginRef.current = {
          sourcePageId: node.id,
          originPos: { x: node.position.x, y: node.position.y },
          lastPos: { x: node.position.x, y: node.position.y },
        };
      } else {
        altDragOriginRef.current = null;
      }
      snapOverridePosRef.current = {};
    },
    [],
  );

  const handleNodeDrag = useCallback<OnNodeDrag>(
    (_event, node) => {
      if (altDragOriginRef.current && altDragOriginRef.current.sourcePageId === node.id) {
        altDragOriginRef.current.lastPos = { x: node.position.x, y: node.position.y };
      }
      if (node.id === COMPANION_NODE_ID) return;

      const others: ArtboardRect[] = nodesRef.current
        .filter((n) => n.id !== node.id && n.id !== COMPANION_NODE_ID)
        .map((n) => ({
          id: n.id,
          x: n.position.x,
          y: n.position.y,
          width: n.measured?.width ?? n.initialWidth ?? primaryWidth,
          height: n.measured?.height ?? n.initialHeight ?? 860,
        }));

      const draggedW = node.measured?.width ?? node.initialWidth ?? primaryWidth;
      const draggedH = node.measured?.height ?? node.initialHeight ?? 860;
      const { snappedPos, guides } = computeSnapAndAlignmentGuides(
        node.id,
        node.position,
        { width: draggedW, height: draggedH },
        others,
        8,
      );
      setAlignmentGuides(guides);
      if (snappedPos.x !== node.position.x || snappedPos.y !== node.position.y) {
        snapOverridePosRef.current[node.id] = snappedPos;
        node.position.x = snappedPos.x;
        node.position.y = snappedPos.y;
      } else {
        delete snapOverridePosRef.current[node.id];
      }
    },
    [primaryWidth],
  );

  const handleNodeDragStop = useCallback<OnNodeDrag>(
    (_event, node) => {
      setAlignmentGuides([]);
      snapOverridePosRef.current = {};
      const altDrag = altDragOriginRef.current;
      altDragOriginRef.current = null;
      if (altDrag && altDrag.sourcePageId === node.id) {
        const dx = Math.abs(node.position.x - altDrag.originPos.x);
        const dy = Math.abs(node.position.y - altDrag.originPos.y);
        const dropPos = {
          x: Math.round(node.position.x),
          y: Math.round(node.position.y),
        };
        // Restore original page back to its origin position, then create clone at dropPos
        onUpdatePagePositions({ [node.id]: altDrag.originPos });
        if (dx > 24 || dy > 24) {
          onDuplicatePage(node.id, dropPos);
          showCanvasToast('已通过 Alt+拖拽克隆整页副本');
        }
      }
    },
    [onDuplicatePage, onUpdatePagePositions, showCanvasToast],
  );

  const handActive = canvasTool === 'hand' || isSpacePressed;

  const panOnDragConfig = useMemo<boolean | number[]>(
    () => (handActive ? true : [0, 1]),
    [handActive],
  );

  return (
    <div
      ref={containerRef}
      className="brick-infinite-stage relative h-full w-full overflow-hidden bg-[#e9eaef]"
    >
      <ReactFlow
        nodes={nodes}
        edges={routeEdges}
        nodeTypes={NODE_TYPES}
        edgeTypes={EDGE_TYPES}
        onNodesChange={onNodesChange}
        onNodeDragStart={handleNodeDragStart}
        onNodeDrag={handleNodeDrag}
        onNodeDragStop={handleNodeDragStop}
        onSelectionChange={handleSelectionChange}
        onPaneClick={handlePaneClick}
        onPaneContextMenu={handlePaneContextMenu}
        onMove={handleViewportMove}
        onMoveEnd={handleViewportMoveEnd}
        minZoom={CANVAS_MIN_ZOOM}
        maxZoom={CANVAS_MAX_ZOOM}
        panOnScroll
        zoomOnPinch
        zoomOnScroll={false}
        zoomOnDoubleClick={false}
        panOnDrag={panOnDragConfig}
        selectionOnDrag={false}
        selectionKeyCode="Shift"
        multiSelectionKeyCode="Shift"
        selectionMode={SelectionMode.Partial}
        nodesConnectable={false}
        elementsSelectable
        proOptions={PRO_OPTIONS}
        defaultViewport={initialDefaultViewport}
      >
        <Background
          variant={BackgroundVariant.Dots}
          gap={24}
          size={1.25}
          color="rgba(29, 29, 31, 0.15)"
        />

        <AlignmentGuidesOverlay guides={alignmentGuides} />

        <RouteWiringOverlay
          pages={site.pages}
          activePageId={activePageId}
          selectedBlockId={selectedBlockId}
          pageLayoutPositions={pageLayoutPositions}
          artboardWidth={primaryWidth}
          onBindLink={handleBindWireLink}
        />

        {showMiniMap && (
          <MiniMap
            position="bottom-left"
            pannable
            zoomable
            nodeColor={miniMapNodeColor}
            maskColor="rgba(233, 234, 239, 0.58)"
            className="liquid-glass-light-popover !absolute !bottom-[62px] !left-4 !m-0 !h-[96px] !w-[136px] !overflow-hidden !rounded-[16px] !border-0"
          />
        )}
      </ReactFlow>

      {/* Bottom-Left Ultra-Compact White Liquid-Glass Micro-HUD (always above canvas & pan states) */}
      <div ref={zoomMenuRef} className="fixed bottom-4 left-4 z-40">
        {zoomMenuOpen && (
          <div className="liquid-glass-light-popover mb-2 w-[188px] overflow-hidden rounded-[18px] p-1.5 text-[12px] text-[#1d1d1f]">
            <div className="relative z-10">
              <div className="mb-1 flex items-center justify-between gap-1 rounded-xl bg-black/[0.045] p-1">
                <button
                  type="button"
                  onClick={() => useCanvasStore.getState().requestZoom('out')}
                  aria-label="缩小画布"
                  title="缩小 (⌘-)"
                  className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg text-[#3a3a3c] transition hover:bg-white hover:text-[#1d1d1f] hover:shadow-xs"
                >
                  <Minus className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    useCanvasStore.getState().requestZoom('reset');
                    setZoomMenuOpen(false);
                  }}
                  aria-label="重置画布缩放至 100%"
                  title="缩放至 100% (⌘1)"
                  className="flex-1 cursor-pointer rounded-lg py-1 font-mono text-[11px] font-semibold tabular-nums text-[#1d1d1f] transition hover:bg-white hover:shadow-xs"
                >
                  {zoomPercent}%
                </button>
                <button
                  type="button"
                  onClick={() => useCanvasStore.getState().requestZoom('in')}
                  aria-label="放大画布"
                  title="放大 (⌘+)"
                  className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg text-[#3a3a3c] transition hover:bg-white hover:text-[#1d1d1f] hover:shadow-xs"
                >
                  <Plus className="h-3.5 w-3.5" />
                </button>
              </div>

              <button
                type="button"
                onClick={() => {
                  fitCameraToArtboards(true);
                  setZoomMenuOpen(false);
                }}
                className="flex w-full cursor-pointer items-center justify-between rounded-xl px-2.5 py-1.5 text-left text-[#1d1d1f] transition hover:bg-black/[0.05]"
              >
                <span className="inline-flex items-center gap-2">
                  <Maximize2 className="h-3.5 w-3.5 text-[#6e6e73]" />
                  <span>适配画板视野</span>
                </span>
                <kbd className="font-sans text-[10px] text-[#86868b]">⌘0</kbd>
              </button>

              <button
                type="button"
                onClick={() => {
                  useCanvasStore.getState().requestTidyLayout('horizontal');
                  setZoomMenuOpen(false);
                }}
                className="flex w-full cursor-pointer items-center gap-2 rounded-xl px-2.5 py-1.5 text-left text-[#1d1d1f] transition hover:bg-black/[0.05]"
              >
                <LayoutList className="h-3.5 w-3.5 text-[#6e6e73]" />
                <span>横向整理画板</span>
              </button>

              {site.pages.length > 1 && (
                <button
                  type="button"
                  onClick={() => {
                    useCanvasStore.getState().requestTidyLayout('grid');
                    setZoomMenuOpen(false);
                  }}
                  className="flex w-full cursor-pointer items-center gap-2 rounded-xl px-2.5 py-1.5 text-left text-[#1d1d1f] transition hover:bg-black/[0.05]"
                >
                  <LayoutGrid className="h-3.5 w-3.5 text-[#6e6e73]" />
                  <span>网格排布画板</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => {
                  toggleRouteEdges();
                  setZoomMenuOpen(false);
                }}
                className="flex w-full cursor-pointer items-center justify-between rounded-xl px-2.5 py-1.5 text-left text-[#1d1d1f] transition hover:bg-black/[0.05]"
              >
                <span className="inline-flex items-center gap-2">
                  <GitBranch className="h-3.5 w-3.5 text-[#6e6e73]" />
                  <span>路由连线</span>
                </span>
                <span
                  className={`rounded-full px-1.5 py-0.5 text-[9.5px] font-semibold ${
                    showRouteEdges
                      ? 'bg-[#0071e3]/12 text-[#0071e3]'
                      : 'bg-black/[0.05] text-[#86868b]'
                  }`}
                >
                  {showRouteEdges ? '开' : '关'}
                </span>
              </button>

              <button
                type="button"
                onClick={() => {
                  toggleWireMode();
                  setZoomMenuOpen(false);
                }}
                className="flex w-full cursor-pointer items-center justify-between rounded-xl px-2.5 py-1.5 text-left text-[#1d1d1f] transition hover:bg-black/[0.05]"
              >
                <span className="inline-flex items-center gap-2">
                  <Link2 className="h-3.5 w-3.5 text-[#6e6e73]" />
                  <span>原型连线模式</span>
                </span>
                <span
                  className={`rounded-full px-1.5 py-0.5 text-[9.5px] font-semibold ${
                    wireMode
                      ? 'bg-[#0071e3] text-white'
                      : 'bg-black/[0.05] text-[#86868b]'
                  }`}
                >
                  {wireMode ? '开' : '关'}
                </span>
              </button>

              <button
                type="button"
                onClick={() => {
                  toggleMiniMap();
                  setZoomMenuOpen(false);
                }}
                className="flex w-full cursor-pointer items-center justify-between rounded-xl px-2.5 py-1.5 text-left text-[#1d1d1f] transition hover:bg-black/[0.05]"
              >
                <span className="inline-flex items-center gap-2">
                  <MapIcon className="h-3.5 w-3.5 text-[#6e6e73]" />
                  <span>鸟瞰缩略图</span>
                </span>
                <span
                  className={`rounded-full px-1.5 py-0.5 text-[9.5px] font-semibold ${
                    showMiniMap
                      ? 'bg-[#0071e3]/12 text-[#0071e3]'
                      : 'bg-black/[0.05] text-[#86868b]'
                  }`}
                >
                  {showMiniMap ? '开' : '关'}
                </span>
              </button>
            </div>
          </div>
        )}

        <div className="liquid-glass-light flex items-center gap-0.5 rounded-[14px] p-1 text-[#1d1d1f]">
          <button
            type="button"
            onClick={() => setCanvasTool(handActive ? 'select' : 'hand')}
            aria-label={handActive ? '当前抓手工具，点击切回选择' : '当前选择工具，点击切换抓手'}
            title={handActive ? '当前抓手工具 (H)，点击切回选择 (V)' : '当前选择工具 (V)，点击切换抓手 (H)'}
            className={`relative z-10 inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-[10px] transition ${
              handActive ? 'liquid-glass-chip-active' : 'liquid-glass-chip'
            }`}
          >
            {handActive ? (
              <Hand className="h-3.5 w-3.5" strokeWidth={2} />
            ) : (
              <MousePointer2 className="h-3.5 w-3.5" strokeWidth={2} />
            )}
          </button>

          <button
            type="button"
            onClick={toggleWireMode}
            aria-pressed={wireMode}
            aria-label={wireMode ? '退出原型连线模式' : '开启原型连线模式（显示全站按钮 + 拖拽锚点）'}
            title={
              wireMode
                ? '原型连线模式已开启：从任意按钮蓝色 + 拖出连线（Esc 退出）'
                : '开启原型连线模式：显示全部按钮 + 锚点，像 Figma 一样拖线绑定模块/整页'
            }
            className={`relative z-10 inline-flex h-7 cursor-pointer items-center gap-1 rounded-[10px] px-2 text-[11px] font-semibold transition ${
              wireMode
                ? 'bg-[#0071e3] text-white shadow-[0_2px_8px_rgba(0,113,227,0.35)]'
                : 'liquid-glass-chip text-[#3a3a3c] hover:text-[#1d1d1f]'
            }`}
          >
            <Link2 className="h-3.5 w-3.5" strokeWidth={2} />
            <span>连线</span>
          </button>

          <button
            type="button"
            onClick={() => setZoomMenuOpen((v) => !v)}
            aria-expanded={zoomMenuOpen}
            aria-label="画布缩放与视图菜单"
            title="画布缩放、居中适配与鸟瞰图选项"
            className="relative z-10 inline-flex h-7 cursor-pointer items-center gap-1 rounded-[10px] px-2 font-mono text-[11px] font-semibold tabular-nums text-[#1d1d1f] transition hover:bg-black/[0.05]"
          >
            <span>{zoomPercent}%</span>
            <ChevronDown
              className={`h-3 w-3 opacity-60 transition-transform ${zoomMenuOpen ? 'rotate-180' : ''}`}
            />
          </button>
        </div>
      </div>

      {/* Three-State Context Menu */}
      <CanvasContextMenu
        menu={contextMenu}
        onClose={() => setContextMenu(null)}
        activePageId={activePageId}
        homePageId={site.homePageId}
        pageCount={site.pages.length}
        blockCount={blockCount}
        hasCopiedBlock={Boolean(copiedBlock)}
        showRouteEdges={showRouteEdges}
        lockedPageIds={lockedPageIds}
        onCreatePage={onCreatePage}
        onTidyLayout={(mode) => useCanvasStore.getState().requestTidyLayout(mode)}
        onFitAll={() => fitCameraToArtboards(true)}
        onToggleRouteEdges={toggleRouteEdges}
        onFocusAi={() => useCanvasStore.getState().requestAiFocus()}
        onSelectPage={onSelectPage}
        onFocusPage={(pageId) => useCanvasStore.getState().requestFocusPage(pageId)}
        onRenamePage={(pageId) => useCanvasStore.getState().requestRenamePage(pageId)}
        onTogglePageLock={togglePageLock}
        onDuplicatePage={(pageId) => onDuplicatePage(pageId)}
        onSetHomePage={onSetHomePage}
        onDeletePage={onDeletePage}
        onCopyBlock={(idx) => {
          copyBlockAtIndex(idx);
        }}
        onPasteBlock={(afterIdx) => {
          pasteBlockAt(afterIdx);
        }}
        onDuplicateBlock={(idx) => {
          duplicateBlockAtIndex(idx);
        }}
        onMoveBlock={(idx, dir) => {
          moveBlockAtIndex(idx, dir);
        }}
        onDeleteBlock={(idx) => {
          deleteBlockAtIndex(idx);
        }}
      />

      {/* Active Drag-Pan Capture Shield ONLY while mouse button is actively dragging the canvas */}
      {isCanvasPanning && (
        <div className="fixed inset-0 z-40 cursor-grabbing" />
      )}
    </div>
  );
};
