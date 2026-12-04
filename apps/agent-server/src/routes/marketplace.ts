import { Hono } from 'hono';
import { z } from 'zod';
import {
  buildPageLinkUrl,
  createEmptyPageDocument,
  CustomBrickSpecSchema,
  evaluateCustomBrickCompliance,
  generateSafeThemeFromSeed,
  normalizeSiteDocument,
  SiteDocumentSchema,
  type CustomBrickSpec,
  type SiteDocument,
} from '@brick/spec';
import { saveCustomBrick } from '../store/custom-bricks.js';
import { getStorageAdapter, normalizeTenantId } from '../store/storage-adapter.js';

export interface MarketplaceBrickItem {
  id: string;
  kind: 'brick';
  name: string;
  title: string;
  category: string;
  description: string;
  author: string;
  tags: string[];
  installs: number;
  featured?: boolean;
  spec: CustomBrickSpec;
}

export interface MarketplaceTemplateItem {
  id: string;
  kind: 'template';
  title: string;
  category: string;
  description: string;
  author: string;
  tags: string[];
  installs: number;
  pageCount: number;
  seedHex: string;
  featured?: boolean;
  site: SiteDocument;
}

export type MarketplaceItem = MarketplaceBrickItem | MarketplaceTemplateItem;

function makeCommunityBrickSpec(params: {
  id: string;
  name: string;
  label: string;
  category: CustomBrickSpec['category'];
  description: string;
  layout: CustomBrickSpec['layout'];
  defaultProps: CustomBrickSpec['defaultProps'];
}): CustomBrickSpec {
  const now = '2026-12-01T00:00:00.000Z';
  const compliance = evaluateCustomBrickCompliance({
    name: params.name,
    label: params.label,
    layout: params.layout,
    defaultProps: params.defaultProps,
  });
  return CustomBrickSpecSchema.parse({
    id: params.id,
    kind: 'declarative',
    name: params.name,
    label: params.label,
    category: params.category,
    description: params.description,
    layout: params.layout,
    defaultProps: params.defaultProps,
    compliance,
    createdAt: now,
    updatedAt: now,
  });
}

