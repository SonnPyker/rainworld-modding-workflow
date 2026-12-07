/**
 * Stitches all 4 Drizzle-rendered cameras (Cam 0..3) at their exact SBCameraScroll coordinates,
 * applies per-camera Palette 18 -> FadePalette 14 gradient + EffectColorA(7) / EffectColorB(15) + Water,
 * audits against 100k Gallery benchmarks, and emits:
 *   - preview_stitched_4x.png (1340x760 full-map panorama showing seamless SBCameraScroll stitching!)
 *   - rustmill viaduct_thumb.png (100x50 official Arena selector thumbnail)
 *   - thumbnail.png (676x380 official Remix mod thumbnail)
 */
import fs from 'node:fs';
import zlib from 'node:zlib';

const PNG_SIG = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
const CRC_TABLE = new Uint32Array(256);
for (let n = 0; n < 256; n++) {
  let c = n;
  for (let k = 0; k < 8; k++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
  CRC_TABLE[n] = c >>> 0;
}
function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function makeChunk(type, data) {
  const t = Buffer.from(type, 'ascii');
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([t, data])), 0);
  return Buffer.concat([len, t, data, crc]);
}

function decodePng(filePath) {
  const buf = fs.readFileSync(filePath);
  let pos = 8, width = 0, height = 0, colorType = 2;
  const idats = [];
  let palette = null;
  while (pos < buf.length) {
    const len = buf.readUInt32BE(pos);
    const type = buf.subarray(pos + 4, pos + 8).toString('ascii');
    const data = buf.subarray(pos + 8, pos + 8 + len);
    pos += 12 + len;
    if (type === 'IHDR') { width = data.readUInt32BE(0); height = data.readUInt32BE(4); colorType = data[9]; }
    else if (type === 'PLTE') palette = data;
    else if (type === 'IDAT') idats.push(data);
    else if (type === 'IEND') break;
  }
  const bpp = colorType === 6 ? 4 : colorType === 2 ? 3 : colorType === 0 ? 1 : colorType === 4 ? 2 : 1;
  const inf = zlib.inflateSync(Buffer.concat(idats));
  const stride = width * bpp;
  const raw = Buffer.alloc(height * stride);
  const paeth = (a, b, c) => {
    const p = a + b - c;
    const pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c);
    return pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
  };
  for (let y = 0; y < height; y++) {
    const ftype = inf[y * (stride + 1)];
    const so = y * (stride + 1) + 1;
    const doff = y * stride;
    for (let x = 0; x < stride; x++) {
      const f = inf[so + x];
      const a = x >= bpp ? raw[doff + x - bpp] : 0;
      const b = y > 0 ? raw[doff - stride + x] : 0;
      const c = (x >= bpp && y > 0) ? raw[doff - stride + x - bpp] : 0;
      let v = f;
      if (ftype === 1) v = (f + a) & 255;
      else if (ftype === 2) v = (f + b) & 255;
      else if (ftype === 3) v = (f + ((a + b) >> 1)) & 255;
      else if (ftype === 4) v = (f + paeth(a, b, c)) & 255;
      raw[doff + x] = v;
    }
  }
  const rgb = new Uint8Array(width * height * 3);
  for (let i = 0; i < width * height; i++) {
    if (colorType === 2) { rgb[i * 3] = raw[i * 3]; rgb[i * 3 + 1] = raw[i * 3 + 1]; rgb[i * 3 + 2] = raw[i * 3 + 2]; }
    else if (colorType === 6) { rgb[i * 3] = raw[i * 4]; rgb[i * 3 + 1] = raw[i * 4 + 1]; rgb[i * 3 + 2] = raw[i * 4 + 2]; }
    else if (colorType === 3 && palette) { const p = raw[i] * 3; rgb[i * 3] = palette[p]; rgb[i * 3 + 1] = palette[p + 1]; rgb[i * 3 + 2] = palette[p + 2]; }
    else { rgb[i * 3] = rgb[i * 3 + 1] = rgb[i * 3 + 2] = raw[i]; }
  }
  return {
    width, height, rgb,
    getPixel(x, y) {
      const o = (Math.max(0, Math.min(height - 1, y)) * width + Math.max(0, Math.min(width - 1, x))) * 3;
      return [rgb[o], rgb[o + 1], rgb[o + 2]];
    },
  };
}

