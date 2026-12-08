/**
 * Locked TypeScript Contract for Rain World Arena Studio.
 *
 * Shared across `server/` (Express + Zod), `src/` (React 19 + Canvas + Zustand),
 * and `shared/stamps.ts`. Strictly Arena-scoped — zero Region/World types or routes.
 */

import type {
  AmbientSoundType,
  ArenaDangerType,
  EffectLayerMode,
  GeoTypeId,
  LightSourceColorType,
  MosaicIntensity,
  ObjectTypeId,
  PlantColorMode,
  PlaytestCellValue,
} from './constants.js';

// ============================================================================
// Core Geometry & Room Primitives
// ============================================================================

export type LayerIndex = 1 | 2 | 3;
export type CardinalDirection = 'left' | 'right' | 'up' | 'down';
export type BorderType = 'solid' | 'passable';

export interface Vec2 {
  x: number;
  y: number;
}

export type TileCoord = [number, number];

export interface BufferTiles {
  left: number;
  top: number;
  right: number;
  bot: number;
}

export interface CameraCorner {
  angleDeg: number;
  offset: number;
}

export interface RoomCamera {
  index: number;
  x: number;
  y: number;
  width: number;
  height: number;
  corners: CameraCorner[];
}

export interface WaterConfig {
  hasWater: boolean;
  waterLevel: number;
  isWaterInFront: boolean;
}

export interface LightMapStats {
  width: number;
  height: number;
  sunlitPercent: number;
  shadedPercent: number;
  meanBrightness: number;
}

export interface LightConfig {
  hasSunlight: boolean;
  angleDeg: number;
  distance: number;
  hasLightMapPng: boolean;
  lightmapWidth: number;
  lightmapHeight: number;
  stats: LightMapStats | null;
}

export interface RoomLayerData {
  layer: LayerIndex;
  /** Row-major flat geometry array of length `width * height`. Index = `y * width + x`. */
  geo: GeoTypeId[];
  /** Sparse list of cells with LevelObject IDs: `[x, y, objectIds[]]`. */
  objects: Array<[number, number, ObjectTypeId[]]>;
  /** Sparse list of cells with explicit painted material names: `[x, y, materialName]`. */
  materials: Array<[number, number, string]>;
}

export interface TileHeadPlacement {
  x: number;
  y: number;
  layer: LayerIndex;
  name: string;
  chainEnd: TileCoord | null;
}

export interface TilesSummary {
  totalTileHeads: number;
  uniqueTiles: number;
  topTiles: Array<{ name: string; count: number }>;
  topMaterials: Array<{ name: string; count: number }>;
  tileHeads: TileHeadPlacement[];
}

export interface PropRopeData {
  releaseMode: 'none' | 'left' | 'right';
  thickness: number;
  points: Vec2[];
}

export interface PropFezTreeData {
  trunkPos: Vec2;
  trunkAngleDeg: number;
  leafDensity: number;
  effectColor: number;
}

export interface PropMosaicPlantData {
  effectColor: PlantColorMode;
  colorIntensity: MosaicIntensity;
  hasFlowers: boolean;
  flowerColor: PlantColorMode;
}

export interface RoomProp {
  index: number;
  name: string;
  depthOffset: number;
  renderOrder: number;
  renderTime: 'preEffects' | 'postEffects';
  seed: number;
  variation: number;
  customDepth: number | null;
  customColor: number | null;
  applyColor: boolean;
  quad: [Vec2, Vec2, Vec2, Vec2];
  rope: PropRopeData | null;
  fezTree: PropFezTreeData | null;
  mosaicPlant: PropMosaicPlantData | null;
}

export interface EffectCustomOption {
  name: string;
  kind: 'string' | 'int';
  options: string[];
  value: string | number;
}

export interface RoomEffect {
  index: number;
  name: string;
  type: string;
  layer: EffectLayerMode;
  is3D: boolean;
  plantColor: PlantColorMode;
  affectGradientsAndDecals: boolean;
  requireInBounds: boolean;
  seed: number;
  useLayers: boolean;
  use3D: boolean;
  usePlantColors: boolean;
  useDecalAffect: boolean;
  optionalInBounds: boolean;
  customOptions: EffectCustomOption[];
  paintedCells: number;
  maxVal: number;
  /** Row-major flat intensity matrix (`0..100`) of length `width * height`. Index = `y * width + x`. */
  matrix: number[];
}

export type ShortcutTraceKind =
  | 'Exit'
  | 'Den'
  | 'RegionTransportation'
  | 'WhackAMole'
  | 'InternalShortcut'
  | 'invalid'
  | 'dead_end'
  | 'loop'
  | 'too_long';

export interface ShortcutTrace {
  start: TileCoord;
  valid: boolean;
  reason?: string;
  path: TileCoord[];
  endpoint: TileCoord | null;
  kind: ShortcutTraceKind;
}

export type RoomNodeType =
  | 'Exit'
  | 'Den'
  | 'RegionTransportation'
  | 'SideExit'
  | 'SkyExit'
  | 'SeaExit'
  | 'BatHive'
  | 'GarbageHoles';

export interface RoomNode {
  id: number;
  type: RoomNodeType;
  pos: TileCoord;
  entrancePos?: TileCoord;
}

export interface RoomNodesReport {
  nodes: RoomNode[];
  exits: RoomNode[];
  dens: RoomNode[];
  scavHoles: RoomNode[];
  traces: ShortcutTrace[];
}

export interface ArenaRoomPayload {
  name: string;
  filePath: string;
  width: number;
  height: number;
  bufferTiles: BufferTiles;
  defaultMaterial: string;
  tileSeed: number;
  defaultMedium: boolean;
  borderType: BorderType;
  workLayer: LayerIndex;
  water: WaterConfig;
  light: LightConfig;
  cameras: RoomCamera[];
  layers: RoomLayerData[];
  nodes: RoomNodesReport;
  tilesSummary: TilesSummary;
  props: RoomProp[];
  effects: RoomEffect[];
}

