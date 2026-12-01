import { Hono } from 'hono';
import { z } from 'zod';
import {
  ApiResponseProtocolSchema,
  CustomApiAdapterSchema,
  parseApiResponse,
  type ApiParseResult,
  type ApiResponseProtocol,
  type CustomApiAdapter,
  type GoogleApiResponse,
} from '@brick/spec';
import { readResponseTextBounded, safeFetch, SsrfBlockedError } from '../security/safe-fetch.js';

export const googleApiRoutes = new Hono();

export function buildCampaignScenario(scenario: string): GoogleApiResponse {
  const nowIso = new Date().toISOString();
  const futureEnd = new Date(Date.now() + 6 * 3600 * 1000).toISOString();

  if (scenario === 'vip-launch') {
    return {
      apiVersion: '1.0',
      context: 'brick_page_bootstrap',
      id: `req_vip_${Date.now()}`,
      data: {
        kind: 'brick#pageConfig',
        updated: nowIso,
        fields: {
          'campaign.tier': 'vip',
          'campaign.badge': 'VIP 黑金专场',
          'hero.headline': '黑金会员专享 · 限时 7 折优先锁单',
          'hero.subheadline': '接口实时同步 VIP 专属权益价与库存，已自动激活满减券与定制色板。',
          'hero.ctaText': '立即锁定 VIP 专享价 ¥168',
          'countdown.title': '黑金会员专属通道倒计时',
          'countdown.endTimeIso': futureEnd,
          'inventory.remaining': 120,
          'pricing.stickyPrice': 'VIP 专享 ¥168',
          'pricing.originalPrice': '原价 ¥268',
          'cta.buyUrl': 'https://shop.example.com/vip-checkout?tier=blackgold',
          'theme.buttonBgColor': '#111827',
          'theme.buttonTextColor': '#FACC15',
          'theme.numberColor': '#D97706',
        },
        items: [
          {
            id: 'vip-sku-01',
            name: '黑金尊享手冲礼盒（编号版）',
            price: '¥168',
            originalPrice: '¥268',
            stock: 36,
          },
          {
            id: 'vip-sku-02',
            name: '年度庄园豆季度订阅卡',
            price: '¥499',
            originalPrice: '¥699',
            stock: 84,
          },
        ],
        interactions: [
          {
            id: 'rule-vip-theme-palette',
            enabled: true,
            description: 'VIP 专场自动将按钮设为曜石黑配鎏金文字、数字设为琥珀金',
            trigger: 'onDataLoad',
            condition: { field: 'campaign.tier', operator: 'eq', value: 'vip' },
            actions: [
              { type: 'setColor', target: '*', prop: 'buttonBgColor', value: '{{theme.buttonBgColor}}' },
              { type: 'setColor', target: '*', prop: 'buttonTextColor', value: '{{theme.buttonTextColor}}' },
              { type: 'setColor', target: '*', prop: 'numberColor', value: '{{theme.numberColor}}' },
              { type: 'setProp', target: 'HeroPromo', prop: 'headline', value: '{{hero.headline}}' },
              { type: 'setProp', target: 'HeroPromo', prop: 'subheadline', value: '{{hero.subheadline}}' },
              { type: 'setAction', target: 'HeroPromo', ctaText: '{{hero.ctaText}}', ctaUrl: '{{cta.buyUrl}}' },
              { type: 'setProp', target: 'StickyBottomCta', prop: 'priceText', value: '{{pricing.stickyPrice}}' },
              { type: 'setProp', target: 'StickyBottomCta', prop: 'originalPriceText', value: '{{pricing.originalPrice}}' },
            ],
          },
          {
            id: 'rule-vip-click-toast',
            enabled: true,
            description: '点击首屏或吸底按钮时弹出 VIP 权益确认提示并跳转结算页',
            trigger: 'onClick',
            targetBlock: 'HeroPromo',
            actions: [
              { type: 'toast', message: '已核验黑金 VIP 资格，专属 7 折价已生效', level: 'success' },
            ],
          },
        ],
      },
    };
  }

  if (scenario === 'sold-out') {
    return {
      apiVersion: '1.0',
      context: 'brick_page_bootstrap',
      id: `req_soldout_${Date.now()}`,
      data: {
        kind: 'brick#pageConfig',
        updated: nowIso,
        fields: {
          'campaign.tier': 'waitlist',
          'inventory.remaining': 0,
          'hero.headline': '首批 500 套已抢空 · 开放二批候补预约',
          'hero.ctaText': '登记二批到货优先通知',
          'pricing.stickyPrice': '二批预约中 ¥199',
          'theme.buttonBgColor': '#475569',
          'theme.numberColor': '#64748B',
        },
        items: [],
        interactions: [
          {
            id: 'rule-sold-out-hide-coupons',
            enabled: true,
            description: '库存为 0 时自动隐藏领券栏，切换首屏与吸底按钮为候补预约态',
            trigger: 'onDataLoad',
            condition: { field: 'inventory.remaining', operator: 'lte', value: 0 },
            actions: [
              { type: 'toggleBlock', target: 'CouponStrip', visible: false },
              { type: 'setColor', target: '*', prop: 'buttonBgColor', value: '{{theme.buttonBgColor}}' },
              { type: 'setColor', target: '*', prop: 'numberColor', value: '{{theme.numberColor}}' },
              { type: 'setProp', target: 'HeroPromo', prop: 'headline', value: '{{hero.headline}}' },
              { type: 'setAction', target: 'HeroPromo', ctaText: '{{hero.ctaText}}', ctaUrl: '#lead-form' },
              { type: 'setProp', target: 'StickyBottomCta', prop: 'priceText', value: '{{pricing.stickyPrice}}' },
              { type: 'setAction', target: 'StickyBottomCta', ctaText: '预约二批', ctaUrl: '#lead-form' },
            ],
          },
          {
            id: 'rule-sold-out-scroll',
            enabled: true,
            description: '点击按钮自动平滑滚动至底部预约表单',
            trigger: 'onClick',
            targetBlock: 'HeroPromo',
            actions: [
              { type: 'toast', message: '首批已售罄，已为你跳转至二批优先通知登记处', level: 'warning' },
              { type: 'scrollTo', selector: '#lead-form' },
            ],
          },
        ],
      },
    };
  }

  // Default: flash-sale (low stock urgency)
  return {
    apiVersion: '1.0',
    context: 'brick_page_bootstrap',
    id: `req_flash_${Date.now()}`,
    data: {
      kind: 'brick#pageConfig',
      updated: nowIso,
      fields: {
        'campaign.tier': 'flash',
        'campaign.name': '48h 限时抢购专场',
        'inventory.remaining': 23,
        'hero.headline': '限时直降 ¥80 · 仅剩最后 23 套现货',
        'hero.subheadline': '由实时业务接口下发库存、倒计时与动态促销规则，刷新即同步最新价。',
        'hero.ctaText': '立即锁单 ¥149（剩 23 套）',
        'countdown.title': '本场闪购距离涨价仅剩',
        'countdown.endTimeIso': futureEnd,
        'pricing.stickyPrice': '闪购价 ¥149',
        'pricing.originalPrice': '日常价 ¥229',
        'coupon.flashCode': 'FLASH80',
        'cta.buyUrl': 'https://shop.example.com/flash-sale?code=FLASH80',
        'theme.buttonBgColor': '#E11D48',
        'theme.buttonTextColor': '#FFFFFF',
        'theme.numberColor': '#F97316',
      },
      items: [
        {
          id: 'flash-01',
          name: '埃塞瑰夏挂耳闪购装',
          price: '¥149',
          originalPrice: '¥229',
          stock: 23,
        },
        {
          id: 'flash-02',
          name: '耶加雪菲冷萃浓缩液',
          price: '¥89',
          originalPrice: '¥139',
          stock: 41,
        },
      ],
      interactions: [
        {
          id: 'rule-low-stock-urgency',
          enabled: true,
          description: '当接口返回库存低于 50 套时，自动将全页按钮高亮为大促红、数字设为亮橙色并同步倒计时文案',
          trigger: 'onDataLoad',
          condition: { field: 'inventory.remaining', operator: 'lt', value: 50 },
          actions: [
            { type: 'setColor', target: '*', prop: 'buttonBgColor', value: '{{theme.buttonBgColor}}' },
            { type: 'setColor', target: '*', prop: 'buttonTextColor', value: '{{theme.buttonTextColor}}' },
            { type: 'setColor', target: '*', prop: 'numberColor', value: '{{theme.numberColor}}' },
            { type: 'setProp', target: 'CountdownBar', prop: 'title', value: '{{countdown.title}}' },
            { type: 'setProp', target: 'CountdownBar', prop: 'endTimeIso', value: '{{countdown.endTimeIso}}' },
            { type: 'setProp', target: 'HeroPromo', prop: 'headline', value: '{{hero.headline}}' },
            { type: 'setProp', target: 'HeroPromo', prop: 'subheadline', value: '{{hero.subheadline}}' },
            { type: 'setAction', target: 'HeroPromo', ctaText: '{{hero.ctaText}}', ctaUrl: '{{cta.buyUrl}}' },
            { type: 'setProp', target: 'StickyBottomCta', prop: 'priceText', value: '{{pricing.stickyPrice}}' },
            { type: 'setProp', target: 'StickyBottomCta', prop: 'originalPriceText', value: '{{pricing.originalPrice}}' },
          ],
        },
        {
          id: 'rule-flash-cta-click',
          enabled: true,
          description: '点击首屏主按钮自动复制闪购优惠码并弹出锁单提示',
          trigger: 'onClick',
          targetBlock: 'HeroPromo',
          actions: [
            {
              type: 'copyText',
              text: '{{coupon.flashCode}}',
              successMessage: '已锁定限量库存（剩余 {{inventory.remaining}} 套），闪购码 {{coupon.flashCode}} 已复制',
            },
          ],
        },
        {
          id: 'rule-lead-submit-toast',
          enabled: true,
          description: '留资表单提交后触发接口配置的专属确认提示',
          trigger: 'onSubmit',
          targetBlock: 'LeadForm',
          actions: [
            {
              type: 'toast',
              message: '已为你预留闪购名额，顾问将在 10 分钟内发送专属核销码 {{coupon.flashCode}}',
              level: 'success',
            },
          ],
        },
      ],
    },
  };
}

