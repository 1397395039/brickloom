import React from 'react';
import {
  BaseEdge,
  EdgeLabelRenderer,
  type Edge,
  type EdgeProps,
} from '@xyflow/react';
import { X } from 'lucide-react';
import {
  buildPrototypeEdgePath,
  useRouteAnchorStore,
  type RouteEdgeEndpoints,
} from './routeAnchors.js';

export type RouteFlowEdgeData = {
  label: string;
  targetBadge?: string;
  sourcePageId: string;
  targetPageId: string;
  targetBlockId?: string;
  samePage?: boolean;
  blockId: string;
  fieldPath: string;
  rawUrl: string;
  broken?: boolean;
  brokenBlock?: boolean;
  highlighted?: boolean;
  dimmed?: boolean;
  selected?: boolean;
  endpoints: RouteEdgeEndpoints;
};

export type RouteFlowEdgeType = Edge<RouteFlowEdgeData, 'routeFlow'>;

export interface DisconnectRouteEdgeDetail {
  sourcePageId: string;
  blockId: string;
  fieldPath: string;
  label: string;
  previousUrl: string;
}

/**
 * Figma-prototype style Bezier route wire connecting a specific CTA/nav button edge
 * to a target page artboard or target module edge, with hover/selection spotlighting,
 * 1-click `×` unbind, and draggable endpoint re-wiring.
 */
