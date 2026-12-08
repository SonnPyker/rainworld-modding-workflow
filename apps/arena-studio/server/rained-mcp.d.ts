/**
 * Ambient TypeScript declarations for `rained-mcp/src/*` subpath imports.
 * Parity-locked against `rained-mcp/src/` exports for Rain World Arena Studio.
 */

declare module 'rained-mcp/src/config.js' {
  export const PACKAGE_ROOT: string;
  export const DEFAULT_WORKSPACE_ROOT: string;
  export const BUNDLED_EFFECTS_PATH: string;

  export interface RainedConfigOverrides {
    rainedDir?: string | null;
    rainedConsoleExe?: string | null;
    assetsDir?: string | null;
    dataDir?: string | null;
    rainWorldDir?: string | null;
    bridgeDir?: string | null;
    rainedExe?: string | null;
    noSplash?: boolean;
    newInstance?: boolean;
  }

  export interface RainedResolvedConfig {
    packageRoot: string;
    rainedDir: string | null;
    rainedConsoleExe: string | null;
    assetsDir: string | null;
    drizzleCastDir: string | null;
    dataDir: string | null;
    rainWorldDir: string | null;
    bridgeDir: string;
    bundledEffectsPath: string;
  }

  export function resolveConfig(overrides?: RainedConfigOverrides): RainedResolvedConfig;
}

declare module 'rained-mcp/src/png.js' {
  export interface DecodedPng {
    width: number;
    height: number;
    bitDepth: number;
    colorType: number;
    channels: number;
    data: Uint8Array;
  }

  export interface PngHeader {
    width: number;
    height: number;
    bitDepth: number;
    colorType: number;
    byteLength: number;
  }

  export function crc32(buf: Buffer | Uint8Array): number;
  export function decodePng(buf: Buffer | Uint8Array): DecodedPng;
  export function encodePng(
    width: number,
    height: number,
    channels: 1 | 3 | 4,
    data: Uint8Array | Buffer
  ): Buffer;
  export function createDefaultLightMapPng(levelWidth: number, levelHeight: number): Buffer;
  export function encodeGrayscalePng(
    width: number,
    height: number,
    pixels: Uint8Array | Buffer
  ): Buffer;
  export function readPngHeader(buf: Buffer | Uint8Array): PngHeader;
}

declare module 'rained-mcp/src/level/constants.js' {
  export const LAYER_COUNT: 3;
  export const TILE_PIXEL_SIZE: 20;
  export const CAMERA_SIZE: Readonly<{ width: number; height: number }>;
  export const CAMERA_WIDESCREEN_SIZE: Readonly<{ width: number; height: number }>;
  export const CAMERA_STANDARD_SIZE: Readonly<{ width: number; height: number }>;

  export const GEO_TYPE: Readonly<{
    AIR: 0;
    SOLID: 1;
    SLOPE_RIGHT_UP: 2;
    SLOPE_LEFT_UP: 3;
    SLOPE_RIGHT_DOWN: 4;
    SLOPE_LEFT_DOWN: 5;
    PLATFORM: 6;
    SHORTCUT_ENTRANCE: 7;
    GLASS: 9;
  }>;

  export const GEO_NAMES: Readonly<Record<number, string>>;
  export function parseGeoType(value: number | string): number;

  export const OBJECT_TYPE: Readonly<{
    HORIZONTAL_BEAM: 1;
    VERTICAL_BEAM: 2;
    HIVE: 3;
    SHORTCUT: 5;
    ENTRANCE: 6;
    CREATURE_DEN: 7;
    ROCK: 9;
    SPEAR: 10;
    CRACK: 11;
    FORBID_FLY_CHAIN: 12;
    GARBAGE_WORM: 13;
    WATERFALL: 18;
    WHACK_A_MOLE_HOLE: 19;
    WORM_GRASS: 20;
    SCAVENGER_HOLE: 21;
  }>;

  export const OBJECT_NAMES: Readonly<Record<number, string>>;
  export function parseObjectType(value: number | string): number;
  export const SHORTCUT_OBJECTS: ReadonlySet<number>;
  export const EFFECT_LAYER_MODES: readonly string[];
  export const PLANT_COLOR_MODES: readonly string[];
  export const MOSAIC_INTENSITIES: readonly string[];
  export function normalizeLayer(layer: number): 0 | 1 | 2;
}

declare module 'rained-mcp/src/catalog/index.js' {
  import type { RainedConfigOverrides, RainedResolvedConfig } from 'rained-mcp/src/config.js';

