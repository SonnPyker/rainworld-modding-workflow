/**
 * Lossless Rain World v1.11.8 (Watcher DLC) `*_settings.txt` & `*_arena.txt`
 * parser, serializer, and file manager for Rain World Arena Studio.
 *
 * Verified against real shipped & workspace Arena files (`skyward reliquary`,
 * `rustmill viaduct`, `sunken belfry`):
 * - Preserves unknown lines & custom placed objects verbatim on round-trip.
 * - Parses & serializes all standard Arena RoomSettings keys, FadePalette
 *   (single & per-camera), Effects, PlacedObjects (MultiplayerItem, LightSource,
 *   LightBeam, SpotLight, InsectGroup, Food/Consumables, CustomDecal, + custom),
 *   AmbientSounds (OMNI, SPOT, DIRECTIONAL), and `_arena.txt` DenGroups,
 *   CreatureGroups, and Creature waves.
 */

import fs from 'node:fs';
import path from 'node:path';
import type {
  ArenaAmbientSound,
  ArenaCreatureGroup,
  ArenaCreatureSpawn,
  ArenaPlacedObject,
  ArenaSettingsPayload,
  ArenaSettingsUpdateRequest,
  ArenaSpawnsData,
  FadePaletteConfig,
  RoomSettingsData,
  RoomVisualEffect,
  SavePaletteToSettingsRequest,
} from '../shared/types.js';
import type { AmbientSoundType } from '../shared/constants.js';
import { assertWritablePath, type ConfinementOptions } from './security.js';

const FOOD_OBJECT_TYPES = new Set([
  'DangleFruit',
  'WaterNut',
  'SeedCob',
  'JellyFish',
  'SlimeMold',
  'GooieDuck',
  'LillyPuck',
  'GlowWeed',
  'BubbleGrass',
  'FlyLure',
  'Mushroom',
  'PuffBall',
  'FirecrackerPlant',
  'SporePlant',
  'Lantern',
  'FlareBomb',
]);

function parseNum(value: string | undefined, fallback = 0): number {
  if (value === undefined || value === null || value === '') return fallback;
  const n = Number(value.trim());
  return Number.isFinite(n) ? n : fallback;
}

function parseOptionalNum(value: string | undefined): number | null {
  if (value === undefined || value === null || value.trim() === '') return null;
  const n = Number(value.trim());
  return Number.isFinite(n) ? n : null;
}

function formatNum(n: number): string {
  if (!Number.isFinite(n)) return '0';
  if (Object.is(n, -0)) return '0';
  if (Number.isInteger(n)) return String(n);
  // Trim IEEE floating noise while keeping precision like 0.1666667
  const rounded = Number(n.toFixed(7));
  return String(rounded);
}

function approxEq(a: number, b: number, eps = 1e-5): boolean {
  return Math.abs(a - b) <= eps;
}

// ============================================================================
// Defaults
// ============================================================================

export function createDefaultRoomSettings(overrides: {
  palette?: number;
  effectColorA?: number;
  effectColorB?: number;
  dangerType?: string;
} = {}): RoomSettingsData {
  return {
    template: 'NONE',
    dangerType: overrides.dangerType ?? 'FloodAndRain',
    palette: overrides.palette ?? 0,
    fadePalette: null,
    effectColorA: overrides.effectColorA ?? 1,
    effectColorB: overrides.effectColorB ?? 4,
    rainIntensity: null,
    rumbleIntensity: null,
    ceilingDrips: 0.3,
    waveSpeed: 0.45,
    waveLength: 0.75,
    waveAmplitude: 0.08,
    secondWaveLength: 0.1666667,
    secondWaveAmplitude: 0,
    clouds: 0.2,
    grime: 0.2,
    randomItemDensity: null,
    randomItemSpearChance: 0.35,
    bkgDroneVolume: 0.25,
    waterReflectionAlpha: 0.28,
    effects: [
      { type: 'Fog', amount: 0.3, panelX: 20, panelY: 20 },
      { type: 'LightBurn', amount: 0.12, panelX: 30, panelY: 30 },
    ],
    placedObjects: [],
    ambientSounds: [
      {
        id: 'sound-0',
        kind: 'OMNI',
        sample: 'AM_ENV-NatWind.ogg',
        x: 680,
        y: 420,
        volume: 0.25,
        pitch: 1,
      },
    ],
    extraLines: [],
  };
}

export function createDefaultArenaSpawns(): ArenaSpawnsData {
  return {
    goalAmount: 10,
    denGroups: [{ name: 'ALLDENS', dens: [4] }],
    creatureGroups: [{ name: 'HUNTERS', chance: 0.85 }],
    creatures: [
      {
        id: 'spawn-0',
        creature: 'Green',
        dens: 'ALLDENS',
        chance: 0.8,
        amount: '1-2',
        group: 'HUNTERS',
        rare: false,
        symbol: null,
      },
      {
        id: 'spawn-1',
        creature: 'Pink',
        dens: 'ALLDENS',
        chance: 0.75,
        amount: '1',
        group: 'HUNTERS',
        rare: false,
        symbol: null,
      },
    ],
    extraLines: [],
  };
}

// ============================================================================
// PlacedObjects Parser & Lossless Serializer
// ============================================================================

