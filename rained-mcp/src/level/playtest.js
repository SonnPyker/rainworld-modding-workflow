/**
 * Static Rain World Slugcat Playability & Traversal Analyzer.
 *
 * Models Rain World Layer 1 physics/movement (walking, slopes, dropping, jumping,
 * crouch-pouncing, wall-jump vertical shafts, horizontal/vertical poles, swimming,
 * and traced internal shortcut pipes) to detect unreachable entrances, softlock pits,
 * disconnected zones, blocked shortcuts, tight crawl gaps, and dead-end traps.
 */
import { GEO_TYPE, OBJECT_TYPE } from './constants.js';
import { computeRoomNodes, validateShortcutEntrance } from './nodes.js';

// Grid encoding values exported for mockup.js & workbench-ui overlays
export const PLAYTEST_CELL = Object.freeze({
  UNWALKABLE: 0,
  REACHABLE: 1,
  UNREACHABLE_STANDABLE: 2,
  SOFTLOCK_PIT: 3,
});

const FOUR_DIRS = [
  [-1, 0],
  [1, 0],
  [0, -1],
  [0, 1],
];

const EIGHT_DIRS = [
  [-1, 0], [1, 0], [0, -1], [0, 1],
  [-1, -1], [1, -1], [-1, 1], [1, 1],
];

function isHardSolidGeo(geo) {
  return geo === GEO_TYPE.SOLID || geo === GEO_TYPE.GLASS || geo === GEO_TYPE.SHORTCUT_ENTRANCE;
}

function isFloorSlopeGeo(geo) {
  return geo === GEO_TYPE.SLOPE_RIGHT_UP || geo === GEO_TYPE.SLOPE_LEFT_UP;
}

function isCeilingSlopeGeo(geo) {
  return geo === GEO_TYPE.SLOPE_RIGHT_DOWN || geo === GEO_TYPE.SLOPE_LEFT_DOWN;
}

function isFloorSupportGeo(geo) {
  return (
    geo === GEO_TYPE.SOLID ||
    geo === GEO_TYPE.GLASS ||
    geo === GEO_TYPE.SHORTCUT_ENTRANCE ||
    geo === GEO_TYPE.PLATFORM ||
    geo === GEO_TYPE.SLOPE_RIGHT_UP ||
    geo === GEO_TYPE.SLOPE_LEFT_UP
  );
}

/**
 * Analyzes a Rained Level for Slugcat playability, reachability, softlocks, and geometry hazards.
 *
 * @param {import('./model.js').Level} level
 * @param {object} [options]
 * @param {boolean} [options.includeGrid=true] Include compact row-major grid strings for overlay rendering
 * @param {boolean} [options.includeUint8Grid=false] Also include raw Uint8Array grid
 * @param {boolean} [options.includeCells=false] Include explicit [x,y] reachable cell coordinate array
 * @param {boolean} [options.playableBoundsOnly=true] Restrict standable analysis to playable border area
 */
