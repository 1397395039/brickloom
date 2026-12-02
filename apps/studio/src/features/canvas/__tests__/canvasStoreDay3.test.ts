import { describe, expect, it } from 'vitest';
import { useCanvasStore } from '../canvasStore.js';

describe('canvasStore Day 3 UX & camera continuity', () => {
  it('preserves liveCamera on same-project page switches and clears it when switching projects', () => {
    const store = useCanvasStore.getState();
    store.hydrateProjectCanvasState('proj_alpha');
    const seqAfterAlpha = useCanvasStore.getState().layoutHydrationSeq;
    store.markHydrationApplied(seqAfterAlpha);
    store.setLiveCamera({ projectId: 'proj_alpha', x: -320, y: 44, zoom: 0.72 });

    expect(useCanvasStore.getState().liveCamera).toEqual({
      projectId: 'proj_alpha',
      x: -320,
      y: 44,
      zoom: 0.72,
    });
    expect(useCanvasStore.getState().appliedHydrationSeq).toBe(seqAfterAlpha);

    // Re-hydrating same project preserves liveCamera
    store.hydrateProjectCanvasState('proj_alpha');
    expect(useCanvasStore.getState().liveCamera).toEqual({
      projectId: 'proj_alpha',
      x: -320,
      y: 44,
      zoom: 0.72,
    });

    // Switching to another project resets liveCamera
    store.hydrateProjectCanvasState('proj_beta');
    expect(useCanvasStore.getState().liveCamera).toBeNull();
  });

  it('manages unified Snackbar tone & action callbacks and recentlyCreatedPageIds', () => {
    const store = useCanvasStore.getState();
    let undone = false;
    store.showCanvasToast('已删除页面「详情页」', {
      tone: 'info',
      durationMs: 6000,
      action: {
        label: '撤销删除',
        onAction: () => {
          undone = true;
        },
      },
    });

    const toast = useCanvasStore.getState().canvasToast;
    expect(toast?.message).toBe('已删除页面「详情页」');
    expect(toast?.tone).toBe('info');
    expect(toast?.action?.label).toBe('撤销删除');
    toast?.action?.onAction();
    expect(undone).toBe(true);
    store.clearCanvasToast();
    expect(useCanvasStore.getState().canvasToast).toBeNull();

    store.markPageRecentlyCreated('page_new_1');
    expect(useCanvasStore.getState().recentlyCreatedPageIds.page_new_1).toBeTypeOf('number');
    store.clearRecentlyCreatedPage('page_new_1');
    expect(useCanvasStore.getState().recentlyCreatedPageIds.page_new_1).toBeUndefined();
  });

  it('queues AI run requests from starter cards cleanly', () => {
    const store = useCanvasStore.getState();
    store.requestAiRun({
      prompt: '生成 3 页营销活动',
      generationScope: 'multi-page',
      mode: 'build',
    });
    const req = useCanvasStore.getState().aiRunRequest;
    expect(req?.prompt).toBe('生成 3 页营销活动');
    expect(req?.generationScope).toBe('multi-page');
    expect(req?.mode).toBe('build');
  });
});
