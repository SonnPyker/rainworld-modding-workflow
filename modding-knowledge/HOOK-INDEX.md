# Rain World `v1.11.8` Hook & API Quick-Lookup Index

Flat, grep-searchable reference of high-value classes, methods, `ExtEnum`s, Watcher APIs, and hook caveats verified statically via REA against this machine's `Assembly-CSharp.dll` & `HOOKS-Assembly-CSharp.dll`.

> **Hook Rules (`v1.11.8`):**
> - Always call `orig(...)` in `On.*` hooks unless intentionally replacing behavior.
> - Use `ILCursor.TryGotoNext(...)` (never unchecked `GotoNext`) in `IL.*` hooks so updates degrade safely.
> - **`HOOKS-Assembly-CSharp.dll` skips C# property getters/setters** — hook properties with `new MonoMod.RuntimeDetour.Hook(typeof(T).GetProperty("Prop").GetGetMethod(), ...)`.
> - Guard `On.RainWorld.OnModsInit` with `private bool _isInit;` + `try/catch` (`ModManager.WrapModInitHooks()` auto-disables mods that throw!).

---

## 1. Game Loop, Mod Lifecycle & Asset Pipeline

Source: [`01-game-loop-and-mod-pipeline.md`](./game-internals/01-game-loop-and-mod-pipeline.md) (§3–§6, L80–L294) · [`01-setup-bepinex-hooks-il.md`](./wiki-and-community/01-setup-bepinex-hooks-il.md) (§5–§7)

| Symbol / Hook | Kind | Purpose & `v1.11.8` Notes | Deep Ref |
| :--- | :--- | :--- | :--- |
| `On.RainWorld.OnModsInit` | `On.*` | Primary mod entry: register Remix OI (`MachineConnector.SetRegisteredOI`), `ExtEnum`s (`register: true`), hooks, custom shaders (`self.Shaders[k]`). Guard with `_isInit` + `try/catch`. | [`01-game-loop`](./game-internals/01-game-loop-and-mod-pipeline.md) §3, §6 (L286) |
| `On.RainWorld.PostModsInit` | `On.*` | Runs after `MachineConnector._LoadAllConfigs()` and `inGameTranslator.LoadShortStrings()`; safe to read loaded Remix config values. | [`01-game-loop`](./game-internals/01-game-loop-and-mod-pipeline.md) §6 (L287) |
| `On.RainWorld.OnModsDisabled` | `On.*` | Check `newlyDisabledMods` for your `mod.id` and call `.Unregister()` on custom `ExtEnum`s. | [`01-game-loop`](./game-internals/01-game-loop-and-mod-pipeline.md) §6 (L288) |
| `On.RainWorld.LoadModResources` | `On.*` | Load custom `Futile.atlasManager` atlases; check `DoesContainAtlas(...)` to avoid duplicate loads. | [`01-game-loop`](./game-internals/01-game-loop-and-mod-pipeline.md) §6 (L289) |
| `On.ProcessManager.PostSwitchMainProcess` | `On.*` | Inject a custom `MainLoopProcess` subclass when `ID == MyProcessID`. | [`01-game-loop`](./game-internals/01-game-loop-and-mod-pipeline.md) §4, §6 (L291) |
| `On.RainWorldGame.Update` / `On.MainLoopProcess.RawUpdate` | `On.*` | Fixed 40 TPS gameplay tick (`RainWorldGame.Update`) vs frame interpolation (`RawUpdate`). Never put gameplay physics in Unity `RainWorld.Update`. | [`01-game-loop`](./game-internals/01-game-loop-and-mod-pipeline.md) §4, §6 (L292) |
| `On.AssetManager.ResolveFilePath_string_bool_bool` | `On.*` | Intercept dynamic asset/file resolution. Always hook the 3-arg overload (1-arg overload only wraps it). | [`01-game-loop`](./game-internals/01-game-loop-and-mod-pipeline.md) §5, §6 (L293) |
| `On.StaticWorld.InitStaticWorld` | `On.*` | Runs **after** `OnModsInit` inside `ProcessManager.CleanSlate()`. Hook here (or `InitCustomTemplates` / `InitStaticWorldRelationships`) for custom templates/relationships. | [`01-game-loop`](./game-internals/01-game-loop-and-mod-pipeline.md) §6 (L294) |

