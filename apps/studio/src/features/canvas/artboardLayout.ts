import type { BrickNode, SitePage } from '@brick/spec';

export interface ArtboardRect {
  id: string;
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface AlignmentGuide {
  orientation: 'vertical' | 'horizontal';
  position: number;
  start: number;
  end: number;
}

/**
 * Deep-clones a BrickNode and regenerates unique IDs for the block and any nested slot children
 * so cross-page copy/paste and duplication never produce colliding block IDs.
 */
export function cloneBrickNodeWithFreshIds(block: BrickNode): BrickNode {
  const cloned = structuredClone(block);
  const stamp = `${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
  const newId = `${cloned.type.toLowerCase()}-${stamp}`;

  const refreshNestedArray = (arr: unknown[]): unknown[] =>
    arr.map((item) => {
      if (item && typeof item === 'object' && 'type' in item && 'props' in item) {
        return cloneBrickNodeWithFreshIds(item as BrickNode);
      }
      return item;
    });

  const nextProps: Record<string, unknown> = { ...cloned.props, id: newId };
  if (Array.isArray(nextProps.leftSlot)) {
    nextProps.leftSlot = refreshNestedArray(nextProps.leftSlot);
  }
  if (Array.isArray(nextProps.rightSlot)) {
    nextProps.rightSlot = refreshNestedArray(nextProps.rightSlot);
  }

  return {
    ...cloned,
    id: newId,
    props: nextProps,
  };
}

/**
 * Computes tidy horizontal-flow or multi-column grid positions for all pages on the infinite canvas.
 */
export function computeArtboardTidyLayout(
  pages: readonly Pick<SitePage, 'id'>[],
  mode: 'horizontal' | 'grid',
  artboardWidth: number,
  heightsById?: ReadonlyMap<string, number>,
  gap = 156,
): Record<string, { x: number; y: number }> {
  const result: Record<string, { x: number; y: number }> = {};
  if (pages.length === 0) return result;

  if (mode === 'horizontal' || pages.length <= 2) {
    pages.forEach((p, idx) => {
      result[p.id] = {
        x: Math.round(idx * (artboardWidth + gap)),
        y: 0,
      };
    });
    return result;
  }

  const cols = Math.min(3, Math.max(2, Math.ceil(Math.sqrt(pages.length))));
  const rowGap = 140;
  let currentY = 0;

  for (let rowStart = 0; rowStart < pages.length; rowStart += cols) {
    const rowPages = pages.slice(rowStart, rowStart + cols);
    let maxRowHeight = 860;
    rowPages.forEach((p, colIdx) => {
      const h = heightsById?.get(p.id) ?? 860;
      if (h > maxRowHeight) maxRowHeight = h;
      result[p.id] = {
        x: Math.round(colIdx * (artboardWidth + gap)),
        y: Math.round(currentY),
      };
    });
    currentY += maxRowHeight + rowGap;
  }

  return result;
}

/**
 * Computes 8px magnetic snapping and blue alignment guide segments while dragging an artboard.
 */
export function computeSnapAndAlignmentGuides(
  draggedId: string,
  proposedPos: { x: number; y: number },
  draggedSize: { width: number; height: number },
  others: readonly ArtboardRect[],
  threshold = 8,
): { snappedPos: { x: number; y: number }; guides: AlignmentGuide[] } {
  const candidates = others.filter((o) => o.id !== draggedId);
  if (candidates.length === 0) {
    return { snappedPos: proposedPos, guides: [] };
  }

  let bestDx = Number.POSITIVE_INFINITY;
  let snappedX = proposedPos.x;
  let matchedXGuide: AlignmentGuide | null = null;

  let bestDy = Number.POSITIVE_INFINITY;
  let snappedY = proposedPos.y;
  let matchedYGuide: AlignmentGuide | null = null;

  const dragXAnchors = [
    { offset: 0, value: proposedPos.x },
    { offset: draggedSize.width / 2, value: proposedPos.x + draggedSize.width / 2 },
    { offset: draggedSize.width, value: proposedPos.x + draggedSize.width },
  ];
  const dragYAnchors = [
    { offset: 0, value: proposedPos.y },
    { offset: draggedSize.height / 2, value: proposedPos.y + draggedSize.height / 2 },
    { offset: draggedSize.height, value: proposedPos.y + draggedSize.height },
  ];

  for (const other of candidates) {
    const targetXs = [other.x, other.x + other.width / 2, other.x + other.width];
    for (const anchor of dragXAnchors) {
      for (const tx of targetXs) {
        const diff = tx - anchor.value;
        if (Math.abs(diff) <= threshold && Math.abs(diff) < Math.abs(bestDx)) {
          bestDx = diff;
          snappedX = Math.round(tx - anchor.offset);
          matchedXGuide = {
            orientation: 'vertical',
            position: tx,
            start: Math.min(proposedPos.y, other.y) - 48,
            end: Math.max(proposedPos.y + draggedSize.height, other.y + other.height) + 48,
          };
        }
      }
    }

    const targetYs = [other.y, other.y + other.height / 2, other.y + other.height];
    for (const anchor of dragYAnchors) {
      for (const ty of targetYs) {
        const diff = ty - anchor.value;
        if (Math.abs(diff) <= threshold && Math.abs(diff) < Math.abs(bestDy)) {
          bestDy = diff;
          snappedY = Math.round(ty - anchor.offset);
          matchedYGuide = {
            orientation: 'horizontal',
            position: ty,
            start: Math.min(proposedPos.x, other.x) - 48,
            end: Math.max(proposedPos.x + draggedSize.width, other.x + other.width) + 48,
          };
        }
      }
    }
  }

  const guides: AlignmentGuide[] = [];
  if (matchedXGuide) guides.push(matchedXGuide);
  if (matchedYGuide) guides.push(matchedYGuide);

  return {
    snappedPos: { x: snappedX, y: snappedY },
    guides,
  };
}