const BUILTIN_MARKETPLACE_BRICKS: MarketplaceBrickItem[] = [
  {
    id: 'mkt-brick-trust-metrics',
    kind: 'brick',
    name: 'TrustMetricsRibbon',
    title: '品牌核心数据背书带',
    category: 'social-proof',
    description: '醒目指标大数字 + 信任标签 + 转化按钮，适合放在首屏下方快速建立专业背书。',
    author: 'Brickloom Official',
    tags: ['数据背书', '转化', 'B2B', '品牌官网'],
    installs: 1280,
    featured: true,
    spec: makeCommunityBrickSpec({
      id: 'community-trust-metrics-ribbon',
      name: 'TrustMetricsRibbon',
      label: '数据背书带',
      category: 'social-proof',
      description: '以核心量化指标与视觉配图强化品牌信任感，支持一键换肤与跨页跳转',
      layout: 'stat-spotlight',
      defaultProps: {
        visibility: 'all',
        buttonBgColor: '',
        buttonTextColor: '',
        numberColor: '',
        headline: '超过 12,000+ 增长团队信赖的活动交付底座',
        subheadline: '平均活动页上线周期从 5 天缩短至 18 分钟，移动端转化率提升 34%。',
        badgeText: '客户实测数据',
        metricValue: '99.95%',
        metricLabel: '大促高峰期页面可用率',
        imageUrl: 'art://studio-product',
        ctaText: '查看套餐方案',
        ctaUrl: '#pricing',
        mediaPosition: 'right',
        surfaceVariant: 'elevated',
        items: [],
      },
    }),
  },
  {
    id: 'mkt-brick-editorial-spotlight',
    kind: 'brick',
    name: 'EditorialSpotlightBanner',
    title: '沉浸式大图海报横幅',
    category: 'hero',
    description: '满幅高对比渐变海报，支持角标、主副标题与跨页/模块级 CTA 路由。',
    author: 'Brickloom Official',
    tags: ['新品首发', '画廊风', '视觉横幅'],
    installs: 940,
    featured: true,
    spec: makeCommunityBrickSpec({
      id: 'community-editorial-spotlight-banner',
      name: 'EditorialSpotlightBanner',
      label: '沉浸式海报横幅',
      category: 'hero',
      description: '高定画廊风格的满幅摄影视觉横幅，支持跨页跳转与主题色自动适配',
      layout: 'editorial-banner',
      defaultProps: {
        visibility: 'all',
        buttonBgColor: '',
        buttonTextColor: '',
        numberColor: '',
        headline: '2026 冬季限定系列 · 建筑美学与日常器物',
        subheadline: '全球限量 500 组编号发行，会员优先锁定早鸟礼遇。',
        badgeText: 'LIMITED EDITION',
        metricValue: '',
        metricLabel: '',
        imageUrl: 'art://minimal-arch',
        ctaText: '探索限定系列',
        ctaUrl: '#products',
        mediaPosition: 'right',
        surfaceVariant: 'inverted',
        items: [],
      },
    }),
  },
  {
    id: 'mkt-brick-split-story',
    kind: 'brick',
    name: 'SplitStoryShowcase',
    title: '品牌故事图文双栏卡',
    category: 'info',
    description: '非对称图文叙事区块，内置卖点勾选清单与核心指标展示。',
    author: 'Community Studio',
    tags: ['品牌故事', '工艺拆解', '图文双栏'],
    installs: 760,
    spec: makeCommunityBrickSpec({
      id: 'community-split-story-showcase',
      name: 'SplitStoryShowcase',
      label: '品牌故事双栏卡',
      category: 'info',
      description: '适用于品牌工艺介绍、产地溯源与核心卖点结构化拆解',
      layout: 'media-split',
      defaultProps: {
        visibility: 'all',
        buttonBgColor: '',
        buttonTextColor: '',
        numberColor: '',
        headline: '从庄园微批次生豆到 48 小时现烘锁鲜',
        subheadline: '每一包挂耳都经过三级光学色选与充氮保鲜封装，还原现磨手冲风味。',
        badgeText: '产地溯源',
        metricValue: '48h',
        metricLabel: '下单后现烘直发',
        imageUrl: 'art://coffee-roast',
        ctaText: '预约免费试饮',
        ctaUrl: '#lead-form',
        mediaPosition: 'left',
        surfaceVariant: 'surface',
        items: [
          { title: '100% 阿拉比卡微批次', subtitle: 'SCA 85+ 评分庄园直采', meta: '01' },
          { title: '充氮独立铝箔锁鲜', subtitle: '残氧量低于 1%，香气持久', meta: '02' },
          { title: '7 天无理由品鉴保障', subtitle: '不合口味支持无忧退换', meta: '03' },
        ],
      },
    }),
  },
  {
    id: 'mkt-brick-partner-perks',
    kind: 'brick',
    name: 'PartnerPerksGrid',
    title: '联名会员权益矩阵卡',
    category: 'promotion',
    description: '多卡片横向展示会员特权、联名福利或合作渠道权益。',
    author: 'Community Studio',
    tags: ['会员权益', '活动福利', '卡片矩阵'],
    installs: 615,
    spec: makeCommunityBrickSpec({
      id: 'community-partner-perks-grid',
      name: 'PartnerPerksGrid',
      label: '会员权益矩阵卡',
      category: 'promotion',
      description: '结构化展示多维会员权益、加赠好礼与专属服务保障',
      layout: 'feature-strip',
      defaultProps: {
        visibility: 'all',
        buttonBgColor: '',
        buttonTextColor: '',
        numberColor: '',
        headline: '黑金会员专属 3 大全年礼遇',
        subheadline: '开通即享全场折上折、新品优先试饮与专属客服极速通道。',
        badgeText: 'VIP PERKS',
        metricValue: '',
        metricLabel: '',
        imageUrl: 'art://gift-box',
        ctaText: '立即开通会员',
        ctaUrl: '#pricing',
        mediaPosition: 'right',
        surfaceVariant: 'surface',
        items: [
          { title: '全年顺丰包邮', subtitle: '单笔订单无门槛享受次日达冷链/顺丰直发', meta: '¥0 运费' },
          { title: '新品首月 85 折', subtitle: '每季限定款优先锁定名额与首发折扣', meta: '85 折' },
          { title: '生日定制礼盒', subtitle: '会员生日月免费获赠限定手冲礼盒一份', meta: '免费赠' },
        ],
      },
    }),
  },
];

