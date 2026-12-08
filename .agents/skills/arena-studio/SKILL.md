---
name: arena-studio
description: AI Operator Guide & CLI Playbook for Rain World Arena Studio (`apps/arena-studio/`). Load this skill whenever inspecting, co-editing, stamping entrances/shortcuts/dens, editing Arena `*_settings.txt`/`*_arena.txt` items/lights/palettes/waves, rendering Drizzle panoramas, or packaging/deploying Arena maps alongside or without a live Arena Studio browser session.
---

# Rain World Arena Studio — AI Operator Skill (`arena-studio-cli`)

**Rain World Arena Studio** (`apps/arena-studio/`) is the dedicated standalone Photoshop-grade Arena Map Modding web app (`127.0.0.1:4174`, zero Region/World bloat).

Instead of clicking through the browser UI or hand-editing raw `.txt` files, **operate Arena Studio directly via `arena-studio-cli`** — a dual-mode CLI that automatically connects to the user's live `http://127.0.0.1:4174` session when running, or runs headlessly in-process against any `--room <path>` when closed.

```powershell
# Quick prefix (always pass --compact to keep JSON output small!)
node apps/arena-studio/bin/arena-studio-cli.js <command> [args] --compact
```

---

## 1. When to Use `arena-studio-cli` vs `rained-mcp`

| Need | Prefer |
| :--- | :--- |
| Live co-editing with the user's open Arena Studio (`Launch-Arena-Studio.bat` on `:4174`) | **`arena-studio-cli`** (auto-detects live `/api/health`) |
| 1-command **Arena Stamps** (`framed_room_entrance`, `creature_den_pipe`, `shortcut_entrance_collar`, `blast_door_gate_arch`, `organic_rock_pillar`, `ruined_girder_bridge`) | **`arena-studio-cli stamp ...`** |
| 1-command **Dijkstra Auto-Route Shortcut Pipes** between two points | **`arena-studio-cli route-shortcut ...`** |
| Editing Arena **`*_settings.txt`** & **`*_arena.txt`** (`Palette`, `FadePalette`, `EffectColorA/B`, `MultiplayerItem`, Food, `LightSource`, `LightBeam`, `AmbientSound`, Creature Den waves) | **`arena-studio-cli settings ...`** *(not in `rained-mcp`!)* |
| Applying any of the **41 atomic `ArenaPatchOp`** operations with Undo/Snapshot parity | **`arena-studio-cli patch --json '...'`** |
| Region `world_XX.txt` / Karma Gates / Shelters / headless ASCII art / fast `<180ms` blockout PNG mockups | **`rained-mcp`** (`rained_room_mockup`, `rained_room_ascii`, `rained_region_*`) |

---

## 2. Mandatory Anti-Overwrite Co-Edit Protocol (When User Edited in Arena Studio)

Whenever the user says *"check my edits"*, *"fix the pins I placed"*, or *"polish this map"*:

1. **Inspect live status first** (never guess which room is open):
   ```powershell
   node apps/arena-studio/bin/arena-studio-cli.js status --compact
   ```
2. **Capture Snapshot + Semantic Diff + Open Feedback Pins BEFORE editing**:
   ```powershell
   node apps/arena-studio/bin/arena-studio-cli.js snapshot create --label pre-ai-pass --compact
   node apps/arena-studio/bin/arena-studio-cli.js snapshot diff --compact
   node apps/arena-studio/bin/arena-studio-cli.js pins list --open --compact
   ```
3. **Apply ONLY incremental patches** (`patch`, `stamp`, `route-shortcut`, `water`, `settings`) — NEVER overwrite the user's map from a scratch builder script!
4. **Resolve addressed Feedback Pins** (`pins resolve <id>`) and leave an AI note pin if helpful.
5. **Verify QA + Render**:
   ```powershell
   node apps/arena-studio/bin/arena-studio-cli.js lint --compact
   node apps/arena-studio/bin/arena-studio-cli.js playtest --compact
   node apps/arena-studio/bin/arena-studio-cli.js render --compact
   ```
