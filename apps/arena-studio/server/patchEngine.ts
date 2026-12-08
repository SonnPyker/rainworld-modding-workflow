/**
 * Atomic Arena Patch Engine & Room Serializer for Rain World Arena Studio.
 *
 * Implements Zod validation and execution for ALL 41 `ArenaPatchOp` operations
 * defined in `shared/types.ts`, plus full `ArenaRoomPayload` serialization.
 */

import { z } from 'zod';
import type { Catalog } from 'rained-mcp/src/catalog/index.js';
import {
  CAMERA_SIZE,
  GEO_TYPE,
  LAYER_COUNT,
  OBJECT_TYPE,
  SHORTCUT_OBJECTS,
  normalizeLayer,
  parseGeoType,
  parseObjectType,
} from 'rained-mcp/src/level/constants.js';
import { LightMapCanvas, applyLightMapOperations } from 'rained-mcp/src/level/lightmap.js';
import { createCamera, createCell, type Level, type LevelEffect, type LevelProp } from 'rained-mcp/src/level/model.js';
import { computeRoomNodes, traceShortcut } from 'rained-mcp/src/level/nodes.js';
import { applySculptOperations } from 'rained-mcp/src/level/sculpt.js';

import type {
  EffectLayerMode,
  GeoTypeId,
  MosaicIntensity,
  ObjectTypeId,
  PlantColorMode,
} from '../shared/constants.js';
import { generateArenaStampOps } from '../shared/stamps.js';
import type {
  ArenaPatchOp,
  ArenaPatchRequest,
  ArenaRoomPayload,
  AutoRouteShortcutOp,
  CardinalDirection,
  FloodFillOp,
  LayerIndex,
  PasteCellsOp,
  RestoreRoomStateOp,
  RoomEffect,
  RoomLayerData,
  RoomProp,
  TileCoord,
  TileHeadPlacement,
  Vec2,
} from '../shared/types.js';
import { HttpError } from './security.js';

// ============================================================================
// Zod Schemas
// ============================================================================

const layerSchema = z.union([z.literal(1), z.literal(2), z.literal(3)]);
const cardinalSchema = z.enum(['left', 'right', 'up', 'down']);
const geoInputSchema = z.union([z.number().int(), z.string()]);
const objInputSchema = z.union([z.number().int(), z.string()]);
const tileCoordSchema = z.tuple([z.number(), z.number()]);
const vec2Schema = z.object({ x: z.number(), y: z.number() });
const quadPointSchema = z.union([vec2Schema, tileCoordSchema]);
const quad4Schema = z.tuple([quadPointSchema, quadPointSchema, quadPointSchema, quadPointSchema]);
const cameraCornerSchema = z.object({ angleDeg: z.number(), offset: z.number() });
const effectLayerModeSchema = z.enum(['All', '1', '2', '3', '1:st and 2:nd', '2:nd and 3:rd']);
const plantColorModeSchema = z.enum(['Color1', 'Color2', 'Dead']);
const mosaicIntensitySchema = z.enum(['None', 'Low', 'Medium', 'High', 'Random']);

const ropeDataSchema = z.object({
  releaseMode: z.enum(['none', 'left', 'right']),
  thickness: z.number(),
  points: z.array(vec2Schema),
});

const fezTreeDataSchema = z.object({
  trunkPos: vec2Schema,
  trunkAngleDeg: z.number(),
  leafDensity: z.number(),
  effectColor: z.number(),
});

const mosaicPlantDataSchema = z.object({
  effectColor: plantColorModeSchema,
  colorIntensity: mosaicIntensitySchema,
  hasFlowers: z.boolean(),
  flowerColor: plantColorModeSchema,
});

const lightMapOpSchema = z.discriminatedUnion('op', [
  z.object({
    op: z.literal('fill'),
    mode: z.enum(['light', 'shadow']).optional(),
    value: z.number().optional(),
  }),
  z.object({
    op: z.literal('rect'),
    x1: z.number(),
    y1: z.number(),
    x2: z.number(),
    y2: z.number(),
    mode: z.enum(['light', 'shadow']).optional(),
    value: z.number().optional(),
    feather: z.number().optional(),
    opacity: z.number().optional(),
    compensateCastOffset: z.boolean().optional(),
  }),
  z.object({
    op: z.literal('ellipse'),
    cx: z.number(),
    cy: z.number(),
    rx: z.number(),
    ry: z.number(),
    mode: z.enum(['light', 'shadow']).optional(),
    value: z.number().optional(),
    feather: z.number().optional(),
    opacity: z.number().optional(),
    compensateCastOffset: z.boolean().optional(),
  }),
  z.object({
    op: z.literal('sun_shaft'),
    x: z.number(),
    y: z.number(),
    width: z.number().optional(),
    length: z.number().optional(),
    angleDeg: z.number().optional(),
    spread: z.number().optional(),
    feather: z.number().optional(),
    mode: z.enum(['light', 'shadow']).optional(),
    value: z.number().optional(),
    opacity: z.number().optional(),
    compensateCastOffset: z.boolean().optional(),
  }),
  z.object({
    op: z.literal('overhang_shadow'),
    layers: z.array(layerSchema).optional(),
    angleDeg: z.number().optional(),
    distanceTiles: z.number().optional(),
    opacity: z.number().optional(),
    includeSolidSelf: z.boolean().optional(),
  }),
  z.object({
    op: z.literal('dapple'),
    x1: z.number().optional(),
    y1: z.number().optional(),
    x2: z.number().optional(),
    y2: z.number().optional(),
    count: z.number().optional(),
    minRadius: z.number().optional(),
    maxRadius: z.number().optional(),
    feather: z.number().optional(),
    mode: z.enum(['light', 'shadow']).optional(),
    value: z.number().optional(),
    opacity: z.number().optional(),
    seed: z.number().optional(),
    compensateCastOffset: z.boolean().optional(),
  }),
  z.object({
    op: z.literal('blur'),
    radiusPx: z.number().optional(),
    passes: z.number().optional(),
  }),
]);

