using System;
using System.Runtime.CompilerServices;

namespace MyCreatureVariantMod;

/// <summary>
/// GC-safe per-creature state via ConditionalWeakTable (prevents room/cycle memory leaks).
/// Supports activation via {MyVariant:1} world spawn tag, deterministic natural spawn roll,
/// or optional Fisobs Critob CreatureTemplate.Type (#if HAS_FISOBS).
/// </summary>
public static class VariantState
{
    public const string SpawnTagKey = "MyVariant";
    public const string TargetNaturalRegion = "SU";
    public const int NaturalSpawnPermille = 120; // 12.0% of PinkLizards in SU

    public sealed class Data
    {
        public bool IsVariant;
        public int Seed;
        public int CallCooldown;
        public int AlertTimer;
    }

    private static readonly ConditionalWeakTable<AbstractCreature, Data> Table = new();

    public static Data GetOrCreate(AbstractCreature crit)
    {
        return Table.GetValue(crit, ac => new Data { Seed = ac.ID.RandomSeed });
    }

    public static bool IsVariant(AbstractCreature? crit)
    {
        if (crit == null) return false;

#if HAS_FISOBS
        if (VariantCritob.MyVariantType != null && crit.creatureTemplate.type == VariantCritob.MyVariantType)
        {
            Data critData = GetOrCreate(crit);
            critData.IsVariant = true;
            return true;
        }
#endif

        if (Table.TryGetValue(crit, out Data existing) && existing.IsVariant)
        {
            return true;
        }

        if (HasVariantFlag(crit))
        {
            Data data = GetOrCreate(crit);
            data.IsVariant = true;
            return true;
        }

        return false;
    }

    public static bool HasVariantFlag(AbstractCreature crit)
    {
        if (!string.IsNullOrEmpty(crit.spawnData) &&
            crit.spawnData.IndexOf(SpawnTagKey, StringComparison.OrdinalIgnoreCase) >= 0)
        {
            return true;
        }

        if (crit.state?.unrecognizedSaveStrings != null &&
            crit.state.unrecognizedSaveStrings.TryGetValue(SpawnTagKey, out string? saved) &&
            saved == "1")
        {
            return true;
        }

        return false;
    }

    public static void MarkVariant(AbstractCreature crit)
    {
        Data data = GetOrCreate(crit);
        data.IsVariant = true;

        if (crit.state?.unrecognizedSaveStrings != null)
        {
            crit.state.unrecognizedSaveStrings[SpawnTagKey] = "1";
        }
    }

    /// <summary>
    /// Deterministic, zero-world-file-conflict natural spawn roll keyed on EntityID.RandomSeed.
    /// </summary>
    public static bool RollNaturalVariant(AbstractCreature crit, World world)
    {
        if (world?.game == null || !world.game.IsStorySession || world.singleRoomWorld)
            return false;

        if (!string.Equals(world.region?.name, TargetNaturalRegion, StringComparison.OrdinalIgnoreCase))
            return false;

        if (crit.creatureTemplate.type != CreatureTemplate.Type.PinkLizard)
            return false;

        int bucket = Math.Abs(crit.ID.RandomSeed) % 1000;
        return bucket < NaturalSpawnPermille;
    }
}
