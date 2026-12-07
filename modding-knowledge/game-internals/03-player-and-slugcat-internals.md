# 03 — Nội bộ Player, Slugcat & Hệ thống Save (Rain World `v1.11.8`)

> Bằng chứng tĩnh REA trên `Assembly-CSharp.dll` (`sha256: b6be1d4e...cb16fdb`, `MVID: 90dcf104-fbdf-4d42-b147-5089d56af681`):
> - `rea inspect-managed-members` (`SlugcatStats`, `Player`, `PlayerGraphics`, `StoryGameSession`, `SaveState`, `DeathPersistentSaveData`, `MiscWorldSaveData`, `PlayerProgression`): Evidence ID `ev_44bc6fd221b90eba975239abc1bf98a011a62bcb5860e7a57001a9cce1dd9e81` (`8` types, `590` fields, `515` methods, `15,309` call_edges, `18,424` field_accesses, `693` user_strings, `0` unresolved).
> - `rea project-managed-application-graph`: Evidence ID `ev_ea5a885c6c5d351683825606d73a826a75485926361a1461c63d72042df1597a` (`1,116` nodes, `4,111` edges, `850` calls, `2,146` field_accesses).

---

## 1. `SlugcatStats`, `SlugcatStats.Name` & `SlugcatStats.Timeline` (Phân tách cốt lõi ở Watcher!)

### 1.1. Hai `ExtEnum` tách biệt: Nhân vật (`Name`) vs Dòng thời gian (`Timeline`)

Từ bản cập nhật Watcher (`v1.10+` / `v1.11.8`), Rain World **tách nhân vật chơi (`SlugcatStats.Name`) khỏi thời điểm thế giới (`SlugcatStats.Timeline`)**:

- **`SlugcatStats.Name`** (`ExtEnum<Name>`):
  - Gốc: `White` (Survivor), `Yellow` (Monk), `Red` (Hunter), `Night` (Nightcat / Arena P4).
  - Mở rộng MSC (`MoreSlugcatsEnums.SlugcatStatsName`): `Gourmand`, `Artificer`, `Rivulet`, `Spear`, `Saint`, `Sofanthiel` (giá trị chuỗi `"Inv"`), `Slugpup`.
  - Mở rộng Watcher (`WatcherEnums.SlugcatStatsName`): `Watcher`.
  - Mở rộng Jolly (`JollyEnums.Name`): `JollyPlayer1..4`.
- **`SlugcatStats.Timeline`** (`ExtEnum<Timeline>` — 10 giá trị đăng ký sẵn):
  - `Spear`, `Artificer`, `Sofanthiel` (`"Inv"`), `Red`, `Gourmand`, `White`, `Yellow`, `Rivulet`, `Saint`, **`Watcher`**.
  - `SlugcatStats.SlugcatToTimeline(Name slugcat)` ánh xạ `Name → Timeline` (mặc định trả về `Timeline.White` cho custom slugcat nếu mod không hook!).
  - **Gotcha cực kỳ quan trọng:** `SlugcatStats.SlugcatTimelineOrder()` chỉ chứa **9** mốc tuyến tính (`Spear → Artificer → Sofanthiel → Red → Gourmand → White → Yellow → Rivulet → Saint`) — **KHÔNG chứa `Timeline.Watcher`**! Do đó `AtOrBeforeTimeline(Timeline.Watcher, ...)` và `AtOrAfterTimeline(Timeline.Watcher, ...)` đều trả về `false`.

### 1.2. Bảng chỉ số thực tế khởi tạo trong `new SlugcatStats(Name slugcat, bool malnourished)`

