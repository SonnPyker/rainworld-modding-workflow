# `mod/atlases/`

Place standalone PNG textures here (no `.txt` atlas manifest needed when loading via `Futile.atlasManager.LoadImage(...)`):

- `MyVariantCrest.png` — loaded by `VariantGraphics.EnsureAtlasLoaded()` as `"atlases/MyVariantCrest"`. If absent, falls back safely to vanilla `"Circle20"`.
- If enabling `#if HAS_FISOBS`, place a square sandbox icon PNG at `mod/icon_MyVariant.png` (matching `SimpleIcon("icon_MyVariant", Color.white)`).
