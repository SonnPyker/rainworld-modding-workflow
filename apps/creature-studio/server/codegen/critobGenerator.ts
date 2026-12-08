/**
 * Tier 2: Fisobs v5.1.1 Custom Creature (`Critob`) Code Generator.
 *
 * Generates:
 *  - src/Plugin.cs            (Fisobs HardDependency, Content.Register, _isInit + try/catch,
 *                              guarded IL.RoomPreparer.UpdateThread using TryGotoNext, ExtEnum Unregister)
 *  - src/<CritobId>Critob.cs  (Critob, CreatureFormula, TileResist, ConnectionResist, AttackResist,
 *                              EstablishRelationships with DLC guards, SandboxUnlock + KillScore, Properties)
 *  - src/<CritobId>.cs        (Creature with dynamic AI property, multi-chunk flight/ground/swim locomotion,
 *                              terrain avoidance, spine alignment, active hunt lunge & bite, Watcher Ripple)
 *  - src/<CritobId>AI.cs      (ArtificialIntelligence with active perception, 6-level priority stack,
 *                              active idle roam/patrol PickRoamTile, all 7 Trackers + Pather + Watcher Ripple)
 *  - src/<CritobId>Graphics.cs(GraphicsModule with TriangleMesh.MakeLongMesh body & appendages,
 *                              single-mount bodyAtlas crest, crisp eyes/dots, and real Rain World LightSource)
 */

import {
  createDefaultSfxConfig,
  FISOBS_BEPINEX_GUID,
  getEffectiveLocomotionRig,
  SFX_EVENT_SLOTS,
  SFX_SLOT_META,
} from '../../shared/constants.js';
import type {
  AttackResistBreakdown,
  BodyChunkNode,
  CodegenWarning,
  ConnectionMovementKey,
  CreatureProject,
  CreatureRelationshipEntry,
  GeneratedFile,
  MovementCost,
  RelationshipType,
  SfxEventSlot,
  TileMovementKey,
} from '../../shared/types.js';
import {
  escapeCSharpString,
  formatFloat,
  formatInt,
  hexToUnityColor,
  resolveCreatureTypeRef,
  resolveSandboxUnlockRef,
  resolveVanillaSoundIdExpr,
  sanitizeSoundIdName,
  toSafeCSharpIdentifier,
  toSafeModId,
} from './projectFiles.js';

const TILE_KEYS: readonly TileMovementKey[] = [
  'Floor',
  'Wall',
  'Ceiling',
  'Climb',
  'Corridor',
  'Air',
  'Solid',
  'OffScreen',
];

const CONNECTION_KEYS: readonly ConnectionMovementKey[] = [
  'Standard',
  'Slope',
  'CeilingSlope',
  'DropToFloor',
  'DropToClimb',
  'DropToWater',
  'ReachOverGap',
  'ReachUp',
  'DoubleReachUp',
  'ReachDown',
  'OpenDiagonal',
  'ShortCut',
  'BetweenRooms',
  'SkyHighway',
  'SideHighway',
];

interface AnatomyTopology {
  chunks: BodyChunkNode[];
  chunkIndexById: Map<string, number>;
  validConns: Array<{
    fromIdx: number;
    toIdx: number;
    distance: number;
    type: 'Normal' | 'Pull' | 'Push';
    weightSymmetry: number;
  }>;
  headIdx: number;
  driveIdx: number;
  spineOrder: number[];
  spineSpacings: number[];
  detachedCoreIndices: number[];
  detachedCoreOffsets: Array<{ dx: number; dy: number }>;
}

function analyzeAnatomyTopology(project: CreatureProject): AnatomyTopology {
  const rawChunks: BodyChunkNode[] =
    project.anatomy.bodyChunks.length > 0
      ? project.anatomy.bodyChunks
      : [{ id: 'core', label: 'Core', x: 0, y: 0, radius: 8, mass: 0.4, role: 'core' }];

  // Always reorder so the real head chunk (first role === 'head', else 0) sits at bodyChunks[0] (mainBodyChunk).
  // This ensures AbstractCreature.pos, Tracker, PathFinder, and steering always operate directly on the head.
  const rawHeadIdx = rawChunks.findIndex((c) => c.role === 'head');
  const chunks: BodyChunkNode[] =
    rawHeadIdx > 0
      ? [
          rawChunks[rawHeadIdx],
          ...rawChunks.slice(0, rawHeadIdx),
          ...rawChunks.slice(rawHeadIdx + 1),
        ]
      : [...rawChunks];

  const chunkIndexById = new Map<string, number>();
  chunks.forEach((c, idx) => chunkIndexById.set(c.id, idx));

  const validConns = project.anatomy.chunkConnections
    .map((conn) => ({
      fromIdx: chunkIndexById.get(conn.fromId),
      toIdx: chunkIndexById.get(conn.toId),
      distance: conn.distance,
      type: conn.type,
      weightSymmetry: conn.weightSymmetry,
    }))
    .filter(
      (
        entry,
      ): entry is {
        fromIdx: number;
        toIdx: number;
        distance: number;
        type: 'Normal' | 'Pull' | 'Push';
        weightSymmetry: number;
      } =>
        entry.fromIdx !== undefined &&
        entry.toIdx !== undefined &&
        entry.fromIdx !== entry.toIdx,
    );

  // Head chunk is guaranteed to be index 0 (mainBodyChunk)
  const headIdx = 0;

  // Drive chunk (heaviest torso or head chunk, else heaviest chunk overall)
  let driveIdx = headIdx;
  let bestDriveMass = -1;
  chunks.forEach((c, idx) => {
    if (c.role === 'torso' || c.role === 'head') {
      if (c.mass > bestDriveMass) {
        bestDriveMass = c.mass;
        driveIdx = idx;
      }
    }
  });
  if (bestDriveMass < 0) {
    chunks.forEach((c, idx) => {
      if (c.mass > bestDriveMass) {
        bestDriveMass = c.mass;
        driveIdx = idx;
      }
    });
  }

  // Detect detached 'core' lure chunks when non-core anatomy chunks exist
  const hasNonCore = chunks.some((c) => c.role !== 'core');
  const detachedCoreIndices: number[] = [];
  if (hasNonCore) {
    chunks.forEach((c, idx) => {
      if (c.role === 'core') detachedCoreIndices.push(idx);
    });
  }
  const detachedSet = new Set<number>(detachedCoreIndices);

  const roleRank = (role: BodyChunkNode['role']): number => {
    switch (role) {
      case 'head':
        return 0;
      case 'torso':
        return 1;
      case 'tail':
        return 2;
      case 'core':
        return 3;
      case 'limb':
        return 4;
    }
  };

  // Build adjacency graph for spine walk
  const adjacency = new Map<number, number[]>();
  const connDistanceMap = new Map<string, number>();
  for (let i = 0; i < chunks.length; i++) adjacency.set(i, []);
  for (const conn of validConns) {
    adjacency.get(conn.fromIdx)?.push(conn.toIdx);
    adjacency.get(conn.toIdx)?.push(conn.fromIdx);
    connDistanceMap.set(`${conn.fromIdx}:${conn.toIdx}`, conn.distance);
    connDistanceMap.set(`${conn.toIdx}:${conn.fromIdx}`, conn.distance);
  }

  const spineCandidates = chunks
    .map((c, idx) => ({ c, idx }))
    .filter(({ c, idx }) => !detachedSet.has(idx) && c.role !== 'limb')
    .map(({ idx }) => idx);

  const candidateSet = new Set<number>(
    spineCandidates.length > 0 ? spineCandidates : [headIdx],
  );
  const visited = new Set<number>();
  const spineOrder: number[] = [];

  const sortBySpinePriority = (a: number, b: number): number => {
    const rDiff = roleRank(chunks[a].role) - roleRank(chunks[b].role);
    if (rDiff !== 0) return rDiff;
    return chunks[b].x - chunks[a].x; // front (+x) to back (-x)
  };

  // Walk greedily from headIdx along connected spine chunks
  let cur: number | undefined = candidateSet.has(headIdx)
    ? headIdx
    : Array.from(candidateSet).sort(sortBySpinePriority)[0];

  while (cur !== undefined && !visited.has(cur)) {
    visited.add(cur);
    spineOrder.push(cur);
    const neighbors = (adjacency.get(cur) ?? [])
      .filter((n) => candidateSet.has(n) && !visited.has(n))
      .sort(sortBySpinePriority);
    cur = neighbors[0];
  }

  // Append any remaining unvisited spine candidates in clean front-to-back order
  const remaining = Array.from(candidateSet)
    .filter((idx) => !visited.has(idx))
    .sort(sortBySpinePriority);
  spineOrder.push(...remaining);

  // Pairwise ideal distances along spineOrder
  const spineSpacings: number[] = [];
  for (let s = 1; s < spineOrder.length; s++) {
    const prev = spineOrder[s - 1];
    const next = spineOrder[s];
    const explicit = connDistanceMap.get(`${prev}:${next}`);
    if (explicit !== undefined && explicit > 1) {
      spineSpacings.push(explicit);
    } else {
      const dx = chunks[prev].x - chunks[next].x;
      const dy = chunks[prev].y - chunks[next].y;
      spineSpacings.push(Math.max(8, Math.hypot(dx, dy)));
    }
  }

  // Detached core offsets relative to head chunk in Rain World coordinates (Y-up)
  const headChunk = chunks[headIdx];
  const detachedCoreOffsets = detachedCoreIndices.map((idx) => ({
    dx: chunks[idx].x - headChunk.x,
    dy: -(chunks[idx].y - headChunk.y),
  }));

  return {
    chunks,
    chunkIndexById,
    validConns,
    headIdx,
    driveIdx,
    spineOrder,
    spineSpacings,
    detachedCoreIndices,
    detachedCoreOffsets,
  };
}

interface ResolvedSfxSlot {
  slot: SfxEventSlot;
  pascal: string;
  enabled: boolean;
  isCustom: boolean;
  customSoundId: string;
  vanillaExpr: string;
  vol: string;
  pitch: string;
  pitchVar: string;
}

type ResolvedSfxPlan = Record<SfxEventSlot, ResolvedSfxSlot>;

function resolveCreatureSfxPlan(
  project: CreatureProject,
  className: string,
): ResolvedSfxPlan {
  const sfx = project.sfx ?? createDefaultSfxConfig(project.tier);
  const plan = {} as ResolvedSfxPlan;

  for (const slot of SFX_EVENT_SLOTS) {
    const meta = SFX_SLOT_META[slot];
    const cfg = sfx.slots?.[slot];
    const pascal = slot.charAt(0).toUpperCase() + slot.slice(1);
    const mode = cfg?.mode ?? 'vanilla';
    const enabled = Boolean(sfx.enabled) && mode !== 'none';
    const isCustom = enabled && mode === 'custom';
    const customSoundId = sanitizeSoundIdName(cfg?.customSoundId, `${className}_${pascal}`);
    const vanillaExpr = resolveVanillaSoundIdExpr(cfg?.vanillaSoundId, meta.defaultVanillaSoundId);

    plan[slot] = {
      slot,
      pascal,
      enabled,
      isCustom,
      customSoundId,
      vanillaExpr,
      vol: formatFloat(cfg?.volume ?? meta.defaultVolume, meta.defaultVolume),
      pitch: formatFloat(cfg?.pitch ?? meta.defaultPitch, meta.defaultPitch),
      pitchVar: formatFloat(cfg?.pitchVariation ?? meta.defaultPitchVariation, meta.defaultPitchVariation),
    };
  }

  return plan;
}

function buildSfxPlayCall(slotCfg: ResolvedSfxSlot, chunkExpr: string, pitchMulExpr = ''): string {
  if (!slotCfg.enabled) return '';
  const customRef = slotCfg.isCustom ? `Plugin.Sfx_${slotCfg.pascal}` : 'null';
  const pitchExpr = pitchMulExpr ? `${slotCfg.pitch} * ${pitchMulExpr}` : slotCfg.pitch;
  return `Plugin.PlayCreatureSfx(room, ${chunkExpr}, ${customRef}, ${slotCfg.vanillaExpr}, ${slotCfg.vol}, ${pitchExpr}, ${slotCfg.pitchVar});`;
}

export function generateCritobFiles(
  project: CreatureProject,
  namespaceName: string,
  warnings: CodegenWarning[],
): GeneratedFile[] {
  const critob = project.fisobsCreature;
  const modId = toSafeModId(project.modId, 'studio.custom_creature', warnings);
  const className = toSafeCSharpIdentifier(
    critob.critobId,
    'CustomCreature',
    warnings,
    'Critob ID',
  );
  const topology = analyzeAnatomyTopology(project);
  const sfxPlan = resolveCreatureSfxPlan(project, className);

  const pluginFile = buildCritobPluginCs(project, namespaceName, modId, className, sfxPlan);
  const critobFile = buildCritobCs(project, namespaceName, className, warnings);
  const creatureFile = buildCreatureCs(project, namespaceName, className, topology, sfxPlan);
  const aiFile = buildAiCs(project, namespaceName, className);
  const graphicsFile = buildGraphicsCs(project, namespaceName, className, topology, warnings);

  return [pluginFile, critobFile, creatureFile, aiFile, graphicsFile];
}

function buildCritobPluginCs(
  project: CreatureProject,
  namespaceName: string,
  modId: string,
  className: string,
  sfxPlan: ResolvedSfxPlan,
): GeneratedFile {
  const critob = project.fisobsCreature;
  const modName = escapeCSharpString(project.name.trim() || critob.creatureDisplayName || className);
  const modVersion = escapeCSharpString(project.version.trim() || '1.0.0');
  const usePathingGuard = critob.aiConfig.roomPreparerPathingGuard;
  const hasBodyAtlas = project.anatomy.sprites.bodyAtlas.enabled;
  const atlasPath = escapeCSharpString(
    (project.anatomy.sprites.bodyAtlas.elementName || `atlases/${className}Body`)
      .trim()
      .replace(/\.png$/i, ''),
  );

  const ilUsings = usePathingGuard
    ? `using Mono.Cecil;\nusing Mono.Cecil.Cil;\nusing MonoMod.Cil;\n`
    : '';

  const pathingHookEnable = usePathingGuard
    ? `\n            IL.RoomPreparer.UpdateThread += ValidateRoomPathingCache;`
    : '';
  const pathingHookDisable = usePathingGuard
    ? `\n        IL.RoomPreparer.UpdateThread -= ValidateRoomPathingCache;`
    : '';

  const pathingGuardMethod = usePathingGuard
    ? `
    /// <summary>
    /// Guards vanilla prebaked room AI pathing cache against template count mismatches
    /// (runs off Unity Main Thread — pure C# string scanning only, never calls UnityEngine APIs).
    /// Always uses guarded ILCursor.TryGotoNext instead of unchecked GotoNext.
    /// </summary>
    private static void ValidateRoomPathingCache(ILContext il)
    {
        var cursor = new ILCursor(il);
        if (!cursor.TryGotoNext(MoveType.After, i => i.MatchLdfld<RoomPreparer>("loadAiHeatMaps")))
        {
            Logger?.LogWarning("IL.RoomPreparer.UpdateThread: could not match loadAiHeatMaps; skipping pathing cache guard.");
            return;
        }

        FieldDefinition? dataField = null;
        foreach (FieldDefinition field in il.Method.DeclaringType.Fields)
        {
            if (field.Name == "aiHeatMapsData")
            {
                dataField = field;
                break;
            }
        }

        if (dataField == null)
        {
            Logger?.LogWarning("IL.RoomPreparer.UpdateThread: could not locate aiHeatMapsData field.");
            return;
        }

        cursor.Emit(OpCodes.Ldarg_0);
        cursor.Emit(OpCodes.Ldfld, dataField);
        cursor.EmitDelegate<Func<bool, string?, bool>>((requested, data) =>
        {
            if (!requested || string.IsNullOrEmpty(data)) return false;

            int count = 0;
            int idx = 0;
            while ((idx = data!.IndexOf("<<DIV - A>>", idx, StringComparison.Ordinal)) >= 0)
            {
                count++;
                idx += "<<DIV - A>>".Length;
            }

            return StaticWorld.preBakedPathingCreatures != null
                   && count == StaticWorld.preBakedPathingCreatures.Length;
        });
    }
`
    : '';

  const atlasInit = hasBodyAtlas
    ? `
            ${className}Graphics.EnsureAtlasLoaded(Logger, "${atlasPath}");`
    : '';

  const customSfxSlots = SFX_EVENT_SLOTS.map((s) => sfxPlan[s]).filter((s) => s.isCustom);
  const sfxFieldsBlock =
    customSfxSlots.length > 0
      ? `\n${customSfxSlots
          .map((s) => `    public static SoundID? Sfx_${s.pascal} { get; private set; }`)
          .join('\n')}\n`
      : '';
  const registerSfxLines = customSfxSlots
    .map(
      (s) =>
        `        Sfx_${s.pascal} ??= new SoundID("${escapeCSharpString(s.customSoundId)}", register: true);`,
    )
    .join('\n');
  const unregisterSfxLines = customSfxSlots
    .map((s) => `        Sfx_${s.pascal}?.Unregister();\n        Sfx_${s.pascal} = null;`)
    .join('\n');
  const registerSfxMethod =
    customSfxSlots.length > 0
      ? `\n    private static void RegisterCustomSounds()\n    {\n${registerSfxLines}\n    }\n\n    public static void UnregisterCustomSounds()\n    {\n${unregisterSfxLines}\n    }\n`
      : `\n    public static void UnregisterCustomSounds()\n    {\n    }\n`;
  const awakeRegisterCall = customSfxSlots.length > 0 ? '\n        RegisterCustomSounds();' : '';

  const content = `using System;
using System.Security;
using System.Security.Permissions;
using BepInEx;
using BepInEx.Logging;
using Fisobs.Core;
using UnityEngine;
${ilUsings}
#pragma warning disable CS0618
[module: UnverifiableCode]
[assembly: SecurityPermission(System.Security.Permissions.SecurityAction.RequestMinimum, SkipVerification = true)]
#pragma warning restore CS0618

namespace ${namespaceName};

/// <summary>
/// Rain World v1.11.8 (Watcher) + Fisobs v5.1.1 Custom Creature plugin.
/// Registers custom SoundIDs early in Awake() before SoundLoader.LoadSounds() runs.
/// Generated by Rain World Creature Studio.
/// </summary>
[BepInPlugin(MOD_ID, MOD_NAME, MOD_VERSION)]
[BepInDependency("${FISOBS_BEPINEX_GUID}", BepInDependency.DependencyFlags.HardDependency)]
public sealed class Plugin : BaseUnityPlugin
{
    public const string MOD_ID = "${escapeCSharpString(modId)}";
    public const string MOD_NAME = "${modName}";
    public const string MOD_VERSION = "${modVersion}";

    internal static new ManualLogSource Logger { get; private set; } = null!;
${sfxFieldsBlock}
    private bool _isInit;
    private bool _registered;

    private void Awake()
    {
        Logger = base.Logger;${awakeRegisterCall}
    }

    private void OnEnable()
    {
        On.RainWorld.OnModsInit += RainWorld_OnModsInit;
        On.RainWorld.OnModsDisabled += RainWorld_OnModsDisabled;

        if (!_registered)
        {
            try
            {
                Content.Register(new ${className}Critob());
                _registered = true;
            }
            catch (Exception ex)
            {
                Logger.LogError($"Failed to register ${className}Critob with Fisobs: {ex}");
            }
        }
    }

    private void OnDisable()
    {
        On.RainWorld.OnModsInit -= RainWorld_OnModsInit;
        On.RainWorld.OnModsDisabled -= RainWorld_OnModsDisabled;${pathingHookDisable}
        ${className}Critob.UnregisterEnums();
        UnregisterCustomSounds();
        _isInit = false;
    }

    private void RainWorld_OnModsInit(On.RainWorld.orig_OnModsInit orig, RainWorld self)
    {
        orig(self);

        if (_isInit) return;
        _isInit = true;

        try
        {${pathingHookEnable}${atlasInit}
            Logger.LogInfo($"{MOD_NAME} v{MOD_VERSION} initialized (Fisobs Critob: ${className}).");
        }
        catch (Exception ex)
        {
            Logger.LogError($"{MOD_NAME} initialization failed: {ex}");
        }
    }

    private void RainWorld_OnModsDisabled(
        On.RainWorld.orig_OnModsDisabled orig,
        RainWorld self,
        ModManager.Mod[] newlyDisabledMods)
    {
        orig(self, newlyDisabledMods);

        for (int i = 0; i < newlyDisabledMods.Length; i++)
        {
            if (string.Equals(newlyDisabledMods[i].id, MOD_ID, StringComparison.OrdinalIgnoreCase))
            {
                ${className}Critob.UnregisterEnums();
                UnregisterCustomSounds();
                break;
            }
        }
    }
${registerSfxMethod}
    /// <summary>
    /// Rain World v1.11.8 safe custom/vanilla SoundID playback using SoundLoader.workingTriggers guard.
    /// Automatically falls back to the slot's vanilla SoundID if a custom clip is not yet loaded.
    /// </summary>
    public static void PlayCreatureSfx(
        Room? room,
        BodyChunk? chunk,
        SoundID? customId,
        SoundID? vanillaFallback,
        float vol,
        float pitch,
        float pitchVar)
    {
        if (room == null || chunk == null || vol <= 0.001f) return;

        SoundID? chosen = vanillaFallback;
        if (customId != null && customId.Index >= 0)
        {
            SoundLoader? loader = room.game?.soundLoader ?? room.game?.manager?.soundLoader;
            bool customReady = loader?.workingTriggers != null
                && customId.Index < loader.workingTriggers.Length
                && loader.workingTriggers[customId.Index];
            if (customReady)
            {
                chosen = customId;
            }
        }

        if (chosen == null) return;

        float finalPitch = pitchVar > 0.001f
            ? Mathf.Clamp(pitch + UnityEngine.Random.Range(-pitchVar, pitchVar), 0.25f, 2.5f)
            : pitch;
        room.PlaySound(chosen, chunk, false, vol, finalPitch);
    }
${pathingGuardMethod}}
`;

  return {
    path: 'src/Plugin.cs',
    language: 'csharp',
    content,
    warnings: [],
  };
}

function formatAttackResist(baseResist: number, breakdown?: AttackResistBreakdown): string {
  const parts: string[] = [`Base = ${formatFloat(baseResist, 1)}`];
  if (breakdown) {
    if (breakdown.blunt !== undefined) parts.push(`Blunt = ${formatFloat(breakdown.blunt, baseResist)}`);
    if (breakdown.stab !== undefined) parts.push(`Stab = ${formatFloat(breakdown.stab, baseResist)}`);
    if (breakdown.bite !== undefined) parts.push(`Bite = ${formatFloat(breakdown.bite, baseResist)}`);
    if (breakdown.water !== undefined) parts.push(`Water = ${formatFloat(breakdown.water, baseResist)}`);
    if (breakdown.explosion !== undefined) parts.push(`Explosion = ${formatFloat(breakdown.explosion, baseResist)}`);
    if (breakdown.electric !== undefined) parts.push(`Electric = ${formatFloat(breakdown.electric, baseResist)}`);
  }
  return `new AttackResist { ${parts.join(', ')} }`;
}

function formatPathCost(cost: MovementCost): string {
  return `new PathCost(${formatFloat(cost.resistance, 1)}, PathCost.Legality.${cost.legality})`;
}

function buildRelationshipCall(
  entry: CreatureRelationshipEntry,
  direction: 'outgoing' | 'incoming',
  warnings: CodegenWarning[],
  file: string,
): string {
  const targetRef = resolveCreatureTypeRef(
    entry.target,
    warnings,
    `Critob ${direction} relationship`,
    file,
  );
  const intensity = formatFloat(Math.max(0, Math.min(1, entry.intensity)), 0.5);

  const methodCall = mapFisobsRelationshipCall(entry.type, direction, targetRef.expr, intensity);
  if (targetRef.guard) {
    return `        if (${targetRef.guard}) { ${methodCall} }`;
  }
  return `        ${methodCall}`;
}

