import { create } from 'zustand';
import type { SitePage, SiteRouteEdge } from '@brick/spec';

export const DEFAULT_ARTBOARD_FRAME_OFFSET_Y = 40;

export interface MeasuredLinkAnchor {
  pageId: string;
  blockId: string;
  fieldPath: string;
  label: string;
  href: string;
  /** Coordinates relative to the artboard frame's top-left (inside iframe) */
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface MeasuredBlockAnchor {
  pageId: string;
  blockId: string;
  blockType: string;
  label: string;
  /** Coordinates relative to the artboard frame's top-left (inside iframe) */
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface PageAnchorSnapshot {
  pageId: string;
  frameOffsetY: number;
  artboardWidth: number;
  artboardHeight: number;
  links: MeasuredLinkAnchor[];
  blocks: MeasuredBlockAnchor[];
}

export interface ActiveWireDrag {
  mode: 'create' | 'rewire';
  sourcePageId: string;
  blockId: string;
  fieldPath: string;
  label: string;
  previousUrl: string;
  originX: number;
  originY: number;
  sourceSide: 'left' | 'right';
}

export interface RouteEdgeEndpoints {
  sourceX: number;
  sourceY: number;
  targetX: number;
  targetY: number;
  sourceSide: 'left' | 'right';
  targetSide: 'left' | 'right';
  isSamePage: boolean;
  hasPreciseSource: boolean;
  hasPreciseTarget: boolean;
}

export type CanvasWireDropTarget =
  | {
      kind: 'page';
      pageId: string;
      pageTitle: string;
      rect: { x: number; y: number; width: number; height: number };
    }
  | {
      kind: 'block';
      pageId: string;
      pageTitle: string;
      blockId: string;
      blockType: string;
      blockLabel: string;
      samePage: boolean;
      rect: { x: number; y: number; width: number; height: number };
    };

function snapshotsEqual(a: PageAnchorSnapshot | undefined, b: PageAnchorSnapshot): boolean {
  if (!a) return false;
  if (
    a.pageId !== b.pageId ||
    Math.abs(a.frameOffsetY - b.frameOffsetY) > 1 ||
    Math.abs(a.artboardWidth - b.artboardWidth) > 1 ||
    Math.abs(a.artboardHeight - b.artboardHeight) > 2 ||
    a.links.length !== b.links.length ||
    a.blocks.length !== b.blocks.length
  ) {
    return false;
  }
  for (let i = 0; i < a.links.length; i++) {
    const la = a.links[i]!;
    const lb = b.links[i]!;
    if (
      la.blockId !== lb.blockId ||
      la.fieldPath !== lb.fieldPath ||
      la.label !== lb.label ||
      la.href !== lb.href ||
      Math.abs(la.x - lb.x) > 1.5 ||
      Math.abs(la.y - lb.y) > 1.5 ||
      Math.abs(la.width - lb.width) > 1.5 ||
      Math.abs(la.height - lb.height) > 1.5
    ) {
      return false;
    }
  }
  for (let i = 0; i < a.blocks.length; i++) {
    const ba = a.blocks[i]!;
    const bb = b.blocks[i]!;
    if (
      ba.blockId !== bb.blockId ||
      ba.blockType !== bb.blockType ||
      ba.label !== bb.label ||
      Math.abs(ba.x - bb.x) > 1.5 ||
      Math.abs(ba.y - bb.y) > 1.5 ||
      Math.abs(ba.width - bb.width) > 1.5 ||
      Math.abs(ba.height - bb.height) > 1.5
    ) {
      return false;
    }
  }
  return true;
}

interface RouteAnchorStoreState {
  snapshotsByPageId: Record<string, PageAnchorSnapshot>;
  hoveredLinkKey: string | null;
  hoveredEdgeId: string | null;
  selectedEdgeId: string | null;
  activeWireDrag: ActiveWireDrag | null;
  setPageSnapshot: (snapshot: PageAnchorSnapshot) => void;
  removePageSnapshot: (pageId: string) => void;
  setHoveredLinkKey: (key: string | null) => void;
  setHoveredEdgeId: (edgeId: string | null) => void;
  setSelectedEdgeId: (edgeId: string | null) => void;
  setActiveWireDrag: (drag: ActiveWireDrag | null) => void;
}

export const useRouteAnchorStore = create<RouteAnchorStoreState>((set) => ({
  snapshotsByPageId: {},
  hoveredLinkKey: null,
  hoveredEdgeId: null,
  selectedEdgeId: null,
  activeWireDrag: null,

  setPageSnapshot: (snapshot) =>
    set((state) => {
      if (snapshotsEqual(state.snapshotsByPageId[snapshot.pageId], snapshot)) {
        return state;
      }
      return {
        snapshotsByPageId: {
          ...state.snapshotsByPageId,
          [snapshot.pageId]: snapshot,
        },
      };
    }),

  removePageSnapshot: (pageId) =>
    set((state) => {
      if (!(pageId in state.snapshotsByPageId)) return state;
      const { [pageId]: _drop, ...rest } = state.snapshotsByPageId;
      return { snapshotsByPageId: rest };
    }),

  setHoveredLinkKey: (hoveredLinkKey) =>
    set((state) => (state.hoveredLinkKey === hoveredLinkKey ? state : { hoveredLinkKey })),
  setHoveredEdgeId: (hoveredEdgeId) =>
    set((state) => (state.hoveredEdgeId === hoveredEdgeId ? state : { hoveredEdgeId })),
  setSelectedEdgeId: (selectedEdgeId) =>
    set((state) => (state.selectedEdgeId === selectedEdgeId ? state : { selectedEdgeId })),
  setActiveWireDrag: (activeWireDrag) => set({ activeWireDrag }),
}));

export function makeLinkAnchorKey(pageId: string, blockId: string, fieldPath: string): string {
  return `${pageId}::${blockId}::${fieldPath}`;
}

/**
 * Measures all `[data-brick-id]` modules and `[data-brick-link-field]` buttons inside a
 * same-origin artboard iframe relative to the artboard frame's top-left corner.
 */
export function measureIframeRouteAnchors(params: {
  pageId: string;
  iframeDoc: Document;
  frameOffsetY: number;
  artboardWidth: number;
  artboardHeight: number;
  resolveBlockLabel?: (blockType: string, blockId: string) => string;
}): PageAnchorSnapshot {
  const { pageId, iframeDoc, frameOffsetY, artboardWidth, artboardHeight, resolveBlockLabel } =
    params;
  const scrollX = iframeDoc.documentElement?.scrollLeft || iframeDoc.body?.scrollLeft || 0;
  const scrollY = iframeDoc.documentElement?.scrollTop || iframeDoc.body?.scrollTop || 0;

  const blocks: MeasuredBlockAnchor[] = [];
  const blockEls = iframeDoc.querySelectorAll<HTMLElement>('[data-brick-id]');
  for (const el of blockEls) {
    const blockId = el.getAttribute('data-brick-id')?.trim();
    if (!blockId) continue;
    const rect = el.getBoundingClientRect();
    if (rect.width < 2 || rect.height < 2) continue;
    const blockType = el.getAttribute('data-brick-type')?.trim() || 'Block';
    blocks.push({
      pageId,
      blockId,
      blockType,
      label: resolveBlockLabel ? resolveBlockLabel(blockType, blockId) : blockType,
      x: Math.round((rect.left + scrollX) * 10) / 10,
      y: Math.round((rect.top + scrollY) * 10) / 10,
      width: Math.round(rect.width * 10) / 10,
      height: Math.round(rect.height * 10) / 10,
    });
  }

  const linkByKey = new Map<string, { anchor: MeasuredLinkAnchor; priority: number }>();
  const linkEls = iframeDoc.querySelectorAll<HTMLElement>('[data-brick-link-field]');
  for (const el of linkEls) {
    const fieldPath = el.getAttribute('data-brick-link-field')?.trim();
    if (!fieldPath) continue;
    const blockId =
      el.getAttribute('data-brick-block-id')?.trim() ||
      el.closest<HTMLElement>('[data-brick-id]')?.getAttribute('data-brick-id')?.trim() ||
      '';
    if (!blockId) continue;
    const rect = el.getBoundingClientRect();
    if (rect.width < 2 || rect.height < 2) continue;
    const label = (el.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 18) || fieldPath;
    const href = el.getAttribute('href') || '';
    const isCta = el.getAttribute('data-brick-cta') === 'true';
    const priority = (isCta ? 10_000 : 0) + rect.width * rect.height;
    const key = `${blockId}::${fieldPath}`;
    const existing = linkByKey.get(key);
    if (!existing || priority > existing.priority) {
      linkByKey.set(key, {
        priority,
        anchor: {
          pageId,
          blockId,
          fieldPath,
          label,
          href,
          x: Math.round((rect.left + scrollX) * 10) / 10,
          y: Math.round((rect.top + scrollY) * 10) / 10,
          width: Math.round(rect.width * 10) / 10,
          height: Math.round(rect.height * 10) / 10,
        },
      });
    }
  }

  return {
    pageId,
    frameOffsetY: Math.round(frameOffsetY),
    artboardWidth: Math.round(artboardWidth),
    artboardHeight: Math.round(artboardHeight),
    links: Array.from(linkByKey.values(), (v) => v.anchor),
    blocks,
  };
}

/**
 * Pure geometry calculator that maps a SiteRouteEdge onto exact React Flow world coordinates:
 * - Starts from the exact source button edge midpoint (auto-selecting left/right side).
 * - Ends at the exact target module edge midpoint (or target artboard header-bottom edge for whole-page jumps).
 * - Same-page module routes exit and re-enter cleanly along the right edge of the artboard.
 */
export function computePreciseRouteEndpoints(params: {
  edge: Pick<SiteRouteEdge, 'sourcePageId' | 'targetPageId' | 'targetBlockId' | 'samePage' | 'blockId' | 'fieldPath'>;
  sourcePagePos: { x: number; y: number };
  targetPagePos: { x: number; y: number };
  sourceWidth: number;
  targetWidth: number;
  sourceSnapshot?: PageAnchorSnapshot;
  targetSnapshot?: PageAnchorSnapshot;
}): RouteEdgeEndpoints {
  const {
    edge,
    sourcePagePos,
    targetPagePos,
    sourceWidth,
    targetWidth,
    sourceSnapshot,
    targetSnapshot,
  } = params;

  const srcOffsetY = sourceSnapshot?.frameOffsetY ?? DEFAULT_ARTBOARD_FRAME_OFFSET_Y;
  const tgtOffsetY = targetSnapshot?.frameOffsetY ?? DEFAULT_ARTBOARD_FRAME_OFFSET_Y;

  const srcLink = sourceSnapshot?.links.find(
    (l) => l.blockId === edge.blockId && l.fieldPath === edge.fieldPath,
  );
  const srcBlockFallback = !srcLink
    ? sourceSnapshot?.blocks.find((b) => b.blockId === edge.blockId)
    : undefined;
  const tgtBlock = edge.targetBlockId
    ? targetSnapshot?.blocks.find((b) => b.blockId === edge.targetBlockId)
    : undefined;

  const isSamePage = Boolean(edge.samePage || edge.sourcePageId === edge.targetPageId);

  if (isSamePage) {
    const sourceX = srcLink
      ? sourcePagePos.x + Math.min(sourceWidth, srcLink.x + srcLink.width)
      : sourcePagePos.x + sourceWidth;
    const sourceY = srcLink
      ? sourcePagePos.y + srcOffsetY + srcLink.y + srcLink.height / 2
      : srcBlockFallback
        ? sourcePagePos.y + srcOffsetY + srcBlockFallback.y + Math.min(srcBlockFallback.height / 2, 120)
        : sourcePagePos.y + srcOffsetY + 120;

    const targetX = targetPagePos.x + targetWidth;
    const targetY = tgtBlock
      ? targetPagePos.y + tgtOffsetY + tgtBlock.y + Math.min(tgtBlock.height / 2, 160)
      : targetPagePos.y + tgtOffsetY + 280;

    return {
      sourceX: Math.round(sourceX * 10) / 10,
      sourceY: Math.round(sourceY * 10) / 10,
      targetX: Math.round(targetX * 10) / 10,
      targetY: Math.round(targetY * 10) / 10,
      sourceSide: 'right',
      targetSide: 'right',
      isSamePage: true,
      hasPreciseSource: Boolean(srcLink),
      hasPreciseTarget: Boolean(tgtBlock),
    };
  }

  const srcCenterX = srcLink
    ? sourcePagePos.x + srcLink.x + srcLink.width / 2
    : sourcePagePos.x + sourceWidth / 2;
  const tgtCenterX = tgtBlock
    ? targetPagePos.x + tgtBlock.x + tgtBlock.width / 2
    : targetPagePos.x + targetWidth / 2;

  const goRight = tgtCenterX >= srcCenterX;
  const sourceSide: 'left' | 'right' = goRight ? 'right' : 'left';
  const targetSide: 'left' | 'right' = goRight ? 'left' : 'right';

  const sourceX = srcLink
    ? sourcePagePos.x + (goRight ? srcLink.x + srcLink.width : srcLink.x)
    : sourcePagePos.x + (goRight ? sourceWidth : 0);
  const sourceY = srcLink
    ? sourcePagePos.y + srcOffsetY + srcLink.y + srcLink.height / 2
    : srcBlockFallback
      ? sourcePagePos.y + srcOffsetY + srcBlockFallback.y + Math.min(srcBlockFallback.height / 2, 120)
      : sourcePagePos.y + srcOffsetY + 140;

  const targetX = tgtBlock
    ? targetPagePos.x +
      (goRight
        ? Math.max(0, tgtBlock.x)
        : Math.min(targetWidth, tgtBlock.x + tgtBlock.width))
    : targetPagePos.x + (goRight ? 0 : targetWidth);
  const targetY = tgtBlock
    ? targetPagePos.y + tgtOffsetY + tgtBlock.y + Math.min(tgtBlock.height / 2, 160)
    : targetPagePos.y + tgtOffsetY + 54;

  return {
    sourceX: Math.round(sourceX * 10) / 10,
    sourceY: Math.round(sourceY * 10) / 10,
    targetX: Math.round(targetX * 10) / 10,
    targetY: Math.round(targetY * 10) / 10,
    sourceSide,
    targetSide,
    isSamePage: false,
    hasPreciseSource: Boolean(srcLink),
    hasPreciseTarget: Boolean(tgtBlock),
  };
}

/**
 * Builds an SVG cubic bezier path and midpoint label coordinate for both cross-page S-curves
 * and same-page right-side prototype scroll loops.
 */
export function buildPrototypeEdgePath(endpoints: Pick<
  RouteEdgeEndpoints,
  'sourceX' | 'sourceY' | 'targetX' | 'targetY' | 'sourceSide' | 'targetSide' | 'isSamePage'
>): { path: string; labelX: number; labelY: number } {
  const { sourceX, sourceY, targetX, targetY, sourceSide, targetSide, isSamePage } = endpoints;

  if (isSamePage && sourceSide === 'right' && targetSide === 'right') {
    const spanY = Math.abs(targetY - sourceY);
    const bulge = Math.max(92, Math.min(220, 76 + spanY * 0.24));
    const c1x = Math.max(sourceX, targetX) + bulge;
    const c1y = sourceY;
    const c2x = Math.max(sourceX, targetX) + bulge;
    const c2y = targetY;
    const path = `M ${sourceX} ${sourceY} C ${c1x} ${c1y}, ${c2x} ${c2y}, ${targetX} ${targetY}`;
    // Cubic Bezier evaluated at t = 0.5
    const labelX = 0.125 * sourceX + 0.375 * c1x + 0.375 * c2x + 0.125 * targetX;
    const labelY = 0.125 * sourceY + 0.375 * c1y + 0.375 * c2y + 0.125 * targetY;
    return { path, labelX, labelY };
  }

  const dx = Math.abs(targetX - sourceX);
  const dy = Math.abs(targetY - sourceY);
  const handleDist = Math.max(68, Math.min(240, dx * 0.42 + dy * 0.08));
  const c1x = sourceSide === 'right' ? sourceX + handleDist : sourceX - handleDist;
  const c1y = sourceY;
  const c2x = targetSide === 'right' ? targetX + handleDist : targetX - handleDist;
  const c2y = targetY;

  const path = `M ${sourceX} ${sourceY} C ${c1x} ${c1y}, ${c2x} ${c2y}, ${targetX} ${targetY}`;
  const labelX = 0.125 * sourceX + 0.375 * c1x + 0.375 * c2x + 0.125 * targetX;
  const labelY = 0.125 * sourceY + 0.375 * c1y + 0.375 * c2y + 0.125 * targetY;
  return { path, labelX, labelY };
}

/**
 * Hit-tests a React Flow world cursor point against all page artboards and their measured modules.
 * - Hovering a specific module returns `{ kind: 'block', ... }` (skipping the source block itself).
 * - Hovering a different page's header bar or empty frame area returns `{ kind: 'page', ... }`.
 */
export function hitTestCanvasDropTarget(params: {
  flowPoint: { x: number; y: number };
  pages: readonly Pick<SitePage, 'id' | 'title'>[];
  pagePositions: Record<string, { x: number; y: number }>;
  snapshotsByPageId: Record<string, PageAnchorSnapshot>;
  sourcePageId: string;
  sourceBlockId: string;
  defaultArtboardWidth: number;
  defaultArtboardHeight?: number;
}): CanvasWireDropTarget | null {
  const {
    flowPoint,
    pages,
    pagePositions,
    snapshotsByPageId,
    sourcePageId,
    sourceBlockId,
    defaultArtboardWidth,
    defaultArtboardHeight = 860,
  } = params;

  for (const page of pages) {
    const pos = pagePositions[page.id];
    if (!pos) continue;
    const snap = snapshotsByPageId[page.id];
    const width = snap?.artboardWidth ?? defaultArtboardWidth;
    const frameOffsetY = snap?.frameOffsetY ?? DEFAULT_ARTBOARD_FRAME_OFFSET_Y;
    const frameHeight = snap?.artboardHeight ?? defaultArtboardHeight;
    const totalHeight = frameOffsetY + frameHeight;

    const inPageX = flowPoint.x >= pos.x - 16 && flowPoint.x <= pos.x + width + 16;
    const inPageY = flowPoint.y >= pos.y - 12 && flowPoint.y <= pos.y + totalHeight + 12;
    if (!inPageX || !inPageY) continue;

    const isSamePage = page.id === sourcePageId;

    // Hovering the title bar of another page selects whole-page jump immediately
    if (flowPoint.y < pos.y + frameOffsetY) {
      if (!isSamePage) {
        return {
          kind: 'page',
          pageId: page.id,
          pageTitle: page.title,
          rect: { x: pos.x, y: pos.y + frameOffsetY, width, height: frameHeight },
        };
      }
      continue;
    }

    // Check measured blocks inside the artboard frame (reverse order so inner/later overlays win if overlapping)
    const localX = flowPoint.x - pos.x;
    const localY = flowPoint.y - (pos.y + frameOffsetY);
    if (snap && snap.blocks.length > 0) {
      for (let i = snap.blocks.length - 1; i >= 0; i--) {
        const blk = snap.blocks[i]!;
        if (
          localX >= blk.x - 6 &&
          localX <= blk.x + blk.width + 6 &&
          localY >= blk.y &&
          localY <= blk.y + blk.height
        ) {
          if (isSamePage && blk.blockId === sourceBlockId) {
            return null;
          }
          return {
            kind: 'block',
            pageId: page.id,
            pageTitle: page.title,
            blockId: blk.blockId,
            blockType: blk.blockType,
            blockLabel: blk.label,
            samePage: isSamePage,
            rect: {
              x: pos.x + blk.x,
              y: pos.y + frameOffsetY + blk.y,
              width: blk.width,
              height: blk.height,
            },
          };
        }
      }
    }

    // Fallback to whole-page jump when cursor is over empty space of another page
    if (!isSamePage) {
      return {
        kind: 'page',
        pageId: page.id,
        pageTitle: page.title,
        rect: { x: pos.x, y: pos.y + frameOffsetY, width, height: frameHeight },
      };
    }
  }

  return null;
}
