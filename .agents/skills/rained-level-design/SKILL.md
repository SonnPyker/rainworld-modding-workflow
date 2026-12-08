---
name: rained-level-design
description: >-
  Use this skill when designing, mocking up, playtesting, sculpting, dressing, inspecting,
  editing, ASCII-visualizing, lighting, linting, snapshot/diffing, Drizzle-rendering, or
  palette-previewing Rain World rooms/arenas or validating region world_XX.txt files using
  rained-mcp (33 MCP tools), rained-workbench, or rained-cli.
---

# Rained Level Design & Drizzle Workflow (`rained-mcp` / `rained-cli`)

## References

- **Master 6-Stage Interactive Workflow (Load FIRST for full builds/iterations!)**: [`rainworld-mod-workflow/SKILL.md`](../rainworld-mod-workflow/SKILL.md) + [`WORKFLOW.md`](../../../modding-knowledge/WORKFLOW.md) (Stage 1 Mockup/Playtest Gate → Stage 2–3 Build/Preview → Stage 4 Co-Edit Snapshot/Diff → Stage 5 UAT)
- Complete 33-tool MCP & CLI reference: [`tools/rained-mcp-cli-guide.md`](../../../modding-knowledge/tools/rained-mcp-cli-guide.md)
- **Aesthetic Taste, Verified Biome Kits, Arena & Region Direction (READ before designing!)**: [`rained-aesthetic-taste/SKILL.md`](../rained-aesthetic-taste/SKILL.md) + [`level-design-taste/03-environmental-dressing-and-biome-kits.md`](../../../modding-knowledge/level-design-taste/03-environmental-dressing-and-biome-kits.md) + [`01`](../../../modding-knowledge/level-design-taste/01-biome-study-rain-garden-and-metastasis.md) & [`02`](../../../modding-knowledge/level-design-taste/02-biome-study-raincord-100k-gallery.md)
- **Executable Room Blueprints, Atmosphere Presets & Region Archetypes**: [`templates/rained-design-templates/README.md`](../../../modding-knowledge/templates/rained-design-templates/README.md)
- Package docs & Lua Live Bridge setup: [`rained-mcp/README.md`](../../../rained-mcp/README.md)
- Workspace-local MCP plugin config: [`.agents/plugins/rained/mcp_config.json`](../../plugins/rained/mcp_config.json)
- Room/Gate/Shelter game mechanics & pitfalls: [`01-07-regions-rooms-gates-shelters.md`](../../../modding-knowledge/tutorials/01-07-regions-rooms-gates-shelters.md)

## Invocation

- **Via MCP** (enabled automatically in this workspace by `.agents/plugins/rained/`): call `rained_*` tools directly.
- **Via CLI** (PowerShell):
  ```powershell
  node "d:\Game\Rain-World-AnkerGames\rained-mcp\bin\rained-cli.js" <subcommand>
  ```

## Standard AI Room Authoring Loop

1. **Discover Environment & Catalog**:
   - Call `rained_env_info` (or `rained-cli env`) to verify `Rained.Console.exe`, catalog counts, and optional `RAINED_DATA_DIR`.
   - Search valid names before placing anything: `rained_catalog_categories` + `rained_catalog_search` (`tiles`, `props`, `effects`, `materials`). Never guess tile/prop/effect names!
2. **Create, Sculpt & Environmentally Dress Room (3-Pass Craft Loop!)**:
   - Prefer instantiating a verified non-boxy blueprint in [`templates/rained-design-templates/`](../../../modding-knowledge/templates/rained-design-templates/README.md) (`01..07`, including `07-diorama-arena-showcase`) or building with **`rained_room_sculpt`** (`organic_terrain`, `carve_arch`, `build_pillar`, `erode_edges`, `backdrop_framing`, `auto_dress_edges`, `add_hanging_rope`, `scatter_props`) rather than raw `fill_rect` boxes!
   - Always sculpt realistic Chiaroscuro lighting with **`rained_room_edit_lightmap`** (`fill(shadow)` → `sun_shaft` → `overhang_shadow` → `dapple` → `blur`; target `20–30%` sunlit outdoors/Arenas). Never leave the default 100%-white flat lightmap!
   - Always use `build_shortcut` for room exits, creature dens, and shortcuts so the mandatory 3x3 solid collar, single `openSide`, `ShortcutDot` path, and endpoint object are 100% valid.
3. **Inspect ASCII & Geometry First (Fast, Zero Image Cost)**:
   - **Stage 1 Fast Mockup & Playtest Gate**: Before heavy dressing, run **`rained_room_playtest`** (0 `SOFTLOCK_PIT` / 0 `UNREACHABLE_ENTRANCE`) + **`rained_room_mockup`** (`<150ms` 2D PNG, or `--world` for Region SVG) so the user can approve layout & flow first.
   - Call `rained_room_ascii` (`layer: 1 | 2 | 3 | "composite"`, `playableOnly: true`, `showCameras: true`) to verify gameplay jump lines, beams (`|`, `-`, `+`), slopes (`\`, `/`, `>`, `<`), platforms, and shortcuts.
   - Call `rained_room_inspect` to read exact Rain World **row-major node indices** (`nodes.list`: Exits `0..N-1`, then Dens `N+`).
4. **QA Lint & Region Parity**:
   - Run `rained_room_lint` (passing `worldFile` when available) to catch invalid shortcuts, bad camera bounds, unknown tiles/props, out-of-bounds geometry, or exit-count mismatches.
   - Manage `world_XX.txt`, `properties.txt`, `map_XX.txt`, and `locks.txt` with `rained_region_world_inspect`, `rained_region_world_edit`, `rained_region_file`, and verify all rooms together with `rained_region_validate`.
   - **Shelter rooms**: Verify no open-air spawn scan escapes to the buffer border (see Video 07 in [`01-07-regions-rooms-gates-shelters.md`](../../../modding-knowledge/tutorials/01-07-regions-rooms-gates-shelters.md)).
5. **Render via Official Drizzle + Visually Critique With `rained_room_preview`**:
   - Call `rained_room_render` (invokes `rained_v2.5.1_win-x64\Rained.Console.exe --render`) targeting your mod's `world/xx-rooms/` (or `levels/` for Arenas).
   - Call **`rained_room_preview`** on `<room>_1.png` with the room's target Rain World palette (`palette`, optional `fadePalette`, `effectColorA/B`). Inspect `tasteMetrics` (`L1:L2:L3`, `Sky%`, `Sunlit%`, `C0:C1:C2`, `Vertical Thirds`) AND inspect the true-color preview PNG via `read_file` to catch environmental/lighting flaws and run a polish pass!
6. **Interactive Co-Edit (Web Workbench / Live Rained GUI) & Anti-Overwrite**:
   - Launch **`rained_workbench_start`** for browser Canvas editing, spatial Feedback Pins & 60 FPS Live Palette Audition, or use **`rained_bridge_launch`** + **`rained_bridge_send`** (`reload_level`, `focus_cell`, `get_level_summary`, effects/props, `batch`) for live undoable `Rained.exe` edits (see Section 6 of [`tools/rained-mcp-cli-guide.md`](../../../modding-knowledge/tools/rained-mcp-cli-guide.md)).
   - **Never overwrite user edits**: After any Workbench or `Rained.exe` user session, ALWAYS run **`rained_room_snapshot`** + **`rained_room_diff`** + check open pins (`rained_workflow_state`) before AI edits!
