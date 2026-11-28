import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createUsePuck, Drawer, Puck } from '@puckeditor/core';
import {
  Clock,
  Code2,
  Columns2,
  CreditCard,
  GripVertical,
  HelpCircle,
  Layers,
  LayoutGrid,
  ListTree,
  MessageSquareQuote,
  MousePointerClick,
  PackagePlus,
  Plus,
  Search,
  ShoppingBag,
  Sparkles,
  Ticket,
  UserPlus,
  Wand2,
  X,
} from 'lucide-react';
import { BRICK_CATALOG_MAP } from '@brick/bricks/catalog';
import { isCodeCustomBrick, isExternalCustomBrick } from '@brick/spec';
import { AgentChatPanel } from '../agent-chat/AgentChatPanel.js';
import { useStudioContext, type StudioNavigatorTab } from '../canvas/StudioContext.js';
import { BRICK_VISUAL_META, type BrickIconKey } from './studioDictionary.js';

const usePuckNav = createUsePuck();

function renderBrickIcon(key: BrickIconKey, className = 'h-3.5 w-3.5') {
  switch (key) {
    case 'hero':
      return <Sparkles className={className} strokeWidth={1.9} />;
    case 'countdown':
      return <Clock className={className} strokeWidth={1.9} />;
    case 'coupon':
      return <Ticket className={className} strokeWidth={1.9} />;
    case 'product':
      return <ShoppingBag className={className} strokeWidth={1.9} />;
    case 'pricing':
      return <CreditCard className={className} strokeWidth={1.9} />;
    case 'bento':
      return <LayoutGrid className={className} strokeWidth={1.9} />;
    case 'reviews':
      return <MessageSquareQuote className={className} strokeWidth={1.9} />;
    case 'form':
      return <UserPlus className={className} strokeWidth={1.9} />;
    case 'sticky':
      return <MousePointerClick className={className} strokeWidth={1.9} />;
    case 'faq':
      return <HelpCircle className={className} strokeWidth={1.9} />;
    case 'split':
      return <Columns2 className={className} strokeWidth={1.9} />;
    case 'code':
      return <Code2 className={className} strokeWidth={1.9} />;
    default:
      return <Wand2 className={className} strokeWidth={1.9} />;
  }
}

/**
 * Custom Apple macOS Library Row rendered for every Puck Drawer item.
 * Preserves 100% native Puck drag-and-drop while adding icon clarity,
 * concise subtitle, custom badges, and a frictionless hover quick-insert (+) button.
 */