export function buildComponentGoogleScenario(brickName: string): GoogleApiResponse {
  const nowIso = new Date().toISOString();
  const endIso = new Date(Date.now() + 8 * 3600 * 1000).toISOString();

  switch (brickName) {
    case 'ProductShowcase':
      return {
        apiVersion: '1.0',
        context: 'brick_component_bootstrap',
        id: `req_brick_products_${Date.now()}`,
        data: {
          kind: 'brick#ProductShowcase',
          updated: nowIso,
          fields: {
            title: '实时库存 · 爆款直降橱窗（API 驱动）',
            subtitle: '商品价格、标签与库存状态均来自组件独立接口',
            buttonBgColor: '#059669',
            buttonTextColor: '#FFFFFF',
            numberColor: '#EA580C',
          },
          items: [
            {
              name: '瑰夏冷萃原液（API 实时补货）',
              subtitle: '0 糖冷萃 12h 慢提，最后 19 盒',
              price: '¥119',
              originalPrice: '¥189',
              tag: '剩 19 盒',
              imageUrl: 'art://studio-product',
              buyUrl: 'https://shop.example.com/sku/coldbrew-live',
            },
            {
              name: '耶加雪菲现烘挂耳 18 袋礼盒',
              subtitle: '48 小时内烘焙锁鲜，满减立省',
              price: '¥148',
              originalPrice: '¥228',
              tag: '限时 6.5 折',
              imageUrl: 'art://gift-box',
              buyUrl: 'https://shop.example.com/sku/drip-live',
            },
            {
              name: '哥伦比亚厌氧花香拼配豆',
              subtitle: '柑橘白花尾韵，门店同款冠军豆',
              price: '¥96',
              originalPrice: '¥142',
              tag: '热销 TOP1',
              imageUrl: 'art://bakery-warm',
              buyUrl: 'https://shop.example.com/sku/beans-live',
            },
          ],
          interactions: [
            {
              id: 'rule-product-click',
              enabled: true,
              description: '点击商品选购按钮弹出实时锁库提示',
              trigger: 'onClick',
              targetBlock: 'ProductShowcase',
              actions: [{ type: 'toast', message: '已校验最新实时库存，正在为你锁定活动价', level: 'success' }],
            },
          ],
        },
      };

    case 'CouponStrip':
      return {
        apiVersion: '1.0',
        context: 'brick_component_bootstrap',
        id: `req_brick_coupons_${Date.now()}`,
        data: {
          kind: 'brick#CouponStrip',
          updated: nowIso,
          fields: {
            title: '实时发券中心（组件独立 API 下发）',
            subtitle: '券面金额与核销码由接口实时动态派发',
            buttonBgColor: '#7C3AED',
            buttonTextColor: '#FFFFFF',
            numberColor: '#DC2626',
          },
          items: [
            { title: 'API 专属立减券', discount: '¥50', condition: '满 ¥199 可用', code: 'API50LIVE' },
            { title: '老客复购加赠券', discount: '8.5折', condition: '全场通用无门槛', code: 'VIP85NOW' },
            { title: '限定礼盒专享券', discount: '¥88', condition: '满 ¥299 可用', code: 'GIFT88GO' },
          ],
          interactions: [
            {
              id: 'rule-coupon-click',
              enabled: true,
              description: '领券后弹出到账提醒',
              trigger: 'onClick',
              targetBlock: 'CouponStrip',
              actions: [{ type: 'toast', message: '优惠券已通过组件 API 实时发放至账户', level: 'success' }],
            },
          ],
        },
      };

    case 'CountdownBar':
      return {
        apiVersion: '1.0',
        context: 'brick_component_bootstrap',
        id: `req_brick_countdown_${Date.now()}`,
        data: {
          kind: 'brick#CountdownBar',
          updated: nowIso,
          fields: {
            title: '组件 API 同步：本轮闪购倒计时实时校准中',
            endTimeIso: endIso,
            ctaText: '立即锁价',
            ctaUrl: '#products',
            buttonBgColor: '#DC2626',
            buttonTextColor: '#FFFFFF',
            numberColor: '#FACC15',
          },
          items: [],
          interactions: [],
        },
      };

    case 'PricingTiers':
      return {
        apiVersion: '1.0',
        context: 'brick_component_bootstrap',
        id: `req_brick_pricing_${Date.now()}`,
        data: {
          kind: 'brick#PricingTiers',
          updated: nowIso,
          fields: {
            title: '实时会员套餐（组件 API 动态定价）',
            subtitle: '价格与权益随渠道接口自动切换',
            buttonBgColor: '#0052FF',
            buttonTextColor: '#FFFFFF',
            numberColor: '#EA580C',
          },
          items: [
            {
              name: '轻享月卡',
              description: '每周现烘直邮 1 盒',
              price: '¥79',
              originalPrice: '¥119',
              featuresText: '顺丰冷链包邮|随时暂停顺延|专属风味档案',
              ctaText: '开通月卡',
              ctaUrl: '#lead-form',
              highlighted: false,
            },
            {
              name: '旗舰季卡',
              description: '高性价比主力订阅方案',
              price: '¥199',
              originalPrice: '¥329',
              featuresText: '加赠手冲滤杯套装|新品优先试喝|专属咖啡师 1v1',
              ctaText: '立即锁季卡',
              ctaUrl: '#lead-form',
              highlighted: true,
            },
          ],
          interactions: [],
        },
      };

    case 'StickyBottomCta':
      return {
        apiVersion: '1.0',
        context: 'brick_component_bootstrap',
        id: `req_brick_sticky_${Date.now()}`,
        data: {
          kind: 'brick#StickyBottomCta',
          updated: nowIso,
          fields: {
            priceText: '实时闪购价 ¥129',
            originalPriceText: '日常价 ¥219',
            ctaText: '立即抢购',
            ctaUrl: '#lead-form',
            buttonBgColor: '#E11D48',
            buttonTextColor: '#FFFFFF',
            numberColor: '#F97316',
          },
          items: [],
          interactions: [],
        },
      };

    default:
      return {
        apiVersion: '1.0',
        context: 'brick_component_bootstrap',
        id: `req_brick_${brickName}_${Date.now()}`,
        data: {
          kind: `brick#${brickName}`,
          updated: nowIso,
          fields: {
            headline: `${brickName} · 组件 API 实时驱动标题`,
            title: `${brickName} · 组件 API 实时标题`,
            subheadline: '本区块内容、数值与配色已直接关联组件级动态 API，支持多协议自适应与独立轮询。',
            subtitle: '数据来自组件独立业务接口',
            badgeText: 'API 实时同步',
            metricValue: '98.6%',
            metricLabel: '实时好评率',
            ctaText: '立即体验',
            ctaUrl: '#lead-form',
            buttonBgColor: '#0052FF',
            buttonTextColor: '#FFFFFF',
            numberColor: '#F59E0B',
          },
          items: [
            { title: 'API 实时权益 01', subtitle: '支持组件级独立接口拉取与字段绑定', meta: '01' },
            { title: 'API 实时权益 02', subtitle: '支持按库存/渠道参数自动控制显隐', meta: '02' },
            { title: 'API 实时权益 03', subtitle: '点击交互直接消费接口返回参数', meta: '03' },
          ],
          interactions: [
            {
              id: `rule-${brickName}-click`,
              enabled: true,
              description: '点击本组件按钮触发组件接口反馈提示',
              trigger: 'onClick',
              targetBlock: brickName,
              actions: [{ type: 'toast', message: `已触发「${brickName}」组件级 API 交互规则`, level: 'success' }],
            },
          ],
        },
      };
  }
}

