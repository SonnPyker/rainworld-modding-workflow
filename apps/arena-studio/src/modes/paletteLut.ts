/**
 * Pixel-exact Rain World `LevelColor` 60 FPS Palette LUT Compositor & Before/After Alignment Helpers.
 *
 * Ported & upgraded in strict TypeScript from `rained-mcp/src/workbench/ui.js` for Rain World Arena Studio.
 */

import { GEO_TYPE, OBJECT_TYPE, TILE_PIXEL_SIZE } from '@shared/constants';
import type {
  ArenaRoomPayload,
  PaletteDataResponse,
  RenderedScreenInfo,
} from '@shared/types';
import { getScreenUrl } from '@/api/client';

export interface DrizzleMetrics {
  skyPercent: number;
  l1Percent: number;
  l2Percent: number;
  l3Percent: number;
  sunlitPercent: number;
  c0Percent: number;
  c1Percent: number;
  c2Percent: number;
  effectPercent: number;
}

export interface LoadedRawScreen {
  key: string;
  label: string;
  width: number;
  height: number;
  data: Uint8ClampedArray;
  metrics: DrizzleMetrics;
  isFullRoom: boolean;
  isLiveDrizzle: boolean;
  cameraIndex: number | null;
  viewBounds?: { x0: number; y0: number; w: number; h: number };
}

export interface EffectColorLut {
  sun: Float32Array;
  shade: Float32Array;
}

export interface WaterOverlayOptions {
  hasWater: boolean;
  waterLevel: number;
  isWaterInFront: boolean;
  roomHeight: number;
  bufferBot: number;
  originTileY: number;
  tilePx: number;
}

export interface CompositeLutOptions {
  palA: PaletteDataResponse;
  palB: PaletteDataResponse | null;
  fade: number;
  darkness: number;
  ecImg: PaletteDataResponse | null;
  effectColorA: number;
  effectColorB: number;
  fogBoost?: number;
  water?: WaterOverlayOptions | null;
}

export function computeWaterOverlayForScreen(
  room: ArenaRoomPayload | null,
  screen: LoadedRawScreen | null
): WaterOverlayOptions | null {
  if (!room || !screen || !room.water.hasWater) return null;
  let originTileY = 0;
  let tilePx: number = TILE_PIXEL_SIZE;
  if (screen.isFullRoom && screen.viewBounds) {
    originTileY = screen.viewBounds.y0;
    tilePx = screen.width / Math.max(1, screen.viewBounds.w);
  } else {
    const camIdx = screen.cameraIndex ?? 0;
    const cam = room.cameras[camIdx] ?? room.cameras[0] ?? { x: 0, y: 0, width: 70, height: 40 };
    originTileY = cam.y;
    tilePx = screen.width / Math.max(1, cam.width || 70);
  }
  return {
    hasWater: room.water.hasWater,
    waterLevel: room.water.waterLevel,
    isWaterInFront: room.water.isWaterInFront,
    roomHeight: room.height,
    bufferBot: room.bufferTiles?.bot ?? 2,
    originTileY,
    tilePx,
  };
}

export function samplePalRow(
  pal: PaletteDataResponse,
  x: number,
  y: number
): [number, number, number, number] {
  const cy = Math.max(0, Math.min(pal.height - 1, y));
  const cx = Math.max(0, Math.min(pal.width - 1, x));
  return pal.rows[cy]?.[cx] ?? [0, 0, 0, 255];
}

export function blendPalRgb(
  palA: PaletteDataResponse,
  palB: PaletteDataResponse | null,
  fade: number,
  x: number,
  y: number,
  dark: number
): [number, number, number] {
  const dA = samplePalRow(palA, x, y);
  const nA = palA.height >= 16 ? samplePalRow(palA, x, y + 8) : dA;
  let r = dA[0] + (nA[0] - dA[0]) * dark;
  let g = dA[1] + (nA[1] - dA[1]) * dark;
  let b = dA[2] + (nA[2] - dA[2]) * dark;

  if (palB && fade > 0) {
    const dB = samplePalRow(palB, x, y);
    const nB = palB.height >= 16 ? samplePalRow(palB, x, y + 8) : dB;
    const br = dB[0] + (nB[0] - dB[0]) * dark;
    const bg = dB[1] + (nB[1] - dB[1]) * dark;
    const bb = dB[2] + (nB[2] - dB[2]) * dark;
    r += (br - r) * fade;
    g += (bg - g) * fade;
    b += (bb - b) * fade;
  }
  return [r, g, b];
}

