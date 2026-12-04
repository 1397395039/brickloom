import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Cloud,
  Copy,
  Crosshair,
  Download,
  ExternalLink,
  Globe,
  History,
  Link2,
  Loader2,
  RefreshCw,
  Rocket,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  Undo2,
  X,
} from 'lucide-react';
import type {
  DeployedSite,
  DeployProviderId,
  DeployProviderInfo,
  PageDocument,
  PreflightCategory,
  PreflightReport,
  SiteDocument,
  SiteRoutingMode,
} from '@brick/spec';
import { QrCodeCanvas } from './QrCodeCanvas.js';
import { ConfirmDialog } from '../../components/ConfirmDialog.js';

interface PublishModalProps {
  open: boolean;
  onClose: () => void;
  document: PageDocument;
  site?: SiteDocument;
  onRestoreDocument: (doc: PageDocument, restoredSite?: SiteDocument) => void;
  onChangeRoutingMode?: (mode: SiteRoutingMode) => void;
  onLocateIssue?: (pageId: string, blockId?: string) => void;
}

const CATEGORY_LABELS: Record<PreflightCategory, string> = {
  schema: '结构契约与自定义组件',
  routing: '多页路由与导航体检',
  assets: '视觉素材与外链可达性',
  api: '动态 API 协议连通性',
  'h5-wcag': 'H5 适配与 WCAG 对比度',
};