| Slugcat | `FoodMeter (max, hib)` | `runspeedFac` | `bodyWeightFac` | `throwingSkill` | `poleClimb` / `corridor` | `lungsFac` | `loudnessFac` / `stealth` |
|---|---|---|---|---:|---|---:|---|
| **White** (Survivor) | `(7, 4)` | `1.0` | `1.0` | `1` | `1.0 / 1.0` | `1.0` | `1.0 / 0.5` |
| **Yellow** (Monk) | `(5, 3)` | `1.0` | `0.95` | `0` | `1.0 / 1.0` | `1.2` (`0.8` nếu `MMF.cfgMonkBreathTime`) | `0.75 / 0.6` |
| **Red** (Hunter) | `(9, 6)` | `1.2` | `1.12` | `2` | `1.25 / 1.2` | `1.0` | `1.35 / 0.3` |
| **Gourmand** | `(11, 7)` | `1.0` | `1.35` | `2` | `0.8 / 0.86` | `1.0` | `1.5 / 0.2` |
| **Artificer** | `(9, 6)` | `1.2` | `1.12` | `2` | `1.25 / 1.2` | `1.0` *(swimBoostForce=`6f`, cost=`0.015f`)* | `1.35 / 0.3` |
| **Rivulet** | `(6, 5)` | `1.75` | `0.95` | `1` | `1.8 / 1.6` | `0.15` *(swimBoostCost=`0.025f`, cd=`10`)* | `1.0 / 0.5` |
| **Spear** (Spearmaster) | `(10, 5)` | `1.2` | `0.85` | `2` | `1.25 / 1.2` | `1.0` | `1.35 / 0.3` |
| **Saint** | `(5, 4)` | `1.0` | `1.0` | `0` | `1.0 / 1.0` | `1.0` | `1.0 / 0.5` |
| **Watcher** | `(7, 4)` | `1.0` | `1.0` | `1` | `1.0 / 1.0` | `0.8` | `1.0 / 0.5` |
| **Slugpup** | `(3, 2)` | `0.8` | `0.65` | `0` | `0.8 / 0.8` | `0.8` | `0.5 / 0.6` |
| **Sofanthiel (Inv)** | `(12, 12)` | `1.0` | `1.0` | `0` | `1.0 / 1.0` | `1.0` | `1.0 / 0.5` |

- Khi `malnourished == true`: `foodToHibernate = maxFood`, `throwingSkill = 0` (trừ Gourmand giữ `2`), `runspeedFac = 0.875f`, `bodyWeightFac = min(bodyWeightFac, 0.9f)`, `poleClimb = 0.8f`, `corridor = 0.86f` (Rivulet & Gourmand có nhánh riêng).
- **Vùng campaign của Watcher (`SlugcatStoryRegions` / `SlugcatOptionalRegions`)**:
  - 24 vùng story: `WSKA, WSKB, WRFA, WRRA, WPGA, WARF, WSKD, WMPA, WTDA, WTDB, WARG, WARD, WBLA, WARE, WRFB, WSKC, WVWA, WVWB, WARB, WARC, WPTA, WARA, WAUA, WORA`.
  - 9 vùng optional: `HI, SU, CC, SH, WHIR, WSUR, WDSR, WGWR, WSSR`.
- **Dinh dưỡng (`NourishmentOfObjectEaten`)**: tính theo đơn vị **1/4 pip** (`4` = 1 pip đầy). Saint nhận `-1` (bị choáng 60 tick!) khi ăn thịt/côn trùng — ở `v1.11.8` danh sách cấm đã bổ sung sinh vật Watcher: `Rat`, `Frog`, `Tardigrade`, `Barnacle`, `BoxWorm.Larva`, `SandGrub`. Hunter/Artificer nhận `4 * FoodPoints` cho thịt và chỉ `1 * FoodPoints` (1/4 pip) cho thực vật. `DangleFruit` bị thối (`AbstrConsumable.rotted`) và `GlowWeed` cho `2` (nửa pip).

---

## 2. Kiến trúc `Player` & Các Pipeline Gameplay

`public class Player : Creature, IOwnAHUD, IHaveInjectedPoisonColor` (14,917 dòng CIL decompiled!) gồm 2 `BodyChunk` (`bodyChunks[0]` = thân trên/đầu, `bodyChunks[1]` = thân dưới/hông), 2 tay (`grasps[0..1]`), cùng các hệ thống phụ: `Tongue` (Saint), `SlugOnBack`, `SpearOnBack`, `NPCStats` (Slugpup).

