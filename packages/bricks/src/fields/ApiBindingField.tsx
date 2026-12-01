import React, { createContext, useContext, useMemo, useState } from 'react';
import {
  API_PROTOCOL_CATALOG,
  createDefaultBrickApiBinding,
  createDefaultCustomApiAdapter,
  getApiProtocolMeta,
  parseApiResponse,
  type ApiResponseProtocol,
  type BrickApiBinding,
  type ComponentPropMapping,
  type CustomApiAdapter,
  type GoogleApiData,
  type GoogleApiResponse,
  type PageApiConfig,
  type SitePageSummary,
  type UploadedAsset,
} from '@brick/spec';

export interface StudioApiBridgeValue {
  pageDataSource?: PageApiConfig;
  pageApiResponse?: GoogleApiResponse | null;
  uploadedAssets?: UploadedAsset[];
  sitePages?: readonly SitePageSummary[];
  activePageId?: string;
  onOpenPageApiModal?: () => void;
}

export const StudioApiBridgeContext = createContext<StudioApiBridgeValue>({});

interface ApiBindingFieldProps {
  brickName: string;
  brickLabel: string;
  propOptions: Array<{ value: string; label: string; isArray?: boolean }>;
  value?: BrickApiBinding;
  onChange: (next: BrickApiBinding) => void;
}

async function fetchComponentApi(
  endpoint: string,
  method: 'GET' | 'POST',
  protocol: ApiResponseProtocol,
  customAdapter?: CustomApiAdapter,
): Promise<{ httpStatus: number; json: unknown }> {
  const trimmed = endpoint.trim();
  if (trimmed.startsWith('/')) {
    const res = await fetch(trimmed, { method, headers: { Accept: 'application/json' } });
    return { httpStatus: res.status, json: await res.json() };
  }
  try {
    const direct = await fetch(trimmed, { method, headers: { Accept: 'application/json' } });
    return { httpStatus: direct.status, json: await direct.json() };
  } catch {
    const proxy = await fetch('/api/proxy/google-api', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        endpoint: trimmed,
        method,
        headers: {},
        protocol,
        customAdapter,
      }),
    });
    return { httpStatus: proxy.status, json: await proxy.json() };
  }
}

/**
 * Component-level API Data & Interaction Association panel rendered directly inside
 * Puck's right-hand Component Inspector for EVERY built-in and custom brick.
 */
