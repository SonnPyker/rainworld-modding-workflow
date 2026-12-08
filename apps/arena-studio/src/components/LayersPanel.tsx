import {
  Eye,
  EyeOff,
  GitGraph,
  Grid,
  Layers2,
  Lock,
  RotateCcw,
  Ruler,
  Unlock,
} from 'lucide-react';
import type { LayerIndex } from '@shared/types';
import { useArenaStore } from '@/store/useArenaStore';
import { useUIStore, type PhotoshopLayerId } from '@/store/useUIStore';

interface LayerRowMeta {
  id: PhotoshopLayerId;
  label: string;
  swatch: string;
  workLayer?: LayerIndex;
  subtitle: string;
}

const LAYER_STACK: LayerRowMeta[] = [
  { id: 'pins', label: 'Feedback Pins', swatch: '#f43f5e', subtitle: 'AI co-edit review annotations' },
  { id: 'arenaObjects', label: 'Arena Items & Lights', swatch: '#f59e0b', subtitle: 'Weapons, LightBeams, Sounds' },
  { id: 'cameras', label: 'Cameras (70×40)', swatch: '#22d3ee', subtitle: 'Screen bounds & corner warps' },
  { id: 'shortcuts', label: 'Entrances, Dens & Poles', swatch: '#34d399', subtitle: 'Exits, Creature Dens, Beams' },
  { id: 'lightmap', label: 'Lightmap Chiaroscuro', swatch: '#fde047', subtitle: 'Sunlit & cast shadow mask' },
  { id: 'effects', label: 'Drizzle Effects Matrix', swatch: '#c084fc', subtitle: 'Slime, Foliage, Erosion, Wires' },
  { id: 'props', label: 'Props & Ropes (0–29)', swatch: '#fb923c', subtitle: 'Depth-sorted props & catenaries' },
  { id: 'water', label: 'Water Surface', swatch: '#38bdf8', subtitle: 'Pool depth & front/back plane' },
  { id: 'layer1', label: 'Layer 1 · Foreground', swatch: '#22d3ee', workLayer: 1, subtitle: 'Playable collision geometry' },
  { id: 'layer2', label: 'Layer 2 · Midground', swatch: '#f59e0b', workLayer: 2, subtitle: 'Architectural depth & framing' },
  { id: 'layer3', label: 'Layer 3 · Background', swatch: '#a855f7', workLayer: 3, subtitle: 'Deep silhouettes & arches' },
  { id: 'playtest', label: 'Playtest Heatmap', swatch: '#10b981', subtitle: 'Slugcat reachability & pits' },
];

