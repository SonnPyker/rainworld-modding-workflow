# 04 — Nội bộ Sinh vật, AI & Vật thể (Rain World `v1.11.8`)

> Bằng chứng tĩnh REA trên `Assembly-CSharp.dll` (`sha256: b6be1d4e...cb16fdb`, `MVID: 90dcf104-fbdf-4d42-b147-5089d56af681`):
> - `rea inspect-managed-members` (`StaticWorld`, `CreatureTemplate`, `AbstractCreature`, `Creature`, `ArtificialIntelligence`, `AbstractCreatureAI`, `AIModule`, `Tracker`, `PreyTracker`, `ThreatTracker`, `RelationshipTracker`, `PathFinder`, `AImap`, `PhysicalObject`, `BodyChunk`, `UpdatableAndDeletable`, `GraphicsModule`, `IDrawable`, `DataPearl`, `Conversation`): Evidence ID `ev_b3ece49a2ab2eccf19268a88195071dab223d5f9945a19b45fb875878696f80a` (`20` types, `353` fields, `563` methods, `12,276` call_edges, `12,595` field_accesses, `223` user_strings, `0` unresolved).
> - `rea project-managed-application-graph`: Evidence ID `ev_41e8e757f4569d685cbde5f9914b66c6217c93755a1e9778a6530a28f99da945` (`939` nodes, `3,952` edges, `845` calls, `2,169` field_accesses).

---

## 1. Hệ thống phân cấp thực thể & vòng đời Abstract ↔ Realized

```mermaid
classDiagram
    class UpdatableAndDeletable {
        +bool evenUpdate
        +Room room
        +bool slatedForDeletetion
        +Update(bool eu)
        +PausedUpdate()
        +Destroy()
    }
    class PhysicalObject {
        +BodyChunk[] bodyChunks
        +BodyChunkConnection[] bodyChunkConnections
        +GraphicsModule graphicsModule
        +AbstractPhysicalObject abstractPhysicalObject
        +List~Grasp~ grabbedBy
        +int collisionLayer
        +List~Appendage~ appendages
    }
    class Creature {
        +AbstractCreature abstractCreature
        +CreatureTemplate Template
        +CreatureState State
        +Grasp[] grasps
        +int stun, blind, deaf, muddy
        +float injectedPoison, Hypothermia
        +Violence(...)
        +Die()
        +Stun(int st)
    }
    class IDrawable {
        <<interface>>
        +InitiateSprites(SpriteLeaser, RoomCamera)
        +DrawSprites(SpriteLeaser, RoomCamera, float, Vector2)
        +ApplyPalette(SpriteLeaser, RoomCamera, RoomPalette)
        +AddToContainer(SpriteLeaser, RoomCamera, FContainer)
    }
    class GraphicsModule {
        +PhysicalObject owner
        +BodyPart[] bodyParts
        +MudOverlay mudOverlay
        +RippleHybridVFX.HybridState rippleHybridState
        +bool culled
        +Update()
        +Reset()
    }
    UpdatableAndDeletable <|-- PhysicalObject
    PhysicalObject <|-- Creature
    PhysicalObject <|-- PlayerCarryableItem
    PlayerCarryableItem <|-- DataPearl
    IDrawable <|.. GraphicsModule
    IDrawable <|.. DataPearl
    PhysicalObject o-- GraphicsModule
```

---

## 2. `StaticWorld` & `CreatureTemplate` — Sổ đăng ký Sinh vật & Quan hệ

### 2.1. `StaticWorld`

