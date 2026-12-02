import React, { useMemo, useRef, useState } from 'react';
import { createUsePuck } from '@puckeditor/core';
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  ChevronDown,
  Copy,
  Database,
  GitBranch,
  Monitor,
  Palette,
  Smartphone,
  Sparkles,
  Trash2,
  Upload,
} from 'lucide-react';
import {
  createDefaultBrickApiBinding,
  extractSiteRouteEdges,
  generateSafeThemeFromSeed,
  hasActiveStyleConfig,
  matchesBlockTarget,
  pageDocumentToPuckData,
  puckDataToPageDocument,
  THEME_PRESETS,
  type BrandThemeTokens,
  type BrickApiBinding,
  type BrickStyleConfig,
  type PuckCompatibleData,
  type ThemePresetId,
} from '@brick/spec';
import { extractBrandSeedColor, readFileAsOptimizedDataUrl } from '../brand/colorExtractor.js';
import { useStudioContext } from '../canvas/StudioContext.js';
import { BlockStyleEditor } from './BlockStyleEditor.js';
import { FieldApiBinder } from './FieldApiBinder.js';

const usePuckInspector = createUsePuck();

const APPLE_ACCENT_SWATCHES = ['#0071E3', '#1D1D1F', '#1B7F3A', '#D70015', '#5856D6', '#C96A00'];
const COMPONENT_APPEARANCE_KEYS = new Set([
  'direction',
  'type',
  'size',
  'variant',
  'shape',
  'labelPlacement',
  'lineless',
  'bordered',
  'ghost',
  'columns',
  'ratio',
  'gapPx',
  'mediaPosition',
  'surfaceVariant',
  'align',
  'justify',
  'vertical',
  'className',
]);
const STYLE_FIELD_KEYS = new Set([
  'buttonBgColor',
  'buttonTextColor',
  'numberColor',
  'visibility',
  'styleConfig',
  ...COMPONENT_APPEARANCE_KEYS,
]);
const ROUTING_FIELD_KEYS = new Set([
  'ctaText',
  'ctaUrl',
  'secondaryCtaText',
  'secondaryCtaUrl',
  'links',
  'navItems',
  'linkUrl',
  'buyUrl',
  'url',
  'href',
  'webhookUrl',
]);
const SECONDARY_CONTENT_KEYS = new Set([
  'highlightText',
  'endedText',
  'successMessage',
  'supportTitle',
  'supportNote',
  'originalPriceText',
  'badgeText',
]);

type InspectorTab = 'content' | 'routing' | 'style' | 'data';

const InspectorSection: React.FC<{
  title: string;
  badge?: string | number;
  defaultOpen?: boolean;
  children: React.ReactNode;
}> = ({ title, badge, defaultOpen = true, children }) => {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <div className="border-b border-black/[0.06] last:border-b-0">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="flex w-full cursor-pointer items-center justify-between gap-2 bg-white/45 px-3.5 py-2 text-left transition hover:bg-white/75"
      >
        <span className="flex items-center gap-1.5 text-[11.5px] font-semibold text-[#3a3a3c]">
          <span>{title}</span>
          {badge !== undefined && (
            <span className="rounded-full bg-black/[0.055] px-1.5 py-[0.5px] text-[10px] font-semibold tabular-nums text-[#6e6e73]">
              {badge}
            </span>
          )}
        </span>
        <ChevronDown
          className={`h-3.5 w-3.5 text-[#86868b] transition-transform duration-150 ${
            open ? 'rotate-180' : ''
          }`}
        />
      </button>
      {open && <div>{children}</div>}
    </div>
  );
};

/**
 * Apple Keynote-inspired Right Inspector (`overrides.fields`):
 * - Selected Component: clean 4-tab segmented bar (`文案` | `路由` | `样式` | `数据`) with
 *   collapsible inner groups so 1280px laptops never suffer endless scrolling.
 * - Page Root: concise Brand Appearance & API Status cards.
 */
