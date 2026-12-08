/**
 * Material swatches, item badges, and depth-coding palettes for ArenaCanvas.
 */

import type { CatalogMaterial } from '@shared/types';
import { MULTIPLAYER_ITEM_META } from '@shared/constants';

const FALLBACK_MATERIAL_HEX: Readonly<Record<string, string>> = {
  Concrete: '#8c949e',
  Standard: '#7e8691',
  Steel: '#64748b',
  BigMetal: '#475569',
  'Big Metal': '#475569',
  'Rough Rock': '#7c6f64',
  Rock: '#78716c',
  Brick: '#a1624b',
  Scaffolding: '#b45309',
  'Dense Pipes': '#576574',
  Pipes: '#607d8b',
  'Temple Stone': '#8b8378',
  Trash: '#6b705c',
  Dunes: '#c29b61',
  Sand: '#d4a373',
  'Small Pipes': '#5f7482',
  '4Mosaic': '#7e6b8f',
  '3DBricks': '#946b5c',
  'AltGrateA': '#5c6b73',
  'AltGrateB': '#526069',
  'NonSolid Metal': '#4b5c6b',
  'Chaotic Stone': '#6c6863',
  'Chaotic Stone 2': '#615d58',
  'Small Stone': '#857f76',
  'MegaTrash': '#5d6352',
  'Tiny Signs': '#7a8899',
  'SuperStructureFuses': '#3b82f6',
  'Deep Processing': '#4f46e5',
  'Metal Wall': '#526275',
  'Machine Box': '#637081',
  'Flat Stone': '#827e78',
  'Large Stone': '#736f69',
  'Square Stone': '#7a756e',
  'Tall Bricks': '#9b6a58',
  'Ceramic': '#cbd5e1',
  'Dirt': '#785a46',
  'Moss': '#4d7c0f',
};

function hashMaterialColor(name: string): string {
  let hash = 2166136261;
  for (let i = 0; i < name.length; i++) {
    hash ^= name.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const hue = Math.abs(hash) % 360;
  const sat = 30 + (Math.abs(hash >> 8) % 28);
  const light = 46 + (Math.abs(hash >> 16) % 16);
  return `hsl(${hue}, ${sat}%, ${light}%)`;
}

export function buildMaterialColorLookup(
  materials: readonly CatalogMaterial[]
): Map<string, string> {
  const map = new Map<string, string>();
  for (const m of materials) {
    if (Array.isArray(m.color) && m.color.length >= 3) {
      const [r, g, b] = m.color;
      map.set(m.name, `rgb(${Math.round(r)}, ${Math.round(g)}, ${Math.round(b)})`);
    }
  }
  return map;
}

export function getMaterialColor(
  materialName: string | null | undefined,
  lookup: ReadonlyMap<string, string>
): string | null {
  if (!materialName) return null;
  const fromCatalog = lookup.get(materialName);
  if (fromCatalog) return fromCatalog;
  const fromFallback = FALLBACK_MATERIAL_HEX[materialName];
  if (fromFallback) return fromFallback;
  return hashMaterialColor(materialName);
}

/**
 * Depth color coding for Rain World props (`depthOffset` 0..29 mapped to L1/L2/L3).
 */
export function getPropDepthColors(depthOffset: number): {
  stroke: string;
  fill: string;
  label: string;
  band: 'L1' | 'L2' | 'L3';
} {
  if (depthOffset < 10) {
    return {
      stroke: '#22d3ee',
      fill: 'rgba(34, 211, 238, 0.16)',
      label: '#67e8f9',
      band: 'L1',
    };
  }
  if (depthOffset < 20) {
    return {
      stroke: '#f59e0b',
      fill: 'rgba(245, 158, 11, 0.14)',
      label: '#fcd34d',
      band: 'L2',
    };
  }
  return {
    stroke: '#a78bfa',
    fill: 'rgba(167, 139, 250, 0.14)',
    label: '#c4b5fd',
    band: 'L3',
  };
}

const ITEM_BADGE_MAP: Readonly<Record<string, { badge: string; color: string }>> = {
  Spear: { badge: 'SPR', color: '#e2e8f0' },
  Rock: { badge: 'RCK', color: '#a8a29e' },
  ExplosiveSpear: { badge: 'XSP', color: '#f97316' },
  ElectricSpear: { badge: 'ESP', color: '#38bdf8' },
  Bomb: { badge: 'BMB', color: '#ef4444' },
  SporePlant: { badge: 'BEE', color: '#facc15' },
  FirecrackerPlant: { badge: 'CHR', color: '#fb7185' },
  FlashBang: { badge: 'FLS', color: '#67e8f9' },
  FlareBomb: { badge: 'FLR', color: '#a5f3fc' },
  Lantern: { badge: 'LTN', color: '#fbbf24' },
  PuffBall: { badge: 'PUF', color: '#c084fc' },
  VultureMask: { badge: 'MSK', color: '#fde68a' },
  Mushroom: { badge: 'MSH', color: '#fef08a' },
  SlimeMold: { badge: 'SLM', color: '#fb923c' },
  DangleFruit: { badge: 'FRT', color: '#3b82f6' },
  BubbleGrass: { badge: 'BBL', color: '#4ade80' },
  FlyLure: { badge: 'NIP', color: '#a3e635' },
  WaterNut: { badge: 'NUT', color: '#60a5fa' },
  GlowWeed: { badge: 'GLW', color: '#bef264' },
  GooieDuck: { badge: 'GOO', color: '#2dd4bf' },
  LillyPuck: { badge: 'LLY', color: '#818cf8' },
  FireEgg: { badge: 'EGG', color: '#f43f5e' },
  SingularityBomb: { badge: 'SGB', color: '#22d3ee' },
  InsectGroup: { badge: 'INS', color: '#a3e635' },
  ButterflyA: { badge: 'BTF', color: '#38bdf8' },
  FireFly: { badge: 'FLY', color: '#fde047' },
  LightBeam: { badge: 'LBM', color: '#fcd34d' },
  LightSource: { badge: 'LGT', color: '#fef08a' },
  SpotLight: { badge: 'SPT', color: '#7dd3fc' },
  CustomDecal: { badge: 'DCL', color: '#f472b6' },
};

const MULTIPLAYER_COLOR_BY_TYPE = new Map(
  MULTIPLAYER_ITEM_META.map((m) => [m.type as string, m.color])
);

export function getArenaObjectVisual(
  type: string,
  subName?: string
): { badge: string; color: string } {
  if (subName && ITEM_BADGE_MAP[subName]) {
    return ITEM_BADGE_MAP[subName];
  }
  if (ITEM_BADGE_MAP[type]) {
    return ITEM_BADGE_MAP[type];
  }
  if (subName && MULTIPLAYER_COLOR_BY_TYPE.has(subName)) {
    return {
      badge: subName.slice(0, 3).toUpperCase(),
      color: MULTIPLAYER_COLOR_BY_TYPE.get(subName)!,
    };
  }
  const source = subName || type || 'OBJ';
  return {
    badge: source.replace(/[^A-Za-z0-9]/g, '').slice(0, 3).toUpperCase() || 'OBJ',
    color: '#94a3b8',
  };
}
