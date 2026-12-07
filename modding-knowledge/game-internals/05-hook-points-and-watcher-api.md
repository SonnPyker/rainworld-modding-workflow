# 05 — Watcher API, Hệ thống `ExtEnum`, Hook Points (`On.*` vs `IL.*`) & Gotchas (`v1.11.8`)

> Bằng chứng tĩnh REA trên `Assembly-CSharp.dll` (`sha256: b6be1d4e...cb16fdb`, `MVID: 90dcf104-fbdf-4d42-b147-5089d56af681`) và `HOOKS-Assembly-CSharp.dll` (`sha256: 233bf368...51ef`):
> - `rea inspect-managed-members` (`Watcher.Watcher`, `Watcher.WatcherEnums`, `Watcher.WatcherCreatures`, `Watcher.WarpPoint`, `Watcher.CosmeticRipple`, `Watcher.RippleHybridVFX`, `ExtEnumBase`, `ExtEnumType`, `ExtEnumInitializer`, `OptionInterface`): Evidence ID `ev_65dd8e6c98150f333c90d88f9ef5e04b072abff04dab9ad406e36b8e873298c9` (`10` types, `150` fields, `183` methods, `2,807` call_edges, `3,703` field_accesses, `264` user_strings, `0` unresolved).
> - `rea project-managed-application-graph`: Evidence ID `ev_fa861de55e79b109c3e25e735bd2f942360ed09971306d9d0dbb9edd6be33ce9` (`346` nodes, `896` edges, `173` calls, `378` field_accesses).
> - `HOOKS-Assembly-CSharp.dll` xác nhận sinh đủ các lớp `On.*` và `IL.*` cho **cả namespace gốc lẫn `Watcher.*`** (đã kiểm chứng: `On.Watcher.Watcher`, `IL.Watcher.Watcher`, `On.Watcher.WarpPoint`, `IL.Watcher.WarpPoint`, `On.Watcher.CosmeticRipple`, `IL.Watcher.CosmeticRipple`, v.v., tổng `45,867` TypeDef / `236,568` MethodDef).

---

## 1. Toàn cảnh DLC The Watcher (`v1.5` tích hợp trong `v1.11.8`)

Toàn bộ phần mở rộng Watcher nằm trực tiếp trong `Assembly-CSharp.dll` dưới namespace `Watcher` (**579** TypeDef) và `Watcher.TardigradeCosmetics` (**10** TypeDef) — tổng **589** kiểu (**209** lớp/struct/interface top-level).

### 1.1. Khởi tạo & Cấu hình (`Watcher.Watcher`)

- `Watcher.Watcher.MOD_ID = "watcher"`
- `Watcher.Watcher.CYCLE_EXPIRY_PLAYER_CREATED_WARP_POINTS = 5`
- Trong `RainWorld.OnModsInit()` khi `ModManager.Watcher == true`:
  1. `WatcherEnums.RegisterAllEnumExtensions()`
  2. `Watcher.Watcher.OnInit(rainWorld)`:
     - Đăng ký `WatcherOptionInterface` qua `MachineConnector.SetRegisteredOI("watcher", optionInterface)` và bind 15 cấu hình Remix (`cfgWatcherTutorials`, `cfgForcedCampaignSeed`, `chtUnlockCampaign/Arenas/Creatures/Items/ArenaClass/Safari`, `cfgDisableCosmeticRipples`, `cfgDisableRippleTrail`, `cfgReducePassiveRainIntensity`, `cfgDisableLightningFlashes`, `cfgDisableRainbowGrain`, `cfgReduceFallingParticles`, `cfgReduceFloatingDebrisDensity`).
     - Gọi `WatcherUnlocks.AddUnlocks()`, mở rộng `WinState.lizardsOrder` thêm `IndigoLizard`, `BlizzardLizard`, `BasiliskLizard`, `PeachLizard` (cùng `Red`, `Cyan`, `Spit`, `Zoop`), gọi `FloatingDebris.AddWatcherFloaters()`, `WarpPoint.ResetBlacklist()`.
