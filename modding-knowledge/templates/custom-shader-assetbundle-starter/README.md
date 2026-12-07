# Custom Shader AssetBundle Starter (`v1.11.8`)

Standalone `net48` starter template demonstrating how to load a Unity AssetBundle shader safely into `RainWorld.Shaders`, update uniforms via cached `Shader.PropertyToID`, and attach it to a custom DevTools `RoomEffect` overlay (with automatic fallback to `"Basic"` if the bundle has not been built yet).

Based on verified shipped patterns in [`01-region-mods-code-patterns.md`](../../mod-case-studies/01-region-mods-code-patterns.md) (`Rain_Garden` & `Raincord_100k_Gallery_Region`).

## Build (Standalone — Zero External Mod Dependencies)

```powershell
dotnet build CustomShaderMod.csproj -c Release
```

## Building the Unity 2020.3 AssetBundle

1. Open **Unity `2020.3.x`** (matching Rain World `v1.11.8` runtime Unity `2020.3.45`).
2. Copy `unity-shader-src/ExampleRegionOverlay.shader` into `Assets/Shaders/ExampleRegionOverlay.shader`.
3. Select the shader in Unity Inspector, assign AssetBundle name `custom_shaders` at the bottom of the Inspector.
4. Run a Unity Editor build script targeting **StandaloneWindows64**:
   ```csharp
   BuildPipeline.BuildAssetBundles("Assets/BuiltBundles", BuildAssetBundleOptions.None, BuildTarget.StandaloneWindows64);
   ```
5. Copy the resulting `custom_shaders` file (no extension) into `mod/assetbundles/custom_shaders`.

## Testing In-Game

1. Deploy/junction `mod/` to `Rain World\RainWorld_Data\StreamingAssets\mods\author.custom_shader_starter\`.
2. Enable in Remix, enter any room, open DevTools (`O` -> `H` to **Room Settings** -> **Lighting**), and add **`CustomShaderOverlay`**.

## Key `v1.11.8` & Multi-Instance Pitfalls

- Always register with indexer `rainWorld.Shaders[key] = fShader;` (never `Dictionary.Add`, which throws on reload).
- `Shader.SetGlobalFloat(...)` is shared globally: safe here because a `RoomEffect` has one active instance per room. For multi-instance placed objects, pass per-object parameters through `FSprite.color` (vertex color) instead.
- If your shader samples `_LevelTex` or custom palette textures in Watcher rooms, declare `#pragma multi_compile _ RIPPLE` and `#pragma multi_compile _ COMBINEDLEVEL` (see `01-region-mods-code-patterns.md` §4.2).
