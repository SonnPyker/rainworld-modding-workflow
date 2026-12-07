# Biome Study & Level-Design Taste: Rain Garden (`RGN`) vs. Metastasis (`M1`)

> **Mục tiêu tài liệu**: Đúc kết **gu thẩm mỹ thiết kế màn chơi (level-design taste)**, kỹ thuật tạo hình kiến trúc không gian, công thức ánh sáng/khí quyển (`_settings.txt`), và nhịp độ sinh thái từ 2 workshop region mod đỉnh cao có phong cách đối lập hoàn toàn trong workspace:
> - **Rain Garden (`RGN`)** (`Rain_Garden/`, v1.2.5, tác giả *FrabjousPolygon*) — *Lush Organic Runoff Park*: công viên trữ nước/thoát lũ bị bỏ hoang nhưng vẫn vận hành, ngập ánh sáng, gió, nước và thực vật.
> - **Metastasis (`M1`)** (`Metastasis/`, v1.0, tác giả *NOTOCORDA*) — *Dark Biological / Industrial Horror*: mê cung mô thịt – mạch máu – khối u nuốt chửng công trình thép công nghiệp, cùng biến thể timeline Saint mang tên **"The Carcass"**.
>
> Mọi con số trong tài liệu đều được đo trực tiếp từ toàn bộ **151 room `.txt` đã render**, **151 ảnh camera `_1.png`**, **240 file `_settings.txt`** (base + Saint), **8 custom palette `.png`**, `world_XX.txt`, `Properties.txt` và đối chiếu thị giác trên 6 phòng tiêu biểu + 2 palette gốc.

---

## 1. Giải Phẫu So Sánh Hai Biome (Comparative Biome Anatomy)

| Trục thiết kế | Rain Garden (`RGN`) | Metastasis (`M1`) |
|---|---|---|
| **Bản sắc cốt lõi** | *"Half runoff control, half park"* — bê tông thủy lợi & máy tuabin hòa quyện hoa cỏ, nhạc cụ gió, hồ nước phản chiếu | *"Meat and flesh (trypophobia)"* — kiến trúc công nghiệp bị ung thư/mô thịt ký sinh, nóng ẩm, đập theo nhịp tim |
| **Vị trí kết nối thế giới** | `GATE_SU_RGN` (Karma `3:2`) ↔ `GATE_RGN_SB` (Karma `1:3`) — cầu nối thơ mộng giữa Outskirts và Subterranean | `GATE_M1_GW` (Karma `2:2`) ↔ `GATE_HC_M1` (Karma `2:2`) — kết nối Garbage Wastes với Howling Rift |
| **Dependencies** | `POM`, `CRS`, `RegionKit`, custom `RainGarden.dll`, custom shader `LevelColorAlpha.shader`, AssetBundle `rfroomdarken` | `CRS`, `RegionKit`, `Howling Rift`, `M4rblelous Entity Pack`, custom `Metastasis.dll` (`ChoirLizard`) |
| **Quy mô vùng** | `54` phòng trong `world_rgn.txt` (`59` room `.txt`, `95` PNG) | `93` phòng trong `world_M1.txt` (`92` room `.txt` rendered, `251` PNG) |
| **Triết lý ánh sáng & màu** | Trời sáng mát (`#BDEFEE`), nắng chiếu mạnh (`sunlit` trung bình `13.4%`, max `62.5%`), tương phản nhẹ, màu thực vật bung rộng | Trời máu đặc (`#8D302F`), nắng rất ít (`5.7%`), bóng tối dày (`L1` chiếm `76.7%` pixel), dùng **15.7 `LightSource`/phòng** để dẫn mắt |
| **Nguy cơ chu kỳ (`DangerType`)** | `Rain` (`33`), `Flood` (`22`), `FloodAndRain` (`3`); mưa & rung mạnh (`med = 1.0`), `earlyCycleFloodChance: 0.1` | Base: `DangerType: None` (`91/91` phòng, `Rain/Rumble = 0`) — áp lực đến từ **địa hình tối + axit (`LethalWater`) + mật độ quái**; Saint: `Blizzard` (`53/90` phòng) |
| **Biến thể timeline** | Chủ yếu giữ thống nhất (`su-rooms` có variant `rivulet/saint/inv`), Echo ở `RGN_A20` | **Chuyển hóa toàn diện ở Saint** (`90` file `-saint.txt`): đổi tên subregion thành **`The Carcass`**, đổi palette `666 → 495`, giảm `CustomWallMycelia` từ `658 → 88` (đỏ máu → đen chết), `REPLACEROOM : M1_drill : M1_drillBROKEN` |
| **Bản sắc âm thanh** | `RGN.txt` (`6` threat stems), nhạc du dương (*Droplets*, *Metallic Birdhouses*, *Rain Garden*), `PercussionRect` chuông gió (`ChimeImpactA/C/E.wav`, `XyloImpactA.wav`), ambient rừng/hồ/nhà kho (`am_env-woods`, `am_wat-lakeside`) | `M1.txt` (`8` threat stems gồm `vascular`, `fear`, `driver`, `hit`), `12` bản nhạc (*Autolysis*, *Intravasation*, *MALIGNANT*), **nền 6 track ambient đồng thời** ở `81–88/91` phòng (`so_sfx-heartbeat1`, `SO_SFX-Celia`, `Weird Deep Hole`, `SO_WAT-DripTap`, `am_sub-cavetone`, `msc-lowgroans`) |

### Tâm Lý Học Palette — Bảng Màu HEX Trích Xuất Trực Tiếp Từ 8 Custom Palettes (`32×16`)

Một bí quyết thẩm mỹ cực lớn của cả hai mod: **không bao giờ dùng màu đen chết `#000000` cho `black` (pixel `(2,0)`)** và luôn thiết kế **bộ 4 palette xoay quanh 1 palette xương sống + 3 palette đột biến có chủ đích**:

