import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  BookOpen,
  Camera,
  Circle,
  Copy,
  Droplets,
  FlipHorizontal2,
  FlipVertical2,
  Grid2x2,
  PaintBucket,
  Plus,
  Sparkles,
  Square,
  Sun,
  Moon,
  Trash2,
  Wand2,
  ClipboardPaste,
} from 'lucide-react';
import {
  COMMON_AMBIENT_SOUNDS,
  EDITOR_TOOL_META,
  GEO_META,
  GEO_TYPE,
  INSECT_GROUP_SPECIES,
  MULTIPLAYER_ITEM_META,
  OBJECT_META,
  OBJECT_TYPE,
  type AmbientSoundType,
  type EditorToolId,
  type GeoTypeId,
  type ObjectTypeId,
} from '@shared/constants';
import { ARENA_STAMP_MAP, ARENA_STAMP_PRESETS } from '@shared/stamps';
import type { ArenaStampId, CardinalDirection, LayerIndex } from '@shared/types';
import { useArenaStore } from '@/store/useArenaStore';
import {
  useUIStore,
  type ArenaObjectKind,
  type EntranceSubTool,
  type PoleSubTool,
  type ShapeSubTool,
  type TilePlaceMode,
} from '@/store/useUIStore';
import { selectEditorTool } from './toolSync';
import {
  clearMarqueeSelection,
  copyMarqueeSelection,
  fillMarqueeSelection,
  flipMarqueeSelection,
  pasteClipboardAt,
} from '@/tools/clipboardHelpers';

const BRUSH_GEO_CHOICES: GeoTypeId[] = [
  GEO_TYPE.SOLID,
  GEO_TYPE.AIR,
  GEO_TYPE.PLATFORM,
  GEO_TYPE.GLASS,
  GEO_TYPE.SLOPE_RIGHT_UP,
  GEO_TYPE.SLOPE_LEFT_UP,
  GEO_TYPE.SLOPE_RIGHT_DOWN,
  GEO_TYPE.SLOPE_LEFT_DOWN,
];

const HAZARD_OBJECT_CHOICES: ObjectTypeId[] = [
  OBJECT_TYPE.CRACK,
  OBJECT_TYPE.HIVE,
  OBJECT_TYPE.WATERFALL,
  OBJECT_TYPE.WORM_GRASS,
  OBJECT_TYPE.FORBID_FLY_CHAIN,
  OBJECT_TYPE.ROCK,
  OBJECT_TYPE.SPEAR,
  OBJECT_TYPE.GARBAGE_WORM,
];

const ARENA_FOOD_TYPES = [
  'DangleFruit',
  'WaterNut',
  'SeedCob',
  'JellyFish',
  'SlimeMold',
  'Mushroom',
  'BubbleGrass',
  'FlyLure',
  'PuffBall',
  'FirecrackerPlant',
  'SporePlant',
  'Lantern',
  'FlareBomb',
] as const;

const ARENA_OBJECT_KINDS: Array<{ id: ArenaObjectKind; label: string }> = [
  { id: 'MultiplayerItem', label: 'MultiplayerItem' },
  { id: 'Food', label: 'Food / Flora' },
  { id: 'InsectGroup', label: 'Insect / Firefly' },
  { id: 'LightBeam', label: 'LightBeam' },
  { id: 'LightSource', label: 'LightSource' },
  { id: 'SpotLight', label: 'SpotLight' },
  { id: 'AmbientSound', label: 'AmbientSound' },
  { id: 'CustomDecal', label: 'CustomDecal' },
];

const ENTRANCE_SUBTOOLS: Array<{ id: EntranceSubTool; toolId: EditorToolId; label: string }> = [
  { id: 'room_entrance', toolId: 'room_entrance', label: 'Room Entrance' },
  { id: 'creature_den', toolId: 'creature_den', label: 'Creature Den' },
  { id: 'shortcut_entrance', toolId: 'shortcut_entrance', label: 'Shortcut Mouth' },
  { id: 'shortcut_path', toolId: 'shortcut_path', label: 'Shortcut Path' },
  { id: 'auto_route', toolId: 'shortcut_path', label: 'Auto-Route Pipe' },
  { id: 'whack_a_mole', toolId: 'whack_a_mole', label: 'Whack-a-Mole' },
  { id: 'garbage_worm', toolId: 'garbage_worm', label: 'Garbage Hole' },
  { id: 'scavenger_hole', toolId: 'scavenger_hole', label: 'Scav Hole' },
  { id: 'stamp', toolId: 'stamp', label: 'Gate / Stamp' },
];

const SHAPE_SUBTOOLS: Array<{ id: ShapeSubTool; toolId: EditorToolId; label: string }> = [
  { id: 'line', toolId: 'geo_line', label: 'Line' },
  { id: 'rect', toolId: 'geo_rect', label: 'Rect' },
  { id: 'rect_hollow', toolId: 'geo_rect', label: 'Hollow Rect' },
  { id: 'ellipse', toolId: 'geo_rect', label: 'Ellipse' },
  { id: 'hill', toolId: 'organic_sculpt', label: 'Organic Hill' },
];

const POLE_SUBTOOLS: Array<{ id: PoleSubTool; toolId: EditorToolId; label: string }> = [
  { id: 'h', toolId: 'pole_h', label: 'Horizontal Pole' },
  { id: 'v', toolId: 'pole_v', label: 'Vertical Pole' },
  { id: 'cross', toolId: 'pole_cross', label: 'Cross Pole' },
  { id: 'hive', toolId: 'object_brush', label: 'Batfly Hive' },
  { id: 'forbid_fly', toolId: 'object_brush', label: 'Forbid Fly Chain' },
];

function Divider() {
  return <div className="w-px h-5 bg-zinc-800 shrink-0" />;
}

