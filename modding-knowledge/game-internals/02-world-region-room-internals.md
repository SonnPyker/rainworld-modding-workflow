# 02 — Nội bộ Thế giới, Region & Phòng (Rain World `v1.11.8`)

> Bằng chứng tĩnh REA trên `Assembly-CSharp.dll` (`sha256: b6be1d4e...cb16fdb`, `MVID: 90dcf104-fbdf-4d42-b147-5089d56af681`):
> - `rea inspect-managed-members` (`Region`, `World`, `WorldLoader`, `WorldCoordinate`, `AbstractRoom`, `Room`, `RoomRealizer`, `RoomPreparer`, `RoomSettings`, `PlacedObject`, `RoomCamera`, `RegionGate`, `ShelterDoor`, `OverWorld`): Evidence ID `ev_ffcc3ccc4d0639d1f166a78f43fa7bcf401bb2af16eab8d516c2c98dff90e757` (`15` types, `518` fields, `687` methods, `12,182` call_edges, `13,509` field_accesses, `632` user_strings, `0` unresolved).
> - `rea project-managed-application-graph`: Evidence ID `ev_4622909e2d0898870404ee51c0896014bcfc0b1c0870705509d27627abb5cf13` (`1,223` nodes, `4,796` edges, `1,307` calls, `2,267` field_accesses).

---

## 1. Kiến trúc tổng thể: Abstract Layer ↔ Realized Layer

Rain World tách biệt triệt để **mô phỏng trừu tượng toàn region** (`World`, `AbstractRoom`, `AbstractWorldEntity`) với **mô phỏng vật lý & đồ họa từng phòng đang nạp** (`Room`, `PhysicalObject`, `RoomCamera`).

```mermaid
flowchart TD
    OW["OverWorld (activeWorld, regions[], worldLoader, warpWorldLoader)"] --> WL["WorldLoader (đa luồng: Activity 0..9)"]
    WL --> W["World (abstractRooms[], activeRooms[], loadingRooms[], worldProcesses[])"]
    W --> RR["RoomRealizer (performanceBudget = 1500f)"]
    RR -- "RealizeAndTrackRoom" --> AR["AbstractRoom (nodes[], connections[], entities[], creatures[])"]
    AR -- "RealizeRoom -> new Room()" --> R["Room (Tiles[w,h], updateList, physicalObjects[3], aimap)"]
    W -- "loadingRooms.Add(new RoomPreparer)" --> RP["RoomPreparer (Worker Thread: ShortcutMapper -> AImapper -> AIdataPreprocessor)"]
    RP -- "Main Thread callbacks" --> R
    R --> RC["RoomCamera (15 SpriteLayers, SpriteLeaser[], LevelTexture, Palette)"]
    R --> RG["RegionGate (WaterGate / ElectricGate)"]
    R --> SD["ShelterDoor (Standard / AncientShelter)"]
    RG -- "GateRequestsSwitchInitiation" --> OW
```

---

## 2. `Region`, `OverWorld` & `WorldLoader` (Bao gồm `ConditionalLinks` & `Timeline`)

### 2.1. `Region` & `Region.RegionParams`

`Region` lưu siêu dữ liệu tĩnh cho từng vùng (`properties.txt`, `roomSettingsTemplates[]`, `subRegions`, `altSubRegions`, `firstRoomIndex`, `numberOfRooms`, `regionNumber`).
- `Region.GetFullRegionOrder(SlugcatStats.Timeline timeline)`: lấy thứ tự vùng vanilla (`SU, HI, DS, CC, GW, SH, SL, SI, LF, UW, SS, SB`), chèn vùng MSC (`UG, VS, LM, RM, OE, LC, MS, DM, CL, HR`), nối thêm các vùng từ `World/regions.txt` khi `ModManager.ModdedRegionsEnabled`, rồi lọc theo mốc `SlugcatStats.Timeline` (`AtOrAfterTimeline` / `AtOrBeforeTimeline`).
- **Watcher 1.5 bổ sung trong `Region.RegionParams` (`properties.txt`)**:
  - `rotPalette` (mặc định `466`), `mudColor` (`MudPit.defaultColor`), `locustRegion` (`bool`), `fuseSize` (`10f`), `mapSkyLayers` (`bool[3]`), `globalCreatureFlags_Specific` (`Dictionary<CreatureTemplate.Type, List<string>>`), `globalCreatureFlags_All` (`List<string>`), `hideTimer` (`bool`), `mapName` (`string`), `boxWormColor` (`Color.cyan`), `rippleSpiderThreshold` (`-1`), `softLightRegion` (`bool`).
  - `Region.WarpRegions` và `Region.RegionReadyToWarp`: hỗ trợ preload danh sách region đích khi Watcher warp sang timeline khác!