function buildCommunitySaasSite(): SiteDocument {
  const theme = generateSafeThemeFromSeed({
    brandName: 'NEXUS AI',
    preset: 'tech-noir',
    seedHex: '#3B82F6',
  });
  const homeId = 'page_home';
  const featuresId = 'page_features';
  const pricingId = 'page_pricing';
  const demoId = 'page_demo';
  const navLinks = [
    { label: '产品首页', linkUrl: buildPageLinkUrl(homeId) },
    { label: '核心能力', linkUrl: buildPageLinkUrl(featuresId) },
    { label: '定价方案', linkUrl: buildPageLinkUrl(pricingId) },
    { label: '预约演示', linkUrl: buildPageLinkUrl(demoId) },
  ];
  const makeNav = (id: string) => ({
    id,
    type: 'SiteNavbar',
    props: {
      visibility: 'all',
      brandText: 'NEXUS AI',
      links: navLinks,
      ctaText: '预约演示',
      ctaUrl: buildPageLinkUrl(demoId),
      sticky: true,
    },
  });
  return normalizeSiteDocument({
    version: '2.0',
    name: 'NEXUS AI SaaS 4页官网',
    homePageId: homeId,
    sharedTheme: theme,
    sharedAssets: [],
    pages: [
      {
        id: homeId,
        slug: '/',
        title: '产品首页',
        isHome: true,
        canvasPosition: { x: 0, y: 0 },
        document: createEmptyPageDocument({
          title: 'NEXUS AI · 企业级智能工作流平台',
          theme,
          blocks: [
            makeNav('nav-home'),
            {
              id: 'hero-saas',
              type: 'HeroPromo',
              props: {
                visibility: 'all',
                headline: '用自动化 AI 智能体，重塑团队增长工作流',
                subheadline: '零代码编排跨系统审批、数据分析与客户运营，10 分钟上线企业级工作流。',
                imageUrl: 'art://tech-wave',
                ctaText: '预约专属演示',
                ctaUrl: buildPageLinkUrl(demoId),
                secondaryCtaText: '查看定价方案',
                secondaryCtaUrl: buildPageLinkUrl(pricingId),
              },
            },
            {
              id: 'bento-saas',
              type: 'FeatureBento',
              props: {
                visibility: 'all',
                title: '企业级安全与实时编排引擎',
                subtitle: '支持私有化部署、SSO 单点登录与全链路审计日志',
                items: [
                  { metric: '10x', title: '交付效率跃升', description: '从需求到上线平均缩短至小时级' },
                  { metric: '99.99%', title: 'SLA 高可用保障', description: '多活容灾集群，核心业务零中断' },
                  { metric: 'SOC2', title: '金融级安全合规', description: '全链路加密与细粒度 RBAC 权限控制' },
                ],
              },
            },
          ],
        }),
      },
      {
        id: featuresId,
        slug: '/features',
        title: '核心能力',
        isHome: false,
        canvasPosition: { x: 1436, y: 0 },
        document: createEmptyPageDocument({
          title: '核心能力矩阵',
          theme,
          blocks: [
            makeNav('nav-features'),
            {
              id: 'bento-detail',
              type: 'FeatureBento',
              props: {
                visibility: 'all',
                title: '覆盖全业务场景的模块化能力',
                subtitle: '无缝接入飞书、Slack、CRM 与企业自建数据仓库',
                items: [
                  { metric: '50+', title: '开箱即用连接器', description: '分钟级打通企业现有业务系统' },
                  { metric: '<120ms', title: '边缘低延迟响应', description: '全球边缘节点加速交互体验' },
                  { metric: '100%', title: '可控 Schema 协议', description: 'AI 生成与人工精修双向同步' },
                ],
              },
            },
            {
              id: 'reviews-saas',
              type: 'MarqueeReviews',
              props: {
                visibility: 'all',
                title: '来自一线技术与增长负责人的真实评价',
                subtitle: '服务 300+ 中大型科技与消费企业',
                reviews: [
                  { author: '周明远', role: '某新能源品牌增长 VP', content: '上线速度提升 6 倍，运营同学自己就能迭代多页活动。' },
                  { author: '林知夏', role: 'SaaS 产品架构师', content: 'Schema 校验和沙箱组件机制非常稳健，彻底告别样式崩坏。' },
                  { author: '陈一凡', role: '电商中台负责人', content: '内置的多协议 API 绑定让我们 1 天打通了库存和会员接口。' },
                ],
              },
            },
          ],
        }),
      },
      {
        id: pricingId,
        slug: '/pricing',
        title: '定价方案',
        isHome: false,
        canvasPosition: { x: 2872, y: 0 },
        document: createEmptyPageDocument({
          title: '定价与企业版方案',
          theme,
          blocks: [
            makeNav('nav-pricing'),
            {
              id: 'pricing-saas',
              type: 'PricingTiers',
              props: {
                visibility: 'all',
                title: '透明灵活的团队订阅方案',
                subtitle: '支持按月/按年订阅，企业私有化部署支持专属定制',
                tiers: [
                  {
                    name: '团队版',
                    description: '适合快速成长的增长与设计团队',
                    price: '¥1,999/月',
                    featuresText: '无限多页站点|5 个协作席位|标准云托管渠道',
                    ctaText: '申请试用',
                    ctaUrl: buildPageLinkUrl(demoId),
                    highlighted: false,
                  },
                  {
                    name: '企业版',
                    description: '高并发大促与全链路合规治理',
                    price: '¥6,999/月',
                    featuresText: '多租户空间隔离|自定义代码沙箱组件|专属技术顾问与 SLA',
                    ctaText: '预约方案演示',
                    ctaUrl: buildPageLinkUrl(demoId),
                    highlighted: true,
                  },
                ],
              },
            },
            {
              id: 'faq-saas',
              type: 'FaqAccordion',
              props: {
                visibility: 'all',
                title: '常见采购与部署问题',
                subtitle: '如需安全白皮书或 PoC 试用请直接预约演示',
                faqs: [
                  { question: '是否支持私有化 Docker / K8s 部署？', answer: '完整支持单容器 Docker 自托管与 PostgreSQL 多租户集群部署。' },
                  { question: '支持导出独立 React 源码二次开发吗？', answer: '支持一键导出 React 19 + Vite + Tailwind v4 完整工程 ZIP。' },
                ],
              },
            },
          ],
        }),
      },
      {
        id: demoId,
        slug: '/demo',
        title: '预约演示',
        isHome: false,
        canvasPosition: { x: 4308, y: 0 },
        document: createEmptyPageDocument({
          title: '预约企业级方案演示',
          theme,
          blocks: [
            makeNav('nav-demo'),
            {
              id: 'lead-saas',
              type: 'LeadForm',
              props: {
                visibility: 'all',
                title: '预约 1v1 架构师产品演示',
                subtitle: '提交后 1 个工作日内为您安排定制化场景演示与 14 天企业版试用。',
                submitText: '提交预约申请',
                notePlaceholder: '简述团队规模与期望落地场景（选填）',
                successMessage: '已收到您的演示预约，专属架构师将尽快与您联系！',
              },
            },
          ],
        }),
      },
    ],
  });
}