export const StudioInspector: React.FC<{
  children: React.ReactNode;
  isLoading: boolean;
  itemSelector?: { index: number; zone?: string } | null;
  fields?: Partial<Record<string, React.ReactNode>>;
}> = ({ children, itemSelector, fields }) => {
  const {
    site,
    activePageId,
    brandTheme,
    onBrandThemeChange,
    uploadedAssets,
    merchantLinks,
    pageDataSource,
    liveApiResponse,
    customBricks,
    blockCount,
    componentBoundCount,
    onOpenApiConfig,
    onAskAiForSelection,
  } = useStudioContext();

  const dispatch = usePuckInspector((s) => s.dispatch);
  const appState = usePuckInspector((s) => s.appState);
  const config = usePuckInspector((s) => s.config);
  const selectedItem = usePuckInspector((s) => s.selectedItem);
  const logoInputRef = useRef<HTMLInputElement | null>(null);

  const [activeTab, setActiveTab] = useState<InspectorTab>('content');

  const siteRouteEdges = useMemo(() => extractSiteRouteEdges(site), [site]);

  const rootContent = appState.data.content ?? [];
  const activeZone = itemSelector?.zone || 'root:default-zone';
  const isRootZone = activeZone === 'root:default-zone';
  const selectedIndex = itemSelector?.index ?? -1;
  const canMoveUp = Boolean(selectedItem && isRootZone && selectedIndex > 0);
  const canMoveDown = Boolean(
    selectedItem && isRootZone && selectedIndex >= 0 && selectedIndex < rootContent.length - 1,
  );

  const componentBinding = useMemo<BrickApiBinding>(
    () => ({
      ...createDefaultBrickApiBinding(),
      ...((selectedItem?.props as any)?.apiBinding as Partial<BrickApiBinding> | undefined),
    }),
    [selectedItem?.props],
  );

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

  const handleMove = (delta: -1 | 1) => {
    if (!itemSelector || !isRootZone) return;
    const target = selectedIndex + delta;
    if (target < 0 || target >= rootContent.length) return;
    dispatch({
      type: 'reorder',
      sourceIndex: selectedIndex,
      destinationIndex: target,
      destinationZone: activeZone,
    });
    dispatch({
      type: 'setUi',
      ui: { itemSelector: { index: target, zone: activeZone } },
    });
  };

  const handleDuplicate = () => {
    if (!itemSelector) return;
    dispatch({
      type: 'duplicate',
      sourceIndex: itemSelector.index,
      sourceZone: activeZone,
    });
  };

  const handleRemove = () => {
    if (!itemSelector) return;
    dispatch({
      type: 'remove',
      index: itemSelector.index,
      zone: activeZone,
    });
    dispatch({
      type: 'setUi',
      ui: { itemSelector: null },
    });
  };

  const updateSelectedProps = (patch: Record<string, unknown>) => {
    if (!selectedItem || !itemSelector) return;
    dispatch({
      type: 'replace',
      destinationIndex: itemSelector.index,
      destinationZone: activeZone,
      data: {
        ...selectedItem,
        props: {
          ...(selectedItem.props as Record<string, unknown>),
          ...patch,
        },
      } as any,
    });
  };

  if (selectedItem) {
    const compType = String(selectedItem.type);
    const compId = String((selectedItem.props as any)?.id ?? compType);
    const compConfig = (config.components as Record<string, any>)?.[compType];
    const brickLabel = String(compConfig?.label ?? compType).replace(/\s*\[源码\]\s*$/, '');
    const fieldDefs = (compConfig?.fields ?? {}) as Record<string, { label?: string; type?: string }>;
    const currentVisibility = String((selectedItem.props as any)?.visibility ?? 'all');

    const entries = fields
      ? Object.entries(fields).filter(([, node]) => node !== undefined && node !== null)
      : [];

    const routingEntries = entries.filter(([key]) => ROUTING_FIELD_KEYS.has(key));
    const navRoutingEntries = routingEntries.filter(([key]) => key !== 'webhookUrl');
    const webhookRoutingEntries = routingEntries.filter(([key]) => key === 'webhookUrl');

    const allContentEntries = entries.filter(
      ([key]) => key !== 'apiBinding' && !STYLE_FIELD_KEYS.has(key) && !ROUTING_FIELD_KEYS.has(key),
    );
    const primaryContentEntries = allContentEntries.filter(([key]) => !SECONDARY_CONTENT_KEYS.has(key));
    const secondaryContentEntries = allContentEntries.filter(([key]) => SECONDARY_CONTENT_KEYS.has(key));
    const appearanceEntries = entries.filter(
      ([key]) => COMPONENT_APPEARANCE_KEYS.has(key) && key !== 'className',
    );
    const classNameEntry = entries.find(([key]) => key === 'className');
    const colorEntries = entries.filter(
      ([key]) => key === 'buttonBgColor' || key === 'buttonTextColor' || key === 'numberColor',
    );
    const currentStyleConfig = ((selectedItem.props as any)?.styleConfig ?? undefined) as
      | Partial<BrickStyleConfig>
      | undefined;
    const styleCustomized = hasActiveStyleConfig(currentStyleConfig);
    const apiBindingNode = fields?.apiBinding ?? null;

    const blockRouteEdges = siteRouteEdges.filter(
      (e) => e.sourcePageId === activePageId && e.blockId === compId,
    );
    const hasBrokenBlockRoute = blockRouteEdges.some((e) => e.broken);
    const routeCount = blockRouteEdges.length || routingEntries.length;

    const renderBindableEntry = (key: string, node: React.ReactNode) => {
      const def = fieldDefs[key];
      const propLabel = def?.label || key;
      const isArrayField = def?.type === 'array';
      const pageLevelBinding =
        pageDataSource.fieldBindings.find(
          (b) => b.propPath === key && matchesBlockTarget(b.targetBlock, compId, compType),
        ) ?? null;

      return (
        <FieldApiBinder
          key={key}
          propKey={key}
          propLabel={propLabel}
          isArrayField={isArrayField}
          brickType={compType}
          brickLabel={brickLabel}
          componentBinding={componentBinding}
          pageDataSource={pageDataSource}
          pageApiResponse={liveApiResponse}
          pageLevelBinding={pageLevelBinding}
          onUpdateBinding={(next) => updateSelectedProps({ apiBinding: next })}
          onOpenPageApiModal={onOpenApiConfig}
        >
          {node}
        </FieldApiBinder>
      );
    };

    const boundCount = componentBinding.enabled ? componentBinding.propMappings.length : 0;

    return (
      <div className="brick-grouped-inspector flex flex-col pb-6">
        {/* Sticky Quick Strip & 4-Group Segmented Bar */}
        <div className="sticky top-0 z-10 border-b border-black/[0.06] bg-white/75 backdrop-blur-xl">
          <div className="flex items-center justify-between gap-2 border-b border-black/[0.05] px-3.5 py-2">
            <button
              type="button"
              onClick={onAskAiForSelection}
              className="inline-flex shrink-0 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-lg bg-[#0071e3]/10 px-2.5 py-1 text-[11.5px] font-semibold text-[#0071e3] transition hover:bg-[#0071e3]/16 active:scale-[0.97]"
            >
              <Sparkles className="h-3.5 w-3.5 shrink-0" />
              <span>AI 微调</span>
            </button>

            <div className="flex shrink-0 items-center gap-0.5">
              {isRootZone && (
                <>
                  <button
                    type="button"
                    disabled={!canMoveUp}
                    onClick={() => handleMove(-1)}
                    aria-label="上移区块"
                    title="上移区块 (⌥↑)"
                    className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-md text-[#6e6e73] transition hover:bg-black/[0.06] hover:text-[#1d1d1f] disabled:cursor-default disabled:opacity-30"
                  >
                    <ArrowUp className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    disabled={!canMoveDown}
                    onClick={() => handleMove(1)}
                    aria-label="下移区块"
                    title="下移区块 (⌥↓)"
                    className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-md text-[#6e6e73] transition hover:bg-black/[0.06] hover:text-[#1d1d1f] disabled:cursor-default disabled:opacity-30"
                  >
                    <ArrowDown className="h-3.5 w-3.5" />
                  </button>
                </>
              )}
              <button
                type="button"
                onClick={handleDuplicate}
                aria-label="复制此区块"
                title="复制此区块 (⌘D)"
                className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-md text-[#6e6e73] transition hover:bg-black/[0.06] hover:text-[#1d1d1f]"
              >
                <Copy className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={handleRemove}
                aria-label="删除此区块"
                title="删除此区块 (⌫)"
                className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-md text-[#6e6e73] transition hover:bg-[#ff3b30]/10 hover:text-[#ff3b30]"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>

          {entries.length > 0 && (
            <div className="px-3 py-2">
              <div
                className="grid grid-cols-4 rounded-[9px] bg-black/[0.055] p-[2px]"
                role="tablist"
                aria-label="组件属性四大分组：内容文案、跳转路由、样式排版、动态数据"
              >
                {[
                  { id: 'content' as const, label: '文案', title: '内容文案与素材' },
                  { id: 'routing' as const, label: '路由', title: '跳转路由与按钮交互' },
                  { id: 'style' as const, label: '样式', title: '样式排版与显示设备' },
                  { id: 'data' as const, label: '数据', title: '动态数据与 API 绑定', badge: boundCount },
                ].map((tab) => {
                  const active = activeTab === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      role="tab"
                      title={tab.title}
                      aria-selected={active}
                      onClick={() => setActiveTab(tab.id)}
                      className={`inline-flex cursor-pointer items-center justify-center gap-1 whitespace-nowrap rounded-[7px] py-1.5 text-[11.5px] transition ${
                        active
                          ? 'bg-white font-semibold text-[#1d1d1f] shadow-[0_1px_2px_rgba(0,0,0,0.09)]'
                          : 'font-medium text-[#6e6e73] hover:text-[#1d1d1f]'
                      }`}
                    >
                      <span>{tab.label}</span>
                      {tab.id === 'routing' && hasBrokenBlockRoute && (
                        <span
                          className="h-1.5 w-1.5 rounded-full bg-amber-500"
                          title="存在失效路由"
                        />
                      )}
                      {tab.id === 'routing' && !hasBrokenBlockRoute && blockRouteEdges.length > 0 && (
                        <span className="h-1.5 w-1.5 rounded-full bg-[#0071e3]" />
                      )}
                      {tab.id === 'style' && styleCustomized && (
                        <span className="h-1.5 w-1.5 rounded-full bg-[#0071e3]" />
                      )}
                      {tab.id === 'data' && componentBinding.enabled && (
                        <span className="inline-flex items-center gap-0.5 rounded-full bg-[#34c759]/15 px-1 text-[9.5px] font-semibold tabular-nums text-[#1b7f3a]">
                          {tab.badge && tab.badge > 0 ? tab.badge : '开'}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {entries.length === 0 ? (
          children
        ) : activeTab === 'content' ? (
          <div>
            <InspectorSection
              title="内容文案与素材"
              badge={
                primaryContentEntries.length > 0
                  ? primaryContentEntries.length
                  : allContentEntries.length
              }
              defaultOpen
            >
              {(primaryContentEntries.length > 0 ? primaryContentEntries : allContentEntries).map(
                ([k, node]) => renderBindableEntry(k, node),
              )}
            </InspectorSection>

            {primaryContentEntries.length > 0 && secondaryContentEntries.length > 0 && (
              <InspectorSection
                title="辅助文案与角标说明"
                badge={secondaryContentEntries.length}
                defaultOpen={false}
              >
                {secondaryContentEntries.map(([k, node]) => renderBindableEntry(k, node))}
              </InspectorSection>
            )}
          </div>
        ) : activeTab === 'routing' ? (
          <div>
            {hasBrokenBlockRoute && (
              <div className="m-3 flex items-start gap-2 rounded-xl bg-amber-50/90 p-3 text-[11px] text-amber-900 ring-1 ring-amber-300/70">
                <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-600" />
                <div>
                  <div className="font-semibold">检测到失效页面路由</div>
                  <p className="mt-0.5 text-[10.5px] opacity-90">
                    当前区块中有按钮指向已删除的页面，请在下方「选目标」中重新绑定目标页或锚点。
                  </p>
                </div>
              </div>
            )}

            {navRoutingEntries.length > 0 && (
              <InspectorSection
                title="按钮跳转与站内路由"
                badge={navRoutingEntries.length}
                defaultOpen
              >
                {navRoutingEntries.map(([k, node]) => renderBindableEntry(k, node))}
              </InspectorSection>
            )}

            {webhookRoutingEntries.length > 0 && (
              <InspectorSection
                title="表单提交与外部回调"
                badge={webhookRoutingEntries.length}
                defaultOpen
              >
                {webhookRoutingEntries.map(([k, node]) => renderBindableEntry(k, node))}
              </InspectorSection>
            )}

            {blockRouteEdges.length > 0 && (
              <InspectorSection
                title="已识别的跨页路由连线"
                badge={blockRouteEdges.length}
                defaultOpen
              >
                <div className="space-y-1.5 px-3.5 py-2.5">
                  {blockRouteEdges.map((edge) => {
                    const targetPage = site.pages.find((p) => p.id === edge.targetPageId);
                    return (
                      <div
                        key={edge.id}
                        className={`flex items-center justify-between gap-2 rounded-xl px-2.5 py-2 text-[11px] ring-1 ${
                          edge.broken
                            ? 'bg-amber-50/80 text-amber-900 ring-amber-300/70'
                            : 'bg-white/80 text-[#1d1d1f] ring-black/[0.06]'
                        }`}
                      >
                        <span className="inline-flex min-w-0 items-center gap-1.5">
                          <GitBranch
                            className={`h-3 w-3 shrink-0 ${edge.broken ? 'text-amber-600' : 'text-[#0071e3]'}`}
                          />
                          <span className="truncate font-semibold">「{edge.label}」</span>
                        </span>
                        <span className="shrink-0 font-mono text-[10px]">
                          {edge.broken
                            ? '目标页已删除'
                            : `→ ${targetPage?.title ?? edge.targetPageId} (${targetPage?.slug ?? ''})`}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </InspectorSection>
            )}

            {routingEntries.length === 0 && (
              <div className="m-3.5 rounded-xl bg-white/80 p-4 text-center text-[11.5px] leading-relaxed text-[#6e6e73] ring-1 ring-black/[0.06]">
                {routeCount > 0 ? (
                  <>
                    此区块的按钮路由配置嵌套在列表条目（如商品卡片或套餐方案）中，请切换至{' '}
                    <button
                      type="button"
                      onClick={() => setActiveTab('content')}
                      className="cursor-pointer font-semibold text-[#0071e3] underline-offset-2 hover:underline"
                    >
                      文案
                    </button>{' '}
                    分组展开条目后使用「选目标」设置跳转页。
                  </>
                ) : (
                  '当前区块不包含独立跳转按钮或外部回调地址。'
                )}
              </div>
            )}
          </div>
        ) : activeTab === 'style' ? (
          <div>
            {appearanceEntries.length > 0 && (
              <InspectorSection
                title="组件形态与排版"
                badge={appearanceEntries.length}
                defaultOpen
              >
                {appearanceEntries.map(([k, node]) => renderBindableEntry(k, node))}
              </InspectorSection>
            )}

            <InspectorSection title="容器卡片与边距" defaultOpen>
              <BlockStyleEditor
                value={currentStyleConfig}
                onChange={(next) => updateSelectedProps({ styleConfig: next })}
              />
            </InspectorSection>

            <InspectorSection
              title="配色覆盖与显示设备"
              defaultOpen={colorEntries.length > 0 || currentVisibility !== 'all'}
            >
              {colorEntries.length > 0 && (
                <div>{colorEntries.map(([k, node]) => renderBindableEntry(k, node))}</div>
              )}

              <div className="border-t border-black/[0.05] px-4 py-3 first:border-t-0">
                <div className="mb-2 text-[11.5px] font-semibold text-[#3a3a3c]">显示设备</div>
                <div className="grid grid-cols-3 rounded-[9px] bg-black/[0.055] p-[2px]">
                  {[
                    { value: 'all', label: '全端' },
                    { value: 'h5-only', label: '仅手机', icon: <Smartphone className="h-3 w-3" /> },
                    { value: 'pc-only', label: '仅桌面', icon: <Monitor className="h-3 w-3" /> },
                  ].map((opt) => {
                    const active = currentVisibility === opt.value;
                    return (
                      <button
                        key={opt.value}
                        type="button"
                        onClick={() => updateSelectedProps({ visibility: opt.value })}
                        className={`inline-flex cursor-pointer items-center justify-center gap-1 whitespace-nowrap rounded-[7px] py-1.5 text-[11.5px] transition ${
                          active
                            ? 'bg-white font-semibold text-[#1d1d1f] shadow-[0_1px_2px_rgba(0,0,0,0.09)]'
                            : 'font-medium text-[#6e6e73] hover:text-[#1d1d1f]'
                        }`}
                      >
                        {opt.icon}
                        <span>{opt.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {classNameEntry && (
                <div className="border-t border-black/[0.05]">
                  {renderBindableEntry(classNameEntry[0], classNameEntry[1])}
                </div>
              )}
            </InspectorSection>
          </div>
        ) : (
          <div className="brick-plain-field px-3.5 py-3">
            {apiBindingNode ?? (
              <div className="rounded-xl bg-white/80 p-4 text-center text-xs text-[#86868b] ring-1 ring-black/[0.06]">
                当前组件暂不支持独立 API 绑定
              </div>
            )}
          </div>
        )}
      </div>
    );
  }

  // Page (Root) Inspector — Clean, concise Apple System Settings cards
  const apiActive = pageDataSource.enabled || componentBoundCount > 0;

  return (
    <div className="flex flex-col pb-6">
      {children}

      {/* Brand & Appearance */}
      <div className="space-y-2.5 border-t border-black/[0.07] px-4 pt-4">
        <div className="flex items-center justify-between">
          <span className="inline-flex items-center gap-1.5 text-[11.5px] font-semibold text-[#3a3a3c]">
            <Palette className="h-3.5 w-3.5 text-[#86868b]" />
            <span>品牌与外观</span>
          </span>
          <span className="font-mono text-[10.5px] tabular-nums text-[#86868b]">
            {brandTheme.primaryColor}
          </span>
        </div>

        <div className="space-y-3 rounded-xl bg-white p-3 shadow-[0_1px_2px_rgba(0,0,0,0.03)] ring-1 ring-black/[0.07]">
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => logoInputRef.current?.click()}
              title="上传品牌 Logo，自动取色换肤"
              className="group relative flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center overflow-hidden rounded-[9px] bg-[#f5f5f7] ring-1 ring-black/[0.08] transition hover:ring-[#0071e3]"
            >
              {brandTheme.logoUrl ? (
                <img src={brandTheme.logoUrl} alt="Logo" className="h-full w-full object-contain p-1" />
              ) : (
                <Upload className="h-3.5 w-3.5 text-[#6e6e73] transition group-hover:text-[#0071e3]" />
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
              className="min-w-0 flex-1 rounded-lg border border-black/[0.1] bg-[#f5f5f7]/60 px-2.5 py-1.5 text-[12.5px] font-semibold text-[#1d1d1f] outline-none transition focus:border-[#0071e3] focus:bg-white"
            />
          </div>

          <div className="flex items-center gap-2">
            <label
              className="relative flex h-5 w-5 shrink-0 cursor-pointer items-center justify-center overflow-hidden rounded-full ring-1 ring-black/[0.15]"
              style={{ backgroundColor: brandTheme.seedHex }}
              title="自定义品牌色"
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
                    title={hex}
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
                    <span className="h-full w-1/2" style={{ backgroundColor: preset.surfaceColor }} />
                    <span className="h-full w-1/2" style={{ backgroundColor: preset.defaultSeed }} />
                  </span>
                  <span
                    className={`min-w-0 flex-1 whitespace-nowrap text-[11.5px] ${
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
      </div>

      {/* Data Source Compact Card */}
      <div className="mt-3.5 px-4">
        <div className="flex items-center justify-between gap-2.5 rounded-xl bg-white p-3 shadow-[0_1px_2px_rgba(0,0,0,0.03)] ring-1 ring-black/[0.07]">
          <div className="flex min-w-0 items-center gap-2">
            <Database className="h-3.5 w-3.5 shrink-0 text-[#86868b]" />
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 text-[12px] font-semibold text-[#1d1d1f]">
                <span className={`h-1.5 w-1.5 rounded-full ${apiActive ? 'bg-[#34c759]' : 'bg-[#c7c7cc]'}`} />
                <span>{apiActive ? 'API 数据已连接' : '页面数据源'}</span>
              </div>
              <p className="truncate text-[10.5px] text-[#86868b]">
                {pageDataSource.enabled && pageDataSource.endpoint
                  ? pageDataSource.endpoint
                  : `${blockCount} 区块 · ${customBricks.length} 定制 · ${componentBoundCount} 已绑 API`}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onOpenApiConfig}
            className="shrink-0 cursor-pointer rounded-lg bg-[#f5f5f7] px-2.5 py-1 text-[11.5px] font-semibold text-[#0071e3] transition hover:bg-[#0071e3]/10"
          >
            配置
          </button>
        </div>
      </div>
    </div>
  );
};
