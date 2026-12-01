import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, Link2, Loader2, Sparkles, X } from 'lucide-react';
import {
  flattenGoogleApiFields,
  getValueByPath,
  listBindableArrayPaths,
  parseApiResponse,
  type BrickApiBinding,
  type ComponentPropMapping,
  type FieldBinding,
  type GoogleApiData,
  type GoogleApiResponse,
  type PageApiConfig,
} from '@brick/spec';

interface FieldApiBinderProps {
  propKey: string;
  propLabel: string;
  isArrayField?: boolean;
  brickType: string;
  brickLabel: string;
  componentBinding: BrickApiBinding;
  pageDataSource: PageApiConfig;
  pageApiResponse: GoogleApiResponse | null;
  pageLevelBinding?: FieldBinding | null;
  onUpdateBinding: (nextBinding: BrickApiBinding) => void;
  onOpenPageApiModal: () => void;
  children: React.ReactNode;
}

async function fetchBrickApiJson(endpoint: string, method: 'GET' | 'POST'): Promise<unknown> {
  const trimmed = endpoint.trim();
  if (trimmed.startsWith('/')) {
    const res = await fetch(trimmed, { method, headers: { Accept: 'application/json' } });
    return await res.json();
  }
  try {
    const direct = await fetch(trimmed, { method, headers: { Accept: 'application/json' } });
    return await direct.json();
  } catch {
    const proxy = await fetch('/api/proxy/google-api', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ endpoint: trimmed, method, headers: {} }),
    });
    return await proxy.json();
  }
}

function formatPreviewValue(val: unknown): string {
  if (val === undefined || val === null) return '';
  if (Array.isArray(val)) return `${val.length} 条数组`;
  if (typeof val === 'object') return JSON.stringify(val);
  return String(val);
}

/**
 * Apple-minimalist inline API field binder:
 * - At rest (unbound): completely quiet — only a subtle 14px link icon fades in on row hover.
 * - When bound: a single sleek green token pill right below the control (`● path ×`), zero boilerplate clutter.
 * - Click opens a focused 1-step frosted popover (272px) that auto-detects available fields.
 */
