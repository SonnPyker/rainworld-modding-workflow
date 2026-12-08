/**
 * Typed HTTP API client for Rain World Arena Studio.
 *
 * Covers every Arena-only `/api/*` endpoint locked in `shared/types.ts`
 * with structured error handling and image URL helpers.
 */

import type {
  ApiErrorResponse,
  ArenaPatchRequest,
  ArenaPatchResponse,
  ArenaRoomPayload,
  ArenaSettingsResponse,
  ArenaSettingsUpdateRequest,
  BridgeStatus,
  BridgeSyncRequest,
  BridgeSyncResponse,
  CatalogEffect,
  CatalogMaterial,
  CatalogPayload,
  CatalogSearchResponse,
  CreateArenaRequest,
  CreateSnapshotRequest,
  DeployRequest,
  DeployResult,
  DiffRequest,
  DiffResult,
  EffectGroup,
  FeedbackPin,
  FeedbackPinActionRequest,
  HealthResponse,
  LintResult,
  LogInspectResult,
  MaterialCategory,
  PaletteDataResponse,
  PaletteIndexPayload,
  PanoramaRequest,
  PanoramaResponse,
  PlaytestResult,
  ProjectListResponse,
  RenderedScreenInfo,
  RenderRequest,
  RenderResponse,
  RenderStatus,
  SaveLevelResult,
  SavePaletteToSettingsRequest,
  SnapshotEntry,
  StudioStateResponse,
  UatActionRequest,
  UatItem,
  UatState,
} from '@shared/types';

export class ApiError extends Error {
  public readonly status: number;
  public readonly details?: unknown;

  constructor(status: number, message: string, details?: unknown) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.details = details;
  }
}

export function buildQuery(
  params: Record<string, string | number | boolean | null | undefined>
): string {
  const qs = new URLSearchParams();
  for (const [key, val] of Object.entries(params)) {
    if (val === undefined || val === null || val === '') continue;
    qs.set(key, String(val));
  }
  const encoded = qs.toString();
  return encoded ? `?${encoded}` : '';
}

async function requestJson<T>(url: string, init?: RequestInit): Promise<T> {
  const headers: Record<string, string> = {
    Accept: 'application/json',
    ...(init?.body !== undefined ? { 'Content-Type': 'application/json' } : {}),
  };

  const response = await fetch(url, {
    ...init,
    headers: {
      ...headers,
      ...(init?.headers as Record<string, string> | undefined),
    },
  });

  const text = await response.text();
  let parsed: unknown = null;
  if (text) {
    try {
      parsed = JSON.parse(text);
    } catch {
      if (!response.ok) {
        throw new ApiError(response.status, text.slice(0, 300) || response.statusText);
      }
      throw new ApiError(response.status, `Invalid JSON response from ${url}`);
    }
  }

  if (!response.ok) {
    const errObj = parsed as Partial<ApiErrorResponse> | null;
    throw new ApiError(
      response.status,
      errObj?.error || response.statusText || `Request failed (${response.status})`,
      errObj?.details
    );
  }

  return parsed as T;
}

// ============================================================================
// Binary Image & Asset URL Helpers
// ============================================================================

export function getLightmapUrl(version?: number): string {
  return `/api/lightmap${buildQuery({ t: version ?? Date.now() })}`;
}

export function getScreenUrl(file: string, bust?: number): string {
  return `/api/screen${buildQuery({ file, t: bust })}`;
}

export function getPaletteUrl(id: number | string): string {
  return `/api/palette/${encodeURIComponent(String(id))}`;
}

// ============================================================================
// System & Arena Projects
// ============================================================================

export function getHealth(): Promise<HealthResponse> {
  return requestJson<HealthResponse>('/api/health');
}

export function getState(): Promise<StudioStateResponse> {
  return requestJson<StudioStateResponse>('/api/state');
}

export function listProjects(): Promise<ProjectListResponse> {
  return requestJson<ProjectListResponse>('/api/projects');
}

export function openProject(params: {
  roomPath?: string;
  projectDir?: string;
}): Promise<StudioStateResponse> {
  return requestJson<StudioStateResponse>('/api/project/open', {
    method: 'POST',
    body: JSON.stringify(params),
  });
}

export function createProject(req: CreateArenaRequest): Promise<StudioStateResponse> {
  return requestJson<StudioStateResponse>('/api/project/create', {
    method: 'POST',
    body: JSON.stringify(req),
  });
}

