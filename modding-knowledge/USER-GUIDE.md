# Hướng Dẫn Sử Dụng Hệ Thống Modding Rain World (`v2.0` — Interactive Workflow)

> **Dành cho bạn (User)**: Tài liệu này tóm tắt trọn bộ những gì bạn có thể làm với hệ thống modding Rain World `v1.11.8` (Watcher DLC) trong workspace này, cách bạn và AI phối hợp qua **6 giai đoạn**, và cơ chế giúp AI **nhận biết chính xác vị trí bạn tự chỉnh trên Web Workbench hoặc trong `Rained.exe`**.

---

## 1. Bạn Có Thể Làm Những Gì Với Hệ Thống Này?

Hệ thống hỗ trợ đầy đủ **5 hướng làm mod Rain World `v1.11.8`**, từ thiết kế hình ảnh đến lập trình C# BepInEx:

| Hướng Mod | Bạn có thể tạo ra gì? | Công cụ & Template có sẵn |
| :--- | :--- | :--- |
| **1. Map Arena (1 màn hình hoặc 2×2 / đa camera)** | Đấu trường Competitive/Sandbox có chiều sâu 3 lớp L1/L2/L3, địa hình tự nhiên hoặc kiến trúc, ánh sáng Chiaroscuro, nước, hang shortcut, tự ghép thumbnail `426×240` và deploy thẳng vào game. | `rained-mcp` (33 tools), Web Workbench (`60 FPS` đổi 126 palette), Playtester giả lập Slugcat, Drizzle renderer chính thức. |
| **2. Region mới hoặc chỉnh sửa Region gốc** | Tạo nguyên vùng đất mới (`world_XX.txt`, `properties.txt`, `map_XX.txt`, `locks.txt`), thêm phòng mới/sửa phòng vanilla, nối Karma Gate, Shelter (tránh lỗi đóng băng spawn), Conditional Links, Custom Tiles, Custom DataPearls. | [`templates/region-starter/`](./templates/region-starter/modinfo.json), `rained_region_world_edit`, `rained_region_validate` (kiểm tra khớp 100% số cửa nối), bản đồ Region SVG/Canvas. |
| **3. Sinh vật & Vật phẩm tùy chỉnh (Creature / Item)** | Làm biến thể sinh vật nhẹ (CWT) hoặc sinh vật/vật phẩm mới hoàn chỉnh bằng **Fisobs `v5.1.1`** (đã build & cài sẵn trong `Rain World\RainWorld_Data\StreamingAssets\mods\fisobs\`), AI, đồ họa, Sandbox unlock. | [`templates/creature-variant-cwt-starter/`](./templates/creature-variant-cwt-starter/MyCreatureVariantMod.csproj), [`templates/fisobs-creature-starter/`](./templates/fisobs-creature-starter/MyFisobsMod.csproj), [Fisobs Reference](./mod-case-studies/03-fisobs-library-reference.md). |
| **4. Slugcat & Campaign mới** | Tạo Slugcat mới với chỉ số, kỹ năng, bảng màu, cốt truyện/Timeline (`SlugcatStats.Timeline`), giấc mơ/slideshow và trang phục DMS. | [`templates/slugbase-starter/`](./templates/slugbase-starter/mod/slugbase/my_slugcat.json), [Slugcat Guide](./wiki-and-community/03-custom-slugcats-and-campaigns.md). |
| **5. Code C# BepInEx, Shader, Cơ chế Region & POM** | Viết plugin C# (`net48`, tương thích Watcher `v1.11.8`), menu Remix, custom Shader/AssetBundle, `RoomSpecificScript`, vật thể DevTools (POM / EffExt), SaveData và âm thanh. | [`templates/bepinex-plugin/`](./templates/bepinex-plugin/MyRainWorldMod.csproj), [`templates/custom-shader-assetbundle-starter/`](./templates/custom-shader-assetbundle-starter/CustomShaderMod.csproj), [`templates/region-mechanics-starter/`](./templates/region-mechanics-starter/RegionMechanicsMod.csproj), [`templates/pom-object-starter/`](./templates/pom-object-starter/MyPomMod.csproj), [`HOOK-INDEX.md`](./HOOK-INDEX.md). |

---

## 2. Quy Trình 6 Giai Đoạn (Bạn Luôn Kiểm Soát Ở Các Cổng Duyệt)

Thay vì AI tự làm 1 mạch xong không đúng ý bạn, hệ thống chạy theo **6 giai đoạn khép kín**:

```mermaid
flowchart LR
    S0["Stage 0: Spec & Vibe<br/>Chốt ý tưởng, biome, palette"] --> S1["Stage 1: Mockup & Playtest<br/>Ảnh blockout 170ms + giả lập Slugcat"]
    S1 --> G1{"GATE #1<br/>Bạn duyệt dáng map?"}
    G1 -- "Chưa ưng / Sửa dáng" --> S1
    G1 -- "Duyệt!" --> S2["Stage 2: Craft Build<br/>Phủ Biome Kit, Props 0..29, Effects, Lightmap / Code C#"]
    S2 --> S3["Stage 3: Render & Self-Critique<br/>Render Drizzle + AI tự soi ảnh & polish"]
    S3 --> S4["Stage 4: Interactive Co-Edit<br/>Web Workbench / Live Rained / Pin + Diff"]
    S4 -- "Bạn chỉnh hoặc thả Pin" --> S4
    S4 -- "Chốt bản đẹp!" --> S5["Stage 5: Package, Deploy & UAT<br/>Đóng gói, cài vào game, test thực tế & đọc Log"]
    S5 -- "Phát hiện lỗi trong game" --> S4
```

### Ý nghĩa từng giai đoạn đối với bạn:
- **Stage 0 (`0_spec`)**: Chốt nhanh thể loại mod, ý tưởng, tông màu/biome. Hệ thống tạo thư mục `.workflow/` lưu toàn bộ lịch sử, snapshot, pin góp ý và checklist test.
- **Stage 1 (`1_mockup` — Gate #1)**:
  - Với map/region: AI dựng dáng địa hình sơ bộ rồi xuất **ảnh Mockup 2D trong `<200ms`** (không phải chờ Drizzle) + chạy **Playtester giả lập Slugcat** kiểm tra xem có bị **hố softlock**, cửa cụt hay khe kẹt đầu không.
  - Bạn xem ảnh mockup (hoặc mở Web Workbench), góp ý ngay kiểu *"làm địa hình tự nhiên hơn"*, *"hạ mực nước"*, *"thêm hang bên trái"* → sửa cực nhanh trước khi tốn công phủ chi tiết!
- **Stage 2 (`2_build`)**: Khi bạn đã duyệt bố cục, AI mới phủ đầy đủ **Biome Kit** (tiles, props 3 tầng độ sâu `0..9 / 10..19 / 20..29`, dây leo/cáp catenary, hiệu ứng bám mép `Root Grass`/`Ivy`/`Roughen`/`Erode`/`Slime`..., Chiaroscuro lightmap) hoặc build code C# bằng `dotnet build`.
- **Stage 3 (`3_preview`)**: Render chính thức bằng **Drizzle (`Rained.Console.exe`)**, ghép ảnh preview đúng màu Rain World, AI tự soi ảnh thật + kiểm tra chỉ số thẩm mỹ (`Sky%`, `L1:L2:L3`, `Sunlit%`) và tự đánh bóng trước khi giao bạn.
- **Stage 4 (`4_coedit`)**: Vòng lặp **cùng chỉnh sửa tương tác** qua 3 cách (xem §3 bên dưới).
- **Stage 5 (`5_uat_deploy`)**:
  - Đóng gói chuẩn (`modinfo.json`, thumbnail `426×240`, parity `world_XX.txt`), copy an toàn **chỉ vào** `Rain World\RainWorld_Data\StreamingAssets\mods\<mod_id>\` (không bao giờ đụng file gốc game hay DLC).
  - Bạn mở Rain World test theo **UAT Checklist** (nhấn `O` + `H` trong DevTools để soi va chạm/ánh sáng), xong AI chạy **`rained_log_inspect`** đọc `BepInEx\LogOutput.log` và `exceptionLog.txt` để bắt sạch mọi lỗi ẩn!

---

## 3. Khi Bạn Tự Chỉnh Trên Web Workbench (Hoặc `Rained.exe`), AI Có Nhận Biết Được Chỗ Nào Cần Sửa Không?

**CÓ — 100% chính xác tới từng tọa độ `(x, y)` và từng layer**, thông qua **3 kênh dữ liệu trực tiếp trên đĩa**:

### Kênh 1: Bạn vẽ/đục trực tiếp trên Web Workbench (Tab 1) → Bấm `Save to Disk`
1. Ngay lần đầu bạn bấm **`Save to Disk`** (hoặc `Ctrl + S`) sau khi sửa ô L1/L2/L3, slope, pole, nước hay quét cọ **Lightmap Sun/Shadow**, Web Workbench **tự động chụp 1 bản Snapshot trước khi sửa** vào `.workflow/snapshots/`.
2. Sau đó nó ghi bản mới của bạn vào `work/<tên_map>.txt` và `work/<tên_map>.png`.
3. Khi bạn quay lại chat bảo *"tôi vừa sửa bên góc trái trên web, bạn xem rồi chỉnh ánh sáng & phủ cây khớp theo giúp tôi"*, AI chạy **`rained_room_diff`** (so Snapshot cũ ↔ File hiện tại) và nhìn thấy **chính xác từng vùng tọa độ**:
   - Đã thêm/xóa bao nhiêu ô hình học ở Layer 1/2/3 và nằm ở khung tọa độ `(x1, y1)–(x2, y2)` nào.
   - Đã thay đổi camera, nước, tile, prop, effect nào.
   - Đã quét sáng/tối vùng pixel/tile nào trên Lightmap.
4. **Cam kết chống ghi đè (Anti-Overwrite)**: Từ lúc bạn bắt đầu tự sửa file trong Workbench/Rained, AI sẽ sửa **tăng dần trực tiếp trên file bạn đã lưu** (dùng `rained_room_batch` / `rained_room_sculpt` / `rained_room_edit_lightmap`), **KHÔNG chạy lại script dựng từ đầu** làm mất công chỉnh tay của bạn!

> [!WARNING]
> **Lưu ý nhỏ để AI thấy được sửa đổi của bạn trên Web:**
> - Nếu bạn vẽ trên Tab 1 mà **chưa bấm `Save to Disk` (`Ctrl+S`)**, thay đổi vẫn chỉ nằm trong RAM trình duyệt — hãy bấm **Save** trước khi nhắn AI!
> - Các thanh kéo màu ở **Tab 2 (Live Palette Studio)** là chế độ **xem thử 60 FPS trực tiếp** (chưa tự ghi vào file map). Khi bạn ưng tổ hợp nào (ví dụ *"chốt Palette 9 + Fade 5 độ mạnh 25% + Effect B = 13"*), hãy nhắn số đó cho AI lưu vào cấu hình map!

### Kênh 2: Bạn thả **Feedback Pin** trực tiếp lên vị trí muốn sửa (Tab 1 → công cụ `Drop Pin`)
- Đây là cách **nhanh và chuẩn ý nhất** khi bạn không muốn tự vẽ mà chỉ muốn chỉ trỏ:
  1. Chọn công cụ **`Drop Pin`** trên Tab 1, click thẳng vào đúng vị trí `(x, y)` trên map.
  2. Chọn loại (`Layout`, `Lighting`, `Dressing`, `Gameplay`, `Vibe`) và gõ yêu cầu (ví dụ: *"Đục rộng miệng hang này thêm 3 ô"*, *"Chỗ này hơi trống, thêm rễ cây rủ xuống"*, *"Tối quá, mở thêm tia nắng xiên"*).
  3. Pin được lưu tức thì vào `.workflow/feedback.json` kèm chính xác `(x, y, layer)`.
- Khi quay lại chat, bạn chỉ cần nhắn **"đọc pin và sửa theo pin đi"** (hoặc bấm nút **`Copy AI Feedback Summary`** dán vào chat). AI sẽ:
  - Đọc toàn bộ Pin đang mở (`status: "open"`),
  - Sửa đúng từng tọa độ `(x, y)` mà không đụng chỗ khác,
  - Đánh dấu Pin thành `resolved` kèm ghi chú đã làm gì để bạn kiểm tra lại ở Tab 3!

### Kênh 3: Bạn chỉnh trực tiếp trong phần mềm `Rained.exe` (Live GUI Bridge)
- Nếu bạn thích vẽ tile/prop chi tiết bằng chính `Rained.exe`, bạn mở `work/<tên_map>.txt` trong Rained, tự sửa rồi lưu lại:
  - AI vẫn dùng **`rained_room_diff`** để đọc chính xác toàn bộ tile/prop/effect/geometry/lightmap bạn vừa sửa trong Rained!
  - Nếu bạn copy thêm [`rained_mcp_bridge.lua`](../rained-mcp/lua-bridge/rained_mcp_bridge.lua) vào `rained_v2.5.1_win-x64\scripts\autoload\` (xem [`lua-bridge/README.md`](../rained-mcp/lua-bridge/README.md)), bạn còn dùng được 3 lệnh ngay trong menu `Edit` của Rained:
    - **`MCP Bridge: Save & Notify Agent`** — lưu và báo AI biết bạn vừa sửa xong.
    - **`MCP Bridge: Drop Review Pin at View Center`** — thả Pin góp ý ngay tại tâm màn hình Rained.
    - **`MCP Bridge: Reload Active Room From Disk`** — nạp lại phòng ngay khi AI vừa sửa xong trên đĩa mà không cần tắt mở lại Rained.

### Kênh 4: Check lỗi thực tế trong game trên Tab 3 (UAT Checklist)
- Khi bạn tích `Pass / Fail / Blocked` và ghi chú lỗi ở từng mục trên **Tab 3 (UAT Checklist)**, Workbench lưu thẳng vào `.workflow/uat.json` → AI đọc được ngay hạng mục nào fail và kết hợp với `rained_log_inspect` để sửa triệt để.

---

## 4. Các Lệnh & Câu Chat Mẫu Hay Dùng Nhất

### Câu chat mẫu với AI:
- **Bắt đầu dự án mới**:
  - *"Làm cho tôi 1 map Arena 2×2 phong cách hang ngập nước mọc rêu, chạy từ Stage 1 mockup trước."*
  - *"Tạo 1 Region mới mã `XX` gồm 6 phòng + 1 Shelter + 1 Karma Gate nối vào Outskirts."*
  - *"Tạo 1 sinh vật mới bằng Fisobs có khả năng bám trần và phóng gai."*
- **Trong lúc duyệt & co-edit**:
  - *"Tôi vừa tự sửa địa hình và thả 3 Pin trên Web Workbench rồi, bấm Save xong rồi — bạn diff kiểm tra và xử lý hết các Pin giúp tôi."*
  - *"Tôi vừa chỉnh lại tile và prop bên cánh phải trong Rained rồi lưu, bạn giữ nguyên chỗ tôi sửa và render lại Drizzle xem thử."*
  - *"Chốt Palette 9, Fade Palette 5 (25%), EffectColorB 13 cho map này rồi đóng gói deploy vào game để tôi vào test."*
- **Sau khi test trong Rain World**:
  - *"Tôi vừa vào game test xong, bạn kiểm tra log BepInEx xem có lỗi gì không và xem các mục Fail trong UAT nhé."*

### Lệnh CLI chạy nhanh (nếu bạn muốn tự bấm trong Terminal):
```powershell
# Mở Web Workbench tương tác cho bất kỳ phòng nào
node rained-mcp/bin/rained-workbench.js my-mods/<ten_mod>/work/<ten_phong>.txt --open

# Chạy Playtester kiểm tra softlock & đường đi Slugcat
node rained-mcp/bin/rained-cli.js room playtest my-mods/<ten_mod>/work/<ten_phong>.txt

# Xuất ảnh Mockup 2D tức thì (<200ms) với palette tùy chọn
node rained-mcp/bin/rained-cli.js room mockup my-mods/<ten_mod>/work/<ten_phong>.txt --palette 9

# Xem trạng thái Workflow, số Pin đang mở và tiến độ UAT
node rained-mcp/bin/rained-cli.js workflow status my-mods/<ten_mod>

# Đóng gói & deploy an toàn vào Rain World\RainWorld_Data\StreamingAssets\mods\<mod_id>\
node rained-mcp/bin/rained-cli.js mod package my-mods/<ten_mod> --deploy

# Soi lỗi BepInEx & exceptionLog.txt sau khi test game
node rained-mcp/bin/rained-cli.js mod logs --mod-id <mod_id> --errors-only
```

---

## 5. Tài Liệu Liên Quan Khi Cần Đào Sâu
- Sổ tay kỹ thuật Workflow 6 giai đoạn & 5 track chi tiết: [`WORKFLOW.md`](./WORKFLOW.md)
- Bản đồ tổng toàn bộ kho tri thức (Tutorials, Wiki, REA Internals, Case Studies, Templates): [`INDEX.md`](./INDEX.md)
- Tài liệu toàn bộ 33 tool MCP/CLI: [`tools/rained-mcp-cli-guide.md`](./tools/rained-mcp-cli-guide.md)
- Bộ công thức thẩm mỹ & 6 Biome Kits chuẩn Rain World: [`level-design-taste/03-environmental-dressing-and-biome-kits.md`](./level-design-taste/03-environmental-dressing-and-biome-kits.md)
