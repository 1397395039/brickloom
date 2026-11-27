import { z } from 'zod';
import {
  createDefaultPageApiConfig,
  PageApiConfigSchema,
  type PageApiConfig,
} from './api-runtime.js';
import type { CustomBrickSpec } from './custom-brick.js';
import { BrandThemeTokensSchema, generateSafeThemeFromSeed, type BrandThemeTokens } from './theme.js';

export const UploadedAssetSchema = z.object({
  id: z.string(),
  name: z.string(),
  kind: z.enum(['logo', 'product', 'banner', 'qrcode']),
  sourceType: z.enum(['upload', 'url']).default('upload'),
  dataUrl: z.string(),
  description: z.string().default(''),
});
export type UploadedAsset = z.infer<typeof UploadedAssetSchema>;

export const MerchantLinkSchema = z.object({
  id: z.string(),
  label: z.string().min(1),
  kind: z.enum(['buy', 'coupon', 'landing', 'webhook', 'social']).default('buy'),
  url: z.string().min(1),
});
export type MerchantLink = z.infer<typeof MerchantLinkSchema>;

export const BrickNodeSchema = z.object({
  id: z.string().min(1),
  type: z.string().min(1),
  props: z.record(z.unknown()),
});
export type BrickNode = z.infer<typeof BrickNodeSchema>;

export const PageDocumentSchema = z.object({
  version: z.literal('1.0').default('1.0'),
  title: z.string().default('品牌营销活动页'),
  description: z.string().default(''),
  theme: BrandThemeTokensSchema,
  assets: z.array(UploadedAssetSchema).default([]),
  links: z.array(MerchantLinkSchema).default([]),
  dataSource: PageApiConfigSchema.default(() => createDefaultPageApiConfig()),
  blocks: z.array(BrickNodeSchema).default([]),
  zones: z.record(z.array(BrickNodeSchema)).default({}),
  brickVersions: z.record(z.string()).default({}),
});
export type PageDocument = z.infer<typeof PageDocumentSchema>;

export interface PuckCompatibleItem {
  type: string;
  props: Record<string, unknown> & { id: string };
}

/**
 * Minimal structural representation of @puckeditor/core Data so @brick/spec stays decoupled.
 */
export interface PuckCompatibleData {
  root: {
    props: {
      title: string;
      description?: string;
      theme: BrandThemeTokens;
      dataSource?: PageApiConfig;
    };
  };
  content: PuckCompatibleItem[];
  zones?: Record<string, PuckCompatibleItem[]>;
}

function isPuckItemCandidate(val: unknown): val is { type: string; props: Record<string, unknown> } {
  if (!val || typeof val !== 'object' || Array.isArray(val)) return false;
  const obj = val as Record<string, unknown>;
  return (
    typeof obj.type === 'string' &&
    obj.type.length > 0 &&
    Boolean(obj.props) &&
    typeof obj.props === 'object' &&
    !Array.isArray(obj.props)
  );
}

function isBrickNodeCandidate(val: unknown): val is BrickNode {
  if (!isPuckItemCandidate(val)) return false;
  const obj = val as Record<string, unknown>;
  return typeof obj.id === 'string' && obj.id.length > 0;
}

function normalizeSlotValueToPuck(val: unknown): unknown {
  if (!Array.isArray(val)) return val;
  if (val.length === 0) return val;
  if (val.every((item) => isPuckItemCandidate(item) || isBrickNodeCandidate(item))) {
    return val.map((item, idx) => {
      const rec = item as Record<string, any>;
      const rawProps = (rec.props ?? {}) as Record<string, unknown>;
      const id =
        typeof rec.id === 'string' && rec.id.length > 0
          ? rec.id
          : typeof rawProps.id === 'string' && rawProps.id.length > 0
            ? rawProps.id
            : `${rec.type}-slot-${idx + 1}`;
      const mappedProps: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(rawProps)) {
        mappedProps[k] = normalizeSlotValueToPuck(v);
      }
      return {
        type: String(rec.type),
        props: {
          ...mappedProps,
          id,
        },
      };
    });
  }
  return val;
}

