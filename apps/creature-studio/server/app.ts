/**
 * Express application factory (`createApp`) for Rain World Creature Studio.
 * Supports isolated path overrides for Supertest integration tests and static
 * serving of built client assets (`dist/client/index.html` or `dist/index.html`).
 */

import fs from 'node:fs';
import path from 'node:path';
import express, { type Express, type NextFunction, type Request, type Response } from 'express';
import { ZodError } from 'zod';
import { DEFAULT_CLIENT_PORT, DEFAULT_SERVER_PORT } from '../shared/constants.js';
import { createApiRouter } from './routes/api.js';
import type { CodegenFn } from './services/codegenBridge.js';
import { type StudioPathOverrides, type StudioPaths, resolveStudioPaths } from './services/env.js';
import { ProjectStore } from './services/projectStore.js';
import { HttpError } from './services/security.js';

export interface CreateAppOptions extends StudioPathOverrides {
  /** Whether to seed the 3 starter blueprints when dataDir has no projects (default: true). */
  seedStarters?: boolean;
  /** Optional injected codegen override (used in isolated tests). */
  codegen?: CodegenFn;
  /** Optional dotnet build timeout override in ms (default: 90_000). */
  buildTimeoutMs?: number;
  /** Optional dotnet executable override (default: 'dotnet'). */
  dotnetCommand?: string;
}

export interface CreatedApp {
  app: Express;
  paths: StudioPaths;
  store: ProjectStore;
}

function findBuiltClientDir(paths: StudioPaths): string | null {
  const candidates = [
    paths.clientDistDir,
    path.join(paths.appRoot, 'dist'),
  ];
  for (const dir of candidates) {
    if (fs.existsSync(path.join(dir, 'index.html'))) {
      return dir;
    }
  }
  return null;
}

export function createApp(options: CreateAppOptions = {}): Express {
  return createAppWithContext(options).app;
}

export function createAppWithContext(options: CreateAppOptions = {}): CreatedApp {
  const paths = resolveStudioPaths(options);
  const store = new ProjectStore(paths.dataDir, {
    seedStarters: options.seedStarters ?? true,
  });

  const serverPort = options.serverPort ?? DEFAULT_SERVER_PORT;
  const clientPort = options.clientPort ?? DEFAULT_CLIENT_PORT;

  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '10mb' }));

  app.use(
    '/api',
    createApiRouter({
      paths,
      store,
      serverPort,
      clientPort,
      codegen: options.codegen,
      buildTimeoutMs: options.buildTimeoutMs,
      dotnetCommand: options.dotnetCommand,
    }),
  );

  // Unknown API routes always return JSON 404
  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'API route not found.' });
  });

  // Production static frontend serving (`npm start` after `npm run build`)
  const staticDir = findBuiltClientDir(paths);
  if (staticDir) {
    const indexHtmlPath = path.join(staticDir, 'index.html');
    app.use(express.static(staticDir));
    app.get('*', (req, res, next) => {
      if (req.path.startsWith('/api')) {
        next();
        return;
      }
      res.sendFile(indexHtmlPath);
    });
  }

  // Centralized error handler (HttpError, ZodError, malformed JSON, fallback 500)
  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    if (err instanceof HttpError) {
      res.status(err.statusCode).json({
        error: err.message,
        ...(err.details !== undefined ? { details: err.details } : {}),
      });
      return;
    }

    if (err instanceof ZodError) {
      res.status(400).json({
        error: 'Validation failed.',
        details: err.flatten(),
      });
      return;
    }

    if (
      err &&
      typeof err === 'object' &&
      'type' in err &&
      (err as { type?: string }).type === 'entity.parse.failed'
    ) {
      res.status(400).json({ error: 'Malformed JSON request body.' });
      return;
    }

    const message = err instanceof Error ? err.message : 'Internal server error.';
    res.status(500).json({ error: message });
  });

  return { app, paths, store };
}
