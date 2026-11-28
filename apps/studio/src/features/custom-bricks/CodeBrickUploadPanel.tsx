import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import JSZip from 'jszip';
import {
  AlertTriangle,
  CheckCircle2,
  Code2,
  Eye,
  FileCode2,
  FolderUp,
  History,
  Loader2,
  Monitor,
  Play,
  Plus,
  RotateCcw,
  Save,
  ShieldAlert,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Terminal,
  Trash2,
} from 'lucide-react';
import { ColorPickerField, SandboxBrickHost } from '@brick/bricks';
import { ConfirmDialog } from '../../components/ConfirmDialog.js';
import {
  generateSafeThemeFromSeed,
  isCodeCustomBrick,
  THEME_PRESETS,
  type BrandThemeTokens,
  type CustomBrickSpec,
  type ThemePresetId,
} from '@brick/spec';

interface CompileDiagnostics {
  importErrors: string[];
  securityErrors: string[];
  contractErrors: string[];
  oxlintPassed: boolean;
  oxlintOutput: string;
  schemaErrors: string[];
  buildErrors: string[];
  warnings: string[];
}

interface CompileBrickResponse {
  ok: boolean;
  compileTimeMs: number;
  meta?: {
    name: string;
    label: string;
    category: string;
    description: string;
    tags: string[];
  };
  propsJsonSchema?: Record<string, unknown>;
  defaultProps?: Record<string, unknown>;
  bundleCode?: string;
  styleCss?: string;
  bundleSizeBytes: number;
  integritySha256?: string;
  usesBaseUi: boolean;
  usesMotion: boolean;
  diagnostics: CompileDiagnostics;
  compliance: {
    passed: boolean;
    checks: Array<{ rule: string; passed: boolean; detail: string }>;
  };
}

interface CodeBrickUploadPanelProps {
  brandTheme: BrandThemeTokens;
  customBricks: CustomBrickSpec[];
  onSavedCustomBricks: (items: CustomBrickSpec[]) => void;
  onInsertIntoCanvas: (spec: CustomBrickSpec) => void;
  onClose: () => void;
  initialDraft?: { schemaSource: string; componentSource: string } | null;
}

const DEFAULT_SCHEMA_SNIPPET = `import { z } from 'zod';
import { baseBrickPropsSchema, type BrickCatalogEntry } from '@brick/spec';

export const flashVoucherCardSchema = baseBrickPropsSchema.extend({
  badge: z.string().max(24).default('限时加赠').describe('顶部短角标'),
  title: z.string().min(2).max(40).default('联名礼盒盲盒加赠区').describe('模块主标题'),
  subtitle: z.string().max(140).default('下单任意咖啡礼盒，任选一款门店限定周边随箱发出').describe('模块副标题'),
  price: z.string().default('¥168').describe('活动特惠价'),
  ctaText: z.string().max(16).default('锁定联名礼遇').describe('按钮文案'),
  ctaUrl: z.string().default('#lead-form').describe('跳转链接或锚点'),
  gifts: z
    .array(z.object({ name: z.string(), note: z.string() }))
    .default([
      { name: '手冲玻璃分享壶', note: '耐热高硼硅 400ml' },
      { name: '限定双层陶瓷杯', note: '手工哑光釉面' },
      { name: '精品挂耳体验装', note: '3 种产区风味' },
    ])
    .describe('可选赠品清单'),
});

export type FlashVoucherCardProps = z.infer<typeof flashVoucherCardSchema>;

export const flashVoucherCardCatalogEntry: BrickCatalogEntry<typeof flashVoucherCardSchema> = {
  meta: {
    name: 'FlashVoucherCard',
    label: '联名盲盒加赠卡',
    category: 'promotion',
    description: '支持点击切换赠品的真实 React 沙箱互动营销积木',
    tags: ['源码组件', '互动', '加赠'],
    supportedViewports: ['h5', 'pc'],
    isConversionBlock: true,
  },
  propsSchema: flashVoucherCardSchema,
  defaultProps: {
    visibility: 'all',
    badge: '限时加赠',
    title: '联名礼盒盲盒加赠区',
    subtitle: '下单任意咖啡礼盒，任选一款门店限定周边随箱发出',
    price: '¥168',
    ctaText: '锁定联名礼遇',
    ctaUrl: '#lead-form',
    gifts: [
      { name: '手冲玻璃分享壶', note: '耐热高硼硅 400ml' },
      { name: '限定双层陶瓷杯', note: '手工哑光釉面' },
      { name: '精品挂耳体验装', note: '3 种产区风味' },
    ],
  },
};
`;

