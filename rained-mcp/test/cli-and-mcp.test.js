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

    // tools/list
    const listRes = await sendRpc({ jsonrpc: '2.0', id: 3, method: 'tools/list' });
    assert.ok(listRes.result.tools.length >= 18);
    assert.ok(listRes.result.tools.some((t) => t.name === 'rained_room_create'));
    assert.ok(listRes.result.tools.some((t) => t.name === 'rained_room_render'));

    // tools/call: catalog search
    const catCall = await sendRpc({
      jsonrpc: '2.0',
      id: 4,
      method: 'tools/call',
      params: { name: 'rained_catalog_search', arguments: { kind: 'effects', query: 'slime' } },
    });
    assert.equal(catCall.result.isError, false);
    assert.ok(catCall.result.structuredContent.total >= 2);

    // tools/call: create + ascii + lint room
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
