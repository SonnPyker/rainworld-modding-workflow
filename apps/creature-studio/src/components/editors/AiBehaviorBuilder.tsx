import {
  AlertTriangle,
  Bone,
  Brain,
  CloudRain,
  Compass,
  Crosshair,
  Ear,
  Flame,
  Heart,
  Package,
  Radio,
  RefreshCw,
  ShieldAlert,
  Sparkles,
  Wand2,
  Waves,
} from 'lucide-react';
import {
  CWT_ABILITY_PRESETS,
  getEffectiveLocomotionRig,
  PATHER_TYPES,
  SKELETON_RIG_META,
} from '@shared/constants';
import type {
  BodyChunkNode,
  ChunkConnectionEdge,
  CreatureAppendage,
  CwtAbilityPreset,
  LocomotionRigConfig,
  PatherType,
  SkeletonRigType,
} from '@shared/types';
import { useStudioStore } from '../../store/useStudioStore';
import {
  EmptyProjectState,
  SectionCard,
  SliderField,
  ToggleRow,
} from './EditorPrimitives';

const ORDERED_SKELETON_RIGS: readonly SkeletonRigType[] = [
  'skullcrawler',
  'quadruped',
  'hexapod',
  'serpent',
  'biped',
  'flier',
];

function buildSkeletonBodyPreset(rig: SkeletonRigType): {
  bodyChunks: BodyChunkNode[];
  chunkConnections: ChunkConnectionEdge[];
  appendages: CreatureAppendage[];
} {
  switch (rig) {
    case 'skullcrawler':
      return {
        bodyChunks: [
          { id: 'head', label: 'Skull Head', x: 78, y: -4, radius: 17, mass: 0.72, role: 'head' },
          { id: 'shoulders', label: 'Forelimb Shoulders', x: 36, y: -8, radius: 20, mass: 1.25, role: 'torso' },
          { id: 'mid-spine', label: 'Plated Rib Arch', x: -8, y: -4, radius: 15, mass: 0.9, role: 'torso' },
          { id: 'lower-spine', label: 'Serpentine Hind', x: -48, y: 2, radius: 11.5, mass: 0.62, role: 'torso' },
          { id: 'tail-base', label: 'Whip-Tail Base', x: -84, y: 6, radius: 8.5, mass: 0.36, role: 'tail' },
        ],
        chunkConnections: [
          { id: 'c1', fromId: 'head', toId: 'shoulders', distance: 42, type: 'Normal', weightSymmetry: 0.5 },
          { id: 'c2', fromId: 'shoulders', toId: 'mid-spine', distance: 44, type: 'Normal', weightSymmetry: 0.5 },
          { id: 'c3', fromId: 'mid-spine', toId: 'lower-spine', distance: 40, type: 'Normal', weightSymmetry: 0.5 },
          { id: 'c4', fromId: 'lower-spine', toId: 'tail-base', distance: 36, type: 'Normal', weightSymmetry: 0.5 },
        ],
        appendages: [
          { id: 'fore-arms', type: 'leg', anchorChunkId: 'shoulders', segments: 4, length: 66, width: 8, angle: 64, symmetrical: true },
          { id: 'whip-tail', type: 'tail', anchorChunkId: 'tail-base', segments: 10, length: 112, width: 9, angle: 175, symmetrical: false },
          { id: 'skull-horns', type: 'horn', anchorChunkId: 'head', segments: 3, length: 28, width: 6, angle: -145, symmetrical: true },
          { id: 'feelers', type: 'antenna', anchorChunkId: 'head', segments: 4, length: 36, width: 2.5, angle: -18, symmetrical: true },
        ],
      };
    case 'hexapod':
      return {
        bodyChunks: [
          { id: 'head', label: 'Armored Head', x: 38, y: -2, radius: 11, mass: 0.55, role: 'head' },
          { id: 'thorax', label: 'Fore Thorax', x: 12, y: -2, radius: 13.5, mass: 0.9, role: 'torso' },
          { id: 'mid', label: 'Mid Carapace', x: -16, y: 0, radius: 13, mass: 0.85, role: 'torso' },
          { id: 'rear', label: 'Rear Abdomen', x: -42, y: 2, radius: 10, mass: 0.55, role: 'tail' },
        ],
        chunkConnections: [
          { id: 'h1', fromId: 'head', toId: 'thorax', distance: 26, type: 'Normal', weightSymmetry: 0.5 },
          { id: 'h2', fromId: 'thorax', toId: 'mid', distance: 28, type: 'Normal', weightSymmetry: 0.5 },
          { id: 'h3', fromId: 'mid', toId: 'rear', distance: 26, type: 'Normal', weightSymmetry: 0.5 },
        ],
        appendages: [
          { id: 'leg-front', type: 'leg', anchorChunkId: 'thorax', segments: 3, length: 28, width: 4.5, angle: 68, symmetrical: true },
          { id: 'leg-mid', type: 'leg', anchorChunkId: 'mid', segments: 3, length: 28, width: 4.5, angle: 90, symmetrical: true },
          { id: 'leg-rear', type: 'leg', anchorChunkId: 'rear', segments: 3, length: 30, width: 4.5, angle: 112, symmetrical: true },
          { id: 'tail-stinger', type: 'tail', anchorChunkId: 'rear', segments: 5, length: 36, width: 5, angle: 174, symmetrical: false },
        ],
      };
    case 'serpent':
      return {
        bodyChunks: [
          { id: 'head', label: 'Head', x: 56, y: -2, radius: 10.5, mass: 0.45, role: 'head' },
          { id: 's1', label: 'Neck', x: 34, y: 0, radius: 10, mass: 0.48, role: 'torso' },
          { id: 's2', label: 'Mid-Front', x: 10, y: 2, radius: 11.5, mass: 0.56, role: 'torso' },
          { id: 's3', label: 'Mid-Rear', x: -16, y: 2, radius: 10.5, mass: 0.5, role: 'torso' },
          { id: 's4', label: 'Lower Coil', x: -40, y: 0, radius: 8.5, mass: 0.36, role: 'torso' },
          { id: 'tail', label: 'Tail Root', x: -62, y: -2, radius: 6, mass: 0.22, role: 'tail' },
        ],
        chunkConnections: [
          { id: 's1', fromId: 'head', toId: 's1', distance: 22, type: 'Normal', weightSymmetry: 0.5 },
          { id: 's2', fromId: 's1', toId: 's2', distance: 24, type: 'Normal', weightSymmetry: 0.5 },
          { id: 's3', fromId: 's2', toId: 's3', distance: 26, type: 'Normal', weightSymmetry: 0.5 },
          { id: 's4', fromId: 's3', toId: 's4', distance: 24, type: 'Normal', weightSymmetry: 0.5 },
          { id: 's5', fromId: 's4', toId: 'tail', distance: 22, type: 'Normal', weightSymmetry: 0.5 },
        ],
        appendages: [
          { id: 'serp-tail', type: 'tail', anchorChunkId: 'tail', segments: 9, length: 82, width: 6, angle: 178, symmetrical: false },
          { id: 'serp-fin', type: 'fin', anchorChunkId: 's2', segments: 4, length: 24, width: 6, angle: -120, symmetrical: false },
          { id: 'serp-ant', type: 'antenna', anchorChunkId: 'head', segments: 4, length: 24, width: 2, angle: -24, symmetrical: true },
        ],
      };
    case 'biped':
      return {
        bodyChunks: [
          { id: 'head', label: 'Head', x: 24, y: -14, radius: 9.5, mass: 0.42, role: 'head' },
          { id: 'torso', label: 'Torso', x: 2, y: -2, radius: 12, mass: 0.78, role: 'torso' },
          { id: 'pelvis', label: 'Pelvis', x: -16, y: 6, radius: 10, mass: 0.65, role: 'tail' },
        ],
        chunkConnections: [
          { id: 'b1', fromId: 'head', toId: 'torso', distance: 25, type: 'Normal', weightSymmetry: 0.5 },
          { id: 'b2', fromId: 'torso', toId: 'pelvis', distance: 20, type: 'Normal', weightSymmetry: 0.5 },
        ],
        appendages: [
          { id: 'strider-legs', type: 'leg', anchorChunkId: 'pelvis', segments: 3, length: 38, width: 5, angle: 94, symmetrical: true },
          { id: 'balance-tail', type: 'tail', anchorChunkId: 'pelvis', segments: 6, length: 56, width: 5.5, angle: 168, symmetrical: false },
        ],
      };
    case 'flier':
      return {
        bodyChunks: [
          { id: 'head', label: 'Head', x: 22, y: -6, radius: 8, mass: 0.32, role: 'head' },
          { id: 'thorax', label: 'Thorax', x: 0, y: 0, radius: 10.5, mass: 0.6, role: 'torso' },
          { id: 'abdomen', label: 'Abdomen', x: -22, y: 6, radius: 8, mass: 0.36, role: 'tail' },
        ],
        chunkConnections: [
          { id: 'f1', fromId: 'head', toId: 'thorax', distance: 22, type: 'Normal', weightSymmetry: 0.5 },
          { id: 'f2', fromId: 'thorax', toId: 'abdomen', distance: 22, type: 'Normal', weightSymmetry: 0.5 },
        ],
        appendages: [
          { id: 'wings', type: 'wing', anchorChunkId: 'thorax', segments: 4, length: 48, width: 16, angle: -65, symmetrical: true },
          { id: 'antennae', type: 'antenna', anchorChunkId: 'head', segments: 4, length: 24, width: 2.5, angle: -35, symmetrical: true },
          { id: 'tail-fin', type: 'fin', anchorChunkId: 'abdomen', segments: 3, length: 24, width: 6, angle: 168, symmetrical: true },
        ],
      };
    case 'quadruped':
    default:
      return {
        bodyChunks: [
          { id: 'head', label: 'Head', x: 38, y: -2, radius: 10.5, mass: 0.45, role: 'head' },
          { id: 'shoulders', label: 'Shoulders', x: 12, y: -4, radius: 12.5, mass: 0.72, role: 'torso' },
          { id: 'hips', label: 'Hips', x: -18, y: -1, radius: 11, mass: 0.6, role: 'torso' },
          { id: 'tail-root', label: 'Tail Root', x: -40, y: 2, radius: 6.5, mass: 0.25, role: 'tail' },
        ],
        chunkConnections: [
          { id: 'q1', fromId: 'head', toId: 'shoulders', distance: 26, type: 'Normal', weightSymmetry: 0.5 },
          { id: 'q2', fromId: 'shoulders', toId: 'hips', distance: 30, type: 'Normal', weightSymmetry: 0.5 },
          { id: 'q3', fromId: 'hips', toId: 'tail-root', distance: 22, type: 'Normal', weightSymmetry: 0.5 },
        ],
        appendages: [
          { id: 'fore-legs', type: 'leg', anchorChunkId: 'shoulders', segments: 3, length: 32, width: 4.5, angle: 70, symmetrical: true },
          { id: 'hind-legs', type: 'leg', anchorChunkId: 'hips', segments: 3, length: 34, width: 4.8, angle: 114, symmetrical: true },
          { id: 'whip-tail', type: 'tail', anchorChunkId: 'tail-root', segments: 6, length: 54, width: 5.5, angle: 175, symmetrical: false },
        ],
      };
  }
}