export const arenaPatchOpSchema = z.discriminatedUnion('op', [
  z.object({
    op: z.literal('set_cell'),
    x: z.number(),
    y: z.number(),
    layer: layerSchema.optional(),
    geo: geoInputSchema.nullable().optional(),
    addObjects: z.array(objInputSchema).optional(),
    removeObjects: z.array(objInputSchema).optional(),
    setObjects: z.array(objInputSchema).optional(),
    material: z.string().nullable().optional(),
    ignoreOutOfBounds: z.boolean().optional(),
  }),
  z.object({
    op: z.literal('fill_rect'),
    x1: z.number(),
    y1: z.number(),
    x2: z.number(),
    y2: z.number(),
    layer: layerSchema.optional(),
    layers: z.array(layerSchema).optional(),
    geo: geoInputSchema.nullable().optional(),
    addObjects: z.array(objInputSchema).optional(),
    removeObjects: z.array(objInputSchema).optional(),
    material: z.string().nullable().optional(),
    hollow: z.boolean().optional(),
  }),
  z.object({
    op: z.literal('carve_rect'),
    x1: z.number(),
    y1: z.number(),
    x2: z.number(),
    y2: z.number(),
    layers: z.array(layerSchema).optional(),
  }),
  z.object({
    op: z.literal('flood_fill'),
    x: z.number(),
    y: z.number(),
    layer: layerSchema.optional(),
    geo: geoInputSchema.optional(),
    material: z.string().nullable().optional(),
    maxCells: z.number().int().positive().max(100000).optional(),
  }),
  z.object({
    op: z.literal('paste_cells'),
    cells: z.array(
      z.object({
        x: z.number(),
        y: z.number(),
        layer: layerSchema.optional(),
        geo: z.number().int().optional(),
        objects: z.array(z.number().int()).optional(),
        material: z.string().nullable().optional(),
      })
    ),
    replaceObjects: z.boolean().optional(),
    ignoreOutOfBounds: z.boolean().optional(),
  }),
  z.object({
    op: z.literal('set_beam'),
    layer: layerSchema.optional(),
    x: z.number().optional(),
    y: z.number().optional(),
    x1: z.number().optional(),
    y1: z.number().optional(),
    x2: z.number().optional(),
    y2: z.number().optional(),
    direction: z.enum(['v', 'h', 'both', 'cross', 'clear', 'none']).optional(),
    remove: z.boolean().optional(),
  }),
  z.object({
    op: z.literal('add_beam'),
    x1: z.number(),
    y1: z.number(),
    x2: z.number(),
    y2: z.number(),
    layer: layerSchema.optional(),
  }),
  z.object({
    op: z.literal('build_shortcut'),
    entranceX: z.number(),
    entranceY: z.number(),
    openSide: cardinalSchema.optional(),
    endpointType: z
      .enum(['entrance', 'creature_den', 'scavenger_hole', 'whack_a_mole_hole', 'shortcut_entrance'])
      .optional(),
    length: z.number().int().positive().optional(),
    pathPoints: z.array(tileCoordSchema).nullable().optional(),
    openWithPlatform: z.boolean().optional(),
  }),
  z.object({
    op: z.literal('auto_route_shortcut'),
    startX: z.number(),
    startY: z.number(),
    endX: z.number(),
    endY: z.number(),
    endpointType: z
      .enum(['entrance', 'creature_den', 'scavenger_hole', 'whack_a_mole_hole', 'shortcut_entrance'])
      .optional(),
    openSideStart: cardinalSchema.optional(),
    openSideEnd: cardinalSchema.optional(),
    ensureCollars: z.boolean().optional(),
  }),
  z.object({
    op: z.literal('place_tile'),
    tileName: z.string().min(1),
    x: z.number(),
    y: z.number(),
    layer: layerSchema.optional(),
    mode: z.enum(['normal', 'force', 'geometry']).optional(),
    chainEnd: tileCoordSchema.nullable().optional(),
  }),
  z.object({
    op: z.literal('remove_tile'),
    x: z.number(),
    y: z.number(),
    layer: layerSchema.optional(),
    removeGeometry: z.boolean().optional(),
  }),
  z.object({
    op: z.literal('paint_material_cells'),
    layer: layerSchema.optional(),
    material: z.string().nullable(),
    cells: z.array(tileCoordSchema),
  }),
  z.object({
    op: z.literal('add_prop'),
    name: z.string().min(1),
    x: z.number().optional(),
    y: z.number().optional(),
    width: z.number().optional(),
    height: z.number().optional(),
    rotationDeg: z.number().optional(),
    quad: quad4Schema.optional(),
    depthOffset: z.number().optional(),
    renderOrder: z.number().optional(),
    seed: z.number().optional(),
    renderTime: z.enum(['preEffects', 'postEffects']).optional(),
    customDepth: z.number().nullable().optional(),
    customColor: z.number().nullable().optional(),
    variation: z.number().optional(),
    applyColor: z.boolean().optional(),
    rope: ropeDataSchema.nullable().optional(),
    fezTree: fezTreeDataSchema.nullable().optional(),
    mosaicPlant: mosaicPlantDataSchema.nullable().optional(),
  }),
  z.object({
    op: z.literal('update_prop'),
    index: z.number().int().min(0),
    quad: z.tuple([vec2Schema, vec2Schema, vec2Schema, vec2Schema]).optional(),
    depthOffset: z.number().optional(),
    renderOrder: z.number().optional(),
    seed: z.number().optional(),
    renderTime: z.enum(['preEffects', 'postEffects']).optional(),
    customDepth: z.number().nullable().optional(),
    customColor: z.number().nullable().optional(),
    variation: z.number().optional(),
    applyColor: z.boolean().optional(),
    rope: ropeDataSchema.nullable().optional(),
    fezTree: fezTreeDataSchema.nullable().optional(),
    mosaicPlant: mosaicPlantDataSchema.nullable().optional(),
  }),
  z.object({
    op: z.literal('remove_prop'),
    index: z.number().int().min(0),
  }),
  z.object({
    op: z.literal('add_hanging_rope'),
    propName: z.string().optional(),
    x1: z.number(),
    y1: z.number(),
    x2: z.number(),
    y2: z.number(),
    sag: z.number().optional(),
    depthOffset: z.number().optional(),
    thickness: z.number().optional(),
    releaseMode: z.enum(['none', 'left', 'right']).optional(),
    renderTime: z.enum(['preEffects', 'postEffects']).optional(),
  }),
  z.object({
    op: z.literal('add_effect'),
    name: z.string().min(1),
    fillValue: z.number().nullable().optional(),
    layer: effectLayerModeSchema.nullable().optional(),
    is3D: z.boolean().optional(),
    plantColor: plantColorModeSchema.nullable().optional(),
    affectGradientsAndDecals: z.boolean().nullable().optional(),
    requireInBounds: z.boolean().optional(),
    seed: z.number().optional(),
    customOptions: z.record(z.union([z.string(), z.number()])).nullable().optional(),
  }),
  z.object({
    op: z.literal('update_effect'),
    effectIndex: z.number().int().min(0),
    layer: effectLayerModeSchema.optional(),
    is3D: z.boolean().optional(),
    plantColor: plantColorModeSchema.optional(),
    affectGradientsAndDecals: z.boolean().optional(),
    requireInBounds: z.boolean().optional(),
    seed: z.number().optional(),
    customOptions: z.record(z.union([z.string(), z.number()])).optional(),
  }),
  z.object({
    op: z.literal('paint_effect_cells'),
    effectIndex: z.number().int().min(0),
    cells: z.array(z.tuple([z.number(), z.number(), z.number()])),
  }),
  z.object({
    op: z.literal('paint_effect_rect'),
    effectIndex: z.number().int().min(0),
    x1: z.number(),
    y1: z.number(),
    x2: z.number(),
    y2: z.number(),
    value: z.number(),
  }),
  z.object({
    op: z.literal('remove_effect'),
    index: z.number().int().min(0),
  }),
  z.object({
    op: z.literal('add_camera'),
    x: z.number(),
    y: z.number(),
    corners: z.array(cameraCornerSchema).nullable().optional(),
  }),
  z.object({
    op: z.literal('move_camera'),
    index: z.number().int().min(0),
    x: z.number(),
    y: z.number(),
  }),
  z.object({
    op: z.literal('update_camera'),
    index: z.number().int().min(0),
    x: z.number().optional(),
    y: z.number().optional(),
    corners: z.array(cameraCornerSchema).optional(),
  }),
  z.object({
    op: z.literal('remove_camera'),
    index: z.number().int().min(0),
  }),
  z.object({
    op: z.literal('auto_tile_cameras'),
    overlapX: z.number().optional(),
    overlapY: z.number().optional(),
  }),
  z.object({
    op: z.literal('set_water'),
    hasWater: z.boolean().optional(),
    waterLevel: z.number().optional(),
    isWaterInFront: z.boolean().optional(),
  }),
  z.object({
    op: z.literal('set_light'),
    hasSunlight: z.boolean().optional(),
    lightAngle: z.number().optional(),
    lightDistance: z.number().optional(),
  }),
  z.object({
    op: z.literal('set_properties'),
    defaultMaterial: z.string().optional(),
    tileSeed: z.number().optional(),
    defaultMedium: z.boolean().optional(),
    borderType: z.enum(['solid', 'passable']).optional(),
    bufferTiles: z
      .object({
        left: z.number().optional(),
        top: z.number().optional(),
        right: z.number().optional(),
        bot: z.number().optional(),
      })
      .optional(),
  }),
  z.object({
    op: z.literal('resize'),
    width: z.number().int().min(1).max(1000),
    height: z.number().int().min(1).max(1000),
    anchorX: z.union([z.literal(-1), z.literal(0), z.literal(1)]).optional(),
    anchorY: z.union([z.literal(-1), z.literal(0), z.literal(1)]).optional(),
  }),
  z.object({
    op: z.literal('paint_lightmap_circle'),
    x: z.number(),
    y: z.number(),
    radius: z.number().optional(),
    feather: z.number().optional(),
    opacity: z.number().optional(),
    mode: z.enum(['light', 'shadow']).optional(),
    value: z.number().optional(),
  }),
  z.object({
    op: z.literal('lightmap'),
    operations: z.array(lightMapOpSchema),
  }),
  z.object({
    op: z.literal('apply_stamp'),
    stampId: z.enum([
      'framed_room_entrance',
      'creature_den_pipe',
      'shortcut_entrance_collar',
      'blast_door_gate_arch',
      'organic_rock_pillar',
      'ruined_girder_bridge',
    ]),
    x: z.number(),
    y: z.number(),
    facing: cardinalSchema.optional(),
    flipX: z.boolean().optional(),
    flipY: z.boolean().optional(),
    layer: layerSchema.optional(),
    material: z.string().nullable().optional(),
    pipeLength: z.number().int().min(1).max(12).optional(),
  }),
  z.object({
    op: z.literal('organic_terrain'),
    edge: z.enum(['bottom', 'top', 'left', 'right']).optional(),
    x1: z.number().optional(),
    y1: z.number().optional(),
    x2: z.number().optional(),
    y2: z.number().optional(),
    minThickness: z.number().optional(),
    maxThickness: z.number().optional(),
    roughness: z.number().optional(),
    layers: z.array(layerSchema).optional(),
    material: z.string().nullable().optional(),
    autoSlopes: z.boolean().optional(),
    seed: z.number().optional(),
  }),
  z.object({
    op: z.literal('carve_arch'),
    cx: z.number(),
    cy: z.number(),
    radiusX: z.number(),
    radiusY: z.number(),
    style: z.enum(['round', 'pointed', 'vault']).optional(),
    layers: z.array(layerSchema).optional(),
    autoSlopes: z.boolean().optional(),
  }),
  z.object({
    op: z.literal('build_pillar'),
    x: z.number(),
    yTop: z.number(),
    yBottom: z.number(),
    width: z.number().optional(),
    layers: z.array(layerSchema).optional(),
    material: z.string().nullable().optional(),
    broken: z.boolean().optional(),
    seed: z.number().optional(),
  }),
  z.object({
    op: z.literal('erode_edges'),
    x1: z.number().optional(),
    y1: z.number().optional(),
    x2: z.number().optional(),
    y2: z.number().optional(),
    layers: z.array(layerSchema).optional(),
    strength: z.number().optional(),
    autoSlopes: z.boolean().optional(),
    seed: z.number().optional(),
  }),
  z.object({
    op: z.literal('backdrop_framing'),
    style: z.enum(['arches', 'ribs', 'piers', 'skyline']).optional(),
    layer: layerSchema.optional(),
    material: z.string().nullable().optional(),
    spacing: z.number().optional(),
    seed: z.number().optional(),
  }),
  z.object({
    op: z.literal('auto_dress_edges'),
    effects: z.array(z.string()).optional(),
    secondaryMaterial: z.string().nullable().optional(),
    layers: z.array(layerSchema).optional(),
    seed: z.number().optional(),
  }),
  z.object({
    op: z.literal('scatter_props'),
    props: z.array(z.string()).min(1),
    x1: z.number().optional(),
    y1: z.number().optional(),
    x2: z.number().optional(),
    y2: z.number().optional(),
    count: z.number().int().positive().optional(),
    minDepth: z.number().optional(),
    maxDepth: z.number().optional(),
    minScale: z.number().optional(),
    maxScale: z.number().optional(),
    rotationRangeDeg: z.number().optional(),
    anchor: z.enum(['any', 'floor', 'ceiling', 'solid', 'air']).optional(),
    sourceLayer: layerSchema.optional(),
    renderTime: z.enum(['preEffects', 'postEffects']).optional(),
    seed: z.number().optional(),
  }),
  z.object({
    op: z.literal('restore_room_state'),
    room: z.object({
      width: z.number().int().min(1).max(1000),
      height: z.number().int().min(1).max(1000),
      bufferTiles: z.object({
        left: z.number(),
        top: z.number(),
        right: z.number(),
        bot: z.number(),
      }),
      defaultMaterial: z.string(),
      tileSeed: z.number(),
      defaultMedium: z.boolean(),
      water: z.object({
        hasWater: z.boolean(),
        waterLevel: z.number(),
        isWaterInFront: z.boolean(),
      }),
      light: z
        .object({
          hasSunlight: z.boolean(),
          angleDeg: z.number(),
          distance: z.number(),
        })
        .optional(),
      cameras: z.array(
        z.object({
          index: z.number().optional(),
          x: z.number(),
          y: z.number(),
          width: z.number().optional(),
          height: z.number().optional(),
          corners: z.array(cameraCornerSchema).optional(),
        })
      ),
      layers: z.array(
        z.object({
          layer: layerSchema,
          geo: z.array(z.number().int()),
          objects: z.array(z.tuple([z.number().int(), z.number().int(), z.array(z.number().int())])),
          materials: z.array(z.tuple([z.number().int(), z.number().int(), z.string()])),
        })
      ),
      props: z.array(z.record(z.unknown())),
      effects: z.array(z.record(z.unknown())),
      tileHeads: z
        .array(
          z.object({
            x: z.number().int(),
            y: z.number().int(),
            layer: layerSchema,
            name: z.string(),
            chainEnd: tileCoordSchema.nullable().optional(),
          })
        )
        .optional(),
    }),
  }),
]);

