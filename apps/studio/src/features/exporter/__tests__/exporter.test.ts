import { describe, expect, it } from 'vitest';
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
});
