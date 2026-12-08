/**
 * Canonical TypeScript contracts for Rain World Creature Studio.
 * Target: Rain World v1.11.8 (Watcher DLC v1.5) + Fisobs v5.1.1.
 *
 * Shared between client (Vite/React) and server (Express/NodeNext).
 */

export type CreatureModTier = 'cwt-variant' | 'fisobs-creature' | 'fisobs-item';

export type TargetGameVersion = '1.11.8';

/** Verified 15 RoomCamera.SpriteLayers in Rain World v1.11.8 (includes Sand & WarpPoint). */
export type RoomCameraSpriteLayer =
  | 'Shadows'
  | 'BackgroundShortcuts'
  | 'Background'
  | 'Midground'
  | 'Items'
  | 'Foreground'
  | 'Sand'
  | 'ForegroundLights'
  | 'Shortcuts'
  | 'Water'
  | 'GrabShaders'
  | 'Bloom'
  | 'WarpPoint'
  | 'HUD'
  | 'HUD2';

/** Verified CreatureCommunities.CommunityID values in Rain World v1.11.8. */
export type CommunityId =
  | 'None'
  | 'All'
  | 'Scavengers'
  | 'Lizards'
  | 'Cicadas'
  | 'GarbageWorms'
  | 'Deer'
  | 'JetFish';

/** Exact 3 values of Fisobs.Creatures.ShelterDanger (no Mimic). */
export type ShelterDanger = 'Safe' | 'Hostile' | 'TooLarge';

/** Player.ObjectGrabability values used by Fisobs.Properties.ItemProperties. */
export type GrababilityType = 'CantGrab' | 'OneHand' | 'TwoHands' | 'BigOneHand' | 'Drag';

/** CreatureTemplate.WaterRelationship values. */
export type WaterRelationshipType = 'AirOnly' | 'AirAndSurface' | 'Amphibious' | 'WaterOnly';

/**
 * Verified CreatureTemplate.Relationship.Type values.
 * Note: Rain World spells AgressiveRival with a single 'g'.
 */
export type RelationshipType =
  | 'Eats'
  | 'Attacks'
  | 'Afraid'
  | 'Ignores'
  | 'PlaysWith'
  | 'Pack'
  | 'Antagonizes'
  | 'DoesntTrack'
  | 'Uncomfortable'
  | 'AgressiveRival'
  | 'StayOutOfWay'
  | 'SocialDependent';

/** Exact PathCost.Legality enum values in Rain World. */
export type PathCostLegality =
  | 'Allowed'
  | 'Unwanted'
  | 'Unallowed'
  | 'IllegalConnection'
  | 'IllegalTile';

export interface MovementCost {
  resistance: number;
  legality: PathCostLegality;
}

/** Exact Fisobs.Creatures.TileResist fields. */
export type TileMovementKey =
  | 'Floor'
  | 'Wall'
  | 'Ceiling'
  | 'Climb'
  | 'Corridor'
  | 'Air'
  | 'Solid'
  | 'OffScreen';

/** Verified Fisobs.Creatures.ConnectionResist / MovementConnection.MovementType keys. */
export type ConnectionMovementKey =
  | 'Standard'
  | 'Slope'
  | 'CeilingSlope'
  | 'DropToFloor'
  | 'DropToClimb'
  | 'DropToWater'
  | 'ReachOverGap'
  | 'ReachUp'
  | 'DoubleReachUp'
  | 'ReachDown'
  | 'OpenDiagonal'
  | 'ShortCut'
  | 'BetweenRooms'
  | 'SkyHighway'
  | 'SideHighway';

export type CustomPropertyType = 'float' | 'int' | 'bool' | 'string';

export interface CustomTypedField {
  key: string;
  type: CustomPropertyType;
  default: string | number | boolean;
  description?: string;
}

// ============================================================================
// Tier 1: Zero-Dependency CWT Creature Variant Config
// ============================================================================

export type CwtAbilityPreset =
  | 'burst-lunge'
  | 'stealth-cloak'
  | 'electric-discharge'
  | 'sonic-call'
  | 'regen-pulse';

export interface CwtHookPresetFlags {
  sizeScale: boolean;
  speedMultiplier: boolean;
  customColor: boolean;
  glowingEyes: boolean;
  extraHealth: boolean;
  customAbility: boolean;
}

