import type { ProjectArtboardPositions, ProjectViewportPreset } from '../projects/projectStore.js';

export const WORKSPACE_PREFS_STORAGE_KEY = 'brick_studio_workspace_prefs_v1';
export const CANVAS_MIN_ZOOM = 0.25;
export const CANVAS_MAX_ZOOM = 1.8;
export const ARTBOARD_GAP = 84;

export const VIEWPORT_PRESET_WIDTH: Record<ProjectViewportPreset, number> = {
  pc: 1280,
  tablet: 768,
  h5: 375,
};

export function clampCanvasZoom(zoom: number): number {
  if (!Number.isFinite(zoom) || zoom <= 0) return 0.78;
  return Math.round(Math.min(CANVAS_MAX_ZOOM, Math.max(CANVAS_MIN_ZOOM, zoom)) * 1000) / 1000;
}

export interface SavedCameraViewport {
  x: number;
  y: number;
  zoom: number;
  artboardHeight?: number;
  updatedAt: number;
}

export interface WorkspacePrefs {
  version: 1;
  showMiniMap: boolean;
  inspectorPinned: boolean;
  camerasByProject: Record<string, SavedCameraViewport>;
}

const MAX_SAVED_CAMERAS = 40;

type StorageLike = Pick<Storage, 'getItem' | 'setItem'>;

function resolveStorage(storage?: StorageLike): StorageLike | null {
  if (storage) return storage;
  if (typeof window !== 'undefined' && window.localStorage) {
    return window.localStorage;
  }
  return null;
}

export function createDefaultWorkspacePrefs(): WorkspacePrefs {
  return {
    version: 1,
    showMiniMap: false,
    inspectorPinned: false,
    camerasByProject: {},
  };
}

function sanitizeCameraEntry(raw: unknown): SavedCameraViewport | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const obj = raw as Record<string, unknown>;
  if (
    typeof obj.x !== 'number' ||
    !Number.isFinite(obj.x) ||
    typeof obj.y !== 'number' ||
    !Number.isFinite(obj.y) ||
    typeof obj.zoom !== 'number' ||
    !Number.isFinite(obj.zoom) ||
    obj.zoom <= 0
  ) {
    return null;
  }
  const artboardHeight =
    typeof obj.artboardHeight === 'number' && Number.isFinite(obj.artboardHeight) && obj.artboardHeight >= 400
      ? Math.round(obj.artboardHeight)
      : undefined;
  const updatedAt =
    typeof obj.updatedAt === 'number' && Number.isFinite(obj.updatedAt) ? obj.updatedAt : Date.now();
  return {
    x: Math.round(obj.x * 100) / 100,
    y: Math.round(obj.y * 100) / 100,
    zoom: clampCanvasZoom(obj.zoom),
    ...(artboardHeight !== undefined ? { artboardHeight } : {}),
    updatedAt,
  };
}

export function loadWorkspacePrefs(storage?: StorageLike): WorkspacePrefs {
  const defaults = createDefaultWorkspacePrefs();
  const store = resolveStorage(storage);
  if (!store) return defaults;

  try {
    const raw = store.getItem(WORKSPACE_PREFS_STORAGE_KEY);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return defaults;

    const camerasByProject: Record<string, SavedCameraViewport> = {};
    if (parsed.camerasByProject && typeof parsed.camerasByProject === 'object') {
      for (const [projId, camRaw] of Object.entries(parsed.camerasByProject as Record<string, unknown>)) {
        if (!projId) continue;
        const clean = sanitizeCameraEntry(camRaw);
        if (clean) camerasByProject[projId] = clean;
      }
    }

    return {
      version: 1,
      showMiniMap: typeof parsed.showMiniMap === 'boolean' ? parsed.showMiniMap : false,
      inspectorPinned: typeof parsed.inspectorPinned === 'boolean' ? parsed.inspectorPinned : false,
      camerasByProject,
    };
  } catch {
    return defaults;
  }
}

export function saveWorkspacePrefs(prefs: WorkspacePrefs, storage?: StorageLike): void {
  const store = resolveStorage(storage);
  if (!store) return;

  const entries = Object.entries(prefs.camerasByProject);
  let trimmedCameras = prefs.camerasByProject;
  if (entries.length > MAX_SAVED_CAMERAS) {
    entries.sort((a, b) => b[1].updatedAt - a[1].updatedAt);
    trimmedCameras = Object.fromEntries(entries.slice(0, MAX_SAVED_CAMERAS));
  }

  try {
    store.setItem(
      WORKSPACE_PREFS_STORAGE_KEY,
      JSON.stringify({
        version: 1,
        showMiniMap: Boolean(prefs.showMiniMap),
        inspectorPinned: Boolean(prefs.inspectorPinned),
        camerasByProject: trimmedCameras,
      }),
    );
  } catch {
    // Ignore localStorage quota or private-mode write errors
  }
}

export function updateWorkspaceUiPrefs(
  patch: Partial<Pick<WorkspacePrefs, 'showMiniMap' | 'inspectorPinned'>>,
  storage?: StorageLike,
): WorkspacePrefs {
  const current = loadWorkspacePrefs(storage);
  const next: WorkspacePrefs = {
    ...current,
    ...(patch.showMiniMap !== undefined ? { showMiniMap: patch.showMiniMap } : {}),
    ...(patch.inspectorPinned !== undefined ? { inspectorPinned: patch.inspectorPinned } : {}),
  };
  saveWorkspacePrefs(next, storage);
  return next;
}

