import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import {
  getBridgePaths,
  getBridgeStatus,
  sendBridgeCommand,
  getBridgeEvents,
  checkBridgeInstall,
  launchRainedGui,
} from '../src/bridge/client.js';
import { invokeTool, TOOL_MAP } from '../src/tools/index.js';
import { resolveConfig } from '../src/config.js';

test('Bridge client IPC round-trip works atomically with mock worker', async () => {
  const tmpBridge = fs.mkdtempSync(path.join(os.tmpdir(), 'rained-mcp-bridge-test-'));
  try {
    const paths = getBridgePaths({ bridgeDir: tmpBridge });
    fs.mkdirSync(paths.requestsDir, { recursive: true });
    fs.mkdirSync(paths.responsesDir, { recursive: true });

    // Before status.json exists
    assert.equal(getBridgeStatus({ bridgeDir: tmpBridge }).connected, false);

    // Write fresh heartbeat
    fs.writeFileSync(paths.statusFile, JSON.stringify({ alive: true, rainedVersion: 'v2.5.1', timestamp: Date.now() }));
    const st = getBridgeStatus({ bridgeDir: tmpBridge });
    assert.equal(st.connected, true);
    assert.equal(st.status.rainedVersion, 'v2.5.1');

    // Mock worker polling requests/ and writing responses/
    let stopped = false;
    const interval = setInterval(() => {
      if (stopped) return;
      for (const f of fs.readdirSync(paths.requestsDir)) {
        if (!f.endsWith('.json')) continue;
        const reqPath = path.join(paths.requestsDir, f);
        const req = JSON.parse(fs.readFileSync(reqPath, 'utf8'));
        fs.unlinkSync(reqPath);
        const ok = req.command !== 'fail_me';
        const res = ok
          ? { id: req.id, ok: true, result: { echo: req.command, args: req.args } }
          : { id: req.id, ok: false, error: 'Simulated bridge failure' };
        fs.writeFileSync(path.join(paths.responsesDir, `${req.id}.json`), JSON.stringify(res));
      }
    }, 20);

    try {
      const res = await sendBridgeCommand('ping', { hello: 'world' }, { bridgeDir: tmpBridge, timeoutMs: 2000, pollMs: 15 });
      assert.deepEqual(res, { echo: 'ping', args: { hello: 'world' } });

      await assert.rejects(
        () => sendBridgeCommand('fail_me', {}, { bridgeDir: tmpBridge, timeoutMs: 2000, pollMs: 15 }),
        /Simulated bridge failure/
      );
    } finally {
      stopped = true;
      clearInterval(interval);
    }
  } finally {
    fs.rmSync(tmpBridge, { recursive: true, force: true });
  }
});

test('lua-bridge/rained_mcp_bridge.lua parses and executes cleanly under real Rained Lua 5.4 runtime (batch mode)', () => {
  const cfg = resolveConfig();
  if (!cfg.rainedConsoleExe) return;

  const paths = getBridgePaths();
  assert.ok(fs.existsSync(paths.scriptSourcePath));

  const tmpData = fs.mkdtempSync(path.join(os.tmpdir(), 'rained-mcp-luatest-'));
  try {
    fs.mkdirSync(path.join(tmpData, 'Graphics'), { recursive: true });
    fs.mkdirSync(path.join(tmpData, 'Props'), { recursive: true });
    fs.writeFileSync(path.join(tmpData, 'Graphics', 'Init.txt'), '');
    fs.writeFileSync(path.join(tmpData, 'Props', 'Init.txt'), '');
    fs.writeFileSync(path.join(tmpData, 'Props', 'propColors.txt'), '');

    const res = spawnSync(
      cfg.rainedConsoleExe,
      ['--no-autoloads', '--data', tmpData, '--script', paths.scriptSourcePath],
      { cwd: path.dirname(cfg.rainedConsoleExe), encoding: 'utf8', timeout: 30000 }
    );
    assert.equal(res.status, 0, `Lua syntax/load check failed:\nSTDOUT:${res.stdout}\nSTDERR:${res.stderr}`);
  } finally {
    fs.rmSync(tmpData, { recursive: true, force: true });
  }
});

