# Nghiên cứu Gu Thẩm Mỹ & Kiến trúc Màn chơi: `Raincord_100k_Gallery_Region`

> **Nguồn phân tích (Strictly Read-Only)**: `Raincord_100k_Gallery_Region/` (`v1.0.3`, Rain World `v1.11.8` / Downpour + Watcher DLC, Workshop ID `3799025320`).
> **Phương pháp**: Khai thác định lượng toàn bộ `323` phòng đồ thị (`world_100k.txt`), `333` ma trận hình học (`.txt`), `334` file cấu hình (`_settings.txt`), `90` template biome (`100k_settingstemplate_*.txt`), giải mã pixel depth-buffer trực tiếp trên **`958/958` ảnh phòng đã render (`0` lỗi)**, kết hợp kiểm tra thị giác trực tiếp `6` phòng tiêu biểu tương phản mạnh và `5` ảnh `palettes/` + `terrainpalettes/`.

---

## 1. Kiến trúc Megaregion Showcase & Hệ sinh thái Kể chuyện Môi trường

`Raincord_100k_Gallery_Region` là một bộ sưu tập trưng bày cộng đồng kỷ niệm 100.000 thành viên Raincord, quy tụ **`127` room authors**, **`54` writers**, **`15` decal artists**, **`7` coders**, **`5` musicians** và **`5` hosts** (`text/credits/*.txt`, `100K_credits_map.txt` với `174` ánh xạ tên tác giả). Thay vì chỉ ghép rời rạc các phòng mẫu, đội ngũ curator đã giải quyết bài toán **tổ chức 36 subregion (Vanilla + Downpour + Watcher) vào chung một region `100K`** bằng 4 kỹ thuật kiến trúc rất đáng học cho bất kỳ region mod lớn nào:

### 1.1. Tổng quan Quy mô Asset Đã Xác minh

| Hạng mục | Số lượng thực tế | Ghi chú kỹ thuật |
|---|---:|---|
| Phòng trong `world_100k.txt` | **323** | `333` file hình học `.txt`, `334` `_settings.txt`, `958` camera `.png` |
| Subregions (`properties.txt`) | **36** | Bao phủ đủ Vanilla (`SU`–`SS`), Downpour (`OE`–`HR`), Watcher (`WAR*`, `WBLA`, `WORA`, `WPTA`, `WR*`, `WSK*`, `WTD*`, `WVWA`, `WAUA`, Rotted World) |
| Settings Templates (`world/100k/`) | **90** | `100k_settingstemplate_<region>-<subbiome>.txt`; `63/334` phòng (`18.9%`) kế thừa template, `271/334` (`81.1%`) tinh chỉnh độc lập (`Template: NONE`) |
| Shelters (`SHELTER`) | **47** | Chiếm `14.1%` tổng số phòng; kèm `3` `SWARMROOM` và `5` phòng gắn cờ `PERF_HEAVY` |
| Custom DataPearls & Dialogue | **74** pearls / **97** `.txt` | `modify/CustomPearls.txt` + `text/text_eng/` (có `12` biến thể `-Artificer`, `5` `-Spear`, `1` `-Saint`) |
| Custom Decals & Illustrations | **35** decals / **48** illustrations | `35` ảnh trong `/decals/` (mural/rust/graffiti), `35` card subregion (`100k_<wing>.png`), `3` lớp parallax `rf_city[a-c]_ac.png` |
| Palettes & TerrainPalettes | **3** / **3** | `palette106.png`, `palette80670.png`, `palette999999999.png` (`32×16`); `ice_test.png` (`32×7`), `transparent_test.png` (`32×7`), `stardust.png` (`32×13`) |
| Music & Procedural Threat | **27** files | `music/procedural/100k.txt` + `21` threat stems (`TH_100K_*.ogg`) + `5` bản nhạc gốc (`songs/*.ogg`) |

### 1.2. Đồ thị Thế giới Lai (Hybrid Topology) & Địa tầng Độ cao (`map_100k.txt`)

Phân tích thành phần liên thông (Connected Components) của `world_100k.txt` tiết lộ một thiết kế cực thông minh cho region đa biome:
- **1 siêu-lục địa liên thông gồm `258` phòng**: Nối liền toàn bộ `22` cánh Vanilla + Downpour (`HI: 30`, `UW: 25`, `DS: 22`, `SH: 20`, `SU: 20`, `SI: 16`, `GW: 14`, `LF: 14`, `CC: 13`, `OE: 13`, `SB: 12`, `SS: 11`, `SL: 9`, `LM: 8`, `LC: 6`, `VS: 6`, `MS: 5`, `HR: 4`, `DM: 3`, `RM: 3`, `UG: 3`, `CL: 1`) thông qua **`130` cầu nối liên-cánh (cross-wing bridges)**.
- **6 cụm đảo Watcher tách rời (`65` phòng)** được nối bằng **`10` `WarpPoint` PlacedObjects** (cơ chế dịch chuyển bản địa của Watcher DLC):
  1. **Aether Ridge + Signal Spires (`18` phòng)**: `WPTA (7)`, `WARC (4)`, `WARB (3)`, `WARG (2)`, `WARE (1)`, `WARF (1)`
  2. **Arid Wastes (`15` phòng)**: `WTDB (9)`, `WBLA (5)`, `WTDA (1)`
  3. **Coastal & Coral (`15` phòng)**: `WRFA (4)`, `WRRA (3)`, `WVWA (3)`, `WRFB (1)`, `WSKB/C/D/X (4)`
  4. **Outer Rim & Rotted World (`14` phòng)**: `WORA (7)`, `WHIR (2)`, `WSSR (2)`, `WDSR/WGWR/WSUR (3)`
  5. **Ancient Urban (`2` + `1` phòng)**: `WAUA (3)`

Trên trục tung `mapY` của `map_100k.txt`, các cánh được xếp thành **một mặt cắt địa chất–kiến trúc nhất quán của toàn thế giới Rain World**:

| Tầng độ cao (`meanMapY`) | Các cánh tiêu biểu | Không khí thị giác chủ đạo |
|---|---|---|
| **Tầng Bình lưu / Đỉnh Siêu cấu trúc** (`+2572 .. +5667`) | `LC (+5667)`, `WPTA (+4304)`, `SS (+3677)`, `RM (+3507)`, `WAR* (+2908..+3284)`, `UW (+2572)` | `AboveCloudsView`, `RoofTopView`, `ZeroG`, bầu trời mở rộng (`Sky 16–38%`), bão sét |
| **Tầng Tán cao & Đường chân trời** (`+258 .. +1430`) | `SI (+1430)`, `CC (+1019)`, `WAUA (+922)`, Rotted World (`+496..+1036`), `WORA (+459)`, `WTDA (+415)`, `WBLA (+258)` | Tháp thông tin, cầu nối trên không, sa mạc bụi cát & bào tử Rot |
| **Tầng Mặt đất & Vành đai Công nghiệp** (`-1196 .. -60`) | `WTDB (-60)`, `CL (-401)`, `HI (-406)`, `SH (-420)`, `GW (-819)`, `SL (-830)`, `LF (-1130)`, `VS (-1196)` | Đổ nát công nghiệp, sương mù, ống cống, ánh sáng lọc qua khe vỡ |
| **Tầng Vùng trũng & Ngầm** (`-2423 .. -1340`) | `MS (-1340)`, `DM (-1361)`, `SU (-1512)`, `LM (-1681)`, `OE (-1748)`, `DS (-2032)`, `SB (-2040)`, `WSK*/WR*/UG/WVWA (-2090..-2423)` | Ngập nước (`DS 18/22`, `SL 7/9`, `MS 4/5`, `WRRA 3/3`), rêu phủ, hang động tối |
| **Đáy Vực Thẳm** (`-3016`) | `HR` Rubicon (`-3016`) | `LavaSurface`, `HeatWave`, `LethalWater`, ánh sáng đỏ rực tương phản bóng đen |

