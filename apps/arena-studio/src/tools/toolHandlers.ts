/**
 * Photoshop-grade interactive tool state machine & pointer handlers for ALL 35
 * `EditorToolId`s in Rain World Arena Studio.
 *
 * Design principles:
 * - Zero network chatter while dragging: strokes accumulate locally in
 *   `ToolInteractionState` for instant 60 FPS canvas feedback, committing ONE
 *   atomic `applyPatch` (or `saveSettings`) on pointer-up so Undo/Redo reverts
 *   the entire stroke in 1 step.
 * - Strictly honors layer locks (`layers[id].locked`) with helpful toast warnings.
 */

import {
  CAMERA_SIZE,
  GEO_TYPE,
  OBJECT_TYPE,
  rainWorldPxToTile,
  TILE_PIXEL_SIZE,
  tileToRainWorldPx,
  tileYToWaterLevel,
  type EditorToolId,
  type GeoTypeId,
  type ObjectTypeId,
} from '@shared/constants';
import { flipGeoHorizontal } from '@shared/stamps';
import type {
  ArenaAmbientSound,
  ArenaPatchOp,
  ArenaPlacedObject,
  ArenaRoomPayload,
  CameraCorner,
  LayerIndex,
  PaintLightmapCircleOp,
  RoomCamera,
  SetCellOp,
  TileCoord,
  Vec2,
} from '@shared/types';
import { useArenaStore } from '../store/useArenaStore';
import {
  useUIStore,
  type MarqueeRect,
  type MaterialPaintMode,
  type PhotoshopLayerId,
} from '../store/useUIStore';
import {
  computeAutoSlope,
  computeCameraCornerFromPoint,
  createArenaAmbientSound,
  createArenaPlacedObject,
  getBresenhamLine,
  getBrushCells,
  getCameraCornerHandlePos,
  getEllipseCells,
  getGeoAt,
  getMaterialAt,
  getManhattanPath,
  getObjectsAt,
  getPropRotateHandlePos,
  getRectCells,
  isSlopeGeo,
  pointInQuad,
  quadCentroid,
  rainWorldDeltaPxToTiles,
  rebuildPlacedObjectRawData,
  rotateQuadAround,
  translateQuad,
} from './geometryHelpers';

// ============================================================================
// Interaction State Types (Consumed by ArenaCanvas & Renderer)
// ============================================================================

export type HitTarget =
  | { kind: 'pin'; id: string; index: number }
  | { kind: 'prop-rotate'; index: number }
  | { kind: 'prop-corner'; index: number; cornerIndex: number }
  | { kind: 'prop'; index: number }
  | { kind: 'camera-corner'; index: number; cornerIndex: number }
  | { kind: 'camera'; index: number }
  | { kind: 'arena-obj-handle'; index: number; handleKind: 'beam-end' | 'light-radius' }
  | { kind: 'arena-obj'; index: number }
  | { kind: 'ambient-sound'; index: number };

export type ActiveDragState =
  | {
      kind: 'pan';
      startScreenX: number;
      startScreenY: number;
      startPanX: number;
      startPanY: number;
    }
  | {
      kind: 'marquee';
      startX: number;
      startY: number;
      currentX: number;
      currentY: number;
    }
  | {
      kind: 'geo_stroke';
      layer: LayerIndex;
      mode: 'brush' | 'eraser' | 'slope' | 'platform' | 'glass';
      isRightClick: boolean;
      lastTile: { x: number; y: number };
      /** Key `"x,y"` -> target GeoTypeId. */
      cells: Map<string, { x: number; y: number; geo: GeoTypeId }>;
    }
  | {
      kind: 'material_stroke';
      mode: MaterialPaintMode;
      layer: LayerIndex;
      material: string | null;
      solidOnly: boolean;
      startTile: { x: number; y: number };
      lastTile: { x: number; y: number };
      cells: Map<string, TileCoord>;
    }
  | {
      kind: 'pole_stroke';
      layer: LayerIndex;
      direction: 'v' | 'h' | 'cross';
      remove: boolean;
      startTile: { x: number; y: number };
      lastTile: { x: number; y: number };
      cells: Map<string, TileCoord>;
    }
  | {
      kind: 'object_stroke';
      layer: LayerIndex;
      objectId: ObjectTypeId;
      remove: boolean;
      manhattan: boolean;
      lastTile: { x: number; y: number };
      cells: Map<string, TileCoord>;
    }
  | {
      kind: 'shape';
      layer: LayerIndex;
      shapeKind: 'rect' | 'rect_hollow' | 'line' | 'ellipse' | 'hill' | 'arch';
      geo: GeoTypeId;
      startX: number;
      startY: number;
      currentX: number;
      currentY: number;
      isOrganic: boolean;
    }
  | {
      kind: 'effect_stroke';
      effectIndex: number;
      erase: boolean;
      lastTile: { x: number; y: number };
      /** Key `"x,y"` -> new intensity 0..100 */
      cells: Map<string, { x: number; y: number; value: number }>;
    }
  | {
      kind: 'lightmap_stroke';
      mode: 'light' | 'shadow';
      radius: number;
      feather: number;
      opacity: number;
      lastPt: Vec2;
      circles: Array<{ x: number; y: number; radius: number; mode: 'light' | 'shadow'; opacity: number }>;
    }
  | {
      kind: 'prop_move';
      propIndex: number;
      startFrac: Vec2;
      origQuad: [Vec2, Vec2, Vec2, Vec2];
      previewQuad: [Vec2, Vec2, Vec2, Vec2];
    }
  | {
      kind: 'prop_corner';
      propIndex: number;
      cornerIndex: number;
      origQuad: [Vec2, Vec2, Vec2, Vec2];
      previewQuad: [Vec2, Vec2, Vec2, Vec2];
    }
  | {
      kind: 'prop_rotate';
      propIndex: number;
      center: Vec2;
      startAngleRad: number;
      origQuad: [Vec2, Vec2, Vec2, Vec2];
      previewQuad: [Vec2, Vec2, Vec2, Vec2];
    }
  | {
      kind: 'camera_move';
      cameraIndex: number;
      startFrac: Vec2;
      origX: number;
      origY: number;
      previewX: number;
      previewY: number;
    }
  | {
      kind: 'camera_corner';
      cameraIndex: number;
      cornerIndex: number;
      origCorners: CameraCorner[];
      previewCorners: CameraCorner[];
    }
  | {
      kind: 'water_drag';
      previewWaterLevel: number;
      previewHasWater: boolean;
    }
  | {
      kind: 'arena_obj_move';
      objectIndex: number;
      startFrac: Vec2;
      origX: number;
      origY: number;
      previewTileX: number;
      previewTileY: number;
    }
  | {
      kind: 'arena_obj_handle';
      objectIndex: number;
      handleKind: 'beam-end' | 'light-radius';
      previewTileX: number;
      previewTileY: number;
    }
  | {
      kind: 'ambient_sound_move';
      soundIndex: number;
      previewTileX: number;
      previewTileY: number;
    };

export interface TwoPointAnchor {
  tool: 'rope' | 'auto_route';
  x: number;
  y: number;
}

export interface PendingPinPopover {
  x: number;
  y: number;
  screenX: number;
  screenY: number;
}

export interface ToolInteractionState {
  activeDrag: ActiveDragState | null;
  twoPointAnchor: TwoPointAnchor | null;
  hoverTile: { x: number; y: number; fracX: number; fracY: number } | null;
  hoverTarget: HitTarget | null;
  pendingPinPopover: PendingPinPopover | null;
  spaceHeld: boolean;
}

export function createInitialToolInteraction(): ToolInteractionState {
  return {
    activeDrag: null,
    twoPointAnchor: null,
    hoverTile: null,
    hoverTarget: null,
    pendingPinPopover: null,
    spaceHeld: false,
  };
}

// ============================================================================
// Layer Lock Checks & Coordinate Utilities
// ============================================================================

function activeGeoLayerId(layer: LayerIndex): PhotoshopLayerId {
  return layer === 1 ? 'layer1' : layer === 2 ? 'layer2' : 'layer3';
}

export function isLayerLockedWithToast(layerId: PhotoshopLayerId, friendlyName?: string): boolean {
  const ui = useUIStore.getState();
  if (ui.layers[layerId]?.locked) {
    useArenaStore
      .getState()
      .showToast(
        `${friendlyName ?? layerId} is locked — unlock it in the Layers panel to edit`,
        'warning'
      );
    return true;
  }
  return false;
}

function clampTile(v: number, max: number): number {
  return Math.max(0, Math.min(max - 1, Math.trunc(v)));
}

// ============================================================================
// Interactive Entity Hit Testing (Props, Cameras, Arena Objects, Sounds, Pins)
// ============================================================================

