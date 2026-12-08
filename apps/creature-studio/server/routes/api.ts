/**
 * REST API router implementing all 12 API_ROUTES from `shared/constants.ts`.
 */

import { Router, type NextFunction, type Request, type Response } from 'express';
import {
  createProjectInputSchema,
  creatureProjectSchema,
  sfxSynthRequestSchema,
  sfxUploadRequestSchema,
  spriteUploadRequestSchema,
  uatUpdateSchema,
} from '../../shared/schema.js';
import type { CreatureProject, ExportSourceResponse } from '../../shared/types.js';
import { type CodegenFn, invokeCodegen } from '../services/codegenBridge.js';
import { deployCreatureProject } from '../services/deploy.js';
import { buildCreatureProject } from '../services/dotnetBuild.js';
import { type StudioPaths, inspectEnvironment } from '../services/env.js';
import {
  exportProjectSource,
  readCustomSourceFromDisk,
  resolveModSourceDir,
} from '../services/exportSource.js';
import { inspectLogs } from '../services/logs.js';
import { auditProjectPpu, normalizeProjectSpritesPpu } from '../services/ppuGuard.js';
import type { ProjectStore } from '../services/projectStore.js';
import {
  listPreviewRooms,
  listRainWorldPalettes,
  resolvePreviewRoomPngPath,
  resolveRainWorldPalettePngPath,
} from '../services/rainWorldAssets.js';
import { HttpError, assertSafeModIdForDeploy, assertSafeProjectId } from '../services/security.js';
import {
  getProjectSfxFilePath,
  synthesizeProjectSfx,
  uploadProjectSfx,
} from '../services/sfxManager.js';

export interface ApiRouterDeps {
  paths: StudioPaths;
  store: ProjectStore;
  serverPort: number;
  clientPort: number;
  codegen?: CodegenFn;
  buildTimeoutMs?: number;
  dotnetCommand?: string;
}

type AsyncRouteHandler = (req: Request, res: Response, next: NextFunction) => Promise<void> | void;

function asyncHandler(fn: AsyncRouteHandler) {
  return (req: Request, res: Response, next: NextFunction) => {
    Promise.resolve(fn(req, res, next)).catch(next);
  };
}

function resolveProjectOrOverride(
  store: ProjectStore,
  idParam: string,
  body: unknown,
): CreatureProject {
  const safeId = assertSafeProjectId(idParam);
  const rawBody = body && typeof body === 'object' ? (body as Record<string, unknown>) : null;
  const candidate =
    rawBody && rawBody.project && typeof rawBody.project === 'object'
      ? rawBody.project
      : rawBody && typeof rawBody.tier === 'string' && typeof rawBody.modId === 'string'
        ? rawBody
        : null;

  if (candidate) {
    return creatureProjectSchema.parse({
      ...(candidate as Record<string, unknown>),
      id: safeId,
    }) as CreatureProject;
  }

  return store.getProject(safeId);
}