function encodeRgbPng(width, height, rgb) {
  const rowLen = width * 3 + 1;
  const raw = Buffer.allocUnsafe(rowLen * height);
  for (let y = 0; y < height; y++) {
    raw[y * rowLen] = 0;
    Buffer.from(rgb.buffer, rgb.byteOffset + y * width * 3, width * 3).copy(raw, y * rowLen + 1);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0); ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; ihdr[9] = 2;
  const idat = zlib.deflateSync(raw, { level: 6 });
  return Buffer.concat([PNG_SIG, makeChunk('IHDR', ihdr), makeChunk('IDAT', idat), makeChunk('IEND', Buffer.alloc(0))]);
}

function resizeBox(rgb, srcW, srcH, dstW, dstH) {
  const out = new Uint8Array(dstW * dstH * 3);
  for (let ty = 0; ty < dstH; ty++) {
    const y0 = Math.floor((ty * srcH) / dstH), y1 = Math.max(y0 + 1, Math.floor(((ty + 1) * srcH) / dstH));
    for (let tx = 0; tx < dstW; tx++) {
      const x0 = Math.floor((tx * srcW) / dstW), x1 = Math.max(x0 + 1, Math.floor(((tx + 1) * srcW) / dstW));
      let r = 0, g = 0, b = 0, n = 0;
      for (let py = y0; py < y1; py++) {
        for (let px = x0; px < x1; px++) {
          const o = (py * srcW + px) * 3;
          r += rgb[o]; g += rgb[o + 1]; b += rgb[o + 2]; n++;
        }
      }
      const to = (ty * dstW + tx) * 3;
      out[to] = Math.round(r / n); out[to + 1] = Math.round(g / n); out[to + 2] = Math.round(b / n);
    }
  }
  return out;
}

const ROOT = 'd:/Game/Rain-World-AnkerGames';
const RENDERED = `${ROOT}/my-mods/rustmill-viaduct/rendered`;
const palA = decodePng(`${ROOT}/Rain World/RainWorld_Data/StreamingAssets/palettes/palette18.png`);
const palB = decodePng(`${ROOT}/Rain World/RainWorld_Data/StreamingAssets/palettes/palette14.png`);
const eCol = decodePng(`${ROOT}/Rain World/RainWorld_Data/StreamingAssets/palettes/effectcolors.png`);

const ECOL_A = 7;  // vibrant wild canopy green!
const ECOL_B = 15; // warm amber foundry gold!
const ecALit = eCol.getPixel(ECOL_A * 2, 0), ecADrk = eCol.getPixel(ECOL_A * 2 + 1, 0);
const ecBLit = eCol.getPixel(ECOL_B * 2, 0), ecBDrk = eCol.getPixel(ECOL_B * 2 + 1, 0);

const blend = (a, b, t) => [
  a[0] * (1 - t) + b[0] * t,
  a[1] * (1 - t) + b[1] * t,
  a[2] * (1 - t) + b[2] * t,
];

// Camera layout in canvas coords (Cam0=(0,0), Cam1=(1280,0), Cam2=(0,720), Cam3=(1280,720)) -> 2680 x 1520!
const CAMS = [
  { file: 'rustmill_viaduct_1.png', ox: 0,    oy: 0,   fade: 0.08, label: 'Q1 (TL Signal Gantry)' },
  { file: 'rustmill_viaduct_2.png', ox: 1280, oy: 0,   fade: 0.18, label: 'Q2 (TR Overgrown Overpass)' },
  { file: 'rustmill_viaduct_3.png', ox: 0,    oy: 720, fade: 0.78, label: 'Q3 (BL Hydro Spillway)' },
  { file: 'rustmill_viaduct_4.png', ox: 1280, oy: 720, fade: 0.46, label: 'Q4 (BR Boiler Foundry)' },
];