/** Kiwi's Creatures single-PNG Futile.atlasManager.LoadImage pattern. */
export interface SinglePngSpriteConfig {
  enabled: boolean;
  atlasPath: string;
  fallbackElement: string;
  attachTarget: 'head' | 'spine' | 'tail' | 'body';
  spriteCount: number;
  scale: number;
  containerLayer: RoomCameraSpriteLayer;
}

export interface CwtVariantConfig {
  baseCreatureType: string;
  variantName: string;
  /** Spawn tag key recognized in world_XX.txt `{Tag:1}` & save unrecognizedSaveStrings. */
  spawnTag: string;
  /** Region code (e.g. 'SU', 'HI') for natural spawn roll; empty string = any region. */
  targetRegion: string;
  /** Natural spawn probability (0..1), rolled deterministically from EntityID.RandomSeed. */
  spawnChance: number;
  sizeScale: number;
  speedMultiplier: number;
  healthMultiplier: number;
  /** Emits a manual MonoMod.RuntimeDetour.Hook example/guard for C# property getters. */
  enablePropertyHook: boolean;
  /** Guards AI interactions with ModManager.Watcher && IsSameRippleLayer checks. */
  watcherRippleCompat: boolean;
  customProperties: CustomTypedField[];
  hookPresetFlags: CwtHookPresetFlags;
  customAbilityPreset: CwtAbilityPreset;
  /** Cooldown in game ticks (40 TPS). */
  customAbilityCooldownTicks: number;
  singlePngSprite: SinglePngSpriteConfig;
}

// ============================================================================
// Tier 2: Fisobs Custom Creature (Critob) Config
// ============================================================================

export interface AttackResistBreakdown {
  blunt?: number;
  stab?: number;
  bite?: number;
  water?: number;
  explosion?: number;
  electric?: number;
}

export interface CreatureCombatConfig {
  /** Master switch: set false for passive/non-attacking creatures (prey, grazers, ambient fliers). */
  enabled?: boolean;
  /** Direct bite damage dealt to creatures (vanilla Pink Lizard ~1.0, Red Lizard ~3.2-4.8). */
  biteDamage: number;
  /** Visible open-jaw wind-up frames at 40 FPS before jaws snap shut (vanilla Lizards ~6-11 ticks; 0 = instant). */
  biteWindupTicks: number;
  /** Recovery frames at 40 FPS between bites (default ~44 ticks = 1.1s). */
  biteCooldownTicks: number;
  /** Extra reach beyond head.rad + prey.rad in pixels (-4..24px; realistic jaw contact ~0..4px). */
  biteReachBonus: number;
  /** Instant-kill probability against Slugcat on bite (0..1; Pink ~0.5, Red = 1.0). */
  biteLethality: number;
  /** Grabbed creatures heavier than this mass can wrestle free after the initial thrash (Red Lizard ~3.1, Slugcat ~0.7). */
  heavyPreyEscapeMass: number;
}

export interface CreatureFormulaConfig {
  damageResist: number;
  damageResistBreakdown?: AttackResistBreakdown;
  stunResist: number;
  stunResistBreakdown?: AttackResistBreakdown;
  instantDeathDamage: number;
  visualRadius: number;
  waterVision: number;
  throughSurfaceVision: number;
  meatPoints: number;
  /** Mapped to custom AI / FriendTracker taming logic (not a raw CreatureTemplate field). */
  tameDifficulty: number;
  communityId: CommunityId;
  canFly: boolean;
  hasAI: boolean;
  offScreenSpeed: number;
  bodySize: number;
  roamBetweenRoomsChance: number;
  roamInRoomChance: number;
  defaultRelationship: {
    type: RelationshipType;
    intensity: number;
  };
}

export interface MovementResistancesConfig {
  tiles: Record<TileMovementKey, MovementCost>;
  connections: Record<ConnectionMovementKey, MovementCost>;
}

export interface CreatureRelationshipEntry {
  target: string;
  type: RelationshipType;
  intensity: number;
}

export interface CreatureRelationshipsConfig {
  outgoing: CreatureRelationshipEntry[];
  incoming: CreatureRelationshipEntry[];
}

