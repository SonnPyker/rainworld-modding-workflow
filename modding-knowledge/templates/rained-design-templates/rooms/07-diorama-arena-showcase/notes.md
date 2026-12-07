# 07 — Diorama Arena Showcase (`74 x 44` -> `70 x 40` Single Camera)

- **Inspiration**: 35 Vanilla Rain World Arenas + `Rain_Garden` & `Raincord_100k_Gallery_Region` visual benchmarks.
- **Dimensions**: `74 x 44` tiles (`bufferTiles: {left: 2, top: 2, right: 2, bot: 2}`), **1 camera at `(2, 2)`** (`1400 x 800` px edge-to-edge with zero border clipping).
- **Environmental Craft Highlights**:
  - **Sculpted Silhouette**: Asymmetric stepped `RainStone` / `Concrete` diorama borders, arched collapsed ceiling breach (`flat_vault`), central broken brick aqueduct pier (`brokenGapY1: 13, brokenGapY2: 26`), eroded edges with auto-slopes.
  - **Focal Centerpiece**: Giant `Colossal Wheel` (`depth 15`) framed cleanly behind the broken central brick pier & `Arch 1 Prop`, flanked by `Head Statue`, `Fan Cage`, `big wall vent open`, and `WA BgPillar` distant skyline towers.
  - **3-Tier Combat & Escape Loop**: Flanking creature/player dens (`x=7` & `x=66`), an underground 2-way cross-arena shortcut tunnel `(17,35) <-> (56,34)` preventing corner traps, 3 tiers of platforms & beams (`45+` climbable pole cells), and shallow reflection pool (`waterLevel: 6`).
  - **Edge-Aware Dressing & Chiaroscuro**: 7 edge-hugging effects (`Root Grass`, `Foliage`, `Ivy`, `Hang Roots`, `Slime`, `Erode` + `Chaotic Stone` patches, `Rust`), 5 catenary hanging ropes (`Wire`, `ThickWire`, `Large Chain`, `Fuel Hose`, `Wire Bunch`), and cast-offset-compensated `sun_shaft` + `overhang_shadow` + `dapple` lightmap!
- **Instantiation (CLI)**:
  ```powershell
  $CLI = "d:\Game\Rain-World-AnkerGames\rained-mcp\bin\rained-cli.js"
  $DIR = "d:\Game\Rain-World-AnkerGames\modding-knowledge\templates\rained-design-templates\rooms\07-diorama-arena-showcase"
  node $CLI room create .\AR_AQUEDUCT.txt --width 74 --height 44 --preset solid --material Concrete
  node $CLI room batch .\AR_AQUEDUCT.txt --ops-file "$DIR\batch.json"
  node $CLI room lint .\AR_AQUEDUCT.txt
  node $CLI room render .\AR_AQUEDUCT.txt --out-dir .\rendered
  node $CLI room preview .\rendered\AR_AQUEDUCT_1.png --palette 0 --fade-palette 18 --fade-strength 0.28 --effect-a 7 --effect-b 6
  ```
