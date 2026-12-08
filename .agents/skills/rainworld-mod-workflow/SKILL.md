---
name: rainworld-mod-workflow
description: >-
  Master human-in-the-loop orchestrator skill for ANY non-trivial Rain World (v1.11.8 / Watcher)
  mod creation or iteration request (Arenas, Regions, Creatures, Slugcats, BepInEx Code/Shaders/POM).
  Load this skill FIRST to run the 6-stage Spec -> Fast Mockup & Playtest Gate -> Craft Build ->
  Render & Self-Critique -> Interactive Co-Edit (Web Workbench / Live Rained GUI / Snapshot+Diff) ->
  Safe Deploy & UAT Log Inspection workflow.
---

# Rain World Interactive Modding Workflow (Master Orchestrator)

Load this skill **first** for any end-to-end Rain World mod build or major iteration. Full playbooks, Mermaid diagrams, and per-track walkthroughs live in [`modding-knowledge/WORKFLOW.md`](../../../modding-knowledge/WORKFLOW.md).

## Track-to-Skill Routing Matrix

Always pair this orchestrator with the domain skill(s) for the chosen `modType`:

| Mod Track (`modType`) | Companion Skill(s) to Load | Primary Starter Template |
| :--- | :--- | :--- |
| **`arena`** (Arena Diorama) | [`rained-aesthetic-taste`](../rained-aesthetic-taste/SKILL.md) + [`rained-level-design`](../rained-level-design/SKILL.md) | [`templates/rained-design-templates/`](../../../modding-knowledge/templates/rained-design-templates/README.md) (`07-diorama-arena-showcase`) |
| **`region`** (Custom / Modified Region) | [`rainworld-region-modding`](../rainworld-region-modding/SKILL.md) + [`rained-level-design`](../rained-level-design/SKILL.md) + [`rained-aesthetic-taste`](../rained-aesthetic-taste/SKILL.md) | [`templates/region-starter/`](../../../modding-knowledge/templates/region-starter/modinfo.json) + `rained-design-templates/` |
| **`creature`** (Variant CWT or Fisobs Critob/Fisob) | [`rainworld-code-modding`](../rainworld-code-modding/SKILL.md) | [`creature-variant-cwt-starter/`](../../../modding-knowledge/templates/creature-variant-cwt-starter/MyCreatureVariantMod.csproj) or [`fisobs-creature-starter/`](../../../modding-knowledge/templates/fisobs-creature-starter/MyFisobsMod.csproj) |
| **`slugcat`** (Custom Slugcat / Campaign) | [`rainworld-code-modding`](../rainworld-code-modding/SKILL.md) | [`templates/slugbase-starter/`](../../../modding-knowledge/templates/slugbase-starter/mod/slugbase/my_slugcat.json) |
| **`code_plugin`** (BepInEx / Shader / Region Mechanic / POM) | [`rainworld-code-modding`](../rainworld-code-modding/SKILL.md) | [`bepinex-plugin/`](../../../modding-knowledge/templates/bepinex-plugin/MyRainWorldMod.csproj), [`custom-shader-assetbundle-starter/`](../../../modding-knowledge/templates/custom-shader-assetbundle-starter/CustomShaderMod.csproj), [`region-mechanics-starter/`](../../../modding-knowledge/templates/region-mechanics-starter/RegionMechanicsMod.csproj), [`pom-object-starter/`](../../../modding-knowledge/templates/pom-object-starter/MyPomMod.csproj) |

---

## The 6-Stage Human-in-the-Loop Pipeline

### Stage 0 — Spec & Vibe Lock (`0_spec`)
1. Confirm **Mod Track** (`arena` / `region` / `creature` / `slugcat` / `code_plugin`), **Mod ID** (`author.mod_name`), target **biome / palette / mood**, gameplay pillars, and Watcher `v1.11.8` scope.
2. Initialize `<project>/.workflow/` (`state.json`, `spec.json`, `feedback.json`, `uat.json`) via **`rained_workflow_state`** (`action: "init"`).
3. For code tracks, grep [`HOOK-INDEX.md`](../../../modding-knowledge/HOOK-INDEX.md) up front to confirm exact `v1.11.8` hooks and avoid `[Obsolete]` APIs.