function mapFisobsRelationshipCall(
  type: RelationshipType,
  direction: 'outgoing' | 'incoming',
  targetExpr: string,
  intensityLiteral: string,
): string {
  if (direction === 'outgoing') {
    switch (type) {
      case 'Eats':
        return `r.Eats(${targetExpr}, ${intensityLiteral});`;
      case 'Attacks':
        return `r.Attacks(${targetExpr}, ${intensityLiteral});`;
      case 'Afraid':
        return `r.Fears(${targetExpr}, ${intensityLiteral});`;
      case 'Ignores':
      case 'DoesntTrack':
        return `r.Ignores(${targetExpr});`;
      case 'PlaysWith':
        return `r.PlaysWith(${targetExpr}, ${intensityLiteral});`;
      case 'Pack':
        return `r.IsInPack(${targetExpr}, ${intensityLiteral});`;
      case 'Antagonizes':
        return `r.Antagonizes(${targetExpr}, ${intensityLiteral});`;
      case 'Uncomfortable':
        return `r.UncomfortableAround(${targetExpr}, ${intensityLiteral});`;
      case 'AgressiveRival':
        return `r.Rivals(${targetExpr}, ${intensityLiteral});`;
      case 'StayOutOfWay':
        return `r.IntimidatedBy(${targetExpr}, ${intensityLiteral});`;
      case 'SocialDependent':
        return `r.HasDynamicRelationship(${targetExpr}, ${intensityLiteral});`;
    }
  } else {
    switch (type) {
      case 'Eats':
        return `r.EatenBy(${targetExpr}, ${intensityLiteral});`;
      case 'Attacks':
        return `r.AttackedBy(${targetExpr}, ${intensityLiteral});`;
      case 'Afraid':
        return `r.FearedBy(${targetExpr}, ${intensityLiteral});`;
      case 'Ignores':
      case 'DoesntTrack':
        return `r.IgnoredBy(${targetExpr});`;
      case 'PlaysWith':
        return `r.PlaysWith(${targetExpr}, ${intensityLiteral});`;
      case 'Pack':
        return `r.IsInPack(${targetExpr}, ${intensityLiteral});`;
      case 'Antagonizes':
        return `r.AntagonizedBy(${targetExpr}, ${intensityLiteral});`;
      case 'Uncomfortable':
        return `r.MakesUncomfortable(${targetExpr}, ${intensityLiteral});`;
      case 'AgressiveRival':
        return `r.Rivals(${targetExpr}, ${intensityLiteral});`;
      case 'StayOutOfWay':
        return `r.Intimidates(${targetExpr}, ${intensityLiteral});`;
      case 'SocialDependent':
        return `r.HasDynamicRelationship(${targetExpr}, ${intensityLiteral});`;
    }
  }
}

export function renderCritobAttackResistBlock(project: CreatureProject): string {
  const formula = project.fisobsCreature.creatureFormula;
  return [
    '            // <STUDIO:ATTACK_RESIST>',
    `            DamageResistances = ${formatAttackResist(formula.damageResist, formula.damageResistBreakdown)},`,
    `            StunResistances = ${formatAttackResist(formula.stunResist, formula.stunResistBreakdown)},`,
    '            // </STUDIO:ATTACK_RESIST>',
  ].join('\n');
}

export function renderCritobTemplateStatsBlock(project: CreatureProject): string {
  const critob = project.fisobsCreature;
  const formula = critob.creatureFormula;
  const canAttack = critob.combat?.enabled !== false;
  const rigScale = Math.max(0.5, Math.min(3.0, getEffectiveLocomotionRig(project).rigScale));
  return [
    '        // <STUDIO:TEMPLATE_STATS>',
    `        template.grasps = ${canAttack ? 1 : 0};`,
    `        template.baseDamageResistance = ${formatFloat(formula.damageResist, 1)};`,
    `        template.baseStunResistance = ${formatFloat(formula.stunResist, 1)};`,
    `        template.visualRadius = ${formatFloat(formula.visualRadius, 800)};`,
    `        template.waterVision = ${formatFloat(formula.waterVision, 0.4)};`,
    `        template.throughSurfaceVision = ${formatFloat(formula.throughSurfaceVision, 0.7)};`,
    `        template.meatPoints = ${formatInt(formula.meatPoints, 2)};`,
    `        template.offScreenSpeed = ${formatFloat(formula.offScreenSpeed, 0.6)};`,
    `        template.bodySize = ${formatFloat(formula.bodySize * rigScale, 1)};`,
    `        template.roamBetweenRoomsChance = ${formatFloat(formula.roamBetweenRoomsChance, 0.5)};`,
    `        template.roamInRoomChance = ${formatFloat(formula.roamInRoomChance, 0.6)};`,
    '        // </STUDIO:TEMPLATE_STATS>',
  ].join('\n');
}

export function renderCritobCombatBlock(project: CreatureProject): string {
  const critob = project.fisobsCreature;
  const c = critob.combat;
  const canAttack = c?.enabled !== false;
  const dmg = c?.biteDamage ?? Math.max(0.55, Math.min(2.0, critob.creatureFormula.bodySize * 0.72));
  const windup = Math.max(0, Math.min(30, Math.round(c?.biteWindupTicks ?? 9)));
  const cooldown = Math.max(8, Math.min(160, Math.round(c?.biteCooldownTicks ?? 46)));
  const reach = c?.biteReachBonus ?? 2.0;
  const lethality =
    c?.biteLethality ?? Math.min(0.75, Math.max(0.35, critob.creatureFormula.bodySize * 0.36));
  const escapeMass = c?.heavyPreyEscapeMass ?? 2.4;
  return [
    '    // <STUDIO:COMBAT>',
    `    private static readonly bool CanAttack = ${canAttack ? 'true' : 'false'};`,
    `    private static readonly float BiteDamage = ${formatFloat(dmg, 1.4)};`,
    `    private static readonly int BiteWindupTicks = ${windup};`,
    `    private static readonly int BiteCooldownTicks = ${cooldown};`,
    `    private static readonly float BiteReachBonus = ${formatFloat(reach, 2.0)};`,
    `    private static readonly float BiteLethality = ${formatFloat(lethality, 0.65)};`,
    `    private static readonly float HeavyPreyEscapeMass = ${formatFloat(escapeMass, 2.4)};`,
    '    // </STUDIO:COMBAT>',
  ].join('\n');
}

export function renderCritobRelationshipsBlock(
  project: CreatureProject,
  className?: string,
): string {
  const critob = project.fisobsCreature;
  const warnings: CodegenWarning[] = [];
  const resolvedClass =
    className ||
    toSafeCSharpIdentifier(critob.critobId || project.name, 'CustomCreature', warnings, 'Critob ID');
  const filePath = `src/${resolvedClass}Critob.cs`;
  const outgoingLines = critob.relationships.outgoing.map((entry) =>
    buildRelationshipCall(entry, 'outgoing', warnings, filePath),
  );
  const incomingLines = critob.relationships.incoming.map((entry) =>
    buildRelationshipCall(entry, 'incoming', warnings, filePath),
  );
  const parts: string[] = ['        // <STUDIO:RELATIONSHIPS>'];
  if (outgoingLines.length > 0) {
    parts.push(`        // Outgoing relationships (${resolvedClass} -> other)`);
    parts.push(...outgoingLines);
  } else {
    parts.push('        // No custom outgoing relationships configured');
  }
  if (incomingLines.length > 0) {
    parts.push('');
    parts.push(`        // Incoming relationships (other -> ${resolvedClass})`);
    parts.push(...incomingLines);
  }
  parts.push('        // </STUDIO:RELATIONSHIPS>');
  return parts.join('\n');
}

function buildCritobCs(
  project: CreatureProject,
  namespaceName: string,
  className: string,
  warnings: CodegenWarning[],
): GeneratedFile {
  const critob = project.fisobsCreature;
  const formula = critob.creatureFormula;
  const filePath = `src/${className}Critob.cs`;

  const displayName = escapeCSharpString(critob.creatureDisplayName.trim() || className);
  const unlockId = toSafeCSharpIdentifier(
    critob.sandboxUnlock.unlockId || className,
    className,
    warnings,
    'Critob sandboxUnlock.unlockId',
  );

  const hasCustomIcon = Boolean(
    project.anatomy.sprites.sandboxIcon.dataUrl || project.anatomy.sprites.sandboxIcon.fileName,
  );
  const iconExpr = hasCustomIcon
    ? `new SimpleIcon("icon_${escapeCSharpString(className)}", Color.white)`
    : `new SimpleIcon("${escapeCSharpString(critob.sandboxUnlock.fallbackIconSprite || 'Kill_Mouse')}", ${hexToUnityColor(critob.sandboxUnlock.iconColor, '#38e8ff')})`;

  const ancestorRef = resolveCreatureTypeRef(
    critob.ancestorTemplate || 'LanternMouse',
    warnings,
    'Critob ancestorTemplate',
    filePath,
  );
  const ancestorExpr = ancestorRef.guard
    ? `${ancestorRef.guard} ? ${ancestorRef.expr} : CreatureTemplate.Type.LanternMouse`
    : ancestorRef.expr;

  const pathingAncestorId =
    critob.preBakedPathingAncestor?.trim() || critob.ancestorTemplate || 'LanternMouse';
  const pathingAncestorRef = resolveCreatureTypeRef(
    pathingAncestorId,
    warnings,
    'Critob preBakedPathingAncestor',
    filePath,
  );
  const pathingAncestorExpr = pathingAncestorRef.guard
    ? `${pathingAncestorRef.guard} ? ${pathingAncestorRef.expr} : CreatureTemplate.Type.LanternMouse`
    : pathingAncestorRef.expr;

  let pathingExpr: string;
  if (critob.preBakedPathingMode === 'None') {
    pathingExpr = 'PreBakedPathing.None';
  } else if (critob.preBakedPathingMode === 'Original') {
    pathingExpr = 'PreBakedPathing.Original';
  } else {
    pathingExpr = `PreBakedPathing.Ancestral(${pathingAncestorExpr})`;
  }

  const arenaFallbackId = critob.arenaFallback?.trim();
  let arenaFallbackBody = 'null';
  if (arenaFallbackId) {
    const fbRef = resolveCreatureTypeRef(
      arenaFallbackId,
      warnings,
      'Critob arenaFallback',
      filePath,
    );
    arenaFallbackBody = fbRef.guard
      ? `${fbRef.guard} ? ${fbRef.expr} : CreatureTemplate.Type.LanternMouse`
      : fbRef.expr;
  }

  const tileEntries = TILE_KEYS.map(
    (k) => `                ${k} = ${formatPathCost(critob.movementResistances.tiles[k])}`,
  ).join(',\n');

  const connEntries = CONNECTION_KEYS.map(
    (k) => `                ${k} = ${formatPathCost(critob.movementResistances.connections[k])}`,
  ).join(',\n');

  const outgoingLines = critob.relationships.outgoing.map((entry) =>
    buildRelationshipCall(entry, 'outgoing', warnings, filePath),
  );
  const incomingLines = critob.relationships.incoming.map((entry) =>
    buildRelationshipCall(entry, 'incoming', warnings, filePath),
  );

  const aliases = Array.from(
    new Set(
      [
        ...critob.worldFileAliases.map((a) => a.trim().toLowerCase()).filter(Boolean),
        className.toLowerCase(),
      ],
    ),
  );
  const aliasesLiteral = aliases.map((a) => `"${escapeCSharpString(a)}"`).join(', ');

  const killScoreExpr = critob.sandboxUnlock.killScoreConfigurable
    ? `KillScore.Configurable(${formatInt(critob.sandboxUnlock.killScore, 2)})`
    : `KillScore.Constant(${formatInt(critob.sandboxUnlock.killScore, 2)})`;

  const parentUnlockExpr = resolveSandboxUnlockRef(critob.sandboxUnlock.parentUnlockId);
  const registerUnlockBlock = critob.sandboxUnlock.enabled
    ? `
        MultiplayerUnlocks.SandboxUnlockID unlock = EnsureUnlockRegistered();
        RegisterUnlock(${killScoreExpr}, unlock, parent: ${parentUnlockExpr});`
    : '';

  const content = `using System.Collections.Generic;
using Fisobs.Core;
using Fisobs.Creatures;
using Fisobs.Properties;
using Fisobs.Sandbox;
using UnityEngine;

namespace ${namespaceName};

/// <summary>
/// Fisobs v5.1.1 Critob registration for "${displayName}".
/// Defines CreatureTemplate, CreatureFormula, TileResist/ConnectionResist,
/// Relationships, SandboxUnlock, and realized Creature/AI factories.
/// </summary>
public sealed class ${className}Critob : Critob
{
    public static CreatureTemplate.Type? ${className}Type { get; private set; }
    public static MultiplayerUnlocks.SandboxUnlockID? ${className}Unlock { get; private set; }

    public static CreatureTemplate.Type EnsureTypeRegistered()
    {
        return ${className}Type ??= new CreatureTemplate.Type("${escapeCSharpString(className)}", register: true);
    }

    public static MultiplayerUnlocks.SandboxUnlockID EnsureUnlockRegistered()
    {
        return ${className}Unlock ??= new MultiplayerUnlocks.SandboxUnlockID("${escapeCSharpString(unlockId)}", register: true);
    }

    public static void UnregisterEnums()
    {
        ${className}Type?.Unregister();
        ${className}Type = null;

        ${className}Unlock?.Unregister();
        ${className}Unlock = null;
    }

    public ${className}Critob() : base(EnsureTypeRegistered())
    {
        CreatureName = "${displayName}";
        Icon = ${iconExpr};
        LoadedPerformanceCost = ${formatFloat(critob.loadedPerformanceCost, 12)};
        SandboxPerformanceCost = new SandboxPerformanceCost(
            ${formatFloat(critob.sandboxPerformanceCost.linear, 0.3)},
            ${formatFloat(critob.sandboxPerformanceCost.exponential, 0.1)});
        ShelterDanger = ShelterDanger.${critob.shelterDanger};${registerUnlockBlock}
    }

    public override CreatureTemplate CreateTemplate()
    {
        CreatureTemplate.Type ancestor = ${ancestorExpr};

        var formula = new CreatureFormula(ancestor, Type, CreatureName)
        {
            HasAI = ${formula.hasAI ? 'true' : 'false'},
            InstantDeathDamage = ${formatFloat(formula.instantDeathDamage, 1.5)},
            Pathing = ${pathingExpr},
            DefaultRelationship = new CreatureTemplate.Relationship(
                CreatureTemplate.Relationship.Type.${formula.defaultRelationship.type},
                ${formatFloat(formula.defaultRelationship.intensity, 0)}),
${renderCritobAttackResistBlock(project)}
            TileResistances = new TileResist
            {
${tileEntries}
            },
            ConnectionResistances = new ConnectionResist
            {
${connEntries}
            }
        };

        CreatureTemplate template = formula.IntoTemplate();
${renderCritobTemplateStatsBlock(project)}
        template.communityID = CreatureCommunities.CommunityID.${formula.communityId};
        template.canFly = ${formula.canFly ? 'true' : 'false'};
        template.waterRelationship = CreatureTemplate.WaterRelationship.${critob.waterRelationship};
        template.shortcutColor = ${hexToUnityColor(project.anatomy.palette.accentColor, '#38e8ff')};
        return template;
    }

    public override void EstablishRelationships()
    {
        var r = new Relationships(Type);
        // <STUDIO:RELATIONSHIPS>
${outgoingLines.length > 0 ? `        // Outgoing relationships (${className} -> other)\n${outgoingLines.join('\n')}` : '        // No custom outgoing relationships configured'}
${incomingLines.length > 0 ? `\n        // Incoming relationships (other -> ${className})\n${incomingLines.join('\n')}` : ''}
        // </STUDIO:RELATIONSHIPS>
    }

    public override IEnumerable<string> WorldFileAliases() =>
        new[] { ${aliasesLiteral} };

    public override CreatureTemplate.Type? ArenaFallback() =>
        ${arenaFallbackBody};

    public override void CorpseIsEdible(Player player, Creature crit, ref bool canEatMeat)
    {
        canEatMeat = ${critob.corpseIsEdible ? 'true' : 'false'};
    }

    public override void GraspParalyzesPlayer(Creature.Grasp grasp, ref bool paralyzing)
    {
        paralyzing = ${critob.graspParalyzesPlayer ? 'true' : 'false'};
    }

    public override CreatureState CreateState(AbstractCreature acrit) =>
        new HealthState(acrit);

    public override ArtificialIntelligence CreateRealizedAI(AbstractCreature acrit) =>
        new ${className}AI(acrit, acrit.world);

    public override Creature CreateRealizedCreature(AbstractCreature acrit) =>
        new ${className}(acrit, acrit.world);

    public override ItemProperties Properties(Creature crit) =>
        new ${className}Properties();
}

