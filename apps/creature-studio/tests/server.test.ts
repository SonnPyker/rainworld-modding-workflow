/**
 * Comprehensive Vitest + Supertest integration suite for Rain World Creature Studio server.
 * All tests run strictly inside isolated OS temp directories (never touching real `Rain World/`).
 */

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  API_ROUTES,
  PROTECTED_DEPLOY_MOD_IDS,
  PROTECTED_VANILLA_MOD_IDS,
  RAIN_WORLD_PPU,
} from '../shared/constants.js';
import type { CreatureProject, GenerateResponse } from '../shared/types.js';
import { createApp } from '../server/index.js';
import type { CodegenFn } from '../server/services/codegenBridge.js';
import { parseMsBuildDiagnostics } from '../server/services/dotnetBuild.js';
import { detectArtPixelSize } from '../server/services/ppuGuard.js';
import { assertLoopbackHost } from '../server/services/security.js';

/** Generates a genuine RGBA PNG buffer of the given width x height for testing. */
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
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  const raw = Buffer.alloc(height * (1 + width * 4), 0xff);
  for (let y = 0; y < height; y++) {
    const rowOff = y * (1 + width * 4);
    raw[rowOff] = 0; // filter None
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

const VALID_16X16_PNG_BUFFER = makeValidPngBuffer(16, 16);
const VALID_PNG_DATA_URL = `data:image/png;base64,${VALID_16X16_PNG_BUFFER.toString('base64')}`;

/** Deterministic stub codegen used for fast isolated server unit tests. */
const mockCodegen: CodegenFn = (project: CreatureProject): GenerateResponse => ({
  projectId: project.id,
  tier: project.tier,
  namespace: project.namespace,
  spawnerSnippet: `// Spawner snippet for ${project.name}\nCREATURES\nSU_A04 : 4-PinkLizard\nEND CREATURES\n`,
  generatedAt: '2026-12-07T00:00:00.000Z',
  warnings: [],
  files: [
    {
      path: `${project.namespace}.csproj`,
      language: 'xml',
      content: `<Project Sdk="Microsoft.NET.Sdk"><PropertyGroup><TargetFramework>net48</TargetFramework></PropertyGroup></Project>\n`,
      warnings: [],
    },
    {
      path: 'mod/modinfo.json',
      language: 'json',
      content: JSON.stringify(
        {
          id: project.modId,
          name: project.name,
          version: project.version,
          target_game_version: `v${project.targetGameVersion}`,
          authors: project.author,
          description: project.description,
          requirements: project.requirements,
        },
        null,
        2,
      ),
      warnings: [],
    },
    {
      path: 'src/Plugin.cs',
      language: 'csharp',
      content: `namespace ${project.namespace} { public class Plugin {} }\n`,
      warnings: [],
    },
    {
      path: 'world_XX_spawner_snippet.txt',
      language: 'text',
      content: `CREATURES\nSU_A04 : 4-PinkLizard\nEND CREATURES\n`,
      warnings: [],
    },
  ],
});

interface TestEnv {
  tmpRoot: string;
  dataDir: string;
  workspaceModsDir: string;
  deployRootDir: string;
  gameDir: string;
}

function createTempEnv(): TestEnv {
  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'rw-creature-studio-server-test-'));
  const dataDir = path.join(tmpRoot, 'data');
  const workspaceModsDir = path.join(tmpRoot, 'workspace-mods');
  const deployRootDir = path.join(tmpRoot, 'deploy-mods');
  const gameDir = path.join(tmpRoot, 'mock-rain-world');

  fs.mkdirSync(path.join(gameDir, 'BepInEx'), { recursive: true });
  fs.mkdirSync(path.join(gameDir, 'RainWorld_Data', 'StreamingAssets', 'palettes'), {
    recursive: true,
  });
  fs.mkdirSync(deployRootDir, { recursive: true });

  return { tmpRoot, dataDir, workspaceModsDir, deployRootDir, gameDir };
}

