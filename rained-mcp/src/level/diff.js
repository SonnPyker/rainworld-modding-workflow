/**
 * Room Snapshot Management & Semantic Level Diff Engine.
 *
 * Enables safe Human-in-the-Loop co-editing by snapshotting `.txt`/`.rwlz` + lightmap `.png`
 * revisions under `<workflowDir>/snapshots/` and computing structured semantic diffs across
 * dimensions, environment settings, cameras, L1/L2/L3 geometry/objects/materials, tiles,
 * props, effects, and lightmap pixels.
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { decodePng } from '../png.js';
import { GEO_NAMES, LAYER_COUNT, OBJECT_NAMES } from './constants.js';
import { loadLevel } from './format.js';

const LM_TILE_PX = 20;
const LM_MARGIN_PX = 150;
const MAX_SAMPLE_CELLS = 50;

function sha256Buffer(buf) {
  return crypto.createHash('sha256').update(buf).digest('hex');
}

function slugify(str) {
  const s = String(str || 'snapshot')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40);
  return s || 'snapshot';
}

function formatTimestampCompact(date) {
  const pad = (n, len = 2) => String(n).padStart(len, '0');
  return (
    `${date.getUTCFullYear()}` +
    `${pad(date.getUTCMonth() + 1)}` +
    `${pad(date.getUTCDate())}-` +
    `${pad(date.getUTCHours())}` +
    `${pad(date.getUTCMinutes())}` +
    `${pad(date.getUTCSeconds())}-` +
    `${pad(date.getUTCMilliseconds(), 3)}`
  );
}

function resolveWorkflowDir(filePath, options = {}) {
  if (options.workflowDir) return path.resolve(options.workflowDir);
  if (!filePath) throw new Error('Either filePath or options.workflowDir must be provided');
  const abs = path.resolve(filePath);
  if (fs.existsSync(abs) && fs.statSync(abs).isDirectory()) {
    return path.join(abs, '.workflow');
  }
  const parent = path.dirname(abs);
  const directWf = path.join(parent, '.workflow');
  if (!fs.existsSync(directWf)) {
    const grandParent = path.dirname(parent);
    if (grandParent && grandParent !== parent) {
      const parentWf = path.join(grandParent, '.workflow');
      if (path.basename(parent).toLowerCase() === 'work' || fs.existsSync(parentWf)) {
        return parentWf;
      }
    }
  }
  return directWf;
}

function atomicWriteJson(filePath, obj) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  const tmpPath = `${filePath}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(obj, null, 2) + '\n', 'utf8');
  fs.renameSync(tmpPath, filePath);
}

/**
 * Copies a Rained level file (`.txt` or `.rwlz`) + companion lightmap `.png` (if present)
 * into `<workflowDir>/snapshots/<timestamp>_<slug>/` along with `meta.json`.
 *
 * @param {string} filePath
 * @param {object} [options]
 * @param {string} [options.label='snapshot']
 * @param {string} [options.workflowDir]
 * @param {string} [options.notes]
 */
export function createSnapshot(filePath, options = {}) {
  if (!filePath) throw new Error('filePath is required for createSnapshot');
  const absFile = path.resolve(filePath);
  if (!fs.existsSync(absFile)) {
    throw new Error(`Level file not found for snapshot: ${absFile}`);
  }

  const ext = path.extname(absFile).toLowerCase();
  const baseName = path.basename(absFile);
  const stem = path.basename(absFile, ext);
  const workflowDir = resolveWorkflowDir(absFile, options);
  const snapshotsRoot = path.join(workflowDir, 'snapshots');

  const now = new Date();
  const label = String(options.label || 'snapshot');
  const slug = slugify(label);
  const ts = formatTimestampCompact(now);

  let id = `${ts}_${slug}`;
  let snapshotDir = path.join(snapshotsRoot, id);
  let suffix = 1;
  while (fs.existsSync(snapshotDir)) {
    id = `${ts}_${slug}-${suffix++}`;
    snapshotDir = path.join(snapshotsRoot, id);
  }
  fs.mkdirSync(snapshotDir, { recursive: true });

  const fileBuf = fs.readFileSync(absFile);
  const sha256 = sha256Buffer(fileBuf);
  const snapshotFilePath = path.join(snapshotDir, baseName);
  fs.writeFileSync(snapshotFilePath, fileBuf);

  // Copy sibling lightmap PNG if present for .txt levels
  let lightmapFileName = null;
  let snapshotLightmapPath = null;
  let lightmapSha256 = null;
  if (ext === '.txt') {
    const srcPng = path.join(path.dirname(absFile), `${stem}.png`);
    if (fs.existsSync(srcPng)) {
      const pngBuf = fs.readFileSync(srcPng);
      lightmapFileName = `${stem}.png`;
      snapshotLightmapPath = path.join(snapshotDir, lightmapFileName);
      lightmapSha256 = sha256Buffer(pngBuf);
      fs.writeFileSync(snapshotLightmapPath, pngBuf);
    }
  }

  let dimensions = null;
  try {
    const lvl = loadLevel(absFile);
    dimensions = { width: lvl.width, height: lvl.height };
  } catch {
    dimensions = null;
  }

  const meta = {
    id,
    label,
    slug,
    ...(options.notes ? { notes: String(options.notes) } : {}),
    sourcePath: absFile,
    fileName: baseName,
    lightmapFileName,
    snapshotDir,
    snapshotFilePath,
    snapshotLightmapPath,
    createdAt: now.toISOString(),
    sha256,
    lightmapSha256,
    fileSize: fileBuf.length,
    dimensions,
  };

  atomicWriteJson(path.join(snapshotDir, 'meta.json'), meta);
  return meta;
}