---

## 2. World, Region, Room, Gate, Shelter & Camera

Source: [`02-world-region-room-internals.md`](./game-internals/02-world-region-room-internals.md) (§2–§7, L30–L264) · [`02-regions-world-and-tools.md`](./wiki-and-community/02-regions-world-and-tools.md)

| Symbol / Hook | Kind | Purpose & `v1.11.8` Notes | Deep Ref |
| :--- | :--- | :--- | :--- |
| `WorldLoader.Preprocessing.preprocessorConditions.Add(...)` | Delegate | Register custom `{condition}` expressions for `world_XX.txt` without IL hooks. | [`02-world-region`](./game-internals/02-world-region-room-internals.md) §2, §7 (L257) |
| `On.WorldLoader.ctor_RainWorldGame_Name_Timeline_bool_string_Region_SetupValues` | `On.*` | Intercept region loading. **Always use the `SlugcatStats.Timeline` overload** (old `Name`-only overloads are `[Obsolete]`). | [`02-world-region`](./game-internals/02-world-region-room-internals.md) §2, §7 (L258) |
| `On.WorldLoader.MappingRooms` / `On.WorldLoader.LoadConditionalLinks` | `On.*` | Modify room graph / conditional links (`REPLACEROOM` is native in `v1.11.8`). **Background thread** — never call UnityEngine APIs here! | [`02-world-region`](./game-internals/02-world-region-room-internals.md) §2, §7 (L258) |
| `On.Region.GetFullRegionOrder_Timeline` | `On.*` | Register/order custom 2–4 char region acronyms per `SlugcatStats.Timeline`. | [`05-hook-points`](./game-internals/05-hook-points-and-watcher-api.md) §3.1 (L104) |
| `On.Room.Loaded` + `On.PlacedObject.GenerateEmptyData` | `On.*` | Instantiate custom `PlacedObject` (`UpdatableAndDeletable`) and `RoomEffect` objects on Main Thread when a room finishes loading. | [`02-world-region`](./game-internals/02-world-region-room-internals.md) §4–§5, §7 (L259–L260) |
| `On.DevInterface.ObjectsPage.CreateObjRep` | `On.*` | Spawn DevTools handle representation for custom `PlacedObject` (or use POM v3.2). | [`05-hook-points`](./game-internals/05-hook-points-and-watcher-api.md) §3.1 (L105) |
| `On.RoomRealizer.CanAbstractizeRoom` | `On.*` | Return `false` to keep a critical room realized when player leaves. | [`02-world-region`](./game-internals/02-world-region-room-internals.md) §4, §7 (L264) |
| `On.RegionGate.customKarmaGateRequirements` | `On.*` | Override Karma Gate lock levels after `locks.txt` loads. | [`02-world-region`](./game-internals/02-world-region-room-internals.md) §6, §7 (L261) |
| `RegionGate.MeetRequirement` *(property getter)* | Manual `Hook` | `new Hook(typeof(RegionGate).GetProperty(nameof(RegionGate.MeetRequirement)).GetGetMethod(), ...)`. Note: vanilla returns `false` when `player.maxRippleLevel >= 1f`. | [`02-world-region`](./game-internals/02-world-region-room-internals.md) §7 (L261) · [`05-hook-points`](./game-internals/05-hook-points-and-watcher-api.md) §4 (L156) |
| `On.ShelterDoor.Close` / `On.ShelterDoor.DoorClosed` | `On.*` | Intercept hibernation / cycle end. Calls `RainWorldGame.Win(bool malnourished, bool fromWarpPoint)`. | [`02-world-region`](./game-internals/02-world-region-room-internals.md) §6–§7 (L248, L262) |
| `On.RoomCamera.ChangeRoom` / `ApplyPalette` / `DrawUpdate` / `MoveCamera_Room_int` | `On.*` | Palette/shader/camera overrides. `v1.11.8` has **15 `SpriteLayers`** (`"Sand"` = `6`, `"WarpPoint"` = `12`). | [`02-world-region`](./game-internals/02-world-region-room-internals.md) §5, §7 (L263) · [`05-hook-points`](./game-internals/05-hook-points-and-watcher-api.md) §3.4 (L132) |

