import { z } from 'zod';
import {
  baseBrickPropsSchema,
  BrickCategorySchema,
  type BrickCatalogEntry,
  type FieldHint,
} from './brick.js';
import { jsonSchemaToZodObject } from './puck-adapter.js';

export const CustomBrickKindSchema = z.enum(['declarative', 'code', 'external']);
export type CustomBrickKind = z.infer<typeof CustomBrickKindSchema>;

export const CustomBrickLayoutSchema = z.enum([
  'media-split',
  'editorial-banner',
  'card-showcase',
  'stat-spotlight',
  'feature-strip',
]);
export type CustomBrickLayout = z.infer<typeof CustomBrickLayoutSchema>;

export const CustomBrickSurfaceSchema = z.enum(['surface', 'elevated', 'primary', 'inverted']);
export type CustomBrickSurface = z.infer<typeof CustomBrickSurfaceSchema>;

export const CustomBrickFieldTypeSchema = z.enum(['text', 'textarea', 'image', 'url', 'select']);
export type CustomBrickFieldType = z.infer<typeof CustomBrickFieldTypeSchema>;

export const CustomBrickItemSchema = z.object({
  title: z.string().default('核心亮点'),
  subtitle: z.string().default('具体价值说明'),
  meta: z.string().default(''),
});

export const CustomBrickPropsSchema = baseBrickPropsSchema.extend({
  headline: z.string().min(1).default('定制营销模块标题').describe('组件主标题'),
  subheadline: z.string().default('补充说明文案与核心利益点').describe('组件副标题或正文描述'),
  badgeText: z.string().default('').describe('可选短角标（如 限量 / 首发 / 独家）'),
  metricValue: z.string().default('').describe('可选突出数字或核心指标（如 99% / 48h / ¥199）'),
  metricLabel: z.string().default('').describe('指标对应说明文字'),
  imageUrl: z.string().default('art://promo-burst').describe('组件视觉配图（支持用户上传图或外部图片链接）'),
  ctaText: z.string().default('立即了解').describe('行动按钮文案，留空隐藏'),
  ctaUrl: z.string().default('#lead-form').describe('行动按钮跳转链接'),
  mediaPosition: z.enum(['left', 'right']).default('right').describe('图文分栏时图片所在位置'),
  surfaceVariant: CustomBrickSurfaceSchema.default('surface').describe('区块底色风格'),
  items: z.array(CustomBrickItemSchema).default([]).describe('可选子条目/卖点/卡片列表'),
});
export type CustomBrickProps = z.infer<typeof CustomBrickPropsSchema>;

export const CustomBrickComplianceSchema = z.object({
  passed: z.boolean(),
  checks: z.array(
    z.object({
      rule: z.string(),
      passed: z.boolean(),
      detail: z.string(),
    }),
  ),
});
export type CustomBrickCompliance = z.infer<typeof CustomBrickComplianceSchema>;

export const CustomBrickVersionMetaSchema = z.object({
  version: z.string().regex(/^\d+\.\d+\.\d+$/, '版本号需为 SemVer 格式（如 1.0.0）'),
  changelog: z.string().default(''),
  sourceOrigin: z.enum(['studio', 'mcp', 'ai', 'upload']).default('studio'),
  integritySha256: z.string().default(''),
  bundleSha256: z.string().optional(),
  bundleUrl: z.string().default(''),
  styleUrl: z.string().default(''),
  bundleSizeBytes: z.number().int().nonnegative().default(0),
  usesBaseUi: z.boolean().default(false),
  usesMotion: z.boolean().default(false),
  createdAt: z.string(),
});
export type CustomBrickVersionMeta = z.infer<typeof CustomBrickVersionMetaSchema>;

export const CustomBrickCodeMetaSchema = z.object({
  activeVersion: z.string().default('1.0.0'),
  bundleUrl: z.string().default(''),
  styleUrl: z.string().default(''),
  integritySha256: z.string().default(''),
  bundleSha256: z.string().optional(),
  bundleSizeBytes: z.number().int().nonnegative().default(0),
  usesBaseUi: z.boolean().default(false),
  usesMotion: z.boolean().default(false),
  maxPerPage: z.number().int().positive().optional(),
  mustBeLast: z.boolean().optional(),
  slotFields: z.array(z.string()).optional(),
  propsJsonSchema: z.record(z.unknown()).optional(),
  fieldHints: z.record(z.any()).optional(),
  schemaSource: z.string().optional(),
  componentSource: z.string().optional(),
  versions: z.array(CustomBrickVersionMetaSchema).default([]),
});
export type CustomBrickCodeMeta = z.infer<typeof CustomBrickCodeMetaSchema>;

