import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { getCatalog } from '../src/catalog/index.js';
import { Level } from '../src/level/model.js';
import { saveLevel } from '../src/level/format.js';
import { renderWithDrizzle } from '../src/render/drizzle.js';
import { loadRenderedRoom } from '../src/level/rendered.js';
import { resolveConfig } from '../src/config.js';

test('End-to-end Rained.Console.exe Drizzle render produces valid game-ready .txt and 1400x800 PNG', { timeout: 120000 }, async () => {
  const cfg = resolveConfig();
  assert.ok(cfg.rainedConsoleExe, 'Rained.Console.exe must be available for end-to-end Drizzle render test');

  const catalog = getCatalog();
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'rained-mcp-render-'));
  const outDir = path.join(tmpDir, 'out');

  try {
    const level = Level.createDefault({
      name: 'XX_RENDER_TEST',
      width: 72,
      height: 43,
      preset: 'empty_box',
      defaultMaterial: 'Concrete',
    });

    level.applyBatch([
      { op: 'fill_rect', x1: 24, y1: 28, x2: 46, y2: 28, geo: 'platform', layers: [1] },
      { op: 'set_cell', x: 20, y: 34, layer: 1, geo: 'slope_right_up' },
      { op: 'add_beam', x1: 35, y1: 14, x2: 35, y2: 34, layer: 1 },
      { op: 'build_shortcut', entranceX: 16, entranceY: 30, openSide: 'right', endpointType: 'entrance', length: 3 },
      { op: 'build_shortcut', entranceX: 55, entranceY: 30, openSide: 'left', endpointType: 'entrance', length: 3 },
      { op: 'build_shortcut', entranceX: 36, entranceY: 10, openSide: 'down', endpointType: 'creature_den', length: 3 },
      { op: 'place_tile', tileName: '4Mosaic Square', x: 20, y: 36, layer: 1, mode: 'geometry' },
      { op: 'add_prop', name: 'Wire', x: 35, y: 16, width: 10, height: 2, depthOffset: 5 },
      { op: 'add_effect', name: 'Slime', layer: '1', seed: 42 },
      { op: 'paint_effect_rect', effectIndex: 0, x1: 16, y1: 34, x2: 54, y2: 36, value: 80 },
      { op: 'set_water', hasWater: true, waterLevel: 4, isWaterInFront: true },
    ], catalog);

    const levelPath = path.join(tmpDir, 'XX_RENDER_TEST.txt');
    saveLevel(level, levelPath, catalog);

    const result = await renderWithDrizzle({
      levelPath,
      outputDir: outDir,
      timeoutMs: 90000,
    });

    assert.equal(result.ok, true);
    assert.ok(fs.existsSync(result.outputTxt), 'Rendered geometry .txt must exist');
    assert.ok(result.outputTxtBytes > 100);
    assert.equal(result.outputPngs.length, 1, '1 camera should render 1 screen PNG');
    assert.ok(fs.existsSync(result.outputPngs[0].path));
    assert.equal(result.outputPngs[0].width, 1400);
    assert.equal(result.outputPngs[0].height, 800);
    assert.ok(result.outputPngs[0].bytes > 1000);

    // Verify rendered game geometry .txt parses cleanly with exact playable dimensions (buffer tiles cropped by Drizzle!)
    const gameRoom = loadRenderedRoom(result.outputTxt);
    assert.equal(gameRoom.roomName, 'XX_RENDER_TEST');
    assert.equal(gameRoom.width, 72 - 12 - 12); // 48 playable columns
    assert.equal(gameRoom.height, 43 - 3 - 5);  // 35 playable rows
    assert.equal(gameRoom.hasWater, true);
    assert.equal(gameRoom.waterLevel, 4);
    assert.equal(gameRoom.counts.roomExits, 2);
    assert.equal(gameRoom.counts.creatureDens, 1);

    // Also verify .rwlz archive renders cleanly via Rained.Console.exe
    const rwlzPath = path.join(tmpDir, 'XX_RWLZ_TEST.rwlz');
    const outRwlzDir = path.join(tmpDir, 'out-rwlz');
    saveLevel(level, rwlzPath, catalog);
    const rwlzRes = await renderWithDrizzle({
      levelPath: rwlzPath,
      outputDir: outRwlzDir,
      timeoutMs: 90000,
    });
    assert.equal(rwlzRes.ok, true);
    assert.equal(rwlzRes.outputPngs.length, 1);
    assert.equal(rwlzRes.outputPngs[0].width, 1400);
    assert.equal(rwlzRes.outputPngs[0].height, 800);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
