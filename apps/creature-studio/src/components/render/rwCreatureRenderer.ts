/**
 * Pixel-Native Hard-Edge Rain World `GraphicsModule` Renderer.
 *
 * Authentic Rain World pixel-art rendering pipeline (1 tile = 20px, zero anti-aliased
 * blur on actors, zero vector wireframes):
 *  1. Palette-shaded Drizzle room (`1400x800`) drawn crisp at 1:1 native pixels.
 *  2. Rain World `RoomCamera` Darkness Veil rendered onto an offscreen darkness buffer
 *     with `destination-out` radial light holes punched around creature `LightSource` /
 *     lure and Lantern Mouse — lighting up the actual Rain World brickwork BEHIND actors!
 *  3. Subtle ambient wall light tint strictly BEHIND actors (never fogging over the face).
 *  4. Dedicated offscreen Actor Pixel Buffer with hard-edge alpha quantization
 *     (`alpha < 128 -> 0`, `alpha >= 128 -> 255`) + 1px dark silhouette rim pass so every
 *     creature, feathered wing, horn, tail, and sprite reads as a true Futile pixel sprite.
 *  5. Hand-crafted bitmap pixel-art Survivor Slugcat (~24x38px) & Lantern Mouse (~18x12px)
 *     at exact 1:1 native Rain World tile scale.
 */

import { API_ROUTES, getEffectiveLocomotionRig } from '@shared/constants';
import type {
  BodyChunkNode,
  CreatureProject,
  RainWorldPaletteColors,
  RenderAnimationState,
} from '@shared/types';
import type { RoomPlayableBounds } from './rwPaletteShader';

export interface RenderViewportOptions {
  animationState: RenderAnimationState;
  animationSpeed: number;
  followCursor: boolean;
  darkness: number;
  /** 0..2 multiplier for Room LightSource cutout & crisp emissive accents. */
  lightGlow: number;
  watcherRipple: boolean;
  showSlugcat: boolean;
  showPinkLizardRef?: boolean;
  showLanternMouse: boolean;
  showBodyAtlas: boolean;
  showHitboxes: boolean;
  showTileGrid: boolean;
  showTexelGrid?: boolean;
  compareVanilla: boolean;
}

export interface CursorTarget {
  x: number;
  y: number;
  active: boolean;
  clickPulse: number;
}

export interface VerletPoint {
  x: number;
  y: number;
}

export interface CreatureSimState {
  projectId: string;
  time: number;
  posX: number;
  posY: number;
  velX: number;
  velY: number;
  facing: number; // +1 right, -1 left
  wingPhase: number;
  blinkTimer: number;
  blinkDuration: number;
  lungePhase: number;
  stunTimer: number;
  throwClock: number;
  blastAge: number;
  blastX: number;
  blastY: number;
  chains: Map<string, VerletPoint[]>;
}

export interface CreatureScaleMetrics {
  widthPx: number;
  heightPx: number;
  widthTiles: number;
  heightTiles: number;
  slugcatRatio: number;
}

const SLUGCAT_HEIGHT_PX = 38;
const TILE_PX = 20;

// Offscreen reusable canvases sized generously so 260-350px Apex Skullcrawlers + whip-tails never clip
let darknessCanvas: HTMLCanvasElement | null = null;
let actorBufferCanvas: HTMLCanvasElement | null = null;
let lizardBufferCanvas: HTMLCanvasElement | null = null;
const ACTOR_BUF_W = 740;
const ACTOR_BUF_H = 500;
const ACTOR_BUF_CX = ACTOR_BUF_W / 2;
const ACTOR_BUF_CY = ACTOR_BUF_H / 2;
const LIZARD_BUF_W = 190;
const LIZARD_BUF_H = 76;
const LIZARD_BUF_CX = 95;
const LIZARD_BUF_CY = 46;

const spriteImageCache = new Map<string, HTMLImageElement | null>();
const spriteLoadingSet = new Set<string>();
let spriteCacheEpoch = 0;

/** Clears cached PNG sprites so newly normalized / re-extracted sprites reload immediately. */
export function clearSpriteImageCache(): void {
  spriteImageCache.clear();
  spriteLoadingSet.clear();
  spriteCacheEpoch += 1;
}

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function hexToRgb(hex: string): [number, number, number] {
  const clean = (hex || '#ffffff').replace('#', '');
  if (clean.length < 6) return [220, 220, 220];
  return [
    parseInt(clean.slice(0, 2), 16) || 0,
    parseInt(clean.slice(2, 4), 16) || 0,
    parseInt(clean.slice(4, 6), 16) || 0,
  ];
}

function mixRgb(
  a: [number, number, number],
  b: [number, number, number],
  t: number,
): [number, number, number] {
  const k = clamp(t, 0, 1);
  return [
    Math.round(lerp(a[0], b[0], k)),
    Math.round(lerp(a[1], b[1], k)),
    Math.round(lerp(a[2], b[2], k)),
  ];
}

function rgbStr(r: number, g: number, b: number, a = 1): string {
  const rr = clamp(Math.round(r), 0, 255);
  const gg = clamp(Math.round(g), 0, 255);
  const bb = clamp(Math.round(b), 0, 255);
  return a >= 0.999 ? `rgb(${rr},${gg},${bb})` : `rgba(${rr},${gg},${bb},${a.toFixed(3)})`;
}

function mixHex(hexA: string, hexB: string, t: number, alpha = 1): string {
  const [r, g, b] = mixRgb(hexToRgb(hexA), hexToRgb(hexB), t);
  return rgbStr(r, g, b, alpha);
}

function getOrLoadSpriteImage(key: string, src: string): HTMLImageElement | null {
  if (!src) return null;
  if (spriteImageCache.has(key)) return spriteImageCache.get(key) ?? null;
  if (spriteLoadingSet.has(key)) return null;

  spriteLoadingSet.add(key);
  const img = new Image();
  img.crossOrigin = 'anonymous';
  img.onload = () => {
    spriteImageCache.set(key, img);
    spriteLoadingSet.delete(key);
  };
  img.onerror = () => {
    spriteImageCache.set(key, null);
    spriteLoadingSet.delete(key);
  };
  const sep = src.includes('?') ? '&' : '?';
  img.src =
    spriteCacheEpoch > 0 && !src.startsWith('data:') ? `${src}${sep}v=${spriteCacheEpoch}` : src;
  return null;
}

function resolveBodyAtlasImage(project: CreatureProject): HTMLImageElement | null {
  const atlas = project.anatomy.sprites.bodyAtlas;
  if (!atlas.enabled) return null;
  if (atlas.dataUrl) {
    return getOrLoadSpriteImage(
      `atlas-data:${project.id}:${atlas.dataUrl.slice(0, 48)}`,
      atlas.dataUrl,
    );
  }
  if (atlas.fileName) {
    const url = API_ROUTES.PROJECT_SPRITE_FILE(project.id, atlas.fileName);
    return getOrLoadSpriteImage(`atlas-file:${project.id}:${atlas.fileName}`, url);
  }
  return null;
}

function resolveSandboxIconImage(project: CreatureProject): HTMLImageElement | null {
  const icon = project.anatomy.sprites.sandboxIcon;
  if (icon.dataUrl) {
    return getOrLoadSpriteImage(
      `icon-data:${project.id}:${icon.dataUrl.slice(0, 48)}`,
      icon.dataUrl,
    );
  }
  if (icon.fileName) {
    const url = API_ROUTES.PROJECT_SPRITE_FILE(project.id, icon.fileName);
    return getOrLoadSpriteImage(`icon-file:${project.id}:${icon.fileName}`, url);
  }
  return null;
}

function getEffectiveRenderScale(project: CreatureProject, scaleOverride?: number): number {
  if (scaleOverride !== undefined) return scaleOverride;
  const rig = getEffectiveLocomotionRig(project);
  const baseScale = clamp(rig.rigScale, 0.5, 3.0);
  if (project.tier === 'cwt-variant' && project.cwtVariant.hookPresetFlags.sizeScale) {
    return baseScale * project.cwtVariant.sizeScale;
  }
  return baseScale;
}

interface ModularBeastParts {
  prefix: string;
  headClosed: HTMLImageElement;
  headOpen: HTMLImageElement;
  mane: HTMLImageElement | null;
  bodySegments: HTMLImageElement[]; // Ordered Rear -> Front (Body2, Body1, Body0)
  foreUpper: HTMLImageElement;
  foreLower: HTMLImageElement;
  hindUpper: HTMLImageElement;
  hindLower: HTMLImageElement;
  tailBase: HTMLImageElement | null; // Optional feathered shaggy root ruff
  tailTip: HTMLImageElement;         // Original flame/whip tip grafted cleanly onto smooth procedural tail shaft!
}

const tintedSpriteCache = new Map<string, HTMLCanvasElement>();

function getTintedModularSprite(img: HTMLImageElement, shade: number): HTMLCanvasElement {
  const bucket = Math.round(clamp(shade, 0.25, 1.0) * 40) / 40;
  const key = `${img.src}|${bucket.toFixed(3)}`;
  const cached = tintedSpriteCache.get(key);
  if (cached) return cached;

  const w = img.naturalWidth || img.width;
  const h = img.naturalHeight || img.height;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  if (ctx) {
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(img, 0, 0, w, h);
    if (bucket < 0.99) {
      const id = ctx.getImageData(0, 0, w, h);
      const d = id.data;
      // Slightly cool atmospheric depth darkening for back tails / far limbs
      const rMul = bucket * 0.94;
      const gMul = bucket * 0.96;
      const bMul = bucket * 1.01;
      for (let i = 0; i < d.length; i += 4) {
        if (d[i + 3] < 128) continue;
        d[i] = Math.round(d[i] * rMul);
        d[i + 1] = Math.round(d[i + 1] * gMul);
        d[i + 2] = Math.min(255, Math.round(d[i + 2] * bMul));
      }
      ctx.putImageData(id, 0, 0);
    }
  }
  if (tintedSpriteCache.size > 160) tintedSpriteCache.clear();
  tintedSpriteCache.set(key, c);
  return c;
}

function resolveModularBeastParts(project: CreatureProject): ModularBeastParts | null {
  const ms = project.anatomy.modularSprites;
  if (!ms?.enabled) return null;
  if (project.id === 'chalkjaw-stalker' || project.modId === 'chalkjaw-stalker') return null;

  const headFile = ms.headClosedFile || '';
  const match = headFile.match(/^([A-Za-z0-9_-]+?)HeadClosed\.png$/i);
  if (!match) return null;
  const prefix = match[1];
  if (prefix.toLowerCase() === 'chalkjaw') return null;

  const load = (file: string) =>
    getOrLoadSpriteImage(
      `modular-beast:${project.id}:${file}`,
      API_ROUTES.PROJECT_SPRITE_FILE(project.id, file),
    );

  const headClosed = load(headFile);
  const headOpen = load(ms.headOpenFile || `${prefix}HeadOpen.png`);
  const mane = load(ms.carapacePlateFile || `${prefix}Mane.png`);
  const foreUpper = load(`${prefix}ForeUpper.png`);
  const foreLower = load(`${prefix}ForeLower.png`);
  const hindUpper = load(`${prefix}HindUpper.png`);
  const hindLower = load(`${prefix}HindLower.png`);
  const tailBase = load(`${prefix}TailBase.png`);
  const tailTip = load(ms.tailTipFile || `${prefix}TailTip.png`);

  // Order body slices Rear -> Front (Body2 -> Body1 -> Body0)
  const rawBodyFiles = (ms.carapacePlateFiles && ms.carapacePlateFiles.length > 0)
    ? [...ms.carapacePlateFiles].reverse()
    : [`${prefix}Body2.png`, `${prefix}Body1.png`, `${prefix}Body0.png`];
  const bodySegments: HTMLImageElement[] = [];
  for (const bf of rawBodyFiles) {
    const img = load(bf);
    if (img) bodySegments.push(img);
  }

  if (
    !headClosed ||
    !headOpen ||
    !foreUpper ||
    !foreLower ||
    !hindUpper ||
    !hindLower ||
    !tailTip ||
    bodySegments.length < rawBodyFiles.length
  ) {
    return null;
  }

  return {
    prefix,
    headClosed,
    headOpen,
    mane,
    bodySegments,
    foreUpper,
    foreLower,
    hindUpper,
    hindLower,
    tailBase,
    tailTip,
  };
}

function isChalkjawModularProject(project: CreatureProject): boolean {
  return (
    Boolean(project.anatomy.modularSprites?.enabled) ||
    project.id === 'chalkjaw-stalker' ||
    project.modId === 'chalkjaw-stalker' ||
    Boolean(project.anatomy.sprites.bodyAtlas.fileName?.startsWith('ChalkjawHead'))
  );
}

interface ChalkjawModularParts {
  headClosed: HTMLImageElement;
  headOpen: HTMLImageElement;
  plate: HTMLImageElement;
  /** Pre-baked native 1.0x plates from rear (index 0) -> front shoulder (index N-1). */
  plates: HTMLImageElement[];
  /** Optional sculpted dark obsidian/slate ribcage flank detail (`ChalkjawRibcage.png`). */
  ribcage: HTMLImageElement | null;
  /** Optional 5 cleanly sliced overlapping body segments ordered rear -> front (`ChalkjawBody4..0.png`). */
  bodySegments: HTMLImageElement[];
  /** Optional 2 cleanly sliced overlapping pixel-art tail segments (`ChalkjawTail0..1.png`, base -> tip). */
  tailSegments: HTMLImageElement[];
  clawFoot: HTMLImageElement;
  tailTip: HTMLImageElement;
}

const CHALKJAW_TAIL_SEG_SPECS = [
  { file: 'ChalkjawTail0.png', spanPx: 21.32, restBaseToTipDeg: 20.23, ax: 0.4231, ay: 0.5061 },
  { file: 'ChalkjawTail1.png', spanPx: 20.27, restBaseToTipDeg: 20.41, ax: 0.54, ay: 0.564 },
] as const;

const CHALKJAW_BODY_SEG_SPECS = [
  // Ordered REAR -> FRONT so anterior segments overlap posterior ball-and-socket joints seamlessly!
  { file: 'ChalkjawBody4.png', spanPx: 26.54, restCanvasDeg: -11.6, ax: 0.3889, ay: 0.4285 },
  { file: 'ChalkjawBody3.png', spanPx: 26.99, restCanvasDeg: -27.23, ax: 0.4737, ay: 0.4914 },
  { file: 'ChalkjawBody2.png', spanPx: 26.0, restCanvasDeg: -1.1, ax: 0.4872, ay: 0.6265 },
  { file: 'ChalkjawBody1.png', spanPx: 28.97, restCanvasDeg: 14.9, ax: 0.4878, ay: 0.595 },
  { file: 'ChalkjawBody0.png', spanPx: 27.47, restCanvasDeg: 10.58, ax: 0.5571, ay: 0.6137 },
] as const;

function resolveChalkjawParts(project: CreatureProject): ChalkjawModularParts | null {
  if (!isChalkjawModularProject(project)) return null;
  const ms = project.anatomy.modularSprites;
  const load = (file: string) =>
    getOrLoadSpriteImage(
      `modular:${project.id}:${file}`,
      API_ROUTES.PROJECT_SPRITE_FILE(project.id, file),
    );
  const headClosed = load(ms?.headClosedFile || 'ChalkjawHeadClosed.png');
  const headOpen = load(ms?.headOpenFile || 'ChalkjawHeadOpen.png');
  const fallbackPlateImg = load(ms?.carapacePlateFile || 'ChalkjawPlate.png');
  const ribcage = load('ChalkjawRibcage.png');
  const clawFoot = load(ms?.clawFootFile || 'ChalkjawClawFoot.png');
  const tailTip = load(ms?.tailTipFile || 'ChalkjawTailTip.png');

  const loadedBodySegs: HTMLImageElement[] = [];
  for (const spec of CHALKJAW_BODY_SEG_SPECS) {
    const img = load(spec.file);
    if (img) loadedBodySegs.push(img);
  }
  const bodySegments =
    loadedBodySegs.length === CHALKJAW_BODY_SEG_SPECS.length ? loadedBodySegs : [];

  const loadedTailSegs: HTMLImageElement[] = [];
  for (const spec of CHALKJAW_TAIL_SEG_SPECS) {
    const img = load(spec.file);
    if (img) loadedTailSegs.push(img);
  }
  const tailSegments =
    loadedTailSegs.length === CHALKJAW_TAIL_SEG_SPECS.length ? loadedTailSegs : [];

  const plateFiles = ms?.carapacePlateFiles ?? [];
  const loadedPlates: HTMLImageElement[] = [];
  let platesStillLoading = false;
  for (const pf of plateFiles) {
    const img = load(pf);
    if (img) {
      loadedPlates.push(img);
    } else if (spriteLoadingSet.has(`modular:${project.id}:${pf}`)) {
      platesStillLoading = true;
    }
  }
  const plates =
    plateFiles.length > 0 && loadedPlates.length === plateFiles.length ? loadedPlates : [];

  if (!headClosed || !headOpen || !clawFoot || !tailTip) return null;
  if (plateFiles.length > 0 && platesStillLoading && !fallbackPlateImg && bodySegments.length === 0)
    return null;
  const plate =
    fallbackPlateImg ??
    loadedPlates[Math.floor(loadedPlates.length / 2)] ??
    loadedPlates[0] ??
    null;
  if (!plate && bodySegments.length === 0) return null;
  return {
    headClosed,
    headOpen,
    plate: plate ?? bodySegments[2],
    plates,
    ribcage,
    bodySegments,
    tailSegments,
    clawFoot,
    tailTip,
  };
}

export function isProjectFlier(project: CreatureProject): boolean {
  if (project.tier === 'fisobs-item') return false;
  if (project.anatomy.locomotionRig?.skeletonRig) {
    return project.anatomy.locomotionRig.skeletonRig === 'flier';
  }
  if (project.tier === 'fisobs-creature') {
    return (
      project.fisobsCreature.creatureFormula.canFly ||
      project.fisobsCreature.aiConfig.patherType === 'FlierPather' ||
      project.anatomy.appendages.some((a) => a.type === 'wing')
    );
  }
  return project.anatomy.appendages.some((a) => a.type === 'wing');
}

export function computeCreatureScaleMetrics(project: CreatureProject): CreatureScaleMetrics {
  const scale = getEffectiveRenderScale(project);
  const rig = getEffectiveLocomotionRig(project);

  if (isChalkjawModularProject(project)) {
    const isSkull = rig.skeletonRig === 'skullcrawler';
    const widthPx = Math.round((isSkull ? 350 : 215) * scale);
    const heightPx = Math.round((isSkull ? 88 : 64) * scale);
    return {
      widthPx,
      heightPx,
      widthTiles: widthPx / TILE_PX,
      heightTiles: heightPx / TILE_PX,
      slugcatRatio: Math.max(widthPx, heightPx) / SLUGCAT_HEIGHT_PX,
    };
  }

  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;

  for (const c of project.anatomy.bodyChunks) {
    minX = Math.min(minX, (c.x - c.radius) * scale);
    maxX = Math.max(maxX, (c.x + c.radius) * scale);
    minY = Math.min(minY, (c.y - c.radius) * scale);
    maxY = Math.max(maxY, (c.y + c.radius) * scale);
  }
  for (const a of project.anatomy.appendages) {
    const anchor = project.anatomy.bodyChunks.find((c) => c.id === a.anchorChunkId);
    if (!anchor) continue;
    const rad =
      a.type === 'leg'
        ? (clamp(Math.abs(a.angle), 25, 155) * Math.PI) / 180
        : (a.angle * Math.PI) / 180;
    const tipX = (anchor.x + Math.cos(rad) * a.length) * scale;
    const tipY = (anchor.y + Math.sin(rad) * a.length) * scale;
    const mirrorVertical = a.symmetrical && a.type !== 'leg';
    minX = Math.min(minX, tipX);
    maxX = Math.max(maxX, tipX);
    minY = Math.min(
      minY,
      tipY,
      mirrorVertical ? (anchor.y - Math.sin(rad) * a.length) * scale : tipY,
    );
    maxY = Math.max(
      maxY,
      tipY,
      mirrorVertical ? (anchor.y - Math.sin(rad) * a.length) * scale : tipY,
    );
  }

  if (!Number.isFinite(minX)) {
    minX = -16;
    maxX = 16;
    minY = -16;
    maxY = 16;
  }

  const widthPx = Math.max(10, maxX - minX);
  const heightPx = Math.max(10, maxY - minY);
  return {
    widthPx,
    heightPx,
    widthTiles: widthPx / TILE_PX,
    heightTiles: heightPx / TILE_PX,
    slugcatRatio: Math.max(widthPx, heightPx) / SLUGCAT_HEIGHT_PX,
  };
}

/**
 * Computes the vertical offset from local creature origin (y=0) to the bottom of its
 * standing feet (or belly if legless) so non-flying creatures stand flush on room floors.
 */
function computeGroundedRestHeight(project: CreatureProject, scaleOverride?: number): {
  standingHeight: number;
  bellyHeight: number;
} {
  const rig = getEffectiveLocomotionRig(project);
  const scale = getEffectiveRenderScale(project, scaleOverride);

  if (isChalkjawModularProject(project)) {
    if (rig.skeletonRig === 'skullcrawler') {
      // Apex 2-forelimb hauling serpent: heavy shoulders held ~52px*scale above floor
      return {
        standingHeight: clamp(Math.round(52 * scale), 26, 155),
        bellyHeight: clamp(Math.round(20 * scale), 12, 70),
      };
    }
    return {
      standingHeight: clamp(Math.round(38 * scale), 20, 125),
      bellyHeight: clamp(Math.round(16 * scale), 10, 56),
    };
  }

  let maxBelly = 12 * scale;
  for (const c of project.anatomy.bodyChunks) {
    maxBelly = Math.max(maxBelly, (c.y + c.radius) * scale);
  }

  if (rig.skeletonRig === 'serpent') {
    const h = clamp(maxBelly + 1, 10, 84);
    return { standingHeight: h, bellyHeight: h };
  }

  let maxLegDrop = 0;
  for (const a of project.anatomy.appendages) {
    if (a.type !== 'leg') continue;
    const anchor = project.anatomy.bodyChunks.find((c) => c.id === a.anchorChunkId);
    if (!anchor) continue;
    const legDeg = clamp(Math.abs(a.angle), 35, 145);
    const sinDown = Math.max(0.62, Math.sin((legDeg * Math.PI) / 180));
    const drop = (anchor.y + a.length * sinDown * 0.84) * scale;
    maxLegDrop = Math.max(maxLegDrop, drop);
  }

  const standingHeight = clamp(Math.max(maxLegDrop, maxBelly + 1), 12, 155);
  const bellyHeight = clamp(maxBelly, 10, 96);
  return { standingHeight, bellyHeight };
}

export function createCreatureSimState(
  project: CreatureProject,
  bounds: RoomPlayableBounds,
): CreatureSimState {
  const flier = isProjectFlier(project);
  const { standingHeight } = computeGroundedRestHeight(project);
  // Position creature gracefully right near Slugcat so 2x Crisp framing showcases both together
  const startX = Math.round(lerp(bounds.slugcatX, bounds.centerX, 0.72));
  const startY = flier
    ? Math.round(bounds.floorY - 125)
    : Math.round(bounds.floorY - standingHeight);
  return {
    projectId: project.id,
    time: 0,
    posX: startX,
    posY: startY,
    velX: 0,
    velY: 0,
    facing: 1,
    wingPhase: 0,
    blinkTimer: 2.6,
    blinkDuration: 0,
    lungePhase: 0,
    stunTimer: 0,
    throwClock: 0,
    blastAge: 99,
    blastX: startX,
    blastY: bounds.floorY - 12,
    chains: new Map(),
  };
}

