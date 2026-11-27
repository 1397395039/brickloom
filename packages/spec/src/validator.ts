import type { BrickCatalogEntry } from './brick.js';
import { walkPageBlocks, type BrickNode, type PageDocument, type UploadedAsset } from './page.js';

export interface ValidationIssue {
  layer: 'schema' | 'semantic';
  blockId?: string;
  blockType?: string;
  path?: string;
  message: string;
}

export interface PageValidationResult {
  valid: boolean;
  errors: ValidationIssue[];
  warnings: ValidationIssue[];
}

export const BUILTIN_ART_TOKENS = [
  'art://coffee-roast',
  'art://promo-burst',
  'art://minimal-arch',
  'art://botanical-tea',
  'art://tech-wave',
  'art://studio-product',
  'art://gift-box',
  'art://bakery-warm',
] as const;

export type BuiltinArtToken = (typeof BUILTIN_ART_TOKENS)[number];

/**
 * Checks whether an image string is safe & controlled (no hallucinated dead external URLs).
 */
export function isControlledImageSrc(src: unknown, uploadedAssets: UploadedAsset[] = []): boolean {
  if (typeof src !== 'string' || src.trim() === '') return true;
  if (src.startsWith('data:image/')) return true;
  if (src.startsWith('art://')) return true;
  if (src.startsWith('/')) return true;
  if (uploadedAssets.some((a) => a.dataUrl === src || `asset://${a.id}` === src)) return true;
  return false;
}

function deepSanitizeImages(
  value: unknown,
  uploadedAssets: UploadedAsset[],
  fallbackArt: BuiltinArtToken,
  assetCursor: { idx: number },
  keyHint = '',
): unknown {
  if (typeof value === 'string') {
    const looksLikeImageField = /image|avatar|cover|banner|photo|logo|qr/i.test(keyHint);
    if (looksLikeImageField && value.startsWith('http') && !isControlledImageSrc(value, uploadedAssets)) {
      const productAssets = uploadedAssets.filter((a) => a.kind !== 'logo');
      if (productAssets.length > 0 && !/avatar|qr/i.test(keyHint)) {
        const chosen = productAssets[assetCursor.idx % productAssets.length]!;
        assetCursor.idx += 1;
        return chosen.dataUrl;
      }
      return fallbackArt;
    }
    if (value.startsWith('asset://')) {
      const id = value.slice('asset://'.length);
      const match = uploadedAssets.find((a) => a.id === id);
      return match ? match.dataUrl : fallbackArt;
    }
    return value;
  }

  if (Array.isArray(value)) {
    return value.map((item) => deepSanitizeImages(item, uploadedAssets, fallbackArt, assetCursor, keyHint));
  }

  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      out[k] = deepSanitizeImages(v, uploadedAssets, fallbackArt, assetCursor, k);
    }
    return out;
  }

  return value;
}

/**
 * Validates and repairs a single BrickNode against its catalog entry.
 * Merges missing fields with defaultProps and strips hallucinated external image URLs.
 */
export function sanitizeAndValidateBlock(
  node: BrickNode,
  catalogMap: ReadonlyMap<string, BrickCatalogEntry>,
  uploadedAssets: UploadedAsset[] = [],
  fallbackArt: BuiltinArtToken = 'art://promo-burst',
): { ok: true; block: BrickNode } | { ok: false; issues: ValidationIssue[]; fallbackBlock?: BrickNode } {
  const entry = catalogMap.get(node.type);
  if (!entry) {
    return {
      ok: false,
      issues: [
        {
          layer: 'schema',
          blockId: node.id,
          blockType: node.type,
          message: `未知积木类型 "${node.type}"，不在注册表白名单内。`,
        },
      ],
    };
  }

  const sanitizedRaw = deepSanitizeImages(
    { ...(entry.defaultProps as Record<string, unknown>), ...node.props },
    uploadedAssets,
    fallbackArt,
    { idx: 0 },
  ) as Record<string, unknown>;

  const parsed = entry.propsSchema.safeParse(sanitizedRaw);
  if (parsed.success) {
    const finalProps = { ...(parsed.data as Record<string, unknown>) };

    // Recursively sanitize & validate nested blocks inside declared slotFields (e.g. SectionSplit)
    if (entry.meta.slotFields && entry.meta.slotFields.length > 0) {
      for (const slotField of entry.meta.slotFields) {
        const rawSlot = sanitizedRaw[slotField];
        if (Array.isArray(rawSlot)) {
          const validChildren: unknown[] = [];
          for (let i = 0; i < rawSlot.length; i++) {
            const child = rawSlot[i] as Record<string, any>;
            if (!child || typeof child !== 'object' || typeof child.type !== 'string') continue;
            const childProps = (child.props ?? {}) as Record<string, unknown>;
            const childId =
              typeof child.id === 'string' && child.id
                ? child.id
                : typeof childProps.id === 'string' && childProps.id
                  ? childProps.id
                  : `${child.type}-${slotField}-${i + 1}`;
            const childRes = sanitizeAndValidateBlock(
              { id: childId, type: child.type, props: childProps },
              catalogMap,
              uploadedAssets,
              fallbackArt,
            );
            if (childRes.ok) {
              validChildren.push(childRes.block);
            } else if (childRes.fallbackBlock) {
              validChildren.push(childRes.fallbackBlock);
            }
          }
          finalProps[slotField] = validChildren;
        }
      }
    }

    return {
      ok: true,
      block: {
        id: node.id,
        type: node.type,
        props: finalProps,
      },
    };
  }

  const issues: ValidationIssue[] = parsed.error.issues.map((issue) => ({
    layer: 'schema',
    blockId: node.id,
    blockType: node.type,
    path: issue.path.join('.'),
    message: `${issue.path.join('.') || 'props'}: ${issue.message}`,
  }));

  return {
    ok: false,
    issues,
    fallbackBlock: {
      id: node.id,
      type: node.type,
      props: entry.defaultProps as Record<string, unknown>,
    },
  };
}

