/**
 * Packages & deploys the 4x Asymmetric SBCameraScroll Arena "Rustmill Viaduct" into Rain World v1.11.8!
 * Outputs:
 *   - my-mods/rustmill-viaduct/mod/
 *   - Rain World/RainWorld_Data/StreamingAssets/mods/rustmill_viaduct/
 */
import fs from 'node:fs';
import path from 'node:path';

const ROOT = 'd:/Game/Rain-World-AnkerGames';
const RENDERED_DIR = path.join(ROOT, 'my-mods/rustmill-viaduct/rendered');
const LOCAL_MOD_DIR = path.join(ROOT, 'my-mods/rustmill-viaduct/mod');
const GAME_MOD_DIR = path.join(ROOT, 'Rain World/RainWorld_Data/StreamingAssets/mods/rustmill_viaduct');

const modInfo = {
  id: 'antigravity.rustmill_viaduct',
  name: 'Rustmill Viaduct (4x SBCameraScroll Arena)',
  version: '1.0.0',
  target_game_version: 'v1.11.8',
  authors: 'Antigravity',
  description:
    'Adds the massive 4x (2x2 screen) asymmetric Arena map "Rustmill Viaduct" for Competitive and Sandbox modes — ' +
    'built specifically for seamless SBCameraScroll panning (4 orthogonal zero-warp cameras with 120x80px overlap and per-quadrant FadePalette).<LINE><LINE>' +
    'Four distinct interconnected zones: Shattered Signal Gantry (TL), Overgrown Masonry Overpass & Freight Silo (TR), ' +
    'Drowned Hydro-Turbine Spillway with underwater tunnel (BL), and Amber-Lit Boiler Foundry with Vertical Lift Shaft (BR). ' +
    'Includes 4 player spawns, 8 themed creature dens, 2 scavenger holes, open sky Vulture access, and 3 asymmetric 2-way express tubes.',
  requirements: [],
  requirements_names: [],
  priorities: ['moreslugcats', 'watcher'],
  tags: ['Arenas'],
  checksum_override_version: false,
  hide_version: false,
};

