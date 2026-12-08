#!/usr/bin/env node
/**
 * Rain World Creature Studio — Dual-Mode AI & Operator CLI (`creature-studio-cli.js`).
 *
 * Dual-Mode Architecture:
 *   1. Live Mode (default when `http://127.0.0.1:4176` is reachable):
 *      Routes all operations over HTTP to the live Creature Studio server so the
 *      user's open browser immediately reflects edits, sprites, builds, and UAT updates.
 *   2. Headless Mode (`--headless` or when no server is listening):
 *      Loads compiled `dist/server/app.js` (`createApp`) on an ephemeral `127.0.0.1:0`
 *      port, executes against the exact same Express routes & Zod schemas, and closes
 *      cleanly before exiting.
 *
 * Environment overrides (headless mode / isolated testing):
 *   CREATURE_STUDIO_URL
 *   CREATURE_STUDIO_DATA_DIR
 *   CREATURE_STUDIO_WORKSPACE_MODS_DIR
 *   CREATURE_STUDIO_DEPLOY_ROOT_DIR
 *   CREATURE_STUDIO_GAME_DIR
 */

import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath, pathToFileURL } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const APP_ROOT = path.resolve(__dirname, '..');
const DEFAULT_BASE_URL = 'http://127.0.0.1:4176';
const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

class CliUsageError extends Error {
  constructor(message) {
    super(message);
    this.name = 'CliUsageError';
    this.exitCode = 2;
  }
}

class CliApiError extends Error {
  constructor(message, status, details) {
    super(message);
    this.name = 'CliApiError';
    this.status = status;
    this.details = details;
    this.exitCode = 1;
  }
}

// ============================================================================
// CLI Argument Parser
// ============================================================================

const BOOLEAN_FLAGS = new Set([
  'compact',
  'json',
  'headless',
  'help',
  'h',
  'yes',
  'stdin',
  'replace',
  'save-source',
  'list-files',
  'auto-build',
  'errors-only',
  'on',
  'off',
  'normalize',
]);

const REPEATABLE_FLAGS = new Set(['set']);

function parseArgv(argv) {
  const positionals = [];
  const flags = {};
  const multiFlags = { set: [] };

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--') {
      positionals.push(...argv.slice(i + 1));
      break;
    }
    if (arg === '-h') {
      flags.help = true;
      continue;
    }
    if (arg.startsWith('--')) {
      const eq = arg.indexOf('=');
      if (eq !== -1) {
        const key = arg.slice(2, eq);
        const val = arg.slice(eq + 1);
        if (REPEATABLE_FLAGS.has(key)) {
          multiFlags[key].push(val);
        } else {
          flags[key] = val;
        }
        continue;
      }

      const key = arg.slice(2);
      if (BOOLEAN_FLAGS.has(key)) {
        flags[key] = true;
        continue;
      }

      const next = argv[i + 1];
      if (key === 'symmetrical') {
        if (next === 'true' || next === 'false' || next === '1' || next === '0') {
          flags[key] = next;
          i++;
        } else {
          flags[key] = 'true';
        }
        continue;
      }

      if (next !== undefined && !next.startsWith('--')) {
        if (REPEATABLE_FLAGS.has(key)) {
          multiFlags[key].push(next);
        } else {
          flags[key] = next;
        }
        i++;
      } else {
        flags[key] = true;
      }
      continue;
    }

    positionals.push(arg);
  }

  return { positionals, flags, multiFlags };
}

function getStr(flags, key) {
  const v = flags[key];
  return typeof v === 'string' ? v : undefined;
}

function requireStr(flags, key, label) {
  const v = getStr(flags, key);
  if (v === undefined || v.trim() === '') {
    throw new CliUsageError(`Missing required flag --${key}${label ? ` (${label})` : ''}.`);
  }
  return v.trim();
}

function getNum(flags, key) {
  const v = getStr(flags, key);
  if (v === undefined) return undefined;
  const n = Number(v);
  if (!Number.isFinite(n)) {
    throw new CliUsageError(`Flag --${key} must be a finite number (got "${v}").`);
  }
  return n;
}

function requireNum(flags, key) {
  const n = getNum(flags, key);
  if (n === undefined) {
    throw new CliUsageError(`Missing required numeric flag --${key}.`);
  }
  return n;
}

function getBool(flags, key, defaultValue = false) {
  const v = flags[key];
  if (v === undefined) return defaultValue;
  if (v === true) return true;
  if (typeof v === 'string') {
    const low = v.trim().toLowerCase();
    if (low === 'true' || low === '1' || low === 'yes') return true;
    if (low === 'false' || low === '0' || low === 'no') return false;
    throw new CliUsageError(`Flag --${key} must be true or false (got "${v}").`);
  }
  return Boolean(v);
}

// ============================================================================
// Dual-Mode Transport (Live HTTP vs Ephemeral Headless Express)
// ============================================================================

async function probeLiveServer(baseUrl) {
  try {
    const res = await fetch(`${baseUrl}/api/env`, {
      signal: AbortSignal.timeout(800),
    });
    if (!res.ok) return false;
    const data = await res.json();
    return Boolean(data && data.ok === true);
  } catch {
    return false;
  }
}

async function openTransport(flags) {
  const forceHeadless = Boolean(flags.headless);
  const rawUrl = (getStr(flags, 'url') || process.env.CREATURE_STUDIO_URL || DEFAULT_BASE_URL)
    .trim()
    .replace(/\/+$/, '');

  if (!forceHeadless) {
    const live = await probeLiveServer(rawUrl);
    if (live) {
      return {
        mode: 'live',
        baseUrl: rawUrl,
        close: async () => {},
      };
    }
  }

  const builtAppPath = path.join(APP_ROOT, 'dist', 'server', 'app.js');
  if (!fs.existsSync(builtAppPath)) {
    throw new Error(
      `Headless server bundle not found at ${builtAppPath}. Run: npm --prefix apps/creature-studio run build`,
    );
  }

  const mod = await import(pathToFileURL(builtAppPath).href);
  if (typeof mod.createApp !== 'function') {
    throw new Error(`Expected createApp() export in ${builtAppPath}.`);
  }

  const options = {};
  if (process.env.CREATURE_STUDIO_DATA_DIR) {
    options.dataDir = process.env.CREATURE_STUDIO_DATA_DIR;
  }
  if (process.env.CREATURE_STUDIO_WORKSPACE_MODS_DIR) {
    options.workspaceModsDir = process.env.CREATURE_STUDIO_WORKSPACE_MODS_DIR;
  }
  if (process.env.CREATURE_STUDIO_DEPLOY_ROOT_DIR) {
    options.deployRootDir = process.env.CREATURE_STUDIO_DEPLOY_ROOT_DIR;
  }
  if (process.env.CREATURE_STUDIO_GAME_DIR) {
    options.gameDir = process.env.CREATURE_STUDIO_GAME_DIR;
  }

  const app = mod.createApp(options);
  const server = http.createServer(app);
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      server.off('error', reject);
      resolve();
    });
  });

  const addr = server.address();
  const port = typeof addr === 'object' && addr ? addr.port : 0;

  return {
    mode: 'headless',
    baseUrl: `http://127.0.0.1:${port}`,
    close: async () => {
      await new Promise((resolve) => server.close(() => resolve()));
    },
  };
}

async function apiJson(transport, method, urlPath, body) {
  const res = await fetch(`${transport.baseUrl}${urlPath}`, {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });

  const text = await res.text();
  let parsed = null;
  if (text.length > 0) {
    try {
      parsed = JSON.parse(text);
    } catch {
      parsed = text;
    }
  }

  if (!res.ok) {
    const errMsg =
      (parsed && typeof parsed === 'object' && typeof parsed.error === 'string' && parsed.error) ||
      `HTTP ${res.status} ${res.statusText}`;
    throw new CliApiError(errMsg, res.status, parsed);
  }

  return parsed;
}

// ============================================================================
// Deep Merge, Dot-Path Patching & Relationship Presets
// ============================================================================

const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

function parseSmartValue(raw) {
  const trimmed = raw.trim();
  if (trimmed === 'true') return true;
  if (trimmed === 'false') return false;
  if (trimmed === 'null') return null;
  if (/^-?\d+(\.\d+)?$/.test(trimmed)) {
    const n = Number(trimmed);
    if (Number.isFinite(n)) return n;
  }
  if (
    (trimmed.startsWith('{') && trimmed.endsWith('}')) ||
    (trimmed.startsWith('[') && trimmed.endsWith(']')) ||
    (trimmed.startsWith('"') && trimmed.endsWith('"'))
  ) {
    try {
      return JSON.parse(trimmed);
    } catch {
      return raw;
    }
  }
  return raw;
}

function setDotPath(target, dotPath, value) {
  const parts = dotPath.split('.').map((p) => p.trim()).filter(Boolean);
  if (parts.length === 0) {
    throw new CliUsageError(`Invalid empty patch path "${dotPath}".`);
  }
  for (const part of parts) {
    if (FORBIDDEN_KEYS.has(part)) {
      throw new CliUsageError(`Forbidden patch key "${part}".`);
    }
  }

  let cur = target;
  for (let i = 0; i < parts.length - 1; i++) {
    const seg = parts[i];
    const nextSeg = parts[i + 1];
    const isNextIndex = /^\d+$/.test(nextSeg);
    if (Array.isArray(cur)) {
      const idx = Number.parseInt(seg, 10);
      if (!Number.isInteger(idx) || idx < 0) {
        throw new CliUsageError(`Expected numeric array index at "${seg}" in "${dotPath}".`);
      }
      if (cur[idx] === undefined || cur[idx] === null || typeof cur[idx] !== 'object') {
        cur[idx] = isNextIndex ? [] : {};
      }
      cur = cur[idx];
    } else {
      if (cur[seg] === undefined || cur[seg] === null || typeof cur[seg] !== 'object') {
        cur[seg] = isNextIndex ? [] : {};
      }
      cur = cur[seg];
    }
  }

  const last = parts[parts.length - 1];
  if (Array.isArray(cur)) {
    const idx = Number.parseInt(last, 10);
    if (!Number.isInteger(idx) || idx < 0) {
      throw new CliUsageError(`Expected numeric array index at "${last}" in "${dotPath}".`);
    }
    cur[idx] = value;
  } else {
    cur[last] = value;
  }
}

function deepMerge(base, patch) {
  if (patch === null || typeof patch !== 'object' || Array.isArray(patch)) {
    return structuredClone(patch);
  }
  const out =
    base && typeof base === 'object' && !Array.isArray(base) ? structuredClone(base) : {};
  for (const [k, v] of Object.entries(patch)) {
    if (FORBIDDEN_KEYS.has(k)) continue;
    if (v && typeof v === 'object' && !Array.isArray(v) && out[k] && typeof out[k] === 'object' && !Array.isArray(out[k])) {
      out[k] = deepMerge(out[k], v);
    } else {
      out[k] = structuredClone(v);
    }
  }
  return out;
}

