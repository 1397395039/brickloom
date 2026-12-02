import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ViewportPortal, useReactFlow } from '@xyflow/react';
import { Plus } from 'lucide-react';
import { buildPageLinkUrl, walkPageBlocks, type SitePage } from '@brick/spec';
import { useCanvasStore } from './canvasStore.js';
import {
  buildPrototypeEdgePath,
  hitTestCanvasDropTarget,
  makeLinkAnchorKey,
  useRouteAnchorStore,
  type CanvasWireDropTarget,
  type MeasuredLinkAnchor,
} from './routeAnchors.js';

export interface RouteWireBindPayload {
  sourcePageId: string;
  blockId: string;
  fieldPath: string;
  label: string;
  previousUrl: string;
  nextUrl: string;
  targetSummary: string;
}

interface RouteWiringOverlayProps {
  pages: readonly SitePage[];
  activePageId: string;
  selectedBlockId: string | null;
  pageLayoutPositions: Record<string, { x: number; y: number }>;
  artboardWidth: number;
  onBindLink: (payload: RouteWireBindPayload) => void;
}

function readFieldPathValue(container: unknown, fieldPath: string): string {
  const pattern = /([^.[\]]+)|\[(\d+)\]/g;
  let current: unknown = container;
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(fieldPath)) !== null) {
    if (match[1] !== undefined) {
      if (!current || typeof current !== 'object' || Array.isArray(current)) return '';
      current = (current as Record<string, unknown>)[match[1]];
    } else if (match[2] !== undefined) {
      if (!Array.isArray(current)) return '';
      current = current[Number(match[2])];
    }
  }
  return typeof current === 'string' ? current : '';
}

function getRawBlockLinkUrl(
  pages: readonly SitePage[],
  pageId: string,
  blockId: string,
  fieldPath: string,
): string {
  const page = pages.find((p) => p.id === pageId);
  if (!page) return '';
  let found = '';
  walkPageBlocks(page.document, (block) => {
    if (block.id === blockId) {
      found = readFieldPathValue(block.props, fieldPath);
    }
  });
  return found;
}

/**
 * Figma-Prototype interactive wiring overlay rendered in React Flow world space via ViewportPortal:
 * - Shows Klein-blue `+` drag handles on buttons of the selected block, hovered link, or all links in Wire Mode.
 * - Renders an elastic Bezier guide wire and glowing module/artboard drop target pill during drag-to-wire / re-wire.
 * - Uses a body-portaled capture shield during active drag so pointer events never get swallowed by artboard iframes.
 */