`public static class StaticWorld` chứa 3 mảng toàn cục khởi tạo lại mỗi lần `ProcessManager.CleanSlate()` gọi `StaticWorld.InitStaticWorld()`:
- `public static CreatureTemplate[] creatureTemplates`: ánh xạ 1-1 theo `CreatureTemplate.Type.Index`.
- `public static CreatureTemplate[] preBakedPathingCreatures`: danh sách sinh vật có `doPreBakedPathing == true` (các sinh vật con kế thừa `preBakedPathingAncestor` để dùng chung bảng heatmap nén trong dòng 10 của file phòng `.txt`!).
- `public static CreatureTemplate[] quantifiedCreatures`: sinh vật nhỏ đếm bằng số lượng khi abstract (`Fly`, `Leech`, `Spider`...).

Trình tự khởi tạo bên trong `StaticWorld.InitStaticWorld()`:
1. Khởi tạo các `CreatureTemplate` vanilla, MSC (`InitYeek`, `InitJungleLeech`, `InitMotherSpider`, `InitMirosVulture`, `InitAquapede`...), và Watcher.
2. Gọi hook trống dành sẵn cho mod: **`StaticWorld.InitCustomTemplates()`**!
3. Khởi tạo ma trận quan hệ:
   - `InitStaticWorldRelationships()` (vanilla)
   - `InitStaticWorldRelationshipsMSC()` (MSC)
   - `InitStaticWorldRelationshipsWatcher()` (Watcher)
4. Tra cứu: `StaticWorld.GetCreatureTemplate(CreatureTemplate.Type type)` hoặc `GetCreatureTemplate(string nm)`.

### 2.2. `CreatureTemplate` & `CreatureTemplate.Relationship`

- **`CreatureTemplate.Type`** (`ExtEnum<Type>`): gồm 47 type gốc (`StandardGroundCreature`, `Slugcat`, `LizardTemplate`, 9 loại Lizard, `Fly`, `Leech`, `SeaLeech`, `Snail`, `Vulture`, `KingVulture`, `GarbageWorm`, `LanternMouse`, `CicadaA/B`, `Spider`, `BigSpider`, `SpitterSpider`, `JetFish`, `BigEel`, `Deer`, `TubeWorm`, `DaddyLongLegs`, `BrotherLongLegs`, `TentaclePlant`, `PoleMimic`, `MirosBird`, `TempleGuard`, `Centipede`, `RedCentipede`, `Centiwing`, `SmallCentipede`, `Scavenger`, `Overseer`, `VultureGrub`, `EggBug`, `SmallNeedleWorm`, `BigNeedleWorm`, `DropBug`, `Hazer`) + mở rộng trong `DLCSharedEnums.CreatureTemplateType`, `MoreSlugcatsEnums.CreatureTemplateType`, và `WatcherEnums.CreatureTemplateType` (xem Doc 05).
- **`CreatureTemplate.WaterRelationship`** (`ExtEnum`): `AirOnly`, `AirAndSurface`, `Amphibious`, `WaterOnly`.
- **`CreatureTemplate.Relationship`**: struct gồm `Relationship.Type type` và `float intensity` (`0..1`), thuộc tính `GoForKill => (type == Eats || type == Attacks) && intensity > 0f`.
  - 12 `Relationship.Type`: `DoesntTrack`, `Ignores`, `Eats`, `Afraid`, `StayOutOfWay`, `AgressiveRival`, `Attacks`, `Uncomfortable`, `Antagonizes`, `PlaysWith`, `SocialDependent`, `Pack`.
- **Chi phí tìm đường trên template**:
  - `PathCost[] pathingPreferencesTiles` (theo `AItile.Accessibility`: `Air`, `Floor`, `Corridor`, `Climb`, `Wall`, `Ceiling`, `OffScreen`, `Solid`)
  - `PathCost[] pathingPreferencesConnections` (theo `MovementConnection.MovementType`: `Standard`, `ReachOverGap`, `ReachUp`, `ReachDown`, `DoubleReachUp`, `SemiDiagonalReach`, `OpenDiagonal`, `DropToFloor`, `DropToClimb`, `DropToWater`, `ShortCut`, `NPCTransportation`, `BigCreatureShortCutSqueeze`, `BetweenRooms`, `OutsideRoom`, `SideHighway`, `SkyHighway`, `OffScreenMovement`, `Slope`, `CeilingSlope`).
