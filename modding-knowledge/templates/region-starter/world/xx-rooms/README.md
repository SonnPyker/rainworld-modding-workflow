# `world/xx-rooms/`

Place your Drizzle-rendered room files here (exported from Rained v2.5.1 or `rained-cli render`):

- `xx_a01.txt` + `xx_a01_1.png` (.. `_N.png` for multi-camera rooms) + `xx_a01_settings.txt`
- `xx_s01.txt` + `xx_s01_1.png` + `xx_s01_settings.txt` (Shelter room — remember shelter tiles + column-major spawn check!)
- `xx_a02.txt` + `xx_a02_1.png` + `xx_a02_settings.txt`

Rules:
1. Every room filename MUST begin with your lowercase region acronym (`xx_`).
2. Keep room entrance counts & row-major (top-to-bottom, left-to-right) order in sync with `world/xx/world_xx.txt`.
3. Also add a blank placeholder `world/xx/map_xx.png` (or export your real region map via DevTools Map Editor).
