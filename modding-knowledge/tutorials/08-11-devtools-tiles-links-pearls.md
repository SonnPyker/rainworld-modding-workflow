# Rain World Modding Tutorials (08–11): DevTools Room Settings, Custom Tiles, Conditional Links & Custom Pearls (Watcher Update v1.10+)

> **Nguồn tài liệu**: Trích xuất & xác minh trực tiếp từ phụ đề tiếng Anh + keyframes thực tế của 4 video nâng cao (`08`–`11`) trong series **Rain World Modding Tutorials (Working Watcher Update)** của **LudoCrypt** (YouTube Playlist: `PLOpeR3bQUKEJIGBJ3TATHBLmNvZwyYioT`), đồng thời đối chiếu chéo với cấu trúc file cài đặt thực tế của **Rain World Watcher Update (`v1.10+`)** và **Rained `v2.5.1`**.
>
> **Phạm vi tài liệu**: Làm chủ tùy biến phòng bằng **DevTools** (`08`), thiết kế & đăng ký **Custom Tiles** 3D bằng kênh màu RGB + `Init.txt` (`09`), tạo kết nối phòng theo chiến dịch/timeline với **`CONDITIONAL LINKS`** (`10`), và tạo **Custom DataPearls** hoàn chỉnh có hội thoại Looks to the Moon cùng quy trình mã hóa/giải mã text (`11`).

---

## Mục lục & Tổng quan 4 Video

| # | Video & YouTube ID | Nội dung cốt lõi | File / Thư mục trọng tâm |
|---|---|---|---|
| **08** | How to change a rooms' settings with devtools (`49ImiszhCe0`) | Bật `Dev Tools` + `Legible Devtools`, toàn bộ thanh trượt `Room Settings`, sóng nước, `Clouds`, `Grime`, `Wet terrain`, `PALETTE` & `Fade Palette`, `EFFECTS`, `Save` & `Reload` | `world/<xx>-rooms/<room>_settings.txt`, `palettes/combinedPalettes/` |
| **09** | How to Make Custom Tiles (`maOTf24PEKs`) | Lưới `20×20`, 3 layers / 30 sub-layers, Player Depth `5` (lát thứ 6), đổ bóng RGB, `Effect Color A/B` + gradient map, công thức kích thước PNG, `Init.txt` Lingo syntax, `#specs`, `#repeatL`, `#bfTiles`, `#rnd` | `<EditorData>/Graphics/<TileName>.png`, `<EditorData>/Graphics/Init.txt` |
| **10** | Slugcat Specific Connections (Conditional Links) (`mQfZwHSxNTA`) | Thay thế `DISCONNECTED` theo chỉ số 1-based, thay thế kết nối phòng có sẵn, `EXCLUSIVEROOM`, `HIDEROOM`, đa Slugcat/Timeline phân tách bằng dấu phẩy, và `REPLACEROOM` *(CRS ở Downpour 1.9; tích hợp sẵn vanilla từ Watcher `v1.10+`/`v1.11.8`)* | `world/<xx>/world_<xx>.txt`, `modify/world/<reg>/world_<reg>.txt` |
| **11** | Custom Pearls (`KIrGCvMorI4`) | Cài `Custom Regions Support`, khai báo `modify/CustomPearls.txt`, viết hội thoại trong `text/text_eng/`, `<LINE>`, `<PLAYERNAME>`, pause ticks, tránh mã hóa với `0-1`, đặt `DataPearl` qua DevTools, giải mã qua `StreamingAssetsDecrypt` | `modify/CustomPearls.txt`, `text/text_eng/<Conv>.txt`, `RainWorld_Data/StreamingAssetsDecrypt/` |

---

## Bảng tham chiếu nhanh (Quick Reference)

### 1. Phím tắt DevTools cốt lõi (Video 08 & 11)

| Phím | Chức năng |
|---|---|
| `O` | Bật/tắt chế độ DevTools (`<ROOM> : Dev tools active` hiện trên đỉnh màn hình); kích hoạt phím tắt debug (di chuyển Slugcat, tua/chậm thời gian, v.v.) |
| `H` | Mở/đóng bảng giao diện **DevTools UI** (`Room Settings`, `Objects`, `Sound`, `Map`, `Triggers`, `Dialog`, `Background`) |
| `R` | **Reload** game về điểm lưu gần nhất (cần bấm sau khi `Save` để áp dụng các effect như `HeatWave`, `SandStorm`, hoặc để spawn `DataPearl` mới đặt) |

### 2. Tóm tắt công thức Custom Tile PNG (Video 09)

```text
Width  = ((w + bfTiles * 2) * 20) * rnd        (nhân thêm × 2 nếu dùng Effect Color gradient map ở nửa phải)
Height = (h + bfTiles * 2) * 20 * layers + h * 16 + 1
```
- `layers` = số phần tử trong `#repeatL` (tổng các phần tử trong `#repeatL` phải bằng **`10`** cho 1 main layer, hoặc **`20`** cho 2 main layers có `#specs2`).
- `+ h * 16`: vùng ô xem trước đen-trắng ở đáy ảnh (`16 px / cell`, không cộng `bfTiles`).
- `+ 1`: **1 pixel đệm dọc bắt buộc** ở hàng trên cùng (`y = 0`).

### 3. Bảng ID Slugcat / Timeline nội bộ (Video 10 + Watcher)

| Tên hiển thị trong game | ID nội bộ (`CONDITIONAL LINKS` / `_settings-<id>.txt`) | Phiên bản |
|---|---|---|
| Survivor | `White` | Vanilla |
| Monk | `Yellow` | Vanilla |
| Hunter | `Red` | Vanilla |
| Gourmand | `Gourmand` | Downpour (MSC) |
| Artificer | `Artificer` | Downpour (MSC) |
| Rivulet | `Rivulet` | Downpour (MSC) |
| Spearmaster | `Spear` *(lưu ý: KHÔNG phải `Spearmaster`)* | Downpour (MSC) |
| Saint | `Saint` | Downpour (MSC) |
| Inv / Enot / Sofanthiel | `Inv` | Downpour (MSC) |
| The Watcher | `Watcher` | **Watcher Update (v1.10+)** |

---

## Phần 1 — Video 08: Tùy chỉnh Room Settings bằng DevTools (`49ImiszhCe0`)

> **Tài liệu tham khảo tác giả dẫn trong mô tả**: Devtools Wiki — `https://rainworldmodding.miraheze.org/wiki/Dev_Tools`

### 1.1. Kích hoạt DevTools & Bộ mod khuyến nghị

1. Vào game → mở menu **Remix**.
2. Tìm và bật **Dev Tools** (mod tích hợp sẵn trong game).
   - *Lưu ý*: Nếu **chỉ** bật `Dev Tools`, bạn không cần khởi động lại game.
3. **Khuyên dùng mạnh**: Cài thêm mod **`Legible Devtools`** (`ID: niko.legibledevtools`, tác giả Niko, có trên Steam Workshop) và bật trong Remix → bấm **APPLY MODS** → khởi động lại game.
   - Mod này đổi giao diện DevTools vốn rất mờ/khó đọc sang tông xanh-teal sắc nét, giúp đọc rõ mọi tên thanh trượt và giá trị số.
4. Một số mod hỗ trợ phổ biến khác thường dùng song song khi làm region (hiển thị trong Remix list của tác giả):
   - `Custom Regions Support`, `RegionKit`, `POM`, `Warp Menu`, `Dev Console`, `Mouse Drag`, `BeastMaster`, `Room Screenshot`, `Merge Fix`, `Guardian`, `Fisobs`.

### 1.2. Cấu trúc giao diện DevTools (`O` → `H`)

Vào bất kỳ chiến dịch nào (VD: Monk), di chuyển tới room bạn muốn chỉnh sửa, nhấn **`O`** rồi nhấn **`H`** để mở DevTools UI:

- **Thanh `PAGES` (góc trên-trái)**: gồm 7 trang chức năng:
  1. `Room Settings` *(trọng tâm Video 08)*
  2. `Objects` *(đặt `DataPearl`, sinh vật, vật phẩm — xem thêm Video 11)*
  3. `Sound`
  4. `Map`
  5. `Triggers`
  6. `Dialog`
  7. `Background`
