#!/usr/bin/env node
/**
 * CLI entry point for Rained Arena Workbench Launcher.
 *
 * Automatically delegates to the standalone Photoshop-grade **Rain World Arena Studio**
 * (`apps/arena-studio/`) when built, and gracefully falls back to the lightweight built-in
 * zero-dependency Arena Workbench (`rained-mcp/src/workbench/`).
 *
 * Usage:
 *   rained-workbench <roomOrProjectPath> [--rendered <dir>] [--workflow <dir>] [--port <n>] [--engine <auto|arena-studio|fallback>] [--fallback] [--open] [--json]
 */
import { spawn } from 'node:child_process';
import { startWorkbench, stopWorkbench } from '../src/workbench/server.js';

const BOOLEAN_FLAGS = new Set(['open', 'json', 'help', 'fallback']);

function parseArgs(argv) {
  const positionals = [];
  const flags = {};
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--') {
      positionals.push(...argv.slice(i + 1));
      break;
    }
    if (arg.startsWith('--')) {
      const eq = arg.indexOf('=');
      if (eq !== -1) {
        flags[arg.slice(2, eq)] = arg.slice(eq + 1);
      } else {
        const key = arg.slice(2);
        if (BOOLEAN_FLAGS.has(key)) {
          flags[key] = true;
        } else {
          const next = argv[i + 1];
          if (next === undefined || (next.startsWith('--') && next.length > 2)) {
            flags[key] = true;
          } else {
            flags[key] = next;
            i++;
          }
        }
      }
    } else if (arg === '-h') {
      flags.help = true;
    } else {
      positionals.push(arg);
    }
  }
  return { positionals, flags };
}

function printHelp() {
  console.log(`Rained Arena Workbench — Local Interactive Rain World Arena Studio Launcher

Automatically launches standalone Rain World Arena Studio (apps/arena-studio/)
when built, or falls back to the lightweight built-in Arena Workbench.
(For Region world_XX.txt authoring, use rained-cli region / rained_region_* tools.)

Usage:
  node bin/rained-workbench.js <roomOrProjectPath> [options]

Options:
  --rendered <dir>         Directory containing Drizzle-rendered *_1.png screens
  --workflow <dir>         Override .workflow/ directory for pins, UAT & snapshots
  --port <n>               Preferred localhost port (default: 4174 for Arena Studio, 4173 fallback, 0 = ephemeral)
  --engine <mode>          Engine selection: auto (default) | arena-studio | fallback
  --fallback               Shorthand for --engine fallback (use built-in zero-dep workbench)
  --studio-dir <dir>       Override path to standalone apps/arena-studio directory
  --open                   Open workbench URL in default browser
  --json                   Output startup payload as a single JSON line
  -h, --help               Show this help message
`);
}

function openBrowser(url) {
  if (!/^http:\/\/127\.0\.0\.1:\d+$/.test(url)) return;
  try {
    if (process.platform === 'win32') {
      const child = spawn('cmd', ['/c', 'start', '', url], { detached: true, stdio: 'ignore', windowsHide: true });
      child.unref();
    } else if (process.platform === 'darwin') {
      const child = spawn('open', [url], { detached: true, stdio: 'ignore' });
      child.unref();
    } else {
      const child = spawn('xdg-open', [url], { detached: true, stdio: 'ignore' });
      child.unref();
    }
  } catch {
    // non-fatal if browser launch fails
  }
}

async function main() {
  const { positionals, flags } = parseArgs(process.argv.slice(2));
  if (flags.help) {
    printHelp();
    process.exit(0);
  }

  const target = positionals[0] || flags.room || flags.project || null;
  if (flags.world) {
    console.error('Note: Region Graph tooling has been decoupled from Arena Workbench. Use rained-cli region / rained_room_mockup --world instead.');
  }
  if (!target) {
    printHelp();
    console.error('Error: Provide an Arena <roomOrProjectPath>.');
    process.exit(1);
  }

  const engine = flags.fallback ? 'fallback' : (flags.engine || 'auto');
  const port = flags.port !== undefined ? Number(flags.port) : undefined;
  if (port !== undefined && (!Number.isFinite(port) || port < 0 || port > 65535)) {
    console.error(`Error: Invalid --port '${flags.port}'`);
    process.exit(1);
  }

  const info = await startWorkbench({
    targetPath: target,
    renderedDir: flags.rendered || undefined,
    workflowDir: flags.workflow || undefined,
    arenaStudioDir: flags['studio-dir'] || undefined,
    engine,
    port,
  });

  if (flags.json) {
    console.log(JSON.stringify({
      ok: true,
      engine: info.engine,
      url: info.url,
      host: info.host,
      port: info.port,
      pid: info.pid,
      roomPath: info.roomPath,
      projectDir: info.projectDir,
      renderedDir: info.renderedDir,
      workflowDir: info.workflowDir,
      ...(info.studioDir ? { studioDir: info.studioDir } : {}),
      ...(info.arenaStudio ? { arenaStudio: info.arenaStudio } : {}),
    }));
  } else {
    const label = info.engine === 'arena-studio'
      ? 'Rain World Arena Studio (standalone)'
      : 'Rained Arena Workbench (built-in fallback)';
    console.log(`${label} running at ${info.url}`);
    if (info.roomPath) console.log(`  Room:     ${info.roomPath}`);
    console.log(`  Project:  ${info.projectDir}`);
    console.log(`  Rendered: ${info.renderedDir}`);
    console.log(`  Workflow: ${info.workflowDir}`);
    if (info.arenaStudio?.fallbackReason) {
      console.log(`  Note:     Fallback active (${info.arenaStudio.fallbackReason})`);
    }
    console.log('Press Ctrl+C to stop.');
  }

  if (flags.open) {
    openBrowser(info.url);
  }

  let shuttingDown = false;
  const shutdown = async (signal) => {
    if (shuttingDown) return;
    shuttingDown = true;
    if (!flags.json) {
      console.log(`\nStopping Rained Workbench (${signal})...`);
    }
    try {
      await stopWorkbench();
    } catch {
      // ignore
    }
    process.exit(0);
  };

  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
}

main().catch((err) => {
  console.error(`Error: ${err.message || err}`);
  process.exit(1);
});