### 2.2. `OverWorld` — Chuyển Region qua Gate & Watcher WarpPoint

`OverWorld` quản lý `activeWorld`, mảng `regions[]`, hai loader song song `worldLoader` (thường/gate) và `warpWorldLoader` (Watcher warp).
- `OverWorld.SpecialWarpType` (`ExtEnum`): `WARP_VS_HR`, `WARP_SINGLEROOM`, `WARP_WARPPOINT`.
- `OverWorld.LoadFirstWorld()`: xác định phòng bắt đầu theo thứ tự ưu tiên `setup.txt` (khi DevTools/Dev) → `RegionSelect`/`FastTravel` → `safariStartRoom` → `saveState.GetSaveStateDenToUse()` → `game.startingRoom`. Nếu `saveState.warpPointTargetAfterWarpPointSave != null`, sẽ chạy luồng `InitiateSpecialWarp_WarpPoint(...)` và khôi phục `transferObjectsAfterWarpPointSave` / `transferCreaturesAfterWarpPointSave`.
- **Thay đổi chữ ký quan trọng ở `v1.11.8`:** `OverWorld.LoadWorld(string worldName, SlugcatStats.Name playerCharacterNumber, SlugcatStats.Timeline time, bool singleRoomWorld)` — bản 3 tham số cũ đã bị gắn `[Obsolete]` và chuyển tiếp qua `SlugcatStats.SlugcatToTimeline(...)`.

### 2.3. `WorldLoader` — Tiền xử lý `world_XX.txt`, `ConditionalLinks` & Pipeline đa luồng

> **Cảnh báo lớn cho modder từ Downpour 1.9 lên Watcher `v1.11.8`:**
> Constructor chính của `WorldLoader` đã thêm tham số `SlugcatStats.Timeline timelinePosition`:
> ```csharp
> public WorldLoader(RainWorldGame game, SlugcatStats.Name playerCharacter, SlugcatStats.Timeline timelinePosition, bool singleRoomWorld, string worldName, Region region, RainWorldGame.SetupValues setupValues)
> public WorldLoader(RainWorldGame game, SlugcatStats.Name playerCharacter, SlugcatStats.Timeline timelinePosition, bool singleRoomWorld, string worldName, Region region, RainWorldGame.SetupValues setupValues, LoadingContext context)
> ```
> Hai constructor không có `timelinePosition` đều đánh dấu `[Obsolete]` và chỉ bọc gọi sang constructor mới.

#### Tiền xử lý dòng trong `WorldLoader.Preprocessing.PreprocessLine(string line, RainWorldGame game, SlugcatStats.Timeline timelinePosition)`

Mỗi dòng trong `world_XX.txt` trước khi parse block đều đi qua 3 tầng lọc theo thứ tự:
1. Bỏ qua dòng `< 2` ký tự hoặc bắt đầu bằng `//`.
2. **Lọc Timeline `(...)`**: `(White,Yellow)` hoặc đảo ngược `(X-Saint)` → so khớp qua `TimelineMatch(text, timelinePosition)`. Nếu là số nguyên cũ (`0`, `1`, `2`), tự ánh xạ qua `SlugcatStats.SlugcatToTimeline(BackwardsCompatibilityRemix.ParsePlayerNumber(result))`.
3. **Lọc điều kiện động `{...}` (MỚI ở Watcher `v1.11.8`!)**: Ví dụ `{PrinceEncounters:2,!WeaverEnding}` → duyệt danh sách tĩnh `WorldLoader.Preprocessing.preprocessorConditions` (`List<PreprocessorCondition>`). Các điều kiện tích hợp sẵn:
   - `PrinceEncounters:<N>` (`miscWorldSaveData.numberOfPrinceEncounters >= N`)
   - `PostBathScene`, `ToysEnding` (`SpinningTopEndingConditions`)
   - `WeaverEnding` (`WeaverEndingCondition`)
   - `TreeSequence`, `PrinceSequence` (`DaemonEndingCondition`)
   - **Điểm mở rộng cực đẹp:** Mod có thể `.Add(myCondition)` trực tiếp vào `WorldLoader.Preprocessing.preprocessorConditions` để hỗ trợ cú pháp `{MyModFlag}` ngay trong `world_XX.txt`!

#### 4 dạng lệnh trong block `CONDITIONAL LINKS` (`WorldLoader.LoadConditionalLinks()`)