  export interface RawMaterial {
    id: number;
    name: string;
    category: string;
    color: [number, number, number];
    custom?: boolean;
  }

  export interface RawMaterialCategory {
    name: string;
    index: number;
    materials: RawMaterial[];
  }

  export interface MaterialDatabase {
    categories: RawMaterialCategory[];
    materials: RawMaterial[];
    errors: string[];
    has(name: string): boolean;
    getByName?(name: string): RawMaterial | null;
  }

  export interface RawTile {
    name: string;
    category: string;
    categoryIndex: number;
    tileIndex: number;
    type: string;
    width: number;
    height: number;
    centerX: number;
    centerY: number;
    bfTiles: number;
    specs: number[];
    specs2: number[] | null;
    requirements: number[][];
    requirements2: number[][];
    hasSecondLayer: boolean;
    layerDepth: number;
    repeatL: number[] | null;
    variationCount: number;
    tags: string[];
    canBeProp: boolean;
    author: string | null;
    source: string;
  }

  export interface RawTileCategory {
    name: string;
    index: number;
    color: [number, number, number];
    source: string;
    tiles: RawTile[];
  }

  export interface TileDatabase {
    categories: RawTileCategory[];
    tiles: RawTile[];
    errors: string[];
    getByName(name: string): RawTile | null;
    has(name: string): boolean;
  }

  export interface RawProp {
    name: string;
    category: string;
    tileCategory?: string;
    categoryIndex: number;
    propIndex: number;
    type: string;
    tileAsProp: boolean;
    pixelWidth: number;
    pixelHeight: number;
    width: number;
    height: number;
    depth: number;
    variationCount: number;
    colorTreatment?: string | null;
    colorize?: boolean;
    customColorAvailable: boolean;
    customDepthAvailable: boolean;
    canSetThickness?: boolean;
    rope?: {
      segmentLength: number;
      collisionDepth?: number;
      segRad: number;
      grav?: number;
      previewColor?: [number, number, number];
    } | null;
    tags: string[];
    notes?: string[];
    author?: string | null;
    source: string;
  }

  export interface RawPropCategory {
    name: string;
    index: number;
    color?: [number, number, number];
    isTileCategory: boolean;
    source: string;
    props: RawProp[];
  }

  export interface PropDatabase {
    categories: RawPropCategory[];
    props: RawProp[];
    errors: string[];
    getByName(name: string): RawProp | null;
    has(name: string): boolean;
  }

  export interface RawEffectOption {
    name: string;
    values: unknown[];
    default: string | number;
  }

  export interface RawEffectCustomConfig {
    name: string;
    kind: 'string' | 'int';
    options?: string[];
    min?: number;
    max?: number;
    default: string | number;
  }

  export interface RawEffect {
    name: string;
    group: string;
    type: string;
    crossScreen: boolean;
    binary: boolean;
    single: boolean;
    repeats: number;
    affectOpenAreas: number;
    fillWith: number;
    useLayers: boolean;
    availableLayers: string[];
    defaultLayer: string;
    use3D: boolean;
    usePlantColors: boolean;
    defaultPlantColor: string;
    useDecalAffect: boolean;
    decalAffectDefault: boolean;
    optionalInBounds: boolean;
    customConfigs: RawEffectCustomConfig[];
    options: RawEffectOption[];
    deprecated: boolean;
  }

  export interface RawEffectGroup {
    name: string;
    effects: RawEffect[];
  }

  export interface EffectsDatabase {
    groups: RawEffectGroup[];
    effects: RawEffect[];
    errors: string[];
    getByName(name: string): RawEffect | null;
    has(name: string): boolean;
  }

  export class Catalog {
    config: RainedResolvedConfig;
    materials: MaterialDatabase;
    tiles: TileDatabase;
    props: PropDatabase;
    effects: EffectsDatabase;
    constructor(overrides?: RainedConfigOverrides);
    summary(): {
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
    listCategories(kind: 'materials' | 'tiles' | 'props' | 'effects'): Array<Record<string, unknown>>;
    search(params?: {
      kind?: string;
      query?: string;
      category?: string;
      tag?: string;
      type?: string;
      limit?: number;
      offset?: number;
    }): {
      total: number;
      offset: number;
      limit: number;
      items: Array<Record<string, unknown>>;
    };
  }