| Mod & File | Vai trò & Số phòng dùng | Sky `(0,0)` | Fog `(1,0)` | Black `(2,0)` | Water Surf / Deep `(4,0)/(5,0)` | Lit Ramp `L1 → L2 → L3` | Shaded Ramp `L1 → L2 → L3` | Ghi chú Art Direction |
|---|---|---|---|---|---|---|---|---|
| **RGN `palette1839.png`** | **Core Park** (`53/58` phòng) | `#BDEFEE` | `#82F7FF` | `#021422` | `#06BDBD` / `#011419` | `#546A6A → #76BEB8 → #82E2DE` | `#062828 → #308590 → #60C3CB` | Tông ngọc lam – bạc hà sương sớm; `PaletteEffCol` gắn sẵn lavender `#E0DDF9` & emerald `#0BD290`; `black` là xanh dương đậm |
| **RGN `palette1840.png`** | Warm Sunset / Scav Outpost (`rgn_b16`, fade `rgn_s02`) | `#824C49` | `#794E49` | `#31082A` | `#283D65` / `#0D0219` | `#3E1822 → #6A2C30 → #8A553F` | `#1D0A1D → #431D33 → #5E3D3C` | Đỏ gạch – mận chín ấm áp, dùng để tạo điểm nhấn hoàng hôn/ấm cúng ở Scav Outpost |
| **RGN `palette1841.png`** | Sunlit Meadow Vista (`rgn_d01`) | `#BDE5EB` | `#A2B5C3` | `#171B28` | `#59AEB4` / `#1A2228` | `#586A61 → #637C5D → #3A3E34` | `#233131 → #384E41 → #303B35` | Đồng cỏ rêu olive, `EffColA = #F5DF35` (vàng hoa bồ công anh), `EffColB = #00A223` (xanh cỏ non) |
| **RGN `palette1842.png`** | Overcast Concrete (`rgn_b01` + `FadePalette` 4 phòng) | `#C7CBCE` | `#C7CBCE` | `#27232F` | `#8694A5` / `#2B2F37` | `#6A6A67 → #878982 → #55575C` | `#373B3B → #4B554B → #505258` | Bê tông xám lạnh; dùng qua `FadePalette: 1842, 0.25..0.66` để làm dịu độ bão hòa khi tiến vào khu công nghiệp |
| **M1 `palette666.png`** | **Core Living Flesh** (`78/91` base) | `#8D302F` | `#772423` | `#200619` | `#0F402E` / `#001305` | `#420407 → #8D1815 → #B14130` | `#1E000B → #5A0A14 → #8A1C1E` | Thịt đỏ động mạch + `black` tím máu `#200619`; **nước xanh lục axit (`#0F402E`) đối chọi bổ túc với tường đỏ** |
| **M1 `palette587.png`** | Blood Chambers (`5/91`: `M1_heartpath`, `M1_heart1`, fade `M1_cyst`) | `#8D302F` | `#772423` | `#200619` | `#520303` / `#180009` | `#420407 → #8D1815 → #B14130` | `#1E000B → #5A0A14 → #8A1C1E` | **Kỹ thuật thiên tài**: giữ nguyên 100% ramp tường của `666`, chỉ đổi màu nước thành **hồ máu `#520303 / #180009`** |
| **M1 `palette588.png`** | Acid / Digestive Tract (`6/91`: `M1_duodeno`, `M1_SAcid`, fade `M1_fleshdescend3`) | `#6A7555` | `#576044` | `#191510` | `#7D893E` / `#313821` | `#0F100F → #35441B → #52663B` | `#0F0F0F → #172013 → #384420` | Dịch mật – axit dạ dày vàng rêu bệnh hoạn (`DirtyWater` + `LethalWater`) |
| **M1 `palette495.png`** | **Saint: "The Carcass"** (`87/90` Saint) | `#3D2D28` | `#352B1B` | `#07020A` | `#10221F` / `#010507` | `#150C10 → #301F20 → #3C2A27` | `#0A040B → #1E1116 → #2C191D` | Rút sạch sắc đỏ sống động thành tro tàn – máu khô đông cứng (`#301F20`), biến cả vùng thành xác chết đóng băng |

> **Bài học Palette**: Thay vì làm mỗi phòng 1 palette rời rạc (gây vỡ bản sắc vùng), hãy khóa **85–91% phòng** về **1 Core Palette**, rồi dùng 2–3 palette phụ chuyên biệt (đổi màu nước như `666 → 587`, đổi vùng sinh hóa như `666 → 588`, hoặc blend mượt bằng `FadePalette` như `1839 → 1842` ở cường độ `0.25–0.66`).

---

## 2. Bảng Chuẩn Định Lượng Không Gian & Khung Hình Camera

### 2.1. Kích Thước Phòng & Bố Cục Camera (All Rendered Rooms)

| Chỉ số | Rain Garden (`n = 59` rendered) | Metastasis (`n = 92` rendered) | Ý nghĩa thiết kế |
|---|---|---|---|
| **Width (tiles)** `min / med / mean / p75 / max` | `25 / 50 / 70.1 / 100 / 256` *(non-shelter max `212`)* | `48 / 48 / 80.5 / 100 / 218` *(non-shelter med `56`)* | Chuẩn 1 màn hình = `48×35`; chuẩn 2 màn ngang = `100–108×35`; chuẩn 3 màn = `152–166×35`; chuẩn 4 màn = `204–218×35` |
| **Height (tiles)** `min / med / mean / p75 / max` | `28 / 35 / 44.0 / 38 / 116` *(non-shelter max `103`)* | `35 / 35 / 53.5 / 75 / 168` | Chuẩn 2 màn dọc = `48–60×75`; 3 màn dọc = `48–60×115`; 4 màn dọc = `60×155` |
| **Diện tích (tiles)** `med / mean / p75` | `1,995 / 3,227 / 3,605` | `3,600 / 4,055 / 5,320` | Metastasis trung bình rộng gấp ~1.8× ở mức median để tạo cảm giác choáng ngợp & dễ lạc trong hang nội tạng |
| **Camera Count** `med / mean / max` | `1 / 1.53 / 4` | `2 / 2.05 / 7` | RG ưu tiên phòng gọn dễ đọc; M1 đẩy mạnh phòng đa màn hình |
| **Phân bố số Camera** | `1 cam: 33 (55.9%)`, `2 cam: 22 (37.3%)`, `3 cam: 3 (5.1%)`, `4 cam: 1 (1.7%)` | `1 cam: 40 (43.5%)`, `2 cam: 19 (20.7%)`, `3 cam: 26 (28.3%)`, `4 cam: 5 (5.4%)`, `6–7 cam: 2 (2.2%)` | **Tỷ lệ vàng cho vùng mở**: ~55% phòng 1-cam + ~37% phòng 2-cam + ~7% landmark 3–4 cam. **Vùng mê cung**: tăng phòng 3-cam lên ~28% và thêm phòng 2D grid (`M1_lab` 4-cam, `M1_cyst` 6-cam, `M1_heart1` 7-cam) |
| **Hình dạng Camera (`camShape`)** | `single_1x1: 33`, `horizontal: 16`, `vertical: 10`, `2D grid/L: 0` | `single_1x1: 40`, `horizontal: 24`, `vertical: 24`, `2D grid/L: 4` | M1 cân bằng tuyệt đối giữa hành lang ngang (`24`) và trục dọc (`24`) để tạo cảm giác chui sâu xuống cơ thể (`fleshdescend1–3`, `aorta1–2`, `capilar`) |
| **Biên phòng (`Border`)** | `Passable: 25 (42.4%)`, `Solid: 34 (57.6%)` | `Passable: 1 (1.1%)`, `Solid: 91 (98.9%)` | RG dùng `Border: Passable` rộng rãi cho không gian ngoài trời thoáng đãng; M1 đóng kín `Border: Solid` tạo cảm giác ngột ngạt nội thể |

### 2.2. Hình Học Lối Chơi (Non-Shelter Rooms — Loại Trừ Shelter Box 98% Solid)

> **Lưu ý quan trọng**: Shelter box (`48×35`) có `solidRatio = 94–99%`, làm méo số trung bình toàn vùng nếu không tách riêng. Bảng dưới đây đo riêng **phòng gameplay thật** (`54` phòng RGN loại 4 shelter + `RGN_Background`, và `84` phòng M1 loại 8 shelter):

