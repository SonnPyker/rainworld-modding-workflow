# Rained Level & Region Design Templates

Production-grade, **executable** library of Rain World room blueprints, `_settings.txt` atmosphere presets, and `world_XX.txt` macro-region archetypes — built for immediate use with [`rained-cli` / `rained-mcp`](../../../rained-mcp/README.md) and **Rained v2.5.1 + Drizzle**.

Every tile, material, prop, and Drizzle effect name in this library is verified against stock **Rained v2.5.1 + Drizzle `Data/`** (`68` materials, `1,656` tiles, `1,803` props, `119` effects), with **non-boxy sculpted silhouettes**, **3-layer L1/L2/L3 architectural parallax**, **valid shortcuts**, and **Video 07 shelter spawn-scan safety**.

---

## Directory Layout

```text
rained-design-templates/
├── README.md
├── rooms/                                   # 7 executable room blueprint packages
│   ├── 01-overgrown-garden-chamber/         # batch.json + settings-preset.txt + notes.md
│   ├── 02-monumental-gallery-hall/          # batch.json + settings-preset.txt + notes.md
│   ├── 03-bio-horror-corridor/              # batch.json + settings-preset.txt + notes.md
│   ├── 04-vertical-climb-shaft/             # batch.json + settings-preset.txt + notes.md
│   ├── 05-cozy-shelter-alcove/              # batch.json + settings-preset.txt + notes.md
│   ├── 06-karma-gate-approach/              # batch.json + settings-preset.txt + world-snippet.txt + notes.md
│   └── 07-diorama-arena-showcase/           # batch.json + settings-preset.txt + notes.md (sculpt + lightmap + preview verified!)
├── atmosphere-presets/                      # 6 copy-ready _settings.txt mood recipes
│   ├── 01-lush-overgrown-daylight_settings.txt
│   ├── 02-monumental-warm-gallery_settings.txt
│   ├── 03-dark-bio-horror-underbelly_settings.txt
│   ├── 04-high-altitude-windy-vista_settings.txt
│   ├── 05-submerged-cistern_settings.txt
│   └── 06-pre-rain-storm_settings.txt
└── region-archetypes/                       # 3 validated world_XX.txt + properties.txt topologies
    ├── 01-linear-progression-spine/         # world_ls.txt + properties.txt
    ├── 02-hub-and-spoke-gallery/            # world_hg.txt + properties.txt
    └── 03-interconnected-vertical-loop/     # world_vl.txt + properties.txt
```

---

## 1. Room Blueprints (`rooms/`)

