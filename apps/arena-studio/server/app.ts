/**
 * Rain World Arena Studio — Express + Zod Backend Server.
 *
 * Strictly Arena-only (ZERO Region/World routes), bound exclusively to `127.0.0.1`,
 * with strict workspace path confinement & read-only directory protection.
 */

import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express, { type NextFunction, type Request, type Response } from 'express';
import { z } from 'zod';

import { resolveConfig, type RainedConfigOverrides, type RainedResolvedConfig } from 'rained-mcp/src/config.js';
import { Catalog } from 'rained-mcp/src/catalog/index.js';
import { createDefaultLightMapPng, decodePng } from 'rained-mcp/src/png.js';
import { Level } from 'rained-mcp/src/level/model.js';
import { loadLevel, saveLevel } from 'rained-mcp/src/level/format.js';
import { lintLevel } from 'rained-mcp/src/level/linter.js';
import { diffLevelFiles } from 'rained-mcp/src/level/diff.js';
import { renderWithDrizzle } from 'rained-mcp/src/render/drizzle.js';
import {
  getBridgeEvents,
  launchRainedGui,
  sendBridgeCommand,
} from 'rained-mcp/src/bridge/client.js';
import { inspectRainWorldLogs, packageAndDeployMod } from 'rained-mcp/src/workflow/deploy_uat.js';

import { STUDIO_HOST } from '../shared/constants.js';
import type {
  ArenaPatchResponse,
  ArenaSettingsResponse,
  BridgeSyncResponse,
  CreateArenaRequest,
  FeedbackPin,
  HealthResponse,
  LayerIndex,
  PanoramaRequest,
  RenderStatus,
  SaveLevelResult,
  StudioStateResponse,
  UatItem,
  UatStatus,
} from '../shared/types.js';

import {
  applyPaletteToArenaSettings,
  createDefaultArenaSpawns,
  createDefaultRoomSettings,
  loadArenaSettingsPayload,
  resolveArenaSettingsFiles,
  saveArenaSettingsPayload,
  serializeArenaSpawnsText,
  serializeRoomSettingsText,
} from './arenaSettings.js';
import {
  applyArenaPatchOps,
  serializeRoomPayload,
  validatePatchRequest,
} from './patchEngine.js';
import {
  HttpError,
  WORKSPACE_ROOT,
  assertNoRegionWorldFile,
  assertWithinWorkspace,
  assertWritablePath,
  resolveSafeChildFile,
  validateArenaSlug,
  type ConfinementOptions,
} from './security.js';
import {
  buildArenaPanorama,
  buildCatalogPayload,
  buildDefaultArenaUat,
  createSnapshotSafe,
  decodePaletteJson,
  discoverArenaProjects,
  findFirstRoomInDir,
  getAllowedScreenDirs,
  getBridgeStatusWithInstall,
  listAvailablePalettes,
  listSnapshotsSafe,
  readPins,
  readUat,
  runPlaytest,
  scanRenderedScreens,
  searchCatalogRich,
  serializeCatalogEffect,
  serializeCatalogMaterial,
  serializeCatalogProp,
  serializeCatalogTile,
  toPublicScreens,
  writeJsonAtomic,
  writePins,
  writeUat,
} from './studioHelpers.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// ============================================================================
// Options & Context
// ============================================================================

export interface ArenaStudioAppOptions {
  roomPath?: string | null;
  projectDir?: string | null;
  renderedDir?: string | null;
  workflowDir?: string | null;
  workspaceRoot?: string;
  projectsRoot?: string;
  extraAllowedRoots?: string[];
  clientDistDir?: string | null;
  configOverrides?: RainedConfigOverrides;
  port?: number | null;
  autoOpenFirst?: boolean;
}

export interface ArenaStudioContext {
  workspaceRoot: string;
  projectsRoot: string;
  confinement: ConfinementOptions;
  config: RainedResolvedConfig;
  configOverrides: RainedConfigOverrides;
  catalog: Catalog | null;
  roomPath: string | null;
  projectDir: string;
  renderedDir: string;
  workflowDir: string;
  modDir: string;
  port: number | null;
  lightmapVersion: number;
  hasCreatedPreEditSnapshot: boolean;
  renderStatus: RenderStatus;
  writeQueue: Promise<unknown>;
}

// ============================================================================
// Zod Request Schemas
// ============================================================================

const openProjectSchema = z.object({
  roomPath: z.string().min(1).optional(),
  projectDir: z.string().min(1).optional(),
});

const createArenaSchema = z.object({
  slug: z.string().min(1).max(64),
  name: z.string().min(1).max(80),
  arenaName: z.string().min(1).max(80).optional(),
  width: z.number().int().min(16).max(400).optional(),
  height: z.number().int().min(16).max(400).optional(),
  bufferTiles: z
    .object({
      left: z.number().int().min(0).max(40),
      top: z.number().int().min(0).max(40),
      right: z.number().int().min(0).max(40),
      bot: z.number().int().min(0).max(40),
    })
    .optional(),
  preset: z.enum(['empty_box', 'solid', 'air']).optional(),
  defaultMaterial: z.string().min(1).max(80).optional(),
  palette: z.number().int().min(-1).max(200).optional(),
  effectColorA: z.number().int().min(0).max(30).optional(),
  effectColorB: z.number().int().min(0).max(30).optional(),
  authors: z.string().max(120).optional(),
  description: z.string().max(500).optional(),
});

const savePaletteSchema = z.object({
  palette: z.number().int().min(-1).max(200),
  fadePalette: z.number().int().min(-1).max(200).nullable().optional(),
  fadeStrength: z.number().min(0).max(1).optional(),
  effectColorA: z.number().int().min(0).max(30).optional(),
  effectColorB: z.number().int().min(0).max(30).optional(),
});

const renderRequestSchema = z.object({
  threads: z.number().int().min(0).max(64).optional(),
  timeoutMs: z.number().int().min(5000).max(900000).optional(),
});

const panoramaRequestSchema = z.object({
  applyPalette: z.boolean().optional(),
  palette: z.number().int().min(-1).max(200).optional(),
  fadePalette: z.number().int().min(-1).max(200).nullable().optional(),
  fadeStrength: z.number().min(0).max(1).optional(),
  effectColorA: z.number().int().min(0).max(30).optional(),
  effectColorB: z.number().int().min(0).max(30).optional(),
  darkness: z.number().min(0).max(1).optional(),
});

const createSnapshotSchema = z.object({
  label: z.string().max(80).optional(),
  notes: z.string().max(400).optional(),
});

const diffRequestSchema = z.object({
  beforeSnapshotId: z.string().max(120).optional(),
  afterSnapshotId: z.string().max(120).optional(),
});

const restoreSnapshotSchema = z.object({
  snapshotId: z.string().min(1).max(120),
});

const deployRequestSchema = z.object({
  deploy: z.boolean().optional(),
  deployFolderName: z.string().max(80).optional(),
  arenaName: z.string().max(80).optional(),
  generateThumbnail: z.boolean().optional(),
  keepExistingThumbnail: z.boolean().optional(),
  palette: z.number().int().min(-1).max(200).nullable().optional(),
  fadePalette: z.number().int().min(-1).max(200).nullable().optional(),
  fadeStrength: z.number().min(0).max(1).optional(),
  effectColorA: z.number().int().min(0).max(30).optional(),
  effectColorB: z.number().int().min(0).max(30).optional(),
  modInfo: z
    .object({
      id: z.string().max(64).optional(),
      name: z.string().max(100).optional(),
      version: z.string().max(40).optional(),
      authors: z.string().max(120).optional(),
      description: z.string().max(1000).optional(),
    })
    .optional(),
  forceDeploy: z.boolean().optional(),
});

const bridgeSyncSchema = z.object({
  action: z.enum(['status', 'launch', 'open', 'reload', 'save', 'focus', 'summary', 'events']),
  x: z.number().optional(),
  y: z.number().optional(),
  layer: z.union([z.literal(1), z.literal(2), z.literal(3)]).optional(),
  zoom: z.number().optional(),
  clearEvents: z.boolean().optional(),
});

// ============================================================================
// Helper Functions for Target Resolution & Context Switching
// ============================================================================