  export function getCatalog(overrides?: RainedConfigOverrides): Catalog;
}

declare module 'rained-mcp/src/level/model.js' {
  import type { Catalog } from 'rained-mcp/src/catalog/index.js';

  export interface LevelCell {
    geo: number;
    objects: Set<number>;
    material: string | null;
    tileHead: {
      name: string;
      group?: number;
      sub?: number;
      chainEnd?: [number, number] | null;
    } | null;
    tileBody: {
      rootX: number;
      rootY: number;
      rootLayer: number;
    } | null;
  }

  export interface LevelCamera {
    x: number;
    y: number;
    corners: Array<{ angleDeg: number; offset: number }>;
  }

  export interface LevelProp {
    name: string;
    categoryIndex: number;
    propIndex: number;
    depthOffset: number;
    quad: Array<{ x: number; y: number }>;
    renderOrder: number;
    seed: number;
    renderTime: 'preEffects' | 'postEffects';
    customDepth: number | null;
    customColor: number | null;
    variation: number;
    applyColor: boolean;
    rope: {
      releaseMode: 'none' | 'left' | 'right';
      thickness: number;
      points: Array<{ x: number; y: number }>;
    } | null;
    fezTree: {
      trunkPos: { x: number; y: number };
      trunkAngleDeg: number;
      leafDensity: number;
      effectColor: number;
    } | null;
    mosaicPlant: {
      effectColor: string;
      colorIntensity: string;
      hasFlowers: boolean;
      flowerColor: string;
    } | null;
  }

  export interface LevelEffect {
    name: string;
    type: string;
    crossScreen: boolean;
    repeats: number;
    affectOpenAreas: number;
    useLayers: boolean;
    use3D: boolean;
    usePlantColors: boolean;
    useDecalAffect: boolean;
    optionalInBounds: boolean;
    layer: string;
    is3D: boolean;
    plantColor: string;
    affectGradientsAndDecals: boolean;
    requireInBounds: boolean;
    seed: number;
    customOptions: Array<{
      name: string;
      kind: 'string' | 'int';
      options: string[];
      value: string | number;
    }>;
    matrix: number[][];
  }

  export function createCell(geo?: number): LevelCell;
  export function createCamera(
    x?: number,
    y?: number,
    corners?: Array<{ angleDeg: number; offset: number }> | null
  ): LevelCamera;

  export class Level {
    name: string;
    width: number;
    height: number;
    bufferTiles: { left: number; top: number; right: number; bot: number };
    defaultMaterial: string;
    tileSeed: number;
    defaultMedium: boolean;
    hasSunlight: boolean;
    hasWater: boolean;
    waterLevel: number;
    isWaterInFront: boolean;
    lightAngle: number;
    lightDistance: number;
    workLayer: number;
    layers: LevelCell[][][];
    cameras: LevelCamera[];
    effects: LevelEffect[];
    props: LevelProp[];
    lightMapPng: Buffer | null;
    diagnostics: {
      unknownMaterials: string[];
      unknownTiles: string[];
      unknownProps: string[];
      unknownEffects: string[];
    };

    constructor(opts?: Record<string, unknown>);
    static createDefault(opts?: {
      name?: string;
      width?: number;
      height?: number;
      preset?: 'solid' | 'empty_box' | 'air';
      defaultMaterial?: string;
      bufferTiles?: { left: number; top: number; right: number; bot: number } | null;
      tileSeed?: number;
      hasSunlight?: boolean;
      autoCameras?: boolean;
    }): Level;

