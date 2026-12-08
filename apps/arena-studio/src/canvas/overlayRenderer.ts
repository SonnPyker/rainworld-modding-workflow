/**
 * Overlay, shortcut graph, cameras, Arena objects, playtest heatmap, pins,
 * live interactive tool previews, marching ants, and rulers for ArenaCanvas.
 */

import {
  CAMERA_SIZE,
  CAMERA_WIDESCREEN_SIZE,
  GEO_TYPE,
  OBJECT_META,
  OBJECT_TYPE,
  PLAYTEST_CELL,
  rainWorldPxToTile,
  TILE_PIXEL_SIZE,
  type GeoTypeId,
  type ObjectTypeId,
} from '@shared/constants';
import { generateArenaStampOps } from '@shared/stamps';
import type {
  ArenaPlacedObject,
  ArenaRoomPayload,
  ArenaSettingsPayload,
  CatalogTile,
  FeedbackPin,
  LayerIndex,
  PlaytestResult,
  ShortcutTraceKind,
} from '@shared/types';
import type { UIStoreState } from '../store/useUIStore';
import {
  computeAutoSlope,
  computeCatenaryPoints,
  getBrushCells,
  getCameraBaseCorner,
  getCameraCornerHandlePos,
  getManhattanPath,
  isSlopeGeo,
  rainWorldDeltaPxToTiles,
  validateTilePlacement,
} from '../tools/geometryHelpers';
import {
  computeShapePreviewCells,
  getPreviewCamera,
  type ToolInteractionState,
} from '../tools/toolHandlers';
import { getArenaObjectVisual } from './materialColors';

export const RULER_SIZE = 22;

export interface ViewportTransform {
  zoom: number;
  panX: number;
  panY: number;
  rulerOffset: number;
}

export function tileToScreenX(tx: number, vp: ViewportTransform): number {
  return vp.rulerOffset + vp.panX + tx * vp.zoom;
}

export function tileToScreenY(ty: number, vp: ViewportTransform): number {
  return vp.rulerOffset + vp.panY + ty * vp.zoom;
}

export interface OverlayRenderInput {
  ctx: CanvasRenderingContext2D;
  width: number;
  height: number;
  vp: ViewportTransform;
  room: ArenaRoomPayload;
  settings: ArenaSettingsPayload | null;
  playtest: PlaytestResult | null;
  pins: FeedbackPin[];
  tilesCatalog: CatalogTile[];
  ui: UIStoreState;
  interaction: ToolInteractionState;
  timeMs: number;
  jumpPing: { x: number; y: number; startedAt: number } | null;
}

// ============================================================================
// Helper: Draw a Single Geometry Shape (Used by Stamp & Slope Ghost Previews)
// ============================================================================

export function traceGeoCellPath(
  ctx: CanvasRenderingContext2D,
  sx: number,
  sy: number,
  z: number,
  geo: GeoTypeId
): void {
  ctx.beginPath();
  switch (geo) {
    case GEO_TYPE.SLOPE_RIGHT_UP: // ◣ solid bottom-left
      ctx.moveTo(sx, sy);
      ctx.lineTo(sx, sy + z);
      ctx.lineTo(sx + z, sy + z);
      ctx.closePath();
      break;
    case GEO_TYPE.SLOPE_LEFT_UP: // ◢ solid bottom-right
      ctx.moveTo(sx + z, sy);
      ctx.lineTo(sx + z, sy + z);
      ctx.lineTo(sx, sy + z);
      ctx.closePath();
      break;
    case GEO_TYPE.SLOPE_RIGHT_DOWN: // ◤ solid top-left
      ctx.moveTo(sx, sy);
      ctx.lineTo(sx + z, sy);
      ctx.lineTo(sx, sy + z);
      ctx.closePath();
      break;
    case GEO_TYPE.SLOPE_LEFT_DOWN: // ◥ solid top-right
      ctx.moveTo(sx, sy);
      ctx.lineTo(sx + z, sy);
      ctx.lineTo(sx + z, sy + z);
      ctx.closePath();
      break;
    case GEO_TYPE.PLATFORM:
      ctx.rect(sx, sy, z, Math.max(2, z * 0.34));
      break;
    default:
      ctx.rect(sx, sy, z, z);
      break;
  }
}

// ============================================================================
// Layer 6: Shortcuts, Entrances, Dens, Poles & LevelObjects
// ============================================================================

function getTraceColor(kind: ShortcutTraceKind, valid: boolean): string {
  if (!valid || kind === 'invalid' || kind === 'dead_end' || kind === 'loop' || kind === 'too_long') {
    return '#ef4444';
  }
  switch (kind) {
    case 'Exit':
      return '#34d399';
    case 'Den':
      return '#fb923c';
    case 'InternalShortcut':
      return '#22d3ee';
    case 'WhackAMole':
      return '#a78bfa';
    case 'RegionTransportation':
      return '#fbbf24';
    default:
      return '#38bdf8';
  }
}

