import React, { useMemo, useRef, useState } from 'react';
import { createUsePuck } from '@puckeditor/core';
import {
  ArrowDown,
  ArrowUp,
  ChevronDown,
  Copy,
  Database,
  Monitor,
  Palette,
  Smartphone,
  Sparkles,
  Trash2,
  Upload,
} from 'lucide-react';
import {
  createDefaultBrickApiBinding,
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
const SECONDARY_CONTENT_KEYS = new Set([
  'ctaUrl',
  'secondaryCtaText',
  'secondaryCtaUrl',
  'highlightText',
  'endedText',
  'webhookUrl',
  'successMessage',
  'supportTitle',
  'supportNote',
  'originalPriceText',
  'badgeText',
  'columns',
  'ratio',
]);

type InspectorTab = 'content' | 'style' | 'data';

/**
 * Apple Keynote-inspired Right Inspector (`overrides.fields`):
 * - Selected Component: clean 3-tab segmented bar (`内容` | `样式` | `数据`) eliminating endless scrolling.
 *   - `内容`: shows only primary fields up front; secondary links/notes tuck cleanly under `更多选项`.
 *   - `样式`: compact single-row color controls + 3-way segmented multi-device visibility (`全端 | 手机 | 桌面`).
 *   - `数据`: dedicated API connection, auto-mapping, and interaction rules.
 * - Page Root: concise Brand Appearance & API Status cards.
 */
export const StudioInspector: React.FC<{
  children: React.ReactNode;
  isLoading: boolean;
  itemSelector?: { index: number; zone?: string } | null;
  fields?: Partial<Record<string, React.ReactNode>>;
}> = ({ children, itemSelector, fields }) => {
  const {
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
  const [showMoreContent, setShowMoreContent] = useState(false);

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

    const allContentEntries = entries.filter(
      ([key]) => key !== 'apiBinding' && !STYLE_FIELD_KEYS.has(key),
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
        {/* Contextual Quick Strip */}
        <div className="flex items-center justify-between gap-2 border-b border-black/[0.06] bg-[#f5f5f7] px-3.5 py-2">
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
                  title="上移区块"
                  className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-md text-[#6e6e73] transition hover:bg-black/[0.06] hover:text-[#1d1d1f] disabled:cursor-default disabled:opacity-30"
                >
                  <ArrowUp className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  disabled={!canMoveDown}
                  onClick={() => handleMove(1)}
                  title="下移区块"
                  className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-md text-[#6e6e73] transition hover:bg-black/[0.06] hover:text-[#1d1d1f] disabled:cursor-default disabled:opacity-30"
                >
                  <ArrowDown className="h-3.5 w-3.5" />
                </button>
              </>
            )}
            <button
              type="button"
              onClick={handleDuplicate}
              title="复制此区块"
              className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-md text-[#6e6e73] transition hover:bg-black/[0.06] hover:text-[#1d1d1f]"
            >
              <Copy className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={handleRemove}
              title="删除此区块 (⌫)"
              className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-md text-[#6e6e73] transition hover:bg-[#ff3b30]/10 hover:text-[#ff3b30]"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        {/* Apple Keynote-style 3-Tab Segmented Inspector Switcher */}
        {entries.length > 0 && (
          <div className="border-b border-black/[0.06] bg-[#f5f5f7] px-3.5 py-2">
            <div
              className="grid grid-cols-3 rounded-[9px] bg-black/[0.055] p-[2px]"
              role="tablist"
              aria-label="组件属性分组"
            >
              {[
                { id: 'content' as const, label: '内容' },
                { id: 'style' as const, label: '样式' },
                { id: 'data' as const, label: '数据', badge: boundCount },
              ].map((tab) => {
                const active = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setActiveTab(tab.id)}
                    className={`inline-flex cursor-pointer items-center justify-center gap-1 whitespace-nowrap rounded-[7px] py-1.5 text-[12px] transition ${
                      active
                        ? 'bg-white font-semibold text-[#1d1d1f] shadow-[0_1px_2px_rgba(0,0,0,0.09)]'
                        : 'font-medium text-[#6e6e73] hover:text-[#1d1d1f]'
                    }`}
                  >
                    <span>{tab.label}</span>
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

        {entries.length === 0 ? (
          children
        ) : activeTab === 'content' ? (
          <div>
            {(primaryContentEntries.length > 0 ? primaryContentEntries : allContentEntries).map(
              ([k, node]) => renderBindableEntry(k, node),
            )}

            {primaryContentEntries.length > 0 && secondaryContentEntries.length > 0 && (
              <div className="border-t border-black/[0.06]">
                <button
                  type="button"
                  onClick={() => setShowMoreContent((v) => !v)}
                  className="flex w-full cursor-pointer items-center justify-between px-4 py-2.5 text-[11.5px] font-medium text-[#6e6e73] transition hover:bg-black/[0.025] hover:text-[#1d1d1f]"
                >
                  <span>更多配置 ({secondaryContentEntries.length})</span>
                  <ChevronDown
                    className={`h-3.5 w-3.5 text-[#86868b] transition-transform duration-150 ${
                      showMoreContent ? 'rotate-180' : ''
                    }`}
                  />
                </button>
                {showMoreContent && (
                  <div className="border-t border-black/[0.05]">
                    {secondaryContentEntries.map(([k, node]) => renderBindableEntry(k, node))}
                  </div>
                )}
              </div>
            )}
          </div>
        ) : activeTab === 'style' ? (
          <div>
            {/* 1. Component-Specific Visual / Layout Props (e.g. Steps direction/type/size/labelPlacement) */}
            {appearanceEntries.length > 0 && (
              <div className="border-b border-black/[0.06] bg-white/55">
                <div className="px-4 pt-3 pb-1 text-[11.5px] font-semibold text-[#3a3a3c]">
                  组件形态与排版
                </div>
                {appearanceEntries.map(([k, node]) => renderBindableEntry(k, node))}
              </div>
            )}

            {/* 2. Universal High-Freedom Container Style Workbench */}
            <BlockStyleEditor
              value={currentStyleConfig}
              onChange={(next) => updateSelectedProps({ styleConfig: next })}
            />

            {/* 3. Built-in Brick Button & Number Color Overrides */}
            {colorEntries.length > 0 && (
              <div className="border-t border-black/[0.06]">
                <div className="px-4 pt-3 pb-1 text-[11.5px] font-semibold text-[#3a3a3c]">
                  按钮与强调数字配色
                </div>
                {colorEntries.map(([k, node]) => renderBindableEntry(k, node))}
              </div>
            )}

            {/* 4. Multi-Device Visibility & Optional ClassName */}
            <div className="border-t border-black/[0.06] px-4 py-3">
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
              <div className="border-t border-black/[0.06]">
                {renderBindableEntry(classNameEntry[0], classNameEntry[1])}
              </div>
            )}
          </div>
        ) : (
          <div className="brick-plain-field px-3.5 py-3">
            {apiBindingNode ?? (
              <div className="rounded-xl bg-white p-4 text-center text-xs text-[#86868b] ring-1 ring-black/[0.06]">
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