export interface CreatureTrackersConfig {
  PreyTracker: {
    enabled: boolean;
    maxTracked: number;
    forgetTime: number;
    fringePosStandard: number;
    giveUpOnUnreachable: boolean;
  };
  ThreatTracker: {
    enabled: boolean;
    maxTracked: number;
    forgetTime: number;
    accessibilityConsideration: boolean;
  };
  NoiseTracker: {
    enabled: boolean;
    maxTracked: number;
    hearingSkill: number;
    ignoreSeenNoises: boolean;
  };
  FriendTracker: {
    enabled: boolean;
    desiredDistance: number;
    tamingEnabled: boolean;
  };
  RainTracker: {
    enabled: boolean;
    shelterSeekUrgency: number;
  };
  ItemTracker: {
    enabled: boolean;
    maxTracked: number;
    seeThroughWalls: boolean;
    stopTrackingCarried: boolean;
  };
  StuckTracker: {
    enabled: boolean;
    minStuckTicks: number;
    unstuckBurstForce: number;
  };
}

/**
 * StandardPather -> StandardPather
 * FlierPather -> CicadaPather (verified zero CicadaAI coupling in v1.11.8)
 * None -> no PathFinder attached
 */
export type PatherType = 'StandardPather' | 'FlierPather' | 'None';

export interface CreatureAIConfig {
  trackers: CreatureTrackersConfig;
  patherType: PatherType;
  watcherRippleCompat: boolean;
  /** Emits guarded IL.RoomPreparer.UpdateThread pathing hook using TryGotoNext. */
  roomPreparerPathingGuard: boolean;
}

export interface SandboxUnlockConfig {
  enabled: boolean;
  unlockId: string;
  killScore: number;
  killScoreConfigurable: boolean;
  iconColor: string;
  fallbackIconSprite: string;
  parentUnlockId: string | null;
  worldSpawnerLine: string;
}

export interface CritobConfig {
  critobId: string;
  creatureDisplayName: string;
  ancestorTemplate: string;
  preBakedPathingMode: 'Ancestral' | 'Original' | 'None';
  preBakedPathingAncestor?: string;
  worldFileAliases: string[];
  arenaFallback?: string;
  shelterDanger: ShelterDanger;
  corpseIsEdible: boolean;
  graspParalyzesPlayer: boolean;
  grabability: GrababilityType;
  waterRelationship: WaterRelationshipType;
  loadedPerformanceCost: number;
  sandboxPerformanceCost: {
    linear: number;
    exponential: number;
  };
  creatureFormula: CreatureFormulaConfig;
  combat?: CreatureCombatConfig;
  movementResistances: MovementResistancesConfig;
  relationships: CreatureRelationshipsConfig;
  aiConfig: CreatureAIConfig;
  sandboxUnlock: SandboxUnlockConfig;
}

// ============================================================================
// Tier 3: Fisobs Custom Carryable Item / Weapon (Fisob) Config
// ============================================================================

export type FisobItemCategory = 'Weapon' | 'Food' | 'Utility' | 'Artifact';

export interface FisobItemConfig {
  fisobId: string;
  itemDisplayName: string;
  itemCategory: FisobItemCategory;
  mass: number;
  radius: number;
  gravity: number;
  airFriction: number;
  surfaceFriction: number;
  waterFriction: number;
  buoyancy: number;
  bounce: number;
  collisionLayer: number;
  grabability: GrababilityType;
  throwable: boolean;
  throwSpeed: number;
  damage: number;
  stunBonus: number;
  lethalWeapon: boolean;
  edible: boolean;
  /** Full food pips (Fisobs ItemProperties.Nourishment uses quarter-pips = foodPoints * 4). */
  foodPoints: number;
  /** Number of bites to consume when edible (e.g. 3). */
  bites: number;
  explosive: boolean;
  explosionRadius: number;
  explosionDamage: number;
  glowing: boolean;
  glowRadius: number;
  glowColor: string;
  scavCollectScore: number;
  scavWeaponPickupScore: number;
  scavWeaponUseScore: number;
  /** Preserves Watcher <oB>{rippleLayer} in AbstractPhysicalObject.ToString(). */
  watcherRippleSaveCompat: boolean;
  /** Hooks On.AbstractPhysicalObject.Realize for external spawners (e.g. BeastMaster). */
  beastMasterRealizeFallback: boolean;
  customSaveFields: CustomTypedField[];
  sandboxUnlock: SandboxUnlockConfig;
}

