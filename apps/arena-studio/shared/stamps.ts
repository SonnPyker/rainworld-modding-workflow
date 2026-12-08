/**
 * Reusable Rain World Arena Stamp Presets.
 *
 * Pure, deterministic generators shared between the React Canvas ghost preview
 * and the Express patch engine (`apply_stamp`). Every entrance/den/collar stamp
 * conforms strictly to Rain World's 3x3 solid collar & shortcut tracing rules.
 */

import { GEO_TYPE, OBJECT_TYPE, type GeoTypeId, type ObjectTypeId } from './constants.js';
import type {
  ArenaPatchOp,
  ArenaStampId,
  CardinalDirection,
  LayerIndex,
  SetCellOp,
} from './types.js';

export interface StampCell {
  /** Offset from stamp origin `(x, y)` in tiles. */
  dx: number;
  dy: number;
  layer: LayerIndex;
  geo?: GeoTypeId;
  addObjects?: ObjectTypeId[];
  removeObjects?: ObjectTypeId[];
  material?: string | null;
}

export interface ArenaStampPreset {
  id: ArenaStampId;
  name: string;
  category: 'entrances' | 'architecture' | 'terrain';
  description: string;
  defaultWidth: number;
  defaultHeight: number;
  supportsFacing: boolean;
  supportsFlip: boolean;
  defaultMaterial: string | null;
  tags: readonly string[];
}

export interface StampGenerateOptions {
  x: number;
  y: number;
  facing?: CardinalDirection;
  flipX?: boolean;
  flipY?: boolean;
  layer?: LayerIndex;
  material?: string | null;
  pipeLength?: number;
}

export interface ArenaStampCompiled {
  stampId: ArenaStampId;
  origin: [number, number];
  cells: StampCell[];
  ops: ArenaPatchOp[];
  bounds: { minX: number; minY: number; maxX: number; maxY: number };
}

export const ARENA_STAMP_PRESETS: readonly ArenaStampPreset[] = Object.freeze([
  {
    id: 'framed_room_entrance',
    name: 'Framed Room Entrance',
    category: 'entrances',
    description:
      'Guaranteed-valid 3×3 solid collar, open mouth, shortcut tube, and indexed Room Entrance (player spawn) with L2 architectural backing.',
    defaultWidth: 7,
    defaultHeight: 5,
    supportsFacing: true,
    supportsFlip: false,
    defaultMaterial: 'Concrete',
    tags: ['spawn', 'entrance', 'shortcut', 'collar'],
  },
  {
    id: 'creature_den_pipe',
    name: 'Creature Den Pipe',
    category: 'entrances',
    description:
      'Guaranteed-valid 3×3 den collar, bevelled masonry recess, shortcut pipe, and indexed Creature Den endpoint for *_arena.txt spawns.',
    defaultWidth: 7,
    defaultHeight: 5,
    supportsFacing: true,
    supportsFlip: false,
    defaultMaterial: 'BigMetal',
    tags: ['den', 'creature', 'shortcut', 'collar'],
  },
  {
    id: 'shortcut_entrance_collar',
    name: 'Shortcut Entrance Collar',
    category: 'entrances',
    description:
      'Valid 3×3 solid shortcut mouth with air opening and starter pipe dot ready for manual or auto-routed internal tubes.',
    defaultWidth: 3,
    defaultHeight: 3,
    supportsFacing: true,
    supportsFlip: false,
    defaultMaterial: null,
    tags: ['shortcut', 'pipe', 'collar'],
  },
  {
    id: 'blast_door_gate_arch',
    name: 'Blast-Door / Gate Arch Frame',
    category: 'architecture',
    description:
      'Monumental 9×9 industrial bulkhead archway with L1 bevelled piers, open center passage, climbable poles, L2 recessed doorframe, and L3 deep shadow.',
    defaultWidth: 9,
    defaultHeight: 9,
    supportsFacing: false,
    supportsFlip: true,
    defaultMaterial: 'Steel',
    tags: ['gate', 'arch', 'door', 'industrial', 'landmark'],
  },
  {
    id: 'organic_rock_pillar',
    name: 'Organic Rock Pillar',
    category: 'terrain',
    description:
      'Sculpted 5×11 multi-layer column with flared bevelled base & capital, weathered L2 buttresses, L3 shadow depth, and side climb pole.',
    defaultWidth: 5,
    defaultHeight: 11,
    supportsFacing: false,
    supportsFlip: true,
    defaultMaterial: 'Rough Rock',
    tags: ['pillar', 'column', 'organic', 'rock', 'cover'],
  },
  {
    id: 'ruined_girder_bridge',
    name: 'Ruined Girder Bridge',
    category: 'architecture',
    description:
      'Elevated 11×4 industrial bridge with pass-through Platform deck, underside horizontal pole, bevelled abutments, and L2 truss bracing.',
    defaultWidth: 11,
    defaultHeight: 4,
    supportsFacing: false,
    supportsFlip: true,
    defaultMaterial: 'Scaffolding',
    tags: ['bridge', 'platform', 'girder', 'traversal'],
  },
]);