const DEFAULT_COMPONENT_SNIPPET = `import React, { useState } from 'react';
import { ArrowRight, Check, Gift } from 'lucide-react';
import { resolveBrickColors, visibilityClassName } from '@brick/spec';
import type { FlashVoucherCardProps } from './schema.js';

export const FlashVoucherCard: React.FC<FlashVoucherCardProps> = ({
  visibility,
  buttonBgColor,
  buttonTextColor,
  numberColor,
  badge,
  title,
  subtitle,
  price,
  ctaText,
  ctaUrl,
  gifts = [],
}) => {
  const [picked, setPicked] = useState(0);
  const colors = resolveBrickColors(
    { buttonBgColor, buttonTextColor, numberColor },
    {
      buttonBg: 'var(--brick-primary)',
      buttonText: 'var(--brick-on-primary)',
      numberColor: 'var(--brick-primary)',
    },
  );

  return (
    <section
      className={\`\${visibilityClassName(visibility)} @container py-10 @2xl:py-14\`}
      style={{
        backgroundColor: 'var(--brick-surface)',
        color: 'var(--brick-text)',
        borderBottom: '1px solid var(--brick-border)',
      }}
    >
      <div className="mx-auto max-w-5xl px-5 @2xl:px-8">
        <div
          className="grid grid-cols-1 gap-6 p-6 @2xl:grid-cols-12 @2xl:items-center @2xl:p-9"
          style={{
            backgroundColor: 'var(--brick-surface-elevated)',
            border: '1px solid var(--brick-border)',
            borderRadius: 'var(--brick-radius-lg)',
          }}
        >
          <div className="@2xl:col-span-7">
            {badge && (
              <span
                className="mb-3 inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-bold"
                style={{
                  backgroundColor: 'var(--brick-primary-tint)',
                  color: 'var(--brick-primary)',
                  borderRadius: 'calc(var(--brick-radius) * 0.6)',
                }}
              >
                <Gift className="h-3.5 w-3.5" />
                <span>{badge}</span>
              </span>
            )}
            <h2
              className="text-2xl font-extrabold tracking-tight @2xl:text-3xl"
              style={{ fontFamily: 'var(--brick-font-display)' }}
            >
              {title}
            </h2>
            {subtitle && (
              <p className="mt-2 text-sm leading-relaxed" style={{ color: 'var(--brick-text-muted)' }}>
                {subtitle}
              </p>
            )}
            <div className="mt-5 grid grid-cols-1 gap-2 @lg:grid-cols-3">
              {gifts.map((g, idx) => {
                const active = idx === picked;
                return (
                  <button
                    key={\`\${g.name}-\${idx}\`}
                    type="button"
                    onClick={() => setPicked(idx)}
                    className="flex cursor-pointer flex-col items-start p-3 text-left transition-all"
                    style={{
                      backgroundColor: active ? 'var(--brick-primary-tint)' : 'var(--brick-surface)',
                      border: active ? '1.5px solid var(--brick-primary)' : '1px solid var(--brick-border)',
                      borderRadius: 'var(--brick-radius)',
                    }}
                  >
                    <div className="flex w-full items-center justify-between gap-1 text-xs font-bold">
                      <span>{g.name}</span>
                      {active && <Check className="h-3.5 w-3.5 shrink-0" style={{ color: 'var(--brick-primary)' }} />}
                    </div>
                    <span className="mt-1 text-[11px]" style={{ color: 'var(--brick-text-muted)' }}>
                      {g.note}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          <div
            className="flex flex-col justify-between gap-4 p-5 @2xl:col-span-5"
            style={{
              backgroundColor: 'var(--brick-surface)',
              border: '1px solid var(--brick-border)',
              borderRadius: 'var(--brick-radius)',
            }}
          >
            <div>
              <div className="text-xs font-medium" style={{ color: 'var(--brick-text-muted)' }}>
                已选加赠：{gifts[picked]?.name || '默认礼遇'}
              </div>
              <div className="mt-1 text-4xl font-extrabold tracking-tight tabular-nums" style={{ color: colors.numberColor }}>
                {price}
              </div>
            </div>
            {ctaText && (
              <a
                href={ctaUrl || '#lead-form'}
                className="inline-flex w-full items-center justify-center gap-2 px-5 py-3 text-sm font-bold transition-opacity hover:opacity-90"
                style={{
                  backgroundColor: colors.buttonBg,
                  color: colors.buttonText,
                  borderRadius: 'var(--brick-radius)',
                }}
              >
                <span>{ctaText}</span>
                <ArrowRight className="h-4 w-4" />
              </a>
            )}
          </div>
        </div>
      </div>
    </section>
  );
};
`;

