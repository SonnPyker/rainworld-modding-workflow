#!/usr/bin/env node
/**
 * Executable launcher for `arena-studio-cli`.
 * Runs the compiled `dist/server/cli.js` when available (instant startup, zero tsx overhead),
 * or falls back cleanly to `tsx server/cli.ts` when unbuilt.
 */
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const appRoot = path.resolve(__dirname, '..');
const builtCli = path.join(appRoot, 'dist', 'server', 'cli.js');

if (fs.existsSync(builtCli)) {
  const mod = await import(pathToFileURL(builtCli).href);
  const compact = process.argv.includes('--compact');
  try {
    const result = await mod.runCli(process.argv.slice(2));
    if (result !== null && result !== undefined) {
      console.log(compact ? JSON.stringify(result) : JSON.stringify(result, null, 2));
    }
  } catch (err) {
    console.error(
      JSON.stringify(
        {
          ok: false,
          error: err instanceof Error ? err.message : String(err),
          ...(err && typeof err === 'object' && 'status' in err ? { status: err.status } : {}),
          ...(err && typeof err === 'object' && 'details' in err ? { details: err.details } : {}),
        },
        null,
        2
      )
    );
    process.exitCode = 1;
  }
} else {
  const tsxBin = path.join(
    appRoot,
    'node_modules',
    '.bin',
    process.platform === 'win32' ? 'tsx.cmd' : 'tsx'
  );
  const res = spawnSync(
    tsxBin,
    [path.join(appRoot, 'server', 'cli.ts'), ...process.argv.slice(2)],
    { stdio: 'inherit', shell: process.platform === 'win32' }
  );
  process.exitCode = res.status ?? 1;
}
