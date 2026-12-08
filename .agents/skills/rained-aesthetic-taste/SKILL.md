---
name: rained-aesthetic-taste
description: >-
  Use this skill whenever designing, sculpting, critiquing, or dressing Rain World
  rooms, arenas, or full regions in Rained / rained-mcp to achieve master-craft Rain World
  aesthetics (non-boxy sculpted silhouettes, L1/L2/L3 depth separation, Chiaroscuro lightmaps,
  verified Biome Kitbashing sets, Arena diorama composition, multi-subregion Palette Arcs,
  and mandatory Render -> Preview -> Visual Critique polishing) instead of flat boxy rooms.
---

# Rain World Level-Design Aesthetic & Environmental Art Guide

Empirical benchmarks distilled from **1,109 workshop room PNGs**, **35 vanilla Rain World Arena PNGs**, **484+ rooms**, and **574 `_settings.txt`** files (`Rain_Garden`, `Metastasis`, `Raincord_100k_Gallery_Region`, and vanilla `StreamingAssets/levels/`).

## Deep Reference Routing

- **6-Stage Interactive Modding Workflow (Stages 1–4: Fast Mockup Gate, 60 FPS Palette Audition, Co-Edit Snapshot/Diff)**: [`rainworld-mod-workflow/SKILL.md`](../rainworld-mod-workflow/SKILL.md) + [`WORKFLOW.md`](../../../modding-knowledge/WORKFLOW.md)
- **6 Verified Rained Biome Kitbashing Sets, Arena Diorama Laws, Full-Region Art Direction & 3-Pass Loop (START HERE FOR DRESSING!)**: [`03-environmental-dressing-and-biome-kits.md`](../../../modding-knowledge/level-design-taste/03-environmental-dressing-and-biome-kits.md)
- Lush Organic vs. Bio-Industrial Horror comparative study (metrics, 8 HEX palettes, 6 copyable recipes, 6-PNG study): [`01-biome-study-rain-garden-and-metastasis.md`](../../../modding-knowledge/level-design-taste/01-biome-study-rain-garden-and-metastasis.md)
- Megaregion room taxonomy (6 archetypes), 958-PNG constants, 8 mood recipes & 12-point checklist: [`02-biome-study-raincord-100k-gallery.md`](../../../modding-knowledge/level-design-taste/02-biome-study-raincord-100k-gallery.md)
- **Executable Rained blueprints, atmosphere presets & region topologies**: [`templates/rained-design-templates/README.md`](../../../modding-knowledge/templates/rained-design-templates/README.md)
- Programmatic tool workflow (33 MCP tools incl. `rained_room_mockup`, `rained_room_playtest`, `rained_room_sculpt`, `rained_room_edit_lightmap`, `rained_room_preview`, `rained_workbench_start`): [`rained-level-design/SKILL.md`](../rained-level-design/SKILL.md)

---

## 1. Anti-Boxiness Mandate (Never Ship Basic Rectangles!)

Never build a room using only `fill_rect`, `carve_rect`, a flat white lightmap (`255`), a single material, and <10 props! Every showcase room, Arena, or key Region room MUST combine:
1. **Sculpted Silhouettes (`rained_room_sculpt`)**: Use `organic_terrain`, `carve_arch`, `build_pillar` (with `brokenGap`), and `erode_edges` so floors/ceilings break elevation every ~3 tiles (`FloorIrreg 28–38%`) with 45° slope bevels (`100%` of vanilla Arenas and `73.6%` of showcase rooms use slopes).
2. **3-Layer Depth & Material Separation**: Use **3 distinct Materials** across L1 (playable), L2 (`backdrop_framing` arches/piers/pipes), and L3 (distant skyline/megastructures), plus `patchMaterial` edge weathering. Target non-sky depth ratios:
   - **Story rooms**: **`~67% L1 : ~19% L2 : ~14% L3`** (`35–55%` L2 `WallBehind` over open air).
   - **Arena dioramas** (from 35 vanilla Arenas): **`~58% L1 : ~23% L2 : ~19% L3`** (`30–38%` solid L1, `15–25%` Sky breathing space).
