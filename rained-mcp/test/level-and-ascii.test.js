import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { getCatalog } from '../src/catalog/index.js';
import { Level } from '../src/level/model.js';
import { loadLevel, saveLevel, serializeLevelText } from '../src/level/format.js';
import { computeRoomNodes } from '../src/level/nodes.js';
import { renderLevelAscii } from '../src/level/ascii.js';
import { lintLevel } from '../src/level/linter.js';
import { GEO_TYPE, OBJECT_TYPE } from '../src/level/constants.js';
import { readPngHeader } from '../src/png.js';
import { parseWorldText } from '../src/region/world.js';
import { loadRenderedRoom, renderRenderedRoomAscii } from '../src/level/rendered.js';
import { resolveConfig } from '../src/config.js';

test('Create, edit, batch-modify, serialize with CR endings, and round-trip .txt and .rwlz', () => {
  const catalog = getCatalog();
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'rained-mcp-lvl-'));
  try {
    const level = Level.createDefault({ name: 'XX_A01', width: 72, height: 43, preset: 'empty_box', defaultMaterial: 'Concrete' });

    const batchRes = level.applyBatch([
      { op: 'fill_rect', x1: 25, y1: 28, x2: 45, y2: 28, geo: 'platform', layers: [1] },
      { op: 'set_cell', x: 24, y: 34, layer: 1, geo: 'slope_right_up' },
      { op: 'set_cell', x: 46, y: 34, layer: 1, geo: 'slope_left_up' },
      { op: 'add_beam', x1: 35, y1: 15, x2: 35, y2: 34, layer: 1 },
      { op: 'add_beam', x1: 28, y1: 22, x2: 42, y2: 22, layer: 1 },
      { op: 'set_cell', x: 30, y: 10, layer: 1, addObjects: ['waterfall'] },
      { op: 'set_cell', x: 32, y: 34, layer: 1, addObjects: ['hive'] },
      { op: 'build_shortcut', entranceX: 16, entranceY: 30, openSide: 'right', endpointType: 'entrance', length: 3 },
      { op: 'build_shortcut', entranceX: 55, entranceY: 20, openSide: 'left', endpointType: 'entrance', length: 3 },
      { op: 'build_shortcut', entranceX: 40, entranceY: 12, openSide: 'down', endpointType: 'creature_den', length: 3 },
      { op: 'place_tile', tileName: '4Mosaic Square', x: 20, y: 36, layer: 1, mode: 'geometry' },
      { op: 'place_tile', tileName: 'Small Metal Alt', x: 21, y: 36, layer: 1, mode: 'geometry' },
      { op: 'add_prop', name: 'Wire', x: 35, y: 18, width: 12, height: 2, depthOffset: 5 },
      { op: 'add_prop', name: 'Fez Tree', x: 48, y: 26, width: 6, height: 6, depthOffset: 10 },
      { op: 'add_effect', name: 'Slime', layer: '1', seed: 123 },
      { op: 'paint_effect_rect', effectIndex: 0, x1: 15, y1: 33, x2: 55, y2: 36, value: 85 },
      { op: 'set_water', hasWater: true, waterLevel: 3, isWaterInFront: true },
      { op: 'set_light', hasSunlight: true, lightAngle: 155, lightDistance: 2.5 },
    ], catalog);

    assert.equal(batchRes.length, 18);

    // Check serialized line endings MUST be CR (\r) without LF (\n)
    const rawTxt = serializeLevelText(level, catalog);
    assert.ok(rawTxt.includes('\r'));
    assert.ok(!rawTxt.includes('\n'), 'Drizzle .txt must use \\r line endings, not \\n');

    // Save .txt + companion .png lightmap
    const txtPath = path.join(tmpDir, 'XX_A01.txt');
    const savedTxt = saveLevel(level, txtPath, catalog);
    assert.ok(fs.existsSync(txtPath));
    assert.ok(fs.existsSync(savedTxt.lightMapPath));

    const lmHeader = readPngHeader(fs.readFileSync(savedTxt.lightMapPath));
    assert.equal(lmHeader.width, 72 * 20 + 300);
    assert.equal(lmHeader.height, 43 * 20 + 300);

    // Round-trip .txt
    const reloaded = loadLevel(txtPath, catalog);
    assert.equal(reloaded.width, 72);
    assert.equal(reloaded.height, 43);
    assert.equal(reloaded.defaultMaterial, 'Concrete');
    assert.equal(reloaded.hasWater, true);
    assert.equal(reloaded.waterLevel, 3);
    assert.equal(reloaded.lightAngle, 155);
    assert.equal(reloaded.lightDistance, 2.5);
    assert.equal(reloaded.layers[0][25][28].geo, GEO_TYPE.PLATFORM);
    assert.equal(reloaded.layers[0][35][28].geo, GEO_TYPE.PLATFORM); // addBeam must preserve platform geo!
    assert.equal(reloaded.layers[0][35][22].geo, GEO_TYPE.AIR);      // addBeam must preserve air geo!
    assert.equal(reloaded.layers[0][24][34].geo, GEO_TYPE.SLOPE_RIGHT_UP);
    assert.ok(reloaded.layers[0][35][22].objects.has(OBJECT_TYPE.HORIZONTAL_BEAM));
    assert.ok(reloaded.layers[0][35][22].objects.has(OBJECT_TYPE.VERTICAL_BEAM));
    assert.equal(reloaded.layers[0][20][36].tileHead?.name, '4Mosaic Square');
    assert.equal(reloaded.props.length, 2);
    assert.equal(reloaded.props[0].name, 'Wire');
    assert.ok(reloaded.props[0].rope.points.length >= 2);
    assert.equal(reloaded.props[1].name, 'Fez Tree');
    assert.equal(reloaded.effects.length, 1);
    assert.equal(reloaded.effects[0].name, 'Slime');
    assert.equal(reloaded.effects[0].matrix[20][35], 85);

    // Verify Rain World node numbering (2 exits first [0, 1], then 1 den [2])
    const nodes = computeRoomNodes(reloaded);
    assert.equal(nodes.exits.length, 2);
    assert.equal(nodes.dens.length, 1);
    assert.equal(nodes.exits[0].id, 0);
    assert.equal(nodes.exits[1].id, 1);
    assert.equal(nodes.dens[0].id, 2);
    // Row-major order: y=20 exit (58,20) comes before y=30 exit (13,30)
    assert.equal(nodes.exits[0].pos[1], 20);
    assert.equal(nodes.exits[1].pos[1], 30);

    // Round-trip .rwlz
    const rwlzPath = path.join(tmpDir, 'XX_A01.rwlz');
    saveLevel(reloaded, rwlzPath, catalog);
    const fromRwlz = loadLevel(rwlzPath, catalog);
    assert.equal(fromRwlz.width, 72);
    assert.equal(fromRwlz.props.length, 2);
    assert.equal(fromRwlz.effects.length, 1);

    // ASCII visualization check (beams, platforms, slopes, shortcuts)
    const ascii = renderLevelAscii(reloaded, { layer: 1, playableOnly: true, showCameras: false });
    assert.ok(ascii.includes('='));
    assert.ok(ascii.includes('|'));
    assert.ok(ascii.includes('-'));
    assert.ok(ascii.includes('+'));
    assert.ok(ascii.includes('O'));
    assert.ok(ascii.includes('E'));
    assert.ok(ascii.includes('D'));

    // Verify all 4 slope ASCII glyphs & legend match Rained BrowserLevelPreview.cs
    const slopeLvl = Level.createDefault({ name: 'SLOPES', width: 20, height: 12, preset: 'air', bufferTiles: { left: 0, top: 0, right: 0, bot: 0 } });
    slopeLvl.setCell({ x: 2, y: 5, layer: 1, geo: 'slope_right_up' });   // NE ◣ -> '\'
    slopeLvl.setCell({ x: 4, y: 5, layer: 1, geo: 'slope_left_up' });    // NW ◢ -> '/'
    slopeLvl.setCell({ x: 6, y: 5, layer: 1, geo: 'slope_right_down' }); // SE ◤ -> '>'
    slopeLvl.setCell({ x: 8, y: 5, layer: 1, geo: 'slope_left_down' });  // SW ◥ -> '<'
    const slopeAscii = renderLevelAscii(slopeLvl, { layer: 1, rulers: false, legend: true });
    const slopeRow5 = slopeAscii.split('\n')[6]; // header (0) + rows 0..5 -> line 6
    assert.equal(slopeRow5[2], '\\');
    assert.equal(slopeRow5[4], '/');
    assert.equal(slopeRow5[6], '>');
    assert.equal(slopeRow5[8], '<');
    assert.ok(slopeAscii.includes('\\ / Floor slopes (NE/NW)  > < Ceiling slopes (SE/SW)'));

    // Linter should pass cleanly, including world_XX.txt parity check
    const world = parseWorldText('ROOMS\nXX_A01 : XX_A02, XX_S01\nXX_A02 : XX_A01\nXX_S01 : XX_A01 : SHELTER\nEND ROOMS\n');
    const lintOk = lintLevel(reloaded, { filePath: txtPath, catalog, world, roomName: 'XX_A01' });
    assert.equal(lintOk.valid, true, `Expected clean lint, got: ${JSON.stringify(lintOk.issues)}`);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('Linter catches broken shortcuts, orphan exits, missing cameras, detached tiles, and world mismatch', () => {
  const catalog = getCatalog();
  const lvl = Level.createDefault({ name: 'BAD_01', width: 72, height: 43, preset: 'empty_box' });
  lvl.cameras = []; // error: NO_CAMERAS
  lvl.layers[0][30][20].geo = GEO_TYPE.SHORTCUT_ENTRANCE; // floating shortcut in air -> INVALID_SHORTCUT
  lvl.layers[0][35][20].objects.add(OBJECT_TYPE.ENTRANCE); // ORPHAN_ENTRANCE
  lvl.layers[0][25][25].tileBody = { rootX: 1, rootY: 1, rootLayer: 0 }; // DETACHED_TILE_BODY
  lvl.defaultMaterial = 'NonExistentMaterialXYZ'; // UNKNOWN_DEFAULT_MATERIAL

  const world = parseWorldText('ROOMS\nBAD_01 : OTHER_A, OTHER_B\nEND ROOMS\n');
  const report = lintLevel(lvl, { catalog, world, roomName: 'BAD_01' });

  assert.equal(report.valid, false);
  const codes = new Set(report.issues.map((i) => i.code));
  assert.ok(codes.has('NO_CAMERAS'));
  assert.ok(codes.has('INVALID_SHORTCUT'));
  assert.ok(codes.has('ORPHAN_ENTRANCE'));
  assert.ok(codes.has('DETACHED_TILE_BODY'));
  assert.ok(codes.has('UNKNOWN_DEFAULT_MATERIAL'));
  assert.ok(codes.has('WORLD_ENTRANCE_MISMATCH'));
});

test('Multi-screen auto-tile cameras and level resize work cleanly', () => {
  const lvl = Level.createDefault({ name: 'WIDE_01', width: 150, height: 85, preset: 'empty_box', autoCameras: true });
  assert.ok(lvl.cameras.length >= 4, `Expected >=4 tiled cameras for 150x85 room, got ${lvl.cameras.length}`);
  const offset = lvl.resize({ width: 160, height: 90, anchorX: -1, anchorY: -1 });
  assert.equal(lvl.width, 160);
  assert.equal(lvl.height, 90);
  assert.deepEqual(offset, { offsetX: 0, offsetY: 0 });
});

test('Rendered Rain World vanilla room parser reads SU_A02.txt if Rain World is installed', () => {
  const cfg = resolveConfig();
  if (!cfg.rainWorldDir) return;
  const suA02 = path.join(cfg.rainWorldDir, 'RainWorld_Data', 'StreamingAssets', 'world', 'su-rooms', 'su_a02.txt');
  if (!fs.existsSync(suA02)) return;

  const parsed = loadRenderedRoom(suA02);
  assert.equal(parsed.roomName, 'SU_A02');
  assert.equal(parsed.width, 54);
  assert.equal(parsed.height, 35);
  assert.equal(parsed.counts.roomExits, 2);
  const ascii = renderRenderedRoomAscii(parsed);
  assert.ok(ascii.includes('SU_A02'));
  assert.ok(ascii.includes('#'));
});
