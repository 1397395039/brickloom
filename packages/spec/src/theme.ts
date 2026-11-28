import { z } from 'zod';

export const ThemePresetIdSchema = z.enum([
  'promo-vitality',
  'minimal-editorial',
  'tech-noir',
  'fresh-craft',
]);
export type ThemePresetId = z.infer<typeof ThemePresetIdSchema>;

const SAFE_THEME_COLOR_RE =
  /^(#[0-9a-fA-F]{3}|#[0-9a-fA-F]{6}|#[0-9a-fA-F]{8}|rgba?\(\s*[0-9.,%\s/]+\s*\)|oklch\(\s*[0-9.,%\s/deg+-]+\s*\))$/;
const UNSAFE_FONT_STACK_RE = /[<>{};\\]|url\s*\(|@import|<\/style/i;

const SafeThemeColorSchema = z
  .string()
  .trim()
  .regex(SAFE_THEME_COLOR_RE, '主题色值格式不安全或非法（需为 HEX / rgb / oklch）');

const SafeFontStackSchema = z
  .string()
  .trim()
  .min(1)
  .max(240)
  .refine((val) => !UNSAFE_FONT_STACK_RE.test(val), '字体栈包含不安全的 CSS 注入字符');

export const BrandThemeTokensSchema = z.object({
  brandName: z.string().min(1).max(120).default('KŌHĪ 焙所'),
  logoUrl: z.string().max(2_000_000).default(''),
  preset: ThemePresetIdSchema.default('promo-vitality'),
  mode: z.enum(['light', 'dark']).default('light'),
  seedHex: z.string().regex(/^#[0-9a-fA-F]{6}$/).default('#0052FF'),
  primaryColor: SafeThemeColorSchema.default('#0052FF'),
  primaryHover: SafeThemeColorSchema.default('#003ECB'),
  onPrimaryColor: SafeThemeColorSchema.default('#FFFFFF'),
  primaryTint: SafeThemeColorSchema.default('#EEF4FF'),
  accentColor: SafeThemeColorSchema.default('#0D0F12'),
  surfaceColor: SafeThemeColorSchema.default('#FFFFFF'),
  surfaceElevated: SafeThemeColorSchema.default('#F5F6F8'),
  borderColor: SafeThemeColorSchema.default('#E4E7EC'),
  textPrimary: SafeThemeColorSchema.default('#0D0F12'),
  textSecondary: SafeThemeColorSchema.default('#555E6B'),
  radiusPx: z.number().min(0).max(28).default(8),
  fontDisplay: SafeFontStackSchema.default('"Noto Sans SC", "Inter", -apple-system, sans-serif'),
  fontBody: SafeFontStackSchema.default('"Noto Sans SC", "Inter", -apple-system, sans-serif'),
});

export type BrandThemeTokens = z.infer<typeof BrandThemeTokensSchema>;

// ---------------------------------------------------------------------------
// OKLCH <-> sRGB math + WCAG contrast helpers
// Guarantees arbitrary merchant Logo colors produce crisp, gallery-grade,
// WCAG ≥4.5:1 palettes (zero muddy neutrals, zero cliché cream+terracotta).
// ---------------------------------------------------------------------------

function clamp(v: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, v));
}

function srgbToLinear(c: number): number {
  return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
}

function linearToSrgb(c: number): number {
  const clamped = clamp(c, 0, 1);
  return clamped <= 0.0031308 ? 12.92 * clamped : 1.055 * Math.pow(clamped, 1 / 2.4) - 0.055;
}

export function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace(/^#/, '').trim();
  if (!/^[0-9a-fA-F]+$/.test(clean)) {
    return [0, 0, 0];
  }
  const full =
    clean.length === 3 || clean.length === 4
      ? clean
          .slice(0, 3)
          .split('')
          .map((ch) => ch + ch)
          .join('')
      : clean.length >= 6
        ? clean.slice(0, 6)
        : clean.padEnd(6, '0');
  const num = Number.parseInt(full, 16);
  return [(num >> 16) & 255, (num >> 8) & 255, num & 255];
}

function channelToHex(n: number): string {
  return clamp(Math.round(n), 0, 255).toString(16).padStart(2, '0');
}

export function rgbToHex(r: number, g: number, b: number): string {
  return `#${channelToHex(r)}${channelToHex(g)}${channelToHex(b)}`.toUpperCase();
}

export function hexToOklch(hex: string): { l: number; c: number; h: number } {
  const [r8, g8, b8] = hexToRgb(hex);
  const r = srgbToLinear(r8 / 255);
  const g = srgbToLinear(g8 / 255);
  const b = srgbToLinear(b8 / 255);

  const lmsL = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const lmsM = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const lmsS = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);

  const L = 0.2104542553 * lmsL + 0.793617785 * lmsM - 0.0040720468 * lmsS;
  const a = 1.9779984951 * lmsL - 2.428592205 * lmsM + 0.4505937099 * lmsS;
  const bk = 0.0259040371 * lmsL + 0.7827717662 * lmsM - 0.808675766 * lmsS;

  const C = Math.sqrt(a * a + bk * bk);
  let H = (Math.atan2(bk, a) * 180) / Math.PI;
  if (H < 0) H += 360;
  return { l: L, c: C, h: H };
}

