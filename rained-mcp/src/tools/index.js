import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { resolveConfig, DEFAULT_WORKSPACE_ROOT } from '../config.js';
import { getCatalog } from '../catalog/index.js';
import { Level } from '../level/model.js';
import { loadLevel, saveLevel } from '../level/format.js';
import { renderLevelAscii } from '../level/ascii.js';
import { lintLevel } from '../level/linter.js';
import { isRenderedRoomText, parseRenderedRoomText, renderRenderedRoomAscii } from '../level/rendered.js';
import { renderWithDrizzle } from '../render/drizzle.js';
import { renderPalettePreview } from '../render/preview.js';
import { renderRoomMockup, renderRegionMockupSvg } from '../render/mockup.js';
import { applyLightMapOperations } from '../level/lightmap.js';
import { applySculptOperations } from '../level/sculpt.js';
import { analyzePlayability } from '../level/playtest.js';
import { createSnapshot, listSnapshots, diffLevelFiles } from '../level/diff.js';
import {
  loadWorldFile,
  saveWorldFile,
  addOrUpdateRoom,
  connectRooms,
  addCreatureSpawn,
  addConditionalLink,
  validateWorld,
} from '../region/world.js';
import { loadPropertiesFile, savePropertiesFile } from '../region/properties.js';
import { loadMapFile, saveMapFile } from '../region/map.js';
import { loadLocksFile, saveLocksFile, setGateLock } from '../region/locks.js';
import {
  getBridgeStatus,
  sendBridgeCommand,
  getBridgeEvents,
  checkBridgeInstall,
  launchRainedGui,
} from '../bridge/client.js';
import { startWorkbench, getWorkbenchStatus, stopWorkbench } from '../workbench/server.js';
import {
  WORKFLOW_STAGES,
  initWorkflow,
  getWorkflowStatus,
  advanceWorkflowStage,
  manageFeedbackPins,
  manageUatChecklist,
} from '../workflow/state.js';
import { packageAndDeployMod, inspectRainWorldLogs, VALID_MOD_TYPES } from '../workflow/deploy_uat.js';

function configFromArgs(args = {}) {
  return {
    rainedDir: args.rainedDir,
    dataDir: args.dataDir,
    rainedConsoleExe: args.rainedConsoleExe,
    bridgeDir: args.bridgeDir,
    rainWorldDir: args.rainWorldDir,
  };
}

function isProtectedReadOnlyDir(targetPath, cfg) {
  const abs = path.resolve(targetPath);
  const protectedRoots = [
    cfg?.rainWorldDir,
    cfg?.rainedDir,
    path.join(DEFAULT_WORKSPACE_ROOT, 'Rain World'),
    path.join(DEFAULT_WORKSPACE_ROOT, 'rained'),
    path.join(DEFAULT_WORKSPACE_ROOT, 'rained_v2.5.1_win-x64'),
  ].filter(Boolean);
  for (const root of protectedRoots) {
    const absRoot = path.resolve(root);
    const rel = path.relative(absRoot, abs);
    if (rel === '' || (!rel.startsWith('..') && !path.isAbsolute(rel))) {
      return true;
    }
  }
  return false;
}

function loadLevelWithCatalog(filePath, args = {}) {
  const catalog = getCatalog(configFromArgs(args));
  const level = loadLevel(filePath, catalog);
  return { level, catalog };
}