| Chỉ số hình học (Non-Shelter) | Rain Garden (`n = 54`) | Metastasis (`n = 84`) | Chuẩn áp dụng khi dựng phòng |
|---|---|---|---|
| **`Solid%`** `p25 / med / mean / p75` | `27.9% / 49.2% / 48.2% / 64.6%` | `41.1% / 59.7% / 57.7% / 72.2%` | **Khoảng ngọt (Sweet spot)**: `30–50%` solid cho biome mở thoáng; `50–70%` solid cho hang/nội thất ngột ngạt. Tránh `<15%` (rỗng) hoặc `>80%` (trừ hầm kín) |
| **`Air%`** `p25 / med / mean / p75` | `33.1% / 48.2% / 50.6% / 69.7%` | `25.2% / 37.0% / 41.5% / 55.6%` | Chừa ít nhất `35–55%` không gian không khí ở phòng thường để Slugcat có quỹ đạo nhảy/ném giáo |
| **`WallBehind` trên ô Air** (flag `6`, L2 backing) `p25 / med / mean / p75` | `15.7% / 36.4% / 37.1% / 49.6%` | `39.2% / 54.6% / 52.4% / 64.4%` | **Bí quyết chống phòng phẳng**: phủ tường hậu L2 lên `35–55%` diện tích Air (cả vùng mở lẫn kín), KHÔNG phủ `0%` cũng KHÔNG bít kín `100%` trừ shelter |
| **Slopes / 1,000 tiles** `p25 / med / mean / p75 / max` | **`1.79 / 4.72 / 7.16 / 10.43 / 31.09`** | **`0.00 / 0.00 / 1.28 / 1.55 / 11.31`** | **Khác biệt lớn nhất về kỹ thuật**: RG vát cạnh hình học L1 cực đều (~`8–15` slope/phòng đơn, max `81` ở `rgn_b20`); M1 hầu như không dùng slope L1 mà phá góc vuông bằng prop hữu cơ/mô thịt (xem Mục 4) |
| **One-way Floors / 1,000 tiles** `med / mean / p75` | `1.53 / 2.42 / 3.06` | `2.78 / 3.39 / 4.20` | ~`3–15` ô platform một chiều mỗi màn hình để kết nối tầng mà không chắn tầm nhìn/đường rơi |
| **Poles (V+H beams) / 1,000 tiles** `p25 / med / mean / p75` | `15.5 / 28.9 / 31.6 / 45.4` | `15.4 / 25.7 / 28.1 / 38.7` | **Hằng số bất biến đáng kinh ngạc**: cả 2 biome đối lập đều hội tụ quanh **`25–32` ô pole / 1,000 tiles** (~`45–55` ô pole trên 1 màn hình `48×35`)! |
| **Room Exits / phòng** `p25 / med / mean / max` | `2 / 2 / 2.31 / 5` | `2 / 3 / 2.76 / 6` | Trung bình `2–3` lối nối phòng; phòng hub đạt `4–5` lối |
| **Creature Dens / phòng** `p25 / med / mean / max` | `0 / 0 / 0.73 / 3` | **`1 / 3 / 3.24 / 11`** | M1 đặt mật độ hang quái gấp **4.4×** RG, khiến mọi hành lang đều đầy rủi ro phục kích |
| **Shortcut Entrances / phòng** `p25 / med / mean / max` | `2 / 6 / 6.76 / 18` | `6 / 13 / 13.98 / 40` | Đường ống nội bộ (shortcut pipes) giúp cả người chơi lẫn quái di chuyển đa tuyến, phá vỡ hành lang 1 chiều |
| **Phòng có nước (`waterLevel >= 0`)** | `16/59` (`27.1%`), độ sâu nước `med 17.1%` chiều cao phòng (`7` phòng bật `waterInFront`), `3` phòng có `waterfall` | `21/92` (`22.8%`), độ sâu nước `med 19.0%` (`6` phòng bật `waterInFront`, `14` phòng dùng `LethalWater` axit) | Tỷ lệ `22–28%` phòng có nước tạo nhịp thay đổi di chuyển mà không làm chậm mạch game |

### 2.3. Phân Bố Pixel Độ Sâu L1 / L2 / L3 / Sky / Sunlit (Đo Từ Toàn Bộ 151 Ảnh `_1.png`)

Giải mã trực tiếp kênh Red/Green của ảnh level PNG (`depth = (R - 1) % 30`: `0–9 = L1`, `10–19 = L2`, `20–29 = L3`; `RGB(255,255,255) = Sky`; `R ∈ 91..180 = Sunlit`; `G > 0 = EffectColor`):

| Lớp độ sâu thị giác (`_1.png`) | Rain Garden (`n = 59`) `p25 / med / mean / p75` | Metastasis (`n = 92`) `p25 / med / mean / p75` | Khung chuẩn theo Archetype phòng |
|---|---|---|---|
| **Sky / Negative Space** | `0% / 1.1% / 11.2% / 13.9%` *(vista đạt `19–64%`)* | `0.1% / 0.8% / 7.2% / 9.9%` *(abyss đạt `29–66%`)* | **Vista mở**: `20–55%` Sky · **Hành lang bán mở**: `5–20%` · **Nội thất kín**: `0–3%` |
| **Layer 1 (`depth 0–9`)** | `48.1% / 74.1% / 66.4% / 85.1%` | `62.1% / 81.6% / 76.7% / 92.8%` | Mỏ neo hình khối chính; phòng đẹp cân bằng nhất (`rgn_b09`, `rgn_a14`, `M1_heartpath`, `M1_lab`) giữ L1 ở **`40–55%`** |
| **Layer 2 (`depth 10–19`)** | `7.9% / 11.5% / 13.2% / 16.5%` *(top `23–34.5%`)* | `5.2% / 10.6% / 12.4% / 18.3%` *(top `22–43.3%`)* | **Ngưỡng tối thiểu tạo chiều sâu**: `>= 10%` L2; phòng kiến trúc cầu kỳ đạt **`18–35%` L2** |
| **Layer 3 (`depth 20–29`)** | `3.1% / 5.3% / 9.2% / 11.9%` *(top `22–43.4%`)* | `0.5% / 2.2% / 3.7% / 5.9%` *(top `11–17.8%`)* | RG đẩy mạnh L3 (`mean 9.2%`) để dựng công trình xa trong sương; M1 giữ L3 thấp (`3.7%`) để khóa tầm nhìn ngột ngạt, chỉ mở L3 (`12–18%`) ở phòng chủ đạo (`M1_heartpath`, `M1_trash1`) |
| **Sunlit Pixels (`R > 90`)** | `1.7% / 8.7% / 13.4% / 19.7%` *(max `62.5%`)* | `0.7% / 4.9% / 5.7% / 9.5%` *(max `15.7%`)* | Nắng chiếu xiên `15–40%` diện tích tạo chiều khối cho kiến trúc ngoài trời; giữ `<10%` cho phòng kinh dị |
| **Palette Color Bands `0 / 1 / 2` (mean)** | `48.8% / 34.0% / 5.9%` | `49.7% / 30.6% / 12.5%` | **Tỷ lệ 50 : 30 : 10** giữa màu nền chính (Band 0), màu vật liệu phụ (Band 1), và điểm nhấn vật liệu (Band 2 — M1 dùng Band 2 gấp đôi RG cho mảng thịt/máu tương phản!) |

---

## 3. Công Thức Khí Quyển `_settings.txt` Thực Chiến (Copyable Recipes)

### 3.1. Thống Kê Hiệu Ứng & PlacedObjects Cốt Lõi