export const arenaPatchRequestSchema = z.object({
  ops: z.array(arenaPatchOpSchema).min(1),
  createBackupSnapshot: z.boolean().optional(),
  forceSnapshot: z.boolean().optional(),
  snapshotLabel: z.string().max(80).optional(),
  skipPlaytest: z.boolean().optional(),
});

export function validatePatchRequest(body: unknown): ArenaPatchRequest {
  const parsed = arenaPatchRequestSchema.safeParse(body);
  if (!parsed.success) {
    throw new HttpError(400, 'Invalid room patch request', parsed.error.flatten());
  }
  return parsed.data as unknown as ArenaPatchRequest;
}

// ============================================================================
// Specialized Operation Implementations
// ============================================================================

function executeFloodFill(level: Level, op: FloodFillOp): Record<string, unknown> {
  const layerIdx = normalizeLayer(op.layer ?? 1);
  const startX = Math.trunc(op.x);
  const startY = Math.trunc(op.y);
  if (!level.isInBounds(startX, startY)) {
    throw new HttpError(400, `flood_fill origin (${startX}, ${startY}) is out of bounds`);
  }

  const maxCells = Math.max(1, Math.min(100000, Math.trunc(op.maxCells ?? 4096)));
  const startCell = level.layers[layerIdx][startX][startY];
  const originGeo = startCell.geo;
  const originMat = startCell.material;

  const hasGeoTarget = op.geo !== undefined;
  const hasMatTarget = op.material !== undefined;
  if (!hasGeoTarget && !hasMatTarget) {
    return { op: 'flood_fill', modifiedCells: 0, reason: 'No geo or material target provided' };
  }

  const targetGeo = hasGeoTarget ? parseGeoType(op.geo!) : undefined;
  const targetMat = hasMatTarget ? (op.material === null || op.material === '' ? null : String(op.material)) : undefined;

  if ((!hasGeoTarget || targetGeo === originGeo) && (!hasMatTarget || targetMat === originMat)) {
    return { op: 'flood_fill', modifiedCells: 0 };
  }

  const matchByGeo = hasGeoTarget;
  const visited = new Uint8Array(level.width * level.height);
  const queue: Array<[number, number]> = [[startX, startY]];
  visited[startY * level.width + startX] = 1;
  let head = 0;
  let modifiedCells = 0;
  let truncated = false;

  const dirs: ReadonlyArray<[number, number]> = [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
  ];

  while (head < queue.length) {
    if (modifiedCells >= maxCells) {
      truncated = true;
      break;
    }
    const [cx, cy] = queue[head++];
    const cell = level.layers[layerIdx][cx][cy];
    if (targetGeo !== undefined) cell.geo = targetGeo;
    if (hasMatTarget) cell.material = targetMat ?? null;
    modifiedCells++;

    for (const [dx, dy] of dirs) {
      const nx = cx + dx;
      const ny = cy + dy;
      if (!level.isInBounds(nx, ny)) continue;
      const idx = ny * level.width + nx;
      if (visited[idx]) continue;
      const nCell = level.layers[layerIdx][nx][ny];
      const matches = matchByGeo
        ? nCell.geo === originGeo
        : nCell.geo === originGeo && nCell.material === originMat;
      if (matches) {
        visited[idx] = 1;
        queue.push([nx, ny]);
      }
    }
  }

  return { op: 'flood_fill', modifiedCells, truncated };
}

function executePasteCells(level: Level, op: PasteCellsOp): Record<string, unknown> {
  const replaceObjects = op.replaceObjects !== false;
  const ignoreOutOfBounds = Boolean(op.ignoreOutOfBounds);
  let applied = 0;
  let skipped = 0;

  for (const entry of op.cells) {
    const x = Math.trunc(entry.x);
    const y = Math.trunc(entry.y);
    if (!level.isInBounds(x, y)) {
      if (ignoreOutOfBounds) {
        skipped++;
        continue;
      }
      throw new HttpError(400, `paste_cells coordinate (${x}, ${y}) is out of bounds`);
    }
    const li = normalizeLayer(entry.layer ?? 1);
    const cell = level.layers[li][x][y];
    if (entry.geo !== undefined) {
      cell.geo = parseGeoType(entry.geo);
    }
    if (entry.objects !== undefined) {
      if (replaceObjects) cell.objects.clear();
      for (const o of entry.objects) {
        cell.objects.add(parseObjectType(o));
      }
    }
    if (entry.material !== undefined) {
      cell.material = entry.material === null || entry.material === '' ? null : String(entry.material);
    }
    applied++;
  }

  return { op: 'paste_cells', modifiedCells: applied, skipped };
}

const DIR_VECTORS: Readonly<Record<CardinalDirection, [number, number]>> = {
  left: [-1, 0],
  right: [1, 0],
  up: [0, -1],
  down: [0, 1],
};

const ALL_DIRS: readonly CardinalDirection[] = ['left', 'right', 'up', 'down'];