export const ARENA_STAMP_MAP: Readonly<Record<ArenaStampId, ArenaStampPreset>> = Object.freeze(
  ARENA_STAMP_PRESETS.reduce(
    (acc, preset) => {
      acc[preset.id] = preset;
      return acc;
    },
    {} as Record<ArenaStampId, ArenaStampPreset>
  )
);

// ============================================================================
// Slope Flip & Direction Helpers
// ============================================================================

export function flipGeoHorizontal(geo: GeoTypeId): GeoTypeId {
  switch (geo) {
    case GEO_TYPE.SLOPE_RIGHT_UP:
      return GEO_TYPE.SLOPE_LEFT_UP;
    case GEO_TYPE.SLOPE_LEFT_UP:
      return GEO_TYPE.SLOPE_RIGHT_UP;
    case GEO_TYPE.SLOPE_RIGHT_DOWN:
      return GEO_TYPE.SLOPE_LEFT_DOWN;
    case GEO_TYPE.SLOPE_LEFT_DOWN:
      return GEO_TYPE.SLOPE_RIGHT_DOWN;
    default:
      return geo;
  }
}

export function flipGeoVertical(geo: GeoTypeId): GeoTypeId {
  switch (geo) {
    case GEO_TYPE.SLOPE_RIGHT_UP:
      return GEO_TYPE.SLOPE_RIGHT_DOWN;
    case GEO_TYPE.SLOPE_RIGHT_DOWN:
      return GEO_TYPE.SLOPE_RIGHT_UP;
    case GEO_TYPE.SLOPE_LEFT_UP:
      return GEO_TYPE.SLOPE_LEFT_DOWN;
    case GEO_TYPE.SLOPE_LEFT_DOWN:
      return GEO_TYPE.SLOPE_LEFT_UP;
    default:
      return geo;
  }
}

function directionVectors(facing: CardinalDirection): {
  openDx: number;
  openDy: number;
  pipeDx: number;
  pipeDy: number;
  perpDx: number;
  perpDy: number;
} {
  switch (facing) {
    case 'left':
      return { openDx: -1, openDy: 0, pipeDx: 1, pipeDy: 0, perpDx: 0, perpDy: 1 };
    case 'up':
      return { openDx: 0, openDy: -1, pipeDx: 0, pipeDy: 1, perpDx: 1, perpDy: 0 };
    case 'down':
      return { openDx: 0, openDy: 1, pipeDx: 0, pipeDy: -1, perpDx: 1, perpDy: 0 };
    case 'right':
    default:
      return { openDx: 1, openDy: 0, pipeDx: -1, pipeDy: 0, perpDx: 0, perpDy: 1 };
  }
}

