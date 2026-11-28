import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  Code2,
  Eye,
  ImagePlus,
  Layers,
  Loader2,
  Monitor,
  Plus,
  Save,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { ArtVisual, BrandThemeProvider, ColorPickerField, CustomBrickRenderer } from '@brick/bricks';
import {
  asDeclarativeCustomBrickProps,
  evaluateCustomBrickCompliance,
  generateCompliantBrickSourcePreview,
  generateSafeThemeFromSeed,
  isCodeCustomBrick,
  THEME_PRESETS,
  type BrandThemeTokens,
  type CustomBrickLayout,
  type CustomBrickProps,
  type CustomBrickSpec,
  type CustomBrickSurface,
  type ThemePresetId,
} from '@brick/spec';
import { readFileAsOptimizedDataUrl } from '../brand/colorExtractor.js';
import { ConfirmDialog } from '../../components/ConfirmDialog.js';
import { CodeBrickUploadPanel } from './CodeBrickUploadPanel.js';

interface CustomBrickWorkbenchProps {
  open: boolean;
  onClose: () => void;
  brandTheme: BrandThemeTokens;
  customBricks: CustomBrickSpec[];
  onSavedCustomBricks: (items: CustomBrickSpec[]) => void;
  onInsertIntoCanvas: (spec: CustomBrickSpec) => void;
  initialCodeDraft?: { schemaSource: string; componentSource: string } | null;
}

const LAYOUT_OPTIONS: Array<{ value: CustomBrickLayout; label: string }> = [
  { value: 'media-split', label: '图文分栏' },
  { value: 'editorial-banner', label: '全宽海报' },
  { value: 'card-showcase', label: '大图+卖点卡' },
  { value: 'stat-spotlight', label: '大数字焦点' },
  { value: 'feature-strip', label: '精炼卖点条' },
];

const STARTER_IDEAS = [
  '做一个限定联名礼盒展示卡：左侧展示礼盒实物图，右侧突出限量500套、3个礼盒内容物清单和抢先预订按钮',
  '做一个游戏新英雄宣传模块：大气全宽主视觉，突出新英雄称号、上线倒计时角标与预约领体验卡按钮',
  '做一个门店到店核销福利条：展示 99% 好评核心数字、门店特色说明与一键预约到店入口',
];

