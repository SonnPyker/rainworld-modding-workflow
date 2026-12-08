/**
 * Verified Rain World v1.11.8 (Watcher DLC) + Fisobs v5.1.1 constants,
 * REST API route contracts, palette preview themes, movement presets,
 * and 3 rich built-in starter blueprints (1 per mod tier).
 */

import type {
  AppendageType,
  BodyChunkRole,
  ChunkConnectionType,
  CommunityId,
  ConnectionMovementKey,
  CreatureModTier,
  CreatureProject,
  CreatureSfxConfig,
  CreatureSfxSlotConfig,
  CwtAbilityPreset,
  FisobItemCategory,
  GrababilityType,
  LocomotionRigConfig,
  ModularSpritesConfig,
  MovementCost,
  MovementResistancesConfig,
  PalettePattern,
  PathCostLegality,
  PatherType,
  RelationshipType,
  RoomCameraSpriteLayer,
  SfxEventSlot,
  SfxSynthPreset,
  ShelterDanger,
  SkeletonRigType,
  StarterBlueprint,
  TargetGameVersion,
  TileMovementKey,
  UatChecklistItem,
  WaterRelationshipType,
} from './types.js';

// ============================================================================
// Network, Version & Safety Constants
// ============================================================================

export const STUDIO_HOST = '127.0.0.1' as const;
export const DEFAULT_SERVER_PORT = 4176 as const;
export const DEFAULT_CLIENT_PORT = 5175 as const;
export const TARGET_GAME_VERSION: TargetGameVersion = '1.11.8';
export const STUDIO_APP_VERSION = '1.0.0' as const;

export const FISOBS_MOD_ID = 'fisobs' as const;
export const FISOBS_BEPINEX_GUID = 'io.github.dual.fisobs' as const;
export const FISOBS_VERSION = '5.1.1' as const;

/** Exact parity with rained-mcp/src/workflow/deploy_uat.js */
export const PROTECTED_VANILLA_MOD_IDS = [
  'watcher',
  'moreslugcats',
  'rwremix',
  'jollycoop',
  'expedition',
  'devtools',
] as const;

/** Mod IDs never allowed to be overwritten by Creature Studio deploy. */
export const PROTECTED_DEPLOY_MOD_IDS = [
  ...PROTECTED_VANILLA_MOD_IDS,
  FISOBS_MOD_ID,
] as const;

// ============================================================================
// Canonical REST API Route Map (Client <-> Express Server Contract)
// ============================================================================

export const API_ROUTES = {
  ENV: '/api/env',
  PROJECTS: '/api/projects',
  PROJECT: (id: string) => `/api/projects/${encodeURIComponent(id)}`,
  PROJECT_DUPLICATE: (id: string) => `/api/projects/${encodeURIComponent(id)}/duplicate`,
  PROJECT_GENERATE: (id: string) => `/api/projects/${encodeURIComponent(id)}/generate`,
  PROJECT_EXPORT_SOURCE: (id: string) => `/api/projects/${encodeURIComponent(id)}/export-source`,
  PROJECT_SPRITES: (id: string) => `/api/projects/${encodeURIComponent(id)}/sprites`,
  PROJECT_SPRITE_FILE: (id: string, filename: string) =>
    `/api/projects/${encodeURIComponent(id)}/sprites/${encodeURIComponent(filename)}`,
  PROJECT_BUILD: (id: string) => `/api/projects/${encodeURIComponent(id)}/build`,
  PROJECT_DEPLOY: (id: string) => `/api/projects/${encodeURIComponent(id)}/deploy`,
  LOGS: '/api/logs',
  PROJECT_UAT: (id: string) => `/api/projects/${encodeURIComponent(id)}/uat`,
  PALETTES: '/api/palettes',
  PALETTE_PNG: (index: number) => `/api/palettes/${index}`,
  PREVIEW_ROOMS: '/api/preview-rooms',
  PREVIEW_ROOM_PNG: (id: string) => `/api/preview-rooms/${encodeURIComponent(id)}.png`,
  PROJECT_PPU_AUDIT: (id: string) => `/api/projects/${encodeURIComponent(id)}/ppu-audit`,
  PROJECT_NORMALIZE_PPU: (id: string) =>
    `/api/projects/${encodeURIComponent(id)}/sprites/normalize-ppu`,
  PROJECT_SFX_UPLOAD: (id: string) => `/api/projects/${encodeURIComponent(id)}/sfx`,
  PROJECT_SFX_FILE: (id: string, filename: string) =>
    `/api/projects/${encodeURIComponent(id)}/sfx/${encodeURIComponent(filename)}`,
  PROJECT_SFX_SYNTH: (id: string) => `/api/projects/${encodeURIComponent(id)}/sfx/synth`,
} as const;

// ============================================================================
// Rain World Canonical PPU (20 px/tile) & Vanilla Pixel Scale Benchmarks
// ============================================================================

/** Canonical Rain World texel density: 20 art pixels per 1 level tile (1.0 px/world-unit). */
export const RAIN_WORLD_PPU = 20 as const;

export const PPU_TOLERANCE = {
  okMin: 17.5,
  okMax: 22.5,
  warnMin: 14,
  warnMax: 26,
  maxArtPixelSizeOk: 1.32,
  maxArtPixelSizeWarn: 1.65,
} as const;

export interface VanillaCreaturePixelBenchmark {
  id: string;
  label: string;
  px: number;
  tiles: number;
  note: string;
}

/** Reference vanilla Rain World creature visual spans at canonical 20 px/tile (1.0x native). */
export const VANILLA_CREATURE_PIXEL_BENCHMARKS: readonly VanillaCreaturePixelBenchmark[] = [
  { id: 'LanternMouse', label: 'Lantern Mouse', px: 20, tiles: 1.0, note: 'Small prey (~1 tile)' },
  { id: 'Slugcat', label: 'Slugcat', px: 38, tiles: 1.9, note: 'Standing player height (~1.9 tiles)' },
  { id: 'CicadaA', label: 'Squidcada', px: 48, tiles: 2.4, note: 'Mid-air glider (~2.4 tiles)' },
  { id: 'PinkLizard', label: 'Pink Lizard', px: 130, tiles: 6.5, note: 'Standard lizard nose-to-tail' },
  { id: 'GreenLizard', label: 'Green Lizard', px: 165, tiles: 8.25, note: 'Heavy ground predator' },
  { id: 'RedLizard', label: 'Red Lizard', px: 195, tiles: 9.75, note: 'Apex lizard nose-to-tail' },
  { id: 'Vulture', label: 'Vulture', px: 280, tiles: 14.0, note: 'Massive apex wingspan/body' },
] as const;

// ============================================================================
// Rain World v1.11.8 Enums & Catalogs
// ============================================================================

export const ROOM_CAMERA_SPRITE_LAYERS: readonly RoomCameraSpriteLayer[] = [
  'Shadows',
  'BackgroundShortcuts',
  'Background',
  'Midground',
  'Items',
  'Foreground',
  'Sand',
  'ForegroundLights',
  'Shortcuts',
  'Water',
  'GrabShaders',
  'Bloom',
  'WarpPoint',
  'HUD',
  'HUD2',
] as const;

export const COMMUNITY_IDS: readonly CommunityId[] = [
  'None',
  'All',
  'Scavengers',
  'Lizards',
  'Cicadas',
  'GarbageWorms',
  'Deer',
  'JetFish',
] as const;

export const SHELTER_DANGER_VALUES: readonly ShelterDanger[] = [
  'Safe',
  'Hostile',
  'TooLarge',
] as const;

export const GRABABILITY_VALUES: readonly GrababilityType[] = [
  'CantGrab',
  'OneHand',
  'TwoHands',
  'BigOneHand',
  'Drag',
] as const;

export const WATER_RELATIONSHIP_VALUES: readonly WaterRelationshipType[] = [
  'AirOnly',
  'AirAndSurface',
  'Amphibious',
  'WaterOnly',
] as const;

export const PATHER_TYPES: readonly PatherType[] = [
  'StandardPather',
  'FlierPather',
  'None',
] as const;

export const ITEM_CATEGORIES: readonly FisobItemCategory[] = [
  'Weapon',
  'Food',
  'Utility',
  'Artifact',
] as const;

export const BODY_CHUNK_ROLES: readonly BodyChunkRole[] = [
  'head',
  'torso',
  'tail',
  'limb',
  'core',
] as const;

export const CHUNK_CONNECTION_TYPES: readonly ChunkConnectionType[] = [
  'Normal',
  'Pull',
  'Push',
] as const;

export const APPENDAGE_TYPES: readonly AppendageType[] = [
  'tail',
  'leg',
  'wing',
  'tentacle',
  'antenna',
  'fin',
  'horn',
  'spike',
] as const;

export const PALETTE_PATTERNS: readonly PalettePattern[] = [
  'solid',
  'striped',
  'spotted',
  'gradient',
  'bioluminescent',
] as const;

export const CWT_ABILITY_PRESETS: readonly {
  id: CwtAbilityPreset;
  label: string;
  description: string;
}[] = [
  {
    id: 'burst-lunge',
    label: 'Burst Lunge',
    description: 'Propels mainBodyChunk toward visible prey on cooldown.',
  },
  {
    id: 'stealth-cloak',
    label: 'Stealth Shimmer',
    description: 'Reduces visibility and modulates sprite alpha while stalking.',
  },
  {
    id: 'electric-discharge',
    label: 'Arc Discharge',
    description: 'Emits a brief stun pulse + spark flash when threatened in close range.',
  },
  {
    id: 'sonic-call',
    label: 'Territorial Call',
    description: 'Broadcasts an in-room noise event that alerts nearby creatures.',
  },
  {
    id: 'regen-pulse',
    label: 'Adaptive Regen',
    description: 'Gradually restores HealthState health while out of immediate danger.',
  },
] as const;

export const MOD_TIER_META: Record<
  CreatureModTier,
  {
    title: string;
    shortLabel: string;
    badge: string;
    description: string;
    requiresFisobs: boolean;
    accentHex: string;
  }
> = {
  'cwt-variant': {
    title: 'CWT Creature Variant',
    shortLabel: 'Tier 1 · CWT Variant',
    badge: 'Zero Dependency',
    description:
      'Hooks an existing Rain World creature with GC-safe ConditionalWeakTable state, natural spawn rolls, single-PNG custom sprites, and zero external mod dependencies.',
    requiresFisobs: false,
    accentHex: '#f59e0b',
  },
  'fisobs-creature': {
    title: 'Fisobs Custom Creature (Critob)',
    shortLabel: 'Tier 2 · Fisobs Critob',
    badge: 'Fisobs v5.1.1',
    description:
      'Full standalone creature with CreatureTemplate.Type ExtEnum, CreatureFormula resistances, Relationships matrix, AI Trackers, BodyChunks, GraphicsModule, and Sandbox Unlock.',
    requiresFisobs: true,
    accentHex: '#22d3ee',
  },
  'fisobs-item': {
    title: 'Fisobs Carryable Item / Weapon (Fisob)',
    shortLabel: 'Tier 3 · Fisobs Item',
    badge: 'Fisobs v5.1.1',
    description:
      'Custom carryable PhysicalObject / Weapon with EntitySaveData persistence, Watcher rippleLayer save safety, ItemProperties, Scavenger scores, and Sandbox Unlock.',
    requiresFisobs: true,
    accentHex: '#a78bfa',
  },
};

// ============================================================================
// Verified CreatureTemplate.Type Lists (Vanilla + Downpour + Watcher v1.11.8)
// ============================================================================

