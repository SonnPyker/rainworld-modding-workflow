/**
 * Authentic Rain World `LevelColor` 32x16 Palette LUT Room Renderer.
 *
 * Loads real Rain World 1400x800 Drizzle-rendered room PNGs (`/api/preview-rooms/:id.png`)
 * and real 32x16 `palette*.png` (`/api/palettes/:index`) images, shading every pixel
 * through Rain World's exact sunlit/shaded 30-depth-layer LUT, darkness night-ramp
 * interpolation (rows 0..7 -> rows 8..15), atmospheric fog, and palette water meniscus.
 */

import { API_ROUTES, ENVIRONMENT_PALETTE_THEMES } from '@shared/constants';
import type { RainWorldPaletteColors, RainWorldPaletteInfo } from '@shared/types';

export interface LoadedImageBuffer {
  width: number;
  height: number;
  data: Uint8ClampedArray;
}

export interface RoomPlayableBounds {
  /** Good open-air center point for flying / hovering creatures. */
  centerX: number;
  centerY: number;
  /** Playable solid floor Y coordinate near center of room for ground creatures & Slugcat. */
  floorY: number;
  /** X coordinate for 1:1 Survivor Slugcat standing spot. */
  slugcatX: number;
  /** X coordinate for reference Lantern Mouse. */
  mouseX: number;
  mouseY: number;
}

export interface RoomRenderOptions {
  roomId: string;
  paletteIndex: number;
  paletteInfo?: RainWorldPaletteInfo | null;
  darkness: number;
  fogBoost: number;
  waterEnabled: boolean;
  /** Fraction of room height submerged from bottom (0.05..0.65). */
  waterHeightFraction: number;
}

export interface ShadedRoomResult {
  canvas: HTMLCanvasElement;
  paletteColors: RainWorldPaletteColors;
  width: number;
  height: number;
  bounds: RoomPlayableBounds;
  renderMs: number;
  isProcedural: boolean;
}

export const PROCEDURAL_ROOM_ID = 'procedural' as const;
const DEFAULT_ROOM_W = 1400;
const DEFAULT_ROOM_H = 800;

const paletteImageCache = new Map<number, LoadedImageBuffer>();
const palettePromiseCache = new Map<number, Promise<LoadedImageBuffer | null>>();

const roomImageCache = new Map<string, LoadedImageBuffer>();
const roomPromiseCache = new Map<string, Promise<LoadedImageBuffer | null>>();
const roomBoundsCache = new Map<string, RoomPlayableBounds>();

let proceduralRoomBuffer: LoadedImageBuffer | null = null;

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

function rgbToHex(r: number, g: number, b: number): string {
  const rr = clamp(Math.round(r), 0, 255).toString(16).padStart(2, '0');
  const gg = clamp(Math.round(g), 0, 255).toString(16).padStart(2, '0');
  const bb = clamp(Math.round(b), 0, 255).toString(16).padStart(2, '0');
  return `#${rr}${gg}${bb}`;
}

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  if (clean.length < 6) return [24, 28, 36];
  return [
    parseInt(clean.slice(0, 2), 16) || 0,
    parseInt(clean.slice(2, 4), 16) || 0,
    parseInt(clean.slice(4, 6), 16) || 0,
  ];
}

function loadPngToBuffer(url: string): Promise<LoadedImageBuffer | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      try {
        const w = img.naturalWidth || img.width;
        const h = img.naturalHeight || img.height;
        if (!w || !h) {
          resolve(null);
          return;
        }
        const off = document.createElement('canvas');
        off.width = w;
        off.height = h;
        const ctx = off.getContext('2d', { willReadFrequently: true });
        if (!ctx) {
          resolve(null);
          return;
        }
        ctx.drawImage(img, 0, 0);
        const imgData = ctx.getImageData(0, 0, w, h);
        resolve({ width: w, height: h, data: imgData.data });
      } catch {
        resolve(null);
      }
    };
    img.onerror = () => resolve(null);
    img.src = url;
  });
}

