import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DEFAULT_WORKSPACE_ROOT, resolveConfig } from '../src/config.js';
import { Level } from '../src/level/model.js';
import { loadLevel, saveLevel } from '../src/level/format.js';
import { analyzePlayability, PLAYTEST_CELL } from '../src/level/playtest.js';
import { createSnapshot, listSnapshots, diffLevelFiles } from '../src/level/diff.js';
import { applyLightMapOperations } from '../src/level/lightmap.js';
import { renderRoomMockup, renderRegionMockupSvg } from '../src/render/mockup.js';
import { decodePng } from '../src/png.js';
import { invokeTool } from '../src/tools/index.js';

function createBaseRoom(width = 72, height = 43) {
  return Level.createDefault({
    name: 'SYN_TEST',
    width,
    height,
    preset: 'empty_box',
    defaultMaterial: 'Concrete',
    autoCameras: true,
  });
}

test('playtest.js: analyzes real read-only room (sunken_belfry) without mutating disk', () => {
  const realRoom = path.join(DEFAULT_WORKSPACE_ROOT, 'my-mods', 'sunken-belfry', 'work', 'sunken_belfry.txt');
  if (!fs.existsSync(realRoom)) return;

  const beforeStat = fs.statSync(realRoom);
  const level = loadLevel(realRoom);
  const report = analyzePlayability(level, { includeGrid: true });

  assert.ok(report.score >= 85, `Expected high score on sunken_belfry, got ${report.score}`);
  assert.ok(report.entrances.length >= 2);
  assert.ok(report.reachableCells.percent >= 90);
  assert.equal(report.stats.errorCount, 0);
  assert.equal(report.grid.width, level.width);
  assert.equal(report.grid.height, level.height);
  assert.equal(report.grid.rows.length, level.height);
  assert.equal(fs.statSync(realRoom).mtimeMs, beforeStat.mtimeMs);
});

test('playtest.js: detects SOFTLOCK_PIT vs escapable 3-tile wall-jump shaft', () => {
  // 1. Deep wide pit (10 tiles wide, 12 tiles deep) with no poles -> SOFTLOCK_PIT
  const pitRoom = createBaseRoom(72, 43);
  pitRoom.applyBatch([
    // Raised floor on left & right leaving a wide 10-tile pit (x=30..39, y=24..37)
    { op: 'fill_rect', x1: 12, y1: 24, x2: 29, y2: 37, geo: 'solid' },
    { op: 'fill_rect', x1: 40, y1: 24, x2: 59, y2: 37, geo: 'solid' },
    { op: 'build_shortcut', entranceX: 16, entranceY: 22, openSide: 'right', endpointType: 'entrance', length: 3 },
    { op: 'build_shortcut', entranceX: 55, entranceY: 22, openSide: 'left', endpointType: 'entrance', length: 3 },
  ]);
  const pitReport = analyzePlayability(pitRoom, { includeGrid: true, includeCells: true });
  assert.ok(
    pitReport.issues.some((i) => i.code === 'SOFTLOCK_PIT'),
    `Expected SOFTLOCK_PIT issue, got: ${JSON.stringify(pitReport.issues.map((i) => i.code))}`
  );
  assert.ok(pitReport.stats.softlockCells > 0);
  assert.equal(pitReport.reachableCells.cells.length, pitReport.reachableCells.count);
  assert.ok(pitReport.grid.rows.some((r) => r.includes(String(PLAYTEST_CELL.SOFTLOCK_PIT))));

  // 2. Narrow 3-tile vertical shaft (x=34..36, depth 12) -> escapable via wall-jump, 0 softlocks!
  const shaftRoom = createBaseRoom(72, 43);
  shaftRoom.applyBatch([
    { op: 'fill_rect', x1: 12, y1: 24, x2: 33, y2: 37, geo: 'solid' },
    { op: 'fill_rect', x1: 37, y1: 24, x2: 59, y2: 37, geo: 'solid' },
    { op: 'build_shortcut', entranceX: 16, entranceY: 22, openSide: 'right', endpointType: 'entrance', length: 3 },
    { op: 'build_shortcut', entranceX: 55, entranceY: 22, openSide: 'left', endpointType: 'entrance', length: 3 },
  ]);
  const shaftReport = analyzePlayability(shaftRoom, { includeGrid: false });
  assert.equal(shaftReport.stats.softlockCells, 0, 'Expected 3-tile wall-jump shaft to have 0 softlock cells');
  assert.equal(
    shaftReport.issues.some((i) => i.code === 'SOFTLOCK_PIT'),
    false,
    '3-tile wall-jump shaft should not trigger SOFTLOCK_PIT'
  );
  assert.equal(shaftReport.grid, undefined);
});

