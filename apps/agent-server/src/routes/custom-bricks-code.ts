import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Hono } from 'hono';
import { z } from 'zod';
import {
  compileBrickComponent,
  getSandboxRuntimeBundle,
  type SandboxRuntimeChunk,
} from '@brick/compiler';
import { BrickCategorySchema } from '@brick/spec';
import {
  getCodeBrickArtifact,
  getCodeBrickVersions,
  publishCodeBrickVersion,
  rollbackCodeBrickVersion,
} from '../store/custom-bricks.js';

const currentDir = dirname(fileURLToPath(import.meta.url));
const WORKSPACE_ROOT = resolve(currentDir, '../../../..');

export const customBrickCodeRoutes = new Hono();

const compileReqSchema = z.object({
  schemaSource: z.string().min(10, '请提供有效的 schema.ts 源码'),
  componentSource: z.string().min(10, '请提供有效的 index.tsx 源码'),
});

const publishReqSchema = compileReqSchema.extend({
  version: z
    .string()
    .regex(/^\d+\.\d+\.\d+$/, '版本号需为 SemVer 格式如 1.0.0')
    .optional(),
  changelog: z.string().max(160).optional(),
  sourceOrigin: z.enum(['studio', 'mcp', 'ai', 'upload']).default('studio'),
});

const scaffoldReqSchema = z.object({
  name: z.string().min(3).max(40).default('FlashSaleWidget'),
  label: z.string().min(2).max(20).default('闪购互动卡片'),
  category: BrickCategorySchema.default('promotion'),
  description: z.string().min(4).max(120).default('带实时互动切换与主题换肤的自定义营销积木'),
});

