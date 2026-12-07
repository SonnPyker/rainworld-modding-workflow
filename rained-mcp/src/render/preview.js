/**
 * True-Color Rain World Palette Compositor & Visual Taste Telemetry Analyzer.
 *
 * Applies any real Rain World 32x16 palette PNG (and optional fadePalette + effectcolors.png)
 * to a Drizzle-rendered level PNG (<room>_1.png), producing an authentic in-game screenshot preview
 * so AI agents and humans can visually inspect lighting, depth layers, materials, effects, and mood
 * without launching Rain World.
 */
import fs from 'node:fs';
import path from 'node:path';
import { decodePng, encodePng } from '../png.js';

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function clampByte(v) {
  return v <= 0 ? 0 : v >= 255 ? 255 : Math.round(v);
}

function sampleRgb(img, x, y) {
  const cx = Math.max(0, Math.min(img.width - 1, x));
  const cy = Math.max(0, Math.min(img.height - 1, y));
  const i = (cy * img.width + cx) * img.channels;
  return [img.data[i], img.data[i + 1], img.data[i + 2]];
}

export function resolvePalettePath(palette, config) {
  if (typeof palette === 'string' && fs.existsSync(palette)) {
    return path.resolve(palette);
  }
  const palName = typeof palette === 'number' || /^\-?\d+$/.test(String(palette))
    ? `palette${palette}.png`
    : String(palette).endsWith('.png') ? String(palette) : `${palette}.png`;

  const candidates = [
    config.rainWorldDir ? path.join(config.rainWorldDir, 'RainWorld_Data', 'StreamingAssets', 'palettes', palName) : null,
    config.rainedDir ? path.join(config.rainedDir, 'config', 'palettes', palName) : null,
    config.assetsDir ? path.join(config.assetsDir, 'palettes', palName) : null,
  ].filter(Boolean);

  for (const c of candidates) {
    if (fs.existsSync(c)) return path.resolve(c);
  }
  throw new Error(`Palette '${palette}' not found. Checked: ${candidates.join(', ')}`);
}

function resolveEffectColorsPath(config) {
  const candidates = [
    config.rainWorldDir ? path.join(config.rainWorldDir, 'RainWorld_Data', 'StreamingAssets', 'palettes', 'effectcolors.png') : null,
  ].filter(Boolean);
  for (const c of candidates) {
    if (fs.existsSync(c)) return path.resolve(c);
  }
  return null;
}

function blendPaletteRgb(palA, palB, fade, x, y, darkness) {
  const dayA = sampleRgb(palA, x, y);
  const nightA = palA.height >= 16 ? sampleRgb(palA, x, y + 8) : dayA;
  let r = lerp(dayA[0], nightA[0], darkness);
  let g = lerp(dayA[1], nightA[1], darkness);
  let b = lerp(dayA[2], nightA[2], darkness);

  if (palB && fade > 0) {
    const dayB = sampleRgb(palB, x, y);
    const nightB = palB.height >= 16 ? sampleRgb(palB, x, y + 8) : dayB;
    const br = lerp(dayB[0], nightB[0], darkness);
    const bg = lerp(dayB[1], nightB[1], darkness);
    const bb = lerp(dayB[2], nightB[2], darkness);
    r = lerp(r, br, fade);
    g = lerp(g, bg, fade);
    b = lerp(b, bb, fade);
  }
  return [r, g, b];
}

/**
 * Renders a true-color Rain World preview PNG from a Drizzle-rendered level screen PNG
 * and returns quantitative visual taste metrics (L1/L2/L3 depth, Sky%, Sunlit%, C0/C1/C2, Vertical Thirds).
 */
