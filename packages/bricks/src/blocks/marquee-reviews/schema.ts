import { z } from 'zod';
import { baseBrickPropsSchema, type BrickCatalogEntry } from '@brick/spec';

export const reviewItemSchema = z.object({
  author: z.string().min(1).describe('买家昵称'),
  role: z.string().default('已购用户').describe('购买款式或身份'),
  content: z.string().min(4).describe('真实感的评价文案'),
  rating: z.number().min(1).max(5).default(5).describe('星级评分 1-5'),
});

export const marqueeReviewsSchema = baseBrickPropsSchema.extend({
  title: z.string().default('真实买家口碑').describe('口碑区标题'),
  subtitle: z.string().default('累计超过 12,000+ 份真实复购好评').describe('统计副标题'),
  reviews: z.array(reviewItemSchema).min(3).max(8).describe('买家评价列表'),
});

export type MarqueeReviewsProps = z.infer<typeof marqueeReviewsSchema>;

export const marqueeReviewsCatalogEntry: BrickCatalogEntry<typeof marqueeReviewsSchema> = {
  meta: {
    name: 'MarqueeReviews',
    label: '买家口碑跑马灯',
    category: 'social-proof',
    description: '丝滑循环滚动的真实买家好评墙，悬浮暂停，大幅提升陌生用户的信任与下单转化率',
    tags: ['评价', '口碑', '好评', '跑马灯', '信任背书', 'reviews'],
    supportedViewports: ['h5', 'pc'],
    isConversionBlock: false,
  },
  propsSchema: marqueeReviewsSchema,
  defaultProps: {
    visibility: 'all',
    title: '听听喝过的朋友怎么说',
    subtitle: '全网累计 12,800+ 份真实好评，复购率高达 82%',
    reviews: [
      {
        author: '林小满',
        role: '已购 · 花魁挂耳礼盒',
        content: '拆开包装整间办公室都是草莓和花香，早上热水一冲，比楼下 32 块一杯的现磨还好喝！',
        rating: 5,
      },
      {
        author: '陈宇轩',
        role: '已购 · 耶加雪菲手冲豆',
        content: '确实是 48 小时内刚烘的，注水闷蒸鼓包特别漂亮，已经是今年第三次囤货了。',
        rating: 5,
      },
      {
        author: '周一一',
        role: '已购 · 冰美式浓缩液',
        content: '加冰牛奶直接秒变拿铁，活动价算下来一杯不到 4 块钱，打工人续命刚需。',
        rating: 5,
      },
      {
        author: '阿泽',
        role: '已购 · 花魁挂耳买一送一',
        content: '买一送一太划算了，礼盒质感也很高级，顺手多买两套送给客户都夸有品位。',
        rating: 5,
      },
    ],
  },
};
