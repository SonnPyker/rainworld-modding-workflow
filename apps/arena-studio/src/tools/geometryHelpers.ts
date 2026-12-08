/**
 * Pure geometry, brush, catenary, tile validation, quad transform, and Rain World
 * PlacedObject serialization helpers for ArenaCanvas and tools.
 */

import {
  CAMERA_SIZE,
  GEO_TYPE,
  MULTIPLAYER_ITEM_META,
  TILE_PIXEL_SIZE,
  tileToRainWorldPx,
  type GeoTypeId,
  type ObjectTypeId,
} from '@shared/constants';
import type {
  ArenaAmbientSound,
  ArenaPlacedObject,
  ArenaRoomPayload,
  CatalogTile,
  LayerIndex,
  RoomCamera,
  RoomLayerData,
  Vec2,
} from '@shared/types';
import type { BrushShape, ToolOptionsState } from '../store/useUIStore';

// ============================================================================
// Room Layer Accessors
// ============================================================================

export function getLayerData(
  room: ArenaRoomPayload,
  layer: LayerIndex
): RoomLayerData | undefined {
  return room.layers.find((l) => l.layer === layer);
}

export function getGeoAt(
  room: ArenaRoomPayload,
  layer: LayerIndex,
  x: number,
  y: number
): GeoTypeId {
  if (x < 0 || y < 0 || x >= room.width || y >= room.height) {
    return GEO_TYPE.SOLID;
  }
  const data = getLayerData(room, layer);
  if (!data) return GEO_TYPE.AIR;
  return data.geo[y * room.width + x] ?? GEO_TYPE.AIR;
}

export function getObjectsAt(
  room: ArenaRoomPayload,
  layer: LayerIndex,
  x: number,
  y: number
): ObjectTypeId[] {
  const data = getLayerData(room, layer);
  if (!data) return [];
  for (const [ox, oy, objs] of data.objects) {
    if (ox === x && oy === y) return objs;
  }
  return [];
}

export function getMaterialAt(
  room: ArenaRoomPayload,
  layer: LayerIndex,
  x: number,
  y: number
): string | null {
  const data = getLayerData(room, layer);
  if (!data) return null;
  for (const [mx, my, mat] of data.materials) {
    if (mx === x && my === y) return mat;
  }
  return null;
}

// ============================================================================
// Brush Footprints, Lines, Rects, Ellipses & Manhattan Paths
// ============================================================================

export interface WeightedCell {
  x: number;
  y: number;
  /** Falloff weight in `(0, 1]` used by soft effect brushes. */
  weight: number;
}

export function getBrushCells(
  cx: number,
  cy: number,
  size: number,
  shape: BrushShape,
  width: number,
  height: number,
  symmetryX: boolean,
  hardness = 1
): WeightedCell[] {
  const s = Math.max(1, Math.min(15, Math.round(size)));
  const radius = (s - 1) / 2;
  const rCeil = Math.ceil(radius);
  const clampedHardness = Math.max(0.05, Math.min(1, hardness));
  const map = new Map<string, WeightedCell>();

  const stampAt = (centerX: number) => {
    for (let dy = -rCeil; dy <= rCeil; dy++) {
      for (let dx = -rCeil; dx <= rCeil; dx++) {
        const tx = centerX + dx;
        const ty = cy + dy;
        if (tx < 0 || ty < 0 || tx >= width || ty >= height) continue;

        let normDist = 0;
        if (s === 1) {
          normDist = 0;
        } else if (shape === 'circle') {
          const dist = Math.hypot(dx, dy);
          if (dist > radius + 0.35) continue;
          normDist = radius > 0 ? Math.min(1, dist / (radius + 0.35)) : 0;
        } else {
          const cheb = Math.max(Math.abs(dx), Math.abs(dy));
          if (cheb > radius + 0.01) continue;
          normDist = radius > 0 ? Math.min(1, cheb / (radius + 0.25)) : 0;
        }

        const weight =
          clampedHardness >= 0.99 || normDist <= clampedHardness
            ? 1
            : Math.max(
                0.08,
                1 - (normDist - clampedHardness) / Math.max(0.01, 1 - clampedHardness)
              );

        const key = `${tx},${ty}`;
        const prev = map.get(key);
        if (!prev || weight > prev.weight) {
          map.set(key, { x: tx, y: ty, weight });
        }
      }
    }
  };

  stampAt(cx);
  if (symmetryX) {
    const mirrorX = width - 1 - cx;
    if (mirrorX !== cx) {
      stampAt(mirrorX);
    }
  }

  return Array.from(map.values());
}