### 1.3. Nhịp độ (Pacing), Bậc kết nối & Cách ly Sinh thái (`NamedAttr`)

- **Mật độ Shelter lý tưởng**: Với `47` shelter trên `323` phòng (`~1 shelter / 6.9 phòng`), khoảng cách đồ thị ngắn nhất từ bất kỳ phòng nào tới shelter gần nhất đạt **`median = 2` bước (`p90 = 4`, `max = 6`)**. Trong thiết kế region, khoảng cách `2–4` phòng giữa các điểm nghỉ đảm bảo người chơi luôn đủ thời gian khám phá nhánh phụ mà không bị ức chế.
- **Đồ thị nhánh có kiểm soát**: Bậc đỉnh (số lối ra kết nối) có `median = 2`, `mean = 2.21`, `max = 6`. Các **Hub định hướng (Landmark Hubs)** bậc `5–6` (`100K_SB_alduris_1` bậc `6`, `100K_SL_alduris_1` bậc `6`, `100K_OE_ratrixrose_1` bậc `5`, `100K_SB_gamerguy35_1` bậc `5`, `100K_SS_novatheskeledragon_1` bậc `5`, `100K_WARB_hallowfish_1` bậc `5`) đóng vai trò ngã tư giao cắt giữa các cánh thay vì để mọi phòng đều chằng chịt lối ra.
- **Kỹ thuật CRS `NamedAttr` Ecology Quarantine** (`properties.txt` dòng 39 & `world_100k.txt` dòng 523):
  - Mặc định toàn region cấm các nhóm sinh vật cánh: `Room_Attr: Default: 100k_CC_sky-Forbidden, 100k_GW_sky-Forbidden, ..., 100k_HI_ground-Forbidden, ...`.
  - Các `OFFSCREEN` Vulture được gắn nhãn vùng riêng: `0-Vulture-{NamedAttr:100k_CC_sky}-2, 0-Vulture-{NamedAttr:100k_SI_sky}-3, 0-Vulture-{NamedAttr:100k_WPTA_sky}-1`.
  - Từng phòng bật `Stay`/`Like` cho nhóm sinh vật của đúng cánh mình ở phòng đấu trường/ngoài trời, và `Avoid`/`Forbidden` ở phòng ngắm cảnh, hành lang hẹp hoặc phòng chuyển tiếp (ví dụ `100K_HR_eeveeisepic_1` cấm toàn bộ sinh vật để giữ trải nghiệm thị giác thuần túy).
- **Kể chuyện Môi trường & Hệ thống Trưng bày**:
  - `168` `Raincord100k_PearlSpot` phân bố trên `111` phòng dẫn dắt người chơi khám phá `74` viên ngọc màu tùy chỉnh (`CustomPearls.txt`, định dạng `[ADD]<id> : <mainHex> : <highlightHex> : <convId>`) kèm màu thoại nhân vật tùy chỉnh trong `modify/text/colors.txt` (`[ADD]TFL:|0.0823,0.4666,0.2549`).
  - `59` `Raincord100k_SpawnSpot` giúp người chơi nhảy trực tiếp tới từng cánh vùng, còn `slugbase/raincord_100k.json` tăng nhẹ cơ động của Slugcat trưng bày (`walk_speed: 1.2`, `climb_speed: 1.25`, `tunnel_speed: 1.2`, `back_spear: true`) để giảm ma sát di chuyển khi tham quan vùng lớn.

---

## 2. Định lượng "Gu Thẩm Mỹ" từ 958 Rendered PNG & 333 Ma trận Hình học

Giải mã trực tiếp toàn bộ **`958` ảnh phòng đã render (`1400×800` px)** theo bảng mã `LevelColor` của Rain World (`R=255,G=255,B=255` = Sky; `R ∈ [1..90]` = Shaded, `R ∈ [91..180]` = Sunlit; `depth = (R_norm - 1) % 30` với `0..9` = L1, `10..19` = L2, `20..29` = L3; `colorGroup = floor((R_norm - 1) / 30)` = `C0/C1/C2`) cùng toàn bộ **`333` ma trận hình học `.txt`** cho ra các **hằng số định lượng của gu thẩm mỹ cộng đồng bậc thầy**:

### 2.1. Bốn Hằng số Thị giác Toàn cục (`N = 958` Camera Frames)

1. **Tỷ lệ Phân tầng Độ sâu L1 : L2 : L3 (Depth Stratification)**:
   - Trên toàn khung hình: **`Sky` `19.19%` mean (`7.80%` med)** | **`L1` `56.52%` (`57.21%` med)** | **`L2` `14.18%` (`12.62%` med)** | **`L3` `10.11%` (`7.05%` med)**.
   - Tính riêng trên phần kiến trúc (loại trừ bầu trời): **`L1 = 67.20%` : `L2 = 18.99%` : `L3 = 13.61%`**.
   - **Ý nghĩa cho AI Level Design**: Nếu chỉ xây Layer 1 và để trống Layer 2/3, khung hình sẽ bẹt như game Flash 2D. Phòng có chiều sâu đạt chuẩn cần ít nhất **`20–35%` diện tích phần đặc dành cho L2 + L3** (riêng phòng rộng/vista lên tới `35–55%` L2+L3!).
2. **Trọng lực Bố cục 1/3 Dọc (Vertical Thirds Grounding)**:
   - Tỷ lệ khối đặc `L1` trung bình theo 3 dải ngang màn hình (`Top / Mid / Bot`):
     - **1/3 Trên (Top Third)**: **`53.03%`** — vòm trần, dầm treo, tán cây, viền khung trên (framing).
     - **1/3 Giữa (Middle Third)**: **`49.87%`** *(thấp nhất!)* — hành lang gameplay và đường tầm nhìn (sightline) luôn được mở thoáng nhất để nhân vật 40px và sinh vật nổi bật tuyệt đối.
     - **1/3 Dưới (Bottom Third)**: **`66.81%`** *(nặng nhất!)* — nền móng dày đặc tạo trọng lực thị giác (visual grounding) và điểm tựa rõ ràng cho đường đi.
3. **Định luật Tương phản Sáng–Tối `74 : 26` (Chiaroscuro Discipline)**:
   - Xác minh thực nghiệm giữa phòng ngoài trời (`outdoor templates`) và trong nhà (`indoor templates`):
     - **Ngoài trời**: `R ∈ [1..90]` (Shaded) = **`74.32%`** | `R ∈ [91..180]` (Sunlit) = **`25.69%`** | `Sky` = **`31.17%`**.
     - **Trong nhà**: `R ∈ [1..90]` (Shaded) = **`96.72%`** | `R ∈ [91..180]` (Sunlit) = **`3.28%`** | `Sky` = **`2.07%`**.
   - **Bài học sống còn**: Ánh nắng trực tiếp trong Rain World **không bao giờ phủ trắng 80–100% khung hình** (lỗi kinh điển khi để LightMap trắng tinh mặc định!). Ngay cả phòng ngoài trời nắng đẹp cũng chỉ để **`~20–30%` bề mặt hứng sáng trực tiếp** (cạnh trên mái, dải nắng xiên qua khe trần, mặt đứng đón nắng) trên nền **`~70–80%` bóng đổ có chiều sâu**.
4. **Quy tắc Phối màu Tile `45 : 43 : 11` (`C0 : C1 : C2`)**:
   - Phân bố 3 nhóm màu palette (`Color 0 / Color 1 / Color 2`) trên toàn bộ 958 khung hình đạt **`45.20%` : `43.18%` : `10.73%`**.
   - `C0` và `C1` cân bằng nhau làm 2 vật liệu kiến trúc chủ đạo (ví dụ: bê tông/gạch vs thép/ống công nghiệp), còn `C2` đóng vai trò **điểm nhấn bậc 3 giới hạn quanh `~10%`** (chi tiết máy, biển hiệu, viền kết cấu) — tránh rối mắt và bảo vệ khả năng đọc đường đi.