Tất cả đều so khớp cột đầu (`array[0]`, phân tách `,`) với **`timelinePosition.value`**:

| Cú pháp dòng | Hiệu ứng thực tế trong `WorldLoader` |
|---|---|
| `<Timelines> : EXCLUSIVEROOM : <RoomName>` | (Constructor tự gom nhiều dòng `EXCLUSIVEROOM` cùng room trước khi parse!) Nếu `timelinePosition.value` **không** nằm trong danh sách → thêm `<RoomName>` vào `world.DisabledMapRooms` (ẩn phòng, tắt swarmroom/scavroom). |
| `<Timelines> : HIDEROOM : <RoomName>` | Nếu `timelinePosition.value` **có** trong danh sách → thêm `<RoomName>` vào `world.DisabledMapRooms`. |
| `<Timelines> : REPLACEROOM : <OrigRoom> : <AltRoom>` | Nếu khớp timeline → `ReplaceRoomNames[OrigRoom] = AltRoom` (sau đó gán vào `AbstractRoom.altFileName` để nạp file `.txt`/`.png` phòng thay thế!). |
| `<Timelines> : <Room> : <TargetRoomHoặcThứTựDisconnected> : <DestMới>` | Tạo `ConditionalLink`: thay kết nối từ `<Room>` đến `<Target>` (hoặc nếu parse được `int` → `DisconnectTarget`, dùng **chỉ số 1-based chỉ đếm các slot `DISCONNECTED`** trong `ROOMS`: `if (roomAdder[cntr][j] == "DISCONNECTED") { num++; if (num == DisconnectTarget) ... }`, **không** đếm mọi exit của phòng!) bằng `<DestMới>` hoặc `DISCONNECTED`. |

#### Máy trạng thái 10 bước của `WorldLoader.Activity` (`ExtEnum`)

`WorldLoader.Update()` tạo worker `Thread(UpdateThread)` và đẩy tuần tự `Activity`:
1. `Init` → chuyển sang `MappingRooms`
2. `MappingRooms`: đọc `CONDITIONAL LINKS` → đọc `ROOMS` (`roomAdder`, nhận diện tag `SWARMROOM`, `SHELTER`, `ANCIENTSHELTER`, `GATE`, `SCAVOUTPOST`, `SCAVTRADER`, `PERF_HEAVY`, `ARENA`, `NOTRACKERS`)
3. `FindingCreatures`: tạo **thread riêng `FindingCreaturesThread`** parse `CREATURES` thành `World.SimpleSpawner` và `World.Lineage` (gọi `CreatureTypeFromString` → `MoreSlugcatsCreatures` → `WatcherCreatures` → switch vanilla); bỏ qua nếu `loadContext == FASTTRAVEL` hoặc `MAPMERGE`
4. `FindingBatBlockages`: đọc `BAT MIGRATION BLOCKAGES`
5. `CreatingAbstractRooms`: tạo **thread riêng `CreatingAbstractRoomsThread`** đọc header từng file phòng `.txt` để khởi tạo `AbstractRoom` và mảng `AbstractRoomNode[]`
6. `CappingBrokenExits`: tìm các exit node vượt quá `connections.Length` (`faultyExits`)
7. `CreatingWorld`: đặt cờ `requestCreateWorld = true` để **Main Thread** trong `WorldLoader.Update()` gọi `CreatingWorld()` → `world.LoadWorld(timelinePosition, abstractRooms, swarmRooms, shelters, gates)`
8. `MappingSwarmRooms`: Main Thread gắn `new FliesWorldAI(world)` (`requestAddFliesAIWorldProcess`), worker chạy `SwarmRoomMapper`
9. `SimulateMovement`: Main Thread chạy `SimulateUpdate()` tối đa 30 tick mỗi frame (giới hạn `Math.Min(game.clock, 4800)` tick) để sinh vật di chuyển trước khi người chơi vào vùng
10. `Finished`: `Finished = true`, `OverWorld.Update()` gọi `WorldLoaded(...)`.

---

## 3. `WorldCoordinate`, `World` & `AbstractRoom`

### 3.1. `WorldCoordinate` (struct tọa độ 4 chiều)

