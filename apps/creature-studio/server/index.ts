/**
 * Rain World Creature Studio — Express Server Entrypoint.
 *
 * Strictly binds to loopback `127.0.0.1` (default port `4176`, overridable via `PORT`).
 * Also exports `createApp` cleanly for Supertest integration testing.
 */

import http from 'node:http';
import { pathToFileURL } from 'node:url';
import { DEFAULT_SERVER_PORT, STUDIO_HOST } from '../shared/constants.js';
import { type CreateAppOptions, createApp, createAppWithContext } from './app.js';
import { assertLoopbackHost } from './services/security.js';

export { createApp, createAppWithContext };
export type { CreateAppOptions };

export interface ServerConfig {
  host: '127.0.0.1';
  port: number;
}

export function resolveServerConfig(env: NodeJS.ProcessEnv = process.env): ServerConfig {
  const host = assertLoopbackHost(env.HOST ?? STUDIO_HOST);
  const rawPort = env.CREATURE_STUDIO_PORT ?? env.PORT;
  const parsedPort =
    rawPort !== undefined && rawPort.trim() !== '' ? Number(rawPort) : DEFAULT_SERVER_PORT;
  const port =
    Number.isFinite(parsedPort) && parsedPort >= 0 && parsedPort <= 65535
      ? Math.trunc(parsedPort)
      : DEFAULT_SERVER_PORT;
  return { host, port };
}

export async function startServer(options: CreateAppOptions = {}) {
  const cfg = resolveServerConfig();
  const port = options.serverPort ?? cfg.port;
  const { app, paths } = createAppWithContext({ ...options, serverPort: port });
  const server = http.createServer(app);

  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, cfg.host, () => {
      server.off('error', reject);
      resolve();
    });
  });

  const addr = server.address();
  const actualPort = typeof addr === 'object' && addr ? addr.port : port;
  console.log(
    `[Creature Studio] Server listening on http://${cfg.host}:${actualPort} (data: ${paths.dataDir})`,
  );

  return { server, app, host: cfg.host, port: actualPort, paths };
}

const isDirectEntry =
  typeof process.argv[1] === 'string' &&
  pathToFileURL(process.argv[1]).href === import.meta.url;

if (isDirectEntry) {
  startServer().catch((err) => {
    console.error('[Creature Studio] Failed to start server:', err);
    process.exit(1);
  });
}