- **Các nút thao tác file (góc trên-phải)**:
  - `Save`: Lưu thiết lập xuống file `*_settings.txt` tương ứng (đường dẫn hiển thị rõ ở góc dưới-phải màn hình, VD: `\streamingassets\mods\yourmodname\world\xx-rooms\xx_abc_settings.txt`).
  - `Create Specific` / `Default`: Tạo file settings riêng cho Slugcat/Timeline hiện tại (VD: `cc_c12_settings-watcher.txt`) hoặc chuyển về chỉnh bản `Default`.
  - `Create Modify`: Khi sửa room vanilla, tạo bản vá trong thư mục `modify/` thay vì ghi đè trực tiếp vào `mergedmods`.
  - `Inherit from Template:` (`NONE` hoặc chọn template của region, VD: `SL - Fog`, `SL - Sewer`) & `Save as Template:` — kế thừa hoặc xuất bộ thông số dùng chung cho nhiều phòng trong cùng khu vực.
- **Ký hiệu kế thừa (Inheritance badges)**:
  - `<A>`: Giá trị mặc định hệ thống (**Archetype / Default**).
  - `<T>`: Giá trị kế thừa từ **Template** đang chọn.
  - Nút **`Inhrt`** cạnh mỗi thanh trượt: Nhấn vào để hoàn tác thanh trượt đó về trạng thái kế thừa (xóa ghi đè cục bộ của riêng phòng này).

### 1.3. Chi tiết toàn bộ thông số cột `Room Settings`

| Nhãn trên DevTools UI | Khóa lưu trong `*_settings.txt` | Giá trị mặc định | Tác dụng & Chi tiết thực tế |
|---|---|---|---|
| `G.O:` | `DangerType:` | `<A> Rain` | **Loại hiểm họa cuối cycle (Game Over)**:<br>• Vanilla: `Rain` (mưa chết), `Flood` (ngập nước), `FloodAndRain` (vừa ngập vừa mưa), `Thunder` (tăng sấm sét — dùng cho phòng kiểu Underhang có `ElectricDeath`), `None` (không xảy ra gì).<br>• Downpour: `Blizzard`, `AerieBlizzard` (bão tuyết).<br>• **Watcher (v1.10+)**: `Sandstorm` (bão cát). |
| `Rain Intensity:` | `RainIntensity:` | `<A> 100%` | Cường độ mưa đổ xuống vào cuối cycle. |
| `Rumble Intensity:` | `RumbleIntensity:` | `<A> 100%` | Cường độ rung màn hình và tiếng ầm ầm cuối cycle. |
| `Ceiling Drips:` | `CeilingDrips:` | `<A> 50%` | Mật độ giọt nước nhỏ từ trần phòng lúc **đầu cycle**. Khi thời gian cycle trôi qua (có thể kiểm chứng bằng tua nhanh thời gian), giọt nhỏ và tiếng tí tách sẽ tự thưa dần rồi ngừng hẳn. |
| `Wave Speed:` | `WaveSpeed:` | `<A> 16kPX/f` | *(Chỉ cho phòng có nước)* Tốc độ trôi của sóng mặt nước. Hỗ trợ số dương (trôi 1 chiều), `0kPX/f` (đứng yên), và số âm (trôi ngược chiều). |
| `Wave Length:` | `WaveLength:` | `<A> 400px` | *(Chỉ cho phòng có nước)* Bước sóng — giá trị càng cao thì đỉnh sóng hình bán nguyệt càng rộng/dài. |
| `Wave Amplitude:` | `WaveAmplitude:` | `<A> 1px` | *(Chỉ cho phòng có nước)* Biên độ chiều cao sóng. Để rất thấp thì mặt nước gần như phẳng, chỉ còn gợn khi sinh vật bơi/quẫy. |
| `Rollback Lgth:` | `SecondWaveLength:` | `<A> 33%` | *(Chỉ cho phòng có nước)* Bước sóng của **lớp sóng phụ thứ 2** chồng lên lớp sóng chính. |
| `Rollback amp:` | `SecondWaveAmplitude:` | `<A> 0%` | *(Chỉ cho phòng có nước)* Biên độ của lớp sóng phụ thứ 2. Khi nâng lên `100%`, các đỉnh sóng tạo chuyển động giao thoa đặc trưng (tiến lên, dừng nhẹ rồi bật dội ngược lại như sóng dội vào nhau). |
| `Clouds:` | `Clouds:` | `<A> 0%` | Phủ lớp **mây động (moving cloud lightmap)** đè lên các vùng có ánh sáng của lightmap phòng: `0%` = tắt; thấp = bóng mây nhỏ rải rác; cao = mây dày; `100%` = che tối toàn bộ ánh sáng. Rất hữu ích để làm phòng ngoài trời sống động hơn. |
| `Grime:` | `Grime:` | `<A> 50%` | Hiệu ứng **loang ánh dầu / cầu vồng (iridescent rainbow sheen)** trên bề mặt địa hình. Nên giữ mức tinh tế tùy thuộc palette; để quá cao dễ gây rối mắt. |
| `Rndm Itm Density:` | `RandomItemDensity:` | `<A> 50%` | Mật độ các mảnh đá (`Rock`) / vật phẩm rải rác ngẫu nhiên trên sàn phòng. |
| `Rndm Itm Spear %:` | `RandomItemSpearChance:` | `<A> 20%` | Tỷ lệ `%` trong số vật phẩm ngẫu nhiên ở trên sẽ được chuyển thành giáo (`Spear`). |
| `Water Light:` | `WaterReflectionAlpha:` | `<A> 100%` | Cường độ hiệu ứng **ánh sáng khúc xạ mặt nước (caustics)** phản chiếu lên tường/nền trong phòng có nước. |
| `No room specific script active` | `RoomSpecificScriptActive:` | `OFF` | Bật/tắt room-specific C# script gắn với phòng (khi bật sẽ lưu `RoomSpecificScriptActive: ON`). |
| `Wet terrain ON` | `WetTerrain:` | `ON` | **Đính chính kỹ thuật từ tác giả (sửa thông tin sai trên Wiki cũ)**: Thông số này **chỉ được gửi vào level rendering shader** (không ảnh hưởng vật lý gameplay) để tạo hiệu ứng **biến dạng/dịch chuyển bề mặt rất tinh tế (shader displacement)** lên địa hình nằm **bên dưới mực nước nội bộ của shader**. Ở phòng không có nước, mực nước nội bộ này thường nằm cao trên màn hình nên vẫn thấy nhẹ nếu nhìn sát; tắt đi thì hiệu ứng biến dạng biến mất hoàn toàn. |

### 1.4. Bảng `PALETTE`, `Fade Palette` & `Fade Palette Combiner`

1. **`PALETTE` (góc dưới-trái)**:
   - **`Palette :`** (`Palette:`): Chọn chỉ số bảng màu chính của phòng (mặc định `0` = Outskirts; VD: `5` = Industrial Complex; có thể bấm mũi tên `◄ ►` để duyệt toàn bộ palette có sẵn).
   - **`Fade Palette:`** (`FadePalette:`): Bảng màu phụ tùy chọn để pha trộn mượt với bảng màu chính.
     - Kèm các thanh trượt theo từng camera screen: **`Screen 0:`**, `Screen 1:`, ... (`0%` = hoàn toàn dùng Palette chính; `50%` = pha 50/50; `100%` = hoàn toàn dùng Fade Palette).
     - Một số palette vanilla (VD: `8`, `12` — palette tối/nội thất thường dùng ở Chimney Canopy hoặc khu trong nhà) được thiết kế chuyên để làm Fade Palette (VD: `Palette: 5` + `FadePalette: 12` ở `40%`).
   - **`Effect Color A:`** (`EffectColorA:`) & **`Effect Color B:`** (`EffectColorB:`): Chọn màu hiệu ứng (mặc định 22 màu vanilla `0`–`21`, độc lập với palette chính):
     - Quy ước: **Color A** thường dùng cho biển hiệu (signs/glyphs), **Color B** thường dùng cho thực vật (plants), nhưng về kỹ thuật cả hai kênh đều hoạt động giống hệt nhau.
2. **Multi-Fade Palette của `RegionKit`** (khung `Fade Palette: None` → nút `Add New`):
   - Chỉ xuất hiện nếu có cài mod **RegionKit**. Cho phép xếp chồng thêm fade palette thứ 3, 4, 5... không giới hạn.