public sealed class ${className}Properties : ItemProperties
{
    public override void Grabability(Player player, ref Player.ObjectGrabability grabability)
    {
        grabability = Player.ObjectGrabability.${critob.grabability};
    }
}
`;

  return {
    path: filePath,
    language: 'csharp',
    content,
    warnings: [],
  };
}

function buildCreatureCs(
  project: CreatureProject,
  namespaceName: string,
  className: string,
  topology: AnatomyTopology,
  sfxPlan: ResolvedSfxPlan,
): GeneratedFile {
  const critob = project.fisobsCreature;
  const rig = getEffectiveLocomotionRig(project);
  const rigScale = Math.max(0.5, Math.min(3.0, Number.isFinite(rig.rigScale) ? rig.rigScale : 1.0));
  const massScale = Math.pow(rigScale, 1.35);
  const skeletonRig = rig.skeletonRig;
  const isSkullcrawler = !critob.creatureFormula.canFly && skeletonRig === 'skullcrawler';
  const isSerpent = !critob.creatureFormula.canFly && skeletonRig === 'serpent';
  const isBiped = !critob.creatureFormula.canFly && skeletonRig === 'biped';
  const strideReach = Math.max(0.5, Math.min(2.2, Number.isFinite(rig.strideReach) ? rig.strideReach : 1.0));
  const bodyUndulation = Math.max(0.0, Math.min(2.2, Number.isFinite(rig.bodyUndulation) ? rig.bodyUndulation : 0.65));
  const lungePower = Math.max(0.5, Math.min(2.5, Number.isFinite(rig.lungePower) ? rig.lungePower : 1.0));
  const climbGrip = Math.max(0.0, Math.min(2.2, Number.isFinite(rig.climbGrip) ? rig.climbGrip : 1.0));
  const jawSnapOnHunt = rig.jawSnapOnHunt !== false;

  const {
    chunks,
    validConns,
    headIdx,
    driveIdx,
    detachedCoreIndices,
    detachedCoreOffsets,
  } = topology;

  const anchorChunk = chunks[headIdx];
  const originX = anchorChunk.x;
  const originY = anchorChunk.y;

  const chunkInitLines = chunks
    .map(
      (c, i) =>
        `        bodyChunks[${i}] = new BodyChunk(this, ${i}, Vector2.zero, ${formatFloat(Math.max(2, c.radius * rigScale), 8)}, ${formatFloat(Math.max(0.05, c.mass * massScale), 0.4)}); // ${escapeCSharpString(c.label)} (${c.role})`,
    )
    .join('\n');

  const connInitBlock =
    validConns.length > 0
      ? `        bodyChunkConnections = new BodyChunkConnection[${validConns.length}];\n` +
        validConns
          .map(
            (e, i) =>
              `        bodyChunkConnections[${i}] = new BodyChunkConnection(bodyChunks[${e.fromIdx}], bodyChunks[${e.toIdx}], ${formatFloat(Math.max(4, e.distance * rigScale), 14)}, BodyChunkConnection.Type.${e.type}, 1f, ${formatFloat(e.weightSymmetry, 0.5)});`,
          )
          .join('\n')
      : `        bodyChunkConnections = System.Array.Empty<BodyChunkConnection>();`;

  const offsetInitLines = chunks
    .map((c, i) => {
      const dx = (c.x - originX) * rigScale;
      // Canvas Y is downward; Rain World world Y is upward
      const dy = -(c.y - originY) * rigScale;
      return `        new Vector2(${formatFloat(dx)}, ${formatFloat(dy)}) /* ${i}: ${escapeCSharpString(c.label)} */`;
    })
    .join(',\n');

  const detachedIndicesLiteral = detachedCoreIndices.join(', ');
  const detachedOffsetsLiteral = detachedCoreOffsets
    .map((o) => `new Vector2(${formatFloat(o.dx * rigScale)}, ${formatFloat(o.dy * rigScale)})`)
    .join(', ');

  const canFly = critob.creatureFormula.canFly;
  const canClimbWalls =
    critob.movementResistances.tiles.Wall.legality === 'Allowed' ||
    critob.movementResistances.tiles.Wall.legality === 'Unwanted';
  const canClimbCeilings =
    critob.movementResistances.tiles.Ceiling.legality === 'Allowed' ||
    critob.movementResistances.tiles.Ceiling.legality === 'Unwanted';
  const patherType = critob.aiConfig.patherType;
  const stuckEnabled = critob.aiConfig.trackers.StuckTracker.enabled;
  const unstuckForce = formatFloat(critob.aiConfig.trackers.StuckTracker.unstuckBurstForce, 3.0);
  const rippleCompat = critob.aiConfig.watcherRippleCompat;
  const combatConstBlock = renderCritobCombatBlock(project);

  // Lookahead helper: queries FollowPath from head.pos (bodyChunks[0]) and steps forward
  // (5 steps for flyers; 2-3 steps for ground/climbers stopping immediately on jumps/shortcuts).
  let lookaheadCallExpr: string;
  if (patherType === 'FlierPather') {
    lookaheadCallExpr = `pather is CicadaPather fp ? fp.FollowPath(cur, actuallyFollowingThisPath: step == 0) : default`;
  } else if (patherType === 'StandardPather') {
    lookaheadCallExpr = `pather is StandardPather sp ? sp.FollowPath(cur, actuallyFollowingThisPath: step == 0) : default`;
  } else {
    lookaheadCallExpr = `default`;
  }

  const maxLookaheadSteps = canFly ? 5 : 3;
  const groundSpecialBreak = canFly
    ? ''
    : `
            if (conn.type == MovementConnection.MovementType.ReachUp
                || conn.type == MovementConnection.MovementType.DoubleReachUp
                || conn.type == MovementConnection.MovementType.ReachOverGap
                || conn.type == MovementConnection.MovementType.DropToFloor
                || conn.type == MovementConnection.MovementType.DropToClimb
                || conn.type == MovementConnection.MovementType.OpenDiagonal)
            {
                lookahead = room.MiddleOfTile(conn.DestTile);
                break;
            }`;

  const lookaheadMethod = `
    /// <summary>
    /// Walks up to ${maxLookaheadSteps} consecutive PathFinder steps ahead from the head chunk so steering aims
    /// smoothly ahead while honoring immediate shortcuts, jumps, and climbs.
    /// </summary>
    private Vector2? GetLookaheadTarget(PathFinder? pather, WorldCoordinate start, out MovementConnection firstConn)
    {
        firstConn = default;
        if (room == null || pather == null) return null;

        WorldCoordinate cur = start;
        Vector2? lookahead = null;
        Vector2 prevDir = Vector2.zero;

        for (int step = 0; step < ${maxLookaheadSteps}; step++)
        {
            MovementConnection conn = ${lookaheadCallExpr};
            if (conn == default) break;
            if (step == 0) firstConn = conn;

            if (conn.type == MovementConnection.MovementType.ShortCut
                || conn.type == MovementConnection.MovementType.NPCTransportation
                || conn.type == MovementConnection.MovementType.BigCreatureShortCutSqueeze
                || conn.type == MovementConnection.MovementType.BetweenRooms
                || conn.type == MovementConnection.MovementType.OutsideRoom)
            {
                lookahead ??= room.MiddleOfTile(conn.DestTile);
                break;
            }${groundSpecialBreak}

            Vector2 destPos = room.MiddleOfTile(conn.DestTile);
            Vector2 stepDir = Custom.DirVec(room.MiddleOfTile(cur), destPos);
            if (step > 0 && Vector2.Dot(prevDir, stepDir) < -0.25f)
            {
                break;
            }

            lookahead = destPos;
            prevDir = stepDir;
            cur = conn.destinationCoord;
        }

        return lookahead;
    }
`;

  const detachedLureBlock =
    detachedCoreIndices.length > 0
      ? `
        // Gentle buoyant float on detached core/lure chunks (lets BodyChunkConnection carry tension with zero spin torque)
        Vector2 lurePerp = new Vector2(-FacingDir.y, FacingDir.x);
        if (FacingDir.x < 0f) lurePerp = -lurePerp;
        for (int d = 0; d < DetachedCoreIndices.Length; d++)
        {
            BodyChunk lure = bodyChunks[DetachedCoreIndices[d]];
            Vector2 local = DetachedCoreOffsets[d];
            Vector2 ideal = head.pos
                + FacingDir * local.x
                + lurePerp * local.y
                + Vector2.up * (Mathf.Sin(_flightPhase * 1.2f + d) * 2.5f);
            lure.vel += (ideal - lure.pos) * 0.03f;
        }`
      : '';

  const locomotionBlock = canFly
    ? `        IsClimbing = false;
        IsCrouching = false;
        IsSwimming = head.submersion > 0.2f;
        IsGrounded = !IsSwimming && head.contactPoint.y < 0;

        // Cancel gravity smoothly on EVERY body chunk; let real BodyChunkConnection carry the torso & tail organically
        for (int i = 0; i < bodyChunks.Length; i++)
        {
            BodyChunk chunk = bodyChunks[i];
            chunk.vel.y += gravity * 0.985f;
            chunk.vel *= 0.94f;
            if (chunk.submersion > 0.1f)
            {
                chunk.vel.y += 0.9f;
            }
        }

        // Smooth terrain avoidance around the head so the creature swoops cleanly around walls/floors/ceilings
        Vector2 avoid = ComputeTerrainAvoidance(head.pos, 46f);

        if (_postBiteRetreat > 0)
        {
            Vector2 bankDir = (_retreatDir + avoid * 1.1f).normalized;
            head.vel = Vector2.Lerp(head.vel, bankDir * 7.4f, 0.10f);
        }
        else if (ai.IsHovering && !ai.IsHunting && !ai.IsFleeing)
        {
            // Calm hover/perch scan at patrol waypoint — zero circling or spinning
            Vector2 hoverVel = new Vector2(0f, Mathf.Sin(_flightPhase) * 0.65f) + avoid * 1.4f;
            head.vel = Vector2.Lerp(head.vel, hoverVel, 0.10f);
        }
        else
        {
            Vector2 desiredDir = targetPos.HasValue
                ? Custom.DirVec(head.pos, targetPos.Value)
                : FacingDir;
            Vector2 steerDir = desiredDir + avoid * 1.2f;
            if (steerDir.sqrMagnitude < 0.001f) steerDir = FacingDir;
            steerDir.Normalize();

            float cruiseSpeed = (ai.IsFleeing ? 8.2f : (ai.IsHunting ? 7.2f : 4.8f)) * PersonalitySpeedMul;
            float distFactor = (!ai.IsHunting && !ai.IsFleeing && targetPos.HasValue)
                ? Mathf.Clamp(Custom.Dist(head.pos, targetPos.Value) / 110f, 0.35f, 1f)
                : 1f;

            Vector2 desiredVel = steerDir * (cruiseSpeed * distFactor)
                + new Vector2(0f, Mathf.Sin(_flightPhase) * 0.35f);
            head.vel = Vector2.Lerp(head.vel, desiredVel, 0.10f);
        }

        // Gentle trailing drag on body segments (no rigid -FacingDir yank that fights BodyChunkConnection!)
        for (int i = 1; i < bodyChunks.Length; i++)
        {
            bodyChunks[i].vel *= 0.92f;
        }

        if (DriveChunkIndex != HeadChunkIndex && DriveChunkIndex < bodyChunks.Length)
        {
            // Subtle dorsal stability on chest/torso chunk without injecting rotational torque
            bodyChunks[DriveChunkIndex].vel.y += Mathf.Sin(_flightPhase - 0.6f) * 0.14f;
        }
${detachedLureBlock}
        if (head.vel.sqrMagnitude > 0.4f)
        {
            FacingDir = Vector2.Lerp(FacingDir, head.vel.normalized, 0.12f);
            if (FacingDir.sqrMagnitude < 0.001f) FacingDir = Vector2.right;
            FacingDir.Normalize();
        }`
    : `        // Surface, pole, wall, ceiling & water grip detection
        bool inWater = head.submersion > 0.2f || drive.submersion > 0.2f;
        bool onBeam = room.GetTile(head.pos).AnyBeam || room.GetTile(drive.pos).AnyBeam;
        bool nearFloor = head.contactPoint.y < 0
            || drive.contactPoint.y < 0
            || IsStandableTile(room.GetTile(head.pos + Vector2.down * (head.rad + 8f)))
            || IsStandableTile(room.GetTile(drive.pos + Vector2.down * (drive.rad + 8f)));
        bool nearWall = CanClimbWalls && (HasAdjacentClimbSurface(head.pos, 22f) || HasAdjacentClimbSurface(drive.pos, 22f));
        bool nearCeiling = CanClimbCeilings && (room.GetTile(head.pos + Vector2.up * 22f).Solid || room.GetTile(drive.pos + Vector2.up * 22f).Solid);
        bool wantClimb = (nearWall || nearCeiling)
            && (!nearFloor
                || (targetPos.HasValue && targetPos.Value.y > head.pos.y + 18f)
                || firstConn.type == MovementConnection.MovementType.ReachUp
                || firstConn.type == MovementConnection.MovementType.DoubleReachUp
                || firstConn.type == MovementConnection.MovementType.CeilingSlope);

        IsSwimming = inWater;
        IsClimbing = !inWater && _gripLostTimer == 0 && (onBeam || wantClimb);
        IsGrounded = !inWater && !IsClimbing && nearFloor;
        IsCrouching = _pounceCharge > 0 || (ai.IsHovering && IsGrounded && !ai.IsHunting && !ai.IsFleeing);

        ${className}Graphics? gfxRef = graphicsModule as ${className}Graphics;
        float limbGrip = gfxRef != null ? gfxRef.LimbGripRatio : (IsGrounded ? 1f : 0f);
        float climbGripRatio = gfxRef != null ? gfxRef.ClimbingGripRatio : 1f;
        Vector2 limbPull = gfxRef != null ? gfxRef.PlantedGripPull : Vector2.zero;

        // Coiled stalk-crouch & predatory pounce launch${isSkullcrawler ? ' (Skullcrawler rear-up lunge)' : ''}
        if (_pounceCharge > 0)
        {
            _pounceCharge--;
            head.vel.x *= 0.72f;
            if (DriveChunkIndex != HeadChunkIndex) drive.vel.x *= 0.72f;
            ${isSkullcrawler ? 'head.vel.y += 0.90f;\n            if (DriveChunkIndex != HeadChunkIndex) drive.vel.y += 0.65f;' : 'head.vel.y -= 0.15f;'}
            FacingDir = Vector2.Lerp(FacingDir, _pounceDir, 0.35f).normalized;

            if (_pounceCharge == 0)
            {
                Vector2 launch = _pounceDir * (${isSkullcrawler ? '11.6f' : '10.5f'} * LungePower * PersonalityLungeMul) + Vector2.up * (${isSkullcrawler ? '5.4f' : '4.8f'} * Mathf.Sqrt(LungePower * PersonalityLungeMul));
                head.vel += launch;
                if (DriveChunkIndex != HeadChunkIndex) drive.vel += launch * ${isSkullcrawler ? '0.86f' : '0.72f'};
                ${sfxPlan.lunge.enabled ? `${buildSfxPlayCall(sfxPlan.lunge, 'head', 'PersonalityVoicePitch')}\n                ` : ''}_lungeCooldown = 68;
                _jumpCooldown = 24;
            }
        }
        else if (_postBiteRetreat > 0)
        {
            float retreatX = Mathf.Abs(_retreatDir.x) > 0.1f ? Mathf.Sign(_retreatDir.x) : -Mathf.Sign(FacingDir.x);
            head.vel.x = Mathf.Lerp(head.vel.x, retreatX * 4.6f, 0.16f);
            if (IsClimbing)
            {
                for (int i = 0; i < bodyChunks.Length; i++)
                {
                    bodyChunks[i].vel.y += gravity * 0.96f;
                    bodyChunks[i].vel *= 0.85f;
                }
            }
        }
        else if (inWater)
        {
            // Buoyant undulating swimming toward target / surface${isSkullcrawler || isSerpent ? ' (serpentine S-wave propulsion)' : ''}
            Vector2 swimDir = targetPos.HasValue
                ? Custom.DirVec(head.pos, targetPos.Value)
                : new Vector2(FacingDir.x >= 0f ? 0.7f : -0.7f, 0.7f);
            if (head.submersion > 0.65f && swimDir.y < 0.25f)
            {
                swimDir = (swimDir + Vector2.up * 0.55f).normalized;
            }

            float swimBoost = (ai.IsFleeing ? 1.35f : (ai.IsHunting ? 1.25f : 1.0f)) * ${isSerpent ? '1.25f' : isSkullcrawler ? '1.18f' : '1.0f'};
            Vector2 swimPerp = Custom.PerpendicularVector(swimDir);
            float kick = Mathf.Sin(_flightPhase * 2.1f) * (0.45f + BodyUndulation * 0.35f);

            for (int i = 0; i < bodyChunks.Length; i++)
            {
                bodyChunks[i].vel.y += gravity * 0.86f + 0.35f;
                bodyChunks[i].vel *= 0.92f;
                if (i >= 2 && BodyUndulation > 0.05f)
                {
                    bodyChunks[i].vel += swimPerp * (Mathf.Sin(_flightPhase * 2.1f - i * 0.85f) * 0.42f * BodyUndulation);
                }
            }
            head.vel += (swimDir * (0.95f * swimBoost)) + swimPerp * kick;
            if (DriveChunkIndex != HeadChunkIndex)
            {
                drive.vel += (swimDir * (0.65f * swimBoost)) - swimPerp * (kick * 0.7f);
            }
        }
        else if (IsClimbing)
        {
            // Pole, wall & ceiling climbing: scale gravity cancellation & thrust directly with real planted footholds!
            float gripFactor = Mathf.Clamp(ClimbGrip, 0.5f, 2.0f);
            float activeHold = Mathf.Clamp(climbGripRatio, 0.15f, 1f);
            bool hasRealHold = climbGripRatio >= 0.25f;
            for (int i = 0; i < bodyChunks.Length; i++)
            {
                bodyChunks[i].vel.y += gravity * (0.96f * activeHold);
                bodyChunks[i].vel *= Mathf.Lerp(0.95f, 0.84f, activeHold);
            }
            if (hasRealHold && limbPull.sqrMagnitude > 0.0001f)
            {
                drive.vel += limbPull * 0.22f;
            }

            if (ai.IsHovering && !ai.IsHunting && !ai.IsFleeing)
            {
                // Calmly cling to pole or wall perch while scanning the room
                head.vel = Vector2.Lerp(head.vel, Vector2.zero, 0.28f * activeHold);
            }
            else
            {
                Vector2 climbDir = targetPos.HasValue
                    ? Custom.DirVec(head.pos, targetPos.Value)
                    : Vector2.up;
                float climbSpeed = (ai.IsFleeing ? 5.6f : (ai.IsHunting ? 5.0f : 3.6f)) * (0.72f + gripFactor * 0.32f) * PersonalitySpeedMul * (0.40f + 0.60f * activeHold);
                head.vel = Vector2.Lerp(head.vel, climbDir * climbSpeed, 0.24f * activeHold);
                if (DriveChunkIndex != HeadChunkIndex)
                {
                    drive.vel = Vector2.Lerp(drive.vel, climbDir * (climbSpeed * ${isSkullcrawler ? '0.94f' : '0.82f'}), 0.18f * activeHold);
                }
                for (int i = 2; i < bodyChunks.Length; i++)
                {
                    bodyChunks[i].vel = Vector2.Lerp(bodyChunks[i].vel, climbDir * (climbSpeed * 0.75f), 0.12f * activeHold);
                }
            }
        }
        else if (ai.IsHovering && !ai.IsHunting && !ai.IsFleeing)
        {
            // Calm perch/crouch pause on floor or ledge while scanning the room
            head.vel.x *= 0.76f;
            if (DriveChunkIndex != HeadChunkIndex) drive.vel.x *= 0.76f;
        }
        else
        {
            // Weightful Rain World ${skeletonRig} traction along floors and slopes
            Vector2 desiredDir = targetPos.HasValue
                ? Custom.DirVec(head.pos, targetPos.Value)
                : new Vector2(FacingDir.x >= 0f ? 1f : -1f, 0f);
            float dirX = Mathf.Abs(desiredDir.x) > 0.08f
                ? Mathf.Sign(desiredDir.x)
                : (FacingDir.x >= 0f ? 1f : -1f);

            float walkSpeed = (ai.IsFleeing ? 7.2f : (ai.IsHunting ? 6.4f : 4.2f)) * (0.78f + StrideReach * 0.24f) * PersonalitySpeedMul;
            float traction = IsGrounded ? Mathf.Lerp(0.55f, 1.0f, limbGrip) : 0.28f;
            float distFactor = (!ai.IsHunting && !ai.IsFleeing && targetPos.HasValue)
                ? Mathf.Clamp(Custom.Dist(head.pos, targetPos.Value) / 70f, 0.4f, 1f)
                : 1f;
${
  isSkullcrawler
    ? `            // Skullcrawler 2-forelimb hauling surge: alternating arm pull when prowling,
            // explosive double-arm power bounds when chasing prey or fleeing!
            _haulPhase += (ai.IsHunting || ai.IsFleeing) ? 0.24f : 0.14f;
            float haulPulse = (ai.IsHunting || ai.IsFleeing)
                ? (0.78f + 0.68f * Mathf.Max(0f, Mathf.Sin(_haulPhase * 1.45f)) * Mathf.Clamp(LungePower * PersonalityLungeMul, 0.7f, 1.8f))
                : (0.72f + 0.48f * Mathf.Abs(Mathf.Sin(_haulPhase)));
            float targetVx = dirX * walkSpeed * distFactor * haulPulse;
            head.vel.x = Mathf.Lerp(head.vel.x, targetVx, IsGrounded ? 0.25f * traction : 0.06f);
            if (DriveChunkIndex != HeadChunkIndex)
            {
                drive.vel.x = Mathf.Lerp(drive.vel.x, targetVx * 0.96f, IsGrounded ? 0.22f * traction : 0.05f);
            }
            if (IsGrounded)
            {
                // Rear shoulders slightly on each forelimb pull so the arched carapace towers over the floor
                float pullLift = Mathf.Max(0f, Mathf.Sin(_haulPhase)) * 0.55f;
                head.vel.y += 0.34f + pullLift * 0.4f;
                if (DriveChunkIndex != HeadChunkIndex) drive.vel.y += 0.30f + pullLift;
                if (limbPull.sqrMagnitude > 0.0001f)
                {
                    drive.vel += limbPull * 0.30f;
                    head.vel += limbPull * 0.16f;
                }
            }
            // Travelling sinusoidal S-wave undulation along the legless serpentine hind-body (chunks i >= 2)
            for (int i = 2; i < bodyChunks.Length; i++)
            {
                float wave = Mathf.Sin(_flightPhase * 1.85f - i * 0.85f) * (0.48f * BodyUndulation);
                bodyChunks[i].vel.x = Mathf.Lerp(bodyChunks[i].vel.x, targetVx * 0.86f, 0.10f);
                bodyChunks[i].vel.y += wave * (IsGrounded ? 0.45f : 0.25f);
            }`
    : isSerpent
      ? `            // Limbless serpentine slithering: travelling S-wave propulsion along all spine segments
            float slitherPulse = 0.82f + 0.35f * Mathf.Abs(Mathf.Sin(_flightPhase * 2.1f));
            float targetVx = dirX * walkSpeed * distFactor * slitherPulse;
            head.vel.x = Mathf.Lerp(head.vel.x, targetVx, IsGrounded ? 0.24f * traction : 0.06f);
            if (IsGrounded && limbPull.sqrMagnitude > 0.0001f)
            {
                drive.vel += limbPull * 0.20f;
            }
            for (int i = 1; i < bodyChunks.Length; i++)
            {
                float wave = Mathf.Sin(_flightPhase * 2.1f - i * 0.95f) * (0.55f * BodyUndulation);
                bodyChunks[i].vel.x = Mathf.Lerp(bodyChunks[i].vel.x, targetVx * 0.92f, 0.14f);
                bodyChunks[i].vel.y += wave * 0.45f;
            }`
      : `            head.vel.x = Mathf.Lerp(head.vel.x, dirX * walkSpeed * distFactor, IsGrounded ? 0.22f * traction : 0.06f);
            if (DriveChunkIndex != HeadChunkIndex)
            {
                drive.vel.x = Mathf.Lerp(drive.vel.x, dirX * walkSpeed * distFactor * 0.92f, IsGrounded ? 0.16f * traction : 0.04f);
            }
            if (IsGrounded && limbPull.sqrMagnitude > 0.0001f)
            {
                drive.vel += limbPull * 0.24f;
            }

            // Subtle head/postural lift while running so the creature clears slopes cleanly
            if (IsGrounded && Mathf.Abs(head.vel.x) > 1.2f)
            {
                head.vel.y += ${isBiped ? '0.48f' : '0.25f'};
            }`
}

            // Deliberate arc-computed leap over 1-2 tile ledges, gaps, and ReachUp/ReachOverGap connections
            bool blockedHoriz = head.contactPoint.x != 0 || drive.contactPoint.x != 0;
            Vector2 probeAhead = head.pos + new Vector2(dirX * (head.rad + 14f), 0f);
            bool stepAhead = room.GetTile(probeAhead).Solid
                && (!room.GetTile(probeAhead + Vector2.up * 22f).Solid
                    || !room.GetTile(probeAhead + Vector2.up * 42f).Solid);
            bool leapConn = firstConn != default && (
                firstConn.type == MovementConnection.MovementType.ReachUp
                || firstConn.type == MovementConnection.MovementType.DoubleReachUp
                || firstConn.type == MovementConnection.MovementType.ReachOverGap
                || firstConn.type == MovementConnection.MovementType.DropToClimb
                || firstConn.type == MovementConnection.MovementType.OpenDiagonal);
            bool targetHigher = targetPos.HasValue
                && targetPos.Value.y > head.pos.y + 34f
                && Mathf.Abs(targetPos.Value.x - head.pos.x) < 120f;

            if (_jumpCooldown == 0 && IsGrounded && (blockedHoriz || stepAhead || leapConn || targetHigher))
            {
                float dy = targetPos.HasValue ? Mathf.Clamp(targetPos.Value.y - head.pos.y, 16f, 110f) : 36f;
                float jumpY = Mathf.Clamp((${isBiped ? '9.8f' : '8.4f'} + dy * 0.032f) * Mathf.Sqrt(LungePower), 8.5f, ${isBiped ? '14.5f' : '12.8f'});
                head.vel.x = dirX * (6.5f * Mathf.Clamp(LungePower, 0.8f, 1.5f));
                head.vel.y = jumpY;
                if (DriveChunkIndex != HeadChunkIndex)
                {
                    drive.vel.x = dirX * (5.8f * Mathf.Clamp(LungePower, 0.8f, 1.5f));
                    drive.vel.y = jumpY * 0.88f;
                }
                _jumpCooldown = 26;
            }
        }
${isSkullcrawler ? `        // Violent Skullcrawler head-thrash impulse right after clamping jaws onto prey (when not actively carrying)
        if (_thrashTimer > 0 && !HasPreyInJaws)
        {
            Vector2 thrashPerp = Custom.PerpendicularVector(FacingDir);
            head.vel += thrashPerp * (Mathf.Sin(_thrashTimer * 1.6f) * 3.6f);
        }\n` : ''}${detachedLureBlock}
        float desiredJaw = HasPreyInJaws
            ? ((_thrashTimer >= 11 && _thrashTimer <= 14) ? 0.55f : 0.04f)
            : (JawSnapOnHunt && (_pounceCharge > 0 || (ai.IsHunting && ai.ActivePreyChunk != null && Custom.DistLess(head.pos, ai.ActivePreyChunk.pos, 110f * RigScale))) ? 1f : 0f);
        JawOpen = Mathf.Lerp(JawOpen, desiredJaw, desiredJaw > JawOpen ? 0.36f : 0.22f);

        if (head.vel.sqrMagnitude > 0.35f && _pounceCharge == 0)
        {
            FacingDir = Vector2.Lerp(FacingDir, head.vel.normalized, 0.14f);
            if (FacingDir.sqrMagnitude < 0.001f) FacingDir = Vector2.right;
            FacingDir.Normalize();
        }`;

  const unstickBlock = canFly
    ? stuckEnabled
      ? `
        if (ai.stuckTracker != null && ai.stuckTracker.Utility() > 0.65f && !ai.IsHovering)
        {
            Vector2 unstick = Custom.RNV() * ${unstuckForce};
            unstick.y = Mathf.Abs(unstick.y) * 0.65f + 1.2f;
            head.vel += unstick;
        }`
      : ''
    : `
        // Progress watchdog + StuckTracker escalation: break out of corners and pick a fresh reachable perch
        if (!ai.IsHovering && _pounceCharge == 0 && targetPos.HasValue)
        {
            if (Custom.Dist(head.pos, _lastProgressPos) > 18f)
            {
                _lastProgressPos = head.pos;
                _stagnantTicks = 0;
            }
            else
            {
                _stagnantTicks++;
            }

            bool trackerStuck = ${stuckEnabled ? 'ai.stuckTracker != null && ai.stuckTracker.Utility() > 0.65f' : 'false'};
            if (_stagnantTicks > 70 || trackerStuck)
            {
                float escapeDir = Random.value < 0.5f ? -1f : 1f;
                head.vel += new Vector2(escapeDir * Mathf.Max(4.2f, ${unstuckForce}), 7.4f);
                if (DriveChunkIndex != HeadChunkIndex)
                {
                    drive.vel += new Vector2(escapeDir * 3.4f, 6.2f);
                }
                _stagnantTicks = 0;
                _lastProgressPos = head.pos;
                _jumpCooldown = 24;
                ai.NotifyStuck();
            }
        }
        else
        {
            _lastProgressPos = head.pos;
            _stagnantTicks = 0;
        }`;

  const terrainHelperMethods = canFly
    ? `
    private Vector2 ComputeTerrainAvoidance(Vector2 origin, float lookAhead)
    {
        if (room == null) return Vector2.zero;

        Vector2 push = Vector2.zero;
        for (int i = 0; i < AvoidProbeDirs.Length; i++)
        {
            Vector2 probe = AvoidProbeDirs[i];
            Room.Tile nearTile = room.GetTile(origin + probe * (lookAhead * 0.5f));
            if (nearTile.Solid || nearTile.DeepWater)
            {
                push -= probe * 1.1f;
                continue;
            }

            Room.Tile farTile = room.GetTile(origin + probe * lookAhead);
            if (farTile.Solid || farTile.DeepWater)
            {
                push -= probe * 0.5f;
            }
        }

        if (push.sqrMagnitude > 1f) push.Normalize();
        return push;
    }
`
    : `
    private static bool IsStandableTile(Room.Tile tile) =>
        tile.Solid
        || tile.Terrain == Room.Tile.TerrainType.Floor
        || tile.Terrain == Room.Tile.TerrainType.Slope;

    private bool HasAdjacentClimbSurface(Vector2 pos, float reach)
    {
        if (room == null) return false;
        return room.GetTile(pos + Vector2.left * reach).Solid
            || room.GetTile(pos + Vector2.right * reach).Solid;
    }
`;

  const avoidProbeField = canFly
    ? `    private static readonly Vector2[] AvoidProbeDirs =
    {
        new Vector2(1f, 0f),
        new Vector2(-1f, 0f),
        new Vector2(0f, 1f),
        new Vector2(0f, -1f),
        new Vector2(0.707f, 0.707f),
        new Vector2(-0.707f, 0.707f),
        new Vector2(0.707f, -0.707f),
        new Vector2(-0.707f, -0.707f)
    };
`
    : '';

  const hasIkLegsInAnatomy = project.anatomy.appendages.some((a) => a.type === 'leg');
  const hasArmoredFront = critob.creatureFormula.damageResist >= 2.5;
  const hurtSfxCall = buildSfxPlayCall(sfxPlan.hurt, 'hitChunk ?? bodyChunks[HeadChunkIndex]', 'PersonalityVoicePitch');
  const deathSfxCall = buildSfxPlayCall(sfxPlan.death, 'bodyChunks[HeadChunkIndex]', 'PersonalityVoicePitch');
  const stepSfxCall = buildSfxPlayCall(sfxPlan.step, 'bodyChunks[DriveChunkIndex]');
  const idleVoiceSfxCall = buildSfxPlayCall(sfxPlan.idleVoice, 'head', 'PersonalityVoicePitch');
  const hissSfxCall = buildSfxPlayCall(sfxPlan.hiss, 'head', 'PersonalityVoicePitch');
  const lungeSfxCall = buildSfxPlayCall(sfxPlan.lunge, 'head', 'PersonalityVoicePitch');
  const biteSfxCall = buildSfxPlayCall(sfxPlan.bite, 'head');

  const armoredFrontDeflectBlock = hasArmoredFront
    ? `
        // Armored front carapace / skull spear deflection (frontal hits on chunks 0..1 deflect with bone sparks + 0.25x chip!)
        bool isFrontArmorChunk = hitChunk != null && hitChunk.index <= 1;
        if (isFrontArmorChunk && type == DamageType.Stab && source?.owner is Spear && !dead)
        {
            Vector2 hitDir = directionAndMomentum.HasValue && directionAndMomentum.Value.sqrMagnitude > 0.01f
                ? directionAndMomentum.Value.normalized
                : Custom.DirVec(source.pos, hitChunk!.pos);
            bool frontalStrike = Vector2.Dot(hitDir, FacingDir) < 0.25f;
            if (frontalStrike)
            {
                if (room != null)
                {
                    room.PlaySound(SoundID.Lizard_Head_Shield_Deflect, hitChunk!, false, 1.0f, 0.88f * PersonalityVoicePitch);
                    Vector2 sparkOrigin = hitChunk!.pos - hitDir * (hitChunk.rad * 0.6f);
                    for (int s = 0; s < 6; s++)
                    {
                        Vector2 sparkVel = (-hitDir + Custom.RNV() * 0.75f).normalized * Random.Range(5f, 12f);
                        room.AddObject(new Spark(sparkOrigin, sparkVel, new Color(0.92f, 0.88f, 0.76f), null, 10, 18));
                    }
                }
                damage *= 0.25f;
                stunBonus *= 0.25f;
                if (directionAndMomentum.HasValue)
                {
                    directionAndMomentum = directionAndMomentum.Value * 0.45f;
                }
                base.Violence(source, directionAndMomentum, hitChunk, hitAppendage, type, damage, stunBonus);
                return;
            }
        }`
    : '';

  const gripBreakBlock = canFly
    ? ''
    : `
        if (!dead && (type == DamageType.Stab || damage >= 0.45f || stunBonus >= 22f))
        {
            // Heavy / spear blow breaks wall & pole foothold grip so the creature genuinely loses traction!
            _gripLostTimer = 16;
            if (graphicsModule is ${className}Graphics gfx)
            {
                gfx.DetachAllLimbs(16);
            }
        }`;

  const violenceOverride = `
    public override void Violence(
        BodyChunk source,
        Vector2? directionAndMomentum,
        BodyChunk hitChunk,
        Appendage.Pos hitAppendage,
        DamageType type,
        float damage,
        float stunBonus)
    {${
      rippleCompat
        ? `
        if (ModManager.Watcher && source != null && !RippleViolenceCheck(source))
        {
            return;
        }`
        : ''
    }${armoredFrontDeflectBlock}
        if (HasPreyInJaws && (damage >= 0.4f || stunBonus >= 20f))
        {
            // Authentic Rain World spear/rock rescue: striking the predator releases grabbed prey!
            LoseAllGrasps();
            _thrashTimer = 0;
            _biteCooldown = 42;
        }${gripBreakBlock}${
          sfxPlan.hurt.enabled
            ? `
        if (!dead && damage > 0.05f)
        {
            ${hurtSfxCall}
        }`
            : ''
        }

        base.Violence(source, directionAndMomentum, hitChunk, hitAppendage, type, damage, stunBonus);
    }
`;

  const dieOverride = `
    public override void Die()
    {
        bool wasDead = dead;
        LoseAllGrasps();
        base.Die();${
          sfxPlan.death.enabled
            ? `
        if (!wasDead && dead)
        {
            ${deathSfxCall}
        }`
            : `
        _ = wasDead;`
        }
    }
`;

  const notifyFootPlantMethod = `
    public void NotifyFootPlant(Vector2 footPos, Color dustTint)
    {
        if (dead || room == null) return;
        if (!IsSwimming && (IsGrounded || IsClimbing))
        {
            int dustCount = bodyChunks[DriveChunkIndex].vel.magnitude > 3.2f ? 3 : 2;
            for (int d = 0; d < dustCount; d++)
            {
                Vector2 dustVel = new Vector2(Random.Range(-1.8f, 1.8f), Random.Range(0.7f, 2.4f));
                room.AddObject(new Spark(footPos, dustVel, dustTint, null, 7, 13));
            }
        }${
          sfxPlan.step.enabled
            ? `
        if (_stepSfxCooldown <= 0)
        {
            ${stepSfxCall}
            _stepSfxCooldown = 10;
        }`
            : ''
        }
    }
`;

  const sfxCooldownFields = [
    sfxPlan.idleVoice.enabled ? '    private int _idleVoiceCooldown = 150;' : '',
    sfxPlan.hiss.enabled ? '    private int _hissSfxCooldown;' : '',
    sfxPlan.step.enabled ? '    private int _stepSfxCooldown;' : '',
  ]
    .filter(Boolean)
    .join('\n');

  const sfxCooldownTicks = [
    sfxPlan.idleVoice.enabled ? '        if (_idleVoiceCooldown > 0) _idleVoiceCooldown--;' : '',
    sfxPlan.hiss.enabled ? '        if (_hissSfxCooldown > 0) _hissSfxCooldown--;' : '',
    sfxPlan.step.enabled ? '        if (_stepSfxCooldown > 0) _stepSfxCooldown--;' : '',
  ]
    .filter(Boolean)
    .join('\n');

  const ambientSfxBlock = [
    sfxPlan.idleVoice.enabled
      ? `
        if (_idleVoiceCooldown == 0 && !ai.IsHunting && !ai.IsFleeing)
        {
            ${idleVoiceSfxCall}
            _idleVoiceCooldown = Random.Range(190, 340);
        }`
      : '',
    sfxPlan.hiss.enabled
      ? `
        if (_hissSfxCooldown == 0 && (ai.IsFleeing || (ai.IsHunting && ai.ActivePreyChunk != null && Custom.DistLess(head.pos, ai.ActivePreyChunk.pos, 220f * RigScale))))
        {
            ${hissSfxCall}
            _hissSfxCooldown = 115;
        }`
      : '',
    sfxPlan.step.enabled && !canFly && !hasIkLegsInAnatomy
      ? `
        if (_stepSfxCooldown == 0 && IsGrounded && Mathf.Abs(head.vel.x) > 1.8f)
        {
            ${stepSfxCall}
            _stepSfxCooldown = 18;
        }`
      : '',
  ]
    .filter(Boolean)
    .join('');

  const biteRippleGuard = rippleCompat
    ? `(!ModManager.Watcher || abstractCreature.IsSameRippleLayer(preyCrit.abstractCreature.rippleLayer))`
    : `true`;

  const huntLungeSnippet = canFly
    ? `            if (dist < 115f * RigScale && _lungeCooldown == 0)
            {
                head.vel = Vector2.Lerp(head.vel, toPrey * (10.5f * LungePower * PersonalityLungeMul), 0.55f);
                ${sfxPlan.lunge.enabled ? `${lungeSfxCall}\n                ` : ''}_lungeCooldown = 60;
                if (JawSnapOnHunt) JawOpen = 1f;
            }`
    : `            if (_pounceCharge == 0 && dist >= 70f * RigScale && dist <= 200f * RigScale && _lungeCooldown == 0 && (IsGrounded || IsClimbing) && room.VisualContact(head.pos, preyChunk.pos))
            {
                _pounceDir = toPrey;
                _pounceCharge = ${isSkullcrawler ? 12 : 10};${
                  sfxPlan.hiss.enabled
                    ? `\n                if (_hissSfxCooldown == 0) { ${hissSfxCall} _hissSfxCooldown = 85; }`
                    : ''
                }
            }`;

  const content = `using RWCustom;
using UnityEngine;

namespace ${namespaceName};

/// <summary>
/// Realized Creature for "${escapeCSharpString(critob.creatureDisplayName)}" (SkeletonRig: ${skeletonRig}, RigScale: ${formatFloat(rigScale, 1.0)}).
/// Head is guaranteed at bodyChunks[0] (mainBodyChunk) with critically damped lookahead steering,
/// real shortcut traversal, ${canFly ? 'smooth hovering flight' : `${skeletonRig} ground/pole/wall/swim locomotion + crouch-pounce`}, and organic trailing.
/// </summary>
public sealed class ${className} : Creature
{
    public const int HeadChunkIndex = ${headIdx};
    public const int DriveChunkIndex = ${driveIdx};
    public const string SkeletonRig = "${skeletonRig}";
    public const float RigScale = ${formatFloat(rigScale, 1.0)};
    public static readonly float StrideReach = ${formatFloat(strideReach, 1.0)};
    public static readonly float BodyUndulation = ${formatFloat(bodyUndulation, 0.65)};
    public static readonly float LungePower = ${formatFloat(lungePower, 1.0)};
    public static readonly float ClimbGrip = ${formatFloat(climbGrip, 1.0)};
    public static readonly bool JawSnapOnHunt = ${jawSnapOnHunt ? 'true' : 'false'};
    public static readonly bool CanClimbWalls = ${canClimbWalls ? 'true' : 'false'};
    public static readonly bool CanClimbCeilings = ${canClimbCeilings ? 'true' : 'false'};
${detachedCoreIndices.length > 0 ? `    private static readonly int[] DetachedCoreIndices = { ${detachedIndicesLiteral} };\n    private static readonly Vector2[] DetachedCoreOffsets = { ${detachedOffsetsLiteral} };\n` : ''}${avoidProbeField}
    private static readonly Vector2[] CanvasChunkOffsets =
    {
${offsetInitLines}
    };

    /// <summary>
    /// Dynamic RealAI lookup (never cached in ctor, so Sandbox/BeastMaster late AI init works cleanly).
    /// </summary>
    public ${className}AI? AI => abstractCreature.abstractAI?.RealAI as ${className}AI;

    public Vector2 HeadPos => bodyChunks[HeadChunkIndex].pos;
    public Vector2 DrivePos => bodyChunks[DriveChunkIndex].pos;
    public Vector2 FacingDir { get; private set; } = Vector2.right;
    public float JawOpen { get; private set; }
    public bool IsClimbing { get; private set; }
    public bool IsCrouching { get; private set; }
    public bool IsGrounded { get; private set; }
    public bool IsSwimming { get; private set; }
    public bool HasPreyInJaws => grasps != null && grasps.Length > 0 && grasps[0]?.grabbed != null;
    public float PersonalitySpeedMul { get; private set; } = 1f;
    public float PersonalityLungeMul { get; private set; } = 1f;
    public float PersonalityVoicePitch { get; private set; } = 1f;

${combatConstBlock}

    private float _flightPhase;
    private int _lungeCooldown;
    private int _biteCooldown;
    private int _biteWindupTimer;
    private Creature? _pendingBitePrey;
    private BodyChunk? _pendingBiteChunk;
    private int _thrashTimer;
    private int _postBiteRetreat;
    private Vector2 _retreatDir = Vector2.up;
${canFly ? '' : `    private int _jumpCooldown;\n    private int _pounceCharge;\n    private int _gripLostTimer;\n    private Vector2 _pounceDir = Vector2.right;\n    private Vector2 _lastProgressPos;\n    private int _stagnantTicks;\n${isSkullcrawler ? '    private float _haulPhase;\n' : ''}`}${sfxCooldownFields ? `${sfxCooldownFields}\n` : ''}
    public ${className}(AbstractCreature abstractCreature, World world)
        : base(abstractCreature, world)
    {
        AbstractCreature.Personality p = abstractCreature.personality;
        PersonalitySpeedMul = Mathf.Lerp(0.88f, 1.15f, (p.energy + p.aggression) * 0.5f);
        PersonalityLungeMul = Mathf.Lerp(0.86f, 1.18f, (p.aggression + p.bravery) * 0.5f);
        PersonalityVoicePitch = Mathf.Lerp(1.09f, 0.90f, p.dominance);

        bodyChunks = new BodyChunk[${chunks.length}];
${chunkInitLines}

${connInitBlock}

        airFriction = ${canFly ? '0.97f' : '0.999f'};
        gravity = ${canFly ? '0.35f' : '0.9f'};
        bounce = 0.1f;
        surfaceFriction = 0.45f;
        collisionLayer = 1;
        waterFriction = 0.95f;
        buoyancy = ${critob.waterRelationship === 'WaterOnly' || critob.waterRelationship === 'Amphibious' ? '0.98f' : '0.92f'};

        if (CanAttack && (grasps == null || grasps.Length < 1))
        {
            grasps = new Grasp[1];
        }
    }

    public override void PlaceInRoom(Room placeRoom)
    {
        base.PlaceInRoom(placeRoom);

        Vector2 anchor = placeRoom.MiddleOfTile(abstractCreature.pos);
        for (int i = 0; i < bodyChunks.Length && i < CanvasChunkOffsets.Length; i++)
        {
            bodyChunks[i].HardSetPosition(anchor + CanvasChunkOffsets[i]);
        }
${canFly ? '' : '        _lastProgressPos = bodyChunks[HeadChunkIndex].pos;\n        _stagnantTicks = 0;\n'}    }

    public override void InitiateGraphicsModule()
    {
        graphicsModule ??= new ${className}Graphics(this);
    }
${violenceOverride}${dieOverride}${notifyFootPlantMethod}
    public override void Update(bool eu)
    {
        base.Update(eu);

        if (room == null) return;

        _flightPhase += ${canFly ? '0.16f' : '0.12f'};
        if (_lungeCooldown > 0) _lungeCooldown--;
        if (_biteCooldown > 0) _biteCooldown--;
        if (_thrashTimer > 0) _thrashTimer--;
        if (_postBiteRetreat > 0) _postBiteRetreat--;
${canFly ? '' : '        if (_jumpCooldown > 0) _jumpCooldown--;\n        if (_gripLostTimer > 0) _gripLostTimer--;\n'}${sfxCooldownTicks ? `${sfxCooldownTicks}\n` : ''}
        CarryObject(eu);

        if (Consious)
        {
            AI?.Update();
            Act();
        }
        else
        {
            _biteWindupTimer = 0;
            _pendingBitePrey = null;
            _pendingBiteChunk = null;
            if (HasPreyInJaws && (dead || stun > 12))
            {
                LoseAllGrasps();
            }
        }
    }

    public override void Collide(PhysicalObject otherObject, int myChunk, int otherChunk)
    {
        base.Collide(otherObject, myChunk, otherChunk);

        if (!CanAttack || myChunk != HeadChunkIndex || dead || !Consious || stun > 0 || HasPreyInJaws || _biteCooldown > 0 || _biteWindupTimer > 0)
            return;

        if (otherObject is Creature otherCrit
            && otherCrit != this
            && otherCrit.Template.type != Template.type
            && AI != null
            && AI.WantToBite(otherCrit)
            && otherCrit.bodyChunks != null
            && otherCrit.bodyChunks.Length > 0)
        {
            int idx = Mathf.Clamp(otherChunk, 0, otherCrit.bodyChunks.Length - 1);
            BeginBiteWindup(otherCrit, otherCrit.bodyChunks[idx]);
        }
    }

    private void BeginBiteWindup(Creature preyCrit, BodyChunk preyChunk)
    {
        if (BiteWindupTicks <= 0)
        {
            TryBiteAndGrab(preyCrit, preyChunk);
            return;
        }
        _pendingBitePrey = preyCrit;
        _pendingBiteChunk = preyChunk;
        _biteWindupTimer = BiteWindupTicks;
        JawOpen = Mathf.Max(JawOpen, 0.85f);
    }

    private void TryBiteAndGrab(Creature preyCrit, BodyChunk preyChunk)
    {
        if (room == null || preyCrit == null || preyChunk == null) return;
        if (preyCrit.slatedForDeletetion || preyCrit.inShortcut || preyCrit.room != room || HasPreyInJaws) return;
        if (!(${biteRippleGuard})) return;

        BodyChunk head = bodyChunks[HeadChunkIndex];
        bool isHeavyPrey = preyCrit.TotalMass >= HeavyPreyEscapeMass;
        bool grabbed = Grab(
            preyCrit,
            0,
            preyChunk.index,
            Grasp.Shareability.CanOnlyShareWithNonExclusive,
            isHeavyPrey ? 0.65f : 0.92f,
            overrideEquallyDominant: !isHeavyPrey,
            pacifying: !isHeavyPrey);

        // Zero knockback so prey locks into jaws cleanly; heavy rivals resist full stunlock!
        if (preyCrit is Player)
        {
            preyCrit.Violence(head, Vector2.zero, preyChunk, null, DamageType.Bite, Mathf.Min(BiteDamage, 1.2f), 48f);
            if (!preyCrit.dead && Random.value < BiteLethality)
            {
                preyCrit.Die();
            }
        }
        else
        {
            preyCrit.Violence(head, Vector2.zero, preyChunk, null, DamageType.Bite, BiteDamage, isHeavyPrey ? 26f : 48f);
        }

        room.ScreenMovement(head.pos, Custom.RNV() * 1.8f, 0.30f);
        for (int s = 0; s < 4; s++)
        {
            Vector2 sparkVel = Custom.RNV() * Random.Range(3.5f, 8.5f);
            room.AddObject(new Spark(preyChunk.pos, sparkVel, new Color(0.92f, 0.86f, 0.74f), null, 8, 14));
        }
        if (!preyCrit.dead && !isHeavyPrey)
        {
            room.AddObject(new CreatureSpasmer(preyCrit, allowDead: false, 20));
        }

        ${sfxPlan.bite.enabled ? `${biteSfxCall}\n        ` : ''}JawOpen = grabbed ? 0.06f : (JawSnapOnHunt ? 1f : 0f);
        _thrashTimer = isHeavyPrey ? 20 : 24;
        _biteCooldown = BiteCooldownTicks;
        if (!grabbed)
        {
            _postBiteRetreat = 30;
            _retreatDir = (Custom.DirVec(preyChunk.pos, head.pos) + Vector2.up * 0.7f).normalized;
        }
    }

    private void CarryObject(bool eu)
    {
        if (grasps == null || grasps.Length == 0 || grasps[0] == null) return;

        Grasp g = grasps[0];
        if (dead || !Consious || room == null || g.grabbed == null || g.grabbed.slatedForDeletetion || g.grabbed.room != room || g.grabbedChunk == null)
        {
            ReleaseGrasp(0);
            return;
        }

        BodyChunk head = bodyChunks[HeadChunkIndex];
        BodyChunk grabbedChunk = g.grabbedChunk;
        Vector2 jawDir = FacingDir.sqrMagnitude > 0.01f ? FacingDir.normalized : Vector2.right;
        Vector2 jawPos = head.pos + jawDir * (head.rad * 1.15f);

        if (Custom.Dist(jawPos, grabbedChunk.pos) > 76f)
        {
            ReleaseGrasp(0);
            return;
        }

        Vector2 pull = jawPos - grabbedChunk.pos;
        float massRatio = Mathf.Clamp(grabbedChunk.mass / (head.mass + grabbedChunk.mass + 0.1f), 0.08f, 0.50f);
        grabbedChunk.pos += pull * 0.50f;
        grabbedChunk.vel = Vector2.Lerp(grabbedChunk.vel, head.vel + pull * 0.36f, 0.62f);
        grabbedChunk.vel.y += gravity * 0.76f;
        head.vel -= pull * (0.08f * massRatio);

        if (_thrashTimer > 0)
        {
            Vector2 thrashPerp = Custom.PerpendicularVector(jawDir);
            float whip = Mathf.Sin(_thrashTimer * 1.8f) * 9.5f;
            grabbedChunk.vel += thrashPerp * whip;
            head.vel += thrashPerp * (whip * 0.38f);

            if (_thrashTimer == 12 && g.grabbed is Creature carriedCrit && !carriedCrit.dead)
            {
                bool isHeavy = carriedCrit.TotalMass >= HeavyPreyEscapeMass;
                carriedCrit.Violence(head, Vector2.zero, grabbedChunk, null, DamageType.Bite, BiteDamage * 0.55f, isHeavy ? 20f : 36f);
                room.ScreenMovement(head.pos, Custom.RNV() * 1.4f, 0.22f);
                for (int s = 0; s < 3; s++)
                {
                    room.AddObject(new Spark(grabbedChunk.pos, Custom.RNV() * Random.Range(3f, 7f), new Color(0.92f, 0.86f, 0.74f), null, 6, 12));
                }
                ${sfxPlan.bite.enabled ? `${biteSfxCall}` : ''}
            }

            if (_thrashTimer == 1 && g.grabbed is Creature heavyCrit && !heavyCrit.dead && heavyCrit.TotalMass >= HeavyPreyEscapeMass)
            {
                Vector2 pushDir = Custom.DirVec(head.pos, grabbedChunk.pos);
                if (pushDir.sqrMagnitude < 0.01f) pushDir = jawDir;
                grabbedChunk.vel += pushDir * 6.0f + Vector2.up * 2.2f;
                head.vel -= pushDir * 3.5f;
                ReleaseGrasp(0);
                _biteCooldown = BiteCooldownTicks;
                return;
            }
        }
    }

    private void Act()
    {
        ${className}AI? ai = AI;
        if (ai == null || room == null) return;

        BodyChunk head = bodyChunks[HeadChunkIndex];
        BodyChunk drive = bodyChunks[DriveChunkIndex];

        // PathFinder lookahead from head.pos (never targets a 20px tile under the torso!)
        Vector2? lookaheadTarget = GetLookaheadTarget(
            ai.pathFinder,
            room.GetWorldCoordinate(head.pos),
            out MovementConnection firstConn);

        // Real Rain World shortcut traversal (arena pipes & region tunnels)
        if (firstConn != default
            && shortcutDelay == 0
            && !enteringShortCut.HasValue
            && (firstConn.type == MovementConnection.MovementType.ShortCut
                || firstConn.type == MovementConnection.MovementType.NPCTransportation
                || firstConn.type == MovementConnection.MovementType.BigCreatureShortCutSqueeze))
        {
            Vector2 scPos = room.MiddleOfTile(firstConn.StartTile);
            head.vel = Vector2.Lerp(head.vel, Custom.DirVec(head.pos, scPos) * 5.2f, 0.28f);
            if (Custom.Dist(head.pos, scPos) < 26f)
            {
                enteringShortCut = firstConn.StartTile;
                return;
            }
        }

        Vector2? targetPos = lookaheadTarget ?? ai.MoveTargetPos;

        if (ai.IsHunting && ai.ActivePreyChunk != null && Custom.Dist(head.pos, ai.ActivePreyChunk.pos) < 280f)
        {
            targetPos = ai.ActivePreyChunk.pos;
        }
${canFly ? `        _ = drive;\n` : ''}
${locomotionBlock}

        // Active hunt pounce/swoop & realistic Jaw Wind-Up -> Bite-Grab (skipped entirely for passive creatures!)
        if (!CanAttack)
        {
            _biteWindupTimer = 0;
            _pendingBitePrey = null;
            _pendingBiteChunk = null;
        }
        else if (_biteWindupTimer > 0)
        {
            if (HasPreyInJaws
                || _pendingBitePrey == null
                || _pendingBiteChunk == null
                || _pendingBitePrey.dead
                || _pendingBitePrey.slatedForDeletetion
                || _pendingBitePrey.room != room)
            {
                _biteWindupTimer = 0;
                _pendingBitePrey = null;
                _pendingBiteChunk = null;
            }
            else
            {
                JawOpen = Mathf.Lerp(JawOpen, 1.0f, 0.45f);
                Vector2 toTarget = Custom.DirVec(head.pos, _pendingBiteChunk.pos);
                head.vel += _biteWindupTimer > 3 ? (-toTarget * 0.3f) : (toTarget * 1.2f);
                _biteWindupTimer--;
                if (_biteWindupTimer == 0)
                {
                    if (Custom.DistLess(head.pos, _pendingBiteChunk.pos, head.rad + _pendingBiteChunk.rad + BiteReachBonus + 6f))
                    {
                        TryBiteAndGrab(_pendingBitePrey, _pendingBiteChunk);
                    }
                    else
                    {
                        _biteCooldown = Mathf.Max(16, BiteCooldownTicks / 2);
                    }
                    _pendingBitePrey = null;
                    _pendingBiteChunk = null;
                }
            }
        }
        else if (!HasPreyInJaws
            && _postBiteRetreat == 0
            && ai.IsHunting
            && ai.ActivePreyChunk != null
            && ai.ActivePreyChunk.owner is Creature preyCrit
            && !preyCrit.dead
            && preyCrit.room == room)
        {
            BodyChunk preyChunk = ai.ActivePreyChunk;
            float dist = Custom.Dist(head.pos, preyChunk.pos);
            Vector2 toPrey = Custom.DirVec(head.pos, preyChunk.pos);

${huntLungeSnippet}

            if (dist < head.rad + preyChunk.rad + BiteReachBonus && _biteCooldown == 0)
            {
                BeginBiteWindup(preyCrit, preyChunk);
            }
        }${ambientSfxBlock}${unstickBlock}
    }
${lookaheadMethod}${terrainHelperMethods}}
`;

  return {
    path: `src/${className}.cs`,
    language: 'csharp',
    content,
    warnings: [],
  };
}

