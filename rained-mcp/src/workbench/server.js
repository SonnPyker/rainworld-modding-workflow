/**
 * Interactive Local Arena Workbench (`rained-workbench`) HTTP Server & Studio Launcher.
 *
 * Pure Node.js v24 ESM (`node:http`, zero external dependencies, 100% offline).
 * Strictly bound to `127.0.0.1` with strict directory confinement on all file reads/writes.
 *
 * Modular Architecture:
 * - When the standalone Photoshop-grade **Rain World Arena Studio** (`apps/arena-studio/`)
 *   is built, `startWorkbench({ engine: 'auto' })` detects and launches it automatically.
 * - Otherwise (or when `engine: 'fallback'`), serves the lightweight zero-dep Arena-only
 *   fallback workbench (Region Graph / `world_XX.txt` tooling is cleanly decoupled into
 *   headless `rained_region_*` MCP/CLI tools and future dedicated region apps).
 */
import { spawn } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { DEFAULT_WORKSPACE_ROOT, resolveConfig } from '../config.js';
import { Catalog } from '../catalog/index.js';
import { decodePng, createDefaultLightMapPng, readPngHeader } from '../png.js';
import { CAMERA_SIZE, LAYER_COUNT, OBJECT_TYPE, normalizeLayer } from '../level/constants.js';
import { loadLevel, saveLevel } from '../level/format.js';
import { LightMapCanvas } from '../level/lightmap.js';
import { lintLevel } from '../level/linter.js';
import { computeRoomNodes } from '../level/nodes.js';
import { isRenderedRoomText } from '../level/rendered.js';
import { renderWithDrizzle } from '../render/drizzle.js';
import { resolvePalettePath } from '../render/preview.js';
import { getBridgeStatus, sendBridgeCommand } from '../bridge/client.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const MAX_BODY_BYTES = 10 * 1024 * 1024;
const WORKBENCH_HOST = '127.0.0.1';

let activeWorkbench = null;

// ============================================================================
// Graceful dynamic loaders for sibling workflow/analysis modules
// ============================================================================

async function tryImportModule(relPath) {
  try {
    return await import(relPath);
  } catch {
    return null;
  }
}

async function runPlaytestIfAvailable(level) {
  const mod = await tryImportModule('../level/playtest.js');
  if (!mod || typeof mod.analyzePlayability !== 'function') {
    return { available: false, score: null, summary: 'Playtest module not loaded', issues: [], grid: null };
  }
  try {
    const raw = mod.analyzePlayability(level);
    let grid = null;
    if (raw.grid && Array.isArray(raw.grid.rows)) {
      const flat = [];
      for (const row of raw.grid.rows) {
        if (typeof row === 'string') {
          for (let i = 0; i < row.length; i++) flat.push(row.charCodeAt(i) - 48);
        } else if (Array.isArray(row)) {
          for (const v of row) flat.push(Number(v) || 0);
        }
      }
      grid = flat;
    } else if (raw.grid instanceof Uint8Array || ArrayBuffer.isView(raw.grid)) {
      grid = Array.from(raw.grid);
    } else if (Array.isArray(raw.grid)) {
      grid = Array.isArray(raw.grid[0]) ? raw.grid.flat() : raw.grid;
    } else if (typeof raw.grid === 'string') {
      grid = Array.from(raw.grid, (ch) => Number(ch) || 0);
    }
    return {
      available: true,
      score: raw.score ?? null,
      summary: raw.summary ?? '',
      stats: raw.stats ?? null,
      entrances: raw.entrances ?? null,
      reachabilityPairs: raw.reachabilityPairs ?? null,
      issues: Array.isArray(raw.issues) ? raw.issues : [],
      grid,
    };
  } catch (err) {
    return {
      available: false,
      score: null,
      summary: `Playtest error: ${err.message}`,
      issues: [],
      grid: null,
    };
  }
}

async function createSnapshotSafe(roomPath, { label = 'workbench-pre-edit', workflowDir } = {}) {
  const mod = await tryImportModule('../level/diff.js');
  if (mod && typeof mod.createSnapshot === 'function') {
    return mod.createSnapshot(roomPath, { label, workflowDir });
  }
  // Built-in fallback matching diff.js snapshot directory convention
  const abs = path.resolve(roomPath);
  const ext = path.extname(abs).toLowerCase();
  const baseName = path.basename(abs, ext);
  const ts = new Date().toISOString().replace(/[:.]/g, '-');
  const slug = String(label || 'snap').toLowerCase().replace(/[^a-z0-9_-]+/g, '-').slice(0, 40) || 'snap';
  const snapDir = path.join(workflowDir, 'snapshots', `${ts}_${slug}`);
  fs.mkdirSync(snapDir, { recursive: true });
  const mainDest = path.join(snapDir, path.basename(abs));
  fs.copyFileSync(abs, mainDest);
  const pngSrc = path.join(path.dirname(abs), `${baseName}.png`);
  let hasLightmap = false;
  if (ext === '.txt' && fs.existsSync(pngSrc)) {
    fs.copyFileSync(pngSrc, path.join(snapDir, `${baseName}.png`));
    hasLightmap = true;
  }
  const sha256 = crypto.createHash('sha256').update(fs.readFileSync(abs)).digest('hex');
  const meta = {
    id: `${ts}_${slug}`,
    label,
    sourcePath: abs,
    fileName: path.basename(abs),
    hasLightmap,
    createdAt: new Date().toISOString(),
    sha256,
  };
  writeJsonAtomic(path.join(snapDir, 'meta.json'), meta);
  return { snapshotDir: snapDir, meta };
}

async function listSnapshotsSafe(roomPath, { workflowDir } = {}) {
  const mod = await tryImportModule('../level/diff.js');
  if (mod && typeof mod.listSnapshots === 'function' && roomPath) {
    try {
      const res = mod.listSnapshots(roomPath, { workflowDir });
      if (Array.isArray(res)) return res;
      if (res && Array.isArray(res.snapshots)) return res.snapshots;
    } catch {
      // fall through to fallback
    }
  }
  const snapsRoot = path.join(workflowDir, 'snapshots');
  if (!fs.existsSync(snapsRoot)) return [];
  const entries = [];
  for (const name of fs.readdirSync(snapsRoot)) {
    const dir = path.join(snapsRoot, name);
    try {
      if (!fs.statSync(dir).isDirectory()) continue;
      const metaPath = path.join(dir, 'meta.json');
      const meta = fs.existsSync(metaPath)
        ? JSON.parse(fs.readFileSync(metaPath, 'utf8'))
        : { id: name, label: name, createdAt: fs.statSync(dir).mtime.toISOString() };
      entries.push({ id: meta.id || name, dir, ...meta });
    } catch {
      // skip malformed snapshot dir
    }
  }
  entries.sort((a, b) => String(b.createdAt || b.id).localeCompare(String(a.createdAt || a.id)));
  return entries;
}

async function getBridgeExtras(configOverrides) {
  const mod = await tryImportModule('../bridge/client.js');
  const status = getBridgeStatus(configOverrides);
  let install = null;
  if (mod && typeof mod.checkBridgeInstall === 'function') {
    try {
      install = mod.checkBridgeInstall(configOverrides);
    } catch {
      // ignore
    }
  }
  return { ...status, install };
}

// ============================================================================
// Atomic JSON & Workflow File Helpers (.workflow/feedback.json, uat.json)
// ============================================================================