function buildPipeCollarCells(
  facing: CardinalDirection,
  pipeLength: number,
  endpointObj: ObjectTypeId | null,
  includeArchitecturalFrame: boolean,
  material: string | null | undefined
): StampCell[] {
  const { openDx, openDy, pipeDx, pipeDy, perpDx, perpDy } = directionVectors(facing);
  const cells: StampCell[] = [];
  const mat = material ?? undefined;

  // 1. L2 architectural backing frame behind & around the collar
  if (includeArchitecturalFrame) {
    for (let along = -pipeLength - 1; along <= 2; along++) {
      for (let side = -2; side <= 2; side++) {
        const dx = openDx * along + perpDx * side;
        const dy = openDy * along + perpDy * side;
        const isEdge = Math.abs(side) === 2 || along === 2 || along === -pipeLength - 1;
        cells.push({
          dx,
          dy,
          layer: 2,
          geo: GEO_TYPE.SOLID,
          material: isEdge ? mat : undefined,
        });
      }
    }
  }

  // 2. Guaranteed 3x3 solid collar around (0, 0) on L1
  for (let ox = -1; ox <= 1; ox++) {
    for (let oy = -1; oy <= 1; oy++) {
      cells.push({
        dx: ox,
        dy: oy,
        layer: 1,
        geo: GEO_TYPE.SOLID,
        material: mat,
      });
    }
  }

  // 3. Shortcut entrance center & open mouth cell (+ 1 clearance air tile beyond mouth)
  cells.push({
    dx: 0,
    dy: 0,
    layer: 1,
    geo: GEO_TYPE.SHORTCUT_ENTRANCE,
    material: mat,
  });
  cells.push({
    dx: openDx,
    dy: openDy,
    layer: 1,
    geo: GEO_TYPE.AIR,
  });
  if (includeArchitecturalFrame) {
    cells.push({
      dx: openDx * 2,
      dy: openDy * 2,
      layer: 1,
      geo: GEO_TYPE.AIR,
    });
  }

  // 4. Orthogonal solid pipe housing + shortcut dots + endpoint
  const steps = Math.max(1, Math.min(12, Math.trunc(pipeLength)));
  for (let s = 1; s <= steps; s++) {
    const cx = pipeDx * s;
    const cy = pipeDy * s;
    // Solid shell flanking the pipe so it stays enclosed in terrain
    cells.push({ dx: cx + perpDx, dy: cy + perpDy, layer: 1, geo: GEO_TYPE.SOLID, material: mat });
    cells.push({ dx: cx - perpDx, dy: cy - perpDy, layer: 1, geo: GEO_TYPE.SOLID, material: mat });
    if (s === steps) {
      cells.push({ dx: cx + pipeDx, dy: cy + pipeDy, layer: 1, geo: GEO_TYPE.SOLID, material: mat });
    }

    const isEnd = s === steps;
    const objId = isEnd && endpointObj !== null ? endpointObj : OBJECT_TYPE.SHORTCUT;
    cells.push({
      dx: cx,
      dy: cy,
      layer: 1,
      geo: GEO_TYPE.SOLID,
      addObjects: [objId],
      material: mat,
    });
  }

  return cells;
}

function buildBlastDoorGateArchCells(material: string | null | undefined): StampCell[] {
  const cells: StampCell[] = [];
  const mat = material ?? 'Steel';

  // 9x9 centered at (0, 0): dx in [-4..4], dy in [-4..4]
  for (let dy = -4; dy <= 4; dy++) {
    for (let dx = -4; dx <= 4; dx++) {
      // L3 deep shadow bulkhead interior
      if (Math.abs(dx) <= 3 && dy >= -3 && dy <= 3) {
        cells.push({ dx, dy, layer: 3, geo: GEO_TYPE.SOLID });
      }
      // L2 recessed portal frame with central hollow doorway
      const inL2Frame =
        Math.abs(dx) <= 4 &&
        dy >= -4 &&
        dy <= 4 &&
        !(Math.abs(dx) <= 1 && dy >= -1 && dy <= 3);
      if (inL2Frame) {
        cells.push({ dx, dy, layer: 2, geo: GEO_TYPE.SOLID, material: mat });
      }
    }
  }

  // L1 monumental piers, lintel, bevelled arch shoulders, and clear 5x5 walkable opening
  for (let dy = -4; dy <= 4; dy++) {
    for (let dx = -4; dx <= 4; dx++) {
      // Top lintel (rows -4, -3)
      if (dy === -4) {
        if (dx === -4) cells.push({ dx, dy, layer: 1, geo: GEO_TYPE.SLOPE_LEFT_UP, material: mat });
        else if (dx === 4) cells.push({ dx, dy, layer: 1, geo: GEO_TYPE.SLOPE_RIGHT_UP, material: mat });
        else cells.push({ dx, dy, layer: 1, geo: GEO_TYPE.SOLID, material: mat });
        continue;
      }
      if (dy === -3) {
        cells.push({ dx, dy, layer: 1, geo: GEO_TYPE.SOLID, material: mat });
        continue;
      }

      // Side piers (cols -4, -3 and 3, 4)
      if (Math.abs(dx) >= 3) {
        if (dy === 4 && Math.abs(dx) === 3) {
          cells.push({ dx, dy, layer: 1, geo: GEO_TYPE.SOLID, material: mat });
        } else {
          cells.push({ dx, dy, layer: 1, geo: GEO_TYPE.SOLID, material: mat });
        }
        continue;
      }

      // Arch ceiling bevels at dy = -2, dx = -2 / +2
      if (dy === -2 && dx === -2) {
        cells.push({ dx, dy, layer: 1, geo: GEO_TYPE.SLOPE_RIGHT_DOWN, material: mat });
        continue;
      }
      if (dy === -2 && dx === 2) {
        cells.push({ dx, dy, layer: 1, geo: GEO_TYPE.SLOPE_LEFT_DOWN, material: mat });
        continue;
      }

      // Threshold floor slab at dy = 4
      if (dy === 4) {
        cells.push({ dx, dy, layer: 1, geo: GEO_TYPE.SOLID, material: mat });
        continue;
      }

      // Open walkable center with climbable overhead horizontal beam + right-side vertical access pole
      const objs: ObjectTypeId[] = [];
      if (dy === -1 && Math.abs(dx) <= 2) objs.push(OBJECT_TYPE.HORIZONTAL_BEAM);
      if (dx === 2 && dy >= -1 && dy <= 3) objs.push(OBJECT_TYPE.VERTICAL_BEAM);
      cells.push({
        dx,
        dy,
        layer: 1,
        geo: GEO_TYPE.AIR,
        ...(objs.length > 0 ? { addObjects: objs } : {}),
      });
    }
  }

  return cells;
}

