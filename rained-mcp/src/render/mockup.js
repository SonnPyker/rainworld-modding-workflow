/**
 * Fast 2D Visual Blockout PNG Renderer & Region Topology SVG Mapper.
 *
 * Pure Node.js (zero external dependencies, uses src/png.js):
 * - renderRoomMockup(level, options): <150ms crisp 2D architectural mockup with
 *   Sky, L3/L2/L1 depth, exact 45° slopes, platforms, lightmap Chiaroscuro shading,
 *   water, beams/poles, shortcut paths, numbered Entrance/Den badges, 70x40 cameras,
 *   playtest reachability/softlock overlay, and a 28px Palette & Legend Swatch Bar.
 * - renderRegionMockupSvg(worldData, options): Clean self-contained SVG cartography
 *   of world_XX.txt (using map_XX.txt coordinates when available or deterministic
 *   force-directed layout), coloring rooms by subregion with shelter diamonds,
 *   gate hexagons, and broken/one-way/orphaned link diagnostics.
 */
import fs from 'node:fs';
import path from 'node:path';
import { decodePng, encodePng } from '../png.js';
import { CAMERA_SIZE, GEO_TYPE, OBJECT_TYPE } from '../level/constants.js';
import { computeRoomNodes } from '../level/nodes.js';
import { analyzePlayability, PLAYTEST_CELL } from '../level/playtest.js';
import { loadLevel } from '../level/format.js';
import { resolveConfig } from '../config.js';
import { resolvePalettePath } from './preview.js';
import { loadWorldFile, validateWorld } from '../region/world.js';
import { loadMapFile } from '../region/map.js';

const SWATCH_BAR_HEIGHT = 28;
const LM_TILE_PX = 20;
const LM_MARGIN_PX = 150;

// Compact 3x5 pixel bitmap font for crisp badge numbers, camera tags & legend text
const FONT_3X5 = Object.freeze({
  '0': ['111', '101', '101', '101', '111'],
  '1': ['010', '110', '010', '010', '111'],
  '2': ['111', '001', '111', '100', '111'],
  '3': ['111', '001', '111', '001', '111'],
  '4': ['101', '101', '111', '001', '001'],
  '5': ['111', '100', '111', '001', '111'],
  '6': ['111', '100', '111', '101', '111'],
  '7': ['111', '001', '010', '010', '010'],
  '8': ['111', '101', '111', '101', '111'],
  '9': ['111', '101', '111', '001', '111'],
  'A': ['010', '101', '111', '101', '101'],
  'B': ['110', '101', '110', '101', '110'],
  'C': ['011', '100', '100', '100', '011'],
  'D': ['110', '101', '101', '101', '110'],
  'E': ['111', '100', '110', '100', '111'],
  'F': ['111', '100', '110', '100', '100'],
  'G': ['011', '100', '101', '101', '011'],
  'H': ['101', '101', '111', '101', '101'],
  'I': ['111', '010', '010', '010', '111'],
  'J': ['001', '001', '001', '101', '010'],
  'K': ['101', '101', '110', '101', '101'],
  'L': ['100', '100', '100', '100', '111'],
  'M': ['101', '111', '111', '101', '101'],
  'N': ['110', '101', '101', '101', '101'],
  'O': ['010', '101', '101', '101', '010'],
  'P': ['110', '101', '110', '100', '100'],
  'Q': ['010', '101', '101', '111', '011'],
  'R': ['110', '101', '110', '101', '101'],
  'S': ['011', '100', '010', '001', '110'],
  'T': ['111', '010', '010', '010', '010'],
  'U': ['101', '101', '101', '101', '111'],
  'V': ['101', '101', '101', '101', '010'],
  'W': ['101', '101', '111', '111', '101'],
  'X': ['101', '101', '010', '101', '101'],
  'Y': ['101', '101', '010', '010', '010'],
  'Z': ['111', '001', '010', '100', '111'],
  ':': ['000', '010', '000', '010', '000'],
  '/': ['001', '001', '010', '100', '100'],
  '-': ['000', '000', '111', '000', '000'],
  '+': ['000', '010', '111', '010', '000'],
  '.': ['000', '000', '000', '000', '010'],
  '!': ['010', '010', '010', '000', '010'],
  '%': ['101', '001', '010', '100', '101'],
  ' ': ['000', '000', '000', '000', '000'],
});