/**
 * Lists snapshots under `<workflowDir>/snapshots/` sorted newest-first.
 *
 * @param {string|null} filePath Room file path or project directory (optional if options.workflowDir provided)
 * @param {object} [options]
 * @param {string} [options.workflowDir]
 * @param {boolean} [options.filterBySource=false] Only include snapshots matching filePath's filename
 * @param {number} [options.limit=50]
 */
export function listSnapshots(filePath, options = {}) {
  const workflowDir = resolveWorkflowDir(filePath, options);
  const snapshotsRoot = path.join(workflowDir, 'snapshots');
  if (!fs.existsSync(snapshotsRoot)) return [];

  const filterBySource = Boolean(options.filterBySource && filePath);
  const targetFileName = filterBySource ? path.basename(path.resolve(filePath)).toLowerCase() : null;
  const limit = options.limit !== undefined ? Math.max(0, Math.trunc(Number(options.limit))) : 50;

  const entries = fs.readdirSync(snapshotsRoot, { withFileTypes: true });
  const results = [];

  for (const ent of entries) {
    if (!ent.isDirectory()) continue;
    const snapDir = path.join(snapshotsRoot, ent.name);
    const metaPath = path.join(snapDir, 'meta.json');
    if (!fs.existsSync(metaPath)) continue;
    try {
      const meta = JSON.parse(fs.readFileSync(metaPath, 'utf8'));
      const snapFilePath = meta.snapshotFilePath && fs.existsSync(meta.snapshotFilePath)
        ? meta.snapshotFilePath
        : (meta.fileName ? path.join(snapDir, meta.fileName) : null);
      if (targetFileName && String(meta.fileName || '').toLowerCase() !== targetFileName) {
        continue;
      }
      results.push({
        ...meta,
        snapshotDir: snapDir,
        snapshotFilePath: snapFilePath,
        exists: Boolean(snapFilePath && fs.existsSync(snapFilePath)),
      });
    } catch {
      // skip corrupt snapshot meta
    }
  }

  results.sort((a, b) => {
    const ta = a.createdAt ? Date.parse(a.createdAt) : 0;
    const tb = b.createdAt ? Date.parse(b.createdAt) : 0;
    if (tb !== ta) return tb - ta;
    return String(b.id || '').localeCompare(String(a.id || ''));
  });

  return limit > 0 ? results.slice(0, limit) : results;
}

// =============================================================================
// Semantic Level Diffing
// =============================================================================

function setsEqual(a, b) {
  if (a.size !== b.size) return false;
  for (const v of a) {
    if (!b.has(v)) return false;
  }
  return true;
}

function approxEq(a, b, eps = 0.001) {
  return Math.abs(Number(a || 0) - Number(b || 0)) <= eps;
}

function quadCentroid(quad) {
  if (!Array.isArray(quad) || quad.length === 0) return { x: 0, y: 0 };
  let sx = 0;
  let sy = 0;
  for (const pt of quad) {
    sx += Number(pt.x || 0);
    sy += Number(pt.y || 0);
  }
  return { x: Number((sx / quad.length).toFixed(2)), y: Number((sy / quad.length).toFixed(2)) };
}

function quadsApproxEqual(qA, qB, eps = 0.02) {
  if (!Array.isArray(qA) || !Array.isArray(qB) || qA.length !== qB.length) return false;
  for (let i = 0; i < qA.length; i++) {
    if (!approxEq(qA[i].x, qB[i].x, eps) || !approxEq(qA[i].y, qB[i].y, eps)) return false;
  }
  return true;
}

function cornersEqual(cA, cB) {
  if (!Array.isArray(cA) && !Array.isArray(cB)) return true;
  if (!Array.isArray(cA) || !Array.isArray(cB) || cA.length !== cB.length) return false;
  for (let i = 0; i < cA.length; i++) {
    if (!approxEq(cA[i].angleDeg, cB[i].angleDeg, 0.01) || !approxEq(cA[i].offset, cB[i].offset, 0.01)) {
      return false;
    }
  }
  return true;
}

/**
 * Clusters changed (x, y) cells on a layer into merged bounding boxes (within proximity <= 2 tiles)
 * so brush strokes and sculpted zones report cleanly instead of fragmented single-cell boxes.
 */
function clusterChangedCellsToBounds(cells, layerNum, maxW, maxH) {
  if (cells.length === 0) return [];
  const lookup = new Map();
  for (let i = 0; i < cells.length; i++) {
    const [x, y] = cells[i];
    lookup.set(y * maxW + x, i);
  }
  const visited = new Uint8Array(cells.length);
  const boxes = [];

  for (let i = 0; i < cells.length; i++) {
    if (visited[i]) continue;
    visited[i] = 1;
    const q = [i];
    let x1 = cells[i][0];
    let y1 = cells[i][1];
    let x2 = x1;
    let y2 = y1;
    let count = 0;

    while (q.length > 0) {
      const curIdx = q.pop();
      const [cx, cy] = cells[curIdx];
      count++;
      if (cx < x1) x1 = cx;
      if (cy < y1) y1 = cy;
      if (cx > x2) x2 = cx;
      if (cy > y2) y2 = cy;

      for (let dy = -2; dy <= 2; dy++) {
        const ny = cy + dy;
        if (ny < 0 || ny >= maxH) continue;
        for (let dx = -2; dx <= 2; dx++) {
          if (dx === 0 && dy === 0) continue;
          const nx = cx + dx;
          if (nx < 0 || nx >= maxW) continue;
          const nbIdx = lookup.get(ny * maxW + nx);
          if (nbIdx !== undefined && !visited[nbIdx]) {
            visited[nbIdx] = 1;
            q.push(nbIdx);
          }
        }
      }
    }

    boxes.push({ layer: layerNum, x1, y1, x2, y2, count });
  }

  boxes.sort((a, b) => b.count - a.count || a.y1 - b.y1 || a.x1 - b.x1);
  return boxes;
}