function partitionBodyChunks(project: CreatureProject): {
  spine: BodyChunkNode[];
  satellites: Array<{ chunk: BodyChunkNode; anchorId: string | null }>;
} {
  const chunks = project.anatomy.bodyChunks;
  if (chunks.length <= 1) {
    return { spine: [...chunks], satellites: [] };
  }

  const hasHeadOrTorso = chunks.some((c) => c.role === 'head' || c.role === 'torso');
  const satelliteChunks = hasHeadOrTorso ? chunks.filter((c) => c.role === 'core') : [];
  const satIds = new Set(satelliteChunks.map((c) => c.id));
  const spinePool = chunks.filter((c) => !satIds.has(c.id));

  const adj = new Map<string, string[]>();
  for (const c of spinePool) adj.set(c.id, []);
  for (const edge of project.anatomy.chunkConnections) {
    if (adj.has(edge.fromId) && adj.has(edge.toId)) {
      adj.get(edge.fromId)!.push(edge.toId);
      adj.get(edge.toId)!.push(edge.fromId);
    }
  }

  const byId = new Map(spinePool.map((c) => [c.id, c]));
  const startNode =
    spinePool.find((c) => c.role === 'head') ??
    [...spinePool].sort((a, b) => b.x - a.x)[0];

  const ordered: BodyChunkNode[] = [];
  const visited = new Set<string>();

  if (startNode) {
    const queue = [startNode.id];
    visited.add(startNode.id);
    while (queue.length > 0) {
      const id = queue.shift()!;
      const node = byId.get(id);
      if (node) ordered.push(node);
      const neighbors = (adj.get(id) ?? []).filter((n) => !visited.has(n));
      neighbors.sort((a, b) => (byId.get(b)?.x ?? 0) - (byId.get(a)?.x ?? 0));
      for (const n of neighbors) {
        visited.add(n);
        queue.push(n);
      }
    }
  }

  for (const c of spinePool) {
    if (!visited.has(c.id)) ordered.push(c);
  }

  const satellites = satelliteChunks.map((sat) => {
    const conn = project.anatomy.chunkConnections.find(
      (e) => e.fromId === sat.id || e.toId === sat.id,
    );
    const anchorId = conn
      ? conn.fromId === sat.id
        ? conn.toId
        : conn.fromId
      : ordered[0]?.id ?? null;
    return { chunk: sat, anchorId };
  });

  return { spine: ordered, satellites };
}

export function stepCreatureSimulation(
  sim: CreatureSimState,
  project: CreatureProject,
  bounds: RoomPlayableBounds,
  options: RenderViewportOptions,
  cursor: CursorTarget,
  dtRaw: number,
  roomW: number,
  roomH: number,
): void {
  const dt = clamp(dtRaw, 0.001, 0.05) * clamp(options.animationSpeed, 0.1, 3);
  sim.time += dt;
  sim.blastAge += dt;
  if (cursor.clickPulse > 0) {
    cursor.clickPulse = Math.max(0, cursor.clickPulse - dt * 2.1);
  }

  if (sim.blinkDuration > 0) {
    sim.blinkDuration = Math.max(0, sim.blinkDuration - dt);
  } else {
    sim.blinkTimer -= dt;
    if (sim.blinkTimer <= 0) {
      sim.blinkDuration = 0.14;
      sim.blinkTimer = 2.6 + (Math.sin(sim.time * 7.3) * 0.5 + 0.5) * 2.8;
    }
  }

  if (project.tier === 'fisobs-item') {
    const speedFactor = options.animationState === 'hunt' ? 1.4 : 1.0;
    sim.throwClock += dt * speedFactor;
    return;
  }

  const flier = isProjectFlier(project);
  const rig = getEffectiveLocomotionRig(project);
  const state = options.animationState;
  const { standingHeight, bellyHeight } = computeGroundedRestHeight(project);
  const groundRestY = Math.round(bounds.floorY - standingHeight);
  const homeX = Math.round(lerp(bounds.slugcatX, bounds.centerX, 0.72));
  const homeY = flier ? Math.round(bounds.floorY - 125) : groundRestY;

  const wingFreq =
    state === 'hunt' ? 13 : state === 'move' ? 8.8 : state === 'stunned' ? 2.2 : 4.8;
  sim.wingPhase += dt * wingFreq;

  let targetX = homeX;
  let targetY = homeY;

  if (state === 'idle') {
    if (flier) {
      targetX = homeX + Math.sin(sim.time * 0.85) * 26;
      targetY = homeY + Math.sin(sim.time * 1.75) * 11;
    } else {
      targetX = homeX + Math.sin(sim.time * 0.55) * 10;
      targetY = groundRestY;
    }
    if (options.followCursor && cursor.active) {
      const dx = cursor.x - sim.posX;
      if (Math.abs(dx) > 20) sim.facing = dx >= 0 ? 1 : -1;
    }
  } else if (state === 'move') {
    if (flier) {
      const rx = Math.min(260, roomW * 0.2);
      const ry = Math.min(95, roomH * 0.13);
      targetX = homeX + Math.sin(sim.time * 0.82) * rx;
      targetY = homeY + Math.sin(sim.time * 1.64) * ry;
    } else {
      const patrolSpan = Math.min(220, roomW * 0.18) * clamp(rig.strideReach, 0.7, 1.6);
      const haulPulse =
        rig.skeletonRig === 'skullcrawler'
          ? Math.sin(sim.time * 4.8) * 11 * rig.strideReach
          : 0;
      targetX = homeX + Math.sin(sim.time * 0.75) * patrolSpan + haulPulse;
      targetY =
        rig.skeletonRig === 'biped'
          ? groundRestY - Math.abs(Math.sin(sim.time * 5.2)) * 8
          : groundRestY;
    }
    if (options.followCursor && cursor.active) {
      targetX = lerp(targetX, clamp(cursor.x, 120, roomW - 120), 0.65);
      if (flier) {
        targetY = lerp(targetY, clamp(cursor.y, 100, bounds.floorY - 40), 0.65);
      }
    }
  } else if (state === 'hunt') {
    const preyX =
      options.followCursor && cursor.active
        ? clamp(cursor.x, 100, roomW - 100)
        : options.showLanternMouse
          ? bounds.mouseX
          : bounds.slugcatX;
    const preyY =
      options.followCursor && cursor.active
        ? clamp(cursor.y, 90, bounds.floorY - 20)
        : flier
          ? bounds.mouseY - 52
          : groundRestY;

    sim.lungePhase = (sim.lungePhase + dt * (1.55 * clamp(rig.lungePower, 0.7, 1.5))) % (Math.PI * 2);
    const strike = Math.pow(Math.max(0, Math.sin(sim.lungePhase)), 3);
    const leapMul = clamp(rig.lungePower, 0.6, 2.2);
    const crouchDrop =
      rig.skeletonRig === 'skullcrawler'
        ? strike < 0.22
          ? -8 * leapMul
          : -Math.sin(strike * Math.PI) * 14 * leapMul
        : strike < 0.15
          ? 3
          : -Math.sin(strike * Math.PI) * 10 * leapMul;
    const standoffX = preyX + (sim.posX < preyX ? -135 : 135);
    const standoffY = flier ? clamp(preyY - 76, 110, bounds.floorY - 68) : groundRestY + crouchDrop;

    targetX = lerp(standoffX, preyX, strike * 0.88);
    targetY = flier ? lerp(standoffY, preyY, strike * 0.85) : groundRestY + crouchDrop;
  } else if (state === 'stunned') {
    sim.stunTimer += dt;
    targetX = homeX + Math.sin(sim.time * 42) * 3;
    targetY = Math.round(bounds.floorY - bellyHeight);
  }

  const stiffness =
    state === 'hunt' ? 11.5 : state === 'move' ? 5.2 : state === 'stunned' ? 14 : 3.6;
  const damping = state === 'hunt' ? 4.4 : 4.2;
  const ax = (targetX - sim.posX) * stiffness - sim.velX * damping;
  const ay = (targetY - sim.posY) * stiffness - sim.velY * damping;
  sim.velX += ax * dt;
  sim.velY += ay * dt;
  sim.posX = clamp(sim.posX + sim.velX * dt, 90, roomW - 90);
  sim.posY = clamp(sim.posY + sim.velY * dt, 70, bounds.floorY - 10);

  if (state !== 'idle' && state !== 'stunned' && Math.abs(sim.velX) > 12) {
    sim.facing = sim.velX >= 0 ? 1 : -1;
  } else if (state === 'hunt' && options.followCursor && cursor.active) {
    const dx = cursor.x - sim.posX;
    if (Math.abs(dx) > 12) sim.facing = dx >= 0 ? 1 : -1;
  }
}

interface WorldChunkPos {
  chunk: BodyChunkNode;
  x: number;
  y: number;
  radius: number;
}

function computeAnimatedChunks(
  project: CreatureProject,
  sim: CreatureSimState,
  options: RenderViewportOptions,
  offsetX = 0,
  offsetY = 0,
  scaleOverride?: number,
): {
  byId: Map<string, WorldChunkPos>;
  spine: WorldChunkPos[];
  satellites: Array<{ pos: WorldChunkPos; anchor: WorldChunkPos | null }>;
  bodyPitch: number;
} {
  const { spine, satellites } = partitionBodyChunks(project);
  const rig = getEffectiveLocomotionRig(project);
  const scale = getEffectiveRenderScale(project, scaleOverride);

  const flier = isProjectFlier(project);
  const state = options.animationState;
  const pitchRaw = flier
    ? clamp((sim.velY / 260) * sim.facing, -0.4, 0.4)
    : clamp((sim.velY / 380) * sim.facing, -0.16, 0.16);
  const bodyPitch = state === 'stunned' ? 0.14 : pitchRaw;
  const cosP = Math.cos(bodyPitch);
  const sinP = Math.sin(bodyPitch);

  const byId = new Map<string, WorldChunkPos>();
  const animatedSpine: WorldChunkPos[] = [];

  const undulScale = clamp(rig.bodyUndulation, 0, 2.0);
  const waveDamp = flier
    ? Math.max(0.5, undulScale)
    : rig.skeletonRig === 'skullcrawler' || rig.skeletonRig === 'serpent'
      ? Math.max(0.45, undulScale) * (state === 'idle' ? 0.55 : 0.95)
      : (state === 'idle' ? 0.32 : state === 'move' ? 0.5 : 0.65) * Math.max(0.3, undulScale);

  for (let i = 0; i < spine.length; i++) {
    const c = spine[i];
    const t = spine.length > 1 ? i / (spine.length - 1) : 0;
    const waveAmp =
      (state === 'stunned'
        ? 2.0 * Math.sin(sim.time * 48 + i * 2.1)
        : state === 'hunt'
          ? (3.0 + t * 7.2) * Math.sin(sim.time * 10.5 - i * 0.9)
          : state === 'move'
            ? (2.2 + t * 6.5) * Math.sin(sim.time * 6.8 - i * 0.82)
            : (1.0 + t * 3.2) * Math.sin(sim.time * 3.0 - i * 0.68)) * waveDamp;

    // For procedural Skullcrawler, rear serpentine chunks (i >= 2) drop smoothly to slither low along floor
    const skullHindSlither =
      rig.skeletonRig === 'skullcrawler' && i >= 2
        ? ((i - 1) / Math.max(1, spine.length - 2)) * 20 * scale
        : 0;

    const lx = c.x * scale;
    const ly = c.y * scale + waveAmp + skullHindSlither;
    const rx = (lx * cosP - ly * sinP) * sim.facing;
    const ry = lx * sinP + ly * cosP;

    const wp: WorldChunkPos = {
      chunk: c,
      x: sim.posX + offsetX + rx,
      y: sim.posY + offsetY + ry,
      radius: Math.max(2.5, c.radius * scale),
    };
    byId.set(c.id, wp);
    animatedSpine.push(wp);
  }

  const animatedSatellites = satellites.map(({ chunk, anchorId }) => {
    const swayX = Math.sin(sim.time * 3.6) * 2.8;
    const swayY = Math.cos(sim.time * 4.2) * 3.4;
    const lx = chunk.x * scale + swayX;
    const ly = chunk.y * scale + swayY;
    const rx = (lx * cosP - ly * sinP) * sim.facing;
    const ry = lx * sinP + ly * cosP;

    const wp: WorldChunkPos = {
      chunk,
      x: sim.posX + offsetX + rx,
      y: sim.posY + offsetY + ry,
      radius: Math.max(2.5, chunk.radius * scale),
    };
    byId.set(chunk.id, wp);
    return {
      pos: wp,
      anchor: anchorId ? byId.get(anchorId) ?? animatedSpine[0] ?? null : null,
    };
  });

  return { byId, spine: animatedSpine, satellites: animatedSatellites, bodyPitch };
}

function updateVerletChain(
  sim: CreatureSimState,
  chainKey: string,
  ax: number,
  ay: number,
  segments: number,
  segLen: number,
  restAngleRad: number,
  waveAmp: number,
  waveFreq: number,
  phaseOffset: number,
  gravityPull: number,
): VerletPoint[] {
  const count = Math.max(2, segments + 1);
  let pts = sim.chains.get(chainKey);

  if (!pts || pts.length !== count) {
    pts = [];
    for (let i = 0; i < count; i++) {
      pts.push({
        x: ax + Math.cos(restAngleRad) * segLen * i,
        y: ay + Math.sin(restAngleRad) * segLen * i,
      });
    }
    sim.chains.set(chainKey, pts);
  }

  pts[0].x = ax;
  pts[0].y = ay;

  for (let i = 1; i < count; i++) {
    const t = i / (count - 1);
    const wave = Math.sin(sim.time * waveFreq - i * 0.72 + phaseOffset) * waveAmp * t;
    const perpX = -Math.sin(restAngleRad);
    const perpY = Math.cos(restAngleRad);

    const desiredX = pts[i - 1].x + Math.cos(restAngleRad) * segLen + perpX * wave;
    const desiredY =
      pts[i - 1].y + Math.sin(restAngleRad) * segLen + perpY * wave + gravityPull * t;

    const follow = 0.28 + (1 - t) * 0.22;
    pts[i].x = lerp(pts[i].x, desiredX, follow);
    pts[i].y = lerp(pts[i].y, desiredY, follow);

    const dx = pts[i].x - pts[i - 1].x;
    const dy = pts[i].y - pts[i - 1].y;
    const dist = Math.hypot(dx, dy) || 0.001;
    pts[i].x = pts[i - 1].x + (dx / dist) * segLen;
    pts[i].y = pts[i - 1].y + (dy / dist) * segLen;
  }

  return pts;
}

interface RoomLightSource {
  x: number;
  y: number;
  radius: number;
  color: string;
  strength: number;
}

interface CrispEmissiveDot {
  x: number;
  y: number;
  w: number;
  h: number;
  color: string;
  haloColor?: string;
}

/**
 * Hard-edge pixel quantize + crisp 1px dark silhouette outline pass.
 * Eliminates 100% of Canvas 2D anti-aliasing halos so actors read as native Rain World pixel sprites.
 */
function quantizeAndOutlineActorBuffer(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  outlineRgb: [number, number, number],
  ditherFade?: { active: boolean },
): void {
  const img = ctx.getImageData(0, 0, w, h);
  const data = img.data;

  // Step 1: Find tight dirty bounding box + binarize alpha (<128 -> 0, >=128 -> 255)
  let minX = w;
  let minY = h;
  let maxX = -1;
  let maxY = -1;

  for (let y = 0; y < h; y++) {
    let idx = y * w * 4;
    for (let x = 0; x < w; x++, idx += 4) {
      const a = data[idx + 3];
      if (a >= 128) {
        data[idx + 3] = 255;
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      } else if (a > 0) {
        data[idx] = 0;
        data[idx + 1] = 0;
        data[idx + 2] = 0;
        data[idx + 3] = 0;
      }
    }
  }

  if (maxX < minX || maxY < minY) return;

  // Step 2: Crisp 1px dark Rain World silhouette rim on transparent 4-neighbors of opaque pixels
  const bx0 = Math.max(1, minX - 1);
  const by0 = Math.max(1, minY - 1);
  const bx1 = Math.min(w - 2, maxX + 1);
  const by1 = Math.min(h - 2, maxY + 1);
  const outlineMarks: number[] = [];

  for (let y = by0; y <= by1; y++) {
    const rowOff = y * w;
    for (let x = bx0; x <= bx1; x++) {
      const i = (rowOff + x) * 4;
      if (data[i + 3] !== 0) continue;

      const hasOpaqueNeighbor =
        data[((rowOff - w) + x) * 4 + 3] === 255 ||
        data[((rowOff + w) + x) * 4 + 3] === 255 ||
        data[(rowOff + x - 1) * 4 + 3] === 255 ||
        data[(rowOff + x + 1) * 4 + 3] === 255;

      if (hasOpaqueNeighbor) {
        outlineMarks.push(i);
      }
    }
  }

  const [or, og, ob] = outlineRgb;
  for (let k = 0; k < outlineMarks.length; k++) {
    const i = outlineMarks[k];
    data[i] = or;
    data[i + 1] = og;
    data[i + 2] = ob;
    data[i + 3] = 255;
  }

  // Optional 50% checkerboard pixel dither (for Tier 1 Vanilla baseline ghost comparison!)
  if (ditherFade?.active) {
    for (let y = by0; y <= by1; y++) {
      for (let x = bx0; x <= bx1; x++) {
        if (((x + y) & 1) === 1) {
          const i = (y * w + x) * 4;
          if (data[i + 3] === 255) {
            data[i + 3] = 0;
          }
        }
      }
    }
  }

  ctx.putImageData(img, 0, 0);
}

/**
 * Draws an opaque Rain World pixel-art appendage (Vulture/Moth feathered wings,
 * solid tapered horns/spines, scalloped solid fins, articulated legs, solid Verlet tails/tentacles).
 * All coordinates are in actor-buffer local space!
 */
