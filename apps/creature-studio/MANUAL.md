# Rain World Creature Studio — Sổ Tay Hướng Dẫn Chi Tiết (Instruction Manual)

> **Phiên bản áp dụng:** `@rainworld-studio/creature-studio` v1.0.0 — Tương thích **Rain World v1.11.8 (Watcher DLC v1.5)** & **Fisobs v5.1.1**  
> **Thư mục ứng dụng:** `apps/creature-studio/` · **Tài liệu kỹ thuật (English):** [`README.md`](./README.md) · **Kiến trúc đa ứng dụng:** [`apps/README.md`](../README.md)

Sổ tay này hướng dẫn chi tiết toàn bộ quy trình thiết kế, vẽ hình thể/sprite, cấu hình thông số sinh học, ma trận hệ sinh thái, AI & hành vi tương thích Watcher, đăng ký Arena Sandbox, sinh mã nguồn C# (`.NET Framework 4.8`), biên dịch DLL tự động, triển khai (Deploy) an toàn vào game, kiểm tra log & hoàn tất kiểm thử UAT với **Rain World Creature Studio**.

> **Quy ước ký hiệu trong tài liệu:** Tất cả tên tab, nút bấm, nhãn thông số trên giao diện, tên class/API C# và đường dẫn file đều giữ nguyên **tiếng Anh chính xác như trong ứng dụng** và đặt trong dấu `` `...` `` (ví dụ: `Anatomy & Sprites`, `Auto Silhouette`, `CreatureFormula`, `mod/modinfo.json`) kèm giải thích bằng tiếng Việt để bạn đối chiếu 1:1 với giao diện thực tế.

---

## Mục Lục