- **Thông số chiến đấu & thị giác**: `baseDamageResistance`, `baseStunResistance`, `instantDeathDamageLimit`, `damageRestistances[DamageType, 0..1]`, `visualRadius`, `movementBasedVision`, `waterVision`, `throughSurfaceVision`, `bodySize`, `grasps`, `meatPoints`, `dangerousToPlayer`, `offScreenSpeed`, `abstractedLaziness`, `hibernateOffScreen`, `BlizzardWanderer`, `BlizzardAdapted`, `wormgrassTilesIgnored`, `isTooCloseToTerrain` (`Func<AImap, IntVector2, int>`).

---

## 3. `AbstractCreature`, `Creature` & `AbstractCreatureAI`

### 3.1. `AbstractCreature`

Kế thừa `AbstractPhysicalObject` (`AbstractObjectType.Creature`):
- **`Personality` struct**: sinh tất định (deterministic) từ `EntityID.RandomSeed` gồm 6 chỉ số `[0..1]`: `energy`, `bravery`, `sympathy`, `dominance`, `nervous`, `aggression`.
- **Trạng thái (`CreatureState state`)**: tự khởi tạo subclass phù hợp theo `creatureTemplate.TopAncestor().type` trong constructor (`LizardState`, `NoHealthState`, `GarbageWormState`, `MouseState`, `VultureState`, `DaddyState`, `CentipedeState`, mặc định `HealthState`).
- **Cờ thuộc tính & Watcher mới**: `spawnDen`, `spawnData`, `unrecognizedFlags`, `superSizeMe`, `preCycle`, `voidCreature`, `saveCreature`, `Hypothermia`, `HypothermiaImmune`, `Winterized`, `ignoreCycle`, `tentacleImmune`, `nightCreature`, `lavaImmune`, **`rippleCreature`** *(Watcher)*, **`namedAttraction`** *(Watcher)*.
- **Vòng đời Realize / Abstractize**:
  - `Realize()`: tạo instance `realizedCreature` (ví dụ `new Lizard(this, world)`) + gọi `InitiateAI()` nếu `abstractAI != null`.
  - `RealizeInRoom()`: gọi `Realize()` (nếu chưa có) rồi `realizedCreature.PlaceInRoom(Room.realizedRoom)`.
  - `Abstractize(WorldCoordinate coord)`: tháo khỏi phòng, hủy `RealAI` (trả quyền điều khiển về `abstractAI`), cập nhật `pos = coord`.

### 3.2. `Creature`

Kế thừa `PhysicalObject`:
- **Cầm nắm (`Creature.Grasp[] grasps`)**: mỗi `Grasp` gồm `grabber`, `grabbed`, `graspUsed`, `chunkGrabbed`, `dominance`, `pacifying`, và `Shareability` (`NonExclusive`, `CanOnlyShareWithNonExclusive`, `CanNotShare`). Gọi `Release()` tháo liên kết cả ở `grabbed.grabbedBy`, `graphicsModule` và `abstractCreature.DropCarriedObject(graspUsed)`.
- **Loại sát thương (`Creature.DamageType` — 7 giá trị)**: `Blunt`, `Stab`, `Bite`, `Water`, `Explosion`, `Electric`, `None`.
- **Trạng thái sống & cảm giác**:
  - `stun` (`Stunned => stun >= 10`), `blind` (`Blinded => blind > 0`), `deaf` (`Deaf` scale lũy thừa `0.2f`), `dead`, `Consious => !Stunned && !dead`, `killTag` / `killTagCounter`, `newToRoomInvinsibility`, `rainDeath`, `Hypothermia` / `HypothermiaGain` / `HypothermiaExposure`.
  - **Các trường Watcher mới trên `Creature`**: `rippleTransferCooldown`, `repelLocusts`, `muddy`, `mudColor` (kết hợp `IMuddableGraphics` sửa trực tiếp `VisibilityBonus`!), `injectedPoison`, `GrabbedByDaddyCorruption`.