function computeDerivedDirs(
  projectDir: string,
  roomPath: string | null,
  overrides: { renderedDir?: string | null; workflowDir?: string | null } = {}
): { projectDir: string; roomPath: string | null; renderedDir: string; workflowDir: string; modDir: string } {
  const absProject = path.resolve(projectDir);
  const modDir = fs.existsSync(path.join(absProject, 'mod'))
    ? path.join(absProject, 'mod')
    : path.join(absProject, 'mod');
  const workflowDir = overrides.workflowDir
    ? path.resolve(overrides.workflowDir)
    : path.join(absProject, '.workflow');
  const renderedDir = overrides.renderedDir
    ? path.resolve(overrides.renderedDir)
    : fs.existsSync(path.join(absProject, 'rendered'))
      ? path.join(absProject, 'rendered')
      : roomPath && fs.existsSync(path.join(path.dirname(roomPath), 'rendered'))
        ? path.join(path.dirname(roomPath), 'rendered')
        : path.join(absProject, 'rendered');

  return { projectDir: absProject, roomPath, renderedDir, workflowDir, modDir };
}

function resolveInitialTargets(
  options: ArenaStudioAppOptions,
  confinement: ConfinementOptions,
  projectsRoot: string,
  workspaceRoot: string
): { projectDir: string; roomPath: string | null; renderedDir: string; workflowDir: string; modDir: string } {
  let roomPath: string | null = null;
  let projectDir: string | null = options.projectDir ? path.resolve(options.projectDir) : null;

  if (options.roomPath) {
    const absRoom = assertWithinWorkspace(options.roomPath, confinement);
    assertNoRegionWorldFile(absRoom);
    if (!fs.existsSync(absRoom)) {
      throw new HttpError(404, `Room file does not exist: ${absRoom}`);
    }
    const stat = fs.statSync(absRoom);
    if (stat.isDirectory()) {
      projectDir = projectDir ?? absRoom;
      roomPath = findFirstRoomInDir(absRoom);
    } else {
      roomPath = absRoom;
      if (!projectDir) {
        const parent = path.dirname(absRoom);
        projectDir = path.basename(parent).toLowerCase() === 'work' ? path.dirname(parent) : parent;
      }
    }
  } else if (projectDir) {
    assertWithinWorkspace(projectDir, confinement);
    if (fs.existsSync(projectDir)) {
      roomPath = findFirstRoomInDir(projectDir);
    }
  } else if (options.autoOpenFirst !== false) {
    const discovered = discoverArenaProjects(projectsRoot, null, workspaceRoot);
    const firstWithRoom = discovered.find((p) => p.roomPath && fs.existsSync(p.roomPath)) ?? discovered[0];
    if (firstWithRoom) {
      projectDir = firstWithRoom.projectDir;
      roomPath = firstWithRoom.roomPath;
    }
  }

  if (!projectDir) {
    projectDir = projectsRoot;
  }

  return computeDerivedDirs(projectDir, roomPath, {
    renderedDir: options.renderedDir,
    workflowDir: options.workflowDir,
  });
}