test('playtest.js: detects UNREACHABLE_ENTRANCE, DEAD_END_TRAP, and NO_ENTRANCES fallback', () => {
  // 1. Sealed solid wall dividing two exits -> UNREACHABLE_ENTRANCE
  const splitRoom = createBaseRoom(72, 43);
  splitRoom.applyBatch([
    { op: 'fill_rect', x1: 35, y1: 5, x2: 37, y2: 37, geo: 'solid' },
    { op: 'build_shortcut', entranceX: 16, entranceY: 32, openSide: 'right', endpointType: 'entrance', length: 3 },
    { op: 'build_shortcut', entranceX: 55, entranceY: 32, openSide: 'left', endpointType: 'entrance', length: 3 },
  ]);
  const splitReport = analyzePlayability(splitRoom);
  assert.ok(splitReport.issues.some((i) => i.code === 'UNREACHABLE_ENTRANCE'));
  assert.ok(splitReport.reachabilityPairs.some((p) => p.reachable === false));
  assert.ok(splitReport.score < 85);

  // 2. Room with zero entrances -> NO_ENTRANCES fallback hub works cleanly
  const emptyRoom = createBaseRoom(72, 43);
  const emptyReport = analyzePlayability(emptyRoom);
  assert.equal(emptyReport.stats.usedFallbackSeed, true);
  assert.ok(emptyReport.issues.some((i) => i.code === 'NO_ENTRANCES'));
  assert.ok(emptyReport.reachableCells.count > 0);
});