export async function loadRainWorldPalettePng(
  paletteIndex: number,
): Promise<LoadedImageBuffer | null> {
  const cached = paletteImageCache.get(paletteIndex);
  if (cached) return cached;

  let pending = palettePromiseCache.get(paletteIndex);
  if (!pending) {
    pending = loadPngToBuffer(API_ROUTES.PALETTE_PNG(paletteIndex)).then((buf) => {
      if (buf && buf.width >= 30 && buf.height >= 8) {
        paletteImageCache.set(paletteIndex, buf);
        return buf;
      }
      palettePromiseCache.delete(paletteIndex);
      return null;
    });
    palettePromiseCache.set(paletteIndex, pending);
  }
  return pending;
}

export async function loadRainWorldRoomPng(roomId: string): Promise<LoadedImageBuffer | null> {
  if (roomId === PROCEDURAL_ROOM_ID) {
    return getProceduralDrizzleChamber();
  }
  const cached = roomImageCache.get(roomId);
  if (cached) return cached;

  let pending = roomPromiseCache.get(roomId);
  if (!pending) {
    pending = loadPngToBuffer(API_ROUTES.PREVIEW_ROOM_PNG(roomId)).then((buf) => {
      if (buf && buf.width >= 200 && buf.height >= 200) {
        roomImageCache.set(roomId, buf);
        return buf;
      }
      roomPromiseCache.delete(roomId);
      return null;
    });
    roomPromiseCache.set(roomId, pending);
  }
  return pending;
}

/**
 * Generates a Drizzle-encoded 1400x800 procedural Rain World chamber using genuine
 * Rain World R-channel depth/sunlight encoding so all 38 real palettes shade it accurately.
 */