| Thành phần `_settings.txt` | Rain Garden (`n = 58` base, resolved template) | Metastasis (`n = 91` base) | Metastasis Saint (`n = 90`) |
|---|---|---|---|
| **Templates** | `rgn_settingstemplate_inside` (`33`), default `outside` (`24`), explicit `outside` (`1`) | `m1_settingstemplate` (`87`), `NONE` (`3`), `m1saint` (`1`) | `m1saint_settingstemplate` + override từng phòng |
| **`CeilingDrips / Clouds / Grime` (med)** | `0.50` (inside) / `0.011` (outside) · `Clouds: 0.01` (max `0.173`) · `Grime: 0.30` | `CeilingDrips: 0` · `Clouds: 0` · `Grime: 0` (sạch tuyệt đối để màu đỏ thịt sắc nét!) | `CeilingDrips: 0` · `Clouds: 0` · `Grime: 0` · `WetTerrain: OFF` |
| **`EffectColorA / B` phổ biến** | Template: `A: 0`, `B: 3` + override bằng `ModifyEffectColorA/B` RGB tùy phòng | **`A: 4` (`69` phòng), `B: 18` (`80` phòng)** — đỏ gắt + xanh lân tinh bệnh hoạn | `A: 4/18`, **`B: 21`** — lạnh băng |
| **Effects / phòng (`med / mean / max`)** | `1 / 2.69 / 10` | `4 / 4.10 / 10` | `3–5` (thêm `Moth`, tắt bớt `Flies/HeatWave`) |
| **Top Effects (+ median strength)** | `PaletteEffCol` (`31`, `1.0`), `Contrast` (`21`, `0.054`), `ModifyEffectColorB` (`11`), `HeavyRain` (`11`, `0.025`), `SilenceWater` (`10`, `0.609`), `ModifyEffectColorA` (`9`), `Bloom` (`7`, `0.109`), `WaterViscosity` (`6`, `0.087`), `Brightness` (`6`, `0.054`), `HeavyRainFlux` (`6`, `1.0`), `GardenView` (`5`, `1.0`), `ReflectiveWater` (`4`) | **`Flies` (`57`, `0.152`), `Contrast` (`55`), `HeatWave` (`54`, `0.12`), `LightBurn` (`53`, `0.109`), `PWMalfunction` (`52`, `0.109`), `Darkness` (`35`)**, `SilenceWater` (`19`, `1.0`), `SkyBloom` (`19`, `0.5`), `DirtyWater` (`15`, `1.0`), `LethalWater` (`14`, `1.0`) | `LightBurn` (`65`, `0.141`), `Contrast` (`53`), **`Moth` (`36`, `0.174`)**, `Darkness` (`35`), `PWMalfunction` (`27`), `HeatWave` (`22`), `Flies` (`18`, giảm 3×) |
| **PlacedObjects / phòng (`med / mean / max`)** | `6 / 8.05 / 26` | **`26 / 27.89 / 72`** | tương đương (trừ mycelia giảm mạnh) |
| **Top PlacedObjects** | `CustomDecal` (`140`), `LightSource` (`46`), `AdvancedShader` (`40`), `LightBeam` (`30`), `Pinwheel` (`14`), `DangleFruit` (`13`), `BounceRect` (`12`), `PercussionRect` (`10`), `PlacedWind` (`9`), `LanternOnStick` (`9`), `InsectGroup` (`8`), `Geyser` (`8`) | **`LightSource` (`1,431`!)**, **`CustomWallMycelia` (`658`)**, `SteamPipe` (`144`), `FreeformDecalOrSprite` (`65`, `57` là `Futile_White`), `ColouredLightSource` (`54`), `XyloWorm` (`40`), `ShortcutColor` (`37`), `LightBeam` (`24`), `WallSteamer` (`12`), `AirPocket` (`12`) | `LightSource` (`1,321`), `CustomWallMycelia` (`88` — giảm **87%**!) |

---

### 3.2. Sáu Công Thức `_settings.txt` Copy-Paste Đã Kiểm Chứng

#### Công thức 1: Rain Garden — Ngoại Cảnh Công Viên Mưa Sáng (Exterior Vista)
*Nguồn: `Rain_Garden/world/rgn/rgn_settingstemplate_outside.txt` + biến thể đồng cỏ bướm `rgn_d01_settings.txt`.*
*Lưu ý dependency: `PaletteEffCol` thuộc RegionKit; `HeavyRain`/`HeavyRainFlux`/`Bloom`/`Contrast` thuộc Vanilla/RegionKit.*

```text
DangerType: Rain
CeilingDrips: 0.01086957
RainIntensity: 1
RumbleIntensity: 1
WaveSpeed: 0.75
WaveLength: 0.5
WaveAmplitude: 0
SecondWaveLength: 0.1666667
SecondWaveAmplitude: 0
Clouds: 0.01
Grime: 0.3
BkgDroneVolume: 0.3
BkgDroneNoThreatVolume: 1
RandomItemDensity: 0.5
RandomItemSpearChance: 0.3956521
WaterReflectionAlpha: 1
Palette: 1839
EffectColorA: 0
EffectColorB: 3
Effects: HeavyRain-0.025-426-581, HeavyRainFlux-1-419-502, Bloom-0.1086956-751-583, Contrast-0.0326087-738-466, PaletteEffCol-1-821-340,
```
> **Mẹo tinh chỉnh Vista 4-cam (`rgn_d01`)**: Đổi `Palette: 1841`, `Clouds: 0.13`, `Grime: 0.24`, thêm `SkyBloom-0.174` + `WindDirection-0.576,0.989` + `InsectGroup` (`ButterflyA`) để cả khung cảnh ngập nắng, gió thổi và bướm bay.

#### Công thức 2: Rain Garden — Nội Thất Thủy Lợi Ngập Nước & Vệt Nắng Decal (Flooded Pavilion)
*Nguồn: `rgn_settingstemplate_inside.txt` + `rgn_a14_settings.txt` (phòng đàn ống nước) & `rgn_a01_settings.txt` (mặt nước phản chiếu).*

```text
Template: rgn_settingstemplate_inside
DangerType: FloodAndRain
CeilingDrips: 0.5
RainIntensity: 1
RumbleIntensity: 0.4673913
WaveSpeed: 0.5
WaveLength: 1
WaveAmplitude: 0.0001174464
SecondWaveLength: 0.1666667
SecondWaveAmplitude: 0
Clouds: 0.1621737
Grime: 0.3
WaterReflectionAlpha: 0.3152174
Palette: 1839
EffectColorA: 14
Effects: SilenceWater-0.8369565-316-99, Contrast-0.2065217-291-35, MurkyWater-1-17-85, LightBurn-0.09782609-530-525, ModifyEffectColorA-0,0.5,0.5-884-510,
PlacedObjects: LightBeam><350.9407><341.4398><-8~570~308~568~316~-7~-273~0~0.8021738~0~0~1~None~0~0, CustomDecal><342.6246><339.3442><-1~92~313~91~315~0~-370~-30~0.3043478~0.5652174~0~rgn - yellow~0.3369565~0~0~0~0.7826087~0~1~0,
AmbientSounds: OMNI><am_wat-lakeside.ogg><20><20><0.5><1, OMNI><rwtw_ambdrips_02.ogg><20><40><0.4><1,
```
> **Kỹ thuật nâng cao**: Khi muốn mặt hồ phẳng như gương thay vì đục (`rgn_a01`), thay `MurkyWater` bằng combo `SilenceWater-0.62` + `WaterViscosity-0.11` + `ReflectiveWater-0.26` (`WaterReflectionAlpha: 1`). Ở `rgn_a14`, tác giả đặt `CustomDecal` màu đơn sắc `rgn - yellow` và `rgn - orange` **trùng lên `LightBeam`** với alpha 4 góc giảm dần (`0.78 → 0.34 → 0`) để "tô" ánh nắng vàng ấm áp trực tiếp lên tường đá xanh lạnh!

#### Công thức 3: Rain Garden — Điểm Nhấn Màu Hoa/Rêu & Ánh Sáng Nhấp Nháy (Architectural Focal Room)
*Nguồn: `rgn_b19_settings.txt` & `rgn_a06_settings.txt`.*

```text
Palette: 1839
EffectColorA: 19
Effects: ModifyEffectColorA-0.9456522,0.4782609,0.5108696-20-20, ModifyEffectColorB-0.3043478,0.8478261,0.2826087-839-447, Contrast-0.08695652-323-141, Brightness-0.05434782-309-29, Desaturation-0.2717391-29-121,
PlacedObjects: LightSource><335.3755><640.5882><0.6630435~EffectColor1~-88~-53~-52~-245.3975~0~0~None~0~0, LightSource><152.6802><269.3367><1~EffectColor1~-15~6~50~86.60254~0~0~Flash~0.8043478~0, LightSource><733><263><0.8152174~EffectColor1~-4~-7~-198~138.6025~0~1~Fade~0.7065217~0,
```
> **Vì sao combo này ăn điểm**: `ModifyEffectColorA` (hồng san hô `0.95, 0.48, 0.51`) + `ModifyEffectColorB` (xanh lá non `0.30, 0.85, 0.28`) + `Desaturation-0.27` kéo nền đá lùi lại thành trung tính để cụm hoa/lá & đèn `Flash`/`Fade` nổi bật mà không chói mắt.