export function createApiRouter(deps: ApiRouterDeps): Router {
  const router = Router();
  const { paths, store } = deps;

  // 1. GET /api/env
  router.get(
    '/env',
    asyncHandler((_req, res) => {
      const env = inspectEnvironment(paths, {
        serverPort: deps.serverPort,
        clientPort: deps.clientPort,
      });
      res.json(env);
    }),
  );

  // 2. GET /api/projects
  router.get(
    '/projects',
    asyncHandler((_req, res) => {
      res.json(store.listProjects());
    }),
  );

  // 3. POST /api/projects
  router.post(
    '/projects',
    asyncHandler((req, res) => {
      const input = createProjectInputSchema.parse(req.body ?? {});
      const project = store.createProject(input);
      res.status(201).json(project);
    }),
  );

  // 4. GET /api/projects/:id
  router.get(
    '/projects/:id',
    asyncHandler((req, res) => {
      const project = store.getProject(req.params.id);
      res.json(project);
    }),
  );

  // 5. PUT /api/projects/:id
  router.put(
    '/projects/:id',
    asyncHandler((req, res) => {
      const updated = store.updateProject(req.params.id, req.body);
      res.json(updated);
    }),
  );

  // 6. DELETE /api/projects/:id
  router.delete(
    '/projects/:id',
    asyncHandler((req, res) => {
      const result = store.deleteProject(req.params.id);
      res.json({ ok: true, id: result.id });
    }),
  );

  // 7. POST /api/projects/:id/duplicate
  router.post(
    '/projects/:id/duplicate',
    asyncHandler((req, res) => {
      const copy = store.duplicateProject(req.params.id);
      res.status(201).json(copy);
    }),
  );

  // 8. POST /api/projects/:id/generate
  router.post(
    '/projects/:id/generate',
    asyncHandler(async (req, res) => {
      const project = resolveProjectOrOverride(store, req.params.id, req.body);
      if (project.customSourceLock === true) {
        const bespoke = readCustomSourceFromDisk(project, paths);
        if (bespoke) {
          res.json(bespoke);
          return;
        }
      }
      const generated = await invokeCodegen(project, paths, deps.codegen);
      res.json({ ...generated, sourceMode: 'generated' as const });
    }),
  );

  // 9. POST /api/projects/:id/export-source
  router.post(
    '/projects/:id/export-source',
    asyncHandler(async (req, res) => {
      const project = resolveProjectOrOverride(store, req.params.id, req.body);
      const rawBody =
        req.body && typeof req.body === 'object' ? (req.body as Record<string, unknown>) : {};
      const exported = await exportProjectSource(project, paths, store, {
        codegen: deps.codegen,
        forceOverwrite: Boolean(rawBody.forceOverwrite),
      });
      const payload: ExportSourceResponse = {
        ok: exported.ok,
        projectId: exported.projectId,
        sourceDir: exported.sourceDir,
        filesWritten: exported.filesWritten,
        warnings: exported.warnings,
        sourceMode: exported.sourceMode,
        skippedOverwrite: exported.skippedOverwrite,
      };
      res.json(payload);
    }),
  );

  // 10. POST /api/projects/:id/sprites
  router.post(
    '/projects/:id/sprites',
    asyncHandler((req, res) => {
      const parsed = spriteUploadRequestSchema.parse(req.body);
      const result = store.saveSprite(req.params.id, parsed);
      res.status(201).json(result);
    }),
  );

  // 11. GET /api/projects/:id/sprites/:filename
  router.get(
    '/projects/:id/sprites/:filename',
    asyncHandler((req, res) => {
      const filePath = store.getSpriteFilePath(req.params.id, req.params.filename);
      res.setHeader('Content-Type', 'image/png');
      res.setHeader('Cache-Control', 'no-cache');
      res.sendFile(filePath);
    }),
  );

  // 11b. GET /api/projects/:id/ppu-audit
  router.get(
    '/projects/:id/ppu-audit',
    asyncHandler((req, res) => {
      const project = store.getProject(req.params.id);
      const audit = auditProjectPpu(project, paths, store);
      res.json(audit);
    }),
  );

  // 11c. POST /api/projects/:id/sprites/normalize-ppu
  router.post(
    '/projects/:id/sprites/normalize-ppu',
    asyncHandler((req, res) => {
      const project = store.getProject(req.params.id);
      const result = normalizeProjectSpritesPpu(project, paths, store);
      res.json(result);
    }),
  );

  // 11d. POST /api/projects/:id/sfx (Upload custom WAV/OGG clip)
  router.post(
    '/projects/:id/sfx',
    asyncHandler((req, res) => {
      const parsed = sfxUploadRequestSchema.parse(req.body);
      const project = store.getProject(req.params.id);
      const workspaceModDir = `${resolveModSourceDir(project, paths)}/mod`;
      const result = uploadProjectSfx(req.params.id, parsed, paths, store, workspaceModDir);
      res.status(201).json(result);
    }),
  );

  // 11e. POST /api/projects/:id/sfx/synth (Synthesize organic bio-acoustic WAVs)
  router.post(
    '/projects/:id/sfx/synth',
    asyncHandler((req, res) => {
      const parsed = sfxSynthRequestSchema.parse(req.body);
      const project = store.getProject(req.params.id);
      const workspaceModDir = `${resolveModSourceDir(project, paths)}/mod`;
      const result = synthesizeProjectSfx(req.params.id, parsed, paths, store, workspaceModDir);
      res.json(result);
    }),
  );

  // 11f. GET /api/projects/:id/sfx/:filename (Serve WAV/OGG with strict path confinement)
  router.get(
    '/projects/:id/sfx/:filename',
    asyncHandler((req, res) => {
      store.getProject(req.params.id);
      const filePath = getProjectSfxFilePath(req.params.id, req.params.filename, paths);
      const isOgg = filePath.toLowerCase().endsWith('.ogg');
      res.setHeader('Content-Type', isOgg ? 'audio/ogg' : 'audio/wav');
      res.setHeader('Cache-Control', 'no-cache');
      res.sendFile(filePath);
    }),
  );

  // 12. POST /api/projects/:id/build
  router.post(
    '/projects/:id/build',
    asyncHandler(async (req, res) => {
      const project = resolveProjectOrOverride(store, req.params.id, req.body);
      const buildResult = await buildCreatureProject(project, paths, store, {
        codegen: deps.codegen,
        timeoutMs: deps.buildTimeoutMs,
        dotnetCommand: deps.dotnetCommand,
      });
      res.json(buildResult);
    }),
  );

  // 13. POST /api/projects/:id/deploy
  router.post(
    '/projects/:id/deploy',
    asyncHandler(async (req, res) => {
      const project = store.getProject(req.params.id);
      const body =
        req.body && typeof req.body === 'object' ? (req.body as Record<string, unknown>) : {};

      // Allow explicit modId override validation (and reject protected vanilla/DLC IDs with HTTP 400)
      const effectiveModId =
        typeof body.modId === 'string' && body.modId.trim().length > 0
          ? assertSafeModIdForDeploy(body.modId)
          : assertSafeModIdForDeploy(project.modId);

      const effectiveProject: CreatureProject =
        effectiveModId === project.modId ? project : { ...project, modId: effectiveModId };

      const result = await deployCreatureProject(effectiveProject, paths, store, {
        autoBuild: Boolean(body.autoBuild),
        codegen: deps.codegen,
        dotnetCommand: deps.dotnetCommand,
      });
      res.json(result);
    }),
  );

  // 14. GET /api/logs
  router.get(
    '/logs',
    asyncHandler(async (req, res) => {
      const modId = typeof req.query.modId === 'string' ? req.query.modId.trim() : undefined;
      const query = typeof req.query.query === 'string' ? req.query.query.trim() : undefined;
      const onlyErrors =
        req.query.onlyErrors === 'true' || req.query.onlyErrors === '1';
      const tailRaw = typeof req.query.tail === 'string' ? Number(req.query.tail) : undefined;
      const tail =
        tailRaw !== undefined && Number.isFinite(tailRaw) && tailRaw > 0
          ? Math.min(Math.trunc(tailRaw), 500)
          : undefined;

      const report = await inspectLogs(paths, { modId, query, onlyErrors, tail });
      res.json(report);
    }),
  );

  // 15. GET /api/projects/:id/uat
  router.get(
    '/projects/:id/uat',
    asyncHandler((req, res) => {
      const state = store.getUat(req.params.id);
      res.json(state);
    }),
  );

  // 16. PUT /api/projects/:id/uat
  router.put(
    '/projects/:id/uat',
    asyncHandler((req, res) => {
      const parsed = uatUpdateSchema.parse(req.body);
      const state = store.saveUat(req.params.id, parsed.items);
      res.json(state);
    }),
  );

  // 17. GET /api/palettes
  router.get(
    '/palettes',
    asyncHandler((_req, res) => {
      res.json(listRainWorldPalettes(paths));
    }),
  );

  // 18. GET /api/palettes/:index
  router.get(
    '/palettes/:index',
    asyncHandler((req, res) => {
      const filePath = resolveRainWorldPalettePngPath(paths, req.params.index);
      res.setHeader('Content-Type', 'image/png');
      res.setHeader('Cache-Control', 'public, max-age=300');
      res.sendFile(filePath);
    }),
  );

  // 19. GET /api/preview-rooms
  router.get(
    '/preview-rooms',
    asyncHandler((_req, res) => {
      res.json(listPreviewRooms(paths));
    }),
  );

  // 20. GET /api/preview-rooms/:id.png (strict curated allowlist only)
  router.get(
    '/preview-rooms/:id.png',
    asyncHandler((req, res) => {
      const filePath = resolvePreviewRoomPngPath(paths, req.params.id);
      res.setHeader('Content-Type', 'image/png');
      res.setHeader('Cache-Control', 'public, max-age=300');
      res.sendFile(filePath);
    }),
  );

  // Reject malformed / non-.png preview-room paths cleanly with HTTP 400
  router.get(
    '/preview-rooms/:raw',
    asyncHandler((req) => {
      throw new HttpError(400, `Invalid preview room request "${req.params.raw}".`);
    }),
  );

  return router;
}
