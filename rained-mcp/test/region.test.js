import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  parseWorldText,
  serializeWorldText,
  loadWorldFile,
  saveWorldFile,
  addOrUpdateRoom,
  connectRooms,
  addCreatureSpawn,
  addConditionalLink,
  validateWorld,
} from '../src/region/world.js';
import { parsePropertiesText, serializePropertiesText } from '../src/region/properties.js';
import { parseMapText, serializeMapText } from '../src/region/map.js';
import { parseLocksText, serializeLocksText, setGateLock } from '../src/region/locks.js';
import { Level } from '../src/level/model.js';
import { saveLevel } from '../src/level/format.js';
import { getCatalog } from '../src/catalog/index.js';
import { resolveConfig } from '../src/config.js';

test('World editing, serialization, and entrance-parity validation against Rained room files', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'rained-mcp-reg-'));
  const roomsDir = path.join(tmpDir, 'xx-rooms');
  fs.mkdirSync(roomsDir, { recursive: true });

  try {
    const catalog = getCatalog();
    // Create 2 rooms: XX_A01 with 2 exits, XX_S01 (shelter) with 1 exit
    const r1 = Level.createDefault({ name: 'XX_A01', width: 72, height: 43, preset: 'empty_box' });
    r1.buildShortcut({ entranceX: 16, entranceY: 30, openSide: 'right', endpointType: 'entrance', length: 3 });
    r1.buildShortcut({ entranceX: 55, entranceY: 30, openSide: 'left', endpointType: 'entrance', length: 3 });
    saveLevel(r1, path.join(roomsDir, 'XX_A01.txt'), catalog);

    const r2 = Level.createDefault({ name: 'XX_S01', width: 72, height: 43, preset: 'empty_box' });
    r2.buildShortcut({ entranceX: 16, entranceY: 30, openSide: 'right', endpointType: 'entrance', length: 3 });
    saveLevel(r2, path.join(roomsDir, 'XX_S01.txt'), catalog);

    const world = { conditionalLinks: [], rooms: [], creatures: [], batBlockages: [], extraSections: [] };
    addOrUpdateRoom(world, { name: 'GATE_XX_SU', connections: ['XX_A01', 'DISCONNECTED'], tags: ['GATE'] });
    addOrUpdateRoom(world, { name: 'XX_A01', connections: ['GATE_XX_SU', 'XX_S01'] });
    addOrUpdateRoom(world, { name: 'XX_S01', connections: ['XX_A01'], tags: ['SHELTER'] });
    addCreatureSpawn(world, { room: 'XX_A01', spawns: ['2-Green', '3-Pink'], slugcats: ['White', 'Yellow'] });
    addCreatureSpawn(world, { room: 'XX_A01', lineage: true, den: 2, spawns: ['Green-0.2', 'Red-0'] });
    addConditionalLink(world, { kind: 'HIDEROOM', slugcat: 'Saint', room: 'GATE_XX_SU' });
    addConditionalLink(world, { kind: 'REPLACEROOM', slugcat: 'Watcher', room: 'XX_A01', to: 'XX_A01_W' });

    const worldPath = path.join(tmpDir, 'world_xx.txt');
    saveWorldFile(world, worldPath);

    const reloaded = loadWorldFile(worldPath);
    assert.equal(reloaded.rooms.length, 3);
    assert.equal(reloaded.creatures.length, 2);
    assert.equal(reloaded.conditionalLinks.length, 2);
    assert.equal(reloaded.conditionalLinks[1].kind, 'REPLACEROOM');
    assert.equal(reloaded.conditionalLinks[1].to, 'XX_A01_W');

    const report = validateWorld(reloaded, { roomsDir, catalog });
    assert.equal(report.valid, true, `Expected valid region, got: ${JSON.stringify(report.issues)}`);
    assert.equal(report.roomFileChecks.length, 2);
    assert.ok(report.roomFileChecks.every((c) => c.match));

    // Break parity: add an extra connection on XX_S01 (which only has 1 exit)
    connectRooms(reloaded, { roomA: 'XX_S01', roomB: 'GATE_XX_SU' });
    const badReport = validateWorld(reloaded, { roomsDir, catalog });
    assert.equal(badReport.valid, false);
    assert.ok(badReport.issues.some((i) => i.code === 'ENTRANCE_PARITY_MISMATCH'));
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('Parse & validate real Rain World vanilla Outskirts (SU) world_su.txt and rooms', () => {
  const cfg = resolveConfig();
  if (!cfg.rainWorldDir) return;
  const worldSu = path.join(cfg.rainWorldDir, 'RainWorld_Data', 'StreamingAssets', 'world', 'su', 'world_su.txt');
  const suRooms = path.join(cfg.rainWorldDir, 'RainWorld_Data', 'StreamingAssets', 'world', 'su-rooms');
  if (!fs.existsSync(worldSu) || !fs.existsSync(suRooms)) return;

  const world = loadWorldFile(worldSu);
  assert.ok(world.rooms.length >= 40);
  assert.ok(world.creatures.length >= 20);

  // Round-trip serialization preserves counts
  const reparsed = parseWorldText(serializeWorldText(world));
  assert.equal(reparsed.rooms.length, world.rooms.length);
  assert.equal(reparsed.creatures.length, world.creatures.length);

  // Cross-validate against real rendered SU rooms
  const report = validateWorld(world, { roomsDir: suRooms });
  assert.equal(report.valid, true, `Expected vanilla SU to pass validation, got: ${JSON.stringify(report.issues.filter((i) => i.severity === 'error'))}`);
  assert.ok(report.roomFileChecks.length >= 40);
});

test('Properties, map_XX, and locks.txt parse, edit, and round-trip cleanly', () => {
  const props = parsePropertiesText('Palette: 4\nSubregion: Foundry\nRoom_Attr: XX_A01: GreenLizard-Like,\n');
  assert.equal(props.settings.Palette, '4');
  assert.deepEqual(props.subregions, ['Foundry']);
  assert.equal(parsePropertiesText(serializePropertiesText(props)).roomAttrs[0].room, 'XX_A01');

  const mapData = parseMapText('XX_A01: 100><200><100><200><1><Foundry\nConnection: XX_A01,XX_S01,10,5,1,5,2,0\n');
  assert.equal(mapData.rooms.length, 1);
  assert.equal(mapData.connections.length, 1);
  assert.equal(parseMapText(serializeMapText(mapData)).rooms[0].subregion, 'Foundry');

  const locks = parseLocksText('GATE_SU_HI : 3 : 2\nGATE_DS_SB : 1 : 4 : SWAPMAPSYMBOL\n');
  setGateLock(locks, { gate: 'GATE_XX_SU', leftKarma: '1', rightKarma: '4', swapMapSymbol: true, prefix: '[ADD]' });
  const serialized = serializeLocksText(locks);
  assert.ok(serialized.includes('[ADD]GATE_XX_SU : 1 : 4 : SWAPMAPSYMBOL'));
  assert.equal(parseLocksText(serialized).gates.length, 3);
});
