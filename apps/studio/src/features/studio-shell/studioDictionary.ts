import type { Dictionary } from '@puckeditor/core';
import type { StudioLocale } from '../../i18n/index.js';

/**
 * 100% localized Chinese UI dictionary for @puckeditor/core v0.24.
 * Removes every English leftover ("Blocks", "Outline", "Page", "Collapse ...", "65% (Auto)").
 */
export const STUDIO_DICTIONARY: Dictionary = {
  'header-publish': '发布上线',
  'header-undo': '撤销',
  'header-redo': '重做',
  'header-toggle-leftsidebar': '显示或隐藏左侧导航栏',
  'header-toggle-rightsidebar': '显示或隐藏右侧检查器',
  'header-toggle-menubar': '切换菜单栏',
  'action-selectparent': '选中父级',
  'action-drag': '拖拽排序',
  'action-duplicate': '复制区块',
  'action-delete': '删除区块',
  'label-page': '页面设置',
  'label-component': '组件',
  'outline-empty': '画布暂无区块，从左侧拖入或点击添加',
  'outline-item-collapse': '收起子项',
  'outline-item-expand': '展开子项',
  'outline-header-title': '页面图层',
  'outline-header-collapseall': '全部收起',
  'outline-item-duplicate': '复制',
  'outline-item-delete': '删除',
  'drawer-category-collapse': '收起 {title}',
  'drawer-category-expand': '展开 {title}',
  'drawer-category-other': '其他积木',
  'canvas-noconfig': '未找到 {type} 组件配置',
  'field-readonly': '只读',
  'field-arrayitem-summary': '条目 #{index}',
  'field-arrayitem-duplicate': '复制条目',
  'field-arrayitem-delete': '删除条目',
  'field-external-selectdata': '选择数据',
  'field-external-search': '搜索',
  'field-external-togglefilters': '切换筛选',
  'field-external-item': '外部数据项',
  'field-external-result-singular': '{count} 条结果',
  'field-external-result-plural': '{count} 条结果',
  'viewport-zoom-in': '放大画布',
  'viewport-zoom-out': '缩小画布',
  'viewport-zoom-auto': '{zoom}% 自动',
  'viewport-toggle-menu': '切换视口菜单',
  'viewport-switch': '切换至 {label}',
  'viewport-switch-default': '切换视口',
  'plugin-blocks': '积木',
  'plugin-outline': '大纲',
  'plugin-fields': '属性',
  'plugin-components': '积木库',
  'layout-maximize': '展开面板',
  'layout-minimize': '收起面板',
  'loader-loading': '加载中…',
};

export const STUDIO_DICTIONARY_EN: Dictionary = {
  'header-publish': 'Publish',
  'header-undo': 'Undo',
  'header-redo': 'Redo',
  'header-toggle-leftsidebar': 'Toggle left sidebar',
  'header-toggle-rightsidebar': 'Toggle right inspector',
  'header-toggle-menubar': 'Toggle menu bar',
  'action-selectparent': 'Select parent',
  'action-drag': 'Drag to reorder',
  'action-duplicate': 'Duplicate block',
  'action-delete': 'Delete block',
  'label-page': 'Page Settings',
  'label-component': 'Block',
  'outline-empty': 'No blocks yet — drag or click a brick from the left panel',
  'outline-item-collapse': 'Collapse children',
  'outline-item-expand': 'Expand children',
  'outline-header-title': 'Layers',
  'outline-header-collapseall': 'Collapse all',
  'outline-item-duplicate': 'Duplicate',
  'outline-item-delete': 'Delete',
  'drawer-category-collapse': 'Collapse {title}',
  'drawer-category-expand': 'Expand {title}',
  'drawer-category-other': 'Other Bricks',
  'canvas-noconfig': 'Missing configuration for {type}',
  'field-readonly': 'Read-only',
  'field-arrayitem-summary': 'Item #{index}',
  'field-arrayitem-duplicate': 'Duplicate item',
  'field-arrayitem-delete': 'Delete item',
  'field-external-selectdata': 'Select data',
  'field-external-search': 'Search',
  'field-external-togglefilters': 'Toggle filters',
  'field-external-item': 'External item',
  'field-external-result-singular': '{count} result',
  'field-external-result-plural': '{count} results',
  'viewport-zoom-in': 'Zoom in',
  'viewport-zoom-out': 'Zoom out',
  'viewport-zoom-auto': '{zoom}% Auto',
  'viewport-toggle-menu': 'Toggle viewport menu',
  'viewport-switch': 'Switch to {label}',
  'viewport-switch-default': 'Switch viewport',
  'plugin-blocks': 'Bricks',
  'plugin-outline': 'Outline',
  'plugin-fields': 'Props',
  'plugin-components': 'Library',
  'layout-maximize': 'Expand panel',
  'layout-minimize': 'Collapse panel',
  'loader-loading': 'Loading…',
};

