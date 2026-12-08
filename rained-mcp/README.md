# rained-mcp — Headless Engine, CLI & 33-Tool MCP Server for Rained

Standalone, zero-dependency **Node.js (v22+/v24+)** headless engine library, CLI (`rained-cli`), Model Context Protocol stdio server (`rained-mcp`, **33 tools**), and Arena Workbench launcher (`rained-workbench`, automatically delegating to the standalone **Rain World Arena Studio** at [`../apps/arena-studio/`](../apps/arena-studio/MANUAL.md) when built, with a lightweight Arena-only fallback) for end-to-end human-in-the-loop Rain World modding with **Rained v2.5.1** and **Drizzle**.

> **Non-invasive by design:** Never modifies `rained/` source code, `rained_v2.5.1_win-x64/` binaries, or `Rain World\` core files. See [`../modding-knowledge/WORKFLOW.md`](../modding-knowledge/WORKFLOW.md) for the full 6-stage interactive workflow and [`../modding-knowledge/tools/rained-mcp-cli-guide.md`](../modding-knowledge/tools/rained-mcp-cli-guide.md) for full bilingual CLI/MCP docs.

---

## Architecture

```text
rained-mcp/
├── bin/
│   ├── rained-cli.js           # CLI entry point (--json + pretty output)
│   ├── rained-mcp.js           # MCP JSON-RPC 2.0 stdio server (NDJSON + Content-Length)
│   └── rained-workbench.js     # Local Interactive Web Workbench CLI (http://127.0.0.1:<port>)
├── data/
│   └── effects-builtin.json    # Official Drizzle effects metadata (exported from Rained)
├── lua-bridge/
│   ├── rained_mcp_bridge.lua   # Optional non-invasive Rained GUI autoload bridge (two-way + pins)
│   └── README.md               # Copy-install guide & verified Rained Lua autoload instructions
├── src/
│   ├── config.js               # Auto-discovery of Rained, assets, Drizzle Data, Rain World
│   ├── lingo/                  # Single-pass Lingo parser & Drizzle serializer
│   ├── png.js                  # Pure-Node PNG encoder/decoder (Grayscale/RGB/RGBA) & lightmaps
│   ├── rwlz.js                 # Pure-Node ZIP reader/writer for .rwlz level archives
│   ├── catalog/                # Materials (60+), Tiles, Props, Effects discovery & search
│   ├── level/                  # Model, .txt/.rwlz format (\r endings!), Rain World node indexer,
│   │                           # ASCII visualizer, QA linter, rendered parser, lightmap.js,
│   │                           # sculpt.js, playtest.js (Slugcat physics), diff.js (snapshot/diff)
│   ├── render/                 # drizzle.js (Rained.Console.exe), preview.js (true-color LUT),
│   │                           # mockup.js (<150ms 2D blockout PNG + Region topology SVG)
│   ├── region/                 # world_XX.txt, properties.txt, map_XX.txt, locks.txt tools
│   ├── workbench/              # Standalone apps/arena-studio launcher + lightweight Arena fallback
│   ├── workflow/               # state.js (.workflow/ state/pins/UAT) & deploy_uat.js (package/logs)
│   ├── bridge/client.js        # Atomic file-queue IPC client, launcher & user event poller
│   ├── tools/index.js          # Shared 33-tool registry + JSON Schemas (CLI & MCP)
│   └── mcp/server.js           # MCP stdio JSON-RPC 2.0 server
└── test/                       # Automated unit, integration, Drizzle render & MCP tests
```

---

## Quick Start

Requires **Node.js >= 22** (tested on Node v24.22.3). Zero `npm install` dependencies required.

```powershell
# Inspect environment & catalog counts
node d:\Game\Rain-World-AnkerGames\rained-mcp\bin\rained-cli.js env

# Search catalogs (tiles, props, effects, materials)
node d:\Game\Rain-World-AnkerGames\rained-mcp\bin\rained-cli.js catalog search slime --kind effects

# Create a playable room (.txt + companion lightmap .png)
node d:\Game\Rain-World-AnkerGames\rained-mcp\bin\rained-cli.js room create .\XX_A01.txt --width 72 --height 43 --preset empty_box

# Apply batch geometry, shortcuts, tiles, props, effects, and water
node d:\Game\Rain-World-AnkerGames\rained-mcp\bin\rained-cli.js room batch .\XX_A01.txt --ops '[
  {"op":"fill_rect","x1":24,"y1":28,"x2":46,"y2":28,"geo":"platform"},
  {"op":"add_beam","x1":35,"y1":14,"x2":35,"y2":34},
  {"op":"build_shortcut","entranceX":16,"entranceY":30,"openSide":"right","endpointType":"entrance","length":3},
  {"op":"add_effect","name":"Slime","layer":"1"},
  {"op":"paint_effect_rect","effectIndex":0,"x1":16,"y1":33,"x2":54,"y2":36,"value":85}
]'

