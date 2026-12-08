/**
 * Shared constants, enums, metadata, and Rain World v1.11.8 coordinate helpers
 * for Rain World Arena Studio.
 *
 * Parity-locked with `rained-mcp/src/level/constants.js` & Rain World v1.11.8 (Watcher DLC).
 */

export const STUDIO_HOST = '127.0.0.1' as const;
export const DEFAULT_SERVER_PORT = 4174 as const;
export const DEFAULT_CLIENT_PORT = 5173 as const;
export const MAX_HISTORY_STEPS = 100 as const;

export const LAYER_COUNT = 3 as const;
export const TILE_PIXEL_SIZE = 20 as const;
export const LIGHTMAP_MARGIN_PX = 150 as const;

export const CAMERA_SIZE = Object.freeze({ width: 70, height: 40 });
export const CAMERA_WIDESCREEN_SIZE = Object.freeze({ width: 68.3, height: 38.4 });
export const CAMERA_STANDARD_SIZE = Object.freeze({ width: 51.2, height: 38.4 });

// ============================================================================
// Rain World / Rained Geometry Types (exact parity with rained-mcp)
// ============================================================================

export const GEO_TYPE = Object.freeze({
  AIR: 0,
  SOLID: 1,
  SLOPE_RIGHT_UP: 2,   // NE: solid bottom-left (◣), visual slope '\'
  SLOPE_LEFT_UP: 3,    // NW: solid bottom-right (◢), visual slope '/'
  SLOPE_RIGHT_DOWN: 4, // SE: solid top-left (◤), ceiling slope '>'
  SLOPE_LEFT_DOWN: 5,  // SW: solid top-right (◥), ceiling slope '<'
  PLATFORM: 6,
  SHORTCUT_ENTRANCE: 7,
  GLASS: 9,
} as const);

export type GeoTypeId = (typeof GEO_TYPE)[keyof typeof GEO_TYPE];

export type GeoName =
  | 'air'
  | 'solid'
  | 'slope_right_up'
  | 'slope_left_up'
  | 'slope_right_down'
  | 'slope_left_down'
  | 'platform'
  | 'shortcut_entrance'
  | 'glass';

export const GEO_NAMES: Readonly<Record<GeoTypeId, GeoName>> = Object.freeze({
  [GEO_TYPE.AIR]: 'air',
  [GEO_TYPE.SOLID]: 'solid',
  [GEO_TYPE.SLOPE_RIGHT_UP]: 'slope_right_up',
  [GEO_TYPE.SLOPE_LEFT_UP]: 'slope_left_up',
  [GEO_TYPE.SLOPE_RIGHT_DOWN]: 'slope_right_down',
  [GEO_TYPE.SLOPE_LEFT_DOWN]: 'slope_left_down',
  [GEO_TYPE.PLATFORM]: 'platform',
  [GEO_TYPE.SHORTCUT_ENTRANCE]: 'shortcut_entrance',
  [GEO_TYPE.GLASS]: 'glass',
});

export interface GeoMeta {
  id: GeoTypeId;
  name: GeoName;
  label: string;
  shortLabel: string;
  color: string;
  description: string;
}

export const GEO_META: Readonly<Record<GeoTypeId, GeoMeta>> = Object.freeze({
  [GEO_TYPE.AIR]: {
    id: GEO_TYPE.AIR,
    name: 'air',
    label: 'Air',
    shortLabel: 'AIR',
    color: '#18181b',
    description: 'Empty open space',
  },
  [GEO_TYPE.SOLID]: {
    id: GEO_TYPE.SOLID,
    name: 'solid',
    label: 'Solid Wall',
    shortLabel: 'SOL',
    color: '#d4d4d8',
    description: 'Opaque solid collision tile',
  },
  [GEO_TYPE.SLOPE_RIGHT_UP]: {
    id: GEO_TYPE.SLOPE_RIGHT_UP,
    name: 'slope_right_up',
    label: 'Slope NE (◣)',
    shortLabel: '◣',
    color: '#a1a1aa',
    description: 'Floor slope descending right (solid bottom-left)',
  },
  [GEO_TYPE.SLOPE_LEFT_UP]: {
    id: GEO_TYPE.SLOPE_LEFT_UP,
    name: 'slope_left_up',
    label: 'Slope NW (◢)',
    shortLabel: '◢',
    color: '#a1a1aa',
    description: 'Floor slope ascending right (solid bottom-right)',
  },
  [GEO_TYPE.SLOPE_RIGHT_DOWN]: {
    id: GEO_TYPE.SLOPE_RIGHT_DOWN,
    name: 'slope_right_down',
    label: 'Slope SE (◤)',
    shortLabel: '◤',
    color: '#a1a1aa',
    description: 'Ceiling slope (solid top-left)',
  },
  [GEO_TYPE.SLOPE_LEFT_DOWN]: {
    id: GEO_TYPE.SLOPE_LEFT_DOWN,
    name: 'slope_left_down',
    label: 'Slope SW (◥)',
    shortLabel: '◥',
    color: '#a1a1aa',
    description: 'Ceiling slope (solid top-right)',
  },
  [GEO_TYPE.PLATFORM]: {
    id: GEO_TYPE.PLATFORM,
    name: 'platform',
    label: 'Platform',
    shortLabel: 'PLT',
    color: '#fbbf24',
    description: 'One-way pass-through floor slab',
  },
  [GEO_TYPE.SHORTCUT_ENTRANCE]: {
    id: GEO_TYPE.SHORTCUT_ENTRANCE,
    name: 'shortcut_entrance',
    label: 'Shortcut Entrance',
    shortLabel: 'ENT',
    color: '#22d3ee',
    description: 'Pipe mouth (requires 3x3 solid collar with 1 open side)',
  },
  [GEO_TYPE.GLASS]: {
    id: GEO_TYPE.GLASS,
    name: 'glass',
    label: 'Glass / Invisible Wall',
    shortLabel: 'GLS',
    color: '#38bdf8',
    description: 'Invisible collision wall',
  },
});