function buildCommunityTeaSite(): SiteDocument {
  const theme = generateSafeThemeFromSeed({
    brandName: '青露茶寮',
    preset: 'fresh-craft',
    seedHex: '#1F5C4A',
  });
  const homeId = 'page_home';
  const menuId = 'page_menu';
  const salonId = 'page_salon';
  const navLinks = [
    { label: '茶寮首页', linkUrl: buildPageLinkUrl(homeId) },
    { label: '招牌茶饮', linkUrl: buildPageLinkUrl(menuId) },
    { label: '沙龙预约', linkUrl: buildPageLinkUrl(salonId) },
  ];
  const makeNav = (id: string) => ({
    id,
    type: 'SiteNavbar',
    props: {
      visibility: 'all',
      brandText: '青露茶寮',
      links: navLinks,
      ctaText: '预约品鉴',
      ctaUrl: buildPageLinkUrl(salonId),
      sticky: true,
    },
  });
  return normalizeSiteDocument({
    version: '2.0',
    name: '青露茶寮 3页开业专题站',
    homePageId: homeId,
    sharedTheme: theme,
    sharedAssets: [],
    pages: [
      {
        id: homeId,
        slug: '/',
        title: '茶寮首页',
        isHome: true,
        canvasPosition: { x: 0, y: 0 },
        document: createEmptyPageDocument({
          title: '青露茶寮 · 新店开业雅集',
          theme,
          blocks: [
            makeNav('nav-tea-home'),
            {
              id: 'hero-tea',
              type: 'HeroPromo',
              props: {
                visibility: 'all',
                headline: '春日头采高山原叶，新店开业全场第二杯半价',
                subheadline: '坚持现萃原叶茶底与当季鲜果，零植脂末零香精。',
                imageUrl: 'art://botanical-tea',
                ctaText: '查看招牌茶单',
                ctaUrl: buildPageLinkUrl(menuId),
                secondaryCtaText: '预约线下茶席',
                secondaryCtaUrl: buildPageLinkUrl(salonId),
              },
            },
            {
              id: 'coupons-tea',
              type: 'CouponStrip',
              props: {
                visibility: 'all',
                title: '开业限定饮茶礼券',
                subtitle: '点击领取优惠码，到店核销立享减免',
                coupons: [
                  { title: '新客首杯立减', discount: '¥8', condition: '满 ¥18 可用', code: 'TEA2026NEW' },
                  { title: '双人同行券', discount: '第二杯半价', condition: '招牌鲜果茶通用', code: 'TEA2026DUO' },
                  { title: '伴手礼盒券', discount: '¥30', condition: '满 ¥128 可用', code: 'TEA2026GIFT' },
                ],
              },
            },
          ],
        }),
      },
      {
        id: menuId,
        slug: '/menu',
        title: '招牌茶饮',
        isHome: false,
        canvasPosition: { x: 1436, y: 0 },
        document: createEmptyPageDocument({
          title: '招牌茶单与伴手礼',
          theme,
          blocks: [
            makeNav('nav-tea-menu'),
            {
              id: 'products-tea',
              type: 'ProductShowcase',
              props: {
                visibility: 'all',
                title: '本季人气招牌茶饮',
                subtitle: '每日现萃原叶，限量供应',
                products: [
                  {
                    name: '白桃乌龙鲜奶茶',
                    subtitle: '高山冻顶乌龙配鲜牛乳，轻盈回甘',
                    price: '¥19',
                    originalPrice: '¥24',
                    tag: 'TOP 1',
                    imageUrl: 'art://botanical-tea',
                    buyButtonText: '到店预约',
                    buyUrl: buildPageLinkUrl(salonId),
                  },
                  {
                    name: '明前龙井冷萃瓶',
                    subtitle: '12 小时低温慢萃，清香鲜爽',
                    price: '¥26',
                    originalPrice: '¥32',
                    tag: '限定',
                    imageUrl: 'art://gift-box',
                    buyButtonText: '到店预约',
                    buyUrl: buildPageLinkUrl(salonId),
                  },
                ],
              },
            },
          ],
        }),
      },
      {
        id: salonId,
        slug: '/salon',
        title: '沙龙预约',
        isHome: false,
        canvasPosition: { x: 2872, y: 0 },
        document: createEmptyPageDocument({
          title: '线下品鉴茶席预约',
          theme,
          blocks: [
            makeNav('nav-tea-salon'),
            {
              id: 'lead-tea',
              type: 'LeadForm',
              props: {
                visibility: 'all',
                title: '预约周末茶艺师专场品鉴',
                subtitle: '每场限额 20 席，到店即赠明前冷萃随行瓶。',
                submitText: '锁定茶席名额',
                successMessage: '茶席名额已为您预留，期待周末雅聚！',
              },
            },
          ],
        }),
      },
    ],
  });
}