---

## 3. Player, SlugcatStats, Timeline, Graphics & Save Data

Source: [`03-player-and-slugcat-internals.md`](./game-internals/03-player-and-slugcat-internals.md) (§1–§5, L9–L195) · [`03-custom-slugcats-and-campaigns.md`](./wiki-and-community/03-custom-slugcats-and-campaigns.md) · [`05-deep-modding-architecture.md`](./wiki-and-community/05-deep-modding-architecture.md) (§3–§4)

| Symbol / Hook | Kind | Purpose & `v1.11.8` Notes | Deep Ref |
| :--- | :--- | :--- | :--- |
| `On.SlugcatStats.ctor` / `SlugcatFoodMeter` / `NourishmentOfObjectEaten` | `On.*` | Custom slugcat movement/weight/food/diet stats. Check `ModManager.Watcher` branch in `SlugcatFoodMeter` (returns `(7, 4)`). | [`03-player-slugcat`](./game-internals/03-player-and-slugcat-internals.md) §1, §5 (L189) |
| `On.SlugcatStats.SlugcatToTimeline` | `On.*` | Map custom `SlugcatStats.Name` to a `SlugcatStats.Timeline` (defaults to `Timeline.White`). Note: `Timeline.Watcher` is NOT in `SlugcatTimelineOrder()`. | [`03-player-slugcat`](./game-internals/03-player-and-slugcat-internals.md) §1, §5 (L189) · [`05-hook-points`](./game-internals/05-hook-points-and-watcher-api.md) §4 (L151) |
| `On.SlugcatStats.SlugcatStoryRegions` / `SlugcatOptionalRegions` | `On.*` | Add custom regions to a campaign's world/progression list. | [`05-hook-points`](./game-internals/05-hook-points-and-watcher-api.md) §3.1 (L104) |
| `On.Player.checkInput` | `On.*` | Read/transform input before `UpdateMSC`, `WatcherUpdate`, `MovementUpdate`. Includes new Watcher `self.input[0].spec` button! | [`03-player-slugcat`](./game-internals/03-player-and-slugcat-internals.md) §2, §5 (L190) |
| `On.Player.Update` / `MovementUpdate` / `Jump` / `WatcherUpdate` | `On.*` | Active/passive abilities & movement. Guard with `self.SlugCatClass == MySlugcat && !self.dead && self.Consious`. | [`03-player-slugcat`](./game-internals/03-player-and-slugcat-internals.md) §2, §5 (L191) |
| `On.Player.Grabability` / `CanIPickThisUp` / `ThrowObject` / `ObjectEaten` / `IL.Player.GrabUpdate` | `On.*` / `IL.*` | Carry, throw, eat, swallow/craft pipelines. Use `IL.Player.GrabUpdate` to tweak crafting/swallowing without breaking MSC/Watcher. | [`03-player-slugcat`](./game-internals/03-player-and-slugcat-internals.md) §2, §5 (L192) · [`05-hook-points`](./game-internals/05-hook-points-and-watcher-api.md) §3.2 (L114) |
| `On.PlayerGraphics.InitiateSprites` / `DrawSprites` / `AddToContainer` / `ApplyPalette` / `SlugcatColor` | `On.*` | Custom slugcat sprites & colors. Always `Array.Resize` after `orig` (never hardcode sprite count `12`/`13`); preserve `RippleBasicBothSides` / `PlayerCamoMask`. | [`03-player-slugcat`](./game-internals/03-player-and-slugcat-internals.md) §3, §5 (L193) · [`05-hook-points`](./game-internals/05-hook-points-and-watcher-api.md) §4 (L163) |
| `On.DeathPersistentSaveData.SaveToString` / `FromString` | `On.*` | Persist data across deaths (Watcher adds `rippleLevel`, `minimumRippleLevel`, `maximumRippleLevel`, `sawVoidBathSlideshow`). Use `unrecognizedSaveStrings` and remove parsed entries! | [`03-player-slugcat`](./game-internals/03-player-and-slugcat-internals.md) §4–§5 (L164, L194) |
| `On.MiscWorldSaveData.SaveToString` / `FromString` | `On.*` | Persist world-level flags (Watcher adds `discoveredWarpPoints`, `numberOfPrinceEncounters`, `numberOfVoidWeaverEncounters`, `hasVoidWeaverAbility`, `rippleEggsCollected`, `roomsSealedByWeaverAbility`). | [`03-player-slugcat`](./game-internals/03-player-and-slugcat-internals.md) §4–§5 (L164, L194) · [`05-deep-modding`](./wiki-and-community/05-deep-modding-architecture.md) §3 (L179) |
| `On.SaveState.SaveToString` / `LoadGame` / `SessionEnded` | `On.*` | Cycle-level save state & session-end hook (Watcher adds `sessionEndingFromSpinningTopEncounter` + warp-save transfer buffers). | [`03-player-slugcat`](./game-internals/03-player-and-slugcat-internals.md) §4–§5 (L194–L195) |
| `On.RainWorldGame.Win` | `On.*` | **Breaking change (`v1.10+`)**: 2-parameter signature `Win(bool malnourished, bool fromWarpPoint)`. | [`03-player-slugcat`](./game-internals/03-player-and-slugcat-internals.md) §5 (L195) · [`05-hook-points`](./game-internals/05-hook-points-and-watcher-api.md) §4 (L153) |