### 2.1. Sơ đồ luồng một tick 40 TPS của `Player.Update(bool eu)`

```mermaid
flowchart TD
    U["Player.Update(bool eu)"] --> H["Cập nhật lịch sử lastPositions, hypothermia, sporeParticleTicks, exhaustion"]
    H --> SL["SleepUpdate() (nếu Consious)"]
    SL --> IN["checkInput() -> cập nhật mảng lịch sử input[0..9] (gồm input[0].spec của Watcher!)"]
    IN --> MSC["UpdateMSC() (Artificer pyromancy, Gourmand craft/exhaustion, Saint tongue/ascension, Spearmaster needles)"]
    MSC --> WAT["WatcherUpdate() -> CamoUpdate() + WarpSpawningUpdate() + RippleSpawnInteractions()"]
    WAT --> MV["MovementUpdate(bool eu)"]
    MV --> AN["UpdateAnimation() (26 AnimationIndex)"]
    MV --> BM["UpdateBodyMode() (11 BodyModeIndex)"]
    MV --> GR["GrabUpdate(bool eu)"]
    GR --> SW["Đổi tay SwitchGrasps(0,1) / Nuốt SwallowObject / Nôn Regurgitate"]
    GR --> EAT["BiteEdibleObject(eu) -> IPlayerEdible.BitByPlayer() -> ObjectEaten()"]
    GR --> TH["ThrowObject(grasp, eu) / TossObject(grasp, eu)"]
    GR --> PK["SlugcatGrab(obj, graspUsed) (qua CanIPickThisUp & Grabability)"]
```

### 2.2. Input Pipeline (`Player.InputPackage` & `checkInput()`)

- `Player.input` là mảng bộ đệm trượt các `InputPackage` (`input[0]` = tick hiện tại, `input[1]` = tick trước...).
- **Cấu trúc `Player.InputPackage` ở `v1.11.8`**:
  ```csharp
  public struct InputPackage
  {
      public int x, y;
      public bool jmp, thrw, pckp, mp;
      public bool spec; // MỚI ở Watcher: nút Special (Camo / Ripple / Warp)!
      public bool gamePad;
      public Options.ControlSetup.Preset controllerType;
      public bool crouchToggle;
      public Vector2 analogueDir;
      public int downDiagonal;
  }
  ```
- Thứ tự nguồn input trong `checkInput()` (khi `stun == 0 && !dead`):
  1. `controller != null` → `controller.GetInput()` (dùng cho cutscene, `NullController`, mod điều khiển AI/bot).
  2. `AI != null` → `AI.Update()` (Slugpup / NPC).
  3. Mặc định → `RWInput.PlayerInput(playerNumber)`.
  - Nếu đang mở bản đồ (`standStillOnMapButton && input[0].mp`) hoặc `Sleeping` → xóa trắng `x, y, jmp, thrw, pckp, spec` nhưng giữ bản sao gốc trong `mapInput`. Ở phòng `"WRSA_WEAVER"`, game cưỡng bức tắt `mp` và `spec`.

### 2.3. Movement, BodyMode & Animation Pipeline

