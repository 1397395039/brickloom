import React, { createContext, useCallback, useContext, useEffect, useId, useMemo, useRef, useState } from 'react';
import {
  themeToCssVariables,
  visibilityClassName,
  type BrandThemeTokens,
  type BrickApiBinding,
  type CustomBrickSpec,
  type GoogleApiData,
  type VisibilityMode,
} from '@brick/spec';
import { resolveVisualSrc, useAssetRegistry } from '../art/ArtVisual.js';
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
  // Support fully offline single-file HTML exports with pre-inlined sandbox bundles/vendor chunks
  const inlineKey = '__BRICK_INLINE_SANDBOX__';
  const inlineMap =
    typeof window !== 'undefined'
      ? ((window as unknown as Record<string, Record<string, string> | undefined>)[inlineKey] ?? null)
      : null;
  if (inlineMap && typeof inlineMap[url] === 'string') {
    return Promise.resolve(inlineMap[url]!);
  }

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

async function computeSha256Hex(content: string): Promise<string | null> {
  if (typeof globalThis.crypto === 'undefined' || !globalThis.crypto.subtle) return null;
  try {
    const encoded = new TextEncoder().encode(content);
    const hashBuf = await globalThis.crypto.subtle.digest('SHA-256', encoded);
    return Array.from(new Uint8Array(hashBuf))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  } catch {
    return null;
  }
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

function sanitizeAndResolvePropsForSandbox(
  value: unknown,
  baseHref: string,
  assetMap?: ReadonlyMap<string, string>,
  keyHint = '',
): unknown {
  if (typeof value === 'function' || value === undefined) return undefined;
  if (value === null) return null;

  if (typeof value === 'string') {
    if (value.startsWith('asset://') || value.startsWith('art://')) {
      const resolved = resolveVisualSrc(value, assetMap);
      return resolved.startsWith('data:') || resolved.startsWith('blob:')
        ? resolved
        : toAbsoluteUrl(resolved, baseHref);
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
    return value.map((item) => sanitizeAndResolvePropsForSandbox(item, baseHref, assetMap, keyHint));
  }

  if (typeof value === 'object') {
    if ('$$typeof' in (value as Record<string, unknown>)) return undefined;
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (k === 'puck' || k === 'apiBinding' || k === 'styleConfig' || typeof v === 'function') continue;
      const resolved = sanitizeAndResolvePropsForSandbox(v, baseHref, assetMap, k);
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
  baseUiAddonJs?: string;
  motionAddonJs?: string;
  bundleCode: string;
  styleCss: string;
  initialThemeVars: Record<string, string>;
}): string {
  const varsDecl = escapeInlineStyle(
    Object.entries(params.initialThemeVars)
      .map(([k, v]) => `${k}: ${v};`)
      .join('\n'),
  );

  const csp =
    "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: https: http:; font-src data: https: http:;";

  return `<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <meta http-equiv="Content-Security-Policy" content="${csp}" />
  <style id="brick-base-reset">html,body{margin:0;padding:0;overflow:hidden;}</style>
  <style id="brick-theme-vars">:root {\n${varsDecl}\n}</style>
  <style id="brick-comp-css">${escapeInlineStyle(params.styleCss)}</style>
</head>
<body>
  <div id="brick-sandbox-root"></div>
  <script>${escapeInlineScript(params.coreRuntimeJs)}</script>
  ${params.baseUiAddonJs ? `<script>${escapeInlineScript(params.baseUiAddonJs)}</script>` : ''}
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
  /** Optional saved CustomBrickSpec (supplies bundleUrl / styleUrl / usesBaseUi / usesMotion). */
  spec?: CustomBrickSpec;
  /** Direct inline compiled bundle JS (used in Workbench live preview before persisting). */
  inlineBundleCode?: string;
  /** Direct inline Tailwind v4 CSS (used in Workbench live preview before persisting). */
  inlineStyleCss?: string;
  /** Whether component imports @base-ui/react (triggers lazy sandbox addon). */
  usesBaseUi?: boolean;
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
  /** Optional component-level Google API data passed through for click interactions. */
  componentData?: GoogleApiData | null;
}

const WATCHDOG_TIMEOUT_MS = 4500;

/**
 * Isolated null-origin iframe sandbox host for uploaded real React/TSX custom bricks:
 * - Strict `sandbox="allow-scripts"` (no `allow-same-origin`, no `allow-top-navigation`) + CSP
 * - Zero bare `fetch`; receives resolved `props` (including Google API bindings & colors) via `postMessage`
 * - Injects OKLCH `--brick-*` & Shadcn semantic CSS variables and compiled Tailwind v4 `style.css`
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
  usesBaseUi: usesBaseUiProp,
  usesMotion: usesMotionProp,
  props: blockProps,
  themeOverride,
  mode = 'preview',
  runtimeBasePath: runtimeBasePathProp,
  blockId,
  componentData,
}) => {
  const ctxTheme = useBrandTheme();
  const runtime = useRuntimeData();
  const assetMap = useAssetRegistry();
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

  const usesBaseUi = usesBaseUiProp ?? Boolean(spec?.codeMeta?.usesBaseUi);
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
    const resolvedProps = sanitizeAndResolvePropsForSandbox(
      blockProps,
      ownerHref,
      assetMap,
    ) as Record<string, unknown>;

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
  }, [assetMap, blockProps, componentName, instanceId, loadState.styleCss, theme, themeCssVars]);

  const expectedBundleSha = spec?.codeMeta?.bundleSha256?.trim() ?? '';

  // 1. Fetch runtime vendor chunks & component bundle/style, assemble locked-down srcDoc
  useEffect(() => {
    let active = true;
    readyRef.current = false;

    const loadAll = async () => {
      try {
        const [coreJs, baseUiJs, motionJs, bundleCode, styleCss] = await Promise.all([
          fetchCachedText(`${runtimeBasePath}/core.js`),
          usesBaseUi ? fetchCachedText(`${runtimeBasePath}/base-ui.js`) : Promise.resolve(''),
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

        // Verify SHA-256 integrity of fetched remote bundle before executing inside sandbox
        if (inlineBundleCode === undefined && expectedBundleSha) {
          const actualSha = await computeSha256Hex(bundleCode);
          if (actualSha && actualSha !== expectedBundleSha) {
            throw new Error(
              `组件产物 SHA-256 完整性校验失败（预期 ${expectedBundleSha.slice(0, 12)}…，实际 ${actualSha.slice(0, 12)}…），已拒绝加载。`,
            );
          }
        }

        const srcDoc = buildSandboxSrcDoc({
          instanceId,
          coreRuntimeJs: coreJs,
          baseUiAddonJs: baseUiJs || undefined,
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
  }, [bundleUrl, expectedBundleSha, inlineBundleCode, inlineStyleCss, instanceId, runtimeBasePath, styleUrl, usesBaseUi, usesMotion]);

  const latestBlockPropsRef = useRef(blockProps);
  const latestBlockIdRef = useRef(blockId);
  const latestComponentDataRef = useRef(componentData ?? null);
  const latestRuntimeRef = useRef(runtime);
  const latestModeRef = useRef(mode);
  const latestInteractiveRef = useRef(interactiveInEdit);
  const lastInteractionTsRef = useRef(0);
  const sendRenderPayloadRef = useRef(sendRenderPayload);

  useEffect(() => {
    latestBlockPropsRef.current = blockProps;
    latestBlockIdRef.current = blockId;
    latestComponentDataRef.current = componentData ?? null;
    latestRuntimeRef.current = runtime;
    latestModeRef.current = mode;
    latestInteractiveRef.current = interactiveInEdit;
    sendRenderPayloadRef.current = sendRenderPayload;
  }, [blockId, blockProps, componentData, interactiveInEdit, mode, runtime, sendRenderPayload]);

  // 2. Listen to sandbox postMessage on the iframe's actual owner window (handles Puck portal iframe!) + watchdog.
  // Dependencies are intentionally scoped to `[componentName, instanceId, loadState.srcDoc]` so typing props never resets the listener/watchdog!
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
        sendRenderPayloadRef.current();
      } else if (msg.type === 'RENDERED' || msg.type === 'RESIZE') {
        if (typeof msg.height === 'number' && Number.isFinite(msg.height) && msg.height >= 0) {
          setIframeHeight(msg.height === 0 ? 0 : Math.min(Math.max(48, Math.ceil(msg.height)), 4000));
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
        if (latestModeRef.current === 'edit' && !latestInteractiveRef.current) {
          return;
        }
        const now = Date.now();
        if (now - lastInteractionTsRef.current < 250) {
          return;
        }
        lastInteractionTsRef.current = now;
        const curProps = latestBlockPropsRef.current;
        const componentBinding = (curProps.apiBinding as BrickApiBinding | undefined) ?? undefined;
        const handled = latestRuntimeRef.current?.dispatchInteraction({
          trigger: 'onClick',
          blockId: latestBlockIdRef.current || String(curProps.id || componentName),
          blockType: componentName,
          componentBinding,
          componentData: latestComponentDataRef.current,
          ownerDocument: ownerDoc,
          extraPayload: {
            clickedText: String(msg.text || ''),
            href: String(msg.href || ''),
          },
        });

        const href = String(msg.href || '').trim();
        if (!handled && msg.tagName === 'A' && href) {
          if (href.startsWith('#')) {
            try {
              const target = ownerDoc.querySelector(href);
              target?.scrollIntoView({ behavior: 'smooth' });
            } catch {
              // Ignore malformed selector
            }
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
  }, [componentName, instanceId, loadState.srcDoc]);

  // 3. Push reactive props & OKLCH theme updates into the live sandbox without recreating the iframe
  useEffect(() => {
    if (readyRef.current && loadState.status === 'ready') {
      sendRenderPayload();
    }
  }, [loadState.status, sendRenderPayload]);

  const isCurrent = loadState.instanceId === instanceId;
  const isError = isCurrent && loadState.status === 'error';
  const isLoading = !isCurrent || loadState.status === 'loading';
  const visibilityCls = visibilityClassName(blockProps.visibility as VisibilityMode | undefined);

  return (
    <div
      className={`${visibilityCls} relative w-full`}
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
            style={{ height: `${iframeHeight}px`, minHeight: iframeHeight === 0 ? '0px' : '48px' }}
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
