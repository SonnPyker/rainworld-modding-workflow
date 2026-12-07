/**
 * Programmatic Chiaroscuro LightMap editor for Rained / Drizzle levels.
 *
 * Verified against Rained LightMap.cs & level_light.frag.glsl:
 * - Dimensions: (levelWidth * 20 + 300) x (levelHeight * 20 + 300) pixels
 * - Tile (x, y) [0-based] maps to lightmap pixel (x * 20 + 150, y * 20 + 150)
 * - Polarity: 0 (BLACK) = SHADOW / OCCLUSION, 255 (WHITE) = SUNLIT
 * - Magic pixels (0,0) and (W-1, H-1) MUST stay 0 (black) so Drizzle never crops the lightmap.
 */
import { decodePng, encodePng } from '../png.js';
import { GEO_TYPE } from './constants.js';

const TILE_PX = 20;
const MARGIN_PX = 150;

function mulberry32(seed) {
  let a = (Number(seed) | 0) || 1337;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function clampByte(v) {
  return v <= 0 ? 0 : v >= 255 ? 255 : Math.round(v);
}

function resolveTargetValue(op, defaultMode = 'shadow') {
  if (op.value !== undefined && op.value !== null) {
    return clampByte(Number(op.value));
  }
  const mode = String(op.mode ?? defaultMode).toLowerCase();
  return mode === 'light' || mode === 'sun' || mode === 'sunlit' ? 255 : 0;
}

function smoothstep(edge0, edge1, x) {
  if (edge1 <= edge0) return x >= edge1 ? 1 : 0;
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

export class LightMapCanvas {
  constructor(levelWidth, levelHeight, existingPngBuf = null) {
    this.levelWidth = levelWidth;
    this.levelHeight = levelHeight;
    this.width = levelWidth * TILE_PX + MARGIN_PX * 2;
    this.height = levelHeight * TILE_PX + MARGIN_PX * 2;
    this.pixels = new Uint8Array(this.width * this.height);
    this.pixels.fill(255);

    if (existingPngBuf && existingPngBuf.length > 0) {
      try {
        const decoded = decodePng(existingPngBuf);
        const ox = Math.floor((this.width - decoded.width) / 2);
        const oy = Math.floor((this.height - decoded.height) / 2);
        for (let y = 0; y < decoded.height; y++) {
          const dy = y + oy;
          if (dy < 0 || dy >= this.height) continue;
          for (let x = 0; x < decoded.width; x++) {
            const dx = x + ox;
            if (dx < 0 || dx >= this.width) continue;
            const si = (y * decoded.width + x) * decoded.channels;
            this.pixels[dy * this.width + dx] = decoded.data[si];
          }
        }
      } catch {
        // Fallback to clean white canvas if existing PNG was corrupt
      }
    }
  }

  blendPixel(px, py, targetVal, alpha) {
    if (px < 0 || py < 0 || px >= this.width || py >= this.height || alpha <= 0) return;
    const idx = py * this.width + px;
    if (alpha >= 1) {
      this.pixels[idx] = targetVal;
    } else {
      this.pixels[idx] = clampByte(this.pixels[idx] * (1 - alpha) + targetVal * alpha);
    }
  }

  fill(targetVal) {
    this.pixels.fill(clampByte(targetVal));
  }

  drawRect({ x1, y1, x2, y2, mode = 'shadow', value, feather = 0, opacity = 1 }) {
    const targetVal = resolveTargetValue({ mode, value }, 'shadow');
    const left = Math.min(x1, x2) * TILE_PX + MARGIN_PX;
    const right = (Math.max(x1, x2) + 1) * TILE_PX + MARGIN_PX;
    const top = Math.min(y1, y2) * TILE_PX + MARGIN_PX;
    const bottom = (Math.max(y1, y2) + 1) * TILE_PX + MARGIN_PX;
    const fPx = Math.max(0, Number(feather) * TILE_PX);

    const minX = Math.max(0, Math.floor(left - fPx));
    const maxX = Math.min(this.width - 1, Math.ceil(right + fPx));
    const minY = Math.max(0, Math.floor(top - fPx));
    const maxY = Math.min(this.height - 1, Math.ceil(bottom + fPx));
    const op = Math.max(0, Math.min(1, Number(opacity)));

    for (let py = minY; py <= maxY; py++) {
      const dy = py < top ? top - py : py > bottom ? py - bottom : 0;
      for (let px = minX; px <= maxX; px++) {
        const dx = px < left ? left - px : px > right ? px - right : 0;
        const dist = Math.hypot(dx, dy);
        if (dist > fPx) continue;
        const a = fPx > 0 ? (1 - smoothstep(0, fPx, dist)) * op : op;
        this.blendPixel(px, py, targetVal, a);
      }
    }
  }

  drawEllipse({ cx, cy, rx, ry, mode = 'light', value, feather = 1.5, opacity = 1 }) {
    const targetVal = resolveTargetValue({ mode, value }, 'light');
    const cpx = Number(cx) * TILE_PX + MARGIN_PX;
    const cpy = Number(cy) * TILE_PX + MARGIN_PX;
    const rpx = Math.max(1, Number(rx) * TILE_PX);
    const rpy = Math.max(1, Number(ry) * TILE_PX);
    const fPx = Math.max(0, Number(feather) * TILE_PX);
    const outX = rpx + fPx;
    const outY = rpy + fPx;
    const op = Math.max(0, Math.min(1, Number(opacity)));

    const minX = Math.max(0, Math.floor(cpx - outX));
    const maxX = Math.min(this.width - 1, Math.ceil(cpx + outX));
    const minY = Math.max(0, Math.floor(cpy - outY));
    const maxY = Math.min(this.height - 1, Math.ceil(cpy + outY));

    for (let py = minY; py <= maxY; py++) {
      const ny = (py - cpy) / rpy;
      for (let px = minX; px <= maxX; px++) {
        const nx = (px - cpx) / rpx;
        const dNorm = Math.hypot(nx, ny);
        if (fPx <= 0) {
          if (dNorm <= 1) this.blendPixel(px, py, targetVal, op);
        } else {
          const edgeDistPx = (dNorm - 1) * Math.min(rpx, rpy);
          if (edgeDistPx <= fPx) {
            const a = edgeDistPx <= 0 ? op : (1 - smoothstep(0, fPx, edgeDistPx)) * op;
            this.blendPixel(px, py, targetVal, a);
          }
        }
      }
    }
  }

  /**
   * Paints an angled volumetric light shaft (or shadow bar).
   * Origin (x, y) is the top-center of the shaft in tile coords; angleDeg: 90 = straight down, 65 = down-right, 115 = down-left.
   */
  drawSunShaft({
    x,
    y,
    width = 6,
    length = 45,
    angleDeg = 68,
    spread = 0.15,
    feather = 1.5,
    mode = 'light',
    value,
    opacity = 1,
  }) {
    const targetVal = resolveTargetValue({ mode, value }, 'light');
    const ox = Number(x) * TILE_PX + MARGIN_PX;
    const oy = Number(y) * TILE_PX + MARGIN_PX;
    const halfW = (Number(width) * TILE_PX) / 2;
    const lenPx = Math.max(10, Number(length) * TILE_PX);
    const fPx = Math.max(1, Number(feather) * TILE_PX);
    const rad = (Number(angleDeg) * Math.PI) / 180;
    const dx = Math.cos(rad);
    const dy = Math.sin(rad);
    const nx = -dy;
    const ny = dx;
    const op = Math.max(0, Math.min(1, Number(opacity)));

    for (let py = 0; py < this.height; py++) {
      const ry = py - oy;
      for (let px = 0; px < this.width; px++) {
        const rx = px - ox;
        const along = rx * dx + ry * dy;
        if (along < -fPx || along > lenPx + fPx) continue;
        const perp = Math.abs(rx * nx + ry * ny);
        const localHalfW = halfW + Math.max(0, along) * Number(spread);
        if (perp > localHalfW + fPx) continue;

        let a = 1;
        if (perp > localHalfW) a *= 1 - smoothstep(localHalfW, localHalfW + fPx, perp);
        if (along < 0) a *= 1 - smoothstep(0, fPx, -along);
        if (along > lenPx - fPx) a *= 1 - smoothstep(lenPx - fPx, lenPx + fPx, along);
        this.blendPixel(px, py, targetVal, a * op);
      }
    }
  }

  /**
   * Casts directional shadows from solid geometry in the level (L1 and/or L2) onto the lightmap.
   * Gives immediate authentic Rain World depth shading under ceilings, ledges, arches, and overhangs.
   */
  castOverhangShadows(level, {
    layers = [1],
    angleDeg = null,
    distanceTiles = 6,
    opacity = 1,
    includeSolidSelf = true,
  } = {}) {
    const ang = angleDeg !== null && angleDeg !== undefined
      ? (Number(angleDeg) * Math.PI) / 180
      : (Number(level.lightAngle ?? 45) * Math.PI) / 180;
    const dirX = Math.cos(ang);
    const dirY = Math.sin(ang);
    const steps = Math.max(1, Math.ceil(Number(distanceTiles) * 2));
    const stepTiles = Number(distanceTiles) / steps;
    const op = Math.max(0, Math.min(1, Number(opacity)));

    const isSolidAt = (tx, ty) => {
      if (tx < 0 || ty < 0 || tx >= level.width || ty >= level.height) return false;
      for (const l of layers) {
        const g = level.getCell(l, tx, ty).geo;
        if (g === GEO_TYPE.SOLID || g === GEO_TYPE.SLOPE_RIGHT_UP || g === GEO_TYPE.SLOPE_LEFT_UP || g === GEO_TYPE.SLOPE_RIGHT_DOWN || g === GEO_TYPE.SLOPE_LEFT_DOWN) {
          return true;
        }
      }
      return false;
    };

    for (let ty = 0; ty < level.height; ty++) {
      for (let tx = 0; tx < level.width; tx++) {
        if (!isSolidAt(tx, ty)) continue;
        const startS = includeSolidSelf ? 0 : 1;
        for (let s = startS; s <= steps; s++) {
          const sx = tx + dirX * stepTiles * s;
          const sy = ty + dirY * stepTiles * s;
          const fade = s === 0 ? 1 : 1 - (s / (steps + 1)) * 0.25;
          const px0 = Math.max(0, Math.floor(sx * TILE_PX + MARGIN_PX));
          const py0 = Math.max(0, Math.floor(sy * TILE_PX + MARGIN_PX));
          const px1 = Math.min(this.width - 1, px0 + TILE_PX - 1);
          const py1 = Math.min(this.height - 1, py0 + TILE_PX - 1);
          const a = op * fade;
          for (let py = py0; py <= py1; py++) {
            for (let px = px0; px <= px1; px++) {
              this.blendPixel(px, py, 0, a);
            }
          }
        }
      }
    }
  }

  /**
   * Organic dappled light/shadow clusters (canopy foliage, grated skylight, dappled ruins).
   */
  drawDapple({
    x1 = 0,
    y1 = 0,
    x2 = null,
    y2 = null,
    count = 35,
    minRadius = 0.8,
    maxRadius = 2.6,
    feather = 0.9,
    mode = 'light',
    value,
    opacity = 0.85,
    seed = 42,
  } = {}) {
    const rng = mulberry32(seed);
    const rx1 = Math.min(x1, x2 ?? this.levelWidth - 1);
    const rx2 = Math.max(x1, x2 ?? this.levelWidth - 1);
    const ry1 = Math.min(y1, y2 ?? this.levelHeight - 1);
    const ry2 = Math.max(y1, y2 ?? this.levelHeight - 1);

    for (let i = 0; i < count; i++) {
      const cx = rx1 + rng() * Math.max(1, rx2 - rx1);
      const cy = ry1 + rng() * Math.max(1, ry2 - ry1);
      const rad = minRadius + rng() * Math.max(0.1, maxRadius - minRadius);
      const aspect = 0.65 + rng() * 0.7;
      this.drawEllipse({
        cx,
        cy,
        rx: rad * aspect,
        ry: rad / aspect,
        mode,
        value,
        feather,
        opacity,
      });
    }
  }

  /**
   * Separable box blur (2 passes approximates Gaussian penumbra cleanly in < 30ms).
   */
  blur(radiusPx = 8, passes = 2) {
    const r = Math.max(1, Math.min(40, Math.round(radiusPx)));
    const w = this.width;
    const h = this.height;
    const tmp = new Uint8Array(w * h);
    const win = r * 2 + 1;

    for (let pass = 0; pass < passes; pass++) {
      // Horizontal
      for (let y = 0; y < h; y++) {
        const row = y * w;
        let sum = 0;
        for (let k = -r; k <= r; k++) {
          sum += this.pixels[row + Math.max(0, Math.min(w - 1, k))];
        }
        for (let x = 0; x < w; x++) {
          tmp[row + x] = Math.round(sum / win);
          const outX = Math.max(0, x - r);
          const inX = Math.min(w - 1, x + r + 1);
          sum += this.pixels[row + inX] - this.pixels[row + outX];
        }
      }
      // Vertical
      for (let x = 0; x < w; x++) {
        let sum = 0;
        for (let k = -r; k <= r; k++) {
          sum += tmp[Math.max(0, Math.min(h - 1, k)) * w + x];
        }
        for (let y = 0; y < h; y++) {
          this.pixels[y * w + x] = Math.round(sum / win);
          const outY = Math.max(0, y - r);
          const inY = Math.min(h - 1, y + r + 1);
          sum += tmp[inY * w + x] - tmp[outY * w + x];
        }
      }
    }
  }

  computeStats() {
    let sunlit = 0;
    let shaded = 0;
    let sum = 0;
    const x0 = MARGIN_PX;
    const y0 = MARGIN_PX;
    const x1 = MARGIN_PX + this.levelWidth * TILE_PX;
    const y1 = MARGIN_PX + this.levelHeight * TILE_PX;
    let total = 0;
    for (let py = y0; py < y1; py += 2) {
      const row = py * this.width;
      for (let px = x0; px < x1; px += 2) {
        const v = this.pixels[row + px];
        sum += v;
        if (v >= 128) sunlit++;
        else shaded++;
        total++;
      }
    }
    return {
      width: this.width,
      height: this.height,
      sunlitPercent: total ? Number(((sunlit * 100) / total).toFixed(1)) : 0,
      shadedPercent: total ? Number(((shaded * 100) / total).toFixed(1)) : 0,
      meanBrightness: total ? Number((sum / total).toFixed(1)) : 0,
    };
  }

  toPngBuffer() {
    // Enforce Rained/Drizzle magic black corner pixels
    this.pixels[0] = 0;
    this.pixels[this.width * this.height - 1] = 0;
    return encodePng(this.width, this.height, 1, this.pixels);
  }
}

export function applyLightMapOperations(level, operations = []) {
  if (!Array.isArray(operations)) throw new Error('operations must be an array');
  const canvas = new LightMapCanvas(level.width, level.height, level.lightMapPng);
  const applied = [];

  // Drizzle shifts the lightmap occlusion plane by CalcCastOffset() = (-cos(ang+pi/2), -sin(ang+pi/2)) * dist
  // When an op passes compensateCastOffset: true (default true for sun_shaft/rect/ellipse/dapple when level has lightDistance),
  // shift coordinates by -castOffset so light lands exactly on the intended level tile coordinates!
  const angRad = ((Number(level.lightAngle ?? 45) * Math.PI) / 180) + Math.PI / 2;
  const dist = Number(level.lightDistance ?? 4);
  const castDxTiles = -Math.cos(angRad) * dist;
  const castDyTiles = -Math.sin(angRad) * dist;
  const shiftOp = (op) => {
    if (op.compensateCastOffset === false) return op;
    const out = { ...op };
    if (out.x !== undefined) out.x = Number(out.x) - castDxTiles;
    if (out.y !== undefined) out.y = Number(out.y) - castDyTiles;
    if (out.cx !== undefined) out.cx = Number(out.cx) - castDxTiles;
    if (out.cy !== undefined) out.cy = Number(out.cy) - castDyTiles;
    if (out.x1 !== undefined) out.x1 = Number(out.x1) - castDxTiles;
    if (out.y1 !== undefined) out.y1 = Number(out.y1) - castDyTiles;
    if (out.x2 !== undefined) out.x2 = Number(out.x2) - castDxTiles;
    if (out.y2 !== undefined) out.y2 = Number(out.y2) - castDyTiles;
    return out;
  };

  for (let i = 0; i < operations.length; i++) {
    const op = operations[i];
    if (!op || typeof op !== 'object') throw new Error(`Lightmap op #${i} must be an object`);
    switch (op.op) {
      case 'fill':
        canvas.fill(resolveTargetValue(op, 'shadow'));
        applied.push({ index: i, op: 'fill' });
        break;
      case 'rect':
        canvas.drawRect(shiftOp(op));
        applied.push({ index: i, op: 'rect' });
        break;
      case 'ellipse':
        canvas.drawEllipse(shiftOp(op));
        applied.push({ index: i, op: 'ellipse' });
        break;
      case 'sun_shaft':
        canvas.drawSunShaft(shiftOp(op));
        applied.push({ index: i, op: 'sun_shaft' });
        break;
      case 'overhang_shadow':
        canvas.castOverhangShadows(level, op);
        applied.push({ index: i, op: 'overhang_shadow' });
        break;
      case 'dapple':
        canvas.drawDapple(shiftOp(op));
        applied.push({ index: i, op: 'dapple' });
        break;
      case 'blur':
        canvas.blur(op.radiusPx ?? 8, op.passes ?? 2);
        applied.push({ index: i, op: 'blur' });
        break;
      default:
        throw new Error(`Unknown lightmap operation '${op.op}' at index ${i}`);
    }
  }

  level.lightMapPng = canvas.toPngBuffer();
  const stats = canvas.computeStats();
  return { appliedCount: applied.length, stats };
}
