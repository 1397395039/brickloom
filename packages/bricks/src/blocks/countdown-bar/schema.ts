import { z } from 'zod';
import { baseBrickPropsSchema, type BrickCatalogEntry } from '@brick/spec';

export const countdownBarSchema = baseBrickPropsSchema.extend({
  title: z.string().min(2).max(40).describe('倒计时活动提示语'),
  endTimeIso: z.string().default('2026-12-31T23:59:59+08:00').describe('截止时间 ISO 格式'),
  expiredBehavior: z
    .enum(['message', 'hide', 'demo-loop'])
    .default('message')
    .describe('倒计时到期后的展示策略：展示结束提示 / 自动隐藏 / 循环演示'),
  expiredText: z.string().max(48).default('本场活动已结束，敬请期待下一期').describe('倒计时结束后的提示文案'),
  ctaText: z.string().max(14).default('去抢购').describe('右侧快捷按钮文案'),
  ctaUrl: z.string().default('#products').describe('右侧按钮锚点或链接'),
});

export type CountdownBarProps = z.infer<typeof countdownBarSchema>;

export const countdownBarCatalogEntry: BrickCatalogEntry<typeof countdownBarSchema> = {
  meta: {
    name: 'CountdownBar',
    label: '限时倒计时横幅',
    category: 'promotion',
    description: '实时跳秒倒计时紧迫感横幅，支持真实到期结束态/自动隐藏，适合大促秒杀、早鸟价截止与限时赠品活动',
    tags: ['倒计时', '秒杀', '限时', '大促', 'countdown'],
    supportedViewports: ['h5', 'pc'],
    maxPerPage: 2,
    isConversionBlock: false,
  },
  propsSchema: countdownBarSchema,
  defaultProps: {
    visibility: 'all',
    title: '限时买一送一特惠即将恢复原价',
    endTimeIso: '2026-12-31T23:59:59+08:00',
    expiredBehavior: 'message',
    expiredText: '本场活动已结束，敬请期待下一期',
    ctaText: '立即抢购',
    ctaUrl: '#products',
  },
  fieldHints: {
    endTimeIso: { label: '活动截止时间', widget: 'datetime' },
    expiredBehavior: {
      label: '到期处理方式',
      options: [
        { label: '显示活动已结束提示', value: 'message' },
        { label: '到期后自动隐藏横幅', value: 'hide' },
        { label: '循环 18 小时演示倒计时', value: 'demo-loop' },
      ],
    },
    ctaUrl: { label: '按钮跳转链接', widget: 'url' },
  },
};
