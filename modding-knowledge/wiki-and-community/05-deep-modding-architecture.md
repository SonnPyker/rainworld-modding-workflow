# 05 — Kiến Trúc Modding Chuyên Sâu: Futile & Shaders, Vòng Đời Engine, SaveData, CWT, Âm Thanh & Tương Thích Multiplayer/Watcher

> **Phạm vi tài liệu**: Cẩm nang kiến trúc cấp thấp để can thiệp sâu vào engine Rain World: pipeline đồ họa **Futile/FAtlas/TriangleMesh/Custom Shaders (Unity 2020.3.45f1)**, vòng đời **40 TPS vs `timeStacker`**, lưu trữ bền vững (**SaveState / DeathPersistentSaveData / MiscWorldSaveData / SlugBase SaveData**), mở rộng trường bằng **CWT & `GCConditionalWeakTable`**, hệ thống **Audio & Threat Music (`ONELAYERGROUP` Watcher)**, cùng các cạm bẫy hiệu năng, **Autocompatibility**, **Jolly Co-op**, **Rain Meadow** và **Watcher 1.10+**.

---

## Mục Lục

1. [Hệ Thống Đồ Họa Futile, `FAtlas`, `TriangleMesh`, `IDrawable` & Custom Shaders](#1-hệ-thống-đồ-họa-futile-fatlas-trianglemesh-idrawable--custom-shaders)
2. [Vòng Đời `RainWorld` → `ProcessManager` → `Room` / `RoomCamera` & `timeStacker`](#2-vòng-đời-rainworld--processmanager--room--roomcamera--timestacker)
3. [Hệ Thống Lưu Dữ Liệu (`SaveState`, `DeathPersistentSaveData`, `MiscWorldSaveData`, SlugBase SaveData)](#3-hệ-thống-lưu-dữ-liệu-savestate-deathpersistentsavedata-miscworldsavedata-slugbase-savedata)
4. [Mở Rộng Trường Cho Class Có Sẵn: `ConditionalWeakTable` & `GCConditionalWeakTable`](#4-mở-rộng-trường-cho-class-có-sẵn-conditionalweaktable--gcconditionalweaktable)
5. [Hệ Thống Âm Thanh, `sounds.txt` & Procedural Threat Music](#5-hệ-thống-âm-thanh-soundstxt--procedural-threat-music)
6. [Hiệu Năng, IL Autocompatibility & Cạm Bẫy Jolly Co-op / Rain Meadow / Watcher 1.10+](#6-hiệu-năng-il-autocompatibility--cạm-bẫy-jolly-co-op--rain-meadow--watcher-110)
7. [Nguồn Tham Khảo Chính Thống](#7-nguồn-tham-khảo-chính-thống)

---

## 1. Hệ Thống Đồ Họa Futile, `FAtlas`, `TriangleMesh`, `IDrawable` & Custom Shaders

Rain World không vẽ trực tiếp bằng Unity SpriteRenderer mà chạy trên phiên bản chỉnh sửa của **Futile** (framework 2D code-first gộp các node thành mesh lớn `FFacetRenderLayer` để đẩy lên GPU).

### 1.1. Cây `FNode` & `FAtlasManager`
Mọi thứ hiển thị đều là `FNode` gắn trong `Futile.stage` (hoặc các `FContainer` con của `RoomCamera` như `"Shadows"`, `"Background"`, `"BackgroundShortcuts"`, `"Midground"`, `"Items"`, `"Foreground"`, `"ForegroundLights"`, `"Shortcuts"`, `"Water"`, `"GrabShaders"`, `"Bloom"`, `"HUD"`, `"HUD2"`, cùng 2 lớp mới của **Watcher 1.10+**: `"Sand"` và `"WarpPoint"`):

| Lớp | Mục đích & Ghi chú quan trọng |
|---|---|
| `FSprite` | Sprite hình chữ nhật cơ bản (`x`, `y`, `rotation`, `scaleX/Y`, `anchorX/Y`, `color`, `alpha`, `shader`). |
| `FContainer` | Nhóm chứa các `FNode` con theo thứ tự vẽ. *(Không bao giờ add một container vào chính nó!)* |
| `FLabel` | Hiển thị chữ (KHÔNG kế thừa `FSprite`). |
| `TriangleMesh` | Do Joar tạo riêng trên nền `FSprite` để vẽ lưới đa giác tùy ý (đuôi, xúc tu, dây, lá). **KHÔNG chịu ảnh hưởng bởi `x`, `y`, `scale`, `rotation`** — phải dời từng đỉnh bằng `MoveVertice(i, pos)`! Nếu chỉ đổi `verticeColors[i]` (khi `customColor = true`) mà không gọi `MoveVertice`, phải gọi `mesh.Refresh()`. Dùng helper `TriangleMesh.MakeLongMesh(segments, pointyTip, customColor, texture)` cho hình ống/đuôi và `TriangleMesh.MakeGridMesh(texture, widthHeight)` cho lưới. |
| `CustomFSprite` | Tương tự `TriangleMesh` nhưng cố định đúng 4 đỉnh (quad biến dạng tự do). |
| `VertexColorSprite` | `FSprite` cho phép đặt màu riêng cho từng đỉnh. |

- **Nạp Atlas (`FAtlasManager`)**: Cần cặp `MyAtlas.png` + `MyAtlas.txt` (export định dạng Unity/JSON) cùng tên, gọi 1 lần trong `OnModsInit`:
  `Futile.atlasManager.LoadAtlas("atlases/MyAtlas");` (không ghi đuôi file).
  - **Cảnh báo `FutileException`**: Tên mọi phần tử (element) trong tất cả các atlas phải **duy nhất toàn cầu**! Luôn đặt tiền tố riêng của mod (vd `MyMod_Icon0`) để không đụng tên với vanilla hoặc mod khác.
- **Giới hạn Batching 65,536 đỉnh**: Futile tự gộp mọi node dùng chung `(FAtlas, FShader)` vào cùng một `FFacetRenderLayer` mà **không kiểm tra giới hạn 65,536 đỉnh của Unity** — vượt quá sẽ khiến các đỉnh dư biến mất không được vẽ.

### 1.2. Interface `IDrawable`
Mọi đối tượng muốn vẽ trong phòng cần implement `IDrawable` (4 hàm):
1. `InitiateSprites(RoomCamera.SpriteLeaser sLeaser, RoomCamera rCam)`: Gọi **1 lần** khi phòng được camera hiển thị. Khởi tạo `sLeaser.sprites = new FSprite[N]` (không được để `null`, dùng `Array.Empty<FSprite>()` nếu rỗng) rồi gọi `AddToContainer(sLeaser, rCam, null)`.
2. `ApplyPalette(RoomCamera.SpriteLeaser sLeaser, RoomCamera rCam, RoomPalette palette)`: Gọi ngay sau `InitiateSprites` và mỗi khi đổi camera/palette. Đọc `palette.blackColor`, `palette.fogColor`, `palette.texture` tại đây.
3. `DrawSprites(RoomCamera.SpriteLeaser sLeaser, RoomCamera rCam, float timeStacker, Vector2 camPos)`: Gọi **mỗi render frame**. Luôn trừ `camPos`, nội suy bằng `timeStacker`, và kết thúc bằng:
   ```csharp
   if (slatedForDeletetion || rCam.room != room)
       sLeaser.CleanSpritesAndRemove();
   ```
4. `AddToContainer(RoomCamera.SpriteLeaser sLeaser, RoomCamera rCam, FContainer? newContatiner)`: Nếu `newContatiner == null`, gán `newContatiner = rCam.ReturnFContainer("Midground")`, tháo sprite khỏi container cũ rồi add vào `newContatiner`.

### 1.3. Tạo & Nạp Custom Shader (HLSL + Unity AssetBundle)

- **Yêu cầu phiên bản Unity BẮT BUỘC**: Phải build AssetBundle bằng đúng **Unity `2020.3.45f1`** (sai phiên bản Unity sẽ không thể nạp AssetBundle hoặc làm crash game!).
- **Tài liệu shader tham chiếu có sẵn trong game**: Thư mục `RainWorld_Data/StreamingAssets/shaders/` chứa mã nguồn HLSL tham khảo (sửa file này không đổi shader trong game vì game đọc bản biên dịch sẵn). Hãy copy **`_ShaderFix.cginc`**, **`_Functions.cginc`** và **`_RippleClip.cginc`** *(quan trọng cho **Watcher 1.10+** để cắt/hiện đúng trong Ripplespace!)* vào thư mục `Assets/Shaders/` của project Unity.
- **Script Editor build AssetBundle** (`Assets/Editor/CreateAssetBundles.cs`):
  ```csharp
  using UnityEditor;
  public class CreateAssetBundles
  {
      [MenuItem("Assets/Build AssetBundles")]
      static void BuildAllAssetBundles() =>
          BuildPipeline.BuildAssetBundles("Assets/AssetBundles", BuildAssetBundleOptions.None, BuildTarget.StandaloneWindows);
  }
  ```
- **Khung Shader HLSL 2D tối ưu cho Futile**:
  ```hlsl
  Shader "MyMod/CustomGlow"
  {
      Properties { _MainTex ("Base (RGB) Trans (A)", 2D) = "white" {} }
      Category
      {
          Tags { "Queue"="Transparent" "IgnoreProjector"="True" "RenderType"="Transparent" }
          ZWrite Off
          Blend SrcAlpha OneMinusSrcAlpha
          Cull Off
          SubShader
          {
              Pass
              {
                  HLSLPROGRAM
                  #pragma target 3.0
                  #pragma vertex vert
                  #pragma fragment frag
                  #include "UnityCG.cginc"
                  #include "_ShaderFix.cginc"
                  #include "_RippleClip.cginc" // Tương thích Watcher Ripplespace

                  sampler2D _MainTex;
                  float4 _MainTex_ST;
                  uniform float _RAIN;        // Uniform thời gian toàn cục của Rain World
                  uniform float2 _screenSize;

                  struct v2f
                  {
                      float4 pos    : SV_POSITION;
                      float2 uv     : TEXCOORD0;
                      float2 scrPos : TEXCOORD1;
                      float4 clr    : COLOR;
                  };

                  v2f vert(appdata_full v)
                  {
                      v2f o;
                      o.pos = UnityObjectToClipPos(v.vertex);
                      o.uv = TRANSFORM_TEX(v.texcoord, _MainTex);
                      o.scrPos = ComputeScreenPos(o.pos);
                      o.clr = v.color;
                      return o;
                  }

                  half4 frag(v2f i) : SV_Target
                  {
                      half4 tex = tex2D(_MainTex, i.uv);
                      return tex * i.clr;
                  }
                  ENDHLSL
              }
          }
      }
  }
  ```
- **Nạp AssetBundle trong `RainWorld.OnModsInit` (chỉ nạp 1 lần duy nhất!)**:
  ```csharp
  // Cần reference UnityEngine.AssetBundleModule.dll
  AssetBundle bundle = AssetBundle.LoadFromFile(AssetManager.ResolveFilePath("assetbundles/mymodshaders"));
  Shader shader = bundle.LoadAsset<Shader>("Assets/Shaders/CustomGlow.shader");
  rainWorld.Shaders.Add("MyMod.CustomGlow", FShader.CreateShader("MyMod.CustomGlow", shader));
  // Sử dụng trên FSprite:
  // sprite.shader = rCam.room.game.rainWorld.Shaders["MyMod.CustomGlow"];
  // (hoặc RWCustom.Custom.rainWorld.Shaders["MyMod.CustomGlow"])
  ```
- **Truyền tham số vào Shader**:
  - **Toàn cục (Uniforms)**: `Shader.SetGlobalFloat("_MyUniform", val)`, `Shader.SetGlobalVector(...)`.
  - **Theo từng Sprite (`MaterialPropertyBlock`)**: Khai báo 1 `private static readonly MaterialPropertyBlock _props = new();`, trong `DrawSprites`:
    ```csharp
    Renderer renderer = sLeaser.sprites[i]._renderLayer._meshRenderer;
    renderer.GetPropertyBlock(_props);
    _props.SetFloat("_Pulse", pulseValue);
    renderer.SetPropertyBlock(_props);
    ```
  - **Cảnh báo GPU**: Hạn chế tối đa `if`/vòng lặp trong `frag`, tránh lạm dụng `GrabPass { }` (sao chép framebuffer rất đắt GPU/CPU). Nếu cần nhiều kênh UV/Normals/Tangents ngoài 1 kênh UV mặc định của Futile, dùng thư viện **[FUtility](https://github.com/Rain-World-Modding/FUtility)** hoặc tùy biến `FFacetRenderLayer`.

---

## 2. Vòng Đời `RainWorld` → `ProcessManager` → `Room` / `RoomCamera` & `timeStacker`

Rain World tách biệt hoàn toàn **tần số vật lý (Tickrate = 40 TPS cố định)** với **tần số vẽ màn hình (Framerate = 60/120/144+ FPS)**:

```text
Unity Frame (Time.deltaTime)
 └─ RainWorld.Update()
     └─ ProcessManager.Update()
         └─ CurrentMainLoop.RawUpdate(dt)     [MainLoopProcess]
             ├─ myTimeStacker += dt * framesPerSecond (40)
             ├─ while (myTimeStacker >= 1) [tối đa 3 tick/frame - "tick dropping"]:
             │    └─ RainWorldGame.Update()   (1 physics tick, đảo cờ evenUpdate `eu`)
             │        └─ OverWorld.Update()
             │            ├─ AbstractRoom.Update(time)  (chỉ chạy định kỳ cách vài tick!)
             │            └─ Room.Update()              (mỗi phòng đang realized)
             │                └─ UpdatableAndDeletable.Update(bool eu)
             │                    └─ PhysicalObject / Creature / Player.Update(eu)
             └─ MainLoopProcess.GrafUpdate(myTimeStacker)   (mỗi render frame)
                 └─ RoomCamera.DrawUpdate(timeStacker, timeSpeed)
                     └─ SpriteLeaser.Update(timeStacker, rCam, camPos)
                         └─ IDrawable.DrawSprites(sLeaser, rCam, timeStacker, camPos)
```

### Các lưu ý kiến trúc sống còn của vòng đời Room
- **`timeStacker` (`0..1`)**: Cho biết frame hiện tại đang ở khoảng nào giữa tick cũ (`lastPos`) và tick mới (`pos`). Luôn nội suy `Vector2.Lerp(lastPos, pos, timeStacker)` (và mọi hiệu ứng như độ mờ/alpha/scale) trong `DrawSprites`.
- **`bool eu` (`evenUpdate`)**: Luân phiên `true`/`false` mỗi tick vật lý — các đối tượng dùng nó để đồng bộ thứ tự cập nhật cặp kết nối (ví dụ vật thể đang bị cầm nắm hoặc dây nối).
- **Quá trình chuẩn bị `Room` (`RoomPreparer` → `Room.Loaded`)**:
  - `Room` không sẵn sàng ngay tức thì sau constructor mà nạp dần qua `RoomPreparer`.
  - **`Room.Loaded()`**: chạy sau khi hình học & AImap xong (spawn PlacedObjects, Effects, RoomSpecificScript). **CẢNH BÁO**: `room.game` **CÓ THỂ LÀ `null`** bên trong `Room.Loaded()` (ví dụ lúc bake/khởi tạo đặc biệt) — luôn null-check!
  - Khi `AbstractRoom` bị **abstractize** (người chơi đi xa), mọi `UpdatableAndDeletable` thuần (không phải `PhysicalObject` có bản abstract) sẽ bị hủy bỏ.
  - **`room.GetTile(...)`**: Tự động kẹp (clamp) tọa độ ra sát biên phòng — đó là lý do một sàn rắn chạm mép phòng sẽ kéo dài vô tận ra ngoài màn hình. Luôn dùng `GetTile` thay vì truy cập trực tiếp mảng `room.Tiles[x, y]`.

---

## 3. Hệ Thống Lưu Dữ Liệu (`SaveState`, `DeathPersistentSaveData`, `MiscWorldSaveData`, SlugBase SaveData)

### 3.1. Phân biệt 4 tầng dữ liệu lưu trữ của Rain World

| Lớp dữ liệu | Đường dẫn truy cập (trong Story) | Phạm vi tồn tại (Persistence) |
|---|---|---|
| **`SaveState`** | `game.GetStorySession.saveState` | Chỉ lưu xuống đĩa khi **ngủ thành công trong Shelter** (nếu chết sẽ quay lại trạng thái đầu cycle). Chứa `cycleNumber`, `regionStates`, `denPosition`, các bộ đệm chuyển giao warp-save của Watcher, và `unrecognizedSaveStrings`. |
| **`DeathPersistentSaveData`** | `saveState.deathPersistentSaveData` | Lưu **ngay cả khi người chơi CHẾT**! Dùng cho Karma, Karma Cap, Karma Flower, Echo đã gặp, số lần chết, trạng thái `ascended`, các chỉ số Watcher (`rippleLevel`, `minimumRippleLevel`, `maximumRippleLevel`, `sawVoidBathSlideshow`), và `unrecognizedSaveStrings`. |
| **`MiscWorldSaveData`** | `saveState.miscWorldSaveData` | Lưu theo chiến dịch (chỉ chốt khi ngủ trong shelter): trạng thái Iterator (`SLOracleState`, `SSaiConversationsHad`), các bộ đếm sự kiện/warp/ending của Watcher (`discoveredWarpPoints`, `numberOfPrinceEncounters`, `numberOfVoidWeaverEncounters`, `hasVoidWeaverAbility`, `rippleEggsCollected`, `roomsSealedByWeaverAbility`), và `unrecognizedSaveStrings`. |
| **`MiscProgressionData`** | `game.rainWorld.progression.miscProgressionData` | Xuyên suốt **toàn bộ Save Slot (mọi chiến dịch)**: các token Sandbox/Arena/Safari đã mở khóa, các chiến dịch đã hoàn thành, `unrecognizedSaveStrings`. |

### 3.2. Cách 1: Vanilla thuần (không dependency) qua `unrecognizedSaveStrings`
Rain World tự động bảo toàn mọi dòng chuỗi không nhận diện được trong danh sách `unrecognizedSaveStrings` khi đọc/ghi file save!
- **Quy tắc bắt buộc**:
  1. Đặt **tiền tố duy nhất của mod** (vd `"MYMOD_KEY="`) để không đụng mod khác và tránh ký tự phân cách nội bộ của game (`<svA>`, `<svB>`, `<dpA>`, `<dpB>`, `<mwA>`, `<mwB>`, `>`).
  2. **LUÔN kiểm tra tồn tại / xóa bản cũ trước khi thêm** — nếu gọi `.Add(...)` lặp lại mà không kiểm tra `!Contains`, danh sách sẽ phình to vô hạn làm hỏng/nặng file save!

```csharp
public static class SimpleSaveHelper
{
    private const string Prefix = "MYMOD_SCORE:";

    public static void SetScore(DeathPersistentSaveData dpsd, int score)
    {
        dpsd.unrecognizedSaveStrings.RemoveAll(s => s.StartsWith(Prefix));
        dpsd.unrecognizedSaveStrings.Add(Prefix + score);
    }

    public static int GetScore(DeathPersistentSaveData dpsd)
    {
        foreach (string s in dpsd.unrecognizedSaveStrings)
            if (s.StartsWith(Prefix) && int.TryParse(s.Substring(Prefix.Length), out int val))
                return val;
        return 0;
    }
}
```

### 3.3. Cách 2: Dùng SlugBase SaveData API (Khuyên dùng nếu mod đã phụ thuộc SlugBase)
SlugBase cung cấp sẵn extension `SlugBase.SaveData.SaveDataExtension.GetSlugBaseData()` cho `DeathPersistentSaveData`, `MiscWorldSaveData` và `MiscProgressionData`, tự động tuần tự hóa JSON an toàn với mọi kiểu `T` (int, bool, string, List, Dictionary, custom struct/class):

```csharp
using SlugBase.SaveData;

// Ghi & đọc trên DeathPersistentSaveData (hoặc MiscWorldSaveData / MiscProgressionData):
var data = game.GetStorySession.saveState.deathPersistentSaveData.GetSlugBaseData();

data.Set("mymod_has_relic", true);
data.Set("mymod_visited_altars", new List<string> { "XX_A01", "XX_B04" });

if (data.TryGet<bool>("mymod_has_relic", out bool hasRelic) && hasRelic)
{
    // ...
}
data.Remove("mymod_temp_flag");
```

---

## 4. Mở Rộng Trường Cho Class Có Sẵn: `ConditionalWeakTable` & `GCConditionalWeakTable`

BepInEx/MonoMod hook cho phép thay thế **method**, nhưng **không thể thêm field mới** trực tiếp vào class vanilla như `Player`, `Creature`, `Room`.

### 4.1. Tại sao KHÔNG ĐƯỢC dùng `Dictionary<Creature, Data>` thông thường?
Một `Dictionary` giữ **strong reference** tới key (`Creature`). Mỗi `Creature` lại trỏ ngược tới `abstractCreature.Room.world.game` (cả phiên `RainWorldGame`!). Khi thực thể bị abstractize hoặc hết cycle, GC **không thể thu hồi bộ nhớ**, gây rò rỉ nguyên cả `RainWorldGame` qua từng cycle.

### 4.2. Mẫu `ConditionalWeakTable` (CWT) + Extension Method
`ConditionalWeakTable<TKey, TValue>` giữ **weak reference** tới key (cả `TKey` và `TValue` bắt buộc là `class` — reference type):

```csharp
using System.Runtime.CompilerServices;

public static class PlayerExtraData
{
    private static readonly ConditionalWeakTable<Player, Data> _table = new();

    // Tối ưu GC: dùng TryGetValue trong vòng lặp Update nếu phần lớn đối tượng chưa cần dữ liệu!
    public static Data GetData(this Player self) => _table.GetOrCreateValue(self);
    public static bool TryGetData(this Player self, out Data data) => _table.TryGetValue(self, out data);

    public sealed class Data
    {
        public int dashCooldown;
        public int extraSpriteStart = -1;
    }
}
```

### 4.3. Cảnh báo lỗi GC của Mono trên Unity 2020.3.45f1 & Giải pháp `GCConditionalWeakTable`
> **Vấn đề thực tế đã được cộng đồng xác nhận**: Phiên bản Mono đi kèm **Unity 2020.3.45f1** của Rain World triển khai `ConditionalWeakTable` chưa hoàn chỉnh, nên nếu `TValue` giữ tham chiếu ngược tới `TKey` (hoặc các object lớn gắn với `RainWorldGame`), `ConditionalWeakTable` chuẩn **vẫn có thể rò rỉ bộ nhớ**!
> - **Quy tắc phòng tránh 1**: Không bao giờ lưu trường strong reference ngược lại `TKey` (hoặc `Room`/`RainWorldGame`) bên trong class `Data` của CWT; nếu cần, bọc bằng `WeakReference<TKey>`.
> - **Quy tắc phòng tránh 2**: Với các bảng lưu nhiều đối tượng ngắn hạn hoặc vòng đời nhạy cảm bộ nhớ, sử dụng **`GCConditionalWeakTable<TKey, TValue>`** (mẫu LudoCrypt / SlugBase dùng `Dictionary<object, TValue>` với key là `WeakRefWithHash` và hàm `CullDead()` quét dọn mỗi khi `GC.CollectionCount(2)` tăng lên — xem mã nguồn chuẩn tại [Rain World Modding Wiki — Adding New Fields to Existing Objects](https://rainworldmodding.miraheze.org/wiki/Adding_New_Fields_to_Existing_Objects#GCConditionalWeakTable)).
> - **Quy tắc phòng tránh 3 (Hiệu năng)**: Tránh gọi `GetOrCreateValue` vô điều kiện cho mọi sinh vật trong `Creature.Update` nếu chỉ 1% sinh vật cần dữ liệu (như đợt tối ưu giảm allocation của RegionKit 2026) — luôn lọc điều kiện hoặc kiểm tra `TryGetValue` trước!

---

## 5. Hệ Thống Âm Thanh, `sounds.txt` & Procedural Threat Music

### 5.1. Đăng ký Sound Effect tùy chỉnh (`SoundID` + `sounds.txt`)
1. Đặt file âm thanh (`.wav` hoặc `.ogg`) trong `your-mod/soundeffects/` (hoặc ghi đè âm thanh vanilla tại `your-mod/futile/resources/loadedsoundeffects/`).
2. Khai báo `ExtEnum` `SoundID`:
   `public static SoundID MyZap = new("MyMod_Zap", register: true);`
3. Thêm định nghĩa qua Modification File `your-mod/modify/soundeffects/sounds.txt` (do `SoundLoader` đọc):
   ```text
   [MERGE]
   MyMod_Zap/vol=0.8/minPitch=0.9/maxPitch=1.1/dopplerFac=0.5 : MyZap_01, MyZap_02/pitch=1.05
   [ENDMERGE]
   ```
   - **Tham số chỉ dùng ở Trigger (trước ` : `)**: `CACHE`, `DONTLOG` (ẩn khỏi phím `I` DevTools), `PLAYALL` (phát tất cả file cùng lúc thay vì chọn ngẫu nhiên 1 file), `dopplerFac`, `rangeFac`, `silentChance`.
   - **Tham số dùng cho cả Trigger lẫn từng File**: `minPitch`, `maxPitch`, `pitch`, `minVol`, `maxVol`, `vol`, và **`ignoreEffects`** *(dùng cho Void Weaver của Watcher 1.10+ để bỏ qua hiệu ứng chậm thời gian và bộ lọc dưới nước!)*.
4. **Phát âm thanh trong C#**:
   - Âm thanh ngắn: `room.PlaySound(MyZap, chunk, loop: false, vol: 1f, pitch: 1f);`
   - Âm thanh lặp toàn phòng: `var emitter = room.PlayDisembodiedLoop(MyLoopId, vol: 0.7f, pitch: 1f, pan: 0f);` *(nhớ giữ tham chiếu `emitter` để cập nhật `emitter.volume` / `emitter.alive = false`!)*
   - Vùng hình chữ nhật: `room.PlayRectSound(...)`.
   - **CẢNH BÁO HIỆU NĂNG**: **Tránh dùng `room.PlayCustom...`** trong gameplay thường xuyên vì mỗi lần gọi nó thực hiện **đọc File IO trực tiếp từ đĩa**! Luôn đăng ký `SoundID` + `sounds.txt`.

### 5.2. Procedural Threat Music (`music/procedural/xx.txt`)
- Đặt file định nghĩa `xx.txt` (trùng acronym vùng hoặc tên trong `proceduralMusicBank` của `properties.txt`) và các file `.ogg` (**tần số mẫu 44.1 kHz**) vào `your-mod/music/procedural/`.
- **QUY TẮC ĐỘ DÀI TRACK**: **Tất cả các file `.ogg` trong cùng 1 bộ threat PHẢI có độ dài chính xác bằng nhau!** Nếu lệch độ dài, game lấy độ dài của layer đầu tiên làm chuẩn và ép restart các track khác, gây ra tiếng *click* khó chịu.
- **Cấu trúc file `xx.txt` chuẩn (Downpour & Vanilla)**:
  ```text
  TH_XX - KICK : NEUTRAL
  TH_XX - PERC : NEUTRAL
  TH_XX - BASS : DANGER
  TH_XX - LEAD : HIGHKARMA

  // Từ mức đe dọa thấp (trên) tới cao (dưới); mỗi Layer chọn ngẫu nhiên 1 track chưa phát:
  Layer : {D}TH_XX - KICK, {N}TH_XX - PERC
  Layer : {M}TH_XX - BASS, {SubregionA|SubregionB}TH_XX - LEAD
  ```
  - Lưu ý tiền tố `{D}` (ban ngày), `{N}` (ban đêm), `{M}` (khi ăn nấm), `{Sub1|Sub2}` (subregion) được lưu lên **chính đối tượng track**, nên nếu cùng 1 track xuất hiện ở 2 dòng Layer với tiền tố khác nhau thì **tiền tố xuất hiện cuối cùng sẽ ghi đè**!
  - Các tag sau dấu `:` (`NEUTRAL`, `DANGER`, `HIGHKARMA`, `<PA>`) thực tế **không ảnh hưởng logic trong game** nhưng nên giữ để đúng định dạng parser.
  - Game tự xáo trộn lại danh sách track (ReScrambling) sau khi yên lặng 150 tick (~3.75s) nếu nhạc từng phát >= 150 tick, hoặc đổi subregion, hoặc đổi ngày/đêm.
- **Cú pháp `ONELAYERGROUP` mới từ The Watcher (v1.10+)**:
  Đặt dòng `ONELAYERGROUP` ở đầu file `xx.txt` → thay vì chọn 1 track từ mỗi Layer, game sẽ **chọn ngẫu nhiên 1 dòng `Layer` duy nhất** rồi bật tuần tự toàn bộ các track nằm trong dòng đó khi độ nguy hiểm tăng lên!
- **Nhạc Arena (`mpmusic.txt`)**: Thêm tên bài (không đuôi `.ogg`) trong `music/songs/` vào `modify/music/mpmusic.txt` bằng `[MERGE]`. Nếu tên file có `" - "` (gồm dấu cách hai bên), phần sau `" - "` sẽ hiện làm tên bài hát ở góc dưới-trái màn hình.

---

## 6. Hiệu Năng, IL Autocompatibility & Cạm Bẫy Jolly Co-op / Rain Meadow / Watcher 1.10+

### 6.1. IL Autocompatibility (Tự tương thích giữa nhiều IL Hook)
Khi viết IL hook chặn một biểu thức (ví dụ giữa `isinst Creature` và `brfalse`), **phải giữ nguyên kiểu giá trị trên đỉnh Evaluation Stack**!
- **SAI (không autocompatible)**: Delegate nhận `Creature` nhưng trả về `bool` → nếu mod thứ 2 cũng hook sau `isinst Creature` và mong nhận `Creature`, MonoMod văng `InvalidProgramException`!
- **ĐÚNG (autocompatible)**: Delegate nhận `Creature` và trả về `Creature` (trả `null` nếu muốn chặn) → bất kỳ số lượng mod nào hook cùng điểm đó đều nối chuỗi an toàn!

### 6.2. Cạm bẫy Jolly Co-op (Multiplayer cục bộ)
- **KHÔNG BAO GIỜ mặc định `game.Players[0]` là người chơi duy nhất** hay `game.FirstAlivePlayer` khi viết logic theo từng nhân vật! Luôn duyệt vòng lặp `foreach (var absPlayer in game.Players)` và xử lý riêng từng `Player` (dùng `player.playerState.playerNumber` cho màu/input/UI).
- **Tránh lỗi tốc độ gấp đôi (2x bug) ở Cutscene / RoomScript**: Khi nhiều người chơi cùng vào phòng, không gắn 1 script/trigger chạy nhân bản cho từng player mà chỉ tạo 1 controller chung cho cả phòng (lỗi 2x speed từng xuất hiện ở cutscene Iterator và đã được vá ở v1.11.6).
- **Corpse despawn của P1**: Trong Jolly Co-op, P1 có thể chết và xác biến mất (`Players[0].realizedCreature == null` hoặc `slatedForDeletetion`) trong khi P2–P4 vẫn sống — luôn null-check `realizedCreature` và kiểm tra `game.AlivePlayers`.

### 6.3. Tích hợp Rain Meadow (Online Multiplayer)
Nếu muốn mod C# đồng bộ mượt trên **[Rain Meadow](https://github.com/henpemaz/Rain-Meadow)** (bọc code Meadow bằng mẫu cách ly JIT SoftDependency từ Guide 01!):
- **RPC (Sự kiện tức thời, ít xảy ra)**: Gắn `[RPCMethod]` (hoặc `[SoftRPCMethod]` nếu không chắc mọi client đều cài mod) lên hàm `static` nhận `RPCEvent rpc` làm tham số đầu. **KHÔNG truyền trực tiếp `Creature`/`PhysicalObject`/`Room` qua RPC** — phải chuyển sang `OnlineCreature` (`abstractCreature.GetOnlineCreature()`), `OnlinePhysicalObject` (`abstractPhysicalObject.GetOnlinePhysicalObject()`), hoặc `RoomSession` (`room.abstractRoom.GetResource()`), và gửi tới `OnlinePlayer` qua `player.InvokeRPC(del, args)` hoặc `InvokeOnceRPC(...)`.
- **States (Dữ liệu thay đổi liên tục)**: Tạo class kế thừa `OnlineEntity.EntityData` + class lồng `State : EntityDataState` gắn lên thực thể qua `onlineEntity.AddData(new MyEntityData())`. Tối ưu băng thông bằng `[OnlineFieldHalf]` (cho `float`) và `[OnlineFieldColorRgb]` (cho `Color`); kiểm tra quyền sở hữu bằng `abstractPhysicalObject.IsLocal()` và viết hàm `ReadTo()` cực kỳ phòng thủ (null-check mọi thứ phòng gói tin trễ/hỏng).

### 6.4. Tổng hợp các Cạm bẫy Hiệu năng & Watcher 1.10+ / 1.11.x
1. **Hiệu năng vật lý & đồ họa**:
   - Không cấp phát mảng/List/LINQ/CWT mới trong `Update` (40 Hz) hay `DrawSprites` (60–144 Hz).
   - Tránh đặt quá 4 Daddy Long Legs di động trên cùng màn hình (dùng `StuckDaddy` cho trang trí) và đảm bảo phòng có `BigSpider`/`SpitterSpider` có tường Layer 2 liên thông để tránh tụt FPS do lỗi pathfinding.
   - Luôn bake phòng bằng **RegionKit Turbo Baker** trước khi phát hành region.
2. **Cạm bẫy đặc thù Watcher 1.10+ / 1.11.x**:
   - **Shader & Ripplespace**: Custom shader không include `_RippleClip.cginc` có thể vẽ đè bất thường khi người chơi chuyển lớp Ripplespace.
   - **Check DLC**: Rà soát mọi chỗ kiểm tra `ModManager.MSC` xem tính năng đó (Arena, Safari, Pearl tracking, Blizzard, `Winter`/`AlternateForm` creatures) có áp dụng cho **`ModManager.MSC || ModManager.Watcher`** hay không (v1.11.6–1.11.7 đã mở rộng hàng loạt check sang cả hai DLC).
   - **Timeline vs Slugcat**: Không còn dùng `saveState.saveStateNumber` thay cho `world.game.TimelinePoint` / `SlugcatStats.Timeline` ở các hàm nạp world, map, spawns và conditional links.
   - **BepInEx 64-bit & Cache `mergedmods`**: Khi chuyển từ 1.9 sang 1.10.1+, mọi DLL phải build lại trên reference 1.10+/1.11+ (đặt ở `newest/plugins/` nếu phát hành đa phiên bản), và không để `checksum_override_version: true` mà quên tăng `version` khi cập nhật `modify/` hoặc dynamic warp targets.

---

## 7. Nguồn Tham Khảo Chính Thống

- **Rain World Modding Wiki (Miraheze)**:
  - [Futile](https://rainworldmodding.miraheze.org/wiki/Futile), [IDrawable](https://rainworldmodding.miraheze.org/wiki/IDrawable), [TriangleMesh](https://rainworldmodding.miraheze.org/wiki/TriangleMesh), [Shaders](https://rainworldmodding.miraheze.org/wiki/Shaders), [Custom Assets](https://rainworldmodding.miraheze.org/wiki/Custom_Assets)
  - [User:Alphappy/Live/Rendering/timeStacker](https://rainworldmodding.miraheze.org/wiki/User:Alphappy/Live/Rendering/timeStacker) & [User:Alphappy/Live/Compatibility/Autocompatibility](https://rainworldmodding.miraheze.org/wiki/User:Alphappy/Live/Compatibility/Autocompatibility)
  - [Rain World Code Structure/ProcessManager and Subprocesses](https://rainworldmodding.miraheze.org/wiki/Rain_World_Code_Structure/ProcessManager_and_Subprocesses) & [Rain World Code Structure/Rooms](https://rainworldmodding.miraheze.org/wiki/Rain_World_Code_Structure/Rooms)
  - [Custom Save Data](https://rainworldmodding.miraheze.org/wiki/Custom_Save_Data) & [SlugBase SaveData API](https://slimecubed.github.io/slugbase/api/SlugBase.SaveData.SaveDataExtension.html)
  - [Adding New Fields to Existing Objects (CWT & GCConditionalWeakTable)](https://rainworldmodding.miraheze.org/wiki/Adding_New_Fields_to_Existing_Objects) & [User:Alphappy/Live/ConditionalWeakTable](https://rainworldmodding.miraheze.org/wiki/User:Alphappy/Live/ConditionalWeakTable)
  - [Sound Effect Definition File Format](https://rainworldmodding.miraheze.org/wiki/Sound_Effect_Definition_File_Format), [Threat Music File Format](https://rainworldmodding.miraheze.org/wiki/Threat_Music_File_Format), [Mpmusic.txt](https://rainworldmodding.miraheze.org/wiki/Mpmusic.txt)
  - [Rain Meadow's RPC and States](https://rainworldmodding.miraheze.org/wiki/Rain_Meadow%27s_RPC_and_States)
- **Kho mã nguồn liên quan**:
  - [Rain-World-Modding/FUtility](https://github.com/Rain-World-Modding/FUtility), [henpemaz/Rain-Meadow](https://github.com/henpemaz/Rain-Meadow), [Rain-World-Modding/RegionKit](https://github.com/Rain-World-Modding/RegionKit)