export function getProceduralDrizzleChamber(): LoadedImageBuffer {
  if (proceduralRoomBuffer) return proceduralRoomBuffer;

  const w = DEFAULT_ROOM_W;
  const h = DEFAULT_ROOM_H;
  const data = new Uint8ClampedArray(w * h * 4);

  const setPx = (x: number, y: number, r: number, g: number, b: number) => {
    if (x < 0 || x >= w || y < 0 || y >= h) return;
    const i = (y * w + x) * 4;
    data[i] = r;
    data[i + 1] = g;
    data[i + 2] = b;
    data[i + 3] = 255;
  };

  // Encode Rain World Drizzle R value:
  // sunlit: 91 + shadeGroup*30 + depth (depth 0..29, shadeGroup 0=C0,1=C1,2=C2)
  // shaded: 1 + shadeGroup*30 + depth
  const encodeR = (depth: number, shadeGroup: 0 | 1 | 2, sunlit: boolean) =>
    (sunlit ? 91 : 1) + shadeGroup * 30 + clamp(depth, 0, 29);

  // Fill sky
  for (let i = 0; i < data.length; i += 4) {
    data[i] = 255;
    data[i + 1] = 255;
    data[i + 2] = 255;
    data[i + 3] = 255;
  }

  const fillRectEncoded = (
    x0: number,
    y0: number,
    rw: number,
    rh: number,
    depth: number,
    shadeGroup: 0 | 1 | 2,
    sunlit: boolean,
    bevelTop = false,
  ) => {
    const rMain = encodeR(depth, shadeGroup, sunlit);
    const rTop = encodeR(Math.max(0, depth - 1), shadeGroup, true);
    const rShade = encodeR(Math.min(29, depth + 2), shadeGroup, false);
    const x1 = Math.min(w, Math.round(x0 + rw));
    const y1 = Math.min(h, Math.round(y0 + rh));
    const sx = Math.max(0, Math.round(x0));
    const sy = Math.max(0, Math.round(y0));
    for (let y = sy; y < y1; y++) {
      for (let x = sx; x < x1; x++) {
        let r = rMain;
        if (bevelTop && y - sy < 5) r = rTop;
        else if (y1 - y <= 4) r = rShade;
        // Subtle 20px industrial tile seam lines
        else if (x % 40 === 0 || y % 40 === 0) {
          r = encodeR(Math.min(29, depth + 2), shadeGroup, sunlit && (y - sy) < 12);
        }
        setPx(x, y, r, 0, 0);
      }
    }
  };

  // Layer 3 distant mega-pillars & trusses (depth 23..28)
  for (let px = 80; px < w; px += 220) {
    fillRectEncoded(px, 0, 64, h, 26, 2, false);
    fillRectEncoded(px + 64, 0, 14, h, 24, 2, true);
  }
  // Distant horizontal catwalk beam
  fillRectEncoded(0, 190, w, 32, 23, 1, false, true);
  fillRectEncoded(0, 500, w, 24, 25, 2, false, true);

  // Layer 2 midground industrial arches, pipes, machinery walls (depth 12..18)
  fillRectEncoded(0, 0, 180, h, 14, 1, false);
  fillRectEncoded(w - 180, 0, 180, h, 14, 1, false);
  fillRectEncoded(0, 0, w, 120, 15, 1, false);
  // Central arched support ribs
  for (let x = 220; x <= 1120; x += 300) {
    fillRectEncoded(x, 120, 44, 520, 16, 1, x < 700);
    fillRectEncoded(x - 16, 120, 76, 36, 13, 0, true, true);
  }
  // Background pipes
  for (let py = 260; py <= 320; py += 24) {
    fillRectEncoded(160, py, w - 320, 10, 18, 0, true, true);
  }

  // Layer 1 foreground platforms, climbs & poles (depth 2..8 + solid black R=0)
  // Top ceiling rim
  fillRectEncoded(0, 0, w, 58, 3, 0, false);
  // Left wall & right wall masonry
  fillRectEncoded(0, 0, 96, h, 2, 0, false);
  fillRectEncoded(w - 96, 0, 96, h, 2, 0, false);

  // Elevated left perch (for Lantern Mouse / ambushes)
  fillRectEncoded(140, 420, 220, 38, 4, 0, true, true);
  // Elevated right perch
  fillRectEncoded(1040, 360, 220, 36, 4, 0, true, true);

  // Main playable floor at y = 640 (20px tile aligned!)
  fillRectEncoded(0, 640, w, 160, 3, 0, true, true);

  // Foreground solid black interior fill (R=0) leaving crisp 6px sunlit rim
  const fillSolidBlack = (x0: number, y0: number, rw: number, rh: number) => {
    const x1 = Math.min(w, Math.round(x0 + rw));
    const y1 = Math.min(h, Math.round(y0 + rh));
    for (let y = Math.max(0, Math.round(y0)); y < y1; y++) {
      for (let x = Math.max(0, Math.round(x0)); x < x1; x++) {
        setPx(x, y, 0, 0, 0);
      }
    }
  };
  fillSolidBlack(0, 650, w, 150);
  fillSolidBlack(0, 0, 76, h);
  fillSolidBlack(w - 76, 0, 76, h);
  fillSolidBlack(0, 0, w, 40);
  fillSolidBlack(148, 430, 204, 22);
  fillSolidBlack(1048, 370, 204, 20);

  // Classic Rain World climbable vertical poles (4px wide, solid black + L1 rim)
  fillSolidBlack(398, 220, 4, 422);
  fillSolidBlack(998, 200, 4, 442);
  // Horizontal beam pole
  fillSolidBlack(400, 300, 240, 4);

  proceduralRoomBuffer = { width: w, height: h, data };
  return proceduralRoomBuffer;
}

/**
 * Synthesizes a valid 32x16 fallback palette buffer from RainWorldPaletteColors
 * so shading works instantaneously before `/api/palettes/:index` finishes downloading.
 */