- **`BodyModeIndex`** (11 giá trị `ExtEnum`): `Default`, `Crawl`, `Stand`, `CorridorClimb`, `ClimbIntoShortCut`, `WallClimb`, `ClimbingOnBeam`, `Swimming`, `ZeroG`, `Stunned`, `Dead`.
- **`AnimationIndex`** (26 giá trị `ExtEnum`): `None`, `CrawlTurn`, `StandUp`, `DownOnFours`, `LedgeCrawl`, `LedgeGrab`, `HangFromBeam`, `GetUpOnBeam`, `StandOnBeam`, `ClimbOnBeam`, `GetUpToBeamTip`, `HangUnderVerticalBeam`, `BeamTip`, `CorridorTurn`, `SurfaceSwim`, `DeepSwim`, `Roll`, `Flip`, `RocketJump`, `BellySlide`, `AntlerClimb`, `GrapplingSwing`, `ZeroGSwim`, `ZeroGPoleGrab`, `VineGrab`, `Dead`.
- **`MovementUpdate(bool eu)`** điều phối vật lý di chuyển, `Jump()`, `JumpOnChunk()`, ma sát trượt, tường/cột, gọi `UpdateAnimation()`, `UpdateBodyMode()`, rồi gọi `GrabUpdate(eu)`.
- **`LungUpdate()`**: giảm `airInLungs` khi `firstChunk.submersion > 0.9f` tỉ lệ thuận với `slugcatStats.lungsFac`; Artificer tự phát nổ và chết (`Die()`) khi `airInLungs <= PyroDeathThreshold(game)` (`0.65f`).

### 2.4. Grab / Eat / Swallow / Throw Pipeline

- **`Grabability(PhysicalObject obj)`** trả về `enum ObjectGrabability`: `CantGrab`, `OneHand`, `BigOneHand`, `TwoHands`, `Drag`.
- **`GrabUpdate(bool eu)`**:
  - Cập nhật `spearOnBack` và `slugOnBack`.
  - Nhấn đúp `pckp` trong 15 tick (`switchHandsCounter`) → `switchHandsProcess` (12 tick), tại `0.5f` gọi `SwitchGrasps(0, 1)`.
  - Giữ `pckp` khi đứng yên:
    - Nếu tay đang cầm `IPlayerEdible` (`Edible == true`, và không phải Spearmaster) → `BiteEdibleObject(eu)` → gọi `edible.BitByPlayer(grasps[i], eu)` → vật phẩm gọi lại `player.ObjectEaten(this)` → quy đổi `NourishmentOfObjectEaten` ra `AddFood(1)` (mỗi 4 điểm) và `AddQuarterFood()` (dư 1..3 điểm).
    - Nếu cầm vật phẩm có thể nuốt (Pearl, Rock, Lantern...) và dạ dày trống (`objectInStomach == null`) → `SwallowObject(grasp)`; ngược lại nếu `objectInStomach != null` → `Regurgitate()`.
    - Nhấn `thrw` → `ThrowObject(grasp, eu)` (dùng `slugcatStats.throwingSkill` cho lực ném giáo/đá) hoặc thả nhẹ bằng `TossObject(grasp, eu)` (khi giữ `y == -1`).

### 2.5. Sleep Pipeline (`SleepUpdate()` → `ShelterDoor.Close()` → `RainWorldGame.Win()`)

- Trong shelter: khi người chơi ngồi yên giữ `y == -1` (hoặc đứng yên khi đã đủ thức ăn), `forceSleepCounter` tăng lên; `SleepUpdate()` tăng `sleepCurlUp` và khi `sleepWhenStill && touchedNoInputCounter > 2` chuyển `sleepCounter = -1`, kéo `sleepCounter` âm dần để cuộn tròn, đồng thời kích hoạt `room.shelterDoor.Close()`.
- Đầu chu kỳ mới: `sleepCounter` khởi tạo ở `100` → xếp 2 `bodyChunks` nằm ngang trên sàn shelter (`sleepCounter = 99`), chờ bất kỳ input nào (ngoài `mp`) → đếm ngược từ `17` (hoặc `40` nếu `Malnourished`) về `0` rồi đứng dậy (`AnimationIndex.StandUp`).

### 2.6. Watcher Mechanics trên `Player` (`WatcherUpdate`, `CamoUpdate`, `WarpSpawningUpdate`)