#### Công thức 4: Metastasis — Hành Lang Mô Thịt Sống & Hệ Đèn 2 Tầng (Core Flesh Corridor)
*Nguồn: `Metastasis/world/m1/m1_settingstemplate.txt` + `M1_spine_settings.txt` + `M1_fleshdescend1_settings.txt`.*
*Combo hiệu ứng đặc trưng nhất của cả vùng (xuất hiện ở 52–57/91 phòng): `Flies + HeatWave + LightBurn + PWMalfunction + Contrast + Darkness`.*

```text
DangerType: None
CeilingDrips: 0
RainIntensity: 0
RumbleIntensity: 0
Clouds: 0
Grime: 0
BkgDroneVolume: 0.1
BkgDroneNoThreatVolume: 1
RandomItemDensity: 0.5
RandomItemSpearChance: 0.1
WaveSpeed: 0.5
Palette: 666
EffectColorA: 4
EffectColorB: 18
Effects: LightBurn-0.1086956-20-20, Darkness-0-27-70, Contrast-0.02173913-32-121, Flies-0.1521739-35-80, HeatWave-0.1195652-34-119, PWMalfunction-0.1086956-30-30,
PlacedObjects: LightSource><471><648><0.2826087~Environment~-510~-513~82~-109.3975~0~1~None~0~0, LightSource><482><266><1~EffectColor1~-152~-180~82~-109.3975~0~0~None~0~0, LightSource><199><409><1~EffectColor2~-152~-180~82~-109.3975~0~0~None~0~0, CustomWallMycelia><481.1674><124.3179><100~50~100^100~1A0000~2F0000~E90000,
AmbientSounds: OMNI><Weird Deep Hole.wav><39><315><0.42><1, OMNI><SO_WAT-DripTap.ogg><36><391><0.45><1, OMNI><am_sub-cavetone.ogg><42><237><0.39><1, OMNI><msc-lowgroans.ogg><37><168><0.62><0.80, OMNI><so_sfx-heartbeat1.ogg><40><120><0.65><1, OMNI><SO_SFX-Celia.ogg><40><90><0.50><1,
```
> **Ghi chú RegionKit/POM**: `CustomWallMycelia` (từ RegionKit) vẽ các sợi gân máu bám tường với 3 màu HEX tăng sáng từ gốc đến ngọn (`#1A0000 → #2F0000 → #E90000`/`#FF0000`); `PWMalfunction` (Vanilla Pebbles electrical flicker) ở mức thấp (`0.10–0.16`) kết hợp `HeatWave` (`0.12`) tạo cảm giác **môi trường đang sốt, co giật và nhiễu thần kinh**!

#### Công thức 5: Metastasis — Buồng Mạch Máu & Bể Axit Tiêu Hóa (Blood / Acid Hazard Rooms)
*Nguồn: `M1_heartpath_settings.txt` (máu) và `M1_capilar_settings.txt` / `M1_duodeno_settings.txt` (axit).*

```text
# Biến thể A — Buồng Mạch Máu (M1_heartpath): giữ tường đỏ, đổi nước thành máu
Palette: 587
EffectColorA: 4
EffectColorB: 18
WaterReflectionAlpha: 0.06521739
Effects: LightBurn-0.1521739-20-20, Contrast-0.02173913-246-14, Fog-1-28-81, WaterViscosity-0.1956522-280-63, HeatWave-0.1195652-222-119, Flies-0.1630435-61-151, PWMalfunction-0.1630435-305-117, SilenceWater-1-30-30,

# Biến thể B — Bể Axit Chết Người (M1_duodeno / M1_capilar)
Palette: 588
FadePalette: 10, 0.1413043
WaterReflectionAlpha: 0
Effects: Contrast-0-20-20, Darkness-0-126-65, DirtyWater-1-32-71, LethalWater-1-30-30, SilenceWater-1-40-40,
```
> **Mẹo nước đáng sợ**: Tắt phản chiếu (`WaterReflectionAlpha: 0–0.065`), kéo `SilenceWater-1` + `WaterViscosity-0.20` + `DirtyWater-1` + `LethalWater-1` để mặt chất lỏng đặc sánh, im ắng và chết chóc (trái ngược hoàn toàn với mặt nước trong veo gợn sóng ở Rain Garden).

#### Công thức 6: Metastasis Saint — Biến Hóa Timeline "The Carcass" (Frozen Corpse)
*Nguồn: `m1saint_settingstemplate.txt` + `M1_spine_settings-saint.txt`.*

```text
Template: NONE
DangerType: Blizzard
CeilingDrips: 0
RainIntensity: 0.01086957
Grime: 0
WetTerrain: OFF
Palette: 495
EffectColorA: 18
EffectColorB: 21
Effects: Contrast-0.0326087-20-20, SkyBloom-0.4673913-30-30, Moth-0.2282609-40-40, LightBurn-0.1413043-20-20,
PlacedObjects: CustomWallMycelia><411.4609><524.4462><100~50~100^100~000000~000000~000000,
```
> **Bài học kể chuyện bằng môi trường qua timeline**: Không cần dựng lại toàn bộ 90 phòng mới — chỉ cần tạo file `*_settings-saint.txt` đổi **5 biến số cốt lõi** (`Palette: 666 → 495`, `DangerType: None → Blizzard`, `WetTerrain: OFF`, đổi `Flies → Moth`, đổi `CustomWallMycelia` từ `#FF0000 → #000000` và xóa 87% số lượng), cộng `Subregion: The Carcass` trong `properties-saint.txt` và 1 dòng `Saint : REPLACEROOM : M1_drill : M1_drillBROKEN` là cả một vùng sống động biến thành xác chết lạnh lẽo đầy ám ảnh.

---

## 4. Nghệ Thuật Phân Lớp L1/L2/L3, Đặt Decal & Xóa Bỏ "Phòng Hộp" (Visual Craft Study)

Phân tích thị giác trực tiếp 6 ảnh render tiêu biểu (`rgn_b09_1.png`, `rgn_a14_1.png`, `rgn_c01_1.png`, `M1_fleshdescend1_1.png`, `M1_heartpath_1.png`, `M1_SNecrotic_1.png`) cho thấy **hai con đường hoàn toàn khác nhau nhưng đều triệt tiêu hoàn toàn cảm giác "hộp chữ nhật" (boxiness)**:

### 4.1. Hai Con Đường Phá Vỡ "Phòng Hộp" (Anti-Boxiness Principles)

1. **Con đường Kiến Trúc – Vát Góc & Bóng Đổ (Rain Garden)**:
   - **Dùng L1 Slopes có chủ đích** (`med 4.72 / 1,000 tiles`, có phòng tới `48–81` slopes như `rgn_c01`, `rgn_b20`): mọi đáy tháp treo, trần vòm, mép dốc đều được **vát chéo 45°** (`rgn_b09_1.png` — hai khối tháp quạt hút và trụ gạch đều có đáy vát chéo thay vì góc vuông 90°).
   - **Đưa hình tròn & đường cong quy mô lớn làm hình bóng chủ đạo**:
     - `rgn_c01_1.png`: Hai **bánh tuabin tròn khổng lồ** kẹp hai bên ống khói leo dọc màu đen, nối với các quả cầu phụ bằng thanh ngang & sợi xích võng xuống trên nền trời trắng tinh — phá sạch lưới ô vuông mặc định của editor.
     - `rgn_a14_1.png`: Ba **loa kèn khổng lồ nghiêng góc bất đối xứng** + trục hộp nhạc tròn đặt giữa khung đối xứng của 2 cột cổ điển.
   - **Dây cáp võng (catenary wires) & dàn kèo xuyên qua khoảng trời trắng**: Trong `rgn_b09_1.png`, 5–6 sợi dây võng và 1 cầu dàn thép mảnh vắt ngang khoảng trời trắng giữa hai tòa tháp vừa dẫn mắt người chơi theo trục ngang, vừa tạo nhịp tương phản nét mảnh trên nền âm bản rộng.
   - **Dải bóng nắng cắt chéo (baked directional sunlight)**: Ánh sáng chiếu chéo cắt ngang mặt bánh tuabin ở `rgn_c01_1.png` chia khối tròn thành mảng sáng – tối rõ rệt, giúp kiến trúc "có trọng lượng" ngay cả khi chỉ nhìn trên bản render thô.

