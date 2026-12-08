---
name: rainworld-code-modding
description: >-
  Use this skill when writing or debugging Rain World C# BepInEx plugins, On.*/IL.* or
  manual MonoMod hooks, Remix OptionInterface menus, SlugBase custom slugcats, Fisobs
  custom creatures/items, POM placed objects/effects, Futile sprites/shaders, SaveData,
  or Watcher v1.11.8 API integrations.
---

# Rain World C# & Framework Modding Runbook (`v1.11.8` / Watcher)

## Knowledge Routing (Read Only What Your Task Needs)

| Topic | Wiki / Community Guide | REA Game Internals (`v1.11.8`) | Starter Template |
| :--- | :--- | :--- | :--- |
| BepInEx `.csproj`, `On.*`/`IL.*`/Manual `Hook`, `ExtEnum`, Remix UI, Watcher breaking changes | [`01-setup-bepinex-hooks-il.md`](../../../modding-knowledge/wiki-and-community/01-setup-bepinex-hooks-il.md) | [`01-game-loop-and-mod-pipeline.md`](../../../modding-knowledge/game-internals/01-game-loop-and-mod-pipeline.md) | [`templates/bepinex-plugin/`](../../../modding-knowledge/templates/bepinex-plugin/MyRainWorldMod.csproj) |
| Custom Slugcats, SlugBase JSON/C#, DMS, Timelines, Dreams & Menus | [`03-custom-slugcats-and-campaigns.md`](../../../modding-knowledge/wiki-and-community/03-custom-slugcats-and-campaigns.md) | [`03-player-and-slugcat-internals.md`](../../../modding-knowledge/game-internals/03-player-and-slugcat-internals.md) | [`templates/slugbase-starter/`](../../../modding-knowledge/templates/slugbase-starter/mod/slugbase/my_slugcat.json) |
| Custom Creatures, Variants (CWT), AI, Items (Fisobs v5.1) & POM v3.2 / EffExt | [`04-custom-creatures-and-objects.md`](../../../modding-knowledge/wiki-and-community/04-custom-creatures-and-objects.md), [`03-fisobs-library-reference.md`](../../../modding-knowledge/mod-case-studies/03-fisobs-library-reference.md), [`02-kiwis-creatures-code-patterns.md`](../../../modding-knowledge/mod-case-studies/02-kiwis-creatures-code-patterns.md) | [`04-creature-ai-and-object-internals.md`](../../../modding-knowledge/game-internals/04-creature-ai-and-object-internals.md) | [`creature-variant-cwt-starter/`](../../../modding-knowledge/templates/creature-variant-cwt-starter/MyCreatureVariantMod.csproj), [`fisobs-creature-starter/`](../../../modding-knowledge/templates/fisobs-creature-starter/MyFisobsMod.csproj), [`pom-object-starter/`](../../../modding-knowledge/templates/pom-object-starter/MyPomMod.csproj) |
| Custom Region Mechanics, Zero-POM `PlacedObject`, `RoomSpecificScript`, Shaders/AssetBundles, SaveData, CWT, Audio, Co-op/Watcher | [`05-deep-modding-architecture.md`](../../../modding-knowledge/wiki-and-community/05-deep-modding-architecture.md), [`01-region-mods-code-patterns.md`](../../../modding-knowledge/mod-case-studies/01-region-mods-code-patterns.md) | [`05-hook-points-and-watcher-api.md`](../../../modding-knowledge/game-internals/05-hook-points-and-watcher-api.md) | [`custom-shader-assetbundle-starter/`](../../../modding-knowledge/templates/custom-shader-assetbundle-starter/CustomShaderMod.csproj), [`region-mechanics-starter/`](../../../modding-knowledge/templates/region-mechanics-starter/RegionMechanicsMod.csproj) |
| **Interactive 6-Stage Workflow (Tracks 3–5)** | [`rainworld-mod-workflow/SKILL.md`](../rainworld-mod-workflow/SKILL.md) | [`WORKFLOW.md`](../../../modding-knowledge/WORKFLOW.md) *(Stage 1 Hook Contract Gate → Build → Stage 5 Package & Log UAT)* | — |
| **Fast Hook Lookup** | — | [`HOOK-INDEX.md`](../../../modding-knowledge/HOOK-INDEX.md) *(grep this FIRST!)* | — |

