import { useMemo, useState } from 'react';
import {
  ArrowLeftRight,
  Info,
  Network,
  Plus,
  Search,
  Sparkles,
  Trash2,
} from 'lucide-react';
import {
  CREATURE_CATALOG_BY_ID,
  GRABABILITY_VALUES,
  RELATIONSHIP_META,
  RELATIONSHIP_TYPES,
} from '@shared/constants';
import type {
  CreatureRelationshipEntry,
  CreatureRelationshipsConfig,
  GrababilityType,
  RelationshipType,
} from '@shared/types';
import { useStudioStore } from '../../store/useStudioStore';
import {
  CreatureSelect,
  EmptyProjectState,
  SectionCard,
  SliderField,
  ToggleRow,
} from './EditorPrimitives';

interface RelationshipPreset {
  id: string;
  label: string;
  description: string;
  data: CreatureRelationshipsConfig;
}

const RELATIONSHIP_PRESETS: RelationshipPreset[] = [
  {
    id: 'apex-predator',
    label: 'Apex Predator',
    description: 'Hunts Slugcats, Lizards, and Scavengers; feared across the ecosystem.',
    data: {
      outgoing: [
        { target: 'Slugcat', type: 'Eats', intensity: 1.0 },
        { target: 'LizardTemplate', type: 'Eats', intensity: 0.85 },
        { target: 'Scavenger', type: 'Eats', intensity: 0.9 },
        { target: 'LanternMouse', type: 'Eats', intensity: 0.7 },
        { target: 'DaddyLongLegs', type: 'Afraid', intensity: 0.75 },
      ],
      incoming: [
        { target: 'LizardTemplate', type: 'Afraid', intensity: 0.85 },
        { target: 'Scavenger', type: 'Afraid', intensity: 0.9 },
        { target: 'LanternMouse', type: 'Afraid', intensity: 1.0 },
        { target: 'Vulture', type: 'Attacks', intensity: 0.6 },
      ],
    },
  },
  {
    id: 'skittish-prey',
    label: 'Skittish Prey',
    description: 'Flees almost all carnivores while feeding on small flies/grubs.',
    data: {
      outgoing: [
        { target: 'Fly', type: 'Eats', intensity: 0.85 },
        { target: 'LizardTemplate', type: 'Afraid', intensity: 0.95 },
        { target: 'Vulture', type: 'Afraid', intensity: 1.0 },
        { target: 'BigSpider', type: 'Afraid', intensity: 0.9 },
        { target: 'Scavenger', type: 'Uncomfortable', intensity: 0.5 },
        { target: 'Slugcat', type: 'Afraid', intensity: 0.6 },
      ],
      incoming: [
        { target: 'LizardTemplate', type: 'Eats', intensity: 0.9 },
        { target: 'Vulture', type: 'Eats', intensity: 0.8 },
        { target: 'BigSpider', type: 'Eats', intensity: 0.85 },
      ],
    },
  },
  {
    id: 'territorial-pack',
    label: 'Territorial Pack',
    description: 'Cooperates with pack kin and aggressively drives out rival predators.',
    data: {
      outgoing: [
        { target: 'YellowLizard', type: 'Pack', intensity: 0.85 },
        { target: 'Slugcat', type: 'Attacks', intensity: 0.8 },
        { target: 'Scavenger', type: 'Antagonizes', intensity: 0.75 },
        { target: 'CicadaA', type: 'Eats', intensity: 0.7 },
        { target: 'Vulture', type: 'Afraid', intensity: 0.8 },
      ],
      incoming: [
        { target: 'YellowLizard', type: 'Pack', intensity: 0.85 },
        { target: 'Vulture', type: 'Eats', intensity: 0.75 },
        { target: 'RedLizard', type: 'Attacks', intensity: 0.85 },
      ],
    },
  },
  {
    id: 'passive-grazer',
    label: 'Passive Grazer',
    description: 'Calm, playful herbivore/omnivore that stays peaceful unless hunted.',
    data: {
      outgoing: [
        { target: 'Slugcat', type: 'PlaysWith', intensity: 0.65 },
        { target: 'LanternMouse', type: 'PlaysWith', intensity: 0.5 },
        { target: 'CicadaA', type: 'Ignores', intensity: 0.0 },
        { target: 'LizardTemplate', type: 'Afraid', intensity: 0.85 },
        { target: 'Vulture', type: 'Afraid', intensity: 0.95 },
      ],
      incoming: [
        { target: 'LizardTemplate', type: 'Eats', intensity: 0.65 },
        { target: 'Scavenger', type: 'Ignores', intensity: 0.0 },
      ],
    },
  },
  {
    id: 'scavenger-ally',
    label: 'Scavenger Ally',
    description: 'Dynamic social bond with Scavengers and Slugcats; fights off Lizards.',
    data: {
      outgoing: [
        { target: 'Scavenger', type: 'Pack', intensity: 0.8 },
        { target: 'Slugcat', type: 'SocialDependent', intensity: 0.9 },
        { target: 'LizardTemplate', type: 'Attacks', intensity: 0.75 },
        { target: 'Overseer', type: 'PlaysWith', intensity: 0.5 },
        { target: 'Vulture', type: 'Afraid', intensity: 0.85 },
      ],
      incoming: [
        { target: 'Scavenger', type: 'Pack', intensity: 0.8 },
        { target: 'LizardTemplate', type: 'Eats', intensity: 0.8 },
        { target: 'ScavengerElite', type: 'Pack', intensity: 0.7 },
      ],
    },
  },
];

