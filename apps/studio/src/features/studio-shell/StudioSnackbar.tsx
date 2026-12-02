import React, { useEffect } from 'react';
import { AlertCircle, AlertTriangle, CheckCircle2, Info, X } from 'lucide-react';
import { useCanvasStore } from '../canvas/canvasStore.js';

/**
 * Unified White Liquid-Glass Toast & Action Snackbar:
 * Supports info/success/warning/error tones and single-click undo/retry actions
 * (e.g. restoring deleted pages, cross-page paste confirmation, and save alerts).
 */
export const StudioSnackbar: React.FC = () => {
  const canvasToast = useCanvasStore((s) => s.canvasToast);
  const clearCanvasToast = useCanvasStore((s) => s.clearCanvasToast);

  useEffect(() => {
    if (!canvasToast) return undefined;
    const duration = canvasToast.durationMs ?? (canvasToast.action ? 6000 : 2600);
    const timer = window.setTimeout(() => clearCanvasToast(), duration);
    return () => window.clearTimeout(timer);
  }, [canvasToast, clearCanvasToast]);

  if (!canvasToast) return null;

  const tone = canvasToast.tone ?? 'info';

  const toneIcon =
    tone === 'success' ? (
      <CheckCircle2 className="h-4 w-4 shrink-0 text-[#1b7f3a]" />
    ) : tone === 'warning' ? (
      <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600" />
    ) : tone === 'error' ? (
      <AlertCircle className="h-4 w-4 shrink-0 text-[#d70015]" />
    ) : (
      <Info className="h-4 w-4 shrink-0 text-[#0071e3]" />
    );

  return (
    <div
      key={canvasToast.id}
      role="status"
      aria-live="polite"
      className="liquid-glass-light-popover brick-snackbar-enter fixed top-[60px] left-1/2 z-[155] flex max-w-[min(92vw,520px)] -translate-x-1/2 items-center gap-2.5 rounded-full py-1.5 pr-2 pl-3.5 text-[12px] font-medium text-[#1d1d1f]"
    >
      <div className="relative z-10 flex items-center gap-2">
        {toneIcon}
        <span className="truncate">{canvasToast.message}</span>
        {canvasToast.action && (
          <button
            type="button"
            onClick={() => {
              const fn = canvasToast.action?.onAction;
              clearCanvasToast();
              fn?.();
            }}
            className="ml-1 inline-flex shrink-0 cursor-pointer items-center rounded-full bg-[#0071e3] px-2.5 py-0.5 text-[11px] font-semibold text-white shadow-xs transition hover:bg-[#0077ed] active:scale-[0.97]"
          >
            {canvasToast.action.label}
          </button>
        )}
        <button
          type="button"
          onClick={clearCanvasToast}
          aria-label="关闭提示"
          className="inline-flex h-5 w-5 shrink-0 cursor-pointer items-center justify-center rounded-full text-[#86868b] transition hover:bg-black/[0.06] hover:text-[#1d1d1f]"
        >
          <X className="h-3 w-3" />
        </button>
      </div>
    </div>
  );
};
