#!/usr/bin/env node
/**
 * Rain World Arena Studio CLI (`arena-studio-cli`).
 *
 * Dual-mode CLI for AI agents and power users:
 *   1. Live Mode (default): Auto-detects a running Arena Studio server on
 *      `http://127.0.0.1:4174` (or `--url <url>`) and operates directly against
 *      the user's active session (shared snapshots, pins, settings, render queue).
 *   2. Headless Offline Mode (`--room <path>` or `--offline` or when no server
 *      is running): Spins up an ephemeral in-process `createArenaStudioApp` on
 *      `127.0.0.1:0`, executes the command with identical validation & workspace
 *      confinement, and exits cleanly.
 */

import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import type { AddressInfo } from 'node:net';
import { fileURLToPath } from 'node:url';

import {
  DEFAULT_SERVER_PORT,
  STUDIO_HOST,
  tileToRainWorldPx,
  type LightSourceColorType,
} from '../shared/constants.js';
import type {
  ArenaAmbientSound,
  ArenaPatchOp,
  ArenaPlacedObject,
  ArenaSettingsPayload,
  ArenaStampId,
  BufferTiles,
  CardinalDirection,
  LayerIndex,
} from '../shared/types.js';
import { createArenaStudioApp } from './app.js';

const DEFAULT_BASE_URL = `http://${STUDIO_HOST}:${DEFAULT_SERVER_PORT}`;

interface ParsedArgs {
  positionals: string[];
  flags: Record<string, string | boolean>;
}

function parseArgv(argv: string[]): ParsedArgs {
  const positionals: string[] = [];
  const flags: Record<string, string | boolean> = {};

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
        const next = argv[i + 1];
        if (next !== undefined && !next.startsWith('--')) {
          flags[key] = next;
          i++;
        } else {
          flags[key] = true;
        }
      }
    } else {
      positionals.push(arg);
    }
  }
  return { positionals, flags };
}

function getStringFlag(flags: Record<string, string | boolean>, key: string): string | undefined {
  const v = flags[key];
  return typeof v === 'string' ? v : undefined;
}

function getNumberFlag(flags: Record<string, string | boolean>, key: string): number | undefined {
  const v = getStringFlag(flags, key);
  if (v === undefined) return undefined;
  const n = Number(v);
  if (!Number.isFinite(n)) throw new Error(`Flag --${key} must be a finite number (got "${v}")`);
  return n;
}

function getBoolFlag(flags: Record<string, string | boolean>, key: string): boolean {
  const v = flags[key];
  if (v === true) return true;
  if (typeof v === 'string') return v !== 'false' && v !== '0';
  return false;
}

interface CliTransport {
  mode: 'live' | 'headless';
  baseUrl: string;
  close: () => Promise<void>;
}

async function probeHealth(baseUrl: string): Promise<boolean> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 900);
  try {
    const res = await fetch(`${baseUrl.replace(/\/$/, '')}/api/health`, { signal: ctrl.signal });
    return res.ok;
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}

async function connectTransport(flags: Record<string, string | boolean>): Promise<CliTransport> {
  const explicitUrl = getStringFlag(flags, 'url') ?? process.env.ARENA_STUDIO_URL;
  const offline = getBoolFlag(flags, 'offline');
  const roomFlag = getStringFlag(flags, 'room');
  const projectFlag = getStringFlag(flags, 'project');

  if (!offline) {
    if (explicitUrl) {
      const cleanUrl = explicitUrl.replace(/\/$/, '');
      const ok = await probeHealth(cleanUrl);
      if (!ok) {
        throw new Error(`Arena Studio server at ${cleanUrl} is unreachable (/api/health failed).`);
      }
      return { mode: 'live', baseUrl: cleanUrl, close: async () => {} };
    }

    if (!roomFlag && !projectFlag) {
      const liveOk = await probeHealth(DEFAULT_BASE_URL);
      if (liveOk) {
        return { mode: 'live', baseUrl: DEFAULT_BASE_URL, close: async () => {} };
      }
    }
  }

  // Ephemeral in-process headless Arena Studio server (same Express + Zod + Security engine)
  const resolvedRoom = roomFlag ? path.resolve(roomFlag) : null;
  const resolvedProject = projectFlag ? path.resolve(projectFlag) : null;
  const extraAllowedRoots: string[] = [];
  if (resolvedRoom) {
    const roomDir = path.dirname(resolvedRoom);
    extraAllowedRoots.push(roomDir);
    if (path.basename(roomDir).toLowerCase() === 'work') {
      extraAllowedRoots.push(path.dirname(roomDir));
    }
  }
  if (resolvedProject) extraAllowedRoots.push(resolvedProject);

  const { app } = createArenaStudioApp({
    roomPath: resolvedRoom,
    projectDir: resolvedProject,
    extraAllowedRoots: extraAllowedRoots.length > 0 ? extraAllowedRoots : undefined,
    autoOpenFirst: !resolvedRoom && !resolvedProject,
  });

  const server = http.createServer(app);
  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, STUDIO_HOST, () => resolve());
  });
  const addr = server.address() as AddressInfo;
  const baseUrl = `http://${STUDIO_HOST}:${addr.port}`;

  return {
    mode: 'headless',
    baseUrl,
    close: async () => {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    },
  };
}

