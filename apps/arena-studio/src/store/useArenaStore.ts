/**
 * Primary Zustand domain store for Rain World Arena Studio.
 *
 * Manages loaded Arena project/room data, catalogs, settings (`*_settings.txt` & `*_arena.txt`),
 * palettes/screens/panorama, lint/playtest/snapshots/diff/pins, UAT/logs/deploy/bridge,
 * and a 100-step Photoshop Undo/Redo history synced with the Express backend via `restore_room_state`.
 */

import { create } from 'zustand';
import { MAX_HISTORY_STEPS } from '@shared/constants';
import type {
  ArenaPatchOp,
  ArenaPatchRequest,
  ArenaPatchResponse,
  ArenaProjectEntry,
  ArenaRoomPayload,
  ArenaSettingsPayload,
  ArenaSettingsUpdateRequest,
  BridgeStatus,
  BridgeSyncRequest,
  BridgeSyncResponse,
  CatalogEffect,
  CatalogMaterial,
  CatalogPayload,
  CatalogProp,
  CatalogSearchItem,
  CatalogTile,
  CreateArenaRequest,
  DeployRequest,
  DeployResult,
  DiffResult,
  FeedbackPin,
  LayerIndex,
  LintResult,
  LogInspectResult,
  PaletteDataResponse,
  PaletteIndexPayload,
  PanoramaRequest,
  PanoramaResponse,
  PlaytestResult,
  RenderedScreenInfo,
  RenderRequest,
  RenderStatus,
  RestoreRoomStateOp,
  SavePaletteToSettingsRequest,
  SnapshotEntry,
  StudioStateResponse,
  UatActionRequest,
  UatState,
} from '@shared/types';
import { arenaApi, type CatalogSearchParams, type LogInspectParams } from '../api/client';

export type RoomHistorySnapshot = RestoreRoomStateOp['room'];

export interface HistoryEntry {
  id: string;
  label: string;
  timestamp: number;
  snapshot: RoomHistorySnapshot;
}

export interface StudioToast {
  id: number;
  kind: 'info' | 'success' | 'warning' | 'error';
  message: string;
}

export interface ApplyPatchOptions {
  createBackupSnapshot?: boolean;
  forceSnapshot?: boolean;
  snapshotLabel?: string;
  skipPlaytest?: boolean;
  /** Default true; set false when applying internal restore/history sync. */
  recordHistory?: boolean;
}

const DEFAULT_PALETTES: PaletteIndexPayload = {
  indices: [],
  effectColors: [],
  hasEffectColorsPng: false,
};

const DEFAULT_RENDER_STATUS: RenderStatus = {
  state: 'idle',
  phase: 'idle',
  percent: 0,
  currentCamera: 0,
  completedCameras: 0,
  totalCameras: 0,
  etaMs: null,
  message: null,
  lastLogLine: null,
  startedAt: null,
  finishedAt: null,
  elapsedMs: null,
  levelName: null,
  outputTxt: null,
  outputPngs: [],
  error: null,
};

export function extractRoomSnapshot(room: ArenaRoomPayload): RoomHistorySnapshot {
  return {
    width: room.width,
    height: room.height,
    bufferTiles: { ...room.bufferTiles },
    defaultMaterial: room.defaultMaterial,
    tileSeed: room.tileSeed,
    defaultMedium: room.defaultMedium,
    water: { ...room.water },
    light: {
      hasSunlight: room.light.hasSunlight,
      angleDeg: room.light.angleDeg,
      distance: room.light.distance,
    },
    cameras: room.cameras.map((c) => ({
      ...c,
      corners: c.corners.map((corner) => ({ ...corner })),
    })),
    layers: room.layers.map((layer) => ({
      layer: layer.layer,
      geo: [...layer.geo],
      objects: layer.objects.map(([x, y, objs]) => [x, y, [...objs]]),
      materials: layer.materials.map(([x, y, mat]) => [x, y, mat]),
    })),
    tileHeads: room.tilesSummary.tileHeads.map((th) => ({
      ...th,
      chainEnd: th.chainEnd ? [th.chainEnd[0], th.chainEnd[1]] : null,
    })),
    props: room.props.map((p) => ({
      ...p,
      quad: [
        { ...p.quad[0] },
        { ...p.quad[1] },
        { ...p.quad[2] },
        { ...p.quad[3] },
      ],
      rope: p.rope
        ? {
            ...p.rope,
            points: p.rope.points.map((pt) => ({ ...pt })),
          }
        : null,
      fezTree: p.fezTree
        ? {
            ...p.fezTree,
            trunkPos: { ...p.fezTree.trunkPos },
          }
        : null,
      mosaicPlant: p.mosaicPlant ? { ...p.mosaicPlant } : null,
    })),
    effects: room.effects.map((e) => ({
      ...e,
      customOptions: e.customOptions.map((opt) => ({
        ...opt,
        options: [...opt.options],
      })),
      matrix: [...e.matrix],
    })),
  };
}