### Stage 1 — Fast Mockup & Playtest Gate (`1_mockup`)
- **Level / Region tracks (`arena`, `region`)**:
  1. Build a fast sculpted silhouette blockout (L1 traversal, slopes, poles, shortcuts, water, rough L2/L3 framing — skip slow micro-props for now).
  2. Run **`rained_room_playtest`** (target Playability Score `>= 80`, **0 `SOFTLOCK_PIT`** and **0 `UNREACHABLE_ENTRANCE`**) and **`rained_room_mockup`** (instant `<150ms` 2D PNG with target palette swatch bar + playtest overlay; add `--world` for Region topology SVG).
  3. Optionally launch **`rained_workbench_start`** so the user can inspect the interactive blockout immediately.
- **Code / Creature / Slugcat tracks (`creature`, `slugcat`, `code_plugin`)**:
  1. Draft the concise architecture & hook/API contract (classes, `ExtEnum` names, `On.*`/manual `Hook`/`IL.*` points, SpriteLayer/Timeline plan, `modinfo.json` dependencies & `priorities`).
- **MANDATORY USER APPROVAL GATE #1**: Show the mockup PNG/SVG (or code contract) and **STOP for explicit user approval** before committing to heavy dressing or full implementation. Record approval via `rained_workflow_state` (`stage: "2_build"`, `gateApproved: true`).

### Stage 2 — Craft Build & Dressing (`2_build`)
- **Level / Region tracks**:
  1. Apply a verified Biome Kit (`rained-aesthetic-taste`), 3-layer depth (`L1:L2:L3` distinct materials), Chiaroscuro lightmap (`rained_room_edit_lightmap` — never leave 100% white!), multi-depth props (`0..29`), catenary ropes, and edge-hugging effects (`rained_room_sculpt`).
  2. Run **`rained_room_lint`** (**0 errors**), **`rained_room_playtest`** (re-verify traversal after dressing), and **`rained_region_validate`** (100% exit-count parity with `world_XX.txt`).
- **Code / Creature / Slugcat tracks**:
  1. Copy from the matching compile-verified starter template and enforce all Watcher `v1.11.8` guardrails (`SlugcatStats.Timeline`, 2-arg `RainWorldGame.Win(bool, bool)`, 15 `SpriteLayers`, manual `MonoMod.RuntimeDetour.Hook` for properties, guarded `TryGotoNext`, `ExtEnum(..., register: true)` + `.Unregister()`, `RoomSpecificScriptActive: ON`).
  2. Build cleanly via `dotnet build <Project>.csproj -c Release` (prefer `/warnaserror` on new code, confirm DLL lands in `mod/plugins/`).

### Stage 3 — Render, Palette Audition & Self-Critique (`3_preview`)
- **Level / Region tracks**:
  1. Run **`rained_room_render`** (official Drizzle via `Rained.Console.exe --render`).
  2. Run **`rained_room_preview`** with the target Rain World `palette` (+ optional `fadePalette`, `effectColorA/B`).
  3. Inspect both **`tasteMetrics`** (`Sky%`, `L1:L2:L3`, `Sunlit%`, `C0:C1:C2`, `Vertical Thirds`) AND the generated true-color PNG via `read_file`. Fix boxy silhouettes, flat lighting, or readability flaws BEFORE showing the user.
  4. Save a clean pre-coedit baseline with **`rained_room_snapshot`** (label `"pre_coedit"`).
- **Code tracks**: Verify Remix config keys, asset paths (`AssetManager.ResolveFilePath`), and zero-throw init path before handing off.

