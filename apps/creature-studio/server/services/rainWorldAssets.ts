/**
 * Strictly read-only Rain World `StreamingAssets` palette & preview room reader.
 *
 * - Confines every read strictly inside `<gameDir>/RainWorld_Data/StreamingAssets/`.
 * - Pure-Node 8-bit PNG decoder (RGB, RGBA, Indexed PLTE, Grayscale, filter types 0..4)
 *   for extracting authentic hex swatches from Rain World's 32x16 `palette*.png` LUTs.
 * - Allowlist-only room lookup against `CURATED_PREVIEW_ROOMS`.
 */

import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import {
  API_ROUTES,
  CURATED_PREVIEW_ROOMS,
  RAIN_WORLD_PALETTE_NAMES,
  type CuratedPreviewRoomSpec,
} from '../../shared/constants.js';
import type {
  PalettesListResponse,
  PreviewRoomInfo,
  PreviewRoomsResponse,
  RainWorldPaletteColors,
  RainWorldPaletteInfo,
} from '../../shared/types.js';
import type { StudioPaths } from './env.js';
import { HttpError, assertPathInsideRoot, validatePngBuffer } from './security.js';

const PNG_SIG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const PALETTE_FILE_RE = /^palette(-?\d+)\.png$/i;
const PALETTE_INDEX_RE = /^-?\d+$/;
const SAFE_ROOM_ID_RE = /^[a-zA-Z0-9_-]+$/;

const CURATED_ROOMS_BY_ID: ReadonlyMap<string, CuratedPreviewRoomSpec> = new Map(
  CURATED_PREVIEW_ROOMS.map((room) => [room.id, room]),
);

const paletteCacheByGameDir = new Map<string, RainWorldPaletteInfo[]>();
const roomCacheByGameDir = new Map<string, PreviewRoomInfo[]>();

export function clearRainWorldAssetCache(): void {
  paletteCacheByGameDir.clear();
  roomCacheByGameDir.clear();
}

interface DecodedPng {
  width: number;
  height: number;
  /** Flat RGBA bytes (length = width * height * 4). */
  rgba: Uint8Array;
}

function paethPredictor(a: number, b: number, c: number): number {
  const p = a + b - c;
  const pa = Math.abs(p - a);
  const pb = Math.abs(p - b);
  const pc = Math.abs(p - c);
  if (pa <= pb && pa <= pc) return a;
  if (pb <= pc) return b;
  return c;
}

/**
 * Pure-Node PNG decoder supporting standard non-interlaced 8-bit PNGs
 * (Color types 0=Gray, 2=RGB, 3=Indexed PLTE, 4=Gray+Alpha, 6=RGBA) across filter types 0..4.
 */