// ============================================================================
// Rain World / Rained 1-Based LevelObject IDs (exact parity with rained-mcp)
// ============================================================================

export const OBJECT_TYPE = Object.freeze({
  HORIZONTAL_BEAM: 1,
  VERTICAL_BEAM: 2,
  HIVE: 3,
  // 4 is auto-serialized by VanillaFileFormat alongside ShortcutEntrance
  SHORTCUT: 5,
  ENTRANCE: 6,
  CREATURE_DEN: 7,
  ROCK: 9,
  SPEAR: 10,
  CRACK: 11,
  FORBID_FLY_CHAIN: 12,
  GARBAGE_WORM: 13,
  WATERFALL: 18,
  WHACK_A_MOLE_HOLE: 19,
  WORM_GRASS: 20,
  SCAVENGER_HOLE: 21,
} as const);

export type ObjectTypeId = (typeof OBJECT_TYPE)[keyof typeof OBJECT_TYPE];

export type ObjectName =
  | 'horizontal_beam'
  | 'vertical_beam'
  | 'hive'
  | 'shortcut'
  | 'entrance'
  | 'creature_den'
  | 'rock'
  | 'spear'
  | 'crack'
  | 'forbid_fly_chain'
  | 'garbage_worm'
  | 'waterfall'
  | 'whack_a_mole_hole'
  | 'worm_grass'
  | 'scavenger_hole';

export const OBJECT_NAMES: Readonly<Record<ObjectTypeId, ObjectName>> = Object.freeze({
  [OBJECT_TYPE.HORIZONTAL_BEAM]: 'horizontal_beam',
  [OBJECT_TYPE.VERTICAL_BEAM]: 'vertical_beam',
  [OBJECT_TYPE.HIVE]: 'hive',
  [OBJECT_TYPE.SHORTCUT]: 'shortcut',
  [OBJECT_TYPE.ENTRANCE]: 'entrance',
  [OBJECT_TYPE.CREATURE_DEN]: 'creature_den',
  [OBJECT_TYPE.ROCK]: 'rock',
  [OBJECT_TYPE.SPEAR]: 'spear',
  [OBJECT_TYPE.CRACK]: 'crack',
  [OBJECT_TYPE.FORBID_FLY_CHAIN]: 'forbid_fly_chain',
  [OBJECT_TYPE.GARBAGE_WORM]: 'garbage_worm',
  [OBJECT_TYPE.WATERFALL]: 'waterfall',
  [OBJECT_TYPE.WHACK_A_MOLE_HOLE]: 'whack_a_mole_hole',
  [OBJECT_TYPE.WORM_GRASS]: 'worm_grass',
  [OBJECT_TYPE.SCAVENGER_HOLE]: 'scavenger_hole',
});

export type ObjectCategory = 'poles' | 'shortcuts' | 'hazards' | 'spawns' | 'decor';

export interface ObjectMeta {
  id: ObjectTypeId;
  name: ObjectName;
  label: string;
  badge: string;
  color: string;
  category: ObjectCategory;
  description: string;
}