// ============================================================================
// Arena Patch Operations (POST /api/room/patch)
// ============================================================================

export interface SetCellOp {
  op: 'set_cell';
  x: number;
  y: number;
  layer?: LayerIndex;
  geo?: GeoTypeId | string | null;
  addObjects?: Array<ObjectTypeId | string>;
  removeObjects?: Array<ObjectTypeId | string>;
  setObjects?: Array<ObjectTypeId | string>;
  material?: string | null;
  ignoreOutOfBounds?: boolean;
}

export interface FillRectOp {
  op: 'fill_rect';
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  layer?: LayerIndex;
  layers?: LayerIndex[];
  geo?: GeoTypeId | string | null;
  addObjects?: Array<ObjectTypeId | string>;
  removeObjects?: Array<ObjectTypeId | string>;
  material?: string | null;
  hollow?: boolean;
}

export interface CarveRectOp {
  op: 'carve_rect';
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  layers?: LayerIndex[];
}

export interface FloodFillOp {
  op: 'flood_fill';
  x: number;
  y: number;
  layer?: LayerIndex;
  geo?: GeoTypeId | string;
  material?: string | null;
  maxCells?: number;
}

export interface PasteCellEntry {
  x: number;
  y: number;
  layer?: LayerIndex;
  geo?: GeoTypeId;
  objects?: ObjectTypeId[];
  material?: string | null;
}

export interface PasteCellsOp {
  op: 'paste_cells';
  cells: PasteCellEntry[];
  replaceObjects?: boolean;
  ignoreOutOfBounds?: boolean;
}

export interface SetBeamOp {
  op: 'set_beam';
  layer?: LayerIndex;
  x?: number;
  y?: number;
  x1?: number;
  y1?: number;
  x2?: number;
  y2?: number;
  direction?: 'v' | 'h' | 'both' | 'cross' | 'clear' | 'none';
  remove?: boolean;
}

export interface AddBeamOp {
  op: 'add_beam';
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  layer?: LayerIndex;
}

export interface BuildShortcutOp {
  op: 'build_shortcut';
  entranceX: number;
  entranceY: number;
  openSide?: CardinalDirection;
  endpointType?: 'entrance' | 'creature_den' | 'scavenger_hole' | 'whack_a_mole_hole' | 'shortcut_entrance';
  length?: number;
  pathPoints?: TileCoord[] | null;
  openWithPlatform?: boolean;
}

export interface AutoRouteShortcutOp {
  op: 'auto_route_shortcut';
  startX: number;
  startY: number;
  endX: number;
  endY: number;
  endpointType?: 'entrance' | 'creature_den' | 'scavenger_hole' | 'whack_a_mole_hole' | 'shortcut_entrance';
  openSideStart?: CardinalDirection;
  openSideEnd?: CardinalDirection;
  ensureCollars?: boolean;
}

export interface PlaceTileOp {
  op: 'place_tile';
  tileName: string;
  x: number;
  y: number;
  layer?: LayerIndex;
  mode?: 'normal' | 'force' | 'geometry';
  chainEnd?: TileCoord | null;
}

export interface RemoveTileOp {
  op: 'remove_tile';
  x: number;
  y: number;
  layer?: LayerIndex;
  removeGeometry?: boolean;
}

export interface PaintMaterialCellsOp {
  op: 'paint_material_cells';
  layer?: LayerIndex;
  material: string | null;
  cells: TileCoord[];
}

export interface AddPropOp {
  op: 'add_prop';
  name: string;
  x?: number;
  y?: number;
  width?: number;
  height?: number;
  rotationDeg?: number;
  quad?: [Vec2, Vec2, Vec2, Vec2] | [TileCoord, TileCoord, TileCoord, TileCoord];
  depthOffset?: number;
  renderOrder?: number;
  seed?: number;
  renderTime?: 'preEffects' | 'postEffects';
  customDepth?: number | null;
  customColor?: number | null;
  variation?: number;
  applyColor?: boolean;
  rope?: PropRopeData | null;
  fezTree?: PropFezTreeData | null;
  mosaicPlant?: PropMosaicPlantData | null;
}

export interface UpdatePropOp {
  op: 'update_prop';
  index: number;
  quad?: [Vec2, Vec2, Vec2, Vec2];
  depthOffset?: number;
  renderOrder?: number;
  seed?: number;
  renderTime?: 'preEffects' | 'postEffects';
  customDepth?: number | null;
  customColor?: number | null;
  variation?: number;
  applyColor?: boolean;
  rope?: PropRopeData | null;
  fezTree?: PropFezTreeData | null;
  mosaicPlant?: PropMosaicPlantData | null;
}

export interface RemovePropOp {
  op: 'remove_prop';
  index: number;
}

export interface AddHangingRopeOp {
  op: 'add_hanging_rope';
  propName?: string;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  sag?: number;
  depthOffset?: number;
  thickness?: number;
  releaseMode?: 'none' | 'left' | 'right';
  renderTime?: 'preEffects' | 'postEffects';
}

export interface AddEffectOp {
  op: 'add_effect';
  name: string;
  fillValue?: number | null;
  layer?: EffectLayerMode | null;
  is3D?: boolean;
  plantColor?: PlantColorMode | null;
  affectGradientsAndDecals?: boolean | null;
  requireInBounds?: boolean;
  seed?: number;
  customOptions?: Record<string, string | number> | null;
}

export interface UpdateEffectOp {
  op: 'update_effect';
  effectIndex: number;
  layer?: EffectLayerMode;
  is3D?: boolean;
  plantColor?: PlantColorMode;
  affectGradientsAndDecals?: boolean;
  requireInBounds?: boolean;
  seed?: number;
  customOptions?: Record<string, string | number>;
}

export interface PaintEffectCellsOp {
  op: 'paint_effect_cells';
  effectIndex: number;
  /** `[x, y, intensity0to100]` tuples */
  cells: Array<[number, number, number]>;
}