export const TOOLS = [
  {
    name: 'rained_env_info',
    description: 'Inspect Rained installation paths, Drizzle Data directory, catalog asset counts, and live Lua bridge status.',
    inputSchema: {
      type: 'object',
      properties: {
        rainedDir: { type: 'string', description: 'Optional override for Rained binary directory.' },
        dataDir: { type: 'string', description: 'Optional override for Drizzle Data directory.' },
        bridgeDir: { type: 'string', description: 'Optional override for live Lua bridge directory.' },
      },
    },
    async execute(args = {}) {
      const cfg = resolveConfig(configFromArgs(args));
      const catalog = getCatalog(configFromArgs(args));
      return {
        config: {
          rainedDir: cfg.rainedDir,
          rainedConsoleExe: cfg.rainedConsoleExe,
          assetsDir: cfg.assetsDir,
          drizzleCastDir: cfg.drizzleCastDir,
          dataDir: cfg.dataDir,
          rainWorldDir: cfg.rainWorldDir,
          bridgeDir: cfg.bridgeDir,
        },
        catalog: catalog.summary(),
        bridge: getBridgeStatus(configFromArgs(args)),
      };
    },
  },
  {
    name: 'rained_catalog_categories',
    description: 'List categories/groups in Rained catalogs (tiles, props, effects, or materials).',
    inputSchema: {
      type: 'object',
      required: ['kind'],
      properties: {
        kind: { type: 'string', enum: ['tiles', 'props', 'effects', 'materials'] },
        dataDir: { type: 'string' },
      },
    },
    async execute(args) {
      const catalog = getCatalog(configFromArgs(args));
      return {
        kind: args.kind,
        categories: catalog.listCategories(args.kind),
      };
    },
  },
  {
    name: 'rained_catalog_search',
    description: 'Search Rained tiles, props, effects, or materials by name, category, type, or tag.',
    inputSchema: {
      type: 'object',
      properties: {
        kind: { type: 'string', enum: ['all', 'tiles', 'props', 'effects', 'materials'], default: 'all' },
        query: { type: 'string', description: 'Case-insensitive substring query.' },
        category: { type: 'string', description: 'Filter by category/group name substring.' },
        type: { type: 'string', description: 'Filter by tile/prop/effect type (e.g. voxelStruct, box, rope, long, standardErosion).' },
        tag: { type: 'string', description: 'Filter tiles/props by tag substring.' },
        limit: { type: 'integer', default: 50 },
        offset: { type: 'integer', default: 0 },
        dataDir: { type: 'string' },
      },
    },
    async execute(args = {}) {
      const catalog = getCatalog(configFromArgs(args));
      return catalog.search(args);
    },
  },
  {
    name: 'rained_room_inspect',
    description: 'Parse and inspect a Rained level (.txt / .rwlz) or rendered Rain World room (.txt), returning dimensions, cameras, water, light, geometry counts, Rain World node indices (exits/dens), tiles, props, and effects.',
    inputSchema: {
      type: 'object',
      required: ['filePath'],
      properties: {
        filePath: { type: 'string', description: 'Path to .txt or .rwlz room file.' },
        dataDir: { type: 'string' },
      },
    },
    async execute(args) {
      const absPath = path.resolve(args.filePath);
      if (absPath.toLowerCase().endsWith('.txt')) {
        const raw = fs.readFileSync(absPath, 'utf8');
        if (isRenderedRoomText(raw)) {
          const parsed = parseRenderedRoomText(raw);
          const { grid, ...summary } = parsed;
          return { path: absPath, ...summary };
        }
      }
      const { level } = loadLevelWithCatalog(absPath, args);
      return { path: absPath, ...level.inspect() };
    },
  },
  {
    name: 'rained_room_ascii',
    description: 'Render an ASCII layer map (Layer 1/2/3 or composite) of a Rained room (.txt/.rwlz) or rendered Rain World room (.txt) so AI can inspect room layout directly in text.',
    inputSchema: {
      type: 'object',
      required: ['filePath'],
      properties: {
        filePath: { type: 'string', description: 'Path to .txt or .rwlz room file.' },
        layer: { description: '1, 2, 3, or "composite" (default 1).' },
        playableOnly: { type: 'boolean', default: false, description: 'Crop view to playable area inside border tiles.' },
        showCameras: { type: 'boolean', default: false, description: 'Overlay camera corner indices.' },
        x: { type: 'integer', description: 'Optional crop origin X.' },
        y: { type: 'integer', description: 'Optional crop origin Y.' },
        width: { type: 'integer', description: 'Optional crop width.' },
        height: { type: 'integer', description: 'Optional crop height.' },
        rulers: { type: 'boolean', default: true },
        legend: { type: 'boolean', default: true },
        dataDir: { type: 'string' },
      },
    },
    async execute(args) {
      const absPath = path.resolve(args.filePath);
      if (absPath.toLowerCase().endsWith('.txt')) {
        const raw = fs.readFileSync(absPath, 'utf8');
        if (isRenderedRoomText(raw)) {
          const room = parseRenderedRoomText(raw);
          return { path: absPath, format: 'rendered_game_room', ascii: renderRenderedRoomAscii(room, args) };
        }
      }
      const { level } = loadLevelWithCatalog(absPath, args);
      return {
        path: absPath,
        format: 'rained_level',
        width: level.width,
        height: level.height,
        ascii: renderLevelAscii(level, args),
      };
    },
  },
  {
    name: 'rained_room_create',
    description: 'Create a new Rained v2.5.1 / Drizzle-compatible room (.txt + companion lightmap .png, or .rwlz) from scratch.',
    inputSchema: {
      type: 'object',
      required: ['filePath'],
      properties: {
        filePath: { type: 'string', description: 'Destination path (.txt or .rwlz).' },
        width: { type: 'integer', default: 72 },
        height: { type: 'integer', default: 43 },
        preset: { type: 'string', enum: ['solid', 'empty_box', 'air'], default: 'empty_box', description: 'empty_box creates a carved room with walls/floor/ceiling; solid matches Rained default; air starts empty.' },
        defaultMaterial: { type: 'string', default: 'Concrete' },
        tileSeed: { type: 'integer', default: 100 },
        hasSunlight: { type: 'boolean', default: true },
        autoCameras: { type: 'boolean', default: true },
        bufferTiles: {
          type: 'object',
          properties: { left: { type: 'integer' }, top: { type: 'integer' }, right: { type: 'integer' }, bot: { type: 'integer' } },
        },
        dataDir: { type: 'string' },
      },
    },
    async execute(args) {
      const catalog = getCatalog(configFromArgs(args));
      const baseName = path.basename(args.filePath, path.extname(args.filePath));
      const level = Level.createDefault({
        name: baseName,
        width: args.width ?? 72,
        height: args.height ?? 43,
        preset: args.preset ?? 'empty_box',
        defaultMaterial: args.defaultMaterial ?? 'Concrete',
        tileSeed: args.tileSeed ?? 100,
        hasSunlight: args.hasSunlight ?? true,
        autoCameras: args.autoCameras ?? true,
        bufferTiles: args.bufferTiles ?? null,
      });
      const saved = saveLevel(level, args.filePath, catalog);
      return {
        ...saved,
        width: level.width,
        height: level.height,
        cameras: level.cameras.length,
        playableBounds: level.inspect().playableBounds,
      };
    },
  },
  {
    name: 'rained_room_edit_geometry',
    description: 'Edit room geometry: set_cell, fill_rect, carve_rect, add_beam, or build_shortcut (guaranteed-valid Rain World shortcut entrance + path + exit/den/scav/mole endpoint).',
    inputSchema: {
      type: 'object',
      required: ['filePath', 'action'],
      properties: {
        filePath: { type: 'string' },
        action: { type: 'string', enum: ['set_cell', 'fill_rect', 'carve_rect', 'add_beam', 'build_shortcut'] },
        layer: { type: 'integer', default: 1 },
        layers: { type: 'array', items: { type: 'integer' } },
        x: { type: 'integer' },
        y: { type: 'integer' },
        x1: { type: 'integer' },
        y1: { type: 'integer' },
        x2: { type: 'integer' },
        y2: { type: 'integer' },
        geo: { description: 'Geo type name or int: air, solid, slope_right_up, slope_left_up, slope_right_down, slope_left_down, platform, shortcut_entrance, glass.' },
        addObjects: { type: 'array', items: { description: 'Object names or IDs (horizontal_beam, vertical_beam, hive, shortcut, entrance, creature_den, rock, spear, crack, forbid_fly_chain, garbage_worm, waterfall, whack_a_mole_hole, worm_grass, scavenger_hole).' } },
        removeObjects: { type: 'array', items: {} },
        setObjects: { type: 'array', items: {} },
        material: { type: ['string', 'null'] },
        hollow: { type: 'boolean', default: false },
        entranceX: { type: 'integer' },
        entranceY: { type: 'integer' },
        openSide: { type: 'string', enum: ['left', 'right', 'up', 'down'] },
        endpointType: { type: 'string', enum: ['entrance', 'creature_den', 'scavenger_hole', 'whack_a_mole_hole', 'shortcut_entrance'] },
        length: { type: 'integer', default: 4 },
        pathPoints: { type: 'array', items: { type: 'array', items: { type: 'integer' } } },
        openWithPlatform: { type: 'boolean', default: false },
        dataDir: { type: 'string' },
      },
    },
    async execute(args) {
      const { level, catalog } = loadLevelWithCatalog(args.filePath, args);
      const res = level.applyBatch([{ ...args, op: args.action }], catalog)[0];
      const saved = saveLevel(level, args.filePath, catalog);
      return { ...saved, result: res };
    },
  },
  {
    name: 'rained_room_edit_tile',
    description: 'Place or remove a multi-cell tile in a room (supports normal, force, and geometry placement modes).',
    inputSchema: {
      type: 'object',
      required: ['filePath', 'action', 'x', 'y'],
      properties: {
        filePath: { type: 'string' },
        action: { type: 'string', enum: ['place', 'remove'] },
        tileName: { type: 'string', description: 'Required when action=place.' },
        x: { type: 'integer' },
        y: { type: 'integer' },
        layer: { type: 'integer', default: 1 },
        mode: { type: 'string', enum: ['normal', 'force', 'geometry'], default: 'normal' },
        removeGeometry: { type: 'boolean', default: false },
        chainEnd: { type: 'array', items: { type: 'integer' } },
        dataDir: { type: 'string' },
      },
    },
    async execute(args) {
      const { level, catalog } = loadLevelWithCatalog(args.filePath, args);
      const res = args.action === 'place'
        ? level.placeTile({ tileName: args.tileName, x: args.x, y: args.y, layer: args.layer ?? 1, mode: args.mode ?? 'normal', chainEnd: args.chainEnd ?? null, catalog })
        : level.removeTile({ x: args.x, y: args.y, layer: args.layer ?? 1, removeGeometry: Boolean(args.removeGeometry), catalog });
      const saved = saveLevel(level, args.filePath, catalog);
      return { ...saved, result: res };
    },
  },
  {
    name: 'rained_room_edit_prop',
    description: 'Add or remove a prop in a room (supports standard, soft, decal, tile-as-prop, rope, long, Fez Tree, Mosaic Plant).',
    inputSchema: {
      type: 'object',
      required: ['filePath', 'action'],
      properties: {
        filePath: { type: 'string' },
        action: { type: 'string', enum: ['add', 'remove'] },
        name: { type: 'string', description: 'Prop name (for add).' },
        index: { type: 'integer', description: 'Prop index (for remove).' },
        x: { type: 'number', description: 'Center X in cell coordinates.' },
        y: { type: 'number', description: 'Center Y in cell coordinates.' },
        width: { type: 'number' },
        height: { type: 'number' },
        rotationDeg: { type: 'number', default: 0 },
        quad: { type: 'array', description: 'Optional 4 quad corners [{x,y}, ...] in cell coords.' },
        depthOffset: { type: 'integer', default: 0, description: '0..29 (0=front of L1, 10=L2, 20=L3).' },
        renderOrder: { type: 'integer', default: 0 },
        seed: { type: 'integer', default: 500 },
        renderTime: { type: 'string', enum: ['preEffects', 'postEffects'], default: 'preEffects' },
        variation: { type: 'integer', default: 1 },
        applyColor: { type: 'boolean', default: false },
        customDepth: { type: 'integer' },
        customColor: { type: 'integer' },
        dataDir: { type: 'string' },
      },
    },
    async execute(args) {
      const { level, catalog } = loadLevelWithCatalog(args.filePath, args);
      const res = args.action === 'add'
        ? level.addProp({ ...args, catalog })
        : level.removeProp(args.index);
      const saved = saveLevel(level, args.filePath, catalog);
      return { ...saved, propCount: level.props.length, result: res };
    },
  },
  {
    name: 'rained_room_edit_effect',
    description: 'Add a Drizzle effect, paint effect strength over a rectangle (0..100), or remove an effect.',
    inputSchema: {
      type: 'object',
      required: ['filePath', 'action'],
      properties: {
        filePath: { type: 'string' },
        action: { type: 'string', enum: ['add', 'paint_rect', 'remove'] },
        name: { type: 'string' },
        effectIndex: { type: 'integer' },
        x1: { type: 'integer' },
        y1: { type: 'integer' },
        x2: { type: 'integer' },
        y2: { type: 'integer' },
        value: { type: 'number', default: 100 },
        fillValue: { type: 'number' },
        layer: { type: 'string' },
        is3D: { type: 'boolean' },
        plantColor: { type: 'string', enum: ['Color1', 'Color2', 'Dead'] },
        affectGradientsAndDecals: { type: 'boolean' },
        seed: { type: 'integer' },
        customOptions: { type: 'object' },
        dataDir: { type: 'string' },
      },
    },
    async execute(args) {
      const { level, catalog } = loadLevelWithCatalog(args.filePath, args);
      let res;
      if (args.action === 'add') {
        const added = level.addEffect({ ...args, catalog });
        res = { effectIndex: added.index, name: added.effect.name };
      } else if (args.action === 'paint_rect') {
        res = { paintedCells: level.paintEffectRect(args.effectIndex, args.x1, args.y1, args.x2, args.y2, args.value ?? 100) };
      } else {
        res = level.removeEffect(args.effectIndex);
      }
      const saved = saveLevel(level, args.filePath, catalog);
      return { ...saved, effectCount: level.effects.length, result: res };
    },
  },
  {
    name: 'rained_room_edit_camera',
    description: 'Manage room cameras (standard 70x40 tile / 1400x800px framing): add, move, remove, or auto_tile.',
    inputSchema: {
      type: 'object',
      required: ['filePath', 'action'],
      properties: {
        filePath: { type: 'string' },
        action: { type: 'string', enum: ['add', 'move', 'remove', 'auto_tile'] },
        index: { type: 'integer' },
        x: { type: 'number' },
        y: { type: 'number' },
        overlapX: { type: 'integer', default: 6 },
        overlapY: { type: 'integer', default: 4 },
        dataDir: { type: 'string' },
      },
    },
    async execute(args) {
      const { level, catalog } = loadLevelWithCatalog(args.filePath, args);
      let res;
      if (args.action === 'add') res = level.addCamera(args.x ?? 1, args.y ?? 1);
      else if (args.action === 'move') res = level.moveCamera(args.index, args.x, args.y);
      else if (args.action === 'remove') res = level.removeCamera(args.index);
      else res = { cameras: level.autoTileCameras({ overlapX: args.overlapX ?? 6, overlapY: args.overlapY ?? 4 }) };
      const saved = saveLevel(level, args.filePath, catalog);
      return { ...saved, cameraCount: level.cameras.length, cameras: level.cameras, result: res };
    },
  },
  {
    name: 'rained_room_edit_env',
    description: 'Configure room environment settings (water, light, defaultMaterial, tileSeed, bufferTiles, resize).',
    inputSchema: {
      type: 'object',
      required: ['filePath'],
      properties: {
        filePath: { type: 'string' },
        hasWater: { type: 'boolean' },
        waterLevel: { type: 'integer' },
        isWaterInFront: { type: 'boolean' },
        hasSunlight: { type: 'boolean' },
        lightAngle: { type: 'number' },
        lightDistance: { type: 'number' },
        defaultMaterial: { type: 'string' },
        tileSeed: { type: 'integer' },
        defaultMedium: { type: 'boolean' },
        bufferTiles: { type: 'object' },
        resize: {
          type: 'object',
          properties: { width: { type: 'integer' }, height: { type: 'integer' }, anchorX: { type: 'integer' }, anchorY: { type: 'integer' } },
        },
        dataDir: { type: 'string' },
      },
    },
    async execute(args) {
      const { level, catalog } = loadLevelWithCatalog(args.filePath, args);
      if (args.hasWater !== undefined || args.waterLevel !== undefined || args.isWaterInFront !== undefined) {
        level.setWater(args);
      }
      if (args.hasSunlight !== undefined || args.lightAngle !== undefined || args.lightDistance !== undefined) {
        level.setLight(args);
      }
      level.setProperties(args);
      let resizeResult = null;
      if (args.resize) {
        resizeResult = level.resize(args.resize);
      }
      const saved = saveLevel(level, args.filePath, catalog);
      return {
        ...saved,
        width: level.width,
        height: level.height,
        water: { hasWater: level.hasWater, waterLevel: level.waterLevel, isWaterInFront: level.isWaterInFront },
        light: { hasSunlight: level.hasSunlight, lightAngle: level.lightAngle, lightDistance: level.lightDistance },
        defaultMaterial: level.defaultMaterial,
        tileSeed: level.tileSeed,
        ...(resizeResult ? { resizeResult } : {}),
      };
    },
  },
  {
    name: 'rained_room_batch',
    description: 'Apply an ordered array of room editing operations (set_cell, fill_rect, carve_rect, add_beam, build_shortcut, place_tile, remove_tile, add_prop, remove_prop, add_effect, paint_effect_rect, remove_effect, add_camera, move_camera, remove_camera, auto_tile_cameras, set_water, set_light, set_properties, resize, organic_terrain, carve_arch, build_pillar, erode_edges, backdrop_framing, auto_dress_edges, add_hanging_rope, scatter_props, lightmap) in one atomic pass.',
    inputSchema: {
      type: 'object',
      required: ['filePath', 'operations'],
      properties: {
        filePath: { type: 'string' },
        operations: {
          type: 'array',
          items: { type: 'object', required: ['op'], properties: { op: { type: 'string' } } },
        },
        dataDir: { type: 'string' },
      },
    },
    async execute(args) {
      const { level, catalog } = loadLevelWithCatalog(args.filePath, args);
      const results = level.applyBatch(args.operations, catalog);
      const saved = saveLevel(level, args.filePath, catalog);
      return { ...saved, operationCount: results.length, results };
    },
  },
  {
    name: 'rained_room_lint',
    description: 'Validate a Rained room for format compliance, cameras, shortcuts, detached tile bodies, catalog assets, lightmap presence, and optional world_XX.txt entrance parity.',
    inputSchema: {
      type: 'object',
      required: ['filePath'],
      properties: {
        filePath: { type: 'string' },
        worldFile: { type: 'string', description: 'Optional path to world_XX.txt to verify room exit index parity.' },
        roomName: { type: 'string', description: 'Optional room name override for world_XX.txt lookup.' },
        dataDir: { type: 'string' },
      },
    },
    async execute(args) {
      const absPath = path.resolve(args.filePath);
      const { level, catalog } = loadLevelWithCatalog(absPath, args);
      const world = args.worldFile ? loadWorldFile(args.worldFile) : null;
      return {
        path: absPath,
        ...lintLevel(level, { filePath: absPath, catalog, world, roomName: args.roomName }),
      };
    },
  },
  {
    name: 'rained_room_render',
    description: 'Render a Rained .txt or .rwlz room using official Rained.Console.exe (Drizzle) into Rain World game-ready geometry .txt + camera screen PNG(s).',
    inputSchema: {
      type: 'object',
      required: ['levelPath'],
      properties: {
        levelPath: { type: 'string', description: 'Path to Rained source .txt or .rwlz level file.' },
        outputDir: { type: 'string', description: 'Directory to copy rendered <room>.txt and <room>_N.png files into.' },
        dataDir: { type: 'string', description: 'Optional Drizzle Data directory (falls back to temporary bootstrap if unset).' },
        threads: { type: 'integer', description: 'Optional max threads for Drizzle.' },
        timeoutMs: { type: 'integer', default: 120000 },
      },
    },
    async execute(args) {
      return await renderWithDrizzle(args);
    },
  },
  {
    name: 'rained_region_world_inspect',
    description: 'Parse and inspect a Rain World world_XX.txt file (rooms, connections, shelters, gates, creatures, lineages, conditional links, bat blockages).',
    inputSchema: {
      type: 'object',
      required: ['worldFile'],
      properties: {
        worldFile: { type: 'string' },
        roomFilter: { type: 'string', description: 'Optional substring filter for room names.' },
      },
    },
    async execute(args) {
      const world = loadWorldFile(args.worldFile);
      const filter = args.roomFilter ? String(args.roomFilter).toLowerCase() : '';
      const rooms = filter ? world.rooms.filter((r) => r.name.toLowerCase().includes(filter)) : world.rooms;
      return {
        path: path.resolve(args.worldFile),
        counts: {
          rooms: world.rooms.length,
          shelters: world.rooms.filter((r) => r.tags.includes('SHELTER') || r.tags.includes('ANCIENTSHELTER')).length,
          gates: world.rooms.filter((r) => r.tags.includes('GATE')).length,
          creatures: world.creatures.length,
          conditionalLinks: world.conditionalLinks.length,
          batBlockages: world.batBlockages.length,
        },
        rooms,
        creatures: filter ? world.creatures.filter((c) => (c.room || '').toLowerCase().includes(filter)) : world.creatures,
        conditionalLinks: world.conditionalLinks,
        batBlockages: world.batBlockages,
      };
    },
  },
  {
    name: 'rained_region_world_edit',
    description: 'Create or edit a Rain World world_XX.txt file: add/update room, connect two rooms bidirectionally, add creature spawn/lineage, add conditional link, or add bat migration blockage.',
    inputSchema: {
      type: 'object',
      required: ['worldFile', 'action'],
      properties: {
        worldFile: { type: 'string' },
        action: {
          type: 'string',
          enum: ['init', 'upsert_room', 'remove_room', 'connect_rooms', 'add_creature', 'add_conditional_link', 'add_bat_blockage'],
        },
        name: { type: 'string' },
        connections: { type: 'array', items: { type: 'string' } },
        tags: { type: 'array', items: { type: 'string' } },
        roomA: { type: 'string' },
        roomB: { type: 'string' },
        slotA: { type: 'integer' },
        slotB: { type: 'integer' },
        room: { type: 'string' },
        spawns: { type: 'array', items: { type: 'string' } },
        slugcats: { type: 'array', items: { type: 'string' } },
        lineage: { type: 'boolean', default: false },
        den: { type: 'integer' },
        kind: { type: 'string', enum: ['LINK', 'EXCLUSIVEROOM', 'HIDEROOM', 'REPLACEROOM'] },
        slugcat: { type: 'string' },
        fromOrIndex: { type: 'string' },
        to: { type: 'string' },
      },
    },
    async execute(args) {
      const abs = path.resolve(args.worldFile);
      const world = fs.existsSync(abs) && args.action !== 'init'
        ? loadWorldFile(abs)
        : { conditionalLinks: [], rooms: [], creatures: [], batBlockages: [], extraSections: [] };

      let result;
      switch (args.action) {
        case 'init':
          result = { initialized: true };
          break;
        case 'upsert_room':
          result = addOrUpdateRoom(world, { name: args.name, connections: args.connections ?? [], tags: args.tags ?? [] });
          break;
        case 'remove_room': {
          const before = world.rooms.length;
          world.rooms = world.rooms.filter((r) => r.name.toUpperCase() !== String(args.name).toUpperCase());
          result = { removed: before - world.rooms.length };
          break;
        }
        case 'connect_rooms':
          result = connectRooms(world, { roomA: args.roomA, roomB: args.roomB, slotA: args.slotA, slotB: args.slotB });
          break;
        case 'add_creature':
          result = addCreatureSpawn(world, { room: args.room, spawns: args.spawns ?? [], slugcats: args.slugcats ?? null, lineage: Boolean(args.lineage), den: args.den });
          break;
        case 'add_conditional_link':
          result = addConditionalLink(world, { kind: args.kind ?? 'LINK', slugcat: args.slugcat, room: args.room, fromOrIndex: args.fromOrIndex, to: args.to });
          break;
        case 'add_bat_blockage':
          if (!world.batBlockages.includes(args.room)) world.batBlockages.push(String(args.room));
          result = { batBlockages: world.batBlockages };
          break;
        default:
          throw new Error(`Unknown world edit action '${args.action}'`);
      }

      saveWorldFile(world, abs);
      return { path: abs, roomCount: world.rooms.length, result };
    },
  },
  {
    name: 'rained_region_validate',
    description: 'Validate world_XX.txt connection graph integrity AND verify room-entrance index parity against room files in roomsDir (supports both Rained source and rendered game room .txt files).',
    inputSchema: {
      type: 'object',
      required: ['worldFile'],
      properties: {
        worldFile: { type: 'string' },
        roomsDir: { type: 'string', description: 'Optional directory containing room .txt/.rwlz files to verify exit-count parity.' },
        dataDir: { type: 'string' },
      },
    },
    async execute(args) {
      const world = loadWorldFile(args.worldFile);
      const catalog = getCatalog(configFromArgs(args));
      return {
        worldFile: path.resolve(args.worldFile),
        roomsDir: args.roomsDir ? path.resolve(args.roomsDir) : null,
        ...validateWorld(world, { roomsDir: args.roomsDir ? path.resolve(args.roomsDir) : null, catalog }),
      };
    },
  },
  {
    name: 'rained_region_file',
    description: 'Inspect or edit region support files: properties.txt, map_XX.txt, or gates/locks.txt.',
    inputSchema: {
      type: 'object',
      required: ['fileType', 'filePath', 'action'],
      properties: {
        fileType: { type: 'string', enum: ['properties', 'map', 'locks'] },
        filePath: { type: 'string' },
        action: { type: 'string', enum: ['inspect', 'set_property', 'add_subregion', 'set_gate_lock', 'set_map_room'] },
        key: { type: 'string' },
        value: { type: 'string' },
        subregion: { type: 'string' },
        gate: { type: 'string' },
        leftKarma: { type: 'string' },
        rightKarma: { type: 'string' },
        swapMapSymbol: { type: 'boolean', default: false },
        prefix: { type: 'string', default: '' },
        roomName: { type: 'string' },
        canonX: { type: 'number' },
        canonY: { type: 'number' },
        devX: { type: 'number' },
        devY: { type: 'number' },
        layer: { type: 'integer', default: 0 },
      },
    },
    async execute(args) {
      const abs = path.resolve(args.filePath);
      if (args.fileType === 'properties') {
        const data = fs.existsSync(abs) ? loadPropertiesFile(abs) : { settings: {}, subregions: [], roomAttrs: [], rawLines: [] };
        if (args.action === 'inspect') return { path: abs, ...data };
        if (args.action === 'set_property') data.settings[args.key] = String(args.value);
        else if (args.action === 'add_subregion' && !data.subregions.includes(args.subregion)) data.subregions.push(String(args.subregion));
        savePropertiesFile(data, abs);
        return { path: abs, saved: true, ...data };
      }

      if (args.fileType === 'locks') {
        const data = fs.existsSync(abs) ? loadLocksFile(abs) : { gates: [] };
        if (args.action === 'inspect') return { path: abs, ...data };
        if (args.action === 'set_gate_lock') {
          const res = setGateLock(data, {
            gate: args.gate,
            leftKarma: args.leftKarma,
            rightKarma: args.rightKarma,
            swapMapSymbol: Boolean(args.swapMapSymbol),
            prefix: args.prefix ?? '',
          });
          saveLocksFile(data, abs);
          return { path: abs, saved: true, result: res, gateCount: data.gates.length };
        }
        throw new Error(`Unsupported action '${args.action}' for locks`);
      }

      if (args.fileType === 'map') {
        const data = fs.existsSync(abs) ? loadMapFile(abs) : { rooms: [], connections: [], other: [] };
        if (args.action === 'inspect') return { path: abs, roomCount: data.rooms.length, connectionCount: data.connections.length, ...data };
        if (args.action === 'set_map_room') {
          const idx = data.rooms.findIndex((r) => r.name.toUpperCase() === String(args.roomName).toUpperCase());
          const entry = {
            name: String(args.roomName),
            canonX: Number(args.canonX ?? 0),
            canonY: Number(args.canonY ?? 0),
            devX: Number(args.devX ?? args.canonX ?? 0),
            devY: Number(args.devY ?? args.canonY ?? 0),
            layer: Math.trunc(Number(args.layer ?? 0)),
            subregion: String(args.subregion ?? ''),
          };
          if (idx >= 0) data.rooms[idx] = entry;
          else data.rooms.push(entry);
          saveMapFile(data, abs);
          return { path: abs, saved: true, room: entry };
        }
        throw new Error(`Unsupported action '${args.action}' for map`);
      }

      throw new Error(`Unknown fileType '${args.fileType}'`);
    },
  },
  {
    name: 'rained_room_edit_lightmap',
    description: 'Sculpt real Chiaroscuro lighting and shadows on a room lightmap PNG (<room>.png). Polarity: mode="shadow" (0) casts shadow, mode="light" (255) carves sunlight. Supports fill, rect, ellipse, sun_shaft, overhang_shadow (auto-cast from L1/L2 solid geometry), dapple, and blur. Returns exact sunlit/shaded percentages.',
    inputSchema: {
      type: 'object',
      required: ['filePath', 'operations'],
      properties: {
        filePath: { type: 'string' },
        operations: {
          type: 'array',
          items: {
            type: 'object',
            required: ['op'],
            properties: {
              op: {
                type: 'string',
                enum: ['fill', 'rect', 'ellipse', 'sun_shaft', 'overhang_shadow', 'dapple', 'blur'],
              },
              mode: { type: 'string', enum: ['shadow', 'light'] },
              value: { type: 'integer', minimum: 0, maximum: 255 },
              x1: { type: 'number' },
              y1: { type: 'number' },
              x2: { type: 'number' },
              y2: { type: 'number' },
              x: { type: 'number' },
              y: { type: 'number' },
              cx: { type: 'number' },
              cy: { type: 'number' },
              rx: { type: 'number' },
              ry: { type: 'number' },
              width: { type: 'number' },
              length: { type: 'number' },
              angleDeg: { type: 'number' },
              spread: { type: 'number' },
              feather: { type: 'number' },
              opacity: { type: 'number' },
              layers: { type: 'array', items: { type: 'integer' } },
              distanceTiles: { type: 'number' },
              includeSolidSelf: { type: 'boolean' },
              count: { type: 'integer' },
              minRadius: { type: 'number' },
              maxRadius: { type: 'number' },
              seed: { type: 'integer' },
              radiusPx: { type: 'integer' },
              passes: { type: 'integer' },
            },
          },
        },
      },
    },
    async execute(args) {
      const { level, catalog } = loadLevelWithCatalog(args.filePath, args);
      const result = applyLightMapOperations(level, args.operations);
      const saved = saveLevel(level, args.filePath, catalog);
      return {
        path: saved.path,
        lightMapPath: saved.lightMapPath,
        ...result,
      };
    },
  },
  {
    name: 'rained_room_sculpt',
    description: 'High-level environmental sculpting and organic auto-dressing operations to avoid boxy rooms: organic_terrain, carve_arch, build_pillar, erode_edges, backdrop_framing (L2/L3 depth architecture), auto_dress_edges (edge-hugging feathered effects + secondary material patches), add_hanging_rope (catenary Rope props), and scatter_props.',
    inputSchema: {
      type: 'object',
      required: ['filePath', 'operations'],
      properties: {
        filePath: { type: 'string' },
        operations: {
          type: 'array',
          items: {
            type: 'object',
            required: ['op'],
            properties: {
              op: {
                type: 'string',
                enum: [
                  'organic_terrain',
                  'carve_arch',
                  'build_pillar',
                  'erode_edges',
                  'backdrop_framing',
                  'auto_dress_edges',
                  'add_hanging_rope',
                  'scatter_props',
                ],
              },
            },
            additionalProperties: true,
          },
        },
      },
    },
    async execute(args) {
      const { level, catalog } = loadLevelWithCatalog(args.filePath, args);
      const results = applySculptOperations(level, args.operations, catalog);
      const saved = saveLevel(level, args.filePath, catalog);
      return {
        path: saved.path,
        operationCount: results.length,
        results,
        summary: level.inspect().counts,
      };
    },
  },
  {
    name: 'rained_room_preview',
    description: 'Composite a true-color Rain World in-game visual preview PNG from a Drizzle-rendered screen PNG (<room>_1.png) using any real Rain World palette PNG (and optional fadePalette / effectColorA / effectColorB / darkness). Also returns quantitative visual taste metrics (Sky%, L1:L2:L3 depth ratio, Chiaroscuro sunlit/shaded%, C0:C1:C2 bands, vertical thirds) so the AI can visually inspect and critique its own rooms.',
    inputSchema: {
      type: 'object',
      required: ['renderedPngPath'],
      properties: {
        renderedPngPath: { type: 'string', description: 'Path to a Drizzle-rendered <room>_1.png screen file.' },
        outputPath: { type: 'string', description: 'Optional output PNG path for the true-color preview.' },
        palette: {
          oneOf: [{ type: 'integer' }, { type: 'string' }],
          default: 0,
          description: 'Rain World palette number (e.g., 0 Outskirts daylight, 1 Shoreline teal, 2 Sunset dusk, 6 Chimney Canopy, 14 Subterranean, 18 Industrial terracotta, 10 Shaded dark) or absolute path to a custom 32x16 palette PNG.',
        },
        fadePalette: {
          oneOf: [{ type: 'integer' }, { type: 'string' }],
          description: 'Optional secondary fade palette number or path.',
        },
        fadeStrength: { type: 'number', minimum: 0, maximum: 1, default: 0 },
        effectColorA: { type: 'integer', minimum: 0, maximum: 21, default: 1 },
        effectColorB: { type: 'integer', minimum: 0, maximum: 21, default: 4 },
        darkness: { type: 'number', minimum: 0, maximum: 1, default: 0 },
        fogBoost: { type: 'number', minimum: 0, maximum: 0.5, default: 0.08 },
      },
    },
    async execute(args) {
      const cfg = resolveConfig(configFromArgs(args));
      return renderPalettePreview({
        renderedPngPath: args.renderedPngPath,
        outputPath: args.outputPath ?? null,
        palette: args.palette ?? 0,
        fadePalette: args.fadePalette ?? null,
        fadeStrength: args.fadeStrength ?? 0,
        effectColorA: args.effectColorA ?? 1,
        effectColorB: args.effectColorB ?? 4,
        darkness: args.darkness ?? 0,
        fogBoost: args.fogBoost ?? 0.08,
        config: cfg,
      });
    },
  },
  {
    name: 'rained_bridge_status',
    description: 'Check connection status of the optional non-invasive live Rained GUI Lua bridge (rained_mcp_bridge.lua).',
    inputSchema: {
      type: 'object',
      properties: {
        bridgeDir: { type: 'string' },
      },
    },
    async execute(args = {}) {
      return getBridgeStatus(configFromArgs(args));
    },
  },
  {
    name: 'rained_bridge_send',
    description: 'Send a live command to a running Rained.exe GUI session via the file-queue Lua bridge v2.0 (all edit commands are wrapped in rained.history for Ctrl+Z undo): ping, status, open_level, reload_level, new_level, save_level, get_level_summary, set_cells, place_tile, delete_tile, add_camera, set_env, add_effect, paint_effect_rect, remove_effect, add_prop, remove_prop, set_view, focus_cell, alert, batch.',
    inputSchema: {
      type: 'object',
      required: ['command'],
      properties: {
        command: {
          type: 'string',
          enum: [
            'ping',
            'status',
            'open_level',
            'reload_level',
            'new_level',
            'save_level',
            'get_level_summary',
            'set_cells',
            'place_tile',
            'delete_tile',
            'add_camera',
            'set_env',
            'add_effect',
            'paint_effect_rect',
            'remove_effect',
            'add_prop',
            'remove_prop',
            'set_view',
            'focus_cell',
            'alert',
            'batch',
          ],
        },
        args: { type: 'object', description: 'Command-specific payload.' },
        bridgeDir: { type: 'string' },
        timeoutMs: { type: 'integer', default: 5000 },
      },
    },
    async execute(args) {
      return await sendBridgeCommand(args.command, args.args ?? {}, {
        bridgeDir: args.bridgeDir ?? null,
        timeoutMs: args.timeoutMs ?? 5000,
      });
    },
  },
  {
    name: 'rained_room_mockup',
    description: 'Generate an instant (<150ms, no Drizzle needed) 2D blockout PNG mockup of a Rained room (L1/L2/L3 depth, 45° slopes, beams, shortcuts/nodes, lightmap shading, cameras, water, Rain World palette swatch bar, and playtest reachability overlay) OR a Region Topology SVG diagram when worldPath/worldFile is provided.',
    inputSchema: {
      type: 'object',
      properties: {
        filePath: { type: 'string', description: 'Path to Rained .txt or .rwlz room file for 2D PNG mockup.' },
        worldPath: { type: 'string', description: 'Path to world_XX.txt to render a Region Topology SVG diagram instead.' },
        worldFile: { type: 'string', description: 'Alias for worldPath (world_XX.txt).' },
        mapFile: { type: 'string', description: 'Optional map_XX.txt path for Region SVG coordinates (auto-discovered sibling by default).' },
        outPath: { type: 'string', description: 'Destination PNG (room) or SVG (region) file path.' },
        outputPath: { type: 'string', description: 'Alias for outPath.' },
        scale: { type: 'integer', minimum: 2, maximum: 24, default: 8, description: 'Pixels per tile for room PNG mockup.' },
        palette: {
          oneOf: [{ type: 'integer' }, { type: 'string' }],
          description: 'Optional Rain World palette index (e.g. 0..35) or path to palette PNG for theme & swatch bar.',
        },
        effectColorA: { type: 'integer', minimum: 0, maximum: 21, default: 1 },
        effectColorB: { type: 'integer', minimum: 0, maximum: 21, default: 4 },
        showPlaytest: { type: 'boolean', default: true },
        showLightmap: { type: 'boolean', default: true },
        showCameras: { type: 'boolean', default: true },
        showGrid: { type: 'boolean', default: true },
        autoLoadMap: { type: 'boolean', default: true },
        title: { type: 'string', description: 'Optional title for Region SVG.' },
        width: { type: 'integer', description: 'Optional viewport width for Region SVG.' },
        height: { type: 'integer', description: 'Optional viewport height for Region SVG.' },
        includeSvg: { type: 'boolean', default: false, description: 'Include raw SVG text in response even when outPath is written.' },
        dataDir: { type: 'string' },
        rainWorldDir: { type: 'string' },
      },
    },
    async execute(args = {}) {
      const cfg = resolveConfig(configFromArgs(args));
      const worldTarget = args.worldPath || args.worldFile;
      const requestedOut = args.outPath || args.outputPath || null;

      if (worldTarget) {
        const absWorld = path.resolve(worldTarget);
        const res = renderRegionMockupSvg(absWorld, {
          outPath: requestedOut,
          mapData: args.mapFile || args.mapPath || args.mapData || null,
          autoLoadMap: args.autoLoadMap ?? true,
          title: args.title,
          width: args.width,
          height: args.height,
          subregions: args.subregions,
          validate: args.validate ?? true,
        });
        const svgBytes = Buffer.byteLength(res.svg, 'utf8');
        const shouldReturnSvg = !res.outPath || Boolean(args.includeSvg);
        return {
          mode: 'region_svg',
          worldPath: absWorld,
          outPath: res.outPath,
          roomCount: res.roomCount,
          edgeCount: res.edgeCount,
          svgBytes,
          stats: res.stats,
          ...(shouldReturnSvg ? { svg: res.svg } : {}),
        };
      }

      if (!args.filePath) {
        throw new Error('rained_room_mockup requires either filePath (for room PNG) or worldPath/worldFile (for region SVG)');
      }

      const absFile = path.resolve(args.filePath);
      const { level } = loadLevelWithCatalog(absFile, args);
      let resolvedOut = requestedOut ? path.resolve(requestedOut) : null;
      if (!resolvedOut) {
        const stem = path.basename(absFile, path.extname(absFile));
        const candidate = path.join(path.dirname(absFile), `${stem}_mockup.png`);
        resolvedOut = isProtectedReadOnlyDir(candidate, cfg)
          ? path.join(os.tmpdir(), `${stem}_mockup.png`)
          : candidate;
      }

      const res = renderRoomMockup(level, {
        outPath: resolvedOut,
        scale: args.scale ?? 8,
        showPlaytest: args.showPlaytest ?? true,
        showLightmap: args.showLightmap ?? true,
        showCameras: args.showCameras ?? true,
        showGrid: args.showGrid ?? true,
        palette: args.palette,
        effectColorA: args.effectColorA ?? 1,
        effectColorB: args.effectColorB ?? 4,
        config: cfg,
      });

      const { buffer: _buf, ...clean } = res;
      return {
        mode: 'room_png',
        sourcePath: absFile,
        ...clean,
      };
    },
  },
  {
    name: 'rained_room_playtest',
    description: 'Run static Rain World Slugcat traversal physics simulation on Layer 1 (walking, slopes, jumps, crouch-pounces, 2-6 tile wall-jump shafts, horizontal/vertical poles, swimming, and internal shortcuts) to compute Playability Score (0-100), exit reachability, and softlock/trap/tight-gap issues.',
    inputSchema: {
      type: 'object',
      required: ['filePath'],
      properties: {
        filePath: { type: 'string', description: 'Path to Rained .txt or .rwlz room file.' },
        includeGrid: { type: 'boolean', default: false, description: 'Include full tile reachability grid rows (omitted by default to keep responses compact).' },
        includeCells: { type: 'boolean', default: false, description: 'Include full list of reachable cell coordinates (omitted by default).' },
        playableBoundsOnly: { type: 'boolean', default: true, description: 'Restrict simulation to playable area inside border bufferTiles.' },
        dataDir: { type: 'string' },
      },
    },
    async execute(args) {
      const absFile = path.resolve(args.filePath);
      const { level } = loadLevelWithCatalog(absFile, args);
      const report = analyzePlayability(level, {
        includeGrid: Boolean(args.includeGrid),
        includeCells: Boolean(args.includeCells),
        playableBoundsOnly: args.playableBoundsOnly ?? true,
      });
      return {
        path: absFile,
        ...report,
      };
    },
  },
  {
    name: 'rained_room_snapshot',
    description: 'Create or list room revision snapshots (.txt/.rwlz + companion lightmap .png + SHA-256 meta.json) inside <workflowDir>/snapshots/ before and after user co-editing sessions.',
    inputSchema: {
      type: 'object',
      properties: {
        action: { type: 'string', enum: ['create', 'save', 'list'], default: 'create', description: '"create" (or alias "save") saves a new snapshot; "list" lists existing snapshots newest-first.' },
        filePath: { type: 'string', description: 'Path to Rained .txt or .rwlz room file (required for create/save; optional for list if workflowDir is provided).' },
        label: { type: 'string', default: 'snapshot', description: 'Human-readable label for the snapshot (e.g. "pre_coedit", "user_edit").' },
        notes: { type: 'string', description: 'Optional notes recorded in meta.json.' },
        workflowDir: { type: 'string', description: 'Optional override for .workflow directory.' },
        filterBySource: { type: 'boolean', default: false, description: 'For list: only return snapshots matching filePath basename.' },
        limit: { type: 'integer', default: 50, description: 'For list: max number of snapshots to return.' },
      },
    },
    async execute(args = {}) {
      const rawAct = String(args.action || 'create').toLowerCase();
      if (rawAct === 'list') {
        const snapshots = listSnapshots(args.filePath || null, {
          workflowDir: args.workflowDir,
          filterBySource: Boolean(args.filterBySource),
          limit: args.limit ?? 50,
        });
        return {
          action: 'list',
          count: snapshots.length,
          snapshots,
        };
      }
      if (rawAct === 'create' || rawAct === 'save') {
        if (!args.filePath) {
          throw new Error('rained_room_snapshot(create) requires filePath');
        }
        const meta = createSnapshot(args.filePath, {
          label: args.label || 'snapshot',
          workflowDir: args.workflowDir,
          notes: args.notes,
        });
        return {
          action: 'create',
          ...meta,
        };
      }
      throw new Error(`Unknown snapshot action '${args.action}'. Expected: create, save, list`);
    },
  },
  {
    name: 'rained_room_diff',
    description: 'Compute a structured semantic diff between two revisions of a Rained room (dimensions, env, cameras, L1/L2/L3 geometry bounding boxes, tiles, props, effects, and lightmap pixel/tile bounds) so AI edits preserve manual user changes.',
    inputSchema: {
      type: 'object',
      required: ['beforePath', 'afterPath'],
      properties: {
        beforePath: { type: 'string', description: 'Path to earlier snapshot or baseline room file.' },
        afterPath: { type: 'string', description: 'Path to current/modified room file.' },
        dataDir: { type: 'string' },
      },
    },
    async execute(args) {
      const catalog = getCatalog(configFromArgs(args));
      return diffLevelFiles(args.beforePath, args.afterPath, { catalog });
    },
  },
  {
    name: 'rained_workbench_start',
    description: 'Start, inspect status of, or stop the offline Arena Workbench (http://127.0.0.1:<port>). Automatically delegates to the standalone Photoshop-grade Rain World Arena Studio (apps/arena-studio/) when built, and gracefully falls back to the lightweight built-in Arena Workbench (L1/L2/L3 + Lightmap co-editing, 60 FPS Rain World Palette LUT + Before/After split slider, Feedback Pins, Diagnostics, and UAT Checklist).',
    inputSchema: {
      type: 'object',
      properties: {
        action: { type: 'string', enum: ['start', 'status', 'stop'], default: 'start' },
        filePath: { type: 'string', description: 'Arena room .txt/.rwlz file or project directory to open.' },
        roomPath: { type: 'string', description: 'Alias for filePath.' },
        targetPath: { type: 'string', description: 'Alias for filePath.' },
        projectDir: { type: 'string', description: 'Optional project root directory.' },
        renderedDir: { type: 'string', description: 'Optional directory containing Drizzle-rendered *_1.png screens.' },
        workflowDir: { type: 'string', description: 'Optional override for .workflow/ directory.' },
        engine: { type: 'string', enum: ['auto', 'arena-studio', 'fallback'], default: 'auto', description: 'Launch standalone apps/arena-studio when built (auto), force arena-studio, or force built-in fallback.' },
        arenaStudioDir: { type: 'string', description: 'Optional override path to standalone apps/arena-studio directory.' },
        port: { type: 'integer', minimum: 0, maximum: 65535, description: 'Preferred localhost port (default 4174 for Arena Studio, 4173 for fallback, 0 for ephemeral).' },
        replace: { type: 'boolean', default: true, description: 'Replace existing active workbench instance if running.' },
        dataDir: { type: 'string' },
        rainedDir: { type: 'string' },
        bridgeDir: { type: 'string' },
        rainWorldDir: { type: 'string' },
      },
    },
    async execute(args = {}) {
      const action = String(args.action || 'start').toLowerCase();
      if (action === 'status') {
        return getWorkbenchStatus();
      }
      if (action === 'stop') {
        return await stopWorkbench();
      }
      if (action === 'start') {
        const handle = await startWorkbench({
          targetPath: args.targetPath || args.filePath || undefined,
          roomPath: args.roomPath || undefined,
          projectDir: args.projectDir || undefined,
          renderedDir: args.renderedDir || undefined,
          workflowDir: args.workflowDir || undefined,
          engine: args.engine || 'auto',
          arenaStudioDir: args.arenaStudioDir || undefined,
          port: args.port !== undefined ? Number(args.port) : undefined,
          replace: args.replace ?? true,
          configOverrides: configFromArgs(args),
        });
        const { close: _close, ...info } = handle;
        return { running: true, ...info };
      }
      throw new Error(`Unknown workbench action '${args.action}'. Expected: start, status, stop`);
    },
  },
  {
    name: 'rained_workflow_state',
    description: 'Manage the 6-stage Human-in-the-Loop modding workflow (.workflow/state.json, spec.json, feedback.json, uat.json): initialize project, read status/next-action, advance stage or approve gates, manage spatial Feedback Pins (including importing pins from Live Rained GUI bridge), and update in-game UAT Checklist items.',
    inputSchema: {
      type: 'object',
      required: ['projectDir', 'action'],
      properties: {
        projectDir: { type: 'string', description: 'Mod project root directory (or its .workflow subdirectory).' },
        action: { type: 'string', enum: ['init', 'status', 'advance', 'pins', 'uat'] },
        // init options
        modId: { type: 'string' },
        modName: { type: 'string' },
        modType: { type: 'string', enum: VALID_MOD_TYPES },
        description: { type: 'string' },
        biome: { type: 'string' },
        palette: { oneOf: [{ type: 'integer' }, { type: 'string' }, { type: 'null' }] },
        rooms: { type: 'array', items: { type: 'string' } },
        targetFiles: { type: 'array', items: { type: 'string' } },
        overwrite: { type: 'boolean', default: false },
        // advance options
        stage: { type: 'string', description: `Target stage (${WORKFLOW_STAGES.join(', ')}) or "next".` },
        gateApproved: { type: 'boolean' },
        gateStage: { type: 'string', enum: WORKFLOW_STAGES },
        notes: { type: 'string' },
        artifacts: { type: 'array', items: {} },
        // pins options
        pinAction: { type: 'string', enum: ['list', 'add', 'resolve', 'delete', 'import_bridge'], default: 'list' },
        subAction: { type: 'string', description: 'Optional alias for pinAction or uatAction.' },
        pin: { type: 'object', description: 'Pin payload for pinAction="add" ({ x, y, layer, category, text, author }).' },
        pinId: { type: 'string' },
        x: { type: 'number' },
        y: { type: 'number' },
        layer: { type: 'integer' },
        category: { type: 'string' },
        text: { type: 'string' },
        author: { type: 'string' },
        filePath: { type: 'string' },
        resolutionNote: { type: 'string' },
        clearBridgeEvents: { type: 'boolean', default: false },
        clear: { type: 'boolean', default: false, description: 'Alias for clearBridgeEvents.' },
        // uat options
        uatAction: { type: 'string', enum: ['list', 'update', 'reset'], default: 'list' },
        itemId: { type: 'string' },
        status: { type: 'string', description: 'Pin status ("open"|"resolved") or UAT item status ("pending"|"pass"|"fail"|"blocked").' },
        context: { type: 'object' },
        bridgeDir: { type: 'string' },
      },
    },
    async execute(args) {
      const action = String(args.action || '').toLowerCase();
      if (action === 'init') {
        return initWorkflow(args.projectDir, {
          modId: args.modId,
          modName: args.modName,
          modType: args.modType ?? 'arena',
          description: args.description,
          biome: args.biome,
          palette: args.palette ?? null,
          rooms: args.rooms ?? [],
          targetFiles: args.targetFiles ?? [],
          overwrite: Boolean(args.overwrite),
        });
      }
      if (action === 'status') {
        return getWorkflowStatus(args.projectDir);
      }
      if (action === 'advance') {
        return advanceWorkflowStage(args.projectDir, {
          stage: args.stage ?? null,
          gateApproved: args.gateApproved ?? null,
          gateStage: args.gateStage ?? null,
          notes: args.notes ?? '',
          artifacts: args.artifacts ?? null,
        });
      }
      if (action === 'pins') {
        const pinAction = String(args.pinAction || args.subAction || 'list').toLowerCase();
        let pin = args.pin ?? null;
        if (!pin && pinAction === 'add') {
          pin = {
            ...(args.pinId ? { id: args.pinId } : {}),
            x: args.x ?? 0,
            y: args.y ?? 0,
            layer: args.layer ?? 1,
            category: args.category ?? 'general',
            text: args.text ?? '',
            author: args.author ?? 'user',
            ...(args.status ? { status: args.status } : {}),
            ...(args.resolutionNote ? { resolutionNote: args.resolutionNote } : {}),
            ...(args.filePath ? { filePath: args.filePath } : {}),
          };
        }
        return manageFeedbackPins(args.projectDir, {
          action: pinAction,
          pin,
          pinId: args.pinId ?? null,
          status: args.status ?? null,
          resolutionNote: args.resolutionNote ?? '',
          bridgeConfig: configFromArgs(args),
          clearBridgeEvents: Boolean(args.clearBridgeEvents ?? args.clear),
        });
      }
      if (action === 'uat') {
        const uatAction = String(args.uatAction || args.subAction || 'list').toLowerCase();
        return manageUatChecklist(args.projectDir, {
          action: uatAction,
          itemId: args.itemId ?? args.id ?? null,
          status: args.status ?? null,
          notes: args.notes,
          modType: args.modType ?? null,
          context: args.context ?? {},
        });
      }
      throw new Error(`Unknown workflow action '${args.action}'. Expected: init, status, advance, pins, uat`);
    },
  },
  {
    name: 'rained_mod_package',
    description: 'Validate modinfo.json & Watcher v1.11.8 metadata, verify region world_XX.txt parity, optionally build C# Release plugins, auto-generate 426x240 root thumbnail.png and 100x50 Arena levels/<arena>_thumb.png (reading Palette, FadePalette, EffectColorA, EffectColorB from *_settings.txt), and optionally deploy safely into Rain World\\RainWorld_Data\\StreamingAssets\\mods\\<modId>\\ (strictly refusing protected vanilla/DLC IDs).',
    inputSchema: {
      type: 'object',
      required: ['projectDir'],
      properties: {
        projectDir: { type: 'string', description: 'Path to mod project directory (containing mod/modinfo.json or modinfo.json).' },
        deploy: { type: 'boolean', default: false, description: 'Mirror validated mod folder into StreamingAssets/mods/<modId>/.' },
        forceDeploy: { type: 'boolean', default: false },
        buildCs: { type: 'boolean', default: false, description: 'Run dotnet build -c Release on discovered .csproj files.' },
        modType: { type: 'string', enum: VALID_MOD_TYPES },
        generateThumbnail: { type: 'boolean', default: true },
        generateThumbnails: { type: 'boolean', description: 'Alias for generateThumbnail.' },
        arenaName: { type: 'string' },
        palette: { oneOf: [{ type: 'integer' }, { type: 'string' }] },
        fadePalette: { oneOf: [{ type: 'integer' }, { type: 'string' }] },
        fadeStrength: { type: 'number', minimum: 0, maximum: 1 },
        effectColorA: { type: 'integer', minimum: 0, maximum: 21 },
        effectColorB: { type: 'integer', minimum: 0, maximum: 21 },
        thumbnailWidth: { type: 'integer', default: 426, description: 'Root mod thumbnail.png width (default 426).' },
        thumbnailHeight: { type: 'integer', default: 240, description: 'Root mod thumbnail.png height (default 240).' },
        arenaThumbWidth: { type: 'integer', default: 100, description: 'Arena levels/<arena>_thumb.png width (default 100).' },
        arenaThumbHeight: { type: 'integer', default: 50, description: 'Arena levels/<arena>_thumb.png height (default 50).' },
        keepExistingThumbnail: { type: 'boolean', default: false },
        writeUatChecklist: { type: 'boolean', default: true },
        deployFolderName: { type: 'string' },
        rainWorldDir: { type: 'string' },
        rainedDir: { type: 'string' },
        dataDir: { type: 'string' },
      },
    },
    async execute(args) {
      return packageAndDeployMod(args.projectDir, {
        deploy: Boolean(args.deploy),
        forceDeploy: Boolean(args.forceDeploy),
        buildCs: Boolean(args.buildCs),
        modType: args.modType,
        generateThumbnail: args.generateThumbnail ?? args.generateThumbnails,
        arenaName: args.arenaName,
        palette: args.palette,
        fadePalette: args.fadePalette,
        fadeStrength: args.fadeStrength,
        effectColorA: args.effectColorA,
        effectColorB: args.effectColorB,
        thumbnailWidth: args.thumbnailWidth,
        thumbnailHeight: args.thumbnailHeight,
        arenaThumbWidth: args.arenaThumbWidth,
        arenaThumbHeight: args.arenaThumbHeight,
        keepExistingThumbnail: Boolean(args.keepExistingThumbnail),
        writeUatChecklist: args.writeUatChecklist,
        deployFolderName: args.deployFolderName,
        rainWorldDir: args.rainWorldDir,
        rainedDir: args.rainedDir,
        dataDir: args.dataDir,
      });
    },
  },
  {
    name: 'rained_log_inspect',
    description: 'Read-only inspection of Rain World runtime logs (BepInEx\\LogOutput.log, exceptionLog.txt, consoleLog.txt) after in-game UAT, returning health (clean|warnings|errors), exception blocks, and filtered log lines.',
    inputSchema: {
      type: 'object',
      properties: {
        modId: { type: 'string', description: 'Optional case-insensitive filter by mod ID or plugin name.' },
        query: { type: 'string', description: 'Optional case-insensitive substring filter.' },
        onlyErrors: { type: 'boolean', default: false, description: 'Return only error/exception lines.' },
        errorsOnly: { type: 'boolean', description: 'Alias for onlyErrors.' },
        tail: { type: 'integer', default: 80, description: 'Max number of trailing matched lines to return.' },
        rainWorldDir: { type: 'string', description: 'Optional override for Rain World installation directory.' },
      },
    },
    async execute(args = {}) {
      return inspectRainWorldLogs({
        rainWorldDir: args.rainWorldDir,
        modId: args.modId,
        query: args.query,
        onlyErrors: Boolean(args.onlyErrors ?? args.errorsOnly),
        tail: args.tail ?? 80,
      });
    },
  },
  {
    name: 'rained_bridge_launch',
    description: 'Check non-invasive install status of rained_mcp_bridge.lua in Rained scripts/autoload/, launch Rained.exe GUI optionally opening a room file, or poll user-triggered bridge events (user_saved, user_pin).',
    inputSchema: {
      type: 'object',
      properties: {
        action: {
          type: 'string',
          enum: ['launch', 'check', 'events'],
          description: '"launch" opens Rained.exe (default when filePath is given); "check" verifies bridge install read-only (default when no filePath); "events" reads <bridgeDir>/events/*.json.',
        },
        filePath: { type: 'string', description: 'Optional .txt or .rwlz room file to open in Rained.exe when action="launch".' },
        clear: { type: 'boolean', default: false, description: 'For action="events": delete returned event JSON files after reading.' },
        type: { type: 'string', description: 'For action="events": optional event type filter (e.g. "user_pin", "user_saved").' },
        limit: { type: 'integer', default: 100, description: 'For action="events": max events to return.' },
        noSplash: { type: 'boolean', default: false, description: 'For action="launch": pass --no-splash-screen to Rained.exe.' },
        newInstance: { type: 'boolean', default: false, description: 'For action="launch": pass --new-instance to Rained.exe.' },
        rainedDir: { type: 'string' },
        rainedExe: { type: 'string' },
        dataDir: { type: 'string' },
        bridgeDir: { type: 'string' },
      },
    },
    async execute(args = {}) {
      const action = String(args.action || (args.filePath ? 'launch' : 'check')).toLowerCase();
      const cfgOverrides = {
        ...configFromArgs(args),
        ...(args.rainedExe ? { rainedExe: args.rainedExe } : {}),
      };
      if (action === 'check') {
        return checkBridgeInstall(cfgOverrides);
      }
      if (action === 'events') {
        return getBridgeEvents(cfgOverrides, {
          clear: Boolean(args.clear),
          type: args.type ?? null,
          limit: args.limit ?? 100,
        });
      }
      if (action === 'launch') {
        return launchRainedGui(args.filePath ?? null, {
          ...cfgOverrides,
          noSplash: Boolean(args.noSplash),
          newInstance: Boolean(args.newInstance),
        });
      }
      throw new Error(`Unknown bridge launch action '${args.action}'. Expected: launch, check, events`);
    },
  },
];

export const TOOL_MAP = new Map(TOOLS.map((t) => [t.name, t]));

export async function invokeTool(name, args = {}) {
  const tool = TOOL_MAP.get(name);
  if (!tool) {
    throw new Error(`Unknown tool '${name}'`);
  }
  return await tool.execute(args ?? {});
}