function buildAiCs(
  project: CreatureProject,
  namespaceName: string,
  className: string,
): GeneratedFile {
  const critob = project.fisobsCreature;
  const ai = critob.aiConfig;
  const t = ai.trackers;
  const rippleCompat = ai.watcherRippleCompat;
  const canFly = critob.creatureFormula.canFly;
  const avoidWaterRoam =
    critob.waterRelationship === 'AirOnly' || critob.waterRelationship === 'AirAndSurface';
  const tameDifficulty = formatFloat(critob.creatureFormula.tameDifficulty, 1);

  const interfaces: string[] = ['IUseARelationshipTracker'];
  if (t.NoiseTracker.enabled) interfaces.push('IAINoiseReaction');
  if (t.FriendTracker.enabled) interfaces.push('FriendTracker.IHaveFriendTracker');
  if (t.ItemTracker.enabled) interfaces.push('IUseItemTracker');

  const maxTracked = Math.max(
    t.PreyTracker.maxTracked,
    t.ThreatTracker.maxTracked,
    8,
  );
  const forgetTime = Math.max(
    t.PreyTracker.forgetTime,
    t.ThreatTracker.forgetTime,
    300,
  );

  const moduleLines: string[] = [];
  if (ai.patherType === 'FlierPather') {
    moduleLines.push(`        // FlierPather maps to Rain World v1.11.8 CicadaPather (zero CicadaAI coupling)`);
    moduleLines.push(`        AddModule(new CicadaPather(this, world, creature));`);
  } else if (ai.patherType === 'StandardPather') {
    moduleLines.push(`        AddModule(new StandardPather(this, world, creature));`);
  }

  moduleLines.push(`        AddModule(new Tracker(this, 10, ${formatInt(maxTracked, 10)}, ${formatInt(forgetTime, 400)}, 0.5f, 5, 5, 10));`);
  moduleLines.push(`        AddModule(new RelationshipTracker(this, tracker));`);
  moduleLines.push(`        AddModule(new UtilityComparer(this));`);

  if (t.PreyTracker.enabled) {
    moduleLines.push(
      `        AddModule(new PreyTracker(this, ${formatInt(t.PreyTracker.maxTracked, 5)}, 1f, 5f, 150f, ${formatFloat(t.PreyTracker.fringePosStandard, 0.25)}));`,
      `        preyTracker.giveUpOnUnreachablePrey = ${t.PreyTracker.giveUpOnUnreachable ? formatInt(t.PreyTracker.forgetTime, 300) : '-1'};`,
      `        utilityComparer.AddComparedModule(preyTracker, null, 0.9f, 1.1f);`,
    );
  }

  if (t.ThreatTracker.enabled) {
    moduleLines.push(
      `        AddModule(new ThreatTracker(this, ${formatInt(t.ThreatTracker.maxTracked, 4)}));`,
      `        threatTracker.accessibilityConsideration = ${t.ThreatTracker.accessibilityConsideration ? '5f' : '0f'};`,
      `        utilityComparer.AddComparedModule(threatTracker, null, 1f, 1.2f);`,
    );
  }

  if (t.NoiseTracker.enabled) {
    moduleLines.push(
      `        AddModule(new NoiseTracker(this, tracker));`,
      `        noiseTracker.hearingSkill = ${formatFloat(t.NoiseTracker.hearingSkill, 1)};`,
      `        noiseTracker.ignoreSeenNoises = ${t.NoiseTracker.ignoreSeenNoises ? 'true' : 'false'};`,
      `        utilityComparer.AddComparedModule(noiseTracker, null, 0.45f, 1.1f);`,
    );
  }

  if (t.FriendTracker.enabled) {
    moduleLines.push(
      `        AddModule(new FriendTracker(this));`,
      `        friendTracker.desiredCloseness = ${formatFloat(t.FriendTracker.desiredDistance, 100)};`,
      `        friendTracker.tamingDifficlty = ${tameDifficulty}; // Note: Rain World spells tamingDifficlty without 'u'`,
      `        utilityComparer.AddComparedModule(friendTracker, null, 0.7f, 1.1f);`,
    );
  }

  if (t.RainTracker.enabled) {
    moduleLines.push(
      `        AddModule(new DenFinder(this, creature));`,
      `        AddModule(new RainTracker(this));`,
      `        utilityComparer.AddComparedModule(rainTracker, null, ${formatFloat(t.RainTracker.shelterSeekUrgency, 0.85)}, 1.1f);`,
    );
  }

  if (t.ItemTracker.enabled) {
    moduleLines.push(
      `        AddModule(new ItemTracker(this, ${t.ItemTracker.seeThroughWalls ? '10' : '0'}, ${formatInt(t.ItemTracker.maxTracked, 4)}, 300, 140, ${t.ItemTracker.stopTrackingCarried ? 'true' : 'false'}));`,
    );
  }

  if (t.StuckTracker.enabled) {
    moduleLines.push(
      `        AddModule(new StuckTracker(this, trackPastPositions: true, trackNotFollowingCurrentGoal: true));`,
      `        stuckTracker.minStuckCounter = ${formatInt(t.StuckTracker.minStuckTicks, 100)};`,
    );
  }

  const rainPriorityBlock = t.RainTracker.enabled
    ? `
        // 2. Rain Shelter
        if (top == rainTracker && denFinder != null)
        {
            WorldCoordinate? den = denFinder.GetDenPosition();
            if (den.HasValue)
            {
                MoveTargetPos = room.MiddleOfTile(den.Value);
                SetGoal(den.Value);
                return;
            }
        }`
    : '';

  const friendPriorityBlock = t.FriendTracker.enabled
    ? `
        // 4. Follow Friend
        if (top == friendTracker && friendTracker.friend != null)
        {
            if (IsTargetInSameRippleLayer(friendTracker.friend.abstractCreature))
            {
                MoveTargetPos = room.MiddleOfTile(friendTracker.friendDest);
                SetGoal(friendTracker.friendDest);
                return;
            }
        }`
    : '';

  const noisePriorityBlock = t.NoiseTracker.enabled
    ? `
        // 5. Investigate Noise
        if (top == noiseTracker && noiseTracker.Utility() > 0.25f)
        {
            MoveTargetPos = room.MiddleOfTile(noiseTracker.ExaminePos);
            SetGoal(noiseTracker.ExaminePos);
            return;
        }`
    : '';

  const moduleMappingBranches: string[] = [];
  if (t.PreyTracker.enabled) {
    moduleMappingBranches.push(
      `        if (relationship.type == CreatureTemplate.Relationship.Type.Eats || relationship.type == CreatureTemplate.Relationship.Type.Attacks) return preyTracker;`,
    );
  }
  if (t.ThreatTracker.enabled) {
    moduleMappingBranches.push(
      `        if (relationship.type == CreatureTemplate.Relationship.Type.Afraid) return threatTracker;`,
    );
  }
  if (t.FriendTracker.enabled) {
    moduleMappingBranches.push(
      `        if (relationship.type == CreatureTemplate.Relationship.Type.Pack || relationship.type == CreatureTemplate.Relationship.Type.PlaysWith) return friendTracker;`,
    );
  }

  const extraInterfacesImpl: string[] = [];
  if (t.NoiseTracker.enabled) {
    extraInterfacesImpl.push(`
    public void ReactToNoise(NoiseTracker.TheorizedSource source, Noise.InGameNoise noise)
    {
        if (source?.creatureRep != null && !IsTargetInSameRippleLayer(source.creatureRep.representedCreature))
            return;
        // NoiseTracker automatically updates ExaminePos for UtilityComparer
    }`);
  }
  if (t.FriendTracker.enabled) {
    extraInterfacesImpl.push(`
    public void GiftRecieved(SocialEventRecognizer.OwnedItemOnGround gift)
    {
        if (gift?.owner is Creature giver && !IsTargetInSameRippleLayer(giver.abstractCreature))
            return;
        // Handle gifted items toward taming progress (TameDifficulty = ${tameDifficulty})
    }`);
  }
  if (t.ItemTracker.enabled) {
    extraInterfacesImpl.push(`
    public bool TrackItem(AbstractPhysicalObject obj)
    {
        return obj != null && (!ModManager.Watcher || !${rippleCompat ? 'true' : 'false'} || creature.IsSameRippleLayer(obj.rippleLayer));
    }

    public void SeeThrownWeapon(PhysicalObject obj, Creature thrower)
    {
        // Optionally react when a creature throws a weapon nearby
    }`);
  }

  const rippleHelperBody = rippleCompat
    ? `        if (other == null) return false;
        if (ModManager.Watcher && !creature.IsSameRippleLayer(other.rippleLayer)) return false;
        return true;`
    : `        return other != null;`;

  const canClimbWalls =
    critob.movementResistances.tiles.Wall.legality === 'Allowed' ||
    critob.movementResistances.tiles.Wall.legality === 'Unwanted';
  const canClimbCeilings =
    critob.movementResistances.tiles.Ceiling.legality === 'Allowed' ||
    critob.movementResistances.tiles.Ceiling.legality === 'Unwanted';
  const minRoamDist = canFly ? '160f' : '140f';
  const arriveDist = canFly ? '70f' : '60f';
  const pauseMin = canFly ? 45 : 50;
  const pauseMax = canFly ? 90 : 100;

  const roamScorerBlock = canFly
    ? `            // Flyers prefer open mid-air patrol tiles 3..12 tiles above floor/water, >= 160px away
            if (room.GetTile(tx - 1, ty).Solid || room.GetTile(tx + 1, ty).Solid)
                continue;

            int clearanceBelow = 0;
            for (int dy = 1; dy <= 12 && ty - dy >= 0; dy++)
            {
                Room.Tile below = room.GetTile(tx, ty - dy);
                if (below.Solid || below.DeepWater) break;
                clearanceBelow++;
            }

            float score = (clearanceBelow >= 3 && clearanceBelow <= 12 ? 5f : 1.5f)
                + (room.GetTile(tx, ty + 1).Solid ? -1.5f : 1f)
                + Mathf.Min(4f, distFromOrigin / 120f);`
    : `            // Non-flyers strictly pick reachable floor, platform, slope, beam, or climbable wall perches
            bool accessible = room.aimap == null
                || room.aimap.TileAccessibleToCreature(tx, ty, creature.creatureTemplate);
            Room.Tile below = room.GetTile(tx, ty - 1);
            bool aboveFloor = below.Solid
                || below.Terrain == Room.Tile.TerrainType.Floor
                || below.Terrain == Room.Tile.TerrainType.Slope;
            bool onBeam = tile.AnyBeam;
            bool wallPerch = CanClimbWalls && (room.GetTile(tx - 1, ty).Solid || room.GetTile(tx + 1, ty).Solid);
            bool ceilingPerch = CanClimbCeilings && room.GetTile(tx, ty + 1).Solid;
            if (!aboveFloor && !onBeam && !wallPerch && !ceilingPerch)
                continue;

            if (accessible && distFromOrigin > farthestDist)
            {
                farthestDist = distFromOrigin;
                farthestFallback = room.GetWorldCoordinate(tileCenter);
            }

            if (!accessible)
                continue;

            float score = (aboveFloor ? 4.2f : (onBeam ? 3.5f : 2.6f))
                + Mathf.Min(4f, distFromOrigin / 110f);`;

  const canAttackAi = critob.combat?.enabled !== false;
  const climbCapFields = canFly
    ? `    private static readonly bool CanAttack = ${canAttackAi ? 'true' : 'false'};\n\n`
    : `    private static readonly bool CanAttack = ${canAttackAi ? 'true' : 'false'};
    private static readonly bool CanClimbWalls = ${canClimbWalls ? 'true' : 'false'};
    private static readonly bool CanClimbCeilings = ${canClimbCeilings ? 'true' : 'false'};

`;

  const content = `using RWCustom;
using UnityEngine;

namespace ${namespaceName};

/// <summary>
/// ArtificialIntelligence for "${escapeCSharpString(critob.creatureDisplayName)}".
/// Wires selected Rain World Trackers, PathFinder, UtilityComparer, active Sandbox/room perception,
/// distant reachable idle patrol (PickRoamTile >= ${minRoamDist}) with natural hover/perch pauses, and Watcher Ripple guards.
/// </summary>
public sealed class ${className}AI : ArtificialIntelligence, ${interfaces.join(', ')}
{
${climbCapFields}    public float TameDifficulty { get; } = ${tameDifficulty};
    public WorldCoordinate? TargetPos { get; private set; }
    public Vector2? MoveTargetPos { get; private set; }
    public BodyChunk? ActivePreyChunk { get; private set; }
    public bool IsHunting { get; private set; }
    public bool IsFleeing { get; private set; }
    public bool IsHovering { get; private set; }
    public bool IsCarryingPrey { get; private set; }

    private WorldCoordinate? _roamCoord;
    private int _roamTimer;
    private int _hoverTimer;

    public ${className}AI(AbstractCreature creature, World world)
        : base(creature, world)
    {
${moduleLines.join('\n')}
    }

    /// <summary>
    /// Called by the realized creature when stuck escalation fires so AI immediately selects a fresh reachable perch.
    /// </summary>
    public void NotifyStuck()
    {
        _hoverTimer = 0;
        _roamTimer = 0;
        _roamCoord = null;
        IsHovering = false;
    }

    /// <summary>
    /// Returns true if this creature considers the target valid prey or a hostile rival to bite and grab.
    /// </summary>
    public bool WantToBite(Creature? other)
    {
        if (!CanAttack) return false;
        if (other == null || other == creature.realizedCreature || other.slatedForDeletetion || other.inShortcut)
            return false;
        if (other.Template.type == creature.creatureTemplate.type)
            return false;
        if (!IsTargetInSameRippleLayer(other.abstractCreature))
            return false;
        if (ActivePreyChunk?.owner == other)
            return true;

        CreatureTemplate.Relationship rel = StaticRelationship(other.abstractCreature);
        return (rel.type == CreatureTemplate.Relationship.Type.Eats
             || rel.type == CreatureTemplate.Relationship.Type.Attacks
             || rel.type == CreatureTemplate.Relationship.Type.Antagonizes
             || rel.type == CreatureTemplate.Relationship.Type.AgressiveRival)
            && rel.intensity > 0.1f;
    }

    public override void Update()
    {
        base.Update();

        if (creature.realizedCreature is not ${className} owner || owner.room == null)
            return;

        Room room = owner.room;
        IsHunting = false;
        IsFleeing = false;
        IsHovering = false;
        IsCarryingPrey = false;
        ActivePreyChunk = null;

        // If carrying grabbed prey in jaws, haul it back to den (or patrol proudly in Sandbox)!
        if (owner.HasPreyInJaws)
        {
            IsCarryingPrey = true;
            _hoverTimer = 0;

            WorldCoordinate? denPos = denFinder?.GetDenPosition();
            if (denPos.HasValue)
            {
                if (denPos.Value.room == room.abstractRoom.index)
                {
                    MoveTargetPos = room.MiddleOfTile(denPos.Value.Tile);
                }
                SetGoal(denPos.Value);
                return;
            }

            _roamTimer--;
            bool reachedCarryTarget = _roamCoord.HasValue
                && _roamCoord.Value.room == room.abstractRoom.index
                && Custom.DistLess(owner.HeadPos, room.MiddleOfTile(_roamCoord.Value.Tile), ${arriveDist});
            if (reachedCarryTarget || _roamTimer <= 0 || !_roamCoord.HasValue || _roamCoord.Value.room != room.abstractRoom.index)
            {
                _roamCoord = PickRoamTile(room, owner.HeadPos);
                _roamTimer = Random.Range(140, 240);
            }
            if (_roamCoord.HasValue)
            {
                MoveTargetPos = room.MiddleOfTile(_roamCoord.Value.Tile);
                SetGoal(_roamCoord.Value);
            }
            return;
        }

        // Active room awareness scan so prey and threats in Sandbox/Story are spotted immediately
        float bravery = creature.personality.bravery;
        float fleeThreatIntensity = Mathf.Lerp(0.08f, 0.42f, bravery);
        Creature? closestPrey = null;
        float closestPreyDist = float.MaxValue;
        Creature? closestThreat = null;
        float closestThreatDist = float.MaxValue;
        float visionRange = Mathf.Max(260f, creature.creatureTemplate.visualRadius);

        foreach (AbstractCreature other in room.abstractRoom.creatures)
        {
            if (other == creature || other.realizedCreature is not Creature otherCrit || otherCrit.dead || otherCrit.room != room)
                continue;
            if (!IsTargetInSameRippleLayer(other))
                continue;

            float dist = Custom.Dist(owner.HeadPos, otherCrit.mainBodyChunk.pos);
            if (dist > visionRange)
                continue;
            if (!room.VisualContact(owner.HeadPos, otherCrit.mainBodyChunk.pos))
                continue;

            tracker?.SeeCreature(other);
            CreatureTemplate.Relationship rel = StaticRelationship(other);

            bool avoidClose = rel.type == CreatureTemplate.Relationship.Type.StayOutOfWay
                && rel.intensity > 0.25f
                && dist < 220f;
            if (((rel.type == CreatureTemplate.Relationship.Type.Afraid && rel.intensity > fleeThreatIntensity) || avoidClose) && dist < closestThreatDist)
            {
                closestThreat = otherCrit;
                closestThreatDist = dist;
            }
            else if (CanAttack
                     && (rel.type == CreatureTemplate.Relationship.Type.Eats
                      || rel.type == CreatureTemplate.Relationship.Type.Attacks
                      || rel.type == CreatureTemplate.Relationship.Type.Antagonizes
                      || rel.type == CreatureTemplate.Relationship.Type.AgressiveRival)
                     && rel.intensity > 0.1f
                     && dist < closestPreyDist)
            {
                closestPrey = otherCrit;
                closestPreyDist = dist;
            }
        }

        AIModule? top = utilityComparer.HighestUtilityModule();

        // 1. Flee Threat
        if ((threatTracker != null && top == threatTracker && threatTracker.mostThreateningCreature != null) || closestThreat != null)
        {
            IsFleeing = true;
            _hoverTimer = 0;
            if (threatTracker != null && threatTracker.mostThreateningCreature != null)
            {
                WorldCoordinate fleeDest = threatTracker.FleeTo(creature.pos, 10, 20, considerLeavingRoom: true);
                MoveTargetPos = room.MiddleOfTile(fleeDest);
                SetGoal(fleeDest);
            }
            else if (closestThreat != null)
            {
                Vector2 away = Custom.DirVec(closestThreat.mainBodyChunk.pos, owner.HeadPos);
                Vector2 fleePoint = owner.HeadPos + away * 240f;
                fleePoint.x = Mathf.Clamp(fleePoint.x, 40f, room.PixelWidth - 40f);
                fleePoint.y = Mathf.Clamp(fleePoint.y, 40f, room.PixelHeight - 40f);
                MoveTargetPos = fleePoint;
                SetGoal(room.GetWorldCoordinate(fleePoint));
            }
            return;
        }${rainPriorityBlock}

        // 3. Hunt Prey (skipped for passive/non-attacking creatures!)
        Creature? huntTarget = CanAttack ? closestPrey : null;
        if (CanAttack && huntTarget == null && preyTracker != null && top == preyTracker && preyTracker.MostAttractivePrey != null)
        {
            AbstractCreature? tracked = preyTracker.MostAttractivePrey.representedCreature;
            if (tracked != null && IsTargetInSameRippleLayer(tracked) && tracked.realizedCreature is Creature realized && !realized.dead && realized.room == room)
            {
                huntTarget = realized;
            }
        }

        if (huntTarget != null)
        {
            IsHunting = true;
            _hoverTimer = 0;
            ActivePreyChunk = huntTarget.mainBodyChunk;
            MoveTargetPos = huntTarget.mainBodyChunk.pos;
            SetGoal(room.GetWorldCoordinate(huntTarget.mainBodyChunk.pos));
            return;
        }${friendPriorityBlock}${noisePriorityBlock}

        // 6. Active Idle Patrol with Natural Hover/Perch Pauses
        if (_hoverTimer > 0)
        {
            _hoverTimer--;
            IsHovering = true;
            MoveTargetPos = owner.HeadPos;
            if (_hoverTimer == 0)
            {
                _roamCoord = PickRoamTile(room, owner.HeadPos);
                _roamTimer = Random.Range(180, 320);
                if (_roamCoord.HasValue)
                {
                    MoveTargetPos = room.MiddleOfTile(_roamCoord.Value);
                    SetGoal(_roamCoord.Value);
                }
            }
            return;
        }

        _roamTimer--;
        bool sameRoom = _roamCoord.HasValue && _roamCoord.Value.room == room.abstractRoom.index;
        bool reachedRoam = sameRoom && Custom.Dist(owner.HeadPos, room.MiddleOfTile(_roamCoord!.Value)) < ${arriveDist};
        bool isStuck = stuckTracker != null && stuckTracker.Utility() > 0.6f;

        if (reachedRoam && !isStuck)
        {
            _hoverTimer = Random.Range(${pauseMin}, ${pauseMax});
            IsHovering = true;
            MoveTargetPos = owner.HeadPos;
            return;
        }

        if (!sameRoom || _roamTimer <= 0 || isStuck)
        {
            _roamCoord = PickRoamTile(room, owner.HeadPos);
            _roamTimer = Random.Range(180, 320);
        }

        if (_roamCoord.HasValue)
        {
            MoveTargetPos = room.MiddleOfTile(_roamCoord.Value);
            SetGoal(_roamCoord.Value);
        }
    }

    private WorldCoordinate PickRoamTile(Room room, Vector2 originPos)
    {
        int minX = 2;
        int maxX = Mathf.Max(minX + 1, room.TileWidth - 3);
        int minY = 2;
        int maxY = Mathf.Max(minY + 1, room.TileHeight - 3);

        WorldCoordinate? best = null;
        float bestScore = float.MinValue;
        WorldCoordinate? farthestFallback = null;
        float farthestDist = -1f;

        for (int attempt = 0; attempt < 42; attempt++)
        {
            int tx = Random.Range(minX, maxX + 1);
            int ty = Random.Range(minY, maxY + 1);
            Room.Tile tile = room.GetTile(tx, ty);
            if (tile.Solid || tile.DeepWater)
                continue;

            Vector2 tileCenter = room.MiddleOfTile(tx, ty);
            if (${avoidWaterRoam ? 'room.PointSubmerged(tileCenter)' : 'false'})
                continue;

            float distFromOrigin = Custom.Dist(originPos, tileCenter);
${canFly ? `            if (distFromOrigin > farthestDist)
            {
                farthestDist = distFromOrigin;
                farthestFallback = room.GetWorldCoordinate(tileCenter);
            }
` : ''}
            // Require patrol waypoints at least ${minRoamDist} away so the creature sweeps across the room
            if (distFromOrigin < ${minRoamDist})
                continue;

${roamScorerBlock}

            if (score > bestScore)
            {
                bestScore = score;
                best = room.GetWorldCoordinate(tileCenter);
            }
        }

        return best ?? farthestFallback ?? creature.pos;
    }

    private void SetGoal(WorldCoordinate dest)
    {
        TargetPos = dest;
        creature.abstractAI?.SetDestination(dest);
    }

    private bool IsTargetInSameRippleLayer(AbstractCreature? other)
    {
${rippleHelperBody}
    }

    public AIModule? ModuleToTrackRelationship(CreatureTemplate.Relationship relationship)
    {
${moduleMappingBranches.join('\n')}
        return null;
    }

    public RelationshipTracker.TrackedCreatureState CreateTrackedCreatureState(
        RelationshipTracker.DynamicRelationship rel) => new();

    public CreatureTemplate.Relationship UpdateDynamicRelationship(
        RelationshipTracker.DynamicRelationship dRelation)
    {
        AbstractCreature? other = dRelation.trackerRep?.representedCreature;
        if (!IsTargetInSameRippleLayer(other))
        {
            return new CreatureTemplate.Relationship(CreatureTemplate.Relationship.Type.Ignores, 0f);
        }

        return StaticRelationship(other);
    }${extraInterfacesImpl.join('\n')}
}
`;

  return {
    path: `src/${className}AI.cs`,
    language: 'csharp',
    content,
    warnings: [],
  };
}

