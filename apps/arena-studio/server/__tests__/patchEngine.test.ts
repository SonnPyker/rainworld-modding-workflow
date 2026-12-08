import { describe, expect, it } from 'vitest';
import { Catalog } from 'rained-mcp/src/catalog/index.js';
import { GEO_TYPE, OBJECT_TYPE } from 'rained-mcp/src/level/constants.js';
import { Level } from 'rained-mcp/src/level/model.js';
import { computeRoomNodes, traceShortcut } from 'rained-mcp/src/level/nodes.js';
import { LightMapCanvas } from 'rained-mcp/src/level/lightmap.js';
import {
  applyArenaPatchOps,
  serializeRoomPayload,
  validatePatchRequest,
} from '../patchEngine.js';

function createTestLevel() {
  return Level.createDefault({
    name: 'unit_arena',
    width: 72,
    height: 43,
    preset: 'empty_box',
    bufferTiles: { left: 2, top: 2, right: 2, bot: 2 },
    autoCameras: true,
  });
}

describe('patchEngine — all ArenaPatchOp operations', () => {
  const catalog = new Catalog();

  it('executes geometry ops: set_cell, fill_rect, carve_rect, flood_fill, paste_cells', () => {
    const level = createTestLevel();
    const { results } = applyArenaPatchOps(
      level,
      [
        { op: 'set_cell', x: 10, y: 10, layer: 1, geo: GEO_TYPE.SOLID, material: 'Steel' },
        { op: 'fill_rect', x1: 20, y1: 20, x2: 26, y2: 26, layer: 1, geo: GEO_TYPE.SOLID, hollow: true },
        { op: 'flood_fill', x: 23, y: 23, layer: 1, geo: GEO_TYPE.GLASS, material: 'Concrete' },
        { op: 'carve_rect', x1: 22, y1: 22, x2: 24, y2: 24, layers: [1] },
        {
          op: 'paste_cells',
          cells: [
            { x: 12, y: 12, layer: 1, geo: GEO_TYPE.PLATFORM, objects: [OBJECT_TYPE.SPEAR], material: 'Concrete' },
            { x: 999, y: 999, layer: 1, geo: GEO_TYPE.SOLID },
          ],
          ignoreOutOfBounds: true,
        },
      ],
      catalog
    );

    expect(results).toHaveLength(5);
    expect(level.layers[0][10][10].geo).toBe(GEO_TYPE.SOLID);
    expect(level.layers[0][10][10].material).toBe('Steel');
    // Interior of 7x7 hollow rect is 5x5 = 25 cells, flood-filled to GLASS then 3x3 center carved to AIR
    expect(level.layers[0][21][21].geo).toBe(GEO_TYPE.GLASS);
    expect(level.layers[0][23][23].geo).toBe(GEO_TYPE.AIR);
    expect(level.layers[0][12][12].geo).toBe(GEO_TYPE.PLATFORM);
    expect(level.layers[0][12][12].objects.has(OBJECT_TYPE.SPEAR)).toBe(true);
  });

  it('executes set_beam, add_beam, build_shortcut, auto_route_shortcut, and all 6 apply_stamp presets', () => {
    const level = createTestLevel();

    // Ensure solid walls on left/right/bottom to route through
    applyArenaPatchOps(
      level,
      [
        { op: 'fill_rect', x1: 2, y1: 2, x2: 12, y2: 40, layer: 1, geo: GEO_TYPE.SOLID },
        { op: 'fill_rect', x1: 58, y1: 2, x2: 69, y2: 40, layer: 1, geo: GEO_TYPE.SOLID },
        { op: 'fill_rect', x1: 2, y1: 32, x2: 69, y2: 40, layer: 1, geo: GEO_TYPE.SOLID },
        { op: 'set_beam', x1: 30, y1: 10, x2: 30, y2: 25, layer: 1 },
        { op: 'add_beam', x1: 25, y1: 18, x2: 38, y2: 18, layer: 1 },
        {
          op: 'build_shortcut',
          entranceX: 11,
          entranceY: 12,
          openSide: 'right',
          endpointType: 'entrance',
          length: 4,
        },
        {
          op: 'auto_route_shortcut',
          startX: 11,
          startY: 26,
          endX: 59,
          endY: 26,
          endpointType: 'shortcut_entrance',
          openSideStart: 'right',
          openSideEnd: 'left',
          ensureCollars: true,
        },
        {
          op: 'auto_route_shortcut',
          startX: 59,
          startY: 14,
          endX: 65,
          endY: 10,
          endpointType: 'creature_den',
          openSideStart: 'left',
          ensureCollars: true,
        },
        { op: 'apply_stamp', stampId: 'blast_door_gate_arch', x: 35, y: 26, flipX: true },
        { op: 'apply_stamp', stampId: 'organic_rock_pillar', x: 22, y: 20 },
        { op: 'apply_stamp', stampId: 'ruined_girder_bridge', x: 46, y: 18 },
      ],
      catalog
    );

    // Check poles
    expect(level.layers[0][30][15].objects.has(OBJECT_TYPE.VERTICAL_BEAM)).toBe(true);
    expect(level.layers[0][30][18].objects.has(OBJECT_TYPE.HORIZONTAL_BEAM)).toBe(true);

    // Verify all 3 shortcuts trace cleanly via Rain World node tracer
    const traceExit = traceShortcut(level, 11, 12);
    expect(traceExit.valid).toBe(true);
    expect(traceExit.kind).toBe('Exit');

    const traceInternal = traceShortcut(level, 11, 26);
    expect(traceInternal.valid).toBe(true);
    expect(traceInternal.kind).toBe('InternalShortcut');

    const traceDen = traceShortcut(level, 59, 14);
    expect(traceDen.valid).toBe(true);
    expect(traceDen.kind).toBe('Den');

    const nodes = computeRoomNodes(level);
    expect(nodes.exits.length).toBeGreaterThanOrEqual(1);
    expect(nodes.dens.length).toBeGreaterThanOrEqual(1);
  });

  it('executes materials, tiles, props, ropes, effects, cameras, water, light, properties, lightmap & resize', () => {
    const level = createTestLevel();
    const firstTile = catalog.tiles.tiles[0];

    const { results, lightmapModified } = applyArenaPatchOps(
      level,
      [
        {
          op: 'paint_material_cells',
          layer: 1,
          material: 'Rough Rock',
          cells: [
            [15, 15],
            [16, 15],
          ],
        },
        ...(firstTile
          ? [
              {
                op: 'place_tile' as const,
                tileName: firstTile.name,
                x: 20,
                y: 20,
                layer: 1 as const,
                mode: 'geometry' as const,
              },
              {
                op: 'remove_tile' as const,
                x: 20,
                y: 20,
                layer: 1 as const,
              },
            ]
          : []),
        { op: 'add_prop', name: 'Wire', x: 25, y: 12, depthOffset: 5 },
        { op: 'update_prop', index: 0, depthOffset: 12, renderTime: 'postEffects' },
        { op: 'add_hanging_rope', propName: 'Wire', x1: 15, y1: 10, x2: 35, y2: 12, sag: 4 },
        { op: 'add_effect', name: 'Slime', fillValue: 0, layer: 'All' },
        { op: 'update_effect', effectIndex: 0, layer: '1', seed: 123 },
        { op: 'paint_effect_rect', effectIndex: 0, x1: 10, y1: 10, x2: 14, y2: 12, value: 80 },
        {
          op: 'paint_effect_cells',
          effectIndex: 0,
          cells: [
            [10, 10, 50],
            [11, 10, 95],
          ],
        },
        { op: 'add_camera', x: 5, y: 2 },
        { op: 'move_camera', index: 1, x: 10, y: 3 },
        {
          op: 'update_camera',
          index: 1,
          corners: [
            { angleDeg: 15, offset: 0.2 },
            { angleDeg: 0, offset: 0 },
            { angleDeg: 0, offset: 0 },
            { angleDeg: 0, offset: 0 },
          ],
        },
        { op: 'set_water', hasWater: true, waterLevel: 8, isWaterInFront: false },
        { op: 'set_light', hasSunlight: true, lightAngle: 145, lightDistance: 3 },
        { op: 'set_properties', defaultMaterial: 'Steel', tileSeed: 222, borderType: 'solid' },
        { op: 'paint_lightmap_circle', x: 20, y: 15, radius: 3, mode: 'shadow', opacity: 0.9 },
        {
          op: 'lightmap',
          operations: [{ op: 'sun_shaft', x: 35, y: 5, width: 6, length: 30, mode: 'light' }],
        },
      ],
      catalog
    );

    expect(results.length).toBeGreaterThanOrEqual(15);
    expect(lightmapModified).toBe(true);
    expect(level.layers[0][15][15].material).toBe('Rough Rock');
    expect(level.props).toHaveLength(2);
    expect(level.props[0].depthOffset).toBe(12);
    expect(level.props[0].renderTime).toBe('postEffects');
    expect(level.props[1].rope?.points.length).toBeGreaterThan(2);

    expect(level.effects).toHaveLength(1);
    expect(level.effects[0].layer).toBe('1');
    expect(level.effects[0].seed).toBe(123);
    expect(level.effects[0].matrix[10][10]).toBe(50);
    expect(level.effects[0].matrix[11][10]).toBe(95);
    expect(level.effects[0].matrix[12][10]).toBe(80);

    expect(level.cameras[1].x).toBe(10);
    expect(level.cameras[1].corners[0].angleDeg).toBe(15);
    expect(level.hasWater).toBe(true);
    expect(level.waterLevel).toBe(8);
    expect(level.isWaterInFront).toBe(false);
    expect(level.lightAngle).toBe(145);
    expect(level.defaultMaterial).toBe('Steel');
    expect(level.defaultMedium).toBe(true);

    // Lightmap has real shaded pixels
    const lmStats = new LightMapCanvas(level.width, level.height, level.lightMapPng).computeStats();
    expect(lmStats.shadedPercent).toBeGreaterThan(0);

    // Test resize + remove ops
    applyArenaPatchOps(
      level,
      [
        { op: 'remove_prop', index: 1 },
        { op: 'remove_effect', index: 0 },
        { op: 'remove_camera', index: 1 },
        { op: 'resize', width: 80, height: 48, anchorX: -1, anchorY: -1 },
        { op: 'auto_tile_cameras' },
      ],
      catalog
    );
    expect(level.width).toBe(80);
    expect(level.height).toBe(48);
    expect(level.props).toHaveLength(1);
    expect(level.effects).toHaveLength(0);
    expect(level.cameras.length).toBeGreaterThanOrEqual(2);
  });

  it('executes sculpt ops and full restore_room_state round-trip', () => {
    const level = createTestLevel();
    applyArenaPatchOps(
      level,
      [
        { op: 'organic_terrain', edge: 'bottom', minThickness: 4, maxThickness: 8, layers: [1], seed: 42 },
        { op: 'carve_arch', cx: 36, cy: 20, radiusX: 12, radiusY: 10, layers: [1] },
        { op: 'build_pillar', x: 20, yTop: 6, yBottom: 34, width: 3, layers: [1, 2], seed: 7 },
        { op: 'erode_edges', layers: [1], strength: 0.3, seed: 9 },
        { op: 'backdrop_framing', style: 'ribs', layer: 2, spacing: 14, seed: 3 },
        { op: 'auto_dress_edges', effects: ['Slime'], layers: [1], seed: 5 },
        { op: 'scatter_props', props: ['Wire'], count: 2, seed: 11 },
      ],
      catalog
    );

    const beforeSnapshot = serializeRoomPayload(level, 'unit_arena.txt');
    expect(beforeSnapshot.effects.length).toBeGreaterThanOrEqual(1);
    expect(beforeSnapshot.effects[0].matrix).toHaveLength(level.width * level.height);

    // Heavily mutate level
    applyArenaPatchOps(
      level,
      [
        { op: 'carve_rect', x1: 0, y1: 0, x2: 71, y2: 42, layers: [1, 2, 3] },
        { op: 'set_water', hasWater: true, waterLevel: 20 },
        { op: 'remove_effect', index: 0 },
      ],
      catalog
    );
    expect(level.effects).toHaveLength(0);
    expect(level.hasWater).toBe(true);

    // Restore full room state (Undo)
    applyArenaPatchOps(
      level,
      [
        {
          op: 'restore_room_state',
          room: {
            width: beforeSnapshot.width,
            height: beforeSnapshot.height,
            bufferTiles: beforeSnapshot.bufferTiles,
            defaultMaterial: beforeSnapshot.defaultMaterial,
            tileSeed: beforeSnapshot.tileSeed,
            defaultMedium: beforeSnapshot.defaultMedium,
            water: beforeSnapshot.water,
            light: {
              hasSunlight: beforeSnapshot.light.hasSunlight,
              angleDeg: beforeSnapshot.light.angleDeg,
              distance: beforeSnapshot.light.distance,
            },
            cameras: beforeSnapshot.cameras,
            layers: beforeSnapshot.layers,
            props: beforeSnapshot.props,
            effects: beforeSnapshot.effects,
            tileHeads: beforeSnapshot.tilesSummary.tileHeads,
          },
        },
      ],
      catalog
    );

    const afterRestore = serializeRoomPayload(level, 'unit_arena.txt');
    expect(afterRestore.layers).toEqual(beforeSnapshot.layers);
    expect(afterRestore.water).toEqual(beforeSnapshot.water);
    expect(afterRestore.effects.length).toBe(beforeSnapshot.effects.length);
    expect(afterRestore.effects[0].matrix).toEqual(beforeSnapshot.effects[0].matrix);
    expect(afterRestore.props.length).toBe(beforeSnapshot.props.length);
  });

  it('rejects malformed ops via Zod validation', () => {
    expect(() => validatePatchRequest({ ops: [] })).toThrow();
    expect(() => validatePatchRequest({ ops: [{ op: 'unknown_op' }] })).toThrow();
    expect(() => validatePatchRequest({ ops: [{ op: 'set_cell', x: 'bad', y: 1 }] })).toThrow();
  });
});