3. **`Fade Palette Combiner`**:
   - Cho phép gộp (`bake`) tổ hợp `Palette` + `Fade Palette` hiện tại thành **một file ảnh palette đơn lẻ mới**.
   - Chọn số thứ tự ở `New palette number:` (VD: `29` — nên chọn số chưa bị chiếm) → nhấn **`Save fade as new palette`** → ảnh xuất ra thư mục `StreamingAssets/palettes/combinedPalettes/`.

### 1.5. Bảng `EFFECTS`, Quy trình Lưu & Nạp lại (Save & Reload)

- Khung **`EFFECTS: <Category>`** (góc dưới-phải) dùng `Previous Page` / `Next Page` để chuyển nhóm hiệu ứng:
  - **Gameplay**: `ZeroG`, `BrokenZeroG` (không trọng lực bật/tắt theo nhịp), `SSSwarmers`, `SSMusic`, `ElectricDeath`, `BorderPushBack`, `DayNight`, `RoomWrap`, `DustWave`, v.v.
  - **Visual / Color**: `Contrast`, `Brightness`, `Darkness`, `Hue`, `Fog`, v.v.
  - **Rain / Water / Weather / Decorations / Insects**: `GreenSparks`, `Lightning`, `HeatWave`, `SandStorm` / sand gusts, `Flies`, v.v.
- **Lưu ý quan trọng về `Fog`**:
  - Thanh trượt cường độ của `Fog` thực chất kiểm soát **độ sâu áp dụng (depth)**: giá trị thấp = sương chỉ xuất hiện trong các hốc/lớp nền sâu; giá trị trung bình = phủ tới lớp depth thứ 2; `100%` = phủ kín toàn màn hình.
  - **Cảnh báo xung đột**: `Fog` làm hỏng (break) nhiều hiệu ứng hiển thị khác do giới hạn shader — thường chỉ có thể dùng `Fog` hoặc hiệu ứng kia, không dùng đồng thời.
- **Quy trình áp dụng hiệu ứng không cập nhật tức thì**:
  1. Một số hiệu ứng (như `Contrast`, `Hue`, `ZeroG`) thấy ngay khi chỉnh thanh trượt.
  2. Một số hiệu ứng (như `Fog`) có thể kích hoạt bằng cách đi ra/teleport vào lại phòng.
  3. Các hiệu ứng như **`HeatWave`**, **`SandStorm`** (sand gusts) **KHÔNG** hiện ngay khi thêm: bắt buộc bấm **`Save`** trên thanh trên cùng → sau đó bấm phím **`R`** để reload game về lần save gần nhất → quay lại phòng để kiểm chứng.

### 1.6. Cấu trúc file `*_settings.txt` & Lưu ý Watcher Update (v1.10+)

Ví dụ định dạng thực tế của một file `*_settings.txt` (xác minh từ `mods/watcher/world/cc-rooms/cc_sump03w_settings.txt` & `cc_a06w_settings.txt`):

```text
Clouds: 0.4456522
BkgDroneVolume: 0.2869565
Palette: 6
EffectColorA: 10
EffectColorB: 3
Effects: Fog-0.4456522-268-125, DirtyWater-1-271-69, Sentient Rot Infection-0.25-0-0, 
PlacedObjects: CustomDecal><428.8882><525.3555><20~49~64~39~46~-8~-541~-286~0~1~0~ScavMark Ghost~1~0~1~0~1~0.3586957~1~0.4021739, 
FadePalette: 15, 0.5652174
RoomSpecificScriptActive: ON
```

**Điểm mới của Watcher Update (`v1.10+`)**:
- Bổ sung `DangerType: Sandstorm` cho các vùng bão cát và nhiều Effects mới của Watcher như `Sentient Rot Infection`, `DirtyWater`, v.v.
- File settings riêng theo chiến dịch Watcher dùng hậu tố **`-watcher`**: `<room>_settings-watcher.txt` (VD: `cc_c12_settings-watcher.txt`), tạo nhanh bằng nút **`Create Specific`** trong DevTools khi đang ở campaign Watcher.

### 1.7. Troubleshooting (Video 08)

| Vấn đề | Nguyên nhân | Cách xử lý |
|---|---|---|
| Giao diện DevTools mờ, khó đọc chữ | Chưa cài mod làm rõ UI | Cài và bật **`Legible Devtools`** (`niko.legibledevtools`) trên Steam Workshop rồi restart game |
| Thêm `HeatWave` / `SandStorm` lên 100% nhưng không thấy gì | Hiệu ứng chỉ khởi tạo lúc load phòng/save | Nhấn nút **`Save`** → bấm phím **`R`** để reload → quay lại phòng |
| Thêm `Fog` làm biến mất/hỏng hiệu ứng khác | Giới hạn shader của `Fog` xung đột với effect khác | Giữ một trong hai hiệu ứng, hoặc thử thay bằng RegionKit effect tương đương |
| Sửa phòng vanilla bằng `Save` nhưng không thấy lưu vào mod | Bấm `Save` trực tiếp ghi ra `mergedmods` | Dùng nút **`Create Modify`** hoặc kiểm tra đường dẫn ở góc dưới-phải màn hình trước khi bấm `Save` |
| Thanh trượt nước (`Wave Speed`, `Rollback amp`, `Water Light`) không tác dụng | Phòng hiện tại không có mực nước trong file level | Bật water level trong Rained/Level Editor trước rồi render lại room |

---

## Phần 2 — Video 09: Tạo Custom Tiles cho Level Editor (`maOTf24PEKs`)

> **Tài liệu tham khảo tác giả dẫn trong mô tả**: Tiles Wiki — `https://rainworldmodding.miraheze.org/wiki/Creating_Custom_Tiles_and_Props`

### 2.1. Kiến thức nền: Grid `20×20`, 30 Sub-layers & Player Depth `5`

1. **Cell & Grid**:
   - Mọi level trong Rain World đều bám theo lưới ô vuông (**cells**).
   - Mỗi ô cell đại diện cho một loại địa hình (**geometry**): tường đặc, 4 hướng dốc, sàn 1 chiều, kính, hoặc không khí.
   - Kích thước đồ họa chuẩn của **1 cell = `20 × 20` pixels**.
2. **3 Main Layers & 30 Sub-layers**:
   - **Layer 1 (Foreground)**: Lớp gameplay chính (nơi người chơi di chuyển và va chạm).
   - **Layer 2 (Middle)**: Lớp nền giữa tạo chiều sâu (và là bề mặt tường mà các sinh vật leo tường như Lizard có thể bám vào).
   - **Layer 3 (Back)**: Lớp hậu cảnh sâu nhất để trang trí.
   - Mỗi Main Layer gồm chính xác **10 sub-layers** → tổng cộng **30 sub-layers** toàn phòng. Khi render phòng với góc nghiêng camera (camera angle/quads), 10 sub-layers xếp chồng tạo cảm giác khối 3D có chiều sâu.
   - Do đó, thiết kế một Custom Tile thực chất là vẽ **mô hình 3D cắt lát (voxel slices)** từ trước ra sau (lát trên cùng = gần camera nhất / depth `0`, lát dưới cùng = xa camera nhất / depth `9`).
3. **Player Depth = `5` (Lát ảnh thứ 6 từ trên xuống!)**:
   - Slugcat được render tại **depth `5`** (chính giữa 10 sub-layers của Layer 1): có 5 sub-layers ở phía trước (`0, 1, 2, 3, 4`) và phần còn lại ở phía sau (`5, 6, 7, 8, 9`).
   - **Đừng đếm nhầm 0-indexed**:
     - Lát 1 = depth `0` (trước nhất)
     - Lát 2 = depth `1`
     - Lát 3 = depth `2`
     - Lát 4 = depth `3`
     - Lát 5 = depth `4`
     - **Lát 6 = depth `5` (Mặt phẳng người chơi đứng/chạm!)**
   - Mọi phần hình khối bạn muốn khớp chính xác với hitbox va chạm (`#specs`) phải đạt đúng hình dạng ở **lát thứ 6 (depth 5)**; các lát `0–4` phía trước có thể bo nhỏ dần để tạo hiệu ứng vát cong 3D (như khối cầu `Tank Segment Ball` hoặc bệ tròn `Turbine Platform`).

