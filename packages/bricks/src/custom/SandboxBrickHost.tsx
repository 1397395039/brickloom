import React, { createContext, useCallback, useContext, useEffect, useId, useMemo, useRef, useState } from 'react';
import {
  themeToCssVariables,
  type BrandThemeTokens,
  type BrickApiBinding,
  type CustomBrickSpec,
} from '@brick/spec';
import { resolveVisualSrc } from '../art/ArtVisual.js';
import { useRuntimeData } from '../runtime/RuntimeDataProvider.js';
import { useBrandTheme } from '../theme/BrandThemeProvider.js';

export interface SandboxRuntimeConfig {
  /** Base path for sandbox runtime vendor scripts (default: `/api/sandbox/runtime`). */
  runtimeBasePath: string;
}

export const SandboxRuntimeConfigContext = createContext<SandboxRuntimeConfig>({
  runtimeBasePath: '/api/sandbox/runtime',
});

const textResourceCache = new Map<string, Promise<string>>();

function fetchCachedText(url: string): Promise<string> {
  const existing = textResourceCache.get(url);
  if (existing) return existing;
  const p = fetch(url).then(async (res) => {
    if (!res.ok) {
      throw new Error(`加载沙箱资源失败 (${res.status}): ${url}`);
    }
    return await res.text();
  });
  textResourceCache.set(url, p);
  p.catch(() => {
    textResourceCache.delete(url);
  });
  return p;
}

function escapeInlineScript(code: string): string {
  return code.replace(/<\/script/gi, '<\\/script');
}

function escapeInlineStyle(css: string): string {
  return css.replace(/<\/style/gi, '<\\/style');
}

function toAbsoluteUrl(raw: string, baseHref: string): string {
  try {
    return new URL(raw, baseHref).href;
  } catch {
    return raw;
  }
}

function sanitizeAndResolvePropsForSandbox(value: unknown, baseHref: string, keyHint = ''): unknown {
  if (typeof value === 'function' || value === undefined) return undefined;
  if (value === null) return null;

  if (typeof value === 'string') {
    if (value.startsWith('art://')) {
      return toAbsoluteUrl(resolveVisualSrc(value), baseHref);
    }
    if (
      (/image|avatar|cover|banner|photo|logo|qr|src/i.test(keyHint) || value.startsWith('/assets/') || value.startsWith('./assets/')) &&
      (value.startsWith('/') || value.startsWith('./'))
    ) {
      return toAbsoluteUrl(value, baseHref);
    }
    return value;
  }

  if (Array.isArray(value)) {
    return value.map((item) => sanitizeAndResolvePropsForSandbox(item, baseHref, keyHint));
  }

  if (typeof value === 'object') {
    if ('$$typeof' in (value as Record<string, unknown>)) return undefined;
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (k === 'puck' || k === 'apiBinding' || typeof v === 'function') continue;
      const resolved = sanitizeAndResolvePropsForSandbox(v, baseHref, k);
      if (resolved !== undefined) {
        out[k] = resolved;
      }
    }
    return out;
  }

  return value;
}

function buildSandboxSrcDoc(params: {
  instanceId: string;
  coreRuntimeJs: string;
  antdAddonJs?: string;
  motionAddonJs?: string;
  bundleCode: string;
  styleCss: string;
  initialThemeVars: Record<string, string>;
}): string {
  const varsDecl = Object.entries(params.initialThemeVars)
    .map(([k, v]) => `${k}: ${v};`)
    .join('\n');

  const csp =
    "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob: https: http:; font-src data: https: http:;";

  return `<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <meta http-equiv="Content-Security-Policy" content="${csp}" />
  <style id="brick-theme-vars">:root {\n${varsDecl}\n}</style>
  <style id="brick-comp-css">${escapeInlineStyle(params.styleCss)}</style>
</head>
<body>
  <div id="brick-sandbox-root"></div>
  <script>${escapeInlineScript(params.coreRuntimeJs)}</script>
  ${params.antdAddonJs ? `<script>${escapeInlineScript(params.antdAddonJs)}</script>` : ''}
  ${params.motionAddonJs ? `<script>${escapeInlineScript(params.motionAddonJs)}</script>` : ''}
  <script>${escapeInlineScript(params.bundleCode)}</script>
  <script>
    if (typeof globalThis.__BRICK_SANDBOX_BOOT__ === 'function') {
      globalThis.__BRICK_SANDBOX_BOOT__(${JSON.stringify(params.instanceId)});
    }
  </script>
</body>
</html>`;
}