```csharp
public struct WorldCoordinate
{
    public int x;              // Tile X trong phòng (-1 nếu chưa xác định tile)
    public int y;              // Tile Y trong phòng (-1 nếu chưa xác định tile)
    public int room;           // Global room index (= world.firstRoomIndex + localIdx), -1 nếu invalid
    public int abstractNode;   // Chỉ số node trong AbstractRoom.nodes[] (-1 nếu không gắn node)
    public string unknownName; // Tên phòng lưu trữ khi phòng không tồn tại trong indexMap hiện tại
}
```
- `TileDefined`: `x != -1 || y != -1`
- `NodeDefined`: `abstractNode > -1`
- `Valid`: `unknownName == null`
- `SaveToString()`: xuất `<RoomName>.<x>.<y>.<abstractNode>` (hoặc `INV.<unknownName>.<x>.<y>.<abstractNode>` nếu `!Valid`). `FromString(string)` giải mã qua `BackwardsCompatibilityRemix.ParseRoomIndex(text)`.

### 3.2. `World`

Các thành phần trọng yếu trên `World`:
- **Mảng phòng**: `abstractRooms[]`, `offScreenDen` (chỉ số = `firstRoomIndex + abstractRooms.Length - 1`), `activeRooms` (`List<Room>`), `loadingRooms` (`List<RoomPreparer>`), `unloadingRooms` (`List<Room>`).
- **Danh sách đặc biệt**: `swarmRooms[]`, `shelters[]`, `gates[]`, `brokenShelters[]`, `sideAccessNodes[]`, `skyAccessNodes[]`, `seaAccessNodes[]`, `regionAccessNodes[]`, `sentientRotRoomsInitiated` *(Watcher)*.
- **AI toàn vùng (`worldProcesses`)**: `fliesWorldAI`, `scavengersWorldAI`, `overseersWorldAI`, `voidSpawnWorldAI`, cùng `migrationInfluences` (`List<IMigrationInfluence>`).
- **Spawner**: `spawners[]` (`SimpleSpawner` và `Lineage`, với `SpawnerID => region * 1000 + inRegionSpawnerIndex`). `Lineage` lưu chỉ số tiến hóa trong `saveState.regionStates[region].lineageCounters[denString]` và tung xúc xắc khi sinh vật bị giết qua `ChanceToProgress(World)`.
- `World.ActivateRoom(AbstractRoom abstractRoom)`: gọi `abstractRoom.RealizeRoom(this, game)` tạo đối tượng `Room` mới và đưa `RoomPreparer` vào `loadingRooms`.

### 3.3. `AbstractRoom`

- Chứa danh sách thực thể trừu tượng: `entities` (`List<AbstractWorldEntity>`), `creatures` (`List<AbstractCreature>`), `entitiesInDens`, và ma trận `quantifiedCreatures[nodeIdx, creatureIdx]`.
- `nodes` (`AbstractRoomNode[]`) phân loại theo `AbstractRoomNode.Type`: `Exit` (`exits`), `Den` (`dens`), `RegionTransportation` (`regionTransportations`), `SideExit`/`SkyExit`/`SeaExit` (`borderExits`), `BatHive` (`batHives`), `GarbageHoles` (`garbageHoles`).
- `roomAttractions[]` & `namedRoomAttractions` (`CreatureRoomAttraction`: `Neutral`, `Forbidden`, `Avoid`, `Like`, `Stay`) điều phối AI di cư toàn vùng.
- Tag đặc biệt trong `AddTag(string)`: `"PERF_HEAVY"` → `singleRealizedRoom = true`; `"ARENA"` (MSC) → `isBattleArena = true` + `singleRealizedRoom = true`; `"NOTRACKERS"` (MMF) → `NOTRACKERS = true`; `"ANCIENTSHELTER"` → `isAncientShelter = true`; `"SCAVOUTPOST"`, `"SCAVTRADER"`.
- `FileName => altFileName ?? name`: luôn dùng `FileName` khi tra file phòng để tôn trọng `REPLACEROOM`.

---

## 4. `RoomRealizer`, `RoomPreparer` & `Room` Runtime Lifecycle

### 4.1. `RoomRealizer` — Stream & Abstractize Phòng theo Ngân sách Hiệu năng

- Ngân sách mặc định: `private float performanceBudget = 1500f;`.
- Luôn bám theo `followCreature = world.game.cameras[0].followAbstractCreature`.
- Khi `followCreature` đổi phòng: gọi `RemoveNotVisitedRooms()`, lập tức `RealizeAndTrackRoom(followCreature.Room, actuallyEntering: true)`, tăng `roomChangesSinceVisited` ở các phòng khác.
- Dự đoán phòng kế tiếp:
  - Tính khoảng cách đến từng exit (`aimap.ExitDistanceForCreatureAndCheckNeighbours + FloatDist`) để chọn `probableNextRoom` (gần nhất) và `improbableNextRoom` (xa nhất).
  - Tự động **pre-realize** `probableNextRoom` nếu đủ ngân sách (hoặc giải phóng phòng cũ qua `IfPossibleReleasePerformance`).
  - Nếu tổng tải `< performanceBudget / 2f`, chọn ngẫu nhiên 1 phòng kề và pre-realize sau 40 tick liên tiếp (`realizeNeighborCandidates`).
