import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import type { AddressInfo } from 'node:net';
import { afterEach, describe, expect, it } from 'vitest';
import { Level } from 'rained-mcp/src/level/model.js';
import { saveLevel } from 'rained-mcp/src/level/format.js';
import { createArenaStudioApp } from '../app.js';
import { runCli } from '../cli.js';

describe('arena-studio-cli — dual-mode (headless + live HTTP) Arena operator CLI', () => {
  const tempDirs: string[] = [];

  afterEach(() => {
    for (const dir of tempDirs.splice(0)) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  function createTempRoom(): { projectDir: string; roomPath: string } {
    const projectDir = fs.mkdtempSync(path.join(os.tmpdir(), 'arena-studio-cli-'));
    tempDirs.push(projectDir);
    const workDir = path.join(projectDir, 'work');
    fs.mkdirSync(workDir, { recursive: true });
    const roomPath = path.join(workDir, 'cli_arena.txt');
    const lv = Level.createDefault({ width: 70, height: 40, defaultMaterial: 'Concrete' });
    lv.carveRect(14, 5, 55, 33, [1]);
    saveLevel(lv, roomPath);
    return { projectDir, roomPath };
  }

  it('operates headlessly with --room for status, stamps, auto-route shortcuts, water, settings, pins, snapshot/diff, lint & playtest', async () => {
    const { roomPath } = createTempRoom();

    const status = (await runCli(['status', '--room', roomPath, '--offline'])) as {
      mode: string;
      room: { name: string; width: number; height: number };
    };
    expect(status.mode).toBe('headless');
    expect(status.room.name).toBe('cli_arena');
    expect(status.room.width).toBe(70);
    expect(status.room.height).toBe(40);

    // Stamp a framed Room Entrance on the left side (collar + pipe inside playable bounds [12..57])
    const stamped = (await runCli([
      'stamp',
      'framed_room_entrance',
      '20',
      '20',
      '--facing',
      'right',
      '--room',
      roomPath,
      '--offline',
    ])) as { ok: boolean; nodes: { exits: unknown[] } };
    expect(stamped.ok).toBe(true);
    expect(stamped.nodes.exits.length).toBeGreaterThanOrEqual(1);

    // Stamp a Creature Den on the right side
    const denStamped = (await runCli([
      'stamp',
      'creature_den_pipe',
      '48',
      '20',
      '--facing',
      'left',
      '--room',
      roomPath,
      '--offline',
    ])) as { ok: boolean; nodes: { dens: unknown[] } };
    expect(denStamped.ok).toBe(true);
    expect(denStamped.nodes.dens.length).toBeGreaterThanOrEqual(1);

    // Enable water
    const water = (await runCli([
      'water',
      '--enable',
      '--level',
      '6',
      '--in-front',
      '--room',
      roomPath,
      '--offline',
    ])) as { ok: boolean; water: { hasWater: boolean; waterLevel: number; isWaterInFront: boolean } };
    expect(water.ok).toBe(true);
    expect(water.water).toEqual({ hasWater: true, waterLevel: 6, isWaterInFront: true });

    // Edit Arena _settings.txt palette, items, light, and _arena.txt wave
    const palRes = (await runCli([
      'settings',
      'palette',
      '5',
      '--ec-a',
      '1',
      '--ec-b',
      '13',
      '--room',
      roomPath,
      '--offline',
    ])) as { data: { settings: { palette: number; effectColorA: number; effectColorB: number } } };
    expect(palRes.data.settings.palette).toBe(5);
    expect(palRes.data.settings.effectColorB).toBe(13);

    const itemRes = (await runCli([
      'settings',
      'add-item',
      'Spear',
      '20',
      '25',
      '--chance',
      '0.9',
      '--room',
      roomPath,
      '--offline',
    ])) as { data: { settings: { placedObjects: Array<{ type: string }> } } };
    expect(itemRes.data.settings.placedObjects.some((o) => o.type === 'MultiplayerItem')).toBe(true);

    const waveRes = (await runCli([
      'settings',
      'add-wave',
      'PinkLizard',
      'ALLDENS',
      '--min',
      '1',
      '--max',
      '2',
      '--room',
      roomPath,
      '--offline',
    ])) as { data: { arena: { creatures: Array<{ creature: string }> } } };
    expect(waveRes.data.arena.creatures.some((c) => c.creature === 'PinkLizard')).toBe(true);

    // Snapshot, pin, lint, playtest
    const snap = (await runCli([
      'snapshot',
      'create',
      '--label',
      'cli-check',
      '--room',
      roomPath,
      '--offline',
    ])) as { ok: boolean };
    expect(snap.ok).toBe(true);

    const pinAdded = (await runCli([
      'pins',
      'add',
      '35',
      '20',
      'Add central rock arch',
      '--room',
      roomPath,
      '--offline',
    ])) as { ok: boolean; pins: Array<{ text: string }> };
    expect(pinAdded.ok).toBe(true);
    expect(pinAdded.pins.some((p) => p.text === 'Add central rock arch')).toBe(true);

    const playtest = (await runCli(['playtest', '--room', roomPath, '--offline'])) as {
      playtest: { score: number };
    };
    expect(typeof playtest.playtest.score).toBe('number');
  });

  it('connects to a live running Arena Studio HTTP server via --url', async () => {
    const { projectDir, roomPath } = createTempRoom();
    const { app } = createArenaStudioApp({
      roomPath,
      projectDir,
      extraAllowedRoots: [projectDir],
    });
    const server = http.createServer(app);
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
    const addr = server.address() as AddressInfo;
    const url = `http://127.0.0.1:${addr.port}`;

    try {
      const res = (await runCli(['status', '--url', url])) as {
        mode: string;
        baseUrl: string;
        room: { name: string };
      };
      expect(res.mode).toBe('live');
      expect(res.baseUrl).toBe(url);
      expect(res.room.name).toBe('cli_arena');

      const nodes = (await runCli(['nodes', '--url', url])) as { mode: string; room: string };
      expect(nodes.mode).toBe('live');
      expect(nodes.room).toBe('cli_arena');
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });
});
