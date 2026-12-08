/**
 * Core 60 FPS Multi-Layer Canvas Renderer for Rain World Arena Studio.
 *
 * Renders all 12 Photoshop layers with accurate depth separation (L3 -> L2 -> L1),
 * water layering (`isWaterInFront`), props + catenary ropes + transform gizmo,
 * effects intensity heatmaps, Chiaroscuro lightmap compositing, and delegates
 * shortcuts/cameras/arenaObjects/playtest/pins/previews/rulers to `overlayRenderer.ts`.
 */

import {
  GEO_TYPE,
  LIGHTMAP_MARGIN_PX,
  TILE_PIXEL_SIZE,
  waterLevelToTileY,
  type GeoTypeId,
} from '@shared/constants';
import type {
  ArenaRoomPayload,
  ArenaSettingsPayload,
  CatalogMaterial,
  CatalogTile,
  FeedbackPin,
  LayerIndex,
  PlaytestResult,
  Vec2,
} from '@shared/types';
import type { UIStoreState } from '../store/useUIStore';
import { getPropRotateHandlePos, quadCentroid } from '../tools/geometryHelpers';
import type { ToolInteractionState } from '../tools/toolHandlers';
import {
  buildMaterialColorLookup,
  getMaterialColor,
  getPropDepthColors,
} from './materialColors';
import {
  drawPillBadge,
  renderOverlays,
  RULER_SIZE,
  tileToScreenX,
  tileToScreenY,
  traceGeoCellPath,
  type ViewportTransform,
} from './overlayRenderer';

export { RULER_SIZE };

export function makeViewportTransform(
  viewport: UIStoreState['viewport'],
  rulersVisible: boolean
): ViewportTransform {
  return {
    zoom: viewport.zoom,
    panX: viewport.panX,
    panY: viewport.panY,
    rulerOffset: rulersVisible ? RULER_SIZE : 0,
  };
}

export function screenToTileCoords(
  screenX: number,
  screenY: number,
  vp: ViewportTransform
): { fracX: number; fracY: number; tileX: number; tileY: number } {
  const fracX = (screenX - vp.rulerOffset - vp.panX) / vp.zoom;
  const fracY = (screenY - vp.rulerOffset - vp.panY) / vp.zoom;
  return {
    fracX,
    fracY,
    tileX: Math.floor(fracX),
    tileY: Math.floor(fracY),
  };
}

export interface RenderFrameInput {
  ctx: CanvasRenderingContext2D;
  width: number;
  height: number;
  room: ArenaRoomPayload;
  settings: ArenaSettingsPayload | null;
  playtest: PlaytestResult | null;
  pins: FeedbackPin[];
  materialsCatalog: CatalogMaterial[];
  tilesCatalog: CatalogTile[];
  lightmapImage: HTMLImageElement | null;
  ui: UIStoreState;
  interaction: ToolInteractionState;
  timeMs: number;
  jumpPing: { x: number; y: number; startedAt: number } | null;
}

// ============================================================================
// Main 12-Layer Frame Entrypoint
// ============================================================================

