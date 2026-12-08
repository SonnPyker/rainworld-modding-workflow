import { useState } from 'react';
import {
  Activity,
  ChevronDown,
  ChevronRight,
  Compass,
  Flame,
  Layers,
  Package,
  Plus,
  Shield,
  Sliders,
  Sparkles,
  Tag,
  X,
} from 'lucide-react';
import {
  COMMUNITY_IDS,
  CONNECTION_MOVEMENT_META,
  CWT_ABILITY_PRESETS,
  GRABABILITY_VALUES,
  ITEM_CATEGORIES,
  MOD_TIER_META,
  MOVEMENT_RESISTANCE_PRESETS,
  PATH_COST_LEGALITIES,
  RELATIONSHIP_META,
  RELATIONSHIP_TYPES,
  ROOM_CAMERA_SPRITE_LAYERS,
  SHELTER_DANGER_VALUES,
  TILE_MOVEMENT_META,
  VANILLA_FALLBACK_ICONS,
  VANILLA_REGION_CODES,
  WATER_RELATIONSHIP_VALUES,
} from '@shared/constants';
import { DEFAULT_CREATURE_COMBAT, sanitizeCSharpIdentifier, sanitizeModId } from '@shared/schema';
import type {
  AttackResistBreakdown,
  CommunityId,
  ConnectionMovementKey,
  CreatureCombatConfig,
  CreatureModTier,
  CwtAbilityPreset,
  FisobItemCategory,
  GrababilityType,
  MovementCost,
  MovementResistancesConfig,
  PathCostLegality,
  RelationshipType,
  RoomCameraSpriteLayer,
  ShelterDanger,
  TileMovementKey,
  WaterRelationshipType,
} from '@shared/types';
import { useStudioStore } from '../../store/useStudioStore';
import {
  CreatureSelect,
  EmptyProjectState,
  SectionCard,
  SliderField,
  ToggleRow,
  TypedFieldsTable,
} from './EditorPrimitives';

const BURROWER_MOVEMENT_PRESET: MovementResistancesConfig = {
  tiles: {
    Floor: { resistance: 1.2, legality: 'Allowed' },
    Wall: { resistance: 2.0, legality: 'Allowed' },
    Ceiling: { resistance: 2.5, legality: 'Allowed' },
    Climb: { resistance: 3.0, legality: 'Allowed' },
    Corridor: { resistance: 1.0, legality: 'Allowed' },
    Air: { resistance: 0, legality: 'Unallowed' },
    Solid: { resistance: 1.8, legality: 'Allowed' },
    OffScreen: { resistance: 1.0, legality: 'Allowed' },
  },
  connections: {
    Standard: { resistance: 1.0, legality: 'Allowed' },
    Slope: { resistance: 1.1, legality: 'Allowed' },
    CeilingSlope: { resistance: 1.8, legality: 'Allowed' },
    DropToFloor: { resistance: 2.0, legality: 'Allowed' },
    DropToClimb: { resistance: 3.0, legality: 'Allowed' },
    DropToWater: { resistance: 4.0, legality: 'Unwanted' },
    ReachOverGap: { resistance: 3.0, legality: 'Allowed' },
    ReachUp: { resistance: 2.0, legality: 'Allowed' },
    DoubleReachUp: { resistance: 0, legality: 'Unallowed' },
    ReachDown: { resistance: 1.5, legality: 'Allowed' },
    OpenDiagonal: { resistance: 2.5, legality: 'Allowed' },
    ShortCut: { resistance: 1.5, legality: 'Allowed' },
    BetweenRooms: { resistance: 1.5, legality: 'Allowed' },
    SkyHighway: { resistance: 0, legality: 'Unallowed' },
    SideHighway: { resistance: 4.0, legality: 'Allowed' },
  },
};

const LEGALITY_BADGE_STYLES: Record<PathCostLegality, string> = {
  Allowed: 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300',
  Unwanted: 'border-amber-500/40 bg-amber-500/15 text-amber-300',
  Unallowed: 'border-rose-500/40 bg-rose-500/15 text-rose-300',
  IllegalConnection: 'border-red-500/40 bg-red-500/15 text-red-300',
  IllegalTile: 'border-zinc-600/60 bg-zinc-800/80 text-zinc-400',
};

const DAMAGE_TYPES: (keyof AttackResistBreakdown)[] = [
  'blunt',
  'stab',
  'bite',
  'water',
  'explosion',
  'electric',
];