function parsePlacedObjectStructured(type: string, rawData: string): Partial<ArenaPlacedObject> {
  const tokens = rawData ? rawData.split('~') : [];

  if (type === 'MultiplayerItem' && tokens.length >= 4) {
    return {
      multiplayerItem: {
        itemType: tokens[0] || 'Spear',
        handleX: parseNum(tokens[1], 17),
        handleY: parseNum(tokens[2], -10),
        chance: parseNum(tokens[3], 0.9),
      },
    };
  }

  if (type === 'LightSource' && tokens.length >= 6) {
    return {
      lightSource: {
        alpha: parseNum(tokens[0], 0.5),
        colorType: tokens[1] || 'Environment',
        radius: parseNum(tokens[2], 180),
        fadeWithSun: parseNum(tokens[3], 0),
        handleX: parseNum(tokens[4], 45),
        handleY: parseNum(tokens[5], 75),
        flat: parseNum(tokens[6], 0),
        underwater: parseNum(tokens[7], 0),
        blinkType: tokens[8] || 'None',
        blinkRate: parseNum(tokens[9], 0),
        blinkOffset: parseNum(tokens[10], 0),
      },
    };
  }

  if (type === 'LightBeam' && tokens.length >= 12) {
    return {
      lightBeam: {
        quadOffsets: [
          { x: parseNum(tokens[0], -200), y: parseNum(tokens[1], 600) },
          { x: parseNum(tokens[2], 0), y: parseNum(tokens[3], 600) },
          { x: parseNum(tokens[4], 200), y: parseNum(tokens[5], 0) },
        ],
        handleX: parseNum(tokens[6], 0),
        handleY: parseNum(tokens[7], 250),
        alpha: parseNum(tokens[8], 0.2),
        sun: parseNum(tokens[9], 0),
        color: parseNum(tokens[10], 0),
        fade: parseNum(tokens[11], 1),
        blinkType: tokens[12] || 'None',
        blinkRate: parseNum(tokens[13], 0),
        blinkOffset: parseNum(tokens[14], 0),
      },
    };
  }

  if (type === 'SpotLight' && tokens.length >= 5) {
    return {
      spotLight: {
        radius: parseNum(tokens[0], 200),
        alpha: parseNum(tokens[1], 0.6),
        colorType: tokens[2] || 'White',
        handleX: parseNum(tokens[3], 0),
        handleY: parseNum(tokens[4], -120),
      },
    };
  }

  if (type === 'InsectGroup' && tokens.length >= 6) {
    return {
      insectGroup: {
        handleX: parseNum(tokens[0], 200),
        handleY: parseNum(tokens[1], -40),
        subX: parseNum(tokens[2], -160),
        subY: parseNum(tokens[3], -80),
        insectType: tokens[4] || 'ButterflyA',
        density: parseNum(tokens[5], 0.12),
      },
    };
  }

  if (FOOD_OBJECT_TYPES.has(type) && tokens.length >= 4) {
    return {
      food: {
        handleX: parseNum(tokens[0], 0),
        handleY: parseNum(tokens[1], 0),
        minCount: Math.trunc(parseNum(tokens[2], 2)),
        maxCount: Math.trunc(parseNum(tokens[3], 3)),
      },
    };
  }

  if (type === 'CustomDecal' && tokens.length >= 13) {
    return {
      customDecal: {
        imageName: tokens[11] || '',
        alpha: parseNum(tokens[12], 0.2),
      },
    };
  }

  return {};
}