function diffCameras(beforeCams, afterCams) {
  const usedBefore = new Set();
  const usedAfter = new Set();

  // First pass: exact matches
  for (let i = 0; i < beforeCams.length; i++) {
    const bc = beforeCams[i];
    for (let j = 0; j < afterCams.length; j++) {
      if (usedAfter.has(j)) continue;
      const ac = afterCams[j];
      if (approxEq(bc.x, ac.x, 0.01) && approxEq(bc.y, ac.y, 0.01) && cornersEqual(bc.corners, ac.corners)) {
        usedBefore.add(i);
        usedAfter.add(j);
        break;
      }
    }
  }

  // Second pass: pair remaining cameras by index / closest distance as moved
  const moved = [];
  const remBefore = beforeCams.map((c, i) => ({ c, i })).filter(({ i }) => !usedBefore.has(i));
  const remAfter = afterCams.map((c, j) => ({ c, j })).filter(({ j }) => !usedAfter.has(j));

  for (const bEntry of remBefore) {
    if (remAfter.length === 0) break;
    let bestK = -1;
    let bestDist = Infinity;
    for (let k = 0; k < remAfter.length; k++) {
      const aEntry = remAfter[k];
      if (usedAfter.has(aEntry.j)) continue;
      const d = Math.hypot(bEntry.c.x - aEntry.c.x, bEntry.c.y - aEntry.c.y);
      if (d < bestDist) {
        bestDist = d;
        bestK = k;
      }
    }
    if (bestK !== -1) {
      const aEntry = remAfter[bestK];
      usedBefore.add(bEntry.i);
      usedAfter.add(aEntry.j);
      moved.push({
        beforeIndex: bEntry.i,
        afterIndex: aEntry.j,
        before: { x: bEntry.c.x, y: bEntry.c.y },
        after: { x: aEntry.c.x, y: aEntry.c.y },
        dx: Number((aEntry.c.x - bEntry.c.x).toFixed(2)),
        dy: Number((aEntry.c.y - bEntry.c.y).toFixed(2)),
        cornersChanged: !cornersEqual(bEntry.c.corners, aEntry.c.corners),
      });
    }
  }

  const removed = beforeCams
    .map((c, index) => ({ index, x: c.x, y: c.y }))
    .filter((_, index) => !usedBefore.has(index));
  const added = afterCams
    .map((c, index) => ({ index, x: c.x, y: c.y }))
    .filter((_, index) => !usedAfter.has(index));

  return {
    added,
    removed,
    moved,
    changedCount: added.length + removed.length + moved.length,
  };
}

function collectTileHeads(level) {
  const list = [];
  for (let l = 0; l < LAYER_COUNT; l++) {
    for (let x = 0; x < level.width; x++) {
      for (let y = 0; y < level.height; y++) {
        const th = level.layers[l][x][y].tileHead;
        if (th) {
          list.push({
            layer: l + 1,
            x,
            y,
            name: th.name,
            chainEnd: th.chainEnd ? [th.chainEnd[0], th.chainEnd[1]] : null,
          });
        }
      }
    }
  }
  return list;
}

function tileExactKey(t) {
  const ce = t.chainEnd ? `${t.chainEnd[0]},${t.chainEnd[1]}` : '';
  return `${t.layer}|${t.x}|${t.y}|${t.name}|${ce}`;
}

function diffTiles(beforeLevel, afterLevel) {
  const beforeTiles = collectTileHeads(beforeLevel);
  const afterTiles = collectTileHeads(afterLevel);

  const afterCounts = new Map();
  for (const t of afterTiles) {
    const k = tileExactKey(t);
    afterCounts.set(k, (afterCounts.get(k) || 0) + 1);
  }

  const unmatchedBefore = [];
  for (const t of beforeTiles) {
    const k = tileExactKey(t);
    const cnt = afterCounts.get(k) || 0;
    if (cnt > 0) {
      afterCounts.set(k, cnt - 1);
    } else {
      unmatchedBefore.push(t);
    }
  }

  const beforeCounts = new Map();
  for (const t of beforeTiles) {
    const k = tileExactKey(t);
    beforeCounts.set(k, (beforeCounts.get(k) || 0) + 1);
  }
  const unmatchedAfter = [];
  for (const t of afterTiles) {
    const k = tileExactKey(t);
    const cnt = beforeCounts.get(k) || 0;
    if (cnt > 0) {
      beforeCounts.set(k, cnt - 1);
    } else {
      unmatchedAfter.push(t);
    }
  }

  // Pair unmatched tiles with identical name & layer by nearest distance -> moved
  const usedAfter = new Set();
  const moved = [];
  const removed = [];

  for (const bt of unmatchedBefore) {
    let bestJ = -1;
    let bestDist = Infinity;
    for (let j = 0; j < unmatchedAfter.length; j++) {
      if (usedAfter.has(j)) continue;
      const at = unmatchedAfter[j];
      if (at.name !== bt.name || at.layer !== bt.layer) continue;
      const d = Math.hypot(at.x - bt.x, at.y - bt.y);
      if (d < bestDist && d <= 20) {
        bestDist = d;
        bestJ = j;
      }
    }
    if (bestJ !== -1) {
      usedAfter.add(bestJ);
      const at = unmatchedAfter[bestJ];
      moved.push({
        layer: bt.layer,
        name: bt.name,
        from: [bt.x, bt.y],
        to: [at.x, at.y],
        dx: at.x - bt.x,
        dy: at.y - bt.y,
      });
    } else {
      removed.push(bt);
    }
  }

  const added = unmatchedAfter.filter((_, j) => !usedAfter.has(j));

  return {
    added: added.slice(0, 100),
    removed: removed.slice(0, 100),
    moved: moved.slice(0, 100),
    addedCount: added.length,
    removedCount: removed.length,
    movedCount: moved.length,
  };
}