- **`ToggleCamo()` & `CamoUpdate()`**:
  - `isCamo` tăng `camoCharge` mỗi tick đến giới hạn `usableCamoLimit`; chạm ngưỡng sẽ phạt `camoRechargePenalty = 400` tick + `Stun(80)` + trạng thái `exhausted = true`.
  - Khi **`rippleLevel >= 5f`**, `ToggleCamo()` không chỉ tàng hình mà chuyển người chơi sang **Ripple Dimension** (gán `room.game.cameras[0].lastRippleState = isCamo`, phát `WatcherSoundID.Player_Enter_Ripple_Dimension` / `Player_Exit_Ripple_Dimension`).
  - `camoProgress` tiến tuyến tính `±0.01f`/tick. Khi bị choáng, `warpExhausionTime > 0`, hoặc ở Void Sea >= 40 tick sẽ tự tắt camo.
- **`WarpSpawningUpdate()`**:
  - Giữ nút tạo warp động (`watcherDynamicWarpInput` → `activateDynamicWarpTimer++`) tạo hiệu ứng `WarpSpawningRipple` và gọi `SpawnDynamicWarpPoint()` khi đủ `activateDynamicWarpDuration` (`dynamicWarpCooldown = 200`).
  - Nhánh `watcherNonDynamicWarpInput` đếm âm `activateDynamicWarpTimer--` (vòng màu vàng) để gọi `SpawnRippleEggWarpPoint()`.

---

## 3. `PlayerGraphics` — Bản đồ 12+ Sprite & Shader Watcher

`PlayerGraphics.InitiateSprites(RoomCamera.SpriteLeaser sLeaser, RoomCamera rCam)` cấp phát mảng `FSprite[]`:

| Chỉ số Sprite | Tên / Loại Sprite mặc định | Ghi chú thực tế (`v1.11.8`) |
|---:|---|---|
| `0` | `"BodyA"` (`anchorY = 0.7894737f`) | Watcher dùng shader **`"PlayerCamoMaskBeforePlayer"`**! |
| `1` | `"HipsA"` | — |
| `2` | `TriangleMesh` (13 tam giác, 15 đỉnh) | Đuôi (4 `TailSegment`) |
| `3` | `"HeadA0"` (`"HeadB0"` cho Saint) | — |
| `4` | `"LegsA0"` (`anchorY = 0.25f`) | — |
| `5`, `6` | `"PlayerArm0"` (`anchorX = 0.9f`) | Cánh tay trái/phải |
| `7`, `8` | `"OnTopOfTerrainHand"` | Bàn tay bám địa hình |
| `9` | `"FaceA0"` | Mắt & biểu cảm |
| `10` | `"Futile_White"` (shader `"FlatLight"`) | Hào quang The Glow |
| `11` | `"pixel"` (`scale = 5f`) | Dấu Mark of Communication trên đầu |
| `12+` | **Tùy từng Slugcat / DLC:** | • Base/MSC: tổng `12` (không MSC) hoặc `13` (có MSC, `gownIndex = num - 1` cho `PlayerGown`).<br>• **Watcher**: `num = (MSC ? 14 : 13) + weaverGraphics.numberOfSprites`; sprite `12` dùng shader **`"PlayerCamoMask"`** (`scale = 7f`); các sprite `1..9` & `11` dùng **`"RippleBasicBothSides"`**!<br>• **Artificer**: `14` (sprite `12` = vết sẹo `"MushroomA"`).<br>• **Rivulet**: `13 + gills.numberOfSprites`.<br>• **Spearmaster**: `13 + tailSpecks.numberOfSprites + bodyPearl.numberOfSprites`.<br>• **Saint**: `17 + numGodPips + tentacles.Length * 2` (sprite `12` = lưỡi `TriangleMesh`, `13` = FlatLight, `14` = `guardEye`, `15+` = `WormEye`). |

> **Cảnh báo cho mod đồ họa `PlayerGraphics`:** Tuyệt đối **không hardcode** `sLeaser.sprites.Length == 12` hay `13`! Khi mở rộng sprite trong `InitiateSprites`, luôn lưu chỉ số bắt đầu bằng `int startIdx = sLeaser.sprites.Length; Array.Resize(ref sLeaser.sprites, startIdx + count);` sau khi gọi `orig(self, sLeaser, rCam)`.