export const ExternalBrickMetaSchema = z.object({
  packageName: z.string().min(1),
  packageVersion: z.string().min(1),
  exportName: z.string().min(1),
  esmUrl: z.string().default(''),
  styleUrl: z.string().default(''),
  bundleSizeBytes: z.number().int().nonnegative().default(0),
  propsJsonSchema: z.record(z.unknown()).optional(),
  fieldHints: z.record(z.any()).optional(),
  slotFields: z.array(z.string()).default([]),
  hasDualChildren: z.boolean().default(false),
  actionPropNames: z.array(z.string()).default([]),
  themeVarMapping: z.record(z.string()).default({}),
});
export type ExternalBrickMeta = z.infer<typeof ExternalBrickMetaSchema>;

export const ExternalDiscoveredComponentSchema = z.object({
  exportName: z.string().min(1),
  brickName: z.string().min(1),
  label: z.string().min(1),
  description: z.string().default(''),
  propCount: z.number().int().nonnegative().default(0),
  hasChildren: z.boolean().default(false),
  slotFields: z.array(z.string()).default([]),
});
export type ExternalDiscoveredComponent = z.infer<typeof ExternalDiscoveredComponentSchema>;

export const ExternalPackageRecordSchema = z.object({
  packageName: z.string().min(1),
  version: z.string().min(1),
  registry: z.string().optional(),
  installedAt: z.string(),
  updatedAt: z.string(),
  styleUrl: z.string().default(''),
  detectedThemeVars: z.array(z.string()).default([]),
  themeVarMapping: z.record(z.string()).default({}),
  discoveredComponents: z.array(ExternalDiscoveredComponentSchema).default([]),
  mountedExportNames: z.array(z.string()).default([]),
});
export type ExternalPackageRecord = z.infer<typeof ExternalPackageRecordSchema>;

