import { z } from 'zod';
import {
  GoogleApiResponseSchema,
  PageApiConfigSchema,
} from './api-runtime.js';
import { ViewportKindSchema } from './brick.js';
import { CustomBrickSpecSchema } from './custom-brick.js';
import { BrickNodeSchema, MerchantLinkSchema, UploadedAssetSchema } from './page.js';
import { SitePageSchema } from './site.js';
import { BrandThemeTokensSchema, ThemePresetIdSchema } from './theme.js';

export const CanvasPatchActionSchema = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('update_block_props'),
    blockId: z.string(),
    patch: z.record(z.unknown()),
  }),
  z.object({
    kind: z.literal('batch_update_colors'),
    target: z.string().default('*').describe('目标积木 ID、组件类型名或 *（全部组件）'),
    buttonBgColor: z.string().optional(),
    buttonTextColor: z.string().optional(),
    numberColor: z.string().optional(),
  }),
  z.object({
    kind: z.literal('insert_block'),
    index: z.number().int().min(0),
    block: BrickNodeSchema,
  }),
  z.object({
    kind: z.literal('move_block'),
    blockId: z.string(),
    toIndex: z.number().int().min(0),
  }),
  z.object({
    kind: z.literal('reorder_blocks'),
    blockIds: z.array(z.string()).min(1),
  }),
  z.object({
    kind: z.literal('remove_block'),
    blockId: z.string(),
  }),
  z.object({
    kind: z.literal('replace_block'),
    blockId: z.string(),
    block: BrickNodeSchema,
  }),
  z.object({
    kind: z.literal('update_page_meta'),
    title: z.string().optional(),
    description: z.string().optional(),
  }),
  z.object({
    kind: z.literal('update_brand_theme'),
    seedHex: z.string().optional(),
    preset: ThemePresetIdSchema.optional(),
    brandName: z.string().optional(),
    mode: z.enum(['light', 'dark']).optional(),
  }),
]);
export type CanvasPatchAction = z.infer<typeof CanvasPatchActionSchema>;

export const PageOutlineItemSchema = z.object({
  id: z.string(),
  type: z.string(),
  label: z.string(),
  summary: z.string(),
});
export type PageOutlineItem = z.infer<typeof PageOutlineItemSchema>;

export const AgentGenerationScopeSchema = z.enum(['auto', 'single-page', 'multi-page']);
export type AgentGenerationScope = z.infer<typeof AgentGenerationScopeSchema>;

export const AgentSitePageBlockSummarySchema = z.object({
  id: z.string(),
  type: z.string(),
  summary: z.string().default(''),
});

export const AgentSitePageSummarySchema = z.object({
  id: z.string(),
  slug: z.string(),
  title: z.string(),
  isHome: z.boolean().default(false),
  blockCount: z.number().int().nonnegative().default(0),
  blocks: z.array(AgentSitePageBlockSummarySchema).default([]),
});
export type AgentSitePageSummary = z.infer<typeof AgentSitePageSummarySchema>;

export const AgentRunRequestSchema = z.object({
  prompt: z.string().min(1, '请输入想要搭建或修改的营销需求'),
  mode: z.enum(['auto', 'build', 'patch']).default('auto'),
  generationScope: AgentGenerationScopeSchema.default('auto'),
  activeViewport: ViewportKindSchema.default('h5'),
  brandTheme: BrandThemeTokensSchema,
  activePageId: z.string().optional(),
  sitePages: z.array(AgentSitePageSummarySchema).default([]),
  pageTitle: z.string().default('品牌营销活动页'),
  pageDescription: z.string().default(''),
  pageOutline: z.array(PageOutlineItemSchema).default([]),
  currentBlocks: z.array(BrickNodeSchema).default([]),
  selectedBlock: BrickNodeSchema.nullable().default(null),
  uploadedAssets: z.array(UploadedAssetSchema).default([]),
  merchantLinks: z.array(MerchantLinkSchema).default([]),
  dataSource: PageApiConfigSchema.optional(),
  lockedBrickTypes: z.array(z.string()).default([]),
  campaignGoal: z.string().default(''),
  conversationHistory: z
    .array(
      z.object({
        role: z.enum(['user', 'assistant']),
        content: z.string(),
      }),
    )
    .max(12)
    .default([]),
  modelOverride: z
    .object({
      provider: z.enum(['deepseek', 'openai-compatible']).optional(),
      model: z.string().optional(),
    })
    .optional(),
});
export type AgentRunRequest = z.infer<typeof AgentRunRequestSchema>;

export type SitePatchAction =
  | { kind: 'add_subpage'; page: z.infer<typeof SitePageSchema>; syncNavbars?: boolean }
  | { kind: 'update_page_block_props'; pageId: string; blockId: string; patch: Record<string, unknown> }
  | {
      kind: 'update_page_block_link';
      pageId: string;
      blockId: string;
      fieldPath: string;
      targetUrl: string;
      ctaText?: string;
    }
  | {
      kind: 'update_site_theme';
      seedHex?: string;
      preset?: z.infer<typeof ThemePresetIdSchema>;
      brandName?: string;
      mode?: 'light' | 'dark';
    };

export type AgentStage =
  | 'analyzing_brand'
  | 'planning_outline'
  | 'fetching_bricks'
  | 'generating'
  | 'validating'
  | 'patching';

export type AgentStreamEvent =
  | { type: 'stage'; stage: AgentStage; message: string }
  | {
      type: 'outline_ready';
      title: string;
      blocks: Array<{ index: number; type: string; label: string; goal: string }>;
    }
  | {
      type: 'site_outline_ready';
      siteName: string;
      homePageId: string;
      theme: z.infer<typeof BrandThemeTokensSchema>;
      pages: Array<{
        id: string;
        slug: string;
        title: string;
        isHome: boolean;
        goal: string;
        blocks: Array<{ index: number; type: string; label: string; goal: string }>;
      }>;
    }
  | {
      type: 'page_created';
      pageId: string;
      slug: string;
      title: string;
      isHome: boolean;
      description: string;
      canvasPosition: { x: number; y: number };
    }
  | {
      type: 'page_done';
      pageId: string;
      title: string;
      blockCount: number;
    }
  | {
      type: 'block_progress';
      pageId?: string;
      index: number;
      typeName: string;
      label: string;
      status: 'running' | 'done' | 'fallback';
    }
  | {
      type: 'tool_call';
      id: string;
      tool: string;
      summary: string;
      status: 'running' | 'done' | 'error';
    }
  | { type: 'page_reset'; title: string; description: string }
  | { type: 'theme_patch'; theme: z.infer<typeof BrandThemeTokensSchema> }
  | {
      type: 'data_source_patch';
      dataSource: z.infer<typeof PageApiConfigSchema>;
      latestResponse?: z.infer<typeof GoogleApiResponseSchema> | null;
    }
  | { type: 'custom_brick_created'; spec: z.infer<typeof CustomBrickSpecSchema> }
  | { type: 'block_append'; pageId?: string; block: z.infer<typeof BrickNodeSchema> }
  | { type: 'canvas_patch'; action: CanvasPatchAction }
  | { type: 'site_patch'; action: SitePatchAction }
  | { type: 'assistant_text'; delta: string }
  | { type: 'error'; message: string; recoverable: boolean }
  | {
      type: 'done';
      mode: 'build' | 'patch';
      usage: {
        provider: string;
        model: string;
        inputTokens: number;
        outputTokens: number;
        latencyMs: number;
        retries: number;
      };
    };
