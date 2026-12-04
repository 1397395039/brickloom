import { describe, expect, it } from 'vitest';
import {
  buildPageLinkUrl,
  createDefaultPageApiConfig,
  createEmptyPageDocument,
  createEmptySitePage,
  extractSiteRouteEdges,
  generateSafeThemeFromSeed,
  SiteDocumentSchema,
} from '@brick/spec';
import { STUDIO_MESSAGES, translateStudioMessage } from '../../../i18n/index.js';
import { buildStandaloneHtmlString } from '../../exporter/exporters.js';
import { CAMPAIGN_TEMPLATES, sanitizeCanvasLayout } from '../../projects/projectStore.js';
import { getStudioDictionary } from '../../studio-shell/studioDictionary.js';
import {
  ARTBOARD_MAX_WIDTH,
  ARTBOARD_MIN_WIDTH,
  clampArtboardWidth,
  resolveEffectiveArtboardWidth,
} from '../canvasStore.js';
import { useSiteHistoryStore } from '../siteHistory.js';

function makeSite(name: string) {
  const theme = generateSafeThemeFromSeed({ brandName: name, preset: 'minimal-editorial', seedHex: '#0071E3' });
  const home = createEmptyPageDocument({
    title: `${name} 首页`,
    theme,
    blocks: [],
  });
  return SiteDocumentSchema.parse({
    version: '2.0',
    name,
    homePageId: 'page_home',
    sharedTheme: theme,
    sharedAssets: [],
    pages: [
      createEmptySitePage({ id: 'page_home', slug: '/', title: '首页', isHome: true, document: home }),
    ],
  });
}