| # | Blueprint | Rained Size | Playable Size | Cams | Nodes | Inspiration & Craft Highlights |
|---|---|---|---|---|---|---|
| `01` | [`01-overgrown-garden-chamber`](./rooms/01-overgrown-garden-chamber/notes.md) | `100 x 43` | `76 x 35` | 2 (horiz) | 2 exits, 1 den | Open canopy cleft, stepped `RainStone` terraces, shallow reflection basin (`waterLevel: 4`), twin waterfalls, L2 broken brick arcade + L3 aqueduct columns, `Fez Tree` & `Root Grass`/`Foliage` |
| `02` | [`02-monumental-gallery-hall`](./rooms/02-monumental-gallery-hall/notes.md) | `122 x 48` | `98 x 40` | 2 (horiz) | 4 exits | Vaulted 3-tier clerestory dome, stepped `Temple Floor` ceremonial plinth, `Faceless Idol` focal niche, 5-bay L2 colonnade + L3 monumental columns, mezzanine balconies |
| `03` | [`03-bio-horror-corridor`](./rooms/03-bio-horror-corridor/notes.md) | `100 x 43` | `76 x 35` | 2 (horiz) | 2 exits, 2 dens | Enclosed organo-industrial gut (`hasSunlight: false`), hanging `Dense Pipes` rib with high crawl duct + low catwalk over bilge basin (`waterLevel: 5`), `DaddyCorruption`, `DarkSlime`, `Exhaust Vent Open`, `Dyson Fan` |
| `04` | [`04-vertical-climb-shaft`](./rooms/04-vertical-climb-shaft/notes.md) | `76 x 86` | `52 x 78` | 2 (vert) | 2 exits, 1 den + 2-way shortcut loop | Asymmetric staggered cantilevered steel ledges with chamfered undersides, overlapping pole chains, sump water, **2-way East-wall shortcut bypass tube**, L2/L3 industrial scaffolding |
| `05` | [`05-cozy-shelter-alcove`](./rooms/05-cozy-shelter-alcove/notes.md) | `72 x 43` | `48 x 35` | 1 | 1 exit | Official `shelter gate E` (`5x5`, L1+L2) aligned with East exit, vaulted cozy sanctuary pod, **Video 07 column-major bottom-left spawn-scan verified** (zero freeze risk), `Bedframe` + `Fancy Crate` + storage shelf |
| `06` | [`06-karma-gate-approach`](./rooms/06-karma-gate-approach/notes.md) | `100 x 43` | `76 x 35` | 2 (horiz) | 2 exits | West-to-East biome transition (open sky stone -> fortified `GatePillar`/`Gate Scaffolding` threshold), compressing sightline into `GATE_XX_YY`, `FadePalette` camera blend + [`world-snippet.txt`](./rooms/06-karma-gate-approach/world-snippet.txt) |
| `07` | [`07-diorama-arena-showcase`](./rooms/07-diorama-arena-showcase/notes.md) | `74 x 44` | `70 x 40` | 1 (full screen) | 2 dens + 2-way shortcut | Master-craft single-screen Arena diorama built with `rained_room_sculpt` + `rained_room_edit_lightmap` + verified visually via `rained_room_preview`: vaulted sky breach, broken central brick aqueduct + `Colossal Wheel` centerpiece, 5 catenary ropes, 7 edge-aware effects, Chiaroscuro sunlight shafts |

### Quick Instantiation Workflow (CLI)

Every room blueprint follows the exact same 5-command loop (just match `--width`, `--height`, `--material`, and `--preset solid`):

```powershell
$CLI = "d:\Game\Rain-World-AnkerGames\rained-mcp\bin\rained-cli.js"
$TPL = "d:\Game\Rain-World-AnkerGames\modding-knowledge\templates\rained-design-templates\rooms"

# 1. Create blank solid base matching the blueprint's Rained source dimensions
node $CLI room create .\work\XX_G01.txt --width 100 --height 43 --preset solid --material Concrete

# 2. Apply the executable architectural blueprint
node $CLI room batch .\work\XX_G01.txt --ops-file "$TPL\01-overgrown-garden-chamber\batch.json"

# 3. Inspect layout visually in text (zero image tokens!)
node $CLI room ascii .\work\XX_G01.txt --layer composite --playable-only

# 4. Run QA linter (must be PASS, 0 errors)
node $CLI room lint .\work\XX_G01.txt

# 5. Render to Rain World game-ready .txt + 1400x800 screen PNG(s) via official Drizzle
node $CLI room render .\work\XX_G01.txt --out-dir .\mod\world\xx-rooms

# 6. Copy the matching atmosphere recipe beside the rendered room
Copy-Item "$TPL\01-overgrown-garden-chamber\settings-preset.txt" .\mod\world\xx-rooms\XX_G01_settings.txt
```

### Quick Instantiation Workflow (MCP Tools)

When working through Antigravity's workspace-local `rained` MCP server:
1. Call `rained_room_create` with `preset: "solid"` and the blueprint's `width`, `height`, and `defaultMaterial`.
2. Call `rained_room_batch` passing the parsed JSON array from `batch.json` as `operations`.
3. Call `rained_room_ascii` (`layer: "composite"`, `playableOnly: true`) and `rained_room_inspect` to verify geometry & Rain World node IDs.
4. Customize with extra `rained_room_batch` edits (carve extra alcoves, add custom tiles/props/effects, adjust exits).
5. Call `rained_room_lint` (optionally with `worldFile`) and `rained_room_render` to produce game-ready `.txt` + `_1.png.._N.png`.

---

## 2. Atmosphere Presets (`atmosphere-presets/`)

Drop-in `_settings.txt` mood templates grounded in Rain World `v1.11.8` DevTools keys & showcase workshop regions (`Rain_Garden`, `Raincord_100k_Gallery_Region`, `Metastasis`):