### 2.2. Chỉ số Hình học Chống "Hộp Vuông" (`N = 333` Rooms)

- **Kích thước chuẩn**: Chiều rộng `median = 64` tiles (`p25 = 48`, `p75 = 147`, `max = 776`); chiều cao `median = 37` tiles (`p25 = 35`, `p75 = 75`, `max = 475`). Cỡ màn hình 1-camera tiêu chuẩn là **`48×35` tiles** (cận khít khung nhìn `1366×768` px sau trừ viền biên), mở rộng lên `52–74 × 35–43` khi cần lề framing rộng.
- **Độ đa dạng hình học (Organic & Traversal Vocabulary)**:
  - **`Slopes` (mặt vát 45°)** xuất hiện trong **`245 / 333` phòng (`73.6%`)** — dùng vát cạnh trần, sườn dốc địa hình, chân cột, vòm cong để phá vỡ góc vuông 90° cứng nhắc.
  - **`Platforms` (sàn một chiều `Floor`)** xuất hiện trong **`227 / 333` phòng (`68.2%`)** — tạo cấu trúc cầu thang, giàn giáo công nghiệp, độ thoáng không khí mà không chặn tầm nhìn.
  - **`Camera Angle Distortion`** (kéo 4 góc quad camera lệch phối cảnh ở dòng 13 `.txt`) được áp dụng trong **`181 / 333` phòng (`54.4%`)** — tạo hiệu ứng ống kính rộng/nghiêng đặc trưng của Rain World, làm kiến trúc 2D có cảm giác khối 3D rõ rệt.
  - **Độ biến thiên đường viền (Anti-Flatness)**: `FloorIrregularity median = 33.04%` và `CeilIrregularity median = 32.05%` — nghĩa là trung bình **cứ mỗi `~3` tiles chiều ngang, đường sàn và đường trần lại đổi cao độ ít nhất 1 bậc** (nhờ bậc thềm, hố trũng, bệ máy, mái dốc, vết sụt lở), tuyệt đối không kéo 1 đường ngang phẳng lì 40 tiles!
  - **Yếu tố nước**: `73 / 333` phòng (`21.9%`) có mực nước (`waterLevel >= 0`), trong đó `32` phòng (`43.8%` số phòng nước) bật `waterInFront = 1` để mặt nước phản chiếu phủ lên trước phần hình học ngập.

---

## 3. Phân loại 6 Archetype Phòng Đẳng cấp (Room Taxonomy)

Phân cụm toàn bộ `333` phòng theo kích thước, tỷ lệ khung hình (`W/H`), bố cục camera (`single: 147`, `horizontal-pan: 82`, `2d-grid/L-shape: 54`, `vertical-stack: 50`) và chức năng cho ra **6 archetype chuẩn mực**:

| # | Archetype | Số lượng (`%`) | `W` (p25 / **med** / p75 / max) | `H` (p25 / **med** / p75 / max) | Cams (min / **med** / p75 / max) | Solid / WB-in-Air (`med`) | Floor Irreg (`med`) | PNG `Sky / L1 / L2 / L3` (`med %`) | Phòng mẫu tiêu biểu |
|---|---|---:|---|---|---|---|---|---|---|
| 1 | **Intimate 1-Screen Vignette** | `94` (`28.2%`) | `48 / 48 / 53 / 74` | `35 / 35 / 37 / 41` | `1 / 1 / 1 / 1` | `56.7%` / `45.4%` | `35.5%` | `1.1 / 78.1 / 9.9 / 4.8` | `100K_DS_rolingp3_1` (`48×35`), `100K_WBLA_thysi_1` (`68×39`), `100K_WSUR_novatheskeledragon_1` (`59×38`) |
| 2 | **Panoramic Horizontal Hall / Vista** | `83` (`24.9%`) | `105 / 152 / 191 / 776` | `35 / 35 / 38 / 117` | `2 / 3 / 3 / 15` | `42.3%` / `34.4%` | `30.6%` | `14.7 / 52.5 / 15.0 / 10.0` | `100K_DM_gonterhaoz_1` (`250×79`, 5c), `100K_WRRA_blobtic73391_1` (`152×35`, 3c), `100K_WARB_wonk_1` (`776×35`, 15c) |
| 3 | **Sprawling Multi-Camera Hub / Courtyard** | `50` (`15.0%`) | `126 / 155 / 204 / 361` | `75 / 82 / 118 / 315` | `4 / 6 / 9 / 18` | `48.3%` / `23.1%` | `33.0%` | `17.7 / 50.6 / 12.2 / 8.5` | `100K_GW_wrayk_1` (`306×114`, 18c), `100K_WBLA_greenca_1` (`256×75`, 5c), `100K_LC_blobtic73391_1` (`152×75`, 6c), `100K_WTDB_january_1` (`256×315`, 10c) |
| 4 | **Shelter / Sanctuary** | `47` (`14.1%`) | `31 / 48 / 48 / 117` | `24 / 35 / 36 / 83` | `1 / 1 / 1 / 3` | `89.8%` / `100.0%` | `23.1%` | `0.0 / 97.4 / 1.7 / 0.2` | `100K_LF_chromaticalblight_2` (`60×28`), `100K_HR_dragonly44_1` (`48×35`), `100K_WPTA_novatheskeledragon_1` (`48×36`) |
| 5 | **Tall Vertical Climb / Shaft / Tower** | `40` (`12.0%`) | `48 / 48 / 54 / 74` | `75 / 113 / 155 / 475` | `2 / 3 / 4 / 12` | `36.0%` / `34.4%` | `36.4%` | `5.2 / 58.4 / 14.2 / 7.9` | `100K_WAUA_pur_1` (`62×205`, 5c), `100K_SS_zar4za_1` (`48×155`, 4c), `100K_UW_haysen_1` (`74×235`, 6c), `100K_HI_wonk_1` (`48×475`, 12c) |
| 6 | **Mid-Size Sculpted Chamber** | `19` (`5.7%`) | `64 / 72 / 82 / 103` | `44 / 68 / 75 / 80` | `1 / 2 / 2 / 3` | `63.4%` / `30.3%` | `37.8%` | `0.9 / 66.9 / 12.6 / 9.8` | `100K_OE_frostbite1036_1` (`48×75`, 2c), `100K_WPTA_nopuddles_1` (`103×75`, 3c), `100K_OE_kemkemkemkemkemkem_1` (`72×41`, 1c) |

### Quy tắc Chọn & Thiết kế Theo Archetype