// ============================================================================
// Arena Room Editing & Persistence
// ============================================================================

export function getRoom(): Promise<{ ok: true; room: ArenaRoomPayload }> {
  return requestJson<{ ok: true; room: ArenaRoomPayload }>('/api/room');
}

export function patchRoom(req: ArenaPatchRequest): Promise<ArenaPatchResponse> {
  return requestJson<ArenaPatchResponse>('/api/room/patch', {
    method: 'POST',
    body: JSON.stringify(req),
  });
}

export function saveRoom(label?: string): Promise<{ ok: true; saved: SaveLevelResult }> {
  return requestJson<{ ok: true; saved: SaveLevelResult }>('/api/room/save', {
    method: 'POST',
    body: JSON.stringify(label ? { label } : {}),
  });
}

// ============================================================================
// Catalog (Materials, Tiles, Props, Effects)
// ============================================================================

export function getCatalog(): Promise<{ ok: true } & CatalogPayload> {
  return requestJson<{ ok: true } & CatalogPayload>('/api/catalog');
}

export interface CatalogSearchParams {
  kind?: 'all' | 'materials' | 'tiles' | 'props' | 'effects';
  query?: string;
  category?: string;
  tag?: string;
  type?: string;
  limit?: number;
  offset?: number;
}

export function searchCatalog(params: CatalogSearchParams = {}): Promise<CatalogSearchResponse> {
  return requestJson<CatalogSearchResponse>(
    `/api/catalog/search${buildQuery({
      kind: params.kind,
      query: params.query,
      category: params.category,
      tag: params.tag,
      type: params.type,
      limit: params.limit,
      offset: params.offset,
    })}`
  );
}

export function getCatalogMaterials(): Promise<{
  ok: true;
  categories: MaterialCategory[];
  materials: CatalogMaterial[];
}> {
  return requestJson('/api/catalog/materials');
}

export function getCatalogEffects(): Promise<{
  ok: true;
  groups: EffectGroup[];
  effects: CatalogEffect[];
}> {
  return requestJson('/api/catalog/effects');
}

// ============================================================================
// Arena Gameplay & Settings (`*_settings.txt` & `*_arena.txt`)
// ============================================================================

export function getSettings(): Promise<ArenaSettingsResponse> {
  return requestJson<ArenaSettingsResponse>('/api/settings');
}

export function updateSettings(req: ArenaSettingsUpdateRequest): Promise<ArenaSettingsResponse> {
  return requestJson<ArenaSettingsResponse>('/api/settings', {
    method: 'PUT',
    body: JSON.stringify(req),
  });
}

export function savePaletteToSettings(
  req: SavePaletteToSettingsRequest
): Promise<ArenaSettingsResponse> {
  return requestJson<ArenaSettingsResponse>('/api/settings/palette', {
    method: 'POST',
    body: JSON.stringify(req),
  });
}

// ============================================================================
// Palettes, Rendered Screens, Drizzle Render & Panorama Stitcher
// ============================================================================

export function getPalettes(): Promise<{ ok: true } & PaletteIndexPayload> {
  return requestJson<{ ok: true } & PaletteIndexPayload>('/api/palettes');
}

export function getPalette(id: number | string): Promise<PaletteDataResponse> {
  return requestJson<PaletteDataResponse>(getPaletteUrl(id));
}

export function getScreens(): Promise<{ ok: true; screens: RenderedScreenInfo[] }> {
  return requestJson<{ ok: true; screens: RenderedScreenInfo[] }>('/api/screens');
}

export function startRender(req: RenderRequest = {}): Promise<RenderResponse> {
  return requestJson<RenderResponse>('/api/render', {
    method: 'POST',
    body: JSON.stringify(req),
  });
}

export function getRenderStatus(): Promise<{ ok: true; status: RenderStatus }> {
  return requestJson<{ ok: true; status: RenderStatus }>('/api/render/status');
}

export function buildPanorama(req: PanoramaRequest = {}): Promise<PanoramaResponse> {
  return requestJson<PanoramaResponse>('/api/panorama', {
    method: 'POST',
    body: JSON.stringify(req),
  });
}

// ============================================================================
// QA: Lint, Playtest, Snapshots, Semantic Diff & Feedback Pins
// ============================================================================