export type CreatureEnumSource =
  | 'CreatureTemplate.Type'
  | 'DLCSharedEnums.CreatureTemplateType'
  | 'MoreSlugcatsEnums.CreatureTemplateType'
  | 'WatcherEnums.CreatureTemplateType';

export interface CreatureCatalogEntry {
  id: string;
  label: string;
  group: 'Vanilla' | 'Downpour' | 'Watcher';
  enumSource: CreatureEnumSource;
  /** True for abstract template ancestors like LizardTemplate / StandardGroundCreature. */
  isTemplateGroup?: boolean;
}

export const VANILLA_CREATURE_TYPES = [
  'StandardGroundCreature',
  'Slugcat',
  'LizardTemplate',
  'PinkLizard',
  'GreenLizard',
  'BlueLizard',
  'YellowLizard',
  'WhiteLizard',
  'RedLizard',
  'BlackLizard',
  'Salamander',
  'CyanLizard',
  'Fly',
  'Leech',
  'SeaLeech',
  'Snail',
  'Vulture',
  'KingVulture',
  'GarbageWorm',
  'LanternMouse',
  'CicadaA',
  'CicadaB',
  'Spider',
  'BigSpider',
  'SpitterSpider',
  'JetFish',
  'BigEel',
  'Deer',
  'TubeWorm',
  'DaddyLongLegs',
  'BrotherLongLegs',
  'TentaclePlant',
  'PoleMimic',
  'MirosBird',
  'TempleGuard',
  'Centipede',
  'RedCentipede',
  'Centiwing',
  'SmallCentipede',
  'Scavenger',
  'Overseer',
  'VultureGrub',
  'EggBug',
  'SmallNeedleWorm',
  'BigNeedleWorm',
  'DropBug',
  'Hazer',
] as const;

export const DLC_SHARED_CREATURE_TYPES = [
  'MirosVulture',
  'SpitLizard',
  'EelLizard',
  'MotherSpider',
  'TerrorLongLegs',
  'AquaCenti',
  'StowawayBug',
  'ScavengerElite',
  'Inspector',
  'Yeek',
  'BigJelly',
  'JungleLeech',
  'ZoopLizard',
] as const;

export const MORE_SLUGCATS_CREATURE_TYPES = [
  'HunterDaddy',
  'FireBug',
  'SlugNPC',
  'ScavengerKing',
  'TrainLizard',
] as const;

export const DOWNPOUR_CREATURE_TYPES = [
  ...DLC_SHARED_CREATURE_TYPES,
  ...MORE_SLUGCATS_CREATURE_TYPES,
] as const;

/** Exact 27 verified Watcher.WatcherEnums.CreatureTemplateType values in v1.11.8. */
export const WATCHER_CREATURE_TYPES = [
  'DrillCrab',
  'TowerCrab',
  'Barnacle',
  'SandGrub',
  'BigSandGrub',
  'BigMoth',
  'SmallMoth',
  'BoxWorm',
  'FireSprite',
  'Rattler',
  'SkyWhale',
  'ScavengerTemplar',
  'ScavengerDisciple',
  'Loach',
  'RotLoach',
  'BlizzardLizard',
  'BasiliskLizard',
  'IndigoLizard',
  'PeachLizard',
  'Rat',
  'Frog',
  'Tardigrade',
  'GrappleSnake',
  'Millipede',
  'Angler',
  'RippleSpider',
  'MothGrub',
] as const;

function humanizePascal(id: string): string {
  return id.replace(/([a-z0-9])([A-Z])/g, '$1 $2').replace(/NPC$/, 'NPC');
}

export const CREATURE_CATALOG: readonly CreatureCatalogEntry[] = [
  ...VANILLA_CREATURE_TYPES.map((id) => ({
    id,
    label: humanizePascal(id),
    group: 'Vanilla' as const,
    enumSource: 'CreatureTemplate.Type' as const,
    isTemplateGroup: id === 'StandardGroundCreature' || id === 'LizardTemplate',
  })),
  ...DLC_SHARED_CREATURE_TYPES.map((id) => ({
    id,
    label: humanizePascal(id),
    group: 'Downpour' as const,
    enumSource: 'DLCSharedEnums.CreatureTemplateType' as const,
  })),
  ...MORE_SLUGCATS_CREATURE_TYPES.map((id) => ({
    id,
    label: humanizePascal(id),
    group: 'Downpour' as const,
    enumSource: 'MoreSlugcatsEnums.CreatureTemplateType' as const,
  })),
  ...WATCHER_CREATURE_TYPES.map((id) => ({
    id,
    label: humanizePascal(id),
    group: 'Watcher' as const,
    enumSource: 'WatcherEnums.CreatureTemplateType' as const,
  })),
];

export const ALL_CREATURE_TYPES: readonly string[] = CREATURE_CATALOG.map((c) => c.id);

export const CREATURE_CATALOG_BY_ID: Readonly<Record<string, CreatureCatalogEntry>> =
  Object.fromEntries(CREATURE_CATALOG.map((c) => [c.id, c]));

export const VANILLA_REGION_CODES = [
  { code: '', label: 'Any Region (Global)' },
  { code: 'SU', label: 'SU · Outskirts' },
  { code: 'HI', label: 'HI · Industrial Complex' },
  { code: 'DS', label: 'DS · Drainage System' },
  { code: 'CC', label: 'CC · Chimney Canopy' },
  { code: 'GW', label: 'GW · Garbage Wastes' },
  { code: 'SH', label: 'SH · Shaded Citadel' },
  { code: 'SL', label: 'SL · Shoreline' },
  { code: 'SI', label: 'SI · Sky Islands' },
  { code: 'LF', label: 'LF · Farm Arrays' },
  { code: 'UW', label: 'UW · The Exterior' },
  { code: 'SS', label: 'SS · Five Pebbles' },
  { code: 'SB', label: 'SB · Subterranean' },
] as const;

export const VANILLA_FALLBACK_ICONS = [
  'Kill_Mouse',
  'Kill_Standard_Lizard',
  'Kill_Green_Lizard',
  'Kill_Blue_Lizard',
  'Kill_White_Lizard',
  'Kill_Cicada',
  'Kill_Vulture',
  'Kill_Centipede2',
  'Kill_BigSpider',
  'Kill_Scavenger',
  'Kill_EggBug',
  'Kill_Jetfish',
  'Kill_Tubeworm',
  'Symbol_Pearl',
  'Symbol_Rock',
  'Symbol_Spear',
  'Symbol_StunBomb',
  'Symbol_FlashBang',
  'Symbol_SporePuff',
  'Symbol_Fruit',
  'Symbol_Lantern',
] as const;

// ============================================================================
// Relationship Metadata & UI Colors
// ============================================================================

export interface RelationshipTypeMeta {
  type: RelationshipType;
  label: string;
  color: string;
  badgeBg: string;
  description: string;
  fisobsOutgoingMethod: string;
  fisobsIncomingMethod: string;
}

export const RELATIONSHIP_META: Record<RelationshipType, RelationshipTypeMeta> = {
  Eats: {
    type: 'Eats',
    label: 'Eats (Prey)',
    color: '#ef4444',
    badgeBg: 'rgba(239, 68, 68, 0.16)',
    description: 'Actively hunts and consumes the target creature.',
    fisobsOutgoingMethod: 'Eats',
    fisobsIncomingMethod: 'EatenBy',
  },
  Attacks: {
    type: 'Attacks',
    label: 'Attacks',
    color: '#f97316',
    badgeBg: 'rgba(249, 115, 22, 0.16)',
    description: 'Hostile aggression without necessarily eating the target.',
    fisobsOutgoingMethod: 'Attacks',
    fisobsIncomingMethod: 'AttackedBy',
  },
  Afraid: {
    type: 'Afraid',
    label: 'Afraid (Flees)',
    color: '#eab308',
    badgeBg: 'rgba(234, 179, 8, 0.16)',
    description: 'Treats target as a threat and flees when spotted.',
    fisobsOutgoingMethod: 'Fears',
    fisobsIncomingMethod: 'FearedBy',
  },
  Ignores: {
    type: 'Ignores',
    label: 'Ignores',
    color: '#71717a',
    badgeBg: 'rgba(113, 113, 122, 0.18)',
    description: 'Tracks passively with neutral indifference.',
    fisobsOutgoingMethod: 'Ignores',
    fisobsIncomingMethod: 'IgnoredBy',
  },
  PlaysWith: {
    type: 'PlaysWith',
    label: 'Plays With',
    color: '#38bdf8',
    badgeBg: 'rgba(56, 189, 248, 0.16)',
    description: 'Playful, curious, non-lethal interaction (symmetric in Fisobs).',
    fisobsOutgoingMethod: 'PlaysWith',
    fisobsIncomingMethod: 'PlaysWith',
  },
  Pack: {
    type: 'Pack',
    label: 'Pack Ally',
    color: '#10b981',
    badgeBg: 'rgba(16, 185, 129, 0.16)',
    description: 'Coordinates and stays allied in packs (symmetric in Fisobs).',
    fisobsOutgoingMethod: 'IsInPack',
    fisobsIncomingMethod: 'IsInPack',
  },
  Antagonizes: {
    type: 'Antagonizes',
    label: 'Antagonizes',
    color: '#ec4899',
    badgeBg: 'rgba(236, 72, 153, 0.16)',
    description: 'Harasses, provokes, or territorial-displays at target.',
    fisobsOutgoingMethod: 'Antagonizes',
    fisobsIncomingMethod: 'AntagonizedBy',
  },
  DoesntTrack: {
    type: 'DoesntTrack',
    label: "Doesn't Track",
    color: '#52525b',
    badgeBg: 'rgba(82, 82, 91, 0.2)',
    description: 'Completely omitted from creature AI sensory tracking.',
    fisobsOutgoingMethod: 'Ignores',
    fisobsIncomingMethod: 'IgnoredBy',
  },
  Uncomfortable: {
    type: 'Uncomfortable',
    label: 'Uncomfortable',
    color: '#c084fc',
    badgeBg: 'rgba(192, 132, 252, 0.16)',
    description: 'Keeps wary distance without full panic flee.',
    fisobsOutgoingMethod: 'UncomfortableAround',
    fisobsIncomingMethod: 'MakesUncomfortable',
  },
  AgressiveRival: {
    type: 'AgressiveRival',
    label: 'Aggressive Rival',
    color: '#dc2626',
    badgeBg: 'rgba(220, 38, 38, 0.16)',
    description: 'Territorial combat rival (Rain World spelling: AgressiveRival).',
    fisobsOutgoingMethod: 'Rivals',
    fisobsIncomingMethod: 'Rivals',
  },
  StayOutOfWay: {
    type: 'StayOutOfWay',
    label: 'Stay Out of Way',
    color: '#fbbf24',
    badgeBg: 'rgba(251, 191, 36, 0.16)',
    description: 'Yields space to intimidating larger creatures.',
    fisobsOutgoingMethod: 'IntimidatedBy',
    fisobsIncomingMethod: 'Intimidates',
  },
  SocialDependent: {
    type: 'SocialDependent',
    label: 'Social Dependent',
    color: '#2dd4bf',
    badgeBg: 'rgba(45, 212, 191, 0.16)',
    description: 'Dynamic relationship driven by community reputation / taming.',
    fisobsOutgoingMethod: 'HasDynamicRelationship',
    fisobsIncomingMethod: 'HasDynamicRelationship',
  },
};

export const RELATIONSHIP_TYPES: readonly RelationshipType[] = Object.keys(
  RELATIONSHIP_META,
) as RelationshipType[];

