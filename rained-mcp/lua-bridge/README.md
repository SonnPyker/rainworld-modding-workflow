# Rained Live Editor Bridge (`rained_mcp_bridge.lua`)

Non-invasive Lua autoload script (Bridge v2.0, verified against **Rained v2.5.1 / Lua API v4.4.1**) that lets `rained-cli`, `rained-mcp`, and the Interactive Web Workbench inspect, sync, and edit a **live running `Rained.exe` GUI session** with full **Ctrl+Z** undo support and user-to-agent review pins.

## Where Rained v2.5.1 Loads Autoload Scripts (Source-Verified)

Verified directly from `rained/src/Rained/Boot.cs`, `LuaScripting/LuaInterface.cs`, and `rained_v2.5.1_win-x64/scripts/init.lua`:

1. At startup (unless `--no-autoloads` is passed), Rained executes `<ScriptsPath>/init.lua`.
2. Shipped `scripts/init.lua` calls `autorequire("autoload", true)`, which recursively loads every `.lua` file under `<ScriptsPath>/autoload/` in alphabetical order.
3. `<ScriptsPath>` depends on how the Rained binary was built (`AssemblyMetadataAttribute("UserFilesPath")`):
   - **Portable Windows zip (`rained_v2.5.1_win-x64`, `UserFilesPath=[asm]`)** — verified in this workspace:
     `d:\Game\Rain-World-AnkerGames\rained_v2.5.1_win-x64\scripts\autoload\rained_mcp_bridge.lua`
   - **Windows installer (`UserFilesPath=[winappdata]`)**:
     `%APPDATA%\rained\scripts\autoload\rained_mcp_bridge.lua`
   - **Linux / XDG (`UserFilesPath=[xdg]`)**:
     `${XDG_CONFIG_HOME:-~/.config}/rained/scripts/autoload/rained_mcp_bridge.lua`
   - **CLI override**: `--app-data <path>` redirects `AppDataPath`, `ConfigPath`, `ScriptsPath`, `LogsPath`, **and** `AssetsPath` (so `--app-data` requires an `assets/` folder under `<path>` too).
4. **Single-instance launch behavior**: Running `Rained.exe <room.txt>` forwards the file to an already-running GUI instance automatically unless `--new-instance` (`-n`) is passed.

## Installation (Non-Invasive)

Never modify Rained's source repo. Copy the standalone bridge file into your Rained binary's `scripts/autoload/` directory (or verify installation status with `checkBridgeInstall()` / `rained_bridge_launch`):

```powershell
Copy-Item "d:\Game\Rain-World-AnkerGames\rained-mcp\lua-bridge\rained_mcp_bridge.lua" `
          "d:\Game\Rain-World-AnkerGames\rained_v2.5.1_win-x64\scripts\autoload\rained_mcp_bridge.lua"
```

Then launch (or restart) `Rained.exe`. You will see `[rained-mcp-bridge] Live IPC bridge v2.0 initialized at ...` in Rained's log window, and four **MCP Bridge** commands will appear under **Edit**.

## How It Works

- Uses Rained's official `rained.onUpdate(dt)` callback in GUI mode (automatically disabled in `--render` / `--script` batch mode via `rained.isBatchMode()`).
- Uses a local file IPC directory (`RAINED_BRIDGE_DIR` env var, defaulting to `<TEMP>/rained-mcp-bridge`):
  - `requests/*.json` — polled every 100ms by Rained GUI
  - `responses/<id>.json` — atomic JSON command replies
  - `events/*.json` — user-triggered events & review pins emitted from Rained GUI menu actions
  - `status.json` — live heartbeat refreshed every 2 seconds
- All mutating commands wrap edits in `rained.history.beginChange(...)` / `rained.history.endChange()` so every AI edit supports normal **Ctrl+Z** undo.

## Coordinate Conventions (Rained Lua API v4.4.1)

- **Cells & Effect Matrices**: 0-based tile coordinates `(x, y)` in `[0, width-1] x [0, height-1]`.
- **Layers**: 1-based (`1` = foreground, `2` = midground, `3` = background).
- **Cameras / Effects / Props Indices**: 1-based (`1..N`).
- **Props**: tile units (`centerX`, `centerY`, `width`, `height`, or 4 `{x, y}` quad vertices; 1 tile = `rained.level.cellSize` = 20 screen px).
- **View**: `viewX` / `viewY` are viewport top-left world pixels; `focus_cell` converts 0-based tile `(x, y)` to centered viewport coordinates automatically.

## Supported Bridge Commands

### Session & Inspection
- `ping` — Verify live Rained GUI responsiveness and bridge version
- `status` — List open tabs, active level stats, and viewport/palette state
- `open_level` — Open a `.txt` or `.rwlz` level file (`{ filePath, noHistory? }`)
- `reload_level` — Reload the active (or specified) level cleanly from disk without duplicating tabs, preserving viewport pan/zoom (`{ filePath?, preserveView? }`)
- `new_level` — Create and open a new blank level (`{ width?, height?, filePath? }`)
- `save_level` — Save the active level to disk (`{ path?, noOpen?, noHistory? }`)
- `get_level_summary` — Return live unsaved state: dimensions, borders, env, cameras, effects + options, props sample (`propSampleLimit`), view state, and optional `slice: { x1, y1, x2, y2, layer }` cell dump

### Live Undoable Editing
- `set_cells` — Batch edit geometry, materials, and cell objects (`{ cells: [{ x, y, layer?, geo?, material?, setObjects?, addObjects?, removeObjects? }] }`)
- `place_tile` / `delete_tile` — Place or delete tiles live
- `add_camera` — Add a camera (`{ x, y }`)
- `set_env` — Update `defaultMedium`, `hasSunlight`, `hasWater`, `waterLevel`, `isWaterInFront`, `tileSeed`
- `add_effect` — Add an installed effect with optional `options`, `fill`, or `rect: { x1, y1, x2, y2, value }`
- `paint_effect_rect` — Paint an effect matrix rectangle (`{ index | name, x1, y1, x2, y2, value, createIfMissing? }`)
- `remove_effect` — Remove an effect by `index` or `name` (`{ index | name, all? }`)
- `add_prop` — Place a prop using center/size (`{ name, x, y, width, height, rotation?, depthOffset?, variation?, renderTime?, ... }`) or 4-vertex `quad`
- `remove_prop` — Remove a prop by `index` or `name` (`{ index | name, all? }`)
- `batch` — Execute an ordered list of sub-commands in one IPC round-trip (`{ commands: [{ command, args }], stopOnError? }`)

### Viewport & UI
- `set_view` — Pan/zoom viewport, switch `workLayer`, toggle `geoLayer1..3`, or audition `palette1`/`palette2`/`paletteMix` live
- `focus_cell` — Pan viewport to center on tile `(x, y)` with optional `zoom` and `workLayer`
- `alert` — Show a notification toast inside Rained

## In-Rained Menu Commands (`Edit > ...`)

- **MCP Bridge: Show Status** — Displays the active bridge directory toast.
- **MCP Bridge: Save & Notify Agent** — Saves the active level and writes a `user_saved` event JSON into `<bridgeDir>/events/`.
- **MCP Bridge: Drop Review Pin at View Center** — Computes the center tile `(x, y)` and `workLayer`, writes a `user_pin` event JSON into `<bridgeDir>/events/`, and alerts the user. Import directly into `.workflow/feedback.json` via `manageFeedbackPins(..., { action: 'import_bridge' })`.
- **MCP Bridge: Reload Active Room From Disk** — Reloads the active level from disk after AI edits while keeping the current viewport position.
