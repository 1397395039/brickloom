import React, { useEffect, useRef, useState } from 'react';
import {
  ChevronDown,
  GitBranch,
  Hand,
  LayoutGrid,
  LayoutList,
  Link2,
  Map as MapIcon,
  Maximize2,
  Minus,
  MousePointer2,
  Plus,
} from 'lucide-react';
import { useStudioI18n } from '../../i18n/index.js';
import { useCanvasStore } from './canvasStore.js';

interface CanvasHudProps {
  pageCount: number;
  handActive: boolean;
  onFitView: () => void;
}

/**
 * Bottom-Left Ultra-Compact White Liquid-Glass Micro-HUD:
 * Tool toggle (Select / Hand), Prototype Wire Mode toggle, and Zoom/Layout/MiniMap menu.
 */
export const CanvasHud: React.FC<CanvasHudProps> = ({ pageCount, handActive, onFitView }) => {
  const { locale, t } = useStudioI18n();
  const [zoomMenuOpen, setZoomMenuOpen] = useState(false);
  const zoomMenuRef = useRef<HTMLDivElement | null>(null);

  const setCanvasTool = useCanvasStore((s) => s.setCanvasTool);
  const zoomPercent = useCanvasStore((s) => s.zoomPercent);
  const showMiniMap = useCanvasStore((s) => s.showMiniMap);
  const toggleMiniMap = useCanvasStore((s) => s.toggleMiniMap);
  const showRouteEdges = useCanvasStore((s) => s.showRouteEdges);
  const toggleRouteEdges = useCanvasStore((s) => s.toggleRouteEdges);
  const wireMode = useCanvasStore((s) => s.wireMode);
  const toggleWireMode = useCanvasStore((s) => s.toggleWireMode);

  useEffect(() => {
    if (!zoomMenuOpen) return undefined;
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

  const isEn = locale === 'en-US';

  return (
    <div ref={zoomMenuRef} className="fixed bottom-4 left-4 z-40">
      {zoomMenuOpen && (
        <div className="liquid-glass-light-popover mb-2 w-[196px] overflow-hidden rounded-[18px] p-1.5 text-[12px] text-[#1d1d1f]">
          <div className="relative z-10">
            <div className="mb-1 flex items-center justify-between gap-1 rounded-xl bg-black/[0.045] p-1">
              <button
                type="button"
                onClick={() => useCanvasStore.getState().requestZoom('out')}
                aria-label={isEn ? 'Zoom out' : '缩小画布'}
                title={isEn ? 'Zoom out (⌘-)' : '缩小 (⌘-)'}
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
                aria-label={isEn ? 'Reset zoom to 100%' : '重置画布缩放至 100%'}
                title={isEn ? 'Reset zoom 100% (⌘1)' : '缩放至 100% (⌘1)'}
                className="flex-1 cursor-pointer rounded-lg py-1 font-mono text-[11px] font-semibold tabular-nums text-[#1d1d1f] transition hover:bg-white hover:shadow-xs"
              >
                {zoomPercent}%
              </button>
              <button
                type="button"
                onClick={() => useCanvasStore.getState().requestZoom('in')}
                aria-label={isEn ? 'Zoom in' : '放大画布'}
                title={isEn ? 'Zoom in (⌘+)' : '放大 (⌘+)'}
                className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg text-[#3a3a3c] transition hover:bg-white hover:text-[#1d1d1f] hover:shadow-xs"
              >
                <Plus className="h-3.5 w-3.5" />
              </button>
            </div>

            <button
              type="button"
              onClick={() => {
                onFitView();
                setZoomMenuOpen(false);
              }}
              className="flex w-full cursor-pointer items-center justify-between rounded-xl px-2.5 py-1.5 text-left text-[#1d1d1f] transition hover:bg-black/[0.05]"
            >
              <span className="inline-flex items-center gap-2">
                <Maximize2 className="h-3.5 w-3.5 text-[#6e6e73]" />
                <span>{isEn ? 'Fit artboards' : '适配画板视野'}</span>
              </span>
              <kbd className="font-sans text-[10px] text-[#86868b]">⌘0</kbd>
            </button>

            <button
              type="button"
              onClick={() => {
                useCanvasStore.getState().requestTidyLayout('horizontal');
                setZoomMenuOpen(false);
              }}
              className="flex w-full cursor-pointer items-center gap-2 rounded-xl px-2.5 py-1.5 text-left text-[#1d1d1f] transition hover:bg-black/[0.05]"
            >
              <LayoutList className="h-3.5 w-3.5 text-[#6e6e73]" />
              <span>{isEn ? 'Tidy horizontal' : '横向整理画板'}</span>
            </button>

            {pageCount > 1 && (
              <button
                type="button"
                onClick={() => {
                  useCanvasStore.getState().requestTidyLayout('grid');
                  setZoomMenuOpen(false);
                }}
                className="flex w-full cursor-pointer items-center gap-2 rounded-xl px-2.5 py-1.5 text-left text-[#1d1d1f] transition hover:bg-black/[0.05]"
              >
                <LayoutGrid className="h-3.5 w-3.5 text-[#6e6e73]" />
                <span>{isEn ? 'Tidy grid' : '网格排布画板'}</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => {
                toggleRouteEdges();
                setZoomMenuOpen(false);
              }}
              className="flex w-full cursor-pointer items-center justify-between rounded-xl px-2.5 py-1.5 text-left text-[#1d1d1f] transition hover:bg-black/[0.05]"
            >
              <span className="inline-flex items-center gap-2">
                <GitBranch className="h-3.5 w-3.5 text-[#6e6e73]" />
                <span>{isEn ? 'Route edges' : '路由连线'}</span>
              </span>
              <span
                className={`rounded-full px-1.5 py-0.5 text-[9.5px] font-semibold ${
                  showRouteEdges
                    ? 'bg-[#0071e3]/12 text-[#0071e3]'
                    : 'bg-black/[0.05] text-[#86868b]'
                }`}
              >
                {showRouteEdges ? (isEn ? 'ON' : '开') : isEn ? 'OFF' : '关'}
              </span>
            </button>

            <button
              type="button"
              onClick={() => {
                toggleWireMode();
                setZoomMenuOpen(false);
              }}
              className="flex w-full cursor-pointer items-center justify-between rounded-xl px-2.5 py-1.5 text-left text-[#1d1d1f] transition hover:bg-black/[0.05]"
            >
              <span className="inline-flex items-center gap-2">
                <Link2 className="h-3.5 w-3.5 text-[#6e6e73]" />
                <span>{isEn ? 'Wire mode (W)' : '原型连线模式'}</span>
              </span>
              <span
                className={`rounded-full px-1.5 py-0.5 text-[9.5px] font-semibold ${
                  wireMode ? 'bg-[#0071e3] text-white' : 'bg-black/[0.05] text-[#86868b]'
                }`}
              >
                {wireMode ? (isEn ? 'ON' : '开') : isEn ? 'OFF' : '关'}
              </span>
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
                <span>{isEn ? 'MiniMap' : '鸟瞰缩略图'}</span>
              </span>
              <span
                className={`rounded-full px-1.5 py-0.5 text-[9.5px] font-semibold ${
                  showMiniMap
                    ? 'bg-[#0071e3]/12 text-[#0071e3]'
                    : 'bg-black/[0.05] text-[#86868b]'
                }`}
              >
                {showMiniMap ? (isEn ? 'ON' : '开') : isEn ? 'OFF' : '关'}
              </span>
            </button>
          </div>
        </div>
      )}

      <div className="liquid-glass-light flex items-center gap-0.5 rounded-[14px] p-1 text-[#1d1d1f]">
        <button
          type="button"
          onClick={() => setCanvasTool(handActive ? 'select' : 'hand')}
          aria-label={handActive ? '当前抓手工具，点击切回选择' : '当前选择工具，点击切换抓手'}
          title={
            handActive
              ? '当前抓手工具 (H)，点击切回选择 (V)'
              : '当前选择工具 (V)，点击切换抓手 (H)'
          }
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
          onClick={toggleWireMode}
          aria-pressed={wireMode}
          aria-label={
            wireMode ? '退出原型连线模式' : '开启原型连线模式（显示全站按钮 + 拖拽锚点）'
          }
          title={
            wireMode
              ? '原型连线模式已开启：从任意按钮蓝色 + 拖出连线（Esc 退出）'
              : '开启原型连线模式：显示全部按钮 + 锚点，像 Figma 一样拖线绑定模块/整页 (W)'
          }
          className={`relative z-10 inline-flex h-7 cursor-pointer items-center gap-1 rounded-[10px] px-2 text-[11px] font-semibold transition ${
            wireMode
              ? 'bg-[#0071e3] text-white shadow-[0_2px_8px_rgba(0,113,227,0.35)]'
              : 'liquid-glass-chip text-[#3a3a3c] hover:text-[#1d1d1f]'
          }`}
        >
          <Link2 className="h-3.5 w-3.5" strokeWidth={2} />
          <span>{t('wireMode')}</span>
        </button>

        <button
          type="button"
          onClick={() => setZoomMenuOpen((v) => !v)}
          aria-expanded={zoomMenuOpen}
          aria-label="画布缩放与视图菜单"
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
  );
};
