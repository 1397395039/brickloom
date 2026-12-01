import React, { useState } from 'react';
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  ChevronDown,
  Code2,
  Maximize2,
  RotateCcw,
} from 'lucide-react';
import {
  createDefaultBrickStyleConfig,
  hasActiveStyleConfig,
  type BrickMaxWidth,
  type BrickShadowPreset,
  type BrickStyleConfig,
} from '@brick/spec';

interface BlockStyleEditorProps {
  value?: Partial<BrickStyleConfig>;
  onChange: (next: BrickStyleConfig | undefined) => void;
}

const ACCENT_SWATCHES = ['#0071E3', '#E11D48', '#059669', '#7C3AED', '#EA580C', '#D97706', '#111827'];
const BG_SWATCHES = ['#FFFFFF', '#F8FAFC', '#F3F4F6', '#EFF6FF', '#F0FDF4', '#FFFBEB', '#FDF2F8', '#111827'];
const GRADIENT_PRESETS = [
  {
    label: '极光冰蓝',
    css: 'linear-gradient(135deg, #EFF6FF 0%, #EEF2FF 50%, #F5F3FF 100%)',
  },
  {
    label: '暖阳蜜桃',
    css: 'linear-gradient(135deg, #FFF7ED 0%, #FEF2F2 55%, #FDF2F8 100%)',
  },
  {
    label: '森系薄荷',
    css: 'linear-gradient(135deg, #ECFDF5 0%, #F0FDFA 55%, #F0F9FF 100%)',
  },
  {
    label: '流光香槟',
    css: 'linear-gradient(135deg, #FFFBEB 0%, #FEF3C7 50%, #FDE68A 100%)',
  },
  {
    label: '深海蓝紫',
    css: 'linear-gradient(135deg, #1E3A8A 0%, #312E81 55%, #4C1D95 100%)',
    dark: true,
  },
  {
    label: '曜石黑金',
    css: 'linear-gradient(135deg, #0F172A 0%, #1E293B 60%, #334155 100%)',
    dark: true,
  },
];

const SURFACE_PRESETS: Array<{
  id: string;
  label: string;
  patch: Partial<BrickStyleConfig> | null;
}> = [
  { id: 'none', label: '默认无框', patch: null },
  {
    id: 'card-white',
    label: '悬浮白卡',
    patch: {
      maxWidth: 'xl',
      blockAlign: 'center',
      bgColor: '#FFFFFF',
      bgGradient: '',
      textColor: '',
      borderRadius: 16,
      borderWidth: 1,
      borderStyle: 'solid',
      borderColor: 'rgba(15, 23, 42, 0.08)',
      shadow: 'md',
      paddingTop: 24,
      paddingBottom: 24,
      paddingLeft: 24,
      paddingRight: 24,
      marginTop: 12,
      marginBottom: 12,
    },
  },
  {
    id: 'card-soft',
    label: '柔和灰底',
    patch: {
      maxWidth: 'xl',
      blockAlign: 'center',
      bgColor: '#F8FAFC',
      bgGradient: '',
      textColor: '',
      borderRadius: 16,
      borderWidth: 1,
      borderStyle: 'solid',
      borderColor: 'rgba(15, 23, 42, 0.06)',
      shadow: 'none',
      paddingTop: 24,
      paddingBottom: 24,
      paddingLeft: 24,
      paddingRight: 24,
      marginTop: 10,
      marginBottom: 10,
    },
  },
  {
    id: 'card-tint',
    label: '极光浅底',
    patch: {
      maxWidth: 'xl',
      blockAlign: 'center',
      bgColor: '',
      bgGradient: 'linear-gradient(135deg, #EFF6FF 0%, #EEF2FF 50%, #F5F3FF 100%)',
      textColor: '',
      borderRadius: 18,
      borderWidth: 1,
      borderStyle: 'solid',
      borderColor: 'rgba(0, 113, 227, 0.16)',
      shadow: 'sm',
      paddingTop: 24,
      paddingBottom: 24,
      paddingLeft: 24,
      paddingRight: 24,
      marginTop: 12,
      marginBottom: 12,
    },
  },
  {
    id: 'card-dark',
    label: '暗夜高定',
    patch: {
      maxWidth: 'xl',
      blockAlign: 'center',
      bgColor: '#111827',
      bgGradient: '',
      textColor: '#F9FAFB',
      accentColor: '#F59E0B',
      borderRadius: 20,
      borderWidth: 1,
      borderStyle: 'solid',
      borderColor: 'rgba(255, 255, 255, 0.1)',
      shadow: 'lg',
      paddingTop: 28,
      paddingBottom: 28,
      paddingLeft: 26,
      paddingRight: 26,
      marginTop: 14,
      marginBottom: 14,
    },
  },
];