export function hitTestEntities(
  fracX: number,
  fracY: number,
  zoom: number,
  room: ArenaRoomPayload,
  allowedKinds?: ReadonlySet<HitTarget['kind']>
): HitTarget | null {
  const ui = useUIStore.getState();
  const arena = useArenaStore.getState();
  const hitRadiusTiles = Math.max(0.55, 11 / Math.max(3, zoom));
  const handleRadiusTiles = Math.max(0.5, 10 / Math.max(3, zoom));

  const allow = (kind: HitTarget['kind']) => !allowedKinds || allowedKinds.has(kind);

  // 1. Feedback Pins
  if (allow('pin') && ui.layers.pins.visible) {
    for (let i = arena.pins.length - 1; i >= 0; i--) {
      const pin = arena.pins[i];
      if (Math.hypot(fracX - (pin.x + 0.5), fracY - (pin.y + 0.5)) <= hitRadiusTiles * 1.1) {
        return { kind: 'pin', id: pin.id, index: i };
      }
    }
  }

  // 2. Selected Prop handles (rotate & 4 corners)
  if (ui.layers.props.visible && !ui.layers.props.locked && ui.selectedPropIndex !== null) {
    const prop = room.props[ui.selectedPropIndex];
    if (prop && prop.quad.length === 4) {
      if (allow('prop-rotate')) {
        const rotPos = getPropRotateHandlePos(prop.quad, Math.max(1.2, 22 / Math.max(3, zoom)));
        if (Math.hypot(fracX - rotPos.x, fracY - rotPos.y) <= handleRadiusTiles * 1.15) {
          return { kind: 'prop-rotate', index: ui.selectedPropIndex };
        }
      }
      if (allow('prop-corner')) {
        for (let ci = 0; ci < 4; ci++) {
          const pt = prop.quad[ci];
          if (Math.hypot(fracX - pt.x, fracY - pt.y) <= handleRadiusTiles) {
            return { kind: 'prop-corner', index: ui.selectedPropIndex, cornerIndex: ci };
          }
        }
      }
    }
  }

  // 3. Selected Camera corner handles
  if (ui.layers.cameras.visible && !ui.layers.cameras.locked && allow('camera-corner')) {
    const camIndices =
      ui.selectedCameraIndex !== null
        ? [ui.selectedCameraIndex]
        : ui.activeTool === 'camera_move'
          ? room.cameras.map((_, idx) => idx)
          : [];
    for (const camIdx of camIndices) {
      const cam = room.cameras[camIdx];
      if (!cam) continue;
      for (let ci = 0; ci < 4; ci++) {
        const hp = getCameraCornerHandlePos(cam, ci);
        if (Math.hypot(fracX - hp.x, fracY - hp.y) <= handleRadiusTiles * 1.2) {
          return { kind: 'camera-corner', index: camIdx, cornerIndex: ci };
        }
      }
    }
  }

  // 4. Arena PlacedObjects handles & markers + AmbientSounds
  const placedObjects = arena.settings?.settings.placedObjects ?? [];
  const ambientSounds = arena.settings?.settings.ambientSounds ?? [];
  if (ui.layers.arenaObjects.visible && !ui.layers.arenaObjects.locked) {
    if (allow('arena-obj-handle') && ui.selectedArenaObjectIndex !== null) {
      const obj = placedObjects[ui.selectedArenaObjectIndex];
      if (obj) {
        const origin = rainWorldPxToTile(obj.x, obj.y, room.height, room.bufferTiles);
        if (obj.lightBeam) {
          const q0 = obj.lightBeam.quadOffsets[0];
          const q1 = obj.lightBeam.quadOffsets[1];
          const midDelta = rainWorldDeltaPxToTiles((q0.x + q1.x) / 2, (q0.y + q1.y) / 2);
          const tipX = origin.x + midDelta.x;
          const tipY = origin.y + midDelta.y;
          if (Math.hypot(fracX - tipX, fracY - tipY) <= handleRadiusTiles * 1.3) {
            return {
              kind: 'arena-obj-handle',
              index: ui.selectedArenaObjectIndex,
              handleKind: 'beam-end',
            };
          }
        } else if (obj.lightSource || obj.spotLight) {
          const radTiles = (obj.lightSource?.radius ?? obj.spotLight?.radius ?? 160) / TILE_PIXEL_SIZE;
          const hx = origin.x + radTiles;
          const hy = origin.y;
          if (Math.hypot(fracX - hx, fracY - hy) <= handleRadiusTiles * 1.3) {
            return {
              kind: 'arena-obj-handle',
              index: ui.selectedArenaObjectIndex,
              handleKind: 'light-radius',
            };
          }
        }
      }
    }

    if (allow('arena-obj')) {
      for (let i = placedObjects.length - 1; i >= 0; i--) {
        const obj = placedObjects[i];
        const t = rainWorldPxToTile(obj.x, obj.y, room.height, room.bufferTiles);
        if (Math.hypot(fracX - t.x, fracY - t.y) <= hitRadiusTiles * 1.25) {
          return { kind: 'arena-obj', index: i };
        }
      }
    }

    if (allow('ambient-sound')) {
      for (let i = ambientSounds.length - 1; i >= 0; i--) {
        const snd = ambientSounds[i];
        const sx = snd.spotX ?? snd.x;
        const sy = snd.spotY ?? snd.y;
        const t = rainWorldPxToTile(sx, sy, room.height, room.bufferTiles);
        if (Math.hypot(fracX - t.x, fracY - t.y) <= hitRadiusTiles * 1.25) {
          return { kind: 'ambient-sound', index: i };
        }
      }
    }
  }

  // 5. Props body hit test (front-most first by lowest depthOffset, then reverse index)
  if (allow('prop') && ui.layers.props.visible && !ui.layers.props.locked) {
    const sortedProps = room.props
      .map((p, idx) => ({ p, idx }))
      .sort((a, b) => a.p.depthOffset - b.p.depthOffset || b.idx - a.idx);
    for (const { p, idx } of sortedProps) {
      if (p.quad.length === 4 && pointInQuad(fracX, fracY, p.quad)) {
        return { kind: 'prop', index: idx };
      }
      if (p.rope && p.rope.points.length >= 2) {
        for (const pt of p.rope.points) {
          if (Math.hypot(fracX - pt.x, fracY - pt.y) <= hitRadiusTiles) {
            return { kind: 'prop', index: idx };
          }
        }
      }
    }
  }

  // 6. Camera border / badge hit test (or body when `camera_move` tool active)
  if (allow('camera') && ui.layers.cameras.visible && !ui.layers.cameras.locked) {
    const borderTol = Math.max(0.85, 14 / Math.max(3, zoom));
    for (let i = room.cameras.length - 1; i >= 0; i--) {
      const cam = room.cameras[i];
      const w = cam.width || CAMERA_SIZE.width;
      const h = cam.height || CAMERA_SIZE.height;
      const inOuter =
        fracX >= cam.x - borderTol &&
        fracX <= cam.x + w + borderTol &&
        fracY >= cam.y - borderTol &&
        fracY <= cam.y + h + borderTol;
      if (!inOuter) continue;

      if (ui.activeTool === 'camera_move') {
        return { kind: 'camera', index: i };
      }
      // In select_marquee mode, hit camera header pill or border edge so interior clicks can marquee!
      const onBadge =
        fracX >= cam.x && fracX <= cam.x + 8 && fracY >= cam.y && fracY <= cam.y + 3;
      const onBorder =
        Math.abs(fracX - cam.x) <= borderTol ||
        Math.abs(fracX - (cam.x + w)) <= borderTol ||
        Math.abs(fracY - cam.y) <= borderTol ||
        Math.abs(fracY - (cam.y + h)) <= borderTol;
      if (onBadge || onBorder) {
        return { kind: 'camera', index: i };
      }
    }
  }

  return null;
}

// ============================================================================
// Pointer Event Payload Passed from ArenaCanvas
// ============================================================================

export interface CanvasPointerContext {
  screenX: number;
  screenY: number;
  fracX: number;
  fracY: number;
  tileX: number;
  tileY: number;
  button: number;
  shiftKey: boolean;
  altKey: boolean;
  ctrlKey: boolean;
  room: ArenaRoomPayload;
  interaction: ToolInteractionState;
}

function addGeoBrushStamp(
  drag: Extract<ActiveDragState, { kind: 'geo_stroke' }>,
  cx: number,
  cy: number,
  room: ArenaRoomPayload,
  shiftKey: boolean
): void {
  const ui = useUIStore.getState();
  const isErase = drag.isRightClick || drag.mode === 'eraser';
  const size =
    drag.mode === 'slope' || drag.mode === 'platform' ? 1 : ui.brushSize;
  const cells = getBrushCells(
    cx,
    cy,
    size,
    ui.brushShape,
    room.width,
    room.height,
    false
  );

  const pickGeo = (x: number, y: number): GeoTypeId => {
    if (isErase) return GEO_TYPE.AIR;
    if (drag.mode === 'platform') return GEO_TYPE.PLATFORM;
    if (drag.mode === 'glass') return GEO_TYPE.GLASS;
    if (drag.mode === 'slope') {
      if (!shiftKey && isSlopeGeo(ui.activeGeo)) return ui.activeGeo;
      return computeAutoSlope(room, drag.layer, x, y, ui.activeGeo);
    }
    return ui.activeGeo;
  };

  for (const c of cells) {
    const geo = pickGeo(c.x, c.y);
    drag.cells.set(`${c.x},${c.y}`, { x: c.x, y: c.y, geo });
    if (ui.symmetryX) {
      const mx = room.width - 1 - c.x;
      if (mx >= 0 && mx < room.width) {
        const mirroredGeo = flipGeoHorizontal(geo);
        drag.cells.set(`${mx},${c.y}`, { x: mx, y: c.y, geo: mirroredGeo });
      }
    }
  }
}

function canPaintMaterialAt(
  room: ArenaRoomPayload,
  layer: LayerIndex,
  x: number,
  y: number,
  solidOnly: boolean
): boolean {
  if (x < 0 || y < 0 || x >= room.width || y >= room.height) return false;
  if (!solidOnly) return true;
  return getGeoAt(room, layer, x, y) !== GEO_TYPE.AIR;
}

function addMaterialCell(
  drag: Extract<ActiveDragState, { kind: 'material_stroke' }>,
  x: number,
  y: number,
  room: ArenaRoomPayload,
  symmetryX: boolean
): void {
  if (canPaintMaterialAt(room, drag.layer, x, y, drag.solidOnly)) {
    drag.cells.set(`${x},${y}`, [x, y]);
  }
  if (symmetryX) {
    const mx = room.width - 1 - x;
    if (canPaintMaterialAt(room, drag.layer, mx, y, drag.solidOnly)) {
      drag.cells.set(`${mx},${y}`, [mx, y]);
    }
  }
}

function addMaterialStamp(
  drag: Extract<ActiveDragState, { kind: 'material_stroke' }>,
  cx: number,
  cy: number,
  room: ArenaRoomPayload
): void {
  const ui = useUIStore.getState();
  const cells = getBrushCells(
    cx,
    cy,
    ui.brushSize,
    ui.brushShape,
    room.width,
    room.height,
    ui.symmetryX
  );
  for (const c of cells) {
    if (canPaintMaterialAt(room, drag.layer, c.x, c.y, drag.solidOnly)) {
      drag.cells.set(`${c.x},${c.y}`, [c.x, c.y]);
    }
  }
}

function rebuildMaterialShapeCells(
  drag: Extract<ActiveDragState, { kind: 'material_stroke' }>,
  endX: number,
  endY: number,
  room: ArenaRoomPayload,
  shiftKey: boolean
): void {
  const ui = useUIStore.getState();
  drag.cells.clear();
  let tx = endX;
  let ty = endY;

  if (shiftKey && (drag.mode === 'rect' || drag.mode === 'rect_hollow' || drag.mode === 'ellipse')) {
    const dx = tx - drag.startTile.x;
    const dy = ty - drag.startTile.y;
    const side = Math.max(Math.abs(dx), Math.abs(dy));
    tx = Math.max(0, Math.min(room.width - 1, drag.startTile.x + Math.sign(dx || 1) * side));
    ty = Math.max(0, Math.min(room.height - 1, drag.startTile.y + Math.sign(dy || 1) * side));
  }

  let pts: Array<{ x: number; y: number }> = [];
  if (drag.mode === 'rect' || drag.mode === 'rect_hollow') {
    pts = getRectCells(
      drag.startTile.x,
      drag.startTile.y,
      tx,
      ty,
      drag.mode === 'rect_hollow',
      room.width,
      room.height
    );
  } else if (drag.mode === 'ellipse') {
    pts = getEllipseCells(drag.startTile.x, drag.startTile.y, tx, ty, room.width, room.height);
  } else if (drag.mode === 'line') {
    pts = getBresenhamLine(drag.startTile.x, drag.startTile.y, tx, ty);
  }

  for (const pt of pts) {
    addMaterialCell(drag, pt.x, pt.y, room, ui.symmetryX);
  }
}

