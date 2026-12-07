/**
 * Exact Rain World / Rained shortcut tracer and room node indexer.
 * Ported from Rained/LevelData/LevelNodeData.cs for 1:1 parity with Rain World node indices.
 */
import { GEO_TYPE, OBJECT_TYPE, SHORTCUT_OBJECTS } from './constants.js';

const FOUR_DIRS = [
  [-1, 0],
  [0, -1],
  [1, 0],
  [0, 1],
];

function isShortcutCell(cell) {
  if (!cell) return false;
  if (cell.geo === GEO_TYPE.SHORTCUT_ENTRANCE) return true;
  for (const obj of cell.objects) {
    if (SHORTCUT_OBJECTS.has(obj)) return true;
  }
  return false;
}

function hasShortcutObj(cell) {
  if (!cell) return false;
  for (const obj of cell.objects) {
    if (SHORTCUT_OBJECTS.has(obj)) return true;
  }
  return false;
}

function getBorderCell(level, x, y) {
  if (!level.isInBorder(x, y)) return { geo: GEO_TYPE.AIR, objects: new Set() };
  return level.layers[0][x][y];
}

/**
 * Checks whether (x, y) on layer 1 is a valid Rain World shortcut entrance.
 * Returns { valid, reason?, openDir?: [dx, dy], pipeDir?: [dx, dy] }.
 */
export function validateShortcutEntrance(level, x, y) {
  if (!level.isInBounds(x, y)) return { valid: false, reason: 'Out of bounds' };
  if (!level.isInBorder(x, y)) return { valid: false, reason: 'Outside level playable border' };
  const center = level.layers[0][x][y];
  if (center.geo !== GEO_TYPE.SHORTCUT_ENTRANCE) {
    return { valid: false, reason: 'Cell is not ShortcutEntrance' };
  }

  // All 4 diagonals must be Solid
  const diags = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
  for (const [dx, dy] of diags) {
    if (getBorderCell(level, x + dx, y + dy).geo !== GEO_TYPE.SOLID) {
      return { valid: false, reason: `Diagonal (${x + dx},${y + dy}) around shortcut entrance must be solid` };
    }
  }

  // Exactly 3 of 4 cardinal neighbors must be Solid; the 4th must be Air or Platform
  let solidCount = 0;
  let openDir = null;
  for (const [dx, dy] of FOUR_DIRS) {
    const n = getBorderCell(level, x + dx, y + dy);
    if (n.geo === GEO_TYPE.SOLID) {
      solidCount++;
    } else {
      openDir = [dx, dy];
    }
  }

  if (solidCount !== 3 || !openDir) {
    return { valid: false, reason: `Shortcut entrance must have exactly 3 solid cardinal neighbors (found ${solidCount})` };
  }

  const openCell = getBorderCell(level, x + openDir[0], y + openDir[1]);
  if (openCell.geo !== GEO_TYPE.AIR && openCell.geo !== GEO_TYPE.PLATFORM) {
    return { valid: false, reason: `Shortcut entrance opening must be Air or Platform` };
  }

  const pipeDir = [-openDir[0], -openDir[1]];
  const pipeStart = getBorderCell(level, x + pipeDir[0], y + pipeDir[1]);
  if (!isShortcutCell(pipeStart)) {
    return { valid: false, reason: `Missing shortcut dot or endpoint behind shortcut entrance at (${x + pipeDir[0]},${y + pipeDir[1]})` };
  }

  // Check there are not conflicting shortcut objects on non-pipe cardinal neighbors
  let adjShortcutObjs = 0;
  for (const [dx, dy] of FOUR_DIRS) {
    if (hasShortcutObj(getBorderCell(level, x + dx, y + dy))) adjShortcutObjs++;
  }
  if (adjShortcutObjs > 1) {
    return { valid: false, reason: `Ambiguous shortcut entrance: ${adjShortcutObjs} adjacent shortcut objects` };
  }

  return { valid: true, openDir, pipeDir };
}