export function analyzePlayability(level, options = {}) {
  const includeGrid = options.includeGrid !== false;
  const includeUint8Grid = Boolean(options.includeUint8Grid);
  const includeCells = Boolean(options.includeCells);
  const playableBoundsOnly = options.playableBoundsOnly !== false;

  const w = level.width;
  const h = level.height;
  const totalCells = w * h;
  const l1 = level.layers[0];

  // Determine active playable bounds
  let xMin = playableBoundsOnly ? level.bufferTiles.left : 0;
  let yMin = playableBoundsOnly ? level.bufferTiles.top : 0;
  let xMax = playableBoundsOnly ? w - level.bufferTiles.right - 1 : w - 1;
  let yMax = playableBoundsOnly ? h - level.bufferTiles.bot - 1 : h - 1;
  if (xMin > xMax || yMin > yMax) {
    xMin = 0;
    yMin = 0;
    xMax = w - 1;
    yMax = h - 1;
  }

  const idxOf = (x, y) => y * w + x;
  const inBounds = (x, y) => x >= 0 && y >= 0 && x < w && y < h;
  const inPlayable = (x, y) => x >= xMin && y >= yMin && x <= xMax && y <= yMax;

  // Water surface row (Rain World counts waterLevel upward from bottom playable border)
  const waterRowY = level.hasWater
    ? (h - level.bufferTiles.bot - level.waterLevel)
    : h + 1000;

  const isHardSolid = (x, y) => {
    if (!inBounds(x, y)) return true;
    return isHardSolidGeo(l1[x][y].geo);
  };

  const isPassable = (x, y) => {
    if (!inBounds(x, y)) return false;
    return !isHardSolidGeo(l1[x][y].geo);
  };

  const isSubmerged = (x, y) => level.hasWater && y >= waterRowY && isPassable(x, y);
  const isWaterSurface = (x, y) =>
    level.hasWater &&
    isPassable(x, y) &&
    ((y === waterRowY) || (y === waterRowY - 1 && isPassable(x, waterRowY)));

  const hasVBeam = (x, y) => inBounds(x, y) && l1[x][y].objects.has(OBJECT_TYPE.VERTICAL_BEAM);
  const hasHBeam = (x, y) => inBounds(x, y) && l1[x][y].objects.has(OBJECT_TYPE.HORIZONTAL_BEAM);
  const hasBeam = (x, y) => hasVBeam(x, y) || hasHBeam(x, y);
  const hasWormGrass = (x, y) => inBounds(x, y) && l1[x][y].objects.has(OBJECT_TYPE.WORM_GRASS);

  // 1. Compute shortcuts, entrances, internal pipes, and detect broken/blocked shortcuts
  const nodeReport = computeRoomNodes(level);
  const issues = [];
  const addIssue = (severity, code, x, y, message, fixHint, meta = null) => {
    issues.push({
      severity,
      code,
      x: Math.trunc(x),
      y: Math.trunc(y),
      message,
      fixHint,
      ...(meta ? { meta } : {}),
    });
  };

  const mouthSet = new Set(); // idx of valid shortcut mouth cells
  const shortcutLinks = new Map(); // idx -> Set<targetIdx> for internal shortcuts
  const entrances = [];
  const mouthByEntranceKey = new Map(); // "ex,ey" -> { mouth: [mx,my], openDir, trace }

  for (const trace of nodeReport.traces) {
    const [sx, sy] = trace.start;
    if (!trace.valid) {
      addIssue(
        'error',
        'BLOCKED_SHORTCUT',
        sx,
        sy,
        `Invalid or blocked shortcut entrance at (${sx}, ${sy}): ${trace.reason}`,
        `Ensure 3x3 solid frame with 1 open Air/Platform side and continuous shortcut dots behind (${sx}, ${sy}).`,
        { kind: trace.kind }
      );
      continue;
    }

    const check = validateShortcutEntrance(level, sx, sy);
    if (!check.valid || !check.openDir) continue;
    const mx = sx + check.openDir[0];
    const my = sy + check.openDir[1];
    if (!inBounds(mx, my)) continue;

    mouthByEntranceKey.set(`${sx},${sy}`, { mouth: [mx, my], openDir: check.openDir, trace });
    mouthSet.add(idxOf(mx, my));

    // Check if the shortcut mouth opens into a completely sealed 1x1 box
    let escapeDirs = 0;
    for (const [dx, dy] of FOUR_DIRS) {
      const nx = mx + dx;
      const ny = my + dy;
      if (nx === sx && ny === sy) continue;
      if (isPassable(nx, ny)) escapeDirs++;
    }
    if (escapeDirs === 0) {
      addIssue(
        'error',
        'BLOCKED_SHORTCUT',
        mx,
        my,
        `Shortcut mouth at (${mx}, ${my}) (from entrance (${sx}, ${sy})) is boxed in on all sides`,
        `Carve open air adjacent to (${mx}, ${my}) so Slugcat can enter and exit the pipe.`,
        { entrance: [sx, sy], kind: trace.kind }
      );
    }

    if (hasWormGrass(mx, my)) {
      addIssue(
        'warning',
        'BLOCKED_SHORTCUT',
        mx,
        my,
        `Shortcut mouth at (${mx}, ${my}) opens directly into Worm Grass`,
        `Clear Worm Grass at (${mx}, ${my}) so players are not trapped exiting the pipe.`,
        { entrance: [sx, sy], kind: trace.kind }
      );
    }
  }

  // Wire bidirectional internal shortcut links
  let internalShortcutCount = 0;
  const seenInternalPairs = new Set();
  for (const trace of nodeReport.traces) {
    if (!trace.valid || trace.kind !== 'InternalShortcut' || !trace.endpoint) continue;
    const startInfo = mouthByEntranceKey.get(`${trace.start[0]},${trace.start[1]}`);
    const endInfo = mouthByEntranceKey.get(`${trace.endpoint[0]},${trace.endpoint[1]}`);
    if (!startInfo || !endInfo) continue;

    const aIdx = idxOf(startInfo.mouth[0], startInfo.mouth[1]);
    const bIdx = idxOf(endInfo.mouth[0], endInfo.mouth[1]);
    if (!shortcutLinks.has(aIdx)) shortcutLinks.set(aIdx, new Set());
    if (!shortcutLinks.has(bIdx)) shortcutLinks.set(bIdx, new Set());
    shortcutLinks.get(aIdx).add(bIdx);
    shortcutLinks.get(bIdx).add(aIdx);

    const pairKey = aIdx < bIdx ? `${aIdx}:${bIdx}` : `${bIdx}:${aIdx}`;
    if (!seenInternalPairs.has(pairKey)) {
      seenInternalPairs.add(pairKey);
      internalShortcutCount++;
    }
  }

  // Collect room entrances (Exits first, then SideExit/SkyExit/SeaExit fallback if no Exit pipes)
  for (const exitNode of nodeReport.exits) {
    const [ex, ey] = exitNode.entrancePos;
    const info = mouthByEntranceKey.get(`${ex},${ey}`);
    if (!info) continue;
    entrances.push({
      id: exitNode.id,
      kind: 'Exit',
      entrancePos: [ex, ey],
      mouthPos: info.mouth,
      endpoint: exitNode.pos,
      mouthIdx: idxOf(info.mouth[0], info.mouth[1]),
    });
  }

  if (entrances.length === 0) {
    for (const node of nodeReport.nodes) {
      if (node.type === 'SideExit' || node.type === 'SkyExit' || node.type === 'SeaExit') {
        const [nx, ny] = node.pos;
        if (inBounds(nx, ny) && isPassable(nx, ny)) {
          entrances.push({
            id: node.id,
            kind: node.type,
            entrancePos: [nx, ny],
            mouthPos: [nx, ny],
            endpoint: [nx, ny],
            mouthIdx: idxOf(nx, ny),
          });
          mouthSet.add(idxOf(nx, ny));
        }
      }
    }
  }

  // 2. Classify every cell:
  //    isStandable[idx]: Slugcat can safely stand, balance on slope, cling to beam, tread/swim water, or emerge at shortcut mouth
  //    isShaft[idx]: air cell inside a wall-jumpable vertical shaft (walls left & right spaced 2..6 tiles apart)
  const isStandable = new Uint8Array(totalCells);
  const isFloorStandable = new Uint8Array(totalCells); // grounded (can jump/crouch-pounce strongly)
  const isShaft = new Uint8Array(totalCells);
  const shaftWallL = new Int16Array(totalCells).fill(-1);
  const shaftWallR = new Int16Array(totalCells).fill(-1);

  let playableCells = 0;
  let standableCount = 0;

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const idx = idxOf(x, y);
      const inPlay = inPlayable(x, y);
      if (inPlay) playableCells++;

      if (!isPassable(x, y)) continue;

      const geo = l1[x][y].geo;
      const belowGeo = y + 1 < h ? l1[x][y + 1].geo : GEO_TYPE.AIR;
      const onFloor = isFloorSupportGeo(belowGeo) || isFloorSlopeGeo(geo);
      const onBeam = hasBeam(x, y);
      const inWat = isSubmerged(x, y) || isWaterSurface(x, y);
      const isMouth = mouthSet.has(idx);

      if ((inPlay || isMouth) && (onFloor || onBeam || inWat || isMouth)) {
        isStandable[idx] = 1;
        standableCount++;
        if (onFloor) isFloorStandable[idx] = 1;
      }

      // Wall-jump shaft detection: check solid wall left and right with 2 <= (wallR - wallL) <= 6
      if (inPlay && !isSubmerged(x, y)) {
        let wl = -1;
        for (let lx = x - 1; lx >= Math.max(0, x - 5); lx--) {
          if (isHardSolid(lx, y)) {
            wl = lx;
            break;
          }
        }
        if (wl >= 0) {
          let wr = -1;
          for (let rx = x + 1; rx <= Math.min(w - 1, wl + 6); rx++) {
            if (isHardSolid(rx, y)) {
              wr = rx;
              break;
            }
          }
          if (wr >= 0) {
            const span = wr - wl;
            if (span >= 2 && span <= 6) {
              // Ensure at least one vertical neighbor on each wall is also solid (or we are adjacent to solid wall)
              // so real vertical wall shafts qualify while tiny floating specks don't fake an infinite chimney
              const leftWallVert = isHardSolid(wl, y - 1) || isHardSolid(wl, y + 1);
              const rightWallVert = isHardSolid(wr, y - 1) || isHardSolid(wr, y + 1);
              if (leftWallVert && rightWallVert) {
                isShaft[idx] = 1;
                shaftWallL[idx] = wl;
                shaftWallR[idx] = wr;
              }
            }
          }
        }
      }
    }
  }

  // Helper: check unobstructed parabolic arc between (x0, y0) and (x1, y1) with extra upward lift
  function isArcClear(x0, y0, x1, y1, lift) {
    const dx = x1 - x0;
    const dy = y1 - y0;
    const steps = Math.max(Math.abs(dx), Math.abs(dy), 1) * 2;
    let prevX = x0;
    let prevY = y0;
    for (let s = 1; s <= steps; s++) {
      const t = s / steps;
      const arcLift = 4 * lift * t * (1 - t);
      const sx = Math.round(x0 + dx * t);
      const sy = Math.round(y0 + dy * t - arcLift);
      if (sx === prevX && sy === prevY) continue;
      if (!isPassable(sx, sy)) return false;
      // Prevent diagonal corner-clipping through two touching solid blocks
      if (sx !== prevX && sy !== prevY) {
        if (!isPassable(sx, prevY) && !isPassable(prevX, sy)) return false;
      }
      prevX = sx;
      prevY = sy;
    }
    return true;
  }

  function hasClearJumpArc(x0, y0, x1, y1) {
    const dy = y1 - y0;
    const adx = Math.abs(x1 - x0);
    // Try natural arc lift first, then lower flatter arcs (for low ceilings)
    if (dy <= -2) {
      return isArcClear(x0, y0, x1, y1, 0.5) || isArcClear(x0, y0, x1, y1, 0);
    }
    if (adx >= 3) {
      return isArcClear(x0, y0, x1, y1, 1.5) || isArcClear(x0, y0, x1, y1, 0.8) || isArcClear(x0, y0, x1, y1, 0);
    }
    return isArcClear(x0, y0, x1, y1, 0.6) || isArcClear(x0, y0, x1, y1, 0);
  }

  // 3. Build directed traversal graph (adj) and reverse graph (revAdj)
  const isNode = (idx) => isStandable[idx] === 1 || isShaft[idx] === 1;
  const adj = new Array(totalCells);
  const revAdj = new Array(totalCells);

  const addEdge = (fromIdx, toIdx) => {
    if (fromIdx === toIdx) return;
    let list = adj[fromIdx];
    if (!list) {
      list = [];
      adj[fromIdx] = list;
    }
    if (list.indexOf(toIdx) === -1) {
      list.push(toIdx);
      let rlist = revAdj[toIdx];
      if (!rlist) {
        rlist = [];
        revAdj[toIdx] = rlist;
      }
      rlist.push(fromIdx);
    }
  };

  // Helper: trace falling from an open air start cell (fx, fy) downward
  const addFallTransitions = (fromIdx, fx, fy) => {
    if (!isPassable(fx, fy)) return;
    let curY = fy;
    let steps = 0;
    while (curY < h && isPassable(fx, curY)) {
      const cIdx = idxOf(fx, curY);
      if (isNode(cIdx)) {
        addEdge(fromIdx, cIdx);
      }
      // Mild horizontal air-steer during fall (1 tile sideways every 2 tiles dropped, up to +-2)
      if (steps >= 1) {
        for (const sdx of [-1, 1]) {
          const sx = fx + sdx;
          if (inBounds(sx, curY) && isPassable(sx, curY)) {
            const sIdx = idxOf(sx, curY);
            if (isNode(sIdx)) addEdge(fromIdx, sIdx);
          }
        }
      }
      if (steps >= 4) {
        for (const sdx of [-2, 2]) {
          const midX = fx + Math.sign(sdx);
          const sx = fx + sdx;
          if (inBounds(sx, curY) && isPassable(midX, curY) && isPassable(sx, curY)) {
            const sIdx = idxOf(sx, curY);
            if (isNode(sIdx)) addEdge(fromIdx, sIdx);
          }
        }
      }

      // Stop falling if hitting hard solid floor or floor slope (can pass through platforms & beams)
      const belowY = curY + 1;
      if (belowY >= h) break;
      const belowGeo = l1[fx][belowY].geo;
      if (isHardSolidGeo(belowGeo) || isFloorSlopeGeo(l1[fx][curY].geo)) {
        break;
      }
      // Water breaks fall safely (slugcat transitions to swimming)
      if (isSubmerged(fx, curY)) {
        break;
      }
      curY++;
      steps++;
    }
  };

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const idx = idxOf(x, y);
      if (!isNode(idx)) continue;

      const stand = isStandable[idx] === 1;
      const grounded = isFloorStandable[idx] === 1;
      const vBeam = hasVBeam(x, y);
      const hBeam = hasHBeam(x, y);
      const submerged = isSubmerged(x, y);
      const waterSurf = isWaterSurface(x, y);
      const shaft = isShaft[idx] === 1;
      const belowGeo = y + 1 < h ? l1[x][y + 1].geo : GEO_TYPE.AIR;

      // A. Internal shortcut travel
      if (shortcutLinks.has(idx)) {
        for (const targetIdx of shortcutLinks.get(idx)) {
          addEdge(idx, targetIdx);
        }
      }

      // B. Swimming (4-directional in water + surface bobbing + leap out of water)
      if (submerged || waterSurf) {
        for (const [dx, dy] of FOUR_DIRS) {
          const nx = x + dx;
          const ny = y + dy;
          if (!inBounds(nx, ny) || !isPassable(nx, ny)) continue;
          if (isSubmerged(nx, ny) || isWaterSurface(nx, ny) || isNode(idxOf(nx, ny))) {
            // Allow climbing out horizontally onto adjacent floor/slope/beam, or upward to surface
            if (dy <= 0 || isSubmerged(nx, ny) || isWaterSurface(nx, ny)) {
              const nIdx = idxOf(nx, ny);
              if (isNode(nIdx)) addEdge(idx, nIdx);
            }
          }
        }
        // Leap out of water surface onto ledges/poles within |dx| <= 3, dy in [-3, 0]
        if (waterSurf) {
          for (let dy = -3; dy <= 0; dy++) {
            const maxDx = dy === -3 ? 2 : 3;
            for (let dx = -maxDx; dx <= maxDx; dx++) {
              if (dx === 0 && dy === 0) continue;
              const tx = x + dx;
              const ty = y + dy;
              if (!inBounds(tx, ty)) continue;
              const tIdx = idxOf(tx, ty);
              if (isNode(tIdx) && hasClearJumpArc(x, y, tx, ty)) {
                addEdge(idx, tIdx);
              }
            }
          }
        }
      }

      // C. Vertical & horizontal beams (poles)
      if (vBeam) {
        // Climb up vertical pole (including stepping onto top of pole tip or through platform)
        if (y - 1 >= 0 && isPassable(x, y - 1)) {
          const upIdx = idxOf(x, y - 1);
          if (isNode(upIdx)) addEdge(idx, upIdx);
          // Stepping off top of pole onto adjacent ledge (x+-1, y-1)
          for (const dx of [-1, 1]) {
            if (inBounds(x + dx, y - 1) && isNode(idxOf(x + dx, y - 1))) {
              addEdge(idx, idxOf(x + dx, y - 1));
            }
          }
        }
        // Slide down vertical pole (or drop off bottom)
        if (y + 1 < h && isPassable(x, y + 1)) {
          addFallTransitions(idx, x, y + 1);
        }
      }
      if (hBeam) {
        for (const dx of [-1, 1]) {
          const nx = x + dx;
          if (inBounds(nx, y) && isPassable(nx, y)) {
            const nIdx = idxOf(nx, y);
            if (isNode(nIdx)) addEdge(idx, nIdx);
            else addFallTransitions(idx, nx, y);
          }
        }
        if (y + 1 < h && isPassable(x, y + 1)) {
          addFallTransitions(idx, x, y + 1);
        }
      }

      // D. Walking, stepping up/down 1 tile, slopes, ledge drops, platform drop-through
      if (stand && !submerged) {
        for (const dx of [-1, 1]) {
          const nx = x + dx;
          if (!inBounds(nx, y)) continue;
          // Walk horizontally
          if (isPassable(nx, y)) {
            const nIdx = idxOf(nx, y);
            if (isNode(nIdx)) {
              addEdge(idx, nIdx);
            } else {
              // Stepping off a ledge into air -> fall
              addFallTransitions(idx, nx, y);
            }
            // Step down 1 tile
            if (y + 1 < h && isPassable(nx, y + 1) && isNode(idxOf(nx, y + 1))) {
              addEdge(idx, idxOf(nx, y + 1));
            }
          }
          // Step up 1 tile (or climb 45° slope)
          if (y - 1 >= 0 && isPassable(nx, y - 1)) {
            const canStepHead = isPassable(x, y - 1) || isFloorSlopeGeo(l1[x][y].geo);
            if (canStepHead && isNode(idxOf(nx, y - 1))) {
              addEdge(idx, idxOf(nx, y - 1));
            }
          }
        }

        // Drop down through a platform or off a mid-air mouth/beam
        if (
          belowGeo === GEO_TYPE.PLATFORM ||
          belowGeo === GEO_TYPE.AIR ||
          isCeilingSlopeGeo(belowGeo)
        ) {
          if (y + 1 < h && isPassable(x, y + 1)) {
            addFallTransitions(idx, x, y + 1);
          }
        }
      }

      // E. Standard Jump (~4 tiles vertical, ~5 horizontal) from grounded/beam/mouth standable cells
      const canJump = stand && !submerged && (grounded || vBeam || hBeam || mouthSet.has(idx));
      if (canJump) {
        const hasHeadroom = y - 1 >= 0 && isPassable(x, y - 1);
        // Vertical reach: up to 4 tiles (5 if grabbing a pole overhead!)
        const minDy = hasHeadroom ? -5 : 0;
        const maxDy = 6;
        for (let dy = minDy; dy <= maxDy; dy++) {
          let maxDx;
          if (dy === -5) maxDx = 1; // pole grab only
          else if (dy === -4) maxDx = 2;
          else if (dy === -3) maxDx = 3;
          else if (dy === -2) maxDx = 4;
          else if (dy === -1) maxDx = 5;
          else if (dy === 0) maxDx = 5;
          else maxDx = 5 + Math.min(3, Math.floor(dy / 2));

          for (let dx = -maxDx; dx <= maxDx; dx++) {
            if (dx === 0 && dy === 0) continue;
            const tx = x + dx;
            const ty = y + dy;
            if (!inBounds(tx, ty)) continue;
            const tIdx = idxOf(tx, ty);
            if (!isNode(tIdx)) continue;
            // dy === -5 only allowed when grabbing a beam/pole overhead
            if (dy === -5 && !hasBeam(tx, ty)) continue;
            // Don't jump straight through solid ceiling
            if (dy < 0 && !hasHeadroom) continue;
            if (hasClearJumpArc(x, y, tx, ty)) {
              addEdge(idx, tIdx);
            }
          }
        }
      }

      // F. Crouch-Pounce (~7 tiles horizontal, ~2 vertical) from solid floor / platform / slope
      if (grounded && !submerged) {
        const hasHeadroom = y - 1 >= 0 && isPassable(x, y - 1);
        for (let dy = -2; dy <= 5; dy++) {
          if (dy < 0 && !hasHeadroom) continue;
          const minAbsDx = 5; // shorter jumps already covered above
          const maxAbsDx = dy === -2 ? 5 : dy === -1 ? 6 : 7 + Math.min(2, Math.floor(dy / 3));
          for (const dir of [-1, 1]) {
            // Must have open launch space in pounce direction
            if (!isPassable(x + dir, y)) continue;
            for (let adx = minAbsDx; adx <= maxAbsDx; adx++) {
              const tx = x + dir * adx;
              const ty = y + dy;
              if (!inBounds(tx, ty)) continue;
              const tIdx = idxOf(tx, ty);
              if (!isNode(tIdx)) continue;
              if (hasClearJumpArc(x, y, tx, ty)) {
                addEdge(idx, tIdx);
              }
            }
          }
        }
      }

      // G. Wall-jump shaft climbing (vertical shafts between 2 walls spaced 2..6 tiles apart)
      if (shaft && !submerged) {
        const wl = shaftWallL[idx];
        const wr = shaftWallR[idx];
        // Climb upward 1..2 rows inside the shaft
        for (let dy = -2; dy <= -1; dy++) {
          const ny = y + dy;
          if (ny < 0) continue;
          for (let nx = wl + 1; nx < wr; nx++) {
            const nIdx = idxOf(nx, ny);
            if (!isNode(nIdx)) continue;
            if (isArcClear(x, y, nx, ny, 0)) {
              addEdge(idx, nIdx);
            }
          }
        }
        // Slide / drop down inside shaft
        if (y + 1 < h && isPassable(x, y + 1)) {
          addFallTransitions(idx, x, y + 1);
        }
        // Wall-kick / mantle out of shaft onto top ledges or nearby anchors
        for (let dy = -3; dy <= 1; dy++) {
          const maxDx = dy <= -2 ? 3 : 4;
          for (let dx = -maxDx; dx <= maxDx; dx++) {
            if (dx === 0 && dy === 0) continue;
            const tx = x + dx;
            const ty = y + dy;
            if (!inBounds(tx, ty)) continue;
            const tIdx = idxOf(tx, ty);
            if (isStandable[tIdx] !== 1) continue;
            if (hasClearJumpArc(x, y, tx, ty)) {
              addEdge(idx, tIdx);
            }
          }
        }
      }
    }
  }

  // BFS helper returning Int32Array of distances (-1 = unvisited)
  function runBfs(seedIndices, graph) {
    const dist = new Int32Array(totalCells).fill(-1);
    const queue = new Int32Array(totalCells);
    let head = 0;
    let tail = 0;
    for (const s of seedIndices) {
      if (s >= 0 && s < totalCells && dist[s] === -1) {
        dist[s] = 0;
        queue[tail++] = s;
      }
    }
    while (head < tail) {
      const cur = queue[head++];
      const nextDist = dist[cur] + 1;
      const neighbors = graph[cur];
      if (!neighbors) continue;
      for (let i = 0; i < neighbors.length; i++) {
        const nb = neighbors[i];
        if (dist[nb] === -1) {
          dist[nb] = nextDist;
          queue[tail++] = nb;
        }
      }
    }
    return dist;
  }

  // 4. Determine hub seeds & run forward + reverse reachability
  let hubSeedIndices = entrances.map((e) => e.mouthIdx);
  let usedFallbackSeed = false;
  let fallbackSeedCoord = null;

  if (hubSeedIndices.length === 0) {
    usedFallbackSeed = true;
    addIssue(
      'info',
      'NO_ENTRANCES',
      Math.floor((xMin + xMax) / 2),
      Math.floor((yMin + yMax) / 2),
      'Room has no valid room entrances yet; playability analyzed from largest walkable component',
      'Add at least one valid room exit shortcut (Exit) before deploying to a region or arena.'
    );

    // Find largest connected standable component (undirected on adj)
    const visited = new Uint8Array(totalCells);
    let bestComp = [];
    for (let i = 0; i < totalCells; i++) {
      if (isStandable[i] !== 1 || visited[i]) continue;
      const comp = [];
      const q = [i];
      visited[i] = 1;
      while (q.length > 0) {
        const cur = q.pop();
        if (isStandable[cur] === 1) comp.push(cur);
        const outNb = adj[cur];
        if (outNb) {
          for (const nb of outNb) {
            if (!visited[nb]) {
              visited[nb] = 1;
              q.push(nb);
            }
          }
        }
        const inNb = revAdj[cur];
        if (inNb) {
          for (const nb of inNb) {
            if (!visited[nb]) {
              visited[nb] = 1;
              q.push(nb);
            }
          }
        }
      }
      if (comp.length > bestComp.length) bestComp = comp;
    }

    if (bestComp.length > 0) {
      // Pick the grounded cell in bestComp belonging to the largest mutually-reachable core
      // (avoids accidentally seeding on a high roof you can drop from but not climb back onto)
      const grounded = bestComp.filter((c) => isFloorStandable[c] === 1);
      const pool = grounded.length > 0 ? grounded : bestComp;
      // Sample up to 8 evenly-spaced candidates (biased toward lower/main floor rows too)
      pool.sort((a, b) => Math.floor(b / w) - Math.floor(a / w) || (a % w) - (b % w));
      const candidates = [];
      const sampleCount = Math.min(8, pool.length);
      for (let s = 0; s < sampleCount; s++) {
        candidates.push(pool[Math.floor((s * (pool.length - 1)) / Math.max(1, sampleCount - 1))]);
      }

      let bestPick = candidates[0];
      let bestMutual = -1;
      for (const cand of candidates) {
        const fDist = runBfs([cand], adj);
        const rDist = runBfs([cand], revAdj);
        let mutual = 0;
        for (const cellIdx of bestComp) {
          if (fDist[cellIdx] >= 0 && rDist[cellIdx] >= 0) mutual++;
        }
        if (mutual > bestMutual) {
          bestMutual = mutual;
          bestPick = cand;
        }
      }

      hubSeedIndices = [bestPick];
      fallbackSeedCoord = [bestPick % w, Math.floor(bestPick / w)];
    }
  }

  // Per-entrance BFS for pairwise reachability
  const perEntranceDist = entrances.map((e) => runBfs([e.mouthIdx], adj));
  const reachabilityPairs = [];

  for (let i = 0; i < entrances.length; i++) {
    for (let j = 0; j < entrances.length; j++) {
      if (i === j) continue;
      const d = perEntranceDist[i][entrances[j].mouthIdx];
      reachabilityPairs.push({
        fromId: entrances[i].id,
        toId: entrances[j].id,
        fromPos: entrances[i].mouthPos,
        toPos: entrances[j].mouthPos,
        reachable: d >= 0,
        steps: d >= 0 ? d : null,
      });
    }
  }

  // Forward reachability from primary hub (if multiple entrances, check mutual reachability)
  const forwardDist = runBfs(hubSeedIndices, adj);
  // Reverse reachability: can Slugcat return from (x, y) to AT LEAST ONE hub exit?
  const reverseDist = runBfs(hubSeedIndices, revAdj);

  // Check entrance-to-entrance connectivity
  const entranceReports = entrances.map((e, i) => {
    const canReachOthers = entrances.length <= 1
      ? true
      : entrances.every((other, j) => i === j || perEntranceDist[i][other.mouthIdx] >= 0);
    const reachableFromOthers = entrances.length <= 1
      ? true
      : entrances.some((other, j) => i !== j && perEntranceDist[j][e.mouthIdx] >= 0);

    return {
      id: e.id,
      kind: e.kind,
      entrancePos: e.entrancePos,
      mouthPos: e.mouthPos,
      endpoint: e.endpoint,
      reachableFromOthers,
      canReachAllExits: canReachOthers,
    };
  });

  if (entrances.length > 1) {
    // Check which entrances cannot reach all other entrances or cannot be reached
    const reportedEntrances = new Set();
    for (let i = 0; i < entrances.length; i++) {
      const e = entrances[i];
      const unreachableTargets = [];
      for (let j = 0; j < entrances.length; j++) {
        if (i === j) continue;
        if (perEntranceDist[i][entrances[j].mouthIdx] < 0) {
          unreachableTargets.push(entrances[j].id);
        }
      }
      if (unreachableTargets.length > 0 && !reportedEntrances.has(e.id)) {
        reportedEntrances.add(e.id);
        addIssue(
          'error',
          'UNREACHABLE_ENTRANCE',
          e.mouthPos[0],
          e.mouthPos[1],
          `Entrance #${e.id} at (${e.mouthPos[0]}, ${e.mouthPos[1]}) cannot traverse to entrance(s) [${unreachableTargets.join(', ')}]`,
          `Add connecting ledges, poles, wall-jump shafts, or an internal shortcut linking entrance #${e.id} to the main route.`,
          { entranceId: e.id, unreachableTargets }
        );
      }
    }
  }

  // Also check internal shortcut mouths for reachability
  for (const trace of nodeReport.traces) {
    if (!trace.valid || trace.kind !== 'InternalShortcut') continue;
    const info = mouthByEntranceKey.get(`${trace.start[0]},${trace.start[1]}`);
    if (!info) continue;
    const mIdx = idxOf(info.mouth[0], info.mouth[1]);
    if (forwardDist[mIdx] < 0) {
      addIssue(
        'warning',
        'BLOCKED_SHORTCUT',
        info.mouth[0],
        info.mouth[1],
        `Internal shortcut mouth at (${info.mouth[0]}, ${info.mouth[1]}) is unreachable from room entrances`,
        `Connect (${info.mouth[0]}, ${info.mouth[1]}) to the main playable traversal network.`,
        { entrance: trace.start, kind: trace.kind }
      );
    }
  }

  // 5. Build classification grid:
  //    0 = unwalkable/solid/mid-air, 1 = reachable & escapable, 2 = unreachable standable, 3 = softlock pit
  const rawGrid = new Uint8Array(totalCells);
  let reachableStandable = 0;
  let unreachableStandable = 0;
  let softlockCount = 0;
  const reachableList = includeCells ? [] : null;
  let rx1 = w, ry1 = h, rx2 = -1, ry2 = -1;

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const idx = idxOf(x, y);
      if (isStandable[idx] !== 1) {
        rawGrid[idx] = PLAYTEST_CELL.UNWALKABLE;
        continue;
      }

      const fwd = forwardDist[idx] >= 0;
      const rev = reverseDist[idx] >= 0;

      if (fwd && rev) {
        rawGrid[idx] = PLAYTEST_CELL.REACHABLE;
        reachableStandable++;
        if (x < rx1) rx1 = x;
        if (y < ry1) ry1 = y;
        if (x > rx2) rx2 = x;
        if (y > ry2) ry2 = y;
        if (reachableList) reachableList.push([x, y]);
      } else if (fwd && !rev) {
        rawGrid[idx] = PLAYTEST_CELL.SOFTLOCK_PIT;
        softlockCount++;
        reachableStandable++; // reachable to enter, trapped inside
      } else {
        rawGrid[idx] = PLAYTEST_CELL.UNREACHABLE_STANDABLE;
        unreachableStandable++;
      }
    }
  }

  // Helper: group cells matching targetState into 8-connected components
  function groupComponents(targetState) {
    const seen = new Uint8Array(totalCells);
    const comps = [];
    for (let y = yMin; y <= yMax; y++) {
      for (let x = xMin; x <= xMax; x++) {
        const startIdx = idxOf(x, y);
        if (rawGrid[startIdx] !== targetState || seen[startIdx]) continue;
        const cells = [];
        const q = [startIdx];
        seen[startIdx] = 1;
        let bx1 = x, by1 = y, bx2 = x, by2 = y;
        let lowestX = x, lowestY = y;
        while (q.length > 0) {
          const cur = q.pop();
          const cx = cur % w;
          const cy = Math.floor(cur / w);
          cells.push([cx, cy]);
          if (cx < bx1) bx1 = cx;
          if (cy < by1) by1 = cy;
          if (cx > bx2) bx2 = cx;
          if (cy > by2) by2 = cy;
          if (cy > lowestY || (cy === lowestY && cx < lowestX)) {
            lowestX = cx;
            lowestY = cy;
          }
          for (const [dx, dy] of EIGHT_DIRS) {
            const nx = cx + dx;
            const ny = cy + dy;
            if (!inBounds(nx, ny)) continue;
            const nIdx = idxOf(nx, ny);
            if (!seen[nIdx] && rawGrid[nIdx] === targetState) {
              seen[nIdx] = 1;
              q.push(nIdx);
            }
          }
        }
        comps.push({
          cells,
          count: cells.length,
          bounds: { x1: bx1, y1: by1, x2: bx2, y2: by2 },
          anchor: [lowestX, lowestY],
        });
      }
    }
    comps.sort((a, b) => b.count - a.count);
    return comps;
  }

  // 6. Report SOFTLOCK_PIT components
  const softlockPits = groupComponents(PLAYTEST_CELL.SOFTLOCK_PIT);
  for (const pit of softlockPits) {
    // Only flag genuine traps (if grounded or >= 2 cells, or any deep pit)
    const hasGrounded = pit.cells.some(([cx, cy]) => isFloorStandable[idxOf(cx, cy)] === 1 || isSubmerged(cx, cy));
    if (!hasGrounded && pit.count < 2) continue;
    addIssue(
      'error',
      'SOFTLOCK_PIT',
      pit.anchor[0],
      pit.anchor[1],
      `Softlock pit of ${pit.count} cell(s) at (${pit.bounds.x1},${pit.bounds.y1})-(${pit.bounds.x2},${pit.bounds.y2}): Slugcat can enter but cannot return to any exit`,
      `Add a vertical pole, climbable wall-jump shaft (2..6 tiles wide), step ledges, or an internal shortcut pipe exiting near (${pit.anchor[0]}, ${pit.anchor[1]}).`,
      { cellCount: pit.count, bounds: pit.bounds }
    );
  }

  // 7. Report DISCONNECTED_ZONE components
  const disconnectedZones = groupComponents(PLAYTEST_CELL.UNREACHABLE_STANDABLE);
  for (const zone of disconnectedZones) {
    // Ignore tiny 1-2 cell decorative ceiling ledges right at the top roof border unless they contain objects/items
    const hasImportantObj = zone.cells.some(([cx, cy]) => {
      const objs = l1[cx][cy].objects;
      return (
        objs.has(OBJECT_TYPE.ROCK) ||
        objs.has(OBJECT_TYPE.SPEAR) ||
        objs.has(OBJECT_TYPE.HIVE) ||
        objs.has(OBJECT_TYPE.CREATURE_DEN) ||
        objs.has(OBJECT_TYPE.SCAVENGER_HOLE) ||
        objs.has(OBJECT_TYPE.ENTRANCE)
      );
    });
    const isTopRoofNook = zone.bounds.y2 <= yMin + 3 && zone.count <= 3 && !hasImportantObj;
    if (isTopRoofNook || (zone.count <= 2 && !hasImportantObj)) continue;

    const mid = zone.cells[Math.floor(zone.cells.length / 2)];
    const sev = zone.count >= 5 || hasImportantObj ? 'warning' : 'info';
    addIssue(
      sev,
      'DISCONNECTED_ZONE',
      mid[0],
      mid[1],
      `Unreachable standable zone (${zone.count} cells) at (${zone.bounds.x1},${zone.bounds.y1})-(${zone.bounds.x2},${zone.bounds.y2})`,
      `Add a pole, platform stepping stone, or shortcut to connect (${mid[0]}, ${mid[1]}) to the main area, or fill solid if unintended.`,
      { cellCount: zone.count, bounds: zone.bounds, hasImportantObj }
    );
  }

  // 8. Detect cramped 1-tile vertical squeeze runs & head-bonk gaps (TIGHT_GAP)
  const tightVisited = new Uint8Array(totalCells);
  for (let y = yMin + 1; y <= yMax - 1; y++) {
    let runStart = -1;
    for (let x = xMin; x <= xMax + 1; x++) {
      const isTightCell =
        x <= xMax &&
        rawGrid[idxOf(x, y)] === PLAYTEST_CELL.REACHABLE &&
        isFloorStandable[idxOf(x, y)] === 1 &&
        isHardSolid(x, y - 1) &&
        isHardSolid(x, y + 1) &&
        !isSubmerged(x, y) &&
        !mouthSet.has(idxOf(x, y));

      if (isTightCell) {
        if (runStart === -1) runStart = x;
      } else {
        if (runStart !== -1) {
          const runLen = x - runStart;
          if (runLen >= 4) {
            const midX = Math.floor((runStart + x - 1) / 2);
            if (!tightVisited[idxOf(midX, y)]) {
              tightVisited[idxOf(midX, y)] = 1;
              addIssue(
                runLen >= 8 ? 'warning' : 'info',
                'TIGHT_GAP',
                midX,
                y,
                `Cramped 1-tile-high crawl tunnel (${runLen} tiles long) at (${runStart},${y})-(${x - 1},${y})`,
                `Carve 1 extra ceiling tile along (${runStart},${y - 1})-(${x - 1},${y - 1}) unless a tight crawl vent is intentional.`,
                { length: runLen, x1: runStart, x2: x - 1 }
              );
            }
          }
          runStart = -1;
        }
      }
    }
  }

  // Head-bonk check right above ledge takeoff tiles facing a >= 3-tile chasm
  let headBonkCount = 0;
  for (let y = yMin + 1; y <= yMax - 2; y++) {
    for (let x = xMin + 1; x <= xMax - 1; x++) {
      const idx = idxOf(x, y);
      if (rawGrid[idx] !== PLAYTEST_CELL.REACHABLE || isFloorStandable[idx] !== 1 || isSubmerged(x, y)) continue;
      if (!isHardSolid(x, y - 1)) continue; // has headroom
      for (const dx of [-1, 1]) {
        const nx = x + dx;
        if (!inPlayable(nx, y) || !isPassable(nx, y) || isHardSolid(nx, y + 1) || l1[nx][y + 1].geo === GEO_TYPE.PLATFORM) continue;
        // Count gap width
        let gapW = 0;
        let gx = nx;
        while (gapW < 6 && inPlayable(gx, y) && isPassable(gx, y) && !isFloorSupportGeo(l1[gx][y + 1].geo)) {
          gapW++;
          gx += dx;
        }
        // If there is another ledge across a 3..5 tile gap, low ceiling blocks standing jump!
        if (gapW >= 3 && gapW <= 5 && inPlayable(gx, y) && isPassable(gx, y) && isFloorSupportGeo(l1[gx][y + 1].geo)) {
          if (headBonkCount < 4) {
            headBonkCount++;
            addIssue(
              'info',
              'TIGHT_GAP',
              x,
              y,
              `Low ceiling at (${x}, ${y - 1}) blocks jump takeoff across ${gapW}-tile gap toward (${gx}, ${y})`,
              `Raise ceiling at (${x}, ${y - 1}) by 1-2 tiles or add a horizontal pole across the gap.`,
              { kind: 'head_bonk', gapWidth: gapW }
            );
          }
        }
      }
    }
  }

  // 9. Detect dead-end arena traps (deep enclosed pockets >= 7 tiles with 1 exit and no bypass pole/shortcut)
  const deadEndReported = new Set();
  for (let y = yMin + 1; y <= yMax - 1; y++) {
    for (let x = xMin + 1; x <= xMax - 1; x++) {
      const idx = idxOf(x, y);
      if (rawGrid[idx] !== PLAYTEST_CELL.REACHABLE || isFloorStandable[idx] !== 1 || isSubmerged(x, y)) continue;
      // Check if (x, y) is a dead-end corner against a solid wall on left OR right
      for (const backDir of [-1, 1]) {
        const wallX = x + backDir;
        if (!isHardSolid(wallX, y)) continue;
        const openDir = -backDir;
        // Walk outward along openDir while enclosed above (solid within 3 tiles up) and solid floor below,
        // with no shortcut mouth and no vertical escape pole/opening
        let depth = 0;
        let hasBypass = false;
        let cx = x;
        while (depth < 16 && inPlayable(cx, y) && isPassable(cx, y)) {
          const cIdx = idxOf(cx, y);
          if (mouthSet.has(cIdx) || hasVBeam(cx, y)) {
            hasBypass = true;
            break;
          }
          // Check if ceiling opens up (>= 4 air tiles above) or floor drops open (platform/air below)
          let ceilDist = 0;
          while (ceilDist < 4 && y - 1 - ceilDist >= 0 && isPassable(cx, y - 1 - ceilDist)) {
            if (hasVBeam(cx, y - 1 - ceilDist)) {
              hasBypass = true;
              break;
            }
            ceilDist++;
          }
          if (hasBypass || ceilDist >= 4) break;
          if (!isHardSolid(cx, y + 1)) break;
          depth++;
          cx += openDir;
        }
        if (!hasBypass && depth >= 7) {
          const key = `${x},${y}`;
          if (!deadEndReported.has(key)) {
            deadEndReported.add(key);
            addIssue(
              'warning',
              'DEAD_END_TRAP',
              x,
              y,
              `Deep dead-end pocket (${depth} tiles deep) terminating at (${x}, ${y}) with no bypass pole or shortcut`,
              `Add a vertical escape pole, ceiling breach, or internal shortcut near (${x}, ${y}) to prevent corner traps.`,
              { depth, direction: openDir > 0 ? 'opens_right' : 'opens_left' }
            );
          }
        }
      }
    }
  }

  // 10. Compute score (0..100)
  const errorIssues = issues.filter((i) => i.severity === 'error');
  const warningIssues = issues.filter((i) => i.severity === 'warning');
  const infoIssues = issues.filter((i) => i.severity === 'info');

  let penalty = 0;
  const countByCode = (code, sev = null) =>
    issues.filter((i) => i.code === code && (!sev || i.severity === sev)).length;

  penalty += Math.min(60, countByCode('UNREACHABLE_ENTRANCE') * 25);
  penalty += Math.min(45, countByCode('BLOCKED_SHORTCUT', 'error') * 15);
  penalty += Math.min(12, countByCode('BLOCKED_SHORTCUT', 'warning') * 6);
  penalty += Math.min(54, countByCode('SOFTLOCK_PIT') * 18);
  penalty += Math.min(20, countByCode('DISCONNECTED_ZONE', 'warning') * 5);
  penalty += Math.min(12, countByCode('DEAD_END_TRAP') * 4);
  penalty += Math.min(8, countByCode('TIGHT_GAP', 'warning') * 2);

  const reachabilityPercent = standableCount > 0
    ? Number((((reachableStandable - softlockCount) * 100) / standableCount).toFixed(1))
    : 0;

  if (standableCount === 0) {
    penalty = 100;
  } else if (reachabilityPercent < 80) {
    penalty += Math.round(((80 - reachabilityPercent) / 80) * 15);
  }

  const score = Math.max(0, Math.min(100, Math.round(100 - penalty)));
  const grade = score >= 90 ? 'A' : score >= 75 ? 'B' : score >= 60 ? 'C' : score >= 40 ? 'D' : 'F';

  // Encode compact row-major grid strings for JSON/mockup/workbench consumption
  let grid = null;
  if (includeGrid) {
    const rows = new Array(h);
    for (let y = 0; y < h; y++) {
      let row = '';
      const rowOff = y * w;
      for (let x = 0; x < w; x++) {
        row += String(rawGrid[rowOff + x]);
      }
      rows[y] = row;
    }
    grid = {
      width: w,
      height: h,
      encoding: '0=solid/unwalkable, 1=reachable, 2=unreachable_standable, 3=softlock_pit',
      rows,
    };
  }

  const reachableEntranceCount = entranceReports.filter((e) => e.reachableFromOthers && e.canReachAllExits).length;
  const summaryParts = [
    `Score ${score}/100 (${grade})`,
    `${reachabilityPercent}% standable reachable (${reachableStandable - softlockCount}/${standableCount})`,
    entrances.length > 0
      ? `${reachableEntranceCount}/${entrances.length} exits connected`
      : '0 exits (fallback hub)',
  ];
  if (softlockPits.length > 0) summaryParts.push(`${softlockPits.length} softlock pit(s)`);
  if (errorIssues.length > 0) summaryParts.push(`${errorIssues.length} error(s)`);
  if (warningIssues.length > 0) summaryParts.push(`${warningIssues.length} warning(s)`);

  return {
    score,
    grade,
    summary: summaryParts.join(' | '),
    stats: {
      width: w,
      height: h,
      playableCells,
      standableCells: standableCount,
      reachableCells: reachableStandable - softlockCount,
      unreachableStandableCells: unreachableStandable,
      softlockCells: softlockCount,
      reachabilityPercent,
      entranceCount: entrances.length,
      reachableEntranceCount,
      internalShortcutCount,
      usedFallbackSeed,
      fallbackSeedCoord,
      errorCount: errorIssues.length,
      warningCount: warningIssues.length,
      infoCount: infoIssues.length,
    },
    entrances: entranceReports,
    reachableCells: {
      count: reachableStandable - softlockCount,
      totalStandable: standableCount,
      percent: reachabilityPercent,
      bounds: rx2 >= rx1 ? { x1: rx1, y1: ry1, x2: rx2, y2: ry2 } : null,
      ...(includeCells ? { cells: reachableList } : {}),
    },
    reachabilityPairs,
    issues,
    ...(includeGrid ? { grid } : {}),
    ...(includeUint8Grid ? { rawGrid } : {}),
  };
}