function inferOpenSide(
  level: Level,
  x: number,
  y: number,
  otherX: number,
  otherY: number
): CardinalDirection {
  // Prefer an already-open cardinal neighbor (Air or Platform), biased away from other endpoint
  const candidates: Array<{ dir: CardinalDirection; score: number }> = [];
  const toOtherX = otherX - x;
  const toOtherY = otherY - y;

  for (const dir of ALL_DIRS) {
    const [dx, dy] = DIR_VECTORS[dir];
    const nx = x + dx;
    const ny = y + dy;
    const px = x - dx;
    const py = y - dy;
    if (!level.isInBorder(nx, ny) || !level.isInBorder(px, py)) continue;
    const geo = level.layers[0][nx][ny].geo;
    const isOpen = geo === GEO_TYPE.AIR || geo === GEO_TYPE.PLATFORM;
    // Dot product with pipe direction (pipe goes in -dir, toward other endpoint is better)
    const pipeAlign = (-dx) * toOtherX + (-dy) * toOtherY;
    candidates.push({
      dir,
      score: (isOpen ? 1000 : 0) + pipeAlign,
    });
  }

  candidates.sort((a, b) => b.score - a.score);
  return candidates[0]?.dir ?? 'right';
}

function clearShortcutObjectsOnCell(level: Level, x: number, y: number): void {
  if (!level.isInBounds(x, y)) return;
  const cell = level.layers[0][x][y];
  for (const objId of SHORTCUT_OBJECTS) {
    cell.objects.delete(objId);
  }
}

function hasAnyShortcutObject(level: Level, x: number, y: number): boolean {
  if (!level.isInBounds(x, y)) return false;
  const cell = level.layers[0][x][y];
  if (cell.geo === GEO_TYPE.SHORTCUT_ENTRANCE) return true;
  for (const objId of cell.objects) {
    if (SHORTCUT_OBJECTS.has(objId)) return true;
  }
  return false;
}

function stampEntranceCollar(
  level: Level,
  ex: number,
  ey: number,
  openSide: CardinalDirection
): { openPos: TileCoord; pipePos: TileCoord; collarForbidden: TileCoord[] } {
  const [odx, ody] = DIR_VECTORS[openSide];
  const pdx = -odx;
  const pdy = -ody;

  // 3x3 solid collar
  for (let dx = -1; dx <= 1; dx++) {
    for (let dy = -1; dy <= 1; dy++) {
      const gx = ex + dx;
      const gy = ey + dy;
      if (!level.isInBorder(gx, gy)) {
        throw new HttpError(400, `Shortcut collar around (${ex}, ${ey}) exits playable border at (${gx}, ${gy})`);
      }
      level.layers[0][gx][gy].geo = GEO_TYPE.SOLID;
    }
  }

  // Entrance mouth + opening
  level.layers[0][ex][ey].geo = GEO_TYPE.SHORTCUT_ENTRANCE;
  clearShortcutObjectsOnCell(level, ex, ey);

  const openX = ex + odx;
  const openY = ey + ody;
  if (level.layers[0][openX][openY].geo !== GEO_TYPE.PLATFORM) {
    level.layers[0][openX][openY].geo = GEO_TYPE.AIR;
  }
  clearShortcutObjectsOnCell(level, openX, openY);

  // Clear shortcut objects on the two perpendicular cardinal collar cells to prevent ambiguity
  const perpDirs: TileCoord[] = odx !== 0 ? [[0, -1], [0, 1]] : [[-1, 0], [1, 0]];
  const collarForbidden: TileCoord[] = [
    [ex, ey],
    [openX, openY],
  ];
  for (const [sdx, sdy] of perpDirs) {
    clearShortcutObjectsOnCell(level, ex + sdx, ey + sdy);
    collarForbidden.push([ex + sdx, ey + sdy]);
  }

  return {
    openPos: [openX, openY],
    pipePos: [ex + pdx, ey + pdy],
    collarForbidden,
  };
}

function findOptimalShortcutPath(
  level: Level,
  startPos: TileCoord,
  endPos: TileCoord,
  forbiddenSet: Set<string>,
  allowTouchEndpoints: Set<string>
): TileCoord[] {
  const [sx, sy] = startPos;
  const [tx, ty] = endPos;
  if (sx === tx && sy === ty) return [[sx, sy]];

  const w = level.width;
  const h = level.height;
  const keyOf = (x: number, y: number) => `${x},${y}`;

  // Dijkstra over state (x, y, dirIdx: 0..3, 4=start) with solid-terrain preference & turn penalty
  const dirs: ReadonlyArray<[number, number]> = [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
  ];

  const stateCount = w * h * 5;
  const dist = new Float64Array(stateCount);
  dist.fill(Infinity);
  const parent = new Int32Array(stateCount);
  parent.fill(-1);

  const encode = (x: number, y: number, d: number) => (y * w + x) * 5 + d;
  const startState = encode(sx, sy, 4);
  dist[startState] = 0;

  // Binary min-heap for fast deterministic routing
  const heapState: number[] = [startState];
  const heapCost: number[] = [0];

  const pushHeap = (st: number, c: number) => {
    let i = heapState.length;
    heapState.push(st);
    heapCost.push(c);
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (heapCost[p] <= heapCost[i]) break;
      [heapState[p], heapState[i]] = [heapState[i], heapState[p]];
      [heapCost[p], heapCost[i]] = [heapCost[i], heapCost[p]];
      i = p;
    }
  };

  const popHeap = (): [number, number] => {
    const st = heapState[0];
    const c = heapCost[0];
    const lastSt = heapState.pop()!;
    const lastC = heapCost.pop()!;
    if (heapState.length > 0) {
      heapState[0] = lastSt;
      heapCost[0] = lastC;
      let i = 0;
      const n = heapState.length;
      while (true) {
        let best = i;
        const l = i * 2 + 1;
        const r = l + 1;
        if (l < n && heapCost[l] < heapCost[best]) best = l;
        if (r < n && heapCost[r] < heapCost[best]) best = r;
        if (best === i) break;
        [heapState[i], heapState[best]] = [heapState[best], heapState[i]];
        [heapCost[i], heapCost[best]] = [heapCost[best], heapCost[i]];
        i = best;
      }
    }
    return [st, c];
  };

  let bestEndState = -1;
  let bestEndCost = Infinity;

  while (heapState.length > 0) {
    const [curSt, curCost] = popHeap();
    if (curCost > dist[curSt]) continue;

    const cellLinear = Math.floor(curSt / 5);
    const curDir = curSt % 5;
    const cx = cellLinear % w;
    const cy = Math.floor(cellLinear / w);

    if (cx === tx && cy === ty) {
      bestEndState = curSt;
      bestEndCost = curCost;
      break;
    }

    for (let d = 0; d < 4; d++) {
      const [dx, dy] = dirs[d];
      const nx = cx + dx;
      const ny = cy + dy;
      if (!level.isInBorder(nx, ny)) continue;

      const nKey = keyOf(nx, ny);
      const isGoal = nx === tx && ny === ty;
      if (!isGoal && forbiddenSet.has(nKey)) continue;

      // Avoid colliding with unrelated existing shortcuts
      if (!isGoal && !allowTouchEndpoints.has(nKey) && hasAnyShortcutObject(level, nx, ny)) {
        continue;
      }

      const cellGeo = level.layers[0][nx][ny].geo;
      let stepCost = cellGeo === GEO_TYPE.SOLID ? 1.0 : 8.0;
      if (curDir !== 4 && curDir !== d) {
        stepCost += 1.25; // clean orthogonal L/Z turns prevent self-touching staircases
      }

      // Slight penalty if adjacent to unrelated shortcut objects to avoid cross-talk
      if (!isGoal) {
        for (const [adx, ady] of dirs) {
          const ax = nx + adx;
          const ay = ny + ady;
          const aKey = keyOf(ax, ay);
          if (!allowTouchEndpoints.has(aKey) && hasAnyShortcutObject(level, ax, ay)) {
            stepCost += 40;
          }
        }
      }

      const nextSt = encode(nx, ny, d);
      const nextCost = curCost + stepCost;
      if (nextCost < dist[nextSt]) {
        dist[nextSt] = nextCost;
        parent[nextSt] = curSt;
        pushHeap(nextSt, nextCost);
      }
    }
  }

  if (bestEndState !== -1 && Number.isFinite(bestEndCost)) {
    const path: TileCoord[] = [];
    let cur = bestEndState;
    while (cur !== -1) {
      const cellLinear = Math.floor(cur / 5);
      path.push([cellLinear % w, Math.floor(cellLinear / w)]);
      cur = parent[cur];
    }
    path.reverse();
    return path;
  }

  // Fallback: clean orthogonal L-path
  const fallback: TileCoord[] = [[sx, sy]];
  let cx = sx;
  let cy = sy;
  while (cx !== tx) {
    cx += tx > cx ? 1 : -1;
    fallback.push([cx, cy]);
  }
  while (cy !== ty) {
    cy += ty > cy ? 1 : -1;
    fallback.push([cx, cy]);
  }
  return fallback;
}