export function RelationshipMatrix() {
  const activeProject = useStudioStore((s) => s.activeProject);
  const mutateProject = useStudioStore((s) => s.mutateProject);

  const [direction, setDirection] = useState<'outgoing' | 'incoming'>('outgoing');
  const [searchQuery, setSearchQuery] = useState('');
  const [groupFilter, setGroupFilter] = useState<'All' | 'Vanilla' | 'Downpour' | 'Watcher'>('All');
  const [typeFilter, setTypeFilter] = useState<'All' | RelationshipType>('All');

  const [newTarget, setNewTarget] = useState('Slugcat');
  const [newType, setNewType] = useState<RelationshipType>('Eats');
  const [newIntensity, setNewIntensity] = useState(0.8);

  const relationships = activeProject?.fisobsCreature.relationships;

  const filteredList = useMemo(() => {
    const list = relationships?.[direction] ?? [];
    const q = searchQuery.trim().toLowerCase();
    return list
      .map((entry, originalIndex) => ({ entry, originalIndex }))
      .filter(({ entry }) => {
        if (typeFilter !== 'All' && entry.type !== typeFilter) return false;
        const catalog = CREATURE_CATALOG_BY_ID[entry.target];
        if (groupFilter !== 'All') {
          if (!catalog || catalog.group !== groupFilter) return false;
        }
        if (q) {
          const hay = `${entry.target} ${catalog?.label ?? ''} ${entry.type}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      });
  }, [relationships, direction, searchQuery, groupFilter, typeFilter]);

  // Summary buckets for the SVG radial relationship graph
  const graphNodes = useMemo(() => {
    if (!relationships) return [];
    interface RadialNode {
      key: string;
      target: string;
      label: string;
      role: 'prey' | 'predator' | 'ally' | 'other';
      type: RelationshipType;
      intensity: number;
      direction: 'outgoing' | 'incoming';
      color: string;
    }

    const nodes: RadialNode[] = [];
    for (const e of relationships.outgoing) {
      const role =
        e.type === 'Eats' || e.type === 'Attacks' || e.type === 'Antagonizes'
          ? 'prey'
          : e.type === 'Afraid' || e.type === 'Uncomfortable' || e.type === 'StayOutOfWay'
            ? 'predator'
            : e.type === 'Pack' || e.type === 'PlaysWith' || e.type === 'SocialDependent'
              ? 'ally'
              : 'other';
      nodes.push({
        key: `out-${e.target}-${e.type}`,
        target: e.target,
        label: CREATURE_CATALOG_BY_ID[e.target]?.label ?? e.target,
        role,
        type: e.type,
        intensity: e.intensity,
        direction: 'outgoing',
        color: RELATIONSHIP_META[e.type].color,
      });
    }
    for (const e of relationships.incoming) {
      if (nodes.some((n) => n.target === e.target)) continue;
      const role =
        e.type === 'Eats' || e.type === 'Attacks'
          ? 'predator'
          : e.type === 'Afraid'
            ? 'prey'
            : e.type === 'Pack' || e.type === 'PlaysWith'
              ? 'ally'
              : 'other';
      nodes.push({
        key: `in-${e.target}-${e.type}`,
        target: e.target,
        label: CREATURE_CATALOG_BY_ID[e.target]?.label ?? e.target,
        role,
        type: e.type,
        intensity: e.intensity,
        direction: 'incoming',
        color: RELATIONSHIP_META[e.type].color,
      });
    }

    return nodes.sort((a, b) => b.intensity - a.intensity).slice(0, 10);
  }, [relationships]);

  if (!activeProject || !relationships) {
    return <EmptyProjectState />;
  }

  const { tier, fisobsItem, cwtVariant } = activeProject;

  const addEntry = () => {
    if (!newTarget) return;
    mutateProject((draft) => {
      const list = draft.fisobsCreature.relationships[direction];
      const existingIdx = list.findIndex((r) => r.target === newTarget);
      const entry: CreatureRelationshipEntry = {
        target: newTarget,
        type: newType,
        intensity: Number(newIntensity.toFixed(2)),
      };
      if (existingIdx >= 0) {
        list[existingIdx] = entry;
      } else {
        list.unshift(entry);
      }
      return draft;
    });
  };

  const updateEntry = (idx: number, patch: Partial<CreatureRelationshipEntry>) => {
    mutateProject((draft) => {
      const list = draft.fisobsCreature.relationships[direction];
      if (!list[idx]) return draft;
      list[idx] = { ...list[idx], ...patch };
      return draft;
    });
  };

  const removeEntry = (idx: number) => {
    mutateProject((draft) => {
      draft.fisobsCreature.relationships[direction].splice(idx, 1);
      return draft;
    });
  };

  const applyPreset = (preset: RelationshipPreset) => {
    mutateProject((draft) => {
      draft.fisobsCreature.relationships = structuredClone(preset.data);
      return draft;
    });
  };

  // Tier 3 Fisob Item Dedicated Scavenger & Player Interaction Summary
  if (tier === 'fisobs-item') {
    return (
      <div className="h-full overflow-y-auto px-5 py-4 space-y-4">
        <div className="flex items-start gap-2.5 rounded-lg border border-violet-500/35 bg-violet-500/10 px-4 py-3 text-[12px] text-violet-100">
          <Info className="h-4 w-4 shrink-0 mt-0.5 text-violet-300" />
          <div>
            <p className="font-semibold">Tier 3 Fisobs Carryable Item — ItemProperties Matrix</p>
            <p className="mt-0.5 text-[11px] text-violet-200/80">
              Carryable items do not have a <code className="font-mono">CreatureTemplate</code>{' '}
              predator/prey matrix. Instead, Rain World routes creature interactions through{' '}
              <code className="font-mono">Fisobs.Properties.ItemProperties</code> (Scavenger trade
              valuation, weapon scoring, Player grabability &amp; nourishment).
            </p>
          </div>
        </div>

        <SectionCard
          title="Scavenger & Player Interaction Summary"
          subtitle="Live evaluation of how Scavengers and Slugcats react to this item in Story & Sandbox."
          icon={<Network className="h-4 w-4 text-violet-400" />}
        >
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <div className="space-y-3 rounded-md border border-[#2e3138] bg-[#18191c]/70 p-3.5">
              <h4 className="text-[12px] font-semibold text-zinc-200">Scavenger AI Valuation</h4>
              <SliderField
                label="Trade / Collect Score (Pearl = 10)"
                value={fisobsItem.scavCollectScore}
                min={0}
                max={15}
                step={1}
                accent="violet"
                hint="Scavengers pick up & trade items with score > 0."
                onChange={(v) =>
                  mutateProject((d) => {
                    d.fisobsItem.scavCollectScore = Math.round(v);
                    return d;
                  })
                }
              />
              <SliderField
                label="Weapon Pickup Score (Spear = 3)"
                value={fisobsItem.scavWeaponPickupScore}
                min={0}
                max={15}
                step={1}
                accent="amber"
                onChange={(v) =>
                  mutateProject((d) => {
                    d.fisobsItem.scavWeaponPickupScore = Math.round(v);
                    return d;
                  })
                }
              />
              <SliderField
                label="Weapon Combat Use Score"
                value={fisobsItem.scavWeaponUseScore}
                min={0}
                max={15}
                step={1}
                accent="amber"
                onChange={(v) =>
                  mutateProject((d) => {
                    d.fisobsItem.scavWeaponUseScore = Math.round(v);
                    return d;
                  })
                }
              />
            </div>

            <div className="space-y-3 rounded-md border border-[#2e3138] bg-[#18191c]/70 p-3.5">
              <h4 className="text-[12px] font-semibold text-zinc-200">
                Slugcat &amp; Combat Handling
              </h4>
              <label className="block space-y-1">
                <span className="text-[11px] text-zinc-400">Player Grabability</span>
                <select
                  value={fisobsItem.grabability}
                  onChange={(e) =>
                    mutateProject((d) => {
                      d.fisobsItem.grabability = e.target.value as GrababilityType;
                      return d;
                    })
                  }
                  className="w-full rounded border border-[#2e3138] bg-[#1f2126] px-2.5 py-1.5 text-[12px] text-zinc-100"
                >
                  {GRABABILITY_VALUES.map((g) => (
                    <option key={g} value={g}>
                      {g}
                    </option>
                  ))}
                </select>
              </label>
              <ToggleRow
                label="Treated as Lethal Weapon"
                description="Scavengers treat holding this item as armed threat when evaluating reputation."
                checked={fisobsItem.lethalWeapon}
                accent="amber"
                onChange={(checked) =>
                  mutateProject((d) => {
                    d.fisobsItem.lethalWeapon = checked;
                    return d;
                  })
                }
              />
              <ToggleRow
                label="Throwable by Player"
                description="Enables standard Rain World throw velocity & impact collision hooks."
                checked={fisobsItem.throwable}
                accent="cyan"
                onChange={(checked) =>
                  mutateProject((d) => {
                    d.fisobsItem.throwable = checked;
                    return d;
                  })
                }
              />
              <ToggleRow
                label="Edible Food Source"
                description={`Provides ${fisobsItem.foodPoints} pip(s) (${fisobsItem.foodPoints * 4} quarter-pips) over ${fisobsItem.bites} bite(s).`}
                checked={fisobsItem.edible}
                accent="emerald"
                onChange={(checked) =>
                  mutateProject((d) => {
                    d.fisobsItem.edible = checked;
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

  return (
    <div className="h-full overflow-y-auto px-5 py-4 space-y-4">
      {tier === 'cwt-variant' && (
        <div className="flex items-start gap-2.5 rounded-lg border border-amber-500/30 bg-amber-500/10 px-4 py-2.5 text-[12px] text-amber-100">
          <Info className="h-4 w-4 shrink-0 mt-0.5 text-amber-400" />
          <div>
            <span className="font-semibold">Tier 1 CWT Variant Mode:</span> inherits base{' '}
            <code className="font-mono text-amber-200">{cwtVariant.baseCreatureType}</code> vanilla
            relationships by default. Entries configured here serve as relationship override design
            notes and transfer immediately if you promote this creature to Tier 2 Fisobs Critob.
          </div>
        </div>
      )}

      {/* Top Row: Radial Visual Graph + Quick Ecosystem Presets */}
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
        {/* Radial SVG Summary Graph */}
        <SectionCard
          title="Ecosystem Relationship Web"
          subtitle="Strongest outgoing & incoming relationships by intensity."
          icon={<Network className="h-4 w-4 text-cyan-400" />}
          className="xl:col-span-5"
        >
          <div className="flex flex-col items-center">
            <svg
              viewBox="-180 -125 360 250"
              className="h-[225px] w-full max-w-[380px] select-none rounded-md border border-[#2e3138] bg-[#141518]"
            >
              {/* Concentric rings */}
              <circle cx="0" cy="0" r="92" fill="none" stroke="#262930" strokeDasharray="3 3" />
              <circle cx="0" cy="0" r="56" fill="none" stroke="#22252b" strokeDasharray="2 4" />

              {/* Edges & satellite nodes */}
              {graphNodes.map((node, i) => {
                const angle = (i / Math.max(1, graphNodes.length)) * Math.PI * 2 - Math.PI / 2;
                const dist = 62 + node.intensity * 36;
                const nx = Math.cos(angle) * dist;
                const ny = Math.sin(angle) * dist;
                const labelX = Math.cos(angle) * (dist + 16);
                const labelY = Math.sin(angle) * (dist + 14);
                const anchor =
                  Math.abs(Math.cos(angle)) < 0.25
                    ? 'middle'
                    : Math.cos(angle) > 0
                      ? 'start'
                      : 'end';

                return (
                  <g key={node.key}>
                    <line
                      x1="0"
                      y1="0"
                      x2={nx}
                      y2={ny}
                      stroke={node.color}
                      strokeOpacity={0.35 + node.intensity * 0.55}
                      strokeWidth={1.2 + node.intensity * 2.5}
                      strokeDasharray={node.direction === 'incoming' ? '4 2' : undefined}
                    />
                    <circle
                      cx={nx}
                      cy={ny}
                      r={4.5 + node.intensity * 3}
                      fill={node.color}
                      stroke="#141518"
                      strokeWidth="1.5"
                    />
                    <text
                      x={labelX}
                      y={labelY + 3}
                      textAnchor={anchor}
                      fill="#d4d4d8"
                      fontSize="9"
                      fontFamily="ui-sans-serif, system-ui, sans-serif"
                    >
                      {node.label.length > 14 ? `${node.label.slice(0, 13)}…` : node.label}
                    </text>
                  </g>
                );
              })}

              {/* Center creature node */}
              <circle
                cx="0"
                cy="0"
                r="22"
                fill={activeProject.anatomy.palette.bodyColor}
                stroke={activeProject.anatomy.palette.accentColor}
                strokeWidth="2.5"
              />
              <text
                x="0"
                y="3"
                textAnchor="middle"
                fill="#f4f4f5"
                fontSize="8.5"
                fontWeight="700"
              >
                {activeProject.name.slice(0, 9)}
              </text>
            </svg>

            {/* Legend */}
            <div className="mt-2.5 flex flex-wrap items-center justify-center gap-3 text-[10px] text-zinc-400">
              <span className="flex items-center gap-1">
                <span className="h-2 w-2 rounded-full bg-red-500" /> Hunts / Eats
              </span>
              <span className="flex items-center gap-1">
                <span className="h-2 w-2 rounded-full bg-yellow-500" /> Fears
              </span>
              <span className="flex items-center gap-1">
                <span className="h-2 w-2 rounded-full bg-emerald-500" /> Pack / Ally
              </span>
              <span className="flex items-center gap-1">
                <span className="inline-block w-4 border-t border-dashed border-zinc-400" />{' '}
                Incoming
              </span>
            </div>
          </div>
        </SectionCard>

        {/* Quick Ecosystem Presets + Quick Add */}
        <div className="xl:col-span-7 space-y-4">
          <SectionCard
            title="Ecosystem Archetype Presets"
            subtitle="Replace current relationship matrix with a verified Rain World behavioral template."
            icon={<Sparkles className="h-4 w-4 text-amber-400" />}
          >
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {RELATIONSHIP_PRESETS.map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => applyPreset(preset)}
                  className="rounded-md border border-[#2e3138] bg-[#18191c]/80 p-2.5 text-left transition-colors hover:border-cyan-500/50 hover:bg-[#23262d]"
                >
                  <div className="text-[12px] font-semibold text-zinc-100">{preset.label}</div>
                  <p className="mt-0.5 text-[10px] text-zinc-400 leading-snug">
                    {preset.description}
                  </p>
                </button>
              ))}
            </div>
          </SectionCard>

          {/* Quick Add Row */}
          <SectionCard
            title={`Quick-Add ${direction === 'outgoing' ? 'Outgoing' : 'Incoming'} Relationship`}
            subtitle={
              direction === 'outgoing'
                ? 'Define how YOUR creature treats the selected target.'
                : 'Define how the selected creature treats YOUR creature.'
            }
            icon={<Plus className="h-4 w-4 text-emerald-400" />}
          >
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-12 items-end">
              <div className="sm:col-span-4 space-y-1">
                <span className="text-[11px] text-zinc-400">Target Creature</span>
                <CreatureSelect value={newTarget} onChange={setNewTarget} compact />
              </div>
              <div className="sm:col-span-3 space-y-1">
                <span className="text-[11px] text-zinc-400">Relationship Type</span>
                <select
                  value={newType}
                  onChange={(e) => setNewType(e.target.value as RelationshipType)}
                  className="w-full rounded-md border border-[#2e3138] bg-[#18191c] px-2 py-1 text-[12px] text-zinc-100 focus:border-cyan-500/70 focus:outline-none"
                >
                  {RELATIONSHIP_TYPES.map((rt) => (
                    <option key={rt} value={rt}>
                      {RELATIONSHIP_META[rt].label}
                    </option>
                  ))}
                </select>
              </div>
              <div className="sm:col-span-3 space-y-1">
                <div className="flex justify-between text-[11px] text-zinc-400">
                  <span>Intensity</span>
                  <span className="font-mono tabular-nums text-zinc-200">
                    {newIntensity.toFixed(2)}
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.05}
                  value={newIntensity}
                  onChange={(e) => setNewIntensity(parseFloat(e.target.value))}
                  className="studio-slider w-full"
                />
              </div>
              <div className="sm:col-span-2">
                <button
                  type="button"
                  onClick={addEntry}
                  className="inline-flex w-full items-center justify-center gap-1 rounded-md border border-emerald-500/40 bg-emerald-500/20 px-2.5 py-1.5 text-[12px] font-medium text-emerald-200 hover:bg-emerald-500/30"
                >
                  <Plus className="h-3.5 w-3.5" /> Add
                </button>
              </div>
            </div>
          </SectionCard>
        </div>
      </div>

      {/* Main Matrix Table */}
      <SectionCard
        title="Creature Relationship Matrix"
        subtitle="Emitted inside Critob.EstablishRelationships() via Fisobs.Creatures.Relationships."
        icon={<ArrowLeftRight className="h-4 w-4 text-cyan-400" />}
        actions={
          <div className="flex items-center rounded-md border border-[#2e3138] bg-[#18191c] p-0.5 text-[11px]">
            <button
              type="button"
              onClick={() => setDirection('outgoing')}
              className={`rounded px-2.5 py-1 font-medium transition-colors ${
                direction === 'outgoing'
                  ? 'bg-cyan-500/20 text-cyan-200'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              Outgoing ({relationships.outgoing.length})
            </button>
            <button
              type="button"
              onClick={() => setDirection('incoming')}
              className={`rounded px-2.5 py-1 font-medium transition-colors ${
                direction === 'incoming'
                  ? 'bg-amber-500/20 text-amber-200'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              Incoming ({relationships.incoming.length})
            </button>
          </div>
        }
      >
        {/* Filter Controls */}
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <div className="relative min-w-[200px] flex-1">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-zinc-500" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Filter creatures or relationship type..."
              className="w-full rounded-md border border-[#2e3138] bg-[#18191c] py-1.5 pl-8 pr-2.5 text-[12px] text-zinc-100 placeholder:text-zinc-500 focus:border-cyan-500/70 focus:outline-none"
            />
          </div>

          <div className="flex items-center gap-1 rounded-md border border-[#2e3138] bg-[#18191c] p-0.5">
            {(['All', 'Vanilla', 'Downpour', 'Watcher'] as const).map((g) => (
              <button
                key={g}
                type="button"
                onClick={() => setGroupFilter(g)}
                className={`rounded px-2 py-1 text-[11px] font-medium transition-colors ${
                  groupFilter === g
                    ? 'bg-[#2e323c] text-zinc-100'
                    : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                {g}
              </button>
            ))}
          </div>

          <select
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value as 'All' | RelationshipType)}
            className="rounded-md border border-[#2e3138] bg-[#18191c] px-2.5 py-1.5 text-[11px] text-zinc-200 focus:border-cyan-500/70 focus:outline-none"
          >
            <option value="All">All Relationship Types</option>
            {RELATIONSHIP_TYPES.map((rt) => (
              <option key={rt} value={rt}>
                {RELATIONSHIP_META[rt].label}
              </option>
            ))}
          </select>
        </div>

        {/* Entries List */}
        {filteredList.length === 0 ? (
          <div className="rounded-md border border-dashed border-[#2e3138] py-8 text-center text-[12px] text-zinc-500">
            No {direction} relationships match the active filters. Use Quick-Add above or apply a
            preset.
          </div>
        ) : (
          <div className="space-y-1.5">
            {filteredList.map(({ entry, originalIndex }) => {
              const meta = RELATIONSHIP_META[entry.type];
              const catalog = CREATURE_CATALOG_BY_ID[entry.target];
              const fisobsCall =
                direction === 'outgoing'
                  ? `r.${meta.fisobsOutgoingMethod}(${entry.target}, ${entry.intensity.toFixed(2)}f)`
                  : `r.${meta.fisobsIncomingMethod}(${entry.target}, ${entry.intensity.toFixed(2)}f)`;

              return (
                <div
                  key={`${direction}-${entry.target}-${originalIndex}`}
                  className="grid grid-cols-1 gap-2.5 rounded-md border border-[#2e3138] bg-[#18191c]/80 px-3 py-2 sm:grid-cols-12 sm:items-center hover:border-zinc-600 transition-colors"
                >
                  {/* Creature Name */}
                  <div className="sm:col-span-3 min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span
                        className="h-2.5 w-2.5 rounded-full shrink-0"
                        style={{ backgroundColor: meta.color }}
                      />
                      <span className="font-medium text-zinc-100 truncate">
                        {catalog?.label ?? entry.target}
                      </span>
                    </div>
                    <div className="mt-0.5 flex items-center gap-1.5 text-[10px] text-zinc-500">
                      <span className="font-mono">{entry.target}</span>
                      {catalog && (
                        <span className="rounded bg-[#272a30] px-1 text-zinc-400">
                          {catalog.group}
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Relationship Type Selector */}
                  <div className="sm:col-span-3">
                    <select
                      value={entry.type}
                      onChange={(e) =>
                        updateEntry(originalIndex, {
                          type: e.target.value as RelationshipType,
                        })
                      }
                      style={{
                        borderColor: `${meta.color}55`,
                        backgroundColor: meta.badgeBg,
                        color: meta.color,
                      }}
                      className="w-full rounded border px-2 py-1 text-[12px] font-medium focus:outline-none"
                    >
                      {RELATIONSHIP_TYPES.map((rt) => (
                        <option
                          key={rt}
                          value={rt}
                          className="bg-[#18191c] text-zinc-100"
                        >
                          {RELATIONSHIP_META[rt].label}
                        </option>
                      ))}
                    </select>
                  </div>

                  {/* Intensity Bar & Slider */}
                  <div className="sm:col-span-3 space-y-1">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="text-zinc-400">Intensity</span>
                      <span className="font-mono tabular-nums text-zinc-100">
                        {entry.intensity.toFixed(2)}
                      </span>
                    </div>
                    <div className="relative flex items-center">
                      <div className="pointer-events-none absolute inset-x-0 h-1.5 overflow-hidden rounded-full bg-[#272a30]">
                        <div
                          className="h-full rounded-full"
                          style={{
                            width: `${Math.round(entry.intensity * 100)}%`,
                            backgroundColor: meta.color,
                          }}
                        />
                      </div>
                      <input
                        type="range"
                        min={0}
                        max={1}
                        step={0.05}
                        value={entry.intensity}
                        onChange={(e) =>
                          updateEntry(originalIndex, {
                            intensity: parseFloat(e.target.value),
                          })
                        }
                        className="relative z-10 w-full cursor-pointer opacity-0 h-4"
                      />
                    </div>
                  </div>

                  {/* Fisobs C# Preview + Delete */}
                  <div className="sm:col-span-3 flex items-center justify-between gap-2">
                    <code
                      title={fisobsCall}
                      className="truncate rounded bg-[#141518] px-1.5 py-0.5 font-mono text-[10px] text-zinc-400 border border-[#2a2d34]"
                    >
                      {fisobsCall}
                    </code>
                    <button
                      type="button"
                      title="Delete relationship"
                      onClick={() => removeEntry(originalIndex)}
                      className="rounded p-1 text-zinc-500 hover:bg-rose-500/15 hover:text-rose-400 shrink-0"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </SectionCard>
    </div>
  );
}
