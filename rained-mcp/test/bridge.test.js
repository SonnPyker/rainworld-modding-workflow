import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { getBridgePaths, getBridgeStatus, sendBridgeCommand } from '../src/bridge/client.js';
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