export function getBresenhamLine(
  x0: number,
  y0: number,
  x1: number,
  y1: number
): Array<{ x: number; y: number }> {
  const pts: Array<{ x: number; y: number }> = [];
  let cx = Math.trunc(x0);
  let cy = Math.trunc(y0);
  const tx = Math.trunc(x1);
  const ty = Math.trunc(y1);
  const dx = Math.abs(tx - cx);
  const dy = Math.abs(ty - cy);
  const sx = cx < tx ? 1 : -1;
  const sy = cy < ty ? 1 : -1;
  let err = dx - dy;

  while (true) {
    pts.push({ x: cx, y: cy });
    if (cx === tx && cy === ty) break;
    const e2 = 2 * err;
    if (e2 > -dy) {
      err -= dy;
      cx += sx;
    }
    if (e2 < dx) {
      err += dx;
      cy += sy;
    }
  }
  return pts;
}

/**
 * Generates an orthogonal (4-connected) path between two tiles with zero diagonal steps,
 * ensuring valid Rain World shortcut tube connectivity.
 */
export function getManhattanPath(
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  horizontalFirst = true
): Array<{ x: number; y: number }> {
  const pts: Array<{ x: number; y: number }> = [];
  let cx = Math.trunc(x0);
  let cy = Math.trunc(y0);
  const tx = Math.trunc(x1);
  const ty = Math.trunc(y1);
  pts.push({ x: cx, y: cy });

  const stepX = () => {
    const dir = tx > cx ? 1 : -1;
    while (cx !== tx) {
      cx += dir;
      pts.push({ x: cx, y: cy });
    }
  };
  const stepY = () => {
    const dir = ty > cy ? 1 : -1;
    while (cy !== ty) {
      cy += dir;
      pts.push({ x: cx, y: cy });
    }
  };

  if (horizontalFirst) {
    stepX();
    stepY();
  } else {
    stepY();
    stepX();
  }
  return pts;
}

export function getRectCells(
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  hollow: boolean,
  width: number,
  height: number
): Array<{ x: number; y: number }> {
  const minX = Math.max(0, Math.min(x1, x2));
  const maxX = Math.min(width - 1, Math.max(x1, x2));
  const minY = Math.max(0, Math.min(y1, y2));
  const maxY = Math.min(height - 1, Math.max(y1, y2));
  const out: Array<{ x: number; y: number }> = [];

  for (let y = minY; y <= maxY; y++) {
    for (let x = minX; x <= maxX; x++) {
      if (hollow && x > minX && x < maxX && y > minY && y < maxY) continue;
      out.push({ x, y });
    }
  }
  return out;
}

export function getEllipseCells(
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  width: number,
  height: number
): Array<{ x: number; y: number }> {
  const minX = Math.min(x1, x2);
  const maxX = Math.max(x1, x2);
  const minY = Math.min(y1, y2);
  const maxY = Math.max(y1, y2);
  const cx = (minX + maxX) / 2;
  const cy = (minY + maxY) / 2;
  const rx = Math.max(0.5, (maxX - minX) / 2 + 0.35);
  const ry = Math.max(0.5, (maxY - minY) / 2 + 0.35);
  const out: Array<{ x: number; y: number }> = [];

  for (let y = Math.max(0, minY); y <= Math.min(height - 1, maxY); y++) {
    for (let x = Math.max(0, minX); x <= Math.min(width - 1, maxX); x++) {
      const nx = (x - cx) / rx;
      const ny = (y - cy) / ry;
      if (nx * nx + ny * ny <= 1.0) {
        out.push({ x, y });
      }
    }
  }
  return out;
}

// ============================================================================
// Auto-Orient 45° Slope Detection
// ============================================================================

export function isSlopeGeo(geo: GeoTypeId): boolean {
  return (
    geo === GEO_TYPE.SLOPE_RIGHT_UP ||
    geo === GEO_TYPE.SLOPE_LEFT_UP ||
    geo === GEO_TYPE.SLOPE_RIGHT_DOWN ||
    geo === GEO_TYPE.SLOPE_LEFT_DOWN
  );
}