function makeIdleRenderStatus(): RenderStatus {
  return {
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
}

function detectClientDistDir(explicit?: string | null): string | null {
  if (explicit) {
    const abs = path.resolve(explicit);
    if (fs.existsSync(path.join(abs, 'index.html'))) return abs;
    return null;
  }
  const candidates = [
    path.resolve(__dirname, '../client'), // when running from dist/server/app.js -> dist/client
    path.resolve(__dirname, '../dist/client'), // when running from server/app.ts via tsx
  ];
  for (const dir of candidates) {
    if (fs.existsSync(path.join(dir, 'index.html'))) return dir;
  }
  return null;
}

// ============================================================================
// Express App Factory
// ============================================================================

export function createArenaStudioApp(options: ArenaStudioAppOptions = {}) {
  const workspaceRoot = path.resolve(options.workspaceRoot ?? WORKSPACE_ROOT);
  const projectsRoot = path.resolve(options.projectsRoot ?? path.join(workspaceRoot, 'my-mods'));
  const confinement: ConfinementOptions = {
    workspaceRoot,
    extraAllowedRoots: options.extraAllowedRoots,
  };

  const configOverrides: RainedConfigOverrides = options.configOverrides ?? {};
  const config = resolveConfig(configOverrides);

  let catalog: Catalog | null = null;
  try {
    catalog = new Catalog(configOverrides);
  } catch {
    catalog = null;
  }

  const initial = resolveInitialTargets(options, confinement, projectsRoot, workspaceRoot);

  const ctx: ArenaStudioContext = {
    workspaceRoot,
    projectsRoot,
    confinement,
    config,
    configOverrides,
    catalog,
    roomPath: initial.roomPath,
    projectDir: initial.projectDir,
    renderedDir: initial.renderedDir,
    workflowDir: initial.workflowDir,
    modDir: initial.modDir,
    port: options.port ?? null,
    lightmapVersion: 1,
    hasCreatedPreEditSnapshot: false,
    renderStatus: makeIdleRenderStatus(),
    writeQueue: Promise.resolve(),
  };

  const enqueueWrite = <T>(fn: () => Promise<T> | T): Promise<T> => {
    const next = ctx.writeQueue.then(fn, fn);
    ctx.writeQueue = next.catch(() => undefined);
    return next;
  };

  const ensureRoomLoaded = (): string => {
    if (!ctx.roomPath || !fs.existsSync(ctx.roomPath)) {
      throw new HttpError(400, 'No editable Arena room is currently open. Open or create an Arena project first.');
    }
    return ctx.roomPath;
  };

  const buildStateResponse = (): StudioStateResponse => {
    let room = null;
    let lint = null;
    let playtest = null;
    let roomLoadError: string | null = null;

    if (ctx.roomPath && fs.existsSync(ctx.roomPath)) {
      try {
        const level = loadLevel(ctx.roomPath, ctx.catalog);
        room = serializeRoomPayload(level, ctx.roomPath);
        lint = lintLevel(level, { filePath: ctx.roomPath, catalog: ctx.catalog });
        playtest = runPlaytest(level);
      } catch (err) {
        roomLoadError = (err as Error).message;
      }
    }

    const settings =
      ctx.projectDir && ctx.projectDir !== ctx.projectsRoot
        ? loadArenaSettingsPayload(ctx.projectDir, ctx.roomPath)
        : ctx.roomPath
          ? loadArenaSettingsPayload(ctx.projectDir, ctx.roomPath)
          : null;

    const { list: screens } = scanRenderedScreens(ctx);
    const palettes = listAvailablePalettes(ctx.config);
    const pins = readPins(ctx.workflowDir);
    const uat = readUat(ctx.workflowDir);
    const snapshots = listSnapshotsSafe(ctx.roomPath, ctx.workflowDir);
    const bridge = getBridgeStatusWithInstall(ctx.configOverrides);

    return {
      ok: true,
      server: {
        host: STUDIO_HOST,
        port: ctx.port,
        pid: process.pid,
        roomPath: ctx.roomPath,
        projectDir: ctx.projectDir,
        renderedDir: ctx.renderedDir,
        workflowDir: ctx.workflowDir,
        modDir: ctx.modDir,
        lightmapVersion: ctx.lightmapVersion,
        hasRainWorldDir: Boolean(ctx.config.rainWorldDir),
        hasRainedConsole: Boolean(ctx.config.rainedConsoleExe),
      },
      room,
      roomLoadError,
      settings,
      lint,
      playtest,
      screens: toPublicScreens(screens),
      palettes,
      pins,
      uat,
      snapshots,
      bridge,
      renderStatus: { ...ctx.renderStatus },
    };
  };

  const app = express();
  app.disable('x-powered-by');

  // Security headers on all API responses
  app.use('/api', (_req, res, next) => {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    next();
  });

  app.use(express.json({ limit: '20mb' }));

  const asyncRoute =
    (handler: (req: Request, res: Response) => Promise<void> | void) =>
    (req: Request, res: Response, next: NextFunction) => {
      Promise.resolve(handler(req, res)).catch(next);
    };

  // ==========================================================================
  // System & Arena Projects
  // ==========================================================================

  app.get('/api/health', (_req, res) => {
    const payload: HealthResponse = {
      ok: true,
      app: 'arena-studio',
      pid: process.pid,
      roomPath: ctx.roomPath,
      projectDir: ctx.projectDir,
    };
    res.json(payload);
  });

  app.get(
    '/api/state',
    asyncRoute((_req, res) => {
      res.json(buildStateResponse());
    })
  );

  app.get(
    '/api/projects',
    asyncRoute((_req, res) => {
      const active = ctx.projectDir !== ctx.projectsRoot ? ctx.projectDir : null;
      const projects = discoverArenaProjects(ctx.projectsRoot, active, ctx.workspaceRoot);
      res.json({
        ok: true,
        activeProjectDir: ctx.projectDir,
        activeRoomPath: ctx.roomPath,
        projects,
      });
    })
  );

  app.post(
    '/api/project/open',
    asyncRoute(async (req, res) => {
      const parsed = openProjectSchema.safeParse(req.body ?? {});
      if (!parsed.success || (!parsed.data.roomPath && !parsed.data.projectDir)) {
        throw new HttpError(400, 'Must provide roomPath or projectDir', parsed.success ? undefined : parsed.error.flatten());
      }

      await enqueueWrite(() => {
        let nextRoom: string | null = null;
        let nextProject: string | null = null;

        if (parsed.data.roomPath) {
          const absRoom = assertWritablePath(parsed.data.roomPath, ctx.confinement);
          assertNoRegionWorldFile(absRoom);
          if (!fs.existsSync(absRoom)) {
            throw new HttpError(404, `Room file not found: ${absRoom}`);
          }
          if (fs.statSync(absRoom).isDirectory()) {
            nextProject = absRoom;
            nextRoom = findFirstRoomInDir(absRoom);
          } else {
            nextRoom = absRoom;
            const parent = path.dirname(absRoom);
            nextProject =
              parsed.data.projectDir
                ? assertWritablePath(parsed.data.projectDir, ctx.confinement)
                : path.basename(parent).toLowerCase() === 'work'
                  ? path.dirname(parent)
                  : parent;
          }
        } else if (parsed.data.projectDir) {
          const absProj = assertWritablePath(parsed.data.projectDir, ctx.confinement);
          if (!fs.existsSync(absProj) || !fs.statSync(absProj).isDirectory()) {
            throw new HttpError(404, `Arena project directory not found: ${absProj}`);
          }
          nextProject = absProj;
          nextRoom = findFirstRoomInDir(absProj);
        }

        const derived = computeDerivedDirs(nextProject!, nextRoom);
        ctx.projectDir = derived.projectDir;
        ctx.roomPath = derived.roomPath;
        ctx.renderedDir = derived.renderedDir;
        ctx.workflowDir = derived.workflowDir;
        ctx.modDir = derived.modDir;
        ctx.hasCreatedPreEditSnapshot = false;
        ctx.lightmapVersion++;
        ctx.renderStatus = makeIdleRenderStatus();
      });

      res.json(buildStateResponse());
    })
  );

  app.post(
    '/api/project/create',
    asyncRoute(async (req, res) => {
      const parsed = createArenaSchema.safeParse(req.body ?? {});
      if (!parsed.success) {
        throw new HttpError(400, 'Invalid CreateArenaRequest', parsed.error.flatten());
      }
      const data: CreateArenaRequest = parsed.data;
      const slug = validateArenaSlug(data.slug);
      const projectDir = assertWritablePath(path.join(ctx.projectsRoot, slug), ctx.confinement);

      if (fs.existsSync(path.join(projectDir, 'work')) || fs.existsSync(path.join(projectDir, 'mod'))) {
        throw new HttpError(409, `Arena project '${slug}' already exists at '${projectDir}'`);
      }

      await enqueueWrite(() => {
        const arenaName = (
          data.arenaName?.trim() ||
          data.name
            .toLowerCase()
            .replace(/[^a-z0-9 ]+/g, ' ')
            .replace(/\s+/g, ' ')
            .trim() ||
          slug.replace(/[-_]+/g, ' ')
        ).trim();
        const fileStem = arenaName.replace(/\s+/g, '_').replace(/[^a-zA-Z0-9_-]/g, '') || slug;

        const workDir = path.join(projectDir, 'work');
        const modDir = path.join(projectDir, 'mod');
        const levelsDir = path.join(modDir, 'levels');
        const renderedDir = path.join(projectDir, 'rendered');
        const workflowDir = path.join(projectDir, '.workflow');

        fs.mkdirSync(workDir, { recursive: true });
        fs.mkdirSync(levelsDir, { recursive: true });
        fs.mkdirSync(renderedDir, { recursive: true });
        fs.mkdirSync(workflowDir, { recursive: true });

        const width = data.width ?? 72;
        const height = data.height ?? 43;
        const level = Level.createDefault({
          name: fileStem,
          width,
          height,
          preset: data.preset ?? 'empty_box',
          defaultMaterial: data.defaultMaterial ?? 'Concrete',
          bufferTiles: data.bufferTiles ?? null,
          autoCameras: true,
        });
        level.lightMapPng = createDefaultLightMapPng(width, height);

        const roomPath = path.join(workDir, `${fileStem}.txt`);
        saveLevel(level, roomPath, ctx.catalog);

        // Starter modinfo.json (Rain World v1.11.8 Watcher compatible)
        writeJsonAtomic(path.join(modDir, 'modinfo.json'), {
          id: slug,
          name: data.name.trim(),
          version: '1.0.0',
          authors: data.authors?.trim() || 'Arena Studio Author',
          description:
            data.description?.trim() || `Custom Rain World Arena map "${data.name.trim()}" created with Arena Studio.`,
          requirements: [],
          requirements_names: [],
          tags: ['Arenas'],
          target_game_version: 'v1.11.8',
        });

        // Starter *_settings.txt & *_arena.txt
        const starterSettings = createDefaultRoomSettings({
          palette: data.palette ?? 0,
          effectColorA: data.effectColorA ?? 1,
          effectColorB: data.effectColorB ?? 4,
        });
        const starterArena = createDefaultArenaSpawns();
        fs.writeFileSync(
          path.join(levelsDir, `${arenaName}_settings.txt`),
          serializeRoomSettingsText(starterSettings),
          'utf8'
        );
        fs.writeFileSync(
          path.join(levelsDir, `${arenaName}_arena.txt`),
          serializeArenaSpawnsText(starterArena),
          'utf8'
        );

        // Starter .workflow metadata + initial snapshot
        writeJsonAtomic(path.join(workflowDir, 'spec.json'), {
          schemaVersion: 1,
          modId: slug,
          modName: data.name.trim(),
          modType: 'arena',
          arenaName,
          createdAt: new Date().toISOString(),
        });
        writePins(workflowDir, []);
        writeUat(workflowDir, buildDefaultArenaUat());
        createSnapshotSafe(roomPath, { label: 'initial-create', workflowDir });

        ctx.projectDir = projectDir;
        ctx.roomPath = roomPath;
        ctx.renderedDir = renderedDir;
        ctx.workflowDir = workflowDir;
        ctx.modDir = modDir;
        ctx.hasCreatedPreEditSnapshot = true;
        ctx.lightmapVersion++;
        ctx.renderStatus = makeIdleRenderStatus();
      });

      res.status(201).json(buildStateResponse());
    })
  );

  // ==========================================================================
  // Room Editing & Lightmap
  // ==========================================================================

  app.get(
    '/api/room',
    asyncRoute((_req, res) => {
      const roomPath = ensureRoomLoaded();
      const level = loadLevel(roomPath, ctx.catalog);
      res.json({ ok: true, room: serializeRoomPayload(level, roomPath) });
    })
  );

  app.post(
    '/api/room/patch',
    asyncRoute(async (req, res) => {
      const roomPath = assertWritablePath(ensureRoomLoaded(), ctx.confinement);
      const patchReq = validatePatchRequest(req.body);

      const response = await enqueueWrite<ArenaPatchResponse>(() => {
        const createBackup = patchReq.createBackupSnapshot !== false;
        let snapshot = null;
        if ((createBackup && !ctx.hasCreatedPreEditSnapshot) || patchReq.forceSnapshot === true) {
          snapshot = createSnapshotSafe(roomPath, {
            label: patchReq.snapshotLabel || 'studio-pre-edit',
            workflowDir: ctx.workflowDir,
          });
          ctx.hasCreatedPreEditSnapshot = true;
        }

        const level = loadLevel(roomPath, ctx.catalog);
        const { results, lightmapModified } = applyArenaPatchOps(level, patchReq.ops, ctx.catalog);
        const savedRaw = saveLevel(level, roomPath, ctx.catalog);
        if (lightmapModified) ctx.lightmapVersion++;

        const saved: SaveLevelResult = {
          filePath: savedRaw.path,
          lightMapPath: savedRaw.lightMapPath,
          bytes: fs.existsSync(savedRaw.path) ? fs.statSync(savedRaw.path).size : undefined,
        };

        const lint = lintLevel(level, { filePath: roomPath, catalog: ctx.catalog });
        const playtest = patchReq.skipPlaytest ? null : runPlaytest(level);
        const snapshots = listSnapshotsSafe(roomPath, ctx.workflowDir);

        return {
          ok: true,
          appliedCount: results.length,
          results,
          saved,
          lightmapModified,
          lightmapVersion: ctx.lightmapVersion,
          snapshotCreated: Boolean(snapshot),
          snapshot,
          room: serializeRoomPayload(level, roomPath),
          lint,
          playtest,
          snapshots,
        };
      });

      res.json(response);
    })
  );

  app.post(
    '/api/room/save',
    asyncRoute(async (req, res) => {
      const roomPath = assertWritablePath(ensureRoomLoaded(), ctx.confinement);
      const label = typeof req.body?.label === 'string' ? req.body.label.trim() : '';

      const saved = await enqueueWrite<SaveLevelResult>(() => {
        const level = loadLevel(roomPath, ctx.catalog);
        const savedRaw = saveLevel(level, roomPath, ctx.catalog);
        if (label) {
          createSnapshotSafe(roomPath, { label, workflowDir: ctx.workflowDir });
        }
        return {
          filePath: savedRaw.path,
          lightMapPath: savedRaw.lightMapPath,
          bytes: fs.existsSync(savedRaw.path) ? fs.statSync(savedRaw.path).size : undefined,
        };
      });

      res.json({ ok: true, saved });
    })
  );

  app.get(
    '/api/lightmap',
    asyncRoute((_req, res) => {
      const roomPath = ensureRoomLoaded();
      const level = loadLevel(roomPath, ctx.catalog);
      const pngBuf = level.lightMapPng ?? createDefaultLightMapPng(level.width, level.height);
      res.setHeader('Content-Type', 'image/png');
      res.setHeader('Content-Length', String(pngBuf.length));
      res.send(pngBuf);
    })
  );

  app.post(
    '/api/lightmap',
    express.raw({ type: 'image/png', limit: '25mb' }),
    asyncRoute(async (req, res) => {
      const roomPath = assertWritablePath(ensureRoomLoaded(), ctx.confinement);
      let pngBuf: Buffer;

      if (Buffer.isBuffer(req.body) && req.body.length > 0) {
        pngBuf = req.body;
      } else if (typeof req.body?.pngBase64 === 'string' && req.body.pngBase64.trim()) {
        const cleanB64 = req.body.pngBase64.replace(/^data:image\/png;base64,/i, '').trim();
        pngBuf = Buffer.from(cleanB64, 'base64');
      } else {
        throw new HttpError(400, 'Expected raw image/png body or JSON { pngBase64 }');
      }

      let decoded;
      try {
        decoded = decodePng(pngBuf);
      } catch (err) {
        throw new HttpError(400, `Invalid lightmap PNG: ${(err as Error).message}`);
      }

      await enqueueWrite(() => {
        if (!ctx.hasCreatedPreEditSnapshot) {
          createSnapshotSafe(roomPath, { label: 'studio-pre-edit', workflowDir: ctx.workflowDir });
          ctx.hasCreatedPreEditSnapshot = true;
        }
        const level = loadLevel(roomPath, ctx.catalog);
        level.lightMapPng = pngBuf;
        saveLevel(level, roomPath, ctx.catalog);
        ctx.lightmapVersion++;
      });

      res.json({
        ok: true,
        lightmapVersion: ctx.lightmapVersion,
        width: decoded.width,
        height: decoded.height,
        bytes: pngBuf.length,
      });
    })
  );

  // ==========================================================================
  // Catalog Routes (Materials, Tiles, Props, Effects)
  // ==========================================================================

  const handleCatalogSummary = (_req: Request, res: Response) => {
    res.json({ ok: true, ...buildCatalogPayload(ctx.catalog) });
  };

  app.get('/api/catalog', handleCatalogSummary);
  app.get('/api/catalog/summary', handleCatalogSummary);

  app.get('/api/catalog/search', (req, res) => {
    const result = searchCatalogRich(ctx.catalog, {
      kind: typeof req.query.kind === 'string' ? req.query.kind : 'all',
      query: typeof req.query.query === 'string' ? req.query.query : '',
      category: typeof req.query.category === 'string' ? req.query.category : '',
      tag: typeof req.query.tag === 'string' ? req.query.tag : '',
      type: typeof req.query.type === 'string' ? req.query.type : '',
      limit: req.query.limit !== undefined ? Number(req.query.limit) : 50,
      offset: req.query.offset !== undefined ? Number(req.query.offset) : 0,
    });
    res.json(result);
  });

  app.get('/api/catalog/materials', (_req, res) => {
    const categories = ctx.catalog ? ctx.catalog.listCategories('materials') : [];
    const materials = ctx.catalog ? ctx.catalog.materials.materials.map(serializeCatalogMaterial) : [];
    res.json({ ok: true, categories, materials });
  });

  app.get('/api/catalog/tiles', (req, res) => {
    const categories = ctx.catalog ? ctx.catalog.listCategories('tiles') : [];
    if (req.query.query || req.query.category || req.query.limit || req.query.offset) {
      const search = searchCatalogRich(ctx.catalog, {
        kind: 'tiles',
        query: typeof req.query.query === 'string' ? req.query.query : '',
        category: typeof req.query.category === 'string' ? req.query.category : '',
        limit: req.query.limit !== undefined ? Number(req.query.limit) : 200,
        offset: req.query.offset !== undefined ? Number(req.query.offset) : 0,
      });
      res.json({ ok: true, categories, total: search.total, tiles: search.items });
      return;
    }
    const tiles = ctx.catalog ? ctx.catalog.tiles.tiles.map(serializeCatalogTile) : [];
    res.json({ ok: true, categories, total: tiles.length, tiles });
  });

  app.get('/api/catalog/props', (req, res) => {
    const categories = ctx.catalog ? ctx.catalog.listCategories('props') : [];
    if (req.query.query || req.query.category || req.query.limit || req.query.offset) {
      const search = searchCatalogRich(ctx.catalog, {
        kind: 'props',
        query: typeof req.query.query === 'string' ? req.query.query : '',
        category: typeof req.query.category === 'string' ? req.query.category : '',
        limit: req.query.limit !== undefined ? Number(req.query.limit) : 200,
        offset: req.query.offset !== undefined ? Number(req.query.offset) : 0,
      });
      res.json({ ok: true, categories, total: search.total, props: search.items });
      return;
    }
    const props = ctx.catalog ? ctx.catalog.props.props.map(serializeCatalogProp) : [];
    res.json({ ok: true, categories, total: props.length, props });
  });

  app.get('/api/catalog/effects', (_req, res) => {
    const groups = ctx.catalog ? ctx.catalog.listCategories('effects') : [];
    const effects = ctx.catalog ? ctx.catalog.effects.effects.map(serializeCatalogEffect) : [];
    res.json({ ok: true, groups, effects });
  });

  // ==========================================================================
  // Arena Settings Studio (*_settings.txt & *_arena.txt)
  // ==========================================================================

  app.get(
    '/api/settings',
    asyncRoute((_req, res) => {
      const data = loadArenaSettingsPayload(ctx.projectDir, ctx.roomPath);
      const response: ArenaSettingsResponse = { ok: true, data };
      res.json(response);
    })
  );

  app.put(
    '/api/settings',
    asyncRoute(async (req, res) => {
      const body = req.body;
      if (!body || typeof body !== 'object') {
        throw new HttpError(400, 'Expected settings update payload object');
      }
      const camCount =
        ctx.roomPath && fs.existsSync(ctx.roomPath)
          ? Math.max(1, loadLevel(ctx.roomPath, ctx.catalog).cameras.length)
          : 1;
      const data = await enqueueWrite(() =>
        saveArenaSettingsPayload(ctx.projectDir, ctx.roomPath, body, ctx.confinement, camCount)
      );
      const response: ArenaSettingsResponse = { ok: true, data };
      res.json(response);
    })
  );

  app.post(
    '/api/settings/palette',
    asyncRoute(async (req, res) => {
      const parsed = savePaletteSchema.safeParse(req.body ?? {});
      if (!parsed.success) {
        throw new HttpError(400, 'Invalid palette settings payload', parsed.error.flatten());
      }
      const camCount =
        ctx.roomPath && fs.existsSync(ctx.roomPath)
          ? Math.max(1, loadLevel(ctx.roomPath, ctx.catalog).cameras.length)
          : 1;
      const data = await enqueueWrite(() =>
        applyPaletteToArenaSettings(ctx.projectDir, ctx.roomPath, parsed.data, ctx.confinement, camCount)
      );
      const response: ArenaSettingsResponse = { ok: true, data };
      res.json(response);
    })
  );

  // ==========================================================================
  // Preview, Palette LUT, Drizzle Render & Panorama Stitcher
  // ==========================================================================

  app.get('/api/palettes', (_req, res) => {
    res.json({ ok: true, ...listAvailablePalettes(ctx.config) });
  });

  app.get(
    '/api/palette/:id',
    asyncRoute((req, res) => {
      const data = decodePaletteJson(String(req.params.id), ctx.config);
      res.json(data);
    })
  );

  app.get('/api/screens', (_req, res) => {
    const { list } = scanRenderedScreens(ctx);
    res.json({ ok: true, screens: toPublicScreens(list) });
  });

  app.get(
    '/api/screen',
    asyncRoute((req, res) => {
      const file = typeof req.query.file === 'string' ? req.query.file : '';
      const allowedDirs = getAllowedScreenDirs(ctx);
      const safePath = resolveSafeChildFile(allowedDirs, file);
      if (!safePath.toLowerCase().endsWith('.png')) {
        throw new HttpError(400, 'Only PNG screen files can be served via /api/screen');
      }
      const buf = fs.readFileSync(safePath);
      res.setHeader('Content-Type', 'image/png');
      res.setHeader('Content-Length', String(buf.length));
      res.send(buf);
    })
  );

  app.get('/api/render/status', (_req, res) => {
    const status: RenderStatus = { ...ctx.renderStatus };
    if (status.state === 'rendering' && status.startedAt) {
      const startedMs = Date.parse(status.startedAt);
      if (Number.isFinite(startedMs)) {
        status.elapsedMs = Math.max(0, Date.now() - startedMs);
      }
    }
    res.json({ ok: true, status });
  });

  app.post(
    '/api/render',
    asyncRoute(async (req, res) => {
      const roomPath = ensureRoomLoaded();
      assertWritablePath(ctx.renderedDir, ctx.confinement);

      const parsed = renderRequestSchema.safeParse(req.body ?? {});
      if (!parsed.success) {
        throw new HttpError(400, 'Invalid render options', parsed.error.flatten());
      }

      if (ctx.renderStatus.state === 'rendering') {
        throw new HttpError(409, 'A Drizzle render is already in progress');
      }

      // Inspect expected camera count so progress bar + timeout scale accurately (e.g. 4x6 = 24 cams!)
      let expectedCameras = 0;
      try {
        const lvl = loadLevel(roomPath, ctx.catalog);
        expectedCameras = Math.max(0, lvl.cameras?.length ?? 0);
      } catch {
        expectedCameras = 0;
      }

      const defaultTimeoutMs = Math.max(180000, Math.min(900000, Math.max(1, expectedCameras) * 35000));

      ctx.renderStatus = {
        state: 'rendering',
        phase: 'initializing',
        percent: 2,
        currentCamera: 0,
        completedCameras: 0,
        totalCameras: expectedCameras,
        etaMs: null,
        message:
          expectedCameras > 0
            ? `Launching Drizzle for ${expectedCameras} camera${expectedCameras === 1 ? '' : 's'}…`
            : 'Launching Drizzle console renderer…',
        lastLogLine: null,
        startedAt: new Date().toISOString(),
        finishedAt: null,
        elapsedMs: 0,
        levelName: path.basename(roomPath, path.extname(roomPath)),
        outputTxt: null,
        outputPngs: [],
        error: null,
      };

      try {
        const result = await renderWithDrizzle({
          levelPath: roomPath,
          outputDir: ctx.renderedDir,
          dataDir: ctx.config.dataDir,
          rainedConsoleExe: ctx.config.rainedConsoleExe,
          threads: parsed.data.threads ?? 8,
          timeoutMs: parsed.data.timeoutMs ?? defaultTimeoutMs,
          expectedCameras,
          onProgress: (ev) => {
            if (ctx.renderStatus.state !== 'rendering') return;
            ctx.renderStatus = {
              ...ctx.renderStatus,
              phase: ev.phase,
              percent: ev.percent,
              currentCamera: ev.currentCamera,
              completedCameras: ev.completedCameras,
              totalCameras: ev.totalCameras || expectedCameras,
              elapsedMs: ev.elapsedMs,
              etaMs: ev.etaMs,
              message: ev.message,
              lastLogLine: ev.lastLogLine,
            };
          },
        });

        const outputPngNames = result.outputPngs.map((p) => path.basename(p.path));
        ctx.renderStatus = {
          state: 'done',
          phase: 'done',
          percent: 100,
          currentCamera: outputPngNames.length,
          completedCameras: outputPngNames.length,
          totalCameras: Math.max(expectedCameras, outputPngNames.length),
          etaMs: 0,
          message: `Completed ${outputPngNames.length} screen${outputPngNames.length === 1 ? '' : 's'} in ${(result.elapsedMs / 1000).toFixed(1)}s`,
          lastLogLine: ctx.renderStatus.lastLogLine,
          startedAt: ctx.renderStatus.startedAt,
          finishedAt: new Date().toISOString(),
          elapsedMs: result.elapsedMs,
          levelName: result.levelName,
          outputTxt: result.outputTxt,
          outputPngs: outputPngNames,
          error: null,
        };

        const { list } = scanRenderedScreens(ctx);
        res.json({
          ok: true,
          elapsedMs: result.elapsedMs,
          levelName: result.levelName,
          outputTxt: result.outputTxt,
          outputPngs: outputPngNames,
          screens: toPublicScreens(list),
          status: { ...ctx.renderStatus },
        });
      } catch (err) {
        ctx.renderStatus = {
          ...ctx.renderStatus,
          state: 'error',
          phase: 'error',
          finishedAt: new Date().toISOString(),
          error: (err as Error).message,
        };
        throw err;
      }
    })
  );

  const handlePanorama = async (req: Request, res: Response) => {
    assertWritablePath(ctx.renderedDir, ctx.confinement);
    const rawInput: Record<string, unknown> =
      req.method === 'GET'
        ? {
            ...(req.query.applyPalette !== undefined
              ? { applyPalette: req.query.applyPalette === 'true' || req.query.applyPalette === '1' }
              : {}),
            ...(req.query.palette !== undefined ? { palette: Number(req.query.palette) } : {}),
            ...(req.query.fadePalette !== undefined ? { fadePalette: Number(req.query.fadePalette) } : {}),
            ...(req.query.fadeStrength !== undefined ? { fadeStrength: Number(req.query.fadeStrength) } : {}),
            ...(req.query.effectColorA !== undefined ? { effectColorA: Number(req.query.effectColorA) } : {}),
            ...(req.query.effectColorB !== undefined ? { effectColorB: Number(req.query.effectColorB) } : {}),
            ...(req.query.darkness !== undefined ? { darkness: Number(req.query.darkness) } : {}),
          }
        : (req.body ?? {});

    const parsed = panoramaRequestSchema.safeParse(rawInput);
    if (!parsed.success) {
      throw new HttpError(400, 'Invalid panorama request', parsed.error.flatten());
    }

    const level = ctx.roomPath && fs.existsSync(ctx.roomPath) ? loadLevel(ctx.roomPath, ctx.catalog) : null;
    const result = await enqueueWrite(() =>
      buildArenaPanorama(level, ctx, ctx.config, parsed.data as PanoramaRequest)
    );
    res.json(result);
  };

  app.post('/api/panorama', asyncRoute(handlePanorama));
  app.get('/api/panorama', asyncRoute(handlePanorama));

  // ==========================================================================
  // QA: Lint, Playtest, Snapshots, Diff & Feedback Pins
  // ==========================================================================

  const handleLint = (_req: Request, res: Response) => {
    const roomPath = ensureRoomLoaded();
    const level = loadLevel(roomPath, ctx.catalog);
    const lint = lintLevel(level, { filePath: roomPath, catalog: ctx.catalog });
    res.json({ ok: true, lint });
  };
  app.post('/api/lint', asyncRoute(handleLint));
  app.get('/api/lint', asyncRoute(handleLint));

  const handlePlaytest = (_req: Request, res: Response) => {
    const roomPath = ensureRoomLoaded();
    const level = loadLevel(roomPath, ctx.catalog);
    const playtest = runPlaytest(level);
    res.json({ ok: true, playtest });
  };
  app.post('/api/playtest', asyncRoute(handlePlaytest));
  app.get('/api/playtest', asyncRoute(handlePlaytest));

  app.get('/api/snapshots', (_req, res) => {
    const snapshots = listSnapshotsSafe(ctx.roomPath, ctx.workflowDir);
    res.json({ ok: true, snapshots });
  });

  app.post(
    '/api/snapshots',
    asyncRoute(async (req, res) => {
      const roomPath = ensureRoomLoaded();
      assertWritablePath(ctx.workflowDir, ctx.confinement);
      const parsed = createSnapshotSchema.safeParse(req.body ?? {});
      if (!parsed.success) {
        throw new HttpError(400, 'Invalid snapshot payload', parsed.error.flatten());
      }
      const snapshot = await enqueueWrite(() =>
        createSnapshotSafe(roomPath, {
          label: parsed.data.label || 'studio-manual',
          notes: parsed.data.notes,
          workflowDir: ctx.workflowDir,
        })
      );
      const snapshots = listSnapshotsSafe(roomPath, ctx.workflowDir);
      res.json({ ok: true, snapshot, snapshots });
    })
  );

  const handleSnapshotDiff = (req: Request, res: Response) => {
    const roomPath = ensureRoomLoaded();
    const rawInput =
      req.method === 'GET'
        ? {
            beforeSnapshotId:
              typeof req.query.beforeSnapshotId === 'string'
                ? req.query.beforeSnapshotId
                : typeof req.query.snapshotId === 'string'
                  ? req.query.snapshotId
                  : undefined,
            afterSnapshotId:
              typeof req.query.afterSnapshotId === 'string' ? req.query.afterSnapshotId : undefined,
          }
        : (req.body ?? {});

    const parsed = diffRequestSchema.safeParse(rawInput);
    if (!parsed.success) {
      throw new HttpError(400, 'Invalid diff request', parsed.error.flatten());
    }

    const snapshots = listSnapshotsSafe(roomPath, ctx.workflowDir);
    if (snapshots.length === 0) {
      throw new HttpError(404, 'No snapshots found to diff against. Create a snapshot first.');
    }

    const beforeSnap = parsed.data.beforeSnapshotId
      ? snapshots.find((s) => s.id === parsed.data.beforeSnapshotId)
      : snapshots[0];
    if (!beforeSnap || !beforeSnap.snapshotFilePath || !fs.existsSync(beforeSnap.snapshotFilePath)) {
      throw new HttpError(404, `Before snapshot '${parsed.data.beforeSnapshotId ?? 'latest'}' not found`);
    }

    let afterPath = roomPath;
    if (parsed.data.afterSnapshotId) {
      const afterSnap = snapshots.find((s) => s.id === parsed.data.afterSnapshotId);
      if (!afterSnap || !afterSnap.snapshotFilePath || !fs.existsSync(afterSnap.snapshotFilePath)) {
        throw new HttpError(404, `After snapshot '${parsed.data.afterSnapshotId}' not found`);
      }
      afterPath = afterSnap.snapshotFilePath;
    }

    const diff = diffLevelFiles(beforeSnap.snapshotFilePath, afterPath, { catalog: ctx.catalog });
    res.json({ ok: true, diff });
  };

  app.post('/api/snapshots/diff', asyncRoute(handleSnapshotDiff));
  app.get('/api/snapshots/diff', asyncRoute(handleSnapshotDiff));

  app.post(
    '/api/snapshots/restore',
    asyncRoute(async (req, res) => {
      const roomPath = assertWritablePath(ensureRoomLoaded(), ctx.confinement);
      const parsed = restoreSnapshotSchema.safeParse(req.body ?? {});
      if (!parsed.success) {
        throw new HttpError(400, 'snapshotId is required', parsed.error.flatten());
      }

      const response = await enqueueWrite<ArenaPatchResponse>(() => {
        const snapshotsBefore = listSnapshotsSafe(roomPath, ctx.workflowDir);
        const target = snapshotsBefore.find((s) => s.id === parsed.data.snapshotId);
        if (!target || !target.snapshotFilePath || !fs.existsSync(target.snapshotFilePath)) {
          throw new HttpError(404, `Snapshot '${parsed.data.snapshotId}' not found`);
        }

        // Always create a safety backup before overwriting current room
        const safetySnap = createSnapshotSafe(roomPath, {
          label: 'pre-restore-backup',
          workflowDir: ctx.workflowDir,
        });

        fs.copyFileSync(target.snapshotFilePath, roomPath);
        let lightmapModified = false;
        const ext = path.extname(roomPath).toLowerCase();
        if (ext === '.txt' && target.snapshotLightmapPath && fs.existsSync(target.snapshotLightmapPath)) {
          const destPng = path.join(path.dirname(roomPath), `${path.basename(roomPath, ext)}.png`);
          fs.copyFileSync(target.snapshotLightmapPath, destPng);
          lightmapModified = true;
          ctx.lightmapVersion++;
        }

        const level = loadLevel(roomPath, ctx.catalog);
        const lint = lintLevel(level, { filePath: roomPath, catalog: ctx.catalog });
        const playtest = runPlaytest(level);
        const snapshots = listSnapshotsSafe(roomPath, ctx.workflowDir);

        return {
          ok: true,
          appliedCount: 1,
          results: [{ op: 'restore_snapshot', snapshotId: target.id, ok: true }],
          saved: {
            filePath: roomPath,
            bytes: fs.statSync(roomPath).size,
          },
          lightmapModified,
          lightmapVersion: ctx.lightmapVersion,
          snapshotCreated: true,
          snapshot: safetySnap,
          room: serializeRoomPayload(level, roomPath),
          lint,
          playtest,
          snapshots,
        };
      });

      res.json(response);
    })
  );

  // Feedback Pins
  app.get('/api/pins', (_req, res) => {
    res.json({ ok: true, pins: readPins(ctx.workflowDir) });
  });

  const handlePinMutation = async (body: Record<string, unknown>) => {
    assertWritablePath(ctx.workflowDir, ctx.confinement);
    return enqueueWrite(() => {
      const pins = readPins(ctx.workflowDir);
      const action = String(body.action || (body.id ? 'update' : 'add')).toLowerCase();
      const targetId = body.id ? String(body.id) : null;

      if (action === 'add' || action === 'create') {
        const text = String(body.text ?? '').trim();
        if (!text) throw new HttpError(400, 'Pin text is required');
        const layerNum = Math.max(1, Math.min(3, Math.trunc(Number(body.layer ?? 1)) || 1)) as LayerIndex;
        const pin: FeedbackPin = {
          id: targetId || `pin-${Date.now().toString(36)}-${crypto.randomBytes(2).toString('hex')}`,
          x: Math.trunc(Number(body.x ?? 0)),
          y: Math.trunc(Number(body.y ?? 0)),
          layer: layerNum,
          category: String(body.category || 'general').trim() || 'general',
          text,
          status: body.status === 'resolved' ? 'resolved' : 'open',
          createdAt: new Date().toISOString(),
          author: String(body.author || 'user').trim() || 'user',
        };
        pins.push(pin);
        writePins(ctx.workflowDir, pins);
        return { ok: true, action: 'add', pin, pins };
      }

      if (action === 'clear_resolved') {
        const remaining = pins.filter((p) => p.status !== 'resolved');
        writePins(ctx.workflowDir, remaining);
        return { ok: true, action: 'clear_resolved', pins: remaining };
      }

      if (!targetId) throw new HttpError(400, `Pin id is required for action '${action}'`);
      const idx = pins.findIndex((p) => p.id === targetId);
      if (idx === -1) throw new HttpError(404, `Pin '${targetId}' not found`);

      if (action === 'delete' || action === 'remove') {
        const [removed] = pins.splice(idx, 1);
        writePins(ctx.workflowDir, pins);
        return { ok: true, action: 'delete', pin: removed, pins };
      }

      const pin: FeedbackPin = { ...pins[idx] };
      if (action === 'resolve') {
        pin.status = 'resolved';
        pin.resolvedAt = new Date().toISOString();
      } else if (action === 'reopen') {
        pin.status = 'open';
      }
      if (body.status === 'open' || body.status === 'resolved') pin.status = body.status;
      if (body.text !== undefined) pin.text = String(body.text).trim();
      if (body.category !== undefined) pin.category = String(body.category).trim() || 'general';
      if (body.resolutionNote !== undefined) pin.resolutionNote = String(body.resolutionNote);
      if (body.x !== undefined) pin.x = Math.trunc(Number(body.x));
      if (body.y !== undefined) pin.y = Math.trunc(Number(body.y));
      if (body.layer !== undefined) {
        pin.layer = Math.max(1, Math.min(3, Math.trunc(Number(body.layer)) || 1)) as LayerIndex;
      }
      pin.updatedAt = new Date().toISOString();
      pins[idx] = pin;
      writePins(ctx.workflowDir, pins);
      return { ok: true, action, pin, pins };
    });
  };

  app.post(
    '/api/pins',
    asyncRoute(async (req, res) => {
      res.json(await handlePinMutation((req.body ?? {}) as Record<string, unknown>));
    })
  );

  app.patch(
    '/api/pins/:id',
    asyncRoute(async (req, res) => {
      res.json(
        await handlePinMutation({
          ...((req.body ?? {}) as Record<string, unknown>),
          action: (req.body as Record<string, unknown>)?.action ?? 'update',
          id: req.params.id,
        })
      );
    })
  );

  app.delete(
    '/api/pins/:id',
    asyncRoute(async (req, res) => {
      res.json(await handlePinMutation({ action: 'delete', id: req.params.id }));
    })
  );

  // ==========================================================================
  // Safe Deploy, Rain World Logs, UAT Checklist & Live Rained GUI Bridge
  // ==========================================================================

  app.post(
    '/api/deploy',
    asyncRoute(async (req, res) => {
      assertWritablePath(ctx.projectDir, ctx.confinement);
      const parsed = deployRequestSchema.safeParse(req.body ?? {});
      if (!parsed.success) {
        throw new HttpError(400, 'Invalid deploy request', parsed.error.flatten());
      }
      const d = parsed.data;

      const result = await enqueueWrite(() => {
        // Optional modinfo.json update inside writable modDir
        const modDir = fs.existsSync(path.join(ctx.projectDir, 'mod'))
          ? path.join(ctx.projectDir, 'mod')
          : path.join(ctx.projectDir, 'mod');
        assertWritablePath(modDir, ctx.confinement);
        fs.mkdirSync(modDir, { recursive: true });

        if (d.modInfo) {
          const modInfoPath = path.join(modDir, 'modinfo.json');
          let existing: Record<string, unknown> = {};
          if (fs.existsSync(modInfoPath)) {
            try {
              existing = JSON.parse(fs.readFileSync(modInfoPath, 'utf8'));
            } catch {
              existing = {};
            }
          }
          const updatedModInfo = {
            ...existing,
            ...(d.modInfo.id ? { id: validateArenaSlug(d.modInfo.id) } : {}),
            ...(d.modInfo.name ? { name: d.modInfo.name.trim() } : {}),
            ...(d.modInfo.version ? { version: d.modInfo.version.trim() } : {}),
            ...(d.modInfo.authors !== undefined ? { authors: d.modInfo.authors.trim() } : {}),
            ...(d.modInfo.description !== undefined ? { description: d.modInfo.description.trim() } : {}),
            target_game_version: existing.target_game_version ?? 'v1.11.8',
            tags: Array.isArray(existing.tags)
              ? Array.from(new Set([...existing.tags, 'Arenas']))
              : ['Arenas'],
          };
          writeJsonAtomic(modInfoPath, updatedModInfo);
        }

        // Sync fresh Drizzle-rendered room geometry + screen PNGs into mod/levels/ when present
        const resolvedSettings = resolveArenaSettingsFiles(ctx.projectDir, ctx.roomPath);
        const arenaName = d.arenaName?.trim() || resolvedSettings.arenaName;
        if (ctx.roomPath && fs.existsSync(ctx.renderedDir)) {
          const roomStem = path.basename(ctx.roomPath, path.extname(ctx.roomPath));
          const renderedTxt = path.join(ctx.renderedDir, `${roomStem}.txt`);
          if (fs.existsSync(renderedTxt)) {
            fs.mkdirSync(resolvedSettings.levelsDir, { recursive: true });
            const destTxt = path.join(resolvedSettings.levelsDir, `${arenaName}.txt`);
            if (!fs.existsSync(destTxt) || fs.statSync(renderedTxt).mtimeMs > fs.statSync(destTxt).mtimeMs) {
              fs.copyFileSync(renderedTxt, destTxt);
            }
          }
          const screenRe = new RegExp(`^${roomStem.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}_(\\d+)\\.png$`, 'i');
          for (const f of fs.readdirSync(ctx.renderedDir)) {
            const m = f.match(screenRe);
            if (!m) continue;
            fs.mkdirSync(resolvedSettings.levelsDir, { recursive: true });
            const srcPng = path.join(ctx.renderedDir, f);
            const destPng = path.join(resolvedSettings.levelsDir, `${arenaName}_${m[1]}.png`);
            if (!fs.existsSync(destPng) || fs.statSync(srcPng).mtimeMs > fs.statSync(destPng).mtimeMs) {
              fs.copyFileSync(srcPng, destPng);
            }
          }
        }

        return packageAndDeployMod(ctx.projectDir, {
          modType: 'arena',
          deploy: d.deploy === true,
          deployFolderName: d.deployFolderName,
          arenaName,
          generateThumbnail: d.generateThumbnail !== false,
          keepExistingThumbnail: d.keepExistingThumbnail === true,
          ...(d.palette !== undefined && d.palette !== null ? { palette: d.palette } : {}),
          ...(d.fadePalette !== undefined ? { fadePalette: d.fadePalette } : {}),
          ...(d.fadeStrength !== undefined ? { fadeStrength: d.fadeStrength } : {}),
          ...(d.effectColorA !== undefined ? { effectColorA: d.effectColorA } : {}),
          ...(d.effectColorB !== undefined ? { effectColorB: d.effectColorB } : {}),
          forceDeploy: d.forceDeploy === true,
          rainWorldDir: ctx.config.rainWorldDir,
          rainedDir: ctx.config.rainedDir,
          dataDir: ctx.config.dataDir,
        });
      });

      res.json(result);
    })
  );

  app.get(
    '/api/logs',
    asyncRoute((req, res) => {
      const inspected = inspectRainWorldLogs({
        rainWorldDir: ctx.config.rainWorldDir,
        modId: typeof req.query.modId === 'string' ? req.query.modId : undefined,
        query: typeof req.query.query === 'string' ? req.query.query : undefined,
        onlyErrors: req.query.onlyErrors === 'true' || req.query.onlyErrors === '1',
        tail: req.query.tail !== undefined ? Number(req.query.tail) : 80,
      });
      res.json({ ok: true, ...inspected });
    })
  );

  // UAT Checklist
  app.get('/api/uat', (_req, res) => {
    res.json({ ok: true, uat: readUat(ctx.workflowDir) });
  });

  const handleUatMutation = async (body: Record<string, unknown>) => {
    assertWritablePath(ctx.workflowDir, ctx.confinement);
    return enqueueWrite(() => {
      // Allow PUT /api/uat with full items array replacement
      if (Array.isArray(body.items) && !body.action) {
        const cur = readUat(ctx.workflowDir);
        const saved = writeUat(ctx.workflowDir, {
          ...cur,
          items: body.items as UatItem[],
        });
        return { ok: true, uat: saved };
      }

      const uat = readUat(ctx.workflowDir);
      const action = String(body.action || 'update').toLowerCase();

      if (action === 'reset') {
        const now = new Date().toISOString();
        for (const it of uat.items) {
          it.status = 'pending';
          it.checked = false;
          it.notes = '';
          it.updatedAt = now;
        }
        return { ok: true, uat: writeUat(ctx.workflowDir, uat) };
      }

      if (action === 'add') {
        const title = String(body.title || '').trim();
        if (!title) throw new HttpError(400, 'UAT item title is required');
        const item: UatItem = {
          id: `uat-${Date.now().toString(36)}-${crypto.randomBytes(2).toString('hex')}`,
          category: String(body.category || 'Custom').trim() || 'Custom',
          title,
          description: String(body.description || '').trim(),
          status: 'pending',
          checked: false,
          notes: String(body.notes || ''),
          updatedAt: new Date().toISOString(),
        };
        uat.items.push(item);
        return { ok: true, item, uat: writeUat(ctx.workflowDir, uat) };
      }

      const id = body.id ? String(body.id) : '';
      const idx = uat.items.findIndex((it) => it.id === id);
      if (idx === -1) throw new HttpError(404, `UAT item '${id}' not found`);

      if (action === 'delete') {
        const [removed] = uat.items.splice(idx, 1);
        return { ok: true, item: removed, uat: writeUat(ctx.workflowDir, uat) };
      }

      const item = { ...uat.items[idx] };
      if (action === 'toggle') {
        item.status = item.status === 'pass' ? 'pending' : 'pass';
        item.checked = item.status === 'pass';
      } else {
        if (typeof body.status === 'string' && ['pending', 'pass', 'fail', 'blocked'].includes(body.status)) {
          item.status = body.status as UatStatus;
          item.checked = item.status === 'pass';
        } else if (typeof body.checked === 'boolean') {
          item.checked = body.checked;
          item.status = body.checked ? 'pass' : 'pending';
        }
      }
      if (body.notes !== undefined) item.notes = String(body.notes);
      if (body.title !== undefined && String(body.title).trim()) item.title = String(body.title).trim();
      if (body.description !== undefined) item.description = String(body.description);
      if (body.category !== undefined && String(body.category).trim()) item.category = String(body.category).trim();
      item.updatedAt = new Date().toISOString();
      uat.items[idx] = item;

      return { ok: true, item, uat: writeUat(ctx.workflowDir, uat) };
    });
  };

  app.post(
    '/api/uat',
    asyncRoute(async (req, res) => {
      res.json(await handleUatMutation((req.body ?? {}) as Record<string, unknown>));
    })
  );

  app.put(
    '/api/uat',
    asyncRoute(async (req, res) => {
      res.json(await handleUatMutation((req.body ?? {}) as Record<string, unknown>));
    })
  );

  // Live Rained GUI Bridge
  app.get('/api/bridge/status', (_req, res) => {
    res.json({ ok: true, bridge: getBridgeStatusWithInstall(ctx.configOverrides) });
  });

  const handleBridgeSync = async (rawBody: unknown): Promise<BridgeSyncResponse> => {
    const parsed = bridgeSyncSchema.safeParse(rawBody ?? {});
    if (!parsed.success) {
      throw new HttpError(400, 'Invalid bridge sync request', parsed.error.flatten());
    }
    const { action, x, y, layer, zoom, clearEvents } = parsed.data;
    const bridge = getBridgeStatusWithInstall(ctx.configOverrides);

    if (action === 'status') {
      return { ok: true, connected: bridge.connected, action, bridge };
    }

    if (action === 'launch') {
      const launched = launchRainedGui(ctx.roomPath, ctx.configOverrides);
      return {
        ok: Boolean(launched.launched),
        connected: bridge.connected,
        action,
        message: String(launched.hint ?? launched.error ?? ''),
        bridge,
        result: launched,
      };
    }

    if (action === 'events') {
      const events = getBridgeEvents(ctx.configOverrides, { clear: Boolean(clearEvents) });
      return { ok: true, connected: bridge.connected, action, bridge, result: events };
    }

    if (!bridge.connected) {
      return {
        ok: false,
        connected: false,
        action,
        message: 'Rained Live Bridge is not connected. Launch Rained.exe with rained_mcp_bridge.lua first.',
        bridge,
      };
    }

    let command: string = action;
    let args: Record<string, unknown> = {};
    if (action === 'open') {
      if (!ctx.roomPath) throw new HttpError(400, 'No room open in Arena Studio');
      command = 'open_level';
      args = { path: ctx.roomPath };
    } else if (action === 'reload') {
      command = 'reload_level';
    } else if (action === 'save') {
      command = 'save_level';
    } else if (action === 'focus') {
      command = 'focus_tile';
      args = {
        x: x ?? 0,
        y: y ?? 0,
        ...(layer !== undefined ? { layer } : {}),
        ...(zoom !== undefined ? { zoom } : {}),
      };
    } else if (action === 'summary') {
      command = 'get_summary';
    }

    const result = await sendBridgeCommand(command, args, {
      bridgeDir: ctx.config.bridgeDir,
      timeoutMs: 5000,
    });
    return {
      ok: true,
      connected: true,
      action,
      bridge: getBridgeStatusWithInstall(ctx.configOverrides),
      result,
    };
  };

  app.post(
    '/api/bridge/sync',
    asyncRoute(async (req, res) => {
      res.json(await handleBridgeSync(req.body));
    })
  );

  app.post(
    '/api/bridge/launch',
    asyncRoute(async (_req, res) => {
      res.json(await handleBridgeSync({ action: 'launch' }));
    })
  );

  app.post(
    '/api/bridge/command',
    asyncRoute(async (req, res) => {
      const body = (req.body ?? {}) as Record<string, unknown>;
      const action = body.action ?? body.command ?? 'status';
      res.json(await handleBridgeSync({ ...body, action }));
    })
  );

  // Explicit 404 for unknown /api/* routes (including confirming zero /api/region* or /api/world* routes)
  app.use('/api', (req, res) => {
    res.status(404).json({
      ok: false,
      error: `Unknown Arena Studio API endpoint: ${req.method} ${req.originalUrl}`,
    });
  });

  // ==========================================================================
  // Production Static Client Serving (with SPA Fallback)
  // ==========================================================================

  const clientDistDir = detectClientDistDir(options.clientDistDir);
  if (clientDistDir) {
    app.use(express.static(clientDistDir, { index: 'index.html' }));
    app.get('*', (req, res, next) => {
      if (req.path.startsWith('/api')) {
        next();
        return;
      }
      res.sendFile(path.join(clientDistDir, 'index.html'));
    });
  }

  // ==========================================================================
  // Centralized Error Handler
  // ==========================================================================

  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    if (err instanceof HttpError) {
      res.status(err.statusCode).json({
        ok: false,
        error: err.message,
        ...(err.details !== undefined ? { details: err.details } : {}),
      });
      return;
    }

    const anyErr = err as { statusCode?: number; status?: number; message?: string };
    const status =
      typeof anyErr?.statusCode === 'number'
        ? anyErr.statusCode
        : typeof anyErr?.status === 'number'
          ? anyErr.status
          : 500;
    const message = anyErr?.message || String(err);
    res.status(status).json({ ok: false, error: message });
  });

  return {
    app,
    ctx,
    setBoundPort(port: number) {
      ctx.port = port;
    },
  };
}