export function buildEffectColorLut(
  ecImg: PaletteDataResponse | null,
  ecIdx: number
): EffectColorLut | null {
  if (!ecImg) return null;
  const colX = Math.max(0, Math.min(ecImg.width - 2, Math.trunc(ecIdx) * 2));
  const litF = samplePalRow(ecImg, colX, 0);
  const litB = samplePalRow(ecImg, colX, 1);
  const shdF = samplePalRow(ecImg, colX, 2);
  const shdB = samplePalRow(ecImg, colX, 3);

  const sun = new Float32Array(30 * 3);
  const shade = new Float32Array(30 * 3);
  for (let d = 0; d < 30; d++) {
    const t = d / 29;
    const o = d * 3;
    sun[o] = litF[0] + (litB[0] - litF[0]) * t;
    sun[o + 1] = litF[1] + (litB[1] - litF[1]) * t;
    sun[o + 2] = litF[2] + (litB[2] - litF[2]) * t;
    shade[o] = shdF[0] + (shdB[0] - shdF[0]) * t;
    shade[o + 1] = shdF[1] + (shdB[1] - shdF[1]) * t;
    shade[o + 2] = shdF[2] + (shdB[2] - shdF[2]) * t;
  }
  return { sun, shade };
}

export function sampleEffectColorSwatchCss(
  ecImg: PaletteDataResponse | null,
  ecIdx: number
): string {
  if (!ecImg) return '#22d3ee';
  const colX = Math.max(0, Math.min(ecImg.width - 2, Math.trunc(ecIdx) * 2));
  const [r, g, b] = samplePalRow(ecImg, colX, 0);
  return `rgb(${r}, ${g}, ${b})`;
}

export function computeDrizzleMetrics(
  data: Uint8ClampedArray,
  width: number,
  height: number
): DrizzleMetrics {
  const totalPx = Math.max(1, width * height);
  let skyPx = 0;
  let l1Px = 0;
  let l2Px = 0;
  let l3Px = 0;
  let sunlitPx = 0;
  let effectPx = 0;
  const cPx = [0, 0, 0];

  for (let i = 0; i < data.length; i += 4) {
    const r = data[i];
    const g = data[i + 1];
    const b = data[i + 2];
    if (r === 255 && g === 255 && b === 255) {
      skyPx++;
      continue;
    }
    if (r === 0) continue;

    const sunlit = r > 90;
    const rNorm = Math.max(0, Math.min(89, sunlit ? r - 91 : r - 1));
    const depth = rNorm % 30;
    const shadeGroup = (rNorm / 30) | 0;
    if (sunlit) sunlitPx++;
    cPx[shadeGroup]++;
    if (depth < 10) l1Px++;
    else if (depth < 20) l2Px++;
    else l3Px++;

    const ecMode = g & 3;
    if ((ecMode === 1 || ecMode === 2) && b > 0) effectPx++;
  }

  const archPx = Math.max(1, totalPx - skyPx);
  const pct = (v: number, den: number) => Number(((v * 100) / Math.max(1, den)).toFixed(1));
  return {
    skyPercent: pct(skyPx, totalPx),
    l1Percent: pct(l1Px, archPx),
    l2Percent: pct(l2Px, archPx),
    l3Percent: pct(l3Px, archPx),
    sunlitPercent: pct(sunlitPx, archPx),
    c0Percent: pct(cPx[0], archPx),
    c1Percent: pct(cPx[1], archPx),
    c2Percent: pct(cPx[2], archPx),
    effectPercent: pct(effectPx, archPx),
  };
}