- **Intimate 1-Screen Vignette (`48×35`, 1 cam)**: Đóng vai trò "tranh tĩnh vật kiến trúc" (architectural vignette) và phòng chuyển nhịp giữa các không gian lớn. Do `Solid` cao (`56.7%`) và `Sky` thấp (`1.1%`), giá trị thẩm mỹ đến từ **framing 4 góc chắc chắn**, **`WallBehind` trong không khí ~45%** (tạo khoang hốc nửa kín nửa hở) và `FloorIrregularity ~35.5%`.
- **Panoramic Horizontal Hall / Vista (`152×35`, 3 cams)**: Archetype chuẩn cho cầu vượt, mái nhà, hành lang nhà máy hoặc bờ biển. Nên giữ **chiều cao gọn `35–42` tiles** để người chơi di chuyển ngang mượt mà, mở **`Sky` `15–50%`** ở nửa trên, và đẩy **`L2 + L3` lên `~25%`** (cầu vòm, ống dẫn song song, tháp hậu cảnh).
- **Tall Vertical Climb / Shaft / Tower (`48×113..235`, 3–6 cams)**: Chiều rộng gọn `48–74` tiles giúp khung hình tự nhiên tạo hiệu ứng "hầm đứng" nhờ **2 bức tường L1 hai bên đóng khung `20–30%` mỗi mép**. Luôn dùng **cột leo (`VBeam`), sàn một chiều xen kẽ, và `FadePalette` đổi dần theo trục Y qua từng camera** (`0 → 0.24 → 0.43 → 0.61 → 0.80` như `100K_WAUA_pur_1`) để người chơi cảm nhận rõ độ cao thay đổi!
- **Sprawling Multi-Camera Hub / Courtyard (`155×82`, 6+ cams)**: Không gian cao trào (set-piece / landmark). Cần **ít nhất 1 kiến trúc mỏ neo trung tâm** (cổng vòm lớn, tháp ăng-ten, lò phản ứng) và bố trí **nhiều tầng đường đi** (đường trên mái ít quái, đường giữa trực diện, đường cống ngầm thoát hiểm). Nhớ đánh dấu `PERF_HEAVY` trong `world_XX.txt` nếu vượt `10+` camera và dày decal/prop như `100K_GW_wrayk_1` (`18` cams).
- **Shelter / Sanctuary (`48×35` hoặc `60×28`, 1 cam)**: Dù `Solid ~90%` và `WallBehind = 100%` bên trong buồng ngủ, các shelter bậc thầy **không bao giờ để 85% khung hình ngoài buồng là màu đen chết** — chúng hoặc chạm khắc vách hầm công nghiệp bao quanh, hoặc cắt lát `30–40%` khung hình để hé lộ một mảnh thiên nhiên/tàn tích bên ngoài (xem mục 4.6).

---

## 4. Phân tích Thị giác Chuyên sâu: 6 Phòng Tiêu biểu & 5 Bảng màu

Dưới đây là kết quả kiểm tra thị giác trực tiếp (pixel-level visual study) trên **6 ảnh phòng tương phản mạnh** và **5 ảnh palette/terrainpalette** trong `Raincord_100k_Gallery_Region`:

### 4.1. Monumental Interior Shaft — `100K_WAUA_pur_1_3.png` (`62×205`, 5 cams, Ancient Urban)
- **Foreground Framing kiểu rèm sân khấu**: Hai khối tường L1 đen đặc (~`28%` bên trái, ~`25%` bên phải) bóp không gian thành một trục đứng trung tâm (`47%` chiều rộng), tạo cảm giác hoành tráng và sâu hút của một giếng máy cổ đại.
- **Focal Anchor đối xứng có phá vỡ hữu cơ**: Chính giữa khung hình là khối tản nhiệt khổng lồ gồm **9 thanh nan dọc (fluted louvres)** kẹp giữa 4 hốc quạt tròn (`AdjustableFan`), ống dẫn uốn chữ U và dầm chéo L2. Điểm ăn tiền là **vết vỡ xói mòn + bụi cây nhỏ trên đỉnh khối** và **dây cáp mảnh rủ xuống dưới đáy** — chỉ 5% phá vỡ bất đối xứng đủ biến khối kiến trúc brutalist thành phế tích sống.
- **Độ sâu không cần bầu trời (`Sky = 0.46%`)**: Dù gần như kín hoàn toàn, bức ảnh vẫn tách bạch hoàn hảo 3 lớp nhờ bậc thang độ sáng/độ sâu rõ rệt: tường L1 đen sâu (`70.8%`), dàn ống & quạt L2 (`15.3%`), vách giếng kẻ rãnh L3 (`13.4%`), cộng thêm chuyển màu dọc 5 camera bằng `FadePalette: 10`.

### 4.2. Skyline / Rooftop Vista — `100K_DM_gonterhaoz_1_4.png` (`250×79`, 5 cams, Custom `Palette 999999999` + `Rf_MoonCity`)
- **Bố cục Đường chân trời 1/3 (Rule of Thirds)**: Bầu trời trắng chiếm ~`32%` phía trên-phải (nhường không gian âm cho nền parallax `Rf_MoonCity` + hiệu ứng `Advertisements`), trong khi **1/3 đáy là sàn mái liền mạch với dãy ô cửa thông gió bo góc lặp nhịp điệu** — người chơi liếc 0.2 giây ở tỷ lệ Slugcat 40px là nhận ra ngay mặt sàn chạy được.
- **Tương phản Khối lượng Bất đối xứng (Tower vs Monolith)**: Bên trái là 2 tháp khung thép thanh mảnh mang ký tự neon `EffectColor` tím-hồng (`F / O / G`) nối với nhau bằng dây điện võng catenary và bánh quạt tròn lớn; bên phải là khối nhà mái hộp nặng nề có **chảo radar nghiêng (parabolic dish)** đặt đúng giao điểm 1/3 phải làm điểm neo kể chuyện.
- **Ánh nắng xiên Chiaroscuro**: Đường ranh bóng đổ chéo cắt từ góc trên-trái xuống ngang thân tòa nhà: phần đỉnh mái và mặt đón nắng bên trái rực đỏ sáng (`R > 90`), còn phần thân giữa chìm trong bóng râm sâu (`R <= 90`), làm nổi bật hình khối ngay cả trước khi áp palette!
- **Tiết chế `EffectColor`**: Các cụm cỏ/ánh đèn `EffectColor` xanh-tím chỉ mọc sát chân tường và trên bảng hiệu — tuyệt đối không rải rác lên bề mặt chạy.

### 4.3. Overgrown Ruined Megastructure — `100K_GW_wrayk_1_10.png` (`306×114`, 18 cams, `Palette 9 + Fade 11 + MorePalette0 10`)
- **Tỷ lệ phân tầng vàng `1 : 1 : 1` (`L1 32.9% / L2 26.1% / L3 26.3%`, `Sky 14.8%`)**: Đây là hình mẫu đỉnh cao về kiến trúc gạch đổ nát nhiều tầng. Tầng dưới có nhịp **3 vòm gạch cong (vaulted arches)** đóng khung những ống quạt tròn hoen gỉ trong L2/L3; tầng trên là sàn gạch đứt gãy kết hợp dầm thép xiên, cụm cột ống lớn mép trái và vành quạt khổng lồ cắt mép trên-phải.
- **Đường dẫn mắt bằng Dây leo & Tia nắng chéo**: Xích sắt và dây leo L1 rủ cong catenary từ góc trên-trái dẫn mắt trực tiếp vào lối đi trung tâm; các dải nắng xiên sắc nét xuyên qua lỗ thủng trần rọi xuống vòm gạch, tạo cảm giác "thánh đường đổ nát".
- **Logic Sinh thái của Thực vật & Decal**: Các bụi cỏ lau `EffectColor` chỉ mọc thẳng đứng từ kẽ gạch trên gờ ngang (đúng chỗ đọng nước mưa), kết hợp **`52` `CustomDecal`** rỉ sét/rêu phủ phá vỡ hoàn toàn sự lặp lại của tile gạch.

### 4.4. Overgrown Vertical Canopy — `100K_OE_frostbite1036_1_2.png` (`48×75`, 2 cams, 4-Way Palette `431 + 29 + 3 + 11`)
- **Zero-Boxiness Thuần Hữu cơ**: Toàn bộ khung hình gần như không có một cạnh 90° thẳng băng nào. Các tầng tán lá dương xỉ/cọ L1–L2 ôm viền 4 cạnh tạo khung tự nhiên, chừa **3 ô cửa sổ bầu trời trắng** (mép trái, hốc trên-trái, dải giữa-phải) để ánh sáng ngược (backlighting) cắt sắc nét hình bóng lá.
- **Trục Thân cây Trung tâm & Tín hiệu Điều hướng**: Thân cây cổ thụ xù xì dựng đúng trục dọc giữa, bắt viền nắng sáng dọc mép trái, phía dưới buông mành rễ/dây leo mảnh phủ 1/4 đáy. Dù tán lá cực kỳ dày đặc, tác giả vẫn đặt **hàng 3 nấc bám tường gọn gàng ở trục giữa** và giữ silhouette nhánh đứng rõ rệt — chứng minh rằng dày đặc hữu cơ **vẫn phải chừa lối đọc gameplay minh bạch**.

