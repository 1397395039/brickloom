import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { BrickBlockIdProvider } from './NavigationContext.js';
import {
  collectMatchedInteractionActions,
  createDefaultPageApiConfig,
  parseApiResponse,
  resolveBlockWithRuntimeData,
  resolveBrickStyleProperties,
  type ApiResponseProtocol,
  type BrickApiBinding,
  type BrickStyleConfig,
  type GoogleApiData,
  type GoogleApiError,
  type GoogleApiResponse,
  type InteractionAction,
  type PageApiConfig,
} from '@brick/spec';

export interface RuntimeToastItem {
  id: string;
  message: string;
  level: 'info' | 'success' | 'warning';
}

export interface RuntimeDataContextValue {
  config: PageApiConfig;
  editMode: boolean;
  status: 'idle' | 'loading' | 'ready' | 'error';
  data: GoogleApiData | null;
  rawResponse: GoogleApiResponse | null;
  error: GoogleApiError | { message: string } | null;
  protocolValid: boolean;
  detectedProtocol: ApiResponseProtocol;
  lastFetchedAt: string | null;
  refetch: () => Promise<void>;
  dispatchInteraction: (params: {
    trigger: 'onClick' | 'onSubmit';
    blockId: string;
    blockType: string;
    componentBinding?: BrickApiBinding | null;
    componentData?: GoogleApiData | null;
    extraPayload?: Record<string, unknown>;
    ownerDocument?: Document | null;
  }) => boolean;
}

const RuntimeDataContext = createContext<RuntimeDataContextValue | null>(null);

export function useRuntimeData(): RuntimeDataContextValue | null {
  return useContext(RuntimeDataContext);
}

interface CheckedFetchPayload {
  httpStatus: number;
  json: unknown;
}

async function parseCheckedJsonResponse(res: Response): Promise<CheckedFetchPayload> {
  const json = await res.json().catch(() => null);
  if (json === null) {
    if (!res.ok) {
      throw new Error(`接口返回 HTTP ${res.status}`);
    }
    throw new Error(`接口返回了非 JSON 内容 (HTTP ${res.status})`);
  }
  return { httpStatus: res.status, json };
}

async function fetchApiPayload(config: PageApiConfig): Promise<CheckedFetchPayload> {
  const endpoint = config.endpoint.trim();
  const customHeaders: Record<string, string> = {};
  for (const h of config.headers ?? []) {
    if (h.key.trim()) {
      customHeaders[h.key.trim()] = h.value;
    }
  }

  const isLocalRelative = endpoint.startsWith('/');
  if (isLocalRelative) {
    const res = await fetch(endpoint, {
      method: config.method || 'GET',
      headers: {
        Accept: 'application/json',
        ...(config.method === 'POST' ? { 'Content-Type': 'application/json' } : {}),
        ...customHeaders,
      },
      body: config.method === 'POST' && config.requestBody.trim() ? config.requestBody : undefined,
    });
    return await parseCheckedJsonResponse(res);
  }

  // Try direct CORS fetch first; if blocked by browser CORS, fall back seamlessly to local server proxy
  try {
    const directRes = await fetch(endpoint, {
      method: config.method || 'GET',
      headers: {
        Accept: 'application/json',
        ...(config.method === 'POST' ? { 'Content-Type': 'application/json' } : {}),
        ...customHeaders,
      },
      body: config.method === 'POST' && config.requestBody.trim() ? config.requestBody : undefined,
    });
    return await parseCheckedJsonResponse(directRes);
  } catch {
    const proxyRes = await fetch('/api/proxy/google-api', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        endpoint,
        method: config.method || 'GET',
        headers: customHeaders,
        body: config.method === 'POST' ? config.requestBody : undefined,
        protocol: config.responseProtocol ?? 'auto',
        customAdapter: config.customAdapter,
      }),
    });
    return await parseCheckedJsonResponse(proxyRes);
  }
}

interface RuntimeDataProviderProps {
  config?: PageApiConfig;
  initialResponse?: GoogleApiResponse | null;
  editMode?: boolean;
  children: React.ReactNode;
}

/**
 * Page-level runtime engine that fetches multi-protocol API responses
 * (auto-detecting Google JSON, enterprise code/msg/data, REST, JSend, JSON:API, GraphQL, or custom adapters),
 * applies dynamic field bindings & `onDataLoad` rules to every brick,
 * and dispatches declarative `onClick` / `onSubmit` interaction rules.
 */