function ropeApproxEqual(rA, rB) {
  if (!rA && !rB) return true;
  if (!rA || !rB) return false;
  if (rA.releaseMode !== rB.releaseMode) return false;
  if (!approxEq(rA.thickness, rB.thickness, 0.01)) return false;
  const pA = rA.points || [];
  const pB = rB.points || [];
  if (pA.length !== pB.length) return false;
  for (let i = 0; i < pA.length; i++) {
    if (!approxEq(pA[i].x, pB[i].x, 0.02) || !approxEq(pA[i].y, pB[i].y, 0.02)) return false;
  }
  return true;
}

function fezTreeApproxEqual(tA, tB) {
  if (!tA && !tB) return true;
  if (!tA || !tB) return false;
  return (
    approxEq(tA.trunkPos?.x, tB.trunkPos?.x, 0.02) &&
    approxEq(tA.trunkPos?.y, tB.trunkPos?.y, 0.02) &&
    approxEq(tA.trunkAngleDeg, tB.trunkAngleDeg, 0.05) &&
    approxEq(tA.leafDensity, tB.leafDensity, 0.01) &&
    tA.effectColor === tB.effectColor
  );
}

function propsExactEqual(a, b) {
  if (a.name !== b.name) return false;
  if (a.depthOffset !== b.depthOffset) return false;
  if (a.renderOrder !== b.renderOrder) return false;
  if (a.renderTime !== b.renderTime) return false;
  if (a.variation !== b.variation) return false;
  if (a.seed !== b.seed) return false;
  if (a.customDepth !== b.customDepth) return false;
  if (a.customColor !== b.customColor) return false;
  if (Boolean(a.applyColor) !== Boolean(b.applyColor)) return false;
  if (!quadsApproxEqual(a.quad, b.quad, 0.02)) return false;
  if (!ropeApproxEqual(a.rope, b.rope)) return false;
  if (!fezTreeApproxEqual(a.fezTree, b.fezTree)) return false;
  if (JSON.stringify(a.mosaicPlant ?? null) !== JSON.stringify(b.mosaicPlant ?? null)) return false;
  return true;
}

function describePropSettingDiffs(bp, ap) {
  const diffs = [];
  if (bp.depthOffset !== ap.depthOffset) diffs.push('depthOffset');
  if (bp.renderOrder !== ap.renderOrder) diffs.push('renderOrder');
  if (bp.renderTime !== ap.renderTime) diffs.push('renderTime');
  if (bp.variation !== ap.variation) diffs.push('variation');
  if (bp.seed !== ap.seed) diffs.push('seed');
  if (bp.customDepth !== ap.customDepth) diffs.push('customDepth');
  if (bp.customColor !== ap.customColor) diffs.push('customColor');
  if (Boolean(bp.applyColor) !== Boolean(ap.applyColor)) diffs.push('applyColor');
  if (!ropeApproxEqual(bp.rope, ap.rope)) diffs.push('rope');
  if (!fezTreeApproxEqual(bp.fezTree, ap.fezTree)) diffs.push('fezTree');
  if (JSON.stringify(bp.mosaicPlant ?? null) !== JSON.stringify(ap.mosaicPlant ?? null)) diffs.push('mosaicPlant');
  return diffs;
}