export function compositeDrizzleToCanvas(
  canvas: HTMLCanvasElement,
  screen: LoadedRawScreen,
  options: CompositeLutOptions
): number {
  const t0 = performance.now();
  if (canvas.width !== screen.width || canvas.height !== screen.height) {
    canvas.width = screen.width;
    canvas.height = screen.height;
  }
  const ctx = canvas.getContext('2d');
  if (!ctx) return 0;

  const outImg = ctx.createImageData(screen.width, screen.height);
  const out = outImg.data;
  const src = screen.data;

  // Non-Drizzle static PNG: display verbatim
  if (!screen.isLiveDrizzle) {
    out.set(src);
    ctx.putImageData(outImg, 0, 0);
    return performance.now() - t0;
  }

  const { palA, palB, ecImg, effectColorA, effectColorB } = options;
  const fade = palB ? Math.max(0, Math.min(1, options.fade)) : 0;
  const dark = Math.max(0, Math.min(1, options.darkness));
  const fogBoost = options.fogBoost ?? 0;

  const skyCol = blendPalRgb(palA, palB, fade, 0, 0, dark);
  const fogCol = blendPalRgb(palA, palB, fade, 1, 0, dark);

  // Authentic Rain World palette water colors (row y=0: x=4 surface hi, x=5 deep dark, x=6 body, x=7 foam, x=8 shine)
  const waterOpt = options.water?.hasWater ? options.water : null;
  const waterPxY = waterOpt
    ? Math.round(
        (waterOpt.roomHeight - waterOpt.bufferBot - waterOpt.waterLevel - waterOpt.originTileY) *
          waterOpt.tilePx
      )
    : Number.POSITIVE_INFINITY;
  const waterInFront = Boolean(waterOpt?.isWaterInFront);
  const wSurfHi = waterOpt ? blendPalRgb(palA, palB, fade, 4, 0, dark) : null;
  const wDeepDark = waterOpt ? blendPalRgb(palA, palB, fade, 5, 0, dark) : null;
  const wBody = waterOpt ? blendPalRgb(palA, palB, fade, 6, 0, dark) : null;
  const wFoam = waterOpt ? blendPalRgb(palA, palB, fade, 7, 0, dark) : null;
  const wShine = waterOpt ? blendPalRgb(palA, palB, fade, 8, 0, dark) : null;

  // Flattened 6 * 30 * 3 LUT for tight zero-allocation inner loop
  const lut = new Float32Array(6 * 30 * 3);
  for (let ri = 0; ri < 6; ri++) {
    for (let d = 0; d < 30; d++) {
      const c = blendPalRgb(palA, palB, fade, d, 2 + ri, dark);
      const off = (ri * 30 + d) * 3;
      lut[off] = c[0];
      lut[off + 1] = c[1];
      lut[off + 2] = c[2];
    }
  }

  const ecA = buildEffectColorLut(ecImg, effectColorA);
  const ecB = buildEffectColorLut(ecImg, effectColorB);

  const w = screen.width;
  const h = screen.height;
  const invH = 1 / Math.max(1, h - 1);
  const skyR = skyCol[0];
  const skyG = skyCol[1];
  const skyB = skyCol[2];
  const fogR = fogCol[0];
  const fogG = fogCol[1];
  const fogB = fogCol[2];

  // Precompute subtle horizontal ripple profile for the water surface meniscus
  const waveOffset = waterOpt ? new Float32Array(w) : null;
  if (waveOffset) {
    for (let x = 0; x < w; x++) {
      waveOffset[x] = Math.sin(x * 0.055) * 1.4 + Math.cos(x * 0.13) * 0.65;
    }
  }

  for (let y = 0; y < h; y++) {
    const skyGrad = y * invH * 0.28;
    const sr = (skyR + (fogR - skyR) * skyGrad) | 0;
    const sg = (skyG + (fogG - skyG) * skyGrad) | 0;
    const sb = (skyB + (fogB - skyB) * skyGrad) | 0;
    const inWaterBand = waterOpt !== null && y >= waterPxY - 3;
    let i = y * w * 4;

    for (let x = 0; x < w; x++, i += 4) {
      const r = src[i];
      const g = src[i + 1];
      const b = src[i + 2];

      let cr: number;
      let cg: number;
      let cb: number;
      let isForegroundL1 = false;

      if (r === 255 && g === 255 && b === 255) {
        cr = sr;
        cg = sg;
        cb = sb;
      } else if (r === 0) {
        cr = 0;
        cg = 0;
        cb = 0;
        isForegroundL1 = true;
      } else {
        const sunlit = r > 90;
        let rNorm = sunlit ? r - 91 : r - 1;
        if (rNorm < 0) rNorm = 0;
        else if (rNorm > 89) rNorm = 89;

        const depth = rNorm % 30;
        if (depth < 6) isForegroundL1 = true;
        const shadeGroup = (rNorm / 30) | 0;
        const lutIdx = (sunlit ? 2 : 5) - shadeGroup;
        const lOff = (lutIdx * 30 + depth) * 3;
        cr = lut[lOff];
        cg = lut[lOff + 1];
        cb = lut[lOff + 2];

        const ecMode = g & 3;
        if ((ecMode === 1 || ecMode === 2) && b > 0) {
          const ecLut = ecMode === 1 ? ecA : ecB;
          if (ecLut) {
            const arr = sunlit ? ecLut.sun : ecLut.shade;
            const eOff = depth * 3;
            const mix = b * (1 / 255);
            cr += (arr[eOff] - cr) * mix;
            cg += (arr[eOff + 1] - cg) * mix;
            cb += (arr[eOff + 2] - cb) * mix;
          }
        }

        if (depth >= 18 && fogBoost > 0) {
          const fMix = ((depth - 17) / 12) * fogBoost;
          cr += (fogR - cr) * fMix;
          cg += (fogG - cg) * fMix;
          cb += (fogB - cb) * fMix;
        }
      }

      // Live Rain World Water Shader approximation (uses palette y=0 water swatches & respects isWaterInFront)
      if (inWaterBand && wBody && wSurfHi && wDeepDark && wFoam && wShine && waveOffset) {
        if (waterInFront || !isForegroundL1) {
          const effDy = y - waterPxY + waveOffset[x];
          if (effDy >= 0) {
            if (effDy < 3.2) {
              // Crisp surface highlight / meniscus
              const crest = 1 - effDy / 3.2;
              const tr = wSurfHi[0] + (wFoam[0] - wSurfHi[0]) * crest * 0.55;
              const tg = wSurfHi[1] + (wFoam[1] - wSurfHi[1]) * crest * 0.55;
              const tb = wSurfHi[2] + (wFoam[2] - wSurfHi[2]) * crest * 0.55;
              const alpha = 0.72 + crest * 0.18;
              cr += (tr - cr) * alpha;
              cg += (tg - cg) * alpha;
              cb += (tb - cb) * alpha;
            } else if (effDy < 12) {
              // Sub-surface shimmer transitioning into water body
              const t = (effDy - 3.2) / 8.8;
              const tr = wShine[0] + (wBody[0] - wShine[0]) * t;
              const tg = wShine[1] + (wBody[1] - wShine[1]) * t;
              const tb = wShine[2] + (wBody[2] - wShine[2]) * t;
              const alpha = 0.62 - t * 0.1;
              cr += (tr - cr) * alpha;
              cg += (tg - cg) * alpha;
              cb += (tb - cb) * alpha;
            } else {
              // Translucent underwater volume darkening smoothly with depth
              const depthT = effDy >= 240 ? 1 : (effDy - 12) / 228;
              const wr = wBody[0] + (wDeepDark[0] - wBody[0]) * depthT * 0.65;
              const wg = wBody[1] + (wDeepDark[1] - wBody[1]) * depthT * 0.65;
              const wb = wBody[2] + (wDeepDark[2] - wBody[2]) * depthT * 0.65;
              const alpha = (waterInFront && isForegroundL1 ? 0.42 : 0.52) + depthT * 0.24;
              cr += (wr - cr) * alpha;
              cg += (wg - cg) * alpha;
              cb += (wb - cb) * alpha;
            }
          }
        }
      }

      out[i] = cr <= 0 ? 0 : cr >= 255 ? 255 : (cr + 0.5) | 0;
      out[i + 1] = cg <= 0 ? 0 : cg >= 255 ? 255 : (cg + 0.5) | 0;
      out[i + 2] = cb <= 0 ? 0 : cb >= 255 ? 255 : (cb + 0.5) | 0;
      out[i + 3] = 255;
    }
  }

  ctx.putImageData(outImg, 0, 0);
  return performance.now() - t0;
}