async function apiJson<T = unknown>(
  baseUrl: string,
  method: string,
  endpoint: string,
  body?: unknown
): Promise<T> {
  const init: RequestInit = {
    method,
    headers: { 'Content-Type': 'application/json' },
  };
  if (body !== undefined) {
    init.body = JSON.stringify(body);
  }
  const res = await fetch(`${baseUrl}${endpoint}`, init);
  const text = await res.text();
  let parsed: unknown;
  try {
    parsed = text ? JSON.parse(text) : {};
  } catch {
    parsed = { raw: text };
  }
  if (!res.ok) {
    const errObj = parsed as { error?: string; message?: string; details?: unknown };
    const msg = errObj?.error || errObj?.message || `HTTP ${res.status} on ${method} ${endpoint}`;
    const err = new Error(msg) as Error & { status?: number; details?: unknown };
    err.status = res.status;
    err.details = errObj?.details;
    throw err;
  }
  return parsed as T;
}

function printHelp(): void {
  const help = `
Rain World Arena Studio CLI (arena-studio-cli)

Usage:
  node apps/arena-studio/bin/arena-studio-cli.js <command> [args] [options]

Global Options:
  --url <url>        Target running Arena Studio URL (default: auto-detect http://127.0.0.1:4174)
  --room <path>      Run headless against a specific room .txt file
  --project <dir>    Run headless against a specific Arena project directory
  --offline          Force headless in-process mode even if live server is running
  --compact          Emit compact single-line JSON (ideal for AI token efficiency)

Session & Project Commands:
  status                                    Live/headless status, active room, nodes, pins, playtest & palette
  projects                                  List Arena projects in my-mods/
  open <roomPath>                           Switch active room on the live server
  create <name> [--preset 1x1|2x1|1x2|2x2] [--material Concrete] [--palette 0] [--water <lvl>] [--organic]
  save                                      Save active room to disk

Room, Geometry, Stamps & Shortcuts:
  room [--full]                             Compact room summary (or full payload with --full)
  nodes                                     List exits, creature dens, scavenger holes & shortcut traces
  patch --json '<ops>' | --file <path> [--label "..."]   Apply atomic ArenaPatchOp[]
  stamp <stampId> <x> <y> [--facing right|left|up|down] [--layer 1|2|3] [--material <name>] [--flip-x] [--flip-y] [--pipe-length <n>]
  route-shortcut <x1> <y1> <x2> <y2> [--type shortcut_entrance|entrance|creature_den|whack_a_mole_hole|scavenger_hole] [--open-start right] [--open-end left] [--no-collars]
  water [--enable|--disable] [--level <n>] [--in-front|--behind]
  cameras [auto-tile | add <x> <y> | remove <index>]
  catalog <summary|materials|tiles|props|effects|search> [--q <query>] [--category <cat>] [--limit 30]

Arena Gameplay Settings (*_settings.txt & *_arena.txt):
  settings get                              Read parsed _settings.txt and _arena.txt
  settings palette <id> [--fade <id>] [--fade-strength <0..1>] [--ec-a <0..19>] [--ec-b <0..19>]
  settings add-item <itemType> <tileX> <tileY> [--chance 1]
  settings add-food <foodType> <tileX> <tileY> [--min 2] [--max 3]
  settings add-light <tileX> <tileY> [--radius 220] [--alpha 0.85] [--color White|Environment|EffectColor1|EffectColor2]
  settings add-lightbeam <tileX> <tileY> [--width 120] [--length 600] [--angle 68] [--alpha 0.25] [--color 0|1|2]
  settings add-sound <OMNI|SPOT> <sample> [--volume 0.5] [--pitch 1] [--x <tileX>] [--y <tileY>] [--radius 400]
  settings add-wave <creature> <denGroup> [--min 1] [--max 1] [--chance 1] [--rare]
  settings set --json '<partial>'           Apply structured PUT /api/settings update

QA, Preview, Co-Edit & Safe Deploy:
  lint                                      Run Rain World Arena linter
  playtest                                  Run Slugcat traversal BFS playtester
  render                                    Trigger official Drizzle render
  panorama [--palette <id>] [--fade <id>] [--fade-strength <0..1>] [--ec-a <n>] [--ec-b <n>]
  snapshot [list | create --label <lbl> | diff [--id <snapId>] | restore <snapId>]
  pins [list [--open] | add <x> <y> <note> [--author ai|user] | resolve <id> | reopen <id> | delete <id>]
  deploy --mod-id <id> --mod-name <name> [--author <name>] [--arena-name <name>] [--no-deploy]
  logs [--max 60]                           Inspect Rain World BepInEx & exception logs
  bridge [status | launch | sync]           Inspect or trigger Live Rained GUI Bridge
`.trim();
  console.log(help);
}

function readJsonArg(flags: Record<string, string | boolean>): unknown {
  const inline = getStringFlag(flags, 'json');
  const filePath = getStringFlag(flags, 'file');
  if (inline) return JSON.parse(inline);
  if (filePath) return JSON.parse(fs.readFileSync(path.resolve(filePath), 'utf8'));
  throw new Error('Provide either --json "<json>" or --file <path.json>.');
}