describe('Rain World Creature Studio Backend API', () => {
  let env: TestEnv;

  beforeEach(() => {
    env = createTempEnv();
  });

  afterEach(() => {
    fs.rmSync(env.tmpRoot, { recursive: true, force: true });
  });

  it('enforces strict loopback host binding (127.0.0.1 only)', () => {
    expect(assertLoopbackHost('127.0.0.1')).toBe('127.0.0.1');
    expect(assertLoopbackHost('localhost')).toBe('127.0.0.1');
    expect(() => assertLoopbackHost('0.0.0.0')).toThrow(/loopback/i);
    expect(() => assertLoopbackHost('192.168.1.5')).toThrow(/loopback/i);
  });

  it('GET /api/env returns workspace, DLL statuses, and port config', async () => {
    fs.writeFileSync(
      path.join(env.gameDir, 'RainWorld_Data', 'StreamingAssets', 'palettes', 'palette-1.png'),
      VALID_16X16_PNG_BUFFER,
    );
    fs.writeFileSync(
      path.join(env.gameDir, 'RainWorld_Data', 'StreamingAssets', 'palettes', 'palette0.png'),
      VALID_16X16_PNG_BUFFER,
    );

    const app = createApp({
      dataDir: env.dataDir,
      workspaceModsDir: env.workspaceModsDir,
      deployRootDir: env.deployRootDir,
      gameDir: env.gameDir,
      codegen: mockCodegen,
    });

    const res = await request(app).get(API_ROUTES.ENV).expect(200);
    expect(res.body.ok).toBe(true);
    expect(res.body.targetGameVersion).toBe('1.11.8');
    expect(res.body.serverPort).toBe(4176);
    expect(res.body.clientPort).toBe(5175);
    expect(res.body.paletteCount).toBe(2);
    expect(Array.isArray(res.body.dlls)).toBe(true);
    expect(res.body.dlls.some((d: { name: string }) => d.name === 'Fisobs.dll')).toBe(true);
  });

  it('seeds 3 starter blueprints and supports full Project CRUD + duplicate + Zod validation', async () => {
    const app = createApp({
      dataDir: env.dataDir,
      workspaceModsDir: env.workspaceModsDir,
      deployRootDir: env.deployRootDir,
      gameDir: env.gameDir,
      codegen: mockCodegen,
    });

    // Seeded 3 starter blueprints
    const listRes = await request(app).get(API_ROUTES.PROJECTS).expect(200);
    expect(listRes.body).toHaveLength(3);
    const tiers = new Set(listRes.body.map((p: { tier: string }) => p.tier));
    expect(tiers).toEqual(new Set(['cwt-variant', 'fisobs-creature', 'fisobs-item']));

    // Create custom project
    const createRes = await request(app)
      .post(API_ROUTES.PROJECTS)
      .send({
        blueprintId: 'aether-moth-critob',
        name: 'Crystal Strider',
        modId: 'tester.crystal_strider',
        author: 'QA Tester',
        tier: 'fisobs-creature',
      })
      .expect(201);

    const createdId = createRes.body.id as string;
    expect(createdId).toBeTruthy();
    expect(createRes.body.modId).toBe('tester.crystal_strider');
    expect(createRes.body.requirements).toContain('fisobs');

    // Reject protected modId via Zod on create
    await request(app)
      .post(API_ROUTES.PROJECTS)
      .send({ name: 'Bad Mod', modId: 'watcher' })
      .expect(400);

    // Read single project
    const getRes = await request(app).get(API_ROUTES.PROJECT(createdId)).expect(200);
    expect(getRes.body.name).toBe('Crystal Strider');

    // Update project (and verify Zod validation blocks invalid version)
    const updatedPayload = {
      ...getRes.body,
      description: 'Updated description for UAT',
      version: '1.2.0',
    };
    const putRes = await request(app)
      .put(API_ROUTES.PROJECT(createdId))
      .send(updatedPayload)
      .expect(200);
    expect(putRes.body.version).toBe('1.2.0');
    expect(putRes.body.description).toBe('Updated description for UAT');

    await request(app)
      .put(API_ROUTES.PROJECT(createdId))
      .send({ ...updatedPayload, version: 'not-semver' })
      .expect(400);

    // Duplicate project
    const dupRes = await request(app)
      .post(API_ROUTES.PROJECT_DUPLICATE(createdId))
      .send({})
      .expect(201);
    expect(dupRes.body.id).not.toBe(createdId);
    expect(dupRes.body.name).toBe('Crystal Strider Copy');

    // Delete original project
    const delRes = await request(app).delete(API_ROUTES.PROJECT(createdId)).expect(200);
    expect(delRes.body).toEqual({ ok: true, id: createdId });

    // Confirm 404 after delete
    await request(app).get(API_ROUTES.PROJECT(createdId)).expect(404);
  });

  it('validates PNG magic header on upload, serves PNGs, and blocks path traversal', async () => {
    const app = createApp({
      dataDir: env.dataDir,
      workspaceModsDir: env.workspaceModsDir,
      deployRootDir: env.deployRootDir,
      gameDir: env.gameDir,
      codegen: mockCodegen,
    });

    const projectId = 'gilded-stalker-cwt';

    // Valid PNG upload
    const uploadRes = await request(app)
      .post(API_ROUTES.PROJECT_SPRITES(projectId))
      .send({
        target: 'sandboxIcon',
        fileName: 'gilded-icon.png',
        dataUrl: VALID_PNG_DATA_URL,
      })
      .expect(201);

    expect(uploadRes.body.ok).toBe(true);
    expect(uploadRes.body.width).toBe(16);
    expect(uploadRes.body.height).toBe(16);
    expect(uploadRes.body.fileName).toBe('gilded-icon.png');

    // Serve PNG back
    const serveRes = await request(app)
      .get(API_ROUTES.PROJECT_SPRITE_FILE(projectId, 'gilded-icon.png'))
      .expect(200);
    expect(serveRes.headers['content-type']).toContain('image/png');
    expect(Buffer.compare(serveRes.body, VALID_16X16_PNG_BUFFER)).toBe(0);

    // Reject spoofed non-PNG base64 payload (missing 89 50 4E 47 magic)
    const fakePng = `data:image/png;base64,${Buffer.from('NOT_A_PNG_FILE_AT_ALL_1234567890').toString('base64')}`;
    const badMagicRes = await request(app)
      .post(API_ROUTES.PROJECT_SPRITES(projectId))
      .send({ target: 'sandboxIcon', fileName: 'fake.png', dataUrl: fakePng })
      .expect(400);
    expect(badMagicRes.body.error).toMatch(/PNG/i);

    // Block path traversal on sprite upload & GET
    await request(app)
      .post(API_ROUTES.PROJECT_SPRITES(projectId))
      .send({ target: 'sandboxIcon', fileName: '../escape.png', dataUrl: VALID_PNG_DATA_URL })
      .expect(400);

    await request(app)
      .get(`/api/projects/${projectId}/sprites/${encodeURIComponent('../project.json')}`)
      .expect(400);

    await request(app)
      .get(`/api/projects/${projectId}/sprites/evil.txt`)
      .expect(400);

    await request(app)
      .get(`/api/projects/${encodeURIComponent('../escape')}`)
      .expect(400);
  });

  it('generates code (including unsaved project overrides) and exports source + PNG sprites', async () => {
    const app = createApp({
      dataDir: env.dataDir,
      workspaceModsDir: env.workspaceModsDir,
      deployRootDir: env.deployRootDir,
      gameDir: env.gameDir,
      codegen: mockCodegen,
    });

    const projectId = 'gilded-stalker-cwt';

    // Upload both sandbox icon and body atlas PNG
    await request(app)
      .post(API_ROUTES.PROJECT_SPRITES(projectId))
      .send({ target: 'sandboxIcon', fileName: 'icon.png', dataUrl: VALID_PNG_DATA_URL })
      .expect(201);

    await request(app)
      .post(API_ROUTES.PROJECT_SPRITES(projectId))
      .send({
        target: 'bodyAtlas',
        fileName: 'crest.png',
        elementName: 'atlases/GildedStalkerCrest',
        dataUrl: VALID_PNG_DATA_URL,
      })
      .expect(201);

    // Generate with saved project
    const genRes = await request(app)
      .post(API_ROUTES.PROJECT_GENERATE(projectId))
      .send({})
      .expect(200);
    expect(genRes.body.files.length).toBeGreaterThanOrEqual(3);
    expect(genRes.body.spawnerSnippet).toContain('CREATURES');

    // Generate with unsaved override payload
    const saved = (await request(app).get(API_ROUTES.PROJECT(projectId)).expect(200)).body;
    const overrideRes = await request(app)
      .post(API_ROUTES.PROJECT_GENERATE(projectId))
      .send({ project: { ...saved, name: 'Unsaved Live Preview' } })
      .expect(200);
    expect(overrideRes.body.spawnerSnippet).toContain('Unsaved Live Preview');

    // Export source to temp workspaceModsDir
    const exportRes = await request(app)
      .post(API_ROUTES.PROJECT_EXPORT_SOURCE(projectId))
      .send({})
      .expect(200);
    expect(exportRes.body.ok).toBe(true);
    expect(exportRes.body.filesWritten).toContain('mod/modinfo.json');
    expect(exportRes.body.filesWritten).toContain('src/Plugin.cs');
    expect(exportRes.body.filesWritten).toContain('sprites/icon.png');
    expect(exportRes.body.filesWritten).toContain('mod/icon_GildedStalker.png');
    expect(exportRes.body.filesWritten).toContain('mod/thumbnail.png');
    expect(exportRes.body.filesWritten).toContain('mod/atlases/GildedStalkerCrest.png');

    expect(
      fs.existsSync(path.join(exportRes.body.sourceDir, 'mod', 'atlases', 'GildedStalkerCrest.png')),
    ).toBe(true);
  });

  it('rejects protected vanilla/DLC/fisobs mod IDs on deploy (400) and deploys valid mods safely', async () => {
    const app = createApp({
      dataDir: env.dataDir,
      workspaceModsDir: env.workspaceModsDir,
      deployRootDir: env.deployRootDir,
      gameDir: env.gameDir,
      codegen: mockCodegen,
    });

    const projectId = 'gilded-stalker-cwt';

    // Every protected vanilla/dependency mod ID must be rejected with HTTP 400
    const protectedIds = Array.from(
      new Set([...PROTECTED_VANILLA_MOD_IDS, ...PROTECTED_DEPLOY_MOD_IDS]),
    );
    for (const protectedId of protectedIds) {
      const res = await request(app)
        .post(API_ROUTES.PROJECT_DEPLOY(projectId))
        .send({ modId: protectedId })
        .expect(400);
      expect(res.body.error).toMatch(/protected/i);
      expect(fs.existsSync(path.join(env.deployRootDir, protectedId))).toBe(false);
    }

    // Export source first, then verify deploy fails cleanly before DLL is built
    const exportRes = await request(app)
      .post(API_ROUTES.PROJECT_EXPORT_SOURCE(projectId))
      .send({})
      .expect(200);

    const missingDllRes = await request(app)
      .post(API_ROUTES.PROJECT_DEPLOY(projectId))
      .send({ autoBuild: false })
      .expect(400);
    expect(missingDllRes.body.error).toMatch(/DLL not found/i);

    // Simulate a compiled mod DLL + uploaded icon, then deploy to isolated temp deployRootDir
    await request(app)
      .post(API_ROUTES.PROJECT_SPRITES(projectId))
      .send({ target: 'sandboxIcon', fileName: 'icon.png', dataUrl: VALID_PNG_DATA_URL })
      .expect(201);
    await request(app).post(API_ROUTES.PROJECT_EXPORT_SOURCE(projectId)).send({}).expect(200);

    const modPluginsDir = path.join(exportRes.body.sourceDir, 'mod', 'plugins');
    fs.mkdirSync(modPluginsDir, { recursive: true });
    fs.writeFileSync(path.join(modPluginsDir, 'GildedStalkerMod.dll'), Buffer.from('MZ-MOCK-DLL'));

    const deployRes = await request(app)
      .post(API_ROUTES.PROJECT_DEPLOY(projectId))
      .send({ autoBuild: false })
      .expect(200);

    expect(deployRes.body.ok).toBe(true);
    expect(deployRes.body.modId).toBe('studio.gilded_stalker');
    expect(deployRes.body.copiedFiles).toContain('modinfo.json');
    expect(deployRes.body.copiedFiles).toContain('plugins/GildedStalkerMod.dll');
    expect(deployRes.body.copiedFiles).toContain('thumbnail.png');

    const deployedDir = path.join(env.deployRootDir, 'studio.gilded_stalker');
    expect(fs.existsSync(path.join(deployedDir, 'modinfo.json'))).toBe(true);
    expect(fs.existsSync(path.join(deployedDir, 'plugins', 'GildedStalkerMod.dll'))).toBe(true);
  });

  it('parses MSBuild diagnostics and handles build failures gracefully without crashing', async () => {
    const sampleOut = [
      'src\\Plugin.cs(14,22): error CS1002: ; expected [C:\\tmp\\Mod.csproj]',
      'src\\Hooks.cs(42,9): warning CS0168: The variable is declared but never used [C:\\tmp\\Mod.csproj]',
    ].join('\n');

    const diags = parseMsBuildDiagnostics(sampleOut);
    expect(diags).toHaveLength(2);
    expect(diags[0]).toMatchObject({
      severity: 'error',
      code: 'CS1002',
      line: 14,
      column: 22,
    });
    expect(diags[1]).toMatchObject({
      severity: 'warning',
      code: 'CS0168',
      line: 42,
    });

    const app = createApp({
      dataDir: env.dataDir,
      workspaceModsDir: env.workspaceModsDir,
      deployRootDir: env.deployRootDir,
      gameDir: env.gameDir,
      codegen: mockCodegen,
      dotnetCommand: 'nonexistent-dotnet-binary-for-test',
    });

    const buildRes = await request(app)
      .post(API_ROUTES.PROJECT_BUILD('gilded-stalker-cwt'))
      .send({})
      .expect(200);

    expect(buildRes.body.ok).toBe(false);
    expect(buildRes.body.exitCode).not.toBe(0);
    expect(buildRes.body.diagnostics.length).toBeGreaterThan(0);
  });

  it('persists UAT checklist per project and inspects Rain World logs with optional modId filter', async () => {
    // Write mock Rain World logs inside isolated temp gameDir
    fs.writeFileSync(
      path.join(env.gameDir, 'BepInEx', 'LogOutput.log'),
      [
        '[Info   :   BepInEx] Chainloader ready',
        '[Warning: studio.gilded_stalker] Optional sprite missing, using fallback',
        '[Error  : studio.gilded_stalker] NullReferenceException: Object reference not set',
        '[Error  : other.mod] Unrelated error line',
      ].join('\n'),
      'utf8',
    );
    fs.writeFileSync(
      path.join(env.gameDir, 'exceptionLog.txt'),
      'System.NullReferenceException: studio.gilded_stalker test trace\n  at GildedStalkerMod.Plugin.Update()\n',
      'utf8',
    );

    const app = createApp({
      dataDir: env.dataDir,
      workspaceModsDir: env.workspaceModsDir,
      deployRootDir: env.deployRootDir,
      gameDir: env.gameDir,
      codegen: mockCodegen,
    });

    // UAT GET default -> PUT updated -> GET persisted
    const projectId = 'aether-moth-critob';
    const initialUat = await request(app).get(API_ROUTES.PROJECT_UAT(projectId)).expect(200);
    expect(initialUat.body.projectId).toBe(projectId);
    expect(initialUat.body.items.length).toBeGreaterThanOrEqual(6);

    const modifiedItems = initialUat.body.items.map(
      (item: { id: string; status: string; notes: string }, idx: number) =>
        idx === 0 ? { ...item, status: 'pass', notes: 'Built clean with dotnet 11' } : item,
    );

    const savedUat = await request(app)
      .put(API_ROUTES.PROJECT_UAT(projectId))
      .send({ items: modifiedItems })
      .expect(200);
    expect(savedUat.body.items[0].status).toBe('pass');
    expect(savedUat.body.items[0].notes).toBe('Built clean with dotnet 11');

    const reloadedUat = await request(app).get(API_ROUTES.PROJECT_UAT(projectId)).expect(200);
    expect(reloadedUat.body.items[0].status).toBe('pass');

    // Logs inspector without filter
    const allLogs = await request(app).get(API_ROUTES.LOGS).expect(200);
    expect(allLogs.body.ok).toBe(true);
    expect(allLogs.body.bepinexLogExists).toBe(true);
    expect(allLogs.body.exceptionLogExists).toBe(true);
    expect(allLogs.body.hasErrors).toBe(true);
    expect(allLogs.body.errors.length).toBeGreaterThanOrEqual(2);

    // Logs inspector filtered by modId
    const filteredLogs = await request(app)
      .get(`${API_ROUTES.LOGS}?modId=studio.gilded_stalker`)
      .expect(200);
    expect(filteredLogs.body.hasErrors).toBe(true);
    expect(
      filteredLogs.body.recentLines.every((line: string) =>
        line.toLowerCase().includes('studio.gilded_stalker'),
      ),
    ).toBe(true);
  });

  it('cleans stale src/*.cs files on re-export and returns JSON 404/400 on unknown routes or bad JSON', async () => {
    const app = createApp({
      dataDir: env.dataDir,
      workspaceModsDir: env.workspaceModsDir,
      deployRootDir: env.deployRootDir,
      gameDir: env.gameDir,
      codegen: mockCodegen,
    });

    const projectId = 'gilded-stalker-cwt';
    const firstExport = await request(app)
      .post(API_ROUTES.PROJECT_EXPORT_SOURCE(projectId))
      .send({})
      .expect(200);

    // Drop an orphaned C# file into src/ and verify re-export removes it cleanly
    const orphanPath = path.join(firstExport.body.sourceDir, 'src', 'StaleOrphan.cs');
    fs.writeFileSync(orphanPath, '// stale', 'utf8');
    expect(fs.existsSync(orphanPath)).toBe(true);

    await request(app).post(API_ROUTES.PROJECT_EXPORT_SOURCE(projectId)).send({}).expect(200);
    expect(fs.existsSync(orphanPath)).toBe(false);

    // Unknown API route returns JSON 404
    const notFound = await request(app).get('/api/does-not-exist').expect(404);
    expect(notFound.body.error).toMatch(/not found/i);

    // Malformed JSON returns JSON 400
    const badJson = await request(app)
      .post(API_ROUTES.PROJECTS)
      .set('Content-Type', 'application/json')
      .send('{"broken":')
      .expect(400);
    expect(badJson.body.error).toMatch(/Malformed JSON/i);
  });

  it('serves Rain World palettes & exact decoded swatches with strict index validation', async () => {
    const palettesDir = path.join(env.gameDir, 'RainWorld_Data', 'StreamingAssets', 'palettes');
    const makePalette32x16 = (skyRgb: [number, number, number], blackRgb: [number, number, number]) =>
      makeValidPngBuffer(32, 16, (x, y) => {
        if (y === 0 && x === 0) return [...skyRgb, 255];
        if (y === 0 && x === 1) return [0x89, 0x9f, 0x8c, 255];
        if (y === 0 && x === 2) return [...blackRgb, 255];
        if (y === 0 && x === 4) return [0x33, 0x88, 0xaa, 255];
        if (y === 0 && x === 5) return [0x11, 0x33, 0x44, 255];
        if (y === 0 && x === 10) return [0xee, 0xdd, 0xcc, 255];
        if (y === 4 && x === 0) return [0x77, 0x99, 0x88, 255];
        if (y === 7 && x === 0) return [0x22, 0x33, 0x2a, 255];
        return [0x10, 0x10, 0x10, 255];
      });

    const palMinus1 = makePalette32x16([0x40, 0x50, 0x60], [0x05, 0x06, 0x07]);
    const pal10 = makePalette32x16([0x16, 0x14, 0x21], [0x04, 0x03, 0x06]);
    const pal332 = makePalette32x16([0xaa, 0xbb, 0xcc], [0x01, 0x02, 0x03]);

    fs.writeFileSync(path.join(palettesDir, 'palette332.png'), pal332);
    fs.writeFileSync(path.join(palettesDir, 'palette10.png'), pal10);
    fs.writeFileSync(path.join(palettesDir, 'palette-1.png'), palMinus1);
    fs.writeFileSync(path.join(palettesDir, 'effectcolors.png'), VALID_16X16_PNG_BUFFER);

    const app = createApp({
      dataDir: env.dataDir,
      workspaceModsDir: env.workspaceModsDir,
      deployRootDir: env.deployRootDir,
      gameDir: env.gameDir,
      codegen: mockCodegen,
    });

    const listRes = await request(app).get(API_ROUTES.PALETTES).expect(200);
    expect(listRes.body.palettes.map((p: { index: number }) => p.index)).toEqual([-1, 10, 332]);
    expect(listRes.body.palettes[1]).toMatchObject({
      index: 10,
      name: 'Shaded Citadel',
      fileName: 'palette10.png',
      pngUrl: '/api/palettes/10',
      colors: {
        sky: '#161421',
        fog: '#899f8c',
        black: '#040306',
        waterSurface: '#3388aa',
        waterDeep: '#113344',
        shortcut: '#eeddcc',
        sunlight: '#779988',
        shade: '#22332a',
      },
    });

    // Serve valid palette PNG
    const pngRes = await request(app).get(API_ROUTES.PALETTE_PNG(10)).expect(200);
    expect(pngRes.headers['content-type']).toContain('image/png');
    expect(pngRes.headers['cache-control']).toContain('max-age=300');
    expect(Buffer.compare(pngRes.body, pal10)).toBe(0);

    // Serve negative palette index (-1)
    await request(app).get(API_ROUTES.PALETTE_PNG(-1)).expect(200);

    // Missing numeric palette -> 404
    await request(app).get(API_ROUTES.PALETTE_PNG(999)).expect(404);

    // Invalid palette index / path traversal -> 400
    await request(app).get('/api/palettes/not-a-number').expect(400);
    await request(app).get(`/api/palettes/${encodeURIComponent('../palette10')}`).expect(400);
  });

  it('serves curated preview rooms via strict allowlist and rejects unknown/traversal room IDs', async () => {
    const streamingDir = path.join(env.gameDir, 'RainWorld_Data', 'StreamingAssets');
    fs.mkdirSync(path.join(streamingDir, 'levels'), { recursive: true });
    fs.mkdirSync(path.join(streamingDir, 'world', 'ss-rooms'), { recursive: true });

    const roomPlatforms = makeValidPngBuffer(64, 32);
    const roomSsA01 = makeValidPngBuffer(80, 40);
    fs.writeFileSync(path.join(streamingDir, 'levels', 'platforms_1.png'), roomPlatforms);
    fs.writeFileSync(path.join(streamingDir, 'world', 'ss-rooms', 'ss_a01_1.png'), roomSsA01);
    // Unlisted secret file that must never be served
    fs.writeFileSync(path.join(streamingDir, 'levels', 'secret_unlisted.png'), VALID_16X16_PNG_BUFFER);

    const app = createApp({
      dataDir: env.dataDir,
      workspaceModsDir: env.workspaceModsDir,
      deployRootDir: env.deployRootDir,
      gameDir: env.gameDir,
      codegen: mockCodegen,
    });

    const listRes = await request(app).get(API_ROUTES.PREVIEW_ROOMS).expect(200);
    expect(listRes.body.rooms).toHaveLength(2);
    expect(listRes.body.rooms[0]).toMatchObject({
      id: 'platforms',
      width: 64,
      height: 32,
      pngUrl: '/api/preview-rooms/platforms.png',
    });
    expect(listRes.body.rooms[1]).toMatchObject({
      id: 'ss_a01',
      width: 80,
      height: 40,
      pngUrl: '/api/preview-rooms/ss_a01.png',
    });

    // Serve allowlisted room PNGs
    const platRes = await request(app).get(API_ROUTES.PREVIEW_ROOM_PNG('platforms')).expect(200);
    expect(platRes.headers['content-type']).toContain('image/png');
    expect(platRes.headers['cache-control']).toContain('max-age=300');
    expect(Buffer.compare(platRes.body, roomPlatforms)).toBe(0);

    const ssRes = await request(app).get(API_ROUTES.PREVIEW_ROOM_PNG('ss_a01')).expect(200);
    expect(Buffer.compare(ssRes.body, roomSsA01)).toBe(0);

    // Reject unlisted room ID -> 404
    await request(app).get('/api/preview-rooms/secret_unlisted.png').expect(404);
    await request(app).get('/api/preview-rooms/nonexistent_room.png').expect(404);

    // Reject path traversal & non-.png -> 400
    await request(app)
      .get(`/api/preview-rooms/${encodeURIComponent('../palettes/palette10')}.png`)
      .expect(400);
    await request(app).get('/api/preview-rooms/evil.txt').expect(400);
  });

  it('honors customSourceLock across generate, export-source, build, and 1-click autoBuild deploy', async () => {
    const app = createApp({
      dataDir: env.dataDir,
      workspaceModsDir: env.workspaceModsDir,
      deployRootDir: env.deployRootDir,
      gameDir: env.gameDir,
      codegen: mockCodegen,
    });

    const projectId = 'aether-moth-critob';

    // 1. Enable customSourceLock via PUT and verify list summary reflects it
    const existing = (await request(app).get(API_ROUTES.PROJECT(projectId)).expect(200)).body;
    const putRes = await request(app)
      .put(API_ROUTES.PROJECT(projectId))
      .send({ ...existing, customSourceLock: true })
      .expect(200);
    expect(putRes.body.customSourceLock).toBe(true);

    const listRes = await request(app).get(API_ROUTES.PROJECTS).expect(200);
    const lockedSummary = listRes.body.find((p: { id: string }) => p.id === projectId);
    expect(lockedSummary?.customSourceLock).toBe(true);

    // 2. Seed a bespoke hand-crafted C# mod workspace with sentinel + multi-part atlases
    const bespokeDir = path.join(env.workspaceModsDir, 'studio.aether_moth');
    const bespokeSrcDir = path.join(bespokeDir, 'src');
    const bespokeAtlasesDir = path.join(bespokeDir, 'mod', 'atlases');
    fs.mkdirSync(bespokeSrcDir, { recursive: true });
    fs.mkdirSync(bespokeAtlasesDir, { recursive: true });

    const sentinelCode = [
      '// BESPOKE_SENTINEL_DO_NOT_OVERWRITE',
      'namespace BespokeAetherMod {',
      '  public class Plugin {',
      '    public const string Marker = "BESPOKE_SENTINEL_DO_NOT_OVERWRITE";',
      '  }',
      '}',
      '',
    ].join('\n');
    const bespokeCsproj = [
      '<Project Sdk="Microsoft.NET.Sdk">',
      '  <PropertyGroup>',
      '    <TargetFramework>net48</TargetFramework>',
      '    <AssemblyName>BespokeAetherMod</AssemblyName>',
      '    <RootNamespace>BespokeAetherMod</RootNamespace>',
      '  </PropertyGroup>',
      '  <ItemGroup>',
      '    <PackageReference Include="Microsoft.NETFramework.ReferenceAssemblies" Version="1.0.3" PrivateAssets="all" />',
      '  </ItemGroup>',
      '  <Target Name="CopyToModPlugins" AfterTargets="Build">',
      '    <MakeDir Directories="$(ProjectDir)mod\\plugins" />',
      '    <Copy SourceFiles="$(TargetPath)" DestinationFolder="$(ProjectDir)mod\\plugins" SkipUnchangedFiles="true" />',
      '  </Target>',
      '</Project>',
      '',
    ].join('\n');
    const bespokeModInfo = JSON.stringify(
      {
        id: 'studio.aether_moth',
        name: 'Bespoke Aether Moth',
        version: '9.9.9',
        authors: 'Bespoke Author',
        description: 'Hand-crafted sentinel modinfo',
      },
      null,
      2,
    );

    fs.writeFileSync(path.join(bespokeDir, 'BespokeAetherMod.csproj'), bespokeCsproj, 'utf8');
    fs.writeFileSync(path.join(bespokeSrcDir, 'Plugin.cs'), sentinelCode, 'utf8');
    fs.writeFileSync(path.join(bespokeDir, 'mod', 'modinfo.json'), bespokeModInfo, 'utf8');
    fs.writeFileSync(path.join(bespokeAtlasesDir, 'BespokeHeadClosed.png'), VALID_16X16_PNG_BUFFER);
    fs.writeFileSync(path.join(bespokeAtlasesDir, 'BespokeHeadOpen.png'), VALID_16X16_PNG_BUFFER);
    fs.writeFileSync(path.join(bespokeDir, 'mod', 'icon_AetherMoth.png'), VALID_16X16_PNG_BUFFER);

    // 3. export-source must skip overwriting bespoke C# and keep all custom atlases intact
    const exportRes = await request(app)
      .post(API_ROUTES.PROJECT_EXPORT_SOURCE(projectId))
      .send({})
      .expect(200);
    expect(exportRes.body.ok).toBe(true);
    expect(exportRes.body.sourceMode).toBe('custom-locked');
    expect(exportRes.body.skippedOverwrite).toBe(true);
    expect(fs.readFileSync(path.join(bespokeSrcDir, 'Plugin.cs'), 'utf8')).toContain(
      'BESPOKE_SENTINEL_DO_NOT_OVERWRITE',
    );
    expect(fs.readFileSync(path.join(bespokeDir, 'mod', 'modinfo.json'), 'utf8')).toContain('9.9.9');
    expect(fs.existsSync(path.join(bespokeAtlasesDir, 'BespokeHeadOpen.png'))).toBe(true);

    // 4. generate must read bespoke C# directly from disk with sourceMode: 'custom-locked'
    const genRes = await request(app)
      .post(API_ROUTES.PROJECT_GENERATE(projectId))
      .send({})
      .expect(200);
    expect(genRes.body.sourceMode).toBe('custom-locked');
    const pluginFile = genRes.body.files.find((f: { path: string }) => f.path === 'src/Plugin.cs');
    expect(pluginFile?.content).toContain('BESPOKE_SENTINEL_DO_NOT_OVERWRITE');
    expect(
      genRes.body.files.some((f: { path: string }) => f.path === 'BespokeAetherMod.csproj'),
    ).toBe(true);

    // 5. build + 1-click deploy (autoBuild: true) must compile bespoke .csproj without overwriting src/
    const buildRes = await request(app)
      .post(API_ROUTES.PROJECT_BUILD(projectId))
      .send({})
      .expect(200);
    expect(buildRes.body.ok).toBe(true);
    expect(buildRes.body.sourceMode).toBe('custom-locked');
    expect(buildRes.body.outputDllPath).toMatch(/BespokeAetherMod\.dll$/);
    expect(fs.readFileSync(path.join(bespokeSrcDir, 'Plugin.cs'), 'utf8')).toContain(
      'BESPOKE_SENTINEL_DO_NOT_OVERWRITE',
    );

    const deployRes = await request(app)
      .post(API_ROUTES.PROJECT_DEPLOY(projectId))
      .send({ autoBuild: true })
      .expect(200);
    expect(deployRes.body.ok).toBe(true);
    expect(deployRes.body.modId).toBe('studio.aether_moth');
    expect(deployRes.body.copiedFiles).toContain('modinfo.json');
    expect(deployRes.body.copiedFiles).toContain('plugins/BespokeAetherMod.dll');
    expect(deployRes.body.copiedFiles).toContain('atlases/BespokeHeadClosed.png');
    expect(deployRes.body.copiedFiles).toContain('atlases/BespokeHeadOpen.png');
    expect(deployRes.body.copiedFiles).toContain('icon_AetherMoth.png');

    const deployedDir = path.join(env.deployRootDir, 'studio.aether_moth');
    expect(fs.existsSync(path.join(deployedDir, 'plugins', 'BespokeAetherMod.dll'))).toBe(true);
    expect(fs.existsSync(path.join(deployedDir, 'atlases', 'BespokeHeadClosed.png'))).toBe(true);
    expect(fs.existsSync(path.join(deployedDir, 'atlases', 'BespokeHeadOpen.png'))).toBe(true);
    expect(fs.readFileSync(path.join(deployedDir, 'modinfo.json'), 'utf8')).toContain('9.9.9');
    expect(fs.readFileSync(path.join(bespokeSrcDir, 'Plugin.cs'), 'utf8')).toContain(
      'BESPOKE_SENTINEL_DO_NOT_OVERWRITE',
    );

    // 6. Unlocking switches generate back to auto-generated sourceMode
    const unlockRes = await request(app)
      .put(API_ROUTES.PROJECT(projectId))
      .send({ ...putRes.body, customSourceLock: false })
      .expect(200);
    expect(unlockRes.body.customSourceLock).toBe(false);

    const unlockedGenRes = await request(app)
      .post(API_ROUTES.PROJECT_GENERATE(projectId))
      .send({})
      .expect(200);
    expect(unlockedGenRes.body.sourceMode).toBe('generated');
  }, 60_000);

  it('detects chunky 2x2 art pixels vs crisp 1x1 pixels and normalizes sprites via PPU endpoints', async () => {
    // 1. Build a synthetic crisp 20x20 1x1 native sprite (diagonal 1px silhouette + bone fill + eye)
    const crispW = 20;
    const crispH = 20;
    const crispPixelAt = (x: number, y: number): [number, number, number, number] => {
      const dx = x - 10;
      const dy = y - 10;
      const dist = Math.hypot(dx, dy);
      if (dist > 8.2) return [0, 0, 0, 0];
      if (dist > 7.0) return [18, 17, 21, 255]; // 1px dark outline
      if (x === 13 && y === 8) return [201, 100, 44, 255]; // 1px ochre eye
      if ((x + y) % 3 === 0 && dist > 4.5) return [156, 148, 130, 255]; // bone shading detail
      return [228, 222, 203, 255]; // pale bone
    };

    const crispRgba = new Uint8Array(crispW * crispH * 4);
    for (let y = 0; y < crispH; y++) {
      for (let x = 0; x < crispW; x++) {
        const [r, g, b, a] = crispPixelAt(x, y);
        const i = (y * crispW + x) * 4;
        crispRgba[i] = r;
        crispRgba[i + 1] = g;
        crispRgba[i + 2] = b;
        crispRgba[i + 3] = a;
      }
    }
    expect(detectArtPixelSize(crispRgba, crispW, crispH)).toBeLessThanOrEqual(1.25);

    // 2. Nearest-neighbor 2x upscale -> chunky 40x40 fake-pixel sprite
    const chunkyW = crispW * 2;
    const chunkyH = crispH * 2;
    const chunkyRgba = new Uint8Array(chunkyW * chunkyH * 4);
    const chunkyPng = makeValidPngBuffer(chunkyW, chunkyH, (x, y) => {
      const px = crispPixelAt(Math.floor(x / 2), Math.floor(y / 2));
      const i = (y * chunkyW + x) * 4;
      chunkyRgba[i] = px[0];
      chunkyRgba[i + 1] = px[1];
      chunkyRgba[i + 2] = px[2];
      chunkyRgba[i + 3] = px[3];
      return px;
    });
    expect(detectArtPixelSize(chunkyRgba, chunkyW, chunkyH)).toBeGreaterThanOrEqual(1.8);

    const app = createApp({
      dataDir: env.dataDir,
      workspaceModsDir: env.workspaceModsDir,
      deployRootDir: env.deployRootDir,
      gameDir: env.gameDir,
      codegen: mockCodegen,
    });

    const projectId = 'aether-moth-critob';

    // 3. Upload chunky 40x40 PNG as bodyAtlas
    await request(app)
      .post(API_ROUTES.PROJECT_SPRITES(projectId))
      .send({
        target: 'bodyAtlas',
        fileName: 'ChunkyHead.png',
        elementName: 'ChunkyHead',
        dataUrl: `data:image/png;base64,${chunkyPng.toString('base64')}`,
      })
      .expect(201);

    // 4. GET /ppu-audit must catch the chunky 2x2 mismatch
    const auditBefore = await request(app)
      .get(API_ROUTES.PROJECT_PPU_AUDIT(projectId))
      .expect(200);
    expect(auditBefore.body.targetPpu).toBe(RAIN_WORLD_PPU);
    expect(auditBefore.body.overallStatus).toBe('mismatch');
    const chunkyItem = auditBefore.body.items.find(
      (it: { fileName: string }) => it.fileName === 'ChunkyHead.png',
    );
    expect(chunkyItem).toBeDefined();
    expect(chunkyItem.status).toBe('mismatch');
    expect(chunkyItem.detectedArtPixelSize).toBeGreaterThanOrEqual(1.8);
    expect(chunkyItem.effectivePpu).toBeLessThanOrEqual(12);
    expect(chunkyItem.suggestedWidth).toBe(20);
    expect(chunkyItem.suggestedHeight).toBe(20);

    // 5. POST /sprites/normalize-ppu must cleanly downscale to crisp 20x20 1:1 PPU (ok)
    const normRes = await request(app)
      .post(API_ROUTES.PROJECT_NORMALIZE_PPU(projectId))
      .send({})
      .expect(200);
    expect(normRes.body.ok).toBe(true);
    expect(normRes.body.normalizedFiles).toContain('ChunkyHead.png');
    expect(normRes.body.audit.overallStatus).toBe('ok');

    const fixedItem = normRes.body.audit.items.find(
      (it: { fileName: string }) => it.fileName === 'ChunkyHead.png',
    );
    expect(fixedItem).toMatchObject({
      width: 20,
      height: 20,
      status: 'ok',
    });
    expect(fixedItem.detectedArtPixelSize).toBeLessThanOrEqual(1.25);
    expect(fixedItem.effectivePpu).toBeGreaterThanOrEqual(17.5);

    // Verify project.json bodyAtlas dimensions were updated cleanly
    const updatedProj = (await request(app).get(API_ROUTES.PROJECT(projectId)).expect(200)).body;
    expect(updatedProj.anatomy.sprites.bodyAtlas.width).toBe(20);
    expect(updatedProj.anatomy.sprites.bodyAtlas.height).toBe(20);
  });

  it('synthesizes organic WAVs, validates WAV/OGG upload magic, builds [ADD] sounds.txt, and deploys SFX', async () => {
    const app = createApp({
      dataDir: env.dataDir,
      workspaceModsDir: env.workspaceModsDir,
      deployRootDir: env.deployRootDir,
      gameDir: env.gameDir,
      codegen: mockCodegen,
    });

    const projectId = 'aether-moth-critob';

    // 1. Synthesize all 7 slots (2 variants each = 14 Mono 16-bit 44100 Hz WAVs)
    const synthRes = await request(app)
      .post(API_ROUTES.PROJECT_SFX_SYNTH(projectId))
      .send({ preset: 'skullcrawler', variants: 2, seed: 1337 })
      .expect(200);

    expect(synthRes.body.ok).toBe(true);
    expect(synthRes.body.generatedFiles).toHaveLength(7);
    for (const entry of synthRes.body.generatedFiles) {
      expect(entry.variantFiles).toHaveLength(2);
      expect(entry.durationMs).toBeGreaterThan(100);
      expect(entry.sizeBytes).toBeGreaterThan(2000);
    }

    // Verify exact binary-verified Rain World v1.11.8 [ADD] syntax (no .wav extension, dopplerFac=)
    const soundsTxt: string = synthRes.body.soundsTxtPreview;
    expect(soundsTxt).toMatch(/^\[ADD\]AetherMoth_Voice\/dopplerFac=\d+\.\d{2} : /m);
    expect(soundsTxt).toContain('/vol=');
    expect(soundsTxt).toContain('/minPitch=');
    expect(soundsTxt).toContain('/maxPitch=');
    expect(soundsTxt).not.toContain('.wav');

    // 2. Stream synthesized WAV over GET /api/projects/:id/sfx/:filename and verify PCM header
    const firstFile = synthRes.body.generatedFiles[0].fileName as string;
    const wavRes = await request(app)
      .get(API_ROUTES.PROJECT_SFX_FILE(projectId, firstFile))
      .expect(200);
    expect(wavRes.headers['content-type']).toContain('audio/wav');
    const wavBuf: Buffer = wavRes.body;
    expect(wavBuf.subarray(0, 4).toString('ascii')).toBe('RIFF');
    expect(wavBuf.subarray(8, 12).toString('ascii')).toBe('WAVE');
    expect(wavBuf.readUInt16LE(22)).toBe(1); // Mono
    expect(wavBuf.readUInt32LE(24)).toBe(44100); // 44100 Hz
    expect(wavBuf.readUInt16LE(34)).toBe(16); // 16-bit PCM

    // Reject traversal on GET /sfx/:filename
    await request(app)
      .get(`/api/projects/${projectId}/sfx/${encodeURIComponent('../project.json')}`)
      .expect(400);

    // 3. Reject corrupt non-WAV/OGG magic on upload (400)
    await request(app)
      .post(API_ROUTES.PROJECT_SFX_UPLOAD(projectId))
      .send({
        slot: 'bite',
        fileName: 'corrupt.wav',
        dataUrl: `data:audio/wav;base64,${Buffer.from('NOT_A_VALID_RIFF_HEADER_PAYLOAD').toString('base64')}`,
      })
      .expect(400);

    // 4. Upload a valid custom WAV to 'bite' with custom SoundID
    const uploadRes = await request(app)
      .post(API_ROUTES.PROJECT_SFX_UPLOAD(projectId))
      .send({
        slot: 'bite',
        fileName: 'custom-snap.wav',
        customSoundId: 'AetherMoth_CustomSnap',
        dataUrl: `data:audio/wav;base64,${wavBuf.toString('base64')}`,
      })
      .expect(201);
    expect(uploadRes.body.ok).toBe(true);
    expect(uploadRes.body.fileName).toBe('custom-snap.wav');
    expect(uploadRes.body.soundId).toBe('AetherMoth_CustomSnap');
    expect(uploadRes.body.soundsTxtPreview).toContain('[ADD]AetherMoth_CustomSnap/dopplerFac=');
    expect(uploadRes.body.soundsTxtPreview).toContain('custom-snap/vol=');

    // 5. Export + Deploy must include soundeffects/*.wav AND modify/soundeffects/sounds.txt
    const exportRes = await request(app)
      .post(API_ROUTES.PROJECT_EXPORT_SOURCE(projectId))
      .send({})
      .expect(200);
    expect(exportRes.body.filesWritten).toContain('mod/modify/soundeffects/sounds.txt');
    expect(exportRes.body.filesWritten).toContain('mod/soundeffects/custom-snap.wav');

    const modPluginsDir = path.join(exportRes.body.sourceDir, 'mod', 'plugins');
    fs.mkdirSync(modPluginsDir, { recursive: true });
    fs.writeFileSync(path.join(modPluginsDir, 'AetherMothMod.dll'), Buffer.from('MZ-MOCK-DLL'));

    const deployRes = await request(app)
      .post(API_ROUTES.PROJECT_DEPLOY(projectId))
      .send({ autoBuild: false })
      .expect(200);
    expect(deployRes.body.ok).toBe(true);
    expect(deployRes.body.copiedFiles).toContain('modify/soundeffects/sounds.txt');
    expect(deployRes.body.copiedFiles).toContain('soundeffects/custom-snap.wav');

    const deployedDir = path.join(env.deployRootDir, 'studio.aether_moth');
    const deployedSoundsTxt = fs.readFileSync(
      path.join(deployedDir, 'modify', 'soundeffects', 'sounds.txt'),
      'utf8',
    );
    expect(deployedSoundsTxt).toContain('[ADD]AetherMoth_CustomSnap/dopplerFac=');
    expect(fs.existsSync(path.join(deployedDir, 'soundeffects', 'custom-snap.wav'))).toBe(true);
  });
});
