# Rained MCP & CLI Guide — Hướng Dẫn Toàn Tập Công Cụ Thiết Kế Room & Region Bằng AI

> **Bilingual Reference (Tiếng Việt + English)** for `rained-cli` and `rained-mcp` (`d:\Game\Rain-World-AnkerGames\rained-mcp\`)
> Target environment: **Rained v2.5.1**, **Drizzle Renderer**, **Rain World v1.11+ (Downpour & Watcher compatible)**, **Node.js v24+**.

---

## 1. Tổng Quan / Overview

`rained-mcp` là bộ công cụ độc lập (zero-dependency Node.js) cung cấp đồng thời:
1. **`rained-cli`** (`bin/rained-cli.js`): Công cụ dòng lệnh có `--json` để tra cứu catalog, tạo/chỉnh sửa room `.txt` / `.rwlz`, vẽ bản đồ ASCII để kiểm tra hình học tức thì, chạy QA linter, render bằng `Rained.Console.exe` (Drizzle), và quản lý toàn bộ file region (`world_XX.txt`, `properties.txt`, `map_XX.txt`, `locks.txt`).
2. **`rained-mcp`** (`bin/rained-mcp.js`): Máy chủ **MCP JSON-RPC 2.0 qua stdio** (tự động nhận diện cả newline-delimited JSON lẫn `Content-Length`), cung cấp **24 công cụ** (gồm cả điêu khắc môi trường, vẽ LightMap Chiaroscuro và xuất ảnh Preview theo bảng màu Rain World thật) dùng chung logic với CLI để Antigravity / AI Agent tự thiết kế, kiểm lỗi, tự soi ảnh và render room Rain World trực tiếp.
3. **`lua-bridge/rained_mcp_bridge.lua`**: Script Lua tự động nạp (autoload) tùy chọn, hoàn toàn không xâm lấn (không sửa mã nguồn `rained/`), cho phép điều khiển trực tiếp cửa sổ `Rained.exe` đang mở với đầy đủ lịch sử **Ctrl+Z (Undo/Redo)**.

**Nguyên tắc an toàn / Critical Safety Rules:**
- Không bao giờ chỉnh sửa mã nguồn trong `d:\Game\Rain-World-AnkerGames\rained\` hay file nhị phân trong `d:\Game\Rain-World-AnkerGames\rained_v2.5.1_win-x64\`.
- File nguồn Rained `.txt` **bắt buộc dùng ký tự xuống dòng `\r` (CR)** (không dùng `\r\n` hay `\n`) — nếu sai, Drizzle sẽ không render props. `rained-mcp` luôn tự động xuất chuẩn `\r`.
- File nguồn `.txt` khi render bằng `Rained.Console.exe --render` **bắt buộc có file lightmap `.png` đi kèm** cùng tên (kích thước `(width * 20 + 300) x (height * 20 + 300)`, nền trắng với 2 điểm đen góc `(0,0)` và `(W-1,H-1)`). `rained-mcp` tự động tạo file `.png` hợp lệ mỗi khi tạo/lưu room.

---

## 2. Cài Đặt & Đăng Ký MCP Trong Antigravity / Setup & MCP Registration

Không cần chạy `npm install` (gói dùng 100% API chuẩn của Node.js >= 22).

### Đăng ký vào Antigravity (`mcp_config.json`)

**Khuyên dùng — Đăng ký cục bộ theo Workspace (Workspace-local plugin, không ảnh hưởng project khác):**
Đặt file cấu hình `d:\Game\Rain-World-AnkerGames\.agents\plugins\rained\mcp_config.json` **kèm file manifest** `d:\Game\Rain-World-AnkerGames\.agents\plugins\rained\plugin.json` (bắt buộc theo chuẩn plugin discovery của Antigravity, ví dụ `{"name": "rained", "description": "Rained Level Editor CLI & MCP server"}`):

```json
{
  "mcpServers": {
    "rained": {
      "command": "node",
      "args": [
        "d:/Game/Rain-World-AnkerGames/rained-mcp/bin/rained-mcp.js"
      ],
      "env": {
        "RAINED_DIR": "d:/Game/Rain-World-AnkerGames/rained_v2.5.1_win-x64"
      }
    }
  }
}
```

*(Tùy chọn toàn cục / Global opt-in: nếu muốn dùng ở mọi workspace, thêm cùng block `"rained"` vào `"mcpServers"` trong `C:\Users\aston\.gemini\config\mcp_config.json`.)*

> **Tùy chọn Drizzle Data Pack (`RAINED_DATA_DIR`):**
> - Nếu bạn đã tải gói `Data/` đầy đủ (~4 GB gồm toàn bộ tiles/props vanilla, Downpour & Watcher từ màn hình khởi động đầu tiên của Rained), thêm `"RAINED_DATA_DIR": "d:/path/to/Data"` vào mục `"env"` (hoặc tool sẽ tự đọc từ `config/preferences.json` của Rained).
> - Nếu chưa tải gói 4 GB, `rained-mcp` vẫn chạy hoàn chỉnh ở chế độ **built-in + bootstrap**: tự nạp **51 materials**, **73 tiles** từ `assets/drizzle-cast/Drought_393439_Drought Needed Init.txt`, **65 props** (rope/long/procedural + tile-as-prop), và **119 effects** chính chủ Drizzle, đồng thời tự tạo thư mục Data tạm khi gọi `Rained.Console.exe --render`.

### Biến môi trường hỗ trợ / Environment Variables

| Biến / Variable | Mặc định / Default | Mô tả / Description |
|---|---|---|
| `RAINED_DIR` | `d:\Game\Rain-World-AnkerGames\rained_v2.5.1_win-x64` | Thư mục chứa `Rained.Console.exe` và `assets/` |
| `RAINED_CONSOLE_EXE` | `<RAINED_DIR>\Rained.Console.exe` | Đường dẫn trực tiếp tới `Rained.Console.exe` |
| `RAINED_DATA_DIR` | Tự dò từ `preferences.json` hoặc `<RAINED_DIR>\Data` | Thư mục Drizzle `Data/` (`Graphics/`, `Props/`, `Levels/`, `Materials/`, `Effects/`) |
| `RAIN_WORLD_DIR` | `d:\Game\Rain-World-AnkerGames\Rain World` | Thư mục game Rain World |
| `RAINED_BRIDGE_DIR` | `<TEMP>\rained-mcp-bridge` | Thư mục hàng đợi file-queue cho Live Lua Bridge |

---

## 3. Danh Sách Đầy Đủ 24 Công Cụ MCP / Complete MCP Tool Reference

Mọi công cụ MCP đều có thể gọi trực tiếp qua `rained-mcp` hoặc qua CLI bằng `rained-cli call <toolName> --args '<json>'`.

### A. Môi trường & Catalog / Environment & Catalog

1. **`rained_env_info`**
   - *Mô tả:* Kiểm tra đường dẫn Rained, `Rained.Console.exe`, `RAINED_DATA_DIR`, số lượng tài nguyên trong catalog và trạng thái Live Bridge.
   - *Tham số:* `rainedDir?`, `dataDir?`, `bridgeDir?`
2. **`rained_catalog_categories`**
   - *Mô tả:* Liệt kê danh mục (categories/groups) của `tiles`, `props`, `effects`, hoặc `materials`.
   - *Tham số:* `kind` (**required**: `"tiles" | "props" | "effects" | "materials"`), `dataDir?`
3. **`rained_catalog_search`**
   - *Mô tả:* Tìm kiếm tiles (kèm kích thước `width x height`, `specs`, `specs2`, `layerDepth`), props, effects, materials theo từ khóa, danh mục, loại hoặc tag.
   - *Tham số:* `kind?` (`"all"|"tiles"|"props"|"effects"|"materials"`), `query?`, `category?`, `type?`, `tag?`, `limit?` (default 50), `offset?`, `dataDir?`

### B. Đọc & Trực Quan Hóa Room / Room Inspection & ASCII Visualization

4. **`rained_room_inspect`**
   - *Mô tả:* Phân tích file room nguồn Rained (`.txt` / `.rwlz`) **hoặc** file room đã render trong game (`world/XX-rooms/*.txt`). Trả về kích thước, playable bounds, cameras, water, light, thống kê từng layer, danh sách tiles/props/effects, và **chỉ số Node chính xác theo thuật toán Rain World** (Exit `0..N-1` theo thứ tự row-major trên-trái -> dưới-phải, tiếp đến Den, ScavHole, Side/Sky/Sea exits, BatHive, GarbageHole).
   - *Tham số:* `filePath` (**required**), `dataDir?`
5. **`rained_room_ascii`**
   - *Mô tả:* Vẽ bản đồ ASCII sắc nét của Layer 1, 2, 3 hoặc `"composite"` kèm thước tọa độ và bảng chú giải — giúp AI "nhìn" hình học, cột leo, lối tắt, cửa ra, ổ sinh vật mà **không tốn token đọc ảnh**. Hỗ trợ cả room nguồn Rained lẫn room game đã render!
   - *Tham số:* `filePath` (**required**), `layer?` (`1|2|3|"composite"`, default `1`), `playableOnly?` (boolean), `showCameras?` (boolean), `x?`, `y?`, `width?`, `height?`, `rulers?` (default `true`), `legend?` (default `true`), `dataDir?`

### C. Tạo & Chỉnh Sửa Room / Room Creation & Editing

6. **`rained_room_create`**
   - *Mô tả:* Tạo mới room hợp lệ định dạng Rained `.txt` (+ lightmap `.png`) hoặc `.rwlz`.
   - *Tham số:* `filePath` (**required**), `width?` (default `72`), `height?` (default `43`), `preset?` (`"empty_box"|"solid"|"air"`, default `"empty_box"`), `defaultMaterial?` (default `"Concrete"`), `tileSeed?` (`0..400`), `hasSunlight?` (default `true`), `autoCameras?` (default `true`), `bufferTiles?` (`{left, top, right, bot}`), `dataDir?`
7. **`rained_room_edit_geometry`**
   - *Mô tả:* Sửa hình học và vật thể ô (objects):
     - `set_cell`: đặt `geo`, `addObjects`, `removeObjects`, `setObjects`, `material` cho 1 ô `(x, y, layer)`.
     - `fill_rect` / `carve_rect`: tô hoặc đục hình chữ nhật `(x1, y1)..(x2, y2)` trên các `layers` (hỗ trợ `hollow: true`).
     - `add_beam`: đặt cột leo ngang (`y1 == y2`) hoặc dọc (`x1 == x2`).
     - `build_shortcut`: **công cụ cấp cao tự động tạo đường ống shortcut đúng chuẩn 100%** (tự xây khung 3x3 gạch đặc quanh `ShortcutEntrance`, mở đúng 1 ô hướng `openSide`, nối đường `ShortcutDot` vuông góc và gắn đầu cuối `entrance`, `creature_den`, `scavenger_hole`, `whack_a_mole_hole` hoặc `shortcut_entrance`).
   - *Tham số:* `filePath` (**required**), `action` (**required**: `"set_cell"|"fill_rect"|"carve_rect"|"add_beam"|"build_shortcut"`), kèm tọa độ/thuộc tính tương ứng.
   - *Giá trị `geo`:* `air` (0), `solid` (1), `slope_right_up` (2), `slope_left_up` (3), `slope_right_down` (4), `slope_left_down` (5), `platform` (6), `shortcut_entrance` (7), `glass` (9).
   - *Giá trị `objects`:* `horizontal_beam` (1), `vertical_beam` (2), `hive` (3), `shortcut` (5), `entrance` (6), `creature_den` (7), `rock` (9), `spear` (10), `crack` (11), `forbid_fly_chain` (12), `garbage_worm` (13), `waterfall` (18), `whack_a_mole_hole` (19), `worm_grass` (20), `scavenger_hole` (21).
8. **`rained_room_edit_tile`**
   - *Mô tả:* Đặt (`place`) hoặc xóa (`remove`) tile đa ô (tự quản lý `tileHead` và mọi `tileBody` trên cả layer 1 và layer 2 nếu có `specs2`).
   - *Tham số:* `filePath` (**required**), `action` (**required**: `"place"|"remove"`), `x` (**required**), `y` (**required**), `layer?` (default `1`), `tileName?` (required khi `place`), `mode?` (`"normal"|"force"|"geometry"`), `removeGeometry?`, `chainEnd?` (`[cx, cy]`), `dataDir?`
9. **`rained_room_edit_prop`**
   - *Mô tả:* Thêm (`add`) hoặc xóa (`remove`) prop (standard, soft, decal, tile-as-prop, rope tự tạo chuỗi `#points`, long, Fez Tree, Mosaic Plant).
   - *Tham số:* `filePath` (**required**), `action` (**required**: `"add"|"remove"`), `name?`, `index?`, `x?`, `y?`, `width?`, `height?`, `rotationDeg?`, `quad?`, `depthOffset?` (`0..29`), `renderOrder?`, `seed?`, `renderTime?` (`"preEffects"|"postEffects"`), `variation?`, `applyColor?`, `customDepth?`, `customColor?`, `dataDir?`
10. **`rained_room_edit_effect`**
    - *Mô tả:* Thêm (`add`), tô ma trận cường độ 0..100 trên hình chữ nhật (`paint_rect`), hoặc xóa (`remove`) hiệu ứng Drizzle.
    - *Tham số:* `filePath` (**required**), `action` (**required**: `"add"|"paint_rect"|"remove"`), `name?`, `effectIndex?`, `x1?`, `y1?`, `x2?`, `y2?`, `value?`, `fillValue?`, `layer?`, `is3D?`, `plantColor?` (`"Color1"|"Color2"|"Dead"`), `affectGradientsAndDecals?`, `seed?`, `customOptions?`, `dataDir?`
11. **`rained_room_edit_camera`**
    - *Mô tả:* Quản lý camera chuẩn Rain World (`70x40` ô = `1400x800` px): `add`, `move`, `remove`, hoặc `auto_tile` (tự động phủ kín room lớn bằng lưới camera có chồng mép hợp lý).
    - *Tham số:* `filePath` (**required**), `action` (**required**: `"add"|"move"|"remove"|"auto_tile"`), `index?`, `x?`, `y?`, `overlapX?` (default `6`), `overlapY?` (default `4`), `dataDir?`
12. **`rained_room_edit_env`**
    - *Mô tả:* Chỉnh nước (`hasWater`, `waterLevel`, `isWaterInFront`), ánh sáng (`hasSunlight`, `lightAngle`, `lightDistance`), `defaultMaterial`, `tileSeed`, `defaultMedium`, `bufferTiles`, hoặc đổi kích thước room (`resize: { width, height, anchorX, anchorY }`).
    - *Tham số:* `filePath` (**required**), kèm các trường muốn cập nhật.
13. **`rained_room_batch`**
    - *Mô tả:* Thực thi hàng loạt thao tác (`operations: [{ op: "...", ... }, ...]`) trong **một lần đọc-sửa-lưu duy nhất** — tối ưu tốc độ và ngữ cảnh khi AI thiết kế toàn bộ phòng.
    - *Danh sách `op` hỗ trợ:* `set_cell`, `fill_rect`, `carve_rect`, `add_beam`, `build_shortcut`, `place_tile`, `remove_tile`, `add_prop`, `remove_prop`, `add_effect`, `paint_effect_rect`, `remove_effect`, `add_camera`, `move_camera`, `remove_camera`, `auto_tile_cameras`, `set_water`, `set_light`, `set_properties`, `resize`.

### D. Kiểm Lỗi & Render Chính Chủ / QA Linter & Official Drizzle Rendering

14. **`rained_room_lint`**
    - *Mô tả:* Kiểm tra toàn diện chất lượng phòng: kích thước/viền playable, tồn tại file lightmap `.png`, vị trí camera, dò đường tất cả `ShortcutEntrance` (khung 3x3 đặc, cửa mở, không cụt/lặp), phát hiện `Entrance`/`CreatureDen`/`ScavengerHole` mồ côi, phát hiện `tileBody` bị đứt gốc (`detached`), kiểm tra tên material/tile/prop/effect, và **đối chiếu chéo số cửa ra với `world_XX.txt`** khi truyền `worldFile`!
    - *Tham số:* `filePath` (**required**), `worldFile?`, `roomName?`, `dataDir?`
15. **`rained_room_render`**
    - *Mô tả:* Gọi chính chủ `Rained.Console.exe --no-autoloads --data <dataDir> --render <levelPath>` để Drizzle render ra file game `<room>.txt` và các ảnh màn hình `<room>_1.png..N.png` (`1400x800`), sao chép vào `outputDir` và kiểm chứng header PNG hợp lệ.
    - *Tham số:* `levelPath` (**required**), `outputDir?`, `dataDir?`, `threads?`, `timeoutMs?` (default `120000`)

### E. Quản Lý Region / Region Management

16. **`rained_region_world_inspect`**
    - *Mô tả:* Đọc `world_XX.txt` (tương thích vanilla, Downpour/MSC, Watcher 1.10+): phòng, kết nối, shelter, gate, sinh vật/lineage, conditional links, bat migration blockages.
    - *Tham số:* `worldFile` (**required**), `roomFilter?`
17. **`rained_region_world_edit`**
    - *Mô tả:* Tạo mới (`init`) hoặc chỉnh sửa `world_XX.txt`: `upsert_room`, `remove_room`, `connect_rooms` (nối 2 chiều tự động), `add_creature` (thường hoặc `lineage: true`), `add_conditional_link` (`EXCLUSIVEROOM`, `HIDEROOM`, `REPLACEROOM` — native từ Rain World v1.10+/v1.11.8, `LINK`), `add_bat_blockage`.
    - *Tham số:* `worldFile` (**required**), `action` (**required**), và các trường theo hành động.
18. **`rained_region_validate`**
    - *Mô tả:* Kiểm tra đồ thị kết nối hai chiều trong `world_XX.txt` (trùng phòng, kết nối một chiều, phòng đích không tồn tại, tag không hợp lệ) **VÀ đối chiếu chéo số lượng entrance của từng phòng với file room thực tế trong `roomsDir`** (hỗ trợ cả file Rained `.txt`/`.rwlz` lẫn file room game đã render!).
    - *Tham số:* `worldFile` (**required**), `roomsDir?`, `dataDir?`
19. **`rained_region_file`**
    - *Mô tả:* Đọc hoặc chỉnh sửa `properties.txt` (`inspect`, `set_property`, `add_subregion`), `map_XX.txt` (`inspect`, `set_map_room`), và `gates/locks.txt` (`inspect`, `set_gate_lock` hỗ trợ `prefix: "[ADD]"`, `swapMapSymbol`, karma số hoặc `R`).
    - *Tham số:* `fileType` (**required**: `"properties"|"map"|"locks"`), `filePath` (**required**), `action` (**required**), kèm tham số hành động.

### F. Cầu Nối Trực Tiếp GUI Rained / Live Editor Bridge

20. **`rained_bridge_status`**
    - *Mô tả:* Kiểm tra xem có phiên `Rained.exe` GUI đang chạy với `rained_mcp_bridge.lua` hay không.
    - *Tham số:* `bridgeDir?`
21. **`rained_bridge_send`**
    - *Mô tả:* Gửi lệnh trực tiếp tới phiên `Rained.exe` đang mở (có Undo/Redo): `ping`, `status`, `open_level`, `new_level`, `save_level`, `set_cells`, `place_tile`, `delete_tile`, `add_camera`, `set_env`, `set_view`, `alert`.
    - *Tham số:* `command` (**required**), `args?`, `bridgeDir?`, `timeoutMs?` (default `5000`)

### G. Nghệ Thuật Môi Trường, Ánh Sáng & Xem Trước Màu Thật / Environmental Sculpting, LightMap & Palette Preview

22. **`rained_room_edit_lightmap`**
    - *Mô tả:* Vẽ ánh sáng & bóng đổ Chiaroscuro thật lên file `<room>.png` (`mode: "shadow"` = `0`, `mode: "light"` = `255`, tự động giữ 2 pixel đen góc cho Drizzle): `fill`, `rect`, `ellipse`, `sun_shaft` (tia nắng xiên), `overhang_shadow` (tự đổ bóng từ địa hình L1/L2), `dapple` (đốm nắng tán cây), `blur`. Trả về `sunlitPercent`/`shadedPercent`.
    - *Tham số:* `filePath` (**required**), `operations[]` (**required**)
23. **`rained_room_sculpt`**
    - *Mô tả:* Điêu khắc kiến trúc & tự động trang trí môi trường chống phòng hộp: `organic_terrain` (địa hình nhấp nhô + tự vát slope), `carve_arch` (vòm tròn/nhọn/phẳng), `build_pillar` (trụ nguyên/đổ gãy), `erode_edges` (bào mòn mép), `backdrop_framing` (dựng hậu cảnh L2/L3 giàu chiều sâu), `auto_dress_edges` (rải effect bám mép sàn/trần/tường/mặt nước + đổi material phong hóa), `add_hanging_rope` (dây/xích/ống võng catenary), `scatter_props` (rải prop theo độ sâu `0..29`).
    - *Tham số:* `filePath` (**required**), `operations[]` (**required**)
24. **`rained_room_preview`**
    - *Mô tả:* Áp bảng màu Rain World thật (`palette*.png` + `fadePalette` + `effectcolors.png`) lên ảnh Drizzle `<room>_1.png` để xuất ra **ảnh preview nhìn y hệt trong game**, đồng thời trả về bảng chỉ số thẩm mỹ `tasteMetrics` (`Sky%`, `L1:L2:L3`, `Sunlit%`, `C0:C1:C2`, `Vertical Thirds`) cho vòng lặp AI tự soi ảnh & tinh chỉnh.
    - *Tham số:* `renderedPngPath` (**required**), `outputPath?`, `palette?` (default `0`), `fadePalette?`, `fadeStrength?`, `effectColorA?`, `effectColorB?`, `darkness?`, `fogBoost?`

---

## 4. Tham Chiếu Nhanh Lệnh `rained-cli` / CLI Quick Reference

Đặt alias tiện lợi trong PowerShell (tùy chọn):
```powershell
function rained-cli { node "d:\Game\Rain-World-AnkerGames\rained-mcp\bin\rained-cli.js" @args }
```

| Nhóm | Lệnh CLI | Ý nghĩa |
|---|---|---|
| Hệ thống | `rained-cli env [--json]` | Xem đường dẫn Rained, số lượng catalog, trạng thái bridge |
| Hệ thống | `rained-cli tools [--json]` | Liệt kê 24 công cụ MCP |
| Hệ thống | `rained-cli call <tool> --args '<json>'` | Gọi trực tiếp bất kỳ MCP tool nào |
| Catalog | `rained-cli catalog categories <tiles\|props\|effects\|materials>` | Liệt kê nhóm tài nguyên |
| Catalog | `rained-cli catalog search [query] --kind <...> [--category <...>] [--limit N]` | Tìm kiếm tile/prop/effect/material |
| Room | `rained-cli room create <path> --width 72 --height 43 --preset empty_box` | Tạo phòng mới (`.txt` + `.png`, hoặc `.rwlz`) |
| Room | `rained-cli room inspect <path> [--json]` | Inspect metadata & Rain World node IDs |
| Room | `rained-cli room ascii <path> [--layer 1\|2\|3\|composite] [--playable-only] [--show-cameras]` | Vẽ bản đồ ASCII |
| Room | `rained-cli room geo <path> <set_cell\|fill_rect\|carve_rect\|add_beam\|build_shortcut> ...` | Sửa hình học / đường ống shortcut |
| Room | `rained-cli room tile <path> <place\|remove> --x N --y N --tile "<name>" --mode geometry` | Đặt/xóa tile |
| Room | `rained-cli room prop <path> <add\|remove> --name "<name>" --x N --y N --depth 5` | Thêm/xóa prop |
| Room | `rained-cli room effect <path> <add\|paint_rect\|remove> --name Slime ...` | Thêm/tô/xóa effect |
| Room | `rained-cli room camera <path> <add\|move\|remove\|auto_tile> ...` | Quản lý camera 70x40 |
| Room | `rained-cli room env <path> --water-level 4 --sunlight true --material Concrete` | Chỉnh nước/sáng/material |
| Room | `rained-cli room batch <path> --ops-file ops.json` | Chạy nhiều thao tác room 1 lần (gồm cả `sculpt` & `lightmap`) |
| Room | `rained-cli room lightmap <path> --ops-file light.json` | Vẽ LightMap Chiaroscuro (`sun_shaft`, `overhang_shadow`, `dapple`, `blur`) |
| Room | `rained-cli room sculpt <path> --ops-file sculpt.json` | Điêu khắc địa hình, vòm, hậu cảnh L2/L3, auto-dress effect, dây treo |
| Room | `rained-cli room lint <path> [--world world_XX.txt]` | Kiểm lỗi QA & đối chiếu exit |
| Room | `rained-cli room render <path> --out-dir ./out [--threads 4]` | Render Drizzle qua `Rained.Console.exe` |
| Room | `rained-cli room preview <room_1.png> --palette 0 [--out preview.png]` | Xuất ảnh màu thật trong game + chỉ số thẩm mỹ `tasteMetrics` |
| Region | `rained-cli region inspect <world_XX.txt> [--filter XX_A]` | Xem cấu trúc `world_XX.txt` |
| Region | `rained-cli region edit <world_XX.txt> <init\|upsert_room\|connect_rooms\|add_creature\|add_conditional_link\|add_bat_blockage> ...` | Chỉnh sửa `world_XX.txt` |
| Region | `rained-cli region validate <world_XX.txt> --rooms-dir ./xx-rooms` | Kiểm đồ thị & parity số cửa ra mọi phòng |
| Region | `rained-cli region file <properties\|map\|locks> <file> <inspect\|set_property\|add_subregion\|set_gate_lock\|set_map_room> ...` | Đọc/sửa file phụ trợ region |
| Bridge | `rained-cli bridge status` / `rained-cli bridge send <cmd> --args '<json>'` | Kiểm tra & điều khiển `Rained.exe` live |

---

## 5. Quy Trình Thiết Kế Region Có AI Hỗ Trợ / AI-Assisted Region Workflow

Dưới đây là quy trình chuẩn từ đầu đến cuối khi thiết kế một region mới (`XX`) bằng AI Agent sử dụng `rained-mcp`:

### Bước 1 — Khởi tạo thư mục & tra cứu catalog
```powershell
rained-cli env
rained-cli catalog search metal --kind tiles --limit 15
rained-cli catalog search slime --kind effects
```

### Bước 2 — Tạo phòng chính (`XX_A01`) & shelter (`XX_S01`) bằng batch
```powershell
rained-cli room create .\work\XX_A01.txt --width 72 --height 43 --preset empty_box --material Concrete
rained-cli room batch .\work\XX_A01.txt --ops '[
  {"op":"fill_rect","x1":24,"y1":28,"x2":46,"y2":28,"geo":"platform"},
  {"op":"set_cell","x":20,"y":34,"layer":1,"geo":"slope_right_up"},
  {"op":"add_beam","x1":35,"y1":14,"x2":35,"y2":34},
  {"op":"build_shortcut","entranceX":16,"entranceY":30,"openSide":"right","endpointType":"entrance","length":3},
  {"op":"build_shortcut","entranceX":55,"entranceY":30,"openSide":"left","endpointType":"entrance","length":3},
  {"op":"build_shortcut","entranceX":36,"entranceY":10,"openSide":"down","endpointType":"creature_den","length":3},
  {"op":"place_tile","tileName":"4Mosaic Square","x":20,"y":36,"layer":1,"mode":"geometry"},
  {"op":"add_prop","name":"Wire","x":35,"y":16,"width":10,"height":2,"depthOffset":5},
  {"op":"add_effect","name":"Slime","layer":"1","seed":42},
  {"op":"paint_effect_rect","effectIndex":0,"x1":16,"y1":34,"x2":54,"y2":36,"value":80},
  {"op":"set_water","hasWater":true,"waterLevel":4,"isWaterInFront":true}
]'
```

### Bước 3 — Kiểm tra trực quan bằng ASCII & đối chiếu chỉ số Node
```powershell
rained-cli room ascii .\work\XX_A01.txt --playable-only
rained-cli room inspect .\work\XX_A01.txt --json
```
Xem trường `nodes.list`: Rain World gán chỉ số **row-major (trên xuống dưới, trái sang phải)** — Exit `0` là cửa có `y` nhỏ nhất (hoặc `x` nhỏ hơn nếu cùng `y`), tiếp theo là Exit `1`, rồi mới tới Creature Den (`id = 2`) dùng cho mục `CREATURES` trong `world_XX.txt`!

### Bước 4 — Tạo & nối `world_xx.txt`, kiểm chứng parity
```powershell
rained-cli region edit .\mod\world\xx\world_xx.txt init
rained-cli region edit .\mod\world\xx\world_xx.txt upsert_room --name GATE_XX_SU --connections XX_A01,DISCONNECTED --tags GATE
rained-cli region edit .\mod\world\xx\world_xx.txt upsert_room --name XX_A01 --connections GATE_XX_SU,XX_S01
rained-cli region edit .\mod\world\xx\world_xx.txt upsert_room --name XX_S01 --connections XX_A01 --tags SHELTER
rained-cli region edit .\mod\world\xx\world_xx.txt add_creature --room XX_A01 --spawns 2-Green --slugcats White,Yellow

# Kiểm tra lỗi phòng + đối chiếu cửa ra với world_xx.txt
rained-cli room lint .\work\XX_A01.txt --world .\mod\world\xx\world_xx.txt
rained-cli region validate .\mod\world\xx\world_xx.txt --rooms-dir .\work
```

### Bước 5 — Render sang định dạng game-ready bằng Drizzle
```powershell
rained-cli room render .\work\XX_A01.txt --out-dir .\mod\world\xx-rooms
```
Kết quả trong `.\mod\world\xx-rooms\`:
- `XX_A01.txt` (file hình học/camera/nước sẵn sàng cho Rain World)
- `XX_A01_1.png` (`1400x800` px — mỗi camera tương ứng 1 ảnh `_1.png`, `_2.png`, ...)

---

## 6. Kích Hoạt Live Editor Bridge (Tùy Chọn) / Optional Live GUI Bridge

Nếu bạn muốn xem trực tiếp hoặc cho AI sửa thẳng trên cửa sổ `Rained.exe` đang mở:

```powershell
Copy-Item "d:\Game\Rain-World-AnkerGames\rained-mcp\lua-bridge\rained_mcp_bridge.lua" `
          "d:\Game\Rain-World-AnkerGames\rained_v2.5.1_win-x64\scripts\autoload\rained_mcp_bridge.lua"
```

Khởi động `Rained.exe`, sau đó thử:
```powershell
rained-cli bridge status
rained-cli bridge send ping
rained-cli bridge send open_level --args '{"filePath":"d:/path/to/XX_A01.txt"}'
rained-cli bridge send set_view --args '{"viewZoom":1.5,"workLayer":1}'
```
Mọi lệnh chỉnh sửa qua bridge (`set_cells`, `place_tile`, `delete_tile`, `add_camera`, `set_env`) đều được bọc trong `rained.history.beginChange()` / `endChange()` nên bạn luôn có thể nhấn **Ctrl+Z** trong Rained để hoàn tác.

---

## 7. Lưu Ý Kỹ Thuật & Xử Lý Lỗi / Troubleshooting

- **Lỗi `Missing companion lightmap PNG`:** Drizzle `Rained.Console.exe --render` bắt buộc có `<room>.png` nằm cạnh `<room>.txt`. Nếu bạn mở file `.txt` lấy từ nơi khác bị thiếu `.png`, chỉ cần chạy một lệnh `rained-cli room env <room>.txt` hoặc `room batch` không đổi dữ liệu để `rained-mcp` tự sinh file lightmap `.png` chuẩn kích thước.
- **Lỗi `WORLD_ENTRANCE_MISMATCH` / `ENTRANCE_PARITY_MISMATCH`:** Số ô kết nối của phòng trong `world_XX.txt` không khớp với số lượng `Room Entrance` (`OBJECT_TYPE.ENTRANCE = 6`) nối tới `ShortcutEntrance` hợp lệ bên trong file room. Dùng `rained-cli room inspect <room>` để xem chính xác danh sách `nodes.list` và sửa lại cho khớp.
- **Lỗi `INVALID_SHORTCUT`:** Một `ShortcutEntrance` chỉ hợp lệ trong Rain World khi nằm trong `playableBounds` (không nằm ở vùng viền `bufferTiles`), đủ 4 góc chéo là `Solid`, đúng 3/4 ô cạnh là `Solid`, ô mở thứ 4 là `Air` hoặc `Platform`, và phía đối diện ô mở có `ShortcutDot` (hoặc đầu cuối hợp lệ). Nên dùng `op: "build_shortcut"` thay vì đặt tay từng ô!
- **Dùng tiles/props vanilla hoặc mod trong Drizzle render:** Để Drizzle render đúng đồ họa của tiles/props nằm trong gói `Data/Graphics/` và `Data/Props/`, hãy cấu hình `RAINED_DATA_DIR` trỏ đến thư mục `Data` đã tải qua Rained.
