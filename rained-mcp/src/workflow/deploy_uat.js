import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { resolveConfig } from '../config.js';
import { decodePng, encodePng } from '../png.js';
import { loadWorldFile, validateWorld } from '../region/world.js';
import { renderPalettePreview } from '../render/preview.js';

export const PROTECTED_VANILLA_MOD_IDS = new Set([
  'watcher',
  'moreslugcats',
  'rwremix',
  'jollycoop',
  'expedition',
  'devtools',
]);

export const VALID_MOD_TYPES = ['arena', 'region', 'creature', 'slugcat', 'code_plugin'];

function writeJsonAtomic(filePath, data) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  const tmpPath = `${filePath}.${process.pid}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(data, null, 2) + '\n', 'utf8');
  fs.renameSync(tmpPath, filePath);
}

function toRgbBuffer(img) {
  const { width, height, channels, data } = img;
  if (channels === 3) return data;
  const rgb = new Uint8Array(width * height * 3);
  for (let i = 0, p = 0; i < width * height; i++, p += 3) {
    const s = i * channels;
    if (channels === 1 || channels === 2) {
      const v = data[s];
      rgb[p] = v;
      rgb[p + 1] = v;
      rgb[p + 2] = v;
    } else {
      rgb[p] = data[s];
      rgb[p + 1] = data[s + 1];
      rgb[p + 2] = data[s + 2];
    }
  }
  return rgb;
}

/**
 * Pure-Node area-averaging box downsample (RGB 8-bit) with bilinear fallback for upscaling.
 */
function resizeRgb(srcRgb, srcW, srcH, dstW, dstH) {
  const out = new Uint8Array(dstW * dstH * 3);
  const scaleX = srcW / dstW;
  const scaleY = srcH / dstH;

  if (scaleX >= 1 && scaleY >= 1) {
    for (let ty = 0; ty < dstH; ty++) {
      const y0 = Math.floor(ty * scaleY);
      const y1 = Math.min(srcH, Math.max(y0 + 1, Math.floor((ty + 1) * scaleY)));
      for (let tx = 0; tx < dstW; tx++) {
        const x0 = Math.floor(tx * scaleX);
        const x1 = Math.min(srcW, Math.max(x0 + 1, Math.floor((tx + 1) * scaleX)));
        let r = 0;
        let g = 0;
        let b = 0;
        let n = 0;
        for (let py = y0; py < y1; py++) {
          let row = (py * srcW + x0) * 3;
          for (let px = x0; px < x1; px++) {
            r += srcRgb[row];
            g += srcRgb[row + 1];
            b += srcRgb[row + 2];
            row += 3;
            n++;
          }
        }
        const di = (ty * dstW + tx) * 3;
        out[di] = Math.round(r / n);
        out[di + 1] = Math.round(g / n);
        out[di + 2] = Math.round(b / n);
      }
    }
    return out;
  }

  // Bilinear fallback when upscaling or mixed aspect
  for (let ty = 0; ty < dstH; ty++) {
    const gy = (ty + 0.5) * scaleY - 0.5;
    const y0 = Math.max(0, Math.min(srcH - 1, Math.floor(gy)));
    const y1 = Math.max(0, Math.min(srcH - 1, y0 + 1));
    const wy = Math.max(0, Math.min(1, gy - y0));
    for (let tx = 0; tx < dstW; tx++) {
      const gx = (tx + 0.5) * scaleX - 0.5;
      const x0 = Math.max(0, Math.min(srcW - 1, Math.floor(gx)));
      const x1 = Math.max(0, Math.min(srcW - 1, x0 + 1));
      const wx = Math.max(0, Math.min(1, gx - x0));

      const i00 = (y0 * srcW + x0) * 3;
      const i10 = (y0 * srcW + x1) * 3;
      const i01 = (y1 * srcW + x0) * 3;
      const i11 = (y1 * srcW + x1) * 3;
      const di = (ty * dstW + tx) * 3;

      for (let c = 0; c < 3; c++) {
        const top = srcRgb[i00 + c] * (1 - wx) + srcRgb[i10 + c] * wx;
        const bot = srcRgb[i01 + c] * (1 - wx) + srcRgb[i11 + c] * wx;
        out[di + c] = Math.round(top * (1 - wy) + bot * wy);
      }
    }
  }
  return out;
}

/**
 * Stitches 1..4 RGB screens into a single grid canvas (1x1, 2x1, or 2x2).
 */
function stitchRgbScreens(screens) {
  if (screens.length === 1) return screens[0];
  const list = screens.slice(0, 4);
  const cols = list.length >= 2 ? 2 : 1;
  const rows = list.length >= 3 ? 2 : 1;
  const cellW = Math.max(...list.map((s) => s.width));
  const cellH = Math.max(...list.map((s) => s.height));
  const totalW = cellW * cols;
  const totalH = cellH * rows;
  const canvas = new Uint8Array(totalW * totalH * 3);

  for (let i = 0; i < list.length; i++) {
    const s = list[i];
    const col = i % cols;
    const row = Math.floor(i / cols);
    const ox = col * cellW;
    const oy = row * cellH;
    const srcRgb = (s.width === cellW && s.height === cellH)
      ? s.rgb
      : resizeRgb(s.rgb, s.width, s.height, cellW, cellH);

    for (let y = 0; y < cellH; y++) {
      const dstOff = ((oy + y) * totalW + ox) * 3;
      const srcOff = y * cellW * 3;
      canvas.set(srcRgb.subarray(srcOff, srcOff + cellW * 3), dstOff);
    }
  }
  return { width: totalW, height: totalH, rgb: canvas };
}

export function parseArenaSettingsPaletteText(txt) {
  const source = String(txt ?? '');
  const getMatch = (re) => {
    const m = source.match(re);
    return m ? m[1].trim() : null;
  };
  const parseFiniteInt = (val) => {
    if (val === null || val === '') return null;
    const n = Number(val);
    return Number.isFinite(n) ? Math.trunc(n) : null;
  };

  const palRaw = parseFiniteInt(getMatch(/^Palette:\s*([^\r\n]*)/im));
  const fadeStr = getMatch(/^FadePalette:\s*([^\r\n]*)/im);
  const ecARaw = parseFiniteInt(getMatch(/^EffectColorA:\s*([^\r\n]*)/im));
  const ecBRaw = parseFiniteInt(getMatch(/^EffectColorB:\s*([^\r\n]*)/im));

  let fadePalette = null;
  const fadeStrengths = [];
  if (fadeStr) {
    const parts = fadeStr.split(',').map((s) => s.trim()).filter((s) => s.length > 0);
    if (parts[0] !== undefined && Number.isFinite(Number(parts[0]))) {
      const fp = Math.trunc(Number(parts[0]));
      if (fp >= 0) fadePalette = fp;
    }
    for (let i = 1; i < parts.length; i++) {
      const v = Number(parts[i]);
      if (Number.isFinite(v)) {
        fadeStrengths.push(Math.max(0, Math.min(1, v)));
      }
    }
  }

  const hasEcA = ecARaw !== null && ecARaw >= 0;
  const hasEcB = ecBRaw !== null && ecBRaw >= 0;

  return {
    palette: palRaw !== null ? palRaw : 0,
    fadePalette,
    fadeStrength: fadeStrengths.length > 0 ? fadeStrengths[0] : 0,
    fadeStrengths,
    effectColorA: hasEcA ? ecARaw : 1,
    effectColorB: hasEcB ? ecBRaw : 4,
    found: {
      palette: palRaw !== null,
      fadePalette: fadePalette !== null,
      effectColorA: hasEcA,
      effectColorB: hasEcB,
    },
  };
}

export function parseArenaSettingsPalette(settingsPath) {
  if (!settingsPath || !fs.existsSync(settingsPath)) return null;
  try {
    const txt = fs.readFileSync(settingsPath, 'utf8');
    return parseArenaSettingsPaletteText(txt);
  } catch {
    return null;
  }
}

function findCsprojFiles(rootDir, maxDepth = 2) {
  const found = [];
  const skip = new Set(['node_modules', 'bin', 'obj', '.git', '.workflow', 'rendered']);
  const walk = (dir, depth) => {
    if (depth > maxDepth || !fs.existsSync(dir)) return;
    let entries;
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const ent of entries) {
      if (ent.isDirectory()) {
        if (!skip.has(ent.name.toLowerCase())) {
          walk(path.join(dir, ent.name), depth + 1);
        }
      } else if (ent.isFile() && ent.name.toLowerCase().endsWith('.csproj')) {
        found.push(path.join(dir, ent.name));
      }
    }
  };
  walk(rootDir, 0);
  return found;
}

function findWorldFiles(modDir) {
  const worldRoot = path.join(modDir, 'world');
  if (!fs.existsSync(worldRoot)) return [];
  const found = [];
  for (const ent of fs.readdirSync(worldRoot, { withFileTypes: true })) {
    if (!ent.isDirectory()) continue;
    const regDir = path.join(worldRoot, ent.name);
    const files = fs.readdirSync(regDir);
    for (const f of files) {
      if (/^world_[^.]+\.txt$/i.test(f)) {
        const regCode = f.slice(6, -4);
        const roomsDirCandidates = [
          path.join(worldRoot, `${ent.name}-rooms`),
          path.join(worldRoot, `${regCode}-rooms`),
          path.join(worldRoot, `${regCode.toLowerCase()}-rooms`),
          path.join(worldRoot, `${regCode.toUpperCase()}-rooms`),
        ];
        const roomsDir = roomsDirCandidates.find((d) => fs.existsSync(d)) || null;
        found.push({ regionDir: regDir, regionCode: regCode, worldPath: path.join(regDir, f), roomsDir });
      }
    }
  }
  return found;
}

function mirrorDirectory(srcDir, dstDir) {
  const skipNames = new Set(['.git', '.workflow', '.DS_Store', 'Thumbs.db']);
  fs.mkdirSync(dstDir, { recursive: true });

  const srcEntries = fs.readdirSync(srcDir, { withFileTypes: true })
    .filter((e) => !skipNames.has(e.name));
  const srcNames = new Set(srcEntries.map((e) => e.name));

  // Remove stale entries in dstDir not present in srcDir
  for (const dstEnt of fs.readdirSync(dstDir, { withFileTypes: true })) {
    if (!srcNames.has(dstEnt.name)) {
      fs.rmSync(path.join(dstDir, dstEnt.name), { recursive: true, force: true });
    }
  }

  let copiedFiles = 0;
  for (const ent of srcEntries) {
    const srcPath = path.join(srcDir, ent.name);
    const dstPath = path.join(dstDir, ent.name);
    if (ent.isDirectory()) {
      copiedFiles += mirrorDirectory(srcPath, dstPath);
    } else if (ent.isFile()) {
      fs.copyFileSync(srcPath, dstPath);
      copiedFiles++;
    }
  }
  return copiedFiles;
}

/**
 * Generates tailored, practical Rain World v1.11.8 (Watcher DLC) in-game UAT checklist items.
 */
export function generateUatChecklist(modType = 'arena', context = {}) {
  const type = VALID_MOD_TYPES.includes(String(modType).toLowerCase())
    ? String(modType).toLowerCase()
    : 'arena';
  const modLabel = context.modName || context.modId || 'this mod';
  const roomsLabel = Array.isArray(context.rooms) && context.rooms.length > 0
    ? ` (${context.rooms.slice(0, 4).join(', ')})`
    : '';

  const make = (id, phase, title, instructions, expected) => ({
    id,
    phase,
    title,
    instructions,
    expected,
    status: 'pending',
    notes: '',
  });

  if (type === 'arena') {
    return [
      make(
        'uat_remix_enable',
        'Remix & Metadata',
        'Enable mod cleanly in Remix menu',
        `Open Rain World v1.11.8 -> Remix -> enable "${modLabel}" and click Apply.`,
        'Mod card displays crisp thumbnail.png, correct name/version, and applies without checksum or missing-dependency errors.'
      ),
      make(
        'uat_arena_select',
        'Menu & Load',
        'Verify Arena thumbnail & level load',
        `Open Arena -> Competitive and Sandbox modes; locate the map${roomsLabel} and launch a match.`,
        'Map thumbnail (*_thumb.png) renders crisply in selector and the arena loads within 2 seconds with no freeze.'
      ),
      make(
        'uat_spawn_flow',
        'Playability',
        'Test all spawns, poles, pipes & water traversal',
        'Spawn in Sandbox/Competitive and test every player exit, shortcut pipe, vertical shaft, slope, and submerged passage.',
        'All spawns are unobstructed, shortcut tubes route accurately, and no softlock pits trap Slugcat.'
      ),
      make(
        'uat_devtools_visuals',
        'Visual Craft',
        'Inspect palette, Chiaroscuro lighting & shaders (DevTools O + H)',
        'Press O to enable DevTools and H to toggle collision/geometry overlay; inspect LightBeams, LightSources, decals, and L1/L2/L3 depth separation.',
        'Foreground L1 reads cleanly against L2/L3 backdrop, sunbeams align with lightmap shafts, and no visual artifacts appear.'
      ),
      make(
        'uat_arena_spawns',
        'Arena Gameplay',
        'Verify creature dens & MultiplayerItem placement',
        'Play 2+ Competitive rounds with wildlife enabled; observe creature den exits and spear/rock/power-item spawns.',
        'Creatures emerge cleanly from dens without getting stuck; weapons and items sit naturally on ledges.'
      ),
      make(
        'uat_audio_rain',
        'Atmosphere',
        'Verify ambient audio and rain/flood cycle',
        'Listen to OMNI/SPOT ambient audio and wait for (or fast-forward to) end-of-round rain/flood.',
        'Audio loops smoothly without clipping; water level and rain danger match *_settings.txt.'
      ),
      make(
        'uat_logs_clean',
        'Logs',
        'Inspect BepInEx & exception logs after exit',
        'Quit Rain World and run rained_log_inspect on BepInEx/LogOutput.log and exceptionLog.txt.',
        'Zero exceptions or mod-related errors in logs.'
      ),
    ];
  }

  if (type === 'region') {
    return [
      make(
        'uat_remix_enable',
        'Remix & Load',
        'Enable region mod & load without WorldLoader errors',
        `Enable "${modLabel}" in Remix (Watcher v1.11.8), click Apply, and enter the region${roomsLabel} (via Karma Gate or DevTools warp).`,
        'Region loads smoothly with no WorldLoader hang, missing room error, or thread crash.'
      ),
      make(
        'uat_gate_traversal',
        'World Connectivity',
        'Test Karma Gate transitions in both directions',
        'Cross each connecting GATE_XX_YY into and out of the region.',
        'Karma symbols, steam/water sequence, and gate lock requirements trigger properly both ways.'
      ),
      make(
        'uat_shelter_cycle',
        'Persistence',
        'Test Shelter hibernation & next-cycle wake-up',
        'Enter every SHELTER room, hibernate with sufficient food, reload into next cycle, and exit the shelter.',
        'Shelter closes cleanly without crushing Slugcat, saves cycle state, and reopens reliably.'
      ),
      make(
        'uat_pipe_parity',
        'World Connectivity',
        'Verify room-to-room pipe connections match world_XX.txt',
        'Traverse every room transition in the region graph and confirm entry/exit pipes pair symmetrically.',
        'No misrouted pipes, dead-end disconnected exits, or stuck transitions.'
      ),
      make(
        'uat_map_palettes',
        'Visuals & Map',
        'Check in-game Map (M) & subregion palette transitions',
        'Open the HUD map and walk across subregion borders; press O + H in DevTools to inspect palettes and room geometry.',
        'Map rooms align cleanly with map_XX.txt, subregions label properly, and palette/fade transitions read well.'
      ),
      make(
        'uat_creatures_dens',
        'Ecosystem',
        'Verify creature spawns, dens & lineages',
        'Observe creatures in rooms declared under CREATURES / LINEAGE in world_XX.txt.',
        'Creatures spawn from valid den indices and navigate terrain without pathfinding freezes.'
      ),
      make(
        'uat_timeline_compat',
        'Watcher v1.11.8',
        'Verify target Slugcat Timelines & Conditional Links',
        'Test loading the region across targeted campaigns (Survivor/Monk/Hunter/MSC/Watcher).',
        'Conditional links, exclusive rooms, and spawns match the intended SlugcatStats.Timeline.'
      ),
      make(
        'uat_logs_clean',
        'Logs',
        'Inspect BepInEx & exception logs after exit',
        'Run rained_log_inspect on BepInEx/LogOutput.log, exceptionLog.txt, and consoleLog.txt.',
        'Zero unhandled exceptions or WorldLoader/RoomPreparer errors.'
      ),
    ];
  }

  if (type === 'creature') {
    return [
      make(
        'uat_remix_sandbox',
        'Registration',
        'Verify Remix activation & Sandbox icon unlock',
        `Enable "${modLabel}" in Remix -> open Arena Sandbox and check the creature icon and tooltip.`,
        'Fisobs/custom creature icon displays cleanly in Sandbox selector with no missing atlas sprite.'
      ),
      make(
        'uat_spawn_graphics',
        'Visuals',
        'Spawn creature & verify IDrawable / SpriteLayers (v1.11.8)',
        'Spawn the creature in multiple Sandbox arenas with different palettes (dark, bright, flooded).',
        'Sprites render on valid v1.11.8 RoomCamera.SpriteLayers (15 layers), ApplyPalette reacts to room colors, no flickering.'
      ),
      make(
        'uat_locomotion_ai',
        'AI & Physics',
        'Test locomotion across floors, slopes, poles, shortcuts & water',
        'Observe creature pathfinding and body chunks across varied geometry and shortcut pipes.',
        'Creature traverses room smoothly without NaN positions, wall clipping, or infinite stuck loops.'
      ),
      make(
        'uat_combat_interaction',
        'Gameplay',
        'Test spear/rock combat, stun, death & predator/prey AI',
        'Hit the creature with rocks/spears, test grasping/bite mechanics, and spawn natural predators/prey alongside it.',
        'Hitboxes, damage/death states, and CreatureRelationships behave cleanly with no NullReferenceException.'
      ),
      make(
        'uat_multi_instance',
        'Stability',
        'Spawn 4+ instances simultaneously & test den exit/entry',
        'Spawn multiple instances at once (and test in a world_XX.txt den if configured) to catch shared-state bugs.',
        'Each instance maintains independent CWT/AI state with steady FPS.'
      ),
      make(
        'uat_disable_cleanup',
        'Lifecycle',
        'Verify clean mod disable & ExtEnum unregistration',
        'Disable the mod in Remix, apply, and re-enter Sandbox.',
        'No stale ExtEnum entries or lingering hooks crash the game.'
      ),
      make(
        'uat_logs_clean',
        'Logs',
        'Inspect BepInEx & exception logs after exit',
        'Run rained_log_inspect filtered by modId.',
        'Zero exceptions, hook errors, or sprite index warnings.'
      ),
    ];
  }

  if (type === 'slugcat') {
    return [
      make(
        'uat_story_select',
        'Menu & SlugBase',
        'Verify Story select portrait, colors & metadata',
        `Enable "${modLabel}" in Remix -> open Story mode and cycle to the custom Slugcat.`,
        'Select-screen art, name, description, food pips, and timeline badge display accurately.'
      ),
      make(
        'uat_campaign_start',
        'Campaign Start',
        'Start fresh campaign & verify v1.11.8 Timeline start room',
        'Start a new save slot and verify intro/start room, starting shelter, and region world loading.',
        'Loads cleanly using SlugcatStats.Timeline without Obsolete API crashes.'
      ),
      make(
        'uat_movement_abilities',
        'Gameplay',
        'Test custom stats, movement & unique abilities',
        'Test running, jumping, pouncing, swimming, spear throwing, eating, and all custom abilities.',
        'Abilities respond reliably without physics glitches or input lockups.'
      ),
      make(
        'uat_graphics_coop',
        'Visuals & Co-op',
        'Verify PlayerGraphics sprites & Jolly Co-op / Arena compatibility',
        'Test custom tail/cosmetics in Story, Arena, and 2-player Jolly Co-op.',
        'PlayerGraphics uses safe Array.Resize after orig; no sprite index collisions in Co-op.'
      ),
      make(
        'uat_save_hibernate',
        'Persistence',
        'Test hibernation, death, cycle save & reload',
        'Eat to full pips, hibernate in a shelter, quit to menu, and continue the save.',
        'Custom SaveData persists cleanly and RainWorldGame.Win(malnourished, fromWarpPoint) works without errors.'
      ),
      make(
        'uat_logs_clean',
        'Logs',
        'Inspect BepInEx & exception logs after exit',
        'Run rained_log_inspect filtered by modId.',
        'Zero exceptions or hook failures.'
      ),
    ];
  }

  // code_plugin
  return [
    make(
      'uat_plugin_load',
      'Bootstrap',
      'Verify BepInEx plugin load & v1.11.8 hook installation',
      `Enable "${modLabel}" in Remix, launch Rain World v1.11.8, and confirm plugin GUID loads in BepInEx/LogOutput.log.`,
      'Plugin initializes cleanly with zero TypeLoadException, MissingMethodException, or failed IL TryGotoNext logs.'
    ),
    make(
      'uat_remix_config',
      'Remix UI',
      'Test OptionInterface config menu & persistence (if applicable)',
      'Open Remix -> click the mod -> adjust config controls, click Apply, restart game, and re-check saved values.',
      'UI widgets lay out cleanly and settings persist across restarts.'
    ),
    make(
      'uat_core_feature',
      'Core Feature',
      'Verify primary mod mechanic in Story & Arena',
      'Exercise all hooked gameplay/shader/POM features in-game across multiple room transitions.',
      'Feature works as specified with no frame hitches, shader compile errors, or memory leaks.'
    ),
    make(
      'uat_mod_toggle',
      'Lifecycle',
      'Test disabling & re-enabling mod in Remix',
      'Disable the mod in Remix -> Apply -> re-enable -> Apply and enter a game session.',
      'OnModsInit guard and OnModsDisabled cleanup prevent duplicate hooks or stale ExtEnums.'
    ),
    make(
      'uat_logs_clean',
      'Logs',
      'Inspect BepInEx & exception logs after exit',
      'Run rained_log_inspect filtered by modId.',
      'Zero errors, warnings, or unhandled exceptions.'
    ),
  ];
}

/**
 * Packages, validates, optionally builds C# & generates thumbnails, and safely deploys a Rain World mod.
 * Strict guardrail: NEVER touches Rain World core files or vanilla DLC mod folders; only writes inside
 * <rainWorldDir>/RainWorld_Data/StreamingAssets/mods/<modId>/ when options.deploy === true.
 */
export function packageAndDeployMod(projectDir, options = {}) {
  const absProjectDir = path.resolve(projectDir);
  if (!fs.existsSync(absProjectDir)) {
    throw new Error(`Project directory does not exist: ${absProjectDir}`);
  }

  const cfg = resolveConfig({
    rainWorldDir: options.rainWorldDir,
    rainedDir: options.rainedDir,
    dataDir: options.dataDir,
  });

  const checks = [];
  const warnings = [];
  const errors = [];

  // 1. Discover project layout
  const subModDir = path.join(absProjectDir, 'mod');
  let modDir = null;
  if (fs.existsSync(path.join(subModDir, 'modinfo.json'))) {
    modDir = subModDir;
  } else if (fs.existsSync(path.join(absProjectDir, 'modinfo.json'))) {
    modDir = absProjectDir;
  } else if (fs.existsSync(subModDir) && fs.statSync(subModDir).isDirectory()) {
    modDir = subModDir;
  } else {
    modDir = absProjectDir;
  }

  const workDir = fs.existsSync(path.join(absProjectDir, 'work')) ? path.join(absProjectDir, 'work') : null;
  const renderedDir = fs.existsSync(path.join(absProjectDir, 'rendered')) ? path.join(absProjectDir, 'rendered') : null;
  const csprojFiles = findCsprojFiles(absProjectDir, 2);
  const modInfoPath = path.join(modDir, 'modinfo.json');

  // 2. Validate modinfo.json
  let modInfo = null;
  let modId = null;
  let modName = null;

  if (!fs.existsSync(modInfoPath)) {
    errors.push(`Missing modinfo.json in '${modDir}'`);
    checks.push({ name: 'modinfo', ok: false, message: `modinfo.json not found in ${modDir}` });
  } else {
    try {
      modInfo = JSON.parse(fs.readFileSync(modInfoPath, 'utf8'));
      if (!modInfo || typeof modInfo !== 'object' || Array.isArray(modInfo)) {
        throw new Error('modinfo.json root must be a JSON object');
      }
      modId = typeof modInfo.id === 'string' ? modInfo.id.trim() : '';
      modName = typeof modInfo.name === 'string' ? modInfo.name.trim() : '';
      const version = typeof modInfo.version === 'string' ? modInfo.version.trim() : '';

      if (!modId) {
        errors.push('modinfo.json is missing required string field "id"');
      } else {
        if (!/^[A-Za-z0-9._-]+$/.test(modId) || modId.includes('..')) {
          errors.push(`modinfo.json "id" ('${modId}') contains invalid characters; use only [A-Za-z0-9._-] without '..'`);
        }
        if (PROTECTED_VANILLA_MOD_IDS.has(modId.toLowerCase())) {
          errors.push(`modinfo.json "id" ('${modId}') collides with a protected Rain World vanilla/DLC folder`);
        }
      }

      if (!modName) errors.push('modinfo.json is missing required string field "name"');
      if (!version) warnings.push('modinfo.json is missing "version" (recommended e.g. "1.0.0")');

      if (modInfo.requirements !== undefined && !Array.isArray(modInfo.requirements)) {
        errors.push('modinfo.json "requirements" must be an array of mod IDs');
      }
      if (
        Array.isArray(modInfo.requirements) &&
        Array.isArray(modInfo.requirements_names) &&
        modInfo.requirements.length !== modInfo.requirements_names.length
      ) {
        warnings.push('modinfo.json "requirements" and "requirements_names" have different lengths');
      }

      // Watcher v1.11.8 checks
      if (!modInfo.target_game_version) {
        warnings.push('modinfo.json is missing "target_game_version" (recommended "v1.11.8" for Watcher DLC)');
      } else if (!String(modInfo.target_game_version).includes('1.11') && !String(modInfo.target_game_version).includes('1.10')) {
        warnings.push(`modinfo.json "target_game_version" is '${modInfo.target_game_version}' (current workspace target is v1.11.8)`);
      }

      const hasModifyDir = fs.existsSync(path.join(modDir, 'modify'));
      const priorities = Array.isArray(modInfo.priorities) ? modInfo.priorities : [];
      if ((hasModifyDir || fs.existsSync(path.join(modDir, 'world'))) && priorities.length === 0) {
        warnings.push('modinfo.json has no "priorities" array; when modifying DLC/world files on v1.11.8, consider adding ["moreslugcats", "watcher"]');
      }

      checks.push({
        name: 'modinfo',
        ok: errors.length === 0,
        id: modId,
        version: version || null,
        targetGameVersion: modInfo.target_game_version || null,
      });
    } catch (err) {
      errors.push(`Invalid modinfo.json: ${err.message}`);
      checks.push({ name: 'modinfo', ok: false, message: err.message });
    }
  }

  // 3. Detect modType
  const worldEntries = findWorldFiles(modDir);
  const levelsDir = path.join(modDir, 'levels');
  const hasLevelsDir = fs.existsSync(levelsDir) && fs.statSync(levelsDir).isDirectory();
  const hasSlugbaseDir = fs.existsSync(path.join(modDir, 'slugbase'));
  const hasPluginsDir = fs.existsSync(path.join(modDir, 'plugins'));
  const tags = Array.isArray(modInfo?.tags) ? modInfo.tags.map((t) => String(t).toLowerCase()) : [];

  let specModType = null;
  const specPath = path.join(absProjectDir, '.workflow', 'spec.json');
  if (fs.existsSync(specPath)) {
    try {
      specModType = JSON.parse(fs.readFileSync(specPath, 'utf8')).modType || null;
    } catch {
      specModType = null;
    }
  }

  let modType = options.modType || specModType;
  if (!modType) {
    if (worldEntries.length > 0) modType = 'region';
    else if (hasSlugbaseDir) modType = 'slugcat';
    else if (hasLevelsDir || tags.includes('arenas')) modType = 'arena';
    else if (tags.includes('creatures') || (Array.isArray(modInfo?.requirements) && modInfo.requirements.includes('fisobs'))) modType = 'creature';
    else if (csprojFiles.length > 0 || hasPluginsDir) modType = 'code_plugin';
    else modType = 'arena';
  }

  // 4. Optional C# Release build
  if (options.buildCs && csprojFiles.length > 0) {
    for (const csproj of csprojFiles) {
      const res = spawnSync('dotnet', ['build', csproj, '-c', 'Release', '--nologo'], {
        cwd: path.dirname(csproj),
        encoding: 'utf8',
        timeout: 120000,
      });
      const combined = `${res.stdout || ''}\n${res.stderr || ''}`;
      const diagLines = combined
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter((l) => /\b(error|warning)\s+[A-Z]{2}\d+/i.test(l) || /^Build (succeeded|FAILED)/i.test(l))
        .slice(0, 25);

      if (res.error) {
        errors.push(`dotnet build failed to launch for ${path.basename(csproj)}: ${res.error.message}`);
        checks.push({ name: 'dotnet_build', ok: false, project: csproj, message: res.error.message });
      } else if (res.status !== 0) {
        errors.push(`dotnet build failed for ${path.basename(csproj)} (exit ${res.status})`);
        checks.push({ name: 'dotnet_build', ok: false, project: csproj, exitCode: res.status, diagnostics: diagLines });
      } else {
        const warnCount = diagLines.filter((l) => /\bwarning\s+[A-Z]{2}\d+/i.test(l)).length;
        if (warnCount > 0) warnings.push(`dotnet build for ${path.basename(csproj)} produced ${warnCount} warning(s)`);
        checks.push({ name: 'dotnet_build', ok: true, project: csproj, warningCount: warnCount, diagnostics: diagLines });
      }
    }
  } else if (csprojFiles.length > 0 && !hasPluginsDir) {
    warnings.push(`Found ${path.basename(csprojFiles[0])} but no plugins/ directory inside '${modDir}' (run with buildCs: true to compile).`);
  }

  // 5. Region validation via validateWorld
  if (worldEntries.length > 0) {
    for (const entry of worldEntries) {
      try {
        const world = loadWorldFile(entry.worldPath);
        const validation = validateWorld(world, { roomsDir: entry.roomsDir });
        checks.push({
          name: `region_${entry.regionCode}`,
          ok: validation.valid,
          worldPath: entry.worldPath,
          roomsDir: entry.roomsDir,
          roomCount: validation.roomCount,
          shelterCount: validation.shelterCount,
          gateCount: validation.gateCount,
          errorCount: validation.errorCount,
          warningCount: validation.warningCount,
        });
        for (const issue of validation.issues) {
          if (issue.severity === 'error') errors.push(`[${entry.regionCode}] ${issue.code}: ${issue.message}`);
          else if (issue.severity === 'warning') warnings.push(`[${entry.regionCode}] ${issue.code}: ${issue.message}`);
        }
      } catch (err) {
        errors.push(`Failed validating region '${entry.worldPath}': ${err.message}`);
        checks.push({ name: `region_${entry.regionCode}`, ok: false, message: err.message });
      }
    }
  }

  // 6. Arena Thumbnail Generation (pure Node via src/png.js: 426x240 mod root + 100x50 levels/<arena>_thumb.png)
  const thumbnailGenerated = [];
  const shouldGenThumb = options.generateThumbnail !== false && (modType === 'arena' || hasLevelsDir);
  if (shouldGenThumb) {
    const thumbW = Math.max(64, Math.floor(Number(options.thumbnailWidth) || 426));
    const thumbH = Math.max(36, Math.floor(Number(options.thumbnailHeight) || 240));
    const arenaThumbW = Math.max(20, Math.floor(Number(options.arenaThumbWidth) || 100));
    const arenaThumbH = Math.max(10, Math.floor(Number(options.arenaThumbHeight) || 50));

    // Discover arena base name, *_settings.txt & screen PNGs
    let arenaBaseName = options.arenaName || null;
    let settingsPath = null;
    let screenFiles = [];
    let preRenderedPreview = null;

    if (hasLevelsDir) {
      const lvlFiles = fs.readdirSync(levelsDir);
      const settingsFile = arenaBaseName
        ? lvlFiles.find((f) => f.toLowerCase() === `${arenaBaseName.toLowerCase()}_settings.txt`)
            || lvlFiles.find((f) => /_settings\.txt$/i.test(f))
        : lvlFiles.find((f) => /_settings\.txt$/i.test(f));
      if (settingsFile) {
        settingsPath = path.join(levelsDir, settingsFile);
        if (!arenaBaseName) arenaBaseName = settingsFile.replace(/_settings\.txt$/i, '');
      }
      const lvlScreens = lvlFiles
        .filter((f) => /_\d+\.png$/i.test(f))
        .sort((a, b) => Number(a.match(/_(\d+)\.png$/i)[1]) - Number(b.match(/_(\d+)\.png$/i)[1]))
        .map((f) => path.join(levelsDir, f));
      if (lvlScreens.length > 0) {
        screenFiles = lvlScreens;
        if (!arenaBaseName) arenaBaseName = path.basename(lvlScreens[0]).replace(/_\d+\.png$/i, '');
      }
    }

    const hasExplicitPaletteOpt =
      options.palette !== undefined ||
      options.fadePalette !== undefined ||
      options.fadeStrength !== undefined ||
      options.effectColorA !== undefined ||
      options.effectColorB !== undefined;

    if (renderedDir) {
      const renFiles = fs.readdirSync(renderedDir);
      const previewCandidates = renFiles
        .filter((f) => /^preview.*\.(png)$/i.test(f))
        .sort((a, b) => fs.statSync(path.join(renderedDir, b)).mtimeMs - fs.statSync(path.join(renderedDir, a)).mtimeMs);
      if (previewCandidates.length > 0) {
        preRenderedPreview = path.join(renderedDir, previewCandidates[0]);
      }
      if (screenFiles.length === 0) {
        const renScreens = renFiles
          .filter((f) => /_\d+\.png$/i.test(f) && !/^preview/i.test(f))
          .sort((a, b) => Number(a.match(/_(\d+)\.png$/i)[1]) - Number(b.match(/_(\d+)\.png$/i)[1]))
          .map((f) => path.join(renderedDir, f));
        if (renScreens.length > 0) {
          screenFiles = renScreens;
          if (!arenaBaseName) arenaBaseName = path.basename(renScreens[0]).replace(/_\d+\.png$/i, '');
        }
      }
    }

    const canGenerate = Boolean(preRenderedPreview || screenFiles.length > 0);
    if (canGenerate) {
      try {
        const settingsPal = parseArenaSettingsPalette(settingsPath);
        const palIdx = options.palette ?? settingsPal?.palette ?? 0;
        const fadePal = options.fadePalette ?? settingsPal?.fadePalette ?? null;
        const fadeStrengths = settingsPal?.fadeStrengths ?? [];
        const defaultFadeStr = options.fadeStrength ?? settingsPal?.fadeStrength ?? 0;
        const ecA = options.effectColorA ?? settingsPal?.effectColorA ?? 1;
        const ecB = options.effectColorB ?? settingsPal?.effectColorB ?? 4;

        const paletteSettings = {
          palette: palIdx,
          fadePalette: fadePal,
          fadeStrength: defaultFadeStr,
          fadeStrengths,
          effectColorA: ecA,
          effectColorB: ecB,
          settingsPath,
        };

        let composite = null;
        let usedSource = screenFiles;
        const preferPreRendered = Boolean(
          preRenderedPreview &&
          (screenFiles.length === 0 || (options.preferExistingPreview === true && !hasExplicitPaletteOpt))
        );

        if (preferPreRendered) {
          const decoded = decodePng(fs.readFileSync(preRenderedPreview));
          composite = { width: decoded.width, height: decoded.height, rgb: toRgbBuffer(decoded) };
          usedSource = preRenderedPreview;
        } else {
          const tmpOutDir = fs.mkdtempSync(path.join(os.tmpdir(), 'rained-thumb-'));
          let anyPaletteApplied = false;
          try {
            const decodedScreens = [];
            for (let i = 0; i < Math.min(4, screenFiles.length); i++) {
              const scrPath = screenFiles[i];
              const screenFadeStr = options.fadeStrength ?? fadeStrengths[i] ?? defaultFadeStr;
              let imgToUse = null;
              // Try true-color Rain World palette compositing first if palettes exist
              try {
                const tmpPrev = path.join(tmpOutDir, `s_${i}.png`);
                renderPalettePreview({
                  renderedPngPath: scrPath,
                  outputPath: tmpPrev,
                  palette: palIdx,
                  fadePalette: fadePal,
                  fadeStrength: screenFadeStr,
                  effectColorA: ecA,
                  effectColorB: ecB,
                  config: cfg,
                });
                const dec = decodePng(fs.readFileSync(tmpPrev));
                imgToUse = { width: dec.width, height: dec.height, rgb: toRgbBuffer(dec) };
                anyPaletteApplied = true;
              } catch {
                // Fallback to direct decode if palettes are unavailable in isolated environments
                const dec = decodePng(fs.readFileSync(scrPath));
                imgToUse = { width: dec.width, height: dec.height, rgb: toRgbBuffer(dec) };
              }
              decodedScreens.push(imgToUse);
            }
            if (!anyPaletteApplied && preRenderedPreview && !hasExplicitPaletteOpt) {
              const decoded = decodePng(fs.readFileSync(preRenderedPreview));
              composite = { width: decoded.width, height: decoded.height, rgb: toRgbBuffer(decoded) };
              usedSource = preRenderedPreview;
            } else {
              composite = stitchRgbScreens(decodedScreens);
            }
          } finally {
            fs.rmSync(tmpOutDir, { recursive: true, force: true });
          }
        }

        if (composite) {
          const modThumbRgb = resizeRgb(composite.rgb, composite.width, composite.height, thumbW, thumbH);
          const modThumbBuf = encodePng(thumbW, thumbH, 3, modThumbRgb);

          const modThumbPath = path.join(modDir, 'thumbnail.png');
          if (!options.keepExistingThumbnail || !fs.existsSync(modThumbPath)) {
            fs.writeFileSync(modThumbPath, modThumbBuf);
            thumbnailGenerated.push({
              path: modThumbPath,
              role: 'mod_thumbnail',
              width: thumbW,
              height: thumbH,
              bytes: modThumbBuf.length,
            });
          }

          if (hasLevelsDir && arenaBaseName) {
            const arenaThumbRgb = (arenaThumbW === thumbW && arenaThumbH === thumbH)
              ? modThumbRgb
              : resizeRgb(composite.rgb, composite.width, composite.height, arenaThumbW, arenaThumbH);
            const arenaThumbBuf = (arenaThumbW === thumbW && arenaThumbH === thumbH)
              ? modThumbBuf
              : encodePng(arenaThumbW, arenaThumbH, 3, arenaThumbRgb);

            const arenaThumbPath = path.join(levelsDir, `${arenaBaseName}_thumb.png`);
            if (!options.keepExistingThumbnail || !fs.existsSync(arenaThumbPath)) {
              fs.writeFileSync(arenaThumbPath, arenaThumbBuf);
              thumbnailGenerated.push({
                path: arenaThumbPath,
                role: 'arena_thumbnail',
                width: arenaThumbW,
                height: arenaThumbH,
                bytes: arenaThumbBuf.length,
              });
            }
          }

          checks.push({
            name: 'arena_thumbnail',
            ok: true,
            width: thumbW,
            height: thumbH,
            arenaThumbWidth: arenaThumbW,
            arenaThumbHeight: arenaThumbH,
            paletteSettings,
            source: usedSource,
            outputs: thumbnailGenerated.map((t) => t.path),
          });
        }
      } catch (err) {
        warnings.push(`Thumbnail generation skipped due to error: ${err.message}`);
        checks.push({ name: 'arena_thumbnail', ok: false, message: err.message });
      }
    }
  }

  // 7. Ensure UAT checklist path is available / populated
  let uatChecklistPath = null;
  const workflowDir = path.join(absProjectDir, '.workflow');
  const candidateUatPath = path.join(workflowDir, 'uat.json');
  if (fs.existsSync(candidateUatPath)) {
    uatChecklistPath = candidateUatPath;
  } else if (options.writeUatChecklist !== false && fs.existsSync(workflowDir)) {
    const items = generateUatChecklist(modType, { modId, modName });
    writeJsonAtomic(candidateUatPath, {
      schemaVersion: 1,
      modId: modId || path.basename(absProjectDir),
      modType,
      updatedAt: new Date().toISOString(),
      items,
    });
    uatChecklistPath = candidateUatPath;
  }

  // 8. Safe Deploy to <rainWorldDir>/RainWorld_Data/StreamingAssets/mods/<modId>/
  let deployedPath = null;
  if (options.deploy === true) {
    if (errors.length > 0 && !options.forceDeploy) {
      warnings.push('Deployment skipped because packaging validation reported error(s). Fix errors first.');
      checks.push({ name: 'deploy', ok: false, skipped: true, reason: 'Validation errors present' });
    } else if (!cfg.rainWorldDir) {
      errors.push('Cannot deploy: Rain World installation directory not found (set RAIN_WORLD_DIR or options.rainWorldDir).');
      checks.push({ name: 'deploy', ok: false, reason: 'rainWorldDir not found' });
    } else {
      const folderName = String(options.deployFolderName || modId || '').trim();
      if (!folderName || !/^[A-Za-z0-9._-]+$/.test(folderName) || folderName.includes('..')) {
        throw new Error(`Refusing deploy: invalid target mod folder name '${folderName}'`);
      }
      if (PROTECTED_VANILLA_MOD_IDS.has(folderName.toLowerCase())) {
        throw new Error(`Refusing deploy: '${folderName}' is a protected Rain World vanilla/DLC folder`);
      }

      const streamingAssetsDir = path.resolve(cfg.rainWorldDir, 'RainWorld_Data', 'StreamingAssets');
      const modsRoot = path.resolve(streamingAssetsDir, 'mods');
      const targetDir = path.resolve(modsRoot, folderName);

      // Strict path-confinement assertion proving targetDir is a direct child strictly inside StreamingAssets/mods/
      const rel = path.relative(modsRoot, targetDir);
      if (
        !rel ||
        rel === '.' ||
        rel.startsWith('..') ||
        path.isAbsolute(rel) ||
        rel.includes(path.sep) ||
        rel.includes('/') ||
        rel.includes('\\') ||
        PROTECTED_VANILLA_MOD_IDS.has(rel.toLowerCase())
      ) {
        throw new Error(`Path confinement check failed for deploy target '${targetDir}' under '${modsRoot}'`);
      }

      if (path.resolve(modDir) === targetDir) {
        errors.push(`Refusing deploy: source modDir '${modDir}' is identical to deploy target '${targetDir}'`);
        checks.push({ name: 'deploy', ok: false, reason: 'Source equals target' });
      } else {
        fs.mkdirSync(modsRoot, { recursive: true });
        const copiedFiles = mirrorDirectory(modDir, targetDir);
        deployedPath = targetDir;
        checks.push({
          name: 'deploy',
          ok: true,
          targetDir,
          copiedFiles,
        });
      }
    }
  }

  return {
    ok: errors.length === 0,
    modId,
    modName,
    modType,
    projectDir: absProjectDir,
    modDir,
    workDir,
    renderedDir,
    checks,
    warnings,
    errors,
    thumbnailGenerated,
    deployedPath,
    uatChecklistPath,
  };
}

/**
 * Read-only inspector for Rain World runtime logs:
 *   - Rain World/BepInEx/LogOutput.log
 *   - Rain World/exceptionLog.txt
 *   - Rain World/consoleLog.txt
 */
export function inspectRainWorldLogs(options = {}) {
  const cfg = resolveConfig({
    rainWorldDir: options.rainWorldDir,
  });

  if (!cfg.rainWorldDir) {
    return {
      rainWorldDir: null,
      filesChecked: [],
      errorCount: 0,
      warningCount: 0,
      exceptionCount: 0,
      exceptions: [],
      matchedLines: [],
      truncated: false,
      health: 'clean',
      note: 'Rain World directory not found. Set RAIN_WORLD_DIR or pass rainWorldDir.',
    };
  }

  const logSpecs = [
    { id: 'bepinex', relPath: path.join('BepInEx', 'LogOutput.log'), alwaysError: false },
    { id: 'exceptionLog', relPath: 'exceptionLog.txt', alwaysError: true },
    { id: 'consoleLog', relPath: 'consoleLog.txt', alwaysError: false },
  ];

  const modIdFilter = options.modId ? String(options.modId).toLowerCase() : null;
  const queryFilter = options.query ? String(options.query).toLowerCase() : null;
  const onlyErrors = Boolean(options.onlyErrors);
  const tailLimit = Number.isFinite(Number(options.tail)) && Number(options.tail) > 0
    ? Math.floor(Number(options.tail))
    : 80;

  const filesChecked = [];
  const allMatched = [];
  const exceptions = [];
  let errorCount = 0;
  let warningCount = 0;

  const errorPattern = /\[(?:Error|Fatal)\s*:|Exception\b|MissingMethodException|TypeLoadException|NullReferenceException|IndexOutOfRangeException|FileNotFoundException|ArgumentOutOfRangeException|\bFATAL\b|\bCRASH\b|Failed to load|Could not load/i;
  const warningPattern = /\[Warning\s*:|\bWARN(?:ING)?\b|World Checksum INCORRECT/i;
  const exceptionHeaderPattern = /([A-Za-z0-9_.]+Exception(?:\s*:.*)?$)|(^\[Error\s*:.*Exception.*)/i;

  for (const spec of logSpecs) {
    const fullPath = path.join(cfg.rainWorldDir, spec.relPath);
    if (!fs.existsSync(fullPath)) {
      filesChecked.push({ id: spec.id, path: fullPath, exists: false, bytes: 0, lines: 0 });
      continue;
    }

    const stat = fs.statSync(fullPath);
    const content = fs.readFileSync(fullPath, 'utf8');
    const lines = content.replace(/\r\n/g, '\n').split('\n');
    filesChecked.push({
      id: spec.id,
      path: fullPath,
      exists: true,
      bytes: stat.size,
      mtime: stat.mtime.toISOString(),
      lines: lines.length,
    });

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      if (!line.trim()) continue;

      const lower = line.toLowerCase();
      const isErr = spec.alwaysError || errorPattern.test(line);
      const isWarn = !isErr && warningPattern.test(line);
      const level = isErr ? 'error' : isWarn ? 'warning' : 'info';

      // Collect compact exception blocks (header + up to 5 stack lines)
      if (exceptions.length < 25 && (exceptionHeaderPattern.test(line) || (spec.alwaysError && !line.startsWith(' ') && !line.startsWith('\t')))) {
        const stack = [];
        let j = i + 1;
        while (j < lines.length && stack.length < 5 && /^\s+at\s+/.test(lines[j])) {
          stack.push(lines[j].trim());
          j++;
        }
        const blockText = [line.trim(), ...stack].join('\n').toLowerCase();
        const matchesFilter =
          (!modIdFilter || blockText.includes(modIdFilter)) &&
          (!queryFilter || blockText.includes(queryFilter));
        if (matchesFilter) {
          exceptions.push({
            file: spec.relPath,
            lineNumber: i + 1,
            message: line.trim(),
            stack,
          });
        }
      }

      const matchesMod = !modIdFilter || lower.includes(modIdFilter);
      const matchesQuery = !queryFilter || lower.includes(queryFilter);
      if (!matchesMod || !matchesQuery) continue;

      if (level === 'error') errorCount++;
      else if (level === 'warning') warningCount++;

      if (onlyErrors && level !== 'error') continue;

      allMatched.push({
        file: spec.relPath,
        lineNumber: i + 1,
        level,
        text: line.trimEnd(),
      });
    }
  }

  const truncated = allMatched.length > tailLimit;
  const matchedLines = truncated ? allMatched.slice(allMatched.length - tailLimit) : allMatched;
  const health = (errorCount > 0 || exceptions.length > 0)
    ? 'errors'
    : (warningCount > 0 ? 'warnings' : 'clean');

  return {
    rainWorldDir: cfg.rainWorldDir,
    filesChecked,
    errorCount,
    warningCount,
    exceptionCount: exceptions.length,
    exceptions,
    matchedLines,
    totalMatchedLines: allMatched.length,
    truncated,
    health,
  };
}