export function renderPaletteStripCanvas(
  canvas: HTMLCanvasElement,
  palA: PaletteDataResponse,
  palB: PaletteDataResponse | null,
  fade: number
): void {
  if (canvas.width !== 32 || canvas.height !== 16) {
    canvas.width = 32;
    canvas.height = 16;
  }
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const img = ctx.createImageData(32, 16);
  for (let y = 0; y < 16; y++) {
    for (let x = 0; x < 32; x++) {
      const baseRow = y < 8 ? y : y - 8;
      const col = blendPalRgb(palA, palB, fade, x, baseRow, y < 8 ? 0 : 1);
      const i = (y * 32 + x) * 4;
      img.data[i] = col[0] | 0;
      img.data[i + 1] = col[1] | 0;
      img.data[i + 2] = col[2] | 0;
      img.data[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
}

export function loadImageElement(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`Failed to load image: ${url}`));
    img.src = url;
  });
}

export function selectPrimaryDrizzleScreens(
  screens: RenderedScreenInfo[],
  roomName?: string | null
): RenderedScreenInfo[] {
  const allDrizzle = screens.filter((s) => s.isDrizzleScreen);
  if (allDrizzle.length === 0) return [];

  const prefixOf = (file: string) => file.replace(/_\d+\.png$/i, '').toLowerCase();
  const normalizedRoom = roomName?.trim().toLowerCase() || '';
  const matchedPrefix =
    normalizedRoom && allDrizzle.some((s) => prefixOf(s.file) === normalizedRoom)
      ? normalizedRoom
      : prefixOf(allDrizzle[0].file);

  const seenCam = new Set<number>();
  const primary: RenderedScreenInfo[] = [];

  const sorted = allDrizzle
    .filter((s) => prefixOf(s.file) === matchedPrefix)
    .sort((a, b) => (a.screenIndex ?? 0) - (b.screenIndex ?? 0));

  for (const s of sorted) {
    const m = s.file.match(/_(\d+)\.png$/i);
    const camNum =
      s.screenIndex !== null && s.screenIndex >= 1
        ? s.screenIndex
        : m
          ? Number(m[1])
          : primary.length + 1;
    if (seenCam.has(camNum)) continue;
    seenCam.add(camNum);
    primary.push(s);
  }

  return primary;
}