- Khi tải vượt ngưỡng:
  - `> performanceBudget / 4f`: `CheckForAndDeleteDistantRooms()` xóa các phòng cách `followCreature.Room` & `probableNextRoom` ≥ 2 bước.
  - `> performanceBudget`: `ShaveDownPerformanceTo(...)` chọn phòng có `DeletionFactor() = timeSinceVisited / 2400f + roomChangesSinceVisited + (hasBeenVisited ? 0 : 24000f)` cao nhất để `KillRoom(...)` (`Abstractize`).
- Chống giật lặp: phòng vừa abstractize vào `recentlyAbstractedRooms` với cooldown **80 tick** (2 giây).

### 4.2. `RoomPreparer` — Chuẩn bị Geometry, Shortcut & AI Map bất đồng bộ

1. **Constructor (Main Thread)**: tìm file `.txt` qua `WorldLoader.FindRoomFile(WorldLoader.RoomNameManipulator(room.abstractRoom.FileName, room.game), false, ".txt")` → đọc toàn bộ dòng → gọi `room.LoadFromDataString(array)` → trích `aiHeatMapsData = array[10]` (nếu `loadAiHeatMaps`) → tạo `new ShortcutMapper(room)`.
2. **Worker Thread (`UpdateThread`, trạng thái `status = 0..5`)**:
   - `status 0`: chạy `scMapper.Update()` cho đến khi xong → bật `requestShortcutsReady = true` → **Main Thread** gọi `room.ShortCutsReady()`.
   - `status 1`: chạy `aiMapper.Update()` → gán `room.aimap = aiMapper.ReturnAIMap()`.
   - `status 2`: nếu có dữ liệu baked (`loadAiHeatMaps`), giải nén ngay bằng `RoomPreprocessor.DecompressStringToAImaps(aiHeatMapsData, room.aimap)` rồi nhảy thẳng sang `status 4`; ngược lại khởi tạo `new AIdataPreprocessor(room.aimap, falseBake)` (`status 3`).
   - `status 4`: bật `requestReadyForAI = true` → **Main Thread** gọi `room.ReadyForAI()`.
   - `status 5`: `threadFinished = true` → `done = true`.

### 4.3. `Room` — Giải mã Level `.txt`, `Loaded()` & Vòng lặp `Room.Update()`

#### Cấu trúc dữ liệu `.txt` trong `Room.LoadFromDataString(string[] lines)`

| Dòng (`lines[i]`) | Định dạng thực tế | Trường gán trên `Room` |
|---|---|---|
| `lines[1]` | `<Width>*<Height>\|<waterLevel>\|<waterInFront>` | `Width`, `Height`, `water`, `defaultWaterLevel`, `floatWaterLevel`, `waterInFrontOfTerrain` |
| `lines[2]` | `<lightAngleX>*<lightAngleY>\|...` | `lightAngle` (`Vector2`) |
| `lines[3]` | `<x0>,<y0>\|<x1>,<y1>\|...` | `cameraPositions[]` với `y = -(800f - Height * 20f + rawY)` |
| `lines[5]` | `<type>,<x>,<y>\|...` (`0`=Rock, `1`=Spear) | Spawn `AbstractPhysicalObject`/`AbstractSpear` khi `firstTimeRealized` (xác suất `0.75` Rock, `0.60` Spear) |
| `lines[10]` | Chuỗi nén AI heatmaps | `RoomPreparer.aiHeatMapsData` |
| `lines[11]` | Luồng ô theo **cột** (`x: 0→W-1`, `y: H-1→0`), phân tách `\|`, mỗi ô `<TerrainType>[,flag...]` | `Tiles[x, y]` (`Tile.TerrainType`: `0=Air, 1=Solid, 2=Slope, 3=Floor, 4=ShortcutEntrance`) |

**Bảng giải mã các flag trong `lines[11]` (`array6[n]`):**
`1` = `verticalBeam`, `2` = `horizontalBeam`, `3` = `shortCut=1` (đường ống), `4` = `shortCut=2` (lối ra phòng), `5` = `shortCut=3` (hang sinh vật), `6` = `wallbehind`, `7` = `hive` (tổ batfly), `8` = thác nước (`waterFall`), `9` = `shortCut=4` (RegionTransportation), `10` = `garbageHole`, `11` = `wormGrass`, `12` = `shortCut=5` (NPC/Scavenger transportation).

