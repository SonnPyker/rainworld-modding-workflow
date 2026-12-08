/**
 * Rain World Canonical PPU (`20 px/tile` = `1.0 px/world-unit`) Sprite Auditor & Normalizer.
 *
 * - Pure-Node deterministic analysis (< 5ms/sprite) using `decodePngRgba`.
 * - Measures true internal art-pixel block size (`detectArtPixelSize`) via:
 *     1. Phase-locked k×k boundary-block uniformity (k ∈ {2, 3, 4}) for upscaled/mixel grids
 *     2. Short opaque transition run-length distribution for off-grid chunky 2px+ strokes
 * - Audits all PNG sprites in `data/projects/<id>/sprites/` and
 *   `workspace-mods/<sanitizedModId>/mod/atlases/`.
 * - Normalizes chunky fake-pixel sprites cleanly back to native 1×1 Rain World PPU
 *   with binary alpha preservation (zero alpha halos).
 */

import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import {
  PPU_TOLERANCE,
  RAIN_WORLD_PPU,
  getEffectiveLocomotionRig,
} from '../../shared/constants.js';
import type {
  CreatureProject,
  NormalizePpuResponse,
  PpuAuditResponse,
  SpritePpuAuditItem,
  SpritePpuStatus,
} from '../../shared/types.js';
import type { StudioPaths } from './env.js';
import { resolveModSourceDir } from './exportSource.js';
import type { ProjectStore } from './projectStore.js';
import { decodePngRgba } from './rainWorldAssets.js';
import { assertPathInsideRoot, assertSafeProjectId, decodePngDataUrl } from './security.js';

function resolveProjectSpritesDir(projectId: string, paths: StudioPaths): string {
  const safeId = assertSafeProjectId(projectId);
  return assertPathInsideRoot(
    path.join(paths.dataDir, 'projects', safeId, 'sprites'),
    paths.dataDir,
    'project sprites directory',
  );
}

const PNG_SIG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const COLOR_DIFF_THRESHOLD = 24;
const ALPHA_OPAQUE_THRESHOLD = 128;

// Precomputed CRC32 table for pure-Node RGBA PNG encoding
const CRC_TABLE = new Uint32Array(256);
for (let n = 0; n < 256; n++) {
  let c = n;
  for (let k = 0; k < 8; k++) c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  CRC_TABLE[n] = c >>> 0;
}

function crc32(buf: Buffer): number {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type: string, data: Buffer): Buffer {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crcBuf]);
}

