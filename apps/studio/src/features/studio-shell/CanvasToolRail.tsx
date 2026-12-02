import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createUsePuck, Drawer, Puck } from '@puckeditor/core';
import { AnimatePresence, motion } from 'motion/react';
import {
  Check,
  Copy,
  Database,
  Files,
  GitBranch,
  Home,
  ImagePlus,
  Images,
  Layers,
  LayoutGrid,
  LayoutList,
  Link2,
  ListTree,
  PackagePlus,
  Palette,
  Pencil,
  Plus,
  Search,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { BRICK_CATALOG_MAP } from '@brick/bricks/catalog';
import {
  extractSiteRouteEdges,
  generateSafeThemeFromSeed,
  isExternalCustomBrick,
  pageDocumentToPuckData,
  puckDataToPageDocument,
  THEME_PRESETS,
  type BrandThemeTokens,
  type MerchantLink,
  type PuckCompatibleData,
  type ThemePresetId,
  type UploadedAsset,
} from '@brick/spec';
import { extractBrandSeedColor, readFileAsOptimizedDataUrl } from '../brand/colorExtractor.js';
import { useCanvasStore, type CanvasRailPanel } from '../canvas/canvasStore.js';
import { useStudioContext } from '../canvas/StudioContext.js';
import type { SubPagePresetId } from '../projects/projectStore.js';
import { StudioDrawerItem } from './StudioDrawerItem.js';
import { BRICK_VISUAL_META } from './studioDictionary.js';

const usePuckRail = createUsePuck();

const APPLE_ACCENT_SWATCHES = ['#0071E3', '#1D1D1F', '#1B7F3A', '#D70015', '#5856D6', '#C96A00'];
const PANEL_EASE = [0.22, 1, 0.36, 1] as const;

type QuickFilterId = 'all' | 'external' | 'custom' | 'promo' | 'commerce' | 'conversion';

const FILTER_CHIPS: Array<{ id: QuickFilterId; label: string }> = [
  { id: 'all', label: '全部' },
  { id: 'external', label: '组件库' },
  { id: 'custom', label: '定制' },
  { id: 'promo', label: '营销' },
  { id: 'commerce', label: '商品' },
  { id: 'conversion', label: '转化' },
];

const PANEL_TITLES: Record<Exclude<CanvasRailPanel, null>, { title: string; subtitle: string }> = {
  pages: { title: '多页面管理', subtitle: '管理站点页面、路由路径与跨页连线' },
  blocks: { title: '积木库', subtitle: '拖拽到画板或点击 + 快速插入' },
  outline: { title: '页面图层', subtitle: '点击定位区块，拖拽调整顺序' },
  theme: { title: '品牌与主题', subtitle: 'OKLCH 安全换肤与页面元数据' },
  assets: { title: '素材与外链', subtitle: '商品配图、外链图与转化链接' },
};

const SUBPAGE_PRESETS: Array<{ id: SubPagePresetId; label: string; desc: string }> = [
  { id: 'blank', label: '空白子页', desc: '仅含导航栏' },
  { id: 'detail', label: '商品详情', desc: '首屏+卖点+问答' },
  { id: 'pricing', label: '套餐定价', desc: '方案+口碑+问答' },
  { id: 'lead', label: '预约留资', desc: '表单+问答' },
];

/**
 * Floating Left 48px Tool Rail + Contextual Floating Drawer:
 * Replaces the permanently docked 274px sidebar so the infinite canvas owns the full screen.
 */
export const CanvasToolRail: React.FC = () => {
  const {
    site,
    activePageId,
    onSelectPage,
    onCreatePage,
    onDuplicatePage,
    onUpdatePageMeta,
    onSetHomePage,
    onDeletePage,
    onSelectBlockById,
    brandTheme,
    onBrandThemeChange,
    uploadedAssets,
    onUploadedAssetsChange,
    merchantLinks,
    onMerchantLinksChange,
    customBricks,
    pageDataSource,
    blockCount,
    componentBoundCount,
    onOpenApiConfig,
    onOpenBrickWorkbench,
    onOpenExternalPackages,
  } = useStudioContext();

  const activeRailPanel = useCanvasStore((s) => s.activeRailPanel);
  const toggleRailPanel = useCanvasStore((s) => s.toggleRailPanel);
  const setActiveRailPanel = useCanvasStore((s) => s.setActiveRailPanel);
  const showRouteEdges = useCanvasStore((s) => s.showRouteEdges);
  const toggleRouteEdges = useCanvasStore((s) => s.toggleRouteEdges);
  const wireMode = useCanvasStore((s) => s.wireMode);
  const toggleWireMode = useCanvasStore((s) => s.toggleWireMode);
  const setCommandPaletteOpen = useCanvasStore((s) => s.setCommandPaletteOpen);
  const requestFocusBlock = useCanvasStore((s) => s.requestFocusBlock);

  const config = usePuckRail((s) => s.config);
  const dispatch = usePuckRail((s) => s.dispatch);
  const appState = usePuckRail((s) => s.appState);
  const selectedItem = usePuckRail((s) => s.selectedItem);

  const [searchQuery, setSearchQuery] = useState('');
  const [activeFilter, setActiveFilter] = useState<QuickFilterId>('all');
  const [linkLabel, setLinkLabel] = useState('');
  const [linkUrl, setLinkUrl] = useState('');
  const [editingPageId, setEditingPageId] = useState<string | null>(null);
  const [editingPageTitle, setEditingPageTitle] = useState('');
  const [editingPageSlug, setEditingPageSlug] = useState('');

  const routeEdges = useMemo(() => extractSiteRouteEdges(site), [site]);
  const brokenEdges = useMemo(
    () => routeEdges.filter((e) => e.broken || e.brokenBlock),
    [routeEdges],
  );
  const brokenRouteCount = brokenEdges.length;

  const logoInputRef = useRef<HTMLInputElement | null>(null);
  const assetInputRef = useRef<HTMLInputElement | null>(null);
  const lastOutlineFocusedIdRef = useRef<string | null>(null);

  // When Outline drawer is open and user clicks a layer, fly the infinite canvas camera smoothly to that block
  useEffect(() => {
    if (activeRailPanel !== 'outline') {
      lastOutlineFocusedIdRef.current = selectedItem?.props?.id ? String(selectedItem.props.id) : null;
      return;
    }
    const id = selectedItem?.props?.id ? String(selectedItem.props.id) : null;
    if (id && id !== lastOutlineFocusedIdRef.current) {
      lastOutlineFocusedIdRef.current = id;
      requestFocusBlock(id);
    }
  }, [activeRailPanel, requestFocusBlock, selectedItem]);

  const allComponentEntries = useMemo(() => {
    const compMap = (config.components ?? {}) as Record<string, { label?: string }>;
    const customSet = new Set(customBricks.map((c) => c.name));
    const orderedKeys: string[] = [];

    for (const c of customBricks) {
      if (compMap[c.name] && !orderedKeys.includes(c.name)) orderedKeys.push(c.name);
    }
    for (const k of Object.keys(compMap)) {
      if (!orderedKeys.includes(k)) orderedKeys.push(k);
    }

    return orderedKeys.map((name) => {
      const custom = customBricks.find((c) => c.name === name);
      const builtin = BRICK_CATALOG_MAP.get(name);
      const visual = BRICK_VISUAL_META[name];
      const label = custom?.label || builtin?.meta.label || String(compMap[name]?.label || name);
      const description = visual?.summary || custom?.description || builtin?.meta.description || '';
      const isExt = Boolean(custom && isExternalCustomBrick(custom));
      const group: QuickFilterId = isExt
        ? 'external'
        : customSet.has(name)
          ? 'custom'
          : visual?.filterGroup === 'promo' ||
              visual?.filterGroup === 'commerce' ||
              visual?.filterGroup === 'conversion'
            ? visual.filterGroup
            : 'conversion';
      const pkgTag = custom?.externalMeta?.packageName ?? '';
      return {
        name,
        label,
        description,
        group,
        searchBlob: `${name} ${label} ${description} ${pkgTag} ${(builtin?.meta.tags ?? []).join(' ')}`.toLowerCase(),
      };
    });
  }, [config.components, customBricks]);

  const isFiltered = searchQuery.trim().length > 0 || activeFilter !== 'all';
  const filteredEntries = useMemo(() => {
    if (!isFiltered) return [];
    const tokens = searchQuery.trim().toLowerCase().split(/\s+/).filter(Boolean);
    return allComponentEntries.filter((entry) => {
      if (activeFilter !== 'all' && entry.group !== activeFilter) return false;
      if (tokens.length === 0) return true;
      return tokens.every((tk) => entry.searchBlob.includes(tk));
    });
  }, [allComponentEntries, activeFilter, isFiltered, searchQuery]);

  const rootTitle = String((appState.data.root?.props as any)?.title ?? '');
  const rootDescription = String((appState.data.root?.props as any)?.description ?? '');

  const updateRootMeta = (patch: { title?: string; description?: string }) => {
    dispatch({
      type: 'setData',
      data: {
        ...appState.data,
        root: {
          ...appState.data.root,
          props: {
            ...appState.data.root?.props,
            ...patch,
          },
        },
      } as any,
    });
  };

  const applyThemeUpdate = (partial: {
    seedHex?: string;
    preset?: ThemePresetId;
    brandName?: string;
    logoUrl?: string;
    modeOverride?: 'light' | 'dark';
  }) => {
    const nextTheme: BrandThemeTokens = generateSafeThemeFromSeed({
      seedHex: partial.seedHex ?? brandTheme.seedHex,
      preset: partial.preset ?? brandTheme.preset,
      brandName: partial.brandName ?? brandTheme.brandName,
      logoUrl: partial.logoUrl ?? brandTheme.logoUrl,
      modeOverride: partial.modeOverride,
    });
    onBrandThemeChange(nextTheme);
    const currDoc = puckDataToPageDocument(appState.data as unknown as PuckCompatibleData, {
      theme: nextTheme,
      assets: uploadedAssets,
      links: merchantLinks,
      dataSource: pageDataSource,
    });
    dispatch({
      type: 'setData',
      data: pageDocumentToPuckData({ ...currDoc, theme: nextTheme }) as any,
    });
  };

  const handleLogoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const dataUrl = await readFileAsOptimizedDataUrl(file, 400);
    const extracted = await extractBrandSeedColor(dataUrl);
    applyThemeUpdate({ logoUrl: dataUrl, seedHex: extracted ?? brandTheme.seedHex });
    e.target.value = '';
  };

  const handleAssetUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []).slice(0, 4);
    if (files.length === 0) return;
    const next: UploadedAsset[] = [...uploadedAssets];
    for (const file of files) {
      const dataUrl = await readFileAsOptimizedDataUrl(file, 1000);
      next.push({
        id: `asset-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        name: file.name,
        kind: 'product',
        sourceType: 'upload',
        dataUrl,
        description: '',
      });
    }
    onUploadedAssetsChange(next.slice(0, 12));
    e.target.value = '';
  };

  const handleAddLink = () => {
    const url = linkUrl.trim();
    if (!url) return;
    const isImage = /\.(png|jpe?g|webp|gif|svg)(\?.*)?$/i.test(url);
    if (isImage) {
      onUploadedAssetsChange(
        [
          ...uploadedAssets,
          {
            id: `url-${Date.now()}`,
            name: linkLabel.trim() || '外链图片',
            kind: 'product' as const,
            sourceType: 'url' as const,
            dataUrl: url,
            description: '外链图片',
          },
        ].slice(0, 12),
      );
    } else {
      const next: MerchantLink = {
        id: `link-${Date.now()}`,
        label: linkLabel.trim() || '转化链接',
        kind: 'buy',
        url,
      };
      onMerchantLinksChange([...merchantLinks, next].slice(0, 12));
    }
    setLinkLabel('');
    setLinkUrl('');
  };

  const apiActive = pageDataSource.enabled || componentBoundCount > 0;
  const mediaCount = uploadedAssets.length + merchantLinks.length;

  const railItems: Array<{
    id: Exclude<CanvasRailPanel, null>;
    label: string;
    icon: React.ReactNode;
    badge?: number;
    dotColor?: string;
  }> = [
    {
      id: 'pages',
      label: '多页面管理',
      icon: <Files className="h-[17px] w-[17px]" strokeWidth={1.9} />,
      badge: site.pages.length > 1 ? site.pages.length : undefined,
    },
    {
      id: 'blocks',
      label: '积木库',
      icon: <Plus className="h-[18px] w-[18px]" strokeWidth={2.2} />,
    },
    {
      id: 'outline',
      label: '页面图层',
      icon: <ListTree className="h-[17px] w-[17px]" strokeWidth={1.9} />,
      badge: blockCount,
    },
    {
      id: 'theme',
      label: '品牌与主题',
      icon: <Palette className="h-[17px] w-[17px]" strokeWidth={1.9} />,
      dotColor: brandTheme.primaryColor,
    },
    {
      id: 'assets',
      label: '素材与外链',
      icon: <Images className="h-[17px] w-[17px]" strokeWidth={1.9} />,
      badge: mediaCount > 0 ? mediaCount : undefined,
    },
  ];

  return (
    <>
      {/* Left Floating 48px Minimal Tool Rail (White Liquid Glass) */}
      <aside
        aria-label="画布左侧工具栏"
        className="liquid-glass-rail fixed top-1/2 left-3 z-30 flex -translate-y-1/2 flex-col items-center gap-1 rounded-[18px] p-1.5"
      >
        {railItems.map((item) => {
          const active = activeRailPanel === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => toggleRailPanel(item.id)}
              aria-label={item.label}
              title={item.label}
              aria-pressed={active}
              className={`relative inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-[12px] transition active:scale-[0.94] ${
                active
                  ? 'bg-[#0071e3] text-white shadow-[0_4px_12px_rgba(0,113,227,0.34)]'
                  : 'text-[#3a3a3c] hover:bg-black/[0.06] hover:text-[#1d1d1f]'
              }`}
            >
              {item.icon}
              {item.dotColor && !active && (
                <span
                  className="absolute right-1.5 bottom-1.5 h-2 w-2 rounded-full ring-1 ring-white"
                  style={{ backgroundColor: item.dotColor }}
                />
              )}
              {typeof item.badge === 'number' && item.badge > 0 && (
                <span
                  className={`absolute -top-1 -right-1 inline-flex h-4 min-w-[16px] items-center justify-center rounded-full px-1 text-[9.5px] font-bold tabular-nums ${
                    active
                      ? 'bg-[#1d1d1f] text-white'
                      : 'bg-[#1d1d1f]/85 text-white ring-2 ring-white'
                  }`}
                >
                  {item.badge}
                </span>
              )}
            </button>
          );
        })}

        <div className="my-1 h-px w-6 bg-black/[0.09]" />

        <button
          type="button"
          onClick={() => setCommandPaletteOpen(true)}
          aria-label="全局命令面板与快速搜索"
          title="全局命令面板与快速搜索 (⌘K)"
          className="inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-[12px] text-[#6e6e73] transition hover:bg-black/[0.06] hover:text-[#1d1d1f] active:scale-[0.94]"
        >
          <Search className="h-[16px] w-[16px]" strokeWidth={2} />
        </button>

        <button
          type="button"
          onClick={onOpenExternalPackages}
          aria-label="引入第三方 npm React 组件库"
          title="引入第三方 npm React 组件库"
          className="inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-[12px] text-[#0d9488] transition hover:bg-[#0d9488]/10 active:scale-[0.94]"
        >
          <PackagePlus className="h-[16px] w-[16px]" strokeWidth={1.9} />
        </button>

        <button
          type="button"
          onClick={onOpenBrickWorkbench}
          aria-label="打开自定义积木工坊"
          title="打开自定义积木工坊"
          className="inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-[12px] text-[#5856d6] transition hover:bg-[#5856d6]/10 active:scale-[0.94]"
        >
          <Layers className="h-[16px] w-[16px]" strokeWidth={1.9} />
        </button>
      </aside>

      {/* Contextual Floating Drawer next to the Left Rail (White Liquid Glass) */}
      <AnimatePresence>
        {activeRailPanel && (
          <motion.section
            key={`rail-drawer-${activeRailPanel}`}
            aria-label={PANEL_TITLES[activeRailPanel].title}
            initial={{ opacity: 0, x: -12, scale: 0.985 }}
            animate={{ opacity: 1, x: 0, scale: 1 }}
            exit={{ opacity: 0, x: -12, scale: 0.985 }}
            transition={{ duration: 0.18, ease: PANEL_EASE }}
            className="liquid-glass-panel fixed top-[58px] bottom-[72px] left-[66px] z-30 flex w-[280px] flex-col overflow-hidden rounded-[20px] text-[#1d1d1f]"
          >
            {/* Drawer Header */}
            <div className="relative z-10 flex shrink-0 items-center justify-between gap-2 border-b border-black/[0.06] bg-white/55 px-3.5 py-2.5">
              <div className="min-w-0">
                <h2 className="text-[13px] font-semibold tracking-[-0.01em] text-[#1d1d1f]">
                  {PANEL_TITLES[activeRailPanel].title}
                </h2>
                <p className="truncate text-[10.5px] text-[#86868b]">
                  {PANEL_TITLES[activeRailPanel].subtitle}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setActiveRailPanel(null)}
                aria-label="收起面板"
                title="收起面板 (Esc)"
                className="inline-flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded-full text-[#86868b] transition hover:bg-black/[0.06] hover:text-[#1d1d1f]"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>

            {/* Panel 0: Multi-Page Site & Route Management */}
            {activeRailPanel === 'pages' && (
              <div className="flex min-h-0 flex-1 flex-col">
                <div className="shrink-0 space-y-2 border-b border-black/[0.06] px-3 py-2.5">
                  <div className="text-[11px] font-semibold text-[#6e6e73]">快速新建页面</div>
                  <div className="grid grid-cols-2 gap-1.5">
                    {SUBPAGE_PRESETS.map((preset) => (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() => onCreatePage(preset.id)}
                        className="flex cursor-pointer flex-col items-start rounded-xl bg-white px-2.5 py-2 text-left shadow-xs ring-1 ring-black/[0.07] transition hover:ring-[#0071e3]/45 active:scale-[0.98]"
                      >
                        <span className="inline-flex items-center gap-1 text-[11.5px] font-semibold text-[#1d1d1f]">
                          <Plus className="h-3 w-3 text-[#0071e3]" />
                          <span>{preset.label}</span>
                        </span>
                        <span className="mt-0.5 text-[10px] text-[#86868b]">{preset.desc}</span>
                      </button>
                    ))}
                  </div>
                </div>

                <div className="min-h-0 flex-1 space-y-1.5 overflow-y-auto px-3 py-2.5">
                  <div className="flex items-center justify-between px-0.5 text-[11px] font-medium text-[#86868b]">
                    <span>全部页面 ({site.pages.length})</span>
                    <span>点击画板或列表切换</span>
                  </div>

                  {site.pages.map((page) => {
                    const isActive = page.id === activePageId;
                    const isHome = page.id === site.homePageId || page.isHome;
                    const isEditing = editingPageId === page.id;
                    const outCount = routeEdges.filter((e) => e.sourcePageId === page.id).length;

                    return (
                      <div
                        key={page.id}
                        className={`rounded-xl bg-white p-2.5 transition ${
                          isActive
                            ? 'shadow-[0_4px_14px_-4px_rgba(0,113,227,0.22)] ring-[1.5px] ring-[#0071e3]'
                            : 'shadow-xs ring-1 ring-black/[0.07] hover:ring-black/[0.16]'
                        }`}
                      >
                        {isEditing ? (
                          <div className="space-y-1.5">
                            <input
                              type="text"
                              value={editingPageTitle}
                              onChange={(e) => setEditingPageTitle(e.target.value)}
                              placeholder="页面标题"
                              className="w-full rounded-lg border border-black/[0.12] bg-[#f5f5f7]/60 px-2 py-1 text-[12px] font-medium text-[#1d1d1f] outline-none focus:border-[#0071e3] focus:bg-white"
                            />
                            {!isHome && (
                              <input
                                type="text"
                                value={editingPageSlug}
                                onChange={(e) => setEditingPageSlug(e.target.value)}
                                placeholder="/pricing"
                                className="w-full rounded-lg border border-black/[0.12] bg-[#f5f5f7]/60 px-2 py-1 font-mono text-[11px] text-[#3a3a3c] outline-none focus:border-[#0071e3] focus:bg-white"
                              />
                            )}
                            <div className="flex items-center justify-end gap-1 pt-0.5">
                              <button
                                type="button"
                                onClick={() => setEditingPageId(null)}
                                className="cursor-pointer rounded-md px-2 py-0.5 text-[11px] text-[#6e6e73] hover:bg-black/[0.05]"
                              >
                                取消
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  onUpdatePageMeta(page.id, {
                                    title: editingPageTitle,
                                    ...(isHome ? {} : { slug: editingPageSlug }),
                                  });
                                  setEditingPageId(null);
                                }}
                                className="inline-flex cursor-pointer items-center gap-1 rounded-md bg-[#0071e3] px-2 py-0.5 text-[11px] font-semibold text-white"
                              >
                                <Check className="h-3 w-3" />
                                <span>保存</span>
                              </button>
                            </div>
                          </div>
                        ) : (
                          <div>
                            <button
                              type="button"
                              onClick={() => onSelectPage(page.id)}
                              className="flex w-full cursor-pointer items-center justify-between gap-2 text-left"
                            >
                              <div className="min-w-0">
                                <div className="flex items-center gap-1.5">
                                  {isHome && (
                                    <Home className="h-3 w-3 shrink-0 text-[#0071e3]" />
                                  )}
                                  <span
                                    className={`truncate text-[12.5px] font-semibold ${
                                      isActive ? 'text-[#0071e3]' : 'text-[#1d1d1f]'
                                    }`}
                                  >
                                    {page.title}
                                  </span>
                                </div>
                                <div className="mt-0.5 flex items-center gap-1.5 text-[10.5px] text-[#86868b]">
                                  <span className="font-mono">{page.slug}</span>
                                  <span>·</span>
                                  <span>{page.document.blocks.length} 区块</span>
                                  {outCount > 0 && (
                                    <>
                                      <span>·</span>
                                      <span className="text-[#0071e3]">{outCount} 跳转</span>
                                    </>
                                  )}
                                </div>
                              </div>

                              {isActive && (
                                <span className="shrink-0 rounded-full bg-[#0071e3]/10 px-2 py-0.5 text-[10px] font-semibold text-[#0071e3]">
                                  当前
                                </span>
                              )}
                            </button>

                            <div className="mt-2 flex items-center justify-end gap-1 border-t border-black/[0.05] pt-1.5">
                              <button
                                type="button"
                                title="修改标题与路由路径"
                                onClick={() => {
                                  setEditingPageId(page.id);
                                  setEditingPageTitle(page.title);
                                  setEditingPageSlug(page.slug);
                                }}
                                className="inline-flex cursor-pointer items-center gap-1 rounded-md px-1.5 py-0.5 text-[10.5px] text-[#6e6e73] transition hover:bg-black/[0.05] hover:text-[#1d1d1f]"
                              >
                                <Pencil className="h-2.5 w-2.5" />
                                <span>编辑</span>
                              </button>
                              {!isHome && (
                                <button
                                  type="button"
                                  title="设为主页"
                                  onClick={() => onSetHomePage(page.id)}
                                  className="inline-flex cursor-pointer items-center gap-1 rounded-md px-1.5 py-0.5 text-[10.5px] text-[#6e6e73] transition hover:bg-black/[0.05] hover:text-[#0071e3]"
                                >
                                  <Home className="h-2.5 w-2.5" />
                                  <span>设主页</span>
                                </button>
                              )}
                              <button
                                type="button"
                                title="复制页面"
                                onClick={() => onDuplicatePage(page.id)}
                                className="inline-flex cursor-pointer items-center gap-1 rounded-md px-1.5 py-0.5 text-[10.5px] text-[#6e6e73] transition hover:bg-black/[0.05] hover:text-[#1d1d1f]"
                              >
                                <Copy className="h-2.5 w-2.5" />
                                <span>复制</span>
                              </button>
                              {site.pages.length > 1 && (
                                <button
                                  type="button"
                                  aria-label={`删除页面 ${page.title}`}
                                  title="删除页面"
                                  onClick={() => onDeletePage(page.id)}
                                  className="inline-flex cursor-pointer items-center gap-1 rounded-md px-1.5 py-0.5 text-[10.5px] text-[#6e6e73] transition hover:bg-red-50 hover:text-red-600"
                                >
                                  <Trash2 className="h-2.5 w-2.5" />
                                </button>
                              )}
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>

                <div className="relative z-10 shrink-0 space-y-1.5 border-t border-black/[0.06] bg-white/55 px-3 py-2.5">
                  <div className="grid grid-cols-2 gap-1.5">
                    <button
                      type="button"
                      onClick={() => useCanvasStore.getState().requestTidyLayout('horizontal')}
                      className="liquid-glass-chip flex cursor-pointer items-center justify-center gap-1 rounded-xl px-2 py-1.5 text-[11px] font-semibold"
                    >
                      <LayoutList className="h-3 w-3 text-[#6e6e73]" />
                      <span>横向整理</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => useCanvasStore.getState().requestTidyLayout('grid')}
                      className="liquid-glass-chip flex cursor-pointer items-center justify-center gap-1 rounded-xl px-2 py-1.5 text-[11px] font-semibold"
                    >
                      <LayoutGrid className="h-3 w-3 text-[#6e6e73]" />
                      <span>网格排布</span>
                    </button>
                  </div>
                  <button
                    type="button"
                    onClick={toggleWireMode}
                    className={`flex w-full cursor-pointer items-center justify-between rounded-xl px-2.5 py-2 text-[11.5px] font-semibold transition ${
                      wireMode
                        ? 'bg-[#0071e3] text-white shadow-[0_4px_12px_rgba(0,113,227,0.3)]'
                        : 'liquid-glass-chip text-[#1d1d1f]'
                    }`}
                  >
                    <span className="inline-flex items-center gap-1.5">
                      <Link2 className={`h-3.5 w-3.5 ${wireMode ? 'text-white' : 'text-[#0071e3]'}`} />
                      <span>拖拽连线模式</span>
                    </span>
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                        wireMode
                          ? 'bg-white/20 text-white'
                          : 'bg-black/[0.05] text-[#86868b]'
                      }`}
                    >
                      {wireMode ? '开启中' : '开启'}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={toggleRouteEdges}
                    className="liquid-glass-chip flex w-full cursor-pointer items-center justify-between rounded-xl px-2.5 py-2 text-[11.5px] font-semibold"
                  >
                    <span className="inline-flex items-center gap-1.5">
                      <GitBranch className="h-3.5 w-3.5 text-[#0071e3]" />
                      <span>画布路由连线 ({routeEdges.length})</span>
                    </span>
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-semibold tabular-nums ${
                        showRouteEdges
                          ? 'bg-[#0071e3]/12 text-[#0071e3]'
                          : 'bg-black/[0.05] text-[#86868b]'
                      }`}
                    >
                      {showRouteEdges ? '已显示' : '已隐藏'}
                    </span>
                  </button>
                  {brokenRouteCount > 0 && (
                    <div className="space-y-1.5 rounded-xl bg-amber-50/90 px-2.5 py-2 text-[10.5px] font-medium text-amber-900 ring-1 ring-amber-300/70">
                      <div>检测到 {brokenRouteCount} 处失效路由（目标页或模块已删除）：</div>
                      <div className="space-y-1">
                        {brokenEdges.slice(0, 3).map((edge) => {
                          const srcPage = site.pages.find((p) => p.id === edge.sourcePageId);
                          return (
                            <div
                              key={edge.id}
                              className="flex items-center justify-between gap-1.5 rounded-lg bg-white/85 px-2 py-1 text-[10px]"
                            >
                              <span className="min-w-0 truncate text-amber-950">
                                {srcPage?.title || '页面'} · 「{edge.label}」
                              </span>
                              <button
                                type="button"
                                onClick={() => onSelectBlockById(edge.sourcePageId, edge.blockId)}
                                className="shrink-0 cursor-pointer rounded bg-amber-600 px-1.5 py-0.5 font-semibold text-white hover:bg-amber-700"
                              >
                                定位修复
                              </button>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* Panel 1: Block Library with Native Puck Drag & Drop */}
            {activeRailPanel === 'blocks' && (
              <div className="flex min-h-0 flex-1 flex-col">
                <div className="shrink-0 space-y-2 border-b border-black/[0.06] px-3 py-2.5">
                  <div className="flex items-center gap-2 rounded-[10px] bg-black/[0.055] px-2.5 py-1.5 transition focus-within:bg-white focus-within:shadow-[0_0_0_3px_rgba(0,113,227,0.18)] focus-within:ring-1 focus-within:ring-[#0071e3]">
                    <Search className="h-3.5 w-3.5 shrink-0 text-[#86868b]" strokeWidth={2} />
                    <input
                      type="text"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="筛选积木或营销组件…"
                      className="min-w-0 flex-1 bg-transparent text-[12px] text-[#1d1d1f] placeholder-[#86868b] outline-none"
                    />
                    {searchQuery && (
                      <button
                        type="button"
                        onClick={() => setSearchQuery('')}
                        className="inline-flex h-4 w-4 shrink-0 cursor-pointer items-center justify-center rounded-full bg-black/[0.12] text-[#1d1d1f]"
                      >
                        <X className="h-2.5 w-2.5" />
                      </button>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-1">
                    {FILTER_CHIPS.filter((c) => {
                      if (c.id === 'external')
                        return customBricks.some((b) => isExternalCustomBrick(b));
                      if (c.id === 'custom')
                        return customBricks.some((b) => !isExternalCustomBrick(b));
                      return true;
                    }).map((chip) => {
                      const active = activeFilter === chip.id;
                      return (
                        <button
                          key={chip.id}
                          type="button"
                          onClick={() => setActiveFilter(chip.id)}
                          className={`shrink-0 cursor-pointer whitespace-nowrap rounded-full px-2.5 py-0.5 text-[11px] font-medium transition ${
                            active
                              ? 'bg-[#1d1d1f] text-white shadow-xs'
                              : 'bg-white/85 text-[#6e6e73] ring-1 ring-black/[0.06] hover:bg-white hover:text-[#1d1d1f]'
                          }`}
                        >
                          {chip.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="min-h-0 flex-1 overflow-y-auto px-3 py-2.5">
                  {isFiltered ? (
                    filteredEntries.length === 0 ? (
                      <div className="mt-4 rounded-2xl bg-white p-4 text-center ring-1 ring-black/[0.06]">
                        <p className="text-[12.5px] font-semibold text-[#1d1d1f]">没有找到匹配积木</p>
                        <p className="mt-1 text-[11px] text-[#86868b]">
                          换个关键词，或进入组件工坊定制新积木。
                        </p>
                        <button
                          type="button"
                          onClick={onOpenBrickWorkbench}
                          className="mt-3 cursor-pointer rounded-lg bg-[#0071e3] px-3 py-1 text-[11px] font-semibold text-white"
                        >
                          打开组件工坊
                        </button>
                      </div>
                    ) : (
                      <div className="space-y-1.5">
                        <div className="px-1 text-[11px] font-medium text-[#86868b]">
                          匹配到 {filteredEntries.length} 个积木
                        </div>
                        <Drawer>
                          {filteredEntries.map((entry) => (
                            <Drawer.Item key={entry.name} name={entry.name} label={entry.label}>
                              {({ children, name }) => (
                                <StudioDrawerItem name={name}>{children}</StudioDrawerItem>
                              )}
                            </Drawer.Item>
                          ))}
                        </Drawer>
                      </div>
                    )
                  ) : (
                    <Puck.Components />
                  )}
                </div>

                <div className="grid shrink-0 grid-cols-2 gap-2 border-t border-black/[0.07] bg-white/75 px-3 py-2.5">
                  <button
                    type="button"
                    onClick={onOpenExternalPackages}
                    className="flex cursor-pointer items-center justify-center gap-1.5 rounded-xl bg-white px-2.5 py-2 text-[11.5px] font-semibold text-[#1d1d1f] shadow-xs ring-1 ring-black/[0.07] transition hover:ring-[#0d9488]/45"
                  >
                    <PackagePlus className="h-3.5 w-3.5 text-[#0d9488]" />
                    <span>引入组件库</span>
                  </button>
                  <button
                    type="button"
                    onClick={onOpenBrickWorkbench}
                    className="flex cursor-pointer items-center justify-center gap-1.5 rounded-xl bg-white px-2.5 py-2 text-[11.5px] font-semibold text-[#1d1d1f] shadow-xs ring-1 ring-black/[0.07] transition hover:ring-[#0071e3]/45"
                  >
                    <Layers className="h-3.5 w-3.5 text-[#0071e3]" />
                    <span>定制积木</span>
                  </button>
                </div>
              </div>
            )}

            {/* Panel 2: Page Outline Layer Tree */}
            {activeRailPanel === 'outline' && (
              <div className="min-h-0 flex-1 overflow-y-auto px-1.5 py-2">
                <Puck.Outline />
              </div>
            )}

            {/* Panel 3: Brand Identity, OKLCH Theme & Page Meta */}
            {activeRailPanel === 'theme' && (
              <div className="min-h-0 flex-1 space-y-3.5 overflow-y-auto p-3.5">
                <div className="space-y-2 rounded-xl bg-white p-3 shadow-xs ring-1 ring-black/[0.07]">
                  <div className="text-[11px] font-semibold text-[#6e6e73]">页面信息</div>
                  <div>
                    <label className="mb-1 block text-[11px] font-medium text-[#3a3a3c]">
                      活动页标题
                    </label>
                    <input
                      type="text"
                      value={rootTitle}
                      onChange={(e) => updateRootMeta({ title: e.target.value })}
                      placeholder="输入活动页标题"
                      className="w-full rounded-lg border border-black/[0.1] bg-[#f5f5f7]/60 px-2.5 py-1.5 text-[12px] text-[#1d1d1f] outline-none focus:border-[#0071e3] focus:bg-white"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-[11px] font-medium text-[#3a3a3c]">
                      分享摘要 / SEO 描述
                    </label>
                    <textarea
                      rows={2}
                      value={rootDescription}
                      onChange={(e) => updateRootMeta({ description: e.target.value })}
                      placeholder="用于分享卡片与搜索引擎描述…"
                      className="w-full resize-none rounded-lg border border-black/[0.1] bg-[#f5f5f7]/60 px-2.5 py-1.5 text-[12px] text-[#1d1d1f] outline-none focus:border-[#0071e3] focus:bg-white"
                    />
                  </div>
                </div>

                <div className="space-y-3 rounded-xl bg-white p-3 shadow-xs ring-1 ring-black/[0.07]">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-semibold text-[#6e6e73]">品牌与 OKLCH 配色</span>
                    <span className="font-mono text-[10.5px] tabular-nums text-[#86868b]">
                      {brandTheme.primaryColor}
                    </span>
                  </div>

                  <div className="flex items-center gap-2.5">
                    <button
                      type="button"
                      onClick={() => logoInputRef.current?.click()}
                      title="上传品牌 Logo，自动取色换肤"
                      className="group relative flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center overflow-hidden rounded-[10px] bg-[#f5f5f7] ring-1 ring-black/[0.08] transition hover:ring-[#0071e3]"
                    >
                      {brandTheme.logoUrl ? (
                        <img
                          src={brandTheme.logoUrl}
                          alt="Logo"
                          className="h-full w-full object-contain p-1"
                        />
                      ) : (
                        <Upload className="h-4 w-4 text-[#6e6e73] group-hover:text-[#0071e3]" />
                      )}
                    </button>
                    <input
                      ref={logoInputRef}
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={(e) => void handleLogoUpload(e)}
                    />
                    <input
                      type="text"
                      value={brandTheme.brandName}
                      onChange={(e) => applyThemeUpdate({ brandName: e.target.value })}
                      placeholder="品牌名称"
                      className="min-w-0 flex-1 rounded-lg border border-black/[0.1] bg-[#f5f5f7]/60 px-2.5 py-1.5 text-[12.5px] font-semibold text-[#1d1d1f] outline-none focus:border-[#0071e3] focus:bg-white"
                    />
                  </div>

                  <div className="flex items-center gap-2">
                    <label
                      className="relative flex h-5 w-5 shrink-0 cursor-pointer items-center justify-center overflow-hidden rounded-full ring-1 ring-black/[0.15]"
                      style={{ backgroundColor: brandTheme.seedHex }}
                      title="自定义种子色"
                    >
                      <input
                        type="color"
                        value={brandTheme.seedHex}
                        onChange={(e) => applyThemeUpdate({ seedHex: e.target.value.toUpperCase() })}
                        className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
                      />
                    </label>
                    <div className="flex flex-1 flex-wrap items-center gap-1.5">
                      {APPLE_ACCENT_SWATCHES.map((hex) => {
                        const active = brandTheme.seedHex.toUpperCase() === hex;
                        return (
                          <button
                            key={hex}
                            type="button"
                            onClick={() => applyThemeUpdate({ seedHex: hex })}
                            className={`h-5 w-5 cursor-pointer rounded-full transition-transform ${
                              active
                                ? 'scale-110 ring-2 ring-[#0071e3] ring-offset-2'
                                : 'ring-1 ring-black/[0.15] hover:scale-105'
                            }`}
                            style={{ backgroundColor: hex }}
                          />
                        );
                      })}
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-1.5">
                    {Object.values(THEME_PRESETS).map((preset) => {
                      const active = brandTheme.preset === preset.id;
                      return (
                        <button
                          key={preset.id}
                          type="button"
                          onClick={() =>
                            applyThemeUpdate({
                              preset: preset.id,
                              seedHex: brandTheme.logoUrl ? brandTheme.seedHex : preset.defaultSeed,
                              modeOverride: preset.mode,
                            })
                          }
                          className={`flex cursor-pointer items-center gap-1.5 rounded-lg px-2 py-1.5 text-left transition ${
                            active
                              ? 'bg-[#0071e3]/[0.08] ring-[1.5px] ring-[#0071e3]'
                              : 'bg-[#f5f5f7]/75 ring-1 ring-black/[0.05] hover:bg-[#f5f5f7]'
                          }`}
                        >
                          <span className="flex h-3.5 w-3.5 shrink-0 overflow-hidden rounded-full ring-1 ring-black/[0.15]">
                            <span
                              className="h-full w-1/2"
                              style={{ backgroundColor: preset.surfaceColor }}
                            />
                            <span
                              className="h-full w-1/2"
                              style={{ backgroundColor: preset.defaultSeed }}
                            />
                          </span>
                          <span
                            className={`min-w-0 flex-1 truncate text-[11.5px] ${
                              active ? 'font-semibold text-[#0071e3]' : 'font-medium text-[#1d1d1f]'
                            }`}
                          >
                            {preset.label}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="flex items-center justify-between gap-2 rounded-xl bg-white p-3 shadow-xs ring-1 ring-black/[0.07]">
                  <div className="flex min-w-0 items-center gap-2">
                    <Database className="h-3.5 w-3.5 shrink-0 text-[#86868b]" />
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 text-[12px] font-semibold text-[#1d1d1f]">
                        <span
                          className={`h-1.5 w-1.5 rounded-full ${apiActive ? 'bg-[#34c759]' : 'bg-[#c7c7cc]'}`}
                        />
                        <span>{apiActive ? 'API 数据已连接' : '页面数据源'}</span>
                      </div>
                      <p className="truncate text-[10.5px] text-[#86868b]">
                        {blockCount} 区块 · {componentBoundCount} 已绑 API
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={onOpenApiConfig}
                    className="shrink-0 cursor-pointer rounded-lg bg-[#f5f5f7] px-2.5 py-1 text-[11.5px] font-semibold text-[#0071e3] hover:bg-[#0071e3]/10"
                  >
                    配置
                  </button>
                </div>
              </div>
            )}

            {/* Panel 4: Uploaded Media Assets & Merchant Links */}
            {activeRailPanel === 'assets' && (
              <div className="min-h-0 flex-1 space-y-3.5 overflow-y-auto p-3.5">
                <div className="rounded-xl bg-white p-3 shadow-xs ring-1 ring-black/[0.07]">
                  <div className="mb-2 flex items-center justify-between">
                    <span className="text-[11.5px] font-semibold text-[#1d1d1f]">
                      图片素材 ({uploadedAssets.length})
                    </span>
                    <button
                      type="button"
                      onClick={() => assetInputRef.current?.click()}
                      className="inline-flex cursor-pointer items-center gap-1 rounded-lg bg-[#0071e3]/10 px-2 py-1 text-[11px] font-semibold text-[#0071e3] hover:bg-[#0071e3]/16"
                    >
                      <ImagePlus className="h-3 w-3" />
                      <span>上传图片</span>
                    </button>
                    <input
                      ref={assetInputRef}
                      type="file"
                      accept="image/*"
                      multiple
                      className="hidden"
                      onChange={(e) => void handleAssetUpload(e)}
                    />
                  </div>

                  {uploadedAssets.length === 0 ? (
                    <div className="rounded-lg border border-dashed border-black/[0.12] bg-[#f5f5f7]/60 p-4 text-center text-[11px] text-[#86868b]">
                      上传商品实拍图或海报图后，AI 编排与积木配图均可直接引用
                    </div>
                  ) : (
                    <div className="grid grid-cols-3 gap-2">
                      {uploadedAssets.map((asset) => (
                        <div
                          key={asset.id}
                          className="group relative aspect-square overflow-hidden rounded-lg bg-[#f5f5f7] ring-1 ring-black/[0.07]"
                        >
                          <img
                            src={asset.dataUrl}
                            alt={asset.name}
                            className="h-full w-full object-cover"
                          />
                          <button
                            type="button"
                            onClick={() =>
                              onUploadedAssetsChange(
                                uploadedAssets.filter((item) => item.id !== asset.id),
                              )
                            }
                            title="删除素材"
                            className="absolute inset-0 hidden cursor-pointer items-center justify-center bg-black/55 text-white group-hover:flex"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div className="space-y-2 rounded-xl bg-white p-3 shadow-xs ring-1 ring-black/[0.07]">
                  <div className="text-[11.5px] font-semibold text-[#1d1d1f]">
                    转化与外链 ({merchantLinks.length})
                  </div>
                  <input
                    type="text"
                    value={linkLabel}
                    onChange={(e) => setLinkLabel(e.target.value)}
                    placeholder="链接名称（如：京东旗舰店购买）"
                    className="w-full rounded-lg border border-black/[0.1] bg-[#f5f5f7]/60 px-2.5 py-1.5 text-[11.5px] outline-none focus:border-[#0071e3] focus:bg-white"
                  />
                  <div className="flex gap-1.5">
                    <input
                      type="text"
                      value={linkUrl}
                      onChange={(e) => setLinkUrl(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') handleAddLink();
                      }}
                      placeholder="https://… 或图片直链"
                      className="min-w-0 flex-1 rounded-lg border border-black/[0.1] bg-[#f5f5f7]/60 px-2.5 py-1.5 text-[11.5px] outline-none focus:border-[#0071e3] focus:bg-white"
                    />
                    <button
                      type="button"
                      onClick={handleAddLink}
                      className="inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-lg bg-[#1d1d1f] px-2.5 py-1.5 text-[11px] font-medium text-white hover:bg-[#0071e3]"
                    >
                      <Link2 className="h-3 w-3" />
                      <span>添加</span>
                    </button>
                  </div>

                  {merchantLinks.length > 0 && (
                    <div className="space-y-1 pt-1">
                      {merchantLinks.map((link) => (
                        <div
                          key={link.id}
                          className="flex items-center justify-between gap-2 rounded-lg bg-[#f5f5f7]/80 px-2.5 py-1.5 text-[11px]"
                        >
                          <div className="min-w-0 flex-1">
                            <div className="truncate font-semibold text-[#1d1d1f]">{link.label}</div>
                            <div className="truncate text-[10px] text-[#86868b]">{link.url}</div>
                          </div>
                          <button
                            type="button"
                            onClick={() =>
                              onMerchantLinksChange(merchantLinks.filter((l) => l.id !== link.id))
                            }
                            className="shrink-0 cursor-pointer text-[#86868b] hover:text-[#ff3b30]"
                          >
                            <Trash2 className="h-3 w-3" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}
          </motion.section>
        )}
      </AnimatePresence>
    </>
  );
};
