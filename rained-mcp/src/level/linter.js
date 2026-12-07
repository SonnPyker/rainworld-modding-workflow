import fs from 'node:fs';
import path from 'node:path';
import { CAMERA_SIZE, GEO_TYPE, LAYER_COUNT, OBJECT_TYPE } from './constants.js';
import { computeRoomNodes } from './nodes.js';

/**
 * Validates a Rained Level for Rained v2.5.1, Drizzle rendering, and Rain World gameplay compliance.
 * Optionally cross-checks room exit and den counts against a parsed world_XX.txt file.
 */
export function lintLevel(level, { filePath = null, catalog = null, world = null, roomName = null } = {}) {
  const issues = [];
  const add = (severity, code, message, location = null) => {
    issues.push({ severity, code, message, ...(location ? { location } : {}) });
  };

  // 1. Dimensions & borders
  if (level.width < 10 || level.height < 10) {
    add('warning', 'SMALL_ROOM', `Room dimensions ${level.width}x${level.height} are unusually small`);
  }
  const playW = level.width - level.bufferTiles.left - level.bufferTiles.right;
  const playH = level.height - level.bufferTiles.top - level.bufferTiles.bot;
  if (playW <= 0 || playH <= 0) {
    add('error', 'INVALID_BORDER', `Playable area inside borders is non-positive (${playW}x${playH})`);
  }

  // 2. Lightmap PNG check (Drizzle ConsoleRender requires sibling .png for .txt files!)
  if (filePath && path.extname(filePath).toLowerCase() === '.txt') {
    const pngPath = path.join(path.dirname(filePath), `${path.basename(filePath, '.txt')}.png`);
    if (!fs.existsSync(pngPath)) {
      add('error', 'MISSING_LIGHTMAP', `Missing companion lightmap '${path.basename(pngPath)}' required by Drizzle --render`);
    }
  }

  // 3. Cameras
  if (level.cameras.length === 0) {
    add('error', 'NO_CAMERAS', 'Room has no cameras; Drizzle cannot render any screens');
  } else {
    level.cameras.forEach((cam, idx) => {
      if (cam.x + CAMERA_SIZE.width <= 0 || cam.y + CAMERA_SIZE.height <= 0 || cam.x >= level.width || cam.y >= level.height) {
        add('error', 'CAMERA_OUT_OF_BOUNDS', `Camera #${idx} at (${cam.x}, ${cam.y}) lies completely outside level bounds`, { camera: idx });
      } else if (cam.x < -10 || cam.y < -10 || cam.x + CAMERA_SIZE.width > level.width + 10 || cam.y + CAMERA_SIZE.height > level.height + 10) {
        add('warning', 'CAMERA_OVERFLOW', `Camera #${idx} at (${cam.x}, ${cam.y}) extends far past level bounds (${level.width}x${level.height})`, { camera: idx });
      }
    });
  }

  // 4. Water bounds
  if (level.hasWater && (level.waterLevel < 0 || level.waterLevel > level.height)) {
    add('warning', 'WATER_OUT_OF_RANGE', `Water level ${level.waterLevel} is outside [0, ${level.height}]`);
  }

  // 5. Shortcuts & nodes
  const nodeReport = computeRoomNodes(level);
  const reachedEndpoints = new Set();

  for (const trace of nodeReport.traces) {
    if (!trace.valid) {
      add('error', 'INVALID_SHORTCUT', `Shortcut entrance at (${trace.start[0]},${trace.start[1]}): ${trace.reason}`, { x: trace.start[0], y: trace.start[1], layer: 1 });
    } else if (trace.endpoint) {
      reachedEndpoints.add(`${trace.endpoint[0]},${trace.endpoint[1]}`);
    }
  }

  // Check for orphan Entrance / CreatureDen / ScavengerHole objects not connected to any valid ShortcutEntrance
  for (let x = 0; x < level.width; x++) {
    for (let y = 0; y < level.height; y++) {
      const cell = level.layers[0][x][y];
      const key = `${x},${y}`;
      if (cell.objects.has(OBJECT_TYPE.ENTRANCE) && !reachedEndpoints.has(key)) {
        add('error', 'ORPHAN_ENTRANCE', `Room Entrance at (${x},${y}) is not reachable from any valid ShortcutEntrance`, { x, y, layer: 1 });
      }
      if (cell.objects.has(OBJECT_TYPE.CREATURE_DEN) && !reachedEndpoints.has(key)) {
        add('warning', 'ORPHAN_DEN', `Creature Den at (${x},${y}) is not reachable from any valid ShortcutEntrance`, { x, y, layer: 1 });
      }
      if (cell.objects.has(OBJECT_TYPE.SCAVENGER_HOLE) && !reachedEndpoints.has(key)) {
        add('warning', 'ORPHAN_SCAV_HOLE', `Scavenger Hole at (${x},${y}) is not reachable from any valid ShortcutEntrance`, { x, y, layer: 1 });
      }
    }
  }

  // 6. Materials & Tiles integrity
  if (catalog && !catalog.materials.has(level.defaultMaterial)) {
    add('error', 'UNKNOWN_DEFAULT_MATERIAL', `Default material '${level.defaultMaterial}' is not in catalog`);
  }

  let detachedBodyCount = 0;
  const unknownMats = new Set();
  const unknownTiles = new Set();

  for (let l = 0; l < LAYER_COUNT; l++) {
    for (let x = 0; x < level.width; x++) {
      for (let y = 0; y < level.height; y++) {
        const cell = level.layers[l][x][y];
        if (cell.material && catalog && !catalog.materials.has(cell.material)) {
          unknownMats.add(cell.material);
        }
        if (cell.tileHead && catalog && !catalog.tiles.has(cell.tileHead.name)) {
          unknownTiles.add(cell.tileHead.name);
        }
        if (cell.tileBody) {
          const { rootX, rootY, rootLayer } = cell.tileBody;
          if (!level.isInBounds(rootX, rootY) || rootLayer < 0 || rootLayer > 2 || !level.layers[rootLayer][rootX][rootY].tileHead) {
            detachedBodyCount++;
            if (detachedBodyCount <= 5) {
              add('warning', 'DETACHED_TILE_BODY', `Detached tileBody at (${x},${y}) layer ${l + 1} points to missing tileHead (${rootX},${rootY}) L${rootLayer + 1}`, { x, y, layer: l + 1 });
            }
          }
        }
      }
    }
  }
  if (detachedBodyCount > 5) {
    add('warning', 'DETACHED_TILE_BODY_MORE', `${detachedBodyCount - 5} additional detached tileBody cells found`);
  }
  for (const m of unknownMats) {
    add('error', 'UNKNOWN_MATERIAL', `Unknown material '${m}' used in tile matrix`);
  }
  for (const t of unknownTiles) {
    add('warning', 'UNKNOWN_TILE', `Tile '${t}' not found in currently loaded catalog (ensure Drizzle Data dir is configured if using vanilla/mod tiles)`);
  }

  // 7. Props
  level.props.forEach((p, idx) => {
    if (p.depthOffset < 0 || p.depthOffset > 29) {
      add('error', 'INVALID_PROP_DEPTH', `Prop #${idx} '${p.name}' has depthOffset ${p.depthOffset} outside [0, 29]`, { prop: idx });
    }
    if (catalog && !catalog.props.has(p.name)) {
      add('warning', 'UNKNOWN_PROP', `Prop #${idx} '${p.name}' not found in currently loaded catalog`, { prop: idx });
    }
    const allOut = p.quad.every((pt) => pt.x < -10 || pt.y < -10 || pt.x > level.width + 10 || pt.y > level.height + 10);
    if (allOut) {
      add('warning', 'PROP_OUT_OF_BOUNDS', `Prop #${idx} '${p.name}' lies completely outside level bounds`, { prop: idx });
    }
  });

  // 8. Effects
  level.effects.forEach((e, idx) => {
    if (catalog && !catalog.effects.has(e.name)) {
      add('warning', 'UNKNOWN_EFFECT', `Effect #${idx} '${e.name}' is not in loaded effects catalog`, { effect: idx });
    }
    if (!Array.isArray(e.matrix) || e.matrix.length !== level.width || (e.matrix[0]?.length ?? 0) !== level.height) {
      add('error', 'EFFECT_MATRIX_MISMATCH', `Effect #${idx} '${e.name}' matrix dimensions do not match level ${level.width}x${level.height}`, { effect: idx });
    }
  });

  // 9. Optional world_XX.txt entrance parity cross-check
  if (world) {
    const targetName = (roomName || level.name || '').toUpperCase();
    const roomEntry = world.rooms.find((r) => r.name.toUpperCase() === targetName);
    if (!roomEntry) {
      add('warning', 'ROOM_NOT_IN_WORLD', `Room '${targetName}' was not found in world file ROOMS section`);
    } else {
      const worldExitCount = roomEntry.connections.length;
      const roomExitCount = nodeReport.exits.length;
      if (worldExitCount !== roomExitCount) {
        add(
          'error',
          'WORLD_ENTRANCE_MISMATCH',
          `Room '${targetName}' has ${roomExitCount} valid room exit(s), but world file defines ${worldExitCount} connection slot(s): [${roomEntry.connections.join(', ')}]`
        );
      }
    }
  }

  const errors = issues.filter((i) => i.severity === 'error');
  const warnings = issues.filter((i) => i.severity === 'warning');

  return {
    valid: errors.length === 0,
    errorCount: errors.length,
    warningCount: warnings.length,
    issues,
    nodes: {
      exitCount: nodeReport.exits.length,
      denCount: nodeReport.dens.length,
      scavengerHoleCount: nodeReport.scavHoles.length,
      totalNodes: nodeReport.nodes.length,
    },
  };
}