### Stage 4 — Interactive Co-Edit Loop (`4_coedit`)
Offer the user three seamless co-editing modes (they can mix them freely):
- **(A) Local Web Workbench (`rained_workbench_start`)**: Opens `http://127.0.0.1:<port>` — HTML5 Canvas direct editing (L1/L2/L3, slopes, poles, lightmap sun/shadow brush), numbered spatial **Feedback Pins**, **60 FPS Live Rain World Palette Switcher** + Before/After comparison slider, Region Graph viewer, and UAT checklist.
- **(B) Live Rained GUI (`rained_bridge_launch` + `rained_bridge_send`)**: Launch/control `Rained.exe` directly with undoable (`Ctrl+Z`) commands (`reload_level`, `focus_cell`, `get_level_summary`, `add_effect`, `paint_effect_rect`, `remove_effect`, `add_prop`, `remove_prop`, `batch`) plus in-Rained commands (`Save & Notify Agent`, `Drop Review Pin at View Center`, `Reload Active Room From Disk`).
- **(C) Chat Feedback**: User describes tweaks or pastes Workbench's `Copy AI Feedback Summary`.

> **MANDATORY ANTI-OVERWRITE RULE (NEVER SKIP!)**
> Whenever the user edits a room in Web Workbench or `Rained.exe`, BEFORE the AI writes ANY follow-up edit:
> 1. Run **`rained_room_snapshot`** (`label: "user_edit"`) to preserve the user's version.
> 2. Run **`rained_room_diff`** (baseline snapshot -> current file) to see exact user-modified bounding boxes (geometry, tiles, props, effects, cameras, env, lightmap).
> 3. Read open Feedback Pins via **`rained_workflow_state`** (use `import_bridge` first if the user dropped pins inside `Rained.exe`).
> 4. Apply ONLY targeted edits that **preserve every user hand-edit**, mark addressed pins `resolved` (with `resolutionNote`), then re-run `rained_room_playtest` + `rained_room_lint` + `rained_room_render` + `rained_room_preview` (and send `reload_level` if Live Rained GUI is open).

### Stage 5 — Package, Safe Deploy & User Acceptance Testing (`5_uat_deploy`)
1. Run **`rained_mod_package`** (`deploy: true` once user approves deployment) to validate `modinfo.json`, check region/arena parity, auto-generate `426x240` thumbnails for Arenas, optionally run `dotnet build`, and mirror `mod/` **strictly inside** `Rain World\RainWorld_Data\StreamingAssets\mods\<mod_id>\` (never touching vanilla/DLC folders!).
2. Present the tailored **In-Game UAT Checklist** from `.workflow/uat.json` (Remix activation & `priorities`, Arena/Warp load, DevTools `O` + `H`, Shelter/Gate/Warp tests, AI/Shader/Co-op checks).
3. After the user plays Rain World, run **`rained_log_inspect`** (reads `BepInEx\LogOutput.log`, `exceptionLog.txt`, `consoleLog.txt` read-only) to verify clean runtime health (`health: "clean"`).
4. Update UAT items via `rained_workflow_state`. If any check fails or exceptions appear, loop cleanly back to **Stage 4 (`4_coedit`)**.

---

## Tooling Quick Reference

- Complete **33-tool MCP & CLI reference** (including all 9 workflow/mockup/workbench/UAT tools): [`tools/rained-mcp-cli-guide.md`](../../../modding-knowledge/tools/rained-mcp-cli-guide.md)
- Detailed 6-stage guide, 5-track playbooks & log triage table: [`modding-knowledge/WORKFLOW.md`](../../../modding-knowledge/WORKFLOW.md)
- Workspace guardrails (strict read-only protection for `Rain World\`, `rained\`, `rained_v2.5.1_win-x64\`): [`rainworld-modding-guardrails.md`](../../rules/rainworld-modding-guardrails.md)
