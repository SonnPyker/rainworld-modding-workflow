# 03 — Fisobs (`Dual-Iron/fisobs`) Source-Verified Library Reference

> **Nguồn đối chiếu trực tiếp**: [`https://github.com/Dual-Iron/fisobs`](https://github.com/Dual-Iron/fisobs) (branch `master`, license **CC0-1.0** public domain).
> - **`assets/modinfo.json`**: `"id": "fisobs"`, `"version": "5.1.1"`, `"tags": ["Dependency", "Base", "Downpour", "Watcher"]`
> - **`src/Plugin.cs`**: `[BepInPlugin("io.github.dual.fisobs", "Fisobs", "5.1.0")]` (build output đặt tại `Fisobs/newest/plugins/Fisobs.dll`)
> - **GitHub Releases mới nhất**: tag `5.0.0` (2026-04-24); nhánh `master` (`5.1.0` / `5.1.1`) bổ sung sửa lỗi Watcher & `insertAfter`.
> - **Phạm vi**: Tài liệu giải phẫu đầy đủ kiến trúc 4 subsystem (27 file nguồn), bảng toàn bộ **46 hook nội bộ** mà Fisobs tự quản lý, API chuẩn từng lớp, 2 ví dụ mẫu chính chủ (`centipede-shields`, `mosquitoes`), và các gotcha thực tế từ mã nguồn gốc.

---

## 1. Fisobs làm gì? Tại sao hầu hết mod Creature/Item đều dùng nó?

Trong Rain World thuần, để thêm chỉ **1 vật phẩm mới (`PhysicalObject`)** hoặc **1 sinh vật mới (`Creature`)** hoạt động trọn vẹn trong Story, Save/Load, Sandbox, Arena, Expedition, DevTools Map và tương tác với Player/Scavenger, lập trình viên phải viết tay hơn **30–45 hook rải rác** trên `StaticWorld`, `SaveState`, `AbstractCreature`, `WorldLoader`, `MultiplayerUnlocks`, `SandboxGameSession`, `SandboxSettingsInterface`, `CreatureSymbol`/`ItemSymbol`, `DevInterface`, `AImap`, `ShelterDoor`, `RoomRealizer`, `Player`, `ScavengerAI`, `Expedition.ChallengeTools`.

**Fisobs** gói toàn bộ lớp plumbing đó lại thành 1 lời gọi duy nhất trong `Plugin.OnEnable()`:

```csharp
using BepInEx;
using Fisobs.Core;

[BepInPlugin("author.mymod", "My Mod", "1.0.0")]
[BepInDependency("io.github.dual.fisobs", BepInDependency.DependencyFlags.HardDependency)]
public sealed class Plugin : BaseUnityPlugin
{
    public void OnEnable()
    {
        Content.Register(new MyCreatureCritob(), new MyItemFisob());
    }
}
```

### Quy tắc Dependency & Phân phối (Rất dễ nhầm!)
- **`modinfo.json`**: `"requirements": ["fisobs"]` *(dùng ID `"fisobs"`, KHÔNG phải `"io.github.dual.fisobs"`!)*
- **C# `[BepInDependency]`**: `[BepInDependency("io.github.dual.fisobs", BepInDependency.DependencyFlags.HardDependency)]`
- **Vị trí DLL bản Watcher (`v5.1.x`)**: `Fisobs.csproj` đóng gói DLL vào `Fisobs/newest/plugins/Fisobs.dll` (cùng `Fisobs.xml` XML docs tải từ GitHub Releases hoặc Steam Workshop).

---

## 2. Kiến trúc 4 Subsystem của `Dual-Iron/fisobs` (`src/`)

| Subsystem (Namespace) | File chính | Trách nhiệm cốt lõi |
| :--- | :--- | :--- |
| **`Fisobs.Core`** | `Content.cs`, `IContent.cs`, `Registry.cs`, `PhysobType.cs`, `EntitySaveData.cs`, `Icon.cs`, `Ext.cs` | Bộ điều phối đăng ký lười (`Registry.InitInternal()` chỉ cài hook **đúng 1 lần** khi có `IContent` đầu tiên đăng ký), struct hợp nhất `PhysobType` (`AbstractObjectType` ∪ `CreatureTemplate.Type` ∪ `IconSymbolData`), serializer an toàn `EntitySaveData`, hệ thống `Icon`, và các extension method (`Spawn`, `SaveToString`, `IsFreeSpace`, `IconAtlasName`). |
| **`Fisobs.Items`** | `Fisob.cs`, `FisobRegistry.cs` | Đăng ký vật phẩm tùy biến (`AbstractPhysicalObject` + `PhysicalObject`), parse chuỗi save `<oA>` (có hỗ trợ Watcher `<oB>` `rippleLayer`), tự động nạp icon `icon_<Type.value>` và móc vào `ItemSymbol`. |
| **`Fisobs.Creatures`** | `Critob.cs`, `CritobRegistry.cs`, `CreatureFormula.cs`, `Relationships.cs`, `PreBakedPathing.cs`, `ShelterDanger.cs`, `TileResist.cs`, `ConnectionResist.cs`, `AttackResist.cs` | Đăng ký sinh vật mới: dựng `CreatureTemplate` (kế thừa từ `Ancestor` + `PreBakedPathing`), thiết lập bảng `Relationships`, khởi tạo `CreatureState`/`AbstractCreatureAI`/`Creature`/`ArtificialIntelligence`, tích hợp `WorldLoader` alias, DevTools Map, `AImap`, `ShelterDoor`, `RoomRealizer`, `Expedition`, `CreatureSymbol`. |
| **`Fisobs.Properties`** | `ItemProperties.cs`, `IPropertyHandler.cs`, `PropertyRegistry.cs`, `PropertyRegistry.Impl.cs` | Giao diện chung cho cả `Fisob` (item) lẫn `Critob` (creature): độ nặng/cách cầm (`Grabability`), ném được không (`Throwable`), điểm dinh dưỡng (`Nourishment` theo phần tư pip), và hành vi Scavenger (`ScavCollectScore`, `ScavWeaponPickupScore`, `ScavWeaponUseScore`, `LethalWeapon`). |
| **`Fisobs.Sandbox`** | `ISandboxHandler.cs`, `SandboxUnlock.cs`, `KillScore.cs`, `SandboxPerformanceCost.cs`, `SandboxRegistry.cs`, `SandboxRegistry.Common.cs`, `Paginator.cs` | Đưa creature/item vào `MultiplayerUnlocks.CreatureUnlockList` / `ItemUnlockList` (có thứ tự chèn `insertAfter`), cấu hình `KillScore`, tính `SandboxPerformanceCost`, spawn từ Sandbox Editor, và điều khiển mở khóa theo `parent` (truyền `SandboxUnlockID.Slugcat` để mở khóa sẵn). |

---

## 3. Bảng 46 Hook Nội Bộ Fisobs Đang Giữ (Tránh Hook Trùng!)

> **Nguyên tắc vàng**: Khi đã đăng ký creature/item qua `Critob`/`Fisob`, **đừng tự hook lại các method bên dưới cho chính entity đó** — hãy override virtual method tương ứng trên `Critob`, `Fisob`, hoặc `ItemProperties` để tránh xung đột thứ tự hook.

### 3.1. `FisobRegistry` (5 hooks)
- `On.RainWorld.OnModsInit` → gọi `fisob.LoadResources(self)` (1 lần duy nhất).
- `On.ItemSymbol.SymbolDataFromItem`, `ColorForItem`, `SpriteNameForItem` → định tuyến tới `fisob.Icon`.
- `On.SaveState.AbstractPhysicalObjectFromString` → tách `<oA>`, đọc `rippleLayer` từ `<oB>` (Watcher), gọi `fisob.Parse(world, entitySaveData, null)` và gán `obj.rippleLayer`.

### 3.2. `CritobRegistry` (23 hooks)
- **Templates & Relationships**: `On.StaticWorld.InitCustomTemplates` (`CreateTemplate()`), `On.StaticWorld.InitStaticWorld` (`EstablishRelationships()`).
- **Resources**: `On.RainWorld.OnModsInit` (`LoadResources(self)`).
- **Instantiation**: `On.AbstractCreature.ctor` (`CreateState`, `CreateAbstractAI`, `Init`), `On.AbstractCreature.Realize` (`CreateRealizedCreature`), `On.AbstractCreature.InitiateAI` (`CreateRealizedAI`).
- **World & DevTools**: `On.WorldLoader.CreatureTypeFromString` (`WorldFileAliases`), `On.DevInterface.RoomAttractivenessPanel.ctor` (`DevtoolsRoomAttraction`), `On.DevInterface.MapPage.CreatureVis.CritString` (`DevtoolsMapName`), `CritCol` (`DevtoolsMapColor`).
- **Pathing & Terrain**: `On.AImap.IsConnectionForceAllowedForCreature` (`ConnectionIsAllowed`), `On.AImap.IsTooCloseToTerrain` (`TileIsAllowed`), `On.ArenaBehaviors.SandboxEditor.StayOutOfTerrainIcon.AllowedTile` (`TileIsAllowed`).
- **Player, Shelter & Performance**: `On.Player.CanEatMeat` (`CorpseIsEdible`), `On.Player.Grabbed` (`GraspParalyzesPlayer`), `On.RoomRealizer.GetCreaturePerformanceEstimation` (`LoadedPerformanceCost`), `On.ShelterDoor.IsThisHostileCreatureForShelter` / `IsThisBigCreatureForShelter` (`ShelterDanger`).
- **Arena, Expedition & Symbols**: `On.CreatureSymbol.{DoesCreatureEarnATrophy, SymbolDataFromCreature, ColorOfCreature, SpriteNameOfCreature}`, `On.MultiplayerUnlocks.FallBackCrit` (`ArenaFallback`), `On.Expedition.ChallengeTools.{CreatureName, GenerateCreatureScores}`.
- *(Ghi chú khởi tạo: `CritobRegistry.Initialize()` chủ động chạm `_ = GhostWorldPresence.GhostID.CC;` để tránh crash trong `ExpeditionTools.cctor()`.)*

### 3.3. `PropertyRegistry` (7 hooks)
- `On.Player.IsObjectThrowable`, `On.Player.Grabability`
- `On.ScavengerAI.RealWeapon`, `On.ScavengerAI.WeaponScore`, `On.ScavengerAI.CollectScore_PhysicalObject_bool`
- `On.Player.ObjectEaten` + `On.SlugcatStats.NourishmentOfObjectEaten` *(lưu tạm `static Player? player` trong `try/finally` khi `ObjectEaten` chạy để chuyển ngữ cảnh `Player` cho `ItemProperties.Nourishment`)*.

### 3.4. `SandboxRegistry` (11 hooks)
- `On.RainWorld.OnModsInit`, `On.RainWorld.OnModsDisabled`
- `On.Menu.SandboxSettingsInterface.DefaultKillScores`, `GetSandboxUnlocksToShow`
- `On.SandboxGameSession.SpawnEntity`
- `On.MultiplayerUnlocks.{SymbolDataForSandboxUnlock, SandboxUnlockForSymbolData, ParentSandboxID, TiedSandboxIDs}`
- `On.PlayerProgression.MiscProgressionData.GetTokenCollected_SandboxUnlockID`
- `On.ArenaBehaviors.SandboxEditor.GetPerformanceEstimate`

---

## 4. API Quan Trọng Đã Xác Minh Từ Mã Nguồn Gốc

### 4.1. `CreatureFormula`, `AttackResist`, `ShelterDanger`, `KillScore`
```csharp
// 1. ShelterDanger chỉ có ĐÚNG 3 giá trị (KHÔNG có Mimic!):
//    ShelterDanger.Safe | ShelterDanger.Hostile | ShelterDanger.TooLarge

// 2. KillScore có constructor private — bắt buộc dùng static factory:
KillScore score1 = KillScore.Configurable(2); // Hiện slider chỉnh điểm trong Sandbox
KillScore score2 = KillScore.Constant(0);     // Ẩn khỏi SandboxSettingsInterface.GetSandboxUnlocksToShow

// 3. AttackResist / TileResist / ConnectionResist là struct field trực tiếp (KHÔNG có indexer []):
var cf = new CreatureFormula(CreatureTemplate.Type.EggBug, this)
{
    HasAI = true,
    InstantDeathDamage = 1.5f,
    Pathing = PreBakedPathing.Ancestral(CreatureTemplate.Type.EggBug), // None | Original | Ancestral(type)
    DefaultRelationship = new CreatureTemplate.Relationship(CreatureTemplate.Relationship.Type.Afraid, 0.4f),
    DamageResistances = new AttackResist { Base = 1.2f, Electric = 5f, Blunt = 1.0f },
    StunResistances = new AttackResist { Base = 1.0f },
};
// Lưu ý: CreatureFormula(ancestor, this) tự động CopyFrom(ancestor) cho HasAI, InstantDeathDamage,
// DamageResistances, StunResistances và Pathing trước khi bạn ghi đè các field riêng!
```

### 4.2. `Relationships` — Toàn bộ phương thức hỗ trợ
| Phương thức 1 chiều (`self → other`) | Phản chiều (`other → self`) | Đối xứng 2 chiều |
| :--- | :--- | :--- |
| `Ignores(other)` | `IgnoredBy(other)` | `IsInPack(other, intensity)` |
| `Eats(other, intensity)` | `EatenBy(other, intensity)` | `PlaysWith(other, intensity)` |
| `Fears(other, intensity)` | `FearedBy(other, intensity)` | `Rivals(other, intensity)` *(AgressiveRival)* |
| `IntimidatedBy(other, intensity)` | `Intimidates(other, intensity)` | — |
| `Attacks(other, intensity)` | `AttackedBy(other, intensity)` | `HasDynamicRelationship(other, intensity = 1f)` *(1 chiều `SocialDependent`)* |
| `UncomfortableAround(other, intensity)` | `MakesUncomfortable(other, intensity)` | — |
| `Antagonizes(other, intensity)` | `AntagonizedBy(other, intensity)` | — |

### 4.3. `EntitySaveData` & `Ext` Helpers
- **Save item**: `this.SaveToString(customData)` → `EntitySaveData.CreateFrom(apo, customData).ToString(apo)`.
  - **Ràng buộc ký tự bắt buộc** (`EntitySaveData.CreateFrom`):
    - Với **Item** (`AbstractPhysicalObject` không phải creature): `customData` **tuyệt đối không được chứa ký tự `<`** (nếu có sẽ ném `ArgumentException`!). Dùng dấu phẩy/chấm phẩy hoặc `:` thay thế.
    - Với **Creature** (`AbstractCreature`): chỉ cho phép separator `<cB>` và `<cC>` (các `<...>` khác bị từ chối).
- **Spawn nhanh**: `apo.Spawn()`, `apo.Spawn(pos)`, `apo.Spawn(pos, vel)` tự gọi `AddEntity`, `RealizeInRoom` và `HardSetPosition` cho mọi `bodyChunks`.
- **Nạp icon tự động**: `Ext.IconAtlasName(name)` gọi `Futile.atlasManager.LoadImage($"icon_{name}")` (tìm file `icon_<name>.png` ở gốc thư mục mod hoặc `illustrations/`/`atlases/`), fallback `"Futile_White"`.
- **Kiểm tra khoảng trống AI**: `aimap.IsFreeSpace(tile, tilesOfFreeSpace)` (`getTerrainProximity(tile) >= tilesOfFreeSpace`).

### 4.4. `RegisterUnlock` & Truyền `SandboxData`
- **Item (`Fisob`)**:
  - `RegisterUnlock(type, parent = null, data = 0)`
  - `RegisterUnlock(List<SandboxUnlockID> insertAfter, type, parent = null, data = 0)`
- **Creature (`Critob`)**:
  - `RegisterUnlock(killScore, type, parent = null, data = 0)`
  - `RegisterUnlock(List<SandboxUnlockID> insertAfter, killScore, type, parent = null, data = 0)`
- Khi spawn creature từ Sandbox, `Critob.ParseFromSandbox` tự ghép chuỗi `SandboxData<cC>{unlock.Data}<cB>` vào `crit.state.LoadFromString(...)` để phân biệt biến thể (ví dụ màu/biến thể theo `data`).

---

## 5. Hai Mod Ví Dụ Chính Chủ Trong Repo (`examples/`)

1. **`examples/centipede-shields/` (Custom Item với `Fisob`)**:
   - Đủ 5 file mẫu: `CentiShieldFisob` (parse + properties + unlock), `CentiShieldAbstract` (lưu `hue`, `saturation`, `scaleX`, `scaleY`, `damage` qua `SaveToString`), `CentiShield` (`PlayerCarryableItem` + `IDrawable` chặn cú đớp của predator qua `On.Creature.Grab`), `CentiShieldIcon` (custom `Icon` đổi màu động theo `hue`/`saturation` đóng gói vào `int data`), `CentiShieldProperties`, cùng `assets/icon_CentiShield.png`.
   - **Pattern quan trọng cho BeastMaster**: Trong `examples/centipede-shields/Plugin.cs`, tác giả hook thêm `On.AbstractPhysicalObject.Realize` để xử lý trường hợp mod spawn bên ngoài (như BeastMaster) tạo `AbstractPhysicalObject` gốc thay vì `CentiShieldAbstract`!
2. **`examples/mosquitoes/` (Custom Creature với `Critob`)**:
   - Đủ 5 file mẫu: `MosquitoCritob` (`CreatureFormula` không ancestor nhưng dùng `PreBakedPathing.Ancestral(CreatureType.Fly)`, `Relationships`, `RegisterUnlock`), `Mosquito` (`Creature` bay hút máu), `MosquitoAI` (`ArtificialIntelligence`), `MosquitoGraphics` (`GraphicsModule`), `MosquitoProperties` (`ItemProperties` nhận thực thể `Mosquito` qua constructor), cùng `assets/icon_Mosquito.png`.

---

## 6. Gotchas & Quirk Thực Tế Từ Mã Nguồn `Dual-Iron/fisobs`

1. **Watcher `rippleLayer` khi lưu Item (`EntitySaveData.ToString` vs `FisobRegistry`)**:
   - `FisobRegistry.SaveState_AbstractPhysicalObjectFromString` **đã hỗ trợ đọc** `<oB>{rippleLayer}` từ `data[0]` và gán lại `obj.rippleLayer`.
   - Tuy nhiên `EntitySaveData.ToString(apo)` hiện vẫn xuất `$"{ID}<oA>..."` thay vì `apo.IDAndRippleLayerString()`. Nếu item của bạn cần giữ nguyên `rippleLayer` khác `0` qua chu kỳ ngủ trong Watcher, hãy tự nối `<oB>{rippleLayer}` sau `ID` trong `ToString()` hoặc đối chiếu bản Fisobs mới hơn!
2. **Quirk trong `SandboxRegistry.RainWorld_OnModsDisabled`**:
   - Code nguồn hiện so sánh `newlyDisabledMods[i].id == "io.github.dual.fisobs"`, trong khi `assets/modinfo.json` khai báo `"id": "fisobs"` — do đó khi người chơi tắt Fisobs giữa phiên trong Remix mà không restart game, danh sách `CreatureUnlockList`/`ItemUnlockList` có thể chưa được gỡ sạch ngay.
3. **`Paginator.cs` không còn được hook**:
   - File `src/Sandbox/Paginator.cs` vẫn nằm trong repo nhưng **không còn được đăng ký** trong `SandboxRegistry.Initialize()` (do UI Sandbox bản mới của game đã tự xử lý phân trang).
4. **Không truyền `ExtEnum` chưa đăng ký vào `Fisob`/`Critob`**:
   - Cả hai constructor đều kiểm tra `if ((int)type <= 0) throw new ArgumentException(...)`. Luôn tạo `CreatureTemplate.Type` / `AbstractObjectType` với `register: true` trước khi gọi `new MyCritob()` / `new MyFisob()`.
5. **`CreatureFormula.IntoTemplate()` dùng lại static list `tRs`/`cRs`**:
   - Không thread-safe — chỉ gọi trên Unity Main Thread (mặc định đúng vì `StaticWorld.InitCustomTemplates` chạy trên main thread).

---

## 7. Liên kết nhanh trong hệ thống Knowledge
- Hướng dẫn tổng hợp Creature/Item/POM: [`../wiki-and-community/04-custom-creatures-and-objects.md`](../wiki-and-community/04-custom-creatures-and-objects.md)
- Case study mod 17 Critobs thực tế (`Kiwi's Creatures`): [`./02-kiwis-creatures-code-patterns.md`](./02-kiwis-creatures-code-patterns.md)
- Internals `StaticWorld` / `CreatureTemplate` / `AbstractPhysicalObject` bản `v1.11.8`: [`../game-internals/04-creature-ai-and-object-internals.md`](../game-internals/04-creature-ai-and-object-internals.md)
- Starter Templates: [`../templates/fisobs-creature-starter/`](../templates/fisobs-creature-starter/MyFisobsMod.csproj) & Dual-Mode [`../templates/creature-variant-cwt-starter/`](../templates/creature-variant-cwt-starter/MyCreatureVariantMod.csproj)