function drawPixelAppendageLayer(
  ctx: CanvasRenderingContext2D,
  project: CreatureProject,
  sim: CreatureSimState,
  byId: Map<string, WorldChunkPos>,
  bufOffX: number,
  bufOffY: number,
  floorY: number,
  bodyPitch: number,
  roomColors: RainWorldPaletteColors,
  options: RenderViewportOptions,
  layer: 'far' | 'near',
  emissiveDots: CrispEmissiveDot[],
  paletteOverride?: { bodyColor: string; accentColor: string; effectColor: string },
  scaleOverride?: number,
): void {
  const pal = paletteOverride ?? project.anatomy.palette;
  const rig = getEffectiveLocomotionRig(project);
  const scale = getEffectiveRenderScale(project, scaleOverride);
  const isBio = project.anatomy.palette.pattern === 'bioluminescent';
  const farShade = layer === 'far' ? 0.44 : 0.12;

  const baseCol = mixHex(pal.bodyColor, roomColors.black, farShade);
  const darkCol = mixHex(pal.bodyColor, roomColors.black, layer === 'far' ? 0.66 : 0.46);
  const accentCol = mixHex(pal.accentColor, roomColors.black, layer === 'far' ? 0.42 : 0.04);
  const effectCol = mixHex(pal.effectColor, roomColors.black, layer === 'far' ? 0.45 : 0.08);
  const sepCol = roomColors.black;

  const toLocalX = (wx: number) => wx + bufOffX;
  const toLocalY = (wy: number) => wy + bufOffY;

  // Spine X midpoint for front-half vs rear-half opposing knee bends on 2D side-view legs
  let minChunkX = Infinity;
  let maxChunkX = -Infinity;
  for (const c of project.anatomy.bodyChunks) {
    if (c.x < minChunkX) minChunkX = c.x;
    if (c.x > maxChunkX) maxChunkX = c.x;
  }
  const spineMidX = Number.isFinite(minChunkX) ? (minChunkX + maxChunkX) * 0.5 : 0;
  const floorLocalY = toLocalY(floorY);
  let legPairIndex = 0;

  for (const app of project.anatomy.appendages) {
    const currentLegIdx = app.type === 'leg' ? legPairIndex++ : 0;
    if (!app.symmetrical && layer === 'far') continue;
    const anchor = byId.get(app.anchorChunkId);
    if (!anchor) continue;

    const ax = toLocalX(anchor.x);
    const ay = toLocalY(anchor.y);
    const sideSign = layer === 'far' ? -1 : 1;
    // IMPORTANT: Side-view 2D legs NEVER flip upward across the spine! Both near & far legs point downward.
    const effectiveAngleDeg =
      app.type === 'leg' ? clamp(Math.abs(app.angle), 28, 152) : app.angle * sideSign;
    const baseRad = (effectiveAngleDeg * Math.PI) / 180;
    const worldRad = sim.facing >= 0 ? baseRad + bodyPitch : Math.PI - baseRad - bodyPitch;

    const len = app.length * scale;
    const width = Math.max(2, app.width * scale);
    const segLen = len / Math.max(1, app.segments);
    const chainKey = `${app.id}:${layer}:${scaleOverride ?? 1}`;

    if (app.type === 'wing') {
      // REAL RAIN WORLD VULTURE / MOTH / CICADA WING:
      // Solid opaque jointed wing-arm + 6 overlapping opaque curved feather blades (ZERO translucent triangles!)
      const flap =
        options.animationState === 'stunned'
          ? -0.35
          : Math.sin(sim.wingPhase + (layer === 'far' ? 0.42 : 0));
      const flapSweep = flap * 0.64;
      const armAngle = worldRad + flapSweep * (layer === 'far' ? -0.75 : 1);
      const backDir = sim.facing >= 0 ? Math.PI : 0;

      const elbowX = ax + Math.cos(armAngle) * (len * 0.48);
      const elbowY = ay + Math.sin(armAngle) * (len * 0.48);
      const wristAngle = armAngle + (sim.facing >= 0 ? -0.22 : 0.22) * (layer === 'far' ? -1 : 1);
      const wristX = elbowX + Math.cos(wristAngle) * (len * 0.52);
      const wristY = elbowY + Math.sin(wristAngle) * (len * 0.52);

      // 6 overlapping opaque curved feather / wing-blade silhouettes fanning from wrist & elbow
      const featherCount = 6;
      for (let f = featherCount - 1; f >= 0; f--) {
        const u = f / (featherCount - 1); // 0 = outermost primary, 1 = innermost secondary
        const rootX = lerp(wristX, ax, u * 0.72);
        const rootY = lerp(wristY, ay, u * 0.72);
        const featherLen = len * (0.64 - u * 0.24) + width * 0.65;
        const featherW = Math.max(3.2, width * (0.34 - u * 0.04));

        // Fan feathers gracefully backward toward trailing edge
        const fanAngle = lerp(
          wristAngle + (sim.facing >= 0 ? 0.42 : -0.42),
          backDir + (layer === 'far' ? -0.35 : 0.35) * sim.facing,
          u,
        );
        const midFX = rootX + Math.cos(fanAngle) * (featherLen * 0.55);
        const midFY = rootY + Math.sin(fanAngle) * (featherLen * 0.55);
        const tipFX = rootX + Math.cos(fanAngle) * featherLen;
        const tipFY = rootY + Math.sin(fanAngle) * featherLen;
        const px = -Math.sin(fanAngle) * featherW;
        const py = Math.cos(fanAngle) * featherW;

        // Solid opaque curved feather blade
        ctx.beginPath();
        ctx.moveTo(rootX, rootY);
        ctx.quadraticCurveTo(midFX + px, midFY + py, tipFX, tipFY);
        ctx.quadraticCurveTo(midFX - px * 0.75, midFY - py * 0.75, rootX, rootY);
        ctx.closePath();

        ctx.fillStyle = f % 2 === 0 ? baseCol : darkCol;
        ctx.fill();
        ctx.strokeStyle = sepCol;
        ctx.lineWidth = 1.2;
        ctx.stroke();

        // Crisp opaque flat accent pixel mark near outer feather tip (Rain World Moth / Vulture markings)
        const spotX = Math.round(lerp(midFX, tipFX, 0.52));
        const spotY = Math.round(lerp(midFY, tipFY, 0.52));
        const spotCol = f % 2 === 0 ? accentCol : effectCol;
        ctx.fillStyle = spotCol;
        ctx.fillRect(spotX - 1, spotY - 1, 3, 2);

        if (isBio && layer === 'near' && f < 4) {
          emissiveDots.push({
            x: Math.round(spotX - bufOffX),
            y: Math.round(spotY - bufOffY),
            w: 2,
            h: 2,
            color: f % 2 === 0 ? pal.accentColor : pal.effectColor,
          });
        }
      }

      // Solid opaque dark wing-arm bone along leading edge
      const armPts: VerletPoint[] = [
        { x: ax, y: ay },
        { x: elbowX, y: elbowY },
        { x: wristX, y: wristY },
      ];
      drawOpaqueTaperedStrip(ctx, armPts, Math.max(4, width * 0.34), 2, darkCol, baseCol);
    } else if (app.type === 'fin') {
      // Overlapping solid opaque scalloped fin-lobes hugging body
      const pts = updateVerletChain(
        sim,
        chainKey,
        anchor.x,
        anchor.y,
        app.segments,
        segLen,
        worldRad,
        3.5,
        4.2,
        layer === 'far' ? 1.3 : 0,
        0.5,
      );
      const localPts = pts.map((p) => ({ x: toLocalX(p.x), y: toLocalY(p.y) }));
      // Draw scalloped opaque lobes along the fin edge
      for (let i = localPts.length - 1; i >= 1; i--) {
        const t = i / (localPts.length - 1);
        const lobeR = Math.max(2.5, Math.sin(t * Math.PI * 0.92) * width * 0.72 + 1.5);
        ctx.fillStyle = i % 2 === 0 ? baseCol : darkCol;
        ctx.beginPath();
        ctx.arc(localPts[i].x, localPts[i].y, lobeR, 0, Math.PI * 2);
        ctx.fill();
        // Crisp 2px pixel accent rim on outer lobe edge
        ctx.fillStyle = accentCol;
        ctx.fillRect(Math.round(localPts[i].x - 1), Math.round(localPts[i].y - lobeR + 1), 2, 2);
      }
      drawOpaqueTaperedStrip(ctx, localPts, Math.max(3, width * 0.45), 1.6, baseCol, accentCol);
    } else if (app.type === 'tail' || app.type === 'tentacle') {
      const waveAmp = app.type === 'tentacle' ? 5.2 : 3.8;
      const waveFreq = app.type === 'tentacle' ? 5.8 : 4.2;
      const pts = updateVerletChain(
        sim,
        chainKey,
        anchor.x,
        anchor.y,
        app.segments,
        segLen,
        worldRad,
        waveAmp,
        waveFreq,
        layer === 'far' ? 1.4 : 0,
        app.type === 'tentacle' ? 1.5 : 0.4,
      );
      const localPts = pts.map((p) => ({ x: toLocalX(p.x), y: toLocalY(p.y) }));
      const baseHalf = app.type === 'tail' ? Math.max(3.5, width * 0.65) : Math.max(2.4, width * 0.45);
      const tipHalf = app.type === 'tail' ? 1.4 : 1.0;

      // Solid opaque tapered pixel ribbon (NEVER a thin wireframe stick!)
      drawOpaqueTaperedStrip(ctx, localPts, baseHalf, tipHalf, baseCol, darkCol);

      // Crisp segmented pixel color bands/nodes along tail/tentacle
      for (let i = 1; i < localPts.length; i++) {
        if (app.type === 'tail' && i % 2 === 0) {
          ctx.fillStyle = accentCol;
          const bw = Math.max(2, Math.round((1 - i / localPts.length) * baseHalf * 1.1));
          ctx.fillRect(
            Math.round(localPts[i].x - bw / 2),
            Math.round(localPts[i].y - bw / 2),
            bw,
            Math.max(2, bw - 1),
          );
        }
      }

      // Crisp 2x2 glowing pixel tip dot
      const tip = localPts[localPts.length - 1];
      ctx.fillStyle = app.type === 'tentacle' ? effectCol : accentCol;
      ctx.fillRect(Math.round(tip.x - 1), Math.round(tip.y - 1), 2, 2);
      if (isBio && layer === 'near') {
        emissiveDots.push({
          x: Math.round(pts[pts.length - 1].x),
          y: Math.round(pts[pts.length - 1].y),
          w: 2,
          h: 2,
          color: app.type === 'tentacle' ? pal.effectColor : pal.accentColor,
        });
      }
    } else if (app.type === 'leg') {
      // Serpent rig is strictly limbless; Skullcrawler renders ONLY front forelimbs (zero hind legs!)
      if (rig.skeletonRig === 'serpent') continue;
      const isFrontHalf = anchor.chunk.x >= spineMidX;
      if (rig.skeletonRig === 'skullcrawler' && !isFrontHalf && currentLegIdx > 0) continue;

      // 2D side-view Rain World leg: BOTH near (layer='near') and far (layer='far') point DOWNWARD
      // beneath the belly, with far-side darker shading, subtle hip depth shift, alternating tripod
      // walking gait, and analytical 2-bone IK (front-half knees bend forward, rear-half backward).
      const flier = isProjectFlier(project);
      const isFar = layer === 'far';
      const isSkullArm = rig.skeletonRig === 'skullcrawler';
      const hipX = ax + (isFar ? -sim.facing * 4 * scale : 0);
      const hipY = ay + (isFar ? -2 * scale : 1 * scale);

      const armReachMul = clamp(rig.strideReach, 0.6, 2.0);
      const lenA = Math.max(5, len * 0.52);
      const lenB = Math.max(5, len * 0.54);
      const maxReach = (lenA + lenB) * 0.94;

      const state = options.animationState;
      const tripodPhase =
        isSkullArm && state === 'hunt'
          ? isFar
            ? 0.35
            : 0
          : (currentLegIdx % 2 === 0 ? 0 : Math.PI) + (isFar ? Math.PI : 0);
      const moveSpeedFactor = clamp(Math.abs(sim.velX) / 55, 0, 1.35);
      const gaitFreq = state === 'hunt' ? 12.5 : state === 'move' ? 8.2 : 2.6;
      const phase = sim.time * gaitFreq + tripodPhase;

      const strideAmp =
        flier || state === 'stunned'
          ? 2.2
          : state === 'idle'
            ? (2.2 + moveSpeedFactor * 6) * armReachMul
            : (state === 'hunt' ? 12.5 : 9.0) * armReachMul * Math.max(0.45, moveSpeedFactor);
      const liftAmp =
        flier || state === 'stunned'
          ? 0
          : state === 'idle'
            ? moveSpeedFactor * 3.5
            : state === 'hunt'
              ? 9.5 * clamp(rig.lungePower, 0.7, 1.8)
              : 6.5;

      const swingForward = Math.cos(phase) * strideAmp * sim.facing;
      const swingLift = Math.max(0, Math.sin(phase)) * liftAmp;

      const forwardBias = isSkullArm ? sim.facing * 22 * armReachMul * scale : 0;
      const stanceX = hipX + Math.cos(worldRad) * (len * 0.68) + forwardBias + swingForward;
      // Plant feet flush onto floorLocalY for grounded creatures; tuck downward beneath belly for fliers
      const rawFootY =
        flier || state === 'stunned'
          ? hipY + Math.max(6, Math.sin(worldRad) * (len * 0.85)) - swingLift
          : Math.min(floorLocalY - 1, hipY + maxReach) - swingLift;
      const stanceY = Math.max(hipY + 4, rawFootY);

      // Analytical 2-bone IK clamped strictly inside reach so knees never hyper-extend straight
      let fdx = stanceX - hipX;
      let fdy = stanceY - hipY;
      let dist = Math.hypot(fdx, fdy);
      if (dist < 3) {
        fdx = 0;
        fdy = 3;
        dist = 3;
      } else if (dist > maxReach) {
        const s = maxReach / dist;
        fdx *= s;
        fdy *= s;
        dist = maxReach;
      }

      const footX = hipX + fdx;
      const footY = hipY + fdy;
      const dirAngle = Math.atan2(fdy, fdx);
      const cosKnee = clamp((lenA * lenA + dist * dist - lenB * lenB) / (2 * lenA * dist), -1, 1);
      const bendAngle = Math.max(0.24, Math.acos(cosKnee));
      // Front-half knees bend forward along facing; rear-half knees bend backward!
      const bendSign = (isFrontHalf ? -1 : 1) * (sim.facing >= 0 ? 1 : -1);
      const thighAngle = dirAngle + bendSign * bendAngle;
      const kneeX = hipX + Math.cos(thighAngle) * lenA;
      const kneeY = hipY + Math.sin(thighAngle) * lenA;

      const legFill = isFar ? mixHex(pal.bodyColor, roomColors.black, 0.56) : baseCol;
      const legShade = isFar ? mixHex(pal.bodyColor, roomColors.black, 0.78) : darkCol;
      const legClaw = isFar ? mixHex(pal.accentColor, roomColors.black, 0.55) : accentCol;

      // Articulated 2-segment solid opaque pixel leg (thigh -> knee -> shin -> claw)
      drawOpaqueTaperedStrip(
        ctx,
        [
          { x: hipX, y: hipY },
          { x: kneeX, y: kneeY },
          { x: footX, y: footY },
        ],
        Math.max(2.6, width * 0.48),
        1.6,
        legFill,
        legShade,
      );
      // Crisp 2px pixel claw / foot pad
      ctx.fillStyle = legClaw;
      ctx.fillRect(Math.round(footX - 1), Math.round(footY - 1), 2, 2);
    } else if (app.type === 'antenna') {
      // Solid opaque tapered dark feeler (2.5px base -> 1px tip) with 2x2 glowing pixel tip dot
      const twitch = Math.sin(sim.time * 6.5 + (layer === 'far' ? 1.7 : 0)) * 0.15;
      const aRad = worldRad + twitch;
      const midX = ax + Math.cos(aRad - 0.25 * sim.facing) * (len * 0.52);
      const midY = ay + Math.sin(aRad - 0.25 * sim.facing) * (len * 0.52);
      const tipX = ax + Math.cos(aRad) * len;
      const tipY = ay + Math.sin(aRad) * len;

      drawOpaqueTaperedStrip(
        ctx,
        [
          { x: ax, y: ay },
          { x: midX, y: midY },
          { x: tipX, y: tipY },
        ],
        Math.max(1.8, width * 0.45),
        0.9,
        darkCol,
        baseCol,
      );
      ctx.fillStyle = accentCol;
      ctx.fillRect(Math.round(tipX - 1), Math.round(tipY - 1), 2, 2);
      if (isBio && layer === 'near') {
        emissiveDots.push({
          x: Math.round(tipX - bufOffX),
          y: Math.round(tipY - bufOffY),
          w: 2,
          h: 2,
          color: pal.accentColor,
        });
      }
    } else {
      // horn / spike: solid curved opaque tapered chitin horn / dorsal spine
      const perpX = -Math.sin(worldRad);
      const perpY = Math.cos(worldRad);
      const midX = ax + Math.cos(worldRad) * (len * 0.52) + perpX * (len * 0.12) * sideSign;
      const midY = ay + Math.sin(worldRad) * (len * 0.52) + perpY * (len * 0.12) * sideSign;
      const tipX = ax + Math.cos(worldRad) * len;
      const tipY = ay + Math.sin(worldRad) * len;
      const baseHalf = clamp(width * 0.55, 2, 5.5);

      ctx.beginPath();
      ctx.moveTo(ax + perpX * baseHalf, ay + perpY * baseHalf);
      ctx.quadraticCurveTo(midX + perpX * (baseHalf * 0.45), midY + perpY * (baseHalf * 0.45), tipX, tipY);
      ctx.quadraticCurveTo(midX - perpX * (baseHalf * 0.35), midY - perpY * (baseHalf * 0.35), ax - perpX * baseHalf, ay - perpY * baseHalf);
      ctx.closePath();

      ctx.fillStyle = app.type === 'spike' ? accentCol : darkCol;
      ctx.fill();

      // Crisp pixel highlight at horn tip
      ctx.fillStyle = accentCol;
      ctx.fillRect(Math.round(tipX - 1), Math.round(tipY - 1), 2, 2);
    }
  }
}

/** Draws an opaque, smoothly tapering polygon strip along a polyline (zero wireframe lines!). */
function drawOpaqueTaperedStrip(
  ctx: CanvasRenderingContext2D,
  pts: VerletPoint[],
  startHalfW: number,
  endHalfW: number,
  fillCol: string,
  shadeCol: string,
): void {
  if (pts.length < 2) return;
  const left: VerletPoint[] = [];
  const right: VerletPoint[] = [];

  for (let i = 0; i < pts.length; i++) {
    const t = i / (pts.length - 1);
    const prev = pts[Math.max(0, i - 1)];
    const next = pts[Math.min(pts.length - 1, i + 1)];
    const dx = next.x - prev.x;
    const dy = next.y - prev.y;
    const mag = Math.hypot(dx, dy) || 1;
    const nx = -dy / mag;
    const ny = dx / mag;
    const hw = lerp(startHalfW, endHalfW, t);
    left.push({ x: pts[i].x + nx * hw, y: pts[i].y + ny * hw });
    right.push({ x: pts[i].x - nx * hw, y: pts[i].y - ny * hw });
  }

  ctx.beginPath();
  ctx.moveTo(left[0].x, left[0].y);
  for (let i = 1; i < left.length; i++) ctx.lineTo(left[i].x, left[i].y);
  for (let i = right.length - 1; i >= 0; i--) ctx.lineTo(right[i].x, right[i].y);
  ctx.closePath();
  ctx.fillStyle = fillCol;
  ctx.fill();

  // Subtle dark underside band for 2-tone Rain World cel pixel volume
  ctx.beginPath();
  ctx.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
  for (let i = right.length - 1; i >= 0; i--) ctx.lineTo(right[i].x, right[i].y);
  ctx.closePath();
  ctx.fillStyle = shadeCol;
  ctx.fill();
}

/**
 * Draws the 100% opaque solid organic Rain World body silhouette, sculpted snout/jaws,
 * flat 2-tone cel shading, crisp pixel markings (NO spine wireframe!), solid angler-lure
 * stalk + pixelated lantern orb, crisp `bodyAtlas` PNG, and 2x2/3x3 pixel eyes.
 */