export const RouteWiringOverlay: React.FC<RouteWiringOverlayProps> = ({
  pages,
  activePageId,
  selectedBlockId,
  pageLayoutPositions,
  artboardWidth,
  onBindLink,
}) => {
  const reactFlow = useReactFlow();
  const snapshotsByPageId = useRouteAnchorStore((s) => s.snapshotsByPageId);
  const hoveredLinkKey = useRouteAnchorStore((s) => s.hoveredLinkKey);
  const activeWireDrag = useRouteAnchorStore((s) => s.activeWireDrag);
  const wireMode = useCanvasStore((s) => s.wireMode);
  const showRouteEdges = useCanvasStore((s) => s.showRouteEdges);

  const [cursorFlow, setCursorFlow] = useState<{ x: number; y: number } | null>(null);
  const [dropTarget, setDropTarget] = useState<CanvasWireDropTarget | null>(null);

  // Keep latest reactive data accessible inside active window drag handlers without restarting listeners
  const latestRef = useRef({
    pages,
    pageLayoutPositions,
    snapshotsByPageId,
    artboardWidth,
    onBindLink,
    reactFlow,
  });
  useEffect(() => {
    latestRef.current = {
      pages,
      pageLayoutPositions,
      snapshotsByPageId,
      artboardWidth,
      onBindLink,
      reactFlow,
    };
  }, [artboardWidth, onBindLink, pageLayoutPositions, pages, reactFlow, snapshotsByPageId]);

  useEffect(() => {
    if (!activeWireDrag) return undefined;

    const resolveAtPoint = (clientX: number, clientY: number) => {
      const ctx = latestRef.current;
      const flowPoint = ctx.reactFlow.screenToFlowPosition({ x: clientX, y: clientY });
      const target = hitTestCanvasDropTarget({
        flowPoint,
        pages: ctx.pages,
        pagePositions: ctx.pageLayoutPositions,
        snapshotsByPageId: ctx.snapshotsByPageId,
        sourcePageId: activeWireDrag.sourcePageId,
        sourceBlockId: activeWireDrag.blockId,
        defaultArtboardWidth: ctx.artboardWidth,
      });
      return { flowPoint, target };
    };

    const onPointerMove = (e: PointerEvent) => {
      const { flowPoint, target } = resolveAtPoint(e.clientX, e.clientY);
      setCursorFlow(flowPoint);
      setDropTarget(target);
    };

    const onPointerUp = (e: PointerEvent) => {
      const { target } = resolveAtPoint(e.clientX, e.clientY);
      setCursorFlow(null);
      setDropTarget(null);
      useRouteAnchorStore.getState().setActiveWireDrag(null);

      if (!target) return;

      let nextUrl = '';
      let targetSummary = '';
      if (target.kind === 'page') {
        nextUrl = buildPageLinkUrl(target.pageId);
        targetSummary = `整页「${target.pageTitle}」`;
      } else if (target.samePage) {
        nextUrl = `#${target.blockId}`;
        targetSummary = `同页模块「${target.blockLabel}」`;
      } else {
        nextUrl = buildPageLinkUrl(target.pageId, target.blockId);
        targetSummary = `「${target.pageTitle} · ${target.blockLabel}」`;
      }

      latestRef.current.onBindLink({
        sourcePageId: activeWireDrag.sourcePageId,
        blockId: activeWireDrag.blockId,
        fieldPath: activeWireDrag.fieldPath,
        label: activeWireDrag.label,
        previousUrl: activeWireDrag.previousUrl,
        nextUrl,
        targetSummary,
      });
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        setCursorFlow(null);
        setDropTarget(null);
        useRouteAnchorStore.getState().setActiveWireDrag(null);
      }
    };

    const prevSelect = document.body.style.userSelect;
    document.body.style.userSelect = 'none';
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('keydown', onKeyDown);

    return () => {
      document.body.style.userSelect = prevSelect;
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [activeWireDrag]);

  const visibleHandles = useMemo(() => {
    if (activeWireDrag) return [];
    if (!wireMode && !showRouteEdges && !selectedBlockId) return [];

    const out: Array<{
      key: string;
      link: MeasuredLinkAnchor;
      x: number;
      y: number;
      emphasized: boolean;
    }> = [];

    for (const page of pages) {
      const snap = snapshotsByPageId[page.id];
      const pos = pageLayoutPositions[page.id];
      if (!snap || !pos) continue;

      for (const link of snap.links) {
        const key = makeLinkAnchorKey(page.id, link.blockId, link.fieldPath);
        const isHovered = hoveredLinkKey === key;
        const isSelectedBlock = Boolean(
          selectedBlockId && page.id === activePageId && link.blockId === selectedBlockId,
        );
        if (!wireMode && !isHovered && !isSelectedBlock) continue;

        const x = Math.round((pos.x + Math.min(snap.artboardWidth, link.x + link.width)) * 10) / 10;
        const y = Math.round((pos.y + snap.frameOffsetY + link.y + link.height / 2) * 10) / 10;
        out.push({
          key,
          link,
          x,
          y,
          emphasized: isHovered || isSelectedBlock,
        });
      }
    }

    return out;
  }, [
    activePageId,
    activeWireDrag,
    hoveredLinkKey,
    pageLayoutPositions,
    pages,
    selectedBlockId,
    showRouteEdges,
    snapshotsByPageId,
    wireMode,
  ]);

  // Compute live guide curve during drag
  const liveGuide = useMemo(() => {
    if (!activeWireDrag) return null;
    const endPoint = cursorFlow ?? {
      x: activeWireDrag.originX + 12,
      y: activeWireDrag.originY,
    };

    const isSamePageTarget = Boolean(dropTarget?.kind === 'block' && dropTarget.samePage);

    let targetX = endPoint.x;
    let targetY = endPoint.y;
    let sourceSide: 'left' | 'right' =
      endPoint.x >= activeWireDrag.originX ? 'right' : 'left';
    let targetSide: 'left' | 'right' = sourceSide === 'right' ? 'left' : 'right';

    if (dropTarget) {
      const rect = dropTarget.rect;
      if (isSamePageTarget) {
        sourceSide = 'right';
        targetSide = 'right';
        targetX = rect.x + rect.width;
        targetY = rect.y + Math.min(rect.height / 2, 160);
      } else {
        const goRight = rect.x + rect.width / 2 >= activeWireDrag.originX;
        sourceSide = goRight ? 'right' : 'left';
        targetSide = goRight ? 'left' : 'right';
        targetX = goRight ? rect.x : rect.x + rect.width;
        targetY =
          dropTarget.kind === 'page'
            ? rect.y + 54
            : rect.y + Math.min(rect.height / 2, 160);
      }
    }

    const { path } = buildPrototypeEdgePath({
      sourceX: activeWireDrag.originX,
      sourceY: activeWireDrag.originY,
      targetX,
      targetY,
      sourceSide,
      targetSide,
      isSamePage: isSamePageTarget,
    });

    const strokeColor = isSamePageTarget ? '#5856d6' : '#0071e3';
    return {
      path,
      targetX,
      targetY,
      endPoint,
      strokeColor,
      isSamePageTarget,
    };
  }, [activeWireDrag, cursorFlow, dropTarget]);

  const handleAnchorPointerDown = (
    e: React.PointerEvent,
    link: MeasuredLinkAnchor,
    anchorX: number,
    anchorY: number,
  ) => {
    if (e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();

    const previousUrl = getRawBlockLinkUrl(pages, link.pageId, link.blockId, link.fieldPath);
    const startFlow = reactFlow.screenToFlowPosition({ x: e.clientX, y: e.clientY });
    setCursorFlow(startFlow);
    setDropTarget(null);
    useRouteAnchorStore.getState().setSelectedEdgeId(null);
    useRouteAnchorStore.getState().setActiveWireDrag({
      mode: 'create',
      sourcePageId: link.pageId,
      blockId: link.blockId,
      fieldPath: link.fieldPath,
      label: link.label,
      previousUrl,
      originX: anchorX,
      originY: anchorY,
      sourceSide: 'right',
    });
  };

  if (visibleHandles.length === 0 && !activeWireDrag) {
    return null;
  }

  return (
    <>
      <ViewportPortal>
        <div className="pointer-events-none absolute top-0 left-0 z-40 overflow-visible">
          {/* Interactive Klein-blue `+` Button Anchors */}
          {visibleHandles.map((h) => (
            <button
              key={h.key}
              type="button"
              onPointerDown={(e) => handleAnchorPointerDown(e, h.link, h.x, h.y)}
              onMouseEnter={() => useRouteAnchorStore.getState().setHoveredLinkKey(h.key)}
              onMouseLeave={() => {
                if (useRouteAnchorStore.getState().hoveredLinkKey === h.key) {
                  useRouteAnchorStore.getState().setHoveredLinkKey(null);
                }
              }}
              aria-label={`从「${h.link.label}」拖拽创建跳转连线`}
              title={`按住拖出「${h.link.label}」原型连线，松开到任意模块或页面`}
              style={{
                position: 'absolute',
                left: h.x,
                top: h.y,
                transform: 'translate(-50%, -50%)',
                pointerEvents: 'all',
              }}
              className="nodrag nopan group/wire-handle flex h-6 w-6 cursor-crosshair items-center justify-center rounded-full focus:outline-none"
            >
              <span
                className={`flex items-center justify-center rounded-full border-2 border-white bg-[#0071e3] text-white shadow-[0_2px_10px_rgba(0,113,227,0.48)] transition-transform duration-150 group-hover/wire-handle:scale-125 ${
                  h.emphasized ? 'h-4 w-4' : 'h-3.5 w-3.5 opacity-90'
                }`}
              >
                <Plus className="h-2.5 w-2.5" strokeWidth={3} />
              </span>
            </button>
          ))}

          {/* Active Dragging Drop Target Highlight + Pill */}
          {activeWireDrag && dropTarget && (
            <div
              style={{
                position: 'absolute',
                left: dropTarget.rect.x,
                top: dropTarget.rect.y,
                width: dropTarget.rect.width,
                height: dropTarget.rect.height,
              }}
              className={`rounded-xl border-2 transition-all duration-100 ${
                dropTarget.kind === 'block' && dropTarget.samePage
                  ? 'border-[#5856d6] bg-[#5856d6]/[0.09] shadow-[0_0_0_4px_rgba(88,86,214,0.16)]'
                  : 'border-[#0071e3] bg-[#0071e3]/[0.09] shadow-[0_0_0_4px_rgba(0,113,227,0.16)]'
              }`}
            >
              <div
                className={`absolute -top-3.5 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-full px-2.5 py-0.5 text-[11px] font-semibold text-white shadow-[0_4px_14px_rgba(0,113,227,0.34)] ${
                  dropTarget.kind === 'block' && dropTarget.samePage
                    ? 'bg-[#5856d6]'
                    : 'bg-[#0071e3]'
                }`}
              >
                {dropTarget.kind === 'page'
                  ? `跳转整页 · ${dropTarget.pageTitle}`
                  : dropTarget.samePage
                    ? `同页滚动 · ${dropTarget.blockLabel}`
                    : `${dropTarget.pageTitle} · ${dropTarget.blockLabel}`}
              </div>
            </div>
          )}

          {/* Live Elastic Bezier Guide Wire */}
          {activeWireDrag && liveGuide && (
            <>
              <svg
                className="pointer-events-none absolute top-0 left-0 overflow-visible"
                width={1}
                height={1}
              >
                <path
                  d={liveGuide.path}
                  fill="none"
                  stroke={liveGuide.strokeColor}
                  strokeWidth={2.75}
                  strokeLinecap="round"
                  strokeDasharray={dropTarget ? undefined : '6 4'}
                  style={{
                    filter: 'drop-shadow(0 2px 6px rgba(0, 113, 227, 0.28))',
                  }}
                />
                <circle
                  cx={activeWireDrag.originX}
                  cy={activeWireDrag.originY}
                  r={5}
                  fill={liveGuide.strokeColor}
                  stroke="#ffffff"
                  strokeWidth={2}
                />
                <circle
                  cx={liveGuide.targetX}
                  cy={liveGuide.targetY}
                  r={dropTarget ? 6 : 4.5}
                  fill="#ffffff"
                  stroke={liveGuide.strokeColor}
                  strokeWidth={2.5}
                />
              </svg>

              {!dropTarget && (
                <div
                  style={{
                    position: 'absolute',
                    left: liveGuide.endPoint.x + 14,
                    top: liveGuide.endPoint.y - 16,
                  }}
                  className="whitespace-nowrap rounded-full border border-[#0071e3]/25 bg-white/95 px-2.5 py-1 text-[11px] font-medium text-[#1d1d1f] shadow-[0_4px_14px_rgba(15,23,42,0.14)] backdrop-blur-md"
                >
                  拖到目标模块或页面松开绑定 · <span className="text-[#86868b]">Esc 取消</span>
                </div>
              )}
            </>
          )}
        </div>
      </ViewportPortal>

      {/* Full-viewport capture shield during active drag so artboard iframes never swallow pointer events */}
      {activeWireDrag &&
        typeof document !== 'undefined' &&
        createPortal(
          <div className="fixed inset-0 z-[160] cursor-crosshair" aria-hidden="true" />,
          document.body,
        )}
    </>
  );
};
