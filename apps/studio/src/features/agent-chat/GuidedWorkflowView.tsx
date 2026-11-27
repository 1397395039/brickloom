import React, { useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Check,
  ImagePlus,
  Link2,
  Loader2,
  Plus,
  Rocket,
  Sparkles,
  Trash2,
  Upload,
  Wand2,
} from 'lucide-react';
import { BRICK_CATALOG } from '@brick/bricks/catalog';
import {
  generateSafeThemeFromSeed,
  THEME_PRESETS,
  type BrandThemeTokens,
  type MerchantLink,
  type ThemePresetId,
  type UploadedAsset,
} from '@brick/spec';
import { extractBrandSeedColor, readFileAsOptimizedDataUrl } from '../brand/colorExtractor.js';
import { useStudioContext } from '../canvas/StudioContext.js';

const COLOR_SWATCHES = ['#0071E3', '#1D1D1F', '#1B7F3A', '#D70015', '#5856D6', '#C96A00'];

const CAMPAIGN_GOALS = [
  { id: '爆款卖货大促', label: '卖货大促' },
  { id: '新品发布预售', label: '新品预售' },
  { id: '品牌活动宣传', label: '活动宣传' },
  { id: '门店预约留资', label: '预约留资' },
];

interface GuidedWorkflowViewProps {
  onApplyThemeToCanvas: (nextTheme: BrandThemeTokens) => void;
  onStartBuild: (params: {
    prompt: string;
    campaignGoal: string;
    lockedBrickTypes: string[];
  }) => void;
  running: boolean;
}