function drawPixelCreatureBody(
  ctx: CanvasRenderingContext2D,
  project: CreatureProject,
  sim: CreatureSimState,
  spine: WorldChunkPos[],
  satellites: Array<{ pos: WorldChunkPos; anchor: WorldChunkPos | null }>,
  byId: Map<string, WorldChunkPos>,
  bufOffX: number,
  bufOffY: number,
  roomColors: RainWorldPaletteColors,
  options: RenderViewportOptions,
  cursor: CursorTarget,
  roomLights: RoomLightSource[],
  emissiveDots: CrispEmissiveDot[],
  paletteOverride?: { bodyColor: string; accentColor: string; eyeColor: string; effectColor: string },
  scaleOverride?: number,
): void {
  if (spine.length === 0) return;

  const pal = paletteOverride ?? project.anatomy.palette;
  const pattern = project.anatomy.palette.pattern;
  const dark = options.darkness;
  const isStunFlash = options.animationState === 'stunned' && Math.sin(sim.time * 38) > 0.35;

  const baseBody = isStunFlash
    ? '#f8fafc'
    : mixHex(pal.bodyColor, roomColors.black, 0.14 + dark * 0.14);
  const underShadow = isStunFlash
    ? '#cbd5e1'
    : mixHex(pal.bodyColor, roomColors.black, 0.52 + dark * 0.18);
  const dorsalHighlight = isStunFlash
    ? '#ffffff'
    : mixHex(pal.bodyColor, roomColors.sunlight, 0.34 * (1 - dark * 0.5));
  const accentFlat = pal.accentColor;
  const effectFlat = pal.effectColor;

  const lx = (wx: number) => wx + bufOffX;
  const ly = (wy: number) => wy + bufOffY;

  interface SpineSample {
    x: number;
    y: number;
    r: number;
    nx: number;
    ny: number;
    tx: number;
    ty: number;
    t: number;
  }

  const samples: SpineSample[] = [];
  if (spine.length === 1) {
    const c = spine[0];
    ctx.beginPath();
    ctx.arc(lx(c.x), ly(c.y), c.radius, 0, Math.PI * 2);
    ctx.fillStyle = baseBody;
    ctx.fill();
  } else {
    const subSteps = 6;
    const rawPts: Array<{ x: number; y: number; r: number }> = [];

    for (let i = 0; i < spine.length - 1; i++) {
      const p0 = spine[Math.max(0, i - 1)];
      const p1 = spine[i];
      const p2 = spine[i + 1];
      const p3 = spine[Math.min(spine.length - 1, i + 2)];

      for (let s = 0; s < subSteps; s++) {
        const u = s / subSteps;
        const u2 = u * u;
        const u3 = u2 * u;
        const x =
          0.5 *
          (2 * p1.x +
            (-p0.x + p2.x) * u +
            (2 * p0.x - 5 * p1.x + 4 * p2.x - p3.x) * u2 +
            (-p0.x + 3 * p1.x - 3 * p2.x + p3.x) * u3);
        const y =
          0.5 *
          (2 * p1.y +
            (-p0.y + p2.y) * u +
            (2 * p0.y - 5 * p1.y + 4 * p2.y - p3.y) * u2 +
            (-p0.y + 3 * p1.y - 3 * p2.y + p3.y) * u3);
        const r = lerp(p1.radius, p2.radius, u);
        rawPts.push({ x: lx(x), y: ly(y), r });
      }
    }
    const last = spine[spine.length - 1];
    rawPts.push({ x: lx(last.x), y: ly(last.y), r: last.radius });

    for (let i = 0; i < rawPts.length; i++) {
      const prev = rawPts[Math.max(0, i - 1)];
      const next = rawPts[Math.min(rawPts.length - 1, i + 1)];
      const dx = next.x - prev.x;
      const dy = next.y - prev.y;
      const mag = Math.hypot(dx, dy) || 1;
      samples.push({
        x: rawPts[i].x,
        y: rawPts[i].y,
        r: rawPts[i].r,
        tx: dx / mag,
        ty: dy / mag,
        nx: -dy / mag,
        ny: dx / mag,
        t: i / Math.max(1, rawPts.length - 1),
      });
    }

    const headSample = samples[0];
    const tailSample = samples[samples.length - 1];
    // Forward snout direction (opposite of head->neck tangent)
    const snoutDx = -headSample.tx;
    const snoutDy = -headSample.ty;
    const snoutTipX = headSample.x + snoutDx * (headSample.r * 1.48);
    const snoutTipY = headSample.y + snoutDy * (headSample.r * 1.48);

    const buildBodyHullPath = () => {
      ctx.beginPath();
      // Sculpted predator snout/head mask instead of a plain circle!
      ctx.moveTo(snoutTipX, snoutTipY);
      ctx.quadraticCurveTo(
        headSample.x + snoutDx * (headSample.r * 0.7) + headSample.nx * (headSample.r * 1.05),
        headSample.y + snoutDy * (headSample.r * 0.7) + headSample.ny * (headSample.r * 1.05),
        headSample.x + headSample.nx * headSample.r,
        headSample.y + headSample.ny * headSample.r,
      );
      for (let i = 1; i < samples.length; i++) {
        ctx.lineTo(
          samples[i].x + samples[i].nx * samples[i].r,
          samples[i].y + samples[i].ny * samples[i].r,
        );
      }
      // Seamless tapered tail end
      const tailDirX = tailSample.tx;
      const tailDirY = tailSample.ty;
      ctx.lineTo(
        tailSample.x + tailDirX * Math.max(3, tailSample.r * 1.15),
        tailSample.y + tailDirY * Math.max(3, tailSample.r * 1.15),
      );
      for (let i = samples.length - 1; i >= 0; i--) {
        ctx.lineTo(
          samples[i].x - samples[i].nx * samples[i].r,
          samples[i].y - samples[i].ny * samples[i].r,
        );
      }
      ctx.quadraticCurveTo(
        headSample.x + snoutDx * (headSample.r * 0.65) - headSample.nx * (headSample.r * 0.92),
        headSample.y + snoutDy * (headSample.r * 0.65) - headSample.ny * (headSample.r * 0.92),
        snoutTipX,
        snoutTipY,
      );
      ctx.closePath();
    };

    ctx.save();
    buildBodyHullPath();
    ctx.fillStyle = baseBody;
    ctx.fill();

    // Clip all cel shading & Rain World pixel markings cleanly inside the opaque body mask
    ctx.clip();

    // Flat Rain World lower-belly cel shadow band (lower flank relative to screen Y)
    ctx.beginPath();
    ctx.moveTo(samples[0].x, samples[0].y + samples[0].r * 0.15);
    for (let i = 1; i < samples.length; i++) {
      ctx.lineTo(samples[i].x, samples[i].y + samples[i].r * 0.15);
    }
    for (let i = samples.length - 1; i >= 0; i--) {
      ctx.lineTo(samples[i].x, samples[i].y + samples[i].r * 1.35);
    }
    ctx.closePath();
    ctx.fillStyle = underShadow;
    ctx.fill();

    // Crisp flat 2-3px sunlit dorsal rim highlight along top silhouette
    ctx.beginPath();
    for (let i = 0; i < samples.length; i++) {
      const upperSign = samples[i].ny <= 0 ? 1 : -1;
      const ux = samples[i].x + samples[i].nx * (samples[i].r - 1.5) * upperSign;
      const uy = samples[i].y + samples[i].ny * (samples[i].r - 1.5) * upperSign;
      if (i === 0) ctx.moveTo(ux, uy);
      else ctx.lineTo(ux, uy);
    }
    ctx.strokeStyle = dorsalHighlight;
    ctx.lineWidth = 2.5;
    ctx.stroke();

    // Authentic Rain World hard-edge pixel markings (ZERO smooth airbrush, ZERO spine wireframe!)
    if (pattern === 'striped') {
      for (let i = 2; i < samples.length - 2; i += 4) {
        const s = samples[i];
        const bandW = Math.max(2.5, s.r * 0.36);
        ctx.strokeStyle = accentFlat;
        ctx.lineWidth = bandW;
        ctx.beginPath();
        ctx.moveTo(s.x + s.nx * (s.r * 1.15), s.y + s.ny * (s.r * 1.15));
        ctx.lineTo(s.x - s.nx * (s.r * 0.45), s.y - s.ny * (s.r * 0.45));
        ctx.stroke();
      }
    } else if (pattern === 'spotted') {
      for (let i = 2; i < samples.length - 2; i += 3) {
        const s = samples[i];
        const side = i % 2 === 0 ? 0.36 : -0.28;
        const sx = Math.round(s.x + s.nx * s.r * side);
        const sy = Math.round(s.y + s.ny * s.r * side);
        const sz = Math.max(2, Math.round(s.r * 0.34));
        ctx.fillStyle = i % 6 === 0 ? effectFlat : accentFlat;
        ctx.fillRect(sx - Math.floor(sz / 2), sy - Math.floor(sz / 2), sz, Math.max(2, sz - 1));
      }
    } else if (pattern === 'gradient') {
      // Crisp 2x2 ordered Bayer pixel dithering from head accent into body color!
      for (let i = 0; i < samples.length; i++) {
        const s = samples[i];
        if (s.t > 0.62) break;
        const density = 1 - s.t / 0.62;
        const minX = Math.floor(s.x - s.r);
        const maxX = Math.ceil(s.x + s.r);
        const minY = Math.floor(s.y - s.r);
        const maxY = Math.ceil(s.y + s.r);
        ctx.fillStyle = accentFlat;
        for (let py = minY; py <= maxY; py += 2) {
          for (let px = minX; px <= maxX; px += 2) {
            const bayer = ((px & 2) >> 1) * 0.25 + ((py & 2) >> 1) * 0.5;
            if (density > bayer + 0.1) {
              ctx.fillRect(px, py, 2, 2);
            }
          }
        }
      }
    } else if (pattern === 'bioluminescent') {
      // Rain World Cyan Lizard / Glow-creature style:
      // Crisp 3x2 dorsal bio-nodes & spaced 2px gill bars (NO thin laser wire down the spine!)
      for (let i = 2; i < samples.length - 2; i += 4) {
        const s = samples[i];
        const upperSign = s.ny <= 0 ? 1 : -1;
        // Dorsal glowing pixel node
        const dx = Math.round(s.x + s.nx * (s.r * 0.42) * upperSign);
        const dy = Math.round(s.y + s.ny * (s.r * 0.42) * upperSign);
        const col = i % 8 === 2 ? accentFlat : effectFlat;
        ctx.fillStyle = col;
        ctx.fillRect(dx - 1, dy - 1, 3, 2);

        // Subtle flank pixel gill dash
        const gx = Math.round(s.x - s.nx * (s.r * 0.22) * upperSign);
        const gy = Math.round(s.y - s.ny * (s.r * 0.22) * upperSign);
        ctx.fillStyle = accentFlat;
        ctx.fillRect(gx - 1, gy, 2, 2);

        emissiveDots.push({
          x: Math.round(dx - bufOffX),
          y: Math.round(dy - bufOffY),
          w: 2,
          h: 2,
          color: col,
        });
      }

      // Register Room LightSource to illuminate Shaded Citadel brickwork behind the creature!
      const midChunk = spine[Math.floor(spine.length / 2)];
      roomLights.push({
        x: midChunk.x,
        y: midChunk.y,
        radius: Math.max(135, midChunk.radius * 9.5),
        color: pal.effectColor,
        strength: 0.72,
      });
    }

    ctx.restore();
  }

  // 2. Solid opaque curved stalk + crisp pixelated lantern orb for tethered `core` lures
  for (const { pos, anchor } of satellites) {
    const px = lx(pos.x);
    const py = ly(pos.y);

    if (anchor) {
      const ax = lx(anchor.x);
      const ay = ly(anchor.y);
      const midX = (ax + px) * 0.5;
      const midY = Math.min(ay, py) - 13;
      // Solid opaque dark curved esca stalk (3px at crest -> 1.8px at lure bulb)
      drawOpaqueTaperedStrip(
        ctx,
        [
          { x: ax, y: ay },
          { x: midX, y: midY },
          { x: px, y: py },
        ],
        2.6,
        1.5,
        underShadow,
        roomColors.black,
      );
    }

    // Crisp pixelated glowing angler-lure orb (dark calyx cap + pixel halo + white-hot core)
    const r = Math.max(3, Math.round(pos.radius));
    ctx.fillStyle = accentFlat;
    ctx.beginPath();
    ctx.arc(Math.round(px), Math.round(py), r, 0, Math.PI * 2);
    ctx.fill();

    // White-hot crisp 4x4 pixel lantern center
    ctx.fillStyle = '#ffffff';
    const coreSz = Math.max(2, Math.round(r * 0.7));
    ctx.fillRect(
      Math.round(px - coreSz / 2),
      Math.round(py - coreSz / 2),
      coreSz,
      coreSz,
    );

    // Punches a dramatic warm/cyan light hole into the Shaded Citadel darkness veil!
    roomLights.push({
      x: pos.x,
      y: pos.y,
      radius: Math.max(165, pos.radius * 24),
      color: pal.accentColor,
      strength: 1.0,
    });

    emissiveDots.push({
      x: Math.round(pos.x),
      y: Math.round(pos.y),
      w: coreSz,
      h: coreSz,
      color: '#ffffff',
      haloColor: pal.accentColor,
    });
  }

  // 3. Real `bodyAtlas` PNG Compositing (crisp pixel-native)
  if (options.showBodyAtlas) {
    const atlasImg = resolveBodyAtlasImage(project);
    if (atlasImg) {
      const attachTarget =
        project.tier === 'cwt-variant' ? project.cwtVariant.singlePngSprite.attachTarget : 'head';
      const targetChunk =
        attachTarget === 'tail'
          ? spine[spine.length - 1]
          : attachTarget === 'spine' || attachTarget === 'body'
            ? spine[Math.floor(spine.length / 2)]
            : spine[0];
      const ppuLock = getEffectiveLocomotionRig(project).ppuLock !== false;
      const spriteScale = ppuLock
        ? 1.0
        : (project.tier === 'cwt-variant' ? project.cwtVariant.singlePngSprite.scale : 0.65) *
          (scaleOverride ?? 1);

      const nextChunk = spine[Math.min(spine.length - 1, 1)] ?? targetChunk;
      const rot =
        targetChunk !== nextChunk
          ? Math.atan2(targetChunk.y - nextChunk.y, targetChunk.x - nextChunk.x)
          : 0;

      ctx.save();
      ctx.imageSmoothingEnabled = false;
      ctx.translate(Math.round(lx(targetChunk.x)), Math.round(ly(targetChunk.y)));
      ctx.rotate(rot);
      if (sim.facing < 0) ctx.scale(1, -1);
      const drawW = ppuLock ? atlasImg.width : Math.max(8, Math.round(atlasImg.width * spriteScale));
      const drawH = ppuLock ? atlasImg.height : Math.max(8, Math.round(atlasImg.height * spriteScale));
      ctx.drawImage(atlasImg, -Math.round(drawW / 2), -Math.round(drawH / 2), drawW, drawH);
      ctx.restore();
    }
  }

  // 4. Crisp 2x2 / 3x3 Solid Pixel Eyes with 1px Dark Socket
  const head = byId.get(spine[0].chunk.id) ?? spine[0];
  if (head) {
    let lookDx = sim.facing * 20;
    let lookDy = 0;
    if (options.followCursor && cursor.active) {
      lookDx = cursor.x - head.x;
      lookDy = cursor.y - head.y;
    }
    const lookMag = Math.hypot(lookDx, lookDy) || 1;
    const ex = Math.round(lx(head.x) + (lookDx / lookMag) * (head.radius * 0.34));
    const ey = Math.round(ly(head.y) + (lookDy / lookMag) * (head.radius * 0.22) - head.radius * 0.14);
    const eyeSz = head.radius >= 11 ? 3 : 2;

    const blinking = sim.blinkDuration > 0 && options.animationState !== 'hunt';
    if (options.animationState === 'stunned') {
      // Crisp pixel 'X' eye
      ctx.fillStyle = roomColors.black;
      ctx.fillRect(ex - 2, ey - 2, 5, 5);
      ctx.fillStyle = pal.eyeColor;
      ctx.fillRect(ex - 1, ey - 1, 1, 1);
      ctx.fillRect(ex + 1, ey - 1, 1, 1);
      ctx.fillRect(ex, ey, 1, 1);
      ctx.fillRect(ex - 1, ey + 1, 1, 1);
      ctx.fillRect(ex + 1, ey + 1, 1, 1);
    } else if (blinking) {
      ctx.fillStyle = roomColors.black;
      ctx.fillRect(ex - 1, ey, 3, 1);
    } else {
      // 1px dark eye socket
      ctx.fillStyle = roomColors.black;
      ctx.fillRect(ex - 1, ey - 1, eyeSz + 2, eyeSz + 2);
      // Solid bright pixel eye square
      ctx.fillStyle = pal.eyeColor;
      ctx.fillRect(ex, ey, eyeSz, eyeSz);

      emissiveDots.push({
        x: Math.round(ex - bufOffX),
        y: Math.round(ey - bufOffY),
        w: eyeSz,
        h: eyeSz,
        color: pal.eyeColor,
      });
    }
  }
}

// ============================================================================
// Hand-Crafted Crisp Pixel-Art Survivor Slugcat (~24x38) & Lantern Mouse (~18x12)
// ============================================================================

/**
 * Iconic Rain World Survivor Slugcat bitmap (facing RIGHT; mirrored cleanly when facing left).
 * Legend: '.' transparent | 'O' crisp 1px dark rim | 'W' pure white Survivor body | 'S' soft belly shadow
 * Width: 26 px, Height: 38 px (exact 1:1 Rain World native scale at 1 tile = 20px).
 */
const SLUGCAT_SPRITE_ROWS: readonly string[] = [
  '.............OO..OO.......',
  '............OWO..OWO......',
  '............OWO..OWO......',
  '............OWO..OWO......',
  '............OWO..OWO......',
  '............OWOOOOOO......',
  '...........OWWWWWWWWO.....',
  '..........OWWWWWWWWWWO....',
  '..........OWWWWWWWWWWO....',
  '..........OWWWWWWWWWWO....',
  '..........OWWWWWWWWWWO....',
  '..........OWWWWWWWWWWO....',
  '..........OWWWWWWWWWWO....',
  '...........OWWWWWWWWO.....',
  '............OWWWWWWO......',
  '...........OWWWWWWWWO.....',
  '..........OWWWWWWWWWWO....',
  '..........OWWWWWWWWWWWO...',
  '.........OWWWWWWWWWWWWO...',
  '.........OWWWWWWWWWWWWO...',
  '.........OWWWWWWWWWWWWO...',
  '.........OWWWWWWWWWWWWO...',
  '........OWWWWWWWWWWWWO....',
  '........OWWWWWWWWWWWWO....',
  '.......OWWWWWWWWWWWWWWO...',
  '......OWWWWWWWWWWWWWWO....',
  '.....OWWWWWWWWWWWWWWWWO...',
  '....OWWWWSWWWWWWWWWWWWO...',
  '...OWWWWSWWWWWWWWWWWSWO...',
  '..OWWWWSWWWWWWWWWWWWSWO...',
  '.OWWWWSOWWWWWWWWWWWWSO....',
  'OWWWWSO.OWWWWWWWWWWSO.....',
  'OWWWO...OWWWSOOOWWWO......',
  '.OOO....OWWWO..OWWWO......',
  '........OWWWO..OWWWO......',
  '........OWWWO..OWWWO......',
  '........OWWWOO.OWWWOO.....',
  '........OOOOO..OOOOO......',
];

/**
 * Iconic Rain World Lantern Mouse pixel bitmap (18x12 pixels).
 * Legend: '.' transparent | 'O' dark rim | 'B' bright glowing core | 'C' cyan body | 'E' black pixel eye
 */
const LANTERN_MOUSE_ROWS: readonly string[] = [
  '....OO.OO.........',
  '...OCO.OCO........',
  '...OCOOOCO........',
  '..OCCCCCCCO.......',
  '.OCECCBBBBCO......',
  '.OCCCBBBBBBCO.....',
  '.OCCCBBBBBBCO..OO.',
  '.OCCCCBBBBCCO.OCO.',
  '..OCCCCCCCCCOOCO..',
  '...OCCCCCCCCCCO...',
  '....OO.OO.OOOO....',
  '..................',
];

function drawPixelSurvivorSlugcat(
  ctx: CanvasRenderingContext2D,
  x: number,
  floorY: number,
  lookX: number,
  lookY: number,
  time: number,
  roomColors: RainWorldPaletteColors,
  darkness: number,
  holdSpear: boolean,
): { handX: number; handY: number } {
  const facing = lookX >= x ? 1 : -1;
  const rows = SLUGCAT_SPRITE_ROWS;
  const spriteH = rows.length; // 38px
  const spriteW = rows[0].length; // 26px
  const originX = Math.round(x - 15);
  const originY = Math.round(floorY - spriteH);

  // Subtle darkness tint while staying unmistakably bright Survivor white
  const whiteCol = mixHex('#f5f7fb', roomColors.black, darkness * 0.22);
  const shadeCol = mixHex('#cfd6e2', roomColors.black, darkness * 0.28);
  const rimCol = roomColors.black;

  // Tail tip subtle 1px wag
  const tailWag = Math.round(Math.sin(time * 2.4));

  ctx.save();
  ctx.imageSmoothingEnabled = false;

  for (let r = 0; r < spriteH; r++) {
    const row = rows[r];
    for (let c = 0; c < spriteW; c++) {
      const ch = row[c];
      if (ch === '.') continue;
      // Gently sway outer tail pixels (leftmost 7 cols on rows 26..33)
      const dy = c < 7 && r >= 26 && r <= 33 ? tailWag : 0;
      const px = facing >= 0 ? originX + c : Math.round(x + 15) - c;
      const py = originY + r + dy;

      ctx.fillStyle = ch === 'W' ? whiteCol : ch === 'S' ? shadeCol : rimCol;
      ctx.fillRect(px, py, 1, 1);
    }
  }

  // Crisp 2x2 pure black Rain World eyes centered cleanly inside white face (cols 11..20)
  const blink = Math.sin(time * 0.92) > 0.985;
  const faceCenterX = Math.round(x);
  const faceCenterY = originY + 9;
  const dx = lookX - faceCenterX;
  const dy = lookY - faceCenterY;
  const mag = Math.hypot(dx, dy) || 1;
  const lookOffX = Math.round(clamp((dx / mag) * 1.1, -1, 1));
  const lookOffY = Math.round(clamp((dy / mag) * 1.0, -1, 1));

  const eyeBaseX = facing >= 0 ? faceCenterX - 1 : faceCenterX - 3;
  const eye1X = eyeBaseX + lookOffX;
  const eye2X = eyeBaseX + 4 + lookOffX;
  const eyeY = faceCenterY + lookOffY;

  ctx.fillStyle = '#07080c';
  if (blink) {
    ctx.fillRect(eye1X, eyeY + 1, 2, 1);
    ctx.fillRect(eye2X, eyeY + 1, 2, 1);
  } else {
    ctx.fillRect(eye1X, eyeY, 2, 2);
    ctx.fillRect(eye2X, eyeY, 2, 2);
  }

  const handX = Math.round(x + facing * 7);
  const handY = Math.round(originY + 21);

  // Iconic crisp 1px Rain World dark iron rebar Spear (pixel-stepped Bresenham line!)
  if (holdSpear) {
    const x0 = handX - facing * 15;
    const y0 = handY + 5;
    const x1 = handX + facing * 24;
    const y1 = handY - 8;
    const steps = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0));
    const spearDark = '#181a22';
    const spearTip = '#525866';
    for (let s = 0; s <= steps; s++) {
      const sx = Math.round(lerp(x0, x1, s / steps));
      const sy = Math.round(lerp(y0, y1, s / steps));
      ctx.fillStyle = s > steps - 5 ? spearTip : spearDark;
      ctx.fillRect(sx, sy, 1, 2);
    }
  }

  ctx.restore();
  return { handX, handY };
}

/**
 * Authentic 1:1 Vanilla Rain World Pink Lizard (~128px nose-to-tail at exact 20 px/tile PPU)
 * rendered through a dedicated crisp pixel buffer (binary alpha + 1px dark rim, zero blur)
 * so users can compare both physical scale AND texel density against Survivor (38px) and
 * Pink Lizard (128px) simultaneously.
 */
function drawPixelVanillaPinkLizard(
  targetCtx: CanvasRenderingContext2D,
  centerX: number,
  floorY: number,
  time: number,
  roomColors: RainWorldPaletteColors,
  darkness: number,
  showLabel: boolean,
): void {
  if (!lizardBufferCanvas) {
    lizardBufferCanvas = document.createElement('canvas');
    lizardBufferCanvas.width = LIZARD_BUF_W;
    lizardBufferCanvas.height = LIZARD_BUF_H;
  }
  const ctx = lizardBufferCanvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return;

  ctx.clearRect(0, 0, LIZARD_BUF_W, LIZARD_BUF_H);
  ctx.imageSmoothingEnabled = false;

  const cx = LIZARD_BUF_CX;
  const floorLocalY = LIZARD_BUF_CY + 22;
  const breath = Math.round(Math.sin(time * 2.6) * 1.1);

  // Room-harmonized Rain World Pink Lizard colors (matte charcoal body + vibrant pink mask/scales/tail)
  const fogRgb = hexToRgb(roomColors.fog);
  const blkRgb = hexToRgb(roomColors.black);
  const pinkBaseRgb = mixRgb(mixRgb(hexToRgb('#e254a6'), fogRgb, 0.16), blkRgb, 0.1 + darkness * 0.25);
  const pinkHiRgb = mixRgb(mixRgb(hexToRgb('#f594cb'), fogRgb, 0.14), blkRgb, 0.06 + darkness * 0.2);
  const pinkDarkRgb = mixRgb(hexToRgb('#9d2d6f'), blkRgb, 0.24 + darkness * 0.25);
  const pinkFill = rgbStr(pinkBaseRgb[0], pinkBaseRgb[1], pinkBaseRgb[2]);
  const pinkHi = rgbStr(pinkHiRgb[0], pinkHiRgb[1], pinkHiRgb[2]);
  const pinkDark = rgbStr(pinkDarkRgb[0], pinkDarkRgb[1], pinkDarkRgb[2]);
  const bodyFill = mixHex('#1d1b24', roomColors.black, 0.48 + darkness * 0.2);
  const bodyDark = mixHex('#100f14', roomColors.black, 0.72);
  const farLegCol = mixHex('#131218', roomColors.black, 0.74);

  // Facing LEFT toward Slugcat & Custom Creature: snout at cx - 64, tail tip at cx + 64 (exact 128px!)
  const neckX = cx - 40;
  const bodyY = floorLocalY - 14 + breath;
  const hipX = cx + 14;

  // Helper: 2-segment grounded lizard leg
  const drawLizardLeg = (
    hx: number,
    hy: number,
    fx: number,
    kneeBiasX: number,
    isFar: boolean,
  ) => {
    const kx = Math.round((hx + fx) * 0.5 + kneeBiasX);
    const ky = Math.round((hy + floorLocalY) * 0.5 - 1);
    drawOpaqueTaperedStrip(
      ctx,
      [
        { x: hx, y: hy },
        { x: kx, y: ky },
        { x: fx, y: floorLocalY - 1 },
      ],
      isFar ? 2.1 : 2.5,
      1.3,
      isFar ? farLegCol : bodyFill,
      bodyDark,
    );
    // Crisp 2x1 pink toe highlight on near legs
    ctx.fillStyle = isFar ? pinkDark : pinkFill;
    ctx.fillRect(Math.round(fx - 2), Math.round(floorLocalY - 2), 3, 1);
  };

  // 1. Far-side legs (behind torso)
  drawLizardLeg(cx - 26, bodyY + 2, cx - 35, 3, true);
  drawLizardLeg(cx + 8, bodyY + 2, cx + 17, -4, true);

  // 2. 50px tapering sinuous tail (cx + 14 -> cx + 64) with signature Pink Lizard magenta tail tip!
  const tailPts: VerletPoint[] = [];
  const tailSegs = 8;
  for (let i = 0; i <= tailSegs; i++) {
    const t = i / tailSegs;
    const tx = hipX + t * 50;
    const sway = Math.sin(time * 2.4 - t * 2.3) * 2.2 * t;
    const ty = bodyY + 2 + t * 9.5 + sway;
    tailPts.push({ x: tx, y: Math.min(floorLocalY - 2, ty) });
  }
  // Charcoal base half of tail
  drawOpaqueTaperedStrip(ctx, tailPts.slice(0, 5), 4.6, 2.8, bodyFill, bodyDark);
  // Pink-magenta rear half of tail (iconic Pink Lizard tail tip!)
  drawOpaqueTaperedStrip(ctx, tailPts.slice(3), 3.3, 1.1, pinkFill, pinkDark);
  const tipPt = tailPts[tailPts.length - 1];
  ctx.fillStyle = pinkHi;
  ctx.fillRect(Math.round(tipPt.x - 1), Math.round(tipPt.y - 1), 2, 2);

  // 3. Matte charcoal Rain World lizard torso (neckX = cx - 40 -> hipX = cx + 14)
  const torsoPts: VerletPoint[] = [
    { x: neckX, y: bodyY - 1 },
    { x: cx - 26, y: bodyY - 2 },
    { x: cx - 10, y: bodyY - 2 },
    { x: cx + 4, y: bodyY },
    { x: hipX, y: bodyY + 2 },
  ];
  drawOpaqueTaperedStrip(ctx, torsoPts, 6.2, 5.0, bodyFill, bodyDark);

  // 4. Crisp 1-2px Pink Lizard dorsal spine scales (LizardScale pips along back!)
  for (let s = 0; s < 7; s++) {
    const frac = s / 6;
    const sx = Math.round(lerp(cx - 33, cx + 9, frac));
    const sy = Math.round(lerp(bodyY - 8, bodyY - 5, frac));
    ctx.fillStyle = s % 2 === 0 ? pinkHi : pinkFill;
    ctx.fillRect(sx, sy, 2, 2);
  }

  // 5. Near-side grounded legs
  drawLizardLeg(cx - 29, bodyY + 3, cx - 39, 4, false);
  drawLizardLeg(cx + 5, bodyY + 3, cx + 13, -4, false);

  // 6. Iconic Rain World Pink Lizard Head Mask (`24x15px`, cx - 64 .. cx - 40)
  const snoutX = cx - 64;
  const headY = bodyY - 2;
  ctx.beginPath();
  ctx.moveTo(neckX + 2, headY - 6); // back crest
  ctx.lineTo(cx - 48, headY - 7); // brow ridge
  ctx.lineTo(snoutX, headY - 1); // sloped lizard snout tip
  ctx.lineTo(snoutX + 2, headY + 4); // lower jaw tip
  ctx.lineTo(cx - 46, headY + 6); // jaw corner
  ctx.lineTo(neckX + 2, headY + 4); // throat join
  ctx.closePath();
  ctx.fillStyle = pinkFill;
  ctx.fill();

  // Bright pink brow highlight ridge
  ctx.fillStyle = pinkHi;
  ctx.fillRect(cx - 56, headY - 5, 9, 2);
  ctx.fillRect(snoutX + 3, headY - 2, 6, 1);

  // Lower jaw shade & crisp 1px dark mouth slit
  ctx.fillStyle = pinkDark;
  ctx.fillRect(snoutX + 3, headY + 3, 14, 2);
  ctx.fillStyle = '#0a090e';
  ctx.fillRect(snoutX + 1, headY + 1, 16, 1);

  // Crisp 2x2 dark eye inside pink mask
  ctx.fillStyle = '#09080d';
  ctx.fillRect(cx - 50, headY - 3, 2, 2);

  // Quantize hard-edge pixel alpha + 1px dark Rain World silhouette rim!
  quantizeAndOutlineActorBuffer(ctx, LIZARD_BUF_W, LIZARD_BUF_H, blkRgb);

  const worldLeft = Math.round(centerX - LIZARD_BUF_CX);
  const worldTop = Math.round(floorY - floorLocalY);
  targetCtx.imageSmoothingEnabled = false;
  targetCtx.drawImage(lizardBufferCanvas, worldLeft, worldTop);

  if (showLabel) {
    targetCtx.save();
    targetCtx.font = 'bold 9px ui-monospace, monospace';
    targetCtx.textAlign = 'center';
    targetCtx.fillStyle = 'rgba(244, 114, 182, 0.92)';
    targetCtx.fillText('Pink Lizard · 128px (1:1)', Math.round(centerX), Math.round(floorY - 34));
    targetCtx.restore();
  }
}

