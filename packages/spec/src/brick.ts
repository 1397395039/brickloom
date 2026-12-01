import { z } from 'zod';
import { BrickApiBindingSchema } from './api-runtime.js';
import { pickReadableForeground } from './theme.js';

export const BrickCategorySchema = z.enum([
  'navigation',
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

export const BrickMaxWidthSchema = z.enum(['full', 'xl', 'lg', 'md', 'sm']);
export type BrickMaxWidth = z.infer<typeof BrickMaxWidthSchema>;

export const BrickShadowPresetSchema = z.enum(['none', 'sm', 'md', 'lg', 'xl']);
export type BrickShadowPreset = z.infer<typeof BrickShadowPresetSchema>;

/**
 * Universal high-freedom container & visual style configuration shared across
 * ALL built-in bricks, external UI library components, declarative bricks, and sandbox code bricks.
 */
export const BrickStyleConfigSchema = z.object({
  maxWidth: BrickMaxWidthSchema.default('full'),
  blockAlign: z.enum(['left', 'center', 'right']).default('center'),
  textAlign: z.enum(['', 'left', 'center', 'right']).default(''),
  paddingTop: z.number().min(0).max(200).optional(),
  paddingRight: z.number().min(0).max(200).optional(),
  paddingBottom: z.number().min(0).max(200).optional(),
  paddingLeft: z.number().min(0).max(200).optional(),
  marginTop: z.number().min(-120).max(200).default(0),
  marginBottom: z.number().min(-120).max(200).default(0),
  bgColor: z.string().default(''),
  bgGradient: z.string().default(''),
  textColor: z.string().default(''),
  accentColor: z.string().default(''),
  borderRadius: z.number().min(0).max(999).optional(),
  borderWidth: z.number().min(0).max(16).default(0),
  borderStyle: z.enum(['solid', 'dashed']).default('solid'),
  borderColor: z.string().default(''),
  shadow: BrickShadowPresetSchema.default('none'),
  opacity: z.number().min(10).max(100).default(100),
  customCss: z.string().default(''),
});
export type BrickStyleConfig = z.infer<typeof BrickStyleConfigSchema>;

export function createDefaultBrickStyleConfig(): BrickStyleConfig {
  return BrickStyleConfigSchema.parse({});
}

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
 * Base visibility, container style freedom, per-component color overrides, & API binding
 * shared by ALL marketing & external bricks.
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
  styleConfig: BrickStyleConfigSchema.optional().describe(
    '区块通用自由样式配置（内外边距、最大宽度、背景渐变、圆角边框阴影、组件主题色覆写与自定义内联 CSS）',
  ),
  apiBinding: BrickApiBindingSchema.optional().describe(
    '组件级 API 数据与交互关联（支持多协议自动识别、属性映射与显隐/点击规则）',
  ),
});

export type BaseBrickColorProps = {
  buttonBgColor?: string;
  buttonTextColor?: string;
  numberColor?: string;
};