## Step-by-Step Code Modding Procedure

1. **Spec & Hook Contract Gate (Stages 0–1)**: Initialize `.workflow/` via `rained_workflow_state` (see [`rainworld-mod-workflow`](../rainworld-mod-workflow/SKILL.md)), grep [`HOOK-INDEX.md`](../../../modding-knowledge/HOOK-INDEX.md) for the target class/method before reading full `game-internals/` docs, and confirm the architecture/hook contract with the user before writing full implementation. Watch out for verified vanilla typos (`Singal`, `slatedForDeletetion`, `Consious`, `damageRestistances`, `impactTreshhold`, `ProcessManagerInitializsation`).
2. **Copy a Compile-Verified Template**: Pick a standalone `net48` template pre-wired to this machine's `PUBLIC-Assembly-CSharp.dll` & `HOOKS-Assembly-CSharp.dll` — [`bepinex-plugin/`](../../../modding-knowledge/templates/bepinex-plugin/MyRainWorldMod.csproj), [`custom-shader-assetbundle-starter/`](../../../modding-knowledge/templates/custom-shader-assetbundle-starter/CustomShaderMod.csproj), [`region-mechanics-starter/`](../../../modding-knowledge/templates/region-mechanics-starter/RegionMechanicsMod.csproj), or [`creature-variant-cwt-starter/`](../../../modding-knowledge/templates/creature-variant-cwt-starter/MyCreatureVariantMod.csproj) (dual-mode standalone + optional `#if HAS_FISOBS`).
3. **Apply Safe Hooking & Lifecycle Practices**:
   - Guard `On.RainWorld.OnModsInit` with `private bool _isInit;` and `try/catch` (`ModManager.WrapModInitHooks()` auto-disables throwing mods).
   - Register Remix UI via `MachineConnector.SetRegisteredOI(MOD_ID, options)` (config keys: letters/digits/`_` only).
   - Register custom `ExtEnum` values with `register: true` and clean them up via `.Unregister()` in `On.RainWorld.OnModsDisabled`.
   - Hook `StaticWorld.InitCustomTemplates` / `InitStaticWorldRelationships` (not just `OnModsInit`) because `CleanSlate()` resets `StaticWorld`.
   - For C# property getters/setters (skipped by HookGen), use `new MonoMod.RuntimeDetour.Hook(typeof(T).GetProperty("Prop").GetGetMethod(), ...)`.
   - For `IL.*` hooks, always use `ILCursor.TryGotoNext(...)` with a warning fallback — never unchecked `GotoNext`.
4. **Verify Watcher `v1.11.8` Compatibility**:
   - Prefer `SlugcatStats.Timeline` overloads over `[Obsolete]` `SlugcatStats.Name` overloads.
   - Match `RainWorldGame.Win(bool malnourished, bool fromWarpPoint)`.
   - Never assume fixed `PlayerGraphics` sprite counts or `RoomCamera` layer counts (`15` `SpriteLayers`: `"Sand"` #6, `"WarpPoint"` #12); respect `rippleLayer` / `rippleBothSides` and `IDAndRippleLayerString`.
5. **Build, Safe Deploy & UAT Log Inspection (Stage 5)**:
   - Compile with `dotnet build <Project>.csproj -c Release` (confirm 0 errors and output DLL copied to `mod/plugins/`), or run **`rained_mod_package`** (`buildCs: true`, `deploy: true`) to validate `modinfo.json` and safely mirror `mod/` into `Rain World\RainWorld_Data\StreamingAssets\mods\<your_mod_id>\`.
   - After user in-game testing (following `.workflow/uat.json`), run **`rained_log_inspect`** (reads `BepInEx\LogOutput.log`, `exceptionLog.txt`, `consoleLog.txt` read-only) to catch any runtime errors/warnings.