// ============================================================================
// Movement Resistances (TileResist + ConnectionResist) & Presets
// ============================================================================

export const PATH_COST_LEGALITIES: readonly PathCostLegality[] = [
  'Allowed',
  'Unwanted',
  'Unallowed',
  'IllegalConnection',
  'IllegalTile',
] as const;

export const TILE_MOVEMENT_META: readonly {
  key: TileMovementKey;
  label: string;
  hint: string;
}[] = [
  { key: 'Floor', label: 'Floor', hint: 'Walkable solid ground surface' },
  { key: 'Wall', label: 'Wall', hint: 'Vertical background wall surface' },
  { key: 'Ceiling', label: 'Ceiling', hint: 'Underside of solid tiles' },
  { key: 'Climb', label: 'Climb (Poles)', hint: 'Vertical/horizontal climbable poles' },
  { key: 'Corridor', label: 'Corridor', hint: '1-tile narrow crawl tunnels' },
  { key: 'Air', label: 'Air (Flight)', hint: 'Open mid-air space for fliers' },
  { key: 'Solid', label: 'Solid', hint: 'Inside solid geometry (burrowers only)' },
  { key: 'OffScreen', label: 'OffScreen', hint: 'Off-screen room edges & dens' },
] as const;

export const CONNECTION_MOVEMENT_META: readonly {
  key: ConnectionMovementKey;
  label: string;
  hint: string;
}[] = [
  { key: 'Standard', label: 'Standard Step', hint: 'Adjacent tile step' },
  { key: 'Slope', label: 'Slope', hint: '45° floor slope traversal' },
  { key: 'CeilingSlope', label: 'Ceiling Slope', hint: '45° ceiling slope traversal' },
  { key: 'DropToFloor', label: 'Drop (Floor)', hint: 'Controlled drop onto floor' },
  { key: 'DropToClimb', label: 'Drop (Pole)', hint: 'Drop to grab a climb pole' },
  { key: 'DropToWater', label: 'Drop (Water)', hint: 'Dive/drop into room water' },
  { key: 'ReachOverGap', label: 'Jump / Gap', hint: 'Leap or stretch across a gap' },
  { key: 'ReachUp', label: 'Reach Up', hint: 'Step/climb 1-2 tiles upward' },
  { key: 'DoubleReachUp', label: 'Double Reach Up', hint: 'High upward lunge/climb' },
  { key: 'ReachDown', label: 'Reach Down', hint: 'Step down 1-2 tiles' },
  { key: 'OpenDiagonal', label: 'Diagonal', hint: 'Open diagonal leap/glide' },
  { key: 'ShortCut', label: 'ShortCut', hint: 'Pipe shortcut transit inside room' },
  { key: 'BetweenRooms', label: 'Between Rooms', hint: 'Room exit pipe transition' },
  { key: 'SkyHighway', label: 'BatFly / Sky', hint: 'Open sky flight highway' },
  { key: 'SideHighway', label: 'Side Highway', hint: 'Side offscreen room edge transit' },
] as const;

function cost(resistance: number, legality: PathCostLegality = 'Allowed'): MovementCost {
  return { resistance, legality };
}

export const MOVEMENT_RESISTANCE_PRESETS: Record<
  'ground-crawler' | 'agile-climber' | 'flier-moth' | 'aquatic-swimmer' | 'heavy-predator',
  {
    label: string;
    description: string;
    resistances: MovementResistancesConfig;
  }
> = {
  'ground-crawler': {
    label: 'Ground Crawler',
    description: 'Walks floors, corridors, and slopes; avoids ceilings and air.',
    resistances: {
      tiles: {
        Floor: cost(1, 'Allowed'),
        Wall: cost(0, 'Unallowed'),
        Ceiling: cost(0, 'Unallowed'),
        Climb: cost(4, 'Allowed'),
        Corridor: cost(1.5, 'Allowed'),
        Air: cost(0, 'Unallowed'),
        Solid: cost(0, 'IllegalTile'),
        OffScreen: cost(1, 'Allowed'),
      },
      connections: {
        Standard: cost(1, 'Allowed'),
        Slope: cost(1.1, 'Allowed'),
        CeilingSlope: cost(0, 'Unallowed'),
        DropToFloor: cost(2, 'Allowed'),
        DropToClimb: cost(4, 'Allowed'),
        DropToWater: cost(3, 'Allowed'),
        ReachOverGap: cost(3, 'Allowed'),
        ReachUp: cost(3, 'Allowed'),
        DoubleReachUp: cost(0, 'Unallowed'),
        ReachDown: cost(2, 'Allowed'),
        OpenDiagonal: cost(3, 'Allowed'),
        ShortCut: cost(2, 'Allowed'),
        BetweenRooms: cost(2, 'Allowed'),
        SkyHighway: cost(0, 'Unallowed'),
        SideHighway: cost(5, 'Allowed'),
      },
    },
  },
  'agile-climber': {
    label: 'Agile Climber',
    description: 'Scales walls, poles, ceilings, and gaps effortlessly like a Blue/White Lizard.',
    resistances: {
      tiles: {
        Floor: cost(1, 'Allowed'),
        Wall: cost(1.4, 'Allowed'),
        Ceiling: cost(2.0, 'Allowed'),
        Climb: cost(1.1, 'Allowed'),
        Corridor: cost(1.2, 'Allowed'),
        Air: cost(0, 'Unallowed'),
        Solid: cost(0, 'IllegalTile'),
        OffScreen: cost(1, 'Allowed'),
      },
      connections: {
        Standard: cost(1, 'Allowed'),
        Slope: cost(1, 'Allowed'),
        CeilingSlope: cost(1.5, 'Allowed'),
        DropToFloor: cost(1.5, 'Allowed'),
        DropToClimb: cost(1.5, 'Allowed'),
        DropToWater: cost(4, 'Unwanted'),
        ReachOverGap: cost(1.5, 'Allowed'),
        ReachUp: cost(1.4, 'Allowed'),
        DoubleReachUp: cost(2.2, 'Allowed'),
        ReachDown: cost(1.3, 'Allowed'),
        OpenDiagonal: cost(1.4, 'Allowed'),
        ShortCut: cost(1.5, 'Allowed'),
        BetweenRooms: cost(1.5, 'Allowed'),
        SkyHighway: cost(0, 'Unallowed'),
        SideHighway: cost(3, 'Allowed'),
      },
    },
  },
  'flier-moth': {
    label: 'Flier / Moth',
    description: 'Full aerial navigation using Air tiles, diagonals, and SkyHighway.',
    resistances: {
      tiles: {
        Floor: cost(1.5, 'Allowed'),
        Wall: cost(2, 'Allowed'),
        Ceiling: cost(1.2, 'Allowed'),
        Climb: cost(1.5, 'Allowed'),
        Corridor: cost(3, 'Allowed'),
        Air: cost(1, 'Allowed'),
        Solid: cost(0, 'IllegalTile'),
        OffScreen: cost(1, 'Allowed'),
      },
      connections: {
        Standard: cost(1, 'Allowed'),
        Slope: cost(1.2, 'Allowed'),
        CeilingSlope: cost(1.2, 'Allowed'),
        DropToFloor: cost(1, 'Allowed'),
        DropToClimb: cost(1.2, 'Allowed'),
        DropToWater: cost(8, 'Unwanted'),
        ReachOverGap: cost(1, 'Allowed'),
        ReachUp: cost(1, 'Allowed'),
        DoubleReachUp: cost(1.2, 'Allowed'),
        ReachDown: cost(1, 'Allowed'),
        OpenDiagonal: cost(1, 'Allowed'),
        ShortCut: cost(2.5, 'Allowed'),
        BetweenRooms: cost(2, 'Allowed'),
        SkyHighway: cost(1, 'Allowed'),
        SideHighway: cost(1.5, 'Allowed'),
      },
    },
  },
  'aquatic-swimmer': {
    label: 'Amphibious Swimmer',
    description: 'Favors water drops and corridors; sluggish on high poles.',
    resistances: {
      tiles: {
        Floor: cost(1.4, 'Allowed'),
        Wall: cost(3.5, 'Unwanted'),
        Ceiling: cost(0, 'Unallowed'),
        Climb: cost(3, 'Allowed'),
        Corridor: cost(1.1, 'Allowed'),
        Air: cost(0, 'Unallowed'),
        Solid: cost(0, 'IllegalTile'),
        OffScreen: cost(1, 'Allowed'),
      },
      connections: {
        Standard: cost(1, 'Allowed'),
        Slope: cost(1.2, 'Allowed'),
        CeilingSlope: cost(0, 'Unallowed'),
        DropToFloor: cost(1.5, 'Allowed'),
        DropToClimb: cost(4, 'Allowed'),
        DropToWater: cost(0.8, 'Allowed'),
        ReachOverGap: cost(2.5, 'Allowed'),
        ReachUp: cost(3, 'Allowed'),
        DoubleReachUp: cost(0, 'Unallowed'),
        ReachDown: cost(1.5, 'Allowed'),
        OpenDiagonal: cost(2, 'Allowed'),
        ShortCut: cost(1.5, 'Allowed'),
        BetweenRooms: cost(1.5, 'Allowed'),
        SkyHighway: cost(0, 'Unallowed'),
        SideHighway: cost(4, 'Allowed'),
      },
    },
  },
  'heavy-predator': {
    label: 'Heavy Apex Predator',
    description: 'Floor-dominant juggernaut with high corridor/climb penalty.',
    resistances: {
      tiles: {
        Floor: cost(1, 'Allowed'),
        Wall: cost(0, 'Unallowed'),
        Ceiling: cost(0, 'Unallowed'),
        Climb: cost(8, 'Unwanted'),
        Corridor: cost(4, 'Allowed'),
        Air: cost(0, 'Unallowed'),
        Solid: cost(0, 'IllegalTile'),
        OffScreen: cost(1, 'Allowed'),
      },
      connections: {
        Standard: cost(1, 'Allowed'),
        Slope: cost(1.2, 'Allowed'),
        CeilingSlope: cost(0, 'Unallowed'),
        DropToFloor: cost(1.5, 'Allowed'),
        DropToClimb: cost(0, 'Unallowed'),
        DropToWater: cost(5, 'Unwanted'),
        ReachOverGap: cost(2, 'Allowed'),
        ReachUp: cost(2.5, 'Allowed'),
        DoubleReachUp: cost(0, 'Unallowed'),
        ReachDown: cost(1.5, 'Allowed'),
        OpenDiagonal: cost(2.5, 'Allowed'),
        ShortCut: cost(3.5, 'Allowed'),
        BetweenRooms: cost(3, 'Allowed'),
        SkyHighway: cost(0, 'Unallowed'),
        SideHighway: cost(6, 'Allowed'),
      },
    },
  },
};

// ============================================================================
// Rain World Environment Palette Preview Themes
// ============================================================================

export interface EnvironmentPaletteTheme {
  id: string;
  name: string;
  regionCode: string;
  paletteIndex: number;
  skyTop: string;
  skyBottom: string;
  bgSilhouette: string;
  midgroundTint: string;
  groundColor: string;
  blackColor: string;
  fogColor: string;
  waterColor: string;
}