/**
 * Multi-company / Open-Standard demo API generator so users can 1-click preview
 * domestic enterprise (`code/msg/data`), native REST, JSend, JSON:API, GraphQL, and Custom envelopes.
 */
export function buildMultiProtocolMockScenario(params: {
  format?: string;
  scenario?: string;
  brick?: string;
}): { status: number; body: unknown } {
  const format = (params.format || 'enterprise-code').toLowerCase();
  const isError = params.scenario === 'error';
  const futureEnd = new Date(Date.now() + 5 * 3600 * 1000).toISOString();

  // If `brick` query param is set, adapt component mock data into the requested company envelope!
  if (params.brick) {
    const baseComp = buildComponentGoogleScenario(params.brick).data!;
    if (format === 'enterprise-code') {
      return {
        status: 200,
        body: {
          code: 0,
          msg: 'ok',
          success: true,
          traceId: `tr_${Date.now()}`,
          data: {
            ...baseComp.fields,
            list: baseComp.items,
            interactions: baseComp.interactions,
          },
        },
      };
    }
    if (format === 'rest-plain') {
      return {
        status: 200,
        body: {
          ...baseComp.fields,
          items: baseComp.items,
        },
      };
    }
  }

  const sampleProducts = [
    {
      id: 'ent-sku-01',
      name: '云南保山日晒瑰夏礼盒',
      subtitle: '企业 BFF 实时同步库存与渠道到手价',
      price: '¥138',
      originalPrice: '¥218',
      tag: '企业直供',
      imageUrl: 'art://gift-box',
      buyUrl: 'https://shop.example.com/sku/baoshan-01',
    },
    {
      id: 'ent-sku-02',
      name: '意式黄金拼配现烘豆 500g',
      subtitle: '油脂丰厚焦糖尾韵，满 2 件立减',
      price: '¥88',
      originalPrice: '¥139',
      tag: '爆款返场',
      imageUrl: 'art://coffee-roast',
      buyUrl: 'https://shop.example.com/sku/espresso-02',
    },
  ];

  switch (format) {
    case 'jsend':
      if (isError) {
        return {
          status: 400,
          body: {
            status: 'fail',
            data: { campaignId: '当前场次已结束或尚未开抢' },
          },
        };
      }
      return {
        status: 200,
        body: {
          status: 'success',
          data: {
            headline: 'JSend 协议实时专场 · 满 ¥199 减 ¥60',
            subheadline: '遵循 JSend { status: "success", data } 规范，支持字段与商品列表自动识别。',
            ctaText: '立即领取 ¥60 补贴券',
            endTimeIso: futureEnd,
            inventory: { remaining: 34 },
            couponCode: 'JSEND60',
            items: sampleProducts,
          },
        },
      };

    case 'json-api':
      if (isError) {
        return {
          status: 422,
          body: {
            jsonapi: { version: '1.1' },
            errors: [
              {
                status: '422',
                code: 'QUOTA_EXHAUSTED',
                title: 'Promotion Quota Exhausted',
                detail: '本时段限量补贴名额已领完，请等待下一整点放券',
              },
            ],
          },
        };
      }
      return {
        status: 200,
        body: {
          jsonapi: { version: '1.1' },
          meta: {
            headline: 'JSON:API 国际标准规范 · 全球庄园直采季',
            subheadline: '自动展平 data[].attributes 资源属性并合并 meta 元信息，零胶水代码直连组件。',
            ctaText: '选购庄园直采豆',
            priceText: '会员直采价 ¥138',
            remaining: 29,
          },
          data: sampleProducts.map((p) => ({
            type: 'products',
            id: p.id,
            attributes: {
              name: p.name,
              subtitle: p.subtitle,
              price: p.price,
              originalPrice: p.originalPrice,
              tag: p.tag,
              imageUrl: p.imageUrl,
              buyUrl: p.buyUrl,
            },
          })),
        },
      };

    case 'graphql':
      if (isError) {
        return {
          status: 200,
          body: {
            data: null,
            errors: [
              {
                message: 'Campaign node is gated for VIP members only',
                path: ['campaign'],
                extensions: { code: 'FORBIDDEN' },
              },
            ],
          },
        };
      }
      return {
        status: 200,
        body: {
          data: {
            campaign: {
              headline: 'GraphQL 实时聚合查询 · 精品烘焙订阅季',
              subheadline: '自动解包 data.campaign 查询节点与 Relay edges/node 连接结构。',
              ctaText: '开启季度订阅 ¥138',
              endTimeIso: futureEnd,
              inventory: { remaining: 19 },
              products: {
                edges: sampleProducts.map((node) => ({ node })),
              },
            },
          },
        },
      };

    case 'rest-plain':
      if (isError) {
        return {
          status: 409,
          body: {
            type: 'https://api.example.com/problems/out-of-stock',
            title: 'Flash Sale Sold Out',
            status: 409,
            detail: 'RFC 9457 Problem Details：当前批次秒杀商品已抢光',
          },
        };
      }
      return {
        status: 200,
        body: {
          headline: '原生 REST 直出 JSON · 周末快闪买一送一',
          subheadline: '无需外层 data 包装，直接消费 RESTful 资源对象或顶层 JSON 数组。',
          ctaText: '立即抢买一送一',
          priceText: '快闪价 ¥138',
          endTimeIso: futureEnd,
          inventory: { remaining: 16 },
          products: sampleProducts,
        },
      };

    case 'custom':
      if (isError) {
        return {
          status: 200,
          body: {
            Header: { RetCode: 'E4009', RetMsg: '网关签名已过期或活动未生效' },
            Body: null,
          },
        };
      }
      return {
        status: 200,
        body: {
          Header: { RetCode: '0000', RetMsg: '交易成功' },
          Body: {
            CampaignInfo: {
              headline: '私有网关异构报文 · 自定义路径映射成功',
              subheadline: '通过 dataPath / itemsPath / codePath 自由适配任意内部网关协议。',
              ctaText: '立即核销专属权益',
              remaining: 42,
            },
            SkuRecords: sampleProducts,
          },
        },
      };

    case 'enterprise-code':
    default:
      if (isError) {
        return {
          status: 200,
          body: {
            code: 40029,
            msg: '活动场次库存不足，请切换其他规格（企业规范业务码拦截示例）',
            success: false,
            data: null,
          },
        };
      }
      return {
        status: 200,
        body: {
          code: 0,
          msg: 'ok',
          success: true,
          traceId: `trace_${Date.now()}`,
          data: {
            hero: {
              headline: '企业微服务规范直连 · 会员内购直降 ¥80',
              subheadline: '原生兼容国内大厂与 Spring/Go 微服务 { code: 0, msg: "ok", data: { ..., list: [] } } 返回结构。',
              ctaText: '立即抢内购价 ¥138',
            },
            countdown: {
              title: '内购专场结束倒计时',
              endTimeIso: futureEnd,
            },
            inventory: {
              remaining: 26,
            },
            pricing: {
              stickyPrice: '内购价 ¥138',
              originalPrice: '零售价 ¥218',
            },
            coupon: {
              flashCode: 'CORP80',
            },
            list: sampleProducts,
            total: sampleProducts.length,
            interactions: [
              {
                id: 'ent-low-stock-highlight',
                enabled: true,
                description: '企业接口返回库存小于 50 时自动高亮全页按钮与价格色值',
                trigger: 'onDataLoad',
                condition: { field: 'inventory.remaining', operator: 'lt', value: 50 },
                actions: [
                  { type: 'setProp', target: 'HeroPromo', prop: 'headline', value: '{{hero.headline}}' },
                  { type: 'setProp', target: 'HeroPromo', prop: 'subheadline', value: '{{hero.subheadline}}' },
                  { type: 'setAction', target: 'HeroPromo', ctaText: '{{hero.ctaText}}', ctaUrl: '#products' },
                  { type: 'setProp', target: 'CountdownBar', prop: 'title', value: '{{countdown.title}}' },
                  { type: 'setProp', target: 'CountdownBar', prop: 'endTimeIso', value: '{{countdown.endTimeIso}}' },
                  { type: 'setProp', target: 'StickyBottomCta', prop: 'priceText', value: '{{pricing.stickyPrice}}' },
                  { type: 'setProp', target: 'StickyBottomCta', prop: 'originalPriceText', value: '{{pricing.originalPrice}}' },
                ],
              },
            ],
          },
        },
      };
  }
}