export const PublishModal: React.FC<PublishModalProps> = ({
  open,
  onClose,
  document: pageDoc,
  site: siteDoc,
  onRestoreDocument,
  onChangeRoutingMode,
  onLocateIssue,
}) => {
  const [activeTab, setActiveTab] = useState<'publish' | 'history'>('publish');
  const [providers, setProviders] = useState<DeployProviderInfo[]>([]);
  const [selectedProvider, setSelectedProvider] = useState<DeployProviderId>('local');
  const [sites, setSites] = useState<DeployedSite[]>([]);
  const [targetSiteId, setTargetSiteId] = useState<string>('');
  const [customSlug, setCustomSlug] = useState<string>('');
  const [releaseNote, setReleaseNote] = useState<string>('');

  const [auditing, setAuditing] = useState(false);
  const [preflight, setPreflight] = useState<PreflightReport | null>(null);
  const [publishing, setPublishing] = useState(false);
  const [rollingBackId, setRollingBackId] = useState('');
  const [restoringKey, setRestoringKey] = useState('');
  const [activeResultSite, setActiveResultSite] = useState<DeployedSite | null>(null);
  const [pendingDeleteSite, setPendingDeleteSite] = useState<DeployedSite | null>(null);
  const [deletingSite, setDeletingSite] = useState(false);

  const [errorMsg, setErrorMsg] = useState('');
  const [copiedKey, setCopiedKey] = useState('');
  const qrWrapRef = useRef<HTMLDivElement | null>(null);
  const activeResultSiteRef = useRef<DeployedSite | null>(activeResultSite);

  useEffect(() => {
    activeResultSiteRef.current = activeResultSite;
  }, [activeResultSite]);

  const runAudit = useCallback(
    async (providerId: DeployProviderId) => {
      setAuditing(true);
      setErrorMsg('');
      const controller = new AbortController();
      const timer = window.setTimeout(() => controller.abort(), 15_000);
      try {
        const res = await fetch('/api/deploy/preflight', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal: controller.signal,
          body: JSON.stringify({ document: pageDoc, ...(siteDoc ? { site: siteDoc } : {}), provider: providerId }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data?.error || '体检执行失败');
        setPreflight(data.report as PreflightReport);
      } catch (err: any) {
        const msg =
          err?.name === 'AbortError'
            ? '体检请求超时，请检查后端服务是否正常运行后重试'
            : typeof navigator !== 'undefined' && !navigator.onLine
              ? '当前网络连接已断开，请恢复网络后点击「重新体检」'
              : err?.message || '上线前体检请求失败，请确认 agent-server (:8787) 已启动';
        setErrorMsg(msg);
      } finally {
        window.clearTimeout(timer);
        setAuditing(false);
      }
    },
    [pageDoc, siteDoc],
  );

  const loadDeployMeta = useCallback(async () => {
    try {
      const [provRes, sitesRes] = await Promise.all([
        fetch('/api/deploy/providers'),
        fetch('/api/deploy/sites'),
      ]);
      if (provRes.ok) {
        const d = await provRes.json();
        if (Array.isArray(d?.providers)) setProviders(d.providers as DeployProviderInfo[]);
      }
      if (sitesRes.ok) {
        const d = await sitesRes.json();
        if (Array.isArray(d?.sites)) {
          const list = d.sites as DeployedSite[];
          setSites(list);
          if (list.length > 0 && !activeResultSiteRef.current) {
            setActiveResultSite(list[0]!);
          }
        }
      }
    } catch {
      // Ignore transient load errors
    }
  }, []);

  useEffect(() => {
    if (!open) return undefined;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !pendingDeleteSite) onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose, pendingDeleteSite]);

  useEffect(() => {
    if (!open) return undefined;
    const timer = window.setTimeout(() => {
      void loadDeployMeta();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [open, loadDeployMeta]);

  useEffect(() => {
    if (!open) return undefined;
    const timer = window.setTimeout(() => {
      void runAudit(selectedProvider);
    }, 0);
    return () => window.clearTimeout(timer);
  }, [open, selectedProvider, runAudit]);

  const currentProviderInfo = useMemo(
    () => providers.find((p) => p.id === selectedProvider),
    [providers, selectedProvider],
  );

  const groupedChecks = useMemo(() => {
    const groups: Record<PreflightCategory, PreflightReport['checks']> = {
      schema: [],
      routing: [],
      assets: [],
      api: [],
      'h5-wcag': [],
    };
    for (const ck of preflight?.checks ?? []) {
      groups[ck.category].push(ck);
    }
    return groups;
  }, [preflight]);

  if (!open) return null;

  const copyText = (key: string, text: string) => {
    navigator.clipboard?.writeText(text).catch(() => {});
    setCopiedKey(key);
    window.setTimeout(() => setCopiedKey(''), 1800);
  };

  const handleDownloadQr = () => {
    const canvas = qrWrapRef.current?.querySelector('canvas');
    if (!canvas) return;
    const dataUrl = canvas.toDataURL('image/png');
    const a = document.createElement('a');
    a.href = dataUrl;
    a.download = `${activeResultSite?.slug || 'campaign'}-qrcode.png`;
    a.click();
  };

  const handlePublish = async () => {
    if (publishing) return;
    setPublishing(true);
    setErrorMsg('');
    try {
      const res = await fetch('/api/deploy/publish', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          document: pageDoc,
          ...(siteDoc ? { site: siteDoc } : {}),
          provider: selectedProvider,
          siteId: targetSiteId || undefined,
          slug: !targetSiteId && customSlug.trim() ? customSlug.trim() : undefined,
          note: releaseNote.trim() || undefined,
          allowWarnings: true,
        }),
      });
      const data = await res.json();
      if (data?.preflight) {
        setPreflight(data.preflight as PreflightReport);
      }
      if (!res.ok) {
        throw new Error(data?.error || '发布失败');
      }
      const site = data.site as DeployedSite;
      setActiveResultSite(site);
      setTargetSiteId(site.siteId);
      setReleaseNote('');
      setSites((prev) => [site, ...prev.filter((s) => s.siteId !== site.siteId)]);
    } catch (err: any) {
      setErrorMsg(err?.message || '发布站点失败');
    } finally {
      setPublishing(false);
    }
  };

  const handleRollback = async (siteId: string, versionId: string) => {
    setRollingBackId(`${siteId}:${versionId}`);
    setErrorMsg('');
    try {
      const res = await fetch(`/api/deploy/sites/${encodeURIComponent(siteId)}/rollback`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ versionId }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || '回滚失败');
      const updated = data.site as DeployedSite;
      setSites((prev) => prev.map((s) => (s.siteId === updated.siteId ? updated : s)));
      if (activeResultSite?.siteId === updated.siteId) {
        setActiveResultSite(updated);
      }
    } catch (err: any) {
      setErrorMsg(err?.message || '版本回滚失败');
    } finally {
      setRollingBackId('');
    }
  };

  const handleRestoreVersionToStudio = async (siteId: string, versionId: string) => {
    setRestoringKey(`${siteId}:${versionId}`);
    setErrorMsg('');
    try {
      const res = await fetch(
        `/api/deploy/sites/${encodeURIComponent(siteId)}/versions/${encodeURIComponent(versionId)}/schema`,
      );
      const data = await res.json();
      if (!res.ok || !data?.document) throw new Error(data?.error || '读取历史版本快照失败');
      onRestoreDocument(data.document as PageDocument, data.site as SiteDocument | undefined);
      onClose();
    } catch (err: any) {
      setErrorMsg(err?.message || '恢复到画布失败');
    } finally {
      setRestoringKey('');
    }
  };

  const handleConfirmDeleteSite = async () => {
    if (!pendingDeleteSite || deletingSite) return;
    const siteId = pendingDeleteSite.siteId;
    setDeletingSite(true);
    setErrorMsg('');
    try {
      const res = await fetch(`/api/deploy/sites/${encodeURIComponent(siteId)}`, { method: 'DELETE' });
      if (!res.ok) {
        const data = await res.json().catch(() => null);
        throw new Error(data?.error || '删除站点失败');
      }
      const data = await res.json();
      const next = (data.sites ?? []) as DeployedSite[];
      setSites(next);
      if (activeResultSite?.siteId === siteId) {
        setActiveResultSite(next[0] ?? null);
      }
      if (targetSiteId === siteId) setTargetSiteId('');
      setPendingDeleteSite(null);
    } catch (err: any) {
      setErrorMsg(err?.message || '删除站点失败');
    } finally {
      setDeletingSite(false);
    }
  };

  const canClickPublish =
    !publishing &&
    !auditing &&
    Boolean(preflight?.canPublish) &&
    Boolean(currentProviderInfo?.configured ?? selectedProvider === 'local');

  return (
    <div
      className="fixed inset-0 z-[110] flex items-center justify-center bg-black/24 p-3 backdrop-blur-md"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="一键发布上线"
    >
      <div
        className="liquid-glass-modal relative flex h-[90vh] w-full max-w-[1160px] flex-col overflow-hidden rounded-[22px]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Header */}
        <div className="relative z-10 flex flex-wrap items-center justify-between gap-3 border-b border-black/[0.06] bg-white/55 px-5 py-3.5">
          <div className="flex items-center gap-3">
            <span className="inline-flex h-8 w-8 items-center justify-center rounded-xl bg-[#0071e3] text-white shadow-[0_2px_8px_rgba(0,113,227,0.3)]">
              <Rocket className="h-4 w-4" />
            </span>
            <div>
              <h2 className="text-sm font-semibold tracking-[-0.01em] text-[#1d1d1f]">
                一键发布上线（上线前体检与独立托管）
              </h2>
              <p className="text-[11px] text-[#6e6e73]">
                自动体检 Schema、多页路由、素材外链、动态 API 与 H5/WCAG 对比度，秒级生成独立站点、短链与扫码二维码
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            <div className="flex rounded-[9px] bg-black/[0.055] p-[2px] text-xs">
              <button
                type="button"
                onClick={() => setActiveTab('publish')}
                className={`inline-flex cursor-pointer items-center gap-1.5 rounded-[7px] px-3 py-1 transition ${
                  activeTab === 'publish'
                    ? 'bg-white font-semibold text-[#1d1d1f] shadow-[0_1px_2px_rgba(0,0,0,0.08)]'
                    : 'font-medium text-[#6e6e73] hover:text-[#1d1d1f]'
                }`}
              >
                <ShieldCheck className="h-3.5 w-3.5 text-[#0071e3]" />
                <span>上线体检与发布</span>
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('history')}
                className={`inline-flex cursor-pointer items-center gap-1.5 rounded-[7px] px-3 py-1 tabular-nums transition ${
                  activeTab === 'history'
                    ? 'bg-white font-semibold text-[#1d1d1f] shadow-[0_1px_2px_rgba(0,0,0,0.08)]'
                    : 'font-medium text-[#6e6e73] hover:text-[#1d1d1f]'
                }`}
              >
                <History className="h-3.5 w-3.5 text-[#0071e3]" />
                <span>站点历史与回滚 ({sites.length})</span>
              </button>
            </div>

            <button
              type="button"
              onClick={onClose}
              aria-label="关闭发布弹窗"
              className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-full bg-black/[0.055] text-[#6e6e73] transition hover:bg-black/[0.1] hover:text-[#1d1d1f]"
              title="关闭发布弹窗 (Esc)"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        {errorMsg && (
          <div className="relative z-10 flex items-center justify-between gap-3 border-b border-red-200/80 bg-red-50/90 px-5 py-2 text-xs font-medium text-[#d70015]">
            <span>{errorMsg}</span>
            <button
              type="button"
              onClick={() => {
                setErrorMsg('');
                void runAudit(selectedProvider);
              }}
              className="shrink-0 cursor-pointer rounded-md bg-white px-2.5 py-1 text-[11px] font-semibold text-[#d70015] ring-1 ring-red-200 hover:bg-red-50"
            >
              重新体检
            </button>
          </div>
        )}

        {activeTab === 'publish' ? (
          <div className="relative z-10 grid min-h-0 flex-1 grid-cols-1 lg:grid-cols-[minmax(0,1fr)_350px]">
            {/* Left: Pre-flight Dashboard + Deploy Provider Config */}
            <div className="flex min-h-0 flex-col overflow-y-auto border-r border-black/[0.06] p-5">
              {/* Pre-flight Score Header */}
              <div className="liquid-glass-card flex flex-wrap items-center justify-between gap-3 rounded-xl p-4">
                <div className="flex items-center gap-3">
                  <div
                    className={`flex h-12 w-12 items-center justify-center rounded-xl font-mono text-base font-extrabold tabular-nums ${
                      auditing
                        ? 'bg-[#0071e3]/10 text-[#0071e3]'
                        : preflight?.canPublish
                          ? preflight.warningCount === 0
                            ? 'bg-[#34c759]/15 text-[#1b7f3a]'
                            : 'bg-amber-100 text-amber-700'
                          : 'bg-red-100 text-[#d70015]'
                    }`}
                  >
                    {auditing ? <Loader2 className="h-5 w-5 animate-spin" /> : preflight?.score ?? '--'}
                  </div>
                  <div>
                    <div className="text-sm font-bold text-[#1d1d1f]">
                      {auditing
                        ? '正在执行上线前 5 维度自动体检…'
                        : preflight?.canPublish
                          ? preflight.warningCount === 0
                            ? '上线体检全部通过，可立即发布'
                            : `体检可发布（${preflight.warningCount} 项优化建议）`
                          : `发现 ${preflight?.blockerCount ?? 0} 项阻塞问题，暂不可发布`}
                    </div>
                    <div className="mt-0.5 text-[11px] tabular-nums text-[#6e6e73]">
                      {siteDoc && siteDoc.pages.length > 1
                        ? `当前站点：${siteDoc.name} · 共 ${siteDoc.pages.length} 页 / ${siteDoc.pages.reduce((s, p) => s + p.document.blocks.length, 0)} 个区块`
                        : `当前页面：${pageDoc.title} · 共 ${pageDoc.blocks.length} 个区块`}
                    </div>
                  </div>
                </div>

                <button
                  type="button"
                  disabled={auditing}
                  onClick={() => void runAudit(selectedProvider)}
                  className="liquid-glass-chip inline-flex cursor-pointer items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium disabled:opacity-50"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${auditing ? 'animate-spin' : ''}`} />
                  <span>重新体检</span>
                </button>
              </div>

              {/* 5-Category Check Cards */}
              <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-2">
                {(Object.keys(CATEGORY_LABELS) as PreflightCategory[]).map((cat, catIdx, arr) => {
                  const items = groupedChecks[cat];
                  const isLastOdd = arr.length % 2 === 1 && catIdx === arr.length - 1;
                  return (
                    <div
                      key={cat}
                      className={`rounded-xl border border-[#e5e7eb] bg-white p-3.5 ${
                        isLastOdd ? 'md:col-span-2' : ''
                      }`}
                    >
                      <div className="mb-2 flex items-center justify-between text-xs font-bold text-[#0f1419]">
                        <span>{CATEGORY_LABELS[cat]}</span>
                        <span className="font-mono text-[10.5px] text-[#6b7280]">{items.length} 项</span>
                      </div>
                      <div className="space-y-2">
                        {items.length === 0 ? (
                          <div className="text-[11px] text-[#6b7280]">检测中…</div>
                        ) : (
                          items.map((ck) => {
                            const canLocate = Boolean(
                              onLocateIssue &&
                                ck.status !== 'passed' &&
                                (ck.pageId || (ck.blockId && siteDoc?.homePageId)),
                            );
                            const locatePageId = ck.pageId || siteDoc?.homePageId || '';
                            return (
                              <div
                                key={ck.id}
                                className={`rounded-lg border p-2.5 text-[11px] ${
                                  ck.status === 'passed'
                                    ? 'border-[#dcfce7] bg-[#f0fdf4]/70 text-[#166534]'
                                    : ck.status === 'warning'
                                      ? 'border-[#fde68a] bg-[#fffbeb] text-[#92400e]'
                                      : 'border-[#fecaca] bg-[#fef2f2] text-[#991b1b]'
                                }`}
                              >
                                <div className="flex items-start justify-between gap-2">
                                  <div className="flex items-start gap-1.5 font-semibold">
                                    {ck.status === 'passed' ? (
                                      <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#16a34a]" />
                                    ) : ck.status === 'warning' ? (
                                      <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#d97706]" />
                                    ) : (
                                      <ShieldAlert className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#dc2626]" />
                                    )}
                                    <span>{ck.title}</span>
                                  </div>
                                  {canLocate && locatePageId && (
                                    <button
                                      type="button"
                                      onClick={() => onLocateIssue?.(locatePageId, ck.blockId)}
                                      className="inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-md bg-white/90 px-2 py-0.5 text-[10.5px] font-semibold text-[#0071e3] shadow-xs ring-1 ring-[#0071e3]/25 transition hover:bg-[#0071e3] hover:text-white"
                                    >
                                      <Crosshair className="h-3 w-3" />
                                      <span>定位修复</span>
                                    </button>
                                  )}
                                </div>
                                <p className="mt-1 pl-5 leading-relaxed opacity-90">{ck.detail}</p>
                                {ck.fixHint && (
                                  <p className="mt-1 pl-5 font-medium underline decoration-dotted">
                                    修复建议：{ck.fixHint}
                                  </p>
                                )}
                              </div>
                            );
                          })
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Deploy Provider Selection */}
              <div className="mt-5">
                <div className="mb-2 flex items-center gap-1.5 text-xs font-bold text-[#0f1419]">
                  <Cloud className="h-3.5 w-3.5 text-[#0052ff]" />
                  <span>选择发布托管渠道（Deploy Provider）</span>
                </div>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
                  {providers.map((p) => {
                    const active = selectedProvider === p.id;
                    return (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => setSelectedProvider(p.id)}
                        className={`flex cursor-pointer flex-col justify-between rounded-lg border p-3 text-left transition ${
                          active
                            ? 'border-[#0052ff] bg-[#f5f8ff]'
                            : 'border-[#e5e7eb] bg-white hover:border-[#9ca3af]'
                        }`}
                      >
                        <div>
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-bold text-[#0f1419]">{p.displayName}</span>
                            <span
                              className={`rounded px-1.5 py-0.5 text-[9.5px] font-semibold ${
                                p.configured
                                  ? 'bg-[#dcfce7] text-[#15803d]'
                                  : 'bg-[#f3f4f6] text-[#6b7280]'
                              }`}
                            >
                              {p.configured ? '已就绪' : '待配置凭证'}
                            </span>
                          </div>
                          <p className="mt-1 text-[10.5px] leading-relaxed text-[#525866]">{p.description}</p>
                        </div>
                        {!p.configured && p.requiredEnvVars.length > 0 && (
                          <div className="mt-2 truncate font-mono text-[9.5px] text-[#9ca3af]">
                            需配置: {p.requiredEnvVars.join(', ')}
                          </div>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Target Site & Release Note */}
              <div className="mt-4 grid grid-cols-1 gap-3 rounded-xl border border-[#e5e7eb] bg-[#fafbfc] p-3.5 text-xs sm:grid-cols-3">
                <div>
                  <label className="mb-1 block font-medium text-[#525866]">发布目标站点</label>
                  <select
                    value={targetSiteId}
                    onChange={(e) => setTargetSiteId(e.target.value)}
                    className="w-full rounded-md border border-[#e5e7eb] bg-white px-2.5 py-1.5 text-xs outline-none"
                  >
                    <option value="">+ 创建全新独立站点</option>
                    {sites.map((s) => (
                      <option key={s.siteId} value={s.siteId}>
                        迭代更新：{s.slug} (当前 {s.activeVersionId})
                      </option>
                    ))}
                  </select>
                </div>

                {!targetSiteId ? (
                  <div>
                    <label className="mb-1 block font-medium text-[#525866]">自定义路径 Slug（选填）</label>
                    <input
                      value={customSlug}
                      onChange={(e) => setCustomSlug(e.target.value)}
                      placeholder="如 coffee-promo（留空自动生成）"
                      className="w-full rounded-md border border-[#e5e7eb] bg-white px-2.5 py-1.5 font-mono text-xs outline-none focus:border-[#0052ff]"
                    />
                  </div>
                ) : (
                  <div>
                    <label className="mb-1 block font-medium text-[#525866]">当前站点路径</label>
                    <div className="rounded-md border border-[#e5e7eb] bg-[#f3f4f6] px-2.5 py-1.5 font-mono text-xs text-[#374151]">
                      /p/{sites.find((s) => s.siteId === targetSiteId)?.slug}/
                    </div>
                  </div>
                )}

                <div>
                  <label className="mb-1 block font-medium text-[#525866]">本次版本说明（选填）</label>
                  <input
                    value={releaseNote}
                    onChange={(e) => setReleaseNote(e.target.value)}
                    placeholder="例如：更新双十一主图与优惠券"
                    className="w-full rounded-md border border-[#e5e7eb] bg-white px-2.5 py-1.5 text-xs outline-none focus:border-[#0052ff]"
                  />
                </div>

                {siteDoc && siteDoc.pages.length > 1 && onChangeRoutingMode && (
                  <div className="sm:col-span-3 flex flex-wrap items-center justify-between gap-2 border-t border-[#e5e7eb] pt-2.5">
                    <div>
                      <div className="font-medium text-[#1d1d1f]">多页路由模式（Routing Mode）</div>
                      <div className="text-[10.5px] text-[#6b7280]">
                        Hash 路由零配置兼容任意静态空间；Clean Path 支持服务端 SPA Rewrite 无 `#` 洁净路径
                      </div>
                    </div>
                    <div className="flex rounded-lg bg-black/[0.05] p-0.5 text-[11px]">
                      <button
                        type="button"
                        onClick={() => onChangeRoutingMode('hash')}
                        className={`cursor-pointer rounded-md px-2.5 py-1 transition ${
                          (siteDoc.routingMode ?? 'hash') === 'hash'
                            ? 'bg-white font-semibold text-[#1d1d1f] shadow-xs'
                            : 'text-[#6e6e73] hover:text-[#1d1d1f]'
                        }`}
                      >
                        Hash (#/slug)
                      </button>
                      <button
                        type="button"
                        onClick={() => onChangeRoutingMode('clean')}
                        className={`cursor-pointer rounded-md px-2.5 py-1 transition ${
                          siteDoc.routingMode === 'clean'
                            ? 'bg-white font-semibold text-[#0071e3] shadow-xs'
                            : 'text-[#6e6e73] hover:text-[#1d1d1f]'
                        }`}
                      >
                        Clean Path (/slug)
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>

            {/* Right: Publish Trigger & Live Access Card (URL + Short Link + Mobile QR) */}
            <div className="flex min-h-0 flex-col justify-between bg-white/45 p-5">
              <div className="space-y-4 overflow-y-auto">
                <button
                  type="button"
                  disabled={!canClickPublish}
                  onClick={() => void handlePublish()}
                  className="inline-flex w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-[#0071e3] py-3 text-sm font-semibold text-white shadow-[0_2px_8px_rgba(0,113,227,0.3)] transition hover:bg-[#0077ed] active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-45"
                >
                  {publishing ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      <span>正在装配静态产物并上线…</span>
                    </>
                  ) : (
                    <>
                      <Rocket className="h-4 w-4" />
                      <span>{targetSiteId ? '发布新版本并上线' : '一键构建并发布上线'}</span>
                    </>
                  )}
                </button>

                {activeResultSite ? (
                  <div className="space-y-3 rounded-xl border border-[#bbf7d0] bg-white p-4 shadow-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[#15803d]">
                        <span className="h-2 w-2 rounded-full bg-[#16a34a]" />
                        <span>已在线运行 · {activeResultSite.activeVersionId}</span>
                      </span>
                      <span className="font-mono text-[10.5px] text-[#6b7280]">
                        {activeResultSite.visits} 次访问
                      </span>
                    </div>

                    {/* QR Code for instant H5 mobile scan */}
                    <div className="flex flex-col items-center rounded-lg border border-[#e5e7eb] bg-[#fafbfc] p-4">
                      <div ref={qrWrapRef} className="rounded-lg bg-white p-2 shadow-xs">
                        <QrCodeCanvas value={activeResultSite.qrUrl} size={152} />
                      </div>
                      <p className="mt-2.5 text-center text-[11px] font-medium text-[#374151]">
                        手机扫码即可真机体验 H5 活动页
                      </p>
                      <button
                        type="button"
                        onClick={handleDownloadQr}
                        className="mt-2 inline-flex cursor-pointer items-center gap-1 rounded border border-[#e5e7eb] bg-white px-2.5 py-1 text-[11px] font-medium text-[#0f1419] hover:border-[#0052ff]"
                      >
                        <Download className="h-3 w-3" />
                        <span>下载二维码 PNG</span>
                      </button>
                    </div>

                    {/* Short Link */}
                    <div className="space-y-1">
                      <div className="flex items-center gap-1 text-[10.5px] font-semibold text-[#525866]">
                        <Link2 className="h-3 w-3 text-[#0052ff]" />
                        <span>活动短链（自动跳转当前生效版本）</span>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <input
                          readOnly
                          value={activeResultSite.shortUrl}
                          className="min-w-0 flex-1 rounded border border-[#e5e7eb] bg-[#f8fafc] px-2 py-1 font-mono text-[11px] text-[#0f1419]"
                        />
                        <button
                          type="button"
                          onClick={() => copyText('short', activeResultSite.shortUrl)}
                          className="inline-flex shrink-0 cursor-pointer items-center gap-1 rounded border border-[#e5e7eb] bg-white px-2 py-1 text-[11px] font-medium hover:border-[#0f1419]"
                        >
                          {copiedKey === 'short' ? <Check className="h-3 w-3 text-[#16a34a]" /> : <Copy className="h-3 w-3" />}
                          <span>{copiedKey === 'short' ? '已复制' : '复制'}</span>
                        </button>
                      </div>
                    </div>

                    {/* Full Site URL */}
                    <div className="space-y-1">
                      <div className="flex items-center gap-1 text-[10.5px] font-semibold text-[#525866]">
                        <Globe className="h-3 w-3 text-[#0052ff]" />
                        <span>独立站点直达地址</span>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <input
                          readOnly
                          value={activeResultSite.liveUrl}
                          className="min-w-0 flex-1 rounded border border-[#e5e7eb] bg-[#f8fafc] px-2 py-1 font-mono text-[11px] text-[#0f1419]"
                        />
                        <a
                          href={activeResultSite.liveUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex shrink-0 items-center gap-1 rounded bg-[#0f1419] px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-[#0052ff]"
                        >
                          <span>打开</span>
                          <ExternalLink className="h-3 w-3" />
                        </a>
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="rounded-xl border border-dashed border-[#d1d5db] bg-white p-6 text-center text-xs text-[#6b7280]">
                    <Globe className="mx-auto h-7 w-7 text-[#9ca3af]" />
                    <p className="mt-2.5 leading-relaxed">
                      点击上方「一键构建并发布上线」，系统将打包当前页面主题、图片素材、自定义沙箱组件与多协议动态 API 运行时，生成独立可访问站点与扫码二维码。
                    </p>
                  </div>
                )}
              </div>

              <div className="mt-3 border-t border-[#e5e7eb] pt-2.5 text-[10.5px] leading-relaxed text-[#6b7280]">
                提示：所有发布版本均保留独立快照与 <code className="font-mono">page.schema.json</code>，随时可在「站点历史与回滚」中原子回退。
              </div>
            </div>
          </div>
        ) : (
          /* Tab 2: Deployed Sites & Version Rollback */
          <div className="relative z-10 min-h-0 flex-1 overflow-y-auto bg-white/40 p-5">
            {sites.length === 0 ? (
              <div className="mx-auto mt-16 max-w-md rounded-xl border border-[#e5e7eb] bg-white p-8 text-center text-xs text-[#6b7280]">
                暂无已发布站点。先切回「上线体检与发布」完成首次一键发布吧！
              </div>
            ) : (
              <div className="space-y-4">
                {sites.map((site) => (
                  <div key={site.siteId} className="rounded-xl border border-[#e5e7eb] bg-white p-4 shadow-xs">
                    <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#e5e7eb] pb-3">
                      <div>
                        <div className="flex items-center gap-2">
                          <h3 className="text-sm font-bold text-[#0f1419]">{site.title}</h3>
                          <span className="rounded bg-[#dcfce7] px-2 py-0.5 font-mono text-[10.5px] font-bold text-[#15803d]">
                            生效 {site.activeVersionId}
                          </span>
                          <span className="rounded bg-[#f3f4f6] px-2 py-0.5 font-mono text-[10px] text-[#525866]">
                            {site.activeProvider}
                          </span>
                        </div>
                        <div className="mt-1 flex flex-wrap items-center gap-3 font-mono text-[11px] text-[#525866]">
                          <a
                            href={site.liveUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 text-[#0052ff] hover:underline"
                          >
                            <span>{site.liveUrl}</span>
                            <ExternalLink className="h-3 w-3" />
                          </a>
                          <span>短链：{site.shortUrl}</span>
                          <span>访问：{site.visits}</span>
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            setActiveResultSite(site);
                            setTargetSiteId(site.siteId);
                            setActiveTab('publish');
                          }}
                          className="cursor-pointer rounded-md border border-[#e5e7eb] bg-white px-2.5 py-1 text-xs font-medium text-[#0f1419] hover:border-[#0052ff]"
                        >
                          查看二维码 / 迭代
                        </button>
                        <button
                          type="button"
                          onClick={() => setPendingDeleteSite(site)}
                          className="cursor-pointer rounded-md border border-[#e5e7eb] p-1.5 text-[#6b7280] hover:border-[#fecaca] hover:bg-[#fef2f2] hover:text-[#dc2626]"
                          title="下线并删除站点"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>

                    {/* Version Timeline */}
                    <div className="mt-3 space-y-2">
                      {site.versions.map((ver) => {
                        const isLive = ver.versionId === site.activeVersionId;
                        return (
                          <div
                            key={ver.versionId}
                            className={`flex flex-wrap items-center justify-between gap-2 rounded-lg border px-3 py-2 text-xs ${
                              isLive ? 'border-[#86efac] bg-[#f0fdf4]/50' : 'border-[#e5e7eb] bg-[#fafbfc]'
                            }`}
                          >
                            <div className="min-w-0">
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="font-mono font-bold text-[#0f1419]">{ver.versionId}</span>
                                <span className="font-medium text-[#374151]">{ver.note}</span>
                                <span className="rounded bg-white px-1.5 py-0.5 text-[10px] text-[#525866] ring-1 ring-[#e5e7eb]">
                                  体检 {ver.preflightSummary.score} 分 · {ver.blockCount} 块 ·{' '}
                                  {(ver.totalBytes / 1024).toFixed(0)} KB
                                </span>
                                {ver.customBricksUsed.length > 0 && (
                                  <span className="rounded bg-[#edf3ff] px-1.5 py-0.5 font-mono text-[10px] text-[#003ecb]">
                                    含自定义：{ver.customBricksUsed.join(', ')}
                                  </span>
                                )}
                              </div>
                              <div className="mt-0.5 text-[10.5px] text-[#6b7280]">
                                {new Date(ver.createdAt).toLocaleString('zh-CN')} · {ver.pageTitle}
                              </div>
                            </div>

                            <div className="flex shrink-0 items-center gap-1.5">
                              <a
                                href={ver.versionUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 rounded border border-[#e5e7eb] bg-white px-2 py-1 text-[11px] font-medium text-[#374151] hover:border-[#0f1419]"
                              >
                                <ExternalLink className="h-3 w-3" />
                                <span>预览快照</span>
                              </a>
                              <button
                                type="button"
                                disabled={restoringKey === `${site.siteId}:${ver.versionId}`}
                                onClick={() => void handleRestoreVersionToStudio(site.siteId, ver.versionId)}
                                className="inline-flex cursor-pointer items-center gap-1 rounded border border-[#e5e7eb] bg-white px-2 py-1 text-[11px] font-medium text-[#0f1419] hover:border-[#0052ff]"
                              >
                                <Undo2 className="h-3 w-3" />
                                <span>恢复回画布</span>
                              </button>
                              {!isLive && (
                                <button
                                  type="button"
                                  disabled={rollingBackId === `${site.siteId}:${ver.versionId}`}
                                  onClick={() => void handleRollback(site.siteId, ver.versionId)}
                                  className="inline-flex cursor-pointer items-center gap-1 rounded bg-[#0f1419] px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-[#0052ff] disabled:opacity-50"
                                >
                                  <RotateCcw className="h-3 w-3" />
                                  <span>一键回滚上线</span>
                                </button>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      <ConfirmDialog
        open={Boolean(pendingDeleteSite)}
        title="下线并删除已发布站点？"
        description={
          pendingDeleteSite
            ? `确定要永久下线并删除站点「${pendingDeleteSite.title}」(${pendingDeleteSite.slug}) 及其 ${pendingDeleteSite.versions.length} 个历史快照吗？此操作不可撤销。`
            : ''
        }
        confirmLabel="确认下线并删除"
        busy={deletingSite}
        onConfirm={handleConfirmDeleteSite}
        onCancel={() => setPendingDeleteSite(null)}
      />
    </div>
  );
};
