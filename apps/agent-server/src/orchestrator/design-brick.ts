import { generateObject } from 'ai';
import { z } from 'zod';
import {
  BrickCategorySchema,
  CustomBrickLayoutSchema,
  CustomBrickPropsSchema,
  evaluateCustomBrickCompliance,
  generateCompliantBrickSourcePreview,
  type CustomBrickSpec,
} from '@brick/spec';
import { resolveModel } from '../llm/gateway.js';

export const DesignCustomBrickRequestSchema = z.object({
  prompt: z.string().min(2, '请简单描述你想定制的组件功能和视觉效果'),
  label: z.string().max(24).optional(),
  category: BrickCategorySchema.optional(),
  referenceImageUrl: z.string().default(''),
  referenceImageName: z.string().default(''),
  preferredLayout: CustomBrickLayoutSchema.optional(),
  currentDraft: z
    .object({
      id: z.string(),
      name: z.string(),
      label: z.string(),
      category: BrickCategorySchema,
      description: z.string(),
      layout: CustomBrickLayoutSchema,
      defaultProps: CustomBrickPropsSchema,
    })
    .optional(),
});

export type DesignCustomBrickRequest = z.infer<typeof DesignCustomBrickRequestSchema>;

const aiBrickDesignSchema = z.object({
  englishName: z
    .string()
    .regex(/^[A-Z][a-zA-Z0-9]{2,36}$/)
    .describe('大驼峰英文组件名，必须以 Custom 开头，例如 CustomGameHeroCard'),
  label: z.string().min(2).max(16).describe('面向商家的中文组件名称'),
  category: BrickCategorySchema,
  description: z.string().min(6).max(120).describe('一句话说明该定制组件的适用营销场景'),
  tags: z.array(z.string()).min(2).max(5).describe('检索标签'),
  layout: CustomBrickLayoutSchema.describe(
    '最契合该需求的合规版式：media-split(图文分栏) / editorial-banner(全宽海报横幅) / card-showcase(大图+卖点卡片网格) / stat-spotlight(大数字焦点+视觉图) / feature-strip(无大图精炼多列卖点条)',
  ),
  isConversionBlock: z.boolean().default(true),
  defaultProps: CustomBrickPropsSchema,
});

function sanitizeComponentName(raw: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9]/g, '');
  const withPrefix = cleaned.startsWith('Custom') ? cleaned : `Custom${cleaned || 'MarketingBlock'}`;
  const pascal = withPrefix.charAt(0).toUpperCase() + withPrefix.slice(1);
  return pascal.slice(0, 38);
}

/**
 * Designs (or refines) a 100% Brick-Spec-compliant custom component from a merchant's
 * uploaded image + plain-language description.
 */