---

## 4. Creatures, AI, PhysicalObject, Pearls & Conversations

Source: [`04-creature-ai-and-object-internals.md`](./game-internals/04-creature-ai-and-object-internals.md) (§2–§7, L68–L228) · [`04-custom-creatures-and-objects.md`](./wiki-and-community/04-custom-creatures-and-objects.md)

| Symbol / Hook | Kind | Purpose & `v1.11.8` Notes | Deep Ref |
| :--- | :--- | :--- | :--- |
| `On.StaticWorld.InitCustomTemplates` / `InitStaticWorldRelationships` | `On.*` | Register custom `CreatureTemplate` & relationship matrix (or use Fisobs `Critob`). Re-runs on every `CleanSlate()`. | [`04-creature-ai`](./game-internals/04-creature-ai-and-object-internals.md) §2, §7 (L222) |
| `On.WorldLoader.CreatureTypeFromString` | `On.*` | Map custom creature aliases in `world_XX.txt` (`CREATURES` / `LINEAGE`) to `CreatureTemplate.Type`. | [`04-creature-ai`](./game-internals/04-creature-ai-and-object-internals.md) §7 (L223) |
| `On.AbstractCreature.ctor` / `Realize` / `InitiateAI` | `On.*` | Instantiate custom `CreatureState`, `AbstractCreatureAI`, realized `Creature`, and `ArtificialIntelligence`. | [`04-creature-ai`](./game-internals/04-creature-ai-and-object-internals.md) §3, §7 (L224) |
| `On.ArtificialIntelligence.VisualScore` / `VisualContact` | `On.*` | Modify creature vision/targeting. **Respect `rippleLayer` & `rippleBothSides`** for Watcher Ripple Dimension isolation! | [`04-creature-ai`](./game-internals/04-creature-ai-and-object-internals.md) §4.2, §7 (L150, L225) |
| `On.RelationshipTracker.DynamicRelationship.Update` | `On.*` | Dynamic creature-to-creature attitude overrides. | [`04-creature-ai`](./game-internals/04-creature-ai-and-object-internals.md) §4.3, §7 (L225) |
| `On.Creature.Violence` / `Stun` / `Die` | `On.*` | Combat damage, stun, death hooks (Watcher flags: `injectedPoison`, `muddy`, `rippleCreature`, `lavaImmune`). | [`04-creature-ai`](./game-internals/04-creature-ai-and-object-internals.md) §7 (L226) |
| `On.BodyChunk.Update` / `On.PhysicalObject.Collide` / `On.Room.Update` | `On.*` | Physics, collisions, inverted water (`room.waterInverted`), sand (`BodyChunk.sandSubmersion`, `burrow`). | [`04-creature-ai`](./game-internals/04-creature-ai-and-object-internals.md) §5 · [`05-hook-points`](./game-internals/05-hook-points-and-watcher-api.md) §3.4 (L133) |
| `On.AbstractPhysicalObject.Realize` / `On.SaveState.AbstractPhysicalObjectFromString` | `On.*` | Custom carryable/item realization & serialization (or use Fisobs `Fisob`). Serialize with `IDAndRippleLayerString` so `rippleLayer` is preserved! | [`04-creature-ai`](./game-internals/04-creature-ai-and-object-internals.md) §7 (L227) |
| `On.DataPearl.UniquePearlMainColor` / `UniquePearlHighLightColor` / `On.Conversation.DataPearlToConversation` / `On.SLOracleBehaviorHasMark.MoonConversation.AddEvents` | `On.*` | Custom DataPearls & Oracle conversations (or CRS `CustomPearls.txt`). | [`04-creature-ai`](./game-internals/04-creature-ai-and-object-internals.md) §6–§7 (L200, L228) · [`tutorials/08-11`](./tutorials/08-11-devtools-tiles-links-pearls.md) §4 |

