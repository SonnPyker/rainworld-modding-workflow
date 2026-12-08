# Rain World Interactive Modding Workflow Guide (`v1.11.8` / Watcher)

> **Bilingual End-to-End Playbook (Tiếng Việt + English technical syntax)** cho quy trình làm mod Rain World tương tác **Human-in-the-Loop** (có cổng duyệt bản nháp, công cụ đồng chỉnh sửa trực quan không ghi đè công sức người dùng, và vòng kiểm thử thực tế trong game).
>
> **Orchestrator Skill:** [`rainworld-mod-workflow`](../.agents/skills/rainworld-mod-workflow/SKILL.md) | **Tool Reference (33 MCP Tools):** [`tools/rained-mcp-cli-guide.md`](./tools/rained-mcp-cli-guide.md) | **Master Hub:** [`INDEX.md`](./INDEX.md)

---

## 1. Kiến Trúc Quy Trình 6 Giai Đoạn / 6-Stage Human-in-the-Loop Pipeline

Thay vì để AI tự xây phòng hoặc tự viết hàng nghìn dòng C# rồi mới đưa người dùng xem kết quả cuối cùng, toàn bộ workspace vận hành theo **6 giai đoạn có cổng kiểm soát (`0_spec` → `5_uat_deploy`)**:

```mermaid
flowchart TD
    S0["Stage 0: Spec and Vibe Lock (0_spec)<br/>rained_workflow_state init + HOOK-INDEX grep"] --> S1["Stage 1: Fast Mockup and Playtest (1_mockup)<br/>rained_room_playtest + rained_room_mockup (PNG/SVG)<br/>or C# Hook/API Contract"]
    S1 --> G1{"Approval Gate #1<br/>User approves silhouette,<br/>flow, or code contract?"}
    G1 -- "Revise mockup" --> S1
    G1 -- "Approved" --> S2["Stage 2: Craft Build and Dressing (2_build)<br/>Biome Kits + Chiaroscuro + rained_room_lint (0 err)<br/>or Watcher v1.11.8 C# dotnet build"]
    S2 --> S3["Stage 3: Render, Palette Audition and Self-Critique (3_preview)<br/>rained_room_render + rained_room_preview (tasteMetrics)<br/>+ read_file visual check + pre_coedit snapshot"]
    S3 --> S4["Stage 4: Interactive Co-Edit Loop (4_coedit)<br/>A: Standalone Arena Studio (apps/arena-studio/) or Fallback Workbench<br/>B: Live Rained GUI (Ctrl+Z Bridge + Review Pins)<br/>C: Chat Feedback"]
    S4 --> AO["Anti-Overwrite Sync<br/>rained_room_snapshot + rained_room_diff<br/>+ read open Feedback Pins"]
    AO -- "More polish needed" --> S3
    AO -- "Ready to playtest" --> S5["Stage 5: Package, Safe Deploy and UAT (5_uat_deploy)<br/>rained_mod_package --deploy -> In-Game UAT Checklist<br/>-> rained_log_inspect (BepInEx + exceptionLog)"]
    S5 --> UAT{"All UAT checks pass<br/>and logs clean?"}
    UAT -- "Issues or tweaks found" --> S4
    UAT -- "Shipped" --> DONE["Mod Verified and Ready"]
```

### Cấu Trúc Thư Mục `<project>/.workflow/`

