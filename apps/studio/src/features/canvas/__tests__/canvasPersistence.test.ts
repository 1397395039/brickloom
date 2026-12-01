import { describe, expect, it } from 'vitest';
import { PageDocumentSchema } from '@brick/spec';
import {
  createDefaultCanvasLayout,
  createProjectRecord,
  sanitizeCanvasLayout,
  updateProjectListInMemory,
} from '../../projects/projectStore.js';
import {
  CANVAS_MAX_ZOOM,
  CANVAS_MIN_ZOOM,
  clampViewportToArtboardBounds,
  deleteProjectCamera,
  loadWorkspacePrefs,
  saveProjectCamera,
  updateWorkspaceUiPrefs,
  WORKSPACE_PREFS_STORAGE_KEY,
} from '../workspacePrefs.js';

function createMemoryStorage() {
  const map = new Map<string, string>();
  return {
    getItem: (key: string) => map.get(key) ?? null,
    setItem: (key: string, val: string) => {
      map.set(key, val);
    },
    raw: map,
  };
}

describe('Dual-layer canvas persistence (Layer 1: project canvasLayout + Layer 2: device workspacePrefs)', () => {
  it('stores canvasLayout on StudioProjectRecord without polluting PageDocumentSchema', () => {
    const record = createProjectRecord('ecommerce-flash', '测试项目');
    const nextLayout = {
      viewportPreset: 'h5' as const,
      dualArtboard: true,
      positions: {
        primary: { x: 120, y: 40 },
        companion: { x: 600, y: 40 },
      },
    };

    const updatedList = updateProjectListInMemory([record], record.id, undefined, nextLayout);
    expect(updatedList[0]?.canvasLayout).toEqual(nextLayout);

    // Ensure PageDocument remains 100% pure and passes strict PageDocumentSchema validation without extra keys
    const parsed = PageDocumentSchema.parse(updatedList[0]!.document);
    expect('canvasLayout' in parsed).toBe(false);
    expect(parsed.blocks.length).toBeGreaterThan(0);
  });

  it('sanitizes malformed canvasLayout payloads safely', () => {
    expect(sanitizeCanvasLayout(null)).toBeUndefined();
    expect(sanitizeCanvasLayout('bad')).toBeUndefined();
    expect(
      sanitizeCanvasLayout({
        viewportPreset: 'unknown',
        dualArtboard: 'yes',
        positions: { primary: { x: NaN, y: 12 }, companion: { x: 500, y: 20 } },
      }),
    ).toEqual({
      viewportPreset: 'pc',
      dualArtboard: false,
      positions: {
        primary: { x: 0, y: 0 },
        companion: { x: 500, y: 20 },
      },
    });
    expect(createDefaultCanvasLayout()).toEqual({
      viewportPreset: 'pc',
      dualArtboard: false,
      positions: { primary: { x: 0, y: 0 }, companion: null },
    });
  });

  it('persists device-level UI prefs and per-project camera viewports cleanly', () => {
    const storage = createMemoryStorage();

    expect(loadWorkspacePrefs(storage)).toEqual({
      version: 1,
      showMiniMap: false,
      inspectorPinned: false,
      camerasByProject: {},
    });

    updateWorkspaceUiPrefs({ showMiniMap: true, inspectorPinned: true }, storage);
    saveProjectCamera('proj_a', { x: 140, y: -320, zoom: 0.66, artboardHeight: 2800 }, storage);
    saveProjectCamera('proj_b', { x: 40, y: 80, zoom: 1.15 }, storage);

    const loaded = loadWorkspacePrefs(storage);
    expect(loaded.showMiniMap).toBe(true);
    expect(loaded.inspectorPinned).toBe(true);
    expect(loaded.camerasByProject.proj_a).toMatchObject({
      x: 140,
      y: -320,
      zoom: 0.66,
      artboardHeight: 2800,
    });
    expect(loaded.camerasByProject.proj_b).toMatchObject({
      x: 40,
      y: 80,
      zoom: 1.15,
    });

    deleteProjectCamera('proj_a', storage);
    expect(loadWorkspacePrefs(storage).camerasByProject.proj_a).toBeUndefined();
    expect(loadWorkspacePrefs(storage).camerasByProject.proj_b).toBeDefined();

    // Corrupt storage falls back gracefully
    storage.setItem(WORKSPACE_PREFS_STORAGE_KEY, '{broken-json');
    expect(loadWorkspacePrefs(storage).showMiniMap).toBe(false);
  });

  it('preserves valid panned/scrolled camera and clamps off-screen cameras after screen resize', () => {
    const baseInput = {
      stageWidth: 1440,
      stageHeight: 900,
      viewportPreset: 'pc' as const,
      dualArtboard: false,
      positions: { primary: { x: 0, y: 0 }, companion: null },
      primaryHeight: 3600,
    };

    // Normal centered or scrolled-down view should be preserved untouched
    const normal = clampViewportToArtboardBounds({ x: 220, y: -1400, zoom: 0.66 }, baseInput);
    expect(normal).toEqual({ x: 220, y: -1400, zoom: 0.66 });

    // Switching from an ultrawide 2560px screen (where camera x=1900 was valid) to a 1280x720 laptop:
    // must clamp x/y so the artboard remains visibly inside the smaller screen.
    const smallLaptop = clampViewportToArtboardBounds(
      { x: 1900, y: 1200, zoom: 0.8 },
      { ...baseInput, stageWidth: 1280, stageHeight: 720 },
    );
    expect(smallLaptop.x).toBeLessThanOrEqual(1280 - 150);
    expect(smallLaptop.y).toBeLessThanOrEqual(720 - 120);
    expect(smallLaptop.zoom).toBe(0.8);

    // Extreme off-left camera must also be clamped back inside
    const offLeft = clampViewportToArtboardBounds({ x: -3000, y: -5000, zoom: 0.8 }, baseInput);
    expect(offLeft.x).toBeGreaterThan(-1280 * 0.8);
    expect(offLeft.y).toBeGreaterThan(-3600 * 0.8);

    // Dual artboard where primary was dragged far down while companion remained at y=0:
    // an off-screen camera must clamp back to bring the primary artboard into view.
    const dualOffScreen = clampViewportToArtboardBounds(
      { x: 4800, y: 3600, zoom: 0.8 },
      {
        stageWidth: 1280,
        stageHeight: 720,
        viewportPreset: 'pc',
        dualArtboard: true,
        positions: { primary: { x: 432, y: 767 }, companion: { x: 1364, y: 0 } },
        primaryHeight: 2400,
      },
    );
    expect(432 * 0.8 + dualOffScreen.x).toBeLessThan(1280 - 40);
    expect(767 * 0.8 + dualOffScreen.y).toBeLessThan(720 - 40);

    // Zoom bounds clamped to [CANVAS_MIN_ZOOM, CANVAS_MAX_ZOOM]
    expect(clampViewportToArtboardBounds({ x: 100, y: 76, zoom: 5 }, baseInput).zoom).toBe(
      CANVAS_MAX_ZOOM,
    );
    expect(clampViewportToArtboardBounds({ x: 100, y: 76, zoom: 0.05 }, baseInput).zoom).toBe(
      CANVAS_MIN_ZOOM,
    );
  });
});
