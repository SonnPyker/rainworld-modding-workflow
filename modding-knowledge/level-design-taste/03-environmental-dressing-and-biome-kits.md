# 03 — Environmental Dressing, Verified Biome Kits, Arena Dioramas & Full-Region Art Direction

> **Mục tiêu**: Xóa bỏ hoàn toàn lỗi kinh điển của AI khi thiết kế level Rain World ("chỉ đặt khối hình chữ nhật cơ bản, ánh sáng phẳng lì, nền trống rỗng"). Tài liệu cung cấp:
> 1. **6 Bộ Biome Kitbashing đã xác minh 100%** với catalog thật trong `rained_v2.5.1_win-x64/assets/` (Materials L1/L2/L3, Tiles, Props chia tầng `0..9` / `10..19` / `20..29`, Rope/Long props, Effect bám mép, LightMap, Palette).
> 2. **Quy chuẩn thiết kế Map Arena (Diorama 1 màn hình)** rút từ phân tích toàn bộ **35 map Arena gốc** trong `Rain World\RainWorld_Data\StreamingAssets\levels\`.
> 3. **Nghệ thuật thiết kế Toàn Region có bản sắc & nhịp điệu (Macro World-Building)** — từ cung bậc màu sắc (`Palette` → `FadePalette`), chuyển tiếp giữa các subregion, dấu mốc định hướng (landmarks) đến kiểm soát nhất quán bằng ảnh preview.
> 4. **Quy trình 3 Pass bắt buộc** dùng bộ tool mới của `rained-mcp` (`rained_room_sculpt`, `rained_room_edit_lightmap`, `rained_room_render`, `rained_room_preview`).

---

## 1. Tại Sao Phòng AI Dễ Bị "Khối Cơ Bản" — và 5 Luật Phá Vỡ

| Lỗi "Phòng Hộp Cơ Bản" | Giải pháp Chuẩn Rain World (bằng `rained-mcp` v2) |
| :--- | :--- |
| Lightmap trắng bệch (`255`) → khung hình phẳng lì, không chiều sâu | Dùng `rained_room_edit_lightmap`: `fill(shadow)` → `sun_shaft` xiên `60°–75°` → `overhang_shadow` tự đổ bóng từ hình học L1 → `dapple` + `blur` đạt tỷ lệ **`20–30%` nắng : `70–80%` bóng**. |
| Chỉ dùng `fill_rect` / `carve_rect` → cạnh vuông 90° cứng đơ | Dùng `rained_room_sculpt`: `organic_terrain` + `carve_arch` + `build_pillar` (có cột gãy `brokenGap`) + `erode_edges` để tự động tạo mặt vát 45° (`Slopes`). |
| Chỉ xây Layer 1, bỏ trống Layer 2 & 3 → cảnh bẹt như game Flash | Gọi `backdrop_framing` + đặt **Tiles/Props phân tầng độ sâu `10..29`** để hậu cảnh L2+L3 chiếm **`32–45%` diện tích kiến trúc** (35 Arena gốc đạt **`57.8% L1 : 22.8% L2 : 19.4% L3`**!). |
| Toàn bộ phòng dùng 1 `defaultMaterial` (`Concrete`) | Chia **3 vùng vật liệu rõ rệt**: L1 vật liệu kết cấu chính + `patchMaterial` phong hóa ở mép; L2 vật liệu máy móc/ống (`Dense Pipes`, `Small Machines`, `RainStone`); L3 vật liệu siêu cấu trúc/đá xa (`BigMetal`, `SuperStructure`, `Cliff`). |
| `paint_effect_rect` tô thành từng mảng chữ nhật thô | Dùng `auto_dress_edges` bám chính xác mép trên sàn (`floor_top`), mặt dưới trần (`ceiling`), mép tường (`wall`), vạch nước (`waterline`) với độ lan mờ tự nhiên (`reach` + `coverage` + `minIntensity..maxIntensity`), kết hợp `add_hanging_rope` (dây võng catenary) & `scatter_props`. |

---

## 2. Sáu Bộ "Biome Kitbashing Sets" Đã Xác Minh Trong Rained v2.5.1

> Mọi tên **Material**, **Tile**, **Prop**, **Rope/Long Prop** và **Effect** dưới đây đều đã kiểm chứng tồn tại trực tiếp trong `rained_v2.5.1_win-x64/assets/` và render sạch qua Drizzle `Rained.Console.exe`.

### Kit 1 — Overgrown Ruin / Outskirts (`SU` & `Rain_Garden`)
- **Palette gợi ý**: `palette0` (Outskirts nắng dịu), `palette1` (ẩm xanh ngọc), `palette18` (ấm đất nung công nghiệp), `FadePalette: 14` cho hang ngầm; `EffectColorA: 7` (green) hoặc `10` (blue/cyan), `EffectColorB: 6` (dirty green). *(Lưu ý: `palette10` là bảng màu tối đen Shaded Citadel!)*
- **Materials (L1 / L2 / L3 / Patch)**: `Concrete` (L1) + `RainStone` / `Chaotic Stone` (patch mép) | `Dense Pipes` / `ConcreteBricks` (L2) | `BigMetal` / `SuperStructure` (L3).
- **Tiles chủ lực**: `Small Metal Alt`, `Small Stone Floor`, `SU patterns` / `SU grates`, `AltGrateA`–`AltGrateB4`, `Med Supports`, `BG Vertical Pipe`, `BG Horizontal Pipe`, `Brick Cluster`, `FG Mush1` / `FG Mush2`.
- **Props theo độ sâu**:
  - Tiền cảnh (`depth 2..7`): `Moss Hang`, `Moss Drop` *(Long)*, `HangVines`, `WallFlower`, `Small Brick`, `Big Brick`, `RustA` / `GreenSurface` *(Decal)*.
  - Trung cảnh (`depth 10..18`): `Wire`, `ThickWire`, `Wire Bunch`, `Big Root Bundle`, `Arch 1 Prop`, `RopeBridgeBroken`, `FG TreeMushSet`, `Fez Tree`.
  - Hậu cảnh (`depth 20..28`): `WA BgPillar`, `Mega Supports`, `Colossal Wheel`, `skybeam1_1_Prop`.
- **Edge-Aware Effects**:
  - `floor_top`: `Root Grass` (`55..100`, `reach: 2`), `Foliage` / `Fern` (`45..95`, `reach: 2`).
  - `ceiling`: `Ivy` (`50..95`, `reach: 3`), `Hang Roots` (`40..85`, `reach: 3`).
  - `solid_rim`: `Erode` (`35..75`, `reach: 1`) + `Rain Moss` / `Slime` (`40..80`).
- **Lightmap**: `fill(shadow)` → `2–3` `sun_shaft` xiên `68°–74°` xuyên qua khe trần vỡ → `overhang_shadow` (`distanceTiles: 5`) → `dapple` tán cây (`count: 25`) → `blur(6)`.

### Kit 2 — Heavy Industrial Machinery (`HI` / `CC` / `Stormy Coast`)
- **Palette gợi ý**: `palette18` (Industrial thép xám lạnh), `palette6` (Chimney Canopy rực cam), `palette2` (Outskirts nặng mây); `EffectColorA: 18` (red), `EffectColorB: 13` (GW yellow).
- **Materials**: `BigMetal` / `Steel` (L1) + `RidgedMetal` / `Non-Slip Metal` (patch) | `Small Machines` / `Dense Pipes` / `IndustrialGrate` (L2) | `SuperStructure` / `MassiveBulkMetal` (L3).
- **Tiles chủ lực**: `Shipbeam Horizontal A/B`, `Shipbeam Vertical A/B`, `Metal Hub`, `Metal Hub X`, `Fan Cage`, `big wall vent open`, `Round Monster Fan`, `Background AC Fan`, `CraneSupportL/R`, `Piston Head No Cage`, `Small Pipes 1 Block`, `Big Sign B`, `Small Asian Sign B`.
- **Props theo độ sâu**:
  - Tiền cảnh (`2..8`): `Cabinet Clamp`, `Piston`, `Stretched Pipe` *(Long)*, `RustA`, `graffiti1..5`, `Circular Sign`.
  - Trung cảnh (`10..19`): `CogA1..A3`, `CogB1..B2`, `Large Chain`, `Big Chain`, `Fuel Hose`, `Broken Fuel Hose`, `ThickWire`, `Big Big Pipe`, `Machine Arm 1/2`, `CableMaze10x10`.
  - Hậu cảnh (`20..29`): `Colossal Wheel`, `Big Water Wheel`, `dish`, `dishsupportlong`, `WA BgPillar`.
- **Edge-Aware Effects**:
  - `solid_rim`: `Rust` (`50..95`, `reach: 1`), `Melt` (`25..65`, `reach: 1`), `Rubble` (`35..70` ở `floor_top`).
  - `ceiling`: `Wires` (`45..85`, `reach: 2`), `Chains` (`35..75`, `reach: 3`).
- **Lightmap**: `fill(shadow)` → `sun_shaft` hẹp gắt `62°` qua cửa gió/ô mái → `rect(light)` ô cửa công nghiệp → `overhang_shadow(distanceTiles: 6)` → `blur(4)` (bóng sắc hơn tự nhiên!).

### Kit 3 — Subterranean Vault & Ancient Cavern (`SB` / `SH` / `Golden Palace`)
- **Palette gợi ý**: `palette14` (Subterranean sâu thẳm), `palette11` (Shaded Citadel tối tím), `palette26`; `EffectColorA: 3` (cyan), `EffectColorB: 16` (purple).
- **Materials**: `Rough Rock` / `Temple Stone` (L1) + `Chaotic Stone 2` / `Bricks` (patch) | `Tiled Stone` / `3DBricks` / `Cliff` (L2) | `Deep Earth` / `SlateCovering` (L3).
- **Tiles chủ lực**: `Ornate Block A/B/C`, `Tall Ornate Block A/B`, `Medium-Big Temple Stone`, `Glyph Wall Blank`, `Brick Cluster`, `Icicle A/B`, `Small Stone Slope NE/NW/SE/SW`, `Sewer Wall Block N/S/W/E`.
- **Props theo độ sâu**:
  - Tiền cảnh (`2..7`): `Small Brick`, `Big Brick`, `Cracks1`, `Cracks2` *(Antimatter)*, `Dirt1`.
  - Trung cảnh (`10..18`): `Arch 1 Prop`, `Faceless Idol`, `Head Statue`, `Head Statue 2`, `Hanging Cloth`, `Small Chain`, `Chunky Chain`, `Big HK Roots`.
  - Hậu cảnh (`20..28`): `WA BgPillar`, `MegaHole` *(Antimatter)*, `Mush Walls`.
- **Edge-Aware Effects**:
  - `ceiling`: `Thick Roots` (`45..90`, `reach: 3`), `Cobwebs` (`35..75`, `reach: 2`).
  - `solid_rim`: `Roughen` (`55..95`, `reach: 1`), `Super Erode` (`30..65`, `reach: 1`), `BlackGoo` (`50..100` ở hố sâu đáy).
  - `floor_top`: `Fungi Flowers` / `Mushroom Stubs` (`35..80`, `reach: 2`).
- **Lightmap**: **`85–95%` shadow** (`fill(shadow)`), chỉ mở **1–2 khe sáng hẹp (`ellipse` / `sun_shaft`)** chiếu thẳng xuống điểm nhấn (`Head Statue` / vòm trung tâm) → tạo cảm giác thánh điện ngầm cực kỳ kịch tính.

### Kit 4 — Submerged Cistern & Shoreline (`SL` / `DS` / `Coral Caves`)
- **Palette gợi ý**: `palette0` (Shoreline xanh sáng), `palette4` (Drainage ẩm tối), `palette12`; `EffectColorA: 4` (neon cyan), `EffectColorB: 10` (blue).
- **Materials**: `RainStone` / `ConcreteBricks` (L1) + `ShellWall` / `SlateCovering` (patch ngập nước) | `Canalwall2` / `Dense Pipes` (L2) | `BigMetal` / `Rocks` (L3).
- **Tiles chủ lực**: `Canalwall2 Segment/Divider/Ladder/Grate`, `Sewer Wall N`, `Hall 3x3 Pipe Segment/Opening`, `Sponge`, `Coral Shelf One`, `Buoy`, `Shipcorner L/R 4x4`, `Filter Vertical`.
- **Props theo độ sâu**:
  - Tiền cảnh (`2..8`): `Tube`, `RidgedTube`, `Fat Hose`, `GreenSurface`, `ShroomCup`.
  - Trung cảnh (`10..19`): `Big Water Wheel`, `Pipe` clusters, `RopeBridge`, `Small Vents`, `Ring Chain`.
  - Hậu cảnh (`20..28`): `WA BgPillar`, `skybeam2_1_Prop`.
- **Edge-Aware Effects**:
  - `waterline`: `Slime` (`60..100`, `reach: 3`), `Barnacles` (`50..95`, `reach: 2`), `Wastewater Mold` (`40..85`, `reach: 2`).
  - `floor_top` dưới nước: `Mixed Facing Kelp` (`45..95`, `reach: 3`), `Coral Growers` (`40..85`, `reach: 2`).
  - `ceiling`: `SlimeX3` (`35..75`, `reach: 2`).

### Kit 5 — Sky Megastructure & Communications Vista (`SI` / `UW` / `Raincord` Skyline)
- **Palette gợi ý**: `palette17` / `palette22` (Sky Islands), `palette16` (The Wall hoàng hôn), `palette8`; `EffectColorA: 15` (alt yellow), `EffectColorB: 1` (neon pink).
- **Materials**: `SuperStructure` / `4Mosaic` (L1) + `Circuits` / `Tiny Signs` (patch) | `SuperStructure2` / `Scaffolding` / `CageGrate` (L2) | `MassiveBulkMetal` / `Shallow Circuits` (L3).
- **Tiles chủ lực**: `Spire`, `Spire Dish Only`, `Holes Antenna Divider N/S`, `Satellite Box`, `Mini Spire Ball`, `Roof House 1 Hole/3 Holes`, `Crossclimb Segment 2`, `Mega Supports`, `Alley Plate A`, `White Plate A/B`, `AiScreenTile`.
- **Props theo độ sâu**:
  - Tiền cảnh (`2..7`): `Circular Sign GridSnap`, `Stretched Wire`, `Christmas Wire`, `Ornate Wire`.
  - Trung cảnh (`10..18`): `dish`, `dishsupportdouble`, `loopantennafront`, `Zero-G Wire`, `Zero-G Tube`, `SS Plate N/S/E/W`.
  - Hậu cảnh (`20..29`): `skybeam1_1_Prop`, `skybeam2_1_Prop`, `CortexPearlNoRings 25x25x9`.
- **Edge-Aware Effects**: `Wires` (`50..90` trên trần/cột), `Circuit Plants` (`30..70`), `Restore As Scaffolding` (`25..60` trên rìa hỏng), `Rubble` (`25..55`).
- **Lightmap**: `Sky 25–38%`, góc nắng thấp ngang (`angleDeg: 50°–60°`), tia nắng rộng cắt chéo qua các tháp ăng-ten để tôn khối 3D của megastructure.

### Kit 6 — Bio-Horror / Organic-Industrial Rot (`Metastasis` / `GW` / `Fetid Glen`)
- **Palette gợi ý**: `palette5` (Garbage Wastes), `palette13` / `palette25` (Rot/Infected), `palette15`; `EffectColorA: 17` (neon purple) hoặc `18` (red), `EffectColorB: 6` (dirty green).
- **Materials**: `Trash` / `MegaTrash` / `FungusWall` (L1) + `Rough Rock` / `LargeTrash` (patch) | `Dense Pipes` / `Chaotic Greeble` (L2) | `BigMetal` / `Cliff` (L3).
- **Tiles chủ lực**: `FG Small Mush1`, `FG Mush1/2`, `FG Large Mush1/2`, `Ship Hatch Cover`, `Ship crawlHole`, `Truchet Tube`, `BrainTree`, `MushroomTree`.
- **Props theo độ sâu**:
  - Tiền cảnh (`2..8`): `EyeShroom`, `ShroomCup`, `Destruction1..3`, `Destructionballs`, `AlienPlant`, `Cabinet Beast`.
  - Trung cảnh (`10..19`): `FG TreeMushSet`, `FG TreeMushStem`, `Big Root Bundle`, `Fuel Hose`, `Fat Hose`, `Broken Fuel Hose`.
  - Hậu cảnh (`20..28`): `Mush Walls`, `Silly Cyli`.
- **Edge-Aware Effects**:
  - `solid_rim`: `DaddyCorruption` (`30..75`), `Meat Blobs` / `Brain Growers` (`35..80`), `DarkSlime` (`55..100`), `Melt` (`45..90`), `Horror Growers` (`40..85`).
  - `ceiling`: `Hang Roots` + `Sprawlroots` (`50..95`, `reach: 3`).
  - Hố đáy: `Super BlackGoo` (`70..100`).

---

## 3. Luật Thiết Kế Map Arena Chuẩn Rain World (Từ 35 Arena Gốc)

Phân tích toàn bộ `35` map Arena trong `Rain World\RainWorld_Data\StreamingAssets\levels\` cho ra **6 chỉ số vàng đặc thù cho Arena**:

1. **Khung kích thước Diorama đầy màn hình**: Trung bình **`66.4 × 39.7` tiles** (chuẩn đẹp là **`68×40`** hoặc **`70×40`**, phủ kín 1 camera `1400×800` px với lề khung L1/L2/L3 dày 3–6 ô ở 4 cạnh, không để viền mỏng 1–2 ô).
2. **Không gian mở cơ động (`~34%` Solid L1)**: Arena thoáng hơn phòng Story (`30–38%` solid L1) để giao tranh, ném giáo, né đòn mượt mà; **100% map Arena gốc đều có Slopes** và **77% có Platforms**.
3. **Hậu cảnh L2 + L3 chiếm gần một nửa kiến trúc (`57.8% L1 : 22.8% L2 : 19.4% L3`)**:
   - Đừng bao giờ để các bục nhảy lơ lửng giữa nền trắng trống! Phía sau vùng chiến đấu **bắt buộc** có khung vòm, trụ đỡ, giàn ống L2 và tháp/tàn tích L3 ẩn hiện trong sương mù cùng khoảng `15–25%` Sky hở ở 1/3 trên để khung hình "thở".
4. **Điểm nhấn Trung tâm (Focal Centerpiece)**: Mỗi Arena cần **1 kiến trúc biểu tượng** mà người chơi nhớ ngay tên map (ví dụ: trụ đổ gãy cắt đôi giữa sàn, bánh xe nước khổng lồ ở L2, tượng đá cổ sau mái vòm, khoang máy vỡ treo dây xích).
5. **Bố cục 3 Tầng Giao tranh + Vòng lặp Thoát hiểm (No Dead-End Traps)**:
   - **Tầng dưới (Bottom 1/3)**: Nền vững + hố nguy hiểm/nước cạn + 1–2 đường hầm shortcut nối chéo sang cánh đối diện (không tạo hẻm cụt 1 lối ra!).
   - **Tầng giữa (Mid 1/3)**: Hành lang giao tranh chính thoáng tầm nhìn, có bục bậc thang + cột leo dọc/ngang cho combat đa chiều.
   - **Tầng trên (Top 1/3)**: Bệ ngắm/cột xà ngang rủi ro cao (dễ rơi nhưng dễ phục kích/nhặt giáo), khung trần vòm hở khe đón tia nắng xiên xuống trung tâm.
6. **Chiaroscuro `25.5%` Nắng : `74.5%` Bóng**: Dùng `sun_shaft` xiên rọi đúng vào điểm nhấn trung tâm & sàn chiến đấu chính; để 4 góc viền chìm trong bóng đổ tự nhiên để mắt người chơi tự khóa vào trung tâm đấu trường.

---

## 4. Thiết Kế Toàn Region Có Bản Sắc & Nhịp Điệu (Macro World-Building)

Khi mở rộng từ 1 phòng đơn lẻ sang **cả một Region (`12–40+` phòng)**, "gu thẩm mỹ" nằm ở **tính nhất quán liên phòng và cung bậc cảm xúc của hành trình**:

### 4.1. Cung bậc Màu sắc & Chuyển tiếp Subregion (`Palette Arc`)
Đừng dùng 1 bảng màu giống hệt nhau cho mọi phòng, và cũng đừng nhảy màu loạn xạ không lý do. Thiết kế mỗi Region theo **3–4 phân khu (Subregions)** có cầu nối `FadePalette`:

| Chặng hành trình | Tỷ lệ phòng | Chiến lược Palette & Ánh sáng | Vai trò cảm xúc |
| :--- | :---: | :--- | :--- |
| **1. Ngưỡng cửa / Ngoại vi (Entry & Vista)** | `20%` | Palette chủ đạo A (sáng hơn, `Sky 20–35%`, `Sunlit 25–30%`) | Thiết lập ngay ấn tượng đầu & silhouette biểu tượng của Region (nhìn thấy Landmark từ xa!). |
| **2. Trục lõi / Mạng lưới chính (Core Traversal)** | `40%` | Palette A + `FadePalette B` (`0.15–0.45`) khi đi sâu vào trong | Nhịp xen kẽ *phòng mở rộng 2 màn hình → hành lang nén chật 1 màn hình → trục leo dọc* (**Compression & Release**). |
| **3. Vùng sâu / Nguy hiểm (Underbelly / Climax)** | `25%` | Palette B tối/tương phản mạnh (`Sunlit 5–15%`, nhiều `Grime`, `Fog`, nước/bão/Rot) | Đẩy cao kịch tính, đổi vật liệu L1/L2 (vd từ `RainStone` → `Dense Pipes`/`Trash`), tăng mật độ kẻ địch & lineage. |
| **4. Ốc đảo & Điểm mốc (Shelters & Landmarks)** | `15%` | Shelter ấm/an toàn (sảnh đệm nhỏ trước cửa shelter); Landmark có ánh sáng tập trung đặc biệt | Cho người chơi thở, ghi nhớ phương hướng không cần mở map. |

### 4.2. Luật Nhất Quán Liên Phòng (Cross-Room Visual Continuity)
- **Khớp ngôn ngữ ở các phòng nối trực tiếp**: Nếu lối ra bên phải phòng `XX_A01` ở độ cao `y = 22` bằng vật liệu `RainStone` + nước ở `waterLevel = 8`, thì lối vào bên trái phòng `XX_A02` nên nối cùng mạch vật liệu, độ cao tương đương và mực nước khớp nhau (hoặc có lý do kiến trúc rõ ràng như ống xả/thác nước).
- **Nhịp độ Shelter & Đường vòng (Macro Pacing)**:
  - Khoảng cách từ mọi phòng đến Shelter gần nhất: **`median 2–3` bước (`max 4–5`)**; khoảng cách giữa 2 Shelter: **`6–8` bước**.
  - Bậc kết nối trung bình (`avgDegree`): **`2.2–2.5`** với **`0.17–0.25` vòng lặp/phòng** (tạo lựa chọn lách predator nhưng vẫn có **2–3 Hub lớn bậc 4–5** làm ngã tư định hướng).
- **Cách ly sinh thái theo Subregion**: Dùng `properties.txt` (`Room_Attr` / `NamedAttr` nếu dùng CRS) để giữ sinh vật vùng trời ở tầng trên, sinh vật nước ở vùng trũng, và gắn `Avoid`/`Forbidden` ở phòng ngắm cảnh hoặc lối vào Shelter.
- **Kiểm tra đồng bộ cả Region bằng `rained_room_preview`**:
  - Tạo 1 file `_settings_template` cho từng Subregion trước khi dựng phòng.
  - Sau khi render Drizzle một cụm 3–5 phòng liền kề, chạy `rained_room_preview` với đúng `Palette` & `FadePalette` của từng phòng rồi soi nhanh để bảo đảm **ánh sáng, độ dày L2/L3, và chuyển sắc giữa các phòng ăn khớp như một thế giới thống nhất**.

---

## 5. Quy Trình Bắt Buộc 3 Pass (Không Bao Giờ Dừng Ở Pass 1!)

Mỗi khi AI tạo **một Arena** hoặc **một phòng chủ chốt trong Region**, bắt buộc chạy đủ **3 Pass**:

1. **Pass 1 — Macro Silhouette, Depth & Chiaroscuro**:
   - Dựng khung địa hình bất đối xứng (`organic_terrain`, `carve_arch`, `build_pillar`, `erode_edges`) + đặt lối đi/shortcut/poles đảm bảo di chuyển mượt.
   - Dựng hậu cảnh 3 lớp (`backdrop_framing`) với **3 Material khác nhau** cho L1, L2, L3.
   - Dựng `rained_room_edit_lightmap` (`fill(shadow)` + `sun_shaft` + `overhang_shadow` + `dapple` + `blur`) để đạt **`20–30%` sunlit** (ngoài trời/arena) hoặc **`5–15%`** (hang/nội thất).
2. **Pass 2 — Heavy Environmental Dressing (Kitbashing)**:
   - Chọn **1 Biome Kit** ở §2 và rải đầy đủ:
     - **≥ 15–40 structural Tiles** (cột, lưới, ống nền, quạt, bậc đá, vòm, biển báo) phủ cả L1 & L2.
     - **≥ 20–50 Props trải đều 3 dải độ sâu** (`0..9` tiền cảnh, `10..19` trung cảnh, `20..29` hậu cảnh) gồm cả **`add_hanging_rope`** (dây điện/xích/ống võng) và decal/tàn tích.
     - **3–6 Edge-Aware Effects** qua `auto_dress_edges` bám đúng mặt trên sàn, mặt dưới trần, vạch nước và rìa bào mòn — **kèm `patchMaterial`** phá vỡ sự đơn điệu.
3. **Pass 3 — Render → Preview → Tự Soi Ảnh & Tinh Chỉnh**:
   - Chạy `rained_room_lint` (`0` lỗi) → `rained_room_render` (Drizzle) → **`rained_room_preview`** với đúng `palette` của biome.
   - Đọc trực tiếp **chỉ số `tasteMetrics`** (`Sky%`, `L1:L2:L3`, `Sunlit%`, `C0:C1:C2`, `Vertical Thirds`) **VÀ mở ảnh preview bằng `read_file`** để tự chấm bằng mắt thật:
     - *Có còn cảm giác khối hộp hay góc 90° thô không?*
     - *Hậu cảnh L2/L3 có tạo được không gian rộng lớn phía sau không?*
     - *Tia sáng & bóng đổ có dẫn mắt vào điểm nhấn trung tâm không?*
     - *Đường đi/bục nhảy/cột leo của nhân vật 40px có nổi bật rõ ràng không bị rối mắt không?*
   - Sửa đúng các lỗi mắt thấy (thêm/bớt prop, chỉnh góc nắng lightmap, mở thêm khe trời hoặc tăng độ dày L2/L3), rồi render & preview lại lần cuối!