function serializePlacedObjectRawData(obj: ArenaPlacedObject): string {
  const origRaw = typeof obj.rawData === 'string' ? obj.rawData : '';
  const origTokens = origRaw ? origRaw.split('~') : [];

  if (obj.multiplayerItem) {
    const m = obj.multiplayerItem;
    const parsed = origRaw ? parsePlacedObjectStructured('MultiplayerItem', origRaw).multiplayerItem : null;
    if (
      parsed &&
      parsed.itemType === m.itemType &&
      approxEq(parsed.handleX, m.handleX) &&
      approxEq(parsed.handleY, m.handleY) &&
      approxEq(parsed.chance, m.chance)
    ) {
      return origRaw;
    }
    const extra = origTokens.slice(4);
    return [m.itemType, formatNum(m.handleX), formatNum(m.handleY), formatNum(m.chance), ...extra].join('~');
  }

  if (obj.lightSource) {
    const ls = obj.lightSource;
    const parsed = origRaw ? parsePlacedObjectStructured('LightSource', origRaw).lightSource : null;
    if (
      parsed &&
      approxEq(parsed.alpha, ls.alpha) &&
      parsed.colorType === ls.colorType &&
      approxEq(parsed.radius, ls.radius) &&
      approxEq(parsed.fadeWithSun, ls.fadeWithSun) &&
      approxEq(parsed.handleX, ls.handleX) &&
      approxEq(parsed.handleY, ls.handleY) &&
      approxEq(parsed.flat, ls.flat) &&
      approxEq(parsed.underwater, ls.underwater) &&
      parsed.blinkType === ls.blinkType &&
      approxEq(parsed.blinkRate, ls.blinkRate) &&
      approxEq(parsed.blinkOffset, ls.blinkOffset)
    ) {
      return origRaw;
    }
    const extra = origTokens.slice(11);
    return [
      formatNum(ls.alpha),
      ls.colorType,
      formatNum(ls.radius),
      formatNum(ls.fadeWithSun),
      formatNum(ls.handleX),
      formatNum(ls.handleY),
      formatNum(ls.flat),
      formatNum(ls.underwater),
      ls.blinkType || 'None',
      formatNum(ls.blinkRate),
      formatNum(ls.blinkOffset),
      ...extra,
    ].join('~');
  }

  if (obj.lightBeam) {
    const lb = obj.lightBeam;
    const parsed = origRaw ? parsePlacedObjectStructured('LightBeam', origRaw).lightBeam : null;
    if (
      parsed &&
      approxEq(parsed.quadOffsets[0].x, lb.quadOffsets[0].x) &&
      approxEq(parsed.quadOffsets[0].y, lb.quadOffsets[0].y) &&
      approxEq(parsed.quadOffsets[1].x, lb.quadOffsets[1].x) &&
      approxEq(parsed.quadOffsets[1].y, lb.quadOffsets[1].y) &&
      approxEq(parsed.quadOffsets[2].x, lb.quadOffsets[2].x) &&
      approxEq(parsed.quadOffsets[2].y, lb.quadOffsets[2].y) &&
      approxEq(parsed.handleX, lb.handleX) &&
      approxEq(parsed.handleY, lb.handleY) &&
      approxEq(parsed.alpha, lb.alpha) &&
      approxEq(parsed.sun, lb.sun) &&
      approxEq(parsed.color, lb.color) &&
      approxEq(parsed.fade, lb.fade) &&
      parsed.blinkType === lb.blinkType &&
      approxEq(parsed.blinkRate, lb.blinkRate) &&
      approxEq(parsed.blinkOffset, lb.blinkOffset)
    ) {
      return origRaw;
    }
    const extra = origTokens.slice(15);
    return [
      formatNum(lb.quadOffsets[0].x),
      formatNum(lb.quadOffsets[0].y),
      formatNum(lb.quadOffsets[1].x),
      formatNum(lb.quadOffsets[1].y),
      formatNum(lb.quadOffsets[2].x),
      formatNum(lb.quadOffsets[2].y),
      formatNum(lb.handleX),
      formatNum(lb.handleY),
      formatNum(lb.alpha),
      formatNum(lb.sun),
      formatNum(lb.color),
      formatNum(lb.fade),
      lb.blinkType || 'None',
      formatNum(lb.blinkRate),
      formatNum(lb.blinkOffset),
      ...extra,
    ].join('~');
  }

  if (obj.spotLight) {
    const sl = obj.spotLight;
    const parsed = origRaw ? parsePlacedObjectStructured('SpotLight', origRaw).spotLight : null;
    if (
      parsed &&
      approxEq(parsed.radius, sl.radius) &&
      approxEq(parsed.alpha, sl.alpha) &&
      parsed.colorType === sl.colorType &&
      approxEq(parsed.handleX, sl.handleX) &&
      approxEq(parsed.handleY, sl.handleY)
    ) {
      return origRaw;
    }
    const extra = origTokens.slice(5);
    return [
      formatNum(sl.radius),
      formatNum(sl.alpha),
      sl.colorType,
      formatNum(sl.handleX),
      formatNum(sl.handleY),
      ...extra,
    ].join('~');
  }

  if (obj.insectGroup) {
    const ig = obj.insectGroup;
    const parsed = origRaw ? parsePlacedObjectStructured('InsectGroup', origRaw).insectGroup : null;
    if (
      parsed &&
      approxEq(parsed.handleX, ig.handleX) &&
      approxEq(parsed.handleY, ig.handleY) &&
      approxEq(parsed.subX, ig.subX) &&
      approxEq(parsed.subY, ig.subY) &&
      parsed.insectType === ig.insectType &&
      approxEq(parsed.density, ig.density)
    ) {
      return origRaw;
    }
    const extra = origTokens.slice(6);
    return [
      formatNum(ig.handleX),
      formatNum(ig.handleY),
      formatNum(ig.subX),
      formatNum(ig.subY),
      ig.insectType,
      formatNum(ig.density),
      ...extra,
    ].join('~');
  }

  if (obj.food) {
    const f = obj.food;
    const parsed = origRaw ? parsePlacedObjectStructured(obj.type, origRaw).food : null;
    if (
      parsed &&
      approxEq(parsed.handleX, f.handleX) &&
      approxEq(parsed.handleY, f.handleY) &&
      parsed.minCount === Math.trunc(f.minCount) &&
      parsed.maxCount === Math.trunc(f.maxCount)
    ) {
      return origRaw;
    }
    const extra = origTokens.slice(4);
    return [
      formatNum(f.handleX),
      formatNum(f.handleY),
      String(Math.trunc(f.minCount)),
      String(Math.trunc(f.maxCount)),
      ...extra,
    ].join('~');
  }

  if (obj.customDecal) {
    const cd = obj.customDecal;
    if (origTokens.length >= 13) {
      const parsed = parsePlacedObjectStructured('CustomDecal', origRaw).customDecal;
      if (parsed && parsed.imageName === cd.imageName && approxEq(parsed.alpha, cd.alpha)) {
        return origRaw;
      }
      const next = [...origTokens];
      next[11] = cd.imageName;
      const aStr = formatNum(cd.alpha);
      next[12] = aStr;
      if (next.length >= 19) {
        next[14] = aStr;
        next[16] = aStr;
        next[18] = aStr;
      }
      return next.join('~');
    }
    const aStr = formatNum(cd.alpha);
    return `0~300~300~295~295~0~-60~-80~0~0.5~0~${cd.imageName}~${aStr}~1~${aStr}~1~${aStr}~1~${aStr}~1`;
  }

  return origRaw;
}

function parsePlacedObjectsList(rawValue: string): ArenaPlacedObject[] {
  const result: ArenaPlacedObject[] = [];
  const entries = rawValue.split(',');
  let idx = 0;

  for (const entry of entries) {
    const trimmed = entry.trim();
    if (!trimmed) continue;
    const parts = trimmed.split('><');
    if (parts.length < 3) continue;

    const type = parts[0].trim();
    const x = parseNum(parts[1], 0);
    const y = parseNum(parts[2], 0);
    const rawData = parts.length > 3 ? parts.slice(3).join('><') : '';

    const structured = parsePlacedObjectStructured(type, rawData);
    result.push({
      id: `po-${idx++}`,
      type,
      x,
      y,
      rawData,
      ...structured,
    });
  }

  return result;
}