- Trong `RainWorld.OnModsDisabled(...)`: gọi `Watcher.Watcher.OnDisable(processManager)` và `WatcherEnums.UnregisterAllEnumExtensions()`.

### 1.2. Bản đồ đầy đủ các nhóm `WatcherEnums` đã xác minh

| Lớp trong `Watcher.WatcherEnums` | Số lượng | Các giá trị chính xác trong `Assembly-CSharp.dll` |
|---|---:|---|
| `SlugcatStatsName` | 1 | `Watcher` |
| `CreatureTemplateType` | 27 | `DrillCrab`, `TowerCrab`, `Barnacle`, `SandGrub`, `BigSandGrub`, `BigMoth`, `SmallMoth`, `BoxWorm`, `FireSprite`, `Rattler`, `SkyWhale`, `ScavengerTemplar`, `ScavengerDisciple`, `Loach`, `RotLoach`, `BlizzardLizard`, `BasiliskLizard`, `IndigoLizard`, `PeachLizard`, `Rat`, `Frog`, `Tardigrade`, `GrappleSnake`, `Millipede`, `Angler`, `RippleSpider`, `MothGrub` |
| `AbstractObjectType` | 11 | `RippleSpawn`, `FireSpriteLarva`, `Boomerang`, `PrinceBulb`, `Prince`, `SpinToy`, `BallToy`, `SoftToy`, `WeirdToy`, `KnotSpawn`, `RippleJelly` |
| `PlacedObjectType` | 37 | `CosmeticRipple`, `SpinningTopSpot`, `WeaverSpot`, `FlameJet`, `AetherRainbow`, `WallLight`, `PlacedBoxWorm`, `PlacedFireSprite`, `PlacedDrillCrab`, `PlacedRats`, `PlacedFrog`, `PlacedLoach`, `PlacedRotLoach`, `PlacedBarnacles`, `SKLightningRod`, `PrinceBulb`, `RottenDangleFruit`, `RottenSeedCob`, `UrbanLife`, `UrbanLifePath`, `SpinToy`, `BallToy`, `SoftToy`, `WeirdToy`, `UrbanCandles`, `UrbanCandleHolder`, `KarmaFlowerPatch`, `ARZapperOmni`, `ARZapperVertical`, `ARZapperHorizontal`, `DaemonClaw`, `DaemonEye`, `DaemonCrown`, `PearlReader`, `BigSkyWhaleSpawner`, `BigSkyWhaleTrigger`, `TowerCrabSpawner` |
| `RoomEffectType` | 12 | `RippleSettings`, `OuterRimView`, `SentientRotParticles`, `SentientRotInfection`, `AncientUrbanView`, `SaltFlakes`, `InnerOuterRimView`, `ToxicBrineWater`, `SurfaceSandstorm`, `SKLightning`, `SKLightningHue`, `FlowerWind` |
| `DataPearlType` | 17 | `WORA`, `WAUA`, `DRONE`, `ABSTRACT`, `AUDIO_VOICEWIND1..2`, `AUDIO_JAM1..4`, `AUDIO_GROOVE`, `TEXT_AUDIO_TALKSHOW`, `TEXT_NOTIONOFSELF`, `TEXT_SECRET`, `TEXT_CONTEMPT`, `TEXT_STARDUST`, `TEXT_KITESDAY` |
| `SandboxUnlockID` | 37 | 27 sinh vật (gồm `AltSkyWhale`, `ProtoLizard`, `RotLizard`) + 10 vật phẩm (`RotDangleFruit`, `RotSeedCob`, `Pomegranate`, `Boomerang`, `GraffitiBomb`, `BallToy`, `SoftToy`, `SpinToy`, `WeirdToy`, `MothGrub`) |
| `LevelUnlockID` / `SafariUnlockID` | 24 / 28 | 24 vùng story Watcher (`WARA..G`, `WSKA..D`, `WRFA..B`, `WTDA..B`, `WVWA..B`, `WMPA`, `WBLA`, `WPTA`, `WPGA`, `WRRA`, `WAUA`, `HP`) + 4 vùng rot (`WSUR`, `WDSR`, `WHIR`, `WGWR`) & `WORA` |
| `Tutorial` | 5 | `stableWarpTutorial`, `badWarpTutorial`, `warpFatigueTutorial`, `warpExhaustionTutorial`, `rippleEggTutorial` |
| `ConversationID` / `MenuSceneID` / `SlideShowID` / `DreamID` | 38 / 57 / 9 / 4 | Hội thoại Spinning Top (`Ghost_ST_*`), Prince (`Prince_*`), Void Weaver; các kết thúc `EndingVoidBath`, `EndingSpinningTop`, `EndingRot`, `EndingVoidWeaver` |
| Khác | — | `CommunityID.BoxWorms`, `GhostID.SpinningTop`, `WatcherDangerType.Sandstorm`, `WatcherSmokeType` (`BlizzardBeamSmoke`, `BlizzardShieldSmoke`), `WatcherSoundID` (**225** âm thanh) |