export const OBJECT_META: Readonly<Record<ObjectTypeId, ObjectMeta>> = Object.freeze({
  [OBJECT_TYPE.HORIZONTAL_BEAM]: {
    id: OBJECT_TYPE.HORIZONTAL_BEAM,
    name: 'horizontal_beam',
    label: 'Horizontal Pole',
    badge: 'H',
    color: '#e4e4e7',
    category: 'poles',
    description: 'Climbable horizontal pole',
  },
  [OBJECT_TYPE.VERTICAL_BEAM]: {
    id: OBJECT_TYPE.VERTICAL_BEAM,
    name: 'vertical_beam',
    label: 'Vertical Pole',
    badge: 'V',
    color: '#e4e4e7',
    category: 'poles',
    description: 'Climbable vertical pole',
  },
  [OBJECT_TYPE.HIVE]: {
    id: OBJECT_TYPE.HIVE,
    name: 'hive',
    label: 'Batfly Hive',
    badge: 'HV',
    color: '#facc15',
    category: 'spawns',
    description: 'Batfly hive nest on ceiling/floor',
  },
  [OBJECT_TYPE.SHORTCUT]: {
    id: OBJECT_TYPE.SHORTCUT,
    name: 'shortcut',
    label: 'Shortcut Dot',
    badge: '•',
    color: '#38bdf8',
    category: 'shortcuts',
    description: 'Orthogonal pipe segment inside solid terrain',
  },
  [OBJECT_TYPE.ENTRANCE]: {
    id: OBJECT_TYPE.ENTRANCE,
    name: 'entrance',
    label: 'Room Entrance (Player Spawn)',
    badge: 'EX',
    color: '#34d399',
    category: 'shortcuts',
    description: 'Indexed Arena player spawn / room exit endpoint',
  },
  [OBJECT_TYPE.CREATURE_DEN]: {
    id: OBJECT_TYPE.CREATURE_DEN,
    name: 'creature_den',
    label: 'Creature Den',
    badge: 'DN',
    color: '#f43f5e',
    category: 'shortcuts',
    description: 'Indexed creature den endpoint used by *_arena.txt',
  },
  [OBJECT_TYPE.ROCK]: {
    id: OBJECT_TYPE.ROCK,
    name: 'rock',
    label: 'Rock Spawn',
    badge: 'RK',
    color: '#a8a29e',
    category: 'spawns',
    description: 'Fixed geometry-level rock spawn',
  },
  [OBJECT_TYPE.SPEAR]: {
    id: OBJECT_TYPE.SPEAR,
    name: 'spear',
    label: 'Spear Spawn',
    badge: 'SP',
    color: '#f8fafc',
    category: 'spawns',
    description: 'Fixed geometry-level spear spawn',
  },
  [OBJECT_TYPE.CRACK]: {
    id: OBJECT_TYPE.CRACK,
    name: 'crack',
    label: 'Crack / Fissure',
    badge: 'CR',
    color: '#94a3b8',
    category: 'decor',
    description: 'Visual geometry crack seam',
  },
  [OBJECT_TYPE.FORBID_FLY_CHAIN]: {
    id: OBJECT_TYPE.FORBID_FLY_CHAIN,
    name: 'forbid_fly_chain',
    label: 'Forbid Batfly Chain',
    badge: 'NF',
    color: '#c084fc',
    category: 'hazards',
    description: 'Prevents batflies from chaining through this tile',
  },
  [OBJECT_TYPE.GARBAGE_WORM]: {
    id: OBJECT_TYPE.GARBAGE_WORM,
    name: 'garbage_worm',
    label: 'Garbage Worm Hole',
    badge: 'GW',
    color: '#a3e635',
    category: 'spawns',
    description: 'Garbage worm den node',
  },
  [OBJECT_TYPE.WATERFALL]: {
    id: OBJECT_TYPE.WATERFALL,
    name: 'waterfall',
    label: 'Waterfall',
    badge: 'WF',
    color: '#60a5fa',
    category: 'decor',
    description: 'Cascading waterfall emitter tile',
  },
  [OBJECT_TYPE.WHACK_A_MOLE_HOLE]: {
    id: OBJECT_TYPE.WHACK_A_MOLE_HOLE,
    name: 'whack_a_mole_hole',
    label: 'Whack-a-Mole Hole',
    badge: 'WM',
    color: '#fb923c',
    category: 'shortcuts',
    description: 'Creature whack-a-mole ambush hole endpoint',
  },
  [OBJECT_TYPE.WORM_GRASS]: {
    id: OBJECT_TYPE.WORM_GRASS,
    name: 'worm_grass',
    label: 'Worm Grass',
    badge: 'WG',
    color: '#ef4444',
    category: 'hazards',
    description: 'Lethal grabbing worm grass patch',
  },
  [OBJECT_TYPE.SCAVENGER_HOLE]: {
    id: OBJECT_TYPE.SCAVENGER_HOLE,
    name: 'scavenger_hole',
    label: 'Scavenger Hole',
    badge: 'SC',
    color: '#f59e0b',
    category: 'shortcuts',
    description: 'Off-screen scavenger / regional transportation den',
  },
});

export const SHORTCUT_OBJECT_IDS: readonly ObjectTypeId[] = Object.freeze([
  OBJECT_TYPE.SHORTCUT,
  OBJECT_TYPE.ENTRANCE,
  OBJECT_TYPE.CREATURE_DEN,
  OBJECT_TYPE.WHACK_A_MOLE_HOLE,
  OBJECT_TYPE.SCAVENGER_HOLE,
]);