export interface SandboxBrickHostProps {
  /** Component English name (matches exported React component). */
  componentName: string;
  /** Human-readable label shown in fallback/error banners. */
  label?: string;
  /** Version tag for display and cache busting. */
  version?: string;
  /** Optional saved CustomBrickSpec (supplies bundleUrl / styleUrl / usesAntd / usesMotion). */
  spec?: CustomBrickSpec;
  /** Direct inline compiled bundle JS (used in Workbench live preview before persisting). */
  inlineBundleCode?: string;
  /** Direct inline Tailwind v4 CSS (used in Workbench live preview before persisting). */
  inlineStyleCss?: string;
  /** Whether component imports antd (triggers lazy sandbox addon). */
  usesAntd?: boolean;
  /** Whether component imports motion/react (triggers lazy sandbox addon). */
  usesMotion?: boolean;
  /** Resolved props (already processed by RuntimeBrickWrapper with Google API + colors). */
  props: Record<string, unknown>;
  /** Optional explicit theme override (defaults to BrandThemeProvider context). */
  themeOverride?: BrandThemeTokens;
  /** Studio canvas edit mode enables a selection overlay so Puck drag/click stays smooth. */
  mode?: 'edit' | 'preview';
  /** Optional override for sandbox runtime scripts base URL. */
  runtimeBasePath?: string;
  /** Optional block ID for interaction dispatching. */
  blockId?: string;
}

const WATCHDOG_TIMEOUT_MS = 4500;

/**
 * Isolated null-origin iframe sandbox host for uploaded real React/TSX custom bricks:
 * - Strict `sandbox="allow-scripts"` (no `allow-same-origin`, no `allow-top-navigation`) + CSP
 * - Zero bare `fetch`; receives resolved `props` (including Google API bindings & colors) via `postMessage`
 * - Injects OKLCH `--brick-*` CSS variables and compiled Tailwind v4 `style.css`
 * - `ResizeObserver` seamless auto-height (no inner scrollbars)
 * - ErrorBoundary + window.onerror + timeout watchdog circuit breaker
 * - Edit-mode pointer overlay for seamless Puck canvas selection & drag-and-drop
 */