---

## 4. `StoryGameSession`, `SaveState`, `DeathPersistentSaveData`, `MiscWorldSaveData` & `PlayerProgression`

### 4.1. Kiến trúc phân tầng dữ liệu lưu trữ

| Lớp | Thời điểm ghi đè / tồn tại | Delimiter cặp khóa-giá trị | Danh sách bảo toàn khóa lạ (cho Mod!) |
|---|---|---|---|
| **`PlayerProgression`** | File save slot gốc (`sav`), điều phối đọc/ghi toàn bộ các campaign + `MiscProgressionData` + bản đồ đã khám phá (`mapDiscoveryTextures`) | `<progDivA>`, `<progDivB>` | `miscProgressionData.unrecognizedSaveStrings` |
| **`SaveState`** | Chỉ lưu khi **ngủ thành công** (`SaveWorldStateAndProgression`) hoặc warp-save | `<svA>` (ngăn cặp), `<svB>` (ngăn key/value) | `public List<string> unrecognizedSaveStrings` |
| **`DeathPersistentSaveData`** | Lưu **kể cả khi chết hoặc thoát** (`SaveDeathPersistentDataOfCurrentState`) | `<dpA>`, `<dpB>` | `public List<string> unrecognizedSaveStrings` |
| **`MiscWorldSaveData`** | Gắn trong `SaveState` — lưu tiến trình câu chuyện theo thế giới (chỉ giữ khi ngủ/warp-save) | `<mwA>`, `<mwB>` | `public List<string> unrecognizedSaveStrings` |
| **`RegionState`** | Một bản cho mỗi region (`saveState.regionStates[regionNum]`), lưu vật phẩm rơi, sinh vật sống/chết, `lineageCounters`, phòng đã thăm | `<rgA>`, `<rgB>`, `<rgC>` | `unrecognizedSaveStrings` |

### 4.2. Các trường quan trọng mới ở Watcher (`v1.11.8`)

- Trên **`SaveState`**:
  - Lưu `TIMELINE<svB>{currentTimelinePosition}<svA>`!
  - Các bộ đệm warp-save: `warpPointTargetAfterWarpPointSave`, `transferObjectsAfterWarpPointSave`, `transferCreaturesAfterWarpPointSave`, `importantTransferEntitiesAfterWarpPointSave`, `preserveWarpFatigueAfterWarpPointSave`, `sessionEndingFromSpinningTopEncounter`.
- Trên **`DeathPersistentSaveData`**:
  - Hệ thống **Ripple Level** (song song với `karma` / `karmaCap` / `reinforcedKarma`):
    - `public float rippleLevel`, `public float minimumRippleLevel`, `public float maximumRippleLevel` (clamp trong `StoryGameSession` constructor!).
  - Các `Tutorial` (`ExtEnum`) mới trong `WatcherEnums.Tutorial` (như `rippleEggTutorial`), cờ `sawVoidBathSlideshow`.
- Trên **`MiscWorldSaveData`**:
  - `discoveredWarpPoints` (`Dictionary<string, string>`), `roomsSealedByWeaverAbility`, `roomsSealedByVoidWeaver`, `rippleEggsCollected`, `rippleEggsToRespawn` (`rippleEggRespawnThreshold = 50`).
  - Bộ đếm tiến trình câu chuyện Watcher: `usedCamoAbility`, `cycleFirstStartedWarpJourney`, `numberOfWarpPointsGenerated`, `numberOfVoidWeaverEncounters` (`hasVoidWeaverAbility => numberOfVoidWeaverEncounters >= 4`), `numberOfPrinceEncounters`, `numberOfWarpPointsSealed`, `numberOfBadWarpsGenerated`, `hasRippleEggWarpAbility`, `seenSpinningTopDream`.
