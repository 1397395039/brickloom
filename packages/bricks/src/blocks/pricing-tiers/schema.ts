import { z } from 'zod';
import { baseBrickPropsSchema, type BrickCatalogEntry } from '@brick/spec';

export const pricingTierItemSchema = z.object({
  name: z.string().min(1).describe('套餐或礼盒档位名称'),
  price: z.string().min(1).describe('活动价，如 ¥129'),
  originalPrice: z.string().default('').describe('原价，如 ¥219'),
  description: z.string().default('').describe('适用人群一句话说明'),
  featuresText: z.string().describe('包含权益，用中文顿号或竖线分隔，如：20片挂耳|定制手冲壶|包邮'),
  ctaText: z.string().default('选择此方案').describe('按钮文案'),
  ctaUrl: z.string().default('#lead-form').describe('跳转链接'),
  highlighted: z.boolean().default(false).describe('是否为最推荐主推档位'),
});

export const pricingTiersSchema = baseBrickPropsSchema.extend({
  title: z.string().default('超值活动套餐对比').describe('区块标题'),
  subtitle: z.string().default('按需挑选，主推组合立省 45%').describe('副标题'),
  tiers: z.array(pricingTierItemSchema).min(2).max(3).describe('2-3 个套餐对比档位'),
});

export type PricingTiersProps = z.infer<typeof pricingTiersSchema>;

export const pricingTiersCatalogEntry: BrickCatalogEntry<typeof pricingTiersSchema> = {
  meta: {
    name: 'PricingTiers',
    label: '套餐权益对比卡',
    category: 'commerce',
    description: '多档位礼盒、课程、会员卡或SaaS方案价格对比，支持高亮最受欢迎推荐方案',
    tags: ['套餐', '价格', '会员', '对比', '礼盒', 'pricing'],
    supportedViewports: ['h5', 'pc'],
    isConversionBlock: true,
  },
  propsSchema: pricingTiersSchema,
  defaultProps: {
    visibility: 'all',
    title: '挑选适合你的尝鲜组合',
    subtitle: '限时买赠进行中，囤货装单杯低至 2.9 元',
    tiers: [
      {
        name: '轻享尝鲜装',
        price: '¥59',
        originalPrice: '¥89',
        description: '适合首次体验风味的新客',
        featuresText: '花魁精选挂耳 10 片|耶加雪菲尝鲜包 2 袋|满 99 包邮券',
        ctaText: '立即尝鲜',
        ctaUrl: '#lead-form',
        highlighted: false,
      },
      {
        name: '双十一买一送一囤货装',
        price: '¥118',
        originalPrice: '¥236',
        description: '90% 老客选择，性价比最高',
        featuresText: '精品挂耳共 40 片（买20送20）|赠送不锈钢手冲温度杯|48小时现烘顺丰包邮|不满意7天包退',
        ctaText: '立即抢主推装',
        ctaUrl: '#lead-form',
        highlighted: true,
      },
      {
        name: '企业/伴手礼尊享箱',
        price: '¥299',
        originalPrice: '¥460',
        description: '适合办公室共享与节日送礼',
        featuresText: '精品挂耳 100 片礼盒|支持定制企业腰封卡片|专属客服对公开票|顺丰次日达',
        ctaText: '预约企业团购',
        ctaUrl: '#lead-form',
        highlighted: false,
      },
    ],
  },
};