/**
 * Built-in component-scoped Google JSON Style Guide demo API
 * GET /api/mock/google-brick?brick=ProductShowcase|CouponStrip|HeroPromo|CountdownBar|...
 */
googleApiRoutes.get('/mock/google-brick', (c) => {
  const brick = c.req.query('brick') || 'HeroPromo';
  return c.json(buildComponentGoogleScenario(brick));
});

/**
 * Built-in Google JSON Style Guide compliant demo campaign API
 * GET /api/mock/google-campaign?scenario=flash-sale|vip-launch|sold-out
 * GET /api/mock/google-campaign?error=404 (returns Google Cloud AIP-193 error envelope)
 */
googleApiRoutes.get('/mock/google-campaign', (c) => {
  const errorCode = c.req.query('error');
  if (errorCode) {
    const codeNum = Number(errorCode) || 404;
    return c.json(
      {
        apiVersion: '1.0',
        error: {
          code: codeNum,
          message: 'Campaign configuration not found or expired',
          status: codeNum === 403 ? 'PERMISSION_DENIED' : 'NOT_FOUND',
          errors: [
            {
              domain: 'brick.campaign',
              reason: codeNum === 403 ? 'forbidden' : 'notFound',
              message: `Requested scenario returned simulated Google AIP-193 error (${codeNum})`,
            },
          ],
        },
      },
      codeNum >= 400 && codeNum < 600 ? (codeNum as any) : 404,
    );
  }

  const scenario = c.req.query('scenario') || 'flash-sale';
  return c.json(buildCampaignScenario(scenario));
});