### 1.3. Kiến trúc hệ thống cốt lõi của Watcher (`WarpPoint`, `Ripple`, `MaskLayer`, `VoidWeaver`, `Prince`, `SpinningTop`)

- **Hệ thống Warp (`Watcher.WarpPoint`, `WarpSpawningRipple`, `WarpTear`, `WarpMap`)**:
  - `WarpPoint : CosmeticSprite, ISpecialWarp, INotifyWhenRoomUnloaded` vận hành theo `WarpPoint.State`: `ReadyForWarp` → `EnterWarp` → `ExitWarp` → `SpawnItems` → `CoolDown` / `Sealed` / `Closed`.
  - `WarpPoint.WarpPointTimer` điều khiển chuyển cảnh 2 nửa (`MovePastHalfPoint()`, `MoveToSecondHalf()`), đặt hàng loạt biến shader toàn cục (`_warpPointOldPosition`, `_warpPointTime`, `_playerWarpPointTime`, `_warpPointAcceleration`, `_WarpPointHoldFrame`) và muffle âm thanh qua `virtualMicrophone.warpTransition`.
  - `WarpPointData.WarpPointSpawnCondition`: `WatcherOnly` hoặc `AnySlugcat` (cho phép mod đặt WarpPoint dùng được cho cả Slugcat tùy chỉnh!).
- **Hệ thống Ripple & Masking (`CosmeticRipple`, `RippleCameraData`, `RippleFullScreen`, `RippleHybridVFX`, `MaskMaker`, `MaskLayer`, `MaskSource`)**:
  - Thực thể vật lý có `abstractPhysicalObject.rippleLayer` (`int`) và `rippleBothSides` (`bool`) — tách biệt tầm nhìn AI (`ArtificialIntelligence.VisualContact`) và lớp hiển thị shader (`RippleBasic`, `RippleBasicRippleSide`, `RippleBasicBothSides`).
  - `CosmeticRipple.ReplaceBasicShader(FSprite[] sprites)` được `RoomCamera.SpriteLeaser` tự động gọi khi `rCam.rippleData != null`, thay mọi sprite dùng shader `"Basic"` sang `"RippleBasic"`.
- **Sinh vật & Cơ chế môi trường Watcher**:
  - **Lizard mới**: `LizardBlizzardModule` (`BlizzardBeam`), `LizardRotModule` / `LizardRotGraphics`, `BasiliskSlowField`, `PeachBackFin` / `PeachHeadStripes`, `SkinkSpeckles` / `SkinkStripes`.
  - **Cơ chế độc & bùn & cát**: `PoisonInjecter`, `IHaveInjectedPoisonColor`, `MudPit` / `MudOverlay` / `IMuddableGraphics`, `Sandstorm`, `SandGrubNetwork` / `SandGrubBurrow`, `Grass` / `GrassBlade`, `SaltFlakes`, `LocustSystem`, `LethalThunderStorm` / `SKLightningRod`.
  - **Thực thể cốt truyện**: `SpinningTop`, `Prince` (`PrinceBehavior`, `PrinceBulb`, `PrinceStem`), `VoidWeaver` (`VoidWeaverPresence`, `WeaverThread`, `VoidWeaverConversation`), `DaemonCrown` / `DaemonEye` / `DaemonClaw`, `UrbanLife` / `UrbanToys` / `PearlReader`.