function serializePlacedObjectsList(items: ArenaPlacedObject[]): string {
  if (items.length === 0) return '';
  return (
    items
      .map((obj) => {
        const rawData = serializePlacedObjectRawData(obj);
        return `${obj.type}><${formatNum(obj.x)}><${formatNum(obj.y)}><${rawData}`;
      })
      .join(', ') + ', '
  );
}

// ============================================================================
// Effects & AmbientSounds Parsers / Serializers
// ============================================================================

function parseEffectsList(rawValue: string): RoomVisualEffect[] {
  const effects: RoomVisualEffect[] = [];
  for (const part of rawValue.split(',')) {
    const trimmed = part.trim();
    if (!trimmed) continue;
    // Supports negative panelX / panelY, e.g. Fog-0.32-20-20 or Fog-0.32--20--20
    const m = trimmed.match(/^([A-Za-z0-9_]+)-(-?\d+(?:\.\d+)?)-(-?\d+(?:\.\d+)?)-(-?\d+(?:\.\d+)?)$/);
    if (m) {
      effects.push({
        type: m[1],
        amount: parseNum(m[2], 0),
        panelX: parseNum(m[3], 20),
        panelY: parseNum(m[4], 20),
      });
    } else {
      const bits = trimmed.split('-');
      if (bits.length >= 2) {
        effects.push({
          type: bits[0],
          amount: parseNum(bits[1], 0),
          panelX: parseNum(bits[2], 20),
          panelY: parseNum(bits[3], 20),
        });
      }
    }
  }
  return effects;
}

function serializeEffectsList(effects: RoomVisualEffect[]): string {
  if (effects.length === 0) return '';
  return (
    effects
      .map((e) => `${e.type}-${formatNum(e.amount)}-${formatNum(e.panelX)}-${formatNum(e.panelY)}`)
      .join(', ') + ', '
  );
}

function parseAmbientSoundsList(rawValue: string): ArenaAmbientSound[] {
  const sounds: ArenaAmbientSound[] = [];
  let idx = 0;

  for (const entry of rawValue.split(',')) {
    const trimmed = entry.trim();
    if (!trimmed) continue;
    const parts = trimmed.split('><');
    if (parts.length < 6) continue;

    const rawKind = parts[0].trim().toUpperCase();
    const kind: AmbientSoundType =
      rawKind === 'SPOT' ? 'SPOT' : rawKind === 'DIRECTIONAL' ? 'DIRECTIONAL' : 'OMNI';
    const sample = parts[1].trim();
    const x = parseNum(parts[2], 0);
    const y = parseNum(parts[3], 0);
    const volume = parseNum(parts[4], 0.3);
    const pitch = parseNum(parts[5], 1);

    const item: ArenaAmbientSound = {
      id: `sound-${idx++}`,
      kind,
      sample,
      x,
      y,
      volume,
      pitch,
    };

    if (kind === 'SPOT' && parts.length >= 12) {
      item.spotX = parseNum(parts[6], x);
      item.spotY = parseNum(parts[7], y);
      item.handleX = parseNum(parts[8], -160);
      item.handleY = parseNum(parts[9], -140);
      item.direction = parseNum(parts[10], 0);
      item.taper = parseNum(parts[11], 0.45);
    } else if (kind === 'DIRECTIONAL' || parts.length > 6) {
      item.raw = trimmed;
      if (parts.length >= 8) {
        item.handleX = parseNum(parts[6], 0);
        item.handleY = parseNum(parts[7], 0);
      }
    }

    sounds.push(item);
  }

  return sounds;
}

function serializeAmbientSoundsList(sounds: ArenaAmbientSound[]): string {
  if (sounds.length === 0) return '';
  return (
    sounds
      .map((s) => {
        if (s.kind === 'SPOT') {
          const sx = s.spotX ?? s.x;
          const sy = s.spotY ?? s.y;
          const hx = s.handleX ?? -160;
          const hy = s.handleY ?? -140;
          const dir = s.direction ?? 0;
          const taper = s.taper ?? 0.45;
          return `SPOT><${s.sample}><${formatNum(s.x)}><${formatNum(s.y)}><${formatNum(s.volume)}><${formatNum(s.pitch)}><${formatNum(sx)}><${formatNum(sy)}><${formatNum(hx)}><${formatNum(hy)}><${formatNum(dir)}><${formatNum(taper)}`;
        }
        if (s.kind === 'DIRECTIONAL') {
          if (s.raw) return s.raw;
          return `DIRECTIONAL><${s.sample}><${formatNum(s.x)}><${formatNum(s.y)}><${formatNum(s.volume)}><${formatNum(s.pitch)}><${formatNum(s.handleX ?? 0)}><${formatNum(s.handleY ?? 0)}`;
        }
        return `OMNI><${s.sample}><${formatNum(s.x)}><${formatNum(s.y)}><${formatNum(s.volume)}><${formatNum(s.pitch)}`;
      })
      .join(', ') + ', '
  );
}

// ============================================================================
// RoomSettings (`*_settings.txt`) Parser & Serializer
// ============================================================================

