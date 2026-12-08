import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { PACKAGE_ROOT } from '../src/config.js';

const CLI_BIN = path.join(PACKAGE_ROOT, 'bin', 'rained-cli.js');
const MCP_BIN = path.join(PACKAGE_ROOT, 'bin', 'rained-mcp.js');

function runCli(args) {
  const res = spawnSync(process.execPath, [CLI_BIN, ...args], { encoding: 'utf8', timeout: 30000 });
  return res;
}

test('rained-cli end-to-end subcommands with --json output', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'rained-mcp-cli-'));
  try {
    // 1. env
    const envRes = runCli(['env', '--json']);
    assert.equal(envRes.status, 0, envRes.stderr);
    const envData = JSON.parse(envRes.stdout);
    assert.ok(envData.catalog.counts.materials >= 51);

    // 2. catalog search
    const catRes = runCli(['catalog', 'search', 'mosaic', '--kind', 'tiles', '--json']);
    assert.equal(catRes.status, 0, catRes.stderr);
    const catData = JSON.parse(catRes.stdout);
    assert.ok(catData.total >= 1);

    // 3. room create
    const roomPath = path.join(tmpDir, 'CLI_A01.txt');
    const createRes = runCli(['room', 'create', roomPath, '--width', '72', '--height', '43', '--preset', 'empty_box', '--json']);
    assert.equal(createRes.status, 0, createRes.stderr);
    assert.ok(fs.existsSync(roomPath));

    // 4. room batch
    const ops = [
      { op: 'fill_rect', x1: 20, y1: 30, x2: 50, y2: 30, geo: 'platform' },
      { op: 'build_shortcut', entranceX: 16, entranceY: 28, openSide: 'right', endpointType: 'entrance', length: 3 },
      { op: 'add_effect', name: 'Slime', layer: '1' },
    ];
    const batchRes = runCli(['room', 'batch', roomPath, '--ops', JSON.stringify(ops), '--json']);
    assert.equal(batchRes.status, 0, batchRes.stderr);

    // 5. room ascii
    const asciiRes = runCli(['room', 'ascii', roomPath, '--playable-only']);
    assert.equal(asciiRes.status, 0, asciiRes.stderr);
    assert.ok(asciiRes.stdout.includes('CLI_A01'));
    assert.ok(asciiRes.stdout.includes('E'));

    // 6. room lint
    const lintRes = runCli(['room', 'lint', roomPath, '--json']);
    assert.equal(lintRes.status, 0, lintRes.stderr);
    const lintData = JSON.parse(lintRes.stdout);
    assert.equal(lintData.valid, true);
    assert.equal(lintData.nodes.exitCount, 1);

    // 7. region edit + validate
    const worldPath = path.join(tmpDir, 'world_cli.txt');
    assert.equal(runCli(['region', 'edit', worldPath, 'init', '--json']).status, 0);
    assert.equal(runCli(['region', 'edit', worldPath, 'upsert_room', '--name', 'CLI_A01', '--connections', 'DISCONNECTED', '--json']).status, 0);
    const valRes = runCli(['region', 'validate', worldPath, '--rooms-dir', tmpDir, '--json']);
    assert.equal(valRes.status, 0, valRes.stderr);
    const valData = JSON.parse(valRes.stdout);
    assert.equal(valData.valid, true);

    // 8. room playtest
    const playRes = runCli(['room', 'playtest', roomPath, '--json']);
    assert.equal(playRes.status, 0, playRes.stderr);
    const playData = JSON.parse(playRes.stdout);
    assert.equal(typeof playData.score, 'number');
    assert.equal(playData.grid, undefined); // concise default

    // 9. room mockup (room PNG + region SVG)
    const mockupPng = path.join(tmpDir, 'cli_mockup.png');
    const mockRes = runCli(['room', 'mockup', roomPath, '--out', mockupPng, '--scale', '4', '--no-lightmap', '--json']);
    assert.equal(mockRes.status, 0, mockRes.stderr);
    const mockData = JSON.parse(mockRes.stdout);
    assert.equal(mockData.mode, 'room_png');
    assert.ok(fs.existsSync(mockupPng));

    const regionSvg = path.join(tmpDir, 'cli_region.svg');
    const svgRes = runCli(['room', 'mockup', '--world', worldPath, '--out', regionSvg, '--json']);
    assert.equal(svgRes.status, 0, svgRes.stderr);
    const svgData = JSON.parse(svgRes.stdout);
    assert.equal(svgData.mode, 'region_svg');
    assert.ok(fs.existsSync(regionSvg));

    // 10. room snapshot + edit + room diff
    const wfDir = path.join(tmpDir, '.workflow');
    const snapRes = runCli(['room', 'snapshot', roomPath, '--label', 'pre_edit', '--workflow-dir', wfDir, '--json']);
    assert.equal(snapRes.status, 0, snapRes.stderr);
    const snapData = JSON.parse(snapRes.stdout);
    assert.ok(fs.existsSync(snapData.snapshotFilePath));

    const snapListRes = runCli(['room', 'snapshot', roomPath, '--list', '--workflow-dir', wfDir, '--json']);
    assert.equal(snapListRes.status, 0, snapListRes.stderr);
    assert.equal(JSON.parse(snapListRes.stdout).count, 1);

    assert.equal(
      runCli(['room', 'env', roomPath, '--water-level', '6', '--has-water', 'true', '--json']).status,
      0
    );
    const diffRes = runCli(['room', 'diff', snapData.snapshotFilePath, roomPath, '--json']);
    assert.equal(diffRes.status, 0, diffRes.stderr);
    const diffData = JSON.parse(diffRes.stdout);
    assert.equal(diffData.identical, false);
    assert.ok(diffData.envChanges.hasWater);

    // 11. workflow init / status / advance / pins / uat (both argument orders)
    const projDir = path.join(tmpDir, 'wf-proj');
    fs.mkdirSync(projDir, { recursive: true });
    const wfInit = runCli(['workflow', 'init', projDir, '--mod-id', 'test.cli_mod', '--mod-type', 'arena', '--json']);
    assert.equal(wfInit.status, 0, wfInit.stderr);
    assert.equal(JSON.parse(wfInit.stdout).initialized, true);

    const wfStatus = runCli(['workflow', projDir, 'status', '--json']);
    assert.equal(wfStatus.status, 0, wfStatus.stderr);
    assert.equal(JSON.parse(wfStatus.stdout).currentStage, '0_spec');

    const wfAdv = runCli(['workflow', 'advance', projDir, '--stage', '1_mockup', '--gate-approved', 'true', '--json']);
    assert.equal(wfAdv.status, 0, wfAdv.stderr);
    assert.equal(JSON.parse(wfAdv.stdout).currentStage, '1_mockup');

    const wfPin = runCli(['workflow', 'pins', projDir, 'add', '--x', '12', '--y', '20', '--text', 'Check pole', '--json']);
    assert.equal(wfPin.status, 0, wfPin.stderr);
    assert.equal(JSON.parse(wfPin.stdout).total, 1);

    const wfUat = runCli(['workflow', 'uat', projDir, 'list', '--json']);
    assert.equal(wfUat.status, 0, wfUat.stderr);
    assert.ok(JSON.parse(wfUat.stdout).items.length >= 1);

    // 12. mod package & mod logs (on fake Rain World dir)
    const fakeRw = path.join(tmpDir, 'fake-rw');
    fs.mkdirSync(path.join(fakeRw, 'BepInEx'), { recursive: true });
    fs.writeFileSync(path.join(fakeRw, 'BepInEx', 'LogOutput.log'), '[Info   :   BepInEx] Loaded test.cli_mod cleanly\n', 'utf8');
    fs.writeFileSync(
      path.join(projDir, 'modinfo.json'),
      JSON.stringify({ id: 'test.cli_mod', name: 'CLI Mod', version: '1.0.0', target_game_version: 'v1.11.8' }),
      'utf8'
    );
    const pkgRes = runCli(['mod', 'package', projDir, '--rain-world-dir', fakeRw, '--json']);
    assert.equal(pkgRes.status, 0, pkgRes.stderr);
    assert.equal(JSON.parse(pkgRes.stdout).ok, true);

    const logsRes = runCli(['mod', 'logs', '--mod-id', 'test.cli_mod', '--rain-world-dir', fakeRw, '--json']);
    assert.equal(logsRes.status, 0, logsRes.stderr);
    const logsData = JSON.parse(logsRes.stdout);
    assert.equal(logsData.health, 'clean');
    assert.equal(logsData.matchedLines.length, 1);

    // 13. bridge check & bridge events
    const fakeBridge = path.join(tmpDir, 'fake-bridge');
    const brCheck = runCli(['bridge', 'check', '--bridge-dir', fakeBridge, '--json']);
    assert.equal(brCheck.status, 0, brCheck.stderr);
    assert.equal(typeof JSON.parse(brCheck.stdout).installed, 'boolean');

    const brEv = runCli(['bridge', 'events', '--bridge-dir', fakeBridge, '--json']);
    assert.equal(brEv.status, 0, brEv.stderr);
    assert.equal(JSON.parse(brEv.stdout).count, 0);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('rained-mcp stdio server handles JSON-RPC initialize, tools/list, and tools/call (NDJSON framing)', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'rained-mcp-srv-'));
  const child = spawn(process.execPath, [MCP_BIN], { stdio: ['pipe', 'pipe', 'pipe'] });

  const responses = [];
  let buf = '';
  const waiters = new Map();

  child.stdout.on('data', (chunk) => {
    buf += chunk.toString('utf8');
    let nl;
    while ((nl = buf.indexOf('\n')) !== -1) {
      const line = buf.slice(0, nl).trim();
      buf = buf.slice(nl + 1);
      if (!line) continue;
      const msg = JSON.parse(line);
      responses.push(msg);
      if (waiters.has(msg.id)) {
        waiters.get(msg.id)(msg);
        waiters.delete(msg.id);
      }
    }
  });

  function sendRpc(obj) {
    return new Promise((resolve, reject) => {
      if (obj.id !== undefined) {
        const timer = setTimeout(() => reject(new Error(`Timeout waiting for RPC id=${obj.id}`)), 10000);
        waiters.set(obj.id, (msg) => {
          clearTimeout(timer);
          resolve(msg);
        });
      }
      child.stdin.write(JSON.stringify(obj) + '\n');
      if (obj.id === undefined) resolve(null);
    });
  }

  try {
    // initialize
    const initRes = await sendRpc({
      jsonrpc: '2.0',
      id: 1,
      method: 'initialize',
      params: { protocolVersion: '2025-03-26', capabilities: {}, clientInfo: { name: 'test-client', version: '1.0' } },
    });
    assert.equal(initRes.result.serverInfo.name, 'rained-mcp');
    assert.equal(initRes.result.protocolVersion, '2025-03-26');

    // notifications/initialized
    await sendRpc({ jsonrpc: '2.0', method: 'notifications/initialized' });

    // ping
    const pingRes = await sendRpc({ jsonrpc: '2.0', id: 2, method: 'ping' });
    assert.deepEqual(pingRes.result, {});

    // tools/list — verify all 33 MCP tools with valid JSON schemas
    const listRes = await sendRpc({ jsonrpc: '2.0', id: 3, method: 'tools/list' });
    assert.equal(listRes.result.tools.length, 33);
    const toolNames = new Set(listRes.result.tools.map((t) => t.name));
    assert.equal(toolNames.size, 33);
    for (const tool of listRes.result.tools) {
      assert.ok(typeof tool.name === 'string' && tool.name.startsWith('rained_'));
      assert.ok(typeof tool.description === 'string' && tool.description.length > 10);
      assert.equal(tool.inputSchema?.type, 'object');
      assert.equal(typeof tool.inputSchema?.properties, 'object');
    }
    for (const requiredName of [
      'rained_room_create',
      'rained_room_render',
      'rained_room_mockup',
      'rained_room_playtest',
      'rained_room_snapshot',
      'rained_room_diff',
      'rained_workbench_start',
      'rained_workflow_state',
      'rained_mod_package',
      'rained_log_inspect',
      'rained_bridge_launch',
    ]) {
      assert.ok(toolNames.has(requiredName), `Missing MCP tool '${requiredName}'`);
    }

    // tools/call: catalog search
    const catCall = await sendRpc({
      jsonrpc: '2.0',
      id: 4,
      method: 'tools/call',
      params: { name: 'rained_catalog_search', arguments: { kind: 'effects', query: 'slime' } },
    });
    assert.equal(catCall.result.isError, false);
    assert.ok(catCall.result.structuredContent.total >= 2);

    // tools/call: create + ascii + lint + playtest + snapshot + workflow over stdio
    const roomFile = path.join(tmpDir, 'MCP_A01.txt');
    const createCall = await sendRpc({
      jsonrpc: '2.0',
      id: 5,
      method: 'tools/call',
      params: { name: 'rained_room_create', arguments: { filePath: roomFile, preset: 'empty_box' } },
    });
    assert.equal(createCall.result.isError, false);
    assert.ok(fs.existsSync(roomFile));

    const asciiCall = await sendRpc({
      jsonrpc: '2.0',
      id: 6,
      method: 'tools/call',
      params: { name: 'rained_room_ascii', arguments: { filePath: roomFile, playableOnly: true } },
    });
    assert.equal(asciiCall.result.isError, false);
    assert.ok(asciiCall.result.content[0].text.includes('MCP_A01'));

    const lintCall = await sendRpc({
      jsonrpc: '2.0',
      id: 7,
      method: 'tools/call',
      params: { name: 'rained_room_lint', arguments: { filePath: roomFile } },
    });
    assert.equal(lintCall.result.isError, false);
    assert.equal(lintCall.result.structuredContent.valid, true);

    const playtestCall = await sendRpc({
      jsonrpc: '2.0',
      id: 8,
      method: 'tools/call',
      params: { name: 'rained_room_playtest', arguments: { filePath: roomFile } },
    });
    assert.equal(playtestCall.result.isError, false);
    assert.equal(typeof playtestCall.result.structuredContent.score, 'number');
    assert.equal(playtestCall.result.structuredContent.grid, undefined);

    const wfProj = path.join(tmpDir, 'mcp-wf');
    fs.mkdirSync(wfProj, { recursive: true });
    const wfInitCall = await sendRpc({
      jsonrpc: '2.0',
      id: 9,
      method: 'tools/call',
      params: {
        name: 'rained_workflow_state',
        arguments: { projectDir: wfProj, action: 'init', modId: 'mcp.test', modType: 'region' },
      },
    });
    assert.equal(wfInitCall.result.isError, false);
    assert.equal(wfInitCall.result.structuredContent.initialized, true);

    const wfStatusCall = await sendRpc({
      jsonrpc: '2.0',
      id: 10,
      method: 'tools/call',
      params: { name: 'rained_workflow_state', arguments: { projectDir: wfProj, action: 'status' } },
    });
    assert.equal(wfStatusCall.result.isError, false);
    assert.equal(wfStatusCall.result.structuredContent.currentStage, '0_spec');
    assert.equal(wfStatusCall.result.structuredContent.modType, 'region');
  } finally {
    child.stdin.end();
    child.kill();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('rained-mcp stdio server also supports Content-Length header framing', async () => {
  const child = spawn(process.execPath, [MCP_BIN], { stdio: ['pipe', 'pipe', 'pipe'] });
  try {
    const req = JSON.stringify({ jsonrpc: '2.0', id: 99, method: 'ping' });
    const frame = `Content-Length: ${Buffer.byteLength(req, 'utf8')}\r\n\r\n${req}`;

    const out = await new Promise((resolve, reject) => {
      let acc = '';
      const timer = setTimeout(() => reject(new Error('Timeout waiting for Content-Length response')), 5000);
      child.stdout.on('data', (c) => {
        acc += c.toString('utf8');
        if (acc.includes('\r\n\r\n') && acc.includes('"id":99')) {
          clearTimeout(timer);
          resolve(acc);
        }
      });
      child.stdin.write(frame);
    });

    assert.ok(out.startsWith('Content-Length: '));
    const body = JSON.parse(out.split('\r\n\r\n')[1]);
    assert.equal(body.id, 99);
    assert.deepEqual(body.result, {});
  } finally {
    child.stdin.end();
    child.kill();
  }
});