export const BlockStyleEditor: React.FC<BlockStyleEditorProps> = ({ value, onChange }) => {
  const cfg: BrickStyleConfig = {
    ...createDefaultBrickStyleConfig(),
    ...value,
  };
  const isModified = hasActiveStyleConfig(value);

  const [independentPad, setIndependentPad] = useState<boolean>(() => {
    if (!value) return false;
    return value.paddingTop !== value.paddingBottom || value.paddingLeft !== value.paddingRight;
  });
  const [fillMode, setFillMode] = useState<'solid' | 'gradient'>(() =>
    value?.bgGradient ? 'gradient' : 'solid',
  );
  const [showCustomCss, setShowCustomCss] = useState<boolean>(() => Boolean(value?.customCss?.trim()));

  const update = (patch: Partial<BrickStyleConfig>) => {
    onChange({
      ...cfg,
      ...patch,
    });
  };

  const pyVal = cfg.paddingTop ?? cfg.paddingBottom ?? 16;
  const pxVal = cfg.paddingLeft ?? cfg.paddingRight ?? 20;

  return (
    <div className="divide-y divide-black/[0.06] text-[12px] text-[#1d1d1f]">
      {/* 1. Quick Surface Presets + Reset */}
      <div className="px-4 py-3">
        <div className="mb-2 flex items-center justify-between">
          <span className="text-[11.5px] font-semibold text-[#3a3a3c]">容器外观预设</span>
          {isModified && (
            <button
              type="button"
              onClick={() => onChange(undefined)}
              className="inline-flex cursor-pointer items-center gap-1 rounded-md px-1.5 py-0.5 text-[10.5px] font-medium text-[#6e6e73] transition hover:bg-black/[0.05] hover:text-[#ff3b30]"
              title="恢复默认样式"
            >
              <RotateCcw className="h-3 w-3" />
              <span>重置</span>
            </button>
          )}
        </div>
        <div className="grid grid-cols-5 gap-1">
          {SURFACE_PRESETS.map((preset) => (
            <button
              key={preset.id}
              type="button"
              onClick={() => {
                if (!preset.patch) {
                  onChange(undefined);
                } else {
                  setFillMode(preset.patch.bgGradient ? 'gradient' : 'solid');
                  update(preset.patch);
                }
              }}
              className="cursor-pointer rounded-lg border border-black/[0.08] bg-white px-1 py-1.5 text-center text-[10.5px] font-medium text-[#1d1d1f] shadow-[0_0.5px_1px_rgba(0,0,0,0.03)] transition hover:border-[#0071e3] hover:bg-[#0071e3]/[0.05] hover:text-[#0071e3] active:scale-[0.97]"
            >
              {preset.label}
            </button>
          ))}
        </div>
      </div>

      {/* 2. Width & Alignment */}
      <div className="space-y-2.5 px-4 py-3">
        <div className="flex items-center justify-between">
          <span className="inline-flex items-center gap-1 text-[11.5px] font-semibold text-[#3a3a3c]">
            <Maximize2 className="h-3 w-3 text-[#86868b]" />
            <span>宽度与对齐</span>
          </span>
          <span className="font-mono text-[10px] text-[#86868b]">
            {cfg.maxWidth === 'full'
              ? '100% 通栏'
              : cfg.maxWidth === 'xl'
                ? '1152px'
                : cfg.maxWidth === 'lg'
                  ? '896px'
                  : cfg.maxWidth === 'md'
                    ? '680px'
                    : '480px'}
          </span>
        </div>

        <div className="grid grid-cols-5 rounded-[9px] bg-black/[0.055] p-[2px]">
          {(
            [
              { id: 'full', label: '通栏' },
              { id: 'xl', label: '宽屏' },
              { id: 'lg', label: '适中' },
              { id: 'md', label: '紧凑' },
              { id: 'sm', label: '窄卡' },
            ] as Array<{ id: BrickMaxWidth; label: string }>
          ).map((w) => {
            const active = cfg.maxWidth === w.id;
            return (
              <button
                key={w.id}
                type="button"
                onClick={() => update({ maxWidth: w.id })}
                className={`cursor-pointer rounded-[7px] py-1 text-[11px] transition ${
                  active
                    ? 'bg-white font-semibold text-[#1d1d1f] shadow-[0_1px_2px_rgba(0,0,0,0.09)]'
                    : 'font-medium text-[#6e6e73] hover:text-[#1d1d1f]'
                }`}
              >
                {w.label}
              </button>
            );
          })}
        </div>

        <div className="grid grid-cols-2 gap-2">
          <div>
            <span className="mb-1 block text-[10.5px] text-[#6e6e73]">容器位置</span>
            <div className="grid grid-cols-3 rounded-[8px] bg-black/[0.055] p-[2px]">
              {(
                [
                  { id: 'left', icon: <AlignLeft className="h-3 w-3" />, title: '靠左' },
                  { id: 'center', icon: <AlignCenter className="h-3 w-3" />, title: '居中' },
                  { id: 'right', icon: <AlignRight className="h-3 w-3" />, title: '靠右' },
                ] as const
              ).map((al) => (
                <button
                  key={al.id}
                  type="button"
                  title={al.title}
                  disabled={cfg.maxWidth === 'full'}
                  onClick={() => update({ blockAlign: al.id })}
                  className={`inline-flex cursor-pointer items-center justify-center rounded-[6px] py-1 transition disabled:opacity-35 ${
                    cfg.blockAlign === al.id
                      ? 'bg-white text-[#1d1d1f] shadow-[0_1px_2px_rgba(0,0,0,0.08)]'
                      : 'text-[#6e6e73] hover:text-[#1d1d1f]'
                  }`}
                >
                  {al.icon}
                </button>
              ))}
            </div>
          </div>

          <div>
            <span className="mb-1 block text-[10.5px] text-[#6e6e73]">文本对齐</span>
            <div className="grid grid-cols-4 rounded-[8px] bg-black/[0.055] p-[2px]">
              {(
                [
                  { id: '', label: '默认' },
                  { id: 'left', label: '左' },
                  { id: 'center', label: '中' },
                  { id: 'right', label: '右' },
                ] as const
              ).map((ta) => (
                <button
                  key={ta.id || 'auto'}
                  type="button"
                  onClick={() => update({ textAlign: ta.id })}
                  className={`cursor-pointer rounded-[6px] py-1 text-[10.5px] transition ${
                    cfg.textAlign === ta.id
                      ? 'bg-white font-semibold text-[#1d1d1f] shadow-[0_1px_2px_rgba(0,0,0,0.08)]'
                      : 'font-medium text-[#6e6e73] hover:text-[#1d1d1f]'
                  }`}
                >
                  {ta.label}
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* 3. Box-Model Spacing (Padding & Margin) */}
      <div className="space-y-2.5 px-4 py-3">
        <div className="flex items-center justify-between">
          <span className="text-[11.5px] font-semibold text-[#3a3a3c]">内外边距 (Spacing)</span>
          <button
            type="button"
            onClick={() => setIndependentPad((v) => !v)}
            className={`cursor-pointer rounded-md px-1.5 py-0.5 text-[10.5px] font-medium transition ${
              independentPad
                ? 'bg-[#0071e3]/12 text-[#0071e3]'
                : 'bg-black/[0.045] text-[#6e6e73] hover:text-[#1d1d1f]'
            }`}
          >
            {independentPad ? '四边独立' : '对称联动'}
          </button>
        </div>

        {!independentPad ? (
          <div className="space-y-2">
            <div className="flex items-center gap-2">
              <span className="w-16 shrink-0 text-[11px] text-[#6e6e73]">上下内距</span>
              <input
                type="range"
                min={0}
                max={96}
                step={2}
                value={pyVal}
                onChange={(e) => {
                  const n = Number(e.target.value);
                  update({ paddingTop: n, paddingBottom: n });
                }}
                className="h-1.5 flex-1 cursor-pointer accent-[#0071e3]"
              />
              <input
                type="number"
                min={0}
                max={200}
                value={cfg.paddingTop ?? ''}
                placeholder="默认"
                onChange={(e) => {
                  const raw = e.target.value;
                  const n = raw === '' ? undefined : Math.max(0, Math.min(200, Number(raw)));
                  update({ paddingTop: n, paddingBottom: n });
                }}
                className="w-13 rounded-md border border-black/[0.1] bg-white px-1.5 py-0.5 text-right font-mono text-[11px]"
              />
            </div>

            <div className="flex items-center gap-2">
              <span className="w-16 shrink-0 text-[11px] text-[#6e6e73]">左右内距</span>
              <input
                type="range"
                min={0}
                max={96}
                step={2}
                value={pxVal}
                onChange={(e) => {
                  const n = Number(e.target.value);
                  update({ paddingLeft: n, paddingRight: n });
                }}
                className="h-1.5 flex-1 cursor-pointer accent-[#0071e3]"
              />
              <input
                type="number"
                min={0}
                max={200}
                value={cfg.paddingLeft ?? ''}
                placeholder="默认"
                onChange={(e) => {
                  const raw = e.target.value;
                  const n = raw === '' ? undefined : Math.max(0, Math.min(200, Number(raw)));
                  update({ paddingLeft: n, paddingRight: n });
                }}
                className="w-13 rounded-md border border-black/[0.1] bg-white px-1.5 py-0.5 text-right font-mono text-[11px]"
              />
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-1.5 rounded-xl bg-white p-2.5 ring-1 ring-black/[0.07]">
            {(
              [
                { key: 'paddingTop' as const, label: '上内距' },
                { key: 'paddingBottom' as const, label: '下内距' },
                { key: 'paddingLeft' as const, label: '左内距' },
                { key: 'paddingRight' as const, label: '右内距' },
              ]
            ).map((side) => (
              <div key={side.key} className="flex items-center justify-between gap-1.5">
                <span className="text-[10.5px] text-[#6e6e73]">{side.label}</span>
                <input
                  type="number"
                  min={0}
                  max={200}
                  value={cfg[side.key] ?? ''}
                  placeholder="默认"
                  onChange={(e) => {
                    const raw = e.target.value;
                    update({
                      [side.key]: raw === '' ? undefined : Math.max(0, Math.min(200, Number(raw))),
                    });
                  }}
                  className="w-16 rounded-md border border-black/[0.1] bg-[#f5f5f7]/60 px-2 py-1 text-right font-mono text-[11px]"
                />
              </div>
            ))}
          </div>
        )}

        {/* Outer Vertical Margins */}
        <div className="grid grid-cols-2 gap-2 pt-0.5">
          <div className="flex items-center justify-between gap-1.5 rounded-lg bg-white px-2.5 py-1.5 ring-1 ring-black/[0.07]">
            <span className="text-[10.5px] text-[#6e6e73]">上外距</span>
            <input
              type="number"
              min={-120}
              max={200}
              value={cfg.marginTop}
              onChange={(e) => update({ marginTop: Math.max(-120, Math.min(200, Number(e.target.value) || 0)) })}
              className="w-14 border-none bg-transparent text-right font-mono text-[11px] font-semibold outline-none"
            />
          </div>
          <div className="flex items-center justify-between gap-1.5 rounded-lg bg-white px-2.5 py-1.5 ring-1 ring-black/[0.07]">
            <span className="text-[10.5px] text-[#6e6e73]">下外距</span>
            <input
              type="number"
              min={-120}
              max={200}
              value={cfg.marginBottom}
              onChange={(e) => update({ marginBottom: Math.max(-120, Math.min(200, Number(e.target.value) || 0)) })}
              className="w-14 border-none bg-transparent text-right font-mono text-[11px] font-semibold outline-none"
            />
          </div>
        </div>
      </div>

      {/* 4. Accent Theme Color + Background Fill (Solid & Gradient) + Text Color */}
      <div className="space-y-3 px-4 py-3">
        {/* Component Primary / Accent Override */}
        <div>
          <div className="mb-1.5 flex items-center justify-between">
            <span className="text-[11.5px] font-semibold text-[#3a3a3c]">组件主题色覆写</span>
            {cfg.accentColor && (
              <button
                type="button"
                onClick={() => update({ accentColor: '' })}
                className="cursor-pointer text-[10.5px] text-[#6e6e73] hover:text-[#ff3b30]"
              >
                跟随全局
              </button>
            )}
          </div>
          <div className="flex items-center gap-1.5">
            <label
              className="relative h-6 w-6 shrink-0 cursor-pointer overflow-hidden rounded-full ring-1 ring-black/[0.16]"
              style={{ backgroundColor: cfg.accentColor || '#0071E3' }}
              title="选择组件主题色（自动同步 Steps 圆圈/连线与组件主色）"
            >
              <input
                type="color"
                value={/^#[0-9a-fA-F]{6}$/.test(cfg.accentColor) ? cfg.accentColor : '#0071E3'}
                onChange={(e) => update({ accentColor: e.target.value.toUpperCase() })}
                className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
              />
            </label>
            <div className="flex flex-1 items-center gap-1.5">
              {ACCENT_SWATCHES.map((hex) => (
                <button
                  key={hex}
                  type="button"
                  onClick={() => update({ accentColor: hex })}
                  className={`h-5 w-5 cursor-pointer rounded-full transition-transform ${
                    cfg.accentColor.toUpperCase() === hex
                      ? 'scale-110 ring-2 ring-[#0071e3] ring-offset-1'
                      : 'ring-1 ring-black/[0.12] hover:scale-105'
                  }`}
                  style={{ backgroundColor: hex }}
                  title={hex}
                />
              ))}
            </div>
          </div>
        </div>

        {/* Background Solid vs Gradient */}
        <div>
          <div className="mb-1.5 flex items-center justify-between">
            <span className="text-[11.5px] font-semibold text-[#3a3a3c]">容器背景填充</span>
            <div className="flex rounded-md bg-black/[0.055] p-[2px] text-[10.5px]">
              <button
                type="button"
                onClick={() => setFillMode('solid')}
                className={`cursor-pointer rounded px-2 py-0.5 transition ${
                  fillMode === 'solid' ? 'bg-white font-semibold text-[#1d1d1f] shadow-xs' : 'text-[#6e6e73]'
                }`}
              >
                纯色
              </button>
              <button
                type="button"
                onClick={() => setFillMode('gradient')}
                className={`cursor-pointer rounded px-2 py-0.5 transition ${
                  fillMode === 'gradient' ? 'bg-white font-semibold text-[#1d1d1f] shadow-xs' : 'text-[#6e6e73]'
                }`}
              >
                渐变
              </button>
            </div>
          </div>

          {fillMode === 'solid' ? (
            <div className="flex items-center gap-1.5">
              <label
                className="relative h-6 w-6 shrink-0 cursor-pointer overflow-hidden rounded-md ring-1 ring-black/[0.16]"
                style={{ backgroundColor: cfg.bgColor || '#FFFFFF' }}
              >
                <input
                  type="color"
                  value={/^#[0-9a-fA-F]{6}$/.test(cfg.bgColor) ? cfg.bgColor : '#FFFFFF'}
                  onChange={(e) => update({ bgColor: e.target.value.toUpperCase(), bgGradient: '' })}
                  className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
                />
              </label>
              <div className="flex flex-1 flex-wrap items-center gap-1">
                {BG_SWATCHES.map((hex) => (
                  <button
                    key={hex}
                    type="button"
                    onClick={() => update({ bgColor: hex, bgGradient: '' })}
                    className={`h-5 w-5 cursor-pointer rounded-md transition ${
                      cfg.bgColor.toUpperCase() === hex && !cfg.bgGradient
                        ? 'ring-2 ring-[#0071e3]'
                        : 'ring-1 ring-black/[0.12] hover:scale-105'
                    }`}
                    style={{ backgroundColor: hex }}
                    title={hex}
                  />
                ))}
                {(cfg.bgColor || cfg.bgGradient) && (
                  <button
                    type="button"
                    onClick={() => update({ bgColor: '', bgGradient: '' })}
                    className="cursor-pointer rounded px-1.5 py-0.5 text-[10px] text-[#6e6e73] hover:bg-black/[0.05] hover:text-[#ff3b30]"
                  >
                    透明
                  </button>
                )}
              </div>
            </div>
          ) : (
            <div className="space-y-1.5">
              <div className="grid grid-cols-3 gap-1.5">
                {GRADIENT_PRESETS.map((g) => (
                  <button
                    key={g.label}
                    type="button"
                    onClick={() =>
                      update({
                        bgGradient: g.css,
                        bgColor: '',
                        ...(g.dark && !cfg.textColor ? { textColor: '#F9FAFB' } : {}),
                      })
                    }
                    className={`cursor-pointer rounded-lg px-2 py-1.5 text-left text-[10px] font-semibold ring-1 transition ${
                      cfg.bgGradient === g.css ? 'ring-2 ring-[#0071e3]' : 'ring-black/[0.1]'
                    } ${g.dark ? 'text-white' : 'text-[#1d1d1f]'}`}
                    style={{ backgroundImage: g.css }}
                  >
                    {g.label}
                  </button>
                ))}
              </div>
              <input
                type="text"
                value={cfg.bgGradient}
                onChange={(e) => update({ bgGradient: e.target.value })}
                placeholder="linear-gradient(135deg, #EFF6FF 0%, #F5F3FF 100%)"
                className="w-full rounded-lg border border-black/[0.1] bg-white px-2.5 py-1 font-mono text-[10.5px] outline-none focus:border-[#0071e3]"
              />
            </div>
          )}
        </div>

        {/* Text Color Override */}
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] font-medium text-[#6e6e73]">文字颜色覆写</span>
          <div className="flex items-center gap-1.5">
            <label
              className="relative h-5 w-5 shrink-0 cursor-pointer overflow-hidden rounded-full ring-1 ring-black/[0.15]"
              style={{ backgroundColor: cfg.textColor || '#1D1D1F' }}
            >
              <input
                type="color"
                value={/^#[0-9a-fA-F]{6}$/.test(cfg.textColor) ? cfg.textColor : '#1D1D1F'}
                onChange={(e) => update({ textColor: e.target.value.toUpperCase() })}
                className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
              />
            </label>
            <input
              type="text"
              value={cfg.textColor}
              onChange={(e) => update({ textColor: e.target.value })}
              placeholder="默认继承"
              className="w-24 rounded-md border border-black/[0.1] bg-white px-2 py-0.5 font-mono text-[10.5px] outline-none focus:border-[#0071e3]"
            />
            {cfg.textColor && (
              <button
                type="button"
                onClick={() => update({ textColor: '' })}
                className="cursor-pointer text-[11px] text-[#86868b] hover:text-[#ff3b30]"
              >
                ×
              </button>
            )}
          </div>
        </div>
      </div>

      {/* 5. Border Radius, Shadow, Border & Opacity */}
      <div className="space-y-2.5 px-4 py-3">
        {/* Border Radius */}
        <div>
          <div className="mb-1 flex items-center justify-between">
            <span className="text-[11.5px] font-semibold text-[#3a3a3c]">圆角与阴影</span>
            <div className="flex gap-1">
              {[0, 8, 16, 24, 999].map((r) => (
                <button
                  key={r}
                  type="button"
                  onClick={() => update({ borderRadius: r })}
                  className={`cursor-pointer rounded px-1.5 py-0.5 font-mono text-[10px] transition ${
                    cfg.borderRadius === r
                      ? 'bg-[#0071e3] font-semibold text-white'
                      : 'bg-black/[0.045] text-[#6e6e73] hover:text-[#1d1d1f]'
                  }`}
                >
                  {r === 999 ? '胶囊' : r}
                </button>
              ))}
            </div>
          </div>
          <input
            type="range"
            min={0}
            max={48}
            step={2}
            value={Math.min(48, cfg.borderRadius ?? 0)}
            onChange={(e) => update({ borderRadius: Number(e.target.value) })}
            className="h-1.5 w-full cursor-pointer accent-[#0071e3]"
          />
        </div>

        {/* Shadow Preset */}
        <div className="grid grid-cols-5 rounded-[9px] bg-black/[0.055] p-[2px]">
          {(
            [
              { id: 'none', label: '无阴影' },
              { id: 'sm', label: '轻柔' },
              { id: 'md', label: '悬浮' },
              { id: 'lg', label: '立体' },
              { id: 'xl', label: '深邃' },
            ] as Array<{ id: BrickShadowPreset; label: string }>
          ).map((s) => (
            <button
              key={s.id}
              type="button"
              onClick={() => update({ shadow: s.id })}
              className={`cursor-pointer rounded-[7px] py-1 text-[10.5px] transition ${
                cfg.shadow === s.id
                  ? 'bg-white font-semibold text-[#1d1d1f] shadow-[0_1px_2px_rgba(0,0,0,0.09)]'
                  : 'font-medium text-[#6e6e73] hover:text-[#1d1d1f]'
              }`}
            >
              {s.label}
            </button>
          ))}
        </div>

        {/* Border */}
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] text-[#6e6e73]">边框粗细</span>
          <div className="flex items-center gap-1">
            {[0, 1, 2, 4].map((bw) => (
              <button
                key={bw}
                type="button"
                onClick={() => update({ borderWidth: bw })}
                className={`cursor-pointer rounded-md px-2 py-0.5 font-mono text-[10.5px] transition ${
                  cfg.borderWidth === bw
                    ? 'bg-[#1d1d1f] font-semibold text-white'
                    : 'bg-black/[0.045] text-[#6e6e73]'
                }`}
              >
                {bw === 0 ? '无' : `${bw}px`}
              </button>
            ))}
            {cfg.borderWidth > 0 && (
              <>
                <select
                  value={cfg.borderStyle}
                  onChange={(e) => update({ borderStyle: e.target.value as 'solid' | 'dashed' })}
                  className="rounded-md border border-black/[0.1] bg-white px-1.5 py-0.5 text-[10.5px]"
                >
                  <option value="solid">实线</option>
                  <option value="dashed">虚线</option>
                </select>
                <label
                  className="relative h-5 w-5 shrink-0 cursor-pointer overflow-hidden rounded-full ring-1 ring-black/[0.15]"
                  style={{ backgroundColor: cfg.borderColor || '#E2E8F0' }}
                >
                  <input
                    type="color"
                    value={/^#[0-9a-fA-F]{6}$/.test(cfg.borderColor) ? cfg.borderColor : '#E2E8F0'}
                    onChange={(e) => update({ borderColor: e.target.value.toUpperCase() })}
                    className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
                  />
                </label>
              </>
            )}
          </div>
        </div>

        {/* Opacity */}
        <div className="flex items-center gap-2">
          <span className="w-16 shrink-0 text-[11px] text-[#6e6e73]">不透明度</span>
          <input
            type="range"
            min={20}
            max={100}
            step={5}
            value={cfg.opacity}
            onChange={(e) => update({ opacity: Number(e.target.value) })}
            className="h-1.5 flex-1 cursor-pointer accent-[#0071e3]"
          />
          <span className="w-9 text-right font-mono text-[10.5px] text-[#6e6e73]">{cfg.opacity}%</span>
        </div>
      </div>

      {/* 6. Custom Inline CSS (100% Freedom Escape Hatch) */}
      <div>
        <button
          type="button"
          onClick={() => setShowCustomCss((v) => !v)}
          className="flex w-full cursor-pointer items-center justify-between px-4 py-2.5 text-[11.5px] font-semibold text-[#3a3a3c] transition hover:bg-black/[0.025]"
        >
          <span className="inline-flex items-center gap-1.5">
            <Code2 className="h-3.5 w-3.5 text-[#86868b]" />
            <span>高级自定义 CSS 样式</span>
          </span>
          <ChevronDown
            className={`h-3.5 w-3.5 text-[#86868b] transition-transform ${showCustomCss ? 'rotate-180' : ''}`}
          />
        </button>

        {showCustomCss && (
          <div className="space-y-1.5 px-4 pb-3">
            <textarea
              rows={3}
              value={cfg.customCss}
              onChange={(e) => update({ customCss: e.target.value })}
              placeholder={'backdrop-filter: blur(12px);\nletter-spacing: 0.02em;\n--primary-6: 225, 29, 72;'}
              className="w-full rounded-xl border border-black/[0.1] bg-white p-2.5 font-mono text-[11px] leading-relaxed text-[#1d1d1f] outline-none focus:border-[#0071e3]"
            />
            <p className="text-[10px] leading-relaxed text-[#86868b]">
              支持任意标准 CSS 属性与组件库 CSS 变量（分号分隔），实时作用于当前积木外层容器。
            </p>
          </div>
        )}
      </div>
    </div>
  );
};