const RELATIONSHIP_PRESETS = {
  'apex-predator': {
    outgoing: [
      { target: 'Slugcat', type: 'Eats', intensity: 1.0 },
      { target: 'LizardTemplate', type: 'Eats', intensity: 0.85 },
      { target: 'Scavenger', type: 'Eats', intensity: 0.9 },
      { target: 'LanternMouse', type: 'Eats', intensity: 0.7 },
      { target: 'DaddyLongLegs', type: 'Afraid', intensity: 0.75 },
    ],
    incoming: [
      { target: 'LizardTemplate', type: 'Afraid', intensity: 0.85 },
      { target: 'Scavenger', type: 'Afraid', intensity: 0.9 },
      { target: 'LanternMouse', type: 'Afraid', intensity: 1.0 },
      { target: 'Vulture', type: 'Attacks', intensity: 0.6 },
    ],
  },
  'skittish-prey': {
    outgoing: [
      { target: 'Fly', type: 'Eats', intensity: 0.85 },
      { target: 'LizardTemplate', type: 'Afraid', intensity: 0.95 },
      { target: 'Vulture', type: 'Afraid', intensity: 1.0 },
      { target: 'BigSpider', type: 'Afraid', intensity: 0.9 },
      { target: 'Scavenger', type: 'Uncomfortable', intensity: 0.5 },
      { target: 'Slugcat', type: 'Afraid', intensity: 0.6 },
    ],
    incoming: [
      { target: 'LizardTemplate', type: 'Eats', intensity: 0.9 },
      { target: 'Vulture', type: 'Eats', intensity: 0.8 },
      { target: 'BigSpider', type: 'Eats', intensity: 0.85 },
    ],
  },
  'territorial-pack': {
    outgoing: [
      { target: 'YellowLizard', type: 'Pack', intensity: 0.85 },
      { target: 'Slugcat', type: 'Attacks', intensity: 0.8 },
      { target: 'Scavenger', type: 'Antagonizes', intensity: 0.75 },
      { target: 'CicadaA', type: 'Eats', intensity: 0.7 },
      { target: 'Vulture', type: 'Afraid', intensity: 0.8 },
    ],
    incoming: [
      { target: 'YellowLizard', type: 'Pack', intensity: 0.85 },
      { target: 'Vulture', type: 'Eats', intensity: 0.75 },
      { target: 'RedLizard', type: 'Attacks', intensity: 0.85 },
    ],
  },
  'passive-grazer': {
    outgoing: [
      { target: 'Slugcat', type: 'PlaysWith', intensity: 0.65 },
      { target: 'LanternMouse', type: 'PlaysWith', intensity: 0.5 },
      { target: 'CicadaA', type: 'Ignores', intensity: 0.0 },
      { target: 'LizardTemplate', type: 'Afraid', intensity: 0.85 },
      { target: 'Vulture', type: 'Afraid', intensity: 0.95 },
    ],
    incoming: [
      { target: 'LizardTemplate', type: 'Eats', intensity: 0.65 },
      { target: 'Scavenger', type: 'Ignores', intensity: 0.0 },
    ],
  },
  'scavenger-ally': {
    outgoing: [
      { target: 'Scavenger', type: 'Pack', intensity: 0.8 },
      { target: 'Slugcat', type: 'SocialDependent', intensity: 0.9 },
      { target: 'LizardTemplate', type: 'Attacks', intensity: 0.75 },
      { target: 'Overseer', type: 'PlaysWith', intensity: 0.5 },
      { target: 'Vulture', type: 'Afraid', intensity: 0.85 },
    ],
    incoming: [
      { target: 'Scavenger', type: 'Pack', intensity: 0.8 },
      { target: 'LizardTemplate', type: 'Eats', intensity: 0.8 },
      { target: 'ScavengerElite', type: 'Pack', intensity: 0.7 },
    ],
  },
};

// ============================================================================
// Pure-Node Pixel-Art Sandbox Icon Rasterizer (`sprite <id> gen-icon`)
// ============================================================================

const CRC_TABLE = new Uint32Array(256);
for (let n = 0; n < 256; n++) {
  let c = n;
  for (let k = 0; k < 8; k++) c = (c & 1) ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  CRC_TABLE[n] = c >>> 0;
}

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crcBuf]);
}