/**
 * Inspects cardinal solid neighbors around `(x, y)` to choose the exact matching
 * 45° Rain World slope orientation:
 * - Bottom + Left solid  -> `SLOPE_RIGHT_UP` (◣)
 * - Bottom + Right solid -> `SLOPE_LEFT_UP` (◢)
 * - Top + Left solid     -> `SLOPE_RIGHT_DOWN` (◤)
 * - Top + Right solid    -> `SLOPE_LEFT_DOWN` (◥)
 */
export function computeAutoSlope(
  room: ArenaRoomPayload,
  layer: LayerIndex,
  x: number,
  y: number,
  fallback: GeoTypeId = GEO_TYPE.SLOPE_RIGHT_UP
): GeoTypeId {
  const isSolid = (nx: number, ny: number) => {
    const g = getGeoAt(room, layer, nx, ny);
    return g === GEO_TYPE.SOLID || g === GEO_TYPE.SHORTCUT_ENTRANCE;
  };
  const left = isSolid(x - 1, y);
  const right = isSolid(x + 1, y);
  const up = isSolid(x, y - 1);
  const down = isSolid(x, y + 1);

  if (down && left && !right && !up) return GEO_TYPE.SLOPE_RIGHT_UP;
  if (down && right && !left && !up) return GEO_TYPE.SLOPE_LEFT_UP;
  if (up && left && !right && !down) return GEO_TYPE.SLOPE_RIGHT_DOWN;
  if (up && right && !left && !down) return GEO_TYPE.SLOPE_LEFT_DOWN;

  // Partial neighbor hints when sculpting slopes along edges
  if (down && left) return GEO_TYPE.SLOPE_RIGHT_UP;
  if (down && right) return GEO_TYPE.SLOPE_LEFT_UP;
  if (up && left) return GEO_TYPE.SLOPE_RIGHT_DOWN;
  if (up && right) return GEO_TYPE.SLOPE_LEFT_DOWN;

  return isSlopeGeo(fallback) ? fallback : GEO_TYPE.SLOPE_RIGHT_UP;
}

// ============================================================================
// Catenary Rope Curve Preview
// ============================================================================

export function computeCatenaryPoints(
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  sag: number,
  releaseMode: 'none' | 'left' | 'right' = 'none',
  segments = 18
): Vec2[] {
  const pts: Vec2[] = [];
  const count = Math.max(4, segments);

  if (releaseMode === 'right') {
    // Hanging freely from (x1, y1) down by distance + sag
    const len = Math.max(2, Math.hypot(x2 - x1, y2 - y1) + Math.abs(sag) * 0.5);
    const sway = (x2 - x1) * 0.12;
    for (let i = 0; i <= count; i++) {
      const t = i / count;
      pts.push({
        x: x1 + sway * Math.sin(t * Math.PI * 0.65),
        y: y1 + len * t,
      });
    }
    return pts;
  }

  if (releaseMode === 'left') {
    const len = Math.max(2, Math.hypot(x2 - x1, y2 - y1) + Math.abs(sag) * 0.5);
    const sway = (x1 - x2) * 0.12;
    for (let i = 0; i <= count; i++) {
      const t = i / count;
      pts.push({
        x: x2 + sway * Math.sin(t * Math.PI * 0.65),
        y: y2 + len * t,
      });
    }
    return pts;
  }

  for (let i = 0; i <= count; i++) {
    const t = i / count;
    const x = x1 + (x2 - x1) * t;
    const linearY = y1 + (y2 - y1) * t;
    // Smooth catenary approximation: 4 * t * (1 - t) peaks at 1.0 at midpoint
    const droop = 4 * t * (1 - t) * sag;
    pts.push({ x, y: linearY + droop });
  }
  return pts;
}

// ============================================================================
// Catalog Tile Placement Validation (Exact Parity with rained-mcp/model.js)
// ============================================================================

export interface TilePreviewCell {
  x: number;
  y: number;
  isHead: boolean;
  requiredGeo: number;
  valid: boolean;
  reason?: string;
}

export interface TilePlacementCheck {
  valid: boolean;
  tileLeft: number;
  tileTop: number;
  cells: TilePreviewCell[];
}