function writeJsonAtomic(filePath, data) {
  const abs = path.resolve(filePath);
  fs.mkdirSync(path.dirname(abs), { recursive: true });
  const tmp = `${abs}.${process.pid}.${crypto.randomBytes(4).toString('hex')}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2) + '\n', 'utf8');
  fs.renameSync(tmp, abs);
  return abs;
}

function readPins(workflowDir) {
  const p = path.join(workflowDir, 'feedback.json');
  if (!fs.existsSync(p)) return [];
  try {
    const raw = JSON.parse(fs.readFileSync(p, 'utf8'));
    if (Array.isArray(raw)) return raw;
    if (raw && Array.isArray(raw.pins)) return raw.pins;
    return [];
  } catch {
    return [];
  }
}

function writePins(workflowDir, pins) {
  const p = path.join(workflowDir, 'feedback.json');
  let existing = {};
  if (fs.existsSync(p)) {
    try {
      const parsed = JSON.parse(fs.readFileSync(p, 'utf8'));
      if (parsed && !Array.isArray(parsed) && typeof parsed === 'object') {
        existing = parsed;
      }
    } catch {
      // overwrite malformed
    }
  }
  const payload = {
    ...existing,
    schemaVersion: existing.schemaVersion || 1,
    version: existing.version || 1,
    updatedAt: new Date().toISOString(),
    pins,
  };
  writeJsonAtomic(p, payload);
  return pins;
}

function buildDefaultUat() {
  const items = [
    {
      id: 'uat-remix-enable',
      category: 'Setup',
      title: 'Mod enables cleanly in Rain World Remix menu',
      description: 'No missing dependency errors or red warnings in Remix UI.',
      status: 'pending',
      checked: false,
      notes: '',
    },
    {
      id: 'uat-load-clean',
      category: 'Visual & Render',
      title: 'Arena renders with correct palette, L1/L2/L3 depth, and lighting',
      description: 'Check no flat black screens, missing lightmap shadows, or visual glitches.',
      status: 'pending',
      checked: false,
      notes: '',
    },
    {
      id: 'uat-arena-select',
      category: 'Arena',
      title: 'Arena appears in Competitive / Sandbox menu with 100x50 thumbnail',
      description: 'Verify thumbnail renders cleanly and arena loads into active match.',
      status: 'pending',
      checked: false,
      notes: '',
    },
    {
      id: 'uat-arena-spawns',
      category: 'Arena',
      title: 'Player spawns, spears/rocks, and creature dens function in match',
      description: 'Play 2+ rounds with AI creatures and verify no stuck entities.',
      status: 'pending',
      checked: false,
      notes: '',
    },
    {
      id: 'uat-traversal',
      category: 'Gameplay',
      title: 'Full traversal verified (no softlock pits or unreachable ledges)',
      description: 'Test jumping, pole climbing, slopes, water entry/exit, and shortcut pipes.',
      status: 'pending',
      checked: false,
      notes: '',
    },
    {
      id: 'uat-devtools',
      category: 'Diagnostics',
      title: 'DevTools (O + H) collision & node overlay matches artwork',
      description: 'Verify shortcut mouths, creature dens, and geometry hitboxes align 1:1.',
      status: 'pending',
      checked: false,
      notes: '',
    },
    {
      id: 'uat-logs',
      category: 'Stability',
      title: 'BepInEx LogOutput.log & exceptionLog.txt free of errors',
      description: 'Inspect logs after playtesting at least one full arena match.',
      status: 'pending',
      checked: false,
      notes: '',
    },
  ];
  return {
    version: 1,
    modType: 'arena',
    generatedDefault: true,
    updatedAt: null,
    items,
  };
}

function readUat(workflowDir) {
  const p = path.join(workflowDir, 'uat.json');
  if (!fs.existsSync(p)) {
    return buildDefaultUat();
  }
  try {
    const raw = JSON.parse(fs.readFileSync(p, 'utf8'));
    const rawItems = Array.isArray(raw) ? raw : (Array.isArray(raw?.items) ? raw.items : []);
    const items = rawItems.map((it, idx) => {
      const status = it.status || (it.checked ? 'pass' : 'pending');
      const desc = it.description || [it.instructions, it.howToTest, it.expected].filter(Boolean).join(' — ');
      return {
        ...it,
        id: String(it.id || `uat-${idx + 1}`),
        category: it.category || it.phase || 'General',
        title: it.title || it.label || it.text || `Check #${idx + 1}`,
        description: desc,
        status,
        checked: status === 'pass',
        notes: it.notes || '',
        updatedAt: it.updatedAt || null,
      };
    });
    return {
      ...((raw && !Array.isArray(raw)) ? raw : {}),
      schemaVersion: raw?.schemaVersion || 1,
      version: raw?.version || 1,
      modType: raw?.modType || 'arena',
      generatedDefault: false,
      updatedAt: raw?.updatedAt || null,
      items,
    };
  } catch {
    return buildDefaultUat();
  }
}

function writeUat(workflowDir, uatData) {
  const p = path.join(workflowDir, 'uat.json');
  const { generatedDefault: _gd, ...restMeta } = uatData;
  const payload = {
    ...restMeta,
    schemaVersion: uatData.schemaVersion || 1,
    version: uatData.version || 1,
    modType: uatData.modType || 'arena',
    updatedAt: new Date().toISOString(),
    items: uatData.items.map((it) => {
      const status = it.status || (it.checked ? 'pass' : 'pending');
      return {
        ...it,
        id: it.id,
        category: it.category || 'General',
        title: it.title,
        description: it.description || '',
        status,
        checked: status === 'pass',
        notes: it.notes || '',
        updatedAt: it.updatedAt || null,
      };
    }),
  };
  writeJsonAtomic(p, payload);
  return { ...payload, generatedDefault: false };
}

// ============================================================================
// Target Path & Asset Discovery
// ============================================================================

function isLikelyEditableRoomTxt(filePath) {
  const base = path.basename(filePath).toLowerCase();
  if (!base.endsWith('.txt')) return false;
  if (
    base.startsWith('world_') ||
    base.startsWith('map_') ||
    base === 'properties.txt' ||
    base === 'locks.txt' ||
    base.endsWith('_arena.txt') ||
    base.endsWith('_settings.txt') ||
    base === 'init.txt'
  ) {
    return false;
  }
  try {
    const head = fs.readFileSync(filePath, 'utf8').slice(0, 512);
    if (isRenderedRoomText(head)) return false;
    // Rained .txt starts with Lingo geometry list `[[[[`
    return head.trimStart().startsWith('[[[');
  } catch {
    return false;
  }
}

function findFirstRoomInDir(dir) {
  if (!dir || !fs.existsSync(dir)) return null;
  const searchDirs = [path.join(dir, 'work'), dir];
  for (const d of searchDirs) {
    if (!fs.existsSync(d)) continue;
    let entries;
    try {
      entries = fs.readdirSync(d, { withFileTypes: true });
    } catch {
      continue;
    }
    for (const ent of entries) {
      if (!ent.isFile()) continue;
      const full = path.join(d, ent.name);
      if (ent.name.toLowerCase().endsWith('.rwlz')) return full;
      if (isLikelyEditableRoomTxt(full)) return full;
    }
  }
  return null;
}

function resolveTargets(options = {}) {
  const inputTarget = options.roomPath || options.levelPath || options.targetPath || options.projectDir || null;
  let roomPath = null;
  let projectDir = options.projectDir ? path.resolve(options.projectDir) : null;

  if (inputTarget) {
    const abs = path.resolve(inputTarget);
    if (fs.existsSync(abs)) {
      const stat = fs.statSync(abs);
      if (stat.isDirectory()) {
        projectDir = projectDir || abs;
        roomPath = findFirstRoomInDir(abs);
      } else {
        const base = path.basename(abs).toLowerCase();
        if (/^world_[a-z0-9_-]+\.txt$/i.test(base)) {
          throw new Error(
            `Arena Workbench does not edit region world files ('${path.basename(abs)}'). ` +
            'Use rained_region_* MCP/CLI tools or rained_room_mockup --world for region workflows.'
          );
        }
        roomPath = abs;
        if (!projectDir) {
          const parent = path.dirname(abs);
          projectDir = path.basename(parent).toLowerCase() === 'work' ? path.dirname(parent) : parent;
        }
      }
    } else {
      throw new Error(`Target path does not exist: ${abs}`);
    }
  }

  if (!projectDir) {
    projectDir = roomPath
      ? (path.basename(path.dirname(roomPath)).toLowerCase() === 'work'
          ? path.dirname(path.dirname(roomPath))
          : path.dirname(roomPath))
      : process.cwd();
  }

  const workflowDir = options.workflowDir
    ? path.resolve(options.workflowDir)
    : path.join(projectDir, '.workflow');

  const renderedDir = options.renderedDir
    ? path.resolve(options.renderedDir)
    : fs.existsSync(path.join(projectDir, 'rendered'))
      ? path.join(projectDir, 'rendered')
      : roomPath && fs.existsSync(path.join(path.dirname(roomPath), 'rendered'))
        ? path.join(path.dirname(roomPath), 'rendered')
        : path.join(projectDir, 'rendered');

  return { roomPath, projectDir, workflowDir, renderedDir };
}