export const RuntimeDataProvider: React.FC<RuntimeDataProviderProps> = ({
  config: rawConfig,
  initialResponse,
  editMode = false,
  children,
}) => {
  const config = useMemo(() => rawConfig ?? createDefaultPageApiConfig(), [rawConfig]);
  const [fetchState, setFetchState] = useState<{
    endpointKey: string;
    status: 'idle' | 'loading' | 'ready' | 'error';
    rawResponse: GoogleApiResponse | null;
    data: GoogleApiData | null;
    error: GoogleApiError | { message: string } | null;
    protocolValid: boolean;
    detectedProtocol: ApiResponseProtocol;
    lastFetchedAt: string | null;
  }>({
    endpointKey: '',
    status: 'idle',
    rawResponse: null,
    data: null,
    error: null,
    protocolValid: true,
    detectedProtocol: config.responseProtocol ?? 'auto',
    lastFetchedAt: null,
  });
  const [toasts, setToasts] = useState<RuntimeToastItem[]>([]);
  const mountedRef = useRef(true);
  const customAdapterSig = config.customAdapter ? JSON.stringify(config.customAdapter) : '';
  const endpointKey = `${config.method}:${config.endpoint}:${config.requestBody}:${config.responseProtocol ?? 'auto'}:${customAdapterSig}`;

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const pushToast = useCallback((message: string, level: 'info' | 'success' | 'warning' = 'info') => {
    const id = `toast-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    setToasts((prev) => [...prev.slice(-2), { id, message, level }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((item) => item.id !== id));
    }, 3600);
  }, []);

  const refetch = useCallback(async () => {
    if (!config.enabled || !config.endpoint.trim()) {
      return;
    }

    setFetchState((prev) => ({ ...prev, endpointKey, status: 'loading', error: null }));
    try {
      const { httpStatus, json } = await fetchApiPayload(config);
      if (!mountedRef.current) return;
      const parsed = parseApiResponse(json, {
        protocol: config.responseProtocol ?? 'auto',
        customAdapter: config.customAdapter,
        httpStatus,
      });
      if (parsed.ok && parsed.data) {
        setFetchState({
          endpointKey,
          status: 'ready',
          rawResponse: parsed.normalizedResponse ?? {
            apiVersion: parsed.apiVersion,
            context: parsed.detectedProtocol,
            data: parsed.data,
          },
          data: parsed.data,
          error: null,
          protocolValid: parsed.protocolValid,
          detectedProtocol: parsed.detectedProtocol,
          lastFetchedAt: new Date().toISOString(),
        });
      } else {
        const apiErr = parsed.error ?? { message: parsed.issues.join('；') || '接口返回解析失败' };
        setFetchState((prev) => ({
          ...prev,
          endpointKey,
          status: 'error',
          error: apiErr,
          protocolValid: parsed.protocolValid,
          detectedProtocol: parsed.detectedProtocol,
        }));
      }
    } catch (err: any) {
      if (!mountedRef.current) return;
      setFetchState((prev) => ({
        ...prev,
        endpointKey,
        status: 'error',
        error: { message: err?.message || '请求页面数据 API 失败' },
      }));
    }
  }, [config, endpointKey]);

  useEffect(() => {
    if (!config.enabled || !config.endpoint.trim()) {
      return undefined;
    }
    // SWR behavior: when `initialResponse` is provided, render it immediately for zero flash,
    // while still performing background revalidation (non-edit mode) and honoring `refreshIntervalSec`.
    let kick: number | undefined;
    if (!initialResponse?.data || !editMode) {
      kick = window.setTimeout(() => {
        void refetch();
      }, initialResponse?.data ? 50 : 0);
    }

    let intervalId: number | undefined;
    if (config.refreshIntervalSec > 0) {
      intervalId = window.setInterval(() => {
        void refetch();
      }, Math.max(5, config.refreshIntervalSec) * 1000);
    }
    return () => {
      if (kick !== undefined) window.clearTimeout(kick);
      if (intervalId !== undefined) window.clearInterval(intervalId);
    };
  }, [config.enabled, config.endpoint, config.refreshIntervalSec, editMode, initialResponse, refetch]);

  const isSameFetchKey = fetchState.endpointKey === endpointKey;
  const liveFetchedData = isSameFetchKey ? fetchState.data : null;
  const liveFetchedRaw = isSameFetchKey ? fetchState.rawResponse : null;
  const rawResponse = !config.enabled
    ? null
    : liveFetchedRaw ?? initialResponse ?? config.fallbackResponse ?? null;
  const data = !config.enabled
    ? null
    : liveFetchedData ?? initialResponse?.data ?? config.fallbackResponse?.data ?? null;
  const status: 'idle' | 'loading' | 'ready' | 'error' = !config.enabled
    ? 'idle'
    : liveFetchedData
      ? 'ready'
      : initialResponse?.data
        ? 'ready'
        : isSameFetchKey
          ? fetchState.status
          : config.fallbackResponse?.data
            ? 'ready'
            : 'idle';
  const error = !config.enabled ? null : isSameFetchKey ? fetchState.error : null;
  const protocolValid = isSameFetchKey ? fetchState.protocolValid : true;
  const detectedProtocol = isSameFetchKey
    ? fetchState.detectedProtocol
    : (config.responseProtocol ?? 'auto');
  const lastFetchedAt = isSameFetchKey ? fetchState.lastFetchedAt : null;

  const executeAction = useCallback(
    (action: InteractionAction, extraPayload?: Record<string, unknown>, ownerDoc?: Document | null) => {
      switch (action.type) {
        case 'toast':
          pushToast(action.message, action.level);
          break;
        case 'copyText':
          if (typeof navigator !== 'undefined' && navigator.clipboard) {
            navigator.clipboard.writeText(action.text).catch(() => {});
          }
          pushToast(action.successMessage || '已复制到剪贴板', 'success');
          break;
        case 'openUrl':
          if (/^(https?:\/\/|\/|#)/i.test(action.url)) {
            if (action.newTab) {
              window.open(action.url, '_blank', 'noopener,noreferrer');
            } else {
              window.location.href = action.url;
            }
          }
          break;
        case 'scrollTo': {
          const targetDoc = ownerDoc ?? document;
          try {
            const el = targetDoc.querySelector(action.selector);
            el?.scrollIntoView({ behavior: 'smooth' });
          } catch {
            // Ignore malformed CSS selector gracefully
          }
          break;
        }
        case 'webhook':
          if (/^https?:\/\//i.test(action.url)) {
            fetch(action.url, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                ...action.payload,
                ...extraPayload,
                triggeredAt: new Date().toISOString(),
              }),
            }).catch(() => {});
          }
          break;
        default:
          break;
      }
    },
    [pushToast],
  );

  const dispatchInteraction = useCallback(
    (params: {
      trigger: 'onClick' | 'onSubmit';
      blockId: string;
      blockType: string;
      componentBinding?: BrickApiBinding | null;
      componentData?: GoogleApiData | null;
      extraPayload?: Record<string, unknown>;
      ownerDocument?: Document | null;
    }): boolean => {
      const matched = collectMatchedInteractionActions({
        trigger: params.trigger,
        blockId: params.blockId,
        blockType: params.blockType,
        config,
        data,
        componentBinding: params.componentBinding,
        componentData: params.componentData,
      });
      if (matched.length === 0) return false;
      for (const item of matched) {
        executeAction(item.action, params.extraPayload, params.ownerDocument);
      }
      return true;
    },
    [config, data, executeAction],
  );

  const ctxValue = useMemo<RuntimeDataContextValue>(
    () => ({
      config,
      editMode,
      status,
      data,
      rawResponse,
      error,
      protocolValid,
      detectedProtocol,
      lastFetchedAt,
      refetch,
      dispatchInteraction,
    }),
    [
      config,
      detectedProtocol,
      dispatchInteraction,
      editMode,
      error,
      lastFetchedAt,
      protocolValid,
      rawResponse,
      refetch,
      status,
      data,
    ],
  );

  return (
    <RuntimeDataContext.Provider value={ctxValue}>
      {children}

      {toasts.length > 0 && (
        <div
          style={{
            position: 'fixed',
            top: 16,
            right: 16,
            zIndex: 9999,
            display: 'flex',
            flexDirection: 'column',
            gap: 8,
            pointerEvents: 'none',
          }}
        >
          {toasts.map((t) => (
            <div
              key={t.id}
              style={{
                pointerEvents: 'auto',
                maxWidth: 340,
                padding: '10px 14px',
                borderRadius: 10,
                fontSize: 13,
                fontWeight: 600,
                color: '#ffffff',
                backgroundColor:
                  t.level === 'success' ? '#15803d' : t.level === 'warning' ? '#d97706' : '#0f1419',
                boxShadow: '0 10px 25px rgba(0,0,0,0.2)',
              }}
            >
              {t.message}
            </div>
          ))}
        </div>
      )}
    </RuntimeDataContext.Provider>
  );
};

interface RuntimeBrickWrapperProps {
  blockType: string;
  props: Record<string, unknown>;
  editMode?: boolean;
  children: (resolvedProps: Record<string, unknown>, componentData: GoogleApiData | null) => React.ReactNode;
}

/**
 * Wraps any built-in or custom brick so it transparently receives:
 * - Page-level API field bindings, `{{...}}` template substitution, and `onDataLoad` rules
 * - Component-level `apiBinding` (associated to either the shared Page API or THIS component's dedicated multi-protocol API)
 * - Delegated `onClick` rule execution (page-level + component-level)
 */
export const RuntimeBrickWrapper: React.FC<RuntimeBrickWrapperProps> = ({
  blockType,
  props,
  editMode: editModeProp,
  children,
}) => {
  const runtime = useRuntimeData();
  const isEditMode = editModeProp ?? runtime?.editMode ?? false;
  const runtimeConfig = runtime?.config;
  const runtimeData = runtime?.data;
  const blockId = typeof props.id === 'string' && props.id ? props.id : blockType;
  const componentBinding = (props.apiBinding as BrickApiBinding | undefined) ?? undefined;

  const customEndpoint =
    componentBinding?.enabled && componentBinding.sourceMode === 'custom'
      ? componentBinding.endpoint.trim()
      : '';
  const customMethod = componentBinding?.method ?? 'GET';
  const customRefresh = componentBinding?.refreshIntervalSec ?? 0;
  const customProtocol = componentBinding?.responseProtocol ?? 'auto';
  const customAdapter = componentBinding?.customAdapter;
  const customHeaders = componentBinding?.headers;
  const customBody = componentBinding?.requestBody ?? '';

  const [compFetchState, setCompFetchState] = useState<{
    key: string;
    data: GoogleApiData | null;
  }>({ key: '', data: null });

  const adapterKey = customAdapter ? JSON.stringify(customAdapter) : '';
  const compKey = customEndpoint
    ? `${customMethod}:${customEndpoint}:${customProtocol}:${adapterKey}:${customBody}`
    : '';

  useEffect(() => {
    if (!customEndpoint) return undefined;
    let active = true;

    const runFetch = async () => {
      try {
        const { httpStatus, json } = await fetchApiPayload({
          ...createDefaultPageApiConfig(),
          enabled: true,
          endpoint: customEndpoint,
          method: customMethod,
          headers: customHeaders ?? [],
          requestBody: customBody,
          responseProtocol: customProtocol,
          customAdapter,
        });
        if (!active) return;
        const parsed = parseApiResponse(json, {
          protocol: customProtocol,
          customAdapter,
          httpStatus,
        });
        if (parsed.ok && parsed.data) {
          setCompFetchState({ key: compKey, data: parsed.data });
        }
      } catch {
        // Fallback response on componentBinding still applies cleanly
      }
    };

    const kick = window.setTimeout(() => {
      void runFetch();
    }, 0);

    let intervalId: number | undefined;
    if (customRefresh > 0) {
      intervalId = window.setInterval(() => {
        void runFetch();
      }, Math.max(5, customRefresh) * 1000);
    }

    return () => {
      active = false;
      window.clearTimeout(kick);
      if (intervalId !== undefined) window.clearInterval(intervalId);
    };
  }, [
    compKey,
    customAdapter,
    customBody,
    customEndpoint,
    customHeaders,
    customMethod,
    customProtocol,
    customRefresh,
  ]);

  const componentData = useMemo(() => {
    if (!componentBinding?.enabled) return null;
    if (componentBinding.sourceMode === 'custom') {
      if (compFetchState.key === compKey && compFetchState.data) {
        return compFetchState.data;
      }
      return componentBinding.fallbackResponse?.data ?? null;
    }
    return runtimeData ?? null;
  }, [compFetchState.data, compFetchState.key, compKey, componentBinding, runtimeData]);

  const resolved = useMemo(() => {
    const hasPage = Boolean(runtimeConfig?.enabled && runtimeData);
    const hasComp = Boolean(componentBinding?.enabled && componentData);
    if (!hasPage && !hasComp) {
      return { props, hidden: false, appliedBindings: [], matchedRuleIds: [] };
    }
    return resolveBlockWithRuntimeData({
      blockId,
      blockType,
      props,
      config: runtimeConfig,
      data: runtimeData,
      componentBinding,
      componentData,
    });
  }, [blockId, blockType, componentBinding, componentData, props, runtimeConfig, runtimeData]);

  const handleClickCapture = useCallback(
    (e: React.MouseEvent<HTMLDivElement>) => {
      if (!runtime) return;
      const target = e.target as HTMLElement | null;
      const interactive = target?.closest('a, button');
      if (!interactive) return;

      // Never hijack internal UI controls (Accordion triggers, Dialog close/triggers, Form submits, local copy buttons)
      const isLocalControl =
        interactive.hasAttribute('data-brick-local-control') ||
        interactive.hasAttribute('aria-expanded') ||
        interactive.hasAttribute('data-claim-code') ||
        (interactive.tagName === 'BUTTON' && (interactive as HTMLButtonElement).type === 'submit') ||
        Boolean(interactive.closest('[role="dialog"]'));
      if (isLocalControl && !interactive.hasAttribute('data-brick-cta')) {
        return;
      }

      const matched = collectMatchedInteractionActions({
        trigger: 'onClick',
        blockId,
        blockType,
        config: runtimeConfig,
        data: runtimeData,
        componentBinding,
        componentData,
      });
      if (matched.length === 0) return;

      const hasManagedClickAction = matched.some(
        (m) =>
          m.action.type === 'openUrl' ||
          m.action.type === 'scrollTo' ||
          m.action.type === 'toast' ||
          m.action.type === 'copyText',
      );
      if (hasManagedClickAction && interactive.tagName === 'A') {
        e.preventDefault();
      }
      runtime.dispatchInteraction({
        trigger: 'onClick',
        blockId,
        blockType,
        componentBinding,
        componentData,
        ownerDocument: e.currentTarget.ownerDocument,
        extraPayload: { clickedText: interactive.textContent?.trim() || '' },
      });
    },
    [blockId, blockType, componentBinding, componentData, runtime, runtimeConfig, runtimeData],
  );

  const blockStyle = useMemo(() => {
    const rawStyle = (resolved.props.styleConfig ?? props.styleConfig) as Partial<BrickStyleConfig> | undefined;
    return resolveBrickStyleProperties(rawStyle);
  }, [props.styleConfig, resolved.props.styleConfig]);

  if (resolved.hidden) {
    if (isEditMode) {
      return (
        <div
          data-brick-id={blockId}
          data-brick-type={blockType}
          data-brick-hidden-in-edit="true"
          className="mx-auto my-2 flex max-w-6xl items-center justify-between gap-3 rounded-xl border border-dashed border-amber-400/80 bg-amber-50/75 px-4 py-3 text-xs text-amber-900"
        >
          <span>
            <strong>{blockType}</strong> 当前已被动态 API 规则隐藏（发布/预览时不可见，编辑态保留占位以便点击调整属性）
          </span>
          <span className="shrink-0 rounded-full bg-amber-200/80 px-2 py-0.5 text-[10px] font-semibold">
            API 条件隐藏
          </span>
        </div>
      );
    }
    return null;
  }

  return (
    <div
      onClick={handleClickCapture}
      data-brick-id={blockId}
      data-brick-type={blockType}
      data-api-bound={componentBinding?.enabled ? componentBinding.sourceMode : undefined}
      data-brick-custom-bg={blockStyle.hasCustomBackground ? 'true' : undefined}
      style={blockStyle.style as React.CSSProperties}
    >
      <BrickBlockIdProvider blockId={blockId}>
        {children(resolved.props, componentData)}
      </BrickBlockIdProvider>
    </div>
  );
};