---

## 5. Watcher `v1.11.8` API, `ExtEnum`, Shaders & UI/Remix

Source: [`05-hook-points-and-watcher-api.md`](./game-internals/05-hook-points-and-watcher-api.md) (§1–§4, L10–L173) · [`05-deep-modding-architecture.md`](./wiki-and-community/05-deep-modding-architecture.md)

| Symbol / API | Category | Summary & `v1.11.8` Notes | Deep Ref |
| :--- | :--- | :--- | :--- |
| `Watcher.Watcher` / `Watcher.WatcherEnums` | Watcher Core | 589 types in `Watcher` + `Watcher.TardigradeCosmetics`; `WatcherEnums` defines 27 creatures, 11 objects, 37 `PlacedObjectType`s, 12 `RoomEffectType`s, 17 `DataPearlType`s, 225 `WatcherSoundID`s. `HOOKS-Assembly-CSharp.dll` includes `On.Watcher.*` & `IL.Watcher.*`. | [`05-hook-points`](./game-internals/05-hook-points-and-watcher-api.md) §1 (L10–L40) |
| `On.Watcher.WarpPoint.Update` / `WarpPointData.WarpPointSpawnCondition` | Watcher Warp | Warp state machine (`ReadyForWarp` → `EnterWarp` → `ExitWarp` → `SpawnItems` → `CoolDown`/`Sealed`/`Closed`). Set `AnySlugcat` to allow custom slugcats to use WarpPoints. | [`05-hook-points`](./game-internals/05-hook-points-and-watcher-api.md) §1.3 (L43–L46) |
| `Watcher.CosmeticRipple.ReplaceBasicShader` / `RainWorld.TryGetRippleMaskedShaderVariant` | Watcher Ripple & Shaders | `RainWorld.Shaders` contains **370 shaders**. Use `TryGetRippleMaskedShaderVariant(layer, shaderName)` for `*BothSides` / `*RippleSide` variants. | [`05-hook-points`](./game-internals/05-hook-points-and-watcher-api.md) §1.3 (L47–L49), §3.4 (L134) |
| `ExtEnum<T>` (`new T(name, register: true)` / `.Unregister()`) | ExtEnum | `register` defaults to **`false`** (`Index == -1`!). Never cache `.Index` across mod toggles (`Unregister()` shifts indices). Prefix names with mod ID to avoid `valueHash` collisions. | [`05-hook-points`](./game-internals/05-hook-points-and-watcher-api.md) §2 (L57–L85) |
| `OptionInterface` / `MachineConnector.SetRegisteredOI` / `Menu.Remix.MixedUI` | Remix UI | Config `key` must contain **only letters, digits, and `_`**. Stored in `<PersistentDataPath>/ModConfigs/<mod.id>.txt`. | [`05-hook-points`](./game-internals/05-hook-points-and-watcher-api.md) §3.5 (L140) · [`01-setup`](./wiki-and-community/01-setup-bepinex-hooks-il.md) §7 |
| `On.Menu.MainMenu.ctor` / `Singal`, `On.Menu.SlugcatSelectMenu.ctor`, `On.HUD.HUD.InitSinglePlayerHud` / `InitMultiplayerHud` | Menus & HUD | Add menu buttons, select screen extensions, or custom `HudPart`s on `"HUD"`/`"HUD2"`. | [`05-hook-points`](./game-internals/05-hook-points-and-watcher-api.md) §3.5 (L141–L142) |

