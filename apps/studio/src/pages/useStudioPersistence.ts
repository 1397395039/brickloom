import { useCallback, useEffect, useRef, type Dispatch, type MutableRefObject, type SetStateAction } from 'react';
import type { PageDocument, SiteDocument } from '@brick/spec';
import { useCanvasStore } from '../features/canvas/canvasStore.js';
import { savePageDocument, saveSiteDocument } from '../features/canvas/storage.js';
import { isProjectIndexedDbAvailable, saveProjectsToIndexedDb } from '../features/projects/projectDb.js';
import {
  persistProjectsToStorage,
  updateProjectListInMemory,
  type ProjectCanvasLayout,
  type StudioProjectRecord,
} from '../features/projects/projectStore.js';

interface UseStudioPersistenceParams {
  projectsRef: MutableRefObject<StudioProjectRecord[]>;
  activeProjectIdRef: MutableRefObject<string>;
  siteRef: MutableRefObject<SiteDocument>;
  currentDocRef: MutableRefObject<PageDocument>;
  setProjects: Dispatch<SetStateAction<StudioProjectRecord[]>>;
  setLastSavedAt: Dispatch<SetStateAction<number>>;
  setSaveError: Dispatch<SetStateAction<string | null>>;
}

/**
 * Encapsulates debounced & maxWait-bounded multi-page persistence:
 * - Primary store: IndexedDB (`projectDb`) for large multi-page project libraries
 * - Compact mirror: `localStorage` for instant sync boot and PreviewPage handoff
 * - Canvas layout subscription (`viewportPreset`, `customWidth`, `dualArtboard`, `positions`)
 * - Automatic `beforeunload` and unmount flush
 */
