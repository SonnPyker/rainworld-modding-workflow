# Rain World Arena Studio — Sổ Tay Hướng Dẫn Chi Tiết & Workflow (Instruction Manual)

> **Phiên bản áp dụng:** `@rainworld-studio/arena-studio` v1.0.0 — Tương thích **Rain World v1.11.8 (Watcher DLC v1.5)** & **Rained v2.5.1**  
> **Thư mục ứng dụng:** `apps/arena-studio/` · **Bản tóm tắt nhanh:** [`README.md`](./README.md) · **Kiến trúc đa ứng dụng:** [`apps/README.md`](../README.md)

Sổ tay này hướng dẫn chi tiết toàn bộ giao diện, phím tắt, thao tác chuột, từng cơ chế dựng bản đồ Arena (từ địa hình 3 lớp L1/L2/L3, cổng/đường tắt/hang quái, vật liệu/tiles/props/dây võng, hiệu ứng Drizzle, ánh sáng Chiaroscuro, vật phẩm Arena) cho đến quy trình **Preview 60 FPS Palette LUT**, **QA & Playtest**, **Đóng gói/Deploy an toàn vào game**, và **Workflow 6 bước tự làm hoặc đồng tác cùng AI**.

> **Quy ước ký hiệu trong tài liệu:** Tất cả tên menu, nút bấm, nhãn công cụ, và tên thông số giữ nguyên nhãn **tiếng Anh chính xác trên giao diện ứng dụng** (ví dụ: `Render with Drizzle`, `Save Palette to _settings.txt`, `Solid Brush`) kèm giải thích thao tác bằng tiếng Việt để bạn tra cứu khớp 100%.

---

## Mục Lục