/**
 * Two-layer page validator:
 * - Layer 1: Structural Zod schema checks for every block
 * - Layer 2: Marketing UX & layout semantic guardrails
 */
export function validatePageDocument(
  doc: PageDocument,
  catalog: readonly BrickCatalogEntry[],
): PageValidationResult {
  const catalogMap = new Map(catalog.map((c) => [c.meta.name, c]));
  const errors: ValidationIssue[] = [];
  const warnings: ValidationIssue[] = [];

  if (doc.blocks.length === 0) {
    warnings.push({
      layer: 'semantic',
      message: '当前页面还没有任何积木区块。',
    });
  }

  const counts = new Map<string, number>();
  let hasConversion = false;
  let totalBlocks = 0;

  walkPageBlocks(doc, (block, ctx) => {
    totalBlocks += 1;
    const entry = catalogMap.get(block.type);
    if (!entry) {
      errors.push({
        layer: 'schema',
        blockId: block.id,
        blockType: block.type,
        message: `积木 "${block.type}" 不存在于注册表。`,
      });
      return;
    }

    const res = entry.propsSchema.safeParse(block.props);
    if (!res.success) {
      for (const issue of res.error.issues) {
        errors.push({
          layer: 'schema',
          blockId: block.id,
          blockType: block.type,
          path: issue.path.join('.'),
          message: `积木 ${block.type} 字段 ${issue.path.join('.') || 'props'} 校验失败: ${issue.message}`,
        });
      }
    }

    const nextCount = (counts.get(block.type) ?? 0) + 1;
    counts.set(block.type, nextCount);

    if (entry.meta.maxPerPage && nextCount > entry.meta.maxPerPage) {
      errors.push({
        layer: 'semantic',
        blockId: block.id,
        blockType: block.type,
        message: `积木 ${block.type} 每页最多允许 ${entry.meta.maxPerPage} 个，当前出现 ${nextCount} 次。`,
      });
    }

    if (entry.meta.mustBeLast && (ctx.depth > 0 || ctx.topLevelIndex !== doc.blocks.length - 1)) {
      errors.push({
        layer: 'semantic',
        blockId: block.id,
        blockType: block.type,
        message: `积木 ${block.type}（吸底栏）必须放置在页面最末尾（不可嵌套在分栏中）。`,
      });
    }

    if (entry.meta.isConversionBlock) {
      hasConversion = true;
    }

    // Mobile overflow guardrail for hero headlines
    if (block.type === 'HeroPromo' && typeof block.props.headline === 'string' && block.props.headline.length > 44) {
      warnings.push({
        layer: 'semantic',
        blockId: block.id,
        blockType: block.type,
        path: 'headline',
        message: '首屏主标题超过 44 字，建议精简以保证移动端 H5 一屏视觉冲击力。',
      });
    }
  });

  if (totalBlocks >= 2 && !hasConversion) {
    warnings.push({
      layer: 'semantic',
      message: '页面缺少明显的营销转化入口（如领券、商品卡、留资表单或吸底转化栏）。',
    });
  }

  return {
    valid: errors.length === 0,
    errors,
    warnings,
  };
}
