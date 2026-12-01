import { z } from 'zod';
import { baseBrickPropsSchema, type BrickCatalogEntry } from '@brick/spec';

export const navLinkItemSchema = z.object({
  label: z.string().min(1).max(16).describe('导航项显示文字，建议 2-6 字'),
  linkUrl: z.string().default('/').describe('跳转目标（支持站内页面 page://<id>、页内锚点 #section 或外链）'),
});

export const siteNavbarSchema = baseBrickPropsSchema.extend({
  brandText: z.string().max(24).default('').describe('导航栏品牌名（留空自动使用全局品牌名称）'),
  links: z
    .array(navLinkItemSchema)
    .min(1)
    .max(6)
    .default([
      { label: '首页', linkUrl: '/' },
      { label: '精选商品', linkUrl: '#products' },
      { label: '核心亮点', linkUrl: '#features' },
      { label: '常见问题', linkUrl: '#faq' },
    ])
    .describe('顶部页面导航链接列表'),
  ctaText: z.string().max(14).default('立即预约').describe('右侧行动按钮文案（留空隐藏）'),
  ctaUrl: z.string().default('#lead-form').describe('右侧行动按钮跳转目标'),
  sticky: z.boolean().default(true).describe('是否吸顶固定在页面顶部'),
});

export type SiteNavbarProps = z.infer<typeof siteNavbarSchema>;

export const siteNavbarCatalogEntry: BrickCatalogEntry<typeof siteNavbarSchema> = {
  meta: {
    name: 'SiteNavbar',
    label: '顶部多页导航栏',
    category: 'navigation',
    description: '多页面应用与品牌官网顶部导航栏，自带品牌 Logo、跨页路由链接、行动按钮与 H5 折叠菜单',
    tags: ['导航', '导航栏', '顶栏', '多页', '路由', '菜单', 'navbar', 'header'],
    supportedViewports: ['h5', 'pc'],
    maxPerPage: 1,
    isConversionBlock: false,
  },
  propsSchema: siteNavbarSchema,
  defaultProps: {
    visibility: 'all',
    brandText: '',
    links: [
      { label: '首页', linkUrl: '/' },
      { label: '精选商品', linkUrl: '#products' },
      { label: '核心亮点', linkUrl: '#features' },
      { label: '常见问题', linkUrl: '#faq' },
    ],
    ctaText: '立即体验',
    ctaUrl: '#lead-form',
    sticky: true,
  },
  fieldHints: {
    brandText: { label: '导航品牌名（留空跟随主题）' },
    links: { label: '导航菜单项' },
    ctaText: { label: '右侧按钮文案' },
    ctaUrl: { label: '右侧按钮跳转', widget: 'url' },
    sticky: { label: '吸顶固定' },
  },
};