    isInBounds(x: number, y: number): boolean;
    isInBorder(x: number, y: number): boolean;
    getCell(layer1Based: number, x: number, y: number): LevelCell;
    setCell(opts: Record<string, unknown>): LevelCell;
    fillRect(x1: number, y1: number, x2: number, y2: number, opts?: Record<string, unknown>): number;
    carveRect(x1: number, y1: number, x2: number, y2: number, layers?: number[]): number;
    addBeam(opts: Record<string, unknown>): number;
    buildShortcut(opts: Record<string, unknown>): Record<string, unknown>;
    placeTile(opts: Record<string, unknown>): Record<string, unknown>;
    removeTile(opts: Record<string, unknown>): Record<string, unknown>;
    addProp(opts: Record<string, unknown>): { index: number; prop: LevelProp };
    updateProp(index: number, patch?: Record<string, unknown>): { index: number; prop: LevelProp };
    removeProp(index: number): { removed: boolean; prop?: LevelProp };
    addEffect(opts: Record<string, unknown>): { index: number; effect: LevelEffect };
    paintEffectRect(effectIndex: number, x1: number, y1: number, x2: number, y2: number, value?: number): number;
    paintEffectCells(
      effectIndex: number,
      cells: Array<[number, number, number] | { x: number; y: number; value: number }>
    ): number;
    updateEffect(index: number, patch?: Record<string, unknown>): { index: number; effect: LevelEffect };
    removeEffect(index: number): { removed: boolean; name?: string };
    addCamera(
      x?: number,
      y?: number,
      corners?: Array<{ angleDeg: number; offset: number }> | null
    ): { index: number; camera: LevelCamera };
    moveCamera(index: number, x: number, y: number): LevelCamera;
    removeCamera(index: number): { removed: boolean };
    autoTileCameras(opts?: { overlapX?: number; overlapY?: number }): LevelCamera[];
    setWater(opts: Record<string, unknown>): void;
    setLight(opts: Record<string, unknown>): void;
    setProperties(opts: Record<string, unknown>): void;
    resize(opts: { width: number; height: number; anchorX?: number; anchorY?: number }): {
      offsetX: number;
      offsetY: number;
    };
    applyBatch(operations: Array<Record<string, unknown>>, catalog?: Catalog | null): Array<Record<string, unknown>>;
    inspect(): Record<string, unknown>;
  }
}

declare module 'rained-mcp/src/level/format.js' {
  import type { Catalog } from 'rained-mcp/src/catalog/index.js';
  import type { Level } from 'rained-mcp/src/level/model.js';

  export function parseLevelText(
    text: string,
    options?: { name?: string; catalog?: Catalog | null; lightMapPng?: Buffer | null }
  ): Level;
  export function serializeLevelText(level: Level, catalog?: Catalog | null): string;
  export function loadLevel(filePath: string, catalog?: Catalog | null): Level;
  export function saveLevel(
    level: Level,
    filePath: string,
    catalog?: Catalog | null
  ): {
    path: string;
    format: 'txt' | 'rwlz';
    wroteLightMap: boolean;
    lightMapPath: string;
  };
}

declare module 'rained-mcp/src/level/lightmap.js' {
  import type { Level } from 'rained-mcp/src/level/model.js';

  export class LightMapCanvas {
    levelWidth: number;
    levelHeight: number;
    width: number;
    height: number;
    pixels: Uint8Array;
    constructor(levelWidth: number, levelHeight: number, existingPngBuf?: Buffer | null);
    blendPixel(px: number, py: number, targetVal: number, alpha: number): void;
    fill(targetVal: number): void;
    drawRect(opts: Record<string, unknown>): void;
    drawEllipse(opts: Record<string, unknown>): void;
    drawSunShaft(opts: Record<string, unknown>): void;
    castOverhangShadows(level: Level, opts?: Record<string, unknown>): void;
    dapple(opts: Record<string, unknown>): void;
    blur(radiusPx?: number, passes?: number): void;
    computeStats(): {
      width: number;
      height: number;
      sunlitPercent: number;
      shadedPercent: number;
      meanBrightness: number;
    };
    toPngBuffer(): Buffer;
  }

  export function applyLightMapOperations(
    level: Level,
    operations: Array<Record<string, unknown>>
  ): Record<string, unknown>;
}

declare module 'rained-mcp/src/level/nodes.js' {
  import type { Level } from 'rained-mcp/src/level/model.js';
  import type { RoomNodesReport, ShortcutTrace } from '../../shared/types.js';

  export function validateShortcutEntrance(
    level: Level,
    x: number,
    y: number
  ): {
    valid: boolean;
    reason?: string;
    openDir?: [number, number];
    pipeDir?: [number, number];
  };
  export function traceShortcut(level: Level, startX: number, startY: number): ShortcutTrace;
  export function computeRoomNodes(level: Level): RoomNodesReport;
}

declare module 'rained-mcp/src/level/linter.js' {
  import type { Catalog } from 'rained-mcp/src/catalog/index.js';
  import type { Level } from 'rained-mcp/src/level/model.js';
  import type { LintResult } from '../../shared/types.js';

  export function lintLevel(
    level: Level,
    options?: {
      filePath?: string | null;
      catalog?: Catalog | null;
      world?: unknown;
      roomName?: string | null;
    }
  ): LintResult;
}

declare module 'rained-mcp/src/level/playtest.js' {
  import type { Level } from 'rained-mcp/src/level/model.js';