function normalizeSlotValueFromPuck(val: unknown): unknown {
  if (!Array.isArray(val)) return val;
  if (val.length === 0) return val;
  if (val.every((item) => isPuckItemCandidate(item))) {
    return val.map((item, idx) => {
      const { id, ...rest } = item.props ?? {};
      const mappedProps: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(rest)) {
        mappedProps[k] = normalizeSlotValueFromPuck(v);
      }
      return {
        id: typeof id === 'string' && id.length > 0 ? id : `${item.type}-slot-${idx + 1}`,
        type: item.type,
        props: mappedProps,
      };
    });
  }
  return val;
}

function blockToPuckItem(block: BrickNode): PuckCompatibleItem {
  const mappedProps: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(block.props ?? {})) {
    mappedProps[k] = normalizeSlotValueToPuck(v);
  }
  return {
    type: block.type,
    props: {
      ...mappedProps,
      id: block.id,
    },
  };
}

function puckItemToBlock(item: PuckCompatibleItem, idx: number): BrickNode {
  const { id, ...rest } = item.props ?? {};
  const mappedProps: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(rest)) {
    mappedProps[k] = normalizeSlotValueFromPuck(v);
  }
  return {
    id: typeof id === 'string' && id.length > 0 ? id : `${item.type}-${idx + 1}`,
    type: item.type,
    props: mappedProps,
  };
}

export function pageDocumentToPuckData(doc: PageDocument): PuckCompatibleData {
  const zonesOut: Record<string, PuckCompatibleItem[]> = {};
  if (doc.zones && typeof doc.zones === 'object') {
    for (const [zoneKey, nodes] of Object.entries(doc.zones)) {
      if (Array.isArray(nodes)) {
        zonesOut[zoneKey] = nodes.map(blockToPuckItem);
      }
    }
  }

  return {
    root: {
      props: {
        title: doc.title,
        description: doc.description,
        theme: doc.theme,
        dataSource: doc.dataSource ?? createDefaultPageApiConfig(),
      },
    },
    content: doc.blocks.map(blockToPuckItem),
    ...(Object.keys(zonesOut).length > 0 ? { zones: zonesOut } : {}),
  };
}

export function puckDataToPageDocument(
  puckData: PuckCompatibleData,
  prevDoc?: Partial<PageDocument>,
): PageDocument {
  const rootProps = puckData.root?.props;
  const theme = rootProps?.theme
    ? BrandThemeTokensSchema.parse(rootProps.theme)
    : prevDoc?.theme ?? generateSafeThemeFromSeed({});
  const rawDataSource = prevDoc?.dataSource ?? rootProps?.dataSource;
  const dataSource = rawDataSource
    ? PageApiConfigSchema.parse(rawDataSource)
    : createDefaultPageApiConfig();

  const zones: Record<string, BrickNode[]> = {};
  if (puckData.zones && typeof puckData.zones === 'object') {
    for (const [zoneKey, items] of Object.entries(puckData.zones)) {
      if (Array.isArray(items)) {
        zones[zoneKey] = items.map(puckItemToBlock);
      }
    }
  }

  return {
    version: '1.0',
    title: rootProps?.title ?? prevDoc?.title ?? '品牌营销活动页',
    description: rootProps?.description ?? prevDoc?.description ?? '',
    theme,
    assets: prevDoc?.assets ?? [],
    links: prevDoc?.links ?? [],
    dataSource,
    blocks: (puckData.content ?? []).map(puckItemToBlock),
    zones,
    brickVersions: prevDoc?.brickVersions ?? {},
  };
}

export interface WalkBlockContext {
  zoneKey?: string;
  slotKey?: string;
  parentBlockId?: string;
  depth: number;
  topLevelIndex?: number;
}