export function renderArenaCanvas(input: RenderFrameInput): void {
  const {
    ctx,
    width,
    height,
    room,
    settings,
    playtest,
    pins,
    materialsCatalog,
    tilesCatalog,
    lightmapImage,
    ui,
    interaction,
    timeMs,
    jumpPing,
  } = input;

  const vp = makeViewportTransform(ui.viewport, ui.rulersVisible);
  const materialLookup = buildMaterialColorLookup(materialsCatalog);
  const tileLookup = new Map(tilesCatalog.map((t) => [t.name, t]));

  // 1. Dark Studio Backdrop
  ctx.fillStyle = '#131519';
  ctx.fillRect(0, 0, width, height);

  // Clip room content inside ruler bounds so pan never bleeds over rulers
  ctx.save();
  if (vp.rulerOffset > 0) {
    ctx.beginPath();
    ctx.rect(vp.rulerOffset, vp.rulerOffset, width - vp.rulerOffset, height - vp.rulerOffset);
    ctx.clip();
  }

  const rx0 = tileToScreenX(0, vp);
  const ry0 = tileToScreenY(0, vp);
  const rw = room.width * vp.zoom;
  const rh = room.height * vp.zoom;

  // Room document surface + drop shadow
  ctx.save();
  ctx.shadowColor = 'rgba(0, 0, 0, 0.55)';
  ctx.shadowBlur = 24;
  ctx.fillStyle = '#1d2027';
  ctx.fillRect(rx0, ry0, rw, rh);
  ctx.restore();

  // Subtle ambient void gradient inside room bounds
  const bgGrad = ctx.createLinearGradient(rx0, ry0, rx0, ry0 + rh);
  bgGrad.addColorStop(0, '#222630');
  bgGrad.addColorStop(1, '#181b22');
  ctx.fillStyle = bgGrad;
  ctx.fillRect(rx0, ry0, rw, rh);

  // 2. Geometry Layers (L3 -> L2 -> [Water if behind L1] -> L1 -> [Water if in front])
  drawGeometryLayer(ctx, vp, room, 3, ui, interaction, materialLookup, tileLookup);
  drawGeometryLayer(ctx, vp, room, 2, ui, interaction, materialLookup, tileLookup);

  const waterInFront = room.water.isWaterInFront;
  if (!waterInFront) {
    drawWaterLayer(ctx, vp, room, ui, interaction, timeMs);
  }

  drawGeometryLayer(ctx, vp, room, 1, ui, interaction, materialLookup, tileLookup);

  if (waterInFront) {
    drawWaterLayer(ctx, vp, room, ui, interaction, timeMs);
  }

  // 3. Props & Catenary Ropes Layer
  drawPropsLayer(ctx, vp, room, ui, interaction);

  // 4. Effects Matrix Heatmap Layer
  drawEffectsLayer(ctx, vp, room, ui, interaction);

  // 5. Chiaroscuro Lightmap Composite & Sun Vector
  drawLightmapLayer(ctx, vp, room, lightmapImage, ui, interaction);

  // Playable area vs bufferTiles dark vignette border
  drawBufferTilesVignette(ctx, vp, room);

  // Crisp outer room border
  ctx.strokeStyle = '#3f4552';
  ctx.lineWidth = 1;
  ctx.strokeRect(rx0 - 0.5, ry0 - 0.5, rw + 1, rh + 1);

  ctx.restore();

  // 6..12. Grid, Shortcuts/Poles/Nodes, Cameras, Arena Objects, Playtest, Pins, Previews & Rulers
  renderOverlays({
    ctx,
    width,
    height,
    vp,
    room,
    settings,
    playtest,
    pins,
    tilesCatalog,
    ui,
    interaction,
    timeMs,
    jumpPing,
  });
}

// ============================================================================
// Geometry Layers (L1 / L2 / L3) + Painted Materials + Tile Heads
// ============================================================================

const LAYER_BASE_STYLE: Readonly<
  Record<
    LayerIndex,
    { solid: string; slope: string; bevel: string; platform: string; glass: string }
  >
> = {
  3: {
    solid: '#3b4252',
    slope: '#363d4c',
    bevel: 'rgba(148, 163, 184, 0.12)',
    platform: '#92400e',
    glass: 'rgba(56, 189, 248, 0.2)',
  },
  2: {
    solid: '#647082',
    slope: '#5b6677',
    bevel: 'rgba(226, 232, 240, 0.16)',
    platform: '#d97706',
    glass: 'rgba(56, 189, 248, 0.32)',
  },
  1: {
    solid: '#c9d1dc',
    slope: '#b7c1ce',
    bevel: 'rgba(255, 255, 255, 0.28)',
    platform: '#fbbf24',
    glass: 'rgba(56, 189, 248, 0.44)',
  },
};

