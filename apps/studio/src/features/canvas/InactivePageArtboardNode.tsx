import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Render } from '@puckeditor/core';
import { Handle, Position, type Node, type NodeProps } from '@xyflow/react';
import { Copy, GripHorizontal, Home, Lock, Pencil, Trash2, Unlock } from 'lucide-react';
import { buildPuckConfig } from '@brick/bricks';
import { BRICK_CATALOG_MAP } from '@brick/bricks/catalog';
import {
  pageDocumentToPuckData,
  type CustomBrickSpec,
  type SitePage,
  type SitePageSummary,
} from '@brick/spec';
import { resolveEffectiveArtboardWidth, useCanvasStore } from './canvasStore.js';
import type { ContextMenuState } from './CanvasContextMenu.js';
import {
  DEFAULT_ARTBOARD_FRAME_OFFSET_Y,
  measureIframeRouteAnchors,
  useRouteAnchorStore,
} from './routeAnchors.js';
import { useStudioContext } from './StudioContext.js';

export type InactivePageArtboardNodeData = {
  page: SitePage;
};

export type InactivePageArtboardNodeType = Node<
  InactivePageArtboardNodeData,
  'inactivePageArtboard'
>;

function syncHostStylesIntoPreviewIframe(targetDoc: Document) {
  const head = targetDoc.head;
  if (!head) return;

  if (!head.querySelector('base')) {
    const base = targetDoc.createElement('base');
    base.href = `${window.location.origin}/`;
    head.prepend(base);
  }

  head.querySelectorAll('[data-page-preview-synced="true"]').forEach((el) => el.remove());
  window.document.head.querySelectorAll('style, link[rel="stylesheet"]').forEach((node) => {
    const clone = node.cloneNode(true) as HTMLElement;
    clone.setAttribute('data-page-preview-synced', 'true');
    head.appendChild(clone);
  });

  if (!head.querySelector('#brick-inactive-page-style')) {
    const style = targetDoc.createElement('style');
    style.id = 'brick-inactive-page-style';
    style.textContent = `
      html, body {
        margin: 0 !important;
        padding: 0 !important;
        background: #ffffff;
        overflow: hidden !important;
      }
    `;
    head.appendChild(style);
  }
}

interface InactivePagePreviewFrameProps {
  page: SitePage;
  width: number;
  sitePages: SitePageSummary[];
  customBricks: CustomBrickSpec[];
  handActive: boolean;
  isCanvasPanning: boolean;
  isMultiSelected: boolean;
  onSelectPage: (pageId: string) => void;
  onToggleSelectPage: (pageId: string) => void;
  onContextMenuArtboard: (clientX: number, clientY: number, pageId: string) => void;
  onMiddlePan: (clientX: number, clientY: number) => void;
}

/**
 * Isolated memoized iframe renderer for inactive pages so typing or editing
 * on the active primary artboard does not trigger re-renders of sibling pages.
 */