function diffProps(beforeProps, afterProps) {
  const usedBefore = new Set();
  const usedAfter = new Set();

  // Exact match pass
  for (let i = 0; i < beforeProps.length; i++) {
    for (let j = 0; j < afterProps.length; j++) {
      if (usedAfter.has(j)) continue;
      if (propsExactEqual(beforeProps[i], afterProps[j])) {
        usedBefore.add(i);
        usedAfter.add(j);
        break;
      }
    }
  }

  // Pair remaining props of the same name by nearest centroid -> moved/modified
  const moved = [];
  for (let i = 0; i < beforeProps.length; i++) {
    if (usedBefore.has(i)) continue;
    const bp = beforeProps[i];
    const bc = quadCentroid(bp.quad);
    let bestJ = -1;
    let bestDist = Infinity;
    for (let j = 0; j < afterProps.length; j++) {
      if (usedAfter.has(j)) continue;
      const ap = afterProps[j];
      if (ap.name !== bp.name) continue;
      const ac = quadCentroid(ap.quad);
      const d = Math.hypot(ac.x - bc.x, ac.y - bc.y);
      if (d < bestDist) {
        bestDist = d;
        bestJ = j;
      }
    }
    if (bestJ !== -1 && bestDist <= 30) {
      usedBefore.add(i);
      usedAfter.add(bestJ);
      const ap = afterProps[bestJ];
      const ac = quadCentroid(ap.quad);
      const settingsChanged = describePropSettingDiffs(bp, ap);
      moved.push({
        name: bp.name,
        beforeIndex: i,
        afterIndex: bestJ,
        from: bc,
        to: ac,
        dx: Number((ac.x - bc.x).toFixed(2)),
        dy: Number((ac.y - bc.y).toFixed(2)),
        depthChanged: bp.depthOffset !== ap.depthOffset ? { before: bp.depthOffset, after: ap.depthOffset } : null,
        ...(settingsChanged.length > 0 ? { settingsChanged } : {}),
      });
    }
  }

  const removed = [];
  for (let i = 0; i < beforeProps.length; i++) {
    if (usedBefore.has(i)) continue;
    const bp = beforeProps[i];
    removed.push({ index: i, name: bp.name, depthOffset: bp.depthOffset, center: quadCentroid(bp.quad) });
  }

  const added = [];
  for (let j = 0; j < afterProps.length; j++) {
    if (usedAfter.has(j)) continue;
    const ap = afterProps[j];
    added.push({ index: j, name: ap.name, depthOffset: ap.depthOffset, center: quadCentroid(ap.quad) });
  }

  return {
    added: added.slice(0, 100),
    removed: removed.slice(0, 100),
    moved: moved.slice(0, 100),
    addedCount: added.length,
    removedCount: removed.length,
    movedCount: moved.length,
  };
}

function effectMatrixNonZeroBounds(matrix, w, h) {
  let x1 = w, y1 = h, x2 = -1, y2 = -1, count = 0;
  for (let x = 0; x < Math.min(w, matrix?.length || 0); x++) {
    const col = matrix[x];
    if (!col) continue;
    for (let y = 0; y < Math.min(h, col.length); y++) {
      if (Number(col[y] || 0) > 0) {
        count++;
        if (x < x1) x1 = x;
        if (y < y1) y1 = y;
        if (x > x2) x2 = x;
        if (y > y2) y2 = y;
      }
    }
  }
  return { nonZeroCells: count, bounds: x2 >= x1 ? { x1, y1, x2, y2 } : null };
}

function diffEffects(beforeLevel, afterLevel) {
  const bEffs = beforeLevel.effects || [];
  const aEffs = afterLevel.effects || [];
  const usedAfter = new Set();

  const removed = [];
  const modified = [];

  const maxW = Math.max(beforeLevel.width, afterLevel.width);
  const maxH = Math.max(beforeLevel.height, afterLevel.height);

  for (let i = 0; i < bEffs.length; i++) {
    const be = bEffs[i];
    let matchJ = -1;
    for (let j = 0; j < aEffs.length; j++) {
      if (!usedAfter.has(j) && aEffs[j].name === be.name) {
        matchJ = j;
        break;
      }
    }
    if (matchJ === -1) {
      const nz = effectMatrixNonZeroBounds(be.matrix, beforeLevel.width, beforeLevel.height);
      removed.push({ index: i, name: be.name, layer: be.layer, ...nz });
      continue;
    }

    usedAfter.add(matchJ);
    const ae = aEffs[matchJ];

    // Check option changes
    const optionChanges = {};
    const optFields = ['layer', 'is3D', 'plantColor', 'affectGradientsAndDecals', 'requireInBounds', 'seed'];
    for (const f of optFields) {
      if (be[f] !== ae[f]) {
        optionChanges[f] = { before: be[f], after: ae[f] };
      }
    }
    if (JSON.stringify(be.customOptions || []) !== JSON.stringify(ae.customOptions || [])) {
      optionChanges.customOptions = { before: be.customOptions || [], after: ae.customOptions || [] };
    }

    // Check matrix differences
    let changedCells = 0;
    let deltaSum = 0;
    let x1 = maxW, y1 = maxH, x2 = -1, y2 = -1;
    for (let x = 0; x < maxW; x++) {
      for (let y = 0; y < maxH; y++) {
        const bv = Number(be.matrix?.[x]?.[y] ?? 0);
        const av = Number(ae.matrix?.[x]?.[y] ?? 0);
        if (Math.abs(av - bv) > 0.001) {
          changedCells++;
          deltaSum += (av - bv);
          if (x < x1) x1 = x;
          if (y < y1) y1 = y;
          if (x > x2) x2 = x;
          if (y > y2) y2 = y;
        }
      }
    }

    if (changedCells > 0 || Object.keys(optionChanges).length > 0) {
      modified.push({
        name: be.name,
        beforeIndex: i,
        afterIndex: matchJ,
        optionChanges,
        changedCells,
        avgDelta: changedCells > 0 ? Number((deltaSum / changedCells).toFixed(2)) : 0,
        bounds: x2 >= x1 ? { x1, y1, x2, y2 } : null,
      });
    }
  }

  const added = [];
  for (let j = 0; j < aEffs.length; j++) {
    if (usedAfter.has(j)) continue;
    const ae = aEffs[j];
    const nz = effectMatrixNonZeroBounds(ae.matrix, afterLevel.width, afterLevel.height);
    added.push({ index: j, name: ae.name, layer: ae.layer, ...nz });
  }

  return {
    added,
    removed,
    modified,
    addedCount: added.length,
    removedCount: removed.length,
    modifiedCount: modified.length,
  };
}