export const GuidedWorkflowView: React.FC<GuidedWorkflowViewProps> = ({
  onApplyThemeToCanvas,
  onStartBuild,
  running,
}) => {
  const {
    brandTheme,
    onBrandThemeChange,
    uploadedAssets,
    onUploadedAssetsChange,
    merchantLinks,
    onMerchantLinksChange,
    customBricks,
    onOpenBrickWorkbench,
  } = useStudioContext();

  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [campaignGoal, setCampaignGoal] = useState(CAMPAIGN_GOALS[0]!.id);
  const [briefPrompt, setBriefPrompt] = useState('');

  // Asset & Link inline add controls
  const [imgUrlInput, setImgUrlInput] = useState('');
  const [imgNameInput, setImgNameInput] = useState('');
  const [linkLabelInput, setLinkLabelInput] = useState('');
  const [linkUrlInput, setLinkUrlInput] = useState('');
  const [linkKind, setLinkKind] = useState<MerchantLink['kind']>('buy');

  // Step 3: Component selection & ordering
  const [selectedBrickTypes, setSelectedBrickTypes] = useState<string[]>([
    'CountdownBar',
    'HeroPromo',
    'CouponStrip',
    'ProductShowcase',
    'FeatureBento',
    'LeadForm',
    'StickyBottomCta',
  ]);
  const [aiReasons, setAiReasons] = useState<Record<string, string>>({});
  const [recommending, setRecommending] = useState(false);

  const logoInputRef = useRef<HTMLInputElement | null>(null);
  const mediaInputRef = useRef<HTMLInputElement | null>(null);

  const allAvailableBricks = useMemo(() => {
    const builtins = BRICK_CATALOG.filter((b) => b.meta.category !== 'layout').map((b) => ({
      name: b.meta.name,
      label: b.meta.label,
      description: b.meta.description,
      isCustom: false,
    }));
    const customs = customBricks.map((c) => ({
      name: c.name,
      label: c.label,
      description: c.description,
      isCustom: true,
    }));
    return [...customs, ...builtins];
  }, [customBricks]);

  const brickLabelMap = useMemo(
    () => new Map(allAvailableBricks.map((b) => [b.name, b])),
    [allAvailableBricks],
  );

  const updateTheme = (partial: {
    seedHex?: string;
    preset?: ThemePresetId;
    brandName?: string;
    logoUrl?: string;
    modeOverride?: 'light' | 'dark';
  }) => {
    const next = generateSafeThemeFromSeed({
      seedHex: partial.seedHex ?? brandTheme.seedHex,
      preset: partial.preset ?? brandTheme.preset,
      brandName: partial.brandName ?? brandTheme.brandName,
      logoUrl: partial.logoUrl ?? brandTheme.logoUrl,
      modeOverride: partial.modeOverride,
    });
    onBrandThemeChange(next);
    onApplyThemeToCanvas(next);
  };

  const handleLogoFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const dataUrl = await readFileAsOptimizedDataUrl(file, 400);
    const extracted = await extractBrandSeedColor(dataUrl);
    updateTheme({ logoUrl: dataUrl, seedHex: extracted ?? brandTheme.seedHex });
    e.target.value = '';
  };

  const handleUploadMediaFiles = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []).slice(0, 4);
    if (files.length === 0) return;
    const next: UploadedAsset[] = [...uploadedAssets];
    for (const f of files) {
      const dataUrl = await readFileAsOptimizedDataUrl(f, 1100);
      next.push({
        id: `img-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        name: f.name,
        kind: 'product',
        sourceType: 'upload',
        dataUrl,
        description: '',
      });
    }
    onUploadedAssetsChange(next.slice(0, 8));
    e.target.value = '';
  };

  const handleAddImageUrl = () => {
    const url = imgUrlInput.trim();
    if (!url || !/^https?:\/\//i.test(url)) return;
    const next: UploadedAsset = {
      id: `url-${Date.now()}`,
      name: imgNameInput.trim() || '外链素材图',
      kind: 'product',
      sourceType: 'url',
      dataUrl: url,
      description: '外部图片链接',
    };
    onUploadedAssetsChange([...uploadedAssets, next].slice(0, 8));
    setImgUrlInput('');
    setImgNameInput('');
  };

  const handleAddLink = () => {
    const url = linkUrlInput.trim();
    if (!url) return;
    const label =
      linkLabelInput.trim() ||
      (linkKind === 'buy'
        ? '主购买链接'
        : linkKind === 'webhook'
          ? '留资通知 Webhook'
          : linkKind === 'coupon'
            ? '领券跳转链'
            : '活动官网链接');
    const next: MerchantLink = {
      id: `link-${Date.now()}`,
      label,
      kind: linkKind,
      url,
    };
    onMerchantLinksChange([...merchantLinks, next].slice(0, 8));
    setLinkLabelInput('');
    setLinkUrlInput('');
  };

  const handleAiRecommend = async () => {
    if (!briefPrompt.trim() || recommending) return;
    setRecommending(true);
    try {
      const res = await fetch('/api/agent/recommend-bricks', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          prompt: briefPrompt,
          campaignGoal,
          brandName: brandTheme.brandName,
        }),
      });
      if (res.ok) {
        const data = (await res.json()) as { recommended?: Array<{ type: string; reason: string }> };
        if (data.recommended && data.recommended.length > 0) {
          setSelectedBrickTypes(data.recommended.map((r) => r.type));
          const map: Record<string, string> = {};
          for (const item of data.recommended) map[item.type] = item.reason;
          setAiReasons(map);
        }
      }
    } finally {
      setRecommending(false);
    }
  };

  const toggleBrick = (name: string) => {
    setSelectedBrickTypes((prev) =>
      prev.includes(name) ? prev.filter((t) => t !== name) : [...prev, name],
    );
  };

  const moveSelectedBrick = (index: number, delta: -1 | 1) => {
    const target = index + delta;
    if (target < 0 || target >= selectedBrickTypes.length) return;
    const next = [...selectedBrickTypes];
    const [item] = next.splice(index, 1);
    if (item) next.splice(target, 0, item);
    setSelectedBrickTypes(next);
  };

  const handleLaunchBuild = () => {
    const finalPrompt =
      briefPrompt.trim() ||
      `为品牌「${brandTheme.brandName}」打造一个${campaignGoal}营销活动页面`;
    onStartBuild({
      prompt: finalPrompt,
      campaignGoal,
      lockedBrickTypes: selectedBrickTypes,
    });
  };

  return (
    <div className="flex h-full flex-col bg-[#f5f5f7] text-[#1d1d1f]">
      {/* Stepper Header */}
      <div className="border-b border-black/[0.06] px-3 py-2.5">
        <div className="grid grid-cols-3 gap-1">
          {[
            { num: 1 as const, label: '1. 品牌风格' },
            { num: 2 as const, label: '2. 需求素材' },
            { num: 3 as const, label: '3. 选定组件' },
          ].map((s) => {
            const active = step === s.num;
            const done = step > s.num;
            return (
              <button
                key={s.num}
                type="button"
                onClick={() => setStep(s.num)}
                className={`cursor-pointer rounded-lg px-2 py-1.5 text-center text-[11px] font-semibold transition ${
                  active
                    ? 'bg-[#1d1d1f] text-white shadow-[0_1px_2px_rgba(0,0,0,0.14)]'
                    : done
                      ? 'bg-[#0071e3]/12 text-[#0071e3]'
                      : 'bg-white/80 text-[#6e6e73] ring-1 ring-black/[0.05] hover:text-[#1d1d1f]'
                }`}
              >
                {s.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Step Body */}
      <div className="flex-1 space-y-4 overflow-y-auto px-3.5 py-3.5 text-xs">
        {step === 1 && (
          <>
            <div>
              <div className="mb-1.5 font-semibold text-[#0f1419]">品牌名称与 Logo</div>
              <div className="flex items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => logoInputRef.current?.click()}
                  className="flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center overflow-hidden rounded-lg border border-dashed border-[#cbd5e1] bg-[#f7f8fa] hover:border-[#0052ff]"
                  title="上传品牌 Logo 自动提取主色"
                >
                  {brandTheme.logoUrl ? (
                    <img src={brandTheme.logoUrl} alt="Logo" className="h-full w-full object-contain p-1" />
                  ) : (
                    <Upload className="h-4 w-4 text-[#525866]" />
                  )}
                </button>
                <input ref={logoInputRef} type="file" accept="image/*" className="hidden" onChange={handleLogoFile} />
                <div className="min-w-0 flex-1">
                  <input
                    value={brandTheme.brandName}
                    onChange={(e) => updateTheme({ brandName: e.target.value })}
                    placeholder="输入你的品牌或活动名"
                    className="w-full rounded-md border border-[#e5e7eb] bg-[#f7f8fa] px-2.5 py-1.5 text-xs font-semibold outline-none focus:border-[#0052ff] focus:bg-white"
                  />
                  <div className="mt-1 text-[10px] text-[#6b7280]">上传 Logo 自动识别色相并应用至画布</div>
                </div>
              </div>
            </div>

            <div>
              <div className="mb-1.5 flex items-center justify-between">
                <span className="font-semibold text-[#0f1419]">主题配色种子（OKLCH 对比度保护）</span>
                <span className="font-mono text-[10px] text-[#525866]">{brandTheme.primaryColor}</span>
              </div>
              <div className="flex items-center gap-2">
                <input
                  type="color"
                  value={brandTheme.seedHex}
                  onChange={(e) => updateTheme({ seedHex: e.target.value })}
                  className="h-7 w-8 cursor-pointer rounded border border-[#e5e7eb] bg-white p-0.5"
                />
                <div className="flex flex-1 flex-wrap gap-1.5">
                  {COLOR_SWATCHES.map((hex) => (
                    <button
                      key={hex}
                      type="button"
                      onClick={() => updateTheme({ seedHex: hex })}
                      className={`h-6 w-6 cursor-pointer rounded-full border-2 transition ${
                        brandTheme.seedHex.toUpperCase() === hex ? 'scale-110 border-[#0f1419]' : 'border-black/10'
                      }`}
                      style={{ backgroundColor: hex }}
                      title={hex}
                    />
                  ))}
                </div>
              </div>
            </div>

            <div>
              <div className="mb-1.5 font-semibold text-[#0f1419]">选择商业视觉风格</div>
              <div className="space-y-1.5">
                {Object.values(THEME_PRESETS).map((preset) => {
                  const active = brandTheme.preset === preset.id;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() =>
                        updateTheme({
                          preset: preset.id,
                          seedHex: brandTheme.logoUrl ? brandTheme.seedHex : preset.defaultSeed,
                          modeOverride: preset.mode,
                        })
                      }
                      className={`flex w-full cursor-pointer items-start gap-2.5 rounded-lg border p-2.5 text-left transition ${
                        active
                          ? 'border-[#0f1419] bg-[#f7f8fa]'
                          : 'border-[#e5e7eb] bg-white hover:border-[#9ca3af]'
                      }`}
                    >
                      <span className="mt-0.5 flex shrink-0 overflow-hidden rounded-full border border-black/15">
                        <span className="h-4 w-2" style={{ backgroundColor: preset.surfaceColor }} />
                        <span className="h-4 w-2" style={{ backgroundColor: preset.defaultSeed }} />
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-semibold text-[#0f1419]">{preset.label}</span>
                          {active && <Check className="h-3.5 w-3.5 text-[#0052ff]" />}
                        </div>
                        <p className="mt-0.5 text-[11px] leading-snug text-[#6b7280]">{preset.tagline}</p>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Live palette preview bar */}
            <div className="rounded-lg border border-[#e5e7eb] bg-[#fafbfc] p-2.5">
              <div className="mb-1.5 text-[10px] font-medium text-[#6b7280]">当前实时色板预览</div>
              <div className="grid grid-cols-4 gap-1.5">
                {[
                  { name: '主色', hex: brandTheme.primaryColor },
                  { name: '底色', hex: brandTheme.surfaceColor },
                  { name: '次底', hex: brandTheme.surfaceElevated },
                  { name: '文字', hex: brandTheme.textPrimary },
                ].map((c) => (
                  <div key={c.name} className="text-center">
                    <div
                      className="h-6 w-full rounded border border-black/10"
                      style={{ backgroundColor: c.hex }}
                    />
                    <div className="mt-1 text-[10px] text-[#525866]">{c.name}</div>
                  </div>
                ))}
              </div>
            </div>
          </>
        )}

        {step === 2 && (
          <>
            <div>
              <div className="mb-1.5 font-semibold text-[#0f1419]">核心营销目标</div>
              <div className="grid grid-cols-2 gap-1.5">
                {CAMPAIGN_GOALS.map((g) => (
                  <button
                    key={g.id}
                    type="button"
                    onClick={() => setCampaignGoal(g.id)}
                    className={`cursor-pointer rounded-md border px-2.5 py-1.5 text-xs font-medium transition ${
                      campaignGoal === g.id
                        ? 'border-[#0f1419] bg-[#0f1419] text-white'
                        : 'border-[#e5e7eb] bg-white text-[#0f1419] hover:border-[#9ca3af]'
                    }`}
                  >
                    {g.label}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <div className="mb-1.5 font-semibold text-[#0f1419]">整页活动需求描述</div>
              <textarea
                rows={4}
                value={briefPrompt}
                onChange={(e) => setBriefPrompt(e.target.value)}
                placeholder="说清楚你的产品卖点、活动优惠（如买一送一/立减50）、面向人群和希望用户做什么（下单/留资/领券）…"
                className="w-full resize-none rounded-lg border border-[#e5e7eb] bg-[#f7f8fa] p-2.5 text-xs leading-relaxed outline-none focus:border-[#0052ff] focus:bg-white"
              />
            </div>

            {/* Media Assets (Upload + External Image URL) */}
            <div className="space-y-2 rounded-lg border border-[#e5e7eb] bg-[#fafbfc] p-2.5">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-[#0f1419]">图片素材库 ({uploadedAssets.length}/8)</span>
                <button
                  type="button"
                  onClick={() => mediaInputRef.current?.click()}
                  className="inline-flex cursor-pointer items-center gap-1 text-[11px] font-semibold text-[#0052ff] hover:underline"
                >
                  <ImagePlus className="h-3 w-3" />
                  <span>上传本地图</span>
                </button>
                <input
                  ref={mediaInputRef}
                  type="file"
                  accept="image/*"
                  multiple
                  className="hidden"
                  onChange={handleUploadMediaFiles}
                />
              </div>

              <div className="flex gap-1.5">
                <input
                  value={imgNameInput}
                  onChange={(e) => setImgNameInput(e.target.value)}
                  placeholder="名称"
                  className="w-16 rounded border border-[#e5e7eb] bg-white px-2 py-1 text-[11px] outline-none focus:border-[#0052ff]"
                />
                <input
                  value={imgUrlInput}
                  onChange={(e) => setImgUrlInput(e.target.value)}
                  placeholder="粘贴图片链接 https://..."
                  className="min-w-0 flex-1 rounded border border-[#e5e7eb] bg-white px-2 py-1 text-[11px] outline-none focus:border-[#0052ff]"
                />
                <button
                  type="button"
                  onClick={handleAddImageUrl}
                  className="shrink-0 cursor-pointer rounded bg-[#0f1419] px-2 py-1 text-[11px] font-medium text-white hover:bg-[#0052ff]"
                >
                  添加
                </button>
              </div>

              {uploadedAssets.length > 0 && (
                <div className="flex flex-wrap gap-1.5 pt-1">
                  {uploadedAssets.map((a) => (
                    <div
                      key={a.id}
                      className="group relative h-11 w-11 overflow-hidden rounded-md border border-[#e5e7eb] bg-white"
                      title={a.name}
                    >
                      <img src={a.dataUrl} alt={a.name} className="h-full w-full object-cover" />
                      <button
                        type="button"
                        onClick={() => onUploadedAssetsChange(uploadedAssets.filter((x) => x.id !== a.id))}
                        className="absolute inset-0 hidden cursor-pointer items-center justify-center bg-black/55 text-white group-hover:flex"
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* External Action & Conversion Links */}
            <div className="space-y-2 rounded-lg border border-[#e5e7eb] bg-[#fafbfc] p-2.5">
              <div className="flex items-center gap-1.5 font-semibold text-[#0f1419]">
                <Link2 className="h-3.5 w-3.5 text-[#0052ff]" />
                <span>业务跳转链接与 Webhook ({merchantLinks.length})</span>
              </div>

              <div className="grid grid-cols-2 gap-1.5">
                <select
                  value={linkKind}
                  onChange={(e) => setLinkKind(e.target.value as MerchantLink['kind'])}
                  className="rounded border border-[#e5e7eb] bg-white px-2 py-1 text-[11px] outline-none"
                >
                  <option value="buy">商品购买链接</option>
                  <option value="coupon">领券跳转链</option>
                  <option value="landing">官网/活动链</option>
                  <option value="webhook">留资 Webhook</option>
                </select>
                <input
                  value={linkLabelInput}
                  onChange={(e) => setLinkLabelInput(e.target.value)}
                  placeholder="用途名称（选填）"
                  className="rounded border border-[#e5e7eb] bg-white px-2 py-1 text-[11px] outline-none focus:border-[#0052ff]"
                />
              </div>

              <div className="flex gap-1.5">
                <input
                  value={linkUrlInput}
                  onChange={(e) => setLinkUrlInput(e.target.value)}
                  placeholder="粘贴真实 URL（如 https://...）"
                  className="min-w-0 flex-1 rounded border border-[#e5e7eb] bg-white px-2 py-1 text-[11px] outline-none focus:border-[#0052ff]"
                />
                <button
                  type="button"
                  onClick={handleAddLink}
                  className="shrink-0 cursor-pointer rounded bg-[#0f1419] px-2 py-1 text-[11px] font-medium text-white hover:bg-[#0052ff]"
                >
                  添加
                </button>
              </div>

              {merchantLinks.length > 0 && (
                <div className="space-y-1 pt-1">
                  {merchantLinks.map((lnk) => (
                    <div
                      key={lnk.id}
                      className="flex items-center justify-between gap-2 rounded border border-[#e5e7eb] bg-white px-2 py-1 text-[11px]"
                    >
                      <div className="min-w-0 flex-1 truncate">
                        <span className="font-semibold text-[#0f1419]">{lnk.label}</span>
                        <span className="ml-1.5 text-[#6b7280]">{lnk.url}</span>
                      </div>
                      <button
                        type="button"
                        onClick={() => onMerchantLinksChange(merchantLinks.filter((x) => x.id !== lnk.id))}
                        className="shrink-0 cursor-pointer text-[#6b7280] hover:text-[#dc2626]"
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </>
        )}

        {step === 3 && (
          <>
            <div className="flex items-center justify-between gap-2">
              <span className="font-semibold text-[#0f1419]">
                已选定页面积木 ({selectedBrickTypes.length})
              </span>
              <button
                type="button"
                disabled={recommending || !briefPrompt.trim()}
                onClick={() => void handleAiRecommend()}
                className="inline-flex cursor-pointer items-center gap-1 rounded-md bg-[#edf3ff] px-2 py-1 text-[11px] font-semibold text-[#003ecb] transition hover:bg-[#dbe8ff] disabled:opacity-45"
                title={briefPrompt.trim() ? '由 AI 按你的需求推荐最佳积木顺序' : '先在第2步填写活动需求即可智能推荐'}
              >
                {recommending ? (
                  <Loader2 className="h-3 w-3 animate-spin" />
                ) : (
                  <Wand2 className="h-3 w-3" />
                )}
                <span>AI 推荐组合</span>
              </button>
            </div>

            {/* Ordered Selected List */}
            <div className="space-y-1.5">
              {selectedBrickTypes.map((type, idx) => {
                const info = brickLabelMap.get(type);
                if (!info) return null;
                return (
                  <div
                    key={`${type}-${idx}`}
                    className="flex items-center justify-between gap-2 rounded-lg border border-[#0f1419]/20 bg-[#fafbfc] px-2.5 py-2"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5">
                        <span className="font-mono text-[10px] font-bold text-[#6b7280]">{idx + 1}</span>
                        <span className="truncate text-xs font-semibold text-[#0f1419]">{info.label}</span>
                        {info.isCustom && (
                          <span className="rounded bg-[#edf3ff] px-1.5 py-0.5 text-[9px] font-semibold text-[#003ecb]">
                            定制
                          </span>
                        )}
                      </div>
                      {aiReasons[type] && (
                        <div className="mt-0.5 truncate text-[10px] text-[#0052ff]">{aiReasons[type]}</div>
                      )}
                    </div>
                    <div className="flex shrink-0 items-center gap-0.5">
                      <button
                        type="button"
                        onClick={() => moveSelectedBrick(idx, -1)}
                        disabled={idx === 0}
                        className="cursor-pointer rounded p-1 text-[#525866] hover:bg-[#e5e7eb] disabled:opacity-30"
                      >
                        <ArrowUp className="h-3 w-3" />
                      </button>
                      <button
                        type="button"
                        onClick={() => moveSelectedBrick(idx, 1)}
                        disabled={idx === selectedBrickTypes.length - 1}
                        className="cursor-pointer rounded p-1 text-[#525866] hover:bg-[#e5e7eb] disabled:opacity-30"
                      >
                        <ArrowDown className="h-3 w-3" />
                      </button>
                      <button
                        type="button"
                        onClick={() => toggleBrick(type)}
                        className="cursor-pointer rounded p-1 text-[#6b7280] hover:bg-[#fee2e2] hover:text-[#dc2626]"
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Available Library to Toggle In */}
            <div>
              <div className="mb-1.5 flex items-center justify-between">
                <span className="text-[11px] font-semibold text-[#525866]">添加更多积木 / 我的定制组件</span>
                <button
                  type="button"
                  onClick={onOpenBrickWorkbench}
                  className="inline-flex cursor-pointer items-center gap-1 text-[11px] font-semibold text-[#0052ff] hover:underline"
                >
                  <Sparkles className="h-3 w-3" />
                  <span>定制新组件</span>
                </button>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {allAvailableBricks
                  .filter((b) => !selectedBrickTypes.includes(b.name))
                  .map((b) => (
                    <button
                      key={b.name}
                      type="button"
                      onClick={() => toggleBrick(b.name)}
                      className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-[#e5e7eb] bg-white px-2 py-1 text-[11px] font-medium text-[#0f1419] hover:border-[#0052ff] hover:text-[#0052ff]"
                    >
                      <Plus className="h-3 w-3" />
                      <span>{b.label}</span>
                      {b.isCustom && <span className="text-[9px] text-[#0052ff]">定制</span>}
                    </button>
                  ))}
              </div>
            </div>
          </>
        )}
      </div>

      {/* Bottom Step Navigation */}
      <div className="flex items-center justify-between gap-2 border-t border-black/[0.06] bg-[#f5f5f7] p-3">
        {step > 1 ? (
          <button
            type="button"
            onClick={() => setStep((s) => (s === 3 ? 2 : 1))}
            className="cursor-pointer rounded-lg bg-white px-3 py-2 text-xs font-medium text-[#1d1d1f] ring-1 ring-black/[0.08] transition hover:bg-black/[0.03]"
          >
            上一步
          </button>
        ) : (
          <span className="text-[11px] text-[#86868b]">第 1/3 步</span>
        )}

        {step < 3 ? (
          <button
            type="button"
            onClick={() => setStep((s) => (s === 1 ? 2 : 3))}
            className="cursor-pointer rounded-lg bg-[#1d1d1f] px-4 py-2 text-xs font-semibold text-white transition hover:bg-[#0071e3] active:scale-[0.98]"
          >
            下一步
          </button>
        ) : (
          <button
            type="button"
            disabled={running || selectedBrickTypes.length === 0}
            onClick={handleLaunchBuild}
            className="inline-flex flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-lg bg-[#0071e3] px-4 py-2 text-xs font-semibold text-white shadow-[0_1px_2px_rgba(0,113,227,0.3)] transition hover:bg-[#0077ed] active:scale-[0.98] disabled:opacity-45"
          >
            <Rocket className="h-3.5 w-3.5" />
            <span>按选定清单快速搭建 ({selectedBrickTypes.length}块)</span>
          </button>
        )}
      </div>
    </div>
  );
};