export function parseRoomSettingsText(text: string): RoomSettingsData {
  const data: RoomSettingsData = {
    template: 'NONE',
    dangerType: 'Rain',
    palette: 0,
    fadePalette: null,
    effectColorA: 1,
    effectColorB: 4,
    rainIntensity: null,
    rumbleIntensity: null,
    ceilingDrips: null,
    waveSpeed: null,
    waveLength: null,
    waveAmplitude: null,
    secondWaveLength: null,
    secondWaveAmplitude: null,
    clouds: null,
    grime: null,
    randomItemDensity: null,
    randomItemSpearChance: null,
    bkgDroneVolume: null,
    waterReflectionAlpha: null,
    effects: [],
    placedObjects: [],
    ambientSounds: [],
    extraLines: [],
  };

  const lines = String(text ?? '').split(/\r?\n/);

  for (const rawLine of lines) {
    const trimmed = rawLine.trim();
    if (!trimmed) continue;

    const colonIdx = trimmed.indexOf(':');
    if (colonIdx <= 0) {
      data.extraLines.push(rawLine.trimEnd());
      continue;
    }

    const key = trimmed.slice(0, colonIdx).trim();
    const val = trimmed.slice(colonIdx + 1).trim();

    switch (key) {
      case 'Template':
        data.template = val || 'NONE';
        break;
      case 'DangerType':
        data.dangerType = val || 'Rain';
        break;
      case 'Palette':
        data.palette = Math.trunc(parseNum(val, 0));
        break;
      case 'FadePalette': {
        const parts = val
          .split(',')
          .map((p) => p.trim())
          .filter((p) => p.length > 0);
        if (parts.length >= 1) {
          const pal = Math.trunc(parseNum(parts[0], -1));
          if (pal >= 0) {
            const strengths = parts
              .slice(1)
              .map((p) => parseNum(p, 0))
              .map((v) => Math.max(0, Math.min(1, v)));
            data.fadePalette = {
              palette: pal,
              strengths: strengths.length > 0 ? strengths : [0],
            };
          }
        }
        break;
      }
      case 'EffectColorA':
        data.effectColorA = Math.trunc(parseNum(val, 1));
        break;
      case 'EffectColorB':
        data.effectColorB = Math.trunc(parseNum(val, 4));
        break;
      case 'RainIntensity':
        data.rainIntensity = parseOptionalNum(val);
        break;
      case 'RumbleIntensity':
        data.rumbleIntensity = parseOptionalNum(val);
        break;
      case 'CeilingDrips':
        data.ceilingDrips = parseOptionalNum(val);
        break;
      case 'WaveSpeed':
        data.waveSpeed = parseOptionalNum(val);
        break;
      case 'WaveLength':
        data.waveLength = parseOptionalNum(val);
        break;
      case 'WaveAmplitude':
        data.waveAmplitude = parseOptionalNum(val);
        break;
      case 'SecondWaveLength':
        data.secondWaveLength = parseOptionalNum(val);
        break;
      case 'SecondWaveAmplitude':
        data.secondWaveAmplitude = parseOptionalNum(val);
        break;
      case 'Clouds':
        data.clouds = parseOptionalNum(val);
        break;
      case 'Grime':
        data.grime = parseOptionalNum(val);
        break;
      case 'RandomItemDensity':
        data.randomItemDensity = parseOptionalNum(val);
        break;
      case 'RandomItemSpearChance':
        data.randomItemSpearChance = parseOptionalNum(val);
        break;
      case 'BkgDroneVolume':
        data.bkgDroneVolume = parseOptionalNum(val);
        break;
      case 'WaterReflectionAlpha':
        data.waterReflectionAlpha = parseOptionalNum(val);
        break;
      case 'Effects':
        data.effects = parseEffectsList(val);
        break;
      case 'PlacedObjects':
        data.placedObjects = parsePlacedObjectsList(val);
        break;
      case 'AmbientSounds':
        data.ambientSounds = parseAmbientSoundsList(val);
        break;
      default:
        data.extraLines.push(rawLine.trimEnd());
        break;
    }
  }

  return data;
}