  export const PLAYTEST_CELL: Readonly<{
    UNWALKABLE: 0;
    REACHABLE: 1;
    UNREACHABLE_STANDABLE: 2;
    SOFTLOCK_PIT: 3;
  }>;

  export function analyzePlayability(level: Level): {
    score?: number;
    grade?: 'A' | 'B' | 'C' | 'D' | 'F';
    summary?: string;
    stats?: Record<string, unknown>;
    entrances?: Array<Record<string, unknown>>;
    reachabilityPairs?: Array<Record<string, unknown>>;
    issues?: Array<Record<string, unknown>>;
    grid?: { rows?: Array<string | number[]> } | Uint8Array | number[] | number[][] | string | null;
  };
}

declare module 'rained-mcp/src/level/diff.js' {
  import type { Catalog } from 'rained-mcp/src/catalog/index.js';
  import type { Level } from 'rained-mcp/src/level/model.js';
  import type { DiffResult, SnapshotEntry } from '../../shared/types.js';

  export function createSnapshot(
    filePath: string,
    options?: { label?: string; workflowDir?: string; notes?: string }
  ): SnapshotEntry & { snapshotLightmapPath?: string | null; lightmapSha256?: string | null };

  export function listSnapshots(
    filePath: string | null,
    options?: { workflowDir?: string; filterBySource?: boolean; limit?: number }
  ): Array<SnapshotEntry & { snapshotLightmapPath?: string | null }>;

  export function diffLevels(beforeLevel: Level, afterLevel: Level): Omit<DiffResult, 'beforePath' | 'afterPath'>;

  export function diffLevelFiles(
    beforePath: string,
    afterPath: string,
    configOverrides?: { catalog?: Catalog | null }
  ): DiffResult;
}

declare module 'rained-mcp/src/level/sculpt.js' {
  import type { Catalog } from 'rained-mcp/src/catalog/index.js';
  import type { Level } from 'rained-mcp/src/level/model.js';

  export function sculptOrganicTerrain(level: Level, op: Record<string, unknown>): Record<string, unknown>;
  export function sculptCarveArch(level: Level, op: Record<string, unknown>): Record<string, unknown>;
  export function sculptBuildPillar(level: Level, op: Record<string, unknown>): Record<string, unknown>;
  export function sculptErodeEdges(level: Level, op: Record<string, unknown>): Record<string, unknown>;
  export function sculptBackdropFraming(level: Level, op: Record<string, unknown>): Record<string, unknown>;
  export function sculptAutoDressEdges(level: Level, op: Record<string, unknown>, catalog?: Catalog | null): Record<string, unknown>;
  export function sculptAddHangingRope(level: Level, op: Record<string, unknown>, catalog?: Catalog | null): Record<string, unknown>;
  export function sculptScatterProps(level: Level, op: Record<string, unknown>, catalog?: Catalog | null): Record<string, unknown>;
  export function applySculptOperations(
    level: Level,
    operations: Array<Record<string, unknown>>,
    catalog?: Catalog | null
  ): Array<Record<string, unknown>>;
}

declare module 'rained-mcp/src/level/rendered.js' {
  export function isRenderedRoomText(text: string): boolean;
  export function parseRenderedRoomText(text: string): Record<string, unknown>;
  export function loadRenderedRoom(filePath: string): Record<string, unknown>;
  export function renderRenderedRoomAscii(room: Record<string, unknown>, options?: { rulers?: boolean }): string;
}

declare module 'rained-mcp/src/render/drizzle.js' {
  export interface DrizzleProgressEvent {
    phase: 'initializing' | 'preparing' | 'cameras' | 'saving' | 'copying' | 'done';
    percent: number;
    currentCamera: number;
    completedCameras: number;
    totalCameras: number;
    elapsedMs: number;
    etaMs: number | null;
    message: string;
    lastLogLine: string | null;
  }

  export function renderWithDrizzle(options: {
    levelPath: string;
    outputDir?: string | null;
    dataDir?: string | null;
    rainedConsoleExe?: string | null;
    threads?: number | null;
    timeoutMs?: number;
    expectedCameras?: number | null;
    onProgress?: ((event: DrizzleProgressEvent) => void) | null;
  }): Promise<{
    ok: true;
    levelName: string;
    sourcePath: string;
    elapsedMs: number;
    usedBootstrapDataDir: boolean;
    dataDir: string;
    outputTxt: string;
    outputTxtBytes: number;
    outputPngs: Array<{ path: string; width: number; height: number; bytes: number }>;
    stdout: string;
    stderr: string;
  }>;
}

declare module 'rained-mcp/src/render/preview.js' {
  import type { RainedResolvedConfig } from 'rained-mcp/src/config.js';