function executeAutoRouteShortcut(level: Level, op: AutoRouteShortcutOp): Record<string, unknown> {
  const sx = Math.trunc(op.startX);
  const sy = Math.trunc(op.startY);
  const ex = Math.trunc(op.endX);
  const ey = Math.trunc(op.endY);

  if (!level.isInBorder(sx, sy)) {
    throw new HttpError(400, `auto_route_shortcut start (${sx}, ${sy}) must be inside playable border`);
  }
  if (!level.isInBorder(ex, ey)) {
    throw new HttpError(400, `auto_route_shortcut end (${ex}, ${ey}) must be inside playable border`);
  }

  const endpointType = op.endpointType ?? 'shortcut_entrance';
  const ensureCollars = op.ensureCollars !== false;
  const openSideStart = op.openSideStart ?? inferOpenSide(level, sx, sy, ex, ey);
  const openSideEnd =
    endpointType === 'shortcut_entrance'
      ? (op.openSideEnd ?? inferOpenSide(level, ex, ey, sx, sy))
      : null;

  const forbidden = new Set<string>();
  const allowTouch = new Set<string>([`${sx},${sy}`, `${ex},${ey}`]);

  let pipeStart: TileCoord;
  let pipeEnd: TileCoord;

  if (ensureCollars) {
    const startCollar = stampEntranceCollar(level, sx, sy, openSideStart);
    pipeStart = startCollar.pipePos;
    allowTouch.add(`${pipeStart[0]},${pipeStart[1]}`);
    for (const [fx, fy] of startCollar.collarForbidden) {
      forbidden.add(`${fx},${fy}`);
    }
    if (endpointType === 'shortcut_entrance' && openSideEnd) {
      const endCollar = stampEntranceCollar(level, ex, ey, openSideEnd);
      pipeEnd = endCollar.pipePos;
      allowTouch.add(`${pipeEnd[0]},${pipeEnd[1]}`);
      for (const [fx, fy] of endCollar.collarForbidden) {
        forbidden.add(`${fx},${fy}`);
      }
    } else {
      pipeEnd = [ex, ey];
    }
  } else {
    const [sdx, sdy] = DIR_VECTORS[openSideStart];
    pipeStart = [sx - sdx, sy - sdy];
    if (endpointType === 'shortcut_entrance' && openSideEnd) {
      const [edx, edy] = DIR_VECTORS[openSideEnd];
      pipeEnd = [ex - edx, ey - edy];
    } else {
      pipeEnd = [ex, ey];
    }
    forbidden.add(`${sx},${sy}`);
    if (endpointType === 'shortcut_entrance') forbidden.add(`${ex},${ey}`);
    allowTouch.add(`${pipeStart[0]},${pipeStart[1]}`);
    allowTouch.add(`${pipeEnd[0]},${pipeEnd[1]}`);
  }

  // Ensure start & end pipe cells aren't accidentally forbidden
  forbidden.delete(`${pipeStart[0]},${pipeStart[1]}`);
  forbidden.delete(`${pipeEnd[0]},${pipeEnd[1]}`);

  const route = findOptimalShortcutPath(level, pipeStart, pipeEnd, forbidden, allowTouch);

  for (let i = 0; i < route.length; i++) {
    const [px, py] = route[i];
    const cell = level.layers[0][px][py];
    cell.geo = GEO_TYPE.SOLID;
    const isLast = i === route.length - 1;
    if (!isLast || endpointType === 'shortcut_entrance') {
      cell.objects.add(OBJECT_TYPE.SHORTCUT);
    } else {
      clearShortcutObjectsOnCell(level, px, py);
      cell.objects.add(parseObjectType(endpointType));
    }
  }

  const trace = traceShortcut(level, sx, sy);

  return {
    op: 'auto_route_shortcut',
    start: [sx, sy],
    end: [ex, ey],
    endpointType,
    openSideStart,
    openSideEnd,
    path: route,
    pathLength: route.length,
    valid: trace.valid,
    traceKind: trace.kind,
    ...(trace.reason ? { reason: trace.reason } : {}),
  };
}

function executeRestoreRoomState(
  level: Level,
  op: RestoreRoomStateOp,
  catalog: Catalog | null
): { result: Record<string, unknown>; lightmapModified: boolean } {
  const snap = op.room;
  const w = Math.trunc(snap.width);
  const h = Math.trunc(snap.height);
  const dimensionsChanged = level.width !== w || level.height !== h;

  level.width = w;
  level.height = h;
  level.bufferTiles = {
    left: Math.max(0, Math.trunc(snap.bufferTiles.left)),
    top: Math.max(0, Math.trunc(snap.bufferTiles.top)),
    right: Math.max(0, Math.trunc(snap.bufferTiles.right)),
    bot: Math.max(0, Math.trunc(snap.bufferTiles.bot)),
  };
  level.defaultMaterial = String(snap.defaultMaterial || 'Concrete');
  level.tileSeed = Math.max(0, Math.min(400, Math.trunc(snap.tileSeed ?? 100)));
  level.defaultMedium = Boolean(snap.defaultMedium);
  level.hasWater = Boolean(snap.water.hasWater);
  level.waterLevel = level.hasWater ? Math.trunc(snap.water.waterLevel) : -1;
  level.isWaterInFront = Boolean(snap.water.isWaterInFront);

  if (snap.light) {
    level.hasSunlight = Boolean(snap.light.hasSunlight);
    level.lightAngle = Number(snap.light.angleDeg ?? 180);
    level.lightDistance = Number(snap.light.distance ?? 1);
  }

  // Rebuild empty layers grid
  level.layers = Array.from({ length: LAYER_COUNT }, () =>
    Array.from({ length: w }, () => Array.from({ length: h }, () => createCell(GEO_TYPE.AIR)))
  );

  for (const layerData of snap.layers) {
    const li = normalizeLayer(layerData.layer);
    for (let y = 0; y < h; y++) {
      const rowOff = y * w;
      for (let x = 0; x < w; x++) {
        const g = layerData.geo[rowOff + x];
        if (g !== undefined) {
          level.layers[li][x][y].geo = g;
        }
      }
    }
    for (const [x, y, objs] of layerData.objects) {
      if (!level.isInBounds(x, y)) continue;
      const cell = level.layers[li][x][y];
      cell.objects.clear();
      for (const o of objs) cell.objects.add(o);
    }
    for (const [x, y, mat] of layerData.materials) {
      if (!level.isInBounds(x, y)) continue;
      level.layers[li][x][y].material = mat;
    }
  }

  // Restore tile heads (rebuild tileBody via placeTile force mode if catalog has the tile)
  if (Array.isArray(snap.tileHeads)) {
    for (const th of snap.tileHeads) {
      if (!level.isInBounds(th.x, th.y)) continue;
      const hasInCat = Boolean(catalog?.tiles?.getByName(th.name));
      if (hasInCat && catalog) {
        level.placeTile({
          tileName: th.name,
          x: th.x,
          y: th.y,
          layer: th.layer,
          mode: 'force',
          chainEnd: th.chainEnd ?? null,
          catalog,
        });
      } else {
        const li = normalizeLayer(th.layer);
        level.layers[li][th.x][th.y].tileHead = {
          name: th.name,
          chainEnd: th.chainEnd ?? null,
        };
      }
    }
  }

  // Restore cameras
  level.cameras = snap.cameras.map((c) => createCamera(c.x, c.y, c.corners ?? null));

  // Restore props
  level.props = snap.props.map((rawProp) => {
    const p = rawProp as unknown as RoomProp;
    const propDef = catalog?.props?.getByName(p.name) ?? null;
    const restored: LevelProp = {
      name: String(p.name),
      categoryIndex: propDef ? propDef.categoryIndex : 0,
      propIndex: propDef ? propDef.propIndex : 0,
      depthOffset: Math.max(0, Math.min(29, Math.trunc(p.depthOffset ?? 0))),
      quad: Array.isArray(p.quad)
        ? p.quad.map((pt) => ({ x: Number(pt.x), y: Number(pt.y) }))
        : [
            { x: 0, y: 0 },
            { x: 2, y: 0 },
            { x: 2, y: 2 },
            { x: 0, y: 2 },
          ],
      renderOrder: Math.trunc(p.renderOrder ?? 0),
      seed: Math.max(0, Math.min(1000, Math.trunc(p.seed ?? 500))),
      renderTime: p.renderTime === 'postEffects' ? 'postEffects' : 'preEffects',
      customDepth: p.customDepth ?? null,
      customColor: p.customColor ?? null,
      variation: Math.max(1, Math.trunc(p.variation ?? 1)),
      applyColor: Boolean(p.applyColor),
      rope: p.rope
        ? {
            releaseMode: p.rope.releaseMode,
            thickness: Number(p.rope.thickness ?? 2),
            points: (p.rope.points || []).map((pt) => ({ x: Number(pt.x), y: Number(pt.y) })),
          }
        : null,
      fezTree: p.fezTree
        ? {
            trunkPos: { x: Number(p.fezTree.trunkPos.x), y: Number(p.fezTree.trunkPos.y) },
            trunkAngleDeg: Number(p.fezTree.trunkAngleDeg ?? 0),
            leafDensity: Number(p.fezTree.leafDensity ?? 1),
            effectColor: Math.trunc(p.fezTree.effectColor ?? 0),
          }
        : null,
      mosaicPlant: p.mosaicPlant
        ? {
            effectColor: p.mosaicPlant.effectColor,
            colorIntensity: p.mosaicPlant.colorIntensity,
            hasFlowers: Boolean(p.mosaicPlant.hasFlowers),
            flowerColor: p.mosaicPlant.flowerColor,
          }
        : null,
    };
    return restored;
  });

  // Restore effects (reshaping row-major flat matrix -> column-major matrix[x][y])
  level.effects = snap.effects.map((rawEff) => {
    const e = rawEff as unknown as RoomEffect;
    const effDef = catalog?.effects?.getByName(e.name) ?? null;
    const flat = Array.isArray(e.matrix) ? e.matrix : [];
    const matrix = Array.from({ length: w }, (_, x) =>
      Array.from({ length: h }, (_, y) => {
        const v = Number(flat[y * w + x] ?? 0);
        return Math.max(0, Math.min(100, Number.isFinite(v) ? v : 0));
      })
    );
    const restored: LevelEffect = {
      name: String(e.name),
      type: String(e.type ?? effDef?.type ?? 'nn'),
      crossScreen: effDef ? effDef.crossScreen : false,
      repeats: effDef ? effDef.repeats : 0,
      affectOpenAreas: effDef ? effDef.affectOpenAreas : 0,
      useLayers: e.useLayers ?? effDef?.useLayers ?? true,
      use3D: e.use3D ?? effDef?.use3D ?? false,
      usePlantColors: e.usePlantColors ?? effDef?.usePlantColors ?? false,
      useDecalAffect: e.useDecalAffect ?? effDef?.useDecalAffect ?? false,
      optionalInBounds: e.optionalInBounds ?? effDef?.optionalInBounds ?? false,
      layer: String(e.layer ?? effDef?.defaultLayer ?? 'All'),
      is3D: Boolean(e.is3D),
      plantColor: String(e.plantColor ?? effDef?.defaultPlantColor ?? 'Color2'),
      affectGradientsAndDecals: Boolean(e.affectGradientsAndDecals),
      requireInBounds: Boolean(e.requireInBounds),
      seed: Math.max(0, Math.min(500, Math.trunc(e.seed ?? 250))),
      customOptions: Array.isArray(e.customOptions)
        ? e.customOptions.map((co) => ({
            name: String(co.name),
            kind: co.kind === 'string' ? 'string' : 'int',
            options: Array.isArray(co.options) ? co.options.map(String) : [],
            value: co.value,
          }))
        : [],
      matrix,
    };
    return restored;
  });

  if (dimensionsChanged) {
    level.lightMapPng = null;
  }

  return {
    result: {
      op: 'restore_room_state',
      ok: true,
      width: w,
      height: h,
      cameras: level.cameras.length,
      props: level.props.length,
      effects: level.effects.length,
    },
    lightmapModified: dimensionsChanged,
  };
}

