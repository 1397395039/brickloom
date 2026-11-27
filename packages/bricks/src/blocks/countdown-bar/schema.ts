import { z } from 'zod';
import { baseBrickPropsSchema, type BrickCatalogEntry } from '@brick/spec';

export const countdownBarSchema = baseBrickPropsSchema.extend({
  title: z.string().min(2).max(40).describe('倒计时活动提示语'),
  endTimeIso: z.string().default('2026-12-31T23:59:59+08:00').describe('截止时间 ISO 格式，若早于当前时间会自动按24小时倒计时演示'),
  ctaText: z.string().max(14).default('去抢购').describe('右侧快捷按钮文案'),
  ctaUrl: z.string().default('#products').describe('右侧按钮锚点或链接'),
});

export type CountdownBarProps = z.infer<typeof countdownBarSchema>;

export const countdownBarCatalogEntry: BrickCatalogEntry<typeof countdownBarSchema> = {
  meta: {
    name: 'CountdownBar',
    label: '限时倒计时横幅',
    category: 'promotion',
    description: '实时跳秒倒计时紧迫感横幅，适合大促秒杀、早鸟价截止、限时赠品活动',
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
    ctaText: '立即抢购',
    ctaUrl: '#products',
  },
};
