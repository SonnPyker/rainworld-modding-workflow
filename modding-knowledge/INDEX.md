# Rain World Modding Knowledge Hub (`v1.11.8` / Watcher)

Master navigation hub for Rain World modding in this workspace (Vietnamese + exact English technical syntax). Designed for **progressive disclosure**: read only the specific guide, hook table row, or template your task requires.

---

## 1. 6-Layer Workflow-First Knowledge & Tooling Architecture

```mermaid
flowchart TD
    L1["Layer 1: Workspace Root Pointer<br/>AGENTS.md (&lt;= 60 lines, always loaded)"] --> L2["Layer 2: Workspace Guardrails<br/>.agents/rules/rainworld-modding-guardrails.md"]
    L1 --> L3["Layer 3: Orchestrator &amp; Domain Skills + Local MCP Plugin<br/>.agents/skills/rainworld-mod-workflow + 4 domain skills + .agents/plugins/rained/"]
    L3 --> L4["Layer 4: End-to-End Playbook, Hub &amp; Hook Grep<br/>WORKFLOW.md + INDEX.md + HOOK-INDEX.md"]
    L4 --> L5["Layer 5: Headless 33-Tool Rained Engine/MCP + Modular Studio Apps<br/>rained-mcp/ (CLI/MCP/Bridge/Package) + apps/arena-studio/ (Standalone Arena Studio)"]
    L4 --> L6A["Layer 6a: Tutorials (Videos 01–11)<br/>modding-knowledge/tutorials/"]
    L4 --> L6B["Layer 6b: Wiki &amp; Community Guides<br/>modding-knowledge/wiki-and-community/"]
    L4 --> L6C["Layer 6c: REA Game Internals (v1.11.8)<br/>modding-knowledge/game-internals/"]
    L4 --> L6D["Layer 6d: Level-Design Taste &amp; Mod Case Studies<br/>level-design-taste/ + mod-case-studies/"]
    L4 --> L6E["Layer 6e: Starter &amp; Rained Design Templates<br/>modding-knowledge/templates/"]
```

---

## 2. Environment Snapshot (Verified on This Machine)