export const StudioDrawerItem: React.FC<{ children: React.ReactNode; name: string }> = ({ name }) => {
  const { customBricks } = useStudioContext();
  const dispatch = usePuckNav((s) => s.dispatch);
  const config = usePuckNav((s) => s.config);
  const content = usePuckNav((s) => s.appState.data.content ?? []);

  const customSpec = useMemo(() => customBricks.find((b) => b.name === name), [customBricks, name]);
  const builtinEntry = BRICK_CATALOG_MAP.get(name);
  const visualMeta = BRICK_VISUAL_META[name];

  const isCode = Boolean(customSpec && isCodeCustomBrick(customSpec));
  const isExternal = Boolean(customSpec && isExternalCustomBrick(customSpec));
  const isCustom = Boolean(customSpec);

  const rawLabel =
    customSpec?.label ||
    builtinEntry?.meta.label ||
    String((config.components as Record<string, any>)?.[name]?.label ?? name);
  const cleanLabel = rawLabel.replace(/\s*\[源码\]\s*$/, '');

  const summary =
    (isExternal && customSpec?.externalMeta
      ? `${customSpec.externalMeta.packageName} · ${customSpec.description}`
      : undefined) ||
    visualMeta?.summary ||
    customSpec?.description ||
    builtinEntry?.meta.description ||
    '拖拽至画布或点击右侧加号快速添加';

  const iconKey: BrickIconKey = visualMeta?.iconKey ?? (isCode || isExternal ? 'code' : 'custom');
  const tintBg =
    visualMeta?.tintBg ??
    (isExternal
      ? 'rgba(13, 148, 136, 0.11)'
      : isCode
        ? 'rgba(88, 86, 214, 0.11)'
        : 'rgba(0, 113, 227, 0.1)');
  const tintColor =
    visualMeta?.tintColor ??
    (isExternal ? '#0d9488' : isCode ? '#5856D6' : '#0071E3');

  const handleQuickInsert = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    const last = content[content.length - 1];
    const targetIndex =
      last?.type === 'StickyBottomCta' && name !== 'StickyBottomCta'
        ? Math.max(0, content.length - 1)
        : content.length;
    dispatch({
      type: 'insert',
      componentType: name,
      destinationIndex: targetIndex,
      destinationZone: 'root:default-zone',
    });
    dispatch({
      type: 'setUi',
      ui: {
        itemSelector: { index: targetIndex, zone: 'root:default-zone' },
        rightSideBarVisible: true,
      },
    });
  };

  return (
    <div className="group relative flex w-full cursor-grab items-center gap-2.5 rounded-[11px] bg-white px-2.5 py-2 text-left shadow-[0_1px_2px_rgba(0,0,0,0.035)] ring-1 ring-black/[0.06] transition-all duration-150 hover:shadow-[0_4px_12px_-2px_rgba(0,0,0,0.08)] hover:ring-[#0071e3]/35 active:cursor-grabbing">
      <span
        className="inline-flex h-[30px] w-[30px] shrink-0 items-center justify-center rounded-[8px]"
        style={{ backgroundColor: tintBg, color: tintColor }}
      >
        {renderBrickIcon(iconKey)}
      </span>

      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-1.5">
          <span className="truncate text-[12.5px] font-semibold leading-tight text-[#1d1d1f]">
            {cleanLabel}
          </span>
          {isCustom && (
            <span
              className="shrink-0 rounded-full px-1.5 py-[1px] text-[9.5px] font-semibold"
              style={{
                backgroundColor: isExternal
                  ? 'rgba(13, 148, 136, 0.11)'
                  : isCode
                    ? 'rgba(88, 86, 214, 0.1)'
                    : 'rgba(0, 113, 227, 0.1)',
                color: isExternal ? '#0d9488' : isCode ? '#5856D6' : '#0071E3',
              }}
            >
              {isExternal ? '组件库' : isCode ? '源码' : '定制'}
            </span>
          )}
        </div>
        <div className="mt-0.5 truncate text-[10.5px] leading-snug text-[#86868b]">{summary}</div>
      </div>

      <div className="flex shrink-0 items-center gap-0.5">
        <button
          type="button"
          onPointerDown={(e) => e.stopPropagation()}
          onMouseDown={(e) => e.stopPropagation()}
          onClick={handleQuickInsert}
          title={`一键添加「${cleanLabel}」到画布`}
          className="inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded-full bg-[#0071e3]/10 text-[#0071e3] opacity-0 transition-all duration-150 hover:bg-[#0071e3] hover:text-white active:scale-90 group-hover:opacity-100 focus:opacity-100"
        >
          <Plus className="h-3.5 w-3.5" strokeWidth={2.2} />
        </button>
        <GripVertical
          className="h-3.5 w-3.5 text-[#c7c7cc] transition-colors group-hover:text-[#86868b]"
          strokeWidth={1.8}
        />
      </div>
    </div>
  );
};

type QuickFilterId = 'all' | 'external' | 'custom' | 'promo' | 'commerce' | 'conversion';

const FILTER_CHIPS: Array<{ id: QuickFilterId; label: string }> = [
  { id: 'all', label: '全部' },
  { id: 'external', label: '组件库' },
  { id: 'custom', label: '定制' },
  { id: 'promo', label: '营销' },
  { id: 'commerce', label: '商品' },
  { id: 'conversion', label: '转化' },
];

