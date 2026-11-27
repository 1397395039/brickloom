import { z } from 'zod';
import { baseBrickPropsSchema, type BrickCatalogEntry } from '@brick/spec';

export const bentoItemSchema = z.object({
  metric: z.string().default('').describe('突出展示的关键数据或短词，如 48h / 98.6% / 0添加'),
  title: z.string().min(1).describe('核心卖点标题'),
  description: z.string().min(1).describe('卖点具体说明，说清对消费者的价值'),
});

export const featureBentoSchema = baseBrickPropsSchema.extend({
  title: z.string().default('为什么复购率超过 82%').describe('板块主标题'),
  subtitle: z.string().default('从源头直采到风味品控，每一处细节经得起检验').describe('板块副标题'),
  items: z.array(bentoItemSchema).min(3).max(4).describe('3 或 4 个非对称卖点，第 1 项作为主视觉焦点大块'),
});

export type FeatureBentoProps = z.infer<typeof featureBentoSchema>;

export const featureBentoCatalogEntry: BrickCatalogEntry<typeof featureBentoSchema> = {
  meta: {
    name: 'FeatureBento',
    label: '卖点 Bento 展示区',
    category: 'info',
    description: '非对称现代 Bento 网格布局，用强对比数据与大标题讲清品牌差异化卖点，彻底告别枯燥等宽三列模板',
    tags: ['卖点', '优势', 'Bento', '品牌故事', '品质背书', 'features'],
    supportedViewports: ['h5', 'pc'],
    isConversionBlock: false,
  },
  propsSchema: featureBentoSchema,
  defaultProps: {
    visibility: 'all',
    title: '好风味经得起挑剔的舌尖',
    subtitle: '坚持小批量现烘与直采庄园豆，省去中间溢价',
    items: [
      {
        metric: '48h',
        title: '下单后 48 小时内现烘直发',
        description: '拒绝库存陈豆，每一批次都在自家烘焙工坊小锅慢烘，扫码即可查看出炉日期与烘焙师签名。',
      },
      {
        metric: '86+分',
        title: 'SCA 精品级庄园生豆',
        description: '直采埃塞俄比亚与哥伦比亚高海拔微批次，保留干净花果酸甜。',
      },
      {
        metric: '99.2%',
        title: '充氮锁鲜单向排气阀',
        description: '残氧量低于 0.8%，拆袋瞬间依然香气扑鼻。',
      },
      {
        metric: '0 添 加',
        title: '纯净配料只有咖啡豆',
        description: '无香精、无植脂末、无蔗糖，减脂期也能放心畅饮。',
      },
    ],
  },
};