Static reference verified read-only against the local installation (`d:\Game\Rain-World-AnkerGames\`):

| Component | Verified Version / Value | Location / Notes |
| :--- | :--- | :--- |
| **Rain World** | `v1.11.8` (`gameVersion = 2`), Unity `v2020.3.45.6687953` (Win64 MonoBleedingEdge, CLR `v4.0.30319`, build target `net48`) | `Rain World\` *(READ-ONLY core files)* |
| **BepInEx Stack** | `BepInEx 5.4.17.0` + `BepInEx.Preloader`, `BepInEx.MonoMod.Loader`, `BepInEx.MultiFolderLoader 1.3.1.0`, `Dragons.PublicDragon 1.0.0.0` | `Rain World\BepInEx\core\` & `patchers\` |
| **Publicized & Hook DLLs** | `PUBLIC-Assembly-CSharp.dll` (`BepInEx\utils\`), `HOOKS-Assembly-CSharp.dll` (`BepInEx\plugins\`) | PublicDragon auto-injects `IgnoresAccessChecksTo` + `SkipVerification`; HookGen skips C# property getters/setters (use manual `MonoMod.RuntimeDetour.Hook`) |
| **Bundled DLCs / Mods** | `watcher` (`1.5`, `priorities: ["moreslugcats"]`), `moreslugcats` (`1.11.0`), `rwremix` (`1.9.15b`), `jollycoop`, `expedition`, `devtools` | `Rain World\RainWorld_Data\StreamingAssets\mods\` |
| **Rained Level Editor** | `v2.5.1` (`Rained.Console.exe` official Drizzle renderer; `rained\` source tree clean) | `rained_v2.5.1_win-x64\` *(READ-ONLY binaries)* |
| **Rained Engine, CLI & MCP** | `rained-mcp` (Node.js ESM, zero npm deps, **33 MCP tools**, headless level/region/workflow engine, `rained-workbench` launcher with Arena fallback, optional Live Lua GUI bridge) | `rained-mcp\` + workspace-local plugin [`.agents/plugins/rained/`](../.agents/plugins/rained/plugin.json) |
| **Modular Studio Apps** | Standalone per-mod-category web apps under `apps/` — starting with **Rain World Arena Studio** (React 19 + TS + Vite + Express over `rained-mcp/src/`, zero region bloat) | [`apps/arena-studio/`](../apps/arena-studio/MANUAL.md) · [`apps/README.md`](../apps/README.md) |
| **Key Watcher `v1.11.8` Facts** | `SlugcatStats.Timeline` split from `Name` (`Watcher` omitted from `SlugcatTimelineOrder()`); `REPLACEROOM` native in `WorldLoader.LoadConditionalLinks()`; `CONDITIONAL LINKS` numeric `DisconnectTarget` is 1-based counting only `DISCONNECTED` slots; `RoomCamera` has **15 `SpriteLayers`** (`"Sand"` #6, `"WarpPoint"` #12); `RainWorldGame.Win(bool malnourished, bool fromWarpPoint)`; `RegionGate.MeetRequirement` returns `false` when `maxRippleLevel >= 1f`; `InputPackage.spec` | Details in [`05-hook-points-and-watcher-api.md`](./game-internals/05-hook-points-and-watcher-api.md) |

---

## 3. Task-Based Routing Matrix ("I want to build X...")

| I want to... | Read First | Use Template | Use Tool / Skill |
| :--- | :--- | :--- | :--- |
| **Run the end-to-end Interactive Modding Workflow** (Spec → Mockup Gate → Build → Co-Edit → Deploy & UAT) | [`WORKFLOW.md`](./WORKFLOW.md) | `.workflow/` auto-created by `rained_workflow_state` | Skill `rainworld-mod-workflow`, `rained_workflow_state`, `rained_workbench_start`, `rained_mod_package`, `rained_log_inspect` |
| **Create a new custom Region** (acronym, world files, map, properties) | [`WORKFLOW.md`](./WORKFLOW.md) (Track 2), [`tutorials/01-07`](./tutorials/01-07-regions-rooms-gates-shelters.md) (Video 01), [`wiki/02`](./wiki-and-community/02-regions-world-and-tools.md) | [`templates/region-starter/`](./templates/region-starter/modinfo.json) | Skills `rainworld-mod-workflow` + `rainworld-region-modding`, `rained_room_mockup --world`, `rained-cli region` |
| **Design, mockup, playtest, sculpt, co-edit, lint, render & preview Rooms / Arenas** | [`tools/rained-mcp-cli-guide.md`](./tools/rained-mcp-cli-guide.md), [`apps/arena-studio/MANUAL.md`](../apps/arena-studio/MANUAL.md), [`level-design-taste/03`](./level-design-taste/03-environmental-dressing-and-biome-kits.md), [`tutorials/01-07`](./tutorials/01-07-regions-rooms-gates-shelters.md) (Video 02) | [`templates/rained-design-templates/`](./templates/rained-design-templates/README.md) | Skills `rainworld-mod-workflow` + `rained-level-design` + `rained-aesthetic-taste`, `apps/arena-studio/`, `rained-mcp` (**33 tools**) |
| **Achieve high-craft Rain World aesthetics (Arenas & Full Regions)** | [`level-design-taste/03`](./level-design-taste/03-environmental-dressing-and-biome-kits.md), [`01`](./level-design-taste/01-biome-study-rain-garden-and-metastasis.md), [`02`](./level-design-taste/02-biome-study-raincord-100k-gallery.md) | [`templates/rained-design-templates/`](./templates/rained-design-templates/README.md) (7 blueprints + 6 presets + 3 topologies) | Skill `rained-aesthetic-taste`, `rained_room_mockup`, `rained_room_playtest`, `rained_room_sculpt`, `rained_room_edit_lightmap`, `rained_room_preview`, `rained_workbench_start` |
| **Add/edit rooms inside a Vanilla Region** | [`tutorials/01-07`](./tutorials/01-07-regions-rooms-gates-shelters.md) (Videos 03–04), [`wiki/02`](./wiki-and-community/02-regions-world-and-tools.md) | [`templates/region-starter/modify/`](./templates/region-starter/modify/world/su/world_su.txt) | `rained_room_inspect`, `rained_region_world_edit` |
| **Add Karma Gates or Shelters** (and avoid shelter freeze bug!) | [`tutorials/01-07`](./tutorials/01-07-regions-rooms-gates-shelters.md) (Videos 05–07), [`game-internals/02`](./game-internals/02-world-region-room-internals.md) | [`templates/region-starter/modify/world/gates/`](./templates/region-starter/modify/world/gates/locks.txt) | `rained_region_file`, `rained_room_lint` |
| **Tune Room Settings (DevTools), Custom Tiles, Conditional Links, Custom Pearls** | [`tutorials/08-11`](./tutorials/08-11-devtools-tiles-links-pearls.md), [`game-internals/04`](./game-internals/04-creature-ai-and-object-internals.md) (§6) | [`templates/region-starter/world/xx/`](./templates/region-starter/world/xx/world_xx.txt) | In-game DevTools (`O` + `H`), `rained_region_world_edit` |
| **Write a BepInEx C# Plugin** (`On.*`, manual `Hook`, `IL.*`, Remix UI) | [`wiki/01`](./wiki-and-community/01-setup-bepinex-hooks-il.md), [`game-internals/01`](./game-internals/01-game-loop-and-mod-pipeline.md), [`HOOK-INDEX.md`](./HOOK-INDEX.md) | [`templates/bepinex-plugin/`](./templates/bepinex-plugin/MyRainWorldMod.csproj) | Skill `rainworld-code-modding`, `dotnet build` |
| **Build a Custom Slugcat & Campaign** (SlugBase JSON/C#, DMS, Timelines, Dreams) | [`wiki/03`](./wiki-and-community/03-custom-slugcats-and-campaigns.md), [`game-internals/03`](./game-internals/03-player-and-slugcat-internals.md) | [`templates/slugbase-starter/`](./templates/slugbase-starter/mod/slugbase/my_slugcat.json) | Skill `rainworld-code-modding`, SlugBase hot-reload |
| **Build a Custom Creature, Variant, AI, or Carryable Item** (CWT variant or Fisobs `Critob`/`Fisob`) | [`wiki/04`](./wiki-and-community/04-custom-creatures-and-objects.md), [`mod-case-studies/03-fisobs`](./mod-case-studies/03-fisobs-library-reference.md), [`mod-case-studies/02`](./mod-case-studies/02-kiwis-creatures-code-patterns.md), [`game-internals/04`](./game-internals/04-creature-ai-and-object-internals.md) | [`templates/creature-variant-cwt-starter/`](./templates/creature-variant-cwt-starter/MyCreatureVariantMod.csproj), [`templates/fisobs-creature-starter/`](./templates/fisobs-creature-starter/MyFisobsMod.csproj) | Skill `rainworld-code-modding` |
| **Build a Custom DevTools PlacedObject, RoomSpecificScript, or Region Mechanic** (zero-POM or POM/EffExt) | [`mod-case-studies/01`](./mod-case-studies/01-region-mods-code-patterns.md), [`wiki/04`](./wiki-and-community/04-custom-creatures-and-objects.md) (§7), [`game-internals/02`](./game-internals/02-world-region-room-internals.md) (§5) | [`templates/region-mechanics-starter/`](./templates/region-mechanics-starter/RegionMechanicsMod.csproj), [`templates/pom-object-starter/`](./templates/pom-object-starter/MyPomMod.csproj) | Skill `rainworld-code-modding` |
| **Implement Custom Shaders/AssetBundles, Futile, SaveData, CWT, Audio, Watcher/Co-op Compat** | [`wiki/05`](./wiki-and-community/05-deep-modding-architecture.md), [`mod-case-studies/01`](./mod-case-studies/01-region-mods-code-patterns.md) (§4), [`game-internals/05`](./game-internals/05-hook-points-and-watcher-api.md), [`HOOK-INDEX.md`](./HOOK-INDEX.md) | [`templates/custom-shader-assetbundle-starter/`](./templates/custom-shader-assetbundle-starter/CustomShaderMod.csproj), [`templates/bepinex-plugin/`](./templates/bepinex-plugin/src/Plugin.cs) | Skill `rainworld-code-modding` |

---

## 4. Complete Knowledge Base Directory Map

### A. Workflow, Quick Lookup & Templates
- [`WORKFLOW.md`](./WORKFLOW.md) — End-to-end 6-stage interactive human-in-the-loop modding playbook (Mermaid flowchart, 5 mod-track walkthroughs, Web Workbench vs Live Rained GUI co-edit & Snapshot/Diff anti-overwrite protocol, in-game UAT & log triage).
- [`HOOK-INDEX.md`](./HOOK-INDEX.md) — Flat, grep-searchable master lookup table of verified `v1.11.8` classes, methods, `ExtEnum`s, Watcher APIs, gotchas, and vanilla spelling quirks.
- [`templates/README.md`](./templates/README.md) — Copy-ready starter templates: [`modinfo.json`](./templates/modinfo.json), [`bepinex-plugin/`](./templates/bepinex-plugin/MyRainWorldMod.csproj), [`custom-shader-assetbundle-starter/`](./templates/custom-shader-assetbundle-starter/CustomShaderMod.csproj), [`region-mechanics-starter/`](./templates/region-mechanics-starter/RegionMechanicsMod.csproj), [`creature-variant-cwt-starter/`](./templates/creature-variant-cwt-starter/MyCreatureVariantMod.csproj), [`region-starter/`](./templates/region-starter/modinfo.json), [`rained-design-templates/`](./templates/rained-design-templates/README.md), [`slugbase-starter/`](./templates/slugbase-starter/mod/slugbase/my_slugcat.json), [`fisobs-creature-starter/`](./templates/fisobs-creature-starter/MyFisobsMod.csproj), [`pom-object-starter/`](./templates/pom-object-starter/MyPomMod.csproj).

### B. Video Tutorials Extracted & Verified (`tutorials/`)
- [`01-07-regions-rooms-gates-shelters.md`](./tutorials/01-07-regions-rooms-gates-shelters.md) — Region setup, adding/editing custom & vanilla rooms, Karma Gates, Shelters & shelter spawn-scan freeze bug.
- [`08-11-devtools-tiles-links-pearls.md`](./tutorials/08-11-devtools-tiles-links-pearls.md) — DevTools 7-page workflow, custom level-editor tiles (`Init.txt` + RGB layers), `CONDITIONAL LINKS`, and custom DataPearls/conversations.

### C. Wiki & Community Modding Guides (`wiki-and-community/`)
- [`01-setup-bepinex-hooks-il.md`](./wiki-and-community/01-setup-bepinex-hooks-il.md) — `modinfo.json`, `modify/`/`merge`/`newest/`, `.csproj`, `On.*`/manual `Hook`/`IL.*`, Remix `OptionInterface`, Watcher 1.10+ breaking changes.
- [`02-regions-world-and-tools.md`](./wiki-and-community/02-regions-world-and-tools.md) — Complete region architecture, `world_XX.txt`, `properties.txt`, gates/locks, RegionKit, CRS, Rained/FloodForge/Warp ecosystem.
- [`03-custom-slugcats-and-campaigns.md`](./wiki-and-community/03-custom-slugcats-and-campaigns.md) — SlugBase 2+ JSON & C# features, DMS vs `PlayerGraphics`, `SlugcatStats.Timeline`, story menus/dreams/slideshows.
- [`04-custom-creatures-and-objects.md`](./wiki-and-community/04-custom-creatures-and-objects.md) — Fisobs v5.1 (`Critob`, `Fisob`, `CreatureFormula`), `CreatureTemplate` hierarchy, AI, custom items/weapons, POM v3.2 & EffExt.
- [`05-deep-modding-architecture.md`](./wiki-and-community/05-deep-modding-architecture.md) — Futile/`FAtlas`/`TriangleMesh`/custom shaders, 40 TPS & `timeStacker`, SaveData, `ConditionalWeakTable`, procedural audio, Jolly/Meadow/Watcher pitfalls.

### D. REA Binary-Verified Game Internals (`game-internals/`)
- [`01-game-loop-and-mod-pipeline.md`](./game-internals/01-game-loop-and-mod-pipeline.md) — Doorstop → BepInEx → `RainWorld`, `ProcessManager`/`MainLoopProcess`, `ModManager` & `AssetManager` resolution pipeline.
- [`02-world-region-room-internals.md`](./game-internals/02-world-region-room-internals.md) — `Region`, `OverWorld`, `WorldLoader` (`ConditionalLinks`/`Timeline`), `AbstractRoom`, `RoomRealizer`/`RoomPreparer`, `RoomSettings`, `RoomCamera`, `RegionGate`, `ShelterDoor`.
- [`03-player-and-slugcat-internals.md`](./game-internals/03-player-and-slugcat-internals.md) — `SlugcatStats` / `Timeline`, `Player` pipelines, `PlayerGraphics`, `StoryGameSession`, `SaveState`, `DeathPersistentSaveData`, `MiscWorldSaveData`.
- [`04-creature-ai-and-object-internals.md`](./game-internals/04-creature-ai-and-object-internals.md) — `StaticWorld`, `CreatureTemplate`, `AbstractCreature`/`Creature`, `ArtificialIntelligence`/Trackers/`PathFinder`/`AImap`, `PhysicalObject`, `GraphicsModule`, `DataPearl`/`Conversation`.
- [`05-hook-points-and-watcher-api.md`](./game-internals/05-hook-points-and-watcher-api.md) — `Watcher` namespace & `WatcherEnums`, `ExtEnum` internals, curated `On.*` vs `IL.*` hook catalog, verified `v1.11.8` gotchas.

### E. Level-Design Taste & Shipped-Mod Case Studies (`level-design-taste/`, `mod-case-studies/`)
- [`01-biome-study-rain-garden-and-metastasis.md`](./level-design-taste/01-biome-study-rain-garden-and-metastasis.md) — Quantitative + 6-PNG visual taste study comparing Lush Organic (`Rain_Garden`) vs Bio-Industrial Horror (`Metastasis`): 8 HEX palettes, 6 `_settings.txt` recipes, anti-boxiness, 2-tier lighting, macro-region shelter & loop benchmarks.
- [`02-biome-study-raincord-100k-gallery.md`](./level-design-taste/02-biome-study-raincord-100k-gallery.md) — 958-PNG & 333-room empirical study of `Raincord_100k_Gallery_Region`: `67:19:14` L1/L2/L3 depth, `74:26` Chiaroscuro, 6 room archetypes, 8 mood recipes, `FadePalette`/effect restraint sweet spots, and 12-point Amateur vs Master-Craft checklist.
- [`03-environmental-dressing-and-biome-kits.md`](./level-design-taste/03-environmental-dressing-and-biome-kits.md) — 6 verified Rained v2.5.1 Biome Kitbashing Sets (L1/L2/L3 materials, tiles, multi-depth props `0..29`, ropes, edge-aware effects, lightmaps), 35-vanilla-Arena diorama mastery laws, full-region Palette Arc & cross-room coherence guide, and the mandatory 3-pass Render → Preview → Visual Critique loop.
- [`01-region-mods-code-patterns.md`](./mod-case-studies/01-region-mods-code-patterns.md) — REA analysis of `Metastasis.dll`, `RainGarden.dll`, and `Raincord100k.dll`: `newest/plugins/`, 4 `PlacedObject` patterns (POM vs zero-POM), AssetBundle shaders + Watcher pragmas, `RoomSpecificScript`, 12 real shipped pitfalls.
- [`02-kiwis-creatures-code-patterns.md`](./mod-case-studies/02-kiwis-creatures-code-patterns.md) — REA analysis of `Kiwi's Whoa Horsey Creatures.dll` (17 Critobs, 150 hooks, 34 CWTs): 3-tier creature architecture, manual `MonoMod.RuntimeDetour.Hook` rules, `IL.RoomPreparer.UpdateThread` pathing guard, single-PNG `LoadImage` graphics, Watcher Ripple checks & zero-conflict spawning.
- [`03-fisobs-library-reference.md`](./mod-case-studies/03-fisobs-library-reference.md) — Source-verified reference for [`Dual-Iron/fisobs`](https://github.com/Dual-Iron/fisobs) (`v5.1.1`/`5.1.0`, CC0-1.0): 4-subsystem architecture (`Core`, `Items`, `Creatures`, `Properties`, `Sandbox`), full table of all 46 internal hooks (avoid double-hooking), exact `Critob`/`Fisob`/`CreatureFormula`/`Relationships`/`EntitySaveData` APIs, official examples (`centipede-shields`, `mosquitoes`), and Watcher `<oB>`/`rippleLayer` quirks.

### F. Rained Headless Engine, 33-Tool MCP Server, Modular Studio Apps & Workspace Customizations
- [`apps/arena-studio/MANUAL.md`](../apps/arena-studio/MANUAL.md) & [`apps/README.md`](../apps/README.md) — Standalone Photoshop-grade **Rain World Arena Studio** web app (full multi-layer canvas, entrances/shortcuts/dens, tiles/props/ropes, effects matrix, lightmap, `_settings.txt`/`_arena.txt` editor, 60 FPS 126-palette LUT panorama preview, playtest & deploy) and modular per-category app architecture under `apps/`.
- [`tools/rained-mcp-cli-guide.md`](./tools/rained-mcp-cli-guide.md) — Complete guide to all **33 `rained-mcp` tools** (incl. `rained_room_mockup`, `rained_room_playtest`, `rained_room_snapshot`, `rained_room_diff`, `rained_workbench_start`, `rained_workflow_state`, `rained_mod_package`, `rained_log_inspect`, `rained_bridge_launch`), `rained-cli` commands, Arena Studio delegation/fallback, Drizzle rendering & Live Lua GUI bridge.
- [`rained-mcp/README.md`](../rained-mcp/README.md) — Headless engine library (`src/level/`, `src/catalog/`, `src/render/`, `src/region/`, `src/workflow/`), tests, CLI/MCP/Workbench entrypoints (`rained-cli.js`, `rained-mcp.js`, `rained-workbench.js`), and `lua-bridge/rained_mcp_bridge.lua`.
- Workspace Skills: [`rainworld-mod-workflow`](../.agents/skills/rainworld-mod-workflow/SKILL.md) *(Master Orchestrator)*, [`rainworld-region-modding`](../.agents/skills/rainworld-region-modding/SKILL.md), [`rainworld-code-modding`](../.agents/skills/rainworld-code-modding/SKILL.md), [`rained-level-design`](../.agents/skills/rained-level-design/SKILL.md), [`rained-aesthetic-taste`](../.agents/skills/rained-aesthetic-taste/SKILL.md).
- Workspace Guardrails & Local Plugin: [`rainworld-modding-guardrails.md`](../.agents/rules/rainworld-modding-guardrails.md), [`.agents/plugins/rained/`](../.agents/plugins/rained/plugin.json).
