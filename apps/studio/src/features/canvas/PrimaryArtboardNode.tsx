import React, { useCallback, useEffect, useRef, useState } from 'react';
import { createUsePuck, Puck } from '@puckeditor/core';
import { Handle, Position, type Node, type NodeProps } from '@xyflow/react';
import {
  ArrowLeft,
  Building2,
  GripHorizontal,
  Home,
  Lock,
  Monitor,
  Plus,
  Rocket,
  Smartphone,
  Sparkles,
  Tablet,
  Unlock,
} from 'lucide-react';
import {
  clampArtboardWidth,
  resolveEffectiveArtboardWidth,
  useCanvasStore,
  type CanvasViewportPreset,
} from './canvasStore.js';
import type { ContextMenuState } from './CanvasContextMenu.js';
import {
  DEFAULT_ARTBOARD_FRAME_OFFSET_Y,
  makeLinkAnchorKey,
  measureIframeRouteAnchors,
  useRouteAnchorStore,
} from './routeAnchors.js';
import { useStudioContext } from './StudioContext.js';
import { useCanvasBlockShortcuts } from './useCanvasBlockShortcuts.js';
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
    const {
      site,
      activePage,
      canvasPreviewMode,
      canGoBackInCanvas,
      onCanvasGoBack,
      onAskAiForSelection,
      onUpdatePageMeta,
    } = useStudioContext();

    const viewportPreset = useCanvasStore((s) => s.viewportPreset);
    const customArtboardWidth = useCanvasStore((s) => s.customArtboardWidth);
    const setCustomArtboardWidth = useCanvasStore((s) => s.setCustomArtboardWidth);
    const zoomPercent = useCanvasStore((s) => s.zoomPercent);
    const primaryArtboardHeight = useCanvasStore((s) => s.primaryArtboardHeight);
    const setPrimaryArtboardHeight = useCanvasStore((s) => s.setPrimaryArtboardHeight);
    const handActive = useCanvasStore((s) => s.canvasTool === 'hand' || s.isSpacePressed);
    const isCanvasPanning = useCanvasStore((s) => s.isCanvasPanning);
    const requestMiddlePan = useCanvasStore((s) => s.requestMiddlePan);
    const isLocked = useCanvasStore((s) => Boolean(s.lockedPageIds[activePage.id]));
    const isMultiSelected = useCanvasStore((s) => s.selectedPageIds.includes(activePage.id));
    const isRecentlyCreated = useCanvasStore((s) => Boolean(s.recentlyCreatedPageIds[activePage.id]));
    const clearRecentlyCreatedPage = useCanvasStore((s) => s.clearRecentlyCreatedPage);
    const togglePageLock = useCanvasStore((s) => s.togglePageLock);
    const toggleSelectedPageId = useCanvasStore((s) => s.toggleSelectedPageId);
    const renamePageRequest = useCanvasStore((s) => s.renamePageRequest);

    useEffect(() => {
      if (!isRecentlyCreated) return undefined;
      const t = window.setTimeout(() => clearRecentlyCreatedPage(activePage.id), 650);
      return () => window.clearTimeout(t);
    }, [activePage.id, clearRecentlyCreatedPage, isRecentlyCreated]);

    const dispatch = usePuckPrimary((s) => s.dispatch);
    const selectedItem = usePuckPrimary((s) => s.selectedItem);
    const content = usePuckPrimary((s) => s.appState.data.content ?? []);
    const blockCount = content.length;

    const { handleKeyShortcut, resolveLabel } = useCanvasBlockShortcuts();

    const [renaming, setRenaming] = useState(false);
    const [draftTitle, setDraftTitle] = useState(activePage.title);
    const renameInputRef = useRef<HTMLInputElement | null>(null);
    const frameRef = useRef<HTMLDivElement | null>(null);

    useEffect(() => {
      if (renamePageRequest?.pageId === activePage.id) {
        setDraftTitle(activePage.title);
        setRenaming(true);
      }
    }, [renamePageRequest, activePage.id, activePage.title]);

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
      if (next && next !== activePage.title) {
        onUpdatePageMeta(activePage.id, { title: next });
      }
    }, [activePage.id, activePage.title, draftTitle, onUpdatePageMeta]);

    const width = resolveEffectiveArtboardWidth(viewportPreset, customArtboardWidth);
    const presetMeta = PRESET_LABEL[viewportPreset];
    const isMultiPage = site.pages.length > 1;
    const isHome = activePage.id === site.homePageId || activePage.isHome;
    const [resizingEdge, setResizingEdge] = useState<'left' | 'right' | null>(null);

    const startEdgeResize = useCallback(
      (side: 'left' | 'right', e: React.PointerEvent) => {
        if (e.button !== 0 || isLocked) return;
        e.preventDefault();
        e.stopPropagation();
        const startClientX = e.clientX;
        const startWidth = width;
        const zoom = Math.max(0.2, zoomPercent / 100);
        setResizingEdge(side);
        const prevCursor = document.body.style.cursor;
        const prevSelect = document.body.style.userSelect;
        document.body.style.cursor = 'ew-resize';
        document.body.style.userSelect = 'none';

        const onMove = (ev: PointerEvent) => {
          const deltaFlowX = (ev.clientX - startClientX) / zoom;
          const nextWidth =
            side === 'right'
              ? clampArtboardWidth(startWidth + deltaFlowX)
              : clampArtboardWidth(startWidth - deltaFlowX);
          setCustomArtboardWidth(nextWidth);
        };

        const onUp = () => {
          setResizingEdge(null);
          document.body.style.cursor = prevCursor;
          document.body.style.userSelect = prevSelect;
          window.removeEventListener('pointermove', onMove);
          window.removeEventListener('pointerup', onUp);
        };

        window.addEventListener('pointermove', onMove);
        window.addEventListener('pointerup', onUp);
      },
      [isLocked, setCustomArtboardWidth, width, zoomPercent],
    );

    const getPrimaryIframe = useCallback(
      () => document.getElementById('preview-frame') as HTMLIFrameElement | null,
      [],
    );

    const handleEscape = useCallback(() => {
      dispatch({ type: 'setUi', ui: { itemSelector: null }, recordHistory: false });
    }, [dispatch]);

    const handleIframeContextMenu = useCallback(
      (e: MouseEvent, hostPos: { clientX: number; clientY: number }) => {
        e.preventDefault();
        const el = e.target instanceof Element ? e.target.closest('[data-brick-id]') : null;
        const brickId = el?.getAttribute('data-brick-id') ?? '';
        if (brickId) {
          const idx = content.findIndex((item) => String((item.props as any)?.id ?? '') === brickId);
          if (idx >= 0) {
            dispatch({
              type: 'setUi',
              ui: { itemSelector: { index: idx, zone: 'root:default-zone' } },
              recordHistory: false,
            });
            const typeName = String(content[idx]!.type);
            window.dispatchEvent(
              new CustomEvent<ContextMenuState>('brick:canvas-context-menu', {
                detail: {
                  kind: 'block',
                  x: hostPos.clientX,
                  y: hostPos.clientY,
                  blockId: brickId,
                  blockIndex: idx,
                  blockLabel: resolveLabel(typeName),
                },
              }),
            );
            return;
          }
        }
        window.dispatchEvent(
          new CustomEvent<ContextMenuState>('brick:canvas-context-menu', {
            detail: {
              kind: 'artboard',
              x: hostPos.clientX,
              y: hostPos.clientY,
              pageId: activePage.id,
            },
          }),
        );
      },
      [activePage.id, content, dispatch, resolveLabel],
    );

    useIframeCanvasBridge({
      getIframe: getPrimaryIframe,
      onHeightChange: setPrimaryArtboardHeight,
      onMiddlePanStart: data?.onMiddlePanStart,
      onEscape: handleEscape,
      onContextMenu: handleIframeContextMenu,
      onKeyShortcut: handleKeyShortcut,
      injectArtboardStyles: true,
    });

    // Throttled measurement of button & module coordinates inside #preview-frame for prototype wiring
    useEffect(() => {
      let timer = 0;
      let retryTimer = 0;
      let ro: ResizeObserver | null = null;
      let mo: MutationObserver | null = null;
      let attachedDoc: Document | null = null;
      let disposed = false;

      const measureNow = () => {
        if (disposed) return;
        const iframe = getPrimaryIframe();
        const doc = iframe?.contentDocument;
        if (!doc || !doc.body) return;
        const frameOffsetY = frameRef.current?.offsetTop ?? DEFAULT_ARTBOARD_FRAME_OFFSET_Y;
        const snap = measureIframeRouteAnchors({
          pageId: activePage.id,
          iframeDoc: doc,
          frameOffsetY,
          artboardWidth: width,
          artboardHeight: primaryArtboardHeight,
          resolveBlockLabel: (blockType) => resolveLabel(blockType),
        });
        useRouteAnchorStore.getState().setPageSnapshot(snap);
      };

      const scheduleMeasure = () => {
        if (timer) window.clearTimeout(timer);
        timer = window.setTimeout(() => {
          timer = 0;
          measureNow();
        }, 90);
      };

      const onIframeMouseMove = (e: MouseEvent) => {
        const el = e.target instanceof Element ? e.target.closest<HTMLElement>('[data-brick-link-field]') : null;
        if (!el) {
          if (useRouteAnchorStore.getState().hoveredLinkKey?.startsWith(`${activePage.id}::`)) {
            useRouteAnchorStore.getState().setHoveredLinkKey(null);
          }
          return;
        }
        const fieldPath = el.getAttribute('data-brick-link-field') ?? '';
        const blockId =
          el.getAttribute('data-brick-block-id') ??
          el.closest<HTMLElement>('[data-brick-id]')?.getAttribute('data-brick-id') ??
          '';
        if (fieldPath && blockId) {
          useRouteAnchorStore.getState().setHoveredLinkKey(
            makeLinkAnchorKey(activePage.id, blockId, fieldPath),
          );
        }
      };

      const onIframeMouseLeave = () => {
        if (useRouteAnchorStore.getState().hoveredLinkKey?.startsWith(`${activePage.id}::`)) {
          useRouteAnchorStore.getState().setHoveredLinkKey(null);
        }
      };

      const attach = () => {
        if (disposed) return;
        const iframe = getPrimaryIframe();
        const doc = iframe?.contentDocument;
        if (!doc || !doc.body) {
          retryTimer = window.setTimeout(attach, 140);
          return;
        }
        attachedDoc = doc;
        measureNow();
        ro = new ResizeObserver(scheduleMeasure);
        ro.observe(doc.body);
        mo = new MutationObserver(scheduleMeasure);
        mo.observe(doc.body, {
          childList: true,
          subtree: true,
          attributes: true,
          attributeFilter: ['href', 'data-brick-link-field', 'data-brick-id', 'class', 'style'],
        });
        doc.addEventListener('mousemove', onIframeMouseMove, { passive: true });
        doc.addEventListener('mouseleave', onIframeMouseLeave);
      };

      attach();
      return () => {
        disposed = true;
        if (timer) window.clearTimeout(timer);
        if (retryTimer) window.clearTimeout(retryTimer);
        ro?.disconnect();
        mo?.disconnect();
        if (attachedDoc) {
          attachedDoc.removeEventListener('mousemove', onIframeMouseMove);
          attachedDoc.removeEventListener('mouseleave', onIframeMouseLeave);
        }
      };
    }, [activePage.id, content, getPrimaryIframe, primaryArtboardHeight, resolveLabel, width]);

    return (
      <div
        className={`relative flex flex-col ${isRecentlyCreated ? 'brick-artboard-enter' : ''}`}
        style={{ width }}
      >
        {/* Left/Right Route Flow Handles */}
        <Handle
          type="target"
          position={Position.Left}
          id="route-in"
          className="!h-3 !w-3 !border-2 !border-white !bg-[#0071e3] !opacity-0"
          style={{ top: 180 }}
        />
        <Handle
          type="source"
          position={Position.Right}
          id="route-out"
          className="!h-3 !w-3 !border-2 !border-white !bg-[#0071e3] !opacity-0"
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
              : '拖动此标题条移动画板 · 双击重命名 · Alt+拖拽克隆整页 · Shift+点击多选'
          }
          onClick={(e) => {
            if (e.shiftKey) {
              e.stopPropagation();
              toggleSelectedPageId(activePage.id);
            }
          }}
          onContextMenu={(e) => {
            e.preventDefault();
            e.stopPropagation();
            window.dispatchEvent(
              new CustomEvent<ContextMenuState>('brick:canvas-context-menu', {
                detail: {
                  kind: 'artboard',
                  x: e.clientX,
                  y: e.clientY,
                  pageId: activePage.id,
                },
              }),
            );
          }}
        >
          <div className="flex min-w-0 items-center gap-2">
            <span
              onDoubleClick={(e) => {
                e.stopPropagation();
                setDraftTitle(activePage.title);
                setRenaming(true);
              }}
              className={`inline-flex min-w-0 items-center gap-1.5 rounded-full bg-white/95 px-2.5 py-1 text-[12px] font-semibold text-[#1d1d1f] shadow-[0_1px_3px_rgba(0,0,0,0.07)] ring-1 ${
                isMultiSelected ? 'ring-2 ring-[#0071e3]' : 'ring-[#0071e3]/25'
              }`}
            >
              <GripHorizontal className="h-3.5 w-3.5 shrink-0 text-[#a1a1a6]" />
              {isMultiPage && isHome ? (
                <Home className="h-3.5 w-3.5 shrink-0 text-[#0071e3]" />
              ) : (
                presetMeta.icon
              )}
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
                <span className="max-w-[200px] truncate">
                  {isMultiPage ? activePage.title : presetMeta.title}
                </span>
              )}
              {isMultiPage && (
                <span className="rounded-full bg-black/[0.05] px-1.5 py-[1px] font-mono text-[10px] font-medium text-[#6e6e73]">
                  {activePage.slug}
                </span>
              )}
              <span className="shrink-0 rounded-full bg-[#0071e3]/10 px-1.5 py-[1px] text-[10px] font-semibold text-[#0071e3]">
                {canvasPreviewMode === 'interactive' ? '试玩中' : '编辑中'}
              </span>
            </span>

            <span className="inline-flex shrink-0 items-center gap-1 font-mono text-[11px] font-medium tabular-nums text-[#6e6e73]">
              <span>
                {width} × {primaryArtboardHeight}
              </span>
              {customArtboardWidth !== null && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setCustomArtboardWidth(null);
                  }}
                  title="当前为自由调宽尺寸，点击恢复预设宽度"
                  className="nodrag cursor-pointer rounded-full bg-[#0071e3]/12 px-1.5 py-[1px] font-sans text-[9.5px] font-semibold text-[#0071e3] hover:bg-[#0071e3]/20"
                >
                  自定义 · 重置
                </button>
              )}
            </span>
          </div>

          <div className="nodrag flex shrink-0 items-center gap-1.5">
            {canvasPreviewMode === 'interactive' && canGoBackInCanvas && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onCanvasGoBack();
                }}
                className="inline-flex cursor-pointer items-center gap-1 rounded-full bg-white/95 px-2.5 py-1 text-[11px] font-semibold text-[#1d1d1f] shadow-xs ring-1 ring-black/[0.08] transition hover:bg-black/[0.04]"
              >
                <ArrowLeft className="h-3 w-3" />
                <span>返回上一页</span>
              </button>
            )}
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
            <button
              type="button"
              aria-label={isLocked ? '解锁画板位置' : '锁定画板位置'}
              title={isLocked ? '解锁画板位置' : '锁定画板位置'}
              onClick={(e) => {
                e.stopPropagation();
                togglePageLock(activePage.id);
              }}
              className={`inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded-full ring-1 transition ${
                isLocked
                  ? 'bg-[#0071e3]/12 text-[#0071e3] ring-[#0071e3]/30'
                  : 'bg-white/90 text-[#6e6e73] ring-black/[0.07] hover:text-[#1d1d1f]'
              }`}
            >
              {isLocked ? <Lock className="h-3 w-3" /> : <Unlock className="h-3 w-3" />}
            </button>
            <span className="rounded-full bg-white/80 px-2.5 py-1 text-[11px] font-medium tabular-nums text-[#6e6e73] ring-1 ring-black/[0.06]">
              {blockCount} 个区块
            </span>
          </div>
        </div>

        {/* Artboard Frame + Stepless Left/Right Width Resize Handles */}
        <div className="group/artboard-frame relative">
          <div
            ref={frameRef}
            className={`nodrag nopan nowheel brick-primary-artboard relative overflow-hidden rounded-[20px] bg-white shadow-[0_28px_72px_-16px_rgba(15,23,42,0.16),0_6px_18px_-4px_rgba(15,23,42,0.06),0_0_0_1px_rgba(0,0,0,0.08)] ${
              isMultiSelected ? 'ring-2 ring-[#0071e3] ring-offset-4 ring-offset-[#e9eaef]' : ''
            } ${resizingEdge ? 'ring-2 ring-[#0071e3]/75' : ''}`}
            style={{ width, height: primaryArtboardHeight }}
          >
          <Puck.Preview />
          {blockCount === 0 && canvasPreviewMode === 'edit' && !handActive && (
            <div className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center p-6">
              <div className="liquid-glass-light-popover pointer-events-auto w-full max-w-[440px] rounded-[24px] p-5 text-[#1d1d1f]">
                <div className="relative z-10">
                  <div className="flex items-center gap-2.5">
                    <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#0071e3]/12 text-[#0071e3]">
                      <Sparkles className="h-4.5 w-4.5" />
                    </span>
                    <div>
                      <h3 className="text-[14px] font-semibold tracking-[-0.01em] text-[#1d1d1f]">
                        从空白画板开始搭建
                      </h3>
                      <p className="text-[11.5px] text-[#6e6e73]">
                        {isMultiPage
                          ? `当前页「${activePage.title}」暂无区块，AI 可一键构建或自由拖入积木`
                          : '支持 AI 一键生成多页应用与路由，或从左侧积木库拖入首个区块'}
                      </p>
                    </div>
                  </div>

                  <div className="mt-4 space-y-2">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        useCanvasStore.getState().requestAiRun({
                          prompt:
                            '帮我打造一个包含活动主会场、爆款商品详情页与预约领券页的 3 页品牌营销活动站点，自动配齐顶部导航、倒计时、商品矩阵与跨页按钮路由',
                          generationScope: 'multi-page',
                          mode: 'build',
                        });
                      }}
                      className="flex w-full cursor-pointer items-center justify-between gap-3 rounded-2xl bg-[#0071e3] px-3.5 py-2.5 text-left text-white shadow-[0_6px_18px_rgba(0,113,227,0.28)] transition hover:bg-[#0077ed] active:scale-[0.985]"
                    >
                      <span className="flex items-center gap-2.5">
                        <Rocket className="h-4 w-4 shrink-0" />
                        <span>
                          <span className="block text-[12.5px] font-semibold">
                            AI 一键生成 3 页营销活动
                          </span>
                          <span className="block text-[10.5px] text-white/80">
                            主会场 + 商品详情 + 留资领券，含全站路由连线
                          </span>
                        </span>
                      </span>
                      <span className="shrink-0 rounded-full bg-white/20 px-2 py-0.5 text-[10px] font-semibold">
                        推荐
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        useCanvasStore.getState().requestAiRun({
                          prompt:
                            '帮我搭建一个 4 页品牌官网：首页（品牌主张与核心能力）、产品与方案页、套餐定价页与预约咨询页，自动生成导航栏与跨页按钮路由',
                          generationScope: 'multi-page',
                          mode: 'build',
                        });
                      }}
                      className="liquid-glass-chip flex w-full cursor-pointer items-center gap-2.5 rounded-2xl px-3.5 py-2.5 text-left active:scale-[0.985]"
                    >
                      <Building2 className="h-4 w-4 shrink-0 text-[#5856d6]" />
                      <span>
                        <span className="block text-[12.5px] font-semibold text-[#1d1d1f]">
                          AI 生成 4 页品牌官网
                        </span>
                        <span className="block text-[10.5px] text-[#6e6e73]">
                          首页 + 产品方案 + 定价套餐 + 预约联系
                        </span>
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        useCanvasStore.getState().setActiveRailPanel('blocks');
                      }}
                      className="liquid-glass-chip flex w-full cursor-pointer items-center gap-2.5 rounded-2xl px-3.5 py-2.5 text-left active:scale-[0.985]"
                    >
                      <Plus className="h-4 w-4 shrink-0 text-[#0071e3]" />
                      <span>
                        <span className="block text-[12.5px] font-semibold text-[#1d1d1f]">
                          拖入首个积木
                        </span>
                        <span className="block text-[10.5px] text-[#6e6e73]">
                          打开左侧积木库，自由拖拽或点击插入区块
                        </span>
                      </span>
                    </button>
                  </div>
                </div>
              </div>
            </div>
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

          {/* Left / Right Stepless Edge Resize Handles (320px ~ 1920px; double-click resets preset) */}
          {!isLocked && !handActive && (
            <>
              <div
                role="separator"
                aria-orientation="vertical"
                aria-label="拖动左侧边缘无级调整画板宽度（双击恢复预设）"
                title="左右拖动无级调宽（320~1920px）· 双击恢复预设宽度"
                onPointerDown={(e) => startEdgeResize('left', e)}
                onDoubleClick={(e) => {
                  e.stopPropagation();
                  setCustomArtboardWidth(null);
                }}
                className="nodrag nopan group/resize-l absolute top-10 bottom-10 -left-3 z-30 flex w-4 cursor-ew-resize items-center justify-center"
              >
                <span
                  className={`h-16 w-1 rounded-full transition-all ${
                    resizingEdge === 'left'
                      ? 'h-24 w-1.5 bg-[#0071e3] opacity-100 shadow-[0_0_12px_rgba(0,113,227,0.45)]'
                      : 'bg-[#0071e3]/55 opacity-0 group-hover/artboard-frame:opacity-65 group-hover/resize-l:!opacity-100'
                  }`}
                />
              </div>
              <div
                role="separator"
                aria-orientation="vertical"
                aria-label="拖动右侧边缘无级调整画板宽度（双击恢复预设）"
                title="左右拖动无级调宽（320~1920px）· 双击恢复预设宽度"
                onPointerDown={(e) => startEdgeResize('right', e)}
                onDoubleClick={(e) => {
                  e.stopPropagation();
                  setCustomArtboardWidth(null);
                }}
                className="nodrag nopan group/resize-r absolute top-10 bottom-10 -right-3 z-30 flex w-4 cursor-ew-resize items-center justify-center"
              >
                <span
                  className={`h-16 w-1 rounded-full transition-all ${
                    resizingEdge === 'right'
                      ? 'h-24 w-1.5 bg-[#0071e3] opacity-100 shadow-[0_0_12px_rgba(0,113,227,0.45)]'
                      : 'bg-[#0071e3]/55 opacity-0 group-hover/artboard-frame:opacity-65 group-hover/resize-r:!opacity-100'
                  }`}
                />
              </div>
            </>
          )}

          {resizingEdge && (
            <div className="pointer-events-none fixed inset-0 z-40 cursor-ew-resize" />
          )}
          {resizingEdge && (
            <div className="pointer-events-none absolute -top-9 left-1/2 z-50 -translate-x-1/2 rounded-full bg-[#0071e3] px-3 py-1 font-mono text-[11px] font-semibold tabular-nums text-white shadow-[0_4px_14px_rgba(0,113,227,0.4)]">
              {width} px
            </div>
          )}
        </div>
      </div>
    );
  },
);
PrimaryArtboardNode.displayName = 'PrimaryArtboardNode';