export function serializeRoomSettingsText(data: RoomSettingsData): string {
  const lines: string[] = [];

  lines.push(`Template: ${data.template || 'NONE'}`);
  if (data.dangerType) lines.push(`DangerType: ${data.dangerType}`);
  if (data.rainIntensity !== null && data.rainIntensity !== undefined) {
    lines.push(`RainIntensity: ${formatNum(data.rainIntensity)}`);
  }
  if (data.rumbleIntensity !== null && data.rumbleIntensity !== undefined) {
    lines.push(`RumbleIntensity: ${formatNum(data.rumbleIntensity)}`);
  }
  if (data.ceilingDrips !== null && data.ceilingDrips !== undefined) {
    lines.push(`CeilingDrips: ${formatNum(data.ceilingDrips)}`);
  }
  if (data.waveSpeed !== null && data.waveSpeed !== undefined) {
    lines.push(`WaveSpeed: ${formatNum(data.waveSpeed)}`);
  }
  if (data.waveLength !== null && data.waveLength !== undefined) {
    lines.push(`WaveLength: ${formatNum(data.waveLength)}`);
  }
  if (data.waveAmplitude !== null && data.waveAmplitude !== undefined) {
    lines.push(`WaveAmplitude: ${formatNum(data.waveAmplitude)}`);
  }
  if (data.secondWaveLength !== null && data.secondWaveLength !== undefined) {
    lines.push(`SecondWaveLength: ${formatNum(data.secondWaveLength)}`);
  }
  if (data.secondWaveAmplitude !== null && data.secondWaveAmplitude !== undefined) {
    lines.push(`SecondWaveAmplitude: ${formatNum(data.secondWaveAmplitude)}`);
  }
  if (data.clouds !== null && data.clouds !== undefined) {
    lines.push(`Clouds: ${formatNum(data.clouds)}`);
  }
  if (data.grime !== null && data.grime !== undefined) {
    lines.push(`Grime: ${formatNum(data.grime)}`);
  }
  if (data.randomItemDensity !== null && data.randomItemDensity !== undefined) {
    lines.push(`RandomItemDensity: ${formatNum(data.randomItemDensity)}`);
  }
  if (data.randomItemSpearChance !== null && data.randomItemSpearChance !== undefined) {
    lines.push(`RandomItemSpearChance: ${formatNum(data.randomItemSpearChance)}`);
  }
  if (data.bkgDroneVolume !== null && data.bkgDroneVolume !== undefined) {
    lines.push(`BkgDroneVolume: ${formatNum(data.bkgDroneVolume)}`);
  }
  if (data.waterReflectionAlpha !== null && data.waterReflectionAlpha !== undefined) {
    lines.push(`WaterReflectionAlpha: ${formatNum(data.waterReflectionAlpha)}`);
  }

  lines.push(`Palette: ${Math.trunc(data.palette ?? 0)}`);
  if (data.fadePalette && Number.isFinite(data.fadePalette.palette) && data.fadePalette.palette >= 0) {
    const strengths =
      Array.isArray(data.fadePalette.strengths) && data.fadePalette.strengths.length > 0
        ? data.fadePalette.strengths.map((s) => formatNum(Math.max(0, Math.min(1, s))))
        : ['0'];
    lines.push(`FadePalette: ${Math.trunc(data.fadePalette.palette)}, ${strengths.join(', ')}`);
  }
  lines.push(`EffectColorA: ${Math.trunc(data.effectColorA ?? 1)}`);
  lines.push(`EffectColorB: ${Math.trunc(data.effectColorB ?? 4)}`);

  if (data.effects && data.effects.length > 0) {
    lines.push(`Effects: ${serializeEffectsList(data.effects)}`);
  }
  if (data.placedObjects && data.placedObjects.length > 0) {
    lines.push(`PlacedObjects: ${serializePlacedObjectsList(data.placedObjects)}`);
  }
  if (data.ambientSounds && data.ambientSounds.length > 0) {
    lines.push(`AmbientSounds: ${serializeAmbientSoundsList(data.ambientSounds)}`);
  }

  for (const extra of data.extraLines || []) {
    if (extra.trim()) {
      lines.push(extra.trimEnd());
    }
  }

  return lines.join('\r\n') + '\r\n';
}

// ============================================================================
// Arena Spawns (`*_arena.txt`) Parser & Serializer
// ============================================================================

export function parseArenaSpawnsText(text: string): ArenaSpawnsData {
  const data: ArenaSpawnsData = {
    goalAmount: null,
    denGroups: [],
    creatureGroups: [],
    creatures: [],
    extraLines: [],
  };

  const lines = String(text ?? '').split(/\r?\n/);
  let spawnIdx = 0;

  for (const rawLine of lines) {
    const trimmed = rawLine.trim();
    if (!trimmed) continue;

    // Preserve comment lines verbatim
    if (trimmed.startsWith('//') || trimmed.startsWith('#')) {
      data.extraLines.push(rawLine.trimEnd());
      continue;
    }

    const parts = trimmed.split(/\s+-\s+/).map((p) => p.trim());
    const head = parts[0];

    if (/^GoalAmount$/i.test(head) && parts.length >= 2) {
      const n = parseOptionalNum(parts[1]);
      if (n !== null) {
        data.goalAmount = Math.trunc(n);
        continue;
      }
    }

    if (/^DenGroup$/i.test(head) && parts.length >= 3) {
      const name = parts[1];
      const dens = parts[2]
        .split(',')
        .map((s) => Number(s.trim()))
        .filter((n) => Number.isFinite(n))
        .map((n) => Math.trunc(n));
      data.denGroups.push({ name, dens });
      continue;
    }

    if (/^CreatureGroup$/i.test(head) && parts.length >= 2) {
      const cg: ArenaCreatureGroup = { name: parts[1] };
      for (const token of parts.slice(2)) {
        const lower = token.toLowerCase();
        if (lower.startsWith('chance:')) {
          cg.chance = parseNum(token.slice(7), 1);
        } else if (lower.startsWith('symbol:')) {
          cg.symbol = token.slice(7).trim();
        }
      }
      data.creatureGroups.push(cg);
      continue;
    }

    if (/^Creature$/i.test(head) && parts.length >= 2) {
      const spawn: ArenaCreatureSpawn = {
        id: `spawn-${spawnIdx++}`,
        creature: parts[1],
        dens: '-1',
        chance: 1,
        amount: '',
        group: null,
        rare: false,
        symbol: null,
      };
      for (const token of parts.slice(2)) {
        const lower = token.toLowerCase();
        if (lower === 'rare') {
          spawn.rare = true;
        } else if (lower.startsWith('dens:')) {
          spawn.dens = token.slice(5).trim();
        } else if (lower.startsWith('chance:')) {
          spawn.chance = parseNum(token.slice(7), 1);
        } else if (lower.startsWith('amount:')) {
          spawn.amount = token.slice(7).trim();
        } else if (lower.startsWith('group:')) {
          spawn.group = token.slice(6).trim() || null;
        } else if (lower.startsWith('symbol:')) {
          spawn.symbol = token.slice(7).trim() || null;
        }
      }
      data.creatures.push(spawn);
      continue;
    }

    data.extraLines.push(rawLine.trimEnd());
  }

  return data;
}

