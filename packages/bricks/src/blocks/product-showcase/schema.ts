import { z } from 'zod';
import { baseBrickPropsSchema, type BrickCatalogEntry } from '@brick/spec';

export const productItemSchema = z.object({
  name: z.string().min(1).describe('商品名称'),
  subtitle: z.string().default('').describe('一句话规格或风味卖点'),
  price: z.string().min(1).describe('活动现价，如 ¥69'),
  originalPrice: z.string().default('').describe('划线原价，如 ¥129'),
  tag: z.string().default('').describe('左上角短促销角标，如 买1送1 / 店长推荐'),
  imageUrl: z.string().default('art://studio-product').describe('商品图，优先用户上传商品图或 art:// 令牌'),
  buyButtonText: z.string().default('').describe('可选：单商品专属按钮文案，留空使用全局按钮文案'),
  buyUrl: z.string().default('#lead-form').describe('点击购买跳转链接或页内锚点'),
});

export const productShowcaseSchema = baseBrickPropsSchema.extend({
  title: z.string().default('本场主推爆款').describe('橱窗主标题'),
  subtitle: z.string().default('活动专享价，拍下即享极速发货').describe('副标题'),
  buyButtonText: z.string().default('立即选购').describe('商品卡片默认购买按钮文案'),
  columns: z.enum(['2', '3', '4']).default('3').describe('PC端每行展示商品列数'),
  products: z.array(productItemSchema).min(1).max(8).describe('商品列表（推荐 3 或 4 个）'),
});

export type ProductShowcaseProps = z.infer<typeof productShowcaseSchema>;

export const productShowcaseCatalogEntry: BrickCatalogEntry<typeof productShowcaseSchema> = {
  meta: {
    name: 'ProductShowcase',
    label: '爆款商品橱窗',
    category: 'commerce',
    description: '高转化电商商品卡片网格，支持促销角标、划线原价、现价与直达下单按钮，自动适配H5双列与PC多列',
    tags: ['商品', '货架', '瀑布流', '电商', '卖货', 'product'],
    supportedViewports: ['h5', 'pc'],
    isConversionBlock: true,
  },
  propsSchema: productShowcaseSchema,
  defaultProps: {
    visibility: 'all',
    title: '当季人气爆款清单',
    subtitle: '均享活动买赠权益，现烘直发锁鲜到家',
    columns: '3',
    products: [
      {
        name: '花魁 SOE 精品挂耳礼盒（20片）',
        subtitle: '草莓果香，奶油尾韵，中浅烘焙',
        price: '¥89',
        originalPrice: '¥168',
        tag: '买1送1',
        imageUrl: 'art://gift-box',
        buyUrl: '#lead-form',
      },
      {
        name: '耶加雪菲日晒手冲豆 250g',
        subtitle: '柑橘白花，清甜回甘，48小时现烘',
        price: '¥78',
        originalPrice: '¥118',
        tag: '热销第一',
        imageUrl: 'art://bakery-warm',
        buyUrl: '#lead-form',
      },
      {
        name: '冰美式冷萃浓缩液（18颗装）',
        subtitle: '3秒冷水即溶，零糖零脂，日常常备',
        price: '¥69',
        originalPrice: '¥109',
        tag: '新品尝鲜',
        imageUrl: 'art://studio-product',
        buyUrl: '#lead-form',
      },
    ],
  },
  fieldHints: {
    columns: {
      label: '桌面端每行列数',
      options: [
        { label: '2 列大图', value: '2' },
        { label: '3 列标准', value: '3' },
        { label: '4 列密集', value: '4' },
      ],
    },
  },
};
