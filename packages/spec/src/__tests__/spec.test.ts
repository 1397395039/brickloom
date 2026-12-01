import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import {
  baseBrickPropsSchema,
  BrickApiBindingSchema,
  brickSchemaToPuckFields,
  buildExternalThemeBridgeVars,
  collectMatchedInteractionActions,
  contrastRatio,
  createDefaultPageApiConfig,
  createEmptyPageDocument,
  customBrickToCatalogEntry,
  CustomBrickPropsSchema,
  evaluateCustomBrickCompliance,
  generateCompliantBrickSourcePreview,
  generateSafeThemeFromSeed,
  getValueByPath,
  pageDocumentToPuckData,
  parseApiResponse,
  parseGoogleApiResponse,
  parseSafeInlineCss,
  puckDataToPageDocument,
  reconcileBrickVersions,
  resolveBlockWithRuntimeData,
  resolveBrickColors,
  resolveBrickStyleProperties,
  sanitizeAndValidateBlock,
  themeToCssVariables,
  themeToShadcnVariables,
  validatePageDocument,
  walkPageBlocks,
  type BrickCatalogEntry,
  type CustomBrickSpec,
} from '../index.js';

describe('@brick/spec theme engine (OKLCH + WCAG)', () => {
  it('produces ≥4.5:1 button foreground contrast even for extreme neon yellow or pure black logos', () => {
    const extremeSeeds = ['#FFFF00', '#00FF00', '#FF0000', '#000000', '#FFFFFF', '#0047FF'];
    for (const seedHex of extremeSeeds) {
      const lightTheme = generateSafeThemeFromSeed({ seedHex, preset: 'promo-vitality' });
      expect(contrastRatio(lightTheme.primaryColor, lightTheme.onPrimaryColor)).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatio(lightTheme.surfaceColor, lightTheme.textPrimary)).toBeGreaterThanOrEqual(7);

      const darkTheme = generateSafeThemeFromSeed({ seedHex, preset: 'tech-noir' });
      expect(contrastRatio(darkTheme.primaryColor, darkTheme.onPrimaryColor)).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatio(darkTheme.surfaceColor, darkTheme.textPrimary)).toBeGreaterThanOrEqual(7);
    }
  });

  it('derives Shadcn semantic CSS variables aligned with --brick-* tokens', () => {
    const theme = generateSafeThemeFromSeed({ seedHex: '#0047FF', preset: 'promo-vitality' });
    const shadcnVars = themeToShadcnVariables(theme);
    expect(shadcnVars['--primary']).toBe(theme.primaryColor);
    expect(shadcnVars['--primary-foreground']).toBe(theme.onPrimaryColor);
    expect(shadcnVars['--background']).toBe(theme.surfaceColor);
    expect(shadcnVars['--foreground']).toBe(theme.textPrimary);
    expect(shadcnVars['--card']).toBe(theme.surfaceElevated);
    expect(shadcnVars['--border']).toBe(theme.borderColor);
    expect(shadcnVars['--radius']).toBe(`${theme.radiusPx}px`);

    const allVars = themeToCssVariables(theme);
    expect(allVars['--brick-primary']).toBe(theme.primaryColor);
    expect(allVars['--primary']).toBe(theme.primaryColor);
    expect(allVars['--ring']).toBe(theme.primaryColor);
  });
});

