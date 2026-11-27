import { z } from 'zod';
import { BrickApiBindingSchema } from './api-runtime.js';
import { pickReadableForeground } from './theme.js';

export const BrickCategorySchema = z.enum([
  'hero',
  'promotion',
  'commerce',
  'social-proof',
  'conversion',
  'layout',
  'info',
]);
export type BrickCategory = z.infer<typeof BrickCategorySchema>;

export const ViewportKindSchema = z.enum(['h5', 'tablet', 'pc']);
export type ViewportKind = z.infer<typeof ViewportKindSchema>;

export const VisibilityModeSchema = z.enum(['all', 'h5-only', 'pc-only']);
export type VisibilityMode = z.infer<typeof VisibilityModeSchema>;

export type FieldUiWidget = 'text' | 'textarea' | 'color' | 'image' | 'url' | 'webhook' | 'datetime';

export interface FieldHint {
  label?: string;
  widget?: FieldUiWidget;
  placeholder?: string;
  options?: Array<{ label: string; value: string | number | boolean }>;
}

export interface BrickMeta {
  name: string;
  label: string;
  category: BrickCategory;
  description: string;
  tags: string[];
  supportedViewports: Array<'h5' | 'pc'>;
  maxPerPage?: number;
  mustBeLast?: boolean;
  isConversionBlock?: boolean;
  slotFields?: string[];
}

export interface BrickCatalogEntry<TSchema extends z.ZodObject<any> = z.ZodObject<any>> {
  meta: BrickMeta;
  propsSchema: TSchema;
  defaultProps: z.input<TSchema>;
  fieldHints?: Record<string, FieldHint>;
}

export interface BrickDefinition<
  TSchema extends z.ZodObject<any> = z.ZodObject<any>,
  TComponent = any,
> extends BrickCatalogEntry<TSchema> {
  component: TComponent;
}

/**
 * Base visibility & per-component color override fields shared by ALL marketing bricks:
 * - Multi-viewport visibility (`all` / `h5-only` / `pc-only`)
 * - Customizable button background & text color (empty inherits brand theme, auto WCAG contrast)
 * - Customizable metric / price / countdown / discount number color (empty inherits default)
 */
export const baseBrickPropsSchema = z.object({
  visibility: VisibilityModeSchema.default('all').describe(
    '控制该积木在多端中的可见性：all（全端显示）、h5-only（仅移动端）、pc-only（仅桌面端）',
  ),
  buttonBgColor: z
    .string()
    .default('')
    .describe('自定义本组件所有主按钮背景色（HEX 如 #FF3B30，留空自动跟随品牌主色）'),
  buttonTextColor: z
    .string()
    .default('')
    .describe('自定义本组件按钮文字色（HEX 如 #FFFFFF，留空根据按钮背景色自动计算高对比度文字色）'),
  numberColor: z
    .string()
    .default('')
    .describe('自定义本组件内配置数字/价格/倒计时/折扣/指标的颜色（HEX 如 #F97316，留空跟随默认色）'),
  apiBinding: BrickApiBindingSchema.optional().describe(
    '组件级 API 数据与交互关联（可关联页面主 Google API，或为本组件配置专属 Google 规范接口、属性映射与显隐/点击规则）',
  ),
});

export type BaseBrickColorProps = {
  buttonBgColor?: string;
  buttonTextColor?: string;
  numberColor?: string;
};

const SAFE_COLOR_RE = /^(#[0-9a-fA-F]{3,8}|rgba?\([^)]+\)|oklch\([^)]+\)|var\(--[a-zA-Z0-9-]+\))$/;

export function sanitizeCssColor(color?: string): string | undefined {
  const trimmed = (color ?? '').trim();
  if (!trimmed) return undefined;
  return SAFE_COLOR_RE.test(trimmed) ? trimmed : undefined;
}

/**
 * Resolves effective per-brick button & number colors with automatic WCAG foreground contrast
 * when a merchant picks a custom buttonBgColor without manually specifying buttonTextColor.
 */
export function resolveBrickColors(
  props: BaseBrickColorProps,
  defaults: {
    buttonBg?: string;
    buttonText?: string;
    numberColor?: string;
  } = {},
): {
  buttonBg: string;
  buttonText: string;
  numberColor: string;
  hasCustomButtonBg: boolean;
  hasCustomNumberColor: boolean;
} {
  const customBg = sanitizeCssColor(props.buttonBgColor);
  const customText = sanitizeCssColor(props.buttonTextColor);
  const customNum = sanitizeCssColor(props.numberColor);

  const buttonBg = customBg ?? defaults.buttonBg ?? 'var(--brick-primary)';
  let buttonText = customText;
  if (!buttonText) {
    if (customBg && /^#[0-9a-fA-F]{3,6}$/.test(customBg)) {
      buttonText = pickReadableForeground(customBg);
    } else {
      buttonText = defaults.buttonText ?? 'var(--brick-on-primary)';
    }
  }

  return {
    buttonBg,
    buttonText,
    numberColor: customNum ?? defaults.numberColor ?? 'var(--brick-primary)',
    hasCustomButtonBg: Boolean(customBg),
    hasCustomNumberColor: Boolean(customNum),
  };
}

export function visibilityClassName(visibility?: VisibilityMode): string {
  if (visibility === 'h5-only') return 'block md:hidden';
  if (visibility === 'pc-only') return 'hidden md:block';
  return 'block';
}