function getAllowedScreenDirs(ctx) {
  const dirs = [];
  const addDir = (d) => {
    if (!d) return;
    const abs = path.resolve(d);
    if (!dirs.includes(abs) && fs.existsSync(abs)) {
      try {
        if (fs.statSync(abs).isDirectory()) dirs.push(abs);
      } catch {
        // ignore
      }
    }
  };
  addDir(ctx.renderedDir);
  addDir(path.join(ctx.projectDir, 'rendered'));
  if (ctx.roomPath) addDir(path.join(path.dirname(ctx.roomPath), 'rendered'));
  addDir(path.join(ctx.projectDir, 'mod', 'levels'));
  if (ctx.roomPath) addDir(path.dirname(ctx.roomPath));
  return dirs;
}

function scanRenderedScreens(ctx) {
  const dirs = getAllowedScreenDirs(ctx);
  const roomBase = ctx.roomPath
    ? path.basename(ctx.roomPath, path.extname(ctx.roomPath)).toLowerCase()
    : null;
  const seen = new Map();
  const list = [];

  for (const dir of dirs) {
    let entries;
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      continue;
    }
    for (const ent of entries) {
      if (!ent.isFile() || !ent.name.toLowerCase().endsWith('.png')) continue;
      const lower = ent.name.toLowerCase();
      // Skip the room's own companion lightmap PNG (served via /api/lightmap)
      if (roomBase && lower === `${roomBase}.png` && ctx.roomPath && path.resolve(dir) === path.resolve(path.dirname(ctx.roomPath))) {
        continue;
      }
      const isThumb = lower.includes('thumb');
      const isPreview = lower.includes('preview');
      const screenMatch = ent.name.match(/^(.+)_(\d+)\.png$/i);
      const isDrizzleScreen = Boolean(screenMatch) && !isThumb && !isPreview;
      if (seen.has(ent.name)) continue;

      const fullPath = path.join(dir, ent.name);
      let hdr = null;
      try {
        hdr = readPngHeader(fs.readFileSync(fullPath));
      } catch {
        continue;
      }
      // In the work directory itself, only expose screen PNGs matching *_<n>.png
      if (ctx.roomPath && path.resolve(dir) === path.resolve(path.dirname(ctx.roomPath)) && !isDrizzleScreen) {
        continue;
      }

      const item = {
        file: ent.name,
        fullPath,
        dir,
        width: hdr.width,
        height: hdr.height,
        bytes: hdr.byteLength,
        screenIndex: screenMatch ? Number(screenMatch[2]) : null,
        isDrizzleScreen,
        isPreview,
        isThumb,
      };
      seen.set(ent.name, item);
      list.push(item);
    }
  }

  // Sort: Drizzle screens matching room first (ordered by screenIndex), then other Drizzle screens, then previews
  list.sort((a, b) => {
    if (a.isDrizzleScreen !== b.isDrizzleScreen) return a.isDrizzleScreen ? -1 : 1;
    if (roomBase) {
      const aMatch = a.file.toLowerCase().startsWith(roomBase) ? 0 : 1;
      const bMatch = b.file.toLowerCase().startsWith(roomBase) ? 0 : 1;
      if (aMatch !== bMatch) return aMatch - bMatch;
    }
    if (a.screenIndex !== null && b.screenIndex !== null && a.screenIndex !== b.screenIndex) {
      return a.screenIndex - b.screenIndex;
    }
    return a.file.localeCompare(b.file);
  });

  return { list, byName: seen };
}

function listAvailablePalettes(config) {
  const dirs = [
    config.rainWorldDir ? path.join(config.rainWorldDir, 'RainWorld_Data', 'StreamingAssets', 'palettes') : null,
    config.rainedDir ? path.join(config.rainedDir, 'config', 'palettes') : null,
    config.assetsDir ? path.join(config.assetsDir, 'palettes') : null,
  ].filter(Boolean);

  const ids = new Set();
  let effectColors = [];
  let hasEffectColorsPng = false;

  for (const dir of dirs) {
    if (!fs.existsSync(dir)) continue;
    let files;
    try {
      files = fs.readdirSync(dir);
    } catch {
      continue;
    }
    for (const f of files) {
      const m = f.match(/^palette(-?\d+)\.png$/i);
      if (m) ids.add(Number(m[1]));
      if (f.toLowerCase() === 'effectcolors.png') hasEffectColorsPng = true;
      if (f.toLowerCase() === 'effectcolorkey.txt' && effectColors.length === 0) {
        try {
          const lines = fs.readFileSync(path.join(dir, f), 'utf8').split(/\r?\n/);
          for (const line of lines) {
            const km = line.trim().match(/^(\d+)\s*:\s*(.+)$/);
            if (km) effectColors.push({ index: Number(km[1]), name: km[2].trim() });
          }
        } catch {
          // ignore
        }
      }
    }
  }

  const indices = [...ids].sort((a, b) => a - b);
  return { indices, effectColors, hasEffectColorsPng };
}

function decodePaletteJson(id, config) {
  const cleanId = String(id ?? '').trim();
  if (!/^-?\d+$|^effectcolors$|^[a-zA-Z0-9_-]{1,40}$/.test(cleanId)) {
    throw Object.assign(new Error(`Invalid palette id '${cleanId}'`), { statusCode: 400 });
  }

  let palPath;
  if (cleanId.toLowerCase() === 'effectcolors') {
    const ecCandidates = [
      config.rainWorldDir ? path.join(config.rainWorldDir, 'RainWorld_Data', 'StreamingAssets', 'palettes', 'effectcolors.png') : null,
    ].filter(Boolean);
    palPath = ecCandidates.find((c) => fs.existsSync(c));
    if (!palPath) {
      throw Object.assign(new Error('effectcolors.png not found in Rain World palettes directory'), { statusCode: 404 });
    }
  } else {
    try {
      palPath = resolvePalettePath(cleanId, config);
    } catch (err) {
      throw Object.assign(new Error(err.message), { statusCode: 404 });
    }
  }

  const img = decodePng(fs.readFileSync(palPath));
  const rows = new Array(img.height);
  for (let y = 0; y < img.height; y++) {
    const row = new Array(img.width);
    for (let x = 0; x < img.width; x++) {
      const i = (y * img.width + x) * img.channels;
      if (img.channels === 1) {
        const v = img.data[i];
        row[x] = [v, v, v, 255];
      } else if (img.channels === 3) {
        row[x] = [img.data[i], img.data[i + 1], img.data[i + 2], 255];
      } else {
        row[x] = [img.data[i], img.data[i + 1], img.data[i + 2], img.data[i + 3]];
      }
    }
    rows[y] = row;
  }

  const swatches = img.height >= 8 && img.width >= 30
    ? {
        sky: rows[0][0],
        fog: rows[0][1],
        l1Lit: rows[2][4],
        l1Neutral: rows[3][4],
        l1Shade: rows[6][4],
        l2Lit: rows[3][14],
        l3Lit: rows[3][24],
      }
    : null;

  return {
    id: /^-?\d+$/.test(cleanId) ? Number(cleanId) : cleanId,
    fileName: path.basename(palPath),
    width: img.width,
    height: img.height,
    channels: 4,
    rows,
    swatches,
  };
}