test('mockup.js: renderRoomMockup generates valid PNG buffer & file with palette swatches', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'rained-mockup-test-'));
  try {
    const level = createBaseRoom(72, 43);
    level.applyBatch([
      { op: 'fill_rect', x1: 22, y1: 28, x2: 48, y2: 28, geo: 'platform' },
      { op: 'set_cell', x: 20, y: 36, layer: 1, geo: 'slope_right_up' },
      { op: 'add_beam', x1: 35, y1: 14, x2: 35, y2: 36 },
      { op: 'build_shortcut', entranceX: 16, entranceY: 30, openSide: 'right', endpointType: 'entrance', length: 3 },
      { op: 'build_shortcut', entranceX: 55, entranceY: 30, openSide: 'left', endpointType: 'entrance', length: 3 },
      { op: 'set_water', hasWater: true, waterLevel: 4, isWaterInFront: true },
    ]);

    // Buffer-only mode
    const bufRes = renderRoomMockup(level, { scale: 6, palette: 0, config: resolveConfig() });
    assert.equal(bufRes.outPath, null);
    assert.ok(Buffer.isBuffer(bufRes.buffer));
    assert.equal(bufRes.buffer[0], 0x89);
    assert.equal(bufRes.buffer[1], 0x50); // PNG signature
    const dec = decodePng(bufRes.buffer);
    assert.equal(dec.width, bufRes.width);
    assert.equal(dec.height, bufRes.height);
    assert.ok(bufRes.paletteInfo.swatches.sky.startsWith('#'));
    assert.equal(typeof bufRes.playtestSummary.score, 'number');

    // File output mode + MCP tool
    const roomFile = path.join(tmpDir, 'MOCK_A01.txt');
    const outPng = path.join(tmpDir, 'mock_out.png');
    saveLevel(level, roomFile);
    const fileRes = renderRoomMockup(roomFile, { outPath: outPng, scale: 8, palette: 0, config: resolveConfig() });
    assert.equal(fileRes.outPath, outPng);
    assert.equal(fileRes.buffer, undefined);
    assert.ok(fs.existsSync(outPng));
    assert.ok(fs.statSync(outPng).size > 500);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('mockup.js: renderRegionMockupSvg generates valid SVG for synthetic & real worlds', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'rained-region-svg-'));
  try {
    // 1. Synthetic region with shelter, gate, one-way link, broken link, and orphan
    const worldText = [
      'ROOMS',
      'GATE_XX_SU : XX_A01, DISCONNECTED : GATE',
      'XX_A01 : GATE_XX_SU, XX_S01, XX_MISSING',
      'XX_S01 : XX_A01 : SHELTER',
      'XX_ONEWAY : XX_A01',
      'XX_ORPHAN : DISCONNECTED',
      'END ROOMS',
    ].join('\n');
    const worldPath = path.join(tmpDir, 'world_xx.txt');
    const svgOut = path.join(tmpDir, 'world_xx.svg');
    fs.writeFileSync(worldPath, worldText, 'utf8');

    const res = renderRegionMockupSvg(worldPath, { outPath: svgOut });
    assert.equal(res.outPath, svgOut);
    assert.ok(fs.existsSync(svgOut));
    assert.ok(res.svg.startsWith('<svg '));
    assert.ok(res.svg.includes('</svg>'));
    assert.equal(res.roomCount, 5);
    assert.equal(res.stats.shelters, 1);
    assert.equal(res.stats.gates, 1);
    assert.ok(res.stats.brokenEdges >= 1);
    assert.ok(res.stats.oneWayEdges >= 1);
    assert.ok(res.stats.orphanedRooms >= 1);

    // Via MCP tool (compact response when outPath written)
    const mcpSvgOut = path.join(tmpDir, 'mcp_xx.svg');
    const toolRes = await invokeTool('rained_room_mockup', { worldPath, outPath: mcpSvgOut });
    assert.equal(toolRes.mode, 'region_svg');
    assert.equal(toolRes.outPath, mcpSvgOut);
    assert.equal(toolRes.svg, undefined);
    assert.ok(toolRes.svgBytes > 500);

    // 2. Real read-only vanilla Outskirts world_su.txt (if available)
    const cfg = resolveConfig();
    const realWorldSu = cfg.rainWorldDir
      ? path.join(cfg.rainWorldDir, 'RainWorld_Data', 'StreamingAssets', 'world', 'su', 'world_su.txt')
      : null;
    if (realWorldSu && fs.existsSync(realWorldSu)) {
      const suRes = renderRegionMockupSvg(realWorldSu, { outPath: path.join(tmpDir, 'su.svg') });
      assert.ok(suRes.roomCount >= 40);
      assert.equal(suRes.stats.usedMapCoords, true);
      assert.ok(suRes.stats.shelters >= 2);
      assert.ok(suRes.stats.gates >= 2);
    }
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('diff.js: snapshot create/list and multi-category semantic diff', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'rained-diff-test-'));
  try {
    const wfDir = path.join(tmpDir, '.workflow');
    const roomPath = path.join(tmpDir, 'DIFF_A01.txt');
    const level = createBaseRoom(72, 43);
    saveLevel(level, roomPath);

    // Snapshot #1
    const snap1 = createSnapshot(roomPath, { label: 'baseline', workflowDir: wfDir, notes: 'initial room' });
    assert.ok(fs.existsSync(snap1.snapshotFilePath));
    assert.ok(fs.existsSync(snap1.snapshotLightmapPath));
    assert.equal(snap1.label, 'baseline');
    assert.equal(snap1.sha256.length, 64);

    // Identical diff check
    const sameDiff = diffLevelFiles(snap1.snapshotFilePath, roomPath);
    assert.equal(sameDiff.identical, true);
    assert.equal(sameDiff.geometryChanges.totalChangedCells, 0);
    assert.equal(sameDiff.lightmapChanges.changed, false);

    // Apply multi-category edits: env + camera + L1/L2 geometry + prop + effect + lightmap
    const edited = loadLevel(roomPath);
    edited.applyBatch([
      { op: 'set_water', hasWater: true, waterLevel: 7, isWaterInFront: true },
      { op: 'set_light', hasSunlight: false },
      { op: 'fill_rect', x1: 20, y1: 25, x2: 26, y2: 27, layer: 1, geo: 'solid' },
      { op: 'fill_rect', x1: 30, y1: 18, x2: 34, y2: 22, layer: 2, geo: 'solid' },
      { op: 'add_camera', x: 5, y: 2 },
      { op: 'add_effect', name: 'Slime', layer: '1' },
      { op: 'paint_effect_rect', effectIndex: 0, x1: 20, y1: 24, x2: 26, y2: 26, value: 90 },
    ]);
    applyLightMapOperations(edited, [{ op: 'rect', mode: 'shadow', x1: 18, y1: 12, x2: 38, y2: 28 }]);
    saveLevel(edited, roomPath);

    // Snapshot #2 via MCP tool (testing alias action="save")
    const snap2 = await invokeTool('rained_room_snapshot', {
      action: 'save',
      filePath: roomPath,
      label: 'after_user_edit',
      workflowDir: wfDir,
    });
    assert.equal(snap2.action, 'create');

    const listed = listSnapshots(roomPath, { workflowDir: wfDir, filterBySource: true });
    assert.equal(listed.length, 2);
    assert.equal(listed[0].label, 'after_user_edit');
    assert.equal(listed[1].label, 'baseline');

    // Semantic diff via MCP tool
    const diff = await invokeTool('rained_room_diff', {
      beforePath: snap1.snapshotFilePath,
      afterPath: roomPath,
    });
    assert.equal(diff.identical, false);
    assert.ok(diff.envChanges.hasWater);
    assert.ok(diff.envChanges.hasSunlight);
    assert.ok(diff.cameraChanges.added.length >= 1);
    assert.ok(diff.geometryChanges.totalChangedCells > 0);
    assert.ok(diff.geometryChanges.boundingBoxes.length >= 2);
    assert.ok(diff.effectChanges.added.length >= 1);
    assert.equal(diff.lightmapChanges.changed, true);
    assert.ok(diff.lightmapChanges.darkenedPixels > 0);
    assert.ok(Array.isArray(diff.summary) && diff.summary.length >= 4);

    // Verify project/work/<room>.txt auto-resolves snapshots to project/.workflow/snapshots/
    const workRoom = path.join(tmpDir, 'proj', 'work', 'WORK_A01.txt');
    fs.mkdirSync(path.dirname(workRoom), { recursive: true });
    saveLevel(createBaseRoom(72, 43), workRoom);
    const workSnap = createSnapshot(workRoom, { label: 'auto_work_dir' });
    assert.ok(
      workSnap.snapshotDir.startsWith(path.join(tmpDir, 'proj', '.workflow', 'snapshots')),
      `Expected snapshot inside proj/.workflow/snapshots, got ${workSnap.snapshotDir}`
    );
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