function drawGeometryLayer(
  ctx: CanvasRenderingContext2D,
  vp: ViewportTransform,
  room: ArenaRoomPayload,
  layerIndex: LayerIndex,
  ui: UIStoreState,
  interaction: ToolInteractionState,
  materialLookup: ReadonlyMap<string, string>,
  tileLookup: ReadonlyMap<string, CatalogTile>
): void {
  const layerKey = layerIndex === 1 ? 'layer1' : layerIndex === 2 ? 'layer2' : 'layer3';
  const cfg = ui.layers[layerKey];
  if (!cfg.visible || cfg.opacity <= 0) return;

  const layerData = room.layers.find((l) => l.layer === layerIndex);
  if (!layerData) return;

  const z = vp.zoom;
  const style = LAYER_BASE_STYLE[layerIndex];
  const onionFactor = ui.onionSkin && layerIndex !== ui.activeLayer ? 0.58 : 1;

  // Build quick painted material lookup for this layer (merging live material_stroke)
  const matMap = new Map<number, string>();
  for (const [mx, my, mat] of layerData.materials) {
    matMap.set(my * room.width + mx, mat);
  }
  const drag = interaction.activeDrag;
  if (drag?.kind === 'material_stroke' && drag.layer === layerIndex) {
    for (const [tx, ty] of drag.cells.values()) {
      const idx = ty * room.width + tx;
      if (drag.material) matMap.set(idx, drag.material);
      else matMap.delete(idx);
    }
  }

  // Merge live geo_stroke overrides for 60 FPS painting feedback
  const geoOverride =
    drag?.kind === 'geo_stroke' && drag.layer === layerIndex ? drag.cells : null;

  // Viewport culling so huge 138×78 rooms stay locked at 60 FPS!
  const minX = Math.max(0, Math.floor((-vp.panX) / z) - 1);
  const maxX = Math.min(room.width - 1, Math.ceil((ctx.canvas.width - vp.panX) / z) + 1);
  const minY = Math.max(0, Math.floor((-vp.panY) / z) - 1);
  const maxY = Math.min(room.height - 1, Math.ceil((ctx.canvas.height - vp.panY) / z) + 1);

  ctx.save();
  ctx.globalAlpha = cfg.opacity * onionFactor;

  for (let y = minY; y <= maxY; y++) {
    const rowOff = y * room.width;
    const sy = tileToScreenY(y, vp);

    for (let x = minX; x <= maxX; x++) {
      const idx = rowOff + x;
      const geo: GeoTypeId = geoOverride?.get(`${x},${y}`)?.geo ?? layerData.geo[idx] ?? GEO_TYPE.AIR;
      if (geo === GEO_TYPE.AIR) continue;

      const sx = tileToScreenX(x, vp);
      const paintedMat = matMap.get(idx);
      const matColor = paintedMat ? getMaterialColor(paintedMat, materialLookup) : null;

      if (geo === GEO_TYPE.SOLID) {
        ctx.fillStyle = style.solid;
        ctx.fillRect(sx, sy, z + 0.35, z + 0.35);

        if (matColor) {
          ctx.fillStyle = matColor;
          ctx.save();
          ctx.globalAlpha = cfg.opacity * onionFactor * (layerIndex === 1 ? 0.48 : 0.38);
          ctx.fillRect(sx, sy, z + 0.35, z + 0.35);
          ctx.restore();
          // Subtle material swatch corner tick at higher zoom
          if (z >= 10) {
            ctx.fillStyle = matColor;
            ctx.fillRect(sx + 1, sy + 1, Math.max(2, z * 0.24), Math.max(2, z * 0.24));
          }
        }

        // Top-edge micro bevel when air is directly above (instant depth readability!)
        if (y > 0 && (layerData.geo[(y - 1) * room.width + x] ?? GEO_TYPE.AIR) === GEO_TYPE.AIR) {
          ctx.fillStyle = style.bevel;
          ctx.fillRect(sx, sy, z, Math.max(1.2, z * 0.14));
        }
      } else if (
        geo === GEO_TYPE.SLOPE_RIGHT_UP ||
        geo === GEO_TYPE.SLOPE_LEFT_UP ||
        geo === GEO_TYPE.SLOPE_RIGHT_DOWN ||
        geo === GEO_TYPE.SLOPE_LEFT_DOWN
      ) {
        traceGeoCellPath(ctx, sx, sy, z, geo);
        ctx.fillStyle = style.slope;
        ctx.fill();
        if (matColor) {
          ctx.save();
          ctx.globalAlpha = cfg.opacity * onionFactor * 0.45;
          ctx.fillStyle = matColor;
          ctx.fill();
          ctx.restore();
        }
        ctx.strokeStyle = style.bevel;
        ctx.lineWidth = 1;
        ctx.stroke();
      } else if (geo === GEO_TYPE.PLATFORM) {
        const barH = Math.max(2.5, z * 0.34);
        ctx.fillStyle = style.platform;
        ctx.fillRect(sx, sy, z, barH);
        // Subtle underside support ticks
        if (z >= 10) {
          ctx.fillStyle = 'rgba(120, 53, 15, 0.75)';
          ctx.fillRect(sx + z * 0.18, sy + barH, Math.max(1.2, z * 0.14), z * 0.2);
          ctx.fillRect(sx + z * 0.68, sy + barH, Math.max(1.2, z * 0.14), z * 0.2);
        }
      } else if (geo === GEO_TYPE.GLASS) {
        ctx.fillStyle = style.glass;
        ctx.fillRect(sx, sy, z, z);
        ctx.strokeStyle = 'rgba(125, 211, 252, 0.85)';
        ctx.lineWidth = 1;
        ctx.strokeRect(sx + 0.5, sy + 0.5, z - 1, z - 1);
        if (z >= 8) {
          ctx.beginPath();
          ctx.moveTo(sx + 2, sy + z - 2);
          ctx.lineTo(sx + z - 2, sy + 2);
          ctx.stroke();
        }
      } else if (geo === GEO_TYPE.SHORTCUT_ENTRANCE) {
        ctx.fillStyle = '#0e7490';
        ctx.fillRect(sx, sy, z, z);
        ctx.strokeStyle = '#22d3ee';
        ctx.lineWidth = Math.max(1.4, z * 0.13);
        ctx.strokeRect(sx + z * 0.14, sy + z * 0.14, z * 0.72, z * 0.72);
      }
    }
  }

  // Placed Tile Head footprints & silhouettes on this layer
  for (const th of room.tilesSummary.tileHeads) {
    if (th.layer !== layerIndex) continue;
    const tileDef = tileLookup.get(th.name);
    const tileW = tileDef?.width ?? 1;
    const tileH = tileDef?.height ?? 1;
    const left = th.x - (tileDef?.centerX ?? 0);
    const top = th.y - (tileDef?.centerY ?? 0);

    const sx = tileToScreenX(left, vp);
    const sy = tileToScreenY(top, vp);
    const sw = tileW * z;
    const sh = tileH * z;

    ctx.fillStyle =
      layerIndex === 1
        ? 'rgba(52, 211, 153, 0.14)'
        : layerIndex === 2
          ? 'rgba(251, 191, 36, 0.12)'
          : 'rgba(167, 139, 250, 0.12)';
    ctx.strokeStyle =
      layerIndex === 1
        ? 'rgba(52, 211, 153, 0.65)'
        : layerIndex === 2
          ? 'rgba(251, 191, 36, 0.5)'
          : 'rgba(167, 139, 250, 0.45)';
    ctx.lineWidth = 1;
    ctx.fillRect(sx, sy, sw, sh);
    ctx.strokeRect(sx + 0.5, sy + 0.5, sw - 1, sh - 1);

    // Tile head anchor diamond
    const hx = tileToScreenX(th.x + 0.5, vp);
    const hy = tileToScreenY(th.y + 0.5, vp);
    ctx.fillStyle = '#34d399';
    ctx.beginPath();
    ctx.arc(hx, hy, Math.max(2, z * 0.16), 0, Math.PI * 2);
    ctx.fill();

    // Show tile name label on hover when zoomed in
    if (
      z >= 10 &&
      interaction.hoverTile &&
      interaction.hoverTile.x >= left &&
      interaction.hoverTile.x < left + tileW &&
      interaction.hoverTile.y >= top &&
      interaction.hoverTile.y < top + tileH
    ) {
      drawPillBadge(ctx, sx + sw / 2, sy - 10, th.name, 'rgba(6, 78, 59, 0.92)', '#a7f3d0', '#34d399');
    }
  }

  ctx.restore();
}