export interface PaintEffectRectOp {
  op: 'paint_effect_rect';
  effectIndex: number;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  value: number;
}

export interface RemoveEffectOp {
  op: 'remove_effect';
  index: number;
}

export interface AddCameraOp {
  op: 'add_camera';
  x: number;
  y: number;
  corners?: CameraCorner[] | null;
}

export interface MoveCameraOp {
  op: 'move_camera';
  index: number;
  x: number;
  y: number;
}

export interface UpdateCameraOp {
  op: 'update_camera';
  index: number;
  x?: number;
  y?: number;
  corners?: CameraCorner[];
}

export interface RemoveCameraOp {
  op: 'remove_camera';
  index: number;
}

export interface AutoTileCamerasOp {
  op: 'auto_tile_cameras';
  overlapX?: number;
  overlapY?: number;
}

export interface SetWaterOp {
  op: 'set_water';
  hasWater?: boolean;
  waterLevel?: number;
  isWaterInFront?: boolean;
}

export interface SetLightOp {
  op: 'set_light';
  hasSunlight?: boolean;
  lightAngle?: number;
  lightDistance?: number;
}

export interface SetPropertiesOp {
  op: 'set_properties';
  defaultMaterial?: string;
  tileSeed?: number;
  defaultMedium?: boolean;
  borderType?: BorderType;
  bufferTiles?: Partial<BufferTiles>;
}

export interface ResizeRoomOp {
  op: 'resize';
  width: number;
  height: number;
  /** -1 = left/top, 0 = center, 1 = right/bottom */
  anchorX?: -1 | 0 | 1;
  anchorY?: -1 | 0 | 1;
}

export interface PaintLightmapCircleOp {
  op: 'paint_lightmap_circle';
  x: number;
  y: number;
  radius?: number;
  feather?: number;
  opacity?: number;
  mode?: 'light' | 'shadow';
  value?: number;
}

export type LightMapOp =
  | { op: 'fill'; mode?: 'light' | 'shadow'; value?: number }
  | {
      op: 'rect';
      x1: number;
      y1: number;
      x2: number;
      y2: number;
      mode?: 'light' | 'shadow';
      value?: number;
      feather?: number;
      opacity?: number;
      compensateCastOffset?: boolean;
    }
  | {
      op: 'ellipse';
      cx: number;
      cy: number;
      rx: number;
      ry: number;
      mode?: 'light' | 'shadow';
      value?: number;
      feather?: number;
      opacity?: number;
      compensateCastOffset?: boolean;
    }
  | {
      op: 'sun_shaft';
      x: number;
      y: number;
      width?: number;
      length?: number;
      angleDeg?: number;
      spread?: number;
      feather?: number;
      mode?: 'light' | 'shadow';
      value?: number;
      opacity?: number;
      compensateCastOffset?: boolean;
    }
  | {
      op: 'overhang_shadow';
      layers?: LayerIndex[];
      angleDeg?: number;
      distanceTiles?: number;
      opacity?: number;
      includeSolidSelf?: boolean;
    }
  | {
      op: 'dapple';
      x1?: number;
      y1?: number;
      x2?: number;
      y2?: number;
      count?: number;
      minRadius?: number;
      maxRadius?: number;
      feather?: number;
      mode?: 'light' | 'shadow';
      value?: number;
      opacity?: number;
      seed?: number;
      compensateCastOffset?: boolean;
    }
  | { op: 'blur'; radiusPx?: number; passes?: number };

export interface LightMapBatchOp {
  op: 'lightmap';
  operations: LightMapOp[];
}

export type ArenaStampId =
  | 'framed_room_entrance'
  | 'creature_den_pipe'
  | 'shortcut_entrance_collar'
  | 'blast_door_gate_arch'
  | 'organic_rock_pillar'
  | 'ruined_girder_bridge';

export interface ApplyStampOp {
  op: 'apply_stamp';
  stampId: ArenaStampId;
  x: number;
  y: number;
  facing?: CardinalDirection;
  flipX?: boolean;
  flipY?: boolean;
  layer?: LayerIndex;
  material?: string | null;
  pipeLength?: number;
}

export interface OrganicTerrainOp {
  op: 'organic_terrain';
  edge?: 'bottom' | 'top' | 'left' | 'right';
  x1?: number;
  y1?: number;
  x2?: number;
  y2?: number;
  minThickness?: number;
  maxThickness?: number;
  roughness?: number;
  layers?: LayerIndex[];
  material?: string | null;
  autoSlopes?: boolean;
  seed?: number;
}

export interface CarveArchOp {
  op: 'carve_arch';
  cx: number;
  cy: number;
  radiusX: number;
  radiusY: number;
  style?: 'round' | 'pointed' | 'vault';
  layers?: LayerIndex[];
  autoSlopes?: boolean;
}

export interface BuildPillarOp {
  op: 'build_pillar';
  x: number;
  yTop: number;
  yBottom: number;
  width?: number;
  layers?: LayerIndex[];
  material?: string | null;
  broken?: boolean;
  seed?: number;
}

export interface ErodeEdgesOp {
  op: 'erode_edges';
  x1?: number;
  y1?: number;
  x2?: number;
  y2?: number;
  layers?: LayerIndex[];
  strength?: number;
  autoSlopes?: boolean;
  seed?: number;
}

export interface BackdropFramingOp {
  op: 'backdrop_framing';
  style?: 'arches' | 'ribs' | 'piers' | 'skyline';
  layer?: LayerIndex;
  material?: string | null;
  spacing?: number;
  seed?: number;
}

export interface AutoDressEdgesOp {
  op: 'auto_dress_edges';
  effects?: string[];
  secondaryMaterial?: string | null;
  layers?: LayerIndex[];
  seed?: number;
}