// ============================================================================
// Visual Anatomy, Palette & Sprite Model (Shared Across All Tiers)
// ============================================================================

export type BodyChunkRole = 'head' | 'torso' | 'tail' | 'limb' | 'core';

export interface BodyChunkNode {
  id: string;
  label: string;
  x: number;
  y: number;
  radius: number;
  mass: number;
  role: BodyChunkRole;
}

export type ChunkConnectionType = 'Normal' | 'Pull' | 'Push';

export interface ChunkConnectionEdge {
  id: string;
  fromId: string;
  toId: string;
  distance: number;
  type: ChunkConnectionType;
  weightSymmetry: number;
}

export type AppendageType =
  | 'tail'
  | 'leg'
  | 'wing'
  | 'tentacle'
  | 'antenna'
  | 'fin'
  | 'horn'
  | 'spike';

export interface CreatureAppendage {
  id: string;
  type: AppendageType;
  anchorChunkId: string;
  segments: number;
  length: number;
  width: number;
  angle: number;
  symmetrical: boolean;
}

export type PalettePattern = 'solid' | 'striped' | 'spotted' | 'gradient' | 'bioluminescent';

export interface CreaturePalette {
  bodyColor: string;
  accentColor: string;
  eyeColor: string;
  effectColor: string;
  pattern: PalettePattern;
  previewPaletteIndex: number;
}

export interface SandboxIconAsset {
  width: number;
  height: number;
  dataUrl?: string;
  /** Optional flat RGBA hex/empty pixel grid (length = width * height) for built-in pixel icon editor. */
  pixels?: string[];
  fileName?: string;
}

export interface BodyAtlasAsset {
  enabled: boolean;
  elementName: string;
  width: number;
  height: number;
  dataUrl?: string;
  fileName?: string;
}

export type SkeletonRigType =
  | 'quadruped'
  | 'skullcrawler'
  | 'hexapod'
  | 'serpent'
  | 'biped'
  | 'flier';

export interface LocomotionRigConfig {
  skeletonRig: SkeletonRigType;
  /** Unified 1:1 scale multiplier (0.5..3.0) applied identically in In-Game Render and C# codegen. */
  rigScale: number;
  strideReach: number;
  bodyUndulation: number;
  lungePower: number;
  climbGrip: number;
  jawSnapOnHunt: boolean;
  /** Enforces strict Rain World 20 px/tile (FSprite.scale = 1.0, artPixelSize = 1.0) PPU consistency. */
  ppuLock?: boolean;
}

export interface ModularSpritesConfig {
  enabled: boolean;
  headClosedFile?: string;
  headOpenFile?: string;
  carapacePlateFile?: string;
  /** Optional pre-baked native 1.0x plate variants (e.g. ChalkjawPlate1..4.png) avoiding fractional mixel scaling. */
  carapacePlateFiles?: string[];
  clawFootFile?: string;
  tailTipFile?: string;
  plateCount: number;
}

export interface CreatureSprites {
  sandboxIcon: SandboxIconAsset;
  bodyAtlas: BodyAtlasAsset;
}

export interface CreatureAnatomy {
  bodyChunks: BodyChunkNode[];
  chunkConnections: ChunkConnectionEdge[];
  appendages: CreatureAppendage[];
  palette: CreaturePalette;
  sprites: CreatureSprites;
  locomotionRig?: LocomotionRigConfig;
  modularSprites?: ModularSpritesConfig;
}

// ============================================================================
// Canonical Project Model
// ============================================================================

export type SourceCodeMode = 'generated' | 'custom-locked';

export interface CreatureProject {
  id: string;
  modId: string;
  namespace: string;
  name: string;
  author: string;
  version: string;
  description: string;
  tier: CreatureModTier;
  targetGameVersion: TargetGameVersion;
  requirements: string[];
  tags: string[];
  /** When true, keeps bespoke workspace-mods/<modId>/ C# files locked against codegen overwrite. */
  customSourceLock?: boolean;
  createdAt: string;
  updatedAt: string;
  cwtVariant: CwtVariantConfig;
  fisobsCreature: CritobConfig;
  fisobsItem: FisobItemConfig;
  anatomy: CreatureAnatomy;
  sfx?: CreatureSfxConfig;
}