---

## 2. Cơ chế nội bộ của hệ thống `ExtEnum`

Rain World thay thế `enum` tĩnh của C# bằng hệ thống `ExtEnum<T> : ExtEnumBase` để mod có thể thêm giá trị mới động mà không phá vỡ tương thích.

```mermaid
flowchart LR
    INIT["RainWorld.OnModsInit() -> ExtEnumInitializer.InitTypes()"] --> DICT["ExtEnumBase.valueDictionary (Dictionary&lt;Type, ExtEnumType&gt;)"]
    DICT --> ET["ExtEnumType (List&lt;string&gt; entries, int version)"]
    NEW["new MyEnum(name, register: true)"] --> ADD["values.AddEntry(name) -> index = Count - 1"]
    UNREG["myEnum.Unregister()"] --> REM["values.RemoveEntry(name) + valuesVersion++"]
    IDX["myEnum.Index getter"] --> CHK{"localVersion == valuesVersion?"}
    CHK -- "Có" --> FAST["Trả về cached index (O(1))"]
    CHK -- "Không" --> RE["entries.IndexOf(value) + cập nhật localVersion"]
```

### Các quy tắc & bẫy thực tế xác minh từ `ExtEnumBase.cs` & `ExtEnum<T>.cs`

1. **`register` mặc định là `false`!**
   - `new CreatureTemplate.Type("MyCrit")` (thiếu `register: true`) tạo ra một wrapper so sánh chuỗi nhưng **KHÔNG thêm vào `values.entries`** → `.Index` trả về `-1`!
   - Luôn dùng `register: true` khi khai báo giá trị mới (trong `OnModsInit` hoặc static init sau `ExtEnumInitializer.InitTypes()`), và dùng `register: false` khi parse/tra cứu tạm.
2. **Đừng bao giờ cache `.Index` dưới dạng `int` cố định qua lần bật/tắt mod!**
   - Khi bất kỳ mod nào gọi `Unregister()`, `values.RemoveEntry(value)` sẽ **dịch chuyển toàn bộ chỉ số phía sau** và tăng `valuesVersion++`. Nhờ kiểm tra `localVersion == valuesVersion`, thuộc tính `.Index` của các instance `ExtEnum` tự tính lại đúng — nhưng mảng hoặc `Dictionary<int, ...>` tự cache theo `.Index` từ trước sẽ bị lệch!
3. **`ExtEnumBase.GetExtEnumType(Type)` ném `ArgumentException` nếu kiểu chưa từng được chạm tới!**
   - `ExtEnum<T>.values` chỉ được khởi tạo khi constructor `ExtEnum(string, bool)` chạy lần đầu (thường trong static constructor của `T`). Nếu mod gọi `ExtEnumBase.Parse(typeof(SomeExtEnum), ...)` trước `RainWorld.OnModsInit()` (`ExtEnumInitializer.InitTypes()`), chương trình sẽ văng lỗi `"enumType is not initialized ExtEnum type."`.
4. **Hành vi `Equals` đặc thù trong `ExtEnum<T>`**:
   - `Equals(ExtEnum<T> other)` so sánh **`valueHash == other.valueHash`** (so sánh `string.GetHashCode()`), còn `Equals(T other)` so sánh chuỗi `extEnum.value == value`. Toán tử `==` gọi `a?.Equals(b)` (gọi bản `ExtEnum<T>`). Luôn đặt tên giá trị có prefix mod rõ ràng (ví dụ `"MyMod_CrystalLizard"`) để tránh va chạm tên lẫn hash!
5. **Bắt buộc dọn dẹp khi tắt mod**:
   - Giống hệt `WatcherEnums.UnregisterAllEnumExtensions()`, hãy gọi `MyEnum?.Unregister(); MyEnum = null;` trong hook `On.RainWorld.OnModsDisabled` khi mod của bạn bị vô hiệu hóa để không để lại entry mồ côi trong menu/sandbox/StaticWorld.