// ============================================================================
// Room Serialization for Workbench Frontend
// ============================================================================

function serializeRoomForClient(level, roomPath) {
  const w = level.width;
  const h = level.height;
  const layers = [];
  const tileHeads = [];
  const tileCounts = {};
  const materialCounts = {};

  for (let l = 0; l < LAYER_COUNT; l++) {
    const geo = new Array(w * h);
    const objects = [];
    const materials = [];
    for (let y = 0; y < h; y++) {
      const rowOff = y * w;
      for (let x = 0; x < w; x++) {
        const cell = level.layers[l][x][y];
        geo[rowOff + x] = cell.geo;
        if (cell.objects.size > 0) {
          objects.push([x, y, [...cell.objects].sort((a, b) => a - b)]);
        }
        if (cell.material) {
          materials.push([x, y, cell.material]);
          materialCounts[cell.material] = (materialCounts[cell.material] || 0) + 1;
        }
        if (cell.tileHead) {
          tileHeads.push({
            x,
            y,
            layer: l + 1,
            name: cell.tileHead.name,
            chainEnd: cell.tileHead.chainEnd || null,
          });
          tileCounts[cell.tileHead.name] = (tileCounts[cell.tileHead.name] || 0) + 1;
        }
      }
    }
    layers.push({ layer: l + 1, geo, objects, materials });
  }

  let lightStats = null;
  if (level.lightMapPng) {
    try {
      const lm = new LightMapCanvas(w, h, level.lightMapPng);
      lightStats = lm.computeStats();
    } catch {
      // ignore
    }
  }

  const nodeReport = computeRoomNodes(level);
  const effectsSummary = level.effects.map((e, index) => {
    let paintedCells = 0;
    let maxVal = 0;
    for (let x = 0; x < w; x++) {
      for (let y = 0; y < h; y++) {
        const v = e.matrix?.[x]?.[y] ?? 0;
        if (v > 0) {
          paintedCells++;
          if (v > maxVal) maxVal = v;
        }
      }
    }
    return { index, name: e.name, type: e.type, layer: e.layer, seed: e.seed, paintedCells, maxVal };
  });

  const topTiles = Object.entries(tileCounts)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 20)
    .map(([name, count]) => ({ name, count }));

  const topMaterials = Object.entries(materialCounts)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 20)
    .map(([name, count]) => ({ name, count }));

  return {
    name: level.name,
    filePath: roomPath,
    width: w,
    height: h,
    bufferTiles: { ...level.bufferTiles },
    defaultMaterial: level.defaultMaterial,
    tileSeed: level.tileSeed,
    defaultMedium: level.defaultMedium,
    workLayer: level.workLayer,
    water: {
      hasWater: level.hasWater,
      waterLevel: level.waterLevel,
      isWaterInFront: level.isWaterInFront,
    },
    light: {
      hasSunlight: level.hasSunlight,
      angleDeg: level.lightAngle,
      distance: level.lightDistance,
      hasLightMapPng: Boolean(level.lightMapPng),
      lightmapWidth: w * 20 + 300,
      lightmapHeight: h * 20 + 300,
      stats: lightStats,
    },
    cameras: level.cameras.map((c, index) => ({
      index,
      x: c.x,
      y: c.y,
      width: CAMERA_SIZE.width,
      height: CAMERA_SIZE.height,
      corners: c.corners,
    })),
    layers,
    nodes: nodeReport,
    tilesSummary: {
      totalTileHeads: tileHeads.length,
      uniqueTiles: Object.keys(tileCounts).length,
      topTiles,
      topMaterials,
      tileHeads: tileHeads.slice(0, 400),
    },
    props: level.props.map((p, index) => ({
      index,
      name: p.name,
      depthOffset: p.depthOffset,
      renderOrder: p.renderOrder,
      renderTime: p.renderTime,
      quad: p.quad,
    })),
    effects: effectsSummary,
  };
}

// ============================================================================
// Standalone Arena Studio (`apps/arena-studio/`) Detection & Launcher
// ============================================================================

export function detectArenaStudio(options = {}) {
  const dir = options.arenaStudioDir
    ? path.resolve(options.arenaStudioDir)
    : path.resolve(DEFAULT_WORKSPACE_ROOT, 'apps', 'arena-studio');
  const packageJsonPath = path.join(dir, 'package.json');
  const exists = fs.existsSync(packageJsonPath);

  let pkgMain = null;
  if (exists) {
    try {
      const pkg = JSON.parse(fs.readFileSync(packageJsonPath, 'utf8'));
      if (typeof pkg.main === 'string' && pkg.main.trim()) {
        pkgMain = path.resolve(dir, pkg.main.trim());
      }
    } catch {
      pkgMain = null;
    }
  }

  const serverCandidates = [
    pkgMain,
    path.join(dir, 'dist', 'server', 'index.js'),
    path.join(dir, 'dist', 'server', 'server.js'),
    path.join(dir, 'dist-server', 'index.js'),
    path.join(dir, 'dist', 'index.js'),
    path.join(dir, 'dist', 'server.js'),
  ].filter(Boolean);

  const serverEntry = serverCandidates.find((p) => /\.[cm]?js$/i.test(p) && fs.existsSync(p)) || null;

  const clientCandidates = [
    path.join(dir, 'dist', 'client', 'index.html'),
    path.join(dir, 'dist', 'index.html'),
    path.join(dir, 'dist-client', 'index.html'),
  ];
  const clientIndexHtml = clientCandidates.find((p) => fs.existsSync(p)) || null;

  return {
    exists,
    built: Boolean(serverEntry),
    hasClientBundle: Boolean(clientIndexHtml),
    ready: Boolean(serverEntry && clientIndexHtml),
    dir,
    packageJsonPath: exists ? packageJsonPath : null,
    serverEntry,
    clientDir: clientIndexHtml ? path.dirname(clientIndexHtml) : null,
  };
}

function findAvailablePort(preferredPort) {
  const startPort = preferredPort === 0 ? 0 : Math.max(0, Math.trunc(Number(preferredPort) || 4174));
  const candidates = startPort === 0
    ? [0]
    : [...Array.from({ length: 12 }, (_, i) => startPort + i), 0];

  return new Promise((resolve, reject) => {
    let idx = 0;
    const tryNext = () => {
      const port = candidates[idx++];
      const probe = net.createServer();
      probe.unref();
      probe.once('error', (err) => {
        if ((err.code === 'EADDRINUSE' || err.code === 'EACCES') && idx < candidates.length) {
          tryNext();
        } else {
          reject(err);
        }
      });
      probe.once('listening', () => {
        const bound = probe.address().port;
        probe.close(() => resolve(bound));
      });
      probe.listen(port, WORKBENCH_HOST);
    };
    tryNext();
  });
}

async function waitForHttpReady(url, child, timeoutMs = 6000) {
  const deadline = Date.now() + Math.max(500, Number(timeoutMs) || 6000);
  let exitInfo = null;
  const onExit = (code, signal) => {
    exitInfo = { code, signal };
  };
  child.once('exit', onExit);

  try {
    while (Date.now() < deadline) {
      if (exitInfo) {
        throw new Error(`Arena Studio process exited before ready (code=${exitInfo.code}, signal=${exitInfo.signal})`);
      }
      try {
        const res = await fetch(`${url}/api/health`, {
          headers: { connection: 'close' },
          signal: AbortSignal.timeout(500),
        });
        if (res.ok) return true;
      } catch {
        // retry until deadline
      }
      await new Promise((r) => setTimeout(r, 100));
    }
    throw new Error(`Timed out waiting for Arena Studio server at ${url}/api/health`);
  } finally {
    child.removeListener('exit', onExit);
  }
}

