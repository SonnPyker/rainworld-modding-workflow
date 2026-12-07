using System;
using System.Security;
using System.Security.Permissions;
using BepInEx;
using BepInEx.Logging;

#pragma warning disable CS0618
[module: UnverifiableCode]
[assembly: SecurityPermission(SecurityAction.RequestMinimum, SkipVerification = true)]
#pragma warning restore CS0618

namespace MyCreatureVariantMod;

[BepInPlugin(MOD_ID, MOD_NAME, MOD_VERSION)]
#if HAS_FISOBS
[BepInDependency("io.github.dual.fisobs", BepInDependency.DependencyFlags.SoftDependency)]
#endif
public sealed class Plugin : BaseUnityPlugin
{
    public const string MOD_ID = "author.creature_variant_cwt_starter";
    public const string MOD_NAME = "Creature Variant CWT Starter";
    public const string MOD_VERSION = "1.0.0";

    internal static new ManualLogSource Logger { get; private set; } = null!;

    private bool _isInit;

    private void Awake()
    {
        Logger = base.Logger;
        // Register SoundID ExtEnums early before SoundLoader parses sounds.txt
        VariantAudio.RegisterEnums();

#if HAS_FISOBS
        try
        {
            VariantCritob.Register();
        }
        catch (Exception ex)
        {
            Logger.LogError($"Fisobs Critob registration failed: {ex}");
        }
#endif
    }

    private void OnEnable()
    {
        On.RainWorld.OnModsInit += RainWorld_OnModsInit;
        On.RainWorld.OnModsDisabled += RainWorld_OnModsDisabled;
    }

    private void OnDisable()
    {
        On.RainWorld.OnModsInit -= RainWorld_OnModsInit;
        On.RainWorld.OnModsDisabled -= RainWorld_OnModsDisabled;

        if (_isInit)
        {
            // LIFO cleanup
            VariantGraphics.DisableHooks();
            VariantHooks.DisableHooks();
            VariantAudio.UnregisterEnums();
#if HAS_FISOBS
            VariantCritob.UnregisterEnums();
#endif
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
            VariantGraphics.EnsureAtlasLoaded(Logger);
            VariantHooks.EnableHooks(Logger);
            VariantGraphics.EnableHooks();
            Logger.LogInfo($"{MOD_NAME} v{MOD_VERSION} initialized.");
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
                VariantAudio.UnregisterEnums();
#if HAS_FISOBS
                VariantCritob.UnregisterEnums();
#endif
                break;
            }
        }
    }
}