export function decodePngRgba(buffer: Buffer): DecodedPng {
  if (buffer.length < 33 || !buffer.subarray(0, 8).equals(PNG_SIG)) {
    throw new Error('Not a valid PNG buffer.');
  }

  let width = 0;
  let height = 0;
  let bitDepth = 0;
  let colorType = 0;
  let interlace = 0;
  let paletteChunk: Buffer | null = null;
  let trnsChunk: Buffer | null = null;
  const idatChunks: Buffer[] = [];

  let offset = 8;
  while (offset + 12 <= buffer.length) {
    const length = buffer.readUInt32BE(offset);
    const type = buffer.subarray(offset + 4, offset + 8).toString('ascii');
    const dataStart = offset + 8;
    const dataEnd = dataStart + length;
    if (dataEnd + 4 > buffer.length) break;

    const data = buffer.subarray(dataStart, dataEnd);
    if (type === 'IHDR') {
      width = data.readUInt32BE(0);
      height = data.readUInt32BE(4);
      bitDepth = data[8];
      colorType = data[9];
      interlace = data[12];
    } else if (type === 'PLTE') {
      paletteChunk = data;
    } else if (type === 'tRNS') {
      trnsChunk = data;
    } else if (type === 'IDAT') {
      idatChunks.push(data);
    } else if (type === 'IEND') {
      break;
    }

    offset = dataEnd + 4;
  }

  if (width <= 0 || height <= 0 || idatChunks.length === 0) {
    throw new Error('Malformed PNG: missing IHDR or IDAT.');
  }
  if (bitDepth !== 8 || interlace !== 0) {
    throw new Error(
      `Unsupported PNG format (bitDepth=${bitDepth}, interlace=${interlace}). Expected 8-bit non-interlaced.`,
    );
  }

  let bytesPerPixel: number;
  switch (colorType) {
    case 0:
      bytesPerPixel = 1;
      break;
    case 2:
      bytesPerPixel = 3;
      break;
    case 3:
      bytesPerPixel = 1;
      break;
    case 4:
      bytesPerPixel = 2;
      break;
    case 6:
      bytesPerPixel = 4;
      break;
    default:
      throw new Error(`Unsupported PNG colorType: ${colorType}`);
  }

  const inflated = zlib.inflateSync(Buffer.concat(idatChunks));
  const rowBytes = width * bytesPerPixel;
  const stride = rowBytes + 1;
  if (inflated.length < height * stride) {
    throw new Error('PNG IDAT stream truncated.');
  }

  const unfiltered = new Uint8Array(height * rowBytes);
  for (let y = 0; y < height; y++) {
    const filterType = inflated[y * stride];
    const srcRow = y * stride + 1;
    const dstRow = y * rowBytes;
    const prevRow = (y - 1) * rowBytes;

    for (let x = 0; x < rowBytes; x++) {
      const raw = inflated[srcRow + x];
      const left = x >= bytesPerPixel ? unfiltered[dstRow + x - bytesPerPixel] : 0;
      const up = y > 0 ? unfiltered[prevRow + x] : 0;
      const upLeft =
        y > 0 && x >= bytesPerPixel ? unfiltered[prevRow + x - bytesPerPixel] : 0;

      let recon: number;
      switch (filterType) {
        case 0:
          recon = raw;
          break;
        case 1:
          recon = (raw + left) & 0xff;
          break;
        case 2:
          recon = (raw + up) & 0xff;
          break;
        case 3:
          recon = (raw + ((left + up) >> 1)) & 0xff;
          break;
        case 4:
          recon = (raw + paethPredictor(left, up, upLeft)) & 0xff;
          break;
        default:
          throw new Error(`Unsupported PNG filter type: ${filterType}`);
      }
      unfiltered[dstRow + x] = recon;
    }
  }

  const rgba = new Uint8Array(width * height * 4);
  for (let i = 0; i < width * height; i++) {
    const dst = i * 4;
    if (colorType === 6) {
      const src = i * 4;
      rgba[dst] = unfiltered[src];
      rgba[dst + 1] = unfiltered[src + 1];
      rgba[dst + 2] = unfiltered[src + 2];
      rgba[dst + 3] = unfiltered[src + 3];
    } else if (colorType === 2) {
      const src = i * 3;
      rgba[dst] = unfiltered[src];
      rgba[dst + 1] = unfiltered[src + 1];
      rgba[dst + 2] = unfiltered[src + 2];
      rgba[dst + 3] = 255;
    } else if (colorType === 3) {
      const idx = unfiltered[i];
      if (paletteChunk && idx * 3 + 2 < paletteChunk.length) {
        rgba[dst] = paletteChunk[idx * 3];
        rgba[dst + 1] = paletteChunk[idx * 3 + 1];
        rgba[dst + 2] = paletteChunk[idx * 3 + 2];
        rgba[dst + 3] = trnsChunk && idx < trnsChunk.length ? trnsChunk[idx] : 255;
      } else {
        rgba[dst + 3] = 255;
      }
    } else if (colorType === 4) {
      const src = i * 2;
      const g = unfiltered[src];
      rgba[dst] = g;
      rgba[dst + 1] = g;
      rgba[dst + 2] = g;
      rgba[dst + 3] = unfiltered[src + 1];
    } else {
      const g = unfiltered[i];
      rgba[dst] = g;
      rgba[dst + 1] = g;
      rgba[dst + 2] = g;
      rgba[dst + 3] = 255;
    }
  }

  return { width, height, rgba };
}

function toHexByte(v: number): string {
  return Math.max(0, Math.min(255, Math.round(v)))
    .toString(16)
    .padStart(2, '0');
}

function sampleHex(img: DecodedPng, x: number, y: number, fallback: string): string {
  if (x < 0 || y < 0 || x >= img.width || y >= img.height) {
    return fallback;
  }
  const idx = (y * img.width + x) * 4;
  return `#${toHexByte(img.rgba[idx])}${toHexByte(img.rgba[idx + 1])}${toHexByte(img.rgba[idx + 2])}`;
}

export function extractPaletteColorsFromPng(buffer: Buffer): RainWorldPaletteColors {
  const img = decodePngRgba(buffer);
  return {
    sky: sampleHex(img, 0, 0, '#5b7268'),
    fog: sampleHex(img, 1, 0, '#899f8c'),
    black: sampleHex(img, 2, 0, '#090d0b'),
    waterSurface: sampleHex(img, 4, 0, '#4d8a96'),
    waterDeep: sampleHex(img, 5, 0, '#234a54'),
    shortcut: sampleHex(img, 10, 0, '#ffffff'),
    sunlight: sampleHex(img, 0, 4, '#6e8075'),
    shade: sampleHex(img, 0, 7, '#222b28'),
  };
}

function getStreamingAssetsDir(paths: StudioPaths): string {
  return path.join(paths.gameDir, 'RainWorld_Data', 'StreamingAssets');
}

function getPalettesDir(paths: StudioPaths): string {
  const streamingDir = getStreamingAssetsDir(paths);
  return assertPathInsideRoot(
    path.join(streamingDir, 'palettes'),
    streamingDir,
    'StreamingAssets palettes directory',
  );
}