export function getStudioDictionary(locale: StudioLocale): Dictionary {
  return locale === 'en-US' ? STUDIO_DICTIONARY_EN : STUDIO_DICTIONARY;
}

export type BrickIconKey =
  | 'navbar'
  | 'hero'
  | 'countdown'
  | 'coupon'
  | 'product'
  | 'pricing'
  | 'bento'
  | 'reviews'
  | 'form'
  | 'sticky'
  | 'faq'
  | 'split'
  | 'custom'
  | 'code';

export interface BrickVisualMeta {
  iconKey: BrickIconKey;
  summary: string;
  tintBg: string;
  tintColor: string;
  filterGroup: 'custom' | 'promo' | 'commerce' | 'conversion' | 'layout';
}

export const BRICK_VISUAL_META: Record<string, BrickVisualMeta> = {
  SiteNavbar: {
    iconKey: 'navbar',
    summary: '顶部多页路由导航栏、品牌标识与行动按钮',
    tintBg: 'rgba(0, 113, 227, 0.12)',
    tintColor: '#0071E3',
    filterGroup: 'layout',
  },
  HeroPromo: {
    iconKey: 'hero',
    summary: '品牌主视觉、核心标题与双转化按钮',
    tintBg: 'rgba(0, 113, 227, 0.1)',
    tintColor: '#0071E3',
    filterGroup: 'promo',
  },
  CountdownBar: {
    iconKey: 'countdown',
    summary: '顶部紧迫感倒计时与活动直达入口',
    tintBg: 'rgba(255, 149, 0, 0.12)',
    tintColor: '#C96A00',
    filterGroup: 'promo',
  },
  CouponStrip: {
    iconKey: 'coupon',
    summary: '满减神券展示与一键复制核销码',
    tintBg: 'rgba(255, 59, 48, 0.1)',
    tintColor: '#D70015',
    filterGroup: 'promo',
  },
  ProductShowcase: {
    iconKey: 'product',
    summary: '爆款商品多列橱窗与促销价格对比',
    tintBg: 'rgba(88, 86, 214, 0.1)',
    tintColor: '#5856D6',
    filterGroup: 'commerce',
  },
  PricingTiers: {
    iconKey: 'pricing',
    summary: '多档套餐权益对比与主推高亮卡',
    tintBg: 'rgba(88, 86, 214, 0.1)',
    tintColor: '#5856D6',
    filterGroup: 'commerce',
  },
  FeatureBento: {
    iconKey: 'bento',
    summary: '苹果风 Bento 网格卖点与核心数据',
    tintBg: 'rgba(52, 199, 89, 0.12)',
    tintColor: '#1B7F3A',
    filterGroup: 'commerce',
  },
  MarqueeReviews: {
    iconKey: 'reviews',
    summary: '买家真实好评跑马灯与评分背书',
    tintBg: 'rgba(52, 199, 89, 0.12)',
    tintColor: '#1B7F3A',
    filterGroup: 'commerce',
  },
  LeadForm: {
    iconKey: 'form',
    summary: '预约留资收集与飞书/企微 Webhook',
    tintBg: 'rgba(175, 82, 222, 0.11)',
    tintColor: '#8944AB',
    filterGroup: 'conversion',
  },
  StickyBottomCta: {
    iconKey: 'sticky',
    summary: '移动端吸底价格条与立即抢购浮层',
    tintBg: 'rgba(175, 82, 222, 0.11)',
    tintColor: '#8944AB',
    filterGroup: 'conversion',
  },
  FaqAccordion: {
    iconKey: 'faq',
    summary: '活动规则与售后常见问答折叠面板',
    tintBg: 'rgba(110, 110, 115, 0.1)',
    tintColor: '#515154',
    filterGroup: 'layout',
  },
  SectionSplit: {
    iconKey: 'split',
    summary: '双栏自由嵌套容器，支持拖入任意积木',
    tintBg: 'rgba(110, 110, 115, 0.1)',
    tintColor: '#515154',
    filterGroup: 'layout',
  },
};
