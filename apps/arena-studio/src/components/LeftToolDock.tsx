import type { LucideIcon } from 'lucide-react';
import {
  AlignHorizontalSpaceAround,
  AlignVerticalSpaceAround,
  ArrowUpRight,
  Blocks,
  Box,
  BoxSelect,
  Brush,
  Camera,
  CircleDot,
  DoorOpen,
  Droplets,
  Eraser,
  Flame,
  Footprints,
  GitFork,
  GlassWater,
  Grid3x3,
  Hand,
  LogIn,
  MapPin,
  Minus,
  Mountain,
  PaintBucket,
  Pipette,
  Plus,
  Route,
  Skull,
  Sparkles,
  Square,
  Stamp,
  Sun,
  Swords,
  Triangle,
  Volume2,
  Waypoints,
} from 'lucide-react';
import {
  EDITOR_TOOL_META,
  type EditorToolGroup,
  type EditorToolId,
} from '@shared/constants';
import { useUIStore } from '@/store/useUIStore';
import { selectEditorTool } from './toolSync';

const TOOL_ICONS: Record<EditorToolId, LucideIcon> = {
  select_marquee: BoxSelect,
  eyedropper: Pipette,
  pan: Hand,

  geo_brush: Brush,
  geo_eraser: Eraser,
  geo_rect: Square,
  geo_line: ArrowUpRight,
  geo_fill: PaintBucket,
  geo_slope: Triangle,
  geo_platform: Minus,
  geo_glass: GlassWater,
  organic_sculpt: Mountain,

  pole_v: AlignVerticalSpaceAround,
  pole_h: AlignHorizontalSpaceAround,
  pole_cross: Plus,
  object_brush: Flame,

  room_entrance: DoorOpen,
  shortcut_entrance: LogIn,
  shortcut_path: Route,
  creature_den: Skull,
  whack_a_mole: CircleDot,
  garbage_worm: Footprints,
  scavenger_hole: GitFork,
  stamp: Stamp,

  material_brush: Blocks,
  tile_place: Grid3x3,
  prop_place: Box,
  rope_place: Waypoints,
  effect_brush: Sparkles,

  lightmap_brush: Sun,
  camera_move: Camera,
  water_level: Droplets,

  placed_object: Swords,
  ambient_sound: Volume2,

  feedback_pin: MapPin,
};

const GROUP_ORDER: Array<{ id: EditorToolGroup; label: string }> = [
  { id: 'selection', label: 'Select' },
  { id: 'geometry', label: 'Geo' },
  { id: 'poles_objects', label: 'Poles' },
  { id: 'shortcuts_dens', label: 'Pipes' },
  { id: 'dressing', label: 'Dress' },
  { id: 'lighting_env', label: 'Env' },
  { id: 'arena_gameplay', label: 'Arena' },
  { id: 'review', label: 'Review' },
];

export function LeftToolDock() {
  const activeTool = useUIStore((s) => s.activeTool);

  return (
    <aside
      aria-label="Arena Studio Tools"
      className="w-[74px] bg-[#1f2126] border-r border-zinc-800 py-1.5 px-1.5 flex flex-col gap-1 overflow-y-auto shrink-0"
    >
      {GROUP_ORDER.map((group, groupIdx) => {
        const tools = EDITOR_TOOL_META.filter((t) => t.group === group.id);
        if (tools.length === 0) return null;
        return (
          <div key={group.id} className="flex flex-col gap-1">
            {groupIdx > 0 && <div className="h-px bg-zinc-800/90 my-0.5" />}
            <div className="text-[9px] font-semibold uppercase tracking-wider text-zinc-500 text-center leading-none pt-0.5">
              {group.label}
            </div>
            <div className="grid grid-cols-2 gap-1">
              {tools.map((tool) => {
                const Icon = TOOL_ICONS[tool.id];
                const isActive = activeTool === tool.id;
                const tooltip = tool.shortcut
                  ? `${tool.label} (${tool.shortcut}) — ${tool.description}`
                  : `${tool.label} — ${tool.description}`;
                return (
                  <button
                    key={tool.id}
                    type="button"
                    onClick={() => selectEditorTool(tool.id)}
                    title={tooltip}
                    className={`relative h-7 w-7 rounded flex items-center justify-center transition-all cursor-pointer ${
                      isActive
                        ? 'bg-cyan-500/20 text-cyan-300 ring-1 ring-cyan-400/70 shadow-sm'
                        : 'bg-[#272a30]/70 text-zinc-400 hover:bg-[#31353e] hover:text-zinc-100'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5" />
                    {tool.shortcut && tool.shortcut.length === 1 && (
                      <span
                        className={`absolute bottom-0.5 right-0.5 text-[7px] font-mono leading-none ${
                          isActive ? 'text-cyan-200' : 'text-zinc-500'
                        }`}
                      >
                        {tool.shortcut}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        );
      })}
    </aside>
  );
}
