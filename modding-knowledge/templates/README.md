# Rain World Modding Starter Templates

Ready-to-copy templates configured for this local Windows installation (`Rain World v1.11.8`, Watcher DLC `v1.5`, BepInEx `5.4.17.0`, Unity `2020.3.45`, PublicDragon + HookGen pre-installed).

## Templates Overview

| Template | Path | Purpose | Dependencies |
| :--- | :--- | :--- | :--- |
| **Mod Manifest** | [`modinfo.json`](./modinfo.json) | Standalone Watcher-compatible `modinfo.json` | None |
| **BepInEx C# Plugin** | [`bepinex-plugin/`](./bepinex-plugin/) | Ready `.csproj` (`net48`) + `On.*` & guarded `IL.*` hooks + Remix `OptionInterface` | BepInEx (built-in) |
| **Custom Shader AssetBundle** | [`custom-shader-assetbundle-starter/`](./custom-shader-assetbundle-starter/) | Standalone `net48` Unity 2020.3 AssetBundle shader loader (`Shader.PropertyToID`, `Shaders[key]=`, `"Basic"` fallback) + `RoomEffect` overlay + HLSL source | BepInEx (built-in) |
| **Region Mechanics** | [`region-mechanics-starter/`](./region-mechanics-starter/) | Standalone `net48` zero-POM `PlacedObject` + DevTools handle, `RoomSpecificScript` (`RoomSpecificScriptActive: ON`), region-scoped cosmetics & `SoundID` | BepInEx (built-in) |
| **Creature Variant (CWT)** | [`creature-variant-cwt-starter/`](./creature-variant-cwt-starter/) | Dual-mode `net48` vanilla-variant (`ConditionalWeakTable`, manual property `Hook`, `LoadImage` single-PNG sprites, Watcher Ripple guard + optional `#if HAS_FISOBS` `Critob`) | Built-in *(optional `fisobs`)* |
| **Custom Region Skeleton** | [`region-starter/`](./region-starter/) | Complete `world/xx/`, `modify/world/`, gate lock, room settings & map skeleton | None (Rained / `rained-cli`) |
| **Rained Design Templates** | [`rained-design-templates/`](./rained-design-templates/README.md) | **6 executable room blueprints** (`batch.json` + `_settings.txt`), **6 atmosphere presets**, and **3 validated macro-region topologies** | Rained v2.5.1 + `rained-mcp`/`rained-cli` |
| **SlugBase Slugcat** | [`slugbase-starter/`](./slugbase-starter/) | Hot-reloadable SlugBase JSON (`world_state`, `timeline_after`, `diet`, `custom_colors`) + optional C# `PlayerFeature`/`GameFeature` extension | `slime-cubed.slugbase` |
| **Fisobs Creature & Item** | [`fisobs-creature-starter/`](./fisobs-creature-starter/) | `Critob` (`CreatureFormula`, relationships, AI, `GraphicsModule`) + `Fisob` custom carryable item | `fisobs` (`io.github.dual.fisobs`) |
| **POM Placed Object** | [`pom-object-starter/`](./pom-object-starter/) | `ManagedData` (DevTools sliders/toggles/rect handle) + `UpdatableAndDeletable` + `Pom.RegisterManagedObject` | `pom` |

---

## `modinfo.json` Field Reference (Rain World v1.11.8 / Watcher)

- `id` *(required)*: Globally unique lowercase ID (`author.mod_name`). Must match `[BepInPlugin(MOD_ID, ...)]` if registering a Remix `OptionInterface`.
- `name` / `version` / `authors` / `description`: Shown in the in-game Remix menu (`<LINE>` inserts line breaks).
- `target_game_version`: Informational game version target (e.g., `"v1.11.8"`).
- `requirements` / `requirements_names`: Array of required mod IDs and their display names (e.g., `["slime-cubed.slugbase"]`, `["fisobs"]`, `["pom"]`).
- `priorities`: Mod IDs that should load **before** your mod (include `"moreslugcats"` and `"watcher"` when modifying vanilla/DLC regions or assets).
- `tags`: Remix / Workshop filter tags (`"Base"`, `"Downpour"`, `"Watcher"`, `"Regions"`, `"Custom Slugcat"`, `"Creatures"`, `"Items"`, `"Code"`).
- `checksum_override_version`: Set `false` for normal mods so Rain World detects asset/world edits; `true` only when overriding checksum version behavior.
- `hide_version`: Optional boolean to hide the version label in Remix UI.

---

## Quick Usage (Windows)

1. **Copy** the desired template folder to your own working mod directory (never edit templates in place, and never edit core files inside `Rain World/` or `rained/`).
2. **Rename** placeholders (`author.my_*`, `MyRainWorldMod`, region acronym `XX` / `xx`).
3. **Build C# templates**:
   ```powershell
   dotnet build MyRainWorldMod.csproj -c Release
   ```
   - Local Rain World DLLs are pre-wired to `d:\Game\Rain-World-AnkerGames\Rain World`:
     - `BepInEx\core\BepInEx.dll`, `Mono.Cecil.dll`, `MonoMod.RuntimeDetour.dll`, `MonoMod.Utils.dll`
     - `BepInEx\utils\PUBLIC-Assembly-CSharp.dll` (publicized by `Dragons.PublicDragon.dll`)
     - `BepInEx\plugins\HOOKS-Assembly-CSharp.dll` (HookGen `On.*` / `IL.*` hooks)
     - `RainWorld_Data\Managed\Assembly-CSharp-firstpass.dll` & `UnityEngine*.dll`
   - For SlugBase, Fisobs, or POM templates, place the dependency mod in `RainWorld_Data\StreamingAssets\mods\` or pass `-p:SlugBaseDll=...` / `-p:FisobsDll=...` / `-p:PomDll=...`.
4. **Deploy to Rain World**: Copy (or create a Windows directory junction via `mklink /J`) your `mod/` folder into:
   ```text
   d:\Game\Rain-World-AnkerGames\Rain World\RainWorld_Data\StreamingAssets\mods\<your_mod_id>\
   ```
   Then enable your mod in the in-game **Remix** menu.
