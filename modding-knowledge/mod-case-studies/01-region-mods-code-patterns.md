# Nghiên cứu Thực chiến: Kiến trúc Code, Shader, POM & Mechanics của 3 Workshop Region Mods (Rain World `v1.11.8` / Watcher)

> **Mục tiêu tài liệu**: Phân tích ngược (REA static metadata + IL/C# decompilation) 3 workshop region mod tiêu biểu để chưng cất các mẫu kiến trúc C#, Unity AssetBundle shader, POM/Manual `PlacedObject`, `RoomEffect`, `RoomSpecificScript`, âm thanh, Remix UI, Watcher `v1.11.8` hooks, các cạm bẫy đã xuất hiện trong binary thực tế, và **Blueprint Specs** cho 2 starter template mới (`custom-shader-assetbundle-starter` & `region-mechanics-starter`).
>
> **Phạm vi đối tượng (Strictly Read-Only)**:
> 1. `Metastasis` (`Metastasis\plugins\Metastasis.dll`) — Tier 1: Minimalist Region Cosmetic Plugin
> 2. `Rain Garden` (`Rain_Garden\plugins\RainGarden.dll`) — Tier 2: Bespoke Region Mechanics + Shaders + POM + Manual Items
> 3. `Raincord 100k Gallery Region` (`Raincord_100k_Gallery_Region\newest\plugins\Raincord100k.dll`) — Tier 3: Megaregion Showcase + `newest/` + Watcher API + Fisobs + SlugBase + Remix OI

---

## 1. Bằng chứng REA & Ma trận So sánh 3 Tier Kiến trúc

Tất cả 3 assembly đều biên dịch hướng mục tiêu `.NETFramework,Version=v4.8` và đã được kiểm chứng metadata tĩnh bằng `rea inspect-managed-artifact`, `rea inspect-managed-members`, `rea project-managed-application-graph`, kết hợp kiểm tra mã nguồn giải biên dịch (`ilspycmd`).

### 1.1. Bảng Bằng chứng Tĩnh (REA Evidence)

| Thuộc tính | `Metastasis.dll` | `RainGarden.dll` | `Raincord100k.dll` |
| :--- | :--- | :--- | :--- |
| **Mod ID / Phiên bản (`modinfo.json`)** | `metastasis` (`v1.0`) | `frabjouspolygon.raingarden` (`v1.2.5`) | `raincord_100k` (`v1.0.3`) |
| **Vị trí nạp DLL** | `plugins/Metastasis.dll` | `plugins/RainGarden.dll` | **`newest/plugins/Raincord100k.dll`** |
| **Kích thước / Cấu hình build** | `7,680 B` (`Debug` + `.pdb`) | `94,720 B` (`Debug`) | `126,976 B` (`Release`) |
| **SHA-256 (rút gọn)** | `b37fe1e3b29d0453...` | `df845771653f86a7...` | `917623dd71518603...` |
| **MVID** | `1b3b79e6-cecb-48be-ace8-e7b202c0ac18` | `b7feb00d-67e6-4bfe-879f-c3c8b492c620` | `a78fe640-4496-4169-abcc-d8ec2f5cfb2e` |
| **REA Artifact Evidence ID** | `ev_5961d0a1931f47aeca9a18cb0125310ece1b91f7d743f5b5762706877ee23df9` | `ev_7e8902ef8f57cd50886d906a631e695d55597d15226cf0078cd6ea6e5e02bf8c` | `ev_d6e94921eafdd780290accd5fe8f72c4159765964f305abcc24ceb3bf1d260e9` |
| **REA Members Evidence ID** | `ev_7dc4e579fb36f35c35000c040a3cda1d0d4b7662b0fea2888221c82386c1c583` | `ev_22672c27f20f947c26c0be4c9e0a78486190cc3d130ead072592f3860143f30c` | `ev_0e1c59737c0f2270774b93e0c6844e76cc7c3d7d278f6f858eee872f4f7f843c` |
| **Quy mô (Types / Fields / Methods)** | `4` / `6` / `7` | `44` / `209` / `256` | `108` / `402` / `458` |
| **Call Edges / Field Accesses** | `35` / `29` | `2,664` / `2,445` | `3,375` / `2,854` |
| **External Mod DLL Refs** | *Không có* (0 DLL bên thứ ba) | `Pom@3.1.0.0` | `Pom@3.0.0.0`, `Fisobs@4.0.6.0`, `MonoMod.Utils@21.9.19.1`, `Mono.Cecil@0.10.4.0` |
| **Unity Modules ngoài `CoreModule`** | *Không có* | `UnityEngine.AssetBundleModule`, `UnityEngine.InputLegacyModule` | `UnityEngine.AssetBundleModule`, `UnityEngine.ImageConversionModule`, `Unity.Mathematics` |
| **Số lượng Hook (`On.*` / `IL.*`)** | `3` `On.*` / `0` `IL.*` | `24` `On.*` / `0` `IL.*` | `32` `On.*` / `7` `IL.*` |

### 1.2. Ma trận Tính năng & Kiến trúc 3 Tier

| Hệ thống | Tier 1: `Metastasis` | Tier 2: `Rain Garden` | Tier 3: `Raincord 100k` |
| :--- | :--- | :--- | :--- |
| **Triết lý thiết kế** | Dữ liệu/CRS gánh 95%; C# chỉ làm 2 cosmetic patch cực gọn | Region độc lập có cơ chế vật lý, background, shader, item tự viết không cần Fisobs | Megaregion cộng đồng tích hợp đầy đủ Campaign, Watcher, Fisobs, Remix UI, Custom Process |
| **Custom Shaders & AssetBundle** | Không | `assetbundle/rfroomdarken` (`fp.LevelColorAlpha`, `fp.CloudStill`) | `assetbundles/reflection` (`Reflection`, `WaterReflection`) |
| **Custom `PlacedObject`** | Không (dùng CRS/RegionKit) | POM `RegisterFullyManagedObjectType` (5 loại) + Manual `PlacedObject` (3 item) | POM `RegisterManagedObject<T,D,R>` (3 loại) + Manual `PlacedObject` (6 loại) + Fisobs (`Peanut`) |
| **Custom `RoomEffect` / Background** | Không | `GardenView` (`BackgroundScene`), `PaletteEffCol` (custom effect colors + DayNight) | Dùng RegionKit backgrounds (`assets/RegionKit/Backgrounds/Rf_MoonCity.txt`) |
| **Custom Items & Sandbox** | Không | Manual (`BadMold`, `ToyBoat`, `CitizenMask`) + Moon dialogue | Fisobs (`PeanutFisob` + `AbstractPeanut` + `PeanutIcon` + `PeanutProperties`) |
| **SlugBase / Custom Campaign** | Không | Không | `slugbase/raincord_100k.json` + `timelines/raincord_100k_present.json` + custom `SpawnSpotPickerProcess` |
| **Remix UI & SaveData** | Không | Không | `OptionsMenu : OptionInterface` (bộ sưu tập pearl) + `SaveData` ở `Application.persistentDataPath` |
| **Watcher `v1.11.8` Hooks** | Không | `Player.repelLocusts` + shader `#pragma multi_compile _ RIPPLE` | `On.Room.ForceSpawnWarpPoint`, `On.Region.HasWarpFatigueResistance`, `IL.Watcher.WarpPoint.SuckInCreatures`, `WatcherEnums.CreatureTemplateType.Loach` |
| **Audio / Music** | `music/procedural/M1.txt` + `TH_M1`, `music/m1music.txt` | 5 `SoundID` + `modify/soundeffects/sounds.txt` + `loadedsoundeffects/ambient/` + `mpmusic.txt` + `procedural/RGN.txt` | 1 `SoundID` (`Peanut_Jump`) + `modify/soundeffects/sounds.txt` + CRS pearls & 97 file thoại |

### 1.3. Luồng Nạp & Tích hợp vào Vòng đời Rain World `v1.11.8`

```mermaid
flowchart TD
    A["BepInEx.MultiFolderLoader<br/>(v1.11.8/ -> newest/ -> root)"] --> B["BaseUnityPlugin.Awake / OnEnable"]
    B --> B1["Tier 1 (Metastasis):<br/>Đăng ký 3 On.* hooks"]
    B --> B2["Tier 2 (RainGarden):<br/>On.* hooks + POM RegisterFullyManagedObjectType"]
    B --> B3["Tier 3 (Raincord100k):<br/>On.*/IL.* hooks + Fisobs Content.Register"]

    B1 & B2 & B3 --> C["RainWorld.OnModsInit"]
    C --> C1["Load Atlases<br/>(Futile.atlasManager.LoadAtlas)"]
    C --> C2["Load AssetBundles & Shaders<br/>(AssetBundle.LoadFromFile -> rainWorld.Shaders)"]
    C --> C3["Register ExtEnums & SoundIDs<br/>+ POM RegisterManagedObject + Remix OI"]

    C1 & C2 & C3 --> D["ModManager.RefreshModsLists & TokenCache<br/>(Raincord100k: BuildTokenCache / ReadTokenCache)"]
    D --> E["StaticWorld.InitStaticWorld<br/>(RainGarden: MultiplayerUnlocks.ItemUnlockList)"]
    E --> F["Room.Loaded & RoomCamera<br/>(PlacedObjects, RoomEffect, RoomSpecificScript, Shaders)"]
```

---

## 2. Bootstrap, Dependencies, Thư mục `newest/` & Tương thích Watcher `v1.11.8`

### 2.1. Phân tầng Phụ thuộc (`modinfo.json` vs `[BepInDependency]`)

Cả 3 mod tách bạch rõ phụ thuộc ở cấp dữ liệu/mod manager (`modinfo.json`) và cấp nạp assembly (`[BepInDependency]`):

- **`Metastasis/modinfo.json`**: khai báo `"requirements": ["crs", "regionkit", "howling_rift", "lb-fgf-m4r-ik.modpack"]` và `"priorities": ["howling_rift"]` để đảm bảo dữ liệu vùng `M1` ghi đè đúng thứ tự sau `howling_rift`, trong khi `Plugin.cs` **không** cần bất kỳ `[BepInDependency]` nào vì DLL chỉ dùng vanilla API.
- **`Rain_Garden/modinfo.json`**: khai báo `"requirements": ["pom", "crs", "regionkit"]`. Plugin dùng `[BepInPlugin("frabjouspolygon.raingarden", "Rain Garden", "1.2.5")]` nhưng **quên** gắn `[BepInDependency("rwmodding.coreorg.pom")]` — phụ thuộc hoàn toàn vào thứ tự load của BepInEx.
- **`Raincord_100k_Gallery_Region/modinfo.json`**: khai báo đầy đủ 12 `requirements` (gồm `"moreslugcats"`, `"watcher"`, `"crs"`, `"pom"`, `"regionkit"`, `"slime-cubed.slugbase"`, `"fisobs"`, v.v.) VÀ khóa cứng 3 hard dependency trong C#:
  ```csharp
  [BepInDependency("rwmodding.coreorg.pom", BepInDependency.DependencyFlags.HardDependency)]
  [BepInDependency("io.github.dual.fisobs", BepInDependency.DependencyFlags.HardDependency)]
  [BepInDependency("com.rainworldgame.garrakx.crs.mod", BepInDependency.DependencyFlags.HardDependency)]
  [BepInPlugin("raincord_100k", "Raincord 100k Gallery Region", "1.0")]
  ```

### 2.2. Mô hình Thư mục `newest/` (`ModManager.Mod.NewestPath`)

Như đã xác minh trong [`01-game-loop-and-mod-pipeline.md`](../game-internals/01-game-loop-and-mod-pipeline.md), `BepInEx.MultiFolderLoader` và `AssetManager` của Rain World `v1.11.8` quét ưu tiên theo thứ tự:
1. `<mod_root>/v1.11.8/` (`TargetedPath`)
2. `<mod_root>/newest/` (`NewestPath`)
3. `<mod_root>/` (root mặc định)

`Raincord_100k_Gallery_Region` đặt toàn bộ bản build cho Watcher tại `newest/plugins/Raincord100k.dll`, trong khi giữ toàn bộ asset dùng chung (`assetbundles/`, `modify/`, `slugbase/`, `text/`, `world/`) ở thư mục gốc.
- **Khi nào dùng `newest/plugins/`**: khi mod muốn duy trì song song bản DLL cũ ở `plugins/` (cho Downpour v1.9) và bản DLL mới biên dịch với Watcher `v1.10+`/`v1.11.8` tại `newest/plugins/`.
- **Lưu ý quan trọng**: `ModManager.Mod.hasNewestFolder` chỉ bật `true` cho asset merge nếu `newest/` có nội dung ngoài `plugins/` và `patchers/` — riêng `BepInEx.MultiFolderLoader` vẫn nạp `newest/plugins/*.dll` bình thường.

### 2.3. Idempotent `OnModsInit` — Đối chiếu 3 Biến thể Thực tế

Khi người chơi bật/tắt mod trong Remix menu, `RainWorld.OnModsInit` có thể chạy nhiều lần trong cùng phiên game. Cả 3 mod đều chặn khởi tạo lặp bằng biến cờ `bool`, nhưng xử lý ngoại lệ khác nhau rõ rệt:

| Mod | Cơ chế bảo vệ | Xử lý ngoại lệ | Đánh giá |
| :--- | :--- | :--- | :--- |
| `Metastasis` | `if (!init) { ... init = true; }` | `catch (Exception ex) { Logger.LogError(ex); }` | **Đúng nhất** — log lỗi rõ ràng, không làm sập mod khác |
| `RainGarden` | `if (!IsInit)` (trên `Plugin`) + `Extras.WrapInit` | `catch (Exception ex) { Logger.LogError(ex); throw; }` | **Nguy hiểm** — `throw;` cắt đứt chuỗi `OnModsInit` của các mod nạp sau |
| `Raincord100k` | `Extras.WrapInit(LoadResources)` | `catch (Exception) { }` | **Cạm bẫy ẩn lỗi** — nuốt toàn bộ exception mà không ghi bất kỳ dòng log nào |

**Mẫu chuẩn khuyến nghị cho `v1.11.8`**:
```csharp
private bool _isInit;

private void OnEnable()
{
    On.RainWorld.OnModsInit += RainWorld_OnModsInit;
    On.RainWorld.OnModsDisabled += RainWorld_OnModsDisabled;
}

private void OnDisable()
{
    On.RainWorld.OnModsInit -= RainWorld_OnModsInit;
    On.RainWorld.OnModsDisabled -= RainWorld_OnModsDisabled;
    // Gỡ toàn bộ On.*/IL.* hooks đã đăng ký ở đây
}

private void RainWorld_OnModsInit(On.RainWorld.orig_OnModsInit orig, RainWorld self)
{
    orig(self);
    if (_isInit) return;
    _isInit = true; // Set trước hoặc sau khi load thành công tùy chiến lược retry
    try
    {
        LoadAssetsAndShaders(self);
        RegisterEnums();
    }
    catch (Exception ex)
    {
        Logger.LogError($"[{MOD_ID}] OnModsInit failed: {ex}");
    }
}
```

### 2.4. Tích hợp `SlugBase` + `SlugcatStats.Timeline` & Watcher `v1.11.8` APIs

1. **Custom Timeline chuẩn `v1.11.8` (`Raincord_100k_Gallery_Region`)**:
   - File `slugbase/timelines/raincord_100k_present.json` định nghĩa timeline kế thừa `"White"` (`"base": ["White"], "insert_after": "White"`).
   - File `slugbase/raincord_100k.json` gắn `"world_state": "Raincord100k_Present"`, `"select_menu_scene"`, `"sleep_scene"`.
   - Trong C#, `Constants.Slugcat = new SlugcatStats.Name("Raincord100k")` và `Constants.Timeline = new SlugcatStats.Timeline("Raincord100k_Present")` (lưu ý `register: false` vì SlugBase đã đăng ký 2 `ExtEnum` này từ JSON!).
2. **Watcher `v1.11.8` Warp & Creature Integration (`Raincord100k.Hooks.WarpHooks`, `PlacedObjectRegistration`, `RainGarden.Utils.WarpBus`)**:
   - `On.Room.ForceSpawnWarpPoint`: ép `saveInRegionState = false` cho vùng `"100K"` để các warp point động không ghi rác vào `RegionState`.
   - `On.Region.HasWarpFatigueResistance`: trả về `true` cho vùng `"100K"` giúp người chơi warp tự do trong gallery mà không bị hiệu ứng mệt mỏi.
   - `IL.Watcher.WarpPoint.SuckInCreatures`: chặn `SSOracleSwarmer` bị hút qua warp point trong `"100K"` và buộc `Player` thả `spearOnBack` / `slugOnBack` khi bị hút.
   - `Watcher.WatcherEnums.CreatureTemplateType.Loach`: spawn sinh vật Watcher trực tiếp từ `StaticWorld.GetCreatureTemplate(...)` trong shelter của vùng.
   - `player.repelLocusts = Mathf.Max(player.repelLocusts, 240)` (`RainGarden.Utils.WarpBus`): kích hoạt trường miễn nhiễm locust của Watcher tạm thời sau khi dịch chuyển liên phòng.

---

## 3. Custom `PlacedObject`: So sánh 4 Mô hình Thực chiến (POM vs Manual vs Fisobs)

Việc đặt thực thể/cơ chế tùy biến bằng DevTools trong phòng (lưu vào `*_settings.txt` dưới dòng `PlacedObjects:`) là xương sống của mọi region mod có C#. Ba DLL cung cấp đầy đủ 4 mô hình từ nhẹ đến nặng:

### 3.1. Ma trận Quyết định 4 Mô hình `PlacedObject`

| Tiêu chí | 1. POM Dynamic (`RainGarden`) | 2. POM Strongly-Typed (`Raincord100k`) | 3. Manual Vanilla (`RainGarden` & `Raincord100k`) | 4. Fisobs + Manual (`Raincord100k.Peanut`) |
| :--- | :--- | :--- | :--- | :--- |
| **API Đăng ký** | `Pom.RegisterFullyManagedObjectType(ManagedField[], typeof(T), name, cat)` | `Pom.RegisterManagedObject<TObj, TData, TRepr>(name, cat, singleInstance)` | `new PlacedObject.Type(name, register: true)` + 4 vanilla hooks | `Content.Register(new MyFisob())` + 5 vanilla hooks để đặt trong DevTools |
| **External DLL** | Yêu cầu `Pom.dll` | Yêu cầu `Pom.dll` | **Không cần external mod DLL** | Yêu cầu `Fisobs.dll` |
| **Kiểu dữ liệu `data`** | `ManagedData` (truy cập qua `GetValue<T>("key")`) | Subclass `ManagedData` với `[FloatField]` / `[Vector2Field]` | `PlacedObject.Data` (hoặc tái sử dụng `ConsumableObjectData`, `ResizableObjectData`) | `PlacedObject.ConsumableObjectData` subclass + `EntitySaveData` |
| **DevTools UI** | Tự động sinh `ManagedRepresentation` | Tự động sinh `ManagedRepresentation` | Tự viết `DevInterface.PlacedObjectRepresentation` hoặc tái sử dụng `ConsumableRepresentation` / `ResizeableObjectRepresentation` | Tương tự Manual (hoặc `ConsumableRepresentation`) |
| **Phù hợp cho** | Prototype nhanh vùng hiệu ứng/trigger | Shaders, props, hiệu ứng có nhiều tham số (khuyến nghị khi dùng POM) | Mod muốn **0 phụ thuộc POM**, tái sử dụng UI vanilla, hoặc kiểm soát sâu vòng đời `Room.Loaded` | Custom physical items cần Sandbox unlock, icon động, save/load qua shelter & Scavenger AI |

### 3.2. Mô hình 1 vs 2: POM Dynamic (`RainGarden`) vs Strongly-Typed (`Raincord100k`)

- **POM Dynamic (`RainGarden.PomObj`)**: gọi `Pom.RegisterFullyManagedObjectType(...)` trong `Plugin.OnEnable()` cho 5 loại (`PortalZone`, `PercussionRect`, `BounceRect`, `Pinwheel`, `AngledFan`). Mỗi `Update()` đọc lại `((ManagedData)placedObject.data).GetValue<float>("speed")` — tiện sửa live trong DevTools nhưng kém an toàn kiểu dữ liệu và phải gõ đúng string key.
- **POM Strongly-Typed (`Raincord100k.PomManager`)**: gọi trong `OnModsInit` (`LoadResources`):
  ```csharp
  Pom.RegisterManagedObject<Cloth, ClothData, ManagedRepresentation>("100kCloth", Category, false);
  Pom.RegisterManagedObject<Reflection, ReflectionData, ManagedRepresentation>("100kReflection", Category, true);
  Pom.RegisterManagedObject<WaterReflection, WaterReflectionData, ManagedRepresentation>("100kWaterReflection", Category, true);
  ```
  `ReflectionData : ManagedData` khai báo trực tiếp field public gắn attribute (`[Vector2Field]`, `[FloatField]`), giúp code đọc `Data.mirrorY` trực tiếp không qua string lookup. Tham số thứ 3 (`singleInstance: true`) đảm bảo DevTools chỉ cho phép 1 đối tượng loại đó trong phòng (rất hữu ích cho shader dùng `Shader.SetGlobalFloat`).

### 3.3. Mô hình 3: Manual Vanilla `PlacedObject` (Zero POM Dependency)

Cả `RainGarden.ObjectHooks` (cho `BadMold`, `ToyBoat`, `CitizenMask`) và `Raincord100k.PlacedObjectRegistration` (cho `PearlSpot`, `SpawnSpot`, `ShelterNoSaveZone`, `ShelterLanternMouse/Jetfish/Loach`) đều dùng đúng **4 hook cốt lõi** để tích hợp sạch với DevTools mà không cần POM:

1. `On.DevInterface.ObjectsPage.DevObjectGetCategoryFromPlacedType`: xếp `PlacedObject.Type` vào tab DevTools (có thể dùng sẵn `DevObjectCategories.Gameplay` / `Consumable` / `Creatures` hoặc tự đăng ký tab riêng bằng `new DevObjectCategories("MyRegion", register: true)`).
2. `On.PlacedObject.GenerateEmptyData`: gán `self.data` bằng lớp `PlacedObject.Data` tùy chỉnh (hoặc có sẵn như `PlacedObject.ResizableObjectData`, `PlacedObject.ConsumableObjectData`) **trước** khi gọi `orig(self)` hoặc thay thế trong nhánh `if/else`.
3. `On.DevInterface.ObjectsPage.CreateObjRep`: tạo `DevInterface.PlacedObjectRepresentation` (hoặc tái sử dụng `ConsumableRepresentation` / `ResizeableObjectRepresentation`), chú ý khối `if (pObj == null)` để tạo mới `PlacedObject` tại vị trí chuột khi user bấm thêm trong DevTools, sau đó thêm vào cả `self.tempNodes` và `self.subNodes`.
4. `On.Room.Loaded`: đọc danh sách `self.roomSettings.placedObjects` để spawn thực thể/script tương ứng.

> [!IMPORTANT]
> **Quy tắc vàng trong `On.Room.Loaded` (đã xác minh ở cả `RainGarden` lẫn `Raincord100k`)**:
> Luôn lưu lại `bool firstTimeRealized = self.abstractRoom.firstTimeRealized;` **TRƯỚC** khi gọi `orig(self);`! Bên trong `Room.Loaded` vanilla, cờ `firstTimeRealized` bị đổi thành `false` ngay khi kết thúc hàm. Nếu kiểm tra sau `orig(self)`, mọi consumable/spawn 1 lần sẽ không bao giờ chạy. Ngoài ra, với vật phẩm tiêu hao, luôn kiểm tra `self.game.GetStorySession.saveState.ItemConsumed(self.world, false, self.abstractRoom.index, i)` trước khi tạo `AbstractConsumable`.

### 3.4. Mô hình 4: Hybrid Fisobs + Manual PlacedObject (`Raincord100k.Damoonlord.Peanut`)

Nếu region có **vật phẩm vật lý tùy biến** (nhặt/ném/ăn/lưu trong shelter/hiện trong Sandbox/Scavenger cầm được):
- `RainGarden` chọn tự hook thủ công 12 hàm (`AbstractPhysicalObject.Realize`, `AbstractConsumable.IsTypeConsumable`, `Player.Grabability`, `Player.IsObjectThrowable`, `ItemSymbol.SpriteNameForItem`/`ColorForItem`, `MultiplayerUnlocks.*`, `SLOracleBehaviorHasMark.*`, và thêm vào `MultiplayerUnlocks.ItemUnlockList` trong `On.StaticWorld.InitStaticWorld`). Cách này không cần Fisobs nhưng tốn rất nhiều boilerplate.
- `Raincord100k` dùng `PeanutFisob : Fisob` (đăng ký bằng `Content.Register(new PeanutFisob())` trong `OnEnable`):
  - `PeanutFisob.Parse(World, EntitySaveData, SandboxUnlock?)` tự động lo serialization/deserialization qua shelter và spawn trong Sandbox (hỗ trợ nhiều variant bằng `unlock.Data`: `0` = `Peanut`, `1` = `SuperPeanut`).
  - `PeanutIcon : Icon` nén 3 kênh HSL vào một `int` duy nhất (`Data()` -> `SpriteColor()`).
  - `PeanutProperties : ItemProperties` khai báo `Grabability`, `ScavCollectScore`, `Lethality`, v.v.
  - Phần đặt trong phòng vẫn dùng 5 hook vanilla gọn nhẹ ở `PeanutMeta` (`AbstractConsumable.IsTypeConsumable`, `Room.Loaded`, `DevObjectGetCategoryFromPlacedType`, `GenerateEmptyData`, `CreateObjRep`).

---

## 4. Custom Shaders & Unity AssetBundle Pipeline

Cả `RainGarden` và `Raincord100k` đều biên dịch shader HLSL từ Unity Editor thành Unity AssetBundle, đóng gói kèm trong thư mục mod và nạp lúc `OnModsInit`.

```mermaid
flowchart LR
    U["Unity Editor<br/>(BuildPipeline.BuildAssetBundles)"] --> AB["Mod AssetBundle<br/>assetbundle/ hoặc assetbundles/"]
    AB --> R["AssetManager.ResolveFilePath(...)"]
    R --> L["AssetBundle.LoadFromFile(path)"]
    L --> S["bundle.LoadAsset&lt;Shader&gt;(assetPath)"]
    S --> F["FShader.CreateShader(key, shader)"]
    F --> D["rainWorld.Shaders[key] = fShader"]
    D --> SP["FSprite.shader = rainWorld.Shaders[key]"]
    SP --> C["RoomCamera Layer<br/>(Foreground / GrabShaders)"]
```

### 4.1. So sánh 2 Kiến trúc Shader Thực chiến

| Khía cạnh | `RainGarden` (`fp.LevelColorAlpha`, `fp.CloudStill`) | `Raincord100k` (`Reflection`, `WaterReflection`) |
| :--- | :--- | :--- |
| **Đường dẫn AssetBundle** | `assetbundle/rfroomdarken` (không cần kèm `.manifest` ở runtime) | `assetbundles/reflection` (kèm `.manifest` tham khảo) |
| **Asset Path trong Bundle** | `"Assets/Shaders/LevelColorAlpha.shader"`, `"Assets/Shaders/CloudStill.shader"` | `"Assets/Shaders/Reflection.shader"`, `"Assets/Shaders/WaterReflection.shader"` |
| **Đăng ký vào `RainWorld.Shaders`** | `self.Shaders.Add("fp.LevelColorAlpha", ...)` *(dễ lỗi trùng key)* | `Custom.rainWorld.Shaders[shaderName] = fShader;` *(an toàn idempotent)* |
| **Container `RoomCamera`** | `"Foreground"` (`AngledFan` dùng `FSprite` đổi atlas frame mỗi tick) | `"GrabShaders"` (`Reflection` vẽ `FSprite("pixel")` kéo giãn theo `Data.size`) |
| **Truyền tham số Uniform** | Dùng texture/palette toàn cục của Rain World (`_PalTex`, `_LevelTex`, `_RippleMask`) | Cache `Shader.PropertyToID("_ReflectionMirrorY")` (`int`) + `Shader.SetGlobalFloat(...)` trong `Update()` |

### 4.2. Tương thích Shader với Watcher `v1.11.8` (Từ `Rain_Garden/shaders/LevelColorAlpha.shader`)

Khi viết custom shader tương tác với hình học level hoặc palette của Rain World `v1.11.8` (Watcher DLC), cần chú ý các `#pragma` và include thực tế đang chạy trong `LevelColorAlpha.shader`:
- `#pragma target 3.0`
- `#pragma multi_compile _ RIPPLE` — tương thích cơ chế Ripple/Camo của Watcher (`_RippleMask`, `_GameplayRippleMask`).
- `#pragma multi_compile _ COMBINEDLEVEL` — tương thích chế độ gộp texture level.
- `#pragma multi_compile_local _ levelheat` & `#pragma multi_compile_local _ levelmelt` — tương thích hiệu ứng nóng/tan chảy.
- Tags chuẩn Futile: `Tags { "Queue"="Transparent" "IgnoreProjector"="True" "RenderType"="Transparent" }`, `ZWrite Off`, `Blend SrcAlpha OneMinusSrcAlpha`, `Lighting Off`, `Cull Off`.

### 4.3. Lưu ý Quan trọng về Layer & Uniforms trên `v1.11.8`

- **15 `SpriteLayers` trên `v1.11.8`**: Như đã kiểm chứng trong [`02-world-region-room-internals.md`](../game-internals/02-world-region-room-internals.md), Rain World `v1.11.8` thêm `"Sand"` (#6) và `"WarpPoint"` (#12). Luôn gọi `rCam.ReturnFContainer("Foreground")` hoặc `rCam.ReturnFContainer("GrabShaders")` theo **tên chuỗi**, tuyệt đối không truy cập `rCam.SpriteLayers[index]` bằng số cứng.
- **Null-guard khi nạp AssetBundle**: luôn kiểm tra `string path = AssetManager.ResolveFilePath(...)`, `File.Exists(path)`, `bundle != null`, và `shader != null` trước khi gọi `FShader.CreateShader`. Nếu thiếu file bundle (ví dụ khi người dùng mới clone template chưa build Unity), fallback về `rainWorld.Shaders["Basic"]` và ghi log cảnh báo thay vì crash game.
- **Tránh xung đột `Shader.SetGlobalFloat`**: `Raincord100k.Reflection` gọi `Shader.SetGlobalFloat(...)` trong `Update()`, điều này hoạt động an toàn **chỉ vì** `Pom.RegisterManagedObject(..., singleInstance: true)` giới hạn 1 instance/phòng. Nếu cần nhiều sprite khác tham số trong cùng phòng, hãy mã hóa tham số vào `FSprite.color` (RGBA) hoặc `alpha`, hoặc dùng `FSprite.scaleX/scaleY` để truyền qua vertex shader thay vì global shader float.

---

## 5. `RoomEffect`, `BackgroundScene`, `RoomSpecificScript`, Audio, UI & Megaregion Systems

### 5.1. Custom `RoomEffect`, `BackgroundScene` & Dynamic Effect Colors (`RainGarden`)

1. **Đăng ký & Phân loại DevTools**:
   ```csharp
   public static RoomSettings.RoomEffect.Type GardenView = new RoomSettings.RoomEffect.Type("GardenView", register: true);
   public static RoomSettings.RoomEffect.Type PaletteEffCol = new RoomSettings.RoomEffect.Type("PaletteEffCol", register: true);
   ```
   Hook `On.DevInterface.RoomSettingsPage.DevEffectGetCategoryFromEffectType` để đưa effect vào đúng tab trong DevTools — dùng `DevInterface.RoomSettingsPage.DevEffectsCategories` (các giá trị vanilla gồm `Gameplay`, `Lighting`, `WaterAndFlooding`, `Decorations`, `Insects`, `Unsorted`, hoặc tự tạo tab riêng như `RainGarden` làm với `new DevEffectsCategories("Rain Garden", register: true)`).
2. **Spawn `BackgroundScene` theo `RoomEffect`**: trong `On.Room.Loaded`, duyệt `self.roomSettings.effects` (hoặc gọi `self.roomSettings.GetEffect(Enums.GardenView)`) — nếu tìm thấy thì `self.AddObject(new GardenView(self, effect))`. Bên trong `GardenView : BackgroundScene`, dùng các `BackgroundSceneElement` với vanilla shader `"Background"` và `"AncientUrbanBuilding"` cùng độ sâu `depth` để tạo parallax nhiều lớp.
3. **Đọc Effect Colors trực tiếp từ Palette PNG (`PaletteEffCol`)**: hook `On.RoomCamera.ApplyEffectColorsToPaletteTexture(orig, self, ref texture, color1, color2)` để lấy mẫu pixel tại cột `(30, 4)/(30, 12)` và `(30, 2)/(30, 10)` của `paletteA`/`paletteB` (có hỗ trợ nội suy qua `duskPalette`/`nightPalette` khi bật `DayNight`). *Cảnh báo*: nhớ hủy (`UnityEngine.Object.Destroy`) hoặc cache các `Texture2D` tạm tải bằng `AssetManager.SafeWWWLoadTexture` để tránh rò rỉ VRAM!

### 5.2. `RoomSpecificScript` — Kiểm chứng Dispatch trong `Assembly-CSharp.dll`

Kiểm tra trực tiếp `Room.Loaded` và `RoomSpecificScript.AddRoomSpecificScript` trong `Assembly-CSharp.dll` (`v1.11.8`) cho thấy chuỗi gọi chính xác:
```csharp
// Room.Loaded():
if (roomSettings.roomSpecificScript)
{
    RoomSpecificScript.AddRoomSpecificScript(this);
}

// RoomSpecificScript.AddRoomSpecificScript(Room room):
// 1. Vanilla switch (room.abstractRoom.name)
// 2. if (ModManager.MSC)     MSCRoomSpecificScript.AddRoomSpecificScript(room);
// 3. if (ModManager.Watcher) WatcherRoomSpecificScript.AddRoomSpecificScript(room);
```

- **Điều kiện bắt buộc**: file `*_settings.txt` của phòng **phải** bật `RoomSpecificScriptActive: ON`, nếu không hook sẽ không bao giờ được gọi.
- **Lựa chọn hook đúng**: luôn hook **`On.RoomSpecificScript.AddRoomSpecificScript`** cho region mod thông thường (chạy bất kể có bật MSC hay Watcher hay không). `RainGarden` mắc lỗi khi hook `On.MoreSlugcats.MSCRoomSpecificScript.AddRoomSpecificScript` dù `modinfo.json` không yêu cầu MSC!
- **Guard Story vs Expedition**: áp dụng guard tương tự `RainGarden` nếu script chỉ chạy trong Story:
  `if (room.game.IsStorySession && (!ModManager.Expedition || !room.game.manager.rainWorld.ExpeditionMode))`.

### 5.3. Region-Scoped Cosmetics, Physics & Cross-Room Teleport

- **Zero-Subclass Creature Skinning (`Metastasis.Plugin`)**:
  - `On.LizardGraphics.DrawSprites`: kiểm tra đúng vùng (`string.Equals(self.lizard?.room?.world?.name, "M1", StringComparison.OrdinalIgnoreCase)`), duyệt `sLeaser.sprites` và thay `sprite.element = Futile.atlasManager.GetElementWithName(altName)` nếu `Futile.atlasManager.DoesContainElementWithName(altName)` trả về `true`. Hoàn toàn không cần tạo loại sinh vật mới!
  - `On.WaterDrip.ApplyPalette`: lọc theo vùng và ghi đè `self.colors[1]` để đổi màu giọt nước thành máu.
- **Vật lý va chạm theo vùng đặt (`RainGarden.Hooks`)**:
  - `On.PhysicalObject.TerrainImpact`: kiểm tra đối tượng nằm trong hộp của `PercussionRect` (phát âm thanh nhạc cụ theo vận tốc va chạm) hoặc `BounceRect` (đẩy ngược vận tốc & đặt `player.stun = 0` để tránh choáng khi nảy).
- **Dịch chuyển liên phòng an toàn (`RainGarden.PortalZone` + `TeleportBus` + `Utils.WarpBus`)**:
  - Di chuyển `AbstractPhysicalObject`/`AbstractCreature` giữa 2 phòng bằng `Move` / `ChangeRooms`, đẩy qua hàng đợi `TeleportBus` chờ `room.aimap != null` ở phòng đích rồi mới `RealizeInRoom()` + `abstractAI.NewWorld(...)` + `InitiateAI()`, đồng thời đặt `player.repelLocusts = Mathf.Max(..., 240)` cho Watcher.

### 5.4. Custom Audio, Ambient & Music Pipeline

1. **Custom `SoundID` (`RainGarden`, `Raincord100k`)**:
   - Đăng ký `ExtEnum`: `MySound = new SoundID("MySound", register: true);` (nhớ `.Unregister()` khi disable).
   - Đặt file `.wav` vào `soundeffects/` và đăng ký trong `modify/soundeffects/sounds.txt`:
     ```text
     [ADD]Peanut_Jump : PeanutJumpSnd/vol=0.15
     [ADD]ChimeImpactA/dopplerFac=0.0/rangeFac=1 : ChimeImpactA/vol=1.0/minPitch=1.0/maxPitch=1.0
     ```
2. **Ambient & Music (thuần dữ liệu, không cần C#)**:
   - Ambient lặp đặt tại `loadedsoundeffects/ambient/*.ogg` (khai báo trong `*_settings.txt` của phòng).
   - Threat music đặt tại `music/procedural/<REGION>.txt` + các track layer `TH_<REGION> - *.ogg` (`Metastasis` & `Rain_Garden`).
   - Song playback đặt tại `music/songs/*.ogg` và bổ sung vào `modify/music/mpmusic.txt` (`[ADD]TrackName`) để xuất hiện trong trình phát nhạc/DevTools.

### 5.5. Pearls, Dialogues, HUD, Custom Process, Remix UI & Megaregion Infrastructure (`Raincord100k`)

- **Custom Pearls & Multi-Slugcat Dialogues**:
  - Đăng ký qua CRS `modify/CustomPearls.txt`: `[ADD]ID : MainHex : HighlightHex : ConvFileName`.
  - File hội thoại tại `text/text_eng/<ConvFileName>.txt`; hỗ trợ bản đọc riêng cho từng slugcat bằng hậu tố `-Artificer.txt`, `-Spear.txt`.
  - `On.DataPearl.Update` tạo hiệu ứng `PearlPing` nhắc người chơi các pearl chưa đọc; `On.ScavengerAI.CollectScore_PhysicalObject_bool` trả về `0` để Scavenger không trộm mất pearl chưa đọc!
- **Custom HUD & `Conversation.IOwnAConversation`**:
  - `RoomCredit` hiển thị tên tác giả phòng trực tiếp qua `room.game.cameras[0].hud.dialogBox` (`InitDialogBox()` nếu null).
  - `PearlHologram : HudPart` quản lý theo vòng đời `RainWorldGame` bằng `ConditionalWeakTable<RainWorldGame, PearlHologram>`, chặn input di chuyển trong `On.Player.checkInput` khi người chơi giữ nút `spec` đọc pearl.
- **Remix `OptionInterface` & Lightweight `SaveData`**:
  - Đăng ký trong `OnModsInit`: `MachineConnector.SetRegisteredOI("raincord_100k", new OptionsMenu());`.
  - `OptionsMenu` dùng `OpScrollBox`, `OpSimpleButton` subclass (`OpPearlButton`), `OpLabelLong` (tính chiều cao động bằng `GetDisplaySize().y`) kết hợp file text phẳng lưu trong `Application.persistentDataPath`.
- **Custom `MainLoopProcess` & Dynamic Spawn**:
  - Đăng ký `new ProcessManager.ProcessID("100k_SpawnSpotProcess", register: true)`, hook `On.ProcessManager.PostSwitchMainProcess` để khởi tạo `SpawnSpotPickerProcess : Menu.Menu`, chuyển luồng từ `On.Menu.SlugcatSelectMenu.StartGame`, và ghi đè điểm xuất phát bằng `On.SaveState.GetStoryDenPosition` + `On.SaveState.GetFinalFallbackShelter`.
- **TokenCache Pre-Indexing cho Megaregion (`TokenCacheHooks`)**:
  - Hook bộ 4: `On.ModManager.RefreshModsLists` (nếu thiếu file cache trong `World/indexmaps/` thì set `modById.checksumChanged = true` để ép game build lại cache), `On.RainWorld.ClearTokenCacheInMemory`, `On.RainWorld.BuildTokenCache` (quét `*_settings.txt` bằng `AssetManager.ListDirectory` và lưu chỉ mục `PlacedObjects` ra `mergedmods/World/IndexMaps/`), và `On.RainWorld.ReadTokenCache`.
- **Tối ưu Tick Megaregion & Shelter Companions (`WorldHooks`, `ShelterHooks`, `DevToolsHooks`)**:
  - `IL.RainWorldGame.Update`: với vùng có hàng trăm phòng, tăng tốc cập nhật 2 `AbstractRoom` mỗi frame với `timePassed = NumberOfRooms / 4`.
  - `ShelterHooks`: gắn thẻ sinh vật thân thiện trong shelter bằng `ConditionalWeakTable<AbstractCreature, object>`, kết hợp `On.ShelterDoor.DoorClosed` xóa vật thể trong `ShelterNoSaveZone` và 3 IL hooks (`ShelterDoor.Update`, `AbstractCreature.RealizeInRoom`, `Player.UpdateMSC`).
  - `DevToolsHooks`: hook `On.DevInterface.RoomSettingsPage.ctor` và `On.DevInterface.SoundPage.ctor` thay menu template mặc định bằng `DevInterface.ButtonWithSelectPanel` khi vùng có quá nhiều settings template.

---

## 6. Bảng Tra cứu Hook Points & 12 Cạm bẫy Thực tế từ 3 Shipped DLLs

### 6.1. Bảng Hook Points Xác minh (Tất cả đã kiểm chứng trong 3 DLL & `v1.11.8`)

> [!NOTE]
> `HOOKS-Assembly-CSharp.dll` **không sinh hook cho C# property getter/setter** (không có `On.*.get_*` hay `On.*.set_*`). Khi cần hook một property (ví dụ `RegionGate.MeetRequirement`), luôn dùng `new MonoMod.RuntimeDetour.Hook(typeof(T).GetProperty("Prop").GetGetMethod(), ...)` như hướng dẫn ở [`05-hook-points-and-watcher-api.md`](../game-internals/05-hook-points-and-watcher-api.md). Trong IL hooks, vẫn có thể match lời gọi getter bằng `x.MatchCallOrCallvirt(typeof(T).GetProperty("Prop").GetGetMethod())`.

| Nhóm | Hook (`On.*` / `IL.*`) | Nguồn xác minh | Công dụng thực chiến |
| :--- | :--- | :--- | :--- |
| **Bootstrap & Cache** | `On.RainWorld.OnModsInit` | Cả 3 mod | Nạp AssetBundle/Shaders, Atlases, `ExtEnum`, POM, Remix OI |
| **Bootstrap & Cache** | `On.StaticWorld.InitStaticWorld` | `RainGarden` | Thêm `SandboxUnlockID` vào `MultiplayerUnlocks.ItemUnlockList` |
| **Bootstrap & Cache** | `On.ModManager.RefreshModsLists`, `On.RainWorld.BuildTokenCache`, `ReadTokenCache`, `ClearTokenCacheInMemory` | `Raincord100k` | Quét & cache chỉ mục `PlacedObjects` toàn region tại thời điểm build token cache |
| **Room & PlacedObject** | `On.Room.Loaded` | `RainGarden`, `Raincord100k` | Spawn `BackgroundScene` từ `RoomEffect`, khởi tạo custom `PlacedObject` (nhớ lưu `firstTimeRealized` trước `orig`) |
| **Room & PlacedObject** | `On.RoomSpecificScript.AddRoomSpecificScript` *(ưu tiên hơn `On.MoreSlugcats.MSCRoomSpecificScript.AddRoomSpecificScript`)* | `Assembly-CSharp.dll` / `RainGarden` | Gắn script riêng cho từng phòng có `RoomSpecificScriptActive: ON` |
| **Room & PlacedObject** | `On.PlacedObject.GenerateEmptyData` | `RainGarden`, `Raincord100k` | Khởi tạo `PlacedObject.Data` cho custom `PlacedObject.Type` không dùng POM |
| **DevTools UI** | `On.DevInterface.ObjectsPage.CreateObjRep`, `DevObjectGetCategoryFromPlacedType` | `RainGarden`, `Raincord100k` | Tạo handle/panel DevTools và phân tab cho custom `PlacedObject` |
| **DevTools UI** | `On.DevInterface.RoomSettingsPage.DevEffectGetCategoryFromEffectType` | `RainGarden` | Phân tab DevTools cho custom `RoomSettings.RoomEffect.Type` |
| **DevTools UI** | `On.DevInterface.RoomSettingsPage.ctor`, `On.DevInterface.SoundPage.ctor`, `On.DevInterface.RoomPanel.Update` | `Raincord100k` | Tùy biến giao diện DevTools (template picker cho megaregion, debug map) |
| **Visuals & Palette** | `On.RoomCamera.ApplyEffectColorsToPaletteTexture` | `RainGarden` | Ghi đè Effect Colors động từ palette PNG (hỗ trợ `DayNight`) |
| **Visuals & Palette** | `On.WaterDrip.ApplyPalette`, `On.LizardGraphics.DrawSprites` | `Metastasis` | Tùy biến màu/sprite theo vùng (`world.name`) mà không tạo subclass |
| **Physics & Player** | `On.PhysicalObject.TerrainImpact` | `RainGarden` | Kích hoạt âm thanh/bật nảy khi vật thể chạm địa hình trong vùng đặt |
| **Physics & Player** | `On.Player.Update`, `On.Player.checkInput`, `On.Player.Grabability`, `On.Player.IsObjectThrowable`, `On.SlugcatHand.Update` | `RainGarden`, `Raincord100k` | Chặn input cho HUD tùy chỉnh, xử lý cầm/ném/đeo item custom |
| **Items & Oracles** | `On.AbstractPhysicalObject.Realize`, `On.AbstractConsumable.IsTypeConsumable` | `RainGarden`, `Raincord100k` | Realize custom physical object và đánh dấu consumable không dùng Fisobs |
| **Items & Oracles** | `On.ItemSymbol.SpriteNameForItem`, `ColorForItem`, `On.MultiplayerUnlocks.*`, `On.SLOracleBehaviorHasMark.*` | `RainGarden` | Icon, Sandbox unlock & hội thoại Moon cho manual custom items |
| **Pearls & AI** | `On.DataPearl.Update`, `On.ScavengerAI.CollectScore_PhysicalObject_bool`, `IL.ScavengerAbstractAI.InitGearUp` | `Raincord100k` | Hiệu ứng pearl chưa đọc, ngăn Scavenger trộm pearl, phát gear theo vùng |
| **Process, Save & Shelter** | `On.ProcessManager.PostSwitchMainProcess`, `On.Menu.SlugcatSelectMenu.StartGame`, `On.SaveState.GetStoryDenPosition`, `GetFinalFallbackShelter` | `Raincord100k` | Chèn màn hình `Menu.Menu` tùy chỉnh trước khi vào game & chọn điểm spawn |
| **Process, Save & Shelter** | `On.ShelterDoor.DoorClosed`, `IL.ShelterDoor.Update`, `IL.AbstractCreature.RealizeInRoom`, `IL.Player.UpdateMSC`, `IL.RainWorldGame.Update` | `Raincord100k` | Vùng cấm lưu trong shelter, bạn đồng hành shelter, tăng tốc tick megaregion |
| **Watcher `v1.11.8`** | `On.Room.ForceSpawnWarpPoint`, `On.Region.HasWarpFatigueResistance`, `IL.Watcher.WarpPoint.SuckInCreatures` | `Raincord100k` | Kiểm soát lưu trạng thái warp, miễn nhiễm warp fatigue, lọc vật thể bị hút |
| **Credits & Menu** | `On.MultiplayerUnlocks.ClassUnlocked`, `On.Menu.EndCredits.*`, `IL.Menu.CreditsTextAndImage.ctor` *(compiled, chưa bật ở v1.0.3)* | `Raincord100k` | Ẩn slugcat khỏi Arena, chèn custom EndCredits stages |

### 6.2. 12 Cạm bẫy & Anti-Pattern Thực tế Đã Phát hiện trong 3 DLL

1. **Nuốt ngoại lệ hoặc `throw;` trong `OnModsInit`**: `Raincord100k`'s `Extras.WrapInit` dùng `catch (Exception) {}` khiến lỗi tải shader/atlas biến mất không dấu vết; ngược lại `RainGarden` lại `throw;` làm đứt chuỗi khởi tạo các mod khác. **Fix**: luôn `catch (Exception ex) { Logger.LogError(ex); }` và không rethrow.
2. **Quên `OnDisable()` unhook & `ExtEnum.Unregister()`**: `Metastasis` và `Raincord100k` không hề gỡ hook hay `Unregister()` khi tắt mod; `RainGarden` có `OnDisable()` nhưng bỏ sót `MSCRoomSpecificScript.AddRoomSpecificScript` và `On.StaticWorld.InitStaticWorld`. **Fix**: mọi `+=` trong `OnEnable` phải có `-=` tương ứng trong `OnDisable`, và mọi `ExtEnum(..., register: true)` phải gọi `.Unregister()` trong `OnModsDisabled` / `OnDisable`.
3. **Dùng `Dictionary.Add` cho `RainWorld.Shaders`**: `RainGarden` gọi `self.Shaders.Add("fp.LevelColorAlpha", ...)` — dễ ném `ArgumentException` nếu nạp lại. **Fix**: dùng indexer `self.Shaders["my.Shader"] = fShader;` như `Raincord100k.ShaderLoader`.
4. **Hook nhầm `MSCRoomSpecificScript` cho mod không cần Downpour**: `RainGarden` hook `On.MoreSlugcats.MSCRoomSpecificScript.AddRoomSpecificScript` dù `modinfo.json` không yêu cầu `"moreslugcats"` — script sẽ im lặng không chạy nếu người chơi tắt MSC. **Fix**: luôn hook `On.RoomSpecificScript.AddRoomSpecificScript`.
5. **Unchecked `ILCursor.GotoNext(...)` trong IL hooks**: cả 4 lớp IL hook của `Raincord100k` (`ScavengerHooks`, `ShelterHooks`, `WarpHooks`, `WorldHooks`) đều gọi thẳng `GotoNext(...)` không kiểm tra kết quả — dễ ném `KeyNotFoundException` và làm vỡ toàn bộ hàm vanilla khi game cập nhật patch nhỏ. **Fix**: luôn dùng `if (!c.TryGotoNext(...)) { Logger.LogError(...); return; }`.
6. **Cấp phát `new PlacedObject.Type(...)` trong hot path**: `RainGarden.Hooks.TerrainImpact` tạo `new PlacedObject.Type("PercussionRect")` (và `BounceRect`) mỗi lần có va chạm địa hình thay vì cache biến `static readonly`. **Fix**: cache toàn bộ `ExtEnum` vào trường `static` và so sánh bằng `==`.
7. **Rò rỉ `Texture2D` trong `ApplyEffectColorsToPaletteTexture`**: `RainGarden` tải tối đa 4 `Texture2D` palette mới từ đĩa mỗi lần áp màu nhưng không gọi `UnityEngine.Object.Destroy(...)` cũng không cache theo `paletteIndex`. **Fix**: cache theo `(paletteIndex)` hoặc hủy texture tạm ngay sau `GetPixels()`.
8. **`Shader.SetGlobalFloat` toàn cục cho đối tượng nhiều instance**: `Raincord100k.Reflection` ghi global float mỗi `Update()` — an toàn nhờ `singleInstance: true`, nhưng nếu ai sao chép sang object có nhiều bản sao trong 1 phòng sẽ ghi đè lẫn nhau. **Fix**: ép `singleInstance: true` hoặc truyền dữ liệu per-sprite qua vertex color (`FSprite.color`).
9. **Build `Debug`, ship `.pdb` và để sót log spam**: `Metastasis.dll` và `RainGarden.dll` đều biên dịch `Debug`; `RainGarden.LoadResources` gọi `Futile.atlasManager.LogAllElementNames()` xả hàng nghìn dòng ra log mỗi lần mở game. **Fix**: luôn build `-c Release` và xóa debug dump trước khi phát hành.
10. **Kiểm tra tên region thiếu nhất quán chữ hoa/thường**: `Metastasis` vừa so sánh `region?.name.ToLower() == "m1"` vừa so sánh `world?.name != "M1"`. **Fix**: chuẩn hóa bằng `string.Equals(world?.name, "XX", StringComparison.OrdinalIgnoreCase)`.
11. **Lỗi lặp khóa trong `modify/soundeffects/sounds.txt`**: `Rain_Garden` ghi `minVol=1.0/minVol=0.6` (lặp `minVol` thay vì `vol=` hoặc `minVol`/`maxVol`). **Fix**: kiểm tra cú pháp chuẩn `Name : File/vol=0.5/minPitch=0.95/maxPitch=1.05`.
12. **Quên lưu `firstTimeRealized` trước `orig(self)` trong `On.Room.Loaded`**: nếu đọc `self.abstractRoom.firstTimeRealized` sau `orig(self)`, giá trị luôn là `false`. **Fix**: luôn snapshot `bool firstTime = self.abstractRoom.firstTimeRealized;` ở dòng đầu tiên trước `orig(self)`.

---

## 7. Blueprint Specs cho 2 Starter Templates (Phase 2 — `@knowledge-architect`)

> **Ràng buộc build bắt buộc**: Cả hai template **phải biên dịch sạch bằng `dotnet build -c Release`** đối chiếu trực tiếp với cài đặt Rain World `v1.11.8` cục bộ (`d:\Game\Rain-World-AnkerGames\Rain World\RainWorld_Data\Managed\` + `BepInEx\`) theo đúng quy ước của [`templates/bepinex-plugin/MyRainWorldMod.csproj`](../templates/bepinex-plugin/MyRainWorldMod.csproj) (`net48`, `Microsoft.NETFramework.ReferenceAssemblies` `1.0.3`, `PUBLIC-Assembly-CSharp.dll`, `HOOKS-Assembly-CSharp.dll`, `UnityEngine.AssetBundleModule.dll`). Vì `Pom.dll` và `Fisobs.dll` không có sẵn trong cài đặt vanilla cục bộ, mã C# chính của cả hai template phải **tự đứng độc lập (0 hard ref tới POM/Fisobs)**, kèm hướng dẫn rõ ràng trong `README.md` (hoặc khối chú thích tùy chọn) để nâng cấp lên POM khi cần.

### 7.1. Blueprint A: `modding-knowledge/templates/custom-shader-assetbundle-starter/`

**Mục tiêu**: Bộ khung chuẩn để tải Unity AssetBundle shader an toàn, đăng ký vào `RainWorld.Shaders`, cập nhật uniform bằng `Shader.PropertyToID`, và áp dụng lên một `RoomEffect` toàn màn hình / `FSprite` trên layer `"GrabShaders"` hoặc `"Foreground"` mà không crash nếu chưa build file AssetBundle.

- **Cấu trúc tệp**:
  ```text
  custom-shader-assetbundle-starter/
  ├── CustomShaderMod.csproj
  ├── README.md
  ├── mod/
  │   ├── modinfo.json
  │   └── assetbundles/              # Thư mục đặt file AssetBundle đã build từ Unity (ví dụ: custom_shaders)
  ├── unity-shader-src/
  │   └── ExampleRegionOverlay.shader # HLSL/ShaderLab mẫu chuẩn Futile + Watcher v1.11.8 pragmas
  └── src/
      ├── Plugin.cs                  # BepInEx entry, idempotent OnModsInit, OnDisable cleanup
      ├── ShaderRegistry.cs          # LoadFromFile null-safe, cached PropertyToID, indexer Shaders[key]=, Basic fallback
      └── ShaderOverlayEffect.cs     # Custom RoomEffect.Type + DevTools category + UpdatableAndDeletable, IDrawable
  ```
- **Yêu cầu kỹ thuật từng tệp**:
  1. `CustomShaderMod.csproj`: kế thừa cấu trúc `MyRainWorldMod.csproj` (`net48`, `LangVersion=latest`, `Nullable=enable`, `Microsoft.NETFramework.ReferenceAssemblies 1.0.3`, `PUBLIC-Assembly-CSharp`, `HOOKS-Assembly-CSharp`, `UnityEngine.CoreModule`, `UnityEngine.AssetBundleModule`), có `<PostBuildEvent>` hoặc `<Target>` tùy chọn chép DLL sang `mod\plugins\`.
  2. `src/ShaderRegistry.cs`:
     - Cache sẵn `public static readonly int TintStrengthId = Shader.PropertyToID("_CustomTintStrength");` và `WaveSpeedId = Shader.PropertyToID("_CustomWaveSpeed");`.
     - Hàm `LoadBundle(RainWorld rainWorld, ManualLogSource log)`: resolve đường dẫn bằng `AssetManager.ResolveFilePath("assetbundles/custom_shaders")`; nếu file không tồn tại hoặc `AssetBundle.LoadFromFile` trả về `null`, ghi `LogWarning` và gán fallback `rainWorld.Shaders["Basic"]` (tuyệt đối không throw exception!).
     - Đăng ký bằng indexer: `rainWorld.Shaders[ShaderKey] = FShader.CreateShader(ShaderKey, shader);`.
     - Hỗ trợ giải phóng handle an toàn (`Unload(unloadAllLoadedObjects: false)` hoặc giữ ref `AssetBundle` tĩnh tránh load lặp nhiều lần trong cùng phiên).
  3. `src/ShaderOverlayEffect.cs`:
     - Đăng ký `public static RoomSettings.RoomEffect.Type? OverlayEffect;` với `register: true` trong `Register()` và gọi `.Unregister()` trong `Unregister()`.
     - Hook `On.DevInterface.RoomSettingsPage.DevEffectGetCategoryFromEffectType` (trả về `DevInterface.RoomSettingsPage.DevEffectsCategories.Lighting` hoặc `Decorations`, hoặc tự đăng ký `DevEffectsCategories` riêng) và `On.Room.Loaded` (kiểm tra `self.roomSettings.GetEffect(OverlayEffect)`).
     - Lớp `ShaderOverlayDrawable : UpdatableAndDeletable, IDrawable`: tạo `FSprite("pixel")` trong `rCam.ReturnFContainer("GrabShaders")` (hoặc `"Foreground"`), gán `sprite.shader = ShaderRegistry.OverlayShader`, đẩy uniform qua `Shader.SetGlobalFloat(ShaderRegistry.TintStrengthId, effect.amount)`, luôn `sLeaser.CleanSpritesAndRemove()` khi `slatedForDeletetion || room != rCam.room`.
  4. `unity-shader-src/ExampleRegionOverlay.shader`: ShaderLab hoàn chỉnh cho Futile (`Queue=Transparent`, `ZWrite Off`, `Blend SrcAlpha OneMinusSrcAlpha`, `Cull Off`, `#pragma target 3.0`, ghi chú `#pragma multi_compile _ RIPPLE` & `COMBINEDLEVEL` của Watcher `v1.11.8`), đọc `_CustomTintStrength` & `_CustomWaveSpeed`.
  5. `README.md`: hướng dẫn từng bước build Unity AssetBundle tương thích Unity 2020.3 (phiên bản runtime của Rain World `v1.11.8`), cách đặt file vào `mod/assetbundles/`, cách test hiệu ứng trong DevTools, và lưu ý tránh xung đột `Shader.SetGlobalFloat`.

### 7.2. Blueprint B: `modding-knowledge/templates/region-mechanics-starter/`

**Mục tiêu**: Bộ khung đa năng cho region mod có cơ chế gameplay, âm thanh, `PlacedObject` tùy biến (zero-POM, biên dịch độc lập), `RoomSpecificScript` đúng chuẩn `v1.11.8`, và hiệu ứng mỹ thuật giới hạn theo vùng.

- **Cấu trúc tệp**:
  ```text
  region-mechanics-starter/
  ├── RegionMechanicsMod.csproj
  ├── README.md
  ├── mod/
  │   ├── modinfo.json
  │   └── modify/
  │       └── soundeffects/
  │           └── sounds.txt         # Mẫu [ADD]MyRegion_Chime : MyRegionChime/vol=0.8/minPitch=0.95/maxPitch=1.05
  └── src/
      ├── Plugin.cs                  # Entry point, _isInit guard, OnModsInit/OnModsDisabled/OnDisable
      ├── RegionEnums.cs             # Static ExtEnums (PlacedObject.Type, RoomEffect.Type, SoundID) + Register/Unregister
      ├── BouncePadObject.cs         # Manual PlacedObject + ResizableObjectData + DevInterface repr + TerrainImpact/Update
      └── RegionRoomScripts.cs       # On.RoomSpecificScript.AddRoomSpecificScript + region-scoped cosmetic hook
  ```
- **Yêu cầu kỹ thuật từng tệp**:
  1. `RegionMechanicsMod.csproj`: chuẩn `net48` giống `MyRainWorldMod.csproj`, biên dịch trực tiếp không cần `Pom.dll` hay `Fisobs.dll`.
  2. `src/RegionEnums.cs`:
     - Khai báo `PlacedObject.Type? BounceZone`, `RoomSettings.RoomEffect.Type? AmbientTint`, `SoundID? RegionChime`, `DevInterface.ObjectsPage.DevObjectCategories? RegionCategory`.
     - Hàm `Register()` tạo với `register: true` (có null-guard tránh đăng ký trùng); hàm `Unregister()` gọi `.Unregister()` và gán `null` cho từng `ExtEnum`.
  3. `src/BouncePadObject.cs`:
     - Minh họa hoàn chỉnh **mô hình Manual Vanilla `PlacedObject`** học từ `RainGarden` & `Raincord100k`:
       - `On.DevInterface.ObjectsPage.DevObjectGetCategoryFromPlacedType` -> trả về `RegionEnums.RegionCategory`.
       - `On.PlacedObject.GenerateEmptyData` -> gán `new PlacedObject.ResizableObjectData(self)`.
       - `On.DevInterface.ObjectsPage.CreateObjRep` -> tạo `DevInterface.ResizeableObjectRepresentation(..., showRing: true)` *(chú ý lỗi chính tả vanilla: `ResizeableObjectRepresentation` có chữ `e`, trong khi `PlacedObject.ResizableObjectData` không có chữ `e`!)* kèm helper khởi tạo `pObj` khi `pObj == null`.
       - `On.Room.Loaded` -> lưu `bool firstTime = self.abstractRoom.firstTimeRealized;` trước `orig(self)`, sau đó thêm `BounceZoneBehavior : UpdatableAndDeletable` cho mỗi `PlacedObject` khớp `RegionEnums.BounceZone`.
     - Cơ chế tương tác: khi `PhysicalObject` chạm vùng bán kính `ResizableObjectData.Rad`, phát `RegionEnums.RegionChime` (dùng `SoundID` đã cache, không cấp phát `new` trong hot path!) và đẩy vận tốc lên kèm reset `player.stun = 0`.
  4. `src/RegionRoomScripts.cs`:
     - Hook **`On.RoomSpecificScript.AddRoomSpecificScript`** (kèm ghi chú cảnh báo không dùng `MSCRoomSpecificScript` trừ khi yêu cầu Downpour), lọc `room.game.IsStorySession && (!ModManager.Expedition || !room.game.manager.rainWorld.ExpeditionMode)`, và switch theo tên phòng (`string.Equals(..., StringComparison.OrdinalIgnoreCase)`).
     - Hook mẫu region-scoped cosmetic (`On.WaterDrip.ApplyPalette`) lọc bằng `string.Equals(self.room?.world?.name, RegionAcronym, StringComparison.OrdinalIgnoreCase)` học từ `Metastasis`.
  5. `README.md`: giải thích cách đổi `RegionAcronym`, bật `RoomSpecificScriptActive: ON` trong `*_settings.txt`, đặt file `.wav` vào `mod/soundeffects/`, bảng hướng dẫn khi nào nên thêm `Pom.dll` và chuyển `BouncePadObject` sang `Pom.RegisterManagedObject<TObj, TData, TRepr>` (theo mẫu `Raincord100k`), và nhắc quy tắc dùng `MonoMod.RuntimeDetour.Hook` thủ công nếu cần hook C# property.