- **Điều khiển Safari**: `safariControlled` (`ModManager.MSC && abstractCreature.controlled`), lưu `inputWithDiagonals` / `inputWithoutDiagonals`.

### 3.3. `AbstractCreatureAI` (AI cấp Region / Off-screen)

Điều khiển di chuyển trừu tượng giữa các phòng thông qua `AbstractSpacePathFinder.Path(...)` và `AbstractSpaceNodeFinder`:
- Giữ `denPosition`, `destination`, `migrationDestination` (`WantToMigrate`), `path` (`List<WorldCoordinate>`), `RealAI` (tham chiếu tới `ArtificialIntelligence` khi phòng được realize), `followCreature`.
- `SetDestination(WorldCoordinate newDest)`: nếu sinh vật đang realized có `RealAI`, chuyển tiếp thẳng xuống `RealAI.SetDestination(newDest)`; nếu đang abstract, dùng `QuickConnectivity.DefineNodeOfLocalCoordinate` + `AbstractSpacePathFinder.Path(...)` tìm đường qua đồ thị node phòng.
- `GoToDen()`: nếu chưa có `denPosition`, chạy flood-search `AbstractSpaceNodeFinder(SearchingFor.Den, FloodMethod.Cost, 1000, ...)` để tìm hang gần nhất.

---

## 4. Kiến trúc AI trong phòng: `ArtificialIntelligence`, `AIModule`, Trackers, `PathFinder` & `AImap`

### 4.1. Kiến trúc lắp ghép Module (`ArtificialIntelligence` & `AIModule`)

`ArtificialIntelligence` là container chứa danh sách `List<AIModule> modules`. Khi gọi `AddModule(AIModule module)`, lớp cha tự động gắn vào property định kiểu tương ứng:
`pathFinder`, `tracker` (và `noiseTracker`), `obstacleTracker`, `threatTracker`, `preyTracker`, `rainTracker`, `denFinder`, `secondaryNodeFinder`, `utilityComparer`, `agressionTracker`, `missionTracker`, `relationshipTracker`, `itemTracker`, `discomfortTracker`, `stuckTracker`, `injuryTracker`, `friendTracker`.

```mermaid
flowchart LR
    AI["ArtificialIntelligence (RealAI)"] --> UC["UtilityComparer (chọn hành vi Utility cao nhất)"]
    AI --> TR["Tracker (CreatureRepresentation[])"]
    AI --> RT["RelationshipTracker (DynamicRelationship)"]
    TR --> PT["PreyTracker (TrackedPrey[])"]
    TR --> TT["ThreatTracker (ThreatCreature[], ThreatPoint[])"]
    AI --> PF["PathFinder (PathingCell, AccessibilityMapper)"]
    PF --> AM["AImap (AItile[,], terrainProximity[], CreatureSpecificAImap[])"]
    AI --> DF["DenFinder / RainTracker / StuckTracker / NoiseTracker"]
```

### 4.2. Thị giác & Quy tắc cách ly Ripple Layer (`ArtificialIntelligence.VisualContact`)

Trong `VisualContact(BodyChunk chunk)`:
```csharp
if (chunk.owner.abstractPhysicalObject.rippleLayer != creature.rippleLayer
    && !chunk.owner.abstractPhysicalObject.rippleBothSides
    && !creature.rippleBothSides)
    return false;
```
Sau đó tính `VisualScore(lookAtPoint, bonus)`:
1. Kiểm tra khoảng cách so với `creatureTemplate.visualRadius * (1f + bonus)` (trong đó `chunk.VisibilityBonus(movementBasedVision)` kết hợp tốc độ di chuyển `Distance(lastPos, pos)` + `owner.VisibilityBonus` gồm cả ngụy trang/bùn).
2. Trừ điểm khi nhìn xuyên mặt nước (`1 - throughSurfaceVision`), trong nước sâu (`1 - waterVision`), ô hẹp `aimap.getAItile(...).narrowSpace` (`-0.5f`), và qua từng `room.visionObscurers` cùng `rippleLayer`.
3. Cuối cùng kiểm tra raycast vật lý `room.VisualContact(VisionPoint, lookAtPoint)`.

