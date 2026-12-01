import React, { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { createUsePuck, Render } from '@puckeditor/core';
import type { Node, NodeProps } from '@xyflow/react';
import { ArrowLeftRight, GripHorizontal, Monitor, Smartphone } from 'lucide-react';
import { buildPuckConfig } from '@brick/bricks';
import { pageDocumentToPuckData } from '@brick/spec';
import { useCanvasStore, VIEWPORT_PRESET_WIDTH } from './canvasStore.js';
import { useStudioContext } from './StudioContext.js';
import { useIframeCanvasBridge } from './useIframeCanvasBridge.js';

const usePuckCompanion = createUsePuck();

export type CompanionArtboardNodeData = {
  onMiddlePanStart?: (screenX: number, screenY: number) => void;
};

export type CompanionArtboardNodeType = Node<CompanionArtboardNodeData, 'companionArtboard'>;

function syncHostStylesIntoIframe(targetDoc: Document) {
  const head = targetDoc.head;
  if (!head) return;

  if (!head.querySelector('base')) {
    const base = targetDoc.createElement('base');
    base.href = `${window.location.origin}/`;
    head.prepend(base);
  }

  head.querySelectorAll('[data-companion-synced="true"]').forEach((el) => el.remove());

  window.document.head.querySelectorAll('style, link[rel="stylesheet"]').forEach((node) => {
    const clone = node.cloneNode(true) as HTMLElement;
    clone.setAttribute('data-companion-synced', 'true');
    head.appendChild(clone);
  });

  if (!head.querySelector('#brick-companion-highlight-style')) {
    const style = targetDoc.createElement('style');
    style.id = 'brick-companion-highlight-style';
    style.textContent = `
      html, body {
        margin: 0 !important;
        padding: 0 !important;
        background: #ffffff;
      }
      [data-brick-id] {
        position: relative;
        cursor: pointer;
        transition: outline-color 140ms ease;
      }
      [data-brick-id]:hover {
        outline: 1.5px dashed rgba(0, 113, 227, 0.55);
        outline-offset: -1.5px;
      }
      [data-brick-id][data-companion-selected="true"] {
        outline: 2px solid #0071e3 !important;
        outline-offset: -2px;
      }
    `;
    head.appendChild(style);
  }
}

export const CompanionArtboardNode: React.FC<NodeProps<CompanionArtboardNodeType>> = React.memo(
  ({ data }) => {
    const {
      currentDoc,
      brandTheme,
      customBricks,
      pageDataSource,
      liveApiResponse,
    } = useStudioContext();

    const viewportPreset = useCanvasStore((s) => s.viewportPreset);
    const setViewportPreset = useCanvasStore((s) => s.setViewportPreset);
    const handActive = useCanvasStore((s) => s.canvasTool === 'hand' || s.isSpacePressed);
    const isCanvasPanning = useCanvasStore((s) => s.isCanvasPanning);
    const requestMiddlePan = useCanvasStore((s) => s.requestMiddlePan);

    const dispatch = usePuckCompanion((s) => s.dispatch);
    const selectedItem = usePuckCompanion((s) => s.selectedItem);
    const getSelectorForId = usePuckCompanion((s) => s.getSelectorForId);

    const deferredDoc = useDeferredValue(currentDoc);
    const targetPreset: 'h5' | 'pc' = viewportPreset === 'h5' ? 'pc' : 'h5';
    const width = VIEWPORT_PRESET_WIDTH[targetPreset];
    const title = targetPreset === 'h5' ? '手机 H5 实时镜像' : '桌面 PC 实时镜像';

    const iframeRef = useRef<HTMLIFrameElement | null>(null);
    const [mountNode, setMountNode] = useState<HTMLElement | null>(null);
    const [height, setHeight] = useState<number>(860);

    const selectedBlockId = selectedItem?.props?.id ? String(selectedItem.props.id) : null;

    const companionConfig = useMemo(
      () =>
        buildPuckConfig(brandTheme, customBricks, {
          dataSource: pageDataSource,
          initialApiResponse: liveApiResponse,
          editMode: false,
          uploadedAssets: deferredDoc.assets,
        }),
      [brandTheme, customBricks, pageDataSource, liveApiResponse, deferredDoc.assets],
    );

    const puckData = useMemo(() => pageDocumentToPuckData(deferredDoc), [deferredDoc]);

    const initIframeDocument = useCallback(() => {
      const iframe = iframeRef.current;
      const doc = iframe?.contentDocument;
      if (!doc || !doc.body) return;
      syncHostStylesIntoIframe(doc);

      let container = doc.getElementById('brick-companion-mount');
      if (!container) {
        container = doc.createElement('div');
        container.id = 'brick-companion-mount';
        doc.body.innerHTML = '';
        doc.body.appendChild(container);
      }
      setMountNode(container);
    }, []);

    // Mount portal root & sync stylesheets into the companion iframe
    useEffect(() => {
      initIframeDocument();

      const headObserver = new MutationObserver(() => {
        const doc = iframeRef.current?.contentDocument;
        if (doc) syncHostStylesIntoIframe(doc);
      });
      headObserver.observe(window.document.head, { childList: true, subtree: false });

      return () => {
        headObserver.disconnect();
      };
    }, [initIframeDocument, targetPreset]);

    // Highlight active selected block inside companion iframe
    useEffect(() => {
      const doc = iframeRef.current?.contentDocument;
      if (!doc) return;
      doc.querySelectorAll('[data-companion-selected="true"]').forEach((el) => {
        el.removeAttribute('data-companion-selected');
      });
      if (!selectedBlockId) return;
      const escaped =
        typeof CSS !== 'undefined' && CSS.escape ? CSS.escape(selectedBlockId) : selectedBlockId;
      const match = doc.querySelector(`[data-brick-id="${escaped}"]`);
      if (match) match.setAttribute('data-companion-selected', 'true');
    }, [selectedBlockId, deferredDoc.blocks]);

    const getIframe = useCallback(() => iframeRef.current, []);

    const handleIframeClick = useCallback(
      (e: MouseEvent) => {
        const el = e.target as HTMLElement | null;
        const blockEl = el?.closest?.('[data-brick-id]') as HTMLElement | null;
        if (!blockEl) return;
        const blockId = blockEl.getAttribute('data-brick-id');
        if (!blockId) return;
        const selector = getSelectorForId(blockId);
        if (!selector) return;
        e.preventDefault();
        e.stopPropagation();
        dispatch({ type: 'setUi', ui: { itemSelector: selector }, recordHistory: false });
      },
      [dispatch, getSelectorForId],
    );

    const handleEscape = useCallback(() => {
      dispatch({ type: 'setUi', ui: { itemSelector: null }, recordHistory: false });
    }, [dispatch]);

    useIframeCanvasBridge({
      getIframe,
      onHeightChange: setHeight,
      onIframeClick: handleIframeClick,
      onMiddlePanStart: data?.onMiddlePanStart,
      onEscape: handleEscape,
      injectArtboardStyles: true,
    });

    return (
      <div className="flex flex-col" style={{ width }}>
        {/* Drag Handle Header */}
        <div
          className="brick-artboard-drag-handle mb-2.5 flex cursor-grab items-center justify-between gap-2 px-1 select-none active:cursor-grabbing"
          title="拖动此标题条可在画布上调整镜像画板位置，点击画板内区块可同步选中配置"
        >
          <div className="flex items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-white/92 px-2.5 py-1 text-[12px] font-semibold text-[#1d1d1f] shadow-[0_1px_3px_rgba(0,0,0,0.06)] ring-1 ring-black/[0.08]">
              <GripHorizontal className="h-3.5 w-3.5 text-[#a1a1a6]" />
              {targetPreset === 'h5' ? (
                <Smartphone className="h-3.5 w-3.5 text-[#34c759]" />
              ) : (
                <Monitor className="h-3.5 w-3.5 text-[#34c759]" />
              )}
              <span>{title}</span>
            </span>

            <span className="font-mono text-[11px] font-medium tabular-nums text-[#6e6e73]">
              {width} × {height}
            </span>
          </div>

          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setViewportPreset(targetPreset);
            }}
            className="nodrag inline-flex cursor-pointer items-center gap-1 rounded-full bg-white/90 px-2.5 py-1 text-[11px] font-semibold text-[#0071e3] ring-1 ring-[#0071e3]/22 transition hover:bg-[#0071e3] hover:text-white"
          >
            <ArrowLeftRight className="h-3 w-3" />
            <span>切为主编辑</span>
          </button>
        </div>

        {/* Live Synchronized Mirror Iframe */}
        <div
          className="nodrag nopan nowheel relative overflow-hidden rounded-[20px] bg-white shadow-[0_24px_64px_-16px_rgba(15,23,42,0.13),0_4px_14px_-2px_rgba(15,23,42,0.05),0_0_0_1px_rgba(0,0,0,0.08)]"
          style={{ width, height }}
        >
          <iframe
            ref={iframeRef}
            title={title}
            sandbox="allow-same-origin"
            onLoad={initIframeDocument}
            className="block h-full w-full border-0 bg-white"
          />
          {mountNode &&
            createPortal(
              <Render config={companionConfig as any} data={puckData as any} />,
              mountNode,
            )}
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
CompanionArtboardNode.displayName = 'CompanionArtboardNode';