function makeHistoryId(): string {
  return `hist-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

function errorMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

// Serialized patch queue prevents rapid canvas strokes from writing out-of-order on disk
let patchChain: Promise<unknown> = Promise.resolve();
let toastCounter = 1;

function enqueuePatch<T>(task: () => Promise<T>): Promise<T> {
  const next = patchChain.then(task, task);
  patchChain = next.catch(() => {});
  return next;
}

function buildInitialHistory(room: ArenaRoomPayload | null): {
  historyEntries: HistoryEntry[];
  historyIndex: number;
  canUndo: boolean;
  canRedo: boolean;
} {
  if (!room) {
    return { historyEntries: [], historyIndex: -1, canUndo: false, canRedo: false };
  }
  return {
    historyEntries: [
      {
        id: 'initial',
        label: `Open ${room.name}`,
        timestamp: Date.now(),
        snapshot: extractRoomSnapshot(room),
      },
    ],
    historyIndex: 0,
    canUndo: false,
    canRedo: false,
  };
}

export interface ArenaStoreState {
  // Core loaded state
  studioState: StudioStateResponse | null;
  projects: ArenaProjectEntry[];
  room: ArenaRoomPayload | null;
  roomLoadError: string | null;
  settings: ArenaSettingsPayload | null;

  // Catalogs
  catalogSummary: CatalogPayload | null;
  materials: CatalogMaterial[];
  tiles: CatalogTile[];
  propsCatalog: CatalogProp[];
  effectsCatalog: CatalogEffect[];
  catalogLoaded: boolean;

  // Preview, Palettes & Rendering
  palettes: PaletteIndexPayload;
  paletteCache: Record<string, PaletteDataResponse>;
  screens: RenderedScreenInfo[];
  panorama: PanoramaResponse | null;
  renderStatus: RenderStatus;

  // QA, History, Snapshots, Diff, Pins, UAT, Bridge & Logs
  lint: LintResult | null;
  playtest: PlaytestResult | null;
  snapshots: SnapshotEntry[];
  latestDiff: DiffResult | null;
  pins: FeedbackPin[];
  uat: UatState | null;
  bridgeStatus: BridgeStatus | null;
  logs: LogInspectResult | null;
  lastDeployResult: DeployResult | null;

  // 100-step Photoshop Undo/Redo History
  historyEntries: HistoryEntry[];
  historyIndex: number;
  canUndo: boolean;
  canRedo: boolean;

  // UI/Sync Meta
  lightmapVersion: number;
  loading: boolean;
  saving: boolean;
  dirty: boolean;
  error: string | null;
  toast: StudioToast | null;

  // Actions
  bootstrap: () => Promise<void>;
  refreshState: () => Promise<StudioStateResponse | null>;
  loadProjects: () => Promise<ArenaProjectEntry[]>;
  loadCatalog: (force?: boolean) => Promise<void>;
  searchCatalogItems: (params: CatalogSearchParams) => Promise<CatalogSearchItem[]>;
  loadPaletteData: (id: number | string) => Promise<PaletteDataResponse>;

  openProject: (target: string | { roomPath?: string; projectDir?: string }) => Promise<StudioStateResponse | null>;
  createProject: (req: CreateArenaRequest) => Promise<StudioStateResponse | null>;

  applyPatch: (
    ops: ArenaPatchOp[],
    historyLabel?: string,
    options?: ApplyPatchOptions
  ) => Promise<ArenaPatchResponse | null>;
  saveRoom: (label?: string) => Promise<boolean>;

  pushHistory: (label: string, snapshot?: RoomHistorySnapshot) => void;
  undo: () => Promise<void>;
  redo: () => Promise<void>;
  jumpToHistory: (index: number) => Promise<void>;

  saveSettings: (req: ArenaSettingsUpdateRequest) => Promise<ArenaSettingsPayload | null>;
  savePaletteToSettings: (patch: SavePaletteToSettingsRequest) => Promise<ArenaSettingsPayload | null>;

  refreshLintAndPlaytest: () => Promise<void>;
  startRender: (req?: RenderRequest) => Promise<void>;
  pollRenderStatus: () => Promise<RenderStatus | null>;
  generatePanorama: (req?: PanoramaRequest) => Promise<PanoramaResponse | null>;

  createSnapshot: (label?: string, notes?: string) => Promise<SnapshotEntry | null>;
  computeDiff: (snapshotId?: string, afterSnapshotId?: string) => Promise<DiffResult | null>;
  restoreSnapshot: (snapshotId: string) => Promise<boolean>;

  addPin: (pin: {
    x: number;
    y: number;
    layer?: LayerIndex;
    category?: string;
    text: string;
    author?: string;
  }) => Promise<FeedbackPin | null>;
  updatePin: (
    id: string,
    patch: Partial<Pick<FeedbackPin, 'text' | 'category' | 'status' | 'resolutionNote' | 'x' | 'y' | 'layer'>>
  ) => Promise<FeedbackPin | null>;
  deletePin: (id: string) => Promise<boolean>;
  clearResolvedPins: () => Promise<void>;

  deployMod: (req?: DeployRequest) => Promise<DeployResult | null>;
  loadLogs: (params?: LogInspectParams) => Promise<LogInspectResult | null>;
  saveUat: (req: UatActionRequest) => Promise<UatState | null>;
  refreshBridge: () => Promise<BridgeStatus | null>;
  sendBridgeCommand: (req: BridgeSyncRequest) => Promise<BridgeSyncResponse | null>;

  showToast: (message: string, kind?: StudioToast['kind']) => void;
  clearToast: () => void;
  clearError: () => void;
}

function hydrateFromStudioState(
  state: StudioStateResponse,
  resetHistory: boolean
): Partial<ArenaStoreState> {
  const base: Partial<ArenaStoreState> = {
    studioState: state,
    room: state.room,
    roomLoadError: state.roomLoadError,
    settings: state.settings,
    lint: state.lint,
    playtest: state.playtest,
    screens: state.screens,
    palettes: state.palettes,
    pins: state.pins,
    uat: state.uat,
    snapshots: state.snapshots,
    bridgeStatus: state.bridge,
    renderStatus: state.renderStatus,
    lightmapVersion: state.server.lightmapVersion,
    dirty: false,
    error: null,
  };
  if (resetHistory) {
    Object.assign(base, buildInitialHistory(state.room), {
      panorama: null,
      latestDiff: null,
    });
  }
  return base;
}

export const useArenaStore = create<ArenaStoreState>((set, get) => ({
  studioState: null,
  projects: [],
  room: null,
  roomLoadError: null,
  settings: null,

  catalogSummary: null,
  materials: [],
  tiles: [],
  propsCatalog: [],
  effectsCatalog: [],
  catalogLoaded: false,

  palettes: DEFAULT_PALETTES,
  paletteCache: {},
  screens: [],
  panorama: null,
  renderStatus: DEFAULT_RENDER_STATUS,

  lint: null,
  playtest: null,
  snapshots: [],
  latestDiff: null,
  pins: [],
  uat: null,
  bridgeStatus: null,
  logs: null,
  lastDeployResult: null,

  historyEntries: [],
  historyIndex: -1,
  canUndo: false,
  canRedo: false,

  lightmapVersion: 1,
  loading: false,
  saving: false,
  dirty: false,
  error: null,
  toast: null,

  showToast: (message, kind = 'info') => {
    set({ toast: { id: toastCounter++, kind, message } });
  },

  clearToast: () => set({ toast: null }),
  clearError: () => set({ error: null }),

  bootstrap: async () => {
    set({ loading: true, error: null });
    try {
      const [stateRes, projectsRes] = await Promise.all([
        arenaApi.getState(),
        arenaApi.listProjects().catch(() => null),
      ]);
      set({
        ...hydrateFromStudioState(stateRes, true),
        ...(projectsRes ? { projects: projectsRes.projects } : {}),
        loading: false,
      });
      void get().loadCatalog();
    } catch (err) {
      set({ loading: false, error: errorMessage(err) });
    }
  },

  refreshState: async () => {
    set({ loading: true, error: null });
    try {
      const stateRes = await arenaApi.getState();
      const prevPath = get().room?.filePath ?? null;
      const nextPath = stateRes.room?.filePath ?? null;
      set({
        ...hydrateFromStudioState(stateRes, prevPath !== nextPath || get().historyEntries.length === 0),
        loading: false,
      });
      return stateRes;
    } catch (err) {
      set({ loading: false, error: errorMessage(err) });
      return null;
    }
  },

  loadProjects: async () => {
    try {
      const res = await arenaApi.listProjects();
      set({ projects: res.projects });
      return res.projects;
    } catch (err) {
      set({ error: errorMessage(err) });
      return get().projects;
    }
  },

  loadCatalog: async (force = false) => {
    if (get().catalogLoaded && !force) return;
    try {
      const [summaryRes, matsRes, effectsRes, tilesRes, propsRes] = await Promise.all([
        arenaApi.getCatalog(),
        arenaApi.getCatalogMaterials(),
        arenaApi.getCatalogEffects(),
        arenaApi.searchCatalog({ kind: 'tiles', limit: 500 }),
        arenaApi.searchCatalog({ kind: 'props', limit: 500 }),
      ]);
      set({
        catalogSummary: {
          summary: summaryRes.summary,
          categories: summaryRes.categories,
        },
        materials: matsRes.materials,
        effectsCatalog: effectsRes.effects,
        tiles: tilesRes.items.filter((i): i is CatalogTile => i.kind === 'tile'),
        propsCatalog: propsRes.items.filter((i): i is CatalogProp => i.kind === 'prop'),
        catalogLoaded: true,
      });
    } catch (err) {
      set({ error: errorMessage(err) });
    }
  },

  searchCatalogItems: async (params) => {
    const res = await arenaApi.searchCatalog(params);
    return res.items;
  },

  loadPaletteData: async (id) => {
    const key = String(id);
    const cached = get().paletteCache[key];
    if (cached) return cached;
    const data = await arenaApi.getPalette(id);
    set((s) => ({
      paletteCache: { ...s.paletteCache, [key]: data },
    }));
    return data;
  },

  openProject: async (target) => {
    set({ loading: true, error: null });
    try {
      const payload =
        typeof target === 'string'
          ? target.toLowerCase().endsWith('.txt') || target.toLowerCase().endsWith('.rwlz')
            ? { roomPath: target }
            : { projectDir: target }
          : target;
      const stateRes = await arenaApi.openProject(payload);
      set({
        ...hydrateFromStudioState(stateRes, true),
        loading: false,
      });
      get().showToast(`Opened ${stateRes.room?.name ?? 'Arena project'}`, 'success');
      void get().loadProjects();
      return stateRes;
    } catch (err) {
      const msg = errorMessage(err);
      set({ loading: false, error: msg });
      get().showToast(msg, 'error');
      return null;
    }
  },

  createProject: async (req) => {
    set({ loading: true, error: null });
    try {
      const stateRes = await arenaApi.createProject(req);
      set({
        ...hydrateFromStudioState(stateRes, true),
        loading: false,
      });
      get().showToast(`Created Arena "${req.name}"`, 'success');
      void get().loadProjects();
      return stateRes;
    } catch (err) {
      const msg = errorMessage(err);
      set({ loading: false, error: msg });
      get().showToast(msg, 'error');
      return null;
    }
  },

  pushHistory: (label, snapshotOverride) => {
    const room = get().room;
    const snapshot = snapshotOverride ?? (room ? extractRoomSnapshot(room) : null);
    if (!snapshot) return;

    set((state) => {
      const base =
        state.historyIndex >= 0
          ? state.historyEntries.slice(0, state.historyIndex + 1)
          : [];
      const nextEntries: HistoryEntry[] = [
        ...base,
        {
          id: makeHistoryId(),
          label,
          timestamp: Date.now(),
          snapshot,
        },
      ];
      const trimmed =
        nextEntries.length > MAX_HISTORY_STEPS
          ? nextEntries.slice(nextEntries.length - MAX_HISTORY_STEPS)
          : nextEntries;
      const nextIndex = trimmed.length - 1;
      return {
        historyEntries: trimmed,
        historyIndex: nextIndex,
        canUndo: nextIndex > 0,
        canRedo: false,
      };
    });
  },

  applyPatch: (ops, historyLabel = 'Edit Arena', options = {}) => {
    if (!Array.isArray(ops) || ops.length === 0) {
      return Promise.resolve(null);
    }

    return enqueuePatch(async () => {
      set({ saving: true, error: null });
      try {
        const req: ArenaPatchRequest = {
          ops,
          ...(options.createBackupSnapshot !== undefined
            ? { createBackupSnapshot: options.createBackupSnapshot }
            : {}),
          ...(options.forceSnapshot !== undefined ? { forceSnapshot: options.forceSnapshot } : {}),
          ...(options.snapshotLabel ? { snapshotLabel: options.snapshotLabel } : {}),
          ...(options.skipPlaytest !== undefined ? { skipPlaytest: options.skipPlaytest } : {}),
        };
        const res = await arenaApi.patchRoom(req);

        set((state) => ({
          room: res.room,
          lint: res.lint,
          playtest: res.playtest ?? state.playtest,
          snapshots: res.snapshots,
          lightmapVersion: res.lightmapModified
            ? res.lightmapVersion
            : state.lightmapVersion,
          saving: false,
          dirty: true,
        }));

        if (options.recordHistory !== false) {
          get().pushHistory(historyLabel, extractRoomSnapshot(res.room));
        }

        return res;
      } catch (err) {
        const msg = errorMessage(err);
        set({ saving: false, error: msg });
        get().showToast(msg, 'error');
        return null;
      }
    });
  },

  undo: async () => {
    const { historyIndex } = get();
    if (historyIndex <= 0) return;
    await get().jumpToHistory(historyIndex - 1);
  },

  redo: async () => {
    const { historyIndex, historyEntries } = get();
    if (historyIndex < 0 || historyIndex >= historyEntries.length - 1) return;
    await get().jumpToHistory(historyIndex + 1);
  },

  jumpToHistory: async (targetIndex) => {
    const { historyEntries } = get();
    if (targetIndex < 0 || targetIndex >= historyEntries.length) return;
    const entry = historyEntries[targetIndex];
    const res = await get().applyPatch(
      [{ op: 'restore_room_state', room: entry.snapshot }],
      entry.label,
      { recordHistory: false, createBackupSnapshot: false }
    );
    if (res) {
      set((state) => ({
        historyIndex: targetIndex,
        canUndo: targetIndex > 0,
        canRedo: targetIndex < state.historyEntries.length - 1,
      }));
    }
  },

  saveRoom: async (label) => {
    set({ saving: true, error: null });
    try {
      await arenaApi.saveRoom(label);
      set({ saving: false, dirty: false });
      get().showToast('Room saved to disk', 'success');
      return true;
    } catch (err) {
      const msg = errorMessage(err);
      set({ saving: false, error: msg });
      get().showToast(msg, 'error');
      return false;
    }
  },

  saveSettings: async (req) => {
    set({ saving: true, error: null });
    try {
      const res = await arenaApi.updateSettings(req);
      set({ settings: res.data, saving: false });
      get().showToast('Arena settings saved', 'success');
      return res.data;
    } catch (err) {
      const msg = errorMessage(err);
      set({ saving: false, error: msg });
      get().showToast(msg, 'error');
      return null;
    }
  },

  savePaletteToSettings: async (patch) => {
    set({ saving: true, error: null });
    try {
      const res = await arenaApi.savePaletteToSettings(patch);
      set({ settings: res.data, saving: false });
      get().showToast(`Saved Palette ${patch.palette} to _settings.txt`, 'success');
      return res.data;
    } catch (err) {
      const msg = errorMessage(err);
      set({ saving: false, error: msg });
      get().showToast(msg, 'error');
      return null;
    }
  },

  refreshLintAndPlaytest: async () => {
    try {
      const [lintRes, playtestRes] = await Promise.all([
        arenaApi.runLint(),
        arenaApi.runPlaytest(),
      ]);
      set({ lint: lintRes.lint, playtest: playtestRes.playtest });
    } catch (err) {
      set({ error: errorMessage(err) });
    }
  },

  startRender: async (req) => {
    const camCount = get().room?.cameras.length ?? 0;
    set({
      renderStatus: {
        ...get().renderStatus,
        state: 'rendering',
        phase: 'initializing',
        percent: 2,
        currentCamera: 0,
        completedCameras: 0,
        totalCameras: camCount,
        etaMs: null,
        message:
          camCount > 0
            ? `Launching Drizzle for ${camCount} camera${camCount === 1 ? '' : 's'}…`
            : 'Launching Drizzle renderer…',
        lastLogLine: null,
        startedAt: new Date().toISOString(),
        finishedAt: null,
        elapsedMs: 0,
        error: null,
      },
      error: null,
    });
    try {
      const res = await arenaApi.startRender(req);
      set({
        screens: res.screens,
        renderStatus: res.status,
      });
      get().showToast(
        `Drizzle render finished (${res.outputPngs.length} screen${res.outputPngs.length === 1 ? '' : 's'} in ${(res.elapsedMs / 1000).toFixed(1)}s)`,
        'success'
      );
    } catch (err) {
      const msg = errorMessage(err);
      set({
        renderStatus: {
          ...get().renderStatus,
          state: 'error',
          finishedAt: new Date().toISOString(),
          error: msg,
        },
        error: msg,
      });
      get().showToast(`Drizzle render failed: ${msg}`, 'error');
    }
  },

  pollRenderStatus: async () => {
    try {
      const res = await arenaApi.getRenderStatus();
      set({ renderStatus: res.status });
      if (res.status.state === 'done') {
        const screensRes = await arenaApi.getScreens();
        set({ screens: screensRes.screens });
      }
      return res.status;
    } catch {
      return null;
    }
  },

  generatePanorama: async (req) => {
    set({ loading: true, error: null });
    try {
      const res = await arenaApi.buildPanorama(req);
      set({ panorama: res, screens: res.screens, loading: false });
      get().showToast(`Stitched ${res.screenCount}-camera panorama (${res.width}×${res.height})`, 'success');
      return res;
    } catch (err) {
      const msg = errorMessage(err);
      set({ loading: false, error: msg });
      get().showToast(msg, 'error');
      return null;
    }
  },

  createSnapshot: async (label, notes) => {
    set({ saving: true, error: null });
    try {
      const res = await arenaApi.createSnapshot({ label, notes });
      set({ snapshots: res.snapshots, saving: false });
      get().showToast(`Snapshot "${res.snapshot.label}" created`, 'success');
      return res.snapshot;
    } catch (err) {
      const msg = errorMessage(err);
      set({ saving: false, error: msg });
      get().showToast(msg, 'error');
      return null;
    }
  },

  computeDiff: async (snapshotId, afterSnapshotId) => {
    set({ loading: true, error: null });
    try {
      const res = await arenaApi.diffSnapshots({
        beforeSnapshotId: snapshotId,
        afterSnapshotId,
      });
      set({ latestDiff: res.diff, loading: false });
      return res.diff;
    } catch (err) {
      const msg = errorMessage(err);
      set({ loading: false, error: msg });
      get().showToast(msg, 'error');
      return null;
    }
  },

  restoreSnapshot: async (snapshotId) => {
    set({ saving: true, error: null });
    try {
      const res = await arenaApi.restoreSnapshot(snapshotId);
      set({
        room: res.room,
        lint: res.lint,
        playtest: res.playtest ?? get().playtest,
        snapshots: res.snapshots,
        lightmapVersion: res.lightmapVersion,
        saving: false,
        dirty: false,
      });
      get().pushHistory(`Restore ${snapshotId}`, extractRoomSnapshot(res.room));
      get().showToast('Snapshot restored (pre-restore backup saved)', 'success');
      return true;
    } catch (err) {
      const msg = errorMessage(err);
      set({ saving: false, error: msg });
      get().showToast(msg, 'error');
      return false;
    }
  },

  addPin: async (pin) => {
    try {
      const res = await arenaApi.mutatePin({ action: 'add', ...pin });
      set({ pins: res.pins });
      get().showToast('Feedback pin added', 'success');
      return res.pin ?? null;
    } catch (err) {
      const msg = errorMessage(err);
      set({ error: msg });
      get().showToast(msg, 'error');
      return null;
    }
  },

  updatePin: async (id, patch) => {
    try {
      const action =
        patch.status === 'resolved'
          ? 'resolve'
          : patch.status === 'open'
            ? 'reopen'
            : 'update';
      const res = await arenaApi.mutatePin({ action, id, ...patch });
      set({ pins: res.pins });
      return res.pin ?? null;
    } catch (err) {
      set({ error: errorMessage(err) });
      return null;
    }
  },

  deletePin: async (id) => {
    try {
      const res = await arenaApi.mutatePin({ action: 'delete', id });
      set({ pins: res.pins });
      return true;
    } catch (err) {
      set({ error: errorMessage(err) });
      return false;
    }
  },

  clearResolvedPins: async () => {
    try {
      const res = await arenaApi.mutatePin({ action: 'clear_resolved' });
      set({ pins: res.pins });
      get().showToast('Cleared resolved pins', 'info');
    } catch (err) {
      set({ error: errorMessage(err) });
    }
  },

  deployMod: async (req = {}) => {
    set({ saving: true, error: null });
    try {
      const res = await arenaApi.deployMod(req);
      set({ lastDeployResult: res, saving: false });
      if (res.ok) {
        get().showToast(
          res.deployedPath
            ? `Deployed mod to ${res.deployedPath}`
            : `Packaged Arena mod (${res.thumbnailGenerated.length} thumbs generated)`,
          'success'
        );
      } else {
        get().showToast(`Packaging reported ${res.errors.length} error(s)`, 'warning');
      }
      return res;
    } catch (err) {
      const msg = errorMessage(err);
      set({ saving: false, error: msg });
      get().showToast(msg, 'error');
      return null;
    }
  },

  loadLogs: async (params) => {
    set({ loading: true, error: null });
    try {
      const res = await arenaApi.inspectLogs(params);
      set({ logs: res, loading: false });
      return res;
    } catch (err) {
      const msg = errorMessage(err);
      set({ loading: false, error: msg });
      return null;
    }
  },

  saveUat: async (req) => {
    try {
      const res = await arenaApi.mutateUat(req);
      set({ uat: res.uat });
      return res.uat;
    } catch (err) {
      set({ error: errorMessage(err) });
      return null;
    }
  },

  refreshBridge: async () => {
    try {
      const res = await arenaApi.getBridgeStatus();
      set({ bridgeStatus: res.bridge });
      return res.bridge;
    } catch (err) {
      set({ error: errorMessage(err) });
      return null;
    }
  },

  sendBridgeCommand: async (req) => {
    try {
      const res = await arenaApi.syncBridge(req);
      if (res.bridge) set({ bridgeStatus: res.bridge });
      if (res.ok) {
        get().showToast(`Rained Bridge: ${req.action} ok`, 'success');
      } else if (res.message) {
        get().showToast(res.message, 'warning');
      }
      return res;
    } catch (err) {
      const msg = errorMessage(err);
      set({ error: msg });
      get().showToast(msg, 'error');
      return null;
    }
  },
}));
