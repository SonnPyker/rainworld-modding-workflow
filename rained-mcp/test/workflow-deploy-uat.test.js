import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { encodePng, decodePng } from '../src/png.js';
import { resolveConfig } from '../src/config.js';
import { Level } from '../src/level/model.js';
import { saveLevel } from '../src/level/format.js';
import {
  WORKFLOW_STAGES,
  initWorkflow,
  getWorkflowStatus,
  advanceWorkflowStage,
  manageFeedbackPins,
  manageUatChecklist,
} from '../src/workflow/state.js';
import {
  VALID_MOD_TYPES,
  parseArenaSettingsPaletteText,
  parseArenaSettingsPalette,
  generateUatChecklist,
  packageAndDeployMod,
  inspectRainWorldLogs,
} from '../src/workflow/deploy_uat.js';
import { invokeTool } from '../src/tools/index.js';

function createSyntheticScreenPng(width = 140, height = 80) {
  const rgb = new Uint8Array(width * height * 3);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const idx = (y * width + x) * 3;
      rgb[idx] = (x * 2) & 255;
      rgb[idx + 1] = (y * 3) & 255;
      rgb[idx + 2] = 120;
    }
  }
  return encodePng(width, height, 3, rgb);
}

test('workflow/state.js: full 6-stage lifecycle, feedback pins, bridge pin import dedup, and UAT checklist', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'rained-workflow-test-'));
  const projDir = path.join(tmpDir, 'my-arena-mod');
  const tmpBridge = path.join(tmpDir, 'bridge');
  fs.mkdirSync(projDir, { recursive: true });

  try {
    // Uninitialized status
    const uninit = getWorkflowStatus(projDir);
    assert.equal(uninit.initialized, false);

    // Init
    const initRes = initWorkflow(projDir, {
      modId: 'author.test_arena',
      modName: 'Test Arena',
      modType: 'arena',
      biome: 'Outskirts',
      palette: 0,
      rooms: ['test_arena'],
    });
    assert.equal(initRes.initialized, true);
    assert.equal(initRes.state.currentStage, '0_spec');
    assert.ok(initRes.uat.items.length >= 4);

    // Advance stages with gate approval & artifacts
    const adv1 = advanceWorkflowStage(projDir, {
      stage: 'next',
      gateApproved: true,
      notes: 'Spec confirmed',
      artifacts: ['mockup.png'],
    });
    assert.equal(adv1.previousStage, '0_spec');
    assert.equal(adv1.currentStage, '1_mockup');
    assert.equal(adv1.state.gates['0_spec'].approved, true);

    const adv2 = await invokeTool('rained_workflow_state', {
      projectDir: projDir,
      action: 'advance',
      stage: '4_coedit',
      gateApproved: true,
      gateStage: '1_mockup',
      notes: 'Gate #1 approved',
    });
    assert.equal(adv2.currentStage, '4_coedit');

    // Feedback pins: add, list, resolve, delete via MCP tool (flat args & pinAction alias)
    const pinAdd = await invokeTool('rained_workflow_state', {
      projectDir: projDir,
      action: 'pins',
      pinAction: 'add',
      x: 24,
      y: 18,
      layer: 2,
      category: 'lighting',
      text: 'Add sun shaft here',
    });
    assert.equal(pinAdd.total, 1);
    const pinId = pinAdd.pin.id;

    const pinRes = await invokeTool('rained_workflow_state', {
      projectDir: projDir,
      action: 'pins',
      pinAction: 'resolve',
      pinId,
      resolutionNote: 'Added 28deg sun shaft',
    });
    assert.equal(pinRes.pin.status, 'resolved');

    // Bridge pin import + deduplication
    const eventsDir = path.join(tmpBridge, 'events');
    fs.mkdirSync(eventsDir, { recursive: true });
    fs.writeFileSync(
      path.join(eventsDir, 'ev_001.json'),
      JSON.stringify({ id: 'br-pin-1', type: 'user_pin', x: 40, y: 15, layer: 1, levelName: 'test_arena', timestamp: 1700000100 }),
      'utf8'
    );

    const imp1 = manageFeedbackPins(projDir, {
      action: 'import_bridge',
      bridgeConfig: { bridgeDir: tmpBridge },
      clearBridgeEvents: false,
    });
    assert.equal(imp1.importedCount, 1);
    assert.equal(imp1.skippedDuplicates, 0);

    // Second import without clearing should skip duplicate
    const imp2 = manageFeedbackPins(projDir, {
      action: 'import_bridge',
      bridgeConfig: { bridgeDir: tmpBridge },
      clearBridgeEvents: true,
    });
    assert.equal(imp2.importedCount, 0);
    assert.equal(imp2.skippedDuplicates, 1);

    // Delete original pin
    const delRes = manageFeedbackPins(projDir, { action: 'delete', pinId });
    assert.equal(delRes.deleted, true);

    // UAT checklist update + reset + verify all 5 mod types generate checklists
    const uatList = manageUatChecklist(projDir, { action: 'list' });
    const firstId = uatList.items[0].id;
    const uatUpd = await invokeTool('rained_workflow_state', {
      projectDir: projDir,
      action: 'uat',
      uatAction: 'update',
      itemId: firstId,
      status: 'pass',
      notes: 'Verified in game',
    });
    assert.equal(uatUpd.item.status, 'pass');
    assert.equal(uatUpd.summary.pass, 1);

    const uatReset = manageUatChecklist(projDir, { action: 'reset' });
    assert.equal(uatReset.summary.pass, 0);

    for (const modType of VALID_MOD_TYPES) {
      const items = generateUatChecklist(modType, { modId: `test.${modType}` });
      assert.ok(items.length >= 4, `Expected >= 4 UAT items for ${modType}`);
    }

    assert.equal(WORKFLOW_STAGES.length, 6);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('workflow/deploy_uat.js: Arena thumbnail + fake-RW safe deploy, Region parity, and vanilla DLC guard refusal', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'rained-deploy-test-'));
  const fakeRwDir = path.join(tmpDir, 'FakeRainWorld');
  fs.mkdirSync(path.join(fakeRwDir, 'RainWorld_Data', 'StreamingAssets', 'mods'), { recursive: true });

  try {
    // 1. Arena mod packaging + 426x240 thumbnail + safe deploy to FAKE Rain World dir
    const arenaProj = path.join(tmpDir, 'arena-proj');
    const arenaMod = path.join(arenaProj, 'mod');
    const arenaLevels = path.join(arenaMod, 'levels');
    fs.mkdirSync(arenaLevels, { recursive: true });
    fs.writeFileSync(
      path.join(arenaMod, 'modinfo.json'),
      JSON.stringify({
        id: 'test.safe_arena',
        name: 'Safe Arena',
        version: '1.0.0',
        authors: 'Tester',
        description: 'Synthetic test arena',
        target_game_version: 'v1.11.8',
        tags: ['Arenas'],
      }),
      'utf8'
    );
    fs.writeFileSync(path.join(arenaLevels, 'safe_arena_1.png'), createSyntheticScreenPng());
    fs.writeFileSync(path.join(arenaLevels, 'safe_arena_settings.txt'), 'Palette: 0\n', 'utf8');

    const pkgRes = await invokeTool('rained_mod_package', {
      projectDir: arenaProj,
      deploy: true,
      rainWorldDir: fakeRwDir,
    });
    assert.equal(pkgRes.ok, true, `Errors: ${pkgRes.errors.join('; ')}`);
    assert.equal(pkgRes.modType, 'arena');
    assert.ok(pkgRes.thumbnailGenerated.length >= 2);

    const modThumbPath = path.join(arenaMod, 'thumbnail.png');
    const arenaThumbPath = path.join(arenaLevels, 'safe_arena_thumb.png');
    assert.ok(fs.existsSync(modThumbPath));
    assert.ok(fs.existsSync(arenaThumbPath));
    const decThumb = decodePng(fs.readFileSync(modThumbPath));
    assert.equal(decThumb.width, 426);
    assert.equal(decThumb.height, 240);
    const decArenaThumb = decodePng(fs.readFileSync(arenaThumbPath));
    assert.equal(decArenaThumb.width, 100);
    assert.equal(decArenaThumb.height, 50);

    const expectedDeployed = path.join(fakeRwDir, 'RainWorld_Data', 'StreamingAssets', 'mods', 'test.safe_arena');
    assert.equal(pkgRes.deployedPath, expectedDeployed);
    assert.ok(fs.existsSync(path.join(expectedDeployed, 'modinfo.json')));
    assert.ok(fs.existsSync(path.join(expectedDeployed, 'thumbnail.png')));
    assert.ok(fs.existsSync(path.join(expectedDeployed, 'levels', 'safe_arena_thumb.png')));
    const decDeployedArenaThumb = decodePng(
      fs.readFileSync(path.join(expectedDeployed, 'levels', 'safe_arena_thumb.png'))
    );
    assert.equal(decDeployedArenaThumb.width, 100);
    assert.equal(decDeployedArenaThumb.height, 50);

    // 2. Vanilla DLC ID guard refusal ('watcher' & 'moreslugcats' & path traversal)
    const badModDir = path.join(tmpDir, 'bad-dlc-mod');
    fs.mkdirSync(badModDir, { recursive: true });
    fs.writeFileSync(
      path.join(badModDir, 'modinfo.json'),
      JSON.stringify({ id: 'watcher', name: 'Evil Overwrite', version: '1.0.0' }),
      'utf8'
    );
    const badRes = packageAndDeployMod(badModDir, { deploy: true, rainWorldDir: fakeRwDir });
    assert.equal(badRes.ok, false);
    assert.equal(badRes.deployedPath, null);
    assert.ok(badRes.errors.some((e) => /protected/i.test(e)));

    // Explicit forceDeploy with protected deployFolderName must throw!
    assert.throws(
      () => packageAndDeployMod(arenaProj, { deploy: true, forceDeploy: true, deployFolderName: 'moreslugcats', rainWorldDir: fakeRwDir }),
      /protected/i
    );
    assert.throws(
      () => packageAndDeployMod(arenaProj, { deploy: true, forceDeploy: true, deployFolderName: '../escape', rainWorldDir: fakeRwDir }),
      /invalid target mod folder/i
    );

    // 3. Region mod parity check inside packageAndDeployMod
    const regProj = path.join(tmpDir, 'reg-proj');
    const regWorldDir = path.join(regProj, 'mod', 'world', 'zz');
    const regRoomsDir = path.join(regProj, 'mod', 'world', 'zz-rooms');
    fs.mkdirSync(regWorldDir, { recursive: true });
    fs.mkdirSync(regRoomsDir, { recursive: true });
    fs.writeFileSync(
      path.join(regProj, 'mod', 'modinfo.json'),
      JSON.stringify({ id: 'test.zz_region', name: 'ZZ Region', version: '1.0.0', target_game_version: 'v1.11.8', priorities: ['watcher'] }),
      'utf8'
    );
    fs.writeFileSync(
      path.join(regWorldDir, 'world_zz.txt'),
      ['ROOMS', 'ZZ_A01 : DISCONNECTED', 'END ROOMS'].join('\n'),
      'utf8'
    );
    const regRoom = Level.createDefault({ name: 'ZZ_A01', width: 72, height: 43, preset: 'empty_box' });
    regRoom.applyBatch([
      { op: 'build_shortcut', entranceX: 16, entranceY: 30, openSide: 'right', endpointType: 'entrance', length: 3 },
    ]);
    saveLevel(regRoom, path.join(regRoomsDir, 'ZZ_A01.txt'));

    const regRes = packageAndDeployMod(regProj, { deploy: false, rainWorldDir: fakeRwDir });
    assert.equal(regRes.ok, true, `Region errors: ${regRes.errors.join('; ')}`);
    assert.equal(regRes.modType, 'region');
    assert.ok(regRes.checks.some((c) => c.name === 'region_zz' && c.ok === true));
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('workflow/deploy_uat.js: parseArenaSettingsPalette & EffectColorA/B + FadePalette thumbnail rendering (426x240 + 100x50)', () => {
  // 1. Unit assertions for parseArenaSettingsPaletteText (multi-screen fade, defaults, negative/empty)
  const parsedMulti = parseArenaSettingsPaletteText([
    'Template: NONE',
    'Palette: 18',
    'EffectColorA: 7',
    'EffectColorB: 15',
    'FadePalette: 14, 0.08, 0.18, 0.78, 0.46',
  ].join('\n'));
  assert.equal(parsedMulti.palette, 18);
  assert.equal(parsedMulti.fadePalette, 14);
  assert.equal(parsedMulti.fadeStrength, 0.08);
  assert.deepEqual(parsedMulti.fadeStrengths, [0.08, 0.18, 0.78, 0.46]);
  assert.equal(parsedMulti.effectColorA, 7);
  assert.equal(parsedMulti.effectColorB, 15);
  assert.deepEqual(parsedMulti.found, {
    palette: true,
    fadePalette: true,
    effectColorA: true,
    effectColorB: true,
  });

  const parsedFallback = parseArenaSettingsPaletteText([
    'Template: NONE',
    'EffectColorA: -1',
    'EffectColorB: ',
  ].join('\n'));
  assert.equal(parsedFallback.palette, 0);
  assert.equal(parsedFallback.fadePalette, null);
  assert.equal(parsedFallback.fadeStrength, 0);
  assert.deepEqual(parsedFallback.fadeStrengths, []);
  assert.equal(parsedFallback.effectColorA, 1);
  assert.equal(parsedFallback.effectColorB, 4);
  assert.deepEqual(parsedFallback.found, {
    palette: false,
    fadePalette: false,
    effectColorA: false,
    effectColorB: false,
  });

  // 2. End-to-end packaging with synthetic palette7 + palette14 + effectcolors.png proving *_settings.txt drives colors
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'rained-thumb-pal-test-'));
  const fakeRwDir = path.join(tmpDir, 'FakeRW');
  const palettesDir = path.join(fakeRwDir, 'RainWorld_Data', 'StreamingAssets', 'palettes');
  fs.mkdirSync(palettesDir, { recursive: true });

  const makeSolidPalette = (r, g, b) => {
    const data = new Uint8Array(32 * 16 * 3);
    for (let i = 0; i < 32 * 16; i++) {
      data[i * 3] = r;
      data[i * 3 + 1] = g;
      data[i * 3 + 2] = b;
    }
    return encodePng(32, 16, 3, data);
  };

  // palette7 = dark blue, palette14 = bright green (50% fade -> distinct teal)
  fs.writeFileSync(path.join(palettesDir, 'palette7.png'), makeSolidPalette(20, 40, 120));
  fs.writeFileSync(path.join(palettesDir, 'palette14.png'), makeSolidPalette(20, 200, 120));

  // effectcolors.png (44x4): default indices 1/4 are dark gray, custom EffectColorA=6 is pure red, EffectColorB=15 is pure yellow
  const ecW = 44;
  const ecH = 4;
  const ecRgb = new Uint8Array(ecW * ecH * 3);
  const paintEc = (idx, r, g, b) => {
    for (let y = 0; y < ecH; y++) {
      for (let dx = 0; dx < 2; dx++) {
        const off = (y * ecW + idx * 2 + dx) * 3;
        ecRgb[off] = r;
        ecRgb[off + 1] = g;
        ecRgb[off + 2] = b;
      }
    }
  };
  paintEc(1, 30, 30, 30);
  paintEc(4, 30, 30, 30);
  paintEc(6, 250, 10, 10);
  paintEc(15, 250, 240, 10);
  fs.writeFileSync(path.join(palettesDir, 'effectcolors.png'), encodePng(ecW, ecH, 3, ecRgb));

  try {
    const projDir = path.join(tmpDir, 'ec-arena');
    const modDir = path.join(projDir, 'mod');
    const levelsDir = path.join(modDir, 'levels');
    fs.mkdirSync(levelsDir, { recursive: true });
    fs.writeFileSync(
      path.join(modDir, 'modinfo.json'),
      JSON.stringify({ id: 'test.ec_arena', name: 'EC Arena', version: '1.0.0', target_game_version: 'v1.11.8', tags: ['Arenas'] }),
      'utf8'
    );
    const settingsPath = path.join(levelsDir, 'ec_arena_settings.txt');
    fs.writeFileSync(
      settingsPath,
      ['Template: NONE', 'Palette: 7', 'FadePalette: 14, 0.5', 'EffectColorA: 6', 'EffectColorB: 15'].join('\n'),
      'utf8'
    );
    const fromDisk = parseArenaSettingsPalette(settingsPath);
    assert.equal(fromDisk.palette, 7);
    assert.equal(fromDisk.effectColorA, 6);
    assert.equal(fromDisk.effectColorB, 15);

    // Drizzle-encoded 200x100 screen: left half = EffectColorA (g=1, b=255), right half = EffectColorB (g=2, b=255), sunlit L1 (r=122)
    const scrW = 200;
    const scrH = 100;
    const scrRgb = new Uint8Array(scrW * scrH * 3);
    for (let y = 0; y < scrH; y++) {
      for (let x = 0; x < scrW; x++) {
        const off = (y * scrW + x) * 3;
        scrRgb[off] = 122; // sunlit depth=1 shadeGroup=1
        scrRgb[off + 1] = x < scrW / 2 ? 1 : 2; // EffectColorA on left, EffectColorB on right
        scrRgb[off + 2] = 255; // full effect blend
      }
    }
    fs.writeFileSync(path.join(levelsDir, 'ec_arena_1.png'), encodePng(scrW, scrH, 3, scrRgb));

    const res = packageAndDeployMod(projDir, { deploy: false, rainWorldDir: fakeRwDir });
    assert.equal(res.ok, true, `Errors: ${res.errors.join('; ')}`);

    const thumbCheck = res.checks.find((c) => c.name === 'arena_thumbnail');
    assert.ok(thumbCheck && thumbCheck.ok);
    assert.equal(thumbCheck.width, 426);
    assert.equal(thumbCheck.height, 240);
    assert.equal(thumbCheck.arenaThumbWidth, 100);
    assert.equal(thumbCheck.arenaThumbHeight, 50);
    assert.equal(thumbCheck.paletteSettings.palette, 7);
    assert.equal(thumbCheck.paletteSettings.fadePalette, 14);
    assert.equal(thumbCheck.paletteSettings.effectColorA, 6);
    assert.equal(thumbCheck.paletteSettings.effectColorB, 15);

    const modThumb = decodePng(fs.readFileSync(path.join(modDir, 'thumbnail.png')));
    const arenaThumb = decodePng(fs.readFileSync(path.join(levelsDir, 'ec_arena_thumb.png')));
    assert.equal(modThumb.width, 426);
    assert.equal(modThumb.height, 240);
    assert.equal(arenaThumb.width, 100);
    assert.equal(arenaThumb.height, 50);

    // Sample left (x=20, y=25) -> should be bright red from EffectColorA=6 (NOT gray from hardcoded 1)
    const leftOff = (25 * arenaThumb.width + 20) * arenaThumb.channels;
    assert.ok(arenaThumb.data[leftOff] > 220, `Expected red R>220 from EffectColorA=6, got ${arenaThumb.data[leftOff]}`);
    assert.ok(arenaThumb.data[leftOff + 1] < 40, `Expected red G<40 from EffectColorA=6, got ${arenaThumb.data[leftOff + 1]}`);

    // Sample right (x=80, y=25) -> should be bright yellow from EffectColorB=15 (NOT gray from hardcoded 4)
    const rightOff = (25 * arenaThumb.width + 80) * arenaThumb.channels;
    assert.ok(arenaThumb.data[rightOff] > 220, `Expected yellow R>220 from EffectColorB=15, got ${arenaThumb.data[rightOff]}`);
    assert.ok(arenaThumb.data[rightOff + 1] > 210, `Expected yellow G>210 from EffectColorB=15, got ${arenaThumb.data[rightOff + 1]}`);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('workflow/deploy_uat.js: inspectRainWorldLogs parses errors, exceptions, filters, and read-only real logs', async () => {
  const tmpRw = fs.mkdtempSync(path.join(os.tmpdir(), 'rained-logs-test-'));
  try {
    fs.mkdirSync(path.join(tmpRw, 'BepInEx'), { recursive: true });
    fs.writeFileSync(
      path.join(tmpRw, 'BepInEx', 'LogOutput.log'),
      [
        '[Info   :   BepInEx] Loading [AuthorMod 1.0.0]',
        '[Warning: AuthorMod] World Checksum INCORRECT for zz',
        '[Error  : AuthorMod] NullReferenceException: Object reference not set',
        '  at AuthorMod.Plugin.OnModsInit () [0x00010] in <mod.dll>:0',
        '[Info   : OtherMod] Totally unrelated info line',
      ].join('\n'),
      'utf8'
    );
    fs.writeFileSync(
      path.join(tmpRw, 'exceptionLog.txt'),
      ['MissingMethodException: Method not found: RainWorldGame.Win', '  at AuthorMod.Hooks.WinHook ()'].join('\n'),
      'utf8'
    );

    const allLogs = inspectRainWorldLogs({ rainWorldDir: tmpRw });
    assert.equal(allLogs.health, 'errors');
    assert.ok(allLogs.errorCount >= 2);
    assert.ok(allLogs.warningCount >= 1);
    assert.ok(allLogs.exceptionCount >= 2);

    // Filter via MCP tool with modId + onlyErrors
    const modErrors = await invokeTool('rained_log_inspect', {
      rainWorldDir: tmpRw,
      modId: 'AuthorMod',
      onlyErrors: true,
      tail: 10,
    });
    assert.equal(modErrors.health, 'errors');
    assert.ok(modErrors.matchedLines.every((l) => l.level === 'error'));
    assert.ok(modErrors.matchedLines.some((l) => l.text.includes('NullReferenceException')));

    // Filter for unrelated clean mod -> health clean
    const cleanMod = inspectRainWorldLogs({ rainWorldDir: tmpRw, modId: 'OtherMod' });
    assert.equal(cleanMod.health, 'clean');
    assert.equal(cleanMod.matchedLines.length, 1);

    // Read-only sanity check against real workspace Rain World dir (if present)
    const cfg = resolveConfig();
    if (cfg.rainWorldDir) {
      const realLogs = inspectRainWorldLogs({ rainWorldDir: cfg.rainWorldDir, tail: 5 });
      assert.ok(['clean', 'warnings', 'errors'].includes(realLogs.health));
      assert.equal(realLogs.filesChecked.length, 3);
    }
  } finally {
    fs.rmSync(tmpRw, { recursive: true, force: true });
  }
});