3. **Dense Biome Kitbashing (`03-environmental-dressing-and-biome-kits.md` §2)**: Pick a verified Biome Kit and dress with **15–40+ structural Tiles**, **20–50+ Props spanning depths `0..9` (foreground), `10..19` (midground), `20..29` (far backdrop)**, catenary **`add_hanging_rope`** wires/chains/hoses, and **3–6 edge-hugging Effects via `auto_dress_edges`** (`Root Grass`/`Foliage` on `floor_top`, `Ivy`/`Hang Roots` on `ceiling`, `Slime`/`Barnacles` on `waterline`, `Erode`/`Rust`/`Melt`/`Roughen` on `solid_rim`) — never boxy `paint_effect_rect` blocks!
4. **Real Chiaroscuro LightMap (`rained_room_edit_lightmap`)**: Always replace the flat default white lightmap! Use `fill(shadow)` → angled `sun_shaft` (`60°–75°`) → `overhang_shadow` (cast from L1/L2 solids) → optional `dapple` + `blur` to achieve **`~20–30%` Sunlit : `~70–80%` Shaded** outdoors/Arenas (`> 85%` shaded indoors/caverns).

---

## 2. Arena Diorama vs. Full-Region Macro Art Direction

### Arena Maps (Single-Screen Dioramas — `66–70 × 38–40` tiles)
- **Framed Diorama Borders**: Thick sculpted L1/L2/L3 borders (3–6 tiles) framing all 4 edges — never thin 2-tile rectangular walls or floating blocks in empty void.
- **Focal Centerpiece**: One unmistakable silhouette anchor (broken aqueduct pillar, colossal wheel/turbine at L2, vaulted statue shrine, collapsed gantry) illuminated by the primary diagonal `sun_shaft`.
- **3-Tier Combat Flow & Escape Loops**: Grounded Bottom Third (`~67%` L1) with bypass shortcut tunnels (no dead-end traps), open Middle Third (`~50%` L1) with clear 40px sightlines + `25–32` poles/1k tiles, and high-risk/high-reward Top Third (`~53%` L1) perches & skylight openings.

### Full Regions (Cohesive Multi-Subregion Worlds)
- **Palette & Atmosphere Arc**: Organize regions into **3–4 Subregions** using `_settings_template` files and progressive `FadePalette` ramps (`15–35%` color grading or `0 → 0.25 → 0.50 → 0.75` biome transitions) — e.g. *Entry Vista (bright, open sky)* → *Core Traversal (compression & release rhythm)* → *Deep Underbelly (dark, high-grime/water/hazard)* → *Shelter Sanctuaries & Climax Landmarks*.
- **Cross-Room Continuity**: Match exit elevation, L1/L2 material family, water level, and `Palette`/`FadePalette` across directly connected rooms. Verify adjacent rooms visually with `rained_room_preview` contact checks.
- **Macro Pacing & Ecology**: Shelters `7.5–9%` of rooms (`median 2–3` hops to nearest shelter; `6–8` hops shelter↔shelter; `2–3` hops from every Karma Gate); `avgDegree 2.25–2.55`; loop density `0.17–0.25`/room; use `Room_Attr` (`Avoid`/`Forbidden`) to keep set-pieces calm and isolate subregion ecology.
- **Atmospheric Restraint**: `Flies 0.10–0.25`, `LightBurn 0.10–0.25`, `Contrast 0.02–0.10`, `Fog 0.25–0.55`, `Grime 0.15–0.32`, `Clouds 0.15–0.39`. Never crank effects to `1.0`. Pair `1–2` `OMNI` ambience beds with diegetic `SPOT` loops + `CustomDecal` weathering (`95%` subtle seams at alpha `0.08–0.30`, `5%` storytelling murals).

---

## 3. Mandatory 3-Pass Visual Render → Preview → Critique Loop

Never declare a showcase room or Arena finished from ASCII alone! Always execute:
1. **Pass 1 (Macro & Light)**: Sculpt L1 silhouette + traversal (`build_shortcut`, poles, slopes), generate L2/L3 `backdrop_framing` with distinct materials, and sculpt `rained_room_edit_lightmap`.
2. **Pass 2 (Environmental Dressing)**: Apply chosen Biome Kit — structural tiles, multi-depth props (`0..29`), catenary ropes, and `auto_dress_edges` effects + weathered material patches. Confirm `rained_room_lint` = **0 errors**.
3. **Pass 3 (See With Your Own Eyes & Polish)**:
   - Run `rained_room_render` (Drizzle) → **`rained_room_preview`** with the target Rain World palette (`palette`, optional `fadePalette`, `effectColorA/B`).
   - Check the returned **`tasteMetrics`** (`Sky%`, `L1:L2:L3`, `Sunlit%`, `C0:C1:C2`, `Vertical Thirds`) **AND visually inspect the generated preview PNG using `read_file`**.
   - Critique ruthlessly (still boxy? flat shadows? empty backdrop? cluttered jump paths? weak focal landmark?), apply targeted polish fixes, and re-render + re-preview to verify improvement — then offer the user **60 FPS Live Palette Audition & Before/After comparison** in **`rained_workbench_start`** (preserving any user hand-edits via `rained_room_snapshot` + `rained_room_diff`)!
