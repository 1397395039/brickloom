import React, { useEffect, useMemo, useState } from 'react';
import {
  Check,
  CheckCircle2,
  Copy,
  Database,
  Link2,
  Loader2,
  Play,
  Plus,
  RefreshCw,
  ShieldAlert,
  Sparkles,
  Trash2,
  Workflow,
  X,
} from 'lucide-react';
import {
  API_PROTOCOL_CATALOG,
  createDefaultCustomApiAdapter,
  evaluateInteractionCondition,
  flattenGoogleApiFields,
  getApiProtocolMeta,
  parseApiResponse,
  type ApiResponseProtocol,
  type BrickNode,
  type CustomApiAdapter,
  type FieldBinding,
  type GoogleApiData,
  type GoogleApiResponse,
  type InteractionRule,
  type PageApiConfig,
} from '@brick/spec';

interface PageApiConfigModalProps {
  open: boolean;
  onClose: () => void;
  config: PageApiConfig;
  blocks: readonly BrickNode[];
  onSave: (nextConfig: PageApiConfig, latestResponse?: GoogleApiResponse | null) => void;
}

const DEMO_SCENARIOS: Array<{
  label: string;
  url: string;
  protocol: ApiResponseProtocol;
  customAdapter?: CustomApiAdapter;
  hint: string;
}> = [
  {
    label: '企业规范 (code/msg/data)',
    url: '/api/mock/enterprise-campaign?format=enterprise-code',
    protocol: 'auto',
    hint: '国内大厂/微服务主流 { code: 0, msg, data: { list } }',
  },
  {
    label: 'REST 直出 JSON',
    url: '/api/mock/enterprise-campaign?format=rest-plain',
    protocol: 'auto',
    hint: 'GitHub/Stripe 风格无外层包装直出资源对象',
  },
  {
    label: 'JSON:API 国际规范',
    url: '/api/mock/enterprise-campaign?format=json-api',
    protocol: 'auto',
    hint: '自动展平 data[].attributes 与顶层 meta 字段',
  },
  {
    label: 'GraphQL 标准响应',
    url: '/api/mock/enterprise-campaign?format=graphql',
    protocol: 'auto',
    hint: '解析 data.campaign 与 Relay edges/node 连接',
  },
  {
    label: 'JSend 规范 (status)',
    url: '/api/mock/enterprise-campaign?format=jsend',
    protocol: 'auto',
    hint: '验证 { status: "success", data } 标准三级响应',
  },
  {
    label: 'Google 协议限时大促',
    url: '/api/mock/google-campaign?scenario=flash-sale',
    protocol: 'auto',
    hint: 'Google JSON Style Guide + 远程交互规则',
  },
  {
    label: '私有异构网关 (自定义映射)',
    url: '/api/mock/enterprise-campaign?format=custom',
    protocol: 'custom',
    customAdapter: {
      dataPath: 'Body.CampaignInfo',
      itemsPath: 'Body.SkuRecords',
      codePath: 'Header.RetCode',
      successValues: '0000',
      messagePath: 'Header.RetMsg',
    },
    hint: '演示 Header.RetCode=0000 + Body 自定义路径提取',
  },
  {
    label: '业务错误码拦截演示',
    url: '/api/mock/enterprise-campaign?format=enterprise-code&scenario=error',
    protocol: 'auto',
    hint: '验证 HTTP 200 但 code=40029 的业务异常识别',
  },
];

const COMMON_PROP_OPTIONS = [
  { value: 'headline', label: '主标题 (headline)' },
  { value: 'subheadline', label: '副标题 (subheadline)' },
  { value: 'title', label: '区块标题 (title)' },
  { value: 'ctaText', label: '主按钮文案 (ctaText)' },
  { value: 'ctaUrl', label: '主按钮链接 (ctaUrl)' },
  { value: 'priceText', label: '吸底促销价 (priceText)' },
  { value: 'originalPriceText', label: '吸底原价 (originalPriceText)' },
  { value: 'endTimeIso', label: '倒计时截止时间 (endTimeIso)' },
  { value: 'buttonBgColor', label: '按钮背景色 (buttonBgColor)' },
  { value: 'buttonTextColor', label: '按钮文字色 (buttonTextColor)' },
  { value: 'numberColor', label: '数字/价格颜色 (numberColor)' },
  { value: 'webhookUrl', label: '留资 Webhook (webhookUrl)' },
];

