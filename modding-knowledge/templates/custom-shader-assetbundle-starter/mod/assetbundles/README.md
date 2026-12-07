# `mod/assetbundles/`

Place your compiled Unity 2020.3 AssetBundle file here named `custom_shaders` (no extension, matching `ShaderRegistry.BundleRelativePath`).

If the bundle file is not present yet, `ShaderRegistry.LoadBundle` logs a warning and safely falls back to `RainWorld.Shaders["Basic"]` without throwing.
