import React, { useCallback } from 'react';
import { createUsePuck, Puck } from '@puckeditor/core';
import type { Node, NodeProps } from '@xyflow/react';
import { GripHorizontal, Monitor, Smartphone, Sparkles, Tablet } from 'lucide-react';
import {
  useCanvasStore,
  VIEWPORT_PRESET_WIDTH,
  type CanvasViewportPreset,
} from './canvasStore.js';
import { useStudioContext } from './StudioContext.js';
import { useIframeCanvasBridge } from './useIframeCanvasBridge.js';

const usePuckPrimary = createUsePuck();

export type PrimaryArtboardNodeData = {
  onMiddlePanStart?: (screenX: number, screenY: number) => void;
};

export type PrimaryArtboardNodeType = Node<PrimaryArtboardNodeData, 'primaryArtboard'>;

const PRESET_LABEL: Record<CanvasViewportPreset, { title: string; icon: React.ReactNode }> = {
  pc: { title: '桌面 PC 主画板', icon: <Monitor className="h-3.5 w-3.5 text-[#0071e3]" /> },
  tablet: { title: '平板主画板', icon: <Tablet className="h-3.5 w-3.5 text-[#0071e3]" /> },
  h5: { title: '手机 H5 主画板', icon: <Smartphone className="h-3.5 w-3.5 text-[#0071e3]" /> },
};

export const PrimaryArtboardNode: React.FC<NodeProps<PrimaryArtboardNodeType>> = React.memo(
  ({ data }) => {
    const { onAskAiForSelection } = useStudioContext();
    const viewportPreset = useCanvasStore((s) => s.viewportPreset);
    const primaryArtboardHeight = useCanvasStore((s) => s.primaryArtboardHeight);
    const setPrimaryArtboardHeight = useCanvasStore((s) => s.setPrimaryArtboardHeight);
    const handActive = useCanvasStore((s) => s.canvasTool === 'hand' || s.isSpacePressed);
    const isCanvasPanning = useCanvasStore((s) => s.isCanvasPanning);
    const requestMiddlePan = useCanvasStore((s) => s.requestMiddlePan);

    const dispatch = usePuckPrimary((s) => s.dispatch);
    const selectedItem = usePuckPrimary((s) => s.selectedItem);
    const blockCount = usePuckPrimary((s) => s.appState.data.content?.length ?? 0);

    const width = VIEWPORT_PRESET_WIDTH[viewportPreset];
    const presetMeta = PRESET_LABEL[viewportPreset];

    const getPrimaryIframe = useCallback(
      () => document.getElementById('preview-frame') as HTMLIFrameElement | null,
      [],
    );

    const handleEscape = useCallback(() => {
      dispatch({ type: 'setUi', ui: { itemSelector: null }, recordHistory: false });
    }, [dispatch]);

    useIframeCanvasBridge({
      getIframe: getPrimaryIframe,
      onHeightChange: setPrimaryArtboardHeight,
      onMiddlePanStart: data?.onMiddlePanStart,
      onEscape: handleEscape,
      injectArtboardStyles: true,
    });

    return (
      <div className="flex flex-col" style={{ width }}>
        {/* Drag Handle Header Bar: drag here to reposition the artboard freely on the infinite canvas */}
        <div
          className="brick-artboard-drag-handle mb-2.5 flex cursor-grab items-center justify-between gap-2 px-1 select-none active:cursor-grabbing"
          title="拖动此标题条可在无限画布上自由移动画板位置"
        >
          <div className="flex items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-white/95 px-2.5 py-1 text-[12px] font-semibold text-[#1d1d1f] shadow-[0_1px_3px_rgba(0,0,0,0.07)] ring-1 ring-black/[0.08]">
              <GripHorizontal className="h-3.5 w-3.5 text-[#a1a1a6]" />
              {presetMeta.icon}
              <span>{presetMeta.title}</span>
              <span className="rounded-full bg-[#0071e3]/10 px-1.5 py-[1px] text-[10px] font-semibold text-[#0071e3]">
                可编辑
              </span>
            </span>

            <span className="font-mono text-[11px] font-medium tabular-nums text-[#6e6e73]">
              {width} × {primaryArtboardHeight}
            </span>
          </div>

          <div className="nodrag flex items-center gap-1.5">
            {selectedItem && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onAskAiForSelection();
                }}
                className="inline-flex cursor-pointer items-center gap-1 rounded-full bg-[#0071e3] px-2.5 py-1 text-[11px] font-semibold text-white shadow-[0_2px_8px_rgba(0,113,227,0.3)] transition hover:bg-[#0077ed]"
              >
                <Sparkles className="h-3 w-3" />
                <span>AI 改选中块</span>
              </button>
            )}
            <span className="rounded-full bg-white/80 px-2.5 py-1 text-[11px] font-medium tabular-nums text-[#6e6e73] ring-1 ring-black/[0.06]">
              {blockCount} 个区块
            </span>
          </div>
        </div>

        {/* Artboard Frame: nodrag/nopan/nowheel isolates Puck block drag-and-drop from React Flow */}
        <div
          className="nodrag nopan nowheel brick-primary-artboard relative overflow-hidden rounded-[20px] bg-white shadow-[0_28px_72px_-16px_rgba(15,23,42,0.16),0_6px_18px_-4px_rgba(15,23,42,0.06),0_0_0_1px_rgba(0,0,0,0.08)]"
          style={{ width, height: primaryArtboardHeight }}
        >
          <Puck.Preview />
          {handActive && (
            <div
              onMouseDown={(e) => {
                if (e.button === 0 || e.button === 1) {
                  e.preventDefault();
                  e.stopPropagation();
                  requestMiddlePan(e.clientX, e.clientY);
                }
              }}
              className={`absolute inset-0 z-20 ${isCanvasPanning ? 'cursor-grabbing' : 'cursor-grab'}`}
            />
          )}
        </div>
      </div>
    );
  },
);
PrimaryArtboardNode.displayName = 'PrimaryArtboardNode';