export function saveProjectCamera(
  projectId: string,
  viewport: { x: number; y: number; zoom: number; artboardHeight?: number },
  storage?: StorageLike,
): WorkspacePrefs {
  const current = loadWorkspacePrefs(storage);
  if (!projectId) return current;
  if (
    !Number.isFinite(viewport.x) ||
    !Number.isFinite(viewport.y) ||
    !Number.isFinite(viewport.zoom) ||
    viewport.zoom <= 0
  ) {
    return current;
  }
  const cleanHeight =
    typeof viewport.artboardHeight === 'number' && Number.isFinite(viewport.artboardHeight) && viewport.artboardHeight >= 400
      ? Math.round(viewport.artboardHeight)
      : current.camerasByProject[projectId]?.artboardHeight;
  const next: WorkspacePrefs = {
    ...current,
    camerasByProject: {
      ...current.camerasByProject,
      [projectId]: {
        x: Math.round(viewport.x * 100) / 100,
        y: Math.round(viewport.y * 100) / 100,
        zoom: clampCanvasZoom(viewport.zoom),
        ...(cleanHeight !== undefined ? { artboardHeight: cleanHeight } : {}),
        updatedAt: Date.now(),
      },
    },
  };
  saveWorkspacePrefs(next, storage);
  return next;
}

export function deleteProjectCamera(projectId: string, storage?: StorageLike): WorkspacePrefs {
  const current = loadWorkspacePrefs(storage);
  if (!projectId || !(projectId in current.camerasByProject)) return current;
  const { [projectId]: _removed, ...rest } = current.camerasByProject;
  const next: WorkspacePrefs = {
    ...current,
    camerasByProject: rest,
  };
  saveWorkspacePrefs(next, storage);
  return next;
}

export interface ArtboardBoundsInput {
  stageWidth: number;
  stageHeight: number;
  viewportPreset: ProjectViewportPreset;
  dualArtboard: boolean;
  positions: ProjectArtboardPositions;
  primaryHeight: number;
}

function computeAllowedRange(
  flowMinX: number,
  flowMaxX: number,
  flowMinY: number,
  flowMaxY: number,
  zoom: number,
  sw: number,
  sh: number,
) {
  const visW = Math.max(100, (flowMaxX - flowMinX) * zoom);
  const visH = Math.max(100, (flowMaxY - flowMinY) * zoom);
  const minVisX = Math.min(200, sw * 0.25, visW * 0.5);
  const minVisYTop = Math.min(140, sh * 0.22, visH * 0.5);
  const minVisYBottom = Math.min(150, sh * 0.24, visH * 0.5);

  const rawMinX = minVisX - flowMaxX * zoom;
  const rawMaxX = sw - minVisX - flowMinX * zoom;
  const rawMinY = 48 + minVisYTop - flowMaxY * zoom;
  const rawMaxY = sh - minVisYBottom - flowMinY * zoom;

  return {
    minX: Math.min(rawMinX, rawMaxX),
    maxX: Math.max(rawMinX, rawMaxX),
    minY: Math.min(rawMinY, rawMaxY),
    maxY: Math.max(rawMinY, rawMaxY),
  };
}

/**
 * Viewport bounds guard applied when restoring a persisted camera:
 * - Preserves normal panned/scrolled positions (across either primary or companion artboard) untouched.
 * - If switching to a smaller display leaves all artboards off-screen, clamps back to the primary artboard.
 */
export function clampViewportToArtboardBounds(
  camera: { x: number; y: number; zoom: number },
  input: ArtboardBoundsInput,
): { x: number; y: number; zoom: number } {
  const zoom = clampCanvasZoom(camera.zoom);
  const sw = Math.max(320, input.stageWidth);
  const sh = Math.max(240, input.stageHeight);

  const primaryWidth = VIEWPORT_PRESET_WIDTH[input.viewportPreset];
  const primaryH = Math.max(760, input.primaryHeight || 760);
  const pMinX = input.positions.primary.x;
  const pMaxX = pMinX + primaryWidth;
  const pMinY = input.positions.primary.y;
  const pMaxY = pMinY + primaryH;

  const primaryRange = computeAllowedRange(pMinX, pMaxX, pMinY, pMaxY, zoom, sw, sh);

  let unionRange = primaryRange;
  if (input.dualArtboard) {
    const companionPreset: 'h5' | 'pc' = input.viewportPreset === 'h5' ? 'pc' : 'h5';
    const companionWidth = VIEWPORT_PRESET_WIDTH[companionPreset];
    const companionPos = input.positions.companion ?? {
      x: pMinX + primaryWidth + ARTBOARD_GAP,
      y: pMinY,
    };
    unionRange = computeAllowedRange(
      Math.min(pMinX, companionPos.x),
      Math.max(pMaxX, companionPos.x + companionWidth),
      Math.min(pMinY, companionPos.y),
      Math.max(pMaxY, companionPos.y + 760),
      zoom,
      sw,
      sh,
    );
  }

  const safeX = Number.isFinite(camera.x) ? camera.x : 84;
  const safeY = Number.isFinite(camera.y) ? camera.y : 76;

  const nextX =
    safeX >= unionRange.minX && safeX <= unionRange.maxX
      ? safeX
      : Math.min(primaryRange.maxX, Math.max(primaryRange.minX, safeX));
  const nextY =
    safeY >= unionRange.minY && safeY <= unionRange.maxY
      ? safeY
      : Math.min(primaryRange.maxY, Math.max(primaryRange.minY, safeY));

  return {
    x: Math.round(nextX),
    y: Math.round(nextY),
    zoom,
  };
}
