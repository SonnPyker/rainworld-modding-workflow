import { useMemo, useState } from 'react';
import {
  Check,
  Copy,
  FileText,
  Gamepad2,
  Info,
  Lock,
  Sparkles,
  Trophy,
  Unlock,
} from 'lucide-react';
import {
  CREATURE_CATALOG_BY_ID,
  VANILLA_FALLBACK_ICONS,
} from '@shared/constants';
import type { SandboxUnlockConfig } from '@shared/types';
import { useStudioStore } from '../../store/useStudioStore';
import {
  CreatureSelect,
  EmptyProjectState,
  SectionCard,
  SliderField,
  ToggleRow,
} from './EditorPrimitives';

function parseSpawnerSeed(line: string): { room: string; den: number; count: number } {
  const m = line.match(/^\s*([A-Za-z0-9_]+)\s*:\s*(\d+)-[^-\s]+(?:-(\d+))?/);
  if (!m) return { room: 'SU_A04', den: 4, count: 2 };
  return {
    room: m[1] || 'SU_A04',
    den: Math.max(0, parseInt(m[2], 10) || 4),
    count: Math.max(1, parseInt(m[3] || '1', 10) || 1),
  };
}

export function SandboxSpawnerPanel() {
  const activeProject = useStudioStore((s) => s.activeProject);
  const mutateProject = useStudioStore((s) => s.mutateProject);
  const notify = useStudioStore((s) => s.notify);

  const initialSeed = parseSpawnerSeed(
    activeProject?.fisobsCreature.sandboxUnlock.worldSpawnerLine ?? 'SU_A04 : 4-Custom-2',
  );

  const [roomName, setRoomName] = useState(initialSeed.room);
  const [denIndex, setDenIndex] = useState(initialSeed.den);
  const [spawnCount, setSpawnCount] = useState(initialSeed.count);
  const [offscreenMode, setOffscreenMode] = useState(false);
  const [lineageMode, setLineageMode] = useState(false);
  const [lineageChance, setLineageChance] = useState(0.35);
  const [lineageNextCreature, setLineageNextCreature] = useState('RedLizard');
  const [extraFlags, setExtraFlags] = useState('');
  const [copied, setCopied] = useState(false);

  const isItem = activeProject?.tier === 'fisobs-item';
  const isCwt = activeProject?.tier === 'cwt-variant';
  const unlock: SandboxUnlockConfig | null = activeProject
    ? isItem
      ? activeProject.fisobsItem.sandboxUnlock
      : activeProject.fisobsCreature.sandboxUnlock
    : null;

  // Compute live world_XX.txt CREATURES block snippet (unconditional hook!)
  const spawnerSnippet = useMemo(() => {
    if (!activeProject || !unlock) return '';
    const cleanRoom = offscreenMode ? 'OFFSCREEN' : roomName.trim().toUpperCase() || 'SU_A04';
    const cleanDen = Math.max(0, Math.min(32, denIndex));
    const cleanCount = Math.max(1, Math.min(20, spawnCount));

    if (isItem) {
      return [
        `// Fisobs Carryable Items are typically placed via DevTools PlacedObjects or room scripts.`,
        `// Sandbox Unlock ID: MultiplayerUnlocks.SandboxUnlockID("${unlock.unlockId}")`,
        `// Programmatic spawn example (C#):`,
        `// var apo = new ${activeProject.fisobsItem.fisobId}Abstract(room.world, room.GetWorldCoordinate(pos), room.game.GetNewID());`,
        `// apo.Spawn(pos);`,
      ].join('\n');
    }

    const creatureToken = isCwt
      ? activeProject.cwtVariant.baseCreatureType
      : activeProject.fisobsCreature.critobId;
    const tagList: string[] = [];
    if (isCwt && activeProject.cwtVariant.spawnTag.trim()) {
      tagList.push(`${activeProject.cwtVariant.spawnTag.trim()}:1`);
    }
    if (extraFlags.trim()) {
      tagList.push(extraFlags.trim().replace(/^\{|\}$/g, ''));
    }
    const flagPart = tagList.length > 0 ? `-{${tagList.join(',')}}` : '';
    const countPart = cleanCount > 1 ? `-${cleanCount}` : '';

    if (lineageMode) {
      const chanceStr = lineageChance.toFixed(2);
      const line = `LINEAGE : ${cleanRoom} : ${cleanDen} : ${creatureToken}${flagPart}-${chanceStr}, ${lineageNextCreature}-0`;
      return [
        `CREATURES`,
        `// Paste into your region's world_XX.txt CREATURES section:`,
        line,
        `END CREATURES`,
      ].join('\n');
    }

    const line = `${cleanRoom} : ${cleanDen}-${creatureToken}${flagPart}${countPart}`;
    return [
      `CREATURES`,
      `// Paste into your region's world_XX.txt CREATURES section:`,
      line,
      `END CREATURES`,
    ].join('\n');
  }, [
    activeProject,
    unlock,
    roomName,
    denIndex,
    spawnCount,
    offscreenMode,
    lineageMode,
    lineageChance,
    lineageNextCreature,
    extraFlags,
    isItem,
    isCwt,
  ]);

  const singleSpawnLine = useMemo(() => {
    const lines = spawnerSnippet
      .split('\n')
      .map((l) => l.trim())
      .filter((l) => l && !l.startsWith('//') && l !== 'CREATURES' && l !== 'END CREATURES');
    return lines[0] ?? '';
  }, [spawnerSnippet]);

  if (!activeProject || !unlock) {
    return <EmptyProjectState />;
  }

  const { tier, cwtVariant, fisobsCreature, fisobsItem, anatomy } = activeProject;

  const updateUnlock = (patch: Partial<SandboxUnlockConfig>) => {
    mutateProject((draft) => {
      if (draft.tier === 'fisobs-item') {
        draft.fisobsItem.sandboxUnlock = { ...draft.fisobsItem.sandboxUnlock, ...patch };
      } else {
        draft.fisobsCreature.sandboxUnlock = { ...draft.fisobsCreature.sandboxUnlock, ...patch };
      }
      return draft;
    });
  };

  const handleCopySnippet = async () => {
    try {
      await navigator.clipboard.writeText(spawnerSnippet);
      setCopied(true);
      notify('success', 'Copied world_XX.txt spawner snippet to clipboard');
      setTimeout(() => setCopied(false), 1800);
    } catch {
      notify('warning', 'Clipboard access unavailable — select and copy manually');
    }
  };

  const handleSyncToProject = () => {
    if (!singleSpawnLine) return;
    updateUnlock({ worldSpawnerLine: singleSpawnLine });
    notify('info', 'Saved spawner line into project configuration');
  };

  const registerUnlockPreview = isItem
    ? `RegisterUnlock(${unlock.unlockId}Unlock${
        unlock.parentUnlockId ? `, parent: MultiplayerUnlocks.SandboxUnlockID.${unlock.parentUnlockId}` : ''
      });`
    : `RegisterUnlock(${
        unlock.killScoreConfigurable
          ? `KillScore.Configurable(${unlock.killScore})`
          : `KillScore.Constant(${unlock.killScore})`
      }, ${unlock.unlockId}Unlock${
        unlock.parentUnlockId ? `, parent: MultiplayerUnlocks.SandboxUnlockID.${unlock.parentUnlockId}` : ''
      });`;

  const customIcon = anatomy.sprites.sandboxIcon;

  return (
    <div className="h-full overflow-y-auto px-5 py-4 space-y-4">
      {isCwt && (
        <div className="flex items-start gap-2.5 rounded-lg border border-amber-500/30 bg-amber-500/10 px-4 py-2.5 text-[12px] text-amber-100">
          <Info className="h-4 w-4 shrink-0 mt-0.5 text-amber-400" />
          <div>
            <span className="font-semibold">Tier 1 CWT Variant Spawning:</span> Zero-dependency CWT
            variants spawn naturally via <code className="font-mono">EntityID.RandomSeed</code> or
            explicitly using <code className="font-mono">{`{${cwtVariant.spawnTag}:1}`}</code> in{' '}
            <code className="font-mono">world_XX.txt</code>. Sandbox Unlock slots require Fisobs
            (Tier 2 Critob / Tier 3 Fisob).
          </div>
        </div>
      )}

      {/* Top Row: Sandbox Unlock Settings + Live Sandbox Slot Frame */}
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
        <SectionCard
          title="MultiplayerUnlocks & Sandbox Registration"
          subtitle="Configures SandboxUnlockID, parent token unlock requirement, Arena kill score, and Sandbox Editor icon tint."
          icon={<Gamepad2 className="h-4 w-4 text-cyan-400" />}
          className="xl:col-span-7"
        >
          <div className="space-y-3.5">
            <ToggleRow
              label="Register in Arena Sandbox Menu"
              description={
                isItem
                  ? 'Adds custom item to MultiplayerUnlocks.ItemUnlockList via Fisob.RegisterUnlock().'
                  : 'Adds custom creature to MultiplayerUnlocks.CreatureUnlockList via Critob.RegisterUnlock().'
              }
              checked={unlock.enabled}
              onChange={(checked) => updateUnlock({ enabled: checked })}
            />

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <label className="space-y-1">
                <span className="text-[11px] font-medium text-zinc-400">
                  SandboxUnlockID (ExtEnum)
                </span>
                <input
                  type="text"
                  value={unlock.unlockId}
                  onChange={(e) =>
                    updateUnlock({ unlockId: e.target.value.replace(/[^A-Za-z0-9_]/g, '') })
                  }
                  className="w-full rounded-md border border-[#2e3138] bg-[#18191c] px-2.5 py-1.5 font-mono text-[12px] text-cyan-200 focus:border-cyan-500/70 focus:outline-none"
                />
              </label>

              <div className="space-y-1">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-medium text-zinc-400">Parent Unlock ID</span>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => updateUnlock({ parentUnlockId: 'Slugcat' })}
                      className="rounded bg-emerald-500/15 px-1.5 py-0.5 text-[10px] text-emerald-300 hover:bg-emerald-500/25"
                    >
                      Auto-Unlock (Slugcat)
                    </button>
                    <button
                      type="button"
                      onClick={() => updateUnlock({ parentUnlockId: null })}
                      className="rounded bg-zinc-700/60 px-1.5 py-0.5 text-[10px] text-zinc-300 hover:bg-zinc-700"
                    >
                      None
                    </button>
                  </div>
                </div>
                <input
                  type="text"
                  value={unlock.parentUnlockId ?? ''}
                  placeholder="null (requires unlock token) or Slugcat"
                  onChange={(e) =>
                    updateUnlock({
                      parentUnlockId: e.target.value.trim() ? e.target.value.trim() : null,
                    })
                  }
                  className="w-full rounded-md border border-[#2e3138] bg-[#18191c] px-2.5 py-1.5 font-mono text-[12px] text-zinc-100 placeholder:text-zinc-600 focus:border-cyan-500/70 focus:outline-none"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="space-y-1">
                <span className="text-[11px] font-medium text-zinc-400">
                  Fallback Vanilla Icon Sprite
                </span>
                <select
                  value={unlock.fallbackIconSprite}
                  onChange={(e) => updateUnlock({ fallbackIconSprite: e.target.value })}
                  className="w-full rounded-md border border-[#2e3138] bg-[#18191c] px-2.5 py-1.5 font-mono text-[12px] text-zinc-100"
                >
                  {VANILLA_FALLBACK_ICONS.map((icon) => (
                    <option key={icon} value={icon}>
                      {icon}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1">
                <span className="text-[11px] font-medium text-zinc-400">Icon Tint Color</span>
                <div className="flex items-center gap-2">
                  <input
                    type="color"
                    value={unlock.iconColor}
                    onChange={(e) => updateUnlock({ iconColor: e.target.value })}
                    className="h-8 w-10 cursor-pointer rounded border border-[#2e3138] bg-[#18191c]"
                  />
                  <input
                    type="text"
                    value={unlock.iconColor}
                    onChange={(e) => {
                      if (/^#[0-9a-fA-F]{0,6}$/.test(e.target.value)) {
                        updateUnlock({ iconColor: e.target.value });
                      }
                    }}
                    className="flex-1 rounded-md border border-[#2e3138] bg-[#18191c] px-2.5 py-1.5 font-mono text-[12px] text-zinc-100"
                  />
                  <button
                    type="button"
                    onClick={() => updateUnlock({ iconColor: anatomy.palette.accentColor })}
                    className="rounded border border-[#2e3138] bg-[#272a30] px-2 py-1.5 text-[11px] text-zinc-300 hover:text-zinc-100"
                    title="Sync from Anatomy Accent Color"
                  >
                    Match Accent
                  </button>
                </div>
              </div>
            </div>

            {!isItem && (
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 items-start pt-1">
                <SliderField
                  label="Arena Kill Score"
                  value={unlock.killScore}
                  min={0}
                  max={25}
                  step={1}
                  unit="pts"
                  accent="amber"
                  onChange={(v) => updateUnlock({ killScore: Math.round(v) })}
                />
                <ToggleRow
                  label="Configurable Kill Score Slider"
                  description="Uses KillScore.Configurable(n) instead of KillScore.Constant(n)."
                  checked={unlock.killScoreConfigurable}
                  accent="amber"
                  onChange={(checked) => updateUnlock({ killScoreConfigurable: checked })}
                />
              </div>
            )}

            {tier === 'fisobs-creature' && (
              <div className="space-y-1 pt-1">
                <span className="text-[11px] font-medium text-zinc-400">
                  Arena Fallback Creature (<code className="font-mono">ArenaFallback</code>)
                </span>
                <CreatureSelect
                  value={fisobsCreature.arenaFallback || 'None'}
                  allowNone
                  onChange={(val) =>
                    mutateProject((d) => {
                      d.fisobsCreature.arenaFallback = val === 'None' ? undefined : val;
                      return d;
                    })
                  }
                />
              </div>
            )}
          </div>
        </SectionCard>

        {/* Live Rain World Arena Sandbox Slot Preview */}
        <SectionCard
          title="Live Sandbox Slot Preview"
          subtitle="Simulated Rain World Arena Sandbox selector button & icon framing."
          icon={<Trophy className="h-4 w-4 text-amber-400" />}
          className="xl:col-span-5"
        >
          <div className="flex flex-col items-center justify-center rounded-lg border border-[#2e3138] bg-[#0e1014] p-5 space-y-4">
            {/* Arena Sandbox Selector Bar Simulation */}
            <div className="flex items-center gap-3">
              {/* Neighbor dimmed vanilla slots */}
              <div className="flex h-14 w-14 items-center justify-center rounded-md border border-zinc-800 bg-zinc-950/70 opacity-45">
                <div className="h-6 w-6 rounded-full border border-zinc-700 bg-zinc-900" />
              </div>

              {/* Active Mod Slot */}
              <div
                className="relative flex h-20 w-20 flex-col items-center justify-center rounded-md border-2 bg-[#14171f] shadow-lg transition-all"
                style={{
                  borderColor: unlock.enabled ? unlock.iconColor : '#3f3f46',
                  boxShadow: unlock.enabled ? `0 0 22px -6px ${unlock.iconColor}88` : 'none',
                }}
              >
                {customIcon.dataUrl ? (
                  <img
                    src={customIcon.dataUrl}
                    alt="Sandbox Icon"
                    className="pixelated h-12 w-12 object-contain"
                  />
                ) : customIcon.pixels && customIcon.pixels.some(Boolean) ? (
                  <svg
                    viewBox={`0 0 ${customIcon.width} ${customIcon.height}`}
                    className="pixelated h-12 w-12"
                  >
                    {customIcon.pixels.map((hex, idx) =>
                      hex ? (
                        <rect
                          key={idx}
                          x={idx % customIcon.width}
                          y={Math.floor(idx / customIcon.width)}
                          width="1"
                          height="1"
                          fill={hex}
                        />
                      ) : null,
                    )}
                  </svg>
                ) : (
                  /* Stylized silhouette preview from active bodyChunks */
                  <svg viewBox="-55 -55 110 110" className="h-12 w-12">
                    {anatomy.bodyChunks.map((chunk) => (
                      <circle
                        key={chunk.id}
                        cx={chunk.x * 0.75}
                        cy={chunk.y * 0.75}
                        r={Math.max(4, chunk.radius * 0.85)}
                        fill={unlock.iconColor}
                        fillOpacity={chunk.role === 'head' ? 1 : 0.85}
                      />
                    ))}
                  </svg>
                )}

                {/* Lock / Unlock Indicator */}
                <span
                  title={
                    unlock.parentUnlockId === 'Slugcat'
                      ? 'Auto-unlocked by default'
                      : unlock.parentUnlockId
                        ? `Unlocked with ${unlock.parentUnlockId}`
                        : 'Requires Sandbox Unlock Token'
                  }
                  className="absolute left-1 top-1 rounded bg-black/70 p-0.5"
                >
                  {unlock.parentUnlockId === 'Slugcat' ? (
                    <Unlock className="h-2.5 w-2.5 text-emerald-400" />
                  ) : (
                    <Lock className="h-2.5 w-2.5 text-amber-400" />
                  )}
                </span>

                {/* Kill Score Badge */}
                {!isItem && (
                  <span className="absolute -bottom-2 -right-2 rounded-full border border-amber-500/50 bg-[#1c1914] px-1.5 py-0.5 font-mono text-[10px] font-bold text-amber-300 shadow">
                    +{unlock.killScore}
                  </span>
                )}
              </div>

              {/* Neighbor dimmed vanilla slot */}
              <div className="flex h-14 w-14 items-center justify-center rounded-md border border-zinc-800 bg-zinc-950/70 opacity-45">
                <div className="h-5 w-8 rounded border border-zinc-700 bg-zinc-900" />
              </div>
            </div>

            <div className="text-center space-y-1">
              <div className="text-[13px] font-semibold text-zinc-100">{activeProject.name}</div>
              <div className="flex flex-wrap items-center justify-center gap-1.5 text-[10px]">
                <span className="rounded bg-[#1f2126] px-2 py-0.5 font-mono text-cyan-300 border border-[#2e3138]">
                  icon_{isItem ? fisobsItem.fisobId : fisobsCreature.critobId}.png
                </span>
                <span className="rounded bg-[#1f2126] px-2 py-0.5 font-mono text-zinc-400 border border-[#2e3138]">
                  fallback: {unlock.fallbackIconSprite}
                </span>
              </div>
            </div>

            <div className="w-full rounded border border-[#262930] bg-[#14161b] px-3 py-2">
              <div className="text-[10px] uppercase tracking-wider text-zinc-500 mb-1">
                Generated Fisobs Call
              </div>
              <code className="block break-all font-mono text-[11px] text-cyan-200">
                {unlock.enabled ? registerUnlockPreview : '// Sandbox unlock disabled'}
              </code>
            </div>
          </div>
        </SectionCard>
      </div>

      {/* World Spawner Snippet Generator (world_XX.txt) */}
      <SectionCard
        title="World Spawner Snippet Generator (world_XX.txt)"
        subtitle="Build ready-to-paste Rain World CREATURES or LINEAGE lines for region world_XX.txt files."
        icon={<FileText className="h-4 w-4 text-emerald-400" />}
        actions={
          <div className="flex items-center gap-2">
            {!isItem && (
              <button
                type="button"
                onClick={handleSyncToProject}
                className="inline-flex items-center gap-1 rounded-md border border-[#2e3138] bg-[#272a30] px-2.5 py-1 text-[11px] font-medium text-zinc-200 hover:border-cyan-500/50 hover:text-cyan-200"
              >
                <Sparkles className="h-3.5 w-3.5 text-cyan-400" />
                Save Line to Project
              </button>
            )}
            <button
              type="button"
              onClick={handleCopySnippet}
              className="inline-flex items-center gap-1 rounded-md border border-emerald-500/40 bg-emerald-500/20 px-2.5 py-1 text-[11px] font-medium text-emerald-200 hover:bg-emerald-500/30"
            >
              {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
              {copied ? 'Copied!' : 'Copy Snippet'}
            </button>
          </div>
        }
      >
        {!isItem && (
          <div className="mb-3.5 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
            <label className="space-y-1">
              <span className="text-[11px] text-zinc-400">Room Name</span>
              <input
                type="text"
                disabled={offscreenMode}
                value={offscreenMode ? 'OFFSCREEN' : roomName}
                onChange={(e) => setRoomName(e.target.value.toUpperCase().replace(/[^A-Z0-9_]/g, ''))}
                placeholder="SU_A04"
                className="w-full rounded-md border border-[#2e3138] bg-[#18191c] px-2.5 py-1.5 font-mono text-[12px] text-zinc-100 disabled:opacity-50 focus:border-emerald-500/70 focus:outline-none"
              />
            </label>

            <label className="space-y-1">
              <span className="text-[11px] text-zinc-400">Den Node Index</span>
              <input
                type="number"
                min={0}
                max={32}
                value={denIndex}
                onChange={(e) => setDenIndex(Math.max(0, parseInt(e.target.value, 10) || 0))}
                className="w-full rounded-md border border-[#2e3138] bg-[#18191c] px-2.5 py-1.5 font-mono text-[12px] text-zinc-100 focus:border-emerald-500/70 focus:outline-none"
              />
            </label>

            <label className="space-y-1">
              <span className="text-[11px] text-zinc-400">Spawn Count</span>
              <input
                type="number"
                min={1}
                max={20}
                disabled={lineageMode}
                value={spawnCount}
                onChange={(e) => setSpawnCount(Math.max(1, parseInt(e.target.value, 10) || 1))}
                className="w-full rounded-md border border-[#2e3138] bg-[#18191c] px-2.5 py-1.5 font-mono text-[12px] text-zinc-100 disabled:opacity-50 focus:border-emerald-500/70 focus:outline-none"
              />
            </label>

            <label className="space-y-1">
              <span className="text-[11px] text-zinc-400">Extra Flags (Optional)</span>
              <input
                type="text"
                value={extraFlags}
                onChange={(e) => setExtraFlags(e.target.value)}
                placeholder="PreCycle, Night"
                className="w-full rounded-md border border-[#2e3138] bg-[#18191c] px-2.5 py-1.5 font-mono text-[12px] text-zinc-100 placeholder:text-zinc-600 focus:border-emerald-500/70 focus:outline-none"
              />
            </label>

            <div className="flex flex-col justify-end gap-1.5">
              <ToggleRow
                label="Lineage Den"
                checked={lineageMode}
                accent="emerald"
                onChange={setLineageMode}
              />
            </div>
          </div>
        )}

        {!isItem && (
          <div className="mb-3.5 grid grid-cols-1 gap-3 md:grid-cols-3">
            <ToggleRow
              label="OFFSCREEN Den (Vulture / Scav / Roamer)"
              checked={offscreenMode}
              accent="cyan"
              onChange={setOffscreenMode}
            />
            {lineageMode && (
              <>
                <SliderField
                  label="Lineage Promotion Chance"
                  value={lineageChance}
                  min={0.05}
                  max={1}
                  step={0.05}
                  accent="emerald"
                  onChange={setLineageChance}
                />
                <div className="space-y-1">
                  <span className="text-[11px] text-zinc-400">Next Lineage Creature</span>
                  <CreatureSelect
                    value={lineageNextCreature}
                    onChange={setLineageNextCreature}
                    compact
                  />
                </div>
              </>
            )}
          </div>
        )}

        <div className="rounded-md border border-[#2e3138] bg-[#121317] p-3.5">
          <div className="mb-1.5 flex items-center justify-between text-[10px] uppercase tracking-wider text-zinc-500">
            <span>Read-Only world_XX.txt Preview</span>
            {!isItem && (
              <span className="font-mono text-zinc-400">
                Active target:{' '}
                {isCwt
                  ? `${CREATURE_CATALOG_BY_ID[cwtVariant.baseCreatureType]?.label ?? cwtVariant.baseCreatureType} + {${cwtVariant.spawnTag}:1}`
                  : fisobsCreature.critobId}
              </span>
            )}
          </div>
          <pre className="studio-code overflow-x-auto whitespace-pre text-emerald-300">
            {spawnerSnippet}
          </pre>
        </div>
      </SectionCard>
    </div>
  );
}
