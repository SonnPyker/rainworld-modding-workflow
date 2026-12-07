# 01 — Vòng lặp Game & Pipeline Nạp Mod (Rain World `v1.11.8`)

> Tài liệu này được xây dựng hoàn toàn từ phân tích tĩnh (read-only) bằng **REA (`rea inspect-managed-artifact`, `rea inspect-managed-members`, `rea project-managed-application-graph`)** kết hợp decompile CIL bằng `ilspycmd` trên bản cài đặt thực tế tại `d:\Game\Rain-World-AnkerGames\Rain World\`.

---

## 1. Thông tin phiên bản & Artifacts đã xác minh

### 1.1. Môi trường thực thi & phiên bản

| Thành phần | Giá trị xác minh | Nguồn bằng chứng |
|---|---|---|
| **Game Version** | `v1.11.8` (`worldVersion` đọc từ `World/worldVersion.txt`, `RainWorld.gameVersion = 2`) | `RainWorld_Data/StreamingAssets/GameVersion.txt`, literal `"v1.11.8"` trong `RainWorld.Start()` & `ModManager.Mod.TargetedPath` |
| **Unity Engine** | `Unity v2020.3.45.6687953` (`Win64`, MonoBleedingEdge) | `BepInEx/LogOutput.log`, `RainWorld.exe` |
| **CLR / Metadata** | `v4.0.30319` (`Supports SRE: True`, `AnyCPU`, `il-only`) | REA `inspect-managed-artifact` |
| **BepInEx** | `5.4.17.0` (chạy qua `winhttp.dll` + `doorstop_config.ini`) | `BepInEx/core/BepInEx.dll`, `BepInEx/LogOutput.log` |
| **Preloader Patchers (4)** | `BepInEx.Preloader 5.4.17.0`, `BepInEx.MonoMod.Loader 1.0.0.0`, `BepInEx.MultiFolderLoader 1.3.1.0`, `Dragons.PublicDragon 1.0.0.0` | `BepInEx/patchers/*.dll`, `BepInEx/LogOutput.log` |
| **HookGen / Detour** | `HOOKS-Assembly-CSharp.dll` (`BepInEx/plugins/`), `MonoMod.RuntimeDetour@21.11.1.1`, `0Harmony.dll` / `0Harmony20.dll` | REA `inspect-managed-artifact` |
| **DLC Minimum Versions** | `downpour: "1.9.16"`, `watcher: "0.0.0"` | `RainWorld_Data/StreamingAssets/dlcminver.json` |

### 1.2. Các mod/DLC tích hợp sẵn (`StreamingAssets/mods/`)

| Mod ID (`modinfo.json`) | Tên | Version | `requirements` / `priorities` | Cờ `ModManager` |
|---|---|---|---|---|
| `rwremix` | Rain World Remix | `1.9.15b` | — | `ModManager.MMF` |
| `moreslugcats` | More Slugcats Expansion | `1.11.0` (`hide_version: true`) | `requirements: ["rwremix"]` | `ModManager.MSC` |
| `watcher` | The Watcher | `1.5` (`checksum_override_version: true`) | `priorities: ["moreslugcats"]` | `ModManager.Watcher` |
| `jollycoop` | Jolly Co-op | *(trống)* | — | `ModManager.JollyCoop` |
| `expedition` | Expedition | *(trống)* | — | `ModManager.Expedition` |
| `devtools` | Dev Tools | *(trống)* | — | `ModManager.DevTools` |
| `versioning` | *(thư mục nội bộ — bị bỏ qua trong `LoadModFromJson`)* | — | — | — |

### 1.3. Bảng nhận dạng nhị phân quản lý (REA Static Evidence)

| Assembly | Byte Length | SHA-256 | Module MVID | TypeDef / MethodDef / Field | REA Evidence ID |
|---|---:|---|---|---|---|
| `RainWorld_Data/Managed/Assembly-CSharp.dll` | 9,064,960 | `b6be1d4e18ce219d21091b51564cb6a11c1e4106b41de903eb8e58849cb16fdb` | `90dcf104-fbdf-4d42-b147-5089d56af681` | `3,575` / `25,420` / `27,253` | `ev_3b20f1dd6ad1c7bad0ace831d99ff0b05c9d3a4f484cc0115eb23361cbc43645` |
| `BepInEx/utils/PUBLIC-Assembly-CSharp.dll` | 9,047,552 | `b29894e5e21e7d03b9675f8a9b861f7b4313171b91459a745a54ada97ed65f55` | `90dcf104-fbdf-4d42-b147-5089d56af681` | *(bản publicized cùng MVID)* | `ev_22cb663d2cea8808434973a6c7bd46ebb39c2d2aae90f8dba8d7541a4c1aabcd` |
| `RainWorld_Data/Managed/Assembly-CSharp-firstpass.dll` | 206,848 | `7180da54e10bcff9e068d04fc067f5a5225029d147120df24814dab909b442db` | `3fd23271-c42d-4f3d-89e9-b91fd8a06f0a` | `200` / `1,229` / `844` | `ev_0c1d7a8187c108c2fda0dfc1e0fb49006b932fb2b03a3a3eedb1227ceab1c71e` |
| `BepInEx/plugins/HOOKS-Assembly-CSharp.dll` | 14,526,464 | `233bf3687919f125d248c75909c6795d82cbfe8e823dfaf1205ebc84473351ef` | *(xem bundle)* | `45,867` / `236,568` / — | `ev_6df665977ad0bbae7ef91ed663a481291924e594bae4cf8a4c9a8dad3333a51f` |
| `BepInEx/patchers/BepInEx.MultiFolderLoader.dll` | 17,920 | `c0d96bd8b815044ff91cfc9072db11a7a9b137c7638137edbeb1df16658b69bb` | `d1e8eedb-9b7b-4f93-a31f-8bfe4be90acb` | — | `ev_38d27fb01fa029030a474640e270a401fd281a29d2db1ccf36848f9fa05404a7` |
| `BepInEx/patchers/Dragons.PublicDragon.dll` | 12,288 | `1b14293463f38b82a8b7b7cfd89a069ce929ba4dfe67b00ca7f77a5cc290a03a` | `3528f6ce-8fdd-42d3-a063-bbe0d57ae021` | — | `ev_f9aaa8d0c418e13f48f477bcea1508a67958428f6635254494f68660dfce46f7` |

> **REA Member & Application Graph Evidence (Nhóm lõi Game Loop & Mod Pipeline):**
> - `rea inspect-managed-members` trên `RainWorld`, `ProcessManager`, `MainLoopProcess`, `ModManager`, `AssetManager`, `MachineConnector`: Evidence ID `ev_8bb124e6440b80901856c9ca90bab39aab8ecece5c06987aff977014f40d64c3` (`6` types, `255` fields, `196` methods, `507` member_refs, `4,160` call_edges, `2,768` field_accesses, `1,113` user_strings, `0` unresolved).
> - `rea project-managed-application-graph`: Evidence ID `ev_6634c5044ea5fb815828a09c4f3100406268e01b919c9a7a59733c935cd2cc57` (`460` nodes, `1,243` edges).

**Lưu ý về `Assembly-CSharp-firstpass.dll`:** Chứa tầng tiện ích nền của Akupara Games (`AGCore`, `AGGameLoadManager`, `AGLog<T>`, `Texture2D_AG`, `ExtraExtentions`), framework đa nền tảng `Kittehface.Framework20` (19 types), `Kittehface.Build` (22 types), `AssetBundles` (12 types) và SDK EOS (`PlayEveryWare.EpicOnlineServices`). **Không** chứa logic gameplay hay mod pipeline.

---

## 2. Quy trình khởi động: Doorstop → BepInEx → Unity `RainWorld`

### 2.1. Tầng Preloader & Publicizer (`doorstop_config.ini`)

Khi chạy `RainWorld.exe`, `winhttp.dll` (UnityDoorstop) đọc `doorstop_config.ini`:
- `[UnityDoorstop] targetAssembly=BepInEx\core\BepInEx.Preloader.dll`
- `[MultiFolderLoader]`:
  - `baseDir=RainWorld_Data/StreamingAssets/mods`
  - `enabledModsListPath=RainWorld_Data/StreamingAssets/enabledMods.txt`
  - `whiteListPath=RainWorld_Data/StreamingAssets`
  - `enabledVersionPath=RainWorld_Data/StreamingAssets/enabledModsVersion.txt`
  - `gameVersionPath=RainWorld_Data/StreamingAssets/GameVersion.txt`

4 patcher chạy theo thứ tự trước khi Unity khởi tạo scene:
1. **`BepInEx.Preloader`**: Chuẩn bị chuỗi tải plugin và patch `UnityEngine.CoreModule` để gọi `BepInEx.Chainloader`.
2. **`BepInEx.MultiFolderLoader`**: Kiểm tra `GameVersion.txt` so với `enabledModsVersion.txt` (nếu lệch phiên bản sẽ xóa danh sách mod đang bật để tránh crash sau update), đọc `enabledMods.txt`, chỉ nạp `patchers/` và `plugins/` từ các mod đang bật (ưu tiên thư mục con `v1.11.8/` → `newest/` → gốc mod).
3. **`Dragons.PublicDragon.Patcher`**: Sử dụng `Mono.Cecil` để tiêm trực tiếp vào **từng assembly plugin mod** được nạp:
   - `System.Runtime.CompilerServices.IgnoresAccessChecksToAttribute("Assembly-CSharp")`
   - `[module: UnverifiableCode]`
   - `[assembly: SecurityPermission(SecurityAction.RequestMinimum, SkipVerification = true)]`
   - Điều này cho phép mod biên dịch trực tiếp với `BepInEx/utils/PUBLIC-Assembly-CSharp.dll` và truy cập mọi field/method `private`/`internal` mà không văng `MethodAccessException`/`FieldAccessException` lúc runtime.
4. **`BepInEx.MonoMod.Loader`**: Nạp các bản patch MonoMod từ `BepInEx/monomod/` và từ mod (nếu có).
5. **`BepInEx.Chainloader`**: Khởi tạo `BaseUnityPlugin.Awake()` / `OnEnable()` của các mod DLL (lúc này `RainWorld.Awake()` **chưa chạy**, `ExtEnum` và `StaticWorld` **chưa khởi tạo**!).

> **Điểm cốt lõi về kiến trúc:** Bản thân `Assembly-CSharp.dll` tham chiếu trực tiếp `HOOKS-Assembly-CSharp` và `MonoMod.RuntimeDetour@21.11.1.1`. Vì vậy mọi mod C# đều có sẵn đầy đủ `On.*` và `IL.*` ngay khi `BaseUnityPlugin.OnEnable()` chạy, không cần cài thêm HookGen rời.

---

## 3. Vòng đời `RainWorld` (MonoBehaviour gốc)

### 3.1. Các phương thức & trường quan trọng trong `RainWorld`

| Thành phần | Chữ ký chính xác | Vai trò thực tế trong bytecode |
|---|---|---|
| `Custom.rainWorld` | `public static RainWorld rainWorld` | Singleton toàn cục gán ngay đầu `RainWorld.Awake()` |
| `Awake()` | `private void Awake()` | Thiết lập `CultureInfo` = `en-US`, xóa `exceptionLog.txt` & `consoleLog.txt`, đăng ký `Application.logMessageReceivedThreaded += HandleLog`, khởi tạo danh sách mặc định `MultiplayerUnlocks.CreatureUnlockList` / `ItemUnlockList`, cấu hình Rewired (`maxJoysticksPerPlayer = 99`, `autoAssignJoysticks = false`) |
| `Start()` | `private void Start()` | Lưu `MainThread = Thread.CurrentThread`, gọi `AOC.Initialize()`, `Custom.InitializeRootFolderDirectory()`, `DLCCheck()`, ghi cứng `"v1.11.8"` ra `StreamingAssets/GameVersion.txt`, đăng ký sự kiện `Platform`/`ReInput`/`Profiles`/`Achievements`, khởi tạo `Futile.instance.Init(futileParams)` (độ phân giải chuẩn `1366f`, `origin = (0,0)`) |
| `Update()` | `private void Update()` | Chờ `UserInput.initialized` để tạo `options` & `inGameTranslator`; khi `options.optionsLoaded && !started`, chạy khởi động một lần (xem luồng dưới); mỗi frame gọi `progression.Update()`, `processManager.Update(Time.deltaTime)`, kiểm tra `LoadModResourcesCheck` để gọi `LoadModResources()` |
| `ProcessManagerInitializsation()` | `public void ProcessManagerInitializsation()` *(chú ý lỗi chính tả gốc `zsa`!)* | Nạp toàn bộ `RainWorld.Shaders` (`Dictionary<string, FShader>`) bao gồm các biến thể Watcher (`ripple_both_sides`, `ripple_other_side`, `custom_depth`), sau đó tạo `processManager = new ProcessManager(this)` |
| `LoadResources()` / `UnloadResources()` | `public void LoadResources()` / `public void UnloadResources()` | Nạp/dỡ các Futile atlas gốc (`Atlases/rainWorld`, `uiSprites`, `shelterGate`, `regionGate`, `waterSprites`, `LightMask0`, `glyphs`...) và gọi `SetGlobalTextures()` (`_NoiseTex`, `UniNoise.png`, `energyRing.png`, `pAngle.png`, `sandnormals.png`, `_SlopedTerrainMask`) |
| `LoadModResources()` | `public void LoadModResources()` | Nạp Futile atlas của DLC khi `LoadModResourcesCheck == true`: `Atlases/uiSpritesMMF`, `Atlases/rainWorldMSC`, `Atlases/uiSpritesMSC`, `atlases/rainworldwatcher`, `atlases/uispriteswatcher`, `atlases/au_buildings`, `atlases/expedition`, `atlases/jollycoop` |
| `PreModsDisabledEnabled()` | `public void PreModsDisabledEnabled()` | Hook rỗng (empty stub) chạy trước khi vô hiệu hóa mod |
| `OnModsDisabled(...)` | `public void OnModsDisabled(ModManager.Mod[] newlyDisabledMods)` | Gọi `OnDisable(...)` và `UnregisterAllEnumExtensions()` cho các DLC vừa bị tắt (`DLCSharedEnums`, `MoreSlugcatsEnums`, `MMFEnums`, `JollyEnums`, `ExpeditionEnums`, `WatcherEnums`) |
| `PreModsInit()` | `public void PreModsInit()` | Gọi `MachineConnector._Initialize()` |
| `OnModsInit()` | `public void OnModsInit()` | Gọi `ExtEnumInitializer.InitTypes()`, sau đó lần lượt `RegisterAllEnumExtensions()` + `OnInit()` cho `DLCShared`, `MSC`, `MMF`, `JollyCoop`, `Expedition`, `Watcher`. **Điểm hook chuẩn số 1 của mọi mod C#!** |
| `PostModsInit()` | `public void PostModsInit()` | Gọi `Platform.BeginInitialUserDataRead()`, `MachineConnector._LoadAllConfigs()`, `inGameTranslator.LoadShortStrings()` |
| `OnModsEnabled(...)` | `public void OnModsEnabled(ModManager.Mod[] newlyEnabledMods)` | Hook rỗng gọi ở `finalizeModsStep == 4`, **sau** khi `PlayerProgression` đã tải lại xong |
| `PostModsDisabledEnabled()` | `public void PostModsDisabledEnabled()` | Hook rỗng gọi ngay sau `OnModsEnabled` |

### 3.2. Sơ đồ luồng khởi động & vòng lặp Mod Finalization

```mermaid
flowchart TD
    A["winhttp.dll (UnityDoorstop) + doorstop_config.ini"] --> B["BepInEx.Preloader -> MultiFolderLoader -> PublicDragon -> MonoMod.Loader"]
    B --> C["BepInEx.Chainloader: BaseUnityPlugin.Awake() / OnEnable()"]
    C --> D["RainWorld.Awake() -> RainWorld.Start()"]
    D --> E["RainWorld.Update(): chờ options.optionsLoaded"]
    E --> F["ModManager.RefreshModsLists(this)"]
    F --> G["LoadIndexMapsIntoMemory(worldVersion) + ProcessManagerInitializsation()"]
    G --> H["new ProcessManager(this) -> ProcessID.Initialization"]
    H --> I["InitializationScreen kích hoạt chuyển sang IntroRoll + Mod Finalization"]

    I --> S0["finalizeModsStep 0: ModManager.WrapModInitHooks()"]
    S0 --> S0a["UnloadResources -> LoadResources -> PreModsDisabledEnabled -> OnModsDisabled"]
    S0a --> S0b["PreModsInit -> OnModsInit -> PostModsInit -> CleanSlate()"]
    S0b --> S1["finalizeModsStep 1: BuildTokenCache (tối đa 6 threads nếu có recomputetokencache.txt)"]
    S1 --> S2["finalizeModsStep 2-3: Tải lại PlayerProgression (chờ progressionLoaded)"]
    S2 --> S4["finalizeModsStep 4: OnModsEnabled -> PostModsDisabledEnabled -> LoadModResourcesCheck = true"]
    S4 --> POST["PostSwitchMainProcess(processAfterModFinalization)"]
    POST --> LOOP["Frame tiếp theo: RainWorld.Update() -> LoadModResources() -> ProcessManager.Update(dt)"]
```

> **Cơ chế bảo vệ `ModManager.WrapModInitHooks()` (cực quan trọng!):**
> Trước khi chạy bước `finalizeModsStep == 0`, game dùng reflection đọc `HookEndpointManager.GetEndpoint(...).HookMap` để bọc mọi `On.RainWorld.*` delegate của mod (`UnloadResources`, `LoadResources`, `PreModsDisabledEnabled`, `OnModsDisabled`, `PreModsInit`, `OnModsInit`, `PostModsInit`). Nếu hook của một mod ném exception, `ModManager.ProblematicAssemblies` ghi lại assembly gây lỗi, `CheckInitIssues(onIssue)` sẽ hiện hộp thoại yêu cầu thoát game và tự động tắt mod đó. (Có thể bỏ qua cơ chế này khi debug bằng file trống `StreamingAssets/noinitwrap.txt`.)

---

## 4. `ProcessManager` & `MainLoopProcess` — Trái tim của vòng lặp 40 TPS

### 4.1. Fixed Timestep 40 FPS (`MainLoopProcess`)

Mọi màn hình trong game (`RainWorldGame`, `MainMenu`, `SleepAndDeathScreen`, `SlugcatSelectMenu`, `ModdingMenu`, `MusicPlayer`, `Dialog`...) đều kế thừa `public abstract class MainLoopProcess`:

```csharp
public abstract class MainLoopProcess
{
    public ProcessManager manager;
    public ProcessManager.ProcessID ID;
    public int framesPerSecond = 40;
    private float myTimeStacker;
    public bool processActive = true;
    public bool pauseProcessOnNextComplete;

    public virtual float TimeSpeedFac => (float)framesPerSecond / 40f;
    public virtual float FadeInTime => 0.45f;
    public virtual float InitialBlackSeconds => 0f;
    public virtual bool AllowDialogs => false;

    public virtual void RawUpdate(float dt);
    public virtual void Update();
    public virtual void GrafUpdate(float timeStacker);
    public virtual void ShutDownProcess();
    public virtual void PauseProcess();
    public virtual void ResumeProcess();
    public virtual void CommunicateWithUpcomingProcess(MainLoopProcess nextProcess);
}
```

Cơ chế tích lũy thời gian trong `MainLoopProcess.RawUpdate(float dt)`:
1. `myTimeStacker += dt * (float)framesPerSecond;` (mặc định `40` tick/giây — tức `1 tick = 25 ms`, nhưng các hiệu ứng như Mushroom làm giảm `framesPerSecond` hoặc nhân `TimeSpeedFac`).
2. Vòng lặp `while (myTimeStacker > 1f)`:
   - Gọi `Update()` (chạy 1 tick logic/vật lý cố định).
   - `myTimeStacker--`.
   - Bộ đếm chống giật/spiral-of-death: nếu `num > 2` (tức đã chạy **tối đa 3 tick** trong cùng một frame Unity), reset `myTimeStacker = 0f`.
   - Nếu vẫn còn tick kế tiếp (`myTimeStacker > 1f`), gọi `manager.rainWorld.RunRewiredUpdate()` để tránh mất input giữa các tick dồn.
3. Gọi `GrafUpdate(myTimeStacker)` với `timeStacker ∈ [0, 1]` để nội suy vị trí đồ họa (`Vector2.Lerp(lastPos, pos, timeStacker)`), giúp render mượt ở 60/144/240 Hz dù physics chạy ở 40 Hz.

### 4.2. Quản lý chuyển cảnh & Side Processes (`ProcessManager`)

Mỗi frame, `ProcessManager.Update(float deltaTime)` thực hiện theo đúng thứ tự:
1. Giải phóng hàng đợi `_showDialogQueue` (khi `fontHasBeenLoaded && !IsSwitchingProcesses()`) và `_processSwitchQueue` (khi `!IsRunningAnyDialog`).
2. Khởi chạy `MusicPlayer` (nếu `options.musicVolume > 0f`) hoặc `ThreatDetermination` dự phòng (`fallbackThreatDetermination` khi `MMF.cfgThreatMusicPulse`).
3. Cập nhật shader clock toàn cục: `shadersTime += deltaTime * currentMainLoop.TimeSpeedFac`, `Shader.SetGlobalFloat(RainWorld.ShadPropRain, shadersTime / 5f)`.
4. Gọi `currentMainLoop.RawUpdate(deltaTime)`.
5. Duyệt tuần tự `sideProcesses[j].RawUpdate(deltaTime)` (`RainWorldSteamManager`, `MusicPlayer`, `MenuMicrophone`, `Dialog` đang hiển thị).
6. Gọi `soundLoader.Update()`.
7. Chạy máy trạng thái `finalizeModsStep` (0 → 4) nếu đang áp dụng/khởi tạo mod.
8. Cập nhật hiệu ứng mờ màn hình (`fadeToBlack`, `fadeSprite` dùng shader `"EdgeFade"`):
   - Khi `upcomingProcess != null`: tăng `fadeToBlack += deltaTime / blackFadeTime`. Đạt `1f` (và không có dialog / không bận lưu save `rainWorld.progression.SaveDataBusy`) → gọi `PreSwitchMainProcess(upcomingProcess)` → chuyển sang giai đoạn `processAfterModFinalization` → sau khi `modFinalizationDone == true` gọi `PostSwitchMainProcess(processAfterModFinalization)` → gọi `oldProcess.CommunicateWithUpcomingProcess(currentMainLoop)`.

**Tất cả `ProcessManager.ProcessID` (`ExtEnum<ProcessID>`) cốt lõi:**
`MainMenu`, `Game`, `SleepScreen`, `DeathScreen`, `StarveScreen`, `RegionSelect`, `OptionsMenu`, `MusicPlayer`, `GhostScreen`, `KarmaToMaxScreen`, `SlideShow`, `MenuMic`, `PauseMenu`, `FastTravelScreen`, `WarpFastTravelScreen` *(Watcher)*, `RegionsOverviewScreen`, `CustomEndGameScreen`, `InputSelect`, `TutorialControlsPage`, `SlugcatSelect`, `IntroRoll`, `Credits`, `ConsoleOptionsMenu`, `Dream`, `RainWorldSteamManager`, `MultiplayerMenu`, `MultiplayerResults`, `InputOptions`, `Statistics`, `Dialog`, `ModdingMenu`, `DemoModeEnd`, `Initialization`, `MonkActivity`, `BackupManager`.
*(Ngoài ra còn các ExtEnum mở rộng: `DLCSharedEnums.ProcessID.SpecialUnlock`, `MoreSlugcatsEnums.ProcessID.{RandomizedGame, DemoEnd, DatingSim, Collections, KarmaToMinScreen, VengeanceGhostScreen}`, `MMFEnums.ProcessID.{Tips, BackgroundOptions}`, `ExpeditionEnums.ProcessID.{ExpeditionMenu, ExpeditionGameOver, ExpeditionWinScreen, ExpeditionJukebox}`.)*

**Lưu ý khi chuyển Process trong `CleanSlate()` (`ProcessManager.CleanSlate()`):**
Chạy cuối `finalizeModsStep == 0` để reset sạch trạng thái: gọi `StaticWorld.InitStaticWorld()`, xóa `shortStrings`, tạo mới `SoundLoader`, gọi `progression.ReloadRegionsList()` & `progression.ReloadLocksList()`, `options.ReapplyUnrecognized()`. **Bất kỳ thay đổi nào trên `StaticWorld.creatureTemplates` nên móc sau `StaticWorld.InitStaticWorld` hoặc trong `OnModsInit` kết hợp hook `StaticWorld.InitStaticWorld`**, vì `CleanSlate()` chạy **sau** `OnModsInit()`!

---

## 5. `ModManager` & `AssetManager` — Nạp Mod, Độ Ưu Tiên, Merge/Modify & Phân giải Tài nguyên

### 5.1. Quét mod, Checksum & Thứ tự ưu tiên (`ModManager`)

Trong `ModManager.RefreshModsLists(RainWorld rainWorld)`:
1. Xóa sạch `ActiveMods`, `InstalledMods`, `FailedRequirementIds`, reset các cờ `MSC`, `MMF`, `DevTools`, `JollyCoop`, `CoopAvailable`, `Expedition`, `Watcher`.
2. Đọc tất cả thư mục con trong `StreamingAssets/mods/` (bỏ qua thư mục tên `"versioning"`) bằng `LoadModFromJson(rainWorld, basepath, modpath)`.
3. Nếu có Steam (`mySteamManager != null`), tiếp tục quét Steam Workshop (`GetSubscribedItems()` + `SteamUGC.GetItemInstallInfo`), đánh dấu `mod.workshopMod = true`. Trùng `id` thì ưu tiên bản đã nạp trước (local `StreamingAssets/mods/` thắng Workshop!).
4. Gọi `MachineConnector._RefreshOIs()`.
5. Áp `mod.loadOrder = rainWorld.options.modLoadOrder[mod.id]`, rồi kiểm tra đệ quy `requirements` (nếu thiếu dependency hoặc dependency nằm trong `FailedRequirementIds` → thêm vào `FailedRequirementIds`).
6. Kiểm tra phiên bản game: nếu `options.lastGameVersion != "v1.11.8"`, game tự động tắt mọi mod ngoài `PrePackagedModIDs`, ghi rỗng `enabledMods.txt` và đặt `GameVersionChangedOnThisLaunch = true`, sau đó ghi `"v1.11.8"` vào `enabledModsVersion.txt`.
7. Đưa các mod `enabled && !FailedRequirementIds.Contains(id)` vào `ActiveMods`, bật cờ DLC tương ứng (`MSC`, `Watcher`, `MMF`, `DevTools`, `JollyCoop`, `Expedition`), đặt `rainWorld.LoadModResourcesCheck = true`, và sắp xếp tăng dần theo `loadOrder`:
   ```csharp
   ActiveMods = ActiveMods.OrderBy((Mod o) => o.loadOrder).ToList();
   ```

**Các cờ module dùng chung (`ModManager` static properties):**
- `DLCShared`, `NewSlugcatsModule`, `TimelineModule`, `HypothermiaModule`, `PrecycleModule`: trả về `true` nếu `MSC || Watcher`.
- `ChallengeModule`: trả về `MSC`.
- `ModdingEnabled`: `ActiveMods.Count > 0`.
- `ModdedRegionsEnabled`: `true` nếu có ít nhất 1 active mod có thư mục `world/` (`mod.modifiesRegions == true`).

**Thư mục phân phiên bản bên trong một mod (`LoadModFromJson`):**
- `TargetedPath`: `<mod.path>/v1.11.8/` (`hasTargetedVersionFolder = true` nếu có file hoặc thư mục con khác `plugins`/`patchers`).
- `NewestPath`: `<mod.path>/newest/` (`hasNewestFolder = true` **chỉ khi** `!hasTargetedVersionFolder` và có nội dung ngoài `plugins`/`patchers`).
- **Checksum**: nếu `checksum_override_version == true` trong `modinfo.json` → dùng chuỗi `version`; ngược lại tính MD5 toàn thư mục qua `AssetManager.CreateDirectoryMd5`. Nếu `checksumChanged == true` khi bật mod, Remix sẽ kích hoạt tái tạo `mergedmods/`.

### 5.2. Pipeline `modify/` & `ModMerger` → `StreamingAssets/mergedmods/`

Khi người dùng bấm Apply trong Remix menu (hoặc checksum thay đổi), `ModManager.GenerateMergedMods(ModApplyer applyer, List<bool> pendingEnabled)` thực hiện:

```mermaid
flowchart LR
    A["Xóa sạch StreamingAssets/mergedmods/"] --> B["Duyệt ActiveMods theo loadOrder tăng dần"]
    B --> C["DeterminePaletteConflicts(modPath): tự dịch ID palette trùng +100"]
    C --> D["Quét tất cả *.txt trong TargetedPath -> NewestPath -> mod.path"]
    D --> E{"Đường dẫn bắt đầu bằng /modify/ ?"}
    E -- "Có (isModification = true)" --> F["Cắt bỏ tiền tố /modify/, parse chỉ thị vào PendingApply"]
    E -- "Không (isModification = false)" --> G["Đăng ký file ghi đè trực tiếp vào PendingApply"]
    F --> H["ExecutePendingMerge(applyer)"]
    G --> H
    H --> I["Ghi bản gốc / bản thay thế mới nhất ra mergedmods/"]
    I --> J["ApplyMerges() theo loại file (world_, _settings, map_, strings, properties, locks...)"]
    J --> K["ApplyModifications() theo dòng/regex/substring"]
    K --> L["Thực thi subApplies ([FILEDESTINATION]...[ENDFILEDESTINATION])"]
    L --> M["MapMerger.MergeWorldMaps(): ghép ảnh map_*.png & map_*.txt"]
```

#### Danh sách đầy đủ chỉ thị trong `modify/*.txt` (xác minh từ `PendingApply.CollectModifications`):

| Nhóm | Chỉ thị chính xác | Hành vi thực tế trong code |
|---|---|---|
| **Merge có cấu trúc** | `[MERGE]` ... `[ENDMERGE]` | Đưa các dòng vào `mergeLines`, sau đó `ApplyMerges()` chọn thuật toán ghép theo tên file (xem bảng dưới) |
| **Chuyển hướng file đích** | `[FILEDESTINATION]path1, path2` ... `[ENDFILEDESTINATION]` | Tạo `subApplies` nhắm đến các file đích tương đối (hoặc từ gốc `mergedmods` nếu bắt đầu bằng `\`) |
| **Thêm dòng** | `[ADD]text`, `[ADD_<lineIdx>]text` | `[ADD]` nối cuối file; `[ADD_N]` chèn trước dòng chỉ số `N` (0-based). Hỗ trợ `\n` thành `Environment.NewLine` |
| **Chọn mục tiêu tìm kiếm** | `[FIND]str`, `[FINDLINE]str`, `[FINDREGEX]pat`, `[FINDLINEREGEX]pat`, `[FINDLINESTART]str`, `[FINDLINEEND]str`, `[TARGETLINE]N` | `[FIND]`/`[FINDREGEX]` sửa theo **substring**; các `[FINDLINE*]` & `[TARGETLINE]` (1-based) sửa **cả dòng** |
| **Thao tác thay thế** | `[REPLACE]str`, `[ADDBEFORE]str`, `[ADDAFTER]str` (và dạng thứ tự `N`: `[REPLACE_N]`, `[ADDBEFORE_N]`, `[ADDAFTER_N]`) | Thay thế toàn bộ lần khớp (`occurrence == 0`) hoặc chỉ lần khớp thứ `N` (chú ý: với `[FIND]` + `N > 0`, code bọc regex `\b(...)\b`!) |

#### Các chiến lược `PendingApply.ApplyMerges()` theo tên file:

| Mẫu tên file (chữ thường) | Phương thức xử lý | Đặc tả ghép |
|---|---|---|
| `default alignments.txt`, `sounds.txt`, `locks.txt`, `properties.txt`, `properties-*.txt` | `MergeUniqueItemsUnordered` | Ghép khóa/mục duy nhất không phụ thuộc thứ tự |
| `mpmusic.txt`, `regions.txt`, `egates.txt` | `MergeUniqueLinesUnordered` | Ghép dòng duy nhất |
| `*world_*.txt` | `MergeWorldFiles` | Parse đầy đủ 4 block `CONDITIONAL LINKS` (`EXCLUSIVEROOM`, `HIDEROOM`, substitute — mod sau ghi đè xung đột cùng key), `ROOMS` (lấp ô `DISCONNECTED` trước khi thêm cổng mới!), `CREATURES` (hỗ trợ cả `(X-...)` excludeMode và `LINEAGE`), `BAT MIGRATION BLOCKAGES` |
| `*_settings.txt`, `*_settingstemplate_*`, `*_settings-*` | `MergeRoomSettings` | Gộp union (loại trùng) cho `Effects`, `PlacedObjects`, `AmbientSounds`, `Triggers`; tự động sửa lại số `Palette` / `FadePalette` theo `paletteRemapping` (tránh đụng ID palette giữa 2 mod — tự cộng `+100`!) |
| `*map_*.txt` (trừ `map_image_*.txt`) | `MapMerger.MergeMapFiles` | Gộp tọa độ room, `Connection:` và lên lịch ghép ảnh `map_*.png` |
| `*strings.txt` | `MergeShortStrings` | Giải mã tự động `InGameTranslator.EncryptDecryptFile` khi cần rồi gộp cặp khóa dịch |

> **Cảnh báo về mã hóa text:** Trong `ApplyModifications` và `WriteMergedFile`, nếu đường dẫn chứa `"text_"` và **không** chứa `"strings.txt"`, game tự động giải mã trước khi sửa và mã hóa lại sau khi ghi.

### 5.3. Chuỗi phân giải tài nguyên (`AssetManager`)

`AssetManager.ResolveFilePath(string path, bool skipMergedMods = false, bool skipConsoleFiles = false)` luôn chuyển `path` sang **chữ thường** (`ToLowerInvariant()`) và tìm file tồn tại đầu tiên theo thứ tự ưu tiên giảm dần:

1. **`StreamingAssets/mergedmods/<path>`** *(trừ khi `skipMergedMods == true`)* — **Ưu tiên cao nhất!**
2. **`ModManager.ActiveMods` duyệt ngược từ `Count - 1` về `0`** (tức mod có `loadOrder` **lớn hơn** ghi đè mod có `loadOrder` nhỏ hơn!). Trong mỗi mod lại duyệt theo thứ tự:
   - `TargetedPath` (`<mod>/v1.11.8/<path>`)
   - `NewestPath` (`<mod>/newest/<path>`)
   - `<mod>/<path>`
3. **`StreamingAssets/consolefiles/<subfolder>/<path>`** *(trừ khi `skipConsoleFiles == true`)*, trong đó `GetConsoleFilesSubfolder()` trả về:
   - `"moreslugcatswatcher"` nếu `MSC && Watcher`
   - `"watcher"` nếu chỉ có `Watcher`
   - `"moreslugcats"` nếu chỉ có `MSC`
   - `null` nếu không bật DLC nào
4. **`StreamingAssets/<path>`** (tài nguyên vanilla gốc).

Tương tự, `AssetManager.ResolveAllFilePaths(string path)` trả về **danh sách tất cả phiên bản tồn tại** (lưu ý: duyệt `ActiveMods` xuôi `0 → Count - 1`), còn `AssetManager.ListDirectory(string path, bool directories, bool includeAll, bool moddedOnly)` gom file theo thứ tự ưu tiên trên và lọc trùng tên file nếu `includeAll == false`.

---

## 6. Bảng Hook Points trọng yếu (Vòng lặp & Mod Pipeline)

| Mục tiêu Mod | Hook đề xuất (`On.*` / `IL.*`) | Thời điểm thực thi & lưu ý quan trọng |
|---|---|---|
| **Đăng ký Remix OI, ExtEnum, hook gameplay** | `On.RainWorld.OnModsInit` | Chuẩn mực nhất. Dùng cờ `private bool isInit;` để chống đăng ký lặp khi người dùng bật/tắt mod khác trong Remix menu! Đăng ký `MachineConnector.SetRegisteredOI(MOD_ID, options)` tại đây. |
| **Đọc config Remix đã tải** | `On.RainWorld.PostModsInit` | Chạy sau `MachineConnector._LoadAllConfigs()` và `inGameTranslator.LoadShortStrings()`. |
| **Dọn dẹp ExtEnum khi mod bị tắt** | `On.RainWorld.OnModsDisabled` | Kiểm tra `newlyDisabledMods` chứa `mod.id` của bạn để `Unregister()` các `ExtEnum` tùy chỉnh. |
| **Nạp Futile Atlas riêng của mod** | `On.RainWorld.LoadModResources` hoặc trong `OnModsInit` | `LoadModResources()` chạy ở frame tiếp theo ngay khi `LoadModResourcesCheck == true`; nhớ kiểm tra `Futile.atlasManager.DoesContainAtlas(...)` trước khi nạp lại. |
| **Nạp Shader tùy chỉnh từ AssetBundle** | `On.RainWorld.OnModsInit` (ghi vào `self.Shaders[key]`) | `RainWorld.Shaders` đã khởi tạo xong trong `ProcessManagerInitializsation()` trước khi `OnModsInit()` chạy! |
| **Chèn Custom `MainLoopProcess`** | `On.ProcessManager.PostSwitchMainProcess` | Kiểm tra `ID == MyProcessID`, gán `self.currentMainLoop = new MyProcess(self);` trước khi kết thúc hàm (hoặc sau `orig`). |
| **Hook tick 40 TPS / nội suy frame toàn cục** | `On.MainLoopProcess.RawUpdate` hoặc `On.RainWorldGame.Update` | Đừng hook `RainWorld.Update` cho logic gameplay (phụ thuộc FPS Unity); luôn dùng `RainWorldGame.Update` (40 TPS) hoặc `Room.Update`. |
| **Tùy biến phân giải file động** | `On.AssetManager.ResolveFilePath_string_bool_bool` | Chú ý hàm có overload 1 tham số `ResolveFilePath(string)` chỉ bọc gọi overload 3 tham số — luôn hook bản 3 tham số! |
| **Sửa `StaticWorld` sau khi mod nạp** | `On.StaticWorld.InitStaticWorld` | `ProcessManager.CleanSlate()` gọi `StaticWorld.InitStaticWorld()` **sau** `OnModsInit()`, nên mọi sửa đổi bảng quan hệ/template trong `OnModsInit` sẽ bị ghi đè nếu không hook trực tiếp `StaticWorld.InitStaticWorld`. |