export const ENVIRONMENT_PALETTE_THEMES: readonly EnvironmentPaletteTheme[] = [
  {
    id: 'outskirts',
    name: 'Outskirts',
    regionCode: 'SU',
    paletteIndex: 0,
    skyTop: '#5b7268',
    skyBottom: '#899f8c',
    bgSilhouette: '#3c4a45',
    midgroundTint: '#252f2c',
    groundColor: '#131917',
    blackColor: '#090d0b',
    fogColor: 'rgba(137, 159, 140, 0.22)',
    waterColor: '#2d5350',
  },
  {
    id: 'industrial',
    name: 'Industrial Complex',
    regionCode: 'HI',
    paletteIndex: 3,
    skyTop: '#4e5b6e',
    skyBottom: '#848f9c',
    bgSilhouette: '#333b48',
    midgroundTint: '#232831',
    groundColor: '#14171d',
    blackColor: '#0b0c10',
    fogColor: 'rgba(132, 143, 156, 0.2)',
    waterColor: '#29404f',
  },
  {
    id: 'shaded-citadel',
    name: 'Shaded Citadel',
    regionCode: 'SH',
    paletteIndex: 10,
    skyTop: '#161421',
    skyBottom: '#262135',
    bgSilhouette: '#12101a',
    midgroundTint: '#0d0b14',
    groundColor: '#07060a',
    blackColor: '#040306',
    fogColor: 'rgba(54, 43, 82, 0.25)',
    waterColor: '#192231',
  },
  {
    id: 'sky-islands',
    name: 'Sky Islands',
    regionCode: 'SI',
    paletteIndex: 15,
    skyTop: '#d29568',
    skyBottom: '#edd2a6',
    bgSilhouette: '#6d5753',
    midgroundTint: '#3e3336',
    groundColor: '#1f191c',
    blackColor: '#120e10',
    fogColor: 'rgba(237, 210, 166, 0.22)',
    waterColor: '#5c7c85',
  },
  {
    id: 'shoreline',
    name: 'Shoreline',
    regionCode: 'SL',
    paletteIndex: 8,
    skyTop: '#6c9db0',
    skyBottom: '#b8d7dd',
    bgSilhouette: '#3e6270',
    midgroundTint: '#253d47',
    groundColor: '#111f24',
    blackColor: '#091215',
    fogColor: 'rgba(184, 215, 221, 0.22)',
    waterColor: '#236b7a',
  },
  {
    id: 'five-pebbles',
    name: 'Five Pebbles',
    regionCode: 'SS',
    paletteIndex: 25,
    skyTop: '#171c2b',
    skyBottom: '#283652',
    bgSilhouette: '#1c2438',
    midgroundTint: '#141928',
    groundColor: '#0b0e18',
    blackColor: '#06080f',
    fogColor: 'rgba(56, 189, 248, 0.16)',
    waterColor: '#1e4268',
  },
  {
    id: 'watcher-ripple',
    name: 'Watcher Ripple',
    regionCode: 'WR',
    paletteIndex: 31,
    skyTop: '#1e1633',
    skyBottom: '#3e2b66',
    bgSilhouette: '#251a40',
    midgroundTint: '#17112a',
    groundColor: '#0d0919',
    blackColor: '#070410',
    fogColor: 'rgba(167, 139, 250, 0.22)',
    waterColor: '#362c6e',
  },
] as const;

// ============================================================================
// Default Creature UAT Checklist Items
// ============================================================================

export function createDefaultUatChecklist(tier: CreatureModTier): UatChecklistItem[] {
  const base: UatChecklistItem[] = [
    {
      id: 'build-clean',
      category: 'Build & Deploy',
      title: 'Clean C# Compilation (0 errors)',
      description: 'dotnet build succeeds against Rain World v1.11.8 managed DLLs with zero compile errors.',
      status: 'pending',
      notes: '',
    },
    {
      id: 'remix-enable',
      category: 'Build & Deploy',
      title: 'Remix Menu Load & Enable',
      description: 'Mod appears in Remix menu with valid modinfo.json metadata, dependencies, and enables cleanly without LogOutput.log errors.',
      status: 'pending',
      notes: '',
    },
    {
      id: 'spawn-visuals',
      category: 'Visuals & Graphics',
      title: 'Spawn & Sprite / Palette Rendering',
      description: 'Entity renders cleanly across camera transitions, respects room palette lighting, and shows custom icon/atlas without missing Futile_White boxes.',
      status: 'pending',
      notes: '',
    },
    {
      id: 'physics-chunks',
      category: 'Physics & Interaction',
      title: 'BodyChunks, Collisions & Grab/Violence',
      description: 'BodyChunks behave stably in room geometry, water, shortcuts, spears/rocks, and Player grab/throw interactions without NaN positions.',
      status: 'pending',
      notes: '',
    },
    {
      id: 'save-cycle',
      category: 'Persistence & Watcher',
      title: 'Shelter Save / Load & Watcher Ripple Layer',
      description: 'Entity survives hibernation cycle serialization without corrupting save data and respects Watcher v1.11.8 Ripple layer separation.',
      status: 'pending',
      notes: '',
    },
    {
      id: 'disable-clean',
      category: 'Lifecycle & Logs',
      title: 'Clean Disable & Zero ExceptionLog Errors',
      description: 'Disabling mod in Remix unregisters hooks/ExtEnums cleanly; BepInEx LogOutput.log and exceptionLog.txt contain zero mod exceptions.',
      status: 'pending',
      notes: '',
    },
  ];

  if (tier === 'cwt-variant') {
    base.splice(2, 0, {
      id: 'cwt-spawn-tag',
      category: 'CWT Variant',
      title: 'Spawn Tag & Natural Roll Verification',
      description: 'Spawning base creature with {SpawnTag:1} or natural region roll activates variant state without leaking non-variant creatures.',
      status: 'pending',
      notes: '',
      requiredForTiers: ['cwt-variant'],
    });
  } else if (tier === 'fisobs-creature') {
    base.splice(2, 0, {
      id: 'sandbox-unlock-critob',
      category: 'Sandbox & AI',
      title: 'Sandbox Unlock, AI Pathing & Relationships',
      description: 'Creature appears in Sandbox Editor with icon & kill score, navigates room geometry cleanly, and follows configured predator/prey relationships.',
      status: 'pending',
      notes: '',
      requiredForTiers: ['fisobs-creature'],
    });
  } else {
    base.splice(2, 0, {
      id: 'sandbox-unlock-item',
      category: 'Sandbox & Item',
      title: 'Sandbox Spawn, Scavenger & ItemProperties',
      description: 'Item spawns in Sandbox Editor with custom icon, obeys grabability/throw/edible/explosive rules, and triggers Scavenger collect/weapon scores.',
      status: 'pending',
      notes: '',
      requiredForTiers: ['fisobs-item'],
    });
  }

  return base;
}

// ============================================================================
// 3 Rich Built-In Starter Blueprints (1 per Tier)
// ============================================================================

