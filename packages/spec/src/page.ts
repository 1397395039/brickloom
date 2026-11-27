import { z } from 'zod';
import {
  createDefaultPageApiConfig,
  PageApiConfigSchema,
  type PageApiConfig,
} from './api-runtime.js';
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
  brickVersions: z.record(z.string()).default({}),
});
export type PageDocument = z.infer<typeof PageDocumentSchema>;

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
  content: Array<{
    type: string;
    props: Record<string, unknown> & { id: string };
  }>;
  zones?: Record<string, Array<{ type: string; props: Record<string, unknown> & { id: string } }>>;
}

export function pageDocumentToPuckData(doc: PageDocument): PuckCompatibleData {
  return {
    root: {
      props: {
        title: doc.title,
        description: doc.description,
        theme: doc.theme,
        dataSource: doc.dataSource ?? createDefaultPageApiConfig(),
      },
    },
    content: doc.blocks.map((block) => ({
      type: block.type,
      props: {
        ...block.props,
        id: block.id,
      },
    })),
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

  return {
    version: '1.0',
    title: rootProps?.title ?? prevDoc?.title ?? '品牌营销活动页',
    description: rootProps?.description ?? prevDoc?.description ?? '',
    theme,
    assets: prevDoc?.assets ?? [],
    links: prevDoc?.links ?? [],
    dataSource,
    blocks: (puckData.content ?? []).map((item, idx) => {
      const { id, ...rest } = item.props ?? {};
      return {
        id: typeof id === 'string' && id.length > 0 ? id : `${item.type}-${idx + 1}`,
        type: item.type,
        props: rest,
      };
    }),
    brickVersions: prevDoc?.brickVersions ?? {},
  };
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
    brickVersions: overrides?.brickVersions ?? {},
  });
}