6. **Tell the user to refresh (`Ctrl+F5` or click Reload in Studio)** so their browser pulls the updated room/settings/render cleanly.

---

## 3. Command Reference (`arena-studio-cli`)

### Global Flags
- `--url <http://127.0.0.1:4174>` — Explicitly target a running server (auto-detected by default when `--room` is omitted).
- `--room <path>` — Operate headlessly offline against a specific `.txt` room file.
- `--offline` — Force headless mode even if `:4174` is running.
- `--compact` — Single-line JSON output (always use for AI turns!).

### Session & Project Management
- `status` — Active room, size, water, cameras, exits/dens/traces, palette, placed object count, lint, playtest score, open pins.
- `projects` — List all Arena projects in `my-mods/`.
- `open <roomPath>` — Switch active room in the live server.
- `create <name> [--preset 1x1|2x1|1x2|2x2] [--material Concrete] [--palette 0] [--water 8] [--organic]` — Create a new Arena project with `_settings.txt`, `_arena.txt`, lightmap, cameras & `.workflow/`.
- `save` — Persist active room to disk.

### Geometry, Entrances, Shortcuts, Water, Cameras & Catalog
- `room [--full]` — Compact room overview (`--full` dumps full matrices — avoid unless needed).
- `nodes` — All `exits`, `dens`, `scavHoles`, and `traces` (with exact invalid reasons if broken!).
- `stamp <stampId> <x> <y> [--facing right|left|up|down] [--layer 1|2|3] [--material <name>] [--flip-x] [--flip-y] [--pipe-length <n>]`
  - Valid `stampId`: `framed_room_entrance`, `creature_den_pipe`, `shortcut_entrance_collar`, `blast_door_gate_arch`, `organic_rock_pillar`, `ruined_girder_bridge`.
- `route-shortcut <x1> <y1> <x2> <y2> [--type shortcut_entrance|entrance|creature_den|whack_a_mole_hole|scavenger_hole] [--open-start right] [--open-end left] [--no-collars]`
- `water [--enable|--disable] [--level <n>] [--in-front|--behind]`
- `cameras [list | auto-tile | add <x> <y> | remove <idx>]`
- `catalog <summary|materials|tiles|props|effects|search> [--q <text>] [--category <cat>] [--limit 25]`
- `patch --json '<ArenaPatchOp[]>' | --file <ops.json> [--label "..."]`
  - Supports all **41 ops** defined in `apps/arena-studio/shared/types.ts`:
    - Geo/Beams: `set_cell`, `fill_rect`, `carve_rect`, `flood_fill`, `paste_cells`, `set_beam`, `add_beam`
    - Pipes/Stamps: `build_shortcut`, `auto_route_shortcut`, `apply_stamp`
    - Dressing: `place_tile`, `remove_tile`, `paint_material_cells`, `add_prop`, `update_prop`, `remove_prop`, `add_hanging_rope`
    - Effects: `add_effect`, `update_effect`, `paint_effect_cells`, `paint_effect_rect`, `remove_effect`
    - Env/Light/Cams: `add_camera`, `move_camera`, `update_camera`, `remove_camera`, `auto_tile_cameras`, `set_water`, `set_light`, `set_properties`, `resize`, `paint_lightmap_circle`, `lightmap`
    - Organic Sculpt: `organic_terrain`, `carve_arch`, `build_pillar`, `erode_edges`, `backdrop_framing`, `auto_dress_edges`, `scatter_props`
    - History: `restore_room_state`

