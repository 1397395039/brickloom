import { z } from 'zod';
import { baseBrickPropsSchema, type BrickCatalogEntry } from '@brick/spec';

export const faqItemSchema = z.object({
  question: z.string().min(2).describe('用户常见问题'),
  answer: z.string().min(2).describe('清晰真诚的解答'),
});

export const faqAccordionSchema = baseBrickPropsSchema.extend({
  title: z.string().default('活动规则与常见问题').describe('问答板块标题'),
  subtitle: z.string().default('下单前关心的发货、售后与保质期说明').describe('副标题'),
  faqs: z.array(faqItemSchema).min(2).max(8).describe('常见问题列表'),
});

export type FaqAccordionProps = z.infer<typeof faqAccordionSchema>;

export const faqAccordionCatalogEntry: BrickCatalogEntry<typeof faqAccordionSchema> = {
  meta: {
    name: 'FaqAccordion',
    label: '活动规则与 FAQ',
    category: 'info',
    description: '基于 Shadcn Blocks + Base UI Accordion 打造的清爽折叠问答区，消除消费者下单顾虑',
    tags: ['FAQ', '规则', '售后', '问答', 'shadcn', 'base-ui', 'accordion'],
    supportedViewports: ['h5', 'pc'],
    isConversionBlock: false,
  },
  propsSchema: faqAccordionSchema,
  defaultProps: {
    visibility: 'all',
    title: '下单前你可能关心的问题',
    subtitle: '关于活动规则、发货时效与售后的透明说明',
    faqs: [
      {
        question: '买一送一的赠品需要单独加购吗？',
        answer: '不需要。下单指定主推挂耳礼盒后，仓库打包时会自动随单加赠同规格 1 盒，无需手动领取。',
      },
      {
        question: '下单后多久发货？保质期多长？',
        answer: '每日 16:00 前订单 48 小时内现烘发出，顺丰/中通包邮直达；独立充氮锁鲜包装保质期 12 个月，建议 90 天内品尝风味最佳。',
      },
      {
        question: '喝不惯可以退换吗？',
        answer: '支持 7 天无理由退换；如外盒运输破损，拍照联系客服直接免费补发一盒。',
      },
    ],
  },
};