export function ToolOptionsBar() {
  const ui = useUIStore();
  const room = useArenaStore((s) => s.room);
  const materials = useArenaStore((s) => s.materials);
  const tiles = useArenaStore((s) => s.tiles);
  const applyPatch = useArenaStore((s) => s.applyPatch);
  const showToast = useArenaStore((s) => s.showToast);

  const toolMeta = EDITOR_TOOL_META.find((t) => t.id === ui.activeTool);
  const selectedMaterialMeta = materials.find((m) => m.name === ui.activeMaterial);
  const selectedTileMeta = tiles.find((t) => t.name === ui.activeTile);
  const activeStampPreset = ARENA_STAMP_MAP[ui.activeStampId];

  const isGeoBrushTool =
    ui.activeTool === 'geo_brush' ||
    ui.activeTool === 'geo_eraser' ||
    ui.activeTool === 'geo_fill' ||
    ui.activeTool === 'geo_slope' ||
    ui.activeTool === 'geo_platform' ||
    ui.activeTool === 'geo_glass';

  const isShapeTool =
    ui.activeTool === 'geo_rect' ||
    ui.activeTool === 'geo_line' ||
    ui.activeTool === 'organic_sculpt';

  const isPoleTool =
    ui.activeTool === 'pole_v' ||
    ui.activeTool === 'pole_h' ||
    ui.activeTool === 'pole_cross' ||
    ui.activeTool === 'object_brush';

  const isEntranceTool =
    ui.activeTool === 'room_entrance' ||
    ui.activeTool === 'shortcut_entrance' ||
    ui.activeTool === 'shortcut_path' ||
    ui.activeTool === 'creature_den' ||
    ui.activeTool === 'whack_a_mole' ||
    ui.activeTool === 'garbage_worm' ||
    ui.activeTool === 'scavenger_hole' ||
    ui.activeTool === 'stamp';

  const isMaterialOrTileTool =
    ui.activeTool === 'material_brush' || ui.activeTool === 'tile_place';

  const isPropOrRopeTool =
    ui.activeTool === 'prop_place' || ui.activeTool === 'rope_place';

  const isArenaObjectTool =
    ui.activeTool === 'placed_object' || ui.activeTool === 'ambient_sound';

  const jumpToCatalog = (sub: 'materials' | 'tiles' | 'props' | 'effects' | 'arena_items' | 'stamps') => {
    ui.setRightTab('catalog');
    ui.setCatalogTab(sub);
  };

  const renderLayerPills = () => (
    <div className="flex items-center gap-1 ml-auto shrink-0 pl-2 border-l border-zinc-800">
      <span className="text-[10px] uppercase tracking-wider text-zinc-500 mr-0.5">Layer</span>
      {([1, 2, 3] as LayerIndex[]).map((l) => (
        <button
          key={l}
          type="button"
          onClick={() => ui.setActiveLayer(l)}
          title={`Switch work layer to Layer ${l} (key ${l})`}
          className={`h-6 px-2 rounded text-[11px] font-mono font-semibold transition-colors cursor-pointer ${
            ui.activeLayer === l
              ? l === 1
                ? 'bg-cyan-500/20 text-cyan-300 ring-1 ring-cyan-500/60'
                : l === 2
                  ? 'bg-amber-500/20 text-amber-300 ring-1 ring-amber-500/60'
                  : 'bg-purple-500/20 text-purple-300 ring-1 ring-purple-500/60'
              : 'bg-[#272a30] text-zinc-400 hover:text-zinc-200'
          }`}
        >
          L{l}
        </button>
      ))}
    </div>
  );

  return (
    <div className="h-10 bg-[#1f2126] border-b border-zinc-800 px-3 flex items-center gap-2.5 overflow-x-auto shrink-0 text-xs">
      {/* Active Tool Badge */}
      <div className="flex items-center gap-1.5 shrink-0 pr-2 border-r border-zinc-800">
        <span className="font-semibold text-cyan-300 whitespace-nowrap">
          {toolMeta?.label ?? ui.activeTool}
        </span>
        {toolMeta?.shortcut && (
          <kbd className="px-1 py-0.5 rounded bg-[#272a30] border border-zinc-700 text-[10px] font-mono text-zinc-400">
            {toolMeta.shortcut}
          </kbd>
        )}
      </div>

      {/* Marquee Select Options */}
      {ui.activeTool === 'select_marquee' && (
        <>
          <div className="flex items-center gap-1">
            <button
              type="button"
              disabled={!ui.marquee}
              onClick={() => {
                const n = copyMarqueeSelection();
                showToast(n > 0 ? `Copied ${n} cell(s)` : 'Select cells first', 'info');
              }}
              className="h-6 px-2 rounded bg-[#272a30] hover:bg-[#32363f] border border-zinc-700/70 text-zinc-200 disabled:opacity-35 inline-flex items-center gap-1 cursor-pointer"
              title="Copy marquee cells (Ctrl+C)"
            >
              <Copy className="w-3 h-3" />
              Copy
            </button>
            <button
              type="button"
              disabled={!ui.clipboard || ui.clipboard.length === 0}
              onClick={() => void pasteClipboardAt()}
              className="h-6 px-2 rounded bg-[#272a30] hover:bg-[#32363f] border border-zinc-700/70 text-zinc-200 disabled:opacity-35 inline-flex items-center gap-1 cursor-pointer"
              title="Paste clipboard (Ctrl+V)"
            >
              <ClipboardPaste className="w-3 h-3" />
              Paste
              {ui.clipboard && ui.clipboard.length > 0 && (
                <span className="text-[10px] font-mono text-cyan-300">({ui.clipboard.length})</span>
              )}
            </button>
            <button
              type="button"
              disabled={!ui.marquee}
              onClick={() => void fillMarqueeSelection()}
              className="h-6 px-2 rounded bg-[#272a30] hover:bg-[#32363f] border border-zinc-700/70 text-zinc-200 disabled:opacity-35 inline-flex items-center gap-1 cursor-pointer"
              title="Fill marquee with active geometry"
            >
              <PaintBucket className="w-3 h-3" />
              Fill
            </button>
            <button
              type="button"
              disabled={!ui.marquee}
              onClick={() => void clearMarqueeSelection()}
              className="h-6 px-2 rounded bg-[#272a30] hover:bg-red-500/20 hover:text-red-200 border border-zinc-700/70 text-zinc-200 disabled:opacity-35 inline-flex items-center gap-1 cursor-pointer"
              title="Clear marquee to Air (Delete)"
            >
              <Trash2 className="w-3 h-3" />
              Clear
            </button>
          </div>
          <Divider />
          <div className="flex items-center gap-1">
            <button
              type="button"
              disabled={!ui.marquee}
              onClick={() => void flipMarqueeSelection('h')}
              className="h-6 px-2 rounded bg-[#272a30] hover:bg-[#32363f] border border-zinc-700/70 text-zinc-200 disabled:opacity-35 inline-flex items-center gap-1 cursor-pointer"
              title="Flip selection horizontally (mirrors slopes)"
            >
              <FlipHorizontal2 className="w-3 h-3" />
              Flip H
            </button>
            <button
              type="button"
              disabled={!ui.marquee}
              onClick={() => void flipMarqueeSelection('v')}
              className="h-6 px-2 rounded bg-[#272a30] hover:bg-[#32363f] border border-zinc-700/70 text-zinc-200 disabled:opacity-35 inline-flex items-center gap-1 cursor-pointer"
              title="Flip selection vertically (mirrors slopes)"
            >
              <FlipVertical2 className="w-3 h-3" />
              Flip V
            </button>
          </div>
          {ui.marquee && (
            <span className="font-mono text-[11px] text-cyan-300">
              {Math.abs(ui.marquee.x2 - ui.marquee.x1) + 1}×
              {Math.abs(ui.marquee.y2 - ui.marquee.y1) + 1} tiles
            </span>
          )}
        </>
      )}

      {/* Eyedropper */}
      {ui.activeTool === 'eyedropper' && (
        <div className="flex items-center gap-3 text-zinc-400">
          <span>Click any tile to sample geometry, material, tile head, or prop.</span>
          <span className="font-mono text-zinc-200">
            Geo: <strong className="text-cyan-300">{GEO_META[ui.activeGeo].label}</strong>
          </span>
          <span className="font-mono text-zinc-200">
            Mat: <strong className="text-amber-300">{ui.activeMaterial}</strong>
          </span>
        </div>
      )}

      {/* Pan / Hand */}
      {ui.activeTool === 'pan' && (
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => ui.requestFit()}
            className="h-6 px-2 rounded bg-[#272a30] hover:bg-[#32363f] border border-zinc-700/70 text-zinc-200 cursor-pointer"
          >
            Fit Arena
          </button>
          <button
            type="button"
            onClick={() => ui.setZoom(16)}
            className="h-6 px-2 rounded bg-[#272a30] hover:bg-[#32363f] border border-zinc-700/70 text-zinc-200 cursor-pointer"
          >
            100%
          </button>
          <button
            type="button"
            onClick={() => ui.setZoom(32)}
            className="h-6 px-2 rounded bg-[#272a30] hover:bg-[#32363f] border border-zinc-700/70 text-zinc-200 cursor-pointer"
          >
            200%
          </button>
          <span className="text-zinc-500 text-[11px]">Hold Space + Drag anywhere to pan</span>
        </div>
      )}

      {/* Geo Brush / Eraser / Slope / Platform / Glass / Fill */}
      {isGeoBrushTool && (
        <>
          <div className="flex items-center gap-1 shrink-0">
            {BRUSH_GEO_CHOICES.map((gId) => {
              const meta = GEO_META[gId];
              const active = ui.activeGeo === gId;
              return (
                <button
                  key={gId}
                  type="button"
                  onClick={() => ui.setToolOptions({ activeGeo: gId })}
                  title={`${meta.label} — ${meta.description}`}
                  className={`h-6 px-2 rounded text-[11px] font-mono transition-colors cursor-pointer ${
                    active
                      ? 'bg-cyan-500/20 text-cyan-200 ring-1 ring-cyan-500/60'
                      : 'bg-[#272a30] text-zinc-300 hover:bg-[#32363f]'
                  }`}
                >
                  {meta.shortLabel}
                </button>
              );
            })}
          </div>
          <Divider />
          {ui.activeTool !== 'geo_fill' && (
            <>
              <label className="flex items-center gap-2 shrink-0">
                <span className="text-zinc-400">Size</span>
                <input
                  type="range"
                  min={1}
                  max={15}
                  value={ui.brushSize}
                  onChange={(e) => ui.setToolOptions({ brushSize: Number(e.target.value) })}
                  className="studio-slider w-20"
                />
                <span className="font-mono text-zinc-200 w-5 text-right tabular-nums">
                  {ui.brushSize}
                </span>
              </label>

              <div className="flex items-center bg-[#272a30] border border-zinc-700/70 rounded overflow-hidden shrink-0">
                <button
                  type="button"
                  onClick={() => ui.setToolOptions({ brushShape: 'circle' })}
                  title="Round brush"
                  className={`h-6 w-6 flex items-center justify-center cursor-pointer ${
                    ui.brushShape === 'circle' ? 'bg-cyan-500/25 text-cyan-300' : 'text-zinc-400'
                  }`}
                >
                  <Circle className="w-3 h-3" />
                </button>
                <button
                  type="button"
                  onClick={() => ui.setToolOptions({ brushShape: 'square' })}
                  title="Square brush"
                  className={`h-6 w-6 flex items-center justify-center cursor-pointer ${
                    ui.brushShape === 'square' ? 'bg-cyan-500/25 text-cyan-300' : 'text-zinc-400'
                  }`}
                >
                  <Square className="w-3 h-3" />
                </button>
              </div>

              <button
                type="button"
                onClick={() => ui.setToolOptions({ symmetryX: !ui.symmetryX })}
                title="Mirror brush strokes horizontally across Arena center"
                className={`h-6 px-2 rounded text-[11px] flex items-center gap-1 border transition-colors cursor-pointer shrink-0 ${
                  ui.symmetryX
                    ? 'bg-amber-500/20 border-amber-500/60 text-amber-200'
                    : 'bg-[#272a30] border-zinc-700/70 text-zinc-400 hover:text-zinc-200'
                }`}
              >
                <FlipHorizontal2 className="w-3 h-3" />
                Sym X
              </button>
            </>
          )}
        </>
      )}

      {/* Shape & Organic Sculpt Tools */}
      {isShapeTool && (
        <>
          <div className="flex items-center gap-1 shrink-0">
            {SHAPE_SUBTOOLS.map((st) => {
              const active = ui.activeShape === st.id;
              return (
                <button
                  key={st.id}
                  type="button"
                  onClick={() => selectEditorTool(st.toolId, { activeShape: st.id })}
                  className={`h-6 px-2 rounded text-[11px] transition-colors cursor-pointer ${
                    active
                      ? 'bg-cyan-500/20 text-cyan-200 ring-1 ring-cyan-500/60'
                      : 'bg-[#272a30] text-zinc-300 hover:bg-[#32363f]'
                  }`}
                >
                  {st.label}
                </button>
              );
            })}
          </div>
          <Divider />
          <div className="flex items-center gap-1 shrink-0">
            {[GEO_TYPE.SOLID, GEO_TYPE.AIR, GEO_TYPE.PLATFORM, GEO_TYPE.GLASS].map((gId) => (
              <button
                key={gId}
                type="button"
                onClick={() => ui.setToolOptions({ activeGeo: gId })}
                className={`h-6 px-2 rounded text-[11px] font-mono cursor-pointer ${
                  ui.activeGeo === gId
                    ? 'bg-amber-500/20 text-amber-200 ring-1 ring-amber-500/60'
                    : 'bg-[#272a30] text-zinc-400 hover:text-zinc-200'
                }`}
              >
                {GEO_META[gId].shortLabel}
              </button>
            ))}
          </div>
          {ui.activeTool === 'organic_sculpt' && room && (
            <>
              <Divider />
              <button
                type="button"
                onClick={() =>
                  void applyPatch(
                    [{ op: 'erode_edges', layers: [ui.activeLayer], strength: 0.45, autoSlopes: true }],
                    'Erode Edges'
                  )
                }
                className="h-6 px-2 rounded bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/40 text-amber-200 inline-flex items-center gap-1 cursor-pointer shrink-0"
              >
                <Wand2 className="w-3 h-3" />
                Erode Edges
              </button>
              <button
                type="button"
                onClick={() =>
                  void applyPatch(
                    [{ op: 'backdrop_framing', style: 'arches', layer: 3, spacing: 14 }],
                    'Backdrop Arches'
                  )
                }
                className="h-6 px-2 rounded bg-[#272a30] hover:bg-[#32363f] border border-zinc-700/70 text-zinc-200 inline-flex items-center gap-1 cursor-pointer shrink-0"
              >
                <Sparkles className="w-3 h-3 text-cyan-400" />
                L3 Arches
              </button>
            </>
          )}
        </>
      )}

      {/* Poles & Hazards */}
      {isPoleTool && (
        <>
          <div className="flex items-center gap-1 shrink-0">
            {POLE_SUBTOOLS.map((pm) => {
              const active = ui.poleMode === pm.id && (ui.activeTool !== 'object_brush' || pm.toolId === 'object_brush');
              return (
                <button
                  key={pm.id}
                  type="button"
                  onClick={() => {
                    const objPatch =
                      pm.id === 'hive'
                        ? { activeObject: OBJECT_TYPE.HIVE }
                        : pm.id === 'forbid_fly'
                          ? { activeObject: OBJECT_TYPE.FORBID_FLY_CHAIN }
                          : {};
                    selectEditorTool(pm.toolId, { poleMode: pm.id, ...objPatch });
                  }}
                  className={`h-6 px-2 rounded text-[11px] transition-colors cursor-pointer ${
                    active
                      ? 'bg-cyan-500/20 text-cyan-200 ring-1 ring-cyan-500/60'
                      : 'bg-[#272a30] text-zinc-300 hover:bg-[#32363f]'
                  }`}
                >
                  {pm.label}
                </button>
              );
            })}
          </div>
          {ui.activeTool === 'object_brush' && (
            <>
              <Divider />
              <select
                value={ui.activeObject}
                onChange={(e) =>
                  ui.setToolOptions({ activeObject: Number(e.target.value) as ObjectTypeId })
                }
                className="h-6 px-2 rounded bg-[#272a30] border border-zinc-700 text-zinc-100 text-xs outline-none focus:border-cyan-500"
              >
                {HAZARD_OBJECT_CHOICES.map((objId) => (
                  <option key={objId} value={objId}>
                    {OBJECT_META[objId].label}
                  </option>
                ))}
              </select>
            </>
          )}
        </>
      )}

      {/* Entrances, Shortcuts, Dens & Stamps */}
      {isEntranceTool && (
        <>
          <div className="flex items-center gap-1 shrink-0">
            {ENTRANCE_SUBTOOLS.map((st) => {
              const active = ui.entranceSubTool === st.id;
              return (
                <button
                  key={st.id}
                  type="button"
                  onClick={() => selectEditorTool(st.toolId, { entranceSubTool: st.id })}
                  className={`h-6 px-2 rounded text-[11px] transition-colors cursor-pointer whitespace-nowrap ${
                    active
                      ? 'bg-cyan-500/20 text-cyan-200 ring-1 ring-cyan-500/60'
                      : 'bg-[#272a30] text-zinc-300 hover:bg-[#32363f]'
                  }`}
                >
                  {st.label}
                </button>
              );
            })}
          </div>
          <Divider />

          {/* Facing Direction */}
          {(ui.entranceSubTool !== 'stamp' || activeStampPreset?.supportsFacing) &&
            ui.entranceSubTool !== 'shortcut_path' &&
            ui.entranceSubTool !== 'auto_route' && (
              <div className="flex items-center gap-1 shrink-0">
                <span className="text-zinc-400">Open</span>
                {(
                  [
                    { dir: 'left', icon: ArrowLeft },
                    { dir: 'right', icon: ArrowRight },
                    { dir: 'up', icon: ArrowUp },
                    { dir: 'down', icon: ArrowDown },
                  ] as Array<{ dir: CardinalDirection; icon: typeof ArrowLeft }>
                ).map(({ dir, icon: Icon }) => (
                  <button
                    key={dir}
                    type="button"
                    onClick={() => ui.setToolOptions({ entranceFacing: dir })}
                    title={`Open mouth facing ${dir}`}
                    className={`h-6 w-6 rounded flex items-center justify-center cursor-pointer ${
                      ui.entranceFacing === dir
                        ? 'bg-amber-500/25 text-amber-200 ring-1 ring-amber-500/60'
                        : 'bg-[#272a30] text-zinc-400 hover:text-zinc-200'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5" />
                  </button>
                ))}
              </div>
            )}

          {/* Stamp Controls */}
          {(ui.activeTool === 'stamp' || ui.entranceSubTool === 'stamp') && (
            <>
              <select
                value={ui.activeStampId}
                onChange={(e) =>
                  ui.setToolOptions({ activeStampId: e.target.value as ArenaStampId })
                }
                className="h-6 px-2 rounded bg-[#272a30] border border-zinc-700 text-zinc-100 text-xs outline-none focus:border-cyan-500"
              >
                {ARENA_STAMP_PRESETS.map((st) => (
                  <option key={st.id} value={st.id}>
                    {st.name} ({st.defaultWidth}×{st.defaultHeight})
                  </option>
                ))}
              </select>

              {activeStampPreset?.supportsFlip && (
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => ui.setToolOptions({ stampFlipX: !ui.stampFlipX })}
                    className={`h-6 px-1.5 rounded text-[11px] flex items-center gap-1 cursor-pointer ${
                      ui.stampFlipX
                        ? 'bg-amber-500/25 text-amber-200 ring-1 ring-amber-500/60'
                        : 'bg-[#272a30] text-zinc-400'
                    }`}
                    title="Flip Stamp Horizontally"
                  >
                    <FlipHorizontal2 className="w-3 h-3" />
                  </button>
                  <button
                    type="button"
                    onClick={() => ui.setToolOptions({ stampFlipY: !ui.stampFlipY })}
                    className={`h-6 px-1.5 rounded text-[11px] flex items-center gap-1 cursor-pointer ${
                      ui.stampFlipY
                        ? 'bg-amber-500/25 text-amber-200 ring-1 ring-amber-500/60'
                        : 'bg-[#272a30] text-zinc-400'
                    }`}
                    title="Flip Stamp Vertically"
                  >
                    <FlipVertical2 className="w-3 h-3" />
                  </button>
                </div>
              )}

              {activeStampPreset?.supportsFacing && (
                <label className="flex items-center gap-1.5 shrink-0">
                  <span className="text-zinc-400">Pipe</span>
                  <input
                    type="range"
                    min={1}
                    max={10}
                    value={ui.stampPipeLength}
                    onChange={(e) =>
                      ui.setToolOptions({ stampPipeLength: Number(e.target.value) })
                    }
                    className="studio-slider w-16"
                  />
                  <span className="font-mono text-zinc-200 tabular-nums w-4">
                    {ui.stampPipeLength}
                  </span>
                </label>
              )}

              <button
                type="button"
                onClick={() => jumpToCatalog('stamps')}
                className="h-6 px-2 rounded bg-[#272a30] hover:bg-[#32363f] border border-zinc-700/70 text-cyan-300 inline-flex items-center gap-1 cursor-pointer shrink-0"
              >
                <BookOpen className="w-3 h-3" />
                Stamps
              </button>
            </>
          )}
        </>
      )}

      {/* Material Brush & Tile Placer */}
      {isMaterialOrTileTool && (
        <>
          <div className="flex items-center bg-[#141518] border border-zinc-800 rounded p-0.5 shrink-0">
            <button
              type="button"
              onClick={() => selectEditorTool('material_brush')}
              className={`h-5 px-2 rounded text-[11px] cursor-pointer ${
                ui.activeTool === 'material_brush'
                  ? 'bg-[#2a2e37] text-cyan-300'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              Paint Material
            </button>
            <button
              type="button"
              onClick={() => selectEditorTool('tile_place')}
              className={`h-5 px-2 rounded text-[11px] cursor-pointer ${
                ui.activeTool === 'tile_place'
                  ? 'bg-[#2a2e37] text-cyan-300'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              Place Tile
            </button>
          </div>

          {ui.activeTool === 'material_brush' ? (
            <>
              <div className="flex items-center gap-1.5 px-2 h-6 rounded bg-[#272a30] border border-zinc-700/70 shrink-0">
                <span
                  className="w-3 h-3 rounded-sm border border-black/50 shrink-0"
                  style={{
                    backgroundColor: selectedMaterialMeta
                      ? `rgb(${selectedMaterialMeta.color.join(',')})`
                      : '#71717a',
                  }}
                />
                <span className="font-mono text-zinc-100">{ui.activeMaterial}</span>
              </div>
              <button
                type="button"
                onClick={() => jumpToCatalog('materials')}
                className="h-6 px-2 rounded bg-[#272a30] hover:bg-[#32363f] border border-zinc-700/70 text-cyan-300 inline-flex items-center gap-1 cursor-pointer shrink-0"
              >
                <BookOpen className="w-3 h-3" />
                Catalog
              </button>
              <Divider />
              <div className="flex items-center gap-0.5 bg-[#141518] p-0.5 rounded border border-zinc-800 shrink-0">
                {(
                  [
                    ['brush', 'Brush'],
                    ['rect', 'Rect'],
                    ['rect_hollow', 'Hollow'],
                    ['ellipse', 'Circle'],
                    ['line', 'Line'],
                    ['fill', 'Fill'],
                  ] as const
                ).map(([mId, label]) => (
                  <button
                    key={mId}
                    type="button"
                    onClick={() => ui.setToolOptions({ materialPaintMode: mId })}
                    title={`Material ${label} mode (hold Shift with Rect/Circle for 1:1 square/circle, Right-click to clear)`}
                    className={`h-5 px-2 rounded text-[11px] cursor-pointer ${
                      ui.materialPaintMode === mId
                        ? 'bg-amber-500/25 text-amber-200 ring-1 ring-amber-500/50'
                        : 'text-zinc-400 hover:text-zinc-200'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
              {ui.materialPaintMode === 'brush' && (
                <>
                  <Divider />
                  <label className="flex items-center gap-1.5 shrink-0">
                    <span className="text-zinc-400">Size</span>
                    <input
                      type="range"
                      min={1}
                      max={15}
                      value={ui.brushSize}
                      onChange={(e) => ui.setToolOptions({ brushSize: Number(e.target.value) })}
                      className="studio-slider w-16"
                    />
                    <span className="font-mono text-zinc-200 w-5 text-right tabular-nums">
                      {ui.brushSize}
                    </span>
                  </label>
                  <div className="flex items-center gap-0.5 bg-[#141518] p-0.5 rounded border border-zinc-800 shrink-0">
                    <button
                      type="button"
                      onClick={() => ui.setToolOptions({ brushShape: 'circle' })}
                      className={`h-5 w-6 rounded flex items-center justify-center cursor-pointer ${
                        ui.brushShape === 'circle'
                          ? 'bg-[#2a2e37] text-cyan-300'
                          : 'text-zinc-500 hover:text-zinc-200'
                      }`}
                      title="Circle Brush"
                    >
                      <Circle className="w-3 h-3" />
                    </button>
                    <button
                      type="button"
                      onClick={() => ui.setToolOptions({ brushShape: 'square' })}
                      className={`h-5 w-6 rounded flex items-center justify-center cursor-pointer ${
                        ui.brushShape === 'square'
                          ? 'bg-[#2a2e37] text-cyan-300'
                          : 'text-zinc-500 hover:text-zinc-200'
                      }`}
                      title="Square Brush"
                    >
                      <Square className="w-3 h-3" />
                    </button>
                  </div>
                </>
              )}
              <Divider />
              <button
                type="button"
                onClick={() => ui.setToolOptions({ materialSolidOnly: !ui.materialSolidOnly })}
                title="Only paint on Solid/Slope tiles on the active layer (Rain World ignores materials painted on Air)"
                className={`h-6 px-2 rounded text-[11px] border cursor-pointer shrink-0 ${
                  ui.materialSolidOnly
                    ? 'bg-cyan-500/20 border-cyan-500/60 text-cyan-200'
                    : 'bg-[#272a30] border-zinc-700/70 text-zinc-400 hover:text-zinc-200'
                }`}
              >
                Solid Only
              </button>
              <button
                type="button"
                onClick={() => ui.setToolOptions({ symmetryX: !ui.symmetryX })}
                title="Mirror material strokes horizontally across room center"
                className={`h-6 px-2 rounded text-[11px] border inline-flex items-center gap-1 cursor-pointer shrink-0 ${
                  ui.symmetryX
                    ? 'bg-cyan-500/20 border-cyan-500/60 text-cyan-200'
                    : 'bg-[#272a30] border-zinc-700/70 text-zinc-400 hover:text-zinc-200'
                }`}
              >
                <FlipHorizontal2 className="w-3 h-3" />
                Sym X
              </button>
            </>
          ) : (
            <>
              <div className="flex items-center gap-1.5 px-2 h-6 rounded bg-[#272a30] border border-zinc-700/70 shrink-0">
                <span className="font-mono text-zinc-100">
                  {ui.activeTile ?? 'None selected'}
                </span>
                {selectedTileMeta && (
                  <span className="text-[10px] font-mono text-zinc-400">
                    {selectedTileMeta.width}×{selectedTileMeta.height}
                  </span>
                )}
              </div>
              <button
                type="button"
                onClick={() => jumpToCatalog('tiles')}
                className="h-6 px-2 rounded bg-[#272a30] hover:bg-[#32363f] border border-zinc-700/70 text-cyan-300 inline-flex items-center gap-1 cursor-pointer shrink-0"
              >
                <BookOpen className="w-3 h-3" />
                Browse Tiles
              </button>
              <Divider />
              <div className="flex items-center gap-1 shrink-0">
                <span className="text-zinc-400">Mode</span>
                {(['normal', 'force', 'geometry'] as TilePlaceMode[]).map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => ui.setToolOptions({ tilePlaceMode: m })}
                    className={`h-6 px-2 rounded text-[11px] capitalize cursor-pointer ${
                      ui.tilePlaceMode === m
                        ? 'bg-amber-500/20 text-amber-200 ring-1 ring-amber-500/60'
                        : 'bg-[#272a30] text-zinc-400 hover:text-zinc-200'
                    }`}
                  >
                    {m}
                  </button>
                ))}
              </div>
            </>
          )}
        </>
      )}

      {/* Prop Placer & Catenary Rope */}
      {isPropOrRopeTool && (
        <>
          <div className="flex items-center bg-[#141518] border border-zinc-800 rounded p-0.5 shrink-0">
            <button
              type="button"
              onClick={() => selectEditorTool('prop_place')}
              className={`h-5 px-2 rounded text-[11px] cursor-pointer ${
                ui.activeTool === 'prop_place'
                  ? 'bg-[#2a2e37] text-cyan-300'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              Place Prop
            </button>
            <button
              type="button"
              onClick={() => selectEditorTool('rope_place')}
              className={`h-5 px-2 rounded text-[11px] cursor-pointer ${
                ui.activeTool === 'rope_place'
                  ? 'bg-[#2a2e37] text-cyan-300'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              Draw Catenary Rope
            </button>
          </div>
          <div className="flex items-center gap-1.5 px-2 h-6 rounded bg-[#272a30] border border-zinc-700/70 shrink-0">
            <span className="font-mono text-zinc-100">{ui.activeProp ?? 'None'}</span>
          </div>
          <button
            type="button"
            onClick={() => jumpToCatalog('props')}
            className="h-6 px-2 rounded bg-[#272a30] hover:bg-[#32363f] border border-zinc-700/70 text-cyan-300 inline-flex items-center gap-1 cursor-pointer shrink-0"
          >
            <BookOpen className="w-3 h-3" />
            Catalog
          </button>
          <Divider />
          <label className="flex items-center gap-1.5 shrink-0">
            <span className="text-zinc-400">Depth</span>
            <input
              type="range"
              min={0}
              max={29}
              value={ui.propDepth}
              onChange={(e) => ui.setToolOptions({ propDepth: Number(e.target.value) })}
              className="studio-slider w-20"
            />
            <span className="font-mono text-zinc-200 tabular-nums w-12">
              {ui.propDepth} (L{ui.propDepth < 10 ? 1 : ui.propDepth < 20 ? 2 : 3})
            </span>
          </label>
          {ui.activeTool === 'prop_place' ? (
            <>
              <label className="flex items-center gap-1.5 shrink-0">
                <span className="text-zinc-400">Scale</span>
                <input
                  type="number"
                  min={0.2}
                  max={5}
                  step={0.1}
                  value={ui.propScale}
                  onChange={(e) =>
                    ui.setToolOptions({ propScale: Math.max(0.2, Number(e.target.value) || 1) })
                  }
                  className="w-14 h-6 px-1.5 rounded bg-[#272a30] border border-zinc-700 font-mono text-zinc-100 text-xs"
                />
              </label>
              <label className="flex items-center gap-1.5 shrink-0">
                <span className="text-zinc-400">Rot°</span>
                <input
                  type="number"
                  min={-180}
                  max={180}
                  step={15}
                  value={ui.propRotation}
                  onChange={(e) =>
                    ui.setToolOptions({ propRotation: Number(e.target.value) || 0 })
                  }
                  className="w-14 h-6 px-1.5 rounded bg-[#272a30] border border-zinc-700 font-mono text-zinc-100 text-xs"
                />
              </label>
            </>
          ) : (
            <>
              <label className="flex items-center gap-1.5 shrink-0">
                <span className="text-zinc-400">Sag</span>
                <input
                  type="range"
                  min={0}
                  max={20}
                  step={0.5}
                  value={ui.ropeSag}
                  onChange={(e) => ui.setToolOptions({ ropeSag: Number(e.target.value) })}
                  className="studio-slider amber w-16"
                />
                <span className="font-mono text-zinc-200 w-6 tabular-nums">{ui.ropeSag}</span>
              </label>
              <select
                value={ui.ropeRelease}
                onChange={(e) =>
                  ui.setToolOptions({
                    ropeRelease: e.target.value as 'none' | 'left' | 'right',
                  })
                }
                className="h-6 px-2 rounded bg-[#272a30] border border-zinc-700 text-zinc-100 text-xs"
                title="Rope release mode"
              >
                <option value="none">Release: None</option>
                <option value="left">Release: Left</option>
                <option value="right">Release: Right</option>
              </select>
            </>
          )}
        </>
      )}

      {/* Effects Matrix Brush */}
      {ui.activeTool === 'effect_brush' && (
        <>
          <select
            value={ui.activeEffectIndex}
            onChange={(e) => ui.setToolOptions({ activeEffectIndex: Number(e.target.value) })}
            className="h-6 px-2 rounded bg-[#272a30] border border-zinc-700 text-zinc-100 text-xs max-w-[170px]"
          >
            {room && room.effects.length > 0 ? (
              room.effects.map((ef) => (
                <option key={ef.index} value={ef.index}>
                  #{ef.index} {ef.name} ({ef.paintedCells} cells)
                </option>
              ))
            ) : (
              <option value={0}>No effects in room</option>
            )}
          </select>
          <button
            type="button"
            onClick={() => jumpToCatalog('effects')}
            className="h-6 px-2 rounded bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-500/40 text-cyan-200 inline-flex items-center gap-1 cursor-pointer shrink-0"
          >
            <Plus className="w-3 h-3" />
            Add Effect
          </button>
          <Divider />
          <div className="flex items-center bg-[#141518] border border-zinc-800 rounded p-0.5 shrink-0">
            <button
              type="button"
              onClick={() => ui.setToolOptions({ effectMode: 'paint' })}
              className={`h-5 px-2 rounded text-[11px] cursor-pointer ${
                ui.effectMode === 'paint' ? 'bg-[#2a2e37] text-emerald-300' : 'text-zinc-400'
              }`}
            >
              Paint
            </button>
            <button
              type="button"
              onClick={() => ui.setToolOptions({ effectMode: 'erase' })}
              className={`h-5 px-2 rounded text-[11px] cursor-pointer ${
                ui.effectMode === 'erase' ? 'bg-[#2a2e37] text-rose-300' : 'text-zinc-400'
              }`}
            >
              Erase
            </button>
          </div>
          <label className="flex items-center gap-1.5 shrink-0">
            <span className="text-zinc-400">Strength</span>
            <input
              type="range"
              min={1}
              max={100}
              value={ui.effectIntensity}
              onChange={(e) => ui.setToolOptions({ effectIntensity: Number(e.target.value) })}
              className="studio-slider w-20"
            />
            <span className="font-mono text-zinc-200 w-7 text-right tabular-nums">
              {ui.effectIntensity}%
            </span>
          </label>
          <label className="flex items-center gap-1.5 shrink-0">
            <span className="text-zinc-400">Size</span>
            <input
              type="range"
              min={1}
              max={15}
              value={ui.brushSize}
              onChange={(e) => ui.setToolOptions({ brushSize: Number(e.target.value) })}
              className="studio-slider w-16"
            />
            <span className="font-mono text-zinc-200 w-4 tabular-nums">{ui.brushSize}</span>
          </label>
          <label className="flex items-center gap-1.5 shrink-0">
            <span className="text-zinc-400">Hardness</span>
            <input
              type="range"
              min={0.1}
              max={1}
              step={0.05}
              value={ui.brushHardness}
              onChange={(e) => ui.setToolOptions({ brushHardness: Number(e.target.value) })}
              className="studio-slider amber w-16"
            />
            <span className="font-mono text-zinc-200 w-8 tabular-nums">
              {Math.round(ui.brushHardness * 100)}%
            </span>
          </label>
        </>
      )}

      {/* Lightmap Brush */}
      {ui.activeTool === 'lightmap_brush' && (
        <>
          <div className="flex items-center bg-[#141518] border border-zinc-800 rounded p-0.5 shrink-0">
            <button
              type="button"
              onClick={() => ui.setToolOptions({ lightmapMode: 'light' })}
              className={`h-5 px-2 rounded text-[11px] inline-flex items-center gap-1 cursor-pointer ${
                ui.lightmapMode === 'light' ? 'bg-amber-500/25 text-amber-200' : 'text-zinc-400'
              }`}
            >
              <Sun className="w-3 h-3" />
              Sunlit
            </button>
            <button
              type="button"
              onClick={() => ui.setToolOptions({ lightmapMode: 'shadow' })}
              className={`h-5 px-2 rounded text-[11px] inline-flex items-center gap-1 cursor-pointer ${
                ui.lightmapMode === 'shadow' ? 'bg-indigo-500/25 text-indigo-200' : 'text-zinc-400'
              }`}
            >
              <Moon className="w-3 h-3" />
              Shaded
            </button>
          </div>
          <label className="flex items-center gap-1.5 shrink-0">
            <span className="text-zinc-400">Radius</span>
            <input
              type="range"
              min={1}
              max={15}
              value={ui.brushSize}
              onChange={(e) => ui.setToolOptions({ brushSize: Number(e.target.value) })}
              className="studio-slider w-16"
            />
            <span className="font-mono text-zinc-200 w-4 tabular-nums">{ui.brushSize}</span>
          </label>
          <label className="flex items-center gap-1.5 shrink-0">
            <span className="text-zinc-400">Feather</span>
            <input
              type="range"
              min={0}
              max={5}
              step={0.2}
              value={ui.lightmapFeather}
              onChange={(e) => ui.setToolOptions({ lightmapFeather: Number(e.target.value) })}
              className="studio-slider w-16"
            />
            <span className="font-mono text-zinc-200 w-6 tabular-nums">
              {ui.lightmapFeather.toFixed(1)}
            </span>
          </label>
          <label className="flex items-center gap-1.5 shrink-0">
            <span className="text-zinc-400">Opacity</span>
            <input
              type="range"
              min={0.1}
              max={1}
              step={0.05}
              value={ui.lightmapOpacity}
              onChange={(e) => ui.setToolOptions({ lightmapOpacity: Number(e.target.value) })}
              className="studio-slider amber w-16"
            />
            <span className="font-mono text-zinc-200 w-8 tabular-nums">
              {Math.round(ui.lightmapOpacity * 100)}%
            </span>
          </label>
          <Divider />
          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              disabled={!room}
              onClick={() =>
                void applyPatch(
                  [
                    {
                      op: 'lightmap',
                      operations: [
                        { op: 'overhang_shadow', layers: [1, 2], opacity: 0.78 },
                        { op: 'blur', radiusPx: 4, passes: 2 },
                      ],
                    },
                  ],
                  'Cast Overhang Shadows'
                )
              }
              className="h-6 px-2 rounded bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/40 text-amber-200 cursor-pointer disabled:opacity-40"
            >
              Cast Overhang Shadows
            </button>
            <button
              type="button"
              disabled={!room}
              onClick={() =>
                void applyPatch(
                  [{ op: 'lightmap', operations: [{ op: 'blur', radiusPx: 5, passes: 2 }] }],
                  'Blur Lightmap'
                )
              }
              className="h-6 px-2 rounded bg-[#272a30] hover:bg-[#32363f] border border-zinc-700/70 text-zinc-200 cursor-pointer disabled:opacity-40"
            >
              Blur
            </button>
            <button
              type="button"
              disabled={!room}
              onClick={() =>
                void applyPatch(
                  [{ op: 'lightmap', operations: [{ op: 'fill', mode: 'shadow' }] }],
                  'Fill Lightmap Shaded'
                )
              }
              className="h-6 px-2 rounded bg-[#272a30] hover:bg-[#32363f] border border-zinc-700/70 text-zinc-200 cursor-pointer disabled:opacity-40"
            >
              Fill Shaded
            </button>
          </div>
        </>
      )}

      {/* Camera Framing Tool */}
      {ui.activeTool === 'camera_move' && (
        <>
          <button
            type="button"
            disabled={!room}
            onClick={() => {
              if (!room) return;
              const cx = Math.max(0, Math.floor((room.width - 70) / 2));
              const cy = Math.max(0, Math.floor((room.height - 40) / 2));
              void applyPatch([{ op: 'add_camera', x: cx, y: cy }], 'Add Camera');
            }}
            className="h-6 px-2 rounded bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-500/40 text-cyan-200 inline-flex items-center gap-1 cursor-pointer disabled:opacity-40"
          >
            <Camera className="w-3 h-3" />
            + Add Camera
          </button>
          <button
            type="button"
            disabled={!room}
            onClick={() =>
              void applyPatch([{ op: 'auto_tile_cameras' }], 'Auto-Tile Cameras')
            }
            className="h-6 px-2 rounded bg-[#272a30] hover:bg-[#32363f] border border-zinc-700/70 text-zinc-200 inline-flex items-center gap-1 cursor-pointer disabled:opacity-40"
          >
            <Grid2x2 className="w-3 h-3" />
            Auto-Tile Cameras
          </button>
          {room && ui.selectedCameraIndex !== null && room.cameras[ui.selectedCameraIndex] && (
            <span className="font-mono text-cyan-300">
              Cam #{ui.selectedCameraIndex}: ({Math.round(room.cameras[ui.selectedCameraIndex].x)},{' '}
              {Math.round(room.cameras[ui.selectedCameraIndex].y)})
            </span>
          )}
        </>
      )}

      {/* Water Surface Tool */}
      {ui.activeTool === 'water_level' && room && (
        <>
          <label className="flex items-center gap-1.5 cursor-pointer shrink-0">
            <input
              type="checkbox"
              checked={room.water.hasWater}
              onChange={(e) =>
                void applyPatch(
                  [{ op: 'set_water', hasWater: e.target.checked }],
                  e.target.checked ? 'Enable Water' : 'Disable Water'
                )
              }
              className="accent-cyan-400"
            />
            <Droplets className="w-3.5 h-3.5 text-cyan-400" />
            <span className="text-zinc-200">Has Water</span>
          </label>
          <Divider />
          <label className="flex items-center gap-1.5 shrink-0">
            <span className="text-zinc-400">Water Level</span>
            <input
              type="range"
              min={0}
              max={Math.max(10, room.height - 4)}
              disabled={!room.water.hasWater}
              value={room.water.waterLevel}
              onChange={(e) =>
                void applyPatch(
                  [{ op: 'set_water', hasWater: true, waterLevel: Number(e.target.value) }],
                  `Set Water Level ${e.target.value}`
                )
              }
              className="studio-slider w-28"
            />
            <span className="font-mono text-cyan-300 w-10 tabular-nums">
              {room.water.waterLevel}t
            </span>
          </label>
          <label className="flex items-center gap-1.5 cursor-pointer shrink-0">
            <input
              type="checkbox"
              disabled={!room.water.hasWater}
              checked={room.water.isWaterInFront}
              onChange={(e) =>
                void applyPatch(
                  [{ op: 'set_water', isWaterInFront: e.target.checked }],
                  'Toggle Water In Front'
                )
              }
              className="accent-cyan-400"
            />
            <span className="text-zinc-300">Water In Front</span>
          </label>
        </>
      )}

      {/* Arena PlacedObject & AmbientSound */}
      {isArenaObjectTool && (
        <>
          <select
            value={ui.arenaObjectKind}
            onChange={(e) => {
              const kind = e.target.value as ArenaObjectKind;
              selectEditorTool(kind === 'AmbientSound' ? 'ambient_sound' : 'placed_object', {
                arenaObjectKind: kind,
              });
            }}
            className="h-6 px-2 rounded bg-[#272a30] border border-zinc-700 text-zinc-100 text-xs"
          >
            {ARENA_OBJECT_KINDS.map((k) => (
              <option key={k.id} value={k.id}>
                {k.label}
              </option>
            ))}
          </select>

          {ui.arenaObjectKind === 'MultiplayerItem' && (
            <select
              value={ui.arenaItemName}
              onChange={(e) => ui.setToolOptions({ arenaItemName: e.target.value })}
              className="h-6 px-2 rounded bg-[#272a30] border border-zinc-700 text-zinc-100 text-xs"
            >
              {MULTIPLAYER_ITEM_META.map((item) => (
                <option key={item.type} value={item.type}>
                  {item.label} ({item.category})
                </option>
              ))}
            </select>
          )}

          {ui.arenaObjectKind === 'Food' && (
            <select
              value={ui.arenaFoodType}
              onChange={(e) => ui.setToolOptions({ arenaFoodType: e.target.value })}
              className="h-6 px-2 rounded bg-[#272a30] border border-zinc-700 text-zinc-100 text-xs"
            >
              {ARENA_FOOD_TYPES.map((f) => (
                <option key={f} value={f}>
                  {f}
                </option>
              ))}
            </select>
          )}

          {ui.arenaObjectKind === 'InsectGroup' && (
            <select
              value={ui.arenaInsectSpecies}
              onChange={(e) => ui.setToolOptions({ arenaInsectSpecies: e.target.value })}
              className="h-6 px-2 rounded bg-[#272a30] border border-zinc-700 text-zinc-100 text-xs"
            >
              {INSECT_GROUP_SPECIES.map((sp) => (
                <option key={sp} value={sp}>
                  {sp}
                </option>
              ))}
            </select>
          )}

          {ui.arenaObjectKind === 'LightBeam' && (
            <div className="flex items-center gap-2 shrink-0">
              <label className="flex items-center gap-1">
                <span className="text-zinc-400">W</span>
                <input
                  type="number"
                  min={20}
                  max={1200}
                  step={20}
                  value={ui.lightBeamWidth}
                  onChange={(e) =>
                    ui.setToolOptions({ lightBeamWidth: Number(e.target.value) || 200 })
                  }
                  className="w-14 h-6 px-1.5 rounded bg-[#272a30] border border-zinc-700 font-mono text-zinc-100 text-xs"
                />
              </label>
              <label className="flex items-center gap-1">
                <span className="text-zinc-400">L</span>
                <input
                  type="number"
                  min={40}
                  max={2000}
                  step={20}
                  value={ui.lightBeamLength}
                  onChange={(e) =>
                    ui.setToolOptions({ lightBeamLength: Number(e.target.value) || 600 })
                  }
                  className="w-16 h-6 px-1.5 rounded bg-[#272a30] border border-zinc-700 font-mono text-zinc-100 text-xs"
                />
              </label>
              <label className="flex items-center gap-1">
                <span className="text-zinc-400">Angle°</span>
                <input
                  type="number"
                  min={-180}
                  max={180}
                  step={5}
                  value={ui.lightBeamAngle}
                  onChange={(e) =>
                    ui.setToolOptions({ lightBeamAngle: Number(e.target.value) || 68 })
                  }
                  className="w-14 h-6 px-1.5 rounded bg-[#272a30] border border-zinc-700 font-mono text-zinc-100 text-xs"
                />
              </label>
            </div>
          )}

          {ui.arenaObjectKind === 'AmbientSound' && (
            <>
              <select
                value={ui.arenaSoundKind}
                onChange={(e) =>
                  ui.setToolOptions({ arenaSoundKind: e.target.value as AmbientSoundType })
                }
                className="h-6 px-2 rounded bg-[#272a30] border border-zinc-700 text-zinc-100 text-xs"
              >
                <option value="OMNI">OMNI</option>
                <option value="SPOT">SPOT</option>
                <option value="DIRECTIONAL">DIRECTIONAL</option>
              </select>
              <select
                value={ui.arenaSoundSample}
                onChange={(e) => ui.setToolOptions({ arenaSoundSample: e.target.value })}
                className="h-6 px-2 rounded bg-[#272a30] border border-zinc-700 text-zinc-100 text-xs"
              >
                {COMMON_AMBIENT_SOUNDS.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </>
          )}

          <button
            type="button"
            onClick={() => jumpToCatalog('arena_items')}
            className="h-6 px-2 rounded bg-[#272a30] hover:bg-[#32363f] border border-zinc-700/70 text-cyan-300 inline-flex items-center gap-1 cursor-pointer shrink-0"
          >
            <BookOpen className="w-3 h-3" />
            Items
          </button>
        </>
      )}

      {/* Feedback Pin */}
      {ui.activeTool === 'feedback_pin' && (
        <div className="flex items-center gap-2 text-zinc-400">
          <span>Click anywhere on canvas to drop an AI co-editing spatial Feedback Pin.</span>
          <button
            type="button"
            onClick={() => ui.setRightTab('history')}
            className="h-6 px-2 rounded bg-[#272a30] hover:bg-[#32363f] border border-zinc-700/70 text-cyan-300 cursor-pointer"
          >
            View Pins
          </button>
        </div>
      )}

      {/* Always-available Active Layer L1/L2/L3 Switcher */}
      {renderLayerPills()}
    </div>
  );
}