function buildOrganicRockPillarCells(material: string | null | undefined): StampCell[] {
  const cells: StampCell[] = [];
  const mat = material ?? 'Rough Rock';

  // 5x11 centered at (0, 0): dx in [-2..2], dy in [-5..5]
  // L3 narrow deep spine
  for (let dy = -5; dy <= 5; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      cells.push({ dx, dy, layer: 3, geo: GEO_TYPE.SOLID });
    }
  }

  // L2 weathered buttress silhouette
  for (let dy = -5; dy <= 5; dy++) {
    const halfW = Math.abs(dy) >= 3 ? 2 : 1;
    for (let dx = -halfW; dx <= halfW; dx++) {
      cells.push({ dx, dy, layer: 2, geo: GEO_TYPE.SOLID, material: mat });
    }
  }

  // L1 flared capital, tapered organic shaft, flared base + vertical climb pole on right flank
  for (let dy = -5; dy <= 5; dy++) {
    if (dy === -5) {
      cells.push({ dx: -2, dy, layer: 1, geo: GEO_TYPE.SOLID, material: mat });
      cells.push({ dx: -1, dy, layer: 1, geo: GEO_TYPE.SOLID, material: mat });
      cells.push({ dx: 0, dy, layer: 1, geo: GEO_TYPE.SOLID, material: mat });
      cells.push({ dx: 1, dy, layer: 1, geo: GEO_TYPE.SOLID, material: mat });
      cells.push({ dx: 2, dy, layer: 1, geo: GEO_TYPE.SOLID, material: mat });
    } else if (dy === -4) {
      cells.push({ dx: -2, dy, layer: 1, geo: GEO_TYPE.SLOPE_LEFT_DOWN, material: mat });
      cells.push({ dx: -1, dy, layer: 1, geo: GEO_TYPE.SOLID, material: mat });
      cells.push({ dx: 0, dy, layer: 1, geo: GEO_TYPE.SOLID, material: mat });
      cells.push({ dx: 1, dy, layer: 1, geo: GEO_TYPE.SOLID, material: mat });
      cells.push({ dx: 2, dy, layer: 1, geo: GEO_TYPE.SLOPE_RIGHT_DOWN, material: mat });
    } else if (dy === 4) {
      cells.push({ dx: -2, dy, layer: 1, geo: GEO_TYPE.SLOPE_LEFT_UP, material: mat });
      cells.push({ dx: -1, dy, layer: 1, geo: GEO_TYPE.SOLID, material: mat });
      cells.push({ dx: 0, dy, layer: 1, geo: GEO_TYPE.SOLID, material: mat });
      cells.push({ dx: 1, dy, layer: 1, geo: GEO_TYPE.SOLID, material: mat });
      cells.push({ dx: 2, dy, layer: 1, geo: GEO_TYPE.SLOPE_RIGHT_UP, material: mat });
    } else if (dy === 5) {
      for (let dx = -2; dx <= 2; dx++) {
        cells.push({ dx, dy, layer: 1, geo: GEO_TYPE.SOLID, material: mat });
      }
    } else {
      // Tapered center column with slight organic offset & side climb pole
      const leftChip = dy === -1 || dy === 0;
      if (!leftChip) {
        cells.push({ dx: -1, dy, layer: 1, geo: GEO_TYPE.SOLID, material: mat });
      }
      cells.push({ dx: 0, dy, layer: 1, geo: GEO_TYPE.SOLID, material: mat });
      cells.push({ dx: 1, dy, layer: 1, geo: GEO_TYPE.SOLID, material: mat });
      cells.push({ dx: 2, dy, layer: 1, geo: GEO_TYPE.AIR, addObjects: [OBJECT_TYPE.VERTICAL_BEAM] });
    }
  }

  return cells;
}