export async function loadRawScreenPixels(
  selectionKey: string,
  room: ArenaRoomPayload | null,
  screens: RenderedScreenInfo[],
  cacheBust: number
): Promise<LoadedRawScreen> {
  if (selectionKey === '__full_panorama__') {
    const drizzleScreens = selectPrimaryDrizzleScreens(screens, room?.name);
    if (!room || drizzleScreens.length === 0) {
      throw new Error('Render with Drizzle first to stitch the Full Scene Panorama.');
    }

    const b = room.bufferTiles ?? { left: 2, top: 2, right: 2, bot: 2 };
    const x0 = b.left || 0;
    const y0 = b.top || 0;
    const playW = Math.max(1, room.width - x0 - (b.right || 0));
    const playH = Math.max(1, room.height - y0 - (b.bot || 0));
    const outW = playW * TILE_PIXEL_SIZE;
    const outH = playH * TILE_PIXEL_SIZE;

    const c = document.createElement('canvas');
    c.width = outW;
    c.height = outH;
    const ctx = c.getContext('2d', { willReadFrequently: true });
    if (!ctx) throw new Error('Canvas 2D context unavailable');

    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, outW, outH);

    const loaded = await Promise.all(
      drizzleScreens.map(async (s) => {
        const m = s.file.match(/_(\d+)\.png$/i);
        const camIdx =
          s.screenIndex !== null && s.screenIndex >= 1
            ? s.screenIndex - 1
            : m
              ? Math.max(0, Number(m[1]) - 1)
              : 0;
        const img = await loadImageElement(getScreenUrl(s.file, cacheBust));
        return { camIdx, img };
      })
    );
    loaded.sort((a, bItem) => a.camIdx - bItem.camIdx);

    for (const { camIdx, img } of loaded) {
      const cam = room.cameras[camIdx] ?? { x: x0, y: y0 };
      const dx = Math.round((cam.x - x0) * TILE_PIXEL_SIZE);
      const dy = Math.round((cam.y - y0) * TILE_PIXEL_SIZE);
      ctx.drawImage(img, dx, dy);
    }

    const imgData = ctx.getImageData(0, 0, outW, outH);
    const metrics = computeDrizzleMetrics(imgData.data, outW, outH);
    return {
      key: selectionKey,
      label: `Full Scene Panorama (${playW}×${playH} tiles)`,
      width: outW,
      height: outH,
      data: imgData.data,
      metrics,
      isFullRoom: true,
      isLiveDrizzle: true,
      cameraIndex: null,
      viewBounds: { x0, y0, w: playW, h: playH },
    };
  }

  const meta = screens.find((s) => s.file === selectionKey);
  const img = await loadImageElement(getScreenUrl(selectionKey, cacheBust));
  const c = document.createElement('canvas');
  c.width = img.naturalWidth;
  c.height = img.naturalHeight;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  if (!ctx) throw new Error('Canvas 2D context unavailable');

  ctx.drawImage(img, 0, 0);
  const imgData = ctx.getImageData(0, 0, c.width, c.height);
  const metrics = computeDrizzleMetrics(imgData.data, c.width, c.height);

  const mCam = selectionKey.match(/_cam(\d+)/i) || selectionKey.match(/_(\d+)\.png$/i);
  const camIdx =
    meta?.screenIndex !== null && meta?.screenIndex !== undefined
      ? Math.max(0, meta.screenIndex - 1)
      : mCam
        ? Math.max(0, Number(mCam[1]) - 1)
        : 0;

  return {
    key: selectionKey,
    label: selectionKey,
    width: c.width,
    height: c.height,
    data: imgData.data,
    metrics,
    isFullRoom: false,
    isLiveDrizzle: meta ? meta.isDrizzleScreen : true,
    cameraIndex: camIdx,
  };
}

