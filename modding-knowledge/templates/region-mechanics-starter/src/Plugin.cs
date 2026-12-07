using System;
using System.Security;
using System.Security.Permissions;
using BepInEx;
using BepInEx.Logging;

#pragma warning disable CS0618
[module: UnverifiableCode]
[assembly: SecurityPermission(SecurityAction.RequestMinimum, SkipVerification = true)]
#pragma warning restore CS0618

namespace RegionMechanicsMod;

[BepInPlugin(MOD_ID, MOD_NAME, MOD_VERSION)]
public sealed class Plugin : BaseUnityPlugin
{
    public const string MOD_ID = "author.region_mechanics_starter";
    public const string MOD_NAME = "Region Mechanics Starter";
    public const string MOD_VERSION = "1.0.0";
    public const string RegionAcronym = "XX";

    internal static new ManualLogSource Logger { get; private set; } = null!;

    private bool _isInit;

    private void Awake()
    {
        Logger = base.Logger;
        // SoundID ExtEnums must be registered before SoundLoader parses sounds.txt
        RegionEnums.RegisterSoundEnums();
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
            BouncePadObject.DisableHooks();
            RegionRoomScripts.DisableHooks();
            RegionEnums.UnregisterAll();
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
            RegionEnums.RegisterAll();
            BouncePadObject.EnableHooks();
            RegionRoomScripts.EnableHooks();
            Logger.LogInfo($"{MOD_NAME} v{MOD_VERSION} initialized for region '{RegionAcronym}'.");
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
                RegionEnums.UnregisterAll();
                break;
            }
        }
    }
}