export interface ProjectSummary {
  id: string;
  modId: string;
  name: string;
  author: string;
  version: string;
  tier: CreatureModTier;
  updatedAt: string;
  bodyChunkCount: number;
  hasCustomIcon: boolean;
  accentColor: string;
  customSourceLock?: boolean;
}

export interface CreateProjectInput {
  blueprintId?: string;
  name?: string;
  modId?: string;
  author?: string;
  tier?: CreatureModTier;
  description?: string;
}

// ============================================================================
// Codegen, Build, Deploy, Log Inspection, UAT & Env API DTOs
// ============================================================================

export interface CodegenWarning {
  severity: 'info' | 'warning' | 'error';
  code: string;
  message: string;
  file?: string;
}

export interface GeneratedFile {
  path: string;
  language: 'csharp' | 'xml' | 'json' | 'text';
  content: string;
  warnings: CodegenWarning[];
}

export interface GenerateResponse {
  projectId: string;
  tier: CreatureModTier;
  namespace: string;
  files: GeneratedFile[];
  warnings: CodegenWarning[];
  spawnerSnippet: string;
  generatedAt: string;
  sourceMode?: SourceCodeMode;
}

export interface ExportSourceResponse {
  ok: boolean;
  projectId: string;
  sourceDir: string;
  filesWritten: string[];
  warnings: CodegenWarning[];
  sourceMode?: SourceCodeMode;
  skippedOverwrite?: boolean;
}

export interface BuildDiagnostic {
  severity: 'error' | 'warning';
  code: string;
  message: string;
  file?: string;
  line?: number;
  column?: number;
}

export interface BuildResult {
  ok: boolean;
  projectId: string;
  sourceDir: string;
  csprojPath: string;
  outputDllPath: string | null;
  durationMs: number;
  exitCode: number;
  stdout: string;
  stderr: string;
  diagnostics: BuildDiagnostic[];
  builtAt: string;
  sourceMode?: SourceCodeMode;
}

export interface DeployResult {
  ok: boolean;
  projectId: string;
  modId: string;
  deployDir: string;
  copiedFiles: string[];
  warnings: string[];
  deployedAt: string;
}

export interface LogEntry {
  source: 'BepInEx' | 'exceptionLog';
  level: 'error' | 'warning' | 'info';
  message: string;
  lineNumber?: number;
}

export interface LogInspectResult {
  ok: boolean;
  gameDir: string;
  bepinexLogPath: string;
  exceptionLogPath: string;
  bepinexLogExists: boolean;
  exceptionLogExists: boolean;
  hasErrors: boolean;
  summary: string;
  errors: LogEntry[];
  warnings: LogEntry[];
  recentLines: string[];
  inspectedAt: string;
}

export type UatItemStatus = 'pending' | 'pass' | 'fail' | 'skipped';

export interface UatChecklistItem {
  id: string;
  category: string;
  title: string;
  description: string;
  status: UatItemStatus;
  notes: string;
  requiredForTiers?: CreatureModTier[];
}

export interface UatState {
  projectId: string;
  updatedAt: string;
  items: UatChecklistItem[];
}

export interface EnvDllStatus {
  name: string;
  path: string | null;
  exists: boolean;
}

export interface EnvInfo {
  ok: boolean;
  appVersion: string;
  targetGameVersion: TargetGameVersion;
  workspaceRoot: string;
  gameDir: string;
  modsDir: string;
  palettesDir: string;
  paletteCount: number;
  dotnetAvailable: boolean;
  dotnetVersion: string | null;
  fisobsAvailable: boolean;
  fisobsDllPath: string | null;
  dlls: EnvDllStatus[];
  serverPort: number;
  clientPort: number;
}

export interface SpriteUploadRequest {
  target: 'sandboxIcon' | 'bodyAtlas';
  dataUrl: string;
  fileName?: string;
  width?: number;
  height?: number;
  elementName?: string;
}

export interface SpriteUploadResponse {
  ok: boolean;
  target: 'sandboxIcon' | 'bodyAtlas';
  fileName: string;
  url: string;
  width: number;
  height: number;
  byteSize: number;
}

