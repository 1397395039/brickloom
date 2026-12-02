import { describe, expect, it } from 'vitest';
import {
  buildPrototypeEdgePath,
  computePreciseRouteEndpoints,
  hitTestCanvasDropTarget,
  type PageAnchorSnapshot,
} from '../routeAnchors.js';

const HOME_SNAPSHOT: PageAnchorSnapshot = {
  pageId: 'page_home',
  frameOffsetY: 40,
  artboardWidth: 1280,
  artboardHeight: 1400,
  blocks: [
    {
      pageId: 'page_home',
      blockId: 'hero-1',
      blockType: 'HeroPromo',
      label: 'Hero 首屏',
      x: 0,
      y: 64,
      width: 1280,
      height: 520,
    },
    {
      pageId: 'page_home',
      blockId: 'lead-1',
      blockType: 'LeadForm',
      label: '预约表单',
      x: 0,
      y: 620,
      width: 1280,
      height: 420,
    },
  ],
  links: [
    {
      pageId: 'page_home',
      blockId: 'hero-1',
      fieldPath: 'ctaUrl',
      label: '立即探索',
      href: '#/detail?block=prod-1',
      x: 120,
      y: 340,
      width: 180,
      height: 48,
    },
  ],
};

const DETAIL_SNAPSHOT: PageAnchorSnapshot = {
  pageId: 'page_detail',
  frameOffsetY: 40,
  artboardWidth: 1280,
  artboardHeight: 1200,
  blocks: [
    {
      pageId: 'page_detail',
      blockId: 'prod-1',
      blockType: 'ProductShowcase',
      label: '核心商品橱窗',
      x: 0,
      y: 120,
      width: 1280,
      height: 480,
    },
  ],
  links: [],
};