async function startArenaStudioProcess(studio, targets, options = {}) {
  const preferredPort = options.port !== undefined && options.port !== null ? Number(options.port) : 4174;
  const boundPort = await findAvailablePort(preferredPort);
  const url = `http://${WORKBENCH_HOST}:${boundPort}`;

  const cliArgs = [studio.serverEntry, '--port', String(boundPort), '--host', WORKBENCH_HOST];
  if (targets.roomPath) cliArgs.push('--room', targets.roomPath);
  if (targets.projectDir) cliArgs.push('--project', targets.projectDir);
  if (targets.renderedDir) cliArgs.push('--rendered', targets.renderedDir);
  if (targets.workflowDir) cliArgs.push('--workflow', targets.workflowDir);

  const env = {
    ...process.env,
    NODE_ENV: 'production',
    HOST: WORKBENCH_HOST,
    PORT: String(boundPort),
    ARENA_STUDIO_HOST: WORKBENCH_HOST,
    ARENA_STUDIO_PORT: String(boundPort),
    ...(targets.roomPath ? { ARENA_STUDIO_ROOM: targets.roomPath } : {}),
    ...(targets.projectDir ? { ARENA_STUDIO_PROJECT: targets.projectDir } : {}),
    ...(targets.renderedDir ? { ARENA_STUDIO_RENDERED: targets.renderedDir } : {}),
    ...(targets.workflowDir ? { ARENA_STUDIO_WORKFLOW: targets.workflowDir } : {}),
  };

  const child = spawn(process.execPath, cliArgs, {
    cwd: studio.dir,
    env,
    stdio: ['ignore', 'pipe', 'pipe'],
    windowsHide: true,
  });

  let stderrTail = '';
  child.stderr?.on('data', (chunk) => {
    stderrTail = (stderrTail + chunk.toString('utf8')).slice(-1000);
  });

  const killChild = () =>
    new Promise((resolve) => {
      if (child.exitCode !== null || child.killed) {
        resolve({ stopped: true });
        return;
      }
      let settled = false;
      const done = () => {
        if (!settled) {
          settled = true;
          resolve({ stopped: true });
        }
      };
      child.once('exit', done);
      try {
        child.kill('SIGTERM');
      } catch {
        done();
      }
      setTimeout(() => {
        if (!settled) {
          try {
            child.kill('SIGKILL');
          } catch {
            // ignore
          }
          done();
        }
      }, 2000).unref();
    });

  try {
    await waitForHttpReady(url, child, options.startupTimeoutMs ?? 6000);
  } catch (err) {
    await killChild();
    const detail = stderrTail.trim() ? ` | stderr: ${stderrTail.trim()}` : '';
    throw new Error(`${err.message}${detail}`);
  }

  const startedAt = new Date().toISOString();
  const close = async () => {
    if (activeWorkbench && activeWorkbench.child === child) {
      activeWorkbench = null;
    }
    return killChild();
  };

  child.once('exit', () => {
    if (activeWorkbench && activeWorkbench.child === child) {
      activeWorkbench = null;
    }
  });

  const handle = {
    engine: 'arena-studio',
    url,
    host: WORKBENCH_HOST,
    port: boundPort,
    pid: child.pid,
    studioDir: studio.dir,
    serverEntry: studio.serverEntry,
    roomPath: targets.roomPath,
    projectDir: targets.projectDir,
    renderedDir: targets.renderedDir,
    workflowDir: targets.workflowDir,
    startedAt,
    close,
  };

  activeWorkbench = { ...handle, child };
  return handle;
}

// ============================================================================
// Batch Edit Handler for POST /api/edit
// ============================================================================

function applyWorkbenchOps(level, ops, catalog) {
  let lmCanvas = null;
  let lightmapModified = false;
  const results = [];

  const flushLightmapIfOpen = () => {
    if (lmCanvas) {
      level.lightMapPng = lmCanvas.toPngBuffer();
      lmCanvas = null;
    }
  };

  for (let i = 0; i < ops.length; i++) {
    const op = ops[i];
    if (!op || typeof op !== 'object') {
      throw Object.assign(new Error(`Operation #${i} must be an object`), { statusCode: 400 });
    }
    const type = String(op.op || op.type || '').trim();

    if (type === 'paint_lightmap_circle') {
      if (!lmCanvas) {
        lmCanvas = new LightMapCanvas(level.width, level.height, level.lightMapPng);
      }
      const x = Number(op.x);
      const y = Number(op.y);
      if (!Number.isFinite(x) || !Number.isFinite(y)) {
        throw Object.assign(new Error(`paint_lightmap_circle #${i} requires numeric x, y`), { statusCode: 400 });
      }
      const radius = Math.max(0.35, Math.min(30, Number(op.radius ?? 2.2)));
      const feather = Math.max(0, Math.min(12, Number(op.feather ?? 0.6)));
      const opacity = Math.max(0.05, Math.min(1, Number(op.opacity ?? 1)));
      const hasVal = op.value !== undefined && op.value !== null;
      const mode = op.mode || (hasVal ? (Number(op.value) >= 128 ? 'light' : 'shadow') : 'light');
      lmCanvas.drawEllipse({
        cx: x + 0.5,
        cy: y + 0.5,
        rx: radius,
        ry: radius,
        mode,
        value: hasVal ? Number(op.value) : undefined,
        feather,
        opacity,
      });
      lightmapModified = true;
      results.push({ index: i, op: type, ok: true });
      continue;
    }

    flushLightmapIfOpen();

    if (type === 'set_beam') {
      const layer = op.layer ?? 1;
      const remove = Boolean(op.remove);
      if (op.x1 !== undefined && op.y1 !== undefined && op.x2 !== undefined && op.y2 !== undefined) {
        const x1 = Math.trunc(op.x1);
        const y1 = Math.trunc(op.y1);
        const x2 = Math.trunc(op.x2);
        const y2 = Math.trunc(op.y2);
        if (x1 !== x2 && y1 !== y2) {
          throw Object.assign(new Error(`set_beam #${i} line must be horizontal or vertical`), { statusCode: 400 });
        }
        const obj = y1 === y2 ? OBJECT_TYPE.HORIZONTAL_BEAM : OBJECT_TYPE.VERTICAL_BEAM;
        const count = level.fillRect(x1, y1, x2, y2, {
          layers: [layer],
          geo: null,
          ...(remove ? { removeObjects: [obj] } : { addObjects: [obj] }),
        });
        results.push({ index: i, op: type, modifiedCells: count });
      } else {
        const x = Math.trunc(op.x);
        const y = Math.trunc(op.y);
        const dir = String(op.direction || op.beam || 'v').toLowerCase();
        const cell = level.getCell(layer, x, y);
        if (dir === 'clear' || dir === 'none') {
          cell.objects.delete(OBJECT_TYPE.VERTICAL_BEAM);
          cell.objects.delete(OBJECT_TYPE.HORIZONTAL_BEAM);
        } else {
          const targets = [];
          if (dir === 'v' || dir === 'vertical' || dir === 'both' || dir === 'cross') {
            targets.push(OBJECT_TYPE.VERTICAL_BEAM);
          }
          if (dir === 'h' || dir === 'horizontal' || dir === 'both' || dir === 'cross') {
            targets.push(OBJECT_TYPE.HORIZONTAL_BEAM);
          }
          if (targets.length === 0) targets.push(OBJECT_TYPE.VERTICAL_BEAM);
          for (const t of targets) {
            if (remove) cell.objects.delete(t);
            else cell.objects.add(t);
          }
        }
        results.push({ index: i, op: type, ok: true });
      }
      continue;
    }

    if (type === 'fill_rect') {
      const normalized = {
        ...op,
        op: 'fill_rect',
        layers: op.layers ?? (op.layer !== undefined ? [op.layer] : [1]),
      };
      const [res] = level.applyBatch([normalized], catalog);
      results.push({ ...res, index: i });
      continue;
    }

    if (type === 'set_cell') {
      // Allow safely skipping out-of-bounds paint strokes if op.clampOutOfBounds is set
      const x = Math.trunc(op.x);
      const y = Math.trunc(op.y);
      if (!level.isInBounds(x, y)) {
        if (op.ignoreOutOfBounds) {
          results.push({ index: i, op: type, skipped: true });
          continue;
        }
        throw Object.assign(new Error(`Coordinate (${x}, ${y}) is out of bounds (${level.width}x${level.height})`), { statusCode: 400 });
      }
      // Normalize layer check
      normalizeLayer(op.layer ?? 1);
      level.setCell({ ...op, x, y });
      results.push({ index: i, op: type, ok: true });
      continue;
    }

    const [res] = level.applyBatch([{ ...op, op: type }], catalog);
    results.push({ ...res, index: i });
  }

  flushLightmapIfOpen();
  return { results, lightmapModified };
}