export function listRainWorldPalettes(paths: StudioPaths): PalettesListResponse {
  const cacheKey = path.resolve(paths.gameDir);
  const cached = paletteCacheByGameDir.get(cacheKey);
  if (cached) {
    return { palettes: cached };
  }

  const palettesDir = getPalettesDir(paths);
  if (!fs.existsSync(palettesDir)) {
    return { palettes: [] };
  }

  const entries = fs.readdirSync(palettesDir);
  const parsed: RainWorldPaletteInfo[] = [];

  for (const fileName of entries) {
    const match = PALETTE_FILE_RE.exec(fileName);
    if (!match) continue;

    const index = Number.parseInt(match[1], 10);
    if (!Number.isFinite(index)) continue;

    const fullPath = assertPathInsideRoot(
      path.join(palettesDir, fileName),
      palettesDir,
      fileName,
    );

    let colors: RainWorldPaletteColors;
    try {
      const buf = fs.readFileSync(fullPath);
      colors = extractPaletteColorsFromPng(buf);
    } catch {
      continue;
    }

    const meta = RAIN_WORLD_PALETTE_NAMES[index];
    parsed.push({
      index,
      name: meta?.name ?? `Palette ${index}`,
      regionHint: meta?.regionHint ?? 'Custom',
      fileName,
      pngUrl: API_ROUTES.PALETTE_PNG(index),
      colors,
    });
  }

  parsed.sort((a, b) => a.index - b.index);
  paletteCacheByGameDir.set(cacheKey, parsed);
  return { palettes: parsed };
}

export function resolveRainWorldPalettePngPath(paths: StudioPaths, rawIndex: string): string {
  const trimmed = String(rawIndex ?? '').trim();
  if (!PALETTE_INDEX_RE.test(trimmed)) {
    throw new HttpError(
      400,
      `Invalid palette index "${rawIndex}". Expected an integer (e.g. -1, 0, 10).`,
    );
  }

  const index = Number.parseInt(trimmed, 10);
  if (!Number.isSafeInteger(index)) {
    throw new HttpError(400, `Invalid palette index "${rawIndex}".`);
  }

  const palettesDir = getPalettesDir(paths);
  const fileName = `palette${index}.png`;
  const fullPath = assertPathInsideRoot(
    path.join(palettesDir, fileName),
    palettesDir,
    fileName,
  );

  if (!fs.existsSync(fullPath)) {
    throw new HttpError(404, `Rain World palette "${fileName}" not found.`);
  }
  return fullPath;
}

export function listPreviewRooms(paths: StudioPaths): PreviewRoomsResponse {
  const cacheKey = path.resolve(paths.gameDir);
  const cached = roomCacheByGameDir.get(cacheKey);
  if (cached) {
    return { rooms: cached };
  }

  const streamingDir = getStreamingAssetsDir(paths);
  if (!fs.existsSync(streamingDir)) {
    return { rooms: [] };
  }

  const rooms: PreviewRoomInfo[] = [];
  for (const spec of CURATED_PREVIEW_ROOMS) {
    const fullPath = assertPathInsideRoot(
      path.join(streamingDir, spec.relativePath),
      streamingDir,
      spec.relativePath,
    );
    if (!fs.existsSync(fullPath)) continue;

    try {
      const headerBuf = Buffer.alloc(24);
      const fd = fs.openSync(fullPath, 'r');
      let bytesRead = 0;
      try {
        bytesRead = fs.readSync(fd, headerBuf, 0, 24, 0);
      } finally {
        fs.closeSync(fd);
      }
      if (bytesRead < 24) continue;

      const { width, height } = validatePngBuffer(headerBuf);
      rooms.push({
        id: spec.id,
        name: spec.name,
        region: spec.region,
        defaultPalette: spec.defaultPalette,
        defaultDarkness: spec.defaultDarkness,
        width,
        height,
        pngUrl: API_ROUTES.PREVIEW_ROOM_PNG(spec.id),
        sourcePath: spec.relativePath,
      });
    } catch {
      // Skip malformed/unreadable room PNGs gracefully
    }
  }

  roomCacheByGameDir.set(cacheKey, rooms);
  return { rooms };
}

export function resolvePreviewRoomPngPath(paths: StudioPaths, rawId: string): string {
  const id = String(rawId ?? '').trim();
  if (!id || !SAFE_ROOM_ID_RE.test(id)) {
    throw new HttpError(400, `Invalid preview room ID "${rawId}".`);
  }

  const spec = CURATED_ROOMS_BY_ID.get(id);
  if (!spec) {
    throw new HttpError(404, `Unknown preview room "${id}".`);
  }

  const streamingDir = getStreamingAssetsDir(paths);
  const fullPath = assertPathInsideRoot(
    path.join(streamingDir, spec.relativePath),
    streamingDir,
    spec.relativePath,
  );

  if (!fs.existsSync(fullPath)) {
    throw new HttpError(404, `Preview room asset for "${id}" not found on disk.`);
  }

  return fullPath;
}