const InactivePagePreviewFrame = React.memo<InactivePagePreviewFrameProps>(
  ({
    page,
    width,
    sitePages,
    customBricks,
    handActive,
    isCanvasPanning,
    isMultiSelected,
    onSelectPage,
    onToggleSelectPage,
    onContextMenuArtboard,
    onMiddlePan,
  }) => {
    const iframeRef = useRef<HTMLIFrameElement | null>(null);
    const frameRef = useRef<HTMLDivElement | null>(null);
    const [mountNode, setMountNode] = useState<HTMLElement | null>(null);
    const [height, setHeight] = useState<number>(820);

    const previewConfig = useMemo(
      () =>
        buildPuckConfig(page.document.theme, customBricks, {
          dataSource: page.document.dataSource,
          editMode: true,
          uploadedAssets: page.document.assets,
          sitePages,
          activePageId: page.id,
        }),
      [page.document.theme, page.document.dataSource, page.document.assets, page.id, customBricks, sitePages],
    );

    const puckData = useMemo(() => pageDocumentToPuckData(page.document), [page.document]);

    const initIframeDocument = useCallback(() => {
      const iframe = iframeRef.current;
      const doc = iframe?.contentDocument;
      if (!doc || !doc.body) return;
      syncHostStylesIntoPreviewIframe(doc);

      let container = doc.getElementById('brick-page-preview-mount');
      if (!container) {
        container = doc.createElement('div');
        container.id = 'brick-page-preview-mount';
        doc.body.innerHTML = '';
        doc.body.appendChild(container);
      }
      setMountNode(container);
    }, []);

    useEffect(() => {
      initIframeDocument();
      const headObserver = new MutationObserver(() => {
        const doc = iframeRef.current?.contentDocument;
        if (doc) syncHostStylesIntoPreviewIframe(doc);
      });
      headObserver.observe(window.document.head, { childList: true, subtree: false });
      return () => headObserver.disconnect();
    }, [initIframeDocument, width]);

    useEffect(() => {
      if (!mountNode) return;
      let anchorTimer = 0;

      const measureAnchors = () => {
        const doc = iframeRef.current?.contentDocument;
        if (!doc || !doc.body) return;
        const frameOffsetY = frameRef.current?.offsetTop ?? DEFAULT_ARTBOARD_FRAME_OFFSET_Y;
        const measuredH = Math.max(680, Math.min(4800, Math.ceil(mountNode.scrollHeight || 820)));
        const snap = measureIframeRouteAnchors({
          pageId: page.id,
          iframeDoc: doc,
          frameOffsetY,
          artboardWidth: width,
          artboardHeight: measuredH,
          resolveBlockLabel: (blockType) =>
            BRICK_CATALOG_MAP.get(blockType)?.meta.label ??
            customBricks.find((c) => c.name === blockType)?.label ??
            blockType,
        });
        useRouteAnchorStore.getState().setPageSnapshot(snap);
      };

      const scheduleAnchorMeasure = () => {
        if (anchorTimer) window.clearTimeout(anchorTimer);
        anchorTimer = window.setTimeout(() => {
          anchorTimer = 0;
          measureAnchors();
        }, 120);
      };

      const measure = () => {
        const nextH = Math.max(680, Math.min(4800, Math.ceil(mountNode.scrollHeight || 820)));
        setHeight((prev) => (Math.abs(prev - nextH) > 8 ? nextH : prev));
        scheduleAnchorMeasure();
      };
      measure();
      const ro = new ResizeObserver(measure);
      ro.observe(mountNode);
      const mo = new MutationObserver(scheduleAnchorMeasure);
      mo.observe(mountNode, {
        childList: true,
        subtree: true,
        attributes: true,
        attributeFilter: ['href', 'data-brick-link-field', 'data-brick-id'],
      });
      return () => {
        if (anchorTimer) window.clearTimeout(anchorTimer);
        ro.disconnect();
        mo.disconnect();
      };
    }, [customBricks, mountNode, page.document.blocks, page.id, width]);

    return (
      <div
        ref={frameRef}
        role="button"
        tabIndex={0}
        onClick={(e) => {
          if (handActive) return;
          e.stopPropagation();
          if (e.shiftKey) {
            onToggleSelectPage(page.id);
            return;
          }
          onSelectPage(page.id);
        }}
        onContextMenu={(e) => {
          e.preventDefault();
          e.stopPropagation();
          onContextMenuArtboard(e.clientX, e.clientY, page.id);
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            onSelectPage(page.id);
          }
        }}
        onMouseDown={(e) => {
          if (handActive && (e.button === 0 || e.button === 1)) {
            e.preventDefault();
            e.stopPropagation();
            onMiddlePan(e.clientX, e.clientY);
          }
        }}
        className={`nodrag relative overflow-hidden rounded-[20px] bg-white opacity-95 shadow-[0_20px_54px_-16px_rgba(15,23,42,0.12),0_4px_14px_-2px_rgba(15,23,42,0.05),0_0_0_1px_rgba(0,0,0,0.08)] transition-all duration-200 hover:opacity-100 hover:ring-2 hover:ring-[#0071e3]/45 ${
          isMultiSelected ? 'ring-2 ring-[#0071e3] ring-offset-4 ring-offset-[#e9eaef]' : ''
        } ${handActive ? (isCanvasPanning ? 'cursor-grabbing' : 'cursor-grab') : 'cursor-pointer'}`}
        style={{ width, height }}
      >
        <iframe
          ref={iframeRef}
          title={`页面预览 - ${page.title}`}
          sandbox="allow-same-origin"
          onLoad={initIframeDocument}
          className="pointer-events-none block h-full w-full border-0 bg-white"
        />
        {mountNode &&
          createPortal(
            <Render config={previewConfig as any} data={puckData as any} />,
            mountNode,
          )}

        {!handActive && (
          <div className="pointer-events-none absolute inset-0 flex items-start justify-center bg-[#0071e3]/0 pt-6 opacity-0 transition-all duration-150 group-hover/page:bg-[#0071e3]/[0.03] group-hover/page:opacity-100">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-[#1d1d1f]/88 px-3.5 py-1.5 text-[12px] font-semibold text-white shadow-lg backdrop-blur-md">
              <Pencil className="h-3.5 w-3.5" />
              <span>点击切换至「{page.title}」编辑</span>
            </span>
          </div>
        )}
      </div>
    );
  },
  (prev, next) =>
    prev.page === next.page &&
    prev.width === next.width &&
    prev.sitePages === next.sitePages &&
    prev.customBricks === next.customBricks &&
    prev.handActive === next.handActive &&
    prev.isCanvasPanning === next.isCanvasPanning &&
    prev.isMultiSelected === next.isMultiSelected,
);
InactivePagePreviewFrame.displayName = 'InactivePagePreviewFrame';

