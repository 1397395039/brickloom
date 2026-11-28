import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Boxes,
  Check,
  Code2,
  Download,
  Layers,
  Loader2,
  PackagePlus,
  Palette,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import type { CustomBrickSpec, ExternalPackageRecord } from '@brick/spec';

interface ExternalPackagesModalProps {
  open: boolean;
  onClose: () => void;
  onCustomBricksUpdated: (items: CustomBrickSpec[]) => void;
  onEjectToCodeWorkbench: (draft: { schemaSource: string; componentSource: string }) => void;
}

type RegistryPreset = 'default' | 'npmmirror' | 'custom';

export const ExternalPackagesModal: React.FC<ExternalPackagesModalProps> = ({
  open,
  onClose,
  onCustomBricksUpdated,
  onEjectToCodeWorkbench,
}) => {
  const [packages, setPackages] = useState<ExternalPackageRecord[]>([]);
  const [activePkgName, setActivePkgName] = useState<string>('');
  const [loadingList, setLoadingList] = useState(false);

  // Install form state
  const [pkgInput, setPkgInput] = useState('');
  const [verInput, setVerInput] = useState('');
  const [registryPreset, setRegistryPreset] = useState<RegistryPreset>('npmmirror');
  const [customRegistry, setCustomRegistry] = useState('');
  const [installing, setInstalling] = useState(false);

  // Component selection & theme mapping state for active package
  const [selectedExports, setSelectedExports] = useState<Set<string>>(new Set());
  const [themeMapDraft, setThemeMapDraft] = useState<Record<string, string>>({});
  const [compFilter, setCompFilter] = useState('');
  const [mounting, setMounting] = useState(false);
  const [ejectingName, setEjectingName] = useState('');
  const [deletingPkg, setDeletingPkg] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [toastMsg, setToastMsg] = useState('');

  const syncActiveSelection = useCallback((pkg: ExternalPackageRecord | undefined) => {
    if (!pkg) {
      setSelectedExports(new Set());
      setThemeMapDraft({});
      return;
    }
    setSelectedExports(new Set(pkg.mountedExportNames));
    setThemeMapDraft({ ...pkg.themeVarMapping });
  }, []);

  useEffect(() => {
    if (!open) return undefined;
    let active = true;
    const fetchInitial = async () => {
      try {
        const res = await fetch('/api/npm-pool/packages');
        const data = (await res.json().catch(() => null)) as { packages?: ExternalPackageRecord[] } | null;
        if (!active) return;
        const list = Array.isArray(data?.packages) ? data.packages : [];
        setPackages(list);
        setLoadingList(false);
        setErrorMsg('');
        if (list.length > 0) {
          const target = list.find((p) => p.packageName === activePkgName) ?? list[0]!;
          setActivePkgName(target.packageName);
          syncActiveSelection(target);
        } else {
          setActivePkgName('');
          syncActiveSelection(undefined);
        }
      } catch {
        if (active) {
          setLoadingList(false);
          setErrorMsg('无法连接本地服务获取外部依赖池列表');
        }
      }
    };
    void fetchInitial();
    return () => {
      active = false;
    };
  }, [open, activePkgName, syncActiveSelection]);

  const activePkg = useMemo(
    () => packages.find((p) => p.packageName === activePkgName),
    [packages, activePkgName],
  );

  const handleSelectPackage = (pkg: ExternalPackageRecord) => {
    setActivePkgName(pkg.packageName);
    setCompFilter('');
    setErrorMsg('');
    setToastMsg('');
    syncActiveSelection(pkg);
  };

  const handleInstall = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = pkgInput.trim();
    if (!cleanName) return;

    setInstalling(true);
    setErrorMsg('');
    setToastMsg('');

    const effectiveRegistry =
      registryPreset === 'npmmirror'
        ? 'https://registry.npmmirror.com'
        : registryPreset === 'custom'
          ? customRegistry.trim()
          : undefined;

    try {
      const res = await fetch('/api/npm-pool/install', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          packageName: cleanName,
          version: verInput.trim() || undefined,
          registry: effectiveRegistry || undefined,
        }),
      });
      const data = (await res.json().catch(() => null)) as {
        package?: ExternalPackageRecord;
        error?: string;
      } | null;

      if (!res.ok || !data?.package) {
        setErrorMsg(data?.error || '安装或解析组件库失败');
        return;
      }

      const installed = data.package;
      setPackages((prev) => {
        const exists = prev.some((p) => p.packageName === installed.packageName);
        return exists
          ? prev.map((p) => (p.packageName === installed.packageName ? installed : p))
          : [installed, ...prev];
      });
      setActivePkgName(installed.packageName);
      syncActiveSelection(installed);
      setPkgInput('');
      setVerInput('');
      setToastMsg(
        `已成功解析 ${installed.packageName}@${installed.version}（共扫描出 ${installed.discoveredComponents.length} 个可用组件，且已对源码工坊开放 import）`,
      );
    } catch (err: any) {
      setErrorMsg(err?.message || '网络异常，安装失败');
    } finally {
      setInstalling(false);
    }
  };

  const toggleExport = (exportName: string) => {
    setSelectedExports((prev) => {
      const next = new Set(prev);
      if (next.has(exportName)) next.delete(exportName);
      else next.add(exportName);
      return next;
    });
  };

  const handleSaveMount = async () => {
    if (!activePkg) return;
    setMounting(true);
    setErrorMsg('');
    setToastMsg('');
    try {
      const res = await fetch('/api/npm-pool/mount', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          packageName: activePkg.packageName,
          exportNames: Array.from(selectedExports),
          themeVarMapping: themeMapDraft,
        }),
      });
      const data = (await res.json().catch(() => null)) as {
        packageRecord?: ExternalPackageRecord;
        customBricks?: CustomBrickSpec[];
        error?: string;
      } | null;

      if (!res.ok || !data?.packageRecord) {
        setErrorMsg(data?.error || '编译并挂载组件失败');
        return;
      }

      setPackages((prev) =>
        prev.map((p) => (p.packageName === data.packageRecord!.packageName ? data.packageRecord! : p)),
      );
      if (Array.isArray(data.customBricks)) {
        onCustomBricksUpdated(data.customBricks);
      }
      setToastMsg(
        `已成功将 ${data.packageRecord.mountedExportNames.length} 个组件挂载至左侧组件栏，可直接拖拽与插槽嵌套！`,
      );
    } catch (err: any) {
      setErrorMsg(err?.message || '挂载请求失败');
    } finally {
      setMounting(false);
    }
  };

  const handleEject = async (exportName: string) => {
    if (!activePkg) return;
    setEjectingName(exportName);
    setErrorMsg('');
    try {
      const res = await fetch('/api/npm-pool/eject', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          packageName: activePkg.packageName,
          exportName,
        }),
      });
      const data = (await res.json().catch(() => null)) as {
        schemaSource?: string;
        componentSource?: string;
        error?: string;
      } | null;
      if (!res.ok || !data?.schemaSource || !data?.componentSource) {
        setErrorMsg(data?.error || '生成二开源码草稿失败');
        return;
      }
      onClose();
      onEjectToCodeWorkbench({
        schemaSource: data.schemaSource,
        componentSource: data.componentSource,
      });
    } catch (err: any) {
      setErrorMsg(err?.message || '生成源码失败');
    } finally {
      setEjectingName('');
    }
  };

  const handleUninstall = async (packageName: string) => {
    setDeletingPkg(packageName);
    setErrorMsg('');
    try {
      const res = await fetch(`/api/npm-pool/packages/${encodeURIComponent(packageName)}`, {
        method: 'DELETE',
      });
      const data = (await res.json().catch(() => null)) as {
        packages?: ExternalPackageRecord[];
        customBricks?: CustomBrickSpec[];
        error?: string;
      } | null;
      if (!res.ok) {
        setErrorMsg(data?.error || '卸载失败');
        return;
      }
      const nextList = Array.isArray(data?.packages) ? data!.packages : [];
      setPackages(nextList);
      if (Array.isArray(data?.customBricks)) {
        onCustomBricksUpdated(data!.customBricks);
      }
      const nextActive = nextList[0];
      setActivePkgName(nextActive?.packageName ?? '');
      syncActiveSelection(nextActive);
      setToastMsg(`已卸载 ${packageName} 并移除其挂载组件`);
    } finally {
      setDeletingPkg('');
    }
  };

  const filteredComponents = useMemo(() => {
    if (!activePkg) return [];
    const q = compFilter.trim().toLowerCase();
    if (!q) return activePkg.discoveredComponents;
    return activePkg.discoveredComponents.filter(
      (c) =>
        c.exportName.toLowerCase().includes(q) ||
        c.description.toLowerCase().includes(q),
    );
  }, [activePkg, compFilter]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-[105] flex items-center justify-center bg-black/35 p-3 backdrop-blur-md"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="外部组件库动态扩展中心"
    >
      <div
        className="flex h-[88vh] w-full max-w-[1160px] flex-col overflow-hidden rounded-2xl bg-white shadow-[0_28px_72px_-16px_rgba(0,0,0,0.28),0_0_0_0.5px_rgba(0,0,0,0.08)]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-black/[0.08] bg-[#f5f5f7]/80 px-5 py-3.5">
          <div className="flex items-center gap-3">
            <span className="inline-flex h-8 w-8 items-center justify-center rounded-xl bg-[#0d9488] text-white">
              <Boxes className="h-4 w-4" />
            </span>
            <div>
              <h2 className="text-sm font-semibold text-[#1d1d1f]">
                外部 React 组件库动态扩展中心（零内置 · 任意 npm 包接入）
              </h2>
              <p className="text-[11px] text-[#6e6e73]">
                输入任意开源或私有 React 组件包（如阿里 Antd / Antd Mobile、字节 Arco / Semi 等），自动扫描 .d.ts 生成属性面板与嵌套插槽并挂载至左侧组件栏
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-full bg-black/[0.06] text-[#6e6e73] hover:bg-black/[0.12] hover:text-[#1d1d1f]"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>

        {/* Main 2-column body */}
        <div className="grid min-h-0 flex-1 grid-cols-1 md:grid-cols-12">
          {/* Left: Install New Package + Installed Pool */}
          <div className="flex min-h-0 flex-col border-r border-black/[0.07] bg-[#f9f9fb] p-4 md:col-span-4">
            <form onSubmit={handleInstall} className="space-y-2.5 rounded-xl bg-white p-3.5 ring-1 ring-black/[0.07]">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-[#1d1d1f]">
                <PackagePlus className="h-3.5 w-3.5 text-[#0d9488]" />
                <span>安装并解析新组件包</span>
              </div>

              <input
                type="text"
                value={pkgInput}
                onChange={(e) => setPkgInput(e.target.value)}
                placeholder="包名，如 antd 或 @arco-design/web-react"
                className="w-full rounded-lg border border-black/[0.12] bg-[#f5f5f7]/60 px-2.5 py-1.5 font-mono text-xs text-[#1d1d1f] outline-none focus:border-[#0d9488] focus:bg-white"
              />

              <div className="grid grid-cols-2 gap-2">
                <input
                  type="text"
                  value={verInput}
                  onChange={(e) => setVerInput(e.target.value)}
                  placeholder="版本 (默认 latest)"
                  className="w-full rounded-lg border border-black/[0.12] bg-[#f5f5f7]/60 px-2.5 py-1.5 font-mono text-[11px] text-[#1d1d1f] outline-none focus:border-[#0d9488] focus:bg-white"
                />
                <select
                  value={registryPreset}
                  onChange={(e) => setRegistryPreset(e.target.value as RegistryPreset)}
                  className="w-full rounded-lg border border-black/[0.12] bg-[#f5f5f7]/60 px-2 py-1.5 text-[11px] text-[#1d1d1f] outline-none focus:border-[#0d9488] focus:bg-white"
                >
                  <option value="npmmirror">国内加速源 (npmmirror)</option>
                  <option value="default">本机默认源</option>
                  <option value="custom">企业私有源 URL</option>
                </select>
              </div>

              {registryPreset === 'custom' && (
                <input
                  type="url"
                  value={customRegistry}
                  onChange={(e) => setCustomRegistry(e.target.value)}
                  placeholder="https://npm.your-company.com"
                  className="w-full rounded-lg border border-black/[0.12] bg-[#f5f5f7]/60 px-2.5 py-1.5 font-mono text-[11px] text-[#1d1d1f] outline-none focus:border-[#0d9488] focus:bg-white"
                />
              )}

              <div className="flex flex-wrap gap-1 pt-0.5">
                {['antd', 'antd-mobile', '@arco-design/web-react', '@douyinfe/semi-ui-19'].map((quick) => (
                  <button
                    key={quick}
                    type="button"
                    onClick={() => setPkgInput(quick)}
                    className="cursor-pointer rounded-md bg-black/[0.045] px-1.5 py-0.5 font-mono text-[10px] text-[#6e6e73] hover:bg-[#0d9488]/10 hover:text-[#0d9488]"
                  >
                    {quick}
                  </button>
                ))}
              </div>

              <button
                type="submit"
                disabled={installing || !pkgInput.trim()}
                className="inline-flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-lg bg-[#0d9488] px-3 py-2 text-xs font-semibold text-white transition hover:bg-[#0f766e] disabled:cursor-not-allowed disabled:opacity-50"
              >
                {installing ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    <span>正在隔离安装并反射 .d.ts 类型…</span>
                  </>
                ) : (
                  <>
                    <Download className="h-3.5 w-3.5" />
                    <span>解析并加入依赖池</span>
                  </>
                )}
              </button>
            </form>

            {/* Installed Package List */}
            <div className="mt-4 flex items-center justify-between px-1 text-[11px] font-semibold text-[#6e6e73]">
              <span>已安装依赖池 ({packages.length})</span>
              {loadingList && <Loader2 className="h-3 w-3 animate-spin" />}
            </div>

            <div className="mt-2 min-h-0 flex-1 space-y-1.5 overflow-y-auto pr-0.5">
              {packages.length === 0 ? (
                <div className="rounded-xl border border-dashed border-black/[0.1] bg-white/60 p-4 text-center text-[11px] leading-relaxed text-[#86868b]">
                  尚未安装外部组件库。输入任意 React npm 包名即可动态解析并挂载至左侧组件栏。
                </div>
              ) : (
                packages.map((pkg) => {
                  const selected = pkg.packageName === activePkgName;
                  return (
                    <div
                      key={pkg.packageName}
                      onClick={() => handleSelectPackage(pkg)}
                      className={`group flex cursor-pointer items-center justify-between gap-2 rounded-xl px-3 py-2.5 transition ${
                        selected
                          ? 'bg-white shadow-sm ring-1.5 ring-[#0d9488]'
                          : 'bg-white/70 ring-1 ring-black/[0.06] hover:bg-white'
                      }`}
                    >
                      <div className="min-w-0 flex-1">
                        <div className="truncate font-mono text-xs font-semibold text-[#1d1d1f]">
                          {pkg.packageName}
                        </div>
                        <div className="mt-0.5 flex items-center gap-2 text-[10.5px] text-[#86868b]">
                          <span>v{pkg.version}</span>
                          <span>·</span>
                          <span>共 {pkg.discoveredComponents.length} 个组件</span>
                          {pkg.mountedExportNames.length > 0 && (
                            <span className="rounded-full bg-[#0d9488]/10 px-1.5 py-[1px] font-semibold text-[#0d9488]">
                              已上栏 {pkg.mountedExportNames.length}
                            </span>
                          )}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          void handleUninstall(pkg.packageName);
                        }}
                        disabled={deletingPkg === pkg.packageName}
                        title="卸载该包并移除挂载组件"
                        className="inline-flex h-6 w-6 shrink-0 cursor-pointer items-center justify-center rounded-lg text-[#86868b] opacity-0 transition hover:bg-red-50 hover:text-red-600 group-hover:opacity-100"
                      >
                        {deletingPkg === pkg.packageName ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Trash2 className="h-3.5 w-3.5" />
                        )}
                      </button>
                    </div>
                  );
                })
              )}
            </div>
          </div>

          {/* Right: Discovered Components Picker + Theme Mapping */}
          <div className="flex min-h-0 flex-col p-4 md:col-span-8">
            {errorMsg && (
              <div className="mb-3 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2 text-xs text-red-700">
                {errorMsg}
              </div>
            )}
            {toastMsg && (
              <div className="mb-3 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2 text-xs text-emerald-800">
                {toastMsg}
              </div>
            )}

            {!activePkg ? (
              <div className="flex flex-1 flex-col items-center justify-center text-center text-[#86868b]">
                <Layers className="mb-2 h-8 w-8 opacity-35" />
                <p className="text-xs font-medium text-[#1d1d1f]">在左侧输入任意 npm 组件库开始扩展</p>
                <p className="mt-1 max-w-md text-[11px] leading-relaxed">
                  安装后不仅能勾选组件直接挂到左侧组件栏拖拽嵌套，还可在「源码工坊」的 TSX 代码中直接 import 该包进行二次封装。
                </p>
              </div>
            ) : (
              <>
                {/* Toolbar */}
                <div className="flex flex-wrap items-center justify-between gap-2 pb-3">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-sm font-bold text-[#1d1d1f]">
                        {activePkg.packageName}
                      </span>
                      <span className="rounded-md bg-black/[0.05] px-1.5 py-0.5 font-mono text-[11px] text-[#6e6e73]">
                        v{activePkg.version}
                      </span>
                    </div>
                    <p className="mt-0.5 text-[11px] text-[#6e6e73]">
                      勾选需要在左侧「组件栏」直接拖拽使用的组件（按需挂载以保持侧边栏清爽）
                    </p>
                  </div>

                  <div className="flex items-center gap-2">
                    <div className="flex items-center gap-1.5 rounded-lg bg-black/[0.05] px-2.5 py-1">
                      <Search className="h-3.5 w-3.5 text-[#86868b]" />
                      <input
                        type="text"
                        value={compFilter}
                        onChange={(e) => setCompFilter(e.target.value)}
                        placeholder="筛选组件名…"
                        className="w-32 bg-transparent text-xs text-[#1d1d1f] outline-none"
                      />
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        setSelectedExports(
                          new Set(filteredComponents.slice(0, 12).map((c) => c.exportName)),
                        )
                      }
                      className="cursor-pointer rounded-lg bg-black/[0.05] px-2.5 py-1 text-[11px] font-medium text-[#1d1d1f] hover:bg-black/[0.09]"
                    >
                      选前 12 项
                    </button>
                    <button
                      type="button"
                      onClick={() => setSelectedExports(new Set())}
                      className="cursor-pointer rounded-lg bg-black/[0.05] px-2.5 py-1 text-[11px] font-medium text-[#6e6e73] hover:bg-black/[0.09]"
                    >
                      清空
                    </button>
                  </div>
                </div>

                {/* Component Grid */}
                <div className="min-h-0 flex-1 overflow-y-auto rounded-xl border border-black/[0.07] bg-[#f9f9fb] p-3">
                  {filteredComponents.length === 0 ? (
                    <div className="py-12 text-center text-xs text-[#86868b]">
                      未找到匹配的导出组件，仍可在「源码工坊」中直接 import `{activePkg.packageName}` 使用。
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
                      {filteredComponents.map((comp) => {
                        const checked = selectedExports.has(comp.exportName);
                        return (
                          <div
                            key={comp.exportName}
                            onClick={() => toggleExport(comp.exportName)}
                            className={`group flex cursor-pointer flex-col justify-between rounded-xl p-2.5 transition ${
                              checked
                                ? 'bg-white shadow-sm ring-1.5 ring-[#0d9488]'
                                : 'bg-white/80 ring-1 ring-black/[0.06] hover:bg-white'
                            }`}
                          >
                            <div className="flex items-start justify-between gap-2">
                              <div className="min-w-0">
                                <div className="flex items-center gap-1.5">
                                  <span
                                    className={`inline-flex h-4 w-4 shrink-0 items-center justify-center rounded ${
                                      checked
                                        ? 'bg-[#0d9488] text-white'
                                        : 'border border-black/20 bg-white'
                                    }`}
                                  >
                                    {checked && <Check className="h-3 w-3" strokeWidth={2.6} />}
                                  </span>
                                  <span className="truncate font-mono text-xs font-semibold text-[#1d1d1f]">
                                    {comp.exportName}
                                  </span>
                                </div>
                                <p className="mt-1 line-clamp-1 text-[10.5px] text-[#86868b]">
                                  {comp.description || `${comp.propCount} 项可配属性`}
                                </p>
                              </div>

                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  void handleEject(comp.exportName);
                                }}
                                disabled={ejectingName === comp.exportName}
                                title="生成包装 TSX 并在源码工坊中深度定制"
                                className="inline-flex shrink-0 cursor-pointer items-center gap-0.5 rounded-md bg-black/[0.045] px-1.5 py-0.5 text-[10px] font-medium text-[#6e6e73] opacity-0 transition hover:bg-[#0071e3]/10 hover:text-[#0071e3] group-hover:opacity-100"
                              >
                                <Code2 className="h-2.5 w-2.5" />
                                <span>二开</span>
                              </button>
                            </div>

                            <div className="mt-2 flex flex-wrap items-center gap-1">
                              <span className="rounded bg-black/[0.045] px-1.5 py-[1px] text-[9.5px] text-[#6e6e73]">
                                {comp.propCount} 属性
                              </span>
                              {comp.slotFields.length > 0 && (
                                <span className="rounded bg-[#0071e3]/10 px-1.5 py-[1px] text-[9.5px] font-medium text-[#0071e3]">
                                  支持插槽嵌套
                                </span>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* Optional Detected Theme Variable Bridge */}
                {activePkg.detectedThemeVars.length > 0 && (
                  <div className="mt-3 rounded-xl border border-black/[0.07] bg-white px-3.5 py-2.5">
                    <div className="flex items-center gap-1.5 text-[11px] font-semibold text-[#1d1d1f]">
                      <Palette className="h-3.5 w-3.5 text-[#0d9488]" />
                      <span>品牌色 CSS 变量自动桥接（已嗅探到 {activePkg.detectedThemeVars.length} 个主题变量）</span>
                    </div>
                    <div className="mt-1.5 flex flex-wrap gap-2">
                      {activePkg.detectedThemeVars.slice(0, 4).map((cssVar) => (
                        <div key={cssVar} className="flex items-center gap-1 rounded-lg bg-[#f5f5f7] px-2 py-1 text-[10.5px]">
                          <code className="text-[#1d1d1f]">{cssVar}</code>
                          <span className="text-[#86868b]">→</span>
                          <select
                            value={themeMapDraft[cssVar] || ''}
                            onChange={(e) =>
                              setThemeMapDraft((prev) => {
                                const next = { ...prev };
                                if (!e.target.value) delete next[cssVar];
                                else next[cssVar] = e.target.value;
                                return next;
                              })
                            }
                            className="bg-transparent font-mono text-[10.5px] font-semibold text-[#0d9488] outline-none"
                          >
                            <option value="">不覆盖</option>
                            <option value="var(--brick-primary)">var(--brick-primary)</option>
                            <option value="var(--brick-primary-hover)">var(--brick-primary-hover)</option>
                            <option value="var(--brick-radius)">var(--brick-radius)</option>
                            <option value="var(--brick-surface)">var(--brick-surface)</option>
                          </select>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Footer Action */}
                <div className="mt-3 flex items-center justify-between pt-1">
                  <span className="text-xs text-[#6e6e73]">
                    已勾选 <strong className="text-[#1d1d1f]">{selectedExports.size}</strong> 个组件准备挂载至左侧栏
                  </span>

                  <button
                    type="button"
                    onClick={() => void handleSaveMount()}
                    disabled={mounting}
                    className="inline-flex cursor-pointer items-center gap-2 rounded-xl bg-[#1d1d1f] px-4 py-2 text-xs font-semibold text-white shadow-sm transition hover:bg-black/85 disabled:opacity-50"
                  >
                    {mounting ? (
                      <>
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        <span>正在按需编译 ESM 并挂载…</span>
                      </>
                    ) : (
                      <>
                        <Check className="h-3.5 w-3.5" />
                        <span>应用并挂载至左侧组件栏 ({selectedExports.size})</span>
                      </>
                    )}
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
