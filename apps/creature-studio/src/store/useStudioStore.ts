/**
 * Central Zustand store for Rain World Creature Studio.
 * Coordinates project state, undo/redo history, API calls, live codegen,
 * dotnet build, safe deploy, Rain World log inspection, sprite uploads, and UAT state.
 */

import { create } from 'zustand';
import { createDefaultUatChecklist, getEffectiveLocomotionRig } from '@shared/constants';
import { normalizeRequirementsForTier } from '@shared/schema';
import type {
  BuildResult,
  CreateProjectInput,
  CreatureProject,
  DeployResult,
  EnvInfo,
  ExportSourceResponse,
  GenerateResponse,
  LogInspectResult,
  PpuAuditResponse,
  PreviewRoomInfo,
  ProjectSummary,
  RainWorldPaletteInfo,
  SfxSynthRequest,
  SfxSynthResponse,
  SfxUploadRequest,
  SpriteUploadRequest,
  SpriteUploadResponse,
  UatChecklistItem,
} from '@shared/types';
import { studioApi } from '../api/client';

export type StudioTab =
  | 'anatomy'
  | 'render'
  | 'stats'
  | 'relationships'
  | 'ai'
  | 'sfx'
  | 'sandbox'
  | 'code'
  | 'deploy';

export type StudioToastKind = 'info' | 'success' | 'warning' | 'error';

export interface StudioToast {
  id: string;
  kind: StudioToastKind;
  message: string;
}

export type SpriteSlot = 'sandboxIcon' | 'bodyAtlas';
export type SpriteUploadPayload = Omit<SpriteUploadRequest, 'target'>;

const MAX_UNDO_HISTORY = 60;

function toProjectSummary(p: CreatureProject): ProjectSummary {
  return {
    id: p.id,
    modId: p.modId,
    name: p.name,
    author: p.author,
    version: p.version,
    tier: p.tier,
    updatedAt: p.updatedAt,
    bodyChunkCount: p.anatomy.bodyChunks.length,
    hasCustomIcon: Boolean(
      p.anatomy.sprites.sandboxIcon.dataUrl || p.anatomy.sprites.sandboxIcon.fileName,
    ),
    accentColor: p.anatomy.palette.accentColor,
    customSourceLock: Boolean(p.customSourceLock),
  };
}

function getErrorMessage(err: unknown, fallback: string): string {
  if (err instanceof Error && err.message) return err.message;
  return fallback;
}

let toastCounter = 0;

export interface StudioState {
  // Core domain state
  env: EnvInfo | null;
  projects: ProjectSummary[];
  activeProject: CreatureProject | null;
  activeTab: StudioTab;
  dirty: boolean;
  loading: boolean;
  saving: boolean;

  // Undo / redo history
  _historyPast: CreatureProject[];
  _historyFuture: CreatureProject[];
  canUndo: boolean;
  canRedo: boolean;

  // Codegen, Export, Build, Deploy, Logs, UAT
  generatedCode: GenerateResponse | null;
  generating: boolean;
  exportResult: ExportSourceResponse | null;
  exporting: boolean;
  buildResult: BuildResult | null;
  building: boolean;
  deployResult: DeployResult | null;
  deploying: boolean;
  updatingMod: boolean;
  logs: LogInspectResult | null;
  loadingLogs: boolean;
  uatChecklist: UatChecklistItem[];
  uatUpdatedAt: string | null;
  savingUat: boolean;

  // Rain World In-Game Render Preview assets & PPU Audit
  rwPalettes: RainWorldPaletteInfo[];
  previewRooms: PreviewRoomInfo[];
  loadingRenderAssets: boolean;
  ppuAudit: PpuAuditResponse | null;
  auditingPpu: boolean;
  normalizingPpu: boolean;
  synthesizingSfx: boolean;
  uploadingSfx: boolean;

  // Shell & Canvas UI coordination
  toast: StudioToast | null;
  wizardOpen: boolean;
  selectedChunkId: string | null;
  selectedAppendageId: string | null;

