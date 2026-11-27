import { z } from 'zod';
import { baseBrickPropsSchema, type BrickCatalogEntry } from '@brick/spec';

export const stickyBottomCtaSchema = baseBrickPropsSchema.extend({
  priceText: z.string().default('¥89 起').describe('左下角突出展示的促销价'),
  originalPriceText: z.string().default('原价 ¥168').describe('划线原价提示'),
  ctaText: z.string().default('立即抢购').describe('右下角主转化按钮文案'),
  ctaUrl: z.string().default('#lead-form').describe('主按钮跳转链接或锚点'),
  supportButtonText: z.string().default('咨询客服').describe('客服按钮文案'),
  supportTitle: z.string().default('添加专属福利顾问').describe('点击客服按钮后弹窗标题'),
  supportWechatId: z.string().default('StarCoffee_VIP').describe('可一键复制的微信号或手机号'),
  supportNote: z.string().default('添加微信发送「买一送一」，额外领 10 元隐藏无门槛券').describe('弹窗补充引导语'),
});

export type StickyBottomCtaProps = z.infer<typeof stickyBottomCtaSchema>;

export const stickyBottomCtaCatalogEntry: BrickCatalogEntry<typeof stickyBottomCtaSchema> = {
  meta: {
    name: 'StickyBottomCta',
    label: '吸底悬浮转化栏',
    category: 'conversion',
    description: 'C端移动端高转化吸底栏（默认建议仅 H5 或全端末尾展示），包含特惠价、立即抢购和微信客服弹窗',
    tags: ['吸底', '悬浮', '客服', '微信', '转化', 'H5'],
    supportedViewports: ['h5', 'pc'],
    maxPerPage: 1,
    mustBeLast: true,
    isConversionBlock: true,
  },
  propsSchema: stickyBottomCtaSchema,
  defaultProps: {
    visibility: 'all',
    priceText: '¥89 买1送1',
    originalPriceText: '¥168',
    ctaText: '立即抢购',
    ctaUrl: '#lead-form',
    supportButtonText: '客服',
    supportTitle: '添加专属福利顾问微信',
    supportWechatId: 'StarCoffee_VIP',
    supportNote: '复制微信号添加好友，备注「活动」额外领取 10 元无门槛券',
  },
};