// Pixel coordinate system: 132x74 playable = 2640 x 1480 px (px = (tx-2)*20+10, py = (75-ty)*20+10)
const placedObjects = [
  // --- Volumetric Diagonal Sunbeams (aligned to LightMap slope 0.42!) ---
  // Sunbeam 1 (Hero Chasm Shaft: Q1 Broken Viaduct gap -> Q3 Hydro-Turbine & Water!)
  'LightBeam><1060><280><-460~1180~-40~1180~420~0~-40~420~0.22~0~0~1~None~0~0',
  // Sunbeam 2 (Q2 Overgrown Canopy Shaft -> Central Gorge!)
  'LightBeam><1700><580><-340~880~20~880~360~0~40~320~0.19~0~0~1~None~0~0',
  // Sunbeam 3 (Narrow Shaft pouring down Vertical Boiler Lift Shaft!)
  'LightBeam><2250><760><-140~600~-20~600~120~0~20~200~0.16~0~0~1~None~0~0',

  // --- Diegetic Wall-Mounted Lamps & Zone-Specific Mood Lighting ---
  // Q1 Signal Tower amber work lamp (tx=10, ty=17 -> 170, 1170)
  'LightSource><170><1170><0.62~EffectColor2~165~0~45~75~0~0~None~0~0',
  // Q2 Overpass Arch warm lantern (tx=91, ty=14 -> 1790, 1230)
  'LightSource><1790><1230><0.58~EffectColor2~160~0~45~75~0~0~None~0~0',
  // Q2 Freight Silo amber deck lamp (tx=125, ty=20 -> 2470, 1110)
  'LightSource><2470><1110><0.66~EffectColor2~180~0~-45~75~0~0~None~0~0',
  // Q3 Spillway Catwalk cool work lamp (tx=10, ty=53 -> 170, 450)
  'LightSource><170><450><0.64~White~185~0~45~75~0~0~None~0~0',
  // Q3 Sump Cliff lantern (tx=58, ty=56 -> 1130, 390)
  'LightSource><1130><390><0.64~EffectColor2~175~0~45~75~0~0~None~0~0',
  // Q3 Giant Hydro-Turbine misty bounce wash (tx=39, ty=48 -> 750, 550)
  'LightSource><750><550><0.34~Environment~340~0~50~80~1~1~None~0~0',
  // Q4 BOILER FOUNDRY: Warm Amber Furnace Lights carving dramatic pools out of dark machinery!
  'LightSource><1730><550><0.82~EffectColor2~230~0~45~75~0~0~None~0~0',
  'LightSource><2070><450><0.86~EffectColor2~260~0~45~75~0~0~None~0~0',
  'LightSource><2470><430><0.78~EffectColor2~220~0~-45~75~0~0~None~0~0',
  'LightSource><2310><720><0.55~EffectColor2~170~0~45~75~0~0~None~0~0',
  // Q4 Steaming Bilge Pit eerie green-mist glow (tx=86, ty=63 -> 1690, 250)
  'LightSource><1690><250><0.50~EffectColor1~165~0~45~75~0~0~None~0~0',

  // --- Large Low-Alpha Weathering CustomDecals across all 4 Quadrants ---
  'CustomDecal><60><920><0~520~980~515~975~0~-60~-80~0~0.5~0~rust1~0.20~1~0.20~1~0.20~1~0.20~1',
  'CustomDecal><2100><840><0~580~500~575~495~0~-60~-80~0~0.5~0~rust2~0.19~1~0.19~1~0.19~1~0.19~1',
  'CustomDecal><1420><860><0~480~680~475~675~0~-60~-80~0.10~0.75~0~greybones~0.16~1~0.16~1~0.16~1~0.16~1',
  'CustomDecal><1580><180><0~560~980~555~975~0~-60~-80~0~0.5~0~blackrust1~0.22~1~0.22~1~0.22~1~0.22~1',
  'CustomDecal><120><185><0~85~1720~82~1718~0~-60~-40~0~0.4~0~dirtywaterline~0.26~1~0.26~1~0.26~1~0.26~1',

  // --- Living Sanctuary Flora & Ambient Insects ---
  'DangleFruit><1580><1120><0~0~2~3',
  'DangleFruit><1940><1120><0~0~2~3',
  'DangleFruit><1120><730><0~0~2~3',
  'InsectGroup><1780><1320><260~-50~-200~-100~ButterflyA~0.13',
  'InsectGroup><760><470><240~-40~-180~-90~FireFly~0.11',

  // --- 4-Quadrant Balanced Arena Weapons & High-Stakes Power Items ---
  // Q1 (Signal Tower & Broken Viaduct)
  'MultiplayerItem><230><1300><Spear~17~-10~0.9',
  'MultiplayerItem><230><1160><Rock~17~-10~0.9',
  'MultiplayerItem><600><1050><Spear~17~-10~0.95',
  'MultiplayerItem><990><1010><Spear~17~-10~0.9',
  'MultiplayerItem><870><1280><ExplosiveSpear~17~-10~0.35', // risky crane boom prize!
  // Q2 (Overgrown Overpass, Chasm Wreckage & Freight Silo)
  'MultiplayerItem><1240><1120><Bomb~17~-10~0.32',          // dangling chasm bridge prize!
  'MultiplayerItem><1680><1240><Spear~17~-10~0.95',
  'MultiplayerItem><1860><1240><SporePlant~17~-10~0.25',
  'MultiplayerItem><2360><1100><Spear~17~-10~0.9',
  'MultiplayerItem><2420><1100><Rock~17~-10~0.85',
  'MultiplayerItem><2080><940><Spear~17~-10~0.85',
  // Q3 (Drowned Hydro-Turbine Spillway)
  'MultiplayerItem><260><440><Spear~17~-10~0.9',
  'MultiplayerItem><270><290><Rock~17~-10~0.9',
  'MultiplayerItem><610><680><Spear~17~-10~0.9',
  'MultiplayerItem><730><420><ExplosiveSpear~17~-10~0.28',  // turbine baffle island prize!
  'MultiplayerItem><1180><260><Spear~17~-10~0.9',
  'MultiplayerItem><1150><780><Rock~17~-10~0.85',
  // Q4 (Boiler Foundry & Lift Shaft)
  'MultiplayerItem><1500><520><Spear~17~-10~0.9',
  'MultiplayerItem><2050><410><Spear~17~-10~0.95',
  'MultiplayerItem><2450><380><Spear~17~-10~0.9',
  'MultiplayerItem><2420><380><Rock~17~-10~0.85',
  'MultiplayerItem><1840><250><Bomb~17~-10~0.30',           // steaming bilge ambush prize!
  'MultiplayerItem><2100><240><SporePlant~17~-10~0.22',
  'MultiplayerItem><2300><740><Spear~17~-10~0.8',
];