export const SHORTCUT_OBJECT_SET: ReadonlySet<ObjectTypeId> = new Set(SHORTCUT_OBJECT_IDS);

// ============================================================================
// Playtest Heatmap Cell Encoding (matches rained-mcp/src/level/playtest.js)
// ============================================================================

export const PLAYTEST_CELL = Object.freeze({
  UNWALKABLE: 0,
  REACHABLE: 1,
  UNREACHABLE_STANDABLE: 2,
  SOFTLOCK_PIT: 3,
} as const);

export type PlaytestCellValue = (typeof PLAYTEST_CELL)[keyof typeof PLAYTEST_CELL];

// ============================================================================
// Drizzle Effects & Plant Modes
// ============================================================================

export const EFFECT_LAYER_MODES = [
  'All',
  '1',
  '2',
  '3',
  '1:st and 2:nd',
  '2:nd and 3:rd',
] as const;
export type EffectLayerMode = (typeof EFFECT_LAYER_MODES)[number];

export const PLANT_COLOR_MODES = ['Color1', 'Color2', 'Dead'] as const;
export type PlantColorMode = (typeof PLANT_COLOR_MODES)[number];

export const MOSAIC_INTENSITIES = ['None', 'Low', 'Medium', 'High', 'Random'] as const;
export type MosaicIntensity = (typeof MOSAIC_INTENSITIES)[number];

export interface CuratedEffectGroup {
  group: string;
  effects: readonly string[];
}

export const CURATED_EFFECT_GROUPS: readonly CuratedEffectGroup[] = Object.freeze([
  {
    group: 'Natural & Surface',
    effects: ['Slime', 'Rust', 'Barnacles', 'Rubble', 'Melt', 'DecalsOnlySlime', 'Sand'],
  },
  {
    group: 'Erosion & Weathering',
    effects: ['Roughen', 'Erode', 'Super Erode', 'Super Melt', 'Destructive Melt', 'SlimeX3', 'Impacts'],
  },
  {
    group: 'Foliage & Overgrowth',
    effects: [
      'Foliage',
      'Root Grass',
      'Fern',
      'Ivy',
      'Grass',
      'High Fern',
      'High Grass',
      'Rain Moss',
      'Hang Roots',
      'Thick Roots',
      'Seed Pods',
      'Growers',
      'Mini Growers',
      'Clovers',
      'Reeds',
      'Little Flowers',
      'Dandelions',
    ],
  },
  {
    group: 'Industrial & Paint',
    effects: ['Wires', 'Chains', 'Colored Wires', 'Colored Chains', 'BlackGoo', 'DarkSlime', 'Cobwebs'],
  },
]);

// ============================================================================
// Arena Gameplay & Settings (`*_settings.txt` & `*_arena.txt` — Rain World v1.11.8)
// ============================================================================

export const ARENA_DANGER_TYPES = [
  'Rain',
  'Flood',
  'FloodAndRain',
  'None',
  'Blizzard',
  'AerieBlizzard',
] as const;
export type ArenaDangerType = (typeof ARENA_DANGER_TYPES)[number];

export const MULTIPLAYER_ITEM_TYPES = [
  'Spear',
  'Rock',
  'ExplosiveSpear',
  'ElectricSpear',
  'Bomb',
  'SporePlant',
  'FlashBang',
  'FlareBomb',
  'Lantern',
  'PuffBall',
  'FirecrackerPlant',
  'VultureMask',
  'Mushroom',
  'SlimeMold',
  'DangleFruit',
  'BubbleGrass',
  'FlyLure',
  'WaterNut',
  'GlowWeed',
  'GooieDuck',
  'LillyPuck',
  'FireEgg',
  'SingularityBomb',
] as const;
export type MultiplayerItemType = (typeof MULTIPLAYER_ITEM_TYPES)[number];

export interface MultiplayerItemMeta {
  type: MultiplayerItemType;
  label: string;
  category: 'weapon' | 'explosive' | 'utility' | 'food';
  defaultChance: number;
  color: string;
}