function buildFallbackPaletteBuffer(info?: RainWorldPaletteInfo | null): LoadedImageBuffer {
  const w = 32;
  const h = 16;
  const data = new Uint8ClampedArray(w * h * 4);

  const fallbackTheme =
    ENVIRONMENT_PALETTE_THEMES.find((t) => t.paletteIndex === info?.index) ??
    ENVIRONMENT_PALETTE_THEMES[0];

  const sky = hexToRgb(info?.colors.sky ?? fallbackTheme.skyTop);
  const fog = hexToRgb(info?.colors.fog ?? fallbackTheme.skyBottom);
  const blk = hexToRgb(info?.colors.black ?? fallbackTheme.blackColor);
  const wSurf = hexToRgb(info?.colors.waterSurface ?? fallbackTheme.waterColor);
  const wDeep = hexToRgb(info?.colors.waterDeep ?? fallbackTheme.groundColor);
  const sun = hexToRgb(info?.colors.sunlight ?? fallbackTheme.bgSilhouette);
  const shd = hexToRgb(info?.colors.shade ?? fallbackTheme.midgroundTint);

  const set = (x: number, y: number, rgb: [number, number, number]) => {
    const i = (y * w + x) * 4;
    data[i] = clamp(Math.round(rgb[0]), 0, 255);
    data[i + 1] = clamp(Math.round(rgb[1]), 0, 255);
    data[i + 2] = clamp(Math.round(rgb[2]), 0, 255);
    data[i + 3] = 255;
  };

  for (let pass = 0; pass < 2; pass++) {
    const yOff = pass * 8;
    const dim = pass === 0 ? 1.0 : 0.28;
    const scale = (c: [number, number, number]): [number, number, number] => [
      blk[0] + (c[0] - blk[0]) * dim,
      blk[1] + (c[1] - blk[1]) * dim,
      blk[2] + (c[2] - blk[2]) * dim,
    ];

    set(0, yOff, scale(sky));
    set(1, yOff, scale(fog));
    set(2, yOff, blk);
    set(4, yOff, scale(wSurf));
    set(5, yOff, scale(wDeep));
    set(6, yOff, scale([(wSurf[0] + wDeep[0]) * 0.5, (wSurf[1] + wDeep[1]) * 0.5, (wSurf[2] + wDeep[2]) * 0.5]));
    set(7, yOff, scale([Math.min(255, wSurf[0] + 45), Math.min(255, wSurf[1] + 45), Math.min(255, wSurf[2] + 45)]));
    set(8, yOff, scale(wSurf));
    set(10, yOff, [240, 240, 240]);

    for (let d = 0; d < 30; d++) {
      const t = d / 29;
      for (let ri = 0; ri < 6; ri++) {
        const isSun = ri < 3;
        const base = isSun ? sun : shd;
        const shadeMul = ri % 3 === 0 ? 1.15 : ri % 3 === 1 ? 0.92 : 0.72;
        const c: [number, number, number] = [
          (base[0] * shadeMul) * (1 - t * 0.65) + fog[0] * (t * 0.65),
          (base[1] * shadeMul) * (1 - t * 0.65) + fog[1] * (t * 0.65),
          (base[2] * shadeMul) * (1 - t * 0.65) + fog[2] * (t * 0.65),
        ];
        set(d, yOff + 2 + ri, scale(c));
      }
    }
  }

  return { width: w, height: h, data };
}

function samplePal(pal: LoadedImageBuffer, x: number, y: number): [number, number, number] {
  const cx = clamp(x, 0, pal.width - 1);
  const cy = clamp(y, 0, pal.height - 1);
  const i = (cy * pal.width + cx) * 4;
  return [pal.data[i], pal.data[i + 1], pal.data[i + 2]];
}

function blendPal(
  pal: LoadedImageBuffer,
  x: number,
  y: number,
  dark: number,
): [number, number, number] {
  const day = samplePal(pal, x, y);
  if (pal.height < 16 || dark <= 0) return day;
  const night = samplePal(pal, x, y + 8);
  return [
    day[0] + (night[0] - day[0]) * dark,
    day[1] + (night[1] - day[1]) * dark,
    day[2] + (night[2] - day[2]) * dark,
  ];
}

/**
 * Scans a Drizzle room buffer to locate an open central cavity and a walkable solid floor
 * ledge so Slugcat & ground creatures stand naturally inside every one of the 12 rooms.
 */