---

## 3. Bảng tổng hợp Hook Points giá trị cao (`On.*` vs `IL.*`)

### Khi nào dùng `On.*` vs `IL.*`?

| Tiêu chí | `On.*` (`Hook` / Detour) | `IL.*` (`ILHook` / `ILCursor` MonoMod.Cil) |
|---|---|---|
| **Cách hoạt động** | Bọc toàn bộ hàm (`orig(self, ...)`) — chạy trước, sau, hoặc thay đổi giá trị trả về / tham số | Chỉnh sửa trực tiếp từng lệnh CIL bên trong thân hàm thông qua `ILCursor.TryGotoNext(...)` |
| **Khi nên dùng** | > 85% trường hợp: thêm nhánh cho custom slugcat/creature/item, mở rộng `InitiateSprites`/`Update`/`Loaded`, đổi return value | Sửa một hằng số/điều kiện giữa một hàm khổng lồ (như `Player.MovementUpdate`, `Player.GrabUpdate`, `RoomCamera.DrawUpdate`, `WorldLoader.MappingRooms`) mà không phá vỡ các mod khác cùng hook |
| **Tính tương thích đa mod** | Rất cao **nếu luôn gọi `orig(...)`** (tránh nuốt `orig`!) | Rất cao nếu match anchor ngắn + chính xác + có fallback kiểm tra `if (!c.TryGotoNext(...))` thay vì `GotoNext` gây crash toàn bộ game |

### 3.1. Nhóm Region & WorldGen

| Mục tiêu | Hook (`On.*` / `IL.*`) | Chi tiết sử dụng |
|---|---|---|
| Điều kiện động `{...}` trong `world_XX.txt` | `WorldLoader.Preprocessing.preprocessorConditions.Add(...)` | Đăng ký delegate trực tiếp, không cần hook IL |
| Sửa phòng / spawner / conditional links | `On.WorldLoader.ctor_RainWorldGame_Name_Timeline_bool_string_Region_SetupValues`, `On.WorldLoader.MappingRooms`, `On.WorldLoader.CreatureTypeFromString` | Luôn chọn overload có `SlugcatStats.Timeline` |
| Thứ tự & danh sách vùng theo campaign | `On.Region.GetFullRegionOrder_Timeline`, `On.SlugcatStats.SlugcatStoryRegions`, `On.SlugcatStats.SlugcatOptionalRegions` | Thêm mã vùng 2–4 ký tự (Watcher dùng mã 4 ký tự như `WSKA`, `WORA`!) |
| Custom `PlacedObject` & `RoomEffect` | `On.Room.Loaded`, `On.PlacedObject.GenerateEmptyData`, `On.DevInterface.ObjectsPage.CreateObjRep` | Khởi tạo object gameplay khi `Room.Loaded` và đại diện DevTools khi mở `O` + `H` |
| Custom Karma Gate / Shelter / WarpPoint | `On.RegionGate.customKarmaGateRequirements`, manual `new MonoMod.RuntimeDetour.Hook(typeof(RegionGate).GetProperty(nameof(RegionGate.MeetRequirement)).GetGetMethod(), ...)`, `On.ShelterDoor.Close`, `On.Watcher.WarpPoint.Update` | Nhớ `RegionGate.MeetRequirement` chặn người chơi có `maxRippleLevel >= 1f`; HookGen bỏ qua property getter/setter nên không có `On.RegionGate.get_MeetRequirement` |

### 3.2. Nhóm Custom Slugcat & Gameplay Player