function diffLightmaps(beforeLevel, afterLevel) {
  const bBuf = beforeLevel.lightMapPng;
  const aBuf = afterLevel.lightMapPng;

  if (!bBuf && !aBuf) {
    return {
      changed: false,
      changedPixels: 0,
      totalPixels: 0,
      changedPercent: 0,
      brightenedPixels: 0,
      darkenedPixels: 0,
      dimensionsChanged: false,
      bounds: null,
      tileBounds: null,
    };
  }

  if (bBuf && aBuf && Buffer.isBuffer(bBuf) && Buffer.isBuffer(aBuf) && bBuf.equals(aBuf)) {
    return {
      changed: false,
      changedPixels: 0,
      totalPixels: 0,
      changedPercent: 0,
      brightenedPixels: 0,
      darkenedPixels: 0,
      dimensionsChanged: false,
      bounds: null,
      tileBounds: null,
    };
  }

  let bImg = null;
  let aImg = null;
  try { if (bBuf) bImg = decodePng(bBuf); } catch { bImg = null; }
  try { if (aBuf) aImg = decodePng(aBuf); } catch { aImg = null; }

  if (!bImg || !aImg) {
    const present = aImg || bImg;
    const totalPixels = present ? present.width * present.height : 0;
    return {
      changed: true,
      changedPixels: totalPixels,
      totalPixels,
      changedPercent: totalPixels > 0 ? 100 : 0,
      brightenedPixels: aImg ? totalPixels : 0,
      darkenedPixels: bImg ? totalPixels : 0,
      dimensionsChanged: true,
      bounds: present ? { x1: 0, y1: 0, x2: present.width - 1, y2: present.height - 1 } : null,
      tileBounds: {
        x1: 0,
        y1: 0,
        x2: Math.max(beforeLevel.width, afterLevel.width) - 1,
        y2: Math.max(beforeLevel.height, afterLevel.height) - 1,
      },
      note: !bImg ? 'Lightmap added' : 'Lightmap removed',
    };
  }

  const maxW = Math.max(bImg.width, aImg.width);
  const maxH = Math.max(bImg.height, aImg.height);
  const totalPixels = maxW * maxH;
  const dimensionsChanged = bImg.width !== aImg.width || bImg.height !== aImg.height;

  let changedPixels = 0;
  let brightenedPixels = 0;
  let darkenedPixels = 0;
  let x1 = maxW, y1 = maxH, x2 = -1, y2 = -1;

  for (let y = 0; y < maxH; y++) {
    for (let x = 0; x < maxW; x++) {
      const bv = (x < bImg.width && y < bImg.height)
        ? bImg.data[(y * bImg.width + x) * bImg.channels]
        : 255;
      const av = (x < aImg.width && y < aImg.height)
        ? aImg.data[(y * aImg.width + x) * aImg.channels]
        : 255;
      const diff = av - bv;
      if (Math.abs(diff) >= 2) {
        changedPixels++;
        if (diff > 0) brightenedPixels++;
        else darkenedPixels++;
        if (x < x1) x1 = x;
        if (y < y1) y1 = y;
        if (x > x2) x2 = x;
        if (y > y2) y2 = y;
      }
    }
  }

  const changedPercent = totalPixels > 0 ? Number(((changedPixels * 100) / totalPixels).toFixed(2)) : 0;
  const bounds = x2 >= x1 ? { x1, y1, x2, y2 } : null;
  let tileBounds = null;
  if (bounds) {
    const lvlW = Math.max(beforeLevel.width, afterLevel.width);
    const lvlH = Math.max(beforeLevel.height, afterLevel.height);
    tileBounds = {
      x1: Math.max(0, Math.min(lvlW - 1, Math.floor((bounds.x1 - LM_MARGIN_PX) / LM_TILE_PX))),
      y1: Math.max(0, Math.min(lvlH - 1, Math.floor((bounds.y1 - LM_MARGIN_PX) / LM_TILE_PX))),
      x2: Math.max(0, Math.min(lvlW - 1, Math.floor((bounds.x2 - LM_MARGIN_PX) / LM_TILE_PX))),
      y2: Math.max(0, Math.min(lvlH - 1, Math.floor((bounds.y2 - LM_MARGIN_PX) / LM_TILE_PX))),
    };
  }

  return {
    changed: changedPixels > 0 || dimensionsChanged,
    changedPixels,
    totalPixels,
    changedPercent,
    brightenedPixels,
    darkenedPixels,
    dimensionsChanged,
    bounds,
    tileBounds,
  };
}

/**
 * Computes a complete structured semantic diff between two Level instances.
 *
 * @param {import('./model.js').Level} beforeLevel
 * @param {import('./model.js').Level} afterLevel
 */