export function detectRoomPlayableBounds(
  roomId: string,
  room: LoadedImageBuffer,
): RoomPlayableBounds {
  const cached = roomBoundsCache.get(roomId);
  if (cached) return cached;

  const w = room.width;
  const h = room.height;
  const d = room.data;

  const isForegroundSolid = (x: number, y: number): boolean => {
    const i = (y * w + x) * 4;
    const r = d[i];
    const g = d[i + 1];
    const b = d[i + 2];
    if (r === 255 && g === 255 && b === 255) return false; // sky
    if (r === 0) return true; // solid black L1 wall/floor
    const sunlit = r > 90;
    const rNorm = clamp(sunlit ? r - 91 : r - 1, 0, 89);
    const depth = rNorm % 30;
    return depth <= 3; // front L1 collision silhouette
  };

  // Search candidate columns near center for a clean open-to-solid floor transition
  let bestFloorY = Math.round(h * 0.78);
  let bestSlugX = Math.round(w * 0.34);
  let foundFloor = false;

  const candidateXs = [
    Math.round(w * 0.35),
    Math.round(w * 0.42),
    Math.round(w * 0.5),
    Math.round(w * 0.58),
    Math.round(w * 0.28),
    Math.round(w * 0.68),
  ];

  for (const cx of candidateXs) {
    let openStreak = 0;
    for (let y = Math.round(h * 0.22); y < Math.round(h * 0.92); y += 2) {
      if (!isForegroundSolid(cx, y)) {
        openStreak += 2;
      } else {
        if (openStreak >= 90 && y >= h * 0.45) {
          // Verify horizontal ledge support (+/- 16px)
          const leftOk = isForegroundSolid(clamp(cx - 14, 0, w - 1), Math.min(h - 1, y + 6));
          const rightOk = isForegroundSolid(clamp(cx + 14, 0, w - 1), Math.min(h - 1, y + 6));
          if (leftOk && rightOk) {
            bestFloorY = y;
            bestSlugX = cx;
            foundFloor = true;
            break;
          }
        }
        openStreak = 0;
      }
    }
    if (foundFloor) break;
  }

  // Find a pleasant open spot above floorY for center creature showcase
  const centerX = Math.round(w * 0.52);
  const centerY = clamp(bestFloorY - 190, Math.round(h * 0.28), Math.round(h * 0.56));
  const mouseX = clamp(bestSlugX + Math.round(w * 0.32), Math.round(w * 0.22), Math.round(w * 0.8));
  const mouseY = bestFloorY;

  const bounds: RoomPlayableBounds = {
    centerX,
    centerY,
    floorY: bestFloorY,
    slugcatX: bestSlugX,
    mouseX,
    mouseY,
  };
  roomBoundsCache.set(roomId, bounds);
  return bounds;
}

/**
 * Renders the Rain World room buffer through the exact `LevelColor` 32x16 palette LUT shader
 * onto an offscreen canvas (reused if provided for zero GC churn).
 */
