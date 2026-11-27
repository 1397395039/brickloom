import { z } from 'zod';
import { baseBrickPropsSchema, type BrickCatalogEntry } from '@brick/spec';

export const heroPromoSchema = baseBrickPropsSchema.extend({
  headline: z.string().min(2).max(48).describe('首屏核心促销主标题，简短有力，建议 10-22 字'),
  subheadline: z.string().max(120).describe('补充核心卖点、利益点或活动规则的一句话描述'),
  ctaText: z.string().min(1).max(16).default('立即抢购').describe('主转化按钮文案'),
  ctaUrl: z.string().default('#products').describe('主按钮跳转链接或页内锚点'),
  secondaryCtaText: z.string().max(16).default('先领优惠券').describe('次按钮文案，可为空隐藏'),
  secondaryCtaUrl: z.string().default('#coupons').describe('次按钮链接'),
  highlightText: z.string().max(40).default('48小时现烘直发 · 满99包邮 · 破损包赔').describe('底部信任背书短句'),
  imageUrl: z.string().default('art://coffee-roast').describe('主视觉图，优先填用户上传图或内置 art:// 令牌'),
  layout: z.enum(['split', 'centered']).default('split').describe('PC端版式：split（左文右图）或 centered（居中海报）'),
});

export type HeroPromoProps = z.infer<typeof heroPromoSchema>;

export const heroPromoCatalogEntry: BrickCatalogEntry<typeof heroPromoSchema> = {
  meta: {
    name: 'HeroPromo',
    label: '大促主视觉首屏',
    category: 'hero',
    description: 'C端营销页首屏核心视觉区，自带品牌Logo展示、高冲击主标题、双转化按钮与产品视觉主图，适配H5与PC',
    tags: ['首屏', '海报', '大促', '新品发布', '品牌展示', 'hero'],
    supportedViewports: ['h5', 'pc'],
    maxPerPage: 1,
    isConversionBlock: true,
  },
  propsSchema: heroPromoSchema,
  defaultProps: {
    visibility: 'all',
    headline: '现烘精品挂耳咖啡，限时买一送一',
    subheadline: '甄选埃塞俄比亚耶加雪菲与哥伦比亚花魁，充氮锁鲜独立包装，三分钟喝到咖啡馆手冲风味。',
    ctaText: '立即选购',
    ctaUrl: '#products',
    secondaryCtaText: '先领立减券',
    secondaryCtaUrl: '#coupons',
    highlightText: '48小时新鲜烘焙直发 / 满99顺丰包邮 / 7天无理由退换',
    imageUrl: 'art://coffee-roast',
    layout: 'split',
  },
  fieldHints: {
    layout: {
      label: '首屏版式',
      options: [
        { label: '左文右图（电商推荐）', value: 'split' },
        { label: '居中海报风', value: 'centered' },
      ],
    },
    imageUrl: { label: '主视觉图片（支持上传图或 art:// 令牌）', widget: 'image' },
    highlightText: { label: '服务保障说明' },
  },
};