function floodFillMaterialCells(
  room: ArenaRoomPayload,
  layer: LayerIndex,
  startX: number,
  startY: number,
  targetMaterial: string | null,
  solidOnly: boolean
): TileCoord[] {
  if (!canPaintMaterialAt(room, layer, startX, startY, solidOnly)) return [];
  const startGeoIsAir = getGeoAt(room, layer, startX, startY) === GEO_TYPE.AIR;
  const startMat = getMaterialAt(room, layer, startX, startY);
  if (startMat === targetMaterial) return [];

  const visited = new Uint8Array(room.width * room.height);
  const queue: number[] = [startX, startY];
  visited[startY * room.width + startX] = 1;
  const out: TileCoord[] = [];
  const maxCells = 8000;

  for (let head = 0; head < queue.length && out.length < maxCells; head += 2) {
    const cx = queue[head];
    const cy = queue[head + 1];
    out.push([cx, cy]);

    const neighbors: Array<[number, number]> = [
      [cx + 1, cy],
      [cx - 1, cy],
      [cx, cy + 1],
      [cx, cy - 1],
    ];
    for (const [nx, ny] of neighbors) {
      if (nx < 0 || ny < 0 || nx >= room.width || ny >= room.height) continue;
      const idx = ny * room.width + nx;
      if (visited[idx]) continue;
      const nGeoIsAir = getGeoAt(room, layer, nx, ny) === GEO_TYPE.AIR;
      if (nGeoIsAir !== startGeoIsAir) continue;
      if (solidOnly && nGeoIsAir) continue;
      if (getMaterialAt(room, layer, nx, ny) !== startMat) continue;
      visited[idx] = 1;
      queue.push(nx, ny);
    }
  }
  return out;
}

function addEffectStamp(
  drag: Extract<ActiveDragState, { kind: 'effect_stroke' }>,
  cx: number,
  cy: number,
  room: ArenaRoomPayload
): void {
  const ui = useUIStore.getState();
  const effect = room.effects[drag.effectIndex];
  if (!effect) return;
  const cells = getBrushCells(
    cx,
    cy,
    ui.brushSize,
    ui.brushShape,
    room.width,
    room.height,
    ui.symmetryX,
    ui.brushHardness
  );
  for (const c of cells) {
    const key = `${c.x},${c.y}`;
    const existing = drag.cells.get(key)?.value ?? effect.matrix[c.y * room.width + c.x] ?? 0;
    let nextVal: number;
    if (drag.erase) {
      const drop = Math.max(10, Math.round(ui.effectIntensity * c.weight));
      nextVal = Math.max(0, existing - drop);
    } else {
      const target = Math.round(ui.effectIntensity * c.weight);
      nextVal = Math.min(100, Math.max(existing, target));
    }
    drag.cells.set(key, { x: c.x, y: c.y, value: nextVal });
  }
}

function pickRopePropName(): string {
  const ui = useUIStore.getState();
  const catalog = useArenaStore.getState().propsCatalog;
  if (ui.activeProp) {
    const found = catalog.find((p) => p.name === ui.activeProp);
    if (!found || found.rope || found.type.toLowerCase().includes('rope')) {
      return ui.activeProp;
    }
  }
  const firstRope = catalog.find((p) => p.rope != null);
  return firstRope?.name ?? 'Wire';
}

function hasAdjacentShortcut(room: ArenaRoomPayload, x: number, y: number): boolean {
  const checks: Array<[number, number]> = [
    [x, y],
    [x - 1, y],
    [x + 1, y],
    [x, y - 1],
    [x, y + 1],
  ];
  for (const [cx, cy] of checks) {
    if (cx < 0 || cy < 0 || cx >= room.width || cy >= room.height) continue;
    const objs = getObjectsAt(room, 1, cx, cy);
    if (objs.includes(OBJECT_TYPE.SHORTCUT)) return true;
  }
  return false;
}

function startEntityDrag(
  hit: HitTarget,
  ctx: CanvasPointerContext
): boolean {
  const ui = useUIStore.getState();
  const arena = useArenaStore.getState();
  const { room, fracX, fracY, interaction } = ctx;

  switch (hit.kind) {
    case 'pin': {
      ui.setSelectedPinId(hit.id);
      return true;
    }
    case 'prop': {
      const prop = room.props[hit.index];
      if (!prop) return false;
      ui.setSelectedPropIndex(hit.index);
      const copy: [Vec2, Vec2, Vec2, Vec2] = [
        { ...prop.quad[0] },
        { ...prop.quad[1] },
        { ...prop.quad[2] },
        { ...prop.quad[3] },
      ];
      interaction.activeDrag = {
        kind: 'prop_move',
        propIndex: hit.index,
        startFrac: { x: fracX, y: fracY },
        origQuad: copy,
        previewQuad: copy,
      };
      return true;
    }
    case 'prop-corner': {
      const prop = room.props[hit.index];
      if (!prop) return false;
      ui.setSelectedPropIndex(hit.index);
      const copy: [Vec2, Vec2, Vec2, Vec2] = [
        { ...prop.quad[0] },
        { ...prop.quad[1] },
        { ...prop.quad[2] },
        { ...prop.quad[3] },
      ];
      interaction.activeDrag = {
        kind: 'prop_corner',
        propIndex: hit.index,
        cornerIndex: hit.cornerIndex,
        origQuad: copy,
        previewQuad: copy,
      };
      return true;
    }
    case 'prop-rotate': {
      const prop = room.props[hit.index];
      if (!prop) return false;
      ui.setSelectedPropIndex(hit.index);
      const center = quadCentroid(prop.quad);
      const copy: [Vec2, Vec2, Vec2, Vec2] = [
        { ...prop.quad[0] },
        { ...prop.quad[1] },
        { ...prop.quad[2] },
        { ...prop.quad[3] },
      ];
      interaction.activeDrag = {
        kind: 'prop_rotate',
        propIndex: hit.index,
        center,
        startAngleRad: Math.atan2(fracY - center.y, fracX - center.x),
        origQuad: copy,
        previewQuad: copy,
      };
      return true;
    }
    case 'camera': {
      const cam = room.cameras[hit.index];
      if (!cam) return false;
      ui.setSelectedCameraIndex(hit.index);
      interaction.activeDrag = {
        kind: 'camera_move',
        cameraIndex: hit.index,
        startFrac: { x: fracX, y: fracY },
        origX: cam.x,
        origY: cam.y,
        previewX: cam.x,
        previewY: cam.y,
      };
      return true;
    }
    case 'camera-corner': {
      const cam = room.cameras[hit.index];
      if (!cam) return false;
      ui.setSelectedCameraIndex(hit.index);
      const origCorners = cam.corners.map((c) => ({ ...c }));
      interaction.activeDrag = {
        kind: 'camera_corner',
        cameraIndex: hit.index,
        cornerIndex: hit.cornerIndex,
        origCorners,
        previewCorners: origCorners.map((c) => ({ ...c })),
      };
      return true;
    }
    case 'arena-obj': {
      const obj = arena.settings?.settings.placedObjects[hit.index];
      if (!obj) return false;
      ui.setSelectedArenaObjectIndex(hit.index);
      const origin = rainWorldPxToTile(obj.x, obj.y, room.height, room.bufferTiles);
      interaction.activeDrag = {
        kind: 'arena_obj_move',
        objectIndex: hit.index,
        startFrac: { x: fracX, y: fracY },
        origX: origin.x,
        origY: origin.y,
        previewTileX: origin.x,
        previewTileY: origin.y,
      };
      return true;
    }
    case 'arena-obj-handle': {
      ui.setSelectedArenaObjectIndex(hit.index);
      interaction.activeDrag = {
        kind: 'arena_obj_handle',
        objectIndex: hit.index,
        handleKind: hit.handleKind,
        previewTileX: fracX,
        previewTileY: fracY,
      };
      return true;
    }
    case 'ambient-sound': {
      const snd = arena.settings?.settings.ambientSounds[hit.index];
      if (!snd) return false;
      const origin = rainWorldPxToTile(
        snd.spotX ?? snd.x,
        snd.spotY ?? snd.y,
        room.height,
        room.bufferTiles
      );
      interaction.activeDrag = {
        kind: 'ambient_sound_move',
        soundIndex: hit.index,
        previewTileX: origin.x,
        previewTileY: origin.y,
      };
      return true;
    }
  }
}

// ============================================================================
// Pointer Down Handler
// ============================================================================