export const MULTIPLAYER_ITEM_META: readonly MultiplayerItemMeta[] = Object.freeze([
  { type: 'Spear', label: 'Spear', category: 'weapon', defaultChance: 0.9, color: '#e2e8f0' },
  { type: 'Rock', label: 'Rock', category: 'weapon', defaultChance: 0.85, color: '#a8a29e' },
  { type: 'ExplosiveSpear', label: 'Explosive Spear', category: 'explosive', defaultChance: 0.35, color: '#f97316' },
  { type: 'ElectricSpear', label: 'Electric Spear', category: 'weapon', defaultChance: 0.25, color: '#38bdf8' },
  { type: 'Bomb', label: 'Scavenger Bomb', category: 'explosive', defaultChance: 0.3, color: '#ef4444' },
  { type: 'SporePlant', label: 'Beehive (SporePlant)', category: 'explosive', defaultChance: 0.25, color: '#facc15' },
  { type: 'FirecrackerPlant', label: 'Cherrybomb', category: 'explosive', defaultChance: 0.4, color: '#fb7185' },
  { type: 'FlashBang', label: 'Flashbang', category: 'utility', defaultChance: 0.35, color: '#67e8f9' },
  { type: 'FlareBomb', label: 'Flare Bomb', category: 'utility', defaultChance: 0.35, color: '#a5f3fc' },
  { type: 'Lantern', label: 'Lantern', category: 'utility', defaultChance: 0.5, color: '#fbbf24' },
  { type: 'PuffBall', label: 'Spore Puff', category: 'utility', defaultChance: 0.3, color: '#c084fc' },
  { type: 'VultureMask', label: 'Vulture Mask', category: 'utility', defaultChance: 0.15, color: '#fde68a' },
  { type: 'Mushroom', label: 'Mushroom', category: 'food', defaultChance: 0.35, color: '#fef08a' },
  { type: 'SlimeMold', label: 'Slime Mold', category: 'food', defaultChance: 0.6, color: '#fb923c' },
  { type: 'DangleFruit', label: 'Blue Fruit', category: 'food', defaultChance: 0.7, color: '#3b82f6' },
  { type: 'BubbleGrass', label: 'Bubble Weed', category: 'utility', defaultChance: 0.5, color: '#4ade80' },
  { type: 'FlyLure', label: 'Batnip', category: 'utility', defaultChance: 0.4, color: '#a3e635' },
  { type: 'WaterNut', label: 'Bubble Fruit', category: 'food', defaultChance: 0.55, color: '#60a5fa' },
  { type: 'GlowWeed', label: 'Glow Weed', category: 'food', defaultChance: 0.45, color: '#bef264' },
  { type: 'GooieDuck', label: 'Gooieduck', category: 'food', defaultChance: 0.35, color: '#2dd4bf' },
  { type: 'LillyPuck', label: 'Lillypuck', category: 'weapon', defaultChance: 0.45, color: '#818cf8' },
  { type: 'FireEgg', label: 'Fire Egg', category: 'explosive', defaultChance: 0.15, color: '#f43f5e' },
  { type: 'SingularityBomb', label: 'Singularity Bomb', category: 'explosive', defaultChance: 0.08, color: '#22d3ee' },
]);

export const ARENA_PLACED_OBJECT_TYPES = [
  'MultiplayerItem',
  'DangleFruit',
  'WaterNut',
  'BubbleGrass',
  'FlyLure',
  'SlimeMold',
  'Mushroom',
  'PuffBall',
  'FirecrackerPlant',
  'SporePlant',
  'Lantern',
  'FlareBomb',
  'InsectGroup',
  'LightBeam',
  'LightSource',
  'SpotLight',
  'CustomDecal',
] as const;
export type ArenaPlacedObjectType = (typeof ARENA_PLACED_OBJECT_TYPES)[number];

export const INSECT_GROUP_SPECIES = [
  'ButterflyA',
  'FireFly',
  'RockFlea',
  'SandGrub',
  'SporeCloud',
  'RedSwarmer',
  'Wasp',
  'Moth',
  'Cicada',
  'Beetle',
] as const;
export type InsectGroupSpecies = (typeof INSECT_GROUP_SPECIES)[number];

export const LIGHT_SOURCE_COLOR_TYPES = [
  'White',
  'Environment',
  'EffectColor1',
  'EffectColor2',
] as const;
export type LightSourceColorType = (typeof LIGHT_SOURCE_COLOR_TYPES)[number];

export const ROOM_EFFECT_TYPES = [
  'Fog',
  'LightBurn',
  'Flies',
  'RockFlea',
  'Dust',
  'Darkness',
  'Contrast',
  'Desaturation',
  'HeatWave',
  'GreenSparks',
  'ZeroG',
  'BrokenZeroG',
  'SkyDandelions',
  'AboveCloudsView',
  'RoofTopView',
  'VoidMelt',
  'Snow',
] as const;
export type RoomEffectType = (typeof ROOM_EFFECT_TYPES)[number];

export const AMBIENT_SOUND_TYPES = ['OMNI', 'SPOT', 'DIRECTIONAL'] as const;
export type AmbientSoundType = (typeof AMBIENT_SOUND_TYPES)[number];

export const COMMON_AMBIENT_SOUNDS = [
  'AM_ENV-NatWind.ogg',
  'AM_ENV-LightWind.ogg',
  'AM_WIN-MedWind.ogg',
  'AM_ENV-Woods.ogg',
  'AM_ENV-CityTone.ogg',
  'AM_ENV-WaterCave.ogg',
  'AM_WAT-Lakeside.ogg',
  'AM_IND-Factory02.ogg',
  'SO_WAT-OpenFlow.ogg',
  'SO_IND-HeatDuct.ogg',
  'SO_NAT-LilDrips.ogg',
] as const;