| Mục tiêu | Hook (`On.*` / `IL.*`) | Chi tiết sử dụng |
|---|---|---|
| Chỉ số & Timeline Slugcat | `On.SlugcatStats.ctor`, `On.SlugcatStats.SlugcatFoodMeter`, `On.SlugcatStats.SlugcatToTimeline`, `On.SlugcatStats.NourishmentOfObjectEaten` | Hook `SlugcatToTimeline` nếu muốn thế giới chạy theo timeline riêng |
| Kỹ năng, Input & Di chuyển | `On.Player.checkInput`, `On.Player.Update`, `On.Player.MovementUpdate`, `On.Player.Jump`, `On.Player.WatcherUpdate` | Đọc/ghi `self.input[0].spec` cho nút Special mới của Watcher |
| Cầm nắm, ăn, ném | `On.Player.Grabability`, `On.Player.ThrowObject`, `On.Player.ObjectEaten`, `IL.Player.GrabUpdate` | Dùng `IL.Player.GrabUpdate` nếu muốn can thiệp cơ chế nuốt/craft/đổi tay mà giữ nguyên MSC/Watcher |
| Ngoại hình Slugcat | `On.PlayerGraphics.InitiateSprites`, `DrawSprites`, `ApplyPalette`, `AddToContainer`, `SlugcatColor` | Luôn `Array.Resize` sau `orig`; tôn trọng `RippleBasicBothSides` nếu tương thích Watcher |
| Lưu dữ liệu chiến dịch | `On.DeathPersistentSaveData.SaveToString` / `FromString`, `On.MiscWorldSaveData.SaveToString` / `FromString`, `On.SaveState.SaveToString` / `LoadGame` | Dùng `unrecognizedSaveStrings` và xóa chuỗi đã parse |

### 3.3. Nhóm Custom Creature & AI

| Mục tiêu | Hook (`On.*` / `IL.*`) | Chi tiết sử dụng |
|---|---|---|
| Đăng ký template & ma trận quan hệ | `On.StaticWorld.InitCustomTemplates`, `On.StaticWorld.InitStaticWorldRelationships` | Phải móc ở đây vì `ProcessManager.CleanSlate()` reset `StaticWorld` sau `OnModsInit` |
| Khởi tạo sinh vật & AI | `On.AbstractCreature.ctor`, `On.AbstractCreature.Realize`, `On.AbstractCreature.InitiateAI` | Gán `state`, `abstractAI`, `realizedCreature`, `abstractAI.RealAI` |
| Tương tác thị giác / mục tiêu / chiến đấu | `On.ArtificialIntelligence.VisualScore`, `On.Creature.Violence`, `On.Creature.Die`, `On.RelationshipTracker.DynamicRelationship.Update` | Kiểm tra `rippleLayer` / `rippleBothSides` |
| Vật phẩm & Ngọc dữ liệu | `On.AbstractPhysicalObject.Realize`, `On.SaveState.AbstractPhysicalObjectFromString`, `On.DataPearl.UniquePearlMainColor`, `On.SLOracleBehaviorHasMark.MoonConversation.AddEvents` | Dùng `IDAndRippleLayerString` khi serialize `AbstractPhysicalObject` |

### 3.4. Nhóm Vật lý, Camera & Shaders (**370 Shaders** trong `RainWorld.Shaders`)

| Mục tiêu | Hook (`On.*` / `IL.*`) | Chi tiết sử dụng |
|---|---|---|
| Nạp custom Shader (AssetBundle) | `On.RainWorld.OnModsInit` → `self.Shaders["MyShader"] = FShader.CreateShader(...)` | `RainWorld.Shaders` (370 shader gốc + MSC + Watcher) đã tạo xong trước `OnModsInit` |
| Can thiệp Camera, Palette, Layer | `On.RoomCamera.ChangeRoom`, `On.RoomCamera.ApplyPalette`, `On.RoomCamera.DrawUpdate`, `On.RoomCamera.MoveCamera_Room_int` | Nhớ `RoomCamera` có **15 `SpriteLayers`** (thêm `"Sand"` index `6` và `"WarpPoint"` index `12`) |
| Sửa vật lý va chạm / địa hình / cát | `On.BodyChunk.Update`, `On.PhysicalObject.Collide`, `On.Room.Update` | Hỗ trợ nước đảo ngược `room.waterInverted` và cát `BodyChunk.sandSubmersion` / `burrow` |
| Tương thích hiệu ứng Ripple | `RainWorld.TryGetRippleMaskedShaderVariant(int layer, string shaderName)` | Helper mới trong `RainWorld` chọn biến thể `*BothSides` / `*RippleSide` (như `RippleBasic`, `LightSourceRippleSide`, `PlayerCamoMask`, `WarpTear`, `MudOverlay`, `Sandstorm`, `WeaverThread`) |