#### Trình tự khởi tạo & cập nhật của `Room`
- **`Room.Loaded()`**: gọi `LoadTerrainCurve()`, tạo `Water` (`AddWater()`), `LocustSystem` (Watcher nếu có `PlacedObject.Type.LocustCloud`), tạo `ShelterDoor` (nếu `abstractRoom.shelter`) hoặc `ElectricGate`/`WaterGate` (kiểm tra tên phòng trong `World/Gates/Egates.txt`), sinh các object từ `roomSettings.placedObjects`, `roomSettings.effects`, `roomSettings.triggers`, và `RoomSpecificScript`.
- **`Room.Update()`** (mỗi tick 40 TPS):
  1. Tăng `ticker`, cập nhật gió (`UpdateWindDirection`), `waterObject.Update()`, `socialEventRecognizer.Update()`, `UpdateSentientRotEffect()` *(Watcher)*, `DustStormIntensity`, `shortcutsBlinking`, `fliesRoomAi`, `abstractRoom.UpdateCreaturesInDens(1)`.
  2. Duyệt ngược `updateList` (`Count - 1` → `0`):
     - Nếu `slatedForDeletetion || room != this` → `CleanOutObjectNotInThisRoom(obj)`.
     - Nếu không bị pause (hoặc implement `IRunDuringDialog`) và `!ShouldBeDeferred(obj)` → gọi `obj.Update(game.evenUpdate)`.
     - Nếu là `PhysicalObject` → gọi `graphicsModule.Update()` và `GraphicsModuleUpdated(actuallyViewed, game.evenUpdate)`.
  3. Áp dụng hiệu ứng `DLCSharedEnums.RoomEffectType.RoomWrap` (nếu có) và `chunkGlue`.
  4. **Va chạm vật lý giữa các `PhysicalObject`**: duyệt `physicalObjects[1]` và `physicalObjects[2]` (mảng gồm **3 collision layer**: `0` = không va chạm lẫn nhau như đạn/vật phẩm nằm yên, `1` = sinh vật & vật thể chính, `2` = lớp phụ).

---

## 5. `RoomSettings`, `PlacedObject` & `RoomCamera`

### 5.1. `RoomSettings` & `PlacedObject`

- `RoomSettings` hỗ trợ kế thừa từ template của `Region` (`region.roomSettingsTemplates[]`, `parent`, `template`).
- `RoomSettings.Load(SlugcatStats.Timeline timelinePoint)` *(bản nhận `SlugcatStats.Name` đã `[Obsolete]`)* đọc các cặp `Key: Value`: `DangerType`, `CeilingDrips`, `RainIntensity`, `RumbleIntensity`, sóng nước (`WaveSpeed/Length/Amplitude`), `Clouds`, `Grime`, `BkgDroneVolume`, `Palette`, `EffectColorA`, `EffectColorB`, `FadePalette`, `Effects` (**79** `RoomSettings.RoomEffect.Type` gốc + DLC), `PlacedObjects` (**158** `PlacedObject.Type` gốc + DLC), `AmbientSounds`, `Triggers`, `RoomSpecificScriptActive`, `WetTerrain`, cùng các thông số **Watcher terrain/light mới**: `WaterReflectionAlpha`, `TerrainLight`, `TerrainStainAmount`, `TerrainStainBrightness`, `TerrainStainHeight`, `TerrainWaves`, `TerrainEdgeRadius`.
- Mỗi `PlacedObject` giữ `public Type type`, `public Vector2 pos`, `public ResizableObjectData/Data data`, `public bool active`. Khi `Room.Loaded()` chạy, switch theo `placedObject.type` để khởi tạo thực thể hoặc hiệu ứng tương ứng.

### 5.2. `RoomCamera` — 15 SpriteLayers, `SpriteLeaser` & Palette/Shader Pipeline

`RoomCamera` quản lý viewport `1400×800` (render vào Futile `stage`), tiền nạp ảnh phòng (`preLoadedTexture`, `preLoadedWarpTexture`), và cập nhật toàn bộ `IDrawable` qua danh sách `spriteLeasers`.

#### Bảng chính xác 15 `SpriteLayers` trong `RoomCamera` (`v1.11.8`, từ sau ra trước)