function makeObjectId(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

async function loadRoomAndSettings(baseUrl: string): Promise<{
  roomHeight: number;
  bufferTiles: BufferTiles;
  settings: ArenaSettingsPayload;
}> {
  const [roomRes, settingsRes] = await Promise.all([
    apiJson<{ room: { height: number; bufferTiles: BufferTiles } }>(baseUrl, 'GET', '/api/room'),
    apiJson<{ data: ArenaSettingsPayload }>(baseUrl, 'GET', '/api/settings'),
  ]);
  return {
    roomHeight: roomRes.room.height,
    bufferTiles: roomRes.room.bufferTiles,
    settings: settingsRes.data,
  };
}

export async function runCli(argv: string[]): Promise<unknown> {
  const { positionals, flags } = parseArgv(argv);
  const cmd = positionals[0];

  if (!cmd || cmd === 'help' || cmd === '--help' || cmd === '-h' || getBoolFlag(flags, 'help')) {
    printHelp();
    return null;
  }

  const transport = await connectTransport(flags);
  const { baseUrl, mode } = transport;

  try {
    switch (cmd) {
      case 'health': {
        const res = await apiJson<Record<string, unknown>>(baseUrl, 'GET', '/api/health');
        return { mode, baseUrl, ...res };
      }

      case 'status': {
        const state = await apiJson<Record<string, unknown>>(baseUrl, 'GET', '/api/state');
        const room = state.room as Record<string, unknown> | null;
        const lint = state.lint as { errors?: unknown[]; warnings?: unknown[] } | null;
        const playtest = state.playtest as { score?: number; grade?: string; reachablePercent?: number } | null;
        const pins = Array.isArray(state.pins) ? (state.pins as Array<{ status?: string }>) : [];
        const settings = state.settings as ArenaSettingsPayload | null;
        const nodes = room?.nodes as { exits?: unknown[]; dens?: unknown[]; traces?: Array<{ valid?: boolean }> } | undefined;
        return {
          mode,
          baseUrl,
          server: state.server,
          room: room
            ? {
                name: room.name,
                filePath: room.filePath,
                width: room.width,
                height: room.height,
                defaultMaterial: room.defaultMaterial,
                water: room.water,
                cameras: Array.isArray(room.cameras) ? room.cameras.length : 0,
                props: Array.isArray(room.props) ? room.props.length : 0,
                effects: Array.isArray(room.effects) ? room.effects.length : 0,
                exits: nodes?.exits?.length ?? 0,
                dens: nodes?.dens?.length ?? 0,
                validTraces: nodes?.traces?.filter((t) => t.valid).length ?? 0,
                totalTraces: nodes?.traces?.length ?? 0,
              }
            : null,
          palette: settings?.settings.palette ?? null,
          effectColorA: settings?.settings.effectColorA ?? null,
          effectColorB: settings?.settings.effectColorB ?? null,
          placedObjectsCount: settings?.settings.placedObjects?.length ?? 0,
          arenaWavesCount: settings?.arena.creatures?.length ?? 0,
          lint: lint
            ? { errors: lint.errors?.length ?? 0, warnings: lint.warnings?.length ?? 0 }
            : null,
          playtest: playtest
            ? { score: playtest.score, grade: playtest.grade, reachablePercent: playtest.reachablePercent }
            : null,
          openPins: pins.filter((p) => p.status !== 'resolved').length,
          totalPins: pins.length,
          screens: Array.isArray(state.screens) ? state.screens.length : 0,
        };
      }

      case 'projects': {
        const res = await apiJson<Record<string, unknown>>(baseUrl, 'GET', '/api/projects');
        return { mode, ...res };
      }

      case 'open': {
        const target = positionals[1];
        if (!target) throw new Error('Usage: open <roomPath>');
        const res = await apiJson<Record<string, unknown>>(baseUrl, 'POST', '/api/project/open', {
          roomPath: path.resolve(target),
        });
        return { mode, ok: true, server: res.server, room: (res.room as { name?: string })?.name };
      }

      case 'create': {
        const name = positionals[1];
        if (!name) throw new Error('Usage: create <name> [--preset 1x1|2x1|1x2|2x2] [--material Concrete] [--palette 0] [--water <lvl>] [--organic]');
        const waterLevel = getNumberFlag(flags, 'water');
        const body = {
          name,
          presetId: getStringFlag(flags, 'preset') ?? '1x1',
          defaultMaterial: getStringFlag(flags, 'material') ?? 'Concrete',
          palette: getNumberFlag(flags, 'palette') ?? 0,
          hasWater: waterLevel !== undefined,
          waterLevel: waterLevel ?? 0,
          organicStarter: getBoolFlag(flags, 'organic'),
        };
        const res = await apiJson<Record<string, unknown>>(baseUrl, 'POST', '/api/project/create', body);
        return { mode, ok: true, server: res.server, room: (res.room as { name?: string; filePath?: string }) };
      }

      case 'save': {
        const res = await apiJson<Record<string, unknown>>(baseUrl, 'POST', '/api/room/save', {});
        return { mode, ...res };
      }

      case 'room': {
        const res = await apiJson<{ room: Record<string, unknown> }>(baseUrl, 'GET', '/api/room');
        if (getBoolFlag(flags, 'full')) return { mode, room: res.room };
        const r = res.room;
        const nodes = r.nodes as { exits?: unknown[]; dens?: unknown[]; traces?: unknown[] };
        return {
          mode,
          name: r.name,
          filePath: r.filePath,
          width: r.width,
          height: r.height,
          bufferTiles: r.bufferTiles,
          defaultMaterial: r.defaultMaterial,
          tileSeed: r.tileSeed,
          borderType: r.borderType,
          water: r.water,
          light: r.light,
          cameras: r.cameras,
          nodesSummary: {
            exits: nodes?.exits?.length ?? 0,
            dens: nodes?.dens?.length ?? 0,
            traces: nodes?.traces?.length ?? 0,
          },
          tilesSummary: r.tilesSummary,
          propsCount: Array.isArray(r.props) ? r.props.length : 0,
          effects: Array.isArray(r.effects)
            ? (r.effects as Array<{ index: number; name: string; paintedCells: number; maxVal: number; layer: string }>).map(
                (e) => ({ index: e.index, name: e.name, layer: e.layer, paintedCells: e.paintedCells, maxVal: e.maxVal })
              )
            : [],
        };
      }

      case 'nodes': {
        const res = await apiJson<{ room: { name: string; nodes: unknown } }>(baseUrl, 'GET', '/api/room');
        return { mode, room: res.room.name, nodes: res.room.nodes };
      }

      case 'patch': {
        const raw = readJsonArg(flags);
        const ops = Array.isArray(raw) ? (raw as ArenaPatchOp[]) : (raw as { ops: ArenaPatchOp[] }).ops;
        if (!Array.isArray(ops) || ops.length === 0) {
          throw new Error('patch requires a non-empty ArenaPatchOp[] array (or { ops: [...] }).');
        }
        const label = getStringFlag(flags, 'label') ?? `CLI patch (${ops.length} ops)`;
        const res = await apiJson<Record<string, unknown>>(baseUrl, 'POST', '/api/room/patch', {
          ops,
          label,
          save: !getBoolFlag(flags, 'no-save'),
        });
        return {
          mode,
          ok: res.ok,
          applied: res.applied,
          warnings: res.warnings,
          saved: res.saved,
          lint: res.lint,
        };
      }

      case 'stamp': {
        const stampId = positionals[1] as ArenaStampId | undefined;
        const x = Number(positionals[2]);
        const y = Number(positionals[3]);
        if (!stampId || !Number.isFinite(x) || !Number.isFinite(y)) {
          throw new Error(
            'Usage: stamp <framed_room_entrance|creature_den_pipe|shortcut_entrance_collar|blast_door_gate_arch|organic_rock_pillar|ruined_girder_bridge> <x> <y> [--facing right|left|up|down]'
          );
        }
        const facing = (getStringFlag(flags, 'facing') ?? 'right') as CardinalDirection;
        const layer = (getNumberFlag(flags, 'layer') ?? 1) as LayerIndex;
        const op: ArenaPatchOp = {
          op: 'apply_stamp',
          stampId,
          x: Math.trunc(x),
          y: Math.trunc(y),
          facing,
          layer,
          flipX: getBoolFlag(flags, 'flip-x'),
          flipY: getBoolFlag(flags, 'flip-y'),
          ...(getStringFlag(flags, 'material') ? { material: getStringFlag(flags, 'material') } : {}),
          ...(getNumberFlag(flags, 'pipe-length') !== undefined
            ? { pipeLength: Math.trunc(getNumberFlag(flags, 'pipe-length')!) }
            : {}),
        };
        const res = await apiJson<Record<string, unknown>>(baseUrl, 'POST', '/api/room/patch', {
          ops: [op],
          label: `Stamp ${stampId} at (${x},${y})`,
          save: true,
        });
        return { mode, ok: res.ok, applied: res.applied, nodes: (res.room as { nodes?: unknown })?.nodes };
      }

      case 'route-shortcut': {
        const [x1, y1, x2, y2] = positionals.slice(1, 5).map(Number);
        if (![x1, y1, x2, y2].every(Number.isFinite)) {
          throw new Error('Usage: route-shortcut <x1> <y1> <x2> <y2> [--type shortcut_entrance|entrance|creature_den|whack_a_mole_hole|scavenger_hole]');
        }
        const op: ArenaPatchOp = {
          op: 'auto_route_shortcut',
          startX: Math.trunc(x1),
          startY: Math.trunc(y1),
          endX: Math.trunc(x2),
          endY: Math.trunc(y2),
          endpointType: (getStringFlag(flags, 'type') ?? 'shortcut_entrance') as
            | 'entrance'
            | 'creature_den'
            | 'scavenger_hole'
            | 'whack_a_mole_hole'
            | 'shortcut_entrance',
          ...(getStringFlag(flags, 'open-start')
            ? { openSideStart: getStringFlag(flags, 'open-start') as CardinalDirection }
            : {}),
          ...(getStringFlag(flags, 'open-end')
            ? { openSideEnd: getStringFlag(flags, 'open-end') as CardinalDirection }
            : {}),
          ensureCollars: !getBoolFlag(flags, 'no-collars'),
        };
        const res = await apiJson<Record<string, unknown>>(baseUrl, 'POST', '/api/room/patch', {
          ops: [op],
          label: `Auto-route shortcut (${x1},${y1})->(${x2},${y2})`,
          save: true,
        });
        return { mode, ok: res.ok, applied: res.applied, nodes: (res.room as { nodes?: unknown })?.nodes };
      }

      case 'water': {
        const level = getNumberFlag(flags, 'level');
        const op: ArenaPatchOp = {
          op: 'set_water',
          ...(getBoolFlag(flags, 'disable')
            ? { hasWater: false }
            : getBoolFlag(flags, 'enable') || level !== undefined
              ? { hasWater: true }
              : {}),
          ...(level !== undefined ? { waterLevel: Math.trunc(level) } : {}),
          ...(getBoolFlag(flags, 'in-front')
            ? { isWaterInFront: true }
            : getBoolFlag(flags, 'behind')
              ? { isWaterInFront: false }
              : {}),
        };
        const res = await apiJson<Record<string, unknown>>(baseUrl, 'POST', '/api/room/patch', {
          ops: [op],
          label: 'Update water',
          save: true,
        });
        return { mode, ok: res.ok, water: (res.room as { water?: unknown })?.water };
      }

      case 'cameras': {
        const sub = positionals[1] ?? 'list';
        if (sub === 'list') {
          const res = await apiJson<{ room: { cameras: unknown } }>(baseUrl, 'GET', '/api/room');
          return { mode, cameras: res.room.cameras };
        }
        let op: ArenaPatchOp;
        if (sub === 'auto-tile') {
          op = {
            op: 'auto_tile_cameras',
            ...(getNumberFlag(flags, 'overlap-x') !== undefined ? { overlapX: getNumberFlag(flags, 'overlap-x') } : {}),
            ...(getNumberFlag(flags, 'overlap-y') !== undefined ? { overlapY: getNumberFlag(flags, 'overlap-y') } : {}),
          };
        } else if (sub === 'add') {
          const x = Number(positionals[2]);
          const y = Number(positionals[3]);
          if (!Number.isFinite(x) || !Number.isFinite(y)) throw new Error('Usage: cameras add <x> <y>');
          op = { op: 'add_camera', x, y };
        } else if (sub === 'remove') {
          const index = Number(positionals[2]);
          if (!Number.isFinite(index)) throw new Error('Usage: cameras remove <index>');
          op = { op: 'remove_camera', index: Math.trunc(index) };
        } else {
          throw new Error(`Unknown cameras subcommand: ${sub}`);
        }
        const res = await apiJson<Record<string, unknown>>(baseUrl, 'POST', '/api/room/patch', {
          ops: [op],
          label: `Cameras ${sub}`,
          save: true,
        });
        return { mode, ok: res.ok, cameras: (res.room as { cameras?: unknown })?.cameras };
      }

      case 'catalog': {
        const sub = positionals[1] ?? 'summary';
        const q = getStringFlag(flags, 'q') ?? '';
        const cat = getStringFlag(flags, 'category') ?? '';
        const limit = getNumberFlag(flags, 'limit') ?? 30;
        if (sub === 'summary') {
          return await apiJson(baseUrl, 'GET', '/api/catalog');
        }
        if (sub === 'search' || sub === 'tiles' || sub === 'props') {
          const kind = sub === 'search' ? (getStringFlag(flags, 'kind') ?? 'all') : sub;
          const qs = new URLSearchParams({
            kind,
            ...(q ? { q } : {}),
            ...(cat ? { category: cat } : {}),
            limit: String(limit),
          });
          return await apiJson(baseUrl, 'GET', `/api/catalog/search?${qs.toString()}`);
        }
        if (sub === 'materials') {
          const res = await apiJson<{ materials: Array<{ name: string; category: string }> }>(
            baseUrl,
            'GET',
            '/api/catalog/materials'
          );
          const filtered = res.materials.filter(
            (m) =>
              (!q || m.name.toLowerCase().includes(q.toLowerCase())) &&
              (!cat || m.category.toLowerCase().includes(cat.toLowerCase()))
          );
          return { total: filtered.length, materials: filtered.slice(0, limit) };
        }
        if (sub === 'effects') {
          const res = await apiJson<{ effects: Array<{ name: string; category: string }> }>(
            baseUrl,
            'GET',
            '/api/catalog/effects'
          );
          const filtered = res.effects.filter(
            (e) =>
              (!q || e.name.toLowerCase().includes(q.toLowerCase())) &&
              (!cat || e.category.toLowerCase().includes(cat.toLowerCase()))
          );
          return { total: filtered.length, effects: filtered.slice(0, limit) };
        }
        throw new Error(`Unknown catalog subcommand: ${sub}`);
      }

      case 'settings': {
        const sub = positionals[1] ?? 'get';
        if (sub === 'get') {
          return await apiJson(baseUrl, 'GET', '/api/settings');
        }
        if (sub === 'palette') {
          const pal = Number(positionals[2]);
          if (!Number.isFinite(pal)) throw new Error('Usage: settings palette <paletteId> [--fade <id>] [--fade-strength <0..1>] [--ec-a <0..19>] [--ec-b <0..19>]');
          const body = {
            palette: Math.trunc(pal),
            ...(getNumberFlag(flags, 'fade') !== undefined ? { fadePalette: Math.trunc(getNumberFlag(flags, 'fade')!) } : {}),
            ...(getNumberFlag(flags, 'fade-strength') !== undefined ? { fadeStrength: getNumberFlag(flags, 'fade-strength') } : {}),
            ...(getNumberFlag(flags, 'ec-a') !== undefined ? { effectColorA: Math.trunc(getNumberFlag(flags, 'ec-a')!) } : {}),
            ...(getNumberFlag(flags, 'ec-b') !== undefined ? { effectColorB: Math.trunc(getNumberFlag(flags, 'ec-b')!) } : {}),
          };
          return await apiJson(baseUrl, 'POST', '/api/settings/palette', body);
        }
        if (sub === 'set') {
          const body = readJsonArg(flags);
          return await apiJson(baseUrl, 'PUT', '/api/settings', body);
        }
        if (sub === 'add-item') {
          const itemType = positionals[2];
          const tx = Number(positionals[3]);
          const ty = Number(positionals[4]);
          if (!itemType || !Number.isFinite(tx) || !Number.isFinite(ty)) {
            throw new Error('Usage: settings add-item <Spear|ExplosiveSpear|Rock|ScavengerBomb|...> <tileX> <tileY> [--chance 1]');
          }
          const chance = getNumberFlag(flags, 'chance') ?? 1;
          const { roomHeight, bufferTiles, settings } = await loadRoomAndSettings(baseUrl);
          const pos = tileToRainWorldPx(tx, ty, roomHeight, bufferTiles);
          const obj: ArenaPlacedObject = {
            id: makeObjectId('item'),
            type: 'MultiplayerItem',
            x: pos.x,
            y: pos.y,
            rawData: `${itemType}~17~-10~${chance}`,
            multiplayerItem: { itemType, handleX: 17, handleY: -10, chance },
          };
          const next = {
            ...settings.settings,
            placedObjects: [...settings.settings.placedObjects, obj],
          };
          return await apiJson(baseUrl, 'PUT', '/api/settings', { settings: next });
        }
        if (sub === 'add-food') {
          const foodType = positionals[2];
          const tx = Number(positionals[3]);
          const ty = Number(positionals[4]);
          if (!foodType || !Number.isFinite(tx) || !Number.isFinite(ty)) {
            throw new Error('Usage: settings add-food <DangleFruit|WaterNut|SeedCob|JellyFish|SlimeMold|GooieDuck|LillyPuck|GlowWeed> <tileX> <tileY> [--min 2] [--max 3]');
          }
          const minCount = Math.trunc(getNumberFlag(flags, 'min') ?? 2);
          const maxCount = Math.trunc(getNumberFlag(flags, 'max') ?? 3);
          const { roomHeight, bufferTiles, settings } = await loadRoomAndSettings(baseUrl);
          const pos = tileToRainWorldPx(tx, ty, roomHeight, bufferTiles);
          const obj: ArenaPlacedObject = {
            id: makeObjectId('food'),
            type: foodType,
            x: pos.x,
            y: pos.y,
            rawData: `0~0~${minCount}~${maxCount}`,
            food: { handleX: 0, handleY: 0, minCount, maxCount },
          };
          const next = {
            ...settings.settings,
            placedObjects: [...settings.settings.placedObjects, obj],
          };
          return await apiJson(baseUrl, 'PUT', '/api/settings', { settings: next });
        }
        if (sub === 'add-light') {
          const tx = Number(positionals[2]);
          const ty = Number(positionals[3]);
          if (!Number.isFinite(tx) || !Number.isFinite(ty)) {
            throw new Error('Usage: settings add-light <tileX> <tileY> [--radius 220] [--alpha 0.85] [--color White|Environment|EffectColor1|EffectColor2]');
          }
          const radius = getNumberFlag(flags, 'radius') ?? 220;
          const alpha = getNumberFlag(flags, 'alpha') ?? 0.85;
          const colorType = (getStringFlag(flags, 'color') ?? 'Environment') as LightSourceColorType;
          const { roomHeight, bufferTiles, settings } = await loadRoomAndSettings(baseUrl);
          const pos = tileToRainWorldPx(tx, ty, roomHeight, bufferTiles);
          const obj: ArenaPlacedObject = {
            id: makeObjectId('light'),
            type: 'LightSource',
            x: pos.x,
            y: pos.y,
            rawData: '',
            lightSource: {
              radius,
              alpha,
              colorType,
              handleX: 0,
              handleY: 0,
              fadeWithSun: 0,
              flat: 0,
              underwater: 0,
              blinkType: 'None',
              blinkRate: 0,
              blinkOffset: 0,
            },
          };
          const next = {
            ...settings.settings,
            placedObjects: [...settings.settings.placedObjects, obj],
          };
          return await apiJson(baseUrl, 'PUT', '/api/settings', { settings: next });
        }
        if (sub === 'add-lightbeam') {
          const tx = Number(positionals[2]);
          const ty = Number(positionals[3]);
          if (!Number.isFinite(tx) || !Number.isFinite(ty)) {
            throw new Error('Usage: settings add-lightbeam <tileX> <tileY> [--width 120] [--length 600] [--angle 68] [--alpha 0.25] [--color 0|1|2]');
          }
          const width = getNumberFlag(flags, 'width') ?? 120;
          const length = getNumberFlag(flags, 'length') ?? 600;
          const angleDeg = getNumberFlag(flags, 'angle') ?? 68;
          const alpha = getNumberFlag(flags, 'alpha') ?? 0.25;
          const color = Math.trunc(getNumberFlag(flags, 'color') ?? 0);
          const rad = (angleDeg * Math.PI) / 180;
          const dx = Math.round(Math.cos(rad) * length);
          const dy = Math.round(Math.sin(rad) * length);
          const { roomHeight, bufferTiles, settings } = await loadRoomAndSettings(baseUrl);
          const pos = tileToRainWorldPx(tx, ty, roomHeight, bufferTiles);
          const obj: ArenaPlacedObject = {
            id: makeObjectId('beam'),
            type: 'LightBeam',
            x: pos.x,
            y: pos.y,
            rawData: '',
            lightBeam: {
              quadOffsets: [
                { x: dx, y: dy },
                { x: dx + width, y: dy },
                { x: width, y: 0 },
              ],
              handleX: 0,
              handleY: 0,
              alpha,
              sun: 1,
              color,
              fade: 0,
              blinkType: 'None',
              blinkRate: 0,
              blinkOffset: 0,
            },
          };
          const next = {
            ...settings.settings,
            placedObjects: [...settings.settings.placedObjects, obj],
          };
          return await apiJson(baseUrl, 'PUT', '/api/settings', { settings: next });
        }
        if (sub === 'add-sound') {
          const kind = (positionals[2]?.toUpperCase() ?? 'OMNI') as 'OMNI' | 'SPOT';
          const sample = positionals[3];
          if (!sample || (kind !== 'OMNI' && kind !== 'SPOT')) {
            throw new Error('Usage: settings add-sound <OMNI|SPOT> <sample.ogg> [--volume 0.5] [--pitch 1] [--x <tileX>] [--y <tileY>] [--radius 400]');
          }
          const volume = getNumberFlag(flags, 'volume') ?? 0.5;
          const pitch = getNumberFlag(flags, 'pitch') ?? 1;
          const { roomHeight, bufferTiles, settings } = await loadRoomAndSettings(baseUrl);
          const snd: ArenaAmbientSound =
            kind === 'SPOT'
              ? (() => {
                  const tx = getNumberFlag(flags, 'x') ?? 20;
                  const ty = getNumberFlag(flags, 'y') ?? 20;
                  const pos = tileToRainWorldPx(tx, ty, roomHeight, bufferTiles);
                  const rad = getNumberFlag(flags, 'radius') ?? 400;
                  return {
                    id: makeObjectId('snd'),
                    kind: 'SPOT',
                    sample,
                    x: 100,
                    y: 100,
                    volume,
                    pitch,
                    spotX: pos.x,
                    spotY: pos.y,
                    handleX: rad,
                    handleY: 0,
                    taper: 0.45,
                  };
                })()
              : {
                  id: makeObjectId('snd'),
                  kind: 'OMNI',
                  sample,
                  x: 100,
                  y: 100,
                  volume,
                  pitch,
                };
          const next = {
            ...settings.settings,
            ambientSounds: [...settings.settings.ambientSounds, snd],
          };
          return await apiJson(baseUrl, 'PUT', '/api/settings', { settings: next });
        }
        if (sub === 'add-wave') {
          const creature = positionals[2];
          const dens = positionals[3];
          if (!creature || !dens) {
            throw new Error('Usage: settings add-wave <CreatureName> <DEN_GROUP_OR_IDS> [--min 1] [--max 1] [--chance 1] [--group <name>] [--rare]');
          }
          const minCount = Math.trunc(getNumberFlag(flags, 'min') ?? 1);
          const maxCount = Math.trunc(getNumberFlag(flags, 'max') ?? minCount);
          const amount = maxCount > minCount ? `${minCount}-${maxCount}` : String(minCount);
          const { settings } = await loadRoomAndSettings(baseUrl);
          const nextArena = {
            ...settings.arena,
            creatures: [
              ...settings.arena.creatures,
              {
                id: makeObjectId('wave'),
                creature,
                dens,
                chance: getNumberFlag(flags, 'chance') ?? 1,
                amount,
                group: getStringFlag(flags, 'group') ?? null,
                rare: getBoolFlag(flags, 'rare'),
                symbol: getStringFlag(flags, 'symbol') ?? null,
              },
            ],
          };
          return await apiJson(baseUrl, 'PUT', '/api/settings', { arena: nextArena });
        }
        throw new Error(`Unknown settings subcommand: ${sub}`);
      }

      case 'lint':
        return await apiJson(baseUrl, 'POST', '/api/lint', {});

      case 'playtest':
        return await apiJson(baseUrl, 'POST', '/api/playtest', {});

      case 'render':
        return await apiJson(baseUrl, 'POST', '/api/render', {});

      case 'panorama': {
        const pal = getNumberFlag(flags, 'palette');
        return await apiJson(baseUrl, 'POST', '/api/panorama', {
          applyPalette: pal !== undefined,
          ...(pal !== undefined ? { palette: Math.trunc(pal) } : {}),
          ...(getNumberFlag(flags, 'fade') !== undefined ? { fadePalette: Math.trunc(getNumberFlag(flags, 'fade')!) } : {}),
          ...(getNumberFlag(flags, 'fade-strength') !== undefined ? { fadeStrength: getNumberFlag(flags, 'fade-strength') } : {}),
          ...(getNumberFlag(flags, 'ec-a') !== undefined ? { effectColorA: Math.trunc(getNumberFlag(flags, 'ec-a')!) } : {}),
          ...(getNumberFlag(flags, 'ec-b') !== undefined ? { effectColorB: Math.trunc(getNumberFlag(flags, 'ec-b')!) } : {}),
        });
      }

      case 'snapshot': {
        const sub = positionals[1] ?? 'list';
        if (sub === 'list') return await apiJson(baseUrl, 'GET', '/api/snapshots');
        if (sub === 'create') {
          const label = getStringFlag(flags, 'label') ?? positionals[2] ?? 'cli-snapshot';
          return await apiJson(baseUrl, 'POST', '/api/snapshots', { label });
        }
        if (sub === 'diff') {
          const snapshotId = getStringFlag(flags, 'id') ?? positionals[2];
          return await apiJson(baseUrl, 'POST', '/api/snapshots/diff', snapshotId ? { snapshotId } : {});
        }
        if (sub === 'restore') {
          const snapshotId = positionals[2] ?? getStringFlag(flags, 'id');
          if (!snapshotId) throw new Error('Usage: snapshot restore <snapshotId>');
          return await apiJson(baseUrl, 'POST', '/api/snapshots/restore', { snapshotId });
        }
        throw new Error(`Unknown snapshot subcommand: ${sub}`);
      }

      case 'pins': {
        const sub = positionals[1] ?? 'list';
        if (sub === 'list') {
          const res = await apiJson<{ pins: Array<{ status?: string }> }>(baseUrl, 'GET', '/api/pins');
          const pins = getBoolFlag(flags, 'open')
            ? res.pins.filter((p) => p.status !== 'resolved')
            : res.pins;
          return { mode, count: pins.length, pins };
        }
        if (sub === 'add') {
          const x = Number(positionals[2]);
          const y = Number(positionals[3]);
          const note = positionals.slice(4).join(' ') || getStringFlag(flags, 'note');
          if (!Number.isFinite(x) || !Number.isFinite(y) || !note) {
            throw new Error('Usage: pins add <x> <y> <note> [--author ai|user]');
          }
          return await apiJson(baseUrl, 'POST', '/api/pins', {
            action: 'add',
            x: Math.trunc(x),
            y: Math.trunc(y),
            text: note,
            author: getStringFlag(flags, 'author') ?? 'ai',
            category: getStringFlag(flags, 'category') ?? 'note',
          });
        }
        if (sub === 'resolve' || sub === 'reopen' || sub === 'delete') {
          const id = positionals[2];
          if (!id) throw new Error(`Usage: pins ${sub} <pinId>`);
          return await apiJson(baseUrl, 'POST', '/api/pins', { action: sub, id });
        }
        throw new Error(`Unknown pins subcommand: ${sub}`);
      }

      case 'deploy': {
        const modId = getStringFlag(flags, 'mod-id');
        const modName = getStringFlag(flags, 'mod-name');
        if (!modId || !modName) {
          throw new Error('Usage: deploy --mod-id <id> --mod-name "<Name>" [--author <name>] [--arena-name <name>] [--no-deploy]');
        }
        return await apiJson(baseUrl, 'POST', '/api/deploy', {
          modId,
          modName,
          author: getStringFlag(flags, 'author') ?? 'Arena Studio User',
          version: getStringFlag(flags, 'version') ?? '1.0.0',
          description: getStringFlag(flags, 'description') ?? `${modName} — custom Rain World Arena map`,
          arenaName: getStringFlag(flags, 'arena-name') ?? modName,
          deployToGame: !getBoolFlag(flags, 'no-deploy'),
        });
      }

      case 'logs': {
        const max = getNumberFlag(flags, 'max') ?? 60;
        return await apiJson(baseUrl, 'GET', `/api/logs?maxLines=${Math.trunc(max)}`);
      }

      case 'bridge': {
        const sub = positionals[1] ?? 'status';
        if (sub === 'status') return await apiJson(baseUrl, 'GET', '/api/bridge/status');
        if (sub === 'launch') return await apiJson(baseUrl, 'POST', '/api/bridge/launch', {});
        if (sub === 'sync') return await apiJson(baseUrl, 'POST', '/api/bridge/sync', {});
        throw new Error(`Unknown bridge subcommand: ${sub}`);
      }

      default:
        throw new Error(`Unknown command "${cmd}". Run with --help to see all commands.`);
    }
  } finally {
    await transport.close();
  }
}

const isMain =
  process.argv[1] &&
  path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));

if (isMain) {
  const compact = process.argv.includes('--compact');
  runCli(process.argv.slice(2))
    .then((result) => {
      if (result !== null && result !== undefined) {
        console.log(compact ? JSON.stringify(result) : JSON.stringify(result, null, 2));
      }
    })
    .catch((err) => {
      const e = err as Error & { status?: number; details?: unknown };
      console.error(
        JSON.stringify(
          {
            ok: false,
            error: e.message,
            ...(e.status ? { status: e.status } : {}),
            ...(e.details ? { details: e.details } : {}),
          },
          null,
          2
        )
      );
      process.exitCode = 1;
    });
}