export const CustomBrickWorkbench: React.FC<CustomBrickWorkbenchProps> = ({
  open,
  onClose,
  brandTheme,
  customBricks,
  onSavedCustomBricks,
  onInsertIntoCanvas,
  initialCodeDraft,
}) => {
  const [workbenchMode, setWorkbenchMode] = useState<'nocode' | 'code'>(() =>
    initialCodeDraft ? 'code' : 'nocode',
  );
  const [prompt, setPrompt] = useState('');
  const [labelInput, setLabelInput] = useState('');
  const [preferredLayout, setPreferredLayout] = useState<CustomBrickLayout | ''>('');
  const [refImageUrl, setRefImageUrl] = useState('');
  const [refImageName, setRefImageName] = useState('');
  const [externalImageUrl, setExternalImageUrl] = useState('');

  const [generating, setGenerating] = useState(false);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [toastMsg, setToastMsg] = useState('');

  const [draft, setDraft] = useState<CustomBrickSpec | null>(null);
  const [previewViewport, setPreviewViewport] = useState<'pc' | 'h5'>('pc');
  const [previewTab, setPreviewTab] = useState<'canvas' | 'code'>('canvas');
  const [previewPreset, setPreviewPreset] = useState<ThemePresetId>(brandTheme.preset);
  const [rightTab, setRightTab] = useState<'props' | 'library'>('props');
  const [pendingDeleteBrick, setPendingDeleteBrick] = useState<CustomBrickSpec | null>(null);
  const [deletingBrick, setDeletingBrick] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const previewTheme = useMemo(
    () =>
      previewPreset === brandTheme.preset
        ? brandTheme
        : generateSafeThemeFromSeed({
            preset: previewPreset,
            brandName: brandTheme.brandName,
            logoUrl: brandTheme.logoUrl,
          }),
    [brandTheme, previewPreset],
  );

  const declarativeDraftProps = useMemo<CustomBrickProps | null>(
    () => (draft ? asDeclarativeCustomBrickProps(draft.defaultProps) : null),
    [draft],
  );

  const declarativeBricks = useMemo(
    () => customBricks.filter((b) => !isCodeCustomBrick(b)),
    [customBricks],
  );

  const codeBricksCount = customBricks.length - declarativeBricks.length;

  const compliance = useMemo(() => {
    if (!draft) return null;
    return evaluateCustomBrickCompliance({
      name: draft.name,
      label: draft.label,
      layout: draft.layout,
      defaultProps: draft.defaultProps,
    });
  }, [draft]);

  const sourcePreview = useMemo(() => {
    if (!draft) return null;
    return generateCompliantBrickSourcePreview(draft);
  }, [draft]);

  useEffect(() => {
    if (!open) return undefined;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !pendingDeleteBrick) onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose, pendingDeleteBrick]);

  if (!open) return null;

  const handleImageFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const dataUrl = await readFileAsOptimizedDataUrl(file, 1100);
    setRefImageUrl(dataUrl);
    setRefImageName(file.name);
    if (draft) {
      setDraft({
        ...draft,
        referenceImageUrl: dataUrl,
        defaultProps: { ...draft.defaultProps, imageUrl: dataUrl },
      });
    }
    e.target.value = '';
  };

  const handleApplyExternalImage = () => {
    const url = externalImageUrl.trim();
    if (!url || !/^https?:\/\//i.test(url)) return;
    setRefImageUrl(url);
    setRefImageName('外部参考图');
    if (draft) {
      setDraft({
        ...draft,
        referenceImageUrl: url,
        defaultProps: { ...draft.defaultProps, imageUrl: url },
      });
    }
    setExternalImageUrl('');
  };

  const handleGenerate = async () => {
    const text = prompt.trim();
    if (!text || generating) return;
    setGenerating(true);
    setErrorMsg('');
    setToastMsg('');
    try {
      const res = await fetch('/api/custom-bricks/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          prompt: text,
          label: labelInput.trim() || undefined,
          preferredLayout: preferredLayout || undefined,
          referenceImageUrl: refImageUrl,
          referenceImageName: refImageName,
          currentDraft: draft
            ? {
                id: draft.id,
                name: draft.name,
                label: draft.label,
                category: draft.category,
                description: draft.description,
                layout: draft.layout,
                defaultProps: draft.defaultProps,
              }
            : undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || '生成失败');
      setDraft(data.spec as CustomBrickSpec);
      setRightTab('props');
    } catch (err: any) {
      setErrorMsg(err?.message || '定制组件生成异常');
    } finally {
      setGenerating(false);
    }
  };

  const handleSave = async (insertAfter = false) => {
    if (!draft || !compliance?.passed || saving) return;
    setSaving(true);
    setErrorMsg('');
    try {
      const payload: CustomBrickSpec = { ...draft, compliance };
      const res = await fetch('/api/custom-bricks', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || '保存失败');
      onSavedCustomBricks(data.items as CustomBrickSpec[]);
      setToastMsg(`已保存「${payload.label}」到我的组件库，下次打开自动可用！`);
      if (insertAfter) {
        onInsertIntoCanvas(data.saved as CustomBrickSpec);
        onClose();
      }
    } catch (err: any) {
      setErrorMsg(err?.message || '保存失败');
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmDeleteSaved = async () => {
    if (!pendingDeleteBrick || deletingBrick) return;
    const targetId = pendingDeleteBrick.id;
    setDeletingBrick(true);
    setErrorMsg('');
    try {
      const res = await fetch(`/api/custom-bricks/${encodeURIComponent(targetId)}`, { method: 'DELETE' });
      if (!res.ok) {
        const data = await res.json().catch(() => null);
        throw new Error(data?.error || '删除自定义组件失败');
      }
      const data = await res.json();
      onSavedCustomBricks(data.items as CustomBrickSpec[]);
      if (draft?.id === targetId) setDraft(null);
      setPendingDeleteBrick(null);
    } catch (err: any) {
      setErrorMsg(err?.message || '删除自定义组件失败');
    } finally {
      setDeletingBrick(false);
    }
  };

  const updateDraftProps = (patch: Partial<CustomBrickProps>) => {
    if (!draft) return;
    setDraft({
      ...draft,
      defaultProps: { ...draft.defaultProps, ...patch },
    });
  };

  return (
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center bg-black/30 p-3 backdrop-blur-md"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
    >
      <div
        className="flex h-[93vh] w-full max-w-[1460px] flex-col overflow-hidden rounded-2xl bg-white shadow-[0_28px_72px_-16px_rgba(0,0,0,0.28),0_0_0_0.5px_rgba(0,0,0,0.08)]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Studio Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-black/[0.08] bg-[#f5f5f7]/70 px-5 py-3.5 backdrop-blur-md">
          <div className="flex items-center gap-3">
            <span className="inline-flex h-8 w-8 items-center justify-center rounded-xl bg-[#1d1d1f] text-white">
              <Layers className="h-4 w-4" />
            </span>
            <div>
              <h2 className="text-sm font-semibold tracking-[-0.01em] text-[#1d1d1f]">
                组件工坊（零代码定制 & 源码安全沙箱）
              </h2>
              <p className="text-[11px] text-[#6e6e73]">
                支持“图 + 描述”零代码生成，也支持上传真实 React/TSX 源码经 AST + Oxlint + esbuild/Tailwind v4 沙箱编译入库
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <div className="flex rounded-[9px] bg-black/[0.055] p-[2px] text-xs">
              <button
                type="button"
                onClick={() => setWorkbenchMode('nocode')}
                className={`inline-flex cursor-pointer items-center gap-1.5 rounded-[7px] px-3 py-1 transition ${
                  workbenchMode === 'nocode'
                    ? 'bg-white font-semibold text-[#1d1d1f] shadow-[0_1px_2px_rgba(0,0,0,0.08)]'
                    : 'font-medium text-[#6e6e73] hover:text-[#1d1d1f]'
                }`}
              >
                <Sparkles className="h-3.5 w-3.5 text-[#0071e3]" />
                <span>零代码定制 ({declarativeBricks.length})</span>
              </button>
              <button
                type="button"
                onClick={() => setWorkbenchMode('code')}
                className={`inline-flex cursor-pointer items-center gap-1.5 rounded-[7px] px-3 py-1 transition ${
                  workbenchMode === 'code'
                    ? 'bg-white font-semibold text-[#1d1d1f] shadow-[0_1px_2px_rgba(0,0,0,0.08)]'
                    : 'font-medium text-[#6e6e73] hover:text-[#1d1d1f]'
                }`}
              >
                <Code2 className="h-3.5 w-3.5 text-[#0071e3]" />
                <span>源码上传 / 沙箱 ({codeBricksCount})</span>
              </button>
            </div>

            <button
              type="button"
              onClick={onClose}
              className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-full bg-black/[0.055] text-[#6e6e73] transition hover:bg-black/[0.1] hover:text-[#1d1d1f]"
              title="关闭组件工坊 (Esc)"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        {workbenchMode === 'code' ? (
          <CodeBrickUploadPanel
            brandTheme={brandTheme}
            customBricks={customBricks}
            onSavedCustomBricks={onSavedCustomBricks}
            onInsertIntoCanvas={onInsertIntoCanvas}
            onClose={onClose}
            initialDraft={initialCodeDraft}
          />
        ) : (
        /* 3-Column Dedicated Design Studio (Zero-code declarative flow) */
        <div className="grid min-h-0 flex-1 grid-cols-1 lg:grid-cols-[270px_minmax(0,1fr)_262px]">
          {/* Left: Image Upload + Brief Generator */}
          <div className="flex min-w-0 flex-col overflow-y-auto border-r border-[#e5e7eb] bg-[#fafbfc] p-4">
            <div className="space-y-3.5 text-xs">
              <div>
                <label className="mb-1.5 block font-semibold text-[#0f1419]">
                  1. 上传参考图 / 组件素材图
                </label>
                <div
                  onClick={() => fileInputRef.current?.click()}
                  className="group relative flex h-32 cursor-pointer flex-col items-center justify-center overflow-hidden rounded-lg border border-dashed border-[#cbd5e1] bg-white transition hover:border-[#0052ff]"
                >
                  {refImageUrl ? (
                    <ArtVisual src={refImageUrl} alt="组件素材" aspectClass="h-full w-full" />
                  ) : (
                    <>
                      <ImagePlus className="h-5 w-5 text-[#525866] group-hover:text-[#0052ff]" />
                      <span className="mt-1.5 text-[11px] font-medium text-[#525866]">
                        点击上传组件参考图或实拍图
                      </span>
                    </>
                  )}
                </div>
                <input ref={fileInputRef} type="file" accept="image/*" className="hidden" onChange={handleImageFile} />

                <div className="mt-2 flex gap-1.5">
                  <input
                    value={externalImageUrl}
                    onChange={(e) => setExternalImageUrl(e.target.value)}
                    placeholder="或粘贴图片链接 https://..."
                    className="min-w-0 flex-1 rounded-md border border-[#e5e7eb] bg-white px-2 py-1 text-[11px] outline-none focus:border-[#0052ff]"
                  />
                  <button
                    type="button"
                    onClick={handleApplyExternalImage}
                    className="shrink-0 cursor-pointer rounded-md border border-[#e5e7eb] bg-white px-2.5 py-1 text-[11px] font-medium hover:border-[#0f1419]"
                  >
                    载入
                  </button>
                </div>
              </div>

              <div>
                <label className="mb-1.5 block font-semibold text-[#0f1419]">
                  2. 简单描述你想要的组件
                </label>
                <textarea
                  rows={4}
                  value={prompt}
                  onChange={(e) => setPrompt(e.target.value)}
                  placeholder="例如：我要一个高端礼盒展示区，左图右文，突出限量角标、3项权益和预订按钮…"
                  className="w-full resize-none rounded-lg border border-[#e5e7eb] bg-white p-2.5 text-xs leading-relaxed outline-none focus:border-[#0052ff]"
                />
                <div className="mt-1.5 flex flex-wrap gap-1">
                  {STARTER_IDEAS.map((idea, i) => (
                    <button
                      key={i}
                      type="button"
                      onClick={() => setPrompt(idea)}
                      className="cursor-pointer rounded bg-[#eef0f4] px-2 py-0.5 text-[10px] font-medium text-[#374151] hover:bg-[#edf3ff] hover:text-[#003ecb]"
                    >
                      示例 {i + 1}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="mb-1 block font-medium text-[#525866]">组件中文名（选填）</label>
                  <input
                    value={labelInput}
                    onChange={(e) => setLabelInput(e.target.value)}
                    placeholder="如：礼盒定制卡"
                    className="w-full rounded-md border border-[#e5e7eb] bg-white px-2.5 py-1.5 text-xs outline-none focus:border-[#0052ff]"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-medium text-[#525866]">期望版式（选填）</label>
                  <select
                    value={preferredLayout}
                    onChange={(e) => setPreferredLayout(e.target.value as CustomBrickLayout | '')}
                    className="w-full rounded-md border border-[#e5e7eb] bg-white px-2 py-1.5 text-xs outline-none"
                  >
                    <option value="">由 AI 自动决定</option>
                    {LAYOUT_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {errorMsg && (
                <div className="rounded-lg border border-[#fecaca] bg-[#fef2f2] px-3 py-2 text-[11px] text-[#b91c1c]">
                  {errorMsg}
                </div>
              )}

              {toastMsg && (
                <div className="rounded-lg border border-[#bbf7d0] bg-[#f0fdf4] px-3 py-2 text-[11px] font-medium text-[#15803d]">
                  {toastMsg}
                </div>
              )}

              <button
                type="button"
                disabled={generating || !prompt.trim()}
                onClick={() => void handleGenerate()}
                className="inline-flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-lg bg-[#0052ff] px-4 py-2.5 text-xs font-semibold text-white transition hover:bg-[#003ecb] disabled:opacity-45"
              >
                {generating ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    <span>正在按 Brick 规范设计组件…</span>
                  </>
                ) : (
                  <>
                    <Sparkles className="h-3.5 w-3.5" />
                    <span>{draft ? '按新描述迭代此组件' : 'AI 按规范定制生成组件'}</span>
                  </>
                )}
              </button>

              {draft && (
                <button
                  type="button"
                  onClick={() => {
                    setDraft(null);
                    setPrompt('');
                    setLabelInput('');
                  }}
                  className="w-full cursor-pointer rounded-md border border-[#e5e7eb] bg-white py-1.5 text-[11px] font-medium text-[#525866] hover:text-[#0f1419]"
                >
                  清空草稿，新建另一个组件
                </button>
              )}
            </div>
          </div>

          {/* Center: Dedicated Component Design Canvas */}
          <div className="flex min-h-0 min-w-0 flex-col">
            {/* Canvas Mini Toolbar */}
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#e5e7eb] bg-white px-4 py-2">
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setPreviewTab('canvas')}
                  className={`inline-flex cursor-pointer items-center gap-1 rounded-md px-2.5 py-1 text-xs font-medium ${
                    previewTab === 'canvas' ? 'bg-[#0f1419] text-white' : 'text-[#525866] hover:bg-[#f7f8fa]'
                  }`}
                >
                  <Eye className="h-3.5 w-3.5" />
                  <span>实时设计区</span>
                </button>
                <button
                  type="button"
                  disabled={!draft}
                  onClick={() => setPreviewTab('code')}
                  className={`inline-flex cursor-pointer items-center gap-1 rounded-md px-2.5 py-1 text-xs font-medium disabled:opacity-40 ${
                    previewTab === 'code' ? 'bg-[#0f1419] text-white' : 'text-[#525866] hover:bg-[#f7f8fa]'
                  }`}
                >
                  <Code2 className="h-3.5 w-3.5" />
                  <span>Brick 规范源码</span>
                </button>
              </div>

              <div className="flex items-center gap-2">
                {/* Theme test swatches */}
                <div className="hidden items-center gap-1 sm:flex">
                  {Object.values(THEME_PRESETS).map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => setPreviewPreset(p.id)}
                      className={`h-5 w-5 cursor-pointer rounded-full border-2 ${
                        previewPreset === p.id ? 'border-[#0052ff]' : 'border-black/15'
                      }`}
                      style={{ backgroundColor: p.defaultSeed }}
                      title={`试色：${p.label}`}
                    />
                  ))}
                </div>

                <div className="flex rounded-md border border-[#e5e7eb] bg-[#f7f8fa] p-0.5">
                  <button
                    type="button"
                    onClick={() => setPreviewViewport('h5')}
                    className={`cursor-pointer rounded px-2 py-0.5 text-[11px] font-medium ${
                      previewViewport === 'h5' ? 'bg-white text-[#0f1419] shadow-xs' : 'text-[#525866]'
                    }`}
                  >
                    <Smartphone className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setPreviewViewport('pc')}
                    className={`cursor-pointer rounded px-2 py-0.5 text-[11px] font-medium ${
                      previewViewport === 'pc' ? 'bg-white text-[#0f1419] shadow-xs' : 'text-[#525866]'
                    }`}
                  >
                    <Monitor className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            </div>

            {/* Isolated Component Stage */}
            <div
              className="min-h-0 flex-1 overflow-auto p-4 sm:p-5"
              style={{
                backgroundColor: '#eceff4',
                backgroundImage: 'radial-gradient(rgba(15, 20, 25, 0.1) 1px, transparent 1px)',
                backgroundSize: '18px 18px',
              }}
            >
              {!draft ? (
                <div className="mx-auto mt-16 max-w-md rounded-xl border border-[#e5e7eb] bg-white p-8 text-center shadow-xs">
                  <Layers className="mx-auto h-8 w-8 text-[#0052ff]" />
                  <h3 className="mt-3 text-sm font-bold text-[#0f1419]">专属组件设计画布</h3>
                  <p className="mt-2 text-xs leading-relaxed text-[#525866]">
                    在左侧上传参考图并输入需求描述，AI 将严格按内部 Brick Spec 规范生成可响应 H5/PC、自动跟随 Logo 换肤的组件。保存后可永久复用在所有页面中。
                  </p>
                </div>
              ) : previewTab === 'code' && sourcePreview ? (
                <div className="w-full space-y-4">
                  <div className="overflow-hidden rounded-lg border border-[#e5e7eb] bg-[#0f1419] text-[#e5e7eb]">
                    <div className="border-b border-white/10 px-4 py-2 font-mono text-[11px] text-[#9ca3af]">
                      schema.ts ({draft.name})
                    </div>
                    <pre className="overflow-x-auto p-4 font-mono text-[11px] leading-relaxed">
                      {sourcePreview.schemaSource}
                    </pre>
                  </div>
                  <div className="overflow-hidden rounded-lg border border-[#e5e7eb] bg-[#0f1419] text-[#e5e7eb]">
                    <div className="border-b border-white/10 px-4 py-2 font-mono text-[11px] text-[#9ca3af]">
                      index.tsx ({draft.name})
                    </div>
                    <pre className="overflow-x-auto p-4 font-mono text-[11px] leading-relaxed">
                      {sourcePreview.componentSource}
                    </pre>
                  </div>
                </div>
              ) : (
                <div
                  className={`mx-auto overflow-hidden rounded-xl border border-[#d1d5db] bg-white shadow-xl transition-all ${
                    previewViewport === 'h5' ? 'w-[390px] max-w-full' : 'w-full max-w-[960px]'
                  }`}
                >
                  <BrandThemeProvider theme={previewTheme}>
                    <CustomBrickRenderer {...declarativeDraftProps!} layout={draft.layout} />
                  </BrandThemeProvider>
                </div>
              )}
            </div>

            {/* Bottom Compliance Gate Status Bar */}
            {compliance && (
              <div className="border-t border-[#e5e7eb] bg-white px-4 py-2.5">
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px]">
                  <span className="inline-flex items-center gap-1 font-bold text-[#15803d]">
                    <ShieldCheck className="h-3.5 w-3.5" />
                    <span>Brick Spec 规范校验通过</span>
                  </span>
                  {compliance.checks.map((ck) => (
                    <span key={ck.rule} className="inline-flex items-center gap-1 text-[#525866]">
                      <CheckCircle2
                        className={`h-3 w-3 ${ck.passed ? 'text-[#15803d]' : 'text-[#dc2626]'}`}
                      />
                      <span>{ck.rule}</span>
                    </span>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Right: Live Prop Tuning + Saved Component Library */}
          <div className="flex min-h-0 min-w-0 flex-col border-l border-[#e5e7eb] bg-white">
            <div className="grid grid-cols-2 border-b border-[#e5e7eb] p-1.5">
              <button
                type="button"
                onClick={() => setRightTab('props')}
                className={`cursor-pointer rounded-md py-1.5 text-xs font-semibold ${
                  rightTab === 'props' ? 'bg-[#0f1419] text-white' : 'text-[#525866]'
                }`}
              >
                组件精修
              </button>
              <button
                type="button"
                onClick={() => setRightTab('library')}
                className={`cursor-pointer rounded-md py-1.5 text-xs font-semibold ${
                  rightTab === 'library' ? 'bg-[#0f1419] text-white' : 'text-[#525866]'
                }`}
              >
                已存组件 ({declarativeBricks.length})
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-3.5 text-xs">
              {rightTab === 'props' ? (
                !draft || !declarativeDraftProps ? (
                  <p className="py-10 text-center text-[#6b7280]">
                    请先在左侧生成组件，或在「已存组件」中加载已有组件进行编辑。
                  </p>
                ) : (
                  <div className="space-y-3">
                    <div>
                      <label className="mb-1 block font-medium text-[#525866]">组件中文名</label>
                      <input
                        value={draft.label}
                        onChange={(e) => setDraft({ ...draft, label: e.target.value })}
                        className="w-full rounded border border-[#e5e7eb] px-2.5 py-1.5 outline-none focus:border-[#0052ff]"
                      />
                    </div>

                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="mb-1 block font-medium text-[#525866]">组件版式</label>
                        <select
                          value={draft.layout}
                          onChange={(e) =>
                            setDraft({ ...draft, layout: e.target.value as CustomBrickLayout })
                          }
                          className="w-full rounded border border-[#e5e7eb] px-2 py-1.5 outline-none"
                        >
                          {LAYOUT_OPTIONS.map((o) => (
                            <option key={o.value} value={o.value}>
                              {o.label}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className="mb-1 block font-medium text-[#525866]">底色模式</label>
                        <select
                          value={declarativeDraftProps.surfaceVariant}
                          onChange={(e) =>
                            updateDraftProps({ surfaceVariant: e.target.value as CustomBrickSurface })
                          }
                          className="w-full rounded border border-[#e5e7eb] px-2 py-1.5 outline-none"
                        >
                          <option value="surface">主画布底</option>
                          <option value="elevated">次级浅底</option>
                          <option value="primary">品牌主色</option>
                          <option value="inverted">反色高亮</option>
                        </select>
                      </div>
                    </div>

                    <div>
                      <label className="mb-1 block font-medium text-[#525866]">主标题</label>
                      <input
                        value={declarativeDraftProps.headline}
                        onChange={(e) => updateDraftProps({ headline: e.target.value })}
                        className="w-full rounded border border-[#e5e7eb] px-2.5 py-1.5 outline-none focus:border-[#0052ff]"
                      />
                    </div>

                    <div>
                      <label className="mb-1 block font-medium text-[#525866]">描述说明</label>
                      <textarea
                        rows={3}
                        value={declarativeDraftProps.subheadline}
                        onChange={(e) => updateDraftProps({ subheadline: e.target.value })}
                        className="w-full resize-none rounded border border-[#e5e7eb] p-2 outline-none focus:border-[#0052ff]"
                      />
                    </div>

                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="mb-1 block font-medium text-[#525866]">角标文案</label>
                        <input
                          value={declarativeDraftProps.badgeText}
                          onChange={(e) => updateDraftProps({ badgeText: e.target.value })}
                          className="w-full rounded border border-[#e5e7eb] px-2 py-1.5 outline-none"
                        />
                      </div>
                      <div>
                        <label className="mb-1 block font-medium text-[#525866]">核心数字</label>
                        <input
                          value={declarativeDraftProps.metricValue}
                          onChange={(e) => updateDraftProps({ metricValue: e.target.value })}
                          className="w-full rounded border border-[#e5e7eb] px-2 py-1.5 outline-none"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="mb-1 block font-medium text-[#525866]">按钮文案</label>
                        <input
                          value={declarativeDraftProps.ctaText}
                          onChange={(e) => updateDraftProps({ ctaText: e.target.value })}
                          className="w-full rounded border border-[#e5e7eb] px-2 py-1.5 outline-none"
                        />
                      </div>
                      <div>
                        <label className="mb-1 block font-medium text-[#525866]">按钮链接</label>
                        <input
                          value={declarativeDraftProps.ctaUrl}
                          onChange={(e) => updateDraftProps({ ctaUrl: e.target.value })}
                          className="w-full rounded border border-[#e5e7eb] px-2 py-1.5 outline-none"
                        />
                      </div>
                    </div>

                    <div className="space-y-3 rounded-lg border border-[#e5e7eb] bg-[#fafbfc] p-2.5">
                      <ColorPickerField
                        label="按钮背景色"
                        fieldKey="buttonBgColor"
                        value={declarativeDraftProps.buttonBgColor ?? ''}
                        onChange={(v) => updateDraftProps({ buttonBgColor: v })}
                      />
                      <ColorPickerField
                        label="按钮文字色"
                        fieldKey="buttonTextColor"
                        value={declarativeDraftProps.buttonTextColor ?? ''}
                        onChange={(v) => updateDraftProps({ buttonTextColor: v })}
                      />
                      <ColorPickerField
                        label="数字 / 指标颜色"
                        fieldKey="numberColor"
                        value={declarativeDraftProps.numberColor ?? ''}
                        onChange={(v) => updateDraftProps({ numberColor: v })}
                      />
                    </div>

                    {draft.layout === 'media-split' && (
                      <div>
                        <label className="mb-1 block font-medium text-[#525866]">配图位置</label>
                        <div className="grid grid-cols-2 gap-1.5">
                          {(['left', 'right'] as const).map((pos) => (
                            <button
                              key={pos}
                              type="button"
                              onClick={() => updateDraftProps({ mediaPosition: pos })}
                              className={`cursor-pointer rounded border py-1 text-[11px] font-medium ${
                                declarativeDraftProps.mediaPosition === pos
                                  ? 'border-[#0f1419] bg-[#0f1419] text-white'
                                  : 'border-[#e5e7eb] text-[#525866]'
                              }`}
                            >
                              {pos === 'left' ? '图片在左' : '图片在右'}
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                )
              ) : declarativeBricks.length === 0 ? (
                <p className="py-10 text-center text-[#6b7280]">
                  还没有保存过零代码定制组件。在左侧上传图片并描述需求即可创建，或切换上方「源码上传 / 沙箱」管理真实 TSX 组件！
                </p>
              ) : (
                <div className="space-y-2.5">
                  {declarativeBricks.map((item) => (
                    <div
                      key={item.id}
                      className="rounded-lg border border-[#e5e7eb] bg-[#fafbfc] p-3"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="truncate font-bold text-[#0f1419]">{item.label}</div>
                          <div className="mt-0.5 font-mono text-[10px] text-[#6b7280]">
                            {item.name} · {item.layout}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => setPendingDeleteBrick(item)}
                          className="cursor-pointer rounded p-1 text-[#6b7280] hover:bg-[#fee2e2] hover:text-[#dc2626]"
                          title="删除"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                      <p className="mt-1.5 line-clamp-2 text-[11px] text-[#525866]">{item.description}</p>
                      <div className="mt-2.5 flex gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            setDraft(item);
                            setPrompt(item.designPrompt || '');
                            setLabelInput(item.label || '');
                            setRefImageUrl(
                              item.referenceImageUrl || asDeclarativeCustomBrickProps(item.defaultProps).imageUrl,
                            );
                            setRightTab('props');
                          }}
                          className="flex-1 cursor-pointer rounded border border-[#e5e7eb] bg-white py-1 text-[11px] font-medium hover:border-[#0f1419]"
                        >
                          加载编辑
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            onInsertIntoCanvas(item);
                            onClose();
                          }}
                          className="inline-flex flex-1 cursor-pointer items-center justify-center gap-1 rounded bg-[#0f1419] py-1 text-[11px] font-medium text-white hover:bg-[#0052ff]"
                        >
                          <Plus className="h-3 w-3" />
                          <span>插入画布</span>
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Save Footer */}
            {draft && rightTab === 'props' && (
              <div className="space-y-1.5 border-t border-[#e5e7eb] p-3">
                <button
                  type="button"
                  disabled={saving || !compliance?.passed}
                  onClick={() => void handleSave(true)}
                  className="inline-flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-md bg-[#0f1419] py-2 text-xs font-semibold text-white transition hover:bg-[#0052ff] disabled:opacity-45"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>{saving ? '保存中…' : '保存并插入当前页面'}</span>
                </button>
                <button
                  type="button"
                  disabled={saving || !compliance?.passed}
                  onClick={() => void handleSave(false)}
                  className="inline-flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-md border border-[#e5e7eb] bg-white py-1.5 text-xs font-medium text-[#0f1419] hover:border-[#0f1419] disabled:opacity-45"
                >
                  <Save className="h-3.5 w-3.5" />
                  <span>仅保存到组件库（下次复用）</span>
                </button>
              </div>
            )}
          </div>
        </div>
        )}
      </div>

      <ConfirmDialog
        open={Boolean(pendingDeleteBrick)}
        title="删除自定义组件？"
        description={
          pendingDeleteBrick
            ? `确定要从组件库中永久删除「${pendingDeleteBrick.label}」(${pendingDeleteBrick.name}) 吗？已使用该组件的页面草稿将无法继续加载该模块。`
            : ''
        }
        confirmLabel="确认删除"
        busy={deletingBrick}
        onConfirm={handleConfirmDeleteSaved}
        onCancel={() => setPendingDeleteBrick(null)}
      />
    </div>
  );
};