| Preset File | Palette / Fade | Mood & Key Atmosphere Stack |
|---|---|---|
| [`01-lush-overgrown-daylight_settings.txt`](./atmosphere-presets/01-lush-overgrown-daylight_settings.txt) | `13` → fade `0` | Sunlit botanical ruin (`FloodAndRain`, `Fog` + `Flies` + `LightBurn`, `DangleFruit`, `ButterflyA`, `AM_ENV-Woods.ogg`) |
| [`02-monumental-warm-gallery_settings.txt`](./atmosphere-presets/02-monumental-warm-gallery_settings.txt) | `6` → fade `8` | Clean museum-grade sunlit hall (ultra-low `Grime: 0.05`, volumetric `LightBeam`, warm `EffectColor1` key light) |
| [`03-dark-bio-horror-underbelly_settings.txt`](./atmosphere-presets/03-dark-bio-horror-underbelly_settings.txt) | `9` → fade `14` | Oppressive subterranean flesh/metal (`Darkness: 0.40`, `Fog: 0.50`, `Grime: 0.55`, `RumbleIntensity: 0.65`, `RedLight`, `AM_SUB-MysticCave2.ogg`) |
| [`04-high-altitude-windy-vista_settings.txt`](./atmosphere-presets/04-high-altitude-windy-vista_settings.txt) | `6` → fade `15` | High skyway vista (`Clouds: 0.75`, `SkyBloom`, `AboveCloudsView`, dual wind ambience) |
| [`05-submerged-cistern_settings.txt`](./atmosphere-presets/05-submerged-cistern_settings.txt) | `14` → fade `9` | Echoing waterlogged sewer/cistern (`CeilingDrips: 0.85`, `WaterViscosity`, `SO_WAT-OpenFlow.ogg` + `SO_WAT-LilDrips.ogg`) |
| [`06-pre-rain-storm_settings.txt`](./atmosphere-presets/06-pre-rain-storm_settings.txt) | `10` → fade `14` | Intense storm approach (`RainIntensity: 1`, `RumbleIntensity: 0.88`, `Clouds: 0.9`, active `Rain` room effect, heavy waves) |

---

## 3. Macro-Region Archetypes (`region-archetypes/`)

Complete, `rained-cli region validate`-verified `world_XX.txt` + `properties.txt` starters demonstrating balanced shelter cadence, landmarks, creature spawns/lineages, `BAT MIGRATION BLOCKAGES`, and Watcher-compatible `CONDITIONAL LINKS`:

| # | Archetype | Acronym | Rooms / Shelters / Gates | Topology Pattern |
|---|---|---|---|---|
| `01` | [`01-linear-progression-spine`](./region-archetypes/01-linear-progression-spine/world_ls.txt) | `LS` | 12 rooms / 2 shelters / 2 gates | Classic directional journey with a mid-region high/low split (`LS_V01` vs `LS_A04`), swarm room, lineage den, and native Watcher `Saint : REPLACEROOM` |
| `02` | [`02-hub-and-spoke-gallery`](./region-archetypes/02-hub-and-spoke-gallery/world_hg.txt) | `HG` | 13 rooms / 2 shelters / 1 gate | Central 4-exit monumental hub (`HG_HUB`) radiating to West Cloister, East Archive (+ `SCAVOUTPOST`), and Crown Belvedere ring loop |
| `03` | [`03-interconnected-vertical-loop`](./region-archetypes/03-interconnected-vertical-loop/world_vl.txt) | `VL` | 14 rooms / 3 shelters / 2 gates | Dual-tier cyclic biome (Upper Canopy + Visceral Underbelly joined by twin vertical shafts `VL_SHAFT_W`/`VL_SHAFT_E`), crimson `corruptionEffectColor`, `PERF_HEAVY` centerpiece, and `HIDEROOM` conditional link |

Validate any archetype (or your customized region):
```powershell
node d:\Game\Rain-World-AnkerGames\rained-mcp\bin\rained-cli.js region validate .\region-archetypes\01-linear-progression-spine\world_ls.txt
```
