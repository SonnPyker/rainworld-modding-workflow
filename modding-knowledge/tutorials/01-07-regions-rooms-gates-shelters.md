# Rain World Modding Tutorials (01–07): Regions, Rooms, Gates & Shelters (Watcher Update v1.10+ / v1.11.8)

> **Nguồn tài liệu**: Trích xuất & xác minh trực tiếp từ phụ đề + keyframes của 7 video đầu tiên trong series **Rain World Modding Tutorials (Working Watcher Update)** của **LudoCrypt** (YouTube Playlist: `PLOpeR3bQUKEJIGBJ3TATHBLmNvZwyYioT`), đồng thời đối chiếu trực tiếp cú pháp và hành vi với file game cài đặt thực tế **Rain World `v1.11.8` (The Watcher Update)**.
>
> **Phạm vi tài liệu**: Toàn bộ quy trình xây dựng một Region Mod từ con số 0 — tạo mod & đăng ký Region (`01`), thêm Room mới vào Region tùy chỉnh (`02`), chèn Room mới vào Region vanilla (`03`), chỉnh sửa Room vanilla (`04`), tạo Karma Gate liên vùng (`05`), tạo Shelter (`06`), và xử lý lỗi treo game vòng lặp vô hạn khi load Shelter (`07`).

---

## Mục lục & Tổng quan 7 Video

| # | Video & YouTube ID | Nội dung cốt lõi | File / Thư mục trọng tâm |
|---|---|---|---|
| **01** | How to setup a region mod (`af_tANdJANk`) | Tạo cấu trúc mod, `modinfo.json`, thư mục region `XX`, file map placeholder, đăng ký region qua `modify/world/regions.txt` | `modinfo.json`, `world/XX/*`, `modify/world/regions.txt` |
| **02** | How to add a room to your region (`bZAnxtobwRM`) | Tạo & render room trong Rained, copy vào `XX-rooms`, khai báo `ROOMS`, thứ tự kết nối nhiều cửa, 9 Room Tags, `BAT MIGRATION BLOCKAGES` | `world/XX-rooms/*`, `world/XX/world_xx.txt` |
| **03** | How to add a room to a pre-existing region (`2_wmM-s4WH8`) | Chèn room mới vào region vanilla (VD: Chimney Canopy `CC`) bằng quy tắc đặt tên double-prefix và block `[MERGE]` | `world/cc-rooms/*`, `modify/world/cc/world_cc.txt` |
| **04** | How to edit a pre-existing room (`Z-de4CZPqoM`) | Tra cứu Interactive Map, đăng ký Region Lease (`Connections`), sửa project room vanilla (`CC_C04`), chèn kết nối đúng chỉ số vào `[MERGE]` | `world/cc-rooms/cc_c04.*`, `modify/world/cc/world_cc.txt` |
| **05** | How to add a gate to your region (`t1_JnDUNtaY`) | Dùng `dryGATE_Template.txt`, đặt tên `GATE_<A>_<B>`, cấu hình Karma trong `locks.txt`, khai báo đối xứng `: GATE` + `DISCONNECTED` ở cả 2 region | `world/gates/*`, `modify/world/gates/locks.txt`, `world_cc.txt`, `world_xx.txt` |
| **06** | How to add a shelter to your region (`nwpcTGyYTwY`) | Đặt tile `shelter gate N/E/S/W` trong Rained, nối shortcut, render `XX_S1`, gắn tag `: SHELTER` và test ngủ lưu save | `world/XX-rooms/XX_S1.*`, `world/XX/world_xx.txt` |
| **07** | How to add a shelter to your region (Addendum) (`7GZ84MrSAas`) | Giải phẫu thuật toán quét spawn point của Shelter theo **cột từ dưới-trái**, lỗi `while` loop chạm viền buffer vô hạn + lỗi `break` đa cửa, cách vá bằng `Invisible` / `Void1–5` | Geometry & Tile `Invisible` / `Void1`–`Void5` trong Rained |

---

## Bảng tham chiếu nhanh (Quick Reference)

### 1. Phím tắt & Thao tác Rained Level Editor (xác minh từ Rained UI)

| Phím tắt / Thao tác | Chức năng |
|---|---|
| `1` / `2` / `3` / `4` / `5` / `6` / `7` | Chuyển Edit Mode: `1` Environment, `2` Geometry, `3` Tiles, `4` Cameras, `5` Light, `6` Effects, `7` Props |
| `Ctrl+R` | **Render** level ra file game-ready (`.txt` + `_1.png`, `_2.png`, ...) |
| `Ctrl+Shift+R` | **Export geometry** (chỉ xuất file `.txt`, không render lại đồ họa PNG) |
| `Ctrl+Z` / `Ctrl+Y` | Undo / Redo |
| `Scroll wheel` hoặc `=` / `-` | Zoom In / Zoom Out |
| `Middle Mouse` hoặc `Alt+Left Mouse` | Pan (kéo vùng nhìn) |
| `Shift+Drag` (trong Geometry mode `2`) | Fill hình chữ nhật (tô wall / air theo khối) |
| `Q+Click` (trong Geometry mode `2`) | Flood fill (đổ vùng kín) |

### 2. So sánh 2 quy tắc quét cửa cực kỳ dễ nhầm (Video 02/04 vs Video 07)

| Cơ chế trong Rain World | Điểm bắt đầu | Chiều quét (Scan Order) | Ứng dụng |
|---|---|---|---|
| **Room Connections (`world_XX.txt`)** | **Góc trên-trái (Top-Left)** | **Theo hàng (Row-major)**: trái → phải, rồi xuống dòng kế tiếp (trên → dưới) | Thứ tự danh sách phòng nối sau dấu `:` trong mục `ROOMS` |
| **Shelter Spawn Finder (Video 07)** | **Góc dưới-trái (Bottom-Left)** | **Theo cột (Column-major)**: dưới → trên hết một cột, rồi dịch sang cột bên phải | Thuật toán tìm điểm tỉnh giấc của người chơi khi load phòng `: SHELTER` |

### 3. Tài nguyên & Công cụ cộng đồng được nhắc trong series

- **Rained Level Editor**: Trình tạo map hiện đại thay thế Official Downpour Editor (UI trực quan, render Drizzle nhanh).
- **Warp Menu** (Steam Workshop): Mod bắt buộc nên cài khi dev để dịch chuyển nhanh tới bất kỳ region/room nào qua menu Pause (`Esc`).
- **RegionKit** (Steam Workshop): Thư viện mod tiêu chuẩn cho custom region (hỗ trợ custom shelter doors, effects, objects...).
- **Region Lease (Google Sheets)**: `https://docs.google.com/spreadsheets/d/14wt42_ZalI5di8zpUFx3WvPWldC_L7SwIbgb_TxOpUk/edit?gid=857989762#gid=857989762` — bảng đăng ký mã 2 ký tự (tab `Acronyms`) và phòng vanilla bị chỉnh sửa (tab `Connections`) để tránh xung đột giữa các mod.
- **Rain World Interactive Map**: `https://rain-world-downpour-map.github.io/` — xem bản đồ & mã phòng toàn bộ game.
- **Official Downpour Editor** (chứa project gốc vanilla): `https://drive.google.com/drive/folders/1EBORcahYA4wdQWw2WIXkIYSOHgurzTTG`
- **Solar's Repo (`Modded-Regions-Starter-Pack`)**: `https://github.com/solaristheworstcatever/Modded-Regions-Starter-Pack/releases` — chứa project gốc vanilla, nhiều modded region và bộ **Modded Gates** (`dryGATE_Template.txt`).
- **Pastebin Templates (Video 01)**:
  - `modinfo.json`: `https://pastebin.com/raw/62i8TMvh`
  - `world_xx.txt`: `https://pastebin.com/raw/csRTe7j8`

---

## Video 01 — How to setup a region mod (`af_tANdJANk`)

### 1. Mục tiêu (Goal)
Tạo bộ khung thư mục chuẩn cho một Rain World Region Mod mới, cấu hình file nhận diện `modinfo.json`, thiết lập đầy đủ file nền tảng cho một region tùy chỉnh (`XX`), đăng ký region vào game thông qua hệ thống `modify/`, và kiểm tra region xuất hiện thành công trong game bằng **Remix** + **Warp Menu**.

### 2. Điều kiện tiên quyết (Prerequisites)
- Đã cài **Rain World** (hoạt động trên cả bản gốc không có Downpour, bản có Downpour, và bản **Watcher Update v1.10+ / v1.11.8**).
- Trình soạn thảo văn bản thuần (Notepad, Notepad++, VS Code...).
- Mod **Warp Menu** (từ Steam Workshop) để kiểm tra region đã được game đăng ký chưa.
- (Khuyên dùng nếu sẽ sử dụng tính năng RegionKit) Mod **RegionKit** tương thích phiên bản game hiện tại.
- Một file ảnh `.png` bất kỳ (kể cả ảnh trống 1x1) để làm placeholder cho `map_XX.png`.