function nextShortcutPos(level, state) {
  const dx = state.x - state.lastX;
  const dy = state.y - state.lastY;

  if ((dx !== 0 || dy !== 0) && isShortcutCell(getBorderCell(level, state.x + dx, state.y + dy))) {
    state.x += dx;
    state.y += dy;
    return 'straight';
  }

  for (const [cdx, cdy] of FOUR_DIRS) {
    if (!(cdx === -dx && cdy === -dy) && isShortcutCell(getBorderCell(level, state.x + cdx, state.y + cdy))) {
      state.x += cdx;
      state.y += cdy;
      return 'curve';
    }
  }

  return 'none';
}

/**
 * Traces a shortcut starting from a ShortcutEntrance cell (x, y).
 */
export function traceShortcut(level, startX, startY) {
  const check = validateShortcutEntrance(level, startX, startY);
  if (!check.valid) {
    return { start: [startX, startY], valid: false, reason: check.reason, path: [[startX, startY]], endpoint: null, kind: 'invalid' };
  }

  const state = { x: startX, y: startY, lastX: startX, lastY: startY };
  const path = [[startX, startY]];
  const visitedCurves = new Set();
  let steps = 0;

  while (steps < 1000) {
    steps++;
    const oldX = state.x;
    const oldY = state.y;
    const cont = nextShortcutPos(level, state);
    if (cont === 'none') {
      return { start: [startX, startY], valid: false, reason: 'Shortcut path ends without a valid endpoint', path, endpoint: [oldX, oldY], kind: 'dead_end' };
    }
    if (cont === 'curve') {
      const key = `${oldX},${oldY}`;
      if (visitedCurves.has(key)) {
        return { start: [startX, startY], valid: false, reason: 'Shortcut path contains an infinite loop', path, endpoint: null, kind: 'loop' };
      }
      visitedCurves.add(key);
    }

    state.lastX = oldX;
    state.lastY = oldY;
    path.push([state.x, state.y]);

    const cell = level.layers[0][state.x][state.y];
    if (cell.objects.has(OBJECT_TYPE.ENTRANCE)) {
      return { start: [startX, startY], valid: true, path, endpoint: [state.x, state.y], kind: 'Exit' };
    }
    if (cell.objects.has(OBJECT_TYPE.CREATURE_DEN)) {
      return { start: [startX, startY], valid: true, path, endpoint: [state.x, state.y], kind: 'Den' };
    }
    if (cell.objects.has(OBJECT_TYPE.SCAVENGER_HOLE)) {
      return { start: [startX, startY], valid: true, path, endpoint: [state.x, state.y], kind: 'RegionTransportation' };
    }
    if (cell.objects.has(OBJECT_TYPE.WHACK_A_MOLE_HOLE)) {
      return { start: [startX, startY], valid: true, path, endpoint: [state.x, state.y], kind: 'WhackAMole' };
    }
    if (cell.geo === GEO_TYPE.SHORTCUT_ENTRANCE && (state.x !== startX || state.y !== startY)) {
      return { start: [startX, startY], valid: true, path, endpoint: [state.x, state.y], kind: 'InternalShortcut' };
    }
  }

  return { start: [startX, startY], valid: false, reason: 'Shortcut path exceeded 1000 steps', path, endpoint: null, kind: 'too_long' };
}

function isHiveCell(level, x, y) {
  if (!level.isInBorder(x, y)) return false;
  const cell = level.layers[0][x][y];
  const belowY = Math.min(level.height - level.bufferTiles.bot - 1, Math.max(level.bufferTiles.top, y + 1));
  const below = level.layers[0][x][belowY];
  return cell.objects.has(OBJECT_TYPE.HIVE) && cell.geo === GEO_TYPE.AIR && below.geo === GEO_TYPE.SOLID;
}