function buildRuinedGirderBridgeCells(material: string | null | undefined): StampCell[] {
  const cells: StampCell[] = [];
  const mat = material ?? 'Scaffolding';

  // 11x4 centered horizontally: dx in [-5..5], dy in [-1..2]
  for (let dx = -5; dx <= 5; dx++) {
    // L2 truss web & ruined top rail
    if (Math.abs(dx) <= 4 && dx !== 1) {
      cells.push({ dx, dy: 0, layer: 2, geo: GEO_TYPE.SOLID, material: mat });
    }
    if (Math.abs(dx) === 5 || Math.abs(dx) === 3 || dx === 0) {
      cells.push({ dx, dy: 1, layer: 2, geo: GEO_TYPE.SOLID, material: mat });
    }
    if (Math.abs(dx) === 5 || Math.abs(dx) === 4) {
      cells.push({ dx, dy: 2, layer: 2, geo: GEO_TYPE.SOLID, material: mat });
    }

    // L1 bridge deck (pass-through platform in center, solid bevelled abutments on ends)
    if (dx === -5 || dx === 5) {
      cells.push({ dx, dy: 0, layer: 1, geo: GEO_TYPE.SOLID, material: mat });
      cells.push({ dx, dy: 1, layer: 1, geo: GEO_TYPE.SOLID, material: mat });
      cells.push({ dx, dy: 2, layer: 1, geo: GEO_TYPE.SOLID, material: mat });
    } else if (dx === -4) {
      cells.push({ dx, dy: 0, layer: 1, geo: GEO_TYPE.SOLID, material: mat });
      cells.push({ dx, dy: 1, layer: 1, geo: GEO_TYPE.SLOPE_RIGHT_DOWN, material: mat });
    } else if (dx === 4) {
      cells.push({ dx, dy: 0, layer: 1, geo: GEO_TYPE.SOLID, material: mat });
      cells.push({ dx, dy: 1, layer: 1, geo: GEO_TYPE.SLOPE_LEFT_DOWN, material: mat });
    } else {
      // Pass-through walkable platform deck + continuous underside horizontal swing pole
      cells.push({ dx, dy: 0, layer: 1, geo: GEO_TYPE.PLATFORM, material: mat });
      cells.push({
        dx,
        dy: 1,
        layer: 1,
        geo: GEO_TYPE.AIR,
        addObjects: [OBJECT_TYPE.HORIZONTAL_BEAM],
      });
    }
  }

  return cells;
}

/**
 * Generates normalized relative cells (for canvas ghost previews) and concrete `ArenaPatchOp[]`
 * (for atomic server execution) for any Arena stamp preset.
 */
