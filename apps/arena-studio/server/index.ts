/**
 * Rain World Arena Studio — CLI Server Entrypoint.
 *
 * Strictly binds to `127.0.0.1` (default port `4174`).
 * Supports CLI flags:
 *   --port <n>
 *   --host 127.0.0.1
 *   --room <path>
 *   --project <path>
 *   --rendered <path>
 *   --workflow <path>
 *   [optional positional <room.txt | projectDir>]
 *
 * And environment variables (used by `rained-workbench` / `rained_workbench_start` auto-delegation):
 *   PORT / ARENA_STUDIO_PORT
 *   HOST / ARENA_STUDIO_HOST
 *   ARENA_STUDIO_ROOM
 *   ARENA_STUDIO_PROJECT
 *   ARENA_STUDIO_RENDERED
 *   ARENA_STUDIO_WORKFLOW
 */

import http from 'node:http';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { DEFAULT_SERVER_PORT } from '../shared/constants.js';
import { createArenaStudioApp } from './app.js';
import { assertLoopbackHost } from './security.js';

export interface ParsedCliArgs {
  port: number;
  host: '127.0.0.1';
  roomPath: string | null;
  projectDir: string | null;
  renderedDir: string | null;
  workflowDir: string | null;
}

export function parseCliArgs(
  argv: string[] = process.argv.slice(2),
  env: NodeJS.ProcessEnv = process.env
): ParsedCliArgs {
  let portRaw: string | undefined = env.ARENA_STUDIO_PORT ?? env.PORT;
  let hostRaw: string | undefined = env.ARENA_STUDIO_HOST ?? env.HOST ?? '127.0.0.1';
  let roomPath: string | null = env.ARENA_STUDIO_ROOM || null;
  let projectDir: string | null = env.ARENA_STUDIO_PROJECT || null;
  let renderedDir: string | null = env.ARENA_STUDIO_RENDERED || null;
  let workflowDir: string | null = env.ARENA_STUDIO_WORKFLOW || null;

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    const next = argv[i + 1];

    if (arg === '--port' || arg === '-p') {
      if (next !== undefined) {
        portRaw = next;
        i++;
      }
    } else if (arg.startsWith('--port=')) {
      portRaw = arg.slice('--port='.length);
    } else if (arg === '--host') {
      if (next !== undefined) {
        hostRaw = next;
        i++;
      }
    } else if (arg.startsWith('--host=')) {
      hostRaw = arg.slice('--host='.length);
    } else if (arg === '--room') {
      if (next !== undefined) {
        roomPath = next;
        i++;
      }
    } else if (arg.startsWith('--room=')) {
      roomPath = arg.slice('--room='.length);
    } else if (arg === '--project') {
      if (next !== undefined) {
        projectDir = next;
        i++;
      }
    } else if (arg.startsWith('--project=')) {
      projectDir = arg.slice('--project='.length);
    } else if (arg === '--rendered') {
      if (next !== undefined) {
        renderedDir = next;
        i++;
      }
    } else if (arg.startsWith('--rendered=')) {
      renderedDir = arg.slice('--rendered='.length);
    } else if (arg === '--workflow') {
      if (next !== undefined) {
        workflowDir = next;
        i++;
      }
    } else if (arg.startsWith('--workflow=')) {
      workflowDir = arg.slice('--workflow='.length);
    } else if (!arg.startsWith('-') && !roomPath) {
      roomPath = arg;
    }
  }

  const host = assertLoopbackHost(hostRaw);
  const parsedPort = portRaw !== undefined && portRaw !== '' ? Number(portRaw) : DEFAULT_SERVER_PORT;
  const port = Number.isFinite(parsedPort) && parsedPort >= 0 && parsedPort <= 65535
    ? Math.trunc(parsedPort)
    : DEFAULT_SERVER_PORT;

  return { port, host, roomPath, projectDir, renderedDir, workflowDir };
}

export async function startServer(args: ParsedCliArgs = parseCliArgs()) {
  const { app, ctx, setBoundPort } = createArenaStudioApp({
    roomPath: args.roomPath,
    projectDir: args.projectDir,
    renderedDir: args.renderedDir,
    workflowDir: args.workflowDir,
    port: args.port,
  });

  const server = http.createServer(app);

  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(args.port, args.host, () => {
      server.removeListener('error', reject);
      const addr = server.address();
      if (addr && typeof addr === 'object') {
        setBoundPort(addr.port);
      }
      resolve();
    });
  });

  const boundPort = ctx.port ?? args.port;
  const url = `http://${args.host}:${boundPort}`;

  const shutdown = (signal: string) => {
    server.close(() => {
      process.exit(0);
    });
    // Force exit if keep-alive connections linger beyond 1.5s
    setTimeout(() => {
      process.exit(0);
    }, 1500).unref();
    if (signal === 'SIGINT') {
      // eslint-disable-next-line no-console
      console.error(`[arena-studio] Shutting down on ${signal}...`);
    }
  };

  process.once('SIGTERM', () => shutdown('SIGTERM'));
  process.once('SIGINT', () => shutdown('SIGINT'));

  // eslint-disable-next-line no-console
  console.log(
    `[arena-studio] Listening on ${url}` +
      (ctx.roomPath ? ` | room: ${ctx.roomPath}` : ` | projectDir: ${ctx.projectDir}`)
  );

  return { server, url, port: boundPort, ctx };
}

// Run when executed directly as CLI entrypoint
function isDirectExecution(): boolean {
  if (!process.argv[1]) return false;
  try {
    const argvUrl = pathToFileURL(path.resolve(process.argv[1])).href;
    return process.platform === 'win32'
      ? import.meta.url.toLowerCase() === argvUrl.toLowerCase()
      : import.meta.url === argvUrl;
  } catch {
    return false;
  }
}

if (isDirectExecution() || process.env.ARENA_STUDIO_FORCE_START === '1') {
  startServer().catch((err) => {
    // eslint-disable-next-line no-console
    console.error(`[arena-studio] Fatal startup error: ${(err as Error).message}`);
    process.exit(1);
  });
}
