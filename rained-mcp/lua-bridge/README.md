# Rained Live Editor Bridge (`rained_mcp_bridge.lua`)

Optional non-invasive Lua autoload script that lets `rained-cli` and `rained-mcp` inspect and control a **live running `Rained.exe` GUI session** (open rooms, edit cells/tiles/cameras/water with undo history, pan/zoom the viewport, and save).

## Installation (Non-Invasive)

Do **not** modify Rained's source repository. Instead, copy the standalone Lua file into your Rained binary's `scripts/autoload/` folder:

```powershell
Copy-Item "d:\Game\Rain-World-AnkerGames\rained-mcp\lua-bridge\rained_mcp_bridge.lua" `
          "d:\Game\Rain-World-AnkerGames\rained_v2.5.1_win-x64\scripts\autoload\rained_mcp_bridge.lua"
```

Then launch (or restart) `Rained.exe`. You will see `[rained-mcp-bridge] Live IPC bridge initialized at ...` in Rained's log window, and **Edit > MCP Bridge: Show Status** will appear in Rained's command menu.

## How It Works

- Uses Rained's official `rained.onUpdate(dt)` callback in GUI mode (automatically disabled in `--render` / `--script` batch mode via `rained.isBatchMode()`).
- Polls `<bridgeDir>/requests/*.json` every 100ms (default `<TEMP>/rained-mcp-bridge`, overridable with the `RAINED_BRIDGE_DIR` environment variable).
- Wraps all edits in `rained.history.beginChange()` / `rained.history.endChange()` so every AI edit supports normal **Ctrl+Z** undo in Rained!
- Writes atomic responses to `<bridgeDir>/responses/<id>.json` and updates `<bridgeDir>/status.json` every 2 seconds.

## Supported Bridge Commands

- `ping` — Verify live Rained GUI responsiveness
- `status` — List open tabs, active level info, and viewport state
- `open_level` — Open a `.txt` or `.rwlz` level file in Rained
- `new_level` — Create and open a new blank level
- `save_level` — Save the active level to disk
- `set_cells` — Batch edit geometry, materials, and cell objects (undoable)
- `place_tile` / `delete_tile` — Place or delete tiles live (undoable)
- `add_camera` — Add a camera to the active level (undoable)
- `set_env` — Toggle sunlight, water, water level, tile seed (undoable)
- `set_view` — Pan/zoom Rained's viewport or change `workLayer`
- `alert` — Show a notification toast inside Rained
