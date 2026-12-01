import React, { useEffect, useRef } from 'react';
import { createUsePuck, Puck } from '@puckeditor/core';
import { AnimatePresence, motion } from 'motion/react';
import { Pin, PinOff, SlidersHorizontal, X } from 'lucide-react';
import { useCanvasStore } from '../canvas/canvasStore.js';

const usePuckInspectorShell = createUsePuck();
const INSPECTOR_EASE = [0.22, 1, 0.36, 1] as const;
const NARROW_VIEWPORT_BREAKPOINT = 1360;

/**
 * Click-to-Inspect Floating Parameter Card:
 * - Hidden by default when nothing is selected, maximizing infinite canvas breathing room.
 * - Slides smoothly into view on the right whenever any block is clicked (on primary or companion artboard).
 * - Supports Pinning for prolonged manual editing sessions and 1-click dismissal back to pure canvas.
 * - On narrow viewports (< 1360px) when unpinned, mutually yields with the left CanvasToolRail drawer.
 */
export const FloatingInspector: React.FC = () => {
  const selectedItem = usePuckInspectorShell((s) => s.selectedItem);
  const itemSelector = usePuckInspectorShell((s) => s.appState.ui.itemSelector);
  const config = usePuckInspectorShell((s) => s.config);
  const dispatch = usePuckInspectorShell((s) => s.dispatch);

  const activeRailPanel = useCanvasStore((s) => s.activeRailPanel);
  const setActiveRailPanel = useCanvasStore((s) => s.setActiveRailPanel);
  const inspectorPinned = useCanvasStore((s) => s.inspectorPinned);
  const toggleInspectorPinned = useCanvasStore((s) => s.toggleInspectorPinned);
  const setInspectorPinned = useCanvasStore((s) => s.setInspectorPinned);

  const selectionKey = selectedItem
    ? `${itemSelector?.zone ?? 'root:default-zone'}:${itemSelector?.index ?? -1}:${String((selectedItem.props as any)?.id ?? selectedItem.type)}`
    : null;

  const selectionKeyRef = useRef<string | null>(selectionKey);
  const prevSelectionKeyRef = useRef<string | null>(selectionKey);
  const prevRailPanelRef = useRef(activeRailPanel);

  useEffect(() => {
    selectionKeyRef.current = selectionKey;
  }, [selectionKey]);

  // Narrow-screen (< 1360px) mutual exclusion when not pinned:
  // Selecting a canvas block to reveal FloatingInspector gently closes the left rail drawer.
  useEffect(() => {
    const prev = prevSelectionKeyRef.current;
    prevSelectionKeyRef.current = selectionKey;
    if (!selectionKey || selectionKey === prev) return;
    if (typeof window === 'undefined' || window.innerWidth >= NARROW_VIEWPORT_BREAKPOINT) return;
    const store = useCanvasStore.getState();
    if (!store.inspectorPinned && store.activeRailPanel !== null) {
      setActiveRailPanel(null);
    }
  }, [selectionKey, setActiveRailPanel]);

  // Opening a left CanvasToolRail drawer on narrow screens gently collapses an unpinned FloatingInspector.
  useEffect(() => {
    const prev = prevRailPanelRef.current;
    prevRailPanelRef.current = activeRailPanel;
    if (!activeRailPanel || activeRailPanel === prev) return;
    if (typeof window === 'undefined' || window.innerWidth >= NARROW_VIEWPORT_BREAKPOINT) return;
    if (!useCanvasStore.getState().inspectorPinned && selectionKeyRef.current !== null) {
      dispatch({ type: 'setUi', ui: { itemSelector: null }, recordHistory: false });
    }
  }, [activeRailPanel, dispatch]);

  // Collapse the left drawer if the window shrinks below 1360px while both overlays are open.
  useEffect(() => {
    let wasNarrow =
      typeof window !== 'undefined' ? window.innerWidth < NARROW_VIEWPORT_BREAKPOINT : false;
    const onResize = () => {
      const isNarrow = window.innerWidth < NARROW_VIEWPORT_BREAKPOINT;
      if (isNarrow && !wasNarrow) {
        const store = useCanvasStore.getState();
        if (
          !store.inspectorPinned &&
          store.activeRailPanel !== null &&
          selectionKeyRef.current !== null
        ) {
          setActiveRailPanel(null);
        }
      }
      wasNarrow = isNarrow;
    };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, [setActiveRailPanel]);

  const visible = Boolean(selectedItem) || inspectorPinned;

  const title = selectedItem
    ? String(
        (config.components as Record<string, any>)?.[String(selectedItem.type)]?.label ??
          selectedItem.type,
      ).replace(/\s*\[源码\]\s*$/, '')
    : '页面全局设置';

  const handleClose = () => {
    setInspectorPinned(false);
    dispatch({ type: 'setUi', ui: { itemSelector: null }, recordHistory: false });
  };

  return (
    <AnimatePresence>
      {visible && (
        <motion.aside
          key="floating-inspector"
          initial={{ opacity: 0, x: 20, scale: 0.985 }}
          animate={{ opacity: 1, x: 0, scale: 1 }}
          exit={{ opacity: 0, x: 20, scale: 0.985 }}
          transition={{ duration: 0.2, ease: INSPECTOR_EASE }}
          aria-label="区块详细参数配置"
          className="brick-floating-inspector fixed top-[60px] right-3 bottom-4 z-30 flex w-[332px] flex-col overflow-hidden rounded-2xl bg-[#f5f5f7]/95 shadow-[0_24px_60px_-14px_rgba(15,23,42,0.22),0_0_0_0.5px_rgba(0,0,0,0.09)] backdrop-blur-2xl"
          style={{ WebkitBackdropFilter: 'saturate(180%) blur(24px)' }}
        >
          {/* Floating Card Title Header */}
          <div className="flex shrink-0 items-center justify-between gap-2 border-b border-black/[0.07] bg-white/85 px-3.5 py-2.5">
            <div className="flex min-w-0 items-center gap-2">
              <span className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-[#0071e3]/10 text-[#0071e3]">
                <SlidersHorizontal className="h-3.5 w-3.5" />
              </span>
              <div className="min-w-0">
                <div className="truncate text-[13px] font-semibold tracking-[-0.01em] text-[#1d1d1f]">
                  {title}
                </div>
                <div className="text-[10px] text-[#86868b]">
                  {selectedItem ? '点画布空白可自动收起' : '点击画布区块查看对应参数'}
                </div>
              </div>
            </div>

            <div className="flex shrink-0 items-center gap-0.5">
              <button
                type="button"
                onClick={toggleInspectorPinned}
                title={inspectorPinned ? '取消固定（点画布空白时自动收起）' : '固定参数面板'}
                aria-pressed={inspectorPinned}
                className={`inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-full transition ${
                  inspectorPinned
                    ? 'bg-[#0071e3]/12 text-[#0071e3]'
                    : 'text-[#86868b] hover:bg-black/[0.06] hover:text-[#1d1d1f]'
                }`}
              >
                {inspectorPinned ? <Pin className="h-3.5 w-3.5" /> : <PinOff className="h-3.5 w-3.5" />}
              </button>
              <button
                type="button"
                onClick={handleClose}
                title="关闭并取消选中 (Esc)"
                className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-full text-[#86868b] transition hover:bg-black/[0.06] hover:text-[#1d1d1f]"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>

          {/* Scrollable Puck Fields Body (renders StudioInspector via overrides.fields) */}
          <div className="min-h-0 flex-1 overflow-y-auto">
            <Puck.Fields />
          </div>
        </motion.aside>
      )}
    </AnimatePresence>
  );
};
