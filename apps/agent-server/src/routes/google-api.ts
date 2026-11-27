import { Hono } from 'hono';
import { z } from 'zod';
import { parseGoogleApiResponse, type GoogleApiResponse } from '@brick/spec';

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
        'hero.subheadline': '由 Google 规范接口实时下发库存、倒计时与动态促销规则，刷新即同步最新价。',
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
            subtitle: '商品价格、标签与库存状态均来自组件独立 Google 协议接口',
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
            subtitle: '券面金额与核销码由 Google 协议接口实时动态派发',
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
            subheadline: '本区块内容、数值与配色已直接关联组件级 Google 规范 API，支持独立刷新与交互。',
            subtitle: '数据来自组件独立 Google JSON Style Guide 接口',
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

// Safe proxy for external merchant Google-protocol APIs (avoids browser CORS failures)
const proxyReqSchema = z.object({
  endpoint: z.string().url(),
  method: z.enum(['GET', 'POST']).default('GET'),
  headers: z.record(z.string()).default({}),
  body: z.string().optional(),
});

function isBlockedPrivateHost(hostname: string): boolean {
  const lower = hostname.toLowerCase();
  if (lower === '169.254.169.254' || lower === 'metadata.google.internal') return true;
  if (lower.startsWith('169.254.')) return true;
  return false;
}

/**
 * Fetches & validates a Google JSON Style Guide endpoint directly in-process (for built-in /api/mock/*)
 * or via safe server-side HTTP fetch (for external https:// endpoints), used by both proxy and Agent tools.
 */
export async function fetchAndValidateGoogleEndpoint(params: {
  endpoint: string;
  method?: 'GET' | 'POST';
  headers?: Record<string, string>;
  body?: string;
}): Promise<{
  status: number;
  raw: unknown;
  parsed: ReturnType<typeof parseGoogleApiResponse>;
}> {
  const endpoint = params.endpoint.trim();
  if (endpoint.startsWith('/api/mock/google-brick')) {
    const queryStr = endpoint.includes('?') ? endpoint.slice(endpoint.indexOf('?') + 1) : '';
    const sp = new URLSearchParams(queryStr);
    const raw = buildComponentGoogleScenario(sp.get('brick') || 'HeroPromo');
    return { status: 200, raw, parsed: parseGoogleApiResponse(raw) };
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
      return { status: codeNum, raw: errRaw, parsed: parseGoogleApiResponse(errRaw) };
    }
    const raw = buildCampaignScenario(sp.get('scenario') || 'flash-sale');
    return { status: 200, raw, parsed: parseGoogleApiResponse(raw) };
  }

  const parsedUrl = new URL(endpoint);
  if (!['http:', 'https:'].includes(parsedUrl.protocol) || isBlockedPrivateHost(parsedUrl.hostname)) {
    const blocked = {
      apiVersion: '1.0',
      error: {
        code: 403,
        message: '不允许访问该协议或受保护元数据地址',
        status: 'PERMISSION_DENIED',
        errors: [],
      },
    };
    return { status: 403, raw: blocked, parsed: parseGoogleApiResponse(blocked) };
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 10000);
  try {
    const upstream = await fetch(parsedUrl.toString(), {
      method: params.method || 'GET',
      headers: {
        Accept: 'application/json',
        ...(params.method === 'POST' ? { 'Content-Type': 'application/json' } : {}),
        ...params.headers,
      },
      body: params.method === 'POST' && params.body ? params.body : undefined,
      signal: controller.signal,
    });
    const json = await upstream.json().catch(() => null);
    if (!json) {
      const badGw = {
        apiVersion: '1.0',
        error: {
          code: 502,
          message: `目标接口返回非 JSON 内容 (HTTP ${upstream.status})`,
          status: 'BAD_GATEWAY',
          errors: [],
        },
      };
      return { status: 502, raw: badGw, parsed: parseGoogleApiResponse(badGw) };
    }
    return { status: upstream.status, raw: json, parsed: parseGoogleApiResponse(json) };
  } finally {
    clearTimeout(timer);
  }
}

googleApiRoutes.post('/proxy/google-api', async (c) => {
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

  let parsedUrl: URL;
  try {
    parsedUrl = new URL(parsed.data.endpoint);
  } catch {
    return c.json(
      {
        apiVersion: '1.0',
        error: {
          code: 400,
          message: '接口 URL 格式非法',
          status: 'INVALID_ARGUMENT',
          errors: [],
        },
      },
      400,
    );
  }

  if (!['http:', 'https:'].includes(parsedUrl.protocol) || isBlockedPrivateHost(parsedUrl.hostname)) {
    return c.json(
      {
        apiVersion: '1.0',
        error: {
          code: 403,
          message: '不允许访问该协议或受保护元数据地址',
          status: 'PERMISSION_DENIED',
          errors: [],
        },
      },
      403,
    );
  }

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 10000);
    const upstream = await fetch(parsedUrl.toString(), {
      method: parsed.data.method,
      headers: {
        Accept: 'application/json',
        ...(parsed.data.method === 'POST' ? { 'Content-Type': 'application/json' } : {}),
        ...parsed.data.headers,
      },
      body: parsed.data.method === 'POST' && parsed.data.body ? parsed.data.body : undefined,
      signal: controller.signal,
    });
    clearTimeout(timer);

    const json = await upstream.json().catch(() => null);
    if (!json) {
      return c.json(
        {
          apiVersion: '1.0',
          error: {
            code: 502,
            message: `目标接口返回了非 JSON 内容 (HTTP ${upstream.status})`,
            status: 'BAD_GATEWAY',
            errors: [],
          },
        },
        502,
      );
    }

    const validation = parseGoogleApiResponse(json);
    c.header('X-Brick-Google-Protocol-Valid', String(validation.protocolValid));
    return c.json(json, upstream.status >= 200 && upstream.status < 600 ? (upstream.status as any) : 200);
  } catch (err: any) {
    return c.json(
      {
        apiVersion: '1.0',
        error: {
          code: 502,
          message: err?.message || '请求远程接口失败或超时',
          status: 'UNAVAILABLE',
          errors: [
            {
              domain: 'brick.proxy',
              reason: 'upstreamError',
              message: err?.message || 'Fetch error',
            },
          ],
        },
      },
      502,
    );
  }
});