# Static Slugcat traversal playtest (0-100 score + softlock/unreachable detection)
node d:\Game\Rain-World-AnkerGames\rained-mcp\bin\rained-cli.js room playtest .\XX_A01.txt

# Instant <150ms 2D visual blockout PNG (no Drizzle needed!)
node d:\Game\Rain-World-AnkerGames\rained-mcp\bin\rained-cli.js room mockup .\XX_A01.txt --palette 0 --out .\mockup.png

# Visualize room geometry as ASCII (no image tokens needed!)
node d:\Game\Rain-World-AnkerGames\rained-mcp\bin\rained-cli.js room ascii .\XX_A01.txt --playable-only

# Lint room (and optionally cross-check against world_XX.txt)
node d:\Game\Rain-World-AnkerGames\rained-mcp\bin\rained-cli.js room lint .\XX_A01.txt --world .\world_xx.txt

# Render to game-ready Rain World .txt + 1400x800 screen PNG(s) via Rained.Console.exe
node d:\Game\Rain-World-AnkerGames\rained-mcp\bin\rained-cli.js room render .\XX_A01.txt --out-dir .\rendered

# Launch Arena Studio (delegates to apps/arena-studio/ when built, or lightweight fallback)
node d:\Game\Rain-World-AnkerGames\rained-mcp\bin\rained-workbench.js .\XX_A01.txt --rendered .\rendered

# Snapshot & semantic diff before/after user hand-edits
node d:\Game\Rain-World-AnkerGames\rained-mcp\bin\rained-cli.js room snapshot .\XX_A01.txt save --label pre_coedit
node d:\Game\Rain-World-AnkerGames\rained-mcp\bin\rained-cli.js room diff .\before.txt .\XX_A01.txt