2. **Con đường Hữu Cơ – Xâm Thực & Phủ Khối (Metastasis)**:
   - **Nghịch lý thú vị**: Metastasis có `slopesPer1000` trung vị bằng **`0`** (`mean 1.28`), nhưng nhìn ảnh render **không hề bị vuông hộp**!
   - **Bí quyết thực sự (nhìn thấy rõ ở `M1_fleshdescend1_1.png` và `M1_heartpath_1.png`)**: Tác giả giữ khung collision L1 sạch/gãy gọn để leo trèo chính xác, nhưng **phủ đè hàng loạt prop thịt/u bướu, xương sườn cong nhọn, dải gân cơ chéo và hiệu ứng xói mòn/mô thịt** tràn ra ngoài mép khối thép vuông!
   - Ở `M1_fleshdescend1_1.png`, ta thấy nguyên khối tháp sắt vuông có lưới thông gió và khung tròn bị các khối u phồng vỡ tung vươn ngang ra khoảng trắng bên phải (`skyPct: 43.7%`) — **sự xung đột thị giác giữa hình học máy móc thẳng đứng (order) và mô ung thư chảy sệ (chaos)** chính là linh hồn của body-horror.
   - Ở `M1_heartpath_1.png`, thay vì khoét cửa sổ hình chữ nhật, tác giả để trời trắng (`skyPct: 2.1%`) chỉ lọt qua các **khe rách hình tam giác/lưỡi liềm** đằng sau mạng gân cơ và khung xương sườn đan chéo cả 3 lớp L1–L2–L3.

### 4.2. Kỷ Luật Phân Lớp L1 / L2 / L3 & Nhịp Thở Không Gian Âm (Negative Space)

Quan sát từ các phòng đạt điểm thẩm mỹ cao nhất (`rgn_b09`, `rgn_a14`, `rgn_c01`, `M1_fleshdescend1`, `M1_heartpath`):
- **L1 (`depth 0–9`, ~40–55% ở phòng đẹp)**: Là khung **silhouette** định hình đường đi. Luôn để cạnh L1 sát biên trái/phải hoặc trần/sàn tạo "cánh gà sân khấu" (như vách đen bên trái ở `rgn_b09_1.png` và `M1_fleshdescend1_1.png`, hoặc đôi cột cổ điển ở hai rìa `rgn_a14_1.png`).
- **L2 (`depth 10–19`, ~15–35%)**: Là "thịt kiến trúc" — gạch ốp, ống dẫn gấp khúc chữ S, lưới sắt, khung máy móc và tường hậu (`wallbehind` phủ `35–55%` diện tích Air). Không để L2 phẳng lì: luôn tạo mảng tường L2 **lở nham nhở** để lộ L3 hoặc trời ở sau.
- **L3 (`depth 20–29`, ~8–28% ở vista, ~2–6% ở hang kín)**: Là chiều sâu khí quyển. Ở `rgn_b09_1.png` (`L3 = 27.5%`), phần dưới chân tháp và khu nhà máy xa mờ dần vào sắc xanh sương, tạo cảm giác cả thành phố thủy lợi kéo dài vô tận phía sau.
- **Không gian âm (Negative Space) vs. Chi tiết vi mô (Micro-Detail Rhythm)**:
  - **Quy tắc 30/70**: Không bao giờ rải chi tiết dày đặc đều 100% màn hình. Trong `rgn_b09_1.png` và `M1_fleshdescend1_1.png`, mảng chi tiết siêu dày đặc (quạt, gạch, ống, u thịt) được đặt sát cạnh **khoảng trời trắng tinh hoặc khối L1 đen đặc không chi tiết**, giúp mắt người chơi có chỗ nghỉ và đọc đường nhảy trong 0.5 giây.

### 4.3. Kỷ Luật Dùng `EffectColor`, `LightSource` & `CustomDecal`

| Kỹ thuật | Cách Rain Garden làm | Cách Metastasis làm |
|---|---|---|
| **Kênh `EffectColor` (Xanh dương trong PNG)** | Rải theo **cụm rơi trọng lực** (hoa/dương xỉ chảy dọc khe nứt, tụ trên mái đón nắng, khóm hướng dương dưới chân cột ở `rgn_a14_1.png`), KHÔNG phun đều khắp tường | **Tiết chế tối đa kiểu kinh dị**: chỉ chấm những nốt mụn/ổ phát sáng rất nhỏ nằm sâu trong hốc ống (`M1_fleshdescend1_1.png`) hoặc dọc rãnh sàn tối (`M1_heartpath_1.png`) làm **mồi dẫn đường thị giác (breadcrumbs)** |
| **Hệ thống `LightSource`** | Nhẹ nhàng (`0.8` đèn/phòng, tổng `46` đèn): `67%` `EffectColor1`, `26%` `White`, kết hợp `30` `LightBeam` cho cột nắng | **Hệ đèn 2 tầng siêu dày (`15.7` đèn/phòng, tổng `1,431` đèn!)**: Tầng 1 = `347` đèn `flat=1` (`Environment`, alpha thấp `0.10–0.30`, bán kính cực lớn `500–1000px`) phủ tint không khí toàn phòng; Tầng 2 = `1,084` đèn `flat=0` (`EffectColor1` đỏ `606` + `EffectColor2` xanh/vàng `658`, alpha `0.5–1.0`, bán kính vừa) tạo các ốc đảo ánh sáng dẫn người chơi qua bóng tối |
| **Decals & Storytelling** | `140 CustomDecal`: chia 2 nhóm cực hay — **(1) Kể chuyện công viên/thủy lợi**: `rgn - scalebar` (thước đo mực nước), `rgn - doodleflowerb`, `rgn - colorsplash`, `blackrust1`, `scavmark bigsun`; **(2) Sơn ánh sáng/màu bằng decal đơn sắc**: `rgn - yellow`, `rgn - orange`, `rgn - black` kéo méo 4 đỉnh + alpha gradient đặt chồng dưới `LightBeam` (`rgn_a14`) | Ít dùng `CustomDecal` (`5` cái như `tsi_ps`, `ph`), thay bằng **`65 FreeformDecalOrSprite`** (chủ yếu `Futile_White` làm mảng sáng/mặt nạ) + **`658 CustomWallMycelia`** tạo màng gân máu sống động chuyển động theo vật lý trên tường |

### 4.4. Phá Cách Kiến Trúc Shelter — Bài Học Từ `M1_SNecrotic`

- **Chuẩn an toàn (`11/12` shelter ở cả 2 vùng)**: `48×35` (hoặc `51×38`), `1 cam`, `solidRatio = 94.3–99.1%`, `wbOnAir = 100%`, `skyPct = 0%`, `l1Pct = 97–99.9%`.
- **Ngoại lệ đỉnh cao (`M1_SNecrotic_1.png`)**: Biến shelter thành một **cảnh quan đáng nhớ** bằng cách để mở 15.6% bầu trời bên trái (`solidPct: 58.9%`), dựng một bức tường xương sườn/ngà khổng lồ cong vút ra khoảng không, phơi bày cổng tàn tích nhỏ có ký tự phát sáng bên dưới, còn nửa phải màu đen đặc tan dần thành các **đốm bào tử/mô hoại tử lơ lửng (stippled edge dissolution)**, đặt `LightBeam` rọi chéo vào miệng cửa và dùng `ShelterBhvrSpawnPosition` định vị chuẩn buồng ngủ. -> *Lời khuyên*: Giữ 80–90% shelter gọn tiêu chuẩn, nhưng hãy dành **1 shelter landmark phá cách** ở điểm ngoặt cảm xúc của vùng!