export const ApiBindingField: React.FC<ApiBindingFieldProps> = ({
  brickName,
  brickLabel,
  propOptions,
  value,
  onChange,
}) => {
  const bridge = useContext(StudioApiBridgeContext);
  const binding = useMemo<BrickApiBinding>(
    () => ({ ...createDefaultBrickApiBinding(), ...value }),
    [value],
  );

  const [fetching, setFetching] = useState(false);
  const [fetchMsg, setFetchMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [showAdvanced, setShowAdvanced] = useState(false);

  const activeData: GoogleApiData | null =
    binding.sourceMode === 'custom'
      ? binding.fallbackResponse?.data ?? null
      : bridge.pageApiResponse?.data ?? bridge.pageDataSource?.fallbackResponse?.data ?? null;

  const propLabelMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const opt of propOptions) {
      map.set(opt.value, opt.label.replace(/\s*\([^)]+\)\s*$/, ''));
    }
    return map;
  }, [propOptions]);

  const update = (patch: Partial<BrickApiBinding>) => {
    onChange({ ...binding, ...patch });
  };

  const updateCustomAdapter = (patch: Partial<CustomApiAdapter>) => {
    const base = binding.customAdapter ?? createDefaultCustomApiAdapter();
    update({ customAdapter: { ...base, ...patch } });
  };

  const handleFetchCustom = async (overrideEndpoint?: string, overrideProtocol?: ApiResponseProtocol) => {
    const ep = (overrideEndpoint ?? binding.endpoint).trim();
    const proto = overrideProtocol ?? binding.responseProtocol ?? 'auto';
    if (!ep) return;
    setFetching(true);
    setFetchMsg(null);
    try {
      const { httpStatus, json } = await fetchComponentApi(ep, binding.method, proto, binding.customAdapter);
      const parsed = parseApiResponse(json, {
        protocol: proto,
        customAdapter: binding.customAdapter,
        httpStatus,
      });
      if (parsed.ok && parsed.data) {
        const resp: GoogleApiResponse = parsed.normalizedResponse ?? {
          apiVersion: parsed.apiVersion,
          context: parsed.detectedProtocol,
          data: parsed.data,
        };
        const autoMappings = buildAutoMappings(propOptions, parsed.data);
        const protoLabel = getApiProtocolMeta(parsed.detectedProtocol).shortLabel;
        onChange({
          ...binding,
          enabled: true,
          sourceMode: 'custom',
          endpoint: ep,
          responseProtocol: proto,
          fallbackResponse: resp,
          propMappings: binding.propMappings.length > 0 ? binding.propMappings : autoMappings,
        });
        setFetchMsg({
          ok: true,
          text: `${protoLabel} 校验通过（${Object.keys(parsed.data.fields).length} 字段，${parsed.data.items.length} 条列表）`,
        });
      } else {
        setFetchMsg({
          ok: false,
          text: parsed.error
            ? `接口错误 [${parsed.error.code}]: ${parsed.error.message}`
            : parsed.issues[0] || '返回数据未能按所选协议解析',
        });
      }
    } catch (err: any) {
      setFetchMsg({ ok: false, text: err?.message || '拉取组件接口失败' });
    } finally {
      setFetching(false);
    }
  };

  const handleAutoMap = () => {
    if (!activeData) return;
    const auto = buildAutoMappings(propOptions, activeData);
    if (auto.length > 0) {
      update({ enabled: true, propMappings: auto });
      setFetchMsg({ ok: true, text: `已为「${brickLabel}」智能关联 ${auto.length} 项接口属性` });
    }
  };

  const pageApiConnected = Boolean(bridge.pageDataSource?.enabled && bridge.pageDataSource?.endpoint);
  const demoBrickEndpoint = `/api/mock/google-brick?brick=${encodeURIComponent(brickName)}`;
  const demoEnterpriseEndpoint = `/api/mock/enterprise-campaign?format=enterprise-code&brick=${encodeURIComponent(brickName)}`;
  const activeAdapter = binding.customAdapter ?? createDefaultCustomApiAdapter();

  return (
    <div
      style={{
        border: binding.enabled ? '1px solid rgba(52, 199, 89, 0.35)' : '1px solid rgba(0, 0, 0, 0.08)',
        borderRadius: 12,
        backgroundColor: '#ffffff',
        padding: 12,
        display: 'flex',
        flexDirection: 'column',
        gap: 10,
        fontSize: 12,
        boxShadow: '0 1px 2px rgba(0, 0, 0, 0.03)',
      }}
    >
      {/* Top header & authentic macOS/iOS Toggle Switch */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
          <span
            style={{
              width: 7,
              height: 7,
              borderRadius: 9999,
              backgroundColor: binding.enabled ? '#34c759' : '#c7c7cc',
              display: 'inline-block',
            }}
          />
          <span style={{ fontWeight: 600, color: '#1d1d1f' }}>组件 API 数据关联</span>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={binding.enabled}
          aria-label="启用组件 API 数据关联"
          onClick={() => update({ enabled: !binding.enabled })}
          style={{
            position: 'relative',
            width: 36,
            height: 20,
            borderRadius: 9999,
            border: 0,
            padding: 2,
            cursor: 'pointer',
            backgroundColor: binding.enabled ? '#34c759' : 'rgba(0, 0, 0, 0.16)',
            transition: 'background-color 160ms ease',
            display: 'inline-flex',
            alignItems: 'center',
          }}
        >
          <span
            style={{
              width: 16,
              height: 16,
              borderRadius: 9999,
              backgroundColor: '#ffffff',
              boxShadow: '0 1px 3px rgba(0, 0, 0, 0.22)',
              transform: binding.enabled ? 'translateX(16px)' : 'translateX(0px)',
              transition: 'transform 160ms cubic-bezier(0.22, 1, 0.36, 1)',
            }}
          />
        </button>
      </div>

      {!binding.enabled ? (
        <div style={{ fontSize: 11, color: '#6e6e73', lineHeight: 1.55 }}>
          开启后可用任意规范接口动态控制 <strong style={{ color: '#1d1d1f' }}>{brickLabel}</strong> 的文案、颜色与交互；也可切到「内容」或「样式」页签，悬停任意配置项点击右上角链接图标直接绑定。
        </div>
      ) : (
        <>
          {/* Source Mode Apple Segmented Control */}
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 2, backgroundColor: 'rgba(0, 0, 0, 0.055)', padding: 2, borderRadius: 9 }}>
            <button
              type="button"
              onClick={() => update({ sourceMode: 'page' })}
              style={{
                border: 0,
                borderRadius: 7,
                padding: '5px 6px',
                fontSize: 11,
                fontWeight: binding.sourceMode === 'page' ? 600 : 500,
                cursor: 'pointer',
                backgroundColor: binding.sourceMode === 'page' ? '#ffffff' : 'transparent',
                color: binding.sourceMode === 'page' ? '#1d1d1f' : '#6e6e73',
                boxShadow: binding.sourceMode === 'page' ? '0 1px 2px rgba(0,0,0,0.08)' : 'none',
              }}
            >
              页面主 API
            </button>
            <button
              type="button"
              onClick={() => update({ sourceMode: 'custom' })}
              style={{
                border: 0,
                borderRadius: 7,
                padding: '5px 6px',
                fontSize: 11,
                fontWeight: binding.sourceMode === 'custom' ? 600 : 500,
                cursor: 'pointer',
                backgroundColor: binding.sourceMode === 'custom' ? '#ffffff' : 'transparent',
                color: binding.sourceMode === 'custom' ? '#1d1d1f' : '#6e6e73',
                boxShadow: binding.sourceMode === 'custom' ? '0 1px 2px rgba(0,0,0,0.08)' : 'none',
              }}
            >
              组件独立 API
            </button>
          </div>

          {binding.sourceMode === 'page' ? (
            <div
              style={{
                padding: '8px 10px',
                borderRadius: 9,
                border: '1px solid rgba(0, 0, 0, 0.07)',
                backgroundColor: '#f5f5f7',
                fontSize: 11,
                color: '#3a3a3c',
              }}
            >
              {pageApiConnected ? (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                  <div style={{ color: '#1b7f3a', fontWeight: 600 }}>
                    已连接页面主 API（{getApiProtocolMeta(bridge.pageDataSource?.responseProtocol).shortLabel}）
                  </div>
                  <div style={{ fontFamily: 'ui-monospace, monospace', fontSize: 10, color: '#6e6e73', wordBreak: 'break-all' }}>
                    {bridge.pageDataSource?.endpoint}
                  </div>
                </div>
              ) : (
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}>
                  <span style={{ color: '#b45309' }}>页面主 API 尚未配置</span>
                  {bridge.onOpenPageApiModal && (
                    <button
                      type="button"
                      onClick={bridge.onOpenPageApiModal}
                      style={{
                        border: 0,
                        borderRadius: 7,
                        backgroundColor: 'rgba(0, 113, 227, 0.1)',
                        color: '#0071e3',
                        fontSize: 11,
                        fontWeight: 600,
                        padding: '3px 8px',
                        cursor: 'pointer',
                      }}
                    >
                      去配置
                    </button>
                  )}
                </div>
              )}
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              <div style={{ display: 'flex', gap: 5 }}>
                <input
                  type="text"
                  value={binding.endpoint}
                  onChange={(e) => update({ endpoint: e.target.value })}
                  placeholder={demoBrickEndpoint}
                  style={{
                    flex: 1,
                    minWidth: 0,
                    height: 30,
                    padding: '0 8px',
                    borderRadius: 8,
                    border: '1px solid rgba(0, 0, 0, 0.1)',
                    backgroundColor: '#ffffff',
                    fontSize: 11,
                    fontFamily: 'ui-monospace, monospace',
                  }}
                />
                <button
                  type="button"
                  disabled={fetching || !binding.endpoint.trim()}
                  onClick={() => void handleFetchCustom()}
                  style={{
                    border: 0,
                    borderRadius: 8,
                    padding: '0 10px',
                    backgroundColor: '#0071e3',
                    color: '#ffffff',
                    fontSize: 11,
                    fontWeight: 600,
                    cursor: 'pointer',
                    opacity: fetching || !binding.endpoint.trim() ? 0.45 : 1,
                  }}
                >
                  {fetching ? '拉取中' : '拉取'}
                </button>
              </div>

              {/* Protocol Selector */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
                <span style={{ fontSize: 10.5, color: '#6e6e73', fontWeight: 500 }}>响应协议规范:</span>
                <select
                  value={binding.responseProtocol ?? 'auto'}
                  onChange={(e) => update({ responseProtocol: e.target.value as ApiResponseProtocol })}
                  style={{
                    width: '100%',
                    height: 27,
                    padding: '0 6px',
                    borderRadius: 6,
                    border: '1px solid rgba(0,0,0,0.12)',
                    backgroundColor: '#ffffff',
                    fontSize: 10.5,
                    fontWeight: 600,
                    color: '#1d1d1f',
                  }}
                >
                  {API_PROTOCOL_CATALOG.map((meta) => (
                    <option key={meta.id} value={meta.id}>
                      {meta.label}
                    </option>
                  ))}
                </select>
              </div>

              {/* Custom Path Mapping Adapter */}
              {binding.responseProtocol === 'custom' && (
                <div
                  style={{
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 5,
                    padding: 8,
                    borderRadius: 8,
                    backgroundColor: '#f5f5f7',
                    border: '1px solid rgba(0,0,0,0.08)',
                  }}
                >
                  <span style={{ fontSize: 10, fontWeight: 600, color: '#3a3a3c' }}>
                    私有协议路径配置
                  </span>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 4 }}>
                    <input
                      value={activeAdapter.dataPath}
                      onChange={(e) => updateCustomAdapter({ dataPath: e.target.value })}
                      placeholder="dataPath 如 result.body"
                      style={{
                        height: 24,
                        padding: '0 6px',
                        borderRadius: 5,
                        border: '1px solid rgba(0,0,0,0.12)',
                        backgroundColor: '#ffffff',
                        fontSize: 10,
                        fontFamily: 'ui-monospace, monospace',
                      }}
                    />
                    <input
                      value={activeAdapter.itemsPath}
                      onChange={(e) => updateCustomAdapter({ itemsPath: e.target.value })}
                      placeholder="itemsPath 如 records"
                      style={{
                        height: 24,
                        padding: '0 6px',
                        borderRadius: 5,
                        border: '1px solid rgba(0,0,0,0.12)',
                        backgroundColor: '#ffffff',
                        fontSize: 10,
                        fontFamily: 'ui-monospace, monospace',
                      }}
                    />
                    <input
                      value={activeAdapter.codePath}
                      onChange={(e) => updateCustomAdapter({ codePath: e.target.value })}
                      placeholder="codePath 如 header.code"
                      style={{
                        height: 24,
                        padding: '0 6px',
                        borderRadius: 5,
                        border: '1px solid rgba(0,0,0,0.12)',
                        backgroundColor: '#ffffff',
                        fontSize: 10,
                        fontFamily: 'ui-monospace, monospace',
                      }}
                    />
                    <input
                      value={activeAdapter.successValues}
                      onChange={(e) => updateCustomAdapter({ successValues: e.target.value })}
                      placeholder="成功码 如 0,200,OK"
                      style={{
                        height: 24,
                        padding: '0 6px',
                        borderRadius: 5,
                        border: '1px solid rgba(0,0,0,0.12)',
                        backgroundColor: '#ffffff',
                        fontSize: 10,
                        fontFamily: 'ui-monospace, monospace',
                      }}
                    />
                  </div>
                  <input
                    value={activeAdapter.messagePath}
                    onChange={(e) => updateCustomAdapter({ messagePath: e.target.value })}
                    placeholder="错误消息路径 messagePath，如 header.msg（选填）"
                    style={{
                      height: 24,
                      padding: '0 6px',
                      borderRadius: 5,
                      border: '1px solid rgba(0,0,0,0.12)',
                      backgroundColor: '#ffffff',
                      fontSize: 10,
                      fontFamily: 'ui-monospace, monospace',
                    }}
                  />
                </div>
              )}

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 4 }}>
                <button
                  type="button"
                  disabled={fetching}
                  onClick={() => void handleFetchCustom(demoEnterpriseEndpoint, 'auto')}
                  style={{
                    border: '1px dashed rgba(0, 113, 227, 0.35)',
                    borderRadius: 7,
                    padding: '5px 7px',
                    backgroundColor: 'rgba(0, 113, 227, 0.05)',
                    color: '#0071e3',
                    fontSize: 10.5,
                    fontWeight: 600,
                    cursor: 'pointer',
                    textAlign: 'center',
                  }}
                >
                  示例：企业 code/data
                </button>
                <button
                  type="button"
                  disabled={fetching}
                  onClick={() => void handleFetchCustom(demoBrickEndpoint, 'auto')}
                  style={{
                    border: '1px dashed rgba(0, 0, 0, 0.16)',
                    borderRadius: 7,
                    padding: '5px 7px',
                    backgroundColor: '#f5f5f7',
                    color: '#3a3a3c',
                    fontSize: 10.5,
                    fontWeight: 600,
                    cursor: 'pointer',
                    textAlign: 'center',
                  }}
                >
                  示例：Google JSON
                </button>
              </div>

              {/* Custom API Method & Polling Interval */}
              <div style={{ display: 'grid', gridTemplateColumns: '84px 1fr', gap: 5 }}>
                <select
                  value={binding.method ?? 'GET'}
                  onChange={(e) => update({ method: e.target.value as 'GET' | 'POST' })}
                  style={{
                    height: 26,
                    padding: '0 6px',
                    borderRadius: 6,
                    border: '1px solid rgba(0,0,0,0.12)',
                    backgroundColor: '#ffffff',
                    fontSize: 10.5,
                    fontWeight: 600,
                  }}
                >
                  <option value="GET">GET</option>
                  <option value="POST">POST</option>
                </select>
                <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                  <span style={{ fontSize: 10.5, color: '#6e6e73', whiteSpace: 'nowrap' }}>轮询(秒):</span>
                  <input
                    type="number"
                    min={0}
                    max={3600}
                    value={binding.refreshIntervalSec ?? 0}
                    onChange={(e) => update({ refreshIntervalSec: Math.max(0, Number(e.target.value) || 0) })}
                    style={{
                      width: '100%',
                      height: 26,
                      padding: '0 6px',
                      borderRadius: 6,
                      border: '1px solid rgba(0,0,0,0.12)',
                      backgroundColor: '#ffffff',
                      fontSize: 10.5,
                    }}
                  />
                </div>
              </div>
            </div>
          )}

          {fetchMsg && (
            <div
              style={{
                padding: '6px 8px',
                borderRadius: 5,
                fontSize: 10.5,
                backgroundColor: fetchMsg.ok ? '#ecfdf5' : '#fef2f2',
                color: fetchMsg.ok ? '#166534' : '#b91c1c',
                border: `1px solid ${fetchMsg.ok ? '#bbf7d0' : '#fecaca'}`,
              }}
            >
              {fetchMsg.text}
            </div>
          )}

          {/* Streamlined Bound Fields Summary */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6, borderTop: '1px solid rgba(0, 0, 0, 0.06)', paddingTop: 9 }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <span style={{ fontSize: 11, fontWeight: 600, color: '#1d1d1f' }}>
                已绑定配置项 ({binding.propMappings.length})
              </span>
              {activeData && (
                <button
                  type="button"
                  onClick={handleAutoMap}
                  style={{
                    border: 0,
                    background: 'transparent',
                    color: '#0071e3',
                    fontSize: 11,
                    fontWeight: 600,
                    cursor: 'pointer',
                    padding: 0,
                  }}
                >
                  一键智能映射
                </button>
              )}
            </div>

            {binding.propMappings.length === 0 ? (
              <div style={{ fontSize: 10.5, color: '#86868b', lineHeight: 1.5 }}>
                切到「内容」或「样式」页签，鼠标悬停任意字段并点击右上角链接图标即可绑定。
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                {binding.propMappings.map((m) => (
                  <div
                    key={m.id}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 6,
                      padding: '5px 8px',
                      borderRadius: 8,
                      border: '1px solid rgba(0, 0, 0, 0.07)',
                      backgroundColor: '#f5f5f7',
                      fontSize: 10.5,
                    }}
                  >
                    <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', color: '#1d1d1f' }}>
                      <strong style={{ color: '#0071e3' }}>{propLabelMap.get(m.propPath) || m.propPath}</strong>
                      <span style={{ margin: '0 4px', color: '#86868b' }}>←</span>
                      <code style={{ fontFamily: 'ui-monospace, monospace', fontSize: 10 }}>{m.sourcePath}</code>
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        update({ propMappings: binding.propMappings.filter((item) => item.id !== m.id) })
                      }
                      style={{
                        border: 0,
                        background: 'transparent',
                        color: '#ff3b30',
                        cursor: 'pointer',
                        fontSize: 12,
                        padding: '0 2px',
                        lineHeight: 1,
                      }}
                      title="移除映射"
                    >
                      ×
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Collapsible Visibility Condition & Click Rule */}
          <div style={{ borderTop: '1px solid #e5e7eb', paddingTop: 7 }}>
            <button
              type="button"
              onClick={() => setShowAdvanced((v) => !v)}
              style={{
                width: '100%',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                border: 0,
                background: 'transparent',
                padding: 0,
                cursor: 'pointer',
                fontSize: 11,
                fontWeight: 600,
                color: '#374151',
              }}
            >
              <span>组件显隐条件与点击交互规则</span>
              <span>{showAdvanced ? '收起' : '展开'}</span>
            </button>

            {showAdvanced && (
              <div style={{ marginTop: 8, display: 'flex', flexDirection: 'column', gap: 8 }}>
                {/* Visibility Rule */}
                <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                  <span style={{ fontSize: 10.5, fontWeight: 600, color: '#525866' }}>
                    按接口参数控制显隐（留空始终显示）
                  </span>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 68px 60px', gap: 4 }}>
                    <input
                      value={binding.visibilityRule?.field ?? ''}
                      onChange={(e) => {
                        const field = e.target.value;
                        update({
                          visibilityRule: field.trim()
                            ? {
                                field,
                                operator: binding.visibilityRule?.operator ?? 'gt',
                                value: binding.visibilityRule?.value ?? '0',
                              }
                            : undefined,
                        });
                      }}
                      placeholder="字段如 inventory.remaining"
                      style={{
                        minWidth: 0,
                        height: 26,
                        padding: '0 6px',
                        borderRadius: 4,
                        border: '1px solid #d1d5db',
                        backgroundColor: '#ffffff',
                        fontSize: 10.5,
                        fontFamily: 'ui-monospace, monospace',
                      }}
                    />
                    <select
                      value={binding.visibilityRule?.operator ?? 'gt'}
                      onChange={(e) =>
                        binding.visibilityRule?.field &&
                        update({
                          visibilityRule: {
                            ...binding.visibilityRule,
                            operator: e.target.value as any,
                          },
                        })
                      }
                      style={{
                        height: 26,
                        borderRadius: 4,
                        border: '1px solid #d1d5db',
                        backgroundColor: '#ffffff',
                        fontSize: 10.5,
                      }}
                    >
                      <option value="gt">&gt;</option>
                      <option value="gte">&gt;=</option>
                      <option value="lt">&lt;</option>
                      <option value="lte">&lt;=</option>
                      <option value="eq">==</option>
                      <option value="neq">!=</option>
                      <option value="contains">包含</option>
                      <option value="exists">存在</option>
                      <option value="truthy">为真</option>
                    </select>
                    <input
                      value={String(binding.visibilityRule?.value ?? '')}
                      onChange={(e) =>
                        binding.visibilityRule?.field &&
                        update({
                          visibilityRule: {
                            ...binding.visibilityRule,
                            value: e.target.value,
                          },
                        })
                      }
                      placeholder="值"
                      style={{
                        minWidth: 0,
                        height: 26,
                        padding: '0 6px',
                        borderRadius: 4,
                        border: '1px solid #d1d5db',
                        backgroundColor: '#ffffff',
                        fontSize: 10.5,
                        fontFamily: 'ui-monospace, monospace',
                      }}
                    />
                  </div>
                </div>

                {/* Click Action */}
                <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                  <span style={{ fontSize: 10.5, fontWeight: 600, color: '#525866' }}>
                    点击本组件按钮触发交互（支持 {'{{字段}}'}）
                  </span>
                  <select
                    value={binding.clickAction?.type ?? 'none'}
                    onChange={(e) =>
                      update({
                        clickAction: {
                          type: e.target.value as any,
                          value: binding.clickAction?.value ?? '',
                          secondaryValue: binding.clickAction?.secondaryValue ?? '',
                        },
                      })
                    }
                    style={{
                      width: '100%',
                      height: 26,
                      padding: '0 6px',
                      borderRadius: 4,
                      border: '1px solid #d1d5db',
                      backgroundColor: '#ffffff',
                      fontSize: 11,
                    }}
                  >
                    <option value="none">默认按钮行为</option>
                    <option value="toast">弹出提示 Toast</option>
                    <option value="copyText">复制接口参数（如券码）</option>
                    <option value="openUrl">跳转接口链接</option>
                    <option value="scrollTo">平滑滚动到区块（如 #lead-form）</option>
                    <option value="webhook">触发外部 Webhook 通知</option>
                  </select>

                  {binding.clickAction && binding.clickAction.type !== 'none' && (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                      <input
                        value={binding.clickAction.value}
                        onChange={(e) =>
                          update({
                            clickAction: {
                              ...binding.clickAction!,
                              value: e.target.value,
                            },
                          })
                        }
                        placeholder={
                          binding.clickAction.type === 'toast'
                            ? '例如：已领取 {{fields.couponCode}}'
                            : binding.clickAction.type === 'copyText'
                              ? '例如：{{fields.couponCode}}'
                              : binding.clickAction.type === 'openUrl'
                                ? '例如：{{fields.buyUrl}}'
                                : binding.clickAction.type === 'webhook'
                                  ? '例如：https://open.feishu.cn/open-apis/bot/v2/hook/...'
                                  : '#lead-form'
                        }
                        style={{
                          width: '100%',
                          height: 26,
                          padding: '0 7px',
                          borderRadius: 4,
                          border: '1px solid #d1d5db',
                          backgroundColor: '#ffffff',
                          fontSize: 10.5,
                          fontFamily: 'ui-monospace, monospace',
                        }}
                      />
                      {(binding.clickAction.type === 'copyText' || binding.clickAction.type === 'toast') && (
                        <input
                          value={binding.clickAction.secondaryValue ?? ''}
                          onChange={(e) =>
                            update({
                              clickAction: {
                                ...binding.clickAction!,
                                secondaryValue: e.target.value,
                              },
                            })
                          }
                          placeholder={
                            binding.clickAction.type === 'copyText'
                              ? '复制成功提示文案（可选），如：已复制券码 {{fields.couponCode}}'
                              : 'Toast 级别（可选）：info / success / warning'
                          }
                          style={{
                            width: '100%',
                            height: 26,
                            padding: '0 7px',
                            borderRadius: 4,
                            border: '1px solid #d1d5db',
                            backgroundColor: '#ffffff',
                            fontSize: 10.5,
                          }}
                        />
                      )}
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
};

function buildAutoMappings(
  propOptions: Array<{ value: string; label: string; isArray?: boolean }>,
  data: GoogleApiData,
): ComponentPropMapping[] {
  const mappings: ComponentPropMapping[] = [];
  const fields = data.fields ?? {};
  const fieldKeys = Object.keys(fields);

  const findNestedMatch = (obj: Record<string, unknown>, targetKey: string, prefix: string): string | undefined => {
    for (const [k, v] of Object.entries(obj)) {
      const next = `${prefix}.${k}`;
      if (k === targetKey || k.endsWith(`.${targetKey}`)) {
        if (v === null || typeof v !== 'object') return next;
      }
      if (v && typeof v === 'object' && !Array.isArray(v)) {
        const sub = findNestedMatch(v as Record<string, unknown>, targetKey, next);
        if (sub) return sub;
      }
    }
    return undefined;
  };

  const findFieldKey = (candidates: string[]): string | undefined => {
    for (const c of candidates) {
      if (Object.prototype.hasOwnProperty.call(fields, c) && typeof fields[c] !== 'object') {
        return `fields.${c}`;
      }
      const suffix = fieldKeys.find((k) => (k === c || k.endsWith(`.${c}`)) && typeof fields[k] !== 'object');
      if (suffix) return `fields.${suffix}`;
      const nested = findNestedMatch(fields, c, 'fields');
      if (nested) return nested;
    }
    return undefined;
  };

  for (const opt of propOptions) {
    if (opt.isArray) {
      // Prefer exact named array on data (e.g. `products`, `coupons`, `tiers`), else `items`
      const namedArr = (data as Record<string, unknown>)[opt.value];
      if (Array.isArray(namedArr) && namedArr.length > 0) {
        mappings.push({
          id: `auto-${opt.value}`,
          propPath: opt.value,
          sourcePath: opt.value,
          fallback: '',
        });
        continue;
      }
      if (Array.isArray(data.items) && data.items.length > 0) {
        mappings.push({
          id: `auto-${opt.value}`,
          propPath: opt.value,
          sourcePath: 'items',
          fallback: '',
        });
        continue;
      }
    }

    const match = findFieldKey([opt.value]);
    if (match) {
      mappings.push({
        id: `auto-${opt.value}`,
        propPath: opt.value,
        sourcePath: match,
        fallback: '',
      });
    }
  }

  return mappings;
}
