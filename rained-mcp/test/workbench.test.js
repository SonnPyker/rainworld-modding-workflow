import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { resolveConfig } from '../src/config.js';
import { Level } from '../src/level/model.js';
import { saveLevel } from '../src/level/format.js';
import { detectArenaStudio, startWorkbench, getWorkbenchStatus, stopWorkbench } from '../src/workbench/server.js';
import { invokeTool } from '../src/tools/index.js';

async function fetchJson(url, opts = {}) {
  const res = await fetch(url, {
    ...opts,
    headers: {
      connection: 'close',
      ...(opts.body ? { 'content-type': 'application/json' } : {}),
      ...(opts.headers || {}),
    },
  });
  const text = await res.text();
  let json = null;
  try {
    json = JSON.parse(text);
  } catch {
    json = null;
  }
  return { status: res.status, headers: res.headers, text, json };
}

test('workbench/server.js: Arena-focused fallback HTTP API lifecycle, edits, pins, UAT, palette, path-traversal guard, clean close', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'rained-workbench-test-'));
  const wfDir = path.join(tmpDir, '.workflow');
  const roomPath = path.join(tmpDir, 'WB_A01.txt');
  const worldPath = path.join(tmpDir, 'world_wb.txt');

  const level = Level.createDefault({
    name: 'WB_A01',
    width: 72,
    height: 43,
    preset: 'empty_box',
    defaultMaterial: 'Concrete',
    autoCameras: true,
  });
  level.applyBatch([
    { op: 'build_shortcut', entranceX: 16, entranceY: 30, openSide: 'right', endpointType: 'entrance', length: 3 },
    { op: 'build_shortcut', entranceX: 55, entranceY: 30, openSide: 'left', endpointType: 'entrance', length: 3 },
  ]);
  saveLevel(level, roomPath);

  fs.writeFileSync(
    worldPath,
    ['ROOMS', 'WB_A01 : WB_S01, DISCONNECTED', 'WB_S01 : WB_A01 : SHELTER', 'END ROOMS'].join('\n'),
    'utf8'
  );

  let wb = null;
  try {
    // Passing a region world_XX.txt directly is cleanly refused (Region Graph decoupled)
    await assert.rejects(
      () => startWorkbench({ targetPath: worldPath, engine: 'fallback', port: 0 }),
      /does not edit region world files/i
    );

    wb = await startWorkbench({
      roomPath,
      workflowDir: wfDir,
      engine: 'fallback',
      port: 0,
    });

    assert.equal(wb.engine, 'fallback');
    assert.equal(wb.host, '127.0.0.1');
    assert.ok(wb.port > 0);
    assert.equal(getWorkbenchStatus().running, true);
    assert.equal(getWorkbenchStatus().engine, 'fallback');
    assert.equal(getWorkbenchStatus().port, wb.port);

    // 1. Static SPA assets + health (no Region Map UI bloat)
    const home = await fetchJson(`${wb.url}/`);
    assert.equal(home.status, 200);
    assert.ok(home.text.includes('<!DOCTYPE html>') || home.text.includes('<html'));
    assert.equal(home.text.includes('region-canvas'), false);

    const css = await fetchJson(`${wb.url}/ui.css`);
    assert.equal(css.status, 200);

    const js = await fetchJson(`${wb.url}/ui.js`);
    assert.equal(js.status, 200);

    const health = await fetchJson(`${wb.url}/api/health`);
    assert.equal(health.status, 200);
    assert.equal(health.json.ok, true);
    assert.equal(health.json.engine, 'fallback');

    // 2. GET /api/state (strictly Arena-focused: no world/region payload)
    const stateRes = await fetchJson(`${wb.url}/api/state`);
    assert.equal(stateRes.status, 200);
    assert.equal(stateRes.json.ok, true);
    assert.equal(stateRes.json.engine, 'fallback');
    assert.equal(stateRes.json.room.width, 72);
    assert.equal(stateRes.json.room.height, 43);
    assert.equal(stateRes.json.lint.valid, true);
    assert.equal(stateRes.json.playtest.available, true);
    assert.equal(typeof stateRes.json.playtest.score, 'number');
    assert.equal(stateRes.json.world, undefined);
    assert.equal(stateRes.json.uat.modType, 'arena');

    // 3. POST /api/edit (auto-snapshots before first edit and persists changes)
    const editRes = await fetchJson(`${wb.url}/api/edit`, {
      method: 'POST',
      body: JSON.stringify({
        operations: [
          { op: 'set_cell', x: 32, y: 26, layer: 1, geo: 'platform' },
          { op: 'set_water', hasWater: true, waterLevel: 5, isWaterInFront: true },
          { op: 'paint_lightmap_circle', x: 36, y: 20, radius: 5, mode: 'shadow' },
        ],
      }),
    });
    assert.equal(editRes.status, 200);
    assert.equal(editRes.json.ok, true);
    assert.equal(editRes.json.room.water.hasWater, true);
    assert.equal(editRes.json.room.water.waterLevel, 5);
    assert.equal(editRes.json.snapshotCreated, true);
    assert.ok(editRes.json.snapshot && editRes.json.snapshot.id);
    assert.ok(Array.isArray(editRes.json.snapshots) && editRes.json.snapshots.length >= 1);

    // 4. POST /api/pins (add -> resolve -> delete)
    const addPin = await fetchJson(`${wb.url}/api/pins`, {
      method: 'POST',
      body: JSON.stringify({ action: 'add', x: 32, y: 26, layer: 1, category: 'gameplay', text: 'Widen platform' }),
    });
    assert.equal(addPin.status, 200);
    assert.equal(addPin.json.ok, true);
    const createdPin = addPin.json.pin || addPin.json.pins?.[0];
    assert.ok(createdPin && createdPin.id);

    const resolvePin = await fetchJson(`${wb.url}/api/pins`, {
      method: 'POST',
      body: JSON.stringify({ action: 'resolve', id: createdPin.id, resolutionNote: 'Widened by 4 tiles' }),
    });
    assert.equal(resolvePin.status, 200);
    assert.equal(resolvePin.json.ok, true);
    assert.ok(fs.existsSync(path.join(wfDir, 'feedback.json')));

    // 5. POST /api/uat (add + update existing item)
    const uatAdd = await fetchJson(`${wb.url}/api/uat`, {
      method: 'POST',
      body: JSON.stringify({ action: 'add', title: 'Loads cleanly', category: 'Smoke' }),
    });
    assert.equal(uatAdd.status, 200);
    assert.equal(uatAdd.json.ok, true);
    assert.ok(uatAdd.json.item && uatAdd.json.item.id);

    const uatUpdate = await fetchJson(`${wb.url}/api/uat`, {
      method: 'POST',
      body: JSON.stringify({ action: 'update', id: uatAdd.json.item.id, status: 'pass', notes: 'OK' }),
    });
    assert.equal(uatUpdate.status, 200);
    assert.equal(uatUpdate.json.ok, true);
    assert.equal(uatUpdate.json.item.status, 'pass');
    assert.ok(fs.existsSync(path.join(wfDir, 'uat.json')));

    // 6. GET /api/lightmap (valid PNG)
    const lmRes = await fetch(`${wb.url}/api/lightmap`, { headers: { connection: 'close' } });
    assert.equal(lmRes.status, 200);
    assert.equal(lmRes.headers.get('content-type'), 'image/png');
    const lmBuf = Buffer.from(await lmRes.arrayBuffer());
    assert.equal(lmBuf[0], 0x89);
    assert.equal(lmBuf[1], 0x50);

    // 7. GET /api/palette/0 (when Rain World palettes exist)
    const cfg = resolveConfig();
    if (cfg.rainWorldDir) {
      const palRes = await fetchJson(`${wb.url}/api/palette/0`);
      assert.equal(palRes.status, 200);
      assert.equal(palRes.json.ok, true);
      assert.equal(palRes.json.width, 32);
      assert.equal(palRes.json.height, 16);
    }

    // 8. Strict path-traversal & malformed URL encoding rejection
    const trav1 = await fetchJson(`${wb.url}/api/screen?file=../../RainWorld.exe`);
    assert.equal(trav1.status, 400);
    assert.equal(trav1.json.ok, false);

    const trav2 = await fetchJson(`${wb.url}/api/screen?file=..%2Fsecret.png`);
    assert.equal(trav2.status, 400);
    assert.equal(trav2.json.ok, false);

    const badPal = await fetchJson(`${wb.url}/api/palette/%E0%A4%A`);
    assert.equal(badPal.status, 400);
    assert.equal(badPal.json.ok, false);

    // 9. Clean close
    await wb.close();
    wb = null;
    assert.equal(getWorkbenchStatus().running, false);

    // 10. MCP tool rained_workbench_start (fallback start -> status -> stop)
    const started = await invokeTool('rained_workbench_start', {
      action: 'start',
      filePath: roomPath,
      workflowDir: wfDir,
      engine: 'fallback',
      port: 0,
    });
    assert.equal(started.running, true);
    assert.equal(started.engine, 'fallback');
    assert.equal(started.close, undefined); // pure JSON payload
    assert.ok(started.url.startsWith('http://127.0.0.1:'));

    const statusDuring = await invokeTool('rained_workbench_start', { action: 'status' });
    assert.equal(statusDuring.running, true);
    assert.equal(statusDuring.port, started.port);

    const stopped = await invokeTool('rained_workbench_start', { action: 'stop' });
    assert.equal(stopped.stopped, true);

    const statusAfter = await invokeTool('rained_workbench_start', { action: 'status' });
    assert.equal(statusAfter.running, false);
  } finally {
    if (wb) {
      await wb.close();
    }
    await stopWorkbench();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('workbench/server.js: detects and delegates to built standalone Arena Studio with graceful unbuilt fallback', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'rained-studio-delegate-'));
  const roomPath = path.join(tmpDir, 'ARENA_01.txt');
  const unbuiltStudioDir = path.join(tmpDir, 'unbuilt-studio');
  const builtStudioDir = path.join(tmpDir, 'built-studio');

  const level = Level.createDefault({ name: 'ARENA_01', width: 72, height: 43, preset: 'empty_box', autoCameras: true });
  saveLevel(level, roomPath);

  fs.mkdirSync(unbuiltStudioDir, { recursive: true });
  fs.writeFileSync(path.join(unbuiltStudioDir, 'package.json'), JSON.stringify({ name: 'arena-studio' }), 'utf8');

  fs.mkdirSync(path.join(builtStudioDir, 'dist', 'server'), { recursive: true });
  fs.mkdirSync(path.join(builtStudioDir, 'dist', 'client'), { recursive: true });
  fs.writeFileSync(
    path.join(builtStudioDir, 'package.json'),
    JSON.stringify({ name: 'arena-studio', type: 'module' }),
    'utf8'
  );
  fs.writeFileSync(path.join(builtStudioDir, 'dist', 'client', 'index.html'), '<!doctype html><title>Arena Studio</title>', 'utf8');
  fs.writeFileSync(
    path.join(builtStudioDir, 'dist', 'server', 'index.js'),
    [
      "import http from 'node:http';",
      "const port = Number(process.env.PORT || 0);",
      "const host = process.env.HOST || '127.0.0.1';",
      "const server = http.createServer((req, res) => {",
      "  res.writeHead(200, { 'Content-Type': 'application/json' });",
      "  res.end(JSON.stringify({ ok: true, studio: 'mock-arena-studio', room: process.env.ARENA_STUDIO_ROOM || null }));",
      "});",
      "server.listen(port, host);",
      "process.on('SIGTERM', () => server.close(() => process.exit(0)));",
    ].join('\n'),
    'utf8'
  );

  try {
    // 1. Unbuilt studio detection -> auto mode falls back cleanly
    const detUnbuilt = detectArenaStudio({ arenaStudioDir: unbuiltStudioDir });
    assert.equal(detUnbuilt.exists, true);
    assert.equal(detUnbuilt.ready, false);

    const fb = await invokeTool('rained_workbench_start', {
      action: 'start',
      filePath: roomPath,
      arenaStudioDir: unbuiltStudioDir,
      engine: 'auto',
      port: 0,
    });
    assert.equal(fb.running, true);
    assert.equal(fb.engine, 'fallback');
    assert.equal(fb.arenaStudio.ready, false);
    await invokeTool('rained_workbench_start', { action: 'stop' });

    // 2. Built studio detection -> auto mode launches standalone Arena Studio process
    const detBuilt = detectArenaStudio({ arenaStudioDir: builtStudioDir });
    assert.equal(detBuilt.exists, true);
    assert.equal(detBuilt.built, true);
    assert.equal(detBuilt.hasClientBundle, true);
    assert.equal(detBuilt.ready, true);

    const delegated = await invokeTool('rained_workbench_start', {
      action: 'start',
      filePath: roomPath,
      arenaStudioDir: builtStudioDir,
      engine: 'auto',
      port: 0,
    });
    assert.equal(delegated.running, true);
    assert.equal(delegated.engine, 'arena-studio');
    assert.equal(delegated.studioDir, builtStudioDir);

    const health = await fetchJson(`${delegated.url}/api/health`);
    assert.equal(health.status, 200);
    assert.equal(health.json.ok, true);
    assert.equal(health.json.studio, 'mock-arena-studio');
    assert.equal(health.json.room, roomPath);

    const st = await invokeTool('rained_workbench_start', { action: 'status' });
    assert.equal(st.running, true);
    assert.equal(st.engine, 'arena-studio');

    const stopRes = await invokeTool('rained_workbench_start', { action: 'stop' });
    assert.equal(stopRes.stopped, true);
    assert.equal(getWorkbenchStatus().running, false);
  } finally {
    await stopWorkbench();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