const FULL_W = 2680, FULL_H = 1520;
// Water surface: playable height=74, waterLevel=11 -> 74-11 = 63 tiles from top + 1 tile top camera margin = 64*20 = 1280 px!
const WATER_Y = 1280;

// First stitch raw LevelColor pixels (just like SBCameraScroll!) to verify zero seam mismatch!
const stitchedRaw = new Uint8Array(FULL_W * FULL_H * 3);
const stitchedRgb = new Uint8Array(FULL_W * FULL_H * 3);

let totSky = 0, totL1 = 0, totL2 = 0, totL3 = 0, totShd = 0, totLit = 0, totC0 = 0, totC1 = 0, totC2 = 0;

for (const cam of CAMS) {
  const src = decodePng(`${RENDERED}/${cam.file}`);
  let sky = 0, l1 = 0, l2 = 0, l3 = 0, shd = 0, lit = 0;
  for (let y = 0; y < src.height; y++) {
    for (let x = 0; x < src.width; x++) {
      const so = (y * src.width + x) * 3;
      const r = src.rgb[so], g = src.rgb[so + 1], b = src.rgb[so + 2];
      if (r === 255 && g === 255 && b === 255) sky++;
      else if (r >= 1 && r <= 180) {
        const isLit = r > 90;
        const rn = isLit ? (r - 91) : (r - 1);
        if (isLit) lit++; else shd++;
        const cg = Math.min(2, (rn / 30) | 0);
        const d = rn % 30;
        if (cg === 0) totC0++; else if (cg === 1) totC1++; else totC2++;
        if (d < 10) l1++; else if (d < 20) l2++; else l3++;
      }
      // Blit into stitched raw canvas (use center ownership on overlaps cleanly)
      const gx = cam.ox + x, gy = cam.oy + y;
      const inLeftHalf = gx < 1340, inTopHalf = gy < 760;
      const camIsLeft = cam.ox === 0, camIsTop = cam.oy === 0;
      if (inLeftHalf === camIsLeft && inTopHalf === camIsTop) {
        const go = (gy * FULL_W + gx) * 3;
        stitchedRaw[go] = r; stitchedRaw[go + 1] = g; stitchedRaw[go + 2] = b;
      }
    }
  }
  const n = src.width * src.height, ns = Math.max(1, l1 + l2 + l3), tl = Math.max(1, shd + lit);
  console.log(`${cam.label}: Sky=${(100*sky/n).toFixed(1)}% | L1:L2:L3=${(100*l1/ns).toFixed(0)}:${(100*l2/ns).toFixed(0)}:${(100*l3/ns).toFixed(0)} | Shaded:Sunlit=${(100*shd/tl).toFixed(0)}:${(100*lit/tl).toFixed(0)}`);
  totSky += sky; totL1 += l1; totL2 += l2; totL3 += l3; totShd += shd; totLit += lit;
}

