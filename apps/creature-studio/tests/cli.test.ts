/**
 * End-to-end Vitest suite for `bin/creature-studio-cli.js`.
 * Executes the real CLI script in `--headless` mode (and ephemeral `--url` live mode)
 * strictly against isolated OS temp directories — never touching `apps/creature-studio/data`
 * or `Rain World/`.
 */

import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import zlib from 'node:zlib';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../server/index.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const APP_ROOT = path.resolve(__dirname, '..');
const CLI_PATH = path.join(APP_ROOT, 'bin', 'creature-studio-cli.js');
const REAL_RAIN_WORLD_DIR = path.resolve(APP_ROOT, '..', '..', 'Rain World');

function makeValidPngBuffer(
  width: number,
  height: number,
  pixelAt?: (x: number, y: number) => [number, number, number, number],
): Buffer {
  const sig = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const crcTable = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = (c & 1) ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    crcTable[n] = c >>> 0;
  }
  const crc32 = (buf: Buffer) => {
    let c = 0xffffffff;
    for (let i = 0; i < buf.length; i++) c = crcTable[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  };
  const chunk = (type: string, data: Buffer) => {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length, 0);
    const typeBuf = Buffer.from(type, 'ascii');
    const crcBuf = Buffer.alloc(4);
    crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
    return Buffer.concat([len, typeBuf, data, crcBuf]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  const raw = Buffer.alloc(height * (1 + width * 4), 0xff);
  for (let y = 0; y < height; y++) {
    const rowOff = y * (1 + width * 4);
    raw[rowOff] = 0;
    if (pixelAt) {
      for (let x = 0; x < width; x++) {
        const [r, g, b, a] = pixelAt(x, y);
        const p = rowOff + 1 + x * 4;
        raw[p] = r;
        raw[p + 1] = g;
        raw[p + 2] = b;
        raw[p + 3] = a;
      }
    }
  }
  const idat = zlib.deflateSync(raw);
  return Buffer.concat([sig, chunk('IHDR', ihdr), chunk('IDAT', idat), chunk('IEND', Buffer.alloc(0))]);
}

interface CliTempEnv {
  tmpRoot: string;
  dataDir: string;
  workspaceModsDir: string;
  deployRootDir: string;
  gameDir: string;
  envVars: NodeJS.ProcessEnv;
}

function createCliTempEnv(): CliTempEnv {
  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'rw-creature-studio-cli-test-'));
  const dataDir = path.join(tmpRoot, 'data');
  const workspaceModsDir = path.join(tmpRoot, 'workspace-mods');
  const deployRootDir = path.join(tmpRoot, 'deploy-mods');
  const gameDir = path.join(tmpRoot, 'mock-rain-world');

  const palettesDir = path.join(gameDir, 'RainWorld_Data', 'StreamingAssets', 'palettes');
  const levelsDir = path.join(gameDir, 'RainWorld_Data', 'StreamingAssets', 'levels');
  fs.mkdirSync(path.join(gameDir, 'BepInEx'), { recursive: true });
  fs.mkdirSync(palettesDir, { recursive: true });
  fs.mkdirSync(levelsDir, { recursive: true });
  fs.mkdirSync(deployRootDir, { recursive: true });

  // Seed mock Rain World palette + room + logs
  const pal10 = makeValidPngBuffer(32, 16, (x, y) => {
    if (y === 0 && x === 0) return [0x16, 0x14, 0x21, 255];
    if (y === 0 && x === 2) return [0x04, 0x03, 0x06, 255];
    return [0x33, 0x44, 0x55, 255];
  });
  fs.writeFileSync(path.join(palettesDir, 'palette10.png'), pal10);
  fs.writeFileSync(path.join(palettesDir, 'palette-1.png'), pal10);
  fs.writeFileSync(path.join(levelsDir, 'platforms_1.png'), makeValidPngBuffer(64, 32));
  fs.writeFileSync(
    path.join(gameDir, 'BepInEx', 'LogOutput.log'),
    [
      '[Info   :   BepInEx] Ready',
      '[Error  : cli.gloom_strider] NullReferenceException: simulated CLI test',
    ].join('\n'),
    'utf8',
  );

  const envVars: NodeJS.ProcessEnv = {
    ...process.env,
    CREATURE_STUDIO_DATA_DIR: dataDir,
    CREATURE_STUDIO_WORKSPACE_MODS_DIR: workspaceModsDir,
    CREATURE_STUDIO_DEPLOY_ROOT_DIR: deployRootDir,
    CREATURE_STUDIO_GAME_DIR: gameDir,
  };

  return { tmpRoot, dataDir, workspaceModsDir, deployRootDir, gameDir, envVars };
}