export interface ScatterPropsOp {
  op: 'scatter_props';
  props: string[];
  x1?: number;
  y1?: number;
  x2?: number;
  y2?: number;
  count?: number;
  minDepth?: number;
  maxDepth?: number;
  minScale?: number;
  maxScale?: number;
  rotationRangeDeg?: number;
  anchor?: 'any' | 'floor' | 'ceiling' | 'solid' | 'air';
  sourceLayer?: LayerIndex;
  renderTime?: 'preEffects' | 'postEffects';
  seed?: number;
}

export interface RestoreRoomStateOp {
  op: 'restore_room_state';
  room: Pick<
    ArenaRoomPayload,
    | 'width'
    | 'height'
    | 'bufferTiles'
    | 'defaultMaterial'
    | 'tileSeed'
    | 'defaultMedium'
    | 'water'
    | 'cameras'
    | 'layers'
    | 'props'
    | 'effects'
  > & {
    light?: { hasSunlight: boolean; angleDeg: number; distance: number };
    tileHeads?: TileHeadPlacement[];
  };
}

export type ArenaPatchOp =
  | SetCellOp
  | FillRectOp
  | CarveRectOp
  | FloodFillOp
  | PasteCellsOp
  | SetBeamOp
  | AddBeamOp
  | BuildShortcutOp
  | AutoRouteShortcutOp
  | PlaceTileOp
  | RemoveTileOp
  | PaintMaterialCellsOp
  | AddPropOp
  | UpdatePropOp
  | RemovePropOp
  | AddHangingRopeOp
  | AddEffectOp
  | UpdateEffectOp
  | PaintEffectCellsOp
  | PaintEffectRectOp
  | RemoveEffectOp
  | AddCameraOp
  | MoveCameraOp
  | UpdateCameraOp
  | RemoveCameraOp
  | AutoTileCamerasOp
  | SetWaterOp
  | SetLightOp
  | SetPropertiesOp
  | ResizeRoomOp
  | PaintLightmapCircleOp
  | LightMapBatchOp
  | ApplyStampOp
  | OrganicTerrainOp
  | CarveArchOp
  | BuildPillarOp
  | ErodeEdgesOp
  | BackdropFramingOp
  | AutoDressEdgesOp
  | ScatterPropsOp
  | RestoreRoomStateOp;

export interface ArenaPatchRequest {
  ops: ArenaPatchOp[];
  createBackupSnapshot?: boolean;
  forceSnapshot?: boolean;
  snapshotLabel?: string;
  skipPlaytest?: boolean;
}

export interface SaveLevelResult {
  filePath: string;
  lightMapPath?: string | null;
  bytes?: number;
}

export interface ArenaPatchResponse {
  ok: true;
  appliedCount: number;
  results: Array<Record<string, unknown>>;
  saved: SaveLevelResult;
  lightmapModified: boolean;
  lightmapVersion: number;
  snapshotCreated: boolean;
  snapshot: SnapshotEntry | null;
  room: ArenaRoomPayload;
  lint: LintResult;
  playtest: PlaytestResult | null;
  snapshots: SnapshotEntry[];
}

// ============================================================================
// Arena Gameplay & Settings Studio (`*_settings.txt` & `*_arena.txt`)
// ============================================================================

export interface FadePaletteConfig {
  palette: number;
  /** One global fade weight or per-camera fade weights (0..1). */
  strengths: number[];
}

export interface RoomVisualEffect {
  type: string;
  amount: number;
  panelX: number;
  panelY: number;
}

export interface ArenaPlacedObject {
  id: string;
  type: string;
  /** Rain World pixel X (origin bottom-left of playable area). */
  x: number;
  /** Rain World pixel Y (origin bottom-left of playable area). */
  y: number;
  /** Raw `~`-delimited payload after `Type><X><Y><` for lossless round-trip serialization. */
  rawData: string;
  multiplayerItem?: {
    itemType: string;
    handleX: number;
    handleY: number;
    chance: number;
  };
  lightSource?: {
    alpha: number;
    colorType: LightSourceColorType | string;
    radius: number;
    fadeWithSun: number;
    handleX: number;
    handleY: number;
    flat: number;
    underwater: number;
    blinkType: string;
    blinkRate: number;
    blinkOffset: number;
  };
  lightBeam?: {
    quadOffsets: [Vec2, Vec2, Vec2];
    handleX: number;
    handleY: number;
    alpha: number;
    sun: number;
    color: number;
    fade: number;
    blinkType: string;
    blinkRate: number;
    blinkOffset: number;
  };
  spotLight?: {
    radius: number;
    alpha: number;
    colorType: string;
    handleX: number;
    handleY: number;
  };
  insectGroup?: {
    handleX: number;
    handleY: number;
    subX: number;
    subY: number;
    insectType: string;
    density: number;
  };
  food?: {
    handleX: number;
    handleY: number;
    minCount: number;
    maxCount: number;
  };
  customDecal?: {
    imageName: string;
    alpha: number;
  };
}

export interface ArenaAmbientSound {
  id: string;
  kind: AmbientSoundType;
  sample: string;
  x: number;
  y: number;
  volume: number;
  pitch: number;
  spotX?: number;
  spotY?: number;
  handleX?: number;
  handleY?: number;
  direction?: number;
  taper?: number;
  raw?: string;
}

export interface RoomSettingsData {
  template: string;
  dangerType: ArenaDangerType | string;
  palette: number;
  fadePalette: FadePaletteConfig | null;
  effectColorA: number;
  effectColorB: number;
  rainIntensity: number | null;
  rumbleIntensity: number | null;
  ceilingDrips: number | null;
  waveSpeed: number | null;
  waveLength: number | null;
  waveAmplitude: number | null;
  secondWaveLength: number | null;
  secondWaveAmplitude: number | null;
  clouds: number | null;
  grime: number | null;
  randomItemDensity: number | null;
  randomItemSpearChance: number | null;
  bkgDroneVolume: number | null;
  waterReflectionAlpha: number | null;
  effects: RoomVisualEffect[];
  placedObjects: ArenaPlacedObject[];
  ambientSounds: ArenaAmbientSound[];
  /** Preserved unrecognized lines so custom/modded keys are never lost. */
  extraLines: string[];
}

