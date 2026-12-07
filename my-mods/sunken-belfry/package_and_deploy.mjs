/**
 * Packages & deploys the Sunken Belfry custom Arena mod into Rain World v1.11.8!
 * Outputs:
 *   - my-mods/sunken-belfry/mod/
 *   - Rain World/RainWorld_Data/StreamingAssets/mods/sunken_belfry/
 */
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const ROOT = 'd:/Game/Rain-World-AnkerGames';
const RENDERED_DIR = path.join(ROOT, 'my-mods/sunken-belfry/rendered');
const LOCAL_MOD_DIR = path.join(ROOT, 'my-mods/sunken-belfry/mod');
const GAME_MOD_DIR = path.join(ROOT, 'Rain World/RainWorld_Data/StreamingAssets/mods/sunken_belfry');

// Minimal pure-Node PNG resize (1400x800 -> 676x380 Remix mod thumbnail!)
const PNG_SIG = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
const CRC_TABLE = new Uint32Array(256);
for (let n = 0; n < 256; n++) {
  let c = n;
  for (let k = 0; k < 8; k++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
  CRC_TABLE[n] = c >>> 0;
}
function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function makeChunk(type, data) {
  const t = Buffer.from(type, 'ascii');
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([t, data])), 0);
  return Buffer.concat([len, t, data, crc]);
}
function decodeRgbPng(filePath) {
  const buf = fs.readFileSync(filePath);
  let pos = 8, width = 0, height = 0;
  const idats = [];
  while (pos < buf.length) {
    const len = buf.readUInt32BE(pos);
    const type = buf.subarray(pos + 4, pos + 8).toString('ascii');
    const data = buf.subarray(pos + 8, pos + 8 + len);
    pos += 12 + len;
    if (type === 'IHDR') { width = data.readUInt32BE(0); height = data.readUInt32BE(4); }
    else if (type === 'IDAT') idats.push(data);
    else if (type === 'IEND') break;
  }
  const inf = zlib.inflateSync(Buffer.concat(idats));
  const rgb = new Uint8Array(width * height * 3);
  const stride = width * 3;
  for (let y = 0; y < height; y++) {
    inf.copy(Buffer.from(rgb.buffer, rgb.byteOffset + y * stride, stride), 0, y * (stride + 1) + 1, (y + 1) * (stride + 1));
  }
  return { width, height, rgb };
}
function encodeRgbPng(width, height, rgb) {
  const rowLen = width * 3 + 1;
  const raw = Buffer.allocUnsafe(rowLen * height);
  for (let y = 0; y < height; y++) {
    raw[y * rowLen] = 0;
    Buffer.from(rgb.buffer, rgb.byteOffset + y * width * 3, width * 3).copy(raw, y * rowLen + 1);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; ihdr[9] = 2;
  const idat = zlib.deflateSync(raw, { level: 6 });
  return Buffer.concat([PNG_SIG, makeChunk('IHDR', ihdr), makeChunk('IDAT', idat), makeChunk('IEND', Buffer.alloc(0))]);
}
function resizeBox(src, dstW, dstH) {
  const out = new Uint8Array(dstW * dstH * 3);
  for (let ty = 0; ty < dstH; ty++) {
    const y0 = Math.floor((ty * src.height) / dstH);
    const y1 = Math.max(y0 + 1, Math.floor(((ty + 1) * src.height) / dstH));
    for (let tx = 0; tx < dstW; tx++) {
      const x0 = Math.floor((tx * src.width) / dstW);
      const x1 = Math.max(x0 + 1, Math.floor(((tx + 1) * src.width) / dstW));
      let r = 0, g = 0, b = 0, n = 0;
      for (let py = y0; py < y1; py++) {
        for (let px = x0; px < x1; px++) {
          const o = (py * src.width + px) * 3;
          r += src.rgb[o]; g += src.rgb[o + 1]; b += src.rgb[o + 2]; n++;
        }
      }
      const to = (ty * dstW + tx) * 3;
      out[to] = Math.round(r / n); out[to + 1] = Math.round(g / n); out[to + 2] = Math.round(b / n);
    }
  }
  return encodeRgbPng(dstW, dstH, out);
}

// 1. modinfo.json (Rain World v1.11.8 compliant, zero external dependencies!)
const modInfo = {
  id: 'antigravity.sunken_belfry',
  name: 'Sunken Belfry (Custom Arena)',
  version: '1.0.0',
  target_game_version: 'v1.11.8',
  authors: 'Antigravity',
  description:
    'Adds the custom Arena map "Sunken Belfry" for Competitive and Sandbox modes.<LINE><LINE>' +
    'A sun-drenched collapsed belltower rising out of a shallow reflection cistern, featuring 4 balanced player spawns, ' +
    '4 creature dens + sky Vulture access, 2 tactical 2-way shortcut tubes, a submerged vaulted underpass, volumetric sunbeams, ' +
    'and curated multi-tier Rain World combat.',
  requirements: [],
  requirements_names: [],
  priorities: ['moreslugcats', 'watcher'],
  tags: ['Arenas'],
  checksum_override_version: false,
  hide_version: false,
};

// 2. sunken belfry_settings.txt (100% verified v1.11.8 PlacedObjects, Effects, Palette, Audio!)
const placedObjects = [
  // --- Volumetric Diagonal Sunbeams matching Chiaroscuro LightMap (slope 0.44) ---
  // Main Cathedral Sunbeam pouring through shattered roof onto Bell-Bridge, Faceless Idol & Dais
  'LightBeam><520><120><-210~660~55~660~310~0~-40~240~0.24~0~0~1~None~0~0',
  // Secondary East Arch Sunbeam grazing East Bell-Bridge & glistening cistern water
  'LightBeam><900><140><-185~640~-15~640~200~0~40~220~0.17~0~0~1~None~0~0',

  // --- Diegetic Wall-Mounted Lamp LightSources (matched pixel-exact to Wall Mounted Fixture tiles!) ---
  'LightSource><150><570><0.62~EffectColor2~145~0~45~75~0~0~None~0~0',
  'LightSource><1210><570><0.62~EffectColor2~145~0~-45~75~0~0~None~0~0',
  'LightSource><170><250><0.68~EffectColor2~165~0~45~75~0~0~None~0~0',
  'LightSource><1190><250><0.68~EffectColor2~165~0~-45~75~0~0~None~0~0',
  // Soft atmospheric bounce over the Faceless Idol & warm lantern pool inside vaulted under-dais passage
  'LightSource><680><420><0.34~White~260~0~50~80~1~1~None~0~0',
  'LightSource><680><205><0.46~EffectColor2~155~0~50~80~0~0~None~0~0',

  // --- Large Low-Alpha Weathering CustomDecals (100k Gallery 95% Weathering Discipline) ---
  'CustomDecal><40><340><0~390~420~385~415~0~-60~-80~0~0.45~0~rust1~0.17~1~0.17~1~0.17~1~0.17~1',
  'CustomDecal><900><340><0~390~420~385~415~0~-60~-80~0~0.45~0~rust2~0.17~1~0.17~1~0.17~1~0.17~1',
  'CustomDecal><450><180><0~440~460~435~455~0~-60~-80~0.12~0.8~0~greybones~0.15~1~0.15~1~0.15~1~0.15~1',
  'CustomDecal><140><90><0~72~1080~70~1078~0~-60~-40~0~0.35~0~dirtywaterline~0.24~1~0.24~1~0.24~1~0.24~1',

  // --- Living Sanctuary Flora & Butterflies ---
  'DangleFruit><250><505><0~0~2~3',
  'DangleFruit><1110><495><0~0~2~3',
  'InsectGroup><680><535><220~-40~-180~-90~ButterflyA~0.12',

  // --- Balanced 4-Player Arena Weapons & Contested Power Items (MultiplayerItem) ---
  // Spears across symmetric high, mid, center, and cistern terraces
  'MultiplayerItem><200><555><Spear~17~-10~0.9',
  'MultiplayerItem><1160><555><Spear~17~-10~0.9',
  'MultiplayerItem><680><625><Spear~17~-10~1',
  'MultiplayerItem><510><495><Spear~17~-10~0.85',
  'MultiplayerItem><850><495><Spear~17~-10~0.85',
  'MultiplayerItem><210><400><Spear~17~-10~0.8',
  'MultiplayerItem><1150><380><Spear~17~-10~0.8',
  'MultiplayerItem><680><335><Spear~17~-10~1',
  'MultiplayerItem><230><205><Spear~17~-10~0.85',
  'MultiplayerItem><1130><205><Spear~17~-10~0.85',
  // Rocks for stuns & spear parries
  'MultiplayerItem><175><400><Rock~17~-10~0.9',
  'MultiplayerItem><1185><380><Rock~17~-10~0.9',
  'MultiplayerItem><680><150><Rock~17~-10~0.9',
  // High-stakes contested power items (low chance for exciting clutch plays!)
  'MultiplayerItem><662><625><ExplosiveSpear~17~-10~0.26',
  'MultiplayerItem><700><150><Bomb~17~-10~0.22',
  'MultiplayerItem><490><615><SporePlant~17~-10~0.15',
  'MultiplayerItem><870><615><SporePlant~17~-10~0.15',
];

const ambientSounds = [
  'OMNI><AM_ENV-Woods.ogg><680><420><0.36><1',
  'OMNI><AM_ENV-LightWind.ogg><680><640><0.28><0.95',
  'SPOT><SO_WAT-OpenFlow.ogg><290><310><0.42><1><290><310><-60><-50><0><0.32',
  'SPOT><SO_WAT-OpenFlow.ogg><1070><290><0.42><1><1070><290><-60><-50><0><0.32',
  'SPOT><SO_NAT-LilDrips.ogg><680><210><0.34><1><680><210><-50><-45><0><0.35',
];

const settingsTxt = [
  'Template: NONE',
  'DangerType: FloodAndRain',
  'CeilingDrips: 0.34',
  'WaveSpeed: 0.45',
  'WaveLength: 0.72',
  'WaveAmplitude: 0.08',
  'SecondWaveLength: 0.1666667',
  'SecondWaveAmplitude: 0',
  'Clouds: 0.26',
  'Grime: 0.18',
  'RandomItemSpearChance: 0.35',
  'BkgDroneVolume: 0.24',
  'Palette: 6',
  'EffectColorA: 6',
  'EffectColorB: 15',
  'Effects: Fog-0.34-20-20, LightBurn-0.15-30-30, Flies-0.14-40-40, RockFlea-0.09-50-50, ',
  'PlacedObjects: ' + placedObjects.join(', ') + ', ',
  'AmbientSounds: ' + ambientSounds.join(', ') + ', ',
  'FadePalette: 2, 0.24',
].join('\r\n') + '\r\n';

// 3. sunken belfry_arena.txt (Verified node indices: Exits 0..3, Dens 4,5,6,7, ScavHole 8, SkyExit 9!)
const arenaTxt = `GoalAmount - 6

DenGroup - BALCONY - 4,5
DenGroup - LOWER - 6,7
DenGroup - SLUICE - 7
DenGroup - ALLDENS - 4,5,6,7

CreatureGroup - CISTERN - chance:0.85
Creature - Salamander - dens:SLUICE - chance:0.85 - amount:1-2 - group:CISTERN
Creature - Pink - dens:LOWER - chance:0.75 - amount:1-2 - group:CISTERN

CreatureGroup - CLIMBERS - chance:0.8
Creature - White - dens:BALCONY - chance:0.7 - amount:1-2 - group:CLIMBERS
Creature - Blue - dens:BALCONY - chance:0.65 - amount:1-2 - group:CLIMBERS

CreatureGroup - ACROBATS - chance:0.45
Creature - Cyan - dens:ALLDENS - chance:0.8 - amount:1-2 - group:ACROBATS
Creature - Cicada - dens:BALCONY - chance:0.75 - amount:2-3 - group:ACROBATS

CreatureGroup - PACK - chance:0.3
Creature - Yellow - dens:ALLDENS - chance:0.85 - amount:2-3 - group:PACK

Creature - Green - dens:LOWER - chance:0.45 - amount:1
Creature - DropBug - dens:BALCONY - chance:0.35 - amount:1 - RARE
Creature - Small Centipede - dens:LOWER - chance:0.4 - amount:1-2

CreatureGroup - SCAVS - chance:0.65
Creature - Scavenger - dens:-1 - chance:0.85 - amount:2-3 - group:SCAVS

Creature - Vulture - dens:-1 - chance:0.65 - RARE
Creature - KingVulture - dens:-1 - chance:0.25 - RARE
`;

// Prepare rendered room .txt with clean display title line 1 ("Sunken Belfry")
const rawGeoTxt = fs.readFileSync(path.join(RENDERED_DIR, 'sunken_belfry.txt'), 'utf8');
const nl = rawGeoTxt.indexOf('\n');
const arenaGeoTxt = 'Sunken Belfry' + (rawGeoTxt[nl - 1] === '\r' ? '\r\n' : '\n') + rawGeoTxt.slice(nl + 1);

// Generate official 676x380 Remix mod thumbnail from full preview!
const fullPreview = decodeRgbPng(path.join(RENDERED_DIR, 'preview_full_v2.png'));
const modThumbPng = resizeBox(fullPreview, 676, 380);
const screenPngBuf = fs.readFileSync(path.join(RENDERED_DIR, 'sunken_belfry_1.png'));
const arenaThumbBuf = fs.readFileSync(path.join(RENDERED_DIR, 'sunken belfry_thumb.png'));

for (const targetDir of [LOCAL_MOD_DIR, GAME_MOD_DIR]) {
  const levelsDir = path.join(targetDir, 'levels');
  fs.mkdirSync(levelsDir, { recursive: true });

  fs.writeFileSync(path.join(targetDir, 'modinfo.json'), JSON.stringify(modInfo, null, 2) + '\n', 'utf8');
  fs.writeFileSync(path.join(targetDir, 'thumbnail.png'), modThumbPng);

  fs.writeFileSync(path.join(levelsDir, 'sunken belfry.txt'), arenaGeoTxt, 'utf8');
  fs.writeFileSync(path.join(levelsDir, 'sunken belfry_1.png'), screenPngBuf);
  fs.writeFileSync(path.join(levelsDir, 'sunken belfry_settings.txt'), settingsTxt, 'utf8');
  fs.writeFileSync(path.join(levelsDir, 'sunken belfry_arena.txt'), arenaTxt, 'utf8');
  fs.writeFileSync(path.join(levelsDir, 'sunken belfry_thumb.png'), arenaThumbBuf);

  console.log('Deployed complete Arena mod to:', targetDir);
}