export const FieldApiBinder: React.FC<FieldApiBinderProps> = ({
  propKey,
  propLabel,
  isArrayField = false,
  brickType,
  componentBinding,
  pageDataSource,
  pageApiResponse,
  pageLevelBinding,
  onUpdateBinding,
  onOpenPageApiModal,
  children,
}) => {
  const [open, setOpen] = useState(false);
  const [customPath, setCustomPath] = useState('');
  const [fetchingDemo, setFetchingDemo] = useState(false);
  const [fetchError, setFetchError] = useState('');
  const [popoverPos, setPopoverPos] = useState<{ top: number; left: number }>({ top: 120, left: 600 });

  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const popoverRef = useRef<HTMLDivElement | null>(null);

  const compMapping = useMemo(
    () => componentBinding.propMappings.find((m) => m.propPath === propKey) ?? null,
    [componentBinding.propMappings, propKey],
  );

  const isCompBound = Boolean(componentBinding.enabled && compMapping);
  const isPageBound = Boolean(!isCompBound && pageDataSource.enabled && pageLevelBinding);
  const activeSourcePath = isCompBound
    ? compMapping!.sourcePath
    : isPageBound
      ? pageLevelBinding!.sourcePath
      : '';

  const pageData: GoogleApiData | null =
    pageApiResponse?.data ?? pageDataSource.fallbackResponse?.data ?? null;
  const customData: GoogleApiData | null = componentBinding.fallbackResponse?.data ?? null;

  // Automatically pick whichever API has live data (prefers component custom data if in custom mode, otherwise falls back seamlessly)
  const effectiveData: GoogleApiData | null =
    componentBinding.sourceMode === 'custom' ? customData ?? pageData : pageData ?? customData;

  const livePreviewText = useMemo(() => {
    if (!activeSourcePath || !effectiveData) return '';
    return formatPreviewValue(getValueByPath(effectiveData, activeSourcePath));
  }, [activeSourcePath, effectiveData]);

  const availableFields = useMemo(() => {
    if (!effectiveData) return [];
    const lowerProp = propKey.toLowerCase();
    const recommendedList: Array<{ path: string; preview: string; recommended: boolean }> = [];
    const regularList: Array<{ path: string; preview: string; recommended: boolean }> = [];

    for (const arrEntry of listBindableArrayPaths(effectiveData)) {
      const row = {
        path: arrEntry.path,
        preview: `${arrEntry.length} 条数组`,
        recommended: isArrayField,
      };
      if (row.recommended) recommendedList.push(row);
      else regularList.push(row);
    }

    for (const entry of flattenGoogleApiFields(effectiveData)) {
      const lowerPath = entry.path.toLowerCase();
      const tail = lowerPath.split('.').pop() ?? '';
      const recommended =
        tail === lowerProp ||
        lowerPath.endsWith(`.${lowerProp}`) ||
        (lowerProp.includes('color') && /^#[0-9a-f]{6}$/i.test(entry.value));
      const row = { path: entry.path, preview: entry.value, recommended };
      if (recommended) recommendedList.push(row);
      else regularList.push(row);
    }

    return [...recommendedList, ...regularList];
  }, [effectiveData, isArrayField, propKey]);

  useLayoutEffect(() => {
    if (!open || !triggerRef.current) return;
    const reposition = () => {
      const rect = triggerRef.current?.getBoundingClientRect();
      if (!rect) return;
      const popoverW = 276;
      const popoverH = 290;
      const idealLeft = rect.left - popoverW - 14;
      const left = idealLeft >= 12 ? idealLeft : Math.max(12, window.innerWidth - popoverW - 16);
      const top = Math.min(Math.max(60, rect.top - 12), Math.max(60, window.innerHeight - popoverH - 16));
      setPopoverPos({ top, left });
    };
    reposition();
    window.addEventListener('resize', reposition);
    window.addEventListener('scroll', reposition, true);
    return () => {
      window.removeEventListener('resize', reposition);
      window.removeEventListener('scroll', reposition, true);
    };
  }, [open]);

  useEffect(() => {
    if (!open) return undefined;
    const onOutside = (e: MouseEvent) => {
      const target = e.target as Node;
      if (popoverRef.current?.contains(target) || triggerRef.current?.contains(target)) return;
      setOpen(false);
    };
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onOutside);
    window.addEventListener('keydown', onEsc);
    return () => {
      document.removeEventListener('mousedown', onOutside);
      window.removeEventListener('keydown', onEsc);
    };
  }, [open]);

  const openPopover = () => {
    setCustomPath(compMapping?.sourcePath ?? pageLevelBinding?.sourcePath ?? '');
    setFetchError('');
    setOpen((v) => !v);
  };

  const applyFieldMapping = (path: string) => {
    const trimmed = path.trim();
    if (!trimmed) return;
    const nextMapping: ComponentPropMapping = {
      id: compMapping?.id || `cm-${propKey}-${Date.now()}`,
      propPath: propKey,
      sourcePath: trimmed,
      fallback: compMapping?.fallback ?? '',
    };
    onUpdateBinding({
      ...componentBinding,
      enabled: true,
      propMappings: [
        ...componentBinding.propMappings.filter((m) => m.propPath !== propKey),
        nextMapping,
      ],
    });
    setOpen(false);
  };

  const handleUnbind = (e?: React.MouseEvent) => {
    if (e) {
      e.preventDefault();
      e.stopPropagation();
    }
    onUpdateBinding({
      ...componentBinding,
      propMappings: componentBinding.propMappings.filter((m) => m.propPath !== propKey),
    });
    setOpen(false);
  };

  const handleConnectDemoApi = async () => {
    const demoEndpoint = `/api/mock/enterprise-campaign?format=enterprise-code&brick=${encodeURIComponent(brickType)}`;
    setFetchingDemo(true);
    setFetchError('');
    try {
      const json = await fetchBrickApiJson(demoEndpoint, 'GET');
      const parsed = parseApiResponse(json, { protocol: 'auto' });
      if (parsed.ok && parsed.data) {
        onUpdateBinding({
          ...componentBinding,
          enabled: true,
          sourceMode: 'custom',
          endpoint: demoEndpoint,
          responseProtocol: 'auto',
          fallbackResponse:
            parsed.normalizedResponse ?? {
              apiVersion: parsed.apiVersion,
              context: parsed.detectedProtocol,
              data: parsed.data,
            },
        });
      } else {
        setFetchError('未获取到示例数据，可直接输入路径');
      }
    } catch {
      setFetchError('未连接本地服务，可直接输入路径');
    } finally {
      setFetchingDemo(false);
    }
  };

  return (
    <div
      className="group/bind relative border-b border-black/[0.05] px-4 py-2.5 last:border-b-0"
      data-bindable-field={propKey}
    >
      {/* Quiet hover-reveal icon trigger (visible at rest only when bound or popover open) */}
      <button
        ref={triggerRef}
        type="button"
        onClick={openPopover}
        title={isCompBound || isPageBound ? `动态绑定：${activeSourcePath}（点击更改）` : `绑定「${propLabel}」到 API 数据`}
        className={`absolute right-3.5 top-2.5 z-[2] inline-flex h-5 w-5 cursor-pointer items-center justify-center rounded-md transition ${
          open
            ? 'bg-[#0071e3] text-white opacity-100'
            : isCompBound
              ? 'bg-[#34c759]/14 text-[#1b7f3a] opacity-100 hover:bg-[#34c759]/24'
              : isPageBound
                ? 'bg-[#0071e3]/12 text-[#0071e3] opacity-100 hover:bg-[#0071e3]/20'
                : 'text-[#86868b] opacity-0 hover:bg-black/[0.06] hover:text-[#0071e3] focus:opacity-100 group-hover/bind:opacity-100'
        }`}
      >
        <Link2 className="h-3 w-3" strokeWidth={2.1} />
      </button>

      {/* Native Puck field */}
      <div className="brick-bindable-field-inner">{children}</div>

      {/* Single sleek inline chip ONLY when this field is actually bound */}
      {(isCompBound || isPageBound) && (
        <div className="mt-1.5 flex items-center justify-between gap-1.5 rounded-lg bg-[#34c759]/[0.08] px-2 py-1 text-[11px] ring-1 ring-[#34c759]/22">
          <button
            type="button"
            onClick={openPopover}
            title={livePreviewText ? `当前实时值：${livePreviewText}` : '点击更改绑定字段'}
            className="flex min-w-0 flex-1 cursor-pointer items-center gap-1.5 text-left"
          >
            <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-[#34c759]" />
            <code className="truncate font-mono text-[10.5px] font-semibold text-[#1b7f3a]">
              {activeSourcePath}
            </code>
            {livePreviewText && (
              <span className="truncate text-[10px] text-[#6e6e73]">· {livePreviewText}</span>
            )}
          </button>
          {isCompBound && (
            <button
              type="button"
              onClick={handleUnbind}
              title="解除绑定"
              className="inline-flex h-4 w-4 shrink-0 cursor-pointer items-center justify-center rounded text-[#6e6e73] transition hover:bg-[#ff3b30]/12 hover:text-[#ff3b30]"
            >
              <X className="h-2.5 w-2.5" />
            </button>
          )}
        </div>
      )}

      {/* Minimal 1-Step Frosted Popover */}
      {open &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            ref={popoverRef}
            role="dialog"
            aria-label={`绑定${propLabel}`}
            style={{
              position: 'fixed',
              top: popoverPos.top,
              left: popoverPos.left,
              width: 276,
              zIndex: 160,
              WebkitBackdropFilter: 'saturate(180%) blur(24px)',
            }}
            className="overflow-hidden rounded-2xl bg-white/95 text-[#1d1d1f] shadow-[0_22px_54px_-12px_rgba(0,0,0,0.22),0_0_0_0.5px_rgba(0,0,0,0.09)] backdrop-blur-2xl"
          >
            <div className="flex items-center justify-between border-b border-black/[0.06] px-3 py-2">
              <span className="truncate text-[12px] font-semibold text-[#1d1d1f]">
                动态绑定 · {propLabel}
              </span>
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="inline-flex h-5 w-5 cursor-pointer items-center justify-center rounded-full bg-black/[0.05] text-[#6e6e73] hover:bg-black/[0.1] hover:text-[#1d1d1f]"
              >
                <X className="h-3 w-3" />
              </button>
            </div>

            {availableFields.length > 0 ? (
              <div className="max-h-[180px] space-y-0.5 overflow-y-auto p-1.5">
                {availableFields.map((field) => {
                  const selected = compMapping?.sourcePath === field.path;
                  return (
                    <button
                      key={field.path}
                      type="button"
                      onClick={() => applyFieldMapping(field.path)}
                      className={`flex w-full cursor-pointer items-center justify-between gap-2 rounded-lg px-2 py-1.5 text-left transition ${
                        selected ? 'bg-[#0071e3]/10' : 'hover:bg-black/[0.045]'
                      }`}
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5">
                          <span className="truncate font-mono text-[11px] font-semibold text-[#1d1d1f]">
                            {field.path}
                          </span>
                          {field.recommended && (
                            <span className="shrink-0 rounded bg-[#0071e3]/12 px-1 text-[9px] font-semibold text-[#0071e3]">
                              推荐
                            </span>
                          )}
                        </div>
                        <div className="truncate text-[10px] text-[#86868b]">{field.preview}</div>
                      </div>
                      {selected && <Check className="h-3.5 w-3.5 shrink-0 text-[#0071e3]" />}
                    </button>
                  );
                })}
              </div>
            ) : (
              <div className="flex items-center justify-between gap-1.5 px-3 pt-2.5 pb-1">
                <button
                  type="button"
                  disabled={fetchingDemo}
                  onClick={() => void handleConnectDemoApi()}
                  className="inline-flex flex-1 cursor-pointer items-center justify-center gap-1 rounded-lg bg-[#0071e3]/10 py-1.5 text-[11px] font-semibold text-[#0071e3] transition hover:bg-[#0071e3]/16 disabled:opacity-50"
                >
                  {fetchingDemo ? <Loader2 className="h-3 w-3 animate-spin" /> : <Sparkles className="h-3 w-3" />}
                  <span>载入示例字段</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setOpen(false);
                    onOpenPageApiModal();
                  }}
                  className="flex-1 cursor-pointer rounded-lg bg-black/[0.045] py-1.5 text-[11px] font-medium text-[#1d1d1f] transition hover:bg-black/[0.08]"
                >
                  配置页面 API
                </button>
              </div>
            )}

            {fetchError && (
              <div className="px-3 pt-1 text-[10px] text-[#ff3b30]">{fetchError}</div>
            )}

            <div className="flex items-center gap-1.5 p-2.5">
              <input
                type="text"
                value={customPath}
                onChange={(e) => setCustomPath(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    applyFieldMapping(customPath);
                  }
                }}
                placeholder={isArrayField ? '如 items' : `如 fields.${propKey}`}
                className="min-w-0 flex-1 rounded-lg border border-black/[0.1] bg-[#f5f5f7]/60 px-2.5 py-1.5 font-mono text-[11px] text-[#1d1d1f] outline-none focus:border-[#0071e3] focus:bg-white"
              />
              <button
                type="button"
                disabled={!customPath.trim()}
                onClick={() => applyFieldMapping(customPath)}
                className="shrink-0 cursor-pointer rounded-lg bg-[#0071e3] px-2.5 py-1.5 text-[11px] font-semibold text-white transition hover:bg-[#0077ed] disabled:opacity-40"
              >
                绑定
              </button>
            </div>
          </div>,
          document.body,
        )}
    </div>
  );
};