### 3. Cấu trúc thư mục & file chính xác (Exact Directory/File Structure)
Thư mục gốc làm việc chính của modding nằm trong thư mục cài game:
```text
<SteamLibrary>\steamapps\common\Rain World\RainWorld_Data\StreamingAssets\
└── mods\
    └── YourModName\                       # Tên thư mục mod (có thể đặt tùy ý)
        ├── modinfo.json                   # Metadata & dependency của mod
        ├── modify\
        │   └── world\
        │       └── regions.txt            # Đăng ký thêm mã region vào danh sách vanilla
        └── world\
            ├── XX\                        # Thay XX bằng mã region của bạn (VD: CM)
            │   ├── displayname.txt        # Tên hiển thị của region (viết liền, KHÔNG có dấu gạch dưới)
            │   ├── map_image_XX.txt       # Placeholder rỗng để game ghi đè khi tạo map
            │   ├── map_XX.png             # Ảnh PNG placeholder (trống hoặc bất kỳ)
            │   ├── map_XX.txt             # Placeholder rỗng lưu tọa độ các phòng trên bản đồ
            │   ├── properties.txt         # Cấu hình thuộc tính region (để trống lúc mới tạo)
            │   └── world_XX.txt           # File định nghĩa rooms, links, creatures, bat blockages
            └── XX-rooms\                  # Chứa các file room đã render (.txt & _*.png), tạm để trống
```

> **Lưu ý về phân biệt hoa/thường (Case Sensitivity)**: Trên Windows, `World_XX.txt` và `world_xx.txt` đều chạy được; tuy nhiên file chính thức của game (cả vanilla lẫn Watcher `mods/watcher/world/wara/`) dùng **chữ thường** (`world_xx.txt`, `displayname.txt`, `properties.txt`, `map_xx.txt`, `map_image_xx.txt`, `map_xx.png`). Nên dùng chữ thường nhất quán để tránh lỗi trên Linux/Steam Deck/Proton.

### 4. Cú pháp mẫu chuẩn xác (Exact Syntax Examples)

#### a) `mods/YourModName/modinfo.json`
```json
{
    "id": "yourmodname",
    "name": "Your Mod Name",
    "version": "1.0.0",
    "hide_version": false,
    "authors": "Your Username",
    "description": "Description of your mod!",
    "requirements": ["regionkit"],
    "requirements_names": ["RegionKit"],
    "checksum_override_version": false,
    "tags": ["Cosmetics"]
}
```
Giải thích từng trường:
- `"id"`: Mã định danh duy nhất của mod. Để tránh trùng với mod khác, nên thêm tiền tố username (VD: `"yourname.yourmodname"`).
- `"name"`: Tên hiển thị trong menu **Remix** (được phép có khoảng trắng, chữ hoa).
- `"version"`: Phiên bản mod (VD: `"1.0.0"`).
- `"hide_version"`: `true`/`false` — có ẩn số phiên bản trong menu Remix hay không.
- `"authors"`: Tên tác giả hoặc nhóm mod.
- `"description"`: Mô tả hiển thị trong menu Remix.
- `"requirements"` & `"requirements_names"`: Mảng song song gồm `"id"` và `"name"` của các mod bắt buộc phải bật cùng (VD: RegionKit). Nếu mod chưa cần RegionKit, để `[]` cho cả hai.
- `"checksum_override_version"`: Để `false` cho mod thường (DLC chính thức như `watcher` đặt `true`).
- `"tags"`: Nhãn hiển thị khi upload Steam Workshop (không bắt buộc; VD: `["Regions"]`, `["Cosmetics"]`).

#### b) `mods/YourModName/world/XX/world_XX.txt` (Template khởi tạo)
```text
CONDITIONAL LINKS
END CONDITIONAL LINKS

ROOMS
END ROOMS

CREATURES
END CREATURES

BAT MIGRATION BLOCKAGES
END BAT MIGRATION BLOCKAGES
```

#### c) `mods/YourModName/world/XX/displayname.txt`
```text
Your Region Name
```
*(Ví dụ thực tế của tác giả: `Cinder Mill` — chỉ cần một dòng duy nhất ghi tên hiển thị của region.)*

#### d) `mods/YourModName/modify/world/regions.txt`
```text
[ADD]XX
```
> **Cực kỳ quan trọng**: **KHÔNG có dấu cách** giữa `[ADD]` và `XX`! Viết chính xác là `[ADD]XX`. Dòng này hướng dẫn hệ thống `modify` của game tự động chèn `XX` vào file gốc `StreamingAssets/world/regions.txt`.

### 5. Quy trình từng bước (Step-by-Step Workflow)
1. **Mở thư mục gốc Rain World**:
   - Mở Steam → chuột phải vào **Rain World** → **Manage** → **Browse local files**.
   - Điều hướng vào `RainWorld_Data\StreamingAssets\`. (Nên ghim/Pin thư mục này vào Quick Access vì sẽ mở thường xuyên.)
   - Mở thư mục `mods\` (tạo mới nếu chưa có).
2. **Tạo thư mục mod & `modinfo.json`**:
   - Tạo thư mục mới bên trong `mods\`, đặt tên là `YourModName`.
   - Mở Notepad, dán template `modinfo.json` và điền thông tin.
   - **Cách tìm chính xác `"id"` và `"name"` của một mod Workshop để điền vào `requirements`**:
     1. Mở trang Steam Workshop của mod đó → chuột phải chọn **Copy Page URL** → lấy chuỗi số sau `?id=<WorkshopID>`.
     2. Đi ra ngoài tới `steamapps\workshop\content\312520\` (`312520` là Steam AppID của Rain World).
     3. Tìm và mở thư mục trùng `<WorkshopID>` → mở file `modinfo.json` bên trong → lấy chính xác 2 giá trị `"id"` và `"name"`.
   - Khi lưu `modinfo.json` từ Notepad: chọn **Save as type: `All Files (*.*)`**, gõ tên `modinfo.json` → **Save** (tránh bị lưu thành `modinfo.json.txt`).
3. **Chọn mã Region (Acronym) không trùng lặp**:
   - Mỗi region có một mã định danh riêng (VD: Industrial Complex = `HI`, Chimney Canopy = `CC`).
   - Tra cứu bảng **Region Lease** (tab `Acronyms`) để chọn mã chưa ai dùng trước khi phát hành Workshop (khi mới tập có thể dùng tạm `XX`).
4. **Tạo cấu trúc `world\XX\` và `world\XX-rooms\`**:
   - Trong `mods\YourModName\`, tạo thư mục `world\`.
   - Bên trong `world\`, tạo 2 thư mục: `XX\` và `XX-rooms\` (tạm để trống `XX-rooms\`).
   - Bên trong `world\XX\`, tạo đủ **6 file**:
     1. `world_XX.txt` — dán template 4 block (`CONDITIONAL LINKS`, `ROOMS`, `CREATURES`, `BAT MIGRATION BLOCKAGES`).
     2. `displayname.txt` — gõ tên hiển thị của region.
     3. `properties.txt` — để trống.
     4. `map_XX.txt` — để trống.
     5. `map_image_XX.txt` — để trống.
     6. `map_XX.png` — lưu một file PNG bất kỳ/trống.
   - **Tại sao phải tạo sẵn 3 file map rỗng (`map_XX.txt`, `map_image_XX.txt`, `map_XX.png`) ngay từ đầu?**: Khi bạn chỉnh/tạo bản đồ (Map) bằng DevTools về sau, game sẽ tìm 3 file này; nếu không tồn tại sẵn trong thư mục mod, game sẽ lưu mặc định vào `StreamingAssets\world\XX\` (thư mục gốc của game) thay vì ghi đè vào thư mục mod của bạn!
5. **Đăng ký Region qua `modify\`**:
   - Quay lại `mods\YourModName\`, tạo đường dẫn `modify\world\`.
   - Tạo file `regions.txt` bên trong `modify\world\` với nội dung `[ADD]XX`.
6. **Kiểm tra trong game**:
   - Mở Rain World → vào menu **Remix**.
   - Tìm `Your Mod Name` trong danh sách, tích bật mod của bạn cùng với **Warp Menu** → nhấn **Apply**.
   - Vào một file save bất kỳ (VD: Monk) → nhấn `Esc` để mở menu Pause.
   - Ở góc trên-trái (**Warp Menu**), mở danh sách region → tìm `Your Region Name`.
   - Nhấn nút **`GET FANCY`** ở góc dưới-phải để chuyển đổi giữa chế độ hiển thị tên đầy đủ và mã viết tắt (VD: `XX`) nhằm xác nhận region đã đăng ký thành công.

### 6. Lưu ý bản Watcher Update (v1.10+ / v1.11.8 Specifics)
- **Tương thích hoàn toàn**: Toàn bộ cấu trúc `mods/<Mod>/modinfo.json`, `world/<XX>/`, `world/<XX>-rooms/` và `modify/world/regions.txt` với `[ADD]<CODE>` **vẫn hoạt động nguyên vẹn trên Watcher `v1.11.8`** (chính DLC `mods/watcher/` cũng dùng y hệt cấu trúc này).
- **Hỗ trợ mã Region 4 ký tự**: Trong Watcher `v1.10+`, chính DLC The Watcher sử dụng mã **4 ký tự** trong `mods/watcher/modify/world/regions.txt` (VD: `[ADD]WARA`, `[ADD]WVWA`, `[ADD]WORA`). Tuy nhiên, với mod cộng đồng tương thích rộng với Downpour/Region Lease và các tool cũ, **mã 2 ký tự** vẫn là chuẩn an toàn nhất.
- **Trường `"priorities"` trong `modinfo.json`**: Được dùng trong Watcher (`"priorities": ["moreslugcats"]`) để ép thứ tự load mod sau một mod/DLC cụ thể khi có xung đột file `modify/`.
- **Phiên bản RegionKit & Warp Menu**: Trên Watcher `v1.10+`, **bắt buộc dùng bản RegionKit và Warp Menu đã cập nhật cho Watcher**. Nếu chưa cài bản RegionKit tương thích Watcher, hãy để `"requirements": []` và `"requirements_names": []` trong lúc dựng khung region thuần dữ liệu.

### 7. Lỗi thường gặp & Cách khắc phục (Common Pitfalls & Troubleshooting)
- **Mod không xuất hiện trong menu Remix**: Do Notepad tự thêm đuôi `.txt` tạo thành `modinfo.json.txt` (khi Windows đang ẩn phần mở rộng file), hoặc lỗi cú pháp JSON (thiếu dấu phẩy, thừa dấu phẩy cuối dòng, ngoặc kép sai). Hãy bật *File name extensions* trong File Explorer và kiểm tra JSON.
- **Region không hiện trong Warp Menu**:
  - Viết sai `[ADD] XX` (có dấu cách) thay vì `[ADD]XX`.
  - Đặt nhầm `regions.txt` vào `world/regions.txt` thay vì `modify/world/regions.txt`.
  - Quên nhấn **Apply** sau khi tích bật mod trong Remix.
- **Tên file sai `display_name.txt`**: Game yêu cầu chính xác là `displayname.txt` (không dấu gạch dưới).
- **Quên tạo sẵn 3 file `map_XX.*`**: Khi xuất map về sau, dữ liệu bị văng sang `StreamingAssets\world\XX\` khiến đóng gói mod bị thiếu bản đồ.

---

## Video 02 — How to add a room to your region (`bZAnxtobwRM`)

### 1. Mục tiêu (Goal)
Tạo một phòng (room) tối thiểu trong Rained Level Editor, đặt tên đúng chuẩn `<XX>_<RoomName>`, render ra file `.txt` + `_*.png`, đưa vào `world/XX-rooms/`, đăng ký vào `world_XX.txt`, hiểu rõ quy tắc sắp xếp thứ tự nhiều lối vào (entrances), toàn bộ **9 Room Tags** của game, và cơ chế chặn dơi `BAT MIGRATION BLOCKAGES`.

### 2. Điều kiện tiên quyết (Prerequisites)
- Đã hoàn thành **Video 01** (region `XX` đã hiện trong Warp Menu).
- Đã cài **Rained Level Editor** (khuyên dùng thay cho Official Editor vì UI tốt hơn nhiều).

### 3. Cấu trúc thư mục & file chính xác (Exact Directory/File Structure)
```text
mods\YourModName\
└── world\
    ├── XX\
    │   └── world_XX.txt          # Khai báo room dưới mục ROOMS (và BAT MIGRATION BLOCKAGES nếu cần)
    └── XX-rooms\
        ├── XX_ROOM.txt           # File geometry & metadata của phòng do Rained render
        ├── XX_ROOM_1.png         # Ảnh render của Camera 1 (nếu có nhiều camera: _2.png, _3.png...)
        └── ...