export function handleToolPointerDown(ctx: CanvasPointerContext): void {
  const ui = useUIStore.getState();
  const arena = useArenaStore.getState();
  const { room, tileX, tileY, fracX, fracY, button, shiftKey, altKey, interaction } = ctx;

  // Close pending pin popover if user clicks elsewhere on canvas
  if (interaction.pendingPinPopover) {
    interaction.pendingPinPopover = null;
  }

  // Middle mouse or Spacebar held -> universal Pan!
  if (button === 1 || interaction.spaceHeld) {
    interaction.activeDrag = {
      kind: 'pan',
      startScreenX: ctx.screenX,
      startScreenY: ctx.screenY,
      startPanX: ui.viewport.panX,
      startPanY: ui.viewport.panY,
    };
    return;
  }

  const isRightClick = button === 2;
  const tool: EditorToolId = ui.activeTool;
  const clampedX = clampTile(tileX, room.width);
  const clampedY = clampTile(tileY, room.height);
  const inBounds = tileX >= 0 && tileY >= 0 && tileX < room.width && tileY < room.height;

  switch (tool) {
    case 'pan': {
      if (altKey) {
        ui.setZoom(ui.viewport.zoom * 0.8);
        return;
      }
      interaction.activeDrag = {
        kind: 'pan',
        startScreenX: ctx.screenX,
        startScreenY: ctx.screenY,
        startPanX: ui.viewport.panX,
        startPanY: ui.viewport.panY,
      };
      return;
    }

    case 'select_marquee': {
      if (isRightClick) {
        ui.clearSelection();
        return;
      }
      if (!shiftKey) {
        const hit = hitTestEntities(fracX, fracY, ui.viewport.zoom, room);
        if (hit && startEntityDrag(hit, ctx)) {
          return;
        }
      }
      ui.clearSelection();
      interaction.activeDrag = {
        kind: 'marquee',
        startX: clampedX,
        startY: clampedY,
        currentX: clampedX,
        currentY: clampedY,
      };
      ui.setMarquee({ x1: clampedX, y1: clampedY, x2: clampedX, y2: clampedY });
      return;
    }

    case 'eyedropper': {
      if (!inBounds) return;
      const geo = getGeoAt(room, ui.activeLayer, tileX, tileY);
      const mat = getMaterialAt(room, ui.activeLayer, tileX, tileY);
      const tileHead = room.tilesSummary.tileHeads.find(
        (th) => th.layer === ui.activeLayer && th.x === tileX && th.y === tileY
      );
      const hitProp = hitTestEntities(fracX, fracY, ui.viewport.zoom, room, new Set(['prop']));
      const pickedParts: string[] = [];

      ui.setToolOptions({
        activeGeo: geo,
        ...(mat ? { activeMaterial: mat } : { activeMaterial: room.defaultMaterial }),
        ...(tileHead ? { activeTile: tileHead.name } : {}),
        ...(hitProp && hitProp.kind === 'prop' && room.props[hitProp.index]
          ? {
              activeProp: room.props[hitProp.index].name,
              propDepth: room.props[hitProp.index].depthOffset,
            }
          : {}),
      });

      pickedParts.push(`Geo #${geo}`);
      pickedParts.push(`Mat: ${mat ?? room.defaultMaterial}`);
      if (tileHead) pickedParts.push(`Tile: ${tileHead.name}`);
      if (hitProp && hitProp.kind === 'prop' && room.props[hitProp.index]) {
        pickedParts.push(`Prop: ${room.props[hitProp.index].name}`);
      }
      arena.showToast(`Sampled (${tileX}, ${tileY}) — ${pickedParts.join(' · ')}`, 'info');
      return;
    }

    case 'geo_brush':
    case 'geo_eraser':
    case 'geo_slope':
    case 'geo_platform':
    case 'geo_glass': {
      if (isLayerLockedWithToast(activeGeoLayerId(ui.activeLayer), `Layer ${ui.activeLayer}`)) {
        return;
      }
      const mode =
        tool === 'geo_eraser'
          ? 'eraser'
          : tool === 'geo_slope'
            ? 'slope'
            : tool === 'geo_platform'
              ? 'platform'
              : tool === 'geo_glass'
                ? 'glass'
                : 'brush';
      const drag: Extract<ActiveDragState, { kind: 'geo_stroke' }> = {
        kind: 'geo_stroke',
        layer: ui.activeLayer,
        mode,
        isRightClick,
        lastTile: { x: clampedX, y: clampedY },
        cells: new Map(),
      };
      addGeoBrushStamp(drag, clampedX, clampedY, room, shiftKey);
      interaction.activeDrag = drag;
      return;
    }

    case 'geo_rect': {
      if (isLayerLockedWithToast(activeGeoLayerId(ui.activeLayer), `Layer ${ui.activeLayer}`)) {
        return;
      }
      const shapeKind = altKey
        ? 'rect_hollow'
        : ui.activeShape === 'rect_hollow' ||
            ui.activeShape === 'ellipse' ||
            ui.activeShape === 'line' ||
            ui.activeShape === 'hill'
          ? ui.activeShape
          : 'rect';
      interaction.activeDrag = {
        kind: 'shape',
        layer: ui.activeLayer,
        shapeKind,
        geo: isRightClick ? GEO_TYPE.AIR : ui.activeGeo,
        startX: clampedX,
        startY: clampedY,
        currentX: clampedX,
        currentY: clampedY,
        isOrganic: shapeKind === 'hill',
      };
      return;
    }

    case 'geo_line': {
      if (isLayerLockedWithToast(activeGeoLayerId(ui.activeLayer), `Layer ${ui.activeLayer}`)) {
        return;
      }
      interaction.activeDrag = {
        kind: 'shape',
        layer: ui.activeLayer,
        shapeKind: 'line',
        geo: isRightClick ? GEO_TYPE.AIR : ui.activeGeo,
        startX: clampedX,
        startY: clampedY,
        currentX: clampedX,
        currentY: clampedY,
        isOrganic: false,
      };
      return;
    }

    case 'geo_fill': {
      if (!inBounds) return;
      if (isLayerLockedWithToast(activeGeoLayerId(ui.activeLayer), `Layer ${ui.activeLayer}`)) {
        return;
      }
      const targetGeo = isRightClick ? GEO_TYPE.AIR : ui.activeGeo;
      void arena.applyPatch(
        [
          {
            op: 'flood_fill',
            x: tileX,
            y: tileY,
            layer: ui.activeLayer,
            geo: targetGeo,
            ...(targetGeo === GEO_TYPE.AIR ? { material: null } : {}),
          },
        ],
        `Flood Fill on L${ui.activeLayer}`
      );
      return;
    }

    case 'organic_sculpt': {
      if (isLayerLockedWithToast(activeGeoLayerId(ui.activeLayer), `Layer ${ui.activeLayer}`)) {
        return;
      }
      interaction.activeDrag = {
        kind: 'shape',
        layer: ui.activeLayer,
        shapeKind: shiftKey ? 'arch' : 'hill',
        geo: isRightClick ? GEO_TYPE.AIR : GEO_TYPE.SOLID,
        startX: clampedX,
        startY: clampedY,
        currentX: clampedX,
        currentY: clampedY,
        isOrganic: true,
      };
      return;
    }

    case 'pole_v':
    case 'pole_h':
    case 'pole_cross': {
      if (isLayerLockedWithToast(activeGeoLayerId(ui.activeLayer), `Layer ${ui.activeLayer}`)) {
        return;
      }
      const direction = tool === 'pole_v' ? 'v' : tool === 'pole_h' ? 'h' : 'cross';
      const drag: Extract<ActiveDragState, { kind: 'pole_stroke' }> = {
        kind: 'pole_stroke',
        layer: ui.activeLayer,
        direction,
        remove: isRightClick || altKey,
        startTile: { x: clampedX, y: clampedY },
        lastTile: { x: clampedX, y: clampedY },
        cells: new Map([[`${clampedX},${clampedY}`, [clampedX, clampedY]]]),
      };
      if (ui.symmetryX) {
        const mx = room.width - 1 - clampedX;
        drag.cells.set(`${mx},${clampedY}`, [mx, clampedY]);
      }
      interaction.activeDrag = drag;
      return;
    }

    case 'object_brush': {
      if (isLayerLockedWithToast(activeGeoLayerId(ui.activeLayer), `Layer ${ui.activeLayer}`)) {
        return;
      }
      const drag: Extract<ActiveDragState, { kind: 'object_stroke' }> = {
        kind: 'object_stroke',
        layer: ui.activeLayer,
        objectId: ui.activeObject,
        remove: isRightClick || altKey,
        manhattan: ui.activeObject === OBJECT_TYPE.SHORTCUT,
        lastTile: { x: clampedX, y: clampedY },
        cells: new Map([[`${clampedX},${clampedY}`, [clampedX, clampedY]]]),
      };
      if (ui.symmetryX) {
        const mx = room.width - 1 - clampedX;
        drag.cells.set(`${mx},${clampedY}`, [mx, clampedY]);
      }
      interaction.activeDrag = drag;
      return;
    }

    case 'room_entrance': {
      if (!inBounds) return;
      if (isLayerLockedWithToast('layer1', 'Layer 1') || isLayerLockedWithToast('shortcuts', 'Shortcuts')) {
        return;
      }
      void arena.applyPatch(
        [
          {
            op: 'apply_stamp',
            stampId: 'framed_room_entrance',
            x: tileX,
            y: tileY,
            facing: ui.entranceFacing,
            pipeLength: ui.stampPipeLength,
            material: ui.activeMaterial || null,
          },
        ],
        `Place Room Entrance (${tileX},${tileY})`
      );
      return;
    }

    case 'creature_den': {
      if (!inBounds) return;
      if (isLayerLockedWithToast('layer1', 'Layer 1') || isLayerLockedWithToast('shortcuts', 'Shortcuts')) {
        return;
      }
      void arena.applyPatch(
        [
          {
            op: 'apply_stamp',
            stampId: 'creature_den_pipe',
            x: tileX,
            y: tileY,
            facing: ui.entranceFacing,
            pipeLength: ui.stampPipeLength,
            material: ui.activeMaterial || null,
          },
        ],
        `Place Creature Den (${tileX},${tileY})`
      );
      return;
    }

    case 'shortcut_entrance': {
      if (!inBounds) return;
      if (isLayerLockedWithToast('layer1', 'Layer 1') || isLayerLockedWithToast('shortcuts', 'Shortcuts')) {
        return;
      }
      void arena.applyPatch(
        [
          {
            op: 'apply_stamp',
            stampId: 'shortcut_entrance_collar',
            x: tileX,
            y: tileY,
            facing: ui.entranceFacing,
            material: ui.activeMaterial || null,
          },
        ],
        `Place Shortcut Mouth (${tileX},${tileY})`
      );
      return;
    }

    case 'shortcut_path': {
      if (isLayerLockedWithToast('layer1', 'Layer 1') || isLayerLockedWithToast('shortcuts', 'Shortcuts')) {
        return;
      }
      // 2-point Auto-Route when in auto_route sub-mode or Shift-clicked
      if (!isRightClick && (ui.entranceSubTool === 'auto_route' || shiftKey || interaction.twoPointAnchor?.tool === 'auto_route')) {
        if (!inBounds) return;
        if (!interaction.twoPointAnchor || interaction.twoPointAnchor.tool !== 'auto_route') {
          interaction.twoPointAnchor = { tool: 'auto_route', x: tileX, y: tileY };
          arena.showToast('Shortcut Auto-Route: click destination tile (Esc to cancel)', 'info');
          return;
        }
        const start = interaction.twoPointAnchor;
        interaction.twoPointAnchor = null;
        void arena.applyPatch(
          [
            {
              op: 'auto_route_shortcut',
              startX: Math.trunc(start.x),
              startY: Math.trunc(start.y),
              endX: tileX,
              endY: tileY,
              endpointType: 'shortcut_entrance',
              ensureCollars: true,
            },
          ],
          `Auto-Route Shortcut (${Math.trunc(start.x)},${Math.trunc(start.y)})→(${tileX},${tileY})`
        );
        return;
      }

      // Freehand orthogonal Manhattan shortcut path drag
      interaction.activeDrag = {
        kind: 'object_stroke',
        layer: 1,
        objectId: OBJECT_TYPE.SHORTCUT,
        remove: isRightClick || altKey,
        manhattan: true,
        lastTile: { x: clampedX, y: clampedY },
        cells: new Map([[`${clampedX},${clampedY}`, [clampedX, clampedY]]]),
      };
      return;
    }

    case 'whack_a_mole': {
      if (!inBounds) return;
      if (isLayerLockedWithToast('layer1', 'Layer 1') || isLayerLockedWithToast('shortcuts', 'Shortcuts')) {
        return;
      }
      if (isRightClick || altKey) {
        void arena.applyPatch(
          [{ op: 'set_cell', x: tileX, y: tileY, layer: 1, removeObjects: [OBJECT_TYPE.WHACK_A_MOLE_HOLE] }],
          'Remove Whack-a-Mole Hole'
        );
        return;
      }
      if (hasAdjacentShortcut(room, tileX, tileY)) {
        void arena.applyPatch(
          [{ op: 'set_cell', x: tileX, y: tileY, layer: 1, geo: GEO_TYPE.SOLID, addObjects: [OBJECT_TYPE.WHACK_A_MOLE_HOLE] }],
          `Place Whack-a-Mole Endpoint (${tileX},${tileY})`
        );
      } else {
        void arena.applyPatch(
          [
            {
              op: 'build_shortcut',
              entranceX: tileX,
              entranceY: tileY,
              openSide: ui.entranceFacing,
              endpointType: 'whack_a_mole_hole',
              length: ui.stampPipeLength,
            },
          ],
          `Build Whack-a-Mole Hole (${tileX},${tileY})`
        );
      }
      return;
    }

    case 'garbage_worm': {
      if (!inBounds) return;
      if (isLayerLockedWithToast('layer1', 'Layer 1') || isLayerLockedWithToast('shortcuts', 'Shortcuts')) {
        return;
      }
      void arena.applyPatch(
        [
          {
            op: 'set_cell',
            x: tileX,
            y: tileY,
            layer: 1,
            ...(isRightClick || altKey
              ? { removeObjects: [OBJECT_TYPE.GARBAGE_WORM] }
              : { addObjects: [OBJECT_TYPE.GARBAGE_WORM] }),
          },
        ],
        isRightClick || altKey ? 'Remove Garbage Worm Hole' : `Place Garbage Worm Hole (${tileX},${tileY})`
      );
      return;
    }

    case 'scavenger_hole': {
      if (!inBounds) return;
      if (isLayerLockedWithToast('layer1', 'Layer 1') || isLayerLockedWithToast('shortcuts', 'Shortcuts')) {
        return;
      }
      if (isRightClick || altKey) {
        void arena.applyPatch(
          [{ op: 'set_cell', x: tileX, y: tileY, layer: 1, removeObjects: [OBJECT_TYPE.SCAVENGER_HOLE] }],
          'Remove Scavenger Hole'
        );
        return;
      }
      if (hasAdjacentShortcut(room, tileX, tileY)) {
        void arena.applyPatch(
          [{ op: 'set_cell', x: tileX, y: tileY, layer: 1, geo: GEO_TYPE.SOLID, addObjects: [OBJECT_TYPE.SCAVENGER_HOLE] }],
          `Place Scavenger Hole Endpoint (${tileX},${tileY})`
        );
      } else {
        void arena.applyPatch(
          [
            {
              op: 'build_shortcut',
              entranceX: tileX,
              entranceY: tileY,
              openSide: ui.entranceFacing,
              endpointType: 'scavenger_hole',
              length: ui.stampPipeLength,
            },
          ],
          `Build Scavenger Hole (${tileX},${tileY})`
        );
      }
      return;
    }

    case 'stamp': {
      if (!inBounds) return;
      if (isLayerLockedWithToast('layer1', 'Layer 1')) return;
      void arena.applyPatch(
        [
          {
            op: 'apply_stamp',
            stampId: ui.activeStampId,
            x: tileX,
            y: tileY,
            facing: ui.entranceFacing,
            flipX: ui.stampFlipX,
            flipY: ui.stampFlipY,
            layer: ui.activeLayer,
            material: ui.activeMaterial || null,
            pipeLength: ui.stampPipeLength,
          },
        ],
        `Stamp ${ui.activeStampId} (${tileX},${tileY})`
      );
      return;
    }

    case 'material_brush': {
      if (isLayerLockedWithToast(activeGeoLayerId(ui.activeLayer), `Layer ${ui.activeLayer}`)) {
        return;
      }
      const targetMat = isRightClick || altKey ? null : ui.activeMaterial || room.defaultMaterial;
      const solidOnly = ui.materialSolidOnly && targetMat !== null;

      if (ui.materialPaintMode === 'fill') {
        if (solidOnly && getGeoAt(room, ui.activeLayer, clampedX, clampedY) === GEO_TYPE.AIR) {
          arena.showToast(
            `Cell is Air on L${ui.activeLayer} — press 2 for L2 wall or turn off Solid Only`,
            'info'
          );
          return;
        }
        const cells = floodFillMaterialCells(
          room,
          ui.activeLayer,
          clampedX,
          clampedY,
          targetMat,
          solidOnly
        );
        if (cells.length > 0) {
          void arena.applyPatch(
            [
              {
                op: 'paint_material_cells',
                layer: ui.activeLayer,
                material: targetMat,
                cells,
              },
            ],
            targetMat
              ? `Fill ${targetMat} (${cells.length} cells) L${ui.activeLayer}`
              : `Clear Material Fill (${cells.length} cells) L${ui.activeLayer}`
          );
        }
        return;
      }

      const drag: Extract<ActiveDragState, { kind: 'material_stroke' }> = {
        kind: 'material_stroke',
        mode: ui.materialPaintMode,
        layer: ui.activeLayer,
        material: targetMat,
        solidOnly,
        startTile: { x: clampedX, y: clampedY },
        lastTile: { x: clampedX, y: clampedY },
        cells: new Map(),
      };
      if (drag.mode === 'brush') {
        addMaterialStamp(drag, clampedX, clampedY, room);
      } else {
        rebuildMaterialShapeCells(drag, clampedX, clampedY, room, shiftKey);
      }
      interaction.activeDrag = drag;
      return;
    }

    case 'tile_place': {
      if (!inBounds) return;
      if (isLayerLockedWithToast(activeGeoLayerId(ui.activeLayer), `Layer ${ui.activeLayer}`)) {
        return;
      }
      if (isRightClick || altKey) {
        void arena.applyPatch(
          [
            {
              op: 'remove_tile',
              x: tileX,
              y: tileY,
              layer: ui.activeLayer,
              removeGeometry: shiftKey,
            },
          ],
          `Remove Tile (${tileX},${tileY})`
        );
        return;
      }
      if (!ui.activeTile) {
        arena.showToast('Pick a Tile from the Catalog panel first', 'info');
        return;
      }
      void arena.applyPatch(
        [
          {
            op: 'place_tile',
            tileName: ui.activeTile,
            x: tileX,
            y: tileY,
            layer: ui.activeLayer,
            mode: ui.tilePlaceMode,
          },
        ],
        `Place Tile ${ui.activeTile}`
      );
      return;
    }

    case 'prop_place': {
      if (isLayerLockedWithToast('props', 'Props Layer')) return;
      if (ui.propSubTool === 'rope') {
        handleRopeClick(ctx);
        return;
      }
      // Hit-test existing props & handles first for seamless Photoshop selection/transform
      const propHit = hitTestEntities(
        fracX,
        fracY,
        ui.viewport.zoom,
        room,
        new Set(['prop-rotate', 'prop-corner', 'prop'])
      );
      if (propHit && !isRightClick && !shiftKey) {
        startEntityDrag(propHit, ctx);
        return;
      }
      if (isRightClick && propHit && propHit.kind === 'prop') {
        void arena.applyPatch(
          [{ op: 'remove_prop', index: propHit.index }],
          `Remove Prop #${propHit.index}`
        );
        ui.setSelectedPropIndex(null);
        return;
      }
      if (!ui.activeProp) {
        arena.showToast('Select a Prop from the Catalog panel first', 'info');
        return;
      }
      const catalogProp = arena.propsCatalog.find((p) => p.name === ui.activeProp);
      const scale = Math.max(0.25, ui.propScale || 1);
      const baseW = Math.max(2, (catalogProp?.width ?? 4) * scale);
      const baseH = Math.max(2, (catalogProp?.height ?? 4) * scale);
      void arena
        .applyPatch(
          [
            {
              op: 'add_prop',
              name: ui.activeProp,
              x: Number(fracX.toFixed(2)),
              y: Number(fracY.toFixed(2)),
              width: Number(baseW.toFixed(2)),
              height: Number(baseH.toFixed(2)),
              rotationDeg: ui.propRotation,
              depthOffset: ui.propDepth,
            },
          ],
          `Add Prop ${ui.activeProp}`
        )
        .then((res) => {
          if (res && res.room.props.length > 0) {
            ui.setSelectedPropIndex(res.room.props.length - 1);
          }
        });
      return;
    }

    case 'rope_place': {
      if (isLayerLockedWithToast('props', 'Props Layer')) return;
      handleRopeClick(ctx);
      return;
    }

    case 'effect_brush': {
      if (isLayerLockedWithToast('effects', 'Effects Layer')) return;
      if (room.effects.length === 0) {
        arena.showToast('Add an Effect from the Catalog → Effects tab first', 'warning');
        return;
      }
      const effectIndex = Math.max(0, Math.min(room.effects.length - 1, ui.activeEffectIndex));
      const drag: Extract<ActiveDragState, { kind: 'effect_stroke' }> = {
        kind: 'effect_stroke',
        effectIndex,
        erase: isRightClick || altKey || ui.effectMode === 'erase',
        lastTile: { x: clampedX, y: clampedY },
        cells: new Map(),
      };
      addEffectStamp(drag, clampedX, clampedY, room);
      interaction.activeDrag = drag;
      return;
    }

    case 'lightmap_brush': {
      if (isLayerLockedWithToast('lightmap', 'Lightmap Layer')) return;
      const baseMode = ui.lightmapMode;
      const mode: 'light' | 'shadow' = isRightClick || altKey
        ? baseMode === 'light'
          ? 'shadow'
          : 'light'
        : baseMode;
      const radius = Math.max(1, ui.brushSize);
      interaction.activeDrag = {
        kind: 'lightmap_stroke',
        mode,
        radius,
        feather: ui.lightmapFeather,
        opacity: ui.lightmapOpacity,
        lastPt: { x: fracX, y: fracY },
        circles: [{ x: fracX, y: fracY, radius, mode, opacity: ui.lightmapOpacity }],
      };
      return;
    }

    case 'camera_move': {
      if (isLayerLockedWithToast('cameras', 'Cameras Layer')) return;
      if (!shiftKey && !isRightClick) {
        const camHit = hitTestEntities(
          fracX,
          fracY,
          ui.viewport.zoom,
          room,
          new Set(['camera-corner', 'camera'])
        );
        if (camHit && startEntityDrag(camHit, ctx)) {
          return;
        }
      }
      if (!isRightClick) {
        const cx = Math.max(0, Math.round(fracX - CAMERA_SIZE.width / 2));
        const cy = Math.max(0, Math.round(fracY - CAMERA_SIZE.height / 2));
        void arena
          .applyPatch([{ op: 'add_camera', x: cx, y: cy }], `Add Camera (${cx},${cy})`)
          .then((res) => {
            if (res && res.room.cameras.length > 0) {
              ui.setSelectedCameraIndex(res.room.cameras.length - 1);
            }
          });
      }
      return;
    }

    case 'water_level': {
      if (isLayerLockedWithToast('water', 'Water Layer')) return;
      const level = tileYToWaterLevel(fracY, room.height, room.bufferTiles);
      const belowPlayable = fracY > room.height - room.bufferTiles.bot + 0.5;
      interaction.activeDrag = {
        kind: 'water_drag',
        previewHasWater: !belowPlayable && level > 0,
        previewWaterLevel: belowPlayable ? 0 : level,
      };
      return;
    }

    case 'placed_object': {
      if (isLayerLockedWithToast('arenaObjects', 'Arena Objects Layer')) return;
      if (ui.arenaObjectKind === 'AmbientSound') {
        handleAmbientSoundDown(ctx);
        return;
      }
      if (!shiftKey) {
        const objHit = hitTestEntities(
          fracX,
          fracY,
          ui.viewport.zoom,
          room,
          new Set(['arena-obj-handle', 'arena-obj'])
        );
        if (objHit && !isRightClick) {
          startEntityDrag(objHit, ctx);
          return;
        }
        if (objHit && objHit.kind === 'arena-obj' && isRightClick) {
          void removeArenaPlacedObjectAt(objHit.index);
          return;
        }
      }
      if (!isRightClick) {
        void addArenaPlacedObjectAt(fracX, fracY, room);
      }
      return;
    }

    case 'ambient_sound': {
      if (isLayerLockedWithToast('arenaObjects', 'Arena Objects Layer')) return;
      handleAmbientSoundDown(ctx);
      return;
    }

    case 'feedback_pin': {
      if (isLayerLockedWithToast('pins', 'Feedback Pins Layer')) return;
      const pinHit = hitTestEntities(fracX, fracY, ui.viewport.zoom, room, new Set(['pin']));
      if (pinHit && pinHit.kind === 'pin') {
        ui.setSelectedPinId(pinHit.id);
        return;
      }
      if (!isRightClick && inBounds) {
        interaction.pendingPinPopover = {
          x: tileX,
          y: tileY,
          screenX: ctx.screenX,
          screenY: ctx.screenY,
        };
      }
      return;
    }

    default: {
      const _exhaustive: never = tool;
      void _exhaustive;
    }
  }
}