export const SandboxBrickHost: React.FC<SandboxBrickHostProps> = ({
  componentName,
  label,
  version,
  spec,
  inlineBundleCode,
  inlineStyleCss,
  usesAntd: usesAntdProp,
  usesMotion: usesMotionProp,
  props: blockProps,
  themeOverride,
  mode = 'preview',
  runtimeBasePath: runtimeBasePathProp,
  blockId,
}) => {
  const ctxTheme = useBrandTheme();
  const runtime = useRuntimeData();
  const sandboxConfig = useContext(SandboxRuntimeConfigContext);
  const theme = themeOverride ?? ctxTheme;
  const runtimeBasePath = (runtimeBasePathProp || sandboxConfig.runtimeBasePath || '/api/sandbox/runtime').replace(
    /\/+$/,
    '',
  );

  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const readyRef = useRef(false);
  const themeRef = useRef(theme);
  useEffect(() => {
    themeRef.current = theme;
  }, [theme]);

  const [reloadNonce, setReloadNonce] = useState(0);
  const [interactiveInEdit, setInteractiveInEdit] = useState(false);

  const reactUid = useId().replace(/[^a-zA-Z0-9]/g, '');
  const instanceId = `sbx-${componentName}-${reactUid}-${reloadNonce}`;

  const usesAntd = usesAntdProp ?? Boolean(spec?.codeMeta?.usesAntd);
  const usesMotion = usesMotionProp ?? Boolean(spec?.codeMeta?.usesMotion);
  const bundleUrl = spec?.codeMeta?.bundleUrl ?? '';
  const styleUrl = spec?.codeMeta?.styleUrl ?? '';
  const effectiveVersion = version ?? spec?.codeMeta?.activeVersion ?? 'draft';

  const [loadState, setLoadState] = useState<{
    instanceId: string;
    status: 'loading' | 'ready' | 'error';
    srcDoc: string;
    styleCss: string;
    errorMessage: string;
    errorStack: string;
  }>({
    instanceId: '',
    status: 'loading',
    srcDoc: '',
    styleCss: '',
    errorMessage: '',
    errorStack: '',
  });
  const [iframeHeight, setIframeHeight] = useState<number>(180);

  const themeCssVars = useMemo(() => themeToCssVariables(theme), [theme]);

  const sendRenderPayload = useCallback(() => {
    const iframe = iframeRef.current;
    if (!iframe?.contentWindow || !readyRef.current) return;

    const ownerHref =
      iframe.ownerDocument?.defaultView?.location?.href ||
      (typeof window !== 'undefined' ? window.location.href : 'http://localhost/');
    const resolvedProps = sanitizeAndResolvePropsForSandbox(blockProps, ownerHref) as Record<string, unknown>;

    iframe.contentWindow.postMessage(
      {
        channel: 'brick-sandbox',
        instanceId,
        type: 'RENDER',
        componentName,
        props: resolvedProps,
        theme,
        themeCssVars,
        styleCss: loadState.styleCss,
      },
      '*',
    );
  }, [blockProps, componentName, instanceId, loadState.styleCss, theme, themeCssVars]);

  // 1. Fetch runtime vendor chunks & component bundle/style, assemble locked-down srcDoc
  useEffect(() => {
    let active = true;
    readyRef.current = false;

    const loadAll = async () => {
      try {
        const [coreJs, antdJs, motionJs, bundleCode, styleCss] = await Promise.all([
          fetchCachedText(`${runtimeBasePath}/core.js`),
          usesAntd ? fetchCachedText(`${runtimeBasePath}/antd.js`) : Promise.resolve(''),
          usesMotion ? fetchCachedText(`${runtimeBasePath}/motion.js`) : Promise.resolve(''),
          inlineBundleCode !== undefined
            ? Promise.resolve(inlineBundleCode)
            : bundleUrl
              ? fetchCachedText(bundleUrl)
              : Promise.reject(new Error('缺少自定义组件编译产物地址 (bundleUrl)')),
          inlineStyleCss !== undefined
            ? Promise.resolve(inlineStyleCss)
            : styleUrl
              ? fetchCachedText(styleUrl).catch(() => '')
              : Promise.resolve(''),
        ]);

        if (!active) return;
        const srcDoc = buildSandboxSrcDoc({
          instanceId,
          coreRuntimeJs: coreJs,
          antdAddonJs: antdJs || undefined,
          motionAddonJs: motionJs || undefined,
          bundleCode,
          styleCss,
          initialThemeVars: themeToCssVariables(themeRef.current),
        });
        setLoadState({
          instanceId,
          status: 'loading',
          srcDoc,
          styleCss,
          errorMessage: '',
          errorStack: '',
        });
      } catch (err: any) {
        if (!active) return;
        setLoadState({
          instanceId,
          status: 'error',
          srcDoc: '',
          styleCss: '',
          errorMessage: err?.message || '加载沙箱组件资源失败',
          errorStack: '',
        });
      }
    };

    void loadAll();
    return () => {
      active = false;
    };
  }, [bundleUrl, inlineBundleCode, inlineStyleCss, instanceId, runtimeBasePath, styleUrl, usesAntd, usesMotion]);

  // 2. Listen to sandbox postMessage on the iframe's actual owner window (handles Puck portal iframe!) + watchdog
  useEffect(() => {
    if (!loadState.srcDoc) return undefined;

    const ownerWin = iframeRef.current?.ownerDocument?.defaultView ?? window;
    const ownerDoc = iframeRef.current?.ownerDocument ?? document;

    const watchdog = ownerWin.setTimeout(() => {
      if (!readyRef.current) {
        setLoadState((prev) =>
          prev.status === 'ready'
            ? prev
            : {
                ...prev,
                status: 'error',
                errorMessage: `沙箱组件 ${componentName} 首帧渲染超时 (${WATCHDOG_TIMEOUT_MS / 1000}s)，已自动熔断保护画布。`,
                errorStack: '',
              },
        );
      }
    }, WATCHDOG_TIMEOUT_MS);

    const handleMessage = (ev: MessageEvent) => {
      const iframe = iframeRef.current;
      if (!iframe || ev.source !== iframe.contentWindow) return;
      const msg = ev.data;
      if (!msg || msg.channel !== 'brick-sandbox' || msg.instanceId !== instanceId) return;

      if (msg.type === 'READY') {
        readyRef.current = true;
        ownerWin.clearTimeout(watchdog);
        setLoadState((prev) => ({ ...prev, status: 'ready', errorMessage: '', errorStack: '' }));
        sendRenderPayload();
      } else if (msg.type === 'RENDERED' || msg.type === 'RESIZE') {
        if (typeof msg.height === 'number' && Number.isFinite(msg.height) && msg.height > 20) {
          setIframeHeight(Math.min(Math.max(48, Math.ceil(msg.height)), 4000));
        }
      } else if (msg.type === 'ERROR') {
        ownerWin.clearTimeout(watchdog);
        setLoadState((prev) => ({
          ...prev,
          status: 'error',
          errorMessage: String(msg.message || '沙箱组件发生运行时异常'),
          errorStack: String(msg.stack || ''),
        }));
      } else if (msg.type === 'INTERACTION') {
        const componentBinding = (blockProps.apiBinding as BrickApiBinding | undefined) ?? undefined;
        const handled = runtime?.dispatchInteraction({
          trigger: 'onClick',
          blockId: blockId || String(blockProps.id || componentName),
          blockType: componentName,
          componentBinding,
          extraPayload: {
            clickedText: String(msg.text || ''),
            href: String(msg.href || ''),
          },
        });

        const href = String(msg.href || '').trim();
        if (!handled && msg.tagName === 'A' && href) {
          if (href.startsWith('#')) {
            const target = ownerDoc.querySelector(href);
            target?.scrollIntoView({ behavior: 'smooth' });
          } else if (/^https?:\/\//i.test(href)) {
            window.open(href, '_blank', 'noopener,noreferrer');
          }
        }
      }
    };

    ownerWin.addEventListener('message', handleMessage);
    const listenTopAlso = ownerWin !== window;
    if (listenTopAlso) {
      window.addEventListener('message', handleMessage);
    }

    return () => {
      ownerWin.clearTimeout(watchdog);
      ownerWin.removeEventListener('message', handleMessage);
      if (listenTopAlso) {
        window.removeEventListener('message', handleMessage);
      }
    };
  }, [blockId, blockProps, componentName, instanceId, loadState.srcDoc, runtime, sendRenderPayload]);

  // 3. Push reactive props & OKLCH theme updates into the live sandbox without recreating the iframe
  useEffect(() => {
    if (readyRef.current && loadState.status === 'ready') {
      sendRenderPayload();
    }
  }, [loadState.status, sendRenderPayload]);

  const isCurrent = loadState.instanceId === instanceId;
  const isError = isCurrent && loadState.status === 'error';
  const isLoading = !isCurrent || loadState.status === 'loading';

  return (
    <div
      className="relative w-full"
      data-brick-sandbox="true"
      data-sandbox-component={componentName}
      data-sandbox-version={effectiveVersion}
    >
      {isError ? (
        <div
          className="m-3 rounded-xl border border-red-300 bg-red-50 p-4 text-sm text-red-800"
          role="alert"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <span className="font-bold">
                沙箱组件「{label || componentName}」({componentName}@{effectiveVersion}) 已熔断：
              </span>
              <span>{loadState.errorMessage}</span>
            </div>
            <button
              type="button"
              onClick={() => setReloadNonce((n) => n + 1)}
              className="cursor-pointer rounded-md border border-red-300 bg-white px-2.5 py-1 text-xs font-semibold text-red-700 hover:bg-red-100"
            >
              重试沙箱加载
            </button>
          </div>
          {mode === 'edit' && loadState.errorStack && (
            <pre className="mt-2 max-h-28 overflow-auto rounded bg-red-950/90 p-2 font-mono text-[11px] text-red-100">
              {loadState.errorStack}
            </pre>
          )}
        </div>
      ) : (
        <>
          <iframe
            ref={iframeRef}
            key={instanceId}
            title={`沙箱组件 ${label || componentName}`}
            sandbox="allow-scripts"
            srcDoc={loadState.srcDoc || undefined}
            className="block w-full border-0 bg-transparent"
            style={{ height: `${iframeHeight}px`, minHeight: '64px' }}
          />

          {isLoading && (
            <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-white/75 text-xs font-medium text-[#525866] backdrop-blur-[1px]">
              正在安全沙箱中加载「{label || componentName}」…
            </div>
          )}

          {/* In Puck Studio edit mode, capture clicks so Puck selection & drag-reorder work smoothly */}
          {mode === 'edit' && !interactiveInEdit && (
            <div className="absolute inset-0 z-10 cursor-pointer bg-transparent" />
          )}

          {mode === 'edit' && (
            <div className="absolute right-2 top-2 z-20 flex items-center gap-1 rounded-md border border-[#e5e7eb] bg-white/90 px-2 py-0.5 text-[10px] font-semibold text-[#374151] shadow-xs backdrop-blur">
              <span className="inline-block h-1.5 w-1.5 rounded-full bg-[#16a34a]" />
              <span>沙箱 v{effectiveVersion}</span>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setInteractiveInEdit((v) => !v);
                }}
                className="ml-1 cursor-pointer rounded bg-[#edf3ff] px-1.5 py-0.5 text-[10px] text-[#003ecb] hover:bg-[#dbe8ff]"
                title={interactiveInEdit ? '切回画布选中模式' : '临时允许点击测试沙箱组件内部交互'}
              >
                {interactiveInEdit ? '退出交互' : '试交互'}
              </button>
            </div>
          )}
        </>
      )}
    </div>
  );
};