### 2.2. Quy tắc Kênh Màu RGB & Đổ Bóng (Color-Channel Layering)

Vì Rain World tô màu toàn bộ level thông qua **Palette** trong game, file PNG của tile chỉ dùng các màu tinh khiết (tuyệt đối **tắt Anti-Aliasing** trong Paint.NET / Aseprite / Photoshop!):

| Màu pixel | Mã Hex | RGB | Vai trò trong Drizzle / Level Renderer |
|---|---|---|---|
| **Trắng (White)** | `#FFFFFF` | `(255, 255, 255)` | **Trong suốt (Transparent)** — nền rỗng |
| **Xanh dương (Blue)** | `#0000FF` | `(0, 0, 255)` | **Highlight (Đón sáng)** — quy ước nguồn sáng giả chiếu từ **trên-trái (top-left)**, tô cho các mép/góc hướng lên trên và sang trái |
| **Xanh lá (Green)** | `#00FF00` | `(0, 255, 0)` | **Neutral / Base (Màu giữa)** — bề mặt chính ở giữa |
| **Đỏ (Red)** | `#FF0000` | `(255, 0, 0)` | **Shadow (Đổ bóng)** — tô cho các mép/góc hướng **dưới-phải (bottom-right)** |
| **Hồng tím (Magenta)** | `#FF00FF` | `(255, 0, 255)` | **Effect Color A** — phải đi kèm `#tags:["effectColorA"]` (thường dùng cho biển hiệu / signs) |
| **Xanh lơ (Cyan)** | `#00FFFF` | `(0, 255, 255)` | **Effect Color B** — phải đi kèm `#tags:["effectColorB"]` (thường dùng cho thực vật / plants) |

> **Đính chính quan trọng về lỗi chữ trên Video 09 (phút `23:18`)**:
> Tại `23:18`, chữ overlay trên màn hình bị gõ nhầm là `#tags:["effectColorB"]` ngay khi tác giả đang giải thích ví dụ **Magenta (`#FF00FF`) cho Effect Color A**. Mapping chính xác của Drizzle / Rained là:
> - **Magenta (`#FF00FF`)** ↔ **`#tags:["effectColorA"]`**
> - **Cyan (`#00FFFF`)** ↔ **`#tags:["effectColorB"]`**

#### Cách tạo bản đồ cường độ Effect Color (Gradient Strength Map)
1. **Nhân đôi chiều rộng ảnh PNG** sang bên phải (nửa trái = hình vẽ tile bình thường với pixel Magenta hoặc Cyan; nửa phải = bản đồ độ đậm grayscale).
2. Ở nửa bên phải, vẽ gradient **đen-trắng**:
   - **Càng đen (`#000000`)** → màu hiệu ứng hiển thị càng đậm/mạnh nhất.
   - **Càng trắng (`#FFFFFF`)** → màu hiệu ứng càng yếu/mờ dần về màu nền.
3. **Mẹo Pro — Vẽ dư viền (Padding)**: Đừng cắt gradient ôm khít 100% đường viền pixel Magenta/Cyan — hãy để gradient tràn dư ra xung quanh một chút. Vì renderer xử lý gradient trên một ảnh phụ riêng rồi mới ghép lên pixel Magenta/Cyan ở bước cuối, phần padding không làm lem ra vùng thường; ngược lại, khi bạn dùng các hiệu ứng làm chảy pixel như **`Melt`** trong editor, phần gradient dư phía trên sẽ kéo chảy màu hiệu ứng mượt mà xuống phần thân biển hiệu!

### 2.3. Công thức Tính Kích thước Ảnh PNG & Nén `#repeatL`

Giả sử kích thước logic của tile là `w` ô rộng × `h` ô cao (`#sz:point(w,h)`):

#### Trường hợp cơ bản (`#bfTiles:0`, `#rnd:1`, không có gradient Effect Color, 10 lát riêng biệt)
```text
Width  = w * 20
Height = h * 20 * 10 + h * 16 + 1
```
- **Ví dụ (`w = 4, h = 2`)**:
  - `Width = 4 * 20 = 80 px`
  - `Height = (2 * 20 * 10) + (2 * 16) + 1 = 400 + 32 + 1 = 433 px`
  - Cấu trúc từ trên xuống dưới của file PNG `80 × 433`:
    1. Hàng `y = 0` (`1 px`): **Vertical offset bắt buộc** (để trắng hoặc 1 pixel đánh dấu ở góc — thiếu dòng 1px này tile sẽ lỗi).
    2. Hàng `y = 1 .. 400` (`400 px`): 10 lát độ sâu xếp dọc (mỗi lát cao `40 px`, lát trên cùng là depth `0`, dưới cùng là depth `9`).
    3. Hàng `y = 401 .. 432` (`32 px`): **Tile Preview** đen-trắng (rộng `4 * 16 = 64 px`, cao `2 * 16 = 32 px`) dùng làm icon xem trước khi di chuột đặt tile trong Level Editor.

#### Trường hợp đầy đủ (`#bfTiles`, `#rnd`, nén `#repeatL`)
Nếu nhiều lát độ sâu liên tiếp có đồ họa giống hệt nhau, hãy gộp chúng thành **1 lát duy nhất** trong PNG rồi khai báo số lần lặp trong `#repeatL`:
- VD: 3 lát đầu khác nhau, 4 lát giữa giống hệt nhau, 3 lát cuối khác nhau → chỉ cần vẽ **7 lát** trong PNG và ghi `#repeatL:[1, 1, 1, 4, 1, 1, 1]` (tổng `1+1+1+4+1+1+1 = 10`!).

Công thức tổng quát:
```text
Width  = ((w + bfTiles * 2) * 20) * rnd
         (Nếu dùng Effect Color gradient map, nhân toàn bộ Width với 2!)
Height = (h + bfTiles * 2) * 20 * layers + h * 16 + 1
```
- `layers` = số phần tử trong mảng `#repeatL` (số lát thực tế bạn vẽ trong PNG).
- `bfTiles * 2`: nhân 2 vì đệm được cộng đều sang **cả 2 bên** (trái + phải cho chiều rộng, trên + dưới cho chiều cao).
- Ô **Tile Preview** ở đáy luôn có kích thước `(w * 16) × (h * 16)` (tính theo `w, h` gốc, **không** cộng `bfTiles`).

### 2.4. Bảng mã Geometry IDs & Quy tắc Trải phẳng `#specs` (Column-Major!)

| ID | Hình học (Geometry) | Ký hiệu trực quan | Ghi chú |
|---|---|---|---|
| `-1` | **Ignore / Any** | *(bỏ qua)* | Không yêu cầu và không ghi đè địa hình sẵn có (rất hữu ích cho tile dạng khung viền rỗng giữa) |
| `0` | **Open Air** | `□` | Ô không khí trống |
| `1` | **Solid Wall** | `■` | Tường đặc |
| `2` | **Slope BL** (dốc trái-lên) | `◣` | Đặc góc dưới-trái, đường chéo đi từ trên-trái xuống dưới-phải |
| `3` | **Slope BR** (dốc phải-lên) | `◢` | Đặc góc dưới-phải, đường chéo đi từ dưới-trái lên trên-phải |
| `4` | **Slope TL** (dốc trần trái-xuống) | `◤` | Đặc góc trên-trái |
| `5` | **Slope TR** (dốc trần phải-xuống) | `◥` | Đặc góc trên-phải |
| `6` | **Floor / Platform** | `▀` | Sàn ngang 1 chiều (nhảy xuyên từ dưới lên) |
| `9` | **Glass** | `◫` | Ô kính |
| `7`, `8` | *(Không sử dụng)* | — | Không có tác dụng |

#### Quy tắc trải phẳng `#specs`: Đọc theo CỘT (Column-Major: trên → dưới, trái → phải!)
Ví dụ với **`Turbine Platform`** kích thước `4 × 2` (`#sz:point(4,2)`), mặt cắt lưới 2D như sau:
```text
Cột 1   Cột 2   Cột 3   Cột 4
[ 1 ]   [ 1 ]   [ 1 ]   [ 1 ]   ← Hàng trên
[ 5 ]   [ 1 ]   [ 1 ]   [ 4 ]   ← Hàng dưới (2 góc dưới vát trần: trái là 5 ◥, phải là 4 ◤)
```
Đọc từng cột từ trên xuống dưới, lần lượt từ trái sang phải:
- Cột 1: `1, 5`
- Cột 2: `1, 1`
- Cột 3: `1, 1`
- Cột 4: `1, 4`
→ Kết quả phẳng: **`#specs:[1, 5, 1, 1, 1, 1, 1, 4]`**!