export async function renderShadedRoom(
  options: RoomRenderOptions,
  reuseCanvas?: HTMLCanvasElement | null,
): Promise<ShadedRoomResult> {
  const t0 = performance.now();
  const [loadedRoom, loadedPal] = await Promise.all([
    loadRainWorldRoomPng(options.roomId),
    loadRainWorldPalettePng(options.paletteIndex),
  ]);

  const isProcedural = !loadedRoom || options.roomId === PROCEDURAL_ROOM_ID;
  const room = loadedRoom ?? getProceduralDrizzleChamber();
  const pal = loadedPal ?? buildFallbackPaletteBuffer(options.paletteInfo);

  const canvas = reuseCanvas ?? document.createElement('canvas');
  if (canvas.width !== room.width || canvas.height !== room.height) {
    canvas.width = room.width;
    canvas.height = room.height;
  }

  const ctx = canvas.getContext('2d');
  const dark = clamp(options.darkness, 0, 1);
  const fogBoost = clamp(options.fogBoost, 0, 1);

  const skyCol = blendPal(pal, 0, 0, dark);
  const fogCol = blendPal(pal, 1, 0, dark);
  const blackCol = blendPal(pal, 2, 0, dark);
  const wSurfHi = blendPal(pal, 4, 0, dark);
  const wDeepDark = blendPal(pal, 5, 0, dark);
  const wBody = blendPal(pal, 6, 0, dark);
  const wFoam = blendPal(pal, 7, 0, dark);
  const wShine = blendPal(pal, 8, 0, dark);
  const shortcutCol = blendPal(pal, 10, 0, dark);
  const sunCol = blendPal(pal, 0, 4, dark);
  const shadeCol = blendPal(pal, 0, 7, dark);

  const paletteColors: RainWorldPaletteColors = {
    sky: rgbToHex(skyCol[0], skyCol[1], skyCol[2]),
    fog: rgbToHex(fogCol[0], fogCol[1], fogCol[2]),
    black: rgbToHex(blackCol[0], blackCol[1], blackCol[2]),
    shortcut: rgbToHex(shortcutCol[0], shortcutCol[1], shortcutCol[2]),
    waterSurface: rgbToHex(wSurfHi[0], wSurfHi[1], wSurfHi[2]),
    waterDeep: rgbToHex(wDeepDark[0], wDeepDark[1], wDeepDark[2]),
    sunlight: rgbToHex(sunCol[0], sunCol[1], sunCol[2]),
    shade: rgbToHex(shadeCol[0], shadeCol[1], shadeCol[2]),
  };

  if (ctx) {
    const outImg = ctx.createImageData(room.width, room.height);
    const out = outImg.data;
    const src = room.data;

    // Precompute 6 * 30 * 3 flattened LUT for zero-allocation pixel loop
    const lut = new Float32Array(6 * 30 * 3);
    let maxLutChannel = 0;
    for (let ri = 0; ri < 6; ri++) {
      for (let depth = 0; depth < 30; depth++) {
        const c = blendPal(pal, depth, 2 + ri, dark);
        const off = (ri * 30 + depth) * 3;
        lut[off] = c[0];
        lut[off + 1] = c[1];
        lut[off + 2] = c[2];
        if (c[0] > maxLutChannel) maxLutChannel = c[0];
        if (c[1] > maxLutChannel) maxLutChannel = c[1];
        if (c[2] > maxLutChannel) maxLutChannel = c[2];
      }
    }

    // Rain World fade-target dark palettes (-1, 10, 17, 31) store #010101 across all 30 depth columns
    // because in-game visibility comes from dynamic Unity lightmaps. Preserve subtle brooding depth
    // silhouettes scaled by darkness so architecture stays legible instead of a dead black box.
    const isPitchBlackFadePalette = maxLutChannel <= 5;
    if (isPitchBlackFadePalette) {
      const visScale = 1 - dark * 0.65;
      for (let ri = 0; ri < 6; ri++) {
        const isSun = ri < 3;
        const shadeGroupBoost = ri % 3 === 0 ? 1.0 : ri % 3 === 1 ? 0.78 : 0.58;
        const litBoost = isSun ? 1.35 : 0.78;
        for (let depth = 0; depth < 30; depth++) {
          const dT = depth / 29;
          // L1 foreground darker matte silhouette -> L2/L3 subtle cool twilight haze
          const baseR = (6 + dT * 12) * litBoost * shadeGroupBoost * visScale;
          const baseG = (8 + dT * 15) * litBoost * shadeGroupBoost * visScale;
          const baseB = (14 + dT * 24) * litBoost * shadeGroupBoost * visScale;
          const off = (ri * 30 + depth) * 3;
          lut[off] = Math.max(lut[off], baseR);
          lut[off + 1] = Math.max(lut[off + 1], baseG);
          lut[off + 2] = Math.max(lut[off + 2], baseB);
        }
      }
    }

    const w = room.width;
    const h = room.height;
    const invH = 1 / Math.max(1, h - 1);
    const darkSkyScale = isPitchBlackFadePalette ? 1 - dark * 0.65 : 0;
    const skyR = isPitchBlackFadePalette ? Math.max(skyCol[0], 12 * darkSkyScale) : skyCol[0];
    const skyG = isPitchBlackFadePalette ? Math.max(skyCol[1], 15 * darkSkyScale) : skyCol[1];
    const skyB = isPitchBlackFadePalette ? Math.max(skyCol[2], 24 * darkSkyScale) : skyCol[2];
    const fogR = isPitchBlackFadePalette ? Math.max(fogCol[0], 18 * darkSkyScale) : fogCol[0];
    const fogG = isPitchBlackFadePalette ? Math.max(fogCol[1], 22 * darkSkyScale) : fogCol[1];
    const fogB = isPitchBlackFadePalette ? Math.max(fogCol[2], 36 * darkSkyScale) : fogCol[2];
    const blkR = blackCol[0];
    const blkG = blackCol[1];
    const blkB = blackCol[2];

    const waterPxY = options.waterEnabled
      ? Math.round(h * (1 - clamp(options.waterHeightFraction, 0.05, 0.72)))
      : Number.POSITIVE_INFINITY;

    const waveOffset = options.waterEnabled ? new Float32Array(w) : null;
    if (waveOffset) {
      for (let x = 0; x < w; x++) {
        waveOffset[x] = Math.sin(x * 0.055) * 1.4 + Math.cos(x * 0.13) * 0.65;
      }
    }

    for (let y = 0; y < h; y++) {
      const skyGrad = y * invH * 0.28;
      const sr = skyR + (fogR - skyR) * skyGrad;
      const sg = skyG + (fogG - skyG) * skyGrad;
      const sb = skyB + (fogB - skyB) * skyGrad;
      const inWaterBand = options.waterEnabled && y >= waterPxY - 3;
      let i = y * w * 4;

      for (let x = 0; x < w; x++, i += 4) {
        const r = src[i];
        const g = src[i + 1];
        const b = src[i + 2];

        let cr: number;
        let cg: number;
        let cb: number;
        let isFrontL1 = false;

        if (r === 255 && g === 255 && b === 255) {
          cr = sr;
          cg = sg;
          cb = sb;
        } else if (r === 0) {
          cr = blkR;
          cg = blkG;
          cb = blkB;
          isFrontL1 = true;
        } else {
          const sunlit = r > 90;
          let rNorm = sunlit ? r - 91 : r - 1;
          if (rNorm < 0) rNorm = 0;
          else if (rNorm > 89) rNorm = 89;

          const depth = rNorm % 30;
          if (depth < 6) isFrontL1 = true;
          const shadeGroup = (rNorm / 30) | 0;
          const lutIdx = (sunlit ? 2 : 5) - shadeGroup;
          const lOff = (lutIdx * 30 + depth) * 3;
          cr = lut[lOff];
          cg = lut[lOff + 1];
          cb = lut[lOff + 2];

          if (depth >= 18 && fogBoost > 0) {
            const fMix = ((depth - 17) / 12) * fogBoost;
            cr += (fogR - cr) * fMix;
            cg += (fogG - cg) * fMix;
            cb += (fogB - cb) * fMix;
          }
        }

        // Authentic Rain World palette water surface & underwater absorption
        if (inWaterBand && waveOffset) {
          const effDy = y - waterPxY + waveOffset[x];
          if (effDy >= 0) {
            if (effDy < 3.2) {
              const crest = 1 - effDy / 3.2;
              const tr = wSurfHi[0] + (wFoam[0] - wSurfHi[0]) * crest * 0.55;
              const tg = wSurfHi[1] + (wFoam[1] - wSurfHi[1]) * crest * 0.55;
              const tb = wSurfHi[2] + (wFoam[2] - wSurfHi[2]) * crest * 0.55;
              const alpha = 0.72 + crest * 0.18;
              cr += (tr - cr) * alpha;
              cg += (tg - cg) * alpha;
              cb += (tb - cb) * alpha;
            } else if (effDy < 12) {
              const t = (effDy - 3.2) / 8.8;
              const tr = wShine[0] + (wBody[0] - wShine[0]) * t;
              const tg = wShine[1] + (wBody[1] - wShine[1]) * t;
              const tb = wShine[2] + (wBody[2] - wShine[2]) * t;
              const alpha = 0.62 - t * 0.1;
              cr += (tr - cr) * alpha;
              cg += (tg - cg) * alpha;
              cb += (tb - cb) * alpha;
            } else {
              const depthT = effDy >= 240 ? 1 : (effDy - 12) / 228;
              const wr = wBody[0] + (wDeepDark[0] - wBody[0]) * depthT * 0.65;
              const wg = wBody[1] + (wDeepDark[1] - wBody[1]) * depthT * 0.65;
              const wb = wBody[2] + (wDeepDark[2] - wBody[2]) * depthT * 0.65;
              const alpha = (isFrontL1 ? 0.36 : 0.52) + depthT * 0.24;
              cr += (wr - cr) * alpha;
              cg += (wg - cg) * alpha;
              cb += (wb - cb) * alpha;
            }
          }
        }

        out[i] = cr < 0 ? 0 : cr > 255 ? 255 : cr | 0;
        out[i + 1] = cg < 0 ? 0 : cg > 255 ? 255 : cg | 0;
        out[i + 2] = cb < 0 ? 0 : cb > 255 ? 255 : cb | 0;
        out[i + 3] = 255;
      }
    }

    ctx.putImageData(outImg, 0, 0);
  }

  const bounds = detectRoomPlayableBounds(
    isProcedural ? PROCEDURAL_ROOM_ID : options.roomId,
    room,
  );

  return {
    canvas,
    paletteColors,
    width: room.width,
    height: room.height,
    bounds,
    renderMs: performance.now() - t0,
    isProcedural,
  };
}
