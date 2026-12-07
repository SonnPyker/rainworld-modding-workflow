# Case Study 02 — Kiến trúc Mod Sinh vật Thực chiến (`Kiwi's Creatures` / `v1.11.8`)

> **Bằng chứng tĩnh REA trên `Kiwis_Creatures/plugins/Kiwi's Whoa Horsey Creatures.dll`** (`673,792` bytes, `.NETFramework,Version=v4.8`, AnyCPU IL-only, `sha256: 6208d10e339ab435a901a55e6b10559315050b89f39e75c458eaf2d3f6fa0994`, `MVID: 51120442-c64d-4e21-9e8c-ac9d67f819b8`):
> - `rea inspect-managed-artifact`: Evidence ID `ev_66d2cfae2e92e9b41819a8d6ac2bca1287d718ccb05759923850d8b34118ffc4` (`10` `AssemblyRef`, `0` embedded resources, `1,148` `CustomAttribute`, `355` `TypeDef`, `1,951` `Field`, `2,593` `MethodDef`).
> - `rea inspect-managed-members`: Evidence ID `ev_0e3d49394f508cc55b3885eddb15c62511d7986e5b7c2b2e764115890753c314` (`355` types, `1,951` fields, `2,593` methods, `2,642` `MemberRef`, `20,683` `call_edges`, `18,700` `field_accesses`, `682` `user_strings`, `0` unresolved).
> - `rea inspect-managed-native-boundaries`: Evidence ID `ev_668adb77c771584053f48d92dbd2353a0ebe3cb088318b74c851a87397f67371` (`0` P/Invoke imports, `0` `ModuleRef`, `il_only: true`).
> - `rea project-managed-application-graph`: Evidence ID `ev_a1df163aa391a4f6d558ea905352b5bc7550fe6501d30c5c2ad5841ee4326a22` (`4,901` nodes, `12,080` edges, `2,782` intra-assembly calls, `4,398` intra-assembly field accesses).
> - **Phát hiện kiến trúc tổng quát**: `170` kiểu/file nguồn giải biên dịch thuộc `11` namespace, đăng ký **`17` Fisobs `Critob`** (dù thư mục gốc chỉ đóng gói `9` file `icon_*.png` — `8` Critob còn lại tái sử dụng icon `Kill_*` vanilla có nhuộm màu!) cộng thêm **`2` biến thể tag `{RotType:1}`**, sử dụng **`150` hooks** (`99` `On.*`, `14` `IL.*`, `33` `MonoMod.RuntimeDetour.Hook` thủ công, `4` `ILHook` thủ công) và **`34` `ConditionalWeakTable`**.

> [!NOTE]
> Tài liệu này chắt lọc **mẫu thiết kế (idioms), điểm hook, và kiến trúc tái sử dụng** từ binary phát hành thực tế của `Kiwi's Creatures v0.2.0` (tương thích Rain World `v1.11.8` / Watcher DLC `v1.5` + Downpour + Fisobs `v5.1.0.0`). Mọi đoạn mã C# bên dưới đều là mẫu tổng quát hóa sạch, dùng để học và dựng mod mới.

---

## 1. Kiến trúc Plugin Pack, Dependencies & Vòng đời Khởi tạo

### 1.1 Metadata & Phụ thuộc đã xác minh

Trong `Kiwis_Creatures/modinfo.json`:
- `id`: `"kiwiscreatures"`, `version`: `"0.2.0"`
- `requirements`: `["watcher", "fisobs", "moreslugcats"]`
- `checksum_override_version`: `false`

Trong compiled assembly (`KiwiCreaturesPack.Plugin`):
- `[BepInPlugin("com.kiwi.tigerlizard", "Kiwi's Whoa Horsey Creatures", "1.0.1")]` (GUID giữ nguyên từ mod Tiger Lizard ban đầu để không gãy tương thích khi gộp thành pack).
- `[BepInDependency("io.github.dual.fisobs", BepInDependency.DependencyFlags.HardDependency)]`.

Bảng `10` `AssemblyRef` xác minh từ REA (`ev_66d2cfae...`):

| Token | Assembly | Phiên bản | Vai trò trong Creature Mod |
| --- | --- | --- | --- |
| `0x23000001` | `mscorlib` | `4.0.0.0` | .NET Framework 4.8 BCL (`ConditionalWeakTable`, Reflection) |
| `0x23000002` | `Assembly-CSharp` | `0.0.0.0` | Rain World `v1.11.8` (gồm cả `Watcher.*`, `MoreSlugcats.*`, `DLCSharedEnums`) |
| `0x23000003` | `UnityEngine.CoreModule` | `0.0.0.0` | `Vector2`, `Color`, `Mathf`, `Random` |
| `0x23000004` | `HOOKS-Assembly-CSharp` | `0.0.0.0` | HookGen `On.*` & `IL.*` (gồm `IL.Watcher.*`) |
| `0x23000005` | `System.Core` | `4.0.0.0` | `HashSet<T>`, LINQ/delegates |
| `0x23000006` | `Fisobs` | `5.1.0.0` | `Content.Register`, `Critob`, `CreatureFormula`, `Relationships`, `SimpleIcon` |
| `0x23000007` | `BepInEx` | `5.4.17.0` | `BaseUnityPlugin`, `ManualLogSource` |
| `0x23000008` | `MonoMod.RuntimeDetour` | `21.9.19.1` | `Hook` và `ILHook` thủ công (property getter, explicit interface, private/nested) |
| `0x23000009` | `MonoMod.Utils` | `21.9.19.1` | Reflection & detour helpers |
| `0x2300000a` | `Mono.Cecil` | `0.10.4.0` | `OpCodes`, `Instruction`, `FieldDefinition`, `MethodReference` cho IL hook |

### 1.2 Mô hình Pack Coordinator (9 Feature Modules cô lập lỗi)

Thay vì nhồi hàng trăm hook vào một file `Plugin.cs`, `KiwiCreaturesPack.Plugin` dùng mô hình **Module Coordinator**: giữ một `List<Action> startedModules` lưu hàm `OnDisable` theo thứ tự đăng ký, bọc từng module trong `try/catch` riêng để lỗi của một sinh vật không làm sập cả pack, và gỡ hook theo **thứ tự ngược (LIFO)** trong `OnDisable()`.

```mermaid
flowchart TD
    A["BepInEx Awake()"] -->|"Dang ky SoundID ExtEnum SOM"| B["SoundID(..., register: true)"]
    A --> C["BepInEx OnEnable()"]
    C -->|"StartModule() x 9 + PathingCache"| D["Content.Register(Critob) & Cai On/IL/Hook"]
    C -->|"On.RainWorld.OnModsInit"| E["LoadImage('atlases/...') & Watcher-gated Critobs"]
    C -->|"On.RainWorld.PostModsInit"| F["RotAffinity Ecology + DevConsoleSpawns + Late Hooks"]
    G["BepInEx OnDisable()"] -->|"LIFO rollback"| H["Gỡ On/IL + Dispose() manual Hook/ILHook"]
```

**Bài học thời điểm vòng đời cực kỳ quan trọng:**

| Pha | Gọi ở đâu | Việc PHẢI làm ở pha này | Lý do kỹ thuật |
| --- | --- | --- | --- |
| **1. `Awake()`** | `BaseUnityPlugin.Awake` | Khởi tạo `new SoundID("...", register: true)` | Phải có mặt **trước** `SoundLoader.LoadSounds` đọc `modify/soundeffects/sounds.txt`. |
| **2. `OnEnable()`** | `BaseUnityPlugin.OnEnable` | `Content.Register(new MyCritob())`, cài `On.*`/`IL.*`/`Hook`, cài `RoomPathingCache` | Fisobs gom các `Critob` trước khi `StaticWorld.InitStaticWorld()` chạy. |
| **3. `OnModsInit`** | `On.RainWorld.OnModsInit` | `Futile.atlasManager.LoadImage(...)`; đăng ký Critob có điều kiện `ModManager.Watcher` | Lúc này `ModManager.Watcher`/`MSC` đã chốt và `Futile.atlasManager` đã sẵn sàng. |
| **4. `PostModsInit`** | `On.RainWorld.PostModsInit` | Thiết lập quan hệ sinh thái liên-mod (`RotAffinity`), reflection vào `DevConsole.ObjectSpawner`, hook phụ thuộc DLC | Mọi `StaticWorld.creatureTemplates` và mod tùy chọn khác đã khởi tạo xong. |