export interface ArenaDenGroup {
  name: string;
  dens: number[];
}

export interface ArenaCreatureGroup {
  name: string;
  chance?: number;
  symbol?: string;
}

export interface ArenaCreatureSpawn {
  id: string;
  creature: string;
  /** Comma-separated den indices (e.g. `"4,5"`), a DenGroup name (e.g. `"ALLDENS"`), or `"-1"` (off-screen/sky). */
  dens: string;
  chance: number;
  /** Single count (`"1"`) or range (`"1-2"`). */
  amount: string;
  group: string | null;
  rare: boolean;
  symbol: string | null;
}

export interface ArenaSpawnsData {
  goalAmount: number | null;
  denGroups: ArenaDenGroup[];
  creatureGroups: ArenaCreatureGroup[];
  creatures: ArenaCreatureSpawn[];
  extraLines: string[];
}

export interface ArenaSettingsPayload {
  arenaName: string;
  settingsPath: string | null;
  arenaPath: string | null;
  settingsExists: boolean;
  arenaExists: boolean;
  settings: RoomSettingsData;
  arena: ArenaSpawnsData;
  rawSettings: string;
  rawArena: string;
}

export interface ArenaSettingsUpdateRequest {
  settings?: RoomSettingsData;
  arena?: ArenaSpawnsData;
  /** Optional raw text override when editing in raw code view. */
  rawSettings?: string;
  rawArena?: string;
}

export interface ArenaSettingsResponse {
  ok: true;
  data: ArenaSettingsPayload;
}

export interface SavePaletteToSettingsRequest {
  palette: number;
  fadePalette?: number | null;
  fadeStrength?: number;
  effectColorA?: number;
  effectColorB?: number;
}

// ============================================================================
// Catalog (Materials, Tiles, Props, Effects)
// ============================================================================

export interface CatalogMaterial {
  kind: 'material';
  id: number;
  name: string;
  category: string;
  color: [number, number, number];
  custom?: boolean;
}

export interface MaterialCategory {
  name: string;
  index: number;
  count: number;
}

export interface CatalogTile {
  kind: 'tile';
  name: string;
  category: string;
  type: string;
  width: number;
  height: number;
  centerX: number;
  centerY: number;
  bfTiles: number;
  hasSecondLayer: boolean;
  layerDepth: number;
  specs: number[];
  specs2: number[] | null;
  /** 2D `[tx][ty]` geometry requirement matrix for live canvas footprint preview. */
  requirements: number[][];
  requirements2: number[][];
  canBeProp: boolean;
  tags: string[];
}

export interface TileCategory {
  name: string;
  index: number;
  color: [number, number, number];
  source: string;
  count: number;
}

export interface CatalogProp {
  kind: 'prop';
  name: string;
  category: string;
  type: string;
  width: number;
  height: number;
  depth: number;
  variationCount: number;
  tileAsProp: boolean;
  customColorAvailable: boolean;
  customDepthAvailable: boolean;
  tags: string[];
  rope?: {
    segmentLength: number;
    segRad: number;
    previewColor: [number, number, number];
  } | null;
}

export interface PropCategory {
  name: string;
  index: number;
  isTileCategory: boolean;
  source: string;
  count: number;
}

export interface CatalogEffect {
  kind: 'effect';
  name: string;
  group: string;
  type: string;
  crossScreen: boolean;
  binary: boolean;
  single: boolean;
  useLayers: boolean;
  defaultLayer: EffectLayerMode;
  use3D: boolean;
  usePlantColors: boolean;
  defaultPlantColor: PlantColorMode;
  useDecalAffect: boolean;
  optionalInBounds: boolean;
  options: string[];
  deprecated: boolean;
}

export interface EffectGroup {
  name: string;
  index: number;
  count: number;
}

export interface CatalogPayload {
  summary: {
    rainedDir: string | null;
    dataDir: string | null;
    drizzleCastDir: string | null;
    hasExternalDataDir: boolean;
    counts: {
      materials: number;
      materialCategories: number;
      tiles: number;
      tileCategories: number;
      props: number;
      propCategories: number;
      effects: number;
      effectGroups: number;
    };
    errors: string[];
  };
  categories: {
    materials: MaterialCategory[];
    tiles: TileCategory[];
    props: PropCategory[];
    effects: EffectGroup[];
  };
}

export type CatalogSearchItem =
  | CatalogMaterial
  | CatalogTile
  | CatalogProp
  | CatalogEffect;

export interface CatalogSearchResponse {
  ok: true;
  total: number;
  offset: number;
  limit: number;
  items: CatalogSearchItem[];
}

// ============================================================================
// Palettes, Screens, Drizzle Render & Panorama Stitcher
// ============================================================================

export interface EffectColorKeyEntry {
  index: number;
  name: string;
}

export interface PaletteIndexPayload {
  indices: number[];
  effectColors: EffectColorKeyEntry[];
  hasEffectColorsPng: boolean;
}

export interface PaletteSwatches {
  sky: [number, number, number, number];
  fog: [number, number, number, number];
  l1Lit: [number, number, number, number];
  l1Neutral: [number, number, number, number];
  l1Shade: [number, number, number, number];
  l2Lit: [number, number, number, number];
  l3Lit: [number, number, number, number];
}

export interface PaletteDataResponse {
  ok: true;
  id: number | string;
  fileName: string;
  width: number;
  height: number;
  channels: 4;
  /** `[y][x] => [r, g, b, a]` */
  rows: Array<Array<[number, number, number, number]>>;
  swatches: PaletteSwatches | null;
}

export interface RenderedScreenInfo {
  file: string;
  width: number;
  height: number;
  bytes: number;
  screenIndex: number | null;
  isDrizzleScreen: boolean;
  isPreview: boolean;
  isThumb: boolean;
}