```

### 4. Cú pháp mẫu chuẩn xác (Exact Syntax Examples)

#### a) Phòng có 1 cửa duy nhất (chưa nối đi đâu)
```text
ROOMS
XX_ROOM : DISCONNECTED
END ROOMS
```
*(Chú ý khoảng trắng hai bên dấu hai chấm: ` : `.)*

#### b) Phòng có nhiều cửa & nối 2 phòng với nhau (2 chiều bắt buộc!)
Giả sử `XX_ROOM` có **3 cửa** (cửa số 1 nối sang `XX_ROOM2`, cửa 2 và 3 chưa nối), còn `XX_ROOM2` có **1 cửa** nối ngược về `XX_ROOM`:
```text
ROOMS
XX_ROOM : XX_ROOM2, DISCONNECTED, DISCONNECTED
XX_ROOM2 : XX_ROOM
END ROOMS
```
> **Quy tắc bắt buộc**:
> 1. Số lượng phần tử cách nhau bởi dấu phẩy `, ` sau dấu `:` **PHẢI khớp chính xác** với tổng số `Room Entrance` trong file geometry của phòng đó!
> 2. Liên kết giữa 2 phòng phải **đối xứng hai chiều** (`A` trỏ sang `B` và `B` trỏ ngược lại `A`).

#### c) Gắn Tag cho phòng (cú pháp `: <TAG>` sau danh sách kết nối)
```text
ROOMS
XX_ROOM : DISCONNECTED : PERF_HEAVY
XX_S01 : XX_ROOM : SHELTER
XX_B01 : XX_ROOM, XX_A02 : SWARMROOM
END ROOMS
```

#### Bảng đầy đủ 9 Room Tags (xác minh từ Video 02 & `StreamingAssets` v1.11.8)

| Room Tag | Chức năng | Yêu cầu / Ghi chú |
|---|---|---|
| `SHELTER` | Đánh dấu phòng là Shelter (phòng trú ẩn lưu save qua cycle) | Cần thiết kế geometry/tile shelter phù hợp (xem Video 06–07) |
| `ANCIENTSHELTER` | Shelter cổ bị hư hại / hoạt động kiểu Outer Expanse (một số cửa/hiệu ứng riêng) | Yêu cầu Downpour (More Slugcats) |
| `GATE` | Đánh dấu phòng là Karma Gate chuyển tiếp giữa 2 region | Cần khai báo ở cả 2 region + `locks.txt` (xem Video 05) |
| `SWARMROOM` | Đánh dấu phòng spawn bầy Batflies | Ảnh hưởng bởi các thông số `batsPerActiveSwarmRoom` trong `properties.txt` |
| `PERF_HEAVY` | Báo hiệu phòng nặng hiệu năng (game tối ưu quản lý bộ nhớ / unload ưu tiên) | Dùng đúng `PERF_HEAVY` có dấu gạch dưới |
| `SCAVOUTPOST` | Đánh dấu phòng là trạm thu phí Scavenger Toll / Outpost | Kết hợp đặt đối tượng Scavenger Outpost trong DevTools |
| `SCAVTRADER` | Đánh dấu phòng có thương nhân Scavenger Merchant | Kết hợp đặt đối tượng Scavenger Treasury / Trader |
| `NOTRACKERS` | Cấm lưu vật phẩm quan trọng (key items) trong phòng này khi bật Key Item Tracking | Dùng cho phòng không an toàn/tạm thời |
| `ARENA` | Giữ các sinh vật nằm yên trong hang (den) cho đến khi bị kích hoạt bởi `HRGuard` | Yêu cầu Downpour (cơ chế Rubicon / `HR`) |

#### d) Chặn dơi bay vào phòng (`BAT MIGRATION BLOCKAGES`)
```text
BAT MIGRATION BLOCKAGES
XX_ROOM
END BAT MIGRATION BLOCKAGES
```
Bất kỳ phòng nào liệt kê trong block này sẽ ngăn Batflies di cư từ các phòng nối kề sang phòng đó.

### 5. Quy trình từng bước (Step-by-Step Workflow)
1. **Tạo phòng tối thiểu trong Rained**:
   - Mở Rained, chuyển sang **Geometry Mode** (phím `2`).
   - Dựng không gian cơ bản. **Mọi phòng trong Rain World bắt buộc phải có tối thiểu 1 lối vào (Room Entrance)**:
     - Đặt một **Shortcut Entrance** (biểu tượng 3 vạch đứng / mũi tên tam giác) ở điểm nối với không gian đi lại.
     - Vẽ đường **Shortcut** (các chấm vuông) dẫn ra sát mép phòng.
     - Đặt **Room Entrance** (biểu tượng ô vuông đầu ống) ở đầu mút đường shortcut.
2. **Đặt tên phòng theo quy tắc bắt buộc (Addendum 01:38–02:16)**:
   - Lưu file project với tên bắt buộc bắt đầu bằng `<MãRegion>_` theo sau là tên phòng, ví dụ: `XX_ROOM.txt`.
   - **Nếu thiếu tiền tố `XX_`**, game sẽ **không nhận diện được phòng** thuộc region `XX`!
3. **Render phòng**:
   - Nhấn `Ctrl+R` (hoặc `File → Render`) trong Rained.
   - Mở thư mục xuất (`Levels\` của Rained), tìm cặp file đã render: `XX_ROOM.txt` và `XX_ROOM_1.png` (nếu phòng có nhiều camera thì copy đủ `_1.png`, `_2.png`, ...).
4. **Copy vào mod & khai báo `world_XX.txt`**:
   - Copy các file vừa render vào `mods\YourModName\world\XX-rooms\`.
   - Mở `mods\YourModName\world\XX\world_XX.txt`, chèn dòng `XX_ROOM : DISCONNECTED` vào giữa `ROOMS` và `END ROOMS`.
5. **Xác định đúng thứ tự khi phòng có nhiều cửa (Addendum 03:40–06:22)**:
   - Game đánh chỉ số các `Room Entrance` bằng cách quét từ **góc trên-trái (Top-Left)** của room: quét ngang từ **trái sang phải** trên từng hàng, rồi đi dần từ **trên xuống dưới**.
   - Cửa đầu tiên gặp theo thứ tự đó tương ứng với vị trí số 1 sau dấu `:`, cửa thứ hai tương ứng vị trí số 2, v.v.
   - *(Xác minh toán học với phòng vanilla `CC_C04`: 3 cửa ở `(x=2, y=0)`, `(x=1, y=110)`, `(x=53, y=112)` khớp chính xác thứ tự row-major `CC_B04, CC_D01, CC_B13`.)*
6. **Kiểm tra trong game**:
   - Lưu `world_XX.txt`, mở Rain World → load save → nhấn `Esc` mở **Warp Menu** → chọn region `XX` → bấm vào `XX_ROOM` để dịch chuyển vào phòng và kiểm tra.

### 6. Lưu ý bản Watcher Update (v1.10+ / v1.11.8 Specifics)
- Quy tắc đặt tên `<XX>_<RoomName>`, bộ file render `.txt` + `_1.png`...`_N.png`, cú pháp `ROOMS`, `BAT MIGRATION BLOCKAGES`, và 9 Room Tags hoạt động **giống hệt** trên Watcher `v1.11.8` (đã xác minh trực tiếp từ `mods/watcher/world/wara/world_wara.txt`).
- Với region 4 ký tự kiểu Watcher (VD: `WARA`), tên phòng cũng tuân theo cùng nguyên tắc tiền tố: `WARA_P01`, `WARA_S22`, v.v.
- Các tag như `ANCIENTSHELTER` và `ARENA` gắn liền với logic Downpour (`moreslugcats`); nếu mod của bạn chạy độc lập không yêu cầu Downpour, chỉ nên dùng các tag core (`SHELTER`, `GATE`, `SWARMROOM`, `PERF_HEAVY`, `SCAVOUTPOST`, `SCAVTRADER`, `NOTRACKERS`).

### 7. Lỗi thường gặp & Cách khắc phục (Common Pitfalls & Troubleshooting)
- **Phòng không xuất hiện hoặc crash khi warp vào**:
  - Quên tiền tố `XX_` trong tên phòng (VD: đặt `ROOM1` thay vì `XX_ROOM1`).
  - Copy nhầm file **project** (`.rw` hoặc `.txt` chưa render trong `LevelEditorProjects\`) thay vì file **đã render** (`.txt` + `_1.png` trong `Levels\`).
  - Phòng chưa có bất kỳ `Room Entrance` nào (mọi phòng phải có ít nhất 1 cửa).
- **Đi vào ống này lại chui ra phòng khác / đứng kẹt trong ống**:
  - Đánh nhầm thứ tự cửa (không quét theo Top-Left, trái → phải, trên → dưới).
  - Số lượng mục trong dòng `world_XX.txt` không khớp số lượng `Room Entrance` thực tế trong phòng.
  - Quên khai báo liên kết chiều ngược lại ở phòng đích.
- **Thiếu màn hình đen ở camera thứ 2 trở đi**: Quên copy các file `XX_ROOM_2.png`, `XX_ROOM_3.png` vào `XX-rooms\`.

---

## Video 03 — How to add a room to a pre-existing region (`2_wmM-s4WH8`)

### 1. Mục tiêu (Goal)
Thêm một phòng mới do bạn tự tạo vào một **region có sẵn (vanilla hoặc DLC)** — minh họa bằng **Chimney Canopy (`CC`)** — mà không ghi đè phá hỏng toàn bộ file `world_cc.txt` gốc, sử dụng cơ chế `[MERGE]` trong thư mục `modify/`.

### 2. Điều kiện tiên quyết (Prerequisites)
- Đã có sẵn mod hoạt động (Video 01) và biết tạo/render phòng trong Rained (Video 02).
- Biết chính xác mã region mục tiêu muốn thêm phòng (VD: Chimney Canopy = `CC`).

### 3. Cấu trúc thư mục & file chính xác (Exact Directory/File Structure)
```text
mods\YourModName\
├── modify\
│   └── world\
│       └── CC\                   # PHẢI nằm trong modify\world\, KHÔNG phải world\CC\!
│           └── world_CC.txt      # Chứa block [MERGE] ... [ENDMERGE]
└── world\
    └── cc-rooms\                 # Chứa file phòng mới thêm vào Chimney Canopy
        ├── CC_XX_A01.txt
        └── CC_XX_A01_1.png
