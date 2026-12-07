# Creature Variant CWT Starter (`v1.11.8` Dual-Mode)

Production-grade starter template for **Tier-1 / Tier-2 vanilla creature variants** distilled from REA inspection of [`Kiwis_Creatures`](../../mod-case-studies/02-kiwis-creatures-code-patterns.md).

## Dual-Mode Architecture (Compiles Standalone Out of the Box!)

1. **Default Standalone Mode (Zero External Mod DLLs)**:
   - Builds cleanly against local Rain World `v1.11.8` DLLs (`0 warnings, 0 errors`) without requiring `Fisobs.dll`.
   - Activates variants via `{MyVariant:1}` tags in `world_XX.txt` (`Pink-{MyVariant:1}`) **or** zero-conflict deterministic natural spawn rolls (`EntityID.RandomSeed` in `On.AbstractCreature.ctor`).
   - Uses `ConditionalWeakTable<AbstractCreature, Data>` and `ConditionalWeakTable<RoomCamera.SpriteLeaser, LeaserInfo>` for leak-free state & graphics tracking.
   - Demonstrates **manual `MonoMod.RuntimeDetour.Hook`** on `Lizard.VisibilityBonus` (property getter skipped by `HOOKS-Assembly-CSharp.dll`), Watcher `IsSameRippleLayer` AI guarding, `Futile.atlasManager.LoadImage("atlases/...")` single-PNG loading with `"Circle20"` fallback, `Array.Resize(ref sLeaser.sprites, ...)`, and `workingTriggers` audio guarding.
2. **Automatic Fisobs Critob Mode (`#if HAS_FISOBS`)**:
   - Place `Fisobs.dll` at `Rain World\RainWorld_Data\StreamingAssets\mods\fisobs\plugins\Fisobs.dll` (or pass `-p:FisobsDll="path\to\Fisobs.dll"`).
   - `MyCreatureVariantMod.csproj` detects `Exists('$(FisobsDll)')`, defines `HAS_FISOBS`, and automatically compiles `src/VariantCritob.cs` (`CreatureTemplate.Type`, `SandboxUnlockID`, `SimpleIcon("icon_MyVariant", Color.white)`, `WorldFileAliases()`, `ArenaFallback()`).
   - Remember to add `"requirements": ["fisobs"]` and `"requirements_names": ["Fisobs"]` to `mod/modinfo.json` and place `mod/icon_MyVariant.png` when shipping with Fisobs.

## Build Command

```powershell
# Standalone mode (zero Fisobs.dll needed)
dotnet build MyCreatureVariantMod.csproj -c Release

# With Fisobs enabled
dotnet build MyCreatureVariantMod.csproj -c Release -p:FisobsDll="path\to\Fisobs.dll"
```

## Asset Placement

- **Optional custom sprite PNG**: `mod/atlases/MyVariantCrest.png` (no `.txt` atlas required when using `LoadImage`).
- **Optional custom SFX**: `mod/soundeffects/my-variant-call.wav` (mono, 44.1 kHz, 16-bit PCM WAV) paired with `mod/modify/soundeffects/sounds.txt`.
- **Optional Sandbox icon** (`HAS_FISOBS`): `mod/icon_MyVariant.png`.