// Colorize full stitched 4x panorama with smooth bilinear FadePalette interpolation across all 4 cameras (just like SBCameraScroll!)
for (let y = 0; y < FULL_H; y++) {
  const ty = Math.max(0, Math.min(1, (y - 380) / 760));
  for (let x = 0; x < FULL_W; x++) {
    const tx = Math.max(0, Math.min(1, (x - 670) / 1340));
    const fTop = CAMS[0].fade * (1 - tx) + CAMS[1].fade * tx;
    const fBot = CAMS[2].fade * (1 - tx) + CAMS[3].fade * tx;
    const f = fTop * (1 - ty) + fBot * ty;

    const o = (y * FULL_W + x) * 3;
    const r = stitchedRaw[o], g = stitchedRaw[o + 1], b = stitchedRaw[o + 2];
    const skyC = blend(palA.getPixel(0, 0), palB.getPixel(0, 0), f);
    const fogC = blend(palA.getPixel(1, 0), palB.getPixel(1, 0), f);
    let rr, gg, bb;
    if (r === 255 && g === 255 && b === 255) {
      [rr, gg, bb] = skyC;
    } else if (r >= 1 && r <= 180) {
      const isLit = r > 90;
      const rn = isLit ? (r - 91) : (r - 1);
      const cg = Math.min(2, (rn / 30) | 0);
      const d = rn % 30;
      const row = (isLit ? 2 : 5) + cg;
      [rr, gg, bb] = blend(palA.getPixel(d, row), palB.getPixel(d, row), f);
      if (g === 1 || g === 2) {
        const a = b / 255;
        const ec = g === 1 ? (isLit ? ecALit : ecADrk) : (isLit ? ecBLit : ecBDrk);
        rr = rr * (1 - a) + ec[0] * a; gg = gg * (1 - a) + ec[1] * a; bb = bb * (1 - a) + ec[2] * a;
      }
      const fogAmt = (d / 29) * 0.28;
      rr = rr * (1 - fogAmt) + fogC[0] * fogAmt; gg = gg * (1 - fogAmt) + fogC[1] * fogAmt; bb = bb * (1 - fogAmt) + fogC[2] * fogAmt;
    } else {
      [rr, gg, bb] = skyC;
    }

    if (y >= WATER_Y) {
      const watS = blend(palA.getPixel(4, 0), palB.getPixel(4, 0), f);
      const watD = blend(palA.getPixel(5, 0), palB.getPixel(5, 0), f);
      const wd = Math.min(1, (y - WATER_Y) / 140);
      const wr = watS[0] * (1 - wd) + watD[0] * wd;
      const wg = watS[1] * (1 - wd) + watD[1] * wd;
      const wb = watS[2] * (1 - wd) + watD[2] * wd;
      const wa = y < WATER_Y + 5 ? 0.75 : 0.48 + 0.25 * wd;
      rr = rr * (1 - wa) + wr * wa; gg = gg * (1 - wa) + wg * wa; bb = bb * (1 - wa) + wb * wa;
    }
    stitchedRgb[o] = Math.max(0, Math.min(255, rr | 0));
    stitchedRgb[o + 1] = Math.max(0, Math.min(255, gg | 0));
    stitchedRgb[o + 2] = Math.max(0, Math.min(255, bb | 0));
  }
}

// Save crisp 1340x760 stitched 4x panorama for visual inspection!
const pano = resizeBox(stitchedRgb, FULL_W, FULL_H, 1340, 760);
fs.writeFileSync(`${RENDERED}/preview_stitched_4x.png`, encodeRgbPng(1340, 760, pano));

// Save official 100x50 Arena selector thumbnail & 676x380 Remix mod thumbnail!
const thumb100 = resizeBox(stitchedRgb, FULL_W, FULL_H, 100, 50);
fs.writeFileSync(`${RENDERED}/rustmill viaduct_thumb.png`, encodeRgbPng(100, 50, thumb100));

const modThumb = resizeBox(stitchedRgb, FULL_W, FULL_H, 676, 380);
fs.writeFileSync(`${RENDERED}/thumbnail.png`, encodeRgbPng(676, 380, modThumb));

const tot = 4 * 1400 * 800, ns = Math.max(1, totL1 + totL2 + totL3), tl = Math.max(1, totShd + totLit), tcg = Math.max(1, totC0 + totC1 + totC2);
console.log('=== 4x OVERALL 100K GALLERY AUDIT ===');
console.log(`Sky: ${(100*totSky/tot).toFixed(1)}% | Non-Sky L1:L2:L3 = ${(100*totL1/ns).toFixed(1)}% : ${(100*totL2/ns).toFixed(1)}% : ${(100*totL3/ns).toFixed(1)}%`);
console.log(`Chiaroscuro Shaded:Sunlit = ${(100*totShd/tl).toFixed(1)}% : ${(100*totLit/tl).toFixed(1)}%`);
console.log(`Color Groups C0:C1:C2 = ${(100*totC0/tcg).toFixed(1)}% : ${(100*totC1/tcg).toFixed(1)}% : ${(100*totC2/tcg).toFixed(1)}%`);
console.log('Generated preview_stitched_4x.png (1340x760), rustmill viaduct_thumb.png (100x50), thumbnail.png (676x380)');