function drawPixelLanternMouse(
  ctx: CanvasRenderingContext2D,
  x: number,
  floorY: number,
  time: number,
  roomColors: RainWorldPaletteColors,
  roomLights: RoomLightSource[],
  emissiveDots: CrispEmissiveDot[],
): void {
  const rows = LANTERN_MOUSE_ROWS;
  const spriteH = rows.length;
  const spriteW = rows[0].length;
  const ox = Math.round(x - spriteW / 2);
  const oy = Math.round(floorY - spriteH + 1);

  const pulse = 0.85 + 0.15 * Math.sin(time * 3.2);
  const bodyCol = '#8ee4fc';
  const coreCol = '#dcfaff';
  const rimCol = roomColors.black;

  ctx.save();
  ctx.imageSmoothingEnabled = false;
  for (let r = 0; r < spriteH; r++) {
    const row = rows[r];
    for (let c = 0; c < spriteW; c++) {
      const ch = row[c];
      if (ch === '.') continue;
      ctx.fillStyle =
        ch === 'B' ? coreCol : ch === 'C' ? bodyCol : ch === 'E' ? '#07080c' : rimCol;
      ctx.fillRect(ox + c, oy + r, 1, 1);
    }
  }
  ctx.restore();

  roomLights.push({
    x,
    y: floorY - 6,
    radius: 95,
    color: '#7ce8ff',
    strength: 0.72 * pulse,
  });

  emissiveDots.push({
    x: Math.round(x),
    y: Math.round(floorY - 6),
    w: 4,
    h: 3,
    color: '#dcfaff',
  });
}