### 2.5. Cú pháp Đăng ký `Init.txt` (Lingo Property List)

Template chuẩn từ Video 09:
```lingo
-["My Category", color(210, 180, 180)]
[#nm:"...", #sz:point(w,h), #specs:[...], #specs2:0, #tp:"voxelStruct", #repeatL:[...], #bfTiles:0, #rnd:1, #ptPos:0, #tags:[]]
```

Ví dụ hoàn chỉnh cho `Turbine Platform`:
```lingo
-["My Tiles", color(0, 10, 255)]
[#nm:"Turbine Platform", #sz:point(4,2), #specs:[1, 5, 1, 1, 1, 1, 1, 4], #specs2:0, #tp:"voxelStruct", #repeatL:[1, 1, 1, 4, 1, 1, 1], #bfTiles:0, #rnd:1, #ptPos:0, #tags:[]]
```

#### Ý nghĩa chi tiết tất cả các thuộc tính trong `Init.txt`:
- **Dòng khai báo Category**: `-["<Tên Nhóm>", color(R, G, B)]` (bắt đầu bằng dấu `-`, màu RGB hiển thị trong danh sách category của editor).
- **`#nm:"..."`**: Tên tile — **bắt buộc khớp chính xác** với tên file PNG (`Turbine Platform.png`, phân biệt hoa/thường theo hệ thống).
- **`#sz:point(w,h)`**: Kích thước logic theo số ô cell (bắt buộc bọc trong `point(w,h)` của Lingo).
- **`#specs:[...]`**: Mảng yêu cầu geometry cho **Main Layer 1** theo thứ tự Column-Major.
- **`#specs2:`**:
  - Đặt `0` nếu tile chỉ có 1 Main Layer (10 sub-layers).
  - Nếu tile kéo dài xuyên suốt **2 Main Layers** (tổng **20 sub-layers**, VD: `Very Large Beam`), điền mảng geometry cho Layer 2 (dùng để kiểm soát bề mặt bám tường của Lizard ở Layer 2) và đặt `#repeatL` có **tổng bằng `20`** (VD: `#repeatL:[1,1,1,3,1,1,1,1,1,1,5,3]`). Không hỗ trợ tile 30 sub-layers.
- **`#tp:"..."`** (Tile Type):
  - `"voxelStruct"`: Loại chuẩn có chiều sâu theo `#repeatL`.
  - `"voxelStructRandomDisplaceVertical"`: Dịch chuyển ngẫu nhiên theo trục dọc (theo pixel, rất hợp cho dây xích dọc như `Big Chain Vertical`).
  - `"voxelStructRandomDisplaceHorizontal"`: Dịch chuyển ngẫu nhiên theo trục ngang (dây xích ngang `Big Chain Horizontal`).
  - *(Các loại khác có trong `Init.txt` / Rained)*: `"voxelStructRockType"` (dùng cho đá như `Wide Stone`, không dùng `#repeatL`), `"voxelStructSandType"`, `"voxelStructSeamlessHorizontal"`, `"voxelStructSeamlessVertical"`.
- **`#repeatL:[...]`**: Danh sách số lần lặp cho từng lát chiều sâu (tổng = `10` cho 1 layer, `20` cho 2 layers).
- **`#bfTiles:`**: Số ô **buffer tiles** mở rộng thêm ra cả 4 phía để vẽ chi tiết tràn viền (như dây cáp rủ, cành lá) mà không làm phình kích thước va chạm `#sz`.
- **`#rnd:`**: Số biến thể ngẫu nhiên (mặc định `1`). Vẽ nối tiếp các biến thể theo **chiều ngang sang bên phải** trong file PNG (VD: biển hiệu có 14 ký tự khác nhau → `#rnd:14`).
- **`#ptPos:0`**: Trường cũ (legacy) không còn tác dụng chức năng nhưng **PHẢI luôn giữ `#ptPos:0`**, nếu xóa sẽ gây lỗi parse trong editor/Drizzle.
- **`#tags:[...]`**: Danh sách thẻ tính năng, phổ biến gồm `[]`, `["effectColorA"]`, `["effectColorB"]`, `["nonSolid"]`, `["ramp","drawLast"]`, `["notProp"]`.

### 2.6. Quy trình Import vào Editor (Legacy Editor vs Rained v2.5.1 / Watcher)

1. Lưu file ảnh PNG vào thư mục **`Graphics/`** trong thư mục Data của Level Editor (với Lingo/Drizzle là `Data/Graphics/`; với **Rained v2.5.1** là thư mục `<dataPath>/Graphics/` đã khai báo trong `config/preferences.json`).
2. Mở file **`Graphics/Init.txt`** bằng Notepad / VS Code, cuộn xuống cuối file.
3. Dán dòng category `-["My Tiles", color(0, 10, 255)]` và các dòng `[#nm:...]` của bạn.
4. Lưu `Init.txt` và mở lại Rained / Level Editor → tìm category `My Tiles` trong mục **Tiles (`3`)** để đặt và nhấn `Ctrl+R` render kiểm tra.
5. **Lưu ý đóng gói mod (Watcher Update)**: Custom tiles chỉ được **bake (render)** thành ảnh phòng (`<room>_1.png`, ...) bởi Drizzle/Rained. Khi phân phối Region Mod, bạn **không cần** chép `Graphics/` vào thư mục mod của Rain World (trừ trường hợp chia sẻ project nguồn để người khác mở chỉnh sửa trong Rained).

### 2.7. Troubleshooting (Video 09)

| Vấn đề | Nguyên nhân | Cách xử lý |
|---|---|---|
| Ảnh tile bị dịch lên/xuống 1 pixel hoặc cắt lệch lát | Quên `+ 1` pixel đệm dọc ở đỉnh ảnh PNG | Kiểm tra lại chiều cao PNG theo đúng công thức `+ 1`, đảm bảo hàng `y = 0` trống/đệm |
| Tile báo lỗi/crash khi load `Init.txt` | Thiếu `#ptPos:0`, sai ngoặc `point(w,h)`, hoặc tổng `#repeatL` ≠ 10 (hoặc 20) | Kiểm tra tổng `#repeatL`, giữ nguyên `#ptPos:0`, kiểm tra chính tả `#nm` trùng tên file PNG |
| Hitbox va chạm bị lệch so với hình dáng 3D của tile | Thiết kế `#specs` theo lát 1 (depth 0) thay vì lát 6 (depth 5), hoặc viết `#specs` theo hàng (row-major) | Khớp geometry tại **lát thứ 6 (depth 5)** và trải phẳng `#specs` theo **Column-Major (cột trước, trên → dưới)** |
| Viền tile có đốm màu lạ khi render | Bật Anti-Aliasing hoặc dùng bút mềm khi vẽ PNG | Tắt Anti-Aliasing, chỉ dùng đúng 3 màu RGB tinh khiết (`#0000FF`, `#00FF00`, `#FF0000`), `#FFFFFF` làm nền, và `#FF00FF`/`#00FFFF` cho Effect Color |
| Effect Color không hiện trên tile | Quên gắn tag hoặc nhầm kênh màu (lỗi overlay ở `23:18`) | Magenta `#FF00FF` dùng `#tags:["effectColorA"]`; Cyan `#00FFFF` dùng `#tags:["effectColorB"]`; nhớ nhân đôi chiều rộng PNG để vẽ gradient map ở nửa phải |

---

## Phần 3 — Video 10: Slugcat Specific Connections (`CONDITIONAL LINKS`) (`mQfZwHSxNTA`)

### 3.1. Tổng quan & Vị trí khai báo

`CONDITIONAL LINKS` cho phép thay đổi kết nối phòng, ẩn phòng hoặc chỉ hiển thị phòng trên từng chiến dịch **Slugcat / Timeline** cụ thể mà không cần tạo lại cả region.

- **Với Region tùy chỉnh**: Khai báo ở khối đầu tiên trong `world/<xx>/world_<xx>.txt`:
  ```text
  CONDITIONAL LINKS
  ...
  END CONDITIONAL LINKS

  ROOMS
  ...
  END ROOMS
  ```