// ============================================================================
// Water Layer (Honors `waterLevelToTileY` & `isWaterInFront`)
// ============================================================================

function drawWaterLayer(
  ctx: CanvasRenderingContext2D,
  vp: ViewportTransform,
  room: ArenaRoomPayload,
  ui: UIStoreState,
  interaction: ToolInteractionState,
  timeMs: number
): void {
  const cfg = ui.layers.water;
  if (!cfg.visible || cfg.opacity <= 0) return;

  const drag = interaction.activeDrag;
  const isWaterDrag = drag?.kind === 'water_drag';
  const hasWater = isWaterDrag ? drag.previewHasWater : room.water.hasWater;
  const waterLevel = isWaterDrag ? drag.previewWaterLevel : room.water.waterLevel;

  if (!hasWater && ui.activeTool !== 'water_level') return;

  const surfaceTileY = hasWater
    ? waterLevelToTileY(waterLevel, room.height, room.bufferTiles)
    : room.height - room.bufferTiles.bot;
  const rx0 = tileToScreenX(0, vp);
  const rw = room.width * vp.zoom;
  const sy = tileToScreenY(surfaceTileY, vp);
  const bottomY = tileToScreenY(room.height, vp);
  const waterH = Math.max(0, bottomY - sy);

  ctx.save();
  ctx.globalAlpha = cfg.opacity;

  if (hasWater && waterH > 0) {
    const grad = ctx.createLinearGradient(0, sy, 0, bottomY);
    if (room.water.isWaterInFront) {
      grad.addColorStop(0, 'rgba(14, 165, 233, 0.50)');
      grad.addColorStop(0.25, 'rgba(3, 105, 161, 0.56)');
      grad.addColorStop(1, 'rgba(12, 74, 110, 0.72)');
    } else {
      grad.addColorStop(0, 'rgba(56, 189, 248, 0.36)');
      grad.addColorStop(1, 'rgba(15, 65, 102, 0.55)');
    }
    ctx.fillStyle = grad;
    ctx.fillRect(rx0, sy, rw, waterH);

    // Subtle animated surface ripples
    ctx.strokeStyle = '#7dd3fc';
    ctx.lineWidth = 2;
    ctx.beginPath();
    const wavePhase = timeMs / 550;
    const stepPx = Math.max(12, vp.zoom * 1.2);
    for (let px = 0; px <= rw; px += stepPx) {
      const wy = sy + Math.sin(px / 28 + wavePhase) * 1.4;
      if (px === 0) ctx.moveTo(rx0 + px, wy);
      else ctx.lineTo(rx0 + px, wy);
    }
    ctx.stroke();

    // Secondary crisp specular underline
    ctx.strokeStyle = 'rgba(224, 242, 254, 0.55)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(rx0, sy + 2.5);
    ctx.lineTo(rx0 + rw, sy + 2.5);
    ctx.stroke();
  }

  // Draggable surface pill handle when Water tool is active
  if (ui.activeTool === 'water_level' || isWaterDrag) {
    ctx.globalAlpha = 1;
    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 1.5;
    ctx.setLineDash([6, 4]);
    ctx.beginPath();
    ctx.moveTo(rx0, sy);
    ctx.lineTo(rx0 + rw, sy);
    ctx.stroke();
    ctx.setLineDash([]);

    const label = hasWater
      ? `↕ Water Level: ${waterLevel} (${room.water.isWaterInFront ? 'Front' : 'Behind L1'})`
      : '↕ Drag up to enable Water';
    drawPillBadge(ctx, rx0 + rw / 2, sy, label, '#0c4a6e', '#e0f2fe', '#38bdf8');
  }

  ctx.restore();
}

