import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { createUsePuck } from '@puckeditor/core';
import {
  Check,
  ChevronDown,
  Code2,
  Columns2,
  Database,
  Eye,
  FileDown,
  Files,
  FolderOpen,
  KeyRound,
  Keyboard,
  Languages,
  Layers,
  Link2,
  Monitor,
  MousePointerClick,
  Pencil,
  Redo2,
  Rocket,
  Search,
  Share,
  Smartphone,
  Store,
  Tablet,
  Undo2,
} from 'lucide-react';
import { useStudioI18n } from '../../i18n/index.js';
import { useCanvasStore, type CanvasViewportPreset } from '../canvas/canvasStore.js';
import { useSiteHistoryStore } from '../canvas/siteHistory.js';
import { useStudioContext } from '../canvas/StudioContext.js';

const usePuckHeader = createUsePuck();

const VIEWPORT_ITEMS: Array<{
  id: CanvasViewportPreset;
  labelKey: 'viewportH5' | 'viewportTablet' | 'viewportPc';
  title: string;
  icon: React.ReactNode;
}> = [
  { id: 'h5', labelKey: 'viewportH5', title: '手机 H5 画板 (375px)', icon: <Smartphone className="h-3.5 w-3.5" /> },
  { id: 'tablet', labelKey: 'viewportTablet', title: '平板画板 (768px)', icon: <Tablet className="h-3.5 w-3.5" /> },
  { id: 'pc', labelKey: 'viewportPc', title: '桌面 PC 画板 (1280px)', icon: <Monitor className="h-3.5 w-3.5" /> },
];

/**
 * Calm Floating Canvas Titlebar (48px):
 * - Left: Projects switcher + Undo/Redo + Interactive Brand Identity (opens Theme drawer)
 * - Center: Device Viewport switcher (H5 / Tablet / PC) + Dual-Artboard toggle + Edit/Interactive mode
 * - Right: Command Palette trigger (⌘K) + API Data + Workbench + Preview + Export + Primary Publish CTA
 */
