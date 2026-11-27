import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import {
  collectMatchedInteractionActions,
  createDefaultPageApiConfig,
  parseGoogleApiResponse,
  resolveBlockWithRuntimeData,
  type BrickApiBinding,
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
  status: 'idle' | 'loading' | 'ready' | 'error';
  data: GoogleApiData | null;
  rawResponse: GoogleApiResponse | null;
  error: GoogleApiError | { message: string } | null;
  protocolValid: boolean;
  lastFetchedAt: string | null;
  refetch: () => Promise<void>;
  dispatchInteraction: (params: {
    trigger: 'onClick' | 'onSubmit';
    blockId: string;
    blockType: string;
    componentBinding?: BrickApiBinding | null;
    componentData?: GoogleApiData | null;
    extraPayload?: Record<string, unknown>;
  }) => boolean;
}

const RuntimeDataContext = createContext<RuntimeDataContextValue | null>(null);

export function useRuntimeData(): RuntimeDataContextValue | null {
  return useContext(RuntimeDataContext);
}

async function fetchGoogleApiPayload(config: PageApiConfig): Promise<unknown> {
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
    return await res.json();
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
    return await directRes.json();
  } catch {
    const proxyRes = await fetch('/api/proxy/google-api', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        endpoint,
        method: config.method || 'GET',
        headers: customHeaders,
        body: config.method === 'POST' ? config.requestBody : undefined,
      }),
    });
    return await proxyRes.json();
  }
}

interface RuntimeDataProviderProps {
  config?: PageApiConfig;
  initialResponse?: GoogleApiResponse | null;
  children: React.ReactNode;
}

/**
 * Page-level runtime engine that fetches Google JSON Style Guide API responses,
 * applies dynamic field bindings & `onDataLoad` rules to every brick,
 * and dispatches declarative `onClick` / `onSubmit` interaction rules.
 */
export const RuntimeDataProvider: React.FC<RuntimeDataProviderProps> = ({
  config: rawConfig,
  initialResponse,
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
    lastFetchedAt: string | null;
  }>({
    endpointKey: '',
    status: 'idle',
    rawResponse: null,
    data: null,
    error: null,
    protocolValid: true,
    lastFetchedAt: null,
  });
  const [toasts, setToasts] = useState<RuntimeToastItem[]>([]);
  const mountedRef = useRef(true);
  const endpointKey = `${config.method}:${config.endpoint}:${config.requestBody}`;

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
      const json = await fetchGoogleApiPayload(config);
      if (!mountedRef.current) return;
      const parsed = parseGoogleApiResponse(json);
      if (parsed.ok && parsed.data) {
        setFetchState({
          endpointKey,
          status: 'ready',
          rawResponse: json as GoogleApiResponse,
          data: parsed.data,
          error: null,
          protocolValid: parsed.protocolValid,
          lastFetchedAt: new Date().toISOString(),
        });
      } else {
        const apiErr = parsed.error ?? { message: parsed.issues.join('；') || '接口返回不符合 Google API 协议' };
        setFetchState((prev) => ({
          ...prev,
          endpointKey,
          status: 'error',
          error: apiErr,
          protocolValid: parsed.protocolValid,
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
    if (!config.enabled || !config.endpoint.trim() || initialResponse?.data) {
      return undefined;
    }
    const kick = window.setTimeout(() => {
      void refetch();
    }, 0);

    let intervalId: number | undefined;
    if (config.refreshIntervalSec > 0) {
      intervalId = window.setInterval(() => {
        void refetch();
      }, Math.max(5, config.refreshIntervalSec) * 1000);
    }
    return () => {
      window.clearTimeout(kick);
      if (intervalId !== undefined) window.clearInterval(intervalId);
    };
  }, [config.enabled, config.endpoint, config.refreshIntervalSec, initialResponse, refetch]);

  const isSameFetchKey = fetchState.endpointKey === endpointKey;
  const rawResponse = !config.enabled
    ? null
    : initialResponse ?? (isSameFetchKey ? fetchState.rawResponse : null) ?? config.fallbackResponse ?? null;
  const data = !config.enabled
    ? null
    : initialResponse?.data ?? (isSameFetchKey ? fetchState.data : null) ?? config.fallbackResponse?.data ?? null;
  const status: 'idle' | 'loading' | 'ready' | 'error' = !config.enabled
    ? 'idle'
    : initialResponse?.data
      ? 'ready'
      : isSameFetchKey
        ? fetchState.status
        : config.fallbackResponse?.data
          ? 'ready'
          : 'idle';
  const error = !config.enabled || initialResponse?.data ? null : isSameFetchKey ? fetchState.error : null;
  const protocolValid = isSameFetchKey ? fetchState.protocolValid : true;
  const lastFetchedAt = isSameFetchKey ? fetchState.lastFetchedAt : null;

  const executeAction = useCallback(
    (action: InteractionAction, extraPayload?: Record<string, unknown>) => {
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
          const el = document.querySelector(action.selector);
          el?.scrollIntoView({ behavior: 'smooth' });
          break;
        }
        case 'webhook':
          if (/^https?:\/\//i.test(action.url)) {
            fetch(action.url, {
              method: 'POST',
              mode: 'no-cors',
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
        executeAction(item.action, params.extraPayload);
      }
      return true;
    },
    [config, data, executeAction],
  );

  const ctxValue = useMemo<RuntimeDataContextValue>(
    () => ({
      config,
      status,
      data,
      rawResponse,
      error,
      protocolValid,
      lastFetchedAt,
      refetch,
      dispatchInteraction,
    }),
    [config, status, data, rawResponse, error, protocolValid, lastFetchedAt, refetch, dispatchInteraction],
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
  children: (resolvedProps: Record<string, unknown>) => React.ReactNode;
}

/**
 * Wraps any built-in or custom brick so it transparently receives:
 * - Page-level Google API field bindings, `{{...}}` template substitution, and `onDataLoad` rules
 * - Component-level `apiBinding` (associated to either the shared Page API or THIS component's dedicated Google API)
 * - Delegated `onClick` rule execution (page-level + component-level)
 */
export const RuntimeBrickWrapper: React.FC<RuntimeBrickWrapperProps> = ({
  blockType,
  props,
  children,
}) => {
  const runtime = useRuntimeData();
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

  const [compFetchState, setCompFetchState] = useState<{
    key: string;
    data: GoogleApiData | null;
  }>({ key: '', data: null });

  const compKey = customEndpoint ? `${customMethod}:${customEndpoint}` : '';

  useEffect(() => {
    if (!customEndpoint) return undefined;
    let active = true;

    const runFetch = async () => {
      try {
        const json = await fetchGoogleApiPayload({
          ...createDefaultPageApiConfig(),
          enabled: true,
          endpoint: customEndpoint,
          method: customMethod,
        });
        if (!active) return;
        const parsed = parseGoogleApiResponse(json);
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
  }, [compKey, customEndpoint, customMethod, customRefresh]);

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
        extraPayload: { clickedText: interactive.textContent?.trim() || '' },
      });
    },
    [blockId, blockType, componentBinding, componentData, runtime, runtimeConfig, runtimeData],
  );

  if (resolved.hidden) {
    return null;
  }

  return (
    <div
      onClick={handleClickCapture}
      data-brick-id={blockId}
      data-brick-type={blockType}
      data-api-bound={componentBinding?.enabled ? componentBinding.sourceMode : undefined}
    >
      {children(resolved.props)}
    </div>
  );
};