export interface ArenaCreatureCategory {
  category: string;
  creatures: readonly string[];
}

export const ARENA_CREATURE_GROUPS: readonly ArenaCreatureCategory[] = Object.freeze([
  {
    category: 'Lizards',
    creatures: [
      'Green',
      'Pink',
      'Blue',
      'White',
      'Yellow',
      'Black',
      'Salamander',
      'Cyan',
      'Red',
      'SpitLizard',
      'ZoopLizard',
      'EelLizard',
    ],
  },
  {
    category: 'Aerial & Sky',
    creatures: ['Vulture', 'KingVulture', 'MirosVulture', 'Cicada', 'Bat'],
  },
  {
    category: 'Arachnids & Centipedes',
    creatures: [
      'BigSpider',
      'SpitterSpider',
      'MotherSpider',
      'DropBug',
      'Centipede',
      'SmallCentipede',
      'RedCentipede',
      'Centiwing',
      'AquaCenti',
    ],
  },
  {
    category: 'Aquatic & Ground',
    creatures: [
      'Jetfish',
      'Leech',
      'SeaLeech',
      'Snail',
      'LanternMouse',
      'Scavenger',
      'EliteScavenger',
      'EggBug',
      'FireBug',
      'BigNeedleWorm',
    ],
  },
  {
    category: 'Apex & Hazards',
    creatures: ['Daddy', 'BrotherLongLegs', 'MirosBird', 'PoleMimic', 'TentaclePlant'],
  },
]);

export const ARENA_CREATURE_TYPES: readonly string[] = Object.freeze(
  ARENA_CREATURE_GROUPS.flatMap((g) => g.creatures)
);

/**
 * Exact 20 Rain World effect color names matching StreamingAssets/palettes/effectcolorkey.txt.
 */
export const EFFECT_COLOR_NAMES: readonly { index: number; name: string }[] = Object.freeze([
  { index: 0, name: 'standard pink' },
  { index: 1, name: 'neon pink' },
  { index: 2, name: 'warm pink' },
  { index: 3, name: 'standard cyan' },
  { index: 4, name: 'neon cyan' },
  { index: 5, name: 'greenish cyan' },
  { index: 6, name: 'dirty green' },
  { index: 7, name: 'green' },
  { index: 8, name: 'cold green' },
  { index: 9, name: 'white' },
  { index: 10, name: 'blue' },
  { index: 11, name: 'neon blue' },
  { index: 12, name: 'deep blue' },
  { index: 13, name: 'GW yellow' },
  { index: 14, name: 'GW yellow neon' },
  { index: 15, name: 'alternative yellow' },
  { index: 16, name: 'purple' },
  { index: 17, name: 'neon purple' },
  { index: 18, name: 'red' },
  { index: 19, name: 'neon red' },
]);

// ============================================================================
// Studio Modes, Tools & Arena Size Presets
// ============================================================================

export const STUDIO_MODES = ['editor', 'preview', 'qa'] as const;
export type StudioMode = (typeof STUDIO_MODES)[number];

export const EDITOR_TOOL_IDS = [
  'select_marquee',
  'eyedropper',
  'pan',
  'geo_brush',
  'geo_eraser',
  'geo_rect',
  'geo_line',
  'geo_fill',
  'geo_slope',
  'geo_platform',
  'geo_glass',
  'organic_sculpt',
  'pole_v',
  'pole_h',
  'pole_cross',
  'object_brush',
  'room_entrance',
  'shortcut_entrance',
  'shortcut_path',
  'creature_den',
  'whack_a_mole',
  'garbage_worm',
  'scavenger_hole',
  'stamp',
  'material_brush',
  'tile_place',
  'prop_place',
  'rope_place',
  'effect_brush',
  'lightmap_brush',
  'camera_move',
  'water_level',
  'placed_object',
  'ambient_sound',
  'feedback_pin',
] as const;
export type EditorToolId = (typeof EDITOR_TOOL_IDS)[number];

export type EditorToolGroup =
  | 'selection'
  | 'geometry'
  | 'poles_objects'
  | 'shortcuts_dens'
  | 'dressing'
  | 'lighting_env'
  | 'arena_gameplay'
  | 'review';

export interface EditorToolMeta {
  id: EditorToolId;
  group: EditorToolGroup;
  label: string;
  shortcut?: string;
  description: string;
}