describe('routeAnchors geometry, path builder, and drag drop hit-testing', () => {
  it('computes precise left-to-right and right-to-left button-to-module endpoints', () => {
    const ltr = computePreciseRouteEndpoints({
      edge: {
        sourcePageId: 'page_home',
        targetPageId: 'page_detail',
        targetBlockId: 'prod-1',
        blockId: 'hero-1',
        fieldPath: 'ctaUrl',
      },
      sourcePagePos: { x: 0, y: 0 },
      targetPagePos: { x: 1460, y: 0 },
      sourceWidth: 1280,
      targetWidth: 1280,
      sourceSnapshot: HOME_SNAPSHOT,
      targetSnapshot: DETAIL_SNAPSHOT,
    });

    expect(ltr.hasPreciseSource).toBe(true);
    expect(ltr.hasPreciseTarget).toBe(true);
    expect(ltr.sourceSide).toBe('right');
    expect(ltr.targetSide).toBe('left');
    // Button right edge = 0 + 120 + 180 = 300; Y = 40 + 340 + 24 = 404
    expect(ltr.sourceX).toBe(300);
    expect(ltr.sourceY).toBe(404);
    // Target block left edge = 1460 + 0 = 1460; Y = 40 + 120 + min(240, 160) = 320
    expect(ltr.targetX).toBe(1460);
    expect(ltr.targetY).toBe(320);

    // Reversed layout (target is placed to the left of source)
    const rtl = computePreciseRouteEndpoints({
      edge: {
        sourcePageId: 'page_home',
        targetPageId: 'page_detail',
        targetBlockId: 'prod-1',
        blockId: 'hero-1',
        fieldPath: 'ctaUrl',
      },
      sourcePagePos: { x: 1460, y: 0 },
      targetPagePos: { x: 0, y: 0 },
      sourceWidth: 1280,
      targetWidth: 1280,
      sourceSnapshot: HOME_SNAPSHOT,
      targetSnapshot: DETAIL_SNAPSHOT,
    });

    expect(rtl.sourceSide).toBe('left');
    expect(rtl.targetSide).toBe('right');
    expect(rtl.sourceX).toBe(1460 + 120);
    expect(rtl.targetX).toBe(1280);
  });

  it('falls back cleanly to artboard edge for whole-page jumps and right loop for same-page module routes', () => {
    const wholePage = computePreciseRouteEndpoints({
      edge: {
        sourcePageId: 'page_home',
        targetPageId: 'page_detail',
        blockId: 'hero-1',
        fieldPath: 'ctaUrl',
      },
      sourcePagePos: { x: 0, y: 0 },
      targetPagePos: { x: 1460, y: 100 },
      sourceWidth: 1280,
      targetWidth: 1280,
      sourceSnapshot: HOME_SNAPSHOT,
      targetSnapshot: DETAIL_SNAPSHOT,
    });
    expect(wholePage.hasPreciseSource).toBe(true);
    expect(wholePage.hasPreciseTarget).toBe(false);
    expect(wholePage.targetX).toBe(1460);
    expect(wholePage.targetY).toBe(100 + 40 + 54);

    const samePage = computePreciseRouteEndpoints({
      edge: {
        sourcePageId: 'page_home',
        targetPageId: 'page_home',
        targetBlockId: 'lead-1',
        samePage: true,
        blockId: 'hero-1',
        fieldPath: 'ctaUrl',
      },
      sourcePagePos: { x: 0, y: 0 },
      targetPagePos: { x: 0, y: 0 },
      sourceWidth: 1280,
      targetWidth: 1280,
      sourceSnapshot: HOME_SNAPSHOT,
      targetSnapshot: HOME_SNAPSHOT,
    });
    expect(samePage.isSamePage).toBe(true);
    expect(samePage.sourceSide).toBe('right');
    expect(samePage.targetSide).toBe('right');
    expect(samePage.targetX).toBe(1280);
    expect(samePage.targetY).toBe(40 + 620 + 160);

    const loopPath = buildPrototypeEdgePath(samePage);
    expect(loopPath.path).toMatch(/^M .+ C .+/);
    expect(loopPath.labelX).toBeGreaterThan(1280);
    expect(Number.isFinite(loopPath.labelY)).toBe(true);

    const crossPath = buildPrototypeEdgePath(wholePage);
    expect(crossPath.path).toMatch(/^M .+ C .+/);
    expect(Number.isFinite(crossPath.labelX)).toBe(true);
  });

  it('hit-tests artboard headers, cross-page modules, same-page modules, and rejects source self-block', () => {
    const pages = [
      { id: 'page_home', title: '首页' },
      { id: 'page_detail', title: '商品详情' },
    ];
    const pagePositions = {
      page_home: { x: 0, y: 0 },
      page_detail: { x: 1460, y: 0 },
    };
    const snapshotsByPageId = {
      page_home: HOME_SNAPSHOT,
      page_detail: DETAIL_SNAPSHOT,
    };

    // Hovering target page title bar -> whole page
    const headerHit = hitTestCanvasDropTarget({
      flowPoint: { x: 1700, y: 20 },
      pages,
      pagePositions,
      snapshotsByPageId,
      sourcePageId: 'page_home',
      sourceBlockId: 'hero-1',
      defaultArtboardWidth: 1280,
    });
    expect(headerHit?.kind).toBe('page');
    expect(headerHit?.pageId).toBe('page_detail');

    // Hovering specific block on target page -> cross-page module
    const moduleHit = hitTestCanvasDropTarget({
      flowPoint: { x: 1800, y: 260 },
      pages,
      pagePositions,
      snapshotsByPageId,
      sourcePageId: 'page_home',
      sourceBlockId: 'hero-1',
      defaultArtboardWidth: 1280,
    });
    expect(moduleHit).toMatchObject({
      kind: 'block',
      pageId: 'page_detail',
      blockId: 'prod-1',
      samePage: false,
    });

    // Hovering another module on same page -> same-page module
    const samePageHit = hitTestCanvasDropTarget({
      flowPoint: { x: 400, y: 800 },
      pages,
      pagePositions,
      snapshotsByPageId,
      sourcePageId: 'page_home',
      sourceBlockId: 'hero-1',
      defaultArtboardWidth: 1280,
    });
    expect(samePageHit).toMatchObject({
      kind: 'block',
      pageId: 'page_home',
      blockId: 'lead-1',
      samePage: true,
    });

    // Hovering the source block itself -> rejected (null)
    const selfHit = hitTestCanvasDropTarget({
      flowPoint: { x: 400, y: 200 },
      pages,
      pagePositions,
      snapshotsByPageId,
      sourcePageId: 'page_home',
      sourceBlockId: 'hero-1',
      defaultArtboardWidth: 1280,
    });
    expect(selfHit).toBeNull();

    // Hovering empty canvas -> null
    const emptyHit = hitTestCanvasDropTarget({
      flowPoint: { x: 1380, y: 500 },
      pages,
      pagePositions,
      snapshotsByPageId,
      sourcePageId: 'page_home',
      sourceBlockId: 'hero-1',
      defaultArtboardWidth: 1280,
    });
    expect(emptyHit).toBeNull();
  });
});