---

## 6. Exact Vanilla Spelling Quirks (Must Match Verbatim When Hooking!)

Verified in `Assembly-CSharp.dll` ([`05-hook-points-and-watcher-api.md`](./game-internals/05-hook-points-and-watcher-api.md) §4, L167–L173):

- `RainWorld.ProcessManagerInitializsation()` *(contains `zs`)*
- `UpdatableAndDeletable.slatedForDeletetion` *(contains `tet`)*
- `Menu.Menu.Singal(...)` *(swapped `ng`)*
- `CreatureTemplate.damageRestistances` *(extra `t`)*
- `PhysicalObject.impactTreshhold` *(missing first `h`, double `h` later)*
- `Creature.Consious` *(missing `c`)*
- `Creature.newToRoomInvinsibility` *(`s` instead of `c`)*
- `ArtificialIntelligence.agressionTracker` *(single `g`)*
- `Player.warpExhausionTime` *(missing `t`)*
- `DevInterface.ResizeableObjectRepresentation` *(has `e`)* vs `PlacedObject.ResizableObjectData` *(no `e`)*
- `Tracker.CreatureRepresentation.trackedByModuleWeigth` *(swapped `th`)*

---

## 7. Shipped-Mod Verified Hook Patterns & Pitfalls (Case Studies 01 & 02)

Distilled via REA from `RainGarden.dll`, `Raincord100k.dll`, `Metastasis.dll`, and `Kiwi's Whoa Horsey Creatures.dll` ([`01-region-mods-code-patterns.md`](./mod-case-studies/01-region-mods-code-patterns.md) §6 · [`02-kiwis-creatures-code-patterns.md`](./mod-case-studies/02-kiwis-creatures-code-patterns.md) §1.3, §3.2, §5–§6):

