using System;
using System.Security;
using System.Security.Permissions;
using BepInEx;
using BepInEx.Logging;

#pragma warning disable CS0618
[module: UnverifiableCode]
[assembly: SecurityPermission(SecurityAction.RequestMinimum, SkipVerification = true)]
#pragma warning restore CS0618

namespace CustomShaderMod;

[BepInPlugin(MOD_ID, MOD_NAME, MOD_VERSION)]
public sealed class Plugin : BaseUnityPlugin
{
    public const string MOD_ID = "author.custom_shader_starter";
    public const string MOD_NAME = "Custom Shader AssetBundle Starter";
    public const string MOD_VERSION = "1.0.0";

    internal static new ManualLogSource Logger { get; private set; } = null!;

    private bool _isInit;

    private void OnEnable()
    {
        Logger = base.Logger;
        On.RainWorld.OnModsInit += RainWorld_OnModsInit;
        On.RainWorld.OnModsDisabled += RainWorld_OnModsDisabled;
    }

    private void OnDisable()
    {
        On.RainWorld.OnModsInit -= RainWorld_OnModsInit;
        On.RainWorld.OnModsDisabled -= RainWorld_OnModsDisabled;

        if (_isInit)
        {
            ShaderOverlayEffect.DisableHooks();
            ShaderOverlayEffect.UnregisterEnums();
            ShaderRegistry.Unload();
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
            ShaderRegistry.LoadBundle(self, Logger);
            ShaderOverlayEffect.RegisterEnums();
            ShaderOverlayEffect.EnableHooks();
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
                ShaderOverlayEffect.UnregisterEnums();
                ShaderRegistry.Unload();
                break;
            }
        }
    }
}