```
> **Cảnh báo cực kỳ quan trọng**: File `world_CC.txt` để chỉnh sửa region vanilla **BẮT BUỘC** phải nằm trong `modify\world\CC\world_CC.txt`. Nếu bạn đặt nhầm vào `world\CC\world_CC.txt`, mod sẽ **GHI ĐÈ TOÀN BỘ** file gốc của Chimney Canopy làm mất sạch mọi phòng vanilla!

### 4. Cú pháp mẫu chuẩn xác (Exact Syntax Examples)

#### Quy tắc đặt tên phòng tránh xung đột (Double Prefix)
```text
<TargetRegion>_<YourRegion>_<RoomID>
```
- Ví dụ: Thêm phòng vào `CC` cho mod region `XX` → đặt tên `CC_XX_A01` (thay vì `CC_A01` hay `CC_C04` dễ trùng với phòng vanilla hoặc mod khác).

#### `mods/YourModName/modify/world/CC/world_CC.txt`
```text
[MERGE]
ROOMS
CC_XX_A01 : DISCONNECTED
END ROOMS
[ENDMERGE]
```
*(Chú ý: `[ENDMERGE]` viết liền, KHÔNG có dấu cách!)*

### 5. Quy trình từng bước (Step-by-Step Workflow)
1. **Tạo & đặt tên phòng trong Rained**:
   - Tạo phòng (có ít nhất 1 `Room Entrance`).
   - Lưu với tên dạng double-prefix `<TargetRegion>_<YourRegion>_<RoomID>` (VD: `CC_XX_A01`) để bảo đảm vừa bắt đầu bằng `CC_` (bắt buộc để game nhận thuộc region `CC`) vừa không bao giờ trùng tên với phòng vanilla hay mod khác.
   - Render (`Ctrl+R`) để lấy `CC_XX_A01.txt` và `CC_XX_A01_1.png`.
2. **Đưa file phòng vào `world\cc-rooms\`**:
   - Trong `mods\YourModName\world\`, tạo thư mục `cc-rooms\` (thay `cc` bằng mã region đích).
   - Copy `CC_XX_A01.txt` và `CC_XX_A01_1.png` vào đó.
3. **Tạo file merge trong `modify\world\CC\`**:
   - Đi vào `mods\YourModName\modify\world\` (kiểm tra kỹ chắc chắn đang ở trong `modify\`, không phải `world\`).
   - Tạo thư mục `CC\`, bên trong tạo file `world_CC.txt`.
   - Mở `world_CC.txt`, viết block `[MERGE]` ... `[ENDMERGE]`, bên trong đặt block `ROOMS` ... `END ROOMS` y như một file `world` bình thường và thêm dòng `CC_XX_A01 : DISCONNECTED`.
4. **Kiểm tra trong game**:
   - Mở Rain World → load save → nhấn `Esc` mở **Warp Menu** → chọn **Chimney Canopy (`CC`)** → tìm và dịch chuyển tới `CC_XX_A01`.

### 6. Lưu ý bản Watcher Update (v1.10+ / v1.11.8 Specifics)
- Cơ chế `world/<region>-rooms/` kết hợp `modify/world/<region>/world_<region>.txt` dùng `[MERGE]` / `[ENDMERGE]` **hoạt động hoàn toàn chuẩn trên Watcher `v1.11.8`**.
- **Lưu ý đặc thù Watcher với 5 region vanilla (`CC`, `HI`, `LF`, `SH`, `SU`)**:
  - Chính DLC The Watcher sử dụng `mods/watcher/modify/world/<cc|hi|lf|sh|su>/world_<xx>.txt` để ẩn (`Watcher : HIDEROOM : ...`) và thay thế (`Watcher : EXCLUSIVEROOM : ...`, hậu tố `W` như `CC_A06W`, `CC_B10W`, `CC_SUMP03W`) nhiều phòng vanilla trong chiến dịch Watcher.
  - Quy tắc double-prefix (`CC_XX_A01`) giúp tránh hoàn toàn xung đột với cả phòng vanilla, Downpour lẫn biến thể `*W` của Watcher.

### 7. Lỗi thường gặp & Cách khắc phục (Common Pitfalls & Troubleshooting)
- **Chimney Canopy mất hết các phòng gốc / game crash khi vào CC**: Đặt nhầm `world_CC.txt` vào `mods\YourModName\world\CC\` thay vì `mods\YourModName\modify\world\CC\`.
- **Viết sai `[END MERGE]` (có dấu cách)**: Cú pháp đúng là `[ENDMERGE]` viết liền.
- **Đặt tên phòng là `XX_A01` rồi nhét vào `cc-rooms\`**: Không hợp lệ — phòng nằm trong region `CC` bắt buộc phải mở đầu bằng `CC_` (nên dùng `CC_XX_A01`).

---

## Video 04 — How to edit a pre-existing room (`Z-de4CZPqoM`)

### 1. Mục tiêu (Goal)
Chỉnh sửa một phòng có sẵn của Rain World (VD: đục thêm một lối ra mới trong phòng `CC_C04` của Chimney Canopy), đăng ký tránh xung đột trên **Region Lease**, thay thế bản render của phòng đó trong mod, và cập nhật danh sách kết nối của phòng trong `modify/world/CC/world_CC.txt` để nối liền mạch tới phòng mới `CC_XX_A01` tạo ở Video 03.

### 2. Điều kiện tiên quyết (Prerequisites)
- Đã hoàn thành **Video 03** (đã có `CC_XX_A01` trong `world/cc-rooms/` và `modify/world/CC/world_CC.txt`).
- Đã tải bộ project gốc các phòng vanilla từ **Official Downpour Editor** hoặc **Solar's Repo (`Modded-Regions-Starter-Pack`)** để mở sửa trong Rained.
- Có trình duyệt để tra cứu **Rain World Interactive Map** và **Region Lease**.

### 3. Cấu trúc thư mục & file chính xác (Exact Directory/File Structure)
```text
mods\YourModName\
├── modify\
│   └── world\
│       └── CC\
│           └── world_CC.txt       # Merge cả phòng mới CC_XX_A01 và dòng mới của CC_C04
└── world\
    └── cc-rooms\
        ├── CC_C04.txt             # Bản render đã chỉnh sửa của phòng vanilla CC_C04
        ├── CC_C04_1.png           # (và _2.png, _3.png... nếu phòng gốc có nhiều camera!)
        ├── CC_XX_A01.txt
        └── CC_XX_A01_1.png