// Spatialized 4-Zone Audio Landscape (every file 100% verified in loadedsoundeffects/ambient/!)
const ambientSounds = [
  'OMNI><AM_ENV-CityTone.ogg><1320><740><0.26><1',
  'OMNI><AM_ENV-NatWind.ogg><1320><1180><0.24><0.95',
  // Q1 High Signal Tower wind
  'SPOT><AM_WIN-MedWind.ogg><350><1260><0.42><1><350><1260><-180><-140><0><0.45',
  // Q2 Overgrown Overpass canopy wind
  'SPOT><AM_ENV-Woods.ogg><1800><1240><0.40><1><1800><1240><-180><-140><0><0.45',
  // Q3 Plunging Waterfalls & Hydro-Turbine Pool
  'SPOT><SO_WAT-OpenFlow.ogg><500><720><0.46><1><500><720><-160><-140><0><0.42',
  'SPOT><SO_WAT-OpenFlow.ogg><920><680><0.46><1><920><680><-160><-140><0><0.42',
  'SPOT><AM_WAT-Lakeside.ogg><750><260><0.38><1><750><260><-200><-120><0><0.48',
  // Q4 Boiler Foundry Heat-Ducts & Dripping Bilge Sump
  'SPOT><SO_IND-HeatDuct.ogg><2050><480><0.44><1><2050><480><-200><-150><0><0.46',
  'SPOT><SO_NAT-LilDrips.ogg><1680><260><0.36><1><1680><260><-150><-120><0><0.42',
];

const settingsTxt = [
  'Template: NONE',
  'DangerType: FloodAndRain',
  'CeilingDrips: 0.36',
  'WaveSpeed: 0.52',
  'WaveLength: 0.78',
  'WaveAmplitude: 0.09',
  'SecondWaveLength: 0.1666667',
  'SecondWaveAmplitude: 0',
  'Clouds: 0.30',
  'Grime: 0.22',
  'RandomItemSpearChance: 0.35',
  'BkgDroneVolume: 0.26',
  'Palette: 18',
  'EffectColorA: 7',
  'EffectColorB: 15',
  'Effects: Fog-0.36-20-20, LightBurn-0.14-30-30, Flies-0.15-40-40, RockFlea-0.10-50-50, ',
  'PlacedObjects: ' + placedObjects.join(', ') + ', ',
  'AmbientSounds: ' + ambientSounds.join(', ') + ', ',
  // Per-camera FadePalette gradient (Cam 0 TL -> Cam 1 TR -> Cam 2 BL Spillway -> Cam 3 BR Foundry!)
  'FadePalette: 14, 0.08, 0.18, 0.78, 0.46',
].join('\r\n') + '\r\n';