| Symbol / Pattern | Kind | Verified Shipped Usage & `v1.11.8` Pitfall Fix | Deep Ref |
| :--- | :--- | :--- | :--- |
| `On.RoomSpecificScript.AddRoomSpecificScript` | `On.*` | Preferred vanilla room script hook (works with MSC disabled; enable via exact `RoomSpecificScriptActive: ON` in `*_settings.txt`). Avoid `MSCRoomSpecificScript` unless requiring Downpour. | [`01-region-mods`](./mod-case-studies/01-region-mods-code-patterns.md) §5.2, §6.1 (L341) |
| `On.DevInterface.ObjectsPage.DevObjectGetCategoryFromPlacedType` / `RoomSettingsPage.DevEffectGetCategoryFromEffectType` | `On.*` | Assign DevTools tabs for zero-POM custom `PlacedObject.Type` and `RoomEffect.Type`. Snapshot `self.abstractRoom.firstTimeRealized` **before** `orig(self)` in `On.Room.Loaded`. | [`01-region-mods`](./mod-case-studies/01-region-mods-code-patterns.md) §3.3, §6.1 (L340–L344, L371) |
| `On.RoomCamera.ApplyEffectColorsToPaletteTexture` | `On.*` | Dynamic palette effect-color overrides (including `DayNight`). Cache or `Destroy()` temporary `Texture2D`s to avoid GPU leaks. | [`01-region-mods`](./mod-case-studies/01-region-mods-code-patterns.md) §5.1, §6.2 (L346, L366) |
| `On.WaterDrip.ApplyPalette` / `On.LizardGraphics.DrawSprites` / `On.PhysicalObject.TerrainImpact` | `On.*` | Zero-subclass region-scoped cosmetics (`string.Equals(world?.name, "XX", OrdinalIgnoreCase)`) and impact bounce/audio triggers. Cache `PlacedObject.Type` statically! | [`01-region-mods`](./mod-case-studies/01-region-mods-code-patterns.md) §5.3, §6.1 (L347–L348, L365) |
| `On.Room.ForceSpawnWarpPoint` / `On.Region.HasWarpFatigueResistance` / `IL.Watcher.WarpPoint.SuckInCreatures` | `On.*` / `IL.*` | Control Watcher WarpPoint persistence, warp fatigue immunity, and entity suction filtering. Always use `TryGotoNext` in IL hooks! | [`01-region-mods`](./mod-case-studies/01-region-mods-code-patterns.md) §6.1 (L355, L364) |
| `On.RainWorld.BuildTokenCache` / `ReadTokenCache` / `ClearTokenCacheInMemory` | `On.*` | Index custom `PlacedObjects` region-wide at token cache build time (megaregion pattern). | [`01-region-mods`](./mod-case-studies/01-region-mods-code-patterns.md) §6.1 (L339) |
| `IL.RoomPreparer.UpdateThread` | `IL.*` | Guard prebaked room pathing cache when custom `CreatureTemplate`s inherit ancestral pathing (prevents stale/crashy room baking). | [`02-kiwis-creatures`](./mod-case-studies/02-kiwis-creatures-code-patterns.md) §1.3 (L66) |
| Manual `new Hook(...)` / `new ILHook(...)` | Manual Detour | Required for **C# property getters/setters** (`Lizard.get_VisibilityBonus`, `Lizard.get_IsWallClimber`, `Centipede.get_Red`), **explicit interface implementations** (`IUseARelationshipTracker.UpdateDynamicRelationship`), and **private nested types** (`Vulture.VultureThruster`). Always `.Dispose()` in `OnDisable()`. | [`02-kiwis-creatures`](./mod-case-studies/02-kiwis-creatures-code-patterns.md) §3.2 (L175–L185) |
| `On.AbstractCreature.ctor` / `setCustomFlags` + `ConditionalWeakTable` | `On.*` + CWT | Zero-world-file-conflict deterministic natural variant spawning (`ID.RandomSeed`) & `{Tag:1}` persistence without `modify/world/` conflicts. | [`02-kiwis-creatures`](./mod-case-studies/02-kiwis-creatures-code-patterns.md) §3.3, §6 (L186, L347) |
| `AbstractCreature.IsSameRippleLayer` / `Creature.RippleViolenceCheck` / `SoundLoader.workingTriggers` | Watcher & Audio | Guard AI targeting & damage against Watcher Ripple layers; verify `room.game.manager.soundLoader.workingTriggers[id.Index]` before playing custom `SoundID`s. | [`02-kiwis-creatures`](./mod-case-studies/02-kiwis-creatures-code-patterns.md) §5.2–§5.3 (L306–L341) |
| `Fisobs.Core.Content.Register(...)` (`Fisob` / `Critob` / `ItemProperties`) | Library (46 hooks) | Source-verified `Dual-Iron/fisobs` (`v5.1.1`, `id: "fisobs"`, BepInEx `"io.github.dual.fisobs"`): owns 46 hooks across `StaticWorld`, `SaveState` (`<oB>` `rippleLayer` read), `AbstractCreature`, `WorldLoader`, `DevInterface`, `AImap`, `ShelterDoor`, `Player`, `ScavengerAI`, `Expedition`, `Sandbox`. Override virtual methods instead of double-hooking; add `On.AbstractPhysicalObject.Realize` fallback for BeastMaster spawns. | [`03-fisobs-ref`](./mod-case-studies/03-fisobs-library-reference.md) §3–§6 |