export const StudioNavigator: React.FC = () => {
  const {
    customBricks,
    blockCount,
    activeNavigatorTab,
    onActiveNavigatorTabChange,
    onOpenBrickWorkbench,
    onOpenExternalPackages,
    blockSearchFocusSignal,
  } = useStudioContext();

  const config = usePuckNav((s) => s.config);
  const [searchQuery, setSearchQuery] = useState('');
  const [activeFilter, setActiveFilter] = useState<QuickFilterId>('all');
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (blockSearchFocusSignal === 0) return;
    onActiveNavigatorTabChange('blocks');
    window.requestAnimationFrame(() => {
      searchInputRef.current?.focus();
      searchInputRef.current?.select();
    });
  }, [blockSearchFocusSignal, onActiveNavigatorTabChange]);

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

  const tabs: Array<{ id: StudioNavigatorTab; label: string; icon: React.ReactNode; badge?: number }> = [
    { id: 'blocks', label: '积木', icon: <LayoutGrid className="h-3.5 w-3.5 shrink-0" strokeWidth={1.9} /> },
    {
      id: 'outline',
      label: '大纲',
      icon: <ListTree className="h-3.5 w-3.5 shrink-0" strokeWidth={1.9} />,
      badge: blockCount,
    },
    { id: 'ai', label: 'AI 助手', icon: <Sparkles className="h-3.5 w-3.5 shrink-0" strokeWidth={1.9} /> },
  ];

  return (
    <div className="flex h-full min-h-0 flex-col bg-[#f5f5f7] text-[#1d1d1f]">
      {/* Sticky Apple Segmented Navigator Switcher */}
      <div className="shrink-0 border-b border-black/[0.07] px-2.5 py-2.5">
        <div
          className="grid grid-cols-3 rounded-[10px] bg-black/[0.055] p-[3px]"
          role="tablist"
          aria-label="工作台左侧导航"
        >
          {tabs.map((tab) => {
            const active = activeNavigatorTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => onActiveNavigatorTabChange(tab.id)}
                className={`inline-flex cursor-pointer items-center justify-center gap-1 whitespace-nowrap rounded-[7px] px-1.5 py-1.5 text-[11.5px] transition-all duration-150 ${
                  active
                    ? 'bg-white font-semibold text-[#1d1d1f] shadow-[0_1px_3px_rgba(0,0,0,0.1),0_0_0_0.5px_rgba(0,0,0,0.04)]'
                    : 'font-medium text-[#6e6e73] hover:text-[#1d1d1f]'
                }`}
              >
                <span className={active && tab.id === 'ai' ? 'text-[#0071e3]' : ''}>{tab.icon}</span>
                <span>{tab.label}</span>
                {typeof tab.badge === 'number' && tab.badge > 0 && (
                  <span
                    className={`rounded-full px-1 text-[9.5px] font-semibold tabular-nums leading-[14px] ${
                      active ? 'bg-[#0071e3]/10 text-[#0071e3]' : 'bg-black/[0.06] text-[#6e6e73]'
                    }`}
                  >
                    {tab.badge}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* Tab 1: Block Library with Spotlight Search & Quick Filters */}
      {activeNavigatorTab === 'blocks' && (
        <div className="flex min-h-0 flex-1 flex-col">
          {/* Spotlight Search + Category Pills */}
          <div className="shrink-0 space-y-2 border-b border-black/[0.06] px-3 py-2.5">
            <div className="flex items-center gap-2 rounded-[10px] bg-black/[0.055] px-2.5 py-1.5 transition focus-within:bg-white focus-within:shadow-[0_0_0_3px_rgba(0,113,227,0.18)] focus-within:ring-1 focus-within:ring-[#0071e3]">
              <Search className="h-3.5 w-3.5 shrink-0 text-[#86868b]" strokeWidth={2} />
              <input
                ref={searchInputRef}
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="搜索积木或营销功能…"
                className="min-w-0 flex-1 bg-transparent text-[12px] text-[#1d1d1f] placeholder-[#86868b] outline-none"
              />
              {searchQuery ? (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  className="inline-flex h-4 w-4 shrink-0 cursor-pointer items-center justify-center rounded-full bg-black/[0.12] text-[#1d1d1f] hover:bg-black/[0.2]"
                  title="清空搜索"
                >
                  <X className="h-2.5 w-2.5" />
                </button>
              ) : (
                <kbd className="hidden shrink-0 rounded bg-white/80 px-1.5 py-0.5 text-[10px] font-medium text-[#86868b] shadow-[0_0.5px_1px_rgba(0,0,0,0.08)] sm:inline">
                  ⌘K
                </kbd>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-1">
              {FILTER_CHIPS.filter((c) => {
                if (c.id === 'external') return customBricks.some((b) => isExternalCustomBrick(b));
                if (c.id === 'custom') return customBricks.some((b) => !isExternalCustomBrick(b));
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
                        ? 'bg-[#1d1d1f] text-white shadow-[0_1px_2px_rgba(0,0,0,0.12)]'
                        : 'bg-white/85 text-[#6e6e73] ring-1 ring-black/[0.06] hover:bg-white hover:text-[#1d1d1f]'
                    }`}
                  >
                    {chip.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Scrollable Component Library */}
          <div className="min-h-0 flex-1 overflow-y-auto px-3 py-2.5">
            {isFiltered ? (
              filteredEntries.length === 0 ? (
                <div className="mt-6 rounded-2xl bg-white p-5 text-center ring-1 ring-black/[0.06]">
                  <p className="text-[12.5px] font-semibold text-[#1d1d1f]">没有找到匹配积木</p>
                  <p className="mt-1 text-[11px] leading-relaxed text-[#86868b]">
                    可以换个关键词，或直接进入组件工坊定制一个专属积木。
                  </p>
                  <div className="mt-3 flex items-center justify-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setSearchQuery('');
                        setActiveFilter('all');
                      }}
                      className="cursor-pointer rounded-lg bg-black/[0.055] px-2.5 py-1 text-[11px] font-medium text-[#1d1d1f] hover:bg-black/[0.1]"
                    >
                      重置筛选
                    </button>
                    <button
                      type="button"
                      onClick={onOpenBrickWorkbench}
                      className="cursor-pointer rounded-lg bg-[#0071e3] px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-[#0077ed]"
                    >
                      去定制
                    </button>
                  </div>
                </div>
              ) : (
                <div className="space-y-1.5">
                  <div className="px-1 text-[11px] font-medium text-[#86868b]">
                    匹配到 {filteredEntries.length} 个积木（拖拽或点击 + 添加）
                  </div>
                  <Drawer>
                    {filteredEntries.map((entry) => (
                      <Drawer.Item key={entry.name} name={entry.name} label={entry.label}>
                        {({ children, name }) => <StudioDrawerItem name={name}>{children}</StudioDrawerItem>}
                      </Drawer.Item>
                    ))}
                  </Drawer>
                </div>
              )
            ) : (
              <Puck.Components />
            )}
          </div>

          {/* Footer Entries: External UI Library Pool + Custom Brick Workbench */}
          <div className="grid shrink-0 grid-cols-2 gap-2 border-t border-black/[0.07] bg-[#f5f5f7]/90 px-3 py-2.5">
            <button
              type="button"
              onClick={onOpenExternalPackages}
              className="flex cursor-pointer items-center justify-center gap-1.5 rounded-xl bg-white px-2.5 py-2 text-[11.5px] font-semibold text-[#1d1d1f] shadow-[0_1px_2px_rgba(0,0,0,0.04)] ring-1 ring-black/[0.07] transition hover:ring-[#0d9488]/45 active:scale-[0.98]"
            >
              <span className="inline-flex h-5 w-5 items-center justify-center rounded-md bg-[#0d9488]/12 text-[#0d9488]">
                <PackagePlus className="h-3.5 w-3.5" />
              </span>
              <span>引入组件库</span>
            </button>

            <button
              type="button"
              onClick={onOpenBrickWorkbench}
              className="flex cursor-pointer items-center justify-center gap-1.5 rounded-xl bg-white px-2.5 py-2 text-[11.5px] font-semibold text-[#1d1d1f] shadow-[0_1px_2px_rgba(0,0,0,0.04)] ring-1 ring-black/[0.07] transition hover:ring-[#0071e3]/45 active:scale-[0.98]"
            >
              <span className="inline-flex h-5 w-5 items-center justify-center rounded-md bg-[#0071e3]/12 text-[#0071e3]">
                <Layers className="h-3.5 w-3.5" />
              </span>
              <span>定制积木</span>
            </button>
          </div>
        </div>
      )}

      {/* Tab 2: Page Outline Layer Tree */}
      {activeNavigatorTab === 'outline' && (
        <div className="flex min-h-0 flex-1 flex-col">
          <div className="flex shrink-0 items-center justify-between border-b border-black/[0.06] px-3.5 py-2 text-[11px] text-[#86868b]">
            <span className="font-medium text-[#6e6e73]">页面图层结构</span>
            <span className="tabular-nums">拖拽可调整顺序</span>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto px-1 py-1">
            <Puck.Outline />
          </div>
        </div>
      )}

      {/* Tab 3: AI Workflow & Conversational Copilot (kept mounted to preserve chat history, undo snapshots, and form drafts) */}
      <div
        className={activeNavigatorTab === 'ai' ? 'min-h-0 flex-1 overflow-hidden' : 'hidden'}
        aria-hidden={activeNavigatorTab !== 'ai'}
      >
        <AgentChatPanel />
      </div>
    </div>
  );
};
