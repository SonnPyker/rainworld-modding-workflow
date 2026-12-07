# 05 — Cozy Shelter Alcove (Video 06 `shelter gate` + Video 07 Safety-Verified)

## Overview & Specs
- **Rained Source Dimensions:** `72 x 43` (borders `12/3/12/5` → **Playable `48 x 35`**, 1 centered camera at `(1, 1)`)
- **Official Shelter Door Tile:** Places real **`shelter gate E`** (`5x5`, L1+L2, `Shelters` category) at root `(41, 22)`, creating the exact mechanical door recess for Rain World's animated `ShelterDoor` sprite!
- **Rain World Nodes:**
  - `Exit 0`: `(48, 22)` — Single East shelter exit (mouth `(44, 22)`, opens West into `shelter gate E` tunnel at `(43, 22)`).

## Strict Video 07 Spawn-Scan Safety Verification (Zero Freeze Guarantee)
Rain World computes shelter spawn coordinates whenever the player enters the shelter **or any adjacent room** using a **column-major bottom-left scan** (`x` left→right, `y` bottom→top):
1. **Single Entrance Only:** Contains strictly **1** `Room Entrance` (`Exit 0`), eliminating the multi-entrance inner-loop `break` hazard.
2. **Exact Raycast Trace from `(44, 22)`:**
   - Open neighbor check: `(43, 22)` is `Air` → scan direction = **West (`-x`)**.
   - `while` walk West along `y=22`: traverses `shelter gate E` tunnel (`43..39`) and pod (`38..25`) → stops cleanly at solid wall **`(24, 22)`** (well inside playable border `x >= 12`).
   - Not North-facing → skips secondary left turn.
   - `while` fall Down along `x=25`: traverses `22..25` → stops cleanly at solid floor **`(25, 26)`** (well inside playable border `y <= 37`).
   - **Guaranteed Wake/Spawn Cell:** `(25, 25)` inside the sheltered sleeping nook.
3. **100% Solid Perimeter:** Every outer buffer edge (`x=12`, `x=59`, `y=3`, `y=37`) is solid masonry — impossible for any raycast to clamp onto open border air and freeze!

## Cozy Architectural Details
- Vaulted stepped ceiling (`y=16..18`) with chamfered slopes (`slope_right_down` / `slope_left_down`) instead of a flat box.
- Storage shelf (`platform` at `x=32..37, y=21`) + climb pole + stocked `spear`/`rock` + recessed L2 living niche (`Bedframe`, `Fancy Crate`, `Vases A`, `Wire`) + `Inset Square Stone` floor pavers & subtle `Root Grass` moss.

## `world_XX.txt` Wiring
```text
ROOMS
XX_A02 : XX_A01, XX_S01
XX_S01 : XX_A02 : SHELTER
END ROOMS
```

## Instantiate & Render
```powershell
node rained-mcp/bin/rained-cli.js room create ./XX_S01.txt --width 72 --height 43 --preset solid --material Concrete
node rained-mcp/bin/rained-cli.js room batch ./XX_S01.txt --ops-file modding-knowledge/templates/rained-design-templates/rooms/05-cozy-shelter-alcove/batch.json
node rained-mcp/bin/rained-cli.js room ascii ./XX_S01.txt --layer 1 --playable-only
node rained-mcp/bin/rained-cli.js room lint ./XX_S01.txt
node rained-mcp/bin/rained-cli.js room render ./XX_S01.txt --out-dir ./rendered
```
Copy `settings-preset.txt` beside your rendered output as `XX_S01_settings.txt`.