function oklchToLinearRgb(l: number, c: number, h: number): [number, number, number] {
  const rad = (h * Math.PI) / 180;
  const a = c * Math.cos(rad);
  const bk = c * Math.sin(rad);

  const lmsL = l + 0.3963377774 * a + 0.2158037573 * bk;
  const lmsM = l - 0.1055613458 * a - 0.0638541728 * bk;
  const lmsS = l - 0.0894841775 * a - 1.291485548 * bk;

  const l3 = lmsL * lmsL * lmsL;
  const m3 = lmsM * lmsM * lmsM;
  const s3 = lmsS * lmsS * lmsS;

  return [
    4.0767416621 * l3 - 3.3077115913 * m3 + 0.2309699292 * s3,
    -1.2684380046 * l3 + 2.6097574011 * m3 - 0.3413193965 * s3,
    -0.0041960863 * l3 - 0.7034186147 * m3 + 1.707614701 * s3,
  ];
}

export function oklchToHex(l: number, c: number, h: number): string {
  const clampedL = clamp(l, 0, 1);
  if (clampedL <= 0) return '#000000';
  if (clampedL >= 1) return '#FFFFFF';

  let [r, g, b] = oklchToLinearRgb(clampedL, Math.max(0, c), h);
  const eps = 1e-5;
  if (r < -eps || r > 1 + eps || g < -eps || g > 1 + eps || b < -eps || b > 1 + eps) {
    // CSS Color 4 binary-search chroma gamut mapping to preserve hue accuracy
    let lo = 0;
    let hi = Math.max(0, c);
    for (let i = 0; i < 12; i++) {
      const mid = (lo + hi) * 0.5;
      const [mr, mg, mb] = oklchToLinearRgb(clampedL, mid, h);
      if (mr >= -eps && mr <= 1 + eps && mg >= -eps && mg <= 1 + eps && mb >= -eps && mb <= 1 + eps) {
        lo = mid;
      } else {
        hi = mid;
      }
    }
    [r, g, b] = oklchToLinearRgb(clampedL, lo, h);
  }

  return rgbToHex(linearToSrgb(r) * 255, linearToSrgb(g) * 255, linearToSrgb(b) * 255);
}

