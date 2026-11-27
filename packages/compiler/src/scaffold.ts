import type { BrickCategory } from '@brick/spec';

export type ScaffoldPreset = 'basic' | 'interactive';

export interface ScaffoldBrickParams {
  name: string;
  label: string;
  category: BrickCategory;
  description: string;
  preset?: ScaffoldPreset;
}

export interface ScaffoldBrickResult {
  pascalName: string;
  preset: ScaffoldPreset;
  schemaSource: string;
  componentSource: string;
}

function toSafePascalName(raw: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9]/g, '').replace(/^[0-9]+/, '');
  const base = cleaned.length >= 2 ? cleaned : 'CustomPromoCard';
  return base.charAt(0).toUpperCase() + base.slice(1);
}

/**
 * Single-source Brick-Spec compliant component scaffold generator shared by
 * `@brick/mcp-server` and `apps/agent-server`.
 *
 * Every user-provided string is serialized with `JSON.stringify()` to guarantee
 * syntactically valid TypeScript/TSX regardless of quotes, backslashes, or newlines.
 */
export function scaffoldBrickComponent(params: ScaffoldBrickParams): ScaffoldBrickResult {
  const pascalName = toSafePascalName(params.name);
  const camelName = pascalName.charAt(0).toLowerCase() + pascalName.slice(1);
  const preset: ScaffoldPreset = params.preset === 'interactive' ? 'interactive' : 'basic';
  const isConversion = params.category === 'conversion' || params.category === 'commerce';

  const safeLabel = params.label.trim() || pascalName;
  const safeDescription = params.description.trim() || '遵循 Brick 规范的自定义营销积木';

  if (preset === 'interactive') {
    const schemaSource = `import { z } from 'zod';
import { baseBrickPropsSchema, type BrickCatalogEntry } from '@brick/spec';

export const ${camelName}Schema = baseBrickPropsSchema.extend({
  badge: z.string().max(24).default('限时首发').describe('顶部短角标'),
  title: z.string().min(1).max(80).default(${JSON.stringify(safeLabel)}).describe('区块主标题'),
  subtitle: z.string().max(240).default(${JSON.stringify(safeDescription)}).describe('副标题说明'),
  price: z.string().default('¥168').describe('活动特惠价'),
  originalPrice: z.string().default('¥268').describe('划线原价'),
  ctaText: z.string().max(24).default('立即锁定特惠').describe('主转化按钮文案'),
  ctaUrl: z.string().default('#lead-form').describe('按钮跳转链接或锚点'),
  ruleSummary: z
    .string()
    .max(300)
    .default('活动期间下单立享专属优惠与官方售后保障，具体核销周期以门店或订单页说明为准。')
    .describe('活动规则弹窗说明'),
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
      { label: '会员礼遇', value: '赠定制周边' },
    ])
    .describe('亮点指标列表'),
});

export type ${pascalName}Props = z.infer<typeof ${camelName}Schema>;

export const ${camelName}CatalogEntry: BrickCatalogEntry<typeof ${camelName}Schema> = {
  meta: {
    name: ${JSON.stringify(pascalName)},
    label: ${JSON.stringify(safeLabel)},
    category: ${JSON.stringify(params.category)},
    description: ${JSON.stringify(safeDescription)},
    tags: ['源码组件', '互动', ${JSON.stringify(params.category)}, ${JSON.stringify(safeLabel)}],
    supportedViewports: ['h5', 'pc'],
    isConversionBlock: ${String(isConversion || params.category === 'promotion')},
  },
  propsSchema: ${camelName}Schema,
  defaultProps: {
    visibility: 'all',
    badge: '限时首发',
    title: ${JSON.stringify(safeLabel)},
    subtitle: ${JSON.stringify(safeDescription)},
    price: '¥168',
    originalPrice: '¥268',
    ctaText: '立即锁定特惠',
    ctaUrl: '#lead-form',
    ruleSummary: '活动期间下单立享专属优惠与官方售后保障，具体核销周期以门店或订单页说明为准。',
    highlights: [
      { label: '发货承诺', value: '48h 现烘直发' },
      { label: '品质保障', value: '破损包赔' },
      { label: '会员礼遇', value: '赠定制周边' },
    ],
  },
  fieldHints: {
    subtitle: { label: '副标题说明', widget: 'textarea' },
    ruleSummary: { label: '活动规则详情', widget: 'textarea' },
    ctaUrl: { label: '按钮跳转链接', widget: 'url' },
  },
};
`;

    const componentSource = `import React, { useState } from 'react';
import { Dialog } from '@base-ui/react/dialog';
import { cva } from 'class-variance-authority';
import { ArrowRight, CheckCircle2, Info, Sparkles, X } from 'lucide-react';
import { twMerge } from 'tailwind-merge';
import { resolveBrickColors, visibilityClassName } from '@brick/spec';
import type { ${pascalName}Props } from './schema.js';

const highlightPillVariants = cva(
  'inline-flex cursor-pointer items-center gap-1.5 px-3 py-1.5 text-xs font-semibold transition-all',
  {
    variants: {
      active: {
        true: 'shadow-xs',
        false: 'opacity-90 hover:opacity-100',
      },
    },
    defaultVariants: {
      active: false,
    },
  },
);

export const ${pascalName}: React.FC<${pascalName}Props> = ({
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
  ruleSummary,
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

  const activeHighlight = highlights[selectedIdx];

  return (
    <section
      className={twMerge(visibilityClassName(visibility), '@container py-10 @2xl:py-14')}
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
                      className={twMerge(highlightPillVariants({ active }))}
                      style={{
                        backgroundColor: active ? 'var(--brick-primary)' : 'var(--brick-surface)',
                        color: active ? 'var(--brick-on-primary)' : 'var(--brick-text)',
                        border: '1px solid var(--brick-border)',
                        borderRadius: 'var(--brick-radius)',
                      }}
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      <span>
                        {item.label}：{item.value}
                      </span>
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
              <div className="flex items-center justify-between gap-2 text-xs font-medium" style={{ color: 'var(--brick-text-muted)' }}>
                <span>{activeHighlight ? \`已选权益：\${activeHighlight.value}\` : '本场活动专享价'}</span>
                {ruleSummary && (
                  <Dialog.Root>
                    <Dialog.Trigger className="inline-flex cursor-pointer items-center gap-1 underline decoration-dotted hover:opacity-80">
                      <Info className="h-3.5 w-3.5" />
                      <span>活动规则</span>
                    </Dialog.Trigger>
                    <Dialog.Portal>
                      <Dialog.Backdrop className="fixed inset-0 z-50 bg-black/40 backdrop-blur-xs" />
                      <Dialog.Popup
                        className="fixed left-1/2 top-1/2 z-50 w-[90vw] max-w-md -translate-x-1/2 -translate-y-1/2 p-5 shadow-xl outline-none"
                        style={{
                          backgroundColor: 'var(--brick-surface)',
                          color: 'var(--brick-text)',
                          border: '1px solid var(--brick-border)',
                          borderRadius: 'var(--brick-radius-lg)',
                        }}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <Dialog.Title className="text-base font-bold">活动规则说明</Dialog.Title>
                          <Dialog.Close className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-full opacity-70 hover:opacity-100">
                            <X className="h-4 w-4" />
                          </Dialog.Close>
                        </div>
                        <Dialog.Description
                          className="mt-2.5 text-sm leading-relaxed"
                          style={{ color: 'var(--brick-text-muted)' }}
                        >
                          {ruleSummary}
                        </Dialog.Description>
                      </Dialog.Popup>
                    </Dialog.Portal>
                  </Dialog.Root>
                )}
              </div>
              <div className="mt-1.5 flex items-baseline gap-2 tabular-nums">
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

    return { pascalName, preset, schemaSource, componentSource };
  }

  // Basic minimal marketing card scaffold
  const schemaSource = `import { z } from 'zod';
import { baseBrickPropsSchema, type BrickCatalogEntry } from '@brick/spec';

export const ${camelName}Schema = baseBrickPropsSchema.extend({
  title: z.string().min(1).max(80).default(${JSON.stringify(safeLabel)}).describe('区块主标题'),
  subtitle: z.string().max(240).default(${JSON.stringify(safeDescription)}).describe('区块副标题'),
  ctaText: z.string().max(24).default('立即了解').describe('按钮文案'),
  ctaUrl: z.string().default('#lead-form').describe('按钮跳转链接或锚点'),
});

export type ${pascalName}Props = z.infer<typeof ${camelName}Schema>;

export const ${camelName}CatalogEntry: BrickCatalogEntry<typeof ${camelName}Schema> = {
  meta: {
    name: ${JSON.stringify(pascalName)},
    label: ${JSON.stringify(safeLabel)},
    category: ${JSON.stringify(params.category)},
    description: ${JSON.stringify(safeDescription)},
    tags: [${JSON.stringify(params.category)}, ${JSON.stringify(safeLabel)}],
    supportedViewports: ['h5', 'pc'],
    isConversionBlock: ${String(isConversion)},
  },
  propsSchema: ${camelName}Schema,
  defaultProps: {
    visibility: 'all',
    title: ${JSON.stringify(safeLabel)},
    subtitle: ${JSON.stringify(safeDescription)},
    ctaText: '立即了解',
    ctaUrl: '#lead-form',
  },
  fieldHints: {
    subtitle: { label: '区块副标题', widget: 'textarea' },
    ctaUrl: { label: '按钮跳转链接', widget: 'url' },
  },
};
`;

  const componentSource = `import React from 'react';
import { ArrowRight } from 'lucide-react';
import { resolveBrickColors, visibilityClassName } from '@brick/spec';
import type { ${pascalName}Props } from './schema.js';

export const ${pascalName}: React.FC<${pascalName}Props> = ({
  visibility,
  buttonBgColor,
  buttonTextColor,
  numberColor,
  title,
  subtitle,
  ctaText,
  ctaUrl,
}) => {
  const colors = resolveBrickColors({ buttonBgColor, buttonTextColor, numberColor });
  return (
    <section
      className={\`\${visibilityClassName(visibility)} @container py-12 @2xl:py-16\`}
      style={{ backgroundColor: 'var(--brick-surface)', color: 'var(--brick-text)' }}
    >
      <div className="mx-auto max-w-6xl px-5 @2xl:px-8">
        <div
          className="p-6 @2xl:p-10"
          style={{
            backgroundColor: 'var(--brick-surface-elevated)',
            border: '1px solid var(--brick-border)',
            borderRadius: 'var(--brick-radius-lg)',
          }}
        >
          <h2
            className="text-2xl font-bold tracking-tight @2xl:text-3xl"
            style={{ fontFamily: 'var(--brick-font-display)', color: 'var(--brick-text)' }}
          >
            {title}
          </h2>
          {subtitle && (
            <p className="mt-2.5 max-w-2xl text-sm leading-relaxed @2xl:text-base" style={{ color: 'var(--brick-text-muted)' }}>
              {subtitle}
            </p>
          )}
          {ctaText && (
            <a
              href={ctaUrl || '#lead-form'}
              className="mt-6 inline-flex items-center gap-2 px-5 py-3 text-sm font-semibold transition-opacity hover:opacity-90"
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
    </section>
  );
};
`;

  return { pascalName, preset, schemaSource, componentSource };
}