### 4.3. Các Tracker cốt lõi

- **`Tracker`**: quản lý danh sách `CreatureRepresentation` (có `VisualContact`, `TicksSinceSeen`, `EstimatedChanceOfFinding`, `lastSeenCoord`, `forgetCounter`, `dynamicRelationship`). Lưu ý kiểm tra Watcher/tàng hình ngay trong getter `VisualContact`: nếu `representedCreature` là `Player` có `IsHidden && VisibilityBonus <= -1f` → lập tức trả `false`!
- **`RelationshipTracker`**: cập nhật `DynamicRelationship` mỗi tick qua `IUseARelationshipTracker.UpdateDynamicRelationship(DynamicRelationship)` — chuyển đổi giữa quan hệ tĩnh trong `StaticWorld` với trạng thái động (đói, sợ hãi, bị thương, xã hội `SocialMemory`).
- **`PreyTracker`**: giữ `List<TrackedPrey>`, dùng `pathFinder.CoordinateReachableAndGetbackable` kiểm tra tính tiếp cận của con mồi (`unreachableCounter`, `atPositionButCantSeeCounter`, `Reachable`), đánh giá điểm hấp dẫn con mồi qua `MostAttractivePrey`.
- **`ThreatTracker`**: giữ `List<ThreatCreature>` & `List<ThreatPoint>` (nếu mối đe dọa ở phòng kề, đặt `ThreatPoint` độ nặng `0.5x` ngay tại miệng ống exit dẫn sang phòng đó!), tìm điểm chạy trốn an toàn `savedFleeDest` / `FindMostAttractiveExit()`.

### 4.4. `PathFinder` & `AImap`

- **`AImap`**: lưới 2D `AItile[width, height]` + mảng 1D `int[] terrainProximity` + mảng `CreatureSpecificAImap[] creatureSpecificAImaps` (độ dài = `StaticWorld.preBakedPathingCreatures.Length`).
  - `IsConnectionAllowedForCreature(MovementConnection, CreatureTemplate)`: kiểm tra `IsConnectionForceAllowedForCreature` (ngoại lệ cho Lizard ở zero-G, Snail, DaddyLongLegs chui shortcut), sau đó kiểm tra `WorldCoordinateAccessibleToCreature` + `crit.ConnectionResistance(type).Allowed` + điều kiện hình học của từng kiểu nối (`ReachUp`, `DoubleReachUp`, `SemiDiagonalReach`, `OpenDiagonal`).
  - `ConnectionCostForCreature(connection, crit)`: cộng `ConnectionResistance(type) * connection.distance + TileCostForCreature(dest, crit)`.
- **`PathFinder`** (các lớp con như `StandardPather`, `LizardPather`, `FishPather`, `AirBreatherCreaturePather`, `PreyPather`...):
  - Dùng `PathingCell` (`generation`, `heuristicValue`, `costToGoal`, `reachable`, `possibleToGetBackFrom`) trên lưới phòng hiện tại (`CurrentRoomCells`) và node toàn vùng (`WorldCells`).
  - **`AccessibilityMapper`** chia sẻ kết quả flood-fill 2 chiều (`reachable` ở mode 2 và `possibleToGetBackFrom` ở mode 4) giữa nhiều sinh vật có cùng `PreBakedPathingIndex` (`CreaturesPathingIdentical`) để tối ưu CPU!

---

