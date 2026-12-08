/**
 * Zod runtime validation schemas & project factory helpers matching `shared/types.ts`.
 */

import { z } from 'zod';
import {
  APPENDAGE_TYPES,
  BODY_CHUNK_ROLES,
  CHUNK_CONNECTION_TYPES,
  COMMUNITY_IDS,
  GRABABILITY_VALUES,
  ITEM_CATEGORIES,
  PALETTE_PATTERNS,
  PATHER_TYPES,
  PATH_COST_LEGALITIES,
  PROTECTED_DEPLOY_MOD_IDS,
  RELATIONSHIP_TYPES,
  ROOM_CAMERA_SPRITE_LAYERS,
  SHELTER_DANGER_VALUES,
  STARTER_BLUEPRINTS,
  WATER_RELATIONSHIP_VALUES,
} from './constants.js';
import type {
  CreateProjectInput,
  CreatureModTier,
  CreatureProject,
  UatChecklistItem,
} from './types.js';

const hexColorSchema = z
  .string()
  .regex(/^#[0-9a-fA-F]{6}([0-9a-fA-F]{2})?$/, 'Expected hex color (#rrggbb)');

const safeIdentifierSchema = z
  .string()
  .trim()
  .min(1)
  .max(64)
  .regex(/^[A-Za-z_][A-Za-z0-9_]*$/, 'Must be a valid C# identifier (letters, digits, underscore)');

const safeModIdSchema = z
  .string()
  .trim()
  .min(2)
  .max(80)
  .regex(
    /^[a-z0-9][a-z0-9._-]*$/,
    'Mod ID must be lowercase alphanumeric with optional dots, underscores, or hyphens',
  )
  .refine(
    (val) => !(PROTECTED_DEPLOY_MOD_IDS as readonly string[]).includes(val.toLowerCase()),
    'Mod ID cannot overwrite a protected vanilla or dependency mod',
  );

export const creatureModTierSchema = z.enum(['cwt-variant', 'fisobs-creature', 'fisobs-item']);

export const roomCameraSpriteLayerSchema = z.enum(
  ROOM_CAMERA_SPRITE_LAYERS as [string, ...string[]],
);

export const communityIdSchema = z.enum(COMMUNITY_IDS as [string, ...string[]]);

export const shelterDangerSchema = z.enum(SHELTER_DANGER_VALUES as [string, ...string[]]);

export const grababilitySchema = z.enum(GRABABILITY_VALUES as [string, ...string[]]);

export const waterRelationshipSchema = z.enum(WATER_RELATIONSHIP_VALUES as [string, ...string[]]);

export const relationshipTypeSchema = z.enum(RELATIONSHIP_TYPES as [string, ...string[]]);

export const pathCostLegalitySchema = z.enum(PATH_COST_LEGALITIES as [string, ...string[]]);

export const movementCostSchema = z.object({
  resistance: z.number().min(0).max(1000),
  legality: pathCostLegalitySchema,
});

export const customTypedFieldSchema = z.object({
  key: safeIdentifierSchema,
  type: z.enum(['float', 'int', 'bool', 'string']),
  default: z.union([z.string(), z.number(), z.boolean()]),
  description: z.string().max(240).optional(),
});

// ============================================================================
// Tier 1: CWT Variant Schema
// ============================================================================

export const cwtAbilityPresetSchema = z.enum([
  'burst-lunge',
  'stealth-cloak',
  'electric-discharge',
  'sonic-call',
  'regen-pulse',
]);

export const cwtHookPresetFlagsSchema = z.object({
  sizeScale: z.boolean(),
  speedMultiplier: z.boolean(),
  customColor: z.boolean(),
  glowingEyes: z.boolean(),
  extraHealth: z.boolean(),
  customAbility: z.boolean(),
});

export const singlePngSpriteConfigSchema = z.object({
  enabled: z.boolean(),
  atlasPath: z.string().trim().min(1).max(160),
  fallbackElement: z.string().trim().min(1).max(80),
  attachTarget: z.enum(['head', 'spine', 'tail', 'body']),
  spriteCount: z.number().int().min(1).max(8),
  scale: z.number().min(0.1).max(4),
  containerLayer: roomCameraSpriteLayerSchema,
});

export const cwtVariantConfigSchema = z.object({
  baseCreatureType: z.string().trim().min(1).max(64),
  variantName: safeIdentifierSchema,
  spawnTag: safeIdentifierSchema,
  targetRegion: z
    .string()
    .trim()
    .max(8)
    .regex(/^([A-Za-z0-9]{2,4})?$/, 'Region code must be empty or 2-4 alphanumeric characters'),
  spawnChance: z.number().min(0).max(1),
  sizeScale: z.number().min(0.3).max(3.0),
  speedMultiplier: z.number().min(0.3).max(3.0),
  healthMultiplier: z.number().min(0.2).max(10.0),
  enablePropertyHook: z.boolean(),
  watcherRippleCompat: z.boolean(),
  customProperties: z.array(customTypedFieldSchema).max(32),
  hookPresetFlags: cwtHookPresetFlagsSchema,
  customAbilityPreset: cwtAbilityPresetSchema,
  customAbilityCooldownTicks: z.number().int().min(20).max(4800),
  singlePngSprite: singlePngSpriteConfigSchema,
});

// ============================================================================
// Tier 2: Fisobs Creature (Critob) Schema
// ============================================================================

export const attackResistBreakdownSchema = z
  .object({
    blunt: z.number().min(0).max(100).optional(),
    stab: z.number().min(0).max(100).optional(),
    bite: z.number().min(0).max(100).optional(),
    water: z.number().min(0).max(100).optional(),
    explosion: z.number().min(0).max(100).optional(),
    electric: z.number().min(0).max(100).optional(),
  })
  .optional();

export const DEFAULT_CREATURE_COMBAT = {
  enabled: true,
  biteDamage: 1.5,
  biteWindupTicks: 9,
  biteCooldownTicks: 46,
  biteReachBonus: 2,
  biteLethality: 0.68,
  heavyPreyEscapeMass: 2.4,
} as const;

export const creatureCombatSchema = z
  .object({
    enabled: z.boolean().optional(),
    biteDamage: z.number().min(0.1).max(10),
    biteWindupTicks: z.number().int().min(0).max(30),
    biteCooldownTicks: z.number().int().min(8).max(160),
    biteReachBonus: z.number().min(-6).max(28),
    biteLethality: z.number().min(0).max(1),
    heavyPreyEscapeMass: z.number().min(0.4).max(12),
  })
  .optional();

export const creatureFormulaSchema = z.object({
  damageResist: z.number().min(0.05).max(100),
  damageResistBreakdown: attackResistBreakdownSchema,
  stunResist: z.number().min(0.05).max(100),
  stunResistBreakdown: attackResistBreakdownSchema,
  instantDeathDamage: z.number().min(0.1).max(100),
  visualRadius: z.number().min(50).max(4000),
  waterVision: z.number().min(0).max(1),
  throughSurfaceVision: z.number().min(0).max(1),
  meatPoints: z.number().int().min(0).max(30),
  tameDifficulty: z.number().min(0).max(20),
  communityId: communityIdSchema,
  canFly: z.boolean(),
  hasAI: z.boolean(),
  offScreenSpeed: z.number().min(0.05).max(5),
  bodySize: z.number().min(0.1).max(10),
  roamBetweenRoomsChance: z.number().min(0).max(1),
  roamInRoomChance: z.number().min(0).max(1),
  defaultRelationship: z.object({
    type: relationshipTypeSchema,
    intensity: z.number().min(0).max(1),
  }),
});

export const movementResistancesSchema = z.object({
  tiles: z.object({
    Floor: movementCostSchema,
    Wall: movementCostSchema,
    Ceiling: movementCostSchema,
    Climb: movementCostSchema,
    Corridor: movementCostSchema,
    Air: movementCostSchema,
    Solid: movementCostSchema,
    OffScreen: movementCostSchema,
  }),
  connections: z.object({
    Standard: movementCostSchema,
    Slope: movementCostSchema,
    CeilingSlope: movementCostSchema,
    DropToFloor: movementCostSchema,
    DropToClimb: movementCostSchema,
    DropToWater: movementCostSchema,
    ReachOverGap: movementCostSchema,
    ReachUp: movementCostSchema,
    DoubleReachUp: movementCostSchema,
    ReachDown: movementCostSchema,
    OpenDiagonal: movementCostSchema,
    ShortCut: movementCostSchema,
    BetweenRooms: movementCostSchema,
    SkyHighway: movementCostSchema,
    SideHighway: movementCostSchema,
  }),
});

export const creatureRelationshipEntrySchema = z.object({
  target: z.string().trim().min(1).max(64),
  type: relationshipTypeSchema,
  intensity: z.number().min(0).max(1),
});

export const creatureTrackersSchema = z.object({
  PreyTracker: z.object({
    enabled: z.boolean(),
    maxTracked: z.number().int().min(1).max(20),
    forgetTime: z.number().int().min(20).max(4000),
    fringePosStandard: z.number().min(0).max(1),
    giveUpOnUnreachable: z.boolean(),
  }),
  ThreatTracker: z.object({
    enabled: z.boolean(),
    maxTracked: z.number().int().min(1).max(20),
    forgetTime: z.number().int().min(20).max(4000),
    accessibilityConsideration: z.boolean(),
  }),
  NoiseTracker: z.object({
    enabled: z.boolean(),
    maxTracked: z.number().int().min(1).max(20),
    hearingSkill: z.number().min(0.1).max(5),
    ignoreSeenNoises: z.boolean(),
  }),
  FriendTracker: z.object({
    enabled: z.boolean(),
    desiredDistance: z.number().min(20).max(600),
    tamingEnabled: z.boolean(),
  }),
  RainTracker: z.object({
    enabled: z.boolean(),
    shelterSeekUrgency: z.number().min(0).max(1),
  }),
  ItemTracker: z.object({
    enabled: z.boolean(),
    maxTracked: z.number().int().min(1).max(20),
    seeThroughWalls: z.boolean(),
    stopTrackingCarried: z.boolean(),
  }),
  StuckTracker: z.object({
    enabled: z.boolean(),
    minStuckTicks: z.number().int().min(20).max(1200),
    unstuckBurstForce: z.number().min(0.5).max(20),
  }),
});

export const sandboxUnlockSchema = z.object({
  enabled: z.boolean(),
  unlockId: safeIdentifierSchema,
  killScore: z.number().int().min(0).max(100),
  killScoreConfigurable: z.boolean(),
  iconColor: hexColorSchema,
  fallbackIconSprite: z.string().trim().min(1).max(80),
  parentUnlockId: z.string().trim().max(64).nullable(),
  worldSpawnerLine: z.string().max(240),
});

export const critobConfigSchema = z.object({
  critobId: safeIdentifierSchema,
  creatureDisplayName: z.string().trim().min(1).max(80),
  ancestorTemplate: z.string().trim().min(1).max(64),
  preBakedPathingMode: z.enum(['Ancestral', 'Original', 'None']),
  preBakedPathingAncestor: z.string().trim().max(64).optional(),
  worldFileAliases: z.array(z.string().trim().min(1).max(48)).max(16),
  arenaFallback: z.string().trim().max(64).optional(),
  shelterDanger: shelterDangerSchema,
  corpseIsEdible: z.boolean(),
  graspParalyzesPlayer: z.boolean(),
  grabability: grababilitySchema,
  waterRelationship: waterRelationshipSchema,
  loadedPerformanceCost: z.number().min(0).max(200),
  sandboxPerformanceCost: z.object({
    linear: z.number().min(0).max(20),
    exponential: z.number().min(0).max(10),
  }),
  creatureFormula: creatureFormulaSchema,
  combat: creatureCombatSchema,
  movementResistances: movementResistancesSchema,
  relationships: z.object({
    outgoing: z.array(creatureRelationshipEntrySchema).max(64),
    incoming: z.array(creatureRelationshipEntrySchema).max(64),
  }),
  aiConfig: z.object({
    trackers: creatureTrackersSchema,
    patherType: z.enum(PATHER_TYPES as [string, ...string[]]),
    watcherRippleCompat: z.boolean(),
    roomPreparerPathingGuard: z.boolean(),
  }),
  sandboxUnlock: sandboxUnlockSchema,
});

// ============================================================================
// Tier 3: Fisobs Carryable Item (Fisob) Schema
// ============================================================================

export const fisobItemConfigSchema = z.object({
  fisobId: safeIdentifierSchema,
  itemDisplayName: z.string().trim().min(1).max(80),
  itemCategory: z.enum(ITEM_CATEGORIES as [string, ...string[]]),
  mass: z.number().min(0.01).max(20),
  radius: z.number().min(1.5).max(40),
  gravity: z.number().min(0).max(4),
  airFriction: z.number().min(0.5).max(1),
  surfaceFriction: z.number().min(0).max(1),
  waterFriction: z.number().min(0.5).max(1),
  buoyancy: z.number().min(0).max(3),
  bounce: z.number().min(0).max(1),
  collisionLayer: z.number().int().min(0).max(2),
  grabability: grababilitySchema,
  throwable: z.boolean(),
  throwSpeed: z.number().min(1).max(120),
  damage: z.number().min(0).max(50),
  stunBonus: z.number().min(0).max(600),
  lethalWeapon: z.boolean(),
  edible: z.boolean(),
  foodPoints: z.number().int().min(0).max(10),
  bites: z.number().int().min(1).max(12),
  explosive: z.boolean(),
  explosionRadius: z.number().min(20).max(600),
  explosionDamage: z.number().min(0.1).max(30),
  glowing: z.boolean(),
  glowRadius: z.number().min(10).max(600),
  glowColor: hexColorSchema,
  scavCollectScore: z.number().int().min(0).max(20),
  scavWeaponPickupScore: z.number().int().min(0).max(20),
  scavWeaponUseScore: z.number().int().min(0).max(20),
  watcherRippleSaveCompat: z.boolean(),
  beastMasterRealizeFallback: z.boolean(),
  customSaveFields: z.array(customTypedFieldSchema).max(24),
  sandboxUnlock: sandboxUnlockSchema,
});

// ============================================================================
// Anatomy, Palette & Sprites Schema
// ============================================================================

export const bodyChunkNodeSchema = z.object({
  id: z.string().trim().min(1).max(48),
  label: z.string().trim().min(1).max(48),
  x: z.number().min(-400).max(400),
  y: z.number().min(-400).max(400),
  radius: z.number().min(2).max(64),
  mass: z.number().min(0.02).max(50),
  role: z.enum(BODY_CHUNK_ROLES as [string, ...string[]]),
});

export const chunkConnectionEdgeSchema = z.object({
  id: z.string().trim().min(1).max(48),
  fromId: z.string().trim().min(1).max(48),
  toId: z.string().trim().min(1).max(48),
  distance: z.number().min(1).max(400),
  type: z.enum(CHUNK_CONNECTION_TYPES as [string, ...string[]]),
  weightSymmetry: z.number().min(0).max(1),
});

export const creatureAppendageSchema = z.object({
  id: z.string().trim().min(1).max(48),
  type: z.enum(APPENDAGE_TYPES as [string, ...string[]]),
  anchorChunkId: z.string().trim().min(1).max(48),
  segments: z.number().int().min(1).max(16),
  length: z.number().min(4).max(200),
  width: z.number().min(1).max(60),
  angle: z.number().min(-180).max(180),
  symmetrical: z.boolean(),
});

export const creaturePaletteSchema = z.object({
  bodyColor: hexColorSchema,
  accentColor: hexColorSchema,
  eyeColor: hexColorSchema,
  effectColor: hexColorSchema,
  pattern: z.enum(PALETTE_PATTERNS as [string, ...string[]]),
  previewPaletteIndex: z.number().int().min(0).max(64),
});

export const creatureSpritesSchema = z.object({
  sandboxIcon: z.object({
    width: z.number().int().min(8).max(256),
    height: z.number().int().min(8).max(256),
    dataUrl: z.string().max(1_500_000).optional(),
    pixels: z.array(z.string().max(16)).max(4096).optional(),
    fileName: z.string().max(160).optional(),
  }),
  bodyAtlas: z.object({
    enabled: z.boolean(),
    elementName: z.string().trim().min(1).max(160),
    width: z.number().int().min(8).max(1024),
    height: z.number().int().min(8).max(1024),
    dataUrl: z.string().max(4_000_000).optional(),
    fileName: z.string().max(160).optional(),
  }),
});

export const skeletonRigTypeSchema = z.enum([
  'quadruped',
  'skullcrawler',
  'hexapod',
  'serpent',
  'biped',
  'flier',
]);

export const locomotionRigConfigSchema = z.object({
  skeletonRig: skeletonRigTypeSchema,
  rigScale: z.number().min(0.5).max(3.0),
  strideReach: z.number().min(0.4).max(2.5),
  bodyUndulation: z.number().min(0).max(2.5),
  lungePower: z.number().min(0.4).max(2.5),
  climbGrip: z.number().min(0.2).max(2.5),
  jawSnapOnHunt: z.boolean(),
  ppuLock: z.boolean().optional(),
});

const optionalSafePngFileNameSchema = z
  .string()
  .trim()
  .max(120)
  .refine(
    (val) => val === '' || /^[A-Za-z0-9._-]+\.png$/.test(val),
    'Must be a safe PNG filename',
  )
  .optional();

export const modularSpritesConfigSchema = z.object({
  enabled: z.boolean(),
  headClosedFile: optionalSafePngFileNameSchema,
  headOpenFile: optionalSafePngFileNameSchema,
  carapacePlateFile: optionalSafePngFileNameSchema,
  carapacePlateFiles: z.array(z.string().trim().min(1).max(120)).max(8).optional(),
  clawFootFile: optionalSafePngFileNameSchema,
  tailTipFile: optionalSafePngFileNameSchema,
  plateCount: z.number().int().min(0).max(12),
});

export const creatureAnatomySchema = z.object({
  bodyChunks: z.array(bodyChunkNodeSchema).min(1).max(24),
  chunkConnections: z.array(chunkConnectionEdgeSchema).max(48),
  appendages: z.array(creatureAppendageSchema).max(24),
  palette: creaturePaletteSchema,
  sprites: creatureSpritesSchema,
  locomotionRig: locomotionRigConfigSchema.optional(),
  modularSprites: modularSpritesConfigSchema.optional(),
});

// ============================================================================
// Project & Endpoint Schemas
// ============================================================================

export const sfxEventSlotSchema = z.enum([
  'idleVoice',
  'hiss',
  'lunge',
  'bite',
  'step',
  'hurt',
  'death',
]);

export const sfxSourceModeSchema = z.enum(['vanilla', 'custom', 'none']);

export const sfxSynthPresetSchema = z.enum([
  'skullcrawler',
  'reptilian',
  'insectoid',
  'avian',
  'ethereal',
  'heavy-armored',
]);

const optionalSafeAudioFileNameSchema = z
  .string()
  .trim()
  .max(120)
  .refine(
    (val) => val === '' || /^[A-Za-z0-9._-]+\.(wav|ogg)$/i.test(val),
    'Must be a safe .wav or .ogg filename',
  )
  .optional();

export const creatureSfxSlotConfigSchema = z.object({
  mode: sfxSourceModeSchema,
  vanillaSoundId: z.string().trim().min(1).max(96),
  customSoundId: z
    .string()
    .trim()
    .max(80)
    .refine(
      (val) => val === '' || /^[A-Za-z_][A-Za-z0-9_]*$/.test(val),
      'Custom SoundID must be a valid C# identifier',
    )
    .optional(),
  customFileName: optionalSafeAudioFileNameSchema,
  customVariantFiles: z
    .array(
      z
        .string()
        .trim()
        .regex(/^[A-Za-z0-9._-]+\.(wav|ogg)$/i, 'Must be a safe .wav or .ogg filename')
        .max(120),
    )
    .max(8)
    .optional(),
  synthPreset: sfxSynthPresetSchema.optional(),
  volume: z.number().min(0).max(2.0),
  pitch: z.number().min(0.25).max(3.0),
  pitchVariation: z.number().min(0).max(0.5),
  doppler: z.number().min(0).max(2.0),
});

export const creatureSfxConfigSchema = z.object({
  enabled: z.boolean(),
  slots: z.object({
    idleVoice: creatureSfxSlotConfigSchema,
    hiss: creatureSfxSlotConfigSchema,
    lunge: creatureSfxSlotConfigSchema,
    bite: creatureSfxSlotConfigSchema,
    step: creatureSfxSlotConfigSchema,
    hurt: creatureSfxSlotConfigSchema,
    death: creatureSfxSlotConfigSchema,
  }),
});

export const sfxUploadRequestSchema = z.object({
  slot: sfxEventSlotSchema,
  fileName: z
    .string()
    .trim()
    .regex(/^[A-Za-z0-9._-]+\.(wav|ogg)$/i, 'Must be a safe .wav or .ogg filename')
    .max(120),
  dataUrl: z
    .string()
    .regex(
      /^data:audio\/(wav|x-wav|wave|vnd\.wave|ogg|octet-stream);base64,[A-Za-z0-9+/=]+$/i,
      'Must be a valid WAV or OGG base64 data URL',
    )
    .max(8_000_000),
  customSoundId: z
    .string()
    .trim()
    .regex(/^[A-Za-z_][A-Za-z0-9_]*$/, 'Custom SoundID must be a valid C# identifier')
    .max(80)
    .optional(),
});

export const sfxSynthRequestSchema = z.object({
  slot: sfxEventSlotSchema.optional(),
  preset: sfxSynthPresetSchema,
  variants: z.number().int().min(1).max(4).optional(),
  seed: z.number().int().min(0).max(2_147_483_647).optional(),
});

export const creatureProjectSchema = z.object({
  id: z
    .string()
    .trim()
    .min(1)
    .max(80)
    .regex(/^[a-zA-Z0-9._-]+$/, 'Project ID must be filesystem-safe'),
  modId: safeModIdSchema,
  namespace: safeIdentifierSchema,
  name: z.string().trim().min(1).max(80),
  author: z.string().trim().min(1).max(80),
  version: z
    .string()
    .trim()
    .regex(/^\d+\.\d+\.\d+([.-][A-Za-z0-9]+)?$/, 'Version must follow SemVer (e.g. 1.0.0)'),
  description: z.string().max(2000),
  tier: creatureModTierSchema,
  targetGameVersion: z.literal('1.11.8'),
  requirements: z.array(z.string().trim().min(1).max(80)).max(16),
  tags: z.array(z.string().trim().min(1).max(40)).max(16),
  customSourceLock: z.boolean().optional(),
  createdAt: z.string(),
  updatedAt: z.string(),
  cwtVariant: cwtVariantConfigSchema,
  fisobsCreature: critobConfigSchema,
  fisobsItem: fisobItemConfigSchema,
  anatomy: creatureAnatomySchema,
  sfx: creatureSfxConfigSchema.optional(),
});

export const createProjectInputSchema = z.object({
  blueprintId: z.string().trim().max(80).optional(),
  name: z.string().trim().min(1).max(80).optional(),
  modId: safeModIdSchema.optional(),
  author: z.string().trim().min(1).max(80).optional(),
  tier: creatureModTierSchema.optional(),
  description: z.string().max(2000).optional(),
});

export const spriteUploadRequestSchema = z.object({
  target: z.enum(['sandboxIcon', 'bodyAtlas']),
  dataUrl: z
    .string()
    .regex(/^data:image\/png;base64,[A-Za-z0-9+/=]+$/, 'Must be a valid PNG base64 data URL')
    .max(4_000_000),
  fileName: z
    .string()
    .trim()
    .regex(/^[A-Za-z0-9._-]+\.png$/)
    .max(120)
    .optional(),
  width: z.number().int().min(4).max(1024).optional(),
  height: z.number().int().min(4).max(1024).optional(),
  elementName: z.string().trim().min(1).max(160).optional(),
});

export const uatItemStatusSchema = z.enum(['pending', 'pass', 'fail', 'skipped']);

export const uatChecklistItemSchema = z.object({
  id: z.string().trim().min(1).max(64),
  category: z.string().trim().min(1).max(64),
  title: z.string().trim().min(1).max(120),
  description: z.string().max(500),
  status: uatItemStatusSchema,
  notes: z.string().max(1000),
  requiredForTiers: z.array(creatureModTierSchema).optional(),
});

export const uatUpdateSchema = z.object({
  items: z.array(uatChecklistItemSchema).min(1).max(64),
});

// ============================================================================
// Pure Shared Helpers
// ============================================================================

export function sanitizeCSharpIdentifier(raw: string, fallback = 'CustomCreature'): string {
  const cleaned = raw
    .trim()
    .replace(/[^A-Za-z0-9_]+/g, ' ')
    .split(/\s+/)
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join('');

  if (!cleaned) return fallback;
  return /^[0-9]/.test(cleaned) ? `RW${cleaned}` : cleaned;
}

export function sanitizeModId(raw: string, fallback = 'studio.custom_creature'): string {
  const cleaned = raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, '_')
    .replace(/^[._-]+|[._-]+$/g, '');

  if (cleaned.length < 2) return fallback;
  if ((PROTECTED_DEPLOY_MOD_IDS as readonly string[]).includes(cleaned)) {
    return `studio.${cleaned}_custom`;
  }
  return cleaned;
}