```

### 4. Cú pháp mẫu chuẩn xác (Exact Syntax Examples)

#### Bước đối chiếu dòng gốc trong `StreamingAssets/world/cc/world_cc.txt`
```text
CC_C04 : CC_B04, CC_D01, CC_B13
```
*(Phòng `CC_C04` gốc có 3 cửa theo thứ tự từ trên-xuống-dưới, trái-sang-phải: cửa 1 trên cùng → `CC_B04`, cửa 2 dưới-trái → `CC_D01`, cửa 3 dưới-phải → `CC_B13`.)*

#### Kết quả sau khi thêm 1 cửa mới ở phía trên-phải của `CC_C04` (trở thành cửa số 2!) trong `mods/YourModName/modify/world/CC/world_CC.txt`
```text
[MERGE]
ROOMS
CC_XX_A01 : CC_C04
CC_C04 : CC_B04, CC_XX_A01, CC_D01, CC_B13
END ROOMS
[ENDMERGE]
```
> **Cơ chế `[MERGE]` với phòng đã tồn tại**: Khi tên một phòng vanilla (`CC_C04`) xuất hiện lại bên trong `[MERGE]` → `ROOMS`, game sẽ **thay thế nguyên dòng kết nối cũ** của phòng đó bằng dòng mới của bạn. Vì vậy bạn **PHẢI giữ lại đầy đủ tất cả các kết nối vanilla cũ** (`CC_B04`, `CC_D01`, `CC_B13`) và chèn phòng mới vào **đúng chỉ số vị trí** tương ứng với vị trí cửa vừa đục!

### 5. Quy trình từng bước (Step-by-Step Workflow)
1. **Chọn phòng vanilla cần sửa**:
   - Mở **Rain World Interactive Map**, chọn region (VD: Chimney Canopy) và tìm phòng phù hợp để tách nhánh (VD: `CC_C04`).
2. **Kiểm tra & Đăng ký trên Region Lease (tab `Connections`)**:
   - Mở bảng **Region Lease**, chuyển sang tab **`Connections`** ở thanh dưới cùng.
   - Cuộn tới khu vực region mục tiêu (VD: `Chimney Canopy`) để kiểm tra xem phòng `CC_C04` đã bị mod nào khác chiếm sửa chưa.
   - Nếu chưa có ai dùng (và bạn có quyền edit sheet), điền một hàng mới theo mẫu:
     - Cột Room: `CC_C04`
     - Cột Type: `New Connection`
     - Cột Mod: `Your Mod Name`
     - Cột Author: `Your Username`
3. **Mở & chỉnh sửa project phòng vanilla trong Rained**:
   - Tải project gốc từ Official Downpour Editor hoặc Solar's Repo, mở `CC_C04.txt` trong Rained.
   - Chuyển sang Geometry Mode (`2`), đặt thêm `Shortcut Entrance` → vẽ đường `Shortcut` → đặt `Room Entrance` tại vị trí mong muốn (trong video là góc trên-phải của phòng `CC_C04`).
   - **Lưu bằng `Save As` sang thư mục làm việc riêng — TUYỆT ĐỐI không ghi đè lên bản project vanilla gốc** để luôn giữ bản sao sạch.
   - Nhấn `Ctrl+R` để render ra toàn bộ `CC_C04.txt` và các ảnh `CC_C04_*.png`.
4. **Copy bản render vào mod**:
   - Copy các file vừa render (`CC_C04.txt` và toàn bộ `CC_C04_*.png`) vào `mods\YourModName\world\cc-rooms\`. (Bất kỳ file nào đặt trùng tên trong `world/<xx>-rooms/` của mod sẽ tự động ghi đè file cùng tên của vanilla.)
5. **Cập nhật kết nối trong `modify\world\CC\world_CC.txt`**:
   - Mở file gốc `RainWorld_Data\StreamingAssets\world\cc\world_cc.txt`, tìm dòng của `CC_C04` (`CC_C04 : CC_B04, CC_D01, CC_B13`) và copy lại.
   - Dán dòng đó vào mục `ROOMS` bên trong `[MERGE]` của `mods\YourModName\modify\world\CC\world_CC.txt`.
   - Quét phòng `CC_C04` trong Rained theo thứ tự **trên-xuống-dưới, trái-sang-phải** để xác định chỉ số của cửa mới:
     - Cửa trên đỉnh `(x=2, y=0)` là số 1 (`CC_B04`).
     - Cửa mới đục ở trên-phải `(x=53, y=21)` cao hơn 2 cửa dưới nên là **số 2** → chèn `CC_XX_A01` vào vị trí thứ 2: `CC_C04 : CC_B04, CC_XX_A01, CC_D01, CC_B13`.
   - Đồng thời cập nhật dòng `CC_XX_A01` từ `DISCONNECTED` thành nối ngược lại `CC_C04`: `CC_XX_A01 : CC_C04`.
6. **Kiểm tra trong game**:
   - Mở Rain World → load save → dùng **Warp Menu** dịch chuyển tới `CC` → `CC_C04`.
   - Chui vào đường ống mới đục → xác nhận đi xuyên qua được sang phòng `CC_XX_A01` và quay ngược lại bình thường.

### 6. Lưu ý bản Watcher Update (v1.10+ / v1.11.8 Specifics)
- **Kiểm tra trước cả Downpour (`moreslugcats`) VÀ Watcher (`watcher`)**:
  - Trước khi copy dòng gốc từ `StreamingAssets\world\<xx>\world_<xx>.txt`, hãy kiểm tra thêm:
    - `StreamingAssets\mods\moreslugcats\modify\world\<xx>\world_<xx>.txt`
    - `StreamingAssets\mods\watcher\modify\world\<xx>\world_<xx>.txt`
  - Nếu Downpour hoặc Watcher đã sửa phòng đó (hoặc dùng `HIDEROOM` ẩn phòng đó trong chiến dịch Watcher, như `CC_A06`, `CC_C09`, `CC_S04`, `CC_H01` ở Chimney Canopy), việc bạn chọn một phòng không bị Watcher ẩn (như `CC_C04`) sẽ an toàn hơn rất nhiều!
- **Thứ tự ưu tiên load (`priorities`)**: Nếu mod bạn sửa phòng đã từng bị Downpour hoặc Watcher chỉnh sửa, hãy khai báo `"priorities": ["moreslugcats", "watcher"]` trong `modinfo.json` hoặc cân nhắc dùng `CONDITIONAL LINKS` (xem Video 10) thay vì ghi đè thẳng mục `ROOMS` để tránh phá vỡ chiến dịch của DLC.

### 7. Lỗi thường gặp & Cách khắc phục (Common Pitfalls & Troubleshooting)
- **Mất hết các cửa cũ của phòng vanilla**: Chỉ viết `CC_C04 : CC_XX_A01` trong `[MERGE]` mà quên copy lại các kết nối gốc `CC_B04, CC_D01, CC_B13`.
- **Chui vào cửa cũ lại bị đẩy sang phòng mới (hoặc ngược lại)**: Chèn `CC_XX_A01` vào cuối danh sách thay vì đếm đúng vị trí quét từ trên-xuống-dưới, trái-sang-phải.
- **Màn hình phòng sửa bị lỗi đồ họa ở camera khác**: Phòng vanilla có nhiều camera (VD: `CC_C04` có tới 3–4 camera: `_1.png`, `_2.png`, `_3.png`, ...), chỉ copy mỗi `_1.png` mà quên các camera còn lại.
- **Ghi đè nhầm file project gốc**: Luôn `Save As` sang thư mục project riêng của mod trước khi sửa.

---

## Video 05 — How to add a gate to your region (`t1_JnDUNtaY`)

### 1. Mục tiêu (Goal)
Tạo một phòng **Karma Gate** (cổng liên vùng) từ template chuẩn, đặt tên đúng quy ước `GATE_<RegionA>_<RegionB>`, đưa file render vào `world/gates/`, thiết lập yêu cầu Karma hai chiều trong `modify/world/gates/locks.txt`, và kết nối Gate vào **cả hai** file `world_<RegionA>.txt` và `world_<RegionB>.txt` để người chơi có thể đi bộ từ bản đồ gốc sang region tùy chỉnh `XX` của bạn.

### 2. Điều kiện tiên quyết (Prerequisites)
- Đã hoàn thành **Videos 01–04** (đã có region `XX` chứa `XX_ROOM`, và phòng trung gian `CC_XX_A01` nối với `CC_C04` bên Chimney Canopy).
- Đã cập nhật phòng `CC_XX_A01` có thêm cửa thứ 2 để dẫn vào Gate (tổng 2 cửa: cửa 1 → `CC_C04`, cửa 2 → `GATE_XX_CC`).
- Đã tải **Solar's Repo (`Modded-Regions-Starter-Pack`)** để lấy template cổng `Modded Gates\dryGATE_Template.txt` (hoặc copy từ một phòng gate gốc trong Official Downpour Editor).

### 3. Cấu trúc thư mục & file chính xác (Exact Directory/File Structure)
```text
mods\YourModName\
├── modify\
│   └── world\
│       ├── CC\
│       │   └── world_CC.txt        # Khai báo GATE_XX_CC nối bên CC (phía XX để DISCONNECTED)
│       └── gates\
│           └── locks.txt           # Khai báo yêu cầu Karma 2 phía cho GATE_XX_CC
└── world\
    ├── gates\                      # Thư mục riêng chứa tất cả file render của Karma Gates!
    │   ├── GATE_XX_CC.txt
    │   └── GATE_XX_CC_1.png
    ├── cc-rooms\
    │   └── CC_XX_A01.*             # Đã thêm cửa thứ 2 nối tới GATE_XX_CC
    └── XX\
        └── world_XX.txt            # Khai báo GATE_XX_CC nối bên XX (phía CC để DISCONNECTED)
