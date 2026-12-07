# 02 — Kiến Trúc Region, World Files, Room Settings, RegionKit, CRS & Công Cụ Thiết Kế

> **Phạm vi tài liệu**: Hướng dẫn toàn diện từ cấu trúc thư mục region cơ bản đến tinh chỉnh chuyên sâu (`world_XX.txt`, `properties.txt`, `map_XX.txt`, `locks.txt`, room geometry/image/palettes, Conditional Links, Preprocessor Conditions, RegionKit, CRS, Dev Tools, Rained/FloodForge/Warp) dựa trên [Rain World Modding Wiki](https://rainworldmodding.miraheze.org/wiki/Main_Page) cập nhật cho cả **Downpour (v1.9.x)** và **The Watcher (v1.10+ / v1.11.x)**.

---

## Mục Lục

1. [Cấu Trúc Thư Mục Một Region Hoàn Chỉnh & Quy Ước Tên (2 Chữ vs 4 Chữ Watcher)](#1-cấu-trúc-thư-mục-một-region-hoàn-chỉnh--quy-ước-tên-2-chữ-vs-4-chữ-watcher)
2. [`world_XX.txt`: Kết Nối Room, Tags, Sinh Vật, Lineage & Conditional Links](#2-world_xxtxt-kết-nối-room-tags-sinh-vật-lineage--conditional-links)
3. [`properties.txt`: Thuộc Tính Region & Watcher 1.10+ Properties](#3-propertiestxt-thuộc-tính-region--watcher-110-properties)
4. [Cổng Vùng (`GATE_XX_YY`), `locks.txt`, `egates.txt` & Extended Gates](#4-cổng-vùng-gate_xx_yy-lockstxt-egatestxt--extended-gates)
5. [Định Dạng Room (`.txt`, Level Image `.png`, Palettes & Room Settings)](#5-định-dạng-room-txt-level-image-png-palettes--room-settings)
6. [Bản Đồ Vùng (`map_XX.txt`, `map_XX.png`, `map_image_XX.txt`) & Ripple Streams](#6-bản-đồ-vùng-map_xxtxt-map_xxpng-map_image_xxtxt--ripple-streams)
7. [RegionKit: Dependency Toàn Năng Cho Custom Region](#7-regionkit-dependency-toàn-năng-cho-custom-region)
8. [Custom Regions Support (CRS): Art, Pearls, Broadcasts, Challenges & MetaProperties](#8-custom-regions-support-crs-art-pearls-broadcasts-challenges--metaproperties)
9. [Hệ Sinh Thái Công Cụ: Rained, FloodForge, Dev Tools, Warp & Baking](#9-hệ-sinh-thái-công-cụ-rained-floodforge-dev-tools-warp--baking)
10. [Quy Ước & Tính Năng Region Đặc Thù Của The Watcher (v1.10+ / v1.11+)](#10-quy-ước--tính-năng-region-đặc-thù-của-the-watcher-v110--v111)
11. [Nguồn Tham Khảo Chính Thống](#11-nguồn-tham-khảo-chính-thống)

---

## 1. Cấu Trúc Thư Mục Một Region Hoàn Chỉnh & Quy Ước Tên (2 Chữ vs 4 Chữ Watcher)

Mọi đường dẫn file đều tương đối theo `RainWorld_Data/StreamingAssets/` (và không phân biệt hoa/thường trên Windows, nhưng nên nhất quán chữ thường cho tên thư mục và chữ hoa cho acronym khi cần rõ ràng).

```text
your-region-mod/
├── modinfo.json
├── modify/
│   └── world/
│       ├── regions.txt                     # [MERGE] thêm mã region XX
│       ├── gates/
│       │   ├── locks.txt                   # [ADD] yêu cầu karma cho cổng
│       │   └── egates.txt                  # (tùy chọn) đánh dấu cổng điện
│       └── su/
│           └── world_su.txt                # [MERGE] nối cổng vào region gốc (vd SU)
├── palettes/
│   └── palette999.png                      # 32x16 PNG (đăng ký số trên Palette Lease!)
├── world/
│   ├── gates/
│   │   ├── GATE_XX_SU.txt                  # File hình học cổng (BẮT BUỘC prefix GATE_)
│   │   ├── GATE_XX_SU_1.png                # Screen render cổng
│   │   └── GATE_XX_SU_settings.txt         # Settings cổng
│   ├── xx/
│   │   ├── world_xx.txt                    # BẮT BUỘC duy nhất để region load được
│   │   ├── properties.txt                  # Thuộc tính chung (và properties-Red.txt...)
│   │   ├── displayname.txt                 # 1 dòng tên hiển thị (và displayname-Red.txt...)
│   │   ├── regioncolor.txt                 # Màu pip Wanderer: R, G, B[, A] trong [0..1]
│   │   ├── map_xx.txt                      # Vị trí canon/dev & kết nối bản đồ HUD
│   │   ├── map_xx.png                      # Ảnh bản đồ HUD 3 lớp
│   │   ├── map_image_xx.txt                # Tọa độ room trên ảnh map_xx.png
│   │   ├── xx_settingstemplate_inside.txt  # Room Settings Templates khai báo ở properties.txt
│   │   ├── echoSettings.txt                # (Nếu dùng RegionKit Echo Extender)
│   │   └── echoConv.txt                    # (Nếu dùng RegionKit Echo Extender)
│   └── xx-rooms/                           # CHÚ Ý: dấu gạch ngang `-`, KHÔNG phải `_`!
│       ├── xx_a01.txt                      # BẮT BUỘC prefix XX_
│       ├── xx_a01_1.png                    # Screen 1 (1400x800 RGB)
│       ├── xx_a01_settings.txt             # Dev Tools settings
│       └── xx_s01.txt                      # Shelter
└── levels/                                 # Chỉ dùng tạm để test Arena (xóa trước khi release!)
```

### Quy tắc Acronym (Mã Vùng) & Tránh Xung Đột
- **Vanilla & Downpour (1.9)**: Acronym gồm **2 ký tự** (`SU`, `HI`, `CC`, `UW`, `SS`, `MS`, `OE`,...). Cộng đồng quản lý danh sách đặt chỗ tránh đụng mã trên [Region Acronym Lease Spreadsheet](https://docs.google.com/spreadsheets/d/14wt42_ZalI5di8zpUFx3WvPWldC_L7SwIbgb_TxOpUk/edit#gid=634960091) (chỉ đăng ký khi region đã có nhiều room hoàn chỉnh).
- **The Watcher (1.10+)**: Mở rộng hỗ trợ acronym **4 ký tự** (thường bắt đầu bằng `W`, ví dụ `WARA` Shattered Terrace, `WORA` Outer Rim, `WDSR` Decaying Tunnels, `WARE` Heat Ducts, `WRFA`, `WRSA`, `WAUA`). Khi dùng mã 4 ký tự, mọi tên file vẫn giữ nguyên quy tắc: `world/wora/world_wora.txt`, `world/wora-rooms/wora_a01.txt`, `GATE_WORA_XX`.
- **Đăng ký region vào `regions.txt`** bằng Modification File (`modify/world/regions.txt`) thay vì ghi đè:
```text
[MERGE]
XX
[ENDMERGE]
```
*(Ưu tiên `[MERGE]` hơn `[ADD]` vì `[MERGE]` tự chống trùng lặp dòng.)*

> **Lưu ý về thứ tự tìm file room của game**: Game tìm `world/XX-rooms/` (hoặc `world/gates/` nếu bắt đầu bằng `GATE_`), và cuối cùng fallback sang `levels/`. Bất kỳ room nào nằm ở `levels/` sẽ hiện trong menu Arena — hữu ích để test nhanh nhưng không được bỏ quên khi phát hành.

---

## 2. `world_XX.txt`: Kết Nối Room, Tags, Sinh Vật, Lineage & Conditional Links

### 2.1. Bố cục 4 khối (Sections)
File `world_XX.txt` gồm 2 khối bắt buộc (`ROOMS`, `CREATURES`) và 2 khối tùy chọn (`CONDITIONAL LINKS`, `BAT MIGRATION BLOCKAGES`).

> **QUY TẮC BẮT BUỘC**: Khối `CONDITIONAL LINKS` **PHẢI đặt trước** khối `ROOMS`!

```text
CONDITIONAL LINKS
// Ghi đè kết nối hoặc ẩn/thay thế room theo Timeline
END CONDITIONAL LINKS

ROOMS
// Định nghĩa room, thứ tự cổng ra và các tag
END ROOMS

CREATURES
// Spawn sinh vật & Lineage
END CREATURES

BAT MIGRATION BLOCKAGES
// Danh sách room chặn đường di cư của dơi (batfly)
END BAT MIGRATION BLOCKAGES
```

### 2.2. Khối `ROOMS`: Đánh số Exit & Room Tags
Cú pháp: `XX_ROOMNAME : Conn0, Conn1, Conn2 : TAG1, TAG2`

- **Quy tắc đánh số Exit (từ 0)**: Dựa theo tọa độ **Exit Node** (KHÔNG phải vị trí miệng ống shortcut!). Sắp xếp **từ trên xuống dưới**, cùng độ cao thì **từ trái sang phải**. Dùng phím `M` hoặc Map Tab trong Dev Tools để xem chỉ số thực tế.
- **Kết nối không dùng**: ghi `DISCONNECTED` (phân biệt HOA/thường). Nếu room có nhiều exit hơn số mục liệt kê, các exit dư tự thành `DISCONNECTED`.
- **Tránh kết nối trùng lặp**: Không nối 2 exit khác nhau của room A thẳng tới cùng room B (game không phân biệt được đích đến cụ thể — hãy chèn phòng nhỏ trung gian).

| Tag | Chức năng | Lưu ý quan trọng |
|---|---|---|
| `SHELTER` | Biến room thành phòng ngủ (shelter). | **PHẢI kín hoàn toàn (enclosed)**, nếu hở sẽ treo game! Lưu ý khác với `ROOMS` quét exit row-major từ trên-trái, logic quét điểm hồi sinh của Shelter chạy **column-major từ dưới-trái** — và do bug `break` trong vòng lặp lồng nhau, các shelter có nhiều exit vẫn chạy vòng lặp `while` quét trên **TẤT CẢ** exit (nếu bất kỳ đường quét nào đụng ô trống ra mép buffer sẽ gây đứng hình treo game khi load; cửa shelter hoạt ảnh đặt ở kết nối đầu tiên). |
| `ANCIENTSHELTER` | Shelter kiểu cổ đại (Outer Expanse, như `OE_S05x`). | Dùng cho Downpour/Watcher. |
| `GATE` | Đánh dấu cổng chuyển vùng. | Exit phía region bên kia luôn ghi `DISCONNECTED`. |
| `SWARMROOM` | Kích hoạt tổ dơi (Batfly Hive) trong room. | Nếu đặt Bat Hive mà thiếu tag này, tổ dơi sẽ luôn bất hoạt. |
| `PERF_HEAVY` | Abstractize phòng nhanh hơn khi người chơi rời đi. | Giảm lag cho các phòng quá rộng. |
| `SCAVOUTPOST` | Trạm thu phí Scavenger. | Phải đặt kèm Dev Tools object `ScavengerOutpost`. |
| `SCAVTRADER` | Thương nhân Scavenger. | Phải đặt kèm Dev Tools object `TradeOutpost`. |
| `NOTRACKERS` | Không lưu key-item tracker trong phòng này. | Cho tùy chọn Remix *Key item tracking*. |
| `ARENA` | Sinh vật nằm yên trong hang tới khi bị `HRGuard` kích hoạt. | Yêu cầu MSC (Downpour). |

### 2.3. Khối `CREATURES` & Hệ Thống Lineage

Cú pháp cơ bản:
```text
(TimelineFilter){CustomCondition}XX_ROOM : DenIndex-CreatureName-{Tag1,Tag2}-Count
```
- **Quy tắc đánh số Den**: Đếm **tiếp nối sau các Exit** của room! Ví dụ room có 3 exit (`0, 1, 2`) thì Creature Den đầu tiên mang số **`3`**.
- **Phòng đặc biệt `OFFSCREEN`**: Dành cho sinh vật bay/bơi/đi từ ngoài bản đồ như `Vulture`, `KingVulture`, `MirosVulture`, `Scavenger`, `ScavengerElite`, `ScavengerTemplar`, `ScavengerDisciple`, `MirosBird`, `BigEel` (Leviathan), `Deer`, `SkyWhale`, `DrillCrab`, `Loach`, `RotLoach`, `MothGrub`. Dùng den `0` (vd: `OFFSCREEN : 0-Vulture-2`).
- **Cảnh báo bộ nhớ Save**: Mục `CREATURES` chỉ đọc khi region **chưa được lưu trong save chiến dịch**. Khi sửa spawn lúc dev, bạn phải **reset save** HOẶC thêm dòng `clean spawns` trong `setup.txt` (hoặc dùng mod *Spawn Resetter*).

#### Tóm tắt Creature Codenames theo DLC (`*` = phân biệt hoa thường)

| Nhóm | Vanilla | Downpour (MSC / Any DLC) | The Watcher (v1.10+ TW) |
|---|---|---|---|
| **Lizards** | `Pink`, `Green`, `Blue`, `Yellow`, `White`, `Black`, `Cyan`, `Red` | `Caramel` (`SpitLizard*`), `Eel`, `Strawberry` (`ZoopLizard*`), `Train` (MSC) | `Blizzard`, `Basilisk`, `Indigo`/`Skink`, `PeachLizard*` |
| **Insects** | `Spider`, `SmallCentipede*`, `Centipede`, `RedCentipede`, `DropBug`, `BigSpider`, `SpitterSpider`, `EggBug` | `AquaCenti`, `MotherSpider`, `Yeek`, `FireBug` (MSC) | `BigMoth`, `SmallMoth`, `Frog` |
| **Amphibians** | `Salamander`, `Leech`, `SeaLeech`, `JetFish`, `Snail` | `JungleLeech*` | `Barnacle`, `Tardigrade`/`Seapig`, `Angler` |
| **Flying** | `CicadaA`, `CicadaB`, `Cicada` (random A/B), `BigNeedleWorm*`, `SmallNeedleWorm`, `Centiwing*` | — | — |
| **Offscreen** | `BigEel`/`Leviathan`, `Vulture`, `KingVulture`, `Scavenger*`, `MirosBird`, `Deer*` | `MirosVulture`, `ScavengerElite` | `SkyWhale`, `DrillCrab`, `ScavengerTemplar`, `ScavengerDisciple`, `Loach`, `RotLoach*`/`RotBehemoth`, `MothGrub` |
| **Other / Placed** | `LanternMouse`, `GarbageWorm`, `TubeWorm`, `PoleMimic`/`Mimic`, `TentaclePlant`, `BrotherLongLegs*`, `DaddyLongLegs` | `TerrorLongLegs`, `Inspector`, `HunterDaddy` (MSC) | *(Dạng PlacedObject trong room)*: `SandGrub`, `BigSandGrub`, `BoxWorm`, `FireSprite`, `Rattler`, `Rat`, `TowerCrab` |

*(Cảnh báo: Không spawn `StowawayBug` hay `SlugNPC` từ `world_XX.txt` vì có thể treo game — dùng `PlacedObject` tương ứng.)*

#### Bảng Creature Tags (`{...}`) đầy đủ (bao gồm Watcher 1.10+)

| Tag | Áp dụng cho / Phiên bản | Tác dụng |
|---|---|---|
| `{PreCycle}` / `{Ignorecycle}` / `{Night}` | Mọi sinh vật | Thức trong precycle / không về hang cuối cycle / chỉ thức ban đêm. |
| `{TentacleImmune}` / `{Lavasafe}` | Mọi sinh vật | Miễn bị xúc tu DLL/Wormgrass tóm / miễn nhiễm dung nham/nước độc. |
| `{Voidsea}` | RedLizard, RedCentipede, BigSpider, DLL/BLL/TLL, BigEel, CyanLizard (MSC) | Hóa vàng + Lavasafe. |
| `{Winter}` | Lizards, Yeek, họ BigSpider (MSC/TW) | Ngoại hình mùa đông. |
| `{AlternateForm}` | SmallCentipede (xanh lục), DLL/BLL (→ TLL), Vulture/King (bạch tạng), SkyWhale (vàng - TW) | Biến thể ngoại hình/loài. |
| `{Mean:X}` | Lizards (`-1.0` tới `1.0`) | Điều chỉnh độ hung hăng gốc (`Reputation = Lerp(Rep, -Mean, |Mean|)`). |
| `{<number>}` | PoleMimic (chiều dài theo tile, int), Centipede (kích thước `0.1..1.0`) | Ví dụ `2-Mimic-{18}`, `3-Centipede-{0.5}`. |
| `{Seed:N}` | Mọi sinh vật (số nguyên không âm) | Cố định random seed thay vì theo Entity ID (gọi `setAltSeed()` sau khi tạo `AbstractCreature`). |
| `{NamedAttr:Name}` | Mọi sinh vật **(Watcher 1.10+)** | Ghi đè tên dùng để tra cứu `Room_Attr` trong `properties.txt` (vd `0-DrillCrab-{NamedAttr:F03Crab}`). |
| `{Ripple}` | **(Watcher 1.10+)** | Sinh vật tồn tại trên lớp Ripplespace. |
| `{RotType:0..3}` | Lizards **(Watcher 1.10+)** | Ghi đè mức độ nhiễm Rot (`0..3`, không hạ thấp hơn tiến độ `SentientRotProgression` của room). |
| `{Slayer}` | Tardigrade **(Watcher 1.10+)** | Khóa ngoại hình/kích thước và tăng food pip từ 2 lên 4. |

#### Hệ thống Lineage
Khi sinh vật bị giết, nó quay xác suất `0..1` để tiến hóa sang dạng tiếp theo ở cycle sau (nếu trượt, hang trống 1 cycle rồi respawn dạng cũ):
```text
LINEAGE : SU_B08 : 2 : Green-0.05, Blue-0.05, Red-0
LINEAGE : SU_B02 : 3 : NONE-0.01, TentaclePlant-0
(White)LINEAGE : OFFSCREEN : 0 : Vulture-0.2, KingVulture-0
```
> **CẢNH BÁO CRASH**: Sinh vật cuối cùng trong chuỗi **BẮT BUỘC phải có xác suất `-0`**! Nếu để số > 0, game sẽ crash ngay khi nó cố tiến hóa vượt cuối danh sách. Không chỉ định số lượng nhiều con trong Lineage.

### 2.4. `CONDITIONAL LINKS` & Preprocessor Conditions (v1.10.3+)

Mỗi dòng trong `CONDITIONAL LINKS` phân tách bằng ` : ` (có khoảng trắng hai bên), tham số đầu tiên là danh sách **Timeline** (từ 1.10+) hoặc **Slugcat** (1.9) ngăn cách bằng dấu phẩy:

1. **`HIDEROOM`**: `White : HIDEROOM : XX_A04` — Ẩn phòng trên map, tắt tag `SWARMROOM`/`SCAVOUTPOST`/`SCAVTRADER`, chặn Safari/Overseer, đặt Room Attraction = Forbidden (nhưng vẫn cần render `map_xx-white.png` riêng nếu muốn ẩn ảnh địa hình trên map).
2. **`EXCLUSIVEROOM`**: `White : EXCLUSIVEROOM : XX_A04_ALT` — Ngược lại, ẩn ở mọi timeline **trừ** các timeline liệt kê.
3. **`REPLACEROOM`**: `Saint : REPLACEROOM : XX_B14 : XX_B14_SNOW` — Giữ nguyên tên nội bộ `XX_B14` (mọi link và spawn vẫn dùng `XX_B14`), nhưng nạp file `.txt`, ảnh `_1.png`, `_settings.txt` từ `XX_B14_SNOW`! *(Có sẵn trong Vanilla 1.10+ và trong CRS 1.9+).*
4. **Đổi kết nối (BẮT BUỘC viết cả 2 chiều!)**:
   - `Timeline : SourceRoom : OldTargetOrDisconnectedIndex : NewTargetOrDISCONNECTED`
   - Nếu exit gốc đang nối tới một room, tham số 3 là **tên room cũ**.
   - Nếu exit gốc đang là `DISCONNECTED`, tham số 3 là **thứ tự (bắt đầu từ `1`) trong nhóm các exit đang DISCONNECTED** của room đó (không tính các exit đã nối!).

```text
CONDITIONAL LINKS
// Đổi liên kết 2 chiều cho Survivor & Monk:
White,Yellow : SU_A41 : SU_A44 : SU_A44_ALT
White,Yellow : SU_A44 : SU_A41 : DISCONNECTED
White,Yellow : SU_A44_ALT : 1 : SU_A41
White,Yellow : HIDEROOM : SU_A44
White,Yellow : EXCLUSIVEROOM : SU_A44_ALT
// Kết hợp Preprocessor Condition (v1.10.3+):
{!PrinceEncounters:1,ToysEnding}Watcher : HIDEROOM : WORA_THRONE10
END CONDITIONAL LINKS
```

#### Preprocessor Conditions (Mới trong Watcher v1.10.3+)
Áp dụng cho **mọi dòng** trong `world_XX.txt` và `properties.txt` **tại thời điểm load region**:
- `//...`: comment bị bỏ qua.
- `(White,Yellow)...`: khớp danh sách Timeline (phân biệt hoa thường). Tiền tố `X-` để phủ định: `(X-White,Yellow)...`.
- `{Cond1,!Cond2}...`: điều kiện tùy chỉnh (phủ định bằng `!`, nối AND bằng dấu phẩy **không có dấu cách sau dấu phẩy!**). Nếu vừa có ngoặc tròn vừa có ngoặc nhọn thì **ngoặc tròn PHẢI đứng trước, sát nhau, không khoảng trắng ở đầu dòng**: `(Watcher){PrinceEncounters:1,!ToysEnding}...`.
- **6 điều kiện tích hợp của Watcher**: `PrinceEncounters:[X]`, `PostBathScene`, `ToysEnding`, `WeaverEnding`, `TreeSequence`, `PrinceSequence`.
- **Mở rộng bằng C#**: thêm `Func<string, RainWorldGame, bool?>` vào `WorldLoader.Preprocessing.preprocessorConditions` (trả về `null` nếu không phải điều kiện của mod bạn, `true`/`false` nếu khớp).
- **Cảnh báo**: KHÔNG dùng Preprocessor Conditions trong khối `ROOMS` vì bước đánh chỉ mục room toàn cục (*global room indexing*) không chạy preprocessor, dễ làm lệch số lượng room thực tế của region!

---

## 3. `properties.txt`: Thuộc Tính Region & Watcher 1.10+ Properties

Đặt tại `world/XX/properties.txt` (bản theo slugcat/timeline: `world/XX/properties-Red.txt`). Định dạng `Key: Value` (dấu hai chấm + 1 dấu cách, **phân biệt HOA/thường**). Màu RGB gồm 3 float `[0..1]` cách nhau bởi `, ` (vd `0.5, 0.8, 0.5`). Hỗ trợ Preprocessor Conditions từ v1.10.3+.

| Nhóm | Property (Mặc định) | Ý nghĩa & Lưu ý |
|---|---|---|
| **Batflies** | `batDepleteCyclesMin` (2), `batDepleteCyclesMax` (7), `batDepleteCyclesMaxIfLessThanFiveLeft` (4), `batDepleteCyclesMaxIfLessThanTwoLeft` (3), `batsPerActiveSwarmRoom` (10), `batsPerInactiveSwarmRoom` (4) | Quy luật cạn kiệt và phân bổ lại đàn dơi giữa các `SWARMROOM`. |
| **Overseers** | `overseersSpawnChance` (0.8), `overseersMin` (1), `overseersMax` (3), `playerGuideOverseerSpawnChance` (1) | Tỷ lệ spawn Overseer (tự nhân thêm theo số cycle; chỉnh sâu qua hook `WorldLoader.GeneratePopulation`). |
| **Scavengers** | `scavsDelayInitialMin` (900), `scavsDelayInitialMax` (1100), `scavsDelayRepeatMin` (4100), `scavsDelayRepeatMax` (8200) | Thời gian (tick) giữa các đội Scavenger (chỉ có tác dụng ở Artificer hoặc khi bật Remix `ScavengerKillSquadDelay`). |
| **Môi trường & Sinh vật** | `corruptionEffectColor` (`0.0, 0.0, 1.0`), `corruptionEyeColor`, `kelpColor` (`1.0, 0.0, 0.1`), `blackSalamanderChance` (0.34), `albinos` (`false` string), `pupSpawnChance` (0), `mudColor` (hỗ trợ hex `08CC08`), `fuseSize` (10) | Màu Rot, Monster Kelp, tỷ lệ Salamander đen, Leviathan/Jetfish bạch tạng, tỷ lệ sinh Slugpup. |
| **Chu kỳ & Thời tiết** | `GlacialWasteland` (`0` int bool), `earlyCycleChance` (0.02, bước 0.01), `earlyCycleFloodChance` (0.33), `hideTimer` (`false` string) | Bão tuyết sớm (Saint), xác suất precycle/lũ, ẩn đồng hồ mưa. |
| **Map & Sky & Audio** | `waterColorOverride` (`0.05, 0.05, 0.8`), `cloudsStart` (20000), `cloudsEnd` (31400), `mapSkyLayers` (`0, 2`), `mapName` (tên region), `proceduralMusicBank` (tên region) | Độ cao mây cho `AboveCloudsView`, màu nước trên map, ngân hàng nhạc threat. |
| **Watcher 1.10+ Mới** | `safariStartRoom` (`S01`), `rippleSpiderThreshold` (`-1`), `rotPalette` (int), `softLightRegion` (`false`), `boxWormColor` (RGB), `locustRegion` (`false`), `globalCreatureFlags` | Số trứng ripple để gọi Ripple Spider; palette cho phòng nhiễm Rot; bật graffiti bomb cho Scavenger; áp creature flag cho toàn region (vd `globalCreatureFlags: Ignorecycle, DaddyLongLegs-AlternateForm`). |
| **Cấu trúc đặc biệt** | `Subregion: Tên` (nhiều dòng)<br>`Room Setting Templates: T1, T2`<br>`Room_Attr: RoomName: Crit-Mode,` | • `Subregion`: dòng 1 thường là tên chính region; file theo slugcat phải giữ đúng thứ tự các dòng Subregion.<br>• `Room Setting Templates`: mục đầu là mặc định; file tên `XX_SettingsTemplate_T1.txt`.<br>• `Room_Attr`: hỗ trợ `Default` và `NamedAttr` (`Forbidden`, `Avoid`, `Neutral`, `Like`, `Stay`); nên chỉnh bằng Dev Tools Map Page thay vì gõ tay. |

---

## 4. Cổng Vùng (`GATE_XX_YY`), `locks.txt`, `egates.txt` & Extended Gates

### 4.1. Tạo cổng chuẩn Vanilla / Downpour / Watcher
1. Dùng mẫu room cổng chuẩn trong Rained/Level Editor để khớp vị trí cơ cấu cửa (kích thước cố định), đặt tên **`GATE_XX_YY`** (có thể tạo tối đa 2 cổng nối cùng cặp vùng bằng cách đảo ngược tên: `GATE_XX_YY` và `GATE_YY_XX`).
2. Render và đặt file tại `your-mod/world/gates/GATE_XX_YY.txt` + `_1.png` + `_settings.txt`.
3. Nối cổng vào **CẢ HAI** `world_XX.txt` và `modify/world/YY/world_YY.txt` (với tag `: GATE` và phía bên kia là `DISCONNECTED`):
   - Trong `world_XX.txt`: `GATE_XX_YY : XX_A01, DISCONNECTED : GATE`
   - Trong `modify/world/YY/world_YY.txt`: `[MERGE]` → `GATE_XX_YY : DISCONNECTED, YY_A01 : GATE`
4. Đăng ký yêu cầu Karma trong `your-mod/modify/world/gates/locks.txt`:
   ```text
   [ADD]GATE_XX_YY : 1 : 3
   ```
   *(Trái cần Karma 1 để sang phải; phải cần Karma 3 để sang trái. Giá trị vanilla: `1`–`5`.)*
5. Nếu muốn **Cổng Điện (Electric Gate)**, tạo `your-mod/modify/world/gates/egates.txt`:
   ```text
   [ADD]GATE_XX_YY
   ```

### 4.2. RegionKit Extended Gates (Mở rộng cổng)
Khi phụ thuộc vào **RegionKit**, `locks.txt` hỗ trợ thêm hàng loạt từ khóa, biểu tượng và điều kiện ghép:
- **Yêu cầu mở rộng**: `6`..`10` (Karma mở rộng), `Open` (mở tự do), `Forbidden` (khóa cứng), `1Reinforced`..`5Reinforced` & `10Reinforced` (yêu cầu Karma Flower — Hunter không qua được), `CommsMark`, `Glow`, **`Ripple1`, `Ripple1.5`, ..., `Ripple5`** (dành cho **Watcher**!).
- **Hậu tố biểu tượng thay thế**: `alt` (hình vẽ riêng, vd `3alt`, `Openalt`), `txt` (dạng dòng chữ, vd `3txt`).
- **Tag cổng (thêm sau ` : `)**:
  - `multi`: cho phép đi qua cổng nhiều lần trong cùng 1 cycle.
  - `OELock` (MSC): khóa dạng `Forbidden` cho tới khi mở khóa Outer Expanse.
  - **Extra Gate Requirements**: `Left-KEYWORD` / `Right-KEYWORD` với `TheMark`, `TheGlow`, `Reinforcement`, `Passage-<CodeName>`. Ví dụ:
    `[ADD]GATE_XX_YY : 3 : 5 : multi : Left-TheMark : Right-Reinforcement`

---

## 5. Định Dạng Room (`.txt`, Level Image `.png`, Palettes & Room Settings)

### 5.1. Định dạng file hình học Room (`world/XX-rooms/XX_ROOM.txt`)
Được sinh bởi Rained / Drizzle và đọc bởi `Room.LoadFromDataString()` (trong `RoomPreparer`) và `WorldLoader.LoadAbstractRoom()`:

| Dòng | Định dạng | Ghi chú kỹ thuật |
|---|---|---|
| 1 | `XX_ROOM` | Tên room (game không đọc dòng này). |
| 2 | `Width*Height\|WaterLevel\|WaterInFront` | Kích thước tính trong border; `WaterLevel = -1` là không có nước. |
| 3 | `LightAngleX*LightAngleY\|0\|0` | Góc ánh sáng mặt trời. |
| 4 | `Cam1X,Cam1Y\|Cam2X,Cam2Y\|...` | Mỗi cặp = 1 màn hình (`_1.png`, `_2.png`...). Khi load game quy đổi Y theo công thức: **`Y_game = -(800 - RoomHeight * 20 + Y_file)`**. |
| 5 | `Border: Passable` | Không dùng lúc runtime. |
| 6 | `Type,X,Y\|...` | Spawn đồ ban đầu (chỉ đọc lần đầu realize): `0` = Rock, `1` = Spear. |
| 7–9 | *(trống)* | Không dùng. |
| 10 | Connection Map | Dữ liệu pathfinding giữa các Room Node đã bake. **KHÔNG ĐƯỢC để trắng** (nếu chưa bake, bắt buộc ghi số `0`, để trống sẽ lỗi load room!). |
| 11 | AI Map | Base64 Visibility Map (column-major ngược, bỏ solid, int32 little-endian) + lưới Integer/Float theo sinh vật (`<<DIV - A>>`, `<<DIV - B>>`). |
| 12 | Geometry Data | **1 dòng duy nhất không xuống dòng**, phân tách bằng `\|` theo thứ tự **column-major** (cột trái → phải, trên → dưới). Mỗi ô là `TerrainType[,Extra1,Extra2...]`. |

- **TerrainType (giá trị đầu của mỗi ô)**: `0` = Air, `1` = Solid, `2` = Slope, `3` = Floor (platform 1 chiều), `4` = ShortcutEntrance.
- **Extra Tile Flags**: `1` = Vertical Pole, `2` = Horizontal Pole, `3` = Shortcut Dot, `4` = Room Exit Node, `5` = Creature Den, `6` = Wall on Layer 2 (cho thằn lằn leo tường!), `7` = Bat Hive, `8` = Waterfall Source, `9` = Whack-a-mole Hole (chỉ sinh vật không phải Slugcat đi được), `10` = Garbage Worm Hole, `11` = Wormgrass, `12` = Scavenger Hole.

### 5.2. Định dạng Level Image (`XX_ROOM_1.png`) & Palettes (`palette#.png`)
- **Level Image**: Ảnh **1400 × 800 px, 8-bit RGB, không Alpha**. Đây là **dữ liệu phi màu (non-color depth/lighting map)** cho shader `LevelColor` — tuyệt đối không chuyển không gian màu khi xử lý:
  - `(255, 255, 255)`: hiển thị **Layer 4** (bầu trời / background scene như `AboveCloudsView`).
  - **Kênh Red (`1..180`)**: mã hóa đồng thời 3 thông số:
    - `lit = (red > 90) && !rain`
    - `facing = (red - 1) / 30 % 3` (`0`=Down, `1`=Forward, `2`=Up)
    - `depth = (red - 1) % 30` (`0..29` từ gần tới xa: **0–4 vẽ phía TRƯỚC Slugcat**, 5–9 lớp gần sau Slugcat, 10–19 lớp giữa, 20–29 lớp xa).
  - **Kênh Green**: cờ màu & hiệu ứng (Effect Color A/B, unlit, decal).
  - **Kênh Blue**: hệ số pha Effect Color hoặc chỉ số màu decal.
- **Palette (`palettes/palette#.png`)**: Ảnh **32 × 16 px** (đăng ký số trên [Palette Lease](https://docs.google.com/spreadsheets/d/14wt42_ZalI5di8zpUFx3WvPWldC_L7SwIbgb_TxOpUk/edit?gid=1310131772#gid=1310131772)).
  - **Hàng 0–7 (ban ngày)** & **Hàng 8–15 (mưa/ban đêm)**: Hàng 0 chứa các màu đặc biệt (Sky, Fog, Fog opacity ở kênh R/255, Black cho sinh vật/vật phẩm, Item color, Water, Shortcut, Darkness); Hàng 1 là dải Grime (Perlin noise); Hàng 2–7 là 30 cột độ sâu × 3 hướng chiếu sáng (Lit/Shaded × Up/Forward/Down).
  - **Effect Color A & B**: 22 màu có sẵn (0–21), chỉnh bằng `ModifyEffectColorA/B` hoặc dùng RegionKit `ReplaceEffectColorA/B` / `PaletteEffectColorA/B`.

### 5.3. Room Settings (`XX_ROOM_settings.txt`)
Được lưu bởi Dev Tools (Tab Settings/Objects/Sounds/Triggers):
- Tiền tố `<T>` = kế thừa từ Room Settings Template, `<A>` = kế thừa mặc định `DefaultRoomSettings`, không tiền tố = ghi đè trực tiếp.
- **Game Over / Danger Types (`G.O.`)**:
  - Vanilla: `Rain`, `Flood`, `FloodAndRain`, `None`, `Thunder` (thường ghép với effect `ElectricDeath`), `AerieBlizzard` (tuyết trang trí + mưa).
  - DLC (Downpour / Watcher): `Blizzard` (tuyết thật gây hạ thân nhiệt).
  - **Watcher-only**: **`Sandstorm`** (bão cát thổi bay vật thể và giết sinh vật cuối cycle — khác với hiệu ứng `SandStorm` của RegionKit).
- **Terrain Panel (Watcher / Downpour terrain)**: Cấu hình bằng `TerrainHandles` đặt trong Objects tab; **lưu ý**: terrain luôn bị tính là nằm trong bóng râm trừ khi có file lightmap `XX_ROOM_light.png` kèm theo.

---

## 6. Bản Đồ Vùng (`map_XX.txt`, `map_XX.png`, `map_image_XX.txt`) & Ripple Streams

Để HUD bản đồ (giữ phím Map) hoạt động, đặt 3 file (hoặc tạo sẵn file trống trước khi bấm Save/Render trên Dev Tools Map Page, nếu không game sẽ cố ghi vào thư mục vanilla không tồn tại):
- **`map_XX.txt`** (có thể hậu tố theo slugcat: `map_XX-red.txt` & `map_XX-red.png`):
  - Dòng room: `ROOMNAME: CanonPosX><CanonPosY><DevPosX><DevPosY><Layer><SubregionName><RoomWidth><RoomHeight`
  - Dòng kết nối: `Connection: Room1,Room2,Pos1X,Pos1Y,Pos2X,Pos2Y,Dir1,Dir2`
- **`map_XX.png`** (mã màu pixel): `#00FF00` (xanh lá: trong suốt/không vẽ), `#000000` (tường), `#FF0000` (bầu trời), `#990000` (cột/dốc), `#FF00FF` (nước), `#9900FF` (cột/dốc dưới nước).
- **`map_image_XX.txt`**: `ROOMNAME: PosX,PosY,Width,Height`.
- **3 Chế độ của Dev Tools Map Page (cập nhật Watcher 1.10+)**:
  1. **Dev View**: Sắp xếp trực quan, kiểm tra nối ống (2 dây = đúng, dây chĩa vào tâm = sai/thiếu kết nối ngược), xem màu ô vuông loại node (xám = pipe, xanh dương nhạt = Vulture, xanh đậm = Leviathan, xám đậm = Scav, nâu = GarbageWorm, xanh lá sáng = Batfly, xanh lá nhạt = Miros, hồng = Creature Den), công cụ **Room Attractiveness** và **Sub Regions**.
  2. **Canon View**: Kéo vị trí bản đồ người chơi thấy, giữ `N` + click để đổi lớp (3 lớp: xanh lá gần nhất, xám giữa, đỏ xa nhất), đặt `Def. Mat. Rect` (xanh: tường đè không khí; đỏ: phòng trên đè phòng dưới), bấm **Render Map** rồi **Save**.
  3. **Ripple Stream Edit (Watcher 1.10+)**: Vẽ dòng Ripplespace cho vùng Watcher. **Lưu ý kỹ thuật**: Dev Tools không có nút xóa ripple stream đã đặt — muốn xóa phải mở `map_XX.txt` xóa tay và đánh số lại để tránh xung đột!
- **Mẹo sửa lỗi Render Map ra ảnh toàn xanh lá**: Dùng công cụ ngoài (**FloodForge** hoặc **World Editor**) để dựng & xuất map sạch hơn nhiều so với Dev Tools; nếu dùng Dev Tools thì xóa trắng `map_XX.txt`/`map_XX.png`, reset save (hoặc vào bằng save chưa từng thăm vùng), KHÔNG đóng mở lại menu Dev Tools giữa chừng, Save rồi thoát, vào lại rồi bấm Render.

---

## 7. RegionKit: Dependency Toàn Năng Cho Custom Region

- **Repo**: [Rain-World-Modding/RegionKit](https://github.com/Rain-World-Modding/RegionKit) | **Mod ID**: `regionkit` | **Bắt buộc phụ thuộc**: `pom` (Placed Objects Manager).
- **Tính năng cốt lõi cho thiết kế Region**:
  1. **Extended Gates**: Xem Mục 4.2 (hỗ trợ cả `Ripple1..5` cho Watcher, tự đổi cổng sang trạng thái `Construction` nếu người chơi chưa cài vùng nối tới!).
  2. **Echo Extender**: Tạo Echo tùy chỉnh chỉ bằng 2 file trong `world/XX/`:
     - `echoSettings.txt`: `(White,Red)SpawnOnDifficulty`, `priming : true`, `size : 2`, `minkarma : -1`, `minkarmacap : 1`, `radius : 3`, `echosong : NA34 - Else3`, `room : XX_A01`, `defaultflip : 0`.
     - `echoConv.txt` (nên đặt thêm bản sao trong `text/text_eng/`): hội thoại từng dòng, lọc slugcat bằng `(Slugcat)` đầu dòng, xuống dòng trong cùng hộp thoại bằng `<LINE>`.
  3. **BackgroundBuilder**: Dựng hậu cảnh đa lớp (Layer 4) tùy biến sâu ([docs/BackgroundBuilder.md](https://github.com/Rain-World-Modding/RegionKit/blob/main/docs/BackgroundBuilder.md)).
  4. **More Fade Palettes & Palette Combiner**: Xếp chồng nhiều fade palette trong 1 room và xuất palette gộp ra `StreamingAssets/palettes/combinedPalettes`.
  5. **Slugcat-Specific Room Templates**: Tự động hỗ trợ hậu tố slugcat trên template, vd `cc_settingstemplate_inside-spear.txt`.
  6. **Turbo Baker**: Nằm trong tab **Bakery** của Remix Menu RegionKit — bake AI nhiều room song song bằng đa luồng CPU (nhanh hơn nhiều so với baker đơn luồng mặc định của game).
  7. **Thư viện Effects, Objects, Region Properties & Triggers**:
     - *Gameplay Effects*: `PWMalfunction`, `DenseFog` + `DenseFogVolume`, `RainSiren`, `Suffocation`, `SandStorm`, `FullRoomWind`, `NonlethalWater`.
     - *Decoration Effects*: `ReplaceCorruptionColor`, `ReplaceEffectColorA/B`, `PaletteEffectColorA/B`, `PolePlantColor`, `MossWater`, `MurkyWater`, `ReflectiveWater`, `FlatFog`, `RainPaletteFade`, `RGBElectricDeath`, `EchoPresenceOverride`.
     - *Insects*: `GlowingSwimmers`, `ColoredCamoBeetles`, `MosquitoInsects`, `ButterfliesA/B`, `Zippers`, `Seedlings`, `SITinyDragonflies`, và riêng **Watcher**: `RippleFlies`, `RippleGlowworms`.
     - *Custom Shelter & Gate Objects*: `ShelterBhvrPlacedDoor`, `ShelterBhvrTriggerZone`, `ShelterBhvrNoTriggerZone`, `ShelterBhvrHoldToTrigger`, `ShelterBhvrConsumableShelter`, `ShelterBhvrDoorless`, `ShelterBhvrSpawnPosition`, `CommonGateData`, `WaterGateData`, `ElectricGateData`, `ReliableIggyEntrance`, `RectZone`/`CircleZone`, `RoomPopupTrigger`.
     - *Region Properties mở rộng*: `guideShelterWeight`, `guideBatWeight`, `guideDangerousCreatureWeight`, `guideDeliciousFoodWeight`, `guideProgressionWeight`, `guideDestinationRoom`, `guideProgressionSymbol`, `inspectorColor`, `guideColor`, `overseersColorOverride(<color>)`, `SSFuseActiveColor`/`SSFuseBrokenColor`.
     - *Custom Triggers & Code API*: Thêm trigger `Rect`, `Quad`, `ScavengerOutpost`, `PickUpObject` và event `SpawnCreature`, `AddFadePalette`, `PlaySound`, `RegionBump`, `Explode`. Mod C# đăng ký trigger/event mới qua `RegionKit.API.CustomTriggers` và interface `ICustomTrigger`, `ICustomEvent`, `IBeforeTriggerUpdate`.
     - *Dev Tools QoL*: Hộp tìm kiếm cho Decal (kèm preview & hỗ trợ decal video `.mp4`/`.webm`), Sound, Song; chế độ lọc từng PlacedObject (`Switch Mode`); nhập số trực tiếp cho Palette.

---

## 8. Custom Regions Support (CRS): Art, Pearls, Broadcasts, Challenges & MetaProperties

- **Repo**: [Garrakx/Custom-Regions](https://github.com/Garrakx/Custom-Regions) (Steam Workshop `2941565790`, duy trì bởi Bro748).
- **Log debug riêng**: `RainWorld_Data/StreamingAssets/crsLog.txt` — bắt nhiều exception mà vanilla bỏ qua.

| Tính năng CRS | Đường dẫn & Cú pháp | Lưu ý quan trọng |
|---|---|---|
| **Custom Region Art (Landscape)** | `Scenes/Landscape - XX/Landscape - XX.txt` + `Positions.txt` + `Landscape - XX - Flat.png` + `Illustrations/Title_XX.png` (`_Shadow.png`) + `Safari_XX.png` (200×200). | Mỗi lớp: `ImageName : depth : shader` (`Normal`, `Basic`, `Lighten`, `LightEdges`, `Rain`, `Overlay`, `Multiply`, `SoftLight`; lớp gần nhất liệt kê **cuối cùng**). Thuộc tính focus: `blurMin`, `blurMax`, `idleDepths`. Dùng Dev Tools (`N+C` di chuyển, `B` lưu) để tạo `Positions.txt`. |
| **Procedural Threat Music** | `music/procedural/` định dạng `.ogg` tần số mẫu **44.1 kHz**. | Có thể gắn hậu tố `-Slugcat` cho nhạc threat riêng theo chiến dịch. |
| **Custom Pearls (không cần C#)** | `modify/CustomPearls.txt`:<br>`[ADD]PearlID : MainHex : HighlightHex : ConvFile`<br>File hội thoại đặt ở `text/text_eng/ConvFile.txt` (dòng đầu dùng `0-ConvFile`, hoặc `0-1` khi đang dev để tránh tự mã hóa). | **CẠM BẪY CRLF**: File hội thoại pearl **BẮT BUỘC dùng kết thúc dòng Windows CRLF (`\r\n`)**! Nếu dùng LF (`\n`), Iterator sẽ thả viên ngọc xuống mà không nói gì. Hỗ trợ ưu tiên theo Oracle (`SL/`, `SS/`, `DM/`, `CL/`, `ST/`) và slugcat (`-Artificer.txt`). |
| **Custom Broadcasts** | `modify/CustomBroadcasts.txt`:<br>`[ADD]ID : Seq1 > Rand1, Rand2 > Final` | `>` là chuỗi tuần tự, `,` là pool ngẫu nhiên (hết pool mới sang bước kế tiếp). |
| **Custom Arena Unlocks** | `modify/CustomUnlocks.txt`: `[ADD]TokenID : Arena1, Arena2` | TokenID phải duy nhất toàn cầu. |
| **Custom Challenges** | `modify/CustomChallenges.txt`: `[ADD]Unlock : HexColor : Ch1, Ch2 [: UNLOCKED]` | Hỗ trợ điều kiện riêng `Ch-{Beaten:Gourmand\|Sandbox:PuffBall\|Challenge:22-28}`. File challenge đặt ở `Levels/Challenges/`. |
| **`MetaProperties.txt`** | `world/XX/MetaProperties.txt`:<br>`White,Yellow : Story`<br>`Gourmand : Optional`<br>`Safari` | Điều khiển vùng nào tính cho Passage Wanderer (`Story`), vùng nào chỉ vào/passage được (`Optional`), và ẩn/hiện trên Safari. Hỗ trợ phủ định `X-Saint : Story`. |
| **CRS Region Conditional Lines** | `{MSC}`, `{!MSC,PC}`, `{#mod.id}`, `(White){MSC}...` | Cho phép lọc theo mod/region đang bật (soft creature dependency). **Bug cần tránh**: nếu dùng trong khối `ROOMS`, đặt các dòng có điều kiện ở **cuối khối `ROOMS`** để không làm mất vật phẩm/sinh vật trong shelter! *(Khác với vanilla Preprocessor Conditions 1.10.3+ dùng chung cú pháp `{...}` nên cần test kỹ khi kết hợp).* |

---

## 9. Hệ Sinh Thái Công Cụ: Rained, FloodForge, Dev Tools, Warp & Baking

### 9.1. Công cụ ngoài (External Editors)
- **Level Editor (Vẽ & Render Room)**:
  - **[Rained](https://github.com/pkhead/rained/releases)** *(Khuyên dùng, đang duy trì tích cực)*: Viết bằng C#/Raylib, tích hợp sẵn renderer **Drizzle** (và CLI `Rained.Console.exe`), nhanh, hỗ trợ Lua scripting, custom tiles/props, định dạng `.txt` và `.rw`.
  - **Rain World Level Editor Community Edition** ([GitHub](https://github.com/Rain-World-Modding/CommunityEditor/releases)): Tiếp nối dòng Adobe Director editor truyền thống.
  - *(Ngừng duy trì: Downpour editor, Leditor, RWE+, Ogsculeditor.)*
- **World & Map Editor**: **[FloodForge](https://github.com/Haizlbliek/FloodForge)** và **[World Editor](https://github.com/Bro748/World-Editor/)** — nối phòng trực quan, chỉnh `Room_Attr`, xuất `world_XX.txt` và `map_XX.png` ổn định hơn Dev Tools.
- **Công cụ hỗ trợ trong game**: **Warp Menu** (Workshop `2920446893`, dịch chuyển tức thời trong menu Pause; `Shift+Click` đổi shelter hồi sinh, `C` reset), **Legible Dev Tools** (`2933848147`), **Rebind Dev Tools** (`2940372957`), **Spawn Resetter** (`3232143310`), **Room Screenshot** (`3125783486`).

### 9.2. Bảng Phím Tắt Dev Tools Cốt Lõi
*(Bật "Rain World Dev Tools" trong Remix Menu trước; bấm `O` trong game để bật/tắt Dev Mode)*

| Phím | Chức năng | Phím | Chức năng |
|---|---|---|---|
| `O` | Bật/tắt Dev Mode (hiện tên phòng màu vàng góc trên) | `V` / `W` | Dịch chuyển Slugcat tới con trỏ chuột / phóng theo chuột |
| `H` | Mở/đóng giao diện Dev Tools (7 trang trên Watcher: `Room Settings`, `Objects`, `Sound`, `Map`, `Triggers`, `Dialog`, `Background`) | `B` / `F` / `G` | Kéo sinh vật về chuột / kéo Batfly về chuột / hất Vulture lên trời |
| `M` | Overlay debug (số exit/den, tọa độ tile/pixel, đồng hồ mưa, quan hệ AI) | `E` / `8` | Gọi mọi sinh vật về phòng hiện tại / giết mọi sinh vật trừ player |
| `P` | Xem lưới khả năng di chuyển (accessibility) từng loài sinh vật (mũi tên đổi loài, click tile) | `9` / `0` | Reset đồng hồ mưa / kích hoạt mưa ngay (`Shift+0` hết cycle không mưa, `Ctrl+0` tua +2 phút, `Alt+0` mưa cực đại) |
| `Q` / `R` | +1 food pip & reload các phòng khác / restart cycle từ shelter | `4`/`5`/`6`/`7` | Bật Karma Flower / spawn Spearmaster Pearl / Hunter Neuron / Mass Rarefaction Cell |
| `A` / `S` | Chậm 10 TPS / nhanh tối đa 400 TPS (giới hạn 3× FPS) | `U` / `I` / `K` / `=` | Reload sound / log âm thanh / hiện `Debug.Log` trên màn hình / chạy Pearl Projection |
| `Numpad 0..9` | Dịch chuyển tới Exit tương ứng | Menu: `N+C`, `B` | Di chuyển lớp nền menu scene và lưu `Positions.txt` |

### 9.3. Baking AI (Bước bắt buộc trước khi phát hành Region)
Baking ghi sẵn Connection Map (dòng 10) và Visibility/Pathfinding Map (dòng 11) vào từng file room `.txt`, giúp AI thông minh hơn và giảm giật lag rõ rệt (bản v1.11.7 cũng đã tối ưu tốc độ baking).
- **Cách 1 (Khuyên dùng)**: Dùng **RegionKit Turbo Baker** trong Remix Menu → tab **Bakery** (đa luồng CPU, có thanh tiến trình).
- **Cách 2 (Vanilla)**: Tạo `RainWorld_Data/StreamingAssets/setup.txt` với nội dung `bake:1`, vào game và tải region (game sẽ đứng hình vài phút đến vài giờ khi đang bake). Xong việc đổi lại thành `bake:0`.

---

## 10. Quy Ước & Tính Năng Region Đặc Thù Của The Watcher (v1.10+ / v1.11+)

Khi làm region hướng tới **Watcher 1.10+ / 1.11.x**, cần lưu ý các thay đổi và công cụ mới sau so với Downpour 1.9:
1. **Acronym 4 ký tự**: Hỗ trợ đầy đủ (vd `WORA`, `WARA`, `WRFA`), mở rộng không gian tên lớn hơn hẳn mã 2 ký tự truyền thống.
2. **Timeline & Preprocessor Conditions (v1.10.3+)**: Thay vì chỉ lọc theo `SlugcatStats.Name`, cả `world_XX.txt` và `properties.txt` dùng `SlugcatStats.Timeline` kết hợp `{CustomCondition}` và `WorldLoader.Preprocessing.preprocessorConditions`.
3. **Hệ thống Warp & Ripplespace (Dev Tools Objects)**:
   - `WarpPoint`: Cổng warp cố định giữa các vùng/timeline.
   - `DynamicWarpTarget`: Điểm đích cho cổng warp do Watcher tự tạo (có cờ `Bad Warp` dùng khi warp không có Karma Flower; lưu ý cập nhật `mergedmods` cache khi thêm dynamic warp target mới!).
   - `RippleLevelFilter` & `WarpFilter`: Lọc vật thể trong phạm vi theo cấp Ripple hoặc khi có Warp hiện diện.
   - `SpinningTopSpot`: Điểm xuất hiện của Spinning Top (cấu hình tương tự `WarpPoint`).
   - `CosmeticRipple`, `RippleSpawnEgg`, `RippleEggDestination`, `RippleTree`, `RippleStalk`, `NoRippleSproutZone`, `SpawnMigrationStream` và chế độ **Ripple Stream Edit** trong Map Tab.
4. **Hiệu ứng, sinh vật & thuộc tính mới của Watcher**:
   - Danger type `Sandstorm`; creature placed objects (`SandGrubHole` + `SandGrubNetwork`, `PlacedBarnacles`, `PlacedRotLoach`, `Pomegranate`, `RotFlyPaper`, `RottenDangleFruit`); properties (`rippleSpiderThreshold`, `rotPalette`, `softLightRegion`, `boxWormColor`, `locustRegion`, `safariStartRoom`, `globalCreatureFlags`); creature tags (`{Ripple}`, `{RotType:0..3}`, `{Slayer}`, `{NamedAttr:...}`).
5. **Safari cho Watcher (từ v1.11.7)**: Token màu cam trong chiến dịch Watcher mở khóa đồng thời bản đồ Arena và vùng Safari; kiểm soát phòng bắt đầu Safari bằng `safariStartRoom` trong `properties.txt`.

---

## 11. Nguồn Tham Khảo Chính Thống

- **Rain World Modding Wiki (Miraheze)**:
  - [Creating a Region](https://rainworldmodding.miraheze.org/wiki/Creating_a_Region) & [Region From The Ground Up](https://rainworldmodding.miraheze.org/wiki/Region_From_The_Ground_Up)
  - [World File Format](https://rainworldmodding.miraheze.org/wiki/World_File_Format) & [Preprocessor Conditions](https://rainworldmodding.miraheze.org/wiki/Preprocessor_Conditions)
  - [Properties File](https://rainworldmodding.miraheze.org/wiki/Properties_File)
  - [Creating a Gate](https://rainworldmodding.miraheze.org/wiki/Creating_a_Gate) & [Extended Gates](https://rainworldmodding.miraheze.org/wiki/Extended_Gates)
  - [Room File Format](https://rainworldmodding.miraheze.org/wiki/Room_File_Format), [Level Image Format](https://rainworldmodding.miraheze.org/wiki/Level_Image_Format) & [Palettes](https://rainworldmodding.miraheze.org/wiki/Palettes)
  - [RegionKit](https://rainworldmodding.miraheze.org/wiki/RegionKit) ([Effects](https://rainworldmodding.miraheze.org/wiki/RegionKit/Effects), [Objects](https://rainworldmodding.miraheze.org/wiki/RegionKit/Objects), [Region Properties](https://rainworldmodding.miraheze.org/wiki/RegionKit/Region_Properties), [Triggers](https://rainworldmodding.miraheze.org/wiki/RegionKit/Triggers))
  - [Custom Regions Support](https://rainworldmodding.miraheze.org/wiki/Custom_Regions_Support), [Adding a Pearl](https://rainworldmodding.miraheze.org/wiki/Adding_a_Pearl), [Adding an Echo](https://rainworldmodding.miraheze.org/wiki/Adding_an_Echo)
  - [Dev Tools](https://rainworldmodding.miraheze.org/wiki/Dev_Tools) ([Map Page](https://rainworldmodding.miraheze.org/wiki/Dev_Tools/Map_Page), [Settings Page](https://rainworldmodding.miraheze.org/wiki/Dev_Tools/Settings_Page), [Objects Page](https://rainworldmodding.miraheze.org/wiki/Dev_Tools/Objects_Page)), [Warp](https://rainworldmodding.miraheze.org/wiki/Warp), [Baking](https://rainworldmodding.miraheze.org/wiki/Baking)
- **Công cụ & Kho mã nguồn**:
  - [pkhead/rained](https://github.com/pkhead/rained), [Rain-World-Modding/RegionKit](https://github.com/Rain-World-Modding/RegionKit), [Garrakx/Custom-Regions](https://github.com/Garrakx/Custom-Regions), [Haizlbliek/FloodForge](https://github.com/Haizlbliek/FloodForge), [LeeMoriya/Warp](https://github.com/LeeMoriya/Warp)
