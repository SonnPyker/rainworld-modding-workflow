/**
 * Typed HTTP client for Rain World Creature Studio backend API (`127.0.0.1:4176`).
 */

import { API_ROUTES } from '@shared/constants';
import type {
  BuildResult,
  CreateProjectInput,
  CreatureProject,
  DeployResult,
  EnvInfo,
  ExportSourceResponse,
  GenerateResponse,
  LogInspectResult,
  NormalizePpuResponse,
  PalettesListResponse,
  PpuAuditResponse,
  PreviewRoomInfo,
  PreviewRoomsResponse,
  ProjectSummary,
  RainWorldPaletteInfo,
  SfxSynthRequest,
  SfxSynthResponse,
  SfxUploadRequest,
  SpriteUploadRequest,
  SpriteUploadResponse,
  UatChecklistItem,
  UatState,
} from '@shared/types';

export class ApiError extends Error {
  readonly status: number;
  readonly details?: unknown;

  constructor(message: string, status: number, details?: unknown) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.details = details;
  }
}

async function requestJson<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      ...(init?.headers ?? {}),
    },
  });

  const text = await response.text();
  let parsed: unknown = null;
  if (text.length > 0) {
    try {
      parsed = JSON.parse(text);
    } catch {
      parsed = text;
    }
  }

  if (!response.ok) {
    const errObj = parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : null;
    const msg =
      (typeof errObj?.error === 'string' && errObj.error) ||
      (typeof errObj?.message === 'string' && errObj.message) ||
      `Request failed (${response.status} ${response.statusText})`;
    throw new ApiError(msg, response.status, parsed);
  }

  return parsed as T;
}

function unwrapField<T>(payload: unknown, key: string): T {
  if (payload && typeof payload === 'object' && key in (payload as Record<string, unknown>)) {
    return (payload as Record<string, unknown>)[key] as T;
  }
  return payload as T;
}

export const studioApi = {
  async getEnv(): Promise<EnvInfo> {
    return requestJson<EnvInfo>(API_ROUTES.ENV);
  },

  async listProjects(): Promise<ProjectSummary[]> {
    const raw = await requestJson<ProjectSummary[] | { projects: ProjectSummary[] }>(
      API_ROUTES.PROJECTS,
    );
    return Array.isArray(raw) ? raw : raw.projects ?? [];
  },

  async getProject(id: string): Promise<CreatureProject> {
    const raw = await requestJson<CreatureProject | { project: CreatureProject }>(
      API_ROUTES.PROJECT(id),
    );
    return unwrapField<CreatureProject>(raw, 'project');
  },

  async createProject(input: CreateProjectInput): Promise<CreatureProject> {
    const raw = await requestJson<CreatureProject | { project: CreatureProject }>(
      API_ROUTES.PROJECTS,
      {
        method: 'POST',
        body: JSON.stringify(input),
      },
    );
    return unwrapField<CreatureProject>(raw, 'project');
  },

  async updateProject(id: string, project: CreatureProject): Promise<CreatureProject> {
    const raw = await requestJson<CreatureProject | { project: CreatureProject }>(
      API_ROUTES.PROJECT(id),
      {
        method: 'PUT',
        body: JSON.stringify(project),
      },
    );
    return unwrapField<CreatureProject>(raw, 'project');
  },

  async deleteProject(id: string): Promise<{ ok: boolean }> {
    return requestJson<{ ok: boolean }>(API_ROUTES.PROJECT(id), {
      method: 'DELETE',
    });
  },

  async duplicateProject(id: string): Promise<CreatureProject> {
    const raw = await requestJson<CreatureProject | { project: CreatureProject }>(
      API_ROUTES.PROJECT_DUPLICATE(id),
      {
        method: 'POST',
        body: JSON.stringify({}),
      },
    );
    return unwrapField<CreatureProject>(raw, 'project');
  },

  async generateCode(id: string, projectOverride?: CreatureProject): Promise<GenerateResponse> {
    return requestJson<GenerateResponse>(API_ROUTES.PROJECT_GENERATE(id), {
      method: 'POST',
      body: JSON.stringify(projectOverride ? { project: projectOverride } : {}),
    });
  },

  async exportSource(id: string): Promise<ExportSourceResponse> {
    return requestJson<ExportSourceResponse>(API_ROUTES.PROJECT_EXPORT_SOURCE(id), {
      method: 'POST',
      body: JSON.stringify({}),
    });
  },

  async uploadSprite(id: string, payload: SpriteUploadRequest): Promise<SpriteUploadResponse> {
    return requestJson<SpriteUploadResponse>(API_ROUTES.PROJECT_SPRITES(id), {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  async buildProject(id: string): Promise<BuildResult> {
    return requestJson<BuildResult>(API_ROUTES.PROJECT_BUILD(id), {
      method: 'POST',
      body: JSON.stringify({}),
    });
  },

  async deployProject(id: string, autoBuild = false): Promise<DeployResult> {
    return requestJson<DeployResult>(API_ROUTES.PROJECT_DEPLOY(id), {
      method: 'POST',
      body: JSON.stringify({ autoBuild }),
    });
  },

  async inspectLogs(modId?: string): Promise<LogInspectResult> {
    const qs = modId ? `?modId=${encodeURIComponent(modId)}` : '';
    return requestJson<LogInspectResult>(`${API_ROUTES.LOGS}${qs}`);
  },

  async getUat(id: string): Promise<UatState> {
    const raw = await requestJson<UatState | { uat: UatState }>(API_ROUTES.PROJECT_UAT(id));
    return unwrapField<UatState>(raw, 'uat');
  },

  async updateUat(id: string, items: UatChecklistItem[]): Promise<UatState> {
    const raw = await requestJson<UatState | { uat: UatState }>(API_ROUTES.PROJECT_UAT(id), {
      method: 'PUT',
      body: JSON.stringify({ items }),
    });
    return unwrapField<UatState>(raw, 'uat');
  },

  async getPalettes(): Promise<RainWorldPaletteInfo[]> {
    const raw = await requestJson<RainWorldPaletteInfo[] | PalettesListResponse>(
      API_ROUTES.PALETTES,
    );
    return Array.isArray(raw) ? raw : raw.palettes ?? [];
  },

  async getPreviewRooms(): Promise<PreviewRoomInfo[]> {
    const raw = await requestJson<PreviewRoomInfo[] | PreviewRoomsResponse>(
      API_ROUTES.PREVIEW_ROOMS,
    );
    return Array.isArray(raw) ? raw : raw.rooms ?? [];
  },

  async getPpuAudit(projectId: string): Promise<PpuAuditResponse> {
    return requestJson<PpuAuditResponse>(API_ROUTES.PROJECT_PPU_AUDIT(projectId));
  },

  async normalizePpu(projectId: string): Promise<NormalizePpuResponse> {
    return requestJson<NormalizePpuResponse>(API_ROUTES.PROJECT_NORMALIZE_PPU(projectId), {
      method: 'POST',
      body: JSON.stringify({}),
    });
  },

  async uploadSfx(
    projectId: string,
    payload: SfxUploadRequest,
  ): Promise<{ project: CreatureProject; fileName: string; url: string }> {
    return requestJson<{ project: CreatureProject; fileName: string; url: string }>(
      API_ROUTES.PROJECT_SFX_UPLOAD(projectId),
      {
        method: 'POST',
        body: JSON.stringify(payload),
      },
    );
  },

  async synthesizeSfx(projectId: string, payload: SfxSynthRequest): Promise<SfxSynthResponse> {
    return requestJson<SfxSynthResponse>(API_ROUTES.PROJECT_SFX_SYNTH(projectId), {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },
};