export function LayersPanel() {
  const layers = useUIStore((s) => s.layers);
  const activeLayer = useUIStore((s) => s.activeLayer);
  const gridVisible = useUIStore((s) => s.gridVisible);
  const rulersVisible = useUIStore((s) => s.rulersVisible);
  const onionSkin = useUIStore((s) => s.onionSkin);
  const showNodeGraph = useUIStore((s) => s.showNodeGraph);

  const setActiveLayer = useUIStore((s) => s.setActiveLayer);
  const toggleLayerVisible = useUIStore((s) => s.toggleLayerVisible);
  const toggleLayerLocked = useUIStore((s) => s.toggleLayerLocked);
  const setLayerOpacity = useUIStore((s) => s.setLayerOpacity);
  const soloLayer = useUIStore((s) => s.soloLayer);
  const resetLayers = useUIStore((s) => s.resetLayers);
  const toggleGrid = useUIStore((s) => s.toggleGrid);
  const toggleRulers = useUIStore((s) => s.toggleRulers);
  const toggleOnionSkin = useUIStore((s) => s.toggleOnionSkin);
  const toggleNodeGraph = useUIStore((s) => s.toggleNodeGraph);

  const room = useArenaStore((s) => s.room);
  const settings = useArenaStore((s) => s.settings);
  const pins = useArenaStore((s) => s.pins);

  const getCountBadge = (id: PhotoshopLayerId): string | null => {
    if (!room) return null;
    switch (id) {
      case 'pins':
        return `${pins.filter((p) => p.status === 'open').length}`;
      case 'arenaObjects':
        return `${(settings?.settings.placedObjects.length ?? 0) + (settings?.settings.ambientSounds.length ?? 0)}`;
      case 'cameras':
        return `${room.cameras.length}`;
      case 'shortcuts':
        return `${room.nodes.exits.length}E/${room.nodes.dens.length}D`;
      case 'effects':
        return `${room.effects.length}`;
      case 'props':
        return `${room.props.length}`;
      case 'water':
        return room.water.hasWater ? `${room.water.waterLevel}t` : 'Off';
      default:
        return null;
    }
  };

  return (
    <div className="flex-1 min-h-0 flex flex-col">
      {/* Active Work Layer Banner */}
      <div className="px-3 py-2 border-b border-zinc-800 bg-[#1b1d22] flex items-center justify-between gap-2 shrink-0">
        <span className="text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
          Active Work Layer
        </span>
        <div className="flex items-center gap-1">
          {([1, 2, 3] as LayerIndex[]).map((l) => (
            <button
              key={l}
              type="button"
              onClick={() => setActiveLayer(l)}
              className={`px-2 py-0.5 rounded text-[11px] font-mono font-semibold cursor-pointer transition-colors ${
                activeLayer === l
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
      </div>

      {/* 12 Photoshop Layer Rows */}
      <div className="flex-1 min-h-0 overflow-y-auto divide-y divide-zinc-800/70">
        {LAYER_STACK.map((meta) => {
          const cfg = layers[meta.id];
          const isWorkActive = meta.workLayer !== undefined && activeLayer === meta.workLayer;
          const badge = getCountBadge(meta.id);

          return (
            <div
              key={meta.id}
              onClick={() => {
                if (meta.workLayer) setActiveLayer(meta.workLayer);
              }}
              className={`px-2.5 py-2 transition-colors ${
                meta.workLayer ? 'cursor-pointer' : ''
              } ${
                isWorkActive
                  ? 'bg-cyan-500/10 border-l-2 border-l-cyan-400'
                  : 'hover:bg-[#252830]/70 border-l-2 border-l-transparent'
              }`}
            >
              <div className="flex items-center gap-1.5">
                {/* Eye Toggle */}
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    toggleLayerVisible(meta.id);
                  }}
                  title={cfg.visible ? 'Hide layer' : 'Show layer'}
                  className={`w-5 h-5 rounded flex items-center justify-center shrink-0 cursor-pointer ${
                    cfg.visible
                      ? 'text-zinc-200 hover:bg-[#32363f]'
                      : 'text-zinc-600 hover:text-zinc-400'
                  }`}
                >
                  {cfg.visible ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
                </button>

                {/* Lock Toggle */}
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    toggleLayerLocked(meta.id);
                  }}
                  title={cfg.locked ? 'Unlock layer' : 'Lock layer'}
                  className={`w-5 h-5 rounded flex items-center justify-center shrink-0 cursor-pointer ${
                    cfg.locked
                      ? 'text-amber-400 hover:bg-[#32363f]'
                      : 'text-zinc-600 hover:text-zinc-300'
                  }`}
                >
                  {cfg.locked ? <Lock className="w-3 h-3" /> : <Unlock className="w-3 h-3" />}
                </button>

                {/* Color Dot */}
                <span
                  className="w-2.5 h-2.5 rounded-sm shrink-0"
                  style={{ backgroundColor: meta.swatch, opacity: cfg.visible ? 1 : 0.3 }}
                />

                {/* Label & Radio */}
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5">
                    <span
                      className={`text-xs truncate font-medium ${
                        cfg.visible ? 'text-zinc-100' : 'text-zinc-500 line-through'
                      }`}
                    >
                      {meta.label}
                    </span>
                    {isWorkActive && (
                      <span className="px-1 rounded bg-cyan-500/20 text-cyan-300 text-[9px] font-mono shrink-0">
                        ACTIVE
                      </span>
                    )}
                  </div>
                </div>

                {/* Count Badge */}
                {badge && (
                  <span className="px-1.5 py-0.5 rounded bg-[#141518] text-zinc-400 text-[10px] font-mono shrink-0">
                    {badge}
                  </span>
                )}

                {/* Solo Button */}
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    soloLayer(meta.id);
                  }}
                  title={`Solo "${meta.label}"`}
                  className="w-5 h-5 rounded bg-[#272a30] hover:bg-amber-500/25 hover:text-amber-300 text-zinc-400 text-[10px] font-mono font-bold flex items-center justify-center shrink-0 cursor-pointer"
                >
                  S
                </button>
              </div>

              {/* Opacity Slider Row */}
              <div className="mt-1.5 pl-12 pr-1 flex items-center gap-2">
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.05}
                  value={cfg.opacity}
                  onClick={(e) => e.stopPropagation()}
                  onChange={(e) => setLayerOpacity(meta.id, Number(e.target.value))}
                  className="studio-slider flex-1"
                  aria-label={`${meta.label} opacity`}
                />
                <span className="text-[10px] font-mono text-zinc-400 w-7 text-right tabular-nums">
                  {Math.round(cfg.opacity * 100)}%
                </span>
              </div>
            </div>
          );
        })}
      </div>

      {/* Footer Quick Visual Overlays */}
      <div className="p-2.5 border-t border-zinc-800 bg-[#1b1d22] space-y-2 shrink-0">
        <div className="grid grid-cols-2 gap-1.5">
          <button
            type="button"
            onClick={() => toggleNodeGraph()}
            className={`h-7 px-2 rounded text-[11px] flex items-center justify-center gap-1.5 border cursor-pointer ${
              showNodeGraph
                ? 'bg-emerald-500/15 border-emerald-500/50 text-emerald-200'
                : 'bg-[#272a30] border-zinc-700/70 text-zinc-400 hover:text-zinc-200'
            }`}
          >
            <GitGraph className="w-3.5 h-3.5" />
            Node Graph
          </button>
          <button
            type="button"
            onClick={() => toggleOnionSkin()}
            className={`h-7 px-2 rounded text-[11px] flex items-center justify-center gap-1.5 border cursor-pointer ${
              onionSkin
                ? 'bg-cyan-500/15 border-cyan-500/50 text-cyan-200'
                : 'bg-[#272a30] border-zinc-700/70 text-zinc-400 hover:text-zinc-200'
            }`}
          >
            <Layers2 className="w-3.5 h-3.5" />
            Onion Skin
          </button>
          <button
            type="button"
            onClick={() => toggleGrid()}
            className={`h-7 px-2 rounded text-[11px] flex items-center justify-center gap-1.5 border cursor-pointer ${
              gridVisible
                ? 'bg-[#2e323c] border-zinc-600 text-zinc-100'
                : 'bg-[#272a30] border-zinc-700/70 text-zinc-400'
            }`}
          >
            <Grid className="w-3.5 h-3.5" />
            Tile Grid
          </button>
          <button
            type="button"
            onClick={() => toggleRulers()}
            className={`h-7 px-2 rounded text-[11px] flex items-center justify-center gap-1.5 border cursor-pointer ${
              rulersVisible
                ? 'bg-[#2e323c] border-zinc-600 text-zinc-100'
                : 'bg-[#272a30] border-zinc-700/70 text-zinc-400'
            }`}
          >
            <Ruler className="w-3.5 h-3.5" />
            Rulers
          </button>
        </div>

        <button
          type="button"
          onClick={() => resetLayers()}
          className="w-full h-7 rounded bg-[#272a30] hover:bg-[#32363f] border border-zinc-700/80 text-[11px] text-zinc-300 flex items-center justify-center gap-1.5 cursor-pointer"
        >
          <RotateCcw className="w-3 h-3" />
          Reset All Layer Visibility & Opacity
        </button>
      </div>
    </div>
  );
}