## 5. Vật lý (`PhysicalObject`, `BodyChunk`, `UpdatableAndDeletable`) & Đồ họa (`GraphicsModule`, `IDrawable`)

- **`UpdatableAndDeletable`**: lớp cơ sở tối giản của mọi đối tượng trong `Room.updateList`: `evenUpdate`, `room`, `slatedForDeletetion`, `Update(bool eu)`, `PausedUpdate()`, `RemoveFromRoom()`, `Destroy()`.
- **`PhysicalObject`**:
  - Gồm `BodyChunk[] bodyChunks` nối nhau bằng `BodyChunkConnection[]` (`Type.Normal`, `Pull`, `Push`, có `distance`, `elasticity`, `weightSymmetry`), cộng thêm `List<Appendage>` (cho `IHaveAppendages` như xúc tu/đuôi).
  - `collisionLayer`: `0` (không va chạm object-object), `1` (chính), `2` (phụ).
  - Tham số vật lý: `gravity` (`g * room.gravity`), `surfaceFriction`, `bounce`, `impactTreshhold`, `waterRetardationImmunity`, `burrowFriction` *(Watcher — ma sát đào cát, mặc định `0.4f`)*.
- **`BodyChunk`**:
  - Tích phân Verlet/Euler đơn giản: lưu `pos`, `lastPos`, `lastLastPos`, `vel`, `rad`, `terrainSqueeze`, `mass`, `contactPoint`, `onSlope`.
  - Tính `submersion` (hỗ trợ cả `room.waterInverted`!) và **Watcher sand physics**: `burrow`, `buried`, `lastBuried`, `terrainCurveNormal`, `sandSupports`, `sandSubmersion` (`room.terrain.SnapToTerrain(...)`).
- **`GraphicsModule`** (implement `IDrawable`):
  - Tự động culling khi ra khỏi camera hiện tại và camera kề (`ShouldBeCulled`, `cullRange = 200f`) → gọi `Reset()` khi hiện lại.
  - Quản lý `BodyPart[] bodyParts`, `internalContainerObjects` (vật thể cầm bên trong container của sinh vật), `MudOverlay mudOverlay` *(Watcher)*, và `RippleHybridVFX` (`rippleHybridState`, `rippleMaskSide` — Watcher).

---

## 6. `DataPearl` & `Conversation` (Hệ thống Hội thoại & Ngọc dữ liệu)

### 6.1. `DataPearl` & `DataPearl.AbstractDataPearl`

- `DataPearl : PlayerCarryableItem, IDrawable`; bản trừu tượng là `AbstractDataPearl : AbstractConsumable` với `DataPearlType dataPearlType` (`ExtEnum`, 20 loại gốc + mở rộng trong `MoreSlugcatsEnums.DataPearlType` và `WatcherEnums.DataPearlType`).
- **Chuỗi serialize ở `v1.11.8`**:
  `{IDAndRippleLayerString}<oA>{type}<oA>{pos}<oA>{originRoom}<oA>{placedObjectIndex}<oA>{dataPearlType}` + `SaveState.SetCustomData(this, baseString)` + `unrecognizedAttributes`.
- Màu sắc hiển thị của ngọc tra cứu qua `DataPearl.UniquePearlMainColor(DataPearlType)` & `UniquePearlHighLightColor(DataPearlType)` (gọi trong `ApplyPalette`).

### 6.2. `Conversation`

- `public abstract class Conversation`: chứa `Conversation.ID id` (`ExtEnum`), `HUD.DialogBox dialogBox`, `List<DialogueEvent> events`, `IOwnAConversation interfaceOwner`, `SlugcatStats.Name currentSaveFile`.
- 3 loại `DialogueEvent` chuẩn:
  1. `TextEvent(owner, initialWait, text, textLinger)`: gọi `TryGetPrefixColor(text, out color)` (nạp từ tất cả `Text/colors.txt` qua `AssetManager.ResolveAllFilePaths`) và `dialogBox.NewMessage(interfaceOwner.ReplaceParts(text), textLinger)`.
  2. `WaitEvent(owner, initialWait)`: chờ hết số tick.
  3. `SpecialEvent(owner, initialWait, eventName)`: kích hoạt callback `interfaceOwner.SpecialEvent(eventName)` để điều khiển hoạt ảnh/hành vi của Oracle hoặc Ghost.
