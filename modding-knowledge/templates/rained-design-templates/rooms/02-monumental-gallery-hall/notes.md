# 02 — Monumental Gallery Hall (`Raincord_100k_Gallery_Region`-Inspired)

## Overview & Specs
- **Rained Source Dimensions:** `122 x 48` (borders `12/3/12/5` → **Playable `98 x 40`** panoramic 2-screen hall)
- **Camera Layout:** 2 balanced widescreen cameras at `(1, 4)` and `(51, 4)` cleanly straddling the central hero dais.
- **Rain World Nodes (exact row-major order):**
  - `Exit 0`: `(14, 22)` — West upper mezzanine (mouth `(17, 22)`)
  - `Exit 1`: `(107, 22)` — East upper mezzanine (mouth `(104, 22)`)
  - `Exit 2`: `(14, 35)` — West lower colonnade (mouth `(17, 35)`)
  - `Exit 3`: `(107, 35)` — East lower colonnade (mouth `(104, 35)`)

## Architectural & Composition Principles
- **Vaulted Clerestory Silhouette:** Three-tiered ceiling rise (`y=15` side wings → `y=11` inner gallery → `y=7` central dome) with chamfered ceiling slopes (`slope_right_down` / `slope_left_down`) and a central `Gate Scaffolding Lamp` lantern crown.
- **Hero Focal Niche (`x=55..66, y=9..34`):** Deep L2 cutout behind a stepped ceremonial `Temple Floor` plinth (`x=50..71`), framing a `Faceless Idol` flanked by twin `Incense Burners` and a vertical `LightBeam` shaft in `settings-preset.txt`. Ideal spot for swapping in a custom `CustomDecal` mural or `DataPearl` showcase!
- **Multi-Layer Colonnade Rhythm:** 5 rhythmic L2 arched bays separated by heavy `Temple Pattern Wall` piers (`x=35..39` & `x=82..86`), backed by 4 monumental L3 `Tiled Stone` columns + continuous entablature lintel (`y=13..15`).
- **4-Way Hub Connectivity:** Upper mezzanine walkways (`y=24` & `y=20`) linked by 4 full-height vertical climb poles + horizontal transition bars allow fast traversal across all 4 exits.

## Instantiate & Render
```powershell
node rained-mcp/bin/rained-cli.js room create ./XX_H01.txt --width 122 --height 48 --preset solid --material "Temple Stone"
node rained-mcp/bin/rained-cli.js room batch ./XX_H01.txt --ops-file modding-knowledge/templates/rained-design-templates/rooms/02-monumental-gallery-hall/batch.json
node rained-mcp/bin/rained-cli.js room ascii ./XX_H01.txt --layer composite --playable-only
node rained-mcp/bin/rained-cli.js room lint ./XX_H01.txt
node rained-mcp/bin/rained-cli.js room render ./XX_H01.txt --out-dir ./rendered
```
Copy `settings-preset.txt` beside your rendered output as `XX_H01_settings.txt`.

## Customization Points
- Replace `Faceless Idol` with your custom landmark prop or remove it to leave a clean wall for a `CustomDecal` fresco (see `02-biome-study-raincord-100k-gallery.md`).
- Close unused exits by replacing `build_shortcut` calls with solid masonry if you want a 2-exit or 3-exit showcase room.