export const EDITOR_TOOL_META: readonly EditorToolMeta[] = Object.freeze([
  { id: 'select_marquee', group: 'selection', label: 'Marquee Select', shortcut: 'M', description: 'Select region to copy, paste, flip, or delete' },
  { id: 'eyedropper', group: 'selection', label: 'Eyedropper', shortcut: 'I', description: 'Sample geometry, material, or tile under cursor' },
  { id: 'pan', group: 'selection', label: 'Hand / Pan', shortcut: 'Space', description: 'Pan canvas viewport' },

  { id: 'geo_brush', group: 'geometry', label: 'Solid Brush', shortcut: 'B', description: 'Paint solid geometry tiles with configurable brush size' },
  { id: 'geo_eraser', group: 'geometry', label: 'Air Eraser', shortcut: 'E', description: 'Carve air geometry tiles' },
  { id: 'geo_rect', group: 'geometry', label: 'Rectangle', shortcut: 'U', description: 'Draw filled or hollow geometry rectangles' },
  { id: 'geo_line', group: 'geometry', label: 'Line', shortcut: 'N', description: 'Draw Bresenham geometry lines' },
  { id: 'geo_fill', group: 'geometry', label: 'Flood Fill', shortcut: 'G', description: 'Contiguous flood fill on active layer' },
  { id: 'geo_slope', group: 'geometry', label: 'Auto/Manual Slope', shortcut: 'S', description: 'Place 45° slopes (NE/NW/SE/SW, auto-oriented to neighbors)' },
  { id: 'geo_platform', group: 'geometry', label: 'Platform', shortcut: 'P', description: 'Paint one-way pass-through floor slabs' },
  { id: 'geo_glass', group: 'geometry', label: 'Glass Wall', description: 'Paint invisible collision tiles' },
  { id: 'organic_sculpt', group: 'geometry', label: 'Organic Sculpt', description: 'Carve arches, bevel terrain, or erode blocky silhouettes' },

  { id: 'pole_v', group: 'poles_objects', label: 'Vertical Pole', shortcut: 'V', description: 'Paint climbable vertical beams' },
  { id: 'pole_h', group: 'poles_objects', label: 'Horizontal Pole', shortcut: 'H', description: 'Paint climbable horizontal beams' },
  { id: 'pole_cross', group: 'poles_objects', label: 'Cross Pole', description: 'Paint intersecting H+V pole tiles' },
  { id: 'object_brush', group: 'poles_objects', label: 'Hazard / Object', description: 'Paint crack, hive, waterfall, worm grass, forbid fly chain, rock, or spear' },

  { id: 'room_entrance', group: 'shortcuts_dens', label: 'Room Entrance', description: 'Place player spawn entrance with guaranteed 3x3 collar + index badge' },
  { id: 'shortcut_entrance', group: 'shortcuts_dens', label: 'Shortcut Entrance', description: 'Place shortcut pipe mouth with auto-collar' },
  { id: 'shortcut_path', group: 'shortcuts_dens', label: 'Shortcut Path / Auto-Route', description: 'Click-drag or click two points to auto-route orthogonal shortcut pipes' },
  { id: 'creature_den', group: 'shortcuts_dens', label: 'Creature Den', description: 'Place indexed creature den pipe for *_arena.txt spawns' },
  { id: 'whack_a_mole', group: 'shortcuts_dens', label: 'Whack-a-Mole Hole', description: 'Place ambush creature hole' },
  { id: 'garbage_worm', group: 'shortcuts_dens', label: 'Garbage Worm Hole', description: 'Place garbage worm hole node' },
  { id: 'scavenger_hole', group: 'shortcuts_dens', label: 'Scavenger Hole', description: 'Place scavenger / regional transport den' },
  { id: 'stamp', group: 'shortcuts_dens', label: 'Arena Stamp', description: 'Stamp reusable entrances, dens, blast-door arches, pillars, and bridges' },

  { id: 'material_brush', group: 'dressing', label: 'Material Brush', description: 'Paint Rain World tile materials on active layer' },
  { id: 'tile_place', group: 'dressing', label: 'Tile Placer', shortcut: 'T', description: 'Place catalog tiles with live multi-cell footprint preview' },
  { id: 'prop_place', group: 'dressing', label: 'Prop Placer', description: 'Place and transform 0..29 depth props with quad handles' },
  { id: 'rope_place', group: 'dressing', label: 'Catenary Rope / Wire', description: 'Click two anchors to drape sagging wires, chains, hoses, or vines' },
  { id: 'effect_brush', group: 'dressing', label: 'Effects Matrix Brush', shortcut: 'F', description: 'Paint 0..100 soft/hard Drizzle effect intensity matrices' },

  { id: 'lightmap_brush', group: 'lighting_env', label: 'Lightmap Brush', shortcut: 'L', description: 'Paint Chiaroscuro sunlit/shaded strokes directly on the lightmap' },
  { id: 'camera_move', group: 'lighting_env', label: 'Camera Framing', shortcut: 'C', description: 'Position, add, or corner-warp 70x40 Rain World cameras' },
  { id: 'water_level', group: 'lighting_env', label: 'Water Surface', shortcut: 'W', description: 'Drag water level line directly on the canvas' },

  { id: 'placed_object', group: 'arena_gameplay', label: 'Arena Item / Light', description: 'Place MultiplayerItems, Food, Insects, LightBeams, LightSources, SpotLights' },
  { id: 'ambient_sound', group: 'arena_gameplay', label: 'Ambient Sound', description: 'Place OMNI or SPOT ambient sound emitters in *_settings.txt' },

  { id: 'feedback_pin', group: 'review', label: 'Feedback Pin', description: 'Drop a review annotation pin stored in .workflow/feedback.json' },
]);

