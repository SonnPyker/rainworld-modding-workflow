import { useEffect, useState } from 'react';
import {
  Box,
  Camera,
  ChevronDown,
  ChevronRight,
  Crosshair,
  Droplets,
  Maximize,
  Plus,
  Save,
  Skull,
  Sliders,
  Sparkles,
  Sun,
  Swords,
  Trash2,
} from 'lucide-react';
import {
  ARENA_CREATURE_GROUPS,
  ARENA_DANGER_TYPES,
  EFFECT_LAYER_MODES,
  INSECT_GROUP_SPECIES,
  LIGHT_SOURCE_COLOR_TYPES,
  MULTIPLAYER_ITEM_META,
  PLANT_COLOR_MODES,
  type EffectLayerMode,
  type PlantColorMode,
} from '@shared/constants';
import type {
  ArenaCreatureSpawn,
  ArenaPlacedObject,
  ArenaSpawnsData,
  RoomSettingsData,
} from '@shared/types';
import { useArenaStore } from '@/store/useArenaStore';
import { useUIStore } from '@/store/useUIStore';
import { selectEditorTool } from './toolSync';

function SectionHeader({
  title,
  icon: Icon,
  open,
  onToggle,
  badge,
  accent = 'text-cyan-400',
}: {
  title: string;
  icon: typeof Sliders;
  open: boolean;
  onToggle: () => void;
  badge?: string;
  accent?: string;
}) {
  return (
    <button
      type="button"
      onClick={onToggle}
      className="w-full px-3 py-2 bg-[#1b1d22] hover:bg-[#23262e] border-b border-zinc-800 flex items-center justify-between gap-2 text-left cursor-pointer"
    >
      <span className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-zinc-200">
        {open ? (
          <ChevronDown className="w-3.5 h-3.5 text-zinc-500" />
        ) : (
          <ChevronRight className="w-3.5 h-3.5 text-zinc-500" />
        )}
        <Icon className={`w-3.5 h-3.5 ${accent}`} />
        {title}
      </span>
      {badge && (
        <span className="px-1.5 py-0.5 rounded bg-[#141518] text-[10px] font-mono text-zinc-400">
          {badge}
        </span>
      )}
    </button>
  );
}

