import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createUsePuck } from '@puckeditor/core';
import {
  Background,
  BackgroundVariant,
  MiniMap,
  ReactFlow,
  useReactFlow,
  type Edge,
  type Node,
  type NodeTypes,
  type OnNodesChange,
  type Viewport,
} from '@xyflow/react';
import {
  ChevronDown,
  Hand,
  LayoutGrid,
  Map as MapIcon,
  Maximize2,
  Minus,
  MousePointer2,
  Plus,
} from 'lucide-react';
import { useCanvasStore, VIEWPORT_PRESET_WIDTH } from './canvasStore.js';
import type { ProjectArtboardPositions } from '../projects/projectStore.js';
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

const usePuckWorkspace = createUsePuck();

const PRIMARY_NODE_ID = 'primary-artboard';
const COMPANION_NODE_ID = 'companion-artboard';

const NODE_TYPES: NodeTypes = {
  primaryArtboard: PrimaryArtboardNode,
  companionArtboard: CompanionArtboardNode,
};

const EMPTY_NODE_DATA: Record<string, unknown> = {};
const EMPTY_EDGES: Edge[] = [];
const PRO_OPTIONS = { hideAttribution: true };
const DEFAULT_VIEWPORT: Viewport = { x: 100, y: 78, zoom: 0.78 };
const miniMapNodeColor = (n: Node) => (n.id === PRIMARY_NODE_ID ? '#0071e3' : '#34c759');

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

  const activeProjectId = useCanvasStore((s) => s.activeProjectId);
  const viewportPreset = useCanvasStore((s) => s.viewportPreset);
  const dualArtboard = useCanvasStore((s) => s.dualArtboard);
  const positions = useCanvasStore((s) => s.artboardPositions);
  const setPositions = useCanvasStore((s) => s.setArtboardPositions);
  const layoutHydrationSeq = useCanvasStore((s) => s.layoutHydrationSeq);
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
  const activeRailPanel = useCanvasStore((s) => s.activeRailPanel);
  const inspectorPinned = useCanvasStore((s) => s.inspectorPinned);
  const fitViewSeq = useCanvasStore((s) => s.fitViewSeq);
  const zoomCommand = useCanvasStore((s) => s.zoomCommand);
  const focusBlockRequest = useCanvasStore((s) => s.focusBlockRequest);
  const middlePanRequest = useCanvasStore((s) => s.middlePanRequest);
  const closeTransientOverlays = useCanvasStore((s) => s.closeTransientOverlays);

  const containerRef = useRef<HTMLDivElement | null>(null);
  const rfRef = useRef(reactFlow);
  useEffect(() => {
    rfRef.current = reactFlow;
  }, [reactFlow]);

  const primaryWidth = VIEWPORT_PRESET_WIDTH[viewportPreset];
  const companionPreset: 'h5' | 'pc' = viewportPreset === 'h5' ? 'pc' : 'h5';
  const companionWidth = VIEWPORT_PRESET_WIDTH[companionPreset];

  const [zoomMenuOpen, setZoomMenuOpen] = useState(false);
  const zoomMenuRef = useRef<HTMLDivElement | null>(null);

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
      pendingCameraRef.current = { projectId: pid, viewport };
      if (cameraSaveTimerRef.current) {
        window.clearTimeout(cameraSaveTimerRef.current);
      }
      cameraSaveTimerRef.current = window.setTimeout(() => {
        cameraSaveTimerRef.current = 0;
        flushCameraSave();
      }, 280);
    },
    [flushCameraSave],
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
  // (drag/preset/dual toggles) so `adoptUserNodes` never clears `handleBounds`
  // and snaps `.react-flow__node` back to `initialHeight` mid-ResizeObserver frame.
  const [measuredById, setMeasuredById] = useState<{
    primary?: { width?: number; height?: number };
    companion?: { width?: number; height?: number };
  }>({});

  const measuredPrimary = measuredById.primary;
  const measuredCompanion = measuredById.companion;

  const primaryNode = useMemo<Node>(
    () => ({
      id: PRIMARY_NODE_ID,
      type: 'primaryArtboard',
      position: positions.primary,
      initialWidth: primaryWidth,
      initialHeight: 916,
      measured: measuredPrimary,
      dragHandle: '.brick-artboard-drag-handle',
      selectable: false,
      data: EMPTY_NODE_DATA,
    }),
    [measuredPrimary, positions.primary, primaryWidth],
  );

  const companionNode = useMemo<Node | null>(() => {
    if (!dualArtboard) return null;
    const companionPos = positions.companion ?? {
      x: positions.primary.x + primaryWidth + ARTBOARD_GAP,
      y: positions.primary.y,
    };
    return {
      id: COMPANION_NODE_ID,
      type: 'companionArtboard',
      position: companionPos,
      initialWidth: companionWidth,
      initialHeight: 896,
      measured: measuredCompanion,
      dragHandle: '.brick-artboard-drag-handle',
      selectable: false,
      data: EMPTY_NODE_DATA,
    };
  }, [
    companionWidth,
    dualArtboard,
    measuredCompanion,
    positions.companion,
    positions.primary,
    primaryWidth,
  ]);

  const nodes = useMemo<Node[]>(
    () => (companionNode ? [primaryNode, companionNode] : [primaryNode]),
    [companionNode, primaryNode],
  );

  const nodesRef = useRef(nodes);
  useEffect(() => {
    nodesRef.current = nodes;
  }, [nodes]);

  const onNodesChange: OnNodesChange = useCallback(
    (changes) => {
      let nextMeasuredPrimary: { width?: number; height?: number } | undefined;
      let nextMeasuredCompanion: { width?: number; height?: number } | undefined;

      for (const ch of changes) {
        if (ch.type === 'dimensions' && ch.dimensions) {
          if (ch.id === PRIMARY_NODE_ID) {
            nextMeasuredPrimary = { ...ch.dimensions };
          } else if (ch.id === COMPANION_NODE_ID) {
            nextMeasuredCompanion = { ...ch.dimensions };
          }
        }
      }

      if (nextMeasuredPrimary || nextMeasuredCompanion) {
        setMeasuredById((prev) => {
          const pSame =
            !nextMeasuredPrimary ||
            (prev.primary?.width === nextMeasuredPrimary.width &&
              prev.primary?.height === nextMeasuredPrimary.height);
          const cSame =
            !nextMeasuredCompanion ||
            (prev.companion?.width === nextMeasuredCompanion.width &&
              prev.companion?.height === nextMeasuredCompanion.height);
          if (pSame && cSame) return prev;
          return {
            primary: nextMeasuredPrimary ?? prev.primary,
            companion: nextMeasuredCompanion ?? prev.companion,
          };
        });
      }

      const updated = changes.applyTo(nodesRef.current);
      const nextPrimary = updated.find((n) => n.id === PRIMARY_NODE_ID)?.position;
      const nextCompanion = updated.find((n) => n.id === COMPANION_NODE_ID)?.position;
      const prev = useCanvasStore.getState().artboardPositions;
      const pChanged =
        nextPrimary &&
        (nextPrimary.x !== prev.primary.x || nextPrimary.y !== prev.primary.y);
      const cChanged =
        nextCompanion &&
        (!prev.companion ||
          nextCompanion.x !== prev.companion.x ||
          nextCompanion.y !== prev.companion.y);
      if (!pChanged && !cChanged) return;
      setPositions({
        primary: nextPrimary ?? prev.primary,
        companion: nextCompanion ?? prev.companion,
      });
    },
    [setPositions],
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
      const compPos =
        pos.companion ?? { x: pos.primary.x + primaryWidth + ARTBOARD_GAP, y: pos.primary.y };

      const minX = dualArtboard ? Math.min(pos.primary.x, compPos.x) : pos.primary.x;
      const maxX = dualArtboard
        ? Math.max(pos.primary.x + primaryWidth, compPos.x + companionWidth)
        : pos.primary.x + primaryWidth;
      const minY = dualArtboard ? Math.min(pos.primary.y, compPos.y) : pos.primary.y;

      const contentSpanX = Math.max(320, maxX - minX);
      const leftPad = activeRailPanel ? 364 : 84;
      const rightPad = selectedItem || inspectorPinned ? 364 : 84;
      const topPad = 76;
      const availWidth = Math.max(320, rect.width - leftPad - rightPad);

      const maxPreferred = viewportPreset === 'h5' && !dualArtboard ? 1 : 0.86;
      const nextZoom = clampCanvasZoom(Math.min(maxPreferred, availWidth / contentSpanX));
      const visualSpan = contentSpanX * nextZoom;
      const nextX = Math.round(leftPad + (availWidth - visualSpan) / 2 - minX * nextZoom);
      const nextY = Math.round(topPad - minY * nextZoom);

      const targetVp = { x: nextX, y: nextY, zoom: nextZoom };
      isProgrammaticFitRef.current = true;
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
      activeRailPanel,
      companionWidth,
      dualArtboard,
      inspectorPinned,
      positions,
      primaryWidth,
      scheduleCameraSave,
      selectedItem,
      setZoomPercent,
      viewportPreset,
    ],
  );

  const fitCameraRef = useRef(fitCameraToArtboards);
  useEffect(() => {
    fitCameraRef.current = fitCameraToArtboards;
  }, [fitCameraToArtboards]);

  // Restore saved per-project camera (with viewport bounds protection) on hydration,
  // or auto-fit cleanly when user switches viewportPreset / dualArtboard within the same project.
  const prevHydrationSeqRef = useRef<number>(-1);
  const layoutKey = `${viewportPreset}:${dualArtboard ? 'dual' : 'single'}`;
  const prevLayoutKeyRef = useRef<string | null>(null);
  useEffect(() => {
    if (layoutHydrationSeq === 0) return;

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
        const stage = containerRef.current;
        const rect = stage?.getBoundingClientRect();
        const storeNow = useCanvasStore.getState();

        if (savedCam && rect && rect.width > 0 && rect.height > 0) {
          const safeCam = clampViewportToArtboardBounds(savedCam, {
            stageWidth: rect.width,
            stageHeight: rect.height,
            viewportPreset: storeNow.viewportPreset,
            dualArtboard: storeNow.dualArtboard,
            positions: storeNow.artboardPositions,
            primaryHeight: Math.max(storeNow.primaryArtboardHeight, savedCam.artboardHeight ?? 760),
          });
          hasManualCameraRef.current = true;
          setZoomPercent(Math.round(safeCam.zoom * 100));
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
  }, [activeProjectId, layoutHydrationSeq, layoutKey, setZoomPercent]);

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
    const timer = window.setTimeout(() => {
      hasManualCameraRef.current = false;
      setPositions(fresh);
      fitCameraRef.current(true, fresh);
    }, 16);
    return () => window.clearTimeout(timer);
  }, [resetLayoutSeq, setPositions]);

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

    const primaryArtboard = rfRef.current.getNode(PRIMARY_NODE_ID);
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
  }, [focusBlockRequest, primaryWidth]);

  // Global host window keyboard shortcuts for infinite canvas navigation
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
        store.closeTransientOverlays();
        dispatch({ type: 'setUi', ui: { itemSelector: null }, recordHistory: false });
        return;
      }

      if (!e.metaKey && !e.ctrlKey && !e.altKey) {
        const key = e.key.toLowerCase();
        if (key === 'h') {
          store.setCanvasTool('hand');
        } else if (key === 'v') {
          store.setCanvasTool('select');
        }
        return;
      }

      if ((e.metaKey || e.ctrlKey) && !e.altKey) {
        const key = e.key.toLowerCase();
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
  }, [dispatch, setIsSpacePressed]);

  const handleViewportMove = useCallback(
    (_event: unknown, viewport: Viewport) => {
      setZoomPercent(Math.round(viewport.zoom * 100));
      if (cameraReadyRef.current && !isProgrammaticFitRef.current) {
        hasManualCameraRef.current = true;
      }
      scheduleCameraSave(viewport);
    },
    [scheduleCameraSave, setZoomPercent],
  );

  const handleViewportMoveEnd = useCallback(
    (_event: unknown, viewport: Viewport) => {
      setZoomPercent(Math.round(viewport.zoom * 100));
      if (cameraReadyRef.current && !isProgrammaticFitRef.current) {
        hasManualCameraRef.current = true;
      }
      scheduleCameraSave(viewport);
    },
    [scheduleCameraSave, setZoomPercent],
  );

  const handlePaneClick = useCallback(() => {
    dispatch({ type: 'setUi', ui: { itemSelector: null }, recordHistory: false });
    closeTransientOverlays();
  }, [closeTransientOverlays, dispatch]);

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
        edges={EMPTY_EDGES}
        nodeTypes={NODE_TYPES}
        onNodesChange={onNodesChange}
        onPaneClick={handlePaneClick}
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
        nodesConnectable={false}
        elementsSelectable={false}
        proOptions={PRO_OPTIONS}
        defaultViewport={DEFAULT_VIEWPORT}
      >
        <Background
          variant={BackgroundVariant.Dots}
          gap={24}
          size={1.25}
          color="rgba(29, 29, 31, 0.15)"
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
                  title="缩放至 100% (⌘1)"
                  className="flex-1 cursor-pointer rounded-lg py-1 font-mono text-[11px] font-semibold tabular-nums text-[#1d1d1f] transition hover:bg-white hover:shadow-xs"
                >
                  {zoomPercent}%
                </button>
                <button
                  type="button"
                  onClick={() => useCanvasStore.getState().requestZoom('in')}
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
                  useCanvasStore.getState().requestResetLayout();
                  setZoomMenuOpen(false);
                }}
                className="flex w-full cursor-pointer items-center gap-2 rounded-xl px-2.5 py-1.5 text-left text-[#1d1d1f] transition hover:bg-black/[0.05]"
              >
                <LayoutGrid className="h-3.5 w-3.5 text-[#6e6e73]" />
                <span>重置画板排布</span>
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
            onClick={() => setZoomMenuOpen((v) => !v)}
            aria-expanded={zoomMenuOpen}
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

      {/* Active Drag-Pan Capture Shield ONLY while mouse button is actively dragging the canvas */}
      {isCanvasPanning && (
        <div className="fixed inset-0 z-40 cursor-grabbing" />
      )}
    </div>
  );
};