describe('@brick/spec page validation & Puck adapter', () => {
  const heroEntry: BrickCatalogEntry = {
    meta: {
      name: 'HeroPromo',
      label: '大促首屏',
      category: 'hero',
      description: '首屏主视觉',
      tags: ['hero'],
      supportedViewports: ['h5', 'pc'],
      maxPerPage: 1,
      isConversionBlock: true,
    },
    propsSchema: baseBrickPropsSchema.extend({
      headline: z.string().min(1),
      imageUrl: z.string().default('art://promo-burst'),
      showBadge: z.boolean().default(true),
      layout: z.enum(['split', 'centered']).default('split'),
      items: z.array(z.object({ title: z.string(), price: z.string() })).default([]),
    }),
    defaultProps: {
      visibility: 'all',
      headline: '限时特惠',
      imageUrl: 'art://promo-burst',
      showBadge: true,
      layout: 'split',
      items: [],
    },
  };

  const stickyEntry: BrickCatalogEntry = {
    meta: {
      name: 'StickyBottomCta',
      label: '吸底栏',
      category: 'conversion',
      description: '吸底转化',
      tags: ['cta'],
      supportedViewports: ['h5', 'pc'],
      maxPerPage: 1,
      mustBeLast: true,
      isConversionBlock: true,
    },
    propsSchema: baseBrickPropsSchema.extend({
      ctaText: z.string().min(1),
    }),
    defaultProps: {
      visibility: 'h5-only',
      ctaText: '立即抢购',
    },
  };

  const catalog = [heroEntry, stickyEntry];
  const catalogMap = new Map(catalog.map((c) => [c.meta.name, c]));

  it('maps Zod schema fields to Puck fields cleanly', () => {
    const fields = brickSchemaToPuckFields(heroEntry);
    expect(fields.visibility?.type).toBe('select');
    expect(fields.headline?.type).toBe('text');
    expect(fields.showBadge?.type).toBe('radio');
    expect(fields.layout?.type).toBe('select');
    expect(fields.items?.type).toBe('array');
  });

  it('sanitizes hallucinated external image URLs to controlled art tokens or uploaded assets', () => {
    const result = sanitizeAndValidateBlock(
      {
        id: 'hero-1',
        type: 'HeroPromo',
        props: {
          headline: '春日手冲季',
          imageUrl: 'https://images.unsplash.com/fake-dead-link-404.jpg',
        },
      },
      catalogMap,
      [{ id: 'img-1', name: 'coffee.jpg', kind: 'product', sourceType: 'upload', dataUrl: 'data:image/png;base64,AAA', description: '' }],
    );

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.block.props.imageUrl).toBe('data:image/png;base64,AAA');
    }
  });

  it('preserves explicitly provided external image URL assets while rejecting undeclared ones', () => {
    const allowedUrl = 'https://cdn.example.com/merchant-product.jpg';
    const result = sanitizeAndValidateBlock(
      {
        id: 'hero-2',
        type: 'HeroPromo',
        props: {
          headline: '外链商品图测试',
          imageUrl: allowedUrl,
        },
      },
      catalogMap,
      [{ id: 'url-1', name: 'cdn.jpg', kind: 'product', sourceType: 'url', dataUrl: allowedUrl, description: '' }],
    );
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.block.props.imageUrl).toBe(allowedUrl);
    }
  });

  it('validates custom brick specs, maps to Puck fields, and exports compliant source preview', () => {
    const defaultProps = CustomBrickPropsSchema.parse({
      headline: '限定联名手冲礼盒',
      subheadline: '限量 500 套首发',
      badgeText: '限量首发',
      ctaText: '立即预订',
      ctaUrl: 'https://shop.example.com/box',
    });
    const compliance = evaluateCustomBrickCompliance({
      name: 'CustomGiftBoxCard',
      label: '联名礼盒卡',
      layout: 'media-split',
      defaultProps,
    });
    expect(compliance.passed).toBe(true);

    const spec: CustomBrickSpec = {
      id: 'custom-1',
      kind: 'declarative',
      name: 'CustomGiftBoxCard',
      label: '联名礼盒卡',
      category: 'commerce',
      description: '展示联名限定礼盒与权益',
      tags: ['礼盒'],
      layout: 'media-split',
      supportedViewports: ['h5', 'pc'],
      isConversionBlock: true,
      referenceImageUrl: '',
      designPrompt: '礼盒展示卡',
      defaultProps,
      compliance,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    const entry = customBrickToCatalogEntry(spec);
    const fields = brickSchemaToPuckFields(entry);
    expect(fields.headline?.type).toBe('text');
    expect(fields.surfaceVariant?.type).toBe('select');

    const src = generateCompliantBrickSourcePreview(spec);
    expect(src.schemaSource).toContain('baseBrickPropsSchema');
    expect(src.componentSource).toContain('var(--brick-primary)');
  });

  it('enforces Layer 2 semantic rules (maxPerPage and mustBeLast)', () => {
    const doc = createEmptyPageDocument({
      blocks: [
        { id: 'sticky-1', type: 'StickyBottomCta', props: { visibility: 'h5-only', ctaText: '抢购' } },
        { id: 'hero-1', type: 'HeroPromo', props: { ...heroEntry.defaultProps, headline: '第一屏' } },
        { id: 'hero-2', type: 'HeroPromo', props: { ...heroEntry.defaultProps, headline: '重复首屏' } },
      ],
    });

    const report = validatePageDocument(doc, catalog);
    expect(report.valid).toBe(false);
    expect(report.errors.some((e) => e.blockType === 'HeroPromo' && e.layer === 'semantic')).toBe(true);
    expect(report.errors.some((e) => e.blockType === 'StickyBottomCta' && e.layer === 'semantic')).toBe(true);
  });

  it('round-trips PageDocument <-> PuckData preserving zones, inline slots, and brickVersions', () => {
    const doc = createEmptyPageDocument({
      title: '双十一专场',
      brickVersions: { CustomFlash: '1.2.0' },
      blocks: [
        { id: 'hero-1', type: 'HeroPromo', props: { ...heroEntry.defaultProps, headline: '大促开启' } },
        {
          id: 'split-1',
          type: 'SectionSplit',
          props: {
            visibility: 'all',
            ratio: '50-50',
            gapPx: 24,
            leftSlot: [{ id: 'nested-1', type: 'CustomFlash', props: { title: '左栏自定义' } }],
          },
        },
      ],
      zones: {
        'split-1:rightSlot': [{ id: 'zone-1', type: 'StickyBottomCta', props: { visibility: 'h5-only', ctaText: '抢购' } }],
      },
    });
    const puck = pageDocumentToPuckData(doc);
    expect(puck.zones?.['split-1:rightSlot']).toHaveLength(1);

    const back = puckDataToPageDocument(puck, doc);
    expect(back.title).toBe('双十一专场');
    expect(back.blocks).toHaveLength(2);
    expect(back.zones?.['split-1:rightSlot']).toHaveLength(1);
    expect(back.brickVersions.CustomFlash).toBe('1.2.0');

    const visited: string[] = [];
    walkPageBlocks(back, (b) => visited.push(`${b.type}:${b.id}`));
    expect(visited).toContain('HeroPromo:hero-1');
    expect(visited).toContain('CustomFlash:nested-1');
    expect(visited).toContain('StickyBottomCta:zone-1');

    // reconcileBrickVersions preserves locked versions for nested code bricks and auto-locks new ones
    const reconciled = reconcileBrickVersions(
      back,
      [
        {
          id: 'c1',
          kind: 'code',
          name: 'CustomFlash',
          label: '闪购',
          category: 'promotion',
          description: 'desc',
          tags: [],
          layout: 'media-split',
          supportedViewports: ['h5', 'pc'],
          isConversionBlock: true,
          referenceImageUrl: '',
          designPrompt: '',
          defaultProps: {},
          compliance: { passed: true, checks: [] },
          codeMeta: {
            activeVersion: '2.0.0',
            bundleUrl: '',
            styleUrl: '',
            integritySha256: '',
            bundleSizeBytes: 0,
            usesBaseUi: false,
            usesMotion: false,
            versions: [],
          },
          createdAt: '',
          updatedAt: '',
        },
      ],
      { CustomFlash: '1.2.0', RemovedBrick: '1.0.0' },
    );
    expect(reconciled).toEqual({ CustomFlash: '1.2.0' });
  });
});

