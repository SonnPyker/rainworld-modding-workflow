/**
 * Helper utilities for Rain World Arena Studio backend:
 * - Project discovery (strictly Arena-only)
 * - Catalog serialization matching `shared/types.ts`
 * - Palette listing & RGBA LUT decoding
 * - Rendered screen scanning & multi-camera Panorama stitcher
 * - Playtest normalization
 * - Atomic `.workflow/feedback.json`, `.workflow/uat.json`, and Snapshot wrappers
 */

import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

import type { RainedConfigOverrides, RainedResolvedConfig } from 'rained-mcp/src/config.js';
import type { Catalog } from 'rained-mcp/src/catalog/index.js';
import { decodePng, encodePng, readPngHeader } from 'rained-mcp/src/png.js';
import type { Level } from 'rained-mcp/src/level/model.js';
import { createSnapshot, listSnapshots } from 'rained-mcp/src/level/diff.js';
import { analyzePlayability } from 'rained-mcp/src/level/playtest.js';
import { isRenderedRoomText } from 'rained-mcp/src/level/rendered.js';
import { renderPalettePreview, resolvePalettePath } from 'rained-mcp/src/render/preview.js';
import { checkBridgeInstall, getBridgeStatus } from 'rained-mcp/src/bridge/client.js';
import { parseArenaSettingsPalette } from 'rained-mcp/src/workflow/deploy_uat.js';

import type {
  EffectLayerMode,
  PlantColorMode,
  PlaytestCellValue,
} from '../shared/constants.js';
import { CAMERA_SIZE, EFFECT_COLOR_NAMES, TILE_PIXEL_SIZE } from '../shared/constants.js';
import type {
  ArenaProjectEntry,
  BridgeStatus,
  CatalogEffect,
  CatalogMaterial,
  CatalogPayload,
  CatalogProp,
  CatalogSearchItem,
  CatalogSearchResponse,
  CatalogTile,
  EffectGroup,
  FeedbackPin,
  MaterialCategory,
  PaletteDataResponse,
  PaletteIndexPayload,
  PanoramaRequest,
  PanoramaResponse,
  PlaytestEntranceReport,
  PlaytestIssue,
  PlaytestReachabilityPair,
  PlaytestResult,
  PlaytestStats,
  PropCategory,
  RenderedScreenInfo,
  SnapshotEntry,
  TileCategory,
  UatItem,
  UatState,
  UatStatus,
} from '../shared/types.js';
import { resolveArenaSettingsFiles } from './arenaSettings.js';
import { HttpError, isInsideProtectedReadOnlyDir } from './security.js';

// ============================================================================
// Atomic JSON Helpers
// ============================================================================