### 4.5. Dramatic Vertical Zero-G Shaft — `100K_SS_zar4za_1_4.png` (`48×155`, 4 cams, Five Pebbles)
- **Độ tương phản Hình–Nền (Figure–Ground Separation) Đỉnh cao cho Zero-G**: Lớp L3 là một **mảng tường phát sáng `EffectColor` tím rực đồng nhất**, phía trước là **lưới kết cấu L2 đục lỗ tròn khổng lồ đều nhịp (4×5 vòng tròn)**, còn 2 bên và đáy là vách máy L1 dày đặc gồ ghề, ăn mòn bất đối xứng với 2 hốc tối lõm vào tường và 1 đảo máy nổi nhỏ.
- **Khả năng đọc ở Tỷ lệ 40px**: Khi trôi trong `ZeroG`, người chơi cần nhìn thấy **cột bám (`VBeam`/`HBeam`) và mép tường trong tích tắc**. Bằng cách đặt các thanh cột L1 mảnh màu đỏ sẫm cắt ngang nền vòng tròn sáng mịn, mọi đường bám và hướng di chuyển đều đọc được 100% không nhiễu mắt.

### 4.6. Atmospheric Sculpted Cutaway Shelter — `100K_LF_chromaticalblight_2_1.png` (`60×28`, 1 cam, Watcher Terrain Shelter)
- **Bố cục Cắt lớp 2 Vùng (40% Ngoại cảnh + 60% Hầm trú ẩn)**:
  - **60% bên phải**: Khối đất đá L1 đen đặc bao bọc **khoang ngủ khoét hữu cơ méo tự nhiên** (không phải hình chữ nhật cắt khuôn!), nối ra bằng đường ống shortcut chữ L đi ngang qua 3 khe thông gió công nghiệp đứng ở vách đệm giữa.
  - **40% bên trái**: Một **lát cắt phế tích bên ngoài** có khe trời nhỏ góc trên-trái, tấm bạt/dây leo `EffectColor` uốn lượn mềm mại, vòng cáp cuộn, trụ gạch vỡ và lớp địa hình hữu cơ từ Watcher `TerrainHandle` + `TerrainPalette: rustedwrecks` + `6 MudPit` + `7 CustomDecal`.
- **Bài học Vàng**: Chỉ trong 1 màn hình `60×28`, bố cục cắt lớp này kể trọn câu chuyện *"chui từ vùng đất bùn lầy đổ nát vào một hang trú ẩn ẩn sâu trong lòng công trình"*.

### 4.7. Giải phẫu Custom `palettes/` (`32×16`) & Watcher `terrainpalettes/` (`32×7` / `32×13`)

Kiểm tra trực tiếp 5 file ảnh palette trong mod cho thấy cấu trúc chuẩn xác để tự chế màu vùng:
- **`palette106.png` (`32×16`, dùng cho `100K_SB_miles4daze_1`)**: Dải màu đất nung–gỉ sắt ấm (`burnt sienna / terracotta`) từ đen obsidian ở độ sâu 0 sang đỏ gạch rồi tan vào sương vàng đất ở độ sâu 29; nửa trên (hàng `0–7`) là trạng thái sáng với bầu trời kem ngà và nước xanh ngọc lục bảo; nửa dưới (hàng `8–15`, Darkness/Night) dìm toàn bộ xuống nâu-đen sâu để nguồn đèn tạo vầng sáng cực kịch tính.
- **`palette80670.png` (`32×16`)**: Trời sương xám-trắng lạnh (`#e0e2e0`) tương phản mạnh với dải rêu xanh ngọc bích (`emerald/olive`) trải từ đậm ở L1 sang mù sương trắng ở L3; nửa dưới lặp lại nửa trên (phong cách vùng sương mù u ám ổn định, không tối sập theo đêm).
- **`palette999999999.png` (`32×16`, dùng cho `100K_DM_gonterhaoz_1`)**: Tông đô thị đêm lạnh (xám đá phiến–chàm xanh ở tiền cảnh tan vào sương bạc–tím nhạt ở hậu cảnh, trời trắng ngà sắc nét), nửa dưới ngả sang tông hoàng hôn sepia-ấm phục vụ chu kỳ `DayNight-1`.
- **`terrainpalettes/stardust.png` (`32×13`, dùng ở `9` phòng `WORA`/`WARB`/`SI`) & `ice_test.png` (`32×7`, dùng ở `100K_WARG_crafterz_1`)**: `TerrainPalette` của Watcher quy định gradient riêng cho mesh địa hình `TerrainHandle`/`TerrainRubble` (độc lập với palette gạch của phòng!), cho phép kết hợp gạch tối lạnh với địa hình băng sáng (`ice_test`: trắng băng → xanh thép → xám đá) hoặc cát bụi vũ trụ (`stardust`: đen than-thông đậm → bạc bụi với góc nhấn xanh bạc hà).

---

## 5. Thư viện Công thức `_settings.txt` + `Effects` + `PlacedObjects` + `Palette` (Mood Recipes)

### 5.1. Ngưỡng Tiết chế Hiệu ứng & Khí hậu (Atmospheric Restraint Sweet Spots)

Khai thác toàn bộ `334` `_settings.txt` (sau khi kế thừa `63` phòng dùng `Template: 100k_settingstemplate_*`) cho thấy bậc thầy Rain World **luôn giữ intensity ở mức thấp–trung bình và phối lớp nhiều hiệu ứng nhỏ**, thay vì kéo một hiệu ứng lên `1.0`:

| Tham số / Effect | Số phòng sử dụng | Min | p25 | **Median (Sweet Spot)** | p75 | Max | Ghi chú thẩm mỹ |
|---|---:|---:|---:|---:|---:|---:|---|
| `Flies` | `82` | `0.01` | `0.11` | **`0.15`** | `0.25` | `1.00` | Thêm sức sống sinh học ở mức `0.10–0.25`; `>0.5` gây rối mắt |
| `Fog` | `67` | `0.02` | `0.24` | **`0.46`** | `0.75` | `1.00` | Công cụ tách lớp L1/L2/L3 số 1; `0.25–0.55` cho phòng thường, `0.75–1.0` cho vista sương |
| `LightBurn` | `59` | `0.01` | `0.09` | **`0.14`** | `0.30` | `1.00` | Tạo quầng nắng dịu ở `0.10–0.25`; tránh `>0.45` trừ phòng cháy sáng có chủ đích |
| `RockFlea` | `46` | `0.01` | `0.05` | **`0.12`** | `0.20` | `1.00` | Chi tiết nền đất sống động, luôn giữ nhẹ `0.05–0.20` |
| `GreenSparks` | `27` | `0.03` | `0.15` | **`0.34`** | `0.40` | `0.66` | Đặc trưng Exterior/Underhang/Superstructure, đi cặp `Lightning` |
| `Darkness` | `26` | `0.00` | `0.04` | **`0.25`** | `0.38` | `0.86` | `0.15–0.35` làm sâu bóng râm; chỉ dùng `>0.7` ở phòng bắt buộc cần Lantern |
| `SkyBloom` / `Bloom` | `21` / `20` | `0.05` | `0.22` | **`0.37` / `0.39`** | `0.68` | `1.00` | Quầng sáng bầu trời & nguồn đèn (`0.25–0.45` tối ưu) |
| `Contrast` | `17` | `0.01` | `0.02` | **`0.05`** | `0.10` | `0.20` | **Vi chỉnh cực nhẹ (`0.02–0.10`)**, không bao giờ vượt `0.20`! |
| `FairyParticles` | `16` | `0.05` | `0.12` | **`0.26`** | `0.40` | `1.00` | Bụi sáng mơ màng cho rừng cổ thụ / tàn tích / đô thị tuyết |
| `Clouds` | `218` | `0.00` | `0.15` | **`0.25`** | `0.39` | `1.00` | Bóng mây trôi tạo chuyển động tĩnh lặng cho phòng lộ thiên |
| `Grime` | `232` | `0.00` | `0.02` | **`0.19`** | `0.32` | `0.66` | Lớp bụi cũ `0.15–0.35` tạo chất liệu cũ kỹ, `0` cho phòng siêu sạch/băng tuyết |
| `CeilingDrips` | `83` | `0.00` | `0.00` | **`0.22`** | `0.56` | `1.00` | Giọt nước nhỏ từ trần ở vùng ẩm (`SL`, `DS`, `GW`, `HR`) |
| `RainIntensity` | `56` | `0.00` | `0.00` | **`0.18`** | `0.60` | `1.00` | Đi cùng `DangerType`: `Flood (46)`, `None (39)`, `Rain (27)`, `Sandstorm (19)`, `FloodAndRain (17)`, `Thunder (11)`, `Blizzard (4)` |