export function StatsEditor() {
  const activeProject = useStudioStore((s) => s.activeProject);
  const mutateProject = useStudioStore((s) => s.mutateProject);

  const [aliasDraft, setAliasDraft] = useState('');
  const [showBreakdown, setShowBreakdown] = useState(false);
  const [movementTab, setMovementTab] = useState<'tiles' | 'connections'>('tiles');

  if (!activeProject) {
    return <EmptyProjectState />;
  }

  const tierMeta = MOD_TIER_META[activeProject.tier];
  const { cwtVariant, fisobsCreature, fisobsItem } = activeProject;

  const setTier = (tier: CreatureModTier) => {
    mutateProject((draft) => {
      draft.tier = tier;
      return draft;
    });
  };

  const applyMovementPreset = (resistances: MovementResistancesConfig) => {
    mutateProject((draft) => {
      draft.fisobsCreature.movementResistances = structuredClone(resistances);
      return draft;
    });
  };

  const updateTileCost = (key: TileMovementKey, patch: Partial<MovementCost>) => {
    mutateProject((draft) => {
      draft.fisobsCreature.movementResistances.tiles[key] = {
        ...draft.fisobsCreature.movementResistances.tiles[key],
        ...patch,
      };
      return draft;
    });
  };

  const updateConnectionCost = (key: ConnectionMovementKey, patch: Partial<MovementCost>) => {
    mutateProject((draft) => {
      draft.fisobsCreature.movementResistances.connections[key] = {
        ...draft.fisobsCreature.movementResistances.connections[key],
        ...patch,
      };
      return draft;
    });
  };

  const addWorldAlias = () => {
    const clean = aliasDraft.trim().toLowerCase().replace(/[^a-z0-9_-]/g, '');
    if (!clean) return;
    if (fisobsCreature.worldFileAliases.includes(clean)) {
      setAliasDraft('');
      return;
    }
    mutateProject((draft) => {
      draft.fisobsCreature.worldFileAliases.push(clean);
      return draft;
    });
    setAliasDraft('');
  };

  return (
    <div className="h-full overflow-y-auto px-5 py-4 space-y-4">
      {/* Header + Mod Identity Bar */}
      <SectionCard
        title="Mod Identity & Architecture Tier"
        subtitle="Configure Remix modinfo.json metadata, C# namespace, and active Rain World v1.11.8 implementation tier."
        icon={<Layers className="h-4 w-4" />}
        badge={
          <span
            className="rounded-full border px-2 py-0.5 text-[10px] font-semibold"
            style={{
              borderColor: `${tierMeta.accentHex}55`,
              backgroundColor: `${tierMeta.accentHex}1c`,
              color: tierMeta.accentHex,
            }}
          >
            {tierMeta.shortLabel} · {tierMeta.badge}
          </span>
        }
      >
        <div className="space-y-3.5">
          {/* Tier Selector Pills */}
          <div className="grid grid-cols-1 gap-2 md:grid-cols-3">
            {(['cwt-variant', 'fisobs-creature', 'fisobs-item'] as CreatureModTier[]).map((t) => {
              const meta = MOD_TIER_META[t];
              const active = activeProject.tier === t;
              return (
                <button
                  key={t}
                  type="button"
                  onClick={() => setTier(t)}
                  className={`rounded-md border px-3 py-2 text-left transition-all ${
                    active
                      ? 'border-cyan-400/70 bg-[#272a30] shadow-sm'
                      : 'border-[#2e3138] bg-[#18191c]/70 hover:border-zinc-600'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[12px] font-semibold text-zinc-100">
                      {meta.shortLabel}
                    </span>
                    <span
                      className="rounded px-1.5 py-0.5 text-[10px] font-medium"
                      style={{
                        backgroundColor: `${meta.accentHex}22`,
                        color: meta.accentHex,
                      }}
                    >
                      {meta.badge}
                    </span>
                  </div>
                  <p className="mt-1 text-[11px] text-zinc-400 line-clamp-2 leading-snug">
                    {meta.description}
                  </p>
                </button>
              );
            })}
          </div>

          {/* Project Metadata Grid */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
            <label className="space-y-1">
              <span className="text-[11px] font-medium text-zinc-400">Display Name</span>
              <input
                type="text"
                value={activeProject.name}
                onChange={(e) =>
                  mutateProject((d) => {
                    d.name = e.target.value;
                    return d;
                  })
                }
                className="w-full rounded-md border border-[#2e3138] bg-[#18191c] px-2.5 py-1.5 text-[12px] text-zinc-100 focus:border-cyan-500/70 focus:outline-none"
              />
            </label>
            <label className="space-y-1">
              <span className="text-[11px] font-medium text-zinc-400">Remix Mod ID</span>
              <input
                type="text"
                value={activeProject.modId}
                onChange={(e) =>
                  mutateProject((d) => {
                    d.modId = e.target.value.toLowerCase().replace(/[^a-z0-9._-]/g, '');
                    return d;
                  })
                }
                onBlur={() =>
                  mutateProject((d) => {
                    d.modId = sanitizeModId(d.modId, 'studio.custom_mod');
                    return d;
                  })
                }
                className="w-full rounded-md border border-[#2e3138] bg-[#18191c] px-2.5 py-1.5 font-mono text-[12px] text-cyan-200 focus:border-cyan-500/70 focus:outline-none"
              />
            </label>
            <label className="space-y-1">
              <span className="text-[11px] font-medium text-zinc-400">C# Namespace</span>
              <input
                type="text"
                value={activeProject.namespace}
                onChange={(e) =>
                  mutateProject((d) => {
                    d.namespace = e.target.value.replace(/[^A-Za-z0-9_]/g, '');
                    return d;
                  })
                }
                onBlur={() =>
                  mutateProject((d) => {
                    d.namespace = sanitizeCSharpIdentifier(d.namespace, 'CustomCreatureMod');
                    return d;
                  })
                }
                className="w-full rounded-md border border-[#2e3138] bg-[#18191c] px-2.5 py-1.5 font-mono text-[12px] text-amber-200 focus:border-cyan-500/70 focus:outline-none"
              />
            </label>
            <label className="space-y-1">
              <span className="text-[11px] font-medium text-zinc-400">Author</span>
              <input
                type="text"
                value={activeProject.author}
                onChange={(e) =>
                  mutateProject((d) => {
                    d.author = e.target.value;
                    return d;
                  })
                }
                className="w-full rounded-md border border-[#2e3138] bg-[#18191c] px-2.5 py-1.5 text-[12px] text-zinc-100 focus:border-cyan-500/70 focus:outline-none"
              />
            </label>
            <label className="space-y-1">
              <span className="text-[11px] font-medium text-zinc-400">Version (SemVer)</span>
              <input
                type="text"
                value={activeProject.version}
                onChange={(e) =>
                  mutateProject((d) => {
                    d.version = e.target.value;
                    return d;
                  })
                }
                className="w-full rounded-md border border-[#2e3138] bg-[#18191c] px-2.5 py-1.5 font-mono text-[12px] text-zinc-100 focus:border-cyan-500/70 focus:outline-none"
              />
            </label>
          </div>
        </div>
      </SectionCard>

      {/* ==================================================================== */}
      {/* TIER 1: CWT VARIANT STUDIO                                           */}
      {/* ==================================================================== */}
      {activeProject.tier === 'cwt-variant' && (
        <>
          <SectionCard
            title="CWT Variant Core Configuration"
            subtitle="Hooks an existing Rain World creature via GC-safe ConditionalWeakTable<AbstractCreature, Data> with zero Fisobs dependency."
            icon={<Sparkles className="h-4 w-4 text-amber-400" />}
            badge={
              <span className="rounded bg-amber-500/15 px-2 py-0.5 font-mono text-[10px] text-amber-300 border border-amber-500/30">
                {`{${cwtVariant.spawnTag || 'Variant'}:1}`}
              </span>
            }
          >
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
              <div className="space-y-3">
                <div className="space-y-1">
                  <span className="text-[11px] font-medium text-zinc-400">
                    Base Creature (Vanilla / Downpour / Watcher)
                  </span>
                  <CreatureSelect
                    value={cwtVariant.baseCreatureType}
                    onChange={(val) =>
                      mutateProject((d) => {
                        d.cwtVariant.baseCreatureType = val;
                        return d;
                      })
                    }
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <label className="space-y-1">
                    <span className="text-[11px] font-medium text-zinc-400">Variant Class ID</span>
                    <input
                      type="text"
                      value={cwtVariant.variantName}
                      onChange={(e) =>
                        mutateProject((d) => {
                          d.cwtVariant.variantName = e.target.value.replace(/[^A-Za-z0-9_]/g, '');
                          return d;
                        })
                      }
                      className="w-full rounded-md border border-[#2e3138] bg-[#18191c] px-2.5 py-1.5 font-mono text-[12px] text-zinc-100 focus:border-amber-500/70 focus:outline-none"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="text-[11px] font-medium text-zinc-400">
                      Spawn Tag Key ({`{Tag:1}`})
                    </span>
                    <input
                      type="text"
                      value={cwtVariant.spawnTag}
                      onChange={(e) =>
                        mutateProject((d) => {
                          d.cwtVariant.spawnTag = e.target.value.replace(/[^A-Za-z0-9_]/g, '');
                          return d;
                        })
                      }
                      className="w-full rounded-md border border-[#2e3138] bg-[#18191c] px-2.5 py-1.5 font-mono text-[12px] text-amber-200 focus:border-amber-500/70 focus:outline-none"
                    />
                  </label>
                </div>

                <label className="block space-y-1">
                  <span className="text-[11px] font-medium text-zinc-400">
                    Natural Spawn Target Region
                  </span>
                  <select
                    value={cwtVariant.targetRegion}
                    onChange={(e) =>
                      mutateProject((d) => {
                        d.cwtVariant.targetRegion = e.target.value;
                        return d;
                      })
                    }
                    className="w-full rounded-md border border-[#2e3138] bg-[#18191c] px-2.5 py-1.5 text-[12px] text-zinc-100 focus:border-amber-500/70 focus:outline-none"
                  >
                    {VANILLA_REGION_CODES.map((r) => (
                      <option key={r.code || 'any'} value={r.code}>
                        {r.label}
                      </option>
                    ))}
                  </select>
                </label>

                <SliderField
                  label="Natural Spawn Chance"
                  value={Math.round(cwtVariant.spawnChance * 100)}
                  min={0}
                  max={100}
                  step={1}
                  unit="%"
                  accent="amber"
                  displayValue={`${Math.round(cwtVariant.spawnChance * 1000)}‰`}
                  hint="Deterministic roll from EntityID.RandomSeed (zero world_XX.txt conflicts)."
                  onChange={(pct) =>
                    mutateProject((d) => {
                      d.cwtVariant.spawnChance = Number((pct / 100).toFixed(3));
                      return d;
                    })
                  }
                />
              </div>

              <div className="space-y-3 rounded-md border border-[#2e3138] bg-[#18191c]/60 p-3.5">
                <h4 className="text-[12px] font-semibold text-zinc-200">
                  Stat & Physics Multipliers
                </h4>
                <SliderField
                  label="Body Size Scale"
                  value={cwtVariant.sizeScale}
                  min={0.4}
                  max={2.5}
                  step={0.05}
                  unit="x"
                  accent="amber"
                  hint="Scales bodyChunk radii & visual sprites safely after orig()."
                  onChange={(val) =>
                    mutateProject((d) => {
                      d.cwtVariant.sizeScale = val;
                      return d;
                    })
                  }
                />
                <SliderField
                  label="Speed Multiplier"
                  value={cwtVariant.speedMultiplier}
                  min={0.4}
                  max={2.5}
                  step={0.05}
                  unit="x"
                  accent="amber"
                  onChange={(val) =>
                    mutateProject((d) => {
                      d.cwtVariant.speedMultiplier = val;
                      return d;
                    })
                  }
                />
                <SliderField
                  label="Health / Resistance Multiplier"
                  value={cwtVariant.healthMultiplier}
                  min={0.3}
                  max={5.0}
                  step={0.1}
                  unit="x"
                  accent="amber"
                  onChange={(val) =>
                    mutateProject((d) => {
                      d.cwtVariant.healthMultiplier = val;
                      return d;
                    })
                  }
                />
              </div>
            </div>
          </SectionCard>

          <SectionCard
            title="Hook Preset Flags & Custom Sprite Overlay"
            subtitle="Choose which On.* / manual MonoMod.RuntimeDetour.Hook handlers and Futile single-PNG overlays are generated."
            icon={<Sliders className="h-4 w-4 text-amber-400" />}
          >
            <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2">
              <ToggleRow
                label="Apply Body Size Scale Hook"
                description="Modifies bodyChunks radii & sprite scale dynamically on realize."
                checked={cwtVariant.hookPresetFlags.sizeScale}
                accent="amber"
                onChange={(checked) =>
                  mutateProject((d) => {
                    d.cwtVariant.hookPresetFlags.sizeScale = checked;
                    return d;
                  })
                }
              />
              <ToggleRow
                label="Apply Speed Multiplier Hook"
                description="Boosts locomotion impulses and movement speed for tagged variants."
                checked={cwtVariant.hookPresetFlags.speedMultiplier}
                accent="amber"
                onChange={(checked) =>
                  mutateProject((d) => {
                    d.cwtVariant.hookPresetFlags.speedMultiplier = checked;
                    return d;
                  })
                }
              />
              <ToggleRow
                label="Custom Color / Palette Override"
                description="Tints body & accent sprites using Anatomy palette blended with room blackColor."
                checked={cwtVariant.hookPresetFlags.customColor}
                accent="amber"
                onChange={(checked) =>
                  mutateProject((d) => {
                    d.cwtVariant.hookPresetFlags.customColor = checked;
                    return d;
                  })
                }
              />
              <ToggleRow
                label="Glowing Eyes / Bioluminescence"
                description="Adds high-contrast eyeColor / effectColor tinting unaffected by dark shadows."
                checked={cwtVariant.hookPresetFlags.glowingEyes}
                accent="amber"
                onChange={(checked) =>
                  mutateProject((d) => {
                    d.cwtVariant.hookPresetFlags.glowingEyes = checked;
                    return d;
                  })
                }
              />
              <ToggleRow
                label="Extra Health / Damage Mitigation"
                description="Scales HealthState durability and mitigates incoming violence."
                checked={cwtVariant.hookPresetFlags.extraHealth}
                accent="amber"
                onChange={(checked) =>
                  mutateProject((d) => {
                    d.cwtVariant.hookPresetFlags.extraHealth = checked;
                    return d;
                  })
                }
              />
              <ToggleRow
                label="Custom Active Ability Hook"
                description="Triggers cooldown-gated AI behavior (lunge, cloak, discharge, call, regen)."
                checked={cwtVariant.hookPresetFlags.customAbility}
                accent="amber"
                onChange={(checked) =>
                  mutateProject((d) => {
                    d.cwtVariant.hookPresetFlags.customAbility = checked;
                    return d;
                  })
                }
              />
              <ToggleRow
                label="Manual MonoMod Property Hook"
                description="Generates safe MonoMod.RuntimeDetour.Hook for C# getters (e.g. VisibilityBonus) skipped by HookGen."
                checked={cwtVariant.enablePropertyHook}
                accent="cyan"
                badge={
                  <span className="rounded bg-cyan-500/15 px-1.5 py-0.5 text-[10px] text-cyan-300">
                    v1.11.8 Safe
                  </span>
                }
                onChange={(checked) =>
                  mutateProject((d) => {
                    d.cwtVariant.enablePropertyHook = checked;
                    return d;
                  })
                }
              />
              <ToggleRow
                label="Watcher Ripple Layer Isolation"
                description="Checks ModManager.Watcher && IsSameRippleLayer(...) before targeting entities."
                checked={cwtVariant.watcherRippleCompat}
                accent="violet"
                badge={
                  <span className="rounded bg-violet-500/15 px-1.5 py-0.5 text-[10px] text-violet-300">
                    Watcher DLC
                  </span>
                }
                onChange={(checked) =>
                  mutateProject((d) => {
                    d.cwtVariant.watcherRippleCompat = checked;
                    return d;
                  })
                }
              />
            </div>

            {cwtVariant.hookPresetFlags.customAbility && (
              <div className="mt-3 grid grid-cols-1 gap-3 rounded-md border border-amber-500/25 bg-amber-500/5 p-3 md:grid-cols-2">
                <label className="space-y-1">
                  <span className="text-[11px] font-medium text-amber-200">Ability Preset</span>
                  <select
                    value={cwtVariant.customAbilityPreset}
                    onChange={(e) =>
                      mutateProject((d) => {
                        d.cwtVariant.customAbilityPreset = e.target.value as CwtAbilityPreset;
                        return d;
                      })
                    }
                    className="w-full rounded-md border border-[#2e3138] bg-[#18191c] px-2.5 py-1.5 text-[12px] text-zinc-100 focus:border-amber-500/70 focus:outline-none"
                  >
                    {CWT_ABILITY_PRESETS.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.label} — {p.description}
                      </option>
                    ))}
                  </select>
                </label>
                <SliderField
                  label="Ability Cooldown"
                  value={cwtVariant.customAbilityCooldownTicks}
                  min={40}
                  max={1200}
                  step={20}
                  unit="ticks"
                  accent="amber"
                  displayValue={`${(cwtVariant.customAbilityCooldownTicks / 40).toFixed(1)}s`}
                  onChange={(val) =>
                    mutateProject((d) => {
                      d.cwtVariant.customAbilityCooldownTicks = val;
                      return d;
                    })
                  }
                />
              </div>
            )}

            {/* Single-PNG Sprite Overlay (Kiwi's Creatures pattern) */}
            <div className="mt-3.5 rounded-md border border-[#2e3138] bg-[#18191c]/70 p-3 space-y-3">
              <ToggleRow
                label="Single-PNG Custom Sprite Overlay (Futile.atlasManager.LoadImage)"
                description="Appends extra FSprite elements via Array.Resize without hardcoding sLeaser.sprites.Length."
                checked={cwtVariant.singlePngSprite.enabled}
                accent="cyan"
                onChange={(checked) =>
                  mutateProject((d) => {
                    d.cwtVariant.singlePngSprite.enabled = checked;
                    return d;
                  })
                }
              />
              {cwtVariant.singlePngSprite.enabled && (
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
                  <label className="space-y-1 lg:col-span-2">
                    <span className="text-[11px] text-zinc-400">Atlas PNG Path (no .png)</span>
                    <input
                      type="text"
                      value={cwtVariant.singlePngSprite.atlasPath}
                      onChange={(e) =>
                        mutateProject((d) => {
                          d.cwtVariant.singlePngSprite.atlasPath = e.target.value;
                          return d;
                        })
                      }
                      className="w-full rounded border border-[#2e3138] bg-[#1f2126] px-2 py-1 font-mono text-[12px] text-cyan-200 focus:border-cyan-500/70 focus:outline-none"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="text-[11px] text-zinc-400">Attach Target</span>
                    <select
                      value={cwtVariant.singlePngSprite.attachTarget}
                      onChange={(e) =>
                        mutateProject((d) => {
                          d.cwtVariant.singlePngSprite.attachTarget = e.target.value as
                            | 'head'
                            | 'spine'
                            | 'tail'
                            | 'body';
                          return d;
                        })
                      }
                      className="w-full rounded border border-[#2e3138] bg-[#1f2126] px-2 py-1 text-[12px] text-zinc-100"
                    >
                      <option value="head">Head</option>
                      <option value="spine">Spine</option>
                      <option value="tail">Tail</option>
                      <option value="body">Body Core</option>
                    </select>
                  </label>
                  <label className="space-y-1">
                    <span className="text-[11px] text-zinc-400">Sprite Layer (15 v1.11.8)</span>
                    <select
                      value={cwtVariant.singlePngSprite.containerLayer}
                      onChange={(e) =>
                        mutateProject((d) => {
                          d.cwtVariant.singlePngSprite.containerLayer = e.target
                            .value as RoomCameraSpriteLayer;
                          return d;
                        })
                      }
                      className="w-full rounded border border-[#2e3138] bg-[#1f2126] px-2 py-1 text-[12px] text-zinc-100"
                    >
                      {ROOM_CAMERA_SPRITE_LAYERS.map((layer) => (
                        <option key={layer} value={layer}>
                          {layer}
                        </option>
                      ))}
                    </select>
                  </label>
                  <div className="grid grid-cols-2 gap-2">
                    <label className="space-y-1">
                      <span className="text-[11px] text-zinc-400">Count</span>
                      <input
                        type="number"
                        min={1}
                        max={8}
                        value={cwtVariant.singlePngSprite.spriteCount}
                        onChange={(e) =>
                          mutateProject((d) => {
                            d.cwtVariant.singlePngSprite.spriteCount = Math.max(
                              1,
                              Math.min(8, parseInt(e.target.value, 10) || 1),
                            );
                            return d;
                          })
                        }
                        className="w-full rounded border border-[#2e3138] bg-[#1f2126] px-2 py-1 font-mono text-[12px] text-zinc-100"
                      />
                    </label>
                    <label className="space-y-1">
                      <span className="text-[11px] text-zinc-400">Scale</span>
                      <input
                        type="number"
                        min={0.1}
                        max={4}
                        step={0.05}
                        value={cwtVariant.singlePngSprite.scale}
                        onChange={(e) =>
                          mutateProject((d) => {
                            d.cwtVariant.singlePngSprite.scale = Math.max(
                              0.1,
                              Math.min(4, parseFloat(e.target.value) || 0.5),
                            );
                            return d;
                          })
                        }
                        className="w-full rounded border border-[#2e3138] bg-[#1f2126] px-2 py-1 font-mono text-[12px] text-zinc-100"
                      />
                    </label>
                  </div>
                </div>
              )}
            </div>
          </SectionCard>

          <SectionCard
            title="Custom CWT State Properties"
            subtitle="Typed fields emitted inside ConditionalWeakTable<AbstractCreature, VariantData> for per-creature state tracking."
            icon={<Tag className="h-4 w-4 text-amber-400" />}
          >
            <TypedFieldsTable
              fields={cwtVariant.customProperties}
              onChange={(next) =>
                mutateProject((d) => {
                  d.cwtVariant.customProperties = next;
                  return d;
                })
              }
            />
          </SectionCard>
        </>
      )}

      {/* ==================================================================== */}
      {/* TIER 2: FISOBS CRITOB FORMULA & MOVEMENT STUDIO                      */}
      {/* ==================================================================== */}
      {activeProject.tier === 'fisobs-creature' && (
        <>
          <SectionCard
            title="Fisobs Critob Identity & World Registration"
            subtitle="Configures CreatureTemplate.Type ExtEnum, ancestral PreBakedPathing, ShelterDanger, Grabability, and WorldLoader aliases."
            icon={<Shield className="h-4 w-4 text-cyan-400" />}
            badge={
              <span className="rounded bg-cyan-500/15 px-2 py-0.5 font-mono text-[10px] text-cyan-300 border border-cyan-500/30">
                Critob · {fisobsCreature.critobId}
              </span>
            }
          >
            <div className="grid grid-cols-1 gap-3.5 md:grid-cols-2 lg:grid-cols-4">
              <label className="space-y-1">
                <span className="text-[11px] font-medium text-zinc-400">
                  Critob ID (ExtEnum Name)
                </span>
                <input
                  type="text"
                  value={fisobsCreature.critobId}
                  onChange={(e) =>
                    mutateProject((d) => {
                      d.fisobsCreature.critobId = e.target.value.replace(/[^A-Za-z0-9_]/g, '');
                      return d;
                    })
                  }
                  className="w-full rounded-md border border-[#2e3138] bg-[#18191c] px-2.5 py-1.5 font-mono text-[12px] text-cyan-200 focus:border-cyan-500/70 focus:outline-none"
                />
              </label>

              <label className="space-y-1">
                <span className="text-[11px] font-medium text-zinc-400">Creature Name</span>
                <input
                  type="text"
                  value={fisobsCreature.creatureDisplayName}
                  onChange={(e) =>
                    mutateProject((d) => {
                      d.fisobsCreature.creatureDisplayName = e.target.value;
                      return d;
                    })
                  }
                  className="w-full rounded-md border border-[#2e3138] bg-[#18191c] px-2.5 py-1.5 text-[12px] text-zinc-100 focus:border-cyan-500/70 focus:outline-none"
                />
              </label>

              <div className="space-y-1">
                <span className="text-[11px] font-medium text-zinc-400">Ancestor Template</span>
                <CreatureSelect
                  value={fisobsCreature.ancestorTemplate}
                  allowNone
                  onChange={(val) =>
                    mutateProject((d) => {
                      d.fisobsCreature.ancestorTemplate = val;
                      if (d.fisobsCreature.preBakedPathingMode === 'Ancestral' && val !== 'None') {
                        d.fisobsCreature.preBakedPathingAncestor = val;
                      }
                      return d;
                    })
                  }
                />
              </div>

              <label className="space-y-1">
                <span className="text-[11px] font-medium text-zinc-400">PreBaked Pathing</span>
                <select
                  value={fisobsCreature.preBakedPathingMode}
                  onChange={(e) =>
                    mutateProject((d) => {
                      d.fisobsCreature.preBakedPathingMode = e.target.value as
                        | 'Ancestral'
                        | 'Original'
                        | 'None';
                      return d;
                    })
                  }
                  className="w-full rounded-md border border-[#2e3138] bg-[#18191c] px-2.5 py-1.5 text-[12px] text-zinc-100 focus:border-cyan-500/70 focus:outline-none"
                >
                  <option value="Ancestral">Ancestral (Inherit room pathing)</option>
                  <option value="Original">Original (Custom pathing pass)</option>
                  <option value="None">None (No pre-baked pathing)</option>
                </select>
              </label>

              <label className="space-y-1">
                <span className="text-[11px] font-medium text-zinc-400">ShelterDanger</span>
                <select
                  value={fisobsCreature.shelterDanger}
                  onChange={(e) =>
                    mutateProject((d) => {
                      d.fisobsCreature.shelterDanger = e.target.value as ShelterDanger;
                      return d;
                    })
                  }
                  className="w-full rounded-md border border-[#2e3138] bg-[#18191c] px-2.5 py-1.5 text-[12px] text-zinc-100 focus:border-cyan-500/70 focus:outline-none"
                >
                  {SHELTER_DANGER_VALUES.map((v) => (
                    <option key={v} value={v}>
                      {v}
                    </option>
                  ))}
                </select>
              </label>

              <label className="space-y-1">
                <span className="text-[11px] font-medium text-zinc-400">CommunityID</span>
                <select
                  value={fisobsCreature.creatureFormula.communityId}
                  onChange={(e) =>
                    mutateProject((d) => {
                      d.fisobsCreature.creatureFormula.communityId = e.target.value as CommunityId;
                      return d;
                    })
                  }
                  className="w-full rounded-md border border-[#2e3138] bg-[#18191c] px-2.5 py-1.5 text-[12px] text-zinc-100 focus:border-cyan-500/70 focus:outline-none"
                >
                  {COMMUNITY_IDS.map((id) => (
                    <option key={id} value={id}>
                      {id}
                    </option>
                  ))}
                </select>
              </label>

              <label className="space-y-1">
                <span className="text-[11px] font-medium text-zinc-400">Player Grabability</span>
                <select
                  value={fisobsCreature.grabability}
                  onChange={(e) =>
                    mutateProject((d) => {
                      d.fisobsCreature.grabability = e.target.value as GrababilityType;
                      return d;
                    })
                  }
                  className="w-full rounded-md border border-[#2e3138] bg-[#18191c] px-2.5 py-1.5 text-[12px] text-zinc-100 focus:border-cyan-500/70 focus:outline-none"
                >
                  {GRABABILITY_VALUES.map((g) => (
                    <option key={g} value={g}>
                      {g}
                    </option>
                  ))}
                </select>
              </label>

              <label className="space-y-1">
                <span className="text-[11px] font-medium text-zinc-400">Water Relationship</span>
                <select
                  value={fisobsCreature.waterRelationship}
                  onChange={(e) =>
                    mutateProject((d) => {
                      d.fisobsCreature.waterRelationship = e.target.value as WaterRelationshipType;
                      return d;
                    })
                  }
                  className="w-full rounded-md border border-[#2e3138] bg-[#18191c] px-2.5 py-1.5 text-[12px] text-zinc-100 focus:border-cyan-500/70 focus:outline-none"
                >
                  {WATER_RELATIONSHIP_VALUES.map((w) => (
                    <option key={w} value={w}>
                      {w}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            <div className="mt-3.5 grid grid-cols-1 gap-2.5 md:grid-cols-2">
              <ToggleRow
                label="Corpse Is Edible (CorpseIsEdible)"
                description="Allows carnivore Slugcats (Hunter, Artificer, Gourmand) to eat the creature's corpse."
                checked={fisobsCreature.corpseIsEdible}
                onChange={(checked) =>
                  mutateProject((d) => {
                    d.fisobsCreature.corpseIsEdible = checked;
                    return d;
                  })
                }
              />
              <ToggleRow
                label="Grasp Paralyzes Player"
                description="Locks Slugcat movement when grabbed by this creature (like Lizard/Vulture jaws)."
                checked={fisobsCreature.graspParalyzesPlayer}
                onChange={(checked) =>
                  mutateProject((d) => {
                    d.fisobsCreature.graspParalyzesPlayer = checked;
                    return d;
                  })
                }
              />
            </div>

            {/* World File Aliases */}
            <div className="mt-3.5 rounded-md border border-[#2e3138] bg-[#18191c]/70 p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <span className="text-[12px] font-medium text-zinc-200">
                    World File Aliases (<code className="font-mono text-cyan-300">WorldFileAliases()</code>)
                  </span>
                  <p className="text-[11px] text-zinc-400">
                    Case-insensitive names accepted by WorldLoader inside <code>world_XX.txt</code>{' '}
                    CREATURES blocks.
                  </p>
                </div>
                <div className="flex items-center gap-1.5">
                  <input
                    type="text"
                    value={aliasDraft}
                    onChange={(e) => setAliasDraft(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        addWorldAlias();
                      }
                    }}
                    placeholder="Add alias..."
                    className="w-36 rounded border border-[#2e3138] bg-[#1f2126] px-2 py-1 font-mono text-[11px] text-zinc-100 focus:border-cyan-500/70 focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={addWorldAlias}
                    className="inline-flex items-center gap-1 rounded border border-cyan-500/40 bg-cyan-500/15 px-2 py-1 text-[11px] font-medium text-cyan-200 hover:bg-cyan-500/25"
                  >
                    <Plus className="h-3 w-3" /> Add
                  </button>
                </div>
              </div>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {fisobsCreature.worldFileAliases.map((alias) => (
                  <span
                    key={alias}
                    className="inline-flex items-center gap-1 rounded-full border border-[#3a3e48] bg-[#272a30] px-2.5 py-0.5 font-mono text-[11px] text-zinc-200"
                  >
                    {alias}
                    <button
                      type="button"
                      onClick={() =>
                        mutateProject((d) => {
                          d.fisobsCreature.worldFileAliases =
                            d.fisobsCreature.worldFileAliases.filter((a) => a !== alias);
                          return d;
                        })
                      }
                      className="text-zinc-500 hover:text-rose-400"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  </span>
                ))}
              </div>
            </div>
          </SectionCard>

          {/* CreatureFormula Studio */}
          <SectionCard
            title="CreatureFormula & Template Stats"
            subtitle="Combat resistances, sensory radii, roaming cadence, and default relationship emitted in CreateTemplate()."
            icon={<Activity className="h-4 w-4 text-cyan-400" />}
          >
            <div className="grid grid-cols-1 gap-5 md:grid-cols-2 lg:grid-cols-3">
              {/* Combat */}
              <div className="space-y-3 rounded-md border border-[#2e3138] bg-[#18191c]/60 p-3.5">
                <h4 className="text-[11px] font-semibold uppercase tracking-wider text-cyan-300">
                  Combat & Durability
                </h4>
                <SliderField
                  label="Base Damage Resist"
                  value={fisobsCreature.creatureFormula.damageResist}
                  min={0.1}
                  max={20}
                  step={0.1}
                  hint="Higher = takes less health loss per hit."
                  onChange={(v) =>
                    mutateProject((d) => {
                      d.fisobsCreature.creatureFormula.damageResist = v;
                      return d;
                    })
                  }
                />
                <SliderField
                  label="Base Stun Resist"
                  value={fisobsCreature.creatureFormula.stunResist}
                  min={0.1}
                  max={20}
                  step={0.1}
                  onChange={(v) =>
                    mutateProject((d) => {
                      d.fisobsCreature.creatureFormula.stunResist = v;
                      return d;
                    })
                  }
                />
                <SliderField
                  label="Instant Death Damage"
                  value={fisobsCreature.creatureFormula.instantDeathDamage}
                  min={0.2}
                  max={15}
                  step={0.1}
                  hint="Single-hit damage threshold that kills immediately."
                  onChange={(v) =>
                    mutateProject((d) => {
                      d.fisobsCreature.creatureFormula.instantDeathDamage = v;
                      return d;
                    })
                  }
                />
                <SliderField
                  label="Body Size"
                  value={fisobsCreature.creatureFormula.bodySize}
                  min={0.1}
                  max={6}
                  step={0.05}
                  onChange={(v) =>
                    mutateProject((d) => {
                      d.fisobsCreature.creatureFormula.bodySize = v;
                      return d;
                    })
                  }
                />
                <SliderField
                  label="Meat Points"
                  value={fisobsCreature.creatureFormula.meatPoints}
                  min={0}
                  max={20}
                  step={1}
                  unit="pips"
                  onChange={(v) =>
                    mutateProject((d) => {
                      d.fisobsCreature.creatureFormula.meatPoints = Math.round(v);
                      return d;
                    })
                  }
                />
              </div>

              {/* Senses */}
              <div className="space-y-3 rounded-md border border-[#2e3138] bg-[#18191c]/60 p-3.5">
                <h4 className="text-[11px] font-semibold uppercase tracking-wider text-emerald-300">
                  Vision & Senses
                </h4>
                <SliderField
                  label="Visual Radius"
                  value={fisobsCreature.creatureFormula.visualRadius}
                  min={100}
                  max={2400}
                  step={25}
                  unit="px"
                  accent="emerald"
                  displayValue={`${Math.round(fisobsCreature.creatureFormula.visualRadius / 20)} tiles`}
                  onChange={(v) =>
                    mutateProject((d) => {
                      d.fisobsCreature.creatureFormula.visualRadius = v;
                      return d;
                    })
                  }
                />
                <SliderField
                  label="Water Vision"
                  value={fisobsCreature.creatureFormula.waterVision}
                  min={0}
                  max={1}
                  step={0.05}
                  accent="emerald"
                  onChange={(v) =>
                    mutateProject((d) => {
                      d.fisobsCreature.creatureFormula.waterVision = v;
                      return d;
                    })
                  }
                />
                <SliderField
                  label="Through-Surface Vision"
                  value={fisobsCreature.creatureFormula.throughSurfaceVision}
                  min={0}
                  max={1}
                  step={0.05}
                  accent="emerald"
                  onChange={(v) =>
                    mutateProject((d) => {
                      d.fisobsCreature.creatureFormula.throughSurfaceVision = v;
                      return d;
                    })
                  }
                />
                <SliderField
                  label="Tame Difficulty"
                  value={fisobsCreature.creatureFormula.tameDifficulty}
                  min={0}
                  max={10}
                  step={0.1}
                  accent="emerald"
                  hint="Drives generated FriendTracker taming threshold."
                  onChange={(v) =>
                    mutateProject((d) => {
                      d.fisobsCreature.creatureFormula.tameDifficulty = v;
                      return d;
                    })
                  }
                />
                <div className="grid grid-cols-2 gap-2 pt-1">
                  <ToggleRow
                    label="Can Fly"
                    checked={fisobsCreature.creatureFormula.canFly}
                    accent="emerald"
                    onChange={(checked) =>
                      mutateProject((d) => {
                        d.fisobsCreature.creatureFormula.canFly = checked;
                        return d;
                      })
                    }
                  />
                  <ToggleRow
                    label="Has AI"
                    checked={fisobsCreature.creatureFormula.hasAI}
                    accent="emerald"
                    onChange={(checked) =>
                      mutateProject((d) => {
                        d.fisobsCreature.creatureFormula.hasAI = checked;
                        return d;
                      })
                    }
                  />
                </div>
              </div>

              {/* Roaming & Default Relationship */}
              <div className="space-y-3 rounded-md border border-[#2e3138] bg-[#18191c]/60 p-3.5">
                <h4 className="text-[11px] font-semibold uppercase tracking-wider text-amber-300">
                  World Roaming & Default Attitude
                </h4>
                <SliderField
                  label="Off-Screen Speed"
                  value={fisobsCreature.creatureFormula.offScreenSpeed}
                  min={0.05}
                  max={3}
                  step={0.05}
                  accent="amber"
                  onChange={(v) =>
                    mutateProject((d) => {
                      d.fisobsCreature.creatureFormula.offScreenSpeed = v;
                      return d;
                    })
                  }
                />
                <SliderField
                  label="Roam Between Rooms Chance"
                  value={fisobsCreature.creatureFormula.roamBetweenRoomsChance}
                  min={0}
                  max={1}
                  step={0.05}
                  accent="amber"
                  onChange={(v) =>
                    mutateProject((d) => {
                      d.fisobsCreature.creatureFormula.roamBetweenRoomsChance = v;
                      return d;
                    })
                  }
                />
                <SliderField
                  label="Roam In Room Chance"
                  value={fisobsCreature.creatureFormula.roamInRoomChance}
                  min={0}
                  max={1}
                  step={0.05}
                  accent="amber"
                  onChange={(v) =>
                    mutateProject((d) => {
                      d.fisobsCreature.creatureFormula.roamInRoomChance = v;
                      return d;
                    })
                  }
                />

                <div className="rounded border border-[#2e3138] bg-[#1f2126] p-2.5 space-y-2">
                  <span className="text-[11px] font-medium text-zinc-300">
                    Default Relationship
                  </span>
                  <select
                    value={fisobsCreature.creatureFormula.defaultRelationship.type}
                    onChange={(e) =>
                      mutateProject((d) => {
                        d.fisobsCreature.creatureFormula.defaultRelationship.type = e.target
                          .value as RelationshipType;
                        return d;
                      })
                    }
                    className="w-full rounded border border-[#2e3138] bg-[#18191c] px-2 py-1 text-[12px] text-zinc-100"
                  >
                    {RELATIONSHIP_TYPES.map((rt) => (
                      <option key={rt} value={rt}>
                        {RELATIONSHIP_META[rt].label}
                      </option>
                    ))}
                  </select>
                  <SliderField
                    label="Default Intensity"
                    value={fisobsCreature.creatureFormula.defaultRelationship.intensity}
                    min={0}
                    max={1}
                    step={0.05}
                    accent="amber"
                    onChange={(v) =>
                      mutateProject((d) => {
                        d.fisobsCreature.creatureFormula.defaultRelationship.intensity = v;
                        return d;
                      })
                    }
                  />
                </div>
              </div>
            </div>

            {/* Expandable AttackResist Breakdown */}
            <div className="mt-4 rounded-md border border-[#2e3138] bg-[#18191c]/50">
              <button
                type="button"
                onClick={() => setShowBreakdown((v) => !v)}
                className="flex w-full items-center justify-between px-3 py-2 text-left text-[12px] font-medium text-zinc-300 hover:text-zinc-100"
              >
                <span className="flex items-center gap-1.5">
                  {showBreakdown ? (
                    <ChevronDown className="h-3.5 w-3.5 text-cyan-400" />
                  ) : (
                    <ChevronRight className="h-3.5 w-3.5 text-zinc-500" />
                  )}
                  Per-Damage-Type AttackResist Breakdown (Blunt, Stab, Bite, Water, Explosion,
                  Electric — multipliers on top of Base HP; 1.0 = neutral)
                </span>
                <span className="text-[11px] text-zinc-500">Optional overrides</span>
              </button>
              {showBreakdown && (
                <div className="grid grid-cols-2 gap-3 border-t border-[#2e3138] p-3 sm:grid-cols-3 lg:grid-cols-6">
                  {DAMAGE_TYPES.map((dmgKey) => {
                    const val = fisobsCreature.creatureFormula.damageResistBreakdown?.[dmgKey];
                    return (
                      <label key={dmgKey} className="space-y-1">
                        <span className="text-[11px] capitalize text-zinc-400">{dmgKey}</span>
                        <input
                          type="number"
                          step={0.1}
                          min={0}
                          max={50}
                          placeholder="Base"
                          value={val ?? ''}
                          onChange={(e) => {
                            const raw = e.target.value;
                            mutateProject((d) => {
                              const prev = {
                                ...(d.fisobsCreature.creatureFormula.damageResistBreakdown ?? {}),
                              };
                              if (raw === '') {
                                delete prev[dmgKey];
                              } else {
                                const parsed = parseFloat(raw);
                                if (!Number.isNaN(parsed)) prev[dmgKey] = parsed;
                              }
                              d.fisobsCreature.creatureFormula.damageResistBreakdown = prev;
                              return d;
                            });
                          }}
                          className="w-full rounded border border-[#2e3138] bg-[#1f2126] px-2 py-1 font-mono text-[12px] text-zinc-100 placeholder:text-zinc-600 focus:border-cyan-500/70 focus:outline-none"
                        />
                      </label>
                    );
                  })}
                </div>
              )}
            </div>
          </SectionCard>

          {/* Combat & Bite Mechanics (Optional — disable for passive prey, grazers, ambient fliers) */}
          {(() => {
            const combat: CreatureCombatConfig = {
              ...DEFAULT_CREATURE_COMBAT,
              ...(fisobsCreature.combat ?? {}),
            };
            const canAttack = combat.enabled !== false;
            const patchCombat = (patch: Partial<CreatureCombatConfig>) => {
              mutateProject((d) => {
                d.fisobsCreature.combat = {
                  ...DEFAULT_CREATURE_COMBAT,
                  ...(d.fisobsCreature.combat ?? {}),
                  ...patch,
                };
                return d;
              });
            };
            return (
              <SectionCard
                title="Combat & Bite Mechanics"
                subtitle="Turn OFF for passive/non-attacking creatures (prey, grazers, ambient fliers). When ON, controls jaw wind-up, realistic reach, damage, cooldown, lethality, and heavy-prey escape."
                icon={<Flame className={`h-4 w-4 ${canAttack ? 'text-rose-400' : 'text-zinc-500'}`} />}
                badge={
                  <span
                    className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${
                      canAttack
                        ? 'border-rose-500/40 bg-rose-500/15 text-rose-300'
                        : 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
                    }`}
                  >
                    {canAttack ? 'Active Attacker' : 'Passive / Non-Attacking'}
                  </span>
                }
                actions={
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => patchCombat({ enabled: !canAttack })}
                      className={`rounded border px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                        canAttack
                          ? 'border-rose-500/50 bg-rose-500/15 text-rose-200 hover:bg-rose-500/25'
                          : 'border-emerald-500/50 bg-emerald-500/15 text-emerald-200 hover:bg-emerald-500/25'
                      }`}
                    >
                      {canAttack ? 'Can Attack: ON' : 'Can Attack: OFF'}
                    </button>
                    {canAttack && (
                      <>
                        <button
                          type="button"
                          onClick={() =>
                            patchCombat({
                              enabled: true,
                              biteDamage: 1.4,
                              biteWindupTicks: 10,
                              biteCooldownTicks: 48,
                              biteReachBonus: 1,
                              biteLethality: 0.65,
                              heavyPreyEscapeMass: 2.3,
                            })
                          }
                          className="rounded border border-[#2e3138] bg-[#18191c] px-2 py-1 text-[11px] font-medium text-zinc-200 hover:border-rose-500/50 hover:text-rose-200"
                        >
                          Rain World Fair
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            patchCombat({
                              enabled: true,
                              biteDamage: 2.2,
                              biteWindupTicks: 8,
                              biteCooldownTicks: 42,
                              biteReachBonus: 3,
                              biteLethality: 0.85,
                              heavyPreyEscapeMass: 2.8,
                            })
                          }
                          className="rounded border border-[#2e3138] bg-[#18191c] px-2 py-1 text-[11px] font-medium text-zinc-200 hover:border-amber-500/50 hover:text-amber-200"
                        >
                          Apex Duelist
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            patchCombat({
                              enabled: true,
                              biteDamage: 3.4,
                              biteWindupTicks: 7,
                              biteCooldownTicks: 36,
                              biteReachBonus: 4,
                              biteLethality: 1.0,
                              heavyPreyEscapeMass: 4.0,
                            })
                          }
                          className="rounded border border-[#2e3138] bg-[#18191c] px-2 py-1 text-[11px] font-medium text-zinc-200 hover:border-red-500/50 hover:text-red-200"
                        >
                          Red Lizard Tier
                        </button>
                      </>
                    )}
                  </div>
                }
              >
                {!canAttack ? (
                  <div className="rounded-md border border-emerald-500/25 bg-emerald-500/5 px-3.5 py-2.5 text-[12px] text-zinc-300">
                    <span className="font-semibold text-emerald-300">Passive / Non-Attacking Mode:</span>{' '}
                    Generates <code className="text-emerald-200">template.grasps = 0</code> and disables
                    bite wind-up, grabs, and hunt lunges — ideal for prey, grazers, ambient fliers,
                    or peaceful companions. Click <span className="font-medium text-zinc-100">Can Attack: OFF</span> above
                    to re-enable melee combat anytime.
                  </div>
                ) : (
                  <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                    <div className="space-y-3 rounded-md border border-[#2e3138] bg-[#18191c]/60 p-3.5">
                      <h4 className="text-[11px] font-semibold uppercase tracking-wider text-rose-300">
                        Jaw Timing & Attack Reach
                      </h4>
                      <SliderField
                        label={`Bite Wind-Up (${Math.round((combat.biteWindupTicks / 40) * 1000)} ms telegraph)`}
                        value={combat.biteWindupTicks}
                        min={0}
                        max={25}
                        step={1}
                        unit=" t"
                        accent="amber"
                        onChange={(v) => patchCombat({ biteWindupTicks: Math.round(v) })}
                      />
                      <SliderField
                        label="Bite Reach Bonus (beyond jaw hitbox)"
                        value={combat.biteReachBonus}
                        min={-4}
                        max={24}
                        step={1}
                        unit=" px"
                        accent="amber"
                        onChange={(v) => patchCombat({ biteReachBonus: Math.round(v) })}
                      />
                      <SliderField
                        label={`Bite Cooldown (${(combat.biteCooldownTicks / 40).toFixed(2)}s between bites)`}
                        value={combat.biteCooldownTicks}
                        min={12}
                        max={120}
                        step={2}
                        unit=" t"
                        accent="amber"
                        onChange={(v) => patchCombat({ biteCooldownTicks: Math.round(v) })}
                      />
                    </div>

                    <div className="space-y-3 rounded-md border border-[#2e3138] bg-[#18191c]/60 p-3.5">
                      <h4 className="text-[11px] font-semibold uppercase tracking-wider text-amber-300">
                        Bite Power & Grapple Balance
                      </h4>
                      <SliderField
                        label="Bite Damage (vs creatures; Pink ~1.0, Red ~3.5)"
                        value={combat.biteDamage}
                        min={0.2}
                        max={6.0}
                        step={0.1}
                        accent="amber"
                        onChange={(v) => patchCombat({ biteDamage: v })}
                      />
                      <SliderField
                        label={`Slugcat Instant-Kill Chance (${Math.round(combat.biteLethality * 100)}%)`}
                        value={combat.biteLethality}
                        min={0}
                        max={1}
                        step={0.05}
                        accent="amber"
                        onChange={(v) => patchCombat({ biteLethality: v })}
                      />
                      <SliderField
                        label="Heavy-Prey Struggle Escape Mass (Red Liz ≈ 3.1)"
                        value={combat.heavyPreyEscapeMass}
                        min={0.5}
                        max={8.0}
                        step={0.1}
                        accent="cyan"
                        onChange={(v) => patchCombat({ heavyPreyEscapeMass: v })}
                      />
                    </div>
                  </div>
                )}
              </SectionCard>
            );
          })()}

          {/* Visual Movement Tile & Connection Resistance Grid */}
          <SectionCard
            title="Movement Tile & Connection Resistance Grid"
            subtitle="Tunes Fisobs TileResist & ConnectionResist PathCosts. Apply a locomotion archetype or customize individual tiles/edges."
            icon={<Compass className="h-4 w-4 text-cyan-400" />}
            actions={
              <div className="flex items-center rounded-md border border-[#2e3138] bg-[#18191c] p-0.5 text-[11px]">
                <button
                  type="button"
                  onClick={() => setMovementTab('tiles')}
                  className={`rounded px-2.5 py-1 font-medium transition-colors ${
                    movementTab === 'tiles'
                      ? 'bg-cyan-500/20 text-cyan-200'
                      : 'text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  Tiles ({TILE_MOVEMENT_META.length})
                </button>
                <button
                  type="button"
                  onClick={() => setMovementTab('connections')}
                  className={`rounded px-2.5 py-1 font-medium transition-colors ${
                    movementTab === 'connections'
                      ? 'bg-cyan-500/20 text-cyan-200'
                      : 'text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  Connections ({CONNECTION_MOVEMENT_META.length})
                </button>
              </div>
            }
          >
            {/* One-Click Archetype Presets */}
            <div className="mb-3.5 flex flex-wrap items-center gap-1.5">
              <span className="text-[11px] font-medium text-zinc-400 mr-1">Presets:</span>
              <button
                type="button"
                onClick={() =>
                  applyMovementPreset(MOVEMENT_RESISTANCE_PRESETS['ground-crawler'].resistances)
                }
                className="rounded border border-[#2e3138] bg-[#18191c] px-2.5 py-1 text-[11px] font-medium text-zinc-200 hover:border-cyan-500/50 hover:text-cyan-200"
              >
                Walker (Ground)
              </button>
              <button
                type="button"
                onClick={() =>
                  applyMovementPreset(MOVEMENT_RESISTANCE_PRESETS['agile-climber'].resistances)
                }
                className="rounded border border-[#2e3138] bg-[#18191c] px-2.5 py-1 text-[11px] font-medium text-zinc-200 hover:border-cyan-500/50 hover:text-cyan-200"
              >
                Climber
              </button>
              <button
                type="button"
                onClick={() =>
                  applyMovementPreset(MOVEMENT_RESISTANCE_PRESETS['aquatic-swimmer'].resistances)
                }
                className="rounded border border-[#2e3138] bg-[#18191c] px-2.5 py-1 text-[11px] font-medium text-zinc-200 hover:border-cyan-500/50 hover:text-cyan-200"
              >
                Swimmer
              </button>
              <button
                type="button"
                onClick={() =>
                  applyMovementPreset(MOVEMENT_RESISTANCE_PRESETS['flier-moth'].resistances)
                }
                className="rounded border border-[#2e3138] bg-[#18191c] px-2.5 py-1 text-[11px] font-medium text-zinc-200 hover:border-cyan-500/50 hover:text-cyan-200"
              >
                Flier
              </button>
              <button
                type="button"
                onClick={() => applyMovementPreset(BURROWER_MOVEMENT_PRESET)}
                className="rounded border border-[#2e3138] bg-[#18191c] px-2.5 py-1 text-[11px] font-medium text-zinc-200 hover:border-cyan-500/50 hover:text-cyan-200"
              >
                Burrower
              </button>
              <button
                type="button"
                onClick={() =>
                  applyMovementPreset(MOVEMENT_RESISTANCE_PRESETS['heavy-predator'].resistances)
                }
                className="rounded border border-[#2e3138] bg-[#18191c] px-2.5 py-1 text-[11px] font-medium text-zinc-200 hover:border-cyan-500/50 hover:text-cyan-200"
              >
                Heavy Predator
              </button>
            </div>

            {movementTab === 'tiles' ? (
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
                {TILE_MOVEMENT_META.map((tile) => {
                  const mc = fisobsCreature.movementResistances.tiles[tile.key];
                  const isBlocked = mc.legality !== 'Allowed' && mc.legality !== 'Unwanted';
                  return (
                    <div
                      key={tile.key}
                      className="rounded-md border border-[#2e3138] bg-[#18191c]/80 p-2.5 space-y-2"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <div className="text-[12px] font-semibold text-zinc-100 truncate">
                            {tile.label}
                          </div>
                          <div className="text-[10px] text-zinc-500 truncate">{tile.hint}</div>
                        </div>
                        <span
                          className={`rounded border px-1.5 py-0.5 text-[10px] font-medium shrink-0 ${
                            LEGALITY_BADGE_STYLES[mc.legality]
                          }`}
                        >
                          {mc.legality}
                        </span>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <select
                          value={mc.legality}
                          onChange={(e) =>
                            updateTileCost(tile.key, {
                              legality: e.target.value as PathCostLegality,
                            })
                          }
                          className="flex-1 rounded border border-[#2e3138] bg-[#1f2126] px-1.5 py-1 text-[11px] text-zinc-200 focus:border-cyan-500/70 focus:outline-none"
                        >
                          {PATH_COST_LEGALITIES.map((leg) => (
                            <option key={leg} value={leg}>
                              {leg}
                            </option>
                          ))}
                        </select>
                        <input
                          type="number"
                          min={0}
                          max={100}
                          step={0.1}
                          disabled={isBlocked}
                          value={mc.resistance}
                          onChange={(e) => {
                            const n = parseFloat(e.target.value);
                            if (!Number.isNaN(n)) {
                              updateTileCost(tile.key, { resistance: Math.max(0, n) });
                            }
                          }}
                          title="PathCost resistance (lower = preferred)"
                          className="w-16 rounded border border-[#2e3138] bg-[#1f2126] px-1.5 py-1 text-right font-mono text-[11px] tabular-nums text-zinc-100 disabled:opacity-40 focus:border-cyan-500/70 focus:outline-none"
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
                {CONNECTION_MOVEMENT_META.map((conn) => {
                  const mc = fisobsCreature.movementResistances.connections[conn.key];
                  const isBlocked = mc.legality !== 'Allowed' && mc.legality !== 'Unwanted';
                  return (
                    <div
                      key={conn.key}
                      className="rounded-md border border-[#2e3138] bg-[#18191c]/80 p-2.5 space-y-2"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <div className="text-[12px] font-semibold text-zinc-100 truncate">
                            {conn.label}
                          </div>
                          <div className="text-[10px] text-zinc-500 truncate">
                            <span className="font-mono text-zinc-400">{conn.key}</span> · {conn.hint}
                          </div>
                        </div>
                        <span
                          className={`rounded border px-1.5 py-0.5 text-[10px] font-medium shrink-0 ${
                            LEGALITY_BADGE_STYLES[mc.legality]
                          }`}
                        >
                          {mc.legality}
                        </span>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <select
                          value={mc.legality}
                          onChange={(e) =>
                            updateConnectionCost(conn.key, {
                              legality: e.target.value as PathCostLegality,
                            })
                          }
                          className="flex-1 rounded border border-[#2e3138] bg-[#1f2126] px-1.5 py-1 text-[11px] text-zinc-200 focus:border-cyan-500/70 focus:outline-none"
                        >
                          {PATH_COST_LEGALITIES.map((leg) => (
                            <option key={leg} value={leg}>
                              {leg}
                            </option>
                          ))}
                        </select>
                        <input
                          type="number"
                          min={0}
                          max={100}
                          step={0.1}
                          disabled={isBlocked}
                          value={mc.resistance}
                          onChange={(e) => {
                            const n = parseFloat(e.target.value);
                            if (!Number.isNaN(n)) {
                              updateConnectionCost(conn.key, { resistance: Math.max(0, n) });
                            }
                          }}
                          className="w-16 rounded border border-[#2e3138] bg-[#1f2126] px-1.5 py-1 text-right font-mono text-[11px] tabular-nums text-zinc-100 disabled:opacity-40 focus:border-cyan-500/70 focus:outline-none"
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </SectionCard>
        </>
      )}

      {/* ==================================================================== */}
      {/* TIER 3: FISOBS CARRYABLE ITEM / WEAPON STUDIO                        */}
      {/* ==================================================================== */}
      {activeProject.tier === 'fisobs-item' && (
        <>
          <SectionCard
            title="Fisob Carryable Item Identity & Physics"
            subtitle="Configures AbstractObjectType ExtEnum, BodyChunk physics, and PlayerCarryableItem / Weapon behavior."
            icon={<Package className="h-4 w-4 text-violet-400" />}
            badge={
              <span className="rounded bg-violet-500/15 px-2 py-0.5 font-mono text-[10px] text-violet-300 border border-violet-500/30">
                Fisob · {fisobsItem.fisobId}
              </span>
            }
          >
            <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-5">
              <label className="space-y-1">
                <span className="text-[11px] font-medium text-zinc-400">Fisob ID (ExtEnum)</span>
                <input
                  type="text"
                  value={fisobsItem.fisobId}
                  onChange={(e) =>
                    mutateProject((d) => {
                      d.fisobsItem.fisobId = e.target.value.replace(/[^A-Za-z0-9_]/g, '');
                      return d;
                    })
                  }
                  className="w-full rounded-md border border-[#2e3138] bg-[#18191c] px-2.5 py-1.5 font-mono text-[12px] text-violet-200 focus:border-violet-500/70 focus:outline-none"
                />
              </label>
              <label className="space-y-1">
                <span className="text-[11px] font-medium text-zinc-400">Item Display Name</span>
                <input
                  type="text"
                  value={fisobsItem.itemDisplayName}
                  onChange={(e) =>
                    mutateProject((d) => {
                      d.fisobsItem.itemDisplayName = e.target.value;
                      return d;
                    })
                  }
                  className="w-full rounded-md border border-[#2e3138] bg-[#18191c] px-2.5 py-1.5 text-[12px] text-zinc-100 focus:border-violet-500/70 focus:outline-none"
                />
              </label>
              <label className="space-y-1">
                <span className="text-[11px] font-medium text-zinc-400">Category</span>
                <select
                  value={fisobsItem.itemCategory}
                  onChange={(e) =>
                    mutateProject((d) => {
                      d.fisobsItem.itemCategory = e.target.value as FisobItemCategory;
                      return d;
                    })
                  }
                  className="w-full rounded-md border border-[#2e3138] bg-[#18191c] px-2.5 py-1.5 text-[12px] text-zinc-100"
                >
                  {ITEM_CATEGORIES.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
              </label>
              <label className="space-y-1">
                <span className="text-[11px] font-medium text-zinc-400">Grabability</span>
                <select
                  value={fisobsItem.grabability}
                  onChange={(e) =>
                    mutateProject((d) => {
                      d.fisobsItem.grabability = e.target.value as GrababilityType;
                      return d;
                    })
                  }
                  className="w-full rounded-md border border-[#2e3138] bg-[#18191c] px-2.5 py-1.5 text-[12px] text-zinc-100"
                >
                  {GRABABILITY_VALUES.map((g) => (
                    <option key={g} value={g}>
                      {g}
                    </option>
                  ))}
                </select>
              </label>
              <label className="space-y-1">
                <span className="text-[11px] font-medium text-zinc-400">Fallback Symbol</span>
                <select
                  value={fisobsItem.sandboxUnlock.fallbackIconSprite}
                  onChange={(e) =>
                    mutateProject((d) => {
                      d.fisobsItem.sandboxUnlock.fallbackIconSprite = e.target.value;
                      return d;
                    })
                  }
                  className="w-full rounded-md border border-[#2e3138] bg-[#18191c] px-2.5 py-1.5 font-mono text-[11px] text-zinc-100"
                >
                  {VANILLA_FALLBACK_ICONS.map((ic) => (
                    <option key={ic} value={ic}>
                      {ic}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
              {/* Physics */}
              <div className="space-y-3 rounded-md border border-[#2e3138] bg-[#18191c]/60 p-3.5">
                <h4 className="text-[11px] font-semibold uppercase tracking-wider text-violet-300">
                  BodyChunk Physics
                </h4>
                <SliderField
                  label="Mass"
                  value={fisobsItem.mass}
                  min={0.02}
                  max={5}
                  step={0.02}
                  accent="violet"
                  onChange={(v) =>
                    mutateProject((d) => {
                      d.fisobsItem.mass = v;
                      return d;
                    })
                  }
                />
                <SliderField
                  label="Collision Radius"
                  value={fisobsItem.radius}
                  min={2}
                  max={28}
                  step={0.5}
                  unit="px"
                  accent="violet"
                  onChange={(v) =>
                    mutateProject((d) => {
                      d.fisobsItem.radius = v;
                      return d;
                    })
                  }
                />
                <SliderField
                  label="Gravity"
                  value={fisobsItem.gravity}
                  min={0}
                  max={2}
                  step={0.05}
                  accent="violet"
                  onChange={(v) =>
                    mutateProject((d) => {
                      d.fisobsItem.gravity = v;
                      return d;
                    })
                  }
                />
                <SliderField
                  label="Air Friction"
                  value={fisobsItem.airFriction}
                  min={0.85}
                  max={1}
                  step={0.001}
                  accent="violet"
                  onChange={(v) =>
                    mutateProject((d) => {
                      d.fisobsItem.airFriction = v;
                      return d;
                    })
                  }
                />
                <SliderField
                  label="Bounce"
                  value={fisobsItem.bounce}
                  min={0}
                  max={1}
                  step={0.05}
                  accent="violet"
                  onChange={(v) =>
                    mutateProject((d) => {
                      d.fisobsItem.bounce = v;
                      return d;
                    })
                  }
                />
              </div>

              {/* Combat / Throw */}
              <div className="space-y-3 rounded-md border border-[#2e3138] bg-[#18191c]/60 p-3.5">
                <h4 className="text-[11px] font-semibold uppercase tracking-wider text-amber-300">
                  Combat & Throwing
                </h4>
                <ToggleRow
                  label="Throwable (Weapon / Rock)"
                  checked={fisobsItem.throwable}
                  accent="amber"
                  onChange={(checked) =>
                    mutateProject((d) => {
                      d.fisobsItem.throwable = checked;
                      return d;
                    })
                  }
                />
                <ToggleRow
                  label="Lethal Weapon (Scavenger AI)"
                  checked={fisobsItem.lethalWeapon}
                  accent="amber"
                  onChange={(checked) =>
                    mutateProject((d) => {
                      d.fisobsItem.lethalWeapon = checked;
                      return d;
                    })
                  }
                />
                <SliderField
                  label="Throw Speed"
                  value={fisobsItem.throwSpeed}
                  min={5}
                  max={80}
                  step={1}
                  accent="amber"
                  onChange={(v) =>
                    mutateProject((d) => {
                      d.fisobsItem.throwSpeed = v;
                      return d;
                    })
                  }
                />
                <SliderField
                  label="Impact Damage"
                  value={fisobsItem.damage}
                  min={0}
                  max={10}
                  step={0.1}
                  accent="amber"
                  onChange={(v) =>
                    mutateProject((d) => {
                      d.fisobsItem.damage = v;
                      return d;
                    })
                  }
                />
                <SliderField
                  label="Stun Bonus"
                  value={fisobsItem.stunBonus}
                  min={0}
                  max={240}
                  step={5}
                  unit="ticks"
                  accent="amber"
                  onChange={(v) =>
                    mutateProject((d) => {
                      d.fisobsItem.stunBonus = v;
                      return d;
                    })
                  }
                />
              </div>

              {/* Edibility, FX & Scavengers */}
              <div className="space-y-3 rounded-md border border-[#2e3138] bg-[#18191c]/60 p-3.5">
                <h4 className="text-[11px] font-semibold uppercase tracking-wider text-emerald-300">
                  Edibility, FX & Scavengers
                </h4>
                <ToggleRow
                  label="Edible (IPlayerEdible)"
                  checked={fisobsItem.edible}
                  accent="emerald"
                  onChange={(checked) =>
                    mutateProject((d) => {
                      d.fisobsItem.edible = checked;
                      return d;
                    })
                  }
                />
                {fisobsItem.edible && (
                  <div className="grid grid-cols-2 gap-2">
                    <SliderField
                      label="Food Pips"
                      value={fisobsItem.foodPoints}
                      min={1}
                      max={10}
                      step={1}
                      accent="emerald"
                      displayValue={`${fisobsItem.foodPoints * 4}q`}
                      onChange={(v) =>
                        mutateProject((d) => {
                          d.fisobsItem.foodPoints = Math.round(v);
                          return d;
                        })
                      }
                    />
                    <SliderField
                      label="Bites"
                      value={fisobsItem.bites}
                      min={1}
                      max={8}
                      step={1}
                      accent="emerald"
                      onChange={(v) =>
                        mutateProject((d) => {
                          d.fisobsItem.bites = Math.round(v);
                          return d;
                        })
                      }
                    />
                  </div>
                )}

                <div className="grid grid-cols-2 gap-2">
                  <ToggleRow
                    label="Explosive"
                    checked={fisobsItem.explosive}
                    accent="amber"
                    onChange={(checked) =>
                      mutateProject((d) => {
                        d.fisobsItem.explosive = checked;
                        return d;
                      })
                    }
                  />
                  <ToggleRow
                    label="Glowing"
                    checked={fisobsItem.glowing}
                    accent="cyan"
                    onChange={(checked) =>
                      mutateProject((d) => {
                        d.fisobsItem.glowing = checked;
                        return d;
                      })
                    }
                  />
                </div>

                <SliderField
                  label="Scav Collect Score"
                  value={fisobsItem.scavCollectScore}
                  min={0}
                  max={15}
                  step={1}
                  accent="cyan"
                  onChange={(v) =>
                    mutateProject((d) => {
                      d.fisobsItem.scavCollectScore = Math.round(v);
                      return d;
                    })
                  }
                />
                <SliderField
                  label="Scav Weapon Pickup Score"
                  value={fisobsItem.scavWeaponPickupScore}
                  min={0}
                  max={15}
                  step={1}
                  accent="cyan"
                  onChange={(v) =>
                    mutateProject((d) => {
                      d.fisobsItem.scavWeaponPickupScore = Math.round(v);
                      return d;
                    })
                  }
                />
                <SliderField
                  label="Scav Weapon Use Score"
                  value={fisobsItem.scavWeaponUseScore}
                  min={0}
                  max={15}
                  step={1}
                  accent="cyan"
                  onChange={(v) =>
                    mutateProject((d) => {
                      d.fisobsItem.scavWeaponUseScore = Math.round(v);
                      return d;
                    })
                  }
                />
              </div>
            </div>
          </SectionCard>

          <SectionCard
            title="Custom EntitySaveData Fields"
            subtitle="Persisted across hibernation cycles in AbstractPhysicalObject.ToString() & Fisob.Parse()."
            icon={<Flame className="h-4 w-4 text-violet-400" />}
          >
            <TypedFieldsTable
              fields={fisobsItem.customSaveFields}
              disallowAngleBracketWarning
              onChange={(next) =>
                mutateProject((d) => {
                  d.fisobsItem.customSaveFields = next;
                  return d;
                })
              }
            />
          </SectionCard>
        </>
      )}
    </div>
  );
}