// ============================================================================
// Props Layer (Depth-Coded Quads, Catenary Ropes, FezTrees & Transform Gizmo)
// ============================================================================

function drawPropsLayer(
  ctx: CanvasRenderingContext2D,
  vp: ViewportTransform,
  room: ArenaRoomPayload,
  ui: UIStoreState,
  interaction: ToolInteractionState
): void {
  const cfg = ui.layers.props;
  if (!cfg.visible || cfg.opacity <= 0 || room.props.length === 0) return;

  const drag = interaction.activeDrag;
  // Sort back-to-front by highest depthOffset first
  const ordered = room.props
    .map((prop, index) => ({ prop, index }))
    .sort((a, b) => b.prop.depthOffset - a.prop.depthOffset || a.prop.renderOrder - b.prop.renderOrder);

  ctx.save();
  ctx.globalAlpha = cfg.opacity;

  for (const { prop, index } of ordered) {
    const isSelected = ui.selectedPropIndex === index;
    const isHovered =
      interaction.hoverTarget?.kind === 'prop' && interaction.hoverTarget.index === index;

    let quad: [Vec2, Vec2, Vec2, Vec2] = prop.quad;
    if (
      (drag?.kind === 'prop_move' ||
        drag?.kind === 'prop_corner' ||
        drag?.kind === 'prop_rotate') &&
      drag.propIndex === index
    ) {
      quad = drag.previewQuad;
    }

    const depthStyle = getPropDepthColors(prop.depthOffset);

    // 1. Catenary Rope Rendering (`prop.rope.points`)
    if (prop.rope && prop.rope.points.length >= 2) {
      ctx.save();
      const thickness = Math.max(2, (prop.rope.thickness || 2) * (vp.zoom / 12));
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';

      // Soft drop shadow behind rope
      ctx.strokeStyle = 'rgba(0, 0, 0, 0.45)';
      ctx.lineWidth = thickness + 2;
      ctx.beginPath();
      prop.rope.points.forEach((pt, pi) => {
        const px = tileToScreenX(pt.x, vp);
        const py = tileToScreenY(pt.y, vp) + 1.5;
        if (pi === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      });
      ctx.stroke();

      // Main catenary curve
      ctx.strokeStyle = isSelected ? '#67e8f9' : depthStyle.stroke;
      ctx.lineWidth = thickness;
      ctx.beginPath();
      prop.rope.points.forEach((pt, pi) => {
        const px = tileToScreenX(pt.x, vp);
        const py = tileToScreenY(pt.y, vp);
        if (pi === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      });
      ctx.stroke();

      // Anchor endpoint pins
      const pFirst = prop.rope.points[0];
      const pLast = prop.rope.points[prop.rope.points.length - 1];
      ctx.fillStyle = isSelected ? '#22d3ee' : depthStyle.label;
      ctx.beginPath();
      ctx.arc(tileToScreenX(pFirst.x, vp), tileToScreenY(pFirst.y, vp), 3.2, 0, Math.PI * 2);
      ctx.arc(tileToScreenX(pLast.x, vp), tileToScreenY(pLast.y, vp), 3.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    } else if (quad.length === 4) {
      // 2. Standard / FezTree / MosaicPlant Prop Quad
      ctx.save();
      ctx.beginPath();
      quad.forEach((pt, pi) => {
        const px = tileToScreenX(pt.x, vp);
        const py = tileToScreenY(pt.y, vp);
        if (pi === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      });
      ctx.closePath();
      ctx.fillStyle = isSelected ? 'rgba(34, 211, 238, 0.24)' : depthStyle.fill;
      ctx.fill();
      ctx.strokeStyle = isSelected ? '#22d3ee' : isHovered ? '#f8fafc' : depthStyle.stroke;
      ctx.lineWidth = isSelected ? 2 : isHovered ? 1.6 : 1.1;
      ctx.stroke();

      // Diagonal cross inside quad so orientation/distortion is unmistakable
      ctx.strokeStyle = isSelected
        ? 'rgba(103, 232, 249, 0.45)'
        : 'rgba(255, 255, 255, 0.14)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(tileToScreenX(quad[0].x, vp), tileToScreenY(quad[0].y, vp));
      ctx.lineTo(tileToScreenX(quad[2].x, vp), tileToScreenY(quad[2].y, vp));
      ctx.moveTo(tileToScreenX(quad[1].x, vp), tileToScreenY(quad[1].y, vp));
      ctx.lineTo(tileToScreenX(quad[3].x, vp), tileToScreenY(quad[3].y, vp));
      ctx.stroke();

      // FezTree trunk indicator
      if (prop.fezTree) {
        const tx = tileToScreenX(prop.fezTree.trunkPos.x, vp);
        const ty = tileToScreenY(prop.fezTree.trunkPos.y, vp);
        const c = quadCentroid(quad);
        ctx.strokeStyle = '#84cc16';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.moveTo(tx, ty);
        ctx.lineTo(tileToScreenX(c.x, vp), tileToScreenY(c.y, vp));
        ctx.stroke();
      }
      ctx.restore();
    }

    // Label on hover or selection
    if (isSelected || isHovered) {
      const center =
        prop.rope && prop.rope.points.length > 0
          ? prop.rope.points[Math.floor(prop.rope.points.length / 2)]
          : quadCentroid(quad);
      drawPillBadge(
        ctx,
        tileToScreenX(center.x, vp),
        tileToScreenY(center.y, vp) - 12,
        `${prop.name} · d${prop.depthOffset} (${depthStyle.band})`,
        'rgba(15, 23, 42, 0.94)',
        depthStyle.label,
        isSelected ? '#22d3ee' : depthStyle.stroke
      );
    }

    // 3. Photoshop Transform Gizmo on Selected Prop
    if (isSelected && quad.length === 4) {
      ctx.save();
      ctx.globalAlpha = 1;
      const center = quadCentroid(quad);
      const topMidX = tileToScreenX((quad[0].x + quad[1].x) / 2, vp);
      const topMidY = tileToScreenY((quad[0].y + quad[1].y) / 2, vp);
      const rotTile = getPropRotateHandlePos(quad, Math.max(1.2, 22 / Math.max(3, vp.zoom)));
      const rotX = tileToScreenX(rotTile.x, vp);
      const rotY = tileToScreenY(rotTile.y, vp);

      // Rotation stem + knob
      ctx.strokeStyle = '#22d3ee';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(topMidX, topMidY);
      ctx.lineTo(rotX, rotY);
      ctx.stroke();

      ctx.fillStyle = '#0e7490';
      ctx.strokeStyle = '#67e8f9';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.arc(rotX, rotY, 5.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // 4 Draggable Corner Handles
      for (const pt of quad) {
        const px = tileToScreenX(pt.x, vp);
        const py = tileToScreenY(pt.y, vp);
        ctx.fillStyle = '#f8fafc';
        ctx.strokeStyle = '#0891b2';
        ctx.lineWidth = 1.8;
        ctx.fillRect(px - 4.5, py - 4.5, 9, 9);
        ctx.strokeRect(px - 4.5, py - 4.5, 9, 9);
      }

      // Center move diamond
      const cx = tileToScreenX(center.x, vp);
      const cy = tileToScreenY(center.y, vp);
      ctx.fillStyle = '#22d3ee';
      ctx.beginPath();
      ctx.moveTo(cx, cy - 5);
      ctx.lineTo(cx + 5, cy);
      ctx.lineTo(cx, cy + 5);
      ctx.lineTo(cx - 5, cy);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
  }

  ctx.restore();
}

// ============================================================================
// Effects Intensity Heatmap Layer (0..100)
// ============================================================================

function drawEffectsLayer(
  ctx: CanvasRenderingContext2D,
  vp: ViewportTransform,
  room: ArenaRoomPayload,
  ui: UIStoreState,
  interaction: ToolInteractionState
): void {
  const cfg = ui.layers.effects;
  if (!cfg.visible || cfg.opacity <= 0 || room.effects.length === 0) return;

  const effectIdx = Math.max(0, Math.min(room.effects.length - 1, ui.activeEffectIndex));
  const effect = room.effects[effectIdx];
  if (!effect || !effect.matrix) return;

  const z = vp.zoom;
  const drag = interaction.activeDrag;
  const strokeMap =
    drag?.kind === 'effect_stroke' && drag.effectIndex === effectIdx ? drag.cells : null;

  const minX = Math.max(0, Math.floor((-vp.panX) / z) - 1);
  const maxX = Math.min(room.width - 1, Math.ceil((ctx.canvas.width - vp.panX) / z) + 1);
  const minY = Math.max(0, Math.floor((-vp.panY) / z) - 1);
  const maxY = Math.min(room.height - 1, Math.ceil((ctx.canvas.height - vp.panY) / z) + 1);

  ctx.save();
  for (let y = minY; y <= maxY; y++) {
    const rowOff = y * room.width;
    const sy = tileToScreenY(y, vp);
    for (let x = minX; x <= maxX; x++) {
      const val = strokeMap?.get(`${x},${y}`)?.value ?? effect.matrix[rowOff + x] ?? 0;
      if (val <= 0) continue;

      const t = Math.min(1, val / 100);
      // Vibrant violet -> magenta -> warm amber heatmap ramp
      const r = Math.round(140 + 115 * t);
      const g = Math.round(55 + 145 * Math.pow(t, 1.4));
      const b = Math.round(240 - 150 * t);
      ctx.fillStyle = `rgba(${r}, ${g}, ${b}, ${(0.18 + 0.65 * t) * cfg.opacity})`;
      ctx.fillRect(tileToScreenX(x, vp), sy, z + 0.3, z + 0.3);
    }
  }
  ctx.restore();
}

// ============================================================================
// Chiaroscuro Lightmap Composite + Sun Angle Compass Vector
// ============================================================================

function drawLightmapLayer(
  ctx: CanvasRenderingContext2D,
  vp: ViewportTransform,
  room: ArenaRoomPayload,
  lightmapImage: HTMLImageElement | null,
  ui: UIStoreState,
  interaction: ToolInteractionState
): void {
  const cfg = ui.layers.lightmap;
  if (!cfg.visible || cfg.opacity <= 0) return;

  const rx0 = tileToScreenX(0, vp);
  const ry0 = tileToScreenY(0, vp);
  const rw = room.width * vp.zoom;
  const rh = room.height * vp.zoom;

  if (lightmapImage && lightmapImage.complete && lightmapImage.naturalWidth > 0) {
    const expectedRoomPxW = room.width * TILE_PIXEL_SIZE;
    const expectedRoomPxH = room.height * TILE_PIXEL_SIZE;
    const hasMargin =
      lightmapImage.naturalWidth >= expectedRoomPxW + LIGHTMAP_MARGIN_PX * 2 - 4 &&
      lightmapImage.naturalHeight >= expectedRoomPxH + LIGHTMAP_MARGIN_PX * 2 - 4;

    const srcX = hasMargin ? LIGHTMAP_MARGIN_PX : 0;
    const srcY = hasMargin ? LIGHTMAP_MARGIN_PX : 0;
    const srcW = hasMargin ? expectedRoomPxW : lightmapImage.naturalWidth;
    const srcH = hasMargin ? expectedRoomPxH : lightmapImage.naturalHeight;

    // Pass 1: Multiply cast shadows onto scene (white stays crisp, black darkens)
    ctx.save();
    ctx.globalCompositeOperation = 'multiply';
    ctx.globalAlpha = Math.min(1, cfg.opacity * 1.15);
    ctx.drawImage(lightmapImage, srcX, srcY, srcW, srcH, rx0, ry0, rw, rh);
    ctx.restore();

    // Pass 2: Gentle screen highlight so sunlit shafts remain readable over dark void
    ctx.save();
    ctx.globalCompositeOperation = 'screen';
    ctx.globalAlpha = cfg.opacity * 0.22;
    ctx.drawImage(lightmapImage, srcX, srcY, srcW, srcH, rx0, ry0, rw, rh);
    ctx.restore();
  }

  // Live optimistic lightmap stroke dabs
  const drag = interaction.activeDrag;
  if (drag?.kind === 'lightmap_stroke') {
    ctx.save();
    for (const c of drag.circles) {
      const cx = tileToScreenX(c.x, vp);
      const cy = tileToScreenY(c.y, vp);
      const rad = Math.max(4, c.radius * vp.zoom);
      const grad = ctx.createRadialGradient(cx, cy, rad * 0.15, cx, cy, rad);
      if (c.mode === 'light') {
        grad.addColorStop(0, `rgba(254, 240, 138, ${0.42 * c.opacity})`);
        grad.addColorStop(1, 'rgba(254, 240, 138, 0)');
      } else {
        grad.addColorStop(0, `rgba(10, 12, 22, ${0.65 * c.opacity})`);
        grad.addColorStop(1, 'rgba(10, 12, 22, 0)');
      }
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(cx, cy, rad, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  // Sun-angle direction compass widget at top-right of room
  if (room.light.hasSunlight) {
    const cx = rx0 + rw - 28;
    const cy = ry0 + 28;
    const rad = ((room.light.angleDeg - 90) * Math.PI) / 180;
    ctx.save();
    ctx.globalAlpha = Math.min(1, cfg.opacity + 0.4);
    ctx.fillStyle = 'rgba(15, 23, 42, 0.82)';
    ctx.strokeStyle = 'rgba(251, 191, 36, 0.7)';
    ctx.lineWidth = 1.25;
    ctx.beginPath();
    ctx.arc(cx, cy, 18, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Sun ray arrow
    const dx = Math.cos(rad) * 12;
    const dy = Math.sin(rad) * 12;
    ctx.strokeStyle = '#fde047';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(cx - dx * 0.65, cy - dy * 0.65);
    ctx.lineTo(cx + dx, cy + dy);
    ctx.stroke();

    ctx.fillStyle = '#fde047';
    ctx.beginPath();
    ctx.arc(cx - dx * 0.65, cy - dy * 0.65, 3.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
}

// ============================================================================
// Playable Area vs Buffer Tiles Dark Vignette Border
// ============================================================================

function drawBufferTilesVignette(
  ctx: CanvasRenderingContext2D,
  vp: ViewportTransform,
  room: ArenaRoomPayload
): void {
  const { left, top, right, bot } = room.bufferTiles;
  const rx0 = tileToScreenX(0, vp);
  const ry0 = tileToScreenY(0, vp);
  const rw = room.width * vp.zoom;
  const rh = room.height * vp.zoom;

  const px0 = tileToScreenX(left, vp);
  const py0 = tileToScreenY(top, vp);
  const pw = Math.max(0, (room.width - left - right) * vp.zoom);
  const ph = Math.max(0, (room.height - top - bot) * vp.zoom);

  ctx.save();
  ctx.fillStyle = 'rgba(8, 10, 14, 0.44)';
  // Top strip
  if (top > 0) ctx.fillRect(rx0, ry0, rw, py0 - ry0);
  // Bottom strip
  if (bot > 0) ctx.fillRect(rx0, py0 + ph, rw, ry0 + rh - (py0 + ph));
  // Left strip
  if (left > 0) ctx.fillRect(rx0, py0, px0 - rx0, ph);
  // Right strip
  if (right > 0) ctx.fillRect(px0 + pw, py0, rx0 + rw - (px0 + pw), ph);

  // Dashed playable boundary hairline
  ctx.strokeStyle = 'rgba(245, 158, 11, 0.48)';
  ctx.lineWidth = 1;
  ctx.setLineDash([6, 4]);
  ctx.strokeRect(px0 + 0.5, py0 + 0.5, pw - 1, ph - 1);
  ctx.restore();
}