const SAFE_COLOR_RE = /^(#[0-9a-fA-F]{3,8}|rgba?\([^)]+\)|oklch\([^)]+\)|hsla?\([^)]+\)|transparent|var\(--[a-zA-Z0-9-]+\))$/i;
const SAFE_GRADIENT_RE = /^(linear-gradient|radial-gradient|conic-gradient)\([^;{}<>]+\)$/i;
const UNSAFE_CSS_VALUE_RE = /url\s*\(|expression\s*\(|javascript:|vbscript:|data:text\/html|@import|-moz-binding|behavior\s*:/i;

export function sanitizeCssColor(color?: string): string | undefined {
  const trimmed = (color ?? '').trim();
  if (!trimmed) return undefined;
  return SAFE_COLOR_RE.test(trimmed) ? trimmed : undefined;
}

export function sanitizeCssGradient(gradient?: string): string | undefined {
  const trimmed = (gradient ?? '').trim();
  if (!trimmed) return undefined;
  if (UNSAFE_CSS_VALUE_RE.test(trimmed)) return undefined;
  return SAFE_GRADIENT_RE.test(trimmed) ? trimmed : undefined;
}

/**
 * Converts a `#RGB` or `#RRGGBB` hex string into `[r, g, b]` integers (0-255)
 * for CSS libraries like Arco Design that expect `--primary-6: 22, 93, 255`.
 */
export function hexToRgbTuple(hex?: string): [number, number, number] | null {
  if (!hex) return null;
  const clean = hex.trim().replace(/^#/, '');
  if (/^[0-9a-fA-F]{3}$/.test(clean)) {
    const r = parseInt(clean[0]! + clean[0]!, 16);
    const g = parseInt(clean[1]! + clean[1]!, 16);
    const b = parseInt(clean[2]! + clean[2]!, 16);
    return [r, g, b];
  }
  if (/^[0-9a-fA-F]{6}$/.test(clean)) {
    const r = parseInt(clean.slice(0, 2), 16);
    const g = parseInt(clean.slice(2, 4), 16);
    const b = parseInt(clean.slice(4, 6), 16);
    return [r, g, b];
  }
  return null;
}

export function buildExternalThemeBridgeVars(primaryHex?: string): Record<string, string> {
  const safeHex = sanitizeCssColor(primaryHex);
  if (!safeHex) return {};
  const vars: Record<string, string> = {
    '--adm-color-primary': safeHex,
    '--ant-color-primary': safeHex,
    '--semi-color-primary': safeHex,
  };
  const rgb = hexToRgbTuple(safeHex);
  if (rgb) {
    const [r, g, b] = rgb;
    const hover = [Math.min(255, r + 22), Math.min(255, g + 22), Math.min(255, b + 22)];
    const active = [Math.max(0, r - 22), Math.max(0, g - 22), Math.max(0, b - 22)];
    const tint = [
      Math.round(r * 0.12 + 255 * 0.88),
      Math.round(g * 0.12 + 255 * 0.88),
      Math.round(b * 0.12 + 255 * 0.88),
    ];
    vars['--primary-6'] = `${r}, ${g}, ${b}`;
    vars['--primary-5'] = `${hover[0]}, ${hover[1]}, ${hover[2]}`;
    vars['--primary-7'] = `${active[0]}, ${active[1]}, ${active[2]}`;
    vars['--primary-1'] = `${tint[0]}, ${tint[1]}, ${tint[2]}`;
    vars['--arcoblue-6'] = `${r}, ${g}, ${b}`;
  }
  return vars;
}

/**
 * Safely parses user-authored inline CSS declarations (`gap: 16px; backdrop-filter: blur(8px);`)
 * into a React-compatible style map while blocking script/URL injection vectors.
 */
export function parseSafeInlineCss(rawCss?: string): Record<string, string> {
  const out: Record<string, string> = {};
  if (!rawCss || !rawCss.trim()) return out;
  const declarations = rawCss.split(';');
  for (const decl of declarations) {
    const colonIdx = decl.indexOf(':');
    if (colonIdx <= 0) continue;
    const rawProp = decl.slice(0, colonIdx).trim();
    const rawVal = decl.slice(colonIdx + 1).trim();
    if (!rawProp || !rawVal) continue;
    if (UNSAFE_CSS_VALUE_RE.test(rawVal) || /[{}<>]/.test(rawVal)) continue;

    if (rawProp.startsWith('--')) {
      if (/^--[a-zA-Z0-9_-]{1,64}$/.test(rawProp)) {
        out[rawProp] = rawVal;
      }
      continue;
    }

    if (!/^[a-zA-Z-]{2,48}$/.test(rawProp)) continue;
    const camelProp = rawProp.includes('-')
      ? rawProp.toLowerCase().replace(/-([a-z])/g, (_, ch: string) => ch.toUpperCase())
      : rawProp;
    if (camelProp === 'proto' || camelProp === 'constructor' || camelProp === 'prototype') continue;
    out[camelProp] = rawVal;
  }
  return out;
}

const MAX_WIDTH_PX_MAP: Record<BrickMaxWidth, string | undefined> = {
  full: undefined,
  xl: '1152px',
  lg: '896px',
  md: '680px',
  sm: '480px',
};

const SHADOW_CSS_MAP: Record<BrickShadowPreset, string | undefined> = {
  none: undefined,
  sm: '0 2px 8px -2px rgba(15, 23, 42, 0.07), 0 1px 3px rgba(15, 23, 42, 0.04)',
  md: '0 10px 26px -6px rgba(15, 23, 42, 0.11), 0 3px 8px -2px rgba(15, 23, 42, 0.05)',
  lg: '0 20px 44px -12px rgba(15, 23, 42, 0.16), 0 6px 14px -4px rgba(15, 23, 42, 0.07)',
  xl: '0 28px 64px -14px rgba(15, 23, 42, 0.24), 0 10px 22px -6px rgba(15, 23, 42, 0.1)',
};

export function hasActiveStyleConfig(raw?: Partial<BrickStyleConfig> | null): boolean {
  if (!raw) return false;
  return Boolean(
    (raw.maxWidth && raw.maxWidth !== 'full') ||
      raw.textAlign ||
      raw.paddingTop !== undefined ||
      raw.paddingRight !== undefined ||
      raw.paddingBottom !== undefined ||
      raw.paddingLeft !== undefined ||
      (raw.marginTop && raw.marginTop !== 0) ||
      (raw.marginBottom && raw.marginBottom !== 0) ||
      raw.bgColor?.trim() ||
      raw.bgGradient?.trim() ||
      raw.textColor?.trim() ||
      raw.accentColor?.trim() ||
      raw.borderRadius !== undefined ||
      (raw.borderWidth && raw.borderWidth > 0) ||
      (raw.shadow && raw.shadow !== 'none') ||
      (raw.opacity !== undefined && raw.opacity !== 100) ||
      raw.customCss?.trim(),
  );
}

/**
 * Resolves `BrickStyleConfig` into React inline styles & scoped CSS variables.
 */
export function resolveBrickStyleProperties(
  raw?: Partial<BrickStyleConfig> | null,
  options?: { defaultPadding?: { top: number; right: number; bottom: number; left: number } },
): {
  style: Record<string, string | number>;
  hasCustomBackground: boolean;
} {
  const style: Record<string, string | number> = {};
  const defPad = options?.defaultPadding;

  if (!raw) {
    if (defPad) {
      style.padding = `${defPad.top}px ${defPad.right}px ${defPad.bottom}px ${defPad.left}px`;
    }
    return { style, hasCustomBackground: false };
  }

  const maxW = raw.maxWidth ? MAX_WIDTH_PX_MAP[raw.maxWidth] : undefined;
  if (maxW) {
    style.maxWidth = maxW;
    style.width = '100%';
    const align = raw.blockAlign ?? 'center';
    if (align === 'center') {
      style.marginLeft = 'auto';
      style.marginRight = 'auto';
    } else if (align === 'right') {
      style.marginLeft = 'auto';
      style.marginRight = '0px';
    } else {
      style.marginLeft = '0px';
      style.marginRight = 'auto';
    }
  }

  if (typeof raw.marginTop === 'number' && raw.marginTop !== 0) {
    style.marginTop = `${raw.marginTop}px`;
  }
  if (typeof raw.marginBottom === 'number' && raw.marginBottom !== 0) {
    style.marginBottom = `${raw.marginBottom}px`;
  }

  const pt = raw.paddingTop ?? defPad?.top;
  const pr = raw.paddingRight ?? defPad?.right;
  const pb = raw.paddingBottom ?? defPad?.bottom;
  const pl = raw.paddingLeft ?? defPad?.left;
  if (pt !== undefined) style.paddingTop = `${pt}px`;
  if (pr !== undefined) style.paddingRight = `${pr}px`;
  if (pb !== undefined) style.paddingBottom = `${pb}px`;
  if (pl !== undefined) style.paddingLeft = `${pl}px`;

  if (raw.textAlign) {
    style.textAlign = raw.textAlign;
  }

  const safeBg = sanitizeCssColor(raw.bgColor);
  const safeGrad = sanitizeCssGradient(raw.bgGradient);
  const hasCustomBackground = Boolean(safeBg || safeGrad);

  if (safeGrad) {
    style.backgroundImage = safeGrad;
    style['--brick-surface'] = 'transparent';
    style['--brick-surface-elevated'] = 'transparent';
  } else if (safeBg) {
    style.backgroundColor = safeBg;
    style['--brick-surface'] = safeBg;
    style['--brick-surface-elevated'] = safeBg;
  }

  const safeText = sanitizeCssColor(raw.textColor);
  if (safeText) {
    style.color = safeText;
    style['--brick-text'] = safeText;
    style['--foreground'] = safeText;
    style['--color-text-1'] = safeText;
  }

  const safeAccent = sanitizeCssColor(raw.accentColor);
  if (safeAccent) {
    style['--brick-primary'] = safeAccent;
    style['--brick-primary-hover'] = safeAccent;
    style['--primary'] = safeAccent;
    if (/^#[0-9a-fA-F]{3,6}$/.test(safeAccent)) {
      const fg = pickReadableForeground(safeAccent);
      style['--brick-on-primary'] = fg;
      style['--primary-foreground'] = fg;
    }
    Object.assign(style, buildExternalThemeBridgeVars(safeAccent));
  }

  if (typeof raw.borderRadius === 'number') {
    style.borderRadius = `${raw.borderRadius}px`;
    if (raw.borderRadius > 0) {
      style.overflow = 'hidden';
      style['--brick-radius'] = `${raw.borderRadius}px`;
    }
  }

  if (typeof raw.borderWidth === 'number' && raw.borderWidth > 0) {
    const bColor = sanitizeCssColor(raw.borderColor) ?? 'var(--brick-border, rgba(0,0,0,0.1))';
    style.border = `${raw.borderWidth}px ${raw.borderStyle ?? 'solid'} ${bColor}`;
  }

  const shadowVal = raw.shadow ? SHADOW_CSS_MAP[raw.shadow] : undefined;
  if (shadowVal) {
    style.boxShadow = shadowVal;
  }

  if (typeof raw.opacity === 'number' && raw.opacity >= 10 && raw.opacity < 100) {
    style.opacity = Number((raw.opacity / 100).toFixed(2));
  }

  if (raw.customCss?.trim()) {
    Object.assign(style, parseSafeInlineCss(raw.customCss));
  }

  return { style, hasCustomBackground };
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