---

## 5. Nhịp Độ Vùng, Đồ Thị Kết Nối & Hệ Sinh Thái (Macro-Pacing & Ecology)

### 5.1. Bảng Chuẩn Đồ Thị Thế Giới (`world_XX.txt`)

| Chỉ số Topology | Rain Garden (`RGN`) | Metastasis (`M1`) | Quy tắc vàng rút ra |
|---|---|---|---|
| **Tổng số phòng (`ROOMS`)** | `54` | `93` *(92 connected + 1 `M1_drillBROKEN` swap)* | Vùng vừa: `45–60` phòng · Vùng đại cảnh: `80–100` phòng |
| **Số Shelter & Tỷ lệ Shelter** | `4` (`7.4%`) — `1` shelter / `13.5` phòng | `8` (`8.6%`) — `1` shelter / `11.6` phòng | **Tỷ lệ vàng**: **`7.5% – 9%`** (`1` shelter mỗi `11–14` phòng) |
| **Khoảng cách phòng → Shelter gần nhất** (`med / mean / p75 / max`) | **`3 / 3.20 / 4 / 6` hops** | **`3 / 3.10 / 4 / 8` hops** | **Hằng số nhịp độ Rain World**: median **3 phòng**, 75% phòng cách shelter **≤ 4 phòng**, tối đa **6 phòng** (chỉ mở lên `7–8` cho đoạn cao trào dead-end dẫn tới Echo như `M1_heart2 → M1_womb`) |
| **Khoảng cách Shelter ↔ Shelter gần nhất** (`min / med / mean / max`) | **`7 / 7 / 7.5 / 8` hops** | **`6 / 7 / 6.75 / 8` hops** | **Cực kỳ nhất quán ở cả 2 mod**: mỗi chặng hành trình giữa 2 shelter dài đúng **`6–8` phòng** (`median = 7`)! |
| **Bậc trung bình (`avgDegree`)** | `2.30` | `2.45` | Luôn giữ trong vùng **`2.25 – 2.55`** (đủ nhánh để chọn đường, không rối mù) |
| **Phân bố bậc đỉnh (`degHist`)** | `deg1: 8`, `deg2: 27`, `deg3: 15`, `deg4: 3`, `deg5: 1` | `deg1: 16`, `deg2: 31`, `deg3: 31`, `deg4: 13`, `deg5: 1` | **50% hành lang (deg 2)** + **28–33% ngã ba (deg 3)** + **7–15% hub lớn (deg 4–5)**; mỗi vùng có đúng **1 siêu hub bậc 5** (`RGN_A02`, `M1_cyst`) |
| **Số vòng lặp độc lập (`Cyclomatic Loops = E - V + C`)** | `9` vòng (`0.17` loop/phòng) | `23` vòng (`0.25` loop/phòng) | Tối thiểu `0.15–0.25` vòng lặp/phòng để người chơi có lối vòng tránh kẻ địch mạnh thay vì bị kẹt tuyến tính |
| **Đường kính đồ thị (`Diameter`)** | `21` hops (`RGN_S04 ↔ GATE_RGN_SB`) | `20` hops (`GATE_HC_M1 ↔ M1_womb`) | Dù M1 đông phòng gấp `1.7×` RG, đường kính vẫn giữ ở **`~20` hops** nhờ độ kết nối ngang (`23` vòng lặp) dày hơn! |
| **Phòng đặt Landmark / Thưởng khám phá** | Echo tại `RGN_A20` (nhánh cụt từ `RGN_B18`); Scav Outpost tại `RGN_B16` (sát `RGN_S02`); `2 SWARMROOM` (`RGN_A01`, `RGN_A26`) | Echo tại `M1_womb` (điểm xa shelter nhất — `8` hops sau chuỗi `M1_heartpath → M1_heart1 → M1_heart2`); CustomPearl `M1_Pearl` tại `M1_spine` (nhánh cao nhìn ra trời từ `M1_tower`) | Đặt **Echo / Pearl / Token** ở nhánh cụt cao trào (độ cao cực đại hoặc chiều sâu cực đại), đặt **Shelter** cách Gate `2–3` hops (`GATE_SU_RGN → RGN_B08 → RGN_A10 → RGN_S04`; `GATE_HC_M1 → M1_drill → M1_drill2 → M1_SHowl`; `GATE_M1_GW → M1_trash → M1_trash1 → M1_shelter → M1_SNecrotic`) |

### 5.2. Mẫu Thiết Kế Sinh Thái & Spawns (`CREATURES` & `Properties.txt`)

1. **Rain Garden — Hệ sinh thái điều phối tinh tế & Leo thang theo `LINEAGE`**:
   - **Tỷ lệ spawn**: `30` dòng direct + `15` dòng `LINEAGE` + `1` `OFFSCREEN`.
   - **Hệ loài bản địa công viên nước**: `SeaLeech` (`10`), `Cicada` (`10`), `Scavenger` (`8`), `SmallNeedleWorm`/`BigNeedleWorm` (`6`), `Salamander` (`3` + `3` lineage), `Eggbug` (`3`), `DropBug` (`2`), `Snail` (`2`), `Hazer` (`2`). Các loài nguy hiểm hơn (`Centipede`, `Centiwing`, `CyanLizard`, `RedLizard`) bị giấu sau cơ chế **`LINEAGE`** (chỉ leo thang khi người chơi săn giết nhiều, như `LINEAGE : RGN_C01 : 4 : SmallCentipede-0.3, Centipede-0`).
   - **Vi điều chỉnh hành vi AI bằng `Room_Attr` (`51/54` phòng!)**:
     - `Overseer-Avoid` trên `31` phòng (nhưng vẫn giữ `playerGuideOverseerSpawnChance: 0.2`), `Snail-Avoid`/`Forbidden` trên `31` phòng để giữ ốc sên ở đúng các bể nước thấp (`Snail-Like` ở `6` phòng wet), `Cicada-Like` ở các phòng rộng thoáng (`RGN_A04`, `RGN_A15`), `Salamander-Like` ở bể ngập (`RGN_B07`, `RGN_C02`).
     - Thiết lập màu môi trường nhất quán trong `Properties.txt`: `kelpColor: 0.3, 0.9, 0.9`, `waterColorOverride: 0.2, 0.6, 0.7`, `cloudsStart: 100`, `cloudsEnd: 398`, `pupSpawnChance: 0.1`.

2. **Metastasis — Áp lực săn mồi trực diện & Kể chuyện qua sinh vật**:
   - **Tỷ lệ spawn**: `71` dòng direct, `0` `LINEAGE` — hiểm nguy hiện diện ngay từ chu kỳ đầu!
   - **Hệ loài hang tối & ký sinh**: `Blue` (`19`), `White` (`17`), `Black` (`15`), `BigSpider` (`14`), `SmallCentipede` (`16`), `Centipede` (`9`), `Pink` (`8`), `DropBug` (`6`), `Salamander` (`5`), `Daddy` (`2` ở lõi `M1_heartpath`), kết hợp sinh vật mod đặc thù (`Tailfly: 17`, `WaterBlob: 16`, `ChoirLizard`).
   - **Kể chuyện qua bộ lọc Slugcat**: Tăng độ khó cho Hunter/Artificer/Spearmaster (`7` dòng `(Spear, Artificer, Red)` nâng cấp `Blue → White`), và **giảm/đổi sinh vật ở Saint** (`4` dòng `(Saint)`, ví dụ `(Saint)M1_heartpath` thay `Daddy` thành `Pink` — biểu thị khối Rot/Daddy đã chết khi cơ thể đóng băng).
   - **Thủ thuật `Room_Attr` cho phòng Set-Piece**: Chỉ viết đúng `1` dòng `Room_Attr` nhưng **cấm toàn bộ sinh vật (`-Forbidden`) trong `M1_drill`**, biến phòng mũi khoan ngay sát cổng `GATE_HC_M1` thành một màn giới thiệu môi trường thuần túy, không bị quái phá vỡ trải nghiệm đầu tiên!
   - **Màu Corruption tùy biến trong `Properties.txt`**: `corruptionEffectColor: 1, 0, 0` và `corruptionEyeColor: 1, 0, 0` (chuyển Rot/Daddy từ xanh dương sang **đỏ máu** khớp tuyệt đối với `palette666`!).

