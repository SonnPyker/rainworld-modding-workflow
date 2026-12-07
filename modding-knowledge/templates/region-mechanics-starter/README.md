# Region Mechanics Starter (`v1.11.8`)

Standalone `net48` starter for region mods that add gameplay mechanics beyond room geometry — with **zero external POM/Fisobs DLL requirements**.

Distilled from verified shipped patterns in [`01-region-mods-code-patterns.md`](../../mod-case-studies/01-region-mods-code-patterns.md) (`Rain_Garden`, `Metastasis`, `Raincord_100k_Gallery_Region`).

## What's Included

- **`src/RegionEnums.cs`**: Safe `ExtEnum` registration (`register: true`) and `.Unregister()` cleanup for `PlacedObject.Type`, `RoomEffect.Type`, `SoundID`, and `DevObjectCategories`.
- **`src/BouncePadObject.cs`**: Zero-POM manual `PlacedObject` (`DevObjectGetCategoryFromPlacedType` + `GenerateEmptyData` + `CreateObjRep` + `Room.Loaded` with `firstTimeRealized` snapshotted *before* `orig(self)`). Note vanilla spelling quirk: `PlacedObject.ResizableObjectData` (no `e`) vs `DevInterface.ResizeableObjectRepresentation` (with `e`).
- **`src/RegionRoomScripts.cs`**:
  - Vanilla `On.RoomSpecificScript.AddRoomSpecificScript` dispatch (works even when Downpour/MSC is disabled).
  - Case-insensitive region-scoped cosmetic hook (`On.WaterDrip.ApplyPalette`) checking `string.Equals(self.room?.world?.name, Plugin.RegionAcronym, StringComparison.OrdinalIgnoreCase)`.
- **`mod/modify/soundeffects/sounds.txt`**: Clean `[ADD]` entry for `MyRegion_Chime` (place `MyRegionChime.wav` — mono 44.1 kHz WAV — inside `mod/soundeffects/`).

## Build & Setup

1. Change `Plugin.RegionAcronym` (`"XX"`) to your region acronym (2–4 letters).
2. Enable RoomSpecificScript in your room's `*_settings.txt` by adding the exact key:
   ```text
   RoomSpecificScriptActive: ON
   ```
   *(Do **not** use `RoomSpecificScript: 1` — Rain World `v1.11.8` specifically checks `RoomSpecificScriptActive: ON`!)*
3. Compile standalone:
   ```powershell
   dotnet build RegionMechanicsMod.csproj -c Release
   ```

## Upgrading to POM (`Pom.dll`) or Manual Property Hooks

- If you need rich multi-field DevTools panels (sliders, enums, text inputs, multiple handles), install POM and migrate `BouncePadObject` to `Pom.Pom.RegisterManagedObject<TObj, TData, ManagedRepresentation>` — see [`pom-object-starter/`](../pom-object-starter/src/MyZoneObject.cs).
- If you need to hook a C# property getter/setter (e.g., `RegionGate.MeetRequirement`), remember `HOOKS-Assembly-CSharp.dll` skips properties — use `new MonoMod.RuntimeDetour.Hook(typeof(T).GetProperty("Prop").GetGetMethod(), ...)` and call `.Dispose()` in `OnDisable()`.