- **Với Region vanilla (bao gồm cách DLC Watcher sửa vùng cũ)**: Khai báo trong `modify/world/<reg>/world_<reg>.txt` bọc trong khối **`[MERGE]` ... `[ENDMERGE]`** (xem ví dụ thực tế của Watcher ở mục 3.6).

> **Quy tắc dấu phân cách**: Mọi thành phần trên một dòng `CONDITIONAL LINKS` phân cách bằng **` : `** (dấu cách – dấu hai chấm – dấu cách). Khi liệt kê nhiều Slugcat/Timeline ở đầu dòng, dùng dấu phẩy **không có dấu cách** (VD: `Rivulet,Artificer : ...`).

### 3.2. Thay thế kết nối `DISCONNECTED` theo chỉ số

**Cú pháp**:
```text
<Slugcat> : <RoomName> : <DisconnectedIndex> : <TargetRoom>
```

**QUY TẮC ĐẾM CHỈ SỐ CỰC KỲ DỄ NHẦM**:
- `<DisconnectedIndex>` bắt đầu từ **`1`** (1-indexed) và **CHỈ ĐẾM CÁC MỤC `DISCONNECTED`**, hoàn toàn **bỏ qua** các kết nối đã nối với phòng khác!
- Ví dụ dòng trong mục `ROOMS`:
  ```text
  XX_THEOTHER : DISCONNECTED, DISCONNECTED, XX_ROOM, DISCONNECTED
  XX_RIVSPECIFIC : DISCONNECTED
  ```
  - `DISCONNECTED` đầu tiên (vị trí 1) → chỉ số **`1`**
  - `DISCONNECTED` thứ hai (vị trí 2) → chỉ số **`2`**
  - `XX_ROOM` (vị trí 3) → *không đếm!*
  - `DISCONNECTED` cuối cùng (vị trí 4) → chỉ số **`3`** *(KHÔNG phải `4`!)*

**Bắt buộc khai báo đối xứng 2 chiều** (cả hai phòng đều phải nối về nhau):
```text
CONDITIONAL LINKS
Rivulet : XX_THEOTHER : 1 : XX_RIVSPECIFIC
Rivulet : XX_RIVSPECIFIC : 1 : XX_THEOTHER
END CONDITIONAL LINKS
```
Kết quả: Khi chơi Monk (`Yellow`), cửa 1 của `XX_THEOTHER` bị bịt (`DISCONNECTED`); khi chơi `Rivulet`, cửa đó mở ra dẫn thẳng vào `XX_RIVSPECIFIC`.

### 3.3. Thay thế một kết nối phòng đã tồn tại

Nếu muốn đổi một cửa **đang nối với phòng khác** (không phải `DISCONNECTED`), thay `<DisconnectedIndex>` bằng **tên phòng cũ**, đồng thời **bắt buộc ngắt chiều ngược lại** của phòng cũ về `DISCONNECTED` để không gây lỗi kết nối một chiều:

```text
CONDITIONAL LINKS
Rivulet : XX_THEOTHER : XX_ROOM : XX_RIVSPECIFIC
Rivulet : XX_ROOM : XX_THEOTHER : DISCONNECTED
Rivulet : XX_RIVSPECIFIC : 1 : XX_THEOTHER
END CONDITIONAL LINKS
```
- Dòng 1: Đổi cửa đang nối `XX_ROOM` của `XX_THEOTHER` sang nối `XX_RIVSPECIFIC`.
- Dòng 2: Ngắt cửa đang nối `XX_THEOTHER` ở phía `XX_ROOM` thành `DISCONNECTED`.
- Dòng 3: Nối cửa `DISCONNECTED` thứ 1 của `XX_RIVSPECIFIC` ngược lại về `XX_THEOTHER`.

### 3.4. `EXCLUSIVEROOM`, `HIDEROOM` & Đa Slugcat

1. **`EXCLUSIVEROOM`** — Chỉ tồn tại ở Slugcat/Timeline chỉ định:
   ```text
   Rivulet : EXCLUSIVEROOM : XX_RIVSPECIFIC
   ```
   Báo cho game bỏ qua hoàn toàn phòng `XX_RIVSPECIFIC` ở mọi chiến dịch khác (không ghi lên bản đồ, không kích hoạt room tag hay pathfinding sinh vật).
2. **`HIDEROOM`** — Ngược cực với `EXCLUSIVEROOM` (ẩn phòng đối với Slugcat/Timeline chỉ định; mọi chiến dịch khác đều có phòng này):
   ```text
   Rivulet : HIDEROOM : XX_RIVSPECIFIC
   ```
3. **Áp dụng cho nhiều Slugcat/Timeline cùng lúc** (nối bằng dấu phẩy không khoảng trắng):
   ```text
   Rivulet,Artificer : XX_THEOTHER : 1 : XX_RIVSPECIFIC
   Rivulet,Artificer : XX_RIVSPECIFIC : 1 : XX_THEOTHER
   Rivulet,Artificer : EXCLUSIVEROOM : XX_RIVSPECIFIC
   ```

### 3.5. `REPLACEROOM` (CRS ở Downpour 1.9 → Tích hợp sẵn Vanilla từ Watcher `v1.10+` / `v1.11.8`)

Bạn có thể thay thế toàn bộ phiên bản hình học/đồ họa của một phòng cho một Slugcat/Timeline cụ thể chỉ với **1 dòng duy nhất** (không cần viết 5–6 dòng swap kết nối thủ công):

1. Mở phòng gốc trong Rained (VD: `XX_THEOTHER`), chỉnh sửa thêm rác/nước/sụp đổ, lưu với tên mới (VD: `XX_THEOTHER_RIV`) và render vào thư mục `world/XX-rooms/` *(lưu ý số lượng và thứ tự cửa vào/ra phải khớp với phòng gốc!)*.
2. Thêm vào `CONDITIONAL LINKS`:
   ```text
   CONDITIONAL LINKS
   Rivulet : REPLACEROOM : XX_THEOTHER : XX_THEOTHER_RIV
   END CONDITIONAL LINKS
   ```
3. Khi chơi `Rivulet`, phòng về mặt logic/map vẫn là `XX_THEOTHER`, nhưng game tự nạp geometry và hình ảnh từ `XX_THEOTHER_RIV`.

> **Đính chính quan trọng cho Watcher Update (`v1.10+` / `v1.11.8`)**:
> - **Trong Downpour `v1.9`** (thời điểm quay Video 10, tháng 1/2025): `REPLACEROOM` là tính năng bổ sung của mod **`Custom Regions Support` (CRS)**, chưa có trong game gốc.
> - **Từ Watcher Update `v1.10+` / `v1.11.8`**: **`REPLACEROOM` đã được tích hợp chính thức vào vanilla Rain World** trong `Assembly-CSharp.dll` (`WorldLoader.LoadConditionalLinks()` → `ReplaceRoomNames[array[2]] = array[3]` → gán vào `abstractRooms[cntr].altFileName`) — **KHÔNG cần cài CRS** vẫn chạy trực tiếp!

### 3.6. Watcher Update (`v1.10+` / `v1.11.8`) Specifics: Hệ thống Timeline & Mẫu thực tế của DLC Watcher

1. **Từ Slugcat Name sang Timeline (`SlugcatStats.Timeline`)**:
   - Từ bản cập nhật Watcher (`v1.10+`), `WorldLoader` đánh giá `CONDITIONAL LINKS` dựa trên **Timeline** của chiến dịch (các ID `White`, `Yellow`, `Red`, `Gourmand`, `Artificer`, `Rivulet`, `Spear`, `Saint`, `Inv`, và **`Watcher`**).
   - Ưu điểm: Các custom Slugcat gán chung một Timeline vanilla sẽ tự động thừa hưởng toàn bộ `CONDITIONAL LINKS` của Timeline đó.