### 1.3 Phát hiện đắt giá: Bảo vệ Prebaked Room Pathing Cache (`IL.RoomPreparer.UpdateThread`)

Khi một mod đăng ký sinh vật mới làm thay đổi độ dài `StaticWorld.preBakedPathingCreatures`, các room có file cache heatmap AI (`loadAiHeatMaps == true`, các block ngăn cách bằng chuỗi `"<<DIV - A>>"`) có thể bị lệch số lượng map sinh vật, gây lỗi pathing hoặc crash ngầm.

`KiwiCreaturesPack.RoomPathingCache` giải quyết triệt để bằng một `IL.RoomPreparer.UpdateThread` hook chạy **an toàn ngoài Unity Main Thread** (chỉ đếm chuỗi thuần C#, tuyệt đối không gọi UnityEngine API):

```csharp
// Mẫu tổng quát hóa từ KiwiCreaturesPack.RoomPathingCache
private static void ValidatePathingCache(ILContext il)
{
    var c = new ILCursor(il);
    if (!c.TryGotoNext(MoveType.After, i => i.MatchLdfld<RoomPreparer>("loadAiHeatMaps")))
        return;

    // Đọc thêm field aiHeatMapsData trên RoomPreparer
    FieldDefinition dataField = null;
    foreach (var f in il.Method.DeclaringType.Fields)
        if (f.Name == "aiHeatMapsData") dataField = f;
    if (dataField == null) return;

    c.Emit(OpCodes.Ldarg_0);
    c.Emit(OpCodes.Ldfld, dataField);
    c.EmitDelegate<Func<bool, string, bool>>((requested, data) =>
    {
        if (!requested || data == null) return false;
        int count = 0, idx = 0;
        while ((idx = data.IndexOf("<<DIV - A>>", idx, StringComparison.Ordinal)) >= 0)
        {
            count++;
            idx += "<<DIV - A>>".Length;
        }
        // Nếu lệch số lượng -> trả false để vanilla AIdataPreprocessor tự tính lại
        return count == StaticWorld.preBakedPathingCreatures.Length;
    });
}
```

---

## 2. Toàn bộ Danh sách Sinh vật (9 Icon Spotlight + 8 Companion Critobs + 2 Tag Variants)

Kiểm tra tệp vật lý trong `Kiwis_Creatures/` chỉ thấy `9` file `icon_*.png`, nhưng kiểm tra REA trên DLL cho thấy mod thực chất đóng gói **17 Fisobs `Critob`** (8 sinh vật còn lại tái sử dụng icon `Kill_*` của vanilla với màu nhuộm riêng qua `SimpleIcon`) và **2 biến thể nhiễm Rot nhẹ** kích hoạt qua tag `{RotType:1}` mà không tạo `Critob` riêng.

### 2.1 Bảng phân tích 9 Sinh vật Chủ lực (có `icon_*.png` riêng)

| # | Sinh vật (`CreatureTemplate.Type`) | Kiến trúc (Tier) | `CreatureFormula` gốc / `Ancestral` Pathing | Realized `Creature` / `AI` / `State` | Sandbox Icon & KillScore | Cơ chế & Đồ họa đặc trưng |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | **`DeepAngler`** | Tier 2 (Watcher Subclass + IL) | `WatcherEnums...Angler` / `JetFish` | `DeepAngler : Angler`, `DeepAnglerAI`, `HealthState` | `icon_DeepAngler.png` (31×34), Score `20` | Phóng đại `1.8×`, `isTooCloseToTerrain < 3`, đèn rọi `DeepAnglerSpotlight`, lưỡi phóng 5 pha `DeepAnglerTongue`, kháng giật `ElectricEel`, âm thanh `DeepAngler_Shriek` + `IL.SoundLoader.LoadSounds`. |
| 2 | **`ElectricEel`** | **Tier 3 (Full Custom)** | `JetFish` (xóa sạch relationships cũ) / `JetFish` | `ElectricEel : Creature`, `ElectricEelAI`, `HealthState` | `icon_ElectricEel.png` (31×21), Score `15` | 16 `BodyChunk` + 29 connections (`Normal`+`Push`), `TriangleMesh` da đốm cắt đa giác Sutherland-Hodgman (không cần PNG thân), `ElectricEelArc : LightningBolt`, `On.JellyFish.Update` miễn nhiễm tua sứa. |
| 3 | **`GrandOldDeer`** | **Tier 1 (Pure CWT/Hook)** | `Deer` / `Deer` | **`new Deer`**, **`new DeerAI`**, `ElderDeerAbstractAI` | `icon_GrandOldDeer.png` (42×42), Score `30` | Không subclass `Deer`/`DeerAI`! Phóng đại thân `1.68×`, sừng `DenseElderAntlers`, hoa hái được `DeerBlossom.png` qua `SpriteLeaser` CWT, đè bẹp `WormGrass` (`ElderWormGrass`), tự spawn 7% ở Farm Arrays (`LF`) qua `On.AbstractCreature.ctor`. |
| 4 | **`Needlefly`** | Tier 2 (Subclass + IL) | `BigNeedleWorm` / `BigNeedleWorm` | `Needlefly : BigNeedleWorm`, `NeedleflyAI`, `NeedleWormState` | `icon_Needlefly.png` (13×23), Score `10` | Hệ thống trao đổi chất + ăn `PopcornPlant`, hành vi lao đâm nhạy cảm theo `personality`, `IL.BigNeedleWorm.AttackCharge` nâng pitch `1.22×`, cánh & hoa văn mắt vẽ thủ công trong `NeedleflyGraphics`. |
| 5 | **`Pitohui`** | Tier 2 (Subclass + Hazard) | `Vulture` / `Vulture` | `Pitohui : Vulture`, `PitohuiAI`, `VultureState` | `icon_Pitohui.png` (25×29), Score `20` | Đổi mặt nạ theo góc `headGraphic` (`PitohuiMask0..5,8`), phun khói độc `PitohuiLingeringGasSmoke` + `PitohuiGasHazard` gọi `creature.InjectPoison`, AI Lizard/Scavenger né khí độc qua `TravelPreference` + CWT cache 10-tick. |
| 6 | **`RotMirosBirdMedium`** | Tier 2 (Subclass + Rot Interface) | `MirosBird` / `MirosBird` | `RotMirosBird : MirosBird`, `RotMirosBirdAI`, `RotMirosBirdState` | `icon_RotMirosBirdMedium.png` (41×20), Score `15` | Hiện thực `IHaveRotGraphics` & `IHaveRotParts`, săn theo âm thanh (`IAINoiseReaction`), xúc tu `DaddyTentacle` săn mồi, chân nhiễm Rot mất lực chạy (`On.MirosBird.BirdLeg.Update`), manual `Hook` vào `MirosBirdGraphics.get_EyeColor`. |
| 7 | **`RotRedCentipede`** | Tier 2 (Thin Subclass + Shared CWT) | `RedCentipede` / `RedCentipede` | `RotRedCentipede : Centipede, DaddyBubbleOwner`, `RotRedCentipedeAI`, `CentipedeState` | `icon_RotRedCentipede.png` (31×23), Score `25` | Manual `Hook` trên property `Centipede.get_Red` + `On.Centipede.GenerateSize` (`1f`); chỉ `50` dòng code thân vì tái sử dụng toàn bộ hệ `RotTickInfection.EstablishRotHost`; nhuộm `CustomFSprite.verticeColors` & `TriangleMesh.verticeColors`. |
| 8 | **`RotTick`** | **Tier 3 (Full Custom Parasite)** | `EggBug` / `EggBug` (fallback `Leech`) | `RotTick : Creature`, `RotTickAI`, `HealthState` | `icon_RotTick.png` (26×14), Score `1` | 1 `BodyChunk`, 6 trạng thái (`Dormant..Latched..Recover`), bám vật chủ & gây nhiễm Rot nhiều cấp (`RotTickInfection` CWT), lớp đồ họa `RotTickGrowths : CosmeticSprite` + hitbox xúc tu `RotTickTendrilHitbox : PhysicalObject, IHaveAppendages`, lưu tiến độ qua `RainWorldGame.Win`! |
| 9 | **`TigerLizard`** | Tier 2 (Lizard Subclass + Cosmetics) | `RedLizard` / **`BlueLizard`** (leo tường!) | `TigerLizard : Lizard`, `TigerLizardAI`, `LizardState` | `icon_TigerLizard.png` (28×24), Score `10` | `LizardBreedParams` tùy biến (`template = Type`), 3 `LizardCosmetics.Template` (`TigerBodyBands`, `TigerStripeFrills`, `TigerSecondEye`), sprite đầu/hàm/mắt `LoadImage`, giáp vảy lưng có thể vỡ (`SpearStick` + 160 mẫu spine), giáo cắm xoay theo `depthRotation`, 3 `SoundID` riêng + 7 manual `Hook`s. |

### 2.2 8 Companion Critobs & 2 Tag Variants cùng đóng gói trong DLL

| Sinh vật | Base / Tier | Sandbox Icon (không cần PNG mới!) | Điểm kỹ thuật nổi bật |
| --- | --- | --- | --- |
| `DeerCalf` | `Deer` (Tier 1 + `DeerCalfAI` + `DeerCalfLeg`) | `SimpleIcon("Kill_RainDeer", new Color(0.72f, 0.66f, 0.48f))` | Hệ thống gia đình CWT (`Bond`, `Family`, `DeerCalfParent`), húc bảo vệ con (`DeerCalfRam`), co tỷ lệ vật lý `0.65×` & khối lượng `0.4225×`. |
| `LostVulture` | `Vulture` (Tier 2 + `LostVultureState` + `AbstractObjectStick`) | `SimpleIcon("Kill_Vulture", new Color(0.65f, 0.55f, 0.75f))` | Tương tác tặng mặt nạ từ Slugcat (`LostVultureMaskStick` lưu qua `AbstractObjectStick.FromString`), hỗ trợ 2/3/4 cánh qua 3 manual `Hook` trên `VultureTentacle`, sprite `FrillA`/`FrillB`. |
| `RotBarnacle` | `Watcher.Barnacle` (**Tier 1 thuần**) | `SimpleIcon("Kill_Snail", RotPalette.DefaultColor)` | Dùng `new Barnacle` + `new BarnacleAI`; chỉ gắn 2 manual `Hook` lên `BarnacleGraphics.InitiateSprites/DrawSprites` + `SpriteLeaser` CWT để mọc nang & xúc tu Rot! |
| `RotVulture` | `Vulture` (Tier 2 + `IHaveTentacleHealthState`) | `SimpleIcon("Kill_Vulture", RotPalette.DefaultColor)` | 3 `ILHook` vào private nested class `Vulture.VultureThruster` (`Activate`, `get_Force`, `Update`) để tạo động cơ phản lực hỏng phun bùn (`RotJetSludge`). |
| `RotDeer` / `RotElderDeer` | `Deer` (Tier 2 + Cross-module integration) | `SimpleIcon("Kill_RainDeer", RotPalette.DefaultColor)` | `RotDeerCritob(bool elder)` tái dùng cùng một lớp cho cả hai biến thể; `RotElderCompatibility` nối với `GrandOldDeerMod.ElderRotSupport` qua delegate. |
| `RottenScavenger` | `Scavenger` (Tier 2 + Shared CWT) | `SimpleIcon("Kill_Scavenger", RotPalette.DefaultColor)` | Cầm vũ khí bằng xúc tu (`ScavengerTendrilWeapons` hook `ContainerForHeldItem`, `Throw`, `Rock.DrawSprites`); Scavenger thường biết sợ (`ScavengerRotFear`) và cứu đồng loại bị `RotTick` bám (`ScavengerTickHelp`). |
| `Huskroot` | `BrotherLongLegs` (Tier 2 + Puppet CWT) | `SimpleIcon("Kill_Daddy", RotPalette.DefaultColor)` | Ký sinh và điều khiển xác sinh vật (`HuskrootPuppet` + `HuskrootCorpseGrowth` CWT), manual `Hook` trên `DaddyLongLegs.get_SizeClass`. |
| `RotVultureSlight` & `RotMirosBird` (slight) | `Vulture` / `MirosBird` (**Tag `{RotType:1}`**) | Không đăng ký Critob riêng | Kích hoạt qua `spawnData` (`{RotType:1}`) + `IL.AbstractCreature.Realize` thay `newobj` và lưu `"RotCreatureStage"="1"` vào `state.unrecognizedSaveStrings`. |

### 2.3 Các Mẫu cấu hình `CreatureTemplate` & `Relationships` chuẩn thực chiến

1. **Tách biệt `CreatureFormula` gốc và `PreBakedPathing.Ancestral`**:
   `TigerLizardCritob` kế thừa thuộc tính chiến đấu từ `RedLizard` nhưng gán `Pathing = PreBakedPathing.Ancestral(CreatureTemplate.Type.BlueLizard)` để sở hữu khả năng leo tường/trần mà không cần tự bake pathing map nặng.
2. **Bắt buộc gán lại `breedParameters.template = Type` cho Lizard**:
   Khi sao chép `LizardBreeds.BreedTemplate(...)`, phải cập nhật cả `template.breedParameters = breedParams` **và** `breedParams.template = Type`, nếu không các nhánh kiểm tra `lizardParams.template` trong vanilla `Lizard` sẽ nhận nhầm loài gốc.
3. **Reset mảng `relationships` khi mượn `CreatureFormula` chỉ để lấy pathing**:
   `ElectricEelCritob` mượn `CreatureTemplate.Type.JetFish`, nhưng lập tức cấp phát lại `template.relationships = new CreatureTemplate.Relationship[template.relationships.Length]` toàn bộ bằng `Ignores` trước khi gọi `EstablishRelationships()` để tránh kế thừa nhầm tập tính của JetFish.
4. **Phân biệt 3 cờ DLC (`ModManager.DLCShared`, `ModManager.MSC`, `ModManager.Watcher`)**:
   - Dùng `ModManager.DLCShared` cho `DLCSharedEnums.CreatureTemplateType.*` (`AquaCenti`, `EelLizard`, `ZoopLizard`, `SpitLizard`, `BigJelly`, `MirosVulture`, `TerrorLongLegs`, `JungleLeech`) — có mặt ở cả Downpour lẫn Watcher.
   - Dùng `ModManager.MSC` cho `MoreSlugcatsEnums.*` (`SlugNPC`, `TrainLizard`, `FireBug`, `HunterDaddy`, `ScavengerKing`).
   - Dùng `ModManager.Watcher` cho `WatcherEnums.*` (`Angler`, `Barnacle`, `Frog`, `Rat`, `RotLoach`, `Rattler`) — hoặc tra mềm không đăng ký (`new CreatureTemplate.Type("SmallMoth", register: false)`) như `NeedleflyCritob` để không văng `MissingFieldException` giữa các bản vá Watcher.
5. **Sinh thái nhóm (Faction Ecology) đặt ở `PostModsInit`**:
   Khi nhiều sinh vật chia sẻ quy tắc chung (như toàn bộ phe Rot trong `RotAffinity` + `RotImmunity`), thiết lập quan hệ sau `PostModsInit` (duyệt `StaticWorld.creatureTemplates`) kết hợp hook `StaticRelationship` + `DynamicRelationship` giúp cả sinh vật từ mod thứ ba cũng tương tác đúng.

---

## 3. Ba Tầng Kiến trúc Sinh vật: Pure CWT/Hook vs Subclass Hybrid vs Full Custom

Một trong những giá trị lớn nhất của `Kiwi's Creatures` là cùng một tác giả đã chọn **3 kiến trúc khác nhau** tùy mức độ khác biệt so với sinh vật vanilla.

```mermaid
flowchart LR
    Q1{"Khac biet vat ly / AI co ban?"} -->|"Chi doi kich thuoc, do hoa, 1-2 quy tac"| T1["Tier 1: Pure CWT + Hook Variant (GrandOldDeer, RotBarnacle, RotSpawnTags)"]
    Q1 -->|"Giu khung van dong vanilla, them tan cong/cosmetic sau"| T2["Tier 2: Vanilla-Subclass Hybrid (TigerLizard, DeepAngler, Pitohui, Needlefly)"]
    Q1 -->|"Cau truc BodyChunk, van dong, AI va Graphics hoan toan moi"| T3["Tier 3: Full Custom Creature (ElectricEel, RotTick)"]
```

### 3.1 Ma trận Quyết định

| Tiêu chí | Tier 1: Pure CWT + Hook | Tier 2: Vanilla-Subclass Hybrid | Tier 3: Full Custom (`: Creature`) |
| --- | --- | --- | --- |
| **Ví dụ thực chiến** | `GrandOldDeer`, `RotBarnacle`, `DeerCalf` (nửa lai) | `TigerLizard`, `DeepAngler`, `Pitohui`, `Needlefly`, `RotMirosBird`, `RotRedCentipede` | `ElectricEel`, `RotTick` |
| **Kế thừa lớp** | Không cần subclass `Creature`/`GraphicsModule` (dùng thẳng `new Deer` / `new Barnacle`) | `: Lizard`, `: Vulture`, `: Angler`, `: Centipede`, `: BigNeedleWorm`, `: Scavenger` | `: Creature`, `: ArtificialIntelligence`, `: GraphicsModule` |
| **Lưu trạng thái riêng** | `ConditionalWeakTable<Creature/Graphics/SpriteLeaser, State>` | Field trực tiếp trên subclass + CWT cho tương tác với thực thể ngoài (`Spear`, `Room`) | Field trực tiếp trên subclass (chỉ dùng CWT cho vật chủ bị ký sinh như `RotTickInfection`) |
| **Số lượng hook cần viết** | Trung bình–Cao (`On.*` + manual `Hook` kiểm tra `type == MyType`) | Trung bình (override virtual method + `IL.*`/`Hook` cho chỗ vanilla không virtual) | **Rất ít** (`ElectricEel` chỉ cần **2** hook: `OnModsInit` và `On.JellyFish.Update`!) |
| **Độ tương thích với mod khác** | Rất cao (mọi mod kiểm tra `crit is Deer` đều nhận diện tự nhiên); có thể chạy **không cần Fisobs** nếu dùng spawn tag | Cao (`crit is Lizard` đúng); cần chú ý property vanilla kiểm tra `Template.type` (như `Centipede.Red`, `Lizard.IsWallClimber`) | Độc lập tuyệt đối; phải tự viết toàn bộ physics, `PlaceInRoom`, `Act`, AI, `InitiateSprites/DrawSprites` |
| **Chi phí bảo trì** | Thấp–Trung bình | Trung bình | Cao (cần nắm vững `BodyChunkConnection`, `PathFinder`, `TriangleMesh`) |

### 3.2 Danh mục Hook Thực chiến & Quy tắc `MonoMod.RuntimeDetour.Hook` trên `v1.11.8`

Thống kê từ `150` hooks trong DLL cho thấy lý do rõ ràng khi nào `On.*`/`IL.*` không đủ và **bắt buộc** dùng `new Hook(...)` hoặc `new ILHook(...)` thủ công (và nhớ gọi `.Dispose()` trong `OnDisable()`):

| Nhóm mục tiêu | Tại sao HookGen (`On.*`/`IL.*`) bỏ qua hoặc bất tiện | Ví dụ thực chiến đã xác minh trong `Kiwi's Creatures` |
| --- | --- | --- |
| **1. Property Getter/Setter** | `HOOKS-Assembly-CSharp.dll` **không sinh event** cho `get_*`/`set_*` | `Lizard.get_IsWallClimber`, `Lizard.get_VisibilityBonus` (`TigerLizard`); `Centipede.get_Red` (`RotRedCentipede`); `DaddyLongLegs.get_SizeClass` (`Huskroot`); `MirosBirdGraphics.get_EyeColor` (`RotMirosBird`); `VultureTentacle.get_OtherTentacle` & `get_tentacleDir` (`LostVulture`); `Vulture.VultureThruster.get_Force` (`RotVultureJets` — `ILHook`). |
| **2. Explicit Interface Implementation** | Tên method CLR chứa dấu chấm (vd: `IUseARelationshipTracker.UpdateDynamicRelationship`) | `Watcher.AnglerAI` (`DeepAngler` — `new ILHook`); `VultureAI` (`LostVulture` — `new Hook`). |
| **3. Private Nested Class / Private Method** | Không có kiểu public để viết delegate `On.*` | `Vulture.VultureThruster` (`RotVultureJets` — 3 `ILHook`); `Deer.Act(bool, float, float)` (`DeerCalf`, `ElderMovement`); `DeerTentacle.UpdateDesiredGrabPos` (`ElderMovement`); `MirosBird.Act` & `UpdateNeck`. |
| **4. Late-Bound / Chống gãy chữ ký overload** | Chọn chính xác overload bằng `Type[]` hoặc `BindingFlags.DeclaredOnly` | `Room.PlaySound(SoundID, BodyChunk)` (`TigerLizard`); `ArtificialIntelligence.DynamicRelationship(CreatureRepresentation, AbstractCreature)` (`RotImmunity`); `Watcher.BarnacleGraphics.InitiateSprites/DrawSprites` (`RotBarnacle` — kiểm tra field reflection trước rồi mới `new Hook`, fail-closed nếu bản vá game đổi tên field). |

### 3.3 Sáu mẫu dùng `ConditionalWeakTable` (`34` bảng trong mod)

`ConditionalWeakTable<TKey, TValue>` tự giải phóng bộ nhớ khi `TKey` bị GC, tránh memory leak theo room/cycle. Mod dùng 6 kiểu khóa chuẩn sau:

1. **`CWT<Creature, State>` / `CWT<AbstractCreature, State>`**: Gắn trạng thái tồn tại theo vòng đời sinh vật hoặc xuyên suốt quá trình abstractize/realize (`DeerCalfFollowing.Bond`, `ElderBlossoms.PluckedBlossomState`, `RotTickInfection.States`).
2. **`CWT<GraphicsModule, GraphicsState>`**: Lưu chỉ số sprite mở rộng & bộ đệm hoạt ảnh cho sinh vật Tier 1 không subclass `GraphicsModule` (`DeerCalfMod`, `ElderBlossoms`, `RotVultureGraphics`).
3. **`CWT<RoomCamera.SpriteLeaser, SpriteInfo>`**: Khóa trực tiếp theo từng `SpriteLeaser` (vì 1 sinh vật có thể có nhiều camera/leaser hoặc reset leaser khi đổi phòng!) — dùng trong `RotBarnacleGraphics`, `ElderBlossoms`, `LostVultureMod`, `RotVultureGraphics`.
4. **`CWT<Room, CachedField>` với clock-stamp**: `PitohuiGasAvoidance` cache mật độ khí độc theo tile trên từng `Room`, tự invalidate mỗi 10 tick (`room.game.clock / 10`), biến truy vấn pathfinding `O(particles)` thành `O(1)`.
5. **`CWT<Spear, Attachment>` / `CWT<WormGrass.Worm, CrushedPhysics>`**: Gắn dữ liệu tương tác tạm lên vật thể vanilla bị sinh vật tác động (`TigerEmbeddedSpears`, `ElderWormGrass`).
6. **`CWT<RelationshipTracker.DynamicRelationship, Observation>`**: Gắn bộ nhớ quan sát theo từng cặp quan hệ AI (`ScavengerRotFear`).

---

## 4. Đồ họa, Atlas, Sprite Layering & Sandbox Icons

### 4.1 Bố cục Tài nguyên Hình ảnh thực tế (Không cần `.txt` Atlas!)

Một phát hiện cực kỳ gọn nhẹ từ `Kiwis_Creatures/`: **thư mục `atlases/` không hề chứa file `.txt` spritesheet nào**. Thay vào đó, mod chứa 17 ảnh PNG đơn lẻ và nạp trực tiếp bằng `Futile.atlasManager.LoadImage(...)`!

```text
Kiwis_Creatures/
├── icon_DeepAngler.png          (31x34)   <- Fisobs SimpleIcon("icon_DeepAngler", Color.white)
├── icon_ElectricEel.png         (31x21)
├── icon_GrandOldDeer.png        (42x42)   <- Lưu ý: GrandOldDeerCritob bỏ quên set Icon tường minh!
├── icon_Needlefly.png           (13x23)   <- Root icon mà SimpleIcon thực sự nạp
├── icon_Pitohui.png             (25x29)
├── icon_RotMirosBirdMedium.png  (41x20)
├── icon_RotRedCentipede.png     (31x23)
├── icon_RotTick.png             (26x14)
├── icon_TigerLizard.png         (28x24)
├── thumbnail.png                (1920x1080)
└── atlases/
    ├── DeerBlossom.png          (21x24)   <- LoadImage("atlases/DeerBlossom")
    ├── FrillA.png / FrillB.png  (24x46, 21x46) <- LostVulture
    ├── PitohuiMask0..5,8.png    (61x61 x7) <- Vulture headGraphic angles (bỏ 6, 7)
    ├── TigerLizardHead0..3.png  (20-22x43-47) <- Lizard headDepthRotation 0..3
    ├── TigerLizardJaw.png       (12x42)
    ├── TigerLizardEye.png       (7x6)
    └── icon_Needlefly.png       (14x24)   <- Bản dư thừa không được code gọi (tránh lặp lại!)
```

**Quy tắc `Futile.atlasManager.LoadImage` an toàn (kiểm chứng từ `PitohuiMod` & `ElderBlossoms`):**
- Gọi **1 lần duy nhất** trong `On.RainWorld.OnModsInit` (hoặc lazy-init có cờ `loaded`/`loadFailed` + fallback `"Circle20"`).
- Đường dẫn truyền vào `LoadImage("atlases/MySprite")` **không có đuôi `.png`**; sau khi nạp, tên element trong `Futile.atlasManager` chính là `"atlases/MySprite"`.
- Luôn kiểm tra `!Futile.atlasManager.DoesContainElementWithName(name)` trước khi nạp để an toàn khi reload/re-enable mod.
- **Quy ước Sandbox Icon**: Đặt `icon_<CreatureName>.png` (~14–42 px, nền trong suốt, trắng thuần nếu muốn nhuộm màu hoặc màu sẵn với `Color.white`) ở **thư mục gốc mod**, rồi gán tường minh `Icon = new SimpleIcon("icon_<CreatureName>", Color.white)` trong constructor `Critob` (đừng bỏ trống như `GrandOldDeerCritob`, và đừng nhân đôi vào `atlases/`). Nếu muốn tiết kiệm asset cho biến thể màu, dùng thẳng `new SimpleIcon("Kill_Vulture", tintColor)`.

### 4.2 Bốn Kỹ thuật Đồ họa Thực chiến

#### A. Đổi Sprite Theo Góc Xoay Chiều Sâu (`TigerLizardGraphics` & `PitohuiGraphics`)
- Trong `LizardGraphics.DrawSprites`, sau `base.DrawSprites(...)`, tính góc đầu:
  `int angle = Mathf.Clamp(3 - (int)(Mathf.Abs(Mathf.Lerp(lastHeadDepthRotation, headDepthRotation, timeStacker)) * 3.9f), 0, 3);`
  rồi đổi `sLeaser.sprites[SpriteHeadStart + 3].element = Futile.atlasManager.GetElementWithName("atlases/TigerLizardHead" + angle)`.
- Với `VultureGraphics`, map `headGraphic` (`0..5, 8`) sang `"atlases/PitohuiMask" + headGraphic`, ẩn sprite hàm dưới (`isVisible = false`), và luôn kiểm tra `shadowMode` để đưa sprite thêm vào container `"Shadows"` thay vì `"Midground"`.
- Với Lizard tùy biến, có thể gọi `cosmetics.Clear(); extraSprites = 0;` trong constructor `LizardGraphics` con rồi thêm các lớp kế thừa `LizardCosmetics.Template` bằng `AddCosmetic(startIdx, ...)` — như `TigerLizard` thêm dải vảy lưng (`TigerBodyBands`), bờm cổ (`TigerStripeFrills`) và mắt thứ hai hiện dần theo góc xoay (`TigerSecondEye`).

#### B. Mở rộng `SpriteLeaser` an toàn bằng `Array.Resize` + CWT (Tier 1 & Hook)
Tuyệt đối **không hardcode tổng số sprite** của `GraphicsModule` vanilla (rất dễ gãy giữa các DLC/mod). Luôn làm theo mẫu `RotBarnacleGraphics` / `ElderBlossoms`:

```csharp
// Mẫu tổng quát hóa: mở rộng SpriteLeaser cho GraphicsModule vanilla bằng CWT
private sealed class ExtraSpriteInfo { public int FirstIndex; public int Count; }
private static readonly ConditionalWeakTable<RoomCamera.SpriteLeaser, ExtraSpriteInfo> Leasers = new();

private static void OnInitiateSprites(On.DeerGraphics.orig_InitiateSprites orig,
    DeerGraphics self, RoomCamera.SpriteLeaser sLeaser, RoomCamera rCam)
{
    orig(self, sLeaser, rCam);
    if (!IsMyVariant(self.deer)) return;

    int start = sLeaser.sprites.Length;
    const int extra = 4;
    Array.Resize(ref sLeaser.sprites, start + extra);
    for (int i = 0; i < extra; i++)
        sLeaser.sprites[start + i] = new FSprite("atlases/MyOverlay");

    Leasers.Remove(sLeaser);
    Leasers.Add(sLeaser, new ExtraSpriteInfo { FirstIndex = start, Count = extra });
    self.AddToContainer(sLeaser, rCam, null); // Đưa các sprite mới vào container
}
```

#### C. Sắp xếp Z-Order & Đồng bộ Layer (`MoveBehindOtherNode` / `SpriteLeaser.Update`)
- Đưa chân ra sau thân (`TigerLizardGraphics`): dùng `sprite.MoveBehindOtherNode(anchorSprite)` (cùng container).
- Đưa `CosmeticSprite` ký sinh bám chặt ngay phía trước vật chủ (`RotTickInfection`): hook `On.RoomCamera.SpriteLeaser.Update`, khi `leaser.drawableObject is GraphicsModule { owner: Creature host }` vừa cập nhật xong thì gọi `AfterHostDraw(...)` để đưa sprite của `RotTickGrowths` ra ngay trước sprite đỉnh của vật chủ (`MoveInFrontOfOtherNode`).
- **Cảnh báo `CustomFSprite` & `TriangleMesh` (`RotRedCentipedeGraphics`)**: Khi nhuộm màu cho sprite dạng `CustomFSprite` (như giáp Centipede) hoặc `TriangleMesh` có `verticeColors != null`, chỉ đổi `sprite.color` sẽ **không có tác dụng** — bắt buộc phải lặp và lerp từng phần tử `verticeColors[i]`!

#### D. Đồ họa Thủ tục Không cần PNG (`ElectricEelGraphics`) & Biến dạng Giáo cắm (`TigerEmbeddedSpears`)
- `ElectricEelGraphics : GraphicsModule` tạo `TriangleMesh(..., customColor: true)` cho thân lươn 16 đốt và tự cắt đa giác đốm da bằng thuật toán **Sutherland-Hodgman** (`ClipSkin`) dựa theo `abstractCreature.ID.RandomSeed` — kết quả siêu mượt, không lặp họa tiết, không cần sprite sheet!
- `TigerEmbeddedSpears` minh họa cách giữ `Spear` cắm trên thân có chiều sâu xoay tự nhiên: hook `On.Spear.Update` để ghi nhận tọa độ tương đối theo `SpinePosition(s, 1f)` vào `CWT<Spear, Attachment>`, sau đó trong `On.Spear.DrawSprites` lưu/phục hồi `scaleY` và biến đổi affine cả `FSprite` lẫn `TriangleMesh.vertices` theo `depthRotation`.

#### E. Tái sử dụng Hệ thống Rot Vanilla qua Interface (`RotMirosBird`, `RotDeer`, `RotVulture`, `RotRedCentipede`)
Thay vì tự viết lại toàn bộ mắt Rot, bóng khí và xúc tu `DaddyLongLegs`, các sinh vật Rot trong mod hiện thực trực tiếp các interface có sẵn trong `Assembly-CSharp`:
- `DaddyLongLegs.IHaveRotParts` & `DaddyLongLegs.IHaveTentacleHealthState` (trên `Creature` & `CreatureState`)
- `DaddyGraphics.IHaveRotGraphics` (trên `GraphicsModule` — cho phép khởi tạo trực tiếp `DaddyGraphics.Eye[]`, `DaddyGraphics.DaddyDeadLeg[]`, `DaddyGraphics.DaddyLegGraphic[]`)
- `DaddyGraphics.DaddyBubbleOwner` (thường cài qua lớp lồng nhỏ `ReactionOwner` để gắn hiệu ứng bóng nổ âm thanh `DaddyBubble` vào từng cụm mắt Rot).

---

## 5. AI, Cơ chế Chiến đấu/Môi trường, Âm thanh & Tương thích Watcher `v1.11.8`

### 5.1 Các Mẫu AI & Cơ chế Thực chiến Nổi bật

1. **Giáp định hướng & có thể vỡ (`TigerLizard` + `TigerScuteArmor`)**:
   - Override `Creature.SpearStick(Weapon source, float dmg, BodyChunk chunk, Appendage.Pos onAppendagePos, Vector2 direction)`.
   - Cho `ExplosiveSpear` xuyên qua giáp; với `Spear` thường, lấy mẫu `160` điểm dọc `LizardGraphics.SpinePosition(s, 1f)`, chiếu tia vận tốc giáo để xác định đâm vào **vảy lưng** hay **bụng mềm** (`dot / rad <= -0.3f`). Nếu trúng vảy chưa vỡ -> nảy giáo (`return false`) và trừ độ bền vảy; nếu bụng hoặc vảy đã vỡ -> cho cắm giáo.
2. **Đòn tấn công nhiều pha & IL tinh chỉnh hằng số vanilla (`DeepAngler`)**:
   - `DeepAnglerTongue` tách riêng máy trạng thái 5 pha (`Hidden -> Windup -> Flying -> Latched -> Retracting`) và luôn gọi `Interrupt()` trong `Stun`, `Die`, `Destroy`, `Violence` (khi bị giáo đâm), `NewRoom`, `SpitOutOfShortCut`.
   - `IL.Watcher.Angler.JawsSlamShut` nhân `1.8×` cho các bán kính cắn cứng (`60f, 25f, 80f, 20f, 40f, 170f`) chỉ khi `fish is DeepAngler`, nới giới hạn khối lượng nuốt (`30f`), và chèn `Dup` trước `Creature.Die` để báo `AI.PreySwallowed()`.
3. **Hiểm họa vùng (`UpdatableAndDeletable`) + AI né nguy hiểm (`PitohuiGasHazard` & `PitohuiGasAvoidance`)**:
   - `PitohuiGasHazard` quản lý danh sách `NewVultureSmoke`, quét mỗi `5` tick, kiểm tra `VisualContact`, tôn trọng `Player.poisonImmunityCounter > 0`, rồi gọi API vanilla **`creature.InjectPoison(dose, PoisonColor)`**.
   - `PitohuiGasAvoidance` hook `On.LizardAI.TravelPreference` và `On.ScavengerAI.TravelPreference`, cộng phạt vào `cost.resistance` dựa trên mật độ khí đã cache trong `CWT<Room, Field>` (giảm phạt khi sinh vật đang bị đe dọa khẩn cấp `threatTracker.Utility()`).
4. **Khung vật lý rắn/lươn nhiều đốt từ con số 0 (`ElectricEel`)**:
   - `16` `BodyChunk` thuôn dần (`18f` đầu -> `15f..3f` đuôi).
   - `29` `BodyChunkConnection`: `15` liên kết `Type.Normal` liền kề (`k`↔`k+1`) + `14` liên kết **`Type.Push` cách 1 đốt (`k`↔`k+2`)** để chống gập thân sắc nhọn.
   - `PlaceInRoom` dò 4 hướng trục chính (`right/left/up/down`) đếm số tile không đặc để trải 16 đốt ra đúng khoảng trống khi mới spawn.
5. **Ký sinh dai dẳng xuyên chu kỳ (`RotTick` & `RotTickInfection`)**:
   - Khi bám vật chủ, tăng `Progress` (`0..3f`), tự sinh `RotTickGrowths : CosmeticSprite` + hitbox xúc tu vật lý (`RotTickTendrilHitbox : PhysicalObject, PhysicalObject.IHaveAppendages` kèm hook `SharedPhysics.TraceProjectileAgainstBodyChunks`, `Spear.HitSomething`, `Spear.Update` để người chơi có thể cắt xúc tu bằng giáo!).
   - Lưu trạng thái nhiễm của người chơi vào `saveState.deathPersistentSaveData.unrecognizedSaveStrings` theo khóa `"RTI_PLAYER_<num><dpB><progress>"` (`CultureInfo.InvariantCulture`) — không cần file save riêng hay SlugBase.

### 5.2 Pipeline Âm thanh Đầy đủ (Asset + `sounds.txt` + `SoundID` + Fallback)

Kiểm tra 7 file `.wav` trong `Kiwis_Creatures/soundeffects/` xác nhận chuẩn âm thanh an toàn cho Rain World:
- **Định dạng**: **Mono (`1ch`), `16-bit` PCM, `44100 Hz`**.
- **Biến thể ngẫu nhiên tự động**: đặt tên `deep-angler-shriek_1.wav` .. `deep-angler-shriek_4.wav`, trong `modify/soundeffects/sounds.txt` chỉ cần khai báo tên gốc không số `deep-angler-shriek`:

```text
[ADD]Tiger_Discovery_Hiss/vol=0.35 : tiger-discoveryhiss
[ADD]Tiger_Exhaustion_Pant/vol=0.35 : tiger-exhaustionpant
[ADD]Tiger_Secured_Prey/vol=0.35 : tiger-securedprey
[ADD]DeepAngler_Shriek/dopplerFac=0.1 : deep-angler-shriek/vol=0.5
```

**4 quy tắc code âm thanh chống crash đã xác minh:**
1. **Khởi tạo `new SoundID("...", register: true)` trong `Awake()`** (trước `SoundLoader.LoadSounds`).
2. **Kiểm tra sẵn sàng `workingTriggers`** trước khi phát (`TigerLizardSounds`):
   ```csharp
   var loader = creature.abstractCreature.world.game.soundLoader;
   bool ready = sound != null && sound.Index >= 0
       && loader.workingTriggers != null
       && sound.Index < loader.workingTriggers.Length
       && loader.workingTriggers[sound.Index];
   ```
3. **Dự phòng IL cho `SoundLoader.LoadSounds`** (`DeepAnglerSounds`): hook ngay sau `File.ReadAllLines`, nếu dòng định nghĩa chưa có trong mảng `string[]` thì tự nối thêm — chống trường hợp file merge bị mod khác ghi đè.
4. **Đổi pitch không cần thêm WAV** (`Needlefly`): dùng `IL.BigNeedleWorm.AttackCharge` đổi lời gọi 2 tham số `room.PlaySound(id, chunk)` sang overload 5 tham số `room.PlaySound(id, chunk, loop: false, vol: 1f, pitch: 1.22f)`.

### 5.3 Checklist Tương thích Watcher `v1.11.8` & Các Bẫy Đã Kiểm chứng

- **Chữ ký 2 tham số `RainWorldGame.Win(bool malnourished, bool fromWarpPoint)`**: Xác minh sống trong `RotTickInfection.Sleep` — thậm chí phân biệt rõ ngủ Shelter có Karma bảo vệ (`!fromWarpPoint && reinforcedKarma` -> chữa nhiễm) với nhảy cổng Watcher (`fromWarpPoint == true` -> giữ nguyên nhiễm!).
- **Tương thích Watcher Ripple Layer**:
  - Trước khi mục tiêu/bám sinh vật khác: kiểm tra `abstractCreature.IsSameRippleLayer(host.abstractCreature.rippleLayer)` (`RotTick.ValidHost`).
  - Trong `Violence(source, ...)`: kiểm tra `RippleViolenceCheck(source)` (`DeepAngler.Violence`) để không nhận sát thương xuyên tầng Ripple.
- **Tôn trọng Remix / `MMF` config**: kiểm tra `ModManager.MMF && MMF.cfgDeerBehavior.Value` (`GrandOldDeer`) và `ModManager.MMF && MMF.cfgExtraLizardSounds.Value` (`TigerLizard`) kèm kiểm tra `ExtEnum<SoundID>.values.entries.Contains(...)`.
- **An toàn RNG toàn cục**: Luôn lưu và khôi phục `UnityEngine.Random.state` (`TigerLizard`, `RotMirosBirdGraphics`) hoặc dùng `new System.Random(seed ^ salt)` độc lập (`ElectricEelGraphics`, `RotTick`) để không phá hạt giống mô phỏng của game.
- **Lưu ý lỗi chính tả gốc của vanilla trong `v1.11.8`**: `slatedForDeletetion`, `damageRestistances`, `trackedByModuleWeigth` (xuất hiện thực tế trong các hook của mod).
- **Thiếu sót cần khắc phục ở mod mới**: `Kiwi's Creatures` **không gọi `.Unregister()`** cho `CreatureTemplate.Type`, `SandboxUnlockID`, `SoundID` khi disable mod; mod mới nên đăng ký/hủy đăng ký `ExtEnum` sạch trong `OnEnable`/`OnModsDisabled` theo guardrail `v1.11.8`.

---

## 6. World Spawning, `modify/` & Tích hợp DevConsole

Một bất ngờ lớn khi kiểm tra thư mục `Kiwis_Creatures/modify/`: **mod KHÔNG có bất kỳ file `modify/world/` nào** (chỉ có `modify/soundeffects/sounds.txt`). Thay vào đó, mod trình diễn **4 con đường đưa sinh vật vào thế giới**:

| Con đường | Cơ chế trong `Kiwi's Creatures` | Ưu / Nhược điểm & Khi nào nên dùng |
| --- | --- | --- |
| **1. Thay thế spawn tự nhiên không xung đột (`On.AbstractCreature.ctor`)** | `GrandOldDeerMod.ElderNaturalSpawns`: kiểm tra `IsStorySession && !singleRoomWorld && region.name == "LF" && template == Deer`, đảm bảo tối đa 1 con/phòng, băm tất định `ID.RandomSeed % 10000 < 700` (7%), đổi `creatureTemplate` sang `GrandOldDeerType` trước khi gọi `orig(...)`. | **Không bao giờ xung đột** với các mod chỉnh `world_lf.txt`, tự chạy trên mọi campaign/timeline, ổn định theo `EntityID`. Lý tưởng cho biến thể hiếm của loài vanilla! |
| **2. Biến thể theo Tag `{Key:Val}` trong `world_XX.txt`** | `RotBarnacleMod.RotSpawnTags`: đọc `{RotType:1}` từ `creature.spawnData` & `unrecognizedFlags` trong `On.AbstractCreature.setCustomFlags`, lưu vào `state.unrecognizedSaveStrings`, và dùng `IL.AbstractCreature.Realize` đổi `newobj Vulture`/`MirosBird` sang lớp con biến thể. | Cho phép region designer viết `Vulture-{RotType:1}` ngay trong `world_XX.txt` mà không tốn slot `CreatureTemplate.Type` mới. |
| **3. `WorldFileAliases()` + `modify/world/<reg>/world_<reg>.txt`** | Cả 17 Critob đều khai báo `WorldFileAliases()` (vd `"tigerlizard"`, `"tiger lizard"`, `"gasvulture"`). Người làm region hoặc mod spawn có thể đặt trực tiếp vào block `CREATURES` của `world_XX.txt` (hoặc dùng patch `[ADD]` / `[FINDLINESTART]` trong `modify/world/<reg>/world_<reg>.txt`). | Chuẩn mực nhất cho sinh vật mới hoàn toàn có mật độ/phòng spawn thiết kế riêng theo vùng (nên tách gói spawn thành mod phụ hoặc dùng `modify/world/` có `[MERGE]`/`[ADD]`). |
| **4. Soft-Reflection vào `DevConsole.ObjectSpawner`** | `KiwiCreaturesPack.DevConsoleSpawns` chạy ở `PostModsInit`, quét `AppDomain.CurrentDomain.GetAssemblies()` tìm `DevConsole.ObjectSpawner`, kiểm tra `safeCritSpawners` và gọi `RegisterSpawner(CreatureTemplate.Type, SimpleSpawnerInfo)` — có chọn node hợp lệ bằng `room.RandomRelevantNode(template)` (qua `CreatureSpawn.IsUsableNode`). | Không cần phụ thuộc cứng `DevConsole.dll`, giúp người chơi & tester gõ `spawn TigerLizard` ngay trong game mà không crash khi thiếu DevConsole. |

---

## 7. Design Blueprint cho Phase 2 Template: `creature-variant-cwt-starter`

Phần này là bản thiết kế kỹ thuật trực tiếp cho `@knowledge-architect` để dựng template `modding-knowledge/templates/creature-variant-cwt-starter/` bổ sung cho `fisobs-creature-starter` hiện có.

### 7.1 Chiến lược Biên dịch Độc lập (0 Errors / 0 Warnings trên máy cục bộ)

> [!IMPORTANT]
> Kiểm tra thực tế cho thấy thư mục cục bộ `Rain World\` **không cài sẵn `Fisobs.dll`**. Vì vậy `creature-variant-cwt-starter` nên được thiết kế theo kiến trúc **Dual-Mode (Standalone Vanilla-Variant CWT + Optional Fisobs `Critob`)**:
> - **Mặc định (không có `Fisobs.dll`)**: Biên dịch `dotnet build -c Release` sạch 100% chỉ với các DLL cục bộ trong `Rain World\RainWorld_Data\Managed\` và `Rain World\BepInEx\`. Toàn bộ tính năng biến thể sinh vật hoạt động đầy đủ qua tag `{MyVariant:1}` + tỷ lệ thay thế tất định `On.AbstractCreature.ctor` (`EntityID.RandomSeed`), trạng thái `ConditionalWeakTable`, manual `MonoMod.RuntimeDetour.Hook` (property getter), đồ họa `LoadImage` + `Array.Resize(ref sLeaser.sprites, ...)`, AI hook và `SoundID`.
> - **Khi có `Fisobs.dll`**: `<PropertyGroup Condition="Exists('$(FisobsDll)')"><DefineConstants>$(DefineConstants);HAS_FISOBS</DefineConstants></PropertyGroup>` tự động bật `VariantCritob.cs` (`#if HAS_FISOBS`) để mở khóa `CreatureTemplate.Type`, `SandboxUnlockID`, `SimpleIcon("icon_MyVariant", Color.white)`, `WorldFileAliases()`, và `ArenaFallback()`.

### 7.2 Cấu trúc Thư mục Đề xuất

```text
modding-knowledge/templates/creature-variant-cwt-starter/
├── MyCreatureVariantMod.csproj          # net48, Conditional HAS_FISOBS + CopyToModPlugins
├── README.md                            # Hướng dẫn chọn Tier 1/2, cách build & kích hoạt Fisobs
├── mod/
│   ├── modinfo.json                     # id, version, requirements (tùy chọn fisobs), checksum_override_version: false
│   ├── atlases/                         # Đặt PNG đơn lẻ (vd VariantCrest.png) cho LoadImage("atlases/VariantCrest")
│   └── modify/
│       └── soundeffects/
│           └── sounds.txt               # Mẫu [ADD]MyVariant_Call/vol=0.45 : my-variant-call
└── src/
    ├── Plugin.cs                        # BaseUnityPlugin: Awake (SoundID), OnEnable (_isInit + try/catch), OnDisable (LIFO + Unregister)
    ├── VariantState.cs                  # ConditionalWeakTable<AbstractCreature, State> + parser tag {MyVariant:1} + DeterministicRoll
    ├── VariantHooks.cs                  # On.AbstractCreature.ctor (natural spawn), On.AbstractCreature.setCustomFlags, manual Hook getter (vd Lizard.get_VisibilityBonus), AI hook (TravelPreference/Update), Watcher Ripple guard
    ├── VariantGraphics.cs               # LoadImage + DoesContainElementWithName + fallback "Circle20", CWT<SpriteLeaser, ExtraSprites>, Array.Resize, AddToContainer, MoveInFrontOfOtherNode, verticeColors note
    ├── VariantAudio.cs                  # SoundID extEnum (Awake + Unregister), workingTriggers check
    └── VariantCritob.cs                 # #if HAS_FISOBS — Critob + CreatureFormula + PreBakedPathing.Ancestral + SimpleIcon + WorldFileAliases
```

### 7.3 Đặc tả Kỹ thuật Từng File cho `@knowledge-architect`

1. **`MyCreatureVariantMod.csproj`**:
   - Khớp chuẩn `bepinex-plugin` / `fisobs-creature-starter` (`TargetFramework=net48`, `LangVersion=latest`, `Nullable=enable`, `AllowUnsafeBlocks=true`, `RainWorldDir=d:\Game\Rain-World-AnkerGames\Rain World`).
   - Tham chiếu `BepInEx`, `PUBLIC-Assembly-CSharp`, `HOOKS-Assembly-CSharp`, `Assembly-CSharp-firstpass`, `UnityEngine`, `UnityEngine.CoreModule`, `MonoMod.RuntimeDetour`, `MonoMod.Utils`, `Mono.Cecil` (tất cả `Private=false` — đều có sẵn trong `Rain World\`).
   - Tham chiếu có điều kiện `Fisobs` kèm `<DefineConstants>$(DefineConstants);HAS_FISOBS</DefineConstants>` khi `Exists('$(FisobsDll)')`.
2. **`src/Plugin.cs`**:
   - `[BepInPlugin(MOD_ID, "My Creature Variant Starter", "1.0.0")]` (thêm `#if HAS_FISOBS` `[BepInDependency("io.github.dual.fisobs", SoftDependency)]`).
   - `Awake()`: gọi `VariantAudio.RegisterEnums()`.
   - `OnEnable()`: cờ `_isInit` + `try/catch`, cài `On.RainWorld.OnModsInit`, `On.RainWorld.OnModsDisabled`, `VariantHooks.Enable()`, `VariantGraphics.Enable()`.
   - `OnDisable()` / `OnModsDisabled`: gỡ toàn bộ `On.*`, `.Dispose()` mọi `MonoMod.RuntimeDetour.Hook`, gọi `VariantAudio.UnregisterEnums()` (và `Unregister()` cho `CreatureTemplate.Type` / `SandboxUnlockID` khi `#if HAS_FISOBS`).
3. **`src/VariantState.cs`**:
   - `ConditionalWeakTable<AbstractCreature, Data>` lưu cờ `IsVariant`, `Seed`, `CustomCooldown`, `EnragedTimer`.
   - Hỗ trợ kích hoạt biến thể từ 3 nguồn: (a) `Critob` type (khi `HAS_FISOBS`), (b) tag `{MyVariant:1}` trong `spawnData`/`unrecognizedFlags` (persist vào `state.unrecognizedSaveStrings["MyVariant"] = "1"`), (c) tỷ lệ thay thế tất định theo `EntityID.RandomSeed` trong vùng mục tiêu (mẫu `ElderNaturalSpawns`).
4. **`src/VariantHooks.cs`**:
   - Minh họa rõ **manual `MonoMod.RuntimeDetour.Hook`** trên C# property getter (ví dụ `typeof(Lizard).GetProperty("VisibilityBonus", BindingFlags.Instance | BindingFlags.Public | BindingFlags.NonPublic)?.GetGetMethod(true)`) với kiểm tra `null` fail-closed và `Dispose()` sạch.
   - Minh họa hook AI (`On.LizardAI.Update` hoặc `On.LizardAI.TravelPreference`) kèm kiểm tra `ModManager.Watcher` / `IsSameRippleLayer` (khi cần lọc mục tiêu) và `slatedForDeletetion` (lưu ý chính tả vanilla).
5. **`src/VariantGraphics.cs`**:
   - `EnsureAtlasLoaded()` nạp `"atlases/MyVariantOverlay"` trong `OnModsInit` có `DoesContainElementWithName` + fallback `"Circle20"`.
   - `On.LizardGraphics.InitiateSprites`: gọi `orig`, lưu `FirstExtra = sLeaser.sprites.Length` vào `ConditionalWeakTable<RoomCamera.SpriteLeaser, LeaserInfo>`, gọi `Array.Resize(ref sLeaser.sprites, start + extra)`, tạo `FSprite`, rồi gọi `self.AddToContainer(sLeaser, rCam, null)`.
   - `On.LizardGraphics.AddToContainer`: thêm đúng dải `[FirstExtra .. FirstExtra + Count)` vào `newContainer ?? rCam.ReturnFContainer("Midground")`.
   - `On.LizardGraphics.DrawSprites`: kiểm tra `culled || dispose || owner.slatedForDeletetion || owner.room != rCam.room`, cập nhật vị trí theo `SpinePosition(0.3f, timeStacker)` và đặt lớp bằng `MoveInFrontOfOtherNode`.
6. **`src/VariantAudio.cs`**:
   - `new SoundID("MyVariant_Call", register: true)` trong `Awake()`, `Unregister()` khi tắt mod.
   - Hàm `TryPlay(Creature crit, SoundID id)` kiểm tra `soundLoader.workingTriggers[id.Index]` trước khi gọi `crit.room.PlaySound(id, crit.mainBodyChunk)`.
7. **`src/VariantCritob.cs`** (`#if HAS_FISOBS`):
   - Mẫu `Critob` tối giản nhưng đầy đủ `CreatureFormula`, `PreBakedPathing.Ancestral`, `WorldFileAliases()`, `EstablishRelationships()` (có guard `ModManager.DLCShared` / `ModManager.MSC` / `ModManager.Watcher`), `SimpleIcon("icon_MyVariant", Color.white)`, `ArenaFallback()`.

### 7.4 Tiêu chí Nghiệm thu Build (Acceptance Criteria cho Phase 2)

- `dotnet build MyCreatureVariantMod.csproj -c Release -o <scratch_out>` đạt **0 errors, 0 warnings** đối với bộ DLL `Rain World v1.11.8` cục bộ (không cần tải thêm NuGet hay `Fisobs.dll`).
- Không để lại thư mục `bin/` hay `obj/` trong `modding-knowledge/templates/creature-variant-cwt-starter/`.
- Có đầy đủ hướng dẫn bật `#if HAS_FISOBS` và đặt `icon_*.png` / `atlases/*.png` / `soundeffects/*.wav` trong `README.md`.