function encodeRgbaPng(width, height, rgba) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  const stride = 1 + width * 4;
  const raw = Buffer.alloc(height * stride);
  for (let y = 0; y < height; y++) {
    raw[y * stride] = 0;
    rgba.copy(raw, y * stride + 1, y * width * 4, (y + 1) * width * 4);
  }
  const idat = zlib.deflateSync(raw, { level: 9 });
  return Buffer.concat([
    PNG_SIGNATURE,
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', idat),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

function hexToRgb(hex, fallback) {
  const m = /^#([0-9a-fA-F]{6})/.exec(String(hex || ''));
  if (!m) return fallback;
  const n = Number.parseInt(m[1], 16);
  return [(n >> 16) & 0xff, (n >> 8) & 0xff, n & 0xff];
}

function rasterizeSilhouetteIconPng(project, size) {
  const chunks = project.anatomy?.bodyChunks || [];
  const appendages = project.anatomy?.appendages || [];
  const palette = project.anatomy?.palette || {};

  const accentRgb = hexToRgb(palette.accentColor, [34, 229, 208]);
  const eyeRgb = hexToRgb(palette.eyeColor, [255, 183, 3]);
  const baseIconRgb = [
    Math.min(255, Math.round(accentRgb[0] * 0.25 + 240 * 0.75)),
    Math.min(255, Math.round(accentRgb[1] * 0.25 + 245 * 0.75)),
    Math.min(255, Math.round(accentRgb[2] * 0.25 + 248 * 0.75)),
  ];

  // Build world-space primitives (circles + tapered segments)
  const chunkMap = new Map(chunks.map((c) => [c.id, c]));
  const circles = [];
  const segments = [];

  for (const c of chunks) {
    circles.push({ x: c.x, y: c.y, r: Math.max(2, c.radius), role: c.role });
  }

  const pushAppendage = (anchor, app, angleDeg) => {
    const rad = (angleDeg * Math.PI) / 180;
    const segs = Math.max(1, app.segments || 3);
    const segLen = (app.length || 20) / segs;
    let cx = anchor.x;
    let cy = anchor.y;
    for (let i = 0; i < segs; i++) {
      const t = i / segs;
      const nx = cx + Math.cos(rad) * segLen;
      const ny = cy + Math.sin(rad) * segLen;
      const w = Math.max(1.5, (app.width || 6) * (app.type === 'wing' || app.type === 'fin' ? Math.sin(((i + 0.5) / segs) * Math.PI) * 0.9 + 0.2 : 1 - t * 0.65));
      segments.push({ ax: cx, ay: cy, bx: nx, by: ny, r: w * 0.55, type: app.type });
      cx = nx;
      cy = ny;
    }
  };

  for (const app of appendages) {
    const anchor = chunkMap.get(app.anchorChunkId);
    if (!anchor) continue;
    pushAppendage(anchor, app, app.angle);
    if (app.symmetrical) {
      pushAppendage(anchor, app, -app.angle);
    }
  }

  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const c of circles) {
    minX = Math.min(minX, c.x - c.r);
    maxX = Math.max(maxX, c.x + c.r);
    minY = Math.min(minY, c.y - c.r);
    maxY = Math.max(maxY, c.y + c.r);
  }
  for (const s of segments) {
    minX = Math.min(minX, s.ax - s.r, s.bx - s.r);
    maxX = Math.max(maxX, s.ax + s.r, s.bx + s.r);
    minY = Math.min(minY, s.ay - s.r, s.by - s.r);
    maxY = Math.max(maxY, s.ay + s.r, s.by + s.r);
  }
  if (!Number.isFinite(minX)) {
    minX = -16; maxX = 16; minY = -16; maxY = 16;
  }

  const span = Math.max(12, maxX - minX, maxY - minY);
  const cxW = (minX + maxX) * 0.5;
  const cyW = (minY + maxY) * 0.5;
  const pad = Math.max(2, Math.round(size * 0.08));
  const scale = (size - pad * 2) / span;

  const rgba = Buffer.alloc(size * size * 4);
  const setPx = (x, y, rgb, a = 255) => {
    if (x < 0 || y < 0 || x >= size || y >= size) return;
    const idx = (y * size + x) * 4;
    rgba[idx] = rgb[0];
    rgba[idx + 1] = rgb[1];
    rgba[idx + 2] = rgb[2];
    rgba[idx + 3] = a;
  };

  const distSeg = (px, py, ax, ay, bx, by) => {
    const vx = bx - ax;
    const vy = by - ay;
    const l2 = vx * vx + vy * vy;
    const t = l2 > 0 ? Math.max(0, Math.min(1, ((px - ax) * vx + (py - ay) * vy) / l2)) : 0;
    return Math.hypot(px - (ax + vx * t), py - (ay + vy * t));
  };

  for (let py = 0; py < size; py++) {
    for (let px = 0; px < size; px++) {
      const wx = cxW + (px + 0.5 - size / 2) / scale;
      const wy = cyW + (py + 0.5 - size / 2) / scale;

      let hitBody = false;
      let hitAccent = false;
      let hitEye = false;

      for (const s of segments) {
        const d = distSeg(wx, wy, s.ax, s.ay, s.bx, s.by);
        if (d <= s.r) {
          hitBody = true;
          if (s.type === 'wing' || s.type === 'fin' || s.type === 'spike') {
            if (d <= s.r * 0.45) hitAccent = true;
          }
        }
      }

      for (const c of circles) {
        const d = Math.hypot(wx - c.x, wy - c.y);
        if (d <= c.r) {
          hitBody = true;
          if (c.role === 'core' && d <= c.r * 0.65) hitEye = true;
          if (c.role === 'torso' && d <= c.r * 0.45) hitAccent = true;
        }
        if (c.role === 'head') {
          const ex = c.x + c.r * 0.3;
          const ey = c.y - c.r * 0.15;
          if (Math.hypot(wx - ex, wy - ey) <= Math.max(1.2 / scale, c.r * 0.24)) {
            hitEye = true;
          }
        }
      }

      if (hitEye) {
        setPx(px, py, eyeRgb, 255);
      } else if (hitAccent) {
        setPx(px, py, accentRgb, 255);
      } else if (hitBody) {
        setPx(px, py, baseIconRgb, 255);
      }
    }
  }

  return encodeRgbaPng(size, size, rgba);
}

// ============================================================================
// Compact & Human Formatters
// ============================================================================

function stripSpriteBlobs(sprites) {
  if (!sprites) return null;
  const icon = sprites.sandboxIcon || {};
  const atlas = sprites.bodyAtlas || {};
  return {
    sandboxIcon: {
      width: icon.width,
      height: icon.height,
      fileName: icon.fileName || null,
      hasDataUrl: Boolean(icon.dataUrl),
      pixelCount: Array.isArray(icon.pixels) ? icon.pixels.length : 0,
    },
    bodyAtlas: {
      enabled: Boolean(atlas.enabled),
      elementName: atlas.elementName || null,
      width: atlas.width,
      height: atlas.height,
      fileName: atlas.fileName || null,
      hasDataUrl: Boolean(atlas.dataUrl),
    },
  };
}

function emitOutput(data, { json, compact, humanFormatter }) {
  if (json) {
    console.log(compact ? JSON.stringify(data) : JSON.stringify(data, null, 2));
    return;
  }
  if (typeof humanFormatter === 'function') {
    const out = humanFormatter(data, compact);
    if (out !== undefined && out !== null) {
      console.log(out);
    }
    return;
  }
  console.log(compact ? JSON.stringify(data) : JSON.stringify(data, null, 2));
}

function getHelpText() {
  return `Rain World Creature Studio CLI (dual-mode: live 127.0.0.1:4176 + headless fallback)

Usage:
  node apps/creature-studio/bin/creature-studio-cli.js <command> [args] [flags]

Global Flags:
  --compact         Ultra-terse AI/token-friendly output
  --json            Strict JSON output on stdout
  --url <baseUrl>   Override server URL (default: http://127.0.0.1:4176)
  --headless        Force offline in-process server (never probes live port)
  --help, -h        Show this help

Commands:
  status
  list
  inspect <id> [--section anatomy|stats|relationships|ai|sandbox|sprites|all]
  create --name <name> --tier <cwt-variant|fisobs-creature|fisobs-item> [--mod-id <id>] [--blueprint <id>] [--base <CreatureType>] [--author <name>] [--desc <text>]
  duplicate <id> [--name <name>] [--mod-id <id>]
  delete <id> --yes
  patch <id> (--set path=value ... | --file <patch.json> | --stdin)
  anatomy <id> <add-chunk|update-chunk|remove-chunk|add-link|remove-link|add-appendage|remove-appendage|set-palette> [...]
  relations <id> <list|set|remove|preset> [...]
  sprite <id> <list|upload|gen-icon> [...]
  sfx <id> <list|synth|set|upload> [...]
  ppu <id> [--normalize]
  lock <id> --on|--off
  generate <id> [--save-source] [--list-files] [--file <relPath>]
  build <id>
  deploy <id> [--auto-build] --yes
  logs [--mod-id <id>] [--errors-only] [--tail <n>]
  uat <id> <show|set|reset> [...]
  assets <palettes|rooms>`;
}

// ============================================================================
// Subcommand Handlers
// ============================================================================

async function handleStatus(transport, opts) {
  const [env, projects, palettesRes, roomsRes] = await Promise.all([
    apiJson(transport, 'GET', '/api/env'),
    apiJson(transport, 'GET', '/api/projects'),
    apiJson(transport, 'GET', '/api/palettes').catch(() => ({ palettes: [] })),
    apiJson(transport, 'GET', '/api/preview-rooms').catch(() => ({ rooms: [] })),
  ]);

  const missingDlls = (env.dlls || []).filter((d) => !d.exists).map((d) => d.name);
  const data = {
    ok: true,
    mode: transport.mode,
    url: transport.baseUrl,
    targetGameVersion: env.targetGameVersion,
    dotnet: env.dotnetAvailable ? env.dotnetVersion : null,
    fisobs: Boolean(env.fisobsAvailable),
    missingDlls,
    paletteCount: (palettesRes.palettes || []).length || env.paletteCount || 0,
    previewRoomCount: (roomsRes.rooms || []).length,
    projectCount: projects.length,
    projects: projects.map((p) => ({
      id: p.id,
      modId: p.modId,
      tier: p.tier,
      name: p.name,
      chunks: p.bodyChunkCount,
      customSourceLock: Boolean(p.customSourceLock),
    })),
  };

  emitOutput(data, {
    ...opts,
    humanFormatter: (d, compact) => {
      if (compact) {
        const projList = d.projects
          .map((p) => `${p.id}(${p.tier})${p.customSourceLock ? '[LOCKED]' : ''}`)
          .join(', ');
        return `mode=${d.mode} rw=${d.targetGameVersion} dotnet=${d.dotnet || 'missing'} fisobs=${d.fisobs ? 'ok' : 'missing'} missingDlls=${d.missingDlls.length} palettes=${d.paletteCount} rooms=${d.previewRoomCount} projects[${d.projectCount}]=[${projList}]`;
      }
      const lines = [
        `Creature Studio [${d.mode}] @ ${d.url}`,
        `  Rain World: v${d.targetGameVersion} | .NET SDK: ${d.dotnet || 'NOT FOUND'} | Fisobs v5.1.1: ${d.fisobs ? 'detected' : 'missing'}`,
        `  Missing DLLs: ${d.missingDlls.length === 0 ? 'none' : d.missingDlls.join(', ')}`,
        `  Assets: ${d.paletteCount} palettes, ${d.previewRoomCount} preview rooms`,
        `  Projects (${d.projectCount}):`,
        ...d.projects.map(
          (p) =>
            `    - ${p.id} | ${p.tier}${p.customSourceLock ? ' [LOCKED]' : ''} | modId=${p.modId} | "${p.name}" (${p.chunks} chunks)`,
        ),
      ];
      return lines.join('\n');
    },
  });
}

async function handleList(transport, opts) {
  const summaries = await apiJson(transport, 'GET', '/api/projects');
  const fullProjects = await Promise.all(
    summaries.map((s) =>
      apiJson(transport, 'GET', `/api/projects/${encodeURIComponent(s.id)}`).catch(() => null),
    ),
  );

  const items = summaries.map((s, idx) => {
    const full = fullProjects[idx];
    const relOut = full?.fisobsCreature?.relationships?.outgoing?.length ?? 0;
    const relIn = full?.fisobsCreature?.relationships?.incoming?.length ?? 0;
    return {
      id: s.id,
      modId: s.modId,
      tier: s.tier,
      name: s.name,
      chunks: s.bodyChunkCount,
      relations: relOut + relIn,
      customSourceLock: Boolean(s.customSourceLock),
      updatedAt: s.updatedAt,
    };
  });

  emitOutput(
    { mode: transport.mode, count: items.length, projects: items },
    {
      ...opts,
      humanFormatter: (d, compact) => {
        if (d.projects.length === 0) return 'No projects found.';
        if (compact) {
          return d.projects
            .map(
              (p) =>
                `${p.id}\t${p.modId}\t${p.tier}${p.customSourceLock ? '[LOCKED]' : ''}\t"${p.name}"\tchunks=${p.chunks}\trels=${p.relations}`,
            )
            .join('\n');
        }
        return [
          `Projects (${d.count}) [${d.mode}]:`,
          ...d.projects.map(
            (p) =>
              `  ${p.id} | ${p.tier}${p.customSourceLock ? ' [LOCKED]' : ''} | modId=${p.modId} | "${p.name}" | chunks=${p.chunks} rels=${p.relations} | ${p.updatedAt}`,
          ),
        ].join('\n');
      },
    },
  );
}

async function handleInspect(transport, positionals, flags, opts) {
  const id = positionals[1];
  if (!id) throw new CliUsageError('Usage: inspect <id> [--section anatomy|stats|relationships|ai|sandbox|sprites|all]');
  const section = (getStr(flags, 'section') || 'all').toLowerCase();
  const validSections = new Set(['anatomy', 'stats', 'relationships', 'ai', 'sandbox', 'sprites', 'all']);
  if (!validSections.has(section)) {
    throw new CliUsageError(`Invalid --section "${section}". Expected: anatomy|stats|relationships|ai|sandbox|sprites|all.`);
  }

  const p = await apiJson(transport, 'GET', `/api/projects/${encodeURIComponent(id)}`);

  const meta = {
    id: p.id,
    modId: p.modId,
    namespace: p.namespace,
    name: p.name,
    author: p.author,
    version: p.version,
    tier: p.tier,
    customSourceLock: Boolean(p.customSourceLock),
    requirements: p.requirements,
    updatedAt: p.updatedAt,
  };

  const anatomyView = {
    bodyChunks: p.anatomy.bodyChunks,
    chunkConnections: p.anatomy.chunkConnections,
    appendages: p.anatomy.appendages,
    palette: p.anatomy.palette,
  };

  const statsView =
    p.tier === 'cwt-variant'
      ? p.cwtVariant
      : p.tier === 'fisobs-creature'
        ? {
            critobId: p.fisobsCreature.critobId,
            creatureDisplayName: p.fisobsCreature.creatureDisplayName,
            ancestorTemplate: p.fisobsCreature.ancestorTemplate,
            preBakedPathingMode: p.fisobsCreature.preBakedPathingMode,
            shelterDanger: p.fisobsCreature.shelterDanger,
            grabability: p.fisobsCreature.grabability,
            corpseIsEdible: p.fisobsCreature.corpseIsEdible,
            waterRelationship: p.fisobsCreature.waterRelationship,
            worldFileAliases: p.fisobsCreature.worldFileAliases,
            creatureFormula: p.fisobsCreature.creatureFormula,
            movementResistances: p.fisobsCreature.movementResistances,
          }
        : {
            ...p.fisobsItem,
            sandboxUnlock: undefined,
          };

  const relView = p.fisobsCreature.relationships;
  const aiView = p.fisobsCreature.aiConfig;
  const sandboxView =
    p.tier === 'fisobs-item' ? p.fisobsItem.sandboxUnlock : p.fisobsCreature.sandboxUnlock;
  const spritesView = stripSpriteBlobs(p.anatomy.sprites);

  const payload = { mode: transport.mode, meta };
  if (section === 'all' || section === 'anatomy') payload.anatomy = anatomyView;
  if (section === 'all' || section === 'stats') payload.stats = statsView;
  if (section === 'all' || section === 'relationships') payload.relationships = relView;
  if (section === 'all' || section === 'ai') payload.ai = aiView;
  if (section === 'all' || section === 'sandbox') payload.sandbox = sandboxView;
  if (section === 'all' || section === 'sprites') payload.sprites = spritesView;

  emitOutput(payload, {
    ...opts,
    humanFormatter: (d, compact) => {
      const lines = [
        `${d.meta.name} (${d.meta.id}) | tier=${d.meta.tier} | modId=${d.meta.modId} | ns=${d.meta.namespace} | reqs=[${d.meta.requirements.join(',')}]`,
      ];
      if (d.anatomy) {
        const ch = d.anatomy.bodyChunks
          .map((c) => `${c.id}(${c.role}@${c.x},${c.y} r=${c.radius} m=${c.mass})`)
          .join(' ');
        const ap = d.anatomy.appendages
          .map((a) => `${a.id}:${a.type}@${a.anchorChunkId}[${a.segments}s len=${a.length} w=${a.width} ang=${a.angle}${a.symmetrical ? ' sym' : ''}]`)
          .join(' ');
        const pal = d.anatomy.palette;
        lines.push(`  Anatomy: chunks(${d.anatomy.bodyChunks.length}): ${ch}`);
        lines.push(`  Links(${d.anatomy.chunkConnections.length}): ${d.anatomy.chunkConnections.map((l) => `${l.fromId}->${l.toId}(${l.type},${l.distance})`).join(' ')}`);
        lines.push(`  Appendages(${d.anatomy.appendages.length}): ${ap || 'none'}`);
        lines.push(`  Palette: body=${pal.bodyColor} accent=${pal.accentColor} eye=${pal.eyeColor} effect=${pal.effectColor} pattern=${pal.pattern} roomPal=${pal.previewPaletteIndex}`);
      }
      if (d.stats) {
        if (d.meta.tier === 'fisobs-creature') {
          const f = d.stats.creatureFormula;
          lines.push(
            `  Critob: id=${d.stats.critobId} ancestor=${d.stats.ancestorTemplate} danger=${d.stats.shelterDanger} grab=${d.stats.grabability} dmgRes=${f.damageResist} stunRes=${f.stunResist} vis=${f.visualRadius} meat=${f.meatPoints} fly=${f.canFly} size=${f.bodySize}`,
          );
        } else if (d.meta.tier === 'cwt-variant') {
          lines.push(
            `  CWT: base=${d.stats.baseCreatureType} variant=${d.stats.variantName} tag={${d.stats.spawnTag}:1} region=${d.stats.targetRegion || '*'} chance=${d.stats.spawnChance} scale=${d.stats.sizeScale} spd=${d.stats.speedMultiplier} hp=${d.stats.healthMultiplier}`,
          );
        } else {
          lines.push(
            `  Fisob Item: id=${d.stats.fisobId} cat=${d.stats.itemCategory} mass=${d.stats.mass} r=${d.stats.radius} dmg=${d.stats.damage} stun=${d.stats.stunBonus} edible=${d.stats.edible} glow=${d.stats.glowing} exp=${d.stats.explosive}`,
          );
        }
      }
      if (d.relationships) {
        const outS = d.relationships.outgoing.map((r) => `${r.type}:${r.target}(${r.intensity})`).join(', ');
        const inS = d.relationships.incoming.map((r) => `${r.target}:${r.type}(${r.intensity})`).join(', ');
        lines.push(`  Relations Out(${d.relationships.outgoing.length}): ${outS || 'none'}`);
        lines.push(`  Relations In(${d.relationships.incoming.length}): ${inS || 'none'}`);
      }
      if (d.ai) {
        const activeTrackers = Object.entries(d.ai.trackers)
          .filter(([, cfg]) => cfg.enabled)
          .map(([k]) => k);
        lines.push(
          `  AI: pather=${d.ai.patherType} ripple=${d.ai.watcherRippleCompat} pathGuard=${d.ai.roomPreparerPathingGuard} trackers=[${activeTrackers.join(',')}]`,
        );
      }
      if (d.sandbox) {
        lines.push(
          `  Sandbox: enabled=${d.sandbox.enabled} unlock=${d.sandbox.unlockId} killScore=${d.sandbox.killScore} parent=${d.sandbox.parentUnlockId || 'none'} spawner="${d.sandbox.worldSpawnerLine}"`,
        );
      }
      if (d.sprites) {
        const ic = d.sprites.sandboxIcon;
        const at = d.sprites.bodyAtlas;
        lines.push(
          `  Sprites: icon=${ic.fileName || '(none)'}(${ic.width}x${ic.height}) atlas=${at.enabled ? `${at.fileName || at.elementName}(${at.width}x${at.height})` : 'disabled'}`,
        );
      }
      return compact ? lines.map((l) => l.trim()).join(' | ') : lines.join('\n');
    },
  });
}

async function handleCreate(transport, flags, opts) {
  const name = requireStr(flags, 'name', 'project display name');
  const tier = requireStr(flags, 'tier', 'cwt-variant|fisobs-creature|fisobs-item');
  if (!['cwt-variant', 'fisobs-creature', 'fisobs-item'].includes(tier)) {
    throw new CliUsageError(`Invalid --tier "${tier}". Expected cwt-variant, fisobs-creature, or fisobs-item.`);
  }

  const input = {
    name,
    tier,
    ...(getStr(flags, 'mod-id') ? { modId: getStr(flags, 'mod-id') } : {}),
    ...(getStr(flags, 'blueprint') ? { blueprintId: getStr(flags, 'blueprint') } : {}),
    ...(getStr(flags, 'author') ? { author: getStr(flags, 'author') } : {}),
    ...(getStr(flags, 'desc') ? { description: getStr(flags, 'desc') } : {}),
  };

  let created = await apiJson(transport, 'POST', '/api/projects', input);

  const baseCreature = getStr(flags, 'base');
  if (baseCreature) {
    if (tier === 'cwt-variant') {
      created.cwtVariant.baseCreatureType = baseCreature;
    } else if (tier === 'fisobs-creature') {
      created.fisobsCreature.ancestorTemplate = baseCreature;
      created.fisobsCreature.preBakedPathingAncestor = baseCreature;
    }
    created = await apiJson(
      transport,
      'PUT',
      `/api/projects/${encodeURIComponent(created.id)}`,
      created,
    );
  }

  emitOutput(
    { ok: true, mode: transport.mode, id: created.id, modId: created.modId, tier: created.tier, name: created.name, project: created },
    {
      ...opts,
      humanFormatter: (d, compact) =>
        compact
          ? `created id=${d.id} modId=${d.modId} tier=${d.tier} name="${d.name}"`
          : `Created project "${d.name}"\n  id: ${d.id}\n  modId: ${d.modId}\n  tier: ${d.tier}\n  namespace: ${d.project.namespace}`,
    },
  );
}

async function handleDuplicate(transport, positionals, flags, opts) {
  const id = positionals[1];
  if (!id) throw new CliUsageError('Usage: duplicate <id> [--name <name>] [--mod-id <id>]');

  let copy = await apiJson(transport, 'POST', `/api/projects/${encodeURIComponent(id)}/duplicate`, {});
  const newName = getStr(flags, 'name');
  const newModId = getStr(flags, 'mod-id');
  if (newName || newModId) {
    if (newName) copy.name = newName;
    if (newModId) copy.modId = newModId;
    copy = await apiJson(transport, 'PUT', `/api/projects/${encodeURIComponent(copy.id)}`, copy);
  }

  emitOutput(
    { ok: true, mode: transport.mode, sourceId: id, id: copy.id, modId: copy.modId, name: copy.name, tier: copy.tier },
    {
      ...opts,
      humanFormatter: (d, compact) =>
        compact
          ? `duplicated ${d.sourceId} -> id=${d.id} modId=${d.modId} name="${d.name}"`
          : `Duplicated "${d.sourceId}" -> "${d.name}" (id=${d.id}, modId=${d.modId})`,
    },
  );
}

async function handleDelete(transport, positionals, flags, opts) {
  const id = positionals[1];
  if (!id) throw new CliUsageError('Usage: delete <id> --yes');
  if (!getBool(flags, 'yes', false)) {
    throw new CliUsageError(
      `Refusing to delete project "${id}" without --yes confirmation flag.`,
    );
  }

  const res = await apiJson(transport, 'DELETE', `/api/projects/${encodeURIComponent(id)}`);
  emitOutput(
    { ok: true, mode: transport.mode, deleted: id, response: res },
    {
      ...opts,
      humanFormatter: (d) => `Deleted project "${d.deleted}".`,
    },
  );
}

async function readStdinText() {
  const chunks = [];
  for await (const chunk of process.stdin) {
    chunks.push(Buffer.from(chunk));
  }
  return Buffer.concat(chunks).toString('utf8');
}

async function handlePatch(transport, positionals, flags, multiFlags, opts) {
  const id = positionals[1];
  if (!id) throw new CliUsageError('Usage: patch <id> (--set path=value ... | --file <patch.json> | --stdin)');

  const setArgs = multiFlags.set || [];
  const filePath = getStr(flags, 'file');
  const useStdin = getBool(flags, 'stdin', false);

  if (setArgs.length === 0 && !filePath && !useStdin) {
    throw new CliUsageError('patch requires at least one of --set path=value, --file <patch.json>, or --stdin.');
  }

  let project = await apiJson(transport, 'GET', `/api/projects/${encodeURIComponent(id)}`);
  const updatedFields = [];

  if (filePath) {
    const raw = fs.readFileSync(path.resolve(filePath), 'utf8');
    const patchObj = JSON.parse(raw);
    project = deepMerge(project, patchObj);
    updatedFields.push(...Object.keys(patchObj));
  }

  if (useStdin) {
    const raw = await readStdinText();
    const patchObj = JSON.parse(raw);
    project = deepMerge(project, patchObj);
    updatedFields.push(...Object.keys(patchObj));
  }

  for (const expr of setArgs) {
    const eq = expr.indexOf('=');
    if (eq <= 0) {
      throw new CliUsageError(`Invalid --set expression "${expr}". Expected path=value.`);
    }
    const dotPath = expr.slice(0, eq).trim();
    const rawVal = expr.slice(eq + 1);
    setDotPath(project, dotPath, parseSmartValue(rawVal));
    updatedFields.push(dotPath);
  }

  const saved = await apiJson(
    transport,
    'PUT',
    `/api/projects/${encodeURIComponent(id)}`,
    project,
  );

  emitOutput(
    {
      ok: true,
      mode: transport.mode,
      id: saved.id,
      updatedFields: Array.from(new Set(updatedFields)),
      updatedAt: saved.updatedAt,
    },
    {
      ...opts,
      humanFormatter: (d, compact) =>
        compact
          ? `patched id=${d.id} fields=[${d.updatedFields.join(',')}]`
          : `Patched "${d.id}" (${d.updatedFields.length} field(s): ${d.updatedFields.join(', ')})`,
    },
  );
}

async function handleAnatomy(transport, positionals, flags, opts) {
  const id = positionals[1];
  const sub = positionals[2];
  if (!id || !sub) {
    throw new CliUsageError(
      'Usage: anatomy <id> <add-chunk|update-chunk|remove-chunk|add-link|remove-link|add-appendage|remove-appendage|set-palette> [...]',
    );
  }

  const project = await apiJson(transport, 'GET', `/api/projects/${encodeURIComponent(id)}`);
  const { anatomy } = project;
  let summary = '';

  switch (sub) {
    case 'add-chunk': {
      const cid = requireStr(flags, 'id', 'chunk id');
      const label = requireStr(flags, 'label', 'chunk label');
      const x = requireNum(flags, 'x');
      const y = requireNum(flags, 'y');
      const radius = requireNum(flags, 'radius');
      const mass = requireNum(flags, 'mass');
      const role = getStr(flags, 'role') || 'torso';
      const node = { id: cid, label, x, y, radius, mass, role };
      const idx = anatomy.bodyChunks.findIndex((c) => c.id === cid);
      if (idx >= 0) anatomy.bodyChunks[idx] = node;
      else anatomy.bodyChunks.push(node);
      summary = `${idx >= 0 ? 'updated' : 'added'} chunk "${cid}" (${role} @ ${x},${y} r=${radius} m=${mass})`;
      break;
    }
    case 'update-chunk': {
      const cid = requireStr(flags, 'id', 'chunk id');
      const chunk = anatomy.bodyChunks.find((c) => c.id === cid);
      if (!chunk) throw new CliApiError(`BodyChunk "${cid}" not found in project "${id}".`, 404);
      if (getStr(flags, 'label')) chunk.label = getStr(flags, 'label');
      if (getNum(flags, 'x') !== undefined) chunk.x = getNum(flags, 'x');
      if (getNum(flags, 'y') !== undefined) chunk.y = getNum(flags, 'y');
      if (getNum(flags, 'radius') !== undefined) chunk.radius = getNum(flags, 'radius');
      if (getNum(flags, 'mass') !== undefined) chunk.mass = getNum(flags, 'mass');
      if (getStr(flags, 'role')) chunk.role = getStr(flags, 'role');
      summary = `updated chunk "${cid}" (${chunk.role} @ ${chunk.x},${chunk.y} r=${chunk.radius} m=${chunk.mass})`;
      break;
    }
    case 'remove-chunk': {
      const cid = requireStr(flags, 'id', 'chunk id');
      const before = anatomy.bodyChunks.length;
      anatomy.bodyChunks = anatomy.bodyChunks.filter((c) => c.id !== cid);
      if (anatomy.bodyChunks.length === before) {
        throw new CliApiError(`BodyChunk "${cid}" not found in project "${id}".`, 404);
      }
      anatomy.chunkConnections = anatomy.chunkConnections.filter(
        (l) => l.fromId !== cid && l.toId !== cid,
      );
      anatomy.appendages = anatomy.appendages.filter((a) => a.anchorChunkId !== cid);
      summary = `removed chunk "${cid}" (remaining=${anatomy.bodyChunks.length})`;
      break;
    }
    case 'add-link': {
      const fromId = requireStr(flags, 'from', 'source chunk id');
      const toId = requireStr(flags, 'to', 'target chunk id');
      const c1 = anatomy.bodyChunks.find((c) => c.id === fromId);
      const c2 = anatomy.bodyChunks.find((c) => c.id === toId);
      if (!c1) throw new CliApiError(`Source chunk "${fromId}" not found.`, 404);
      if (!c2) throw new CliApiError(`Target chunk "${toId}" not found.`, 404);
      const autoDist = Math.max(1, Math.round(Math.hypot(c2.x - c1.x, c2.y - c1.y)));
      const distance = getNum(flags, 'distance') ?? autoDist;
      const type = getStr(flags, 'type') || 'Normal';
      const weightSymmetry = getNum(flags, 'weight-symmetry') ?? 0.5;
      const linkId = getStr(flags, 'id') || `link-${fromId}-${toId}`;
      const edge = { id: linkId, fromId, toId, distance, type, weightSymmetry };
      const idx = anatomy.chunkConnections.findIndex(
        (l) => (l.fromId === fromId && l.toId === toId) || (l.fromId === toId && l.toId === fromId),
      );
      if (idx >= 0) anatomy.chunkConnections[idx] = edge;
      else anatomy.chunkConnections.push(edge);
      summary = `linked ${fromId} -> ${toId} (${type}, dist=${distance})`;
      break;
    }
    case 'remove-link': {
      const fromId = requireStr(flags, 'from', 'source chunk id');
      const toId = requireStr(flags, 'to', 'target chunk id');
      const before = anatomy.chunkConnections.length;
      anatomy.chunkConnections = anatomy.chunkConnections.filter(
        (l) => !((l.fromId === fromId && l.toId === toId) || (l.fromId === toId && l.toId === fromId)),
      );
      if (anatomy.chunkConnections.length === before) {
        throw new CliApiError(`Link between "${fromId}" and "${toId}" not found.`, 404);
      }
      summary = `removed link ${fromId} <-> ${toId}`;
      break;
    }
    case 'add-appendage': {
      const aid = requireStr(flags, 'id', 'appendage id');
      const type = requireStr(flags, 'type', 'tail|leg|wing|tentacle|antenna|fin|horn|spike');
      const anchorChunkId = requireStr(flags, 'anchor', 'anchor chunk id');
      if (!anatomy.bodyChunks.some((c) => c.id === anchorChunkId)) {
        throw new CliApiError(`Anchor chunk "${anchorChunkId}" not found.`, 404);
      }
      const app = {
        id: aid,
        type,
        anchorChunkId,
        segments: getNum(flags, 'segments') ?? 4,
        length: getNum(flags, 'length') ?? 36,
        width: getNum(flags, 'width') ?? 8,
        angle: getNum(flags, 'angle') ?? -90,
        symmetrical: getBool(flags, 'symmetrical', false),
      };
      const idx = anatomy.appendages.findIndex((a) => a.id === aid);
      if (idx >= 0) anatomy.appendages[idx] = app;
      else anatomy.appendages.push(app);
      summary = `${idx >= 0 ? 'updated' : 'added'} appendage "${aid}" (${type} @ ${anchorChunkId}, len=${app.length}, sym=${app.symmetrical})`;
      break;
    }
    case 'remove-appendage': {
      const aid = requireStr(flags, 'id', 'appendage id');
      const before = anatomy.appendages.length;
      anatomy.appendages = anatomy.appendages.filter((a) => a.id !== aid);
      if (anatomy.appendages.length === before) {
        throw new CliApiError(`Appendage "${aid}" not found in project "${id}".`, 404);
      }
      summary = `removed appendage "${aid}"`;
      break;
    }
    case 'set-palette': {
      if (getStr(flags, 'body')) anatomy.palette.bodyColor = getStr(flags, 'body');
      if (getStr(flags, 'accent')) anatomy.palette.accentColor = getStr(flags, 'accent');
      if (getStr(flags, 'eye')) anatomy.palette.eyeColor = getStr(flags, 'eye');
      if (getStr(flags, 'effect')) anatomy.palette.effectColor = getStr(flags, 'effect');
      if (getStr(flags, 'pattern')) anatomy.palette.pattern = getStr(flags, 'pattern');
      if (getNum(flags, 'room-palette') !== undefined) {
        anatomy.palette.previewPaletteIndex = Math.trunc(getNum(flags, 'room-palette'));
      }
      summary = `palette body=${anatomy.palette.bodyColor} accent=${anatomy.palette.accentColor} eye=${anatomy.palette.eyeColor} effect=${anatomy.palette.effectColor} pattern=${anatomy.palette.pattern} roomPal=${anatomy.palette.previewPaletteIndex}`;
      break;
    }
    default:
      throw new CliUsageError(`Unknown anatomy subcommand "${sub}".`);
  }

  const saved = await apiJson(transport, 'PUT', `/api/projects/${encodeURIComponent(id)}`, project);
  emitOutput(
    {
      ok: true,
      mode: transport.mode,
      id: saved.id,
      action: sub,
      summary,
      counts: {
        chunks: saved.anatomy.bodyChunks.length,
        links: saved.anatomy.chunkConnections.length,
        appendages: saved.anatomy.appendages.length,
      },
    },
    {
      ...opts,
      humanFormatter: (d) =>
        `anatomy ${d.id}: ${d.summary} (chunks=${d.counts.chunks}, links=${d.counts.links}, appendages=${d.counts.appendages})`,
    },
  );
}

async function handleRelations(transport, positionals, flags, opts) {
  const id = positionals[1];
  const sub = positionals[2];
  if (!id || !sub) {
    throw new CliUsageError('Usage: relations <id> <list|set|remove|preset> [...]');
  }

  const project = await apiJson(transport, 'GET', `/api/projects/${encodeURIComponent(id)}`);
  const rels = project.fisobsCreature.relationships;

  if (sub === 'list') {
    const dir = (getStr(flags, 'dir') || 'all').toLowerCase();
    if (!['outgoing', 'incoming', 'all'].includes(dir)) {
      throw new CliUsageError(`Invalid --dir "${dir}". Expected outgoing|incoming|all.`);
    }
    const data = {
      ok: true,
      mode: transport.mode,
      id: project.id,
      ...(dir === 'all' || dir === 'outgoing' ? { outgoing: rels.outgoing } : {}),
      ...(dir === 'all' || dir === 'incoming' ? { incoming: rels.incoming } : {}),
    };
    emitOutput(data, {
      ...opts,
      humanFormatter: (d, compact) => {
        const lines = [];
        if (d.outgoing) {
          lines.push(
            `outgoing(${d.outgoing.length}): ${d.outgoing.map((r) => `${r.type}:${r.target}(${r.intensity})`).join(', ') || 'none'}`,
          );
        }
        if (d.incoming) {
          lines.push(
            `incoming(${d.incoming.length}): ${d.incoming.map((r) => `${r.target}:${r.type}(${r.intensity})`).join(', ') || 'none'}`,
          );
        }
        return compact ? lines.join(' | ') : lines.join('\n');
      },
    });
    return;
  }

  let summary = '';
  if (sub === 'set') {
    const dir = requireStr(flags, 'dir', 'outgoing|incoming').toLowerCase();
    if (dir !== 'outgoing' && dir !== 'incoming') {
      throw new CliUsageError(`Invalid --dir "${dir}". Expected outgoing or incoming.`);
    }
    const target = requireStr(flags, 'target', 'CreatureId');
    const type = requireStr(flags, 'type', 'RelationshipType');
    const intensity = requireNum(flags, 'intensity');
    const list = rels[dir];
    const idx = list.findIndex((e) => e.target === target);
    const entry = { target, type, intensity };
    if (idx >= 0) list[idx] = entry;
    else list.push(entry);
    summary = `set ${dir} ${target} -> ${type} (${intensity})`;
  } else if (sub === 'remove') {
    const dir = requireStr(flags, 'dir', 'outgoing|incoming').toLowerCase();
    if (dir !== 'outgoing' && dir !== 'incoming') {
      throw new CliUsageError(`Invalid --dir "${dir}". Expected outgoing or incoming.`);
    }
    const target = requireStr(flags, 'target', 'CreatureId');
    const before = rels[dir].length;
    rels[dir] = rels[dir].filter((e) => e.target !== target);
    if (rels[dir].length === before) {
      throw new CliApiError(`No ${dir} relationship for target "${target}".`, 404);
    }
    summary = `removed ${dir} ${target}`;
  } else if (sub === 'preset') {
    const name = requireStr(flags, 'name', 'apex-predator|skittish-prey|territorial-pack|passive-grazer|scavenger-ally');
    const preset = RELATIONSHIP_PRESETS[name];
    if (!preset) {
      throw new CliUsageError(
        `Unknown preset "${name}". Expected: ${Object.keys(RELATIONSHIP_PRESETS).join(', ')}.`,
      );
    }
    const replace = getBool(flags, 'replace', false);
    if (replace) {
      rels.outgoing = structuredClone(preset.outgoing);
      rels.incoming = structuredClone(preset.incoming);
    } else {
      for (const dir of ['outgoing', 'incoming']) {
        for (const entry of preset[dir]) {
          const idx = rels[dir].findIndex((e) => e.target === entry.target);
          if (idx >= 0) rels[dir][idx] = { ...entry };
          else rels[dir].push({ ...entry });
        }
      }
    }
    summary = `applied preset "${name}" (${replace ? 'replaced' : 'merged'})`;
  } else {
    throw new CliUsageError(`Unknown relations subcommand "${sub}".`);
  }

  const saved = await apiJson(transport, 'PUT', `/api/projects/${encodeURIComponent(id)}`, project);
  emitOutput(
    {
      ok: true,
      mode: transport.mode,
      id: saved.id,
      summary,
      outgoingCount: saved.fisobsCreature.relationships.outgoing.length,
      incomingCount: saved.fisobsCreature.relationships.incoming.length,
    },
    {
      ...opts,
      humanFormatter: (d) =>
        `relations ${d.id}: ${d.summary} (out=${d.outgoingCount}, in=${d.incomingCount})`,
    },
  );
}

async function handleSprite(transport, positionals, flags, opts) {
  const id = positionals[1];
  const sub = positionals[2];
  if (!id || !sub) {
    throw new CliUsageError('Usage: sprite <id> <list|upload|gen-icon> [...]');
  }

  if (sub === 'list') {
    const project = await apiJson(transport, 'GET', `/api/projects/${encodeURIComponent(id)}`);
    const data = {
      ok: true,
      mode: transport.mode,
      id: project.id,
      ...stripSpriteBlobs(project.anatomy.sprites),
    };
    emitOutput(data, {
      ...opts,
      humanFormatter: (d, compact) => {
        const ic = d.sandboxIcon;
        const at = d.bodyAtlas;
        if (compact) {
          return `sprites ${d.id}: icon=${ic.fileName || 'none'}(${ic.width}x${ic.height}) atlas=${at.enabled ? `${at.fileName || at.elementName}(${at.width}x${at.height})` : 'disabled'}`;
        }
        return [
          `Sprites for "${d.id}":`,
          `  sandboxIcon: ${ic.fileName || '(none)'} (${ic.width}x${ic.height}, hasDataUrl=${ic.hasDataUrl})`,
          `  bodyAtlas: enabled=${at.enabled}, element=${at.elementName}, file=${at.fileName || '(none)'} (${at.width}x${at.height})`,
        ].join('\n');
      },
    });
    return;
  }

  if (sub === 'upload') {
    const slot = requireStr(flags, 'slot', 'sandboxIcon|bodyAtlas');
    if (slot !== 'sandboxIcon' && slot !== 'bodyAtlas') {
      throw new CliUsageError(`Invalid --slot "${slot}". Expected sandboxIcon or bodyAtlas.`);
    }
    const localPath = path.resolve(requireStr(flags, 'file', 'local PNG file path'));
    if (!fs.existsSync(localPath)) {
      throw new CliUsageError(`PNG file not found: ${localPath}`);
    }
    const buf = fs.readFileSync(localPath);
    if (buf.length < 24 || !buf.subarray(0, 8).equals(PNG_SIGNATURE)) {
      throw new CliUsageError(`File "${localPath}" is not a valid PNG (missing 89 50 4E 47 header).`);
    }
    const fileName = getStr(flags, 'name') || path.basename(localPath);
    const elementName = getStr(flags, 'element');
    const payload = {
      target: slot,
      fileName,
      dataUrl: `data:image/png;base64,${buf.toString('base64')}`,
      ...(elementName ? { elementName } : {}),
    };
    const res = await apiJson(
      transport,
      'POST',
      `/api/projects/${encodeURIComponent(id)}/sprites`,
      payload,
    );
    emitOutput(
      { mode: transport.mode, ...res },
      {
        ...opts,
        humanFormatter: (d) =>
          `Uploaded ${d.target} "${d.fileName}" (${d.width}x${d.height}, ${d.byteSize} B) -> ${d.url}`,
      },
    );
    return;
  }

  if (sub === 'gen-icon') {
    const project = await apiJson(transport, 'GET', `/api/projects/${encodeURIComponent(id)}`);
    const rawSize = getNum(flags, 'size') ?? 32;
    const size = Math.max(16, Math.min(64, Math.trunc(rawSize)));
    const entityKey =
      project.tier === 'fisobs-creature'
        ? project.fisobsCreature.critobId
        : project.tier === 'fisobs-item'
          ? project.fisobsItem.fisobId
          : project.cwtVariant.variantName;
    const cleanKey = String(entityKey || project.id).replace(/[^A-Za-z0-9_]/g, '') || 'Icon';
    const fileName = getStr(flags, 'name') || `icon_${cleanKey}.png`;

    const pngBuf = rasterizeSilhouetteIconPng(project, size);
    const res = await apiJson(
      transport,
      'POST',
      `/api/projects/${encodeURIComponent(id)}/sprites`,
      {
        target: 'sandboxIcon',
        fileName,
        width: size,
        height: size,
        dataUrl: `data:image/png;base64,${pngBuf.toString('base64')}`,
      },
    );
    emitOutput(
      { mode: transport.mode, generated: true, ...res },
      {
        ...opts,
        humanFormatter: (d) =>
          `Generated & uploaded silhouette icon "${d.fileName}" (${d.width}x${d.height}, ${d.byteSize} B) -> ${d.url}`,
      },
    );
    return;
  }

  throw new CliUsageError(`Unknown sprite subcommand "${sub}". Expected list|upload|gen-icon.`);
}

const SFX_SLOTS = ['idleVoice', 'hiss', 'lunge', 'bite', 'step', 'hurt', 'death'];
const SFX_PRESETS = ['skullcrawler', 'reptilian', 'insectoid', 'avian', 'ethereal', 'heavy-armored'];

async function handleSfx(transport, positionals, flags, opts) {
  const id = positionals[1];
  const sub = (positionals[2] || '').toLowerCase();
  if (!id || !sub) {
    throw new CliUsageError(
      'Usage: sfx <id> <list|synth|set|upload> [...] (e.g. sfx <id> synth --preset skullcrawler --variants 2)',
    );
  }

  if (sub === 'list') {
    const project = await apiJson(transport, 'GET', `/api/projects/${encodeURIComponent(id)}`);
    const sfx = project.sfx || { enabled: false, slots: {} };
    const rows = SFX_SLOTS.map((slot) => {
      const cfg = sfx.slots?.[slot] || { mode: 'vanilla', vanillaSoundId: '', volume: 0.8, pitch: 1, pitchVariation: 0.08, doppler: 0.15 };
      return {
        slot,
        mode: cfg.mode,
        soundId: cfg.mode === 'custom' ? (cfg.customSoundId || '(default)') : cfg.vanillaSoundId,
        files: cfg.customVariantFiles || (cfg.customFileName ? [cfg.customFileName] : []),
        preset: cfg.synthPreset || null,
        volume: cfg.volume,
        pitch: cfg.pitch,
        pitchVariation: cfg.pitchVariation,
        doppler: cfg.doppler,
      };
    });
    emitOutput(
      { ok: true, mode: transport.mode, projectId: project.id, enabled: Boolean(sfx.enabled), slots: rows },
      {
        ...opts,
        humanFormatter: (d, compact) => {
          if (compact) {
            const summary = d.slots
              .map((r) => `${r.slot}=${r.mode}:${r.soundId}${r.files.length ? `(${r.files.length}wav)` : ''}`)
              .join(', ');
            return `sfx ${d.projectId} enabled=${d.enabled} [${summary}]`;
          }
          return [
            `SFX Config "${d.projectId}" (enabled=${d.enabled}):`,
            ...d.slots.map(
              (r) =>
                `  - ${r.slot.padEnd(10)} | ${r.mode.padEnd(7)} | ${r.soundId} | vol=${r.volume} pitch=${r.pitch}±${r.pitchVariation} doppler=${r.doppler}${r.files.length ? ` | files=[${r.files.join(', ')}]` : ''}`,
            ),
          ].join('\n');
        },
      },
    );
    return;
  }

  if (sub === 'synth') {
    const preset = (getStr(flags, 'preset') || 'skullcrawler').toLowerCase();
    if (!SFX_PRESETS.includes(preset)) {
      throw new CliUsageError(`Invalid --preset "${preset}". Expected: ${SFX_PRESETS.join('|')}.`);
    }
    const slot = getStr(flags, 'slot');
    if (slot && !SFX_SLOTS.includes(slot)) {
      throw new CliUsageError(`Invalid --slot "${slot}". Expected: ${SFX_SLOTS.join('|')}.`);
    }
    const variants = getNum(flags, 'variants');
    const seed = getNum(flags, 'seed');
    const payload = {
      preset,
      ...(slot ? { slot } : {}),
      ...(variants !== undefined ? { variants: Math.trunc(variants) } : {}),
      ...(seed !== undefined ? { seed: Math.trunc(seed) } : {}),
    };
    const res = await apiJson(
      transport,
      'POST',
      `/api/projects/${encodeURIComponent(id)}/sfx/synth`,
      payload,
    );
    emitOutput(
      { mode: transport.mode, ...res },
      {
        ...opts,
        humanFormatter: (d, compact) => {
          const totalClips = (d.generatedFiles || []).reduce((acc, g) => acc + g.variantFiles.length, 0);
          if (compact) {
            const slotsStr = (d.generatedFiles || [])
              .map((g) => `${g.slot}:${g.soundId}(${g.variantFiles.length}x,${g.durationMs}ms)`)
              .join(', ');
            return `sfx-synth ${id} preset=${preset} slots=${d.generatedFiles.length} clips=${totalClips} [${slotsStr}]`;
          }
          return [
            `Synthesized ${totalClips} bio-acoustic WAV(s) for "${id}" (preset=${preset}):`,
            ...(d.generatedFiles || []).map(
              (g) => `  - ${g.slot.padEnd(10)} | ${g.soundId} (${g.durationMs}ms, ${g.sizeBytes} B) -> ${g.variantFiles.join(', ')}`,
            ),
          ].join('\n');
        },
      },
    );
    return;
  }

  if (sub === 'set') {
    const slot = requireStr(flags, 'slot', SFX_SLOTS.join('|'));
    if (!SFX_SLOTS.includes(slot)) {
      throw new CliUsageError(`Invalid --slot "${slot}". Expected: ${SFX_SLOTS.join('|')}.`);
    }
    const project = await apiJson(transport, 'GET', `/api/projects/${encodeURIComponent(id)}`);
    const existingSfx = project.sfx || {
      enabled: true,
      slots: Object.fromEntries(
        SFX_SLOTS.map((s) => [
          s,
          { mode: 'vanilla', vanillaSoundId: 'Lizard_Voice_Pink_A', volume: 0.75, pitch: 1, pitchVariation: 0.08, doppler: 0.15 },
        ]),
      ),
    };
    const cur = { ...existingSfx.slots[slot] };
    const mode = getStr(flags, 'mode');
    if (mode) {
      if (!['vanilla', 'custom', 'none'].includes(mode)) {
        throw new CliUsageError(`Invalid --mode "${mode}". Expected: vanilla|custom|none.`);
      }
      cur.mode = mode;
    }
    const soundId = getStr(flags, 'sound-id');
    if (soundId) {
      if (cur.mode === 'custom') cur.customSoundId = soundId;
      else cur.vanillaSoundId = soundId;
    }
    const vol = getNum(flags, 'vol');
    if (vol !== undefined) cur.volume = vol;
    const pitch = getNum(flags, 'pitch');
    if (pitch !== undefined) cur.pitch = pitch;
    const pitchVar = getNum(flags, 'pitch-var');
    if (pitchVar !== undefined) cur.pitchVariation = pitchVar;
    const doppler = getNum(flags, 'doppler');
    if (doppler !== undefined) cur.doppler = doppler;

    existingSfx.slots[slot] = cur;
    if (flags.enabled !== undefined) {
      existingSfx.enabled = getBool(flags, 'enabled', true);
    }

    const updated = await apiJson(transport, 'PUT', `/api/projects/${encodeURIComponent(id)}`, {
      ...project,
      sfx: existingSfx,
    });
    emitOutput(
      { ok: true, mode: transport.mode, projectId: updated.id, slot, config: updated.sfx?.slots?.[slot] },
      {
        ...opts,
        humanFormatter: (d, compact) =>
          compact
            ? `sfx-set ${d.projectId} ${d.slot} mode=${d.config.mode} id=${d.config.mode === 'custom' ? d.config.customSoundId : d.config.vanillaSoundId} vol=${d.config.volume} pitch=${d.config.pitch}`
            : `Updated SFX slot "${d.slot}" on "${d.projectId}": mode=${d.config.mode}, vol=${d.config.volume}, pitch=${d.config.pitch}±${d.config.pitchVariation}, doppler=${d.config.doppler}`,
      },
    );
    return;
  }

  if (sub === 'upload') {
    const slot = requireStr(flags, 'slot', SFX_SLOTS.join('|'));
    if (!SFX_SLOTS.includes(slot)) {
      throw new CliUsageError(`Invalid --slot "${slot}". Expected: ${SFX_SLOTS.join('|')}.`);
    }
    const filePath = path.resolve(requireStr(flags, 'file', 'path to .wav or .ogg file'));
    if (!fs.existsSync(filePath)) {
      throw new CliUsageError(`Audio file not found: ${filePath}`);
    }
    const buf = fs.readFileSync(filePath);
    const fileName = getStr(flags, 'name') || path.basename(filePath);
    const mime = fileName.toLowerCase().endsWith('.ogg') ? 'audio/ogg' : 'audio/wav';
    const dataUrl = `data:${mime};base64,${buf.toString('base64')}`;
    const customSoundId = getStr(flags, 'sound-id');
    const res = await apiJson(
      transport,
      'POST',
      `/api/projects/${encodeURIComponent(id)}/sfx`,
      {
        slot,
        fileName,
        dataUrl,
        ...(customSoundId ? { customSoundId } : {}),
      },
    );
    emitOutput(
      { mode: transport.mode, ...res },
      {
        ...opts,
        humanFormatter: (d, compact) =>
          compact
            ? `sfx-upload ${id} ${d.slot} file=${d.fileName} soundId=${d.soundId} bytes=${d.sizeBytes}`
            : `Uploaded SFX "${d.fileName}" to slot "${d.slot}" (${d.soundId}, ${d.durationMs}ms, ${d.sizeBytes} B) -> ${d.url}`,
      },
    );
    return;
  }

  throw new CliUsageError(`Unknown sfx subcommand "${sub}". Expected list|synth|set|upload.`);
}

async function handlePpu(transport, positionals, flags, opts) {
  const id = positionals[1];
  if (!id) throw new CliUsageError('Usage: ppu <id> [--normalize] [--compact] [--json]');

  const doNormalize = getBool(flags, 'normalize', false);
  if (doNormalize) {
    const res = await apiJson(
      transport,
      'POST',
      `/api/projects/${encodeURIComponent(id)}/sprites/normalize-ppu`,
      {},
    );
    emitOutput(
      { mode: transport.mode, ...res },
      {
        ...opts,
        humanFormatter: (d, compact) => {
          const a = d.audit;
          if (compact) {
            return `ppu-normalize ${a.projectId} status=${a.overallStatus} normalized=${d.normalizedFiles.length} skipped=${d.skippedFiles.length} target=${a.targetPpu}px/tile lock=${a.ppuLock} body=${a.estimatedBodyPx.width}x${a.estimatedBodyPx.height}px`;
          }
          const lines = [
            `PPU Normalize "${a.projectId}" -> ${a.overallStatus.toUpperCase()} (${a.summary})`,
            `  Normalized (${d.normalizedFiles.length}): ${d.normalizedFiles.length ? d.normalizedFiles.join(', ') : 'none'}`,
            `  Skipped (${d.skippedFiles.length}): ${d.skippedFiles.length ? d.skippedFiles.join(', ') : 'none'}`,
            ...a.items.map(
              (it) =>
                `    - [${it.status.toUpperCase()}] ${it.fileName} (${it.slot}) ${it.width}x${it.height} artPx=${it.detectedArtPixelSize} scale=${it.renderScale}x effPpu=${it.effectivePpu}`,
            ),
          ];
          return lines.join('\n');
        },
      },
    );
    return;
  }

  const audit = await apiJson(
    transport,
    'GET',
    `/api/projects/${encodeURIComponent(id)}/ppu-audit`,
  );
  emitOutput(
    { mode: transport.mode, ...audit },
    {
      ...opts,
      humanFormatter: (d, compact) => {
        if (compact) {
          const itemStr = (d.items || [])
            .map(
              (it) =>
                `${it.fileName}:${it.width}x${it.height}[${it.status},art=${it.detectedArtPixelSize},ppu=${it.effectivePpu}]`,
            )
            .join(', ');
          return `ppu ${d.projectId} status=${d.overallStatus} target=${d.targetPpu}px/tile lock=${d.ppuLock} rigScale=${d.rigScale} body=${d.estimatedBodyPx.width}x${d.estimatedBodyPx.height}px(${d.estimatedBodyPx.tilesW}x${d.estimatedBodyPx.tilesH}t) sprites[${d.items.length}]=[${itemStr}]`;
        }
        const lines = [
          `PPU Audit "${d.projectId}": ${d.overallStatus.toUpperCase()} (target ${d.targetPpu} px/tile, ppuLock=${d.ppuLock}, rigScale=${d.rigScale})`,
          `  Summary: ${d.summary}`,
          `  Estimated Body Span: ${d.estimatedBodyPx.width}x${d.estimatedBodyPx.height}px (${d.estimatedBodyPx.tilesW}x${d.estimatedBodyPx.tilesH} tiles)`,
          `  Sprites (${d.items.length}):`,
          ...d.items.map(
            (it) =>
              `    - [${it.status.toUpperCase()}] ${it.fileName} (${it.slot}) ${it.width}x${it.height} | artPx=${it.detectedArtPixelSize} | scale=${it.renderScale}x | effPpu=${it.effectivePpu} | ${it.reason}`,
          ),
        ];
        return lines.join('\n');
      },
    },
  );
}

async function handleLock(transport, positionals, flags, opts) {
  const id = positionals[1];
  if (!id) throw new CliUsageError('Usage: lock <id> --on|--off');

  const enable = getBool(flags, 'on', false);
  const disable = getBool(flags, 'off', false);
  if (enable === disable) {
    throw new CliUsageError('Specify exactly one of --on or --off. Usage: lock <id> --on|--off');
  }

  const project = await apiJson(transport, 'GET', `/api/projects/${encodeURIComponent(id)}`);
  const updated = await apiJson(transport, 'PUT', `/api/projects/${encodeURIComponent(id)}`, {
    ...project,
    customSourceLock: enable,
  });

  const isLocked = Boolean(updated.customSourceLock);
  emitOutput(
    {
      ok: true,
      mode: transport.mode,
      id: updated.id,
      modId: updated.modId,
      customSourceLock: isLocked,
      sourceMode: isLocked ? 'custom-locked' : 'generated',
    },
    {
      ...opts,
      humanFormatter: (d, compact) =>
        compact
          ? `lock ${d.id} customSourceLock=${d.customSourceLock} sourceMode=${d.sourceMode}`
          : `Project "${d.id}" (${d.modId}): Custom C# Source Lock ${d.customSourceLock ? 'ENABLED [LOCKED]' : 'DISABLED [AUTO-GENERATED]'}.`,
    },
  );
}

async function handleGenerate(transport, positionals, flags, opts) {
  const id = positionals[1];
  if (!id) throw new CliUsageError('Usage: generate <id> [--save-source] [--list-files] [--file <relPath>]');

  const gen = await apiJson(transport, 'POST', `/api/projects/${encodeURIComponent(id)}/generate`, {});
  let exported = null;
  if (getBool(flags, 'save-source', false)) {
    exported = await apiJson(
      transport,
      'POST',
      `/api/projects/${encodeURIComponent(id)}/export-source`,
      {},
    );
  }

  const singleFile = getStr(flags, 'file');
  if (singleFile) {
    const normTarget = singleFile.replace(/\\/g, '/');
    const found = (gen.files || []).find(
      (f) => f.path.replace(/\\/g, '/') === normTarget || path.basename(f.path) === normTarget,
    );
    if (!found) {
      throw new CliApiError(
        `Generated file "${singleFile}" not found. Available: ${(gen.files || []).map((f) => f.path).join(', ')}`,
        404,
      );
    }
    if (opts.json) {
      emitOutput({ mode: transport.mode, file: found }, opts);
    } else {
      process.stdout.write(found.content);
    }
    return;
  }

  const listOnly = getBool(flags, 'list-files', false);
  const summaryData = {
    ok: true,
    mode: transport.mode,
    projectId: gen.projectId,
    tier: gen.tier,
    namespace: gen.namespace,
    sourceMode: gen.sourceMode || 'generated',
    fileCount: gen.files.length,
    warningCount: gen.warnings.length,
    warnings: gen.warnings,
    files: gen.files.map((f) => ({
      path: f.path,
      language: f.language,
      lines: f.content.split('\n').length,
      warnings: f.warnings.length,
    })),
    ...(exported
      ? {
          sourceDir: exported.sourceDir,
          filesWritten: exported.filesWritten,
          skippedOverwrite: Boolean(exported.skippedOverwrite),
        }
      : {}),
  };

  emitOutput(summaryData, {
    ...opts,
    humanFormatter: (d, compact) => {
      if (listOnly) {
        return d.files.map((f) => f.path).join('\n');
      }
      const lockTag = d.sourceMode === 'custom-locked' ? ' [LOCKED]' : '';
      if (compact) {
        const exp = d.sourceDir
          ? ` exported=${d.sourceDir}${d.skippedOverwrite ? '(preserved)' : ''}`
          : '';
        return `generated ${d.projectId} (${d.tier}, ns=${d.namespace}, source=${d.sourceMode}) files=${d.fileCount} warnings=${d.warningCount}${exp} [${d.files.map((f) => f.path).join(', ')}]`;
      }
      const lines = [
        `Generated "${d.projectId}" (${d.tier}, namespace=${d.namespace})${lockTag}`,
        `  Files (${d.fileCount}):`,
        ...d.files.map((f) => `    - ${f.path} (${f.language}, ${f.lines} lines)`),
        `  Warnings: ${d.warningCount}`,
        ...d.warnings.map((w) => `    [${w.severity}] ${w.code}: ${w.message}`),
      ];
      if (d.sourceDir) {
        lines.push(
          `  Exported source: ${d.sourceDir} (${d.filesWritten.length} files written${d.skippedOverwrite ? '; bespoke C# preserved' : ''})`,
        );
      }
      return lines.join('\n');
    },
  });
}

async function handleBuild(transport, positionals, opts) {
  const id = positionals[1];
  if (!id) throw new CliUsageError('Usage: build <id>');

  const res = await apiJson(transport, 'POST', `/api/projects/${encodeURIComponent(id)}/build`, {});
  emitOutput(
    { mode: transport.mode, ...res },
    {
      ...opts,
      humanFormatter: (d, compact) => {
        const errCount = (d.diagnostics || []).filter((x) => x.severity === 'error').length;
        const warnCount = (d.diagnostics || []).filter((x) => x.severity === 'warning').length;
        if (compact) {
          return `build ${d.projectId} ok=${d.ok} source=${d.sourceMode || 'generated'} exit=${d.exitCode} ms=${d.durationMs} errors=${errCount} warnings=${warnCount} dll=${d.outputDllPath || 'none'}`;
        }
        const lines = [
          `Build "${d.projectId}": ${d.ok ? 'SUCCEEDED' : 'FAILED'} (source=${d.sourceMode || 'generated'}, exit=${d.exitCode}, ${d.durationMs}ms)`,
          `  Source: ${d.sourceDir}`,
          `  DLL: ${d.outputDllPath || '(none)'}`,
          `  Diagnostics: ${errCount} error(s), ${warnCount} warning(s)`,
          ...(d.diagnostics || []).map(
            (diag) =>
              `    [${diag.severity}] ${diag.code}${diag.file ? ` ${diag.file}:${diag.line ?? ''}` : ''}: ${diag.message}`,
          ),
        ];
        return lines.join('\n');
      },
    },
  );

  if (!res.ok) {
    process.exitCode = 1;
  }
}

async function handleDeploy(transport, positionals, flags, opts) {
  const id = positionals[1];
  if (!id) throw new CliUsageError('Usage: deploy <id> [--auto-build] --yes');
  if (!getBool(flags, 'yes', false)) {
    throw new CliUsageError(
      `Refusing to deploy project "${id}" into Rain World mods directory without --yes confirmation flag.`,
    );
  }

  const autoBuild = getBool(flags, 'auto-build', false);
  const res = await apiJson(
    transport,
    'POST',
    `/api/projects/${encodeURIComponent(id)}/deploy`,
    { autoBuild },
  );

  emitOutput(
    { mode: transport.mode, ...res },
    {
      ...opts,
      humanFormatter: (d, compact) =>
        compact
          ? `deployed ${d.modId} -> ${d.deployDir} files=${d.copiedFiles.length}`
          : [
              `Deployed "${d.modId}" -> ${d.deployDir}`,
              `  Files copied (${d.copiedFiles.length}): ${d.copiedFiles.join(', ')}`,
              ...(d.warnings?.length ? [`  Warnings: ${d.warnings.join('; ')}`] : []),
            ].join('\n'),
    },
  );
}

async function handleLogs(transport, flags, opts) {
  const qs = new URLSearchParams();
  if (getStr(flags, 'mod-id')) qs.set('modId', getStr(flags, 'mod-id'));
  if (getBool(flags, 'errors-only', false)) qs.set('onlyErrors', 'true');
  if (getNum(flags, 'tail') !== undefined) qs.set('tail', String(Math.trunc(getNum(flags, 'tail'))));
  const suffix = qs.toString() ? `?${qs.toString()}` : '';

  const res = await apiJson(transport, 'GET', `/api/logs${suffix}`);
  emitOutput(
    { mode: transport.mode, ...res },
    {
      ...opts,
      humanFormatter: (d, compact) => {
        if (compact) {
          return `logs hasErrors=${d.hasErrors} errors=${d.errors.length} warnings=${d.warnings.length} summary="${d.summary}"`;
        }
        const lines = [
          `Rain World Logs [${d.hasErrors ? 'ERRORS' : 'CLEAN'}]: ${d.summary}`,
          `  BepInEx: ${d.bepinexLogExists ? d.bepinexLogPath : '(missing)'}`,
          `  ExceptionLog: ${d.exceptionLogExists ? d.exceptionLogPath : '(missing)'}`,
        ];
        if (d.errors.length > 0) {
          lines.push(`  Errors (${d.errors.length}):`);
          for (const e of d.errors.slice(0, 15)) {
            lines.push(`    [${e.source}:${e.lineNumber ?? '?'}] ${e.message}`);
          }
        }
        if (d.recentLines.length > 0) {
          lines.push(`  Recent lines (${d.recentLines.length}):`);
          for (const l of d.recentLines.slice(-15)) lines.push(`    ${l}`);
        }
        return lines.join('\n');
      },
    },
  );
}

async function handleUat(transport, positionals, flags, opts) {
  const id = positionals[1];
  const sub = positionals[2] || 'show';
  if (!id) throw new CliUsageError('Usage: uat <id> <show|set|reset> [...]');

  const current = await apiJson(transport, 'GET', `/api/projects/${encodeURIComponent(id)}/uat`);

  if (sub === 'show') {
    const pass = current.items.filter((i) => i.status === 'pass').length;
    const fail = current.items.filter((i) => i.status === 'fail').length;
    emitOutput(
      { mode: transport.mode, ...current, summary: { total: current.items.length, pass, fail } },
      {
        ...opts,
        humanFormatter: (d, compact) => {
          if (compact) {
            return `uat ${d.projectId} ${d.summary.pass}/${d.summary.total} pass (fail=${d.summary.fail}) | ${d.items.map((i) => `${i.id}=${i.status}`).join(' ')}`;
          }
          return [
            `UAT Checklist "${d.projectId}" (${d.summary.pass}/${d.summary.total} passed, ${d.summary.fail} failed):`,
            ...d.items.map(
              (i) => `  [${i.status.toUpperCase().padEnd(7)}] ${i.id} — ${i.title}${i.notes ? ` (${i.notes})` : ''}`,
            ),
          ].join('\n');
        },
      },
    );
    return;
  }

  if (sub === 'set') {
    const itemId = requireStr(flags, 'item', 'UAT item id');
    const rawStatus = requireStr(flags, 'status', 'pass|fail|skip|pending').toLowerCase();
    const status = rawStatus === 'skip' ? 'skipped' : rawStatus;
    if (!['pending', 'pass', 'fail', 'skipped'].includes(status)) {
      throw new CliUsageError(`Invalid --status "${rawStatus}". Expected pass|fail|skip|pending.`);
    }
    const note = getStr(flags, 'note');
    const item = current.items.find((i) => i.id === itemId);
    if (!item) {
      throw new CliApiError(
        `UAT item "${itemId}" not found. Valid IDs: ${current.items.map((i) => i.id).join(', ')}`,
        404,
      );
    }
    item.status = status;
    if (note !== undefined) item.notes = note;
    const saved = await apiJson(
      transport,
      'PUT',
      `/api/projects/${encodeURIComponent(id)}/uat`,
      { items: current.items },
    );
    emitOutput(
      { ok: true, mode: transport.mode, projectId: saved.projectId, updatedItem: item, updatedAt: saved.updatedAt },
      {
        ...opts,
        humanFormatter: (d) =>
          `uat ${d.projectId}: set "${d.updatedItem.id}" -> ${d.updatedItem.status}${d.updatedItem.notes ? ` (${d.updatedItem.notes})` : ''}`,
      },
    );
    return;
  }

  if (sub === 'reset') {
    const resetItems = current.items.map((i) => ({ ...i, status: 'pending', notes: '' }));
    const saved = await apiJson(
      transport,
      'PUT',
      `/api/projects/${encodeURIComponent(id)}/uat`,
      { items: resetItems },
    );
    emitOutput(
      { ok: true, mode: transport.mode, projectId: saved.projectId, resetCount: saved.items.length },
      {
        ...opts,
        humanFormatter: (d) => `uat ${d.projectId}: reset ${d.resetCount} items to pending.`,
      },
    );
    return;
  }

  throw new CliUsageError(`Unknown uat subcommand "${sub}". Expected show|set|reset.`);
}

async function handleAssets(transport, positionals, opts) {
  const kind = (positionals[1] || '').toLowerCase();
  if (kind === 'palettes') {
    const res = await apiJson(transport, 'GET', '/api/palettes');
    emitOutput(
      { mode: transport.mode, count: res.palettes.length, palettes: res.palettes },
      {
        ...opts,
        humanFormatter: (d, compact) => {
          if (compact) {
            return `palettes(${d.count}): ${d.palettes.map((p) => `${p.index}:${p.name}`).join(', ')}`;
          }
          return [
            `Rain World Palettes (${d.count}):`,
            ...d.palettes.map(
              (p) =>
                `  #${String(p.index).padStart(3)} | ${p.name} (${p.regionHint}) | sky=${p.colors.sky} black=${p.colors.black} sun=${p.colors.sunlight}`,
            ),
          ].join('\n');
        },
      },
    );
    return;
  }

  if (kind === 'rooms') {
    const res = await apiJson(transport, 'GET', '/api/preview-rooms');
    emitOutput(
      { mode: transport.mode, count: res.rooms.length, rooms: res.rooms },
      {
        ...opts,
        humanFormatter: (d, compact) => {
          if (compact) {
            return `rooms(${d.count}): ${d.rooms.map((r) => `${r.id}(pal=${r.defaultPalette},dark=${r.defaultDarkness})`).join(', ')}`;
          }
          return [
            `Curated Rain World Preview Rooms (${d.count}):`,
            ...d.rooms.map(
              (r) =>
                `  ${r.id.padEnd(16)} | ${r.name} (${r.region}) | ${r.width}x${r.height} | pal=#${r.defaultPalette} dark=${r.defaultDarkness}`,
            ),
          ].join('\n');
        },
      },
    );
    return;
  }

  throw new CliUsageError('Usage: assets <palettes|rooms>');
}

// ============================================================================
// Main Dispatcher
// ============================================================================

export async function runCli(argv = process.argv.slice(2)) {
  const { positionals, flags, multiFlags } = parseArgv(argv);
  const cmd = positionals[0];
  const opts = {
    json: getBool(flags, 'json', false),
    compact: getBool(flags, 'compact', false),
  };

  if (getBool(flags, 'help', false) || !cmd || cmd === 'help') {
    console.log(getHelpText());
    return 0;
  }

  const transport = await openTransport(flags);
  try {
    switch (cmd) {
      case 'status':
        await handleStatus(transport, opts);
        break;
      case 'list':
        await handleList(transport, opts);
        break;
      case 'inspect':
        await handleInspect(transport, positionals, flags, opts);
        break;
      case 'create':
        await handleCreate(transport, flags, opts);
        break;
      case 'duplicate':
        await handleDuplicate(transport, positionals, flags, opts);
        break;
      case 'delete':
        await handleDelete(transport, positionals, flags, opts);
        break;
      case 'patch':
        await handlePatch(transport, positionals, flags, multiFlags, opts);
        break;
      case 'anatomy':
        await handleAnatomy(transport, positionals, flags, opts);
        break;
      case 'relations':
        await handleRelations(transport, positionals, flags, opts);
        break;
      case 'sprite':
        await handleSprite(transport, positionals, flags, opts);
        break;
      case 'sfx':
        await handleSfx(transport, positionals, flags, opts);
        break;
      case 'ppu':
        await handlePpu(transport, positionals, flags, opts);
        break;
      case 'lock':
        await handleLock(transport, positionals, flags, opts);
        break;
      case 'generate':
        await handleGenerate(transport, positionals, flags, opts);
        break;
      case 'build':
        await handleBuild(transport, positionals, opts);
        break;
      case 'deploy':
        await handleDeploy(transport, positionals, flags, opts);
        break;
      case 'logs':
        await handleLogs(transport, flags, opts);
        break;
      case 'uat':
        await handleUat(transport, positionals, flags, opts);
        break;
      case 'assets':
        await handleAssets(transport, positionals, opts);
        break;
      default:
        throw new CliUsageError(`Unknown command "${cmd}". Run with --help to list commands.`);
    }
    return process.exitCode ?? 0;
  } finally {
    await transport.close();
  }
}

const isDirectEntry =
  typeof process.argv[1] === 'string' &&
  pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url;

if (isDirectEntry) {
  runCli(process.argv.slice(2)).catch((err) => {
    const code = err && typeof err.exitCode === 'number' ? err.exitCode : 1;
    const jsonMode = process.argv.includes('--json');
    if (jsonMode) {
      console.error(
        JSON.stringify(
          {
            ok: false,
            error: err instanceof Error ? err.message : String(err),
            ...(err && typeof err === 'object' && 'status' in err ? { status: err.status } : {}),
            ...(err && typeof err === 'object' && 'details' in err ? { details: err.details } : {}),
          },
          null,
          2,
        ),
      );
    } else {
      console.error(`Error: ${err instanceof Error ? err.message : String(err)}`);
    }
    process.exitCode = code;
  });
}
