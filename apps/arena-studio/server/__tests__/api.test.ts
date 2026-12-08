import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { createDefaultLightMapPng, decodePng, encodePng } from 'rained-mcp/src/png.js';
import { createArenaStudioApp } from '../app.js';
import { parseCliArgs } from '../index.js';
import { WORKSPACE_ROOT, assertLoopbackHost } from '../security.js';

describe('Rain World Arena Studio Express API', () => {
  let tmpRoot: string;
  let projectsRoot: string;
  let app: ReturnType<typeof createArenaStudioApp>['app'];

  beforeAll(() => {
    tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'arena-studio-test-'));
    projectsRoot = path.join(tmpRoot, 'my-mods');
    fs.mkdirSync(projectsRoot, { recursive: true });

    const created = createArenaStudioApp({
      workspaceRoot: WORKSPACE_ROOT,
      projectsRoot,
      extraAllowedRoots: [tmpRoot],
      autoOpenFirst: false,
      clientDistDir: null,
    });
    app = created.app;
  });

  afterAll(() => {
    try {
      fs.rmSync(tmpRoot, { recursive: true, force: true });
    } catch {
      // ignore temp cleanup failure
    }
  });

  it('GET /api/health returns arena-studio health payload', async () => {
    const res = await request(app).get('/api/health');
    expect(res.status).toBe(200);
    expect(res.body.ok).toBe(true);
    expect(res.body.app).toBe('arena-studio');
    expect(typeof res.body.pid).toBe('number');
  });

  it('POST /api/project/create scaffolds a complete Arena project and opens it', async () => {
    const res = await request(app).post('/api/project/create').send({
      slug: 'test-belfry',
      name: 'Test Belfry',
      width: 72,
      height: 43,
      preset: 'empty_box',
      defaultMaterial: 'Concrete',
      palette: 5,
      effectColorA: 1,
      effectColorB: 13,
      authors: 'Test Suite',
    });

    expect(res.status).toBe(201);
    expect(res.body.ok).toBe(true);
    expect(res.body.room).toBeTruthy();
    expect(res.body.room.width).toBe(72);
    expect(res.body.room.height).toBe(43);
    expect(res.body.room.cameras.length).toBeGreaterThanOrEqual(1);
    expect(res.body.settings.arenaName).toBe('test belfry');
    expect(res.body.settings.settings.palette).toBe(5);
    expect(res.body.settings.settings.effectColorA).toBe(1);
    expect(res.body.settings.settings.effectColorB).toBe(13);
    expect(res.body.snapshots.length).toBeGreaterThanOrEqual(1);
    expect(res.body.uat.modType).toBe('arena');

    // Confirm project appears in GET /api/projects
    const listRes = await request(app).get('/api/projects');
    expect(listRes.status).toBe(200);
    expect(listRes.body.projects.some((p: { slug: string }) => p.slug === 'test-belfry')).toBe(true);
  });

  it('GET /api/room, POST /api/room/patch, POST /api/room/save, and GET/POST /api/lightmap work end-to-end', async () => {
    const roomRes = await request(app).get('/api/room');
    expect(roomRes.status).toBe(200);
    expect(roomRes.body.room.width).toBe(72);

    // Apply patch (geometry + stamp + effect + lightmap) with forced snapshot
    const patchRes = await request(app)
      .post('/api/room/patch')
      .send({
        forceSnapshot: true,
        snapshotLabel: 'before-edit',
        ops: [
          { op: 'fill_rect', x1: 14, y1: 10, x2: 20, y2: 30, layer: 1, geo: 1 },
          { op: 'apply_stamp', stampId: 'framed_room_entrance', x: 18, y: 18, facing: 'right' },
          { op: 'add_effect', name: 'Slime', fillValue: 0 },
          { op: 'paint_effect_cells', effectIndex: 0, cells: [[16, 16, 75]] },
          { op: 'paint_lightmap_circle', x: 30, y: 20, radius: 4, mode: 'shadow', opacity: 0.8 },
        ],
      });

    expect(patchRes.status).toBe(200);
    expect(patchRes.body.ok).toBe(true);
    expect(patchRes.body.appliedCount).toBe(5);
    expect(patchRes.body.snapshotCreated).toBe(true);
    expect(patchRes.body.lightmapModified).toBe(true);
    expect(patchRes.body.room.effects).toHaveLength(1);
    expect(patchRes.body.room.effects[0].paintedCells).toBe(1);
    expect(patchRes.body.lint).toBeTruthy();
    expect(patchRes.body.playtest.available).toBe(true);

    // Save room explicitly
    const saveRes = await request(app).post('/api/room/save').send({ label: 'manual-checkpoint' });
    expect(saveRes.status).toBe(200);
    expect(saveRes.body.saved.filePath).toContain('test_belfry.txt');

    // Fetch lightmap PNG
    const lmGet = await request(app).get('/api/lightmap');
    expect(lmGet.status).toBe(200);
    expect(lmGet.headers['content-type']).toContain('image/png');
    const decodedLm = decodePng(lmGet.body);
    expect(decodedLm.width).toBe(72 * 20 + 300);
    expect(decodedLm.height).toBe(43 * 20 + 300);

    // Upload replacement lightmap PNG via JSON base64
    const freshLm = createDefaultLightMapPng(72, 43);
    const lmPost = await request(app)
      .post('/api/lightmap')
      .send({ pngBase64: freshLm.toString('base64') });
    expect(lmPost.status).toBe(200);
    expect(lmPost.body.ok).toBe(true);
    expect(lmPost.body.width).toBe(72 * 20 + 300);

    // Reject invalid PNG upload
    const badLm = await request(app)
      .post('/api/lightmap')
      .send({ pngBase64: Buffer.from('not-a-png').toString('base64') });
    expect(badLm.status).toBe(400);
  });

  it('serves all Catalog endpoints with rich Tile/Prop/Effect metadata', async () => {
    const cat = await request(app).get('/api/catalog');
    expect(cat.status).toBe(200);
    expect(cat.body.summary.counts.materials).toBeGreaterThan(0);
    expect(cat.body.summary.counts.effects).toBeGreaterThan(0);

    const summaryAlias = await request(app).get('/api/catalog/summary');
    expect(summaryAlias.status).toBe(200);

    const mats = await request(app).get('/api/catalog/materials');
    expect(mats.status).toBe(200);
    expect(mats.body.materials.length).toBeGreaterThan(0);

    const effs = await request(app).get('/api/catalog/effects');
    expect(effs.status).toBe(200);
    expect(effs.body.effects[0]).toHaveProperty('defaultLayer');

    const propsRes = await request(app).get('/api/catalog/props?query=Wire');
    expect(propsRes.status).toBe(200);
    expect(propsRes.body.props.some((p: { name: string }) => p.name === 'Wire')).toBe(true);

    const search = await request(app).get('/api/catalog/search?kind=effects&query=Slime');
    expect(search.status).toBe(200);
    expect(search.body.items.some((i: { name: string }) => i.name === 'Slime')).toBe(true);
  });

  it('reads, updates, and applies palette to Arena Settings (*_settings.txt & *_arena.txt)', async () => {
    const getRes = await request(app).get('/api/settings');
    expect(getRes.status).toBe(200);
    expect(getRes.body.data.settings.palette).toBe(5);

    const palRes = await request(app).post('/api/settings/palette').send({
      palette: 18,
      fadePalette: 14,
      fadeStrength: 0.3,
      effectColorA: 7,
      effectColorB: 15,
    });
    expect(palRes.status).toBe(200);
    expect(palRes.body.data.settings.palette).toBe(18);
    expect(palRes.body.data.settings.fadePalette).toEqual({ palette: 14, strengths: [0.3] });
    expect(palRes.body.data.settings.effectColorA).toBe(7);
    expect(palRes.body.data.settings.effectColorB).toBe(15);

    // Add a MultiplayerItem via PUT /api/settings
    const updatedSettings = {
      ...palRes.body.data.settings,
      placedObjects: [
        {
          id: 'po-0',
          type: 'MultiplayerItem',
          x: 420,
          y: 360,
          rawData: '',
          multiplayerItem: { itemType: 'ExplosiveSpear', handleX: 17, handleY: -10, chance: 0.5 },
        },
      ],
    };
    const putRes = await request(app).put('/api/settings').send({ settings: updatedSettings });
    expect(putRes.status).toBe(200);
    expect(putRes.body.data.settings.placedObjects).toHaveLength(1);
    expect(putRes.body.data.rawSettings).toContain('MultiplayerItem><420><360><ExplosiveSpear~17~-10~0.5');
  });

  it('runs lint, playtest, snapshots, semantic diff, snapshot restore, pins, UAT, logs, and bridge status', async () => {
    const lintRes = await request(app).post('/api/lint');
    expect(lintRes.status).toBe(200);
    expect(typeof lintRes.body.lint.errorCount).toBe('number');

    const playRes = await request(app).post('/api/playtest');
    expect(playRes.status).toBe(200);
    expect(playRes.body.playtest.available).toBe(true);

    // Snapshots & semantic diff
    const snapsRes = await request(app).get('/api/snapshots');
    expect(snapsRes.status).toBe(200);
    const snapCount = snapsRes.body.snapshots.length;
    expect(snapCount).toBeGreaterThanOrEqual(2);

    const oldestId = snapsRes.body.snapshots[snapCount - 1].id;
    const diffRes = await request(app).post('/api/snapshots/diff').send({ beforeSnapshotId: oldestId });
    expect(diffRes.status).toBe(200);
    expect(diffRes.body.diff.identical).toBe(false);
    expect(diffRes.body.diff.geometryChanges.totalChangedCells).toBeGreaterThan(0);

    // Restore oldest snapshot
    const restoreRes = await request(app).post('/api/snapshots/restore').send({ snapshotId: oldestId });
    expect(restoreRes.status).toBe(200);
    expect(restoreRes.body.room.effects).toHaveLength(0);

    // Feedback pins full lifecycle
    const pinAdd = await request(app).post('/api/pins').send({
      action: 'add',
      x: 24,
      y: 18,
      layer: 1,
      category: 'lighting',
      text: 'Add sun shaft over main bridge',
    });
    expect(pinAdd.status).toBe(200);
    const pinId = pinAdd.body.pin.id;

    const pinPatch = await request(app).patch(`/api/pins/${pinId}`).send({
      action: 'resolve',
      resolutionNote: 'Added angled shaft',
    });
    expect(pinPatch.status).toBe(200);
    expect(pinPatch.body.pin.status).toBe('resolved');

    const pinDel = await request(app).delete(`/api/pins/${pinId}`);
    expect(pinDel.status).toBe(200);
    expect(pinDel.body.pins).toHaveLength(0);

    // UAT checklist
    const uatGet = await request(app).get('/api/uat');
    expect(uatGet.status).toBe(200);
    expect(uatGet.body.uat.modType).toBe('arena');
    const firstUatId = uatGet.body.uat.items[0].id;

    const uatToggle = await request(app).post('/api/uat').send({ action: 'toggle', id: firstUatId });
    expect(uatToggle.status).toBe(200);
    expect(uatToggle.body.item.status).toBe('pass');

    // Logs & Bridge status
    const logsRes = await request(app).get('/api/logs?tail=20');
    expect(logsRes.status).toBe(200);
    expect(logsRes.body.ok).toBe(true);

    const bridgeRes = await request(app).get('/api/bridge/status');
    expect(bridgeRes.status).toBe(200);
    expect(typeof bridgeRes.body.bridge.connected).toBe('boolean');

    const bridgeSync = await request(app).post('/api/bridge/sync').send({ action: 'status' });
    expect(bridgeSync.status).toBe(200);
    expect(bridgeSync.body.ok).toBe(true);
  });

  it('stitches Panorama PNG, serves confined /api/screen, lists palettes, and packages 426x240 + 100x50 thumbnails on deploy', async () => {
    const renderedDir = path.join(projectsRoot, 'test-belfry', 'rendered');
    fs.mkdirSync(renderedDir, { recursive: true });

    // Create a valid synthetic 140x80 Drizzle screen PNG for fast panorama + thumbnail testing
    const sw = 140;
    const sh = 80;
    const rgb = new Uint8Array(sw * sh * 3);
    for (let i = 0; i < sw * sh; i++) {
      // Encoded Rain World sunlit L1 pixel (R=125, G=1, B=180)
      rgb[i * 3] = 125;
      rgb[i * 3 + 1] = 1;
      rgb[i * 3 + 2] = 180;
    }
    fs.writeFileSync(path.join(renderedDir, 'test_belfry_1.png'), encodePng(sw, sh, 3, rgb));

    const screensRes = await request(app).get('/api/screens');
    expect(screensRes.status).toBe(200);
    expect(screensRes.body.screens.some((s: { file: string }) => s.file === 'test_belfry_1.png')).toBe(true);

    // Panorama stitch
    const panRes = await request(app).post('/api/panorama').send({ applyPalette: false });
    expect(panRes.status).toBe(200);
    expect(panRes.body.rawFile).toBe('test_belfry_panorama.png');
    expect(panRes.body.width).toBe(sw);
    expect(panRes.body.height).toBe(sh);

    // Serve stitched PNG
    const imgRes = await request(app).get(`/api/screen?file=${encodeURIComponent(panRes.body.rawFile)}`);
    expect(imgRes.status).toBe(200);
    expect(imgRes.headers['content-type']).toContain('image/png');

    // Palettes list
    const palsRes = await request(app).get('/api/palettes');
    expect(palsRes.status).toBe(200);
    expect(Array.isArray(palsRes.body.indices)).toBe(true);
    if (palsRes.body.indices.includes(0)) {
      const pal0 = await request(app).get('/api/palette/0');
      expect(pal0.status).toBe(200);
      expect(pal0.body.swatches).toBeTruthy();
    }

    // Dry-run package (deploy: false -> generates 426x240 mod thumbnail & 100x50 arena thumb without touching Rain World)
    const depRes = await request(app).post('/api/deploy').send({
      deploy: false,
      generateThumbnail: true,
    });
    expect(depRes.status).toBe(200);
    expect(depRes.body.ok).toBe(true);
    expect(depRes.body.modType).toBe('arena');
    expect(depRes.body.deployedPath).toBeNull();
    expect(depRes.body.thumbnailGenerated).toHaveLength(2);
    expect(depRes.body.thumbnailGenerated.some((t: { width: number; height: number }) => t.width === 426 && t.height === 240)).toBe(true);
    expect(depRes.body.thumbnailGenerated.some((t: { width: number; height: number }) => t.width === 100 && t.height === 50)).toBe(true);
  });

  it('enforces strict security path confinement, read-only dir blocks, loopback-only host, and ZERO region endpoints', async () => {
    // 1. Reject traversal on /api/screen
    const trav = await request(app).get('/api/screen?file=../../package.json');
    expect(trav.status).toBe(400);

    // 2. Reject opening files outside workspace
    const outside = await request(app)
      .post('/api/project/open')
      .send({ roomPath: path.resolve(WORKSPACE_ROOT, '..', 'secret.txt') });
    expect(outside.status).toBe(403);

    // 3. Reject opening/editing inside protected read-only directories
    const rwCore = await request(app)
      .post('/api/project/open')
      .send({ projectDir: path.join(WORKSPACE_ROOT, 'Rain World') });
    expect(rwCore.status).toBe(403);

    const refMod = await request(app)
      .post('/api/project/open')
      .send({ projectDir: path.join(WORKSPACE_ROOT, 'Rain_Garden') });
    expect(refMod.status).toBe(403);

    const rainedSrc = await request(app)
      .post('/api/project/open')
      .send({ projectDir: path.join(WORKSPACE_ROOT, 'rained') });
    expect(rainedSrc.status).toBe(403);

    // 4. Reject world_XX.txt region file
    const worldFile = await request(app)
      .post('/api/project/open')
      .send({ roomPath: path.join(tmpRoot, 'world_XX.txt') });
    expect(worldFile.status).toBe(400);

    // 5. Confirm ZERO region/world API routes exist
    expect((await request(app).get('/api/region')).status).toBe(404);
    expect((await request(app).get('/api/world')).status).toBe(404);
    expect((await request(app).post('/api/region/validate')).status).toBe(404);

    // 6. CLI arg & loopback host enforcement
    const parsed = parseCliArgs(
      ['--port', '4199', '--host', '127.0.0.1', '--room', 'demo.txt', '--project', 'proj', '--rendered', 'ren', '--workflow', 'wf'],
      {}
    );
    expect(parsed).toEqual({
      port: 4199,
      host: '127.0.0.1',
      roomPath: 'demo.txt',
      projectDir: 'proj',
      renderedDir: 'ren',
      workflowDir: 'wf',
    });

    const parsedEnv = parseCliArgs([], {
      PORT: '4205',
      ARENA_STUDIO_ROOM: 'env_room.txt',
    });
    expect(parsedEnv.port).toBe(4205);
    expect(parsedEnv.roomPath).toBe('env_room.txt');

    expect(() => assertLoopbackHost('0.0.0.0')).toThrow();
    expect(() => assertLoopbackHost('192.168.1.5')).toThrow();
  });
});