/**
 * Computes Rain World room nodes with exact Rain World / Rained node IDs,
 * plus full trace diagnostics for every ShortcutEntrance in the room.
 */
export function computeRoomNodes(level) {
  const traces = [];
  const shortcutNodes = [];
  const hives = [];
  const garbageHoles = [];

  for (let y = 0; y < level.height; y++) {
    for (let x = 0; x < level.width; x++) {
      const cell = level.layers[0][x][y];

      if (cell.geo === GEO_TYPE.SHORTCUT_ENTRANCE) {
        const trace = traceShortcut(level, x, y);
        traces.push(trace);
        if (trace.valid && (trace.kind === 'Exit' || trace.kind === 'Den' || trace.kind === 'RegionTransportation')) {
          shortcutNodes.push({
            type: trace.kind,
            pos: trace.endpoint,
            entrancePos: [x, y],
          });
        }
      }

      if (level.isInBorder(x, y)) {
        if (cell.objects.has(OBJECT_TYPE.GARBAGE_WORM)) {
          garbageHoles.push([x, y]);
        }
        if (isHiveCell(level, x, y) && !isHiveCell(level, x - 1, y)) {
          hives.push([x, y]);
        }
      }
    }
  }

  // Sort shortcuts by endpoint position (row-major: y * width + x), matching LevelNodeData.cs
  shortcutNodes.sort((a, b) => (a.pos[1] * level.width + a.pos[0]) - (b.pos[1] * level.width + b.pos[0]));

  const nodes = [];

  for (const n of shortcutNodes) if (n.type === 'Exit') nodes.push({ ...n });
  for (const n of shortcutNodes) if (n.type === 'Den') nodes.push({ ...n });
  for (const n of shortcutNodes) if (n.type === 'RegionTransportation') nodes.push({ ...n });

  // Side exits (left and right playable borders)
  const bL = level.bufferTiles.left;
  const bR = level.width - level.bufferTiles.right - 1;
  const bT = level.bufferTiles.top;
  const bB = level.height - level.bufferTiles.bot - 1;

  if (bL <= bR && bT <= bB) {
    for (const sideX of [bL, bR]) {
      let lastSolid = true;
      for (let y = bT; y <= bB; y++) {
        const solid = level.layers[0][sideX][y].geo === GEO_TYPE.SOLID;
        if (solid !== lastSolid && !solid) {
          nodes.push({ type: 'SideExit', pos: [sideX, y] });
        }
        lastSolid = solid;
      }
    }

    // Sky exits (top border)
    {
      let lastSolid = true;
      for (let x = bL; x <= bR; x++) {
        const solid = level.layers[0][x][bT].geo === GEO_TYPE.SOLID;
        if (solid !== lastSolid && !solid) {
          nodes.push({ type: 'SkyExit', pos: [x, bT] });
        }
        lastSolid = solid;
      }
    }

    // Sea exits (bottom border if water enabled)
    if (level.hasWater) {
      let lastSolid = true;
      for (let x = bL; x <= bR; x++) {
        const solid = level.layers[0][x][bB].geo === GEO_TYPE.SOLID;
        if (solid !== lastSolid && !solid) {
          nodes.push({ type: 'SeaExit', pos: [x, bB] });
        }
        lastSolid = solid;
      }
    }
  }

  for (const pos of hives) nodes.push({ type: 'BatHive', pos });
  for (const pos of garbageHoles) nodes.push({ type: 'GarbageHoles', pos });

  // Assign Rain World node IDs (GarbageHoles do not increment nodeId)
  let nextId = 0;
  for (const node of nodes) {
    node.id = nextId;
    if (node.type !== 'GarbageHoles') nextId++;
  }

  return {
    nodes,
    exits: nodes.filter((n) => n.type === 'Exit'),
    dens: nodes.filter((n) => n.type === 'Den'),
    scavHoles: nodes.filter((n) => n.type === 'RegionTransportation'),
    traces,
  };
}