export type RenderPhase =
  | 'idle'
  | 'initializing'
  | 'preparing'
  | 'cameras'
  | 'saving'
  | 'copying'
  | 'done'
  | 'error';

export interface RenderStatus {
  state: 'idle' | 'rendering' | 'done' | 'error';
  phase?: RenderPhase;
  percent?: number;
  currentCamera?: number;
  completedCameras?: number;
  totalCameras?: number;
  etaMs?: number | null;
  message?: string | null;
  lastLogLine?: string | null;
  startedAt: string | null;
  finishedAt: string | null;
  elapsedMs: number | null;
  levelName: string | null;
  outputTxt: string | null;
  outputPngs: string[];
  error: string | null;
}

export interface RenderRequest {
  threads?: number;
  timeoutMs?: number;
}

export interface RenderResponse {
  ok: true;
  elapsedMs: number;
  levelName: string;
  outputTxt: string | null;
  outputPngs: string[];
  screens: RenderedScreenInfo[];
  status: RenderStatus;
}

export interface PanoramaRequest {
  /** If true, also composites the stitched panorama with Rain World palette LUT. */
  applyPalette?: boolean;
  palette?: number;
  fadePalette?: number | null;
  fadeStrength?: number;
  effectColorA?: number;
  effectColorB?: number;
  darkness?: number;
}

export interface PanoramaResponse {
  ok: true;
  rawFile: string;
  previewFile: string | null;
  width: number;
  height: number;
  screenCount: number;
  screens: RenderedScreenInfo[];
}

// ============================================================================
// QA: Lint, Playtest, Snapshots, Diff & Feedback Pins
// ============================================================================

export interface LintIssue {
  severity: 'error' | 'warning' | 'info';
  code: string;
  message: string;
  location?: {
    x?: number;
    y?: number;
    layer?: LayerIndex;
    camera?: number;
    prop?: number;
    effect?: number;
  };
}

export interface LintResult {
  valid: boolean;
  errorCount: number;
  warningCount: number;
  issues: LintIssue[];
  nodes: {
    exitCount: number;
    denCount: number;
    scavengerHoleCount: number;
    totalNodes: number;
  };
}

export interface PlaytestIssue {
  severity: 'error' | 'warning' | 'info';
  code: string;
  x: number;
  y: number;
  message: string;
  fixHint?: string;
  meta?: Record<string, unknown>;
}

export interface PlaytestEntranceReport {
  id: number;
  kind: string;
  entrancePos: TileCoord;
  mouthPos: TileCoord;
  endpoint: TileCoord;
  reachableFromOthers: boolean;
  canReachAllExits: boolean;
}

export interface PlaytestReachabilityPair {
  from: number;
  to: number;
  reachable: boolean;
}

export interface PlaytestStats {
  width: number;
  height: number;
  playableCells: number;
  standableCells: number;
  reachableCells: number;
  unreachableStandableCells: number;
  softlockCells: number;
  reachabilityPercent: number;
  entranceCount: number;
  reachableEntranceCount: number;
  internalShortcutCount: number;
  usedFallbackSeed: boolean;
  fallbackSeedCoord: TileCoord | null;
  errorCount: number;
  warningCount: number;
  infoCount: number;
}

export interface PlaytestResult {
  available: boolean;
  score: number | null;
  grade?: 'A' | 'B' | 'C' | 'D' | 'F';
  summary: string;
  stats: PlaytestStats | null;
  entrances: PlaytestEntranceReport[] | null;
  reachabilityPairs: PlaytestReachabilityPair[] | null;
  issues: PlaytestIssue[];
  /** Row-major flat grid (`width * height`) encoded with PLAYTEST_CELL values (0..3). */
  grid: PlaytestCellValue[] | null;
}

export interface SnapshotEntry {
  id: string;
  label: string;
  slug?: string;
  notes?: string;
  sourcePath: string;
  fileName: string;
  lightmapFileName?: string | null;
  hasLightmap?: boolean;
  snapshotDir?: string;
  snapshotFilePath?: string | null;
  createdAt: string;
  sha256?: string;
  fileSize?: number;
  dimensions?: { width: number; height: number } | null;
  exists?: boolean;
}

export interface CreateSnapshotRequest {
  label?: string;
  notes?: string;
}

export interface DiffBoundingBox {
  layer: LayerIndex;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  count: number;
}

export interface DiffCellSample {
  layer: LayerIndex;
  x: number;
  y: number;
  geo?: { before: string; after: string };
  objectsAdded?: string[];
  objectsRemoved?: string[];
  material?: { before: string | null; after: string | null };
}

export interface DiffResult {
  beforePath: string;
  afterPath: string;
  identical: boolean;
  dimensionsChanged: boolean;
  dimensions: {
    before: { width: number; height: number };
    after: { width: number; height: number };
  };
  envChanges: Record<string, unknown>;
  cameraChanges: {
    changedCount: number;
    added: unknown[];
    removed: unknown[];
    moved: unknown[];
  };
  geometryChanges: {
    totalChangedCells: number;
    layers: Array<{
      layer: LayerIndex;
      changedCount: number;
      geoChangedCount: number;
      objectChangedCount: number;
      materialChangedCount: number;
      boundingBoxes: DiffBoundingBox[];
    }>;
    boundingBoxes: DiffBoundingBox[];
    samples: DiffCellSample[];
  };
  tileChanges: {
    addedCount: number;
    removedCount: number;
    movedCount: number;
  };
  propChanges: {
    addedCount: number;
    removedCount: number;
    movedCount: number;
  };
  effectChanges: {
    addedCount: number;
    removedCount: number;
    modifiedCount: number;
  };
  lightmapChanges: {
    changed: boolean;
    changedPixels?: number;
    changedPercent?: number;
    brightenedPixels?: number;
    darkenedPixels?: number;
    tileBounds?: { x1: number; y1: number; x2: number; y2: number } | null;
  };
  summary: string[];
}