export function serializeArenaSpawnsText(data: ArenaSpawnsData): string {
  const lines: string[] = [];

  if (data.goalAmount !== null && data.goalAmount !== undefined) {
    lines.push(`GoalAmount - ${Math.trunc(data.goalAmount)}`);
    lines.push('');
  }

  if (data.denGroups && data.denGroups.length > 0) {
    for (const dg of data.denGroups) {
      lines.push(`DenGroup - ${dg.name} - ${dg.dens.map((d) => Math.trunc(d)).join(',')}`);
    }
    lines.push('');
  }

  const groupMap = new Map<string, ArenaCreatureGroup>();
  for (const cg of data.creatureGroups || []) {
    groupMap.set(cg.name, cg);
  }
  const emittedGroups = new Set<string>();
  const creatures = data.creatures || [];

  const formatGroupLine = (cg: ArenaCreatureGroup): string => {
    const tokens = ['CreatureGroup', cg.name];
    if (cg.chance !== undefined && cg.chance !== null) {
      tokens.push(`chance:${formatNum(cg.chance)}`);
    }
    if (cg.symbol) {
      tokens.push(`symbol:${cg.symbol}`);
    }
    return tokens.join(' - ');
  };

  let prevGroup: string | null = null;
  for (const c of creatures) {
    if (c.group && groupMap.has(c.group) && !emittedGroups.has(c.group)) {
      if (lines.length > 0 && lines[lines.length - 1] !== '') {
        lines.push('');
      }
      lines.push(formatGroupLine(groupMap.get(c.group)!));
      emittedGroups.add(c.group);
    } else if (!c.group && prevGroup !== null) {
      // Keep clean separation when transitioning from a group block to standalone creatures
    }
    lines.push(formatCreatureSpawnLine(c));
    prevGroup = c.group ?? null;
  }

  // Emit any declared CreatureGroups that had no creatures yet
  for (const cg of data.creatureGroups || []) {
    if (!emittedGroups.has(cg.name)) {
      if (lines.length > 0 && lines[lines.length - 1] !== '') {
        lines.push('');
      }
      lines.push(formatGroupLine(cg));
      emittedGroups.add(cg.name);
    }
  }

  for (const extra of data.extraLines || []) {
    if (extra.trim()) {
      lines.push(extra.trimEnd());
    }
  }

  // Collapse trailing empty lines to single newline
  while (lines.length > 0 && lines[lines.length - 1] === '') {
    lines.pop();
  }
  return lines.join('\r\n') + '\r\n';
}

function formatCreatureSpawnLine(c: ArenaCreatureSpawn): string {
  const tokens = [`Creature`, c.creature];
  if (c.dens !== undefined && c.dens !== '') {
    tokens.push(`dens:${c.dens}`);
  }
  if (c.chance !== undefined && c.chance !== null) {
    tokens.push(`chance:${formatNum(c.chance)}`);
  }
  if (c.amount !== undefined && c.amount !== '') {
    tokens.push(`amount:${c.amount}`);
  }
  if (c.group) {
    tokens.push(`group:${c.group}`);
  }
  if (c.symbol) {
    tokens.push(`symbol:${c.symbol}`);
  }
  if (c.rare) {
    tokens.push('RARE');
  }
  return tokens.join(' - ');
}

// ============================================================================
// File Discovery & Disk Load/Save
// ============================================================================

export interface ResolvedArenaSettingsFiles {
  arenaName: string;
  levelsDir: string;
  settingsPath: string;
  arenaPath: string;
  settingsExists: boolean;
  arenaExists: boolean;
}

function normalizeArenaNameForMatch(name: string): string {
  return name.toLowerCase().replace(/[\s_-]+/g, ' ').trim();
}

export function resolveArenaSettingsFiles(
  projectDir: string,
  roomPath: string | null
): ResolvedArenaSettingsFiles {
  const absProject = path.resolve(projectDir);
  const modDir = fs.existsSync(path.join(absProject, 'mod'))
    ? path.join(absProject, 'mod')
    : absProject;
  const levelsDir = path.join(modDir, 'levels');

  const roomStem = roomPath
    ? path.basename(roomPath, path.extname(roomPath))
    : path.basename(absProject);
  const fallbackArenaName = roomStem.replace(/_/g, ' ');
  const normalizedTarget = normalizeArenaNameForMatch(roomStem);

  let foundSettings: string | null = null;
  let foundArena: string | null = null;
  let discoveredArenaName: string | null = null;

  if (fs.existsSync(levelsDir) && fs.statSync(levelsDir).isDirectory()) {
    const files = fs.readdirSync(levelsDir);
    const settingsFiles = files.filter((f) => /_settings\.txt$/i.test(f));
    const arenaFiles = files.filter((f) => /_arena\.txt$/i.test(f));

    const matchedSettings =
      settingsFiles.find(
        (f) => normalizeArenaNameForMatch(f.replace(/_settings\.txt$/i, '')) === normalizedTarget
      ) ?? settingsFiles[0];

    if (matchedSettings) {
      foundSettings = path.join(levelsDir, matchedSettings);
      discoveredArenaName = matchedSettings.replace(/_settings\.txt$/i, '');
    }

    const matchedArena =
      arenaFiles.find(
        (f) => normalizeArenaNameForMatch(f.replace(/_arena\.txt$/i, '')) === normalizedTarget
      ) ??
      (discoveredArenaName
        ? arenaFiles.find(
            (f) =>
              f.replace(/_arena\.txt$/i, '').toLowerCase() === discoveredArenaName!.toLowerCase()
          )
        : undefined) ??
      arenaFiles[0];

    if (matchedArena) {
      foundArena = path.join(levelsDir, matchedArena);
      if (!discoveredArenaName) {
        discoveredArenaName = matchedArena.replace(/_arena\.txt$/i, '');
      }
    }
  }

  const arenaName = discoveredArenaName || fallbackArenaName;
  const settingsPath = foundSettings ?? path.join(levelsDir, `${arenaName}_settings.txt`);
  const arenaPath = foundArena ?? path.join(levelsDir, `${arenaName}_arena.txt`);

  return {
    arenaName,
    levelsDir,
    settingsPath,
    arenaPath,
    settingsExists: fs.existsSync(settingsPath),
    arenaExists: fs.existsSync(arenaPath),
  };
}