const BUILTIN_MARKETPLACE_TEMPLATES: MarketplaceTemplateItem[] = [
  {
    id: 'mkt-tpl-saas-4p',
    kind: 'template',
    title: 'AI SaaS 企业官网（4 页完整版）',
    category: 'saas',
    description: '暗黑精密科技风，含产品首页、核心能力、定价方案与 1v1 预约演示 4 页全互联站点。',
    author: 'Brickloom Official',
    tags: ['SaaS', 'B2B', '4页官网', '暗黑科技'],
    installs: 2150,
    pageCount: 4,
    seedHex: '#3B82F6',
    featured: true,
    site: buildCommunitySaasSite(),
  },
  {
    id: 'mkt-tpl-tea-3p',
    kind: 'template',
    title: '东方茶室开业专题站（3 页）',
    category: 'retail',
    description: '雅致东方绿调，覆盖开业领券主会场、招牌茶单与线下茶席预约闭环。',
    author: 'Brickloom Official',
    tags: ['新消费', '茶饮', '3页活动', '线下预约'],
    installs: 1640,
    pageCount: 3,
    seedHex: '#1F5C4A',
    featured: true,
    site: buildCommunityTeaSite(),
  },
];

const MARKETPLACE_NAMESPACE = 'marketplace_items';

const publishMarketplaceSchema = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('brick'),
    title: z.string().min(2).max(40),
    description: z.string().min(4).max(160),
    author: z.string().min(1).max(32).default('Team Contributor'),
    tags: z.array(z.string().max(16)).max(6).default([]),
    spec: CustomBrickSpecSchema,
  }),
  z.object({
    kind: z.literal('template'),
    title: z.string().min(2).max(40),
    category: z.string().min(1).max(24).default('campaign'),
    description: z.string().min(4).max(160),
    author: z.string().min(1).max(32).default('Team Contributor'),
    tags: z.array(z.string().max(16)).max(6).default([]),
    site: SiteDocumentSchema,
  }),
]);