function drawShortcutsAndPolesLayer(input: OverlayRenderInput): void {
  const { ctx, vp, room, ui, interaction, timeMs } = input;
  const cfg = ui.layers.shortcuts;
  if (!cfg.visible || cfg.opacity <= 0) return;

  const z = vp.zoom;
  ctx.save();
  ctx.globalAlpha = cfg.opacity;

  // 1. Poles & LevelObjects across visible geometry layers
  for (const layerIndex of [3, 2, 1] as LayerIndex[]) {
    const lKey = layerIndex === 1 ? 'layer1' : layerIndex === 2 ? 'layer2' : 'layer3';
    if (!ui.layers[lKey].visible) continue;
    const layerData = room.layers.find((l) => l.layer === layerIndex);
    if (!layerData) continue;

    const layerAlpha = layerIndex === ui.activeLayer ? 1 : ui.onionSkin ? 0.45 : 0.72;
    ctx.globalAlpha = cfg.opacity * layerAlpha;

    for (const [ox, oy, objs] of layerData.objects) {
      const sx = tileToScreenX(ox, vp);
      const sy = tileToScreenY(oy, vp);
      drawCellObjects(ctx, sx, sy, z, objs, layerIndex);
    }
  }

  // Live optimistic preview for active pole_stroke or object_stroke
  const drag = interaction.activeDrag;
  if (drag?.kind === 'pole_stroke') {
    ctx.globalAlpha = cfg.opacity * 0.9;
    const objs: ObjectTypeId[] =
      drag.direction === 'v'
        ? [OBJECT_TYPE.VERTICAL_BEAM]
        : drag.direction === 'h'
          ? [OBJECT_TYPE.HORIZONTAL_BEAM]
          : [OBJECT_TYPE.HORIZONTAL_BEAM, OBJECT_TYPE.VERTICAL_BEAM];
    for (const [tx, ty] of drag.cells.values()) {
      const sx = tileToScreenX(tx, vp);
      const sy = tileToScreenY(ty, vp);
      if (drag.remove) {
        ctx.fillStyle = 'rgba(239, 68, 68, 0.32)';
        ctx.fillRect(sx, sy, z, z);
      } else {
        drawCellObjects(ctx, sx, sy, z, objs, drag.layer, '#22d3ee');
      }
    }
  } else if (drag?.kind === 'object_stroke') {
    ctx.globalAlpha = cfg.opacity * 0.92;
    for (const [tx, ty] of drag.cells.values()) {
      const sx = tileToScreenX(tx, vp);
      const sy = tileToScreenY(ty, vp);
      if (drag.remove) {
        ctx.fillStyle = 'rgba(239, 68, 68, 0.32)';
        ctx.fillRect(sx, sy, z, z);
      } else {
        drawCellObjects(ctx, sx, sy, z, [drag.objectId], drag.layer, '#38bdf8');
      }
    }
  }

  // 2. Live Node & Shortcut Graph (traced polylines + numbered badges)
  if (ui.showNodeGraph && room.nodes) {
    ctx.globalAlpha = cfg.opacity;
    const pulse = 0.65 + 0.35 * Math.sin(timeMs / 240);

    for (const trace of room.nodes.traces) {
      if (!trace.path || trace.path.length === 0) continue;
      const color = getTraceColor(trace.kind, trace.valid);
      ctx.save();
      ctx.strokeStyle = color;
      ctx.lineWidth = Math.max(2, z * 0.22);
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      if (!trace.valid) {
        ctx.globalAlpha = cfg.opacity * pulse;
        ctx.setLineDash([Math.max(4, z * 0.4), Math.max(3, z * 0.28)]);
      } else {
        ctx.shadowColor = color;
        ctx.shadowBlur = 6;
      }

      ctx.beginPath();
      for (let i = 0; i < trace.path.length; i++) {
        const [px, py] = trace.path[i];
        const cx = tileToScreenX(px + 0.5, vp);
        const cy = tileToScreenY(py + 0.5, vp);
        if (i === 0) ctx.moveTo(cx, cy);
        else ctx.lineTo(cx, cy);
      }
      ctx.stroke();

      // Subtle glowing dots at vertices
      ctx.shadowBlur = 0;
      ctx.setLineDash([]);
      ctx.fillStyle = color;
      const startPt = trace.path[0];
      const sx = tileToScreenX(startPt[0] + 0.5, vp);
      const sy = tileToScreenY(startPt[1] + 0.5, vp);
      ctx.beginPath();
      ctx.arc(sx, sy, Math.max(2.5, z * 0.22), 0, Math.PI * 2);
      ctx.fill();

      // Invalid badge
      if (!trace.valid && z >= 8) {
        drawPillBadge(ctx, sx, sy - Math.max(10, z * 0.7), '!', '#ef4444', '#ffffff');
      }
      ctx.restore();
    }

    // Crisp numbered node badges: E0/E1... (Player Exits), D0/D1... (Dens), SC (Scav)
    let exitNum = 0;
    let denNum = 0;
    let scavNum = 0;
    for (const node of room.nodes.nodes) {
      const targetPos = node.entrancePos ?? node.pos;
      const cx = tileToScreenX(targetPos[0] + 0.5, vp);
      const cy = tileToScreenY(targetPos[1] + 0.5, vp);

      if (node.type === 'Exit') {
        drawPillBadge(ctx, cx, cy, `E${exitNum++}`, '#059669', '#ecfdf5', '#34d399');
      } else if (node.type === 'Den') {
        drawPillBadge(ctx, cx, cy, `D${denNum++}`, '#c2410c', '#fff7ed', '#fb923c');
      } else if (node.type === 'RegionTransportation') {
        drawPillBadge(ctx, cx, cy, `SC${scavNum++}`, '#b45309', '#fffbeb', '#fbbf24');
      }
    }

    // Label internal shortcut entrances with crisp `S` badge
    for (const trace of room.nodes.traces) {
      if (trace.valid && trace.kind === 'InternalShortcut') {
        const cx = tileToScreenX(trace.start[0] + 0.5, vp);
        const cy = tileToScreenY(trace.start[1] + 0.5, vp);
        drawPillBadge(ctx, cx, cy, 'S', '#0e7490', '#ecfeff', '#22d3ee');
      } else if (trace.valid && trace.kind === 'WhackAMole') {
        const cx = tileToScreenX(trace.start[0] + 0.5, vp);
        const cy = tileToScreenY(trace.start[1] + 0.5, vp);
        drawPillBadge(ctx, cx, cy, 'W', '#6d28d9', '#f5f3ff', '#a78bfa');
      }
    }
  }

  ctx.restore();
}