function buildGraphicsCs(
  project: CreatureProject,
  namespaceName: string,
  className: string,
  topology: AnatomyTopology,
  warnings: CodegenWarning[],
): GeneratedFile {
  const fileWarnings: CodegenWarning[] = [];
  const anatomy = project.anatomy;
  const palette = anatomy.palette;
  const rig = getEffectiveLocomotionRig(project);
  const rigScale = Math.max(0.5, Math.min(3.0, Number.isFinite(rig.rigScale) ? rig.rigScale : 1.0));
  const ppuLock = rig.ppuLock !== false;
  const skeletonRig = rig.skeletonRig;
  const isSkullcrawler = !project.fisobsCreature.creatureFormula.canFly && skeletonRig === 'skullcrawler';
  const eyeScaleMul = Math.max(0.75, Math.min(2.2, rigScale));
  const {
    chunks,
    chunkIndexById,
    headIdx,
    spineOrder,
    detachedCoreIndices,
  } = topology;

  interface CompiledAppendage {
    anchorIdx: number;
    type: string;
    segments: number;
    length: number;
    width: number;
    angleDeg: number;
    side: number;
    featherLayer: number;
    isBackLayer: boolean;
    legOrdinal: number;
    gaitGroup: number;
    tailOrdinal: number;
  }

  const backTypes = new Set(['wing', 'fin', 'tail']);
  const backAppendages: CompiledAppendage[] = [];
  const frontAppendages: CompiledAppendage[] = [];
  let legOrdinalCounter = 0;
  let legPairCounter = 0;
  let tailOrdinalCounter = 0;

  // Layered Vulture-style feather plumes for every 'wing' appendage (3 sleek fanned feathers per wing side)
  const wingPlumeSpecs: ReadonlyArray<{ angleOffset: number; lengthMul: number; widthMul: number }> = [
    { angleOffset: -14, lengthMul: 0.78, widthMul: 0.36 },
    { angleOffset: 0, lengthMul: 1.0, widthMul: 0.44 },
    { angleOffset: 15, lengthMul: 0.86, widthMul: 0.34 },
  ];

  const pushAppendage = (
    list: CompiledAppendage[],
    anchorIdx: number,
    app: (typeof anatomy.appendages)[number],
    segments: number,
    side: number,
    isBackLayer: boolean,
    legOrdinal: number,
    gaitGroup: number,
    tailOrdinal: number,
  ) => {
    if (app.type === 'wing') {
      wingPlumeSpecs.forEach((plume, layerIdx) => {
        list.push({
          anchorIdx,
          type: 'wing',
          segments,
          length: app.length * plume.lengthMul * rigScale,
          width: Math.max(3.5, app.width * plume.widthMul * rigScale),
          angleDeg: app.angle + plume.angleOffset,
          side,
          featherLayer: layerIdx,
          isBackLayer,
          legOrdinal: -1,
          gaitGroup: 0,
          tailOrdinal: -1,
        });
      });
      return;
    }

    list.push({
      anchorIdx,
      type: app.type,
      segments,
      length: app.length * rigScale,
      width: app.width * rigScale,
      angleDeg: app.angle,
      side,
      featherLayer: 0,
      isBackLayer,
      legOrdinal,
      gaitGroup,
      tailOrdinal,
    });
  };

  for (const app of anatomy.appendages) {
    const anchorIdx = chunkIndexById.get(app.anchorChunkId) ?? headIdx;
    const segments = Math.max(2, Math.min(12, Math.round(app.segments)));

    if (app.type === 'leg') {
      // Side-view 2.5D depth: far-side legs (side = -1) render BEHIND BodySpriteIndex;
      // near-side legs (side = +1) render IN FRONT of BodySpriteIndex with alternating tripod/diagonal gait.
      const pairIdx = legPairCounter++;
      const nearOrd = legOrdinalCounter++;
      pushAppendage(frontAppendages, anchorIdx, app, segments, 1, false, nearOrd, pairIdx % 2, -1);
      if (app.symmetrical) {
        const farOrd = legOrdinalCounter++;
        pushAppendage(backAppendages, anchorIdx, app, segments, -1, true, farOrd, (pairIdx + 1) % 2, -1);
      }
      continue;
    }

    const isBackLayer = backTypes.has(app.type);
    const list = isBackLayer ? backAppendages : frontAppendages;

    if (app.type === 'tail') {
      const firstTailOrd = tailOrdinalCounter++;
      pushAppendage(list, anchorIdx, app, segments, 1, isBackLayer, -1, 0, firstTailOrd);
      if (app.symmetrical) {
        const secondTailOrd = tailOrdinalCounter++;
        pushAppendage(list, anchorIdx, app, segments, -1, isBackLayer, -1, 0, secondTailOrd);
      }
      continue;
    }

    pushAppendage(list, anchorIdx, app, segments, 1, isBackLayer, -1, 0, -1);
    if (app.symmetrical) {
      pushAppendage(list, anchorIdx, app, segments, -1, isBackLayer, -1, 0, -1);
    }
  }

  const isBioluminescent = palette.pattern === 'bioluminescent';
  const hasBodyAtlas = anatomy.sprites.bodyAtlas.enabled;
  const hasHeadMaskPlate = !hasBodyAtlas && palette.pattern !== 'solid';
  const hasRealLightSource = isBioluminescent || detachedCoreIndices.length > 0;
  const hasBloomHalo = hasRealLightSource;
  const useSpineMesh = spineOrder.length >= 2;
  const bodyMeshSegments = Math.max(4, spineOrder.length * 2);
  const dotCount = palette.pattern === 'solid' ? 0 : Math.min(spineOrder.length, 5);
  const allAppendages = [...backAppendages, ...frontAppendages];
  const hasIkLegs = allAppendages.some((a) => a.type === 'leg');
  const tailCount = tailOrdinalCounter;
  const hasTailSegments = tailCount > 0;

  // Determine clean single-mount chunk for custom bodyAtlas PNG (head by default; thorax/body for carapace/shell/body PNGs; tail for tail PNGs)
  const atlasElemLower = (anatomy.sprites.bodyAtlas.elementName || '').toLowerCase();
  const bodyAtlasMountChunkIdx =
    atlasElemLower.includes('tail') && spineOrder.length > 1
      ? spineOrder[spineOrder.length - 1]
      : /(body|carapace|shell|torso|back|mantle)/.test(atlasElemLower)
        ? topology.driveIdx
        : headIdx;
  const bodyAtlasSizeMul = bodyAtlasMountChunkIdx === headIdx ? 2.15 : 2.6;

  // Clean Z-order sprite layout:
  // 0..backCount-1                             : Back appendages, layered wing feathers & 2-bone IK legs (TriangleMesh.MakeLongMesh)
  // bodySpriteIdx                              : Continuous dark matte body silhouette (TriangleMesh.MakeLongMesh or Circle20)
  // frontAppStart..+frontCount-1               : Front appendages (TriangleMesh.MakeLongMesh)
  // lureStalkStart..+detachedCount-1           : Delicate stalks from head to detached core lures
  // bodyAtlasIdx / headMaskIdx (optional 1)    : Single-mount bodyAtlas PNG OR matte weathered head mask plate
  // dotStart..+dotCount-1                      : Subtle dorsal markings (matte or bioluminescent)
  // lureOrbStart..+detachedCount-1             : Crisp glowing orb per detached core lure
  // eyeRimStart..+1                            : Dark eye rims (palette.blackColor) for crisp readability
  // eyeStart..+1                               : Crisp small eyes (EyeColor) on HeadChunkIndex
  // bloomIdx (optional 1, biolum/lure ONLY)    : Subtle FlatLight glow halo in Bloom container
  const backCount = backAppendages.length;
  const bodySpriteIdx = backCount;
  const frontAppStart = bodySpriteIdx + 1;
  const frontCount = frontAppendages.length;
  const lureStalkStart = frontAppStart + frontCount;
  const detachedCount = detachedCoreIndices.length;
  const headFeatureSlot = lureStalkStart + detachedCount;
  const bodyAtlasIdx = hasBodyAtlas ? headFeatureSlot : -1;
  const headMaskIdx = hasHeadMaskPlate ? headFeatureSlot : -1;
  const dotStart = headFeatureSlot + (hasBodyAtlas || hasHeadMaskPlate ? 1 : 0);
  const lureOrbStart = dotStart + dotCount;
  const eyeRimStart = lureOrbStart + detachedCount;
  const eyeStart = eyeRimStart + 2;
  const bloomIdx = hasBloomHalo ? eyeStart + 2 : -1;
  const totalSprites = eyeStart + 2 + (hasBloomHalo ? 1 : 0);

  const appendageSpecsLiteral = allAppendages
    .map((a, idx) => {
      const spriteIdx = idx < backCount ? idx : frontAppStart + (idx - backCount);
      return `        new AppendageSpec(${spriteIdx}, ${a.anchorIdx}, "${escapeCSharpString(a.type)}", ${a.segments}, ${formatFloat(a.length, 24)}, ${formatFloat(a.width, 6)}, ${formatFloat(a.angleDeg, -120)}, ${formatFloat(a.side, 1)}, ${a.featherLayer}, ${a.legOrdinal}, ${a.gaitGroup}, ${a.tailOrdinal})`;
    })
    .join(',\n');
  const legCount = legOrdinalCounter;

  const spineOrderLiteral = spineOrder.join(', ');
  const detachedIndicesLiteral = detachedCoreIndices.join(', ');
  const chunkRadiiLiteral = chunks.map((c) => formatFloat(Math.max(2, c.radius * rigScale), 8)).join(', ');

  const atlasLoaderCode = hasBodyAtlas
    ? `    private static string _resolvedBodyElement = "";

    public static void EnsureAtlasLoaded(ManualLogSource logger, string atlasPath)
    {
        if (Futile.atlasManager.DoesContainElementWithName(atlasPath))
        {
            _resolvedBodyElement = atlasPath;
            return;
        }

        string pngPath = AssetManager.ResolveFilePath(atlasPath + ".png");
        if (!string.IsNullOrEmpty(pngPath) && File.Exists(pngPath))
        {
            // Zero-mipmap, Clamp-wrapped, Point-filtered load prevents black halos/quad borders under room-zoom mods (SBCameraScroll)
            try
            {
                Texture2D tex = new Texture2D(1, 1, TextureFormat.ARGB32, mipChain: false);
                AssetManager.SafeWWWLoadTexture(ref tex, "file:///" + pngPath, clampWrapMode: true, crispPixels: true);
                if (tex != null && tex.width > 1 && tex.height > 1)
                {
                    tex.filterMode = FilterMode.Point;
                    tex.wrapMode = TextureWrapMode.Clamp;
                    tex.anisoLevel = 0;
                    Futile.atlasManager.LoadAtlasFromTexture(atlasPath, tex, textureFromAsset: false);
                }
            }
            catch
            {
                Futile.atlasManager.LoadImage(atlasPath);
            }

            if (!Futile.atlasManager.DoesContainElementWithName(atlasPath))
            {
                Futile.atlasManager.LoadImage(atlasPath);
            }
            if (Futile.atlasManager.DoesContainElementWithName(atlasPath))
            {
                FAtlas? loaded = Futile.atlasManager.GetAtlasWithName(atlasPath);
                if (loaded?.texture != null)
                {
                    loaded.texture.filterMode = FilterMode.Point;
                    loaded.texture.wrapMode = TextureWrapMode.Clamp;
                    loaded.texture.anisoLevel = 0;
                }
                _resolvedBodyElement = atlasPath;
                logger.LogInfo($"Loaded custom single-mount body atlas '{atlasPath}'.");
                return;
            }
        }

        _resolvedBodyElement = "";
        logger.LogInfo($"Custom body atlas '{atlasPath}.png' not found; rendering pure procedural TriangleMesh silhouette.");
    }
`
    : '';

  const lightSourceField = hasRealLightSource ? `    private LightSource? _lightSource;\n` : '';
  const lightSourceUpdate = hasRealLightSource
    ? `
        // Real Rain World LightSource (enabled only for bioluminescent pattern or detached core lures)
        if (_owner.room != null && !_owner.slatedForDeletetion)
        {
            Vector2 lightPos = DetachedCoreIndices.Length > 0
                ? _owner.bodyChunks[DetachedCoreIndices[0]].pos
                : _owner.bodyChunks[HeadChunkIndex].pos;

            if (_lightSource == null || _lightSource.slatedForDeletetion || _lightSource.room != _owner.room)
            {
                _lightSource = new LightSource(lightPos, environmentalLight: false, AccentColor, _owner)
                {
                    affectedByPaletteDarkness = 0.45f,
                    stayAlive = true
                };
                _owner.room.AddObject(_lightSource);
            }

            _lightSource.stayAlive = true;
            _lightSource.setPos = lightPos;
            _lightSource.setRad = _owner.dead ? 60f : 165f + Mathf.Sin(_animPhase * 1.3f) * 14f;
            _lightSource.setAlpha = _owner.dead ? 0.16f : 0.58f;
        }
        else if (_lightSource != null)
        {
            _lightSource.Destroy();
            _lightSource = null;
        }`
    : '';

  const extraUsings = hasBodyAtlas
    ? `using System.IO;\nusing BepInEx.Logging;\n`
    : '';

  const bodySpriteInit = useSpineMesh
    ? `        sLeaser.sprites[BodySpriteIndex] = TriangleMesh.MakeLongMesh(${bodyMeshSegments}, pointyTip: true, customColor: false);`
    : `        sLeaser.sprites[BodySpriteIndex] = new FSprite("Circle20") { scale = Mathf.Max(0.28f, _owner.bodyChunks[HeadChunkIndex].rad / 10f) };`;

  const rawAtlasScale = (anatomy.sprites.bodyAtlas as { scale?: number }).scale ?? 1;
  if (hasBodyAtlas && ppuLock && (Math.abs(rigScale - 1) > 0.08 || Math.abs(rawAtlasScale - 1) > 0.08)) {
    const driftWarning: CodegenWarning = {
      severity: 'warning',
      code: 'PPU_SCALE_DRIFT',
      file: `src/${className}Graphics.cs`,
      message:
        'PPU Lock is active: bodyAtlas is rendered at strict 1.0x native Rain World PPU (20 px/tile) to prevent mixels. Resize the PNG itself instead of fractionally scaling FSprite.',
    };
    warnings.push(driftWarning);
    fileWarnings.push(driftWarning);
  }

  const bodyAtlasInit = hasBodyAtlas
    ? ppuLock
      ? `
        if (!string.IsNullOrEmpty(_resolvedBodyElement) && Futile.atlasManager.DoesContainElementWithName(_resolvedBodyElement))
        {
            // Strict Rain World 20 px/tile PPU Lock: always render native PNG at scale = 1f (zero mixels)
            sLeaser.sprites[BodyAtlasSpriteIndex] = new FSprite(_resolvedBodyElement)
            {
                scale = 1f
            };
        }
        else
        {
            sLeaser.sprites[BodyAtlasSpriteIndex] = new FSprite("Circle20") { isVisible = false };
        }`
      : `
        if (!string.IsNullOrEmpty(_resolvedBodyElement) && Futile.atlasManager.DoesContainElementWithName(_resolvedBodyElement))
        {
            FAtlasElement el = Futile.atlasManager.GetElementWithName(_resolvedBodyElement);
            float maxDim = Mathf.Max(16f, Mathf.Max(el.sourcePixelSize.x, el.sourcePixelSize.y));
            int mountIdx = Mathf.Clamp(${bodyAtlasMountChunkIdx}, 0, _owner.bodyChunks.Length - 1);
            float targetPx = Mathf.Max(18f, _owner.bodyChunks[mountIdx].rad * ${formatFloat(bodyAtlasSizeMul, 2.15)});
            sLeaser.sprites[BodyAtlasSpriteIndex] = new FSprite(_resolvedBodyElement)
            {
                scale = targetPx / maxDim
            };
        }
        else
        {
            sLeaser.sprites[BodyAtlasSpriteIndex] = new FSprite("Circle20") { isVisible = false };
        }`
    : '';

  const headMaskInit = hasHeadMaskPlate
    ? `
        float maskScale = Mathf.Max(0.32f, _owner.bodyChunks[HeadChunkIndex].rad / 11.5f);
        sLeaser.sprites[HeadMaskSpriteIndex] = new FSprite("Circle20")
        {
            scaleX = maskScale * 0.88f,
            scaleY = maskScale * 0.64f
        };`
    : '';

  const bodyAtlasPalette = hasBodyAtlas
    ? `
        if (sLeaser.sprites[BodyAtlasSpriteIndex].isVisible)
        {
            // Rain World atmospheric color harmony (fogColor + blackColor, matching vanilla masks/sprites)
            sLeaser.sprites[BodyAtlasSpriteIndex].color = Color.Lerp(Color.Lerp(Color.white, palette.fogColor, 0.22f), palette.blackColor, 0.14f);
        }`
    : '';

  const headMaskPalette = hasHeadMaskPlate
    ? `
        sLeaser.sprites[HeadMaskSpriteIndex].color = accentMatte;`
    : '';

  const bodyAtlasDraw = hasBodyAtlas
    ? `
        if (sLeaser.sprites[BodyAtlasSpriteIndex].isVisible)
        {
            int mountIdx = Mathf.Clamp(${bodyAtlasMountChunkIdx}, 0, _owner.bodyChunks.Length - 1);
            Vector2 mountPos = Vector2.Lerp(_owner.bodyChunks[mountIdx].lastPos, _owner.bodyChunks[mountIdx].pos, timeStacker) + crouchOffset;
            FSprite crest = sLeaser.sprites[BodyAtlasSpriteIndex];
            crest.SetPosition(mountPos - camPos);
            crest.rotation = Custom.VecToDeg(facing) - 90f;
            ${
              ppuLock
                ? `crest.scaleX = turnForeshorten;\n            crest.scaleY = facingLeft ? -1f : 1f;`
                : `float baseScale = Mathf.Abs(crest.scaleY);\n            if (baseScale < 0.01f) baseScale = 1f;\n            crest.scaleX = baseScale * turnForeshorten;\n            crest.scaleY = facingLeft ? -baseScale : baseScale;`
            }
        }`
    : '';

  const headMaskDraw = hasHeadMaskPlate
    ? `
        FSprite mask = sLeaser.sprites[HeadMaskSpriteIndex];
        mask.SetPosition(headPos + facing * (_owner.bodyChunks[HeadChunkIndex].rad * 0.24f) - camPos);
        mask.rotation = Custom.VecToDeg(facing) - 90f;`
    : '';

  const lureInit =
    detachedCount > 0
      ? `
        for (int d = 0; d < DetachedCoreIndices.Length; d++)
        {
            sLeaser.sprites[LureStalkStart + d] = TriangleMesh.MakeLongMesh(3, pointyTip: true, customColor: false);
            float r = _owner.bodyChunks[DetachedCoreIndices[d]].rad;
            sLeaser.sprites[LureOrbStart + d] = new FSprite("Circle20")
            {
                scale = Mathf.Max(0.24f, r / 10f)
            };
        }`
      : '';

  const lurePalette =
    detachedCount > 0
      ? `
        for (int d = 0; d < DetachedCoreIndices.Length; d++)
        {
            sLeaser.sprites[LureStalkStart + d].color = Color.Lerp(darkBody, accentMatte, 0.28f);
            sLeaser.sprites[LureOrbStart + d].color = AccentColor;
        }`
      : '';

  const lureDraw =
    detachedCount > 0
      ? `
        for (int d = 0; d < DetachedCoreIndices.Length; d++)
        {
            BodyChunk lureChunk = _owner.bodyChunks[DetachedCoreIndices[d]];
            Vector2 lurePos = Vector2.Lerp(lureChunk.lastPos, lureChunk.pos, timeStacker);
            Vector2 midStalk = (headPos + lurePos) * 0.5f + perp * 6f;
            if (sLeaser.sprites[LureStalkStart + d] is TriangleMesh stalkMesh)
            {
                _scratchPts[0] = headPos;
                _scratchPts[1] = midStalk;
                _scratchPts[2] = lurePos;
                _scratchWidths[0] = 2.0f;
                _scratchWidths[1] = 1.3f;
                _scratchWidths[2] = 0.65f;
                UpdateLongMesh(stalkMesh, _scratchPts, _scratchWidths, 3, camPos);
            }
            FSprite orb = sLeaser.sprites[LureOrbStart + d];
            orb.SetPosition(lurePos - camPos);
            float pulse = _owner.dead ? 0.8f : 1f + 0.12f * Mathf.Sin(_animPhase * 1.6f + d);
            orb.scale = Mathf.Max(0.22f, (lureChunk.rad / 10f) * pulse);
        }`
      : '';

  const dotInit =
    dotCount > 0
      ? `
        for (int d = 0; d < DotCount; d++)
        {
            float frac = DotCount > 1 ? (float)d / (DotCount - 1) : 0f;
            sLeaser.sprites[DotStart + d] = new FSprite("Circle20")
            {
                scale = Mathf.Lerp(0.18f, 0.11f, frac)
            };
        }`
      : '';

  const dotPalette =
    dotCount > 0
      ? `
        for (int d = 0; d < DotCount; d++)
        {
            sLeaser.sprites[DotStart + d].color = ${
              isBioluminescent
                ? `(d % 2 == 0) ? AccentColor : EffectColor`
                : `(d % 2 == 0) ? accentMatte : effectMatte`
            };
        }`
      : '';

  const dotDraw =
    dotCount > 0
      ? `
        for (int d = 0; d < DotCount && d < SpineOrder.Length; d++)
        {
            BodyChunk sc = _owner.bodyChunks[SpineOrder[d]];
            Vector2 scPos = Vector2.Lerp(sc.lastPos, sc.pos, timeStacker);
            sLeaser.sprites[DotStart + d].SetPosition(scPos + perp * (sc.rad * 0.22f) - camPos);
            sLeaser.sprites[DotStart + d].alpha = ${
              isBioluminescent
                ? `_owner.dead ? 0.35f : 0.82f + 0.14f * Mathf.Sin(_animPhase * 1.4f - d * 0.8f)`
                : `0.78f`
            };
        }`
      : '';

  const bloomInit = hasBloomHalo
    ? `
        sLeaser.sprites[BloomSpriteIndex] = new FSprite("Futile_White")
        {
            shader = rCam.game.rainWorld.Shaders["FlatLight"],
            scale = 1.5f,
            alpha = 0.22f
        };`
    : '';

  const bloomPalette = hasBloomHalo
    ? `
        sLeaser.sprites[BloomSpriteIndex].color = Color.Lerp(AccentColor, EffectColor, 0.35f);`
    : '';

  const bloomDraw = hasBloomHalo
    ? `
        Vector2 bloomAnchor = DetachedCoreIndices.Length > 0
            ? Vector2.Lerp(_owner.bodyChunks[DetachedCoreIndices[0]].lastPos, _owner.bodyChunks[DetachedCoreIndices[0]].pos, timeStacker)
            : headPos;
        sLeaser.sprites[BloomSpriteIndex].SetPosition(bloomAnchor - camPos);
        sLeaser.sprites[BloomSpriteIndex].alpha = _owner.dead ? 0.08f : 0.20f + 0.05f * Mathf.Sin(_animPhase * 1.4f);`
    : '';

  const bodyDraw = useSpineMesh
    ? `        if (sLeaser.sprites[BodySpriteIndex] is TriangleMesh bodyMesh)
        {
            int count = SpineOrder.Length;
            Vector2 firstPos = Vector2.Lerp(_owner.bodyChunks[SpineOrder[0]].lastPos, _owner.bodyChunks[SpineOrder[0]].pos, timeStacker);
            Vector2 lastPos = Vector2.Lerp(_owner.bodyChunks[SpineOrder[count - 1]].lastPos, _owner.bodyChunks[SpineOrder[count - 1]].pos, timeStacker);
            Vector2 tailDir = count > 1
                ? Custom.DirVec(
                    Vector2.Lerp(_owner.bodyChunks[SpineOrder[count - 2]].lastPos, _owner.bodyChunks[SpineOrder[count - 2]].pos, timeStacker),
                    lastPos)
                : -facing;

            // Smooth snout -> ordered spine chunks -> tapered tail tip
            _bodyPts[0] = firstPos + crouchOffset + facing * (_owner.bodyChunks[SpineOrder[0]].rad * 0.85f);
            _bodyWidths[0] = _owner.bodyChunks[SpineOrder[0]].rad * 0.35f;
            for (int i = 0; i < count; i++)
            {
                BodyChunk sc = _owner.bodyChunks[SpineOrder[i]];
                _bodyPts[i + 1] = Vector2.Lerp(sc.lastPos, sc.pos, timeStacker) + crouchOffset;
                _bodyWidths[i + 1] = sc.rad * 0.90f;
            }
            _bodyPts[count + 1] = lastPos + crouchOffset + tailDir * (_owner.bodyChunks[SpineOrder[count - 1]].rad * 1.25f);
            _bodyWidths[count + 1] = 0.8f;

            UpdateLongMesh(bodyMesh, _bodyPts, _bodyWidths, count + 2, camPos);
        }`
    : `        sLeaser.sprites[BodySpriteIndex].SetPosition(headPos - camPos);`;

  const maxMeshPoints = Math.max(16, spineOrder.length + 4);

  const ikLegTypesAndState = hasIkLegs
    ? `
    /// <summary>
    /// Persistent world-space stepping state for Rain World 2-bone analytical IK legs.
    /// Feet lock cleanly to solid tiles, slopes, walls, and poles as the body glides over them.
    /// </summary>
    private sealed class LegState
    {
        public readonly int AppendageIndex;
        public readonly int GaitGroup;
        public Vector2 FootPos;
        public Vector2 LastFootPos;
        public Vector2 StepStart;
        public Vector2 StepTarget;
        public float StepProgress = 1f;
        public bool Planted;
        public bool Initialized;

        public LegState(int appendageIndex, int gaitGroup)
        {
            AppendageIndex = appendageIndex;
            GaitGroup = gaitGroup;
        }
    }
`
    : '';

  const ikLegFields = hasIkLegs
    ? `    private readonly LegState[] _legs = new LegState[${legCount}];\n    private Color _cachedDustColor = new Color(0.62f, 0.60f, 0.56f);\n    private Color _cachedFarLegColor = Color.black;\n    private Color _cachedNearLegColor = Color.gray;\n    private bool _lastTurnLeft;\n    private bool _zOrderInitialized;\n`
    : '';

  const tailSegmentFields = hasTailSegments
    ? `    private readonly TailSegment[][] _tailChains = new TailSegment[${tailCount}][];\n    private readonly int[] _tailAppendageIndices = new int[${tailCount}];\n`
    : '';

  const ikLegCtorInit = hasIkLegs
    ? `
        for (int a = 0; a < Appendages.Length; a++)
        {
            if (Appendages[a].LegOrdinal >= 0 && Appendages[a].LegOrdinal < _legs.Length)
            {
                _legs[Appendages[a].LegOrdinal] = new LegState(a, Appendages[a].GaitGroup);
            }
        }`
    : '';

  const tailCtorInit = hasTailSegments
    ? `
        int totalTailParts = 0;
        for (int a = 0; a < Appendages.Length; a++)
        {
            AppendageSpec spec = Appendages[a];
            if (spec.TailOrdinal < 0 || spec.TailOrdinal >= _tailChains.Length) continue;
            int segCount = Mathf.Clamp(spec.Segments, 3, 12);
            float segSpacing = Mathf.Max(5f, spec.Length / segCount);
            TailSegment[] chain = new TailSegment[segCount];
            for (int s = 0; s < segCount; s++)
            {
                float t = segCount > 1 ? (float)s / (segCount - 1) : 0f;
                float segRad = Mathf.Max(1.5f, spec.Width * 0.46f * (1f - t * 0.82f));
                TailSegment? prev = s > 0 ? chain[s - 1] : null;
                chain[s] = new TailSegment(this, segRad, segSpacing, prev, 0.85f, 0.999f, 0.5f, true);
            }
            _tailChains[spec.TailOrdinal] = chain;
            _tailAppendageIndices[spec.TailOrdinal] = a;
            totalTailParts += segCount;
        }
        if (totalTailParts > 0)
        {
            BodyPart[] flatParts = new BodyPart[totalTailParts];
            int cursor = 0;
            for (int ti = 0; ti < _tailChains.Length; ti++)
            {
                TailSegment[] chain = _tailChains[ti];
                if (chain == null) continue;
                for (int s = 0; s < chain.Length; s++)
                {
                    flatParts[cursor++] = chain[s];
                }
            }
            bodyParts = flatParts;
        }`
    : '';

  const resetBodyPartsOverride =
    hasIkLegs || hasTailSegments
      ? `
    public override void Reset()
    {
        base.Reset();${
          hasIkLegs
            ? `
        for (int i = 0; i < _legs.Length; i++)
        {
            LegState leg = _legs[i];
            AppendageSpec spec = Appendages[leg.AppendageIndex];
            int hipIdx = Mathf.Clamp(spec.AnchorChunk, 0, _owner.bodyChunks.Length - 1);
            Vector2 hipPos = _owner.bodyChunks[hipIdx].pos;
            leg.FootPos = hipPos + Vector2.down * (spec.Length * 0.6f);
            leg.LastFootPos = leg.FootPos;
            leg.StepStart = leg.FootPos;
            leg.StepTarget = leg.FootPos;
            leg.StepProgress = 1f;
            leg.Planted = false;
            leg.Initialized = false;
        }`
            : ''
        }${
          hasTailSegments
            ? `
        for (int ti = 0; ti < _tailChains.Length; ti++)
        {
            TailSegment[] chain = _tailChains[ti];
            if (chain == null) continue;
            AppendageSpec spec = Appendages[_tailAppendageIndices[ti]];
            int anchorIdx = Mathf.Clamp(spec.AnchorChunk, 0, _owner.bodyChunks.Length - 1);
            Vector2 basePos = _owner.bodyChunks[anchorIdx].pos;
            for (int s = 0; s < chain.Length; s++)
            {
                chain[s].Reset(basePos + new Vector2(-(s + 1) * chain[s].connectionRad, 0f));
            }
        }`
            : ''
        }
    }
`
      : '';

  const ikLegUpdateCall = hasIkLegs
    ? `\n        UpdateIkLegs();`
    : `\n        bool canGrip = _limbDetachTimer == 0 && !_owner.dead && _owner.Consious;\n        LimbGripRatio = canGrip && (_owner.IsGrounded || _owner.IsClimbing) ? 1f : 0f;\n        ClimbingGripRatio = canGrip && _owner.IsClimbing ? 1f : 0f;\n        PlantedGripPull = Vector2.zero;`;
  const tailUpdateCall = hasTailSegments ? `\n        UpdateTailSegments();` : '';

  const tailDrawBranch = hasTailSegments
    ? `
            if (spec.Kind == "tail" && spec.TailOrdinal >= 0 && spec.TailOrdinal < _tailChains.Length && _tailChains[spec.TailOrdinal] != null)
            {
                TailSegment[] chain = _tailChains[spec.TailOrdinal];
                int ptCount = Mathf.Min(_scratchPts.Length, chain.Length + 1);
                _scratchPts[0] = anchorPos + crouchOffset - facing * (_owner.bodyChunks[anchorIdx].rad * 0.55f);
                _scratchWidths[0] = Mathf.Max(1.2f, spec.Width * 0.48f);
                for (int s = 0; s < ptCount - 1; s++)
                {
                    TailSegment seg = chain[s];
                    float t = ptCount > 2 ? (float)(s + 1) / (ptCount - 1) : 1f;
                    _scratchPts[s + 1] = Vector2.Lerp(seg.lastPos, seg.pos, timeStacker);
                    _scratchWidths[s + 1] = Mathf.Max(0.75f, spec.Width * 0.48f * (1f - t * 0.86f));
                }
                UpdateLongMesh(mesh, _scratchPts, _scratchWidths, ptCount, camPos);
                continue;
            }`
    : '';

  const ikLegZSwapDrawBlock = hasIkLegs
    ? `
        // Dynamic 3D-depth limb Z-order swap across BodySpriteIndex when turning left/right
        if (!_zOrderInitialized || facingLeft != _lastTurnLeft)
        {
            _zOrderInitialized = true;
            _lastTurnLeft = facingLeft;
            FSprite bodyNode = sLeaser.sprites[BodySpriteIndex];
            for (int a = 0; a < Appendages.Length; a++)
            {
                AppendageSpec spec = Appendages[a];
                if (spec.Kind != "leg") continue;
                bool isFarNow = facingLeft ? (spec.Side > 0f) : (spec.Side < 0f);
                FSprite legNode = sLeaser.sprites[spec.SpriteIndex];
                if (isFarNow)
                {
                    legNode.MoveBehindOtherNode(bodyNode);
                    legNode.color = _cachedFarLegColor;
                }
                else
                {
                    legNode.MoveInFrontOfOtherNode(bodyNode);
                    legNode.color = _cachedNearLegColor;
                }
            }
        }
`
    : '';

  const ikLegDrawBranch = hasIkLegs
    ? `
            if (spec.Kind == "leg" && spec.LegOrdinal >= 0 && spec.LegOrdinal < _legs.Length)
            {
                LegState leg = _legs[spec.LegOrdinal];
                // Far-side legs sit tucked slightly behind/above the near flank for 2.5D depth (swaps cleanly on turn!)
                bool isFarNow = facingLeft ? (spec.Side > 0f) : (spec.Side < 0f);
                Vector2 hipOffset = isFarNow ? (-facing * 3.5f + perp * 2f) : Vector2.zero;
                Vector2 hipPos = anchorPos + crouchOffset + hipOffset;
                Vector2 footPos = leg.Initialized
                    ? Vector2.Lerp(leg.LastFootPos, leg.FootPos, timeStacker)
                    : hipPos + Vector2.down * (spec.Length * 0.7f);
                float upperLen = spec.Length * 0.54f;
                float lowerLen = spec.Length * 0.54f;
                // Natural Rain World knee/elbow bend${isSkullcrawler ? ' (Skullcrawler hauling forelimbs bend elbows backward)' : ' (front-half legs bend forward/up; rear-half legs bend backward/up)'}
                ${isSkullcrawler ? 'float bendSign = facing.x >= 0f ? -1f : 1f;' : 'bool isFrontHalf = spec.AnchorChunk * 2 < _owner.bodyChunks.Length;\n                float bendSign = (facing.x >= 0f ? 1f : -1f) * (isFrontHalf ? -1f : 1f);'}
                Vector2 kneePos = SolveTwoBoneIK(hipPos, footPos, upperLen, lowerLen, bendSign);

                _scratchPts[0] = hipPos;
                _scratchPts[1] = Vector2.Lerp(hipPos, kneePos, 0.55f);
                _scratchPts[2] = kneePos;
                _scratchPts[3] = footPos;

                _scratchWidths[0] = Mathf.Max(1.4f, spec.Width * 0.58f);
                _scratchWidths[1] = Mathf.Max(1.2f, spec.Width * 0.48f);
                _scratchWidths[2] = Mathf.Max(1.0f, spec.Width * 0.38f);
                _scratchWidths[3] = Mathf.Max(0.75f, spec.Width * 0.18f);

                UpdateLongMesh(mesh, _scratchPts, _scratchWidths, 4, camPos);
                continue;
            }`
    : '';

  const ikLegHelperMethods = hasIkLegs
    ? `
    private void UpdateIkLegs()
    {
        if (_owner.room == null) return;

        Vector2 facing = _owner.FacingDir;
        if (facing.sqrMagnitude < 0.001f) facing = Vector2.right;
        facing.Normalize();
        Vector2 perp = new Vector2(-facing.y, facing.x);
        if (facing.x < 0f) perp = -perp;

        Vector2 bodyVel = _owner.bodyChunks[HeadChunkIndex].vel;
        bool detached = _limbDetachTimer > 0 || _owner.dead || !_owner.Consious;
        int plantedCount = 0;
        int climbHoldCount = 0;
        Vector2 gripPullSum = Vector2.zero;

        for (int i = 0; i < _legs.Length; i++)
        {
            LegState leg = _legs[i];
            AppendageSpec spec = Appendages[leg.AppendageIndex];
            int hipIdx = Mathf.Clamp(spec.AnchorChunk, 0, _owner.bodyChunks.Length - 1);
            Vector2 hipOffset = spec.Side < 0f ? (-facing * 3.5f + perp * 2f) : Vector2.zero;
            Vector2 hipPos = _owner.bodyChunks[hipIdx].pos + hipOffset;

            if (detached)
            {
                leg.LastFootPos = leg.FootPos;
                leg.Planted = false;
                leg.FootPos = Vector2.Lerp(leg.FootPos, hipPos + Vector2.down * (spec.Length * 0.55f), 0.22f);
                continue;
            }

            float radAngle = spec.AngleDeg * Mathf.Deg2Rad;
            float fwdComp = Mathf.Cos(radAngle);
            // Both near (+1) and far (-1) legs in 2D side-view ALWAYS reach DOWNWARD beneath the body
            // (never negate vertical direction by Side, which would flip far legs onto the back!)
            float downComp = Mathf.Max(0.35f, Mathf.Abs(Mathf.Sin(radAngle)));
            Vector2 downAxis = _owner.IsClimbing
                ? -perp
                : Vector2.Lerp(-perp, Vector2.down, 0.55f).normalized;
            Vector2 reachDir = (facing * fwdComp + downAxis * downComp).normalized;
            // Side (+1/-1) applies a small fore/aft hip stride stagger & alternating gait phase only
            Vector2 strideOffset = ${
              isSkullcrawler
                ? `facing * (spec.Length * (0.46f * ${className}.StrideReach) + spec.Side * 5f) + bodyVel * 5.2f;`
                : `facing * (spec.Side * 4f + spec.Side * spec.Length * (0.12f * ${className}.StrideReach)) + bodyVel * 4.5f;`
            }
            Vector2 searchOrigin = hipPos + strideOffset;

            Vector2 idealHold = FindFootHold(
                _owner.room,
                hipPos,
                searchOrigin,
                reachDir,
                spec.Length * 1.15f,
                _owner.IsClimbing,
                out bool foundSolid);

            if (!leg.Initialized)
            {
                leg.FootPos = idealHold;
                leg.LastFootPos = idealHold;
                leg.StepStart = idealHold;
                leg.StepTarget = idealHold;
                leg.StepProgress = 1f;
                leg.Planted = foundSolid;
                leg.Initialized = true;
                continue;
            }

            leg.LastFootPos = leg.FootPos;

            bool siblingStepping = false;
            for (int j = 0; j < _legs.Length; j++)
            {
                if (j != i && _legs[j].GaitGroup != leg.GaitGroup && _legs[j].StepProgress < 0.72f)
                {
                    siblingStepping = true;
                    break;
                }
            }

            float distFromHip = Custom.Dist(hipPos, leg.FootPos);
            float distFromIdeal = Custom.Dist(leg.FootPos, idealHold);
            bool outOfRange = distFromHip > spec.Length * 1.05f || distFromIdeal > spec.Length * 0.72f;
            bool lostGrip = leg.Planted && !IsGripPointValid(_owner.room, leg.FootPos);

            if (leg.StepProgress >= 1f
                && (outOfRange || lostGrip)
                && (!siblingStepping || distFromHip > spec.Length * 1.2f))
            {
                leg.StepStart = leg.FootPos;
                leg.StepTarget = idealHold;
                leg.StepProgress = 0f;
                leg.Planted = foundSolid;
            }

            if (leg.StepProgress < 1f)
            {
                float stepRate = Mathf.Clamp(0.14f + bodyVel.magnitude * 0.025f, 0.13f, 0.24f);
                leg.StepProgress = Mathf.Min(1f, leg.StepProgress + stepRate);
                float lift = Mathf.Sin(leg.StepProgress * Mathf.PI) * 8f;
                Vector2 liftAxis = _owner.IsClimbing ? -reachDir : Vector2.up;
                leg.FootPos = Vector2.Lerp(leg.StepStart, leg.StepTarget, leg.StepProgress) + liftAxis * lift;
                if (leg.StepProgress >= 1f && leg.Planted)
                {
                    _owner.NotifyFootPlant(leg.FootPos, _cachedDustColor);
                }
            }
            else if (!leg.Planted)
            {
                // Mid-air / jumping tuck toward natural rest reach beneath the body
                leg.FootPos = Vector2.Lerp(leg.FootPos, idealHold, 0.25f);
            }
            // When StepProgress >= 1f && leg.Planted, FootPos stays locked in world space!
            if (leg.Planted && leg.StepProgress >= 1f)
            {
                plantedCount++;
                if (_owner.IsClimbing) climbHoldCount++;
                Vector2 toFoot = leg.FootPos - hipPos;
                if (toFoot.sqrMagnitude > 4f)
                {
                    gripPullSum += toFoot.normalized * Mathf.Clamp(toFoot.magnitude / Mathf.Max(8f, spec.Length), 0.2f, 1.0f);
                }
            }
        }

        float invLegs = _legs.Length > 0 ? 1f / _legs.Length : 0f;
        LimbGripRatio = plantedCount * invLegs;
        ClimbingGripRatio = _owner.IsClimbing ? (climbHoldCount * invLegs) : LimbGripRatio;
        PlantedGripPull = plantedCount > 0 ? (gripPullSum * invLegs) : Vector2.zero;
    }

    private static bool IsGripPointValid(Room room, Vector2 worldPos)
    {
        Room.Tile t = room.GetTile(worldPos);
        if (t.AnyBeam || t.Solid || t.Terrain == Room.Tile.TerrainType.Floor || t.Terrain == Room.Tile.TerrainType.Slope)
            return true;

        return room.GetTile(worldPos + Vector2.down * 10f).Solid
            || room.GetTile(worldPos + Vector2.left * 10f).Solid
            || room.GetTile(worldPos + Vector2.right * 10f).Solid
            || room.GetTile(worldPos + Vector2.up * 10f).Solid;
    }

    private static Vector2 FindFootHold(
        Room room,
        Vector2 hipPos,
        Vector2 searchOrigin,
        Vector2 reachDir,
        float maxReach,
        bool climbing,
        out bool foundSolid)
    {
        foundSolid = false;
        Vector2 bestHold = searchOrigin + reachDir * (maxReach * 0.72f);
        float bestDist = float.MaxValue;

        // When climbing (walls, poles, ceilings), search omni-directionally around the hip;
        // when walking on floors, search beneath the hip biased along downward reachDir.
        Vector2 scanCenter = climbing ? hipPos : (searchOrigin + reachDir * (maxReach * 0.45f));
        Vector2 scoreAnchor = climbing
            ? (searchOrigin + reachDir * (maxReach * 0.22f))
            : (searchOrigin + reachDir * (maxReach * 0.55f));
        IntVector2 centerTile = room.GetTilePosition(scanCenter);
        int tileRadius = Mathf.Clamp(Mathf.CeilToInt(maxReach / 18f), 2, 3);

        for (int dx = -tileRadius; dx <= tileRadius; dx++)
        {
            for (int dy = -tileRadius; dy <= tileRadius; dy++)
            {
                int tx = centerTile.x + dx;
                int ty = centerTile.y + dy;
                Room.Tile tile = room.GetTile(tx, ty);

                if (tile.AnyBeam || tile.Terrain == Room.Tile.TerrainType.Floor || tile.Terrain == Room.Tile.TerrainType.Slope)
                {
                    Vector2 c = room.MiddleOfTile(tx, ty);
                    if (Custom.Dist(hipPos, c) <= maxReach)
                    {
                        float d = Custom.Dist(scoreAnchor, c);
                        if (d < bestDist)
                        {
                            bestDist = d;
                            bestHold = c;
                            foundSolid = true;
                        }
                    }
                    continue;
                }

                if (!tile.Solid) continue;

                Vector2 mid = room.MiddleOfTile(tx, ty);
                // Top surface of a solid tile (floor/ledge)
                if (!room.GetTile(tx, ty + 1).Solid)
                {
                    Vector2 c = mid + new Vector2(0f, 10f);
                    if (Custom.Dist(hipPos, c) <= maxReach)
                    {
                        float d = Custom.Dist(scoreAnchor, c);
                        if (d < bestDist)
                        {
                            bestDist = d;
                            bestHold = c;
                            foundSolid = true;
                        }
                    }
                }

                // Wall and ceiling grip faces when climbing poles, walls, or overhangs in any direction
                if (climbing)
                {
                    if (!room.GetTile(tx - 1, ty).Solid)
                    {
                        Vector2 c = mid + new Vector2(-10f, 0f);
                        if (Custom.Dist(hipPos, c) <= maxReach)
                        {
                            float d = Custom.Dist(scoreAnchor, c);
                            if (d < bestDist)
                            {
                                bestDist = d;
                                bestHold = c;
                                foundSolid = true;
                            }
                        }
                    }
                    if (!room.GetTile(tx + 1, ty).Solid)
                    {
                        Vector2 c = mid + new Vector2(10f, 0f);
                        if (Custom.Dist(hipPos, c) <= maxReach)
                        {
                            float d = Custom.Dist(scoreAnchor, c);
                            if (d < bestDist)
                            {
                                bestDist = d;
                                bestHold = c;
                                foundSolid = true;
                            }
                        }
                    }
                    if (!room.GetTile(tx, ty - 1).Solid)
                    {
                        Vector2 c = mid + new Vector2(0f, -10f);
                        if (Custom.Dist(hipPos, c) <= maxReach)
                        {
                            float d = Custom.Dist(scoreAnchor, c);
                            if (d < bestDist)
                            {
                                bestDist = d;
                                bestHold = c;
                                foundSolid = true;
                            }
                        }
                    }
                }
            }
        }

        if (!foundSolid && Custom.Dist(hipPos, bestHold) > maxReach)
        {
            bestHold = hipPos + Custom.DirVec(hipPos, bestHold) * (maxReach * 0.8f);
        }

        return bestHold;
    }

    /// <summary>
    /// Analytical 2-bone Inverse Kinematics solver returning the organic knee joint position.
    /// </summary>
    private static Vector2 SolveTwoBoneIK(
        Vector2 root,
        Vector2 target,
        float lenA,
        float lenB,
        float bendSign)
    {
        Vector2 delta = target - root;
        float maxReach = Mathf.Max(2f, lenA + lenB - 0.5f);
        float minReach = Mathf.Abs(lenA - lenB) + 0.5f;
        float d = Mathf.Clamp(delta.magnitude, minReach, maxReach);
        Vector2 dir = delta.sqrMagnitude > 0.0001f ? delta.normalized : Vector2.down;
        float cosAngle = Mathf.Clamp((lenA * lenA + d * d - lenB * lenB) / (2f * lenA * d), -1f, 1f);
        float sinAngle = Mathf.Sqrt(Mathf.Max(0f, 1f - cosAngle * cosAngle));
        Vector2 perp = new Vector2(-dir.y, dir.x) * bendSign;
        return root + (dir * cosAngle + perp * sinAngle) * lenA;
    }
`
    : '';

  const tailHelperMethods = hasTailSegments
    ? `
    private void UpdateTailSegments()
    {
        if (_owner.room == null) return;

        Vector2 facing = _owner.FacingDir.sqrMagnitude > 0.001f ? _owner.FacingDir.normalized : Vector2.right;
        Vector2 perp = new Vector2(-facing.y, facing.x);
        if (facing.x < 0f) perp = -perp;

        for (int ti = 0; ti < _tailChains.Length; ti++)
        {
            TailSegment[] chain = _tailChains[ti];
            if (chain == null || chain.Length == 0) continue;

            AppendageSpec spec = Appendages[_tailAppendageIndices[ti]];
            int anchorIdx = Mathf.Clamp(spec.AnchorChunk, 0, _owner.bodyChunks.Length - 1);
            BodyChunk anchor = _owner.bodyChunks[anchorIdx];
            Vector2 tailAnchor = anchor.pos - facing * (anchor.rad * 0.65f);

            chain[0].connectedPoint = tailAnchor;
            for (int s = 0; s < chain.Length; s++)
            {
                TailSegment seg = chain[s];
                float frac = chain.Length > 1 ? (float)s / (chain.Length - 1) : 0f;
                bool submerged = _owner.room.PointSubmerged(seg.pos);

                if (submerged)
                {
                    seg.vel *= 0.86f;
                    seg.vel.y += 0.14f;
                }
                else
                {
                    seg.vel.y -= _owner.gravity * (0.48f + 0.34f * frac);
                }

                if (!_owner.dead && _owner.Consious)
                {
                    float wag = Mathf.Sin(_animPhase * 1.45f - s * 0.65f + ti) * (0.38f + 0.45f * frac);
                    seg.vel += perp * wag;
                    seg.vel -= facing * (0.20f * (1f - frac * 0.5f));
                }

                seg.Update();
            }
        }
    }
`
    : '';

  const content = `${extraUsings}using RWCustom;
using UnityEngine;

namespace ${namespaceName};

/// <summary>
/// Rain World GraphicsModule for "${escapeCSharpString(project.fisobsCreature.creatureDisplayName)}".
/// Uses room-palette-grounded matte silhouettes, TriangleMesh.MakeLongMesh spine${hasIkLegs ? ', 2-bone IK planted stepping legs' : ''} &amp; layered Vulture-style
/// wing feathers, dark-rimmed eyes, and single-mount crest/mask${hasRealLightSource ? ' + LightSource illumination' : ''}.
/// </summary>
public sealed class ${className}Graphics : GraphicsModule
{
    private readonly struct AppendageSpec
    {
        public readonly int SpriteIndex;
        public readonly int AnchorChunk;
        public readonly string Kind;
        public readonly int Segments;
        public readonly float Length;
        public readonly float Width;
        public readonly float AngleDeg;
        public readonly float Side;
        public readonly int FeatherLayer;
        public readonly int LegOrdinal;
        public readonly int GaitGroup;
        public readonly int TailOrdinal;

        public AppendageSpec(
            int spriteIndex,
            int anchorChunk,
            string kind,
            int segments,
            float length,
            float width,
            float angleDeg,
            float side,
            int featherLayer,
            int legOrdinal,
            int gaitGroup,
            int tailOrdinal)
        {
            SpriteIndex = spriteIndex;
            AnchorChunk = anchorChunk;
            Kind = kind;
            Segments = segments;
            Length = length;
            Width = width;
            AngleDeg = angleDeg;
            Side = side;
            FeatherLayer = featherLayer;
            LegOrdinal = legOrdinal;
            GaitGroup = gaitGroup;
            TailOrdinal = tailOrdinal;
        }
    }
${ikLegTypesAndState}
    private static readonly AppendageSpec[] Appendages =
    {
${appendageSpecsLiteral}
    };

    private static readonly int[] SpineOrder = { ${spineOrderLiteral} };
${detachedCount > 0 || hasRealLightSource ? `    private static readonly int[] DetachedCoreIndices = { ${detachedIndicesLiteral} };\n` : ''}    private static readonly float[] BaseChunkRadii = { ${chunkRadiiLiteral} };

    private static readonly Color BodyColor = ${hexToUnityColor(palette.bodyColor, '#14192b')};
    private static readonly Color AccentColor = ${hexToUnityColor(palette.accentColor, '#d6c7a9')};
    private static readonly Color EyeColor = ${hexToUnityColor(palette.eyeColor, '#ffb703')};
    private static readonly Color EffectColor = ${hexToUnityColor(palette.effectColor, '#8b6f5c')};

    private const int HeadChunkIndex = ${headIdx};
    private const int BodySpriteIndex = ${bodySpriteIdx};
${detachedCount > 0 ? `    private const int LureStalkStart = ${lureStalkStart};\n    private const int LureOrbStart = ${lureOrbStart};\n` : ''}${hasBodyAtlas ? `    private const int BodyAtlasSpriteIndex = ${bodyAtlasIdx};\n` : ''}${hasHeadMaskPlate ? `    private const int HeadMaskSpriteIndex = ${headMaskIdx};\n` : ''}${dotCount > 0 ? `    private const int DotStart = ${dotStart};\n    private const int DotCount = ${dotCount};\n` : ''}    private const int EyeRimStart = ${eyeRimStart};
    private const int EyeStart = ${eyeStart};
    private const int BloomSpriteIndex = ${bloomIdx};
    private const int TotalSprites = ${totalSprites};

${atlasLoaderCode}    private readonly ${className} _owner;
${useSpineMesh ? `    private readonly Vector2[] _bodyPts = new Vector2[${maxMeshPoints}];\n    private readonly float[] _bodyWidths = new float[${maxMeshPoints}];\n` : ''}    private readonly Vector2[] _scratchPts = new Vector2[16];
    private readonly float[] _scratchWidths = new float[16];
${ikLegFields}${tailSegmentFields}${lightSourceField}    private float _animPhase;
    private float _turnVisual = 1f;
    private float _lastTurnVisual = 1f;
    private int _limbDetachTimer;

    public float LimbGripRatio { get; private set; }
    public float ClimbingGripRatio { get; private set; }
    public Vector2 PlantedGripPull { get; private set; }

    public ${className}Graphics(${className} owner) : base(owner, internalContainers: false)
    {
        _owner = owner;${ikLegCtorInit}${tailCtorInit}
    }

    public void DetachAllLimbs(int recoveryTicks = 16)
    {
        _limbDetachTimer = Mathf.Max(_limbDetachTimer, recoveryTicks);
        LimbGripRatio = 0f;
        ClimbingGripRatio = 0f;
        PlantedGripPull = Vector2.zero;${
          hasIkLegs
            ? `
        for (int i = 0; i < _legs.Length; i++)
        {
            _legs[i].Planted = false;
            _legs[i].StepProgress = 0.25f;
        }`
            : ''
        }
    }
${resetBodyPartsOverride}
    public override void Update()
    {
        base.Update();
        _animPhase += _owner.Template.canFly ? 0.28f : 0.14f;
        if (_limbDetachTimer > 0) _limbDetachTimer--;
        _lastTurnVisual = _turnVisual;
        float targetTurn = _owner.FacingDir.x < -0.05f ? -1f : (_owner.FacingDir.x > 0.05f ? 1f : (_turnVisual >= 0f ? 1f : -1f));
        _turnVisual = Mathf.MoveTowards(_turnVisual, targetTurn, 0.24f);${ikLegUpdateCall}${tailUpdateCall}${lightSourceUpdate}
    }

    public override void InitiateSprites(RoomCamera.SpriteLeaser sLeaser, RoomCamera rCam)
    {
        sLeaser.sprites = new FSprite[TotalSprites];

        for (int a = 0; a < Appendages.Length; a++)
        {
            AppendageSpec spec = Appendages[a];
            sLeaser.sprites[spec.SpriteIndex] = TriangleMesh.MakeLongMesh(
                spec.Segments,
                pointyTip: true,
                customColor: false);
        }

${bodySpriteInit}${lureInit}${bodyAtlasInit}${headMaskInit}${dotInit}

        for (int e = 0; e < 2; e++)
        {
            sLeaser.sprites[EyeRimStart + e] = new FSprite("Circle20")
            {
                scale = ${formatFloat(0.20 * eyeScaleMul, 0.20)}
            };
            sLeaser.sprites[EyeStart + e] = new FSprite("Circle20")
            {
                scale = ${formatFloat(0.13 * eyeScaleMul, 0.13)}
            };
        }${bloomInit}

        AddToContainer(sLeaser, rCam, null);
    }

    public override void AddToContainer(RoomCamera.SpriteLeaser sLeaser, RoomCamera rCam, FContainer? newContatiner)
    {
        FContainer midground = newContatiner ?? rCam.ReturnFContainer("Midground");
        FContainer bloom = newContatiner ?? rCam.ReturnFContainer("Bloom");

        for (int i = 0; i < sLeaser.sprites.Length; i++)
        {
            sLeaser.sprites[i].RemoveFromContainer();
            if (i == BloomSpriteIndex)
            {
                bloom.AddChild(sLeaser.sprites[i]);
            }
            else
            {
                midground.AddChild(sLeaser.sprites[i]);
            }
        }
    }

    public override void ApplyPalette(RoomCamera.SpriteLeaser sLeaser, RoomCamera rCam, RoomPalette palette)
    {
        // Ground silhouettes deeply into Rain World's RoomPalette (matte, organic, zero garish neon)
        Color darkBody = Color.Lerp(BodyColor, palette.blackColor, 0.50f);
        Color wingShade = Color.Lerp(darkBody, palette.fogColor, 0.08f);
        Color accentMatte = Color.Lerp(AccentColor, palette.blackColor, 0.16f);
        Color effectMatte = Color.Lerp(EffectColor, palette.blackColor, 0.20f);${
          hasIkLegs
            ? `
        _cachedDustColor = Color.Lerp(palette.fogColor, palette.blackColor, 0.35f);
        _cachedFarLegColor = Color.Lerp(darkBody, palette.blackColor, 0.35f);
        _cachedNearLegColor = Color.Lerp(darkBody, accentMatte, 0.12f);`
            : ''
        }

        sLeaser.sprites[BodySpriteIndex].color = darkBody;

        for (int a = 0; a < Appendages.Length; a++)
        {
            AppendageSpec spec = Appendages[a];
            Color appColor = spec.Kind switch
            {
                "wing" => spec.FeatherLayer == 1
                    ? wingShade
                    : Color.Lerp(wingShade, accentMatte, spec.FeatherLayer == 2 ? 0.16f : 0.08f),
                "fin" => Color.Lerp(wingShade, accentMatte, 0.14f),
                "leg" => ${
                  hasIkLegs
                    ? `(_lastTurnLeft ? spec.Side > 0f : spec.Side < 0f) ? _cachedFarLegColor : _cachedNearLegColor`
                    : `spec.Side < 0f ? Color.Lerp(darkBody, palette.blackColor, 0.35f) : Color.Lerp(darkBody, accentMatte, 0.12f)`
                },
                "antenna" or "tentacle" => Color.Lerp(darkBody, accentMatte, 0.22f),
                "tail" => Color.Lerp(darkBody, effectMatte, 0.20f),
                _ => darkBody
            };
            sLeaser.sprites[spec.SpriteIndex].color = appColor;
        }${lurePalette}${bodyAtlasPalette}${headMaskPalette}${dotPalette}

        for (int e = 0; e < 2; e++)
        {
            sLeaser.sprites[EyeRimStart + e].color = palette.blackColor;
            sLeaser.sprites[EyeStart + e].color = EyeColor;
        }${bloomPalette}
    }

    public override void DrawSprites(RoomCamera.SpriteLeaser sLeaser, RoomCamera rCam, float timeStacker, Vector2 camPos)
    {
        Vector2 crouchOffset = _owner.IsCrouching ? new Vector2(0f, -3.5f) : Vector2.zero;
        Vector2 headPos = Vector2.Lerp(
            _owner.bodyChunks[HeadChunkIndex].lastPos,
            _owner.bodyChunks[HeadChunkIndex].pos,
            timeStacker) + crouchOffset;

        Vector2 facing = _owner.FacingDir;
        if (SpineOrder.Length > 1)
        {
            BodyChunk neck = _owner.bodyChunks[SpineOrder[1]];
            Vector2 neckPos = Vector2.Lerp(neck.lastPos, neck.pos, timeStacker);
            Vector2 spineDir = Custom.DirVec(neckPos, headPos - crouchOffset);
            if (spineDir.sqrMagnitude > 0.01f)
            {
                facing = Vector2.Lerp(facing, spineDir, 0.45f);
            }
        }
        if (facing.sqrMagnitude < 0.001f) facing = Vector2.right;
        facing.Normalize();

        // Keep dorsal perpendicular vector pointing upward regardless of left/right facing
        Vector2 perp = new Vector2(-facing.y, facing.x);
        if (facing.x < 0f) perp = -perp;

        float turnInterp = Mathf.Lerp(_lastTurnVisual, _turnVisual, timeStacker);
        float absTurn = Mathf.Abs(turnInterp);
        // Smooth mid-turn foreshortening snapping strictly back to 1.0x native PPU once turned (>= 0.85)
        float turnForeshorten = absTurn >= 0.85f ? 1f : Mathf.Lerp(0.58f, 1f, absTurn / 0.85f);${
          hasBodyAtlas || hasIkLegs ? `\n        bool facingLeft = turnInterp < 0f;` : ''
        }

        float speedFold = Mathf.Clamp01(_owner.firstChunk.vel.magnitude / 9f);${ikLegZSwapDrawBlock}

${bodyDraw}

        for (int a = 0; a < Appendages.Length; a++)
        {
            AppendageSpec spec = Appendages[a];
            if (sLeaser.sprites[spec.SpriteIndex] is not TriangleMesh mesh) continue;

            int anchorIdx = Mathf.Clamp(spec.AnchorChunk, 0, _owner.bodyChunks.Length - 1);
            Vector2 anchorPos = Vector2.Lerp(
                _owner.bodyChunks[anchorIdx].lastPos,
                _owner.bodyChunks[anchorIdx].pos,
                timeStacker);${ikLegDrawBranch}${tailDrawBranch}

            // Fold layered wing feathers smoothly backward when gliding quickly
            float effectiveAngle = spec.Kind == "wing"
                ? spec.AngleDeg - speedFold * 16f
                : spec.AngleDeg;
            float radAngle = effectiveAngle * Mathf.Deg2Rad;
            float fwdComp = Mathf.Cos(radAngle);
            float upComp = -Mathf.Sin(radAngle) * spec.Side;
            Vector2 baseDir = (facing * fwdComp + perp * upComp).normalized;
            Vector2 bendAxis = new Vector2(-baseDir.y, baseDir.x);

            int sampleCount = Mathf.Min(_scratchPts.Length, spec.Segments + 1);
            float flap = spec.Kind == "wing"
                ? Mathf.Sin(_animPhase * 1.85f - spec.FeatherLayer * 0.25f + (spec.Side < 0f ? 0.28f : 0f))
                : spec.Kind == "fin"
                    ? Mathf.Sin(_animPhase * 1.6f + (spec.Side < 0f ? 0.35f : 0f))
                    : Mathf.Sin(_animPhase * 1.2f + a * 0.8f);

            for (int s = 0; s < sampleCount; s++)
            {
                float t = sampleCount > 1 ? (float)s / (sampleCount - 1) : 0f;
                float along = t * spec.Length;
                float curve = spec.Kind switch
                {
                    "wing" => flap * (15f * t * t) * spec.Side - (7f * t * t) * spec.Side,
                    "fin" => flap * (11f * t * t) * spec.Side - (5f * t * t) * spec.Side,
                    "tail" or "tentacle" or "antenna" => Mathf.Sin(_animPhase * 1.35f - t * 3.2f + a) * (7f * t),
                    _ => Mathf.Sin(_animPhase * 0.6f + a) * (2f * t)
                };

                _scratchPts[s] = anchorPos + crouchOffset + baseDir * along + bendAxis * curve;

                // Sleek feathered wing silhouette (broad base-to-mid feather tapering sharply to a vane tip)
                float profile = spec.Kind == "wing"
                    ? Mathf.Sin(Mathf.Clamp01(0.14f + t * 0.86f) * Mathf.PI) * (0.52f - t * 0.14f)
                    : spec.Kind == "fin"
                        ? Mathf.Sin(Mathf.Clamp01(0.18f + t * 0.82f) * Mathf.PI) * 0.48f
                        : (1f - t * 0.86f) * 0.48f;
                _scratchWidths[s] = Mathf.Max(0.75f, spec.Width * profile);
            }

            UpdateLongMesh(mesh, _scratchPts, _scratchWidths, sampleCount, camPos);
        }
${lureDraw}${bodyAtlasDraw}${headMaskDraw}${dotDraw}

        float headRad = HeadChunkIndex < BaseChunkRadii.Length ? BaseChunkRadii[HeadChunkIndex] : _owner.bodyChunks[HeadChunkIndex].rad;
        float eyeDist = Mathf.Max(2.5f, headRad * 0.38f) * turnForeshorten;
        for (int e = 0; e < 2; e++)
        {
            float side = e == 0 ? 1f : -1f;
            Vector2 eyePos = headPos + facing * (eyeDist * 0.52f) + perp * (side * eyeDist * 0.42f);
            sLeaser.sprites[EyeRimStart + e].SetPosition(eyePos - camPos);
            sLeaser.sprites[EyeRimStart + e].isVisible = !_owner.dead;
            sLeaser.sprites[EyeStart + e].SetPosition(eyePos - camPos);
            sLeaser.sprites[EyeStart + e].isVisible = !_owner.dead;
        }${bloomDraw}

        base.DrawSprites(sLeaser, rCam, timeStacker, camPos);
    }
${ikLegHelperMethods}${tailHelperMethods}
    /// <summary>
    /// Updates a TriangleMesh created via TriangleMesh.MakeLongMesh(segments, pointyTip: true, customColor: false).
    /// Vertices form an alternating left/right triangle strip ending in a single pointy tip vertex.
    /// </summary>
    private static void UpdateLongMesh(
        TriangleMesh mesh,
        Vector2[] pts,
        float[] widths,
        int ptCount,
        Vector2 camPos)
    {
        if (ptCount < 2 || mesh.vertices == null || mesh.vertices.Length < 3)
            return;

        int vertCount = mesh.vertices.Length;
        int pairCount = (vertCount - 1) / 2;

        for (int p = 0; p < pairCount; p++)
        {
            float frac = pairCount > 1 ? (float)p / pairCount : 0f;
            SamplePolyline(pts, widths, ptCount, frac, out Vector2 pos, out Vector2 dir, out float halfW);
            Vector2 side = Custom.PerpendicularVector(dir) * halfW;

            mesh.MoveVertice(p * 2, pos - side - camPos);
            mesh.MoveVertice(p * 2 + 1, pos + side - camPos);
        }

        mesh.MoveVertice(vertCount - 1, pts[ptCount - 1] - camPos);
    }

    private static void SamplePolyline(
        Vector2[] pts,
        float[] widths,
        int ptCount,
        float t,
        out Vector2 pos,
        out Vector2 dir,
        out float halfW)
    {
        float scaled = Mathf.Clamp01(t) * (ptCount - 1);
        int idx = Mathf.Min(ptCount - 2, Mathf.FloorToInt(scaled));
        float localT = scaled - idx;

        pos = Vector2.Lerp(pts[idx], pts[idx + 1], localT);
        halfW = Mathf.Lerp(widths[idx], widths[idx + 1], localT);

        Vector2 segDir = pts[idx + 1] - pts[idx];
        if (segDir.sqrMagnitude < 0.0001f)
        {
            segDir = pts[ptCount - 1] - pts[0];
        }
        dir = segDir.sqrMagnitude > 0.0001f ? segDir.normalized : Vector2.right;
    }
}
`;

  return {
    path: `src/${className}Graphics.cs`,
    language: 'csharp',
    content,
    warnings: fileWarnings,
  };
}