1. [Giới Thiệu & Yêu Cầu Hệ Thống](#1-giới-thiệu--yêu-cầu-hệ-thống)
2. [Cài Đặt & Khởi Chạy](#2-cài-đặt--khởi-chạy)
3. [Giải Phẫu Giao Diện (UI Anatomy) & Phím Tắt](#3-giải-phẫu-giao-diện-ui-anatomy--phím-tắt)
4. [Chọn Đúng Kiến Trúc Mod (3 Tiers & 3 Starter Blueprints)](#4-chọn-đúng-kiến-trúc-mod-3-tiers--3-starter-blueprints)
5. [Hướng Dẫn Từng Tab Chi Tiết](#5-hướng-dẫn-từng-tab-chi-tiết)
   - [Tab 1: `Anatomy & Sprites`](#tab-1-anatomy--sprites)
   - [Tab 2: `In-Game Render`](#tab-2-in-game-render)
   - [Tab 3: `Stats & Formula`](#tab-3-stats--formula)
   - [Tab 4: `Relationships`](#tab-4-relationships)
   - [Tab 5: `AI & Behavior`](#tab-5-ai--behavior)
   - [Tab 6: `Sound & SFX`](#tab-6-sound--sfx)
   - [Tab 7: `Sandbox & Spawner`](#tab-7-sandbox--spawner)
   - [Tab 8: `C# Code Preview`](#tab-8-c-code-preview)
   - [Tab 9: `Build, Deploy & UAT`](#tab-9-build-deploy--uat)
6. [Quy Trình Cộng Tác Với AI (AI Co-Editing Workflow)](#6-quy-trình-cộng-tác-với-ai-ai-co-editing-workflow)
7. [Khắc Phục Sự Cố (Troubleshooting)](#7-khắc-phục-sự-cố-troubleshooting)

---

## 1. Giới Thiệu & Yêu Cầu Hệ Thống

### Mục đích của Rain World Creature Studio
Theo kiến trúc **One App Per Mod Category** của workspace (xem [`apps/README.md`](../README.md)), **Rain World Creature Studio** là ứng dụng web chuyên biệt 100% cho việc tạo và biên dịch **Creature Mod** (biến thể sinh vật hoặc sinh vật độc lập mới) và **Carryable Item Mod** (vật phẩm, vũ khí, thức ăn, cổ vật cầm ném mới) dành cho **Rain World `v1.11.8` (Watcher DLC `v1.5`)**.

Ứng dụng được tách biệt hoàn toàn khỏi trình sửa map Arena (`apps/arena-studio/`) hay Region Studio để mọi công cụ đều tập trung vào giải phẫu sinh vật (`BodyChunks`, `ChunkConnections`, `Appendages`), màu sắc/sprite (`Futile` PNG & Sandbox Icon), `CreatureFormula`, ma trận `Relationships`, `ArtificialIntelligence` Trackers, và biên dịch C# `dotnet build` ra DLL chạy trực tiếp trong Rain World.

### Yêu cầu môi trường
Ứng dụng tự động quét môi trường qua `GET /api/env` và hiển thị kết quả trên thanh `StatusBar`:

| Thành phần | Yêu cầu cụ thể | Ghi chú |
|---|---|---|
| **Node.js** | `>= 22.0.0` | Dùng để chạy Express server & Vite frontend |
| **.NET SDK** | Bản hỗ trợ target **`net48`** (ví dụ `.NET SDK 8/9/10/11`) | File `.csproj` sinh ra tự tham chiếu gói NuGet `Microsoft.NETFramework.ReferenceAssemblies` (`1.0.3`), `LangVersion=latest`, `Nullable=enable` |
| **Rain World + BepInEx** | **Rain World `v1.11.8` (Watcher `v1.5`)** đã cài BepInEx | Cần các DLL cốt lõi: `BepInEx\core\{BepInEx,Mono.Cecil,MonoMod.RuntimeDetour,MonoMod.Utils}.dll`, `BepInEx\utils\PUBLIC-Assembly-CSharp.dll`, `BepInEx\plugins\HOOKS-Assembly-CSharp.dll`, và `RainWorld_Data\Managed\{Assembly-CSharp-firstpass,UnityEngine,UnityEngine.CoreModule}.dll` |
| **Fisobs `v5.1.1`** | Bắt buộc cho **Tier 2** (`Critob`) & **Tier 3** (`Fisob`); **không cần** cho **Tier 1** (`CWT`) | Đặt tại `Rain World\RainWorld_Data\StreamingAssets\mods\fisobs\newest\plugins\Fisobs.dll` (tự dự phòng `mods\fisobs\plugins\Fisobs.dll`) |

### Hàng rào an toàn (Safety Guardrails)
1. **Chỉ chạy nội bộ (`127.0.0.1`):** Server từ chối bind ra mọi địa chỉ không phải loopback.
2. **Không bao giờ sửa thư mục lõi:** `Rain World\`, `rained\`, `rained_v2.5.1_win-x64\`, và các mod tham khảo luôn ở chế độ chỉ đọc (read-only). Ngoại lệ duy nhất là khi bạn chủ động bấm Deploy, ứng dụng chỉ ghi vào `Rain World\RainWorld_Data\StreamingAssets\mods\<modId>\`.
3. **Chặn ghi đè Mod gốc & Fisobs:** Danh sách bảo vệ `PROTECTED_DEPLOY_MOD_IDS` chặn tuyệt đối các ID: `watcher`, `moreslugcats`, `rwremix`, `jollycoop`, `expedition`, `devtools`, và `fisobs`.
4. **Kiểm tra chữ ký PNG thật:** Mọi file sprite/icon tải lên đều được kiểm tra 8-byte PNG header & kích thước IHDR để ngăn file lỗi hoặc đường dẫn vượt thư mục.

---

## 2. Cài Đặt & Khởi Chạy

### Cách nhanh nhất trên Windows (Double-Click Launcher)
Bạn không cần gõ lệnh thủ công — chỉ cần **nhấp đúp** vào tệp khởi chạy đặt sẵn ngay tại thư mục gốc workspace (song song với `Launch-Arena-Studio.bat`):

- **`d:\Game\Rain-World-AnkerGames\Launch-Creature-Studio.bat`** (hoặc chạy trực tiếp bản độc lập tại `apps\creature-studio\start-creature-studio.bat`).

Launcher sẽ tự động:
1. Kiểm tra `node` và `npm` trên `PATH`.
2. Tự chạy `npm install` nếu chưa có `node_modules/` và tự chạy `npm run build` nếu chưa có `dist/`.
3. Kiểm tra cổng `127.0.0.1:4176`: nếu server đã chạy sẵn thì mở ngay trình duyệt tới `http://127.0.0.1:4176`; nếu chưa thì khởi chạy server trên cửa sổ console (nhấn `Ctrl+C` để dừng) và tự mở trình duyệt sau ~2 giây.

Bạn cũng có thể truyền cờ khi gọi từ PowerShell / Command Prompt:
```powershell
.\Launch-Creature-Studio.bat            # Chế độ Production (http://127.0.0.1:4176)
.\Launch-Creature-Studio.bat --dev      # Chế độ Dev có Hot-Reload (http://127.0.0.1:5175)
.\Launch-Creature-Studio.bat --check    # Kiểm tra Node/npm/build/cổng mà không mở server
.\Launch-Creature-Studio.bat --help     # Xem hướng dẫn tham số
```

---

### Cách thủ công bằng lệnh `npm`
Mở PowerShell tại thư mục gốc workspace (`d:\Game\Rain-World-AnkerGames`).

#### Bước 1: Cài đặt gói phụ thuộc (chỉ cần chạy lần đầu)
```powershell
npm --prefix apps/creature-studio install
```

#### Bước 2A: Chế độ Phát triển (Dev Mode — có Hot-Reload)
Chạy đồng thời Backend Express (`http://127.0.0.1:4176`) và Frontend Vite (`http://127.0.0.1:5175`, tự proxy `/api` về cổng `4176`):

```powershell
npm --prefix apps/creature-studio run dev
```

Mở trình duyệt tại: **`http://127.0.0.1:5175`**

#### Bước 2B: Chế độ Production độc lập (1 cổng duy nhất `4176`)
Biên dịch cả Frontend (`dist/client/`) và Backend (`dist/server/`), sau đó khởi chạy:

```powershell
npm --prefix apps/creature-studio run build
npm --prefix apps/creature-studio start
```

Mở trình duyệt tại: **`http://127.0.0.1:4176`**

### Biến môi trường tùy chọn
- `CREATURE_STUDIO_PORT` (hoặc `PORT`): đổi cổng server (mặc định `4176`).
- `RAIN_WORLD_WORKSPACE`: ghi đè đường dẫn thư mục gốc workspace.
- `RAIN_WORLD_DIR`: ghi đè đường dẫn thư mục cài đặt `Rain World\`.

### Phân bổ cổng độc lập giữa các Studio
Bạn có thể chạy song song **Creature Studio** cùng với **Arena Studio** và **Region Studio** mà không lo xung đột cổng:

| Ứng dụng | Backend API (`127.0.0.1`) | Frontend Dev (`127.0.0.1`) |
|---|---:|---:|
| **Arena Studio** (`apps/arena-studio/`) | `4174` | `5173` |
| **Region Studio** (`apps/region-studio/`) | `4175` | `5174` |
| **Creature Studio** (`apps/creature-studio/`) | **`4176`** | **`5175`** |

---

## 3. Giải Phẫu Giao Diện (UI Anatomy) & Phím Tắt

Giao diện **Rain World Creature Studio** gồm 4 thành phần chính:

### 1. `TopBar` (Thanh công cụ trên cùng)
- **Trái:** Biểu tượng & nhãn `Rain World Creature Studio` kèm tag phiên bản `v1.11.8`, chấm màu accent + tên dự án đang mở, huy hiệu kiến trúc (`Tier 1: CWT Variant`, `Tier 2: Fisobs Critob`, hoặc `Tier 3: Fisobs Item`), chip hiển thị `modId`, và nút bật/tắt **`Custom C# Source Lock`** (`Custom C# Locked` màu hổ phách vs `Auto C#`).
- **Phải:**
  - `Undo` / `Redo` (lịch sử hoàn tác tối đa **60 bước**).
  - `Save` (có chấm tròn vàng báo khi dự án có thay đổi chưa lưu).
  - `Generate` — nhảy nhanh sang tab `C# Code Preview` và sinh lại (hoặc tải từ ổ đĩa nếu đang khóa) mã nguồn C#.
  - `Build` — tự động lưu nếu cần, nhảy sang tab `Build, Deploy & UAT` và chạy `dotnet build` (tôn trọng `Custom C# Source Lock`).
  - **`Update Mod`** (nút xanh ngọc nổi bật) — **1-Click Build & Update Mod**: tự lưu dự án, biên dịch `Release` DLL (giữ nguyên C# viết tay nếu đang bật Lock), và cập nhật thẳng vào `Rain World\RainWorld_Data\StreamingAssets\mods\<modId>\` (tự chặn nếu trùng `PROTECTED_DEPLOY_MOD_IDS`).
  - `New Project` — mở hộp thoại `ProjectWizardModal`.

### 2. `Sidebar` (Thanh điều hướng trái)
- **9 Workflow Tabs** sắp theo đúng trình tự làm mod, mỗi tab có badge tóm tắt trực tiếp (số lượng Chunk, huy hiệu `RW`, Tier/Category, tổng số Relationship, loại Pather, số slot SFX `N/7` hoặc `OFF`, số file sinh ra, tiến độ UAT):
  1. `Anatomy & Sprites`
  2. `In-Game Render` *(ngay dưới `Anatomy & Sprites`, có huy hiệu màu xanh ngọc `RW`)*
  3. `Stats & Formula`
  4. `Relationships`
  5. `AI & Behavior`
  6. `Sound & SFX` *(ngay dưới `AI & Behavior`, có huy hiệu `N/7` màu xanh ngọc khi có âm thanh custom)*
  7. `Sandbox & Spawner`
  8. `C# Code Preview`
  9. `Build, Deploy & UAT`
- **`Projects` Switcher (có thể đóng mở):** Liệt kê mọi dự án đã lưu trong `apps/creature-studio/data/projects/` (các dự án đang bật `Custom C# Source Lock` có biểu tượng ổ khóa màu hổ phách đi kèm). Lần đầu mở Studio (khi chưa có dự án nào), hệ thống tự tạo sẵn **3 Starter Blueprints** (`Gilded Stalker`, `Aether Moth`, `Volt Relic`). Trên từng dòng dự án có nút nhân bản (`Duplicate`) và xóa (`Delete` kèm xác nhận 2 bước ngay tại chỗ để tránh xóa nhầm).

### 3. `StatusBar` (Thanh trạng thái đáy)
- Đèn trạng thái kết nối API `127.0.0.1:4176`.
- Phiên bản `.NET` SDK phát hiện được trên máy.
- Huy hiệu phát hiện **`Fisobs v5.1.1`** (xanh khi tìm thấy `Fisobs.dll`, cảnh báo khi thiếu).
- Số lượng `BodyChunks` và tổng khối lượng (`mass`) của dự án đang mở.
- Trạng thái `Saved` / `Unsaved` và dòng gợi ý phím tắt nhanh.

### 4. `ProjectWizardModal` (`New Rain World Creature / Item Mod`)
- **Chọn kiến trúc (3 thẻ):** `Tier 1 · CWT Variant`, `Tier 2 · Fisobs Critob`, `Tier 3 · Fisobs Item`.
- **Chọn mẫu khởi đầu (Starter Blueprint):** `Gilded Stalker`, `Aether Moth`, hoặc `Volt Relic`.
- **Thông tin cơ bản:** `Display Name`, `Mod ID` (tự làm sạch sang định dạng Remix hợp lệ và chặn ngay nếu trùng ID được bảo vệ), `Author`, danh sách chọn sinh vật gốc / tổ tiên (92 sinh vật phân nhóm `Vanilla`, `Downpour`, `Watcher`) hoặc `Item Category` cho Tier 3, và `Description`.

### Bảng Phím Tắt & Thao Tác trên `AnatomyCanvas`

| Phím / Thao tác | Tác dụng |
|---|---|
| `Ctrl+S` | Lưu dự án hiện tại xuống ổ đĩa (`PUT /api/projects/:id`) |
| `Ctrl+Z` | Hoàn tác thay đổi gần nhất (tự bỏ qua khi bạn đang gõ trong ô input/textarea) |
| `Ctrl+Y` hoặc `Ctrl+Shift+Z` | Làm lại (Redo) bước vừa hoàn tác |
| `Esc` | Đóng hộp thoại `New Rain World Creature / Item Mod` (`ProjectWizardModal`) |
| **Nhấp vào Chunk** trên Canvas | Chọn `BodyChunk` đó để chỉnh chi tiết ở cột trái |
| **Kéo Chunk** (chuột trái) | Di chuyển tọa độ `(x, y)` của `BodyChunk` trực tiếp trên lưới |
| **Kéo chấm tròn màu cyan** trên viền Chunk | Thay đổi bán kính va chạm (`radius`) theo thời gian thực |
| **Cuộn con lăn chuột** trên Canvas | Phóng to / thu nhỏ (`50%` – `450%`) |
| **Kéo vùng nền trống** / `Alt + kéo` / **kéo chuột giữa** | Dịch chuyển khung nhìn (Pan) trên `AnatomyCanvas` |
| **Di chuột / Nhấp chuột** trong `In-Game Render` | Di chuột để sinh vật dõi mắt theo (`Follow Cursor`); **nhấp chuột vào màn hình phòng** để kích hoạt cú vồ/lao tức thì (`click-to-lunge`) |

---

## 4. Chọn Đúng Kiến Trúc Mod (3 Tiers & 3 Starter Blueprints)

Chọn đúng Tier ngay từ đầu giúp mod của bạn nhẹ, ít phụ thuộc và đúng chuẩn Rain World `v1.11.8`:

| Tiêu chí | Tier 1: `cwt-variant`<br>*(CWT Variant Mod)* | Tier 2: `fisobs-creature`<br>*(Fisobs Custom Creature `Critob`)* | Tier 3: `fisobs-item`<br>*(Fisobs Carryable Item `Fisob`)* |
|---|---|---|---|
| **Nhãn trên giao diện** | `Tier 1 · CWT Variant` | `Tier 2 · Fisobs Critob` | `Tier 3 · Fisobs Item` |
| **Phụ thuộc `Fisobs v5.1.1`** | **Không** (`Zero Dependency`) | **Có** (tự thêm `"fisobs"` vào `modinfo.json`) | **Có** (tự thêm `"fisobs"` vào `modinfo.json`) |
| **Cơ chế C# cốt lõi** | Móc vào sinh vật gốc qua `ConditionalWeakTable<AbstractCreature, VariantData>` (GC-safe), spawn theo tỉ lệ vùng hoặc tag `{Tag:1}` | Đăng ký `CreatureTemplate.Type` (`ExtEnum`), `Critob`, `CreatureFormula`, `Relationships`, `ArtificialIntelligence`, `GraphicsModule`, `SandboxUnlockID` | Đăng ký `AbstractPhysicalObject.AbstractObjectType` (`ExtEnum`), `Fisob`, `EntitySaveData`, `ItemProperties` (điểm Scavenger), `PhysicalObject`/`Weapon`, `SandboxUnlockID` |
| **File C# sinh ra (`src/`)** | `Plugin.cs`, `VariantConfig.cs`, `VariantData.cs`, `VariantHooks.cs` | `Plugin.cs`, `<CritobId>Critob.cs`, `<CritobId>.cs`, `<CritobId>AI.cs`, `<CritobId>Graphics.cs` | `Plugin.cs`, `<FisobId>Fisob.cs`, `<FisobId>Abstract.cs`, `<FisobId>.cs` |
| **Khi nào nên chọn?** | Muốn tạo biến thể hiếm của loài gốc (Lizard, Vulture, Scavenger…) với màu sắc, kích cỡ, máu, kỹ năng hoặc sprite phủ PNG mới mà người chơi **không cần cài thêm Fisobs** | Muốn tạo **loài sinh vật hoàn toàn mới** xuất hiện độc lập trong Sandbox Editor, có bảng quan hệ hệ sinh thái, lưới đường đi và AI riêng | Muốn tạo **vật phẩm / vũ khí / thức ăn / cổ vật** mới để Slugcat & Scavenger cầm, ném, ăn, phát sáng hoặc phát nổ, có lưu trạng thái qua chu kỳ ngủ |
| **Starter Blueprint mẫu** | **`Gilded Stalker`** (`studio.gilded_stalker`) — Biến thể tàng hình mào vàng của `PinkLizard` ở vùng `SU`, có kỹ năng `Burst Lunge` & sprite PNG đơn | **`Aether Moth`** (`studio.aether_moth`) — Bướm đêm phát quang sinh học bay tự do (`FlierPather` → `CicadaPather`), mở khóa sẵn trong Sandbox | **`Volt Relic`** (`studio.volt_relic`) — Cổ vật ném phát sáng & phóng điện gây choáng mạnh, lưu `charge` & `overcharged` qua `EntitySaveData` |

> **Mẹo:** Bạn vẫn có thể chuyển đổi Tier sau khi tạo dự án ngay trong thẻ `Mod Identity & Architecture Tier` ở đầu tab `Stats & Formula`; Studio giữ nguyên các cấu hình tương ứng và tự cập nhật danh sách `requirements` trong `modinfo.json`.

---

## 5. Hướng Dẫn Từng Tab Chi Tiết

### Tab 1: `Anatomy & Sprites`
Không gian 3 cột để thiết kế hình thể vật lý, kiểm thử độ nổi bật dưới ánh sáng từng vùng của Rain World và vẽ icon/sprite PNG.

#### Cột trái — Trình chỉnh giải phẫu (`Chunks` / `Links` / `Limbs`)
- **`Chunks` (`BodyChunks`):** Thêm/xóa và chỉnh từng khối va chạm vật lý với vai trò (`head`, `torso`, `tail`, `limb`, `core`), tọa độ `(x, y)`, bán kính (`radius`), và khối lượng (`mass`). Các giá trị này sinh trực tiếp vào mảng `bodyChunks` trong C#.
- **`Links` (`ChunkConnections`):** Liên kết vật lý giữa hai `BodyChunk` với 3 loại lực chuẩn Rain World: `Normal` (giữ khoảng cách cố định), `Pull` (chỉ kéo lại khi giãn quá xa), `Push` (chỉ đẩy ra khi ép quá gần), cùng thông số `distance` và `weightSymmetry`.
- **`Limbs` (`Appendages`):** Tạo các bộ phận phụ động học dạng đốt (`tail`, `leg`, `wing`, `tentacle`, `antenna`, `fin`, `horn`, `spike`) gắn vào `anchorChunkId`, tùy chỉnh số đốt (`segments`), độ dài (`length`), độ rộng (`width`), góc (`angle`), và chế độ đối xứng 2 bên (`symmetrical`).

#### Cột giữa — `AnatomyCanvas`
- Hiển thị theo đúng tỉ lệ **`20px = 1 RW Tile`** (1 ô gạch trong Rain World) kèm thước tỉ lệ giúp bạn ước lượng chính xác sinh vật có chui lọt đường hầm 1 ô hay không.
- Xem trước trực tiếp họa tiết thân (`solid`, `striped`, `spotted`, `gradient`, `bioluminescent`), chuyển động thở/đung đưa tự nhiên, và (với **Tier 3**) vòng phát sáng, bán kính nổ và quỹ đạo ném parabol.
- Các nút bật/tắt lớp phủ ngay trên thanh điều khiển Canvas:
  - `Hitboxes`: hiển thị vòng tròn va chạm `BodyChunks` và chấm cyan chỉnh bán kính.
  - `Connections`: hiển thị đường liên kết `Normal` / `Pull` / `Push`.
  - `Vision Radius` (Tier 1 & 2) hoặc `Blast Radius` (Tier 3): vòng tròn tầm nhìn hoặc bán kính nổ thực tế theo tỉ lệ tile.
  - `Grid (20px)`: bật/tắt lưới ô gạch Rain World.
  - `Idle Motion`: bật/tắt hoạt ảnh đung đưa của `Appendages`.
  - `Reset`: đưa góc nhìn và zoom về mặc định.
  - **`In-Game Render`**: nút nhảy nhanh 1-click sang **Tab 2: `In-Game Render`** để xem ngay sinh vật trong phòng Drizzle thật (và trong Tab 2 có nút `Edit Anatomy` quay ngược lại tức thì).

#### Cột phải — `Palette & Room` và `Icon & Sprites`
Chuyển đổi giữa 2 bảng ở phía trên cột phải:

1. **`Palette & Room`**
   - Chỉnh 4 màu sắc tố (kèm ô nhập mã Hex & 4 màu gợi ý nhanh): `Body Base`, `Accent / Markings`, `Eye / Core`, `Effect / Glow`, cùng kiểu `Markings Pattern`.
   - **7 Rain World Room Palette Tests:** Chuyển nhanh bối cảnh phòng mẫu để kiểm tra sinh vật có bị chìm vào nền tối hay quá chói không:
     - `Outskirts` (`SU`, Palette 0)
     - `Industrial Complex` (`HI`, Palette 3)
     - `Shaded Citadel` (`SH`, Palette 10)
     - `Sky Islands` (`SI`, Palette 15)
     - `Shoreline` (`SL`, Palette 8)
     - `Five Pebbles` (`SS`, Palette 25)
     - `Watcher Ripple` (`WR`, Palette 31)
   - **Chỉ số tương phản WCAG trực tiếp:** Tự tính độ tương phản màu thân & điểm nhấn trên nền phòng đang chọn và xếp hạng ngay (`Crisp Silhouette` / `Balanced Camo` / `Low Visibility`).

2. **`Icon & Sprites`**
   - **Chế độ `Sandbox Icon` (Trình vẽ Pixel tích hợp):**
     - Chọn kích thước lưới `20×20`, `24×24`, hoặc `32×32`.
     - Công cụ vẽ: `Pencil`, `Eraser`, `Eyedropper`, `Flood Fill`, `Mirror-X` (đối xứng trục dọc), `Clear`.
     - Nút **`Auto Silhouette`**: tự động chiếu hình bóng từ `BodyChunks` & `Appendages` hiện tại thành icon pixel chỉ với 1 cú nhấp.
     - Nút `Save Icon PNG` (lưu ảnh đã vẽ lên server) và `Import PNG` (nhập file PNG vẽ ngoài).
     - Khi xuất nguồn/deploy, icon tự động được đặt tại **`mod/icon_<EntityId>.png`** (đúng quy ước `SimpleIcon` của Fisobs) và **`mod/thumbnail.png`**.
   - **Chế độ `Futile PNG Atlas` (Single-PNG Sprite theo mẫu `Kiwis_Creatures`):**
     - Nút `Upload Single-PNG Sprite` để tải PNG trực tiếp (không cần tạo file `.txt` atlas phức tạp).
     - Cấu hình `Futile Element / Atlas Path` (ví dụ `atlases/GildedCrest`), `Attach Target`, `Scale`, `Sprite Count`, và chọn 1 trong **15 `RoomCamera.SpriteLayers`** của Rain World `v1.11.8` (gồm cả `"Sand"` #6 và `"WarpPoint"` #12).
     - Hiển thị đoạn code C# `Futile.atlasManager.LoadImage("atlases/...")` tương ứng. Khi xuất nguồn, file PNG được tự động sao chép vào **`mod/atlases/<Name>.png`**.
   - **Thẻ `Rain World PPU Health (20 px/tile)` (Kiểm định độ mịn điểm ảnh chuẩn Rain World):**
     - Tự động đo mật độ pixel (`effectivePpu`) và cỡ khối điểm ảnh nghệ thuật (`detectedArtPixelSize`, chuẩn `1.0` — tránh lỗi khối pixel thô `2×2` hoặc lệch tỉ lệ mixel so với gạch `20 px/tile` của Rain World).
     - Hiển thị huy hiệu tổng quan (`1:1 PPU OK` / `PPU Drift` / `PPU Mismatch`), kích thước ước tính theo ô tile, danh sách chi tiết từng sprite, nút `Refresh`, và nút 1-click **`Normalize PPU (1:1)`** để tự chuẩn hóa các sprite lệch PPU về đúng `20 px/tile`.

---

### Tab 2: `In-Game Render`
Trình xem trước hình ảnh chuẩn **Rain World pixel-native (`1400×800`, `1 RW Tile = 20px`, tắt làm mờ `imageSmoothingEnabled = false`)** — đặt sinh vật hoặc vật phẩm của bạn trực tiếp vào các phòng **Drizzle** thật và tô màu bằng đúng thuật toán **`LevelColor` `32×16` Palette LUT** của game. Bạn có thể chuyển qua lại nhanh bằng nút `In-Game Render` trên thanh `AnatomyCanvas` và nút `Edit Anatomy` ở góc trên tab này.

- **Động cơ dựng hình thân hữu cơ, Skeleton Rig & Modular Sprites thời gian thực:**
  - Nối liên tục chuỗi `BodyChunks` (`head` → `torso` → `tail`) thành thân liền khối kiểu `TriangleMesh` (đường cong Catmull-Rom) có vùng lưng bắt sáng & sắc độ matte đúng chất Rain World, cắt lồng họa tiết (`solid`, `striped`, `spotted`, `gradient`, `bioluminescent`), hỗ trợ cả chunk `core` tách rời có cuống phát sáng (ví dụ đèn câu của cá lồng đèn).
  - Mô phỏng động học Verlet & IK theo đúng **6 Skeleton Rigs** (`skullcrawler`, `quadruped`, `hexapod`, `serpent`, `biped`, `flier`) trên bộ đệm pixel sắc cạnh `740×500` (tắt làm mờ `imageSmoothingEnabled = false`) với phân lớp trước/sau thân cho cánh có gân đập (`wing`), đuôi/xúc tu/vây uốn lượn (`tail`, `tentacle`, `fin`), bước chân/tay trước kéo thân (`leg`), râu rung (`antenna`) và sừng/gai (`horn`, `spike`).
  - Hỗ trợ cả ảnh đơn **`bodyAtlas` / `sandboxIcon` PNG** lẫn bộ **Modular Multi-Part Sprites (`modularSprites`)** (ghép rời từng bộ phận như đầu ngậm/há `headClosedFile`/`headOpenFile`, các tấm vảy giáp dựng sẵn đúng `1.0×` PPU `carapacePlateFiles: ["*Plate1.png".."*Plate4.png"]` — hoặc dự phòng `carapacePlateFile`, bàn vuốt `clawFootFile`, chóp đuôi gai `tailTipFile`), tự hòa sắc môi trường theo `RoomPalette` (`fogColor` + `blackColor`) để giáp xương hài hòa trong mọi vùng biome.

#### 1. Thanh công cụ trên cùng (`Top Bar`) & Telemetry
- **`Room`:** Chọn một trong **12 phòng Drizzle thật `1400×800`** (đọc chỉ-đọc trực tiếp từ `Rain World\RainWorld_Data\StreamingAssets\`, phân nhóm theo vùng: Outskirts `platforms`, Industrial Complex `hi_stovepipes`, Chimney Canopy `cc_intersection`, Shaded Citadel `sh_planters` & `sh_bigroom`, Drainage System `ds_drainage`, Sky Islands `si_array`, Shoreline `refinery`, Farm Arrays `cave`, Sandbox `grid`, Five Pebbles `ss_a01`, Underhang `uw_a01`) — cộng thêm phòng **`Procedural Test Chamber`** dựng sẵn theo chuẩn Drizzle. Hệ thống tự quét địa hình va chạm L1 của từng phòng để đặt sinh vật, Slugcat và Lantern Mouse vào đúng khoảng không chơi được.
- **`Palette`:** Hộp chọn có tìm kiếm cho toàn bộ **38 tệp bảng màu `32×16` `palette*.png` thật của Rain World** (`palette-1` đến `palette35` và `palette332`), hiển thị 4 ô màu mẫu trực tiếp và nút **`Room Default`** để đưa về bảng màu mặc định của phòng đang xem.
- **Thu phóng (`Zoom`):** 4 chế độ sắc nét nguyên điểm ảnh — **`Fit`**, **`1× Native`** *(đúng kích thước pixel thực tế trong gameplay Rain World `1366×768`, `1 tile = 20px` so với Survivor Slugcat & Pink Lizard — không ảo giác phóng to!)*, **`2× Crisp`** *(mặc định, tự động căn giữa vào sinh vật & Slugcat)*, **`3× Close-Up`**.
- **Điều khiển & xuất ảnh:** Nút `Play` / `Pause`, nút **`Edit Anatomy`** (quay nhanh về Tab 1 để sửa hình thể), và **`Export Render PNG`** (tải xuống ảnh chụp độ phân giải gốc `1400×800` PNG sắc nét).
- **Thanh thông số `Viewport Telemetry Pill` & PPU Pill:** Hiển thị kích thước thật theo ô gạch (`W×H RW tiles · N× Slugcat`), `Pal #<index>`, tên phòng, tốc độ `FPS`, và huy hiệu **PPU Health** có thể bấm (`PPU: 20 px/tile · 1:1 OK` / `PPU Drift` / `PPU Mismatch` — bấm để nhảy nhanh sang mục kiểm định/chuẩn hóa PPU ở Tab 1 hoặc làm mới). Khi bật `Follow Cursor`, mắt và đầu sinh vật dõi theo con trỏ chuột; **nhấp chuột trực tiếp vào khung phòng** (`click-to-lunge`) để kích hoạt cú vồ/lao săn mồi (và há rộng hàm nếu bật `Wide-Jaw Snap on Hunt`) ngay lập tức.

#### 2. Bảng điều khiển bên phải (`Right Control Panel`)
- **`Skeleton & Scale`:**
  - Hiển thị badge `SkeletonRig` đang kích hoạt (nhấp vào để nhảy thẳng tới Tab 5 `AI & Behavior`) cùng thanh trượt trực tiếp **`Rig Scale (0.5×–3.0×)`** (`anatomy.locomotionRig.rigScale`) — phóng to/thu nhỏ đồng bộ 1:1 giữa `In-Game Render` và mã C# `BodyChunks`/sprites khi biên dịch.
  - Công tắc **`PPU Lock (Strict 1:1)`** (`ppuLock`, mặc định bật): khóa mọi sprite PNG ở tỉ lệ `1.0` nguyên pixel (không bị vỡ mixel); khi `rigScale` hoặc sprite bị lệch tỉ lệ, bảng tự hiện cảnh báo kèm nút `Normalize` tại chỗ.
- **`Animation State`:** Chuyển nhanh 4 trạng thái hoạt ảnh sống động — **`Idle`** (lơ lửng/thở, chớp mắt, dõi chuột), **`Move`** (bay hình số 8, trườn kéo 2 chi trước kiểu Skullcrawler hoặc rình tuần tra mặt đất), **`Hunt`** (lao phục kích, chồm vai, há rộng hàm & bừng sáng điểm nhấn về phía chuột/con mồi), **`Stunned`** (nháy sáng choáng chuẩn Rain World + mắt chữ `×`), kèm thanh `Animation Speed` và công tắc `Follow Cursor`.
- **`Atmosphere & Darkness`:**
  - **`Room Darkness` (`0%–100%`)**: nội suy trực tiếp giữa hàng ngày (`rows 0..7`) và hàng đêm (`rows 8..15`) của `palette*.png`, kèm 4 nút preset 1-click: **`Day 0%`**, **`Dusk 35%`**, **`Shaded 65%`**, **`Pitch Black 90%`**.
  - **`LightSource Glow` (`0%–200%`)**: điều chỉnh cường độ lớp sáng cộng (`LightSource`) cho mắt phát sáng, vân phát quang sinh học và đèn dụ mồi xuyên qua bóng tối.
  - **`Depth Fog` (`0%–100%`)**: điều chỉnh độ sương mù tách lớp nền (tầng độ sâu `18..29`).
  - **`Water Line`** & **`Water Height`**: bật mực nước phòng, sóng mặt nước và độ nhuộm màu dưới nước trích từ `palette`.
  - **`Watcher Ripple Aura`**: bật gợn sóng khúc xạ tím ánh xà cừ đặc trưng của Watcher DLC.
- **`In-Game References`:**
  - **`Slugcat Scale (1:1)`** (Survivor Slugcat cao `~38px` cầm giáo & chớp mắt), **`Pink Lizard Scale (1:1)`** (bật mặc định — Pink Lizard dài `128px` chuẩn `20 px/tile` để đối chiếu trực tiếp mật độ pixel và kích cỡ với quái gốc của Rain World!), và **`Lantern Mouse Prey`** (`~20px` phát sáng).
  - **`1px RW Texel Grid`**: hiển thị lưới ô pixel `1px` sắc nét (ở chế độ `2× Crisp` / `3× Close-Up`) kèm thước đo chuẩn `20px = 1 tile` để kiểm tra độ đồng nhất PPU từng điểm ảnh giữa phòng Drizzle, Pink Lizard và sinh vật của bạn.
  - **`Body Atlas Sprite`**, **`Hitbox / Chunk Overlay`**, và **`20px Tile Grid`**.
  - **Chuyên biệt cho Tier 1 (`cwt-variant`):** công tắc **`Compare Vanilla vs Variant`** đặt sinh vật gốc và biến thể cạnh nhau để so sánh ngay kích cỡ, màu sắc và sprite phủ.
  - **Chuyên biệt cho Tier 3 (`fisobs-item`):** tự động hiển thị vật phẩm **được Slugcat cầm trên tay** ở trạng thái `Idle`, và mô phỏng **quỹ đạo ném parabol + vệt bay + sóng nổ** ở trạng thái `Move` / `Hunt`.

> **ℹ️ Lưu ý trung thực về phạm vi xem trước:**  
> `In-Game Render` đạt độ chân thực hình ảnh khoảng **~90–95%** so với trong game (sử dụng đúng phòng Drizzle `1400×800`, đúng LUT `32×16` `palette*.png`, tỉ lệ `20px = 1 tile` chuẩn 1:1 với Slugcat và hiệu ứng sáng tối `LightSource`) — cực kỳ hữu ích để chốt hình dáng, tỉ lệ và bảng màu trước khi biên dịch. Tuy nhiên, kiểm thử cuối cùng về vật lý va chạm Unity, AI tìm đường thực tế, tương tác giáo/đá và lưu Shelter vẫn phải thực hiện qua **`Safe Deploy to Rain World`** trong **Arena Sandbox** của game.

---

### Tab 3: `Stats & Formula`
Đầu tab luôn có thẻ `Mod Identity & Architecture Tier` để chỉnh `Display Name`, `Mod ID`, `C# Namespace`, `Version`, `Author`, `Description` và chuyển đổi Tier. Nội dung phía dưới tự thay đổi theo Tier đang chọn:

#### Nếu là Tier 1 (`cwt-variant`)
- **`CWT Variant Core Configuration`:** Chọn `Base Creature` từ danh mục 92 loài (Vanilla/Downpour/Watcher), nhập `Variant Class ID`, `{Tag:1}` `Spawn Tag` (để ép spawn đúng biến thể trong `world_XX.txt`), `Target Region` (để trống nếu muốn xuất hiện ở mọi vùng), `Natural Spawn Chance` (`0%–100%`), cùng 3 hệ số nhân `sizeScale`, `speedMultiplier`, `healthMultiplier`.
- **`Hook Preset Flags & Custom Sprite Overlay`:** Bật/tắt các gói hành vi sinh sẵn (`sizeScale`, `speedMultiplier`, `customColor`, `glowingEyes`, `extraHealth`, `customAbility`), chọn 1 trong 5 kỹ năng mẫu (`Burst Lunge`, `Stealth Shimmer`, `Arc Discharge`, `Territorial Call`, `Adaptive Regen`) + hồi chiêu (ticks), bật manual `MonoMod.RuntimeDetour.Hook` (cho property getter/setter vốn bị `HOOKS-Assembly-CSharp.dll` bỏ qua), bật `Watcher Ripple Layer Isolation`, và cấu hình single-PNG overlay trên 15 `SpriteLayers`.
- **`Custom CWT State Properties`:** Bảng khai báo thêm các thuộc tính trạng thái (`float`, `int`, `bool`, `string`) kèm giá trị mặc định được gắn vào lớp `VariantData` của từng cá thể.

#### Nếu là Tier 2 (`fisobs-creature`)
- **`Fisobs Critob Identity & World Registration`:** Cấu hình `Critob ID`, `Ancestor Template` (sinh vật kế thừa cơ sở), `PreBaked Pathing` (nên chọn `Ancestral` trừ khi bạn dùng đường đi cực kỳ khác biệt), `ShelterDanger` (`Safe` / `Hostile` / `TooLarge`), `CommunityID` (`None`, `All`, `Scavengers`, `Lizards`, `Cicadas`, `GarbageWorms`, `Deer`, `JetFish`), `Grabability`, `WaterRelationship` (`AirOnly` / `AirAndSurface` / `Amphibious` / `WaterOnly`), `CorpseIsEdible`, `GraspParalyzesPlayer`, và bộ quản lý thẻ `WorldFileAliases` (tên viết tắt dùng trong `world_XX.txt`).
- **`CreatureFormula & Template Stats`:**
  - Chỉ số sinh tồn & chiến đấu (`damageResist`, `stunResist`, `instantDeathDamage`, `meatPoints`, `tameDifficulty`, `bodySize`, `canFly`, `hasAI`).
  - Cảm biến (`visualRadius`, `waterVision`, `throughSurfaceVision`).
  - Di chuyển toàn vùng (`offScreenSpeed`, `roamBetweenRoomsChance`, `roamInRoomChance`) và `Default Relationship`.
  - Mục mở rộng `AttackResist` cho từng loại sát thương riêng (`blunt`, `stab`, `bite`, `water`, `explosion`, `electric`).
- **`Movement Tile & Connection Resistance Grid`:**
  - Chuyển qua lại giữa 2 tab **`Tiles (8)`** (`Floor`, `Wall`, `Ceiling`, `Climb`, `Corridor`, `Air`, `Solid`, `OffScreen`) và **`Connections (15)`** (`Standard`, `Slope`, `CeilingSlope`, `DropToFloor`, `DropToClimb`, `DropToWater`, `ReachOverGap`, `ReachUp`, `DoubleReachUp`, `ReachDown`, `OpenDiagonal`, `ShortCut`, `BetweenRooms`, `SkyHighway`, `SideHighway`).
  - Mỗi ô có giá trị `resistance` (số nhỏ = sinh vật thích đi hơn) và tính hợp lệ `PathCost.Legality` (`Allowed`, `Unwanted`, `Unallowed`, `IllegalConnection`, `IllegalTile`).
  - **6 Preset áp dụng bằng 1 cú nhấp:** `Walker (Ground)`, `Climber`, `Swimmer`, `Flier`, `Burrower`, `Heavy Predator`.

#### Nếu là Tier 3 (`fisobs-item`)
- **`Fisob Carryable Item Identity & Physics`:** Chọn `Category` (`Weapon`, `Food`, `Utility`, `Artifact`), `Grabability`, `Fallback Symbol`, toàn bộ vật lý (`mass`, `radius`, `gravity`, `airFriction`, `surfaceFriction`, `waterFriction`, `buoyancy`, `bounce`, `collisionLayer`), thông số ném & sát thương (`throwable`, `throwSpeed`, `damage`, `stunBonus`, `lethalWeapon`), ăn được (`edible`, `foodPoints` theo 1/4 pip, `bites`), phát nổ (`explosive`, `explosionRadius`, `explosionDamage`), phát sáng (`glowing`, `glowRadius`, `glowColor`), và 3 điểm tương tác AI **Scavenger** (`scavCollectScore`, `scavWeaponPickupScore`, `scavWeaponUseScore`).
- **`Custom EntitySaveData Fields`:** Khai báo các biến lưu bền vững qua chu kỳ ngủ trong Shelter (như `charge`, `overcharged`).

> **⚠️ Cảnh báo quan trọng về ký tự `<` trong `EntitySaveData`:**  
> Rain World & Fisobs tuần tự hóa dữ liệu lưu vật phẩm bằng các dấu phân cách chứa ký tự `<` (như `<oA>`, `<pA>`, `<oB>`). **Tuyệt đối không** dùng ký tự `<` trong tên trường hoặc giá trị mặc định kiểu `string` của `EntitySaveData`, nếu không chuỗi save trong Shelter sẽ bị tách sai và làm hỏng vật phẩm khi nạp lại chu kỳ sau!

---

### Tab 4: `Relationships`
Thiết kế vị trí của sinh vật trong chuỗi thức ăn Rain World (áp dụng đầy đủ cho **Tier 2**; **Tier 1** hiển thị lưu ý kế thừa từ sinh vật gốc; **Tier 3** hiển thị bảng **`Scavenger & Player Interaction Summary`** để tinh chỉnh điểm `ItemProperties` và tương tác cầm/ném/ăn).

- **`Ecosystem Relationship Web` (Đồ thị SVG hướng tâm):** Sinh vật của bạn nằm ở trung tâm. Các đường **nét liền** biểu thị quan hệ **`Outgoing`** (sinh vật của bạn làm gì với loài kia); các đường **nét đứt** biểu thị quan hệ **`Incoming`** (loài kia làm gì với sinh vật của bạn). Độ dày đường vẽ thể hiện cường độ `0.00–1.00`.
- **`Ecosystem Archetype Presets` (5 mẫu hệ sinh thái 1-click):**
  - `Apex Predator` (săn Slugcat, Lizard, Scavenger; bị phần lớn loài sợ)
  - `Skittish Prey` (săn Fly; sợ Lizard, Vulture, BigSpider, Slugcat)
  - `Territorial Pack` (lập bầy với YellowLizard, tấn công xâm nhập)
  - `Passive Grazer` (hiền lành, chơi đùa với Slugcat/LanternMouse)
  - `Scavenger Ally` (đồng minh với Scavenger, `SocialDependent` với Slugcat)
- **Thao tác chỉnh sửa:** Dùng thanh `Quick-Add` để thêm nhanh bất kỳ loài nào trong 92 loài (`Vanilla` / `Downpour` / `Watcher`), bật chế độ `Outgoing` hoặc `Incoming`, lọc theo tên/DLC/loại quan hệ, kéo thanh trượt cường độ **`0.00–1.00`**.
  - **Ý nghĩa thang cường độ `0.00–1.00`:** `0.00` = trung tính/không tác động; `0.30–0.50` = mức nhẹ (do dự, giữ khoảng cách); `0.60–0.85` = mức ưu tiên rõ rệt; `0.90–1.00` = phản ứng tối đa (săn đuổi quyết liệt hoặc hoảng loạn bỏ chạy ngay lập tức).
- **Cách sinh mã Fisobs `Relationships`:** Mỗi dòng đều hiển thị badge phương thức C# tương ứng sẽ sinh trong `EstablishRelationships()`:
  - `Eats`: `r.Eats(...)` (Outgoing) / `r.EatenBy(...)` (Incoming)
  - `Attacks`: `r.Attacks(...)` / `r.AttackedBy(...)`
  - `Afraid`: `r.Fears(...)` / `r.FearedBy(...)`
  - `Ignores` / `DoesntTrack`: `r.Ignores(...)` / `r.IgnoredBy(...)`
  - `PlaysWith`: `r.PlaysWith(...)` (đối xứng)
  - `Pack`: `r.IsInPack(...)` (đối xứng)
  - `Antagonizes`: `r.Antagonizes(...)` / `r.AntagonizedBy(...)`
  - `Uncomfortable`: `r.UncomfortableAround(...)` / `r.MakesUncomfortable(...)`
  - `AgressiveRival` *(lưu ý chính tả gốc của Rain World chỉ có 1 chữ `g`)*: `r.Rivals(...)`
  - `StayOutOfWay`: `r.IntimidatedBy(...)` / `r.Intimidates(...)`
  - `SocialDependent`: `r.HasDynamicRelationship(...)`
  - *Lưu ý v1.11.8:* Khi tham chiếu loài thuộc DLC (`Downpour` / `Watcher`), codegen tự bọc điều kiện bảo vệ `ModManager.MSC` / `ModManager.DLCShared` / `ModManager.Watcher` để không bao giờ gây lỗi nếu người chơi tắt DLC.

---

### Tab 5: `AI & Behavior`
Xây dựng bộ khung vận động (`Skeleton Rig`), tỉ lệ thực tế 1:1, trí tuệ nhân tạo, bộ tìm đường và cơ chế bảo vệ tương thích cho Rain World `v1.11.8` / Watcher.

#### 1. `Skeleton Rig & Movement Archetype` (6 Khung Xương & Tỉ Lệ Đồng Bộ 1:1)
Đầu Tab 5 cung cấp thẻ chọn trực quan **6 Skeleton Rig & Movement Archetypes** (lưu tại `anatomy.locomotionRig`, hoàn toàn tương thích ngược với các dự án cũ):

| Skeleton Rig | Kiểu vận động (`SKELETON_RIG_META`) | Đặc điểm nổi bật |
|---|---|---|
| `skullcrawler` | **Skullcrawler** — *2-Forelimb Hauling Serpent* | Kiểu *Kong: Skull Island* — **chỉ có 2 chi trước khổng lồ có vuốt kéo & chồm thân, hoàn toàn KHÔNG có chân sau**, phần thân sau dạng rắn trườn sóng S cùng đuôi roi gai dài quất phía sau |
| `quadruped` | **Quadruped** — *4-Leg Climber / Stalker* | Dáng 4 chân kiểu thằn lằn Rain World — giữ thăng bằng tốt trên sàn, cột và tường kèm cú vồ thu mình |
| `hexapod` | **Hexapod** — *6-Leg Tripod Crawler* | Bọ 6 chân giáp nặng đi theo nhịp kiềng 3 chân luân phiên — bám tường/trần vững và luồn hầm nhanh |
| `serpent` | **Serpent** — *Limbless Slitherer / Swimmer* | Không chân — trườn sóng ngang thân qua sàn, đường ống, bơi mượt dưới nước và cuộn thân phóng cắn |
| `biped` | **Biped** — *2-Leg Strider / Leaper* | Dáng đứng 2 chân gầm cao, khớp cổ chân gập ngược, nhảy vượt khoảng trống và giữ thăng bằng bằng đuôi |
| `flier` | **Flier** — *Winged Glider / Swooper* | Sinh vật có cánh bay lượn, tự động đồng bộ `canFly` & `FlierPather` (`CicadaPather`) để bay trên `SkyHighway` và lao bổ từ trên cao |

- Nút **`Apply Skeleton Body Layout`**: áp dụng nhanh bộ khung `BodyChunks`, `ChunkConnections` và `Appendages` chuẩn theo Skeleton Rig đã chọn (ví dụ `skullcrawler` tạo 5 chunk rắn dài + duy nhất 1 cặp `fore-arms` không chân sau + `whip-tail` 10 đốt + `skull-horns` + `feelers`).
- **Tỉ lệ đồng nhất 1:1 — `In-Game Scale (rigScale)` (`0.5×–3.0×`):**
  - Đồng bộ 1:1 giữa **`In-Game Render`** (chế độ `1× Native` hiển thị đúng kích thước pixel gameplay `1366×768` của Rain World so với Survivor Slugcat) và **mã nguồn C# sinh ra** (`critobGenerator.ts` tự nhân bán kính `BodyChunks`, khoảng cách liên kết, độ dài/rộng `Appendages`, kích thước `bodyAtlas` theo `rigScale` và khối lượng theo `rigScale^1.35`).
- **5 Thông số tinh chỉnh động học vận động:**
  - `Stride / Arm Reach` (`strideReach`): độ vươn bước chân / sải tay trước khi bám kéo thân.
  - `Serpentine Undulation` (`bodyUndulation`): biên độ sóng trườn ngang thân & đuôi (rất quan trọng cho `skullcrawler` và `serpent`).
  - `Lunge / Vault Power` (`lungePower`): lực phóng vồ / bật nhảy 2 tay khi truy đuổi con mồi.
  - `Wall / Pole Climb Grip` (`climbGrip`): độ bám leo tường, cột và kéo thân thẳng đứng.
  - `Wide-Jaw Snap on Hunt` (`jawSnapOnHunt`): công tắc kích hoạt há rộng hàm (chuyển `headClosedFile` → `headOpenFile` và đòn cắn lắc đầu) khi ở trạng thái `Hunt` hoặc nhấp chuột lao tấn công.

#### 2. `PathFinder & Navigation Summary`
Chọn bộ tìm đường phù hợp với cấu hình `Movement Resistances`:
- **`StandardPather`:** Chuẩn cho sinh vật đi bộ, leo tường, leo cột, bơi lội.
- **`FlierPather` (tự động map sang `CicadaPather`):** Dành cho sinh vật bay tự do trên ô `Air` và `SkyHighway`. Trong Rain World `v1.11.8`, không có class tên `FlierPather` mà các sinh vật bay sử dụng `CicadaPather` — bộ sinh mã tự ánh xạ chính xác sang `CicadaPather`.
- **`No PathFinder` (`None`):** Dành cho sinh vật tĩnh hoặc tự điều khiển tọa độ hoàn toàn bằng code.

#### 3. 7 AI Trackers (`ArtificialIntelligence`)
Bật/tắt và tinh chỉnh trực tiếp 7 module nhận thức chuẩn của Rain World:

| Tracker | Vai trò trong game | Thông số chính |
|---|---|---|
| `PreyTracker` | Phát hiện, xếp hạng và bám đuổi con mồi | `maxTracked`, `forgetTime`, `fringePosStandard`, `giveUpOnUnreachable` |
| `ThreatTracker` | Nhận diện kẻ săn mồi/mối nguy và tính đường chạy | `maxTracked`, `forgetTime`, `accessibilityConsideration` |
| `NoiseTracker` | Nghe tiếng bước chân, đá/giáo rơi và điều tra nguồn âm | `maxTracked`, `hearingSkill`, `ignoreSeenNoises` |
| `FriendTracker` | Ghi nhớ bạn đồng hành hoặc Slugcat đã thuần hóa | `desiredDistance`, `tamingEnabled` |
| `RainTracker` | Đánh giá lượng mưa cuối chu kỳ để rút về hang (Den) | `shelterSeekUrgency` |
| `ItemTracker` | Theo dõi vật phẩm trên sàn (mồi nhử, giáo, ngọc...) | `maxTracked`, `seeThroughWalls`, `stopTrackingCarried` |
| `StuckTracker` | Phát hiện sinh vật bị kẹt địa hình và tạo xung lực thoát kẹt | `minStuckTicks`, `unstuckBurstForce` |

#### 4. `Rain World v1.11.8 / Watcher Compatibility & Pathing Safety`
- **`Watcher Ripple Compatibility`:** Tự động chèn logic tôn trọng `rippleLayer` của Watcher DLC — ngăn sinh vật tương tác/va chạm với thực thể ở tầng Ripple khác và bảo toàn `rippleLayer` khi lưu/nạp qua Shelter.
- **`IL.RoomPreparer.UpdateThread Pathing Guard`:** Bật khi sinh vật có quy tắc pathing đặc thù dễ gây ngoại lệ lúc `RoomPreparer` dựng lưới tìm đường ở luồng nền (worker thread). Bộ sinh mã tự động viết IL hook an toàn sử dụng **`TryGotoNext`** (tuyệt đối không dùng `GotoNext` dễ văng game khi patch đổi phiên bản) và không gọi UnityEngine API ngoài Main Thread.

*(Với **Tier 1**, tab này cung cấp thẻ cấu hình nhanh AI hook cho biến thể CWT; với **Tier 3**, tab chuyển thành bộ chỉnh `Item Throw, Impact & Collision Behavior` và `LightSource FX & Watcher Compatibility`.)*

---

### Tab 6: `Sound & SFX`
Phòng thu âm thanh sinh học (**Creature Sound & Bio-Acoustic SFX Studio**) cho phép gắn tiếng kêu, tiếng rít, cú lao, tiếng cắn, tiếng bước chân, bị thương và chết cho sinh vật bằng cả **`Vanilla SoundID`** gốc lẫn âm thanh **`.wav` / `.ogg` tùy biến** tổng hợp hoặc tải lên — kèm nghe thử trực tiếp trên trình duyệt!

#### 1. Thanh `Bio-Acoustic Studio Bar` & 6 Preset Tổng Hợp
- Công tắc tổng **`SFX Enabled`** kèm badge thống kê số slot hoạt động (`N/7 Active · Custom · Vanilla`).
- **Bộ tổng hợp Bio-Acoustic WAV tích hợp (Pure-Node, không cần phần mềm ngoài):** Tạo sẵn file **Mono `1ch`, `16-bit` PCM WAV, `44100 Hz`** (`-1.5 dBFS`, xử lý fade chống nổ tiếng) bằng mô phỏng bộ lọc formant thanh quản, tiếng va xương/kitin và tiếng cào đá ướt qua **6 preset**:
  - `Skullcrawler` *(tiếng gầm sâu, lạch cạch sọ xương, bước kéo vuốt 2 chi trước, tiếng cắn nghiền)*
  - `Reptilian` *(tiếng rít & gầm thằn lằn)*
  - `Insectoid` *(tiếng rít kitin, đập cánh/càng sắc)*
  - `Avian` *(tiếng kêu chim săn mồi, vỗ cánh)*
  - `Ethereal` *(âm vang cộng hưởng Watcher / sinh vật phát quang)*
  - `Heavy Armored` *(bước nặng, va giáp đá/kim loại trầm)*
- Nút 1-click **`Synthesize All 7 Custom SFX`** (sinh trọn bộ 14 file `.wav` — 2 biến thể hữu cơ **A/B** cho mỗi sự kiện), nút **`Reset All to Vanilla`**, và ô tìm kiếm nhanh trên toàn bộ **44 `SoundID` gốc của Rain World `v1.11.8`**.

#### 2. 7 Event Slots & 3 Chế Độ Mỗi Slot
Cấu hình độc lập cho 7 sự kiện sinh học (`idleVoice`, `hiss`, `lunge`, `bite`, `step`, `hurt`, `death`) với 3 chế độ:
- **`Vanilla SoundID`:** Chọn từ danh sách **44 `SoundID` đã kiểm chứng nhị phân trên `v1.11.8`** phân thành 6 nhóm (Lizard, Vulture/Aerial, Insect/Spider, Aquatic/Beast, Impacts/Bite, Footsteps/Ambient).
- **`Custom Audio`:**
  - Trình phát HTML5 tích hợp (**`▶ Play A`**, **`▶ Play B`**, **`■ Stop`** kèm thanh equalizer) áp dụng trực tiếp `Volume` và `Pitch` để nghe thử ngay lập tức.
  - Nút **`Synthesize`** riêng từng slot hoặc **`Upload .WAV / .OGG`** (hỗ trợ `.wav`/`.ogg` tối đa `5 MB`, kiểm tra magic header `RIFF....WAVE` / `OggS`).
  - Ô đặt tên **`Custom SoundID`** (tự làm sạch định danh C#) và bộ chọn **Safe Vanilla Fallback** dự phòng nếu clip không tải được.
- **`Mute`** (`none`): Tắt hẳn âm thanh cho sự kiện đó.
- **4 thanh chỉnh âm học:** `Volume` (`0..1.5`), `Pitch` (`0.4..2.0×`), `Pitch Variance` (`0..0.4±`), và `Doppler` (`0..1.0`).

#### 3. Khung xem trước `mod/modify/soundeffects/sounds.txt` & Đặc tả Rain World `v1.11.8`
Cuối tab hiển thị trực tiếp tệp manifest Remix sẽ xuất kèm nút **`Copy sounds.txt`**. Đặc tả nhị phân chuẩn `v1.11.8`:
- **Thư mục âm thanh:** `mod/soundeffects/<clip>.wav` (hoặc `.ogg`; định dạng tối ưu: `44100 Hz` Mono 16-bit PCM WAV).
- **Cú pháp `mod/modify/soundeffects/sounds.txt`** *(chú ý dấu cách hai bên ` : `, dùng `dopplerFac=`, **KHÔNG** ghi đuôi `.wav`/`.ogg`)*:
  ```text
  [ADD]<SoundID>/dopplerFac=0.15 : <clip-1>/vol=0.90/minPitch=0.88/maxPitch=1.04, <clip-2>/vol=0.90/minPitch=0.88/maxPitch=1.04
  ```
- **Vòng đời C# an toàn:** Codegen (và các mod bespoke) đăng ký `new SoundID("<CustomSoundID>", register: true)` **SỚM trong `Plugin.Awake()`** (trước khi `SoundLoader.LoadSounds()` chạy), kiểm tra bảo vệ qua **`SoundLoader.workingTriggers[id.Index]`** trước khi phát (tự lùi về `Vanilla SoundID` nếu chưa sẵn sàng), và gọi **`.Unregister()`** trong `OnDisable()` + `OnModsDisabled()`.

---

### Tab 7: `Sandbox & Spawner`
Đưa sinh vật/vật phẩm vào **Arena Sandbox Editor** và tạo dòng cấu hình spawn chuẩn cho bản đồ Region.

#### 1. `MultiplayerUnlocks & Sandbox Registration`
- Bật/tắt `SandboxUnlockID` và đặt ID mở khóa (ví dụ `AetherMoth`, `VoltRelic`).
- `Parent Unlock ID`: quyết định token nào phải được mở khóa trước thì sinh vật/vật phẩm của bạn mới hiện ra. Nhấn nút **`Auto-Unlock (Slugcat)`** để gán `Slugcat`, giúp người chơi thấy và spawn được ngay lập tức trong Arena Sandbox mà không cần đi nhặt token trong Story!
- `Arena Kill Score`: điểm cộng khi hạ gục trong chế độ Competitive Arena, kèm tùy chọn `KillScore.Configurable` (người chơi tự chỉnh được điểm) hay `Constant` (cố định).
- `Icon Tint Color` (có nút `Match Accent` lấy màu nhấn từ Anatomy), `Fallback Vanilla Icon Sprite` (dùng khi chưa vẽ/upload PNG), và `ArenaFallback`.

#### 2. `Live Sandbox Slot Preview`
Khung mô phỏng trực tiếp ô chọn trong Rain World Sandbox Editor: hiển thị đúng ảnh icon PNG bạn đã vẽ/tải lên (hoặc silhouette dự phòng), màu tint, biểu tượng khóa/mở khóa, điểm hạ gục, và câu lệnh C# `RegisterUnlock(...)` sẽ được sinh ra.

#### 3. `World Spawner Snippet Generator (world_XX.txt)`
Tạo sẵn đoạn khối `CREATURES ... END CREATURES` hợp lệ để dán vào file `world_XX.txt` của Region:
- Nhập `Room Name` (ví dụ `SU_A04`, `SI_A07`), `Den Index`, `Spawn Count`, và `Extra Flags` (với Tier 1, Studio tự động chèn `-{SpawnTag:1}`).
- Bật **`Lineage Den`**: sinh dòng `LINEAGE : <ROOM> : <DEN> : <Creature>-<Chance>, <NextCreature>-0` khi muốn hang sinh vật tiến hóa sang loài khác sau mỗi lần bị giết.
- Bật **`OFFSCREEN Den`**: tự đổi tên phòng thành `OFFSCREEN` cho sinh vật lớn hoặc sinh vật bay vào phòng từ biên màn hình (kiểu Vulture / Miros Bird).
- Nhấn `Save Line to Project` để lưu kèm vào dự án (sẽ xuất ra file `world_XX_spawner_snippet.txt`) hoặc `Copy Snippet` để sao chép nhanh.
- *(Với **Tier 3**, khung này hiển thị đoạn C# spawn `AbstractPhysicalObject` mẫu và hướng dẫn đặt qua DevTools PlacedObjects.)*

---

### Tab 8: `C# Code Preview`
Kiểm tra toàn bộ mã nguồn C#, `.csproj`, `modinfo.json` và cảnh báo tương thích trước khi xuất file hoặc biên dịch.

- **Chế độ `Auto-Generated` vs `Custom C# Source Locked`:**
  - Mặc định, Studio tự động sinh mã mỗi khi mở tab hoặc đổi dự án (hỗ trợ xem trước cả những thay đổi chưa lưu) với 2 nút `Regenerate C#` và `Export Source to Workspace`.
  - Khi bật **`Custom C# Source Lock`** (`customSourceLock: true`), đầu tab hiển thị biểu ngữ màu hổ phách **`Custom C# Source Locked`** kèm huy hiệu `Bespoke C# Locked`: trình xem code đọc và hiển thị **trực tiếp các file C# viết tay trên ổ đĩa** tại `workspace-mods/<modId>/` (`Bespoke Workspace Tree`), chuyển nút thành `Reload Bespoke C#` và **`Sync Sprites Only (Locked)`** (chỉ đồng bộ sprite mới mà tuyệt đối không ghi đè `.cs`/`.csproj`/`modinfo.json`), kèm nút chuyển nhanh `Unlock Auto-Codegen` / `Lock C#`.
- **Cấu trúc dự án sinh ra (`Generated Project Tree`):**
  - `<AssemblyName>.csproj` — Target `net48`, tự tham chiếu toàn bộ DLL BepInEx/Managed (và tự tìm `Fisobs.dll` ở cả đường dẫn Watcher `newest\plugins\Fisobs.dll` lẫn `plugins\Fisobs.dll`), tích hợp MSBuild target `CopyToModPlugins` tự chép DLL biên dịch xong vào `mod/plugins/<AssemblyName>.dll`.
  - `mod/modinfo.json` — Đúng chuẩn Remix `v1.11.8` (tự khai báo `"requirements": ["fisobs"]` cho Tier 2 & 3 và `[]` cho Tier 1).
  - `src/*.cs`:
    - **Tier 1:** `Plugin.cs`, `VariantConfig.cs`, `VariantData.cs`, `VariantHooks.cs`
    - **Tier 2:** `Plugin.cs`, `<CritobId>Critob.cs`, `<CritobId>.cs`, `<CritobId>AI.cs`, `<CritobId>Graphics.cs`
    - **Tier 3:** `Plugin.cs`, `<FisobId>Fisob.cs`, `<FisobId>Abstract.cs`, `<FisobId>.cs`
  - `world_XX_spawner_snippet.txt` — Đoạn spawner để dán vào `world_XX.txt`.
- **Thanh cảnh báo `Rain World v1.11.8 / Watcher Compliance`:** Báo sớm mọi vấn đề như tên định danh bị chuẩn hóa, Mod ID nằm trong danh sách bảo vệ, tham chiếu sinh vật ngoài danh mục chuẩn, cảnh báo **`PPU_SCALE_DRIFT`** (khi `ppuLock` bật mà `rigScale` hoặc `bodyAtlas.scale` lệch `1.0`), hoặc cảnh báo tương thích Watcher/Fisobs.
- Trình xem code tích hợp tô màu cú pháp (C#, JSON, XML, spawner), đánh số dòng, bật/tắt `Wrap`, `Copy File`, và tải riêng từng file.

---

### Tab 9: `Build, Deploy & UAT`
Trạm bảo vệ mã nguồn bespoke, kiểm định PPU, biên dịch 1-click, triển khai vào Rain World, soi log thời gian thực và đánh dấu kiểm thử nghiệm thu (UAT).

#### 1. Thanh `1-Click Update & Custom C# Protection Bar` & Kiểm định PPU
Ngay phía trên quy trình 3 bước là 2 khối điều khiển nhanh quan trọng nhất:
- **Trái — `Custom C# Source Lock`:** Công tắc bật/tắt (`LOCKED · Bespoke C# Protected` vs `UNLOCKED · Auto-Generated C#`). Khi **LOCKED**, toàn bộ nút `Export Source`, `Build DLL`, và `1-Click Build & Update Mod` đều bảo vệ nguyên vẹn `workspace-mods/<modId>/src/*.cs`, `*.csproj`, `modinfo.json` và các ảnh tùy biến trong `mod/atlases/` (chỉ biên dịch mã viết tay có sẵn và đồng bộ sprite còn thiếu).
- **Phải — `1-Click Build & Update Mod`:** Nút xanh ngọc thực hiện trọn gói *Lưu → Build `Release` DLL (tôn trọng Lock) → Deploy an toàn vào `Rain World\RainWorld_Data\StreamingAssets\mods\<modId>\`* chỉ bằng 1 cú nhấp (tự khóa nếu Mod ID nằm trong `PROTECTED_DEPLOY_MOD_IDS`).
  - > **⚠️ Lưu ý lỗi HTTP `409` (DLL đang bị khóa):** Hãy **đóng hẳn game Rain World** trước khi bấm `Update Mod` hoặc `Safe Deploy`. Nếu game đang chạy, Windows sẽ khóa file `.dll` và Studio sẽ trả về thông báo HTTP `409` nhắc bạn đóng game thay vì làm hỏng thư mục mod.
- **Dòng kiểm tra `Rain World PPU Consistency (20 px/tile)`:** Hiển thị trạng thái `overallStatus` (`1:1 PPU OK` / `PPU Drift` / `PPU Mismatch`), công tắc nhanh `PPU Lock: ON/OFF`, nút `Re-Audit`, và nút 1-click **`Normalize PPU`** để tự động chuẩn hóa mọi sprite lệch độ mịn về đúng `20 px/tile` trước khi biên dịch.

#### 2. Quy trình 3 bước (`Build & Safe Deploy Pipeline`)
1. **`1. Export Source`** *(đổi thành **`Sync Sprites Only (Locked)`** khi bật Lock)*: Xuất toàn bộ file sinh ra cùng tất cả sprite PNG (`sprites/`, `mod/sprites/`, `mod/icon_<EntityId>.png`, `mod/thumbnail.png`, `mod/atlases/<Name>.png`) vào `apps/creature-studio/workspace-mods/<modId>/`. Khi **UNLOCKED**, server dọn `src/` và `.csproj` cũ để tránh file rác; khi **LOCKED**, server giữ nguyên mã C# bespoke (`skippedOverwrite: true`) và chỉ chép bổ sung sprite.
2. **`2. Build DLL (dotnet build)`:** Hiển thị huy hiệu **`Bespoke C#`** hoặc **`Generated C#`**, gọi `dotnet build -c Release --nologo` (timeout 90 giây), trả về thời gian build, đường dẫn file `.dll` đầu ra, danh sách lỗi/cảnh báo MSBuild (`CSxxxx`), và khung log MSBuild có thể đóng/mở.
3. **`3. Safe Deploy to Rain World`:**
   - Hiển thị huy hiệu bảo vệ **`Safe Custom Mod ID`** (xanh) hoặc **`Protected ID Blocked`** (đỏ — chặn deploy nếu trùng `watcher`, `moreslugcats`, `rwremix`, `jollycoop`, `expedition`, `devtools`, `fisobs`).
   - Tùy chọn **`Auto-build DLL before deploy`** (mặc định bật): tự động build bản mới nhất (tôn trọng `Custom C# Source Lock`) trước khi chép sang game.
   - Chép sạch `modinfo.json`, `plugins/<AssemblyName>.dll`, `icon_*.png`, `thumbnail.png`, `atlases/*`, `sprites/*` vào **`Rain World\RainWorld_Data\StreamingAssets\mods\<modId>\`** và liệt kê manifest toàn bộ file đã triển khai.

> **Sau khi Deploy:** Mở **Rain World** → vào **Remix** → bật mod của bạn (và bật thêm **Fisobs** nếu là Tier 2 hoặc Tier 3) → bấm **Apply** → khởi động lại game nếu được yêu cầu → vào **Arena → Sandbox** để kiểm thử ngay!

#### 3. `Rain World Log Inspector`
Đọc trực tiếp (chỉ đọc) 2 file log quan trọng nhất của Rain World ngay trong giao diện web:
- `Rain World\BepInEx\LogOutput.log`
- `Rain World\exceptionLog.txt`

Hỗ trợ nút `Refresh Logs`, bộ lọc `Filter by <modId>` (chỉ hiện các dòng liên quan tới Mod ID hoặc Namespace của bạn), công tắc `Errors only`, danh sách lỗi/cảnh báo đã bóc tách, và khung xem các dòng log cuối cùng (tail).

#### 4. `Creature Mod UAT Checklist`
Danh sách kiểm thử nghiệm thu chuẩn hóa gồm **7 hạng mục** (tự điều chỉnh mục chuyên biệt theo Tier 1 / Tier 2 / Tier 3):
1. `Clean C# Compilation (0 errors)`
2. `Remix Menu Load & Enable`
3. Mục chuyên biệt theo Tier: `Spawn Tag & Natural Roll Verification` (Tier 1) / `Sandbox Unlock, AI Pathing & Relationships` (Tier 2) / `Sandbox Spawn, Scavenger & ItemProperties` (Tier 3)
4. `Spawn & Sprite / Palette Rendering`
5. `BodyChunks, Collisions & Grab/Violence`
6. `Shelter Save / Load & Watcher Ripple Layer`
7. `Clean Disable & Zero ExceptionLog Errors`

Mỗi mục có 4 trạng thái (`Pass`, `Fail`, `Skip`, `Pending`), ô ghi chú trực tiếp tự lưu xuống `uat.json` (`PUT /api/projects/:id/uat`), thanh tiến độ phần trăm và nút `Reset`.

---

## 6. Quy Trình Cộng Tác Với AI (AI Co-Editing Workflow)

**Rain World Creature Studio** hỗ trợ cộng tác trực tiếp với AI thông qua **Dual-Mode CLI (`creature-studio-cli.js`)**, **AI Operator Skill** (`.agents/skills/creature-studio/SKILL.md`), và kiến trúc tách bạch giữa dữ liệu dự án với mã nguồn C# xuất ra:

### 1. Cộng tác trực tiếp qua `creature-studio-cli.js` (Khuyên dùng)
Thay vì để AI sửa tay file JSON thô (dễ sai schema hoặc lệch trạng thái trình duyệt), bạn hoặc AI có thể điều khiển toàn bộ Studio bằng **19 lệnh CLI** tại **`apps/creature-studio/bin/creature-studio-cli.js`**:

- **Chế độ Live (mặc định):** Tự dò server `http://127.0.0.1:4176` trong `800ms`. Khi bạn đang mở Creature Studio trên trình duyệt, mọi chỉnh sửa từ AI (tạo sinh vật, thêm `BodyChunks`/`Appendages`, chỉnh màu, thêm `Relationships`, vẽ icon PNG, tổng hợp 14 file WAV SFX, kiểm tra PPU, khóa C#, build DLL) đều đi qua đúng API & bộ kiểm tra Zod của Studio — bạn chỉ cần bấm **`F5`** trên trình duyệt để xem ngay kết quả!
- **Chế độ Headless tự động (`--headless` hoặc khi chưa bật Studio):** Tự dựng server tạm `127.0.0.1:0` từ `dist/server/app.js` để thực thi lệnh an toàn rồi tự tắt gọn gàng.
- **Cờ dùng chung:** `--compact` (gọn token cho AI), `--json`, `--url <baseUrl>`, `--headless`, `--help`.

```powershell
# 1. Kiểm tra trạng thái Studio, .NET, Fisobs & danh sách dự án (có gắn thẻ [LOCKED])
node apps/creature-studio/bin/creature-studio-cli.js status --compact

# 2. Đọc cấu hình sinh vật (tự lược bỏ base64 ảnh để tiết kiệm ngữ cảnh)
node apps/creature-studio/bin/creature-studio-cli.js inspect <id> --compact

# 3. Tinh chỉnh thông số, giải phẫu, quan hệ, icon 32x32, tổng hợp Bio-Acoustic SFX & kiểm định PPU
node apps/creature-studio/bin/creature-studio-cli.js patch <id> --set fisobsCreature.creatureFormula.visualRadius=950 --compact
node apps/creature-studio/bin/creature-studio-cli.js anatomy <id> set-palette --body "#14192b" --accent "#22e5d0" --pattern bioluminescent --compact
node apps/creature-studio/bin/creature-studio-cli.js relations <id> set --dir outgoing --target LanternMouse --type Eats --intensity 0.95 --compact
node apps/creature-studio/bin/creature-studio-cli.js sprite <id> gen-icon --size 32 --compact
node apps/creature-studio/bin/creature-studio-cli.js sfx <id> synth --preset skullcrawler --variants 2 --compact
node apps/creature-studio/bin/creature-studio-cli.js ppu <id> --compact

# 4. Khóa mã C# viết tay (nếu có), biên dịch DLL & kiểm tra log / UAT
node apps/creature-studio/bin/creature-studio-cli.js lock <id> --on --compact
node apps/creature-studio/bin/creature-studio-cli.js build <id> --compact
node apps/creature-studio/bin/creature-studio-cli.js logs --mod-id <modId> --errors-only --compact
node apps/creature-studio/bin/creature-studio-cli.js uat <id> show --compact
```

> **Skill cho AI:** Workspace đã cài sẵn sổ tay vận hành cho AI tại **`.agents/skills/creature-studio/SKILL.md`** — chứa trọn bộ quy tắc Luật PPU `20 px/tile` (`1.0` PPU), Đặc tả Custom Audio `sounds.txt` `v1.11.8`, `Custom C# Source Lock`, không ghi đè chỉnh sửa của bạn, kiểm tra `ppu` + `build` trước khi xin phép `deploy --yes`, và tiêu chuẩn thẩm mỹ sinh vật Rain World.

### 2. Vị trí tệp dự án & Bảo vệ mã nguồn C# bespoke (`Custom C# Source Lock`)
- **Dữ liệu thiết kế của Studio** được lưu nguyên tử tại:
  - `apps/creature-studio/data/projects/<project-id>/project.json` (toàn bộ thông số Anatomy, Palette, Stats, Formula, Relationships, AI, SFX, Sandbox, `customSourceLock` — kiểm tra bởi `shared/schema.ts`).
  - `apps/creature-studio/data/projects/<project-id>/uat.json` (trạng thái & ghi chú UAT).
  - `apps/creature-studio/data/projects/<project-id>/sprites/*.png` (các ảnh icon & atlas PNG đã tải lên) và `sfx/*.wav|*.ogg` (các clip âm thanh custom).
- **Mã nguồn C# đã xuất:** Khi đã chốt phần khung (Anatomy, Stats, Relationships, Trackers, SFX, Sprites) và kiểm tra ưng ý ở Tab 2 (`In-Game Render`), hãy nhấn **`Export Source`** (hoặc chạy `generate <id> --save-source`) để xuất toàn bộ project C# ra:
  - `apps/creature-studio/workspace-mods/<modId>/`
- **Bảo vệ mã C# viết tay bằng `Custom C# Source Lock`:** Ngay khi bạn hoặc AI bắt đầu viết hành vi C# chuyên sâu trong `workspace-mods/<modId>/src/*.cs` (ví dụ `chalkjaw-stalker`), hãy bật **`Custom C# Source Lock`** (trên `TopBar`, đầu Tab 9, hoặc chạy `creature-studio-cli.js lock <id> --on`). Khi đã khóa, mọi thao tác `Sync Sprites Only (Locked)`, `Build DLL`, và **`1-Click Build & Update Mod`** đều biên dịch trực tiếp file `.csproj` viết tay mà **tuyệt đối không bao giờ ghi đè `src/*.cs` hay xóa ảnh trong `mod/atlases/`** (vẫn tự động đồng bộ sprite & SFX `mod/soundeffects/` + `mod/modify/soundeffects/sounds.txt` không phá hủy)!

### 3. Quy trình Modular Multi-Part Sprites (`modularSprites`) & Luật PPU `20 px/tile`
Ngoài ảnh phủ đơn `bodyAtlas`, Creature Studio hỗ trợ ghép nhiều bộ phận PNG sắc cạnh ở đúng mật độ **`20 px/tile` (`1.0` PPU)** thông qua trường `anatomy.modularSprites`:
- Các trường cấu hình: `enabled`, `headClosedFile`, `headOpenFile`, `carapacePlateFiles` *(mảng các tấm vảy dựng sẵn đúng `1.0×` PPU như `["*Plate1.png", ..., "*Plate4.png"]` — thay vì phóng to/thu nhỏ lẻ 1 tấm ảnh gây vỡ mixel!)*, `carapacePlateFile` (dự phòng), `clawFootFile`, `tailTipFile`, và `plateCount`.
- **Quy trình cắt & kiểm duyệt pixel chuẩn Rain World cùng AI (`pixelcore`):**
  1. Tách các bộ phận PNG trong suốt với **`detectedArtPixelSize = 1.0`** (không khối giả pixel `2×2`, viền tối `0–1px` thanh mảnh chuẩn Rain World, khử sạch viền xám mờ) rồi kiểm định bằng `pixelcore` (`look.mjs --dark`: `isolated <= 2.5%`, `saturatedHot = 0%`).
  2. Đặt đồng bộ bộ PNG vào cả `apps/creature-studio/data/projects/<id>/sprites/` và `apps/creature-studio/workspace-mods/<modId>/mod/atlases/`, rồi chạy **`creature-studio-cli.js ppu <id> --compact`** (hoặc bấm `Normalize PPU` nếu cần) để xác nhận `1:1 PPU OK`.
  3. Kiểm tra trực tiếp ở Tab 2 (`In-Game Render`) tại **`1× Native`** (so với `Slugcat Scale (1:1)` & `Pink Lizard Scale (1:1)`) và **`2× Crisp`** kèm **`PPU Lock (Strict 1:1)`** + **`1px RW Texel Grid`** trước khi bấm **`Update Mod`** (hoặc `build <id>` khi đã bật `Custom C# Source Lock`).

### 4. Vòng lặp kiểm thử & đọc log cùng AI
1. Sau khi `build` đạt `0 errors`, chỉ chạy **`Safe Deploy to Rain World`** (hoặc `deploy <id> --yes` khi bạn cho phép) để chép mod vào `Rain World\RainWorld_Data\StreamingAssets\mods\<modId>\` và chạy thử trong **Arena Sandbox** hoặc phòng thực tế.
2. Mở **`Rain World Log Inspector`** ở Tab 9 (bật `Filter by <modId>` & `Errors only`), hoặc để AI chạy `creature-studio-cli.js logs --mod-id <modId> --errors-only --compact` đọc trực tiếp `BepInEx\LogOutput.log` và `exceptionLog.txt`.
3. Cập nhật kết quả `Pass`/`Fail` cùng ghi chú lỗi vào **`Creature Mod UAT Checklist`** (trên web hoặc bằng `creature-studio-cli.js uat <id> set ...`) để AI nắm rõ điểm cần sửa cho vòng lặp tiếp theo.

---

## 7. Khắc Phục Sự Cố (Troubleshooting)

### 1. Thiếu `Fisobs.dll` hoặc quên bật Fisobs trong Remix (Tier 2 & Tier 3)
- **Triệu chứng:** Thanh `StatusBar` báo thiếu Fisobs, lệnh `dotnet build` báo không tìm thấy namespace `Fisobs`, hoặc game vào Remix báo thiếu dependency `"fisobs"`.
- **Cách xử lý:**
  - Kiểm tra file `Rain World\RainWorld_Data\StreamingAssets\mods\fisobs\newest\plugins\Fisobs.dll` (hoặc `mods\fisobs\plugins\Fisobs.dll`) có tồn tại trên máy chưa.
  - Trong game, vào **Remix**, bật cả **`Fisobs`** lẫn mod của bạn, bấm **Apply** rồi khởi động lại game.
  - Nếu bạn không muốn phụ thuộc Fisobs, hãy cân nhắc dùng **Tier 1 (`cwt-variant`)**.

### 2. Lỗi `dotnet build` thất bại
- **Chưa cài `.NET SDK` hoặc không có trong `PATH`:** Mở PowerShell chạy `dotnet --version`; nếu lỗi, cài đặt .NET SDK rồi mở lại terminal & Studio.
- **Sai đường dẫn `Rain World` / thiếu DLL:** Kiểm tra lại `GET /api/env` (trên `StatusBar`) xem đã nhận diện đủ `PUBLIC-Assembly-CSharp.dll`, `HOOKS-Assembly-CSharp.dll`, và `BepInEx.dll` chưa. Nếu thư mục game nằm ở vị trí khác, thiết lập biến môi trường `RAIN_WORLD_DIR`.
- **Lỗi tải gói `Microsoft.NETFramework.ReferenceAssemblies` khi ngoại tuyến (offline):** Chạy `dotnet restore` 1 lần khi có mạng để bộ đệm NuGet lưu sẵn gói reference assemblies cho `net48`.
- **Lỗi cú pháp từ tên định danh hoặc trường tùy biến:** Mở khung MSBuild diagnostics ở Tab 9 và kiểm tra cảnh báo ở Tab 8 (`C# Code Preview`) — đảm bảo không dùng tên trùng từ khóa C# hoặc ký tự đặc biệt.

### 3. Lỗi Mod ID bị chặn khi Deploy (`Protected ID Blocked` / HTTP 400)
- **Nguyên nhân:** `Mod ID` của bạn trùng với một trong 7 ID hệ thống được bảo vệ (`watcher`, `moreslugcats`, `rwremix`, `jollycoop`, `expedition`, `devtools`, `fisobs`) hoặc chứa ký tự không hợp lệ.
- **Cách xử lý:** Vào đầu Tab 3 (`Stats & Formula`) → mục `Mod Identity & Architecture Tier`, đổi `Mod ID` sang mã duy nhất của riêng bạn (ví dụ `author.ten_sinh_vat`, chỉ gồm chữ thường `a-z`, số `0-9`, `.`, `_`, `-`) rồi lưu lại (`Ctrl+S`).

### 4. Sprite PNG không hiển thị hoặc hiện ô vuông trắng (`Futile_White`)
- **Kiểm tra đường dẫn Atlas (Single-PNG):** File PNG phải nằm đúng ở `mod/atlases/<TenAnh>.png` (không thừa đuôi `.png` khi gọi `Futile.atlasManager.LoadImage("atlases/<TenAnh>")`, không có ký tự tiếng Việt có dấu hoặc khoảng trắng).
- **Kiểm tra Sandbox Icon:** File icon phải nằm ở `mod/icon_<EntityId>.png` với `<EntityId>` khớp chính xác `Critob ID` (Tier 2) hoặc `Fisob ID` (Tier 3). Nhấn lại `Save Icon PNG` ở Tab 1 rồi `Export Source` + `Deploy`.
- **File ảnh giả PNG:** Nếu bạn đổi đuôi `.jpg`/`.webp` thành `.png`, Studio sẽ từ chối upload (vì kiểm tra 8-byte PNG header). Hãy xuất lại thành định dạng PNG thật.

### 5. Sinh vật hoặc vật phẩm không xuất hiện trong Sandbox / Arena
- Kiểm tra trong **Remix** xem mod của bạn (và **Fisobs** cho Tier 2/3) đã được đánh dấu bật và bấm **Apply** chưa.
- Vào Tab 7 (`Sandbox & Spawner`): đảm bảo công tắc `SandboxUnlockID` đang **bật**, và `Parent Unlock ID` đã đặt là **`Slugcat`** (nhấn nút `Auto-Unlock (Slugcat)`). Nếu để loài khác mà bạn chưa mở khóa trong Story, biểu tượng sẽ bị ẩn/khóa trong Sandbox.
- **Với Tier 1 (`cwt-variant`):** Biến thể CWT không tạo một ô mới trong Sandbox mà móc vào sinh vật gốc (`Base Creature`). Để test nhanh, hãy spawn loài gốc trong phòng thuộc `Target Region` với tỉ lệ `Natural Spawn Chance` cao (ví dụ `100%` khi test) hoặc đặt dòng `world_XX.txt` có tag `-{SpawnTag:1}`.

### 6. Crash game hoặc ngoại lệ trong `BepInEx\LogOutput.log` / `exceptionLog.txt`
- Mở Tab 9 → **`Rain World Log Inspector`** → nhấn `Refresh Logs` và bật `Filter by <modId>` + `Errors only` để đọc chính xác dòng stack trace đầu tiên.
- **Các lỗi phổ biến cần kiểm tra nhanh:**
  - *Hỏng save khi ngủ trong Shelter (Tier 3):* Kiểm tra các trường `Custom EntitySaveData Fields` xem có chứa ký tự `<` hay không.
  - *Lỗi khi tắt/bật lại mod trong Remix:* Đảm bảo bạn không xóa khối `Unregister()` trong `OnModsDisabled` khi tự chỉnh tay `Plugin.cs`.
  - *Lỗi khi tải phòng có đường đi đặc thù:* Thử chuyển `PreBaked Pathing` về `Ancestral` (trỏ tới sinh vật gốc cùng kiểu di chuyển) hoặc bật `IL.RoomPreparer.UpdateThread Pathing Guard` ở Tab 5.
  - *Lỗi tương tác xuyên tầng trong Watcher:* Đảm bảo `Watcher Ripple Compatibility` đang bật ở Tab 5 (hoặc `watcherRippleSaveCompat` ở Tab 3 với Tier 3).