export function writeJsonAtomic(filePath: string, data: unknown): string {
  const abs = path.resolve(filePath);
  fs.mkdirSync(path.dirname(abs), { recursive: true });
  const tmp = `${abs}.${process.pid}.${crypto.randomBytes(4).toString('hex')}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2) + '\n', 'utf8');
  fs.renameSync(tmp, abs);
  return abs;
}

// ============================================================================
// Editable Room & Arena Project Discovery (Strictly Arena-Only)
// ============================================================================

export function isLikelyEditableRoomTxt(filePath: string): boolean {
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
    return head.trimStart().startsWith('[[[');
  } catch {
    return false;
  }
}

export function findFirstRoomInDir(dir: string | null): string | null {
  if (!dir || !fs.existsSync(dir)) return null;
  const searchDirs = [path.join(dir, 'work'), dir];
  for (const d of searchDirs) {
    if (!fs.existsSync(d)) continue;
    let entries: fs.Dirent[];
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

function isPureRegionProjectDir(projectDir: string): boolean {
  const modDir = fs.existsSync(path.join(projectDir, 'mod'))
    ? path.join(projectDir, 'mod')
    : projectDir;
  const hasWorldDir = fs.existsSync(path.join(modDir, 'world'));
  const hasLevelsDir = fs.existsSync(path.join(modDir, 'levels'));
  return hasWorldDir && !hasLevelsDir;
}

export function inspectArenaProjectDir(projectDir: string): ArenaProjectEntry | null {
  const absDir = path.resolve(projectDir);
  if (!fs.existsSync(absDir) || !fs.statSync(absDir).isDirectory()) return null;
  if (isPureRegionProjectDir(absDir)) return null;

  const slug = path.basename(absDir);
  const roomPath = findFirstRoomInDir(absDir);
  const resolvedSettings = resolveArenaSettingsFiles(absDir, roomPath);

  // Must look like an arena project: has editable room OR mod/levels OR modinfo with Arenas tag
  const modInfoPath = fs.existsSync(path.join(absDir, 'mod', 'modinfo.json'))
    ? path.join(absDir, 'mod', 'modinfo.json')
    : path.join(absDir, 'modinfo.json');

  let displayName = slug
    .replace(/[-_]+/g, ' ')
    .replace(/\b\w/g, (ch) => ch.toUpperCase());
  let isArenaTagged = false;

  if (fs.existsSync(modInfoPath)) {
    try {
      const mi = JSON.parse(fs.readFileSync(modInfoPath, 'utf8'));
      if (typeof mi?.name === 'string' && mi.name.trim()) {
        displayName = mi.name.trim();
      }
      if (Array.isArray(mi?.tags)) {
        isArenaTagged = mi.tags.some((t: unknown) => String(t).toLowerCase() === 'arenas');
      }
    } catch {
      // ignore invalid modinfo
    }
  }

  const hasLevels = resolvedSettings.settingsExists || resolvedSettings.arenaExists;
  if (!roomPath && !hasLevels && !isArenaTagged) return null;

  const renderedDir = path.join(absDir, 'rendered');
  let hasRenderedScreens = false;
  for (const checkDir of [renderedDir, resolvedSettings.levelsDir]) {
    if (fs.existsSync(checkDir)) {
      try {
        if (fs.readdirSync(checkDir).some((f) => /_\d+\.png$/i.test(f))) {
          hasRenderedScreens = true;
          break;
        }
      } catch {
        // ignore
      }
    }
  }

  let updatedAt: string | null = null;
  try {
    const statTarget = roomPath ?? absDir;
    updatedAt = fs.statSync(statTarget).mtime.toISOString();
  } catch {
    updatedAt = null;
  }

  return {
    slug,
    name: displayName,
    projectDir: absDir,
    roomPath,
    arenaName: resolvedSettings.arenaName,
    hasRenderedScreens,
    hasSettings: resolvedSettings.settingsExists,
    hasArenaSpawns: resolvedSettings.arenaExists,
    updatedAt,
  };
}

export function discoverArenaProjects(
  projectsRoot: string,
  activeProjectDir: string | null,
  workspaceRoot: string
): ArenaProjectEntry[] {
  const byDir = new Map<string, ArenaProjectEntry>();
  const addDir = (dir: string) => {
    const abs = path.resolve(dir);
    if (isInsideProtectedReadOnlyDir(abs, workspaceRoot)) return;
    if (byDir.has(abs)) return;
    const entry = inspectArenaProjectDir(abs);
    if (entry) byDir.set(abs, entry);
  };

  if (fs.existsSync(projectsRoot) && fs.statSync(projectsRoot).isDirectory()) {
    let entries: fs.Dirent[];
    try {
      entries = fs.readdirSync(projectsRoot, { withFileTypes: true });
    } catch {
      entries = [];
    }
    for (const ent of entries) {
      if (!ent.isDirectory() || ent.name.startsWith('.')) continue;
      addDir(path.join(projectsRoot, ent.name));
    }
  }

  if (activeProjectDir && fs.existsSync(activeProjectDir)) {
    addDir(activeProjectDir);
  }

  return Array.from(byDir.values()).sort((a, b) =>
    String(b.updatedAt ?? '').localeCompare(String(a.updatedAt ?? '')) || a.slug.localeCompare(b.slug)
  );
}

// ============================================================================
// Catalog Conversion (1:1 with shared/types.ts)
// ============================================================================

export function serializeCatalogMaterial(m: Catalog['materials']['materials'][number]): CatalogMaterial {
  return {
    kind: 'material',
    id: m.id,
    name: m.name,
    category: m.category,
    color: m.color,
    ...(m.custom !== undefined ? { custom: m.custom } : {}),
  };
}

export function serializeCatalogTile(t: Catalog['tiles']['tiles'][number]): CatalogTile {
  return {
    kind: 'tile',
    name: t.name,
    category: t.category,
    type: t.type,
    width: t.width,
    height: t.height,
    centerX: t.centerX,
    centerY: t.centerY,
    bfTiles: t.bfTiles,
    hasSecondLayer: t.hasSecondLayer,
    layerDepth: t.layerDepth,
    specs: t.specs,
    specs2: t.specs2,
    requirements: t.requirements,
    requirements2: t.requirements2,
    canBeProp: t.canBeProp,
    tags: t.tags,
  };
}

export function serializeCatalogProp(p: Catalog['props']['props'][number]): CatalogProp {
  return {
    kind: 'prop',
    name: p.name,
    category: p.category,
    type: p.type,
    width: p.width,
    height: p.height,
    depth: p.depth,
    variationCount: p.variationCount,
    tileAsProp: p.tileAsProp,
    customColorAvailable: p.customColorAvailable,
    customDepthAvailable: p.customDepthAvailable,
    tags: p.tags,
    rope: p.rope
      ? {
          segmentLength: p.rope.segmentLength,
          segRad: p.rope.segRad,
          previewColor: p.rope.previewColor ?? [180, 180, 180],
        }
      : null,
  };
}

export function serializeCatalogEffect(e: Catalog['effects']['effects'][number]): CatalogEffect {
  return {
    kind: 'effect',
    name: e.name,
    group: e.group,
    type: e.type,
    crossScreen: e.crossScreen,
    binary: e.binary,
    single: e.single,
    useLayers: e.useLayers,
    defaultLayer: (e.defaultLayer || 'All') as EffectLayerMode,
    use3D: e.use3D,
    usePlantColors: e.usePlantColors,
    defaultPlantColor: (e.defaultPlantColor || 'Color2') as PlantColorMode,
    useDecalAffect: e.useDecalAffect,
    optionalInBounds: e.optionalInBounds,
    options: e.options.map((o) => o.name),
    deprecated: e.deprecated,
  };
}

export function buildCatalogPayload(catalog: Catalog | null): CatalogPayload {
  if (!catalog) {
    return {
      summary: {
        rainedDir: null,
        dataDir: null,
        drizzleCastDir: null,
        hasExternalDataDir: false,
        counts: {
          materials: 0,
          materialCategories: 0,
          tiles: 0,
          tileCategories: 0,
          props: 0,
          propCategories: 0,
          effects: 0,
          effectGroups: 0,
        },
        errors: ['Catalog unavailable'],
      },
      categories: {
        materials: [],
        tiles: [],
        props: [],
        effects: [],
      },
    };
  }

  return {
    summary: catalog.summary(),
    categories: {
      materials: catalog.listCategories('materials') as unknown as MaterialCategory[],
      tiles: catalog.listCategories('tiles') as unknown as TileCategory[],
      props: catalog.listCategories('props') as unknown as PropCategory[],
      effects: catalog.listCategories('effects') as unknown as EffectGroup[],
    },
  };
}

export function searchCatalogRich(
  catalog: Catalog | null,
  params: {
    kind?: string;
    query?: string;
    category?: string;
    tag?: string;
    type?: string;
    limit?: number;
    offset?: number;
  }
): CatalogSearchResponse {
  if (!catalog) {
    return { ok: true, total: 0, offset: 0, limit: 50, items: [] };
  }

  const kind = String(params.kind || 'all').toLowerCase();
  const q = String(params.query || '').trim().toLowerCase();
  const catFilter = String(params.category || '').trim().toLowerCase();
  const tagFilter = String(params.tag || '').trim().toLowerCase();
  const typeFilter = String(params.type || '').trim().toLowerCase();
  const limit = Math.max(1, Math.min(500, Math.trunc(Number(params.limit) || 50)));
  const offset = Math.max(0, Math.trunc(Number(params.offset) || 0));

  const matches: CatalogSearchItem[] = [];
  const include = (k: string) => kind === 'all' || kind === k;

  if (include('materials')) {
    for (const m of catalog.materials.materials) {
      if (catFilter && !m.category.toLowerCase().includes(catFilter)) continue;
      if (q && !m.name.toLowerCase().includes(q) && !m.category.toLowerCase().includes(q)) continue;
      if (tagFilter || typeFilter) continue;
      matches.push(serializeCatalogMaterial(m));
    }
  }

  if (include('tiles')) {
    for (const t of catalog.tiles.tiles) {
      if (catFilter && !t.category.toLowerCase().includes(catFilter)) continue;
      if (typeFilter && t.type.toLowerCase() !== typeFilter) continue;
      if (tagFilter && !t.tags.some((x) => x.toLowerCase().includes(tagFilter))) continue;
      if (
        q &&
        !t.name.toLowerCase().includes(q) &&
        !t.category.toLowerCase().includes(q) &&
        !t.tags.some((x) => x.toLowerCase().includes(q))
      ) {
        continue;
      }
      matches.push(serializeCatalogTile(t));
    }
  }

  if (include('props')) {
    for (const p of catalog.props.props) {
      if (
        catFilter &&
        !p.category.toLowerCase().includes(catFilter) &&
        !(p.tileCategory && p.tileCategory.toLowerCase().includes(catFilter))
      ) {
        continue;
      }
      if (typeFilter && p.type.toLowerCase() !== typeFilter) continue;
      if (tagFilter && !p.tags.some((x) => x.toLowerCase().includes(tagFilter))) continue;
      if (q && !p.name.toLowerCase().includes(q) && !p.category.toLowerCase().includes(q)) continue;
      matches.push(serializeCatalogProp(p));
    }
  }

  if (include('effects')) {
    for (const e of catalog.effects.effects) {
      if (catFilter && !e.group.toLowerCase().includes(catFilter)) continue;
      if (typeFilter && e.type.toLowerCase() !== typeFilter) continue;
      if (tagFilter) continue;
      if (q && !e.name.toLowerCase().includes(q) && !e.group.toLowerCase().includes(q)) continue;
      matches.push(serializeCatalogEffect(e));
    }
  }

  return {
    ok: true,
    total: matches.length,
    offset,
    limit,
    items: matches.slice(offset, offset + limit),
  };
}

// ============================================================================
// Playtest Normalization
// ============================================================================

export function runPlaytest(level: Level): PlaytestResult {
  try {
    const raw = analyzePlayability(level);
    let grid: PlaytestCellValue[] | null = null;
    if (raw.grid && typeof raw.grid === 'object' && 'rows' in raw.grid && Array.isArray(raw.grid.rows)) {
      const flat: PlaytestCellValue[] = [];
      for (const row of raw.grid.rows) {
        if (typeof row === 'string') {
          for (let i = 0; i < row.length; i++) {
            flat.push((row.charCodeAt(i) - 48) as PlaytestCellValue);
          }
        } else if (Array.isArray(row)) {
          for (const v of row) flat.push((Number(v) || 0) as PlaytestCellValue);
        }
      }
      grid = flat;
    } else if (raw.grid instanceof Uint8Array || ArrayBuffer.isView(raw.grid)) {
      grid = Array.from(raw.grid as Uint8Array) as PlaytestCellValue[];
    } else if (Array.isArray(raw.grid)) {
      grid = (Array.isArray(raw.grid[0]) ? (raw.grid as number[][]).flat() : raw.grid) as PlaytestCellValue[];
    } else if (typeof raw.grid === 'string') {
      grid = Array.from(raw.grid, (ch) => (Number(ch) || 0) as PlaytestCellValue);
    }

    return {
      available: true,
      score: raw.score ?? null,
      ...(raw.grade ? { grade: raw.grade } : {}),
      summary: raw.summary ?? '',
      stats: (raw.stats as unknown as PlaytestStats) ?? null,
      entrances: (raw.entrances as unknown as PlaytestEntranceReport[]) ?? null,
      reachabilityPairs: (raw.reachabilityPairs as unknown as PlaytestReachabilityPair[]) ?? null,
      issues: (Array.isArray(raw.issues) ? raw.issues : []) as unknown as PlaytestIssue[],
      grid,
    };
  } catch (err) {
    return {
      available: false,
      score: null,
      summary: `Playtest error: ${(err as Error).message}`,
      stats: null,
      entrances: null,
      reachabilityPairs: null,
      issues: [],
      grid: null,
    };
  }
}

// ============================================================================
// Palettes & Rendered Screens & Panorama Stitcher
// ============================================================================

export function listAvailablePalettes(config: RainedResolvedConfig): PaletteIndexPayload {
  const dirs = [
    config.rainWorldDir
      ? path.join(config.rainWorldDir, 'RainWorld_Data', 'StreamingAssets', 'palettes')
      : null,
    config.rainedDir ? path.join(config.rainedDir, 'config', 'palettes') : null,
    config.assetsDir ? path.join(config.assetsDir, 'palettes') : null,
  ].filter((d): d is string => Boolean(d));

  const ids = new Set<number>();
  let effectColors: Array<{ index: number; name: string }> = [];
  let hasEffectColorsPng = false;

  for (const dir of dirs) {
    if (!fs.existsSync(dir)) continue;
    let files: string[];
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

  if (effectColors.length === 0) {
    effectColors = EFFECT_COLOR_NAMES.map((e) => ({ index: e.index, name: e.name }));
  }

  return {
    indices: [...ids].sort((a, b) => a - b),
    effectColors,
    hasEffectColorsPng,
  };
}

export function decodePaletteJson(id: string, config: RainedResolvedConfig): PaletteDataResponse {
  const cleanId = String(id ?? '').trim();
  if (!/^-?\d+$|^effectcolors$|^[a-zA-Z0-9_-]{1,40}$/.test(cleanId)) {
    throw new HttpError(400, `Invalid palette id '${cleanId}'`);
  }

  let palPath: string | undefined;
  if (cleanId.toLowerCase() === 'effectcolors') {
    const ecCandidates = [
      config.rainWorldDir
        ? path.join(config.rainWorldDir, 'RainWorld_Data', 'StreamingAssets', 'palettes', 'effectcolors.png')
        : null,
    ].filter((c): c is string => Boolean(c));
    palPath = ecCandidates.find((c) => fs.existsSync(c));
    if (!palPath) {
      throw new HttpError(404, 'effectcolors.png not found in Rain World palettes directory');
    }
  } else {
    try {
      palPath = resolvePalettePath(cleanId, config);
    } catch (err) {
      throw new HttpError(404, (err as Error).message);
    }
  }

  const img = decodePng(fs.readFileSync(palPath));
  const rows: Array<Array<[number, number, number, number]>> = new Array(img.height);
  for (let y = 0; y < img.height; y++) {
    const row: Array<[number, number, number, number]> = new Array(img.width);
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

  const swatches =
    img.height >= 8 && img.width >= 30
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
    ok: true,
    id: /^-?\d+$/.test(cleanId) ? Number(cleanId) : cleanId,
    fileName: path.basename(palPath),
    width: img.width,
    height: img.height,
    channels: 4,
    rows,
    swatches,
  };
}

export interface InternalScreenEntry extends RenderedScreenInfo {
  fullPath: string;
  dir: string;
}

export function getAllowedScreenDirs(paths: {
  renderedDir: string;
  projectDir: string;
  roomPath: string | null;
}): string[] {
  const dirs: string[] = [];
  const addDir = (d: string | null) => {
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
  addDir(paths.renderedDir);
  addDir(path.join(paths.projectDir, 'rendered'));
  if (paths.roomPath) addDir(path.join(path.dirname(paths.roomPath), 'rendered'));
  addDir(path.join(paths.projectDir, 'mod', 'levels'));
  if (paths.roomPath) addDir(path.dirname(paths.roomPath));
  return dirs;
}

export function scanRenderedScreens(paths: {
  renderedDir: string;
  projectDir: string;
  roomPath: string | null;
}): { list: InternalScreenEntry[]; byName: Map<string, InternalScreenEntry> } {
  const dirs = getAllowedScreenDirs(paths);
  const roomBase = paths.roomPath
    ? path.basename(paths.roomPath, path.extname(paths.roomPath)).toLowerCase()
    : null;
  const seen = new Map<string, InternalScreenEntry>();
  const list: InternalScreenEntry[] = [];

  for (const dir of dirs) {
    let entries: fs.Dirent[];
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      continue;
    }
    for (const ent of entries) {
      if (!ent.isFile() || !ent.name.toLowerCase().endsWith('.png')) continue;
      const lower = ent.name.toLowerCase();
      if (
        roomBase &&
        lower === `${roomBase}.png` &&
        paths.roomPath &&
        path.resolve(dir) === path.resolve(path.dirname(paths.roomPath))
      ) {
        continue;
      }
      const isThumb = lower.includes('thumb');
      const isPreview = lower.includes('preview') || lower.includes('panorama');
      const screenMatch = ent.name.match(/^(.+)_(\d+)\.png$/i);
      const isDrizzleScreen = Boolean(screenMatch) && !isThumb && !isPreview;
      if (seen.has(ent.name)) continue;

      const fullPath = path.join(dir, ent.name);
      let hdr: { width: number; height: number; byteLength: number };
      try {
        hdr = readPngHeader(fs.readFileSync(fullPath));
      } catch {
        continue;
      }
      if (
        paths.roomPath &&
        path.resolve(dir) === path.resolve(path.dirname(paths.roomPath)) &&
        !isDrizzleScreen
      ) {
        continue;
      }

      const item: InternalScreenEntry = {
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

export function toPublicScreens(list: InternalScreenEntry[]): RenderedScreenInfo[] {
  return list.map((s) => ({
    file: s.file,
    width: s.width,
    height: s.height,
    bytes: s.bytes,
    screenIndex: s.screenIndex,
    isDrizzleScreen: s.isDrizzleScreen,
    isPreview: s.isPreview,
    isThumb: s.isThumb,
  }));
}

export function buildArenaPanorama(
  level: Level | null,
  paths: { renderedDir: string; projectDir: string; roomPath: string | null },
  config: RainedResolvedConfig,
  req: PanoramaRequest = {}
): PanoramaResponse {
  const { list: allScreens } = scanRenderedScreens(paths);
  const drizzleScreens = allScreens.filter((s) => s.isDrizzleScreen);

  if (drizzleScreens.length === 0) {
    throw new HttpError(404, 'No Drizzle-rendered screen PNGs found to stitch. Run Drizzle Render first.');
  }

  // Filter to screens matching the primary room prefix if multiple prefixes exist
  const firstPrefix = drizzleScreens[0].file.replace(/_\d+\.png$/i, '').toLowerCase();
  const targetScreens = drizzleScreens
    .filter((s) => s.file.replace(/_\d+\.png$/i, '').toLowerCase() === firstPrefix)
    .sort((a, b) => (a.screenIndex ?? 0) - (b.screenIndex ?? 0));

  const decoded = targetScreens.map((s) => ({
    info: s,
    img: decodePng(fs.readFileSync(s.fullPath)),
  }));

  // Compute pixel placements from level.cameras (exact 20px/tile alignment) or 2-col fallback
  const placements = decoded.map((d, idx) => {
    const camIdx = d.info.screenIndex !== null ? d.info.screenIndex - 1 : idx;
    const cam = level?.cameras?.[camIdx];
    if (cam) {
      return {
        ...d,
        px: Math.round(cam.x * TILE_PIXEL_SIZE),
        py: Math.round(cam.y * TILE_PIXEL_SIZE),
      };
    }
    const cols = decoded.length >= 2 ? 2 : 1;
    const col = idx % cols;
    const row = Math.floor(idx / cols);
    return {
      ...d,
      px: col * CAMERA_SIZE.width * TILE_PIXEL_SIZE,
      py: row * CAMERA_SIZE.height * TILE_PIXEL_SIZE,
    };
  });

  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const p of placements) {
    if (p.px < minX) minX = p.px;
    if (p.py < minY) minY = p.py;
    if (p.px + p.img.width > maxX) maxX = p.px + p.img.width;
    if (p.py + p.img.height > maxY) maxY = p.py + p.img.height;
  }

  const panW = Math.max(1, maxX - minX);
  const panH = Math.max(1, maxY - minY);
  const panRgb = new Uint8Array(panW * panH * 3);
  // Fill unused canvas area with white (Rain World Drizzle sky sentinel)
  panRgb.fill(255);

  for (const p of placements) {
    const ox = p.px - minX;
    const oy = p.py - minY;
    const { width: sw, height: sh, channels, data } = p.img;
    for (let y = 0; y < sh; y++) {
      const dy = oy + y;
      if (dy < 0 || dy >= panH) continue;
      for (let x = 0; x < sw; x++) {
        const dx = ox + x;
        if (dx < 0 || dx >= panW) continue;
        const si = (y * sw + x) * channels;
        const di = (dy * panW + dx) * 3;
        if (channels === 1) {
          const v = data[si];
          panRgb[di] = v;
          panRgb[di + 1] = v;
          panRgb[di + 2] = v;
        } else {
          panRgb[di] = data[si];
          panRgb[di + 1] = data[si + 1];
          panRgb[di + 2] = data[si + 2];
        }
      }
    }
  }

  fs.mkdirSync(paths.renderedDir, { recursive: true });
  const rawFile = `${firstPrefix}_panorama.png`;
  const rawPath = path.join(paths.renderedDir, rawFile);
  fs.writeFileSync(rawPath, encodePng(panW, panH, 3, panRgb));

  let previewFile: string | null = null;
  if (req.applyPalette || req.palette !== undefined) {
    const resolvedSettings = resolveArenaSettingsFiles(paths.projectDir, paths.roomPath);
    const settingsPal = resolvedSettings.settingsExists
      ? parseArenaSettingsPalette(resolvedSettings.settingsPath)
      : null;

    const palette = req.palette ?? settingsPal?.palette ?? 0;
    const fadePalette = req.fadePalette !== undefined ? req.fadePalette : (settingsPal?.fadePalette ?? null);
    const fadeStrength = req.fadeStrength ?? settingsPal?.fadeStrength ?? 0;
    const effectColorA = req.effectColorA ?? settingsPal?.effectColorA ?? 1;
    const effectColorB = req.effectColorB ?? settingsPal?.effectColorB ?? 4;
    const darkness = req.darkness ?? 0;

    previewFile = `${firstPrefix}_panorama_preview_p${palette}.png`;
    const previewPath = path.join(paths.renderedDir, previewFile);
    renderPalettePreview({
      renderedPngPath: rawPath,
      outputPath: previewPath,
      palette,
      fadePalette,
      fadeStrength,
      effectColorA,
      effectColorB,
      darkness,
      config,
    });
  }

  const updated = scanRenderedScreens(paths);

  return {
    ok: true,
    rawFile,
    previewFile,
    width: panW,
    height: panH,
    screenCount: placements.length,
    screens: toPublicScreens(updated.list),
  };
}

// ============================================================================
// Snapshots, Feedback Pins & UAT Checklist
// ============================================================================

export function createSnapshotSafe(
  roomPath: string,
  options: { label?: string; workflowDir: string; notes?: string }
): SnapshotEntry {
  return createSnapshot(roomPath, options);
}

export function listSnapshotsSafe(
  roomPath: string | null,
  workflowDir: string
): Array<SnapshotEntry & { snapshotLightmapPath?: string | null }> {
  try {
    return listSnapshots(roomPath, { workflowDir, limit: 100 });
  } catch {
    return [];
  }
}

export function readPins(workflowDir: string): FeedbackPin[] {
  const p = path.join(workflowDir, 'feedback.json');
  if (!fs.existsSync(p)) return [];
  try {
    const raw = JSON.parse(fs.readFileSync(p, 'utf8'));
    if (Array.isArray(raw)) return raw as FeedbackPin[];
    if (raw && Array.isArray(raw.pins)) return raw.pins as FeedbackPin[];
    return [];
  } catch {
    return [];
  }
}

export function writePins(workflowDir: string, pins: FeedbackPin[]): FeedbackPin[] {
  const p = path.join(workflowDir, 'feedback.json');
  let existing: Record<string, unknown> = {};
  if (fs.existsSync(p)) {
    try {
      const parsed = JSON.parse(fs.readFileSync(p, 'utf8'));
      if (parsed && !Array.isArray(parsed) && typeof parsed === 'object') {
        existing = parsed as Record<string, unknown>;
      }
    } catch {
      existing = {};
    }
  }
  const payload = {
    ...existing,
    schemaVersion: existing.schemaVersion ?? 1,
    version: existing.version ?? 1,
    updatedAt: new Date().toISOString(),
    pins,
  };
  writeJsonAtomic(p, payload);
  return pins;
}

export function buildDefaultArenaUat(): UatState {
  const items: UatItem[] = [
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
      description: 'Verify thumbnail renders crisply and arena loads into active match.',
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
    schemaVersion: 1,
    version: 1,
    modType: 'arena',
    generatedDefault: true,
    updatedAt: null,
    items,
  };
}

export function readUat(workflowDir: string): UatState {
  const p = path.join(workflowDir, 'uat.json');
  if (!fs.existsSync(p)) return buildDefaultArenaUat();
  try {
    const raw = JSON.parse(fs.readFileSync(p, 'utf8'));
    const rawItems: Array<Record<string, unknown>> = Array.isArray(raw)
      ? raw
      : Array.isArray(raw?.items)
        ? raw.items
        : [];
    const items: UatItem[] = rawItems.map((it, idx) => {
      const status = (it.status || (it.checked ? 'pass' : 'pending')) as UatStatus;
      const desc =
        String(it.description || '') ||
        [it.instructions, it.howToTest, it.expected].filter(Boolean).map(String).join(' — ');
      return {
        id: String(it.id || `uat-${idx + 1}`),
        category: String(it.category || it.phase || 'General'),
        title: String(it.title || it.label || it.text || `Check #${idx + 1}`),
        description: desc,
        status,
        checked: status === 'pass',
        notes: String(it.notes || ''),
        updatedAt: it.updatedAt ? String(it.updatedAt) : null,
      };
    });
    return {
      schemaVersion: Number(raw?.schemaVersion || 1),
      version: Number(raw?.version || 1),
      modType: 'arena',
      generatedDefault: false,
      updatedAt: raw?.updatedAt ? String(raw.updatedAt) : null,
      items,
    };
  } catch {
    return buildDefaultArenaUat();
  }
}

export function writeUat(workflowDir: string, uatData: UatState): UatState {
  const p = path.join(workflowDir, 'uat.json');
  const payload = {
    schemaVersion: uatData.schemaVersion ?? 1,
    version: uatData.version ?? 1,
    modType: 'arena' as const,
    updatedAt: new Date().toISOString(),
    items: uatData.items.map((it) => {
      const status: UatStatus = it.status || (it.checked ? 'pass' : 'pending');
      return {
        id: it.id,
        category: it.category || 'General',
        title: it.title,
        description: it.description || '',
        status,
        checked: status === 'pass',
        notes: it.notes || '',
        updatedAt: it.updatedAt ?? null,
      };
    }),
  };
  writeJsonAtomic(p, payload);
  return { ...payload, generatedDefault: false };
}

export function getBridgeStatusWithInstall(configOverrides: RainedConfigOverrides = {}): BridgeStatus {
  const status = getBridgeStatus(configOverrides);
  let install = null;
  try {
    install = checkBridgeInstall(configOverrides);
  } catch {
    install = null;
  }
  return { ...status, install };
}