```

### 4. Cú pháp mẫu chuẩn xác (Exact Syntax Examples)

#### a) Quy ước đặt tên file Gate
```text
GATE_<RegionA>_<RegionB>
```
- Bắt buộc bắt đầu bằng `GATE_`, theo sau là mã 2 region nối với nhau cách nhau bằng dấu `_`.
- **Thứ tự 2 mã region trong tên KHÔNG quan trọng**: `GATE_CC_XX` hay `GATE_XX_CC` đều hợp lệ — miễn là bạn dùng **chính xác cùng một tên** ở mọi nơi (`world/gates/`, `locks.txt`, `world_CC.txt`, `world_XX.txt`).

#### b) `mods/YourModName/modify/world/gates/locks.txt`
```text
[ADD]GATE_XX_CC : 1 : 4
```
> **ĐÍNH CHÍNH CỰC QUAN TRỌNG (Addendum 02:59–04:01 trong Video 05)**:
> - **KHÔNG có dấu cách** giữa `[ADD]` và `GATE_XX_CC`.
> - Số **bên trái** (`1`) là mức Karma yêu cầu để đi qua từ **phía bên TRÁI (left side)** của phòng Gate.
> - Số **bên phải** (`4`) là mức Karma yêu cầu để đi qua từ **phía bên PHẢI (right side)** của phòng Gate.
> - Thang Karma tiêu chuẩn là từ `1` (thấp nhất) đến `5` (Karma tối đa cơ bản).
> - *(Xác minh bổ sung từ `world/gates/locks.txt` & `mods/moreslugcats/modify/world/gates/locks.txt` trong game cài đặt: có thể gắn thêm hậu tố `: SWAPMAPSYMBOL` ở cuối nếu biểu tượng Karma hiển thị trên bản đồ bị ngược trái/phải; Downpour còn hỗ trợ ký hiệu đặc biệt như `R` cho khóa Citizen ID.)*

#### c) `mods/YourModName/modify/world/CC/world_CC.txt` (Phía Chimney Canopy — vào cổng từ cửa TRÁI)
```text
[MERGE]
ROOMS
CC_XX_A01 : CC_C04, GATE_XX_CC
CC_C04 : CC_B04, CC_XX_A01, CC_D01, CC_B13
GATE_XX_CC : CC_XX_A01, DISCONNECTED : GATE
END ROOMS
[ENDMERGE]
```

#### d) `mods/YourModName/world/XX/world_XX.txt` (Phía Region `XX` — ra cổng ở cửa PHẢI)
```text
ROOMS
XX_ROOM : GATE_XX_CC, DISCONNECTED, DISCONNECTED
GATE_XX_CC : DISCONNECTED, XX_ROOM : GATE
END ROOMS
```
> **Nguyên tắc vàng của Gate Connections**:
> Một phòng Gate tiêu chuẩn có 2 cửa (trái = cửa số 1, phải = cửa số 2). Trong file `world` của **mỗi region**, cửa nối sang **region bên kia BẮT BUỘC phải ghi là `DISCONNECTED`** và dòng đó **BẮT BUỘC có tag `: GATE`**! Khi bạn kích hoạt cổng, game sẽ tự chuyển ngữ cảnh region và đổi sang đọc file `world` của region đích, nơi cửa đầu bên kia được nối với phòng thực tế.

### 5. Quy trình từng bước (Step-by-Step Workflow)
1. **Tạo phòng Gate từ template trong Rained**:
   - Mở Rained → load `LevelEditorProjects\Modded Gates\dryGATE_Template.txt` từ Solar's Repo (giữ nguyên cấu trúc 3 khoang và vị trí cửa chuẩn của Gate để cơ chế đóng mở cửa hoạt động đúng).
   - Trang trí/chỉnh sửa nhẹ tùy ý (VD: thêm tile trang trí), nhưng **không phá hỏng khung buồng khóa & kích thước cổng**.
   - `Save As` thành `GATE_XX_CC.txt` (hoặc `GATE_CC_XX.txt`), nhấn `Ctrl+R` để render.
2. **Đặt file render vào `world\gates\`**:
   - Trong `mods\YourModName\world\`, tạo thư mục `gates\` (KHÔNG bỏ vào `XX-rooms\` hay `cc-rooms\`!).
   - Copy `GATE_XX_CC.txt` và `GATE_XX_CC_1.png` vào `world\gates\`.
3. **Cấu hình Karma trong `modify\world\gates\locks.txt`**:
   - Trong `mods\YourModName\modify\world\`, tạo thư mục `gates\`, bên trong tạo file `locks.txt`.
   - Thêm dòng: `[ADD]GATE_XX_CC : <KarmaTrái> : <KarmaPhải>` (VD: `[ADD]GATE_XX_CC : 1 : 4`).
4. **Khai báo Gate bên phía Region gốc (`CC`)**:
   - Đảm bảo phòng nối (`CC_XX_A01`) đã có thêm cửa nối sang Gate và đã render lại vào `world\cc-rooms\`.
   - Mở `mods\YourModName\modify\world\CC\world_CC.txt`:
     - Nối cửa thứ 2 của `CC_XX_A01` sang `GATE_XX_CC`.
     - Thêm dòng `GATE_XX_CC : CC_XX_A01, DISCONNECTED : GATE` (vì cửa trái của Gate nối từ `CC`, còn cửa phải thuộc region `XX`).
5. **Khai báo Gate bên phía Region tùy chỉnh (`XX`)**:
   - Mở `mods\YourModName\world\XX\world_XX.txt`:
     - Nối một cửa của `XX_ROOM` sang `GATE_XX_CC`.
     - Thêm dòng `GATE_XX_CC : DISCONNECTED, XX_ROOM : GATE` (cửa trái thuộc `CC` → để `DISCONNECTED`; cửa phải thuộc `XX` → nối `XX_ROOM`).
6. **Kiểm tra trong game**:
   - Mở Rain World → load save → warp tới `CC_C04` → đi qua `CC_XX_A01` → vào `GATE_XX_CC`.
   - Kiểm tra biểu tượng Karma hiển thị hai bên cổng khớp với `locks.txt`.
   - Đứng trong khoang giữa (với mức Karma đủ) để kích hoạt cổng → chờ cổng mở cửa phía bên kia → đi ra xác nhận đã chuyển sang phòng `XX_ROOM` thuộc region `XX`.

### 6. Lưu ý bản Watcher Update (v1.10+ / v1.11.8 Specifics)
- **Karma Gate truyền thống vẫn hoạt động bình thường trên Watcher `v1.11.8`**: Tất cả region nối với thế giới vanilla/Downpour (hoặc nối giữa hai custom region bằng cổng) vẫn dùng y hệt `world/gates/`, `modify/world/gates/locks.txt` và tag `: GATE`.
- **Khác biệt của chiến dịch The Watcher**: Bản thân các region 4 ký tự của Watcher (`WARA`, `WVWA`, ...) di chuyển chủ yếu qua hệ thống **Warp/Portal** thay vì Karma Gate (thư mục `mods/watcher/world/gates/` để trống). Nếu bạn tạo cổng nối với `CC`/`HI`/`LF`/`SH`/`SU`, cổng đó sẽ hoạt động mượt trên Survivor/Monk/Hunter/Downpour; còn nếu muốn vào bằng Watcher, cần lưu ý xem phòng nối có bị Watcher ẩn bằng `HIDEROOM` không.
- **Cổng nối Region 4 ký tự**: Vẫn theo format `GATE_<CodeA>_<CodeB>` (tách bằng dấu `_`), miễn là khớp tên file và dòng trong `locks.txt` / `world_*.txt`.

### 7. Lỗi thường gặp & Cách khắc phục (Common Pitfalls & Troubleshooting)
- **Đứng trong Gate nhưng biểu tượng Karma sai hoặc không kích hoạt cổng**:
  - Quên khai báo trong `modify/world/gates/locks.txt`, hoặc viết sai tên gate (VD: file là `GATE_CC_XX` nhưng `locks.txt` viết `GATE_XX_CC`).
  - Quên tag `: GATE` ở một trong hai file `world_*.txt`.
  - Bỏ nhầm file phòng Gate vào `XX-rooms\` thay vì `world\gates\`.
- **Đi qua Gate bị crash / treo màn hình đen khi chuyển vùng**:
  - Khai báo tên phòng của region bên kia thay vì `DISCONNECTED` ở cổng bên kia (VD: viết `GATE_XX_CC : CC_XX_A01, XX_ROOM : GATE` trong `world_CC.txt` — SAI!).
  - Đặt ngược vị trí `DISCONNECTED` giữa trái và phải so với hướng đi thực tế trong phòng Gate.
- **Nhầm yêu cầu Karma hai chiều**: Ghi nhớ đính chính Video 05 — số trái = phía trái phòng Gate, số phải = phía phải phòng Gate (không phụ thuộc thứ tự 2 mã region trong tên file `GATE_A_B`!).

---

## Video 06 — How to add a shelter to your region (`nwpcTGyYTwY`)

### 1. Mục tiêu (Goal)
Thiết kế và thêm một phòng **Shelter** (phòng trú ẩn cho phép ngủ qua cycle và lưu save) vào region tùy chỉnh `XX`, sử dụng đúng các tile `shelter gate` trong Rained, nối vào `world_XX.txt` với tag `: SHELTER`, và kiểm tra ngủ/tỉnh giấc thành công trong game.

### 2. Điều kiện tiên quyết (Prerequisites)
- Đã có region `XX` và ít nhất một phòng thường (`XX_ROOM`) có sẵn một slot cửa đang `DISCONNECTED` để nối sang Shelter.
- Biết thao tác cơ bản trong **Rained Level Editor** (Geometry mode `2` & Tiles mode `3`).

### 3. Cấu trúc thư mục & file chính xác (Exact Directory/File Structure)
```text
mods\YourModName\
└── world\
    ├── XX\
    │   └── world_XX.txt          # Nối XX_ROOM <-> XX_S1 và gắn tag : SHELTER
    └── XX-rooms\
        ├── XX_S1.txt             # File geometry shelter đã render
        └── XX_S1_1.png           # Ảnh render shelter