export function generateArenaStampOps(
  stampId: ArenaStampId,
  options: StampGenerateOptions
): ArenaStampCompiled {
  const ox = Math.trunc(options.x);
  const oy = Math.trunc(options.y);
  const facing: CardinalDirection = options.facing ?? 'right';
  const flipX = Boolean(options.flipX);
  const flipY = Boolean(options.flipY);
  const pipeLength = Math.max(1, Math.min(12, Math.trunc(options.pipeLength ?? 4)));
  const material = options.material;

  let rawCells: StampCell[];
  switch (stampId) {
    case 'framed_room_entrance':
      rawCells = buildPipeCollarCells(facing, pipeLength, OBJECT_TYPE.ENTRANCE, true, material ?? 'Concrete');
      break;
    case 'creature_den_pipe':
      rawCells = buildPipeCollarCells(facing, pipeLength, OBJECT_TYPE.CREATURE_DEN, true, material ?? 'BigMetal');
      break;
    case 'shortcut_entrance_collar':
      rawCells = buildPipeCollarCells(facing, 1, null, false, material);
      break;
    case 'blast_door_gate_arch':
      rawCells = buildBlastDoorGateArchCells(material);
      break;
    case 'organic_rock_pillar':
      rawCells = buildOrganicRockPillarCells(material);
      break;
    case 'ruined_girder_bridge':
      rawCells = buildRuinedGirderBridgeCells(material);
      break;
    default: {
      const exhaustive: never = stampId;
      throw new Error(`Unknown arena stamp id: ${String(exhaustive)}`);
    }
  }

  // Apply optional mirroring (skip for directional pipe stamps which use `facing`)
  const preset = ARENA_STAMP_MAP[stampId];
  const applyFlipX = preset.supportsFlip && flipX;
  const applyFlipY = preset.supportsFlip && flipY;

  // Deduplicate by (layer, dx, dy), letting later overrides win while merging addObjects
  const merged = new Map<string, StampCell>();
  for (const cell of rawCells) {
    const dx = applyFlipX ? -cell.dx : cell.dx;
    const dy = applyFlipY ? -cell.dy : cell.dy;
    let geo = cell.geo;
    if (geo !== undefined) {
      if (applyFlipX) geo = flipGeoHorizontal(geo);
      if (applyFlipY) geo = flipGeoVertical(geo);
    }
    const key = `${cell.layer}:${dx}:${dy}`;
    const prev = merged.get(key);
    if (!prev) {
      merged.set(key, {
        dx,
        dy,
        layer: cell.layer,
        ...(geo !== undefined ? { geo } : {}),
        ...(cell.addObjects ? { addObjects: [...cell.addObjects] } : {}),
        ...(cell.removeObjects ? { removeObjects: [...cell.removeObjects] } : {}),
        ...(cell.material !== undefined ? { material: cell.material } : {}),
      });
    } else {
      const addObjects = prev.addObjects || cell.addObjects
        ? Array.from(new Set([...(prev.addObjects ?? []), ...(cell.addObjects ?? [])]))
        : undefined;
      const removeObjects = prev.removeObjects || cell.removeObjects
        ? Array.from(new Set([...(prev.removeObjects ?? []), ...(cell.removeObjects ?? [])]))
        : undefined;
      merged.set(key, {
        ...prev,
        ...(geo !== undefined ? { geo } : {}),
        ...(addObjects ? { addObjects } : {}),
        ...(removeObjects ? { removeObjects } : {}),
        ...(cell.material !== undefined ? { material: cell.material } : {}),
      });
    }
  }

  const cells = Array.from(merged.values());
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;

  const ops: SetCellOp[] = cells.map((c) => {
    const tx = ox + c.dx;
    const ty = oy + c.dy;
    if (tx < minX) minX = tx;
    if (ty < minY) minY = ty;
    if (tx > maxX) maxX = tx;
    if (ty > maxY) maxY = ty;
    return {
      op: 'set_cell',
      x: tx,
      y: ty,
      layer: c.layer,
      ...(c.geo !== undefined ? { geo: c.geo } : {}),
      ...(c.addObjects ? { addObjects: c.addObjects } : {}),
      ...(c.removeObjects ? { removeObjects: c.removeObjects } : {}),
      ...(c.material !== undefined ? { material: c.material } : {}),
      ignoreOutOfBounds: true,
    };
  });

  return {
    stampId,
    origin: [ox, oy],
    cells,
    ops,
    bounds: cells.length > 0 ? { minX, minY, maxX, maxY } : { minX: ox, minY: oy, maxX: ox, maxY: oy },
  };
}