export const STARTER_BLUEPRINTS: readonly StarterBlueprint[] = [
  // --------------------------------------------------------------------------
  // Blueprint 1: Tier 1 CWT Creature Variant — Gilded Stalker
  // --------------------------------------------------------------------------
  {
    blueprintId: 'gilded-stalker-cwt',
    title: 'Gilded Stalker',
    subtitle: 'Stealth PinkLizard CWT variant with golden crest PNG sprite & burst lunge',
    tier: 'cwt-variant',
    badge: 'Tier 1 · CWT',
    project: {
      modId: 'studio.gilded_stalker',
      namespace: 'GildedStalkerMod',
      name: 'Gilded Stalker',
      author: 'Creature Studio',
      version: '1.0.0',
      description:
        'A stealthy golden-crested Pink Lizard variant using zero-dependency ConditionalWeakTable state, single-PNG crest graphics, manual VisibilityBonus property hook, and Watcher Ripple safety.',
      tier: 'cwt-variant',
      targetGameVersion: '1.11.8',
      requirements: [],
      tags: ['Creatures', 'Base', 'Downpour', 'Watcher'],
      cwtVariant: {
        baseCreatureType: 'PinkLizard',
        variantName: 'GildedStalker',
        spawnTag: 'GildedStalker',
        targetRegion: 'SU',
        spawnChance: 0.15,
        sizeScale: 1.12,
        speedMultiplier: 1.2,
        healthMultiplier: 1.4,
        enablePropertyHook: true,
        watcherRippleCompat: true,
        customProperties: [
          {
            key: 'CallCooldown',
            type: 'int',
            default: 0,
            description: 'Ticks remaining before next ambush lunge call.',
          },
          {
            key: 'AlertTimer',
            type: 'int',
            default: 0,
            description: 'Active crest glow pulse duration in ticks.',
          },
          {
            key: 'StealthFactor',
            type: 'float',
            default: 0.35,
            description: 'VisibilityBonus stealth reduction while stalking.',
          },
        ],
        hookPresetFlags: {
          sizeScale: true,
          speedMultiplier: true,
          customColor: true,
          glowingEyes: true,
          extraHealth: true,
          customAbility: true,
        },
        customAbilityPreset: 'burst-lunge',
        customAbilityCooldownTicks: 240,
        singlePngSprite: {
          enabled: true,
          atlasPath: 'atlases/GildedStalkerCrest',
          fallbackElement: 'Circle20',
          attachTarget: 'spine',
          spriteCount: 2,
          scale: 0.55,
          containerLayer: 'Midground',
        },
      },
      fisobsCreature: {
        critobId: 'GildedStalker',
        creatureDisplayName: 'Gilded Stalker',
        ancestorTemplate: 'PinkLizard',
        preBakedPathingMode: 'Ancestral',
        preBakedPathingAncestor: 'PinkLizard',
        worldFileAliases: ['gildedstalker', 'gstalker'],
        arenaFallback: 'PinkLizard',
        shelterDanger: 'Hostile',
        corpseIsEdible: true,
        graspParalyzesPlayer: false,
        grabability: 'CantGrab',
        waterRelationship: 'AirAndSurface',
        loadedPerformanceCost: 20,
        sandboxPerformanceCost: { linear: 0.5, exponential: 0.15 },
        creatureFormula: {
          damageResist: 1.6,
          damageResistBreakdown: { blunt: 1.2, stab: 1.5, bite: 1.4, explosion: 0.9 },
          stunResist: 1.3,
          instantDeathDamage: 2.2,
          visualRadius: 1100,
          waterVision: 0.4,
          throughSurfaceVision: 0.65,
          meatPoints: 4,
          tameDifficulty: 1.8,
          communityId: 'Lizards',
          canFly: false,
          hasAI: true,
          offScreenSpeed: 0.6,
          bodySize: 1.15,
          roamBetweenRoomsChance: 0.55,
          roamInRoomChance: 0.6,
          defaultRelationship: { type: 'Ignores', intensity: 0 },
        },
        movementResistances: structuredClone(MOVEMENT_RESISTANCE_PRESETS['agile-climber'].resistances),
        relationships: {
          outgoing: [
            { target: 'Slugcat', type: 'Eats', intensity: 0.85 },
            { target: 'LanternMouse', type: 'Eats', intensity: 0.9 },
            { target: 'Vulture', type: 'Afraid', intensity: 0.85 },
          ],
          incoming: [
            { target: 'Vulture', type: 'Eats', intensity: 0.8 },
            { target: 'RedLizard', type: 'Attacks', intensity: 0.7 },
          ],
        },
        aiConfig: {
          trackers: {
            PreyTracker: {
              enabled: true,
              maxTracked: 5,
              forgetTime: 400,
              fringePosStandard: 0.25,
              giveUpOnUnreachable: true,
            },
            ThreatTracker: {
              enabled: true,
              maxTracked: 4,
              forgetTime: 320,
              accessibilityConsideration: true,
            },
            NoiseTracker: {
              enabled: true,
              maxTracked: 4,
              hearingSkill: 1.1,
              ignoreSeenNoises: true,
            },
            FriendTracker: { enabled: true, desiredDistance: 120, tamingEnabled: true },
            RainTracker: { enabled: true, shelterSeekUrgency: 0.8 },
            ItemTracker: {
              enabled: false,
              maxTracked: 3,
              seeThroughWalls: false,
              stopTrackingCarried: true,
            },
            StuckTracker: { enabled: true, minStuckTicks: 100, unstuckBurstForce: 3.5 },
          },
          patherType: 'StandardPather',
          watcherRippleCompat: true,
          roomPreparerPathingGuard: false,
        },
        sandboxUnlock: {
          enabled: true,
          unlockId: 'GildedStalker',
          killScore: 5,
          killScoreConfigurable: true,
          iconColor: '#f5b841',
          fallbackIconSprite: 'Kill_Standard_Lizard',
          parentUnlockId: 'Slugcat',
          worldSpawnerLine: 'SU_A04 : 4-PinkLizard-{GildedStalker:1}',
        },
      },
      fisobsItem: {
        fisobId: 'GildedScale',
        itemDisplayName: 'Gilded Scale',
        itemCategory: 'Artifact',
        mass: 0.14,
        radius: 6.5,
        gravity: 0.9,
        airFriction: 0.999,
        surfaceFriction: 0.4,
        waterFriction: 0.96,
        buoyancy: 0.85,
        bounce: 0.3,
        collisionLayer: 2,
        grabability: 'OneHand',
        throwable: true,
        throwSpeed: 34,
        damage: 0.4,
        stunBonus: 35,
        lethalWeapon: false,
        edible: false,
        foodPoints: 0,
        bites: 1,
        explosive: false,
        explosionRadius: 120,
        explosionDamage: 1.5,
        glowing: true,
        glowRadius: 90,
        glowColor: '#f5b841',
        scavCollectScore: 6,
        scavWeaponPickupScore: 0,
        scavWeaponUseScore: 0,
        watcherRippleSaveCompat: true,
        beastMasterRealizeFallback: true,
        customSaveFields: [{ key: 'luster', type: 'float', default: 1.0 }],
        sandboxUnlock: {
          enabled: true,
          unlockId: 'GildedScale',
          killScore: 0,
          killScoreConfigurable: false,
          iconColor: '#f5b841',
          fallbackIconSprite: 'Symbol_Pearl',
          parentUnlockId: 'Slugcat',
          worldSpawnerLine: '',
        },
      },
      anatomy: {
        bodyChunks: [
          { id: 'head', label: 'Head', x: 34, y: -4, radius: 10, mass: 0.9, role: 'head' },
          { id: 'chest', label: 'Thorax', x: 8, y: 0, radius: 11.5, mass: 1.2, role: 'torso' },
          { id: 'hip', label: 'Pelvis', x: -18, y: 2, radius: 10, mass: 1.0, role: 'torso' },
          { id: 'tail-base', label: 'Tail Base', x: -42, y: 4, radius: 7, mass: 0.55, role: 'tail' },
        ],
        chunkConnections: [
          { id: 'c1', fromId: 'head', toId: 'chest', distance: 26, type: 'Normal', weightSymmetry: 0.5 },
          { id: 'c2', fromId: 'chest', toId: 'hip', distance: 26, type: 'Normal', weightSymmetry: 0.5 },
          { id: 'c3', fromId: 'hip', toId: 'tail-base', distance: 24, type: 'Normal', weightSymmetry: 0.5 },
        ],
        appendages: [
          {
            id: 'a-tail',
            type: 'tail',
            anchorChunkId: 'tail-base',
            segments: 6,
            length: 58,
            width: 7,
            angle: 175,
            symmetrical: false,
          },
          {
            id: 'a-crest',
            type: 'spike',
            anchorChunkId: 'head',
            segments: 3,
            length: 22,
            width: 5,
            angle: -125,
            symmetrical: false,
          },
          {
            id: 'a-front-legs',
            type: 'leg',
            anchorChunkId: 'chest',
            segments: 3,
            length: 26,
            width: 5,
            angle: 78,
            symmetrical: true,
          },
          {
            id: 'a-back-legs',
            type: 'leg',
            anchorChunkId: 'hip',
            segments: 3,
            length: 26,
            width: 5,
            angle: 102,
            symmetrical: true,
          },
        ],
        palette: {
          bodyColor: '#1d1c24',
          accentColor: '#f5b841',
          eyeColor: '#fff2a6',
          effectColor: '#ff9d2e',
          pattern: 'striped',
          previewPaletteIndex: 0,
        },
        sprites: {
          sandboxIcon: { width: 24, height: 24 },
          bodyAtlas: {
            enabled: true,
            elementName: 'atlases/GildedStalkerCrest',
            width: 32,
            height: 32,
          },
        },
      },
    },
  },

  // --------------------------------------------------------------------------
  // Blueprint 2: Tier 2 Fisobs Custom Creature (Critob) — Aether Moth
  // --------------------------------------------------------------------------
  {
    blueprintId: 'aether-moth-critob',
    title: 'Aether Moth',
    subtitle: 'Bioluminescent flying Fisobs Critob with FlierPather, Trackers & Sandbox Unlock',
    tier: 'fisobs-creature',
    badge: 'Tier 2 · Critob',
    project: {
      modId: 'studio.aether_moth',
      namespace: 'AetherMothMod',
      name: 'Aether Moth',
      author: 'Creature Studio',
      version: '1.0.0',
      description:
        'A nimble bioluminescent flying creature built with Fisobs v5.1.1 Critob, ancestral CicadaA pre-baked pathing, FlierPather AI trackers, custom GraphicsModule wings, and Watcher Ripple support.',
      tier: 'fisobs-creature',
      targetGameVersion: '1.11.8',
      requirements: ['fisobs'],
      tags: ['Creatures', 'Base', 'Downpour', 'Watcher'],
      cwtVariant: {
        baseCreatureType: 'CicadaA',
        variantName: 'AetherMoth',
        spawnTag: 'AetherMoth',
        targetRegion: 'SI',
        spawnChance: 0.2,
        sizeScale: 1.0,
        speedMultiplier: 1.15,
        healthMultiplier: 1.0,
        enablePropertyHook: false,
        watcherRippleCompat: true,
        customProperties: [{ key: 'GlowPhase', type: 'float', default: 0.0 }],
        hookPresetFlags: {
          sizeScale: false,
          speedMultiplier: true,
          customColor: true,
          glowingEyes: true,
          extraHealth: false,
          customAbility: false,
        },
        customAbilityPreset: 'sonic-call',
        customAbilityCooldownTicks: 200,
        singlePngSprite: {
          enabled: false,
          atlasPath: 'atlases/AetherMothWing',
          fallbackElement: 'Circle20',
          attachTarget: 'body',
          spriteCount: 2,
          scale: 0.7,
          containerLayer: 'Midground',
        },
      },
      fisobsCreature: {
        critobId: 'AetherMoth',
        creatureDisplayName: 'Aether Moth',
        ancestorTemplate: 'CicadaA',
        preBakedPathingMode: 'Ancestral',
        preBakedPathingAncestor: 'CicadaA',
        worldFileAliases: ['aethermoth', 'amoth'],
        arenaFallback: 'CicadaA',
        shelterDanger: 'Safe',
        corpseIsEdible: true,
        graspParalyzesPlayer: false,
        grabability: 'OneHand',
        waterRelationship: 'AirOnly',
        loadedPerformanceCost: 12,
        sandboxPerformanceCost: { linear: 0.3, exponential: 0.1 },
        creatureFormula: {
          damageResist: 1.0,
          damageResistBreakdown: { blunt: 0.9, stab: 0.8, electric: 2.5, explosion: 0.7 },
          stunResist: 1.1,
          instantDeathDamage: 1.2,
          visualRadius: 950,
          waterVision: 0.25,
          throughSurfaceVision: 0.85,
          meatPoints: 2,
          tameDifficulty: 0.8,
          communityId: 'Cicadas',
          canFly: true,
          hasAI: true,
          offScreenSpeed: 0.85,
          bodySize: 0.65,
          roamBetweenRoomsChance: 0.7,
          roamInRoomChance: 0.85,
          defaultRelationship: { type: 'Ignores', intensity: 0 },
        },
        movementResistances: structuredClone(MOVEMENT_RESISTANCE_PRESETS['flier-moth'].resistances),
        relationships: {
          outgoing: [
            { target: 'Fly', type: 'Eats', intensity: 0.8 },
            { target: 'Slugcat', type: 'PlaysWith', intensity: 0.55 },
            { target: 'LizardTemplate', type: 'Afraid', intensity: 0.9 },
            { target: 'Vulture', type: 'Afraid', intensity: 1.0 },
            { target: 'CicadaA', type: 'Pack', intensity: 0.6 },
          ],
          incoming: [
            { target: 'LizardTemplate', type: 'Eats', intensity: 0.75 },
            { target: 'BigSpider', type: 'Eats', intensity: 0.8 },
            { target: 'Vulture', type: 'Eats', intensity: 0.65 },
          ],
        },
        aiConfig: {
          trackers: {
            PreyTracker: {
              enabled: true,
              maxTracked: 4,
              forgetTime: 300,
              fringePosStandard: 0.3,
              giveUpOnUnreachable: true,
            },
            ThreatTracker: {
              enabled: true,
              maxTracked: 5,
              forgetTime: 360,
              accessibilityConsideration: true,
            },
            NoiseTracker: {
              enabled: true,
              maxTracked: 3,
              hearingSkill: 0.9,
              ignoreSeenNoises: true,
            },
            FriendTracker: { enabled: true, desiredDistance: 100, tamingEnabled: true },
            RainTracker: { enabled: true, shelterSeekUrgency: 0.9 },
            ItemTracker: {
              enabled: false,
              maxTracked: 2,
              seeThroughWalls: false,
              stopTrackingCarried: true,
            },
            StuckTracker: { enabled: true, minStuckTicks: 80, unstuckBurstForce: 2.8 },
          },
          patherType: 'FlierPather',
          watcherRippleCompat: true,
          roomPreparerPathingGuard: false,
        },
        sandboxUnlock: {
          enabled: true,
          unlockId: 'AetherMoth',
          killScore: 2,
          killScoreConfigurable: true,
          iconColor: '#38e8ff',
          fallbackIconSprite: 'Kill_Cicada',
          parentUnlockId: 'Slugcat',
          worldSpawnerLine: 'SI_A07 : 3-AetherMoth-2',
        },
      },
      fisobsItem: {
        fisobId: 'AetherDust',
        itemDisplayName: 'Aether Dust',
        itemCategory: 'Utility',
        mass: 0.1,
        radius: 5.5,
        gravity: 0.65,
        airFriction: 0.995,
        surfaceFriction: 0.35,
        waterFriction: 0.95,
        buoyancy: 1.0,
        bounce: 0.25,
        collisionLayer: 2,
        grabability: 'OneHand',
        throwable: true,
        throwSpeed: 30,
        damage: 0.2,
        stunBonus: 20,
        lethalWeapon: false,
        edible: false,
        foodPoints: 0,
        bites: 1,
        explosive: false,
        explosionRadius: 120,
        explosionDamage: 1.0,
        glowing: true,
        glowRadius: 150,
        glowColor: '#38e8ff',
        scavCollectScore: 4,
        scavWeaponPickupScore: 0,
        scavWeaponUseScore: 0,
        watcherRippleSaveCompat: true,
        beastMasterRealizeFallback: true,
        customSaveFields: [],
        sandboxUnlock: {
          enabled: true,
          unlockId: 'AetherDust',
          killScore: 0,
          killScoreConfigurable: false,
          iconColor: '#38e8ff',
          fallbackIconSprite: 'Symbol_Lantern',
          parentUnlockId: 'Slugcat',
          worldSpawnerLine: '',
        },
      },
      anatomy: {
        bodyChunks: [
          { id: 'head', label: 'Head', x: 20, y: -6, radius: 7.5, mass: 0.3, role: 'head' },
          { id: 'thorax', label: 'Thorax', x: 0, y: 0, radius: 9.5, mass: 0.55, role: 'torso' },
          { id: 'abdomen', label: 'Abdomen', x: -20, y: 6, radius: 7.5, mass: 0.35, role: 'tail' },
        ],
        chunkConnections: [
          { id: 'm1', fromId: 'head', toId: 'thorax', distance: 21, type: 'Normal', weightSymmetry: 0.5 },
          { id: 'm2', fromId: 'thorax', toId: 'abdomen', distance: 21, type: 'Normal', weightSymmetry: 0.5 },
        ],
        appendages: [
          {
            id: 'm-wings',
            type: 'wing',
            anchorChunkId: 'thorax',
            segments: 4,
            length: 44,
            width: 16,
            angle: -65,
            symmetrical: true,
          },
          {
            id: 'm-antennae',
            type: 'antenna',
            anchorChunkId: 'head',
            segments: 4,
            length: 24,
            width: 3,
            angle: -35,
            symmetrical: true,
          },
          {
            id: 'm-tail',
            type: 'fin',
            anchorChunkId: 'abdomen',
            segments: 3,
            length: 22,
            width: 6,
            angle: 165,
            symmetrical: true,
          },
        ],
        palette: {
          bodyColor: '#1b2038',
          accentColor: '#38e8ff',
          eyeColor: '#e9d5ff',
          effectColor: '#a855f7',
          pattern: 'bioluminescent',
          previewPaletteIndex: 31,
        },
        sprites: {
          sandboxIcon: { width: 24, height: 24 },
          bodyAtlas: {
            enabled: false,
            elementName: 'atlases/AetherMothBody',
            width: 32,
            height: 32,
          },
        },
      },
    },
  },

  // --------------------------------------------------------------------------
  // Blueprint 3: Tier 3 Fisobs Carryable Item / Weapon (Fisob) — Volt Relic
  // --------------------------------------------------------------------------
  {
    blueprintId: 'volt-relic-fisob',
    title: 'Volt Relic',
    subtitle: 'Throwable glowing arc weapon with EntitySaveData charge, Scavenger scores & Sandbox Unlock',
    tier: 'fisobs-item',
    badge: 'Tier 3 · Fisob',
    project: {
      modId: 'studio.volt_relic',
      namespace: 'VoltRelicMod',
      name: 'Volt Relic',
      author: 'Creature Studio',
      version: '1.0.0',
      description:
        'An ancient charged throwing relic built with Fisobs v5.1.1 Fisob, preserving charge & Watcher rippleLayer across cycles, glowing core VFX, high stun impact, and Scavenger trade/weapon value.',
      tier: 'fisobs-item',
      targetGameVersion: '1.11.8',
      requirements: ['fisobs'],
      tags: ['Items', 'Base', 'Downpour', 'Watcher'],
      cwtVariant: {
        baseCreatureType: 'LanternMouse',
        variantName: 'VoltMouse',
        spawnTag: 'VoltMouse',
        targetRegion: '',
        spawnChance: 0.1,
        sizeScale: 1.0,
        speedMultiplier: 1.0,
        healthMultiplier: 1.0,
        enablePropertyHook: false,
        watcherRippleCompat: true,
        customProperties: [],
        hookPresetFlags: {
          sizeScale: false,
          speedMultiplier: false,
          customColor: true,
          glowingEyes: true,
          extraHealth: false,
          customAbility: false,
        },
        customAbilityPreset: 'electric-discharge',
        customAbilityCooldownTicks: 240,
        singlePngSprite: {
          enabled: false,
          atlasPath: 'atlases/VoltRelic',
          fallbackElement: 'Circle20',
          attachTarget: 'body',
          spriteCount: 1,
          scale: 0.6,
          containerLayer: 'Items',
        },
      },
      fisobsCreature: {
        critobId: 'VoltConstruct',
        creatureDisplayName: 'Volt Construct',
        ancestorTemplate: 'LanternMouse',
        preBakedPathingMode: 'Ancestral',
        preBakedPathingAncestor: 'LanternMouse',
        worldFileAliases: ['voltconstruct'],
        shelterDanger: 'Safe',
        corpseIsEdible: false,
        graspParalyzesPlayer: false,
        grabability: 'OneHand',
        waterRelationship: 'AirOnly',
        loadedPerformanceCost: 8,
        sandboxPerformanceCost: { linear: 0.2, exponential: 0.05 },
        creatureFormula: {
          damageResist: 1.5,
          stunResist: 2.0,
          instantDeathDamage: 2.0,
          visualRadius: 600,
          waterVision: 0.2,
          throughSurfaceVision: 0.5,
          meatPoints: 0,
          tameDifficulty: 1.0,
          communityId: 'None',
          canFly: false,
          hasAI: true,
          offScreenSpeed: 0.4,
          bodySize: 0.6,
          roamBetweenRoomsChance: 0.3,
          roamInRoomChance: 0.4,
          defaultRelationship: { type: 'Ignores', intensity: 0 },
        },
        movementResistances: structuredClone(MOVEMENT_RESISTANCE_PRESETS['ground-crawler'].resistances),
        relationships: { outgoing: [], incoming: [] },
        aiConfig: {
          trackers: {
            PreyTracker: {
              enabled: false,
              maxTracked: 2,
              forgetTime: 240,
              fringePosStandard: 0.2,
              giveUpOnUnreachable: true,
            },
            ThreatTracker: {
              enabled: true,
              maxTracked: 3,
              forgetTime: 240,
              accessibilityConsideration: true,
            },
            NoiseTracker: {
              enabled: false,
              maxTracked: 2,
              hearingSkill: 0.7,
              ignoreSeenNoises: true,
            },
            FriendTracker: { enabled: false, desiredDistance: 100, tamingEnabled: false },
            RainTracker: { enabled: true, shelterSeekUrgency: 0.7 },
            ItemTracker: {
              enabled: false,
              maxTracked: 2,
              seeThroughWalls: false,
              stopTrackingCarried: true,
            },
            StuckTracker: { enabled: true, minStuckTicks: 100, unstuckBurstForce: 2.0 },
          },
          patherType: 'StandardPather',
          watcherRippleCompat: true,
          roomPreparerPathingGuard: false,
        },
        sandboxUnlock: {
          enabled: false,
          unlockId: 'VoltConstruct',
          killScore: 1,
          killScoreConfigurable: true,
          iconColor: '#38bdf8',
          fallbackIconSprite: 'Kill_Mouse',
          parentUnlockId: 'Slugcat',
          worldSpawnerLine: '',
        },
      },
      fisobsItem: {
        fisobId: 'VoltRelic',
        itemDisplayName: 'Volt Relic',
        itemCategory: 'Weapon',
        mass: 0.16,
        radius: 7.5,
        gravity: 0.9,
        airFriction: 0.999,
        surfaceFriction: 0.4,
        waterFriction: 0.96,
        buoyancy: 0.88,
        bounce: 0.42,
        collisionLayer: 2,
        grabability: 'OneHand',
        throwable: true,
        throwSpeed: 40,
        damage: 1.25,
        stunBonus: 75,
        lethalWeapon: true,
        edible: false,
        foodPoints: 0,
        bites: 1,
        explosive: true,
        explosionRadius: 150,
        explosionDamage: 1.8,
        glowing: true,
        glowRadius: 140,
        glowColor: '#38bdf8',
        scavCollectScore: 7,
        scavWeaponPickupScore: 6,
        scavWeaponUseScore: 8,
        watcherRippleSaveCompat: true,
        beastMasterRealizeFallback: true,
        customSaveFields: [
          {
            key: 'charge',
            type: 'float',
            default: 1.0,
            description: 'Remaining electric discharge energy (0..1).',
          },
          {
            key: 'overcharged',
            type: 'bool',
            default: false,
            description: 'Triggers high-radius arc burst on next impact.',
          },
        ],
        sandboxUnlock: {
          enabled: true,
          unlockId: 'VoltRelic',
          killScore: 0,
          killScoreConfigurable: false,
          iconColor: '#38bdf8',
          fallbackIconSprite: 'Symbol_StunBomb',
          parentUnlockId: 'Slugcat',
          worldSpawnerLine: '',
        },
      },
      anatomy: {
        bodyChunks: [
          { id: 'core', label: 'Arc Core', x: 0, y: 0, radius: 9, mass: 0.16, role: 'core' },
        ],
        chunkConnections: [],
        appendages: [
          {
            id: 'v-prong-top',
            type: 'horn',
            anchorChunkId: 'core',
            segments: 2,
            length: 16,
            width: 4,
            angle: -45,
            symmetrical: true,
          },
          {
            id: 'v-prong-bot',
            type: 'spike',
            anchorChunkId: 'core',
            segments: 2,
            length: 14,
            width: 3,
            angle: 135,
            symmetrical: true,
          },
        ],
        palette: {
          bodyColor: '#1e293b',
          accentColor: '#38bdf8',
          eyeColor: '#f8fafc',
          effectColor: '#fbbf24',
          pattern: 'bioluminescent',
          previewPaletteIndex: 25,
        },
        sprites: {
          sandboxIcon: { width: 24, height: 24 },
          bodyAtlas: {
            enabled: false,
            elementName: 'atlases/VoltRelicCore',
            width: 24,
            height: 24,
          },
        },
      },
    },
  },
];

