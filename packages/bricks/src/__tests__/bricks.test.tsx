import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import {
  BrickBlockIdProvider,
  BrickLink,
  BrickNavigationProvider,
  CustomBrickRenderer,
} from '../index.js';
import type { CustomBrickLayout } from '@brick/spec';

describe('@brick/bricks runtime primitives & CustomBrickRenderer', () => {
  const samplePages = [
    { id: 'page_home', slug: '/', title: '首页', isHome: true },
    { id: 'page_pricing', slug: '/pricing', title: '定价方案', isHome: false },
  ] as const;

  it('renders BrickLink with resolved hash URLs, target block metadata, and safe external rel', () => {
    const html = renderToStaticMarkup(
      <BrickNavigationProvider value={{ activePageId: 'page_home', pages: samplePages, editMode: false }}>
        <BrickBlockIdProvider blockId="hero-main-1">
          <BrickLink href="page://page_pricing#pricing-tier-1" linkFieldPath="ctaUrl" data-brick-cta="true">
            查看定价
          </BrickLink>
          <BrickLink href="page://__back__" linkFieldPath="secondaryCtaUrl">
            返回上页
          </BrickLink>
          <BrickLink href="#lead-form" linkFieldPath="anchorUrl">
            去留资
          </BrickLink>
          <BrickLink href="https://example.com/promo" linkFieldPath="externalUrl">
            外部活动
          </BrickLink>
        </BrickBlockIdProvider>
      </BrickNavigationProvider>,
    );

    expect(html).toContain('href="#/pricing?block=pricing-tier-1"');
    expect(html).toContain('data-brick-link-kind="page"');
    expect(html).toContain('data-brick-link-field="ctaUrl"');
    expect(html).toContain('data-brick-block-id="hero-main-1"');
    expect(html).toContain('data-brick-page-target="page_pricing"');
    expect(html).toContain('data-brick-target-block="pricing-tier-1"');

    expect(html).toContain('href="#back"');
    expect(html).toContain('data-brick-link-kind="back"');

    expect(html).toContain('href="#lead-form"');
    expect(html).toContain('data-brick-link-kind="anchor"');
    expect(html).toContain('data-brick-target-block="lead-form"');

    expect(html).toContain('href="https://example.com/promo"');
    expect(html).toContain('target="_blank"');
    expect(html).toContain('rel="noopener noreferrer"');
  });

  it('renders BrickLink with CTA wiring attributes across all 4 CustomBrickRenderer layouts', () => {
    const layouts: CustomBrickLayout[] = [
      'editorial-banner',
      'stat-spotlight',
      'feature-strip',
      'media-split',
    ];

    for (const layout of layouts) {
      const html = renderToStaticMarkup(
        <BrickNavigationProvider value={{ activePageId: 'page_home', pages: samplePages, editMode: false }}>
          <BrickBlockIdProvider blockId={`custom-${layout}`}>
            <CustomBrickRenderer
              layout={layout}
              visibility="all"
              buttonBgColor=""
              buttonTextColor=""
              numberColor=""
              headline={`标题 ${layout}`}
              subheadline="副标题说明"
              badgeText="新品"
              metricValue="99.9%"
              metricLabel="可用率"
              imageUrl="art://studio-product"
              ctaText="立即了解"
              ctaUrl="page://page_pricing#tier-pro"
              mediaPosition="right"
              surfaceVariant="surface"
              items={[{ title: '卖点一', subtitle: '细节说明', meta: '01' }]}
            />
          </BrickBlockIdProvider>
        </BrickNavigationProvider>,
      );

      expect(html).toContain('data-brick-cta="true"');
      expect(html).toContain('data-brick-link-field="ctaUrl"');
      expect(html).toContain(`data-brick-block-id="custom-${layout}"`);
      expect(html).toContain('data-brick-page-target="page_pricing"');
      expect(html).toContain('data-brick-target-block="tier-pro"');
      expect(html).toContain('href="#/pricing?block=tier-pro"');
    }
  });
});
