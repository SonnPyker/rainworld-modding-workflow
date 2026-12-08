import { useEffect, useState } from 'react';
import { FolderPlus, Keyboard, Maximize, X } from 'lucide-react';
import { ARENA_SIZE_PRESETS, EFFECT_COLOR_NAMES } from '@shared/constants';
import type { CreateArenaRequest } from '@shared/types';
import { useArenaStore } from '@/store/useArenaStore';
import { useUIStore } from '@/store/useUIStore';

function slugify(input: string): string {
  return input
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
}

// ============================================================================
// New Arena Modal
// ============================================================================

export function NewArenaModal() {
  const open = useUIStore((s) => s.newArenaModalOpen);
  const setOpen = useUIStore((s) => s.setNewArenaModalOpen);
  const materials = useArenaStore((s) => s.materials);
  const createProject = useArenaStore((s) => s.createProject);
  const applyPatch = useArenaStore((s) => s.applyPatch);

  const [presetIdx, setPresetIdx] = useState(0);
  const [name, setName] = useState('Sunken Belfry');
  const [slug, setSlug] = useState('sunken-belfry');
  const [slugTouched, setSlugTouched] = useState(false);
  const [width, setWidth] = useState<number>(ARENA_SIZE_PRESETS[0].width);
  const [height, setHeight] = useState<number>(ARENA_SIZE_PRESETS[0].height);
  const [geoPreset, setGeoPreset] = useState<'empty_box' | 'solid' | 'air'>('empty_box');
  const [defaultMaterial, setDefaultMaterial] = useState('Concrete');
  const [palette, setPalette] = useState(0);
  const [effectColorA, setEffectColorA] = useState(1);
  const [effectColorB, setEffectColorB] = useState(4);
  const [includeWater, setIncludeWater] = useState(false);
  const [waterLevel, setWaterLevel] = useState(7);
  const [applyOrganicBase, setApplyOrganicBase] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  if (!open) return null;

  const selectedSizePreset = ARENA_SIZE_PRESETS[presetIdx] ?? ARENA_SIZE_PRESETS[0];

  const handleSelectSizePreset = (idx: number) => {
    const p = ARENA_SIZE_PRESETS[idx];
    if (!p) return;
    setPresetIdx(idx);
    setWidth(p.width);
    setHeight(p.height);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedName = name.trim();
    const finalSlug = slugify(slug || trimmedName) || 'custom-arena';
    if (!trimmedName) return;

    setSubmitting(true);
    try {
      const req: CreateArenaRequest = {
        slug: finalSlug,
        name: trimmedName,
        arenaName: finalSlug.replace(/-/g, ' '),
        width: Math.max(40, Math.min(300, Math.round(width))),
        height: Math.max(30, Math.min(200, Math.round(height))),
        bufferTiles: { ...selectedSizePreset.bufferTiles },
        preset: geoPreset,
        defaultMaterial,
        palette,
        effectColorA,
        effectColorB,
      };
      const created = await createProject(req);
      if (created?.room) {
        const postOps = [];
        if (includeWater) {
          postOps.push({
            op: 'set_water' as const,
            hasWater: true,
            waterLevel: Math.max(1, Math.min(height - 6, waterLevel)),
            isWaterInFront: false,
          });
        }
        if (applyOrganicBase) {
          postOps.push({
            op: 'organic_terrain' as const,
            edge: 'bottom' as const,
            minThickness: 4,
            maxThickness: 10,
            roughness: 0.55,
            layers: [1, 2] as Array<1 | 2 | 3>,
            autoSlopes: true,
          });
          postOps.push({
            op: 'backdrop_framing' as const,
            style: 'arches' as const,
            layer: 3 as const,
            spacing: 14,
          });
        }
        if (postOps.length > 0) {
          await applyPatch(postOps, 'Apply Starter Arena Presets');
        }
        setOpen(false);
      }
    } finally {
      setSubmitting(false);
    }
  };

  const materialOptions =
    materials.length > 0
      ? materials.map((m) => m.name)
      : ['Concrete', 'Standard', 'Rough Rock', 'BigMetal', 'Steel', 'Dense Pipes', 'Stones'];

  return (
    <div className="fixed inset-0 bg-black/70 backdrop-blur-[2px] flex items-center justify-center z-50 p-4">
      <div className="bg-[#1f2126] border border-zinc-700 rounded-lg shadow-2xl w-full max-w-xl overflow-hidden">
        <div className="flex items-center justify-between px-4 py-3 border-b border-zinc-800">
          <div className="flex items-center gap-2">
            <FolderPlus className="w-4 h-4 text-cyan-400" />
            <h2 className="text-sm font-semibold text-zinc-100">Create New Rain World Arena</h2>
          </div>
          <button
            type="button"
            onClick={() => setOpen(false)}
            className="p-1 rounded hover:bg-[#2a2d35] text-zinc-400 hover:text-zinc-100 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="p-4 space-y-4 max-h-[82vh] overflow-y-auto">
          {/* Size Presets */}
          <div>
            <label className="block text-[11px] font-semibold uppercase tracking-wider text-zinc-400 mb-1.5">
              Camera Layout Preset
            </label>
            <div className="grid grid-cols-2 gap-2">
              {ARENA_SIZE_PRESETS.map((p, idx) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => handleSelectSizePreset(idx)}
                  className={`p-2.5 rounded-md border text-left transition-colors cursor-pointer ${
                    presetIdx === idx
                      ? 'bg-cyan-500/12 border-cyan-500/60 text-zinc-100'
                      : 'bg-[#272a30]/70 border-zinc-800 text-zinc-300 hover:border-zinc-600'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold">{p.label}</span>
                    <span className="text-[10px] font-mono text-cyan-400">{p.camerasLabel}</span>
                  </div>
                  <p className="text-[10px] text-zinc-400 mt-0.5 leading-snug">{p.description}</p>
                </button>
              ))}
            </div>
          </div>

          {/* Name & Slug */}
          <div className="grid grid-cols-2 gap-3">
            <label className="block">
              <span className="block text-[11px] text-zinc-400 mb-1">Arena Display Name</span>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => {
                  setName(e.target.value);
                  if (!slugTouched) setSlug(slugify(e.target.value));
                }}
                className="w-full h-8 px-2.5 rounded bg-[#141518] border border-zinc-700 text-zinc-100 text-xs outline-none focus:border-cyan-500"
              />
            </label>
            <label className="block">
              <span className="block text-[11px] text-zinc-400 mb-1">Mod Folder Slug</span>
              <input
                type="text"
                required
                value={slug}
                onChange={(e) => {
                  setSlugTouched(true);
                  setSlug(e.target.value);
                }}
                className="w-full h-8 px-2.5 rounded bg-[#141518] border border-zinc-700 font-mono text-zinc-100 text-xs outline-none focus:border-cyan-500"
              />
            </label>
          </div>

          {/* Dimensions & Starter Geometry */}
          <div className="grid grid-cols-4 gap-2.5">
            <label className="block">
              <span className="block text-[11px] text-zinc-400 mb-1">Width (tiles)</span>
              <input
                type="number"
                min={40}
                max={300}
                value={width}
                onChange={(e) => setWidth(Number(e.target.value) || 72)}
                className="w-full h-8 px-2 rounded bg-[#141518] border border-zinc-700 font-mono text-zinc-100 text-xs"
              />
            </label>
            <label className="block">
              <span className="block text-[11px] text-zinc-400 mb-1">Height (tiles)</span>
              <input
                type="number"
                min={30}
                max={200}
                value={height}
                onChange={(e) => setHeight(Number(e.target.value) || 43)}
                className="w-full h-8 px-2 rounded bg-[#141518] border border-zinc-700 font-mono text-zinc-100 text-xs"
              />
            </label>
            <label className="block">
              <span className="block text-[11px] text-zinc-400 mb-1">Base Fill</span>
              <select
                value={geoPreset}
                onChange={(e) => setGeoPreset(e.target.value as 'empty_box' | 'solid' | 'air')}
                className="w-full h-8 px-2 rounded bg-[#141518] border border-zinc-700 text-zinc-100 text-xs"
              >
                <option value="empty_box">Hollow Frame</option>
                <option value="solid">Solid (Carve)</option>
                <option value="air">Open Air</option>
              </select>
            </label>
            <label className="block">
              <span className="block text-[11px] text-zinc-400 mb-1">Material</span>
              <select
                value={defaultMaterial}
                onChange={(e) => setDefaultMaterial(e.target.value)}
                className="w-full h-8 px-2 rounded bg-[#141518] border border-zinc-700 text-zinc-100 text-xs"
              >
                {materialOptions.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </select>
            </label>
          </div>

          {/* Palette & Effect Colors */}
          <div className="grid grid-cols-3 gap-2.5">
            <label className="block">
              <span className="block text-[11px] text-zinc-400 mb-1">Initial Palette #</span>
              <input
                type="number"
                min={0}
                max={150}
                value={palette}
                onChange={(e) => setPalette(Number(e.target.value) || 0)}
                className="w-full h-8 px-2 rounded bg-[#141518] border border-zinc-700 font-mono text-zinc-100 text-xs"
              />
            </label>
            <label className="block">
              <span className="block text-[11px] text-zinc-400 mb-1">Effect Color A</span>
              <select
                value={effectColorA}
                onChange={(e) => setEffectColorA(Number(e.target.value))}
                className="w-full h-8 px-2 rounded bg-[#141518] border border-zinc-700 text-zinc-100 text-xs"
              >
                {EFFECT_COLOR_NAMES.map((ec) => (
                  <option key={ec.index} value={ec.index}>
                    {ec.index}: {ec.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="block">
              <span className="block text-[11px] text-zinc-400 mb-1">Effect Color B</span>
              <select
                value={effectColorB}
                onChange={(e) => setEffectColorB(Number(e.target.value))}
                className="w-full h-8 px-2 rounded bg-[#141518] border border-zinc-700 text-zinc-100 text-xs"
              >
                {EFFECT_COLOR_NAMES.map((ec) => (
                  <option key={ec.index} value={ec.index}>
                    {ec.index}: {ec.name}
                  </option>
                ))}
              </select>
            </label>
          </div>

          {/* Water & Organic Sculpt Options */}
          <div className="flex flex-wrap items-center gap-4 pt-1 border-t border-zinc-800">
            <label className="flex items-center gap-2 cursor-pointer text-xs text-zinc-300">
              <input
                type="checkbox"
                checked={includeWater}
                onChange={(e) => setIncludeWater(e.target.checked)}
                className="accent-cyan-400"
              />
              <span>Add Starter Water Pool</span>
            </label>
            {includeWater && (
              <label className="flex items-center gap-1.5 text-xs text-zinc-400">
                <span>Level</span>
                <input
                  type="number"
                  min={1}
                  max={40}
                  value={waterLevel}
                  onChange={(e) => setWaterLevel(Number(e.target.value) || 6)}
                  className="w-14 h-7 px-1.5 rounded bg-[#141518] border border-zinc-700 font-mono text-zinc-100"
                />
              </label>
            )}
            <label className="flex items-center gap-2 cursor-pointer text-xs text-zinc-300">
              <input
                type="checkbox"
                checked={applyOrganicBase}
                onChange={(e) => setApplyOrganicBase(e.target.checked)}
                className="accent-amber-400"
              />
              <span>Organic Sculpt Starter Terrain + L3 Arches</span>
            </label>
          </div>

          {/* Footer */}
          <div className="flex items-center justify-end gap-2 pt-3 border-t border-zinc-800">
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="px-3 py-1.5 rounded bg-[#272a30] hover:bg-[#32363f] text-zinc-300 text-xs cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-4 py-1.5 rounded bg-cyan-500 hover:bg-cyan-400 text-zinc-950 font-semibold text-xs cursor-pointer disabled:opacity-50"
            >
              {submitting ? 'Creating Arena…' : 'Create Arena Project'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

// ============================================================================
// Resize Canvas Modal (Photoshop 3×3 Anchor Grid)
// ============================================================================

export function ResizeCanvasModal() {
  const open = useUIStore((s) => s.resizeModalOpen);
  const setOpen = useUIStore((s) => s.setResizeModalOpen);
  const room = useArenaStore((s) => s.room);
  const applyPatch = useArenaStore((s) => s.applyPatch);

  const [width, setWidth] = useState(72);
  const [height, setHeight] = useState(43);
  const [anchorX, setAnchorX] = useState<-1 | 0 | 1>(0);
  const [anchorY, setAnchorY] = useState<-1 | 0 | 1>(0);

  useEffect(() => {
    if (open && room) {
      setWidth(room.width);
      setHeight(room.height);
      setAnchorX(0);
      setAnchorY(0);
    }
  }, [open, room]);

  if (!open || !room) return null;

  const handleApply = async (e: React.FormEvent) => {
    e.preventDefault();
    const w = Math.max(20, Math.min(350, Math.round(width)));
    const h = Math.max(20, Math.min(250, Math.round(height)));
    await applyPatch(
      [{ op: 'resize', width: w, height: h, anchorX, anchorY }],
      `Resize Arena ${w}×${h}`
    );
    setOpen(false);
  };

  return (
    <div className="fixed inset-0 bg-black/70 backdrop-blur-[2px] flex items-center justify-center z-50 p-4">
      <div className="bg-[#1f2126] border border-zinc-700 rounded-lg shadow-2xl w-full max-w-md overflow-hidden">
        <div className="flex items-center justify-between px-4 py-3 border-b border-zinc-800">
          <div className="flex items-center gap-2">
            <Maximize className="w-4 h-4 text-amber-400" />
            <h2 className="text-sm font-semibold text-zinc-100">Resize Arena Canvas</h2>
          </div>
          <button
            type="button"
            onClick={() => setOpen(false)}
            className="p-1 rounded hover:bg-[#2a2d35] text-zinc-400 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={(e) => void handleApply(e)} className="p-4 space-y-4">
          <div className="text-xs text-zinc-400 font-mono">
            Current size: <strong className="text-zinc-100">{room.width} × {room.height}</strong> tiles
          </div>

          <div className="grid grid-cols-2 gap-3">
            <label className="block">
              <span className="block text-[11px] text-zinc-400 mb-1">New Width</span>
              <input
                type="number"
                min={20}
                max={350}
                value={width}
                onChange={(e) => setWidth(Number(e.target.value) || room.width)}
                className="w-full h-8 px-2.5 rounded bg-[#141518] border border-zinc-700 font-mono text-zinc-100 text-xs"
              />
            </label>
            <label className="block">
              <span className="block text-[11px] text-zinc-400 mb-1">New Height</span>
              <input
                type="number"
                min={20}
                max={250}
                value={height}
                onChange={(e) => setHeight(Number(e.target.value) || room.height)}
                className="w-full h-8 px-2.5 rounded bg-[#141518] border border-zinc-700 font-mono text-zinc-100 text-xs"
              />
            </label>
          </div>

          {/* Quick Size Chips */}
          <div className="flex flex-wrap gap-1.5">
            {ARENA_SIZE_PRESETS.map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => {
                  setWidth(p.width);
                  setHeight(p.height);
                }}
                className="px-2 py-1 rounded bg-[#272a30] hover:bg-[#32363f] border border-zinc-700/70 text-[10px] font-mono text-zinc-300 cursor-pointer"
              >
                {p.width}×{p.height} ({p.camerasLabel.split(' ')[0]} cam)
              </button>
            ))}
          </div>

          {/* Photoshop 3x3 Anchor Grid */}
          <div>
            <span className="block text-[11px] text-zinc-400 mb-1.5">
              Anchor Point (keeps existing geometry anchored here)
            </span>
            <div className="inline-grid grid-cols-3 gap-1 p-1.5 rounded bg-[#141518] border border-zinc-800">
              {([-1, 0, 1] as const).map((ay) =>
                ([-1, 0, 1] as const).map((ax) => {
                  const selected = anchorX === ax && anchorY === ay;
                  return (
                    <button
                      key={`${ax}:${ay}`}
                      type="button"
                      onClick={() => {
                        setAnchorX(ax);
                        setAnchorY(ay);
                      }}
                      title={`Anchor (${ax === -1 ? 'Left' : ax === 0 ? 'Center' : 'Right'}, ${ay === -1 ? 'Top' : ay === 0 ? 'Middle' : 'Bottom'})`}
                      className={`w-8 h-8 rounded flex items-center justify-center transition-colors cursor-pointer ${
                        selected
                          ? 'bg-cyan-500 text-zinc-950 font-bold'
                          : 'bg-[#272a30] hover:bg-[#32363f] text-zinc-500'
                      }`}
                    >
                      <span
                        className={`w-2 h-2 rounded-full ${
                          selected ? 'bg-zinc-950' : 'bg-zinc-500'
                        }`}
                      />
                    </button>
                  );
                })
              )}
            </div>
          </div>

          <div className="flex items-center justify-end gap-2 pt-3 border-t border-zinc-800">
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="px-3 py-1.5 rounded bg-[#272a30] hover:bg-[#32363f] text-zinc-300 text-xs cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-4 py-1.5 rounded bg-amber-500 hover:bg-amber-400 text-zinc-950 font-semibold text-xs cursor-pointer"
            >
              Apply Resize
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

// ============================================================================
// Keyboard Shortcuts Modal
// ============================================================================

const SHORTCUT_GROUPS: Array<{ title: string; items: Array<[string, string]> }> = [
  {
    title: 'Selection & Navigation',
    items: [
      ['M', 'Marquee Select'],
      ['I', 'Eyedropper'],
      ['Space + Drag', 'Pan Canvas'],
      ['Ctrl + 0', 'Fit Arena to Viewport'],
      ['Ctrl + 1', 'Zoom 100%'],
      ["Ctrl + '", 'Toggle Tile Grid'],
    ],
  },
  {
    title: 'Geometry & Poles',
    items: [
      ['B', 'Solid Brush'],
      ['E', 'Air Eraser'],
      ['U', 'Rectangle / Shape'],
      ['N', 'Line Tool'],
      ['G', 'Flood Fill'],
      ['S', 'Slope Tool'],
      ['P', 'One-Way Platform'],
      ['V / H', 'Vertical / Horizontal Pole'],
      ['[ / ]', 'Decrease / Increase Brush Size'],
      ['R / Shift+R', 'Rotate Entrance, Stamp, Slope, Prop, or LightBeam'],
      ['X / Y', 'Flip Stamp Horizontally / Vertically'],
    ],
  },
  {
    title: 'Dressing, Lighting & Layers',
    items: [
      ['T', 'Tile Placer'],
      ['F', 'Effects Matrix Brush'],
      ['L', 'Lightmap Chiaroscuro Brush'],
      ['C', 'Camera Framing'],
      ['W', 'Water Surface Level'],
      ['1 / 2 / 3', 'Switch Active Work Layer (L1/L2/L3)'],
    ],
  },
  {
    title: 'Edit & File',
    items: [
      ['Ctrl + S', 'Save Arena'],
      ['Ctrl + Z', 'Undo (100-step history)'],
      ['Ctrl + Y / Ctrl+Shift+Z', 'Redo'],
      ['Ctrl + C / Ctrl + V', 'Copy / Paste Marquee Selection'],
      ['Delete', 'Clear Marquee or Delete Selected Item'],
      ['?', 'Open Keyboard Shortcuts'],
    ],
  },
];

export function ShortcutsModal() {
  const open = useUIStore((s) => s.shortcutsModalOpen);
  const setOpen = useUIStore((s) => s.setShortcutsModalOpen);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 bg-black/70 backdrop-blur-[2px] flex items-center justify-center z-50 p-4"
      onClick={() => setOpen(false)}
    >
      <div
        className="bg-[#1f2126] border border-zinc-700 rounded-lg shadow-2xl w-full max-w-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-4 py-3 border-b border-zinc-800">
          <div className="flex items-center gap-2">
            <Keyboard className="w-4 h-4 text-cyan-400" />
            <h2 className="text-sm font-semibold text-zinc-100">Arena Studio Keyboard Shortcuts</h2>
          </div>
          <button
            type="button"
            onClick={() => setOpen(false)}
            className="p-1 rounded hover:bg-[#2a2d35] text-zinc-400 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 grid grid-cols-1 md:grid-cols-2 gap-4 max-h-[75vh] overflow-y-auto">
          {SHORTCUT_GROUPS.map((group) => (
            <div key={group.title} className="bg-[#18191c] border border-zinc-800 rounded-md p-3">
              <h3 className="text-[11px] font-semibold uppercase tracking-wider text-cyan-400 mb-2">
                {group.title}
              </h3>
              <div className="space-y-1.5">
                {group.items.map(([keyLabel, desc]) => (
                  <div key={keyLabel} className="flex items-center justify-between gap-2 text-xs">
                    <span className="text-zinc-300">{desc}</span>
                    <kbd className="px-1.5 py-0.5 rounded bg-[#272a30] border border-zinc-700 text-[10px] font-mono text-zinc-200 shrink-0">
                      {keyLabel}
                    </kbd>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
