# 03 — Custom Slugcats & Chiến Dịch: SlugBase, Chỉ Số/Kỹ Năng, Đồ Họa/DMS, Timelines & Cutscenes

> **Phạm vi tài liệu**: Hướng dẫn toàn diện cách xây dựng Slugcat và chiến dịch tùy chỉnh trong Rain World bằng **SlugBase 2+ (`SlugBaseRemix`)**, **Extended SlugBase Features**, **Dress My Slugcat (DMS)**, thay thế đồ họa thuần C# (`PlayerGraphics`), hệ thống **Timeline mới của Watcher 1.10+ (`SlugcatStats.Timeline`)**, World States, Story Menus, Dreams, Room Scripts và Slideshows/Endings.

---

## Mục Lục

1. [Kiến Trúc SlugBase 2+ & Cấu Trúc Mod Slugcat](#1-kiến-trúc-slugbase-2--cấu-trúc-mod-slugcat)
2. [Cấu Hình JSON: Chỉ Số, Di Chuyển, Thức Ăn, Karma & Chiến Dịch](#2-cấu-hình-json-chỉ-số-di-chuyển-thức-ăn-karma--chiến-dịch)
3. [Mở Rộng Bằng C#: `PlayerFeature<T>`, `GameFeature<T>` & `ExtEnum`](#3-mở-rộng-bằng-c-playerfeaturet-gamefeaturet--extenum)
4. [Extended SlugBase Features (DLC Mechanics & Watcher Color Fade)](#4-extended-slugbase-features-dlc-mechanics--watcher-color-fade)
5. [Đồ Họa Tùy Chỉnh: Dress My Slugcat (DMS) vs Thuần C# (`PlayerGraphics`)](#5-đồ-họa-tùy-chỉnh-dress-my-slugcat-dms-vs-thuần-c-playergraphics)
6. [Custom Timelines (`SlugcatStats.Timeline` — Watcher 1.10+) & World States](#6-custom-timelines-slugcatstatstimeline--watcher-110--world-states)
7. [Story Menu Scenes, Depth Maps, Slideshows, Dreams & Endings](#7-story-menu-scenes-depth-maps-slideshows-dreams--endings)
8. [Nguồn Tham Khảo Chính Thống](#8-nguồn-tham-khảo-chính-thống)

---

## 1. Kiến Trúc SlugBase 2+ & Cấu Trúc Mod Slugcat

**SlugBase** (bản hiện đại: [SlugBaseRemix](https://github.com/SlimeCubed/SlugBaseRemix), Steam Workshop `2933196558`, tài liệu gốc tại [slimecubed.github.io/slugbase](https://slimecubed.github.io/slugbase/)) là framework tiêu chuẩn của cộng đồng để tạo Slugcat chơi được với độ tương thích đa mod cao.

- **Lưu ý phiên bản**: SlugBase 1.x thời v1.5 hoàn toàn không tương thích với Downpour (1.9+) hay Watcher (1.10+). Từ **v1.10+ (Watcher)**, bản `SlugBaseRemix` đã hỗ trợ thêm `slugbase/timelines/*.json` để thích ứng với việc game tách biệt `SlugcatStats.Timeline` khỏi `SlugcatStats.Name`.
- **Hot-Reloading JSON**: SlugBase theo dõi các file `.json` đã tồn tại lúc khởi động game — chỉ cần lưu file JSON là các chỉ số/màu sắc cập nhật ngay trong game không cần restart! (File mới tạo sau khi game mở cần restart 1 lần; chỉ số chỉ đọc lúc tạo save như `karma` hay `start_room` cần reset save).
- **Trình báo lỗi JSON trong game**: Nếu sai cú pháp JSON hoặc sai kiểu feature, biểu tượng SlugBase hiện ở góc trên-trái (hover để xem `JsonException`, có nút mở thẳng file và nút refresh sau khi sửa).

### Cấu trúc thư mục chuẩn của một Mod Slugcat
```text
your-slugcat-mod/
├── modinfo.json                              # requirements: ["slime-cubed.slugbase"]
├── newest/plugins/                           # (Watcher 1.10+/1.11+) hoặc plugins/
│   └── YourSlugcatMod.dll
├── slugbase/
│   ├── the_scholar.json                      # Định nghĩa nhân vật (tên file tùy ý)
│   ├── timelines/
│   │   └── scholar_timeline.json             # (Watcher 1.10+) Custom Timeline độc lập
│   ├── scenes/
│   │   ├── slugcat_scholar.json              # Scene chọn nhân vật / ngủ / chết / ascended
│   │   └── slugcat_scholar/                  # Ảnh các lớp 1366x768 + depth map
│   └── slideshows/
│       ├── scholar_intro.json                # Intro / Outro slideshow
│       └── scholar_intro/
├── dressmyslugcat/                           # (Nếu cung cấp skin DMS)
│   └── author_scholar_skin/
│       ├── metadata.json
│       └── head.png, head.txt, body.png, body.txt, face.png, face.txt, tail.png, tail.txt
├── atlases/                                  # (Nếu thay sprite bằng Futile không dùng DMS)
│   └── ScholarFace.png + ScholarFace.txt
├── illustrations/                            # Title card 1366x768 (nếu có)
└── world/
    └── su/
        └── Spawns_SU-Scholar.txt             # (Tùy chọn) Ghi đè toàn bộ spawn vùng SU
```

> **Template khởi đầu nhanh**: Clone [SlimeCubed/SlugTemplate](https://github.com/SlimeCubed/SlugTemplate) và khai báo dependency ở cả `modinfo.json` (`"slime-cubed.slugbase"`) lẫn `[BepInDependency("slime-cubed.slugbase")]`.

---

## 2. Cấu Hình JSON: Chỉ Số, Di Chuyển, Thức Ăn, Karma & Chiến Dịch

File `slugbase/the_scholar.json` tối thiểu cần `"id"`, `"name"`, `"description"`. Mọi trường trong `"features"` nếu bỏ trống sẽ lấy mặc định của Survivor (`White`).

### Template `slugbase/the_scholar.json` đầy đủ

```json
{
  "id": "Scholar",
  "name": "The Scholar",
  "description": "Một lữ khách tò mò với sức bật phi thường.<LINE>Dùng thẻ <LINE> để xuống dòng.",
  "features": {
    "color": "9530A1",
    "custom_colors": [
      { "name": "Body", "story": "9530A1" },
      { "name": "Eyes", "story": "FFFFFF", "arena": [ "FFFFFF", "FF8080", "80FF80", "8080FF" ] },
      { "name": "Scarf", "story": "454560" }
    ],

    "weight": [0.95, 0.75],
    "walk_speed": [1.15, 0.9],
    "climb_speed": [1.2, 0.95],
    "tunnel_speed": [1.1, 0.85],
    "crouch_stealth": [1.2, 1.0],
    "lung_capacity": [1.3, 1.0],
    "loudness": [0.8, 0.8],
    "throw_skill": [2, 1],
    "auto_grab_batflies": true,

    "back_spear": true,
    "can_maul": true,
    "maul_damage": 1.25,
    "maul_blacklist": [ "Scavenger" ],

    "food_min": 5,
    "food_max": 8,
    "diet": {
      "base": "White",
      "corpses": 0.5,
      "meat": 1.0,
      "plants": 0.75,
      "overrides": {
        "Scavenger": 1.25,
        "DangleFruit": 0.5,
        "Centipede": 1.0
      }
    },

    "alignments": {
      "Lizards": { "like": 0.3, "strength": 0.5 },
      "Scavengers": { "like": -0.4, "strength": 1.0, "locked": false }
    },

    "karma": 2,
    "karma_cap": 6,
    "the_mark": true,
    "the_glow": false,
    "perma_unlock_gates": false,
    "cycle_length_min": 6.0,
    "cycle_length_max": 10.0,
    "guide_overseer": 1,

    "start_room": [ "SI_S04", "SU_C04" ],
    "world_state": [ "ScholarTimeline", "Red", "White" ],
    "story_regions": [ "XX", "SL", "-LM" ],

    "has_dreams": true,
    "use_default_dreams": false,
    "select_menu_scene": "Slugcat_Scholar",
    "select_menu_scene_ascended": "Slugcat_Scholar_Ascended",
    "sleep_scene": "Slugcat_Scholar_Sleep",
    "death_scene": "Slugcat_Scholar_Death",
    "starve_scene": "Slugcat_Scholar_Starve",
    "intro_slideshow": "Scholar_Intro",
    "outro_slideshow": "Scholar_Outro",
    "title_card": "Title_Card_Scholar",

    "expedition_enabled": true,
    "expedition_description": "Mô tả ngắn trong chế độ Expedition.",

    "scholar/super_jump": 0.35
  }
}
```

### Giải thích nhanh các quy tắc giá trị quan trọng
- **Cặp `[normal, starving]`**: `weight`, `walk_speed`, `climb_speed`, `tunnel_speed`, `crouch_stealth`, `lung_capacity`, `loudness`, `throw_skill` nhận 1 số hoặc mảng 2 số `[bình thường, đói]`.
- **`throw_skill`**: `0` = Monk (0.6–0.9 dmg), `1` = Survivor (1.0 dmg), `2` = Hunter (1.25 dmg).
- **`diet`**: Mọi giá trị làm tròn tới 1/4 pip (`0.25`); **`0`** = không ăn được, **`-1`** = ăn vào bị choáng (stun). `"corpses"` = xác sinh vật lớn (không tính rết), `"meat"` = sinh vật nhỏ + rết + trứng Eggbug + sứa, `"plants"` = trái cây/thực vật. `"overrides"` nhận cả `CreatureTemplate.Type` và `AbstractPhysicalObject.Type`.
- **`guide_overseer`**: `1` = Vàng (Iggy), `2` = Xanh lá, `3` = Đỏ, `4` = Trắng, `5` = Tím (các màu khác 1 cần bật MSC để hiển thị chuẩn).
- **Fallback mảng**: Luôn đặt mảng dự phòng cho `"start_room"` (vd `["MF_A08", "DS_RIVSTART", "LF_H01"]`) và `"world_state"` (vd `["Spear", "Red"]`) phòng khi người chơi không cài DLC hoặc mod vùng phụ trợ.

---

## 3. Mở Rộng Bằng C#: `PlayerFeature<T>`, `GameFeature<T>` & `ExtEnum`

Khi cần cơ chế riêng (nhảy siêu cao, lướt, kỹ năng bấm phím, tương tác vật phẩm đặc biệt), có **hai cách tiếp cận** sạch sẽ trong C#:

### Cách 1: Dùng SlugBase Custom Feature API (Khuyến nghị nếu muốn tái sử dụng qua JSON & hỗ trợ hot-reload)
Tạo `PlayerFeature<T>` (truy vấn theo `Player`) hoặc `GameFeature<T>` (truy vấn theo `RainWorldGame`) bằng các factory trong `SlugBase.Features.FeatureTypes` (`PlayerBool`, `PlayerInt`, `PlayerFloat`, `PlayerString`, `PlayerColor`, `GameBool`,...) hoặc constructor tùy biến `new GameFeature<T>(id, json => ...)`:

```csharp
using System.Collections.Generic;
using BepInEx;
using SlugBase;
using SlugBase.Features;
using static SlugBase.Features.FeatureTypes;

namespace MyAuthor.ScholarMod;

[BepInPlugin("myauthor.scholar", "The Scholar", "1.0.0")]
[BepInDependency("slime-cubed.slugbase", BepInDependency.DependencyFlags.HardDependency)]
public sealed class ScholarPlugin : BaseUnityPlugin
{
    // Đặt static readonly trực tiếp trong Plugin (đảm bảo khởi tạo ngay lúc mod load!)
    public static readonly PlayerFeature<float> SuperJump = PlayerFloat("scholar/super_jump");
    public static readonly PlayerFeature<bool> DualWield = PlayerBool("scholar/dual_wield");

    // Feature kiểu phức tạp tự parse JSON:
    public static readonly GameFeature<Dictionary<CreatureTemplate.Type, float>> CustomDamageMult =
        new("scholar/damage_mult", json =>
        {
            var dict = new Dictionary<CreatureTemplate.Type, float>();
            foreach (var pair in json.AsObject())
                dict[new CreatureTemplate.Type(pair.Key)] = pair.Value.AsFloat();
            return dict;
        });

    public void OnEnable()
    {
        On.Player.Jump += Player_Jump;
        On.Player.Grabability += Player_Grabability;

        // Đăng ký sự kiện nếu cần cập nhật trạng thái runtime khi người dùng hot-reload JSON:
        SlugBaseCharacter.Refreshed += OnSlugBaseRefreshed;
    }

    private static void Player_Jump(On.Player.orig_Jump orig, Player self)
    {
        orig(self);
        if (SuperJump.TryGet(self, out float power))
        {
            self.jumpBoost *= 1f + power;
        }
    }

    private static Player.ObjectGrabability Player_Grabability(On.Player.orig_Grabability orig, Player self, PhysicalObject obj)
    {
        if (obj is Spear && DualWield.TryGet(self, out bool dual) && dual)
            return Player.ObjectGrabability.OneHand;
        return orig(self, obj);
    }

    private static void OnSlugBaseRefreshed(SlugBaseCharacter character)
    {
        // Cập nhật cache động nếu cần (chỉ kích hoạt khi đang ở trong game)
    }
}
```

> **Lưu ý khởi tạo**: `Feature<T>` đăng ký với SlugBase ngay trong constructor của nó. Nếu bạn đặt field `static readonly` ở một class tách biệt mà chưa từng được đụng tới lúc `OnEnable`/`OnModsInit`, static constructor của class đó sẽ chưa chạy và SlugBase sẽ báo lỗi JSON không nhận diện được feature! Luôn đặt trực tiếp trong `Plugin` hoặc gọi một hàm `Init()` rỗng trên class chứa feature trong `OnEnable()`.

### Cách 2: Tra cứu trực tiếp `SlugcatStats.Name` ExtEnum do SlugBase đăng ký
Nếu cơ chế chỉ dành riêng cho 1 slugcat và không cần tham số JSON:
```csharp
public static SlugcatStats.Name ScholarName = null!;

// Trong OnModsInit (sau khi SlugBase đã đăng ký JSON):
ScholarName = new SlugcatStats.Name("Scholar", register: false);

// Trong các hook Player:
if (self.slugcatStats.name == ScholarName) { /* ... */ }
```

---

## 4. Extended SlugBase Features (DLC Mechanics & Watcher Color Fade)

Thay vì viết hàng trăm dòng IL hook để sao chép kỹ năng của Downpour hoặc Watcher, cộng đồng sử dụng mod mở rộng **[Extended SlugBase Features](https://github.com/MagicaJaphet/Extended-Slugbase-Features)** (Workshop `3469789934`, tương thích cả MSC lẫn Watcher):

- **Game Features mở rộng**: `limited_cycles` (kiểu Hunter permadeath), `creature_relationships` (ghi đè quan hệ tĩnh theo `CreatureTemplate.Relationship.Type`), `overseer_overwrite`, `get_karma_from_scavs` [MSC], `ghost_pings` [MSC], `can_pass_OE_gate` [MSC], `max_slugpup_spawns` [MSC], `spawn_karma_flowers`, `enlightened` (nói chuyện Echo/Moon không cần Mark), `has_id_drone` [MSC], `can_access_whitetokens` [MSC], `reveal_mark_overtime`, `start_position`, `start_stomach_item`.
- **Player Features mở rộng**: `grapple_tongue` [MSC], `grab_overrides`, `bite_lethality_mutliplier`, `object_interactions`, `body_warmth` [MSC/Watcher], `only_tosses_spears`, `no_stun_grasp_penalty`, `take_spears_from_wall`, `explosive_jump` [MSC], `gills` [MSC], `spear_specks` [MSC], `crafting` [MSC], `saint_eyes` [MSC], `can_slam` [MSC], `cant_swallow_objects`.
- **Tích hợp màu kiểu Watcher trong `custom_colors`**: Hỗ trợ `"story_fade"`, `"arena_fade"`, `"darkness_variance"` (tự đổi tông màu khi phòng tối như The Watcher), và nhận tọa độ palette `[x, y]` (vd `[2, 0]` = màu đen chuẩn của palette hiện tại, tránh bị trong suốt khi đặt màu đen tuyệt đối `#000000`).
- **API C# mở rộng**: Attribute `[RequiresDLC(MSC: bool, Watcher: bool, mutuallyExclusive: bool)]`, `Player.ProcessFood(float)`, `JsonObject.TryGet<T>(...)`.

---

## 5. Đồ Họa Tùy Chỉnh: Dress My Slugcat (DMS) vs Thuần C# (`PlayerGraphics`)

### 5.1. Dùng Dress My Slugcat (DMS — Khuyến nghị cho sprite sheet & tùy biến người chơi)
- **Repo**: [MatheusVigaro/DressMySlugcat](https://github.com/MatheusVigaro/DressMySlugcat) (Workshop `2948971756`, đã cập nhật tương thích Watcher và Rain Meadow).
- **Cấu trúc skin pack không cần code**:
  Tải `ModTemplate.zip` từ GitHub Releases của DMS và đặt trong `your-mod/dressmyslugcat/<unique_skin_folder>/`:
  - `metadata.json`:
    ```json
    {
      "id": "author.scholar_skin",
      "name": "The Scholar",
      "author": "AuthorName"
    }
    ```
  - Các spritesheet + atlas `.txt` tương ứng (`body.png`/`.txt`, `head.png`/`.txt`, `face.png`/`.txt`, `tail.png`/`.txt`, `legs.png`, `arms.png`,...). Vẽ bằng **màu trắng** nếu muốn nhận màu tùy chỉnh từ `custom_colors`/menu *Get Fancy*.
  - **Hỗ trợ bất đối xứng (Asymmetry)**: DMS tự nhận sprite tiền tố `Left` và `Right` (vd `LeftHeadA0`, `RightHeadA0`) để vẽ 2 bên trái/phải khác nhau khi quay mặt.
- **Tích hợp C# API của DMS** (gán skin mặc định cho Slugcat hoặc thêm bộ phận mới vào menu *Get Fancy*):
  ```csharp
  using DressMySlugcat;
  using UnityEngine;

  // Đặt trong class tách riêng (nếu DMS là SoftDependency, nhớ áp dụng mẫu cách ly JIT từ Guide 01!)
  public static void RegisterDmsDefaults()
  {
      // 1. Gán skin & đuôi mặc định cho Slugcat của bạn:
      SpriteDefinitions.AddSlugcatDefault(new Customization
      {
          Slugcat = "Scholar",
          PlayerNumber = 0,
          CustomTail = new CustomTail
          {
              IsCustom = true,
              Length = 5f,
              Wideness = 1.2f,
              Roundness = 0.2f,
              Lift = 0f,
              Color = new Color(0.58f, 0.19f, 0.63f)
          },
          CustomSprites = new()
          {
              new CustomSprite { Sprite = "HEAD", SpriteSheetID = "author.scholar_skin", Enforce = false },
              new CustomSprite { Sprite = "FACE", SpriteSheetID = "author.scholar_skin", Enforce = false }
          }
      });

      // 2. (Tùy chọn) Đăng ký loại sprite bộ phận mới cho phép DMS thay thế:
      SpriteDefinitions.AddSprite(new SpriteDefinitions.AvailableSprite
      {
          Name = "SCARF",
          Description = "Scarf",
          GallerySprite = "ScholarScarf0",
          RequiredSprites = new() { "ScholarScarf0", "ScholarScarf1" }
      });
  }
  ```

### 5.2. Thay thế hoặc thêm Sprite thuần C# (Không phụ thuộc DMS)
Để thay các sprite có sẵn trên `PlayerGraphics` mà không cần cài DMS, tạo atlas đặt tại `your-mod/atlases/ScholarFace.png` + `ScholarFace.txt` (đổi mọi tên phần tử `Face*` thành `ScholarFace*`), nạp trong `OnModsInit` rồi hoán đổi `element` trong `PlayerGraphics.DrawSprites`:

**Bảng chỉ số Sprite chuẩn trên `PlayerGraphics` (`sLeaser.sprites[i]`)**:
`0` = Body, `1` = Hips, `2` = Tail (`TriangleMesh`), `3` = Head, `4` = Legs, `5` = Right Arm, `6` = Left Arm, `7` = Right Hand, `8` = Left Hand, `9` = Face, `10` = Glow, `11` = Pixel/Mark.

```csharp
private static FAtlas? _scholarFaceAtlas;

// Trong OnModsInit:
_scholarFaceAtlas ??= Futile.atlasManager.LoadAtlas("atlases/ScholarFace");
On.PlayerGraphics.DrawSprites += PlayerGraphics_DrawSprites;

private static void PlayerGraphics_DrawSprites(
    On.PlayerGraphics.orig_DrawSprites orig, PlayerGraphics self,
    RoomCamera.SpriteLeaser sLeaser, RoomCamera rCam, float timeStacker, Vector2 camPos)
{
    orig(self, sLeaser, rCam, timeStacker, camPos);
    if (_scholarFaceAtlas == null || self.player.slugcatStats.name.value != "Scholar") return;

    string? elemName = sLeaser.sprites[9]?.element?.name;
    if (elemName != null && elemName.StartsWith("Face") &&
        _scholarFaceAtlas._elementsByName.TryGetValue("Scholar" + elemName, out FAtlasElement customFace))
    {
        sLeaser.sprites[9].element = customFace;
    }
}
```

> **Thêm sprite hoàn toàn mới (cánh, sừng, khăn choàng)**: Cần hook đồng thời 4 hàm của `PlayerGraphics`:
> 1. `InitiateSprites`: tăng kích thước mảng `Array.Resize(ref sLeaser.sprites, oldLen + extraCount)` và lưu chỉ số khởi đầu bằng `ConditionalWeakTable` (xem Guide 05).
> 2. `AddToContainer`: thêm các sprite mới vào đúng `rCam.ReturnFContainer("Midground")` (hoặc `"Foreground"`).
> 3. `DrawSprites`: cập nhật `x`, `y`, `rotation`, `scaleX` dùng `Vector2.Lerp(lastPos, pos, timeStacker) - camPos`.
> 4. `ApplyPalette`: cập nhật màu theo `palette` hoặc màu `PlayerGraphics.SlugcatColor(slugcatStats.name)` / `CustomColors`.

---

## 6. Custom Timelines (`SlugcatStats.Timeline` — Watcher 1.10+) & World States

### 6.1. Thay đổi cốt lõi từ Downpour 1.9 sang Watcher 1.10+
- **Downpour 1.9**: Mỗi slugcat gắn cứng với 1 vị trí dòng thời gian dựa trên `SlugcatStats.Name`. Trong SlugBase 1.9, bạn dùng `"world_state"`, `"timeline_before"`, `"timeline_after"` ngay trong file nhân vật.
- **The Watcher 1.10+**: Game tách hẳn **`SlugcatStats.Timeline`** thành một `ExtEnum` riêng biệt độc lập với **`SlugcatStats.Name`**!
  - Thứ tự Timeline chuẩn của game: `Spear` → `Artificer` → `Sofanthiel` (Inv) → `Red` → `Gourmand` → `White` → `Yellow` → `Rivulet` → `Saint` (và `Watcher` nằm nhánh riêng).
  - Trong **SlugBase 2+ (Watcher)**, cách làm chuẩn là tạo file định nghĩa timeline riêng tại `slugbase/timelines/scholar_timeline.json`, sau đó trỏ `"world_state": ["ScholarTimeline", "Red"]` trong file nhân vật:
    ```json
    {
      "id": "ScholarTimeline",
      "base": [ "Red", "White" ],
      "insert_before": "Red"
    }
    ```
    *(Nếu chỉ đặt tên nhân vật ở đầu `"world_state"` mà không tạo file timeline, SlugBase vẫn tự tạo timeline point tương thích ngược, nhưng file `slugbase/timelines/*.json` linh hoạt hơn và cho phép nhiều nhân vật dùng chung 1 timeline.)*

### 6.2. Cơ chế kế thừa & ghi đè của World State (ưu tiên từ trái sang phải)

| Loại dữ liệu | Cách SlugBase & Game chọn phiên bản ghi đè |
|---|---|
| `*_settings.txt`, `map_XX.txt/.png`, `properties.txt`, `displayname.txt` | Chọn file `-<TimelineOrSlug>` đầu tiên tồn tại theo thứ tự mảng `world_state`, rồi mới về file mặc định không hậu tố. |
| `world_XX.txt` | Chọn phần tử hợp lệ đầu tiên có **được nhắc tên bất kỳ đâu trong file**. Nếu muốn file world dùng cấu hình sạch cho riêng slugcat mà không kế thừa mục trước đó, có thể thêm dòng giữ chỗ vô hại `Scholar : DISCONNECTED` trong `CONDITIONAL LINKS`. |
| **Spawns Override (Tính năng SlugBase)** | Tạo file `world/XX/Spawns_XX-<Name>.txt` để **thay thế toàn bộ mục `CREATURES`** của vùng `XX` mà không phải dùng `modify/world/XX/world_XX.txt`! |
| **Story & Optional Regions** | `story_regions`: danh sách thêm (`"XX"`) hoặc bớt (`"-LM"`) vùng bắt buộc cho Passage Wanderer (hoặc dùng `MetaProperties.txt` của CRS). Mọi story/optional region của các timeline trong `world_state` đều tự thêm vào `optional_regions`. |
| **Region Equivalences** | Dùng `world/LM/Equivalences.txt` (vd `SL-Artificer,SL-Spear`) để thay thế vùng `SL` bằng `LM`. Muốn hủy kế thừa equivalence cho `Scholar`, tạo `world/SL/Equivalences.txt` chứa `SL-Scholar`. |
| **Broken Shelters** | Lấy theo slugcat đầu tiên có định nghĩa trong `properties.txt`; muốn xóa broken shelter kế thừa, thêm dòng `Broken Shelters: Scholar: ` (để trống danh sách). |
| **Room Objects (Tokens, Filters, Triggers)** | Dùng trực tiếp `SlugcatStats.Name` (ID đầu tiên). |

---

## 7. Story Menu Scenes, Depth Maps, Slideshows, Dreams & Endings

### 7.1. Menu Scenes & Depth Maps (1366 × 768 px)
Mọi cảnh nền chọn nhân vật, màn hình ngủ, chết, đói, hay từng khung của Slideshow đều là **MenuScene** gồm 2 chế độ:
- **Flat Mode** (dành cho cấu hình Low Quality): 1 ảnh phẳng 1366×768 (`"flatmode": true`).
- **Layered Mode**: Nhiều lớp PNG xếp từ **sau ra trước** (lớp liệt kê cuối cùng nằm trên cùng).
  - **Depth Map**: Ghép ảnh bản đồ độ sâu có **cùng kích thước ngay bên dưới** ảnh chính (ảnh có chiều cao gấp đôi, khi dùng shader khác `Basic` game tự chia đôi chiều cao). Màu **Đen** = đứng yên/mờ nền; màu **Đỏ** = nét/chịu hiệu ứng parallax mạnh theo chuột hoặc camera (luôn làm mờ nhẹ rìa chuyển tiếp giữa đỏ và đen để tránh bóng đôi!).
  - **8 Menu Shaders**: `Normal` (`SceneBlur`), `Lighten`, `LightEdges`, `Overlay`, `SoftLight`, `Multiply`, `Rain` (không depth map), `Basic` (phẳng, không depth map).
  - Chỉnh vị trí trực tiếp trong game bằng Dev Tools: `N+C` kéo các lớp, `B` lưu `Positions.txt`.

#### Ví dụ `slugbase/scenes/slugcat_scholar.json`:
```json
{
  "id": "Slugcat_Scholar",
  "scene_folder": "slugbase/scenes/slugcat_scholar",
  "images": [
    { "name": "flat",       "pos": [  0,   0], "depth": -1.0, "flatmode": true },
    { "name": "background", "pos": [442, 134], "depth":  3.5 },
    { "name": "scholar",    "pos": [516, 185], "depth":  2.8, "shader": "Basic" },
    { "name": "foreground", "pos": [301,  18], "depth":  1.5 }
  ],
  "idle_depths": [2.3, 2.9],
  "glow_pos": [730, 335],
  "mark_pos": [740, 575],
  "select_menu_pos": [-10, 100],
  "slugcat_depth": 2.8,
  "dream_override": false
}
```

### 7.2. Slideshows (Intro & Ending Cutscenes)
- **Qua SlugBase JSON** (`slugbase/slideshows/scholar_intro.json`): Khai báo `"id"`, `"slideshow_folder"`, `"next_process"` (`"Game"`, `"Credits"`, `"Statistics"`, `"MainMenu"`, `"SleepScreen"`, `"SlugcatSelect"`,...), `"music": { "name": "RW_Intro_Theme", "fade_in": 40 }` (nhạc nằm ở `music/songs/*.mp3`), và mảng `"scenes"` với `fade_in_start`, `fade_in_end`, `fade_out_start`, `images`, `camera_path: [[x, y, depth0to1], ...]`.
- Gắn vào nhân vật qua `"intro_slideshow"` (chạy khi bắt đầu save mới) và `"outro_slideshow"` (chạy sau Void Sea).
- Chỉnh keyframe camera trực quan trong game bằng Dev Tools Cutscene Controls: bấm `M` mở timeline, `J`/`K` thêm/xóa keyframe, `O` chỉnh depth, `I` xem thử, `B` lưu ra `camera.txt` (khi bật timeline) hoặc `positions.txt` (khi tắt timeline).
- **Kích hoạt thủ công Ending / Slideshow bằng C#** (ví dụ từ một `RoomSpecificScript` khi nhân vật tới phòng kết thúc):
  ```csharp
  var game = room.game;
  game.GetStorySession.saveState.deathPersistentSaveData.ascended = true; // (tùy chọn, đổi select_menu_scene_ascended)
  game.manager.nextSlideshow = new SlideShow.SlideShowID("Scholar_Outro", register: false);
  game.manager.RequestMainProcessSwitch(ProcessManager.ProcessID.SlideShow, fadeOutSeconds: 2.5f);
  ```

### 7.3. Custom Dreams (Giấc Mơ Khi Ngủ)
Để tự lập trình chuỗi giấc mơ tùy chỉnh (đặt `"has_dreams": true`, `"use_default_dreams": false` trong SlugBase JSON):
1. Đăng ký `ExtEnum` `DreamsState.DreamID` (vd `ScholarDream1`) và `Menu.MenuScene.SceneID` (hoặc tạo scene qua SlugBase `slugbase/scenes/*.json`).
2. Hook 2–3 điểm cốt lõi:
   - `On.DreamsState.StaticEndOfCycleProgress` (hoặc `DreamsState.EndOfCycleProgress` / `IfSleepNowIsThereADreamComingUp`): kiểm tra điều kiện (số cycle, vùng hiện tại, gặp Iterator,...) để quyết định gán `upcomingDream = ScholarDream1`.
   - `On.Menu.DreamScreen.SceneFromDream`: ánh xạ `ScholarDream1` → `MenuScene.SceneID` tương ứng (nếu là dream tương tác chơi được như Artificer thì xử lý ở `RainWorldGame` / `RoomSpecificScript` cùng `Player.InputPackage`).

### 7.4. Room Specific Scripts (Kịch Bản Riêng Cho Phòng)
Kế thừa `UpdatableAndDeletable` và thêm vào phòng khi hook `On.RoomSpecificScript.AddRoomSpecificScript`:
```csharp
On.RoomSpecificScript.AddRoomSpecificScript += (orig, room) =>
{
    orig(room);
    if (room.abstractRoom.name == "XX_FINAL" &&
        room.game.IsStorySession &&
        room.game.StoryCharacter == ScholarName)
    {
        room.AddObject(new ScholarEndingScript(room));
    }
};
```
*(Luôn chú ý null-check `room.game.Players`, hỗ trợ nhiều người chơi cho Jolly Co-op thay vì chỉ kiểm tra `Players[0]`, và tự gọi `Destroy()` khi hoàn tất!)*

---

## 8. Nguồn Tham Khảo Chính Thống

- **SlugBase Official Docs & GitHub**:
  - [SlugBase Getting Started & Custom Scenes/Slideshows/Timelines](https://slimecubed.github.io/slugbase/articles/gettingstarted.html)
  - [SlugBase Built-In Features](https://slimecubed.github.io/slugbase/articles/features.html)
  - [SlugBase Writing Custom Features](https://slimecubed.github.io/slugbase/articles/custom-features.html)
  - [SlugBase World State Tutorial](https://slimecubed.github.io/slugbase/articles/world-state-tutorial.html)
  - [SlimeCubed/SlugBaseRemix](https://github.com/SlimeCubed/SlugBaseRemix) & [SlimeCubed/SlugTemplate](https://github.com/SlimeCubed/SlugTemplate)
  - [MagicaJaphet/Extended-Slugbase-Features](https://github.com/MagicaJaphet/Extended-Slugbase-Features)
- **Rain World Modding Wiki & DMS**:
  - [Creating a Custom Slugcat](https://rainworldmodding.miraheze.org/wiki/Creating_a_Custom_Slugcat), [SlugBase](https://rainworldmodding.miraheze.org/wiki/SlugBase), [Extended SlugBase Features](https://rainworldmodding.miraheze.org/wiki/Extended_SlugBase_Features)
  - [Dress My Slugcat](https://rainworldmodding.miraheze.org/wiki/Dress_My_Slugcat) & [MatheusVigaro/DressMySlugcat](https://github.com/MatheusVigaro/DressMySlugcat)
  - [Custom Player Graphics (without DMS)](https://rainworldmodding.miraheze.org/wiki/Custom_Player_Graphics_(without_DMS))
  - [Slideshows and Scenes](https://rainworldmodding.miraheze.org/wiki/Slideshows_and_Scenes) & [Creating a Room Script](https://rainworldmodding.miraheze.org/wiki/Creating_a_Room_Script)