  export function resolvePalettePath(palette: number | string, config: RainedResolvedConfig): string;

  export function renderPalettePreview(options: {
    renderedPngPath: string;
    outputPath?: string | null;
    palette?: number | string;
    fadePalette?: number | string | null;
    fadeStrength?: number;
    effectColorA?: number;
    effectColorB?: number;
    darkness?: number;
    fogBoost?: number;
    config: RainedResolvedConfig;
  }): {
    sourcePng: string;
    previewPng: string;
    palettePath: string;
    fadePalettePath: string | null;
    width: number;
    height: number;
    bytes: number;
    tasteMetrics?: Record<string, unknown>;
  };
}

declare module 'rained-mcp/src/bridge/client.js' {
  import type { RainedConfigOverrides } from 'rained-mcp/src/config.js';
  import type { BridgeInstallInfo, BridgeStatus } from '../../shared/types.js';

  export function getBridgePaths(overrides?: RainedConfigOverrides): {
    bridgeDir: string;
    requestsDir: string;
    responsesDir: string;
    eventsDir: string;
    statusFile: string;
    scriptSourcePath: string;
  };
  export function getBridgeStatus(overrides?: RainedConfigOverrides): BridgeStatus;
  export function sendBridgeCommand(
    command: string,
    args?: Record<string, unknown>,
    options?: { bridgeDir?: string | null; timeoutMs?: number; pollMs?: number }
  ): Promise<unknown>;
  export function getBridgeEvents(
    configOverrides?: RainedConfigOverrides,
    options?: { clear?: boolean; type?: string | null; limit?: number }
  ): {
    eventsDir: string;
    count: number;
    cleared: boolean;
    clearedCount?: number;
    events: Array<Record<string, unknown>>;
  };
  export function checkBridgeInstall(configOverrides?: RainedConfigOverrides): BridgeInstallInfo & Record<string, unknown>;
  export function launchRainedGui(
    filePath?: string | null,
    configOverrides?: RainedConfigOverrides
  ): Record<string, unknown>;
}

declare module 'rained-mcp/src/workflow/state.js' {
  export const WORKFLOW_STAGES: readonly string[];
  export const VALID_UAT_STATUSES: readonly string[];
  export function getWorkflowPaths(projectDir: string): Record<string, string>;
  export function initWorkflow(projectDir: string, options?: Record<string, unknown>): Record<string, unknown>;
  export function getWorkflowStatus(projectDir: string): Record<string, unknown>;
  export function advanceWorkflowStage(projectDir: string, options?: Record<string, unknown>): Record<string, unknown>;
  export function manageFeedbackPins(projectDir: string, options?: Record<string, unknown>): Record<string, unknown>;
  export function manageUatChecklist(projectDir: string, options?: Record<string, unknown>): Record<string, unknown>;
}

declare module 'rained-mcp/src/workflow/deploy_uat.js' {
  import type { DeployResult, LogInspectResult } from '../../shared/types.js';

  export const PROTECTED_VANILLA_MOD_IDS: ReadonlySet<string>;
  export const VALID_MOD_TYPES: readonly string[];

  export interface ParsedArenaSettingsPalette {
    palette: number;
    fadePalette: number | null;
    fadeStrength: number;
    fadeStrengths: number[];
    effectColorA: number;
    effectColorB: number;
    found: {
      palette: boolean;
      fadePalette: boolean;
      effectColorA: boolean;
      effectColorB: boolean;
    };
  }

  export function parseArenaSettingsPaletteText(txt: string): ParsedArenaSettingsPalette;
  export function parseArenaSettingsPalette(settingsPath: string | null): ParsedArenaSettingsPalette | null;
  export function generateUatChecklist(
    modType?: string,
    context?: { modId?: string; modName?: string; rooms?: string[] }
  ): Array<Record<string, unknown>>;
  export function packageAndDeployMod(
    projectDir: string,
    options?: Record<string, unknown>
  ): DeployResult;
  export function inspectRainWorldLogs(options?: {
    rainWorldDir?: string | null;
    modId?: string;
    query?: string;
    onlyErrors?: boolean;
    tail?: number;
  }): Omit<LogInspectResult, 'ok'>;
}