export const PageApiConfigModal: React.FC<PageApiConfigModalProps> = ({
  open,
  onClose,
  config,
  blocks,
  onSave,
}) => {
  const [draft, setDraft] = useState<PageApiConfig>(() => structuredClone(config));
  const [activeTab, setActiveTab] = useState<'fields' | 'bindings' | 'rules'>('fields');
  const [testing, setTesting] = useState(false);
  const [normalizedResp, setNormalizedResp] = useState<GoogleApiResponse | null>(
    config.fallbackResponse ?? null,
  );
  const [rawPreviewPayload, setRawPreviewPayload] = useState<unknown>(
    config.fallbackResponse ?? null,
  );
  const [parseStatus, setParseStatus] = useState<{
    checked: boolean;
    ok: boolean;
    protocolValid: boolean;
    detectedProtocol: ApiResponseProtocol;
    apiVersion: string;
    message: string;
    issues: string[];
  }>(() => ({
    checked: Boolean(config.fallbackResponse),
    ok: Boolean(config.fallbackResponse?.data),
    protocolValid: Boolean(config.fallbackResponse?.data),
    detectedProtocol:
      (config.fallbackResponse?.context as ApiResponseProtocol | undefined) ??
      config.responseProtocol ??
      'auto',
    apiVersion: config.fallbackResponse?.apiVersion ?? '1.0',
    message: config.fallbackResponse?.data ? '已加载上次缓存的 API 归一化快照' : '',
    issues: [],
  }));
  const [copiedPath, setCopiedPath] = useState<string>('');

  // Quick-add field binding state
  const [newBindingTarget, setNewBindingTarget] = useState<string>('HeroPromo');
  const [newBindingProp, setNewBindingProp] = useState<string>('headline');
  const [newBindingSource, setNewBindingSource] = useState<string>('fields.hero.headline');
  const [newBindingFallback, setNewBindingFallback] = useState<string>('');

  // Quick-add local rule state
  const [newRuleField, setNewRuleField] = useState<string>('inventory.remaining');
  const [newRuleOp, setNewRuleOp] = useState<'eq' | 'lt' | 'gt' | 'lte' | 'exists'>('lt');
  const [newRuleVal, setNewRuleVal] = useState<string>('50');
  const [newRuleTarget, setNewRuleTarget] = useState<string>('*');
  const [newRuleActionKind, setNewRuleActionKind] = useState<'buttonBgColor' | 'numberColor' | 'hideBlock'>('buttonBgColor');
  const [newRuleActionValue, setNewRuleActionValue] = useState<string>('#E11D48');

  const liveData: GoogleApiData | null = normalizedResp?.data ?? null;
  const flatFields = useMemo(() => flattenGoogleApiFields(liveData), [liveData]);

  const blockTargets = useMemo(() => {
    const seen = new Set<string>();
    const list: Array<{ value: string; label: string }> = [{ value: '*', label: '全部组件 (*)' }];
    for (const b of blocks) {
      if (!seen.has(b.type)) {
        seen.add(b.type);
        list.push({ value: b.type, label: `${b.type}（同类全部）` });
      }
      list.push({ value: b.id, label: `${b.type} #${b.id.slice(-6)}` });
    }
    return list;
  }, [blocks]);

  useEffect(() => {
    if (!open) return undefined;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const updateCustomAdapter = (patch: Partial<CustomApiAdapter>) => {
    const current = draft.customAdapter ?? createDefaultCustomApiAdapter();
    setDraft((prev) => ({
      ...prev,
      customAdapter: { ...current, ...patch },
    }));
  };

  const runFetchAndValidate = async (opts?: {
    endpoint?: string;
    protocol?: ApiResponseProtocol;
    customAdapter?: CustomApiAdapter;
  }) => {
    const endpoint = (opts?.endpoint ?? draft.endpoint).trim();
    const protocol = opts?.protocol ?? draft.responseProtocol ?? 'auto';
    const customAdapter = opts?.customAdapter ?? draft.customAdapter;
    if (!endpoint) return;
    setTesting(true);
    try {
      const headersObj: Record<string, string> = {};
      for (const h of draft.headers) {
        if (h.key.trim()) headersObj[h.key.trim()] = h.value;
      }

      let json: unknown;
      let httpStatus = 200;
      if (endpoint.startsWith('/')) {
        const res = await fetch(endpoint, {
          method: draft.method,
          headers: {
            Accept: 'application/json',
            ...(draft.method === 'POST' ? { 'Content-Type': 'application/json' } : {}),
            ...headersObj,
          },
          body: draft.method === 'POST' && draft.requestBody.trim() ? draft.requestBody : undefined,
        });
        httpStatus = res.status;
        json = await res.json();
      } else {
        try {
          const direct = await fetch(endpoint, {
            method: draft.method,
            headers: {
              Accept: 'application/json',
              ...(draft.method === 'POST' ? { 'Content-Type': 'application/json' } : {}),
              ...headersObj,
            },
            body: draft.method === 'POST' && draft.requestBody.trim() ? draft.requestBody : undefined,
          });
          httpStatus = direct.status;
          json = await direct.json();
        } catch {
          const proxy = await fetch('/api/proxy/google-api', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              endpoint,
              method: draft.method,
              headers: headersObj,
              body: draft.method === 'POST' ? draft.requestBody : undefined,
              protocol,
              customAdapter,
            }),
          });
          httpStatus = proxy.status;
          json = await proxy.json();
        }
      }

      setRawPreviewPayload(json);
      const parsed = parseApiResponse(json, {
        protocol,
        customAdapter,
        httpStatus,
      });

      if (parsed.ok && parsed.data) {
        const validResp: GoogleApiResponse = parsed.normalizedResponse ?? {
          apiVersion: parsed.apiVersion,
          context: parsed.detectedProtocol,
          data: parsed.data,
        };
        setNormalizedResp(validResp);
        setDraft((prev) => ({
          ...prev,
          enabled: true,
          endpoint,
          responseProtocol: protocol,
          customAdapter: customAdapter ?? prev.customAdapter,
          fallbackResponse: validResp,
        }));
        setParseStatus({
          checked: true,
          ok: true,
          protocolValid: parsed.protocolValid,
          detectedProtocol: parsed.detectedProtocol,
          apiVersion: parsed.apiVersion,
          message: `已识别并归一化 ${Object.keys(parsed.data.fields ?? {}).length} 个字段、${parsed.data.items.length} 条列表数据、${parsed.data.interactions.length} 条交互规则`,
          issues: parsed.issues,
        });
      } else if (parsed.error) {
        setNormalizedResp(parsed.normalizedResponse ?? null);
        const protoLabel = getApiProtocolMeta(parsed.detectedProtocol).shortLabel;
        setParseStatus({
          checked: true,
          ok: false,
          protocolValid: parsed.protocolValid,
          detectedProtocol: parsed.detectedProtocol,
          apiVersion: parsed.apiVersion,
          message: `${protoLabel} 错误响应 [${parsed.error.code} ${parsed.error.status ?? ''}]：${parsed.error.message}`,
          issues: parsed.issues,
        });
      } else {
        setNormalizedResp(null);
        setParseStatus({
          checked: true,
          ok: false,
          protocolValid: false,
          detectedProtocol: parsed.detectedProtocol,
          apiVersion: parsed.apiVersion,
          message: `响应结构不符合「${getApiProtocolMeta(protocol).shortLabel}」协议要求`,
          issues: parsed.issues,
        });
      }
    } catch (err: any) {
      setParseStatus({
        checked: true,
        ok: false,
        protocolValid: false,
        detectedProtocol: protocol,
        apiVersion: 'unknown',
        message: err?.message || '请求接口失败',
        issues: [],
      });
    } finally {
      setTesting(false);
    }
  };

  const handleCopyPlaceholder = (path: string) => {
    const token = `{{${path}}}`;
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      navigator.clipboard.writeText(token).catch(() => {});
    }
    setCopiedPath(path);
    window.setTimeout(() => setCopiedPath(''), 1600);
  };

  const handleAddBinding = () => {
    if (!newBindingSource.trim() || !newBindingProp.trim()) return;
    const binding: FieldBinding = {
      id: `bind-${Date.now()}`,
      targetBlock: newBindingTarget,
      propPath: newBindingProp.trim(),
      sourcePath: newBindingSource.trim(),
      fallback: newBindingFallback.trim(),
    };
    setDraft((prev) => ({
      ...prev,
      fieldBindings: [...prev.fieldBindings, binding],
    }));
    setNewBindingFallback('');
  };

  const handleAddLocalRule = () => {
    if (!newRuleField.trim()) return;
    const rule: InteractionRule = {
      id: `local-rule-${Date.now()}`,
      enabled: true,
      description:
        newRuleActionKind === 'hideBlock'
          ? `当 ${newRuleField} ${newRuleOp} ${newRuleVal} 时隐藏 ${newRuleTarget}`
          : `当 ${newRuleField} ${newRuleOp} ${newRuleVal} 时设置 ${newRuleTarget}.${newRuleActionKind} = ${newRuleActionValue}`,
      trigger: 'onDataLoad',
      condition: {
        field: newRuleField.trim(),
        operator: newRuleOp,
        value: newRuleVal,
      },
      actions:
        newRuleActionKind === 'hideBlock'
          ? [{ type: 'toggleBlock', target: newRuleTarget, visible: false }]
          : [{ type: 'setColor', target: newRuleTarget, prop: newRuleActionKind, value: newRuleActionValue }],
    };
    setDraft((prev) => ({
      ...prev,
      localRules: [...prev.localRules, rule],
    }));
  };

  const remoteRules = liveData?.interactions ?? [];
  const activeProtocolMeta = getApiProtocolMeta(draft.responseProtocol);
  const activeCustomAdapter = draft.customAdapter ?? createDefaultCustomApiAdapter();

  return (
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center bg-black/30 p-3 backdrop-blur-md"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
    >
      <div
        className="flex h-[92vh] w-full max-w-[1340px] flex-col overflow-hidden rounded-2xl bg-white shadow-[0_28px_72px_-16px_rgba(0,0,0,0.28),0_0_0_0.5px_rgba(0,0,0,0.08)]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-black/[0.08] bg-[#f5f5f7]/70 px-5 py-3.5 backdrop-blur-md">
          <div className="flex items-center gap-3">
            <span className="inline-flex h-8 w-8 items-center justify-center rounded-xl bg-[#1d1d1f] text-white">
              <Database className="h-4 w-4" />
            </span>
            <div>
              <h2 className="text-sm font-semibold tracking-[-0.01em] text-[#1d1d1f]">
                页面 API 数据源与远程交互规则（多协议自适应引擎）
              </h2>
              <p className="text-[11px] text-[#6e6e73]">
                兼容企业通用 code/msg/data、Google JSON、REST 直出、JSON:API、GraphQL、JSend 与私有路径映射
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-full bg-black/[0.055] text-[#6e6e73] transition hover:bg-black/[0.1] hover:text-[#1d1d1f]"
            title="关闭 (Esc)"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>

        {/* Main 2-column Body */}
        <div className="grid min-h-0 flex-1 grid-cols-1 lg:grid-cols-[430px_minmax(0,1fr)]">
          {/* Left: Endpoint & Protocol Setup */}
          <div className="flex min-w-0 flex-col overflow-y-auto border-r border-[#e5e7eb] bg-[#fafbfc] p-4">
            <div className="space-y-4 text-xs">
              <label className="flex cursor-pointer items-center justify-between rounded-lg border border-[#e5e7eb] bg-white px-3.5 py-2.5">
                <div>
                  <div className="font-semibold text-[#0f1419]">启用页面 API 动态驱动</div>
                  <div className="mt-0.5 text-[11px] text-[#6b7280]">
                    开启后画布、预览页及导出站点均自动拉取接口并归一化执行规则
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={draft.enabled}
                  onChange={(e) => setDraft({ ...draft, enabled: e.target.checked })}
                  className="h-4 w-4 accent-[#0052ff]"
                />
              </label>

              {/* Built-in Multi-Protocol Demo Endpoints */}
              <div>
                <div className="mb-1.5 font-semibold text-[#0f1419]">快速体验各公司主流 API 规范</div>
                <div className="grid grid-cols-2 gap-1.5">
                  {DEMO_SCENARIOS.map((demo) => (
                    <button
                      key={demo.url}
                      type="button"
                      onClick={() => {
                        setDraft((prev) => ({
                          ...prev,
                          endpoint: demo.url,
                          method: 'GET',
                          responseProtocol: demo.protocol,
                          customAdapter: demo.customAdapter ?? prev.customAdapter,
                          enabled: true,
                        }));
                        void runFetchAndValidate({
                          endpoint: demo.url,
                          protocol: demo.protocol,
                          customAdapter: demo.customAdapter,
                        });
                      }}
                      className="cursor-pointer rounded-md border border-[#e5e7eb] bg-white p-2 text-left transition hover:border-[#0052ff] hover:bg-[#f5f8ff]"
                    >
                      <div className="font-semibold text-[#0f1419]">{demo.label}</div>
                      <div className="mt-0.5 line-clamp-1 text-[10px] text-[#6b7280]">{demo.hint}</div>
                    </button>
                  ))}
                </div>
              </div>

              {/* Endpoint & Method */}
              <div>
                <label className="mb-1 block font-semibold text-[#0f1419]">API 接口地址</label>
                <div className="flex gap-1.5">
                  <select
                    value={draft.method}
                    onChange={(e) => setDraft({ ...draft, method: e.target.value as 'GET' | 'POST' })}
                    className="w-20 shrink-0 rounded-md border border-[#e5e7eb] bg-white px-2 py-1.5 font-mono font-semibold outline-none"
                  >
                    <option value="GET">GET</option>
                    <option value="POST">POST</option>
                  </select>
                  <input
                    value={draft.endpoint}
                    onChange={(e) => setDraft({ ...draft, endpoint: e.target.value })}
                    placeholder="https://api.company.com/v1/campaign 或 /api/mock/enterprise-campaign"
                    className="min-w-0 flex-1 rounded-md border border-[#e5e7eb] bg-white px-2.5 py-1.5 font-mono text-[11px] outline-none focus:border-[#0052ff]"
                  />
                </div>
              </div>

              {/* Protocol Specification & Refresh Interval */}
              <div className="space-y-2 rounded-lg border border-[#e5e7eb] bg-white p-3">
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-[1fr_132px]">
                  <div>
                    <label className="mb-1 block font-semibold text-[#0f1419]">响应协议规范</label>
                    <select
                      value={draft.responseProtocol ?? 'auto'}
                      onChange={(e) =>
                        setDraft({ ...draft, responseProtocol: e.target.value as ApiResponseProtocol })
                      }
                      className="w-full rounded-md border border-[#d6e4ff] bg-[#f5f8ff] px-2.5 py-1.5 text-[11.5px] font-semibold text-[#003ecb] outline-none focus:border-[#0052ff]"
                    >
                      {API_PROTOCOL_CATALOG.map((meta) => (
                        <option key={meta.id} value={meta.id}>
                          {meta.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="mb-1 block font-medium text-[#525866]">自动轮询</label>
                    <select
                      value={draft.refreshIntervalSec}
                      onChange={(e) => setDraft({ ...draft, refreshIntervalSec: Number(e.target.value) })}
                      className="w-full rounded-md border border-[#e5e7eb] bg-white px-2 py-1.5 text-[11.5px] outline-none"
                    >
                      <option value={0}>仅加载时拉取</option>
                      <option value={15}>每 15 秒</option>
                      <option value={30}>每 30 秒</option>
                      <option value={60}>每 60 秒</option>
                    </select>
                  </div>
                </div>

                <div className="rounded bg-[#f8fafc] px-2.5 py-1.5 text-[10.5px] leading-relaxed text-[#525866]">
                  <div>{activeProtocolMeta.description}</div>
                  <div className="mt-0.5 font-mono text-[10px] text-[#003ecb]">
                    示例：{activeProtocolMeta.exampleShape}
                  </div>
                </div>

                {draft.responseProtocol === 'custom' && (
                  <div className="space-y-2 border-t border-[#e5e7eb] pt-2.5">
                    <div className="font-semibold text-[#0f1419]">私有协议路径映射配置</div>
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="mb-0.5 block text-[10.5px] text-[#525866]">
                          数据根路径 (dataPath)
                        </label>
                        <input
                          value={activeCustomAdapter.dataPath}
                          onChange={(e) => updateCustomAdapter({ dataPath: e.target.value })}
                          placeholder="如 result.payload 或 Body"
                          className="w-full rounded border border-[#e5e7eb] bg-white px-2 py-1 font-mono text-[11px] outline-none focus:border-[#0052ff]"
                        />
                      </div>
                      <div>
                        <label className="mb-0.5 block text-[10.5px] text-[#525866]">
                          列表数组路径 (itemsPath)
                        </label>
                        <input
                          value={activeCustomAdapter.itemsPath}
                          onChange={(e) => updateCustomAdapter({ itemsPath: e.target.value })}
                          placeholder="如 Body.SkuRecords 或 rows"
                          className="w-full rounded border border-[#e5e7eb] bg-white px-2 py-1 font-mono text-[11px] outline-none focus:border-[#0052ff]"
                        />
                      </div>
                      <div>
                        <label className="mb-0.5 block text-[10.5px] text-[#525866]">
                          状态码路径 (codePath)
                        </label>
                        <input
                          value={activeCustomAdapter.codePath}
                          onChange={(e) => updateCustomAdapter({ codePath: e.target.value })}
                          placeholder="如 Header.RetCode"
                          className="w-full rounded border border-[#e5e7eb] bg-white px-2 py-1 font-mono text-[11px] outline-none focus:border-[#0052ff]"
                        />
                      </div>
                      <div>
                        <label className="mb-0.5 block text-[10.5px] text-[#525866]">
                          成功码集合 (逗号分隔)
                        </label>
                        <input
                          value={activeCustomAdapter.successValues}
                          onChange={(e) => updateCustomAdapter({ successValues: e.target.value })}
                          placeholder="0,200,0000,OK"
                          className="w-full rounded border border-[#e5e7eb] bg-white px-2 py-1 font-mono text-[11px] outline-none focus:border-[#0052ff]"
                        />
                      </div>
                    </div>
                    <div>
                      <label className="mb-0.5 block text-[10.5px] text-[#525866]">
                        错误提示字段路径 (messagePath，选填)
                      </label>
                      <input
                        value={activeCustomAdapter.messagePath}
                        onChange={(e) => updateCustomAdapter({ messagePath: e.target.value })}
                        placeholder="如 Header.RetMsg 或 error.info"
                        className="w-full rounded border border-[#e5e7eb] bg-white px-2 py-1 font-mono text-[11px] outline-none focus:border-[#0052ff]"
                      />
                    </div>
                  </div>
                )}
              </div>

              <label className="flex cursor-pointer items-center gap-2 rounded-md border border-[#e5e7eb] bg-white px-3 py-2">
                <input
                  type="checkbox"
                  checked={draft.allowRemoteRules}
                  onChange={(e) => setDraft({ ...draft, allowRemoteRules: e.target.checked })}
                  className="h-3.5 w-3.5 accent-[#0052ff]"
                />
                <span className="text-[11px] font-medium text-[#0f1419]">
                  自动执行接口返回的交互规则（interactions）
                </span>
              </label>

              {/* Request Headers */}
              <div>
                <div className="mb-1 flex items-center justify-between">
                  <span className="font-medium text-[#525866]">自定义请求头 Headers（选填）</span>
                  <button
                    type="button"
                    onClick={() =>
                      setDraft({ ...draft, headers: [...draft.headers, { key: '', value: '' }] })
                    }
                    className="cursor-pointer text-[11px] font-semibold text-[#0052ff]"
                  >
                    + 添加 Header
                  </button>
                </div>
                {draft.headers.map((h, idx) => (
                  <div key={idx} className="mb-1.5 flex gap-1.5">
                    <input
                      value={h.key}
                      onChange={(e) => {
                        const next = [...draft.headers];
                        next[idx] = { ...h, key: e.target.value };
                        setDraft({ ...draft, headers: next });
                      }}
                      placeholder="Authorization"
                      className="w-1/3 rounded border border-[#e5e7eb] bg-white px-2 py-1 font-mono text-[11px]"
                    />
                    <input
                      value={h.value}
                      onChange={(e) => {
                        const next = [...draft.headers];
                        next[idx] = { ...h, value: e.target.value };
                        setDraft({ ...draft, headers: next });
                      }}
                      placeholder="Bearer ..."
                      className="min-w-0 flex-1 rounded border border-[#e5e7eb] bg-white px-2 py-1 font-mono text-[11px]"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        setDraft({ ...draft, headers: draft.headers.filter((_, i) => i !== idx) })
                      }
                      className="cursor-pointer px-1 text-[#6b7280] hover:text-[#dc2626]"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </div>

              {draft.method === 'POST' && (
                <div>
                  <label className="mb-1 block font-medium text-[#525866]">POST 请求体 (JSON)</label>
                  <textarea
                    rows={3}
                    value={draft.requestBody}
                    onChange={(e) => setDraft({ ...draft, requestBody: e.target.value })}
                    placeholder='{"campaignId":"autumn-2026"}'
                    className="w-full rounded-md border border-[#e5e7eb] bg-white p-2 font-mono text-[11px] outline-none focus:border-[#0052ff]"
                  />
                </div>
              )}

              {/* Fetch & Validate CTA */}
              <button
                type="button"
                disabled={testing || !draft.endpoint.trim()}
                onClick={() => void runFetchAndValidate()}
                className="inline-flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-lg bg-[#0052ff] px-4 py-2.5 text-xs font-semibold text-white transition hover:bg-[#003ecb] disabled:opacity-45"
              >
                {testing ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    <span>正在拉取并解析接口响应…</span>
                  </>
                ) : (
                  <>
                    <RefreshCw className="h-3.5 w-3.5" />
                    <span>测试拉取并解析 API 数据</span>
                  </>
                )}
              </button>

              {/* Validation Feedback Box */}
              {parseStatus.checked && (
                <div
                  className={`rounded-lg border p-3 text-[11px] ${
                    parseStatus.ok
                      ? 'border-[#bbf7d0] bg-[#f0fdf4] text-[#166534]'
                      : 'border-[#fecaca] bg-[#fef2f2] text-[#991b1b]'
                  }`}
                >
                  <div className="flex items-center gap-1.5 font-bold">
                    {parseStatus.ok ? (
                      <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                    ) : (
                      <ShieldAlert className="h-3.5 w-3.5 shrink-0" />
                    )}
                    <span>
                      {parseStatus.ok
                        ? `解析通过 · 识别为「${getApiProtocolMeta(parseStatus.detectedProtocol).shortLabel}」规范`
                        : '协议响应异常 / 业务错误拦截'}
                    </span>
                  </div>
                  <p className="mt-1 leading-relaxed">{parseStatus.message}</p>
                  {parseStatus.issues.length > 0 && (
                    <ul className="mt-1.5 list-disc space-y-0.5 pl-4 text-[10px]">
                      {parseStatus.issues.map((iss, i) => (
                        <li key={i}>{iss}</li>
                      ))}
                    </ul>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* Right: 3-Tab Explorer (Fields / Bindings / Rules) */}
          <div className="flex min-h-0 min-w-0 flex-col bg-white">
            {/* Tabs */}
            <div className="flex items-center justify-between border-b border-[#e5e7eb] px-4 py-2">
              <div className="flex gap-1.5">
                <button
                  type="button"
                  onClick={() => setActiveTab('fields')}
                  className={`inline-flex cursor-pointer items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold ${
                    activeTab === 'fields' ? 'bg-[#0f1419] text-white' : 'text-[#525866] hover:bg-[#f7f8fa]'
                  }`}
                >
                  <Database className="h-3.5 w-3.5" />
                  <span>归一化字段与响应 ({flatFields.length})</span>
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('bindings')}
                  className={`inline-flex cursor-pointer items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold ${
                    activeTab === 'bindings' ? 'bg-[#0f1419] text-white' : 'text-[#525866] hover:bg-[#f7f8fa]'
                  }`}
                >
                  <Link2 className="h-3.5 w-3.5" />
                  <span>字段映射绑定 ({draft.fieldBindings.length})</span>
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('rules')}
                  className={`inline-flex cursor-pointer items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold ${
                    activeTab === 'rules' ? 'bg-[#0f1419] text-white' : 'text-[#525866] hover:bg-[#f7f8fa]'
                  }`}
                >
                  <Workflow className="h-3.5 w-3.5" />
                  <span>交互规则引擎 ({remoteRules.length + draft.localRules.length})</span>
                </button>
              </div>
            </div>

            {/* Tab Content */}
            <div className="min-h-0 flex-1 overflow-y-auto p-4 text-xs">
              {activeTab === 'fields' && (
                <div className="space-y-4">
                  {flatFields.length === 0 ? (
                    <div className="rounded-lg border border-dashed border-[#cbd5e1] p-8 text-center text-[#525866]">
                      <Sparkles className="mx-auto h-6 w-6 text-[#0052ff]" />
                      <p className="mt-2 font-semibold text-[#0f1419]">尚未拉取接口数据</p>
                      <p className="mt-1 text-[11px]">
                        点击左侧任意「主流 API 规范示例」或填写自有业务接口地址并点击「测试拉取」，系统将自动识别协议并提取可绑定字段。
                      </p>
                    </div>
                  ) : (
                    <>
                      <div className="overflow-hidden rounded-lg border border-[#e5e7eb]">
                        <table className="w-full border-collapse text-left text-[11px]">
                          <thead className="bg-[#f7f8fa] text-[#525866]">
                            <tr>
                              <th className="border-b border-[#e5e7eb] px-3 py-2 font-semibold">标准取值路径</th>
                              <th className="border-b border-[#e5e7eb] px-3 py-2 font-semibold">当前返回值</th>
                              <th className="border-b border-[#e5e7eb] px-3 py-2 text-right font-semibold">操作</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-[#eef0f4]">
                            {flatFields.map((entry) => (
                              <tr key={entry.path} className="hover:bg-[#fafbfc]">
                                <td className="px-3 py-2 font-mono font-semibold text-[#0f1419]">
                                  {entry.path}
                                </td>
                                <td className="max-w-[260px] truncate px-3 py-2 text-[#525866]">
                                  {/^#[0-9a-fA-F]{6}$/.test(entry.value) && (
                                    <span
                                      className="mr-1.5 inline-block h-3 w-3 rounded-xs border border-black/15 align-middle"
                                      style={{ backgroundColor: entry.value }}
                                    />
                                  )}
                                  {entry.value}
                                </td>
                                <td className="px-3 py-2 text-right whitespace-nowrap">
                                  <button
                                    type="button"
                                    onClick={() => handleCopyPlaceholder(entry.path)}
                                    className="mr-1.5 inline-flex cursor-pointer items-center gap-1 rounded border border-[#e5e7eb] bg-white px-2 py-0.5 text-[10px] font-medium hover:border-[#0f1419]"
                                  >
                                    {copiedPath === entry.path ? (
                                      <>
                                        <Check className="h-3 w-3 text-[#15803d]" />
                                        <span>已复制</span>
                                      </>
                                    ) : (
                                      <>
                                        <Copy className="h-3 w-3" />
                                        <span>复制模板</span>
                                      </>
                                    )}
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setNewBindingSource(entry.path);
                                      setActiveTab('bindings');
                                    }}
                                    className="cursor-pointer rounded bg-[#eef4ff] px-2 py-0.5 text-[10px] font-semibold text-[#003ecb] hover:bg-[#dce8ff]"
                                  >
                                    绑定组件
                                  </button>
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>

                      {rawPreviewPayload !== null && rawPreviewPayload !== undefined && (
                        <div>
                          <div className="mb-1.5 flex items-center justify-between">
                            <span className="font-semibold text-[#0f1419]">接口原始返回 JSON</span>
                            <span className="rounded bg-[#eef4ff] px-2 py-0.5 font-mono text-[10px] font-semibold text-[#003ecb]">
                              识别协议：{getApiProtocolMeta(parseStatus.detectedProtocol).shortLabel}
                            </span>
                          </div>
                          <pre className="max-h-64 overflow-auto rounded-lg bg-[#0f1419] p-3.5 font-mono text-[11px] leading-relaxed text-[#e5e7eb]">
                            {JSON.stringify(rawPreviewPayload, null, 2)}
                          </pre>
                        </div>
                      )}
                    </>
                  )}
                </div>
              )}

              {activeTab === 'bindings' && (
                <div className="space-y-4">
                  {/* Component-level API associations overview */}
                  {(() => {
                    const boundBlocks = blocks.filter((b) => Boolean((b.props as any)?.apiBinding?.enabled));
                    return (
                      <div className="rounded-lg border border-[#d6e4ff] bg-[#f5f8ff] p-3">
                        <div className="flex items-center justify-between">
                          <span className="font-semibold text-[#003ecb]">
                            组件级直接 API 关联（{boundBlocks.length} 个组件已启用）
                          </span>
                          <span className="text-[10.5px] text-[#525866]">
                            在画布点选任意组件，可在右侧属性栏直接关联本组件专属 API 或页面主 API
                          </span>
                        </div>
                        {boundBlocks.length > 0 && (
                          <div className="mt-2 flex flex-wrap gap-1.5">
                            {boundBlocks.map((b) => {
                              const ab = (b.props as any).apiBinding;
                              return (
                                <span
                                  key={b.id}
                                  className="inline-flex items-center gap-1 rounded border border-[#bfdbfe] bg-white px-2 py-0.5 font-mono text-[10.5px] text-[#0f1419]"
                                >
                                  <strong className="text-[#003ecb]">{b.type}</strong>
                                  <span>
                                    ({ab.sourceMode === 'custom' ? ab.endpoint || '独立API' : '页面主API'} ·{' '}
                                    {(ab.propMappings ?? []).length}映射)
                                  </span>
                                </span>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    );
                  })()}

                  <div className="rounded-lg border border-[#e5e7eb] bg-[#fafbfc] p-3.5">
                    <div className="mb-2.5 font-semibold text-[#0f1419]">新增字段映射（将接口参数直接注入组件属性）</div>
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                      <div>
                        <label className="mb-1 block text-[11px] text-[#525866]">目标组件</label>
                        <select
                          value={newBindingTarget}
                          onChange={(e) => setNewBindingTarget(e.target.value)}
                          className="w-full rounded border border-[#e5e7eb] bg-white px-2 py-1.5 text-xs outline-none"
                        >
                          {blockTargets.map((t) => (
                            <option key={t.value} value={t.value}>
                              {t.label}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className="mb-1 block text-[11px] text-[#525866]">目标组件属性（含按钮色/数字色）</label>
                        <select
                          value={newBindingProp}
                          onChange={(e) => setNewBindingProp(e.target.value)}
                          className="w-full rounded border border-[#e5e7eb] bg-white px-2 py-1.5 text-xs outline-none"
                        >
                          {COMMON_PROP_OPTIONS.map((opt) => (
                            <option key={opt.value} value={opt.value}>
                              {opt.label}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className="mb-1 block text-[11px] text-[#525866]">接口返回路径</label>
                        <input
                          list="brick-api-field-paths"
                          value={newBindingSource}
                          onChange={(e) => setNewBindingSource(e.target.value)}
                          placeholder="fields.hero.headline / headline / items[0].price"
                          className="w-full rounded border border-[#e5e7eb] bg-white px-2 py-1.5 font-mono text-[11px] outline-none focus:border-[#0052ff]"
                        />
                        <datalist id="brick-api-field-paths">
                          {flatFields.map((f) => (
                            <option key={f.path} value={f.path} />
                          ))}
                        </datalist>
                      </div>
                      <div>
                        <label className="mb-1 block text-[11px] text-[#525866]">兜底默认值（选填）</label>
                        <div className="flex gap-1.5">
                          <input
                            value={newBindingFallback}
                            onChange={(e) => setNewBindingFallback(e.target.value)}
                            placeholder="接口未返回时回退"
                            className="min-w-0 flex-1 rounded border border-[#e5e7eb] bg-white px-2 py-1.5 text-xs outline-none"
                          />
                          <button
                            type="button"
                            onClick={handleAddBinding}
                            className="inline-flex shrink-0 cursor-pointer items-center gap-1 rounded bg-[#0f1419] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#0052ff]"
                          >
                            <Plus className="h-3.5 w-3.5" />
                            <span>添加</span>
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>

                  {draft.fieldBindings.length === 0 ? (
                    <p className="py-6 text-center text-[#6b7280]">
                      暂无手动字段映射。你也可以直接在任意组件文案中输入 <code className="rounded bg-[#f3f4f6] px-1">{'{{hero.headline}}'}</code> 实现内联数据绑定，或由接口 <code className="rounded bg-[#f3f4f6] px-1">interactions</code> 自动下发。
                    </p>
                  ) : (
                    <div className="space-y-2">
                      {draft.fieldBindings.map((b) => (
                        <div
                          key={b.id}
                          className="flex items-center justify-between gap-2 rounded-lg border border-[#e5e7eb] bg-white px-3 py-2.5"
                        >
                          <div className="min-w-0 font-mono text-[11px]">
                            <span className="font-bold text-[#003ecb]">{b.targetBlock}</span>
                            <span className="text-[#6b7280]">.{b.propPath}</span>
                            <span className="mx-2 text-[#9ca3af]">&lt;-</span>
                            <span className="font-semibold text-[#0f1419]">{b.sourcePath}</span>
                            {b.fallback && (
                              <span className="ml-2 text-[#6b7280]">(兜底: {b.fallback})</span>
                            )}
                          </div>
                          <button
                            type="button"
                            onClick={() =>
                              setDraft({
                                ...draft,
                                fieldBindings: draft.fieldBindings.filter((item) => item.id !== b.id),
                              })
                            }
                            className="cursor-pointer rounded p-1 text-[#6b7280] hover:bg-[#fee2e2] hover:text-[#dc2626]"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {activeTab === 'rules' && (
                <div className="space-y-4">
                  {/* Remote API Interactions */}
                  <div>
                    <div className="mb-2 flex items-center justify-between">
                      <span className="font-semibold text-[#0f1419]">
                        接口下发交互规则（interactions · {remoteRules.length} 条）
                      </span>
                      <span className="text-[11px] text-[#6b7280]">
                        {draft.allowRemoteRules ? '已启用自动执行' : '当前已暂停执行'}
                      </span>
                    </div>

                    {remoteRules.length === 0 ? (
                      <div className="rounded-lg border border-dashed border-[#cbd5e1] p-5 text-center text-[#6b7280]">
                        当前接口未返回 <code className="rounded bg-[#f3f4f6] px-1">interactions</code> 远程规则（可在下方添加页面本地联动规则）。
                      </div>
                    ) : (
                      <div className="space-y-2.5">
                        {remoteRules.map((rule) => {
                          const hit = evaluateInteractionCondition(rule.condition, liveData);
                          return (
                            <div
                              key={rule.id}
                              className="rounded-lg border border-[#e5e7eb] bg-[#fafbfc] p-3"
                            >
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <div className="flex items-center gap-2">
                                  <span className="rounded bg-[#0f1419] px-1.5 py-0.5 font-mono text-[10px] font-semibold text-white">
                                    {rule.trigger}
                                  </span>
                                  <span className="font-bold text-[#0f1419]">{rule.id}</span>
                                </div>
                                <span
                                  className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                                    hit
                                      ? 'bg-[#dcfce7] text-[#15803d]'
                                      : 'bg-[#f3f4f6] text-[#6b7280]'
                                  }`}
                                >
                                  <Play className="h-2.5 w-2.5" />
                                  {hit ? '条件已命中' : '条件未命中'}
                                </span>
                              </div>
                              {rule.description && (
                                <p className="mt-1.5 text-[11px] text-[#374151]">{rule.description}</p>
                              )}
                              {rule.condition && (
                                <div className="mt-1.5 font-mono text-[10px] text-[#525866]">
                                  IF {rule.condition.field} {rule.condition.operator}{' '}
                                  {JSON.stringify(rule.condition.value)}
                                </div>
                              )}
                              <div className="mt-2 flex flex-wrap gap-1.5">
                                {rule.actions.map((act, idx) => (
                                  <span
                                    key={idx}
                                    className="rounded border border-[#d6e4ff] bg-white px-2 py-0.5 font-mono text-[10px] text-[#003ecb]"
                                  >
                                    {act.type}
                                    {'target' in act ? `(${act.target})` : ''}
                                    {'prop' in act ? `.${act.prop}` : ''}
                                    {'value' in act ? `=${String(act.value)}` : ''}
                                    {'visible' in act ? `=${act.visible ? 'show' : 'hide'}` : ''}
                                  </span>
                                ))}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  {/* Local Supplemental Rules */}
                  <div className="border-t border-[#e5e7eb] pt-4">
                    <div className="mb-2 font-semibold text-[#0f1419]">
                      补充页面本地联动规则（基于任意接口字段控制组件颜色或显隐）
                    </div>
                    <div className="grid grid-cols-2 gap-2 rounded-lg border border-[#e5e7eb] bg-[#fafbfc] p-3 sm:grid-cols-6">
                      <input
                        value={newRuleField}
                        onChange={(e) => setNewRuleField(e.target.value)}
                        placeholder="字段如 inventory.remaining"
                        className="col-span-2 rounded border border-[#e5e7eb] bg-white px-2 py-1 font-mono text-[11px]"
                      />
                      <select
                        value={newRuleOp}
                        onChange={(e) => setNewRuleOp(e.target.value as any)}
                        className="rounded border border-[#e5e7eb] bg-white px-1.5 py-1 text-[11px]"
                      >
                        <option value="lt">小于 (&lt;)</option>
                        <option value="lte">小于等于 (&lt;=)</option>
                        <option value="eq">等于 (==)</option>
                        <option value="gt">大于 (&gt;)</option>
                        <option value="exists">存在</option>
                      </select>
                      <input
                        value={newRuleVal}
                        onChange={(e) => setNewRuleVal(e.target.value)}
                        placeholder="阈值"
                        className="rounded border border-[#e5e7eb] bg-white px-2 py-1 font-mono text-[11px]"
                      />
                      <select
                        value={newRuleTarget}
                        onChange={(e) => setNewRuleTarget(e.target.value)}
                        className="col-span-2 rounded border border-[#e5e7eb] bg-white px-2 py-1 text-[11px]"
                      >
                        {blockTargets.map((t) => (
                          <option key={t.value} value={t.value}>
                            {t.label}
                          </option>
                        ))}
                      </select>
                      <select
                        value={newRuleActionKind}
                        onChange={(e) => setNewRuleActionKind(e.target.value as any)}
                        className="col-span-3 rounded border border-[#e5e7eb] bg-white px-2 py-1 text-[11px]"
                      >
                        <option value="buttonBgColor">修改按钮背景色 (buttonBgColor)</option>
                        <option value="numberColor">修改数字/价格颜色 (numberColor)</option>
                        <option value="hideBlock">隐藏目标组件 (toggleBlock)</option>
                      </select>
                      {newRuleActionKind !== 'hideBlock' ? (
                        <input
                          value={newRuleActionValue}
                          onChange={(e) => setNewRuleActionValue(e.target.value)}
                          placeholder="#E11D48"
                          className="col-span-2 rounded border border-[#e5e7eb] bg-white px-2 py-1 font-mono text-[11px]"
                        />
                      ) : (
                        <div className="col-span-2 flex items-center text-[11px] text-[#6b7280]">
                          条件满足时隐藏
                        </div>
                      )}
                      <button
                        type="button"
                        onClick={handleAddLocalRule}
                        className="cursor-pointer rounded bg-[#0f1419] px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-[#0052ff]"
                      >
                        + 添加
                      </button>
                    </div>

                    {draft.localRules.length > 0 && (
                      <div className="mt-2.5 space-y-2">
                        {draft.localRules.map((lr) => (
                          <div
                            key={lr.id}
                            className="flex items-center justify-between gap-2 rounded-lg border border-[#e5e7eb] bg-white px-3 py-2"
                          >
                            <span className="text-[11px] text-[#0f1419]">{lr.description}</span>
                            <button
                              type="button"
                              onClick={() =>
                                setDraft({
                                  ...draft,
                                  localRules: draft.localRules.filter((item) => item.id !== lr.id),
                                })
                              }
                              className="cursor-pointer rounded p-1 text-[#6b7280] hover:bg-[#fee2e2] hover:text-[#dc2626]"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* Footer */}
            <div className="flex items-center justify-between border-t border-[#e5e7eb] bg-[#fafbfc] px-4 py-3">
              <div className="text-[11px] text-[#525866]">
                状态：
                <strong className={draft.enabled ? 'text-[#15803d]' : 'text-[#6b7280]'}>
                  {draft.enabled ? `已启用动态 API（${activeProtocolMeta.shortLabel}）` : '未启用'}
                </strong>
                {draft.fieldBindings.length > 0 && ` · ${draft.fieldBindings.length} 项字段绑定`}
                {remoteRules.length + draft.localRules.length > 0 &&
                  ` · ${remoteRules.length + draft.localRules.length} 条交互规则`}
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="cursor-pointer rounded-md border border-[#e5e7eb] bg-white px-3.5 py-1.5 text-xs font-medium text-[#525866] hover:text-[#0f1419]"
                >
                  取消
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onSave(draft, normalizedResp);
                    onClose();
                  }}
                  className="cursor-pointer rounded-md bg-[#0f1419] px-4 py-1.5 text-xs font-semibold text-white transition hover:bg-[#0052ff]"
                >
                  保存并应用到当前页面
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
