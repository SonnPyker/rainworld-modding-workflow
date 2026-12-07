using System;
using System.Security;
using System.Security.Permissions;
using BepInEx;
using BepInEx.Logging;
using Mono.Cecil.Cil;
using MonoMod.Cil;

// Required when referencing publicized Assembly-CSharp (PUBLIC-Assembly-CSharp.dll)
#pragma warning disable CS0618
[module: UnverifiableCode]
[assembly: SecurityPermission(SecurityAction.RequestMinimum, SkipVerification = true)]
#pragma warning restore CS0618

namespace MyRainWorldMod;

[BepInPlugin(MOD_ID, MOD_NAME, MOD_VERSION)]
public sealed class Plugin : BaseUnityPlugin
{
    public const string MOD_ID = "author.my_rainworld_mod";
    public const string MOD_NAME = "My Rain World Mod";
    public const string MOD_VERSION = "1.0.0";

    internal static new ManualLogSource Logger { get; private set; } = null!;
    internal static ModOptions Options { get; private set; } = null!;

    private bool _isInit;

    private void OnEnable()
    {
        Logger = base.Logger;
        Options = new ModOptions();

        On.RainWorld.OnModsInit += RainWorld_OnModsInit;
    }

    private void OnDisable()
    {
        On.RainWorld.OnModsInit -= RainWorld_OnModsInit;

        if (_isInit)
        {
            On.Player.Jump -= Player_Jump;
            IL.Player.Jump -= IL_Player_Jump;
            _isInit = false;
        }
    }

    private void RainWorld_OnModsInit(On.RainWorld.orig_OnModsInit orig, RainWorld self)
    {
        orig(self);

        if (_isInit) return;
        _isInit = true;

        try
        {
            MachineConnector.SetRegisteredOI(MOD_ID, Options);

            // Standard On.* detour hook
            On.Player.Jump += Player_Jump;

            // Precision IL.* hook (guarded against version shifts)
            IL.Player.Jump += IL_Player_Jump;

            Logger.LogInfo($"{MOD_NAME} v{MOD_VERSION} initialized.");
        }
        catch (Exception ex)
        {
            Logger.LogError($"Failed to initialize {MOD_NAME}: {ex}");
        }
    }

    /// <summary>
    /// Example On.* hook: wraps Player.Jump and boosts upward velocity when enabled.
    /// </summary>
    private void Player_Jump(On.Player.orig_Jump orig, Player self)
    {
        orig(self);

        if (!Options.EnableFeature.Value) return;

        float boost = Options.JumpBoostMultiplier.Value;
        if (boost > 1f)
        {
            self.bodyChunks[0].vel.y *= boost;
        }
    }

    /// <summary>
    /// Example IL.* hook skeleton: locates jumpBoost assignment safely via TryGotoNext.
    /// Always use TryGotoNext (never unchecked GotoNext) so Watcher/patch updates fail gracefully.
    /// </summary>
    private void IL_Player_Jump(ILContext il)
    {
        try
        {
            var cursor = new ILCursor(il);

            if (cursor.TryGotoNext(MoveType.After,
                    i => i.MatchLdarg(0),
                    i => i.MatchLdfld<Player>(nameof(Player.jumpBoost))))
            {
                cursor.EmitDelegate<Func<float, float>>(jumpBoost =>
                {
                    if (!Options.EnableFeature.Value) return jumpBoost;
                    return jumpBoost + Options.ExtraJumpBoost.Value;
                });
            }
            else
            {
                Logger.LogWarning("IL_Player_Jump: anchor pattern not found; skipping IL patch.");
            }
        }
        catch (Exception ex)
        {
            Logger.LogError($"IL_Player_Jump failed: {ex}");
        }
    }
}