/**
 * Built-in multi-company & open-standard demo campaign API
 * GET /api/mock/enterprise-campaign?format=enterprise-code|rest-plain|jsend|json-api|graphql|custom&scenario=default|error&brick=...
 */
googleApiRoutes.get('/mock/enterprise-campaign', (c) => {
  const built = buildMultiProtocolMockScenario({
    format: c.req.query('format'),
    scenario: c.req.query('scenario'),
    brick: c.req.query('brick'),
  });
  return c.json(built.body, built.status as any);
});

// Safe proxy for external merchant APIs across any company specification (avoids browser CORS failures)
const proxyReqSchema = z.object({
  endpoint: z.string().url(),
  method: z.enum(['GET', 'POST']).default('GET'),
  headers: z.record(z.string()).default({}),
  body: z.string().optional(),
  protocol: ApiResponseProtocolSchema.default('auto'),
  customAdapter: CustomApiAdapterSchema.optional(),
});

/**
 * Fetches & validates an API endpoint across any supported company specification directly in-process
 * (for built-in `/api/mock/*`) or via SSRF-hardened server-side HTTP fetch (for external endpoints),
 * used by proxy, preflight audit, and Agent tools.
 */
export async function fetchAndValidateGoogleEndpoint(params: {
  endpoint: string;
  method?: 'GET' | 'POST';
  headers?: Record<string, string>;
  body?: string;
  protocol?: ApiResponseProtocol;
  customAdapter?: Partial<CustomApiAdapter>;
}): Promise<{
  status: number;
  raw: unknown;
  parsed: ApiParseResult;
}> {
  const endpoint = params.endpoint.trim();
  const protocol = params.protocol ?? 'auto';
  const customAdapter = params.customAdapter;

  if (endpoint.startsWith('/api/mock/google-brick')) {
    const queryStr = endpoint.includes('?') ? endpoint.slice(endpoint.indexOf('?') + 1) : '';
    const sp = new URLSearchParams(queryStr);
    const raw = buildComponentGoogleScenario(sp.get('brick') || 'HeroPromo');
    return { status: 200, raw, parsed: parseApiResponse(raw, { protocol, customAdapter, httpStatus: 200 }) };
  }
  if (endpoint.startsWith('/api/mock/google-campaign')) {
    const queryStr = endpoint.includes('?') ? endpoint.slice(endpoint.indexOf('?') + 1) : '';
    const sp = new URLSearchParams(queryStr);
    const errCode = sp.get('error');
    if (errCode) {
      const codeNum = Number(errCode) || 404;
      const errRaw = {
        apiVersion: '1.0',
        error: {
          code: codeNum,
          message: 'Campaign configuration not found or expired',
          status: codeNum === 403 ? 'PERMISSION_DENIED' : 'NOT_FOUND',
          errors: [
            {
              domain: 'brick.campaign',
              reason: codeNum === 403 ? 'forbidden' : 'notFound',
              message: `Requested scenario returned simulated Google AIP-193 error (${codeNum})`,
            },
          ],
        },
      };
      return {
        status: codeNum,
        raw: errRaw,
        parsed: parseApiResponse(errRaw, { protocol, customAdapter, httpStatus: codeNum }),
      };
    }
    const raw = buildCampaignScenario(sp.get('scenario') || 'flash-sale');
    return { status: 200, raw, parsed: parseApiResponse(raw, { protocol, customAdapter, httpStatus: 200 }) };
  }
  if (endpoint.startsWith('/api/mock/enterprise-campaign')) {
    const queryStr = endpoint.includes('?') ? endpoint.slice(endpoint.indexOf('?') + 1) : '';
    const sp = new URLSearchParams(queryStr);
    const built = buildMultiProtocolMockScenario({
      format: sp.get('format') || undefined,
      scenario: sp.get('scenario') || undefined,
      brick: sp.get('brick') || undefined,
    });
    return {
      status: built.status,
      raw: built.body,
      parsed: parseApiResponse(built.body, { protocol, customAdapter, httpStatus: built.status }),
    };
  }

  try {
    const upstream = await safeFetch(endpoint, {
      method: params.method || 'GET',
      headers: {
        Accept: 'application/json',
        ...(params.method === 'POST' ? { 'Content-Type': 'application/json' } : {}),
        ...params.headers,
      },
      body: params.method === 'POST' && params.body ? params.body : undefined,
      timeoutMs: 10_000,
      maxRedirects: 3,
    });
    const text = await readResponseTextBounded(upstream, 2 * 1024 * 1024);
    let json: unknown = null;
    try {
      json = JSON.parse(text);
    } catch {
      json = null;
    }
    if (json === null) {
      const badGw = {
        apiVersion: '1.0',
        error: {
          code: 502,
          message: `目标接口返回非 JSON 内容 (HTTP ${upstream.status})`,
          status: 'BAD_GATEWAY',
          errors: [],
        },
      };
      return { status: 502, raw: badGw, parsed: parseApiResponse(badGw, { protocol: 'google-json' }) };
    }
    return {
      status: upstream.status,
      raw: json,
      parsed: parseApiResponse(json, { protocol, customAdapter, httpStatus: upstream.status }),
    };
  } catch (err: any) {
    if (err instanceof SsrfBlockedError) {
      const blocked = {
        apiVersion: '1.0',
        error: {
          code: 403,
          message: err.message,
          status: 'PERMISSION_DENIED',
          errors: [],
        },
      };
      return { status: 403, raw: blocked, parsed: parseApiResponse(blocked, { protocol: 'google-json' }) };
    }
    const unavailable = {
      apiVersion: '1.0',
      error: {
        code: 502,
        message: err?.message || '请求远程接口失败或超时',
        status: 'UNAVAILABLE',
        errors: [],
      },
    };
    return { status: 502, raw: unavailable, parsed: parseApiResponse(unavailable, { protocol: 'google-json' }) };
  }
}

