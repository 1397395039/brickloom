import { z } from 'zod';
import { baseBrickPropsSchema, type BrickCatalogEntry } from '@brick/spec';

export const couponItemSchema = z.object({
  discount: z.string().min(1).describe('优惠面额，如 ¥30 或 8.5折'),
  title: z.string().min(1).describe('优惠券名称，如 新客专享立减券'),
  condition: z.string().describe('使用门槛，如 满129元可用'),
  code: z.string().default('PROMO2026').describe('领券后自动复制的券码'),
});

export const couponStripSchema = baseBrickPropsSchema.extend({
  title: z.string().default('先领券，下单更划算').describe('区块标题'),
  subtitle: z.string().default('点击即可领取并复制券码，活动期间每人限领一次').describe('区块副标题'),
  coupons: z.array(couponItemSchema).min(1).max(4).describe('优惠券列表（推荐 2-3 张）'),
});

export type CouponStripProps = z.infer<typeof couponStripSchema>;

export const couponStripCatalogEntry: BrickCatalogEntry<typeof couponStripSchema> = {
  meta: {
    name: 'CouponStrip',
    label: '优惠券领取栏',
    category: 'promotion',
    description: '高辨识度票券形态，支持点击一键领取并复制券码，极适合拉新立减、满减活动',
    tags: ['优惠券', '满减', '领券', '促销', 'coupon'],
    supportedViewports: ['h5', 'pc'],
    maxPerPage: 2,
    isConversionBlock: true,
  },
  propsSchema: couponStripSchema,
  defaultProps: {
    visibility: 'all',
    title: '下单前先领专属神券',
    subtitle: '点击即可领取并复制核销券码，结算页直接抵扣',
    coupons: [
      { discount: '¥20', title: '新客尝鲜立减券', condition: '满 79 元可用', code: 'NEW20' },
      { discount: '¥50', title: '囤货专享满减券', condition: '满 199 元可用', code: 'SAVE50' },
      { discount: '买1送1', title: '限定挂耳同款赠券', condition: '指定星品可用', code: 'BOGO2026' },
    ],
  },
};