function drawCellObjects(
  ctx: CanvasRenderingContext2D,
  sx: number,
  sy: number,
  z: number,
  objs: readonly ObjectTypeId[],
  layer: LayerIndex,
  overrideColor?: string
): void {
  const poleThickness = Math.max(1.8, z * 0.2);
  const poleColor =
    overrideColor ?? (layer === 1 ? '#f4f4f5' : layer === 2 ? '#a1a1aa' : '#71717a');

  for (const id of objs) {
    switch (id) {
      case OBJECT_TYPE.HORIZONTAL_BEAM: {
        ctx.fillStyle = poleColor;
        ctx.fillRect(sx, sy + (z - poleThickness) / 2, z, poleThickness);
        break;
      }
      case OBJECT_TYPE.VERTICAL_BEAM: {
        ctx.fillStyle = poleColor;
        ctx.fillRect(sx + (z - poleThickness) / 2, sy, poleThickness, z);
        break;
      }
      case OBJECT_TYPE.SHORTCUT: {
        ctx.fillStyle = overrideColor ?? '#38bdf8';
        ctx.beginPath();
        ctx.arc(sx + z / 2, sy + z / 2, Math.max(1.5, z * 0.17), 0, Math.PI * 2);
        ctx.fill();
        break;
      }
      case OBJECT_TYPE.ENTRANCE: {
        ctx.fillStyle = '#34d399';
        ctx.strokeStyle = '#064e3b';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(sx + z / 2, sy + z / 2, Math.max(3, z * 0.34), 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        break;
      }
      case OBJECT_TYPE.CREATURE_DEN: {
        ctx.fillStyle = '#f43f5e';
        ctx.strokeStyle = '#4c0519';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(sx + z / 2, sy + z / 2, Math.max(3, z * 0.34), 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        break;
      }
      case OBJECT_TYPE.WHACK_A_MOLE_HOLE: {
        ctx.strokeStyle = '#fb923c';
        ctx.lineWidth = Math.max(1.5, z * 0.14);
        ctx.beginPath();
        ctx.arc(sx + z / 2, sy + z / 2, Math.max(2.5, z * 0.32), 0, Math.PI * 2);
        ctx.stroke();
        break;
      }
      case OBJECT_TYPE.SCAVENGER_HOLE: {
        ctx.fillStyle = '#f59e0b';
        ctx.beginPath();
        ctx.moveTo(sx + z / 2, sy + z * 0.15);
        ctx.lineTo(sx + z * 0.85, sy + z / 2);
        ctx.lineTo(sx + z / 2, sy + z * 0.85);
        ctx.lineTo(sx + z * 0.15, sy + z / 2);
        ctx.closePath();
        ctx.fill();
        break;
      }
      case OBJECT_TYPE.HIVE: {
        ctx.fillStyle = 'rgba(250, 204, 21, 0.85)';
        ctx.beginPath();
        ctx.arc(sx + z * 0.35, sy + z * 0.4, Math.max(1.5, z * 0.18), 0, Math.PI * 2);
        ctx.arc(sx + z * 0.65, sy + z * 0.45, Math.max(1.5, z * 0.18), 0, Math.PI * 2);
        ctx.arc(sx + z * 0.5, sy + z * 0.68, Math.max(1.5, z * 0.18), 0, Math.PI * 2);
        ctx.fill();
        break;
      }
      case OBJECT_TYPE.WATERFALL: {
        ctx.strokeStyle = '#60a5fa';
        ctx.lineWidth = Math.max(1.2, z * 0.12);
        ctx.beginPath();
        ctx.moveTo(sx + z * 0.3, sy + z * 0.1);
        ctx.lineTo(sx + z * 0.3, sy + z * 0.9);
        ctx.moveTo(sx + z * 0.7, sy + z * 0.1);
        ctx.lineTo(sx + z * 0.7, sy + z * 0.9);
        ctx.stroke();
        break;
      }
      case OBJECT_TYPE.WORM_GRASS: {
        ctx.strokeStyle = '#ef4444';
        ctx.lineWidth = Math.max(1.3, z * 0.12);
        ctx.beginPath();
        ctx.moveTo(sx + z * 0.25, sy + z);
        ctx.lineTo(sx + z * 0.18, sy + z * 0.2);
        ctx.moveTo(sx + z * 0.5, sy + z);
        ctx.lineTo(sx + z * 0.55, sy + z * 0.15);
        ctx.moveTo(sx + z * 0.78, sy + z);
        ctx.lineTo(sx + z * 0.84, sy + z * 0.25);
        ctx.stroke();
        break;
      }
      case OBJECT_TYPE.CRACK: {
        ctx.strokeStyle = '#cbd5e1';
        ctx.lineWidth = 1.25;
        ctx.beginPath();
        ctx.moveTo(sx + z * 0.2, sy + z * 0.2);
        ctx.lineTo(sx + z * 0.55, sy + z * 0.45);
        ctx.lineTo(sx + z * 0.35, sy + z * 0.65);
        ctx.lineTo(sx + z * 0.8, sy + z * 0.85);
        ctx.stroke();
        break;
      }
      case OBJECT_TYPE.FORBID_FLY_CHAIN: {
        ctx.strokeStyle = '#c084fc';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(sx + z * 0.2, sy + z * 0.2);
        ctx.lineTo(sx + z * 0.8, sy + z * 0.8);
        ctx.moveTo(sx + z * 0.8, sy + z * 0.2);
        ctx.lineTo(sx + z * 0.2, sy + z * 0.8);
        ctx.stroke();
        break;
      }
      case OBJECT_TYPE.GARBAGE_WORM:
      case OBJECT_TYPE.ROCK:
      case OBJECT_TYPE.SPEAR: {
        const meta = OBJECT_META[id];
        ctx.fillStyle = meta?.color ?? '#e4e4e7';
        ctx.fillRect(sx + z * 0.22, sy + z * 0.22, z * 0.56, z * 0.56);
        if (z >= 14 && meta) {
          ctx.fillStyle = '#09090b';
          ctx.font = `700 ${Math.max(8, Math.floor(z * 0.42))}px ui-monospace, monospace`;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(meta.badge, sx + z / 2, sy + z / 2 + 0.5);
        }
        break;
      }
      default:
        break;
    }
  }
}

// ============================================================================
// Layer 7: Cameras (`70×40` + Widescreen `68.3×38.4` + Corner Warp Handles)
// ============================================================================

function drawCamerasLayer(input: OverlayRenderInput): void {
  const { ctx, vp, room, ui, interaction } = input;
  const cfg = ui.layers.cameras;
  if (!cfg.visible || cfg.opacity <= 0) return;

  const z = vp.zoom;
  const drag = interaction.activeDrag;
  const showHandlesForAll = ui.activeTool === 'camera_move';

  ctx.save();
  ctx.globalAlpha = cfg.opacity;

  for (let i = 0; i < room.cameras.length; i++) {
    const cam = getPreviewCamera(room.cameras[i], i, drag);
    const isSelected = ui.selectedCameraIndex === i;
    const w = cam.width || CAMERA_SIZE.width;
    const h = cam.height || CAMERA_SIZE.height;
    const sx = tileToScreenX(cam.x, vp);
    const sy = tileToScreenY(cam.y, vp);
    const sw = w * z;
    const sh = h * z;

    // Outer 70×40 camera frame
    ctx.strokeStyle = isSelected ? '#22d3ee' : '#38bdf8';
    ctx.lineWidth = isSelected ? 2.2 : 1.4;
    ctx.strokeRect(sx, sy, sw, sh);

    // Subtle tint when selected
    if (isSelected) {
      ctx.fillStyle = 'rgba(34, 211, 238, 0.05)';
      ctx.fillRect(sx, sy, sw, sh);
    }

    // Inner widescreen safe-frame (68.3×38.4)
    const insetX = ((w - CAMERA_WIDESCREEN_SIZE.width) / 2) * z;
    const insetY = ((h - CAMERA_WIDESCREEN_SIZE.height) / 2) * z;
    ctx.save();
    ctx.strokeStyle = isSelected ? 'rgba(34, 211, 238, 0.65)' : 'rgba(148, 163, 184, 0.45)';
    ctx.lineWidth = 1;
    ctx.setLineDash([5, 4]);
    ctx.strokeRect(sx + insetX, sy + insetY, sw - insetX * 2, sh - insetY * 2);
    ctx.restore();

    // Warped quad polygon if any corner has non-zero offset
    const hasWarp = cam.corners?.some((c) => Math.abs(c.offset) > 0.01);
    if (hasWarp || isSelected || showHandlesForAll) {
      const warpPts = [0, 1, 2, 3].map((ci) => getCameraCornerHandlePos(cam, ci));
      if (hasWarp) {
        ctx.save();
        ctx.strokeStyle = '#f59e0b';
        ctx.lineWidth = 1.4;
        ctx.setLineDash([3, 3]);
        ctx.beginPath();
        warpPts.forEach((p, idx) => {
          const px = tileToScreenX(p.x, vp);
          const py = tileToScreenY(p.y, vp);
          if (idx === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        });
        ctx.closePath();
        ctx.stroke();
        ctx.restore();
      }

      if (isSelected || showHandlesForAll) {
        for (let ci = 0; ci < 4; ci++) {
          const base = getCameraBaseCorner(cam, ci);
          const hp = warpPts[ci];
          const bx = tileToScreenX(base.x, vp);
          const by = tileToScreenY(base.y, vp);
          const hx = tileToScreenX(hp.x, vp);
          const hy = tileToScreenY(hp.y, vp);

          // Stem from corner to warp handle
          ctx.strokeStyle = '#f59e0b';
          ctx.lineWidth = 1.25;
          ctx.beginPath();
          ctx.moveTo(bx, by);
          ctx.lineTo(hx, hy);
          ctx.stroke();

          ctx.fillStyle = '#18191c';
          ctx.strokeStyle = '#f59e0b';
          ctx.lineWidth = 1.8;
          ctx.beginPath();
          ctx.arc(hx, hy, 5, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
        }
      }
    }

    // Numbered badge at top-left
    const label = `Cam ${i}`;
    ctx.font = '600 11px ui-monospace, monospace';
    const textW = ctx.measureText(label).width;
    const padX = 6;
    const badgeH = 18;
    ctx.fillStyle = isSelected ? '#0891b2' : 'rgba(15, 23, 42, 0.88)';
    ctx.strokeStyle = isSelected ? '#67e8f9' : '#38bdf8';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.roundRect(sx + 4, sy + 4, textW + padX * 2, badgeH, 4);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#f8fafc';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, sx + 4 + padX, sy + 4 + badgeH / 2 + 0.5);
  }

  ctx.restore();
}

// ============================================================================
// Layer 8: Arena PlacedObjects & AmbientSounds
// ============================================================================

function drawArenaObjectsLayer(input: OverlayRenderInput): void {
  const { ctx, vp, room, settings, ui, interaction } = input;
  const cfg = ui.layers.arenaObjects;
  if (!cfg.visible || cfg.opacity <= 0 || !settings) return;

  const z = vp.zoom;
  const drag = interaction.activeDrag;
  const placedObjects = settings.settings.placedObjects ?? [];
  const ambientSounds = settings.settings.ambientSounds ?? [];

  ctx.save();
  ctx.globalAlpha = cfg.opacity;

  // 1. AmbientSounds (drawn underneath items/lights)
  for (let i = 0; i < ambientSounds.length; i++) {
    const snd = ambientSounds[i];
    let tilePos = rainWorldPxToTile(snd.spotX ?? snd.x, snd.spotY ?? snd.y, room.height, room.bufferTiles);
    if (drag?.kind === 'ambient_sound_move' && drag.soundIndex === i) {
      tilePos = { x: drag.previewTileX, y: drag.previewTileY };
    }
    const sx = tileToScreenX(tilePos.x, vp);
    const sy = tileToScreenY(tilePos.y, vp);

    if (snd.kind === 'SPOT') {
      const radPx =
        Math.hypot(snd.handleX ?? 160, snd.handleY ?? 0) / TILE_PIXEL_SIZE;
      const radScreen = Math.max(14, radPx * z);
      ctx.save();
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.65)';
      ctx.fillStyle = 'rgba(56, 189, 248, 0.08)';
      ctx.lineWidth = 1.4;
      ctx.setLineDash([5, 4]);
      ctx.beginPath();
      ctx.arc(sx, sy, radScreen, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }
    drawPillBadge(ctx, sx, sy, `♪ ${snd.kind.slice(0, 3)}`, '#0369a1', '#e0f2fe', '#38bdf8');
  }

  // 2. PlacedObjects
  for (let i = 0; i < placedObjects.length; i++) {
    const obj = placedObjects[i];
    const isSelected = ui.selectedArenaObjectIndex === i;
    let origin = rainWorldPxToTile(obj.x, obj.y, room.height, room.bufferTiles);
    if (drag?.kind === 'arena_obj_move' && drag.objectIndex === i) {
      origin = { x: drag.previewTileX, y: drag.previewTileY };
    }
    const ox = tileToScreenX(origin.x, vp);
    const oy = tileToScreenY(origin.y, vp);

    if (obj.lightBeam) {
      drawLightBeamObject(ctx, vp, obj, origin, isSelected, drag, i);
    } else if (obj.lightSource || obj.spotLight) {
      drawLightSourceObject(ctx, vp, obj, origin, isSelected, drag, i);
    } else {
      const subName =
        obj.multiplayerItem?.itemType ?? obj.insectGroup?.insectType ?? undefined;
      const vis = getArenaObjectVisual(obj.type, subName);
      drawPillBadge(
        ctx,
        ox,
        oy,
        vis.badge,
        isSelected ? '#0f172a' : 'rgba(24, 25, 28, 0.92)',
        vis.color,
        isSelected ? '#22d3ee' : vis.color
      );
      if (isSelected) {
        ctx.strokeStyle = '#22d3ee';
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.arc(ox, oy, 16, 0, Math.PI * 2);
        ctx.stroke();
      }
    }
  }

  ctx.restore();
}

function drawLightBeamObject(
  ctx: CanvasRenderingContext2D,
  vp: ViewportTransform,
  obj: ArenaPlacedObject,
  origin: { x: number; y: number },
  isSelected: boolean,
  drag: ToolInteractionState['activeDrag'],
  index: number
): void {
  const lb = obj.lightBeam;
  if (!lb) return;

  let [q0, q1, q2] = lb.quadOffsets;
  if (
    drag?.kind === 'arena_obj_handle' &&
    drag.objectIndex === index &&
    drag.handleKind === 'beam-end'
  ) {
    const dxPx = (drag.previewTileX - origin.x) * TILE_PIXEL_SIZE;
    const dyPx = -(drag.previewTileY - origin.y) * TILE_PIXEL_SIZE;
    const baseW = Math.max(40, Math.hypot(q2.x, q2.y) || 200);
    const vx = dxPx - q2.x / 2;
    const vy = dyPx - q2.y / 2;
    const len = Math.max(40, Math.hypot(vx, vy));
    const dirX = vx / len;
    const dirY = vy / len;
    const perpX = -dirY;
    const perpY = dirX;
    const endHalfW = (baseW / 2) * 1.15;
    q0 = { x: dxPx - perpX * endHalfW, y: dyPx - perpY * endHalfW };
    q1 = { x: dxPx + perpX * endHalfW, y: dyPx + perpY * endHalfW };
    q2 = { x: perpX * baseW, y: perpY * baseW };
  }

  const d0 = rainWorldDeltaPxToTiles(q0.x, q0.y);
  const d1 = rainWorldDeltaPxToTiles(q1.x, q1.y);
  const d2 = rainWorldDeltaPxToTiles(q2.x, q2.y);

  // Rain World LightBeam quad vertices: origin -> origin + d0 -> origin + d1 -> origin + d2
  const ox = tileToScreenX(origin.x, vp);
  const oy = tileToScreenY(origin.y, vp);
  const pA = { x: ox, y: oy };
  const pB = { x: tileToScreenX(origin.x + d0.x, vp), y: tileToScreenY(origin.y + d0.y, vp) };
  const pC = { x: tileToScreenX(origin.x + d1.x, vp), y: tileToScreenY(origin.y + d1.y, vp) };
  const pD = { x: tileToScreenX(origin.x + d2.x, vp), y: tileToScreenY(origin.y + d2.y, vp) };

  const startMidX = (pA.x + pD.x) / 2;
  const startMidY = (pA.y + pD.y) / 2;
  const tipX = (pB.x + pC.x) / 2;
  const tipY = (pB.y + pC.y) / 2;

  const grad = ctx.createLinearGradient(startMidX, startMidY, tipX, tipY);
  const tint = lb.color === 1 ? '34, 211, 238' : '251, 191, 36';
  grad.addColorStop(0, `rgba(${tint}, ${Math.min(0.42, (lb.alpha || 0.7) * 0.45)})`);
  grad.addColorStop(1, `rgba(${tint}, 0.03)`);

  ctx.save();
  ctx.fillStyle = grad;
  ctx.strokeStyle = isSelected ? '#22d3ee' : `rgba(${tint}, 0.65)`;
  ctx.lineWidth = isSelected ? 1.8 : 1.1;
  ctx.beginPath();
  ctx.moveTo(pA.x, pA.y);
  ctx.lineTo(pB.x, pB.y);
  ctx.lineTo(pC.x, pC.y);
  ctx.lineTo(pD.x, pD.y);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Origin badge
  drawPillBadge(ctx, ox, oy, 'LBM', '#78350f', '#fef3c7', isSelected ? '#22d3ee' : '#fbbf24');

  // Draggable beam end handle when selected
  if (isSelected) {
    ctx.strokeStyle = '#22d3ee';
    ctx.setLineDash([3, 3]);
    ctx.beginPath();
    ctx.moveTo(ox, oy);
    ctx.lineTo(tipX, tipY);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = '#18191c';
    ctx.strokeStyle = '#22d3ee';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(tipX, tipY, 5.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }
  ctx.restore();
}

function drawLightSourceObject(
  ctx: CanvasRenderingContext2D,
  vp: ViewportTransform,
  obj: ArenaPlacedObject,
  origin: { x: number; y: number },
  isSelected: boolean,
  drag: ToolInteractionState['activeDrag'],
  index: number
): void {
  const ox = tileToScreenX(origin.x, vp);
  const oy = tileToScreenY(origin.y, vp);
  let radTiles = (obj.lightSource?.radius ?? obj.spotLight?.radius ?? 160) / TILE_PIXEL_SIZE;
  if (
    drag?.kind === 'arena_obj_handle' &&
    drag.objectIndex === index &&
    drag.handleKind === 'light-radius'
  ) {
    radTiles = Math.max(1, Math.hypot(drag.previewTileX - origin.x, drag.previewTileY - origin.y));
  }
  const radScreen = Math.max(10, radTiles * vp.zoom);
  const isSpot = Boolean(obj.spotLight);
  const rgb = isSpot ? '125, 211, 252' : '253, 224, 71';

  ctx.save();
  const grad = ctx.createRadialGradient(ox, oy, 2, ox, oy, radScreen);
  grad.addColorStop(0, `rgba(${rgb}, 0.36)`);
  grad.addColorStop(0.55, `rgba(${rgb}, 0.14)`);
  grad.addColorStop(1, `rgba(${rgb}, 0)`);
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(ox, oy, radScreen, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = isSelected ? '#22d3ee' : `rgba(${rgb}, 0.55)`;
  ctx.lineWidth = isSelected ? 1.6 : 1;
  ctx.setLineDash([4, 4]);
  ctx.beginPath();
  ctx.arc(ox, oy, radScreen, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);

  drawPillBadge(
    ctx,
    ox,
    oy,
    isSpot ? 'SPT' : 'LGT',
    isSpot ? '#0c4a6e' : '#713f12',
    '#fef9c3',
    isSelected ? '#22d3ee' : `rgb(${rgb})`
  );

  if (isSelected) {
    const hx = ox + radScreen;
    const hy = oy;
    ctx.fillStyle = '#18191c';
    ctx.strokeStyle = '#22d3ee';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(hx, hy, 5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }
  ctx.restore();
}

// ============================================================================
// Layer 9: Playtest Reachability Heatmap
// ============================================================================

function drawPlaytestLayer(input: OverlayRenderInput): void {
  const { ctx, vp, room, playtest, ui, timeMs } = input;
  const cfg = ui.layers.playtest;
  if (!cfg.visible || cfg.opacity <= 0 || !playtest?.grid) return;

  const z = vp.zoom;
  const grid = playtest.grid;
  const pulse = 0.65 + 0.35 * Math.sin(timeMs / 260);

  ctx.save();
  ctx.globalAlpha = cfg.opacity;

  for (let y = 0; y < room.height; y++) {
    const rowOff = y * room.width;
    const sy = tileToScreenY(y, vp);
    for (let x = 0; x < room.width; x++) {
      const val = grid[rowOff + x];
      if (val === PLAYTEST_CELL.UNWALKABLE) continue;
      const sx = tileToScreenX(x, vp);
      if (val === PLAYTEST_CELL.REACHABLE) {
        ctx.fillStyle = 'rgba(16, 185, 129, 0.38)';
        ctx.fillRect(sx, sy, z, z);
      } else if (val === PLAYTEST_CELL.UNREACHABLE_STANDABLE) {
        ctx.fillStyle = 'rgba(249, 115, 22, 0.52)';
        ctx.fillRect(sx, sy, z, z);
      } else if (val === PLAYTEST_CELL.SOFTLOCK_PIT) {
        ctx.fillStyle = `rgba(239, 68, 68, ${0.48 + 0.25 * pulse})`;
        ctx.fillRect(sx, sy, z, z);
      }
    }
  }

  // Issue callout markers
  for (const issue of playtest.issues) {
    const cx = tileToScreenX(issue.x + 0.5, vp);
    const cy = tileToScreenY(issue.y + 0.5, vp);
    const bg =
      issue.severity === 'error'
        ? '#dc2626'
        : issue.severity === 'warning'
          ? '#d97706'
          : '#0284c7';
    drawPillBadge(ctx, cx, cy, issue.severity === 'error' ? '!' : '?', bg, '#ffffff');
  }

  ctx.restore();
}

// ============================================================================
// Layer 10: Feedback Pins & Jump-to-Cell Ping
// ============================================================================

function drawPinsLayer(input: OverlayRenderInput): void {
  const { ctx, vp, pins, ui, jumpPing, timeMs } = input;
  const cfg = ui.layers.pins;

  if (cfg.visible && cfg.opacity > 0 && pins.length > 0) {
    ctx.save();
    ctx.globalAlpha = cfg.opacity;

    for (let i = 0; i < pins.length; i++) {
      const pin = pins[i];
      const cx = tileToScreenX(pin.x + 0.5, vp);
      const cy = tileToScreenY(pin.y + 0.5, vp);
      const isSelected = ui.selectedPinId === pin.id;
      const isResolved = pin.status === 'resolved';

      const fill = isResolved ? '#10b981' : '#f59e0b';
      const border = isSelected ? '#22d3ee' : isResolved ? '#a7f3d0' : '#fef3c7';

      // Teardrop marker body
      ctx.save();
      ctx.beginPath();
      ctx.arc(cx, cy - 11, 10, Math.PI * 0.8, Math.PI * 2.2);
      ctx.lineTo(cx, cy);
      ctx.closePath();
      ctx.fillStyle = fill;
      ctx.fill();
      ctx.strokeStyle = border;
      ctx.lineWidth = isSelected ? 2.4 : 1.4;
      ctx.stroke();

      ctx.fillStyle = '#09090b';
      ctx.font = '700 10px ui-monospace, monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(`#${i + 1}`, cx, cy - 11);

      if (isSelected && pin.text) {
        const snippet = pin.text.length > 34 ? `${pin.text.slice(0, 33)}…` : pin.text;
        ctx.font = '500 11px system-ui, sans-serif';
        const tw = ctx.measureText(snippet).width;
        ctx.fillStyle = 'rgba(15, 23, 42, 0.94)';
        ctx.strokeStyle = '#22d3ee';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.roundRect(cx - tw / 2 - 8, cy - 42, tw + 16, 20, 5);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#f8fafc';
        ctx.fillText(snippet, cx, cy - 32);
      }
      ctx.restore();
    }
    ctx.restore();
  }

  // Animated jump-to-cell ping beacon (lasts 1.6s)
  if (jumpPing) {
    const elapsed = timeMs - jumpPing.startedAt;
    if (elapsed >= 0 && elapsed < 1600) {
      const t = elapsed / 1600;
      const cx = tileToScreenX(jumpPing.x + 0.5, vp);
      const cy = tileToScreenY(jumpPing.y + 0.5, vp);
      const radius = 8 + t * 44;
      ctx.save();
      ctx.strokeStyle = `rgba(34, 211, 238, ${1 - t})`;
      ctx.lineWidth = 2.5 * (1 - t * 0.5);
      ctx.beginPath();
      ctx.arc(cx, cy, radius, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
  }
}

// ============================================================================
// Grid, Symmetry Axis, Marquee Marching Ants & Live Interactive Tool Previews
// ============================================================================

function drawGridAndGuides(input: OverlayRenderInput): void {
  const { ctx, vp, room, ui } = input;
  const z = vp.zoom;
  const x0 = tileToScreenX(0, vp);
  const y0 = tileToScreenY(0, vp);
  const totalW = room.width * z;
  const totalH = room.height * z;

  if (ui.gridVisible) {
    ctx.save();
    // Minor 1-tile grid (visible when zoom >= 6 px/tile)
    if (z >= 6) {
      ctx.strokeStyle = z >= 12 ? 'rgba(255, 255, 255, 0.065)' : 'rgba(255, 255, 255, 0.04)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      for (let x = 1; x < room.width; x++) {
        if (x % 10 === 0) continue;
        const sx = Math.round(x0 + x * z) + 0.5;
        ctx.moveTo(sx, y0);
        ctx.lineTo(sx, y0 + totalH);
      }
      for (let y = 1; y < room.height; y++) {
        if (y % 10 === 0) continue;
        const sy = Math.round(y0 + y * z) + 0.5;
        ctx.moveTo(x0, sy);
        ctx.lineTo(x0 + totalW, sy);
      }
      ctx.stroke();
    }

    // Major 10-tile grid
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let x = 10; x < room.width; x += 10) {
      const sx = Math.round(x0 + x * z) + 0.5;
      ctx.moveTo(sx, y0);
      ctx.lineTo(sx, y0 + totalH);
    }
    for (let y = 10; y < room.height; y += 10) {
      const sy = Math.round(y0 + y * z) + 0.5;
      ctx.moveTo(x0, sy);
      ctx.lineTo(x0 + totalW, sy);
    }
    ctx.stroke();
    ctx.restore();
  }

  // Symmetry X vertical center mirror line
  if (ui.symmetryX) {
    const midX = Math.round(tileToScreenX(room.width / 2, vp)) + 0.5;
    ctx.save();
    ctx.strokeStyle = 'rgba(34, 211, 238, 0.72)';
    ctx.lineWidth = 1.5;
    ctx.setLineDash([6, 4]);
    ctx.beginPath();
    ctx.moveTo(midX, y0);
    ctx.lineTo(midX, y0 + totalH);
    ctx.stroke();
    ctx.restore();
  }
}

function drawToolPreviews(input: OverlayRenderInput): void {
  const { ctx, vp, room, tilesCatalog, ui, interaction, timeMs } = input;
  const z = vp.zoom;
  const hover = interaction.hoverTile;
  const drag = interaction.activeDrag;

  ctx.save();

  // 1. Active Shape drag ghost
  if (drag?.kind === 'shape') {
    const cells = computeShapePreviewCells(drag, room);
    const isErase = drag.geo === GEO_TYPE.AIR;
    ctx.fillStyle = drag.isOrganic
      ? 'rgba(16, 185, 129, 0.32)'
      : isErase
        ? 'rgba(239, 68, 68, 0.34)'
        : 'rgba(34, 211, 238, 0.35)';
    ctx.strokeStyle = drag.isOrganic
      ? '#34d399'
      : isErase
        ? '#f87171'
        : '#22d3ee';
    ctx.lineWidth = 1.2;

    for (const c of cells) {
      const sx = tileToScreenX(c.x, vp);
      const sy = tileToScreenY(c.y, vp);
      ctx.fillRect(sx, sy, z, z);
      if (ui.symmetryX && !drag.isOrganic) {
        const mx = room.width - 1 - c.x;
        ctx.fillRect(tileToScreenX(mx, vp), sy, z, z);
      }
    }

    const x1 = Math.min(drag.startX, drag.currentX);
    const x2 = Math.max(drag.startX, drag.currentX);
    const y1 = Math.min(drag.startY, drag.currentY);
    const y2 = Math.max(drag.startY, drag.currentY);
    const w = x2 - x1 + 1;
    const h = y2 - y1 + 1;
    drawPillBadge(
      ctx,
      tileToScreenX((x1 + x2 + 1) / 2, vp),
      tileToScreenY(y1, vp) - 14,
      `${drag.shapeKind.toUpperCase()} ${w}×${h}`,
      'rgba(15, 23, 42, 0.92)',
      '#67e8f9',
      '#22d3ee'
    );
  }

  // 2. Two-point anchor preview (Catenary Rope OR Shortcut Auto-Route)
  if (interaction.twoPointAnchor && hover) {
    const anchor = interaction.twoPointAnchor;
    if (anchor.tool === 'rope') {
      const pts = computeCatenaryPoints(
        anchor.x,
        anchor.y,
        hover.fracX,
        hover.fracY,
        ui.ropeSag,
        ui.ropeRelease,
        24
      );
      ctx.strokeStyle = '#fbbf24';
      ctx.lineWidth = Math.max(2, z * 0.18);
      ctx.beginPath();
      pts.forEach((p, idx) => {
        const px = tileToScreenX(p.x, vp);
        const py = tileToScreenY(p.y, vp);
        if (idx === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      });
      ctx.stroke();

      // Anchor circles
      for (const pt of [
        { x: anchor.x, y: anchor.y },
        { x: hover.fracX, y: hover.fracY },
      ]) {
        ctx.fillStyle = '#f59e0b';
        ctx.beginPath();
        ctx.arc(tileToScreenX(pt.x, vp), tileToScreenY(pt.y, vp), 5, 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (anchor.tool === 'auto_route') {
      const path = getManhattanPath(
        Math.trunc(anchor.x),
        Math.trunc(anchor.y),
        hover.x,
        hover.y
      );
      ctx.strokeStyle = '#22d3ee';
      ctx.lineWidth = Math.max(2.5, z * 0.24);
      ctx.setLineDash([5, 4]);
      ctx.beginPath();
      path.forEach((pt, idx) => {
        const px = tileToScreenX(pt.x + 0.5, vp);
        const py = tileToScreenY(pt.y + 0.5, vp);
        if (idx === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      });
      ctx.stroke();
      ctx.setLineDash([]);
    }
  }

  // 3. Hover previews when not dragging pan/marquee
  if (hover && !drag && !interaction.spaceHeld) {
    const inBounds =
      hover.x >= 0 && hover.y >= 0 && hover.x < room.width && hover.y < room.height;

    if (inBounds) {
      const tool = ui.activeTool;

      // Stamp & Entrance ghost previews via shared `generateArenaStampOps`
      if (
        tool === 'stamp' ||
        tool === 'room_entrance' ||
        tool === 'creature_den' ||
        tool === 'shortcut_entrance'
      ) {
        const stampId =
          tool === 'room_entrance'
            ? 'framed_room_entrance'
            : tool === 'creature_den'
              ? 'creature_den_pipe'
              : tool === 'shortcut_entrance'
                ? 'shortcut_entrance_collar'
                : ui.activeStampId;

        const compiled = generateArenaStampOps(stampId, {
          x: hover.x,
          y: hover.y,
          facing: ui.entranceFacing,
          flipX: tool === 'stamp' ? ui.stampFlipX : false,
          flipY: tool === 'stamp' ? ui.stampFlipY : false,
          pipeLength: ui.stampPipeLength,
          material: ui.activeMaterial || null,
        });

        for (const cell of compiled.cells) {
          const tx = hover.x + cell.dx;
          const ty = hover.y + cell.dy;
          if (tx < 0 || ty < 0 || tx >= room.width || ty >= room.height) continue;
          const sx = tileToScreenX(tx, vp);
          const sy = tileToScreenY(ty, vp);

          if (cell.layer === 2) {
            ctx.fillStyle = 'rgba(245, 158, 11, 0.18)';
            ctx.fillRect(sx, sy, z, z);
          } else if (cell.layer === 3) {
            ctx.fillStyle = 'rgba(167, 139, 250, 0.14)';
            ctx.fillRect(sx, sy, z, z);
          } else {
            if (cell.geo === GEO_TYPE.AIR) {
              ctx.fillStyle = 'rgba(16, 185, 129, 0.24)';
              ctx.fillRect(sx, sy, z, z);
              ctx.strokeStyle = 'rgba(52, 211, 153, 0.7)';
              ctx.lineWidth = 1;
              ctx.strokeRect(sx + 0.5, sy + 0.5, z - 1, z - 1);
            } else if (cell.geo === GEO_TYPE.SHORTCUT_ENTRANCE) {
              ctx.fillStyle = 'rgba(34, 211, 238, 0.52)';
              ctx.fillRect(sx, sy, z, z);
            } else if (cell.geo !== undefined) {
              traceGeoCellPath(ctx, sx, sy, z, cell.geo);
              ctx.fillStyle = 'rgba(34, 211, 238, 0.34)';
              ctx.fill();
              ctx.strokeStyle = 'rgba(103, 232, 249, 0.75)';
              ctx.lineWidth = 1;
              ctx.stroke();
            }
            if (cell.addObjects && cell.addObjects.length > 0) {
              drawCellObjects(ctx, sx, sy, z, cell.addObjects, 1);
            }
          }
        }
      } else if (tool === 'tile_place' && ui.activeTile) {
        // Tile footprint ghost with green/red collision indicator
        const catalogTile = tilesCatalog.find((t) => t.name === ui.activeTile);
        if (catalogTile) {
          const check = validateTilePlacement(
            room,
            catalogTile,
            hover.x,
            hover.y,
            ui.activeLayer,
            ui.tilePlaceMode
          );
          for (const cell of check.cells) {
            const sx = tileToScreenX(cell.x, vp);
            const sy = tileToScreenY(cell.y, vp);
            ctx.fillStyle = cell.valid
              ? cell.isHead
                ? 'rgba(16, 185, 129, 0.52)'
                : 'rgba(16, 185, 129, 0.26)'
              : 'rgba(239, 68, 68, 0.48)';
            ctx.fillRect(sx, sy, z, z);
            ctx.strokeStyle = cell.valid ? '#34d399' : '#f87171';
            ctx.lineWidth = cell.isHead ? 1.8 : 1;
            ctx.strokeRect(sx + 0.5, sy + 0.5, z - 1, z - 1);
          }
          drawPillBadge(
            ctx,
            tileToScreenX(hover.x + 0.5, vp),
            tileToScreenY(check.tileTop, vp) - 12,
            `${catalogTile.name} (${catalogTile.width}×${catalogTile.height})`,
            check.valid ? 'rgba(6, 78, 59, 0.92)' : 'rgba(127, 29, 29, 0.92)',
            check.valid ? '#a7f3d0' : '#fecaca',
            check.valid ? '#34d399' : '#f87171'
          );
        }
      } else if (tool === 'geo_slope') {
        // Explicit slope if chosen in ToolOptionsBar, otherwise auto-oriented from neighbors
        const previewGeo = isSlopeGeo(ui.activeGeo)
          ? ui.activeGeo
          : computeAutoSlope(room, ui.activeLayer, hover.x, hover.y, ui.activeGeo);
        const sx = tileToScreenX(hover.x, vp);
        const sy = tileToScreenY(hover.y, vp);
        traceGeoCellPath(ctx, sx, sy, z, previewGeo);
        ctx.fillStyle = 'rgba(34, 211, 238, 0.45)';
        ctx.fill();
        ctx.strokeStyle = '#67e8f9';
        ctx.lineWidth = 1.5;
        ctx.stroke();
      } else if (
        tool === 'geo_brush' ||
        tool === 'geo_eraser' ||
        tool === 'geo_glass' ||
        (tool === 'material_brush' && ui.materialPaintMode === 'brush') ||
        tool === 'effect_brush'
      ) {
        // Exact multi-cell brush outline + symmetry ghost
        const cells = getBrushCells(
          hover.x,
          hover.y,
          ui.brushSize,
          ui.brushShape,
          room.width,
          room.height,
          ui.symmetryX
        );
        const isErase =
          tool === 'geo_eraser' || (tool === 'effect_brush' && ui.effectMode === 'erase');
        ctx.fillStyle = isErase
          ? 'rgba(239, 68, 68, 0.24)'
          : tool === 'effect_brush'
            ? 'rgba(168, 85, 247, 0.28)'
            : tool === 'material_brush'
              ? 'rgba(245, 158, 11, 0.26)'
              : 'rgba(34, 211, 238, 0.24)';
        ctx.strokeStyle = isErase
          ? 'rgba(248, 113, 113, 0.85)'
          : tool === 'effect_brush'
            ? 'rgba(192, 132, 252, 0.9)'
            : tool === 'material_brush'
              ? 'rgba(251, 191, 36, 0.9)'
              : 'rgba(34, 211, 238, 0.85)';
        ctx.lineWidth = 1;
        for (const c of cells) {
          const sx = tileToScreenX(c.x, vp);
          const sy = tileToScreenY(c.y, vp);
          ctx.fillRect(sx, sy, z, z);
          ctx.strokeRect(sx + 0.5, sy + 0.5, z - 1, z - 1);
        }
      } else if (tool === 'material_brush' && ui.materialPaintMode !== 'brush') {
        const sx = tileToScreenX(hover.x, vp);
        const sy = tileToScreenY(hover.y, vp);
        ctx.fillStyle = 'rgba(245, 158, 11, 0.28)';
        ctx.strokeStyle = 'rgba(251, 191, 36, 0.95)';
        ctx.lineWidth = 1.5;
        ctx.fillRect(sx, sy, z, z);
        ctx.strokeRect(sx + 0.5, sy + 0.5, z - 1, z - 1);
      } else if (tool === 'lightmap_brush') {
        const cx = tileToScreenX(hover.fracX, vp);
        const cy = tileToScreenY(hover.fracY, vp);
        const radScreen = Math.max(4, Math.max(1, ui.brushSize) * z);
        ctx.strokeStyle = ui.lightmapMode === 'light' ? '#fde047' : '#818cf8';
        ctx.fillStyle =
          ui.lightmapMode === 'light'
            ? 'rgba(253, 224, 71, 0.16)'
            : 'rgba(15, 23, 42, 0.35)';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.arc(cx, cy, radScreen, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      } else {
        // Subtle live tile cursor highlight
        const sx = tileToScreenX(hover.x, vp);
        const sy = tileToScreenY(hover.y, vp);
        ctx.strokeStyle = 'rgba(34, 211, 238, 0.72)';
        ctx.lineWidth = 1.25;
        ctx.strokeRect(sx + 0.5, sy + 0.5, z - 1, z - 1);
      }
    }
  }

  // 4. Animated Marquee Marching Ants
  if (ui.marquee) {
    const x1 = Math.min(ui.marquee.x1, ui.marquee.x2);
    const x2 = Math.max(ui.marquee.x1, ui.marquee.x2);
    const y1 = Math.min(ui.marquee.y1, ui.marquee.y2);
    const y2 = Math.max(ui.marquee.y1, ui.marquee.y2);
    const sx = tileToScreenX(x1, vp);
    const sy = tileToScreenY(y1, vp);
    const sw = (x2 - x1 + 1) * z;
    const sh = (y2 - y1 + 1) * z;

    ctx.fillStyle = 'rgba(34, 211, 238, 0.08)';
    ctx.fillRect(sx, sy, sw, sh);

    const dashOffset = -(timeMs / 45) % 12;
    ctx.strokeStyle = '#09090b';
    ctx.lineWidth = 1.6;
    ctx.setLineDash([]);
    ctx.strokeRect(sx + 0.5, sy + 0.5, sw - 1, sh - 1);

    ctx.strokeStyle = '#f8fafc';
    ctx.lineWidth = 1.4;
    ctx.setLineDash([5, 5]);
    ctx.lineDashOffset = dashOffset;
    ctx.strokeRect(sx + 0.5, sy + 0.5, sw - 1, sh - 1);
    ctx.setLineDash([]);

    drawPillBadge(
      ctx,
      sx + sw / 2,
      sy - 12,
      `${x2 - x1 + 1}×${y2 - y1 + 1}`,
      'rgba(15, 23, 42, 0.92)',
      '#f8fafc',
      '#22d3ee'
    );
  }

  ctx.restore();
}

// ============================================================================
// Crisp Top & Left Pixel/Tile Rulers
// ============================================================================

function drawRulers(input: OverlayRenderInput): void {
  const { ctx, width, height, vp, room, ui, interaction } = input;
  if (!ui.rulersVisible) return;

  const r = RULER_SIZE;
  const z = vp.zoom;
  const step = z >= 22 ? 1 : z >= 10 ? 5 : z >= 5 ? 10 : 20;

  ctx.save();

  // Backgrounds
  ctx.fillStyle = '#1b1d22';
  ctx.fillRect(r, 0, width - r, r);
  ctx.fillRect(0, r, r, height - r);

  // Border hairlines
  ctx.strokeStyle = '#2e323a';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(0, r + 0.5);
  ctx.lineTo(width, r + 0.5);
  ctx.moveTo(r + 0.5, 0);
  ctx.lineTo(r + 0.5, height);
  ctx.stroke();

  ctx.font = '500 9px ui-monospace, monospace';
  ctx.fillStyle = '#94a3b8';
  ctx.strokeStyle = '#475569';

  // Horizontal ruler (X tiles)
  ctx.save();
  ctx.beginPath();
  ctx.rect(r, 0, width - r, r);
  ctx.clip();

  const startX = Math.max(0, Math.floor((-vp.panX) / z / step) * step);
  const endX = Math.min(room.width, Math.ceil((width - r - vp.panX) / z));
  for (let tx = startX; tx <= endX; tx += step) {
    const sx = Math.round(tileToScreenX(tx, vp)) + 0.5;
    const isMajor = tx % (step * 2) === 0 || tx === 0 || tx === room.width;
    ctx.beginPath();
    ctx.moveTo(sx, isMajor ? 5 : 13);
    ctx.lineTo(sx, r);
    ctx.stroke();
    if (isMajor) {
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      ctx.fillText(String(tx), sx + 2, 2);
    }
  }

  // Live cursor indicator on X ruler
  if (interaction.hoverTile) {
    const cx = tileToScreenX(interaction.hoverTile.x + 0.5, vp);
    ctx.fillStyle = '#22d3ee';
    ctx.fillRect(cx - 1, r - 6, 2, 6);
  }
  ctx.restore();

  // Vertical ruler (Y tiles)
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, r, r, height - r);
  ctx.clip();

  const startY = Math.max(0, Math.floor((-vp.panY) / z / step) * step);
  const endY = Math.min(room.height, Math.ceil((height - r - vp.panY) / z));
  for (let ty = startY; ty <= endY; ty += step) {
    const sy = Math.round(tileToScreenY(ty, vp)) + 0.5;
    const isMajor = ty % (step * 2) === 0 || ty === 0 || ty === room.height;
    ctx.beginPath();
    ctx.moveTo(isMajor ? 5 : 13, sy);
    ctx.lineTo(r, sy);
    ctx.stroke();
    if (isMajor) {
      ctx.save();
      ctx.translate(10, sy + 2);
      ctx.rotate(-Math.PI / 2);
      ctx.textAlign = 'right';
      ctx.textBaseline = 'bottom';
      ctx.fillStyle = '#94a3b8';
      ctx.fillText(String(ty), 0, 0);
      ctx.restore();
    }
  }

  if (interaction.hoverTile) {
    const cy = tileToScreenY(interaction.hoverTile.y + 0.5, vp);
    ctx.fillStyle = '#22d3ee';
    ctx.fillRect(r - 6, cy - 1, 6, 2);
  }
  ctx.restore();

  // Top-left corner cap
  ctx.fillStyle = '#181a1f';
  ctx.fillRect(0, 0, r, r);
  ctx.fillStyle = '#64748b';
  ctx.font = '700 9px ui-monospace, monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('T', r / 2, r / 2 + 0.5);

  ctx.restore();
}

// ============================================================================
// Shared Pill Badge Helper
// ============================================================================

export function drawPillBadge(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  text: string,
  bgColor: string,
  textColor: string,
  borderColor?: string
): void {
  ctx.save();
  ctx.font = '700 10px ui-monospace, monospace';
  const tw = ctx.measureText(text).width;
  const w = Math.max(18, tw + 8);
  const h = 16;
  ctx.fillStyle = bgColor;
  ctx.beginPath();
  ctx.roundRect(cx - w / 2, cy - h / 2, w, h, 4);
  ctx.fill();
  if (borderColor) {
    ctx.strokeStyle = borderColor;
    ctx.lineWidth = 1.2;
    ctx.stroke();
  }
  ctx.fillStyle = textColor;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, cx, cy + 0.5);
  ctx.restore();
}

// ============================================================================
// Combined Overlay Pass Entrypoint
// ============================================================================

export function renderOverlays(input: OverlayRenderInput): void {
  drawGridAndGuides(input);
  drawShortcutsAndPolesLayer(input);
  drawCamerasLayer(input);
  drawArenaObjectsLayer(input);
  drawPlaytestLayer(input);
  drawPinsLayer(input);
  drawToolPreviews(input);
  drawRulers(input);
}