- `LoadEventsFromFile(int fileName, SlugcatStats.Name saveFile, bool oneRandomLine, int randomSeed)`: ưu tiên đọc `Text_<Lang>/<fileName>-<saveFile.value>.txt`, fallback về `Text_<Lang>/<fileName>.txt` (tự giải mã XOR bằng `InGameTranslator`).

---

## 7. Bảng Hook Points trọng yếu (Creature / AI / Object / Pearl / Conversation)

| Mục tiêu Mod | Hook đề xuất (`On.*` / `IL.*`) | Lưu ý kỹ thuật `v1.11.8` |
|---|---|---|
| **Đăng ký Custom CreatureTemplate & Quan hệ** | `On.StaticWorld.InitCustomTemplates` & `On.StaticWorld.InitStaticWorldRelationships` (hoặc dùng thư viện Fisobs `Critob`) | `StaticWorld.InitStaticWorld()` chạy lại mỗi khi `CleanSlate()` chạy — phải hook vào đây chứ không chỉ sửa một lần ở `OnModsInit`! |
| **Ánh xạ tên sinh vật trong `world_XX.txt`** | `On.WorldLoader.CreatureTypeFromString` | Trả về `MyCreatureType` trước khi gọi `orig` (lưu ý `CreatureTypeFromString` gọi `MoreSlugcatsCreatures` → `WatcherCreatures` → switch vanilla). |
| **Khởi tạo `RealizedCreature`, `State`, `AbstractAI`, `RealAI`** | `On.AbstractCreature.ctor`, `On.AbstractCreature.Realize`, `On.AbstractCreature.InitiateAI` | Gán `self.state`, `self.abstractAI`, `self.realizedCreature`, `self.abstractAI.RealAI` tương ứng cho `CreatureTemplate.Type` tùy chỉnh. |
| **Chỉnh sửa nhận thức / hành vi AI sinh vật có sẵn** | `On.ArtificialIntelligence.VisualScore`, `On.RelationshipTracker.DynamicRelationship.Update`, `On.LizardAI.Update` (hoặc AI tương ứng) | Luôn tôn trọng `rippleLayer` / `rippleBothSides` trong kiểm tra tầm nhìn nếu muốn tương thích với Watcher Ripple Dimension! |
| **Tùy biến sát thương / miễn nhiễm** | `On.Creature.Violence`, `On.Creature.Stun`, `On.Creature.Die` | Chú ý các cờ mới trên `Creature`/`AbstractCreature` (`injectedPoison`, `muddy`, `rippleCreature`, `lavaImmune`). |
| **Thêm `AbstractPhysicalObject` / vật phẩm tùy chỉnh** | `On.AbstractPhysicalObject.Realize`, `On.SaveState.AbstractPhysicalObjectFromString` (hoặc Fisobs `Fisob`) | Khi viết `ToString()` tùy chỉnh, dùng `IDAndRippleLayerString` giống `AbstractDataPearl.BaseToString()` để không làm mất `rippleLayer`! |
| **Thêm `DataPearl` & hội thoại Oracle tùy chỉnh** | `On.DataPearl.UniquePearlMainColor`, `On.DataPearl.UniquePearlHighLightColor`, `On.SLOracleBehaviorHasMark.MoonConversation.AddEvents`, `On.Conversation.DataPearlToConversation` | Có thể nạp text từ `Text_Eng/<fileId>.txt` qua `LoadEventsFromFile` hoặc đẩy thẳng `TextEvent` vào `self.events`. |