export function validateTilePlacement(
  room: ArenaRoomPayload,
  tile: CatalogTile,
  rootX: number,
  rootY: number,
  layer: LayerIndex,
  mode: 'normal' | 'force' | 'geometry'
): TilePlacementCheck {
  const tileLeft = rootX - tile.centerX;
  const tileTop = rootY - tile.centerY;
  const force = mode === 'force' || mode === 'geometry';
  const cells: TilePreviewCell[] = [];
  let allValid =
    rootX >= 0 && rootY >= 0 && rootX < room.width && rootY < room.height;

  // Build quick tile-head set for active layer
  const headKeys = new Set<string>();
  for (const th of room.tilesSummary.tileHeads) {
    if (th.layer === layer) {
      headKeys.add(`${th.x},${th.y}`);
    }
  }

  for (let tx = 0; tx < tile.width; tx++) {
    for (let ty = 0; ty < tile.height; ty++) {
      const gx = tileLeft + tx;
      const gy = tileTop + ty;
      const spec1 = tile.requirements?.[tx]?.[ty] ?? -1;
      const spec2 = tile.requirements2?.[tx]?.[ty] ?? -1;
      const isHead = tx === tile.centerX && ty === tile.centerY;

      let cellValid = true;
      let reason: string | undefined;

      if (gx < 0 || gy < 0 || gx >= room.width || gy >= room.height) {
        if (isHead) {
          cellValid = false;
          reason = 'Out of bounds';
        }
      } else {
        if (spec1 >= 0 && headKeys.has(`${gx},${gy}`)) {
          cellValid = false;
          reason = 'Tile head overlap';
        }
        if (cellValid && !force) {
          const geo1 = getGeoAt(room, layer, gx, gy);
          if (spec1 >= 0 && geo1 !== spec1) {
            cellValid = false;
            reason = 'Geo mismatch (L' + layer + ')';
          }
          if (cellValid && layer < 3 && spec2 >= 0) {
            const nextLayer = (layer + 1) as LayerIndex;
            const geo2 = getGeoAt(room, nextLayer, gx, gy);
            if (geo2 !== spec2) {
              cellValid = false;
              reason = 'Geo mismatch (L' + nextLayer + ')';
            }
          }
        }
      }

      if (!cellValid) allValid = false;
      cells.push({ x: gx, y: gy, isHead, requiredGeo: spec1, valid: cellValid, reason });
    }
  }

  return { valid: allValid, tileLeft, tileTop, cells };
}

// ============================================================================
// Prop Quad & Camera Corner Math
// ============================================================================

export function quadCentroid(quad: readonly Vec2[]): Vec2 {
  if (quad.length === 0) return { x: 0, y: 0 };
  let sx = 0;
  let sy = 0;
  for (const pt of quad) {
    sx += pt.x;
    sy += pt.y;
  }
  return { x: sx / quad.length, y: sy / quad.length };
}