/**
 * Recursively visits every BrickNode across top-level `doc.blocks`, legacy Puck `doc.zones`,
 * and Puck v0.24 inline slot arrays (e.g. `SectionSplit.props.leftSlot` / `rightSlot`).
 */
export function walkPageBlocks(
  doc: Pick<PageDocument, 'blocks' | 'zones'>,
  visitor: (block: BrickNode, ctx: WalkBlockContext) => void,
): void {
  const visitNode = (node: BrickNode, ctx: WalkBlockContext) => {
    visitor(node, ctx);
    if (ctx.depth >= 8 || !node.props || typeof node.props !== 'object') return;
    for (const [propKey, propVal] of Object.entries(node.props)) {
      if (!Array.isArray(propVal) || propVal.length === 0) continue;
      if (!propVal.every((el) => isPuckItemCandidate(el))) continue;
      propVal.forEach((rawChild, childIdx) => {
        const rec = rawChild as Record<string, any>;
        const childProps = (rec.props ?? {}) as Record<string, unknown>;
        const childId =
          typeof rec.id === 'string' && rec.id.length > 0
            ? rec.id
            : typeof childProps.id === 'string' && childProps.id.length > 0
              ? childProps.id
              : `${rec.type}-${propKey}-${childIdx + 1}`;
        visitNode(
          {
            id: childId,
            type: String(rec.type),
            props: childProps,
          },
          {
            slotKey: propKey,
            parentBlockId: node.id,
            depth: ctx.depth + 1,
          },
        );
      });
    }
  };

  (doc.blocks ?? []).forEach((block, idx) => {
    visitNode(block, { depth: 0, topLevelIndex: idx });
  });

  if (doc.zones && typeof doc.zones === 'object') {
    for (const [zoneKey, nodes] of Object.entries(doc.zones)) {
      if (!Array.isArray(nodes)) continue;
      for (const node of nodes) {
        visitNode(node, { zoneKey, depth: 1 });
      }
    }
  }
}

/**
 * Keeps `doc.brickVersions` synchronized with the code-backed custom bricks currently present
 * anywhere on the page (top-level or inside `SectionSplit` slots/zones):
 * - Preserves already version-locked entries
 * - Automatically locks newly added code bricks to their current `activeVersion`
 * - Drops entries for removed code bricks
 */
export function reconcileBrickVersions(
  doc: Pick<PageDocument, 'blocks' | 'zones'>,
  customBricks: readonly CustomBrickSpec[],
  prevVersions: Record<string, string> = {},
): Record<string, string> {
  const codeBrickMap = new Map<string, string>();
  for (const spec of customBricks) {
    if (spec.kind === 'code' && spec.codeMeta?.activeVersion) {
      codeBrickMap.set(spec.name, spec.codeMeta.activeVersion);
    }
  }
  const usedTypes = new Set<string>();
  walkPageBlocks(doc, (block) => {
    usedTypes.add(block.type);
  });

  const next: Record<string, string> = {};
  for (const typeName of usedTypes) {
    if (prevVersions[typeName]) {
      next[typeName] = prevVersions[typeName]!;
    } else if (codeBrickMap.has(typeName)) {
      next[typeName] = codeBrickMap.get(typeName)!;
    }
  }
  return next;
}

export function createEmptyPageDocument(overrides?: Partial<PageDocument>): PageDocument {
  return PageDocumentSchema.parse({
    version: '1.0',
    title: overrides?.title ?? '品牌营销活动页',
    description: overrides?.description ?? '',
    theme: overrides?.theme ?? generateSafeThemeFromSeed({}),
    assets: overrides?.assets ?? [],
    links: overrides?.links ?? [],
    dataSource: overrides?.dataSource ?? createDefaultPageApiConfig(),
    blocks: overrides?.blocks ?? [],
    zones: overrides?.zones ?? {},
    brickVersions: overrides?.brickVersions ?? {},
  });
}