**Các Combo Effect Đồng xuất hiện Mạnh nhất (Co-Occurrence Bundles)**:
- **Exterior Storm Stack**: `ElectricDeath` + `GreenSparks` (`21` phòng) + `Lightning` (`20`) + `ExtraLoudThunder` (`14`)
- **Zero-G Superstructure Stack**: `ZeroG` + `ZeroGSpecks` (`12`) + `SunBlock` (`11`) + `SSSwarmers`
- **Humid Ruin Stack**: `Fog` + `Flies` (`18`) + `RockFlea` (`18`) + `LightBurn` (`12`)
- **Nocturnal Glow Stack**: `Darkness` + `LightBurn` (`12`) + `Fog` (`9`) + `FairyParticles` / `FireFlies` (`9`)

### 5.2. Nghệ thuật `FadePalette` & Đa-Palette (`84.7%` Số Phòng!)

Phát hiện nổi bật nhất trong toàn bộ dữ liệu settings: **`283 / 334` phòng (`84.7%`) dùng `FadePalette`** (top palette đích để trộn: `8` ở `66` phòng, `17` ở `22`, `15` ở `21`, `10` ở `20`, `0` ở `15`, `20` ở `13`). Ngoài ra `21` phòng còn dùng **`MorePalette0` / `MorePalette1`** (RegionKit) để trộn 3–4 bảng màu cùng lúc! Ba kỹ thuật chuẩn:
1. **Gradient Dọc/Ngang theo Camera**: Mỗi camera trong phòng nhiều màn hình nhận một trọng số tăng dần (`FadePalette: 10, 0, 0.24, 0.43, 0.61, 0.80` trong `100K_WAUA_pur_1`), giúp chuyển nhiệt độ màu mượt mà khi người chơi leo sâu xuống lòng đất hoặc tiến dần ra ngoài trời.
2. **Pha Chế Bảng Màu Độc Bản (Micro-Grading)**: Pha cố định `15–35%` một palette phụ (ví dụ `Palette: 443` + `FadePalette: 8, 0.31, 0.31, 0.31` trong `100K_WARC_overpoweredpizza_1`) để tạo sắc thái mới không trùng bất kỳ vùng vanilla nào mà không cần vẽ file PNG palette mới.
3. **Trộn Tách Biệt Địa Hình Watcher**: Kết hợp `TerrainPalette` + `TerrainFadePalette` (ví dụ `TerrainPalette: badlands` + `TerrainFadePalette: ridgesnow, 0.043...` trong `100K_WBLA_greenca_1`).

### 5.3. 8 Công thức Mood Recipes Tái sử dụng được (Trích Xuất Xác minh từ Gallery)

