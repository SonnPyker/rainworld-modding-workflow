# Rain World Modding Workspace Guide

This workspace hosts a complete Rain World (`v1.11.8` / Watcher DLC `v1.5`) modding knowledge base, level-design taste benchmarks, compile-verified starter templates, and Rained tooling (`rained-mcp` / `rained-cli`).

## Critical Rules (Never Violate)

1. **Strictly Read-Only Core & Reference Directories**: NEVER modify any file inside `Rain World\` (game binaries/assets/BepInEx core), `rained\` (source repo — keep git clean), `rained_v2.5.1_win-x64\` (editor binaries), or the 4 reference workshop mods (`Rain_Garden\`, `Raincord_100k_Gallery_Region\`, `Metastasis\`, `Kiwis_Creatures\`). Deploy your own mods only into `Rain World\RainWorld_Data\StreamingAssets\mods\<your_mod_id>\`.
2. **Strictly Workspace-Scoped**: Keep all skills, rules, plugins, and configs inside `d:\Game\Rain-World-AnkerGames\`. NEVER write to global user directories (`C:\Users\aston\.gemini\...`, `C:\Users\aston\.agents\...`). Do NOT create a `MEMORY.md` file.
3. **Prefer `rained-mcp` / `rained-cli` + Blueprints for Rooms & Regions**: Never hand-edit raw Rained `.txt` geometry matrices. Use `rained-mcp` tools (or `node rained-mcp/bin/rained-cli.js`) and `templates/rained-design-templates/` to scaffold, edit, ASCII-inspect, lint, validate, and Drizzle-render rooms.
4. **Watcher `v1.11.8` Compatibility**: Use `SlugcatStats.Timeline` overloads (not `[Obsolete]` `Name` overloads), 2-arg `RainWorldGame.Win(bool, bool)`, 15 `RoomCamera.SpriteLayers`, manual `MonoMod.RuntimeDetour.Hook` for C# property getters/setters & explicit interfaces, `ExtEnum(..., register: true)` + `Unregister()`, `RoomSpecificScriptActive: ON`, and guarded `TryGotoNext` for IL hooks.

## Directory Map

- `modding-knowledge/INDEX.md` — Master navigation hub, verified Environment Snapshot, and task-based routing matrix.
- `modding-knowledge/HOOK-INDEX.md` — Flat, grep-searchable lookup table of verified `v1.11.8` hooks, Watcher APIs, shipped-mod patterns, and vanilla spelling quirks.
- `modding-knowledge/tutorials/` — Verified guides from Watcher-compatible video tutorials (`01-07`, `08-11`).
- `modding-knowledge/wiki-and-community/` — 5 deep guides covering BepInEx/IL/Remix, Regions, SlugBase, Fisobs/POM, Shaders/SaveData/CWT/Audio.
- `modding-knowledge/game-internals/` — 5 REA binary-verified internals references for this exact `Assembly-CSharp.dll` (`v1.11.8`).
- `modding-knowledge/level-design-taste/` — Quantitative + visual biome craft studies (`Rain_Garden`, `Metastasis`, `Raincord_100k_Gallery_Region`), 6 verified Biome Kitbashing sets, Arena diorama laws & full-region art direction.
- `modding-knowledge/mod-case-studies/` — REA code architecture analyses of shipped region & creature workshop DLLs.
- `modding-knowledge/templates/` — Copy-ready C# & region starters (`bepinex-plugin`, `custom-shader-assetbundle-starter`, `region-mechanics-starter`, `creature-variant-cwt-starter`, `region-starter`, `slugbase-starter`, `fisobs-creature-starter`, `pom-object-starter`, `rained-design-templates/`).
- `modding-knowledge/tools/rained-mcp-cli-guide.md` & `rained-mcp/` — Rained CLI + 24-tool MCP server (incl. sculpt, lightmap & true-color palette preview) + optional Live Lua GUI bridge.
- `.agents/` — Workspace-local guardrails (`rules/`), on-demand skills (`skills/`), and workspace-local MCP plugin (`plugins/rained/`).

## Quick Entry Points

- **Start any modding task**: Read [`modding-knowledge/INDEX.md`](./modding-knowledge/INDEX.md) to route directly to the right doc, template, and tool.
- **Find a C# hook or Watcher API**: Grep [`modding-knowledge/HOOK-INDEX.md`](./modding-knowledge/HOOK-INDEX.md) before reading full `game-internals/` or `mod-case-studies/` docs.
- **On-demand Workspace Skills** (auto-discovered in `.agents/skills/`):
  - `rainworld-region-modding` — Regions, `world_XX.txt`, gates, shelters, conditional links, custom tiles & pearls.
  - `rainworld-code-modding` — BepInEx plugins, `On.*`/`IL.*`/manual hooks, Remix UI, Shaders, SlugBase, Fisobs, CWT variants & POM.
  - `rained-level-design` — Programmatic room authoring, ASCII visualization, QA linting, Drizzle rendering & region parity.
  - `rained-aesthetic-taste` — Non-boxy silhouettes, L1/L2/L3 depth benchmarks, Chiaroscuro lighting, palette/effect restraint & region pacing.
- **CLI Quick Invocation**: `node rained-mcp/bin/rained-cli.js env` (or use `rained` MCP tools via `.agents/plugins/rained/`).