// ============================================================================
// Official Rain World Palettes (-1..36 + 332) & Curated In-Game Preview Rooms
// ============================================================================

/**
 * Ground-truth Rain World palette labels verified against
 * `Rain World/RainWorld_Data/StreamingAssets/world/*` room settings templates.
 */
export const RAIN_WORLD_PALETTE_NAMES: Record<number, { name: string; regionHint: string }> = {
  [-1]: { name: 'Default / Fallback', regionHint: 'Vanilla' },
  0: { name: 'Outskirts (Core)', regionHint: 'SU · Outskirts' },
  1: { name: 'Outskirts (Warm Alt)', regionHint: 'SU · Outskirts' },
  2: { name: 'Sky Islands (Exterior)', regionHint: 'SI · Sky Islands' },
  3: { name: 'Sky Islands (Interior)', regionHint: 'SI · Sky Islands' },
  4: { name: 'Drainage System', regionHint: 'DS · Drainage System' },
  5: { name: 'Industrial Complex', regionHint: 'HI · Industrial Complex' },
  6: { name: 'Chimney Canopy', regionHint: 'CC · Chimney Canopy' },
  7: { name: 'Shaded Dusk (Arena)', regionHint: 'SH · Arena' },
  8: { name: 'Shaded Planters / Gate', regionHint: 'SH · Gate' },
  9: { name: 'Garbage Wastes', regionHint: 'GW · Garbage Wastes' },
  10: { name: 'Shaded Citadel', regionHint: 'SH · Shaded Citadel' },
  11: { name: 'Memory Crypts', regionHint: 'SH · Memory Crypts' },
  12: { name: 'Citadel Depths / Grid', regionHint: 'SH / SS · Arena' },
  13: { name: 'Shoreline (Fog)', regionHint: 'SL · Shoreline' },
  14: { name: 'Farm Arrays', regionHint: 'LF · Farm Arrays' },
  15: { name: 'The Exterior (Upper)', regionHint: 'UW · The Exterior' },
  16: { name: 'The Leg & Underhang', regionHint: 'UW · The Exterior' },
  17: { name: 'Subterranean (Caverns)', regionHint: 'SB · Subterranean' },
  18: { name: 'Five Pebbles (Memory Conflux)', regionHint: 'SS · Five Pebbles' },
  19: { name: 'The Wall (Exterior)', regionHint: 'UW · The Wall' },
  20: { name: 'Subterranean (Filtration)', regionHint: 'SB · Filtration' },
  21: { name: 'Subterranean (Subway)', regionHint: 'SB · Subterranean' },
  22: { name: 'Five Pebbles (Chamber)', regionHint: 'SS · Five Pebbles' },
  23: { name: 'Five Pebbles (General Systems)', regionHint: 'SS · Five Pebbles' },
  24: { name: 'Five Pebbles (Unfortunate Dev.)', regionHint: 'SS · Five Pebbles' },
  25: { name: 'Five Pebbles (Transform Array)', regionHint: 'SS · Five Pebbles' },
  26: { name: 'Five Pebbles (Deep Core)', regionHint: 'SS · Five Pebbles' },
  27: { name: 'Looks to the Moon (Submerged)', regionHint: 'SL · Moon' },
  28: { name: 'The Exterior (Wall Dusk)', regionHint: 'UW · The Wall' },
  29: { name: 'The Exterior (Storm Cloud)', regionHint: 'UW · The Wall' },
  30: { name: 'The Exterior (Above Clouds)', regionHint: 'UW · Above Clouds' },
  31: { name: 'Depths / Void Sea Approach', regionHint: 'SB · Depths' },
  32: { name: 'Void Sea (Golden Abyss)', regionHint: 'SB · Void Sea' },
  33: { name: 'Temple / Ascent', regionHint: 'SB · Depths' },
  34: { name: 'Shoreline (Sewer)', regionHint: 'SL · Shoreline' },
  35: { name: 'Deep Shadow / Gate Transition', regionHint: 'SH / HI' },
  36: { name: 'Deep Dusk (Alt)', regionHint: 'Vanilla' },
  332: { name: 'Special Palette 332', regionHint: 'Vanilla' },
};