2. **Khi nào dùng `REPLACEROOM` vs Swap kết nối thủ công** *(trích thực tế từ `mods/watcher/modify/world/cc/world_cc.txt` trong game cài đặt)*:
   - Nếu chỉ đổi đồ họa/geometry mà **giữ nguyên danh sách kết nối cửa** của phòng gốc → dùng **`REPLACEROOM`** ngay trong vanilla `v1.11.8` cho gọn.
   - Nếu cần **thay đổi cả tập kết nối cửa / cắt bớt lối đi** (như cách DLC Watcher đổi `CC_A06` 4 cửa thành `CC_A06W` 2 cửa) → dùng tổ hợp `DISCONNECTED` + đổi nối lân cận + `EXCLUSIVEROOM` + `HIDEROOM` bọc trong `[MERGE]` ... `[ENDMERGE]`:
   ```text
   [MERGE]
   CONDITIONAL LINKS
   Watcher : CC_A06 : CC_H01 : DISCONNECTED
   Watcher : CC_A06 : CC_C09 : DISCONNECTED
   Watcher : CC_A06 : CC_C07 : DISCONNECTED
   Watcher : CC_A06 : CC_C12 : DISCONNECTED
   Watcher : CC_C07 : CC_A06 : CC_A06W
   Watcher : CC_C12 : CC_A06 : CC_A06W
   Watcher : EXCLUSIVEROOM : CC_A06W
   Watcher : HIDEROOM : CC_A06
   END CONDITIONAL LINKS
   [ENDMERGE]
   ```
   *(Phòng `CC_A06W` được khai báo trong mục `ROOMS` cùng file `[MERGE]` với kết nối sẵn sang `CC_C07`, `CC_C12`,...)*

### 3.7. Troubleshooting (Video 10)

| Vấn đề | Nguyên nhân | Cách xử lý |
|---|---|---|
| Cửa nối sai phòng hoặc không mở được khi dùng số `1, 2, 3` | Đếm nhầm cả phòng đã kết nối trong danh sách `ROOMS` | Chỉ đếm các chữ `DISCONNECTED` từ trái sang phải (1-based) |
| Đi qua ống chuyển phòng bị kẹt/treo hoặc văng ra cửa sai | Quên khai báo chiều ngược lại (thiếu 2-way symmetry) hoặc quên ngắt kết nối phòng cũ về `DISCONNECTED` | Luôn viết cặp đối xứng cho cả 2 phòng; phòng cũ bị thay phải đặt nối về `DISCONNECTED` |
| Rule cho Spearmaster không chạy | Viết `Spearmaster : ...` thay vì ID nội bộ | Đổi thành **`Spear : ...`** (tương tự: Survivor=`White`, Monk=`Yellow`, Hunter=`Red`) |
| `REPLACEROOM` không có tác dụng | Chạy trên bản cũ Downpour `v1.9` mà chưa bật CRS, hoặc sai tên file/thư mục phòng thay thế (`world/<xx>-rooms/`), hoặc sai số lượng cửa | Trên **Watcher `v1.10+`/`v1.11.8`**, `REPLACEROOM` chạy **native vanilla** (kiểm tra tên file & số cửa khớp phòng gốc); nếu target Downpour `v1.9` thì bật CRS hoặc dùng swap thủ công (`DISCONNECTED` + `EXCLUSIVEROOM` + `HIDEROOM`) |

---

## Phần 4 — Video 11: Tạo Custom Pearls & Hội thoại Iterator (`KIrGCvMorI4`)

> **ERRATUM CỰC QUAN TRỌNG TỪ TÁC GIẢ (Description Video 11)**:
> Quy trình `modify/CustomPearls.txt` trong video **BẮT BUỘC phải cài và bật mod `Custom Regions Support` (CRS)** mới hoạt động! (Tác giả quên nhắc trong lời nói video và đã bổ sung cảnh báo in hoa ở phần mô tả).

### 4.1. Bước 1 — Khai báo Pearl trong `modify/CustomPearls.txt`

1. Đi tới thư mục mod của bạn:
   ```text
   Rain World/RainWorld_Data/StreamingAssets/mods/<YourModName>/modify/
   ```
2. Tạo file văn bản đặt tên chính xác là **`CustomPearls.txt`** *(PascalCase, KHÔNG có dấu gạch dưới!)*.
3. Thêm một dòng cho mỗi viên ngọc theo cú pháp:
   ```text
   [ADD]<PearlID> : <MainHexColor> : <HighlightHexColor> : <ConversationID>
   ```
   **Ví dụ thực tế từ Video 11**:
   ```text
   [ADD]XX_PEARL_LIGHT_PINK : FF59E6 : 00E9FF : XX_PINK_PEARL
   ```
   - **`[ADD]`**: Bắt buộc vì file nằm trong `modify/` (merge vào danh sách pearl của CRS). Viết **dính liền** với `<PearlID>`, không có dấu cách sau `]`.
   - **`<PearlID>`**: Mã định danh duy nhất (khuyến nghị gắn tiền tố mã vùng, VD `XX_...`, để tránh xung đột với mod khác). Đây là tên sẽ hiện ra trong DevTools Objects.
   - **`<MainHexColor>`**: Mã màu Hex 6 ký tự (**KHÔNG có dấu `#`**) cho màu thân chính của viên ngọc.
   - **`<HighlightHexColor>`**: Mã màu Hex 6 ký tự (**KHÔNG có dấu `#`**) cho tia sáng lấp lánh (twinkle/glint) định kỳ giúp người chơi nhận ra viên ngọc.
     - Công cụ chọn màu được tác giả gợi ý: `http://tslat.net/minitools/colourpicker/index.html`.
   - **`<ConversationID>`**: Tên định danh file hội thoại (có thể đặt giống hoặc khác `<PearlID>`).

### 4.2. Bước 2 — Tạo & Viết file Hội thoại trong `text/text_<lang>/`

1. Trong thư mục gốc mod của bạn, tạo cấu trúc thư mục:
   ```text
   mods/<YourModName>/text/text_eng/<ConversationID>.txt
   ```
   *(VD: `mods/YourModName/text/text_eng/XX_PINK_PEARL.txt` cho tiếng Anh).*
   - Các mã thư mục ngôn ngữ mà Rain World (bản Watcher) hỗ trợ (xác minh từ `StreamingAssets/text/`):
     `text_eng`, `text_chi`, `text_fre`, `text_ger`, `text_ita`, `text_jap`, `text_kor`, `text_por`, `text_rus`, `text_spa`, `text_tha`, `text_tra`.
2. **Nội dung mẫu chuẩn** *(đã bao gồm bản đính chính của tác giả tại phút `06:29` và header chống mã hóa)*:
   ```text
   0-1
   This is a simple message from me, looks to the moon!
   This is another text box! This will wait to finish after the first one!<LINE>The Second line inside this single box!
   60 : This is a message to <PLAYERNAME>!<LINE>This will ALSO pause afterwards : 20
   0 : And last but not least, a final goodbye. : 80
   ```

#### Giải thích toàn bộ cú pháp file hội thoại:
| Thành phần | Quy tắc & Tác dụng |
|---|---|
| **Dòng 1: `0-<ConversationID>`** | Header chuẩn vanilla (VD: `0-XX_PINK_PEARL`). **Lưu ý**: Ngay khi khởi động game, Rain World sẽ **tự động mã hóa (encrypt)** file này thành ký tự không đọc được! |
| **Dòng 1: `0-1`** | **Mẹo chống mã hóa**: Thay `<ConversationID>` bằng số **`1`** (`0-1`). Game vẫn đọc hội thoại bình thường nhưng **sẽ không tự mã hóa file**, giúp bạn chỉnh sửa văn bản thoải mái! |
| **Xuống dòng (Enter)** | Mỗi dòng trong file = **1 hộp thoại (text box) mới**, hiển thị tuần tự sau khi hộp thoại trước kết thúc. |
| **`<LINE>`** | Ngắt xuống dòng **ngay bên trong cùng một hộp thoại**. |
| **`<PLAYERNAME>`** | Placeholder tự động thay bằng danh xưng Moon gọi từng Slugcat (VD: *"little creature"*, *"little ruffian"*, ...). |
| **`<InitialWait> : <Text>`** | Tạm dừng `<InitialWait>` frames/ticks **trước** khi hiện hộp thoại. |
| **`<InitialWait> : <Text> : <ExtraLinger>`** | Tạm dừng trước (`<InitialWait>`) **VÀ** giữ hộp thoại lâu thêm sau khi chạy xong (`<ExtraLinger>`). |
| **`0 : <Text> : <ExtraLinger>`** | **Đính chính quan trọng (phút `06:29`)**: Nếu chỉ muốn dừng **sau** mà không dừng trước, **BẮT BUỘC phải viết `0 : ` ở đầu**! Nếu viết thiếu (`<Text> : 80`), parser sẽ hiểu nhầm là cú pháp 2 phần và hỏng dòng đó. |