// ============================================================================
// HTTP Helpers
// ============================================================================

function sendJson(res, statusCode, payload) {
  const body = Buffer.from(JSON.stringify(payload), 'utf8');
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': body.length,
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
  });
  res.end(body);
}

function sendBinary(res, statusCode, contentType, buf) {
  res.writeHead(statusCode, {
    'Content-Type': contentType,
    'Content-Length': buf.length,
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
  });
  res.end(buf);
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    req.on('data', (chunk) => {
      total += chunk.length;
      if (total > MAX_BODY_BYTES) {
        reject(Object.assign(new Error('Request body exceeds 10MB limit'), { statusCode: 413 }));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      const raw = Buffer.concat(chunks).toString('utf8').trim();
      if (!raw) {
        resolve({});
        return;
      }
      try {
        resolve(JSON.parse(raw));
      } catch (err) {
        reject(Object.assign(new Error(`Invalid JSON body: ${err.message}`), { statusCode: 400 }));
      }
    });
    req.on('error', reject);
  });
}

// ============================================================================
// Public Workbench Server API
// ============================================================================

function listenWithFallback(server, preferredPort) {
  const startPort = preferredPort === 0 ? 0 : Math.max(0, Math.trunc(Number(preferredPort) || 4173));
  const candidates = startPort === 0
    ? [0]
    : [...Array.from({ length: 12 }, (_, i) => startPort + i), 0];

  return new Promise((resolve, reject) => {
    let idx = 0;

    const tryNext = () => {
      const port = candidates[idx++];
      const onError = (err) => {
        server.removeListener('listening', onListening);
        if ((err.code === 'EADDRINUSE' || err.code === 'EACCES') && idx < candidates.length) {
          tryNext();
        } else {
          reject(err);
        }
      };
      const onListening = () => {
        server.removeListener('error', onError);
        const addr = server.address();
        resolve(addr.port);
      };
      server.once('error', onError);
      server.once('listening', onListening);
      server.listen(port, WORKBENCH_HOST);
    };

    tryNext();
  });
}