| # | Phong cách / Mood | Phòng tham chiếu | Palette & Fade | EffectColor & Climate | Effects (Exact Keys & Amounts) | PlacedObjects & Audio Chủ chốt |
|---|---|---|---|---|---|---|
| 1 | **Monumental Urban Shaft** | `100K_WAUA_pur_1` | `Palette: 101`<br>`FadePalette: 10, 0, 0.24, 0.43, 0.61, 0.80` | `EffectColorA: 15`, `B: 19`<br>`Grime: 0.18`, `DangerType: None`, `WetTerrain: OFF` | `Ancient Urban View-0.67`, `ModifyEffectColorA-0,0.12,0.05`, `LightBurn-0.22`, `Flies-0.10`, `RockFlea-0.04`, `Ant-0.04`, `Beetle-0.05`, `Moth-0.05`, `DirtyWater-1` | `LightSource (17)`, `AdjustableFan (12)`, `CustomDecal (7)`<br>`OMNI: AM_ENV-CityTone`, `AM_IND-12thFloor` + `SPOT: SO_IND-WinFan`, `AM_IND-ElectricHum01` |
| 2 | **Neon-Noir Skyline Vista** | `100K_DM_gonterhaoz_1` | `Palette: 999999999` (custom slate/dusk) | `EffectColorA: 11`, `B: 18`<br>`Clouds: 0.31`, `Grime: 0.005`, `BackgroundType: rf_mooncity` | `RoofTopView-1`, `Advertisements-0.40`, `FairyParticles-1`, `Dustpuffs-0.51`, `Coldness-1`, `Fog-1`, `Brightness-0.05`, `Moth-0.35`, `DayNight-1` | `LightSource (25)`, `CustomDecal (16)`, `SnowSource (5)`, `LanternOnStick (5)`, `DayNightSettings`<br>`OMNI: am_env-lightwind`, `am_env-natwind` |
| 3 | **Sunlit Ruined Megastructure** | `100K_GW_wrayk_1` | `Palette: 9`<br>`FadePalette: 11` (`0.20..0.33`)<br>`MorePalette0: 10` (`0..0.11`) | `EffectColorA: 13`, `B: 18`<br>`Clouds: 0.21`, `Grime: 0.37`, `BkgDroneVolume: 0.28` | `SilenceWater-1`, `Bloom-0.16` *(tối giản effect để ưu tiên 52 decals & kiến trúc 18-cam!)* | `CustomDecal (52)`, `MusicEvent: rw_37 - garbage city shuffle`<br>`OMNI: AM_ENV-WinterTrees`, `LightWind` + `SPOT: waterGurgleLOOP1`, `AM_IND-Warehouse01` |
| 4 | **Dreamlike Canopy Above Clouds** | `100K_OE_frostbite1036_1` | `Palette: 431`<br>`FadePalette: 29` (`0.45, 0.63`)<br>`MorePalette0: 3`, `MorePalette1: 11` | `Clouds: 0.33`, `Grime: 0`, `RumbleIntensity: 0`, `DangerType: None`<br>`BackgroundType: atc_si_saint` | `AboveCloudsView-1`, `FairyParticles-0.22`, `DayNight-0.5`, `SkyAndLightBloom-0` | `BlinkingFlower (26)`, `DangleFruit (5)`, `Vine (4)`, `LightSource (4)`, `KarmaFlower (1)`<br>`OMNI: am_env-outside`, `windgrass`, `woods`, `forest` |
| 5 | **Zero-G Neural & Rot Shaft** | `100K_SS_zar4za_1` | `Palette: 24`<br>`FadePalette: 23, 0, 0.08, 0.13, 0.17` | Interior Zero-G | `ZeroG-1`, `ZeroGSpecks`, `Bloom`, `SunBlock`, `SSSwarmers` | `LightSource (18)`, `WallMycelia (12)`, `CoralNeuron (6)`, `CoralCircuit (5)`, `CoralStem (5)`, `DeepProcessing (5)`, `PassiveCorruption (5)`, `Corruption (4)`, `CorruptionDarkness (2)`<br>`OMNI: SO_SFX-Drowning`, `Doomsday` + `SPOT: AM_IND-DeepHum` |
| 6 | **Bioluminescent Submerged Grotto** | `100K_WRFA_blobtic73391_1` | `Palette: 208`<br>`FadePalette: 209, 0.30, 0.15` | `EffectColorA: 13`, `B: 2`<br>`DangerType: Flood` | `Fog-0.07`, `WaterLights-0.21`, `DarkenLights-0.07`, `Bloom-0.11`, `LightBurn-0.10`, `Salt Flakes-0.10`, `TinyDragonFly-0.16`, `WaterGlowworm-0.11`, `Moth-0.12`, `Darkness-0.04`, `Flies-0.15` | `BlinkingFlower (4)`, `WaterNut (3)`, `GlowWeed (3)`, `AirPocket (2)`, `BubbleGrass (2)`, `LightBeam (2)`, `LightSource (2)`, `GooDrips (2)`<br>`OMNI: AM_WAT-Sea01`, `Shoreline`, `SO_SFX-LakeBottom`, `UnderWaterSub`, `SO_WAT-ProperDrips` |
| 7 | **Watcher Arid Badlands & Terrain** | `100K_WBLA_greenca_1` | `Palette: 98` + `FadePalette: 0` (`0.15..0.01`)<br>`TerrainPalette: badlands` + `TerrainFadePalette: ridgesnow` (`0.043`) | `EffectColorA: 2`, `B: 0`<br>`DangerType: Sandstorm`, `Grime: 0.15`<br>`TerrainLight: 0.47`, `TerrainStainAmount: 0.40`, `TerrainGrain: 1`, `TerrainDepth: -5` | `ModifyEffectColorB-0.13,0.5,0.21`, `HeatWave-0.11`, `Flies-0.10`, `RockFlea-0.05`, `LocustSwarmConfig-0.05,0.5,0.40,0.11,0.21` | `CustomDecal (49)` (`rust1`, `bl_sand`), `TerrainHandle (17)`, `BlackSpot (12)`, `TerrainRubble (8)`, `LocustCloud (3)`, `MudPit (2)`, `GraffitiBomb (2)`<br>`OMNI: am_win_hilltop` + `MusicEvent: rw_111 - laser cutter` |
| 8 | **Volcanic / Sculpted Sanctuary** | `100K_HR_dragonly44_1` / `100K_LF_chromaticalblight_2` | HR: `Palette: 75` + `FadePalette: 31, 0.91`<br>LF: `Palette: 14` + `Fade: 98, 0.24` + `TerrainPalette: rustedwrecks` | HR: `CeilingDrips: 0.49`, `Clouds: 0.51`<br>LF: `DangerType: Sandstorm`, `TerrainEdgeRadius: 23`, `TerrainStainAmount: 0.49`, `TerrainDepth: -10` | HR: `SilenceWater-1`, `LavaSurface-1`, `LethalWater-1`, `FireFlies-1`, `HeatWave-0.49`, `FairyParticles-0.16`, `DarkenLights-0.84`, `SkyAndLightBloom-0.03`<br>LF: `ModifyEffectColorA-0.76,0.51,0.17` | HR: `LightFixture (5)`, `LightSource (4)`, `ShelterBhvrDoorless (1)`<br>LF: `CustomDecal (7)`, `MudPit (6)`, `TerrainHandle (4)`, `BlackSpot (4)`, `NoSpearStickZone (2)` |

---

## 6. Nghệ thuật `CustomDecal`, Custom Scene, Parallax & Audio Layering

### 6.1. Kỷ luật Sử dụng `CustomDecal` (`1,019` decals trên `165/334` phòng = `49.4%`)

- **Tỷ lệ 95% Weathering vs 5% Mural**: Trong `1,019` decals được đặt, tới **`971` (`95.3%`)** là decal phong hóa bề mặt (đứng đầu: `rust1` `101×`, `greybones` `63×`, `rust2` `57×`, `blackrust1` `55×`, `rust3` `50×`, `rustb3` `47×`, `rustb2` `34×`, `megarust` `25×`, `bl_sand` `23×`, `rustb1` `17×`, `rustymetal(var)` `17×`, `runningwhite` `13×`, `dirtywaterline` `8×`, `rf_sand` `8×`), và chỉ **`48` (`4.7%`)** là decal vẽ tay tùy chỉnh từ `/decals/` (`evilrust`, `creativegamer03_dead_flower`, `blackrust3`, `rbor_greenchimneystripe`, `sadbear_rwmah`, `wonk_timbirdgraffiti`, `av3ryface`, v.v.).
- **Kích thước & Độ sâu Chuẩn**:
  - Kích thước quad `median = 399 × 345 px` (`p25..p75 = 234..828 × 201..648 px`) — **decal hiệu quả nhất là các mảng cọ lớn (`~12–40` tiles)** đè lên ranh giới giữa nhiều tile khác nhau để xoá vết ghép lưới (grid seams), chứ không phải rải chục icon nhỏ xíu!
  - `fromDepth`: `median = 0.00`, `p75 = 0.27`, `p90 = 0.52`, `max = 0.70` — bám sát L1 (`0.0–0.3`) và L2 (`0.3–0.6`), kết hợp đặt alpha 4 đỉnh ở mức **`0.08–0.30`** (như các lớp `rust1` alpha `0.28 / 0.087` trong `100K_WBLA_greenca_1`) để hoà vào vật liệu gốc thay vì trông như miếng dán sticker.

### 6.2. Lighting Objects, Parallax Scene & Audio Layering

- **Chiếu sáng Đa Tầng (`PlacedObjects`)**: `LightSource` (`688` objs / `118` phòng) tạo vầng sáng mềm cho hốc tối và đường đi; `LightFixture` (`176` / `32` phòng) và `LanternOnStick` (`65` / `19` phòng) gắn nguồn sáng vào **vật thể vật lý có lý do tồn tại** (diegetic lighting); `LightBeam` (`66` / `38` phòng) tạo tia nắng chiếu xiên xuyên trần; `ColouredLightSource` (`81` / `11` phòng) nhấn màu điểm tụ.
- **Custom Parallax Background (`assets/RegionKit/Backgrounds/Rf_MoonCity.txt`)**: Phối `Type: RoofTopView` với 3 lớp thành phố xa `illustrations/rf_citya_ac.png` (`depth 8.5`), `rf_cityb_ac.png` (`depth 6.5`), `rf_cityc_ac.png` (`depth 10`) và `4` lớp `Smoke` có kích thước/vận tốc khác nhau — kỹ thuật cực gọn để mở rộng tầm vóc vũ trụ sau một phòng mái nhà.
- **SlugBase Menu/Sleep Scenes (`slugbase/scenes/*.json`)**: Phân lớp `3–4` ảnh PNG theo mặt phẳng chiều sâu `depth: 2.0 / 2.2 / 2.8 / 3.7` với `idle_depths: [2.8]`, và đẩy `glow_pos: [-9999, -9999]`, `mark_pos: [-9999, -9999]` để ẩn hiệu ứng Mark/Glow mặc định không khớp bố cục ảnh tùy chỉnh.
- **Phối Âm thanh Môi trường (`AmbientSounds` & `Triggers`)**: Quy tắc chuẩn là **1–2 lớp `OMNI` nền gió/đô thị** (`AM_ENV-LightWind.ogg` `47×`, `AM_ENV-NatWind.ogg` `27×`, `AM_ENV-Outside.ogg` `21×`, `AM_ENV-CityTone.ogg` `14×`, `AM_IND-SuperStructure.ogg` `10×`) kết hợp **nhiều nguồn `SPOT` gắn đúng vị trí vật thể** (`SO_IND-FlourLight.ogg` `31×` ngay bóng đèn, `AM_IND-DeepHum.ogg` `17×` ngay lò máy, `SO_IND-WinFan.ogg` ngay `AdjustableFan`, `SO_WAT-TapWater.ogg` ngay ống chảy), cộng thêm `MusicEvent` trigger (`92` trigger toàn vùng) đặt dạng `Spot` hoặc `Rect` tại đúng khoảnh khắc người chơi bước ra khung cảnh cao trào (`vol ~0.28–0.30`).