export function renderPalettePreview({
  renderedPngPath,
  outputPath = null,
  palette = 0,
  fadePalette = null,
  fadeStrength = 0,
  effectColorA = 1,
  effectColorB = 4,
  darkness = 0,
  fogBoost = 0.08,
  config,
}) {
  const srcPath = path.resolve(renderedPngPath);
  if (!fs.existsSync(srcPath)) throw new Error(`Rendered PNG not found: ${srcPath}`);

  const palAPath = resolvePalettePath(palette, config);
  const palA = decodePng(fs.readFileSync(palAPath));
  const palBPath = fadePalette !== null && fadePalette !== undefined && fadeStrength > 0
    ? resolvePalettePath(fadePalette, config)
    : null;
  const palB = palBPath ? decodePng(fs.readFileSync(palBPath)) : null;

  const ecPath = resolveEffectColorsPath(config);
  const ecImg = ecPath ? decodePng(fs.readFileSync(ecPath)) : null;

  const src = decodePng(fs.readFileSync(srcPath));
  const out = new Uint8Array(src.width * src.height * 3);

  const dark = Math.max(0, Math.min(1, Number(darkness) || 0));
  const fade = palB ? Math.max(0, Math.min(1, Number(fadeStrength) || 0)) : 0;

  // Precompute palette lookup tables for fast compositing
  const skyCol = blendPaletteRgb(palA, palB, fade, 0, 0, dark);
  const fogCol = blendPaletteRgb(palA, palB, fade, 1, 0, dark);
  // Rows 2..7: 2=Sunlit C2(Lit), 3=Sunlit C1(Neutral), 4=Sunlit C0(Shadow), 5=Shaded C2, 6=Shaded C1, 7=Shaded C0
  const lut = Array.from({ length: 6 }, (_, ri) =>
    Array.from({ length: 30 }, (_, d) => blendPaletteRgb(palA, palB, fade, d, 2 + ri, dark))
  );

  // Effect color LUTs (A & B, sunlit/shaded, depth 0..29)
  const buildEcLut = (ecIdx) => {
    if (!ecImg) return null;
    const colX = Math.max(0, Math.min(ecImg.width - 2, Math.trunc(ecIdx) * 2));
    const litF = sampleRgb(ecImg, colX, 0);
    const litB = sampleRgb(ecImg, colX, 1);
    const shdF = sampleRgb(ecImg, colX, 2);
    const shdB = sampleRgb(ecImg, colX, 3);
    return {
      sun: Array.from({ length: 30 }, (_, d) => {
        const t = d / 29;
        return [lerp(litF[0], litB[0], t), lerp(litF[1], litB[1], t), lerp(litF[2], litB[2], t)];
      }),
      shade: Array.from({ length: 30 }, (_, d) => {
        const t = d / 29;
        return [lerp(shdF[0], shdB[0], t), lerp(shdF[1], shdB[1], t), lerp(shdF[2], shdB[2], t)];
      }),
    };
  };
  const ecA = buildEcLut(effectColorA);
  const ecB = buildEcLut(effectColorB);

  // Telemetry accumulators
  const totalPx = src.width * src.height;
  let skyPx = 0;
  let l1Px = 0;
  let l2Px = 0;
  let l3Px = 0;
  let sunlitPx = 0;
  let shadedPx = 0;
  const cPx = [0, 0, 0];
  let effectPx = 0;
  const thirdL1 = [0, 0, 0];
  const thirdTot = [0, 0, 0];
  const thirdH = src.height / 3;

  for (let y = 0; y < src.height; y++) {
    const skyGrad = (y / Math.max(1, src.height - 1)) * 0.28;
    const thirdIdx = Math.min(2, Math.floor(y / thirdH));

    for (let x = 0; x < src.width; x++) {
      const si = (y * src.width + x) * src.channels;
      const di = (y * src.width + x) * 3;
      const r = src.data[si];
      const g = src.data[si + 1];
      const b = src.data[si + 2];
      thirdTot[thirdIdx]++;

      if (r === 255 && g === 255 && b === 255) {
        skyPx++;
        out[di] = clampByte(lerp(skyCol[0], fogCol[0], skyGrad));
        out[di + 1] = clampByte(lerp(skyCol[1], fogCol[1], skyGrad));
        out[di + 2] = clampByte(lerp(skyCol[2], fogCol[2], skyGrad));
        continue;
      }

      if (r === 0) {
        out[di] = 0;
        out[di + 1] = 0;
        out[di + 2] = 0;
        continue;
      }

      const sunlit = r > 90;
      const rNorm = Math.max(0, Math.min(89, (sunlit ? r - 91 : r - 1)));
      const depth = rNorm % 30;
      const shadeGroup = Math.floor(rNorm / 30); // 0=C0(dark face), 1=C1(neutral), 2=C2(lit bevel)

      if (sunlit) sunlitPx++;
      else shadedPx++;
      cPx[shadeGroup]++;
      if (depth < 10) {
        l1Px++;
        thirdL1[thirdIdx]++;
      } else if (depth < 20) {
        l2Px++;
      } else {
        l3Px++;
      }

      // Map shadeGroup (0,1,2) -> palette rows (4,3,2 sunlit) or (7,6,5 shaded) -> lut index (2,1,0) or (5,4,3)
      const lutIdx = (sunlit ? 2 : 5) - shadeGroup;
      let [cr, cg, cb] = lut[lutIdx][depth];

      // Effect Color A / B blending via G & B channels
      const ecMode = g & 3;
      if ((ecMode === 1 || ecMode === 2) && b > 0) {
        const ecLut = ecMode === 1 ? ecA : ecB;
        if (ecLut) {
          const ecCol = (sunlit ? ecLut.sun : ecLut.shade)[depth];
          const mix = b / 255;
          cr = lerp(cr, ecCol[0], mix);
          cg = lerp(cg, ecCol[1], mix);
          cb = lerp(cb, ecCol[2], mix);
          effectPx++;
        }
      }

      // Subtle atmospheric depth fog at far sublayers (depth 18..29)
      if (depth >= 18 && fogBoost > 0) {
        const fMix = ((depth - 17) / 12) * Number(fogBoost);
        cr = lerp(cr, fogCol[0], fMix);
        cg = lerp(cg, fogCol[1], fMix);
        cb = lerp(cb, fogCol[2], fMix);
      }

      out[di] = clampByte(cr);
      out[di + 1] = clampByte(cg);
      out[di + 2] = clampByte(cb);
    }
  }

  const outPath = outputPath
    ? path.resolve(outputPath)
    : path.join(path.dirname(srcPath), `${path.basename(srcPath, '.png')}_preview_p${palette}.png`);
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  const pngBuf = encodePng(src.width, src.height, 3, out);
  fs.writeFileSync(outPath, pngBuf);

  const archPx = Math.max(1, totalPx - skyPx);
  const pct = (v, denom) => Number(((v * 100) / Math.max(1, denom)).toFixed(1));

  return {
    sourcePng: srcPath,
    previewPng: outPath,
    palettePath: palAPath,
    fadePalettePath: palBPath,
    width: src.width,
    height: src.height,
    bytes: pngBuf.length,
    tasteMetrics: {
      skyPercent: pct(skyPx, totalPx),
      archDepthRatio: {
        l1Percent: pct(l1Px, archPx),
        l2Percent: pct(l2Px, archPx),
        l3Percent: pct(l3Px, archPx),
        backdropPercent: pct(l2Px + l3Px, archPx),
      },
      chiaroscuro: {
        sunlitPercent: pct(sunlitPx, archPx),
        shadedPercent: pct(shadedPx, archPx),
      },
      materialBands: {
        c0Percent: pct(cPx[0], archPx),
        c1Percent: pct(cPx[1], archPx),
        c2Percent: pct(cPx[2], archPx),
      },
      effectPixelPercent: pct(effectPx, archPx),
      verticalThirdsL1: {
        topPercent: pct(thirdL1[0], thirdTot[0]),
        midPercent: pct(thirdL1[1], thirdTot[1]),
        bottomPercent: pct(thirdL1[2], thirdTot[2]),
      },
    },
  };
}