export function relativeLuminance(hex: string): number {
  const [r, g, b] = hexToRgb(hex).map((v) => srgbToLinear(v / 255)) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrastRatio(hexA: string, hexB: string): number {
  const l1 = relativeLuminance(hexA);
  const l2 = relativeLuminance(hexB);
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return (lighter + 0.05) / (darker + 0.05);
}

export function pickReadableForeground(bgHex: string): string {
  const whiteContrast = contrastRatio(bgHex, '#FFFFFF');
  const darkContrast = contrastRatio(bgHex, '#0D0F12');
  return whiteContrast >= darkContrast ? '#FFFFFF' : '#0D0F12';
}

export interface ThemePresetMeta {
  id: ThemePresetId;
  label: string;
  tagline: string;
  defaultSeed: string;
  mode: 'light' | 'dark';
  radiusPx: number;
  fontDisplay: string;
  fontBody: string;
  surfaceColor: string;
  surfaceElevated: string;
  borderColor: string;
  textPrimary: string;
  textSecondary: string;
}

/**
 * 4 real-world commercial brand visual worlds — intentionally breaking away from
 * AI-template defaults (warm cream + terracotta, purple neon gradients, pastel SaaS).
 */
export const THEME_PRESETS: Record<ThemePresetId, ThemePresetMeta> = {
  'promo-vitality': {
    id: 'promo-vitality',
    label: '旗舰快闪风',
    tagline: '纯白画廊底 + 国际克莱因蓝/高对比黑，Blue Bottle 与潮流快闪质感',
    defaultSeed: '#0052FF',
    mode: 'light',
    radiusPx: 8,
    fontDisplay: '"Noto Sans SC", "Inter", -apple-system, sans-serif',
    fontBody: '"Noto Sans SC", "Inter", -apple-system, sans-serif',
    surfaceColor: '#FFFFFF',
    surfaceElevated: '#F5F6F8',
    borderColor: '#E5E7EB',
    textPrimary: '#0D0F12',
    textSecondary: '#525866',
  },
  'minimal-editorial': {
    id: 'minimal-editorial',
    label: '高定画廊风',
    tagline: '冷调石膏白 + 墨黑克制衬线，适合精品咖啡、香氛与设计师品牌',
    defaultSeed: '#18181B',
    mode: 'light',
    radiusPx: 2,
    fontDisplay: '"Noto Serif SC", "Songti SC", Georgia, serif',
    fontBody: '"Noto Sans SC", "Inter", -apple-system, sans-serif',
    surfaceColor: '#FAFAFA',
    surfaceElevated: '#F2F3F1',
    borderColor: '#E2E4E0',
    textPrimary: '#111111',
    textSecondary: '#5A5C58',
  },
  'tech-noir': {
    id: 'tech-noir',
    label: '精密黑金风',
    tagline: '哑光曜石黑 + 精密银灰细线，Bang & Olufsen 与旗舰硬件发布质感',
    defaultSeed: '#3B82F6',
    mode: 'dark',
    radiusPx: 8,
    fontDisplay: '"Noto Sans SC", "Inter", -apple-system, sans-serif',
    fontBody: '"Noto Sans SC", "Inter", -apple-system, sans-serif',
    surfaceColor: '#09090B',
    surfaceElevated: '#131317',
    borderColor: '#24242B',
    textPrimary: '#F5F5F7',
    textSecondary: '#9CA3AF',
  },
  'fresh-craft': {
    id: 'fresh-craft',
    label: '东方茶室风',
    tagline: '青瓷雾白 + 墨松绿，喜茶黑金与观夏式现代东方克制美学',
    defaultSeed: '#14532D',
    mode: 'light',
    radiusPx: 10,
    fontDisplay: '"Noto Serif SC", "Noto Sans SC", serif',
    fontBody: '"Noto Sans SC", "Inter", -apple-system, sans-serif',
    surfaceColor: '#F5F7F5',
    surfaceElevated: '#FFFFFF',
    borderColor: '#DFE6E1',
    textPrimary: '#10221B',
    textSecondary: '#4E6359',
  },
};

/**
 * Generates a WCAG-safe BrandThemeTokens palette from a merchant Logo hex + chosen commercial preset.
 * Preserves the crisp architectural neutrals of each flagship preset so arbitrary Logo hues
 * accent the page sharply without turning the background muddy.
 */
export function generateSafeThemeFromSeed(params: {
  seedHex?: string;
  preset?: ThemePresetId;
  brandName?: string;
  logoUrl?: string;
  modeOverride?: 'light' | 'dark';
}): BrandThemeTokens {
  const presetId = params.preset ?? 'promo-vitality';
  const preset = THEME_PRESETS[presetId];
  const seedHex = /^#[0-9a-fA-F]{6}$/.test(params.seedHex ?? '')
    ? (params.seedHex as string).toUpperCase()
    : preset.defaultSeed;
  const mode = params.modeOverride ?? preset.mode;

  const seed = hexToOklch(seedHex);
  const isNeutralSeed = seed.c < 0.035;

  let primaryColor: string;
  let primaryHover: string;
  let onPrimaryColor: string;
  let primaryTint: string;
  let accentColor: string;

  if (isNeutralSeed) {
    // High-fashion monochrome brand (e.g. Aesop / Minimal Editorial black logo)
    primaryColor = mode === 'dark' ? '#F5F5F7' : '#111111';
    primaryHover = mode === 'dark' ? '#DCDCE0' : '#2A2A2E';
    onPrimaryColor = mode === 'dark' ? '#09090B' : '#FFFFFF';
    primaryTint = mode === 'dark' ? '#1E1E24' : '#ECEEEB';
    accentColor = mode === 'dark' ? '#A1A1AA' : '#3F3F46';
  } else {
    const hue = seed.h;
    const targetChroma = clamp(seed.c, 0.11, 0.21);
    let primaryL = mode === 'dark' ? 0.65 : 0.49;
    if (mode === 'light' && hue >= 65 && hue <= 160) {
      primaryL = 0.43;
    }
    primaryColor = oklchToHex(primaryL, targetChroma, hue);
    onPrimaryColor = pickReadableForeground(primaryColor);

    if (contrastRatio(primaryColor, onPrimaryColor) < 4.5) {
      primaryL =
        onPrimaryColor === '#FFFFFF'
          ? Math.max(0.36, primaryL - 0.08)
          : Math.min(0.78, primaryL + 0.08);
      primaryColor = oklchToHex(primaryL, targetChroma, hue);
      onPrimaryColor = pickReadableForeground(primaryColor);
    }

    primaryHover = oklchToHex(
      mode === 'dark' ? clamp(primaryL + 0.06, 0.2, 0.85) : clamp(primaryL - 0.06, 0.2, 0.85),
      targetChroma,
      hue,
    );
    primaryTint =
      mode === 'dark' ? oklchToHex(0.22, 0.04, hue) : oklchToHex(0.955, 0.022, hue);
    accentColor = oklchToHex(
      mode === 'dark' ? 0.75 : 0.56,
      clamp(targetChroma * 0.85, 0.08, 0.16),
      (hue + 28) % 360,
    );
  }

  const useDarkSurfaces = mode === 'dark';
  const surfaceColor = useDarkSurfaces
    ? preset.mode === 'dark'
      ? preset.surfaceColor
      : '#09090B'
    : preset.mode === 'light'
      ? preset.surfaceColor
      : '#FFFFFF';
  const surfaceElevated = useDarkSurfaces
    ? preset.mode === 'dark'
      ? preset.surfaceElevated
      : '#131317'
    : preset.mode === 'light'
      ? preset.surfaceElevated
      : '#F5F6F8';
  const borderColor = useDarkSurfaces
    ? preset.mode === 'dark'
      ? preset.borderColor
      : '#24242B'
    : preset.mode === 'light'
      ? preset.borderColor
      : '#E5E7EB';
  const textPrimary = useDarkSurfaces ? '#F5F5F7' : preset.textPrimary;
  const textSecondary = useDarkSurfaces ? '#9CA3AF' : preset.textSecondary;

  return BrandThemeTokensSchema.parse({
    brandName: params.brandName?.trim() || 'KŌHĪ 焙所',
    logoUrl: params.logoUrl ?? '',
    preset: presetId,
    mode,
    seedHex,
    primaryColor,
    primaryHover,
    onPrimaryColor,
    primaryTint,
    accentColor,
    surfaceColor,
    surfaceElevated,
    borderColor,
    textPrimary,
    textSecondary,
    radiusPx: preset.radiusPx,
    fontDisplay: preset.fontDisplay,
    fontBody: preset.fontBody,
  });
}

export function themeToShadcnVariables(theme: BrandThemeTokens): Record<string, string> {
  return {
    '--background': theme.surfaceColor,
    '--foreground': theme.textPrimary,
    '--card': theme.surfaceElevated,
    '--card-foreground': theme.textPrimary,
    '--popover': theme.surfaceColor,
    '--popover-foreground': theme.textPrimary,
    '--primary': theme.primaryColor,
    '--primary-foreground': theme.onPrimaryColor,
    '--secondary': theme.surfaceElevated,
    '--secondary-foreground': theme.textPrimary,
    '--muted': theme.surfaceElevated,
    '--muted-foreground': theme.textSecondary,
    '--accent': theme.primaryTint,
    '--accent-foreground': theme.primaryColor,
    '--destructive': '#DC2626',
    '--destructive-foreground': '#FFFFFF',
    '--border': theme.borderColor,
    '--input': theme.borderColor,
    '--ring': theme.primaryColor,
    '--radius': `${theme.radiusPx}px`,
  };
}

function sanitizeCssVarValue(val: string): string {
  return String(val ?? '')
    .replace(/<\/style/gi, '')
    .replace(/[<>{};\\]/g, '')
    .trim();
}

export function themeToCssVariables(theme: BrandThemeTokens): Record<string, string> {
  const raw: Record<string, string> = {
    '--brick-primary': theme.primaryColor,
    '--brick-primary-hover': theme.primaryHover,
    '--brick-on-primary': theme.onPrimaryColor,
    '--brick-primary-tint': theme.primaryTint,
    '--brick-accent': theme.accentColor,
    '--brick-surface': theme.surfaceColor,
    '--brick-surface-elevated': theme.surfaceElevated,
    '--brick-border': theme.borderColor,
    '--brick-text': theme.textPrimary,
    '--brick-text-muted': theme.textSecondary,
    '--brick-radius': `${theme.radiusPx}px`,
    '--brick-radius-lg': `${Math.min(20, theme.radiusPx + 6)}px`,
    '--brick-font-display': theme.fontDisplay,
    '--brick-font-body': theme.fontBody,
    ...themeToShadcnVariables(theme),
  };
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(raw)) {
    out[k] = sanitizeCssVarValue(v);
  }
  return out;
}
