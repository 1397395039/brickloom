import { describe, expect, it } from 'vitest';
import {
  buildPageLinkUrl,
  createEmptyPageDocument,
  createEmptySitePage,
  SiteDocumentSchema,
} from '@brick/spec';
import { createStarterCampaignDocument } from '../../canvas/storage.js';
import { buildStandaloneHtmlString } from '../exporters.js';

describe('Standalone HTML Exporter (P0-1)', () => {
  it('exports an offline-safe HTML page with zero localhost URLs, brand CSS vars, SectionSplit slots, and API runtime', () => {
    const doc = createStarterCampaignDocument();
    doc.blocks.splice(2, 0, {
      id: 'split-test-1',
      type: 'SectionSplit',
      props: {
        visibility: 'all',
        ratio: '60-40',
        gapPx: 24,
        leftSlot: [
          {
            id: 'nested-faq-1',
            type: 'FaqAccordion',
            props: {
              visibility: 'all',
              title: '嵌套双栏问答',
              subtitle: '位于左栏',
              faqs: [{ question: '支持嵌套导出吗？', answer: '完全支持' }],
            },
          },
        ],
      },
    });
    doc.zones = {
      'split-test-1:rightSlot': [
        {
          id: 'nested-review-1',
          type: 'MarqueeReviews',
          props: {
            visibility: 'all',
            title: '右栏买家评价',
            subtitle: '来自 zones',
            reviews: [{ author: '林女士', role: '会员', content: '离线打开也很清晰' }],
          },
        },
      ],
    };

    const html = buildStandaloneHtmlString(doc);
    expect(html).toContain('<!doctype html>');
    expect(html).toContain('--brick-primary:');
    expect(html).toContain(doc.title);
    expect(html).toContain('data-brick-form');
    expect(html).toContain('data-claim-code');
    expect(html).toContain('嵌套双栏问答');
    expect(html).toContain('右栏买家评价');
    expect(html).toContain('data:image/svg+xml');
    expect(html).not.toContain('http://localhost');
    expect(html).not.toContain('http://127.0.0.1');
  });

  it('exports multi-page SiteDocument with page containers, SiteNavbar, and offline Hash router', () => {
    const homeDoc = createStarterCampaignDocument();
    const detailDoc = createEmptyPageDocument({
      title: '商品详情页',
      theme: homeDoc.theme,
      blocks: [
        {
          id: 'nav-detail',
          type: 'SiteNavbar',
          props: {
            visibility: 'all',
            brandText: homeDoc.theme.brandName,
            links: [
              { label: '首页', linkUrl: buildPageLinkUrl('page_home') },
              { label: '详情', linkUrl: buildPageLinkUrl('page_detail') },
            ],
            ctaText: '返回首页',
            ctaUrl: buildPageLinkUrl('page_home'),
            sticky: true,
          },
        },
      ],
    });
    const site = SiteDocumentSchema.parse({
      version: '2.0',
      name: '多页测试站点',
      homePageId: 'page_home',
      sharedTheme: homeDoc.theme,
      sharedAssets: [],
      pages: [
        createEmptySitePage({ id: 'page_home', slug: '/', title: '首页', isHome: true, document: homeDoc }),
        createEmptySitePage({
          id: 'page_detail',
          slug: '/detail',
          title: '详情页',
          isHome: false,
          document: detailDoc,
        }),
      ],
    });

    const html = buildStandaloneHtmlString(site);
    expect(html).toContain('data-brick-page-id="page_home"');
    expect(html).toContain('data-brick-page-id="page_detail"');
    expect(html).toContain('data-brick-page-slug="/detail"');
    expect(html).toContain('brick-navbar');
    expect(html).toContain('hashchange');
    expect(html).not.toContain('http://localhost');
  });
});