export const RouteFlowEdge: React.FC<EdgeProps<RouteFlowEdgeType>> = React.memo(
  ({
    id,
    sourceX,
    sourceY,
    targetX,
    targetY,
    data,
    markerEnd,
  }) => {
    const endpoints: RouteEdgeEndpoints = data?.endpoints ?? {
      sourceX,
      sourceY,
      targetX,
      targetY,
      sourceSide: targetX >= sourceX ? 'right' : 'left',
      targetSide: targetX >= sourceX ? 'left' : 'right',
      isSamePage: false,
      hasPreciseSource: false,
      hasPreciseTarget: false,
    };

    const { path, labelX, labelY } = buildPrototypeEdgePath(endpoints);
    const broken = Boolean(data?.broken || data?.brokenBlock);
    const samePage = Boolean(data?.samePage);
    const highlighted = Boolean(data?.highlighted);
    const selected = Boolean(data?.selected);
    const dimmed = Boolean(data?.dimmed);
    const active = highlighted || selected;

    const strokeColor = broken ? '#f59e0b' : samePage ? '#5856d6' : '#0071e3';
    const label = data?.label || '跳转';

    const handleSelect = (e: React.MouseEvent) => {
      e.stopPropagation();
      useRouteAnchorStore.getState().setSelectedEdgeId(id);
    };

    const handleDisconnect = (e: React.MouseEvent) => {
      e.stopPropagation();
      if (!data) return;
      useRouteAnchorStore.getState().setSelectedEdgeId(null);
      useRouteAnchorStore.getState().setHoveredEdgeId(null);
      window.dispatchEvent(
        new CustomEvent<DisconnectRouteEdgeDetail>('brick:disconnect-route-edge', {
          detail: {
            sourcePageId: data.sourcePageId,
            blockId: data.blockId,
            fieldPath: data.fieldPath,
            label: data.label,
            previousUrl: data.rawUrl,
          },
        }),
      );
    };

    const handleStartRewire = (e: React.PointerEvent) => {
      if (!data || e.button !== 0) return;
      e.preventDefault();
      e.stopPropagation();
      useRouteAnchorStore.getState().setSelectedEdgeId(id);
      useRouteAnchorStore.getState().setActiveWireDrag({
        mode: 'rewire',
        sourcePageId: data.sourcePageId,
        blockId: data.blockId,
        fieldPath: data.fieldPath,
        label: data.label,
        previousUrl: data.rawUrl,
        originX: endpoints.sourceX,
        originY: endpoints.sourceY,
        sourceSide: endpoints.sourceSide,
      });
    };

    return (
      <>
        {/* Generous invisible hit path for smooth hover & selection */}
        <path
          d={path}
          fill="none"
          stroke="transparent"
          strokeWidth={18}
          className="react-flow__edge-interaction"
          style={{ cursor: 'pointer', pointerEvents: 'stroke' }}
          onMouseEnter={() => useRouteAnchorStore.getState().setHoveredEdgeId(id)}
          onMouseLeave={() => {
            if (useRouteAnchorStore.getState().hoveredEdgeId === id) {
              useRouteAnchorStore.getState().setHoveredEdgeId(null);
            }
          }}
          onClick={handleSelect}
        />

        <BaseEdge
          id={id}
          path={path}
          markerEnd={markerEnd}
          className="brick-route-edge-enter"
          style={{
            stroke: strokeColor,
            strokeWidth: active ? 2.75 : 2,
            strokeDasharray: broken ? '6 4' : samePage ? '5 3' : undefined,
            opacity: dimmed ? 0.2 : active ? 1 : 0.82,
            transition: 'opacity 140ms ease, stroke-width 140ms ease',
            pointerEvents: 'none',
          }}
        />

        {/* Crisp source anchor dot on the button edge */}
        <circle
          cx={endpoints.sourceX}
          cy={endpoints.sourceY}
          r={active ? 5 : 4}
          fill={strokeColor}
          stroke="#ffffff"
          strokeWidth={2}
          style={{
            opacity: dimmed ? 0.22 : 1,
            transition: 'opacity 140ms ease',
            pointerEvents: 'none',
          }}
        />

        <EdgeLabelRenderer>
          {/* Midpoint Liquid-Glass Label Pill + 1-click Disconnect `×` */}
          <div
            style={{
              position: 'absolute',
              transform: `translate(-50%, -50%) translate(${labelX}px, ${labelY}px)`,
              pointerEvents: 'all',
              opacity: dimmed ? 0.22 : 1,
              transition: 'opacity 140ms ease',
              zIndex: active ? 40 : 25,
            }}
            onMouseEnter={() => useRouteAnchorStore.getState().setHoveredEdgeId(id)}
            onMouseLeave={() => {
              if (useRouteAnchorStore.getState().hoveredEdgeId === id) {
                useRouteAnchorStore.getState().setHoveredEdgeId(null);
              }
            }}
            onClick={handleSelect}
            className={`brick-route-edge-enter group/edge inline-flex cursor-pointer items-center gap-1 rounded-full py-0.5 pr-1.5 pl-2.5 text-[11px] font-semibold shadow-[0_4px_14px_rgba(15,23,42,0.14)] backdrop-blur-md select-none ${
              broken
                ? 'border border-amber-400/70 bg-amber-50/95 text-amber-900'
                : selected
                  ? 'border border-[#0071e3] bg-[#0071e3] text-white shadow-[0_6px_18px_rgba(0,113,227,0.35)]'
                  : samePage
                    ? 'border border-[#5856d6]/30 bg-white/95 text-[#5856d6]'
                    : 'border border-[#0071e3]/28 bg-white/95 text-[#0071e3]'
            }`}
          >
            <span className="max-w-[130px] truncate">{label}</span>
            {active && data?.targetBadge && (
              <span
                className={`max-w-[110px] truncate rounded-full px-1.5 py-[0.5px] text-[9.5px] font-medium ${
                  selected ? 'bg-white/20 text-white' : 'bg-black/[0.05] text-[#6e6e73]'
                }`}
              >
                {data.targetBadge}
              </span>
            )}
            <button
              type="button"
              onClick={handleDisconnect}
              aria-label={`断开「${label}」路由连线`}
              title="断开此按钮路由（或选中连线按 Delete）"
              className={`ml-0.5 inline-flex h-4 w-4 cursor-pointer items-center justify-center rounded-full transition ${
                active
                  ? 'opacity-100'
                  : 'opacity-0 group-hover/edge:opacity-100'
              } ${
                selected
                  ? 'bg-white/20 text-white hover:bg-white/35'
                  : 'bg-black/[0.06] text-[#6e6e73] hover:bg-[#ff3b30] hover:text-white'
              }`}
            >
              <X className="h-2.5 w-2.5" strokeWidth={2.5} />
            </button>
          </div>

          {/* Draggable Target Endpoint Handle for Re-wiring */}
          {data && (
            <button
              type="button"
              onPointerDown={handleStartRewire}
              onMouseEnter={() => useRouteAnchorStore.getState().setHoveredEdgeId(id)}
              onMouseLeave={() => {
                if (useRouteAnchorStore.getState().hoveredEdgeId === id) {
                  useRouteAnchorStore.getState().setHoveredEdgeId(null);
                }
              }}
              aria-label={`拖拽改连「${label}」的目标模块或页面`}
              title="按住拖拽端点，改连到其他模块或整页"
              style={{
                position: 'absolute',
                left: endpoints.targetX,
                top: endpoints.targetY,
                transform: 'translate(-50%, -50%)',
                pointerEvents: active ? 'all' : 'none',
                opacity: active ? 1 : 0,
                zIndex: 45,
              }}
              className="nodrag nopan flex h-5 w-5 cursor-grab items-center justify-center rounded-full transition-transform hover:scale-125 active:cursor-grabbing"
            >
              <span
                className="block h-3 w-3 rounded-full border-2 border-white shadow-[0_2px_8px_rgba(0,113,227,0.45)]"
                style={{ backgroundColor: strokeColor }}
              />
            </button>
          )}
        </EdgeLabelRenderer>
      </>
    );
  },
);

RouteFlowEdge.displayName = 'RouteFlowEdge';
