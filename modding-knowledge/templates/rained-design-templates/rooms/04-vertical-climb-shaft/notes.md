# 04 — Vertical Climb Shaft (2-Screen Chimney & Bypass Loop)

## Overview & Specs
- **Rained Source Dimensions:** `76 x 86` (borders `12/3/12/5` → **Playable `52 x 78`**, 2 stacked vertical cameras at `(3, 2)` & `(3, 44)`)
- **Biome Mood:** Towering industrial elevator/chimney shaft with cantilevered steel gantries, staggered climbing lines, shallow drainage sump (`waterLevel: 3`), and a 2-way East-wall shortcut bypass tube!
- **Rain World Nodes (exact row-major order):**
  - `Exit 0`: `(15, 14)` — Upper-West exit (mouth `(18, 14)`)
  - `Exit 1`: `(15, 72)` — Lower-West exit (mouth `(18, 72)`)
  - `Den 2`: `(15, 42)` — Mid-shaft West creature den (mouth `(18, 42)`)
  - **Internal 2-Way Shortcut Loop:** `(57, 61)` ↔ `(57, 22)` inside the East steel bulkhead — gives skilled players or fleeing predators a fast vertical bypass!

## Spatial & Climbing Craft
- **Staggered Asymmetric Ledges (Every 8–10 Tiles):** Cantilevered steel balconies alternate West → East → West → Mid-bridge → East → Upper crown, each undercut with underside slopes (`slope_right_down` / `slope_left_down`) so jump arcs never snag on flat corners.
- **Continuous Skilled Pole Chains:** Overlapping vertical poles (`x=37`, `x=45`, `x=31`, `x=39`) plus horizontal grab bars (`y=59`, `y=49`, `y=30`) let Slugcat chain climbs rapidly without stalling.
- **L2/L3 Industrial Parallax:** L2 horizontal `Scaffolding` / `Dense Pipes` cross-girders + twin `Exhaust Vent Closed` turbines; L3 twin full-height `Dense Pipes` crane masts + `CogA3` wheel & hanging `Large Chain` / `Bike Chain` props.
- **Vertical Palette Gradient:** `FadePalette: 14, 0.1, 0.35` shifts Camera 0 (airy upper shaft) into darker industrial shadow at Camera 1 (sump bottom).

## Instantiate & Render
```powershell
node rained-mcp/bin/rained-cli.js room create ./XX_V01.txt --width 76 --height 86 --preset solid --material Steel
node rained-mcp/bin/rained-cli.js room batch ./XX_V01.txt --ops-file modding-knowledge/templates/rained-design-templates/rooms/04-vertical-climb-shaft/batch.json
node rained-mcp/bin/rained-cli.js room ascii ./XX_V01.txt --layer 1 --playable-only
node rained-mcp/bin/rained-cli.js room lint ./XX_V01.txt
node rained-mcp/bin/rained-cli.js room render ./XX_V01.txt --out-dir ./rendered
```
Copy `settings-preset.txt` beside your rendered output as `XX_V01_settings.txt`.