/**
 * Lightweight static preview artboard for non-active pages on the multi-page infinite canvas.
 */
export const InactivePageArtboardNode: React.FC<NodeProps<InactivePageArtboardNodeType>> =
  React.memo(({ data }) => {
    const { page } = data;
    const {
      site,
      sitePages,
      customBricks,
      onSelectPage,
      onDuplicatePage,
      onUpdatePageMeta,
      onSetHomePage,
      onDeletePage,
    } = useStudioContext();

    const viewportPreset = useCanvasStore((s) => s.viewportPreset);
    const customArtboardWidth = useCanvasStore((s) => s.customArtboardWidth);
    const handActive = useCanvasStore((s) => s.canvasTool === 'hand' || s.isSpacePressed);
    const isCanvasPanning = useCanvasStore((s) => s.isCanvasPanning);
    const requestMiddlePan = useCanvasStore((s) => s.requestMiddlePan);
    const isLocked = useCanvasStore((s) => Boolean(s.lockedPageIds[page.id]));
    const isMultiSelected = useCanvasStore((s) => s.selectedPageIds.includes(page.id));
    const isRecentlyCreated = useCanvasStore((s) => Boolean(s.recentlyCreatedPageIds[page.id]));
    const clearRecentlyCreatedPage = useCanvasStore((s) => s.clearRecentlyCreatedPage);
    const togglePageLock = useCanvasStore((s) => s.togglePageLock);
    const toggleSelectedPageId = useCanvasStore((s) => s.toggleSelectedPageId);
    const renamePageRequest = useCanvasStore((s) => s.renamePageRequest);

    useEffect(() => {
      if (!isRecentlyCreated) return undefined;
      const t = window.setTimeout(() => clearRecentlyCreatedPage(page.id), 650);
      return () => window.clearTimeout(t);
    }, [clearRecentlyCreatedPage, isRecentlyCreated, page.id]);

    const width = resolveEffectiveArtboardWidth(viewportPreset, customArtboardWidth);
    const [renaming, setRenaming] = useState(false);
    const [draftTitle, setDraftTitle] = useState(page.title);
    const renameInputRef = useRef<HTMLInputElement | null>(null);

    useEffect(() => {
      if (renamePageRequest?.pageId === page.id) {
        setDraftTitle(page.title);
        setRenaming(true);
      }
    }, [renamePageRequest, page.id, page.title]);

    useEffect(() => {
      if (renaming) {
        window.requestAnimationFrame(() => {
          renameInputRef.current?.focus();
          renameInputRef.current?.select();
        });
      }
    }, [renaming]);

    const commitRename = useCallback(() => {
      const next = draftTitle.trim();
      setRenaming(false);
      if (next && next !== page.title) {
        onUpdatePageMeta(page.id, { title: next });
      }
    }, [draftTitle, onUpdatePageMeta, page.id, page.title]);

    const handleContextMenuArtboard = useCallback(
      (clientX: number, clientY: number, pageId: string) => {
        window.dispatchEvent(
          new CustomEvent<ContextMenuState>('brick:canvas-context-menu', {
            detail: { kind: 'artboard', x: clientX, y: clientY, pageId },
          }),
        );
      },
      [],
    );

    const isHome = page.id === site.homePageId || page.isHome;
    const canDelete = site.pages.length > 1;

    return (
      <div
        className={`group/page flex flex-col ${isRecentlyCreated ? 'brick-artboard-enter' : ''}`}
        style={{ width }}
      >
        {/* Hidden React Flow Handles (precise button/module anchors are rendered by RouteFlowEdge) */}
        <Handle
          type="target"
          position={Position.Left}
          id="route-in"
          className="!pointer-events-none !h-2 !w-2 !opacity-0"
          style={{ top: 180 }}
        />
        <Handle
          type="source"
          position={Position.Right}
          id="route-out"
          className="!pointer-events-none !h-2 !w-2 !opacity-0"
          style={{ top: 180 }}
        />

        {/* Drag Handle Header Bar */}
        <div
          className={`brick-artboard-drag-handle mb-2.5 flex items-center justify-between gap-2 px-1 select-none ${
            isLocked ? 'cursor-default' : 'cursor-grab active:cursor-grabbing'
          }`}
          title={
            isLocked
              ? '画板位置已锁定（点击锁图标解锁）'
              : '拖动移动位置 · 双击重命名 · Alt+拖拽克隆整页 · Shift+点击多选'
          }
          onClick={(e) => {
            if (e.shiftKey) {
              e.stopPropagation();
              toggleSelectedPageId(page.id);
            }
          }}
          onContextMenu={(e) => {
            e.preventDefault();
            e.stopPropagation();
            handleContextMenuArtboard(e.clientX, e.clientY, page.id);
          }}
        >
          <div className="flex min-w-0 items-center gap-2">
            <span
              onDoubleClick={(e) => {
                e.stopPropagation();
                setDraftTitle(page.title);
                setRenaming(true);
              }}
              className={`inline-flex min-w-0 items-center gap-1.5 rounded-full bg-white/90 px-2.5 py-1 text-[12px] font-semibold text-[#1d1d1f] shadow-[0_1px_3px_rgba(0,0,0,0.06)] ring-1 ${
                isMultiSelected ? 'ring-2 ring-[#0071e3]' : 'ring-black/[0.08]'
              }`}
            >
              <GripHorizontal className="h-3.5 w-3.5 shrink-0 text-[#a1a1a6]" />
              {isHome && <Home className="h-3 w-3 shrink-0 text-[#0071e3]" />}
              {renaming ? (
                <input
                  ref={renameInputRef}
                  type="text"
                  value={draftTitle}
                  onChange={(e) => setDraftTitle(e.target.value)}
                  onKeyDown={(e) => {
                    e.stopPropagation();
                    if (e.key === 'Enter') commitRename();
                    if (e.key === 'Escape') setRenaming(false);
                  }}
                  onBlur={commitRename}
                  onClick={(e) => e.stopPropagation()}
                  className="nodrag w-[140px] rounded bg-black/[0.05] px-1.5 py-0.5 text-[12px] font-semibold text-[#1d1d1f] outline-none ring-1 ring-[#0071e3]"
                />
              ) : (
                <span className="max-w-[200px] truncate">{page.title}</span>
              )}
              <span className="rounded-full bg-black/[0.05] px-1.5 py-[1px] font-mono text-[10px] font-medium text-[#6e6e73]">
                {page.slug}
              </span>
            </span>

            <span className="shrink-0 rounded-full bg-white/75 px-2 py-0.5 text-[10.5px] font-medium tabular-nums text-[#6e6e73] ring-1 ring-black/[0.05]">
              {page.document.blocks.length} 区块
            </span>
          </div>

          <div className="nodrag flex shrink-0 items-center gap-1">
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onSelectPage(page.id);
              }}
              className="inline-flex cursor-pointer items-center gap-1 rounded-full bg-white/95 px-2.5 py-1 text-[11px] font-semibold text-[#0071e3] shadow-xs ring-1 ring-[#0071e3]/22 transition hover:bg-[#0071e3] hover:text-white"
            >
              <Pencil className="h-3 w-3" />
              <span>编辑此页</span>
            </button>

            <button
              type="button"
              aria-label={isLocked ? '解锁画板位置' : '锁定画板位置'}
              title={isLocked ? '解锁画板位置' : '锁定画板位置'}
              onClick={(e) => {
                e.stopPropagation();
                togglePageLock(page.id);
              }}
              className={`inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded-full ring-1 transition ${
                isLocked
                  ? 'bg-[#0071e3]/12 text-[#0071e3] ring-[#0071e3]/30'
                  : 'bg-white/90 text-[#6e6e73] ring-black/[0.07] hover:text-[#1d1d1f]'
              }`}
            >
              {isLocked ? <Lock className="h-3 w-3" /> : <Unlock className="h-3 w-3" />}
            </button>

            {!isHome && (
              <button
                type="button"
                aria-label="设为主页"
                title="设为主页"
                onClick={(e) => {
                  e.stopPropagation();
                  onSetHomePage(page.id);
                }}
                className="inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded-full bg-white/90 text-[#6e6e73] ring-1 ring-black/[0.07] transition hover:text-[#0071e3]"
              >
                <Home className="h-3 w-3" />
              </button>
            )}

            <button
              type="button"
              aria-label="复制页面"
              title="复制页面"
              onClick={(e) => {
                e.stopPropagation();
                onDuplicatePage(page.id);
              }}
              className="inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded-full bg-white/90 text-[#6e6e73] ring-1 ring-black/[0.07] transition hover:text-[#1d1d1f]"
            >
              <Copy className="h-3 w-3" />
            </button>

            {canDelete && (
              <button
                type="button"
                aria-label="删除页面"
                title="删除页面"
                onClick={(e) => {
                  e.stopPropagation();
                  onDeletePage(page.id);
                }}
                className="inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded-full bg-white/90 text-[#6e6e73] ring-1 ring-black/[0.07] transition hover:bg-red-50 hover:text-red-600"
              >
                <Trash2 className="h-3 w-3" />
              </button>
            )}
          </div>
        </div>

        <InactivePagePreviewFrame
          page={page}
          width={width}
          sitePages={sitePages}
          customBricks={customBricks}
          handActive={handActive}
          isCanvasPanning={isCanvasPanning}
          isMultiSelected={isMultiSelected}
          onSelectPage={onSelectPage}
          onToggleSelectPage={toggleSelectedPageId}
          onContextMenuArtboard={handleContextMenuArtboard}
          onMiddlePan={requestMiddlePan}
        />
      </div>
    );
  });

InactivePageArtboardNode.displayName = 'InactivePageArtboardNode';