| Index | Tên Layer (`ReturnFContainer`) | Vai trò thực tế |
|---:|---|---|
| `0` | `"Shadows"` | Bóng đổ nền |
| `1` | `"BackgroundShortcuts"` | Đường ống shortcut chìm |
| `2` | `"Background"` | Phông nền xa (`backgroundGraphic`, shader `"Background"`) |
| `3` | `"Midground"` | Lớp trung cảnh |
| `4` | `"Items"` | Vật phẩm, sinh vật nhỏ |
| `5` | `"Foreground"` | Địa hình chính (`levelGraphic`, `LevelTexture`), đa số sinh vật |
| `6` | `"Sand"` | **MỚI ở Watcher** — Lớp cát / hiệu ứng bão cát |
| `7` | `"ForegroundLights"` | Nguồn sáng lớp trước (`LightSource`) |
| `8` | `"Shortcuts"` | Mạng ống & đèn nhấp nháy (`ShortcutGraphics`) |
| `9` | `"Water"` | Mặt nước & khúc xạ |
| `10` | `"GrabShaders"` | Các shader đọc GrabPass (sóng nhiệt, bóp méo...) |
| `11` | `"Bloom"` | Ánh sáng bloom toàn màn hình |
| `12` | `"WarpPoint"` | **MỚI ở Watcher** — Hiệu ứng cổng dịch chuyển Ripple/WarpPoint |
| `13` | `"HUD"` | HUD chính (food, karma, map) |
| `14` | `"HUD2"` | HUD lớp trên cùng (thông báo, overlay) |

- **Hệ thống Palette & RenderTextures**:
  - `paletteTexture`: `Texture2D(32, 8, ARGB32, Point, Clamp)` tổng hợp từ `paletteA`, `paletteB` (`paletteBlend`), `ghostFadeTex` (palette 32), `rotFadeTex` (mặc định `rotPalette = 466`), và `allEffectColorsTexture` (`40×4` từ `palettes/effectColors.png`).
  - Các `RenderTexture` toàn cục cấp cho shader: `SnowTexture` (`1400×800`, `_SnowTex`), `lightmap` (`1400×800` `R8`, `_Lightmap` qua `ApproximateLightmap()`), `warpPointHoldFrame` (`_WarpPointHoldFrame` — Watcher dùng để đóng băng khung hình chuyển cảnh warp!).
  - Trong `SpriteLeaser` constructor: sau khi gọi `InitiateSprites` và `ApplyPalette`, nếu `rCam.rippleData != null`, Watcher tự gọi `CosmeticRipple.ReplaceBasicShader(sprites)` để đổi shader sang biến thể hỗ trợ Ripple!

---

## 6. `RegionGate` & `ShelterDoor` — Chuyển Vùng và Kết Thúc Chu Kỳ

### 6.1. `RegionGate` (`WaterGate` & `ElectricGate`)

- **Phân loại tự động**: `Room.Loaded()` kiểm tra tên phòng trong `World/Gates/Egates.txt` → khớp thì tạo `ElectricGate`, ngược lại tạo `WaterGate`.
- **Yêu cầu Karma**: đọc `World/Gates/locks.txt` dạng `GATE_XX_YY : <leftReq> : <rightReq>` vào `karmaRequirements[0..1]` (`GateRequirement`: `OneKarma..FiveKarma`, `DemoLock`, thêm MSC `RoboLock`, `OELock`), rồi gọi `customKarmaGateRequirements()`.
- **Cảnh báo Watcher trong `RegionGate.MeetRequirement`**:
  ```csharp
  if (player.maxRippleLevel >= 1f) return false;
  ```
  Khi Watcher đã đạt `maxRippleLevel >= 1f`, mọi Karma Gate tiêu chuẩn **từ chối mở**!
- **Máy trạng thái `RegionGate.Mode`**:
  `MiddleClosed` (chờ người chơi đứng yên > 60 tick ở vùng 1 hoặc 2, đạt `MeetRequirement` & `EnergyEnoughToOpen`) → `ClosingAirLock` (đóng cửa ngoài, gọi `overWorld.GateRequestsSwitchInitiation(this)`, đặt `waitingForWorldLoader = true`) → `Waiting` (chờ `washingCounter > 400` **và** `!waitingForWorldLoader` từ callback `NewWorldLoaded(Room)`) → `OpeningMiddle` → `MiddleOpen` (chờ `AllPlayersThroughToOtherSide()`) → `ClosingMiddle` → `OpeningSide` → `Closed` (`dontOpen = true`). *(Nếu phòng có hiệu ứng `FakeGate > 0f`, cổng vào thẳng `Mode.Broken` với cả 3 cửa mở sẵn.)*