Mọi dự án mod (dù là Arena, Region hay C# plugin) đều lưu trạng thái quy trình tập trung trong `<project>/.workflow/` do `rained_workflow_state` và `rained_workbench_start` dùng chung:

| File / Folder | Mục Đích / Purpose | Tool Quản Lý |
| :--- | :--- | :--- |
| `.workflow/state.json` | Giai đoạn hiện tại (`0_spec`..`5_uat_deploy`), lịch sử duyệt cổng (`gateApproved`), artifact chính | `rained_workflow_state` |
| `.workflow/spec.json` | Hồ sơ thiết kế đã khóa: `modId`, `modName`, `modType`, biome, `palette`, danh sách phòng/file | `rained_workflow_state` |
| `.workflow/feedback.json` | Danh sách **Feedback Pins** có tọa độ `(x, y, layer)`, `category`, `text`, `status` (`open` / `resolved`), `resolutionNote` | `rained_workflow_state`, `rained_workbench_start`, `rained_bridge_launch` |
| `.workflow/uat.json` | **UAT Checklist** sinh riêng theo từng `modType` (`pending` / `pass` / `fail` / `blocked` + `notes`) | `rained_workflow_state`, `rained_workbench_start` |
| `.workflow/snapshots/` | Bản chụp nguyên vẹn (`.txt`/`.rwlz` + lightmap `.png` + `meta.json` kèm SHA-256) trước/sau khi người dùng sửa tay | `rained_room_snapshot`, `rained_room_diff`, `rained_workbench_start` |

---

## 2. Hướng Dẫn Chi Tiết Theo 5 Hướng Làm Mod / 5 Mod Track Walkthroughs

### Track 1: Arena Diorama (`modType: "arena"`)

- **Skills cần nạp:** [`rainworld-mod-workflow`](../.agents/skills/rainworld-mod-workflow/SKILL.md) + [`rained-aesthetic-taste`](../.agents/skills/rained-aesthetic-taste/SKILL.md) + [`rained-level-design`](../.agents/skills/rained-level-design/SKILL.md)
- **Tài liệu & Template:** [`level-design-taste/03-environmental-dressing-and-biome-kits.md`](./level-design-taste/03-environmental-dressing-and-biome-kits.md), [`templates/rained-design-templates/README.md`](./templates/rained-design-templates/README.md) (`07-diorama-arena-showcase`)

| Stage | Việc Làm Cụ Thể (Concrete Actions) | Tiêu Chuẩn Qua Cổng (Exit Criteria) |
| :--- | :--- | :--- |
| **0. Spec** | Khóa chủ đề Arena (`66–70 × 38–40` tiles), focal centerpiece, target `palette` (0–35) + `fadePalette`, chọn 1 trong 6 Biome Kit. Chạy `rained_workflow_state` (`init`, `modType: "arena"`). | `spec.json` khóa xong biome, palette và 3 tầng combat (Bottom/Middle/Top Thirds). |
| **1. Mockup** | Khởi tạo khung phòng bằng blueprint hoặc `rained_room_sculpt` (chưa rải prop nhỏ). Chạy **`rained_room_playtest`** (kiểm tra đường nhảy, tường leo, thoát hố, không ngõ cụt bẫy) + **`rained_room_mockup`** (`scale: 8`, `palette: <N>`, `showPlaytest: true`). | **Gate #1:** Playability Score `>= 80`, `0` `SOFTLOCK_PIT`, `0` `UNREACHABLE_ENTRANCE`, người dùng duyệt PNG blockout (hoặc mở Web Workbench). |
| **2. Build** | Đắp **3 material riêng biệt** cho L1/L2/L3 (`~58% L1 : ~23% L2 : ~19% L3`), dựng `backdrop_framing`, đặt 15–40+ structural tiles, 20–50+ props độ sâu `0..29`, dây võng `add_hanging_rope`, rải 3–6 effect bám mép bằng `auto_dress_edges`, vẽ Chiaroscuro bằng `rained_room_edit_lightmap` (`20–30%` Sunlit). | `rained_room_lint` = **0 errors**; `rained_room_playtest` vẫn xanh sau khi trang trí. |
| **3. Preview** | Chạy **`rained_room_render`** (Drizzle) → **`rained_room_preview`** với bảng màu mục tiêu. Đọc `tasteMetrics` và soi ảnh preview thật bằng `read_file`. Tự sửa lỗi thô/phẳng trước khi bàn giao; tạo snapshot `pre_coedit`. | Ảnh true-color đạt độ tương phản rõ nét, viền diorama dày 3–6 ô, không bị hộp. |
| **4. Co-Edit** | Mở **Rain World Arena Studio** (`apps/arena-studio/`, xem [`MANUAL.md`](../apps/arena-studio/MANUAL.md)) hoặc gọi **`rained_workbench_start`** (tự động gọi `apps/arena-studio/` khi đã build, hoặc rơi về Arena Workbench gọn nhẹ): chỉnh L1/L2/L3, tiles/props/ropes, effects, lightmap, `_settings.txt`/`_arena.txt`, thử **126 bảng màu 60 FPS** + thanh **Before/After** + Panorama, đặt **Feedback Pins** — hoặc mở **`Rained.exe`** qua `rained_bridge_launch`. AI luôn chạy `snapshot` → `diff` → giữ nguyên phần user sửa. | Toàn bộ Feedback Pins chuyển sang `resolved`. |
| **5. Deploy & UAT** | Chạy **`rained_mod_package`** (`deploy: true`) để kiểm `modinfo.json`, tự đọc `Palette`/`FadePalette`/`EffectColorA`/`EffectColorB` từ `*_settings.txt` để sinh **`426×240` `thumbnail.png`** + **`100×50` `levels/<name>_thumb.png`**, chép an toàn vào `StreamingAssets\mods\<id>\`. Test trong Competitive/Sandbox Arena + chạy `rained_log_inspect`. | Arena hiển thị thumbnail `100×50` sắc nét, spawn đủ người chơi/item, không lag/softlock, log sạch. |

---

### Track 2: Full Custom Region (`modType: "region"`)

- **Skills cần nạp:** [`rainworld-mod-workflow`](../.agents/skills/rainworld-mod-workflow/SKILL.md) + [`rainworld-region-modding`](../.agents/skills/rainworld-region-modding/SKILL.md) + [`rained-level-design`](../.agents/skills/rained-level-design/SKILL.md) + [`rained-aesthetic-taste`](../.agents/skills/rained-aesthetic-taste/SKILL.md)
- **Tài liệu & Template:** [`tutorials/01-07-regions-rooms-gates-shelters.md`](./tutorials/01-07-regions-rooms-gates-shelters.md), [`tutorials/08-11-devtools-tiles-links-pearls.md`](./tutorials/08-11-devtools-tiles-links-pearls.md), [`templates/region-starter/modinfo.json`](./templates/region-starter/modinfo.json), [`level-design-taste/03-environmental-dressing-and-biome-kits.md`](./level-design-taste/03-environmental-dressing-and-biome-kits.md)

| Stage | Việc Làm Cụ Thể (Concrete Actions) | Tiêu Chuẩn Qua Cổng (Exit Criteria) |
| :--- | :--- | :--- |
| **0. Spec** | Chốt mã vùng 2–4 ký tự (`XX` hoặc 4 ký tự kiểu Watcher `WVWA`), 3–4 Subregions với **Palette Arc** (`_settings_template` + `FadePalette` tăng dần), mật độ Shelter (`7.5–9%`, `2–3` hops từ Karma Gate), và danh sách timeline mục tiêu (`SlugcatStats.Timeline`). | `spec.json` khóa sơ đồ subregion, cửa nối vùng vanilla, và ngân sách sinh vật. |
| **1. Mockup** | Khởi tạo `world_xx.txt` bằng `rained_region_world_edit` và xuất bản đồ cấu trúc tức thì bằng **`rained_room_mockup --world`** (SVG phân màu subregion, Shelter hình thoi xanh, Gate lục giác vàng, tô đỏ link lỗi) + blockout PNG cho 1–2 phòng đại diện (Vista + Shelter). | **Gate #1:** Người dùng duyệt đồ thị kết nối SVG + cảm giác không gian phòng mẫu. |
| **2. Build** | Xây & trang trí phòng theo nhóm subregion (`~67% L1 : ~19% L2 : ~14% L3`), đồng bộ cao độ cửa ra/mực nước/material giữa các phòng liền kề. Thiết lập Karma Gate (`locks.txt` với `[ADD]`, đối xứng `DISCONNECTED : GATE`) và **kiểm tra an toàn Shelter** (quét spawn column-major bottom-left — bịt kín đường hở ra viền buffer tránh freeze!). | `rained_room_lint` = **0 errors** mọi phòng; **`rained_region_validate`** đạt **100% entrance parity** với `world_xx.txt`. |
| **3. Preview** | Render Drizzle + chạy `rained_room_preview` kiểm tra tính liên tục bảng màu giữa các phòng nối tiếp nhau; chú ý hiệu ứng tiết chế (`Flies 0.10–0.25`, `Grime 0.15–0.32`, `Fog 0.25–0.55`). | Không đứt gãy thị giác giữa các phòng nối tiếp; `tasteMetrics` đạt chuẩn từng subregion. |
| **4. Co-Edit** | Dùng **`rained_room_mockup --world`** (SVG sơ đồ vùng) + **`rained_region_world_inspect`** / **`rained_region_validate`** để rà soát kết nối vùng; mở **`Rained.exe`** qua `rained_bridge_launch` (hoặc chỉnh từng phòng đơn lẻ qua `rained_workbench_start`) để điêu khắc từng phòng. Luôn áp dụng quy tắc `snapshot` + `diff` trước khi AI sửa tiếp. | Mọi góp ý về pacing, đường đi, cửa nối và ánh sáng đều được xử lý sạch. |
| **5. Deploy & UAT** | Chạy **`rained_mod_package --deploy`** (tự gọi `validateWorld` trước khi deploy). Test trong game bằng Warp Menu + DevTools (`O` → `H` 7 trang, xuất `map_xx.png`), ngủ thử từng Shelter, đi qua Karma Gate (nhớ kiểm điều kiện Watcher `maxRippleLevel >= 1f`), rồi chạy `rained_log_inspect`. | Vào được mọi phòng, Shelter lưu chu kỳ không đứng máy, Gate mở đúng Karma, log không có lỗi `WorldLoader`. |

---

### Track 3: Custom Creature / Variant / Carryable Item (`modType: "creature"`)

- **Skills cần nạp:** [`rainworld-mod-workflow`](../.agents/skills/rainworld-mod-workflow/SKILL.md) + [`rainworld-code-modding`](../.agents/skills/rainworld-code-modding/SKILL.md)
- **Tài liệu & Template:** [`wiki-and-community/04-custom-creatures-and-objects.md`](./wiki-and-community/04-custom-creatures-and-objects.md), [`mod-case-studies/02-kiwis-creatures-code-patterns.md`](./mod-case-studies/02-kiwis-creatures-code-patterns.md), [`mod-case-studies/03-fisobs-library-reference.md`](./mod-case-studies/03-fisobs-library-reference.md), [`templates/creature-variant-cwt-starter/MyCreatureVariantMod.csproj`](./templates/creature-variant-cwt-starter/MyCreatureVariantMod.csproj), [`templates/fisobs-creature-starter/MyFisobsMod.csproj`](./templates/fisobs-creature-starter/MyFisobsMod.csproj)

| Stage | Việc Làm Cụ Thể (Concrete Actions) | Tiêu Chuẩn Qua Cổng (Exit Criteria) |
| :--- | :--- | :--- |
| **0. Spec** | Chọn kiến trúc: **Tier 1 CWT Vanilla Variant** (không cần Fisobs, nhẹ và ít xung đột) hay **Tier 2/3 Fisobs `Critob` / `Fisob`** (`io.github.dual.fisobs`). Grep [`HOOK-INDEX.md`](./HOOK-INDEX.md) kiểm tên `CreatureTemplate.Type`, AI trackers, và 46 hook nội bộ Fisobs (tránh double-hook). | `spec.json` khóa kiến trúc, stats, hành vi AI, bảng quan hệ, và phương án sprite (`LoadImage` PNG hay Futile Atlas). |
| **1. Mockup** | Trình bày **Contract thiết kế**: danh sách `ExtEnum` (`register: true` + `Unregister()`), công thức `CreatureFormula` hoặc cấu trúc `ConditionalWeakTable`, hook `StaticWorld.InitCustomTemplates`, cơ chế bảo vệ `IL.RoomPreparer.UpdateThread`, và tương thích Watcher `rippleLayer`. | **Gate #1:** Người dùng duyệt thông số, hành vi AI, tương tác & `modinfo.json` dependencies. |
| **2. Build** | Chép starter `.csproj` (`net48`), viết C# tuân thủ chuẩn `v1.11.8` (dùng manual `MonoMod.RuntimeDetour.Hook` cho getter/setter như thuộc tính sinh vật; không gọi Unity API trong thread `RoomPreparer`). Biên dịch `dotnet build -c Release` sạch cảnh báo/lỗi. | Build 0 error, DLL xuất đúng vào `mod/plugins/`, asset sprite/icon đúng đường dẫn. |
| **3. Preview** | Rà soát tĩnh: xác minh không double-hook với Fisobs, kiểm tra fallback đồ họa & Sandbox unlock icon, đối chiếu `IDAndRippleLayerString` và vòng đời `OnModsInit`/`OnModsDisabled`. | Sẵn sàng thử nghiệm tương tác (hoặc kèm Arena sandbox test nhỏ nếu cần). |
| **4. Co-Edit** | Người dùng tinh chỉnh cân bằng (tốc độ, máu, độ hung hãn, màu sắc, tỷ lệ spawn) qua Remix `OptionInterface` hoặc phản hồi theo từng vòng chạy thử; AI cập nhật gọn theo đúng phạm vi thay đổi. | Hành vi sinh vật/item đúng cảm giác mong muốn, không phá hỏng cân bằng sinh thái. |
| **5. Deploy & UAT** | Chạy **`rained_mod_package`** (`buildCs: true`, `deploy: true`). Người dùng thử trong **Arena Sandbox** (spawn 1v1, tương tác giáo/đá/lizard) và **Story Mode** (qua chuyển phòng, lưu shelter, Watcher Ripple). Quét log bằng **`rained_log_inspect`**. | Không `NullReferenceException` khi chết/chuyển phòng/ngủ đông, `health: "clean"`. |

---

### Track 4: Custom Slugcat & Campaign (`modType: "slugcat"`)

- **Skills cần nạp:** [`rainworld-mod-workflow`](../.agents/skills/rainworld-mod-workflow/SKILL.md) + [`rainworld-code-modding`](../.agents/skills/rainworld-code-modding/SKILL.md)
- **Tài liệu & Template:** [`wiki-and-community/03-custom-slugcats-and-campaigns.md`](./wiki-and-community/03-custom-slugcats-and-campaigns.md), [`game-internals/03-player-and-slugcat-internals.md`](./game-internals/03-player-and-slugcat-internals.md), [`templates/slugbase-starter/mod/slugbase/my_slugcat.json`](./templates/slugbase-starter/mod/slugbase/my_slugcat.json)

| Stage | Việc Làm Cụ Thể (Concrete Actions) | Tiêu Chuẩn Qua Cổng (Exit Criteria) |
| :--- | :--- | :--- |
| **0. Spec** | Khóa danh tính Slugcat (`id`, màu sắc, chỉ số tốc độ/nhảy/thức ăn, kỹ năng chủ động `InputPackage.spec` hoặc tổ hợp phím), chiến dịch (`world_state`, `timeline_after`, phòng khởi đầu), và hướng đồ họa (DMS hay `PlayerGraphics`). | `spec.json` chốt rõ gameplay loop và mốc `SlugcatStats.Timeline`. |
| **1. Mockup** | Soạn bản nháp `mod/slugbase/<id>.json` + contract các `PlayerFeature`/`GameFeature` C# và hook `Player`/`PlayerGraphics` (`Array.Resize` sau `orig`, tuyệt đối không hardcode tổng số sprite!). | **Gate #1:** Người dùng duyệt JSON campaign + thiết kế cơ chế đặc biệt trước khi code sâu. |
| **2. Build** | Hoàn thiện SlugBase JSON, scene menu/dream, và plugin C# `v1.11.8` (dùng overload `SlugcatStats.Timeline`, nhớ `Timeline.Watcher` KHÔNG nằm trong `SlugcatTimelineOrder()`, khớp 2-arg `RainWorldGame.Win(bool malnourished, bool fromWarpPoint)`). Build `dotnet build -c Release`. | JSON hợp lệ, C# biên dịch 0 lỗi, tương thích đa người chơi (Jolly Co-op không chia sẻ biến static giữa các `Player` — dùng `ConditionalWeakTable`). |
| **3. Preview** | Kiểm tra lại sprite layering (15 `RoomCamera.SpriteLayers`), save data isolation (`SaveState` / `DeathPersistentSaveData`), và fallback khi tắt/bật mod trong Remix. | Đủ điều kiện triển khai vào thư mục mod để test cảm giác điều khiển. |
| **4. Co-Edit** | Chạy vòng lặp tinh chỉnh nhanh cảm giác điều khiển (physics, stamina, màu lông, menu art) nhờ SlugBase hot-reload + chỉnh thông số qua Remix UI / phản hồi chat. | Cảm giác điều khiển mượt, dễ đọc, không xung đột input với Downpour/Watcher. |
| **5. Deploy & UAT** | Chạy **`rained_mod_package --deploy`**. Test chọn Slugcat ở Story Menu, vào phòng đầu tiên, thử kỹ năng, ngủ qua chu kỳ (save/reload), kiểm tra trong Jolly Co-op (P1/P2) và Arena. Soi log bằng **`rained_log_inspect`**. | Khởi tạo campaign, lưu/tải game và Co-op chạy sạch không ngoại lệ. |

---

### Track 5: BepInEx Code Plugin / Custom Shader / Region Mechanics / POM (`modType: "code_plugin"`)

- **Skills cần nạp:** [`rainworld-mod-workflow`](../.agents/skills/rainworld-mod-workflow/SKILL.md) + [`rainworld-code-modding`](../.agents/skills/rainworld-code-modding/SKILL.md)
- **Tài liệu & Template:** [`wiki-and-community/01-setup-bepinex-hooks-il.md`](./wiki-and-community/01-setup-bepinex-hooks-il.md), [`wiki-and-community/05-deep-modding-architecture.md`](./wiki-and-community/05-deep-modding-architecture.md), [`mod-case-studies/01-region-mods-code-patterns.md`](./mod-case-studies/01-region-mods-code-patterns.md), [`game-internals/05-hook-points-and-watcher-api.md`](./game-internals/05-hook-points-and-watcher-api.md), [`templates/bepinex-plugin/MyRainWorldMod.csproj`](./templates/bepinex-plugin/MyRainWorldMod.csproj), [`templates/custom-shader-assetbundle-starter/CustomShaderMod.csproj`](./templates/custom-shader-assetbundle-starter/CustomShaderMod.csproj), [`templates/region-mechanics-starter/RegionMechanicsMod.csproj`](./templates/region-mechanics-starter/RegionMechanicsMod.csproj), [`templates/pom-object-starter/MyPomMod.csproj`](./templates/pom-object-starter/MyPomMod.csproj)

| Stage | Việc Làm Cụ Thể (Concrete Actions) | Tiêu Chuẩn Qua Cổng (Exit Criteria) |
| :--- | :--- | :--- |
| **0. Spec** | Xác định phạm vi kỹ thuật: Gameplay/Hook plugin, AssetBundle Custom Shader (Unity `2020.3.45`), zero-POM `PlacedObject` + `RoomSpecificScript`, hay POM `ManagedData`. Grep [`HOOK-INDEX.md`](./HOOK-INDEX.md) lấy đúng chữ ký `v1.11.8`. | `spec.json` khóa danh sách hook, `OptionInterface` keys (chỉ `a-zA-Z0-9_`), và tài nguyên đi kèm. |
| **1. Mockup** | Viết **Architecture & Hook Contract**: `On.*` vs manual `MonoMod.RuntimeDetour.Hook` (cho property getter/setter & explicit interface) vs guarded `IL.*` (`TryGotoNext`), chiến lược thread safety (không gọi UnityEngine API trong `WorldLoader`/`RoomPreparer`), và cấu trúc `modinfo.json`. | **Gate #1:** Người dùng duyệt kiến trúc hook, Remix options, và đường dẫn deploy. |
| **2. Build** | Chép starter `.csproj` tương ứng, bọc `OnModsInit` trong `_isInit` + `try/catch`, dùng `Shader.PropertyToID` + fallback `"Basic"` cho Shader, bật `RoomSpecificScriptActive: ON` nếu dùng script theo phòng, dùng `ExtEnum(..., register: true)` + `.Unregister()`. Build `dotnet build -c Release`. | Build sạch 0 error; không vi phạm bất kỳ quy tắc Watcher `v1.11.8` nào. |
| **3. Preview** | Tự rà soát code theo checklist chống lỗi thực chiến: chính tả gốc của game (`Singal`, `slatedForDeletetion`, `Consious`, `damageRestistances`, `impactTreshhold`), `15` `SpriteLayers` (`"Sand"` #6, `"WarpPoint"` #12), và đường dẫn `newest/plugins/` nếu nhắm đa phiên bản. | Code review nội bộ sạch lỗi vòng đời và rò rỉ hook. |
| **4. Co-Edit** | Người dùng thử trong game, thay đổi giá trị Remix UI / DevTools Objects (`O`+`H`), góp ý hiệu ứng hoặc hành vi; AI chỉnh và build lại nhanh từng vòng. | Đạt đúng mục tiêu gameplay / thị giác. |
| **5. Deploy & UAT** | Chạy **`rained_mod_package`** (`buildCs: true`, `deploy: true`). Kiểm tra tải mod trong Remix, thử bật/tắt mod (kiểm `OnModsDisabled`), kiểm tra thực thi trong DevTools/gameplay, sau đó gọi **`rained_log_inspect`**. | Không lỗi `WrapModInitHooks`, không lỗi IL cursor, không exception khi chuyển cảnh, `health: "clean"`. |

---

## 3. Cẩm Nang Đồng Chỉnh Sửa Tương Tác / Interactive Co-Editing Playbook

Mục tiêu của **Stage 4 (`4_coedit`)** là kết hợp tốc độ sinh cấu trúc/trang trí của AI với con mắt nghệ thuật và thao tác trực tiếp của con người mà **không bao giờ làm mất công sức chỉnh tay của người dùng**.

### 3.1. Khi Nào Dùng Công Cụ Nào?

| Bề Mặt Co-Edit | Công Cụ Khởi Chạy | Mạnh Nhất Khi... | Cách Đồng Bộ Với AI |
| :--- | :--- | :--- | :--- |
| **Rain World Arena Studio** (`apps/arena-studio/`, `http://127.0.0.1:4174` / fallback `4173`) | `npm --prefix apps/arena-studio run dev`, `rained_workbench_start`, hoặc `node rained-mcp/bin/rained-workbench.js <arena.txt>` *(chi tiết tại [`apps/arena-studio/MANUAL.md`](../apps/arena-studio/MANUAL.md))* | Chuyên biệt 100% cho **Arena modding** (tách sạch khỏi Region bloat): chỉnh đa lớp L1/L2/L3, slopes, poles, lối tắt/den, tiles/props/ropes, effects matrix, cọ LightMap, chỉnh trực tiếp `*_settings.txt` & `*_arena.txt`, **đặt Feedback Pins theo tọa độ**, **chuyển 126 bảng màu Rain World ở 60 FPS** + Panorama + thanh **Before/After**, playtest, đóng gói & tick UAT ngay trên trình duyệt (100% offline). | Tự động ghi trực tiếp `.workflow/feedback.json`, `.workflow/uat.json`, tạo backup snapshot trước khi lưu room, đồng bộ `Rained.exe`. Nếu `apps/arena-studio/` chưa build, `rained_workbench_start` tự rơi an toàn về bản Arena fallback gọn nhẹ. |
| **Live Rained GUI** (`Rained.exe`) | `rained_bridge_launch` + `rained_bridge_send` | Muốn điêu khắc tile/prop/rope phức tạp bằng đầy đủ công cụ nguyên bản của Rained v2.5.1, với **Ctrl+Z** cho mọi thao tác cả người lẫn AI. *(Autoload không xâm lấn: chép `rained_mcp_bridge.lua` vào `<RAINED_DIR>\scripts\autoload\` cho bản portable `[asm]`, hoặc `%APPDATA%\rained\scripts\autoload\` cho bản installer `[winappdata]`; chi tiết tại [`rained-mcp/lua-bridge/README.md`](../rained-mcp/lua-bridge/README.md).)* | Dùng lệnh menu trong Rained (`Edit > ...`): `MCP Bridge: Save & Notify Agent`, `MCP Bridge: Drop Review Pin at View Center`, `MCP Bridge: Reload Active Room From Disk`; AI kéo sự kiện về bằng `rained_bridge_launch` / `rained_workflow_state` (`import_bridge`) và đồng bộ ngược bằng `reload_level` / `focus_cell`. |
| **CLI / MCP Headless** | `rained-mcp` / `rained-cli` | Thực hiện thao tác hàng loạt chính xác (`rained_room_batch`, `rained_room_sculpt`, `rained_room_edit_lightmap`), kiểm lỗi (`lint`, `playtest`, `validate`), render Drizzle và preview tự động. | Mọi lệnh đọc/ghi cùng định dạng `.txt` (`\r` CR) + lightmap `.png`, nên 3 bề mặt liên thông 100%. |

### 3.2. Quy Tắc Bắt Buộc Chống Ghi Đè / Mandatory Anti-Overwrite Protocol

Đây là luật thép bảo vệ thao tác tay của người dùng trong suốt Stage 4:

1. **Trước khi bàn giao cho người dùng sửa:** AI chụp bản gốc bằng `rained_room_snapshot` (`label: "pre_coedit"`).
2. **Người dùng tự sửa** trên Web Workbench (nút `Save to Disk` cũng tự chụp backup) hoặc trong `Rained.exe` (`Save & Notify Agent`), đồng thời có thể thả các **Feedback Pins** tại điểm muốn AI xử lý.
3. **Khi người dùng quay lại báo AI sửa tiếp — AI TUYỆT ĐỐI KHÔNG chạy đè nguyên kịch bản tạo phòng từ đầu!** AI phải chạy đúng 4 bước:
   - **Bước 1:** Gọi `rained_room_snapshot` (`label: "user_edit"`) để khóa an toàn phiên bản người dùng vừa sửa.
   - **Bước 2:** Gọi **`rained_room_diff`** so sánh snapshot `pre_coedit` → file hiện tại. Đọc rõ từng vùng người dùng đã chạm tay (`geometryChanges` bounding boxes, `tileChanges`, `propChanges`, `effectChanges`, `cameraChanges`, `envChanges`, `lightmapChanges`).
   - **Bước 3:** Gọi **`rained_workflow_state`** đọc danh sách Feedback Pins đang `open` (nếu dùng Rained GUI, chạy `import_bridge` trước để kéo mọi `user_pin` về `.workflow/feedback.json`).
   - **Bước 4:** Chỉ thực hiện các chỉnh sửa định điểm (`rained_room_edit_*`, `rained_room_batch`, `rained_room_sculpt`, `rained_room_edit_lightmap`) **bên ngoài hoặc tương thích với vùng người dùng đã sửa**, cập nhật trạng thái pin thành `resolved` kèm `resolutionNote`, rồi chạy lại `playtest` → `lint` → `render` → `preview` (và gửi `reload_level` nếu Rained GUI đang mở).

### 3.3. Luồng Vòng Đời Feedback Pins

```text
User clicks tile (x, y, layer) in Workbench  ──┐
  OR runs "Drop Review Pin at View Center"     ├──> .workflow/feedback.json (status: "open")
  inside Rained.exe (imported via bridge)    ──┘
                                                       │
                                                       ▼
AI runs rained_room_snapshot + rained_room_diff + reads open pins
                                                       │
                                                       ▼
AI applies targeted edit preserving user work ──> marks pin "resolved" + resolutionNote
                                                       │
                                                       ▼
AI re-renders & previews (or sends reload_level / focus_cell to Rained GUI)
```

---

## 4. Cẩm Nang Kiểm Thử Trong Game & Đọc Log / UAT & Log Inspection Playbook

### 4.1. Đóng Gói & Triển Khai An Toàn (`rained_mod_package`)

- Lệnh: `rained_mod_package` (CLI: `node rained-mcp/bin/rained-cli.js mod package <projectDir> --deploy`).
- Cơ chế bảo vệ tích hợp:
  - Kiểm chứng `modinfo.json` (`id`, `name`, `version`, `requirements`, cảnh báo thiếu `priorities` khi sửa DLC).
  - Nếu là Arena: tự động đọc `Palette`, `FadePalette`, `EffectColorA`, `EffectColorB` từ `*_settings.txt` và thu nhỏ ảnh render `*_1.png` thành **`426×240` `thumbnail.png`** (mod root) & **`100×50` `levels/<name>_thumb.png`** (Arena selector) bằng Pure-Node PNG (không cần cài ImageMagick/Python).
  - Nếu là Region: tự gọi `validateWorld` đối chiếu 100% entrance parity.
  - Nếu có `.csproj` và bật `buildCs: true`: chạy `dotnet build -c Release` trước khi chép.
  - **Khóa đường dẫn tuyệt đối (Path Confinement):** chỉ cho phép ghi vào `Rain World\RainWorld_Data\StreamingAssets\mods\<mod_id>\`, từ chối mọi `mod_id` trùng DLC gốc (`watcher`, `moreslugcats`, `rwremix`, `jollycoop`, `expedition`, `devtools`).

### 4.2. Quy Trình Kiểm Thử Thực Tế Trong Rain World (`v1.11.8`)

1. **Bật Mod Trong Remix:** Vào menu **Remix** → bật `<mod_name>` (và bật **Dev Tools** nếu kiểm tra room/region) → nhấn **Apply** → khởi động lại game nếu mod có DLL mới.
2. **Arena Track:** Vào **Arena → Competitive / Sandbox**, kiểm tra ảnh thumbnail, chọn màn chơi, chạy thử mọi đường nhảy, cột leo, ống shortcut, thả sinh vật kiểm tra AI không bị kẹt góc.
3. **Region Track:** Mở **Warp Menu** (bật `GET FANCY` nếu cần tải lại world), dịch chuyển tới phòng đầu tiên của vùng `XX`, bật DevTools bằng phím **`O`**, sau đó bấm **`H`** để duyệt qua đủ 7 trang:
   - `Room Settings` (kiểm `Palette`, `FadePalette`, `EffectColorA/B`, `Grime`, `Fog`, lưu `_settings.txt`)
   - `Objects` (đặt/chỉnh `PlacedObject`, kiểm `LightSource`, `CustomDecal`, `WaterFall`)
   - `Sound` (nghe thử `OMNI` & `SPOT` ambience)
   - `Map` (xếp bố cục bản đồ vùng và xuất `map_xx.png`)
   - `Triggers` / `Dialog` / `Background`
   - Ngủ thử **mọi Shelter** (đảm bảo không đóng băng màn hình khi lưu/tỉnh dậy) và đi qua **Karma Gate** (kiểm tra cả nhân vật thường lẫn Watcher nếu hỗ trợ).
4. **Code / Creature / Slugcat Tracks:** Thử bật/tắt tùy chọn trong Remix `OptionInterface`, chuyển qua nhiều phòng, chết & hồi sinh, lưu/tải lại save, thử Jolly Co-op (2 người chơi) nếu có hook `Player`/`PlayerGraphics`.

### 4.3. Bảng Chẩn Đoán Nhanh Sau Khi Chạy `rained_log_inspect`

Sau mỗi phiên test của người dùng, AI chạy **`rained_log_inspect`** (CLI: `rained-cli mod logs --mod <modId>`) để đọc read-only 3 file: `Rain World\BepInEx\LogOutput.log`, `Rain World\exceptionLog.txt`, và `Rain World\consoleLog.txt`:

| Dấu Hiệu Trong Log / Triệu Chứng | Nguyên Nhân Thường Gặp (`v1.11.8`) | Cách Khắc Phục |
| :--- | :--- | :--- |
| Mod tự bị tắt sau khi bấm Apply, thấy `WrapModInitHooks` trong `LogOutput.log` | Exception chưa được bắt bên trong `On.RainWorld.OnModsInit` | Bọc toàn bộ `OnModsInit` trong `if (_isInit) return; _isInit = true;` + `try/catch` và log chi tiết lỗi thực sự. |
| `MissingMethodException` cho `WorldLoader`, `RoomSettings.Load`, hoặc `RainWorldGame.Win` | Gọi nhầm overload `[Obsolete]` cũ (`SlugcatStats.Name`) hoặc `Win(bool)` 1 tham số | Chuyển sang overload `SlugcatStats.Timeline` và 2-arg `RainWorldGame.Win(bool malnourished, bool fromWarpPoint)`. |
| `IndexOutOfRangeException` trong `RoomCamera` hoặc `PlayerGraphics` | Hardcode số layer cũ hoặc độ dài mảng `sLeaser.sprites` | `v1.11.8` có **15 `SpriteLayers`** (`"Sand"` #6, `"WarpPoint"` #12); luôn dùng `Array.Resize` sau `orig` trong `InitiateSprites`. |
| `KeyNotFoundException` hoặc `ArgumentException` khi tạo `ExtEnum` sau khi bật/tắt mod | Thiếu `register: true` hoặc quên gọi `.Unregister()` trong `OnModsDisabled` | Đăng ký `new MyEnum("Name", register: true)` và hủy sạch trong `OnModsDisabled`. |
| `ILCursor` / `NullReferenceException` trong `IL.*` hook | Dùng `GotoNext` không kiểm tra nên vỡ khi mã game đổi nhẹ | Chuyển sang `if (!c.TryGotoNext(...)) { Logger.LogWarning(...); return; }`. |
| `RoomSpecificScript` không chạy dù đã thêm vào phòng | Quên cờ cấu hình trong `_settings.txt` của phòng | Thêm `RoomSpecificScriptActive: ON` vào `<room>_settings.txt`. |
| Vào phòng bị crash hoặc sai cửa nối (`IndexOutOfRange` trong `RoomRealizer`/`WorldLoader`) | Số cửa `Room Entrance` trong file room lệch với `world_XX.txt` hoặc sai thứ tự row-major | Chạy `rained_room_inspect` + `rained_region_validate`, chỉnh khớp số lượng và thứ tự cửa (trên-trái → dưới-phải). |
| Đứng máy / treo vô hạn khi mở Shelter | Lỗi quét spawn column-major bottom-left của `ShelterDoor` thoát ra viền `bufferTiles` | Bịt kín mọi đường khí thông ra viền bằng ô Solid, material `Invisible`, hoặc tile `Void1`–`Void5` (xem [`tutorials/01-07`](./tutorials/01-07-regions-rooms-gates-shelters.md) Video 07). |
| Custom Shader bị tàng hình hoặc hồng/đen | Bundle không build đúng Unity `2020.3.45` hoặc chưa có fallback | Kiểm tra build target Unity `2020.3.45`, luôn cache `Shader.PropertyToID`, gán `Shaders[key] = ...` và fallback `"Basic"`. |
| Karma Gate không mở cho Watcher dù đủ cấp | `RegionGate.MeetRequirement` trả về `false` khi `maxRippleLevel >= 1f` | Kiểm tra lại thiết kế Ripple hoặc dùng manual `MonoMod.RuntimeDetour.Hook` trên getter `MeetRequirement` (HookGen bỏ qua property). |
| `UnityException: ... can only be called from the main thread` | Gọi API UnityEngine bên trong worker thread `WorldLoader` hoặc `RoomPreparer` | Chỉ chạy logic thuần C# trong worker thread; đẩy thao tác Unity sang `RoomCamera` / `Room.Loaded` trên Main Thread. |

---

## 5. Bản Đồ Liên Kết Nhanh / Quick Links

- **Master Orchestrator Skill:** [`.agents/skills/rainworld-mod-workflow/SKILL.md`](../.agents/skills/rainworld-mod-workflow/SKILL.md)
- **33-Tool MCP & CLI Reference:** [`tools/rained-mcp-cli-guide.md`](./tools/rained-mcp-cli-guide.md)
- **Standalone Arena Studio & Modular Apps:** [`apps/arena-studio/MANUAL.md`](../apps/arena-studio/MANUAL.md) & [`apps/README.md`](../apps/README.md)
- **Package & Engine Docs:** [`rained-mcp/README.md`](../rained-mcp/README.md) & [`rained-mcp/lua-bridge/README.md`](../rained-mcp/lua-bridge/README.md)
- **Knowledge Hub & Hook Grep Table:** [`INDEX.md`](./INDEX.md) & [`HOOK-INDEX.md`](./HOOK-INDEX.md)
- **Workspace Guardrails:** [`.agents/rules/rainworld-modding-guardrails.md`](../.agents/rules/rainworld-modding-guardrails.md)