> **Lưu ý chuẩn đơn vị thời gian (Tick rate)**: Trong video tác giả nhẩm 20 ticks/giây (`3 × 20 = 60`), nhưng thực tế vòng lặp chuẩn của Rain World chạy ở **40 ticks/giây (40 FPS)** — do đó `40` = 1 giây, `60` = 1.5 giây, `80` = 2 giây, `120` = 3 giây.

### 4.3. Bước 3 — Đặt Custom Pearl vào Room bằng DevTools

1. Vào game (nhớ đã bật `Custom Regions Support` + `Dev Tools` + mod của bạn) và vào phòng muốn đặt pearl.
2. Nhấn **`O`** (bật DevTools) → nhấn **`H`** → chọn tab **`Objects`**.
3. Tìm và chọn **`DataPearl`** trong mục **`Consumable`**, đặt vào vị trí mong muốn trong phòng.
4. Trên bảng cấu hình `Consumable: DataPearl`:
   - Nhấn nút chọn ID pearl để chuyển sang ID custom của bạn (VD: **`XX_PEARL_LIGHT_PINK`**).
   - Đảm bảo nút **`Visible`** đang bật.
   - **`Min Cycles:`** & **`Max Cycles:`**: Khoảng số cycle tối thiểu/tối đa trước khi pearl bắt đầu spawn (game random trong khoảng `[Min, Max]`). Nếu muốn pearl **luôn luôn có mặt ngay từ đầu**, kéo cả hai thanh xuống mức thấp nhất (**`N/A`** / `0`).
5. Nhấn **`Save`** trên thanh trên cùng (DevTools sẽ ghi một mục `DataPearl><X><Y><panelX~panelY~minCycles~maxCycles~PearlID~hidden` vào dòng `PlacedObjects:` trong `world/<xx>-rooms/<room>_settings.txt`).
6. Nhấn **`R`** để reload → xác nhận pearl hiện đúng màu thân + tia sáng glint → mang đến **Looks to the Moon** (nhớ có Mark of Communication) để kiểm tra toàn bộ lời thoại và nhịp dừng!

### 4.4. Bước 4 — Giải mã (Decrypt) File Text bị Game Tự Mã hóa

Nếu bạn để header `0-<ConversationID>` (hoặc muốn đọc file text gốc của vanilla/Downpour/Watcher — cơ chế mã hóa này **vẫn hoạt động y nguyên trên Watcher `v1.10+`**, xác minh trực tiếp trên `mods/watcher/text/text_eng/200.txt`), hãy làm theo quy trình giải mã tích hợp sẵn của game:

1. Mở thư mục **`Rain World/RainWorld_Data/`** (nằm ngoài 1 cấp so với `StreamingAssets`).
2. Tạo một thư mục mới đặt tên chính xác là **`StreamingAssetsDecrypt`** *(PascalCase, KHÔNG có dấu gạch dưới!)*.
3. Bên trong `StreamingAssetsDecrypt`, tạo thư mục ngôn ngữ tương ứng, VD:
   ```text
   Rain World/RainWorld_Data/StreamingAssetsDecrypt/text_eng/
   ```
4. Copy-paste file `.txt` đã bị mã hóa vào trong thư mục `text_eng/` đó.
5. **Khởi chạy Rain World** (chờ load tới menu chính) rồi **thoát game ngay**.
6. Mở lại file `.txt` bên trong `StreamingAssetsDecrypt/text_eng/` → game đã tự động giải mã toàn bộ nội dung trở về văn bản thuần!

### 4.5. Troubleshooting (Video 11)

| Vấn đề | Nguyên nhân | Cách xử lý |
|---|---|---|
| ID pearl custom không hiện trong danh sách `Consumable: DataPearl` của DevTools | Quên bật `Custom Regions Support`, đặt sai tên file (VD `custom_pearls.txt`), hoặc có dấu cách giữa `[ADD]` và ID | Bật CRS trong Remix; đổi tên file đúng **`modify/CustomPearls.txt`**; kiểm tra cú pháp `[ADD]ID : HEX1 : HEX2 : CONV` (không có `#` trước mã Hex) |
| Moon cầm ngọc lên nhưng im lặng / đọc sai / không hiện thoại | Sai đường dẫn `text/text_eng/<ConvID>.txt`, sai tên file so với cột 4 trong `CustomPearls.txt`, hoặc lỗi dòng pause thiếu `0 :` | Đối chiếu chính xác tên file với `<ConversationID>`, kiểm tra dòng header `0-1`, và đảm bảo mọi dòng có extra linger đều đủ 3 phần `0 : Text : 80` |
| File hội thoại biến thành ký tự rác sau khi chạy game | Dòng 1 đang để `0-<ConversationID>` nên game tự encrypt | Dùng `RainWorld_Data/StreamingAssetsDecrypt/text_eng/` để giải mã lại, sau đó đổi dòng 1 thành **`0-1`** trong quá trình dev |
| Pearl đặt trong DevTools nhưng reload xong không thấy xuất hiện | `Min Cycles` / `Max Cycles` đang đặt > 0 trong khi save hiện tại đang ở cycle nhỏ hơn | Kéo cả `Min Cycles` và `Max Cycles` về `N/A` (`0`) rồi bấm `Save` và `R` |
| Dùng trên **Watcher Update (`v1.10+`)** bị lỗi CRS | Cài bản `Custom Regions Support` cũ (trước Watcher) | Cập nhật CRS lên phiên bản tương thích Watcher `v1.10+` (hoặc đăng ký Custom Pearl bằng C# plugin qua `DataPearl.AbstractDataPearl.DataPearlType` + `Conversation.ID` nếu muốn loại bỏ phụ thuộc CRS) |

---

## Phần 5 — Tổng hợp Lưu ý Tương thích Watcher Update (`v1.10+`) cho Videos 08–11

| Chủ đề | Trong video (cuối 2024 – đầu 2025) | Xác minh thực tế trên Watcher Update (`v1.10+`) |
|---|---|---|
| **Video 08 — DevTools** | Giới thiệu `DangerType` vanilla + Downpour (`Blizzard`, `AerieBlizzard`); đường dẫn `*_settings.txt` | Bổ sung `DangerType: Sandstorm` và các effect mới (`Sentient Rot Infection`, `DirtyWater`, ...). File settings riêng cho Watcher dùng hậu tố `-watcher`: `<room>_settings-watcher.txt`. |
| **Video 09 — Custom Tiles** | Dùng Level Editor truyền thống (`Data/Graphics/Init.txt`) | **Rained `v2.5.1`** + Drizzle tích hợp dùng **100% cùng định dạng `Graphics/Init.txt` và quy tắc PNG/RGB/EffectColor** — không cần Adobe Director/Lingo Editor cũ. |
| **Video 10 — Conditional Links** | Liệt kê 9 ID Slugcat vanilla + Downpour (`White`..`Inv`); coi `REPLACEROOM` là tính năng riêng của CRS | Bổ sung ID **`Watcher`** và chuyển sang **Timeline (`SlugcatStats.Timeline`)**. **`REPLACEROOM` đã tích hợp sẵn vào vanilla** (`WorldLoader.LoadConditionalLinks()`, không cần CRS!). DLC Watcher dùng khối `[MERGE]`...`[ENDMERGE]` + `CONDITIONAL LINKS` (`EXCLUSIVEROOM`, `HIDEROOM`, `DISCONNECTED`) khi cần đổi luôn số lượng cửa phòng (`CC_A06` → `CC_A06W`). |
| **Video 11 — Custom Pearls** | Dùng `Custom Regions Support` (`modify/CustomPearls.txt`) + `text/text_eng/` + `StreamingAssetsDecrypt` | Cấu trúc `text/text_<lang>/` (12 ngôn ngữ) và cơ chế tự mã hóa/giải mã qua `StreamingAssetsDecrypt` giữ nguyên. Cần phiên bản **CRS tương thích Watcher `v1.10+`** (hoặc dùng C# plugin nếu muốn độc lập). |
