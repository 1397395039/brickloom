import { useEffect, useRef } from 'react';
import { useReactFlow } from '@xyflow/react';
import { useCanvasStore } from './canvasStore.js';
import {
  CANVAS_MAX_ZOOM,
  CANVAS_MIN_ZOOM,
  clampCanvasZoom,
} from './workspacePrefs.js';

export { CANVAS_MAX_ZOOM, CANVAS_MIN_ZOOM, clampCanvasZoom };

export function isEditableEventTarget(target: EventTarget | null): boolean {
  if (!target || typeof target !== 'object') return false;
  const el = target as HTMLElement;
  const tag = el.tagName?.toLowerCase?.();
  if (tag === 'input' || tag === 'textarea' || tag === 'select') return true;
  if (el.isContentEditable) return true;
  return Boolean(el.closest?.('[contenteditable="true"]'));
}

function handleIframeKeyUp(e: KeyboardEvent) {
  if (e.code === 'Space') {
    useCanvasStore.getState().setIsSpacePressed(false);
  }
}

export interface BridgeIframeOptions {
  /** Getter returning the live same-origin iframe element */
  getIframe: () => HTMLIFrameElement | null;
  /** Called when measured full page height changes */
  onHeightChange?: (height: number) => void;
  /** Optional custom click handler inside iframe (e.g. companion artboard block selection) */
  onIframeClick?: (event: MouseEvent) => void;
  /** Optional handler invoked when middle mouse starts panning from inside the iframe */
  onMiddlePanStart?: (screenX: number, screenY: number) => void;
  /** Optional Escape handler (e.g. clear Puck selection) */
  onEscape?: () => void;
  /** Optional right-click context menu handler inside iframe (coordinates mapped to host viewport) */
  onContextMenu?: (event: MouseEvent, hostPos: { clientX: number; clientY: number }) => void;
  /** Optional custom keyboard shortcut handler inside iframe; return true if handled */
  onKeyShortcut?: (event: KeyboardEvent) => boolean | void;
  /** Inject artboard full-height flattening styles */
  injectArtboardStyles?: boolean;
}

/**
 * Bridges events and height measurements from a same-origin artboard iframe
 * (`#preview-frame` or companion mirror iframe) directly into the React Flow infinite canvas:
 * - Auto-measures `[data-brick-root]` height via the iframe's own ResizeObserver + MutationObserver
 *   (batched via rAF + debounce to prevent cross-document ResizeObserver loops).
 * - Forwards `wheel` / trackpad two-finger scroll into smooth X/Y canvas panning and
 *   `Ctrl/Cmd + wheel` (macOS pinch) into pointer-anchored canvas zoom.
 * - Forwards Spacebar hand-tool, middle-mouse panning, and canvas keyboard shortcuts (`⌘0`, `⌘1`, `⌘±`, `⌘K`, `⌘J`).
 */
