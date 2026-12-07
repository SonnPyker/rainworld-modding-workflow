/**
 * Pure-Node Rain World Palette Previewer, 100k Gallery Auditor & Official 100x50 Thumbnail Generator
 * Zero external dependencies — decodes PNGs via node:zlib in ~200ms!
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
  if (!buf.subarray(0, 8).equals(PNG_SIG)) throw new Error('Not a PNG: ' + filePath);
  let pos = 8;
  let width = 0, height = 0, bitDepth = 8, colorType = 2;
  const idats = [];
  let palette = null;
  while (pos < buf.length) {
    const len = buf.readUInt32BE(pos);
    const type = buf.subarray(pos + 4, pos + 8).toString('ascii');
    const data = buf.subarray(pos + 8, pos + 8 + len);
    pos += 12 + len;
    if (type === 'IHDR') {
      width = data.readUInt32BE(0);
      height = data.readUInt32BE(4);
      bitDepth = data[8];
      colorType = data[9];
    } else if (type === 'PLTE') {
      palette = data;
    } else if (type === 'IDAT') {
      idats.push(data);
    } else if (type === 'IEND') {
      break;
    }
  }
  const bpp = colorType === 6 ? 4 : colorType === 2 ? 3 : colorType === 0 ? 1 : colorType === 4 ? 2 : colorType === 3 ? 1 : 3;
  const inflated = zlib.inflateSync(Buffer.concat(idats));
  const stride = width * bpp;
  const raw = Buffer.alloc(height * stride);
  const paeth = (a, b, c) => {
    const p = a + b - c;
    const pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c);
    return pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
  };
  for (let y = 0; y < height; y++) {
    const filter = inflated[y * (stride + 1)];
    const srcOff = y * (stride + 1) + 1;
    const dstOff = y * stride;
    for (let x = 0; x < stride; x++) {
      const f = inflated[srcOff + x];
      const a = x >= bpp ? raw[dstOff + x - bpp] : 0;
      const b = y > 0 ? raw[dstOff - stride + x] : 0;
      const c = (x >= bpp && y > 0) ? raw[dstOff - stride + x - bpp] : 0;
      let val = f;
      if (filter === 1) val = (f + a) & 255;
      else if (filter === 2) val = (f + b) & 255;
      else if (filter === 3) val = (f + ((a + b) >> 1)) & 255;
      else if (filter === 4) val = (f + paeth(a, b, c)) & 255;
      raw[dstOff + x] = val;
    }
  }
  // Convert to flat RGB Uint8Array (3 bytes per pixel)
  const rgb = new Uint8Array(width * height * 3);
  for (let i = 0; i < width * height; i++) {
    if (colorType === 2) {
      rgb[i * 3] = raw[i * 3]; rgb[i * 3 + 1] = raw[i * 3 + 1]; rgb[i * 3 + 2] = raw[i * 3 + 2];
    } else if (colorType === 6) {
      rgb[i * 3] = raw[i * 4]; rgb[i * 3 + 1] = raw[i * 4 + 1]; rgb[i * 3 + 2] = raw[i * 4 + 2];
    } else if (colorType === 3 && palette) {
      const idx = raw[i] * 3;
      rgb[i * 3] = palette[idx]; rgb[i * 3 + 1] = palette[idx + 1]; rgb[i * 3 + 2] = palette[idx + 2];
    } else if (colorType === 0) {
      rgb[i * 3] = rgb[i * 3 + 1] = rgb[i * 3 + 2] = raw[i];
    }
  }
  return { width, height, rgb, getPixel(x, y) {
    const cx = Math.max(0, Math.min(width - 1, x));
    const cy = Math.max(0, Math.min(height - 1, y));
    const o = (cy * width + cx) * 3;
    return [rgb[o], rgb[o + 1], rgb[o + 2]];
  }};
}

function encodeRgbPng(width, height, rgb) {
  const rowLen = width * 3 + 1;
  const raw = Buffer.allocUnsafe(rowLen * height);
  for (let y = 0; y < height; y++) {
    raw[y * rowLen] = 0;
    Buffer.from(rgb.buffer, rgb.byteOffset + y * width * 3, width * 3).copy(raw, y * rowLen + 1);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 2; // RGB
  const idat = zlib.deflateSync(raw, { level: 6 });
  return Buffer.concat([PNG_SIG, makeChunk('IHDR', ihdr), makeChunk('IDAT', idat), makeChunk('IEND', Buffer.alloc(0))]);
}

const ROOT = 'd:/Game/Rain-World-AnkerGames';
const lvlPath = `${ROOT}/my-mods/sunken-belfry/rendered/sunken_belfry_1.png`;
const palAPath = `${ROOT}/Rain World/RainWorld_Data/StreamingAssets/palettes/palette6.png`;
const palBPath = `${ROOT}/Rain World/RainWorld_Data/StreamingAssets/palettes/palette2.png`;
const eColPath = `${ROOT}/Rain World/RainWorld_Data/StreamingAssets/palettes/effectcolors.png`;

const FADE = 0.24;
const ECOL_A = 6;   // dirty mossy olive-green! (from effectcolorkey.txt: 6 = dirty green, 7 = green)
const ECOL_B = 15;  // alternative warm sanctuary gold! (15 = alternative yellow)
const WATER_Y = 680; // tile 33*20 + 20 = 680 px

const src = decodePng(lvlPath);
const palA = decodePng(palAPath);
const palB = decodePng(palBPath);
const eCol = decodePng(eColPath);

const blend = (a, b, t) => [
  Math.round(a[0] * (1 - t) + b[0] * t),
  Math.round(a[1] * (1 - t) + b[1] * t),
  Math.round(a[2] * (1 - t) + b[2] * t),
];

const skyC = blend(palA.getPixel(0, 0), palB.getPixel(0, 0), FADE);
const fogC = blend(palA.getPixel(1, 0), palB.getPixel(1, 0), FADE);
const watS = blend(palA.getPixel(4, 0), palB.getPixel(4, 0), FADE);
const watD = blend(palA.getPixel(5, 0), palB.getPixel(5, 0), FADE);

const lutLit = Array.from({ length: 3 }, (_, cg) =>
  Array.from({ length: 30 }, (_, d) => blend(palA.getPixel(d, 2 + cg), palB.getPixel(d, 2 + cg), FADE))
);
const lutShd = Array.from({ length: 3 }, (_, cg) =>
  Array.from({ length: 30 }, (_, d) => blend(palA.getPixel(d, 5 + cg), palB.getPixel(d, 5 + cg), FADE))
);

// Rain World effectcolors.png (40x4): column 2*i = lit, 2*i+1 = dark, row 0 = sunlight / row 2 = deep
const ecALit = eCol.getPixel(ECOL_A * 2, 0);
const ecADrk = eCol.getPixel(ECOL_A * 2 + 1, 0);
const ecBLit = eCol.getPixel(ECOL_B * 2, 0);
const ecBDrk = eCol.getPixel(ECOL_B * 2 + 1, 0);
console.log(`effectcolors.png: ${eCol.width}x${eCol.height} | eColA(${ECOL_A})=rgb(${ecALit})/${ecADrk} | eColB(${ECOL_B})=rgb(${ecBLit})/${ecBDrk}`);

const W = src.width, H = src.height;
const out = new Uint8Array(W * H * 3);

let sky = 0, l1 = 0, l2 = 0, l3 = 0, shaded = 0, sunlit = 0, c0 = 0, c1 = 0, c2 = 0, ecCnt = 0;
let topL1 = 0, midL1 = 0, botL1 = 0;
const t1 = (H / 3) | 0, t2 = ((2 * H) / 3) | 0;

for (let y = 0; y < H; y++) {
  for (let x = 0; x < W; x++) {
    const o = (y * W + x) * 3;
    const r = src.rgb[o], g = src.rgb[o + 1], b = src.rgb[o + 2];
    let rr, gg, bb;
    if (r === 255 && g === 255 && b === 255) {
      sky++;
      [rr, gg, bb] = skyC;
    } else if (r >= 1 && r <= 180) {
      const isLit = r > 90;
      const rn = isLit ? (r - 91) : (r - 1);
      if (isLit) sunlit++; else shaded++;
      const cg = Math.min(2, (rn / 30) | 0);
      const d = rn % 30;
      if (cg === 0) c0++; else if (cg === 1) c1++; else c2++;
      if (d < 10) { l1++; if (y < t1) topL1++; else if (y < t2) midL1++; else botL1++; }
      else if (d < 20) l2++;
      else l3++;

      const col = isLit ? lutLit[cg][d] : lutShd[cg][d];
      rr = col[0]; gg = col[1]; bb = col[2];

      if (g === 1 || g === 2) {
        ecCnt++;
        const a = b / 255;
        const ec = g === 1 ? (isLit ? ecALit : ecADrk) : (isLit ? ecBLit : ecBDrk);
        rr = rr * (1 - a) + ec[0] * a;
        gg = gg * (1 - a) + ec[1] * a;
        bb = bb * (1 - a) + ec[2] * a;
      }
      const fogAmt = (d / 29) * 0.25;
      rr = rr * (1 - fogAmt) + fogC[0] * fogAmt;
      gg = gg * (1 - fogAmt) + fogC[1] * fogAmt;
      bb = bb * (1 - fogAmt) + fogC[2] * fogAmt;
    } else {
      [rr, gg, bb] = skyC;
    }

    if (y >= WATER_Y) {
      const wd = Math.min(1, (y - WATER_Y) / 90);
      const wr = watS[0] * (1 - wd) + watD[0] * wd;
      const wg = watS[1] * (1 - wd) + watD[1] * wd;
      const wb = watS[2] * (1 - wd) + watD[2] * wd;
      const wa = y < WATER_Y + 4 ? 0.72 : 0.45 + 0.25 * wd;
      rr = rr * (1 - wa) + wr * wa;
      gg = gg * (1 - wa) + wg * wa;
      bb = bb * (1 - wa) + wb * wa;
    }
    out[o] = Math.max(0, Math.min(255, rr | 0));
    out[o + 1] = Math.max(0, Math.min(255, gg | 0));
    out[o + 2] = Math.max(0, Math.min(255, bb | 0));
  }
}

// Save 1400x800 full preview
const previewPath = `${ROOT}/my-mods/sunken-belfry/rendered/preview_full_v2.png`;
fs.writeFileSync(previewPath, encodeRgbPng(W, H, out));

// Box-filter downsample to crisp official 100x50 Arena thumbnail!
const TW = 100, TH = 50;
const thumb = new Uint8Array(TW * TH * 3);
for (let ty = 0; ty < TH; ty++) {
  const y0 = Math.floor((ty * H) / TH), y1 = Math.floor(((ty + 1) * H) / TH);
  for (let tx = 0; tx < TW; tx++) {
    const x0 = Math.floor((tx * W) / TW), x1 = Math.floor(((tx + 1) * W) / TW);
    let sr = 0, sg = 0, sb = 0, cnt = 0;
    for (let py = y0; py < y1; py++) {
      for (let px = x0; px < x1; px++) {
        const o = (py * W + px) * 3;
        sr += out[o]; sg += out[o + 1]; sb += out[o + 2]; cnt++;
      }
    }
    const to = (ty * TW + tx) * 3;
    thumb[to] = Math.round(sr / cnt);
    thumb[to + 1] = Math.round(sg / cnt);
    thumb[to + 2] = Math.round(sb / cnt);
  }
}
const thumbPath = `${ROOT}/my-mods/sunken-belfry/rendered/sunken belfry_thumb.png`;
fs.writeFileSync(thumbPath, encodeRgbPng(TW, TH, thumb));

const tot = W * H, ns = Math.max(1, l1 + l2 + l3), tl = Math.max(1, shaded + sunlit), tcg = Math.max(1, c0 + c1 + c2), th = tot / 3;
console.log('=== 100K GALLERY MASTER-CRAFT QUANTITATIVE AUDIT (v2 POLISHED) ===');
console.log(`Sky: ${(100 * sky / tot).toFixed(1)}% | Full L1: ${(100 * l1 / tot).toFixed(1)}% L2: ${(100 * l2 / tot).toFixed(1)}% L3: ${(100 * l3 / tot).toFixed(1)}%`);
console.log(`Non-Sky Ratio (Target 67:19:14): L1=${(100 * l1 / ns).toFixed(1)}% : L2=${(100 * l2 / ns).toFixed(1)}% : L3=${(100 * l3 / ns).toFixed(1)}%`);
console.log(`Vertical Thirds L1 (Target Bot>Top>Mid): Top=${(100 * topL1 / th).toFixed(1)}% Mid=${(100 * midL1 / th).toFixed(1)}% Bot=${(100 * botL1 / th).toFixed(1)}%`);
console.log(`Chiaroscuro (Target 74:26): Shaded=${(100 * shaded / tl).toFixed(1)}% : Sunlit=${(100 * sunlit / tl).toFixed(1)}%`);
console.log(`Color Groups (Target 45:43:11): C0=${(100 * c0 / tcg).toFixed(1)}% : C1=${(100 * c1 / tcg).toFixed(1)}% : C2=${(100 * c2 / tcg).toFixed(1)}%`);
console.log(`EffectColor coverage: ${(100 * ecCnt / ns).toFixed(1)}%`);
console.log('Saved:', previewPath, 'and', thumbPath);