export const fetchAndValidateApiEndpoint = fetchAndValidateGoogleEndpoint;

async function handleApiProxyRequest(c: any) {
  const raw = await c.req.json().catch(() => null);
  const parsed = proxyReqSchema.safeParse(raw);
  if (!parsed.success) {
    return c.json(
      {
        apiVersion: '1.0',
        error: {
          code: 400,
          message: '无效的接口代理请求参数',
          status: 'INVALID_ARGUMENT',
          errors: parsed.error.issues.map((i) => ({
            domain: 'brick.proxy',
            reason: 'invalidParameter',
            message: i.message,
          })),
        },
      },
      400,
    );
  }

  const result = await fetchAndValidateGoogleEndpoint({
    endpoint: parsed.data.endpoint,
    method: parsed.data.method,
    headers: parsed.data.headers,
    body: parsed.data.body,
    protocol: parsed.data.protocol,
    customAdapter: parsed.data.customAdapter,
  });

  c.header('X-Brick-Api-Protocol', result.parsed.detectedProtocol);
  c.header('X-Brick-Google-Protocol-Valid', String(result.parsed.protocolValid));
  const status = result.status >= 200 && result.status < 600 ? (result.status as any) : 200;
  return c.json(result.raw, status);
}

googleApiRoutes.post('/proxy/google-api', handleApiProxyRequest);
googleApiRoutes.post('/proxy/api-data', handleApiProxyRequest);