export function InspectorPanel() {
  const room = useArenaStore((s) => s.room);
  const settingsPayload = useArenaStore((s) => s.settings);
  const materials = useArenaStore((s) => s.materials);
  const applyPatch = useArenaStore((s) => s.applyPatch);
  const saveSettings = useArenaStore((s) => s.saveSettings);

  const selectedPropIndex = useUIStore((s) => s.selectedPropIndex);
  const setSelectedPropIndex = useUIStore((s) => s.setSelectedPropIndex);
  const selectedCameraIndex = useUIStore((s) => s.selectedCameraIndex);
  const setSelectedCameraIndex = useUIStore((s) => s.setSelectedCameraIndex);
  const selectedArenaObjectIndex = useUIStore((s) => s.selectedArenaObjectIndex);
  const setSelectedArenaObjectIndex = useUIStore((s) => s.setSelectedArenaObjectIndex);
  const activeEffectIndex = useUIStore((s) => s.activeEffectIndex);
  const setToolOptions = useUIStore((s) => s.setToolOptions);
  const setRightTab = useUIStore((s) => s.setRightTab);
  const setCatalogTab = useUIStore((s) => s.setCatalogTab);
  const setResizeModalOpen = useUIStore((s) => s.setResizeModalOpen);
  const jumpToCell = useUIStore((s) => s.jumpToCell);

  const [openSections, setOpenSections] = useState({
    selection: true,
    effects: true,
    spawns: true,
    env: true,
    settings: false,
  });

  // Draft state for `_arena.txt` spawns and `_settings.txt` globals
  const [arenaDraft, setArenaDraft] = useState<ArenaSpawnsData | null>(null);
  const [settingsDraft, setSettingsDraft] = useState<RoomSettingsData | null>(null);

  useEffect(() => {
    if (settingsPayload?.arena) {
      setArenaDraft(structuredClone(settingsPayload.arena));
    } else {
      setArenaDraft(null);
    }
    if (settingsPayload?.settings) {
      setSettingsDraft(structuredClone(settingsPayload.settings));
    } else {
      setSettingsDraft(null);
    }
  }, [settingsPayload]);

  const toggleSection = (key: keyof typeof openSections) => {
    setOpenSections((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  if (!room) {
    return (
      <div className="p-4 text-xs text-zinc-500 text-center">
        Load or create an Arena to inspect properties.
      </div>
    );
  }

  const selectedProp =
    selectedPropIndex !== null ? room.props[selectedPropIndex] ?? null : null;
  const selectedCam =
    selectedCameraIndex !== null ? room.cameras[selectedCameraIndex] ?? null : null;
  const selectedArenaObj: ArenaPlacedObject | null =
    selectedArenaObjectIndex !== null && settingsPayload?.settings
      ? settingsPayload.settings.placedObjects[selectedArenaObjectIndex] ?? null
      : null;

  const activeEffect = room.effects[activeEffectIndex] ?? room.effects[0] ?? null;

  const updateSelectedArenaObj = async (mutator: (obj: ArenaPlacedObject) => ArenaPlacedObject) => {
    if (!settingsPayload?.settings || selectedArenaObjectIndex === null) return;
    const nextPlaced = settingsPayload.settings.placedObjects.map((o, idx) =>
      idx === selectedArenaObjectIndex ? mutator(structuredClone(o)) : o
    );
    await saveSettings({
      settings: { ...settingsPayload.settings, placedObjects: nextPlaced },
    });
  };

  const deleteSelectedArenaObj = async () => {
    if (!settingsPayload?.settings || selectedArenaObjectIndex === null) return;
    const nextPlaced = settingsPayload.settings.placedObjects.filter(
      (_, idx) => idx !== selectedArenaObjectIndex
    );
    setSelectedArenaObjectIndex(null);
    await saveSettings({
      settings: { ...settingsPayload.settings, placedObjects: nextPlaced },
    });
  };

  const addCreatureSpawn = () => {
    if (!arenaDraft) return;
    const firstDen = room.nodes.dens.length > 0 ? String(room.nodes.dens[0].id) : '0';
    const next: ArenaCreatureSpawn = {
      id: `spawn-${Date.now().toString(36)}`,
      creature: 'Pink',
      dens: firstDen,
      chance: 1,
      amount: '1',
      group: null,
      rare: false,
      symbol: null,
    };
    setArenaDraft({ ...arenaDraft, creatures: [...arenaDraft.creatures, next] });
  };

  const updateCreatureSpawn = (id: string, patch: Partial<ArenaCreatureSpawn>) => {
    if (!arenaDraft) return;
    setArenaDraft({
      ...arenaDraft,
      creatures: arenaDraft.creatures.map((c) => (c.id === id ? { ...c, ...patch } : c)),
    });
  };

  const removeCreatureSpawn = (id: string) => {
    if (!arenaDraft) return;
    setArenaDraft({
      ...arenaDraft,
      creatures: arenaDraft.creatures.filter((c) => c.id !== id),
    });
  };

  const materialNames =
    materials.length > 0
      ? materials.map((m) => m.name)
      : [room.defaultMaterial, 'Concrete', 'Rough Rock', 'BigMetal', 'Steel', 'Standard'];

  return (
    <div className="flex-1 min-h-0 overflow-y-auto divide-y divide-zinc-800 text-xs">
      {/* 1. CONTEXT SELECTION INSPECTOR (Prop / Camera / Arena PlacedObject) */}
      {(selectedProp || selectedCam || selectedArenaObj) && (
        <div>
          <SectionHeader
            title={
              selectedProp
                ? `Prop #${selectedProp.index}`
                : selectedCam
                  ? `Camera #${selectedCam.index}`
                  : `Arena Object #${selectedArenaObjectIndex}`
            }
            icon={selectedProp ? Box : selectedCam ? Camera : Swords}
            accent="text-amber-400"
            open={openSections.selection}
            onToggle={() => toggleSection('selection')}
          />

          {openSections.selection && (
            <div className="p-3 space-y-2.5 bg-[#1e2026]">
              {/* PROP INSPECTOR */}
              {selectedProp && (
                <>
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono font-semibold text-zinc-100 truncate">
                      {selectedProp.name}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        const idx = selectedProp.index;
                        setSelectedPropIndex(null);
                        void applyPatch([{ op: 'remove_prop', index: idx }], `Delete Prop ${selectedProp.name}`);
                      }}
                      className="px-2 py-1 rounded bg-red-500/15 hover:bg-red-500/25 text-red-300 inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Trash2 className="w-3 h-3" />
                      Delete
                    </button>
                  </div>

                  <label className="block">
                    <div className="flex justify-between text-[11px] text-zinc-400 mb-1">
                      <span>Depth Offset (0–29)</span>
                      <span className="font-mono text-cyan-300">
                        {selectedProp.depthOffset} (L{selectedProp.depthOffset < 10 ? 1 : selectedProp.depthOffset < 20 ? 2 : 3})
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={29}
                      value={selectedProp.depthOffset}
                      onChange={(e) =>
                        void applyPatch(
                          [{ op: 'update_prop', index: selectedProp.index, depthOffset: Number(e.target.value) }],
                          'Update Prop Depth'
                        )
                      }
                      className="studio-slider w-full"
                    />
                  </label>

                  <div className="grid grid-cols-2 gap-2">
                    <label className="block">
                      <span className="block text-[10px] text-zinc-400 mb-0.5">Render Time</span>
                      <select
                        value={selectedProp.renderTime}
                        onChange={(e) =>
                          void applyPatch(
                            [
                              {
                                op: 'update_prop',
                                index: selectedProp.index,
                                renderTime: e.target.value as 'preEffects' | 'postEffects',
                              },
                            ],
                            'Update Prop Render Time'
                          )
                        }
                        className="w-full h-7 px-1.5 rounded bg-[#141518] border border-zinc-700 text-zinc-100 text-xs"
                      >
                        <option value="preEffects">preEffects</option>
                        <option value="postEffects">postEffects</option>
                      </select>
                    </label>
                    <label className="block">
                      <span className="block text-[10px] text-zinc-400 mb-0.5">Variation</span>
                      <input
                        type="number"
                        min={0}
                        max={20}
                        value={selectedProp.variation}
                        onChange={(e) =>
                          void applyPatch(
                            [{ op: 'update_prop', index: selectedProp.index, variation: Number(e.target.value) || 0 }],
                            'Update Prop Variation'
                          )
                        }
                        className="w-full h-7 px-2 rounded bg-[#141518] border border-zinc-700 font-mono text-zinc-100"
                      />
                    </label>
                    <label className="block">
                      <span className="block text-[10px] text-zinc-400 mb-0.5">Seed</span>
                      <input
                        type="number"
                        value={selectedProp.seed}
                        onChange={(e) =>
                          void applyPatch(
                            [{ op: 'update_prop', index: selectedProp.index, seed: Number(e.target.value) || 0 }],
                            'Update Prop Seed'
                          )
                        }
                        className="w-full h-7 px-2 rounded bg-[#141518] border border-zinc-700 font-mono text-zinc-100"
                      />
                    </label>
                    <label className="block">
                      <span className="block text-[10px] text-zinc-400 mb-0.5">Custom Color</span>
                      <input
                        type="number"
                        value={selectedProp.customColor ?? 0}
                        onChange={(e) =>
                          void applyPatch(
                            [
                              {
                                op: 'update_prop',
                                index: selectedProp.index,
                                customColor: Number(e.target.value) || 0,
                              },
                            ],
                            'Update Prop Color'
                          )
                        }
                        className="w-full h-7 px-2 rounded bg-[#141518] border border-zinc-700 font-mono text-zinc-100"
                      />
                    </label>
                  </div>

                  {/* Rope Settings */}
                  {selectedProp.rope && (
                    <div className="p-2 rounded bg-[#141518] border border-zinc-800 space-y-2">
                      <div className="text-[10px] font-semibold uppercase text-amber-400">
                        Catenary Rope ({selectedProp.rope.points.length} pts)
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        <label className="block">
                          <span className="block text-[10px] text-zinc-400 mb-0.5">Thickness</span>
                          <input
                            type="number"
                            min={0.5}
                            max={10}
                            step={0.5}
                            value={selectedProp.rope.thickness}
                            onChange={(e) =>
                              void applyPatch(
                                [
                                  {
                                    op: 'update_prop',
                                    index: selectedProp.index,
                                    rope: {
                                      ...selectedProp.rope!,
                                      thickness: Math.max(0.5, Number(e.target.value) || 1),
                                    },
                                  },
                                ],
                                'Update Rope Thickness'
                              )
                            }
                            className="w-full h-7 px-2 rounded bg-[#1f2126] border border-zinc-700 font-mono text-zinc-100"
                          />
                        </label>
                        <label className="block">
                          <span className="block text-[10px] text-zinc-400 mb-0.5">Release</span>
                          <select
                            value={selectedProp.rope.releaseMode}
                            onChange={(e) =>
                              void applyPatch(
                                [
                                  {
                                    op: 'update_prop',
                                    index: selectedProp.index,
                                    rope: {
                                      ...selectedProp.rope!,
                                      releaseMode: e.target.value as 'none' | 'left' | 'right',
                                    },
                                  },
                                ],
                                'Update Rope Release'
                              )
                            }
                            className="w-full h-7 px-1.5 rounded bg-[#1f2126] border border-zinc-700 text-zinc-100"
                          >
                            <option value="none">none</option>
                            <option value="left">left</option>
                            <option value="right">right</option>
                          </select>
                        </label>
                      </div>
                    </div>
                  )}

                  {/* Quad Coordinates */}
                  <div className="text-[10px] font-mono text-zinc-500 bg-[#141518] rounded p-1.5">
                    Quad:{' '}
                    {selectedProp.quad
                      .map((pt, i) => `P${i}(${pt.x.toFixed(1)},${pt.y.toFixed(1)})`)
                      .join(' ')}
                  </div>
                </>
              )}

              {/* CAMERA INSPECTOR */}
              {selectedCam && (
                <>
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-zinc-200">
                      Cam #{selectedCam.index} ({selectedCam.width}×{selectedCam.height})
                    </span>
                    <button
                      type="button"
                      disabled={room.cameras.length <= 1}
                      onClick={() => {
                        const idx = selectedCam.index;
                        setSelectedCameraIndex(null);
                        void applyPatch([{ op: 'remove_camera', index: idx }], `Remove Camera #${idx}`);
                      }}
                      className="px-2 py-1 rounded bg-red-500/15 hover:bg-red-500/25 text-red-300 disabled:opacity-35 inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Trash2 className="w-3 h-3" />
                      Delete
                    </button>
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <label className="block">
                      <span className="block text-[10px] text-zinc-400 mb-0.5">X (tiles)</span>
                      <input
                        type="number"
                        step={0.5}
                        value={Math.round(selectedCam.x * 10) / 10}
                        onChange={(e) =>
                          void applyPatch(
                            [{ op: 'move_camera', index: selectedCam.index, x: Number(e.target.value) || 0, y: selectedCam.y }],
                            `Move Camera #${selectedCam.index}`
                          )
                        }
                        className="w-full h-7 px-2 rounded bg-[#141518] border border-zinc-700 font-mono text-zinc-100"
                      />
                    </label>
                    <label className="block">
                      <span className="block text-[10px] text-zinc-400 mb-0.5">Y (tiles)</span>
                      <input
                        type="number"
                        step={0.5}
                        value={Math.round(selectedCam.y * 10) / 10}
                        onChange={(e) =>
                          void applyPatch(
                            [{ op: 'move_camera', index: selectedCam.index, x: selectedCam.x, y: Number(e.target.value) || 0 }],
                            `Move Camera #${selectedCam.index}`
                          )
                        }
                        className="w-full h-7 px-2 rounded bg-[#141518] border border-zinc-700 font-mono text-zinc-100"
                      />
                    </label>
                  </div>

                  {/* 4 Camera Corner Warp Sliders */}
                  <div className="space-y-1.5 pt-1">
                    <div className="text-[10px] uppercase tracking-wider text-zinc-500">
                      Perspective Corners (Angle° / Offset)
                    </div>
                    {selectedCam.corners.slice(0, 4).map((corner, cIdx) => (
                      <div key={cIdx} className="grid grid-cols-3 gap-1.5 items-center bg-[#141518] p-1.5 rounded">
                        <span className="text-[10px] font-mono text-zinc-400">
                          {['TL', 'TR', 'BR', 'BL'][cIdx] ?? `C${cIdx}`}
                        </span>
                        <input
                          type="number"
                          value={Math.round(corner.angleDeg)}
                          onChange={(e) => {
                            const nextCorners = selectedCam.corners.map((c, i) =>
                              i === cIdx ? { ...c, angleDeg: Number(e.target.value) || 0 } : c
                            );
                            void applyPatch(
                              [{ op: 'update_camera', index: selectedCam.index, corners: nextCorners }],
                              'Adjust Camera Corner Angle'
                            );
                          }}
                          className="h-6 px-1.5 rounded bg-[#1f2126] border border-zinc-700 font-mono text-[11px] text-zinc-100"
                          title="Angle degrees"
                        />
                        <input
                          type="number"
                          step={0.05}
                          min={0}
                          max={1}
                          value={Number(corner.offset.toFixed(2))}
                          onChange={(e) => {
                            const nextCorners = selectedCam.corners.map((c, i) =>
                              i === cIdx
                                ? { ...c, offset: Math.max(0, Math.min(1, Number(e.target.value) || 0)) }
                                : c
                            );
                            void applyPatch(
                              [{ op: 'update_camera', index: selectedCam.index, corners: nextCorners }],
                              'Adjust Camera Corner Offset'
                            );
                          }}
                          className="h-6 px-1.5 rounded bg-[#1f2126] border border-zinc-700 font-mono text-[11px] text-zinc-100"
                          title="Offset 0..1"
                        />
                      </div>
                    ))}
                  </div>
                </>
              )}

              {/* ARENA PLACED OBJECT INSPECTOR */}
              {selectedArenaObj && (
                <>
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono font-semibold text-amber-300">
                      {selectedArenaObj.type}
                    </span>
                    <button
                      type="button"
                      onClick={() => void deleteSelectedArenaObj()}
                      className="px-2 py-1 rounded bg-red-500/15 hover:bg-red-500/25 text-red-300 inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Trash2 className="w-3 h-3" />
                      Delete
                    </button>
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <label className="block">
                      <span className="block text-[10px] text-zinc-400 mb-0.5">RW px X</span>
                      <input
                        type="number"
                        value={Math.round(selectedArenaObj.x)}
                        onChange={(e) =>
                          void updateSelectedArenaObj((o) => ({
                            ...o,
                            x: Number(e.target.value) || 0,
                          }))
                        }
                        className="w-full h-7 px-2 rounded bg-[#141518] border border-zinc-700 font-mono text-zinc-100"
                      />
                    </label>
                    <label className="block">
                      <span className="block text-[10px] text-zinc-400 mb-0.5">RW px Y</span>
                      <input
                        type="number"
                        value={Math.round(selectedArenaObj.y)}
                        onChange={(e) =>
                          void updateSelectedArenaObj((o) => ({
                            ...o,
                            y: Number(e.target.value) || 0,
                          }))
                        }
                        className="w-full h-7 px-2 rounded bg-[#141518] border border-zinc-700 font-mono text-zinc-100"
                      />
                    </label>
                  </div>

                  {selectedArenaObj.multiplayerItem && (
                    <div className="grid grid-cols-2 gap-2">
                      <label className="block">
                        <span className="block text-[10px] text-zinc-400 mb-0.5">Item Type</span>
                        <select
                          value={selectedArenaObj.multiplayerItem.itemType}
                          onChange={(e) =>
                            void updateSelectedArenaObj((o) => ({
                              ...o,
                              multiplayerItem: {
                                ...o.multiplayerItem!,
                                itemType: e.target.value,
                              },
                            }))
                          }
                          className="w-full h-7 px-1.5 rounded bg-[#141518] border border-zinc-700 text-zinc-100"
                        >
                          {MULTIPLAYER_ITEM_META.map((m) => (
                            <option key={m.type} value={m.type}>
                              {m.label}
                            </option>
                          ))}
                        </select>
                      </label>
                      <label className="block">
                        <span className="block text-[10px] text-zinc-400 mb-0.5">Spawn Chance</span>
                        <input
                          type="number"
                          min={0}
                          max={1}
                          step={0.05}
                          value={selectedArenaObj.multiplayerItem.chance}
                          onChange={(e) =>
                            void updateSelectedArenaObj((o) => ({
                              ...o,
                              multiplayerItem: {
                                ...o.multiplayerItem!,
                                chance: Math.max(0, Math.min(1, Number(e.target.value) || 0)),
                              },
                            }))
                          }
                          className="w-full h-7 px-2 rounded bg-[#141518] border border-zinc-700 font-mono text-zinc-100"
                        />
                      </label>
                    </div>
                  )}

                  {selectedArenaObj.lightSource && (
                    <div className="grid grid-cols-3 gap-1.5">
                      <label className="block">
                        <span className="block text-[10px] text-zinc-400">Radius</span>
                        <input
                          type="number"
                          value={Math.round(selectedArenaObj.lightSource.radius)}
                          onChange={(e) =>
                            void updateSelectedArenaObj((o) => ({
                              ...o,
                              lightSource: { ...o.lightSource!, radius: Number(e.target.value) || 100 },
                            }))
                          }
                          className="w-full h-7 px-1.5 rounded bg-[#141518] border border-zinc-700 font-mono text-zinc-100"
                        />
                      </label>
                      <label className="block">
                        <span className="block text-[10px] text-zinc-400">Alpha</span>
                        <input
                          type="number"
                          min={0}
                          max={1}
                          step={0.05}
                          value={selectedArenaObj.lightSource.alpha}
                          onChange={(e) =>
                            void updateSelectedArenaObj((o) => ({
                              ...o,
                              lightSource: { ...o.lightSource!, alpha: Number(e.target.value) || 0.8 },
                            }))
                          }
                          className="w-full h-7 px-1.5 rounded bg-[#141518] border border-zinc-700 font-mono text-zinc-100"
                        />
                      </label>
                      <label className="block">
                        <span className="block text-[10px] text-zinc-400">Color</span>
                        <select
                          value={selectedArenaObj.lightSource.colorType}
                          onChange={(e) =>
                            void updateSelectedArenaObj((o) => ({
                              ...o,
                              lightSource: { ...o.lightSource!, colorType: e.target.value },
                            }))
                          }
                          className="w-full h-7 px-1 rounded bg-[#141518] border border-zinc-700 text-zinc-100 text-[11px]"
                        >
                          {LIGHT_SOURCE_COLOR_TYPES.map((c) => (
                            <option key={c} value={c}>
                              {c}
                            </option>
                          ))}
                        </select>
                      </label>
                    </div>
                  )}

                  {selectedArenaObj.lightBeam && (
                    <div className="grid grid-cols-3 gap-1.5">
                      <label className="block">
                        <span className="block text-[10px] text-zinc-400">Alpha</span>
                        <input
                          type="number"
                          min={0}
                          max={1}
                          step={0.05}
                          value={selectedArenaObj.lightBeam.alpha}
                          onChange={(e) =>
                            void updateSelectedArenaObj((o) => ({
                              ...o,
                              lightBeam: { ...o.lightBeam!, alpha: Number(e.target.value) || 0.6 },
                            }))
                          }
                          className="w-full h-7 px-1.5 rounded bg-[#141518] border border-zinc-700 font-mono text-zinc-100"
                        />
                      </label>
                      <label className="block">
                        <span className="block text-[10px] text-zinc-400">Sun</span>
                        <input
                          type="number"
                          min={0}
                          max={1}
                          step={0.1}
                          value={selectedArenaObj.lightBeam.sun}
                          onChange={(e) =>
                            void updateSelectedArenaObj((o) => ({
                              ...o,
                              lightBeam: { ...o.lightBeam!, sun: Number(e.target.value) || 0 },
                            }))
                          }
                          className="w-full h-7 px-1.5 rounded bg-[#141518] border border-zinc-700 font-mono text-zinc-100"
                        />
                      </label>
                      <label className="block">
                        <span className="block text-[10px] text-zinc-400">Color</span>
                        <input
                          type="number"
                          min={0}
                          max={2}
                          value={selectedArenaObj.lightBeam.color}
                          onChange={(e) =>
                            void updateSelectedArenaObj((o) => ({
                              ...o,
                              lightBeam: { ...o.lightBeam!, color: Number(e.target.value) || 0 },
                            }))
                          }
                          className="w-full h-7 px-1.5 rounded bg-[#141518] border border-zinc-700 font-mono text-zinc-100"
                        />
                      </label>
                    </div>
                  )}

                  {selectedArenaObj.insectGroup && (
                    <div className="grid grid-cols-2 gap-2">
                      <label className="block">
                        <span className="block text-[10px] text-zinc-400">Species</span>
                        <select
                          value={selectedArenaObj.insectGroup.insectType}
                          onChange={(e) =>
                            void updateSelectedArenaObj((o) => ({
                              ...o,
                              insectGroup: { ...o.insectGroup!, insectType: e.target.value },
                            }))
                          }
                          className="w-full h-7 px-1.5 rounded bg-[#141518] border border-zinc-700 text-zinc-100"
                        >
                          {INSECT_GROUP_SPECIES.map((sp) => (
                            <option key={sp} value={sp}>
                              {sp}
                            </option>
                          ))}
                        </select>
                      </label>
                      <label className="block">
                        <span className="block text-[10px] text-zinc-400">Density</span>
                        <input
                          type="number"
                          min={0}
                          max={1}
                          step={0.05}
                          value={selectedArenaObj.insectGroup.density}
                          onChange={(e) =>
                            void updateSelectedArenaObj((o) => ({
                              ...o,
                              insectGroup: { ...o.insectGroup!, density: Number(e.target.value) || 0.5 },
                            }))
                          }
                          className="w-full h-7 px-2 rounded bg-[#141518] border border-zinc-700 font-mono text-zinc-100"
                        />
                      </label>
                    </div>
                  )}
                </>
              )}
            </div>
          )}
        </div>
      )}

      {/* 2. ACTIVE EFFECTS LAYER LIST */}
      <div>
        <SectionHeader
          title="Drizzle Effects Stack"
          icon={Sparkles}
          accent="text-purple-400"
          badge={`${room.effects.length}`}
          open={openSections.effects}
          onToggle={() => toggleSection('effects')}
        />
        {openSections.effects && (
          <div className="p-2.5 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] text-zinc-400">Select an effect to brush or edit</span>
              <button
                type="button"
                onClick={() => {
                  setRightTab('catalog');
                  setCatalogTab('effects');
                }}
                className="px-2 py-0.5 rounded bg-purple-500/15 hover:bg-purple-500/25 border border-purple-500/40 text-purple-200 text-[11px] inline-flex items-center gap-1 cursor-pointer"
              >
                <Plus className="w-3 h-3" />
                Add
              </button>
            </div>

            {room.effects.length === 0 ? (
              <div className="text-[11px] text-zinc-500 py-2 text-center bg-[#18191c] rounded border border-zinc-800">
                No Drizzle effects added yet.
              </div>
            ) : (
              <div className="space-y-1 max-h-32 overflow-y-auto">
                {room.effects.map((ef) => {
                  const selected = activeEffect?.index === ef.index;
                  return (
                    <div
                      key={ef.index}
                      onClick={() => selectEditorTool('effect_brush', { activeEffectIndex: ef.index })}
                      className={`px-2 py-1 rounded border flex items-center justify-between gap-1.5 cursor-pointer ${
                        selected
                          ? 'bg-purple-500/15 border-purple-500/60 text-purple-100'
                          : 'bg-[#272a30]/60 border-zinc-800 hover:border-zinc-600 text-zinc-300'
                      }`}
                    >
                      <span className="truncate font-medium">
                        #{ef.index} {ef.name}
                      </span>
                      <div className="flex items-center gap-1 shrink-0">
                        <span className="text-[10px] font-mono text-zinc-400">
                          {ef.paintedCells}c
                        </span>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            void applyPatch([{ op: 'remove_effect', index: ef.index }], `Remove Effect ${ef.name}`);
                            setToolOptions({ activeEffectIndex: 0 });
                          }}
                          title="Remove effect"
                          className="p-0.5 rounded hover:bg-red-500/25 text-zinc-500 hover:text-red-300 cursor-pointer"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {activeEffect && (
              <div className="p-2 rounded bg-[#18191c] border border-zinc-800 space-y-2">
                <div className="grid grid-cols-2 gap-1.5">
                  {activeEffect.useLayers && (
                    <label className="block">
                      <span className="block text-[10px] text-zinc-400">Layers</span>
                      <select
                        value={activeEffect.layer}
                        onChange={(e) =>
                          void applyPatch(
                            [
                              {
                                op: 'update_effect',
                                effectIndex: activeEffect.index,
                                layer: e.target.value as EffectLayerMode,
                              },
                            ],
                            'Update Effect Layer'
                          )
                        }
                        className="w-full h-6 px-1.5 rounded bg-[#272a30] border border-zinc-700 text-[11px] text-zinc-100"
                      >
                        {EFFECT_LAYER_MODES.map((m) => (
                          <option key={m} value={m}>
                            {m}
                          </option>
                        ))}
                      </select>
                    </label>
                  )}

                  {activeEffect.usePlantColors && (
                    <label className="block">
                      <span className="block text-[10px] text-zinc-400">Plant Color</span>
                      <select
                        value={activeEffect.plantColor}
                        onChange={(e) =>
                          void applyPatch(
                            [
                              {
                                op: 'update_effect',
                                effectIndex: activeEffect.index,
                                plantColor: e.target.value as PlantColorMode,
                              },
                            ],
                            'Update Effect Plant Color'
                          )
                        }
                        className="w-full h-6 px-1.5 rounded bg-[#272a30] border border-zinc-700 text-[11px] text-zinc-100"
                      >
                        {PLANT_COLOR_MODES.map((m) => (
                          <option key={m} value={m}>
                            {m}
                          </option>
                        ))}
                      </select>
                    </label>
                  )}

                  <label className="block">
                    <span className="block text-[10px] text-zinc-400">Seed</span>
                    <input
                      type="number"
                      value={activeEffect.seed}
                      onChange={(e) =>
                        void applyPatch(
                          [
                            {
                              op: 'update_effect',
                              effectIndex: activeEffect.index,
                              seed: Number(e.target.value) || 0,
                            },
                          ],
                          'Update Effect Seed'
                        )
                      }
                      className="w-full h-6 px-1.5 rounded bg-[#272a30] border border-zinc-700 font-mono text-[11px] text-zinc-100"
                    />
                  </label>

                  {activeEffect.use3D && (
                    <label className="flex items-center gap-1.5 pt-3.5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={activeEffect.is3D}
                        onChange={(e) =>
                          void applyPatch(
                            [
                              {
                                op: 'update_effect',
                                effectIndex: activeEffect.index,
                                is3D: e.target.checked,
                              },
                            ],
                            'Toggle 3D Effect'
                          )
                        }
                        className="accent-purple-400"
                      />
                      <span className="text-[11px] text-zinc-300">3D Mode</span>
                    </label>
                  )}
                </div>

                {/* Custom Options */}
                {activeEffect.customOptions.map((opt) => (
                  <label key={opt.name} className="block">
                    <span className="block text-[10px] text-zinc-400">{opt.name}</span>
                    {opt.kind === 'string' && opt.options.length > 0 ? (
                      <select
                        value={String(opt.value)}
                        onChange={(e) =>
                          void applyPatch(
                            [
                              {
                                op: 'update_effect',
                                effectIndex: activeEffect.index,
                                customOptions: { [opt.name]: e.target.value },
                              },
                            ],
                            `Update ${opt.name}`
                          )
                        }
                        className="w-full h-6 px-1.5 rounded bg-[#272a30] border border-zinc-700 text-[11px] text-zinc-100"
                      >
                        {opt.options.map((v) => (
                          <option key={v} value={v}>
                            {v}
                          </option>
                        ))}
                      </select>
                    ) : (
                      <input
                        type="number"
                        value={Number(opt.value) || 0}
                        onChange={(e) =>
                          void applyPatch(
                            [
                              {
                                op: 'update_effect',
                                effectIndex: activeEffect.index,
                                customOptions: { [opt.name]: Number(e.target.value) || 0 },
                              },
                            ],
                            `Update ${opt.name}`
                          )
                        }
                        className="w-full h-6 px-1.5 rounded bg-[#272a30] border border-zinc-700 font-mono text-[11px] text-zinc-100"
                      />
                    )}
                  </label>
                ))}

                <div className="grid grid-cols-2 gap-1.5 pt-1">
                  <button
                    type="button"
                    onClick={() =>
                      void applyPatch(
                        [
                          {
                            op: 'paint_effect_rect',
                            effectIndex: activeEffect.index,
                            x1: 0,
                            y1: 0,
                            x2: room.width - 1,
                            y2: room.height - 1,
                            value: 100,
                          },
                        ],
                        `Fill ${activeEffect.name} 100%`
                      )
                    }
                    className="h-6 rounded bg-[#272a30] hover:bg-[#32363f] text-[10px] text-zinc-200 cursor-pointer"
                  >
                    Fill Room 100%
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      void applyPatch(
                        [
                          {
                            op: 'paint_effect_rect',
                            effectIndex: activeEffect.index,
                            x1: 0,
                            y1: 0,
                            x2: room.width - 1,
                            y2: room.height - 1,
                            value: 0,
                          },
                        ],
                        `Clear ${activeEffect.name}`
                      )
                    }
                    className="h-6 rounded bg-[#272a30] hover:bg-red-500/20 text-[10px] text-zinc-300 hover:text-red-200 cursor-pointer"
                  >
                    Clear Matrix
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {/* 3. _ARENA.TXT CREATURE DEN WAVE SPAWNER EDITOR */}
      <div>
        <SectionHeader
          title="Creature Dens (_arena.txt)"
          icon={Skull}
          accent="text-rose-400"
          badge={`${arenaDraft?.creatures.length ?? 0}`}
          open={openSections.spawns}
          onToggle={() => toggleSection('spawns')}
        />
        {openSections.spawns && arenaDraft && (
          <div className="p-2.5 space-y-2.5">
            {/* Available Den Indices */}
            <div>
              <div className="text-[10px] text-zinc-400 mb-1">
                Room Creature Dens ({room.nodes.dens.length}):
              </div>
              {room.nodes.dens.length === 0 ? (
                <div className="text-[10px] text-amber-300/90 bg-amber-950/30 border border-amber-800/50 rounded p-1.5">
                  No Creature Dens placed yet. Use the Creature Den tool or Stamp to place D0, D1…
                </div>
              ) : (
                <div className="flex flex-wrap gap-1">
                  {room.nodes.dens.map((den) => (
                    <button
                      key={den.id}
                      type="button"
                      onClick={() => jumpToCell(den.pos[0], den.pos[1])}
                      title={`Jump to Den D${den.id} at (${den.pos[0]}, ${den.pos[1]})`}
                      className="px-1.5 py-0.5 rounded bg-rose-500/15 hover:bg-rose-500/30 border border-rose-500/40 text-rose-200 font-mono text-[10px] inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Crosshair className="w-2.5 h-2.5" />
                      D{den.id}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Goal Amount */}
            <label className="flex items-center justify-between gap-2">
              <span className="text-[11px] text-zinc-400">Goal / Food Score Target</span>
              <input
                type="number"
                min={0}
                max={999}
                value={arenaDraft.goalAmount ?? 0}
                onChange={(e) =>
                  setArenaDraft({
                    ...arenaDraft,
                    goalAmount: Number(e.target.value) || null,
                  })
                }
                className="w-20 h-6 px-2 rounded bg-[#141518] border border-zinc-700 font-mono text-zinc-100"
              />
            </label>

            {/* Creature Spawn Rows */}
            <div className="space-y-1.5">
              {arenaDraft.creatures.map((sp) => (
                <div
                  key={sp.id}
                  className="p-2 rounded bg-[#18191c] border border-zinc-800 space-y-1.5"
                >
                  <div className="flex items-center gap-1">
                    <select
                      value={sp.creature}
                      onChange={(e) => updateCreatureSpawn(sp.id, { creature: e.target.value })}
                      className="flex-1 h-6 px-1.5 rounded bg-[#272a30] border border-zinc-700 text-[11px] text-zinc-100"
                    >
                      {ARENA_CREATURE_GROUPS.map((grp) => (
                        <optgroup key={grp.category} label={grp.category}>
                          {grp.creatures.map((cr) => (
                            <option key={cr} value={cr}>
                              {cr}
                            </option>
                          ))}
                        </optgroup>
                      ))}
                    </select>
                    <button
                      type="button"
                      onClick={() => removeCreatureSpawn(sp.id)}
                      className="p-1 rounded hover:bg-red-500/20 text-zinc-500 hover:text-red-300 cursor-pointer"
                      title="Remove spawn"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </div>

                  <div className="grid grid-cols-3 gap-1">
                    <label className="block">
                      <span className="block text-[9px] text-zinc-500">Dens / -1</span>
                      <input
                        type="text"
                        value={sp.dens}
                        onChange={(e) => updateCreatureSpawn(sp.id, { dens: e.target.value })}
                        placeholder="0,1"
                        className="w-full h-6 px-1.5 rounded bg-[#272a30] border border-zinc-700 font-mono text-[10px] text-zinc-100"
                      />
                    </label>
                    <label className="block">
                      <span className="block text-[9px] text-zinc-500">Count</span>
                      <input
                        type="text"
                        value={sp.amount}
                        onChange={(e) => updateCreatureSpawn(sp.id, { amount: e.target.value })}
                        placeholder="1-2"
                        className="w-full h-6 px-1.5 rounded bg-[#272a30] border border-zinc-700 font-mono text-[10px] text-zinc-100"
                      />
                    </label>
                    <label className="block">
                      <span className="block text-[9px] text-zinc-500">Chance</span>
                      <input
                        type="number"
                        min={0}
                        max={1}
                        step={0.1}
                        value={sp.chance}
                        onChange={(e) =>
                          updateCreatureSpawn(sp.id, {
                            chance: Math.max(0, Math.min(1, Number(e.target.value) || 0)),
                          })
                        }
                        className="w-full h-6 px-1.5 rounded bg-[#272a30] border border-zinc-700 font-mono text-[10px] text-zinc-100"
                      />
                    </label>
                  </div>
                </div>
              ))}
            </div>

            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                onClick={addCreatureSpawn}
                className="h-7 rounded bg-[#272a30] hover:bg-[#32363f] border border-zinc-700 text-[11px] text-zinc-200 inline-flex items-center justify-center gap-1 cursor-pointer"
              >
                <Plus className="w-3 h-3" />
                Add Spawn
              </button>
              <button
                type="button"
                onClick={() => void saveSettings({ arena: arenaDraft })}
                className="h-7 rounded bg-rose-500/20 hover:bg-rose-500/30 border border-rose-500/50 text-[11px] font-semibold text-rose-200 inline-flex items-center justify-center gap-1 cursor-pointer"
              >
                <Save className="w-3 h-3" />
                Save _arena.txt
              </button>
            </div>
          </div>
        )}
      </div>

      {/* 4. ROOM ENVIRONMENT, WATER & SUNLIGHT */}
      <div>
        <SectionHeader
          title="Environment, Water & Light"
          icon={Sun}
          accent="text-amber-400"
          open={openSections.env}
          onToggle={() => toggleSection('env')}
        />
        {openSections.env && (
          <div className="p-2.5 space-y-2.5">
            <div className="grid grid-cols-2 gap-2">
              <label className="block">
                <span className="block text-[10px] text-zinc-400 mb-0.5">Default Material</span>
                <select
                  value={room.defaultMaterial}
                  onChange={(e) =>
                    void applyPatch(
                      [{ op: 'set_properties', defaultMaterial: e.target.value }],
                      'Set Default Material'
                    )
                  }
                  className="w-full h-7 px-1.5 rounded bg-[#141518] border border-zinc-700 text-zinc-100 text-[11px]"
                >
                  {materialNames.map((m) => (
                    <option key={m} value={m}>
                      {m}
                    </option>
                  ))}
                </select>
              </label>
              <label className="block">
                <span className="block text-[10px] text-zinc-400 mb-0.5">Tile Seed</span>
                <input
                  type="number"
                  value={room.tileSeed}
                  onChange={(e) =>
                    void applyPatch(
                      [{ op: 'set_properties', tileSeed: Number(e.target.value) || 0 }],
                      'Update Tile Seed'
                    )
                  }
                  className="w-full h-7 px-2 rounded bg-[#141518] border border-zinc-700 font-mono text-zinc-100"
                />
              </label>
            </div>

            <div className="flex items-center justify-between gap-2">
              <label className="flex items-center gap-1.5 text-[11px] text-zinc-300">
                <span className="text-zinc-400">Border</span>
                <select
                  value={room.borderType}
                  onChange={(e) =>
                    void applyPatch(
                      [
                        {
                          op: 'set_properties',
                          borderType: e.target.value as 'solid' | 'passable',
                        },
                      ],
                      'Set Border Type'
                    )
                  }
                  className="h-6 px-1.5 rounded bg-[#141518] border border-zinc-700 text-zinc-100"
                >
                  <option value="solid">solid</option>
                  <option value="passable">passable</option>
                </select>
              </label>
              <button
                type="button"
                onClick={() => setResizeModalOpen(true)}
                className="h-6 px-2 rounded bg-[#272a30] hover:bg-[#32363f] border border-zinc-700 text-[11px] text-amber-300 inline-flex items-center gap-1 cursor-pointer"
              >
                <Maximize className="w-3 h-3" />
                Resize {room.width}×{room.height}
              </button>
            </div>

            {/* Water */}
            <div className="p-2 rounded bg-[#18191c] border border-zinc-800 space-y-1.5">
              <div className="flex items-center justify-between">
                <label className="flex items-center gap-1.5 cursor-pointer text-zinc-200 font-medium">
                  <input
                    type="checkbox"
                    checked={room.water.hasWater}
                    onChange={(e) =>
                      void applyPatch(
                        [{ op: 'set_water', hasWater: e.target.checked }],
                        'Toggle Water'
                      )
                    }
                    className="accent-cyan-400"
                  />
                  <Droplets className="w-3.5 h-3.5 text-cyan-400" />
                  Water Pool
                </label>
                {room.water.hasWater && (
                  <label className="flex items-center gap-1 text-[10px] text-zinc-400 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={room.water.isWaterInFront}
                      onChange={(e) =>
                        void applyPatch(
                          [{ op: 'set_water', isWaterInFront: e.target.checked }],
                          'Toggle Water Front'
                        )
                      }
                      className="accent-cyan-400"
                    />
                    In Front
                  </label>
                )}
              </div>
              {room.water.hasWater && (
                <div className="flex items-center gap-2">
                  <input
                    type="range"
                    min={0}
                    max={Math.max(10, room.height - 4)}
                    value={room.water.waterLevel}
                    onChange={(e) =>
                      void applyPatch(
                        [{ op: 'set_water', hasWater: true, waterLevel: Number(e.target.value) }],
                        `Water Level ${e.target.value}`
                      )
                    }
                    className="studio-slider flex-1"
                  />
                  <span className="font-mono text-cyan-300 w-9 text-right">
                    {room.water.waterLevel}t
                  </span>
                </div>
              )}
            </div>

            {/* Sunlight */}
            <div className="p-2 rounded bg-[#18191c] border border-zinc-800 space-y-1.5">
              <label className="flex items-center gap-1.5 cursor-pointer text-zinc-200 font-medium">
                <input
                  type="checkbox"
                  checked={room.light.hasSunlight}
                  onChange={(e) =>
                    void applyPatch(
                      [{ op: 'set_light', hasSunlight: e.target.checked }],
                      'Toggle Sunlight'
                    )
                  }
                  className="accent-amber-400"
                />
                <Sun className="w-3.5 h-3.5 text-amber-400" />
                Sunlight Cast ({room.light.stats ? `${Math.round(room.light.stats.sunlitPercent)}% lit` : '—'})
              </label>
              <div className="grid grid-cols-2 gap-2">
                <label className="block">
                  <span className="block text-[10px] text-zinc-400">Sun Angle°</span>
                  <input
                    type="number"
                    value={Math.round(room.light.angleDeg)}
                    onChange={(e) =>
                      void applyPatch(
                        [{ op: 'set_light', lightAngle: Number(e.target.value) || 0 }],
                        'Update Sun Angle'
                      )
                    }
                    className="w-full h-6 px-1.5 rounded bg-[#272a30] border border-zinc-700 font-mono text-[11px] text-zinc-100"
                  />
                </label>
                <label className="block">
                  <span className="block text-[10px] text-zinc-400">Cast Distance</span>
                  <input
                    type="number"
                    min={1}
                    max={30}
                    value={Math.round(room.light.distance)}
                    onChange={(e) =>
                      void applyPatch(
                        [{ op: 'set_light', lightDistance: Number(e.target.value) || 6 }],
                        'Update Sun Distance'
                      )
                    }
                    className="w-full h-6 px-1.5 rounded bg-[#272a30] border border-zinc-700 font-mono text-[11px] text-zinc-100"
                  />
                </label>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* 5. ARENA _SETTINGS.TXT GLOBALS */}
      {settingsDraft && (
        <div>
          <SectionHeader
            title="Arena _settings.txt Globals"
            icon={Sliders}
            accent="text-cyan-400"
            badge={`Pal ${settingsDraft.palette}`}
            open={openSections.settings}
            onToggle={() => toggleSection('settings')}
          />
          {openSections.settings && (
            <div className="p-2.5 space-y-2">
              <label className="block">
                <span className="block text-[10px] text-zinc-400 mb-0.5">DangerType</span>
                <select
                  value={settingsDraft.dangerType}
                  onChange={(e) =>
                    setSettingsDraft({ ...settingsDraft, dangerType: e.target.value })
                  }
                  className="w-full h-7 px-2 rounded bg-[#141518] border border-zinc-700 text-zinc-100"
                >
                  {ARENA_DANGER_TYPES.map((dt) => (
                    <option key={dt} value={dt}>
                      {dt}
                    </option>
                  ))}
                </select>
              </label>

              {(
                [
                  ['RainIntensity', 'rainIntensity'],
                  ['Grime', 'grime'],
                  ['CeilingDrips', 'ceilingDrips'],
                  ['Clouds', 'clouds'],
                  ['RandomItemDensity', 'randomItemDensity'],
                  ['RandomItemSpearChance', 'randomItemSpearChance'],
                ] as const
              ).map(([label, key]) => {
                const val = settingsDraft[key] ?? 0;
                return (
                  <label key={key} className="block">
                    <div className="flex justify-between text-[10px] text-zinc-400 mb-0.5">
                      <span>{label}</span>
                      <span className="font-mono text-zinc-200">{val.toFixed(2)}</span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={1}
                      step={0.05}
                      value={val}
                      onChange={(e) =>
                        setSettingsDraft({
                          ...settingsDraft,
                          [key]: Number(e.target.value),
                        })
                      }
                      className="studio-slider w-full"
                    />
                  </label>
                );
              })}

              <button
                type="button"
                onClick={() => void saveSettings({ settings: settingsDraft })}
                className="w-full h-7 rounded bg-cyan-500/20 hover:bg-cyan-500/30 border border-cyan-500/50 text-cyan-200 font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Save className="w-3.5 h-3.5" />
                Save _settings.txt
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