function handleRopeClick(ctx: CanvasPointerContext): void {
  const { fracX, fracY, interaction, button } = ctx;
  if (button === 2) {
    interaction.twoPointAnchor = null;
    return;
  }
  const ui = useUIStore.getState();
  const arena = useArenaStore.getState();

  if (!interaction.twoPointAnchor || interaction.twoPointAnchor.tool !== 'rope') {
    interaction.twoPointAnchor = { tool: 'rope', x: fracX, y: fracY };
    arena.showToast('Catenary Rope: click second anchor point (Esc to cancel)', 'info');
    return;
  }

  const start = interaction.twoPointAnchor;
  interaction.twoPointAnchor = null;
  const propName = pickRopePropName();
  void arena
    .applyPatch(
      [
        {
          op: 'add_hanging_rope',
          propName,
          x1: Number(start.x.toFixed(2)),
          y1: Number(start.y.toFixed(2)),
          x2: Number(fracX.toFixed(2)),
          y2: Number(fracY.toFixed(2)),
          sag: ui.ropeSag,
          depthOffset: ui.propDepth,
          releaseMode: ui.ropeRelease,
        },
      ],
      `Add Rope ${propName}`
    )
    .then((res) => {
      if (res && res.room.props.length > 0) {
        ui.setSelectedPropIndex(res.room.props.length - 1);
      }
    });
}

