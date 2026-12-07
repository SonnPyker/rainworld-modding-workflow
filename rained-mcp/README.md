# rained-mcp — CLI & MCP Server for Rained Level Editor

Standalone, zero-dependency **Node.js (v22+/v24+)** CLI (`rained-cli`) and Model Context Protocol stdio server (`rained-mcp`) for inspecting, creating, editing, visualizing, validating, and rendering Rain World rooms & regions with **Rained v2.5.1** and **Drizzle**.

> **Non-invasive by design:** Never modifies `rained/` source code or `rained_v2.5.1_win-x64/` binaries.

---

## Architecture

```text
rained-mcp/
├── bin/
│   ├── rained-cli.js           # CLI entry point (--json + pretty output)
│   └── rained-mcp.js           # MCP JSON-RPC 2.0 stdio server (NDJSON + Content-Length)
├── data/
│   └── effects-builtin.json    # Official Drizzle effects metadata (exported from Rained)
├── lua-bridge/
│   ├── rained_mcp_bridge.lua   # Optional non-invasive Rained GUI autoload bridge
│   └── README.md               # Copy-install guide for live GUI control
├── src/
│   ├── config.js               # Auto-discovery of Rained, assets, Drizzle Data, Rain World
│   ├── lingo/                  # Single-pass Lingo parser & Drizzle serializer
│   ├── png.js                  # Pure-Node PNG encoder/decoder (Grayscale/RGB/RGBA) & lightmaps
│   ├── rwlz.js                 # Pure-Node ZIP reader/writer for .rwlz level archives
│   ├── catalog/                # Materials (60+), Tiles, Props, Effects discovery & search
│   ├── level/                  # Model, .txt/.rwlz format (\r endings!), Rain World node indexer,
│   │                           # ASCII visualizer, QA linter, rendered parser, lightmap.js, sculpt.js
│   ├── render/                 # drizzle.js (Rained.Console.exe) & preview.js (true-color LUT)
│   ├── region/                 # world_XX.txt, properties.txt, map_XX.txt, locks.txt tools
│   ├── bridge/client.js        # Atomic file-queue IPC client for Live Rained GUI
│   ├── tools/index.js          # Shared 24-tool registry + JSON Schemas (CLI & MCP)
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

# Visualize room geometry as ASCII (no image tokens needed!)
node d:\Game\Rain-World-AnkerGames\rained-mcp\bin\rained-cli.js room ascii .\XX_A01.txt --playable-only

# Lint room (and optionally cross-check against world_XX.txt)
node d:\Game\Rain-World-AnkerGames\rained-mcp\bin\rained-cli.js room lint .\XX_A01.txt --world .\world_xx.txt

# Render to game-ready Rain World .txt + 1400x800 screen PNG(s) via Rained.Console.exe
node d:\Game\Rain-World-AnkerGames\rained-mcp\bin\rained-cli.js room render .\XX_A01.txt --out-dir .\rendered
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

## MCP Tools (21 Tools)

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
| QA & Render | `rained_room_lint` | Lint cameras, shortcuts, tile integrity, lightmap, catalog, and `world_XX.txt` parity |
| QA & Render | `rained_room_render` | Run official `Rained.Console.exe --render` and verify output `.txt` + screen PNGs |
| Region | `rained_region_world_inspect` | Parse `world_XX.txt` rooms, shelters, gates, creatures, conditional links |
| Region | `rained_region_world_edit` | Init/upsert/remove rooms, connect rooms, add spawns/lineages/conditional links/bat blockages |
| Region | `rained_region_validate` | Validate world link graph + verify entrance-index parity against all room files in `roomsDir` |
| Region | `rained_region_file` | Inspect/edit `properties.txt`, `map_XX.txt`, and `gates/locks.txt` |
| Live Bridge | `rained_bridge_status` | Check if a live `Rained.exe` GUI session is listening |
| Live Bridge | `rained_bridge_send` | Send undoable live commands to running `Rained.exe` via `lua-bridge/rained_mcp_bridge.lua` |

---

## Testing

```powershell
npm --prefix d:\Game\Rain-World-AnkerGames\rained-mcp test
```

Covers: Lingo parser, catalog loading (built-in + custom Data dir), room creation/editing/batch/round-tripping (`.txt` + `.rwlz`), Rain World node indexing, ASCII output, QA linter, real Rain World vanilla Outskirts (`world_su.txt` + `su-rooms/`) validation, live end-to-end `Rained.Console.exe` Drizzle rendering (`1400x800` PNG + geometry `.txt`), Lua 5.4 bridge syntax & IPC round-trip, `rained-cli`, and `rained-mcp` stdio protocol (both NDJSON and `Content-Length` framing).