export function useStudioPersistence({
  projectsRef,
  activeProjectIdRef,
  siteRef,
  currentDocRef,
  setProjects,
  setLastSavedAt,
  setSaveError,
}: UseStudioPersistenceParams) {
  const persistTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const persistMaxTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pendingDocToPersistRef = useRef<{ doc: PageDocument; site: SiteDocument } | null>(null);
  const layoutPersistTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pendingLayoutToPersistRef = useRef<{
    projectId: string;
    layout: ProjectCanvasLayout;
  } | null>(null);
  const retrySaveRef = useRef<(() => void) | null>(null);

  const flushLayoutNow = useCallback(() => {
    if (layoutPersistTimerRef.current) {
      clearTimeout(layoutPersistTimerRef.current);
      layoutPersistTimerRef.current = null;
    }
    const pending = pendingLayoutToPersistRef.current;
    if (!pending) return;
    pendingLayoutToPersistRef.current = null;
    const updatedProjects = updateProjectListInMemory(
      projectsRef.current,
      pending.projectId,
      undefined,
      pending.layout,
    );
    projectsRef.current = updatedProjects;
    setProjects(updatedProjects);
    void saveProjectsToIndexedDb(updatedProjects, activeProjectIdRef.current);
    const projRes = persistProjectsToStorage(updatedProjects, activeProjectIdRef.current);
    if (!projRes.ok && projRes.message && !isProjectIndexedDbAvailable()) {
      setSaveError(projRes.message);
    }
  }, [activeProjectIdRef, projectsRef, setProjects, setSaveError]);

  const flushPersistNow = useCallback(
    (doc: PageDocument, overrideSite?: SiteDocument): boolean => {
      if (persistTimerRef.current) {
        clearTimeout(persistTimerRef.current);
        persistTimerRef.current = null;
      }
      if (persistMaxTimerRef.current) {
        clearTimeout(persistMaxTimerRef.current);
        persistMaxTimerRef.current = null;
      }
      pendingDocToPersistRef.current = null;
      const nextSite = overrideSite ?? siteRef.current;
      const updatedProjects = updateProjectListInMemory(
        projectsRef.current,
        activeProjectIdRef.current,
        doc,
        undefined,
        nextSite,
      );
      projectsRef.current = updatedProjects;
      setProjects(updatedProjects);

      const idbAvailable = isProjectIndexedDbAvailable();
      if (idbAvailable) {
        void saveProjectsToIndexedDb(updatedProjects, activeProjectIdRef.current).then((idbRes) => {
          if (!idbRes.ok && idbRes.message) {
            setSaveError(idbRes.message);
          }
        });
      }

      const res = savePageDocument(doc);
      const siteRes = saveSiteDocument(nextSite);
      const projRes = persistProjectsToStorage(updatedProjects, activeProjectIdRef.current);
      const errMsg = idbAvailable
        ? null
        : !res.ok
          ? res.message
          : !siteRes.ok
            ? siteRes.message
            : !projRes.ok && projRes.message
              ? projRes.message
              : null;
      if (errMsg) {
        setSaveError(errMsg);
        useCanvasStore.getState().showCanvasToast(errMsg, {
          tone: 'warning',
          durationMs: 6500,
          action: {
            label: '重试保存',
            onAction: () => {
              retrySaveRef.current?.();
            },
          },
        });
        return false;
      }
      setSaveError(null);
      setLastSavedAt(Date.now());
      return true;
    },
    [activeProjectIdRef, projectsRef, setLastSavedAt, setProjects, setSaveError, siteRef],
  );

  const handleRetrySave = useCallback(() => {
    const ok = flushPersistNow(currentDocRef.current, siteRef.current);
    if (ok) {
      useCanvasStore.getState().showCanvasToast('本地草稿已重新保存', { tone: 'success' });
    }
  }, [currentDocRef, flushPersistNow, siteRef]);

  useEffect(() => {
    retrySaveRef.current = handleRetrySave;
  }, [handleRetrySave]);

  const persistDoc = useCallback(
    (doc: PageDocument, overrideSite?: SiteDocument) => {
      const targetSite = overrideSite ?? siteRef.current;
      pendingDocToPersistRef.current = { doc, site: targetSite };
      const totalBlocks = targetSite.pages.reduce((sum, p) => sum + p.document.blocks.length, 0);
      const debounceMs = targetSite.pages.length > 2 || totalBlocks > 16 ? 600 : 280;

      if (persistTimerRef.current) {
        clearTimeout(persistTimerRef.current);
      }
      persistTimerRef.current = setTimeout(() => {
        persistTimerRef.current = null;
        if (pendingDocToPersistRef.current) {
          const { doc: d, site: s } = pendingDocToPersistRef.current;
          flushPersistNow(d, s);
        }
      }, debounceMs);

      if (!persistMaxTimerRef.current) {
        persistMaxTimerRef.current = setTimeout(() => {
          persistMaxTimerRef.current = null;
          if (pendingDocToPersistRef.current) {
            const { doc: d, site: s } = pendingDocToPersistRef.current;
            flushPersistNow(d, s);
          }
        }, 1800);
      }
    },
    [flushPersistNow, siteRef],
  );

  useEffect(() => {
    let prevSeq = useCanvasStore.getState().layoutHydrationSeq;
    let prevSnap = {
      viewportPreset: useCanvasStore.getState().viewportPreset,
      customArtboardWidth: useCanvasStore.getState().customArtboardWidth,
      dualArtboard: useCanvasStore.getState().dualArtboard,
      artboardPositions: useCanvasStore.getState().artboardPositions,
    };

    const unsub = useCanvasStore.subscribe((state) => {
      if (state.layoutHydrationSeq !== prevSeq) {
        prevSeq = state.layoutHydrationSeq;
        prevSnap = {
          viewportPreset: state.viewportPreset,
          customArtboardWidth: state.customArtboardWidth,
          dualArtboard: state.dualArtboard,
          artboardPositions: state.artboardPositions,
        };
        return;
      }
      if (
        state.viewportPreset === prevSnap.viewportPreset &&
        state.customArtboardWidth === prevSnap.customArtboardWidth &&
        state.dualArtboard === prevSnap.dualArtboard &&
        state.artboardPositions === prevSnap.artboardPositions
      ) {
        return;
      }
      prevSnap = {
        viewportPreset: state.viewportPreset,
        customArtboardWidth: state.customArtboardWidth,
        dualArtboard: state.dualArtboard,
        artboardPositions: state.artboardPositions,
      };
      if (!state.activeProjectId || state.activeProjectId !== activeProjectIdRef.current) return;
      pendingLayoutToPersistRef.current = {
        projectId: state.activeProjectId,
        layout: {
          viewportPreset: state.viewportPreset,
          customWidth: state.customArtboardWidth,
          dualArtboard: state.dualArtboard,
          positions: {
            primary: { ...state.artboardPositions.primary },
            companion: state.artboardPositions.companion
              ? { ...state.artboardPositions.companion }
              : null,
          },
        },
      };
      if (layoutPersistTimerRef.current) {
        clearTimeout(layoutPersistTimerRef.current);
      }
      layoutPersistTimerRef.current = setTimeout(() => {
        layoutPersistTimerRef.current = null;
        flushLayoutNow();
      }, 220);
    });

    return () => {
      unsub();
      flushLayoutNow();
    };
  }, [activeProjectIdRef, flushLayoutNow]);

  useEffect(() => {
    const onBeforeUnload = () => {
      if (pendingDocToPersistRef.current) {
        flushPersistNow(pendingDocToPersistRef.current.doc, pendingDocToPersistRef.current.site);
      }
      flushLayoutNow();
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => {
      window.removeEventListener('beforeunload', onBeforeUnload);
      if (pendingDocToPersistRef.current) {
        flushPersistNow(pendingDocToPersistRef.current.doc, pendingDocToPersistRef.current.site);
      }
      flushLayoutNow();
    };
  }, [flushLayoutNow, flushPersistNow]);

  const flushPendingDocIfAny = useCallback(() => {
    if (pendingDocToPersistRef.current) {
      flushPersistNow(pendingDocToPersistRef.current.doc, pendingDocToPersistRef.current.site);
    }
  }, [flushPersistNow]);

  const clearPendingLayoutForProject = useCallback((projectId: string) => {
    if (pendingLayoutToPersistRef.current?.projectId === projectId) {
      pendingLayoutToPersistRef.current = null;
    }
  }, []);

  return {
    flushPendingDocIfAny,
    clearPendingLayoutForProject,
    flushLayoutNow,
    flushPersistNow,
    persistDoc,
    handleRetrySave,
  };
}
