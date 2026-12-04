import { create } from 'zustand';
import type { SiteDocument } from '@brick/spec';

export const MAX_SITE_HISTORY_STEPS = 50;
const COALESCE_WINDOW_MS = 650;

export interface SiteHistorySnapshot {
  site: SiteDocument;
  activePageId: string;
  label: string;
  timestamp: number;
  fingerprint: string;
}

interface SiteHistoryState {
  past: SiteHistorySnapshot[];
  present: SiteHistorySnapshot | null;
  future: SiteHistorySnapshot[];
  canUndo: boolean;
  canRedo: boolean;
  undoLabel: string;
  redoLabel: string;

  reset: (site: SiteDocument, activePageId: string, label?: string) => void;
  record: (
    site: SiteDocument,
    activePageId: string,
    options?: { label?: string; coalesce?: boolean },
  ) => void;
  undo: () => SiteHistorySnapshot | null;
  redo: () => SiteHistorySnapshot | null;
}

function computeSnapshotFingerprint(site: SiteDocument, activePageId: string): string {
  try {
    return `${activePageId}::${JSON.stringify(site)}`;
  } catch {
    return `${activePageId}::${Date.now()}`;
  }
}

function makeSnapshot(site: SiteDocument, activePageId: string, label: string): SiteHistorySnapshot {
  const cloned = structuredClone(site);
  return {
    site: cloned,
    activePageId,
    label,
    timestamp: Date.now(),
    fingerprint: computeSnapshotFingerprint(cloned, activePageId),
  };
}

function deriveMeta(past: SiteHistorySnapshot[], future: SiteHistorySnapshot[]) {
  return {
    canUndo: past.length > 0,
    canRedo: future.length > 0,
    undoLabel: past.length > 0 ? past[past.length - 1]!.label : '',
    redoLabel: future.length > 0 ? future[0]!.label : '',
  };
}

/**
 * Site-level multi-step Undo/Redo history stack:
 * Tracks full `SiteDocument` + `activePageId` across page switches, page create/delete/rename,
 * prototype drag-to-wire/rewire/disconnect, theme changes, block edits, and AI builds.
 */
export const useSiteHistoryStore = create<SiteHistoryState>((set, get) => ({
  past: [],
  present: null,
  future: [],
  canUndo: false,
  canRedo: false,
  undoLabel: '',
  redoLabel: '',

  reset: (site, activePageId, label = '初始状态') => {
    const snap = makeSnapshot(site, activePageId, label);
    set({
      past: [],
      present: snap,
      future: [],
      ...deriveMeta([], []),
    });
  },

  record: (site, activePageId, options) => {
    const label = options?.label ?? '编辑站点';
    const coalesce = Boolean(options?.coalesce);
    const state = get();
    const nextSnap = makeSnapshot(site, activePageId, label);

    if (!state.present) {
      set({
        past: [],
        present: nextSnap,
        future: [],
        ...deriveMeta([], []),
      });
      return;
    }

    if (state.present.fingerprint === nextSnap.fingerprint) {
      return;
    }

    // Coalesce rapid continuous edits (e.g. typing in inspector) within a short window
    if (
      coalesce &&
      state.past.length > 0 &&
      state.present.activePageId === activePageId &&
      state.present.label === label &&
      nextSnap.timestamp - state.present.timestamp < COALESCE_WINDOW_MS
    ) {
      set({
        present: nextSnap,
        future: [],
        ...deriveMeta(state.past, []),
      });
      return;
    }

    const nextPast = [...state.past, state.present].slice(-MAX_SITE_HISTORY_STEPS);
    set({
      past: nextPast,
      present: nextSnap,
      future: [],
      ...deriveMeta(nextPast, []),
    });
  },

  undo: () => {
    const state = get();
    if (!state.present || state.past.length === 0) return null;
    const previous = state.past[state.past.length - 1]!;
    const nextPast = state.past.slice(0, -1);
    const nextFuture = [state.present, ...state.future].slice(0, MAX_SITE_HISTORY_STEPS);
    set({
      past: nextPast,
      present: previous,
      future: nextFuture,
      ...deriveMeta(nextPast, nextFuture),
    });
    return {
      ...previous,
      site: structuredClone(previous.site),
    };
  },

  redo: () => {
    const state = get();
    if (!state.present || state.future.length === 0) return null;
    const next = state.future[0]!;
    const nextPast = [...state.past, state.present].slice(-MAX_SITE_HISTORY_STEPS);
    const nextFuture = state.future.slice(1);
    set({
      past: nextPast,
      present: next,
      future: nextFuture,
      ...deriveMeta(nextPast, nextFuture),
    });
    return {
      ...next,
      site: structuredClone(next.site),
    };
  },
}));
