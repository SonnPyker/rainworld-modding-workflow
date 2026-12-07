# 01 — Overgrown Garden Chamber (`Rain_Garden`-Inspired)

## Overview & Specs
- **Rained Source Dimensions:** `100 x 43` (borders `12/3/12/5` → **Playable `76 x 35`**, 2 panoramic cameras at `(1, 1)` & `(29, 1)`)
- **Biome Mood:** Lush sunlit botanical ruin with overhanging canopy cleft, stepped stone terraces, shallow central reflection basin (`waterLevel: 4`), and mossy aqueduct backdrop.
- **Rain World Nodes (exact row-major order):**
  - `Exit 0`: `(86, 23)` — East high garden terrace (mouth `(83, 23)`, opens left)
  - `Exit 1`: `(13, 26)` — West terrace (mouth `(16, 26)`, opens right)
  - `Den 2`: `(22, 16)` — Canopy overhang den (mouth `(25, 16)`, opens right)

## Architectural & Layer Craft (Why It Doesn't Look Boxy)
- **Asymmetric Canopy & Sky Opening (`x=27..72, y=3..13`):** Both L1 & L2 open upward to let sunlight sweep diagonally (`lightAngle: 148°`) into the basin, framed by sloped overhangs (`slope_right_down` / `slope_left_down`) and `Stalagtite` accents.
- **3-Route Movement Flow:** High pole-and-platform canopy traverse (`y=16..22`), mid-level stepping-stone island (`x=46..51, y=31`), and low water-basin route (`y=33..34`) with twin waterfalls (`waterfall` objects) and a batfly `hive`.
- **L1 / L2 / L3 Depth Separation:**
  - **L1:** Sculpted `RainStone` & `Bricks` terraces with `Big3DTile`, `Big3DWideTile`, `Square Stone`, `Inset Square Stone`.
  - **L2:** Broken brick arcade piers (`x=29..32` & `x=65..69`) with a fractured lintel arch (`x=43..55` gap).
  - **L3:** Distant silhouetted aqueduct columns (`x=39..42`, `x=57..60`) capped by a `Tiled Stone` crossbeam.
- **Organic Dressing Stack:** `Fez Tree` + `AlienPlant` + `ComplexLeaves10x10` + `WallFlower` + `Moss Hang` + `Root Grass` / `Hang Roots` / `Foliage` / `Slime` / `Erode` (40% gentle stone weathering).

## Instantiate & Render
```powershell
node rained-mcp/bin/rained-cli.js room create ./XX_G01.txt --width 100 --height 43 --preset solid --material Concrete
node rained-mcp/bin/rained-cli.js room batch ./XX_G01.txt --ops-file modding-knowledge/templates/rained-design-templates/rooms/01-overgrown-garden-chamber/batch.json
node rained-mcp/bin/rained-cli.js room ascii ./XX_G01.txt --layer composite --playable-only
node rained-mcp/bin/rained-cli.js room lint ./XX_G01.txt
node rained-mcp/bin/rained-cli.js room render ./XX_G01.txt --out-dir ./rendered
```
Copy `settings-preset.txt` beside your rendered output as `XX_G01_settings.txt`.

## Customization Points
- Swap `Palette: 13` in `settings-preset.txt` to `0` (Outskirts daylight), `12` (verdant), or your custom region palette ID.
- Adjust `waterLevel` (`4` → `-1` to drain basin into a sunken fern garden, or `7` for a swim crossing).
- Add a 3rd exit on the bottom-right terrace if turning this chamber into a 3-way garden junction.
