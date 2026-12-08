import { useMemo, useState } from 'react';
import {
  Flame,
  Lightbulb,
  Plus,
  Search,
  Sparkles,
  Stamp,
  Swords,
  Volume2,
} from 'lucide-react';
import {
  COMMON_AMBIENT_SOUNDS,
  CURATED_EFFECT_GROUPS,
  INSECT_GROUP_SPECIES,
  MULTIPLAYER_ITEM_META,
} from '@shared/constants';
import { ARENA_STAMP_PRESETS } from '@shared/stamps';
import { useArenaStore } from '@/store/useArenaStore';
import { useUIStore, type CatalogSubTab } from '@/store/useUIStore';
import { selectEditorTool } from './toolSync';

const SUB_TABS: Array<{ id: CatalogSubTab; label: string }> = [
  { id: 'materials', label: 'Mat' },
  { id: 'tiles', label: 'Tiles' },
  { id: 'props', label: 'Props' },
  { id: 'effects', label: 'FX' },
  { id: 'arena_items', label: 'Arena' },
  { id: 'stamps', label: 'Stamps' },
];

export function CatalogPanel() {
  const catalogTab = useUIStore((s) => s.catalogTab);
  const setCatalogTab = useUIStore((s) => s.setCatalogTab);
  const activeMaterial = useUIStore((s) => s.activeMaterial);
  const activeTile = useUIStore((s) => s.activeTile);
  const activeProp = useUIStore((s) => s.activeProp);
  const activeStampId = useUIStore((s) => s.activeStampId);

  const materials = useArenaStore((s) => s.materials);
  const tiles = useArenaStore((s) => s.tiles);
  const propsCatalog = useArenaStore((s) => s.propsCatalog);
  const effectsCatalog = useArenaStore((s) => s.effectsCatalog);
  const room = useArenaStore((s) => s.room);
  const applyPatch = useArenaStore((s) => s.applyPatch);
  const showToast = useArenaStore((s) => s.showToast);

  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('ALL');
  const [propFilter, setPropFilter] = useState<'all' | 'rope' | 'standard' | 'fez'>('all');

  const q = query.trim().toLowerCase();

  const materialCategories = useMemo(
    () => Array.from(new Set(materials.map((m) => m.category))).sort(),
    [materials]
  );
  const tileCategories = useMemo(
    () => Array.from(new Set(tiles.map((t) => t.category))).sort(),
    [tiles]
  );
  const propCategories = useMemo(
    () => Array.from(new Set(propsCatalog.map((p) => p.category))).sort(),
    [propsCatalog]
  );

  const filteredMaterials = useMemo(() => {
    return materials.filter((m) => {
      if (category !== 'ALL' && m.category !== category) return false;
      if (q && !m.name.toLowerCase().includes(q) && !m.category.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [materials, category, q]);

  const filteredTiles = useMemo(() => {
    return tiles
      .filter((t) => {
        if (category !== 'ALL' && t.category !== category) return false;
        if (
          q &&
          !t.name.toLowerCase().includes(q) &&
          !t.category.toLowerCase().includes(q) &&
          !t.tags.some((tag) => tag.toLowerCase().includes(q))
        ) {
          return false;
        }
        return true;
      })
      .slice(0, 160);
  }, [tiles, category, q]);

  const filteredProps = useMemo(() => {
    return propsCatalog
      .filter((p) => {
        if (category !== 'ALL' && p.category !== category) return false;
        if (propFilter === 'rope' && p.type !== 'rope' && !p.rope) return false;
        if (propFilter === 'fez' && !p.type.toLowerCase().includes('fez')) return false;
        if (propFilter === 'standard' && (p.type === 'rope' || Boolean(p.rope))) return false;
        if (
          q &&
          !p.name.toLowerCase().includes(q) &&
          !p.category.toLowerCase().includes(q) &&
          !p.tags.some((tag) => tag.toLowerCase().includes(q))
        ) {
          return false;
        }
        return true;
      })
      .slice(0, 160);
  }, [propsCatalog, category, propFilter, q]);

  const handleAddAndPaintEffect = async (effectName: string) => {
    if (!room) return;
    const existing = room.effects.find((ef) => ef.name === effectName);
    if (existing) {
      selectEditorTool('effect_brush', { activeEffectIndex: existing.index });
      showToast(`Painting existing effect "${effectName}"`, 'info');
      return;
    }
    const res = await applyPatch([{ op: 'add_effect', name: effectName }], `Add Effect ${effectName}`);
    if (res) {
      const addedIdx = Math.max(0, res.room.effects.length - 1);
      selectEditorTool('effect_brush', { activeEffectIndex: addedIdx });
      showToast(`Added effect "${effectName}" — ready to brush!`, 'success');
    }
  };

  return (
    <div className="flex-1 min-h-0 flex flex-col">
      {/* 6 Sub-Tabs */}
      <div className="grid grid-cols-6 gap-0.5 p-1.5 border-b border-zinc-800 bg-[#1b1d22] shrink-0">
        {SUB_TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => {
              setCatalogTab(t.id);
              setCategory('ALL');
            }}
            className={`h-6 rounded text-[10px] font-semibold transition-colors cursor-pointer ${
              catalogTab === t.id
                ? 'bg-cyan-500/20 text-cyan-300 ring-1 ring-cyan-500/50'
                : 'bg-[#272a30]/70 text-zinc-400 hover:text-zinc-200'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* Search & Category Filter */}
      {catalogTab !== 'stamps' && (
        <div className="p-2 border-b border-zinc-800 space-y-1.5 shrink-0 bg-[#1c1e23]">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-zinc-500 absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={`Search ${catalogTab.replace('_', ' ')}…`}
              className="w-full h-7 pl-8 pr-2 rounded bg-[#141518] border border-zinc-700/80 text-xs text-zinc-100 placeholder:text-zinc-500 outline-none focus:border-cyan-500"
            />
          </div>

          {(catalogTab === 'materials' || catalogTab === 'tiles' || catalogTab === 'props') && (
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="w-full h-7 px-2 rounded bg-[#141518] border border-zinc-700/80 text-xs text-zinc-200 outline-none focus:border-cyan-500"
            >
              <option value="ALL">All Categories</option>
              {(catalogTab === 'materials'
                ? materialCategories
                : catalogTab === 'tiles'
                  ? tileCategories
                  : propCategories
              ).map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>
          )}

          {catalogTab === 'props' && (
            <div className="grid grid-cols-4 gap-1">
              {(
                [
                  ['all', 'All'],
                  ['rope', 'Ropes'],
                  ['standard', 'Standard'],
                  ['fez', 'FezTree'],
                ] as const
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setPropFilter(id)}
                  className={`h-6 rounded text-[10px] font-medium cursor-pointer ${
                    propFilter === id
                      ? 'bg-amber-500/20 text-amber-200 ring-1 ring-amber-500/50'
                      : 'bg-[#272a30] text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Scrollable Body */}
      <div className="flex-1 min-h-0 overflow-y-auto p-2 space-y-1.5">
        {/* MATERIALS */}
        {catalogTab === 'materials' &&
          filteredMaterials.map((mat) => {
            const active = activeMaterial === mat.name;
            return (
              <button
                key={`${mat.category}:${mat.name}`}
                type="button"
                onClick={() => selectEditorTool('material_brush', { activeMaterial: mat.name })}
                className={`w-full px-2 py-1.5 rounded border text-left flex items-center gap-2 transition-colors cursor-pointer ${
                  active
                    ? 'bg-cyan-500/15 border-cyan-500/60 text-cyan-100'
                    : 'bg-[#272a30]/60 border-zinc-800 hover:border-zinc-600 text-zinc-200'
                }`}
              >
                <span
                  className="w-4 h-4 rounded-sm border border-black/50 shrink-0"
                  style={{ backgroundColor: `rgb(${mat.color.join(',')})` }}
                />
                <div className="min-w-0 flex-1">
                  <div className="text-xs font-medium truncate">{mat.name}</div>
                  <div className="text-[10px] text-zinc-500 truncate">{mat.category}</div>
                </div>
              </button>
            );
          })}

        {/* TILES */}
        {catalogTab === 'tiles' &&
          filteredTiles.map((tile) => {
            const active = activeTile === tile.name;
            return (
              <button
                key={`${tile.category}:${tile.name}`}
                type="button"
                onClick={() => selectEditorTool('tile_place', { activeTile: tile.name })}
                className={`w-full px-2 py-1.5 rounded border text-left transition-colors cursor-pointer ${
                  active
                    ? 'bg-cyan-500/15 border-cyan-500/60 text-cyan-100'
                    : 'bg-[#272a30]/60 border-zinc-800 hover:border-zinc-600 text-zinc-200'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-medium truncate">{tile.name}</span>
                  <span className="px-1.5 py-0.5 rounded bg-[#141518] text-[10px] font-mono text-cyan-300 shrink-0">
                    {tile.width}×{tile.height}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2 mt-0.5">
                  <span className="text-[10px] text-zinc-500 truncate">{tile.category}</span>
                  {tile.tags.length > 0 && (
                    <span className="text-[9px] font-mono text-zinc-500 truncate max-w-[120px]">
                      {tile.tags.slice(0, 2).join(', ')}
                    </span>
                  )}
                </div>
              </button>
            );
          })}

        {/* PROPS */}
        {catalogTab === 'props' &&
          filteredProps.map((prop) => {
            const active = activeProp === prop.name;
            const isRope = prop.type === 'rope' || Boolean(prop.rope);
            return (
              <button
                key={`${prop.category}:${prop.name}`}
                type="button"
                onClick={() =>
                  selectEditorTool(isRope ? 'rope_place' : 'prop_place', { activeProp: prop.name })
                }
                className={`w-full px-2 py-1.5 rounded border text-left transition-colors cursor-pointer ${
                  active
                    ? 'bg-cyan-500/15 border-cyan-500/60 text-cyan-100'
                    : 'bg-[#272a30]/60 border-zinc-800 hover:border-zinc-600 text-zinc-200'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-medium truncate">{prop.name}</span>
                  <span
                    className={`px-1.5 py-0.5 rounded text-[9px] font-mono shrink-0 ${
                      isRope
                        ? 'bg-amber-500/20 text-amber-300'
                        : 'bg-[#141518] text-zinc-400'
                    }`}
                  >
                    {isRope ? 'ROPE' : `${prop.width}×${prop.height}`}
                  </span>
                </div>
                <div className="text-[10px] text-zinc-500 truncate">{prop.category}</div>
              </button>
            );
          })}

        {/* EFFECTS */}
        {catalogTab === 'effects' && (
          <div className="space-y-3">
            {CURATED_EFFECT_GROUPS.map((grp) => {
              const items = grp.effects.filter((ef) => !q || ef.toLowerCase().includes(q));
              if (items.length === 0) return null;
              return (
                <div key={grp.group}>
                  <div className="text-[10px] font-semibold uppercase tracking-wider text-zinc-500 mb-1 px-0.5">
                    {grp.group}
                  </div>
                  <div className="space-y-1">
                    {items.map((efName) => {
                      const inRoom = room?.effects.some((e) => e.name === efName);
                      return (
                        <button
                          key={efName}
                          type="button"
                          onClick={() => void handleAddAndPaintEffect(efName)}
                          className="w-full px-2 py-1.5 rounded bg-[#272a30]/60 hover:bg-cyan-500/15 border border-zinc-800 hover:border-cyan-500/50 text-left flex items-center justify-between gap-2 cursor-pointer"
                        >
                          <span className="text-xs text-zinc-200 flex items-center gap-1.5 truncate">
                            <Sparkles className="w-3 h-3 text-purple-400 shrink-0" />
                            <span className="truncate">{efName}</span>
                          </span>
                          <span
                            className={`text-[10px] font-mono px-1.5 py-0.5 rounded shrink-0 ${
                              inRoom
                                ? 'bg-emerald-500/15 text-emerald-300'
                                : 'bg-cyan-500/15 text-cyan-300'
                            }`}
                          >
                            {inRoom ? 'Paint' : '+ Add'}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            })}

            {/* Additional effects from full catalog when searching */}
            {q && (
              <div>
                <div className="text-[10px] font-semibold uppercase tracking-wider text-zinc-500 mb-1">
                  All Matching Drizzle Effects
                </div>
                <div className="space-y-1">
                  {effectsCatalog
                    .filter((ef) => ef.name.toLowerCase().includes(q))
                    .slice(0, 40)
                    .map((ef) => (
                      <button
                        key={ef.name}
                        type="button"
                        onClick={() => void handleAddAndPaintEffect(ef.name)}
                        className="w-full px-2 py-1 rounded bg-[#272a30]/60 hover:bg-cyan-500/15 border border-zinc-800 text-left flex items-center justify-between gap-2 cursor-pointer"
                      >
                        <span className="text-xs text-zinc-200 truncate">{ef.name}</span>
                        <Plus className="w-3 h-3 text-cyan-400 shrink-0" />
                      </button>
                    ))}
                </div>
              </div>
            )}
          </div>
        )}

        {/* ARENA ITEMS */}
        {catalogTab === 'arena_items' && (
          <div className="space-y-3">
            {(['weapon', 'explosive', 'utility', 'food'] as const).map((cat) => {
              const items = MULTIPLAYER_ITEM_META.filter(
                (i) => i.category === cat && (!q || i.label.toLowerCase().includes(q) || i.type.toLowerCase().includes(q))
              );
              if (items.length === 0) return null;
              return (
                <div key={cat}>
                  <div className="text-[10px] font-semibold uppercase tracking-wider text-zinc-500 mb-1 flex items-center gap-1">
                    {cat === 'explosive' ? (
                      <Flame className="w-3 h-3 text-orange-400" />
                    ) : (
                      <Swords className="w-3 h-3 text-amber-400" />
                    )}
                    {cat}s
                  </div>
                  <div className="grid grid-cols-2 gap-1">
                    {items.map((item) => (
                      <button
                        key={item.type}
                        type="button"
                        onClick={() =>
                          selectEditorTool('placed_object', {
                            arenaObjectKind: 'MultiplayerItem',
                            arenaItemName: item.type,
                          })
                        }
                        className="px-2 py-1.5 rounded bg-[#272a30]/70 hover:bg-amber-500/15 border border-zinc-800 hover:border-amber-500/50 text-left flex items-center gap-1.5 cursor-pointer"
                      >
                        <span
                          className="w-2.5 h-2.5 rounded-full shrink-0"
                          style={{ backgroundColor: item.color }}
                        />
                        <span className="text-[11px] text-zinc-200 truncate">{item.label}</span>
                      </button>
                    ))}
                  </div>
                </div>
              );
            })}

            {/* Insects */}
            <div>
              <div className="text-[10px] font-semibold uppercase tracking-wider text-zinc-500 mb-1">
                Insects & Ambient Life
              </div>
              <div className="flex flex-wrap gap-1">
                {INSECT_GROUP_SPECIES.filter((sp) => !q || sp.toLowerCase().includes(q)).map(
                  (sp) => (
                    <button
                      key={sp}
                      type="button"
                      onClick={() =>
                        selectEditorTool('placed_object', {
                          arenaObjectKind: 'InsectGroup',
                          arenaInsectSpecies: sp,
                        })
                      }
                      className="px-2 py-1 rounded bg-[#272a30]/70 hover:bg-cyan-500/15 border border-zinc-800 text-[11px] text-zinc-200 cursor-pointer"
                    >
                      {sp}
                    </button>
                  )
                )}
              </div>
            </div>

            {/* Lighting */}
            <div>
              <div className="text-[10px] font-semibold uppercase tracking-wider text-zinc-500 mb-1 flex items-center gap-1">
                <Lightbulb className="w-3 h-3 text-yellow-400" />
                Dynamic Arena Lighting
              </div>
              <div className="grid grid-cols-3 gap-1">
                {(['LightBeam', 'LightSource', 'SpotLight'] as const).map((lk) => (
                  <button
                    key={lk}
                    type="button"
                    onClick={() => selectEditorTool('placed_object', { arenaObjectKind: lk })}
                    className="px-2 py-1.5 rounded bg-[#272a30]/70 hover:bg-yellow-500/15 border border-zinc-800 text-[11px] text-yellow-200 text-center cursor-pointer"
                  >
                    {lk}
                  </button>
                ))}
              </div>
            </div>

            {/* Ambient Audio */}
            <div>
              <div className="text-[10px] font-semibold uppercase tracking-wider text-zinc-500 mb-1 flex items-center gap-1">
                <Volume2 className="w-3 h-3 text-cyan-400" />
                Ambient Sound Emitters
              </div>
              <div className="space-y-1">
                {COMMON_AMBIENT_SOUNDS.filter((s) => !q || s.toLowerCase().includes(q)).map(
                  (sample) => (
                    <button
                      key={sample}
                      type="button"
                      onClick={() =>
                        selectEditorTool('ambient_sound', {
                          arenaObjectKind: 'AmbientSound',
                          arenaSoundSample: sample,
                        })
                      }
                      className="w-full px-2 py-1 rounded bg-[#272a30]/70 hover:bg-cyan-500/15 border border-zinc-800 text-left text-[11px] font-mono text-zinc-300 truncate cursor-pointer"
                    >
                      {sample}
                    </button>
                  )
                )}
              </div>
            </div>
          </div>
        )}

        {/* STAMPS */}
        {catalogTab === 'stamps' && (
          <div className="space-y-2">
            {ARENA_STAMP_PRESETS.map((st) => {
              const active = activeStampId === st.id;
              return (
                <button
                  key={st.id}
                  type="button"
                  onClick={() =>
                    selectEditorTool('stamp', {
                      entranceSubTool: 'stamp',
                      activeStampId: st.id,
                    })
                  }
                  className={`w-full p-2.5 rounded-md border text-left transition-colors cursor-pointer ${
                    active
                      ? 'bg-cyan-500/15 border-cyan-500/60 text-zinc-100'
                      : 'bg-[#272a30]/70 border-zinc-800 hover:border-zinc-600 text-zinc-200'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold flex items-center gap-1.5">
                      <Stamp className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                      {st.name}
                    </span>
                    <span className="px-1.5 py-0.5 rounded bg-[#141518] text-[10px] font-mono text-cyan-300 shrink-0">
                      {st.defaultWidth}×{st.defaultHeight}
                    </span>
                  </div>
                  <p className="text-[11px] text-zinc-400 mt-1 leading-snug">{st.description}</p>
                  <div className="flex flex-wrap gap-1 mt-1.5">
                    {st.tags.map((tag) => (
                      <span
                        key={tag}
                        className="px-1.5 py-0.5 rounded bg-[#141518] text-[9px] font-mono text-zinc-400"
                      >
                        #{tag}
                      </span>
                    ))}
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