export function runLint(): Promise<{ ok: true; lint: LintResult }> {
  return requestJson<{ ok: true; lint: LintResult }>('/api/lint', {
    method: 'POST',
    body: JSON.stringify({}),
  });
}

export function runPlaytest(): Promise<{ ok: true; playtest: PlaytestResult }> {
  return requestJson<{ ok: true; playtest: PlaytestResult }>('/api/playtest', {
    method: 'POST',
    body: JSON.stringify({}),
  });
}

export function listSnapshots(): Promise<{ ok: true; snapshots: SnapshotEntry[] }> {
  return requestJson<{ ok: true; snapshots: SnapshotEntry[] }>('/api/snapshots');
}

export function createSnapshot(
  req: CreateSnapshotRequest = {}
): Promise<{ ok: true; snapshot: SnapshotEntry; snapshots: SnapshotEntry[] }> {
  return requestJson('/api/snapshots', {
    method: 'POST',
    body: JSON.stringify(req),
  });
}

export function diffSnapshots(req: DiffRequest = {}): Promise<{ ok: true; diff: DiffResult }> {
  return requestJson<{ ok: true; diff: DiffResult }>('/api/snapshots/diff', {
    method: 'POST',
    body: JSON.stringify(req),
  });
}

export function restoreSnapshot(snapshotId: string): Promise<ArenaPatchResponse> {
  return requestJson<ArenaPatchResponse>('/api/snapshots/restore', {
    method: 'POST',
    body: JSON.stringify({ snapshotId }),
  });
}

export function listPins(): Promise<{ ok: true; pins: FeedbackPin[] }> {
  return requestJson<{ ok: true; pins: FeedbackPin[] }>('/api/pins');
}

export function mutatePin(
  req: FeedbackPinActionRequest
): Promise<{ ok: true; action: string; pin?: FeedbackPin; pins: FeedbackPin[] }> {
  return requestJson('/api/pins', {
    method: 'POST',
    body: JSON.stringify(req),
  });
}

// ============================================================================
// Safe Deploy, Rain World Log Inspector, UAT Checklist & Live Rained Bridge
// ============================================================================

export function deployMod(req: DeployRequest = {}): Promise<DeployResult> {
  return requestJson<DeployResult>('/api/deploy', {
    method: 'POST',
    body: JSON.stringify(req),
  });
}

export interface LogInspectParams {
  modId?: string;
  query?: string;
  onlyErrors?: boolean;
  tail?: number;
}

export function inspectLogs(params: LogInspectParams = {}): Promise<LogInspectResult> {
  return requestJson<LogInspectResult>(
    `/api/logs${buildQuery({
      modId: params.modId,
      query: params.query,
      onlyErrors: params.onlyErrors,
      tail: params.tail,
    })}`
  );
}

export function getUat(): Promise<{ ok: true; uat: UatState }> {
  return requestJson<{ ok: true; uat: UatState }>('/api/uat');
}

export function mutateUat(
  req: UatActionRequest
): Promise<{ ok: true; item?: UatItem; uat: UatState }> {
  return requestJson('/api/uat', {
    method: 'POST',
    body: JSON.stringify(req),
  });
}

export function getBridgeStatus(): Promise<{ ok: true; bridge: BridgeStatus }> {
  return requestJson<{ ok: true; bridge: BridgeStatus }>('/api/bridge/status');
}

export function syncBridge(req: BridgeSyncRequest): Promise<BridgeSyncResponse> {
  return requestJson<BridgeSyncResponse>('/api/bridge/sync', {
    method: 'POST',
    body: JSON.stringify(req),
  });
}

export const arenaApi = {
  getLightmapUrl,
  getScreenUrl,
  getPaletteUrl,
  getHealth,
  getState,
  listProjects,
  openProject,
  createProject,
  getRoom,
  patchRoom,
  saveRoom,
  getCatalog,
  searchCatalog,
  getCatalogMaterials,
  getCatalogEffects,
  getSettings,
  updateSettings,
  savePaletteToSettings,
  getPalettes,
  getPalette,
  getScreens,
  startRender,
  getRenderStatus,
  buildPanorama,
  runLint,
  runPlaytest,
  listSnapshots,
  createSnapshot,
  diffSnapshots,
  restoreSnapshot,
  listPins,
  mutatePin,
  deployMod,
  inspectLogs,
  getUat,
  mutateUat,
  getBridgeStatus,
  syncBridge,
};