/**
 * Draws the pixel-aligned Before canvas (either Geometry/Mockup Blueprint or Raw Drizzle Buffer)
 * matching the exact pixel dimensions and camera/panorama offset of `screen`.
 */
export function renderBeforeSplitCanvas(
  canvas: HTMLCanvasElement,
  room: ArenaRoomPayload | null,
  screen: LoadedRawScreen,
  beforeSource: 'geometry' | 'raw'
): void {
  if (canvas.width !== screen.width || canvas.height !== screen.height) {
    canvas.width = screen.width;
    canvas.height = screen.height;
  }
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  if (beforeSource === 'raw' || !room) {
    const imgData = new ImageData(new Uint8ClampedArray(screen.data), screen.width, screen.height);
    ctx.putImageData(imgData, 0, 0);
    return;
  }

  ctx.fillStyle = '#0e1117';
  ctx.fillRect(0, 0, screen.width, screen.height);

  let originTileX = 0;
  let originTileY = 0;
  let tilePx = TILE_PIXEL_SIZE;

  if (screen.isFullRoom && screen.viewBounds) {
    originTileX = screen.viewBounds.x0;
    originTileY = screen.viewBounds.y0;
    tilePx = screen.width / Math.max(1, screen.viewBounds.w);
  } else {
    const camIdx = screen.cameraIndex ?? 0;
    const cam = room.cameras[camIdx] ?? room.cameras[0] ?? { x: 0, y: 0, width: 70, height: 40 };
    originTileX = cam.x;
    originTileY = cam.y;
    tilePx = screen.width / Math.max(1, cam.width || 70);
  }

  const ox = -originTileX * tilePx;
  const oy = -originTileY * tilePx;

  // Render Layers 3 -> 2 -> 1
  const layerColors: Record<number, { solid: string; slope: string; platform: string }> = {
    3: { solid: 'rgba(88, 70, 128, 0.55)', slope: 'rgba(105, 84, 150, 0.55)', platform: '#7c3aed' },
    2: { solid: 'rgba(120, 113, 108, 0.72)', slope: 'rgba(145, 136, 128, 0.72)', platform: '#d97706' },
    1: { solid: '#d4d4d8', slope: '#a1a1aa', platform: '#fbbf24' },
  };

  for (const layerNum of [3, 2, 1] as const) {
    const layer = room.layers.find((l) => l.layer === layerNum);
    if (!layer) continue;
    const palette = layerColors[layerNum];

    for (let ty = 0; ty < room.height; ty++) {
      const py = oy + ty * tilePx;
      if (py + tilePx < 0 || py > screen.height) continue;

      for (let tx = 0; tx < room.width; tx++) {
        const px = ox + tx * tilePx;
        if (px + tilePx < 0 || px > screen.width) continue;

        const geo = layer.geo[ty * room.width + tx];
        if (geo === GEO_TYPE.AIR) continue;

        if (geo === GEO_TYPE.SOLID || geo === GEO_TYPE.SHORTCUT_ENTRANCE) {
          ctx.fillStyle = geo === GEO_TYPE.SHORTCUT_ENTRANCE ? '#22d3ee' : palette.solid;
          ctx.fillRect(px, py, tilePx + 0.5, tilePx + 0.5);
        } else if (geo === GEO_TYPE.PLATFORM) {
          ctx.fillStyle = palette.platform;
          ctx.fillRect(px, py, tilePx + 0.5, Math.max(3, tilePx * 0.35));
        } else if (geo === GEO_TYPE.GLASS) {
          ctx.fillStyle = 'rgba(56, 189, 248, 0.35)';
          ctx.fillRect(px, py, tilePx, tilePx);
        } else if (
          geo === GEO_TYPE.SLOPE_RIGHT_UP ||
          geo === GEO_TYPE.SLOPE_LEFT_UP ||
          geo === GEO_TYPE.SLOPE_RIGHT_DOWN ||
          geo === GEO_TYPE.SLOPE_LEFT_DOWN
        ) {
          ctx.fillStyle = palette.slope;
          ctx.beginPath();
          if (geo === GEO_TYPE.SLOPE_RIGHT_UP) {
            ctx.moveTo(px, py);
            ctx.lineTo(px + tilePx, py + tilePx);
            ctx.lineTo(px, py + tilePx);
          } else if (geo === GEO_TYPE.SLOPE_LEFT_UP) {
            ctx.moveTo(px + tilePx, py);
            ctx.lineTo(px + tilePx, py + tilePx);
            ctx.lineTo(px, py + tilePx);
          } else if (geo === GEO_TYPE.SLOPE_RIGHT_DOWN) {
            ctx.moveTo(px, py);
            ctx.lineTo(px + tilePx, py);
            ctx.lineTo(px, py + tilePx);
          } else {
            ctx.moveTo(px, py);
            ctx.lineTo(px + tilePx, py);
            ctx.lineTo(px + tilePx, py + tilePx);
          }
          ctx.closePath();
          ctx.fill();
        }
      }
    }
  }

  // Draw Poles, Shortcuts, Exits & Dens on L1
  const l1 = room.layers.find((l) => l.layer === 1);
  if (l1) {
    for (const [tx, ty, objs] of l1.objects) {
      const px = ox + tx * tilePx;
      const py = oy + ty * tilePx;
      if (px + tilePx < 0 || px > screen.width || py + tilePx < 0 || py > screen.height) continue;

      for (const objId of objs) {
        if (objId === OBJECT_TYPE.HORIZONTAL_BEAM) {
          ctx.fillStyle = '#f8fafc';
          ctx.fillRect(px, py + tilePx * 0.42, tilePx, Math.max(2, tilePx * 0.16));
        } else if (objId === OBJECT_TYPE.VERTICAL_BEAM) {
          ctx.fillStyle = '#f8fafc';
          ctx.fillRect(px + tilePx * 0.42, py, Math.max(2, tilePx * 0.16), tilePx);
        } else if (objId === OBJECT_TYPE.SHORTCUT) {
          ctx.fillStyle = '#38bdf8';
          ctx.beginPath();
          ctx.arc(px + tilePx / 2, py + tilePx / 2, tilePx * 0.22, 0, Math.PI * 2);
          ctx.fill();
        } else if (objId === OBJECT_TYPE.ENTRANCE) {
          ctx.fillStyle = '#34d399';
          ctx.fillRect(px + 2, py + 2, tilePx - 4, tilePx - 4);
        } else if (objId === OBJECT_TYPE.CREATURE_DEN) {
          ctx.fillStyle = '#f43f5e';
          ctx.fillRect(px + 2, py + 2, tilePx - 4, tilePx - 4);
        }
      }
    }
  }

  // Water Surface Band
  if (room.water.hasWater) {
    const waterTileY = room.height - room.bufferTiles.bot - room.water.waterLevel;
    const wy = oy + waterTileY * tilePx;
    if (wy < screen.height) {
      ctx.fillStyle = 'rgba(34, 211, 238, 0.22)';
      ctx.fillRect(0, Math.max(0, wy), screen.width, screen.height - Math.max(0, wy));
      ctx.strokeStyle = '#22d3ee';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(0, wy);
      ctx.lineTo(screen.width, wy);
      ctx.stroke();
    }
  }

  // Subtle Grid
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.06)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let x = ox % tilePx; x < screen.width; x += tilePx) {
    ctx.moveTo(x, 0);
    ctx.lineTo(x, screen.height);
  }
  for (let y = oy % tilePx; y < screen.height; y += tilePx) {
    ctx.moveTo(0, y);
    ctx.lineTo(screen.width, y);
  }
  ctx.stroke();
}