- Trên **`StoryGameSession`**:
  - Quản lý `warpsTraversedThisCycle`, `warpTraversalsLeftUntilFullWarpFatigue`, `warpFatigueDecayLength`, `finalWarpSequenceStarted`, `pendingWarpPointTransferObjects`, `warpedPlacedObjects`, và `AppendTimeOnCycleEnd(bool deathOrGhost)` (tự tạo backup save mỗi 1800 giây qua `progression.CreateCopyOfSaves(userCreated: false)`).

### 4.3. Cách lưu dữ liệu Mod bền vững không hỏng file Save gốc

Cả `SaveState`, `DeathPersistentSaveData`, `MiscWorldSaveData` đều giữ lại mọi chuỗi không nhận diện được vào `unrecognizedSaveStrings` khi `FromString(...)` và ghi ngược ra trong `SaveToString(...)`. Mod chuẩn (hoặc qua SlugBase/CustomSaveData) hook cặp `SaveToString` + `FromString` / `LoadGame`, lọc prefix riêng của mod (ví dụ `"MYMOD_KEY<dpB>..."`) trong `unrecognizedSaveStrings` rồi xóa khỏi list sau khi đọc để không nhân đôi chuỗi!

---

## 5. Bảng Hook Points trọng yếu (Player / Slugcat / Save)

| Mục tiêu Mod | Hook đề xuất (`On.*` / `IL.*`) | Lưu ý thực tế trong `v1.11.8` |
|---|---|---|
| **Tạo chỉ số cho Custom Slugcat** | `On.SlugcatStats.ctor`, `On.SlugcatStats.SlugcatFoodMeter`, `On.SlugcatStats.SlugcatToTimeline`, `On.SlugcatStats.NourishmentOfObjectEaten` | Nhớ hook `SlugcatToTimeline` nếu muốn custom slugcat dùng timeline khác `Timeline.White`! Hook `SlugcatFoodMeter` cẩn thận vì nhánh `ModManager.Watcher` trả về `(7, 4)` ngay trước `return` cuối. |
| **Chặn / biến đổi Input người chơi** | `On.Player.checkInput` | Chạy trước `UpdateMSC`, `WatcherUpdate`, `MovementUpdate`. Nhớ giữ nguyên hoặc xử lý `self.input[0].spec` nếu tương thích Watcher! |
| **Thêm kỹ năng chủ động / bị động cho Slugcat** | `On.Player.Update`, `On.Player.MovementUpdate`, `On.Player.Jump`, `On.Player.WatcherUpdate` | Kiểm tra `self.SlugCatClass == MySlugcat` và `!self.dead && self.Consious`. |
| **Tùy biến cầm nắm / ném / ăn vật phẩm** | `On.Player.Grabability`, `On.Player.CanIPickThisUp`, `On.Player.ThrowObject`, `On.Player.ObjectEaten` | `Grabability` là `private` nhưng có sẵn `On.Player.Grabability` trong `HOOKS-Assembly-CSharp.dll`. |
| **Thêm phụ kiện / đổi màu trên `PlayerGraphics`** | `On.PlayerGraphics.InitiateSprites`, `DrawSprites`, `AddToContainer`, `ApplyPalette`, `SlugcatColor` | Luôn mở rộng mảng bằng `Array.Resize` sau `orig`, không hardcode độ dài sprite (vì Watcher & MSC thay đổi tổng số sprite). |
| **Lưu dữ liệu theo Save / Death-Persistent** | `On.DeathPersistentSaveData.SaveToString` & `FromString` (hoặc `MiscWorldSaveData` / `SaveState.SaveToString` & `LoadGame`) | Tận dụng `unrecognizedSaveStrings` (nhớ xóa entry đã đọc khỏi list để tránh phình save file). |
| **Can thiệp khi kết thúc chu kỳ (ngủ/chết)** | `On.SaveState.SessionEnded`, `On.RainWorldGame.Win`, `On.Player.Die` | Chú ý `RainWorldGame.Win(bool malnourished, bool fromWarpPoint)` và `SaveState.sessionEndingFromSpinningTopEncounter` ở Watcher! |