function drawTier3ItemScene(
  ctx: CanvasRenderingContext2D,
  project: CreatureProject,
  sim: CreatureSimState,
  bounds: RoomPlayableBounds,
  handPos: { handX: number; handY: number },
  roomColors: RainWorldPaletteColors,
  options: RenderViewportOptions,
  cursor: CursorTarget,
  roomLights: RoomLightSource[],
  emissiveDots: CrispEmissiveDot[],
): { itemX: number; itemY: number } {
  const item = project.fisobsItem;
  const pal = project.anatomy.palette;
  const state = options.animationState;
  const radius = clamp(Math.round(item.radius * 1.15), 5, 22);

  let ix = handPos.handX;
  let iy = handPos.handY;
  let rot = Math.sin(sim.time * 2.5) * 0.15;

  if (state === 'move' || state === 'hunt') {
    const cycle = sim.throwClock % 2.1;
    const flightDuration = 1.25;
    const startX = handPos.handX;
    const startY = handPos.handY - 4;
    const destX =
      options.followCursor && cursor.active
        ? clamp(cursor.x, 120, 1280)
        : clamp(bounds.slugcatX + 320, 260, 1180);
    const destY = bounds.floorY - radius;

    if (cycle < flightDuration) {
      const t = cycle / flightDuration;
      const arcHeight = clamp(item.throwSpeed * 2.6, 50, 170);
      ix = lerp(startX, destX, t);
      iy = lerp(startY, destY, t) - Math.sin(t * Math.PI) * arcHeight;
      rot = t * Math.PI * 5;

      // Crisp pixel motion trail squares
      for (let k = 1; k <= 5; k++) {
        const pt = Math.max(0, t - k * 0.032);
        const tx = Math.round(lerp(startX, destX, pt));
        const ty = Math.round(lerp(startY, destY, pt) - Math.sin(pt * Math.PI) * arcHeight);
        const sz = Math.max(2, Math.round(6 - k));
        ctx.fillStyle = mixHex(pal.accentColor, '#ffffff', 0.2, 0.55 - k * 0.08);
        ctx.fillRect(tx - Math.floor(sz / 2), ty - Math.floor(sz / 2), sz, sz);
      }
    } else {
      const post = cycle - flightDuration;
      if (item.explosive && post < 0.06 && sim.blastAge > 0.6) {
        sim.blastAge = 0;
        sim.blastX = destX;
        sim.blastY = destY;
      }
      const bounceH = Math.abs(Math.sin(post * 9)) * Math.exp(-post * 4) * 30 * item.bounce;
      ix = destX + post * 22;
      iy = destY - bounceH;
      rot = post * 5;
    }
  } else if (state === 'stunned') {
    ix = bounds.centerX + Math.sin(sim.time * 22) * 3;
    iy = bounds.floorY - radius;
    rot = sim.time * 3;
  }

  // Render Tier 3 Item into actorBufferCanvas for crisp quantized pixel silhouette!
  if (!actorBufferCanvas) {
    actorBufferCanvas = document.createElement('canvas');
    actorBufferCanvas.width = ACTOR_BUF_W;
    actorBufferCanvas.height = ACTOR_BUF_H;
  }
  const actCtx = actorBufferCanvas.getContext('2d', { willReadFrequently: true });
  if (actCtx) {
    actCtx.clearRect(0, 0, ACTOR_BUF_W, ACTOR_BUF_H);
    actCtx.imageSmoothingEnabled = false;

    const spriteImg =
      (options.showBodyAtlas ? resolveBodyAtlasImage(project) : null) ??
      resolveSandboxIconImage(project);

    actCtx.save();
    actCtx.translate(ACTOR_BUF_CX, ACTOR_BUF_CY);
    actCtx.rotate(rot);
    if (spriteImg) {
      const sz = Math.round(radius * 2.4);
      actCtx.drawImage(spriteImg, -Math.round(sz / 2), -Math.round(sz / 2), sz, sz);
    } else {
      actCtx.fillStyle = mixHex(pal.bodyColor, roomColors.black, 0.14);
      actCtx.beginPath();
      actCtx.arc(0, 0, radius, 0, Math.PI * 2);
      actCtx.fill();

      actCtx.fillStyle = pal.accentColor;
      actCtx.beginPath();
      actCtx.arc(0, 0, Math.max(3, Math.round(radius * 0.55)), 0, Math.PI * 2);
      actCtx.fill();

      for (const app of project.anatomy.appendages) {
        const sides = app.symmetrical ? [-1, 1] : [1];
        for (const s of sides) {
          const rad = ((app.angle * s) * Math.PI) / 180;
          const tipX = Math.cos(rad) * Math.min(16, app.length);
          const tipY = Math.sin(rad) * Math.min(16, app.length);
          drawOpaqueTaperedStrip(
            actCtx,
            [
              { x: 0, y: 0 },
              { x: tipX, y: tipY },
            ],
            Math.max(2, app.width * 0.5),
            1,
            pal.accentColor,
            pal.bodyColor,
          );
        }
      }
    }
    actCtx.restore();

    quantizeAndOutlineActorBuffer(actCtx, ACTOR_BUF_W, ACTOR_BUF_H, hexToRgb(roomColors.black));
    ctx.drawImage(
      actorBufferCanvas,
      Math.round(ix - ACTOR_BUF_CX),
      Math.round(iy - ACTOR_BUF_CY),
    );
  }

  if (item.glowing) {
    roomLights.push({
      x: ix,
      y: iy,
      radius: clamp(item.glowRadius * 1.15, 70, 260),
      color: item.glowColor || pal.accentColor,
      strength: 0.9,
    });
    emissiveDots.push({
      x: Math.round(ix),
      y: Math.round(iy),
      w: 4,
      h: 4,
      color: '#ffffff',
      haloColor: item.glowColor || pal.accentColor,
    });
  }

  if (item.explosive && sim.blastAge < 0.52) {
    const bt = sim.blastAge / 0.52;
    const blastR = item.explosionRadius * (0.25 + bt * 0.85);
    roomLights.push({
      x: sim.blastX,
      y: sim.blastY,
      radius: blastR * 1.25,
      color: pal.effectColor || '#fbbf24',
      strength: (1 - bt) * 1.2,
    });
    ctx.save();
    ctx.strokeStyle = mixHex('#ffffff', pal.effectColor || '#fbbf24', bt, 1 - bt);
    ctx.lineWidth = Math.max(2, Math.round((1 - bt) * 4));
    ctx.beginPath();
    ctx.arc(Math.round(sim.blastX), Math.round(sim.blastY), Math.round(blastR * 0.85), 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  return { itemX: ix, itemY: iy };
}

/**
 * Hard-edge binary alpha pass without adding an extra outer stroke (used after compositing
 * already-inked modular PNGs), plus Rain World room-fog & room-black atmospheric color harmony
 * so bone armor blends naturally into every green/teal/indigo/amber Rain World palette.
 */
function finalizeModularPixelBuffer(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  roomBlackRgb: [number, number, number],
  roomFogRgb: [number, number, number],
  darkMix: number,
): void {
  const img = ctx.getImageData(0, 0, w, h);
  const data = img.data;
  const k = clamp(darkMix, 0, 0.55);
  const [br, bg, bb] = roomBlackRgb;
  const [fr, fg, fb] = roomFogRgb;

  for (let i = 0; i < data.length; i += 4) {
    const a = data[i + 3];
    if (a < 128) {
      if (a > 0) {
        data[i] = 0;
        data[i + 1] = 0;
        data[i + 2] = 0;
        data[i + 3] = 0;
      }
      continue;
    }
    data[i + 3] = 255;

    let r = data[i];
    let g = data[i + 1];
    let b = data[i + 2];
    // Preserve warm ochre OR glowing crimson predator eyes cleanly against dark rooms
    const isWarmEye =
      (r > 150 && g > 65 && g < 168 && b < 88 && r - b > 55) ||
      (r > 140 && g < 92 && b < 92 && r - g > 55);
    const luma = 0.299 * r + 0.587 * g + 0.114 * b;

    if (isWarmEye) {
      const eyeDark = k * 0.22;
      r = r + (br - r) * eyeDark;
      g = g + (bg - g) * eyeDark;
      b = b + (bb - b) * eyeDark;
    } else if (luma > 96) {
      // Rain World Vulture-mask atmospheric bone harmony: 18% room fog + 12% room black (+ darkness)
      r = r + (fr - r) * 0.18;
      g = g + (fg - g) * 0.18;
      b = b + (fb - b) * 0.18;
      const boneDark = clamp(0.12 + k * 0.65, 0, 0.55);
      r = r + (br - r) * boneDark;
      g = g + (bg - g) * boneDark;
      b = b + (bb - b) * boneDark;
    } else {
      // Matte obsidian limbs & torso harmonize deeply into room black
      const darkEff = clamp(0.16 + k * 0.58, 0, 0.62);
      r = r + (br - r) * darkEff;
      g = g + (bg - g) * darkEff;
      b = b + (bb - b) * darkEff;
    }

    data[i] = Math.round(r);
    data[i + 1] = Math.round(g);
    data[i + 2] = Math.round(b);
  }
  ctx.putImageData(img, 0, 0);
}

/**
 * Draws a single Chalkjaw quadruped climbing leg (foreleg with backward-bent elbow OR
 * digitigrade 3-segment hindleg with forward knee + backward hock) ending in the real
 * extracted `ChalkjawClawFoot.png` planted flush on `floorLocalY`.
 */
function drawChalkjawModularLeg(
  ctx: CanvasRenderingContext2D,
  hipX: number,
  hipY: number,
  floorLocalY: number,
  facing: number,
  isForeleg: boolean,
  isFar: boolean,
  gaitPhase: number,
  moveFactor: number,
  state: RenderAnimationState,
  clawFoot: HTMLImageElement,
  roomColors: RainWorldPaletteColors,
  rs: number,
  strideReach: number,
  lungePower: number,
  isSkullcrawlerArm = false,
  strictNativePpu = false,
): void {
  const reachMul = clamp(strideReach, 0.6, 2.0);
  const strideAmp =
    state === 'stunned'
      ? 2.0 * rs
      : state === 'idle'
        ? (isSkullcrawlerArm ? 3.5 : 1.6 + moveFactor * 5) * rs * reachMul
        : (isSkullcrawlerArm ? (state === 'hunt' ? 24 : 18) : state === 'hunt' ? 13 : 9.5) *
          rs *
          reachMul *
          Math.max(0.55, moveFactor);
  const liftAmp =
    state === 'stunned'
      ? 0
      : state === 'idle'
        ? moveFactor * 4 * rs
        : (isSkullcrawlerArm ? (state === 'hunt' ? 18 : 11) : state === 'hunt' ? 9.5 : 6.5) *
          rs *
          clamp(lungePower, 0.7, 1.8);

  const swingX = Math.cos(gaitPhase) * strideAmp * facing;
  const swingLift = Math.max(0, Math.sin(gaitPhase)) * liftAmp;

  // Skullcrawler muscular forelimbs reach forward ahead of shoulders to heave the serpentine body!
  const restOffX = isSkullcrawlerArm
    ? facing * (22 * reachMul) * rs
    : isForeleg
      ? facing * 18 * reachMul * rs
      : -facing * 5 * rs;
  const maxDrop = (isSkullcrawlerArm ? 60 : 48) * rs;
  const footX = hipX + restOffX + swingX;
  const footY = Math.min(floorLocalY - 1, hipY + maxDrop) - swingLift;

  // When PPU Lock is strict 1:1, NEVER shrink far claw fractionally (prevents mixels!)
  const clawScale = strictNativePpu ? 1.0 : (isFar ? 0.92 : 1.0) * rs;
  const cw = strictNativePpu ? clawFoot.width : Math.max(8, Math.round(clawFoot.width * clawScale));
  const ch = strictNativePpu ? clawFoot.height : Math.max(8, Math.round(clawFoot.height * clawScale));
  // Ankle sits cleanly at the top-left wrist of `ChalkjawClawFoot.png` (26x24 -> anchor ~(6, 5))
  const ankleX = footX - facing * Math.round(cw * 0.24);
  const ankleY = footY - Math.round(ch * 0.56);

  const limbFill = isFar
    ? mixHex('#111116', roomColors.black, 0.62)
    : mixHex('#1c1c23', roomColors.black, 0.22);
  const limbShade = isFar
    ? mixHex('#0a0a0e', roomColors.black, 0.80)
    : mixHex('#121218', roomColors.black, 0.40);
  const outlineCol = '#0d0d12';

  let jointPts: VerletPoint[];
  if (isForeleg) {
    // Upper arm sweeps BACK-DOWN to backward-pointing elbow, muscular forearm reaches FORWARD-DOWN
    const lenA = (isSkullcrawlerArm ? 30 : 23) * rs;
    const lenB = (isSkullcrawlerArm ? 30 : 25) * rs;
    const maxR = (lenA + lenB) * 0.94;
    let dx = ankleX - hipX;
    let dy = ankleY - hipY;
    let dist = Math.hypot(dx, dy);
    if (dist < 4 * rs) {
      dx = facing * 2 * rs;
      dy = 4 * rs;
      dist = 4.5 * rs;
    } else if (dist > maxR) {
      dx = (dx / dist) * maxR;
      dy = (dy / dist) * maxR;
      dist = maxR;
    }
    const dir = Math.atan2(dy, dx);
    const cosA = clamp((lenA * lenA + dist * dist - lenB * lenB) / (2 * lenA * dist), -1, 1);
    const bend = Math.max(0.42, Math.acos(cosA));
    const elbowAngle = dir + (facing >= 0 ? 1 : -1) * bend;
    const elbowX = hipX + Math.cos(elbowAngle) * lenA;
    const elbowY = hipY + Math.sin(elbowAngle) * lenA;
    jointPts = [
      { x: hipX, y: hipY },
      { x: elbowX, y: elbowY },
      { x: hipX + dx, y: hipY + dy },
    ];
  } else {
    // Digitigrade feline hindleg (used only in non-Skullcrawler quadruped mode)
    const kneeX = lerp(hipX, ankleX, 0.38) + facing * 7.5 * rs;
    const kneeY = lerp(hipY, ankleY, 0.44);
    const hockX = lerp(hipX, ankleX, 0.65) - facing * 9.5 * rs;
    const hockY = lerp(hipY, ankleY, 0.72);
    jointPts = [
      { x: hipX, y: hipY },
      { x: kneeX, y: kneeY },
      { x: hockX, y: hockY },
      { x: ankleX, y: ankleY },
    ];
  }

  const baseThick = (isSkullcrawlerArm ? 5.6 : isForeleg ? 4.6 : 5.4) * rs;
  const wristThick = (isSkullcrawlerArm ? 3.2 : 2.8) * rs;

  drawOpaqueTaperedStrip(ctx, jointPts, baseThick + 1.4, wristThick + 1.2, outlineCol, outlineCol);
  drawOpaqueTaperedStrip(ctx, jointPts, baseThick, wristThick, limbFill, limbShade);

  // Subtle dark-slate muscle ridge on near-side arm (blends organically with Body1 shoulder socket!)
  if (!isFar && jointPts.length >= 2) {
    ctx.strokeStyle = '#2d2e36';
    ctx.lineWidth = Math.max(1.0, 1.4 * rs);
    ctx.beginPath();
    ctx.moveTo(jointPts[0].x + facing * 1.0 * rs, jointPts[0].y + 1);
    ctx.lineTo(jointPts[1].x + facing * 1.0 * rs, jointPts[1].y);
    ctx.stroke();
  }

  // Mount real extracted `ChalkjawClawFoot.png` at TRUE 1:1 × rigScale pixel resolution!
  const finalAnkle = jointPts[jointPts.length - 1];
  ctx.save();
  ctx.imageSmoothingEnabled = false;
  ctx.translate(Math.round(finalAnkle.x), Math.round(finalAnkle.y));
  if (facing < 0) ctx.scale(-1, 1);
  if (swingLift > 2) ctx.rotate(-0.2);
  ctx.drawImage(
    clawFoot,
    -Math.round(cw * 0.24),
    -Math.round(ch * 0.19),
    cw,
    ch,
  );
  ctx.restore();
}

/**
 * Bespoke Modular Sprite-Rig Renderer supporting BOTH:
 *  - **Apex Skullcrawler** (`skeletonRig === 'skullcrawler'`): ZERO hind legs, ONLY 2 massive
 *    muscular clawed forelimbs hauling a heavy undulating serpentine hind body + 10-node Verlet
 *    barbed whip-tail + 4 heavy shingled bone plates + towering 1:1 native hinged skull!
 *  - **Quadruped Stalker** (`skeletonRig !== 'skullcrawler'`): 4-limb feline quadruped climber.
 * All parts scale identically by `getEffectiveLocomotionRig(project).rigScale` (0.5x..3.0x).
 */
/**
 * Generic 1:1 PPU Articulated Multi-Tail Quadruped Beast Renderer (Kyuubi & all future modular beasts!).
 * Renders full modular 2-bone IK sprite limbs (ForeUpper/Lower, HindUpper/Lower), feathered torso slices,
 * neck mane, eye-locked roaring head, and ALL `tail` appendages from `project.anatomy.appendages`
 * (e.g. 9 independent depth-layered physical tails fanning in back/front layers!).
 */
function renderModularBeastToMain(
  targetCtx: CanvasRenderingContext2D,
  project: CreatureProject,
  parts: ModularBeastParts,
  sim: CreatureSimState,
  floorY: number,
  roomColors: RainWorldPaletteColors,
  options: RenderViewportOptions,
  cursor: CursorTarget,
  emissiveDots: CrispEmissiveDot[],
): WorldChunkPos[] {
  if (!actorBufferCanvas) {
    actorBufferCanvas = document.createElement('canvas');
    actorBufferCanvas.width = ACTOR_BUF_W;
    actorBufferCanvas.height = ACTOR_BUF_H;
  }
  const actCtx = actorBufferCanvas.getContext('2d', { willReadFrequently: true });
  if (!actCtx) return [];

  actCtx.clearRect(0, 0, ACTOR_BUF_W, ACTOR_BUF_H);
  actCtx.imageSmoothingEnabled = false;

  const rig = getEffectiveLocomotionRig(project);
  const rs = getEffectiveRenderScale(project);
  const f = sim.facing >= 0 ? 1 : -1;
  const facingLeft = f < 0;
  const state = options.animationState;
  const centerWorldX = Math.round(sim.posX);
  const centerWorldY = Math.round(sim.posY);
  const bufOffX = ACTOR_BUF_CX - centerWorldX;
  const bufOffY = ACTOR_BUF_CY - centerWorldY;
  const floorLocalY = floorY + bufOffY;

  const DEG2RAD = Math.PI / 180;
  const breath = state === 'stunned' ? 0 : Math.sin(sim.time * 2.8) * 1.4 * rs;
  const moveFactor = clamp(Math.abs(sim.velX) / 55, 0, 1.3);
  const gaitFreq = state === 'hunt' ? 10.5 : state === 'move' ? 7.2 : 2.2;
  const gaitPhase = sim.time * gaitFreq;
  const strike = state === 'hunt' ? Math.pow(Math.max(0, Math.sin(sim.lungePhase)), 3) : 0;
  const flare =
    state === 'stunned' ? 0.05 : state === 'hunt' ? 1.0 : state === 'move' ? 0.45 : 0.32;
  const crouch =
    state === 'stunned' ? 16 * rs : state === 'hunt' ? (strike < 0.2 ? 4 * rs : -3 * strike * rs) : 0;
  const lungeExt = (state === 'hunt' ? strike * 9 : cursor.clickPulse * 5) * rs;

  // Derive native sprite scale automatically from head width (supports both standard & 1.62x Colossal Boss sprites!)
  const bodyScale = clamp((parts.headClosed.naturalWidth || parts.headClosed.width) / 37, 0.75, 2.5);
  const s = rs * bodyScale;

  // 5-chunk quadruped boss spine positioned strictly above floorLocalY matching exact extracted chords
  const standH = (state === 'stunned' ? 14 : 31.5) * s;
  const rumpY = floorLocalY - standH + crouch * 0.4 * bodyScale;
  const bob = state === 'move' || state === 'hunt' ? Math.sin(gaitPhase * 2) * 2.2 * s : 0;

  const rump = { x: ACTOR_BUF_CX - f * 24 * s, y: rumpY + bob * 0.5 };
  const mid = { x: rump.x + f * 16.4 * s, y: rump.y - 3.6 * s + breath * 0.6 * bodyScale + bob };
  const shld = { x: mid.x + f * 16.3 * s, y: mid.y + 0.3 * s + breath * bodyScale + bob * 0.8 + crouch * 0.4 * bodyScale };
  const neck = {
    x: shld.x + f * (15.2 * s + lungeExt * 0.45 * bodyScale),
    y: shld.y - (state === 'hunt' ? 7.2 : 4.8) * s + breath * 0.7 * bodyScale,
  };
  const head = {
    x: neck.x + f * (14.8 * s + lungeExt * 0.55 * bodyScale),
    y: neck.y - (state === 'hunt' ? 5.2 : 4.0) * s + breath * 0.5 * bodyScale,
  };

  const drawOriented = (
    src: HTMLImageElement | HTMLCanvasElement,
    px: number,
    py: number,
    ax: number,
    ayRw: number,
    rotRad: number,
    sx: number,
    sy: number,
  ) => {
    const w = Math.round(src.width * rs);
    const h = Math.round(src.height * rs);
    actCtx.save();
    actCtx.imageSmoothingEnabled = false;
    actCtx.translate(Math.round(px), Math.round(py));
    actCtx.rotate(rotRad);
    actCtx.scale(sx, sy);
    actCtx.drawImage(src, -Math.round(ax * w), -Math.round((1 - ayRw) * h), w, h);
    actCtx.restore();
  };

  const solveIkCanvas = (
    root: { x: number; y: number },
    target: { x: number; y: number },
    l1: number,
    l2: number,
    bendSign: number,
  ) => {
    const dx = target.x - root.x;
    const dy = target.y - root.y;
    const rawDist = Math.hypot(dx, dy);
    const dist = clamp(rawDist, Math.abs(l1 - l2) + 0.5, l1 + l2 - 0.25);
    const nx = rawDist > 1e-4 ? dx / rawDist : 0;
    const ny = rawDist > 1e-4 ? dy / rawDist : 1;
    const cosA = clamp((l1 * l1 + dist * dist - l2 * l2) / (2 * l1 * dist), -1, 1);
    const sinA = Math.sqrt(Math.max(0, 1 - cosA * cosA));
    // Perpendicular in Y-down canvas: (-ny, nx)
    const perpX = -ny * bendSign;
    const perpY = nx * bendSign;
    return {
      x: root.x + nx * l1 * cosA + perpX * l1 * sinA,
      y: root.y + ny * l1 * cosA + perpY * l1 * sinA,
    };
  };

  // Build N modular tails matching project.anatomy.appendages (for Kyuubi: all 9 tails!)
  const tailAppendages = project.anatomy.appendages.filter((a) => a.type === 'tail');
  const tailCount = Math.max(1, tailAppendages.length);
  const backCount = Math.ceil(tailCount / 2);

  // Interleaved back (0..backCount-1) and front (backCount..tailCount-1) fan angles in RW deg from rear horizontal
  const buildTailSpecs = () => {
    const specs: Array<{
      isBack: boolean;
      calmDeg: number;
      flareDeg: number;
      shade: number;
      lenMul: number;
      idx: number;
    }> = [];
    if (tailCount === 9) {
      const calm = [64, 46, 28, 10, -7, 55, 37, 19, 2];
      const fl = [74, 54, 34, 15, -5, 64, 44, 24, 5];
      const sh = [0.58, 0.64, 0.68, 0.64, 0.58, 0.9, 0.98, 0.95, 0.88];
      const lm = [0.98, 1.02, 1.04, 1.0, 0.95, 1.0, 1.04, 1.02, 0.96];
      for (let i = 0; i < 9; i++) {
        specs.push({
          isBack: i < 5,
          calmDeg: calm[i],
          flareDeg: fl[i],
          shade: sh[i],
          lenMul: lm[i],
          idx: i,
        });
      }
    } else {
      for (let i = 0; i < tailCount; i++) {
        const isBack = i < backCount;
        const tNorm = tailCount === 1 ? 0.5 : i / (tailCount - 1);
        const deg = lerp(70, -6, tNorm);
        specs.push({
          isBack,
          calmDeg: deg,
          flareDeg: deg + 12,
          shade: isBack ? 0.64 : 0.94,
          lenMul: 1.04 - Math.abs(tNorm - 0.35) * 0.14,
          idx: i,
        });
      }
    }
    return specs;
  };

  const tailSpecs = buildTailSpecs();
  const baseFurRgb = hexToRgb(project.anatomy.palette.bodyColor || '#e9edf2');
  const accentFurRgb = hexToRgb(project.anatomy.palette.accentColor || '#8b98aa');

  // Helper: shade RGB by atmospheric depth factor -> crisp hex
  const shadedHex = (rgb: [number, number, number], shade: number, extraMul = 1.0): string => {
    const r = Math.round(clamp(rgb[0] * shade * 0.94 * extraMul, 0, 255));
    const g = Math.round(clamp(rgb[1] * shade * 0.96 * extraMul, 0, 255));
    const b = Math.round(clamp(rgb[2] * shade * 1.01 * extraMul, 0, 255));
    return `rgb(${r},${g},${b})`;
  };

  // Helper: draw silky continuous variable-width polygon strip along polyline (ZERO step-kinks!)
  const drawVariableFurStrip = (
    pts: Array<{ x: number; y: number }>,
    radii: number[],
    fill: string,
    dorsalBias = 0,
  ) => {
    const leftEdge: Array<{ x: number; y: number }> = [];
    const rightEdge: Array<{ x: number; y: number }> = [];
    for (let i = 0; i < pts.length; i++) {
      const prev = pts[Math.max(0, i - 1)];
      const next = pts[Math.min(pts.length - 1, i + 1)];
      const dx = next.x - prev.x;
      const dy = next.y - prev.y;
      const mag = Math.hypot(dx, dy) || 1;
      // Normal pointing visually UPWARD (smaller Y in Canvas Y-down) for consistent dorsal lighting
      let nx = -dy / mag;
      let ny = dx / mag;
      if (ny > 0) {
        nx = -nx;
        ny = -ny;
      }
      const r = radii[i];
      const cx = pts[i].x + nx * dorsalBias;
      const cy = pts[i].y + ny * dorsalBias;
      leftEdge.push({ x: cx + nx * r, y: cy + ny * r });
      rightEdge.push({ x: cx - nx * r, y: cy - ny * r });
    }
    actCtx.beginPath();
    actCtx.moveTo(leftEdge[0].x, leftEdge[0].y);
    for (let i = 1; i < leftEdge.length; i++) actCtx.lineTo(leftEdge[i].x, leftEdge[i].y);
    for (let i = rightEdge.length - 1; i >= 0; i--) actCtx.lineTo(rightEdge[i].x, rightEdge[i].y);
    actCtx.closePath();
    actCtx.fillStyle = fill;
    actCtx.fill();
  };

  // Plush silky 7-node procedural fox tail + original root fur tuft + original flame tip (ZERO elbow kinks!)
  const tailRadiiBase = [8.5, 11.4, 12.2, 10.4, 7.2, 4.4, 2.7];
  const segStepBase = 14.2; // Flowing S-curved 9-tail halo keeping all 9 flame tips framed cleanly!

  const drawSingleModularTail = (spec: (typeof tailSpecs)[number]) => {
    const baseFan = lerp(spec.calmDeg, spec.flareDeg, flare);
    const swayAmp = state === 'stunned' ? 1.5 : 4.5 + flare * 5.0 + strike * 11.0;
    const waveSpeed = state === 'hunt' ? 5.4 : state === 'move' ? 3.6 : 2.0;
    const phase = sim.time * waveSpeed + spec.idx * 0.78;

    const p0 = {
      x: rump.x - f * 4 * s,
      y: rump.y + (spec.isBack ? 1.5 : -0.8) * s,
    };
    const pts: Array<{ x: number; y: number }> = [p0];
    const stepLen = segStepBase * spec.lenMul * s;
    for (let i = 1; i <= 6; i++) {
      const u = i / 6;
      // Silky kitsune S-curve: arches upward near rump, sweeps gracefully backward/outward, curls up at flame tip!
      const highBias = (baseFan - 25) * 0.42;
      const archCurve =
        state === 'stunned'
          ? -24 * u
          : (14 - highBias * 0.55) * Math.sin(u * Math.PI)
            - (18 + Math.max(0, highBias)) * u * u
            + 12 * Math.pow(u, 3)
            + Math.sin(phase - i * 0.58) * swayAmp * (0.30 + 0.90 * u);
      const deg = (state === 'stunned' ? -12 + spec.idx * 2 : baseFan) + archCurve;
      const rad = deg * DEG2RAD;
      const prev = pts[pts.length - 1];
      let nx = prev.x - f * Math.cos(rad) * stepLen;
      let ny = prev.y - Math.sin(rad) * stepLen;
      if (ny > floorLocalY - 4 * rs) ny = floorLocalY - 4 * rs;
      pts.push({ x: nx, y: ny });
    }

    const rOuter = tailRadiiBase.map((r) => r * s * 0.76 + 1.4);
    const rMain = tailRadiiBase.map((r) => r * s * 0.72);
    const rLight = tailRadiiBase.map((r) => r * s * 0.44);

    // 1) Crisp 3-tone Rain World procedural furry tail body (subtle slate edge -> cool underside -> bright white dorsal fur!)
    drawVariableFurStrip(pts, rOuter, shadedHex(accentFurRgb, spec.shade, 0.72), 0);
    drawVariableFurStrip(pts, rMain, shadedHex(accentFurRgb, spec.shade, 1.08), 0);
    drawVariableFurStrip(pts, rLight, shadedHex(baseFurRgb, spec.shade, 1.02), 2.1 * s * 0.7);

    // 2) Graft ORIGINAL shaggy feathered root tuft (KyuubiTailBase) cleanly at rump origin
    if (parts.tailBase) {
      const dx0 = pts[1].x - pts[0].x;
      const dy0 = pts[1].y - pts[0].y;
      const flipY0 = dx0 < 0;
      const ang0 = Math.atan2(dy0, dx0);
      const rootImg = getTintedModularSprite(parts.tailBase, spec.shade);
      drawOriented(rootImg, pts[0].x, pts[0].y, 0.14, 0.5, ang0, 1, flipY0 ? -1 : 1);
    }

    // 3) Graft ORIGINAL flame-licked tip (KyuubiTailTip) seamlessly onto final node tangent!
    const a = pts[5];
    const b = pts[6];
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const flipY = dx < 0;
    const canvasAng = Math.atan2(dy, dx);
    const tipRestRad = 20.75 * DEG2RAD;
    const tipRot = flipY ? canvasAng - tipRestRad : canvasAng + tipRestRad;
    const tipImg = getTintedModularSprite(parts.tailTip, spec.shade);
    drawOriented(tipImg, b.x - dx * 0.14, b.y - dy * 0.14, 0.0638, 0.1563, tipRot, 1, flipY ? -1 : 1);

    // Subtle warm tail-flame ember pinpoint in dark rooms
    if (options.darkness > 0.35 && options.lightGlow > 0.1) {
      emissiveDots.push({
        x: Math.round(b.x + dx * 1.1 - bufOffX),
        y: Math.round(b.y + dy * 1.1 - bufOffY),
        w: 2,
        h: 2,
        color: '#f2dfb0',
      });
    }
  };

  const drawModular2BoneLimb = (isFore: boolean, isFar: boolean, legPhase: number) => {
    const host = isFore ? shld : rump;
    const root = isFore
      ? { x: host.x + f * (isFar ? 4.5 : -1.5) * s, y: host.y + (isFar ? 2.0 : 4.5) * s }
      : { x: host.x + f * (isFar ? 4.0 : -2.0) * s, y: host.y + (isFar ? 1.0 : 3.0) * s };

    const strideAmp = (isFore ? 11.5 : 10.5) * clamp(rig.strideReach, 0.5, 2.0) * s;
    const swing =
      state === 'move' || state === 'hunt'
        ? Math.sin(legPhase) * strideAmp * Math.max(0.45, moveFactor)
        : 0;
    const lift =
      state === 'move' || state === 'hunt'
        ? Math.max(0, Math.cos(legPhase)) * 7.5 * s * Math.max(0.45, moveFactor)
        : 0;
    const lungeSwipe =
      isFore && !isFar && state === 'hunt' && strike > 0.25 ? strike * 10 * s : 0;

    const restBiasX = isFore ? (isFar ? 9.5 : 3.5) : isFar ? 5.5 : -4.0;
    const foot = {
      x: root.x + f * (restBiasX * s + swing + lungeSwipe),
      y: floorLocalY - 1 * rs - lift - lungeSwipe * 0.4,
    };

    const uLen = (isFore ? 15.5 : 14.32) * s;
    const lLen = (isFore ? 18.2 : 14.53) * s;
    const bendSign = isFore ? (facingLeft ? -1 : 1) : facingLeft ? 1 : -1;
    const joint = solveIkCanvas(root, foot, uLen, lLen, bendSign);

    const shade = isFar ? 0.6 : 1.0;
    const uImg = getTintedModularSprite(isFore ? parts.foreUpper : parts.hindUpper, shade);
    const lImg = getTintedModularSprite(isFore ? parts.foreLower : parts.hindLower, shade);

    const uAx = isFore ? 0.5417 : 0.3797;
    const uAy = isFore ? 0.8182 : 0.7525;
    const uRest = (isFore ? -90.0 : -65.22) * DEG2RAD;
    const lAx = isFore ? 0.2228 : 0.5586;
    const lAy = isFore ? 0.8481 : 0.8694;
    const lRest = (isFore ? -37.18 : -86.05) * DEG2RAD;

    const placeBone = (
      img: HTMLCanvasElement,
      a: { x: number; y: number },
      b: { x: number; y: number },
      ax: number,
      ay: number,
      restRwRad: number,
    ) => {
      const ang = Math.atan2(b.y - a.y, b.x - a.x);
      const restCanvasRad = -restRwRad;
      const rot = facingLeft ? ang - (Math.PI - restCanvasRad) : ang - restCanvasRad;
      drawOriented(img, a.x, a.y, ax, ay, rot, facingLeft ? -1 : 1, 1);
    };

    placeBone(uImg, root, joint, uAx, uAy, uRest);
    placeBone(lImg, joint, foot, lAx, lAy, lRest);
  };

  // === EXACT BACK -> FRONT LAYER ORDER (Matching KyuubiGraphics.cs!) ===
  // 1. Back 5 atmospheric tails
  for (const ts of tailSpecs) {
    if (ts.isBack) drawSingleModularTail(ts);
  }

  // 2. Far legs (Hind -> Fore)
  drawModular2BoneLimb(false, true, gaitPhase);
  drawModular2BoneLimb(true, true, gaitPhase + Math.PI);

  // 3. Front 4 bright tails
  for (const ts of tailSpecs) {
    if (!ts.isBack) drawSingleModularTail(ts);
  }

  // 4. 3 Seamless Feathered Torso Slices (Body2 Rump -> Body1 Mid -> Body0 Shoulders)
  const bAx = [0.4579, 0.4881, 0.5297];
  const bAy = [0.4855, 0.5103, 0.4494];
  const bRest = [16.32, 2.14, -13.46];
  const bPairs: Array<[{ x: number; y: number }, { x: number; y: number }]> = [
    [rump, mid],
    [mid, shld],
    [shld, neck],
  ];
  for (let i = 0; i < Math.min(3, parts.bodySegments.length); i++) {
    const [pa, pb] = bPairs[i];
    const mx = (pa.x + pb.x) * 0.5;
    const my = (pa.y + pb.y) * 0.5;
    const dx = pb.x - pa.x;
    const dy = pb.y - pa.y;
    const flipY = dx < 0;
    const ang = Math.atan2(dy, dx);
    const restRad = bRest[i] * DEG2RAD;
    const rot = flipY ? ang - restRad : ang + restRad;
    drawOriented(parts.bodySegments[i], mx, my, bAx[i], bAy[i], rot, 1, flipY ? -1 : 1);
  }

  // 5. Lush Neck/Shoulder Mane
  if (parts.mane) {
    const mx = lerp(shld.x, neck.x, 0.72);
    const my = lerp(shld.y, neck.y, 0.72);
    const dx = head.x - shld.x;
    const dy = head.y - shld.y;
    const flipY = dx < 0;
    drawOriented(parts.mane, mx, my, 0.5, 0.48, Math.atan2(dy, dx), 1, flipY ? -1 : 1);
  }

  // 6. Near legs (Hind -> Fore)
  drawModular2BoneLimb(false, false, gaitPhase + Math.PI);
  drawModular2BoneLimb(true, false, gaitPhase);

  // 7. Eye-Locked Head (Closed vs Wide Open Roaring)
  const jawOpen =
    (project.fisobsCreature.combat?.enabled !== false &&
      rig.jawSnapOnHunt &&
      state === 'hunt' &&
      Math.sin(sim.lungePhase) > -0.3) ||
    cursor.clickPulse > 0.1;
  const headImg = jawOpen ? parts.headOpen : parts.headClosed;
  const hAx = jawOpen ? 0.3898 : 0.3105;
  const hAy = jawOpen ? 0.3247 : 0.3160;

  let lookDx = f * 1.0;
  let lookDy = state === 'stunned' ? 0.25 : state === 'hunt' ? -0.14 : 0.05;
  if (options.followCursor && cursor.active && state !== 'stunned') {
    const hWorldX = head.x - bufOffX;
    const hWorldY = head.y - bufOffY;
    const cdx = (cursor.x - hWorldX) * f;
    const cdy = cursor.y - hWorldY;
    if (cdx > -20) {
      const pitch = clamp(Math.atan2(cdy, Math.max(20, cdx)), -0.45, 0.45);
      lookDx = f * Math.cos(pitch);
      lookDy = Math.sin(pitch);
    }
  }
  const headAng = Math.atan2(lookDy, lookDx);
  drawOriented(headImg, head.x, head.y, hAx, hAy, headAng, 1, facingLeft ? -1 : 1);

  finalizeModularPixelBuffer(
    actCtx,
    ACTOR_BUF_W,
    ACTOR_BUF_H,
    hexToRgb(roomColors.black),
    hexToRgb(roomColors.fog),
    0.04 + options.darkness * 0.28,
  );

  targetCtx.imageSmoothingEnabled = false;
  targetCtx.drawImage(actorBufferCanvas, centerWorldX - ACTOR_BUF_CX, centerWorldY - ACTOR_BUF_CY);

  const chunkLookup = new Map(project.anatomy.bodyChunks.map((c) => [c.id, c]));
  const mapChunk = (id: string, pt: { x: number; y: number }, fallbackR: number): WorldChunkPos => {
    const c = chunkLookup.get(id) ?? project.anatomy.bodyChunks[0];
    return {
      chunk: c,
      x: pt.x - bufOffX,
      y: pt.y - bufOffY,
      radius: (c?.radius ?? fallbackR) * rs,
    };
  };
  return [
    mapChunk('head', head, 13.5),
    mapChunk('neck', neck, 14.5),
    mapChunk('shoulders', shld, 15.5),
    mapChunk('mid-back', mid, 13.5),
    mapChunk('rump', rump, 13.5),
  ];
}

function renderChalkjawModularToMain(
  targetCtx: CanvasRenderingContext2D,
  project: CreatureProject,
  parts: ChalkjawModularParts,
  sim: CreatureSimState,
  floorY: number,
  roomColors: RainWorldPaletteColors,
  options: RenderViewportOptions,
  cursor: CursorTarget,
): WorldChunkPos[] {
  if (!actorBufferCanvas) {
    actorBufferCanvas = document.createElement('canvas');
    actorBufferCanvas.width = ACTOR_BUF_W;
    actorBufferCanvas.height = ACTOR_BUF_H;
  }
  const actCtx = actorBufferCanvas.getContext('2d', { willReadFrequently: true });
  if (!actCtx) return [];

  actCtx.clearRect(0, 0, ACTOR_BUF_W, ACTOR_BUF_H);
  actCtx.imageSmoothingEnabled = false;

  const rig = getEffectiveLocomotionRig(project);
  const rs = getEffectiveRenderScale(project);
  const ppuLock = rig.ppuLock !== false;
  const strictNativePpu = ppuLock && Math.abs(rs - 1.0) <= 0.04;
  const isSkullcrawler = rig.skeletonRig === 'skullcrawler';
  const f = sim.facing >= 0 ? 1 : -1;
  const state = options.animationState;
  const centerWorldX = Math.round(sim.posX);
  const centerWorldY = Math.round(sim.posY);
  const bufOffX = ACTOR_BUF_CX - centerWorldX;
  const bufOffY = ACTOR_BUF_CY - centerWorldY;
  const floorLocalY = floorY + bufOffY;

  const undul = clamp(rig.bodyUndulation, 0, 2.0);
  const lungeMul = clamp(rig.lungePower, 0.5, 2.5);
  const breath = state === 'stunned' ? 0 : Math.sin(sim.time * 3.0) * 1.4 * rs;
  const strike = state === 'hunt' ? Math.pow(Math.max(0, Math.sin(sim.lungePhase)), 3) : 0;
  const moveFactor = clamp(Math.abs(sim.velX) / 55, 0, 1.35);
  const gaitFreq = state === 'hunt' ? 11.5 : state === 'move' ? 7.8 : 2.5;
  const gaitBase = sim.time * gaitFreq;

  // ==========================================================================
  // APEX SKULLCRAWLER RIG (Kong: Skull Island 2-Forelimb Hauling Serpent!)
  // ==========================================================================
  if (isSkullcrawler) {
    // Rears shoulders & skull UP dramatically during hunt coil/lunge, slams low on stunned
    const rearUp =
      state === 'stunned'
        ? 24 * rs
        : state === 'hunt'
          ? (-14 * (1 - strike * 0.45) - Math.sin(sim.lungePhase) * 5) * rs * clamp(lungeMul * 0.75, 0.7, 1.4)
          : state === 'move'
            ? Math.sin(gaitBase * 2) * 3.5 * rs
            : 0;
    const thrashY =
      state === 'hunt' && strike > 0.35
        ? Math.sin(sim.time * 34) * 4.5 * rs
        : 0;

    // Travelling sinusoidal S-wave along Train-Lizard-style 6-chunk articulated spine
    const sFreq = state === 'hunt' ? 8.0 : state === 'move' ? 5.8 : 2.6;
    const sWaveDeg = (state === 'stunned' ? 2.5 : state === 'idle' ? 3.5 : state === 'hunt' ? 9.5 : 7.5) * undul;
    const lungeFwd =
      state === 'hunt'
        ? strike * 10 * lungeMul * rs
        : cursor.clickPulse * 6 * rs;
    const hasSlicedBody = parts.bodySegments.length === CHALKJAW_BODY_SEG_SPECS.length;

    // 6-Chunk Articulated Spine Chain (exact chord lengths matching ChalkjawBody0..4: 27.5, 29.0, 26.0, 27.0, 26.5 px!)
    // Anchor at Chunk[2] (Ribcage/MidBack junction), build forward [2->1->0] and backward [2->3->4->5]
    // so every sliced segment stays locked 1:1 to its exact pixel span with ZERO gaps or kinks!
    const segLen = (specIdx: number) =>
      CHALKJAW_BODY_SEG_SPECS[specIdx].spanPx * (strictNativePpu ? 1.0 : rs);
    const rad = (deg: number) => (deg * Math.PI) / 180;

    const c2: VerletPoint = {
      x: ACTOR_BUF_CX + f * (6 * rs + lungeFwd * 0.45),
      y: ACTOR_BUF_CY - 12 * rs + breath + rearUp * 0.7,
    };
    const angBody1 = rad(
      CHALKJAW_BODY_SEG_SPECS[3].restCanvasDeg +
        (state === 'hunt' ? -7.5 * strike - 4.0 : state === 'stunned' ? 8.0 : 0) +
        Math.sin(sim.time * sFreq - 0.5) * sWaveDeg * 0.45,
    );
    const c1: VerletPoint = {
      x: c2.x + f * Math.cos(angBody1) * segLen(3),
      y: c2.y + Math.sin(angBody1) * segLen(3),
    };
    const angBody0 = rad(
      CHALKJAW_BODY_SEG_SPECS[4].restCanvasDeg +
        (state === 'hunt' ? -11.0 * strike - 5.5 : state === 'stunned' ? 12.0 : 0) +
        Math.sin(sim.time * sFreq) * sWaveDeg * 0.5,
    );
    const c0: VerletPoint = {
      x: c1.x + f * Math.cos(angBody0) * segLen(4),
      y: c1.y + Math.sin(angBody0) * segLen(4) + thrashY * 0.45,
    };
    const angBody2 = rad(
      CHALKJAW_BODY_SEG_SPECS[2].restCanvasDeg +
        Math.sin(sim.time * sFreq - 1.2) * sWaveDeg * 0.65,
    );
    const c3: VerletPoint = {
      x: c2.x - f * Math.cos(angBody2) * segLen(2),
      y: Math.min(floorLocalY - 16 * rs, c2.y - Math.sin(angBody2) * segLen(2)),
    };
    const angBody3 = rad(
      CHALKJAW_BODY_SEG_SPECS[1].restCanvasDeg +
        Math.sin(sim.time * sFreq - 2.0) * sWaveDeg * 0.9,
    );
    const c4: VerletPoint = {
      x: c3.x - f * Math.cos(angBody3) * segLen(1),
      y: Math.min(floorLocalY - 12 * rs, c3.y - Math.sin(angBody3) * segLen(1)),
    };
    const angBody4 = rad(
      CHALKJAW_BODY_SEG_SPECS[0].restCanvasDeg +
        Math.sin(sim.time * sFreq - 2.8) * sWaveDeg * 1.1,
    );
    const c5: VerletPoint = {
      x: c4.x - f * Math.cos(angBody4) * segLen(0),
      y: Math.min(floorLocalY - 9 * rs, c4.y - Math.sin(angBody4) * segLen(0)),
    };

    const chunks6 = [c0, c1, c2, c3, c4, c5];
    // Shoulder socket sits directly inside the muscular bulge of Body1 (between c2 and c1)
    const shoulders = {
      x: lerp(c2.x, c1.x, 0.56),
      y: lerp(c2.y, c1.y, 0.56) + 7 * rs,
    };

    // Real Articulated Neck Joint (neckCollar c0 -> skullHinge) tracking gaze/roar smoothly!
    let neckAim =
      state === 'stunned'
        ? 0.28
        : state === 'hunt'
          ? -0.14 + Math.sin(sim.time * 24) * 0.06 * strike
          : 0.04;
    if (options.followCursor && cursor.active && state !== 'stunned') {
      const nWorldX = c0.x - bufOffX;
      const nWorldY = c0.y - bufOffY;
      const lookDx = (cursor.x - nWorldX) * f;
      const lookDy = cursor.y - nWorldY;
      if (lookDx > -20) {
        neckAim = clamp(Math.atan2(lookDy, Math.max(22, lookDx)), -0.46, 0.42);
      }
    }
    const neckJointLen = 10.5 * (strictNativePpu ? 1.0 : rs);
    const headPivot = {
      x: c0.x + f * Math.cos(neckAim) * neckJointLen,
      y: c0.y + Math.sin(neckAim) * neckJointLen + thrashY * 0.4,
    };
    const tailBase = c5;

    // LAYER 1: Far-Side Muscular Forelimb ONLY (ZERO hind legs!)
    const farArmPhase = state === 'hunt' ? gaitBase + 0.38 : gaitBase + Math.PI;
    drawChalkjawModularLeg(
      actCtx,
      shoulders.x - f * 5 * rs,
      shoulders.y - 2 * rs,
      floorLocalY,
      f,
      true,
      true,
      farArmPhase,
      moveFactor,
      state,
      parts.clawFoot,
      roomColors,
      rs,
      rig.strideReach,
      rig.lungePower,
      true,
      strictNativePpu,
    );

    // LAYER 2: 2-Segment Crisp Sliced Pixel-Art Tail directly behind Body4 (ZERO bare procedural noodle!)
    const hasSlicedTail = parts.tailSegments.length === CHALKJAW_TAIL_SEG_SPECS.length;
    if (hasSlicedTail) {
      const tLen0 = CHALKJAW_TAIL_SEG_SPECS[0].spanPx * (strictNativePpu ? 1.0 : rs);
      const tLen1 = CHALKJAW_TAIL_SEG_SPECS[1].spanPx * (strictNativePpu ? 1.0 : rs);
      const tAng0 = rad(
        CHALKJAW_TAIL_SEG_SPECS[0].restBaseToTipDeg -
          12 +
          Math.sin(sim.time * sFreq - 3.6) * sWaveDeg * 1.35,
      );
      const tAng1 = rad(
        CHALKJAW_TAIL_SEG_SPECS[1].restBaseToTipDeg -
          14 +
          Math.sin(sim.time * sFreq - 4.4) * sWaveDeg * 1.7,
      );
      const tNode0: VerletPoint = { x: tailBase.x + f * 2 * rs, y: tailBase.y };
      const tNode1: VerletPoint = {
        x: tNode0.x - f * Math.cos(tAng0) * tLen0,
        y: Math.min(floorLocalY - 5 * rs, tNode0.y + Math.sin(tAng0) * tLen0),
      };
      const tNode2: VerletPoint = {
        x: tNode1.x - f * Math.cos(tAng1) * tLen1,
        y: Math.min(floorLocalY - 3 * rs, tNode1.y + Math.sin(tAng1) * tLen1),
      };
      const tailNodes = [tNode0, tNode1, tNode2];
      // Tiny dark joint bridge strictly hidden beneath Tail0..1
      drawOpaqueTaperedStrip(actCtx, tailNodes, 4.0 * rs, 2.0 * rs, '#101015', '#101015');

      // Draw distal Tail1 behind proximal Tail0 so overlapping flesh joint hides seamlessly!
      for (let t = 1; t >= 0; t--) {
        const spec = CHALKJAW_TAIL_SEG_SPECS[t];
        const tImg = parts.tailSegments[t];
        const basePt = tailNodes[t];
        const tipPt = tailNodes[t + 1];
        const midX = (basePt.x + tipPt.x) * 0.5;
        const midY = (basePt.y + tipPt.y) * 0.5;
        // When facing right (f>=0), tail extends left -> mirror X so base is right, tip is left, pips UP!
        const dx = f >= 0 ? -(tipPt.x - basePt.x) : tipPt.x - basePt.x;
        const dy = tipPt.y - basePt.y;
        const localRad = Math.atan2(dy, dx);
        const deltaRad = localRad - rad(spec.restBaseToTipDeg);
        const tw = strictNativePpu ? tImg.width : Math.round(tImg.width * rs);
        const th = strictNativePpu ? tImg.height : Math.round(tImg.height * rs);

        actCtx.save();
        actCtx.imageSmoothingEnabled = false;
        actCtx.translate(Math.round(midX), Math.round(midY));
        if (f >= 0) actCtx.scale(-1, 1);
        actCtx.rotate(deltaRad);
        actCtx.drawImage(tImg, -Math.round(tw * spec.ax), -Math.round(th * spec.ay), tw, th);
        actCtx.restore();
      }
    } else {
      // Fallback single native TailTip right behind Body4 (no long procedural noodle!)
      const tw = strictNativePpu ? parts.tailTip.width : Math.round(parts.tailTip.width * rs);
      const th = strictNativePpu ? parts.tailTip.height : Math.round(parts.tailTip.height * rs);
      actCtx.save();
      actCtx.imageSmoothingEnabled = false;
      actCtx.translate(Math.round(tailBase.x + f * 2 * rs), Math.round(tailBase.y));
      if (f >= 0) actCtx.scale(-1, 1);
      actCtx.drawImage(parts.tailTip, -Math.round(tw * 0.08), -Math.round(th * 0.36), tw, th);
      actCtx.restore();
    }

    // LAYER 3: Train-Lizard 5-Segment Sliced Pixel-Art Body (`ChalkjawBody4..0.png`) + Muscular Neck Bridge!
    if (hasSlicedBody) {
      // Slim dark obsidian core spanning TailBase -> Body0 -> Articulated Neck Joint -> Skull Pivot!
      drawOpaqueTaperedStrip(
        actCtx,
        [headPivot, c0, c1, c2, c3, c4, c5],
        7.6 * rs,
        4.6 * rs,
        '#111116',
        '#111116',
      );
      // Muscular obsidian Neck Bridge connecting Body0 collar cleanly into the pivoting skull base
      drawOpaqueTaperedStrip(
        actCtx,
        [c0, headPivot],
        8.0 * rs,
        7.4 * rs,
        '#1b1b22',
        '#14141a',
      );

      for (let s = 0; s < CHALKJAW_BODY_SEG_SPECS.length; s++) {
        const spec = CHALKJAW_BODY_SEG_SPECS[s];
        const segImg = parts.bodySegments[s];
        const rear = chunks6[5 - s];
        const front = chunks6[4 - s];
        const midX = (rear.x + front.x) * 0.5;
        const midY = (rear.y + front.y) * 0.5;
        const dx = (front.x - rear.x) * f;
        const dy = front.y - rear.y;
        const actualLocalRad = Math.atan2(dy, dx);
        const deltaRad = actualLocalRad - rad(spec.restCanvasDeg);

        const sw = strictNativePpu ? segImg.width : Math.round(segImg.width * rs);
        const sh = strictNativePpu ? segImg.height : Math.round(segImg.height * rs);

        actCtx.save();
        actCtx.imageSmoothingEnabled = false;
        actCtx.translate(Math.round(midX), Math.round(midY));
        if (f < 0) actCtx.scale(-1, 1);
        actCtx.rotate(deltaRad);
        actCtx.drawImage(segImg, -Math.round(sw * spec.ax), -Math.round(sh * spec.ay), sw, sh);
        actCtx.restore();
      }
    } else {
      // Fallback procedural body + discrete plates if a project doesn't ship ChalkjawBody0..4.png
      drawOpaqueTaperedStrip(actCtx, [c0, c1, c2, c3, c4, c5], 12.0 * rs, 8.2 * rs, '#121115', '#121115');
      drawOpaqueTaperedStrip(actCtx, [c0, c1, c2, c3, c4, c5], 10.6 * rs, 7.0 * rs, '#24232a', '#15141b');
      const plateImg = parts.plates[0] ?? parts.plate;
      for (let s = 1; s <= 4; s++) {
        const pt = chunks6[5 - s];
        actCtx.save();
        actCtx.imageSmoothingEnabled = false;
        actCtx.translate(Math.round(pt.x), Math.round(pt.y - 6 * rs));
        if (f < 0) actCtx.scale(-1, 1);
        actCtx.drawImage(plateImg, -Math.round(plateImg.width * 0.5), -Math.round(plateImg.height * 0.6), plateImg.width, plateImg.height);
        actCtx.restore();
      }
    }

    // LAYER 4: Near-Side MASSIVE Muscular Forelimb ONLY (ZERO hind legs!)
    drawChalkjawModularLeg(
      actCtx,
      shoulders.x + f * 1 * rs,
      shoulders.y + 1 * rs,
      floorLocalY,
      f,
      true,
      false,
      gaitBase,
      moveFactor,
      state,
      parts.clawFoot,
      roomColors,
      rs,
      rig.strideReach,
      rig.lungePower,
      true,
      strictNativePpu,
    );

    // LAYER 5: Proportional 1:1 Native Hinged Skull (`39x21` / `39x30`) mounted cleanly on the articulated Neck Joint!
    const jawOpen =
      (project.fisobsCreature.combat?.enabled !== false &&
        rig.jawSnapOnHunt &&
        state === 'hunt' &&
        Math.sin(sim.lungePhase) > -0.35) ||
      cursor.clickPulse > 0.12;
    const headImg = jawOpen ? parts.headOpen : parts.headClosed;

    const headTilt = neckAim;

    actCtx.save();
    actCtx.imageSmoothingEnabled = false;
    actCtx.translate(Math.round(headPivot.x - f * 3 * rs), Math.round(headPivot.y));
    actCtx.rotate(headTilt * f);
    if (f < 0) actCtx.scale(-1, 1);
    const hw = strictNativePpu ? headImg.width : Math.round(headImg.width * rs);
    const hh = strictNativePpu ? headImg.height : Math.round(headImg.height * rs);
    // Top-referenced eye-locked pivot using `parts.headClosed` (`39x21`) locks cranium & ochre eye with 0px jump across Closed <-> Open!
    const pivotX = Math.round(parts.headClosed.width * 0.24 * (strictNativePpu ? 1 : rs));
    const pivotY = Math.round(parts.headClosed.height * 0.5 * (strictNativePpu ? 1 : rs));
    actCtx.drawImage(headImg, -pivotX, -pivotY, hw, hh);
    actCtx.restore();

    finalizeModularPixelBuffer(
      actCtx,
      ACTOR_BUF_W,
      ACTOR_BUF_H,
      hexToRgb(roomColors.black),
      hexToRgb(roomColors.fog),
      0.04 + options.darkness * 0.28,
    );

    targetCtx.imageSmoothingEnabled = false;
    targetCtx.drawImage(
      actorBufferCanvas,
      centerWorldX - ACTOR_BUF_CX,
      centerWorldY - ACTOR_BUF_CY,
    );

    const chunkLookup = new Map(project.anatomy.bodyChunks.map((c) => [c.id, c]));
    const mapChunk = (id: string, pt: { x: number; y: number }, fallbackR: number): WorldChunkPos => {
      const c = chunkLookup.get(id) ?? project.anatomy.bodyChunks[0];
      return {
        chunk: c,
        x: pt.x - bufOffX,
        y: pt.y - bufOffY,
        radius: (c?.radius ?? fallbackR) * rs,
      };
    };
    return [
      mapChunk('head', headPivot, 15),
      mapChunk('shoulders', c1, 17.5),
      mapChunk('ribcage', c2, 16.5),
      mapChunk('mid-spine', c3, 13.5),
      mapChunk('lower-spine', c4, 10.5),
      mapChunk('tail-base', c5, 8.5),
    ];
  }

  // ==========================================================================
  // QUADRUPED MODULAR RIG (when user switches skeletonRig away from skullcrawler)
  // ==========================================================================
  const crouch =
    state === 'stunned' ? 14 * rs : state === 'hunt' ? (strike < 0.2 ? 4.5 * rs : -2.5 * strike * rs) : 0;
  const lungeExt = (state === 'hunt' ? strike * 7 * lungeMul : cursor.clickPulse * 3) * rs;

  const hips = { x: ACTOR_BUF_CX - f * 26 * rs, y: ACTOR_BUF_CY + 2 * rs + crouch * 0.65 };
  const waist = { x: ACTOR_BUF_CX - f * 6 * rs, y: ACTOR_BUF_CY - 8 * rs + breath + crouch * 0.75 };
  const shoulders = { x: ACTOR_BUF_CX + f * 17 * rs, y: ACTOR_BUF_CY - 5 * rs + breath + crouch * 0.9 };
  const neckMid = { x: ACTOR_BUF_CX + f * 31 * rs, y: ACTOR_BUF_CY - 1 * rs + breath * 0.7 + crouch };
  const headPivot = {
    x: ACTOR_BUF_CX + f * (41 * rs + lungeExt),
    y: ACTOR_BUF_CY + 1 * rs + crouch + breath * 0.5,
  };

  const spineCtrl = [shoulders, waist, hips];
  const sampleArch = (u: number): { x: number; y: number } => {
    const t = clamp(u, 0, 1);
    const inv = 1 - t;
    return {
      x: inv * inv * spineCtrl[0].x + 2 * inv * t * spineCtrl[1].x + t * t * spineCtrl[2].x,
      y: inv * inv * spineCtrl[0].y + 2 * inv * t * spineCtrl[1].y + t * t * spineCtrl[2].y,
    };
  };

  drawChalkjawModularLeg(
    actCtx,
    hips.x - f * 3 * rs,
    hips.y + 1 * rs,
    floorLocalY,
    f,
    false,
    true,
    gaitBase,
    moveFactor,
    state,
    parts.clawFoot,
    roomColors,
    rs * 0.78,
    rig.strideReach,
    rig.lungePower,
  );
  drawChalkjawModularLeg(
    actCtx,
    shoulders.x - f * 4 * rs,
    shoulders.y + 4 * rs,
    floorLocalY,
    f,
    true,
    true,
    gaitBase + Math.PI,
    moveFactor,
    state,
    parts.clawFoot,
    roomColors,
    rs * 0.78,
    rig.strideReach,
    rig.lungePower,
  );

  const tailWorldStartX = hips.x - bufOffX + f * 5 * rs;
  const tailWorldStartY = hips.y - bufOffY + 2 * rs;
  const tailRestRad = f >= 0 ? Math.PI - 0.16 : 0.16;
  const tailWorldPts = updateVerletChain(
    sim,
    'chalkjaw-whip-tail',
    tailWorldStartX,
    tailWorldStartY,
    5,
    7 * rs,
    tailRestRad,
    (state === 'hunt' ? 5.5 : 3.2) * undul * rs,
    state === 'hunt' ? 7.2 : 3.8,
    0,
    1.9 * rs,
  );
  const tailLocalPts = tailWorldPts.map((p) => ({ x: p.x + bufOffX, y: p.y + bufOffY }));

  drawOpaqueTaperedStrip(actCtx, tailLocalPts, 5.6 * rs, 3.8 * rs, '#121115', '#121115');
  drawOpaqueTaperedStrip(actCtx, tailLocalPts, 4.4 * rs, 2.8 * rs, '#232228', '#15141a');

  const tailTipAnchor = tailLocalPts[tailLocalPts.length - 1];
  const tailPrev = tailLocalPts[tailLocalPts.length - 2];
  const tailVecX = tailTipAnchor.x - tailPrev.x;
  const tailVecY = tailTipAnchor.y - tailPrev.y;
  const tailRawAngle = Math.atan2(tailVecY, tailVecX);

  actCtx.save();
  actCtx.imageSmoothingEnabled = false;
  actCtx.translate(Math.round(tailTipAnchor.x), Math.round(tailTipAnchor.y));
  if (f >= 0) {
    const relRot = clamp(Math.atan2(tailVecY, -tailVecX), -0.55, 0.55);
    actCtx.rotate(-relRot);
    actCtx.scale(-1, 1);
  } else {
    const relRot = clamp(tailRawAngle, -0.55, 0.55);
    actCtx.rotate(relRot);
  }
  const qTailScale = 0.68 * rs;
  const qtw = Math.round(parts.tailTip.width * qTailScale);
  const qth = Math.round(parts.tailTip.height * qTailScale);
  actCtx.drawImage(parts.tailTip, -Math.round(qtw * 0.08), -Math.round(qth * 0.48), qtw, qth);
  actCtx.restore();

  const bodySpinePts: Array<{ x: number; y: number; r: number }> = [
    { x: headPivot.x - f * 2 * rs, y: headPivot.y, r: 5.8 * rs },
    { x: neckMid.x, y: neckMid.y, r: 6.8 * rs },
    { x: shoulders.x, y: shoulders.y + 3 * rs, r: 10.6 * rs },
    { x: lerp(shoulders.x, waist.x, 0.5), y: lerp(shoulders.y, waist.y, 0.5) + 3 * rs, r: 7.8 * rs },
    { x: waist.x, y: waist.y + 3 * rs, r: 6.2 * rs },
    { x: lerp(waist.x, hips.x, 0.55), y: lerp(waist.y, hips.y, 0.55) + 2 * rs, r: 8.0 * rs },
    { x: hips.x, y: hips.y + 2 * rs, r: 9.0 * rs },
  ];

  const drawBodyPath = (inflate: number) => {
    const upper: VerletPoint[] = [];
    const lower: VerletPoint[] = [];
    for (let i = 0; i < bodySpinePts.length; i++) {
      const p = bodySpinePts[i];
      const prev = bodySpinePts[Math.max(0, i - 1)];
      const next = bodySpinePts[Math.min(bodySpinePts.length - 1, i + 1)];
      const dx = next.x - prev.x;
      const dy = next.y - prev.y;
      const mag = Math.hypot(dx, dy) || 1;
      const nx = -dy / mag;
      const ny = dx / mag;
      const rr = p.r + inflate;
      upper.push({ x: p.x + nx * rr, y: p.y + ny * rr });
      lower.push({ x: p.x - nx * rr, y: p.y - ny * rr });
    }
    actCtx.beginPath();
    actCtx.moveTo(upper[0].x, upper[0].y);
    for (let i = 1; i < upper.length; i++) actCtx.lineTo(upper[i].x, upper[i].y);
    for (let i = lower.length - 1; i >= 0; i--) actCtx.lineTo(lower[i].x, lower[i].y);
    actCtx.closePath();
  };

  drawBodyPath(1.4);
  actCtx.fillStyle = '#121115';
  actCtx.fill();

  drawBodyPath(0);
  actCtx.fillStyle = '#24232a';
  actCtx.fill();

  const plateSpecs = [
    { u: 0.88, scale: 0.48, tiltDeg: -22, lift: -3.5 },
    { u: 0.62, scale: 0.58, tiltDeg: -7, lift: -5.5 },
    { u: 0.36, scale: 0.68, tiltDeg: 7, lift: -6.5 },
    { u: 0.1, scale: 0.78, tiltDeg: 22, lift: -5.0 },
  ];

  const hasQuadPlates = parts.plates.length > 0;
  for (let idx = 0; idx < plateSpecs.length; idx++) {
    const ps = plateSpecs[idx];
    const sp = sampleArch(ps.u);
    const plateImg = hasQuadPlates
      ? parts.plates[Math.min(idx, parts.plates.length - 1)]
      : parts.plate;
    actCtx.save();
    actCtx.imageSmoothingEnabled = false;
    actCtx.translate(Math.round(sp.x), Math.round(sp.y + ps.lift * rs));
    actCtx.rotate(((ps.tiltDeg * f) * Math.PI) / 180);
    if (f < 0) actCtx.scale(-1, 1);
    const pw = strictNativePpu && hasQuadPlates
      ? plateImg.width
      : Math.round(plateImg.width * (hasQuadPlates ? 0.78 * rs : ps.scale * rs));
    const ph = strictNativePpu && hasQuadPlates
      ? plateImg.height
      : Math.round(plateImg.height * (hasQuadPlates ? 0.78 * rs : ps.scale * rs));
    actCtx.drawImage(plateImg, -Math.round(pw * 0.5), -Math.round(ph * 0.62), pw, ph);
    actCtx.restore();
  }

  drawChalkjawModularLeg(
    actCtx,
    hips.x + f * 1 * rs,
    hips.y + 3 * rs,
    floorLocalY,
    f,
    false,
    false,
    gaitBase + Math.PI,
    moveFactor,
    state,
    parts.clawFoot,
    roomColors,
    rs * 0.78,
    rig.strideReach,
    rig.lungePower,
  );
  drawChalkjawModularLeg(
    actCtx,
    shoulders.x + f * 1 * rs,
    shoulders.y + 6 * rs,
    floorLocalY,
    f,
    true,
    false,
    gaitBase,
    moveFactor,
    state,
    parts.clawFoot,
    roomColors,
    rs * 0.78,
    rig.strideReach,
    rig.lungePower,
  );

  const jawOpen =
    (project.fisobsCreature.combat?.enabled !== false &&
      rig.jawSnapOnHunt &&
      state === 'hunt' &&
      Math.sin(sim.lungePhase) > -0.25) ||
    cursor.clickPulse > 0.12;
  const headImg = jawOpen ? parts.headOpen : parts.headClosed;

  let headTilt = state === 'stunned' ? 0.25 : state === 'hunt' ? 0.06 : 0.1;
  if (options.followCursor && cursor.active && state !== 'stunned') {
    const hWorldX = headPivot.x - bufOffX;
    const hWorldY = headPivot.y - bufOffY;
    const lookDx = (cursor.x - hWorldX) * f;
    const lookDy = cursor.y - hWorldY;
    if (lookDx > -15) {
      headTilt = clamp(Math.atan2(lookDy, Math.max(18, lookDx)), -0.42, 0.42);
    }
  }

  actCtx.save();
  actCtx.imageSmoothingEnabled = false;
  actCtx.translate(Math.round(headPivot.x), Math.round(headPivot.y));
  actCtx.rotate(headTilt * f);
  if (f < 0) actCtx.scale(-1, 1);
  const qHeadScale = 0.72 * rs;
  const qhw = Math.round(headImg.width * qHeadScale);
  const qhh = Math.round(headImg.height * qHeadScale);
  const qPivotX = Math.round(parts.headClosed.width * 0.35 * qHeadScale);
  const qPivotY = Math.round(parts.headClosed.height * 0.56 * qHeadScale);
  actCtx.drawImage(headImg, -qPivotX, -qPivotY, qhw, qhh);
  actCtx.restore();

  finalizeModularPixelBuffer(
    actCtx,
    ACTOR_BUF_W,
    ACTOR_BUF_H,
    hexToRgb(roomColors.black),
    hexToRgb(roomColors.fog),
    0.04 + options.darkness * 0.28,
  );

  targetCtx.imageSmoothingEnabled = false;
  targetCtx.drawImage(
    actorBufferCanvas,
    centerWorldX - ACTOR_BUF_CX,
    centerWorldY - ACTOR_BUF_CY,
  );

  const chunkLookup = new Map(project.anatomy.bodyChunks.map((c) => [c.id, c]));
  const mapChunk = (id: string, pt: { x: number; y: number }, fallbackR: number): WorldChunkPos => {
    const c = chunkLookup.get(id) ?? project.anatomy.bodyChunks[0];
    return {
      chunk: c,
      x: pt.x - bufOffX,
      y: pt.y - bufOffY,
      radius: (c?.radius ?? fallbackR) * rs,
    };
  };
  return [
    mapChunk('head', headPivot, 10.5),
    mapChunk('shoulders', shoulders, 13),
    mapChunk('hips', hips, 11.5),
    mapChunk('tail-root', tailLocalPts[0], 6.5),
  ];
}

/**
 * Renders an entire creature into the reusable offscreen hard-edge pixel actor buffer,
 * quantizes alpha + draws a crisp 1px dark Rain World rim, and blits it crisp onto `targetCtx`.
 */
function renderQuantizedCreatureToMain(
  targetCtx: CanvasRenderingContext2D,
  project: CreatureProject,
  sim: CreatureSimState,
  floorY: number,
  roomColors: RainWorldPaletteColors,
  options: RenderViewportOptions,
  cursor: CursorTarget,
  roomLights: RoomLightSource[],
  emissiveDots: CrispEmissiveDot[],
  offsetX = 0,
  offsetY = 0,
  scaleOverride?: number,
  paletteOverride?: { bodyColor: string; accentColor: string; eyeColor: string; effectColor: string },
  ditherGhost = false,
): WorldChunkPos[] {
  if (!actorBufferCanvas) {
    actorBufferCanvas = document.createElement('canvas');
    actorBufferCanvas.width = ACTOR_BUF_W;
    actorBufferCanvas.height = ACTOR_BUF_H;
  }
  const actCtx = actorBufferCanvas.getContext('2d', { willReadFrequently: true });
  if (!actCtx) return [];

  actCtx.clearRect(0, 0, ACTOR_BUF_W, ACTOR_BUF_H);
  actCtx.imageSmoothingEnabled = false;

  const pose = computeAnimatedChunks(project, sim, options, offsetX, offsetY, scaleOverride);
  const centerWorldX = Math.round(sim.posX + offsetX);
  const centerWorldY = Math.round(sim.posY + offsetY);
  const bufOffX = ACTOR_BUF_CX - centerWorldX;
  const bufOffY = ACTOR_BUF_CY - centerWorldY;

  // Far-side appendages behind opaque body
  drawPixelAppendageLayer(
    actCtx,
    project,
    sim,
    pose.byId,
    bufOffX,
    bufOffY,
    floorY,
    pose.bodyPitch,
    roomColors,
    options,
    'far',
    ditherGhost ? [] : emissiveDots,
    paletteOverride,
    scaleOverride,
  );

  // Continuous opaque organic body + flat cel shading + crisp pixel markings + eyes + lure + atlas
  drawPixelCreatureBody(
    actCtx,
    project,
    sim,
    pose.spine,
    pose.satellites,
    pose.byId,
    bufOffX,
    bufOffY,
    roomColors,
    options,
    cursor,
    ditherGhost ? [] : roomLights,
    ditherGhost ? [] : emissiveDots,
    paletteOverride,
    scaleOverride,
  );

  // Near-side appendages in front of opaque body
  drawPixelAppendageLayer(
    actCtx,
    project,
    sim,
    pose.byId,
    bufOffX,
    bufOffY,
    floorY,
    pose.bodyPitch,
    roomColors,
    options,
    'near',
    ditherGhost ? [] : emissiveDots,
    paletteOverride,
    scaleOverride,
  );

  // Hard-edge pixel quantize (alpha < 128 -> 0, >= 128 -> 255) + crisp 1px dark silhouette rim!
  const outlineRgb = mixRgb(hexToRgb(paletteOverride?.bodyColor ?? project.anatomy.palette.bodyColor), hexToRgb(roomColors.black), 0.82);
  quantizeAndOutlineActorBuffer(actCtx, ACTOR_BUF_W, ACTOR_BUF_H, outlineRgb, {
    active: ditherGhost,
  });

  // Crisp 1:1 integer pixel blit onto room canvas
  targetCtx.imageSmoothingEnabled = false;
  targetCtx.drawImage(
    actorBufferCanvas,
    centerWorldX - ACTOR_BUF_CX,
    centerWorldY - ACTOR_BUF_CY,
  );

  return Array.from(pose.byId.values());
}

/**
 * Composites a complete authentic Rain World in-game frame onto `targetCanvas` (1400x800).
 * Layer order matches Rain World's real `RoomCamera`:
 *   1. Palette-shaded Rain World Drizzle Room
 *   2. Optional 20px tile grid
 *   3. Room Darkness Veil with `destination-out` radial `LightSource` cutouts lighting the brickwork!
 *   4. Subtle colored ambient wall tint strictly BEHIND actors (alpha <= 0.14)
 *   5. Optional Watcher Ripple shimmer strictly BEHIND creature
 *   6. Hard-edge crisp pixelated Survivor Slugcat, Lantern Mouse, and Custom Creature / Item ON TOP!
 *   7. Tiny crisp 1-2px pixel emissive accents right on eyes/lure/bio-nodes
 *   8. Optional debug Hitbox / Chunk overlay
 */
export function renderInGameFrame(
  targetCanvas: HTMLCanvasElement,
  roomCanvas: HTMLCanvasElement,
  roomColors: RainWorldPaletteColors,
  bounds: RoomPlayableBounds,
  project: CreatureProject,
  sim: CreatureSimState,
  options: RenderViewportOptions,
  cursor: CursorTarget,
): void {
  const w = roomCanvas.width || 1400;
  const h = roomCanvas.height || 800;
  if (targetCanvas.width !== w || targetCanvas.height !== h) {
    targetCanvas.width = w;
    targetCanvas.height = h;
  }

  const ctx = targetCanvas.getContext('2d');
  if (!ctx) return;

  ctx.imageSmoothingEnabled = false;

  // 1. Draw real LevelColor-shaded Rain World Drizzle room
  ctx.drawImage(roomCanvas, 0, 0);

  // 2. Optional 20px Rain World tile grid
  if (options.showTileGrid) {
    ctx.save();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.08)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let x = 0; x <= w; x += TILE_PX) {
      ctx.moveTo(x + 0.5, 0);
      ctx.lineTo(x + 0.5, h);
    }
    for (let y = 0; y <= h; y += TILE_PX) {
      ctx.moveTo(0, y + 0.5);
      ctx.lineTo(w, y + 0.5);
    }
    ctx.stroke();
    ctx.restore();
  }

  // Pre-gather Room LightSources so Darkness Veil punches out real light holes on the room BEHIND actors!
  const roomLights: RoomLightSource[] = [];
  const emissiveDots: CrispEmissiveDot[] = [];
  const isItem = project.tier === 'fisobs-item';

  if (options.showLanternMouse) {
    roomLights.push({
      x: bounds.mouseX,
      y: bounds.mouseY - 6,
      radius: 95,
      color: '#7ce8ff',
      strength: 0.75,
    });
  }

  if (!isItem) {
    const prePose = computeAnimatedChunks(project, sim, options);
    for (const { pos } of prePose.satellites) {
      roomLights.push({
        x: pos.x,
        y: pos.y,
        radius: Math.max(165, pos.radius * 24),
        color: project.anatomy.palette.accentColor,
        strength: 1.0,
      });
    }
    if (project.anatomy.palette.pattern === 'bioluminescent' && prePose.spine.length > 0) {
      const mid = prePose.spine[Math.floor(prePose.spine.length / 2)];
      roomLights.push({
        x: mid.x,
        y: mid.y,
        radius: Math.max(145, mid.radius * 10),
        color: project.anatomy.palette.effectColor,
        strength: 0.72,
      });
    }
  } else if (project.fisobsItem.glowing) {
    const itemRadius = clamp(Math.round(project.fisobsItem.radius * 1.15), 5, 22);
    const estHandX = bounds.slugcatX + 7;
    const estHandY = bounds.floorY - 17;
    let lx = estHandX;
    let ly = estHandY;
    if (options.animationState === 'move' || options.animationState === 'hunt') {
      const cycle = sim.throwClock % 2.1;
      const destX =
        options.followCursor && cursor.active
          ? clamp(cursor.x, 120, 1280)
          : clamp(bounds.slugcatX + 320, 260, 1180);
      const destY = bounds.floorY - itemRadius;
      if (cycle < 1.25) {
        const t = cycle / 1.25;
        const arcH = clamp(project.fisobsItem.throwSpeed * 2.6, 50, 170);
        lx = lerp(estHandX, destX, t);
        ly = lerp(estHandY - 4, destY, t) - Math.sin(t * Math.PI) * arcH;
      } else {
        lx = destX + (cycle - 1.25) * 22;
        ly = destY;
      }
    } else if (options.animationState === 'stunned') {
      lx = bounds.centerX;
      ly = bounds.floorY - itemRadius;
    }
    roomLights.push({
      x: lx,
      y: ly,
      radius: clamp(project.fisobsItem.glowRadius * 1.15, 70, 260),
      color: project.fisobsItem.glowColor || project.anatomy.palette.accentColor,
      strength: 0.9,
    });
  }

  // 3. Rain World Room Darkness Veil with `destination-out` LightSource cutouts!
  // Illuminates the actual Rain World brickwork, arches, and pipes BEHIND the creature!
  const glowMul = clamp(options.lightGlow, 0, 2);
  if (options.darkness > 0.02) {
    if (!darknessCanvas || darknessCanvas.width !== w || darknessCanvas.height !== h) {
      darknessCanvas = document.createElement('canvas');
      darknessCanvas.width = w;
      darknessCanvas.height = h;
    }
    const dCtx = darknessCanvas.getContext('2d');
    if (dCtx) {
      dCtx.clearRect(0, 0, w, h);
      dCtx.globalCompositeOperation = 'source-over';
      dCtx.fillStyle = mixHex(roomColors.black, '#020205', 0.45, clamp(options.darkness * 0.74, 0, 0.88));
      dCtx.fillRect(0, 0, w, h);

      if (glowMul > 0.02 && roomLights.length > 0) {
        dCtx.globalCompositeOperation = 'destination-out';
        for (const light of roomLights) {
          const rad = light.radius * (0.65 + glowMul * 0.42);
          const cutAlpha = clamp(light.strength * glowMul * 0.95, 0, 0.98);
          const g = dCtx.createRadialGradient(light.x, light.y, 4, light.x, light.y, rad);
          g.addColorStop(0, `rgba(0,0,0,${cutAlpha.toFixed(3)})`);
          g.addColorStop(0.55, `rgba(0,0,0,${(cutAlpha * 0.48).toFixed(3)})`);
          g.addColorStop(1, 'rgba(0,0,0,0)');
          dCtx.fillStyle = g;
          dCtx.beginPath();
          dCtx.arc(light.x, light.y, rad, 0, Math.PI * 2);
          dCtx.fill();
        }
      }
      ctx.drawImage(darknessCanvas, 0, 0);
    }
  }

  // 4. Very subtle ambient wall glow tint strictly BEHIND actors (alpha <= 0.14, zero haze over creature!)
  if (glowMul > 0.02 && roomLights.length > 0) {
    ctx.save();
    ctx.globalCompositeOperation = 'screen';
    for (const light of roomLights) {
      const rad = light.radius * (0.62 + glowMul * 0.35);
      const wallAlpha = clamp(0.14 * light.strength * Math.min(1.25, glowMul), 0, 0.16);
      const g = ctx.createRadialGradient(light.x, light.y, 2, light.x, light.y, rad);
      g.addColorStop(0, mixHex(light.color, '#ffffff', 0.1, wallAlpha));
      g.addColorStop(0.5, mixHex(light.color, light.color, 0, wallAlpha * 0.4));
      g.addColorStop(1, mixHex(light.color, light.color, 0, 0));
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(light.x, light.y, rad, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  // 5. Optional Watcher Ripple Aura (drawn strictly BEHIND creature as subtle pixel-stepped shimmer!)
  if (options.watcherRipple) {
    ctx.save();
    for (let ring = 0; ring < 2; ring++) {
      const phase = (sim.time * 0.55 + ring * 0.5) % 1;
      const rad = Math.round(32 + phase * 82);
      const alpha = Math.sin(phase * Math.PI) * 0.24;
      const col = mixHex('#a855f7', '#22d3ee', phase, alpha);
      ctx.fillStyle = col;
      // Pixel-stepped dotted shimmer ring (no smooth neon vector loops!)
      const steps = 36;
      for (let s = 0; s < steps; s++) {
        const ang = (s / steps) * Math.PI * 2;
        const rx = Math.round(sim.posX + Math.cos(ang) * rad);
        const ry = Math.round(sim.posY + Math.sin(ang) * (rad * 0.65));
        ctx.fillRect(rx, ry, 2, 2);
      }
    }
    ctx.restore();
  }

  // 6. Crisp 1:1 Hard-Edge Pixel Actors ON TOP of Room & Lighting!
  let slugHand = { handX: bounds.slugcatX + 8, handY: bounds.floorY - 17 };
  if (options.showSlugcat || isItem) {
    slugHand = drawPixelSurvivorSlugcat(
      ctx,
      bounds.slugcatX,
      bounds.floorY,
      sim.posX,
      sim.posY,
      sim.time,
      roomColors,
      options.darkness,
      !isItem,
    );
  }
  if (options.showLanternMouse) {
    drawPixelLanternMouse(
      ctx,
      bounds.mouseX,
      bounds.mouseY,
      sim.time,
      roomColors,
      [],
      emissiveDots,
    );
  }
  if (options.showPinkLizardRef) {
    // Perched neatly to the right of the creature & Slugcat, avoiding Lantern Mouse overlap
    let lizardX = clamp(Math.round(bounds.centerX + 165), 760, 1140);
    if (options.showLanternMouse && Math.abs(lizardX - bounds.mouseX) < 62) {
      lizardX = bounds.mouseX > 900 ? bounds.mouseX - 78 : bounds.mouseX + 82;
    }
    drawPixelVanillaPinkLizard(
      ctx,
      clamp(lizardX, 660, 1210),
      bounds.floorY,
      sim.time,
      roomColors,
      options.darkness,
      Boolean(options.showHitboxes || options.showTexelGrid),
    );
  }

  let hitboxChunks: WorldChunkPos[] = [];
  if (isItem) {
    drawTier3ItemScene(
      ctx,
      project,
      sim,
      bounds,
      slugHand,
      roomColors,
      options,
      cursor,
      [],
      emissiveDots,
    );
  } else {
    // Tier 1 CWT Optional "Compare Vanilla vs Variant" crisp dithered baseline
    if (project.tier === 'cwt-variant' && options.compareVanilla) {
      const vanillaOffset = sim.facing >= 0 ? -145 : 145;
      const vanillaPal = {
        bodyColor: '#3f3444',
        accentColor: '#d97ca8',
        eyeColor: '#e4e4e7',
        effectColor: '#c084fc',
      };
      renderQuantizedCreatureToMain(
        ctx,
        project,
        sim,
        bounds.floorY,
        roomColors,
        { ...options, showBodyAtlas: false },
        cursor,
        [],
        [],
        vanillaOffset,
        2,
        1.0,
        vanillaPal,
        true,
      );

      ctx.save();
      ctx.font = 'bold 10px ui-monospace, monospace';
      ctx.textAlign = 'center';
      ctx.fillStyle = 'rgba(228,228,231,0.85)';
      ctx.fillText(
        `Vanilla ${project.cwtVariant.baseCreatureType} (1.0×)`,
        Math.round(sim.posX + vanillaOffset),
        Math.round(sim.posY - 52),
      );
      ctx.fillStyle = project.anatomy.palette.accentColor;
      ctx.fillText(
        `CWT ${project.cwtVariant.variantName} (${project.cwtVariant.sizeScale.toFixed(2)}×)`,
        Math.round(sim.posX),
        Math.round(sim.posY - 60),
      );
      ctx.restore();
    }

    // Active Custom Creature (generic multi-tail modular beast rig -> Chalkjaw Skullcrawler rig -> procedural pixel sprite)
    const modularBeastParts = resolveModularBeastParts(project);
    const chalkjawParts = modularBeastParts ? null : resolveChalkjawParts(project);
    hitboxChunks = modularBeastParts
      ? renderModularBeastToMain(
          ctx,
          project,
          modularBeastParts,
          sim,
          bounds.floorY,
          roomColors,
          options,
          cursor,
          emissiveDots,
        )
      : chalkjawParts
      ? renderChalkjawModularToMain(
          ctx,
          project,
          chalkjawParts,
          sim,
          bounds.floorY,
          roomColors,
          options,
          cursor,
        )
      : renderQuantizedCreatureToMain(
          ctx,
          project,
          sim,
          bounds.floorY,
          roomColors,
          options,
          cursor,
          [],
          emissiveDots,
        );
  }

  // 7. Tiny Crisp 1-2px Emissive Pixel Accents right on Eyes / Lure Core / Bio-Nodes (zero blurry smudge!)
  if (glowMul > 0.05 && emissiveDots.length > 0) {
    ctx.save();
    for (const dot of emissiveDots) {
      if (dot.haloColor) {
        // Crisp 1px pixel halo ring around lure orb only
        ctx.fillStyle = mixHex(dot.haloColor, '#ffffff', 0.15, 0.72);
        ctx.fillRect(
          dot.x - Math.floor(dot.w / 2) - 1,
          dot.y - Math.floor(dot.h / 2) - 1,
          dot.w + 2,
          dot.h + 2,
        );
      }
      ctx.fillStyle = dot.color;
      ctx.fillRect(dot.x - Math.floor(dot.w / 2), dot.y - Math.floor(dot.h / 2), dot.w, dot.h);
    }
    ctx.restore();
  }

  // 8. Optional Hitbox / BodyChunk Debug Overlay
  if (options.showHitboxes && hitboxChunks.length > 0) {
    ctx.save();
    const map = new Map(hitboxChunks.map((c) => [c.chunk.id, c]));
    ctx.strokeStyle = 'rgba(245, 158, 11, 0.72)';
    ctx.lineWidth = 1;
    ctx.setLineDash([3, 3]);
    for (const edge of project.anatomy.chunkConnections) {
      const a = map.get(edge.fromId);
      const b = map.get(edge.toId);
      if (!a || !b) continue;
      ctx.beginPath();
      ctx.moveTo(Math.round(a.x), Math.round(a.y));
      ctx.lineTo(Math.round(b.x), Math.round(b.y));
      ctx.stroke();
    }

    ctx.setLineDash([]);
    ctx.font = '10px ui-monospace, monospace';
    for (const c of hitboxChunks) {
      ctx.strokeStyle = 'rgba(34, 211, 238, 0.85)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(Math.round(c.x), Math.round(c.y), Math.round(c.radius), 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = 'rgba(34, 211, 238, 0.92)';
      ctx.fillText(
        `${c.chunk.label} (${c.radius.toFixed(0)}px)`,
        Math.round(c.x + c.radius + 4),
        Math.round(c.y + 3),
      );
    }
    ctx.restore();
  }

  // 9. Optional 1px RW PPU Calibration Ruler (complements live CSS 1px texel grid at 2x/3x zoom)
  if (options.showTexelGrid) {
    const rulerX = Math.round(sim.posX - 100);
    const rulerY = Math.round(bounds.floorY + 12);
    ctx.save();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.28)';
    ctx.lineWidth = 1;
    // 200px = 10 Rain World tiles calibration bar with 20px tile & 5px sub-ticks
    ctx.beginPath();
    ctx.moveTo(rulerX + 0.5, rulerY + 0.5);
    ctx.lineTo(rulerX + 200.5, rulerY + 0.5);
    for (let dx = 0; dx <= 200; dx += 5) {
      const tickH = dx % 20 === 0 ? 7 : 3;
      ctx.moveTo(rulerX + dx + 0.5, rulerY + 0.5);
      ctx.lineTo(rulerX + dx + 0.5, rulerY - tickH + 0.5);
    }
    ctx.stroke();
    ctx.font = 'bold 9px ui-monospace, monospace';
    ctx.fillStyle = 'rgba(226, 232, 240, 0.8)';
    ctx.textAlign = 'left';
    ctx.fillText('1:1 PPU Ruler · 1 Tile = 20px (10 tiles shown)', rulerX, rulerY + 11);
    ctx.restore();
  }
}
