# 03 — Bio-Horror Industrial Corridor (`Metastasis`-Inspired)

## Overview & Specs
- **Rained Source Dimensions:** `100 x 43` (borders `12/3/12/5` → **Playable `76 x 35`**, 2 cameras at `(1, 1)` & `(29, 1)`)
- **Biome Mood:** Dark enclosed subterranean organo-industrial gut (`hasSunlight: false`, heavy `Grime: 0.52`, oppressive `Darkness` + `Fog` + high `RumbleIntensity: 0.62`).
- **Rain World Nodes (exact row-major order):**
  - `Exit 0`: `(86, 24)` — East bulkhead exit (mouth `(83, 24)`)
  - `Exit 1`: `(13, 26)` — West bulkhead exit (mouth `(16, 26)`)
  - `Den 2`: `(66, 6)` — Ceiling visceral vent den (mouth `(66, 9)`, opens down)
  - `Den 3`: `(29, 33)` — Floor bilge den (mouth `(29, 30)`, opens up)

## Spatial & Atmospheric Craft
- **Asymmetric Compression & Release:** Starts in a cramped entry choke (`y=15..29`), forces a high/low split around a bloated `Dense Pipes` hanging rib (`x=40..53, y=17..20`) with a narrow **upper crawl duct** (`x=37..56, y=13..15`) vs a treacherous **catwalk over toxic bilge water** (`waterLevel: 5`, `x=35..58`), then opens into a taller vertical boiler cavity (`x=57..75, y=10..31`) guarded by a ceiling den!
- **Industrial-Organic Fusion:** `Exhaust Vent Open`, `Dyson Fan`, `Round Exhaust Closed`, `Big Metal Marked`, `CogA2`, `Broken Fuel Hose`, `Fat Hose`, and `Cabinet Beast` layered beneath `DaddyCorruption`, `DarkSlime`, `Rust`, `Wires`, and `Erode`.
- **Two-Layer Hazard Readability:** Even with heavy darkness and grime, L1 catwalk silhouettes (`platform` + `add_beam` poles) stand cleanly in front of darker L2 cavities and L3 `Dense Pipes` / `Scaffolding`.

## Instantiate & Render
```powershell
node rained-mcp/bin/rained-cli.js room create ./XX_B01.txt --width 100 --height 43 --preset solid --material BigMetal
node rained-mcp/bin/rained-cli.js room batch ./XX_B01.txt --ops-file modding-knowledge/templates/rained-design-templates/rooms/03-bio-horror-corridor/batch.json
node rained-mcp/bin/rained-cli.js room ascii ./XX_B01.txt --layer composite --playable-only
node rained-mcp/bin/rained-cli.js room lint ./XX_B01.txt
node rained-mcp/bin/rained-cli.js room render ./XX_B01.txt --out-dir ./rendered
```
Copy `settings-preset.txt` beside your rendered output as `XX_B01_settings.txt`.

## Customization Points
- In `properties.txt`, add `corruptionEffectColor: 1, 0, 0` and `corruptionEyeColor: 1, 0, 0` (exact Metastasis crimson rot trick!) to turn `DaddyCorruption` tendrils blood-red.
- Populate Dens `2` and `3` in `world_XX.txt` with `BigSpider`, `SpitterSpider`, `Black` (lizard), or `Centipede`.