export function loadArenaSettingsPayload(
  projectDir: string,
  roomPath: string | null
): ArenaSettingsPayload {
  const resolved = resolveArenaSettingsFiles(projectDir, roomPath);

  const rawSettings = resolved.settingsExists
    ? fs.readFileSync(resolved.settingsPath, 'utf8')
    : '';
  const rawArena = resolved.arenaExists ? fs.readFileSync(resolved.arenaPath, 'utf8') : '';

  const settings = resolved.settingsExists
    ? parseRoomSettingsText(rawSettings)
    : createDefaultRoomSettings();
  const arena = resolved.arenaExists
    ? parseArenaSpawnsText(rawArena)
    : createDefaultArenaSpawns();

  return {
    arenaName: resolved.arenaName,
    settingsPath: resolved.settingsPath,
    arenaPath: resolved.arenaPath,
    settingsExists: resolved.settingsExists,
    arenaExists: resolved.arenaExists,
    settings,
    arena,
    rawSettings: resolved.settingsExists ? rawSettings : serializeRoomSettingsText(settings),
    rawArena: resolved.arenaExists ? rawArena : serializeArenaSpawnsText(arena),
  };
}

export function saveArenaSettingsPayload(
  projectDir: string,
  roomPath: string | null,
  req: ArenaSettingsUpdateRequest,
  confinement: ConfinementOptions = {},
  cameraCount = 1
): ArenaSettingsPayload {
  const resolved = resolveArenaSettingsFiles(projectDir, roomPath);
  assertWritablePath(resolved.levelsDir, confinement);
  assertWritablePath(resolved.settingsPath, confinement);
  assertWritablePath(resolved.arenaPath, confinement);

  fs.mkdirSync(resolved.levelsDir, { recursive: true });

  if (req.rawSettings !== undefined) {
    fs.writeFileSync(resolved.settingsPath, req.rawSettings, 'utf8');
  } else if (req.settings !== undefined) {
    const camCount = Math.max(1, Math.trunc(cameraCount || 1));
    let normalizedSettings = req.settings;
    if (
      normalizedSettings.fadePalette &&
      Number.isFinite(normalizedSettings.fadePalette.palette) &&
      normalizedSettings.fadePalette.palette >= 0
    ) {
      const rawStrengths = Array.isArray(normalizedSettings.fadePalette.strengths)
        ? normalizedSettings.fadePalette.strengths
        : [];
      const fallback = rawStrengths.length > 0 ? rawStrengths[rawStrengths.length - 1] : 0;
      if (rawStrengths.length < camCount) {
        const padded = [...rawStrengths];
        while (padded.length < camCount) padded.push(fallback);
        normalizedSettings = {
          ...normalizedSettings,
          fadePalette: {
            palette: normalizedSettings.fadePalette.palette,
            strengths: padded,
          },
        };
      }
    }
    const serialized = serializeRoomSettingsText(normalizedSettings);
    fs.writeFileSync(resolved.settingsPath, serialized, 'utf8');
  }

  if (req.rawArena !== undefined) {
    fs.writeFileSync(resolved.arenaPath, req.rawArena, 'utf8');
  } else if (req.arena !== undefined) {
    const serialized = serializeArenaSpawnsText(req.arena);
    fs.writeFileSync(resolved.arenaPath, serialized, 'utf8');
  }

  return loadArenaSettingsPayload(projectDir, roomPath);
}

export function applyPaletteToArenaSettings(
  projectDir: string,
  roomPath: string | null,
  req: SavePaletteToSettingsRequest,
  confinement: ConfinementOptions = {},
  cameraCount = 1
): ArenaSettingsPayload {
  const current = loadArenaSettingsPayload(projectDir, roomPath);
  const camCount = Math.max(1, Math.trunc(cameraCount || 1));
  const nextSettings: RoomSettingsData = {
    ...current.settings,
    palette: Math.trunc(req.palette),
  };

  if (req.fadePalette !== undefined) {
    if (req.fadePalette === null || req.fadePalette < 0) {
      nextSettings.fadePalette = null;
    } else {
      const strength = Math.max(0, Math.min(1, Number(req.fadeStrength ?? 0.25)));
      const fadeCfg: FadePaletteConfig = {
        palette: Math.trunc(req.fadePalette),
        strengths: Array.from({ length: camCount }, () => strength),
      };
      nextSettings.fadePalette = fadeCfg;
    }
  }

  if (req.effectColorA !== undefined) {
    nextSettings.effectColorA = Math.trunc(req.effectColorA);
  }
  if (req.effectColorB !== undefined) {
    nextSettings.effectColorB = Math.trunc(req.effectColorB);
  }

  return saveArenaSettingsPayload(
    projectDir,
    roomPath,
    { settings: nextSettings },
    confinement,
    camCount
  );
}