// Verified Node IDs (row-major scan):
// Exits: 0=(4,16), 1=(131,19), 2=(4,52), 3=(131,55)
// Dens:
//   4 = Q1 Signal Crown (4,9)
//   5 = Q2 Silo Attic (131,11)
//   6 = Q2 Overpass Pier (90,20)
//   7 = Q1 Under-Viaduct (4,30)
//   8 = Q4 Boiler Mid (131,44)
//   9 = Q3 Spillway Alcove (4,61)
//  10 = Q4 Sump Grate (95,66)
//  11 = Q3 Submerged Turbine Sluice (37,73)
// Scav Holes: 12=(131,28), 13=(131,62) | SkyExit: 14
const arenaTxt = `GoalAmount - 10

DenGroup - SKYLINE - 4,5,6
DenGroup - VIADUCT - 6,7
DenGroup - SPILLWAY - 9,11
DenGroup - FOUNDRY - 8,10
DenGroup - ALLDENS - 4,5,6,7,8,9,10,11

CreatureGroup - HYDRO - chance:0.9
Creature - Salamander - dens:11 - chance:0.9 - amount:1-2 - group:HYDRO
Creature - Salamander - dens:SPILLWAY - chance:0.65 - amount:1 - group:HYDRO
Creature - Jetfish - dens:11 - chance:0.55 - amount:1-2 - group:HYDRO

CreatureGroup - ACROBATS - chance:0.85
Creature - Cyan - dens:SKYLINE - chance:0.75 - amount:1-2 - group:ACROBATS
Creature - White - dens:VIADUCT - chance:0.75 - amount:1-2 - group:ACROBATS
Creature - Cicada - dens:SKYLINE - chance:0.8 - amount:2-3 - group:ACROBATS

CreatureGroup - FOUNDRY_HUNTERS - chance:0.85
Creature - Pink - dens:FOUNDRY - chance:0.8 - amount:1-2 - group:FOUNDRY_HUNTERS
Creature - Green - dens:FOUNDRY - chance:0.6 - amount:1 - group:FOUNDRY_HUNTERS
Creature - Centipede - dens:10 - chance:0.55 - amount:1 - group:FOUNDRY_HUNTERS
Creature - BigSpider - dens:FOUNDRY - chance:0.45 - amount:1-2 - group:FOUNDRY_HUNTERS

CreatureGroup - PACK - chance:0.4
Creature - Yellow - dens:ALLDENS - chance:0.85 - amount:2-3 - group:PACK

Creature - Blue - dens:VIADUCT - chance:0.6 - amount:1-2
Creature - DropBug - dens:6,8 - chance:0.5 - amount:1-2 - RARE

CreatureGroup - SCAVS - chance:0.75
Creature - Scavenger - dens:-1 - chance:0.9 - amount:3-4 - group:SCAVS

Creature - Vulture - dens:-1 - chance:0.8 - RARE
Creature - KingVulture - dens:-1 - chance:0.35 - RARE
`;

const rawGeoTxt = fs.readFileSync(path.join(RENDERED_DIR, 'rustmill_viaduct.txt'), 'utf8');
const nl = rawGeoTxt.indexOf('\n');
const arenaGeoTxt = 'Rustmill Viaduct' + (rawGeoTxt[nl - 1] === '\r' ? '\r\n' : '\n') + rawGeoTxt.slice(nl + 1);

const camBufs = [1, 2, 3, 4].map((n) => fs.readFileSync(path.join(RENDERED_DIR, `rustmill_viaduct_${n}.png`)));
const arenaThumbBuf = fs.readFileSync(path.join(RENDERED_DIR, 'rustmill viaduct_thumb.png'));
const modThumbBuf = fs.readFileSync(path.join(RENDERED_DIR, 'thumbnail.png'));

for (const targetDir of [LOCAL_MOD_DIR, GAME_MOD_DIR]) {
  const levelsDir = path.join(targetDir, 'levels');
  fs.mkdirSync(levelsDir, { recursive: true });

  fs.writeFileSync(path.join(targetDir, 'modinfo.json'), JSON.stringify(modInfo, null, 2) + '\n', 'utf8');
  fs.writeFileSync(path.join(targetDir, 'thumbnail.png'), modThumbBuf);

  fs.writeFileSync(path.join(levelsDir, 'rustmill viaduct.txt'), arenaGeoTxt, 'utf8');
  camBufs.forEach((buf, idx) => {
    fs.writeFileSync(path.join(levelsDir, `rustmill viaduct_${idx + 1}.png`), buf);
  });
  fs.writeFileSync(path.join(levelsDir, 'rustmill viaduct_settings.txt'), settingsTxt, 'utf8');
  fs.writeFileSync(path.join(levelsDir, 'rustmill viaduct_arena.txt'), arenaTxt, 'utf8');
  fs.writeFileSync(path.join(levelsDir, 'rustmill viaduct_thumb.png'), arenaThumbBuf);

  console.log('Deployed 4x Arena mod to:', targetDir);
}