### 3.5. Nhóm UI, Menus & Remix (`Menu`, `Menu.Remix`, `OptionInterface`)

| Mục tiêu | Hook (`On.*` / `IL.*`) | Chi tiết sử dụng |
|---|---|---|
| Tạo màn hình cấu hình Remix | Kế thừa `OptionInterface`, gọi `MachineConnector.SetRegisteredOI(MOD_ID, oi)` trong `OnModsInit` | Bind khóa bằng `config.Bind<T>(key, defaultVal, info)` — **`key` chỉ được chứa chữ, số và `_`**! Config lưu tại `<PersistentDataPath>/ModConfigs/<mod.id>.txt`. Dựng UI trong `override void Initialize()` bằng `Menu.Remix.MixedUI` (`OpTab`, `OpCheckBox`, `OpSlider`, `OpKeyBinder`, `OpColorPicker`, `OpComboBox`...). |
| Thêm nút / sửa Menu chính & chọn Slugcat | `On.Menu.MainMenu.ctor`, `On.Menu.MainMenu.Singal`, `On.Menu.SlugcatSelectMenu.ctor`, `On.Menu.SlugcatSelectMenu.UpdateSelectedSlugcatInMiscProg` | *(Lưu ý lỗi chính tả gốc `Singal` thay vì `Signal` trong `Menu.Menu`!)* |
| Thêm thành phần HUD trong game | `On.HUD.HUD.InitSinglePlayerHud`, `On.HUD.HUD.InitMultiplayerHud`, `On.HUD.HUD.Update` | Gắn `HudPart` mới vào `self.AddPart(...)`, vẽ lên container `"HUD"` hoặc `"HUD2"` |
| Thêm Custom `MainLoopProcess` | `On.ProcessManager.PostSwitchMainProcess` | Khởi tạo lớp con `MainLoopProcess` khi `ID == MyProcessID` |

---

## 4. Tổng hợp các Gotchas thực tế đã kiểm chứng trên bản cài đặt `v1.11.8`

1. **`Timeline` tách khỏi `SlugcatStats.Name` — các overload cũ đều `[Obsolete]`!**
   - `WorldLoader`, `OverWorld.LoadWorld`, `World.LoadWorld`, `RoomSettings.Load`, `Region.GetFullRegionOrder`, `SlugcatStats.SpearSpawnModifier` đều chuyển sang nhận **`SlugcatStats.Timeline`**. Hook vào overload `SlugcatStats.Name` cũ trong `v1.11.8` sẽ **không chạy** khi game gọi trực tiếp overload `Timeline` mới!
2. **`Timeline.Watcher` KHÔNG nằm trong `SlugcatStats.SlugcatTimelineOrder()`!**
   - Mọi so sánh `AtOrBeforeTimeline(Timeline.Watcher, ...)` và `AtOrAfterTimeline(Timeline.Watcher, ...)` đều trả về `false`. Đừng giả định Watcher nằm trước hay sau Saint trên trục thời gian tuyến tính.
3. **`RainWorldGame.Win` đổi chữ ký sang 2 tham số!**
   - Chữ ký thực tế ở `v1.11.8`: `public void Win(bool malnourished, bool fromWarpPoint)`. Mọi mod viết cho Downpour 1.9 hook `On.RainWorldGame.Win` với 1 tham số sẽ không biên dịch hoặc lỗi chữ ký delegate.