### Arena Gameplay (`*_settings.txt` & `*_arena.txt`)
*(Coordinates `<tileX> <tileY>` are automatically converted to Rain World bottom-left pixels via `tileToRainWorldPx`!)*
- `settings get`
- `settings palette <id> [--fade <id>] [--fade-strength <0..1>] [--ec-a <0..19>] [--ec-b <0..19>]`
- `settings add-item <Spear|ExplosiveSpear|Rock|ScavengerBomb|FlareBomb|SporePlant|FirecrackerPlant|PuffBall|Lantern|BeeHive|...> <tileX> <tileY> [--chance 1]`
- `settings add-food <DangleFruit|WaterNut|SeedCob|JellyFish|SlimeMold|GooieDuck|LillyPuck|GlowWeed> <tileX> <tileY> [--min 2] [--max 3]`
- `settings add-light <tileX> <tileY> [--radius 220] [--alpha 0.85] [--color White|Environment|EffectColor1|EffectColor2]`
- `settings add-lightbeam <tileX> <tileY> [--width 120] [--length 600] [--angle 68] [--alpha 0.25] [--color 0|1|2]`
- `settings add-sound <OMNI|SPOT> <sample.ogg> [--volume 0.5] [--pitch 1] [--x <tileX>] [--y <tileY>] [--radius 400]`
- `settings add-wave <CreatureName> <DEN_GROUP> [--min 1] [--max 1] [--chance 1] [--rare]`
- `settings set --json '<partial ArenaSettingsUpdateRequest>'`

### QA, Render, Snapshots, Pins, Deploy & Logs
- `lint` · `playtest` · `render` · `panorama [--palette <id>] [--ec-a <n>] [--ec-b <n>]`
- `snapshot [list | create --label <lbl> | diff [--id <id>] | restore <id>]`
- `pins [list [--open] | add <x> <y> <note> [--author ai] | resolve <id> | reopen <id> | delete <id>]`
- `deploy --mod-id <id> --mod-name "<Name>" [--author <name>] [--arena-name "<Arena>"] [--no-deploy]`
  - Safely deploys ONLY into `Rain World\RainWorld_Data\StreamingAssets\mods\<modId>\` with `426×240` `thumbnail.png` + `100×50` `levels/<arena>_thumb.png` matching `_settings.txt` colors.
- `logs [--max 60]` · `bridge [status | launch | sync]`

---

## 4. Verified Rain World Arena Gotchas (Do Not Forget!)

1. **Materials ONLY render on SOLID/SLOPE cells of the SAME layer**:
   - Painting a Material on `L1` `AIR` cells does NOTHING in Drizzle!
   - Visible background walls behind carved `L1` air live on **`L2`** (layer `2`) — paint background materials (`BigMetal`, `Dense Pipes`, `Bricks`, `SuperStructure`, `Tiled Stone`) on **`layer: 2`** so their textures pop crisply in the lit midground!
   - `L1` solid walls render as dark foreground silhouettes in most palettes (e.g., Palette 0), so only edges/bevels and `EffectColorMatA/B` stand out strongly on `L1`.
2. **Water is rendered dynamically by Palette Water Shader (not baked into Drizzle PNGs)**:
   - Arena Studio's Preview mode simulates Rain World's live `palette*.png` row `y=0` (`x=4..8`) water shader respecting `isWaterInFront` (`Behind L1` vs `In Front`).
3. **Entrance / Den / Shortcut validity**:
   - Every `SHORTCUT_ENTRANCE` requires a **3×3 solid collar on L1 with exactly 1 open cardinal side** and an attached `SHORTCUT` path leading to `ENTRANCE` (player spawn), `CREATURE_DEN` (mob den), another `SHORTCUT_ENTRANCE` (internal tube), or `WHACK_A_MOLE_HOLE`. Prefer `stamp` and `route-shortcut` so collars are valid by construction!
4. **Strict Read-Only Protection**:
   - Never edit `Rain World/` core/vanilla files, `rained/`, `rained_v2.5.1_win-x64/`, or reference workshop mods. Only deploy user mods via `deploy` into `Rain World/RainWorld_Data/StreamingAssets/mods/<custom_id>/`.