const PATHER_DETAILS: Record<
  PatherType,
  { title: string; csharpClass: string; summary: string }
> = {
  StandardPather: {
    title: 'StandardPather',
    csharpClass: 'StandardPather',
    summary: 'Ground, pole, corridor, and climb navigation using room AImap tiles & shortcuts.',
  },
  FlierPather: {
    title: 'FlierPather',
    csharpClass: 'CicadaPather',
    summary:
      'Aerial 2D navigation mapped to CicadaPather in C# (verified zero CicadaAI coupling in v1.11.8).',
  },
  None: {
    title: 'No PathFinder',
    csharpClass: 'null',
    summary: 'Stationary, tethered, or custom physics-driven creature without PathFinder overhead.',
  },
};

export function AiBehaviorBuilder() {
  const activeProject = useStudioStore((s) => s.activeProject);
  const mutateProject = useStudioStore((s) => s.mutateProject);

  if (!activeProject) {
    return <EmptyProjectState />;
  }

  const { tier, fisobsCreature, fisobsItem, cwtVariant } = activeProject;

  // ==========================================================================
  // TIER 3: Item Behavior & Throw / Collision Hooks Builder
  // ==========================================================================
  if (tier === 'fisobs-item') {
    return (
      <div className="h-full overflow-y-auto px-5 py-4 space-y-4">
        <SectionCard
          title="Item Throw, Impact & Collision Behavior"
          subtitle="Configures Weapon / PlayerCarryableItem violence, collision layer, and throw physics hooks."
          icon={<Crosshair className="h-4 w-4 text-violet-400" />}
          badge={
            <span className="rounded bg-violet-500/15 px-2 py-0.5 text-[10px] font-medium text-violet-300 border border-violet-500/30">
              {fisobsItem.itemCategory}
            </span>
          }
        >
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <div className="space-y-3">
              <ToggleRow
                label="Throwable Weapon Hook"
                description="Overrides Weapon.HitSomething & Thrown velocity behavior on impact."
                checked={fisobsItem.throwable}
                accent="violet"
                onChange={(checked) =>
                  mutateProject((d) => {
                    d.fisobsItem.throwable = checked;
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
                accent="violet"
                onChange={(v) =>
                  mutateProject((d) => {
                    d.fisobsItem.throwSpeed = v;
                    return d;
                  })
                }
              />
              <SliderField
                label="Hit Violence Damage"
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
                label="Impact Stun Bonus"
                value={fisobsItem.stunBonus}
                min={0}
                max={240}
                step={5}
                unit="ticks"
                accent="amber"
                displayValue={`${(fisobsItem.stunBonus / 40).toFixed(2)}s`}
                onChange={(v) =>
                  mutateProject((d) => {
                    d.fisobsItem.stunBonus = v;
                    return d;
                  })
                }
              />
            </div>

            <div className="space-y-3">
              <ToggleRow
                label="Edible Consumption Hook (IPlayerEdible)"
                description="Generates BitByPlayer() & ThrowByPlayer() with Fisobs ItemProperties.Nourishment."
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
                <div className="grid grid-cols-2 gap-3 rounded-md border border-emerald-500/25 bg-emerald-500/5 p-3">
                  <SliderField
                    label="Food Pips"
                    value={fisobsItem.foodPoints}
                    min={1}
                    max={10}
                    step={1}
                    accent="emerald"
                    displayValue={`${fisobsItem.foodPoints * 4} quarter-pips`}
                    onChange={(v) =>
                      mutateProject((d) => {
                        d.fisobsItem.foodPoints = Math.round(v);
                        return d;
                      })
                    }
                  />
                  <SliderField
                    label="Bites Remaining"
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

              <ToggleRow
                label="Explosive Discharge on Impact"
                description="Spawns Rain World Explosion + ShockWave + Smoke on high-speed impact."
                checked={fisobsItem.explosive}
                accent="amber"
                onChange={(checked) =>
                  mutateProject((d) => {
                    d.fisobsItem.explosive = checked;
                    return d;
                  })
                }
              />
              {fisobsItem.explosive && (
                <div className="grid grid-cols-2 gap-3 rounded-md border border-amber-500/25 bg-amber-500/5 p-3">
                  <SliderField
                    label="Explosion Radius"
                    value={fisobsItem.explosionRadius}
                    min={40}
                    max={400}
                    step={10}
                    unit="px"
                    accent="amber"
                    onChange={(v) =>
                      mutateProject((d) => {
                        d.fisobsItem.explosionRadius = v;
                        return d;
                      })
                    }
                  />
                  <SliderField
                    label="Explosion Damage"
                    value={fisobsItem.explosionDamage}
                    min={0.5}
                    max={15}
                    step={0.2}
                    accent="amber"
                    onChange={(v) =>
                      mutateProject((d) => {
                        d.fisobsItem.explosionDamage = v;
                        return d;
                      })
                    }
                  />
                </div>
              )}
            </div>
          </div>
        </SectionCard>

        <SectionCard
          title="LightSource FX & Rain World v1.11.8 / Watcher Compatibility"
          subtitle="Runtime illumination, Watcher rippleLayer serialization fix, and external spawner fallback."
          icon={<Waves className="h-4 w-4 text-cyan-400" />}
        >
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            <div className="space-y-3 rounded-md border border-[#2e3138] bg-[#18191c]/70 p-3">
              <ToggleRow
                label="Dynamic LightSource Glow"
                description="Attaches a LightSource following firstChunk.pos for Shaded Citadel illumination."
                checked={fisobsItem.glowing}
                accent="cyan"
                onChange={(checked) =>
                  mutateProject((d) => {
                    d.fisobsItem.glowing = checked;
                    return d;
                  })
                }
              />
              {fisobsItem.glowing && (
                <div className="grid grid-cols-2 gap-3 items-center">
                  <SliderField
                    label="Glow Radius"
                    value={fisobsItem.glowRadius}
                    min={20}
                    max={400}
                    step={10}
                    unit="px"
                    onChange={(v) =>
                      mutateProject((d) => {
                        d.fisobsItem.glowRadius = v;
                        return d;
                      })
                    }
                  />
                  <label className="space-y-1">
                    <span className="text-[11px] text-zinc-400">Glow Color</span>
                    <div className="flex items-center gap-2">
                      <input
                        type="color"
                        value={fisobsItem.glowColor}
                        onChange={(e) =>
                          mutateProject((d) => {
                            d.fisobsItem.glowColor = e.target.value;
                            return d;
                          })
                        }
                        className="h-7 w-9 cursor-pointer rounded border border-[#2e3138] bg-[#18191c]"
                      />
                      <span className="font-mono text-[11px] text-zinc-300">
                        {fisobsItem.glowColor}
                      </span>
                    </div>
                  </label>
                </div>
              )}
            </div>

            <div className="space-y-2.5">
              <ToggleRow
                label="Watcher rippleLayer Save Compatibility"
                description="Preserves <oB>{rippleLayer} in AbstractPhysicalObject.ToString() across Watcher cycles (works around Fisobs v5.1.1 EntitySaveData quirk)."
                checked={fisobsItem.watcherRippleSaveCompat}
                accent="violet"
                badge={
                  <span className="rounded bg-violet-500/15 px-1.5 py-0.5 text-[10px] text-violet-300">
                    Recommended
                  </span>
                }
                onChange={(checked) =>
                  mutateProject((d) => {
                    d.fisobsItem.watcherRippleSaveCompat = checked;
                    return d;
                  })
                }
              />
              <ToggleRow
                label="BeastMaster / External Spawner Realize Fallback"
                description="Hooks On.AbstractPhysicalObject.Realize so raw spawners creating base AbstractPhysicalObject still realize your custom item."
                checked={fisobsItem.beastMasterRealizeFallback}
                accent="cyan"
                onChange={(checked) =>
                  mutateProject((d) => {
                    d.fisobsItem.beastMasterRealizeFallback = checked;
                    return d;
                  })
                }
              />
            </div>
          </div>
        </SectionCard>
      </div>
    );
  }

  // ==========================================================================
  // TIER 1 & TIER 2: Creature AI Trackers, Pathing & Watcher Compatibility
  // ==========================================================================
  const { aiConfig, movementResistances, creatureFormula } = fisobsCreature;
  const { trackers } = aiConfig;
  const effectiveRig = getEffectiveLocomotionRig(activeProject);
  const rigMeta = SKELETON_RIG_META[effectiveRig.skeletonRig];

  const updateLocomotionRig = (patch: Partial<LocomotionRigConfig>) => {
    mutateProject((d) => {
      const current = getEffectiveLocomotionRig(d);
      const next: LocomotionRigConfig = { ...current, ...patch };
      d.anatomy.locomotionRig = next;
      if (patch.skeletonRig) {
        const meta = SKELETON_RIG_META[patch.skeletonRig];
        if (d.tier === 'fisobs-creature') {
          d.fisobsCreature.creatureFormula.canFly = meta.defaultCanFly;
          d.fisobsCreature.aiConfig.patherType = meta.defaultCanFly
            ? 'FlierPather'
            : 'StandardPather';
        }
      }
      return d;
    });
  };

  const handleSelectSkeletonRig = (rigType: SkeletonRigType) => {
    const meta = SKELETON_RIG_META[rigType];
    updateLocomotionRig({
      skeletonRig: rigType,
      strideReach: meta.defaultStrideReach,
      bodyUndulation: meta.defaultUndulation,
      lungePower: meta.defaultLungePower,
      climbGrip: meta.defaultClimbGrip,
    });
  };

  const handleApplySkeletonLayout = () => {
    const rigType = effectiveRig.skeletonRig;
    const preset = buildSkeletonBodyPreset(rigType);
    const meta = SKELETON_RIG_META[rigType];
    mutateProject((d) => {
      d.anatomy.bodyChunks = preset.bodyChunks;
      d.anatomy.chunkConnections = preset.chunkConnections;
      d.anatomy.appendages = preset.appendages;
      d.anatomy.locomotionRig = {
        ...getEffectiveLocomotionRig(d),
        skeletonRig: rigType,
        strideReach: meta.defaultStrideReach,
        bodyUndulation: meta.defaultUndulation,
        lungePower: meta.defaultLungePower,
        climbGrip: meta.defaultClimbGrip,
      };
      if (d.tier === 'fisobs-creature') {
        d.fisobsCreature.creatureFormula.canFly = meta.defaultCanFly;
        d.fisobsCreature.aiConfig.patherType = meta.defaultCanFly
          ? 'FlierPather'
          : 'StandardPather';
      }
      return d;
    });
  };

  const allowedTiles = Object.entries(movementResistances.tiles).filter(
    ([, c]) => c.legality === 'Allowed',
  );
  const allowedConns = Object.entries(movementResistances.connections).filter(
    ([, c]) => c.legality === 'Allowed',
  );

  const enabledTrackersCount = Object.values(trackers).filter((t) => t.enabled).length;

  return (
    <div className="h-full overflow-y-auto px-5 py-4 space-y-4">
      {/* Skeleton Rig & Movement Archetype Studio */}
      <SectionCard
        title="Skeleton Rig & Movement Archetype"
        subtitle="Selects procedural body kinematics, limb hauling physics, and unified 1:1 in-game scale shared identically between In-Game Render and generated C#."
        icon={<Bone className="h-4 w-4 text-amber-400" />}
        badge={
          <span className="rounded bg-amber-500/15 px-2 py-0.5 font-mono text-[10px] font-semibold text-amber-300 border border-amber-500/35">
            {rigMeta.label} · {effectiveRig.rigScale.toFixed(2)}×
          </span>
        }
        actions={
          <button
            type="button"
            onClick={handleApplySkeletonLayout}
            title={`Reshape BodyChunks & limbs to match the ${rigMeta.label} skeleton preset`}
            className="inline-flex items-center gap-1.5 rounded-md border border-amber-500/45 bg-amber-500/15 px-2.5 py-1 text-[11px] font-semibold text-amber-200 hover:bg-amber-500/25"
          >
            <Wand2 className="h-3.5 w-3.5" />
            Apply Skeleton Body Layout
          </button>
        }
      >
        <div className="space-y-4">
          {/* 6 Visual Skeleton Archetype Cards */}
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
            {ORDERED_SKELETON_RIGS.map((rigType) => {
              const meta = SKELETON_RIG_META[rigType];
              const active = effectiveRig.skeletonRig === rigType;
              const legLabel =
                meta.recommendedLegPairs === 0
                  ? meta.defaultCanFly
                    ? 'Winged · 0 legs'
                    : 'Limbless · 0 legs'
                  : rigType === 'skullcrawler'
                    ? '2 Forelimbs ONLY'
                    : `${meta.recommendedLegPairs * 2} legs`;
              return (
                <button
                  key={rigType}
                  type="button"
                  onClick={() => handleSelectSkeletonRig(rigType)}
                  className={`rounded-md border p-3 text-left transition-all ${
                    active
                      ? 'border-amber-400/75 bg-[#272a30] shadow-sm'
                      : 'border-[#2e3138] bg-[#18191c]/75 hover:border-zinc-500'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[12px] font-semibold text-zinc-100">{meta.label}</span>
                    <span
                      className={`rounded px-1.5 py-0.5 font-mono text-[10px] ${
                        active
                          ? 'bg-amber-500/20 text-amber-200 border border-amber-500/40'
                          : 'bg-[#14161a] text-zinc-400 border border-[#2e3138]'
                      }`}
                    >
                      {legLabel}
                    </span>
                  </div>
                  <div className="mt-0.5 text-[11px] font-medium text-cyan-300/90">
                    {meta.subtitle}
                  </div>
                  <p className="mt-1 text-[10px] text-zinc-400 leading-snug">{meta.description}</p>
                </button>
              );
            })}
          </div>

          {/* Unified Scale & Locomotion Tuning Sliders */}
          <div className="grid grid-cols-1 gap-3.5 rounded-md border border-[#2e3138] bg-[#18191c]/70 p-3.5 md:grid-cols-2 lg:grid-cols-3">
            <SliderField
              label="In-Game Scale (rigScale)"
              value={effectiveRig.rigScale}
              min={0.5}
              max={3.0}
              step={0.05}
              unit="×"
              accent="amber"
              hint="1:1 synced between In-Game Render and Rain World C# BodyChunks & sprites."
              onChange={(v) => updateLocomotionRig({ rigScale: Number(v.toFixed(2)) })}
            />
            <SliderField
              label="Stride / Arm Reach"
              value={effectiveRig.strideReach}
              min={0.6}
              max={2.0}
              step={0.05}
              unit="×"
              accent="cyan"
              hint="Controls forelimb hauling reach and stepping stride length."
              onChange={(v) => updateLocomotionRig({ strideReach: Number(v.toFixed(2)) })}
            />
            <SliderField
              label="Serpentine Undulation"
              value={effectiveRig.bodyUndulation}
              min={0}
              max={2.0}
              step={0.05}
              unit="×"
              accent="emerald"
              hint="Travelling lateral/S-wave motion across rear spine and whip-tail."
              onChange={(v) => updateLocomotionRig({ bodyUndulation: Number(v.toFixed(2)) })}
            />
            <SliderField
              label="Lunge / Vault Power"
              value={effectiveRig.lungePower}
              min={0.5}
              max={2.5}
              step={0.05}
              unit="×"
              accent="amber"
              hint="Scales hunt pounce impulse, double-arm bounds, and gap leaps."
              onChange={(v) => updateLocomotionRig({ lungePower: Number(v.toFixed(2)) })}
            />
            <SliderField
              label="Wall / Pole Climb Grip"
              value={effectiveRig.climbGrip}
              min={0}
              max={2.0}
              step={0.05}
              unit="×"
              accent="violet"
              hint="Strength of wall/beam claw-hauling traction on vertical surfaces."
              onChange={(v) => updateLocomotionRig({ climbGrip: Number(v.toFixed(2)) })}
            />
            <div className="flex items-center">
              <ToggleRow
                label="Wide-Jaw Snap on Hunt"
                description="Snaps open-jaw skull sprite & lunge bite-thrash during hunting strikes."
                checked={effectiveRig.jawSnapOnHunt}
                accent="amber"
                onChange={(checked) => updateLocomotionRig({ jawSnapOnHunt: checked })}
              />
            </div>
          </div>
        </div>
      </SectionCard>

      {/* Tier 1 CWT AI Hook Quick Card */}
      {tier === 'cwt-variant' && (
        <SectionCard
          title="Tier 1 CWT Variant AI Hook Behavior"
          subtitle={`Hooks ${cwtVariant.baseCreatureType} AI update loop without replacing vanilla ArtificialIntelligence.`}
          icon={<Sparkles className="h-4 w-4 text-amber-400" />}
        >
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            <ToggleRow
              label="Enable Custom Active Ability in AI Update"
              description="Runs cooldown-gated variant behavior when variant creature is conscious in-room."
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
              label="Watcher v1.11.8 Ripple Layer Guard"
              description="Skips targets on a different rippleLayer when ModManager.Watcher is active."
              checked={cwtVariant.watcherRippleCompat}
              accent="violet"
              onChange={(checked) =>
                mutateProject((d) => {
                  d.cwtVariant.watcherRippleCompat = checked;
                  return d;
                })
              }
            />
            <label className="space-y-1">
              <span className="text-[11px] font-medium text-zinc-400">Active Ability Archetype</span>
              <select
                value={cwtVariant.customAbilityPreset}
                onChange={(e) =>
                  mutateProject((d) => {
                    d.cwtVariant.customAbilityPreset = e.target.value as CwtAbilityPreset;
                    return d;
                  })
                }
                className="w-full rounded-md border border-[#2e3138] bg-[#18191c] px-2.5 py-1.5 text-[12px] text-zinc-100"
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
              onChange={(v) =>
                mutateProject((d) => {
                  d.cwtVariant.customAbilityCooldownTicks = v;
                  return d;
                })
              }
            />
          </div>
        </SectionCard>
      )}

      {/* PathFinder & Movement Summary */}
      <SectionCard
        title="PathFinder & Navigation Summary"
        subtitle="Selects the PathFinder module attached in ArtificialIntelligence constructor."
        icon={<Compass className="h-4 w-4 text-cyan-400" />}
        badge={
          <span className="rounded bg-cyan-500/15 px-2 py-0.5 font-mono text-[10px] text-cyan-300 border border-cyan-500/30">
            {PATHER_DETAILS[aiConfig.patherType].csharpClass}
          </span>
        }
      >
        <div className="grid grid-cols-1 gap-2.5 md:grid-cols-3">
          {PATHER_TYPES.map((pt) => {
            const info = PATHER_DETAILS[pt];
            const selected = aiConfig.patherType === pt;
            return (
              <button
                key={pt}
                type="button"
                onClick={() =>
                  mutateProject((d) => {
                    d.fisobsCreature.aiConfig.patherType = pt;
                    if (pt === 'FlierPather') {
                      d.fisobsCreature.creatureFormula.canFly = true;
                    }
                    return d;
                  })
                }
                className={`rounded-md border p-3 text-left transition-all ${
                  selected
                    ? 'border-cyan-400/70 bg-[#272a30]'
                    : 'border-[#2e3138] bg-[#18191c]/70 hover:border-zinc-600'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[12px] font-semibold text-zinc-100">{info.title}</span>
                  <code className="rounded bg-[#141518] px-1.5 py-0.5 text-[10px] text-cyan-300">
                    {info.csharpClass}
                  </code>
                </div>
                <p className="mt-1 text-[11px] text-zinc-400 leading-snug">{info.summary}</p>
              </button>
            );
          })}
        </div>

        {/* Live Movement Summary Pill Strip */}
        <div className="mt-3 flex flex-wrap items-center gap-2 rounded-md border border-[#2e3138] bg-[#18191c]/70 px-3 py-2 text-[11px]">
          <span className="font-medium text-zinc-400">Active Movement Summary:</span>
          <span className="rounded bg-emerald-500/15 px-2 py-0.5 text-emerald-300 border border-emerald-500/30">
            {allowedTiles.length}/8 Tiles Allowed ({allowedTiles.map(([k]) => k).join(', ') || 'None'})
          </span>
          <span className="rounded bg-cyan-500/15 px-2 py-0.5 text-cyan-300 border border-cyan-500/30">
            {allowedConns.length}/15 Connections Allowed
          </span>
          <span className="rounded bg-zinc-800 px-2 py-0.5 text-zinc-300 border border-[#2e3138]">
            Water: {fisobsCreature.waterRelationship}
          </span>
          <span className="rounded bg-zinc-800 px-2 py-0.5 text-zinc-300 border border-[#2e3138]">
            CanFly: {creatureFormula.canFly ? 'true' : 'false'}
          </span>
        </div>
      </SectionCard>

      {/* 7 Rain World AI Trackers */}
      <SectionCard
        title="ArtificialIntelligence Tracker Modules"
        subtitle="Enable and tune standard Rain World AIModule trackers registered via AddModule(...) inside your AI class."
        icon={<Brain className="h-4 w-4 text-cyan-400" />}
        badge={
          <span className="rounded-full bg-[#272a30] px-2 py-0.5 text-[10px] font-medium text-zinc-300 border border-[#3a3e48]">
            {enabledTrackersCount} / 7 Active
          </span>
        }
      >
        <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
          {/* 1. PreyTracker */}
          <div className="rounded-md border border-[#2e3138] bg-[#18191c]/75 p-3 space-y-2.5">
            <ToggleRow
              label="PreyTracker"
              description="Tracks edible/hunted creatures from Relationships and exposes MostAttractivePrey."
              checked={trackers.PreyTracker.enabled}
              badge={<Crosshair className="h-3.5 w-3.5 text-rose-400" />}
              onChange={(checked) =>
                mutateProject((d) => {
                  d.fisobsCreature.aiConfig.trackers.PreyTracker.enabled = checked;
                  return d;
                })
              }
            />
            {trackers.PreyTracker.enabled && (
              <div className="space-y-2.5 px-1">
                <div className="grid grid-cols-2 gap-3">
                  <SliderField
                    label="Max Tracked"
                    value={trackers.PreyTracker.maxTracked}
                    min={1}
                    max={12}
                    step={1}
                    onChange={(v) =>
                      mutateProject((d) => {
                        d.fisobsCreature.aiConfig.trackers.PreyTracker.maxTracked = Math.round(v);
                        return d;
                      })
                    }
                  />
                  <SliderField
                    label="Forget Time"
                    value={trackers.PreyTracker.forgetTime}
                    min={40}
                    max={1200}
                    step={20}
                    unit="t"
                    onChange={(v) =>
                      mutateProject((d) => {
                        d.fisobsCreature.aiConfig.trackers.PreyTracker.forgetTime = Math.round(v);
                        return d;
                      })
                    }
                  />
                </div>
                <SliderField
                  label="Fringe Pos Standard"
                  value={trackers.PreyTracker.fringePosStandard}
                  min={0}
                  max={1}
                  step={0.05}
                  hint="How aggressively prey pathing evaluates fringe tiles near unreachable prey."
                  onChange={(v) =>
                    mutateProject((d) => {
                      d.fisobsCreature.aiConfig.trackers.PreyTracker.fringePosStandard = v;
                      return d;
                    })
                  }
                />
                <ToggleRow
                  label="Give Up On Unreachable Prey"
                  checked={trackers.PreyTracker.giveUpOnUnreachable}
                  onChange={(checked) =>
                    mutateProject((d) => {
                      d.fisobsCreature.aiConfig.trackers.PreyTracker.giveUpOnUnreachable = checked;
                      return d;
                    })
                  }
                />
              </div>
            )}
          </div>

          {/* 2. ThreatTracker */}
          <div className="rounded-md border border-[#2e3138] bg-[#18191c]/75 p-3 space-y-2.5">
            <ToggleRow
              label="ThreatTracker"
              description="Scores nearby predators & danger tiles to compute escape vectors via MostThreateningCreature."
              checked={trackers.ThreatTracker.enabled}
              badge={<ShieldAlert className="h-3.5 w-3.5 text-amber-400" />}
              accent="amber"
              onChange={(checked) =>
                mutateProject((d) => {
                  d.fisobsCreature.aiConfig.trackers.ThreatTracker.enabled = checked;
                  return d;
                })
              }
            />
            {trackers.ThreatTracker.enabled && (
              <div className="space-y-2.5 px-1">
                <div className="grid grid-cols-2 gap-3">
                  <SliderField
                    label="Max Tracked"
                    value={trackers.ThreatTracker.maxTracked}
                    min={1}
                    max={12}
                    step={1}
                    accent="amber"
                    onChange={(v) =>
                      mutateProject((d) => {
                        d.fisobsCreature.aiConfig.trackers.ThreatTracker.maxTracked = Math.round(v);
                        return d;
                      })
                    }
                  />
                  <SliderField
                    label="Forget Time"
                    value={trackers.ThreatTracker.forgetTime}
                    min={40}
                    max={1200}
                    step={20}
                    unit="t"
                    accent="amber"
                    onChange={(v) =>
                      mutateProject((d) => {
                        d.fisobsCreature.aiConfig.trackers.ThreatTracker.forgetTime = Math.round(v);
                        return d;
                      })
                    }
                  />
                </div>
                <ToggleRow
                  label="Accessibility Consideration"
                  description="Weighs whether a threat can actually path to this creature's tile."
                  checked={trackers.ThreatTracker.accessibilityConsideration}
                  accent="amber"
                  onChange={(checked) =>
                    mutateProject((d) => {
                      d.fisobsCreature.aiConfig.trackers.ThreatTracker.accessibilityConsideration =
                        checked;
                      return d;
                    })
                  }
                />
              </div>
            )}
          </div>

          {/* 3. NoiseTracker */}
          <div className="rounded-md border border-[#2e3138] bg-[#18191c]/75 p-3 space-y-2.5">
            <ToggleRow
              label="NoiseTracker"
              description="Listens to InGameNoise events (rock throws, footsteps, calls) and alerts AI to investigate."
              checked={trackers.NoiseTracker.enabled}
              badge={<Ear className="h-3.5 w-3.5 text-cyan-400" />}
              onChange={(checked) =>
                mutateProject((d) => {
                  d.fisobsCreature.aiConfig.trackers.NoiseTracker.enabled = checked;
                  return d;
                })
              }
            />
            {trackers.NoiseTracker.enabled && (
              <div className="space-y-2.5 px-1">
                <div className="grid grid-cols-2 gap-3">
                  <SliderField
                    label="Max Tracked Noises"
                    value={trackers.NoiseTracker.maxTracked}
                    min={1}
                    max={12}
                    step={1}
                    onChange={(v) =>
                      mutateProject((d) => {
                        d.fisobsCreature.aiConfig.trackers.NoiseTracker.maxTracked = Math.round(v);
                        return d;
                      })
                    }
                  />
                  <SliderField
                    label="Hearing Skill"
                    value={trackers.NoiseTracker.hearingSkill}
                    min={0.1}
                    max={3}
                    step={0.1}
                    onChange={(v) =>
                      mutateProject((d) => {
                        d.fisobsCreature.aiConfig.trackers.NoiseTracker.hearingSkill = v;
                        return d;
                      })
                    }
                  />
                </div>
                <ToggleRow
                  label="Ignore Seen Noises"
                  description="Skips noise alerts whose source is already inside visual line of sight."
                  checked={trackers.NoiseTracker.ignoreSeenNoises}
                  onChange={(checked) =>
                    mutateProject((d) => {
                      d.fisobsCreature.aiConfig.trackers.NoiseTracker.ignoreSeenNoises = checked;
                      return d;
                    })
                  }
                />
              </div>
            )}
          </div>

          {/* 4. FriendTracker */}
          <div className="rounded-md border border-[#2e3138] bg-[#18191c]/75 p-3 space-y-2.5">
            <ToggleRow
              label="FriendTracker"
              description="Follows tamed Slugcats or pack allies, using CreatureFormula.tameDifficulty for gift bonding."
              checked={trackers.FriendTracker.enabled}
              badge={<Heart className="h-3.5 w-3.5 text-emerald-400" />}
              accent="emerald"
              onChange={(checked) =>
                mutateProject((d) => {
                  d.fisobsCreature.aiConfig.trackers.FriendTracker.enabled = checked;
                  return d;
                })
              }
            />
            {trackers.FriendTracker.enabled && (
              <div className="space-y-2.5 px-1">
                <SliderField
                  label="Desired Follow Distance"
                  value={trackers.FriendTracker.desiredDistance}
                  min={40}
                  max={400}
                  step={10}
                  unit="px"
                  accent="emerald"
                  onChange={(v) =>
                    mutateProject((d) => {
                      d.fisobsCreature.aiConfig.trackers.FriendTracker.desiredDistance = v;
                      return d;
                    })
                  }
                />
                <ToggleRow
                  label="Enable Feeding / Taming Bond"
                  description={`Linked tame difficulty: ${creatureFormula.tameDifficulty.toFixed(1)} (editable in Stats).`}
                  checked={trackers.FriendTracker.tamingEnabled}
                  accent="emerald"
                  onChange={(checked) =>
                    mutateProject((d) => {
                      d.fisobsCreature.aiConfig.trackers.FriendTracker.tamingEnabled = checked;
                      return d;
                    })
                  }
                />
              </div>
            )}
          </div>

          {/* 5. RainTracker */}
          <div className="rounded-md border border-[#2e3138] bg-[#18191c]/75 p-3 space-y-2.5">
            <ToggleRow
              label="RainTracker"
              description="Monitors RainCycle countdown and urges AI back to its spawn den before lethal downpour."
              checked={trackers.RainTracker.enabled}
              badge={<CloudRain className="h-3.5 w-3.5 text-sky-400" />}
              onChange={(checked) =>
                mutateProject((d) => {
                  d.fisobsCreature.aiConfig.trackers.RainTracker.enabled = checked;
                  return d;
                })
              }
            />
            {trackers.RainTracker.enabled && (
              <div className="px-1">
                <SliderField
                  label="Shelter Seek Urgency"
                  value={trackers.RainTracker.shelterSeekUrgency}
                  min={0}
                  max={1}
                  step={0.05}
                  hint="Higher urgency causes retreat earlier in the cycle."
                  onChange={(v) =>
                    mutateProject((d) => {
                      d.fisobsCreature.aiConfig.trackers.RainTracker.shelterSeekUrgency = v;
                      return d;
                    })
                  }
                />
              </div>
            )}
          </div>

          {/* 6. ItemTracker */}
          <div className="rounded-md border border-[#2e3138] bg-[#18191c]/75 p-3 space-y-2.5">
            <ToggleRow
              label="ItemTracker"
              description="Tracks carryable objects (spears, pearls, fruit) in-room for hoarding, feeding, or tool pickup."
              checked={trackers.ItemTracker.enabled}
              badge={<Package className="h-3.5 w-3.5 text-violet-400" />}
              accent="violet"
              onChange={(checked) =>
                mutateProject((d) => {
                  d.fisobsCreature.aiConfig.trackers.ItemTracker.enabled = checked;
                  return d;
                })
              }
            />
            {trackers.ItemTracker.enabled && (
              <div className="space-y-2 px-1">
                <SliderField
                  label="Max Tracked Items"
                  value={trackers.ItemTracker.maxTracked}
                  min={1}
                  max={12}
                  step={1}
                  accent="violet"
                  onChange={(v) =>
                    mutateProject((d) => {
                      d.fisobsCreature.aiConfig.trackers.ItemTracker.maxTracked = Math.round(v);
                      return d;
                    })
                  }
                />
                <div className="grid grid-cols-2 gap-2">
                  <ToggleRow
                    label="See Through Walls"
                    checked={trackers.ItemTracker.seeThroughWalls}
                    accent="violet"
                    onChange={(checked) =>
                      mutateProject((d) => {
                        d.fisobsCreature.aiConfig.trackers.ItemTracker.seeThroughWalls = checked;
                        return d;
                      })
                    }
                  />
                  <ToggleRow
                    label="Stop Tracking Carried"
                    checked={trackers.ItemTracker.stopTrackingCarried}
                    accent="violet"
                    onChange={(checked) =>
                      mutateProject((d) => {
                        d.fisobsCreature.aiConfig.trackers.ItemTracker.stopTrackingCarried =
                          checked;
                        return d;
                      })
                    }
                  />
                </div>
              </div>
            )}
          </div>

          {/* 7. StuckTracker */}
          <div className="rounded-md border border-[#2e3138] bg-[#18191c]/75 p-3 space-y-2.5 lg:col-span-2">
            <ToggleRow
              label="StuckTracker"
              description="Detects wedged bodyChunks in narrow corridors/slopes and triggers an unstuck velocity impulse."
              checked={trackers.StuckTracker.enabled}
              badge={<RefreshCw className="h-3.5 w-3.5 text-amber-400" />}
              accent="amber"
              onChange={(checked) =>
                mutateProject((d) => {
                  d.fisobsCreature.aiConfig.trackers.StuckTracker.enabled = checked;
                  return d;
                })
              }
            />
            {trackers.StuckTracker.enabled && (
              <div className="grid grid-cols-1 gap-3 px-1 sm:grid-cols-2">
                <SliderField
                  label="Min Stuck Ticks"
                  value={trackers.StuckTracker.minStuckTicks}
                  min={20}
                  max={600}
                  step={10}
                  unit="t"
                  accent="amber"
                  displayValue={`${(trackers.StuckTracker.minStuckTicks / 40).toFixed(1)}s`}
                  onChange={(v) =>
                    mutateProject((d) => {
                      d.fisobsCreature.aiConfig.trackers.StuckTracker.minStuckTicks = Math.round(v);
                      return d;
                    })
                  }
                />
                <SliderField
                  label="Unstuck Burst Force"
                  value={trackers.StuckTracker.unstuckBurstForce}
                  min={0.5}
                  max={12}
                  step={0.5}
                  accent="amber"
                  onChange={(v) =>
                    mutateProject((d) => {
                      d.fisobsCreature.aiConfig.trackers.StuckTracker.unstuckBurstForce = v;
                      return d;
                    })
                  }
                />
              </div>
            )}
          </div>
        </div>
      </SectionCard>

      {/* Rain World v1.11.8 / Watcher Compatibility Panel */}
      <SectionCard
        title="Rain World v1.11.8 / Watcher Compatibility & Pathing Safety"
        subtitle="Guards AI sensors and off-thread RoomPreparer pathing against Watcher DLC v1.5 runtime regressions."
        icon={<Radio className="h-4 w-4 text-violet-400" />}
        badge={
          <span className="rounded bg-violet-500/15 px-2 py-0.5 text-[10px] font-semibold text-violet-300 border border-violet-500/30">
            v1.11.8 Verified
          </span>
        }
      >
        <div className="space-y-3">
          <ToggleRow
            label="Watcher Ripple Compatibility"
            description="Emits ModManager.Watcher && creature.IsSameRippleLayer(target.rippleLayer) checks in AI targeting & perception so creatures never attack across phased Ripple planes."
            checked={aiConfig.watcherRippleCompat}
            accent="violet"
            badge={
              <span className="rounded bg-violet-500/15 px-1.5 py-0.5 text-[10px] text-violet-300">
                Recommended
              </span>
            }
            onChange={(checked) =>
              mutateProject((d) => {
                d.fisobsCreature.aiConfig.watcherRippleCompat = checked;
                return d;
              })
            }
          />

          <ToggleRow
            label="IL.RoomPreparer.UpdateThread Pathing Guard"
            description="Generates guarded ILCursor.TryGotoNext boilerplate (never unchecked GotoNext) to keep custom PreBakedPathing safe on RoomPreparer's background worker thread."
            checked={aiConfig.roomPreparerPathingGuard}
            accent="amber"
            badge={
              <span className="rounded bg-amber-500/15 px-1.5 py-0.5 text-[10px] text-amber-300">
                Guarded TryGotoNext
              </span>
            }
            onChange={(checked) =>
              mutateProject((d) => {
                d.fisobsCreature.aiConfig.roomPreparerPathingGuard = checked;
                return d;
              })
            }
          />

          {aiConfig.roomPreparerPathingGuard && (
            <div className="flex items-start gap-2 rounded-md border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-[11px] text-amber-200">
              <AlertTriangle className="h-3.5 w-3.5 shrink-0 mt-0.5 text-amber-400" />
              <span>
                <code className="font-mono">RoomPreparer.UpdateThread</code> executes off the Unity
                Main Thread. The generated IL hook strictly uses{' '}
                <code className="font-mono">ILCursor.TryGotoNext</code> with a graceful log fallback
                and avoids all <code className="font-mono">UnityEngine</code> main-thread calls.
              </span>
            </div>
          )}

          <div className="flex items-center gap-2 text-[11px] text-zinc-400 pt-1">
            <Flame className="h-3.5 w-3.5 text-cyan-400 shrink-0" />
            <span>
              All generated plugins also guard <code className="font-mono text-zinc-300">OnModsInit</code>{' '}
              with <code className="font-mono text-zinc-300">_isInit</code> +{' '}
              <code className="font-mono text-zinc-300">try/catch</code> and call{' '}
              <code className="font-mono text-zinc-300">.Unregister()</code> on custom{' '}
              <code className="font-mono text-zinc-300">ExtEnum</code> types in{' '}
              <code className="font-mono text-zinc-300">OnModsDisabled</code>.
            </span>
          </div>
        </div>
      </SectionCard>
    </div>
  );
}