export function diffLevels(beforeLevel, afterLevel) {
  if (!beforeLevel || !afterLevel) {
    throw new Error('diffLevels requires both beforeLevel and afterLevel');
  }

  // 1. Dimensions
  const dimensionsChanged = beforeLevel.width !== afterLevel.width || beforeLevel.height !== afterLevel.height;
  const dimensions = {
    before: { width: beforeLevel.width, height: beforeLevel.height },
    after: { width: afterLevel.width, height: afterLevel.height },
  };

  // 2. Environment changes (water, sunlight, lightAngle, tileSeed, defaultMaterial, borders)
  const envChanges = {};
  const scalarFields = [
    'hasWater',
    'waterLevel',
    'isWaterInFront',
    'hasSunlight',
    'lightAngle',
    'lightDistance',
    'tileSeed',
    'defaultMaterial',
    'defaultMedium',
  ];
  for (const field of scalarFields) {
    const bv = beforeLevel[field];
    const av = afterLevel[field];
    const same = typeof bv === 'number' && typeof av === 'number' ? approxEq(bv, av, 0.001) : bv === av;
    if (!same) {
      envChanges[field] = { before: bv, after: av };
    }
  }
  const bBufTiles = beforeLevel.bufferTiles || {};
  const aBufTiles = afterLevel.bufferTiles || {};
  const borderDiff = {};
  for (const side of ['left', 'top', 'right', 'bot']) {
    if (bBufTiles[side] !== aBufTiles[side]) {
      borderDiff[side] = { before: bBufTiles[side], after: aBufTiles[side] };
    }
  }
  if (Object.keys(borderDiff).length > 0) {
    envChanges.borders = borderDiff;
  }

  // 3. Camera changes
  const cameraChanges = diffCameras(beforeLevel.cameras || [], afterLevel.cameras || []);

  // 4. Geometry / object / material changes per layer
  const maxW = Math.max(beforeLevel.width, afterLevel.width);
  const maxH = Math.max(beforeLevel.height, afterLevel.height);
  const emptyObjects = new Set();
  const layerDiffs = [];
  const allBoundingBoxes = [];
  const samples = [];
  let totalChangedCells = 0;

  for (let l = 0; l < LAYER_COUNT; l++) {
    const layerNum = l + 1;
    const changedCoords = [];
    let geoChangedCount = 0;
    let objectChangedCount = 0;
    let materialChangedCount = 0;
    const layerSamples = [];

    for (let x = 0; x < maxW; x++) {
      for (let y = 0; y < maxH; y++) {
        const inB = x < beforeLevel.width && y < beforeLevel.height;
        const inA = x < afterLevel.width && y < afterLevel.height;
        const bc = inB ? beforeLevel.layers[l][x][y] : { geo: 0, objects: emptyObjects, material: null };
        const ac = inA ? afterLevel.layers[l][x][y] : { geo: 0, objects: emptyObjects, material: null };

        const geoDiff = bc.geo !== ac.geo;
        const objDiff = !setsEqual(bc.objects, ac.objects);
        const matDiff = (bc.material || null) !== (ac.material || null);

        if (geoDiff || objDiff || matDiff) {
          changedCoords.push([x, y]);
          if (geoDiff) geoChangedCount++;
          if (objDiff) objectChangedCount++;
          if (matDiff) materialChangedCount++;

          if (layerSamples.length < MAX_SAMPLE_CELLS) {
            const sample = { layer: layerNum, x, y };
            if (geoDiff) {
              sample.geo = {
                before: GEO_NAMES[bc.geo] ?? String(bc.geo),
                after: GEO_NAMES[ac.geo] ?? String(ac.geo),
              };
            }
            if (objDiff) {
              const addedObjs = [];
              const removedObjs = [];
              for (const o of ac.objects) if (!bc.objects.has(o)) addedObjs.push(OBJECT_NAMES[o] ?? String(o));
              for (const o of bc.objects) if (!ac.objects.has(o)) removedObjs.push(OBJECT_NAMES[o] ?? String(o));
              if (addedObjs.length > 0) sample.objectsAdded = addedObjs;
              if (removedObjs.length > 0) sample.objectsRemoved = removedObjs;
            }
            if (matDiff) {
              sample.material = { before: bc.material || null, after: ac.material || null };
            }
            layerSamples.push(sample);
          }
        }
      }
    }

    const boxes = clusterChangedCellsToBounds(changedCoords, layerNum, maxW, maxH);
    totalChangedCells += changedCoords.length;
    for (const b of boxes) allBoundingBoxes.push(b);

    layerDiffs.push({
      layer: layerNum,
      changedCount: changedCoords.length,
      geoChangedCount,
      objectChangedCount,
      materialChangedCount,
      boundingBoxes: boxes,
      _samples: layerSamples,
    });
  }

  // Fairly distribute up to 50 sample cells across changed layers
  const activeLayers = layerDiffs.filter((ld) => ld._samples.length > 0);
  if (activeLayers.length > 0) {
    const quota = Math.max(1, Math.floor(MAX_SAMPLE_CELLS / activeLayers.length));
    for (const ld of activeLayers) {
      for (const s of ld._samples.slice(0, quota)) {
        if (samples.length < MAX_SAMPLE_CELLS) samples.push(s);
      }
    }
    if (samples.length < MAX_SAMPLE_CELLS) {
      for (const ld of activeLayers) {
        for (const s of ld._samples.slice(quota)) {
          if (samples.length >= MAX_SAMPLE_CELLS) break;
          samples.push(s);
        }
      }
    }
  }
  const cleanLayerDiffs = layerDiffs.map(({ _samples, ...rest }) => rest);

  const geometryChanges = {
    totalChangedCells,
    layers: cleanLayerDiffs,
    boundingBoxes: allBoundingBoxes,
    samples,
  };

  // 5. Tiles, Props, Effects, Lightmap
  const tileChanges = diffTiles(beforeLevel, afterLevel);
  const propChanges = diffProps(beforeLevel.props || [], afterLevel.props || []);
  const effectChanges = diffEffects(beforeLevel, afterLevel);
  const lightmapChanges = diffLightmaps(beforeLevel, afterLevel);

  // 6. Identical flag & concise human/AI-readable summary
  const envKeys = Object.keys(envChanges);
  const identical =
    !dimensionsChanged &&
    envKeys.length === 0 &&
    cameraChanges.changedCount === 0 &&
    totalChangedCells === 0 &&
    tileChanges.addedCount === 0 &&
    tileChanges.removedCount === 0 &&
    tileChanges.movedCount === 0 &&
    propChanges.addedCount === 0 &&
    propChanges.removedCount === 0 &&
    propChanges.movedCount === 0 &&
    effectChanges.addedCount === 0 &&
    effectChanges.removedCount === 0 &&
    effectChanges.modifiedCount === 0 &&
    !lightmapChanges.changed;

  const summary = [];
  if (identical) {
    summary.push('No changes detected (levels are identical).');
  } else {
    if (dimensionsChanged) {
      summary.push(`Dimensions changed: ${beforeLevel.width}x${beforeLevel.height} -> ${afterLevel.width}x${afterLevel.height}`);
    }
    if (envKeys.length > 0) {
      const parts = envKeys.map((k) => {
        if (k === 'borders') {
          const bs = Object.entries(envChanges.borders).map(([s, d]) => `${s}:${d.before}->${d.after}`).join(', ');
          return `borders(${bs})`;
        }
        return `${k}(${envChanges[k].before}->${envChanges[k].after})`;
      });
      summary.push(`Environment changed: ${parts.join(', ')}`);
    }
    if (cameraChanges.changedCount > 0) {
      const cParts = [];
      if (cameraChanges.added.length) cParts.push(`+${cameraChanges.added.length} added`);
      if (cameraChanges.removed.length) cParts.push(`-${cameraChanges.removed.length} removed`);
      if (cameraChanges.moved.length) cParts.push(`~${cameraChanges.moved.length} moved`);
      summary.push(`Cameras: ${cParts.join(', ')}`);
    }
    for (const ld of cleanLayerDiffs) {
      if (ld.changedCount === 0) continue;
      const boxPreview = ld.boundingBoxes
        .slice(0, 4)
        .map((b) => `(${b.x1},${b.y1})-(${b.x2},${b.y2})[${b.count}]`)
        .join(', ');
      const extra = ld.boundingBoxes.length > 4 ? ` +${ld.boundingBoxes.length - 4} more` : '';
      summary.push(`Layer ${ld.layer} geometry: ${ld.changedCount} cell(s) changed in ${ld.boundingBoxes.length} region(s): ${boxPreview}${extra}`);
    }
    if (tileChanges.addedCount + tileChanges.removedCount + tileChanges.movedCount > 0) {
      summary.push(`Tiles: +${tileChanges.addedCount} added, -${tileChanges.removedCount} removed, ~${tileChanges.movedCount} moved`);
    }
    if (propChanges.addedCount + propChanges.removedCount + propChanges.movedCount > 0) {
      summary.push(`Props: +${propChanges.addedCount} added, -${propChanges.removedCount} removed, ~${propChanges.movedCount} moved`);
    }
    if (effectChanges.addedCount + effectChanges.removedCount + effectChanges.modifiedCount > 0) {
      const eParts = [];
      if (effectChanges.addedCount) eParts.push(`+${effectChanges.addedCount} added (${effectChanges.added.map((e) => e.name).join(', ')})`);
      if (effectChanges.removedCount) eParts.push(`-${effectChanges.removedCount} removed (${effectChanges.removed.map((e) => e.name).join(', ')})`);
      if (effectChanges.modifiedCount) {
        const modDesc = effectChanges.modified
          .map((e) => `${e.name}${e.bounds ? `[${e.changedCells}@(${e.bounds.x1},${e.bounds.y1})-(${e.bounds.x2},${e.bounds.y2})]` : '[opts]'}`)
          .join(', ');
        eParts.push(`~${effectChanges.modifiedCount} modified (${modDesc})`);
      }
      summary.push(`Effects: ${eParts.join('; ')}`);
    }
    if (lightmapChanges.changed) {
      const tb = lightmapChanges.tileBounds
        ? ` in tiles (${lightmapChanges.tileBounds.x1},${lightmapChanges.tileBounds.y1})-(${lightmapChanges.tileBounds.x2},${lightmapChanges.tileBounds.y2})`
        : '';
      summary.push(
        `Lightmap: ${lightmapChanges.changedPixels} px (${lightmapChanges.changedPercent}%) changed (+${lightmapChanges.brightenedPixels} sunlit, -${lightmapChanges.darkenedPixels} shaded)${tb}`
      );
    }
  }

  return {
    identical,
    dimensionsChanged,
    dimensions,
    envChanges,
    cameraChanges,
    geometryChanges,
    tileChanges,
    propChanges,
    effectChanges,
    lightmapChanges,
    summary,
  };
}

/**
 * Loads two Rained level files from disk (`.txt` + lightmap or `.rwlz`) and returns their semantic diff.
 *
 * @param {string} beforePath
 * @param {string} afterPath
 * @param {object} [configOverrides]
 */
export function diffLevelFiles(beforePath, afterPath, configOverrides = {}) {
  const absBefore = path.resolve(beforePath);
  const absAfter = path.resolve(afterPath);
  const catalog = configOverrides?.catalog ?? null;
  const beforeLevel = loadLevel(absBefore, catalog);
  const afterLevel = loadLevel(absAfter, catalog);
  return {
    beforePath: absBefore,
    afterPath: absAfter,
    ...diffLevels(beforeLevel, afterLevel),
  };
}