function clampByte(v) {
  return v <= 0 ? 0 : v >= 255 ? 255 : Math.round(v);
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function mixRgb(cA, cB, t) {
  return [
    clampByte(lerp(cA[0], cB[0], t)),
    clampByte(lerp(cA[1], cB[1], t)),
    clampByte(lerp(cA[2], cB[2], t)),
  ];
}

function rgbToHex([r, g, b]) {
  return '#' + [r, g, b].map((v) => clampByte(v).toString(16).padStart(2, '0')).join('');
}

function sampleImgRgb(img, x, y) {
  const cx = Math.max(0, Math.min(img.width - 1, Math.trunc(x)));
  const cy = Math.max(0, Math.min(img.height - 1, Math.trunc(y)));
  const i = (cy * img.width + cx) * img.channels;
  return [img.data[i], img.data[i + 1], img.data[i + 2]];
}

/**
 * Lightweight RGB software rasterizer for crisp pixel-exact blockout PNGs.
 */
class RgbCanvas {
  constructor(width, height) {
    this.width = width;
    this.height = height;
    this.data = new Uint8Array(width * height * 3);
  }

  setPixel(x, y, rgb, alpha = 1) {
    const ix = Math.trunc(x);
    const iy = Math.trunc(y);
    if (ix < 0 || iy < 0 || ix >= this.width || iy >= this.height || alpha <= 0) return;
    const i = (iy * this.width + ix) * 3;
    if (alpha >= 1) {
      this.data[i] = rgb[0];
      this.data[i + 1] = rgb[1];
      this.data[i + 2] = rgb[2];
    } else {
      const inv = 1 - alpha;
      this.data[i] = clampByte(this.data[i] * inv + rgb[0] * alpha);
      this.data[i + 1] = clampByte(this.data[i + 1] * inv + rgb[1] * alpha);
      this.data[i + 2] = clampByte(this.data[i + 2] * inv + rgb[2] * alpha);
    }
  }

  fillRect(x, y, w, h, rgb, alpha = 1) {
    const x0 = Math.max(0, Math.trunc(x));
    const y0 = Math.max(0, Math.trunc(y));
    const x1 = Math.min(this.width, Math.trunc(x + w));
    const y1 = Math.min(this.height, Math.trunc(y + h));
    if (x0 >= x1 || y0 >= y1 || alpha <= 0) return;

    if (alpha >= 1) {
      const [r, g, b] = rgb;
      for (let py = y0; py < y1; py++) {
        let idx = (py * this.width + x0) * 3;
        for (let px = x0; px < x1; px++) {
          this.data[idx++] = r;
          this.data[idx++] = g;
          this.data[idx++] = b;
        }
      }
    } else {
      const inv = 1 - alpha;
      const ra = rgb[0] * alpha;
      const ga = rgb[1] * alpha;
      const ba = rgb[2] * alpha;
      for (let py = y0; py < y1; py++) {
        let idx = (py * this.width + x0) * 3;
        for (let px = x0; px < x1; px++) {
          this.data[idx] = clampByte(this.data[idx] * inv + ra);
          this.data[idx + 1] = clampByte(this.data[idx + 1] * inv + ga);
          this.data[idx + 2] = clampByte(this.data[idx + 2] * inv + ba);
          idx += 3;
        }
      }
    }
  }

  strokeRect(x, y, w, h, rgb, alpha = 1, dashPeriod = 0) {
    const x0 = Math.trunc(x);
    const y0 = Math.trunc(y);
    const x1 = Math.trunc(x + w - 1);
    const y1 = Math.trunc(y + h - 1);
    if (x1 < x0 || y1 < y0) return;
    for (let px = x0; px <= x1; px++) {
      if (!dashPeriod || (Math.floor((px - x0) / dashPeriod) % 2 === 0)) {
        this.setPixel(px, y0, rgb, alpha);
        this.setPixel(px, y1, rgb, alpha);
      }
    }
    for (let py = y0 + 1; py < y1; py++) {
      if (!dashPeriod || (Math.floor((py - y0) / dashPeriod) % 2 === 0)) {
        this.setPixel(x0, py, rgb, alpha);
        this.setPixel(x1, py, rgb, alpha);
      }
    }
  }

  drawLine(x0, y0, x1, y1, rgb, alpha = 1) {
    let ix0 = Math.round(x0);
    let iy0 = Math.round(y0);
    const ix1 = Math.round(x1);
    const iy1 = Math.round(y1);
    const dx = Math.abs(ix1 - ix0);
    const dy = Math.abs(iy1 - iy0);
    const sx = ix0 < ix1 ? 1 : -1;
    const sy = iy0 < iy1 ? 1 : -1;
    let err = dx - dy;
    while (true) {
      this.setPixel(ix0, iy0, rgb, alpha);
      if (ix0 === ix1 && iy0 === iy1) break;
      const e2 = 2 * err;
      if (e2 > -dy) {
        err -= dy;
        ix0 += sx;
      }
      if (e2 < dx) {
        err += dx;
        iy0 += sy;
      }
    }
  }

  drawText(x, y, text, rgb, scale = 1, alpha = 1) {
    const str = String(text).toUpperCase();
    let cx = Math.trunc(x);
    const cy = Math.trunc(y);
    for (let i = 0; i < str.length; i++) {
      const glyph = FONT_3X5[str[i]] || FONT_3X5[' '];
      for (let gy = 0; gy < 5; gy++) {
        const row = glyph[gy];
        for (let gx = 0; gx < 3; gx++) {
          if (row[gx] === '1') {
            if (scale === 1) {
              this.setPixel(cx + gx, cy + gy, rgb, alpha);
            } else {
              this.fillRect(cx + gx * scale, cy + gy * scale, scale, scale, rgb, alpha);
            }
          }
        }
      }
      cx += 4 * scale;
    }
    return cx - Math.trunc(x);
  }

  measureText(text, scale = 1) {
    const len = String(text).length;
    return len === 0 ? 0 : len * 4 * scale - scale;
  }
}

function getDefaultSwatches() {
  return {
    sky: [118, 134, 152],
    fog: [86, 102, 120],
    l3Lit: [88, 100, 114],
    l3Shadow: [66, 76, 89],
    l2Lit: [66, 76, 88],
    l2Shadow: [45, 52, 62],
    l1Lit: [44, 50, 58],
    l1Bevel: [92, 104, 118],
    l1Shadow: [22, 26, 32],
    l1Dark: [12, 14, 18],
    waterSurface: [115, 224, 248],
    waterDeep: [26, 108, 156],
    effectA: [98, 212, 144],
    effectB: [222, 142, 74],
  };
}

function loadPaletteSwatches(palette, config, effectColorA = 1, effectColorB = 4) {
  const defaults = getDefaultSwatches();
  if (palette === null || palette === undefined || palette === '') {
    return {
      palette: null,
      palettePath: null,
      usingDefaultTheme: true,
      swatches: defaults,
    };
  }

  let palPath = null;
  try {
    palPath = resolvePalettePath(palette, config);
  } catch (err) {
    return {
      palette: String(palette),
      palettePath: null,
      usingDefaultTheme: true,
      fallbackReason: err.message,
      swatches: defaults,
    };
  }

  try {
    const pal = decodePng(fs.readFileSync(palPath));
    const sky = sampleImgRgb(pal, 0, 0);
    const fog = sampleImgRgb(pal, 1, 0);
    const l1Bevel = sampleImgRgb(pal, 2, 2);
    const l1Lit = sampleImgRgb(pal, 3, 3);
    const l1Shadow = sampleImgRgb(pal, 3, 6);
    const l1Dark = sampleImgRgb(pal, 3, 7);
    const l2Lit = sampleImgRgb(pal, 14, 3);
    const l2Shadow = sampleImgRgb(pal, 14, 6);
    const l3Lit = sampleImgRgb(pal, 24, 3);
    const l3Shadow = sampleImgRgb(pal, 24, 6);

    // Water colors in Rain World palettes sit in row 0 cols 4 & 5 (blend with cerulean so water stays legible on dark palettes)
    const rawWaterSurf = sampleImgRgb(pal, 4, 0);
    const rawWaterDeep = sampleImgRgb(pal, 5, 0);
    const waterSurface = mixRgb(rawWaterSurf, [120, 228, 252], 0.5);
    const waterDeep = mixRgb(rawWaterDeep, [32, 134, 196], 0.52);

    let effectA = defaults.effectA;
    let effectB = defaults.effectB;
    const ecPath = config.rainWorldDir
      ? path.join(config.rainWorldDir, 'RainWorld_Data', 'StreamingAssets', 'palettes', 'effectcolors.png')
      : null;
    if (ecPath && fs.existsSync(ecPath)) {
      try {
        const ecImg = decodePng(fs.readFileSync(ecPath));
        const colA = Math.max(0, Math.min(ecImg.width - 1, Math.trunc(effectColorA) * 2));
        const colB = Math.max(0, Math.min(ecImg.width - 1, Math.trunc(effectColorB) * 2));
        effectA = sampleImgRgb(ecImg, colA, 0);
        effectB = sampleImgRgb(ecImg, colB, 0);
      } catch {
        // keep default accents
      }
    }

    return {
      palette: String(palette),
      palettePath: palPath,
      usingDefaultTheme: false,
      swatches: {
        sky,
        fog,
        l3Lit,
        l3Shadow,
        l2Lit,
        l2Shadow,
        l1Lit,
        l1Bevel,
        l1Shadow,
        l1Dark,
        waterSurface,
        waterDeep,
        effectA,
        effectB,
      },
    };
  } catch (err) {
    return {
      palette: String(palette),
      palettePath: palPath,
      usingDefaultTheme: true,
      fallbackReason: `Failed to decode palette PNG: ${err.message}`,
      swatches: defaults,
    };
  }
}

function isPixelInGeoShape(geo, lx, ly, s) {
  if (geo === GEO_TYPE.SOLID || geo === GEO_TYPE.SHORTCUT_ENTRANCE || geo === GEO_TYPE.GLASS) return true;
  if (geo === GEO_TYPE.SLOPE_RIGHT_UP) return ly >= lx; // ◣
  if (geo === GEO_TYPE.SLOPE_LEFT_UP) return lx + ly >= s - 1; // ◢
  if (geo === GEO_TYPE.SLOPE_RIGHT_DOWN) return lx + ly <= s - 1; // ◤
  if (geo === GEO_TYPE.SLOPE_LEFT_DOWN) return ly <= lx; // ◥
  if (geo === GEO_TYPE.PLATFORM) {
    const platH = Math.max(2, Math.round(s * 0.35));
    return ly < platH;
  }
  return false;
}

/**
 * Renders a fast (<150ms), legible 2D visual blockout PNG of a Rained Level.
 *
 * @param {import('../level/model.js').Level|string} levelOrPath
 * @param {object} [options]
 */
export function renderRoomMockup(levelOrPath, options = {}) {
  const t0 = Date.now();
  const level = typeof levelOrPath === 'string' ? loadLevel(levelOrPath) : levelOrPath;
  if (!level || !level.layers) {
    throw new Error('renderRoomMockup expects a valid Level instance or level file path');
  }

  const scale = Math.max(2, Math.min(24, Math.trunc(Number(options.scale ?? 8))));
  const showPlaytest = options.showPlaytest !== false;
  const showLightmap = options.showLightmap !== false;
  const showCameras = options.showCameras !== false;
  const showGrid = options.showGrid !== false;
  const outPath = options.outPath ? path.resolve(options.outPath) : null;
  const config = resolveConfig(options.config || options.configOverrides || {});

  const palInfo = loadPaletteSwatches(
    options.palette ?? null,
    config,
    options.effectColorA ?? 1,
    options.effectColorB ?? 4
  );
  const sw = palInfo.swatches;

  const mapW = level.width * scale;
  const mapH = level.height * scale;
  const imgW = mapW;
  const imgH = mapH + SWATCH_BAR_HEIGHT;
  const canvas = new RgbCanvas(imgW, imgH);

  // Optional lightmap decoder (for pixel-smooth diagonal Chiaroscuro sun shafts!)
  let lmImg = null;
  let lmOffsetX = 0;
  let lmOffsetY = 0;
  if (showLightmap && level.hasSunlight && level.lightMapPng && level.lightMapPng.length > 0) {
    try {
      lmImg = decodePng(level.lightMapPng);
      const expectedW = level.width * LM_TILE_PX + LM_MARGIN_PX * 2;
      const expectedH = level.height * LM_TILE_PX + LM_MARGIN_PX * 2;
      lmOffsetX = Math.floor((lmImg.width - expectedW) / 2);
      lmOffsetY = Math.floor((lmImg.height - expectedH) / 2);
    } catch {
      lmImg = null;
    }
  }

  const sampleLightmapLum = (px, py) => {
    if (!showLightmap) return 1;
    if (!level.hasSunlight) return 0.15;
    if (!lmImg) return 1;
    const lx = Math.floor((px / scale) * LM_TILE_PX + LM_MARGIN_PX + lmOffsetX);
    const ly = Math.floor((py / scale) * LM_TILE_PX + LM_MARGIN_PX + lmOffsetY);
    if (lx < 0 || ly < 0 || lx >= lmImg.width || ly >= lmImg.height) return 1;
    return lmImg.data[(ly * lmImg.width + lx) * lmImg.channels] / 255;
  };

  // Optional playtest overlay analysis
  const playtestReport = showPlaytest
    ? (options.playtestReport || analyzePlayability(level, { includeGrid: true, includeUint8Grid: true }))
    : null;

  const getPlaytestState = (tx, ty) => {
    if (!playtestReport) return 0;
    if (playtestReport.rawGrid) return playtestReport.rawGrid[ty * level.width + tx];
    if (playtestReport.grid?.rows?.[ty]) {
      return playtestReport.grid.rows[ty].charCodeAt(tx) - 48;
    }
    return 0;
  };

  // 1. Sky background gradient (top -> bottom subtle sky-to-fog blend)
  for (let py = 0; py < mapH; py++) {
    const t = (py / Math.max(1, mapH - 1)) * 0.35;
    const rowCol = mixRgb(sw.sky, sw.fog, t);
    let idx = py * imgW * 3;
    for (let px = 0; px < mapW; px++) {
      canvas.data[idx++] = rowCol[0];
      canvas.data[idx++] = rowCol[1];
      canvas.data[idx++] = rowCol[2];
    }
  }

  // 2. Render Layers 3 -> 2 -> 1 (back-to-front depth separation!)
  const layersOrder = [
    { lIdx: 2, lit: sw.l3Lit, shadow: sw.l3Shadow, bevel: null },
    { lIdx: 1, lit: sw.l2Lit, shadow: sw.l2Shadow, bevel: mixRgb(sw.l2Lit, sw.sky, 0.25) },
    { lIdx: 0, lit: sw.l1Lit, shadow: sw.l1Shadow, bevel: sw.l1Bevel },
  ];

  for (const { lIdx, lit, shadow, bevel } of layersOrder) {
    const layerGrid = level.layers[lIdx];
    for (let ty = 0; ty < level.height; ty++) {
      const py0 = ty * scale;
      for (let tx = 0; tx < level.width; tx++) {
        const cell = layerGrid[tx][ty];
        const geo = cell.geo;
        if (geo === GEO_TYPE.AIR) continue;
        const px0 = tx * scale;

        // Check exposed top edge for crisp rim bevel on L1 & L2
        const aboveGeo = ty > 0 ? layerGrid[tx][ty - 1].geo : GEO_TYPE.SOLID;
        const exposedTop = aboveGeo === GEO_TYPE.AIR || aboveGeo === GEO_TYPE.PLATFORM;
        const belowGeo = ty + 1 < level.height ? layerGrid[tx][ty + 1].geo : GEO_TYPE.SOLID;
        const exposedBottom = belowGeo === GEO_TYPE.AIR;

        if (geo === GEO_TYPE.GLASS) {
          canvas.fillRect(px0, py0, scale, scale, [160, 225, 245], 0.38);
          canvas.strokeRect(px0, py0, scale, scale, [215, 245, 255], 0.85);
          continue;
        }

        const isFullSolid = geo === GEO_TYPE.SOLID || geo === GEO_TYPE.SHORTCUT_ENTRANCE;
        for (let ly = 0; ly < scale; ly++) {
          const py = py0 + ly;
          for (let lx = 0; lx < scale; lx++) {
            if (!isFullSolid && !isPixelInGeoShape(geo, lx, ly, scale)) continue;
            const px = px0 + lx;
            const lum = sampleLightmapLum(px, py);
            let col = mixRgb(shadow, lit, lum);

            if (lIdx === 0) {
              if (geo === GEO_TYPE.PLATFORM) {
                col = ly === 0 ? mixRgb(sw.l1Bevel, [235, 238, 245], 0.35) : mixRgb(col, sw.l1Dark, 0.25);
              } else if (bevel && ly === 0 && exposedTop && isFullSolid) {
                col = mixRgb(shadow, bevel, Math.max(0.25, lum));
              } else if (ly === scale - 1 && exposedBottom && isFullSolid) {
                col = mixRgb(col, sw.l1Dark, 0.45);
              } else if (!isFullSolid) {
                // Highlight crisp diagonal edge of slopes
                const onDiag =
                  (geo === GEO_TYPE.SLOPE_RIGHT_UP && ly === lx) ||
                  (geo === GEO_TYPE.SLOPE_LEFT_UP && lx + ly === scale - 1) ||
                  (geo === GEO_TYPE.SLOPE_RIGHT_DOWN && lx + ly === scale - 1) ||
                  (geo === GEO_TYPE.SLOPE_LEFT_DOWN && ly === lx);
                if (onDiag && bevel) {
                  col = mixRgb(shadow, bevel, Math.max(0.35, lum));
                }
              }
            } else if (bevel && ly === 0 && exposedTop && isFullSolid) {
              col = mixRgb(shadow, bevel, Math.max(0.2, lum));
            }

            canvas.setPixel(px, py, col, 1);
          }
        }
      }
    }
  }

  // 3. Subtle atmospheric lightmap veil on open air / sky so diagonal sun shafts read immediately!
  if (showLightmap && (lmImg || !level.hasSunlight)) {
    const shadeTint = mixRgb(sw.l1Dark, [8, 12, 20], 0.45);
    const sunTint = [255, 246, 214];
    for (let ty = 0; ty < level.height; ty++) {
      const py0 = ty * scale;
      for (let tx = 0; tx < level.width; tx++) {
        if (level.layers[0][tx][ty].geo === GEO_TYPE.SOLID) continue;
        const px0 = tx * scale;
        for (let ly = 0; ly < scale; ly++) {
          const py = py0 + ly;
          for (let lx = 0; lx < scale; lx++) {
            const px = px0 + lx;
            const lum = sampleLightmapLum(px, py);
            if (lum < 0.85) {
              canvas.setPixel(px, py, shadeTint, (1 - lum) * 0.34);
            } else if (lum > 0.96 && level.layers[1][tx][ty].geo === GEO_TYPE.AIR) {
              canvas.setPixel(px, py, sunTint, 0.06);
            }
          }
        }
      }
    }
  }

  // 4. Water fill & bright surface sheen
  if (level.hasWater) {
    const waterRowY = level.height - level.bufferTiles.bot - level.waterLevel;
    const waterPy = Math.max(0, Math.min(mapH, waterRowY * scale));
    if (waterPy < mapH) {
      for (let ty = Math.max(0, waterRowY); ty < level.height; ty++) {
        const depthT = Math.min(1, (ty - waterRowY) / Math.max(4, level.height - waterRowY));
        const watCol = mixRgb(sw.waterSurface, sw.waterDeep, 0.35 + depthT * 0.65);
        for (let tx = 0; tx < level.width; tx++) {
          const l1Geo = level.layers[0][tx][ty].geo;
          const alpha = l1Geo === GEO_TYPE.SOLID ? (level.isWaterInFront ? 0.16 : 0) : 0.42;
          if (alpha > 0) {
            canvas.fillRect(tx * scale, ty * scale, scale, scale, watCol, alpha);
          }
        }
      }
      // Crisp 2px bright water surface shimmer across non-solid cells
      for (let tx = 0; tx < level.width; tx++) {
        if (waterRowY >= 0 && waterRowY < level.height && level.layers[0][tx][waterRowY].geo !== GEO_TYPE.SOLID) {
          canvas.fillRect(tx * scale, waterPy, scale, Math.max(1, Math.min(2, Math.floor(scale / 3))), [210, 248, 255], 0.9);
        }
      }
    }
  }

  // 5. Dim out-of-border buffer margin slightly and draw crisp playable boundary frame
  const bx1 = level.bufferTiles.left * scale;
  const by1 = level.bufferTiles.top * scale;
  const bx2 = (level.width - level.bufferTiles.right) * scale;
  const by2 = (level.height - level.bufferTiles.bot) * scale;
  if (bx1 > 0) canvas.fillRect(0, 0, bx1, mapH, [6, 8, 12], 0.35);
  if (bx2 < mapW) canvas.fillRect(bx2, 0, mapW - bx2, mapH, [6, 8, 12], 0.35);
  if (by1 > 0) canvas.fillRect(bx1, 0, Math.max(0, bx2 - bx1), by1, [6, 8, 12], 0.35);
  if (by2 < mapH) canvas.fillRect(bx1, by2, Math.max(0, bx2 - bx1), mapH - by2, [6, 8, 12], 0.35);
  if (bx2 > bx1 && by2 > by1) {
    canvas.strokeRect(bx1, by1, bx2 - bx1, by2 - by1, [160, 180, 210], 0.45, 3);
  }

  // 6. Poles/beams & gameplay objects on L1
  const beamCore = [248, 236, 198];
  const beamOutline = [26, 22, 16];
  const beamThick = Math.max(1, Math.min(3, Math.round(scale * 0.25)));
  const beamOff = Math.floor((scale - beamThick) / 2);

  for (let ty = 0; ty < level.height; ty++) {
    const py0 = ty * scale;
    for (let tx = 0; tx < level.width; tx++) {
      const cell = level.layers[0][tx][ty];
      const objs = cell.objects;
      if (objs.size === 0) continue;
      const px0 = tx * scale;

      if (objs.has(OBJECT_TYPE.WATERFALL)) {
        canvas.fillRect(px0 + 1, py0, Math.max(1, scale - 2), scale, [140, 230, 255], 0.42);
      }
      if (objs.has(OBJECT_TYPE.WORM_GRASS)) {
        canvas.fillRect(px0, py0 + Math.floor(scale * 0.45), scale, Math.ceil(scale * 0.55), [220, 48, 72], 0.8);
      }
      if (objs.has(OBJECT_TYPE.VERTICAL_BEAM)) {
        canvas.fillRect(px0 + beamOff - 1, py0, beamThick + 2, scale, beamOutline, 0.7);
        canvas.fillRect(px0 + beamOff, py0, beamThick, scale, beamCore, 0.95);
      }
      if (objs.has(OBJECT_TYPE.HORIZONTAL_BEAM)) {
        canvas.fillRect(px0, py0 + beamOff - 1, scale, beamThick + 2, beamOutline, 0.7);
        canvas.fillRect(px0, py0 + beamOff, scale, beamThick, beamCore, 0.95);
      }
      if (objs.has(OBJECT_TYPE.HIVE)) {
        const r = Math.max(2, Math.floor(scale * 0.4));
        canvas.fillRect(px0 + Math.floor((scale - r) / 2), py0 + scale - r, r, r, [238, 178, 52], 0.9);
      }
      if (objs.has(OBJECT_TYPE.SPEAR)) {
        canvas.drawLine(px0 + 1, py0 + scale - 2, px0 + scale - 2, py0 + 1, [240, 240, 250], 0.9);
      }
      if (objs.has(OBJECT_TYPE.ROCK)) {
        const sz = Math.max(2, Math.floor(scale * 0.35));
        canvas.fillRect(px0 + Math.floor((scale - sz) / 2), py0 + scale - sz - 1, sz, sz, [196, 198, 206], 0.9);
      }
    }
  }

  // 7. Shortcut paths, entrances, exits (numbered yellow!), dens (pink!), scav holes (orange!)
  const nodeReport = computeRoomNodes(level);
  const pipeCyan = [56, 232, 255];
  const pipeGlow = [14, 96, 128];
  const pipeThick = Math.max(2, Math.round(scale * 0.35));
  const pipeOff = Math.floor((scale - pipeThick) / 2);

  // Draw all shortcut pipe dots & connect adjacent shortcut cells
  const isPipeCell = (x, y) => {
    if (x < 0 || y < 0 || x >= level.width || y >= level.height) return false;
    const c = level.layers[0][x][y];
    return (
      c.geo === GEO_TYPE.SHORTCUT_ENTRANCE ||
      c.objects.has(OBJECT_TYPE.SHORTCUT) ||
      c.objects.has(OBJECT_TYPE.ENTRANCE) ||
      c.objects.has(OBJECT_TYPE.CREATURE_DEN) ||
      c.objects.has(OBJECT_TYPE.SCAVENGER_HOLE) ||
      c.objects.has(OBJECT_TYPE.WHACK_A_MOLE_HOLE)
    );
  };

  for (let ty = 0; ty < level.height; ty++) {
    for (let tx = 0; tx < level.width; tx++) {
      if (!isPipeCell(tx, ty)) continue;
      const px0 = tx * scale;
      const py0 = ty * scale;
      canvas.fillRect(px0 + pipeOff - 1, py0 + pipeOff - 1, pipeThick + 2, pipeThick + 2, pipeGlow, 0.85);
      canvas.fillRect(px0 + pipeOff, py0 + pipeOff, pipeThick, pipeThick, pipeCyan, 0.95);
      if (isPipeCell(tx + 1, ty)) {
        canvas.fillRect(px0 + pipeOff, py0 + pipeOff, scale, pipeThick, pipeCyan, 0.9);
      }
      if (isPipeCell(tx, ty + 1)) {
        canvas.fillRect(px0 + pipeOff, py0 + pipeOff, pipeThick, scale, pipeCyan, 0.9);
      }
    }
  }

  // Draw ShortcutEntrance rings (cyan if valid, bright red if broken!)
  const traceByStart = new Map(nodeReport.traces.map((t) => [`${t.start[0]},${t.start[1]}`, t]));
  for (let ty = 0; ty < level.height; ty++) {
    for (let tx = 0; tx < level.width; tx++) {
      if (level.layers[0][tx][ty].geo !== GEO_TYPE.SHORTCUT_ENTRANCE) continue;
      const tr = traceByStart.get(`${tx},${ty}`);
      const valid = tr ? tr.valid : false;
      const ringCol = valid ? [72, 245, 255] : [255, 58, 72];
      const px0 = tx * scale;
      const py0 = ty * scale;
      canvas.fillRect(px0 + 1, py0 + 1, Math.max(1, scale - 2), Math.max(1, scale - 2), [12, 18, 26], 0.9);
      canvas.strokeRect(px0, py0, scale, scale, ringCol, 1);
      if (scale >= 6) {
        canvas.strokeRect(px0 + 1, py0 + 1, scale - 2, scale - 2, ringCol, 0.8);
      }
    }
  }

  // Draw numbered Room Entrance (Exit) badges in bright yellow, Creature Dens in vivid pink, Scav Holes in orange
  const drawBadge = (tx, ty, bgCol, text, textCol = [12, 14, 18]) => {
    const labelW = canvas.measureText(text, 1);
    const bw = Math.max(scale + 2, labelW + 4);
    const bh = Math.max(scale + 2, 9);
    const bx = Math.max(0, Math.min(mapW - bw, Math.round(tx * scale + (scale - bw) / 2)));
    const by = Math.max(0, Math.min(mapH - bh, Math.round(ty * scale + (scale - bh) / 2)));
    canvas.fillRect(bx - 1, by - 1, bw + 2, bh + 2, [10, 12, 16], 0.92);
    canvas.fillRect(bx, by, bw, bh, bgCol, 1);
    const textX = bx + Math.floor((bw - labelW) / 2);
    const textY = by + Math.floor((bh - 5) / 2);
    canvas.drawText(textX, textY, text, textCol, 1, 1);
  };

  for (const node of nodeReport.exits) {
    const [ex, ey] = node.entrancePos || node.pos;
    drawBadge(ex, ey, [255, 214, 51], String(node.id), [14, 14, 18]);
  }
  for (const node of nodeReport.dens) {
    const [dx, dy] = node.pos;
    drawBadge(dx, dy, [255, 79, 163], 'D', [255, 255, 255]);
  }
  for (const node of nodeReport.scavHoles) {
    const [sx, sy] = node.pos;
    drawBadge(sx, sy, [255, 148, 51], 'S', [16, 14, 14]);
  }

  // 8. Playtest reachability & softlock overlay
  if (showPlaytest && playtestReport) {
    const stripH = Math.max(1, Math.min(3, Math.floor(scale * 0.3)));
    for (let ty = 0; ty < level.height; ty++) {
      const py0 = ty * scale;
      for (let tx = 0; tx < level.width; tx++) {
        const st = getPlaytestState(tx, ty);
        if (st === PLAYTEST_CELL.UNWALKABLE) continue;
        const px0 = tx * scale;
        if (st === PLAYTEST_CELL.REACHABLE) {
          canvas.fillRect(px0, py0 + scale - stripH, scale, stripH, [64, 224, 136], 0.38);
        } else if (st === PLAYTEST_CELL.UNREACHABLE_STANDABLE) {
          canvas.fillRect(px0, py0 + scale - stripH - 1, scale, stripH + 1, [255, 164, 36], 0.8);
        } else if (st === PLAYTEST_CELL.SOFTLOCK_PIT) {
          canvas.fillRect(px0, py0, scale, scale, [255, 42, 62], 0.45);
          canvas.strokeRect(px0, py0, scale, scale, [255, 72, 92], 0.9);
        }
      }
    }

    // Pin markers on error & warning coordinates
    for (const iss of playtestReport.issues) {
      if (iss.severity === 'info') continue;
      const cx = Math.round((iss.x + 0.5) * scale);
      const cy = Math.round((iss.y + 0.5) * scale);
      const col = iss.severity === 'error' ? [255, 48, 68] : [255, 178, 42];
      const rad = Math.max(3, Math.floor(scale * 0.55));
      canvas.drawLine(cx, cy - rad, cx + rad, cy, col, 1);
      canvas.drawLine(cx + rad, cy, cx, cy + rad, col, 1);
      canvas.drawLine(cx, cy + rad, cx - rad, cy, col, 1);
      canvas.drawLine(cx - rad, cy, cx, cy - rad, col, 1);
    }
  }

  // 9. Subtle 10-tile grid hairlines & ruler ticks
  if (showGrid) {
    const gridCol = [255, 255, 255];
    for (let tx = 10; tx < level.width; tx += 10) {
      const px = tx * scale;
      for (let py = 0; py < mapH; py += 2) {
        canvas.setPixel(px, py, gridCol, 0.14);
      }
      canvas.fillRect(px, 0, 1, 4, [220, 232, 248], 0.55);
      if (scale >= 6) {
        canvas.drawText(px + 2, 2, String(tx), [225, 236, 250], 1, 0.72);
      }
    }
    for (let ty = 10; ty < level.height; ty += 10) {
      const py = ty * scale;
      for (let px = 0; px < mapW; px += 2) {
        canvas.setPixel(px, py, gridCol, 0.14);
      }
      canvas.fillRect(0, py, 4, 1, [220, 232, 248], 0.55);
      if (scale >= 6) {
        canvas.drawText(2, py + 2, String(ty), [225, 236, 250], 1, 0.72);
      }
    }
  }

  // 10. 70x40 Camera frames
  if (showCameras && Array.isArray(level.cameras)) {
    level.cameras.forEach((cam, idx) => {
      const cx = Math.round(cam.x * scale);
      const cy = Math.round(cam.y * scale);
      const cw = Math.round(CAMERA_SIZE.width * scale);
      const ch = Math.round(CAMERA_SIZE.height * scale);
      canvas.strokeRect(cx, cy, cw, ch, [235, 248, 255], 0.72, 4);
      // Camera tag pill
      const tag = `C${idx}`;
      const tw = canvas.measureText(tag, 1) + 4;
      const tx = Math.max(1, Math.min(mapW - tw - 1, cx + 2));
      const ty = Math.max(1, Math.min(mapH - 10, cy + 2));
      canvas.fillRect(tx, ty, tw, 9, [14, 20, 30], 0.85);
      canvas.strokeRect(tx, ty, tw, 9, [195, 230, 255], 0.85);
      canvas.drawText(tx + 2, ty + 2, tag, [230, 245, 255], 1, 1);
    });
  }

  // 11. Bottom 28px Palette & Legend Swatch Bar
  const barY = mapH;
  canvas.fillRect(0, barY, imgW, SWATCH_BAR_HEIGHT, [18, 21, 28], 1);
  canvas.fillRect(0, barY, imgW, 1, [54, 62, 78], 1);

  let cursorX = 6;
  const palLabel = palInfo.usingDefaultTheme ? 'DEFAULT' : `PAL ${palInfo.palette}`;
  canvas.drawText(cursorX, barY + 5, palLabel, [216, 224, 238], 1, 1);
  canvas.drawText(cursorX, barY + 15, `${level.width}X${level.height}`, [128, 140, 162], 1, 1);
  cursorX += Math.max(canvas.measureText(palLabel, 1), canvas.measureText(`${level.width}X${level.height}`, 1)) + 10;

  const swatchEntries = [
    { label: 'SKY', col: sw.sky },
    { label: 'L3', col: sw.l3Lit },
    { label: 'L2', col: sw.l2Lit },
    { label: 'L1', col: sw.l1Lit },
    { label: 'SHD', col: sw.l1Shadow },
    { label: 'EFX', col: sw.effectA },
  ];

  for (const sEntry of swatchEntries) {
    if (cursorX + 26 > imgW - 110) break;
    canvas.fillRect(cursorX, barY + 4, 16, 11, sEntry.col, 1);
    canvas.strokeRect(cursorX, barY + 4, 16, 11, [92, 102, 122], 1);
    canvas.drawText(cursorX, barY + 18, sEntry.label, [168, 178, 198], 1, 1);
    cursorX += 22;
  }

  // Legend badges (if width permits)
  const legendItems = [
    { col: [255, 214, 51], txt: 'EXIT' },
    { col: [255, 79, 163], txt: 'DEN' },
    { col: [56, 232, 255], txt: 'PIPE' },
    { col: [248, 236, 198], txt: 'POLE' },
  ];
  if (showPlaytest) {
    legendItems.push({ col: [255, 48, 68], txt: 'LOCK' });
  }

  cursorX += 6;
  for (const item of legendItems) {
    const needW = 8 + canvas.measureText(item.txt, 1) + 8;
    if (cursorX + needW > imgW - 86) break;
    canvas.fillRect(cursorX, barY + 10, 6, 6, item.col, 1);
    canvas.drawText(cursorX + 9, barY + 11, item.txt, [190, 200, 218], 1, 1);
    cursorX += needW;
  }

  // Right-aligned Playtest Score badge
  if (playtestReport) {
    const scoreTxt = `PLAY ${playtestReport.score}`;
    const pillW = canvas.measureText(scoreTxt, 1) + 12;
    const pillX = Math.max(cursorX + 4, imgW - pillW - 6);
    if (pillX + pillW <= imgW - 2) {
      const pillCol = playtestReport.score >= 85
        ? [32, 152, 92]
        : playtestReport.score >= 60
        ? [196, 132, 32]
        : [198, 46, 62];
      canvas.fillRect(pillX, barY + 6, pillW, 15, pillCol, 1);
      canvas.strokeRect(pillX, barY + 6, pillW, 15, [235, 245, 255], 0.45);
      canvas.drawText(pillX + 6, barY + 11, scoreTxt, [255, 255, 255], 1, 1);
    }
  }

  const pngBuf = encodePng(imgW, imgH, 3, canvas.data);
  if (outPath) {
    fs.mkdirSync(path.dirname(outPath), { recursive: true });
    fs.writeFileSync(outPath, pngBuf);
  }

  const elapsedMs = Date.now() - t0;

  return {
    outPath,
    ...(outPath ? {} : { buffer: pngBuf }),
    width: imgW,
    height: imgH,
    scale,
    bytes: pngBuf.length,
    elapsedMs,
    paletteInfo: {
      palette: palInfo.palette,
      palettePath: palInfo.palettePath,
      usingDefaultTheme: palInfo.usingDefaultTheme,
      ...(palInfo.fallbackReason ? { fallbackReason: palInfo.fallbackReason } : {}),
      swatches: {
        sky: rgbToHex(sw.sky),
        fog: rgbToHex(sw.fog),
        l3: rgbToHex(sw.l3Lit),
        l2: rgbToHex(sw.l2Lit),
        l1Lit: rgbToHex(sw.l1Lit),
        l1Shadow: rgbToHex(sw.l1Shadow),
        water: rgbToHex(sw.waterSurface),
        effectA: rgbToHex(sw.effectA),
        effectB: rgbToHex(sw.effectB),
      },
    },
    playtestSummary: playtestReport
      ? {
          score: playtestReport.score,
          grade: playtestReport.grade,
          summary: playtestReport.summary,
          reachabilityPercent: playtestReport.stats.reachabilityPercent,
          errorCount: playtestReport.stats.errorCount,
          warningCount: playtestReport.stats.warningCount,
          softlockCells: playtestReport.stats.softlockCells,
        }
      : null,
  };
}

// =============================================================================
// Region Topology SVG Mockup (world_XX.txt + optional map_XX.txt)
// =============================================================================

const SUBREGION_PALETTE = [
  '#38bdf8', // sky blue
  '#a78bfa', // violet
  '#fb7185', // rose
  '#34d399', // emerald
  '#fbbf24', // amber
  '#22d3ee', // cyan
  '#f472b6', // pink
  '#60a5fa', // blue
  '#fb923c', // orange
  '#a3e635', // lime
];

function escapeXml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function inferSubregionName(roomName, tags) {
  if (tags.includes('GATE') || roomName.toUpperCase().startsWith('GATE_')) return 'Gates';
  const parts = roomName.split('_');
  if (parts.length >= 2) {
    const token = parts[1];
    const alpha = token.match(/^[A-Za-z]+/);
    if (alpha && alpha[0].length >= 1) return `Zone ${alpha[0].toUpperCase()}`;
  }
  return 'Main';
}

function computeForceLayout(nodes, edges, width, height, padX, padY) {
  const n = nodes.length;
  if (n === 0) return;

  // Deterministic BFS topological seeding (from gates/shelters or first node)
  const adjMap = new Map(nodes.map((nd) => [nd.key, []]));
  for (const e of edges) {
    if (adjMap.has(e.from) && adjMap.has(e.to)) {
      adjMap.get(e.from).push(e.to);
      adjMap.get(e.to).push(e.from);
    }
  }

  const depth = new Map();
  const seeds = nodes.filter((nd) => nd.kind === 'gate' || nd.kind === 'shelter');
  const queue = [];
  if (seeds.length > 0) {
    depth.set(seeds[0].key, 0);
    queue.push(seeds[0].key);
  } else {
    depth.set(nodes[0].key, 0);
    queue.push(nodes[0].key);
  }

  let head = 0;
  const assignUnvisited = () => {
    for (const nd of nodes) {
      if (!depth.has(nd.key)) {
        depth.set(nd.key, 0);
        queue.push(nd.key);
        return true;
      }
    }
    return false;
  };

  while (head < queue.length || assignUnvisited()) {
    while (head < queue.length) {
      const cur = queue[head++];
      const d = depth.get(cur);
      for (const nb of adjMap.get(cur) || []) {
        if (!depth.has(nb)) {
          depth.set(nb, d + 1);
          queue.push(nb);
        }
      }
    }
  }

  // Group by BFS layer for clean initial left-to-right grid positions
  const byLayer = new Map();
  for (const nd of nodes) {
    const d = depth.get(nd.key) ?? 0;
    if (!byLayer.has(d)) byLayer.set(d, []);
    byLayer.get(d).push(nd);
  }
  const maxD = Math.max(1, ...byLayer.keys());
  const usableW = Math.max(200, width - padX * 2);
  const usableH = Math.max(200, height - padY * 2);

  for (const [d, list] of byLayer.entries()) {
    const xBase = padX + (d / maxD) * usableW;
    list.forEach((nd, i) => {
      const frac = (i + 1) / (list.length + 1);
      // Slight deterministic wave offset to break collinear symmetries
      nd.x = xBase + ((i % 2 === 0 ? -1 : 1) * 18);
      nd.y = padY + frac * usableH;
    });
  }

  // Fruchterman-Reingold iterations
  const area = usableW * usableH;
  const k = Math.max(65, Math.sqrt(area / Math.max(1, n)) * 0.85);
  const k2 = k * k;
  const nodeByKey = new Map(nodes.map((nd) => [nd.key, nd]));
  const dispX = new Float64Array(n);
  const dispY = new Float64Array(n);
  const iters = Math.min(180, Math.max(80, n * 3));

  for (let iter = 0; iter < iters; iter++) {
    dispX.fill(0);
    dispY.fill(0);

    // Pairwise repulsion
    for (let i = 0; i < n; i++) {
      for (let j = i + 1; j < n; j++) {
        let dx = nodes[i].x - nodes[j].x;
        let dy = nodes[i].y - nodes[j].y;
        let dist = Math.hypot(dx, dy);
        if (dist < 0.01) {
          dx = ((i + j) % 2 === 0 ? 1 : -1) * 0.5;
          dy = 0.5;
          dist = 0.7;
        }
        const force = k2 / dist;
        const fx = (dx / dist) * force;
        const fy = (dy / dist) * force;
        dispX[i] += fx;
        dispY[i] += fy;
        dispX[j] -= fx;
        dispY[j] -= fy;
      }
    }

    // Edge spring attraction
    for (const e of edges) {
      const a = nodeByKey.get(e.from);
      const b = nodeByKey.get(e.to);
      if (!a || !b) continue;
      const dx = a.x - b.x;
      const dy = a.y - b.y;
      const dist = Math.max(1, Math.hypot(dx, dy));
      const force = (dist * dist) / k;
      const fx = (dx / dist) * force;
      const fy = (dy / dist) * force;
      dispX[a.index] -= fx;
      dispY[a.index] -= fy;
      dispX[b.index] += fx;
      dispY[b.index] += fy;
    }

    // Gentle center pull so disconnected islands stay inside viewport
    const cx = width / 2;
    const cy = height / 2;
    for (let i = 0; i < n; i++) {
      dispX[i] += (cx - nodes[i].x) * 0.025;
      dispY[i] += (cy - nodes[i].y) * 0.025;
    }

    const temp = (usableW * 0.12) * (1 - iter / iters);
    for (let i = 0; i < n; i++) {
      const d = Math.max(0.01, Math.hypot(dispX[i], dispY[i]));
      const step = Math.min(d, temp);
      nodes[i].x += (dispX[i] / d) * step;
      nodes[i].y += (dispY[i] / d) * step;
    }
  }
}

function fitNodesToViewport(nodes, width, height, padLeft, padTop, padRight, padBottom) {
  if (nodes.length === 0) return;
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  for (const nd of nodes) {
    if (nd.x < minX) minX = nd.x;
    if (nd.x > maxX) maxX = nd.x;
    if (nd.y < minY) minY = nd.y;
    if (nd.y > maxY) maxY = nd.y;
  }
  const spanX = Math.max(1, maxX - minX);
  const spanY = Math.max(1, maxY - minY);
  const availW = Math.max(100, width - padLeft - padRight);
  const availH = Math.max(100, height - padTop - padBottom);
  const scale = Math.min(availW / spanX, availH / spanY);
  const usedW = spanX * scale;
  const usedH = spanY * scale;
  const ox = padLeft + (availW - usedW) / 2;
  const oy = padTop + (availH - usedH) / 2;

  for (const nd of nodes) {
    nd.x = nodes.length === 1 ? width / 2 : ox + (nd.x - minX) * scale;
    nd.y = nodes.length === 1 ? height / 2 : oy + (nd.y - minY) * scale;
  }

  // Light overlap de-collision pass so room boxes remain legible
  const minSepX = 76;
  const minSepY = 32;
  for (let pass = 0; pass < 16; pass++) {
    let moved = false;
    for (let i = 0; i < nodes.length; i++) {
      for (let j = i + 1; j < nodes.length; j++) {
        const dx = nodes[j].x - nodes[i].x;
        const dy = nodes[j].y - nodes[i].y;
        const adx = Math.abs(dx);
        const ady = Math.abs(dy);
        if (adx < minSepX && ady < minSepY) {
          const pushX = (minSepX - adx) * 0.25 * (dx >= 0 ? 1 : -1);
          const pushY = (minSepY - ady) * 0.25 * (dy >= 0 ? 1 : -1);
          nodes[i].x -= pushX;
          nodes[j].x += pushX;
          nodes[i].y -= pushY;
          nodes[j].y += pushY;
          moved = true;
        }
      }
    }
    if (!moved) break;
  }

  // Clamp neatly inside viewport
  for (const nd of nodes) {
    nd.x = Math.max(padLeft, Math.min(width - padRight, nd.x));
    nd.y = Math.max(padTop, Math.min(height - padBottom, nd.y));
  }
}

/**
 * Generates a clean, self-contained SVG topology mockup of a Rain World world_XX.txt file.
 *
 * @param {object|string} worldDataOrPath Parsed world object from loadWorldFile/parseWorldText or file path
 * @param {object} [options]
 */
export function renderRegionMockupSvg(worldDataOrPath, options = {}) {
  let worldPath = null;
  let world = worldDataOrPath;
  if (typeof worldDataOrPath === 'string') {
    worldPath = path.resolve(worldDataOrPath);
    world = loadWorldFile(worldPath);
  }
  if (!world || !Array.isArray(world.rooms)) {
    throw new Error('renderRegionMockupSvg expects a parsed worldData object or world_XX.txt path');
  }

  // Optional map_XX.txt coordinates (explicit or auto-discovered sibling if worldPath given)
  let mapData = options.mapData ?? null;
  if (typeof mapData === 'string') {
    mapData = fs.existsSync(mapData) ? loadMapFile(mapData) : null;
  } else if (!mapData && worldPath && options.autoLoadMap !== false) {
    const base = path.basename(worldPath);
    const m = base.match(/^world_(.+)\.txt$/i);
    if (m) {
      const siblingMap = path.join(path.dirname(worldPath), `map_${m[1]}.txt`);
      if (fs.existsSync(siblingMap)) {
        try {
          mapData = loadMapFile(siblingMap);
        } catch {
          mapData = null;
        }
      }
    }
  }

  const mapByRoom = new Map();
  if (mapData && Array.isArray(mapData.rooms)) {
    for (const mr of mapData.rooms) {
      mapByRoom.set(mr.name.toUpperCase(), mr);
    }
  }

  const explicitSubregions = options.subregions || {};
  const creatureCountByRoom = new Map();
  for (const c of world.creatures || []) {
    if (!c.room) continue;
    const key = c.room.toUpperCase();
    creatureCountByRoom.set(key, (creatureCountByRoom.get(key) || 0) + (c.spawns?.length || 1));
  }

  const roomMap = new Map();
  const nodes = [];
  const subregionOrder = [];
  const subregionSet = new Set();

  for (const r of world.rooms) {
    const key = r.name.toUpperCase();
    if (roomMap.has(key)) continue;
    const tags = (r.tags || []).map((t) => t.toUpperCase());
    const isShelter = tags.includes('SHELTER') || tags.includes('ANCIENTSHELTER');
    const isGate = tags.includes('GATE') || key.startsWith('GATE_');
    const kind = isGate ? 'gate' : isShelter ? 'shelter' : 'normal';
    const mapRec = mapByRoom.get(key) || null;
    const subregion =
      explicitSubregions[r.name] ||
      explicitSubregions[key] ||
      (mapRec?.subregion && mapRec.subregion.trim() ? mapRec.subregion.trim() : null) ||
      inferSubregionName(r.name, tags);

    if (!subregionSet.has(subregion)) {
      subregionSet.add(subregion);
      subregionOrder.push(subregion);
    }

    const node = {
      index: nodes.length,
      key,
      name: r.name,
      kind,
      tags,
      subregion,
      connections: r.connections || [],
      disconnectedSlots: (r.connections || []).filter((c) => c.toUpperCase() === 'DISCONNECTED' || c.toUpperCase() === 'DISCONECTED').length,
      creatureCount: creatureCountByRoom.get(key) || 0,
      mapRec,
      x: 0,
      y: 0,
      isGhost: false,
      degree: 0,
    };
    roomMap.set(key, node);
    nodes.push(node);
  }

  // Build edges & detect broken/one-way links
  const edges = [];
  const bidirSeen = new Set();
  const ghostMap = new Map();
  let bidirectionalEdges = 0;
  let oneWayEdges = 0;
  let brokenEdges = 0;

  for (const a of nodes) {
    a.connections.forEach((rawTarget, slotIdx) => {
      const tKey = String(rawTarget).trim().toUpperCase();
      if (!tKey || tKey === 'DISCONNECTED' || tKey === 'DISCONECTED') return;

      const b = roomMap.get(tKey);
      if (!b) {
        // Create red ghost node for missing target room
        let ghost = ghostMap.get(tKey);
        if (!ghost) {
          ghost = {
            index: nodes.length,
            key: `MISSING:${tKey}`,
            name: `? ${rawTarget}`,
            kind: 'missing',
            tags: [],
            subregion: 'Missing',
            connections: [],
            disconnectedSlots: 0,
            creatureCount: 0,
            mapRec: null,
            x: 0,
            y: 0,
            isGhost: true,
            degree: 0,
          };
          ghostMap.set(tKey, ghost);
          nodes.push(ghost);
        }
        edges.push({ from: a.key, to: ghost.key, kind: 'broken', slotIdx });
        a.degree++;
        ghost.degree++;
        brokenEdges++;
        return;
      }

      const backLink = b.connections.some((c) => c.toUpperCase() === a.key);
      if (backLink) {
        const pairKey = a.key < b.key ? `${a.key}|${b.key}` : `${b.key}|${a.key}`;
        if (!bidirSeen.has(pairKey)) {
          bidirSeen.add(pairKey);
          edges.push({ from: a.key, to: b.key, kind: 'bidirectional', slotIdx });
          a.degree++;
          b.degree++;
          bidirectionalEdges++;
        }
      } else {
        edges.push({ from: a.key, to: b.key, kind: 'one_way', slotIdx });
        a.degree++;
        b.degree++;
        oneWayEdges++;
      }
    });
  }

  const realNodes = nodes.filter((nd) => !nd.isGhost);
  const orphanedRooms = realNodes.filter((nd) => nd.degree === 0).length;

  // Dynamic viewport sizing so large regions stay clean & legible
  const baseW = Number(options.width ?? Math.max(1100, Math.min(2000, 760 + realNodes.length * 14)));
  const baseH = Number(options.height ?? Math.max(760, Math.min(1400, 520 + realNodes.length * 10)));
  const padLeft = 74;
  const padRight = 74;
  const padTop = 76;
  const padBottom = 86;

  // Determine layout: map_XX.txt coordinates vs deterministic force-directed layout
  const mappedCount = realNodes.filter((nd) => nd.mapRec !== null).length;
  const usedMapCoords = mappedCount >= Math.max(2, Math.ceil(realNodes.length * 0.4));

  if (usedMapCoords) {
    let sumX = 0, sumY = 0, cnt = 0;
    for (const nd of nodes) {
      if (nd.mapRec) {
        const mx = Number.isFinite(nd.mapRec.devX) && (nd.mapRec.devX !== 0 || nd.mapRec.devY !== 0)
          ? nd.mapRec.devX
          : nd.mapRec.canonX;
        const my = Number.isFinite(nd.mapRec.devY) && (nd.mapRec.devX !== 0 || nd.mapRec.devY !== 0)
          ? nd.mapRec.devY
          : nd.mapRec.canonY;
        nd.x = mx;
        nd.y = -my; // Rain World map coords have +Y upward
        sumX += nd.x;
        sumY += nd.y;
        cnt++;
      }
    }
    const avgX = cnt > 0 ? sumX / cnt : 0;
    const avgY = cnt > 0 ? sumY / cnt : 0;
    // Place unmapped/ghost nodes near their connected neighbor or along outer ring
    const nodeByKey = new Map(nodes.map((nd) => [nd.key, nd]));
    let unmappedIdx = 0;
    for (const nd of nodes) {
      if (nd.mapRec) continue;
      const nbEdge = edges.find((e) => (e.from === nd.key || e.to === nd.key));
      const nbKey = nbEdge ? (nbEdge.from === nd.key ? nbEdge.to : nbEdge.from) : null;
      const nb = nbKey ? nodeByKey.get(nbKey) : null;
      if (nb && nb.mapRec) {
        const ang = (unmappedIdx++ * 2.1) % (Math.PI * 2);
        nd.x = nb.x + Math.cos(ang) * 90;
        nd.y = nb.y + Math.sin(ang) * 90;
      } else {
        const ang = (unmappedIdx++ * 0.8);
        nd.x = avgX + Math.cos(ang) * 260;
        nd.y = avgY + Math.sin(ang) * 260;
      }
    }
    fitNodesToViewport(nodes, baseW, baseH, padLeft, padTop, padRight, padBottom);
  } else {
    computeForceLayout(nodes, edges, baseW, baseH, padLeft, padTop);
    fitNodesToViewport(nodes, baseW, baseH, padLeft, padTop, padRight, padBottom);
  }

  // Assign subregion colors
  const subregionColor = new Map();
  subregionOrder.forEach((sr, i) => {
    subregionColor.set(sr, SUBREGION_PALETTE[i % SUBREGION_PALETTE.length]);
  });

  const nodeByKey = new Map(nodes.map((nd) => [nd.key, nd]));
  const shelterCount = realNodes.filter((nd) => nd.kind === 'shelter').length;
  const gateCount = realNodes.filter((nd) => nd.kind === 'gate').length;
  const normalRooms = realNodes.length - shelterCount - gateCount;

  const title = options.title || (worldPath ? path.basename(worldPath, '.txt').toUpperCase() : 'REGION TOPOLOGY');
  const validation = options.validate !== false ? validateWorld(world) : null;

  const svgLines = [];
  svgLines.push(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${baseW} ${baseH}" width="${baseW}" height="${baseH}">`);
  svgLines.push(`  <defs>`);
  svgLines.push(`    <pattern id="rwGrid" width="40" height="40" patternUnits="userSpaceOnUse">`);
  svgLines.push(`      <path d="M 40 0 L 0 0 0 40" fill="none" stroke="#1b2230" stroke-width="1"/>`);
  svgLines.push(`    </pattern>`);
  svgLines.push(`    <marker id="arrowAmber" viewBox="0 0 10 10" refX="10" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">`);
  svgLines.push(`      <path d="M 0 1 L 10 5 L 0 9 z" fill="#f59e0b"/>`);
  svgLines.push(`    </marker>`);
  svgLines.push(`    <marker id="arrowRed" viewBox="0 0 10 10" refX="10" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">`);
  svgLines.push(`      <path d="M 0 1 L 10 5 L 0 9 z" fill="#ef4444"/>`);
  svgLines.push(`    </marker>`);
  svgLines.push(`  </defs>`);
  svgLines.push(`  <style>`);
  svgLines.push(`    .title { font: 700 18px "Segoe UI", system-ui, sans-serif; fill: #f1f5f9; letter-spacing: 0.6px; }`);
  svgLines.push(`    .subtitle { font: 500 12px "Consolas", monospace; fill: #94a3b8; }`);
  svgLines.push(`    .room-label { font: 600 10.5px "Consolas", monospace; fill: #f8fafc; text-anchor: middle; dominant-baseline: central; }`);
  svgLines.push(`    .room-sub { font: 500 8.5px "Segoe UI", sans-serif; fill: #cbd5e1; text-anchor: middle; }`);
  svgLines.push(`    .legend { font: 500 11px "Segoe UI", system-ui, sans-serif; fill: #cbd5e1; }`);
  svgLines.push(`  </style>`);

  // Background + subtle engineering grid
  svgLines.push(`  <rect width="${baseW}" height="${baseH}" fill="#0d1117"/>`);
  svgLines.push(`  <rect width="${baseW}" height="${baseH}" fill="url(#rwGrid)"/>`);

  // Header bar
  svgLines.push(`  <rect x="0" y="0" width="${baseW}" height="52" fill="#131924" stroke="#263145" stroke-width="1"/>`);
  svgLines.push(`  <text x="20" y="24" class="title">${escapeXml(title)}</text>`);
  const subTxt = `${realNodes.length} rooms (${normalRooms} std, ${shelterCount} shelter, ${gateCount} gate) | ${edges.length} links (${bidirectionalEdges} bidir, ${oneWayEdges} one-way, ${brokenEdges} broken) | Layout: ${usedMapCoords ? 'map_XX.txt' : 'force-directed'}`;
  svgLines.push(`  <text x="20" y="42" class="subtitle">${escapeXml(subTxt)}</text>`);

  // Health pill top-right
  const hasErrors = brokenEdges > 0 || oneWayEdges > 0 || (validation && validation.errorCount > 0);
  const pillCol = hasErrors ? '#991b1b' : orphanedRooms > 0 ? '#92400e' : '#166534';
  const pillBorder = hasErrors ? '#f87171' : orphanedRooms > 0 ? '#fbbf24' : '#4ade80';
  const pillLabel = hasErrors
    ? `${brokenEdges + oneWayEdges} LINK ISSUE(S)`
    : orphanedRooms > 0
    ? `${orphanedRooms} ORPHAN ROOM(S)`
    : 'GRAPH VALID';
  svgLines.push(`  <rect x="${baseW - 178}" y="13" width="160" height="26" rx="13" fill="${pillCol}" stroke="${pillBorder}" stroke-width="1.2"/>`);
  svgLines.push(`  <text x="${baseW - 98}" y="26" class="room-label">${escapeXml(pillLabel)}</text>`);

  // Edges layer
  svgLines.push(`  <g id="edges">`);
  for (const e of edges) {
    const a = nodeByKey.get(e.from);
    const b = nodeByKey.get(e.to);
    if (!a || !b) continue;
    const x1 = a.x.toFixed(1);
    const y1 = a.y.toFixed(1);
    const x2 = b.x.toFixed(1);
    const y2 = b.y.toFixed(1);

    if (e.kind === 'bidirectional') {
      svgLines.push(`    <line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="#64748b" stroke-width="2" stroke-opacity="0.72"/>`);
    } else if (e.kind === 'one_way') {
      svgLines.push(`    <line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="#f59e0b" stroke-width="2.2" stroke-dasharray="6,4" marker-end="url(#arrowAmber)"/>`);
    } else {
      svgLines.push(`    <line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="#ef4444" stroke-width="2.2" stroke-dasharray="4,4" marker-end="url(#arrowRed)"/>`);
    }
  }
  svgLines.push(`  </g>`);

  // Nodes layer
  svgLines.push(`  <g id="nodes">`);
  for (const nd of nodes) {
    const cx = nd.x;
    const cy = nd.y;
    const srCol = nd.isGhost ? '#ef4444' : (subregionColor.get(nd.subregion) || '#38bdf8');
    const isOrphan = !nd.isGhost && nd.degree === 0;
    const labelW = Math.max(58, Math.min(130, nd.name.length * 6.8 + 16));

    if (isOrphan) {
      svgLines.push(`    <circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="26" fill="none" stroke="#ef4444" stroke-width="1.5" stroke-dasharray="4,3"/>`);
    }

    if (nd.kind === 'shelter') {
      // Green diamond
      const rx = Math.max(30, labelW * 0.56);
      const ry = 22;
      const pts = [
        `${cx.toFixed(1)},${(cy - ry).toFixed(1)}`,
        `${(cx + rx).toFixed(1)},${cy.toFixed(1)}`,
        `${cx.toFixed(1)},${(cy + ry).toFixed(1)}`,
        `${(cx - rx).toFixed(1)},${cy.toFixed(1)}`,
      ].join(' ');
      svgLines.push(`    <polygon points="${pts}" fill="#0f2f22" stroke="#22c55e" stroke-width="2.4"/>`);
      svgLines.push(`    <text x="${cx.toFixed(1)}" y="${cy.toFixed(1)}" class="room-label">${escapeXml(nd.name)}</text>`);
    } else if (nd.kind === 'gate') {
      // Gold hexagon
      const rx = Math.max(36, labelW * 0.58);
      const ry = 18;
      const pts = [
        `${(cx - rx * 0.72).toFixed(1)},${(cy - ry).toFixed(1)}`,
        `${(cx + rx * 0.72).toFixed(1)},${(cy - ry).toFixed(1)}`,
        `${(cx + rx).toFixed(1)},${cy.toFixed(1)}`,
        `${(cx + rx * 0.72).toFixed(1)},${(cy + ry).toFixed(1)}`,
        `${(cx - rx * 0.72).toFixed(1)},${(cy + ry).toFixed(1)}`,
        `${(cx - rx).toFixed(1)},${cy.toFixed(1)}`,
      ].join(' ');
      svgLines.push(`    <polygon points="${pts}" fill="#31240a" stroke="#eab308" stroke-width="2.4"/>`);
      svgLines.push(`    <text x="${cx.toFixed(1)}" y="${cy.toFixed(1)}" class="room-label">${escapeXml(nd.name)}</text>`);
    } else if (nd.isGhost) {
      const rw = labelW;
      const rh = 24;
      svgLines.push(`    <rect x="${(cx - rw / 2).toFixed(1)}" y="${(cy - rh / 2).toFixed(1)}" width="${rw.toFixed(1)}" height="${rh}" rx="6" fill="#3a1216" stroke="#ef4444" stroke-width="2" stroke-dasharray="4,3"/>`);
      svgLines.push(`    <text x="${cx.toFixed(1)}" y="${cy.toFixed(1)}" class="room-label">${escapeXml(nd.name)}</text>`);
    } else {
      // Normal rounded box tinted by subregion
      const rw = labelW;
      const rh = 24;
      svgLines.push(`    <rect x="${(cx - rw / 2).toFixed(1)}" y="${(cy - rh / 2).toFixed(1)}" width="${rw.toFixed(1)}" height="${rh}" rx="6" fill="#172030" stroke="${srCol}" stroke-width="2"/>`);
      svgLines.push(`    <text x="${cx.toFixed(1)}" y="${cy.toFixed(1)}" class="room-label">${escapeXml(nd.name)}</text>`);
      if (nd.disconnectedSlots > 0) {
        svgLines.push(`    <circle cx="${(cx + rw / 2).toFixed(1)}" cy="${(cy - rh / 2).toFixed(1)}" r="6" fill="#475569" stroke="#cbd5e1" stroke-width="1"/>`);
        svgLines.push(`    <text x="${(cx + rw / 2).toFixed(1)}" y="${(cy - rh / 2).toFixed(1)}" class="room-label" style="font-size:8px;">${nd.disconnectedSlots}</text>`);
      }
    }
  }
  svgLines.push(`  </g>`);

  // Bottom Legend Bar
  const legY = baseH - 48;
  svgLines.push(`  <rect x="0" y="${legY}" width="${baseW}" height="48" fill="#131924" stroke="#263145" stroke-width="1"/>`);
  // Shape key (left)
  svgLines.push(`  <rect x="18" y="${legY + 14}" width="20" height="14" rx="4" fill="#172030" stroke="#38bdf8" stroke-width="1.8"/>`);
  svgLines.push(`  <text x="44" y="${legY + 25}" class="legend">Room</text>`);

  svgLines.push(`  <polygon points="100,${legY + 11} 112,${legY + 21} 100,${legY + 31} 88,${legY + 21}" fill="#0f2f22" stroke="#22c55e" stroke-width="1.8"/>`);
  svgLines.push(`  <text x="118" y="${legY + 25}" class="legend">Shelter</text>`);

  svgLines.push(`  <polygon points="178,${legY + 13} 192,${legY + 13} 198,${legY + 21} 192,${legY + 29} 178,${legY + 29} 172,${legY + 21}" fill="#31240a" stroke="#eab308" stroke-width="1.8"/>`);
  svgLines.push(`  <text x="205" y="${legY + 25}" class="legend">Gate</text>`);

  svgLines.push(`  <line x1="252" y1="${legY + 21}" x2="278" y2="${legY + 21}" stroke="#64748b" stroke-width="2"/>`);
  svgLines.push(`  <text x="284" y="${legY + 25}" class="legend">Link</text>`);

  svgLines.push(`  <line x1="322" y1="${legY + 21}" x2="348" y2="${legY + 21}" stroke="#f59e0b" stroke-width="2" stroke-dasharray="5,3"/>`);
  svgLines.push(`  <text x="354" y="${legY + 25}" class="legend">One-way</text>`);

  svgLines.push(`  <line x1="418" y1="${legY + 21}" x2="444" y2="${legY + 21}" stroke="#ef4444" stroke-width="2" stroke-dasharray="4,3"/>`);
  svgLines.push(`  <text x="450" y="${legY + 25}" class="legend">Broken</text>`);

  // Subregion swatches (right side of legend)
  let sx = 520;
  for (const sr of subregionOrder) {
    const col = subregionColor.get(sr);
    const label = sr.length > 16 ? sr.slice(0, 15) + '…' : sr;
    const estW = 16 + label.length * 6.5 + 14;
    if (sx + estW > baseW - 14) break;
    svgLines.push(`  <rect x="${sx}" y="${legY + 15}" width="11" height="11" rx="2" fill="${col}"/>`);
    svgLines.push(`  <text x="${sx + 16}" y="${legY + 25}" class="legend">${escapeXml(label)}</text>`);
    sx += Math.round(estW);
  }

  svgLines.push(`</svg>\n`);
  const svg = svgLines.join('\n');

  const outPath = options.outPath ? path.resolve(options.outPath) : null;
  if (outPath) {
    fs.mkdirSync(path.dirname(outPath), { recursive: true });
    fs.writeFileSync(outPath, svg, 'utf8');
  }

  return {
    outPath,
    svg,
    roomCount: realNodes.length,
    edgeCount: edges.length,
    stats: {
      shelters: shelterCount,
      gates: gateCount,
      normalRooms,
      subregionCount: subregionOrder.length,
      subregions: subregionOrder,
      bidirectionalEdges,
      oneWayEdges,
      brokenEdges,
      orphanedRooms,
      usedMapCoords,
      ...(validation ? { validationErrorCount: validation.errorCount, validationWarningCount: validation.warningCount } : {}),
    },
  };
}