export interface CuratedPreviewRoomSpec {
  id: string;
  name: string;
  region: string;
  /** Relative path under `Rain World/RainWorld_Data/StreamingAssets/`. */
  relativePath: string;
  defaultPalette: number;
  defaultDarkness: number;
}

/**
 * Curated 12 single-screen 1400x800 Drizzle-rendered rooms verified in
 * `Rain World/RainWorld_Data/StreamingAssets/` for authentic in-game creature previews.
 */
export const CURATED_PREVIEW_ROOMS: readonly CuratedPreviewRoomSpec[] = [
  {
    id: 'platforms',
    name: 'Outskirts Platforms',
    region: 'SU · Outskirts',
    relativePath: 'levels/platforms_1.png',
    defaultPalette: 0,
    defaultDarkness: 0,
  },
  {
    id: 'hi_stovepipes',
    name: 'Industrial Stovepipes',
    region: 'HI · Industrial Complex',
    relativePath: 'levels/hi_stovepipes_1.png',
    defaultPalette: 5,
    defaultDarkness: 0,
  },
  {
    id: 'cc_intersection',
    name: 'Chimney Intersection',
    region: 'CC · Chimney Canopy',
    relativePath: 'levels/cc_intersection_1.png',
    defaultPalette: 6,
    defaultDarkness: 0,
  },
  {
    id: 'sh_planters',
    name: 'Shaded Planters',
    region: 'SH · Shaded Citadel',
    relativePath: 'levels/sh_planters_1.png',
    defaultPalette: 8,
    defaultDarkness: 0.25,
  },
  {
    id: 'sh_bigroom',
    name: 'Shaded Great Hall',
    region: 'SH · Shaded Citadel',
    relativePath: 'levels/sh_bigroom_1.png',
    defaultPalette: 12,
    defaultDarkness: 0.45,
  },
  {
    id: 'ds_drainage',
    name: 'Drainage Conduits',
    region: 'DS · Drainage System',
    relativePath: 'levels/ds_drainage_1.png',
    defaultPalette: 4,
    defaultDarkness: 0.2,
  },
  {
    id: 'si_array',
    name: 'Sky Islands Array',
    region: 'SI · Sky Islands',
    relativePath: 'levels/si_array_1.png',
    defaultPalette: 2,
    defaultDarkness: 0,
  },
  {
    id: 'refinery',
    name: 'Shoreline Refinery',
    region: 'SL · Shoreline',
    relativePath: 'levels/refinery_1.png',
    defaultPalette: 13,
    defaultDarkness: 0.1,
  },
  {
    id: 'cave',
    name: 'Farm Arrays Cavern',
    region: 'LF · Farm Arrays',
    relativePath: 'levels/cave_1.png',
    defaultPalette: 14,
    defaultDarkness: 0.25,
  },
  {
    id: 'grid',
    name: 'Sandbox Grid',
    region: 'Arena · Sandbox',
    relativePath: 'levels/grid_1.png',
    defaultPalette: 12,
    defaultDarkness: 0,
  },
  {
    id: 'ss_a01',
    name: 'Five Pebbles Conduit',
    region: 'SS · Five Pebbles',
    relativePath: 'world/ss-rooms/ss_a01_1.png',
    defaultPalette: 24,
    defaultDarkness: 0.35,
  },
  {
    id: 'uw_a01',
    name: 'Underhang Exterior',
    region: 'UW · The Exterior',
    relativePath: 'world/uw-rooms/uw_a01_1.png',
    defaultPalette: 16,
    defaultDarkness: 0.25,
  },
] as const;

// ============================================================================
// Skeleton Rig Archetypes & Unified Locomotion Rig Config
// ============================================================================

export const SKELETON_RIG_TYPES: readonly SkeletonRigType[] = [
  'quadruped',
  'skullcrawler',
  'hexapod',
  'serpent',
  'biped',
  'flier',
] as const;

export const DEFAULT_LOCOMOTION_RIG: LocomotionRigConfig = {
  skeletonRig: 'quadruped',
  rigScale: 1.0,
  strideReach: 1.0,
  bodyUndulation: 0.65,
  lungePower: 1.0,
  climbGrip: 1.0,
  jawSnapOnHunt: true,
  ppuLock: true,
};

export const DEFAULT_MODULAR_SPRITES: ModularSpritesConfig = {
  enabled: false,
  plateCount: 3,
};

export interface SkeletonRigMetaEntry {
  label: string;
  subtitle: string;
  description: string;
  defaultCanFly: boolean;
  recommendedChunks: number;
  recommendedLegPairs: number;
  defaultUndulation: number;
  defaultStrideReach: number;
  defaultLungePower: number;
  defaultClimbGrip: number;
}

export const SKELETON_RIG_META: Record<SkeletonRigType, SkeletonRigMetaEntry> = {
  skullcrawler: {
    label: 'Skullcrawler',
    subtitle: '2-Forelimb Hauling Serpent',
    description:
      'Kong-inspired 2-forelimb apex serpent — hauls forward on massive clawed arms with zero hind legs while its serpentine hind body & barbed tail slither and whip behind.',
    defaultCanFly: false,
    recommendedChunks: 5,
    recommendedLegPairs: 1,
    defaultUndulation: 1.45,
    defaultStrideReach: 1.45,
    defaultLungePower: 1.55,
    defaultClimbGrip: 1.35,
  },
  quadruped: {
    label: 'Quadruped',
    subtitle: '4-Leg Climber / Stalker',
    description:
      'Classic Rain World lizard/stalker diagonal trot — balanced 4-limb floor, pole, and wall traction with crouch-coil pounce lunges.',
    defaultCanFly: false,
    recommendedChunks: 4,
    recommendedLegPairs: 2,
    defaultUndulation: 0.65,
    defaultStrideReach: 1.0,
    defaultLungePower: 1.0,
    defaultClimbGrip: 1.0,
  },
  hexapod: {
    label: 'Hexapod',
    subtitle: '6-Leg Tripod Crawler',
    description:
      'Armored 6-legged subterranean crawler using alternating tripod gait for rock-steady wall/ceiling grip and rapid corridor scuttling.',
    defaultCanFly: false,
    recommendedChunks: 4,
    recommendedLegPairs: 3,
    defaultUndulation: 0.4,
    defaultStrideReach: 1.05,
    defaultLungePower: 1.15,
    defaultClimbGrip: 1.45,
  },
  serpent: {
    label: 'Serpent',
    subtitle: 'Limbless Slitherer / Swimmer',
    description:
      'Zero-leg sinusoidal body locomotion — travels by lateral spine waves across floors, pipes, and water with explosive coil strikes.',
    defaultCanFly: false,
    recommendedChunks: 6,
    recommendedLegPairs: 0,
    defaultUndulation: 1.75,
    defaultStrideReach: 0.8,
    defaultLungePower: 1.35,
    defaultClimbGrip: 0.75,
  },
  biped: {
    label: 'Biped',
    subtitle: '2-Leg Strider / Leaper',
    description:
      'Upright high-clearance two-legged strider with reverse-bent ankles, springy gap leaps, and rapid counter-balanced tail sprints.',
    defaultCanFly: false,
    recommendedChunks: 3,
    recommendedLegPairs: 1,
    defaultUndulation: 0.35,
    defaultStrideReach: 1.25,
    defaultLungePower: 1.35,
    defaultClimbGrip: 0.85,
  },
  flier: {
    label: 'Flier',
    subtitle: 'Winged Glider / Swooper',
    description:
      'Aerial winged predator/forager using CicadaPather sky highways, rhythmic wingbeat hover, and diving ambush swoops.',
    defaultCanFly: true,
    recommendedChunks: 3,
    recommendedLegPairs: 0,
    defaultUndulation: 0.55,
    defaultStrideReach: 1.0,
    defaultLungePower: 1.2,
    defaultClimbGrip: 0.6,
  },
};

/**
 * Resolves the effective locomotion rig for any CreatureProject while staying
 * 100% backward-compatible with projects saved before `anatomy.locomotionRig` existed.
 */
export function getEffectiveLocomotionRig(project: CreatureProject): LocomotionRigConfig {
  const canFly =
    project.tier === 'fisobs-creature'
      ? project.fisobsCreature.creatureFormula.canFly
      : false;

  const legAppendages = project.anatomy.appendages.filter((a) => a.type === 'leg');
  const legPairs = legAppendages.reduce((sum, a) => sum + (a.symmetrical ? 1 : 0.5), 0);

  let inferredRig: SkeletonRigType;
  if (canFly) {
    inferredRig = 'flier';
  } else if (legPairs >= 3) {
    inferredRig = 'hexapod';
  } else if (legAppendages.length === 0) {
    inferredRig = 'serpent';
  } else {
    inferredRig = 'quadruped';
  }

  return {
    ...DEFAULT_LOCOMOTION_RIG,
    skeletonRig: inferredRig,
    ...(project.anatomy.locomotionRig ?? {}),
    ppuLock: project.anatomy.locomotionRig?.ppuLock ?? true,
  };
}

// ============================================================================
// Creature SFX Studio Constants (Verified Rain World v1.11.8 SoundIDs & Synth)
// ============================================================================