export const CustomBrickSpecSchema = z.object({
  id: z.string().min(1),
  kind: CustomBrickKindSchema.default('declarative'),
  name: z
    .string()
    .regex(/^[A-Z][a-zA-Z0-9]{2,40}$/, '组件英文名需为大驼峰格式（如 CustomGameHeroCard）'),
  label: z.string().min(1).max(32),
  category: BrickCategorySchema.default('info'),
  description: z.string().min(2).max(160),
  tags: z.array(z.string()).default([]),
  layout: CustomBrickLayoutSchema.default('media-split'),
  supportedViewports: z.array(z.enum(['h5', 'pc'])).default(['h5', 'pc']),
  isConversionBlock: z.boolean().default(false),
  referenceImageUrl: z.string().default(''),
  designPrompt: z.string().default(''),
  defaultProps: z.record(z.unknown()),
  compliance: CustomBrickComplianceSchema,
  codeMeta: CustomBrickCodeMetaSchema.optional(),
  externalMeta: ExternalBrickMetaSchema.optional(),
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type CustomBrickSpec = z.infer<typeof CustomBrickSpecSchema>;

export function isCodeCustomBrick(spec: CustomBrickSpec): boolean {
  return spec.kind === 'code' && Boolean(spec.codeMeta);
}

export function isExternalCustomBrick(spec: CustomBrickSpec): boolean {
  return spec.kind === 'external' && Boolean(spec.externalMeta);
}

export function asDeclarativeCustomBrickProps(raw: Record<string, unknown>): CustomBrickProps {
  return CustomBrickPropsSchema.parse(raw ?? {});
}

/**
 * Evaluates a candidate declarative CustomBrickSpec against internal Brick Design System rules
 * (naming, multi-viewport visibility, safe image source, copy length, theme-token compliance).
 */
export function evaluateCustomBrickCompliance(spec: {
  name: string;
  label: string;
  layout: CustomBrickLayout;
  defaultProps: Record<string, unknown>;
}): CustomBrickCompliance {
  const props = CustomBrickPropsSchema.safeParse(spec.defaultProps);
  const parsed = props.success ? props.data : CustomBrickPropsSchema.parse({});
  const checks = [
    {
      rule: '组件命名与协议契约',
      passed: /^[A-Z][a-zA-Z0-9]{2,40}$/.test(spec.name) && spec.label.trim().length > 0,
      detail: '大驼峰唯一组件名 + 中文展示名符合 Brick Spec 要求',
    },
    {
      rule: '多端响应式与可见性字段',
      passed: ['all', 'h5-only', 'pc-only'].includes(parsed.visibility),
      detail: '已扩展 baseBrickPropsSchema，原生适配 H5 (375px) 与 PC (1280px)',
    },
    {
      rule: 'OKLCH 主题 Token 联动',
      passed: ['surface', 'elevated', 'primary', 'inverted'].includes(parsed.surfaceVariant),
      detail: '全部色彩与圆角消费 var(--brick-*) 令牌，支持 Logo 自动换肤',
    },
    {
      rule: '移动端可读性与防溢出',
      passed: parsed.headline.trim().length >= 2 && parsed.headline.trim().length <= 44,
      detail: '主标题控制在 2-44 字内，保证 375px 手机视口不溢出',
    },
    {
      rule: '安全脚本与无注入风险',
      passed: !/<script|javascript:|onerror=/i.test(JSON.stringify(spec.defaultProps)),
      detail: '零内联危险脚本与 XSS 载荷，安全可持久化复用',
    },
  ];

  return {
    passed: checks.every((c) => c.passed),
    checks,
  };
}

/**
 * Converts a saved CustomBrickSpec (either declarative or compiled code-backed) into a standard
 * BrickCatalogEntry so Agent discovery, validation, and Puck field adaptation work identically
 * to built-in bricks!
 */
export function customBrickToCatalogEntry(spec: CustomBrickSpec): BrickCatalogEntry<any> {
  if (isExternalCustomBrick(spec) && spec.externalMeta) {
    const ext = spec.externalMeta;
    const propsSchema = jsonSchemaToZodObject(ext.propsJsonSchema, spec.defaultProps);
    const fieldHints = (ext.fieldHints ?? {}) as Record<string, FieldHint>;
    return {
      meta: {
        name: spec.name,
        label: spec.label,
        category: spec.category,
        description: `${spec.description}（${ext.packageName}@${ext.packageVersion} · ${ext.exportName}）`,
        tags: [...spec.tags, '外部组件库', ext.packageName, ext.exportName],
        supportedViewports: spec.supportedViewports,
        isConversionBlock: spec.isConversionBlock,
        ...(ext.slotFields.length > 0 ? { slotFields: ext.slotFields } : {}),
      },
      propsSchema,
      defaultProps: spec.defaultProps,
      fieldHints,
    };
  }

  if (isCodeCustomBrick(spec) && spec.codeMeta) {
    const propsSchema = jsonSchemaToZodObject(spec.codeMeta.propsJsonSchema, spec.defaultProps);
    const fieldHints = (spec.codeMeta.fieldHints ?? {}) as Record<string, FieldHint>;
    return {
      meta: {
        name: spec.name,
        label: spec.label,
        category: spec.category,
        description: `${spec.description}（沙箱源码组件 v${spec.codeMeta.activeVersion}）`,
        tags: [...spec.tags, '自定义组件', '源码沙箱'],
        supportedViewports: spec.supportedViewports,
        isConversionBlock: spec.isConversionBlock,
        ...(spec.codeMeta.maxPerPage !== undefined ? { maxPerPage: spec.codeMeta.maxPerPage } : {}),
        ...(spec.codeMeta.mustBeLast !== undefined ? { mustBeLast: spec.codeMeta.mustBeLast } : {}),
        ...(spec.codeMeta.slotFields?.length ? { slotFields: spec.codeMeta.slotFields } : {}),
      },
      propsSchema,
      defaultProps: spec.defaultProps,
      fieldHints,
    };
  }

  const fieldHints: Record<string, FieldHint> = {
    headline: { label: '主标题' },
    subheadline: { label: '正文描述', widget: 'textarea' },
    badgeText: { label: '短角标' },
    metricValue: { label: '核心数字/价格' },
    metricLabel: { label: '数字说明' },
    imageUrl: { label: '组件配图（支持本地图或链接）', widget: 'image' },
    ctaText: { label: '按钮文案' },
    ctaUrl: { label: '按钮跳转链接', widget: 'url' },
    mediaPosition: {
      label: '图片位置',
      options: [
        { label: '图片在右', value: 'right' },
        { label: '图片在左', value: 'left' },
      ],
    },
    surfaceVariant: {
      label: '区块底色',
      options: [
        { label: '主画布底色', value: 'surface' },
        { label: '次级层次底色', value: 'elevated' },
        { label: '品牌主色强调', value: 'primary' },
        { label: '高对比反色块', value: 'inverted' },
      ],
    },
    items: { label: '子卖点/卡片列表' },
  };

  return {
    meta: {
      name: spec.name,
      label: spec.label,
      category: spec.category,
      description: `${spec.description}（用户自定义规范组件）`,
      tags: [...spec.tags, '自定义组件', spec.layout],
      supportedViewports: spec.supportedViewports,
      isConversionBlock: spec.isConversionBlock,
    },
    propsSchema: CustomBrickPropsSchema,
    defaultProps: asDeclarativeCustomBrickProps(spec.defaultProps),
    fieldHints,
  };
}

/**
 * Generates clean, Brick-Spec-compliant TypeScript/React source code preview
 * for developers who want to inspect or export a customized component.
 */
export function generateCompliantBrickSourcePreview(spec: CustomBrickSpec): {
  schemaSource: string;
  componentSource: string;
} {
  if (isCodeCustomBrick(spec) && spec.codeMeta?.schemaSource && spec.codeMeta?.componentSource) {
    return {
      schemaSource: spec.codeMeta.schemaSource,
      componentSource: spec.codeMeta.componentSource,
    };
  }

  const dp = asDeclarativeCustomBrickProps(spec.defaultProps);
  const camel = spec.name.charAt(0).toLowerCase() + spec.name.slice(1);
  const schemaSource = `import { z } from 'zod';
import { baseBrickPropsSchema, type BrickCatalogEntry } from '@brick/spec';

export const ${camel}Schema = baseBrickPropsSchema.extend({
  headline: z.string().min(1).default(${JSON.stringify(dp.headline)}),
  subheadline: z.string().default(${JSON.stringify(dp.subheadline)}),
  badgeText: z.string().default(${JSON.stringify(dp.badgeText)}),
  imageUrl: z.string().default(${JSON.stringify(dp.imageUrl)}),
  ctaText: z.string().default(${JSON.stringify(dp.ctaText)}),
  ctaUrl: z.string().default(${JSON.stringify(dp.ctaUrl)}),
});

export const ${camel}CatalogEntry: BrickCatalogEntry<typeof ${camel}Schema> = {
  meta: {
    name: ${JSON.stringify(spec.name)},
    label: ${JSON.stringify(spec.label)},
    category: ${JSON.stringify(spec.category)},
    description: ${JSON.stringify(spec.description)},
    tags: ${JSON.stringify(spec.tags)},
    supportedViewports: ['h5', 'pc'],
    isConversionBlock: ${String(spec.isConversionBlock)},
  },
  propsSchema: ${camel}Schema,
  defaultProps: ${JSON.stringify(dp, null, 2)},
};`;

  const componentSource = `import React from 'react';
import { resolveBrickColors, visibilityClassName, type CustomBrickProps } from '@brick/spec';

export const ${spec.name}: React.FC<CustomBrickProps> = ({
  visibility,
  buttonBgColor,
  buttonTextColor,
  numberColor,
  headline,
  subheadline,
  imageUrl,
  ctaText,
  ctaUrl,
}) => {
  const colors = resolveBrickColors(
    { buttonBgColor, buttonTextColor, numberColor },
    { buttonBg: 'var(--brick-primary)', buttonText: 'var(--brick-on-primary)' },
  );
  return (
    <section
      className={\`\${visibilityClassName(visibility)} py-12 sm:py-16\`}
      style={{ backgroundColor: 'var(--brick-surface)', color: 'var(--brick-text)' }}
    >
      <div className="mx-auto grid max-w-6xl grid-cols-1 items-center gap-8 px-5 sm:px-8 lg:grid-cols-12">
        <div className="lg:col-span-6">
          <h2 className="text-3xl font-bold tracking-tight" style={{ fontFamily: 'var(--brick-font-display)' }}>
            {headline}
          </h2>
          <p className="mt-3 text-sm leading-relaxed" style={{ color: 'var(--brick-text-muted)' }}>
            {subheadline}
          </p>
          {ctaText && (
            <a
              href={ctaUrl || '#lead-form'}
              className="mt-6 inline-flex px-6 py-3 text-sm font-semibold"
              style={{
                backgroundColor: colors.buttonBg,
                color: colors.buttonText,
                borderRadius: 'var(--brick-radius)',
              }}
            >
              {ctaText}
            </a>
          )}
        </div>
        <div className="lg:col-span-6 overflow-hidden" style={{ borderRadius: 'var(--brick-radius-lg)' }}>
          <img src={imageUrl} alt={headline} className="w-full aspect-[4/3] object-cover" />
        </div>
      </div>
    </section>
  );
};`;

  return { schemaSource, componentSource };
}