export interface DiffRequest {
  /** Snapshot ID to compare against (defaults to newest snapshot). */
  beforeSnapshotId?: string;
  /** Optional second snapshot ID; if omitted, diffs against the current room on disk. */
  afterSnapshotId?: string;
}

export interface FeedbackPin {
  id: string;
  x: number;
  y: number;
  layer: LayerIndex;
  category: string;
  text: string;
  status: 'open' | 'resolved';
  createdAt: string;
  updatedAt?: string;
  resolvedAt?: string;
  resolutionNote?: string;
  author: string;
}

export interface FeedbackPinActionRequest {
  action: 'add' | 'update' | 'resolve' | 'reopen' | 'delete' | 'clear_resolved';
  id?: string;
  x?: number;
  y?: number;
  layer?: LayerIndex;
  category?: string;
  text?: string;
  status?: 'open' | 'resolved';
  resolutionNote?: string;
  author?: string;
}

// ============================================================================
// Deploy, Rain World Logs, UAT Checklist & Live Rained GUI Bridge
// ============================================================================

export interface DeployRequest {
  /** Package mod assets & thumbnails without copying to Rain World if false. */
  deploy?: boolean;
  /** Mod folder ID under Rain World/RainWorld_Data/StreamingAssets/mods/<modId>/ */
  deployFolderName?: string;
  arenaName?: string;
  generateThumbnail?: boolean;
  keepExistingThumbnail?: boolean;
  /** Optional palette override for thumbnail generation (otherwise reads *_settings.txt). */
  palette?: number | null;
  fadePalette?: number | null;
  fadeStrength?: number;
  effectColorA?: number;
  effectColorB?: number;
  /** Optional modinfo.json metadata updates written before packaging. */
  modInfo?: {
    id?: string;
    name?: string;
    version?: string;
    authors?: string;
    description?: string;
  };
  forceDeploy?: boolean;
}

export interface DeployCheckItem {
  name: string;
  ok: boolean;
  skipped?: boolean;
  reason?: string;
  message?: string;
  [key: string]: unknown;
}

export interface ThumbnailOutput {
  path: string;
  width: number;
  height: number;
  bytes: number;
}

export interface DeployResult {
  ok: boolean;
  modId: string | null;
  modName: string | null;
  modType: 'arena';
  projectDir: string;
  modDir: string;
  workDir: string | null;
  renderedDir: string | null;
  checks: DeployCheckItem[];
  warnings: string[];
  errors: string[];
  thumbnailGenerated: ThumbnailOutput[];
  deployedPath: string | null;
  uatChecklistPath: string | null;
}

export interface LogFileInfo {
  id: 'bepinex' | 'exceptionLog' | 'consoleLog' | string;
  path: string;
  exists: boolean;
  bytes: number;
  mtime?: string;
  lines: number;
}

export interface LogExceptionEntry {
  file: string;
  lineNumber: number;
  message: string;
  stack: string[];
}

export interface LogLineEntry {
  file: string;
  lineNumber: number;
  level: 'error' | 'warning' | 'info';
  text: string;
}

export interface LogInspectResult {
  ok: true;
  rainWorldDir: string | null;
  filesChecked: LogFileInfo[];
  errorCount: number;
  warningCount: number;
  exceptionCount: number;
  exceptions: LogExceptionEntry[];
  matchedLines: LogLineEntry[];
  totalMatchedLines?: number;
  truncated: boolean;
  health: 'clean' | 'warnings' | 'errors';
  note?: string;
}

export type UatStatus = 'pending' | 'pass' | 'fail' | 'blocked';

export interface UatItem {
  id: string;
  category: string;
  title: string;
  description: string;
  status: UatStatus;
  checked: boolean;
  notes: string;
  updatedAt?: string | null;
}

export interface UatState {
  schemaVersion?: number;
  version: number;
  modType: 'arena';
  generatedDefault: boolean;
  updatedAt: string | null;
  items: UatItem[];
}

export interface UatActionRequest {
  action: 'update' | 'toggle' | 'add' | 'delete' | 'reset';
  id?: string;
  status?: UatStatus;
  checked?: boolean;
  notes?: string;
  category?: string;
  title?: string;
  description?: string;
}

export interface BridgeInstallInfo {
  installed: boolean;
  upToDate: boolean;
  rainedExePath: string | null;
  targetPath: string | null;
  initLuaPresent: boolean;
  initLuaLoadsAutoload: boolean;
  installCommand: string | null;
}

export interface BridgeStatus {
  connected: boolean;
  staleMs?: number;
  bridgeDir: string;
  eventsDir: string;
  pendingEventCount: number;
  scriptSourcePath?: string;
  reason?: string;
  status?: Record<string, unknown>;
  install?: BridgeInstallInfo | null;
}

export interface BridgeSyncRequest {
  action: 'status' | 'launch' | 'open' | 'reload' | 'save' | 'focus' | 'summary' | 'events';
  x?: number;
  y?: number;
  layer?: LayerIndex;
  zoom?: number;
  clearEvents?: boolean;
}

export interface BridgeSyncResponse {
  ok: boolean;
  connected?: boolean;
  action?: string;
  message?: string;
  bridge?: BridgeStatus;
  result?: unknown;
}

// ============================================================================
// Project Discovery, Creation & Top-Level Studio State
// ============================================================================

export interface ArenaProjectEntry {
  slug: string;
  name: string;
  projectDir: string;
  roomPath: string | null;
  arenaName: string | null;
  hasRenderedScreens: boolean;
  hasSettings: boolean;
  hasArenaSpawns: boolean;
  updatedAt: string | null;
}

export interface ProjectListResponse {
  ok: true;
  activeProjectDir: string | null;
  activeRoomPath: string | null;
  projects: ArenaProjectEntry[];
}