export const StudioHeader: React.FC = () => {
  const {
    site,
    activePage,
    brandTheme,
    customBricks,
    pageDataSource,
    componentBoundCount,
    blockCount,
    lastSavedAt,
    saveError,
    onRetrySave,
    projectCount,
    onCanvasPreviewModeChange,
    registerPuckDispatch,
    exportingZip,
    onOpenApiConfig,
    onOpenProjects,
    onOpenBrickWorkbench,
    onOpenMarketplace,
    onOpenPreview,
    onOpenPublish,
    onOpenShortcuts,
    onOpenAdminAuth,
    onSiteUndo,
    onSiteRedo,
    onExportHtml,
    onExportZip,
  } = useStudioContext();
  const { locale, toggleLocale, t } = useStudioI18n();

  const dispatch = usePuckHeader((s) => s.dispatch);
  const history = usePuckHeader((s) => s.history);
  const previewMode = usePuckHeader((s) => s.appState.ui.previewMode);
  const rootTitle = usePuckHeader((s) => String((s.appState.data.root?.props as any)?.title ?? ''));

  const viewportPreset = useCanvasStore((s) => s.viewportPreset);
  const setViewportPreset = useCanvasStore((s) => s.setViewportPreset);
  const dualArtboard = useCanvasStore((s) => s.dualArtboard);
  const toggleDualArtboard = useCanvasStore((s) => s.toggleDualArtboard);
  const wireMode = useCanvasStore((s) => s.wireMode);
  const toggleWireMode = useCanvasStore((s) => s.toggleWireMode);
  const toggleRailPanel = useCanvasStore((s) => s.toggleRailPanel);
  const setCommandPaletteOpen = useCanvasStore((s) => s.setCommandPaletteOpen);
  const siteCanUndo = useSiteHistoryStore((s) => s.canUndo);
  const siteCanRedo = useSiteHistoryStore((s) => s.canRedo);
  const siteUndoLabel = useSiteHistoryStore((s) => s.undoLabel);
  const siteRedoLabel = useSiteHistoryStore((s) => s.redoLabel);

  useEffect(() => {
    onCanvasPreviewModeChange(previewMode === 'interactive' ? 'interactive' : 'edit');
  }, [previewMode, onCanvasPreviewModeChange]);

  useEffect(() => {
    registerPuckDispatch(dispatch as (action: any) => void);
    return () => registerPuckDispatch(null);
  }, [dispatch, registerPuckDispatch]);

  const [exportMenuOpen, setExportMenuOpen] = useState(false);
  const [exportMenuPos, setExportMenuPos] = useState<{ top: number; right: number }>({
    top: 52,
    right: 120,
  });
  const [settledSavedAt, setSettledSavedAt] = useState(0);
  const exportButtonRef = useRef<HTMLButtonElement | null>(null);
  const exportMenuRef = useRef<HTMLDivElement | null>(null);

  const justSaved = lastSavedAt > 0 && lastSavedAt !== settledSavedAt;

  useEffect(() => {
    if (!lastSavedAt) return undefined;
    const timer = window.setTimeout(() => setSettledSavedAt(lastSavedAt), 1600);
    return () => window.clearTimeout(timer);
  }, [lastSavedAt]);

  useLayoutEffect(() => {
    if (!exportMenuOpen || !exportButtonRef.current) return;
    const updatePosition = () => {
      const rect = exportButtonRef.current?.getBoundingClientRect();
      if (!rect) return;
      setExportMenuPos({
        top: Math.round(rect.bottom + 8),
        right: Math.max(12, Math.round(window.innerWidth - rect.right)),
      });
    };
    updatePosition();
    window.addEventListener('resize', updatePosition);
    return () => window.removeEventListener('resize', updatePosition);
  }, [exportMenuOpen]);

  useEffect(() => {
    if (!exportMenuOpen) return undefined;
    const handleOutside = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        exportMenuRef.current?.contains(target) ||
        exportButtonRef.current?.contains(target)
      ) {
        return;
      }
      setExportMenuOpen(false);
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setExportMenuOpen(false);
    };
    document.addEventListener('mousedown', handleOutside);
    window.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      window.removeEventListener('keydown', handleEsc);
    };
  }, [exportMenuOpen]);

  // Global shortcut for Shortcuts Dialog (⌘/)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && !e.altKey && e.key === '/') {
        e.preventDefault();
        onOpenShortcuts();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onOpenShortcuts]);

  const apiActive = pageDataSource.enabled || componentBoundCount > 0;

  return (
    <header
      className="liquid-glass-header fixed top-0 right-0 left-0 z-30 flex h-[48px] select-none items-center justify-between gap-2 px-3"
    >
      {/* Left Cluster: Projects + History + Brand Identity */}
      <div className="flex min-w-0 items-center gap-1.5">
        <button
          type="button"
          onClick={onOpenProjects}
          aria-label={t('projects')}
          title="切换活动项目、套用行业模板或导入导出 Schema JSON"
          className="liquid-glass-chip inline-flex h-7 shrink-0 cursor-pointer items-center gap-1 rounded-[9px] px-2 text-[11.5px] font-medium active:scale-[0.97]"
        >
          <FolderOpen className="h-3.5 w-3.5 text-[#6e6e73]" />
          <span className="hidden xl:inline">{t('projects')}</span>
          <span className="rounded bg-black/[0.06] px-1 text-[10px] font-semibold tabular-nums text-[#3a3a3c]">
            {projectCount}
          </span>
        </button>

        <button
          type="button"
          onClick={() => toggleRailPanel('pages')}
          aria-label="管理多页面与路由"
          title="管理多页面与页面路由跳转"
          className="liquid-glass-chip inline-flex h-7 shrink-0 cursor-pointer items-center gap-1 rounded-[9px] px-2 text-[11.5px] font-medium hover:border-[#0071e3]/35 active:scale-[0.97]"
        >
          <Files className="h-3.5 w-3.5 text-[#0071e3]" />
          <span className="max-w-[96px] truncate">{activePage.title}</span>
          <span className="rounded bg-[#0071e3]/10 px-1 text-[10px] font-semibold tabular-nums text-[#0071e3]">
            {site.pages.length}
            {t('pagesUnit')}
          </span>
        </button>

        {/* Unified Site-Level Undo / Redo */}
        <div className="flex items-center rounded-[9px] bg-black/[0.045] p-0.5 ring-1 ring-black/[0.04]">
          <button
            type="button"
            disabled={!siteCanUndo && !history.hasPast}
            onClick={() => {
              if (!onSiteUndo()) history.back();
            }}
            aria-label={t('undo')}
            title={siteCanUndo ? `${t('undo')}：${siteUndoLabel || ''} (⌘Z)` : `${t('undo')} (⌘Z)`}
            className="inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded-[6px] text-[#1d1d1f] transition hover:bg-white hover:shadow-xs active:scale-[0.94] disabled:cursor-default disabled:opacity-30 disabled:hover:bg-transparent disabled:hover:shadow-none"
          >
            <Undo2 className="h-3.5 w-3.5" strokeWidth={1.85} />
          </button>
          <button
            type="button"
            disabled={!siteCanRedo && !history.hasFuture}
            onClick={() => {
              if (!onSiteRedo()) history.forward();
            }}
            aria-label={t('redo')}
            title={siteCanRedo ? `${t('redo')}：${siteRedoLabel || ''} (⇧⌘Z)` : `${t('redo')} (⇧⌘Z)`}
            className="inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded-[6px] text-[#1d1d1f] transition hover:bg-white hover:shadow-xs active:scale-[0.94] disabled:cursor-default disabled:opacity-30 disabled:hover:bg-transparent disabled:hover:shadow-none"
          >
            <Redo2 className="h-3.5 w-3.5" strokeWidth={1.85} />
          </button>
        </div>

        {/* Brand & Save Status (opens Theme drawer) */}
        <button
          type="button"
          onClick={() => toggleRailPanel('theme')}
          aria-label="打开品牌外观与页面全局设置"
          title="点击打开品牌外观与页面全局设置"
          className="group hidden min-w-0 cursor-pointer items-center gap-2 rounded-lg px-2 py-1 text-left transition hover:bg-black/[0.045] md:flex"
        >
          {brandTheme.logoUrl ? (
            <img
              src={brandTheme.logoUrl}
              alt={brandTheme.brandName}
              className="h-5 w-5 shrink-0 rounded-[5px] object-contain ring-1 ring-black/[0.08]"
            />
          ) : (
            <span
              className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-[5px] text-[10.5px] font-bold text-white shadow-xs"
              style={{ backgroundColor: brandTheme.primaryColor }}
            >
              {brandTheme.brandName.slice(0, 1)}
            </span>
          )}
          <div className="min-w-0 leading-tight">
            <div className="flex items-center gap-1.5">
              <span className="truncate text-[12px] font-semibold tracking-[-0.01em] text-[#1d1d1f]">
                {brandTheme.brandName || 'Brick Studio'}
              </span>
              <span className="hidden text-[11px] text-[#86868b] 2xl:inline">/</span>
              <span className="hidden max-w-[140px] truncate text-[11.5px] font-normal text-[#6e6e73] 2xl:inline">
                {rootTitle || '未命名活动页'}
              </span>
            </div>
            <div
              className="flex items-center gap-1 text-[9.5px] tabular-nums text-[#86868b]"
              aria-live="polite"
            >
              <span
                className={`inline-flex items-center gap-1 ${saveError ? 'font-semibold text-[#d70015]' : ''}`}
                title={saveError || undefined}
              >
                <span
                  className={`inline-block h-1.5 w-1.5 rounded-full ${
                    saveError ? 'bg-[#ff3b30]' : justSaved ? 'bg-[#34c759]' : 'bg-[#34c759]/65'
                  }`}
                />
                <span>
                  {saveError ? t('saveError') : justSaved ? t('savedJustNow') : t('savedAuto')}
                </span>
              </span>
              <span className="opacity-40">·</span>
              <span>
                {blockCount} {t('blocksUnit')}
              </span>
            </div>
          </div>
        </button>

        {saveError && (
          <button
            type="button"
            onClick={onRetrySave}
            title={saveError}
            aria-label={t('retrySave')}
            className="inline-flex h-6 shrink-0 cursor-pointer items-center gap-1 rounded-full bg-[#ff3b30]/12 px-2 text-[10.5px] font-semibold text-[#d70015] ring-1 ring-[#ff3b30]/25 transition hover:bg-[#ff3b30]/18"
          >
            <span>{t('retrySave')}</span>
          </button>
        )}
      </div>

      {/* Center Cluster: Viewport Switcher + Dual-Artboard Toggle + Edit/Play Mode */}
      <div className="flex shrink-0 items-center gap-1.5">
        <div
          className="inline-flex items-center rounded-[9px] bg-black/[0.05] p-[2px]"
          role="group"
          aria-label="画板设备视口"
        >
          {VIEWPORT_ITEMS.map((vp) => {
            const active = viewportPreset === vp.id;
            return (
              <button
                key={vp.id}
                type="button"
                onClick={() => setViewportPreset(vp.id)}
                title={vp.title}
                className={`inline-flex cursor-pointer items-center gap-1 rounded-[7px] px-2 py-1 text-[11.5px] transition ${
                  active
                    ? 'bg-white font-semibold text-[#1d1d1f] shadow-[0_1px_2px_rgba(0,0,0,0.09)]'
                    : 'font-medium text-[#6e6e73] hover:text-[#1d1d1f]'
                }`}
              >
                <span className={active ? 'text-[#0071e3]' : ''}>{vp.icon}</span>
                <span className="hidden sm:inline">{t(vp.labelKey)}</span>
              </button>
            );
          })}
        </div>

        <button
          type="button"
          onClick={toggleDualArtboard}
          aria-pressed={dualArtboard}
          title="在无限画布上同时展示 PC 与 H5 双端实时画板"
          className={`hidden h-7 cursor-pointer items-center gap-1 rounded-[8px] px-2.5 text-[11.5px] font-semibold transition md:inline-flex ${
            dualArtboard
              ? 'bg-[#0071e3]/12 text-[#0071e3] ring-1 ring-[#0071e3]/25'
              : 'bg-black/[0.04] text-[#6e6e73] hover:bg-black/[0.07] hover:text-[#1d1d1f]'
          }`}
        >
          <Columns2 className="h-3.5 w-3.5" />
          <span className="hidden lg:inline">{t('dualArtboard')}</span>
        </button>

        <div className="mx-0.5 hidden h-4 w-px bg-black/[0.09] lg:block" />

        <div
          className="hidden items-center rounded-[9px] bg-black/[0.05] p-[2px] lg:inline-flex"
          role="group"
          aria-label="画布交互模式"
        >
          <button
            type="button"
            onClick={() => dispatch({ type: 'setUi', ui: { previewMode: 'edit' } })}
            title="搭建编辑模式：点击区块弹出详细参数，支持拖拽排序 (⌘I)"
            className={`inline-flex cursor-pointer items-center gap-1 rounded-[7px] px-2 py-1 text-[11.5px] transition ${
              previewMode === 'edit'
                ? 'bg-white font-semibold text-[#1d1d1f] shadow-[0_1px_2px_rgba(0,0,0,0.09)]'
                : 'font-medium text-[#6e6e73] hover:text-[#1d1d1f]'
            }`}
          >
            <Pencil className="h-3 w-3" strokeWidth={1.9} />
            <span>{t('modeEdit')}</span>
          </button>
          <button
            type="button"
            onClick={() => dispatch({ type: 'setUi', ui: { previewMode: 'interactive' } })}
            title="互动试玩模式：在画布中直接点击按钮、领券与展开交互 (⌘I)"
            className={`inline-flex cursor-pointer items-center gap-1 rounded-[7px] px-2 py-1 text-[11.5px] transition ${
              previewMode === 'interactive'
                ? 'bg-white font-semibold text-[#0071e3] shadow-[0_1px_2px_rgba(0,0,0,0.09)]'
                : 'font-medium text-[#6e6e73] hover:text-[#1d1d1f]'
            }`}
          >
            <MousePointerClick className="h-3 w-3" strokeWidth={1.9} />
            <span>{t('modePlay')}</span>
          </button>
        </div>

        <button
          type="button"
          onClick={toggleWireMode}
          aria-pressed={wireMode}
          title={
            wireMode
              ? '原型连线模式已开启：从任意按钮蓝色 + 拖出连线到模块或整页（Esc 退出）'
              : '开启原型连线模式：像 Figma 一样拖线绑定按钮到任意模块或整页 (W)'
          }
          className={`hidden h-7 cursor-pointer items-center gap-1 rounded-[8px] px-2.5 text-[11.5px] font-semibold transition lg:inline-flex ${
            wireMode
              ? 'bg-[#0071e3] text-white shadow-[0_2px_8px_rgba(0,113,227,0.34)]'
              : 'bg-black/[0.04] text-[#6e6e73] hover:bg-black/[0.07] hover:text-[#1d1d1f]'
          }`}
        >
          <Link2 className="h-3.5 w-3.5" />
          <span>{t('wireMode')}</span>
        </button>
      </div>

      {/* Right Cluster: Command Search + API + Workbench + Preview + Export + Publish */}
      <div className="flex shrink-0 items-center gap-1">
        <button
          type="button"
          onClick={() => setCommandPaletteOpen(true)}
          title="打开全局命令面板：搜积木、跳区块、切视图 (⌘K)"
          className="hidden h-7 cursor-pointer items-center gap-1.5 rounded-lg bg-black/[0.045] px-2 text-[11.5px] text-[#6e6e73] transition hover:bg-black/[0.08] hover:text-[#1d1d1f] xl:inline-flex"
        >
          <Search className="h-3 w-3" />
          <span>{t('search')}</span>
          <kbd className="rounded bg-white/85 px-1 py-[0.5px] font-sans text-[9.5px] font-medium text-[#86868b]">
            ⌘K
          </kbd>
        </button>

        <button
          type="button"
          onClick={onOpenApiConfig}
          title="配置页面动态 API 数据源与协议适配"
          className={`inline-flex h-7 cursor-pointer items-center gap-1 whitespace-nowrap rounded-lg px-2 text-[11.5px] font-medium transition active:scale-[0.97] ${
            apiActive
              ? 'bg-[#34c759]/12 text-[#1b7f3a] hover:bg-[#34c759]/18'
              : 'text-[#1d1d1f] hover:bg-black/[0.05]'
          }`}
        >
          <Database
            className={`h-3.5 w-3.5 shrink-0 ${apiActive ? 'text-[#1b7f3a]' : 'text-[#6e6e73]'}`}
            strokeWidth={1.85}
          />
          <span className="hidden lg:inline">{t('api')}</span>
          {apiActive && (
            <span className="rounded-full bg-[#34c759]/18 px-1.5 text-[9.5px] font-semibold tabular-nums text-[#1b7f3a]">
              {componentBoundCount > 0 ? componentBoundCount : 'ON'}
            </span>
          )}
        </button>

        <button
          type="button"
          onClick={onOpenBrickWorkbench}
          title="打开组件工坊，定制零代码或 React/TSX 沙箱积木"
          className="hidden h-7 cursor-pointer items-center gap-1 whitespace-nowrap rounded-lg px-2 text-[11.5px] font-medium text-[#1d1d1f] transition hover:bg-black/[0.05] active:scale-[0.97] md:inline-flex"
        >
          <Layers className="h-3.5 w-3.5 shrink-0 text-[#6e6e73]" strokeWidth={1.85} />
          <span className="hidden xl:inline">{t('workbench')}</span>
          {customBricks.length > 0 && (
            <span className="rounded-full bg-[#0071e3]/10 px-1.5 text-[9.5px] font-semibold tabular-nums text-[#0071e3]">
              {customBricks.length}
            </span>
          )}
        </button>

        <button
          type="button"
          onClick={onOpenMarketplace}
          title={t('marketplaceTitle')}
          className="hidden h-7 cursor-pointer items-center gap-1 whitespace-nowrap rounded-lg px-2 text-[11.5px] font-medium text-[#1d1d1f] transition hover:bg-black/[0.05] active:scale-[0.97] md:inline-flex"
        >
          <Store className="h-3.5 w-3.5 shrink-0 text-[#6e6e73]" strokeWidth={1.85} />
          <span className="hidden 2xl:inline">{t('marketplace')}</span>
        </button>

        <button
          type="button"
          onClick={toggleLocale}
          title={t('langSwitchTooltip')}
          aria-label={t('langSwitchTooltip')}
          className="hidden h-7 cursor-pointer items-center gap-1 whitespace-nowrap rounded-lg px-1.5 text-[11px] font-semibold text-[#515154] transition hover:bg-black/[0.05] hover:text-[#1d1d1f] sm:inline-flex"
        >
          <Languages className="h-3.5 w-3.5 shrink-0 text-[#6e6e73]" strokeWidth={1.85} />
          <span>{locale === 'zh-CN' ? 'EN' : '中'}</span>
        </button>

        <button
          type="button"
          onClick={onOpenPreview}
          title="全屏预览（支持 H5 真机框）"
          className="inline-flex h-7 cursor-pointer items-center gap-1 whitespace-nowrap rounded-lg px-2 text-[11.5px] font-medium text-[#1d1d1f] transition hover:bg-black/[0.05] active:scale-[0.97]"
        >
          <Eye className="h-3.5 w-3.5 shrink-0 text-[#6e6e73]" strokeWidth={1.85} />
          <span className="hidden sm:inline">{t('preview')}</span>
        </button>

        {/* Export Popover */}
        <div className="relative">
          <button
            ref={exportButtonRef}
            type="button"
            onClick={() => setExportMenuOpen((v) => !v)}
            aria-expanded={exportMenuOpen}
            aria-haspopup="menu"
            title="导出 HTML、React 源码或查看快捷键"
            className={`inline-flex h-7 cursor-pointer items-center gap-1 whitespace-nowrap rounded-lg px-2 text-[11.5px] font-medium transition active:scale-[0.97] ${
              exportMenuOpen
                ? 'bg-black/[0.07] text-[#1d1d1f]'
                : 'text-[#1d1d1f] hover:bg-black/[0.05]'
            }`}
          >
            <Share className="h-3.5 w-3.5 shrink-0 text-[#6e6e73]" strokeWidth={1.85} />
            <span className="hidden sm:inline">{exportingZip ? t('exporting') : t('export')}</span>
            <ChevronDown
              className={`h-3 w-3 text-[#86868b] transition-transform duration-150 ${
                exportMenuOpen ? 'rotate-180' : ''
              }`}
            />
          </button>

          {exportMenuOpen &&
            typeof document !== 'undefined' &&
            createPortal(
              <div
                ref={exportMenuRef}
                role="menu"
                aria-label="导出与快捷键菜单"
                style={{
                  position: 'fixed',
                  top: exportMenuPos.top,
                  right: exportMenuPos.right,
                  zIndex: 150,
                }}
                className="liquid-glass-light-popover w-60 origin-top-right overflow-hidden rounded-2xl p-1.5"
              >
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setExportMenuOpen(false);
                    onExportHtml();
                  }}
                  className="flex w-full cursor-pointer items-start gap-2.5 rounded-xl px-2.5 py-2 text-left transition hover:bg-[#0071e3]/10"
                >
                  <span className="mt-0.5 inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[#0071e3]/10 text-[#0071e3]">
                    <FileDown className="h-3.5 w-3.5" />
                  </span>
                  <div className="min-w-0">
                    <div className="text-[12.5px] font-semibold text-[#1d1d1f]">
                      {t('exportHtmlTitle')}
                    </div>
                    <div className="text-[10.5px] text-[#86868b]">{t('exportHtmlDesc')}</div>
                  </div>
                </button>

                <button
                  type="button"
                  role="menuitem"
                  disabled={exportingZip}
                  onClick={() => {
                    setExportMenuOpen(false);
                    onExportZip();
                  }}
                  className="mt-0.5 flex w-full cursor-pointer items-start gap-2.5 rounded-xl px-2.5 py-2 text-left transition hover:bg-[#0071e3]/10 disabled:opacity-50"
                >
                  <span className="mt-0.5 inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[#5856d6]/10 text-[#5856d6]">
                    <Code2 className="h-3.5 w-3.5" />
                  </span>
                  <div className="min-w-0">
                    <div className="text-[12.5px] font-semibold text-[#1d1d1f]">
                      {exportingZip ? t('exportZipBusy') : t('exportZipTitle')}
                    </div>
                    <div className="text-[10.5px] text-[#86868b]">{t('exportZipDesc')}</div>
                  </div>
                </button>

                <div className="my-1.5 h-px bg-black/[0.06]" />

                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setExportMenuOpen(false);
                    onOpenAdminAuth();
                  }}
                  className="mt-0.5 flex w-full cursor-pointer items-center justify-between gap-2 rounded-xl px-2.5 py-2 text-left text-[12px] font-medium text-[#1d1d1f] transition hover:bg-black/[0.045]"
                >
                  <span className="inline-flex items-center gap-2">
                    <KeyRound className="h-3.5 w-3.5 text-[#6e6e73]" />
                    <span>{t('adminAuth')}</span>
                  </span>
                  <span className="rounded bg-black/[0.05] px-1.5 py-0.5 text-[10px] font-medium text-[#6e6e73]">
                    Auth
                  </span>
                </button>

                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setExportMenuOpen(false);
                    onOpenShortcuts();
                  }}
                  className="flex w-full cursor-pointer items-center justify-between gap-2 rounded-xl px-2.5 py-2 text-left text-[12px] font-medium text-[#1d1d1f] transition hover:bg-black/[0.045]"
                >
                  <span className="inline-flex items-center gap-2">
                    <Keyboard className="h-3.5 w-3.5 text-[#6e6e73]" />
                    <span>{t('shortcuts')}</span>
                  </span>
                  <kbd className="rounded bg-black/[0.05] px-1.5 py-0.5 text-[10px] font-medium text-[#6e6e73]">
                    ⌘/
                  </kbd>
                </button>

                <div className="mt-1 flex items-center gap-1.5 px-2.5 py-1 text-[10.5px] text-[#86868b]">
                  <Check className="h-3 w-3 text-[#34c759]" />
                  <span>{t('autoSavedHint')}</span>
                </div>
              </div>,
              document.body,
            )}
        </div>

        {/* Sole Filled Primary CTA */}
        <button
          type="button"
          onClick={onOpenPublish}
          title="执行上线前体检，一键发布生成独立站点、短链与手机扫码二维码"
          className="ml-0.5 inline-flex h-7 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-lg bg-[#0071e3] px-3 text-[11.5px] font-semibold text-white shadow-[0_1px_2px_rgba(0,113,227,0.32),inset_0_1px_0_rgba(255,255,255,0.22)] transition hover:bg-[#0077ed] active:scale-[0.97] active:bg-[#0062cc]"
        >
          <Rocket className="h-3 w-3 shrink-0" strokeWidth={2.1} />
          <span>{t('publish')}</span>
        </button>
      </div>
    </header>
  );
};