```

### 4. Cú pháp mẫu chuẩn xác (Exact Syntax Examples)

#### `mods/YourModName/world/XX/world_XX.txt`
```text
ROOMS
XX_ROOM : GATE_XX_CC, XX_S1, DISCONNECTED
GATE_XX_CC : DISCONNECTED, XX_ROOM : GATE
XX_S1 : XX_ROOM : SHELTER
END ROOMS
```
*(Quy ước đặt tên phòng shelter cộng đồng: `<XX>_S1` hoặc `<XX>_S01`, `<XX>_S02`, ... giúp dễ nhận diện trong Warp Menu và `world_XX.txt`.)*

### 5. Quy trình từng bước (Step-by-Step Workflow)
1. **Chọn & đặt tile `shelter gate` trong Rained**:
   - Mở Rained, chuyển sang **Tiles Mode** (phím `3`).
   - Trong cửa sổ **Tile Selector** → tab **`Tiles`** → cuộn chọn danh mục **`Shelters`**.
   - Có **4 tile cửa Shelter cốt lõi** tương ứng với 4 hướng cửa mở (hướng đường ống nối vào/ra):
     - `shelter gate N` — lối ra hướng lên trên (North)
     - `shelter gate E` — lối ra hướng sang phải (East)
     - `shelter gate S` — lối ra hướng xuống dưới (South)
     - `shelter gate W` — lối ra hướng sang trái (West)
   - *(Ngoài ra bên dưới còn có các tile khoang shelter dựng sẵn kiểu vanilla: `small shelter N/W/S/E` và `medium shelter N/W/S/E`. Bạn có thể dùng chúng hoặc tự vẽ hình dáng khoang shelter sáng tạo quanh `shelter gate <dir>`!)*
   - **Tại sao nên dùng tile `shelter gate N/E/S/W`? (Addendum 01:47–02:47)**:
     - Phần cửa cơ khí đóng mở của Shelter được game render bằng sprite động (`ShelterDoor`) đè lên lớp ảnh phòng tĩnh. Các tile `shelter gate` tạo ra phần viền trống và tiếp giáp khớp chính xác giữa kiến trúc được bake vào PNG với cánh cửa động. Thiếu tile này vẫn ngủ được, nhưng phần cửa động sẽ trông lệch lạc / xuyên tường rất kỳ cục.
2. **Dựng khoang phòng & nối Shortcut trong Geometry Mode (`2`)**:
   - Chuyển sang Geometry Mode (`2`), khoét không gian khoang nằm (Air) bên trong shelter (đảm bảo khép kín bằng tường Solid — xem chi tiết lỗi nghiêm trọng ở **Video 07**!).
   - Đặt **Shortcut Entrance** (tam giác) ngay tại miệng họng của `shelter gate`, kéo đường **Shortcut** (các chấm) thẳng theo hướng cửa ra tới **Room Entrance** (ô vuông).
3. **Lưu & Render**:
   - Lưu file với tên `<XX>_S1` (hoặc `XX_S01`) → nhấn `Ctrl+R` để render ra `XX_S1.txt` và `XX_S1_1.png`.
4. **Copy vào mod & cập nhật `world_XX.txt`**:
   - Copy `XX_S1.txt` và `XX_S1_1.png` vào `mods\YourModName\world\XX-rooms\`.
   - Mở `mods\YourModName\world\XX\world_XX.txt`:
     - Thay một slot `DISCONNECTED` của `XX_ROOM` bằng `XX_S1`.
     - Thêm dòng `XX_S1 : XX_ROOM : SHELTER`.
5. **Kiểm tra trong game**:
   - Mở Rain World → load save → dùng **Warp Menu** tới `XX` → `XX_ROOM` → chui vào ống sang `XX_S1`.
   - Nạp đủ thức ăn (có thể dùng DevTools để thêm food pip nhanh khi test) → giữ nút nằm xuống để kích hoạt cửa Shelter đóng lại và chuyển sang màn hình ngủ lưu save.
   - Tiếp tục sang cycle kế tiếp → xác nhận Slugcat tỉnh giấc bình thường trong `XX_S1` và chui ra lại `XX_ROOM` không lỗi.

### 6. Lưu ý bản Watcher Update (v1.10+ / v1.11.8 Specifics)
- Toàn bộ cơ chế phòng `: SHELTER` và 4 tile `shelter gate N/E/S/W` hoạt động **hoàn toàn giống nhau** trong Watcher `v1.11.8` (đã đối chiếu `mods/watcher/world/wara/world_wara.txt`: `WARA_S22 : WARA_P09 : SHELTER`, `WARA_S23 : WARA_P05 : SHELTER`).
- Trong `properties.txt` của Watcher (và Downpour), bạn có thể chỉ định một shelter làm phòng khởi đầu chế độ Safari bằng dòng: `safariStartRoom: XX_S1`.

### 7. Lỗi thường gặp & Cách khắc phục (Common Pitfalls & Troubleshooting)
- **Vào phòng nhưng cửa không tự đóng / không ngủ được**:
  - Quên gắn tag `: SHELTER` ở cuối dòng trong `world_XX.txt`.
  - Thiếu food pip (cần đủ lượng thức ăn tối thiểu của Slugcat đang test để kích hoạt ngủ).
- **Cửa Shelter động hiển thị lệch, bị che khuất hoặc hở nền xấu**: Không đặt đúng tile `shelter gate N/E/S/W` khớp hướng miệng ống shortcut.
- **Vừa bước vào phòng kế bên (`XX_ROOM`) game đột ngột đứng hình 1–2 phút**: Dính lỗi vòng lặp vô hạn tìm spawn point của Shelter — **xem ngay Video 07 bên dưới để xử lý triệt để!**

---

## Video 07 — How to add a shelter to your region (Addendum) (`7GZ84MrSAas`)

### 1. Mục tiêu (Goal)
Hiểu tận gốc một **lỗi treo game (loading freeze) cực kỳ nghiêm trọng** của Rain World khi thiết kế các phòng Shelter phi truyền thống ("wacky shelters" — shelter hở trời kiểu Metropolis, shelter hở mặt bên công trình, hoặc shelter có nhiều cửa dùng RegionKit), nắm chính xác thuật toán tìm điểm spawn của Shelter trong mã nguồn game, và áp dụng phương pháp vá triệt để (bao gồm kỹ thuật dùng vật liệu/tile **tàng hình nhưng tính là solid**).

### 2. Điều kiện tiên quyết (Prerequisites)
- Đã hiểu cách tạo Shelter cơ bản ở **Video 06**.
- Đặc biệt quan trọng nếu bạn thiết kế:
  - Shelter không khép kín 4 phía (hở trời / hở đáy / hở mặt bên ra sát viền level).
  - Shelter có **từ 2 `Room Entrance` trở lên** (kể cả khi bạn sử dụng tính năng đặt cửa Shelter tùy chỉnh của **RegionKit**).

### 3. Giải phẫu thuật toán tìm Spawn Point của Shelter (Core Mechanics)

Ngay khi người chơi bước vào phòng Shelter — **hoặc ngay khi người chơi vừa bước vào một phòng kề bên** (lúc game preload trước phòng Shelter) — Rain World chạy thuật toán sau để tính vị trí tỉnh giấc cho Slugcat:

1. **Bước 1 — Quét tìm cửa theo CỘT từ GÓC DƯỚI-TRÁI (Column-Major Bottom-Left)**:
   - Khác hoàn toàn với thứ tự kết nối phòng trong `world_XX.txt` (quét theo hàng từ trên-trái), thuật toán Shelter bắt đầu tại góc **dưới-trái** (`x = 0, y = 0` trong hệ tọa độ dưới-lên của game).
   - Quét **đi LÊN theo từng cột** (`y` tăng dần từ dưới lên trên), hết cột mới dịch sang cột bên phải (`x + 1`).
2. **Bước 2 — Xác định hướng cửa Shelter**:
   - Khi tìm thấy vị trí miệng shortcut, game kiểm tra 4 ô liền kề (`North`, `East`, `South`, `West`) xem ô nào **không phải tường đặc (non-solid / air)**.
   - Ô không đặc đó quyết định hướng mở vào khoang của Shelter (VD: `East` nếu khoang nằm bên phải miệng ống, hoặc `North` nếu ống đâm thẳng lên trên).
3. **Bước 3 — Vòng lặp `while` dò tường theo hướng cửa**:
   - Bắt đầu từ miệng ống, game chạy vòng lặp `while`: liên tục bước từng ô theo hướng vừa tìm được cho tới khi ô kế tiếp là **Solid** (tường đặc) thì dừng.
4. **Bước 3b — Điều kiện đặc biệt riêng cho Shelter hướng LÊN (`North / Up`)**:
   - Nếu hướng cửa là đi **LÊN trên**, sau khi đụng trần Solid ở Bước 3, game chạy thêm một vòng lặp `while` bước sang **TRÁI (`Left`)** cho tới khi đụng tường Solid bên trái!
5. **Bước 4 — Vòng lặp `while` thả rơi tìm sàn (Going Down)**:
   - Từ điểm dừng ở Bước 3 (hoặc 3b), game chạy tiếp một vòng lặp `while` bước **XUỐNG DƯỚI (`Down`)** từng ô một cho tới khi ô bên dưới là **Solid** (sàn đặc). Ô ngay trên mặt sàn đó chính là vị trí spawn của người chơi!

```text
[Shelter hướng Đông (East)]          [Shelter hướng Bắc (Up / North)]
   Miệng ống ──► (East tới tường)       ┌──────────────────┐
                     │                  │ ◄── (Left tới    │
                     ▼                  │     tường trái)  │
               (Down tới sàn)           ▼         ▲        │
                    [★ Spawn]        [★ Spawn]    │ (Up tới trần)
                                               Miệng ống