# Validate, package, safely deploy to StreamingAssets\mods\<id>\ and inspect Rain World logs
node d:\Game\Rain-World-AnkerGames\rained-mcp\bin\rained-cli.js mod package .\my-mod --deploy
node d:\Game\Rain-World-AnkerGames\rained-mcp\bin\rained-cli.js mod logs --mod author.my_mod
```

---

## Configuration & Environment Variables

| Variable | Default | Purpose |
|---|---|---|
| `RAINED_DIR` | `d:\Game\Rain-World-AnkerGames\rained_v2.5.1_win-x64` | Rained installation directory containing `Rained.Console.exe` and `assets/` |
| `RAINED_CONSOLE_EXE` | `<RAINED_DIR>\Rained.Console.exe` | Explicit path to `Rained.Console.exe` |
| `RAINED_DATA_DIR` | Auto-detected from Rained `preferences.json` or `<RAINED_DIR>\Data` | Full Drizzle Data pack (`Graphics/`, `Props/`, `Levels/`, `Materials/`, `Effects/`) |
| `RAIN_WORLD_DIR` | `d:\Game\Rain-World-AnkerGames\Rain World` | Rain World install directory (optional) |
| `RAINED_BRIDGE_DIR` | `<TEMP>\rained-mcp-bridge` | IPC queue folder for optional live Lua GUI bridge |

> **Bootstrap Mode:** Even if you have not yet downloaded Rained's 4 GB external `Data/` folder, `rained-mcp` loads all **51 materials**, **73 Drought Needed tiles** from `assets/drizzle-cast/`, **65 props** (built-in rope/long/procedural + tile-as-prop), and **119 official Drizzle effects**, and `rained_room_render` automatically creates a temporary bootstrap Drizzle Data folder so rendering works out of the box!

---

## Antigravity MCP Registration (`mcp_config.json`)

**Recommended (Workspace-Local Plugin — affects ONLY this Rain World workspace):**
Place the config inside `d:\Game\Rain-World-AnkerGames\.agents\plugins\rained\mcp_config.json` (with a `plugin.json` manifest):

```json
{
  "mcpServers": {
    "rained": {
      "command": "node",
      "args": [
        "d:/Game/Rain-World-AnkerGames/rained-mcp/bin/rained-mcp.js"
      ],
      "env": {
        "RAINED_DIR": "d:/Game/Rain-World-AnkerGames/rained_v2.5.1_win-x64"
      }
    }
  }
}
```

**Alternative (Global Opt-In):** Add the same `"rained"` block under `"mcpServers"` in `C:\Users\aston\.gemini\config\mcp_config.json`.

If you have downloaded a full Drizzle `Data/` directory, also add `"RAINED_DATA_DIR": "path/to/Data"` inside `"env"`.

---

## MCP Tools (33 Tools)

| Category | Tool Name | Purpose |
|---|---|---|
| Environment | `rained_env_info` | Paths, Drizzle Data status, catalog counts, live bridge status |
| Catalog | `rained_catalog_categories` | List categories for `tiles`, `props`, `effects`, or `materials` |
| Catalog | `rained_catalog_search` | Search tiles/props/effects/materials by query, category, type, tag |
| Room Read | `rained_room_inspect` | Inspect `.txt`/`.rwlz` Rained rooms OR rendered game rooms + Rain World node IDs |
| Room Read | `rained_room_ascii` | Render Layer 1/2/3 or composite ASCII map with coordinate rulers & legend |
| Room Write | `rained_room_create` | Create valid `.txt` (+ lightmap `.png`) or `.rwlz` room from scratch |
| Room Write | `rained_room_edit_geometry` | `set_cell`, `fill_rect`, `carve_rect`, `add_beam`, `build_shortcut` |
| Room Write | `rained_room_edit_tile` | `place` / `remove` multi-cell tiles (`normal`, `force`, `geometry` modes) |
| Room Write | `rained_room_edit_prop` | `add` / `remove` props (standard, tile-as-prop, rope, long, Fez Tree, Mosaic Plant) |
| Room Write | `rained_room_edit_effect` | `add`, `paint_rect`, `remove` Drizzle effects |
| Room Write | `rained_room_edit_camera` | `add`, `move`, `remove`, `auto_tile` standard 70x40 cameras |
| Room Write | `rained_room_edit_env` | Set water, sunlight/light angle, default material, seed, borders, or resize |
| Room Write | `rained_room_batch` | Atomic batch execution of multiple room edits in one save |
| Art & Light | `rained_room_edit_lightmap` | Chiaroscuro lightmap painting (`sun_shaft`, `overhang_shadow`, `dapple`, `blur`) |
| Art & Light | `rained_room_sculpt` | Non-boxy terrain, arches, pillars, L2/L3 backdrop framing, ropes, edge-aware dressing |
| Art & Light | `rained_room_preview` | True-color Rain World palette LUT preview PNG + `tasteMetrics` aesthetic scores |
| Mockup & QA | `rained_room_mockup` | Instant `<150ms` 2D blockout PNG (with palette swatch & playtest overlay) + Region SVG |
| Mockup & QA | `rained_room_playtest` | Static Slugcat traversal reachability simulator (0–100 score, softlock/gap detection) |
| Co-Edit Sync | `rained_room_snapshot` | Save/list `.workflow/snapshots/` room revisions before/after user edits |
| Co-Edit Sync | `rained_room_diff` | Semantic diff of geometry, tiles, props, effects, cameras, env & lightmap bounds |
| QA & Render | `rained_room_lint` | Lint cameras, shortcuts, tile integrity, lightmap, catalog, and `world_XX.txt` parity |
| QA & Render | `rained_room_render` | Run official `Rained.Console.exe --render` and verify output `.txt` + screen PNGs |
| Region | `rained_region_world_inspect` | Parse `world_XX.txt` rooms, shelters, gates, creatures, conditional links |
| Region | `rained_region_world_edit` | Init/upsert/remove rooms, connect rooms, add spawns/lineages/conditional links/bat blockages |
| Region | `rained_region_validate` | Validate world link graph + verify entrance-index parity against all room files in `roomsDir` |
| Region | `rained_region_file` | Inspect/edit `properties.txt`, `map_XX.txt`, and `gates/locks.txt` |
| Workbench | `rained_workbench_start` | Start/status/stop standalone Arena Studio (`apps/arena-studio/`) or lightweight Arena fallback |
| Workflow | `rained_workflow_state` | Manage `.workflow/` stages (`0_spec`..`5_uat_deploy`), gates, Feedback Pins & UAT items |
| Deploy & UAT | `rained_mod_package` | Validate `modinfo.json`/parity, build 426x240 + 100x50 thumbs/C#, safely deploy to `StreamingAssets\mods\<id>\` |
| Deploy & UAT | `rained_log_inspect` | Read-only inspection of `BepInEx\LogOutput.log`, `exceptionLog.txt` & `consoleLog.txt` |
| Live Bridge | `rained_bridge_status` | Check if a live `Rained.exe` GUI session is listening |
| Live Bridge | `rained_bridge_launch` | Check Lua bridge install, launch `Rained.exe` with room file, or poll `user_saved`/`user_pin` events |
| Live Bridge | `rained_bridge_send` | Send undoable live commands (`reload_level`, `focus_cell`, `get_level_summary`, effects/props, `batch`, etc.) |

---

## Testing

```powershell
npm --prefix d:\Game\Rain-World-AnkerGames\rained-mcp test
```

Covers: Lingo parser, catalog loading (built-in + custom Data dir), room creation/editing/batch/round-tripping (`.txt` + `.rwlz`), Rain World node indexing, ASCII output, QA linter, real Rain World vanilla Outskirts (`world_su.txt` + `su-rooms/`) validation, live end-to-end `Rained.Console.exe` Drizzle rendering (`1400x800` PNG + geometry `.txt`), Lua 5.4 bridge syntax & IPC round-trip, `rained-cli`, and `rained-mcp` stdio protocol (both NDJSON and `Content-Length` framing).