// ============================================================================
// Main Patch Executor
// ============================================================================

export function applyArenaPatchOps(
  level: Level,
  ops: ArenaPatchOp[],
  catalog: Catalog | null
): { results: Array<Record<string, unknown>>; lightmapModified: boolean } {
  let lmCanvas: LightMapCanvas | null = null;
  let lightmapModified = false;
  const results: Array<Record<string, unknown>> = [];

  const flushLightmapIfOpen = () => {
    if (lmCanvas) {
      level.lightMapPng = lmCanvas.toPngBuffer();
      lmCanvas = null;
    }
  };

  for (let i = 0; i < ops.length; i++) {
    const op = ops[i];

    // Coalesce consecutive lightmap brush strokes into a single PNG decode/encode cycle
    if (op.op === 'paint_lightmap_circle') {
      if (!lmCanvas) {
        lmCanvas = new LightMapCanvas(level.width, level.height, level.lightMapPng);
      }
      const radius = Math.max(0.35, Math.min(40, Number(op.radius ?? 2.2)));
      const feather = Math.max(0, Math.min(16, Number(op.feather ?? 0.6)));
      const opacity = Math.max(0.05, Math.min(1, Number(op.opacity ?? 1)));
      const hasVal = op.value !== undefined && op.value !== null;
      const mode = op.mode ?? (hasVal ? (Number(op.value) >= 128 ? 'light' : 'shadow') : 'light');
      lmCanvas.drawEllipse({
        cx: Number(op.x) + 0.5,
        cy: Number(op.y) + 0.5,
        rx: radius,
        ry: radius,
        mode,
        value: hasVal ? Number(op.value) : undefined,
        feather,
        opacity,
      });
      lightmapModified = true;
      results.push({ index: i, op: op.op, ok: true });
      continue;
    }

    flushLightmapIfOpen();

    switch (op.op) {
      case 'set_cell': {
        const x = Math.trunc(op.x);
        const y = Math.trunc(op.y);
        if (!level.isInBounds(x, y)) {
          if (op.ignoreOutOfBounds) {
            results.push({ index: i, op: op.op, skipped: true });
            break;
          }
          throw new HttpError(400, `Coordinate (${x}, ${y}) is out of bounds (${level.width}x${level.height})`);
        }
        normalizeLayer(op.layer ?? 1);
        level.setCell({ ...op, x, y });
        results.push({ index: i, op: op.op, ok: true });
        break;
      }

      case 'fill_rect': {
        const layers = op.layers ?? (op.layer !== undefined ? [op.layer] : [1]);
        const modifiedCells = level.fillRect(op.x1, op.y1, op.x2, op.y2, {
          layers,
          geo: op.geo,
          addObjects: op.addObjects,
          removeObjects: op.removeObjects,
          material: op.material,
          hollow: op.hollow,
        });
        results.push({ index: i, op: op.op, modifiedCells });
        break;
      }

      case 'carve_rect': {
        const modifiedCells = level.carveRect(op.x1, op.y1, op.x2, op.y2, op.layers ?? [1]);
        results.push({ index: i, op: op.op, modifiedCells });
        break;
      }

      case 'flood_fill': {
        results.push({ index: i, ...executeFloodFill(level, op) });
        break;
      }

      case 'paste_cells': {
        results.push({ index: i, ...executePasteCells(level, op) });
        break;
      }

      case 'set_beam': {
        const layer = op.layer ?? 1;
        const remove = Boolean(op.remove);
        if (op.x1 !== undefined && op.y1 !== undefined && op.x2 !== undefined && op.y2 !== undefined) {
          const x1 = Math.trunc(op.x1);
          const y1 = Math.trunc(op.y1);
          const x2 = Math.trunc(op.x2);
          const y2 = Math.trunc(op.y2);
          if (x1 !== x2 && y1 !== y2) {
            throw new HttpError(400, `set_beam #${i} line must be horizontal or vertical`);
          }
          const obj = y1 === y2 ? OBJECT_TYPE.HORIZONTAL_BEAM : OBJECT_TYPE.VERTICAL_BEAM;
          const modifiedCells = level.fillRect(x1, y1, x2, y2, {
            layers: [layer],
            geo: null,
            ...(remove ? { removeObjects: [obj] } : { addObjects: [obj] }),
          });
          results.push({ index: i, op: op.op, modifiedCells });
        } else {
          if (op.x === undefined || op.y === undefined) {
            throw new HttpError(400, `set_beam #${i} requires either (x, y) or (x1, y1, x2, y2)`);
          }
          const cell = level.getCell(layer, Math.trunc(op.x), Math.trunc(op.y));
          const dir = String(op.direction ?? 'v').toLowerCase();
          if (dir === 'clear' || dir === 'none') {
            cell.objects.delete(OBJECT_TYPE.VERTICAL_BEAM);
            cell.objects.delete(OBJECT_TYPE.HORIZONTAL_BEAM);
          } else {
            const targets: number[] = [];
            if (dir === 'v' || dir === 'both' || dir === 'cross') targets.push(OBJECT_TYPE.VERTICAL_BEAM);
            if (dir === 'h' || dir === 'both' || dir === 'cross') targets.push(OBJECT_TYPE.HORIZONTAL_BEAM);
            if (targets.length === 0) targets.push(OBJECT_TYPE.VERTICAL_BEAM);
            for (const t of targets) {
              if (remove) cell.objects.delete(t);
              else cell.objects.add(t);
            }
          }
          results.push({ index: i, op: op.op, ok: true });
        }
        break;
      }

      case 'add_beam': {
        const modifiedCells = level.addBeam(op as unknown as Record<string, unknown>);
        results.push({ index: i, op: op.op, modifiedCells });
        break;
      }

      case 'build_shortcut': {
        const res = level.buildShortcut(op as unknown as Record<string, unknown>);
        results.push({ index: i, op: op.op, ...res });
        break;
      }

      case 'auto_route_shortcut': {
        results.push({ index: i, ...executeAutoRouteShortcut(level, op) });
        break;
      }

      case 'apply_stamp': {
        const compiled = generateArenaStampOps(op.stampId, {
          x: op.x,
          y: op.y,
          facing: op.facing,
          flipX: op.flipX,
          flipY: op.flipY,
          layer: op.layer,
          material: op.material,
          pipeLength: op.pipeLength,
        });
        let appliedCells = 0;
        for (const subOp of compiled.ops) {
          if (subOp.op === 'set_cell') {
            const sx = Math.trunc(subOp.x);
            const sy = Math.trunc(subOp.y);
            if (!level.isInBounds(sx, sy)) continue;
            level.setCell({ ...subOp, x: sx, y: sy });
            appliedCells++;
          }
        }
        results.push({
          index: i,
          op: op.op,
          stampId: op.stampId,
          origin: compiled.origin,
          bounds: compiled.bounds,
          appliedCells,
        });
        break;
      }

      case 'place_tile': {
        const res = level.placeTile({ ...op, catalog });
        results.push({ index: i, op: op.op, ...res });
        break;
      }

      case 'remove_tile': {
        const res = level.removeTile({ ...op, catalog });
        results.push({ index: i, op: op.op, ...res });
        break;
      }

      case 'paint_material_cells': {
        const li = normalizeLayer(op.layer ?? 1);
        const mat = op.material === null || op.material === '' ? null : String(op.material);
        let modifiedCells = 0;
        for (const [cx, cy] of op.cells) {
          const x = Math.trunc(cx);
          const y = Math.trunc(cy);
          if (!level.isInBounds(x, y)) continue;
          level.layers[li][x][y].material = mat;
          modifiedCells++;
        }
        results.push({ index: i, op: op.op, modifiedCells, material: mat });
        break;
      }

      case 'add_prop': {
        const added = level.addProp({ ...op, catalog });
        results.push({ index: i, op: op.op, propIndex: added.index, name: added.prop.name });
        break;
      }

      case 'update_prop': {
        const updated = level.updateProp(op.index, op as unknown as Record<string, unknown>);
        results.push({ index: i, op: op.op, propIndex: updated.index, name: updated.prop.name });
        break;
      }

      case 'remove_prop': {
        const res = level.removeProp(op.index);
        results.push({ index: i, op: op.op, ...res });
        break;
      }

      case 'add_effect': {
        const added = level.addEffect({ ...op, catalog });
        results.push({ index: i, op: op.op, effectIndex: added.index, name: added.effect.name });
        break;
      }

      case 'update_effect': {
        const updated = level.updateEffect(op.effectIndex, op as unknown as Record<string, unknown>);
        results.push({ index: i, op: op.op, effectIndex: updated.index, name: updated.effect.name });
        break;
      }

      case 'paint_effect_cells': {
        const paintedCells = level.paintEffectCells(op.effectIndex, op.cells);
        results.push({ index: i, op: op.op, effectIndex: op.effectIndex, paintedCells });
        break;
      }

      case 'paint_effect_rect': {
        const paintedCells = level.paintEffectRect(op.effectIndex, op.x1, op.y1, op.x2, op.y2, op.value);
        results.push({ index: i, op: op.op, effectIndex: op.effectIndex, paintedCells });
        break;
      }

      case 'remove_effect': {
        const res = level.removeEffect(op.index);
        results.push({ index: i, op: op.op, ...res });
        break;
      }

      case 'add_camera': {
        const { index: cameraIndex, camera } = level.addCamera(op.x, op.y, op.corners ?? null);
        results.push({ index: i, op: op.op, cameraIndex, camera });
        break;
      }

      case 'move_camera': {
        const cam = level.moveCamera(op.index, op.x, op.y);
        results.push({ index: i, op: op.op, indexUpdated: op.index, camera: cam });
        break;
      }

      case 'update_camera': {
        const idx = Math.trunc(op.index);
        const cam = level.cameras[idx];
        if (!cam) {
          throw new HttpError(400, `Camera index ${idx} not found`);
        }
        if (op.x !== undefined) cam.x = Number(op.x);
        if (op.y !== undefined) cam.y = Number(op.y);
        if (Array.isArray(op.corners) && op.corners.length === 4) {
          cam.corners = op.corners.map((c) => ({
            angleDeg: Number(c.angleDeg || 0),
            offset: Number(c.offset || 0),
          }));
        }
        results.push({ index: i, op: op.op, cameraIndex: idx, camera: cam });
        break;
      }

      case 'remove_camera': {
        const res = level.removeCamera(op.index);
        results.push({ index: i, op: op.op, ...res });
        break;
      }

      case 'auto_tile_cameras': {
        const cams = level.autoTileCameras({ overlapX: op.overlapX, overlapY: op.overlapY });
        results.push({ index: i, op: op.op, cameraCount: cams.length });
        break;
      }

      case 'set_water': {
        level.setWater(op as unknown as Record<string, unknown>);
        results.push({ index: i, op: op.op, ok: true });
        break;
      }

      case 'set_light': {
        level.setLight(op as unknown as Record<string, unknown>);
        results.push({ index: i, op: op.op, ok: true });
        break;
      }

      case 'set_properties': {
        const defaultMedium =
          op.defaultMedium !== undefined
            ? op.defaultMedium
            : op.borderType !== undefined
              ? op.borderType === 'solid'
              : undefined;
        level.setProperties({
          defaultMaterial: op.defaultMaterial,
          tileSeed: op.tileSeed,
          defaultMedium,
          bufferTiles: op.bufferTiles,
        });
        results.push({ index: i, op: op.op, ok: true });
        break;
      }

      case 'resize': {
        const res = level.resize({
          width: op.width,
          height: op.height,
          anchorX: op.anchorX,
          anchorY: op.anchorY,
        });
        lightmapModified = true;
        results.push({ index: i, op: op.op, ...res });
        break;
      }

      case 'lightmap': {
        const lmRes = applyLightMapOperations(
          level,
          op.operations as unknown as Array<Record<string, unknown>>
        );
        lightmapModified = true;
        results.push({ index: i, op: op.op, ...lmRes });
        break;
      }

      case 'add_hanging_rope': {
        const [scRes] = applySculptOperations(
          level,
          [
            {
              op: 'add_hanging_rope',
              name: op.propName ?? 'Wire',
              x1: op.x1,
              y1: op.y1,
              x2: op.x2,
              y2: op.y2,
              sag: op.sag,
              depthOffset: op.depthOffset,
              thickness: op.thickness,
              releaseMode: op.releaseMode,
              renderTime: op.renderTime,
            },
          ],
          catalog
        );
        results.push({ index: i, ...scRes });
        break;
      }

      case 'organic_terrain':
      case 'scatter_props': {
        const [scRes] = applySculptOperations(
          level,
          [op as unknown as Record<string, unknown>],
          catalog
        );
        results.push({ index: i, ...scRes });
        break;
      }

      case 'carve_arch': {
        const archType = op.style === 'vault' ? 'flat_vault' : (op.style ?? 'round');
        const [scRes] = applySculptOperations(
          level,
          [
            {
              op: 'carve_arch',
              cx: op.cx,
              baseY: Math.round(op.cy + op.radiusY * 0.5),
              radiusX: op.radiusX,
              radiusY: op.radiusY,
              archType,
              layers: op.layers ?? [1],
              autoSlopes: op.autoSlopes ?? true,
            },
          ],
          catalog
        );
        results.push({ index: i, ...scRes });
        break;
      }

      case 'build_pillar': {
        const midY = Math.round((op.yTop + op.yBottom) / 2);
        const span = Math.abs(op.yBottom - op.yTop);
        const [scRes] = applySculptOperations(
          level,
          [
            {
              op: 'build_pillar',
              x: op.x,
              y1: op.yTop,
              y2: op.yBottom,
              width: op.width ?? 3,
              layers: op.layers ?? [1],
              material: op.material ?? null,
              brokenGapY1: op.broken && span >= 6 ? midY - 1 : null,
              brokenGapY2: op.broken && span >= 6 ? midY + 1 : null,
              seed: op.seed ?? 77,
            },
          ],
          catalog
        );
        results.push({ index: i, ...scRes });
        break;
      }

      case 'erode_edges': {
        const [scRes] = applySculptOperations(
          level,
          [
            {
              op: 'erode_edges',
              x1: op.x1,
              y1: op.y1,
              x2: op.x2,
              y2: op.y2,
              layers: op.layers ?? [1],
              strength: op.strength ?? 0.35,
              addSlopes: op.autoSlopes ?? true,
              seed: op.seed ?? 202,
            },
          ],
          catalog
        );
        results.push({ index: i, ...scRes });
        break;
      }

      case 'backdrop_framing': {
        const styleMap: Record<string, string> = {
          arches: 'ruin',
          ribs: 'industrial',
          piers: 'cavern',
          skyline: 'megastructure',
        };
        const mappedStyle = op.style ? (styleMap[op.style] ?? 'ruin') : 'ruin';
        const [scRes] = applySculptOperations(
          level,
          [
            {
              op: 'backdrop_framing',
              style: mappedStyle,
              l2Material: op.layer === 3 ? null : (op.material ?? null),
              l3Material: op.layer === 3 ? (op.material ?? null) : null,
              pillarSpacing: op.spacing ?? 14,
              seed: op.seed ?? 303,
            },
          ],
          catalog
        );
        results.push({ index: i, ...scRes });
        break;
      }

      case 'auto_dress_edges': {
        const effectList = Array.isArray(op.effects) && op.effects.length > 0 ? op.effects : [null];
        const subResults: Array<Record<string, unknown>> = [];
        for (let ei = 0; ei < effectList.length; ei++) {
          const [scRes] = applySculptOperations(
            level,
            [
              {
                op: 'auto_dress_edges',
                target: 'solid_rim',
                sourceLayer: op.layers?.[0] ?? 1,
                effectName: effectList[ei],
                patchMaterial: ei === 0 ? (op.secondaryMaterial ?? null) : null,
                patchLayers: op.layers ?? [1],
                seed: (op.seed ?? 404) + ei * 17,
              },
            ],
            catalog
          );
          subResults.push(scRes);
        }
        results.push({ index: i, op: op.op, passes: subResults });
        break;
      }

      case 'restore_room_state': {
        const restored = executeRestoreRoomState(level, op, catalog);
        if (restored.lightmapModified) lightmapModified = true;
        results.push({ index: i, ...restored.result });
        break;
      }

      default: {
        const exhaustive: never = op;
        throw new HttpError(400, `Unsupported patch operation: ${String(exhaustive)}`);
      }
    }
  }

  flushLightmapIfOpen();
  return { results, lightmapModified };
}