function buildStarterCodeTemplate(params: z.infer<typeof scaffoldReqSchema>) {
  const cleanName = params.name.replace(/[^a-zA-Z0-9]/g, '') || 'FlashSaleWidget';
  const pascal = cleanName.charAt(0).toUpperCase() + cleanName.slice(1);
  const camel = pascal.charAt(0).toLowerCase() + pascal.slice(1);

  const schemaSource = `import { z } from 'zod';
import { baseBrickPropsSchema, type BrickCatalogEntry } from '@brick/spec';

export const ${camel}Schema = baseBrickPropsSchema.extend({
  badge: z.string().max(24).default('限时首发').describe('顶部短角标'),
  title: z.string().min(2).max(40).default(${JSON.stringify(params.label)}).describe('区块主标题'),
  subtitle: z.string().max(140).default(${JSON.stringify(params.description)}).describe('副标题说明'),
  price: z.string().default('¥168').describe('活动特惠价'),
  originalPrice: z.string().default('¥268').describe('划线原价'),
  ctaText: z.string().max(16).default('立即锁定特惠').describe('主转化按钮文案'),
  ctaUrl: z.string().default('#lead-form').describe('按钮跳转链接或锚点'),
  highlights: z
    .array(
      z.object({
        label: z.string().default('核心卖点'),
        value: z.string().default('48h 顺丰直发'),
      }),
    )
    .default([
      { label: '发货承诺', value: '48h 现烘直发' },
      { label: '品质保障', value: '破损包赔' },
      { label: '会员礼遇', value: '赠手冲滤纸' },
    ])
    .describe('亮点指标列表'),
});

export type ${pascal}Props = z.infer<typeof ${camel}Schema>;

export const ${camel}CatalogEntry: BrickCatalogEntry<typeof ${camel}Schema> = {
  meta: {
    name: ${JSON.stringify(pascal)},
    label: ${JSON.stringify(params.label)},
    category: ${JSON.stringify(params.category)},
    description: ${JSON.stringify(params.description)},
    tags: ['源码组件', '互动', ${JSON.stringify(params.label)}],
    supportedViewports: ['h5', 'pc'],
    isConversionBlock: true,
  },
  propsSchema: ${camel}Schema,
  defaultProps: {
    visibility: 'all',
    badge: '限时首发',
    title: ${JSON.stringify(params.label)},
    subtitle: ${JSON.stringify(params.description)},
    price: '¥168',
    originalPrice: '¥268',
    ctaText: '立即锁定特惠',
    ctaUrl: '#lead-form',
    highlights: [
      { label: '发货承诺', value: '48h 现烘直发' },
      { label: '品质保障', value: '破损包赔' },
      { label: '会员礼遇', value: '赠手冲滤纸' },
    ],
  },
  fieldHints: {
    subtitle: { label: '副标题说明', widget: 'textarea' },
    ctaUrl: { label: '按钮跳转链接', widget: 'url' },
  },
};
`;

  const componentSource = `import React, { useState } from 'react';
import { ArrowRight, CheckCircle2, Sparkles } from 'lucide-react';
import { resolveBrickColors, visibilityClassName } from '@brick/spec';
import type { ${pascal}Props } from './schema.js';

export const ${pascal}: React.FC<${pascal}Props> = ({
  visibility,
  buttonBgColor,
  buttonTextColor,
  numberColor,
  badge,
  title,
  subtitle,
  price,
  originalPrice,
  ctaText,
  ctaUrl,
  highlights = [],
}) => {
  const [selectedIdx, setSelectedIdx] = useState(0);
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
                <Sparkles className="h-3.5 w-3.5" />
                <span>{badge}</span>
              </span>
            )}

            <h2
              className="text-2xl font-extrabold tracking-tight @2xl:text-3xl"
              style={{ fontFamily: 'var(--brick-font-display)', color: 'var(--brick-text)' }}
            >
              {title}
            </h2>

            {subtitle && (
              <p className="mt-2.5 text-sm leading-relaxed @2xl:text-base" style={{ color: 'var(--brick-text-muted)' }}>
                {subtitle}
              </p>
            )}

            {Array.isArray(highlights) && highlights.length > 0 && (
              <div className="mt-5 flex flex-wrap gap-2">
                {highlights.map((item, idx) => {
                  const active = idx === selectedIdx;
                  return (
                    <button
                      key={\`\${item.label}-\${idx}\`}
                      type="button"
                      onClick={() => setSelectedIdx(idx)}
                      className="inline-flex cursor-pointer items-center gap-1.5 px-3 py-1.5 text-xs font-semibold transition-all"
                      style={{
                        backgroundColor: active ? 'var(--brick-primary)' : 'var(--brick-surface)',
                        color: active ? 'var(--brick-on-primary)' : 'var(--brick-text)',
                        border: '1px solid var(--brick-border)',
                        borderRadius: 'var(--brick-radius)',
                      }}
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      <span>{item.label}：{item.value}</span>
                    </button>
                  );
                })}
              </div>
            )}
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
                本场活动专享价
              </div>
              <div className="mt-1 flex items-baseline gap-2 tabular-nums">
                <span className="text-4xl font-extrabold tracking-tight" style={{ color: colors.numberColor }}>
                  {price}
                </span>
                {originalPrice && (
                  <span className="text-sm line-through" style={{ color: 'var(--brick-text-muted)' }}>
                    {originalPrice}
                  </span>
                )}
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

  return { pascalName: pascal, schemaSource, componentSource };
}

/**
 * Serves pre-compiled isolated Sandbox Vendor Runtimes (core / antd / motion).
 */
customBrickCodeRoutes.get('/sandbox/runtime/:chunkFile', async (c) => {
  const file = c.req.param('chunkFile');
  const map: Record<string, SandboxRuntimeChunk> = {
    'core.js': 'core',
    'antd.js': 'antd',
    'motion.js': 'motion',
  };
  const chunk = map[file];
  if (!chunk) {
    return c.json({ error: 'Unknown sandbox runtime chunk' }, 404);
  }
  try {
    const code = await getSandboxRuntimeBundle({ chunk, workspaceRoot: WORKSPACE_ROOT });
    c.header('Content-Type', 'application/javascript; charset=utf-8');
    c.header('Cache-Control', 'public, max-age=3600');
    return c.body(code);
  } catch (err: any) {
    return c.json({ error: err?.message || '构建沙箱运行时失败' }, 500);
  }
});

/**
 * Generates a starter Brick-Spec compliant `schema.ts` + `index.tsx` template for Studio Workbench.
 */
customBrickCodeRoutes.post('/custom-bricks/scaffold', async (c) => {
  const raw = await c.req.json().catch(() => ({}));
  const parsed = scaffoldReqSchema.safeParse(raw);
  if (!parsed.success) {
    return c.json({ error: '参数校验失败', issues: parsed.error.issues }, 400);
  }
  return c.json(buildStarterCodeTemplate(parsed.data));
});

/**
 * Compiles & audits candidate custom component code WITHOUT persisting (for live preview & diagnostics).
 */
customBrickCodeRoutes.post('/custom-bricks/compile', async (c) => {
  const raw = await c.req.json().catch(() => null);
  const parsed = compileReqSchema.safeParse(raw);
  if (!parsed.success) {
    return c.json({ error: '请提供 schema.ts 与 index.tsx 源码', issues: parsed.error.issues }, 400);
  }

  const result = await compileBrickComponent({
    schemaSource: parsed.data.schemaSource,
    componentSource: parsed.data.componentSource,
    workspaceRoot: WORKSPACE_ROOT,
  });

  return c.json(result, result.ok ? 200 : 422);
});

/**
 * Compiles, audits, and publishes a new versioned code-backed custom component into the local registry.
 */
customBrickCodeRoutes.post('/custom-bricks/code', async (c) => {
  const raw = await c.req.json().catch(() => null);
  const parsed = publishReqSchema.safeParse(raw);
  if (!parsed.success) {
    return c.json({ error: '上传参数不合法', issues: parsed.error.issues }, 400);
  }

  const compileResult = await compileBrickComponent({
    schemaSource: parsed.data.schemaSource,
    componentSource: parsed.data.componentSource,
    workspaceRoot: WORKSPACE_ROOT,
  });

  if (!compileResult.ok) {
    return c.json(
      {
        error: '组件编译或安全合规校验未通过，请查看诊断信息修复后重试',
        compileResult,
      },
      422,
    );
  }

  try {
    const published = await publishCodeBrickVersion({
      compileResult,
      schemaSource: parsed.data.schemaSource,
      componentSource: parsed.data.componentSource,
      version: parsed.data.version,
      changelog: parsed.data.changelog,
      sourceOrigin: parsed.data.sourceOrigin,
    });
    return c.json({ ...published, compileResult });
  } catch (err: any) {
    return c.json({ error: err?.message || '版本落盘失败' }, 500);
  }
});

customBrickCodeRoutes.get('/custom-bricks/code/:name/versions', async (c) => {
  const name = c.req.param('name');
  const data = await getCodeBrickVersions(name);
  if (!data) return c.json({ error: `未找到源码组件 ${name}` }, 404);
  return c.json(data);
});

customBrickCodeRoutes.post('/custom-bricks/code/:name/rollback', async (c) => {
  const name = c.req.param('name');
  const raw = await c.req.json().catch(() => null);
  const version = typeof raw?.version === 'string' ? raw.version.trim() : '';
  if (!version) return c.json({ error: '请指定要回滚的目标版本号' }, 400);

  try {
    const res = await rollbackCodeBrickVersion(name, version);
    return c.json(res);
  } catch (err: any) {
    return c.json({ error: err?.message || '回滚失败' }, 400);
  }
});

customBrickCodeRoutes.get('/custom-bricks/code/:name/versions/:version/bundle.js', async (c) => {
  const name = c.req.param('name');
  const version = c.req.param('version');
  const code = await getCodeBrickArtifact(name, version, 'bundle.mjs');
  if (code === null) return c.json({ error: 'Not found' }, 404);
  c.header('Content-Type', 'application/javascript; charset=utf-8');
  c.header('Cache-Control', 'public, max-age=31536000, immutable');
  return c.body(code);
});

customBrickCodeRoutes.get('/custom-bricks/code/:name/versions/:version/style.css', async (c) => {
  const name = c.req.param('name');
  const version = c.req.param('version');
  const css = await getCodeBrickArtifact(name, version, 'style.css');
  if (css === null) return c.json({ error: 'Not found' }, 404);
  c.header('Content-Type', 'text/css; charset=utf-8');
  c.header('Cache-Control', 'public, max-age=31536000, immutable');
  return c.body(css);
});

customBrickCodeRoutes.get('/custom-bricks/code/:name/versions/:version/source', async (c) => {
  const name = c.req.param('name');
  const version = c.req.param('version');
  const [schemaSource, componentSource, manifestRaw] = await Promise.all([
    getCodeBrickArtifact(name, version, 'schema.ts'),
    getCodeBrickArtifact(name, version, 'index.tsx'),
    getCodeBrickArtifact(name, version, 'manifest.json'),
  ]);
  if (!schemaSource || !componentSource) return c.json({ error: 'Not found' }, 404);
  return c.json({
    name,
    version,
    schemaSource,
    componentSource,
    manifest: manifestRaw ? JSON.parse(manifestRaw) : null,
  });
});