describe('Studio Waves 1-3 Core Modules', () => {
  it('supports multi-step site-level undo/redo and coalescing in useSiteHistoryStore', () => {
    const store = useSiteHistoryStore.getState();
    const s0 = makeSite('Step 0');
    const s1 = makeSite('Step 1');
    const s2 = makeSite('Step 2');

    store.reset(s0, 'page_home', '初始化');
    expect(useSiteHistoryStore.getState().canUndo).toBe(false);

    store.record(s1, 'page_home', { label: '新增子页', coalesce: false });
    store.record(s2, 'page_home', { label: '更新连线', coalesce: false });
    expect(useSiteHistoryStore.getState().canUndo).toBe(true);
    expect(useSiteHistoryStore.getState().canRedo).toBe(false);

    const undone1 = store.undo();
    expect(undone1?.site.name).toBe('Step 1');
    expect(useSiteHistoryStore.getState().canRedo).toBe(true);

    const undone2 = store.undo();
    expect(undone2?.site.name).toBe('Step 0');
    expect(useSiteHistoryStore.getState().canUndo).toBe(false);

    const redone1 = store.redo();
    expect(redone1?.site.name).toBe('Step 1');
  });

  it('maintains 100% key parity between zh-CN and en-US Studio i18n bundles and Puck dictionaries', () => {
    const zhKeys = new Set(Object.keys(STUDIO_MESSAGES['zh-CN']));
    const enKeys = new Set(Object.keys(STUDIO_MESSAGES['en-US']));
    expect(enKeys).toEqual(zhKeys);

    expect(translateStudioMessage('zh-CN', 'publish')).toBe('发布上线');
    expect(translateStudioMessage('en-US', 'publish')).toBe('Publish');

    const zhDict = getStudioDictionary('zh-CN');
    const enDict = getStudioDictionary('en-US');
    expect(new Set(Object.keys(enDict))).toEqual(new Set(Object.keys(zhDict)));
    expect(enDict['header-publish']).toBe('Publish');
  });

  it('clamps and sanitizes stepless artboard customWidth between 320px and 1920px', () => {
    expect(clampArtboardWidth(120)).toBe(ARTBOARD_MIN_WIDTH);
    expect(clampArtboardWidth(2400)).toBe(ARTBOARD_MAX_WIDTH);
    expect(clampArtboardWidth(912.6)).toBe(913);

    expect(resolveEffectiveArtboardWidth('pc', null)).toBe(1280);
    expect(resolveEffectiveArtboardWidth('pc', 960)).toBe(960);

    const sanitized = sanitizeCanvasLayout({
      viewportPreset: 'pc',
      customWidth: 1024,
      dualArtboard: false,
      positions: { primary: { x: 10, y: 20 }, companion: null },
    });
    expect(sanitized?.customWidth).toBe(1024);

    const outOfRange = sanitizeCanvasLayout({
      viewportPreset: 'h5',
      customWidth: 9999,
      dualArtboard: false,
      positions: { primary: { x: 0, y: 0 }, companion: null },
    });
    expect(outOfRange?.customWidth).toBeUndefined();
  });

  it('provides 3 built-in multi-page starter templates with zero dead route edges', () => {
    const multiPageTemplates = CAMPAIGN_TEMPLATES.filter((t) => typeof t.buildSite === 'function');
    expect(multiPageTemplates.length).toBeGreaterThanOrEqual(3);

    for (const tpl of multiPageTemplates) {
      const site = tpl.buildSite!();
      expect(site.version).toBe('2.0');
      expect(site.pages.length).toBeGreaterThanOrEqual(3);
      const validIds = new Set(site.pages.map((p) => p.id));
      const edges = extractSiteRouteEdges(site);
      expect(edges.length).toBeGreaterThan(0);
      for (const edge of edges) {
        expect(validIds.has(edge.targetPageId)).toBe(true);
      }
    }
  });

  it('strips sensitive headers and webhookUrl in offline HTML export while supporting page://id#blockId', () => {
    const theme = generateSafeThemeFromSeed({ brandName: 'ExportCheck', preset: 'minimal-editorial', seedHex: '#0071E3' });
    const homeDoc = createEmptyPageDocument({
      title: '离线脱敏页',
      theme,
      dataSource: {
        ...createDefaultPageApiConfig(),
        enabled: true,
        endpoint: 'https://api.example.com/public',
        headers: [{ key: 'Authorization', value: 'Bearer SECRET_OFFLINE_HEADER' }],
      },
      blocks: [
        {
          id: 'hero-off',
          type: 'HeroPromo',
          props: {
            visibility: 'all',
            headline: '离线导出测试',
            subheadline: '验证敏感信息脱敏与模块跳转',
            imageUrl: 'art://promo-burst',
            ctaText: '跳到预约模块',
            ctaUrl: buildPageLinkUrl('page_detail', 'lead-off'),
            apiBinding: {
              enabled: true,
              url: 'https://api.example.com/item',
              method: 'GET',
              headers: [{ key: 'X-Secret', value: 'SECRET_BLOCK_HEADER' }],
              mappings: {},
            },
          },
        },
      ],
    });
    const detailDoc = createEmptyPageDocument({
      title: '预约页',
      theme,
      blocks: [
        {
          id: 'lead-off',
          type: 'LeadForm',
          props: {
            visibility: 'all',
            title: '预约留资',
            subtitle: '提交表单',
            submitText: '提交',
            webhookUrl: 'https://hooks.slack.com/services/SECRET_OFFLINE_WEBHOOK',
            successMessage: '收到',
          },
        },
      ],
    });

    const site = SiteDocumentSchema.parse({
      version: '2.0',
      name: '离线脱敏测试站',
      homePageId: 'page_home',
      sharedTheme: theme,
      sharedAssets: [],
      pages: [
        createEmptySitePage({ id: 'page_home', slug: '/', title: '首页', isHome: true, document: homeDoc }),
        createEmptySitePage({ id: 'page_detail', slug: '/detail', title: '预约页', isHome: false, document: detailDoc }),
      ],
    });

    const html = buildStandaloneHtmlString(site);
    expect(html).not.toContain('SECRET_OFFLINE_HEADER');
    expect(html).not.toContain('SECRET_BLOCK_HEADER');
    expect(html).not.toContain('SECRET_OFFLINE_WEBHOOK');
    expect(html).toContain('data-brick-id="lead-off"');
    expect(html).toContain('href="page://page_detail#lead-off"');
    expect(html).toContain('scrollToBlockOrTop');
    expect(html).toContain('parseBlockQuery');
  });
});