function runCliProc(
  args: string[],
  envVars: NodeJS.ProcessEnv,
  stdin?: string,
): { status: number; stdout: string; stderr: string } {
  const res = spawnSync(process.execPath, [CLI_PATH, ...args], {
    cwd: APP_ROOT,
    env: envVars,
    encoding: 'utf8',
    input: stdin,
    timeout: 60_000,
    windowsHide: true,
  });
  return {
    status: res.status ?? 1,
    stdout: res.stdout ?? '',
    stderr: res.stderr ?? '',
  };
}

function runCliProcAsync(
  args: string[],
  envVars: NodeJS.ProcessEnv,
): Promise<{ status: number; stdout: string; stderr: string }> {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, [CLI_PATH, ...args], {
      cwd: APP_ROOT,
      env: envVars,
      windowsHide: true,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let stdout = '';
    let stderr = '';
    child.stdout?.on('data', (c: Buffer) => {
      stdout += c.toString('utf8');
    });
    child.stderr?.on('data', (c: Buffer) => {
      stderr += c.toString('utf8');
    });
    child.on('close', (code) => {
      resolve({ status: code ?? 1, stdout, stderr });
    });
  });
}

describe('Rain World Creature Studio Dual-Mode CLI (bin/creature-studio-cli.js)', () => {
  let env: CliTempEnv;

  beforeEach(() => {
    env = createCliTempEnv();
  });

  afterEach(() => {
    fs.rmSync(env.tmpRoot, { recursive: true, force: true });
  });

  it('prints help listing all 19 subcommands and exits 0', () => {
    const res = runCliProc(['--help'], env.envVars);
    expect(res.status).toBe(0);
    for (const cmd of [
      'status', 'list', 'inspect', 'create', 'duplicate', 'delete', 'patch',
      'anatomy', 'relations', 'sprite', 'sfx', 'ppu', 'lock', 'generate', 'build', 'deploy', 'logs', 'uat', 'assets',
    ]) {
      expect(res.stdout).toContain(cmd);
    }
  });

  it('runs status, list, inspect, assets, and logs cleanly in --headless mode', () => {
    const statusRes = runCliProc(['status', '--headless', '--json'], env.envVars);
    expect(statusRes.status).toBe(0);
    const status = JSON.parse(statusRes.stdout);
    expect(status.mode).toBe('headless');
    expect(status.paletteCount).toBe(2);
    expect(status.previewRoomCount).toBe(1);
    expect(status.projectCount).toBe(3);

    const statusCompact = runCliProc(['status', '--headless', '--compact'], env.envVars);
    expect(statusCompact.status).toBe(0);
    expect(statusCompact.stdout).toContain('mode=headless');
    expect(statusCompact.stdout).toContain('palettes=2');

    const listRes = runCliProc(['list', '--headless', '--json'], env.envVars);
    expect(listRes.status).toBe(0);
    const list = JSON.parse(listRes.stdout);
    expect(list.count).toBe(3);

    const inspectRes = runCliProc(
      ['inspect', 'aether-moth-critob', '--section', 'anatomy', '--headless', '--json'],
      env.envVars,
    );
    expect(inspectRes.status).toBe(0);
    const inspected = JSON.parse(inspectRes.stdout);
    expect(inspected.meta.id).toBe('aether-moth-critob');
    expect(inspected.anatomy.bodyChunks.length).toBeGreaterThanOrEqual(3);
    expect(inspected.stats).toBeUndefined();

    const palRes = runCliProc(['assets', 'palettes', '--headless', '--json'], env.envVars);
    expect(palRes.status).toBe(0);
    expect(JSON.parse(palRes.stdout).palettes.map((p: { index: number }) => p.index)).toEqual([-1, 10]);

    const roomsRes = runCliProc(['assets', 'rooms', '--headless', '--json'], env.envVars);
    expect(roomsRes.status).toBe(0);
    expect(JSON.parse(roomsRes.stdout).rooms[0].id).toBe('platforms');

    const logsRes = runCliProc(
      ['logs', '--mod-id', 'cli.gloom_strider', '--errors-only', '--tail', '10', '--headless', '--json'],
      env.envVars,
    );
    expect(logsRes.status).toBe(0);
    const logs = JSON.parse(logsRes.stdout);
    expect(logs.hasErrors).toBe(true);
    expect(logs.errors.length).toBeGreaterThanOrEqual(1);
  });

  it('supports create, duplicate, patch (--set/--file/--stdin), and guarded delete (--yes)', () => {
    const createRes = runCliProc(
      [
        'create',
        '--name', 'Gloom Strider',
        '--tier', 'fisobs-creature',
        '--mod-id', 'cli.gloom_strider',
        '--base', 'WhiteLizard',
        '--author', 'CLI Bot',
        '--desc', 'CLI integration test creature',
        '--headless', '--json',
      ],
      env.envVars,
    );
    expect(createRes.status).toBe(0);
    const created = JSON.parse(createRes.stdout);
    expect(created.id).toBe('gloom-strider');
    expect(created.project.fisobsCreature.ancestorTemplate).toBe('WhiteLizard');

    // Patch via repeatable --set
    const patchSet = runCliProc(
      [
        'patch', created.id,
        '--set', 'version=1.3.0',
        '--set', 'fisobsCreature.creatureFormula.visualRadius=1250',
        '--set', 'fisobsCreature.aiConfig.watcherRippleCompat=false',
        '--headless', '--json',
      ],
      env.envVars,
    );
    expect(patchSet.status).toBe(0);

    // Patch via --file
    const patchFile = path.join(env.tmpRoot, 'patch.json');
    fs.writeFileSync(
      patchFile,
      JSON.stringify({ fisobsCreature: { sandboxUnlock: { killScore: 19 } } }),
      'utf8',
    );
    expect(
      runCliProc(['patch', created.id, '--file', patchFile, '--headless', '--json'], env.envVars).status,
    ).toBe(0);

    // Patch via --stdin
    expect(
      runCliProc(
        ['patch', created.id, '--stdin', '--headless', '--json'],
        env.envVars,
        JSON.stringify({ author: 'Stdin Author' }),
      ).status,
    ).toBe(0);

    const inspectAfter = JSON.parse(
      runCliProc(['inspect', created.id, '--headless', '--json'], env.envVars).stdout,
    );
    expect(inspectAfter.meta.version).toBe('1.3.0');
    expect(inspectAfter.meta.author).toBe('Stdin Author');
    expect(inspectAfter.stats.creatureFormula.visualRadius).toBe(1250);
    expect(inspectAfter.ai.watcherRippleCompat).toBe(false);
    expect(inspectAfter.sandbox.killScore).toBe(19);

    // Duplicate with rename
    const dupRes = runCliProc(
      [
        'duplicate', created.id,
        '--name', 'Gloom Clone',
        '--mod-id', 'cli.gloom_clone',
        '--headless', '--json',
      ],
      env.envVars,
    );
    expect(dupRes.status).toBe(0);
    const dup = JSON.parse(dupRes.stdout);
    expect(dup.name).toBe('Gloom Clone');
    expect(dup.modId).toBe('cli.gloom_clone');

    // Delete without --yes must fail with exit code 2
    const denied = runCliProc(['delete', dup.id, '--headless'], env.envVars);
    expect(denied.status).toBe(2);
    expect(denied.stderr).toMatch(/--yes/);

    // Delete with --yes succeeds
    const deleted = runCliProc(['delete', dup.id, '--yes', '--headless', '--json'], env.envVars);
    expect(deleted.status).toBe(0);
  });

  it('supports anatomy sculpting, relations matrix/presets, sprite upload & gen-icon, and UAT updates', () => {
    const id = 'aether-moth-critob';

    // Anatomy mutations (including negative coordinates/angles!)
    expect(
      runCliProc(
        [
          'anatomy', id, 'add-chunk',
          '--id', 'crest-core',
          '--label', 'Crest Core',
          '--x', '48', '--y', '-12', '--radius', '9', '--mass', '0.4', '--role', 'core',
          '--headless', '--json',
        ],
        env.envVars,
      ).status,
    ).toBe(0);

    expect(
      runCliProc(
        ['anatomy', id, 'update-chunk', '--id', 'crest-core', '--radius', '11', '--headless', '--json'],
        env.envVars,
      ).status,
    ).toBe(0);

    expect(
      runCliProc(
        ['anatomy', id, 'add-link', '--from', 'crest-core', '--to', 'head', '--type', 'Pull', '--headless', '--json'],
        env.envVars,
      ).status,
    ).toBe(0);

    expect(
      runCliProc(
        [
          'anatomy', id, 'add-appendage',
          '--id', 'test-horns', '--type', 'horn', '--anchor', 'head',
          '--segments', '3', '--length', '24', '--width', '6', '--angle', '-135', '--symmetrical', 'true',
          '--headless', '--json',
        ],
        env.envVars,
      ).status,
    ).toBe(0);

    expect(
      runCliProc(
        [
          'anatomy', id, 'set-palette',
          '--body', '#121826', '--accent', '#22e5d0', '--eye', '#ffb703', '--effect', '#a855f7',
          '--pattern', 'bioluminescent', '--room-palette', '10',
          '--headless', '--json',
        ],
        env.envVars,
      ).status,
    ).toBe(0);

    expect(
      runCliProc(['anatomy', id, 'remove-link', '--from', 'crest-core', '--to', 'head', '--headless', '--json'], env.envVars).status,
    ).toBe(0);
    expect(
      runCliProc(['anatomy', id, 'remove-appendage', '--id', 'test-horns', '--headless', '--json'], env.envVars).status,
    ).toBe(0);
    expect(
      runCliProc(['anatomy', id, 'remove-chunk', '--id', 'crest-core', '--headless', '--json'], env.envVars).status,
    ).toBe(0);

    // Relations set, list, remove, preset
    expect(
      runCliProc(
        ['relations', id, 'set', '--dir', 'outgoing', '--target', 'Barnacle', '--type', 'Antagonizes', '--intensity', '0.65', '--headless', '--json'],
        env.envVars,
      ).status,
    ).toBe(0);

    const relList = JSON.parse(
      runCliProc(['relations', id, 'list', '--dir', 'outgoing', '--headless', '--json'], env.envVars).stdout,
    );
    expect(relList.outgoing.some((r: { target: string }) => r.target === 'Barnacle')).toBe(true);

    expect(
      runCliProc(
        ['relations', id, 'remove', '--dir', 'outgoing', '--target', 'Barnacle', '--headless', '--json'],
        env.envVars,
      ).status,
    ).toBe(0);

    const presetRes = JSON.parse(
      runCliProc(
        ['relations', id, 'preset', '--name', 'apex-predator', '--replace', '--headless', '--json'],
        env.envVars,
      ).stdout,
    );
    expect(presetRes.outgoingCount).toBe(5);
    expect(presetRes.incomingCount).toBe(4);

    // Sprite gen-icon & upload
    const genIcon = runCliProc(
      ['sprite', id, 'gen-icon', '--size', '32', '--name', 'icon_AetherMoth.png', '--headless', '--json'],
      env.envVars,
    );
    expect(genIcon.status).toBe(0);
    const iconData = JSON.parse(genIcon.stdout);
    expect(iconData.width).toBe(32);
    expect(iconData.height).toBe(32);

    const atlasPng = path.join(env.tmpRoot, 'custom-atlas.png');
    fs.writeFileSync(atlasPng, makeValidPngBuffer(24, 24));
    const upRes = runCliProc(
      [
        'sprite', id, 'upload',
        '--slot', 'bodyAtlas',
        '--file', atlasPng,
        '--element', 'atlases/AetherCrest',
        '--headless', '--json',
      ],
      env.envVars,
    );
    expect(upRes.status).toBe(0);
    expect(JSON.parse(upRes.stdout).width).toBe(24);

    const spList = JSON.parse(
      runCliProc(['sprite', id, 'list', '--headless', '--json'], env.envVars).stdout,
    );
    expect(spList.sandboxIcon.fileName).toBe('icon_AetherMoth.png');
    expect(spList.bodyAtlas.enabled).toBe(true);

    // UAT show -> set -> reset
    const uatSet = runCliProc(
      ['uat', id, 'set', '--item', 'build-clean', '--status', 'pass', '--note', '0 errors', '--headless', '--json'],
      env.envVars,
    );
    expect(uatSet.status).toBe(0);
    expect(JSON.parse(uatSet.stdout).updatedItem.status).toBe('pass');

    const uatSkip = runCliProc(
      ['uat', id, 'set', '--item', 'remix-enable', '--status', 'skip', '--headless', '--json'],
      env.envVars,
    );
    expect(uatSkip.status).toBe(0);
    expect(JSON.parse(uatSkip.stdout).updatedItem.status).toBe('skipped');

    const uatReset = runCliProc(['uat', id, 'reset', '--headless', '--json'], env.envVars);
    expect(uatReset.status).toBe(0);
    const uatShow = JSON.parse(
      runCliProc(['uat', id, 'show', '--headless', '--json'], env.envVars).stdout,
    );
    expect(uatShow.summary.pass).toBe(0);
  });

  it('supports generate (--list-files/--file/--save-source), guarded deploy (--yes), live --url mode, and real build', async () => {
    const id = 'gilded-stalker-cwt';

    const listFiles = runCliProc(['generate', id, '--list-files', '--headless'], env.envVars);
    expect(listFiles.status).toBe(0);
    expect(listFiles.stdout).toContain('mod/modinfo.json');
    expect(listFiles.stdout).toContain('src/Plugin.cs');

    const singleFile = runCliProc(['generate', id, '--file', 'mod/modinfo.json', '--headless'], env.envVars);
    expect(singleFile.status).toBe(0);
    expect(JSON.parse(singleFile.stdout).id).toBe('studio.gilded_stalker');

    const genSave = runCliProc(['generate', id, '--save-source', '--headless', '--json'], env.envVars);
    expect(genSave.status).toBe(0);
    const savedGen = JSON.parse(genSave.stdout);
    expect(fs.existsSync(path.join(savedGen.sourceDir, 'mod', 'modinfo.json'))).toBe(true);

    // Deploy without --yes must fail with exit code 2
    const deniedDeploy = runCliProc(['deploy', id, '--headless'], env.envVars);
    expect(deniedDeploy.status).toBe(2);
    expect(deniedDeploy.stderr).toMatch(/--yes/);

    // Place a mock built DLL in isolated temp workspaceModsDir and deploy to isolated temp deployRootDir
    const modPluginsDir = path.join(savedGen.sourceDir, 'mod', 'plugins');
    fs.mkdirSync(modPluginsDir, { recursive: true });
    fs.writeFileSync(path.join(modPluginsDir, 'GildedStalkerMod.dll'), Buffer.from('MZ-TEST'));

    const deployedRes = runCliProc(['deploy', id, '--yes', '--headless', '--json'], env.envVars);
    expect(deployedRes.status).toBe(0);
    const deployed = JSON.parse(deployedRes.stdout);
    expect(deployed.ok).toBe(true);
    expect(fs.existsSync(path.join(env.deployRootDir, 'studio.gilded_stalker', 'plugins', 'GildedStalkerMod.dll'))).toBe(true);

    // Live-mode probe against an isolated ephemeral Express server via --url
    const app = createApp({
      dataDir: env.dataDir,
      workspaceModsDir: env.workspaceModsDir,
      deployRootDir: env.deployRootDir,
      gameDir: env.gameDir,
    });
    const server = http.createServer(app);
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
    const addr = server.address();
    const port = typeof addr === 'object' && addr ? addr.port : 0;
    try {
      const liveStatus = await runCliProcAsync(
        ['status', '--url', `http://127.0.0.1:${port}`, '--json'],
        env.envVars,
      );
      expect(liveStatus.status).toBe(0);
      expect(JSON.parse(liveStatus.stdout).mode).toBe('live');
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }

    // Real dotnet build check (strictly reading workspace Rain World DLLs, writing ONLY to temp dirs)
    if (fs.existsSync(path.join(REAL_RAIN_WORLD_DIR, 'BepInEx', 'utils', 'PUBLIC-Assembly-CSharp.dll'))) {
      const buildRes = runCliProc(['build', id, '--headless', '--json'], {
        ...env.envVars,
        CREATURE_STUDIO_GAME_DIR: REAL_RAIN_WORLD_DIR,
      });
      expect(buildRes.status).toBe(0);
      const built = JSON.parse(buildRes.stdout);
      expect(built.ok).toBe(true);
      expect(built.outputDllPath).toBeTruthy();
      expect(fs.existsSync(built.outputDllPath)).toBe(true);
    }
  }, 60_000);

  it('supports lock --on/--off, displays [LOCKED] tags in status/list, and protects bespoke C#', () => {
    const id = 'aether-moth-critob';

    // Usage errors when neither or both --on/--off are passed
    expect(runCliProc(['lock', id, '--headless'], env.envVars).status).toBe(2);
    expect(runCliProc(['lock', id, '--on', '--off', '--headless'], env.envVars).status).toBe(2);

    // Enable lock
    const lockOn = runCliProc(['lock', id, '--on', '--headless', '--json'], env.envVars);
    expect(lockOn.status).toBe(0);
    const lockOnJson = JSON.parse(lockOn.stdout);
    expect(lockOnJson.customSourceLock).toBe(true);
    expect(lockOnJson.sourceMode).toBe('custom-locked');

    // status & list show [LOCKED] tag
    const statusCompact = runCliProc(['status', '--headless', '--compact'], env.envVars);
    expect(statusCompact.status).toBe(0);
    expect(statusCompact.stdout).toContain(`${id}(fisobs-creature)[LOCKED]`);

    const listCompact = runCliProc(['list', '--headless', '--compact'], env.envVars);
    expect(listCompact.status).toBe(0);
    expect(listCompact.stdout).toContain('fisobs-creature[LOCKED]');

    // Seed bespoke source on disk and verify generate --save-source preserves sentinel
    const bespokeDir = path.join(env.workspaceModsDir, 'studio.aether_moth');
    fs.mkdirSync(path.join(bespokeDir, 'src'), { recursive: true });
    fs.mkdirSync(path.join(bespokeDir, 'mod'), { recursive: true });
    fs.writeFileSync(path.join(bespokeDir, 'BespokeCli.csproj'), '<Project Sdk="Microsoft.NET.Sdk" />', 'utf8');
    fs.writeFileSync(
      path.join(bespokeDir, 'src', 'Plugin.cs'),
      '// CLI_LOCK_SENTINEL_PRESERVED\nclass Plugin {}\n',
      'utf8',
    );
    fs.writeFileSync(path.join(bespokeDir, 'mod', 'modinfo.json'), '{"id":"studio.aether_moth"}', 'utf8');

    const genLocked = runCliProc(['generate', id, '--save-source', '--headless', '--json'], env.envVars);
    expect(genLocked.status).toBe(0);
    const genLockedJson = JSON.parse(genLocked.stdout);
    expect(genLockedJson.sourceMode).toBe('custom-locked');
    expect(genLockedJson.skippedOverwrite).toBe(true);
    expect(fs.readFileSync(path.join(bespokeDir, 'src', 'Plugin.cs'), 'utf8')).toContain(
      'CLI_LOCK_SENTINEL_PRESERVED',
    );

    // Disable lock
    const lockOff = runCliProc(['lock', id, '--off', '--headless', '--json'], env.envVars);
    expect(lockOff.status).toBe(0);
    expect(JSON.parse(lockOff.stdout).customSourceLock).toBe(false);

    const statusUnlocked = runCliProc(['status', '--headless', '--compact'], env.envVars);
    expect(statusUnlocked.status).toBe(0);
    expect(statusUnlocked.stdout).not.toContain(`${id}(fisobs-creature)[LOCKED]`);
  });

  it('supports ppu audit (--compact/--json) and --normalize via CLI', () => {
    const id = 'aether-moth-critob';

    // Create a synthetic chunky 2x2 40x40 PNG on disk and upload it
    const chunkyPngPath = path.join(env.tmpRoot, 'ChunkyCli.png');
    const crispAt = (x: number, y: number): [number, number, number, number] => {
      const dist = Math.hypot(x - 10, y - 10);
      if (dist > 8.2) return [0, 0, 0, 0];
      if (dist > 7.0) return [18, 17, 21, 255];
      if (x === 13 && y === 8) return [201, 100, 44, 255];
      if ((x + y) % 3 === 0 && dist > 4.5) return [156, 148, 130, 255];
      return [228, 222, 203, 255];
    };
    fs.writeFileSync(
      chunkyPngPath,
      makeValidPngBuffer(40, 40, (x, y) => crispAt(Math.floor(x / 2), Math.floor(y / 2))),
    );

    const up = runCliProc(
      ['sprite', id, 'upload', '--slot', 'bodyAtlas', '--file', chunkyPngPath, '--element', 'atlases/ChunkyCli', '--headless', '--json'],
      env.envVars,
    );
    expect(up.status).toBe(0);

    // Compact PPU audit reports mismatch
    const auditCompact = runCliProc(['ppu', id, '--headless', '--compact'], env.envVars);
    expect(auditCompact.status).toBe(0);
    expect(auditCompact.stdout).toContain('status=mismatch');
    expect(auditCompact.stdout).toContain('target=20px/tile');
    expect(auditCompact.stdout).toContain('ChunkyCli.png:40x40[mismatch');

    // Normalize via CLI fixes it back to 20x20 ok
    const normRes = runCliProc(['ppu', id, '--normalize', '--headless', '--json'], env.envVars);
    expect(normRes.status).toBe(0);
    const normJson = JSON.parse(normRes.stdout);
    expect(normJson.ok).toBe(true);
    expect(normJson.normalizedFiles).toContain('ChunkyCli.png');
    expect(normJson.audit.overallStatus).toBe('ok');

    const auditAfter = runCliProc(['ppu', id, '--headless', '--compact'], env.envVars);
    expect(auditAfter.status).toBe(0);
    expect(auditAfter.stdout).toContain('status=ok');
    expect(auditAfter.stdout).toContain('ChunkyCli.png:20x20[ok');
  });

  it('supports sfx synth, list, set, and upload via CLI', () => {
    const id = 'aether-moth-critob';

    // 1. Synthesize all 7 slots with reptilian preset
    const synthRes = runCliProc(
      ['sfx', id, 'synth', '--preset', 'reptilian', '--variants', '2', '--seed', '77', '--headless', '--json'],
      env.envVars,
    );
    expect(synthRes.status).toBe(0);
    const synthJson = JSON.parse(synthRes.stdout);
    expect(synthJson.ok).toBe(true);
    expect(synthJson.generatedFiles).toHaveLength(7);
    expect(synthJson.soundsTxtPreview).toContain('[ADD]');
    expect(synthJson.soundsTxtPreview).toContain('/dopplerFac=');

    // 2. List compact shows enabled=true and custom slots
    const listRes = runCliProc(['sfx', id, 'list', '--headless', '--compact'], env.envVars);
    expect(listRes.status).toBe(0);
    expect(listRes.stdout).toContain('enabled=true');
    expect(listRes.stdout).toContain('bite=custom:');

    // 3. Tune a slot via sfx set
    const setRes = runCliProc(
      ['sfx', id, 'set', '--slot', 'hiss', '--mode', 'custom', '--sound-id', 'Cli_Hiss', '--vol', '0.92', '--pitch', '1.05', '--doppler', '0.25', '--headless', '--json'],
      env.envVars,
    );
    expect(setRes.status).toBe(0);
    const setJson = JSON.parse(setRes.stdout);
    expect(setJson.config.customSoundId).toBe('Cli_Hiss');
    expect(setJson.config.volume).toBe(0.92);

    // 4. Upload a real WAV file from the synthesized directory to 'bite'
    const firstWav = path.join(env.dataDir, 'projects', id, 'sfx', synthJson.generatedFiles[0].fileName);
    const upRes = runCliProc(
      ['sfx', id, 'upload', '--slot', 'bite', '--file', firstWav, '--name', 'cli-bite.wav', '--sound-id', 'Cli_Snap', '--headless', '--json'],
      env.envVars,
    );
    expect(upRes.status).toBe(0);
    const upJson = JSON.parse(upRes.stdout);
    expect(upJson.ok).toBe(true);
    expect(upJson.soundId).toBe('Cli_Snap');
    expect(upJson.fileName).toBe('cli-bite.wav');
  });
});