test('Bridge v2.0 checkBridgeInstall, getBridgeEvents, launch guard, and MCP tools', async () => {
  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'rained-bridge-v2-'));
  const fakeRainedDir = path.join(tmpRoot, 'rained-fake');
  const tmpBridgeDir = path.join(tmpRoot, 'bridge-ipc');
  try {
    // 1. Setup fake Rained dir with scripts/init.lua & autoload check
    fs.mkdirSync(path.join(fakeRainedDir, 'scripts', 'autoload'), { recursive: true });
    fs.writeFileSync(path.join(fakeRainedDir, 'scripts', 'init.lua'), 'autorequire("autoload", true)\n', 'utf8');

    const beforeCheck = checkBridgeInstall({ rainedDir: fakeRainedDir, bridgeDir: tmpBridgeDir });
    assert.equal(beforeCheck.installed, false);
    assert.equal(beforeCheck.initLuaPresent, true);
    assert.equal(beforeCheck.initLuaLoadsAutoload, true);
    assert.ok(beforeCheck.installCommand && beforeCheck.installCommand.includes('rained_mcp_bridge.lua'));

    // Copy source script into fake autoload dir -> verify installed & upToDate
    const paths = getBridgePaths({ bridgeDir: tmpBridgeDir });
    const targetScript = path.join(fakeRainedDir, 'scripts', 'autoload', 'rained_mcp_bridge.lua');
    fs.copyFileSync(paths.scriptSourcePath, targetScript);

    const afterCheck = checkBridgeInstall({ rainedDir: fakeRainedDir, bridgeDir: tmpBridgeDir });
    assert.equal(afterCheck.installed, true);
    assert.equal(afterCheck.upToDate, true);
    assert.equal(afterCheck.foundAt, targetScript);

    // 2. Verify launchRainedGui safely refuses missing file or missing exe without spawning
    const missingFileRes = launchRainedGui(path.join(tmpRoot, 'nonexistent.txt'), {
      rainedDir: fakeRainedDir,
      bridgeDir: tmpBridgeDir,
    });
    assert.equal(missingFileRes.launched, false);
    assert.match(missingFileRes.error, /not found/i);

    const missingExeRes = launchRainedGui(null, { rainedDir: fakeRainedDir, bridgeDir: tmpBridgeDir });
    assert.equal(missingExeRes.launched, false);
    assert.match(missingExeRes.error, /not found/i);

    // 3. Bridge events queue: write user_saved + user_pin events, filter & clear
    fs.mkdirSync(paths.eventsDir, { recursive: true });
    fs.writeFileSync(
      path.join(paths.eventsDir, '001_saved.json'),
      JSON.stringify({ id: 'ev1', type: 'user_saved', levelName: 'TEST_A01', timestamp: 1700000001 }),
      'utf8'
    );
    fs.writeFileSync(
      path.join(paths.eventsDir, '002_pin.json'),
      JSON.stringify({ id: 'ev2', type: 'user_pin', x: 18, y: 24, layer: 1, note: 'Fix ledge', timestamp: 1700000002 }),
      'utf8'
    );

    const st = getBridgeStatus({ bridgeDir: tmpBridgeDir });
    assert.equal(st.pendingEventCount, 2);

    const pinOnly = getBridgeEvents({ bridgeDir: tmpBridgeDir }, { type: 'user_pin', clear: false });
    assert.equal(pinOnly.count, 1);
    assert.equal(pinOnly.events[0].x, 18);
    assert.equal(pinOnly.cleared, false);

    // Invoke via rained_bridge_launch MCP tool
    const toolCheck = await invokeTool('rained_bridge_launch', {
      action: 'check',
      rainedDir: fakeRainedDir,
      bridgeDir: tmpBridgeDir,
    });
    assert.equal(toolCheck.installed, true);

    const toolEvents = await invokeTool('rained_bridge_launch', {
      action: 'events',
      clear: true,
      bridgeDir: tmpBridgeDir,
    });
    assert.equal(toolEvents.count, 2);
    assert.equal(toolEvents.cleared, true);
    assert.equal(toolEvents.clearedCount, 2);

    const afterClear = getBridgeEvents({ bridgeDir: tmpBridgeDir });
    assert.equal(afterClear.count, 0);

    // 4. Verify rained_bridge_send schema exposes all 9 new Lua v2.0 commands
    const sendTool = TOOL_MAP.get('rained_bridge_send');
    const cmds = new Set(sendTool.inputSchema.properties.command.enum);
    for (const expected of [
      'reload_level',
      'focus_cell',
      'get_level_summary',
      'add_effect',
      'paint_effect_rect',
      'remove_effect',
      'add_prop',
      'remove_prop',
      'batch',
    ]) {
      assert.ok(cmds.has(expected), `rained_bridge_send missing command '${expected}'`);
    }
  } finally {
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  }
});