export interface CreateArenaRequest {
  /** Slug directory under my-mods/<slug> (e.g. "sunken-belfry"). */
  slug: string;
  /** Human-readable display name (e.g. "Sunken Belfry"). */
  name: string;
  /** Arena room/file base name (defaults to space-separated lowercase name). */
  arenaName?: string;
  width?: number;
  height?: number;
  bufferTiles?: BufferTiles;
  preset?: 'empty_box' | 'solid' | 'air';
  defaultMaterial?: string;
  palette?: number;
  effectColorA?: number;
  effectColorB?: number;
  authors?: string;
  description?: string;
}

export interface StudioServerInfo {
  host: string;
  port: number | null;
  pid: number;
  roomPath: string | null;
  projectDir: string;
  renderedDir: string;
  workflowDir: string;
  modDir: string;
  lightmapVersion: number;
  hasRainWorldDir: boolean;
  hasRainedConsole: boolean;
}

export interface StudioStateResponse {
  ok: true;
  server: StudioServerInfo;
  room: ArenaRoomPayload | null;
  roomLoadError: string | null;
  settings: ArenaSettingsPayload | null;
  lint: LintResult | null;
  playtest: PlaytestResult | null;
  screens: RenderedScreenInfo[];
  palettes: PaletteIndexPayload;
  pins: FeedbackPin[];
  uat: UatState;
  snapshots: SnapshotEntry[];
  bridge: BridgeStatus;
  renderStatus: RenderStatus;
}

export interface HealthResponse {
  ok: true;
  app: 'arena-studio';
  pid: number;
  roomPath: string | null;
  projectDir: string;
}

export interface ApiErrorResponse {
  ok: false;
  error: string;
  details?: unknown;
}

// ============================================================================
// LOCKED REST API ENDPOINT CONTRACT (Arena-Only — Zero Region/World Routes)
// ============================================================================
//
// All routes bind strictly to 127.0.0.1:4174 (proxied by Vite at /api in dev).
//
// System & Arena Projects:
//   GET  /api/health                  -> HealthResponse
//   GET  /api/state                   -> StudioStateResponse
//   GET  /api/projects                -> ProjectListResponse
//   POST /api/project/open            -> body: { roomPath?: string; projectDir?: string } -> StudioStateResponse
//   POST /api/project/create          -> body: CreateArenaRequest -> StudioStateResponse
//
// Arena Room Editing & Lightmap:
//   GET  /api/room                    -> { ok: true; room: ArenaRoomPayload }
//   POST /api/room/patch              -> body: ArenaPatchRequest -> ArenaPatchResponse
//   POST /api/room/save               -> body: { label?: string } -> { ok: true; saved: SaveLevelResult }
//   GET  /api/lightmap                -> image/png (companion lightmap PNG)
//
// Catalog (Materials, Tiles, Props, Effects from rained-mcp/src/catalog):
//   GET  /api/catalog                 -> { ok: true } & CatalogPayload
//   GET  /api/catalog/search          -> query: kind, query, category, tag, type, limit, offset -> CatalogSearchResponse
//   GET  /api/catalog/materials       -> { ok: true; categories: MaterialCategory[]; materials: CatalogMaterial[] }
//   GET  /api/catalog/effects         -> { ok: true; groups: EffectGroup[]; effects: CatalogEffect[] }
//
// Arena Gameplay & Settings Studio (*_settings.txt & *_arena.txt):
//   GET  /api/settings                -> ArenaSettingsResponse
//   PUT  /api/settings                -> body: ArenaSettingsUpdateRequest -> ArenaSettingsResponse
//   POST /api/settings/palette        -> body: SavePaletteToSettingsRequest -> ArenaSettingsResponse
//
// Preview, Palette LUT, Panorama Stitcher & Drizzle Render:
//   GET  /api/palettes                -> { ok: true } & PaletteIndexPayload
//   GET  /api/palette/:id             -> PaletteDataResponse (id = palette index or "effectcolors")
//   GET  /api/screens                 -> { ok: true; screens: RenderedScreenInfo[] }
//   GET  /api/screen?file=<name>      -> image/png (strictly directory-confined)
//   POST /api/render                  -> body: RenderRequest -> RenderResponse
//   GET  /api/render/status           -> { ok: true; status: RenderStatus }
//   POST /api/panorama                -> body: PanoramaRequest -> PanoramaResponse
//
// QA, Playtest, Snapshots, Semantic Diff & Feedback Pins:
//   POST /api/lint                    -> { ok: true; lint: LintResult }
//   POST /api/playtest                -> { ok: true; playtest: PlaytestResult }
//   GET  /api/snapshots               -> { ok: true; snapshots: SnapshotEntry[] }
//   POST /api/snapshots               -> body: CreateSnapshotRequest -> { ok: true; snapshot: SnapshotEntry; snapshots: SnapshotEntry[] }
//   POST /api/snapshots/diff          -> body: DiffRequest -> { ok: true; diff: DiffResult }
//   POST /api/snapshots/restore       -> body: { snapshotId: string } -> ArenaPatchResponse
//   GET  /api/pins                    -> { ok: true; pins: FeedbackPin[] }
//   POST /api/pins                    -> body: FeedbackPinActionRequest -> { ok: true; action: string; pin?: FeedbackPin; pins: FeedbackPin[] }
//
// Safe Deploy (426x240 + 100x50 thumbs), Logs, UAT Checklist & Live Rained GUI Bridge:
//   POST /api/deploy                  -> body: DeployRequest -> DeployResult
//   GET  /api/logs                    -> query: modId, query, onlyErrors, tail -> LogInspectResult
//   GET  /api/uat                     -> { ok: true; uat: UatState }
//   POST /api/uat                     -> body: UatActionRequest -> { ok: true; item?: UatItem; uat: UatState }
//   GET  /api/bridge/status           -> { ok: true; bridge: BridgeStatus }
//   POST /api/bridge/sync             -> body: BridgeSyncRequest -> BridgeSyncResponse
