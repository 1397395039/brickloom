import { describe, expect, it } from 'vitest';
import type { BrickNode } from '@brick/spec';
import {
  cloneBrickNodeWithFreshIds,
  computeArtboardTidyLayout,
  computeSnapAndAlignmentGuides,
} from '../artboardLayout.js';

describe('Canvas Artboard Layout, Alignment Guides & Cross-page Block Clone', () => {
  it('deep-clones a BrickNode with fresh unique IDs including nested SectionSplit slots', () => {
    const source: BrickNode = {
      id: 'split-orig',
      type: 'SectionSplit',
      props: {
        visibility: 'all',
        leftSlot: [{ id: 'hero-orig', type: 'HeroPromo', props: { id: 'hero-orig', headline: 'Hello' } }],
        rightSlot: [{ id: 'faq-orig', type: 'FaqAccordion', props: { id: 'faq-orig', title: 'FAQ' } }],
      },
    };

    const cloned = cloneBrickNodeWithFreshIds(source);
    expect(cloned.id).not.toBe(source.id);
    expect(cloned.props.id).toBe(cloned.id);

    const leftChild = (cloned.props.leftSlot as BrickNode[])[0]!;
    const rightChild = (cloned.props.rightSlot as BrickNode[])[0]!;
    expect(leftChild.id).not.toBe('hero-orig');
    expect(leftChild.props.id).toBe(leftChild.id);
    expect(rightChild.id).not.toBe('faq-orig');
    expect(source.id).toBe('split-orig');
  });

  it('computes horizontal and grid tidy layouts cleanly', () => {
    const pages = [{ id: 'p1' }, { id: 'p2' }, { id: 'p3' }, { id: 'p4' }];
    const horizontal = computeArtboardTidyLayout(pages, 'horizontal', 1280, undefined, 156);
    expect(horizontal.p1).toEqual({ x: 0, y: 0 });
    expect(horizontal.p2).toEqual({ x: 1436, y: 0 });
    expect(horizontal.p3).toEqual({ x: 2872, y: 0 });
    expect(horizontal.p4).toEqual({ x: 4308, y: 0 });

    const heights = new Map([
      ['p1', 900],
      ['p2', 1100],
      ['p3', 800],
      ['p4', 820],
    ]);
    const grid = computeArtboardTidyLayout(pages, 'grid', 1280, heights, 156);
    expect(grid.p1).toEqual({ x: 0, y: 0 });
    expect(grid.p2).toEqual({ x: 1436, y: 0 });
    // Second row starts after max(900, 1100) + 140 = 1240
    expect(grid.p3).toEqual({ x: 0, y: 1240 });
    expect(grid.p4).toEqual({ x: 1436, y: 1240 });
  });

  it('snaps dragged artboard within 8px and emits blue alignment guides', () => {
    const others = [
      { id: 'p1', x: 0, y: 0, width: 1280, height: 900 },
      { id: 'p2', x: 1500, y: 0, width: 1280, height: 900 },
    ];

    const close = computeSnapAndAlignmentGuides(
      'p2',
      { x: 1500, y: 5 },
      { width: 1280, height: 900 },
      others,
      8,
    );
    expect(close.snappedPos.y).toBe(0);
    expect(close.guides.some((g) => g.orientation === 'horizontal' && g.position === 0)).toBe(true);

    const far = computeSnapAndAlignmentGuides(
      'p2',
      { x: 1500, y: 30 },
      { width: 1280, height: 900 },
      others,
      8,
    );
    expect(far.snappedPos.y).toBe(30);
    expect(far.guides).toHaveLength(0);
  });
});
