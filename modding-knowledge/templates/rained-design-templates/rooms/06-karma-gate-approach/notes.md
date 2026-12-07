# 06 — Karma Gate Approach Chamber (Biome Transition & Sightline Framing)

## Overview & Specs
- **Rained Source Dimensions:** `100 x 43` (borders `12/3/12/5` → **Playable `76 x 35`**, 2 panoramic cameras at `(1, 1)` & `(29, 1)`)
- **Purpose:** Scenic transition chamber leading from your region's main biome (West, Camera 0) across a misty causeway bridge into the fortified Karma Gate threshold `GATE_XX_YY` (East, Camera 1).
- **Rain World Nodes (exact row-major order):**
  - `Exit 0`: `(13, 27)` — West entry from region room (`XX_A04`, mouth `(16, 27)`)
  - `Exit 1`: `(86, 27)` — East entry directly into `GATE_XX_YY` (mouth `(83, 27)`)

## Visual Storytelling & Biome-Transition Craft
- **West-to-East Material Gradient:** Transitions naturally from weathered organic `RainStone` + `Big3DTile` + `Root Grass` + `AlienPlant` under an open sky (`x=20..45`) across a `platform` viaduct bridge (`x=36..52`) into monumental `BigMetal`/`Steel` fortifications (`GatePillar`, `Gate Scaffolding`, `Gate Scaffolding Lamp`, `Big Metal Marked`, `Rust`, `Rubble`).
- **Compressing Sightline:** Ceiling steps down dramatically (`y=3` sky → `y=15` outer lintel → `y=18` inner gate hood) with `slope_left_down` chamfers, funneling the player's eye straight into the Karma Gate pipe on the right.
- **2-Camera `FadePalette` Transition:** `settings-preset.txt` uses `FadePalette: 0, 0.05, 0.55` — Camera 0 stays 95% in your home region palette (`Palette: 13`), while Camera 1 blends 55% toward the neighboring region's palette (`0` Outskirts), signaling the biome shift before the player even steps into the gate!
- **Ready-to-Use Gate Wiring:** See `world-snippet.txt` for exact `world_XX.txt`, `modify/world/SU/world_SU.txt` (`[MERGE]`/`[ENDMERGE]`), and `modify/world/gates/locks.txt` (`[ADD]GATE_XX_SU : 3 : 2`).

## Instantiate & Render
```powershell
node rained-mcp/bin/rained-cli.js room create ./XX_G01.txt --width 100 --height 43 --preset solid --material Concrete
node rained-mcp/bin/rained-cli.js room batch ./XX_G01.txt --ops-file modding-knowledge/templates/rained-design-templates/rooms/06-karma-gate-approach/batch.json
node rained-mcp/bin/rained-cli.js room ascii ./XX_G01.txt --layer composite --playable-only
node rained-mcp/bin/rained-cli.js room lint ./XX_G01.txt
node rained-mcp/bin/rained-cli.js room render ./XX_G01.txt --out-dir ./rendered
```
Copy `settings-preset.txt` beside your rendered output as `XX_G01_settings.txt`.