export function encodeRgbaPng(width: number, height: number, rgba: Uint8Array): Buffer {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // 8-bit depth
  ihdr[9] = 6; // RGBA
  const rowBytes = width * 4;
  const stride = 1 + rowBytes;
  const raw = Buffer.alloc(height * stride);
  for (let y = 0; y < height; y++) {
    raw[y * stride] = 0; // filter None
    const srcStart = y * rowBytes;
    raw.set(rgba.subarray(srcStart, srcStart + rowBytes), y * stride + 1);
  }
  const idat = zlib.deflateSync(raw, { level: 9 });
  return Buffer.concat([
    PNG_SIG,
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', idat),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

function pixelsSimilar(rgba: Uint8Array, idxA: number, idxB: number): boolean {
  const a1 = rgba[idxA + 3] >= ALPHA_OPAQUE_THRESHOLD;
  const a2 = rgba[idxB + 3] >= ALPHA_OPAQUE_THRESHOLD;
  if (!a1 && !a2) return true;
  if (a1 !== a2) return false;
  const diff =
    Math.abs(rgba[idxA] - rgba[idxB]) +
    Math.abs(rgba[idxA + 1] - rgba[idxB + 1]) +
    Math.abs(rgba[idxA + 2] - rgba[idxB + 2]);
  return diff <= COLOR_DIFF_THRESHOLD;
}

interface GridBlockResult {
  k: number;
  bestUniform: number;
  worstUniform: number;
  bestOx: number;
  bestOy: number;
  boundaryCount: number;
}

function evaluateBlockGrid(
  rgba: Uint8Array,
  width: number,
  height: number,
  k: number,
): GridBlockResult {
  if (width < k * 4 || height < k * 4) {
    return { k, bestUniform: 0, worstUniform: 0, bestOx: 0, bestOy: 0, boundaryCount: 0 };
  }

  let bestUniform = -1;
  let worstUniform = 2;
  let bestOx = 0;
  let bestOy = 0;
  let bestBoundaryCount = 0;

  for (let oy = 0; oy < k; oy++) {
    for (let ox = 0; ox < k; ox++) {
      let boundaryCount = 0;
      let uniformCount = 0;

      for (let by = oy; by + k <= height; by += k) {
        for (let bx = ox; bx + k <= width; bx += k) {
          const baseIdx = (by * width + bx) * 4;
          const baseOpaque = rgba[baseIdx + 3] >= ALPHA_OPAQUE_THRESHOLD;

          // Check if block has any opaque pixel or sits adjacent to an opaque/color edge
          let hasOpaque = baseOpaque;
          let internalUniform = true;

          for (let dy = 0; dy < k; dy++) {
            const rowOff = (by + dy) * width;
            for (let dx = 0; dx < k; dx++) {
              if (dx === 0 && dy === 0) continue;
              const pIdx = (rowOff + bx + dx) * 4;
              if (rgba[pIdx + 3] >= ALPHA_OPAQUE_THRESHOLD) hasOpaque = true;
              if (internalUniform && !pixelsSimilar(rgba, baseIdx, pIdx)) {
                internalUniform = false;
              }
            }
          }

          if (!hasOpaque) continue;

          // Determine if this block lies on a color or silhouette boundary (ignore flat solid fills)
          let isBoundary = !internalUniform;
          if (!isBoundary) {
            if (bx + k < width) {
              const rightIdx = (by * width + (bx + k)) * 4;
              if (!pixelsSimilar(rgba, baseIdx, rightIdx)) isBoundary = true;
            }
            if (!isBoundary && bx - k >= 0) {
              const leftIdx = (by * width + (bx - k)) * 4;
              if (!pixelsSimilar(rgba, baseIdx, leftIdx)) isBoundary = true;
            }
            if (!isBoundary && by + k < height) {
              const downIdx = ((by + k) * width + bx) * 4;
              if (!pixelsSimilar(rgba, baseIdx, downIdx)) isBoundary = true;
            }
            if (!isBoundary && by - k >= 0) {
              const upIdx = ((by - k) * width + bx) * 4;
              if (!pixelsSimilar(rgba, baseIdx, upIdx)) isBoundary = true;
            }
          }

          if (!isBoundary) continue;
          boundaryCount++;
          if (internalUniform) uniformCount++;
        }
      }

      if (boundaryCount < 6) continue;
      const ratio = uniformCount / boundaryCount;
      if (ratio > bestUniform) {
        bestUniform = ratio;
        bestOx = ox;
        bestOy = oy;
        bestBoundaryCount = boundaryCount;
      }
      if (ratio < worstUniform) {
        worstUniform = ratio;
      }
    }
  }

  if (bestUniform < 0) {
    return { k, bestUniform: 0, worstUniform: 0, bestOx: 0, bestOy: 0, boundaryCount: 0 };
  }

  return {
    k,
    bestUniform,
    worstUniform: worstUniform > 1 ? bestUniform : worstUniform,
    bestOx,
    bestOy,
    boundaryCount: bestBoundaryCount,
  };
}

interface DetailRunStats {
  totalRuns: number;
  fracLen1: number;
  fracEven: number;
  avgRunLen: number;
}

function measureDetailRuns(rgba: Uint8Array, width: number, height: number): DetailRunStats {
  let totalRuns = 0;
  let len1Count = 0;
  let evenCount = 0;
  let lenSum = 0;

  // Horizontal opaque detail runs (1..6 px, ignoring large flat interior fills > 6px)
  for (let y = 0; y < height; y++) {
    const rowOff = y * width;
    let x = 0;
    while (x < width) {
      const startIdx = (rowOff + x) * 4;
      if (rgba[startIdx + 3] < ALPHA_OPAQUE_THRESHOLD) {
        x++;
        continue;
      }
      let end = x + 1;
      while (end < width && pixelsSimilar(rgba, startIdx, (rowOff + end) * 4)) {
        end++;
      }
      const runLen = end - x;
      if (runLen >= 1 && runLen <= 6) {
        totalRuns++;
        lenSum += runLen;
        if (runLen === 1) len1Count++;
        if (runLen % 2 === 0) evenCount++;
      }
      x = end;
    }
  }

  // Vertical opaque detail runs (1..6 px)
  for (let x = 0; x < width; x++) {
    let y = 0;
    while (y < height) {
      const startIdx = (y * width + x) * 4;
      if (rgba[startIdx + 3] < ALPHA_OPAQUE_THRESHOLD) {
        y++;
        continue;
      }
      let end = y + 1;
      while (end < height && pixelsSimilar(rgba, startIdx, (end * width + x) * 4)) {
        end++;
      }
      const runLen = end - y;
      if (runLen >= 1 && runLen <= 6) {
        totalRuns++;
        lenSum += runLen;
        if (runLen === 1) len1Count++;
        if (runLen % 2 === 0) evenCount++;
      }
      y = end;
    }
  }

  if (totalRuns === 0) {
    return { totalRuns: 0, fracLen1: 1, fracEven: 0, avgRunLen: 1 };
  }

  return {
    totalRuns,
    fracLen1: len1Count / totalRuns,
    fracEven: evenCount / totalRuns,
    avgRunLen: lenSum / totalRuns,
  };
}

/**
 * Measures the effective internal art-pixel block size over opaque pixels of a sprite.
 * Returns `1.0` for crisp native 1×1 Rain World pixels, `~2.0` for 2×2 chunky upscaled
 * fake-pixels, `~3.0` for 3×3 blocks, etc. Deterministic and fast (< 5ms/sprite).
 */
export function detectArtPixelSize(rgba: Uint8Array, width: number, height: number): number {
  if (width < 4 || height < 4 || rgba.length < width * height * 4) {
    return 1.0;
  }

  const runs = measureDetailRuns(rgba, width, height);
  const grid4 = evaluateBlockGrid(rgba, width, height, 4);
  const grid3 = evaluateBlockGrid(rgba, width, height, 3);
  const grid2 = evaluateBlockGrid(rgba, width, height, 2);

  // 1. High-confidence phase-locked grid detection (largest k first: 4 -> 3 -> 2)
  for (const g of [grid4, grid3, grid2]) {
    if (g.boundaryCount < 6) continue;
    const phaseContrast = g.bestUniform - g.worstUniform;
    if (g.bestUniform >= 0.88 && (phaseContrast >= 0.15 || runs.fracLen1 < 0.08)) {
      return Number(g.k.toFixed(2));
    }
    if (g.bestUniform >= 0.72 && phaseContrast >= 0.22 && runs.fracLen1 < 0.16) {
      // Slightly noisy / hand-touched k×k block art
      const blended = g.k - (0.88 - g.bestUniform) * 0.8;
      return Number(Math.max(1.35, Math.min(g.k, blended)).toFixed(2));
    }
  }

  // Not enough opaque edge detail (e.g., flat monochrome square) -> native 1.0
  if (runs.totalRuns < 10) {
    return 1.0;
  }

  // 2. Off-grid chunky stroke detection (2px+ outlines/features with nearly zero 1px detail)
  if (runs.fracLen1 < 0.11) {
    const rawStep = Math.max(1.4, Math.min(3.0, runs.avgRunLen * 0.72));
    return Number(rawStep.toFixed(2));
  }

  // 3. Borderline slightly thick detail (11%..20% 1px runs) + mild 2×2 tendency
  let estimate = 1.0;
  if (runs.fracLen1 < 0.2) {
    estimate += (0.2 - runs.fracLen1) * 3.5;
  }
  if (grid2.boundaryCount >= 8 && grid2.bestUniform > 0.45) {
    estimate += (grid2.bestUniform - 0.45) * 1.1;
  }

  return Number(Math.max(1.0, Math.min(4.0, estimate)).toFixed(2));
}

function estimateCreatureBodyPx(project: CreatureProject, rigScale: number): PpuAuditResponse['estimatedBodyPx'] {
  const chunks = project.anatomy?.bodyChunks ?? [];
  const appendages = project.anatomy?.appendages ?? [];
  const chunkMap = new Map(chunks.map((c) => [c.id, c]));

  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;

  for (const c of chunks) {
    const r = Math.max(2, c.radius);
    minX = Math.min(minX, c.x - r);
    maxX = Math.max(maxX, c.x + r);
    minY = Math.min(minY, c.y - r);
    maxY = Math.max(maxY, c.y + r);
  }

  for (const app of appendages) {
    const anchor = chunkMap.get(app.anchorChunkId);
    if (!anchor) continue;
    const angles = app.symmetrical ? [app.angle, -app.angle] : [app.angle];
    for (const deg of angles) {
      const rad = (deg * Math.PI) / 180;
      const tipX = anchor.x + Math.cos(rad) * app.length;
      const tipY = anchor.y + Math.sin(rad) * app.length;
      const pad = Math.max(2, app.width * 0.5);
      minX = Math.min(minX, tipX - pad);
      maxX = Math.max(maxX, tipX + pad);
      minY = Math.min(minY, tipY - pad);
      maxY = Math.max(maxY, tipY + pad);
    }
  }

  if (!Number.isFinite(minX)) {
    minX = -20;
    maxX = 20;
    minY = -20;
    maxY = 20;
  }

  const width = Math.max(16, Math.round((maxX - minX) * rigScale));
  const height = Math.max(16, Math.round((maxY - minY) * rigScale));
  return {
    width,
    height,
    tilesW: Number((width / RAIN_WORLD_PPU).toFixed(2)),
    tilesH: Number((height / RAIN_WORLD_PPU).toFixed(2)),
  };
}

interface DiscoveredSprite {
  fileName: string;
  slot: SpritePpuAuditItem['slot'];
  /** Primary file path on disk (or null if only embedded as dataUrl in project.json). */
  projectSpritePath: string | null;
  workspaceAtlasPath: string | null;
  buffer: Buffer;
}

function classifySpriteSlot(
  project: CreatureProject,
  fileName: string,
): SpritePpuAuditItem['slot'] {
  const lower = fileName.toLowerCase();
  const iconName = project.anatomy.sprites.sandboxIcon.fileName?.toLowerCase();
  if ((iconName && lower === iconName) || lower.startsWith('icon_')) {
    return 'sandboxIcon';
  }

  const mod = project.anatomy.modularSprites;
  if (mod?.enabled) {
    const modularNames = [
      mod.headClosedFile,
      mod.headOpenFile,
      mod.carapacePlateFile,
      ...(mod.carapacePlateFiles ?? []),
      mod.clawFootFile,
      mod.tailTipFile,
    ]
      .filter((s): s is string => typeof s === 'string' && s.length > 0)
      .map((s) => s.toLowerCase());
    if (modularNames.includes(lower)) {
      return 'modular';
    }
  }

  const atlasName = project.anatomy.sprites.bodyAtlas.fileName?.toLowerCase();
  if (project.anatomy.sprites.bodyAtlas.enabled && atlasName && lower === atlasName) {
    return 'bodyAtlas';
  }

  return 'workspace';
}

function computeSpriteRenderScale(
  project: CreatureProject,
  fileName: string,
  slot: SpritePpuAuditItem['slot'],
  ppuLock: boolean,
  rigScale: number,
): { renderScale: number; scaleNote?: string } {
  if (slot === 'sandboxIcon') {
    return { renderScale: 1.0 };
  }

  const mod = project.anatomy.modularSprites;
  const hasNativePlates = Boolean(mod?.carapacePlateFiles && mod.carapacePlateFiles.length > 0);
  const isSingleScaledPlate =
    slot === 'modular' &&
    !hasNativePlates &&
    (mod?.plateCount ?? 0) > 1 &&
    Boolean(mod?.carapacePlateFile) &&
    fileName.toLowerCase() === mod!.carapacePlateFile!.toLowerCase();

  if (isSingleScaledPlate) {
    // A single plate stretched/shrunk across 4 dorsal segments introduces ~1.16x mixel drift
    const plateStretch = ppuLock ? 1.16 : Number((1.16 * rigScale).toFixed(2));
    return {
      renderScale: plateStretch,
      scaleNote:
        'Single carapacePlateFile is fractionally scaled across plates; provide pre-baked 1.0x carapacePlateFiles for zero-mixel PPU.',
    };
  }

  if (slot === 'bodyAtlas') {
    if (ppuLock) {
      return { renderScale: 1.0 };
    }
    const baseScale =
      project.tier === 'cwt-variant' ? Math.max(0.25, project.cwtVariant.sizeScale ?? 1.0) : 1.0;
    return { renderScale: Number((baseScale * rigScale).toFixed(2)) };
  }

  // Modular / workspace sprites: strict 1.0 when ppuLock is active, else rigScale
  return {
    renderScale: ppuLock ? 1.0 : Number(Math.max(0.25, rigScale).toFixed(2)),
  };
}

function discoverProjectSprites(
  project: CreatureProject,
  paths: StudioPaths,
): DiscoveredSprite[] {
  const byKey = new Map<string, DiscoveredSprite>();
  const spritesDir = resolveProjectSpritesDir(project.id, paths);
  const sourceDir = resolveModSourceDir(project, paths);
  const atlasesDir = path.join(sourceDir, 'mod', 'atlases');

  // 1. Scan data/projects/<id>/sprites/*.png
  if (fs.existsSync(spritesDir)) {
    for (const entry of fs.readdirSync(spritesDir, { withFileTypes: true })) {
      if (!entry.isFile() || !entry.name.toLowerCase().endsWith('.png')) continue;
      const fullPath = assertPathInsideRoot(
        path.join(spritesDir, entry.name),
        spritesDir,
        entry.name,
      );
      const key = entry.name.toLowerCase();
      byKey.set(key, {
        fileName: entry.name,
        slot: classifySpriteSlot(project, entry.name),
        projectSpritePath: fullPath,
        workspaceAtlasPath: null,
        buffer: fs.readFileSync(fullPath),
      });
    }
  }

  // 2. Scan workspace-mods/<sanitizedModId>/mod/atlases/*.png (deduplicated by filename)
  if (fs.existsSync(atlasesDir)) {
    for (const entry of fs.readdirSync(atlasesDir, { withFileTypes: true })) {
      if (!entry.isFile() || !entry.name.toLowerCase().endsWith('.png')) continue;
      const fullPath = assertPathInsideRoot(
        path.join(atlasesDir, entry.name),
        atlasesDir,
        entry.name,
      );
      const key = entry.name.toLowerCase();
      const existing = byKey.get(key);
      if (existing) {
        existing.workspaceAtlasPath = fullPath;
        // When customSourceLock is active, workspace-mods/mod/atlases/ is the authoritative runtime copy
        if (project.customSourceLock) {
          existing.buffer = fs.readFileSync(fullPath);
        }
      } else {
        byKey.set(key, {
          fileName: entry.name,
          slot: classifySpriteSlot(project, entry.name),
          projectSpritePath: null,
          workspaceAtlasPath: fullPath,
          buffer: fs.readFileSync(fullPath),
        });
      }
    }
  }

  // 3. Fallback: embedded dataUrl sprites in project.json not yet written to disk
  const icon = project.anatomy.sprites.sandboxIcon;
  if (icon.dataUrl) {
    const fname = icon.fileName || 'icon.png';
    const key = fname.toLowerCase();
    if (!byKey.has(key)) {
      try {
        byKey.set(key, {
          fileName: fname,
          slot: 'sandboxIcon',
          projectSpritePath: null,
          workspaceAtlasPath: null,
          buffer: decodePngDataUrl(icon.dataUrl).buffer,
        });
      } catch {
        // Ignore invalid embedded dataUrl
      }
    }
  }

  const atlas = project.anatomy.sprites.bodyAtlas;
  if (atlas.enabled && atlas.dataUrl) {
    const fname = atlas.fileName || `${atlas.elementName || 'bodyAtlas'}.png`;
    const key = fname.toLowerCase();
    if (!byKey.has(key)) {
      try {
        byKey.set(key, {
          fileName: fname,
          slot: classifySpriteSlot(project, fname),
          projectSpritePath: null,
          workspaceAtlasPath: null,
          buffer: decodePngDataUrl(atlas.dataUrl).buffer,
        });
      } catch {
        // Ignore invalid embedded dataUrl
      }
    }
  }

  return Array.from(byKey.values()).sort((a, b) => a.fileName.localeCompare(b.fileName));
}

function classifyItemStatus(
  effectivePpu: number,
  detectedArtPixelSize: number,
  renderScale: number,
  scaleNote?: string,
): { status: SpritePpuStatus; reason: string } {
  const ppuOk = effectivePpu >= PPU_TOLERANCE.okMin && effectivePpu <= PPU_TOLERANCE.okMax;
  const artOk = detectedArtPixelSize <= PPU_TOLERANCE.maxArtPixelSizeOk;

  if (ppuOk && artOk) {
    return {
      status: 'ok',
      reason: `Native 1:1 Rain World PPU (${effectivePpu} px/tile, artPx=${detectedArtPixelSize}, scale=${renderScale}x).`,
    };
  }

  const ppuWarn =
    effectivePpu >= PPU_TOLERANCE.warnMin && effectivePpu <= PPU_TOLERANCE.warnMax;
  const artWarn = detectedArtPixelSize <= PPU_TOLERANCE.maxArtPixelSizeWarn;
  const status: SpritePpuStatus = ppuWarn && artWarn ? 'warn' : 'mismatch';

  if (detectedArtPixelSize > PPU_TOLERANCE.maxArtPixelSizeOk) {
    return {
      status,
      reason: `Chunky ~${detectedArtPixelSize}x fake-pixel blocks detected (effective ${effectivePpu} px/tile vs ${RAIN_WORLD_PPU} target). Normalize to crisp 1x1 pixels.`,
    };
  }

  if (scaleNote) {
    return { status, reason: scaleNote };
  }

  return {
    status,
    reason: `Render scale ${renderScale}x shifts effective density to ${effectivePpu} px/tile (target ${RAIN_WORLD_PPU} px/tile). Lock PPU or resize PNG natively.`,
  };
}

/**
 * Audits every PNG sprite associated with a project against Rain World's canonical `20 px/tile` PPU.
 */
export function auditProjectPpu(
  project: CreatureProject,
  paths: StudioPaths,
  _store?: ProjectStore,
): PpuAuditResponse {
  const rig = getEffectiveLocomotionRig(project);
  const ppuLock = rig.ppuLock !== false;
  const rigScale = rig.rigScale ?? 1.0;
  const discovered = discoverProjectSprites(project, paths);

  const items: SpritePpuAuditItem[] = [];

  for (const sprite of discovered) {
    let width = 0;
    let height = 0;
    let detectedArtPixelSize = 1.0;

    try {
      const decoded = decodePngRgba(sprite.buffer);
      width = decoded.width;
      height = decoded.height;
      detectedArtPixelSize = detectArtPixelSize(decoded.rgba, width, height);
    } catch {
      items.push({
        fileName: sprite.fileName,
        slot: sprite.slot,
        width: 0,
        height: 0,
        detectedArtPixelSize: 1.0,
        renderScale: 1.0,
        effectivePpu: RAIN_WORLD_PPU,
        targetPpu: RAIN_WORLD_PPU,
        status: 'warn',
        reason: 'Could not decode PNG pixel data for PPU inspection.',
      });
      continue;
    }

    const { renderScale, scaleNote } = computeSpriteRenderScale(
      project,
      sprite.fileName,
      sprite.slot,
      ppuLock,
      rigScale,
    );

    const effectivePpu = Number(
      (RAIN_WORLD_PPU / Math.max(0.1, detectedArtPixelSize * renderScale)).toFixed(2),
    );
    const { status, reason } = classifyItemStatus(
      effectivePpu,
      detectedArtPixelSize,
      renderScale,
      scaleNote,
    );

    const item: SpritePpuAuditItem = {
      fileName: sprite.fileName,
      slot: sprite.slot,
      width,
      height,
      detectedArtPixelSize,
      renderScale,
      effectivePpu,
      targetPpu: RAIN_WORLD_PPU,
      status,
      reason,
    };

    if (status !== 'ok' && detectedArtPixelSize > PPU_TOLERANCE.maxArtPixelSizeOk) {
      const div =
        Math.abs(detectedArtPixelSize - Math.round(detectedArtPixelSize)) < 0.25
          ? Math.round(detectedArtPixelSize)
          : detectedArtPixelSize;
      item.suggestedWidth = Math.max(8, Math.round(width / div));
      item.suggestedHeight = Math.max(8, Math.round(height / div));
    }

    items.push(item);
  }

  let overallStatus: SpritePpuStatus = 'ok';
  if (items.some((i) => i.status === 'mismatch')) {
    overallStatus = 'mismatch';
  } else if (items.some((i) => i.status === 'warn')) {
    overallStatus = 'warn';
  }

  const okCount = items.filter((i) => i.status === 'ok').length;
  const warnCount = items.filter((i) => i.status === 'warn').length;
  const mismatchCount = items.filter((i) => i.status === 'mismatch').length;

  let summary: string;
  if (items.length === 0) {
    summary = 'No custom PNG sprites found — procedural Rain World graphics render natively at 20 px/tile.';
  } else if (overallStatus === 'ok') {
    summary = `All ${items.length} sprite(s) match canonical Rain World 1:1 PPU (20 px/tile).`;
  } else {
    summary = `${okCount}/${items.length} sprites at 1:1 PPU (${warnCount} warn, ${mismatchCount} mismatch vs 20 px/tile).`;
  }

  return {
    projectId: project.id,
    targetPpu: RAIN_WORLD_PPU,
    ppuLock,
    rigScale,
    overallStatus,
    summary,
    items,
    estimatedBodyPx: estimateCreatureBodyPx(project, rigScale),
  };
}

/**
 * Downscales a chunky fake-pixel RGBA buffer cleanly to native 1×1 pixels using
 * phase-aligned block mode voting and crisp binary alpha (zero semi-transparent halo).
 */
export function downscaleChunkyRgba(
  rgba: Uint8Array,
  width: number,
  height: number,
  artPixelSize: number,
): { width: number; height: number; rgba: Uint8Array } {
  const nearestInt = Math.round(artPixelSize);
  const useIntegerBlock = nearestInt >= 2 && Math.abs(artPixelSize - nearestInt) < 0.28;

  if (useIntegerBlock) {
    const k = Math.min(4, nearestInt);
    const grid = evaluateBlockGrid(rgba, width, height, k);
    const ox = grid.bestOx;
    const oy = grid.bestOy;
    const newW = Math.max(8, Math.floor((width - ox) / k));
    const newH = Math.max(8, Math.floor((height - oy) / k));
    const out = new Uint8Array(newW * newH * 4);

    for (let ny = 0; ny < newH; ny++) {
      for (let nx = 0; nx < newW; nx++) {
        const sx0 = ox + nx * k;
        const sy0 = oy + ny * k;
        let opaqueCount = 0;
        let totalSamples = 0;
        const colorCounts = new Map<number, { count: number; r: number; g: number; b: number }>();

        for (let dy = 0; dy < k; dy++) {
          const sy = sy0 + dy;
          if (sy >= height) continue;
          for (let dx = 0; dx < k; dx++) {
            const sx = sx0 + dx;
            if (sx >= width) continue;
            totalSamples++;
            const idx = (sy * width + sx) * 4;
            if (rgba[idx + 3] >= ALPHA_OPAQUE_THRESHOLD) {
              opaqueCount++;
              // Quantize slightly for mode voting so tiny noise doesn't split votes
              const qr = rgba[idx] >> 2;
              const qg = rgba[idx + 1] >> 2;
              const qb = rgba[idx + 2] >> 2;
              const key = (qr << 12) | (qg << 6) | qb;
              const cur = colorCounts.get(key);
              if (cur) {
                cur.count++;
              } else {
                colorCounts.set(key, {
                  count: 1,
                  r: rgba[idx],
                  g: rgba[idx + 1],
                  b: rgba[idx + 2],
                });
              }
            }
          }
        }

        const dstIdx = (ny * newW + nx) * 4;
        if (opaqueCount * 2 >= totalSamples && colorCounts.size > 0) {
          let best = { count: -1, r: 0, g: 0, b: 0 };
          for (const entry of colorCounts.values()) {
            if (entry.count > best.count) best = entry;
          }
          out[dstIdx] = best.r;
          out[dstIdx + 1] = best.g;
          out[dstIdx + 2] = best.b;
          out[dstIdx + 3] = 255;
        }
      }
    }

    return { width: newW, height: newH, rgba: out };
  }

  // Fractional crisp nearest-neighbor downscale with binary alpha
  const factor = Math.max(1.25, Math.min(4, artPixelSize));
  const newW = Math.max(8, Math.round(width / factor));
  const newH = Math.max(8, Math.round(height / factor));
  const out = new Uint8Array(newW * newH * 4);

  for (let ny = 0; ny < newH; ny++) {
    const sy = Math.min(height - 1, Math.floor(((ny + 0.5) * height) / newH));
    for (let nx = 0; nx < newW; nx++) {
      const sx = Math.min(width - 1, Math.floor(((nx + 0.5) * width) / newW));
      const srcIdx = (sy * width + sx) * 4;
      const dstIdx = (ny * newW + nx) * 4;
      if (rgba[srcIdx + 3] >= ALPHA_OPAQUE_THRESHOLD) {
        out[dstIdx] = rgba[srcIdx];
        out[dstIdx + 1] = rgba[srcIdx + 1];
        out[dstIdx + 2] = rgba[srcIdx + 2];
        out[dstIdx + 3] = 255;
      }
    }
  }

  return { width: newW, height: newH, rgba: out };
}

/**
 * Normalizes any chunky fake-pixel sprites (`detectedArtPixelSize > 1.32`) down to
 * native 1×1 Rain World PPU, updating both `data/projects/<id>/sprites/` and
 * `workspace-mods/<sanitizedModId>/mod/atlases/` (when present), then returns a fresh audit.
 */
export function normalizeProjectSpritesPpu(
  project: CreatureProject,
  paths: StudioPaths,
  store: ProjectStore,
): NormalizePpuResponse {
  const discovered = discoverProjectSprites(project, paths);
  const spritesDir = resolveProjectSpritesDir(project.id, paths);
  const sourceDir = resolveModSourceDir(project, paths);
  const atlasesDir = path.join(sourceDir, 'mod', 'atlases');

  const normalizedFiles: string[] = [];
  const skippedFiles: string[] = [];
  let updatedProject = structuredClone(project);
  let projectMetaDirty = false;

  for (const sprite of discovered) {
    let decoded: { width: number; height: number; rgba: Uint8Array };
    try {
      decoded = decodePngRgba(sprite.buffer);
    } catch {
      skippedFiles.push(sprite.fileName);
      continue;
    }

    const artPx = detectArtPixelSize(decoded.rgba, decoded.width, decoded.height);
    if (artPx <= PPU_TOLERANCE.maxArtPixelSizeOk) {
      skippedFiles.push(sprite.fileName);
      continue;
    }

    const targetW = Math.round(decoded.width / artPx);
    const targetH = Math.round(decoded.height / artPx);
    if (targetW < 8 || targetH < 8) {
      skippedFiles.push(sprite.fileName);
      continue;
    }

    const resized = downscaleChunkyRgba(decoded.rgba, decoded.width, decoded.height, artPx);
    const pngBuffer = encodeRgbaPng(resized.width, resized.height, resized.rgba);

    // Save into data/projects/<id>/sprites/<fileName>
    fs.mkdirSync(spritesDir, { recursive: true });
    const dstProjectPath = assertPathInsideRoot(
      path.join(spritesDir, sprite.fileName),
      spritesDir,
      sprite.fileName,
    );
    fs.writeFileSync(dstProjectPath, pngBuffer);

    // Sync into workspace-mods/<sanitizedModId>/mod/atlases/<fileName> if workspace exists
    if (sprite.workspaceAtlasPath || fs.existsSync(atlasesDir)) {
      fs.mkdirSync(atlasesDir, { recursive: true });
      const dstAtlasPath = assertPathInsideRoot(
        path.join(atlasesDir, sprite.fileName),
        atlasesDir,
        sprite.fileName,
      );
      fs.writeFileSync(dstAtlasPath, pngBuffer);
    }

    // Update project.json metadata if this sprite is sandboxIcon or bodyAtlas
    const lower = sprite.fileName.toLowerCase();
    const dataUrl = `data:image/png;base64,${pngBuffer.toString('base64')}`;
    if (updatedProject.anatomy.sprites.sandboxIcon.fileName?.toLowerCase() === lower) {
      updatedProject.anatomy.sprites.sandboxIcon = {
        ...updatedProject.anatomy.sprites.sandboxIcon,
        width: Math.max(8, Math.min(256, resized.width)),
        height: Math.max(8, Math.min(256, resized.height)),
        dataUrl,
      };
      projectMetaDirty = true;
    }
    if (updatedProject.anatomy.sprites.bodyAtlas.fileName?.toLowerCase() === lower) {
      updatedProject.anatomy.sprites.bodyAtlas = {
        ...updatedProject.anatomy.sprites.bodyAtlas,
        width: Math.max(8, Math.min(1024, resized.width)),
        height: Math.max(8, Math.min(1024, resized.height)),
        dataUrl,
      };
      projectMetaDirty = true;
    }

    normalizedFiles.push(sprite.fileName);
  }

  if (projectMetaDirty) {
    updatedProject = store.updateProject(project.id, updatedProject);
  }

  const audit = auditProjectPpu(updatedProject, paths, store);
  return {
    ok: true,
    normalizedFiles,
    skippedFiles,
    audit,
  };
}
