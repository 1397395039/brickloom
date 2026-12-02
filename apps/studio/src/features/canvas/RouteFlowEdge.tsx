import React from 'react';
import {
  BaseEdge,
  EdgeLabelRenderer,
  getBezierPath,
  type Edge,
  type EdgeProps,
} from '@xyflow/react';

export type RouteFlowEdgeData = {
  label: string;
  count: number;
  broken?: boolean;
};

export type RouteFlowEdgeType = Edge<RouteFlowEdgeData, 'routeFlow'>;

/**
 * Custom React Flow bezier arrow connecting a source page artboard to a target page artboard
 * with a clean White Liquid Glass label pill showing the triggering CTA button text.
 */
export const RouteFlowEdge: React.FC<EdgeProps<RouteFlowEdgeType>> = React.memo(
  ({
    id,
    sourceX,
    sourceY,
    targetX,
    targetY,
    sourcePosition,
    targetPosition,
    data,
    markerEnd,
  }) => {
    const [edgePath, labelX, labelY] = getBezierPath({
      sourceX,
      sourceY,
      sourcePosition,
      targetX,
      targetY,
      targetPosition,
      curvature: 0.28,
    });

    const broken = Boolean(data?.broken);
    const label = data?.label || '跳转';
    const extraCount = (data?.count ?? 1) - 1;

    return (
      <>
        <BaseEdge
          id={id}
          path={edgePath}
          markerEnd={markerEnd}
          className="brick-route-edge-enter"
          style={{
            stroke: broken ? '#f59e0b' : '#0071e3',
            strokeWidth: 2,
            strokeDasharray: broken ? '6 4' : undefined,
            opacity: 0.82,
          }}
        />
        <EdgeLabelRenderer>
          <div
            style={{
              position: 'absolute',
              transform: `translate(-50%, -50%) translate(${labelX}px, ${labelY}px)`,
              pointerEvents: 'none',
            }}
            className={`brick-route-edge-enter rounded-full px-2.5 py-0.5 text-[11px] font-semibold shadow-[0_4px_14px_rgba(15,23,42,0.12)] backdrop-blur-md ${
              broken
                ? 'border border-amber-400/60 bg-amber-50/95 text-amber-800'
                : 'border border-[#0071e3]/25 bg-white/92 text-[#0071e3]'
            }`}
          >
            <span>{label}</span>
            {extraCount > 0 && (
              <span className="ml-1 rounded-full bg-[#0071e3]/12 px-1.5 py-[0.5px] text-[9.5px] tabular-nums">
                +{extraCount}
              </span>
            )}
          </div>
        </EdgeLabelRenderer>
      </>
    );
  },
);

RouteFlowEdge.displayName = 'RouteFlowEdge';