export function normalizeRequirementsForTier(
  tier: CreatureModTier,
  existing: string[] = [],
): string[] {
  const filtered = existing.filter((r) => r.trim().length > 0 && r !== 'fisobs');
  if (tier === 'fisobs-creature' || tier === 'fisobs-item') {
    return ['fisobs', ...filtered];
  }
  return filtered;
}

export function instantiateProjectFromBlueprint(
  id: string,
  input: CreateProjectInput = {},
): CreatureProject {
  const blueprint =
    STARTER_BLUEPRINTS.find((bp) => bp.blueprintId === input.blueprintId) ??
    (input.tier ? STARTER_BLUEPRINTS.find((bp) => bp.tier === input.tier) : undefined) ??
    STARTER_BLUEPRINTS[0];

  const base = structuredClone(blueprint.project);
  const now = new Date().toISOString();
  const tier: CreatureModTier = input.tier ?? base.tier;
  const name = input.name?.trim() || base.name;
  const author = input.author?.trim() || base.author;
  const modId = input.modId?.trim() || sanitizeModId(`studio.${name}`);
  const namespace = sanitizeCSharpIdentifier(name, 'CustomCreature') + 'Mod';

  const project: CreatureProject = {
    ...base,
    id,
    name,
    author,
    modId,
    namespace,
    tier,
    description: input.description ?? base.description,
    requirements: normalizeRequirementsForTier(tier, base.requirements),
    createdAt: now,
    updatedAt: now,
  };

  // Sync key IDs if user supplied a fresh custom name
  if (input.name?.trim()) {
    const pascal = sanitizeCSharpIdentifier(input.name, 'CustomCreature');
    project.cwtVariant.variantName = pascal;
    project.cwtVariant.spawnTag = pascal;
    project.fisobsCreature.critobId = pascal;
    project.fisobsCreature.creatureDisplayName = name;
    project.fisobsCreature.worldFileAliases = [pascal.toLowerCase()];
    project.fisobsCreature.sandboxUnlock.unlockId = pascal;
    project.fisobsItem.fisobId = pascal;
    project.fisobsItem.itemDisplayName = name;
    project.fisobsItem.sandboxUnlock.unlockId = pascal;
  }

  return project;
}

export function validateUatItems(items: unknown): UatChecklistItem[] {
  return z.array(uatChecklistItemSchema).parse(items);
}