```

### 4. Hai lỗi gốc gây treo game hàng phút (Root Causes)

#### Lỗi A — Viền Buffer vô hạn (Out-of-Bounds Border Repetition)
- Trong Rain World, phần bên ngoài **đường viền xanh lá (true out-of-bounds buffer border)** trong Rained được game xử lý bằng cách **lặp lại vô hạn hàng/cột ngoài cùng của buffer**.
- Nếu đường quét `while` ở Bước 3 (hướng cửa), Bước 3b (bước trái với cửa Up), hoặc Bước 4 (rơi xuống sàn) đi tới mép buffer mà **ô ở viền buffer đó là Air (không khí)**:
  - Mọi tọa độ vượt ra ngoài mép đó đều bị kẹp (clamp) về chính ô Air ở viền → **càng đi tiếp vẫn mãi là Air**!
  - Vòng lặp `while` **KHÔNG BAO GIỜ gặp ô Solid** và bị treo cứng ~1–2 phút cho đến khi chạm giới hạn ngắt khẩn cấp của game!

#### Lỗi B — Lỗi `break` trong vòng lặp đa cửa (Multi-Entrance Bug — Addendum 09:02–10:33)
- Trong mã nguồn game, sau khi xử lý xong cửa đầu tiên tìm được trong một cột, có một lệnh `break;` — **nhưng lệnh `break` này chỉ thoát khỏi vòng lặp `for` bên trong (quét dọc theo cột `y`), KHÔNG thoát khỏi vòng lặp `for` bên ngoài (quét ngang theo `x`)**!
- Hậu quả cực kỳ nghiêm trọng:
  - Nếu phòng Shelter có **N lối vào** (VD: 4 cửa), game sẽ chạy thuật toán `while` trên cho **CẢ N LỐI VÀO**, ngay cả khi những lối vào kia không phải là nơi bạn định cho ngủ, và **ngay cả khi bạn đã dùng RegionKit để chỉ định vị trí cửa Shelter khác**!
  - Nếu cả 4 lối vào đều có đường raycast chạm mép buffer Air → thời gian đứng hình tăng gấp 4 lần (có thể lên tới **4–8 phút** mỗi lần đi tới gần phòng đó!).

### 5. Cách khắc phục chính xác (Step-by-Step Fixes)

1. **Kiểm tra đường đi thuật toán cho TẤT CẢ các `Room Entrance` trong phòng Shelter**:
   - Đừng chỉ kiểm tra cửa ngủ chính — vẽ nhẩm đường quét `(Hướng cửa) → (Nếu Up thì rẽ Trái) → (Rơi Xuống)` cho **mọi lối vào** nằm trong phòng gắn tag `: SHELTER`.
   - Đảm bảo **không một tia quét nào thoát chạm vào ô Air trên viền buffer xanh lá**!
2. **Cách vá 1 — Đặt tối thiểu 1 ô Solid chặn tia quét (cho Shelter có hình học bình thường hoặc dùng RegionKit)**:
   - Chỉ cần đặt **1 ô tường Solid nhỏ** chắn đúng trên đường rơi xuống (hoặc trên đường ngang) trong phạm vi buffer của mỗi cửa bị hở, để vòng lặp `while` vanilla dừng lại ngay lập tức (sau đó RegionKit sẽ tự ghi đè vị trí cửa/spawn thực tế).
3. **Cách vá 2 — Kỹ thuật tường chắn TÀNG HÌNH (cho Shelter mở trời kiểu Metropolis / hở mặt bên)**:
   - Khi không muốn một khối tường lộ thiên làm xấu cảnh quan bầu trời mở:
     - **Cách 2a**: Vẽ 1 ô Solid bằng **Geometry Mode (`2`)**, rồi trong **Tiles Mode (`3`)** → tab **`Materials`** → tô vật liệu **`Invisible`** lên ô đó.
     - **Cách 2b**: Trong **Tiles Mode (`3`)** → tab **`Tiles`** → gõ tìm `void` → chọn danh mục **`Invisible`** → đặt một trong các tile **`Void1`, `Void2`, `Void3`, `Void4`, `Void5`** vào vị trí cần chặn (chặn trên đầu, bên trái nếu là cửa hướng Up, và bên dưới đường rơi).
   - Cả vật liệu `Invisible` và bộ tile `Void1`–`Void5` đều **hoàn toàn vô hình khi render trong game**, nhưng về mặt va chạm hình học chúng **được tính là ô Solid**, giúp ngắt vòng lặp `while` tức thì!

### 6. Lưu ý bản Watcher Update (v1.10+ / v1.11.8 Specifics)
- **Lỗi nền tảng vẫn tồn tại ở cấu trúc phòng Shelter vanilla**: Bất kể chơi Downpour hay Watcher `v1.11.8`, quy tắc lặp vô hạn biên buffer (clamped border tiles) và cách dựng shelter hở trời vẫn cần tuân thủ kiểm tra chắn Solid cho mọi đường raycast của mọi cửa trong phòng `: SHELTER`.
- Khi sử dụng `Invisible` material hoặc `Void1`–`Void5` trong **Rained v2.5.1**, hãy lưu ý rằng ô chặn đó vẫn có va chạm vật lý (solid collision) với Slugcat và sinh vật; vì vậy nên đặt ô chắn tàng hình ở vị trí cao/thấp **ngoài tầm với của người chơi** (nhưng vẫn **nằm bên trong** khung viền xanh lá buffer border của Rained!).

### 7. Lỗi thường gặp & Cách khắc phục (Common Pitfalls & Troubleshooting)
- **Đặt ô chặn Solid nằm NGOÀI đường viền buffer xanh lá**: Vô tác dụng vì game chỉ đọc lưới tile trong phạm vi phòng và lặp lại chính hàng/cột biên! Ô Solid bắt buộc phải nằm **trên hoặc bên trong** viền buffer của phòng.
- **Quên nhánh rẽ TRÁI của Shelter hướng LÊN (`Up / North`)**: Chặn trần trên cùng rồi nhưng tường bên trái phía trên vẫn mở thông ra viền trái → vòng lặp rẽ trái vẫn treo vô hạn! Phải chặn đủ cả 3 đoạn: **trần (Up)** → **vách trái (Left)** → **sàn (Down)**.
- **Chỉ sửa cửa ngủ chính mà bỏ qua các cửa phụ trong phòng đa cửa**: Do lỗi `break` chỉ thoát vòng lặp cột, **mọi cửa khác** trong cùng phòng `: SHELTER` đều kích hoạt vòng lặp `while` và đều phải được chặn an toàn.
- **Tưởng rằng cài RegionKit đặt custom shelter door là thoát lỗi**: **KHÔNG!** Mã vanilla luôn chạy trước khi RegionKit ghi đè, nên vẫn phải đặt ô Solid chặn cho mọi cửa.

---

## Phụ lục: Toàn bộ cây thư mục hoàn chỉnh sau Video 01–07

Sau khi hoàn thành cả 7 video, mod mẫu `YourModName` (tạo region `XX`, nối với Chimney Canopy `CC` qua `CC_C04` ↔ `CC_XX_A01` ↔ `GATE_XX_CC` ↔ `XX_ROOM` ↔ `XX_S1`) sẽ có cấu trúc sạch hoàn chỉnh như sau:

```text
Rain World\RainWorld_Data\StreamingAssets\mods\YourModName\
├── modinfo.json
├── modify\
│   └── world\
│       ├── regions.txt                  # [ADD]XX
│       ├── CC\
│       │   └── world_CC.txt             # [MERGE] thêm CC_XX_A01, sửa CC_C04, nối GATE_XX_CC : GATE
│       └── gates\
│           └── locks.txt                # [ADD]GATE_XX_CC : 1 : 4
└── world\
    ├── gates\
    │   ├── GATE_XX_CC.txt
    │   └── GATE_XX_CC_1.png
    ├── cc-rooms\
    │   ├── CC_C04.txt                   # Phòng vanilla đã đục thêm cửa mới
    │   ├── CC_C04_1.png                 # (+ các camera _2.png, _3.png... của CC_C04)
    │   ├── CC_XX_A01.txt                # Phòng mới chèn vào CC
    │   └── CC_XX_A01_1.png
    ├── XX\
    │   ├── displayname.txt              # Your Region Name
    │   ├── map_image_XX.txt             # (placeholder)
    │   ├── map_XX.png                   # (placeholder)
    │   ├── map_XX.txt                   # (placeholder)
    │   ├── properties.txt               # (trống hoặc thêm cấu hình về sau)
    │   └── world_XX.txt                 # XX_ROOM, GATE_XX_CC : GATE, XX_S1 : SHELTER
    └── XX-rooms\
        ├── XX_ROOM.txt
        ├── XX_ROOM_1.png
        ├── XX_S1.txt
        └── XX_S1_1.png
```