function handleAmbientSoundDown(ctx: CanvasPointerContext): void {
  const { room, fracX, fracY, button, shiftKey } = ctx;
  const ui = useUIStore.getState();
  const isRightClick = button === 2;

  if (!shiftKey) {
    const sndHit = hitTestEntities(fracX, fracY, ui.viewport.zoom, room, new Set(['ambient-sound']));
    if (sndHit && sndHit.kind === 'ambient-sound') {
      if (isRightClick) {
        void removeArenaAmbientSoundAt(sndHit.index);
      } else {
        startEntityDrag(sndHit, ctx);
      }
      return;
    }
  }
  if (!isRightClick) {
    void addArenaAmbientSoundAt(fracX, fracY, room);
  }
}

async function addArenaPlacedObjectAt(
  fracX: number,
  fracY: number,
  room: ArenaRoomPayload
): Promise<void> {
  const arena = useArenaStore.getState();
  const ui = useUIStore.getState();
  const current = arena.settings?.settings;
  if (!current) {
    arena.showToast('Arena settings not loaded yet', 'warning');
    return;
  }
  const nextObj = createArenaPlacedObject(fracX, fracY, room, ui);
  const nextList = [...current.placedObjects, nextObj];
  await arena.saveSettings({
    settings: { ...current, placedObjects: nextList },
  });
  ui.setSelectedArenaObjectIndex(nextList.length - 1);
}

async function removeArenaPlacedObjectAt(index: number): Promise<void> {
  const arena = useArenaStore.getState();
  const ui = useUIStore.getState();
  const current = arena.settings?.settings;
  if (!current || index < 0 || index >= current.placedObjects.length) return;
  const nextList = current.placedObjects.filter((_, i) => i !== index);
  ui.setSelectedArenaObjectIndex(null);
  await arena.saveSettings({
    settings: { ...current, placedObjects: nextList },
  });
}

async function addArenaAmbientSoundAt(
  fracX: number,
  fracY: number,
  room: ArenaRoomPayload
): Promise<void> {
  const arena = useArenaStore.getState();
  const ui = useUIStore.getState();
  const current = arena.settings?.settings;
  if (!current) {
    arena.showToast('Arena settings not loaded yet', 'warning');
    return;
  }
  const nextSound: ArenaAmbientSound = createArenaAmbientSound(fracX, fracY, room, ui);
  await arena.saveSettings({
    settings: {
      ...current,
      ambientSounds: [...current.ambientSounds, nextSound],
    },
  });
}

async function removeArenaAmbientSoundAt(index: number): Promise<void> {
  const arena = useArenaStore.getState();
  const current = arena.settings?.settings;
  if (!current || index < 0 || index >= current.ambientSounds.length) return;
  await arena.saveSettings({
    settings: {
      ...current,
      ambientSounds: current.ambientSounds.filter((_, i) => i !== index),
    },
  });
}

// ============================================================================
// Pointer Move Handler (Zero Network Calls — 60 FPS Local Previews)
// ============================================================================