  // Actions
  init: () => Promise<void>;
  selectProject: (id: string) => Promise<void>;
  createProject: (input: CreateProjectInput) => Promise<CreatureProject | null>;
  deleteProject: (id: string) => Promise<boolean>;
  duplicateProject: (id: string) => Promise<CreatureProject | null>;
  setActiveTab: (tab: StudioTab) => void;
  setWizardOpen: (open: boolean) => void;
  setSelectedChunkId: (id: string | null) => void;
  setSelectedAppendageId: (id: string | null) => void;
  mutateProject: (updater: (draft: CreatureProject) => CreatureProject) => void;
  saveProject: () => Promise<CreatureProject | null>;
  undo: () => void;
  redo: () => void;
  generateCode: () => Promise<GenerateResponse | null>;
  exportSource: () => Promise<ExportSourceResponse | null>;
  buildProject: () => Promise<BuildResult | null>;
  deployProject: (autoBuild?: boolean) => Promise<DeployResult | null>;
  toggleCustomSourceLock: () => Promise<void>;
  oneClickUpdateMod: () => Promise<void>;
  fetchLogs: (modId?: string) => Promise<LogInspectResult | null>;
  updateUatChecklist: (items: UatChecklistItem[]) => Promise<UatChecklistItem[] | null>;
  uploadSprite: (
    slot: SpriteSlot,
    payload: SpriteUploadPayload,
  ) => Promise<SpriteUploadResponse | null>;
  loadRenderAssets: (force?: boolean) => Promise<void>;
  fetchPpuAudit: () => Promise<void>;
  normalizeProjectPpu: () => Promise<void>;
  togglePpuLock: () => Promise<void>;
  synthesizeProjectSfx: (req: SfxSynthRequest) => Promise<SfxSynthResponse | null>;
  uploadProjectSfx: (req: SfxUploadRequest) => Promise<boolean>;
  notify: (kind: StudioToastKind, message: string) => void;
  clearToast: () => void;
}