export function pointInQuad(px: number, py: number, quad: readonly Vec2[]): boolean {
  if (quad.length < 3) return false;
  let inside = false;
  for (let i = 0, j = quad.length - 1; i < quad.length; j = i++) {
    const xi = quad[i].x;
    const yi = quad[i].y;
    const xj = quad[j].x;
    const yj = quad[j].y;
    const intersect =
      yi > py !== yj > py && px < ((xj - xi) * (py - yi)) / (yj - yi + 1e-9) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

export function translateQuad(
  quad: [Vec2, Vec2, Vec2, Vec2],
  dx: number,
  dy: number
): [Vec2, Vec2, Vec2, Vec2] {
  return [
    { x: quad[0].x + dx, y: quad[0].y + dy },
    { x: quad[1].x + dx, y: quad[1].y + dy },
    { x: quad[2].x + dx, y: quad[2].y + dy },
    { x: quad[3].x + dx, y: quad[3].y + dy },
  ];
}

export function rotateQuadAround(
  quad: [Vec2, Vec2, Vec2, Vec2],
  angleRad: number,
  center: Vec2
): [Vec2, Vec2, Vec2, Vec2] {
  const cos = Math.cos(angleRad);
  const sin = Math.sin(angleRad);
  const rot = (p: Vec2): Vec2 => {
    const rx = p.x - center.x;
    const ry = p.y - center.y;
    return {
      x: center.x + rx * cos - ry * sin,
      y: center.y + rx * sin + ry * cos,
    };
  };
  return [rot(quad[0]), rot(quad[1]), rot(quad[2]), rot(quad[3])];
}

export function getPropRotateHandlePos(quad: readonly Vec2[], offsetTiles: number): Vec2 {
  const topMidX = (quad[0].x + quad[1].x) / 2;
  const topMidY = (quad[0].y + quad[1].y) / 2;
  const edgeX = quad[1].x - quad[0].x;
  const edgeY = quad[1].y - quad[0].y;
  const len = Math.hypot(edgeX, edgeY) || 1;
  // Outward normal pointing above top edge (0 -> 1 in screen-down Y)
  const nx = edgeY / len;
  const ny = -edgeX / len;
  return { x: topMidX + nx * offsetTiles, y: topMidY + ny * offsetTiles };
}

/** Max tile warp displacement when camera corner `offset === 1`. */
export const CAMERA_CORNER_MAX_TILES = 4;

export function getCameraBaseCorner(cam: RoomCamera, cornerIndex: number): Vec2 {
  const w = cam.width || CAMERA_SIZE.width;
  const h = cam.height || CAMERA_SIZE.height;
  switch (cornerIndex) {
    case 0:
      return { x: cam.x, y: cam.y };
    case 1:
      return { x: cam.x + w, y: cam.y };
    case 2:
      return { x: cam.x + w, y: cam.y + h };
    case 3:
    default:
      return { x: cam.x, y: cam.y + h };
  }
}

export function getCameraCornerHandlePos(cam: RoomCamera, cornerIndex: number): Vec2 {
  const base = getCameraBaseCorner(cam, cornerIndex);
  const corner = cam.corners?.[cornerIndex] ?? { angleDeg: 0, offset: 0 };
  const rad = ((corner.angleDeg - 90) * Math.PI) / 180;
  const dist = Math.max(0, Math.min(1.5, corner.offset)) * CAMERA_CORNER_MAX_TILES;
  return {
    x: base.x + Math.cos(rad) * dist,
    y: base.y + Math.sin(rad) * dist,
  };
}

export function computeCameraCornerFromPoint(
  cam: RoomCamera,
  cornerIndex: number,
  tileX: number,
  tileY: number
): { angleDeg: number; offset: number } {
  const base = getCameraBaseCorner(cam, cornerIndex);
  const dx = tileX - base.x;
  const dy = tileY - base.y;
  const dist = Math.hypot(dx, dy);
  const offset = Math.round(Math.min(1, dist / CAMERA_CORNER_MAX_TILES) * 1000) / 1000;
  if (offset < 0.03) {
    return { angleDeg: 0, offset: 0 };
  }
  let deg = (Math.atan2(dy, dx) * 180) / Math.PI + 90;
  if (deg < 0) deg += 360;
  return { angleDeg: Math.round(deg * 10) / 10, offset };
}

// ============================================================================
// Arena PlacedObjects & AmbientSounds Builders (Rain World v1.11.8 Format)
// ============================================================================

function makeUniqueId(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

export function rebuildPlacedObjectRawData(obj: ArenaPlacedObject): string {
  if (obj.multiplayerItem) {
    const m = obj.multiplayerItem;
    return `${m.itemType}~${Math.round(m.handleX)}~${Math.round(m.handleY)}~${m.chance}`;
  }
  if (obj.lightBeam) {
    const lb = obj.lightBeam;
    const [q0, q1, q2] = lb.quadOffsets;
    return [
      Math.round(q0.x),
      Math.round(q0.y),
      Math.round(q1.x),
      Math.round(q1.y),
      Math.round(q2.x),
      Math.round(q2.y),
      Math.round(lb.handleX),
      Math.round(lb.handleY),
      lb.alpha,
      lb.sun,
      lb.color,
      lb.fade,
      lb.blinkType || 'None',
      lb.blinkRate,
      lb.blinkOffset,
    ].join('~');
  }
  if (obj.lightSource) {
    const ls = obj.lightSource;
    return [
      ls.alpha,
      ls.colorType || 'Environment',
      Math.max(20, Math.round(ls.radius)),
      ls.fadeWithSun,
      Math.round(ls.handleX),
      Math.round(ls.handleY),
      ls.flat,
      ls.underwater,
      ls.blinkType || 'None',
      ls.blinkRate,
      ls.blinkOffset,
    ].join('~');
  }
  if (obj.spotLight) {
    const sp = obj.spotLight;
    return `${Math.max(20, Math.round(sp.radius))}~${sp.alpha}~${sp.colorType || 'White'}~${Math.round(sp.handleX)}~${Math.round(sp.handleY)}`;
  }
  if (obj.insectGroup) {
    const ig = obj.insectGroup;
    return `${Math.round(ig.handleX)}~${Math.round(ig.handleY)}~${Math.round(ig.subX)}~${Math.round(ig.subY)}~${ig.insectType}~${ig.density}`;
  }
  if (obj.food) {
    const f = obj.food;
    return `${Math.round(f.handleX)}~${Math.round(f.handleY)}~${f.minCount}~${f.maxCount}`;
  }
  if (obj.customDecal) {
    const d = obj.customDecal;
    return `0~120~120~120~120~0~0~0~0.5~0.5~0~${d.imageName}~${d.alpha}~0~0~0~${d.alpha}~0~1~0`;
  }
  return obj.rawData || '0~0';
}

export function buildLightBeamQuadOffsets(
  widthPx: number,
  lengthPx: number,
  angleDeg: number
): [Vec2, Vec2, Vec2] {
  // Rain World LightBeam quad vertices: (0, 0) -> q0 (far edge 1) -> q1 (far edge 2) -> q2 (near edge 2)
  const rad = (angleDeg * Math.PI) / 180;
  const dirX = Math.cos(rad);
  const dirY = -Math.sin(rad); // Downward in Rain World Y-up pixel space
  const perpX = -dirY;
  const perpY = dirX;
  const w = Math.max(40, widthPx);
  const farSpread = w * 0.15;

  const q0: Vec2 = {
    x: Math.round(dirX * lengthPx - perpX * farSpread),
    y: Math.round(dirY * lengthPx - perpY * farSpread),
  };
  const q1: Vec2 = {
    x: Math.round(dirX * lengthPx + perpX * (w + farSpread)),
    y: Math.round(dirY * lengthPx + perpY * (w + farSpread)),
  };
  const q2: Vec2 = {
    x: Math.round(perpX * w),
    y: Math.round(perpY * w),
  };
  return [q0, q1, q2];
}

export function createArenaPlacedObject(
  tileX: number,
  tileY: number,
  room: ArenaRoomPayload,
  ui: Pick<
    ToolOptionsState,
    | 'arenaObjectKind'
    | 'arenaItemName'
    | 'arenaFoodType'
    | 'arenaInsectSpecies'
    | 'lightBeamWidth'
    | 'lightBeamLength'
    | 'lightBeamAngle'
  >
): ArenaPlacedObject {
  const px = tileToRainWorldPx(tileX, tileY, room.height, room.bufferTiles);

  switch (ui.arenaObjectKind) {
    case 'MultiplayerItem': {
      const meta = MULTIPLAYER_ITEM_META.find((m) => m.type === ui.arenaItemName);
      const obj: ArenaPlacedObject = {
        id: makeUniqueId('po'),
        type: 'MultiplayerItem',
        x: px.x,
        y: px.y,
        rawData: '',
        multiplayerItem: {
          itemType: ui.arenaItemName || 'Spear',
          handleX: 0,
          handleY: 40,
          chance: meta?.defaultChance ?? 0.85,
        },
      };
      obj.rawData = rebuildPlacedObjectRawData(obj);
      return obj;
    }

    case 'Food': {
      const foodType = ui.arenaFoodType || 'DangleFruit';
      const obj: ArenaPlacedObject = {
        id: makeUniqueId('po'),
        type: foodType,
        x: px.x,
        y: px.y,
        rawData: '',
        food: {
          handleX: 0,
          handleY: 40,
          minCount: 1,
          maxCount: 1,
        },
      };
      obj.rawData = rebuildPlacedObjectRawData(obj);
      return obj;
    }

    case 'InsectGroup': {
      const obj: ArenaPlacedObject = {
        id: makeUniqueId('po'),
        type: 'InsectGroup',
        x: px.x,
        y: px.y,
        rawData: '',
        insectGroup: {
          handleX: 0,
          handleY: 120,
          subX: 80,
          subY: 80,
          insectType: ui.arenaInsectSpecies || 'ButterflyA',
          density: 0.5,
        },
      };
      obj.rawData = rebuildPlacedObjectRawData(obj);
      return obj;
    }

    case 'LightBeam': {
      const quadOffsets = buildLightBeamQuadOffsets(
        ui.lightBeamWidth || 260,
        ui.lightBeamLength || 860,
        ui.lightBeamAngle || 68
      );
      const obj: ArenaPlacedObject = {
        id: makeUniqueId('po'),
        type: 'LightBeam',
        x: px.x,
        y: px.y,
        rawData: '',
        lightBeam: {
          quadOffsets,
          handleX: -120,
          handleY: 0,
          alpha: 0.72,
          sun: 0,
          color: 0,
          fade: 1,
          blinkType: 'None',
          blinkRate: 0,
          blinkOffset: 0,
        },
      };
      obj.rawData = rebuildPlacedObjectRawData(obj);
      return obj;
    }

    case 'LightSource': {
      const obj: ArenaPlacedObject = {
        id: makeUniqueId('po'),
        type: 'LightSource',
        x: px.x,
        y: px.y,
        rawData: '',
        lightSource: {
          alpha: 0.75,
          colorType: 'Environment',
          radius: 180,
          fadeWithSun: 0,
          handleX: -80,
          handleY: -40,
          flat: 0,
          underwater: 0,
          blinkType: 'None',
          blinkRate: 0,
          blinkOffset: 0,
        },
      };
      obj.rawData = rebuildPlacedObjectRawData(obj);
      return obj;
    }

    case 'SpotLight': {
      const obj: ArenaPlacedObject = {
        id: makeUniqueId('po'),
        type: 'SpotLight',
        x: px.x,
        y: px.y,
        rawData: '',
        spotLight: {
          radius: 160,
          alpha: 0.75,
          colorType: 'White',
          handleX: 0,
          handleY: -80,
        },
      };
      obj.rawData = rebuildPlacedObjectRawData(obj);
      return obj;
    }

    case 'CustomDecal': {
      const obj: ArenaPlacedObject = {
        id: makeUniqueId('po'),
        type: 'CustomDecal',
        x: px.x,
        y: px.y,
        rawData: '',
        customDecal: {
          imageName: 'decal',
          alpha: 0.65,
        },
      };
      obj.rawData = rebuildPlacedObjectRawData(obj);
      return obj;
    }

    case 'AmbientSound':
    default: {
      const obj: ArenaPlacedObject = {
        id: makeUniqueId('po'),
        type: 'MultiplayerItem',
        x: px.x,
        y: px.y,
        rawData: '0~40~Spear~0.9',
        multiplayerItem: {
          itemType: 'Spear',
          handleX: 0,
          handleY: 40,
          chance: 0.9,
        },
      };
      return obj;
    }
  }
}

export function createArenaAmbientSound(
  tileX: number,
  tileY: number,
  room: ArenaRoomPayload,
  ui: Pick<ToolOptionsState, 'arenaSoundKind' | 'arenaSoundSample'>
): ArenaAmbientSound {
  const px = tileToRainWorldPx(tileX, tileY, room.height, room.bufferTiles);
  const kind = ui.arenaSoundKind || 'SPOT';
  const sample = ui.arenaSoundSample || 'AM_ENV-NatWind.ogg';
  return {
    id: makeUniqueId('snd'),
    kind,
    sample,
    x: px.x,
    y: px.y,
    volume: 0.55,
    pitch: 1.0,
    ...(kind === 'SPOT'
      ? { spotX: px.x, spotY: px.y, handleX: 160, handleY: 0 }
      : {}),
    ...(kind === 'DIRECTIONAL' ? { direction: 0, taper: 0.5 } : {}),
  };
}

/**
 * Helper to convert a Rain World pixel vector `(dxPx, dyPx)` (Y-up) into tile delta (Y-down).
 */
export function rainWorldDeltaPxToTiles(dxPx: number, dyPx: number): Vec2 {
  return {
    x: dxPx / TILE_PIXEL_SIZE,
    y: -dyPx / TILE_PIXEL_SIZE,
  };
}