export function handleToolPointerMove(ctx: CanvasPointerContext): void {
  const ui = useUIStore.getState();
  const { room, tileX, tileY, fracX, fracY, shiftKey, interaction } = ctx;

  interaction.hoverTile = { x: tileX, y: tileY, fracX, fracY };

  const drag = interaction.activeDrag;
  if (!drag) {
    // Lightweight hover hit-test for cursor affordance & hover highlight
    interaction.hoverTarget = hitTestEntities(fracX, fracY, ui.viewport.zoom, room);
    return;
  }

  const clampedX = clampTile(tileX, room.width);
  const clampedY = clampTile(tileY, room.height);

  switch (drag.kind) {
    case 'pan': {
      const dx = ctx.screenX - drag.startScreenX;
      const dy = ctx.screenY - drag.startScreenY;
      ui.setPan(drag.startPanX + dx, drag.startPanY + dy);
      return;
    }

    case 'marquee': {
      drag.currentX = clampedX;
      drag.currentY = clampedY;
      const next: MarqueeRect = {
        x1: Math.min(drag.startX, clampedX),
        y1: Math.min(drag.startY, clampedY),
        x2: Math.max(drag.startX, clampedX),
        y2: Math.max(drag.startY, clampedY),
      };
      ui.setMarquee(next);
      return;
    }

    case 'geo_stroke': {
      const targetY =
        drag.mode === 'platform' && shiftKey ? drag.lastTile.y : clampedY;
      const line = getBresenhamLine(drag.lastTile.x, drag.lastTile.y, clampedX, targetY);
      for (const pt of line) {
        addGeoBrushStamp(drag, pt.x, pt.y, room, shiftKey);
      }
      drag.lastTile = { x: clampedX, y: targetY };
      return;
    }

    case 'material_stroke': {
      if (drag.mode === 'brush') {
        const line = getBresenhamLine(drag.lastTile.x, drag.lastTile.y, clampedX, clampedY);
        for (const pt of line) {
          addMaterialStamp(drag, pt.x, pt.y, room);
        }
      } else {
        rebuildMaterialShapeCells(drag, clampedX, clampedY, room, shiftKey);
      }
      drag.lastTile = { x: clampedX, y: clampedY };
      return;
    }

    case 'pole_stroke': {
      let tx = clampedX;
      let ty = clampedY;
      if (shiftKey || drag.direction === 'v') {
        if (drag.direction === 'v' && shiftKey) tx = drag.startTile.x;
      }
      if (drag.direction === 'h' && shiftKey) ty = drag.startTile.y;

      const line = getBresenhamLine(drag.lastTile.x, drag.lastTile.y, tx, ty);
      for (const pt of line) {
        drag.cells.set(`${pt.x},${pt.y}`, [pt.x, pt.y]);
        if (ui.symmetryX) {
          const mx = room.width - 1 - pt.x;
          drag.cells.set(`${mx},${pt.y}`, [mx, pt.y]);
        }
      }
      drag.lastTile = { x: tx, y: ty };
      return;
    }

    case 'object_stroke': {
      const pts = drag.manhattan
        ? getManhattanPath(drag.lastTile.x, drag.lastTile.y, clampedX, clampedY)
        : getBresenhamLine(drag.lastTile.x, drag.lastTile.y, clampedX, clampedY);
      for (const pt of pts) {
        drag.cells.set(`${pt.x},${pt.y}`, [pt.x, pt.y]);
        if (ui.symmetryX && !drag.manhattan) {
          const mx = room.width - 1 - pt.x;
          drag.cells.set(`${mx},${pt.y}`, [mx, pt.y]);
        }
      }
      drag.lastTile = { x: clampedX, y: clampedY };
      return;
    }

    case 'shape': {
      drag.currentX = clampedX;
      drag.currentY = clampedY;
      return;
    }

    case 'effect_stroke': {
      const line = getBresenhamLine(drag.lastTile.x, drag.lastTile.y, clampedX, clampedY);
      for (const pt of line) {
        addEffectStamp(drag, pt.x, pt.y, room);
      }
      drag.lastTile = { x: clampedX, y: clampedY };
      return;
    }

    case 'lightmap_stroke': {
      const dist = Math.hypot(fracX - drag.lastPt.x, fracY - drag.lastPt.y);
      const step = Math.max(0.45, drag.radius * 0.42);
      if (dist >= step) {
        const count = Math.ceil(dist / step);
        for (let i = 1; i <= count; i++) {
          const t = i / count;
          const sx = drag.lastPt.x + (fracX - drag.lastPt.x) * t;
          const sy = drag.lastPt.y + (fracY - drag.lastPt.y) * t;
          drag.circles.push({
            x: Number(sx.toFixed(2)),
            y: Number(sy.toFixed(2)),
            radius: drag.radius,
            mode: drag.mode,
            opacity: drag.opacity,
          });
        }
        drag.lastPt = { x: fracX, y: fracY };
      }
      return;
    }

    case 'prop_move': {
      const dx = fracX - drag.startFrac.x;
      const dy = fracY - drag.startFrac.y;
      drag.previewQuad = translateQuad(drag.origQuad, dx, dy);
      return;
    }

    case 'prop_corner': {
      const next: [Vec2, Vec2, Vec2, Vec2] = [
        { ...drag.origQuad[0] },
        { ...drag.origQuad[1] },
        { ...drag.origQuad[2] },
        { ...drag.origQuad[3] },
      ];
      next[drag.cornerIndex] = { x: fracX, y: fracY };
      drag.previewQuad = next;
      return;
    }

    case 'prop_rotate': {
      const curAngle = Math.atan2(fracY - drag.center.y, fracX - drag.center.x);
      let delta = curAngle - drag.startAngleRad;
      if (shiftKey) {
        const snap = (15 * Math.PI) / 180;
        delta = Math.round(delta / snap) * snap;
      }
      drag.previewQuad = rotateQuadAround(drag.origQuad, delta, drag.center);
      return;
    }

    case 'camera_move': {
      const dx = fracX - drag.startFrac.x;
      const dy = fracY - drag.startFrac.y;
      drag.previewX = Math.round((drag.origX + dx) * 2) / 2;
      drag.previewY = Math.round((drag.origY + dy) * 2) / 2;
      return;
    }

    case 'camera_corner': {
      const cam = room.cameras[drag.cameraIndex];
      if (!cam) return;
      const updated = computeCameraCornerFromPoint(cam, drag.cornerIndex, fracX, fracY);
      drag.previewCorners = drag.origCorners.map((c, i) =>
        i === drag.cornerIndex ? updated : { ...c }
      );
      return;
    }

    case 'water_drag': {
      const level = tileYToWaterLevel(fracY, room.height, room.bufferTiles);
      const belowPlayable = fracY > room.height - room.bufferTiles.bot + 0.5;
      drag.previewHasWater = !belowPlayable && level > 0;
      drag.previewWaterLevel = belowPlayable ? 0 : level;
      return;
    }

    case 'arena_obj_move': {
      const dx = fracX - drag.startFrac.x;
      const dy = fracY - drag.startFrac.y;
      drag.previewTileX = drag.origX + dx;
      drag.previewTileY = drag.origY + dy;
      return;
    }

    case 'arena_obj_handle':
    case 'ambient_sound_move': {
      drag.previewTileX = fracX;
      drag.previewTileY = fracY;
      return;
    }
  }
}

// ============================================================================
// Pointer Up Handler (Atomic Commit to Store / Backend)
// ============================================================================