export const SFX_EVENT_SLOTS: readonly SfxEventSlot[] = [
  'idleVoice',
  'hiss',
  'lunge',
  'bite',
  'step',
  'hurt',
  'death',
] as const;

export interface SfxSlotMetaEntry {
  slot: SfxEventSlot;
  label: string;
  description: string;
  defaultVanillaSoundId: string;
  defaultVolume: number;
  defaultPitch: number;
  defaultPitchVariation: number;
  defaultDoppler: number;
}

export const SFX_SLOT_META: Record<SfxEventSlot, SfxSlotMetaEntry> = {
  idleVoice: {
    slot: 'idleVoice',
    label: 'Idle / Call Voice',
    description: 'Periodic vocalization, growl, clicking, or territorial call while patrolling.',
    defaultVanillaSoundId: 'Lizard_Voice_Pink_A',
    defaultVolume: 0.65,
    defaultPitch: 1.0,
    defaultPitchVariation: 0.08,
    defaultDoppler: 0.2,
  },
  hiss: {
    slot: 'hiss',
    label: 'Threat Hiss / Coiling',
    description: 'Warning rasp, throat rattle, or aggressive snarl when spotting prey or coiling.',
    defaultVanillaSoundId: 'Lizard_Prepare_Lunge_Attack_Init',
    defaultVolume: 0.78,
    defaultPitch: 0.95,
    defaultPitchVariation: 0.08,
    defaultDoppler: 0.2,
  },
  lunge: {
    slot: 'lunge',
    label: 'Lunge / Vault Burst',
    description: 'Explosive pounce, bound, or ambush leap impulse sound.',
    defaultVanillaSoundId: 'Lizard_Lunge_Attack_Init',
    defaultVolume: 0.85,
    defaultPitch: 1.0,
    defaultPitchVariation: 0.07,
    defaultDoppler: 0.35,
  },
  bite: {
    slot: 'bite',
    label: 'Bite / Jaw Snap',
    description: 'Bone-crushing jaw snap, beak strike, or melee hit on prey.',
    defaultVanillaSoundId: 'Lizard_Jaws_Bite_Do_Damage',
    defaultVolume: 0.9,
    defaultPitch: 0.95,
    defaultPitchVariation: 0.08,
    defaultDoppler: 0.15,
  },
  step: {
    slot: 'step',
    label: 'Footstep / Claw Grip',
    description: 'Heavy footfall, claw scrape, or limb grab on floors, walls, and poles.',
    defaultVanillaSoundId: 'Lizard_Green_Foot_Grab',
    defaultVolume: 0.55,
    defaultPitch: 1.0,
    defaultPitchVariation: 0.12,
    defaultDoppler: 0.1,
  },
  hurt: {
    slot: 'hurt',
    label: 'Hurt / Shell Deflect',
    description: 'Impact yelp, armored shell knock, or pain shriek when taking violence.',
    defaultVanillaSoundId: 'Big_Spider_Take_Damage',
    defaultVolume: 0.82,
    defaultPitch: 0.9,
    defaultPitchVariation: 0.1,
    defaultDoppler: 0.15,
  },
  death: {
    slot: 'death',
    label: 'Death Rattle',
    description: 'Final collapse rattle or resonant thud when the creature dies.',
    defaultVanillaSoundId: 'Big_Spider_Death_Rustle',
    defaultVolume: 0.85,
    defaultPitch: 0.85,
    defaultPitchVariation: 0.06,
    defaultDoppler: 0.1,
  },
};

export interface VanillaSoundCategory {
  category: string;
  sounds: readonly { id: string; label: string }[];
}

/**
 * 44 binary-verified Rain World v1.11.8 SoundID enum names (PUBLIC-Assembly-CSharp.dll).
 * Every `id` compiles directly as `SoundID.<id>`.
 */
export const VANILLA_SOUND_IDS: readonly VanillaSoundCategory[] = [
  {
    category: 'Predator / Lizard',
    sounds: [
      { id: 'Lizard_Voice_Pink_A', label: 'Lizard Voice (Pink A)' },
      { id: 'Lizard_Voice_Pink_B', label: 'Lizard Voice (Pink B)' },
      { id: 'Lizard_Voice_Green_A', label: 'Lizard Voice (Green Deep)' },
      { id: 'Lizard_Voice_Blue_A', label: 'Lizard Voice (Blue Raspy)' },
      { id: 'Lizard_Jaws_Bite_Do_Damage', label: 'Lizard Jaws Bite (Damage)' },
      { id: 'Lizard_Jaws_Grab_Player', label: 'Lizard Jaws Grab Player' },
      { id: 'Lizard_Jaws_Shut_Miss_Creature', label: 'Lizard Jaws Snap Miss' },
      { id: 'Lizard_Lunge_Attack_Init', label: 'Lizard Lunge Attack' },
      { id: 'Lizard_Prepare_Lunge_Attack_Init', label: 'Lizard Prepare Lunge Hiss' },
    ],
  },
  {
    category: 'Avian / Vulture',
    sounds: [
      { id: 'Vulture_Peck', label: 'Vulture Peck' },
      { id: 'Vulture_Grab_Player', label: 'Vulture Grab Player' },
      { id: 'Vulture_Grab_NPC', label: 'Vulture Grab NPC' },
      { id: 'Vulture_Jet_Start', label: 'Vulture Jet Burst' },
      { id: 'Vulture_Heavy_Terrain_Impact', label: 'Vulture Heavy Impact' },
      { id: 'King_Vulture_Tusk_Shoot', label: 'King Vulture Tusk Shoot' },
      { id: 'Miros_Beak_Snap_Hit_Slugcat', label: 'Miros Bird Metallic Beak Snap' },
    ],
  },
  {
    category: 'Insect / Spider / DropBug',
    sounds: [
      { id: 'Drop_Bug_Voice', label: 'Dropwig Voice Click' },
      { id: 'Drop_Bug_Prepare_Jump', label: 'Dropwig Prepare Jump' },
      { id: 'Drop_Bug_Jump', label: 'Dropwig Ambush Jump' },
      { id: 'Drop_Bug_Grab_Creature', label: 'Dropwig Grab Creature' },
      { id: 'Big_Spider_Jump_Warning_Rustle', label: 'Big Spider Warning Rustle' },
      { id: 'Big_Spider_Jump', label: 'Big Spider Leap' },
      { id: 'Big_Spider_Slash_Creature', label: 'Big Spider Slash' },
      { id: 'Centipede_Shock', label: 'Centipede Electric Shock' },
    ],
  },
  {
    category: 'Movement / Steps',
    sounds: [
      { id: 'Lizard_Green_Foot_Grab', label: 'Heavy Lizard Footstep' },
      { id: 'Lizard_PinkYellowRed_Foot_Grab', label: 'Agile Lizard Footstep' },
      { id: 'Lizard_BlueWhite_Foot_Grab', label: 'Wall Climber Claw Grip' },
      { id: 'Lizard_Grab_Pole', label: 'Lizard Pole Grab' },
      { id: 'Drop_Bug_Step', label: 'Dropwig Chitin Step' },
      { id: 'Scavenger_Knuckle_Hit_Ground', label: 'Heavy Knuckle Ground Plant' },
      { id: 'Slugcat_Step_A', label: 'Light Step (Slugcat)' },
    ],
  },
  {
    category: 'Combat / Impact / Death',
    sounds: [
      { id: 'Lizard_Head_Shield_Deflect', label: 'Bone / Skull Shield Deflect' },
      { id: 'Lizard_Heavy_Terrain_Impact', label: 'Heavy Body Slam Impact' },
      { id: 'Big_Spider_Take_Damage', label: 'Creature Pain Yelp' },
      { id: 'Big_Spider_Death_Rustle', label: 'Chitin Death Rattle' },
      { id: 'Rock_Hit_Creature', label: 'Blunt Thud Hit' },
      { id: 'Spear_Stick_In_Creature', label: 'Spear Impale Hit' },
      { id: 'Slugcat_Terrain_Impact_Death', label: 'Fatal Impact Thud' },
    ],
  },
  {
    category: 'Ambient / Creature Voices',
    sounds: [
      { id: 'Mouse_Squeak', label: 'Lantern Mouse Squeak' },
      { id: 'Cicada_Wings_TakeOff', label: 'Squidcada Wing Burst' },
      { id: 'Big_Needle_Worm_Big_Trumpet', label: 'Needle Worm Trumpet' },
      { id: 'Small_Needle_Worm_Intense_Trumpet_Scream', label: 'Shrill Predator Shriek' },
      { id: 'Daddy_React_To_Noise', label: 'Deep Abyssal Rumble' },
      { id: 'Snail_Pop', label: 'Concussive Shell Pop' },
    ],
  },
] as const;

export interface SfxSynthPresetMeta {
  id: SfxSynthPreset;
  label: string;
  subtitle: string;
  description: string;
  accentHex: string;
}

export const SFX_SYNTH_PRESETS: readonly SfxSynthPresetMeta[] = [
  {
    id: 'skullcrawler',
    label: 'Skullcrawler',
    subtitle: 'Sub-bass bone rattle · guttural hiss · heavy claw haul',
    description:
      'Kong-inspired subterranean apex bio-acoustics: deep resonant throat croaks, jagged bone-jaw snaps, gritty dragging claw impacts, and cavernous death rattles.',
    accentHex: '#e5964f',
  },
  {
    id: 'reptilian',
    label: 'Reptilian',
    subtitle: 'Dry scale rasp · sharp lizard bark · snappy bite',
    description:
      'Classic Rain World lizard vocalizations with raspy sibilant hisses, punchy jaw snaps, and quick clawed footfalls.',
    accentHex: '#22c55e',
  },
  {
    id: 'insectoid',
    label: 'Insectoid',
    subtitle: 'Chitin stridulation · rapid mandible clicks · skitter',
    description:
      'High-frequency arthropod clicking, hollow carapace clacks, spring-loaded ambush leaps, and dry skittering leg ticks.',
    accentHex: '#eab308',
  },
  {
    id: 'avian',
    label: 'Avian',
    subtitle: 'Hollow shriek · wing whoosh · pneumatic beak',
    description:
      'Resonant sky-predator screeches, air-cutting swoop bursts, and sharp metallic beak snaps.',
    accentHex: '#38bdf8',
  },
  {
    id: 'ethereal',
    label: 'Ethereal',
    subtitle: 'Watcher harmonic shimmer · crystalline hum · pulse',
    description:
      'Otherworldly FM-modulated tonal chimes, breathy harmonic swells, and rippled sub-octave pulses.',
    accentHex: '#a855f7',
  },
  {
    id: 'heavy-armored',
    label: 'Heavy Armored',
    subtitle: 'Tectonic thud · low-end bellow · stone-plate clank',
    description:
      'Massive weight-driven bellows, seismic ground pounds, and dense bone-or-shell percussive strikes.',
    accentHex: '#f43f5e',
  },
] as const;

export function createDefaultSfxConfig(tier: CreatureModTier): CreatureSfxConfig {
  const slots = {} as Record<SfxEventSlot, CreatureSfxSlotConfig>;
  for (const slot of SFX_EVENT_SLOTS) {
    const meta = SFX_SLOT_META[slot];
    slots[slot] = {
      mode: 'vanilla',
      vanillaSoundId: meta.defaultVanillaSoundId,
      volume: meta.defaultVolume,
      pitch: meta.defaultPitch,
      pitchVariation: meta.defaultPitchVariation,
      doppler: meta.defaultDoppler,
    };
  }
  return {
    enabled: tier !== 'fisobs-item',
    slots,
  };
}