---

## 6. Kho Tài Nguyên Tùy Chỉnh (Custom Asset Inventory)

| Hạng mục | Rain Garden (`Rain_Garden/`) | Metastasis (`Metastasis/`) |
|---|---|---|
| **Palettes (`palettes/`)** | `4` (`palette1839..1842.png`) | `4` (`palette495, 587, 588, 666.png`) |
| **Custom Decals (`decals/`)** | `17` (`rgn - biggrungea/b`, `black`, `yellow`, `orange`, `colorsplash`, `confetti`, `doodleflowera/b`, `greentag`, `purpletag`, `scalebar`, `harzards`, `logo`, `sleepcat`, `trumpets`, `burger`) | `6` (`DANGER`, `HC`, `M1`, `PS`, `TSI_PS`, `fetus_detrax`) |
| **Illustrations & Scenes** | `17` illustrations (`Garden_Sky`, `cloud_bowl*`, `rgn_1/2_*sky`, `turbine_bg`, `whispy_clouds`, `title_rgn`, `safari_rgn`) + `scenes/landscape - rgn/` (`4` parallax layers + flat) | `3` illustrations (`safari_m1`, `title_m1`, `title_m1_shadow`) + `scenes/Landscape - M1/` (`6` parallax layers + flat) |
| **Custom Sprites / Atlases** | `10` sprites (`closegrass`, `hugeturbine2*`, `lensflare`, `softglow`, `toyboat`, `headlight`, `fanb2`) + `13` atlases (`Pinwheel`, `BambooFountain`, `Fan30/60/90Deg`, `WeatherControl`, `CitizenMask`) + `regionkit/sprites/billowingsteam` | `10` assets cho sinh vật tùy chỉnh `ChoirLizard` (`Head0..3`, `Eyes0..3`, atlas) |
| **Shaders & Bundles** | `shaders/LevelColorAlpha.shader`, `assetbundle/rfroomdarken` | *(dùng thuần Vanilla + RegionKit shaders)* |
| **Music & SFX** | `6` threat stems (`RGN.txt`) + `6` songs (`Droplets`, `ELSE RGN`, `Metallic Birdhouses`, `Rain Garden`, `Screaming Mechanism`, `Wistful Reminiscence`) + `5` wav percussion (`ChimeImpact*`, `XyloImpactA`, `Drum1`) + `2` turbine ambient ogg | `8` threat stems (`M1.txt`: `beat/bass/driver/fear/hit/noise/vascular/woosh`) + `12` songs (`Autolysis`, `Cinder March`, `Exanimate`, `Flecho`, `HellishGrowl`, `Intravasation`, `Languid Haze`, `MALIGNANT`, `Metaplasia`, `Overgrown`, `Raw`, `Roar`) |
| **Lore / Text / Unlocks** | `world/rgn/echoConv.txt`, `DisplayName.txt`, `MetaProperties.txt` | `text_eng/echoConv_M1.txt`, `M1_spine.txt` (`CustomPearls.txt`: `M1_Pearl` màu `#72edcd`/`#c2f0e4`), `text_spa/echoConv_M1.txt`, `CustomUnlocks.txt` (`M1TOKEN : Cavitation`) |

---

## 7. Checklist Thiết Kế Thực Hành Cho Region Mới

Khi thiết kế một vùng hoặc phòng mới bằng `rained-mcp` / Rained + DevTools, hãy đối chiếu 8 tiêu chuẩn đã kiểm chứng từ hai kiệt tác này:

1. **Khóa bộ 1 Core Palette + 2–3 Sub-Palette**: Tuyệt đối không để `black (2,0) = #000000` (hãy pha tint lạnh `#021422` hoặc ấm/tím `#200619`); dùng `FadePalette` (`0.25–0.65`) chuyển sắc giữa các khu vực và đổi mỗi màu nước (như `666 → 587`) cho khu vực đặc biệt.
2. **Giữ chuẩn kích thước & bố cục camera**: `~45–55%` phòng 1-cam (`48×35`), `~20–37%` phòng 2-cam (`100×35` hoặc `48×75`), chỉ dành `10–30%` cho phòng 3–4+ cam tại các hub/vista/set-piece.
3. **Đạt tỷ lệ không gian chuẩn ở phòng gameplay (non-shelter)**:
   - `Solid`: `30–50%` (ngoài trời) hoặc `50–68%` (hang kín).
   - `WallBehind` (L2 trên Air): `35–55%`.
   - `Poles`: **`25–32` ô / 1,000 tiles** (~`45–55` ô pole mỗi màn hình `48×35`).
   - `Water`: `22–28%` tổng số phòng, độ sâu trung vị `17–20%` chiều cao phòng.
4. **Chọn 1 trong 2 kỹ thuật chống "phòng hộp" (hoặc kết hợp)**:
   - *Kiến trúc sạch*: `>= 5` slopes / 1,000 tiles, hình tròn/vòm lớn, dây võng catenary cắt qua trời trắng, bóng nắng chéo.
   - *Hữu cơ xâm thực*: Phủ prop hữu cơ/xương/dây leo/xói mòn tràn mép hình hộp L1 và giữ mảng tối/trắng tương phản mạnh.
5. **Cân bằng pixel độ sâu L1 / L2 / L3 / Sky**: Tránh phòng 1 lớp phẳng — phòng chủ lực nên đạt `L1: 40–55%`, `L2: 15–30%`, `L3: 8–25%` (vista) hoặc `5–15%` (hành lang), và chừa khoảng âm (`Sky` hoặc khối tối sạch) ít nhất `15–30%` để mắt nghỉ.
6. **Xây hệ ánh sáng có phân cấp**:
   - *Biome sáng*: Dùng `LightBeam` + `CustomDecal` đơn sắc alpha gradient để "sơn" tia nắng ấm lên nền đá lạnh, kèm `PaletteEffCol` / `ModifyEffectColorA/B`.
   - *Biome tối*: Áp dụng **2-Tier Lighting Rig** (`flat=1` `Environment` bán kính lớn alpha `0.15–0.30` làm nền + cụm `flat=0` `EffectColor1/2` alpha `0.6–1.0` dẫn đường đi).
7. **Tuân thủ nhịp đồ thị Shelter & Vòng lặp**:
   - `1` shelter mỗi `11–14` phòng (`7.5–9%`).
   - Khoảng cách shelter gần nhất: **median `3` hops**, `75%` phòng **≤ `4` hops**, shelter-to-shelter **`6–8` hops** (`med 7`), cách Gate `2–3` hops.
   - `avgDegree = 2.3–2.5`, mật độ vòng lặp `0.17–0.25` loops/phòng, có `1` siêu hub bậc 5 và nhiều ngã ba bậc 3–4.
8. **Chăm chút âm thanh nền & hành vi AI theo từng phòng**: Ghép ít nhất 2–6 `AmbientSounds` tạo bản sắc âm thanh ngay khi tắt nhạc, dùng `Room_Attr` điều hướng loài vật về đúng môi trường (và cấm quái ở phòng set-piece mở đầu như `M1_drill`), đồng thời đầu tư `1` shelter phá cách (như `M1_SNecrotic`) và nhánh cụt cao trào cho Echo/Pearl.