export function useIframeCanvasBridge({
  getIframe,
  onHeightChange,
  onIframeClick,
  onMiddlePanStart,
  onEscape,
  onContextMenu,
  onKeyShortcut,
  injectArtboardStyles = true,
}: BridgeIframeOptions) {
  const reactFlow = useReactFlow();
  const callbacksRef = useRef({
    reactFlow,
    getIframe,
    onHeightChange,
    onIframeClick,
    onMiddlePanStart,
    onEscape,
    onContextMenu,
    onKeyShortcut,
  });

  useEffect(() => {
    callbacksRef.current = {
      reactFlow,
      getIframe,
      onHeightChange,
      onIframeClick,
      onMiddlePanStart,
      onEscape,
      onContextMenu,
      onKeyShortcut,
    };
  }, [
    reactFlow,
    getIframe,
    onHeightChange,
    onIframeClick,
    onMiddlePanStart,
    onEscape,
    onContextMenu,
    onKeyShortcut,
  ]);

  useEffect(() => {
    let cleanupDoc: (() => void) | null = null;
    let attachedDoc: Document | null = null;

    const onClick = (e: MouseEvent) => {
      callbacksRef.current.onIframeClick?.(e);
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (isEditableEventTarget(e.target)) return;
      const store = useCanvasStore.getState();

      if (e.code === 'Space' && !e.repeat) {
        e.preventDefault();
        store.setIsSpacePressed(true);
        return;
      }

      if (e.key === 'Escape') {
        store.closeTransientOverlays();
        callbacksRef.current.onEscape?.();
        return;
      }

      if (callbacksRef.current.onKeyShortcut?.(e)) {
        return;
      }

      if (!e.metaKey && !e.ctrlKey && !e.altKey) {
        if (e.key.toLowerCase() === 'h') {
          store.setCanvasTool('hand');
        } else if (e.key.toLowerCase() === 'v') {
          store.setCanvasTool('select');
        }
        return;
      }

      if ((e.metaKey || e.ctrlKey) && !e.altKey) {
        const lower = e.key.toLowerCase();
        if (lower === 'k') {
          e.preventDefault();
          store.setCommandPaletteOpen(true);
        } else if (lower === 'j') {
          e.preventDefault();
          store.requestAiFocus();
        } else if (e.key === '0') {
          e.preventDefault();
          store.requestFitView();
        } else if (e.key === '1') {
          e.preventDefault();
          store.requestZoom('reset');
        } else if (e.key === '=' || e.key === '+') {
          e.preventDefault();
          store.requestZoom('in');
        } else if (e.key === '-') {
          e.preventDefault();
          store.requestZoom('out');
        }
      }
    };

    const attach = () => {
      const iframe = callbacksRef.current.getIframe();
      const doc = iframe?.contentDocument;
      const frameWin = doc?.defaultView;
      if (!iframe || !doc || !doc.body || !frameWin || !frameWin.ResizeObserver) return false;
      if (attachedDoc === doc) return true;

      cleanupDoc?.();
      attachedDoc = doc;

      if (injectArtboardStyles) {
        const styleId = 'brick-infinite-artboard-flatten';
        let styleEl = doc.getElementById(styleId) as HTMLStyleElement | null;
        if (!styleEl) {
          styleEl = doc.createElement('style');
          styleEl.id = styleId;
          doc.head?.appendChild(styleEl);
        }
        styleEl.textContent = `
          html, body {
            height: auto !important;
            min-height: 0 !important;
            overflow: hidden !important;
            margin: 0 !important;
            padding: 0 !important;
          }
          div:has(> [data-brick-root]) {
            min-height: 760px !important;
          }
        `;
      }

      let measureTimer = 0;
      let measureRaf = 0;
      let lastReportedHeight = 0;
      let observedTarget: Element | null = null;
      let disposed = false;

      const scheduleMeasure = () => {
        if (disposed || !callbacksRef.current.onHeightChange) return;
        window.clearTimeout(measureTimer);
        if (measureRaf) {
          window.cancelAnimationFrame(measureRaf);
          measureRaf = 0;
        }
        measureTimer = window.setTimeout(() => {
          if (disposed) return;
          measureRaf = window.requestAnimationFrame(() => {
            measureRaf = 0;
            if (disposed) return;
            const root = doc.querySelector('[data-brick-root]') as HTMLElement | null;
            if (!root) return;
            const raw = Math.max(root.getBoundingClientRect().height, root.scrollHeight);
            const next = Math.max(760, Math.min(20000, Math.ceil(raw)));
            if (Math.abs(next - lastReportedHeight) > 4) {
              lastReportedHeight = next;
              callbacksRef.current.onHeightChange?.(next);
            }
          });
        }, 24);
      };

      // Use the iframe document's own ResizeObserver and wait for `[data-brick-root]`
      // to mount so we never mix cross-document layout depths with React Flow nodes.
      const FrameResizeObserver = frameWin.ResizeObserver;
      const ro = new FrameResizeObserver(() => {
        scheduleMeasure();
      });

      const syncObservedRoot = () => {
        const root = doc.querySelector('[data-brick-root]');
        if (root && root !== observedTarget) {
          if (observedTarget) {
            ro.unobserve(observedTarget);
          }
          ro.observe(root);
          observedTarget = root;
          scheduleMeasure();
        }
      };

      const mo = new MutationObserver(() => {
        syncObservedRoot();
        scheduleMeasure();
      });
      mo.observe(doc.body, { childList: true, subtree: true });

      const onWheel = (e: WheelEvent) => {
        e.preventDefault();
        const rf = callbacksRef.current.reactFlow;
        const vp = rf.getViewport();
        const iframeRect = iframe.getBoundingClientRect();
        const rfRoot = document.querySelector('.react-flow') as HTMLElement | null;
        const rfRect = rfRoot?.getBoundingClientRect() ?? { left: 0, top: 0 };

        const innerW = iframe.contentWindow?.innerWidth || iframeRect.width || 1;
        const scale = iframeRect.width / innerW;
        const localScreenX = iframeRect.left + e.clientX * scale - rfRect.left;
        const localScreenY = iframeRect.top + e.clientY * scale - rfRect.top;

        if (e.ctrlKey || e.metaKey) {
          const factor = Math.exp(-e.deltaY * 0.0045);
          const nextZoom = clampCanvasZoom(vp.zoom * factor);
          if (nextZoom === vp.zoom) return;
          const flowX = (localScreenX - vp.x) / vp.zoom;
          const flowY = (localScreenY - vp.y) / vp.zoom;
          const nextX = localScreenX - flowX * nextZoom;
          const nextY = localScreenY - flowY * nextZoom;
          void rf.setViewport({ x: nextX, y: nextY, zoom: nextZoom });
          useCanvasStore.getState().setZoomPercent(Math.round(nextZoom * 100));
          return;
        }

        const dx = e.shiftKey && e.deltaX === 0 ? e.deltaY : e.deltaX;
        const dy = e.shiftKey && e.deltaX === 0 ? 0 : e.deltaY;
        void rf.setViewport({ x: vp.x - dx, y: vp.y - dy, zoom: vp.zoom });
      };

      const onMouseDown = (e: MouseEvent) => {
        if (e.button === 1) {
          e.preventDefault();
          const iframeRect = iframe.getBoundingClientRect();
          const innerW = iframe.contentWindow?.innerWidth || iframeRect.width || 1;
          const scale = iframeRect.width / innerW;
          const sx = iframeRect.left + e.clientX * scale;
          const sy = iframeRect.top + e.clientY * scale;
          if (callbacksRef.current.onMiddlePanStart) {
            callbacksRef.current.onMiddlePanStart(sx, sy);
          } else {
            useCanvasStore.getState().requestMiddlePan(sx, sy);
          }
        }
      };

      const onFrameContextMenu = (e: MouseEvent) => {
        if (!callbacksRef.current.onContextMenu) return;
        const iframeRect = iframe.getBoundingClientRect();
        const innerW = iframe.contentWindow?.innerWidth || iframeRect.width || 1;
        const scale = iframeRect.width / innerW;
        const clientX = iframeRect.left + e.clientX * scale;
        const clientY = iframeRect.top + e.clientY * scale;
        callbacksRef.current.onContextMenu(e, { clientX, clientY });
      };

      doc.addEventListener('wheel', onWheel, { passive: false });
      doc.addEventListener('mousedown', onMouseDown, { capture: true });
      doc.addEventListener('click', onClick, { capture: true });
      doc.addEventListener('contextmenu', onFrameContextMenu);
      doc.addEventListener('keydown', onKeyDown);
      doc.addEventListener('keyup', handleIframeKeyUp);

      syncObservedRoot();
      scheduleMeasure();

      cleanupDoc = () => {
        disposed = true;
        window.clearTimeout(measureTimer);
        if (measureRaf) window.cancelAnimationFrame(measureRaf);
        ro.disconnect();
        mo.disconnect();
        doc.removeEventListener('wheel', onWheel);
        doc.removeEventListener('mousedown', onMouseDown, { capture: true });
        doc.removeEventListener('click', onClick, { capture: true });
        doc.removeEventListener('contextmenu', onFrameContextMenu);
        doc.removeEventListener('keydown', onKeyDown);
        doc.removeEventListener('keyup', handleIframeKeyUp);
      };

      return true;
    };

    attach();
    const poll = window.setInterval(attach, 320);

    return () => {
      window.clearInterval(poll);
      cleanupDoc?.();
    };
  }, [injectArtboardStyles]);
}