export const marketplaceRoutes = new Hono();

marketplaceRoutes.get('/marketplace/items', async (c) => {
  const kindFilter = (c.req.query('kind') ?? 'all').toLowerCase();
  const query = (c.req.query('q') ?? '').trim().toLowerCase();
  const tenantId = normalizeTenantId(c.req.header('x-brick-tenant'));

  const customRecords = await getStorageAdapter()
    .list<MarketplaceItem>(MARKETPLACE_NAMESPACE, tenantId)
    .catch(() => []);

  const allItems: MarketplaceItem[] = [
    ...customRecords.map((r) => r.value),
    ...BUILTIN_MARKETPLACE_BRICKS,
    ...BUILTIN_MARKETPLACE_TEMPLATES,
  ];

  const filtered = allItems.filter((item) => {
    if (kindFilter === 'brick' && item.kind !== 'brick') return false;
    if (kindFilter === 'template' && item.kind !== 'template') return false;
    if (!query) return true;
    const haystack = `${item.title} ${item.description} ${item.category} ${item.author} ${item.tags.join(' ')}`.toLowerCase();
    return haystack.includes(query);
  });

  return c.json({
    items: filtered,
    counts: {
      all: allItems.length,
      bricks: allItems.filter((i) => i.kind === 'brick').length,
      templates: allItems.filter((i) => i.kind === 'template').length,
    },
  });
});

marketplaceRoutes.post('/marketplace/install-brick', async (c) => {
  const raw = await c.req.json().catch(() => null);
  const itemId = typeof raw?.itemId === 'string' ? raw.itemId.trim() : '';
  if (!itemId) {
    return c.json({ error: '请提供要安装的社区积木 itemId' }, 400);
  }
  const tenantId = normalizeTenantId(c.req.header('x-brick-tenant'));
  const customRecords = await getStorageAdapter()
    .list<MarketplaceItem>(MARKETPLACE_NAMESPACE, tenantId)
    .catch(() => []);
  const found = [...customRecords.map((r) => r.value), ...BUILTIN_MARKETPLACE_BRICKS].find(
    (i): i is MarketplaceBrickItem => i.kind === 'brick' && i.id === itemId,
  );
  if (!found) {
    return c.json({ error: `未找到社区积木 ${itemId}` }, 404);
  }

  const now = new Date().toISOString();
  const toSave: CustomBrickSpec = {
    ...found.spec,
    updatedAt: now,
  };
  const items = await saveCustomBrick(toSave);
  return c.json({ installed: toSave, items });
});

marketplaceRoutes.post('/marketplace/publish', async (c) => {
  const raw = await c.req.json().catch(() => null);
  const parsed = publishMarketplaceSchema.safeParse(raw);
  if (!parsed.success) {
    return c.json({ error: '社区发布参数校验失败', issues: parsed.error.issues }, 400);
  }
  const tenantId = normalizeTenantId(c.req.header('x-brick-tenant'));
  const id = `community_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;

  let item: MarketplaceItem;
  if (parsed.data.kind === 'brick') {
    item = {
      id,
      kind: 'brick',
      name: parsed.data.spec.name,
      title: parsed.data.title,
      category: parsed.data.spec.category,
      description: parsed.data.description,
      author: parsed.data.author,
      tags: parsed.data.tags,
      installs: 1,
      spec: parsed.data.spec,
    };
  } else {
    const site = normalizeSiteDocument(parsed.data.site);
    item = {
      id,
      kind: 'template',
      title: parsed.data.title,
      category: parsed.data.category,
      description: parsed.data.description,
      author: parsed.data.author,
      tags: parsed.data.tags,
      installs: 1,
      pageCount: site.pages.length,
      seedHex: site.sharedTheme.seedHex,
      site,
    };
  }

  await getStorageAdapter().set(MARKETPLACE_NAMESPACE, id, item, tenantId);
  return c.json({ published: item });
});
