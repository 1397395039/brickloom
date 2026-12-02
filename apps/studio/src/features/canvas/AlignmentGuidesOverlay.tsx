import React from 'react';
import { ViewportPortal } from '@xyflow/react';
import type { AlignmentGuide } from './artboardLayout.js';

interface AlignmentGuidesOverlayProps {
  guides: readonly AlignmentGuide[];
}

/**
 * Renders crisp 1px blue magnetic alignment guide lines in React Flow canvas space
 * while dragging artboards.
 */
export const AlignmentGuidesOverlay: React.FC<AlignmentGuidesOverlayProps> = ({ guides }) => {
  if (guides.length === 0) return null;

  return (
    <ViewportPortal>
      <div className="pointer-events-none absolute top-0 left-0 z-50 overflow-visible">
        {guides.map((g, idx) => {
          if (g.orientation === 'vertical') {
            const height = Math.max(40, g.end - g.start);
            return (
              <div
                key={`v-${idx}-${g.position}`}
                className="absolute border-l border-dashed border-[#0071e3]"
                style={{
                  left: g.position,
                  top: g.start,
                  height,
                  boxShadow: '0 0 0 0.5px rgba(0, 113, 227, 0.28)',
                }}
              />
            );
          }
          const width = Math.max(40, g.end - g.start);
          return (
            <div
              key={`h-${idx}-${g.position}`}
              className="absolute border-t border-dashed border-[#0071e3]"
              style={{
                top: g.position,
                left: g.start,
                width,
                boxShadow: '0 0 0 0.5px rgba(0, 113, 227, 0.28)',
              }}
            />
          );
        })}
      </div>
    </ViewportPortal>
  );
};
