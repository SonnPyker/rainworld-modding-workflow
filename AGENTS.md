# Rain World Modding Workspace Guide

This workspace hosts an end-to-end, human-in-the-loop Rain World (`v1.11.8` / Watcher DLC `v1.5`) **Interactive Modding Workflow System**: knowledge base, level-design taste benchmarks, compile-verified starter templates, the **33-tool** `rained-mcp/` headless engine/CLI/MCP server + Live GUI Bridge, and standalone per-mod-type studio apps under `apps/` (starting with **Rain World Arena Studio** at `apps/arena-studio/`).

## Critical Rules (Never Violate)

1. **Strictly Read-Only Core & Reference Directories**: NEVER modify any file inside `Rain World\` (game binaries/assets/BepInEx core), `rained\` (source repo — keep git clean), `rained_v2.5.1_win-x64\` (editor binaries), or the 4 reference workshop mods (`Rain_Garden\`, `Raincord_100k_Gallery_Region\`, `Metastasis\`, `Kiwis_Creatures\`). Deploy your own mods only into `Rain World\RainWorld_Data\StreamingAssets\mods\<your_mod_id>\`.
2. **Strictly Workspace-Scoped**: Keep all skills, rules, plugins, and configs inside `d:\Game\Rain-World-AnkerGames\`. NEVER write to global user directories (`C:\Users\aston\.gemini\...`, `C:\Users\aston\.agents\...`). Do NOT create a `MEMORY.md` file.
3. **Human-in-the-Loop Workflow & Anti-Overwrite**: For any non-trivial mod build, follow `rainworld-mod-workflow` (`0_spec` → `1_mockup` Gate #1 → `2_build` → `3_preview` → `4_coedit` → `5_uat_deploy`). Never hand-edit raw Rained `.txt` matrices; use `rained-mcp` / `rained-cli`. After user edits in `apps/arena-studio/` (or fallback Web Workbench) or `Rained.exe`, ALWAYS run `rained_room_snapshot` + `rained_room_diff` + read open Feedback Pins BEFORE writing AI edits.
4. **Watcher `v1.11.8` Compatibility**: Use `SlugcatStats.Timeline` overloads (not `[Obsolete]` `Name` overloads), 2-arg `RainWorldGame.Win(bool, bool)`, 15 `RoomCamera.SpriteLayers`, manual `MonoMod.RuntimeDetour.Hook` for C# property getters/setters & explicit interfaces, `ExtEnum(..., register: true)` + `Unregister()`, `RoomSpecificScriptActive: ON`, and guarded `TryGotoNext` for IL hooks.

## Directory Map

- `modding-knowledge/WORKFLOW.md` — 6-stage interactive modding playbook, 5 mod-track walkthroughs, co-edit & UAT/log triage guides.
- `modding-knowledge/INDEX.md` — Master navigation hub, verified Environment Snapshot, and task-based routing matrix.
- `modding-knowledge/HOOK-INDEX.md` — Flat, grep-searchable lookup table of verified `v1.11.8` hooks, Watcher APIs, shipped-mod patterns, and vanilla spelling quirks.
- `modding-knowledge/tutorials/` — Verified guides from Watcher-compatible video tutorials (`01-07`, `08-11`).
- `modding-knowledge/wiki-and-community/` — 5 deep guides covering BepInEx/IL/Remix, Regions, SlugBase, Fisobs/POM, Shaders/SaveData/CWT/Audio.
- `modding-knowledge/game-internals/` — 5 REA binary-verified internals references for this exact `Assembly-CSharp.dll` (`v1.11.8`).
- `modding-knowledge/level-design-taste/` — Quantitative + visual biome craft studies (`Rain_Garden`, `Metastasis`, `Raincord_100k_Gallery_Region`), 6 verified Biome Kitbashing sets, Arena diorama laws & full-region art direction.
- `modding-knowledge/mod-case-studies/` — REA code architecture analyses of shipped region & creature workshop DLLs.
- `modding-knowledge/templates/` — Copy-ready C# & region starters (`bepinex-plugin`, `custom-shader-assetbundle-starter`, `region-mechanics-starter`, `creature-variant-cwt-starter`, `region-starter`, `slugbase-starter`, `fisobs-creature-starter`, `pom-object-starter`, `rained-design-templates/`).
- `apps/arena-studio/` & `apps/arena-studio/MANUAL.md` — Standalone Photoshop-grade **Rain World Arena Studio** web app (React/TS + Express over `rained-mcp/src/`; per-category app architecture documented in `apps/README.md`).
- `modding-knowledge/tools/rained-mcp-cli-guide.md` & `rained-mcp/` — Headless Rained engine library, CLI, **33-tool** MCP server (mockup, playtest, snapshot/diff, sculpt, lightmap, preview, region, workflow, deploy/log UAT), Arena Studio launcher + lightweight Arena fallback, and Live Lua GUI bridge.
- `.agents/` — Workspace-local guardrails (`rules/`), on-demand skills (`skills/`), and workspace-local MCP plugin (`plugins/rained/`).

## Quick Entry Points

- **Start any mod build**: Load skill `rainworld-mod-workflow` and read [`modding-knowledge/WORKFLOW.md`](./modding-knowledge/WORKFLOW.md) + [`modding-knowledge/INDEX.md`](./modding-knowledge/INDEX.md).
- **Find a C# hook or Watcher API**: Grep [`modding-knowledge/HOOK-INDEX.md`](./modding-knowledge/HOOK-INDEX.md) before reading full `game-internals/` or `mod-case-studies/` docs.
- **On-demand Workspace Skills** (auto-discovered in `.agents/skills/`):
  - `rainworld-mod-workflow` — Master 6-stage interactive orchestrator (Spec → Mockup Gate → Build → Preview → Co-Edit → Deploy & UAT).
  - `rainworld-region-modding` — Regions, `world_XX.txt`, gates, shelters, conditional links, custom tiles & pearls.
  - `rainworld-code-modding` — BepInEx plugins, `On.*`/`IL.*`/manual hooks, Remix UI, Shaders, SlugBase, Fisobs, CWT variants & POM.
  - `arena-studio` — AI Operator Guide & dual-mode CLI (`arena-studio-cli`) for live/headless co-editing of `apps/arena-studio/` (stamps, auto-route shortcuts, `*_settings.txt`/`*_arena.txt`, pins, deploy).
  - `rained-level-design` — Programmatic room authoring, mockups, playtest, snapshot/diff, linting, Drizzle rendering & region parity.
  - `rained-aesthetic-taste` — Non-boxy silhouettes, L1/L2/L3 depth benchmarks, Chiaroscuro lighting, palette/effect restraint & region pacing.
- **CLI / Studio Quick Invocation**: `Launch-Arena-Studio.bat` | `node apps/arena-studio/bin/arena-studio-cli.js status --compact` | `node rained-mcp/bin/rained-cli.js env` | `node rained-mcp/bin/rained-workbench.js <arena.txt>` (auto-launches built `apps/arena-studio/` with lightweight fallback; or use `rained` MCP tools via `.agents/plugins/rained/`).
