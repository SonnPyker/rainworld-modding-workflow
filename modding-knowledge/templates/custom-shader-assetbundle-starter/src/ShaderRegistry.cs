using System.IO;
using BepInEx.Logging;
using UnityEngine;

namespace CustomShaderMod;

/// <summary>
/// Null-safe Unity AssetBundle shader loader with cached Shader.PropertyToID handles,
/// indexer registration into RainWorld.Shaders, and graceful Basic shader fallback.
/// </summary>
public static class ShaderRegistry
{
    public const string BundleRelativePath = "assetbundles/custom_shaders";
    public const string ShaderAssetPath = "Assets/Shaders/ExampleRegionOverlay.shader";
    public const string ShaderKey = "CustomShaderMod.RegionOverlay";

    public static readonly int TintStrengthId = Shader.PropertyToID("_CustomTintStrength");
    public static readonly int WaveSpeedId = Shader.PropertyToID("_CustomWaveSpeed");

    private static AssetBundle? _loadedBundle;

    public static FShader? OverlayShader { get; private set; }

    public static void LoadBundle(RainWorld rainWorld, ManualLogSource logger)
    {
        FShader basicFallback = rainWorld.Shaders["Basic"];
        string resolvedPath = AssetManager.ResolveFilePath(BundleRelativePath);

        if (string.IsNullOrEmpty(resolvedPath) || !File.Exists(resolvedPath))
        {
            logger.LogWarning(
                $"Shader AssetBundle not found at '{BundleRelativePath}'; falling back to 'Basic' shader.");
            OverlayShader = basicFallback;
            return;
        }

        _loadedBundle ??= AssetBundle.LoadFromFile(resolvedPath);
        if (_loadedBundle == null)
        {
            logger.LogWarning(
                $"AssetBundle.LoadFromFile returned null for '{resolvedPath}'; falling back to 'Basic' shader.");
            OverlayShader = basicFallback;
            return;
        }

        Shader? unityShader = _loadedBundle.LoadAsset<Shader>(ShaderAssetPath)
                              ?? _loadedBundle.LoadAsset<Shader>("ExampleRegionOverlay");

        if (unityShader == null)
        {
            logger.LogWarning(
                $"Shader '{ShaderAssetPath}' not found inside bundle; falling back to 'Basic' shader.");
            OverlayShader = basicFallback;
            return;
        }

        FShader fShader = FShader.CreateShader(ShaderKey, unityShader);
        // Use indexer (never Dictionary.Add) so reloads never throw ArgumentException
        rainWorld.Shaders[ShaderKey] = fShader;
        OverlayShader = fShader;

        logger.LogInfo($"Registered custom FShader '{ShaderKey}' from '{resolvedPath}'.");
    }

    public static void Unload()
    {
        if (_loadedBundle != null)
        {
            _loadedBundle.Unload(unloadAllLoadedObjects: false);
            _loadedBundle = null;
        }
    }
}