describe('@brick/spec per-component colors & Google API runtime engine', () => {
  it('resolves custom buttonBgColor with WCAG auto-contrast foreground and custom numberColor', () => {
    const yellowBtn = resolveBrickColors({ buttonBgColor: '#FACC15', numberColor: '#E11D48' });
    expect(yellowBtn.buttonBg).toBe('#FACC15');
    expect(yellowBtn.buttonText).toBe('#0D0F12');
    expect(yellowBtn.numberColor).toBe('#E11D48');
    expect(yellowBtn.hasCustomButtonBg).toBe(true);
    expect(yellowBtn.hasCustomNumberColor).toBe(true);

    const explicit = resolveBrickColors({ buttonBgColor: '#111827', buttonTextColor: '#FACC15' });
    expect(explicit.buttonBg).toBe('#111827');
    expect(explicit.buttonText).toBe('#FACC15');

    const unsafe = resolveBrickColors({ buttonBgColor: 'url(javascript:alert(1))' });
    expect(unsafe.hasCustomButtonBg).toBe(false);
    expect(unsafe.buttonBg).toBe('var(--brick-primary)');
  });

  it('validates Google JSON Style Guide success and AIP-193 error envelopes', () => {
    const valid = parseGoogleApiResponse({
      apiVersion: '1.0',
      context: 'campaign_bootstrap',
      data: {
        kind: 'brick#pageConfig',
        fields: { 'inventory.remaining': 12 },
        items: [{ id: 'p1', price: '¥99' }],
        interactions: [],
      },
    });
    expect(valid.ok).toBe(true);
    expect(valid.protocolValid).toBe(true);
    expect(valid.data?.fields['inventory.remaining']).toBe(12);

    const aipError = parseGoogleApiResponse({
      apiVersion: '1.0',
      error: {
        code: 404,
        message: 'Campaign not found',
        status: 'NOT_FOUND',
        errors: [{ domain: 'brick.campaign', reason: 'notFound', message: 'missing' }],
      },
    });
    expect(aipError.ok).toBe(false);
    expect(aipError.protocolValid).toBe(true);
    expect(aipError.error?.code).toBe(404);

    const nonGoogle = parseGoogleApiResponse({ success: true, payload: {} });
    expect(nonGoogle.ok).toBe(false);
    expect(nonGoogle.protocolValid).toBe(false);
  });

  it('applies field bindings, {{template}} interpolation, and remote onDataLoad/onClick rules', () => {
    const parsed = parseGoogleApiResponse({
      apiVersion: '1.0',
      data: {
        kind: 'brick#pageConfig',
        fields: {
          'inventory.remaining': 18,
          'hero.ctaText': '抢最后 18 套',
          'coupon.code': 'FLASH80',
          'theme.btn': '#E11D48',
          'theme.num': '#F97316',
        },
        items: [{ id: 's1', price: '¥149' }],
        interactions: [
          {
            id: 'low-stock',
            enabled: true,
            description: 'low stock urgency',
            trigger: 'onDataLoad',
            condition: { field: 'inventory.remaining', operator: 'lt', value: 50 },
            actions: [
              { type: 'setColor', target: '*', prop: 'buttonBgColor', value: '{{theme.btn}}' },
              { type: 'setColor', target: '*', prop: 'numberColor', value: '{{theme.num}}' },
              { type: 'toggleBlock', target: 'CouponStrip', visible: false },
            ],
          },
          {
            id: 'hero-click',
            enabled: true,
            description: 'copy coupon on hero click',
            trigger: 'onClick',
            targetBlock: 'HeroPromo',
            actions: [
              { type: 'copyText', text: '{{coupon.code}}', successMessage: '已复制 {{coupon.code}}' },
            ],
          },
        ],
      },
    });
    expect(parsed.ok).toBe(true);

    const config = {
      ...createDefaultPageApiConfig(),
      enabled: true,
      fieldBindings: [
        {
          id: 'b1',
          targetBlock: 'HeroPromo',
          propPath: 'ctaText',
          sourcePath: 'fields.hero.ctaText',
          fallback: '',
        },
      ],
    };

    const heroRes = resolveBlockWithRuntimeData({
      blockId: 'hero-1',
      blockType: 'HeroPromo',
      props: {
        headline: '仅剩 {{inventory.remaining}} 套 · 首单 {{items[0].price}}',
        ctaText: '默认按钮',
        buttonBgColor: '',
        numberColor: '',
        // Regression check: non-cloneable Puck runtime metadata & slot functions must never throw
        puck: { renderDropZone: () => null },
      },
      config,
      data: parsed.data,
    });
    expect(heroRes.hidden).toBe(false);
    expect(heroRes.props.headline).toBe('仅剩 18 套 · 首单 ¥149');
    expect(heroRes.props.ctaText).toBe('抢最后 18 套');
    expect(heroRes.props.buttonBgColor).toBe('#E11D48');
    expect(heroRes.props.numberColor).toBe('#F97316');
    expect(typeof (heroRes.props as any).puck?.renderDropZone).toBe('function');

    const couponRes = resolveBlockWithRuntimeData({
      blockId: 'coupon-1',
      blockType: 'CouponStrip',
      props: { title: '领券' },
      config,
      data: parsed.data,
    });
    expect(couponRes.hidden).toBe(true);

    const clicks = collectMatchedInteractionActions({
      trigger: 'onClick',
      blockId: 'hero-1',
      blockType: 'HeroPromo',
      config,
      data: parsed.data,
    });
    expect(clicks).toHaveLength(1);
    expect(clicks[0]?.action.type).toBe('copyText');
    if (clicks[0]?.action.type === 'copyText') {
      expect(clicks[0].action.text).toBe('FLASH80');
      expect(clicks[0].action.successMessage).toBe('已复制 FLASH80');
    }
  });

  it('resolves component-level BrickApiBinding (custom Google API, array list binding, visibilityRule, clickAction)', () => {
    const compApi = parseGoogleApiResponse({
      apiVersion: '1.0',
      data: {
        kind: 'brick#CouponStrip',
        fields: {
          title: '实时发券中心（组件 API）',
          buttonBgColor: '#7C3AED',
          numberColor: '#DC2626',
          activeCount: 3,
          promoCode: 'COMP88',
        },
        items: [
          { title: 'API 满减券', discount: '¥50', condition: '满199可用', code: 'COMP88' },
        ],
        interactions: [],
      },
    });
    expect(compApi.ok).toBe(true);

    const componentBinding = BrickApiBindingSchema.parse({
      enabled: true,
      sourceMode: 'custom',
      endpoint: '/api/mock/google-brick?brick=CouponStrip',
      propMappings: [
        { id: 'm1', propPath: 'title', sourcePath: 'fields.title' },
        { id: 'm2', propPath: 'coupons', sourcePath: 'items' },
        { id: 'm3', propPath: 'buttonBgColor', sourcePath: 'fields.buttonBgColor' },
        { id: 'm4', propPath: 'numberColor', sourcePath: 'fields.numberColor' },
      ],
      visibilityRule: { field: 'activeCount', operator: 'gt', value: 0 },
      clickAction: { type: 'copyText', value: '{{promoCode}}', secondaryValue: '已复制组件券码 {{promoCode}}' },
    });

    const resolved = resolveBlockWithRuntimeData({
      blockId: 'coupon-1',
      blockType: 'CouponStrip',
      props: { title: '静态标题', coupons: [], buttonBgColor: '', numberColor: '' },
      componentBinding,
      componentData: compApi.data,
    });
    expect(resolved.hidden).toBe(false);
    expect(resolved.props.title).toBe('实时发券中心（组件 API）');
    expect(resolved.props.coupons).toHaveLength(1);
    expect(resolved.props.buttonBgColor).toBe('#7C3AED');
    expect(resolved.props.numberColor).toBe('#DC2626');

    const clickActs = collectMatchedInteractionActions({
      trigger: 'onClick',
      blockId: 'coupon-1',
      blockType: 'CouponStrip',
      componentBinding,
      componentData: compApi.data,
    });
    expect(clickActs).toHaveLength(1);
    expect(clickActs[0]?.action.type).toBe('copyText');
    if (clickActs[0]?.action.type === 'copyText') {
      expect(clickActs[0].action.text).toBe('COMP88');
      expect(clickActs[0].action.successMessage).toBe('已复制组件券码 COMP88');
    }

    // Visibility condition false hides only this component
    const hiddenRes = resolveBlockWithRuntimeData({
      blockId: 'coupon-1',
      blockType: 'CouponStrip',
      props: { title: '静态标题' },
      componentBinding: { ...componentBinding, visibilityRule: { field: 'activeCount', operator: 'gt', value: 10 } },
      componentData: compApi.data,
    });
    expect(hiddenRes.hidden).toBe(true);
  });

  it('blocks prototype pollution paths (__proto__, constructor, prototype) in API bindings', () => {
    const evilApi = parseGoogleApiResponse({
      apiVersion: '1.0',
      data: {
        kind: 'brick#pageConfig',
        fields: { payload: 'pwned' },
        items: [],
        interactions: [
          {
            id: 'proto-attack',
            enabled: true,
            trigger: 'onDataLoad',
            actions: [
              { type: 'setProp', target: '*', prop: '__proto__.polluted', value: 'yes' },
              { type: 'setProp', target: '*', prop: 'constructor.prototype.polluted', value: 'yes' },
            ],
          },
        ],
      },
    });
    expect(evilApi.ok).toBe(true);

    const res = resolveBlockWithRuntimeData({
      blockId: 'hero-1',
      blockType: 'HeroPromo',
      props: { headline: 'safe' },
      config: {
        ...createDefaultPageApiConfig(),
        enabled: true,
        fieldBindings: [
          { id: 'f1', targetBlock: '*', propPath: '__proto__.hacked', sourcePath: 'fields.payload', fallback: '' },
        ],
      },
      data: evilApi.data,
    });

    expect(({} as any).polluted).toBeUndefined();
    expect(({} as any).hacked).toBeUndefined();
    expect(res.props.headline).toBe('safe');
  });

  it('auto-detects and normalizes enterprise code/msg/data, RuoYi rows, WeChat errcode, REST, JSend, JSON:API, GraphQL, and Custom adapters', () => {
    // 1. Domestic enterprise `{ code: 0, msg: "ok", data: { ..., list: [...] } }`
    const ent = parseApiResponse({
      code: 0,
      msg: 'ok',
      data: {
        hero: { headline: '会员内购 5 折起' },
        stock: 28,
        list: [{ id: 'sku-1', name: '精品豆', price: '¥128' }],
      },
    });
    expect(ent.ok).toBe(true);
    expect(ent.detectedProtocol).toBe('enterprise-code');
    expect(getValueByPath(ent.data, 'hero.headline')).toBe('会员内购 5 折起');
    expect(getValueByPath(ent.data, 'fields.hero.headline')).toBe('会员内购 5 折起');
    expect(getValueByPath(ent.data, 'data.hero.headline')).toBe('会员内购 5 折起');
    expect(ent.data?.items).toHaveLength(1);
    expect(getValueByPath(ent.data, 'items[0].price')).toBe('¥128');

    // 2. RuoYi / Spring flat pagination `{ code: 200, msg: "查询成功", rows: [...], total: 42 }`
    const ruoyi = parseApiResponse({
      code: 200,
      msg: '查询成功',
      rows: [{ id: 1, title: '满减券' }],
      total: 42,
    });
    expect(ruoyi.ok).toBe(true);
    expect(ruoyi.detectedProtocol).toBe('enterprise-code');
    expect(ruoyi.data?.items).toHaveLength(1);
    expect(getValueByPath(ruoyi.data, 'total')).toBe(42);

    // 3. Enterprise / WeChat error envelopes
    const wxErr = parseApiResponse({ errcode: 40013, errmsg: 'invalid appid' });
    expect(wxErr.ok).toBe(false);
    expect(wxErr.detectedProtocol).toBe('enterprise-code');
    expect(wxErr.error?.code).toBe(40013);
    expect(wxErr.error?.message).toBe('invalid appid');

    // 4. Plain REST object with promo `code` string must NOT be misclassified as enterprise error
    const restCoupon = parseApiResponse({ code: 'SUMMER88', title: '夏日神券', discount: '¥88' });
    expect(restCoupon.ok).toBe(true);
    expect(restCoupon.detectedProtocol).toBe('rest-plain');
    expect(getValueByPath(restCoupon.data, 'code')).toBe('SUMMER88');

    // 5. Top-level REST array & RFC 9457 Problem Details
    const restArr = parseApiResponse([
      { id: 'a1', name: 'Item A' },
      { id: 'a2', name: 'Item B' },
    ]);
    expect(restArr.ok).toBe(true);
    expect(restArr.detectedProtocol).toBe('rest-plain');
    expect(restArr.data?.items).toHaveLength(2);

    const rfcErr = parseApiResponse({
      type: 'https://example.com/problems/sold-out',
      title: 'Sold Out',
      status: 409,
      detail: '库存已售罄',
    });
    expect(rfcErr.ok).toBe(false);
    expect(rfcErr.error?.code).toBe(409);
    expect(rfcErr.error?.message).toBe('库存已售罄');

    // 6. JSend (`success` & `fail`)
    const jsendOk = parseApiResponse({ status: 'success', data: { headline: 'JSend Promo' } });
    expect(jsendOk.ok).toBe(true);
    expect(jsendOk.detectedProtocol).toBe('jsend');
    expect(getValueByPath(jsendOk.data, 'headline')).toBe('JSend Promo');

    const jsendFail = parseApiResponse({ status: 'fail', data: { phone: '手机号格式错误' } });
    expect(jsendFail.ok).toBe(false);
    expect(jsendFail.detectedProtocol).toBe('jsend');

    // 7. JSON:API (`data[].attributes` + `included` + `meta`)
    const jsonApi = parseApiResponse({
      jsonapi: { version: '1.1' },
      meta: { headline: 'JSON:API 专场' },
      included: [{ type: 'brands', id: 'b1', attributes: { brandName: 'KŌHĪ' } }],
      data: [
        {
          type: 'products',
          id: 'p1',
          attributes: { name: '瑰夏冷萃', price: '¥119' },
          relationships: { brand: { data: { type: 'brands', id: 'b1' } } },
        },
      ],
    });
    expect(jsonApi.ok).toBe(true);
    expect(jsonApi.detectedProtocol).toBe('json-api');
    expect(getValueByPath(jsonApi.data, 'headline')).toBe('JSON:API 专场');
    expect(getValueByPath(jsonApi.data, 'items[0].name')).toBe('瑰夏冷萃');
    expect(getValueByPath(jsonApi.data, 'items[0].brand.brandName')).toBe('KŌHĪ');

    // 8. GraphQL (`data.campaign` + Relay `edges.node`)
    const gql = parseApiResponse({
      data: {
        campaign: {
          headline: 'GraphQL 闪购',
          products: { edges: [{ node: { name: '挂耳礼盒', price: '¥148' } }] },
        },
      },
    });
    expect(gql.ok).toBe(true);
    expect(gql.detectedProtocol).toBe('graphql');
    expect(getValueByPath(gql.data, 'headline')).toBe('GraphQL 闪购');
    expect(getValueByPath(gql.data, 'items[0].name')).toBe('挂耳礼盒');

    // 9. Custom Path Adapter (`Header.RetCode === "0000"`, `Body.CampaignInfo`, `Body.SkuRecords`)
    const customOk = parseApiResponse(
      {
        Header: { RetCode: '0000', RetMsg: '交易成功' },
        Body: {
          CampaignInfo: { headline: '私有网关活动' },
          SkuRecords: [{ name: '定制礼盒', price: '¥299' }],
        },
      },
      {
        protocol: 'custom',
        customAdapter: {
          dataPath: 'Body.CampaignInfo',
          itemsPath: 'Body.SkuRecords',
          codePath: 'Header.RetCode',
          successValues: '0000',
          messagePath: 'Header.RetMsg',
        },
      },
    );
    expect(customOk.ok).toBe(true);
    expect(customOk.detectedProtocol).toBe('custom');
    expect(getValueByPath(customOk.data, 'headline')).toBe('私有网关活动');
    expect(customOk.data?.items).toHaveLength(1);
    expect(getValueByPath(customOk.data, 'items[0].price')).toBe('¥299');

    const customErr = parseApiResponse(
      {
        Header: { RetCode: 'E501', RetMsg: '签名已过期' },
        Body: null,
      },
      {
        protocol: 'custom',
        customAdapter: {
          dataPath: 'Body.CampaignInfo',
          codePath: 'Header.RetCode',
          successValues: '0000',
          messagePath: 'Header.RetMsg',
        },
      },
    );
    expect(customErr.ok).toBe(false);
    expect(customErr.error?.message).toBe('签名已过期');
  });

  it('resolves high-freedom BrickStyleConfig, bridges Arco/Antd/Semi theme tokens, and sanitizes customCss', () => {
    const resolved = resolveBrickStyleProperties({
      maxWidth: 'lg',
      blockAlign: 'center',
      paddingTop: 24,
      paddingBottom: 24,
      paddingLeft: 20,
      paddingRight: 20,
      marginTop: 12,
      bgGradient: 'linear-gradient(135deg, #EFF6FF 0%, #F5F3FF 100%)',
      accentColor: '#E11D48',
      borderRadius: 18,
      borderWidth: 1,
      borderStyle: 'solid',
      borderColor: '#CBD5E1',
      shadow: 'md',
      opacity: 95,
      customCss: 'backdrop-filter: blur(10px); --arco-steps-icon: 28px; background: url(javascript:alert(1));',
    });

    expect(resolved.hasCustomBackground).toBe(true);
    expect(resolved.style.maxWidth).toBe('896px');
    expect(resolved.style.marginLeft).toBe('auto');
    expect(resolved.style.paddingTop).toBe('24px');
    expect(resolved.style.borderRadius).toBe('18px');
    expect(resolved.style['--primary-6']).toBe('225, 29, 72');
    expect(resolved.style.backdropFilter).toBe('blur(10px)');
    expect(resolved.style['--arco-steps-icon']).toBe('28px');
    // Malicious `url(javascript:...)` declaration is stripped
    expect(resolved.style.background).toBeUndefined();

    const bridge = buildExternalThemeBridgeVars('#0071E3');
    expect(bridge['--primary-6']).toBe('0, 113, 227');
    expect(bridge['--ant-color-primary']).toBe('#0071E3');

    const safeCss = parseSafeInlineCss('gap: 16px; behavior: url(xss.htc); letter-spacing: 0.04em;');
    expect(safeCss.gap).toBe('16px');
    expect(safeCss.letterSpacing).toBe('0.04em');
    expect(safeCss.behavior).toBeUndefined();
  });
});