export interface StarterBlueprint {
  blueprintId: string;
  title: string;
  subtitle: string;
  tier: CreatureModTier;
  badge: string;
  project: Omit<CreatureProject, 'id' | 'createdAt' | 'updatedAt'>;
}

// ============================================================================
// Rain World In-Game Render Preview DTOs (Palettes & Rooms)
// ============================================================================

export type RenderAnimationState = 'idle' | 'move' | 'hunt' | 'stunned';

export interface RainWorldPaletteColors {
  sky: string;
  fog: string;
  black: string;
  shortcut: string;
  waterSurface: string;
  waterDeep: string;
  sunlight: string;
  shade: string;
  effectA?: string;
  effectB?: string;
}

export interface RainWorldPaletteInfo {
  index: number;
  name: string;
  regionHint: string;
  fileName: string;
  pngUrl: string;
  colors: RainWorldPaletteColors;
}

export interface PreviewRoomInfo {
  id: string;
  name: string;
  region: string;
  defaultPalette: number;
  defaultDarkness: number;
  width: number;
  height: number;
  pngUrl: string;
  sourcePath?: string;
}

export interface PalettesListResponse {
  palettes: RainWorldPaletteInfo[];
}

export interface PreviewRoomsResponse {
  rooms: PreviewRoomInfo[];
}

// ============================================================================
// Rain World Canonical PPU (20 px/tile) Audit & Normalization DTOs
// ============================================================================

export type SpritePpuStatus = 'ok' | 'warn' | 'mismatch';

export interface SpritePpuAuditItem {
  fileName: string;
  slot: 'sandboxIcon' | 'bodyAtlas' | 'modular' | 'workspace';
  width: number;
  height: number;
  detectedArtPixelSize: number;
  renderScale: number;
  effectivePpu: number;
  targetPpu: number;
  status: SpritePpuStatus;
  reason: string;
  suggestedWidth?: number;
  suggestedHeight?: number;
}

export interface PpuAuditResponse {
  projectId: string;
  targetPpu: number;
  ppuLock: boolean;
  rigScale: number;
  overallStatus: SpritePpuStatus;
  summary: string;
  items: SpritePpuAuditItem[];
  estimatedBodyPx: {
    width: number;
    height: number;
    tilesW: number;
    tilesH: number;
  };
}

export interface NormalizePpuResponse {
  ok: boolean;
  normalizedFiles: string[];
  skippedFiles: string[];
  audit: PpuAuditResponse;
}

// ============================================================================
// Creature SFX Studio Contracts (Vanilla SoundID + Custom WAV/OGG + Synth)
// ============================================================================

export type SfxEventSlot = 'idleVoice' | 'hiss' | 'lunge' | 'bite' | 'step' | 'hurt' | 'death';

export type SfxSourceMode = 'vanilla' | 'custom' | 'none';

export type SfxSynthPreset =
  | 'skullcrawler'
  | 'reptilian'
  | 'insectoid'
  | 'avian'
  | 'ethereal'
  | 'heavy-armored';

export interface CreatureSfxSlotConfig {
  mode: SfxSourceMode;
  vanillaSoundId: string;
  customSoundId?: string;
  customFileName?: string;
  customVariantFiles?: string[];
  synthPreset?: SfxSynthPreset;
  volume: number;
  pitch: number;
  pitchVariation: number;
  doppler: number;
}

export interface CreatureSfxConfig {
  enabled: boolean;
  slots: Record<SfxEventSlot, CreatureSfxSlotConfig>;
}

export interface SfxUploadRequest {
  slot: SfxEventSlot;
  fileName: string;
  dataUrl: string;
  customSoundId?: string;
}

export interface SfxSynthRequest {
  slot?: SfxEventSlot;
  preset: SfxSynthPreset;
  variants?: number;
  seed?: number;
}

export interface SfxSynthResponse {
  ok: boolean;
  generatedFiles: Array<{
    slot: SfxEventSlot;
    fileName: string;
    variantFiles: string[];
    soundId: string;
    durationMs: number;
    sizeBytes: number;
  }>;
  soundsTxtPreview: string;
  project: CreatureProject;
}
