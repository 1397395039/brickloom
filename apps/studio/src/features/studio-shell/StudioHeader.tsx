import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { createUsePuck } from '@puckeditor/core';
import {
  Check,
  ChevronDown,
  Code2,
  Database,
  Eye,
  FileDown,
  FolderOpen,
  Keyboard,
  Layers,
  MousePointerClick,
  PanelLeft,
  PanelRight,
  Pencil,
  Redo2,
  Rocket,
  Share,
  Undo2,
} from 'lucide-react';
import { useStudioContext } from '../canvas/StudioContext.js';

const usePuckHeader = createUsePuck();

/**
 * Apple macOS Sequoia-inspired Unified Studio Titlebar & Toolbar.
 * - Left: Navigator toggle + History controls
 * - Center: Interactive Document Identity & Save status + Edit/Play Segmented Switch
 * - Right: Calm borderless macOS tool triggers + Frosted Export popover + Sole Blue CTA + Inspector toggle
 */
export const StudioHeader: React.FC = () => {
  const {
    brandTheme,
    customBricks,
    pageDataSource,
    componentBoundCount,
    blockCount,
    lastSavedAt,
    saveError,
    projectCount,
    onCanvasPreviewModeChange,
    registerPuckDispatch,
    exportingZip,
    onOpenApiConfig,
    onOpenProjects,
    onOpenBrickWorkbench,
    onOpenPreview,
    onOpenPublish,
    onOpenShortcuts,
    onExportHtml,
    onExportZip,
    aiChatFocusSignal,
    blockSearchFocusSignal,
  } = useStudioContext();

  const dispatch = usePuckHeader((s) => s.dispatch);
  const history = usePuckHeader((s) => s.history);
  const leftSideBarVisible = usePuckHeader((s) => s.appState.ui.leftSideBarVisible);
  const rightSideBarVisible = usePuckHeader((s) => s.appState.ui.rightSideBarVisible);
  const previewMode = usePuckHeader((s) => s.appState.ui.previewMode);
  const rootTitle = usePuckHeader((s) => String((s.appState.data.root?.props as any)?.title ?? ''));

  useEffect(() => {
    onCanvasPreviewModeChange(previewMode === 'interactive' ? 'interactive' : 'edit');
  }, [previewMode, onCanvasPreviewModeChange]);

  useEffect(() => {
    registerPuckDispatch(dispatch as (action: any) => void);
    return () => registerPuckDispatch(null);
  }, [dispatch, registerPuckDispatch]);

  const [exportMenuOpen, setExportMenuOpen] = useState(false);
  const [exportMenuPos, setExportMenuPos] = useState<{ top: number; right: number }>({
    top: 56,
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

  const apiActive = pageDataSource.enabled || componentBoundCount > 0;

  const toggleLeftSidebar = () => {
    dispatch({
      type: 'setUi',
      ui: { leftSideBarVisible: !leftSideBarVisible },
    });
  };

  const toggleRightSidebar = () => {
    dispatch({
      type: 'setUi',
      ui: { rightSideBarVisible: !rightSideBarVisible },
    });
  };

  // Automatically reveal left navigator when triggered by ⌘K search or "AI 微调此块"
  useEffect(() => {
    if (aiChatFocusSignal === 0 && blockSearchFocusSignal === 0) return;
    dispatch({ type: 'setUi', ui: { leftSideBarVisible: true } });
  }, [aiChatFocusSignal, blockSearchFocusSignal, dispatch]);

  // Native macOS Studio keyboard shortcuts (⌘\, ⌘., ⌘/)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (!(e.metaKey || e.ctrlKey) || e.altKey) return;
      if (e.key === '\\') {
        e.preventDefault();
        dispatch({ type: 'setUi', ui: { leftSideBarVisible: !leftSideBarVisible } });
      } else if (e.key === '.') {
        e.preventDefault();
        dispatch({ type: 'setUi', ui: { rightSideBarVisible: !rightSideBarVisible } });
      } else if (e.key === '/') {
        e.preventDefault();
        onOpenShortcuts();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [dispatch, leftSideBarVisible, rightSideBarVisible, onOpenShortcuts]);

  const focusPageSettings = () => {
    dispatch({
      type: 'setUi',
      ui: { itemSelector: null, rightSideBarVisible: true },
    });
  };

  return (
    <header
      className="relative z-30 flex h-[52px] w-full select-none items-center justify-between gap-2 border-b border-black/[0.08] bg-white/85 px-2.5 backdrop-blur-xl"
      style={{ WebkitBackdropFilter: 'saturate(180%) blur(20px)' }}
    >
      {/* Left Cluster: Sidebar Toggle + History */}
      <div className="flex min-w-0 items-center gap-1.5">
        <button
          type="button"
          onClick={toggleLeftSidebar}
          aria-pressed={leftSideBarVisible}
          title="显示 / 隐藏左侧导航栏 (⌘\)"
          className={`inline-flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-lg transition active:scale-[0.95] ${
            leftSideBarVisible
              ? 'bg-black/[0.06] text-[#1d1d1f]'
              : 'text-[#6e6e73] hover:bg-black/[0.045] hover:text-[#1d1d1f]'
          }`}
        >
          <PanelLeft className="h-[17px] w-[17px]" strokeWidth={1.75} />
        </button>

        <div className="mx-0.5 h-4 w-px bg-black/[0.09]" />

        {/* Undo / Redo tactile group */}
        <div className="flex items-center rounded-lg bg-black/[0.035] p-0.5">
          <button
            type="button"
            disabled={!history.hasPast}
            onClick={() => history.back()}
            title="撤销 (⌘Z)"
            className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-[6px] text-[#1d1d1f] transition hover:bg-white hover:shadow-[0_1px_2px_rgba(0,0,0,0.08)] active:scale-[0.94] disabled:cursor-default disabled:opacity-30 disabled:hover:bg-transparent disabled:hover:shadow-none"
          >
            <Undo2 className="h-[14px] w-[14px]" strokeWidth={1.8} />
          </button>
          <button
            type="button"
            disabled={!history.hasFuture}
            onClick={() => history.forward()}
            title="重做 (⇧⌘Z)"
            className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-[6px] text-[#1d1d1f] transition hover:bg-white hover:shadow-[0_1px_2px_rgba(0,0,0,0.08)] active:scale-[0.94] disabled:cursor-default disabled:opacity-30 disabled:hover:bg-transparent disabled:hover:shadow-none"
          >
            <Redo2 className="h-[14px] w-[14px]" strokeWidth={1.8} />
          </button>
        </div>

        {/* Interactive Brand & Document Identity */}
        <button
          type="button"
          onClick={onOpenProjects}
          title="切换活动项目、套用行业模板或导入导出 Schema JSON"
          className="inline-flex h-7 shrink-0 cursor-pointer items-center gap-1 rounded-lg border border-black/[0.08] bg-white px-2 text-[11px] font-medium text-[#1d1d1f] shadow-[0_1px_2px_rgba(0,0,0,0.03)] transition hover:bg-black/[0.03] active:scale-[0.97]"
        >
          <FolderOpen className="h-3.5 w-3.5 text-[#6e6e73]" />
          <span className="hidden xl:inline">项目</span>
          <span className="rounded bg-black/[0.06] px-1 text-[10px] font-semibold tabular-nums text-[#3a3a3c]">
            {projectCount}
          </span>
        </button>

        <button
          type="button"
          onClick={focusPageSettings}
          title="点击查看与编辑页面全局设置及品牌主题"
          className="group ml-1 hidden min-w-0 cursor-pointer items-center gap-2 rounded-lg px-2 py-1 text-left transition hover:bg-black/[0.045] md:flex"
        >
          {brandTheme.logoUrl ? (
            <img
              src={brandTheme.logoUrl}
              alt={brandTheme.brandName}
              className="h-6 w-6 shrink-0 rounded-[6px] object-contain ring-1 ring-black/[0.08]"
            />
          ) : (
            <span
              className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-[6px] text-[11px] font-bold text-white shadow-[0_1px_2px_rgba(0,0,0,0.12)]"
              style={{ backgroundColor: brandTheme.primaryColor }}
            >
              {brandTheme.brandName.slice(0, 1)}
            </span>
          )}
          <div className="min-w-0 leading-tight">
            <div className="flex items-center gap-1.5">
              <span className="truncate text-[12.5px] font-semibold tracking-[-0.01em] text-[#1d1d1f]">
                {brandTheme.brandName || 'Brick Studio'}
              </span>
              <span className="hidden text-[11px] text-[#86868b] xl:inline">/</span>
              <span className="hidden max-w-[170px] truncate text-[12px] font-normal text-[#6e6e73] xl:inline">
                {rootTitle || '未命名活动页'}
              </span>
            </div>
            <div className="flex items-center gap-1.5 text-[10px] text-[#86868b] tabular-nums">
              <span
                className={`inline-flex items-center gap-1 ${saveError ? 'font-medium text-red-600' : ''}`}
                title={saveError || undefined}
              >
                <span
                  className={`inline-block h-1.5 w-1.5 rounded-full transition-colors ${
                    saveError ? 'bg-red-500' : justSaved ? 'bg-[#34c759]' : 'bg-[#34c759]/60'
                  }`}
                />
                <span>{saveError ? '本地保存失败（空间不足）' : justSaved ? '刚刚已保存' : '已自动保存'}</span>
              </span>
              <span className="opacity-40">·</span>
              <span>{blockCount} 个区块</span>
            </div>
          </div>
        </button>
      </div>

      {/* Center Cluster: Canvas Mode Segmented Control (Edit vs Live Interactive) */}
      <div className="hidden shrink-0 items-center lg:flex">
        <div
          className="inline-flex items-center rounded-[9px] bg-black/[0.055] p-[2px]"
          role="group"
          aria-label="画布交互模式"
        >
          <button
            type="button"
            onClick={() => dispatch({ type: 'setUi', ui: { previewMode: 'edit' } })}
            title="搭建编辑模式：可拖拽、选中与调整属性 (⌘I)"
            className={`inline-flex cursor-pointer items-center gap-1.5 rounded-[7px] px-2.5 py-1 text-[11.5px] font-medium transition ${
              previewMode === 'edit'
                ? 'bg-white font-semibold text-[#1d1d1f] shadow-[0_1px_3px_rgba(0,0,0,0.1),0_0_0_0.5px_rgba(0,0,0,0.04)]'
                : 'text-[#6e6e73] hover:text-[#1d1d1f]'
            }`}
          >
            <Pencil className="h-3 w-3" strokeWidth={1.9} />
            <span>编辑</span>
          </button>
          <button
            type="button"
            onClick={() => dispatch({ type: 'setUi', ui: { previewMode: 'interactive' } })}
            title="互动试玩模式：直接在画布中点击按钮、领券、展开问答 (⌘I)"
            className={`inline-flex cursor-pointer items-center gap-1.5 rounded-[7px] px-2.5 py-1 text-[11.5px] font-medium transition ${
              previewMode === 'interactive'
                ? 'bg-white font-semibold text-[#0071e3] shadow-[0_1px_3px_rgba(0,0,0,0.1),0_0_0_0.5px_rgba(0,0,0,0.04)]'
                : 'text-[#6e6e73] hover:text-[#1d1d1f]'
            }`}
          >
            <MousePointerClick className="h-3 w-3" strokeWidth={1.9} />
            <span>试玩</span>
          </button>
        </div>
      </div>

      {/* Right Cluster: Calm macOS Toolbar Actions + Export Menu + Primary Blue CTA + Inspector Toggle */}
      <div className="flex shrink-0 items-center gap-1">
        <button
          type="button"
          onClick={onOpenApiConfig}
          title="配置页面主 Google API 或查看组件级 API 关联"
          className={`inline-flex h-8 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-lg px-2.5 text-[12px] font-medium transition active:scale-[0.97] ${
            apiActive
              ? 'bg-[#34c759]/12 text-[#1b7f3a] hover:bg-[#34c759]/18'
              : 'text-[#1d1d1f] hover:bg-black/[0.05]'
          }`}
        >
          <Database
            className={`h-[14px] w-[14px] shrink-0 ${apiActive ? 'text-[#1b7f3a]' : 'text-[#6e6e73]'}`}
            strokeWidth={1.8}
          />
          <span className="hidden sm:inline">API 数据</span>
          {apiActive && (
            <span className="inline-flex items-center gap-1 rounded-full bg-[#34c759]/18 px-1.5 py-0.5 text-[10px] font-semibold tabular-nums text-[#1b7f3a]">
              <span className="h-1.5 w-1.5 rounded-full bg-[#34c759]" />
              {componentBoundCount > 0 ? componentBoundCount : '已连'}
            </span>
          )}
        </button>

        <button
          type="button"
          onClick={onOpenBrickWorkbench}
          title="打开组件工坊，零代码定制或上传 React/TSX 沙箱组件"
          className="inline-flex h-8 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-lg px-2.5 text-[12px] font-medium text-[#1d1d1f] transition hover:bg-black/[0.05] active:scale-[0.97]"
        >
          <Layers className="h-[14px] w-[14px] shrink-0 text-[#6e6e73]" strokeWidth={1.8} />
          <span className="hidden sm:inline">组件工坊</span>
          {customBricks.length > 0 && (
            <span className="rounded-full bg-[#0071e3]/10 px-1.5 py-0.5 text-[10px] font-semibold tabular-nums text-[#0071e3]">
              {customBricks.length}
            </span>
          )}
        </button>

        <button
          type="button"
          onClick={onOpenPreview}
          title="在新视口全屏预览页面（支持真机 H5 框）"
          className="inline-flex h-8 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-lg px-2.5 text-[12px] font-medium text-[#1d1d1f] transition hover:bg-black/[0.05] active:scale-[0.97]"
        >
          <Eye className="h-[14px] w-[14px] shrink-0 text-[#6e6e73]" strokeWidth={1.8} />
          <span className="hidden sm:inline">预览</span>
        </button>

        {/* Apple Frosted Popover Menu for Export & Secondary Actions (Portaled to escape Puck header stacking/overflow) */}
        <div className="relative">
          <button
            ref={exportButtonRef}
            type="button"
            onClick={() => setExportMenuOpen((v) => !v)}
            aria-expanded={exportMenuOpen}
            aria-haspopup="menu"
            title="导出 HTML、React 源码或查看快捷键"
            className={`inline-flex h-8 cursor-pointer items-center gap-1 whitespace-nowrap rounded-lg px-2.5 text-[12px] font-medium transition active:scale-[0.97] ${
              exportMenuOpen
                ? 'bg-black/[0.07] text-[#1d1d1f]'
                : 'text-[#1d1d1f] hover:bg-black/[0.05]'
            }`}
          >
            <Share className="h-[14px] w-[14px] shrink-0 text-[#6e6e73]" strokeWidth={1.8} />
            <span className="hidden sm:inline">{exportingZip ? '打包中…' : '导出'}</span>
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
                style={{
                  position: 'fixed',
                  top: exportMenuPos.top,
                  right: exportMenuPos.right,
                  zIndex: 150,
                  WebkitBackdropFilter: 'saturate(180%) blur(24px)',
                }}
                className="w-60 origin-top-right overflow-hidden rounded-2xl bg-white/95 p-1.5 shadow-[0_20px_48px_-10px_rgba(0,0,0,0.22),0_0_0_0.5px_rgba(0,0,0,0.08)] backdrop-blur-2xl"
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
                    <div className="text-[12.5px] font-semibold text-[#1d1d1f]">导出单文件 HTML</div>
                    <div className="text-[10.5px] text-[#86868b]">开箱即用，双击浏览器即可打开</div>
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
                      {exportingZip ? '正在打包源码…' : '导出 React + Vite 源码'}
                    </div>
                    <div className="text-[10.5px] text-[#86868b]">含组件源码与 Page Schema</div>
                  </div>
                </button>

                <div className="my-1.5 h-px bg-black/[0.06]" />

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
                    <span>键盘快捷键</span>
                  </span>
                  <kbd className="rounded bg-black/[0.05] px-1.5 py-0.5 text-[10px] font-medium text-[#6e6e73]">
                    ⌘/
                  </kbd>
                </button>

                <div className="mt-1 flex items-center gap-1.5 px-2.5 py-1 text-[10.5px] text-[#86868b]">
                  <Check className="h-3 w-3 text-[#34c759]" />
                  <span>所有修改已实时保存在本地</span>
                </div>
              </div>,
              document.body,
            )}
        </div>

        {/* Sole Filled Primary CTA — Apple System Blue */}
        <button
          type="button"
          onClick={onOpenPublish}
          title="执行上线前体检，一键发布生成独立站点、短链与手机扫码二维码"
          className="ml-1 inline-flex h-8 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-lg bg-[#0071e3] px-3.5 text-[12px] font-semibold text-white shadow-[0_1px_2px_rgba(0,113,227,0.32),inset_0_1px_0_rgba(255,255,255,0.22)] transition hover:bg-[#0077ed] active:scale-[0.97] active:bg-[#0062cc]"
        >
          <Rocket className="h-[13.5px] w-[13.5px] shrink-0" strokeWidth={2} />
          <span>发布上线</span>
        </button>

        <div className="mx-0.5 h-4 w-px bg-black/[0.09]" />

        {/* Right Inspector Toggle — anchored right above the Inspector panel */}
        <button
          type="button"
          onClick={toggleRightSidebar}
          aria-pressed={rightSideBarVisible}
          title="显示 / 隐藏右侧检查器 (⌘.)"
          className={`inline-flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-lg transition active:scale-[0.95] ${
            rightSideBarVisible
              ? 'bg-black/[0.06] text-[#1d1d1f]'
              : 'text-[#6e6e73] hover:bg-black/[0.045] hover:text-[#1d1d1f]'
          }`}
        >
          <PanelRight className="h-[17px] w-[17px]" strokeWidth={1.75} />
        </button>
      </div>
    </header>
  );
};