export async function handleToolPointerUp(ctx: CanvasPointerContext): Promise<void> {
  const { room, interaction } = ctx;
  const drag = interaction.activeDrag;
  interaction.activeDrag = null;
  if (!drag) return;

  const arena = useArenaStore.getState();
  const ui = useUIStore.getState();

  switch (drag.kind) {
    case 'pan':
      return;

    case 'marquee': {
      if (drag.startX === drag.currentX && drag.startY === drag.currentY) {
        ui.setMarquee(null);
      }
      return;
    }

    case 'geo_stroke': {
      if (drag.cells.size === 0) return;
      const ops: ArenaPatchOp[] = [];
      const isEraser = drag.mode === 'eraser';

      if (isEraser) {
        // Remove tile heads touched by eraser on active layer
        for (const th of room.tilesSummary.tileHeads) {
          if (th.layer === drag.layer && drag.cells.has(`${th.x},${th.y}`)) {
            ops.push({
              op: 'remove_tile',
              x: th.x,
              y: th.y,
              layer: drag.layer,
              removeGeometry: false,
            });
          }
        }
      }

      for (const entry of drag.cells.values()) {
        const op: SetCellOp = {
          op: 'set_cell',
          x: entry.x,
          y: entry.y,
          layer: drag.layer,
          geo: entry.geo,
          ...(isEraser ? { setObjects: [], material: null } : {}),
        };
        ops.push(op);
      }

      const labelMap = {
        brush: `Brush (${drag.cells.size} cells) L${drag.layer}`,
        eraser: `Erase (${drag.cells.size} cells) L${drag.layer}`,
        slope: `Slope (${drag.cells.size} cells) L${drag.layer}`,
        platform: `Platform (${drag.cells.size} cells) L${drag.layer}`,
        glass: `Glass (${drag.cells.size} cells) L${drag.layer}`,
      };
      await arena.applyPatch(ops, labelMap[drag.mode]);
      return;
    }

    case 'material_stroke': {
      if (drag.cells.size === 0) {
        if (drag.solidOnly) {
          arena.showToast(
            `No solid cells on L${drag.layer} (press 2 for L2 background wall or disable Solid Only)`,
            'info'
          );
        }
        return;
      }
      await arena.applyPatch(
        [
          {
            op: 'paint_material_cells',
            layer: drag.layer,
            material: drag.material,
            cells: Array.from(drag.cells.values()),
          },
        ],
        drag.material
          ? `Paint ${drag.material} (${drag.mode}, ${drag.cells.size} cells) L${drag.layer}`
          : `Clear Material (${drag.mode}, ${drag.cells.size} cells) L${drag.layer}`
      );
      return;
    }

    case 'pole_stroke': {
      if (drag.cells.size === 0) return;
      const ops: ArenaPatchOp[] = Array.from(drag.cells.values()).map(([x, y]) => ({
        op: 'set_beam',
        layer: drag.layer,
        x,
        y,
        direction: drag.direction,
        remove: drag.remove,
      }));
      await arena.applyPatch(
        ops,
        `${drag.remove ? 'Remove' : 'Paint'} ${drag.direction.toUpperCase()} Pole (${ops.length})`
      );
      return;
    }

    case 'object_stroke': {
      if (drag.cells.size === 0) return;
      const ops: ArenaPatchOp[] = Array.from(drag.cells.values()).map(([x, y]) => ({
        op: 'set_cell',
        x,
        y,
        layer: drag.layer,
        ...(drag.remove
          ? { removeObjects: [drag.objectId] }
          : { addObjects: [drag.objectId] }),
      }));
      await arena.applyPatch(
        ops,
        `${drag.remove ? 'Remove' : 'Paint'} Object #${drag.objectId} (${ops.length})`
      );
      return;
    }

    case 'shape': {
      const x1 = Math.min(drag.startX, drag.currentX);
      const x2 = Math.max(drag.startX, drag.currentX);
      const y1 = Math.min(drag.startY, drag.currentY);
      const y2 = Math.max(drag.startY, drag.currentY);
      const w = x2 - x1 + 1;
      const h = y2 - y1 + 1;

      if (drag.isOrganic) {
        if (w < 3 && h < 3) {
          const rad = Math.max(3, ui.brushSize + 2);
          await arena.applyPatch(
            [
              {
                op: 'erode_edges',
                x1: Math.max(0, drag.startX - rad),
                y1: Math.max(0, drag.startY - rad),
                x2: Math.min(room.width - 1, drag.startX + rad),
                y2: Math.min(room.height - 1, drag.startY + rad),
                layers: [drag.layer],
                strength: 0.55,
                autoSlopes: true,
              },
            ],
            `Erode Edges L${drag.layer}`
          );
          return;
        }
        if (drag.shapeKind === 'arch') {
          const cx = Math.round((x1 + x2) / 2);
          const cy = Math.round((y1 + y2) / 2);
          await arena.applyPatch(
            [
              {
                op: 'carve_arch',
                cx,
                cy,
                radiusX: Math.max(2, Math.round(w / 2)),
                radiusY: Math.max(2, Math.round(h / 2)),
                style: 'round',
                layers: [drag.layer],
                autoSlopes: true,
              },
            ],
            `Carve Arch (${w}×${h}) L${drag.layer}`
          );
          return;
        }
        // Choose organic terrain edge closest to drag rectangle
        const distBot = room.height - 1 - y2;
        const distTop = y1;
        const distLeft = x1;
        const distRight = room.width - 1 - x2;
        const minDist = Math.min(distBot, distTop, distLeft, distRight);
        const edge: 'bottom' | 'top' | 'left' | 'right' =
          minDist === distTop
            ? 'top'
            : minDist === distLeft
              ? 'left'
              : minDist === distRight
                ? 'right'
                : 'bottom';
        await arena.applyPatch(
          [
            {
              op: 'organic_terrain',
              edge,
              x1,
              y1,
              x2,
              y2,
              minThickness: Math.max(1, Math.floor(Math.min(w, h) * 0.35)),
              maxThickness: Math.max(2, Math.floor(Math.min(w, h) * 0.9)),
              roughness: 0.55,
              layers: [drag.layer],
              material:
                ui.activeMaterial && ui.activeMaterial !== room.defaultMaterial
                  ? ui.activeMaterial
                  : null,
              autoSlopes: true,
            },
          ],
          `Organic Terrain (${w}×${h}) L${drag.layer}`
        );
        return;
      }

      if (drag.shapeKind === 'rect' || drag.shapeKind === 'rect_hollow') {
        const hollow = drag.shapeKind === 'rect_hollow';
        const ops: ArenaPatchOp[] = [
          {
            op: 'fill_rect',
            x1,
            y1,
            x2,
            y2,
            layer: drag.layer,
            geo: drag.geo,
            hollow,
          },
        ];
        if (ui.symmetryX) {
          ops.push({
            op: 'fill_rect',
            x1: room.width - 1 - x2,
            y1,
            x2: room.width - 1 - x1,
            y2,
            layer: drag.layer,
            geo: flipGeoHorizontal(drag.geo),
            hollow,
          });
        }
        await arena.applyPatch(
          ops,
          `${hollow ? 'Hollow Rect' : 'Rect'} ${w}×${h} L${drag.layer}`
        );
        return;
      }

      // Line or Ellipse
      const rawCells =
        drag.shapeKind === 'line'
          ? getBresenhamLine(drag.startX, drag.startY, drag.currentX, drag.currentY)
          : getEllipseCells(x1, y1, x2, y2, room.width, room.height);
      const cellMap = new Map<string, { x: number; y: number; geo: GeoTypeId }>();
      for (const pt of rawCells) {
        const stamped =
          drag.shapeKind === 'line' && ui.brushSize > 1
            ? getBrushCells(pt.x, pt.y, ui.brushSize, ui.brushShape, room.width, room.height, false)
            : [{ x: pt.x, y: pt.y, weight: 1 }];
        for (const s of stamped) {
          cellMap.set(`${s.x},${s.y}`, { x: s.x, y: s.y, geo: drag.geo });
          if (ui.symmetryX) {
            const mx = room.width - 1 - s.x;
            cellMap.set(`${mx},${s.y}`, { x: mx, y: s.y, geo: flipGeoHorizontal(drag.geo) });
          }
        }
      }
      const ops: SetCellOp[] = Array.from(cellMap.values()).map((c) => ({
        op: 'set_cell',
        x: c.x,
        y: c.y,
        layer: drag.layer,
        geo: c.geo,
      }));
      await arena.applyPatch(
        ops,
        `${drag.shapeKind === 'line' ? 'Line' : 'Ellipse'} (${ops.length} cells) L${drag.layer}`
      );
      return;
    }

    case 'effect_stroke': {
      if (drag.cells.size === 0) return;
      const cells: Array<[number, number, number]> = Array.from(drag.cells.values()).map((c) => [
        c.x,
        c.y,
        c.value,
      ]);
      const effName = room.effects[drag.effectIndex]?.name ?? `Effect #${drag.effectIndex}`;
      await arena.applyPatch(
        [{ op: 'paint_effect_cells', effectIndex: drag.effectIndex, cells }],
        `${drag.erase ? 'Erase' : 'Paint'} ${effName} (${cells.length} cells)`
      );
      return;
    }

    case 'lightmap_stroke': {
      if (drag.circles.length === 0) return;
      const ops: PaintLightmapCircleOp[] = drag.circles.map((c) => ({
        op: 'paint_lightmap_circle',
        x: c.x,
        y: c.y,
        radius: c.radius,
        feather: drag.feather,
        opacity: c.opacity,
        mode: c.mode,
      }));
      await arena.applyPatch(
        ops,
        `Lightmap ${drag.mode === 'light' ? 'Sunlit' : 'Shadow'} Stroke (${ops.length} dabs)`
      );
      return;
    }

    case 'prop_move':
    case 'prop_corner':
    case 'prop_rotate': {
      const quad = drag.previewQuad.map((p) => ({
        x: Number(p.x.toFixed(2)),
        y: Number(p.y.toFixed(2)),
      })) as [Vec2, Vec2, Vec2, Vec2];
      await arena.applyPatch(
        [{ op: 'update_prop', index: drag.propIndex, quad }],
        `Transform Prop #${drag.propIndex}`
      );
      return;
    }

    case 'camera_move': {
      await arena.applyPatch(
        [{ op: 'move_camera', index: drag.cameraIndex, x: drag.previewX, y: drag.previewY }],
        `Move Camera #${drag.cameraIndex}`
      );
      return;
    }

    case 'camera_corner': {
      await arena.applyPatch(
        [{ op: 'update_camera', index: drag.cameraIndex, corners: drag.previewCorners }],
        `Warp Camera #${drag.cameraIndex} Corner`
      );
      return;
    }

    case 'water_drag': {
      await arena.applyPatch(
        [
          {
            op: 'set_water',
            hasWater: drag.previewHasWater,
            waterLevel: drag.previewHasWater ? drag.previewWaterLevel : 0,
          },
        ],
        drag.previewHasWater
          ? `Set Water Level to ${drag.previewWaterLevel}`
          : 'Disable Water'
      );
      return;
    }

    case 'arena_obj_move': {
      const current = arena.settings?.settings;
      if (!current || !current.placedObjects[drag.objectIndex]) return;
      const px = tileToRainWorldPx(
        drag.previewTileX,
        drag.previewTileY,
        room.height,
        room.bufferTiles
      );
      const nextList = current.placedObjects.map((o, idx) =>
        idx === drag.objectIndex ? { ...o, x: px.x, y: px.y } : o
      );
      await arena.saveSettings({
        settings: { ...current, placedObjects: nextList },
      });
      return;
    }

    case 'arena_obj_handle': {
      const current = arena.settings?.settings;
      const target = current?.placedObjects[drag.objectIndex];
      if (!current || !target) return;

      const updated: ArenaPlacedObject = structuredClone(target);
      const tipPx = tileToRainWorldPx(
        drag.previewTileX,
        drag.previewTileY,
        room.height,
        room.bufferTiles
      );
      const dxPx = tipPx.x - target.x;
      const dyPx = tipPx.y - target.y;

      if (drag.handleKind === 'beam-end' && updated.lightBeam) {
        const q2Orig = updated.lightBeam.quadOffsets[2];
        const baseW = Math.max(40, Math.hypot(q2Orig.x, q2Orig.y) || 200);
        const startMidX = q2Orig.x / 2;
        const startMidY = q2Orig.y / 2;
        const vx = dxPx - startMidX;
        const vy = dyPx - startMidY;
        const len = Math.max(40, Math.hypot(vx, vy));
        const dirX = vx / len;
        const dirY = vy / len;
        const perpX = -dirY;
        const perpY = dirX;
        const halfW = baseW / 2;
        const endHalfW = halfW * 1.15;
        updated.lightBeam.quadOffsets = [
          { x: Math.round(dxPx - perpX * endHalfW), y: Math.round(dyPx - perpY * endHalfW) },
          { x: Math.round(dxPx + perpX * endHalfW), y: Math.round(dyPx + perpY * endHalfW) },
          { x: Math.round(perpX * baseW), y: Math.round(perpY * baseW) },
        ];
        updated.rawData = rebuildPlacedObjectRawData(updated);
      } else if (drag.handleKind === 'light-radius') {
        const newRadius = Math.max(20, Math.round(Math.hypot(dxPx, dyPx)));
        if (updated.lightSource) {
          updated.lightSource.radius = newRadius;
          updated.rawData = rebuildPlacedObjectRawData(updated);
        } else if (updated.spotLight) {
          updated.spotLight.radius = newRadius;
          updated.rawData = rebuildPlacedObjectRawData(updated);
        }
      }

      const nextList = current.placedObjects.map((o, idx) =>
        idx === drag.objectIndex ? updated : o
      );
      await arena.saveSettings({
        settings: { ...current, placedObjects: nextList },
      });
      return;
    }

    case 'ambient_sound_move': {
      const current = arena.settings?.settings;
      const snd = current?.ambientSounds[drag.soundIndex];
      if (!current || !snd) return;
      const px = tileToRainWorldPx(
        drag.previewTileX,
        drag.previewTileY,
        room.height,
        room.bufferTiles
      );
      const nextSounds = current.ambientSounds.map((s, idx) =>
        idx === drag.soundIndex
          ? {
              ...s,
              x: px.x,
              y: px.y,
              ...(s.kind === 'SPOT' ? { spotX: px.x, spotY: px.y } : {}),
            }
          : s
      );
      await arena.saveSettings({
        settings: { ...current, ambientSounds: nextSounds },
      });
      return;
    }
  }
}

export function cancelToolInteraction(interaction: ToolInteractionState): boolean {
  let cancelled = false;
  if (interaction.activeDrag) {
    interaction.activeDrag = null;
    cancelled = true;
  }
  if (interaction.twoPointAnchor) {
    interaction.twoPointAnchor = null;
    cancelled = true;
  }
  if (interaction.pendingPinPopover) {
    interaction.pendingPinPopover = null;
    cancelled = true;
  }
  return cancelled;
}

/**
 * Helper to compute live shape preview cells for the renderer.
 */
export function computeShapePreviewCells(
  drag: Extract<ActiveDragState, { kind: 'shape' }>,
  room: ArenaRoomPayload
): Array<{ x: number; y: number }> {
  const x1 = Math.min(drag.startX, drag.currentX);
  const x2 = Math.max(drag.startX, drag.currentX);
  const y1 = Math.min(drag.startY, drag.currentY);
  const y2 = Math.max(drag.startY, drag.currentY);

  if (drag.shapeKind === 'line') {
    return getBresenhamLine(drag.startX, drag.startY, drag.currentX, drag.currentY);
  }
  if (drag.shapeKind === 'ellipse' || drag.shapeKind === 'arch') {
    return getEllipseCells(x1, y1, x2, y2, room.width, room.height);
  }
  return getRectCells(x1, y1, x2, y2, drag.shapeKind === 'rect_hollow', room.width, room.height);
}

/**
 * Helper to get the effective preview camera (incorporating live drag offset/corners).
 */
export function getPreviewCamera(
  cam: RoomCamera,
  index: number,
  drag: ActiveDragState | null
): RoomCamera {
  if (drag?.kind === 'camera_move' && drag.cameraIndex === index) {
    return { ...cam, x: drag.previewX, y: drag.previewY };
  }
  if (drag?.kind === 'camera_corner' && drag.cameraIndex === index) {
    return { ...cam, corners: drag.previewCorners };
  }
  return cam;
}