export interface ArenaSizePreset {
  id: 'single-screen' | 'wide-2x1' | 'tall-1x2' | 'grand-2x2';
  label: string;
  width: number;
  height: number;
  bufferTiles: { left: number; top: number; right: number; bot: number };
  camerasLabel: string;
  description: string;
}

export const ARENA_SIZE_PRESETS: readonly ArenaSizePreset[] = Object.freeze([
  {
    id: 'single-screen',
    label: 'Single-Screen Duel (72×43)',
    width: 72,
    height: 43,
    bufferTiles: { left: 12, top: 3, right: 12, bot: 5 },
    camerasLabel: '1 camera (1×1)',
    description: 'Classic compact Rain World Arena framing with immediate sightlines',
  },
  {
    id: 'wide-2x1',
    label: 'Wide Viaduct (138×43)',
    width: 138,
    height: 43,
    bufferTiles: { left: 2, top: 2, right: 2, bot: 2 },
    camerasLabel: '2 cameras (2×1)',
    description: 'Two horizontal screens for fast chases and bridge skirmishes',
  },
  {
    id: 'tall-1x2',
    label: 'Vertical Spire (72×78)',
    width: 72,
    height: 78,
    bufferTiles: { left: 2, top: 2, right: 2, bot: 2 },
    camerasLabel: '2 cameras (1×2)',
    description: 'Two stacked screens emphasizing climbing shafts and drop ambushes',
  },
  {
    id: 'grand-2x2',
    label: 'Grand 2×2 Arena (138×78)',
    width: 138,
    height: 78,
    bufferTiles: { left: 2, top: 2, right: 2, bot: 2 },
    camerasLabel: '4 cameras (2×2)',
    description: 'Full 4-screen multiplayer diorama (matches Skyward Reliquary / Rustmill Viaduct)',
  },
]);

// ============================================================================
// Coordinate Conversion Helpers (Rained Tile Grid <-> Rain World Pixel Space)
// ============================================================================

export interface BufferBounds {
  left: number;
  top: number;
  right: number;
  bot: number;
}

/**
 * Converts a 0-based Rained tile coordinate `(tx, ty)` (origin top-left)
 * into Rain World `*_settings.txt` pixel space `(rx, ry)` (origin bottom-left of playable bounds).
 */
export function tileToRainWorldPx(
  tx: number,
  ty: number,
  roomHeight: number,
  bufferTiles: BufferBounds
): { x: number; y: number } {
  const rx = (tx - bufferTiles.left) * TILE_PIXEL_SIZE + TILE_PIXEL_SIZE / 2;
  const ry = (roomHeight - bufferTiles.bot - ty) * TILE_PIXEL_SIZE - TILE_PIXEL_SIZE / 2;
  return { x: Math.round(rx * 100) / 100, y: Math.round(ry * 100) / 100 };
}

/**
 * Converts a Rain World `*_settings.txt` pixel coordinate `(rx, ry)`
 * back into 0-based Rained tile coordinates `(tx, ty)` (may be fractional).
 */
export function rainWorldPxToTile(
  rx: number,
  ry: number,
  roomHeight: number,
  bufferTiles: BufferBounds
): { x: number; y: number } {
  const tx = (rx - TILE_PIXEL_SIZE / 2) / TILE_PIXEL_SIZE + bufferTiles.left;
  const ty = roomHeight - bufferTiles.bot - (ry + TILE_PIXEL_SIZE / 2) / TILE_PIXEL_SIZE;
  return { x: tx, y: ty };
}

/**
 * Converts Rain World `waterLevel` (tiles above bottom playable border) into 0-based Rained tile Y row.
 */
export function waterLevelToTileY(
  waterLevel: number,
  roomHeight: number,
  bufferTiles: BufferBounds
): number {
  return roomHeight - bufferTiles.bot - waterLevel;
}

/**
 * Converts a 0-based Rained tile Y row into Rain World `waterLevel` (tiles above bottom playable border).
 */
export function tileYToWaterLevel(
  tileY: number,
  roomHeight: number,
  bufferTiles: BufferBounds
): number {
  return Math.max(0, Math.round(roomHeight - bufferTiles.bot - tileY));
}