// ============================================================================
// Complete ArenaRoomPayload Serializer
// ============================================================================

export function serializeRoomPayload(level: Level, roomPath: string): ArenaRoomPayload {
  const w = level.width;
  const h = level.height;
  const layers: RoomLayerData[] = [];
  const tileHeads: TileHeadPlacement[] = [];
  const tileCounts: Record<string, number> = {};
  const materialCounts: Record<string, number> = {};

  for (let l = 0; l < LAYER_COUNT; l++) {
    const layerNum = (l + 1) as LayerIndex;
    const geo: GeoTypeId[] = new Array(w * h);
    const objects: Array<[number, number, ObjectTypeId[]]> = [];
    const materials: Array<[number, number, string]> = [];

    for (let y = 0; y < h; y++) {
      const rowOff = y * w;
      for (let x = 0; x < w; x++) {
        const cell = level.layers[l][x][y];
        geo[rowOff + x] = cell.geo as GeoTypeId;
        if (cell.objects.size > 0) {
          objects.push([
            x,
            y,
            Array.from(cell.objects).sort((a, b) => a - b) as ObjectTypeId[],
          ]);
        }
        if (cell.material) {
          materials.push([x, y, cell.material]);
          materialCounts[cell.material] = (materialCounts[cell.material] || 0) + 1;
        }
        if (cell.tileHead) {
          tileHeads.push({
            x,
            y,
            layer: layerNum,
            name: cell.tileHead.name,
            chainEnd: cell.tileHead.chainEnd ?? null,
          });
          tileCounts[cell.tileHead.name] = (tileCounts[cell.tileHead.name] || 0) + 1;
        }
      }
    }

    layers.push({ layer: layerNum, geo, objects, materials });
  }

  let lightStats = null;
  if (level.lightMapPng) {
    try {
      const lm = new LightMapCanvas(w, h, level.lightMapPng);
      lightStats = lm.computeStats();
    } catch {
      lightStats = null;
    }
  }

  const nodes = computeRoomNodes(level);

  const effects: RoomEffect[] = level.effects.map((e, index) => {
    let paintedCells = 0;
    let maxVal = 0;
    const flatMatrix: number[] = new Array(w * h);
    for (let y = 0; y < h; y++) {
      const rowOff = y * w;
      for (let x = 0; x < w; x++) {
        const v = Number(e.matrix?.[x]?.[y] ?? 0);
        flatMatrix[rowOff + x] = v;
        if (v > 0) {
          paintedCells++;
          if (v > maxVal) maxVal = v;
        }
      }
    }

    return {
      index,
      name: e.name,
      type: e.type,
      layer: (e.layer || 'All') as EffectLayerMode,
      is3D: Boolean(e.is3D),
      plantColor: (e.plantColor || 'Color2') as PlantColorMode,
      affectGradientsAndDecals: Boolean(e.affectGradientsAndDecals),
      requireInBounds: Boolean(e.requireInBounds),
      seed: Math.trunc(e.seed ?? 0),
      useLayers: Boolean(e.useLayers),
      use3D: Boolean(e.use3D),
      usePlantColors: Boolean(e.usePlantColors),
      useDecalAffect: Boolean(e.useDecalAffect),
      optionalInBounds: Boolean(e.optionalInBounds),
      customOptions: Array.isArray(e.customOptions) ? e.customOptions : [],
      paintedCells,
      maxVal,
      matrix: flatMatrix,
    };
  });

  const props: RoomProp[] = level.props.map((p, index) => {
    const q = p.quad || [];
    const quad: [Vec2, Vec2, Vec2, Vec2] = [
      q[0] ? { x: q[0].x, y: q[0].y } : { x: 0, y: 0 },
      q[1] ? { x: q[1].x, y: q[1].y } : { x: 2, y: 0 },
      q[2] ? { x: q[2].x, y: q[2].y } : { x: 2, y: 2 },
      q[3] ? { x: q[3].x, y: q[3].y } : { x: 0, y: 2 },
    ];
    return {
      index,
      name: p.name,
      depthOffset: p.depthOffset,
      renderOrder: p.renderOrder,
      renderTime: p.renderTime === 'postEffects' ? 'postEffects' : 'preEffects',
      seed: p.seed,
      variation: p.variation ?? 1,
      customDepth: p.customDepth ?? null,
      customColor: p.customColor ?? null,
      applyColor: Boolean(p.applyColor),
      quad,
      rope: p.rope
        ? {
            releaseMode: p.rope.releaseMode,
            thickness: p.rope.thickness,
            points: p.rope.points.map((pt) => ({ x: pt.x, y: pt.y })),
          }
        : null,
      fezTree: p.fezTree
        ? {
            trunkPos: { x: p.fezTree.trunkPos.x, y: p.fezTree.trunkPos.y },
            trunkAngleDeg: p.fezTree.trunkAngleDeg,
            leafDensity: p.fezTree.leafDensity,
            effectColor: p.fezTree.effectColor,
          }
        : null,
      mosaicPlant: p.mosaicPlant
        ? {
            effectColor: p.mosaicPlant.effectColor as PlantColorMode,
            colorIntensity: p.mosaicPlant.colorIntensity as MosaicIntensity,
            hasFlowers: Boolean(p.mosaicPlant.hasFlowers),
            flowerColor: p.mosaicPlant.flowerColor as PlantColorMode,
          }
        : null,
    };
  });

  const topTiles = Object.entries(tileCounts)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 20)
    .map(([name, count]) => ({ name, count }));

  const topMaterials = Object.entries(materialCounts)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 20)
    .map(([name, count]) => ({ name, count }));

  const workLayer =
    level.workLayer === 1 || level.workLayer === 2 || level.workLayer === 3
      ? (level.workLayer as LayerIndex)
      : 1;

  return {
    name: level.name,
    filePath: roomPath,
    width: w,
    height: h,
    bufferTiles: { ...level.bufferTiles },
    defaultMaterial: level.defaultMaterial,
    tileSeed: level.tileSeed,
    defaultMedium: level.defaultMedium,
    borderType: level.defaultMedium ? 'solid' : 'passable',
    workLayer,
    water: {
      hasWater: level.hasWater,
      waterLevel: level.waterLevel,
      isWaterInFront: level.isWaterInFront,
    },
    light: {
      hasSunlight: level.hasSunlight,
      angleDeg: level.lightAngle,
      distance: level.lightDistance,
      hasLightMapPng: Boolean(level.lightMapPng),
      lightmapWidth: w * 20 + 300,
      lightmapHeight: h * 20 + 300,
      stats: lightStats,
    },
    cameras: level.cameras.map((c, index) => ({
      index,
      x: c.x,
      y: c.y,
      width: CAMERA_SIZE.width,
      height: CAMERA_SIZE.height,
      corners: c.corners,
    })),
    layers,
    nodes,
    tilesSummary: {
      totalTileHeads: tileHeads.length,
      uniqueTiles: Object.keys(tileCounts).length,
      topTiles,
      topMaterials,
      tileHeads,
    },
    props,
    effects,
  };
}