export const CodeBrickUploadPanel: React.FC<CodeBrickUploadPanelProps> = ({
  brandTheme,
  customBricks,
  onSavedCustomBricks,
  onInsertIntoCanvas,
  onClose,
  initialDraft,
}) => {
  const [schemaSource, setSchemaSource] = useState(
    () => initialDraft?.schemaSource || DEFAULT_SCHEMA_SNIPPET,
  );
  const [componentSource, setComponentSource] = useState(
    () => initialDraft?.componentSource || DEFAULT_COMPONENT_SNIPPET,
  );
  const [activeFileTab, setActiveFileTab] = useState<'index.tsx' | 'schema.ts'>('index.tsx');
  const [versionInput, setVersionInput] = useState('');
  const [changelog, setChangelog] = useState('');

  const [compiling, setCompiling] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [rollingBackKey, setRollingBackKey] = useState('');
  const [compileRes, setCompileRes] = useState<CompileBrickResponse | null>(null);
  const [errorMsg, setErrorMsg] = useState('');
  const [toastMsg, setToastMsg] = useState('');
  const [showMcpTip, setShowMcpTip] = useState(false);

  const [stageTab, setStageTab] = useState<'sandbox' | 'diagnostics'>('sandbox');
  const [previewViewport, setPreviewViewport] = useState<'pc' | 'h5'>('pc');
  const [previewPreset, setPreviewPreset] = useState<ThemePresetId>(brandTheme.preset);
  const [rightTab, setRightTab] = useState<'publish' | 'library'>('publish');
  const [expandedHistoryName, setExpandedHistoryName] = useState<string>('');
  const [pendingDeleteBrick, setPendingDeleteBrick] = useState<CustomBrickSpec | null>(null);
  const [deletingBrick, setDeletingBrick] = useState(false);

  const [testColors, setTestColors] = useState({
    buttonBgColor: '',
    buttonTextColor: '',
    numberColor: '',
  });

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const codeBricks = useMemo(
    () => customBricks.filter((b) => isCodeCustomBrick(b)),
    [customBricks],
  );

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

  const livePreviewProps = useMemo(
    () => ({
      ...compileRes?.defaultProps,
      buttonBgColor: testColors.buttonBgColor,
      buttonTextColor: testColors.buttonTextColor,
      numberColor: testColors.numberColor,
    }),
    [compileRes?.defaultProps, testColors],
  );

  const runCompile = useCallback(
    async (schema?: string, comp?: string) => {
      const targetSchema = schema ?? schemaSource;
      const targetComp = comp ?? componentSource;
      setCompiling(true);
      setErrorMsg('');
      setToastMsg('');
      try {
        const res = await fetch('/api/custom-bricks/compile', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ schemaSource: targetSchema, componentSource: targetComp }),
        });
        const data = (await res.json()) as CompileBrickResponse & { error?: string };
        if (!data || !data.compliance) {
          throw new Error(data?.error || '编译服务响应异常');
        }
        setCompileRes(data);
        setStageTab(data.ok ? 'sandbox' : 'diagnostics');
        if (!data.ok) {
          setErrorMsg('编译或安全门禁未通过，请在中间「编译与安全诊断」查看具体原因。');
        }
      } catch (err: any) {
        setErrorMsg(err?.message || '编译失败');
      } finally {
        setCompiling(false);
      }
    },
    [componentSource, schemaSource],
  );

  // Auto-compile starter snippet on first mount so user sees live sandbox preview right away
  const autoCompiledRef = useRef(false);
  useEffect(() => {
    if (autoCompiledRef.current) return undefined;
    autoCompiledRef.current = true;
    const timer = window.setTimeout(() => {
      void runCompile(DEFAULT_SCHEMA_SNIPPET, DEFAULT_COMPONENT_SNIPPET);
    }, 0);
    return () => window.clearTimeout(timer);
  }, [runCompile]);

  const handleLoadScaffold = async () => {
    setErrorMsg('');
    setToastMsg('');
    const suffix = Math.floor(10 + Math.random() * 89);
    const res = await fetch('/api/custom-bricks/scaffold', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: `CustomPromoWidget${suffix}`,
        label: `互动闪购卡${suffix}`,
        category: 'promotion',
        description: '支持点击切换权益标签、OKLCH 换肤与按钮/数字自定义色的源码积木',
      }),
    });
    if (res.ok) {
      const data = await res.json();
      setSchemaSource(data.schemaSource);
      setComponentSource(data.componentSource);
      setVersionInput('');
      setChangelog('从标准脚手架创建');
      await runCompile(data.schemaSource, data.componentSource);
    }
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []);
    if (files.length === 0) return;
    setErrorMsg('');
    setToastMsg('');

    let nextSchema = schemaSource;
    let nextComp = componentSource;
    let updated = false;

    try {
      for (const file of files) {
        if (file.name.endsWith('.zip')) {
          const zip = await JSZip.loadAsync(file);
          const entries = Object.values(zip.files).filter((f) => !f.dir);
          const schemaEntry = entries.find((f) => /(^|\/)schema\.ts$/i.test(f.name));
          const compEntry = entries.find((f) => /(^|\/)(index|component)\.tsx$/i.test(f.name) || f.name.endsWith('.tsx'));
          if (schemaEntry) {
            nextSchema = await schemaEntry.async('text');
            updated = true;
          }
          if (compEntry) {
            nextComp = await compEntry.async('text');
            updated = true;
          }
        } else if (file.name.endsWith('.tsx') || file.name.endsWith('.jsx')) {
          nextComp = await file.text();
          updated = true;
        } else if (file.name.endsWith('.ts')) {
          nextSchema = await file.text();
          updated = true;
        }
      }

      if (updated) {
        setSchemaSource(nextSchema);
        setComponentSource(nextComp);
        setToastMsg(`已载入上传源码文件，正在自动编译校验…`);
        await runCompile(nextSchema, nextComp);
      } else {
        setErrorMsg('未在上传文件中识别到 schema.ts 或 .tsx 组件文件');
      }
    } catch (err: any) {
      setErrorMsg(`解析上传文件失败：${err?.message || '格式错误'}`);
    } finally {
      e.target.value = '';
    }
  };

  const handlePublish = async (insertAfter: boolean) => {
    if (publishing) return;
    setPublishing(true);
    setErrorMsg('');
    setToastMsg('');
    try {
      const res = await fetch('/api/custom-bricks/code', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          schemaSource,
          componentSource,
          version: versionInput.trim() || undefined,
          changelog: changelog.trim() || undefined,
          sourceOrigin: 'studio',
        }),
      });
      const data = await res.json();
      if (data?.compileResult) {
        setCompileRes(data.compileResult as CompileBrickResponse);
      }
      if (!res.ok) {
        setStageTab('diagnostics');
        throw new Error(data?.error || '发布失败');
      }
      onSavedCustomBricks(data.items as CustomBrickSpec[]);
      setVersionInput('');
      setChangelog('');
      setToastMsg(`已编译并发布「${data.saved.label}」v${data.version} 到组件库！`);
      if (insertAfter) {
        onInsertIntoCanvas(data.saved as CustomBrickSpec);
        onClose();
      }
    } catch (err: any) {
      setErrorMsg(err?.message || '发布失败');
    } finally {
      setPublishing(false);
    }
  };

  const handleLoadVersionSource = async (name: string, version: string) => {
    setErrorMsg('');
    const res = await fetch(
      `/api/custom-bricks/code/${encodeURIComponent(name)}/versions/${encodeURIComponent(version)}/source`,
    );
    if (!res.ok) {
      setErrorMsg(`加载 ${name}@${version} 源码失败`);
      return;
    }
    const data = await res.json();
    setSchemaSource(data.schemaSource);
    setComponentSource(data.componentSource);
    setRightTab('publish');
    setToastMsg(`已加载 ${name} v${version} 源码到编辑器`);
    await runCompile(data.schemaSource, data.componentSource);
  };

  const handleRollback = async (name: string, version: string) => {
    setRollingBackKey(`${name}@${version}`);
    setErrorMsg('');
    try {
      const res = await fetch(`/api/custom-bricks/code/${encodeURIComponent(name)}/rollback`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ version }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || '回滚失败');
      onSavedCustomBricks(data.items as CustomBrickSpec[]);
      setToastMsg(`已将「${data.rolledBack.label}」原子回滚至 v${version}`);
    } catch (err: any) {
      setErrorMsg(err?.message || '回滚失败');
    } finally {
      setRollingBackKey('');
    }
  };

  const handleConfirmDeleteSaved = async () => {
    if (!pendingDeleteBrick || deletingBrick) return;
    setDeletingBrick(true);
    setErrorMsg('');
    try {
      const res = await fetch(`/api/custom-bricks/${encodeURIComponent(pendingDeleteBrick.id)}`, {
        method: 'DELETE',
      });
      if (!res.ok) {
        const data = await res.json().catch(() => null);
        throw new Error(data?.error || '删除源码组件失败');
      }
      const data = await res.json();
      onSavedCustomBricks(data.items as CustomBrickSpec[]);
      setPendingDeleteBrick(null);
    } catch (err: any) {
      setErrorMsg(err?.message || '删除源码组件失败');
    } finally {
      setDeletingBrick(false);
    }
  };

  const totalDiagErrors = compileRes
    ? compileRes.diagnostics.importErrors.length +
      compileRes.diagnostics.securityErrors.length +
      compileRes.diagnostics.contractErrors.length +
      compileRes.diagnostics.schemaErrors.length +
      compileRes.diagnostics.buildErrors.length +
      (compileRes.diagnostics.oxlintPassed ? 0 : 1)
    : 0;

  return (
    <div className="grid min-h-0 flex-1 grid-cols-1 lg:grid-cols-[380px_minmax(0,1fr)_270px]">
      {/* Left: Code Upload & Dual-File Editor */}
      <div className="flex min-h-0 min-w-0 flex-col border-r border-[#e5e7eb] bg-[#fafbfc]">
        <div className="flex flex-wrap items-center justify-between gap-1.5 border-b border-[#e5e7eb] bg-white px-3 py-2">
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => setActiveFileTab('index.tsx')}
              className={`inline-flex cursor-pointer items-center gap-1 rounded px-2 py-1 font-mono text-[11px] font-semibold ${
                activeFileTab === 'index.tsx'
                  ? 'bg-[#0f1419] text-white'
                  : 'text-[#525866] hover:bg-[#f3f4f6]'
              }`}
            >
              <FileCode2 className="h-3 w-3" />
              <span>index.tsx</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveFileTab('schema.ts')}
              className={`inline-flex cursor-pointer items-center gap-1 rounded px-2 py-1 font-mono text-[11px] font-semibold ${
                activeFileTab === 'schema.ts'
                  ? 'bg-[#0f1419] text-white'
                  : 'text-[#525866] hover:bg-[#f3f4f6]'
              }`}
            >
              <Code2 className="h-3 w-3" />
              <span>schema.ts</span>
            </button>
          </div>

          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex cursor-pointer items-center gap-1 rounded border border-[#e5e7eb] bg-white px-2 py-1 text-[10.5px] font-medium text-[#0f1419] hover:border-[#0052ff]"
              title="上传 schema.ts + index.tsx 或 .zip 组件包"
            >
              <FolderUp className="h-3 w-3 text-[#0052ff]" />
              <span>上传文件/ZIP</span>
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept=".ts,.tsx,.zip"
              multiple
              className="hidden"
              onChange={(e) => void handleFileUpload(e)}
            />
            <button
              type="button"
              onClick={() => void handleLoadScaffold()}
              className="inline-flex cursor-pointer items-center gap-1 rounded border border-[#e5e7eb] bg-white px-2 py-1 text-[10.5px] font-medium text-[#374151] hover:border-[#0f1419]"
              title="生成一套合规脚手架模板"
            >
              <Sparkles className="h-3 w-3 text-[#0052ff]" />
              <span>脚手架</span>
            </button>
            <button
              type="button"
              onClick={() => setShowMcpTip((v) => !v)}
              className={`inline-flex cursor-pointer items-center gap-1 rounded border px-1.5 py-1 text-[10.5px] font-medium ${
                showMcpTip
                  ? 'border-[#0052ff] bg-[#edf3ff] text-[#003ecb]'
                  : 'border-[#e5e7eb] bg-white text-[#525866]'
              }`}
              title="查看外部 AI 通过 @brick/mcp-server 自动推送指南"
            >
              <Terminal className="h-3 w-3" />
              <span>MCP</span>
            </button>
          </div>
        </div>

        {showMcpTip && (
          <div className="border-b border-[#dbeafe] bg-[#eff6ff] px-3 py-2 text-[11px] leading-relaxed text-[#1e3a8a]">
            <div className="font-bold">外部 AI 编排接入（@brick/mcp-server）</div>
            <p className="mt-0.5 text-[10.5px]">
              启动 <code className="rounded bg-white/80 px-1 font-mono">pnpm mcp</code> 后，外部 IDE Agent 可依次调用{' '}
              <code className="rounded bg-white/80 px-1 font-mono">get_brick_spec</code> →{' '}
              <code className="rounded bg-white/80 px-1 font-mono">validate_brick_component</code> →{' '}
              <code className="rounded bg-white/80 px-1 font-mono">publish_brick_component</code> 直接热推送进本工作台。
            </p>
          </div>
        )}

        <div className="min-h-0 flex-1 bg-[#0f1419]">
          <textarea
            value={activeFileTab === 'index.tsx' ? componentSource : schemaSource}
            onChange={(e) =>
              activeFileTab === 'index.tsx'
                ? setComponentSource(e.target.value)
                : setSchemaSource(e.target.value)
            }
            spellCheck={false}
            className="h-full w-full resize-none border-0 bg-[#0f1419] p-3.5 font-mono text-[11.5px] leading-relaxed text-[#e5e7eb] outline-none"
            placeholder={
              activeFileTab === 'index.tsx'
                ? '在此粘贴或编辑 React 19 / TSX 组件代码…'
                : '在此粘贴或编辑基于 baseBrickPropsSchema 的 Zod schema.ts…'
            }
          />
        </div>

        <div className="space-y-2 border-t border-[#e5e7eb] bg-white p-3 text-xs">
          {errorMsg && (
            <div className="rounded-md border border-[#fecaca] bg-[#fef2f2] px-2.5 py-1.5 text-[11px] text-[#b91c1c]">
              {errorMsg}
            </div>
          )}
          {toastMsg && (
            <div className="rounded-md border border-[#bbf7d0] bg-[#f0fdf4] px-2.5 py-1.5 text-[11px] font-medium text-[#15803d]">
              {toastMsg}
            </div>
          )}
          <button
            type="button"
            disabled={compiling}
            onClick={() => void runCompile()}
            className="inline-flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-lg bg-[#0052ff] py-2 text-xs font-semibold text-white transition hover:bg-[#003ecb] disabled:opacity-50"
          >
            {compiling ? (
              <>
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                <span>AST 审计 + Oxlint + esbuild/Tailwind 编译中…</span>
              </>
            ) : (
              <>
                <Play className="h-3.5 w-3.5" />
                <span>编译并在安全沙箱试运行</span>
              </>
            )}
          </button>
        </div>
      </div>

      {/* Center: Isolated Sandbox Stage & Diagnostics */}
      <div className="flex min-h-0 min-w-0 flex-col">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#e5e7eb] bg-white px-4 py-2">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setStageTab('sandbox')}
              className={`inline-flex cursor-pointer items-center gap-1 rounded-md px-2.5 py-1 text-xs font-medium ${
                stageTab === 'sandbox' ? 'bg-[#0f1419] text-white' : 'text-[#525866] hover:bg-[#f7f8fa]'
              }`}
            >
              <Eye className="h-3.5 w-3.5" />
              <span>隔离沙箱预览</span>
            </button>
            <button
              type="button"
              onClick={() => setStageTab('diagnostics')}
              className={`inline-flex cursor-pointer items-center gap-1 rounded-md px-2.5 py-1 text-xs font-medium ${
                stageTab === 'diagnostics' ? 'bg-[#0f1419] text-white' : 'text-[#525866] hover:bg-[#f7f8fa]'
              }`}
            >
              {totalDiagErrors > 0 ? (
                <ShieldAlert className="h-3.5 w-3.5 text-[#dc2626]" />
              ) : (
                <ShieldCheck className="h-3.5 w-3.5 text-[#16a34a]" />
              )}
              <span>编译与安全诊断{totalDiagErrors > 0 ? ` (${totalDiagErrors})` : ''}</span>
            </button>
          </div>

          <div className="flex items-center gap-2">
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
                className={`cursor-pointer rounded px-2 py-0.5 ${
                  previewViewport === 'h5' ? 'bg-white text-[#0f1419] shadow-xs' : 'text-[#525866]'
                }`}
                title="H5 手机视口 (390px)"
              >
                <Smartphone className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setPreviewViewport('pc')}
                className={`cursor-pointer rounded px-2 py-0.5 ${
                  previewViewport === 'pc' ? 'bg-white text-[#0f1419] shadow-xs' : 'text-[#525866]'
                }`}
                title="PC 桌面视口"
              >
                <Monitor className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        </div>

        <div
          className="min-h-0 flex-1 overflow-auto p-4 sm:p-5"
          style={{
            backgroundColor: '#eceff4',
            backgroundImage: 'radial-gradient(rgba(15, 20, 25, 0.1) 1px, transparent 1px)',
            backgroundSize: '18px 18px',
          }}
        >
          {stageTab === 'diagnostics' ? (
            <div className="mx-auto max-w-3xl space-y-3">
              {!compileRes ? (
                <div className="rounded-xl border border-[#e5e7eb] bg-white p-6 text-center text-xs text-[#525866]">
                  点击左侧「编译并在安全沙箱试运行」查看 5 项门禁审计报告。
                </div>
              ) : (
                <>
                  <div className="rounded-xl border border-[#e5e7eb] bg-white p-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        {compileRes.ok ? (
                          <CheckCircle2 className="h-5 w-5 text-[#16a34a]" />
                        ) : (
                          <ShieldAlert className="h-5 w-5 text-[#dc2626]" />
                        )}
                        <div>
                          <div className="text-sm font-bold text-[#0f1419]">
                            {compileRes.ok ? '全部 5 项合规与安全编译门禁通过' : '发现安全或契约阻塞项，已阻止入库'}
                          </div>
                          <div className="text-[11px] text-[#525866]">
                            编译耗时 {compileRes.compileTimeMs}ms
                            {compileRes.bundleSizeBytes > 0
                              ? ` · 产物体积 ${(compileRes.bundleSizeBytes / 1024).toFixed(1)} KB`
                              : ''}
                            {compileRes.integritySha256
                              ? ` · SHA256 ${compileRes.integritySha256.slice(0, 12)}`
                              : ''}
                          </div>
                        </div>
                      </div>
                      <div className="flex gap-1.5 text-[10.5px]">
                        <span className="rounded bg-[#f3f4f6] px-2 py-0.5 font-mono text-[#374151]">
                          sandbox=&quot;allow-scripts&quot;
                        </span>
                        {compileRes.usesBaseUi && (
                          <span className="rounded bg-[#eff6ff] px-2 py-0.5 font-semibold text-[#1d4ed8]">
                            按需注入 Base UI
                          </span>
                        )}
                        {compileRes.usesMotion && (
                          <span className="rounded bg-[#f5f3ff] px-2 py-0.5 font-semibold text-[#6d28d9]">
                            按需注入 Motion
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="mt-3 space-y-1.5">
                      {compileRes.compliance.checks.map((ck) => (
                        <div
                          key={ck.rule}
                          className={`flex items-start justify-between gap-3 rounded-lg border px-3 py-2 text-xs ${
                            ck.passed
                              ? 'border-[#dcfce7] bg-[#f0fdf4]/70 text-[#166534]'
                              : 'border-[#fecaca] bg-[#fef2f2] text-[#991b1b]'
                          }`}
                        >
                          <span className="font-semibold">{ck.rule}</span>
                          <span className="text-right text-[11px]">{ck.detail}</span>
                        </div>
                      ))}
                    </div>
                  </div>

                  {[
                    { title: '依赖白名单拦截 (AST)', items: compileRes.diagnostics.importErrors },
                    { title: '安全沙箱违规 (AST)', items: compileRes.diagnostics.securityErrors },
                    { title: 'Brick 协议契约错误', items: compileRes.diagnostics.contractErrors },
                    { title: 'Zod Schema 提取错误', items: compileRes.diagnostics.schemaErrors },
                    { title: 'esbuild / TSX 编译错误', items: compileRes.diagnostics.buildErrors },
                  ]
                    .filter((g) => g.items.length > 0)
                    .map((group) => (
                      <div key={group.title} className="rounded-xl border border-[#fecaca] bg-white p-4">
                        <div className="text-xs font-bold text-[#b91c1c]">{group.title}</div>
                        <ul className="mt-2 list-disc space-y-1 pl-4 font-mono text-[11px] text-[#7f1d1d]">
                          {group.items.map((msg, i) => (
                            <li key={i}>{msg}</li>
                          ))}
                        </ul>
                      </div>
                    ))}

                  {!compileRes.diagnostics.oxlintPassed && (
                    <div className="rounded-xl border border-[#fecaca] bg-white p-4">
                      <div className="text-xs font-bold text-[#b91c1c]">Oxlint 静态分析输出</div>
                      <pre className="mt-2 max-h-48 overflow-auto rounded bg-[#0f1419] p-3 font-mono text-[11px] text-[#fca5a5]">
                        {compileRes.diagnostics.oxlintOutput}
                      </pre>
                    </div>
                  )}

                  {compileRes.diagnostics.warnings.length > 0 && (
                    <div className="rounded-xl border border-[#fde68a] bg-[#fffbeb] p-4">
                      <div className="flex items-center gap-1.5 text-xs font-bold text-[#92400e]">
                        <AlertTriangle className="h-3.5 w-3.5" />
                        <span>工程优化建议 ({compileRes.diagnostics.warnings.length})</span>
                      </div>
                      <ul className="mt-1.5 list-disc space-y-1 pl-4 text-[11px] text-[#92400e]">
                        {compileRes.diagnostics.warnings.map((w, i) => (
                          <li key={i}>{w}</li>
                        ))}
                      </ul>
                    </div>
                  )}
                </>
              )}
            </div>
          ) : compileRes?.ok && compileRes.meta && compileRes.bundleCode ? (
            <div
              className={`mx-auto overflow-hidden rounded-xl border border-[#d1d5db] bg-white shadow-xl transition-all ${
                previewViewport === 'h5' ? 'w-[390px] max-w-full' : 'w-full max-w-[960px]'
              }`}
            >
              <div className="flex items-center justify-between border-b border-[#e5e7eb] bg-[#f8fafc] px-3 py-1.5 text-[11px] text-[#525866]">
                <span className="font-mono">
                  sandbox=&quot;allow-scripts&quot; · {compileRes.meta.name}
                </span>
                <span>
                  {(compileRes.bundleSizeBytes / 1024).toFixed(1)} KB · {compileRes.compileTimeMs}ms
                </span>
              </div>
              <SandboxBrickHost
                componentName={compileRes.meta.name}
                label={compileRes.meta.label}
                version="preview"
                inlineBundleCode={compileRes.bundleCode}
                inlineStyleCss={compileRes.styleCss ?? ''}
                usesBaseUi={compileRes.usesBaseUi}
                usesMotion={compileRes.usesMotion}
                props={livePreviewProps}
                themeOverride={previewTheme}
                mode="preview"
              />
            </div>
          ) : (
            <div className="mx-auto mt-16 max-w-md rounded-xl border border-[#e5e7eb] bg-white p-8 text-center shadow-xs">
              <Code2 className="mx-auto h-8 w-8 text-[#0052ff]" />
              <h3 className="mt-3 text-sm font-bold text-[#0f1419]">真实代码安全沙箱预览区</h3>
              <p className="mt-2 text-xs leading-relaxed text-[#525866]">
                在左侧编辑或上传 <code className="rounded bg-[#f3f4f6] px-1">schema.ts</code> +{' '}
                <code className="rounded bg-[#f3f4f6] px-1">index.tsx</code>，点击编译后将在无同源权限的隔离{' '}
                <code className="rounded bg-[#f3f4f6] px-1">iframe</code> 中实时渲染并验证 OKLCH 换肤与交互。
              </p>
            </div>
          )}
        </div>

        {/* Bottom Compliance Status Strip */}
        {compileRes && (
          <div className="border-t border-[#e5e7eb] bg-white px-4 py-2.5">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px]">
              <span
                className={`inline-flex items-center gap-1 font-bold ${
                  compileRes.ok ? 'text-[#15803d]' : 'text-[#dc2626]'
                }`}
              >
                {compileRes.ok ? <ShieldCheck className="h-3.5 w-3.5" /> : <ShieldAlert className="h-3.5 w-3.5" />}
                <span>{compileRes.ok ? '沙箱合规编译通过' : '校验未通过'}</span>
              </span>
              {compileRes.compliance.checks.map((ck) => (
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

      {/* Right: Publish Form & Versioned Code Brick Library */}
      <div className="flex min-h-0 min-w-0 flex-col border-l border-[#e5e7eb] bg-white">
        <div className="grid grid-cols-2 border-b border-[#e5e7eb] p-1.5">
          <button
            type="button"
            onClick={() => setRightTab('publish')}
            className={`cursor-pointer rounded-md py-1.5 text-xs font-semibold ${
              rightTab === 'publish' ? 'bg-[#0f1419] text-white' : 'text-[#525866]'
            }`}
          >
            版本发布
          </button>
          <button
            type="button"
            onClick={() => setRightTab('library')}
            className={`cursor-pointer rounded-md py-1.5 text-xs font-semibold ${
              rightTab === 'library' ? 'bg-[#0f1419] text-white' : 'text-[#525866]'
            }`}
          >
            源码组件 ({codeBricks.length})
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-3.5 text-xs">
          {rightTab === 'publish' ? (
            <div className="space-y-3">
              {compileRes?.meta ? (
                <div className="rounded-lg border border-[#e5e7eb] bg-[#fafbfc] p-3">
                  <div className="font-bold text-[#0f1419]">{compileRes.meta.label}</div>
                  <div className="mt-0.5 font-mono text-[10.5px] text-[#003ecb]">
                    {compileRes.meta.name} · {compileRes.meta.category}
                  </div>
                  <p className="mt-1.5 text-[11px] leading-relaxed text-[#525866]">
                    {compileRes.meta.description}
                  </p>
                </div>
              ) : (
                <div className="rounded-lg border border-dashed border-[#d1d5db] p-3 text-[11px] text-[#6b7280]">
                  先点击「编译并在安全沙箱试运行」解析组件契约元数据。
                </div>
              )}

              <div>
                <label className="mb-1 block font-medium text-[#525866]">版本号（留空自动递增 SemVer）</label>
                <input
                  value={versionInput}
                  onChange={(e) => setVersionInput(e.target.value)}
                  placeholder="例如：1.0.0"
                  className="w-full rounded border border-[#e5e7eb] px-2.5 py-1.5 font-mono text-xs outline-none focus:border-[#0052ff]"
                />
              </div>

              <div>
                <label className="mb-1 block font-medium text-[#525866]">版本更新说明（Changelog）</label>
                <textarea
                  rows={2}
                  value={changelog}
                  onChange={(e) => setChangelog(e.target.value)}
                  placeholder="例如：新增赠品切换互动与 H5 紧凑排版"
                  className="w-full resize-none rounded border border-[#e5e7eb] p-2 text-xs outline-none focus:border-[#0052ff]"
                />
              </div>

              <div className="space-y-2.5 rounded-lg border border-[#e5e7eb] bg-[#fafbfc] p-2.5">
                <div className="text-[11px] font-semibold text-[#0f1419]">实时色板透传测试</div>
                <ColorPickerField
                  label="按钮背景色"
                  fieldKey="buttonBgColor"
                  value={testColors.buttonBgColor}
                  onChange={(v) => setTestColors((prev) => ({ ...prev, buttonBgColor: v }))}
                />
                <ColorPickerField
                  label="数字 / 价格色"
                  fieldKey="numberColor"
                  value={testColors.numberColor}
                  onChange={(v) => setTestColors((prev) => ({ ...prev, numberColor: v }))}
                />
              </div>
            </div>
          ) : codeBricks.length === 0 ? (
            <p className="py-10 text-center text-[#6b7280]">
              还没有已发布的源码沙箱组件。在左侧编译通过后即可版本化入库并在所有页面复用。
            </p>
          ) : (
            <div className="space-y-2.5">
              {codeBricks.map((item) => {
                const activeVer = item.codeMeta?.activeVersion ?? '1.0.0';
                const versions = item.codeMeta?.versions ?? [];
                const isExpanded = expandedHistoryName === item.name;
                return (
                  <div key={item.id} className="rounded-lg border border-[#e5e7eb] bg-[#fafbfc] p-3">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span className="truncate font-bold text-[#0f1419]">{item.label}</span>
                          <span className="shrink-0 rounded bg-[#edf3ff] px-1.5 py-0.5 font-mono text-[9.5px] font-bold text-[#003ecb]">
                            v{activeVer}
                          </span>
                        </div>
                        <div className="mt-0.5 font-mono text-[10px] text-[#6b7280]">
                          {item.name} · {((item.codeMeta?.bundleSizeBytes ?? 0) / 1024).toFixed(1)}KB
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => setPendingDeleteBrick(item)}
                        className="cursor-pointer rounded p-1 text-[#6b7280] hover:bg-[#fee2e2] hover:text-[#dc2626]"
                        title="删除组件"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>

                    <p className="mt-1.5 line-clamp-2 text-[11px] text-[#525866]">{item.description}</p>

                    <div className="mt-2.5 flex gap-1.5">
                      <button
                        type="button"
                        onClick={() => void handleLoadVersionSource(item.name, activeVer)}
                        className="flex-1 cursor-pointer rounded border border-[#e5e7eb] bg-white py-1 text-[11px] font-medium hover:border-[#0f1419]"
                      >
                        加载源码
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

                    {versions.length > 0 && (
                      <div className="mt-2 border-t border-[#e5e7eb] pt-2">
                        <button
                          type="button"
                          onClick={() => setExpandedHistoryName(isExpanded ? '' : item.name)}
                          className="inline-flex cursor-pointer items-center gap-1 text-[10.5px] font-semibold text-[#525866] hover:text-[#0f1419]"
                        >
                          <History className="h-3 w-3" />
                          <span>版本历史与回滚 ({versions.length})</span>
                        </button>

                        {isExpanded && (
                          <div className="mt-2 space-y-1.5">
                            {versions.map((v) => {
                              const isCurrent = v.version === activeVer;
                              return (
                                <div
                                  key={v.version}
                                  className="flex items-center justify-between gap-1.5 rounded border border-[#e5e7eb] bg-white px-2 py-1.5 text-[10.5px]"
                                >
                                  <div className="min-w-0">
                                    <div className="flex items-center gap-1 font-mono font-bold text-[#0f1419]">
                                      <span>v{v.version}</span>
                                      {isCurrent && (
                                        <span className="rounded bg-[#dcfce7] px-1 text-[9px] text-[#15803d]">
                                          生效中
                                        </span>
                                      )}
                                    </div>
                                    <div className="truncate text-[10px] text-[#6b7280]">
                                      {v.changelog || v.sourceOrigin}
                                    </div>
                                  </div>
                                  <div className="flex shrink-0 items-center gap-1">
                                    <button
                                      type="button"
                                      onClick={() => void handleLoadVersionSource(item.name, v.version)}
                                      className="cursor-pointer rounded border border-[#e5e7eb] px-1.5 py-0.5 text-[10px] text-[#374151] hover:border-[#0f1419]"
                                    >
                                      查看
                                    </button>
                                    {!isCurrent && (
                                      <button
                                        type="button"
                                        disabled={rollingBackKey === `${item.name}@${v.version}`}
                                        onClick={() => void handleRollback(item.name, v.version)}
                                        className="inline-flex cursor-pointer items-center gap-0.5 rounded bg-[#fef3c7] px-1.5 py-0.5 text-[10px] font-semibold text-[#92400e] hover:bg-[#fde68a]"
                                      >
                                        <RotateCcw className="h-2.5 w-2.5" />
                                        <span>回滚</span>
                                      </button>
                                    )}
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Publish Footer */}
        {rightTab === 'publish' && (
          <div className="space-y-1.5 border-t border-[#e5e7eb] p-3">
            <button
              type="button"
              disabled={publishing || !compileRes?.ok}
              onClick={() => void handlePublish(true)}
              className="inline-flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-md bg-[#0f1419] py-2 text-xs font-semibold text-white transition hover:bg-[#0052ff] disabled:opacity-45"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>{publishing ? '发布入库中…' : '发布新版本并插入画布'}</span>
            </button>
            <button
              type="button"
              disabled={publishing || !compileRes?.ok}
              onClick={() => void handlePublish(false)}
              className="inline-flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-md border border-[#e5e7eb] bg-white py-1.5 text-xs font-medium text-[#0f1419] hover:border-[#0f1419] disabled:opacity-45"
            >
              <Save className="h-3.5 w-3.5" />
              <span>仅发布版本到组件库</span>
            </button>
          </div>
        )}
      </div>

      <ConfirmDialog
        open={Boolean(pendingDeleteBrick)}
        title="删除源码沙箱组件？"
        description={
          pendingDeleteBrick
            ? `确定要永久删除源码组件「${pendingDeleteBrick.label}」(${pendingDeleteBrick.name}) 及其所有历史版本产物吗？此操作不可撤销。`
            : ''
        }
        confirmLabel="确认删除组件"
        busy={deletingBrick}
        onConfirm={handleConfirmDeleteSaved}
        onCancel={() => setPendingDeleteBrick(null)}
      />
    </div>
  );
};