4. **`RegionGate.MeetRequirement` tự trả `false` khi `player.maxRippleLevel >= 1f`!**
   - Nếu mod cấp Ripple Level cho người chơi (hoặc test region bằng Watcher sau khi có Ripple), các Karma Gate tiêu chuẩn sẽ từ chối mở trừ khi móc thủ công getter của `MeetRequirement` bằng `new MonoMod.RuntimeDetour.Hook(typeof(RegionGate).GetProperty(nameof(RegionGate.MeetRequirement)).GetGetMethod(), ...)` *(HookGen trong `HOOKS-Assembly-CSharp.dll` bỏ qua property getter/setter nên **không tồn tại** `On.RegionGate.get_MeetRequirement`!)*.
5. **`StaticWorld.InitStaticWorld()` chạy SAU `RainWorld.OnModsInit()` trong `ProcessManager.CleanSlate()`!**
   - Mọi chỉnh sửa trực tiếp lên `StaticWorld.creatureTemplates` trong `OnModsInit` sẽ bị xóa sạch ngay sau đó. Phải hook `On.StaticWorld.InitCustomTemplates` / `On.StaticWorld.InitStaticWorldRelationships` (hoặc `On.StaticWorld.InitStaticWorld`).
6. **`ModManager.WrapModInitHooks()` tự động tắt mod nếu `OnModsInit` ném Exception!**
   - Nếu một hook `On.RainWorld.OnModsInit` (hoặc `PreModsInit` / `PostModsInit` / `LoadResources` / `UnloadResources` / `OnModsDisabled`) văng exception không bắt, game hiện hộp thoại bắt thoát và tắt mod đó. Luôn bọc thân `OnModsInit` trong `try { ... } catch (Exception ex) { Logger.LogError(ex); }` và dùng biến cờ `private bool isInit;` chống đăng ký hook trùng!
7. **`Dragons.PublicDragon` tự động publicize runtime cho mọi plugin mod!**
   - Modder trên bản cài đặt này biên dịch trực tiếp với `BepInEx/utils/PUBLIC-Assembly-CSharp.dll` (cùng MVID `90dcf104-fbdf-4d42-b147-5089d56af681` với `Assembly-CSharp.dll`). `Dragons.PublicDragon.Patcher` sẽ tự tiêm `IgnoresAccessChecksTo("Assembly-CSharp")` và `SkipVerification` lúc load mod.
8. **`RoomCamera.SpriteLayers` đã tăng lên 15 layer & `PlayerGraphics` thay đổi số lượng sprite!**
   - Có thêm layer `"Sand"` (`6`) và `"WarpPoint"` (`12`). Đồng thời Watcher và MSC đều thay đổi `sLeaser.sprites.Length` của `PlayerGraphics` — không bao giờ giả định độ dài cố định `12`/`13` và không ghi đè shader sprite của Watcher mà quên `RippleBasicBothSides` / `PlayerCamoMask`.
9. **`WorldLoader` & `RoomPreparer` chạy đa luồng (background threads)!**
   - `WorldLoader.UpdateThread`, `FindingCreaturesThread`, `CreatingAbstractRoomsThread`, `RoomPreparer.UpdateThread` chạy ngoài `RainWorld.MainThread`. Không gọi UnityEngine API (`Resources.Load`, `Shader.*`, `Texture2D`, `GameObject`) bên trong hook của các hàm worker này — chỉ thao tác dữ liệu thuần C# hoặc đẩy về Main Thread (`Room.Loaded`, `WorldLoader.CreatingWorld`).
10. **Lỗi chính tả kinh điển trong tên hàm gốc `Assembly-CSharp.dll` (phải viết y hệt khi hook!):**
    - `RainWorld.ProcessManagerInitializsation()` *(có chữ `zs`)*
    - `UpdatableAndDeletable.slatedForDeletetion` *(có `tet`)*
    - `Menu.Menu.Singal(...)` *(chữ `ng` đảo ngược)*
    - `CreatureTemplate.damageRestistances` *(thừa chữ `t`)*
    - `PhysicalObject.impactTreshhold` *(thiếu chữ `h` đầu, thừa `h` sau)*
    - `Creature.Consious`, `Creature.newToRoomInvinsibility`, `ArtificialIntelligence.agressionTracker`, `Player.warpExhausionTime`!