### 6.2. `ShelterDoor`

- Hỗ trợ 2 kiểu kiến trúc: shelter thường (`isAncient == false`, 42 sprites gồm cog/piston/plug/segment/cylinder/cover/pump/flap, đóng gạch tile bằng `closeTiles[]`) và Ancient Shelter (`isAncient == true`, dùng 2 `Door` + `DoorGraphic` tương tự gate).
- Đầu chu kỳ: tự mở cửa theo `Mathf.InverseLerp(initialWait + openUpTicks, initialWait, timer)` (hỗ trợ cả `rainCycle.preTimer` khi bật `PrecycleModule`). Trong `openTime < 400`, tự động làm choáng (`Stun(20)`) các sinh vật thù địch chưa thân thiện (`socialMemory.like < 0.5f`).
- Khi người chơi ngủ: gọi `ShelterDoor.Close()` → kiểm tra điều kiện Co-op (`ReadyForWinJolly` / `ReadyForStarveJolly`), ghi nhận `miscProgressionData.regionsVisited[region]`, đặt `closeSpeed = 0.003125f` (320 tick = 8 giây để đóng hoàn toàn).
- Khi `closedFac == 1f && closeSpeed > 0f` → gọi **`DoorClosed()`**:
  - Nếu mọi người chơi còn sống → gọi **`room.game.Win(malnourished, fromWarpPoint: false)`** (lưu ý tham số thứ 2 `fromWarpPoint` mới thêm ở Watcher!).
  - Ngược lại → `room.game.GoToDeathScreen()`.

---

## 7. Bảng Hook Points trọng yếu (World / Region / Room)

| Mục tiêu Mod | Hook đề xuất (`On.*` / `IL.*`) | Lưu ý kỹ thuật `v1.11.8` |
|---|---|---|
| **Thêm điều kiện `{...}` tùy chỉnh trong `world_XX.txt`** | `WorldLoader.Preprocessing.preprocessorConditions.Add(...)` | Không cần hook IL! Chỉ cần thêm delegate `PreprocessorCondition` trong `OnModsInit`. |
| **Chèn/sửa danh sách phòng hoặc spawner lúc nạp region** | `On.WorldLoader.ctor_RainWorldGame_Name_Timeline_bool_string_Region_SetupValues` hoặc `On.WorldLoader.MappingRooms` | Luôn hook overload có **`SlugcatStats.Timeline`**! Nhớ `WorldLoader` chạy `UpdateThread` trên background thread — tránh gọi Unity API không thread-safe trong `MappingRooms`/`FindingCreatures`. |
| **Chèn `PlacedObject` tùy chỉnh vào phòng** | `On.Room.Loaded` + `On.PlacedObject.GenerateEmptyData` | Trong `Room.Loaded`, duyệt `self.roomSettings.placedObjects` cho `MyPlacedObjectType` và gọi `self.AddObject(...)`. |
| **Thêm hiệu ứng thời tiết/môi trường (`RoomEffect`)** | `On.Room.Loaded` / `On.Room.Update` | Kiểm tra `self.roomSettings.GetEffectAmount(MyEffectType) > 0f`. |
| **Tùy biến yêu cầu mở Karma Gate** | `On.RegionGate.customKarmaGateRequirements` hoặc manual `new MonoMod.RuntimeDetour.Hook(typeof(RegionGate).GetProperty(nameof(RegionGate.MeetRequirement)).GetGetMethod(), ...)` | `customKarmaGateRequirements()` chạy ngay cuối constructor `RegionGate` sau khi đọc `locks.txt`. *(Lưu ý: `HOOKS-Assembly-CSharp.dll` không sinh event `On.*` cho C# property getter/setter — không có `On.RegionGate.get_MeetRequirement`!)* |
| **Thay đổi logic đóng shelter / save cycle** | `On.ShelterDoor.Close`, `On.ShelterDoor.DoorClosed`, `On.RainWorldGame.Win` | `RainWorldGame.Win` có chữ ký `Win(bool malnourished, bool fromWarpPoint)` ở `v1.11.8`! |
| **Sửa màu Palette / Shader toàn màn hình** | `On.RoomCamera.ApplyPalette`, `On.RoomCamera.ChangeRoom`, `On.RoomCamera.DrawUpdate` | Chú ý 15 `SpriteLayers` (đã có `"Sand"` và `"WarpPoint"`). |
| **Ngăn phòng bị abstractize sớm** | `On.RoomRealizer.CanAbstractizeRoom` | Trả về `false` cho phòng chứa cơ chế đặc biệt không thể abstractize. |
