using System;
using System.Reflection;
using BepInEx.Logging;
using MonoMod.RuntimeDetour;
using UnityEngine;

namespace MyCreatureVariantMod;

/// <summary>
/// Gameplay & AI hooks for the CWT creature variant:
/// - Zero-conflict natural spawn via On.AbstractCreature.ctor + {MyVariant:1} custom flag persistence
/// - Manual MonoMod.RuntimeDetour.Hook on Lizard.VisibilityBonus (C# property getter skipped by HookGen)
/// - AI behavior hook with Watcher v1.11.8 Ripple layer guard
/// </summary>
public static class VariantHooks
{
    private delegate float OrigVisibilityBonus(Lizard self);

    private static Hook? _visibilityBonusHook;

    public static void EnableHooks(ManualLogSource logger)
    {
        On.AbstractCreature.ctor += AbstractCreature_ctor;
        On.AbstractCreature.setCustomFlags += AbstractCreature_setCustomFlags;
        On.LizardAI.Update += LizardAI_Update;

        // Manual MonoMod Hook required for C# property getters/setters (HOOKS-Assembly-CSharp skips them!)
        MethodInfo? getter = typeof(Lizard).GetProperty(
            nameof(Lizard.VisibilityBonus),
            BindingFlags.Instance | BindingFlags.Public | BindingFlags.NonPublic)?.GetGetMethod(nonPublic: true);

        if (getter != null)
        {
            _visibilityBonusHook = new Hook(getter, (OrigVisibilityBonus orig, Lizard self) =>
            {
                float baseBonus = orig(self);
                if (VariantState.IsVariant(self.abstractCreature))
                {
                    return baseBonus - 0.35f; // Stealthier crest variant
                }

                return baseBonus;
            });
        }
        else
        {
            logger.LogWarning("Could not locate Lizard.VisibilityBonus getter; skipping manual property hook.");
        }
    }

    public static void DisableHooks()
    {
        On.AbstractCreature.ctor -= AbstractCreature_ctor;
        On.AbstractCreature.setCustomFlags -= AbstractCreature_setCustomFlags;
        On.LizardAI.Update -= LizardAI_Update;

        _visibilityBonusHook?.Dispose();
        _visibilityBonusHook = null;
    }

    private static void AbstractCreature_ctor(
        On.AbstractCreature.orig_ctor orig,
        AbstractCreature self,
        World world,
        CreatureTemplate creatureTemplate,
        Creature realizedCreature,
        WorldCoordinate pos,
        EntityID ID)
    {
        orig(self, world, creatureTemplate, realizedCreature, pos, ID);

        if (VariantState.HasVariantFlag(self) || VariantState.RollNaturalVariant(self, world))
        {
            VariantState.MarkVariant(self);
        }
    }

    private static void AbstractCreature_setCustomFlags(
        On.AbstractCreature.orig_setCustomFlags orig,
        AbstractCreature self)
    {
        orig(self);

        if (VariantState.HasVariantFlag(self))
        {
            VariantState.MarkVariant(self);
        }
    }

    private static void LizardAI_Update(On.LizardAI.orig_Update orig, LizardAI self)
    {
        orig(self);

        Lizard? lizard = self.lizard;
        if (lizard == null || lizard.slatedForDeletetion || lizard.dead || !lizard.Consious || lizard.room == null)
            return;

        if (!VariantState.IsVariant(self.creature)) return;

        VariantState.Data state = VariantState.GetOrCreate(self.creature);
        if (state.CallCooldown > 0) state.CallCooldown--;

        Tracker.CreatureRepresentation? prey = self.preyTracker?.MostAttractivePrey;
        AbstractCreature? preyCrit = prey?.representedCreature;
        if (preyCrit == null) return;

        // Watcher v1.11.8 compatibility: respect Ripple Layer isolation before interacting with targets!
        if (ModManager.Watcher && !self.creature.IsSameRippleLayer(preyCrit.rippleLayer))
            return;

        if (prey!.VisualContact && state.CallCooldown == 0)
        {
            state.CallCooldown = 240; // 6 seconds at 40 TPS
            state.AlertTimer = 60;
            VariantAudio.TryPlayCall(lizard);

            // Slight burst lunge toward visible prey
            if (preyCrit.realizedCreature is Creature realizedPrey)
            {
                Vector2 dir = (realizedPrey.mainBodyChunk.pos - lizard.mainBodyChunk.pos).normalized;
                lizard.mainBodyChunk.vel += dir * 2.2f;
            }
        }
        else if (state.AlertTimer > 0)
        {
            state.AlertTimer--;
        }
    }
}