export async function startWorkbench(options = {}) {
  if (activeWorkbench && options.replace !== false) {
    await stopWorkbench();
  }

  const configOverrides = options.configOverrides || options.config || {};
  const config = resolveConfig(configOverrides);
  const targets = resolveTargets(options);

  const engineMode = String(options.engine || 'auto').toLowerCase();
  const studio = detectArenaStudio({ arenaStudioDir: options.arenaStudioDir });
  let fallbackReason = null;

  if (engineMode === 'arena-studio' || (engineMode === 'auto' && studio.ready)) {
    if (!studio.ready) {
      throw new Error(
        `Standalone Arena Studio at '${studio.dir}' is not built yet. ` +
        `Run 'npm --prefix apps/arena-studio run build' or launch with engine='fallback'.`
      );
    }
    try {
      return await startArenaStudioProcess(studio, targets, options);
    } catch (err) {
      if (engineMode === 'arena-studio') {
        throw err;
      }
      fallbackReason = err.message;
    }
  } else if (engineMode === 'auto') {
    fallbackReason = studio.exists
      ? 'apps/arena-studio is present but not built (missing dist/ server or client bundle)'
      : 'apps/arena-studio not found';
  }

  let catalog = null;
  try {
    catalog = new Catalog(configOverrides);
  } catch {
    catalog = null;
  }

  const ctx = {
    ...targets,
    config,
    configOverrides,
    catalog,
    hasCreatedPreEditSnapshot: false,
    lightmapVersion: 1,
    writeQueue: Promise.resolve(),
  };

  const enqueueWrite = (fn) => {
    const next = ctx.writeQueue.then(fn, fn);
    ctx.writeQueue = next.catch(() => {});
    return next;
  };

  const uiFiles = {
    '/': { file: path.join(__dirname, 'ui.html'), type: 'text/html; charset=utf-8' },
    '/index.html': { file: path.join(__dirname, 'ui.html'), type: 'text/html; charset=utf-8' },
    '/ui.css': { file: path.join(__dirname, 'ui.css'), type: 'text/css; charset=utf-8' },
    '/ui.js': { file: path.join(__dirname, 'ui.js'), type: 'application/javascript; charset=utf-8' },
  };

  const server = http.createServer(async (req, res) => {
    try {
      const method = (req.method || 'GET').toUpperCase();
      const parsedUrl = new URL(req.url || '/', `http://${WORKBENCH_HOST}`);
      const pathname = parsedUrl.pathname;

      // Static SPA assets
      if (method === 'GET' && pathname in uiFiles) {
        const asset = uiFiles[pathname];
        if (!fs.existsSync(asset.file)) {
          sendJson(res, 404, { ok: false, error: `UI asset not found: ${path.basename(asset.file)}` });
          return;
        }
        const buf = fs.readFileSync(asset.file);
        sendBinary(res, 200, asset.type, buf);
        return;
      }

      // Health check
      if (method === 'GET' && pathname === '/api/health') {
        sendJson(res, 200, {
          ok: true,
          engine: 'fallback',
          pid: process.pid,
          roomPath: ctx.roomPath,
          projectDir: ctx.projectDir,
        });
        return;
      }

      // GET /api/state
      if (method === 'GET' && pathname === '/api/state') {
        let level = null;
        let room = null;
        let lint = null;
        let playtest = null;
        let roomLoadError = null;

        if (ctx.roomPath && fs.existsSync(ctx.roomPath)) {
          try {
            level = loadLevel(ctx.roomPath, ctx.catalog);
            room = serializeRoomForClient(level, ctx.roomPath);
            lint = lintLevel(level, {
              filePath: ctx.roomPath,
              catalog: ctx.catalog,
            });
            playtest = await runPlaytestIfAvailable(level);
          } catch (err) {
            roomLoadError = err.message;
          }
        }

        const { list: screens } = scanRenderedScreens(ctx);
        const palettes = listAvailablePalettes(ctx.config);
        const pins = readPins(ctx.workflowDir);
        const uat = readUat(ctx.workflowDir);
        const snapshots = await listSnapshotsSafe(ctx.roomPath, { workflowDir: ctx.workflowDir });
        const bridge = await getBridgeExtras(ctx.configOverrides);

        sendJson(res, 200, {
          ok: true,
          engine: 'fallback',
          server: {
            host: WORKBENCH_HOST,
            port: server.address()?.port ?? null,
            pid: process.pid,
            roomPath: ctx.roomPath,
            projectDir: ctx.projectDir,
            renderedDir: ctx.renderedDir,
            workflowDir: ctx.workflowDir,
            lightmapVersion: ctx.lightmapVersion,
          },
          room,
          roomLoadError,
          lint,
          playtest,
          screens: screens.map((s) => ({
            file: s.file,
            width: s.width,
            height: s.height,
            bytes: s.bytes,
            screenIndex: s.screenIndex,
            isDrizzleScreen: s.isDrizzleScreen,
            isPreview: s.isPreview,
            isThumb: s.isThumb,
          })),
          palettes,
          pins,
          uat,
          snapshots,
          bridge,
        });
        return;
      }

      // POST /api/edit
      if (method === 'POST' && pathname === '/api/edit') {
        const body = await readJsonBody(req);
        if (!ctx.roomPath || !fs.existsSync(ctx.roomPath)) {
          sendJson(res, 400, { ok: false, error: 'No editable roomPath loaded in workbench.' });
          return;
        }
        const ops = Array.isArray(body.ops) ? body.ops : Array.isArray(body.operations) ? body.operations : null;
        if (!ops || ops.length === 0) {
          sendJson(res, 400, { ok: false, error: 'Request body must include non-empty ops array.' });
          return;
        }

        const result = await enqueueWrite(async () => {
          const createBackup = body.createBackupSnapshot !== false;
          let snapshot = null;
          if ((createBackup && !ctx.hasCreatedPreEditSnapshot) || body.forceSnapshot === true) {
            snapshot = await createSnapshotSafe(ctx.roomPath, {
              label: body.snapshotLabel || 'workbench-pre-edit',
              workflowDir: ctx.workflowDir,
            });
            ctx.hasCreatedPreEditSnapshot = true;
          }

          const level = loadLevel(ctx.roomPath, ctx.catalog);
          const { results, lightmapModified } = applyWorkbenchOps(level, ops, ctx.catalog);
          const saved = saveLevel(level, ctx.roomPath, ctx.catalog);
          if (lightmapModified) ctx.lightmapVersion++;

          const lint = lintLevel(level, {
            filePath: ctx.roomPath,
            catalog: ctx.catalog,
          });
          const playtest = await runPlaytestIfAvailable(level);
          const snapshots = await listSnapshotsSafe(ctx.roomPath, { workflowDir: ctx.workflowDir });

          return {
            ok: true,
            appliedCount: results.length,
            results,
            saved,
            lightmapModified,
            lightmapVersion: ctx.lightmapVersion,
            snapshotCreated: Boolean(snapshot),
            snapshot: snapshot ? (snapshot.meta ?? snapshot) : null,
            summary: level.inspect(),
            room: serializeRoomForClient(level, ctx.roomPath),
            lint,
            playtest,
            snapshots,
          };
        });

        sendJson(res, 200, result);
        return;
      }

      // POST /api/snapshot
      if (method === 'POST' && pathname === '/api/snapshot') {
        const body = await readJsonBody(req);
        if (!ctx.roomPath || !fs.existsSync(ctx.roomPath)) {
          sendJson(res, 400, { ok: false, error: 'No roomPath loaded to snapshot.' });
          return;
        }
        const snap = await enqueueWrite(() =>
          createSnapshotSafe(ctx.roomPath, {
            label: body.label || 'workbench-manual',
            workflowDir: ctx.workflowDir,
          })
        );
        const snapshots = await listSnapshotsSafe(ctx.roomPath, { workflowDir: ctx.workflowDir });
        sendJson(res, 200, { ok: true, snapshot: snap.meta ?? snap, snapshots });
        return;
      }

      // POST /api/pins
      if (method === 'POST' && pathname === '/api/pins') {
        const body = await readJsonBody(req);
        const result = await enqueueWrite(async () => {
          const pins = readPins(ctx.workflowDir);
          const action = String(
            body.action || (body.id || body.pinId ? 'update' : 'add')
          ).toLowerCase();
          const targetId = body.id ?? body.pinId ?? null;

          if (action === 'add' || action === 'create') {
            const x = Math.trunc(Number(body.x ?? 0));
            const y = Math.trunc(Number(body.y ?? 0));
            const layer = Math.max(1, Math.min(3, Math.trunc(Number(body.layer ?? 1)) || 1));
            const text = String(body.text ?? '').trim();
            if (!text) {
              throw Object.assign(new Error('Pin text is required'), { statusCode: 400 });
            }
            const pin = {
              id: body.id || `pin-${Date.now().toString(36)}-${crypto.randomBytes(2).toString('hex')}`,
              x,
              y,
              layer,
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

          if (!targetId) {
            throw Object.assign(new Error(`Pin id is required for action '${action}'`), { statusCode: 400 });
          }
          const idx = pins.findIndex((p) => String(p.id) === String(targetId));
          if (idx === -1) {
            throw Object.assign(new Error(`Pin '${targetId}' not found`), { statusCode: 404 });
          }

          if (action === 'delete' || action === 'remove') {
            const [removed] = pins.splice(idx, 1);
            writePins(ctx.workflowDir, pins);
            return { ok: true, action: 'delete', pin: removed, pins };
          }

          const pin = { ...pins[idx] };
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
          if (body.layer !== undefined) pin.layer = Math.max(1, Math.min(3, Math.trunc(Number(body.layer)) || 1));
          pin.updatedAt = new Date().toISOString();
          pins[idx] = pin;
          writePins(ctx.workflowDir, pins);
          return { ok: true, action, pin, pins };
        });

        sendJson(res, 200, result);
        return;
      }

      // POST /api/uat
      if (method === 'POST' && pathname === '/api/uat') {
        const body = await readJsonBody(req);
        const result = await enqueueWrite(async () => {
          const uat = readUat(ctx.workflowDir);
          const action = String(body.action || 'update').toLowerCase();

          if (action === 'reset') {
            for (const it of uat.items) {
              it.status = 'pending';
              it.checked = false;
              it.notes = '';
              it.updatedAt = new Date().toISOString();
            }
            const saved = writeUat(ctx.workflowDir, uat);
            return { ok: true, uat: saved };
          }

          if (action === 'add') {
            const title = String(body.title || '').trim();
            if (!title) throw Object.assign(new Error('UAT item title is required'), { statusCode: 400 });
            const item = {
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
            const saved = writeUat(ctx.workflowDir, uat);
            return { ok: true, item, uat: saved };
          }

          const itemId = body.itemId ?? body.id;
          if (!itemId) throw Object.assign(new Error('UAT item id is required'), { statusCode: 400 });
          const idx = uat.items.findIndex((it) => String(it.id) === String(itemId));
          if (idx === -1) throw Object.assign(new Error(`UAT item '${itemId}' not found`), { statusCode: 404 });

          if (action === 'delete') {
            uat.items.splice(idx, 1);
            const saved = writeUat(ctx.workflowDir, uat);
            return { ok: true, uat: saved };
          }

          const item = uat.items[idx];
          if (body.status && ['pending', 'pass', 'fail', 'blocked'].includes(body.status)) {
            item.status = body.status;
            item.checked = body.status === 'pass';
          } else if (typeof body.checked === 'boolean') {
            item.checked = body.checked;
            item.status = body.checked ? 'pass' : 'pending';
          } else if (action === 'toggle') {
            item.checked = !item.checked;
            item.status = item.checked ? 'pass' : 'pending';
          }
          if (body.notes !== undefined) item.notes = String(body.notes);
          item.updatedAt = new Date().toISOString();

          const saved = writeUat(ctx.workflowDir, uat);
          return { ok: true, item, uat: saved };
        });

        sendJson(res, 200, result);
        return;
      }

      // POST /api/render
      if (method === 'POST' && pathname === '/api/render') {
        const body = await readJsonBody(req);
        if (!ctx.roomPath || !fs.existsSync(ctx.roomPath)) {
          sendJson(res, 400, { ok: false, error: 'No roomPath loaded to render.' });
          return;
        }
        const renderResult = await renderWithDrizzle({
          levelPath: ctx.roomPath,
          outputDir: ctx.renderedDir,
          dataDir: ctx.configOverrides.dataDir ?? null,
          rainedConsoleExe: ctx.configOverrides.rainedConsoleExe ?? null,
          threads: body.threads ?? null,
          timeoutMs: body.timeoutMs ?? 120000,
        });
        const { list: screens } = scanRenderedScreens(ctx);
        sendJson(res, 200, {
          ok: true,
          elapsedMs: renderResult.elapsedMs,
          levelName: renderResult.levelName,
          outputTxt: renderResult.outputTxt,
          outputPngs: renderResult.outputPngs,
          screens: screens.map((s) => ({
            file: s.file,
            width: s.width,
            height: s.height,
            bytes: s.bytes,
            screenIndex: s.screenIndex,
            isDrizzleScreen: s.isDrizzleScreen,
            isPreview: s.isPreview,
            isThumb: s.isThumb,
          })),
        });
        return;
      }

      // POST /api/bridge/sync
      if (method === 'POST' && pathname === '/api/bridge/sync') {
        const body = await readJsonBody(req);
        const action = String(body.action || 'status').toLowerCase();

        if (action === 'status') {
          const bridge = await getBridgeExtras(ctx.configOverrides);
          sendJson(res, 200, { ok: true, bridge });
          return;
        }

        if (action === 'launch') {
          const mod = await tryImportModule('../bridge/client.js');
          if (mod && typeof mod.launchRainedGui === 'function') {
            const launched = mod.launchRainedGui(ctx.roomPath, ctx.configOverrides);
            sendJson(res, 200, { ok: true, action, result: launched });
            return;
          }
          sendJson(res, 200, {
            ok: false,
            connected: false,
            message: 'launchRainedGui is not available in this bridge client version. Launch Rained.exe manually with lua-bridge/rained_mcp_bridge.lua installed.',
          });
          return;
        }

        const status = getBridgeStatus(ctx.configOverrides);
        if (!status.connected) {
          sendJson(res, 200, {
            ok: false,
            connected: false,
            message: status.reason || 'Rained Live GUI bridge is not running. Start Rained.exe with lua-bridge/rained_mcp_bridge.lua in scripts/autoload/.',
            bridge: status,
          });
          return;
        }

        const bridgeOpts = ctx.configOverrides.bridgeDir ? { bridgeDir: ctx.configOverrides.bridgeDir } : {};
        let result;
        if (action === 'open') {
          if (!ctx.roomPath) throw Object.assign(new Error('No roomPath to open'), { statusCode: 400 });
          result = await sendBridgeCommand('open_level', { filePath: ctx.roomPath }, bridgeOpts);
        } else if (action === 'reload') {
          if (!ctx.roomPath) throw Object.assign(new Error('No roomPath to reload'), { statusCode: 400 });
          try {
            result = await sendBridgeCommand('reload_level', { filePath: ctx.roomPath }, bridgeOpts);
          } catch {
            result = await sendBridgeCommand('open_level', { filePath: ctx.roomPath }, bridgeOpts);
          }
        } else if (action === 'save') {
          result = await sendBridgeCommand('save_level', ctx.roomPath ? { path: ctx.roomPath } : {}, bridgeOpts);
        } else if (action === 'focus') {
          const x = Number(body.x ?? 0);
          const y = Number(body.y ?? 0);
          const layer = body.layer !== undefined ? Number(body.layer) : undefined;
          const zoom = body.zoom !== undefined ? Number(body.zoom) : undefined;
          try {
            result = await sendBridgeCommand('focus_cell', { x, y, layer, zoom }, bridgeOpts);
          } catch {
            result = await sendBridgeCommand('set_view', { viewX: x * 20, viewY: y * 20, viewZoom: zoom, workLayer: layer }, bridgeOpts);
          }
        } else if (action === 'summary') {
          result = await sendBridgeCommand('get_level_summary', {}, bridgeOpts);
        } else {
          throw Object.assign(new Error(`Unknown bridge sync action '${action}'`), { statusCode: 400 });
        }

        sendJson(res, 200, { ok: true, connected: true, action, result });
        return;
      }

      // GET /api/palette/:id
      if (method === 'GET' && pathname.startsWith('/api/palette/')) {
        let rawId;
        try {
          rawId = decodeURIComponent(pathname.slice('/api/palette/'.length));
        } catch {
          sendJson(res, 400, { ok: false, error: 'Malformed percent-encoding in palette id.' });
          return;
        }
        const decoded = decodePaletteJson(rawId, ctx.config);
        sendJson(res, 200, { ok: true, ...decoded });
        return;
      }

      // GET /api/screen?file=<name>
      if (method === 'GET' && pathname === '/api/screen') {
        const fileParam = parsedUrl.searchParams.get('file') || '';
        if (
          !fileParam ||
          fileParam.includes('..') ||
          fileParam.includes('/') ||
          fileParam.includes('\\') ||
          fileParam.includes('\0') ||
          path.basename(fileParam) !== fileParam ||
          !fileParam.toLowerCase().endsWith('.png')
        ) {
          sendJson(res, 400, { ok: false, error: 'Invalid screen file parameter.' });
          return;
        }
        const { byName } = scanRenderedScreens(ctx);
        const match = byName.get(fileParam);
        if (!match) {
          sendJson(res, 404, { ok: false, error: `Screen '${fileParam}' not found in allowed directories.` });
          return;
        }
        // Double-check strict directory confinement
        const resolvedFile = path.resolve(match.fullPath);
        const resolvedDir = path.resolve(match.dir);
        if (!resolvedFile.startsWith(resolvedDir + path.sep)) {
          sendJson(res, 403, { ok: false, error: 'Path confinement violation.' });
          return;
        }
        const buf = fs.readFileSync(resolvedFile);
        sendBinary(res, 200, 'image/png', buf);
        return;
      }

      // GET /api/lightmap
      if (method === 'GET' && pathname === '/api/lightmap') {
        if (!ctx.roomPath || !fs.existsSync(ctx.roomPath)) {
          sendJson(res, 404, { ok: false, error: 'No roomPath loaded.' });
          return;
        }
        const ext = path.extname(ctx.roomPath).toLowerCase();
        const baseName = path.basename(ctx.roomPath, ext);
        if (ext === '.txt') {
          const siblingPng = path.join(path.dirname(ctx.roomPath), `${baseName}.png`);
          if (fs.existsSync(siblingPng)) {
            sendBinary(res, 200, 'image/png', fs.readFileSync(siblingPng));
            return;
          }
        }
        const level = loadLevel(ctx.roomPath, ctx.catalog);
        const buf = level.lightMapPng || createDefaultLightMapPng(level.width, level.height);
        sendBinary(res, 200, 'image/png', buf);
        return;
      }

      sendJson(res, 404, { ok: false, error: `Not found: ${method} ${pathname}` });
    } catch (err) {
      const code = Number(err.statusCode) || 500;
      sendJson(res, code, { ok: false, error: err.message || String(err) });
    }
  });

  const preferredPort = options.port !== undefined && options.port !== null ? Number(options.port) : 4173;
  const boundPort = await listenWithFallback(server, preferredPort);
  const url = `http://${WORKBENCH_HOST}:${boundPort}`;
  const startedAt = new Date().toISOString();

  const close = () =>
    new Promise((resolve) => {
      if (activeWorkbench && activeWorkbench.server === server) {
        activeWorkbench = null;
      }
      if (typeof server.closeAllConnections === 'function') {
        try {
          server.closeAllConnections();
        } catch {
          // ignore
        }
      }
      server.close(() => resolve({ stopped: true }));
    });

  const handle = {
    engine: 'fallback',
    url,
    host: WORKBENCH_HOST,
    port: boundPort,
    pid: process.pid,
    roomPath: ctx.roomPath,
    projectDir: ctx.projectDir,
    renderedDir: ctx.renderedDir,
    workflowDir: ctx.workflowDir,
    arenaStudio: {
      exists: studio.exists,
      built: studio.built,
      hasClientBundle: studio.hasClientBundle,
      ready: studio.ready,
      dir: studio.dir,
      ...(fallbackReason ? { fallbackReason } : {}),
    },
    startedAt,
    close,
  };

  activeWorkbench = { ...handle, server };
  return handle;
}

export function getWorkbenchStatus() {
  if (!activeWorkbench) {
    return { running: false };
  }
  const { server: _s, child: _ch, close: _c, ...info } = activeWorkbench;
  return { running: true, ...info };
}

export async function stopWorkbench() {
  if (!activeWorkbench) {
    return { stopped: false, reason: 'not_running' };
  }
  const inst = activeWorkbench;
  activeWorkbench = null;
  return inst.close();
}