---

## 7. Checklist Đối chiếu: Phòng Nghiệp dư (Amateur) vs Phòng Bậc thầy (Master-Craft) cho AI Level Design trong Rained

Sử dụng bảng kiểm định này để **tự phản biện (self-critique)** mọi phòng trước khi render Drizzle cuối cùng qua `rained-mcp` / `rained-cli`:

| # | Tiêu chí | Phòng Nghiệp dư (Amateur Anti-Pattern) | Phòng Bậc thầy (Master-Craft Target — Verified từ 100k Gallery) |
|---|---|---|---|
| 1 | **Hình bóng Sàn & Trần** | Đường sàn phẳng 1 đường thẳng dài `30–40` tiles, tường cắt vuông `90°` như hộp carton (`FloorIrreg < 10%`, `0` slope). | `FloorIrregularity ~28–38%`, `CeilIrregularity ~28–35%` (đổi bậc cao độ mỗi `~3` tiles); kết hợp **`Slopes`** (`73.6%` phòng có) và **`Platforms`** (`68.2%` phòng có) để tạo nhịp lên xuống. |
| 2 | **Phân tầng L1 / L2 / L3** | 95% là tường đặc L1 + nền trắng trơn; L2/L3 bỏ trống hoàn toàn (`L2+L3 < 5%`). | Phần không-phải-bầu-trời đạt xấp xỉ **`67% L1 : 19% L2 : 14% L3`** (riêng sảnh lớn/vista lên tới `1:1:1` như `100K_GW_wrayk_1`); đặt `WallBehind` ở `25–45%` ô không khí phòng kín/bán kín. |
| 3 | **Trọng lực Khung hình (Thirds)** | Đặt khối nặng lơ lửng chính giữa màn hình chặn lối đi, đáy mỏng manh không điểm tựa. | **1/3 Giữa mở thoáng nhất (`L1 ~50%`)** cho tầm nhìn & gameplay 40px; **1/3 Đáy đặc nặng nhất (`L1 ~67%`)** làm nền móng; **1/3 Trên (`L1 ~53%`)** đóng khung mái/vòm/cáp treo. |
| 4 | **Ánh sáng & LightMap** | Để LightMap trắng tinh `255` toàn khung hình → phòng phẳng, chói, mất cảm giác khối. | **Định luật 74 : 26 Chiaroscuro**: Phòng ngoài trời chỉ để **`~20–30%` diện tích hứng nắng trực tiếp** (`R > 90`), còn lại `70–80%` nằm trong bóng đổ có góc nghiêng nhất quán; phòng trong nhà `>90%` bóng sâu + nguồn sáng cục bộ. |
| 5 | **Tỷ lệ Vật liệu Màu (`C0/C1/C2`)** | Chỉ dùng 1 material/tile duy nhất từ đầu tới cuối, hoặc nhồi nhét tile màu nổi tràn lan. | Cân bằng **`~45% C0 : ~43% C1 : ~11% C2`** — 2 nhóm vật liệu kiến trúc chủ đạo (vd: gạch/bê tông + thép/ống) và giới hạn điểm nhấn `C2` + `EffectColor` ở `~10%` tại khe tường/biển hiệu/thực vật. |
| 6 | **Camera & Phối cảnh** | Mọi camera đặt vuông vức phẳng lì, khoảng nhảy giữa 2 camera cắt cụt ngay điểm nhảy khó. | Áp dụng **Camera Angle Distortion** nhẹ (`54.4%` phòng dùng) để tạo chiều sâu khối; căn khung camera theo điểm neo kiến trúc (focal anchor) và giữ vùng chuyển camera ở vị trí đứng an toàn. |
| 7 | **Palette & `FadePalette`** | Giữ 1 `Palette` tĩnh mặc định suốt cả vùng, không có chuyển sắc độ theo độ sâu hay không gian. | **`84.7%` phòng dùng `FadePalette`**! Trộn `15–35%` palette phụ để tạo chất màu riêng, hoặc tạo **gradient chuyển dần qua từng camera** (như `0 → 0.24 → 0.43 → 0.61 → 0.80` của `100K_WAUA_pur_1`). |
| 8 | **Tiết chế `Effects`** | Kéo `Flies=1`, `LightBurn=0.9`, `Contrast=0.8`, `Darkness=0.8` khiến màn hình loá hoặc mù mịt. | Bám ngưỡng ngọt: `Flies 0.10–0.25`, `LightBurn 0.10–0.25`, `RockFlea 0.05–0.20`, `Contrast 0.02–0.10`, `Fog 0.25–0.55`, `Grime 0.15–0.32`, `Clouds 0.15–0.39`. |
| 9 | **Đọc Hình bóng ở Tỷ lệ 40px** | Rải cây cỏ/rác/prop tiền cảnh dày đặc đè lên cột leo, cửa shortcut và mép gờ đứng. | Giữ sạch mọi điểm tương tác (`VBeam`, `HBeam`, `ShortcutEntrance`, mép gờ nhảy); dùng **tương phản hình–nền mạnh** (ví dụ cột L1 tối trên nền sáng L3 hoặc trời trắng) để đọc ngay trong 0.2 giây. |
| 10 | **`CustomDecal` & Kể chuyện** | Không dùng decal nào (lộ đường lưới tile), hoặc dán đầy sticker nhỏ `40×40px` không ăn nhập. | Đặt **mảng decal phong hóa lớn (`230–830 px`)** (`rust1/2/3`, `blackrust1`, `greybones`, `bl_sand`, `dirtywaterline`) ở `fromDepth 0.0–0.3`, alpha thấp `0.08–0.30` để nối liền gạch vỡ; dành decal vẽ tay làm 1–2 điểm nhấn kể chuyện. |
| 11 | **Thiết kế Shelter** | Hộp đen 10×10 trống trơn giữa khoảng không đen kịt, không có bối cảnh hay ánh sáng dẫn đường. | Biến Shelter thành một tiểu cảnh có hồn: vách hang khoét hữu cơ, đường ống vào có kiến trúc đệm, hoặc **cắt lát 30–40% ngoại cảnh** (`100K_LF_chromaticalblight_2`) / nguồn sáng ấm (`100K_HR_dragonly44_1`). |
| 12 | **Âm thanh & Nhịp Region** | Im lặng hoàn toàn hoặc 1 `OMNI` quá to; đường đi dài 12 phòng mới có 1 Shelter; quái tràn lộn xộn. | Kết hợp `1–2` `OMNI` nền + `SPOT` cục bộ gắn đúng quạt/đèn/nước + `MusicEvent` tại vista cao trào; giữ khoảng cách tới Shelter `median = 2` (`<= 4` bước); dùng `Room_Attr` (`Avoid`/`Forbidden` ở phòng nghỉ/chuyển cảnh, `Stay`/`Like` ở đấu trường). |