export async function designCustomBrickWithAgent(req: DesignCustomBrickRequest): Promise<{
  spec: CustomBrickSpec;
  sourcePreview: { schemaSource: string; componentSource: string };
}> {
  const now = new Date().toISOString();
  const resolved = resolveModel('planner');
  const effectiveImage = req.referenceImageUrl.trim() || 'art://promo-burst';

  if (!resolved) {
    const name = sanitizeComponentName(req.currentDraft?.name ?? 'CustomCampaignBlock');
    const label = req.label?.trim() || req.currentDraft?.label || '定制营销组件';
    const layout = req.preferredLayout ?? req.currentDraft?.layout ?? 'media-split';
    const defaultProps = CustomBrickPropsSchema.parse({
      ...req.currentDraft?.defaultProps,
      headline: label,
      subheadline: req.prompt,
      imageUrl: effectiveImage,
      ctaText: '立即体验',
      ctaUrl: '#lead-form',
    });
    const compliance = evaluateCustomBrickCompliance({ name, label, layout, defaultProps });
    const spec: CustomBrickSpec = {
      id: req.currentDraft?.id ?? `custom-${Date.now()}`,
      kind: 'declarative',
      name,
      label,
      category: req.category ?? req.currentDraft?.category ?? 'info',
      description: req.prompt.slice(0, 120),
      tags: ['自定义', label],
      layout,
      supportedViewports: ['h5', 'pc'],
      isConversionBlock: true,
      referenceImageUrl: req.referenceImageUrl,
      designPrompt: req.prompt,
      defaultProps,
      compliance,
      createdAt: now,
      updatedAt: now,
    };
    return { spec, sourcePreview: generateCompliantBrickSourcePreview(spec) };
  }

  const draftContext = req.currentDraft
    ? `\n当前已有组件草稿（请在此基础上按用户新要求精准微调，保持组件名 ${req.currentDraft.name}）：\n${JSON.stringify(req.currentDraft, null, 2)}`
    : '';

  const aiRes = await generateObject({
    model: resolved.model,
    schema: aiBrickDesignSchema,
    temperature: 0.55,
    system: `你是 Brick Frontend 内部设计系统架构师。你需要根据用户上传的图片和简短需求描述，设计一个严格符合 Brick Component Spec v1.0 的标准化定制营销组件。

设计规范硬性要求：
1. 英文组件名必须以 Custom 开头且为大驼峰（如 CustomHeroSkillCard、CustomStoreCouponBanner）。
2. 所有文案必须是真实、克制、有商业转化张力的中文，严禁占位符与 AI 味中点串。
3. 标题控制在 6-24 字，确保 H5 (375px) 与 PC (1280px) 双端美观不溢出。
4. 如果用户上传了参考图/素材图，defaultProps.imageUrl 必须保留 "__USER_IMAGE__" 占位标识（系统会自动替换为用户的真实图片）；严禁编造外部 http/unsplash URL。
5. 根据用户意图精准挑选最合适的 layout（图文介绍选 media-split；大气头图选 editorial-banner；多卖点展示选 card-showcase 或 feature-strip；强数据卖点选 stat-spotlight）和 surfaceVariant（surface / elevated / primary / inverted）。`,
    prompt: `用户组件需求描述：${req.prompt}
${req.label ? `用户期望中文名称：${req.label}` : ''}
${req.category ? `用户指定分类：${req.category}` : ''}
${req.preferredLayout ? `用户指定版式：${req.preferredLayout}` : ''}
是否已上传参考/配图：${req.referenceImageUrl ? `是（文件名：${req.referenceImageName || '用户上传图'}，imageUrl 请填 "__USER_IMAGE__"）` : '否（imageUrl 请从 art://coffee-roast / art://botanical-tea / art://tech-wave / art://gift-box 中选最匹配项）'}
${draftContext}`,
  });

  const obj = aiRes.object;
  const name = req.currentDraft?.name
    ? sanitizeComponentName(req.currentDraft.name)
    : sanitizeComponentName(obj.englishName);
  const label = req.label?.trim() || obj.label;
  const layout = req.preferredLayout ?? obj.layout;

  // Always preserve user's uploaded image or valid art token; block hallucinated http URLs
  let resolvedImage = obj.defaultProps.imageUrl;
  if (req.referenceImageUrl.trim()) {
    resolvedImage = req.referenceImageUrl.trim();
  } else if (resolvedImage === '__USER_IMAGE__' || resolvedImage.startsWith('http')) {
    resolvedImage = 'art://promo-burst';
  }

  const defaultProps = CustomBrickPropsSchema.parse({
    ...obj.defaultProps,
    imageUrl: resolvedImage,
  });

  const compliance = evaluateCustomBrickCompliance({
    name,
    label,
    layout,
    defaultProps,
  });

  const spec: CustomBrickSpec = {
    id: req.currentDraft?.id ?? `custom-${Date.now()}`,
    kind: 'declarative',
    name,
    label,
    category: req.category ?? obj.category,
    description: obj.description,
    tags: obj.tags,
    layout,
    supportedViewports: ['h5', 'pc'],
    isConversionBlock: obj.isConversionBlock,
    referenceImageUrl: req.referenceImageUrl,
    designPrompt: req.prompt,
    defaultProps,
    compliance,
    createdAt: now,
    updatedAt: now,
  };

  return {
    spec,
    sourcePreview: generateCompliantBrickSourcePreview(spec),
  };
}