1. [Tổng Quan & Triết Lý Tách App (`apps/arena-studio/`)](#1-tổng-quan--triết-lý-tách-app-appsarena-studio)
2. [Cài Đặt & Cách Khởi Chạy](#2-cài-đặt--cách-khởi-chạy)
3. [Giải Phẫu Giao Diện Photoshop Studio](#3-giải-phẫu-giao-diện-photoshop-studio)
4. [Bảng Phím Tắt & Thao Tác Chuột Đầy Đủ (Shortcuts Cheat Sheet)](#4-bảng-phím-tắt--thao-tác-chuột-đầy-đủ-shortcuts-cheat-sheet)
5. [Hướng Dẫn Thao Tác Chi Tiết Từng Cơ Chế Tạo Map Arena](#5-hướng-dẫn-thao-tác-chi-tiết-từng-cơ-chế-tạo-map-arena)
   - [5.1. Địa hình L1/L2/L3, Slopes, One-way Platforms, Glass, Organic Sculpt & Marquee](#51-địa-hình-l1l2l3-slopes-one-way-platforms-glass-organic-sculpt--marquee)
   - [5.2. Đặt Cổng, Player Entrance, Shortcut Entrance & Path, Auto-Route Pipe, Creature Den & Arena Stamps](#52-đặt-cổng-player-entrance-shortcut-entrance--path-auto-route-pipe-creature-den--arena-stamps)
   - [5.3. Vật liệu môi trường (Materials), Tiles, Props & Catenary Ropes](#53-vật-liệu-môi-trường-materials-tiles-props--catenary-ropes)
   - [5.4. Hiệu ứng môi trường (Effects Matrix Brush)](#54-hiệu-ứng-môi-trường-effects-matrix-brush)
   - [5.5. Ánh sáng Chiaroscuro (Lightmap Brush), Nước, Môi trường, Resize Canvas & Cameras](#55-ánh-sáng-chiaroscuro-lightmap-brush-nước-môi-trường-resize-canvas--cameras)
   - [5.6. Vật phẩm & Cấu hình Gameplay Arena (`*_settings.txt` & `*_arena.txt`)](#56-vật-phẩm--cấu-hình-gameplay-arena-_settingstxt--_arenatxt)
6. [Chế Độ 2 — Live 60 FPS Palette LUT & Drizzle Render (`Preview & Palette LUT`)](#6-chế-độ-2--live-60-fps-palette-lut--drizzle-render-preview--palette-lut)
7. [Chế Độ 3 — QA, Playtest, Đóng Gói & Deploy Vào Game (`QA & Deploy`)](#7-chế-độ-3--qa-playtest-đóng-gói--deploy-vào-game-qa--deploy)
8. [Workflow Chuẩn 6 Bước (Tự Làm & Đồng Tác Cùng AI)](#8-workflow-chuẩn-6-bước-tự-làm--đồng-tác-cùng-ai)
9. [Xử Lý Sự Cố Thường Gặp (Troubleshooting)](#9-xử-lý-sự-cố-thường-gặp-troubleshooting)

---

## 1. Tổng Quan & Triết Lý Tách App (`apps/arena-studio/`)

### Tại sao tách riêng Arena Studio khỏi Region / Creature / Slugcat?
Hệ sinh thái modding của workspace được tổ chức theo nguyên tắc **One App Per Mod Category** (xem [`apps/README.md`](../README.md)):
- **`apps/arena-studio/`** chuyên sâu 100% cho **Arena Map Mods** (từ 1 màn hình `1×1` đến đấu trường lớn 4 màn hình `2×2`, kèm file cấu hình `*_settings.txt` và đợt quái `*_arena.txt`).
- Các hạng mục khác như **Region** (`world_XX.txt`, `map_XX.txt`, `properties.txt`, `locks.txt`, Karma Gate), **Creature** (Fisobs/CWT), hay **Slugcat** (SlugBase) được tách hoàn toàn khỏi ứng dụng này để giao diện luôn gọn, nhanh, đúng trọng tâm và không phình thành phần mềm nguyên khối khó bảo trì.
- Ở tầng backend (`server/security.ts`), ứng dụng chủ động **từ chối chỉnh sửa các file Region** (`world_*.txt`, `map_*.txt`, `properties.txt`, `locks.txt`). Để làm Region, hãy dùng các công cụ `rained_region_*` / `rained-cli` (xem [`modding-knowledge/tools/rained-mcp-cli-guide.md`](../../modding-knowledge/tools/rained-mcp-cli-guide.md)).

### Kiến trúc kỹ thuật (Tech Stack)
- **Frontend:** React 19 + TypeScript 5.8 + Vite 6 + Zustand 5 + Tailwind CSS v4 + Lucide Icons + HTML5 Canvas HiDPI 60 FPS (`ArenaCanvas`).
- **Backend:** Express 4 + Zod 3 chạy trên Node.js (`>= 22.0.0`).
- **Headless Engine dùng chung:** Nhập trực tiếp thư viện lõi từ `rained-mcp/src/` (đọc/ghi định dạng `.txt`/`.rwlz` chuẩn Rained v2.5.1, tải toàn bộ Catalog Materials/Tiles/Props/Effects, mô phỏng vật lý nhảy/leo của Slugcat cho Playtest, Lint địa hình/shortcut, gọi trình render **Drizzle** chính chủ, tính Semantic Diff/Snapshot, Live Rained GUI Bridge, và đóng gói mod an toàn).

### Giới hạn bảo mật & an toàn dữ liệu (Guardrails)
1. **Chỉ chạy cục bộ (`127.0.0.1`):** Server từ chối mọi địa chỉ bind không phải `127.0.0.1` / `localhost`. Không gửi dữ liệu ra ngoài Internet.
2. **Bảo vệ tuyệt đối các thư mục Read-Only:** Backend chặn mọi thao tác ghi vào:
   - `Rain World/` (game gốc, tài nguyên vanilla, BepInEx core)
   - `rained/` và `rained_v2.5.1_win-x64/` (mã nguồn và bộ chạy editor)
   - 4 mod tham khảo (`Rain_Garden/`, `Raincord_100k_Gallery_Region/`, `Metastasis/`, `Kiwis_Creatures/`)
   - `rained-mcp/` và `.agents/`
3. **Nơi ghi dữ liệu hợp lệ:**
   - Dự án Arena của bạn được lưu tại `my-mods/<slug>/` (`work/`, `rendered/`, `mod/`, `.workflow/`).
   - Khi bấm Deploy trong chế độ `QA & Deploy`, ứng dụng **chỉ** đóng gói và sao chép mod vào đúng thư mục `Rain World/RainWorld_Data/StreamingAssets/mods/<modId>/` và chặn trùng tên với mọi ID vanilla/DLC.
4. **Tự động sao lưu trước khi sửa (`studio-pre-edit`):** Ngay lần chỉnh sửa đầu tiên trên một phòng trong phiên làm việc, server tự tạo một Snapshot sao lưu vào `.workflow/snapshots/` để bạn luôn có thể hoàn tác hoặc so sánh khác biệt (Diff).

---

## 2. Cài Đặt & Cách Khởi Chạy

Yêu cầu môi trường: **Node.js >= 22.0.0** (chạy từ thư mục gốc workspace `d:\Game\Rain-World-AnkerGames`).

Nếu đây là lần đầu tiên chạy trên máy, cài đặt gói phụ thuộc:

```powershell
npm --prefix apps/arena-studio install
```

### Cách 1: Chế độ Dev (có Hot-Reload cho giao diện & API)
Chạy đồng thời Express API (`http://127.0.0.1:4174`) và Vite frontend (`http://127.0.0.1:5173`, tự proxy `/api` về cổng `4174`):

```powershell
npm --prefix apps/arena-studio run dev
```

Sau khi chạy xong, mở trình duyệt tại **`http://127.0.0.1:5173`**.

### Cách 2: Chế độ Production độc lập (1 cổng duy nhất `4174`)
Build trọn gói giao diện (`dist/client/`) và server (`dist/server/`), sau đó khởi chạy bản độc lập:

```powershell
npm --prefix apps/arena-studio run build
npm --prefix apps/arena-studio start
```

Mở trình duyệt tại **`http://127.0.0.1:4174`**.

Bạn có thể truyền trực tiếp đường dẫn phòng hoặc tùy chọn qua tham số CLI:

```powershell
# Mở ngay một file phòng cụ thể (ví dụ Skyward Reliquary)
npm --prefix apps/arena-studio start -- --room my-mods/skyward-reliquary/work/skyward_reliquary.txt

# Hoặc gọi trực tiếp Node kèm đầy đủ tùy chọn
node apps/arena-studio/dist/server/index.js `
  --room my-mods/skyward-reliquary/work/skyward_reliquary.txt `
  --port 4174 `
  --host 127.0.0.1
```

**Danh sách tham số CLI của server (`server/index.ts`):**
- `--room <path>` (hoặc truyền đường dẫn trực tiếp không cần cờ): mở file `.txt` / `.rwlz` hoặc thư mục dự án Arena.
- `--project <path>`: chỉ định thư mục dự án Arena.
- `--rendered <path>`: chỉ định thư mục chứa ảnh render `*_1.png` từ Drizzle.
- `--workflow <path>`: chỉ định thư mục `.workflow/` chứa snapshots, feedback pins và UAT checklist.
- `--port <n>` / `-p <n>`: đổi cổng chạy (mặc định `4174`, `0` = tự chọn cổng rảnh).
- `--host 127.0.0.1`: luôn bắt buộc loopback cục bộ.

### Cách 3: Khởi chạy qua `rained-workbench` / MCP (Tự động nhận diện Arena Studio)
Launcher [`rained-mcp/bin/rained-workbench.js`](../../rained-mcp/bin/rained-workbench.js) (và tool MCP `rained_workbench_start`) **tự động phát hiện** bản build của `apps/arena-studio/` và khởi chạy đầy đủ Photoshop Studio; nếu chưa build (hoặc khi bạn gắn cờ `--fallback`), launcher sẽ lùi về bản Arena Workbench nhẹ không phụ thuộc thư viện ngoài:

```powershell
# Tự động mở Rain World Arena Studio với Skyward Reliquary và tự bật trình duyệt
node rained-mcp/bin/rained-workbench.js my-mods/skyward-reliquary/work/skyward_reliquary.txt --open

# Ép dùng bản fallback nhẹ (chạy cổng 4173) nếu muốn
node rained-mcp/bin/rained-workbench.js my-mods/skyward-reliquary/work/skyward_reliquary.txt --fallback --open
```

Các cờ hỗ trợ của `rained-workbench.js`: `--rendered <dir>`, `--workflow <dir>`, `--port <n>` (mặc định `4174` cho Arena Studio, `4173` cho fallback), `--engine <auto|arena-studio|fallback>`, `--fallback`, `--studio-dir <dir>`, `--open`, `--json`, `-h / --help`.

### Mở dự án có sẵn hoặc Tạo Arena Mới (`New Arena Wizard`)

- **Mở dự án có sẵn:** Bấm vào nút **Project Selector** trên thanh menu trên cùng (biểu tượng thư mục màu vàng hổ phách, hiển thị tên phòng đang mở như `skyward_reliquary`) → chọn bất kỳ dự án Arena nào được phát hiện trong `my-mods/` (ví dụ `Skyward Reliquary`, `Rustmill Viaduct`, `Sunken Belfry`). Dự án nào đã có ảnh render Drizzle sẽ hiện nhãn xanh **`PNG`**.
- **Tạo mới (`File → New Arena Project…` hoặc `Ctrl+N`):** Hộp thoại **Create New Rain World Arena** cho phép chọn nhanh **4 kích thước chuẩn (`Camera Layout Preset`)**:

| Preset | Kích thước (ô) | Số Camera | Buffer Tiles (`L / T / R / B`) | Đặc trưng thiết kế |
| --- | --- | --- | --- | --- |
| **Single-Screen Duel (72×43)** | `72 × 43` | `1 camera (1×1)` | `12 / 3 / 12 / 5` | Đấu trường 1 màn hình cổ điển, nhìn thấy toàn bộ đối thủ ngay lập tức |
| **Wide Viaduct (138×43)** | `138 × 43` | `2 cameras (2×1)` | `2 / 2 / 2 / 2` | 2 màn hình ngang, lý tưởng cho cầu cạn, rượt đuổi tốc độ cao |
| **Vertical Spire (72×78)** | `72 × 78` | `2 cameras (1×2)` | `2 / 2 / 2 / 2` | 2 màn hình dọc, thiên về leo trèo trục đứng và phục kích từ trên cao |
| **Grand 2×2 Arena (138×78)** | `138 × 78` | `4 cameras (2×2)` | `2 / 2 / 2 / 2` | Đấu trường lớn 4 màn hình (cùng cỡ với `Skyward Reliquary` / `Rustmill Viaduct`) |

Trong Wizard tạo mới, bạn còn tùy chỉnh được:
- **Arena Display Name** & **Mod Folder Slug** (tự tạo thư mục `my-mods/<slug>/work/`, `mod/levels/`, `.workflow/`).
- **Base Fill:** `Hollow Frame` (khung rỗng sẵn tường viền), `Solid (Carve)` (đặc kín để đục hang), hoặc `Open Air` (trống toàn bộ).
- **Material** mặc định (`Concrete`, `Rough Rock`, `Steel`, `BigMetal`...), **Initial Palette #**, **Effect Color A / B** (20 màu hiệu ứng chuẩn).
- **Add Starter Water Pool** (thêm hồ nước khởi đầu với `Level`) và **Organic Sculpt Starter Terrain + L3 Arches** (tự tạo nền đất gồ ghề tự nhiên + dãy vòm hậu cảnh L3 để khỏi bắt đầu bằng chiếc hộp vuông!).

---

## 3. Giải Phẫu Giao Diện Photoshop Studio

Giao diện chế độ **`Editor`** được tổ chức theo bố cục 6 vùng quen thuộc của Adobe Photoshop:

```text
┌────────────────────────────────────────────────────────────────────────────────────────┐
│ [RW ARENA STUDIO] File Edit View Arena Help │ [📁 Project ▾] │ [Editor|Preview|QA] │ ↶ ↷ Save Render │
├────────────────────────────────────────────────────────────────────────────────────────┤
│ [Tool Badge] Contextual Tool Options Bar (Size, Shape, Sym X, Facing, Mode...)  [L1 L2 L3] │
├──────┬─────────────────────────────────────────────────────────────────┬───────────────┤
│ Left │                                                                 │ Right Studio  │
│ Tool │   [Top Ruler]                                                   │ Dock (320px)  │
│ Dock │ [L]                                                             │ ┌───────────┐ │
│ (35  │ [R]          Central HiDPI 60 FPS Arena Canvas                  │ │Layers     │ │
│ tool │ [u]   • 12-Layer Compositor (L3→L2→Water→L1→Props→FX→LM→HUD)    │ │Inspect    │ │
│ in 8 │ [l]   • Tile Grid (1 & 10) • Symmetry Axis • Buffer Vignette    │ │Catalog    │ │
│ grp) │ [e]   • Live Tool Ghosts • Marching Ants • Node Graph           │ │History    │ │
│      │ [r]                                                             │ └───────────┘ │
├──────┴─────────────────────────────────────────────────────────────────┴───────────────┤
│ (x, y) | W×H · N cams | Layer L1 | Exits · Dens · Traces | Playtest Score | Fit 100% Synced │
└────────────────────────────────────────────────────────────────────────────────────────┘
```

### 3.1. Top Menu Bar (Thanh Menu Trên Cùng)
- **Hệ thống Menu 5 mục:**
  - **`File`**: `New Arena Project… (Ctrl+N)`, `Save Arena (Ctrl+S)`, `Create Backup Snapshot`, `Resize Arena Canvas…`
  - **`Edit`**: `Undo (Ctrl+Z)`, `Redo (Ctrl+Y)`, `Copy Selection (Ctrl+C)`, `Paste Clipboard (Ctrl+V)`, `Fill Selection`, `Clear Selection (Del)`, `Flip Selection Horizontal`, `Flip Selection Vertical`, `Deselect All (Esc)`
  - **`View`**: `Fit Arena to Screen (Ctrl+0)`, `Zoom 100% (16px/tile) (Ctrl+1)`, `Zoom 200% (32px/tile)`, `Show Tile Grid (Ctrl+')`, `Show Rulers`, `Onion Skin Inactive Layers`, `Show Shortcut & Den Node Graph`, `Reset Layer Visibility & Opacity`
  - **`Arena`**: `Auto-Tile Cameras`, `Organic Sculpt: Erode Blocky Edges`, `Organic Sculpt: Backdrop Framing (Arches)`, `Organic Sculpt: Auto-Dress Edges`, `Run Lint & Slugcat Playtest`, `Open in Rained GUI Bridge`, `Push Current Arena to Rained GUI`
  - **`Help`**: `Keyboard Shortcuts (?)`
- **Project Switcher:** Chuyển nhanh giữa các dự án Arena; dấu chấm vàng cam bên cạnh tên phòng báo hiệu đang có thay đổi chưa lưu (`Unsaved changes`).
- **3-Mode Studio Switcher (ở giữa):** Chuyển đổi liền mạch giữa **`Editor`**, **`Preview & Palette LUT`**, và **`QA & Deploy`**.
- **Nhóm hành động nhanh (bên phải):** `Undo` / `Redo`, nút `Save*` / `Saved`, nút xanh nổi bật **`Render Drizzle`**, và huy hiệu báo Layer đang làm việc (`L1/L2/L3` trên màn hình rộng).

### 3.2. Contextual Tool Options Bar (Thanh Tùy Chọn Công Cụ Theo Ngữ Cảnh)
Nằm ngay dưới Top Menu Bar. Thanh này tự biến đổi tùy theo công cụ bạn đang chọn (ví dụ: cỡ cọ `Size 1–15`, đầu cọ tròn/vuông, nút đối xứng `Sym X`, hướng miệng cổng `Open ← → ↑ ↓`, chế độ đặt Tile `normal / force / geometry`, thông số `Sag / Release` của dây, `Strength / Hardness` của Effect, nút nhanh `Cast Overhang Shadows / Blur / Fill Shaded` của Lightmap...).  
Góc phải thanh này luôn gắn cố định 3 nút chuyển tầng làm việc **`L1` · `L2` · `L3`** (cũng có thể bấm phím `1` / `2` / `3`).

### 3.3. Left Tool Dock (Thanh Công Cụ 35 Công Cụ Chia 8 Nhóm)
Rộng `74px`, xếp 2 cột gọn gàng, hiển thị phím tắt đơn ở góc dưới phải từng biểu tượng:

| Nhóm | Công cụ (35 tổng cộng) | Phím tắt | Chức năng chính |
| --- | --- | --- | --- |
| **Select** | `Marquee Select` | `M` | Kẻ vùng chọn (Copy/Paste/Fill/Clear/Flip); click-kéo trực tiếp Prop, Camera, Arena Item, Pin |
| | `Eyedropper` | `I` | Hút mẫu Geometry, Material, Tile head, Prop (+ Depth) ngay tại con trỏ |
| | `Hand / Pan` | `Space` | Kéo khung nhìn; giữ `Space` để pan tạm từ mọi công cụ |
| **Geo** | `Solid Brush` | `B` | Vẽ khối địa hình (`SOL/AIR/PLT/GLS/Slopes`), hỗ trợ `Size`, tròn/vuông, `Sym X` |
| | `Air Eraser` | `E` | Đục rỗng thành `Air` |
| | `Rectangle` | `U` | Kéo `Rect`, `Hollow Rect` (hoặc giữ `Alt`), `Ellipse`, `Line`, `Organic Hill` |
| | `Line` | `N` | Kẻ đường thẳng Bresenham |
| | `Flood Fill` | `G` | Tô loang toàn bộ vùng liền kề cùng loại trên tầng đang chọn |
| | `Auto/Manual Slope` | `S` | Đặt dốc 45° (`◣ ◢ ◤ ◥`), tự xoay hướng theo tường kề (hoặc ép tự xoay bằng `Shift`) |
| | `Platform` | `P` | Vẽ sàn 1 chiều đi xuyên từ dưới lên |
| | `Glass Wall` | — | Vẽ tường kính va chạm vô hình |
| | `Organic Sculpt` | — | Kéo tạo đồi tự nhiên (`Hill`) hoặc giữ `Shift` tạo vòm (`Arch`); có nút `Erode Edges` & `L3 Arches` |
| **Poles** | `Vertical Pole` | `V` | Kéo vẽ thanh leo dọc |
| | `Horizontal Pole` | `H` | Kéo vẽ thanh leo ngang |
| | `Cross Pole` | — | Kéo vẽ thanh leo chữ thập (V + H) |
| | `Hazard / Object` | — | Vẽ `Crack / Fissure`, `Batfly Hive`, `Waterfall`, `Worm Grass`, `Forbid Batfly Chain`, `Rock Spawn`, `Spear Spawn`, `Garbage Worm Hole` |
| **Pipes** | `Room Entrance` | — | Đặt cổng sinh người chơi Arena kèm vòng cổ 3×3 + ống + huy hiệu `E0, E1...` |
| | `Shortcut Entrance` | — | Đặt miệng đường tắt kèm vòng cổ 3×3 tự động |
| | `Shortcut Path / Auto-Route` | — | Kéo đường ống vuông góc (Manhattan) hoặc nối tự động 2 điểm `Auto-Route Pipe` |
| | `Creature Den` | — | Đặt hang quái kèm vòng cổ 3×3 + ống + huy hiệu `D0, D1...` |
| | `Whack-a-Mole Hole` | — | Đặt lỗ phục kích quái (`W`) |
| | `Garbage Worm Hole` | — | Đặt lỗ sâu rác (`GW`) |
| | `Scavenger Hole` | — | Đặt lỗ Scavenger / Regional Transport (`SC0...`) |
| | `Arena Stamp` | — | Đóng dấu 6 cụm kiến trúc/cửa dựng sẵn |
| **Dress** | `Material Brush` | — | Tô vật liệu bề mặt (Concrete, Rough Rock, Steel...) |
| | `Tile Placer` | `T` | Đặt Tile đa ô kèm khung kiểm tra xanh/đỏ trực tiếp (`normal / force / geometry`) |
| | `Prop Placer` | — | Đặt, di chuyển, kéo 4 góc quad và xoay Prop theo chiều sâu `Depth 0–29` |
| | `Catenary Rope / Wire` | — | Click 2 điểm neo để giăng dây điện, xích, dây leo võng tự nhiên |
| | `Effects Matrix Brush` | `F` | Tô cọ mềm/cứng cường độ `0–100%` cho các lớp Effect của Drizzle |
| **Env** | `Lightmap Brush` | `L` | Tô sáng (`Sunlit`) / bóng (`Shaded`) trực tiếp trên Lightmap |
| | `Camera Framing` | `C` | Di chuyển, thêm/xóa và bẻ 4 góc phối cảnh cho các Camera `70×40` |
| | `Water Surface` | `W` | Kéo trực tiếp mực nước lên/xuống trên canvas |
| **Arena** | `Arena Item / Light` | — | Đặt `MultiplayerItem`, `Food`, `InsectGroup`, `LightBeam`, `LightSource`, `SpotLight`, `CustomDecal` |
| | `Ambient Sound` | — | Đặt nguồn âm thanh môi trường `OMNI` / `SPOT` / `DIRECTIONAL` |
| **Review** | `Feedback Pin` | — | Thả ghim góp ý tọa độ `(x, y)` lưu trong `.workflow/feedback.json` để đồng tác cùng AI |

### 3.4. Central HiDPI Canvas (Khung Vẽ Trung Tâm 60 FPS)
- **Thước đo tọa độ (`Rulers`):** Thanh thước trên & trái (`22px`) tự chia vạch `1 / 5 / 10 / 20` ô theo mức zoom.
- **Lưới ô (`Tile Grid`):** Lưới nhỏ 1 ô (hiện khi zoom ≥ `6 px/tile`) và lưới đậm mỗi 10 ô.
- **Trục đối xứng (`Symmetry Axis`):** Đường nét đứt màu cyan chia đôi chính giữa chiều rộng Arena khi bật `Sym X`.
- **Viền vùng đệm (`Buffer Vignette`):** Lớp tối mờ bao quanh phần rìa ngoài vùng chơi (`bufferTiles`) để bạn nhìn rõ biên giới màn chơi thực tế.
- **Hiển thị trực tiếp không trễ mạng:** Toàn bộ nét cọ, vùng chọn Marching Ants, bóng preview của Stamp/Tile/Slope/Rope/Auto-Route đều vẽ mượt 60 FPS ở client và chỉ gửi **1 gói `applyPatch` nguyên tử** khi nhả chuột, nhờ đó bấm `Ctrl+Z` hoàn tác trọn vẹn cả nét vẽ trong đúng 1 bước.
- **Điều hướng nhanh:** Cuộn chuột để **Zoom bám theo vị trí con trỏ** (`3–64 px/tile`); giữ **`Space` + kéo** hoặc **nhấn giữ chuột giữa + kéo** để Pan ở bất kỳ công cụ nào.

### 3.5. Right Studio Dock (4 Tab Bên Phải, Thu Gọn Được)
Có nút thu gọn/mở rộng (`Collapse Studio Dock` / `Expand Studio Dock`) ở góc trên cùng:
1. **`Layers` (12 lớp kiểu Photoshop):**
   - Thanh chuyển nhanh `Active Work Layer` (`L1 / L2 / L3`) trên cùng.
   - Danh sách 12 lớp xếp đúng thứ tự từ trên xuống dưới:
     1. `Feedback Pins` (mặc định bật, `100%`)
     2. `Arena Items & Lights` (mặc định bật, `100%`)
     3. `Cameras (70×40)` (mặc định bật, `90%`)
     4. `Entrances, Dens & Poles` (mặc định bật, `100%`)
     5. `Lightmap Chiaroscuro` (mặc định bật, `45%`)
     6. `Drizzle Effects Matrix` (mặc định bật, `65%`)
     7. `Props & Ropes (0–29)` (mặc định bật, `90%`)
     8. `Water Surface` (mặc định bật, `65%`)
     9. `Layer 1 · Foreground` (mặc định bật, `100%`) — bấm vào hàng để kích hoạt `L1`
     10. `Layer 2 · Midground` (mặc định bật, `72%`) — bấm vào hàng để kích hoạt `L2`
     11. `Layer 3 · Background` (mặc định bật, `45%`) — bấm vào hàng để kích hoạt `L3`
     12. `Playtest Heatmap` (mặc định tắt, `55%`, khóa)
   - Mỗi hàng có: biểu tượng **Mắt** (ẩn/hiện), biểu tượng **Khóa** (chống vẽ nhầm lên lớp đó), nút **`S` (Solo)** để chỉ xem riêng lớp đó, và thanh trượt **Opacity `0–100%`**.
   - Chân panel có 4 công tắc nhanh: `Node Graph`, `Onion Skin` (làm mờ các tầng không chọn), `Tile Grid`, `Rulers`, và nút `Reset All Layer Visibility & Opacity`.
2. **`Inspect` (`InspectorPanel`):**
   - **Selection Inspector** (tự xuất hiện khi chọn Prop, Camera, hoặc Arena PlacedObject).
   - **`Drizzle Effects Stack`**: quản lý danh sách effect và thuộc tính riêng từng effect.
   - **`Creature Dens (_arena.txt)`**: nhảy tới hang `D0, D1...`, chỉnh mục tiêu thức ăn (`Goal / Food Score Target`), thêm/sửa danh sách quái ra theo từng hang.
   - **`Environment, Water & Light`**: chỉnh `Default Material`, `Tile Seed`, `Border` (`solid / passable`), nút `Resize W×H`, `Water Pool`, và `Sunlight Cast` (`Sun Angle°`, `Cast Distance`).
   - **`Arena _settings.txt Globals`**: chỉnh `DangerType`, `RainIntensity`, `Grime`, `CeilingDrips`, `Clouds`, `RandomItemDensity`, `RandomItemSpearChance`.
3. **`Catalog` (6 tab tài nguyên):**
   - `Mat` (Materials) · `Tiles` · `Props` (lọc thêm `All / Ropes / Standard / FezTree`) · `FX` (4 nhóm Effect tuyển chọn + tìm toàn bộ Catalog Drizzle) · `Arena` (Weapons, Explosives, Utilities, Foods, Insects, Dynamic Arena Lighting, Ambient Sound Emitters) · `Stamps` (6 Arena Stamps).
   - Bấm vào bất kỳ tài nguyên nào trong Catalog sẽ **tự động chuyển sang công cụ tương ứng** để bạn vẽ/đặt ngay.
4. **`History` (3 tab con):**
   - `Steps`: lịch sử **100 bước** Undo/Redo; bấm vào bất kỳ dòng nào để nhảy ngay về mốc đó.
   - `Snaps`: tạo Snapshot có tên, bấm `Diff` để xem bảng **`Semantic Diff vs Current`** (đếm ô địa hình, Tiles, Props, Effects, % Lightmap thay đổi), bấm `Restore` để khôi phục an toàn.
   - `Pins`: lọc `open / resolved / all`, thêm ghi chú tại vị trí con trỏ, bấm tọa độ `(x, y)` để nhảy camera tới ghim (có vòng ping cyan), đánh dấu `Resolve / Reopen`, hoặc `Clear Resolved`.

### 3.6. Bottom Status Bar (Thanh Trạng Thái Đáy)
Hiển thị theo thời gian thực từ trái sang phải:
- Tọa độ con trỏ `(x, y)` · Kích thước phòng & số camera (`138×78 · 4 cams`) · Tầng đang chọn (`Layer L1`) · Thống kê nút (`Exits · Dens · Valid/Total Traces`) · Điểm `Playtest X/100` (nếu đã chạy).
- Bên phải: thông báo Toast · nút `Fit` & hiển thị `% Zoom` (bấm vào để đặt lại 100%) · trạng thái đồng bộ (`Synced` xanh lá / `Unsaved` cam / `Saving` cyan).

---

## 4. Bảng Phím Tắt & Thao Tác Chuột Đầy Đủ (Shortcuts Cheat Sheet)

> Kiểm khớp 100% với `KeyboardShortcuts.tsx`, `ArenaCanvas.tsx`, `toolHandlers.ts` và `EDITOR_TOOL_META`. (Phím tắt tự động tạm nghỉ khi con trỏ đang nhập liệu trong ô text/số.)

### Phím tắt chung & Quản lý tập tin / Lịch sử

| Phím tắt | Tác dụng | Phạm vi |
| --- | --- | --- |
| `?` | Mở / đóng cửa sổ `Arena Studio Keyboard Shortcuts` | Toàn ứng dụng |
| `Esc` | Đóng modal; hủy thao tác kéo / điểm neo 2-point (Rope, Auto-Route) / Pin popover / bỏ chọn Marquee | Toàn ứng dụng |
| `Ctrl + N` | Mở hộp thoại `Create New Rain World Arena` | Toàn ứng dụng |
| `Ctrl + S` | Lưu Arena (`Save Arena`) | Toàn ứng dụng |
| `Ctrl + Z` | Hoàn tác (`Undo`, tối đa 100 bước) | Toàn ứng dụng |
| `Ctrl + Y` / `Ctrl + Shift + Z` | Làm lại (`Redo`) | Toàn ứng dụng |
| `Ctrl + 0` | Thu phóng vừa khít Arena (`Fit Arena to Screen`) | Toàn ứng dụng |
| `Ctrl + 1` | Zoom chuẩn `100%` (`16px/tile`) | Toàn ứng dụng |
| `Ctrl + '` | Bật / tắt lưới ô (`Show Tile Grid`) | Toàn ứng dụng |

### Phím tắt trong chế độ `Editor` (Chọn tầng, Cọ, Vùng chọn & Công cụ)

| Phím tắt | Tác dụng |
| --- | --- |
| `1` / `2` / `3` | Chuyển nhanh tầng làm việc `L1` (Foreground) / `L2` (Midground) / `L3` (Background) |
| `[` / `]` | Giảm / tăng cỡ cọ (`brushSize`, từ `1` đến `15`) |
| `Ctrl + C` / `Ctrl + V` | Sao chép / Dán vùng chọn Marquee trên tầng đang chọn |
| `Delete` / `Backspace` | Xóa vùng Marquee về `Air`, **hoặc** xóa Prop / Camera (nếu > 1 cam) / Arena PlacedObject đang chọn |
| `M` | `Marquee Select` |
| `I` | `Eyedropper` |
| `Space` (giữ + kéo) | `Hand / Pan` tạm thời từ mọi công cụ |
| `B` | `Solid Brush` |
| `E` | `Air Eraser` |
| `U` | `Rectangle` (kèm sub-tool `Line / Rect / Hollow Rect / Ellipse / Organic Hill`) |
| `N` | `Line` |
| `G` | `Flood Fill` |
| `S` | `Auto/Manual Slope` |
| `P` | `Platform` (sàn 1 chiều) |
| `V` | `Vertical Pole` |
| `H` | `Horizontal Pole` |
| `T` | `Tile Placer` |
| `F` | `Effects Matrix Brush` |
| `L` | `Lightmap Brush` |
| `C` | `Camera Framing` |
| `W` | `Water Surface` |

### Thao tác chuột & Phím bổ trợ (`Right-Click`, `Alt`, `Shift`)

| Thao tác | Tác dụng thực tế |
| --- | --- |
| **Lăn chuột (Scroll Wheel)** | Zoom mượt `3–64 px/tile`, giữ nguyên ô dưới con trỏ chuột |
| **Chuột giữa + Kéo** hoặc **`Space` + Kéo** | Di chuyển khung nhìn (Pan) bất kể đang dùng công cụ nào |
| **Chuột phải (Right-Click)** | • Geo/Shape/Fill: đục nhanh thành `Air`<br>• Material Brush: xóa vật liệu về `Default Material`<br>• Tile Placer: xóa Tile tại ô đó<br>• Poles / Object Brush / Holes / Shortcut Path: xóa đối tượng<br>• Effects Brush: tẩy cường độ Effect<br>• Lightmap Brush: đảo tạm `Sunlit ↔ Shaded`<br>• Prop / Arena Item / Ambient Sound: xóa đối tượng dưới con trỏ<br>• Marquee Select: bỏ chọn; Rope: hủy điểm neo đầu |
| **`Alt` + Click / Kéo** | • `Rectangle`: vẽ khung rỗng (`Hollow Rect`)<br>• `Pan`: thu nhỏ nhanh `×0.8`<br>• Poles / Object / Material / Tile / Effect / Lightmap: hành vi xóa / đảo giống chuột phải |
| **`Shift` + Click / Kéo** | • `Auto/Manual Slope`: ép tự động xoay hướng dốc theo ô solid kề cạnh<br>• `Organic Sculpt`: kéo tạo vòm **`Arch`** thay vì đồi **`Hill`**<br>• `Shortcut Path`: kích hoạt nối tự động 2 điểm **`Auto-Route`** nhanh<br>• `Tile Placer` + Chuột phải/`Alt`: xóa Tile kèm xóa luôn cả Geometry bên dưới<br>• `Marquee Select`: vẽ khung chọn bỏ qua Prop/Camera bên dưới<br>• `Prop / Camera / Arena Item / Ambient Sound`: đặt mới ngay vị trí click mà không chọn nhầm đối tượng gần đó |

---

## 5. Hướng Dẫn Thao Tác Chi Tiết Từng Cơ Chế Tạo Map Arena

### 5.1. Địa hình L1/L2/L3, Slopes, One-way Platforms, Glass, Organic Sculpt & Marquee

#### Nguyên tắc chiều sâu L1 / L2 / L3 (Tránh tạo map "hình hộp")
Rain World dựng độ sâu giả 3D dựa trên 3 lớp địa hình chồng lên nhau:
- **Layer 1 (`L1 · Foreground`, phím `1`)**: Lớp va chạm thực tế của Slugcat và quái vật. Mọi sàn đứng, tường chắn, bục nhảy (`Platform`), thanh leo (`Pole`), và cổng/đường tắt đều nằm ở `L1`.
- **Layer 2 (`L2 · Midground`, phím `2`)**: Lớp kiến trúc hậu cảnh cận — trụ đỡ, khung vòm, cầu giàn lùi sâu, tường đổ phía sau `L1`. Không gây va chạm nhưng tạo khối nổi 3D cực mạnh khi Drizzle render bóng đổ.
- **Layer 3 (`L3 · Background`, phím `3`)**: Lớp bóng hình xa — đại vòm, cột đổ sập, khung nhà máy xa xăm; giữ khoảng trống bầu trời (`Sky`) khoảng **8–40%** khung hình để ánh sáng và nền trời thở tự nhiên.

#### Thao tác điêu khắc địa hình
1. **Phác khối & đục rỗng:** Dùng `Solid Brush (B)`, `Air Eraser (E)`, `Rectangle (U)`, `Line (N)`, `Flood Fill (G)`. Trên Tool Options Bar có thể bật **`Sym X`** để vẽ đối xứng hoàn hảo qua trục giữa Arena (rất tiện cho các đấu trường 1v1 / 2v2 công bằng; khi vẽ slope qua `Sym X`, ứng dụng tự lật chiều dốc đối xứng!).
2. **Dốc 45° (`Auto/Manual Slope`, phím `S`):**
   - 4 hướng chuẩn của Rain World: `◣` (`SLOPE_RIGHT_UP`, đáy trái đặc), `◢` (`SLOPE_LEFT_UP`, đáy phải đặc), `◤` (`SLOPE_RIGHT_DOWN`, trần trái đặc), `◥` (`SLOPE_LEFT_DOWN`, trần phải đặc).
   - Khi ô mục tiêu không chọn cố định 1 loại slope (hoặc khi bạn **giữ `Shift`**), công cụ sẽ **tự đọc các ô Solid liền kề** để chọn đúng hướng dốc vát góc.
3. **Sàn 1 chiều (`Platform`, phím `P`) & Tường kính (`Glass Wall`):**
   - `Platform` (`PLT`): Slugcat nhảy xuyên từ dưới lên và đứng trên mặt trên; bấm xuống + nhảy để rơi qua.
   - `Glass Wall` (`GLS`): Tường va chạm trong suốt, hữu ích khi muốn chặn biên vô hình mà vẫn giữ nền trời thoáng.
4. **Điêu khắc hữu cơ (`Organic Sculpt`) để phá dáng hộp vuông:**
   - Chọn `Organic Sculpt` trên thanh công cụ: kéo thả bình thường để tạo **đồi đá tự nhiên (`Hill`)**, hoặc **giữ `Shift` + kéo** để tạo **vòm cong (`Arch`)**; kéo chuột phải để đục hang hữu cơ.
   - Bấm trực tiếp 2 nút tự động hóa trên Tool Options Bar (hoặc trong menu `Arena`):
     - **`Erode Edges`**: Xói mòn tự nhiên các mép khối vuông và tự bổ sung dốc 45° (`autoSlopes`).
     - **`L3 Arches`** (`Arena → Organic Sculpt: Backdrop Framing (Arches)`): Tạo nhịp vòm kiến trúc trên tầng `L3`.
     - **`Arena → Organic Sculpt: Auto-Dress Edges`**: Tự điểm xuyết viền địa hình cho `L1` & `L2`.
5. **Sao chép, Dán & Lật đối xứng (`Marquee Select`, phím `M`):**
   - Kéo khung nét đứt Marching Ants bao vùng cần xử lý trên Active Layer (giữ `Shift` nếu vùng đó có Prop/Camera nằm trên).
   - Dùng nút trên Tool Options Bar hoặc menu `Edit`: `Copy (Ctrl+C)` → di chuyển chuột hoặc khung marquee đến chỗ mới → `Paste (Ctrl+V)`, `Fill`, `Clear (Del)`, **`Flip H`** (lật ngang — tự đảo hướng dốc `◣ ↔ ◢` và `◤ ↔ ◥`), **`Flip V`** (lật dọc — tự đảo `◣ ↔ ◤` và `◢ ↔ ◥`).

---

### 5.2. Đặt Cổng, Player Entrance, Shortcut Entrance & Path, Auto-Route Pipe, Creature Den & Arena Stamps

Đây là phần **quan trọng nhất** để một map Arena vận hành trơn tru không bị kẹt Slugcat hay lỗi không sinh quái.

#### Phân biệt rõ 5 loại nút/cổng trong Arena Studio

| Loại đối tượng | Công cụ / Huy hiệu trên Graph | Vai trò thực tế trong Rain World Arena |
| --- | --- | --- |
| **Room Entrance (Player Spawn)** | `Room Entrance` · Huy hiệu xanh lá **`E0, E1...`** | **Cổng sinh người chơi** (và lối vào phòng). Mỗi trận Competitive/Sandbox Arena cần tối thiểu **2–4** cổng `Room Entrance` đặt ở vị trí công bằng cho các Slugcat chui ra. |
| **Shortcut Entrance & Path** | `Shortcut Entrance` + `Shortcut Path` · Huy hiệu cyan **`S`** | **Đường ống tắt nội bộ** nối 2 miệng ống trong cùng Arena giúp người chơi và quái di chuyển nhanh giữa các tầng/khu vực (cần 2 đầu `Shortcut Entrance` nối với nhau bằng chuỗi chấm `Shortcut Dot` liên tục bên trong khối Solid). |
| **Creature Den** | `Creature Den` · Huy hiệu cam **`D0, D1...`** | **Hang sinh quái vật** dùng trong file `*_arena.txt` (mỗi dòng spawn sẽ chỉ định hang `0`, `1`, `0,1` hoặc `-1` cho ngẫu nhiên). |
| **Whack-a-Mole / Garbage Worm / Scavenger Hole** | `Whack-a-Mole Hole` (**`W`**), `Garbage Worm Hole` (**`GW`**), `Scavenger Hole` (**`SC0...`**) | Các lỗ đặc biệt của sinh vật: lỗ phục kích nối ống ngắn (`W`), hố sâu rác (`GW`), và hang vận chuyển Scavenger (`SC`). |
| **Blast-Door / Gate Arch Frame Stamp** | `Arena Stamp` → `Blast-Door / Gate Arch Frame` | **Cổng vòm kiến trúc/địa danh trang trí 9×9** trên L1/L2/L3 có khoảng trống 5×5 đi qua kèm thanh leo. |

> **Lưu ý cực kỳ quan trọng về Karma Gate:**  
> **Karma Gate thật** (cổng khóa biểu tượng Karma để qua vùng khác) thuộc về **Region Mod** (`world_XX.txt`, `locks.txt`, phòng `GATE_XX_YY`) và **KHÔNG dùng trong Arena Mode**. Trong Arena, mọi điểm xuất phát của người chơi dùng **`Room Entrance`** (`E0, E1...`), còn nếu muốn tạo cảm giác cửa hầm/cổng thép hoành tráng làm điểm nhấn trung tâm thì dùng Stamp **`Blast-Door / Gate Arch Frame`**!

#### Quy tắc vàng: "Vòng cổ đặc 3×3 + đúng 1 mặt hở" (`3×3 Solid Collar`)
Để Rain World nhận diện một miệng ống (`Shortcut Entrance`, `Room Entrance`, `Creature Den`) hợp lệ 100% và không báo lỗi Lint/softlock:
1. Ô chính giữa là `SHORTCUT_ENTRANCE` (trên `L1`).
2. Vùng **3×3 bao quanh nó** phải là **Solid (`SOL`)**, **NGOẠI TRỪ đúng 1 ô mặt hở (`Air`)** ở 1 trong 4 hướng chính (`Left`, `Right`, `Up`, `Down`) làm miệng chui ra vào.
3. Đối diện với mặt hở (phía sau miệng ống) là chuỗi chấm `Shortcut Dot` đi **vuông góc 4 hướng (không đi chéo)** bên trong tường đặc `Solid`, nối tới đầu cuối (`Room Entrance`, `Creature Den`, `Whack-a-Mole`, `Scavenger Hole`, hoặc một `Shortcut Entrance` khác). Không rẽ nhánh chữ T và không tự chạm vòng lặp.

> **Mẹo nhàn tay:** Khi dùng các công cụ `Room Entrance`, `Creature Den`, `Shortcut Entrance`, hoặc 3 Stamp cửa, Arena Studio **tự động dựng sẵn vòng cổ 3×3 chuẩn xác + ô trống thoát thân + ống bảo vệ** cho bạn! Chỉ cần chọn hướng mở `Open` (`← → ↑ ↓`) trên Tool Options Bar và click lên tường.

#### Cách dùng `Auto-Route Pipe` (Nối đường tắt 2 điểm tự động)
1. Chọn công cụ **`Shortcut Path / Auto-Route`** (nhóm `Pipes`), rồi bấm nút **`Auto-Route Pipe`** trên Tool Options Bar (hoặc đơn giản hơn: giữ phím **`Shift`** khi đang ở `Shortcut Path`).
2. **Click điểm thứ nhất** (bên trong biên vùng chơi) → thanh thông báo phía trên canvas sẽ hiện `Auto-Route Shortcut: Click destination tile · Esc to cancel`, kèm đường preview nét đứt màu cyan đi theo con trỏ chuột.
3. **Click điểm thứ hai** → Server tự động đóng vòng cổ 3×3 (`ensureCollars: true`) ở cả 2 đầu, suy đoán hướng mở tự nhiên nhất và chạy ống vuông góc nối liền hai miệng ống thành một đường tắt nội bộ hợp lệ!
4. Nếu muốn tự vẽ từng ô ống theo ý muốn, dùng sub-tool `Shortcut Path` và kéo chuột bình thường (chuột phải hoặc `Alt` để xóa chấm ống).

#### Đọc Đồ Thị Dây Nối Trực Tiếp (`Node Graph`)
Bật **`Node Graph`** ở đáy panel `Layers` (hoặc `View → Show Shortcut & Den Node Graph`) để kiểm tra mọi đường ống theo thời gian thực ngay trên canvas:
- **Xanh lá ngọc (`#34d399`) + huy hiệu `E0, E1...`**: Đường nối tới `Room Entrance` (Player Spawn) hợp lệ.
- **Cam (`#fb923c`) + huy hiệu `D0, D1...`**: Đường nối tới `Creature Den` hợp lệ.
- **Xanh lơ Cyan (`#22d3ee`) + huy hiệu `S`**: Đường tắt nội bộ (`InternalShortcut`) nối 2 miệng ống hợp lệ.
- **Tím (`#a78bfa`) + huy hiệu `W`**: Đường nối `Whack-a-Mole Hole` hợp lệ.
- **Vàng hổ phách (`#fbbf24`) + huy hiệu `SC0...`**: Đường nối `Scavenger Hole` hợp lệ.
- **Đỏ nét đứt nhấp nháy (`#ef4444`) + huy hiệu `!`**: Đường ống bị lỗi (`invalid`, `dead_end`, `loop`, hoặc `too_long`) — hãy kiểm tra xem miệng ống có hở quá 1 mặt, bị đứt chấm ống ở giữa, hoặc thiếu đầu cuối hay không.

#### 6 Arena Stamps Dựng Sẵn (`Arena Stamp` / `Catalog → Stamps`)
Chọn công cụ **`Arena Stamp`** hoặc mở tab **`Catalog → Stamps`**. Trước khi click đặt lên bản đồ, bạn sẽ thấy **bóng preview đa tầng (L1 cyan, L2 cam, L3 tím, ô mở xanh lá)** đi theo chuột:

| Tên Stamp | Kích thước | Tùy chỉnh hỗ trợ | Vật liệu mặc định | Thành phần tự dựng |
| --- | --- | --- | --- | --- |
| **`Framed Room Entrance`** | `7 × 5` | `Open (← → ↑ ↓)` + `Pipe (1–10)` | `Concrete` | Vòng cổ 3×3 + ô thoát khí + ống shortcut + điểm `Room Entrance` + khung L2 |
| **`Creature Den Pipe`** | `7 × 5` | `Open (← → ↑ ↓)` + `Pipe (1–10)` | `BigMetal` | Vòng cổ 3×3 + ống shortcut + điểm `Creature Den` + khung L2 |
| **`Shortcut Entrance Collar`** | `3 × 3` | `Open (← → ↑ ↓)` | *(vật liệu đang chọn)* | Vòng cổ 3×3 + miệng mở + 1 chấm shortcut chờ nối tiếp |
| **`Blast-Door / Gate Arch Frame`** | `9 × 9` | `Flip H` / `Flip V` | `Steel` | Cổng vòm công nghiệp L1/L2/L3 với lối đi 5×5 + thanh leo ngang & dọc |
| **`Organic Rock Pillar`** | `5 × 11` | `Flip H` / `Flip V` | `Rough Rock` | Cột đá 3 lớp loe đế/đỉnh có dốc 45°, thân sứt hữu cơ + thanh leo dọc bên sườn |
| **`Ruined Girder Bridge`** | `11 × 4` | `Flip H` / `Flip V` | `Scaffolding` | Cầu giàn với mặt `Platform`, thanh leo ngang gầm cầu, 2 đầu vát + khung giàn L2 |

---

### 5.3. Vật liệu môi trường (Materials), Tiles, Props & Catenary Ropes

#### Duyệt Catalog 6 Tab (`Right Dock → Catalog`)
Mở tab **`Catalog`** ở dock phải. 6 tab con gồm **`Mat` · `Tiles` · `Props` · `FX` · `Arena` · `Stamps`**, có ô tìm kiếm nhanh theo tên/tag và menu lọc `All Categories`.

#### Tô Vật Liệu (`Material Brush`)
1. Chọn một vật liệu trong `Catalog → Mat` (ví dụ `Concrete`, `Rough Rock`, `Steel`, `BigMetal`, `Dense Pipes`, `Scaffolding`...) — công cụ tự chuyển sang `Material Brush`.
2. Chọn tầng `L1 / L2 / L3` (phím `1 / 2 / 3`), chỉnh `Size (1–15)` (phím `[` / `]`), rồi tô trực tiếp lên các khối Solid/Slope.
3. Chuột phải hoặc giữ `Alt` để xóa vật liệu ô đó về `Default Material` của phòng.

#### Đặt Tile Đa Ô (`Tile Placer`, phím `T`)
1. Chọn một Tile trong `Catalog → Tiles` (hiển thị sẵn kích thước `W×H`, ví dụ `3×3`, `4×2`).
2. Di chuột trên canvas: **khung bóng preview trực tiếp** cho biết khả năng đặt tại vị trí đó:
   - **Xanh lá (Green):** Hợp lệ, mọi ô điều kiện đều khớp (ô đậm hơn là vị trí tâm `Tile Head`).
   - **Đỏ (Red):** Không hợp lệ (trùng `Tile Head` khác, ra ngoài biên, hoặc sai điều kiện Solid/Air ở tầng hiện tại / tầng kế sau).
3. Chọn **3 chế độ đặt (`Mode`)** trên Tool Options Bar:
   - **`normal`**: Kiểm tra chặt chẽ toàn bộ yêu cầu địa hình (`requirements` ở tầng hiện tại và `requirements2` ở tầng phía sau) và chống chồng lấn Tile khác. An toàn nhất khi trang trí lên địa hình đã khóa.
   - **`force`**: Bỏ qua kiểm tra khớp địa hình và cho phép đặt đè lên thân Tile khác (vẫn chặn trùng trực tiếp lên đầu `Tile Head` có yêu cầu) mà **không** sửa đổi Geometry bên dưới.
   - **`geometry`**: Vừa bỏ qua kiểm tra vừa **tự động khắc luôn địa hình Geometry** đúng theo mẫu yêu cầu của Tile (kể cả tầng kế sau nếu Tile 2 tầng). Rất nhanh khi dựng cấu trúc đặc thù!
4. **Xóa Tile:** Chuột phải (hoặc `Alt + Click`) vào Tile. Nếu giữ thêm **`Shift + Right-Click`**, ứng dụng xóa luôn cả phần Geometry của Tile đó.

#### Đặt & Biến Dạng Prop (`Prop Placer`)
1. Chọn Prop trong `Catalog → Props` (dùng 4 bộ lọc nhanh `All / Ropes / Standard / FezTree`).
2. Chỉnh thanh trượt **`Depth (0–29)`** trên Tool Options Bar:
   - `0–9` = Tầng `L1` (Tiền cảnh)
   - `10–19` = Tầng `L2` (Trung cảnh)
   - `20–29` = Tầng `L3` (Hậu cảnh)
3. Chỉnh `Scale` (`0.2–5`) và góc xoay ban đầu `Rot°` (`-180` đến `180`), rồi click lên canvas để đặt.
4. **Thao tác Photoshop trực tiếp trên Prop đã đặt:**
   - Click vào thân Prop để chọn và **kéo di chuyển**.
   - Kéo **4 điểm tròn ở 4 góc Quad** để kéo giãn/bẻ phối cảnh tự do.
   - Kéo **tay cầm xoay** nhô ra phía trên Prop để xoay trực quan.
   - Chuột phải vào Prop (hoặc chọn rồi bấm `Delete`) để xóa. Giữ **`Shift + Click`** nếu muốn đặt thêm một Prop mới ngay sát Prop cũ.
   - Trong `Right Dock → Inspect → Prop #i`, bạn có thể tinh chỉnh sâu `Depth Offset (0–29)`, `Render Time` (`preEffects` / `postEffects`), `Variation`, `Seed`, `Custom Color`.

#### Giăng Dây / Xích / Dây Leo Võng Tự Nhiên (`Catenary Rope / Wire`)
1. Vào `Catalog → Props` → bấm bộ lọc **`Ropes`** và chọn một loại dây (ví dụ `Wire`, `Big Chain`, `Thick Wire`, `Vine`...) — công cụ tự chuyển sang **`Catenary Rope / Wire`** (hoặc bấm `Draw Catenary Rope` trên Tool Options Bar).
2. Chỉnh `Depth (0–29)`, độ võng **`Sag (0–20)`**, và chế độ thả đầu **`Release`** (`None`: treo 2 đầu, `Left`: thả rũ đầu trái, `Right`: thả rũ đầu phải).
3. **Click điểm neo 1** → di chuyển chuột xem đường dây cong màu vàng hổ phách uốn lượn trực tiếp → **Click điểm neo 2** để đặt dây (chuột phải hoặc `Esc` để hủy điểm neo 1).
4. Chọn lại dây vừa đặt để chỉnh `Thickness` và `Release` trong `Inspect → Prop #i`.

---

### 5.4. Hiệu ứng môi trường (Effects Matrix Brush)

Các hiệu ứng của Drizzle (`Roughen`, `Erode`, `Root Grass`, `Foliage`, `Fern`, `Ivy`, `Slime`, `Barnacles`, `Rust`, `Wires`, `Chains`, `Cobwebs`...) được lưu dưới dạng **ma trận cường độ `0–100`** phủ lên từng ô bản đồ.

1. **Thêm Effect vào phòng:** Bấm nút **`+ Add Effect`** trên Tool Options Bar (khi đang chọn công cụ `Effects Matrix Brush`, phím **`F`**) hoặc vào `Catalog → FX`. Catalog chia sẵn 4 nhóm tuyển chọn:
   - *Natural & Surface* (`Slime`, `Rust`, `Barnacles`, `Rubble`, `Melt`, `DecalsOnlySlime`, `Sand`)
   - *Erosion & Weathering* (`Roughen`, `Erode`, `Super Erode`, `Super Melt`, `Destructive Melt`, `SlimeX3`, `Impacts`)
   - *Foliage & Overgrowth* (`Foliage`, `Root Grass`, `Fern`, `Ivy`, `Grass`, `High Fern`, `High Grass`, `Rain Moss`, `Hang Roots`, `Thick Roots`, `Seed Pods`, `Growers`, `Mini Growers`, `Clovers`, `Reeds`, `Little Flowers`, `Dandelions`)
   - *Industrial & Paint* (`Wires`, `Chains`, `Colored Wires`, `Colored Chains`, `BlackGoo`, `DarkSlime`, `Cobwebs`)
   - Bạn cũng có thể gõ vào ô Search để tìm trong toàn bộ Catalog Drizzle. Bấm `+ Add` để thêm vào phòng và chuyển ngay sang cọ tô.
2. **Tô cường độ trên Canvas (`F`):**
   - Chọn lớp Effect cần tô từ dropdown trên Tool Options Bar (hoặc danh sách `Inspect → Drizzle Effects Stack`).
   - Chọn chế độ **`Paint`** hoặc **`Erase`** (hoặc dùng chuột phải / `Alt` để tẩy nhanh).
   - Điều chỉnh **`Strength (1–100%)`**, **`Size (1–15)`**, và **`Hardness (10–100%)`** (độ cứng thấp tạo nét cọ chuyển mềm rất mượt cho rêu, cỏ, gỉ sét).
3. **Chỉnh tùy chọn riêng từng Effect (`Right Dock → Inspect → Drizzle Effects Stack`):**
   - Chọn Effect đang có để chỉnh: **`Layers`** (`All`, `1`, `2`, `3`, `1:st and 2:nd`, `2:nd and 3:rd`), **`Plant Color`** (`Color1`, `Color2`, `Dead`), **`Seed`**, **`3D Mode`**, và các **`Custom Options`** riêng của từng Effect.
   - Có 2 nút tiện ích nhanh: **`Fill Room 100%`** (phủ kín toàn phòng — rất hay dùng cho `Roughen` nhẹ) và **`Clear Matrix`** (xóa sạch vùng tô nhưng giữ nguyên cấu hình Effect).

---

### 5.5. Ánh sáng Chiaroscuro (Lightmap Brush), Nước, Môi trường, Resize Canvas & Cameras

#### Ánh sáng Chiaroscuro (`Lightmap Brush`, phím `L`)
Lightmap quy định vùng nào nhận ánh sáng mặt trời và vùng nào chìm trong bóng râm — yếu tố tạo nên chiều sâu điện ảnh đặc trưng của Rain World:
1. Chọn **`Lightmap Brush (L)`**. Bật mắt của lớp `Lightmap Chiaroscuro` trong `Layers` (mặc định `45%` opacity).
2. Trên Tool Options Bar, chọn **`Sunlit`** (tô vùng sáng nắng) hoặc **`Shaded`** (tô bóng tối). Giữ chuột phải hoặc `Alt` để đảo tạm 2 chế độ này rất nhanh!
3. Chỉnh **`Radius (1–15)`**, **`Feather (0.0–5.0)`** (độ mềm viền bóng), và **`Opacity (10–100%)`**.
4. **3 nút tự động hóa chiếu sáng cực mạnh trên Tool Options Bar:**
   - **`Cast Overhang Shadows`**: Tự động đổ bóng từ mái vòm/gờ đá trên `L1 & L2` kèm làm mịn (`blur` 2 lượt).
   - **`Blur`**: Làm mềm toàn bộ Lightmap để ánh sáng chuyển tự nhiên.
   - **`Fill Shaded`**: Phủ tối toàn phòng trước khi dùng cọ `Sunlit` đục các luồng sáng điểm (phong cách hang động/phế tích Chiaroscuro).
5. Chỉnh hướng chiếu mặt trời trong `Inspect → Environment, Water & Light → Sunlight Cast`: bật/tắt `Sunlight Cast`, đặt **`Sun Angle°`** và **`Cast Distance (1–30)`**.

#### Nước (`Water Surface`, phím `W`)
1. Chọn công cụ **`Water Surface (W)`** (con trỏ biến thành mũi tên kéo dọc `↕`).
2. **Kéo trực tiếp đường mực nước lên/xuống ngay trên canvas**! Kéo xuống thấp hơn biên đáy vùng chơi sẽ tự tắt nước (`Has Water = false`).
3. Trên Tool Options Bar (hoặc `Inspect → Environment, Water & Light`), bật/tắt **`Has Water`**, trượt **`Water Level`** (tính bằng số ô từ đáy vùng chơi), và bật/tắt **`Water In Front`** (quyết định mặt nước vẽ phía trước `L1` hay lùi sau `L1`).

#### Môi trường, Biên phòng & Đổi kích thước Canvas kiểu Photoshop
Trong `Inspect → Environment, Water & Light`:
- **`Default Material`**: Vật liệu nền mặc định áp cho các ô Solid chưa tô vật liệu riêng.
- **`Tile Seed`**: Hạt giống ngẫu nhiên cho hoa văn gạch/đá khi Drizzle render.
- **`Border`**: Chọn `solid` (viền kín) hoặc `passable` (biên hở).
- **`Resize Arena Canvas…`** (bấm nút `Resize W×H` hoặc `File → Resize Arena Canvas…`):
  - Nhập `New Width` (`20–350`) & `New Height` (`20–250`), hoặc bấm 1 trong 4 chip kích thước chuẩn.
  - Chọn ô trên **lưới neo 3×3 (`Anchor Point`)** kiểu Photoshop (Trên-Trái, Chính giữa, Dưới-Phải...) để giữ cố định địa hình hiện có tại góc mong muốn khi mở rộng hoặc cắt bớt bản đồ!

#### Bố trí Camera (`Camera Framing`, phím `C`)
Mỗi màn hình trong Rain World có khung nhìn **`70 × 40` ô** (khung nét đứt bên trong là vùng an toàn widescreen **`68.3 × 38.4` ô**):
- Chọn **`Camera Framing (C)`**:
  - **Kéo khung Camera** để căn bố cục màn hình.
  - **Kéo 4 chấm cam ở 4 góc** để bẻ phối cảnh góc nhìn (`Corner Warp`, có thể nhập số chính xác `Angle°` và `Offset 0..1` trong `Inspect → Camera #i`).
  - **Click vào vùng trống** (hoặc bấm `+ Add Camera`) để thêm camera mới; chọn camera rồi bấm `Delete` để xóa (luôn giữ ít nhất 1 camera).
  - Bấm **`Auto-Tile Cameras`** (hoặc `Arena → Auto-Tile Cameras`) để tự động sắp đều các camera phủ kín toàn bộ Arena.

---

### 5.6. Vật phẩm & Cấu hình Gameplay Arena (`*_settings.txt` & `*_arena.txt`)

Rain World Arena Studio biên tập trực tiếp cả 2 file cấu hình gameplay cạnh bản đồ mà không phải gõ tay tọa độ pixel:

#### Đặt Vật Phẩm, Ánh Sáng Động & Âm Thanh (`Arena Item / Light` & `Ambient Sound`)
Chọn công cụ **`Arena Item / Light`** (hoặc mở `Catalog → Arena` để bấm chọn trực tiếp):
1. **`MultiplayerItem` (23 loại):**
   - *Weapons*: `Spear`, `Rock`, `ElectricSpear`, `LillyPuck`
   - *Explosives*: `ExplosiveSpear`, `Bomb` (Scavenger Bomb), `SporePlant` (Beehive), `FirecrackerPlant` (Cherrybomb), `FireEgg`, `SingularityBomb`
   - *Utilities*: `FlashBang`, `FlareBomb`, `Lantern`, `PuffBall` (Spore Puff), `VultureMask`, `BubbleGrass` (Bubble Weed), `FlyLure` (Batnip)
   - *Foods*: `Mushroom`, `SlimeMold`, `DangleFruit` (Blue Fruit), `WaterNut` (Bubble Fruit), `GlowWeed`, `GooieDuck`
   - Chọn item rồi bấm lên canvas để đặt; bấm lại vào item để chỉnh **`Spawn Chance (0–1)`** hoặc đổi loại trong `Inspect → Arena Object #i`.
2. **`Food / Flora` (13 loại):** `DangleFruit`, `WaterNut`, `SeedCob`, `JellyFish`, `SlimeMold`, `Mushroom`, `BubbleGrass`, `FlyLure`, `PuffBall`, `FirecrackerPlant`, `SporePlant`, `Lantern`, `FlareBomb`.
3. **`Insect / Firefly` (10 loài):** `ButterflyA`, `FireFly`, `RockFlea`, `SandGrub`, `SporeCloud`, `RedSwarmer`, `Wasp`, `Moth`, `Cicada`, `Beetle` — chỉnh `Species` và `Density (0–1)` trong `Inspect`.
4. **Ánh sáng động (`LightBeam`, `LightSource`, `SpotLight`):**
   - **`LightBeam`**: Chỉnh `W` (rộng), `L` (dài), `Angle°` trên Tool Options Bar trước khi đặt. Sau khi đặt, bấm chọn tia sáng rồi **kéo trực tiếp tay cầm tròn màu cyan ở đầu tia** để xoay hướng và kéo dài/thu ngắn tia nắng trực quan! Tinh chỉnh `Alpha`, `Sun`, `Color` trong `Inspect`.
   - **`LightSource` & `SpotLight`**: Bấm chọn rồi **kéo tay cầm tròn bên mép phải vòng tròn** để thay đổi bán kính chiếu sáng ngay trên canvas! Chỉnh `Radius`, `Alpha`, `Color` (`White`, `Environment`, `EffectColor1`, `EffectColor2`) trong `Inspect`.
5. **`AmbientSound`** (công cụ riêng ở nhóm `Arena` hoặc chọn trong dropdown):
   - Hỗ trợ `OMNI` (toàn phòng), `SPOT` (khoanh vùng tròn bán kính), `DIRECTIONAL` kèm 11 file âm thanh môi trường phổ biến (`AM_ENV-NatWind.ogg`, `AM_ENV-WaterCave.ogg`, `AM_IND-Factory02.ogg`, `SO_WAT-OpenFlow.ogg`...).
6. Mọi đối tượng Arena đều có thể **kéo để di chuyển**, **chuột phải để xóa**, hoặc chọn rồi bấm `Delete`.

#### Cấu hình Thông số Môi trường Toàn phòng (`Inspect → Arena _settings.txt Globals`)
- **`DangerType`**: `Rain`, `Flood`, `FloodAndRain`, `None`, `Blizzard`, `AerieBlizzard`.
- 6 thanh trượt `0.00–1.00`: **`RainIntensity`**, **`Grime`**, **`CeilingDrips`**, **`Clouds`**, **`RandomItemDensity`**, **`RandomItemSpearChance`**.
- Nhớ bấm **`Save _settings.txt`** sau khi điều chỉnh các thông số này!

#### Lập Lịch Đợt Quái Theo Từng Hang (`Inspect → Creature Dens (_arena.txt)`)
1. Phía trên hiển thị tất cả các hang quái đã đặt trong map dưới dạng nút **`D0`, `D1`, `D2`...** (bấm vào từng nút để nhảy thẳng camera tới hang đó).
2. Nhập **`Goal / Food Score Target`** (nếu muốn đặt mục tiêu điểm/thức ăn).
3. Bấm **`+ Add Spawn`** để thêm đợt quái mới:
   - Chọn loài quái từ 5 nhóm đầy đủ (`Lizards`, `Aerial & Sky`, `Arachnids & Centipedes`, `Aquatic & Ground`, `Apex & Hazards`).
   - **`Dens / -1`**: Điền chỉ số hang muốn sinh (ví dụ `0`, `0,1`, hoặc `-1` để chọn ngẫu nhiên mọi hang).
   - **`Count`**: Số lượng (ví dụ `1`, `2`, hoặc khoảng ngẫu nhiên `1-2`).
   - **`Chance`**: Xác suất xuất hiện (`0` đến `1`).
4. Bấm **`Save _arena.txt`** để ghi ra đĩa.

---

## 6. Chế Độ 2 — Live 60 FPS Palette LUT & Drizzle Render (`Preview & Palette LUT`)

Chuyển sang tab **`Preview & Palette LUT`** ở giữa thanh Top Menu Bar để biến bản đồ thiết kế thành hình ảnh đồ họa Rain World thực thụ và thử màu trực tiếp ở tốc độ **60 FPS**.

### Bước 1: Render phòng bằng trình biên dịch Drizzle chính chủ
- Bấm nút màu cyan **`Render with Drizzle`** (hoặc `Render Drizzle` trên thanh Top Menu Bar).
- Ứng dụng tự gọi `Rained.Console` (Drizzle) biên dịch toàn bộ hình học, vật liệu, tiles, props, effects và lightmap thành các bộ đệm màn hình `*_1.png`, `*_2.png`... (lưu trong `rendered/`).
- Nếu chưa từng render, màn hình sẽ hiện thông báo `No Rendered Screens Yet` kèm nút **`Render Arena with Drizzle`** ngay giữa sân khấu.

### Bước 2: Xem từng Camera hoặc Toàn cảnh Panorama ghép nhiều Camera
Ở mục **`Screen & Panorama Source`** (sidebar trái):
- Mặc định khi Arena có từ 2 camera trở lên, ứng dụng tự chọn **`★ Full Scene Panorama (<N> cams · Live LUT)`** — ghép liền toàn bộ các camera thành 1 bức tranh toàn cảnh duy nhất và vẫn chạy đổi màu Palette 60 FPS trực tiếp!
- Bạn cũng có thể chọn soi kỹ từng màn hình riêng (`Cam 1`, `Cam 2`...) hoặc các ảnh PNG tĩnh.
- Bấm **`Export Stitched Panorama PNG`** để xuất file ảnh toàn cảnh đã áp màu Palette hiện tại ra đĩa (rất tiện làm ảnh khoe hoặc kiểm tra tổng thể).

### Bước 3: Thử 126 Palette, FadePalette, Darkness & Effect Colors ở 60 FPS
- **`Primary Palette #`**: Xem dải màu `32×16` sống động, bấm `<` / `>` để duyệt tuần tự, gõ số vào ô `Filter 126 palettes by #…`, hoặc bấm thẳng vào lưới chọn 126 Palette (mỗi ô đã cache hiện sẵn vạch gradient màu Trời → Tiền cảnh L1).
- **`Fade Palette (Optional)`** & **`Fade Strength (0–100%)`**: Pha trộn mượt sang một Palette thứ hai giống cơ chế chuyển vùng/thời tiết của Rain World.
- **`Darkness (Day ↔ Night Row, 0–100%)`**: Xem trước độ tối/sáng khi trời tối dần trong game.
- **`Effect Colors (0–19)`**: Thử trực tiếp **`EffectColorA`** và **`EffectColorB`** với đủ 20 màu hiệu ứng chuẩn (`standard pink`, `neon cyan`, `GW yellow`, `red`...) lấy từ `effectcolors.png`.

### Bước 4: Đọc chỉ số thẩm mỹ (`Drizzle Taste Telemetry`) & So sánh `Before / After Split`
- Bảng **`Drizzle Taste Telemetry`** ở cuối sidebar trái đo thời gian xử lý `LUT (ms)` và tự phân tích chất lượng khung hình theo chuẩn mỹ thuật Rain World:
  - **`Sky`**: lý tưởng **`8% – 40%`** (xanh lá khi đạt chuẩn, tránh phòng quá bí hoặc quá trống).
  - **`Sunlit`**: lý tưởng **`18% – 72%`** (đảm bảo tương phản Chiaroscuro sáng/tối rõ rệt).
  - **`L1 : L2 : L3`**: tỷ lệ phân tầng độ sâu 3 lớp.
  - **`Effect Coverage`**: phần trăm phủ hiệu ứng bề mặt.
- Bấm **`Before / After Split`** trên thanh công cụ sân khấu để bật màn hình chia đôi, kéo thanh trượt dọc ở giữa qua lại; có thể chọn bên trái (`Before`) hiển thị **`Before: Geometry Mockup`** (bản vẽ khối) hoặc **`Before: Raw Drizzle Buffer`** (ảnh thô chưa qua LUT). Bấm **`Fit` / `1:1 px`** hoặc nút toàn màn hình (`Expand Preview Fullscreen`) để soi từng pixel.

### Bước 5: Khóa màu chính thức vào game
Khi đã ưng ý hoàn toàn với bảng màu, bấm **`Save Palette to _settings.txt`** — ứng dụng sẽ ghi ngay `Palette`, `FadePalette`, `EffectColorA`, `EffectColorB` vào file `*_settings.txt` của Arena.

---

## 7. Chế Độ 3 — QA, Playtest, Đóng Gói & Deploy Vào Game (`QA & Deploy`)

Chuyển sang tab **`QA & Deploy`** trên thanh Top Menu Bar. Màn hình gồm **4 thẻ điều khiển chuyên sâu**:

### Thẻ 1: `QA Lint & Slugcat Playtest`
- Bấm **`Run Lint & Playtest`** để kiểm tra toàn diện cấu trúc phòng và mô phỏng di chuyển thực tế của Slugcat (nhảy, bám tường, leo cột, chui ống tắt):
  - **`Playability Score`** (`0–100`, xếp hạng `GRADE A / B / C / D / F`) và **`% Reachable`** (tỷ lệ mặt sàn Slugcat có thể đi tới được từ các cổng xuất phát).
  - 3 ô thống kê nhanh: **`Exits (Spawns)`**, **`Creature Dens`**, và **`Pipe Traces` (`Valid / Total`)**.
  - **Danh sách lỗi tương tác (`Issues`):** Liệt kê cả lỗi **`LINT`** (vòng cổ 3×3 sai, thiếu camera, thiếu entrance...) và lỗi **`PLAYTEST`** (hố softlock không leo lên được, bục cô lập không với tới, kèm `Hint` gợi ý cách sửa).
  - **Nhảy ngay đến vị trí lỗi:** Click trực tiếp vào bất kỳ dòng lỗi nào có huy hiệu tọa độ `(x, y)` → Studio lập tức chuyển về chế độ `Editor`, phóng to đúng vào ô lỗi đó và phát **vòng tròn ping màu cyan**! (Bạn cũng có thể bật mắt lớp `Playtest Heatmap` trong `Layers` để xem bản đồ nhiệt xanh lá = đi tới được, cam = đứng được nhưng bị cô lập, đỏ nhấp nháy = hố softlock.)

### Thẻ 2: `Arena Mod Packager & Safe Deployer`
- Huy hiệu **`SAFE PATH`** xác nhận đích ghi duy nhất được phép:  
  `Rain World/RainWorld_Data/StreamingAssets/mods/<modId>/`
- Điền thông tin mod:
  - **`Mod ID`** (chữ thường/số/gạch dưới, tự tạo từ tên Arena), **`Mod Display Name`**, **`Author`**, **`Version`**, **`Arena Name`**, **`Description`**.
  - Tích chọn **`Auto-generate 426×240 + 100×50 thumbs (Pal <n>)`**: tự động tạo đồng thời ảnh bìa mod **`thumbnail.png` (`426×240`)** và ảnh đại diện chọn màn trong menu Competitive/Sandbox **`levels/<arena>_thumb.png` (`100×50`)** sử dụng đúng bảng màu Palette của `*_settings.txt`!
  - Tích chọn **`Deploy to Rain World mods/`** nếu muốn chép thẳng vào game (bỏ tích nếu chỉ muốn đóng gói cục bộ trong `my-mods/<slug>/mod/`).
- Bấm **`Package & Deploy Arena Mod`**. Hộp kết quả bên dưới sẽ hiển thị đường dẫn đã deploy, kích thước & dung lượng các thumbnail đã tạo, và bất kỳ cảnh báo/lỗi nào nếu có.

### Thẻ 3: `Live Rained GUI Bridge`
Nếu bạn muốn mở song song ứng dụng desktop `Rained.exe` để chỉnh những chi tiết quen tay trên Rained bản desktop:
- Xem trạng thái **`● CONNECTED`** / **`○ OFFLINE`**.
- **`Launch Rained GUI`**: Khởi động `Rained.exe` có cài sẵn script autoload Lua Bridge.
- **`Push Room to Rained`**: Đẩy phòng Arena hiện tại sang cửa sổ `Rained.exe`.
- **`Reload from Disk`**: Nạp lại các thay đổi từ `Rained.exe` (hoặc chỉnh sửa bên ngoài) về Arena Studio.

### Thẻ 4: `Arena UAT Checklist & Rain World Log Inspector`
- **`Persisted Arena UAT Checklist`** (lưu tự động tại `.workflow/uat.json`): Gồm các bước nghiệm thu trong game thực tế (bật mod trong menu Remix không lỗi, hiển thị đúng palette/ánh sáng, xuất hiện trong Competitive/Sandbox kèm thumbnail `100×50`, kiểm tra player spawn/vũ khí/hang quái 2+ vòng, kiểm tra không có hố softlock...). Đánh dấu checkbox, chuyển trạng thái `pending / pass / fail / blocked`, thêm mục kiểm tra tùy chỉnh, hoặc bấm `Reset Defaults`.
- **`Rain World Log Inspector`**: Sau khi mở game Rain World chơi thử, bấm **`Inspect Logs`** để đọc trực tiếp `BepInEx\LogOutput.log` và `exceptionLog.txt`, lọc theo từ khóa hoặc chỉ xem `Errors/Warnings`, nhận nhãn sức khỏe **`clean` / `warnings` / `errors`** ngay trong Studio.

---

## 8. Workflow Chuẩn 6 Bước (Tự Làm & Đồng Tác Cùng AI)

Quy trình này đồng bộ hoàn toàn với Playbook chuẩn của workspace ([`modding-knowledge/WORKFLOW.md`](../../modding-knowledge/WORKFLOW.md)):

### Bước 1 — Lên ý tưởng & Khởi tạo (`Spec & New Arena`)
- Mở `File → New Arena Project… (Ctrl+N)`, chọn cỡ Arena (`1×1`, `2×1`, `1×2`, hoặc `2×2`), chọn `Default Material`, bật `Organic Sculpt Starter Terrain + L3 Arches` nếu muốn tránh khởi đầu dạng hộp vuông.

### Bước 2 — Dựng khung Gameplay & Kiểm chứng Playtest (`Blockout & Playtest Gate`)
- Ở chế độ `Editor`, dùng `Solid Brush (B)`, `Air Eraser (E)`, `Platform (P)`, `Vertical/Horizontal Pole (V/H)` phác khung sàn, đường chạy vòng tròn (loops) và các tuyến leo trên tầng `L1`.
- Đặt tối thiểu **2–4 `Room Entrance`** (cho người chơi), **2–4 `Creature Den`** (cho quái), và nối **1–2 `Auto-Route Pipe`** nội bộ. Kiểm tra `Node Graph` đảm bảo **0 dây đỏ nhấp nháy**.
- Chuyển sang **`QA & Deploy` → `Run Lint & Playtest`**, sửa hết lỗi đỏ/softlock sao cho đạt **`Playability Score >= 80`** và tỷ lệ Reachable cao trước khi trang trí!

### Bước 3 — Điêu khắc 3 lớp & Trang trí nghệ thuật (`Sculpt, Dressing & Chiaroscuro`)
- Tạo Snapshot mốc `post-blockout` trong `History → Snaps`.
- Chạy `Organic Sculpt` (`Erode Edges`, `L3 Arches`, dốc `S`) để phá hết góc vuông thô.
- Chuyển sang tầng `L2` (phím `2`) và `L3` (phím `3`) dựng khung kiến trúc, cột trụ (`Organic Rock Pillar`), cầu giàn (`Ruined Girder Bridge`), cổng vòm (`Blast-Door / Gate Arch Frame`).
- Tô `Material Brush`, đặt `Tiles (T)`, bố trí `Props` theo đúng tầng `Depth 0–29`, giăng `Catenary Rope` tạo nhịp dẫn mắt.
- Thêm 3–5 `Effects (F)` phối hợp vừa phải (ví dụ `Roughen` + `Erode` + `Root Grass/Ivy` + `Slime/Rust` hoặc `Wires`).
- Bấm **`Cast Overhang Shadows`** trên `Lightmap Brush (L)`, sau đó tô `Sunlit`/`Shaded` tạo điểm nhấn Chiaroscuro.
- Chuyển sang `Arena Item / Light` đặt vũ khí (`Spear`, `Rock`, `Bomb`), ánh sáng động (`LightBeam`, `LightSource`), âm thanh (`AmbientSound`), và cấu hình đợt quái trong `Inspect → Creature Dens (_arena.txt)`.

### Bước 4 — Render Drizzle & Khóa Bảng Màu 60 FPS (`Preview & Palette LUT`)
- Chuyển sang **`Preview & Palette LUT`** → bấm **`Render with Drizzle`**.
- Quan sát **`★ Full Scene Panorama`** cùng `Before / After Split` và chỉ số `Drizzle Taste Telemetry` (`Sky 8–40%`, `Sunlit 18–72%`).
- Thử các Palette + `FadePalette` + `EffectColorA/B` cho tới khi không khí đấu trường nổi bật nhất → bấm **`Save Palette to _settings.txt`**.

### Bước 5 — Đồng Tác Cùng AI Chống Ghi Đè (`Co-Edit with Anti-Overwrite Snapshot/Diff + Feedback Pins`)
Khi bạn muốn sửa tay trong Arena Studio rồi nhờ AI hoàn thiện tiếp (hoặc ngược lại) mà **tuyệt đối không bị ghi đè công sức của nhau**:
1. **Trước khi giao cho AI:** Bấm `Ctrl+S` lưu phòng, vào `History → Snaps` tạo một Snapshot đặt tên rõ ràng (ví dụ `user-layout-v2`).
2. **Thả ghim chỉ định vị trí cho AI:** Chọn công cụ **`Feedback Pin`** (nhóm `Review`), click thẳng vào những điểm bạn muốn AI sửa trên canvas, chọn danh mục (`gameplay / aesthetics / shortcut / lighting / bug`), gõ yêu cầu cụ thể (ví dụ: *"Thêm cột leo ở đây và tạo khe nắng chiếu xuống cầu"*), bấm `Enter` để lưu vào `.workflow/feedback.json`.
3. **Khi AI nhận việc:** AI sẽ chạy `rained_room_snapshot` + `rained_room_diff` và đọc toàn bộ open Feedback Pins trước khi sửa bất kỳ ô nào, đảm bảo tôn trọng mọi nét bạn vừa vẽ tay.
4. **Kiểm tra lại sau khi AI làm xong:** Mở lại `History → Snaps` → bấm **`Diff`** so sánh với mốc trước đó để xem chính xác AI đã đổi bao nhiêu ô địa hình/Tiles/Props/Effects/Lightmap; nếu không ưng ý, bấm **`Restore`** để quay lại tức thì!

### Bước 6 — Đóng Gói, Deploy & Nghiệm Thu Trong Game (`Deploy & UAT`)
- Chuyển sang **`QA & Deploy`**, chạy lại **`Run Lint & Playtest`** một lần cuối.
- Kiểm tra thông tin `Mod ID / Display Name / Arena Name`, bật tự tạo thumbnail `426×240` + `100×50`, bấm **`Package & Deploy Arena Mod`**.
- Mở game **Rain World v1.11.8** → vào menu **Remix** bật mod → vào **Arena (Competitive / Sandbox)** kiểm tra thumbnail `100×50` và chơi thử tối thiểu 2 vòng với quái AI.
- Quay lại Studio → bấm **`Inspect Logs`** xác nhận trạng thái `clean`, và tích hoàn thành toàn bộ **`Arena UAT Checklist`**.

---

## 9. Xử Lý Sự Cố Thường Gặp (Troubleshooting)

### 1. Entrance / Den hiện dây đỏ nét đứt nhấp nháy (`!`) hoặc không nhận node
- **Nguyên nhân:** Miệng ống (`SHORTCUT_ENTRANCE`) vi phạm quy tắc **3×3 Solid Collar** (bị hở từ 2 mặt trở lên, hoặc bị bịt kín cả 4 mặt), đường `Shortcut Dot` bị đứt quãng / đi chéo / rẽ nhánh chữ T, hoặc chưa có đầu cuối (`Room Entrance` / `Creature Den` / miệng `Shortcut Entrance` đối ứng).
- **Cách sửa nhanh:** Xóa cụm ống lỗi rồi đặt lại bằng công cụ **`Room Entrance`** / **`Creature Den`** / **`Auto-Route Pipe`** hoặc 3 Stamp cửa chuẩn — công cụ sẽ tự xây lại vòng cổ 3×3 hợp lệ 100%. Sau đó vào `QA & Deploy` → `Run Lint & Playtest` để xác nhận sạch lỗi.

### 2. Vào `Preview & Palette LUT` nhưng chưa thấy ảnh màn hình (`No Rendered Screens Yet`)
- **Nguyên nhân:** Phòng mới tạo hoặc chưa từng biên dịch bằng Drizzle nên thư mục `rendered/` chưa có file `*_1.png`.
- **Cách sửa:** Bấm **`Render with Drizzle`** ngay trên thanh công cụ (hoặc nút giữa màn hình). Đợi tiến trình render chạy xong, ảnh sẽ tự động tải lên sân khấu. Nếu vừa render từ bên ngoài (CLI / Rained GUI), bấm biểu tượng làm mới (`RefreshCw`) bên cạnh `Screen & Panorama Source`.

### 3. Lỗi trùng cổng (`EADDRINUSE` trên cổng `4174` hoặc `5173`)
- **Nguyên nhân:** Đã có một phiên bản `arena-studio` hoặc `rained-workbench` đang chạy ngầm trên cùng cổng.
- **Cách sửa:** Tắt terminal đang chạy phiên cũ (`Ctrl+C`), hoặc chạy trên cổng khác:
  ```powershell
  npm --prefix apps/arena-studio start -- --port 4180
  # Hoặc với rained-workbench:
  node rained-mcp/bin/rained-workbench.js my-mods/skyward-reliquary/work/skyward_reliquary.txt --port 4180 --open
  ```

### 4. Lỗi đường dẫn Drizzle (`Rained.Console` không chạy hoặc báo thiếu Data)
- **Nguyên nhân:** Cấu hình `rained-mcp` không tìm thấy thư mục `rained_v2.5.1_win-x64/` hoặc file cấu trúc phòng bị lỗi trước khi render.
- **Cách kiểm tra:** Chạy lệnh kiểm tra môi trường từ gốc workspace:
  ```powershell
  node rained-mcp/bin/rained-cli.js env
  ```
  Đảm bảo đường dẫn `rainedConsoleExe` và `dataDir` đều hợp lệ, phòng đã được lưu (`Ctrl+S`), và có ít nhất 1 Camera.

### 5. Lỡ vẽ hỏng hoặc xóa nhầm nhiều chi tiết — Cách hoàn tác an toàn
- **Sửa lỗi vừa mới làm (trong phiên):** Bấm `Ctrl+Z` (hỗ trợ 100 bước) hoặc mở **`Right Dock → History → Steps`** và bấm chọn thẳng bước ngay trước khi lỗi xảy ra.
- **Quay về trạng thái trước cả phiên chỉnh sửa hoặc trước khi AI sửa:** Mở **`Right Dock → History → Snaps`**, tìm mốc `studio-pre-edit` (do Studio tự tạo trước lần sửa đầu tiên) hoặc mốc bạn đã lưu thủ công, bấm **`Diff`** để xem trước thay đổi, rồi bấm **`Restore`** để khôi phục trọn vẹn cả file phòng `.txt` lẫn Lightmap `.png`!

### 6. Không vẽ được lên Canvas (hiện thông báo `"Layer X is locked"`)
- **Nguyên nhân:** Tầng hiện tại (`Layer 1/2/3`, `Props`, `Effects`, `Lightmap`, `Cameras`, `Water`, `Arena Objects`, hoặc `Pins`) đang bật biểu tượng **Khóa (`Lock`)** màu vàng trong tab `Layers`.
- **Cách sửa:** Vào `Right Dock → Layers`, bấm vào biểu tượng ổ khóa trên hàng tương ứng để mở khóa (`Unlock`), hoặc bấm `Reset All Layer Visibility & Opacity` ở đáy panel.

### 7. `rained-workbench.js` mở bản Fallback nhẹ thay vì Photoshop Arena Studio
- **Nguyên nhân:** `apps/arena-studio/` chưa được build thư mục `dist/` (hoặc bạn đã truyền `--fallback`).
- **Cách sửa:** Chạy build 1 lần:
  ```powershell
  npm --prefix apps/arena-studio run build
  ```
  Lần sau chạy `node rained-mcp/bin/rained-workbench.js <room.txt> --open`, launcher sẽ tự động khởi chạy **Rain World Arena Studio**.