export const useStudioStore = create<StudioState>((set, get) => ({
  env: null,
  projects: [],
  activeProject: null,
  activeTab: 'anatomy',
  dirty: false,
  loading: false,
  saving: false,

  _historyPast: [],
  _historyFuture: [],
  canUndo: false,
  canRedo: false,

  generatedCode: null,
  generating: false,
  exportResult: null,
  exporting: false,
  buildResult: null,
  building: false,
  deployResult: null,
  deploying: false,
  updatingMod: false,
  logs: null,
  loadingLogs: false,
  uatChecklist: [],
  uatUpdatedAt: null,
  savingUat: false,

  rwPalettes: [],
  previewRooms: [],
  loadingRenderAssets: false,
  ppuAudit: null,
  auditingPpu: false,
  normalizingPpu: false,
  synthesizingSfx: false,
  uploadingSfx: false,

  toast: null,
  wizardOpen: false,
  selectedChunkId: null,
  selectedAppendageId: null,

  notify(kind, message) {
    toastCounter += 1;
    const id = `toast-${Date.now()}-${toastCounter}`;
    set({ toast: { id, kind, message } });
  },

  clearToast() {
    set({ toast: null });
  },

  setActiveTab(tab) {
    set({ activeTab: tab });
    if (tab === 'render') {
      void get().loadRenderAssets();
      void get().fetchPpuAudit();
    } else if (tab === 'deploy') {
      void get().fetchPpuAudit();
    }
  },

  setWizardOpen(open) {
    set({ wizardOpen: open });
  },

  setSelectedChunkId(id) {
    set({ selectedChunkId: id, ...(id ? { selectedAppendageId: null } : {}) });
  },

  setSelectedAppendageId(id) {
    set({ selectedAppendageId: id, ...(id ? { selectedChunkId: null } : {}) });
  },

  async init() {
    set({ loading: true });
    try {
      const [env, projects] = await Promise.all([
        studioApi.getEnv().catch(() => null),
        studioApi.listProjects(),
      ]);
      set({ env, projects });
      void get().loadRenderAssets();

      if (projects.length > 0) {
        await get().selectProject(projects[0].id);
      } else {
        set({
          activeProject: null,
          uatChecklist: [],
          uatUpdatedAt: null,
          loading: false,
        });
      }
    } catch (err) {
      set({ loading: false });
      get().notify('error', getErrorMessage(err, 'Failed to initialize Creature Studio'));
    }
  },

  async selectProject(id) {
    set({ loading: true });
    try {
      const project = await studioApi.getProject(id);
      const uat = await studioApi.getUat(id).catch(() => ({
        projectId: id,
        updatedAt: new Date().toISOString(),
        items: createDefaultUatChecklist(project.tier),
      }));

      set({
        activeProject: project,
        dirty: false,
        loading: false,
        _historyPast: [],
        _historyFuture: [],
        canUndo: false,
        canRedo: false,
        generatedCode: null,
        exportResult: null,
        buildResult: null,
        deployResult: null,
        ppuAudit: null,
        uatChecklist: uat.items,
        uatUpdatedAt: uat.updatedAt,
        selectedChunkId: project.anatomy.bodyChunks[0]?.id ?? null,
        selectedAppendageId: null,
      });
      void get().fetchPpuAudit();
    } catch (err) {
      set({ loading: false });
      get().notify('error', getErrorMessage(err, `Failed to load project '${id}'`));
    }
  },

  async createProject(input) {
    set({ loading: true });
    try {
      const created = await studioApi.createProject(input);
      const projects = await studioApi.listProjects().catch(() => [
        toProjectSummary(created),
        ...get().projects.filter((p) => p.id !== created.id),
      ]);
      const uat = await studioApi.getUat(created.id).catch(() => ({
        projectId: created.id,
        updatedAt: new Date().toISOString(),
        items: createDefaultUatChecklist(created.tier),
      }));

      set({
        projects,
        activeProject: created,
        dirty: false,
        loading: false,
        wizardOpen: false,
        _historyPast: [],
        _historyFuture: [],
        canUndo: false,
        canRedo: false,
        generatedCode: null,
        exportResult: null,
        buildResult: null,
        deployResult: null,
        ppuAudit: null,
        uatChecklist: uat.items,
        uatUpdatedAt: uat.updatedAt,
        selectedChunkId: created.anatomy.bodyChunks[0]?.id ?? null,
        selectedAppendageId: null,
      });
      void get().fetchPpuAudit();
      get().notify('success', `Created project "${created.name}" (${created.modId})`);
      return created;
    } catch (err) {
      set({ loading: false });
      get().notify('error', getErrorMessage(err, 'Failed to create project'));
      return null;
    }
  },

  async deleteProject(id) {
    try {
      await studioApi.deleteProject(id);
      const remaining = get().projects.filter((p) => p.id !== id);
      const wasActive = get().activeProject?.id === id;
      set({ projects: remaining });

      if (wasActive) {
        if (remaining.length > 0) {
          await get().selectProject(remaining[0].id);
        } else {
          set({
            activeProject: null,
            dirty: false,
            _historyPast: [],
            _historyFuture: [],
            canUndo: false,
            canRedo: false,
            generatedCode: null,
            exportResult: null,
            buildResult: null,
            deployResult: null,
            ppuAudit: null,
            uatChecklist: [],
            uatUpdatedAt: null,
            selectedChunkId: null,
            selectedAppendageId: null,
          });
        }
      }

      get().notify('info', 'Project deleted');
      return true;
    } catch (err) {
      get().notify('error', getErrorMessage(err, 'Failed to delete project'));
      return false;
    }
  },

  async duplicateProject(id) {
    set({ loading: true });
    try {
      const copy = await studioApi.duplicateProject(id);
      const projects = await studioApi.listProjects().catch(() => [
        toProjectSummary(copy),
        ...get().projects,
      ]);
      const uat = await studioApi.getUat(copy.id).catch(() => ({
        projectId: copy.id,
        updatedAt: new Date().toISOString(),
        items: createDefaultUatChecklist(copy.tier),
      }));

      set({
        projects,
        activeProject: copy,
        dirty: false,
        loading: false,
        _historyPast: [],
        _historyFuture: [],
        canUndo: false,
        canRedo: false,
        generatedCode: null,
        exportResult: null,
        buildResult: null,
        deployResult: null,
        ppuAudit: null,
        uatChecklist: uat.items,
        uatUpdatedAt: uat.updatedAt,
        selectedChunkId: copy.anatomy.bodyChunks[0]?.id ?? null,
        selectedAppendageId: null,
      });
      void get().fetchPpuAudit();
      get().notify('success', `Duplicated project as "${copy.name}"`);
      return copy;
    } catch (err) {
      set({ loading: false });
      get().notify('error', getErrorMessage(err, 'Failed to duplicate project'));
      return null;
    }
  },

  mutateProject(updater) {
    const current = get().activeProject;
    if (!current) return;

    const draft = structuredClone(current);
    const updated = updater(draft) ?? draft;
    if (updated.tier !== current.tier) {
      updated.requirements = normalizeRequirementsForTier(updated.tier, updated.requirements);
    }
    updated.updatedAt = new Date().toISOString();

    const past = [...get()._historyPast, current];
    if (past.length > MAX_UNDO_HISTORY) {
      past.splice(0, past.length - MAX_UNDO_HISTORY);
    }

    set({
      activeProject: updated,
      dirty: true,
      _historyPast: past,
      _historyFuture: [],
      canUndo: past.length > 0,
      canRedo: false,
    });
  },

  undo() {
    const { _historyPast, _historyFuture, activeProject } = get();
    if (_historyPast.length === 0 || !activeProject) return;

    const previous = _historyPast[_historyPast.length - 1];
    const nextPast = _historyPast.slice(0, -1);
    const nextFuture = [activeProject, ..._historyFuture].slice(0, MAX_UNDO_HISTORY);

    set({
      activeProject: previous,
      dirty: true,
      _historyPast: nextPast,
      _historyFuture: nextFuture,
      canUndo: nextPast.length > 0,
      canRedo: nextFuture.length > 0,
    });
  },

  redo() {
    const { _historyPast, _historyFuture, activeProject } = get();
    if (_historyFuture.length === 0 || !activeProject) return;

    const next = _historyFuture[0];
    const remainingFuture = _historyFuture.slice(1);
    const nextPast = [..._historyPast, activeProject].slice(-MAX_UNDO_HISTORY);

    set({
      activeProject: next,
      dirty: true,
      _historyPast: nextPast,
      _historyFuture: remainingFuture,
      canUndo: nextPast.length > 0,
      canRedo: remainingFuture.length > 0,
    });
  },

  async saveProject() {
    const current = get().activeProject;
    if (!current) return null;

    set({ saving: true });
    try {
      const saved = await studioApi.updateProject(current.id, current);
      const summary = toProjectSummary(saved);
      const projects = get().projects.map((p) => (p.id === saved.id ? summary : p));
      if (!projects.some((p) => p.id === saved.id)) {
        projects.unshift(summary);
      }
      set({
        activeProject: saved,
        projects,
        dirty: false,
        saving: false,
      });
      void get().fetchPpuAudit();
      get().notify('success', `Saved "${saved.name}"`);
      return saved;
    } catch (err) {
      set({ saving: false });
      get().notify('error', getErrorMessage(err, 'Failed to save project'));
      return null;
    }
  },

  async generateCode() {
    const current = get().activeProject;
    if (!current) return null;

    set({ generating: true });
    try {
      const result = await studioApi.generateCode(current.id, current);
      set({ generatedCode: result, generating: false });
      const warnCount = result.warnings.filter((w) => w.severity !== 'info').length;
      if (result.sourceMode === 'custom-locked') {
        get().notify(
          'info',
          `Loaded ${result.files.length} locked bespoke source files from workspace-mods/`,
        );
      } else {
        get().notify(
          warnCount > 0 ? 'warning' : 'success',
          `Generated ${result.files.length} files (${result.namespace})${warnCount > 0 ? ` with ${warnCount} warning(s)` : ''}`,
        );
      }
      return result;
    } catch (err) {
      set({ generating: false });
      get().notify('error', getErrorMessage(err, 'Failed to generate C# code'));
      return null;
    }
  },

  async exportSource() {
    const current = get().activeProject;
    if (!current) return null;

    set({ exporting: true });
    try {
      if (get().dirty) {
        const saved = await get().saveProject();
        if (!saved) {
          set({ exporting: false });
          return null;
        }
      }
      const res = await studioApi.exportSource(current.id);
      set({ exportResult: res, exporting: false });
      if (res.skippedOverwrite) {
        get().notify(
          'info',
          `Custom C# locked — synced sprite assets without overwriting workspace-mods/`,
        );
      } else {
        get().notify('success', `Exported ${res.filesWritten.length} source files to workspace`);
      }
      return res;
    } catch (err) {
      set({ exporting: false });
      get().notify('error', getErrorMessage(err, 'Failed to export mod source'));
      return null;
    }
  },

  async buildProject() {
    const current = get().activeProject;
    if (!current) return null;

    set({ building: true });
    try {
      if (get().dirty) {
        const saved = await get().saveProject();
        if (!saved) {
          set({ building: false });
          return null;
        }
      }
      const res = await studioApi.buildProject(current.id);
      set({ buildResult: res, building: false });
      if (res.ok) {
        const modeLabel = res.sourceMode === 'custom-locked' ? ' (Bespoke C#)' : '';
        get().notify(
          'success',
          `Build succeeded${modeLabel} in ${(res.durationMs / 1000).toFixed(1)}s`,
        );
      } else {
        const errCount = res.diagnostics.filter((d) => d.severity === 'error').length;
        get().notify(
          'error',
          `Build failed (${errCount > 0 ? `${errCount} error(s)` : `exit ${res.exitCode}`})`,
        );
      }
      return res;
    } catch (err) {
      set({ building: false });
      get().notify('error', getErrorMessage(err, 'Failed to run dotnet build'));
      return null;
    }
  },

  async deployProject(autoBuild = false) {
    const current = get().activeProject;
    if (!current) return null;

    set({ deploying: true });
    try {
      if (get().dirty) {
        const saved = await get().saveProject();
        if (!saved) {
          set({ deploying: false });
          return null;
        }
      }
      const res = await studioApi.deployProject(current.id, autoBuild);
      const maybeBuild = (res as DeployResult & { buildResult?: BuildResult }).buildResult;
      set((state) => ({
        deployResult: res,
        buildResult: maybeBuild ?? state.buildResult,
        deploying: false,
      }));
      if (res.ok) {
        get().notify('success', `Deployed ${res.modId} (${res.copiedFiles.length} files)`);
      } else {
        get().notify('error', `Deploy failed for ${res.modId}`);
      }
      return res;
    } catch (err) {
      set({ deploying: false });
      get().notify('error', getErrorMessage(err, 'Failed to deploy mod'));
      return null;
    }
  },

  async toggleCustomSourceLock() {
    const current = get().activeProject;
    if (!current || get().saving) return;

    const nextLocked = !Boolean(current.customSourceLock);
    const nextProject: CreatureProject = {
      ...current,
      customSourceLock: nextLocked,
      updatedAt: new Date().toISOString(),
    };

    set({ saving: true });
    try {
      const saved = await studioApi.updateProject(current.id, nextProject);
      const summary = toProjectSummary(saved);
      const projects = get().projects.map((p) => (p.id === saved.id ? summary : p));
      if (!projects.some((p) => p.id === saved.id)) {
        projects.unshift(summary);
      }
      set({
        activeProject: saved,
        projects,
        dirty: false,
        saving: false,
      });

      // Refresh code preview silently so CodePreviewPanel immediately reflects locked/generated source
      set({ generating: true });
      try {
        const refreshedCode = await studioApi.generateCode(saved.id, saved);
        set({ generatedCode: refreshedCode, generating: false });
      } catch {
        set({ generating: false });
      }

      get().notify(
        nextLocked ? 'info' : 'warning',
        nextLocked
          ? 'Custom C# Source LOCKED — Build & 1-Click Update will compile workspace-mods/ directly'
          : 'Custom C# Source UNLOCKED — Codegen will regenerate C#',
      );
    } catch (err) {
      set({ saving: false });
      get().notify('error', getErrorMessage(err, 'Failed to toggle Custom C# Source Lock'));
    }
  },

  async oneClickUpdateMod() {
    const current = get().activeProject;
    if (!current || get().updatingMod || get().building || get().deploying) return;

    set({ updatingMod: true, deploying: true });
    try {
      let active = current;
      if (get().dirty) {
        const saved = await get().saveProject();
        if (!saved) {
          set({ updatingMod: false, deploying: false });
          return;
        }
        active = saved;
      }

      const res = await studioApi.deployProject(active.id, true);
      const maybeBuild = (res as DeployResult & { buildResult?: BuildResult }).buildResult;
      const refreshedProjects = await studioApi.listProjects().catch(() => get().projects);

      set((state) => ({
        deployResult: res,
        buildResult: maybeBuild ?? state.buildResult,
        projects: refreshedProjects,
        updatingMod: false,
        deploying: false,
      }));

      if (res.ok) {
        get().notify(
          'success',
          `Updated ${res.modId} in Rain World (${res.copiedFiles.length} files)!`,
        );
      } else {
        get().notify('error', `Failed to update ${res.modId} in Rain World`);
      }
    } catch (err) {
      set({ updatingMod: false, deploying: false });
      get().notify('error', getErrorMessage(err, 'Failed to build & update mod in Rain World'));
    }
  },

  async fetchLogs(modId) {
    set({ loadingLogs: true });
    try {
      const targetModId = modId ?? get().activeProject?.modId;
      const logs = await studioApi.inspectLogs(targetModId);
      set({ logs, loadingLogs: false });
      return logs;
    } catch (err) {
      set({ loadingLogs: false });
      get().notify('error', getErrorMessage(err, 'Failed to inspect Rain World logs'));
      return null;
    }
  },

  async updateUatChecklist(items) {
    const current = get().activeProject;
    if (!current) return null;

    set({ uatChecklist: items, savingUat: true });
    try {
      const updated = await studioApi.updateUat(current.id, items);
      set({
        uatChecklist: updated.items,
        uatUpdatedAt: updated.updatedAt,
        savingUat: false,
      });
      return updated.items;
    } catch (err) {
      set({ savingUat: false });
      get().notify('error', getErrorMessage(err, 'Failed to save UAT checklist'));
      return null;
    }
  },

  async uploadSprite(slot, payload) {
    const current = get().activeProject;
    if (!current) return null;

    try {
      const res = await studioApi.uploadSprite(current.id, {
        ...payload,
        target: slot,
      });

      get().mutateProject((draft) => {
        if (slot === 'sandboxIcon') {
          draft.anatomy.sprites.sandboxIcon = {
            ...draft.anatomy.sprites.sandboxIcon,
            width: res.width,
            height: res.height,
            fileName: res.fileName,
            dataUrl: payload.dataUrl,
          };
        } else {
          const elementName =
            payload.elementName ||
            draft.anatomy.sprites.bodyAtlas.elementName ||
            `atlases/${res.fileName.replace(/\.png$/i, '')}`;
          draft.anatomy.sprites.bodyAtlas = {
            ...draft.anatomy.sprites.bodyAtlas,
            enabled: true,
            elementName,
            width: res.width,
            height: res.height,
            fileName: res.fileName,
            dataUrl: payload.dataUrl,
          };
          draft.cwtVariant.singlePngSprite.enabled = true;
          draft.cwtVariant.singlePngSprite.atlasPath = elementName;
        }
        return draft;
      });

      // Refresh summary hasCustomIcon flag
      const active = get().activeProject;
      if (active) {
        const summary = toProjectSummary(active);
        set({
          projects: get().projects.map((p) => (p.id === active.id ? summary : p)),
        });
      }

      get().notify('success', `Uploaded ${slot === 'sandboxIcon' ? 'Sandbox Icon' : 'Body Atlas'} (${res.width}×${res.height})`);
      void get().fetchPpuAudit();
      return res;
    } catch (err) {
      get().notify('error', getErrorMessage(err, 'Failed to upload PNG sprite'));
      return null;
    }
  },

  async loadRenderAssets(force = false) {
    const state = get();
    if (
      !force &&
      (state.loadingRenderAssets ||
        (state.rwPalettes.length > 0 && state.previewRooms.length > 0))
    ) {
      return;
    }

    set({ loadingRenderAssets: true });
    try {
      const [rwPalettes, previewRooms] = await Promise.all([
        studioApi.getPalettes().catch(() => [] as RainWorldPaletteInfo[]),
        studioApi.getPreviewRooms().catch(() => [] as PreviewRoomInfo[]),
      ]);
      set({ rwPalettes, previewRooms, loadingRenderAssets: false });
    } catch {
      set({ loadingRenderAssets: false });
    }
  },

  async fetchPpuAudit() {
    const active = get().activeProject;
    if (!active) {
      set({ ppuAudit: null, auditingPpu: false });
      return;
    }

    const targetId = active.id;
    set({ auditingPpu: true });
    try {
      const audit = await studioApi.getPpuAudit(targetId);
      if (get().activeProject?.id === targetId) {
        set({ ppuAudit: audit, auditingPpu: false });
      } else {
        set({ auditingPpu: false });
      }
    } catch {
      set({ auditingPpu: false });
    }
  },

  async normalizeProjectPpu() {
    const current = get().activeProject;
    if (!current || get().normalizingPpu) return;

    set({ normalizingPpu: true });
    try {
      let active = current;
      if (get().dirty) {
        const saved = await get().saveProject();
        if (!saved) {
          set({ normalizingPpu: false });
          return;
        }
        active = saved;
      }

      const res = await studioApi.normalizePpu(active.id);
      const refreshedProject = await studioApi.getProject(active.id).catch(() => active);
      const summary = toProjectSummary(refreshedProject);

      set((state) => ({
        ppuAudit: res.audit,
        activeProject: state.activeProject?.id === active.id ? refreshedProject : state.activeProject,
        projects: state.projects.map((p) => (p.id === refreshedProject.id ? summary : p)),
        dirty: false,
        normalizingPpu: false,
      }));

      if (res.normalizedFiles.length > 0) {
        get().notify(
          'success',
          `Normalized ${res.normalizedFiles.length} sprite(s) to 1:1 Rain World PPU (20 px/tile)`,
        );
      } else if (res.audit.overallStatus === 'ok') {
        get().notify('info', 'All sprites already match 1:1 Rain World PPU (20 px/tile)');
      } else {
        get().notify('warning', res.audit.summary || 'PPU audit still reports scale drift');
      }
    } catch (err) {
      set({ normalizingPpu: false });
      get().notify('error', getErrorMessage(err, 'Failed to normalize sprite PPU'));
    }
  },

  async togglePpuLock() {
    const current = get().activeProject;
    if (!current || get().saving) return;

    const effectiveRig = getEffectiveLocomotionRig(current);
    const nextLocked = !(effectiveRig.ppuLock !== false);
    const updated: CreatureProject = {
      ...current,
      anatomy: {
        ...current.anatomy,
        locomotionRig: {
          ...effectiveRig,
          ppuLock: nextLocked,
        },
      },
      updatedAt: new Date().toISOString(),
    };

    set({ saving: true });
    try {
      const saved = await studioApi.updateProject(current.id, updated);
      const summary = toProjectSummary(saved);
      set((state) => ({
        activeProject: saved,
        projects: state.projects.map((p) => (p.id === saved.id ? summary : p)),
        dirty: false,
        saving: false,
      }));
      await get().fetchPpuAudit();
      get().notify(
        nextLocked ? 'info' : 'warning',
        nextLocked
          ? 'PPU Lock ENABLED — sprites render at strict 1:1 Rain World PPU (20 px/tile)'
          : 'PPU Lock DISABLED — fractional sprite scaling permitted',
      );
    } catch (err) {
      set({ saving: false });
      get().notify('error', getErrorMessage(err, 'Failed to toggle PPU Lock'));
    }
  },

  async synthesizeProjectSfx(req) {
    const current = get().activeProject;
    if (!current || get().synthesizingSfx) return null;

    set({ synthesizingSfx: true });
    try {
      let active = current;
      if (get().dirty) {
        const saved = await get().saveProject();
        if (!saved) {
          set({ synthesizingSfx: false });
          return null;
        }
        active = saved;
      }

      const res = await studioApi.synthesizeSfx(active.id, req);
      const updatedProject = res.project ?? active;
      const summary = toProjectSummary(updatedProject);

      set((state) => ({
        activeProject: state.activeProject?.id === active.id ? updatedProject : state.activeProject,
        projects: state.projects.map((p) => (p.id === updatedProject.id ? summary : p)),
        dirty: false,
        synthesizingSfx: false,
      }));

      // Silently refresh generatedCode so CodePreviewPanel reflects updated sounds.txt / C# SFX hooks
      try {
        const refreshedCode = await studioApi.generateCode(updatedProject.id, updatedProject);
        if (get().activeProject?.id === updatedProject.id) {
          set({ generatedCode: refreshedCode });
        }
      } catch {
        // non-fatal
      }

      const count = res.generatedFiles.length;
      const totalVariants = res.generatedFiles.reduce(
        (sum, f) => sum + Math.max(1, f.variantFiles.length),
        0,
      );
      get().notify(
        'success',
        `Synthesized ${count} SFX slot(s) (${totalVariants} WAV files · ${req.preset})`,
      );
      return res;
    } catch (err) {
      set({ synthesizingSfx: false });
      get().notify('error', getErrorMessage(err, 'Failed to synthesize creature SFX'));
      return null;
    }
  },

  async uploadProjectSfx(req) {
    const current = get().activeProject;
    if (!current || get().uploadingSfx) return false;

    set({ uploadingSfx: true });
    try {
      let active = current;
      if (get().dirty) {
        const saved = await get().saveProject();
        if (!saved) {
          set({ uploadingSfx: false });
          return false;
        }
        active = saved;
      }

      const res = await studioApi.uploadSfx(active.id, req);
      const updatedProject = res.project ?? active;
      const summary = toProjectSummary(updatedProject);

      set((state) => ({
        activeProject: state.activeProject?.id === active.id ? updatedProject : state.activeProject,
        projects: state.projects.map((p) => (p.id === updatedProject.id ? summary : p)),
        dirty: false,
        uploadingSfx: false,
      }));

      try {
        const refreshedCode = await studioApi.generateCode(updatedProject.id, updatedProject);
        if (get().activeProject?.id === updatedProject.id) {
          set({ generatedCode: refreshedCode });
        }
      } catch {
        // non-fatal
      }

      get().notify('success', `Uploaded custom SFX "${res.fileName}" for ${req.slot}`);
      return true;
    } catch (err) {
      set({ uploadingSfx: false });
      get().notify('error', getErrorMessage(err, 'Failed to upload custom SFX'));
      return false;
    }
  },
}));
