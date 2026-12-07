# 01 — Thiết Lập Môi Trường, Cấu Trúc Mod, BepInEx, Hooking (On/Manual/IL), Remix UI & Thay Đổi Watcher 1.10+

> **Phạm vi tài liệu**: Tổng hợp chuẩn xác từ [Rain World Modding Wiki](https://rainworldmodding.miraheze.org/wiki/Main_Page), các trang kỹ thuật `User:Alphappy/Live/*`, [Rain World Version History](https://rainworld.miraheze.org/wiki/Version_History/en) và mã nguồn thực tế của các template/framework cộng đồng (`alduris/TemplateMod`, `Rain-World-Modding/RegionKit`, `Rain-World-Modding/Pom`, `Dual-Iron/fisobs`). Mọi điểm khác biệt giữa **Downpour (v1.9.x)** và **The Watcher (v1.10+ / v1.11.x)** đều được đánh dấu rõ ràng.

---

## Mục Lục

1. [Cấu Trúc Thư Mục Mod & `modinfo.json`](#1-cấu-trúc-thư-mục-mod--modinfojson)
2. [Modification Files, Conflict Merging & Thư Mục Phiên Bản (`newest/`, `v1.x.x/`)](#2-modification-files-conflict-merging--thư-mục-phiên-bản-newest-v1xx)
3. [Load Order & Dependencies (Asset vs Code)](#3-load-order--dependencies-asset-vs-code)
4. [Thiết Lập Project C# (.csproj, BepInEx, Publicizer, HookGen)](#4-thiết-lập-project-c-csproj-bepinex-publicizer-hookgen)
5. [Vòng Đời Mod (`RainWorld.OnModsInit`) & Hệ Thống `ExtEnum`](#5-vòng-đời-mod-rainworldonmodsinit--hệ-thống-extenum)
6. [Hooking: `On.*`, Manual `Hook`, `NativeDetour` & `IL.*` (`ILCursor`)](#6-hooking-on-manual-hook-nativedetour--il-ilcursor)
7. [Remix Menu (`OptionInterface` & `Menu.Remix.MixedUI`)](#7-remix-menu-optioninterface--menuremixmixedui)
8. [Logging, Debugging & Xử Lý Lỗi Thường Gặp](#8-logging-debugging--xử-lý-lỗi-thường-gặp)
9. [Breaking Changes Từ Downpour 1.9 Sang Watcher 1.10+ / 1.11.x](#9-breaking-changes-từ-downpour-19-sang-watcher-110--111x)
10. [Nguồn Tham Khảo Chính Thống](#10-nguồn-tham-khảo-chính-thống)

---

## 1. Cấu Trúc Thư Mục Mod & `modinfo.json`

Từ bản **v1.9 (Remix / Downpour)** trở đi, Rain World tích hợp sẵn hệ thống quản lý mod **Remix** và bản **BepInEx** tùy chỉnh. Không còn cài thủ công Partiality hay BOI (BOI chỉ dành cho v1.5 và hoàn toàn không tương thích với v1.9+).

### 1.1. Vị trí thư mục mod
Mỗi mod là một thư mục con đặt tại:
```text
Rain World/
└── RainWorld_Data/
    └── StreamingAssets/
        ├── mods/
        │   └── your-mod-folder/
        │       ├── modinfo.json                # BẮT BUỘC: metadata cho Remix menu
        │       ├── thumbnail.png               # Tùy chọn: 16:9 (>= 640x360), < 1 MB
        │       ├── plugins/                    # BepInEx plugin DLLs (v1.9+ chung hoặc fallback)
        │       │   ├── YourMod.dll
        │       │   └── YourMod.pdb             # Portable PDB (tùy chọn, để log ra số dòng code)
        │       ├── patchers/                   # BepInEx preloader patcher DLLs (ít dùng)
        │       ├── newest/                     # (v1.9.14+ / v1.10+) Bản cho game mới nhất
        │       │   └── plugins/
        │       │       └── YourMod.dll
        │       ├── v1.9.15b/                   # (v1.9.14+) Bản ghim riêng cho v1.9.15b (legacy-remix)
        │       │   └── plugins/
        │       │       └── YourMod.dll
        │       ├── modify/                     # Modification files (patch một phần file gốc)
        │       │   └── world/
        │       │       └── gates/
        │       │           └── locks.txt
        │       ├── world/                      # Ghi đè hoặc thêm mới file region/world
        │       ├── slugbase/                   # (Nếu dùng SlugBase) JSON định nghĩa slugcat
        │       ├── text/                       # Hội thoại, dịch thuật, short_strings
        │       └── futile/resources/           # Ghi đè sprite/atlas/sound/music
        │           ├── illustrations/
        │           ├── loadedsoundeffects/
        │           └── music/
        └── mergedmods/                         # Tự động sinh ra khi Apply Mods trong Remix
```

> **Lưu ý về cấu trúc mirror của `StreamingAssets`**:
> - Mọi file đặt trực tiếp trong `your-mod-folder/...` phản chiếu cấu trúc của `RainWorld_Data/StreamingAssets/...` và sẽ **ghi đè toàn bộ (full overwrite)** file gốc cùng đường dẫn.
> - Một số tài nguyên nằm ngoài `StreamingAssets` vẫn có thể ghi đè qua `futile/resources/`:
>   - Sound effects (`Assets/LoadedSoundEffects`): `your-mod-folder/futile/resources/loadedsoundeffects/...`
>   - Music (`Assets/Music`): `your-mod-folder/futile/resources/music/...`
> - Trong C#, **luôn dùng `AssetManager`** thay vì hardcode đường dẫn:
>   - `AssetManager.ResolveFilePath("futile/resources/illustrations/maintitle.png")` — trả về file ưu tiên cao nhất theo thứ tự mod đang bật.
>   - `AssetManager.ResolveDirectory(path)` — trả về thư mục đã resolve.
>   - `AssetManager.ListDirectory(path)` — liệt kê tất cả file duy nhất (đã hợp nhất giữa vanilla + các mod đang bật).
>   - `AssetManager.ListDirectory(path, includeDirectories: true)` — liệt kê các thư mục con duy nhất.

### 1.2. Chuẩn `modinfo.json`

File `modinfo.json` đặt ở thư mục gốc của mod. Phải là JSON hợp lệ nghiêm ngặt (không có dấu phẩy thừa cuối mảng/object).

```json
{
    "id": "author.my_mod",
    "name": "My Awesome Mod",
    "version": "1.0.0",
    "hide_version": false,
    "target_game_version": "v1.11",
    "authors": "AuthorOne<LINE>AuthorTwo",
    "description": "Mô tả chức năng mod.<LINE>Dùng thẻ <LINE> để xuống dòng trong Remix menu.",
    "youtube_trailer_id": "u-cuf39rK8g",
    "requirements": ["regionkit", "slime-cubed.slugbase"],
    "requirements_names": ["RegionKit", "SlugBase"],
    "priorities": ["dressmyslugcat"],
    "tags": ["Game Mechanics", "Base", "Downpour", "Watcher"],
    "checksum_override_version": false
}
```

| Khóa | Bắt buộc | Giải thích |
|---|---|---|
| `id` | Có | Định danh duy nhất, viết thường, không dấu cách. **Không bao giờ đổi sau khi phát hành**. Nên đặt **trùng hệt** với `PLUGIN_GUID` trong `[BepInPlugin]` (trừ một số mod cũ như Fisobs dùng `modinfo.json` id là `fisobs` nhưng `BepInPlugin` GUID là `io.github.dual.fisobs`). |
| `name` | Có | Tên hiển thị trong menu Remix. |
| `version` | Có | Chuỗi phiên bản (khuyến nghị SemVer `x.y.z`). |
| `hide_version` | Không | `bool`, ẩn số phiên bản trên UI Remix. |
| `target_game_version` | Khuyến nghị | Phiên bản Rain World mục tiêu, **bắt buộc bắt đầu bằng chữ `"v"`** (đối chiếu với `RainWorld_Data/StreamingAssets/GameVersion.txt`, ví dụ `"v1.9.15"`, `"v1.10"`, `"v1.11"`). Có thể bỏ qua trong một số template hiện đại như `alduris/TemplateMod`, nhưng nếu điền sai định dạng hoặc lệch quá xa có thể gây cảnh báo phiên bản. |
| `authors` | Không | Tác giả. Dùng `<LINE>` để xuống dòng; nếu quá dài Remix sẽ tự cuộn credits. |
| `description` | Không | Mô tả trong Remix menu, hỗ trợ `<LINE>`. |
| `youtube_trailer_id` | Không | Chuỗi sau `?v=` của URL YouTube. |
| `requirements` | Không | Mảng `id` các mod **hard dependency** (bắt buộc phải bật; Remix tự đẩy chúng xuống thấp hơn mod này trong danh sách ưu tiên). |
| `requirements_names` | Không | Mảng song song với `requirements` để hiện tên thân thiện thay vì raw `id`. |
| `priorities` | Không | **(Từ v1.9.14+)** Mảng `id` các mod **soft dependency** — nếu người dùng có bật các mod đó, Remix tự đặt chúng thấp hơn mod này mà không ép buộc phải cài. |
| `tags` | Không | Tag Steam Workshop. Từ **v1.10 (Watcher)** có thêm các tag tương thích chính thức `"Base"`, `"Downpour"`, `"Watcher"`. |
| `checksum_override_version` | Không | Mặc định `false`. Khi `false`, game băm toàn bộ file trong thư mục mod (trừ `modinfo.json`) mỗi lần khởi động để phát hiện thay đổi và tự rebuild `mergedmods/`. Đặt `true` lúc dev giúp khởi động nhanh hơn (chỉ rebuild khi đổi `version`), **nhưng bắt buộc phải đặt lại `false` hoặc tăng `version` trước khi phát hành** — nếu không, các thay đổi cần cập nhật cache (`mergedmods`, đánh chỉ mục room mới, arena token, dynamic warp targets, `modify/`, `short_strings`) sẽ không áp dụng cho người chơi đang bật sẵn mod! |

---

## 2. Modification Files, Conflict Merging & Thư Mục Phiên Bản (`newest/`, `v1.x.x/`)

### 2.1. Modification Files (`modify/`)
Thay vì ghi đè toàn bộ file text gốc (gây xung đột với mọi mod khác cùng sửa file đó), đặt file patch trong `your-mod-folder/modify/<đường-dẫn-mirror>`. Ví dụ sửa `world/gates/locks.txt` bằng file `your-mod-folder/modify/world/gates/locks.txt`.

> **Điều kiện tiên quyết**: File nguồn phải tồn tại trước đó. Nếu file nguồn thuộc về một mod khác (ví dụ `moreslugcats`), mod chứa `modify/` **phải load sau** mod nguồn (đảm bảo bằng `requirements` hoặc `priorities`).
> Kết quả sau khi áp dụng toàn bộ `modify/` được cache vào `RainWorld_Data/StreamingAssets/mergedmods/` — bạn có thể mở trực tiếp các file trong `mergedmods/` để debug xem patch của mình đã merge đúng chưa.

#### Bảng cú pháp đầy đủ của Modification Files

| Thẻ lệnh | Hành vi |
|---|---|
| `[ADD]text` | Thêm dòng `text` vào cuối file. |
| `[ADD_XX]text` | Chèn `text` **trước** chỉ số dòng `XX` tính từ `0` (`0-based` trong `ModManager.ModMerger.PendingApply.ApplyModifications`: `[ADD_0]` chèn lên đầu file trước dòng chỉ số `0`; `[ADD_1]` chèn trước chỉ số `1`, tức sau dòng thứ 1 theo kiểu 1-based). |
| `[FIND]str` | Nhắm mục tiêu chuỗi con `str` cho lệnh thay thế/chèn kế tiếp. |
| `[FINDREGEX]pattern` | Nhắm mục tiêu theo biểu thức chính quy (regex). |
| `[FINDLINE]substr` | Nhắm toàn bộ dòng có chứa `substr`. |
| `[FINDLINEREGEX]pattern` | Nhắm toàn bộ dòng khớp regex `pattern`. |
| `[FINDLINESTART]prefix` | Nhắm toàn bộ dòng bắt đầu bằng `prefix`. |
| `[FINDLINEEND]suffix` | Nhắm toàn bộ dòng kết thúc bằng `suffix`. |
| `[TARGETLINE]N` | Nhắm trực tiếp dòng thứ `N` (không kết hợp được với các lệnh hậu tố `_XX`). |
| `[REPLACE]text` | Thay thế **mọi** lần khớp từ lệnh `FIND*` trước đó bằng `text` (dùng chuỗi rỗng để xóa). |
| `[REPLACE_XX]text` | Chỉ thay thế lần khớp thứ `XX` (nếu dùng `FINDLINE*` thì là dòng khớp thứ `XX`). |
| `[ADDBEFORE]text` / `[ADDBEFORE_XX]text` | Chèn `text` vào trước mọi lần khớp / lần khớp thứ `XX`. |
| `[ADDAFTER]text` / `[ADDAFTER_XX]text` | Chèn `text` vào sau mọi lần khớp / lần khớp thứ `XX`. |
| `[MERGE]` ... `[ENDMERGE]` | Khối merge thông minh phụ thuộc vào ngữ cảnh loại file (xem bảng dưới). |
| `[FILEDESTINATION]f1.txt, f2.txt` ... `[ENDFILEDESTINATION]` | Merge một khối vào nhiều file đích (file đích có thể chưa tồn tại). |

> **Cảnh báo dấu cách (Whitespace trap)**: Chuỗi khớp bắt đầu **ngay sau dấu `]`**, **KHÔNG tự động trim**!
> - ĐÚNG: `[FINDLINESTART]SU_A63 :`
> - SAI: `[FINDLINESTART] SU_A63 :` (sẽ tìm dòng bắt đầu bằng một dấu cách rồi mới đến `SU_A63 :`).
> - Dùng `\n` để biểu diễn ký tự xuống dòng trong tham số.

#### Hành vi thông minh của `[MERGE] ... [ENDMERGE]` theo từng loại file

| Loại file | Cách thức merge |
|---|---|
| `mpmusic.txt`, `regions.txt`, `egates.txt` | Nối thêm các dòng chưa tồn tại vào file. |
| `default alignments.txt`, `sounds.txt`, `locks.txt`, `properties.txt` | Merge theo cặp **key-value**: key mới thì nối thêm, key đã tồn tại thì ghi đè giá trị. |
| `map_XX.txt` | Key-value merge + hỗ trợ cú pháp `[REFERENCE]` / `[IMAGE]` để ghép ảnh vào file map PNG. |
| `*_settings.txt` (Room Settings) | Key-value merge, riêng `Effects`, `PlacedObjects`, `AmbientSounds`, `Triggers` được **merge cộng dồn (additive)**. |
| `world_XX.txt` | Merge nội dung file world theo phong cách CRS (hợp nhất từng block `ROOMS`, `CREATURES`, `CONDITIONAL LINKS`, `BAT MIGRATION BLOCKAGES`). |
| `short_strings` (file mã hóa) | Tự giải mã → merge key-value → tự mã hóa lại. |
| Mọi file khác | Thay thế toàn bộ nội dung bằng phần bên trong `[MERGE]...[ENDMERGE]`. |

### 2.2. Thứ tự giải quyết xung đột (Conflict Merging Order)
Khi Apply Mods trong Remix, game xóa sạch và tái tạo `StreamingAssets/mergedmods/` theo đúng 4 pha:
1. Khi khởi động game: load các DLL code mod.
2. Áp dụng toàn bộ **full-file overwrite** theo thứ tự ưu tiên mod.
3. Áp dụng toàn bộ khối **`[MERGE]...[ENDMERGE]`** từ modification files theo thứ tự ưu tiên.
4. Cuối cùng áp dụng toàn bộ các lệnh **non-merge** (`[FIND]`, `[REPLACE]`, `[ADD]`,...) theo thứ tự ưu tiên.

### 2.3. Thư mục phân chia phiên bản game (`v1.x.x/` và `newest/`) — **(v1.9.14+ & Watcher v1.10+)**

Được giới thiệu từ bản cập nhật kỹ thuật **v1.9.14** và sử dụng rộng rãi kể từ khi **Watcher v1.10+** phá vỡ tương thích nhị phân với **Downpour v1.9.15b** (`legacy-remix-1.9.15b`), hệ thống thư mục phiên bản cho phép **một mod duy nhất trên Steam Workshop chạy trên nhiều phiên bản Rain World cùng lúc**:

Thứ tự ưu tiên tìm file/DLL trong thư mục mod của `ModManager`:
1. **Thư mục khớp chính xác tên phiên bản** trong `GameVersion.txt` — ví dụ: `your-mod/v1.9.15b/plugins/Mod.dll`, `your-mod/v1.10.1/plugins/Mod.dll`, `your-mod/v1.10.4/plugins/Mod.dll`.
2. **Thư mục `newest/`** — ví dụ: `your-mod/newest/plugins/Mod.dll` (được `alduris/TemplateMod` và `Dual-Iron/fisobs` sử dụng làm đích output mặc định cho các bản v1.10+/v1.11+; lưu ý trong patch notes 1.9.14 dev từng gọi bằng từ "latest", nhưng tên thư mục thực tế trong engine là `newest`).
3. **Thư mục gốc của mod** — ví dụ: `your-mod/plugins/Mod.dll` (fallback cho bản cũ hoặc khi mod không tách phiên bản).

**Mẫu thực tế được cộng đồng dùng (như RegionKit / Fisobs / Pom)**:
- Nếu chỉ hỗ trợ **Watcher v1.10+/v1.11+**: đặt DLL ở `mod/newest/plugins/` (như `alduris/TemplateMod` và `Fisobs v5.1.0`) hoặc `mod/plugins/` (như `Pom v3.2`).
- Nếu hỗ trợ **cả v1.9.15b và v1.10+/v1.11+**: đặt bản build 1.9.15b trong `mod/v1.9.15b/plugins/`, bản build 1.10.4 (nếu cần tách với 1.11) trong `mod/v1.10.4/plugins/`, và bản mới nhất trong `mod/newest/plugins/` (hoặc `mod/plugins/`).

---

## 3. Load Order & Dependencies (Asset vs Code)

Rain World tồn tại **HAI thứ tự load độc lập nhau** — đây là nguồn gây crash rất phổ biến cho người mới:

| Khía cạnh | Asset Load Order (Remix Menu) | Code Load Order (BepInEx) |
|---|---|---|
| Điều khiển bởi | Danh sách trong Remix Menu (**từ dưới lên trên** — mod nằm càng cao trong danh sách càng có độ ưu tiên ghi đè/modify cao hơn). | **BepInEx** (KHÔNG bị ảnh hưởng bởi thứ tự kéo thả trong Remix Menu!). |
| Mặc định | Theo thứ tự người dùng bật. | Theo thứ tự bảng chữ cái của **BepInPlugin GUID** (KHÔNG phải `id` trong `modinfo.json`). |
| Khai báo dependency | `requirements` (hard) và `priorities` (soft) trong `modinfo.json`. | Attribute `[BepInDependency("guid", DependencyFlags)]` trên class kế thừa `BaseUnityPlugin`. |

> **Quy tắc bắt buộc**: Nếu code mod của bạn phụ thuộc vào code của một mod khác (ví dụ SlugBase, Fisobs, Pom, RegionKit), bạn **PHẢI khai báo dependency ở CẢ HAI NƠI**: `modinfo.json` (bằng `modinfo.json` ID) **VÀ** `[BepInDependency]` trong C# (bằng `BepInPlugin` GUID).
> - Ví dụ kinh điển: **Fisobs** có `modinfo.json` id là `"fisobs"`, nhưng `BepInPlugin` GUID là `"io.github.dual.fisobs"`.

---

## 4. Thiết Lập Project C# (.csproj, BepInEx, Publicizer, HookGen)

### 4.1. Yêu cầu môi trường
- **Target Framework BẮT BUỘC**: **`.NET Framework 4.8`** (`net48`).
  - **Cảnh báo nghiêm trọng**: Tuyệt đối không target `.NET 5/6/7/8/9`. Nếu biên dịch sai target, chỉ cần truy cập một biến `List<T>` của game sẽ văng `MissingFieldException` hoặc `FileNotFoundException: Could not load file or assembly 'System.Collections, Version=9.0.0.0'` trong game.
- **IDE**: Visual Studio 2022+ (chọn workload *.NET desktop development* + component *.NET Framework 4.8 targeting pack*), JetBrains Rider (đa nền tảng), hoặc VS Code + .NET SDK.
- **Decompiler (bắt buộc để đọc `Assembly-CSharp.dll`)**:
  - [dnSpyEx](https://github.com/dnSpyEx/dnSpy/releases/latest) (Windows, có Analyzer tìm nơi gọi hàm cực tiện; **cẩn thận trojan giả mạo**, chỉ tải từ GitHub chính thức; đôi khi decompile sai `switch` trên `string`).
  - [ILSpy / AvaloniaILSpy](https://github.com/icsharpcode/ILSpy) hoặc [ProjectRover](https://github.com/lextudio/ProjectRover) (đa nền tảng, backend decompile chính xác hơn).
  - Visual Studio 2022+ tích hợp sẵn `ICSharpCode.Decompiler` (bấm `F12`).
- **Tạo project đúng chuẩn SDK-style**: Dùng CLI `dotnet new classlib` rồi sửa `.csproj` (tránh tạo bằng wizard *"Class Library (.NET Framework)"* cũ kiểu MSBuild 2003 XML rối rắm, dù trên wiki cũ vẫn có hướng dẫn cho cả hai).

### 4.2. Các Assembly cần Reference & Vai trò của Publicizer / HookGen

Rain World (từ v1.9+, và bản 64-bit từ v1.10.1+) đi kèm sẵn BepInEx và **tự động sinh ra** hai assembly cực kỳ quan trọng:

| Đường dẫn (tính từ thư mục gốc `Rain World/`) | Vai trò |
|---|---|
| `BepInEx/utils/PUBLIC-Assembly-CSharp.dll` | Bản **Publicized** của `Assembly-CSharp.dll` (dùng **NStrip** với cờ `--remove-readonly` kể từ v1.9.14), biến mọi field/method `private`/`protected` thành `public` để compiler cho phép truy cập trực tiếp. **KHÔNG BAO GIỜ reference đồng thời `RainWorld_Data/Managed/Assembly-CSharp.dll` gốc**! |
| `BepInEx/plugins/HOOKS-Assembly-CSharp.dll` | Bản **HookGen** do MonoMod sinh tự động, cung cấp hai namespace `On.*` và `IL.*` tương ứng với mọi class/method trong game. |
| `BepInEx/core/BepInEx.dll` | API của BepInEx (`BaseUnityPlugin`, `BepInPlugin`, `ManualLogSource`,...). |
| `BepInEx/core/MonoMod.RuntimeDetour.dll` | Dùng cho Manual Hook (`Hook`, `ILHook`, `NativeDetour`). |
| `BepInEx/core/MonoMod.Utils.dll` | Tiện ích IL hooking, reflection helpers. |
| `BepInEx/core/Mono.Cecil.dll` | Cần thiết khi viết IL hook (`OpCodes` thuộc `Mono.Cecil.Cil`, `Instruction`,...). |
| `RainWorld_Data/Managed/UnityEngine.dll` & `UnityEngine.CoreModule.dll` | Các kiểu lõi Unity (`Vector2`, `Color`, `Texture2D`, `Shader`, `Debug`,...). |
| `RainWorld_Data/Managed/UnityEngine.InputLegacyModule.dll` | Xử lý phím/chuột (`Input.GetKeyDown`, `KeyCode`). |
| `RainWorld_Data/Managed/UnityEngine.AssetBundleModule.dll` | Chỉ cần khi load Unity AssetBundle (custom shaders, âm thanh, prefab). |

> **NStrip cho thư viện mod khác**: Nếu bạn muốn strip/publicize DLL của một mod phụ thuộc (để nhét vào thư mục `lib/` mà không redistribute mã nguồn đầy đủ), dùng công cụ [NStrip](https://github.com/bbepis/NStrip/releases). Không bao giờ commit các DLL bản quyền của game lên Git công khai — hãy đưa vào `.gitignore` và dùng biến môi trường `$(RainWorldDir)` như mẫu dưới đây.

### 4.3. Template `.csproj` hiện đại chuẩn Watcher 1.10+ / 1.11+ (theo `alduris/TemplateMod`)

Thiết lập biến môi trường hệ thống `RainWorldDir` trỏ tới thư mục cài game (không có dấu `/` ở cuối, ví dụ `D:/Game/Rain World`):

```xml
<Project Sdk="Microsoft.NET.Sdk">

  <PropertyGroup>
    <TargetFramework>net48</TargetFramework>
    <LangVersion>latest</LangVersion>
    <Nullable>enable</Nullable>
    <AppendTargetFrameworkToOutputPath>false</AppendTargetFrameworkToOutputPath>
    <!-- Đích Watcher 1.10+/1.11+: ../mod/newest/plugins (hoặc ../mod/plugins nếu không tách bản) -->
    <OutputPath>../mod/newest/plugins</OutputPath>
    <!-- Ẩn đường dẫn máy cá nhân (username) khỏi file .pdb khi phân phối -->
    <PathMap>$(MSBuildProjectDirectory)=/$(SolutionName)</PathMap>
  </PropertyGroup>

  <PropertyGroup Condition="'$(Configuration)|$(Platform)'=='Debug|AnyCPU'">
    <DebugType>portable</DebugType>
  </PropertyGroup>

  <PropertyGroup Condition="'$(Configuration)|$(Platform)'=='Release|AnyCPU'">
    <!-- Giữ portable nếu muốn stacktrace của user có số dòng code; đặt none để gọn -->
    <DebugType>portable</DebugType>
  </PropertyGroup>

  <ItemGroup>
    <!-- Thư viện mod phụ thuộc đã strip đặt trong ../lib/ -->
    <Reference Include="../lib/*.dll">
      <Private>false</Private>
    </Reference>
    <Reference Include="$(RainWorldDir)/BepInEx/core/*.dll">
      <Private>false</Private>
    </Reference>
    <Reference Include="$(RainWorldDir)/BepInEx/plugins/*.dll">
      <Private>false</Private>
    </Reference>
    <Reference Include="$(RainWorldDir)/BepInEx/utils/*.dll">
      <Private>false</Private>
    </Reference>
    <Reference Include="$(RainWorldDir)/RainWorld_Data/Managed/Unity*.dll">
      <Private>false</Private>
    </Reference>
  </ItemGroup>

  <!-- PolySharp giúp dùng các cú pháp C# mới (init, required, range...) trên net48 -->
  <ItemGroup>
    <PackageReference Include="PolySharp" Version="1.15.0">
      <PrivateAssets>all</PrivateAssets>
      <IncludeAssets>runtime; build; native; contentfiles; analyzers; buildtransitive</IncludeAssets>
    </PackageReference>
  </ItemGroup>

</Project>
```

### 4.4. Quyền truy cập thành viên `private`/`protected` lúc chạy (`SkipVerification`)

Reference `PUBLIC-Assembly-CSharp.dll` chỉ giúp **biên dịch** không báo lỗi. Khi chạy thực tế trong game với `Assembly-CSharp.dll` gốc (vốn vẫn giữ `private`/`protected`), Mono runtime sẽ văng `MethodAccessException` hoặc `FieldAccessException` nếu thiếu attribute sau (chỉ cần đặt **một lần** trong bất kỳ file `.cs` nào của project, thường ngay đầu `Plugin.cs`). *(Lưu ý trên Watcher `v1.11.8`, preloader `Dragons.PublicDragon.dll` đi kèm BepInEx đã tự động tiêm `IgnoresAccessChecksTo("Assembly-CSharp")` + `SkipVerification` vào DLL mod lúc load, nhưng giữ tường minh attribute `SecurityPermission` dưới đây vẫn là thực hành chuẩn để tương thích đa phiên bản/môi trường)*:

```csharp
using System.Security.Permissions;

#pragma warning disable CS0618 // SecurityAction.RequestMinimum bị đánh dấu obsolete nhưng Mono vẫn yêu cầu
[assembly: SecurityPermission(SecurityAction.RequestMinimum, SkipVerification = true)]
#pragma warning restore CS0618
```

---

## 5. Vòng Đời Mod (`RainWorld.OnModsInit`) & Hệ Thống `ExtEnum`

### 5.1. Các hàm vòng đời trên class `RainWorld`
Class `BaseUnityPlugin` là một Unity `MonoBehaviour`, nên `Awake()` / `OnEnable()` chạy rất sớm khi BepInEx khởi tạo (lúc này nhiều hệ thống của Rain World và `ModManager` chưa xong). Do đó, thực hành chuẩn là **chỉ hook `On.RainWorld.OnModsInit` trong `OnEnable()`**, còn việc đăng ký Remix OI, load asset/atlas, đăng ký hook gameplay nặng, hoặc kiểm tra mod khác thì thực hiện trong `OnModsInit` (có cờ bảo vệ `isInit` tránh chạy trùng!).

| Method của `RainWorld` | Thời điểm gọi | Lưu ý |
|---|---|---|
| `PreModsInit()` | Ngay trước `OnModsInit()`. | Dùng khi cần chuẩn bị dữ liệu trước các mod khác. |
| `OnModsInit()` | Khi game khởi động (nếu mod đang bật) **VÀ mỗi lần bấm Apply Mods** trong Remix menu. | **Có thể được gọi nhiều lần trong 1 phiên chơi!** Bắt buộc có guard `if (IsInit) return; IsInit = true;`. |
| `PostModsInit()` | Ngay sau `OnModsInit()`. | Dùng khi cần đọc dữ liệu/tài nguyên mà mod khác đăng ký trong `OnModsInit()`. |
| `OnModsEnabled(ModManager.Mod[] newlyEnabledMods)` | Khi Apply Mods và mod chuyển từ tắt → bật (KHÔNG gọi lúc khởi động game). | Nhận mảng các mod vừa bật. |
| `OnModsDisabled(ModManager.Mod[] newlyDisabledMods)` | Khi Apply Mods và mod chuyển từ bật → tắt. | Hủy đăng ký `ExtEnum` / giải phóng tài nguyên. |
| `PreModsDisabledEnabled()` / `PostModsDisabledEnabled()` | Trước / sau toàn bộ chuỗi enable-disable-init khi Apply Mods. | Không gọi lúc khởi động game. |

> **Cơ chế Guardian Wrapping (từ v1.9.14+)**: Rain World tích hợp sẵn cơ chế bắt lỗi từ mod *Guardian* trong quá trình init — nếu một mod văng exception trong khi khởi tạo, game cô lập lỗi, tự vô hiệu hóa riêng mod lỗi đó và khởi động lại thay vì làm sập dây chuyền các mod khác. Tuy vậy, vẫn nên tự bọc `try/catch` trong `OnModsInit` và ghi log bằng `Logger.LogError(ex)`.

### 5.2. Template `Plugin.cs` hoàn chỉnh (tương thích RainReloader & Watcher 1.10+)

```csharp
using System;
using System.Security.Permissions;
using BepInEx;
using BepInEx.Logging;

#pragma warning disable CS0618
[assembly: SecurityPermission(SecurityAction.RequestMinimum, SkipVerification = true)]
#pragma warning restore CS0618

namespace MyAuthor.MyMod;

[BepInPlugin(PLUGIN_GUID, PLUGIN_NAME, PLUGIN_VERSION)]
[BepInDependency("io.github.dual.fisobs", BepInDependency.DependencyFlags.SoftDependency)]
public sealed class Plugin : BaseUnityPlugin
{
    // Đặt public const để các mod khác phụ thuộc vào mod bạn có thể reference trực tiếp
    public const string PLUGIN_GUID = "myauthor.mymod";
    public const string PLUGIN_NAME = "My Mod";
    public const string PLUGIN_VERSION = "1.0.0";

    public new static ManualLogSource Logger { get; private set; } = null!;
    private static bool _isInit;

    public void OnEnable()
    {
        Logger = base.Logger;
        On.RainWorld.OnModsInit += RainWorld_OnModsInit;
        On.RainWorld.OnModsDisabled += RainWorld_OnModsDisabled;
    }

    public void OnDisable()
    {
        // Cần thiết cho công cụ hot-reload như RainReloader
        On.RainWorld.OnModsInit -= RainWorld_OnModsInit;
        On.RainWorld.OnModsDisabled -= RainWorld_OnModsDisabled;
        if (_isInit)
        {
            _isInit = false;
            RemoveHooks();
            MyModEnums.UnregisterValues();
        }
    }

    private void RainWorld_OnModsInit(On.RainWorld.orig_OnModsInit orig, RainWorld self)
    {
        orig(self);
        if (_isInit) return;

        try
        {
            _isInit = true;
            MyModEnums.RegisterValues();
            MachineConnector.SetRegisteredOI(PLUGIN_GUID, new MyOptions());
            ApplyHooks();
            Logger.LogInfo($"{PLUGIN_NAME} v{PLUGIN_VERSION} initialized.");
        }
        catch (Exception ex)
        {
            Logger.LogError($"Init failed: {ex}");
        }
    }

    private void RainWorld_OnModsDisabled(On.RainWorld.orig_OnModsDisabled orig, RainWorld self, ModManager.Mod[] newlyDisabledMods)
    {
        orig(self, newlyDisabledMods);
        foreach (var mod in newlyDisabledMods)
        {
            if (mod.id == PLUGIN_GUID)
            {
                MyModEnums.UnregisterValues();
                break;
            }
        }
    }

    private static void ApplyHooks()
    {
        // Đăng ký các On.* / IL.* hook tại đây
    }

    private static void RemoveHooks()
    {
        // Gỡ các On.* / IL.* hook tại đây
    }
}
```

### 5.3. Hệ thống `ExtEnum` (thay thế `EnumExtender` thời 1.5)

Hầu hết enum trong Rain World v1.9+ là `ExtEnum<T>` — cho phép thêm/xóa phần tử động lúc runtime mà không xung đột chỉ số giữa các mod.

```csharp
public static class MyModEnums
{
    public static CreatureTemplate.Type? CustomLizard;
    public static SoundID? CustomRoar;

    public static void RegisterValues()
    {
        // Kiểm tra trùng tên an toàn nếu cần phòng collision
        string name = "MyMod_CustomLizard";
        int suffix = 1;
        while (CreatureTemplate.Type.values.entries.Contains(name))
        {
            name = $"MyMod_CustomLizard_{++suffix}";
        }
        CustomLizard = new CreatureTemplate.Type(name, register: true);
        CustomRoar = new SoundID("MyMod_CustomRoar", register: true);
    }

    public static void UnregisterValues()
    {
        CustomLizard?.Unregister();
        CustomLizard = null;
        CustomRoar?.Unregister();
        CustomRoar = null;
    }
}
```

**Lưu ý quan trọng về `ExtEnum`**:
- Duyệt mọi tên: dùng `EnumType.values.Count` và `EnumType.values.entries[i]` (KHÔNG dùng `Enum.GetNames`).
- Parse từ chuỗi: dùng `new EnumType(stringValue)` (KHÔNG truyền `register: true`). Nếu `stringValue` chưa được đăng ký, nó **không văng exception** mà trả về instance có `Index == -1`.
- Tạo `ExtEnum` mới của riêng mod: kế thừa `ExtEnum<MyEnum>` với constructor `public MyEnum(string value, bool register = false) : base(value, register) {}`, và kích hoạt static constructor sớm (hoặc thêm vào `ExtEnumInitializer.InitTypes()`).
- Vì `ExtEnum` là `class` (reference type), giá trị có thể là `null` mà không cần dấu `?` như `enum` thường.

---

## 6. Hooking: `On.*`, Manual `Hook`, `NativeDetour` & `IL.*` (`ILCursor`)

### 6.1. `On.*` Hooks (Standard Hooking — Ưu tiên dùng đầu tiên)
Sử dụng các event sinh sẵn trong `HOOKS-Assembly-CSharp.dll`. Cho phép chạy code trước/sau hàm gốc, sửa tham số đầu vào, hoặc sửa giá trị trả về.

```csharp
// Trong ApplyHooks():
On.Player.Jump += Player_Jump;

private static void Player_Jump(On.Player.orig_Jump orig, Player self)
{
    // Code chạy TRƯỚC hàm gốc
    orig(self); // LUÔN GỌI orig(...) trừ khi có lý do đặc biệt muốn chặn hoàn toàn
    // Code chạy SAU hàm gốc
    if (self.slugcatStats.name == SlugcatStats.Name.White)
    {
        self.jumpBoost *= 1.15f;
    }
}
```

> **Hậu quả nếu quên gọi `orig(...)` hoặc văng exception trước `orig(...)`**: Hàm gốc của game **và toàn bộ hook của các mod khác gắn sau bạn** sẽ bị bỏ qua hoàn toàn, dẫn tới đóng băng thực thể, treo phòng, hoặc kẹt màn hình đen.

### 6.2. Manual Hooking (`MonoMod.RuntimeDetour.Hook` & `ILHook`)
`HOOKS-Assembly-CSharp.dll` **không** sinh event cho:
- **Property getter / setter** (ví dụ `OverseerGraphics.MainColor`, `OpScrollBox.MaxScroll`).
- **Method thuộc mod khác** hoặc thuộc các thư viện bên ngoài `Assembly-CSharp.dll`.
- **Lambda / local function** biên dịch ẩn.

Khi đó ta tạo `new Hook(...)` hoặc `new ILHook(...)` qua Reflection. Quy tắc chữ ký hàm hook thủ công (bắt buộc `static`):
- Void instance method `void Foo(T1 a)`: `static void Hook_Foo(Action<TDeclaring, T1> orig, TDeclaring self, T1 a)`
- Return instance method `TRet Foo(T1 a)`: `static TRet Hook_Foo(Func<TDeclaring, T1, TRet> orig, TDeclaring self, T1 a)`
- Property getter `TProp Prop { get; }`: `static TProp Hook_Get(Func<TDeclaring, TProp> orig, TDeclaring self)`
- Property setter `TProp Prop { set; }`: `static void Hook_Set(Action<TDeclaring, TProp> orig, TDeclaring self, TProp value)`
- Nếu target là `static` thì bỏ `TDeclaring` khỏi cả `orig` lẫn tham số `self`.

```csharp
using System;
using System.Reflection;
using MonoMod.RuntimeDetour;

// Hooking property getter:
private static Hook? _maxScrollHook;

_maxScrollHook = new Hook(
    typeof(Menu.Remix.MixedUI.OpScrollBox).GetProperty(nameof(Menu.Remix.MixedUI.OpScrollBox.MaxScroll))!.GetGetMethod(),
    typeof(MyHooks).GetMethod(nameof(OpScrollBox_MaxScroll_get), BindingFlags.Static | BindingFlags.NonPublic)!
);

private static float OpScrollBox_MaxScroll_get(Func<Menu.Remix.MixedUI.OpScrollBox, float> orig, Menu.Remix.MixedUI.OpScrollBox self)
{
    if (self.horizontal)
        return -UnityEngine.Mathf.Max(self.contentSize - self.size.x, 0f);
    return orig(self);
}
```

#### Mẫu cách ly JIT cho Soft Dependency (Rất quan trọng!)
Nếu mod bạn có `SoftDependency` tới mod `Alpha`, bạn **KHÔNG ĐƯỢC** viết `typeof(Alpha.Plugin)` trực tiếp bên trong `OnEnable()` hay `OnModsInit()` ngay cả khi bọc trong `if (ModManager.ActiveMods.Any(...))`! Vì **trình biên dịch JIT biên dịch cả method (và đọc chữ ký mọi method của class) trước khi chạy** — nếu `Alpha` không được bật, mod bạn sẽ chết âm thầm bằng `TypeLoadException` (BepInEx thậm chí không in lỗi này!).

**Cách làm đúng**: tách toàn bộ tham chiếu tới kiểu của `Alpha` sang một class riêng và không để kiểu của `Alpha` xuất hiện trong signature hàm hook (thay bằng `BaseUnityPlugin` hoặc `object` rồi cast bên trong thân hàm):

```csharp
// Trong Plugin.cs (không dùng bất kỳ type nào của Alpha):
if (ModManager.ActiveMods.Any(m => m.id == "alpha.mod"))
{
    AlphaCompat.ApplyHooks();
}

// Trong file riêng AlphaCompat.cs:
internal static class AlphaCompat
{
    internal static void ApplyHooks()
    {
        _ = new Hook(
            typeof(Alpha.Plugin).GetMethod(nameof(Alpha.Plugin.SomeMethod))!,
            typeof(AlphaCompat).GetMethod(nameof(Hook_SomeMethod), BindingFlags.Static | BindingFlags.NonPublic)!
        );
    }

    // Dùng BaseUnityPlugin / object thay vì Alpha.Plugin trong signature!
    private static void Hook_SomeMethod(Action<BaseUnityPlugin, Player> orig, BaseUnityPlugin self, Player p)
    {
        var typed = self as Alpha.Plugin;
        orig(self, p);
    }
}
```

### 6.3. `NativeDetour` (Cực kỳ hạn chế)
Chỉ dùng cho hàm native/extern không có thân CIL (như một số hàm `UnityEngine`). **Chỉ duy nhất 1 mod có thể `NativeDetour` một hàm** — mod thứ 2 sẽ xung đột hoặc hỏng. Luôn tránh nếu có phương án khác.

### 6.4. `IL.*` Hooking (`ILCursor`) & Kinh Thánh IL Hooking (IL Hooking Bible)

IL Hooking cho phép sửa trực tiếp các lệnh **CIL (Common Intermediate Language)** bên trong thân hàm gốc. Dùng khi logic cần can thiệp nằm giữa một hàm lớn mà `On.*` không thể tách ra mà không copy-paste lại toàn bộ hàm.

#### 4 Quy Tắc Vàng của IL Hooking Bible
1. **Nếu `On.*` làm được thì ĐỪNG dùng `IL.*`**: IL hook dễ gãy khi game cập nhật (như từ 1.9 → 1.10/1.11) hoặc khi mod khác cùng chỉnh khu vực đó.
2. **TUYỆT ĐỐI KHÔNG XÓA LỆNH (`c.Remove()` / `c.RemoveRange()`)**: Xóa lệnh sẽ làm gãy toàn bộ matcher của các mod khác hoặc làm sai mục tiêu nhảy (branch target). Muốn bỏ qua một đoạn code, hãy tạo `ILLabel` bằng `c.MarkLabel()` và nhảy qua bằng `OpCodes.Br` (*Labelled Dodge*) hoặc chặn điều kiện (*Branch Interception*).
3. **LUÔN bọc thân IL hook trong `try/catch` và dùng `nameof(...)`**: Nếu không bắt exception (ví dụ `KeyNotFoundException` do không tìm thấy lệnh), một IL hook lỗi có thể phá hỏng quá trình init; log ra `Logger.LogError(ex)` và không rethrow. Dùng `nameof(Class.Field)` / `typeof(Class).GetMethod(...)` thay vì hardcode string để compiler phát hiện khi tên hàm/field đổi.
4. **Cân bằng Evaluation Stack tuyệt đối**: Trước khi thoát IL hook, MonoMod kiểm tra tính hợp lệ của stack. Nếu thừa/thiếu giá trị trên stack (đặc biệt trước `ret`), nó sẽ ném `InvalidProgramException`.

#### Kiến thức cốt lõi khi dùng `ILCursor`
- **Vị trí con trỏ**: Luôn nằm **giữa** hai lệnh (`MoveType.Before` đặt trước lệnh khớp đầu tiên; `MoveType.After` đặt ngay sau lệnh khớp cuối cùng).
- **Tham số `ldarg`**: Với hàm instance (không `static`), `OpCodes.Ldarg_0` **luôn là `this`**, `Ldarg_1` là tham số đầu tiên. Với hàm `static`, `Ldarg_0` là tham số đầu tiên.
- **Matching an toàn**:
  - `c.GotoNext(...)` / `c.GotoPrev(...)`: khớp chuỗi lệnh liên tiếp; ném `KeyNotFoundException` nếu trượt.
  - `c.TryGotoNext(...)`: trả về `bool` thay vì ném exception.
  - `c.FindNext(out ILCursor[] cursors, pred1, pred2, ...)`: khớp các lệnh **không cần liền kề nhau**, tăng độ bền khi có mod khác chèn lệnh xen giữa.
- **Làm việc với Labels (`MoveBeforeLabels` vs `MoveAfterLabels`)**:
  - Mặc định khi `Goto*`, con trỏ đứng **trước** các label trỏ vào lệnh tiếp theo (`MoveBeforeLabels`) → code chèn vào nằm *bên trong* nhánh trước (sẽ bị bỏ qua nếu có lệnh `br` nhảy tới label đó).
  - Gọi `c.MoveAfterLabels()` để mọi lệnh `br` trỏ tới vị trí hiện tại đều nhảy vào **code mới bạn vừa emit** (cực kỳ quan trọng khi thực hiện Branch Interception).

#### Mẫu 1: Boolean Branch Interception (chỉnh điều kiện `if` an toàn)
Cho phép thêm điều kiện (ví dụ cho một slugcat tùy chỉnh dùng cơ chế của Gourmand) mà không xóa hay sửa lệnh gốc:

```csharp
using System;
using Mono.Cecil.Cil;
using MonoMod.Cil;

// Đăng ký: IL.Player.SlugSlamConditions += IL_Player_SlugSlamConditions;
private static void IL_Player_SlugSlamConditions(ILContext il)
{
    try
    {
        var c = new ILCursor(il);

        // Tìm phép so sánh ExtEnum != Gourmand ngay trước brfalse
        if (!c.TryGotoNext(
            MoveType.After,
            x => x.MatchLdsfld(typeof(MoreSlugcats.MoreSlugcatsEnums.SlugcatStatsName), nameof(MoreSlugcats.MoreSlugcatsEnums.SlugcatStatsName.Gourmand)),
            x => x.MatchCallOrCallvirt(typeof(ExtEnum<SlugcatStats.Name>).GetMethod("op_Inequality"))))
        {
            Plugin.Logger.LogError("IL_Player_SlugSlamConditions: match failed!");
            return;
        }

        // Rất quan trọng: đặt sau các label của mod khác nếu có
        c.MoveAfterLabels();

        // Hiện trên đỉnh stack đang có 1 bool (isNotGourmand). Đẩy thêm `this` lên stack:
        c.Emit(OpCodes.Ldarg_0);
        // Delegate lấy (bool, Player) từ stack và đẩy lại 1 bool mới lên stack:
        c.EmitDelegate((bool isNotGourmand, Player self) =>
            isNotGourmand && self.SlugCatClass != MySlugcatEnums.MyCat);
    }
    catch (Exception ex)
    {
        Plugin.Logger.LogError(ex);
    }
}
```

#### Mẫu 2: Comparative Branch Interception (chặn nhánh so sánh 2 giá trị như `ble`, `bge`, `blt`)
Ví dụ chặn `if (st > Random.Range(5, 12))` (IL: `ldarg.1`, `ldc.i4.5`, `ldc.i4.s 12`, `call Random.Range`, `ble.s`):

```csharp
private static void IL_Player_Stun(ILContext il)
{
    try
    {
        var c = new ILCursor(il);
        var types = new[] { typeof(int), typeof(int) };
        c.GotoNext(MoveType.After,
            x => x.MatchCallOrCallvirt(typeof(UnityEngine.Random).GetMethod(nameof(UnityEngine.Random.Range), types)));
        c.MoveAfterLabels();

        // Lưu vị trí sau toán hạng phải
        var c2 = new ILCursor(c);

        // Quay lại sau toán hạng trái (ldarg.1) và nhân đôi nó trên stack (dup)
        c.GotoPrev(MoveType.After, x => x.MatchLdarg(1));
        c.MoveAfterLabels();
        c.Emit(OpCodes.Dup);

        // Tại c2: trên stack có [st, st_dup, rand]. Đẩy `this` rồi thay thế `rand`:
        c2.Emit(OpCodes.Ldarg_0);
        c2.EmitDelegate((int stDup, int rand, Player self) =>
            self.SlugCatClass == MySlugcatEnums.MyCat ? stDup + 1 : rand);
        // Kết quả còn trên stack cho `ble.s`: [st, newRight] -> khi là MyCat thì st <= st+1 luôn nhảy bỏ qua!
    }
    catch (Exception ex)
    {
        Plugin.Logger.LogError(ex);
    }
}
```

#### Mẫu 3: Labelled Dodge (bỏ qua đoạn code mà không xóa lệnh)
```csharp
var c = new ILCursor(il);
// 1. Tới vị trí ĐÍCH sau đoạn cần bỏ qua và đặt nhãn
c.GotoNext(MoveType.Before, x => x.MatchCallOrCallvirt<Room>(nameof(Room.PlaySound)));
ILLabel skipTarget = c.MarkLabel();

// 2. Tạo cursor tại vị trí ĐẦU đoạn cần bỏ qua và nhảy tới skipTarget
var d = new ILCursor(il);
d.GotoNext(MoveType.Before, x => x.MatchLdsfld(typeof(ModManager), nameof(ModManager.MSC)));
d.Emit(OpCodes.Ldarg_0);
d.EmitDelegate((MyType self) => ShouldSkip(self));
d.Emit(OpCodes.Brtrue, skipTarget);
```

---

## 7. Remix Menu (`OptionInterface` & `Menu.Remix.MixedUI`)

Tất cả các phần tử UI của Remix nằm trong namespace `Menu.Remix.MixedUI`. Khung vẽ mỗi `OpTab` có kích thước **600 × 600 pixel** với gốc tọa độ `(0, 0)` ở **góc dưới-trái**.

### 7.1. Ba cách tạo Remix Menu

1. **Tự động sinh (Auto-generated)**: Không cần kế thừa `OptionInterface`. Lấy OI mặc định trong `OnModsInit` qua `MachineConnector.GetRegisteredOI(PLUGIN_GUID)` rồi gọi `OI.config.Bind(...)` với tham số `autoTab: "Main"`. Game tự chọn widget phù hợp (`OpCheckBox` cho `bool`, `OpSliderTick`/`OpSlider`/`OpUpDown` cho `int`/`float`, `OpTextBox`/`OpListBox`/`OpComboBox` cho `string`, `OpColorPicker` cho `Color`, `OpKeyBinder` cho `KeyCode`, `OpResourceList`/`OpResourceSelector` cho `Enum`/`ExtEnum`).
2. **Dùng `UIQueue`**: Kế thừa `OptionInterface`, khai báo `Tabs`, dùng `UIQueue.InitializeQueues(tab, 0f, ref offsetY, ...)` — tự sắp xếp theo chiều dọc và tự liên kết điều hướng bàn phím/tay cầm.
3. **Tạo trực tiếp (`OpTab.AddItems`)**: Toàn quyền kiểm soát tọa độ, kích thước, màu sắc (`colorEdge`, `colorFill`) và logic động qua `override void Update()`.

### 7.2. Template `OptionInterface` (Direct + ScrollBox + Dynamic Update)

```csharp
using Menu.Remix.MixedUI;
using UnityEngine;

namespace MyAuthor.MyMod;

public sealed class MyOptions : OptionInterface
{
    // Lưu Configurable dưới dạng static để mọi nơi trong mod đọc qua .Value
    public static Configurable<bool> EnableFeature = null!;
    public static Configurable<float> JumpMultiplier = null!;
    public static Configurable<KeyCode> AbilityKey = null!;
    public static Configurable<Color> GlowColor = null!;

    public MyOptions()
    {
        EnableFeature = config.Bind("enable_feature", true,
            new ConfigurableInfo("Bật/tắt tính năng chính."));
        JumpMultiplier = config.Bind("jump_mult", 1.25f,
            new ConfigurableInfo("Hệ số lực nhảy.", new ConfigAcceptableRange<float>(0.5f, 3.0f)));
        AbilityKey = config.Bind("ability_key", KeyCode.C,
            new ConfigurableInfo("Phím kích hoạt kỹ năng."));
        GlowColor = config.Bind("glow_color", Color.cyan,
            new ConfigurableInfo("Màu phát sáng."));
    }

    public override void Initialize()
    {
        base.Initialize();

        var mainTab = new OpTab(this, "General");
        Tabs = new[] { mainTab };

        var chk = new OpCheckBox(EnableFeature, 20f, 520f);
        var slider = new OpFloatSlider(JumpMultiplier, new Vector2(20f, 470f), 200, decimalNum: 2)
        {
            // Bug nổi tiếng của OpFloatSlider: phải gán lại _dNum sau constructor nếu giá trị khác mặc định
            _dNum = 2
        };
        var keyBinder = new OpKeyBinder(AbilityKey, new Vector2(20f, 410f), new Vector2(140f, 30f));
        var colorPicker = new OpColorPicker(GlowColor, new Vector2(20f, 230f));

        mainTab.AddItems(
            new OpLabel(new Vector2(0f, 560f), new Vector2(600f, 30f), "MY MOD OPTIONS", FLabelAlignment.Center, bigText: true),
            chk,
            new OpLabel(55f, 522f, "Enable Feature"),
            slider,
            new OpLabel(235f, 475f, "Jump Multiplier"),
            keyBinder,
            new OpLabel(175f, 415f, "Ability Key"),
            colorPicker,
            new OpLabel(185f, 350f, "Glow Color")
        );

        // Hỗ trợ điều hướng bằng bàn phím & tay cầm (bắt buộc khi đặt thủ công!)
        UIfocusable.MutualVerticalFocusableBind(slider, chk);
        UIfocusable.MutualVerticalFocusableBind(keyBinder, slider);
        UIfocusable.MutualVerticalFocusableBind(colorPicker, keyBinder);
    }

    public override void Update()
    {
        base.Update();
        // Cập nhật trạng thái động (vd: grey-out slider khi checkbox tắt)
    }
}
```

### 7.3. Tóm tắt các `UIelement` & Lưu ý kỹ thuật quan trọng

| Nhóm | Các class chính | Ghi chú / Cạm bẫy cần tránh |
|---|---|---|
| **Config (`UIconfig`)** | `OpCheckBox` (24×24), `OpSlider` (`int`), `OpSliderTick` (`int`), `OpFloatSlider` (`float`), `OpDragger` (24×24 `int`), `OpUpdown` (`int`/`float`), `OpTextBox`, `OpComboBox`, `OpListBox`, `OpResourceSelector`, `OpResourceList`, `OpRadioButtonGroup` + `OpRadioButton`, `OpColorPicker` (150×150), `OpKeyBinder` | • `OpFloatSlider`: tham số số chữ số thập phân ở constructor bị lỗi, cần gán trường `_dNum` sau khi khởi tạo.<br>• `OpTextBox`: muốn nhập số âm hoặc dấu cách, bắt buộc đặt `allowSpaces = true`.<br>• `OpComboBox`: khi mở dropdown có thể bị phần tử khác che, cần gọi `MoveToFront()` trong event mở list.<br>• `OpRadioButtonGroup`: thêm group vào tab **trước** rồi mới gọi `SetButtons(...)` để nút con tự được thêm vào tab. |
| **Buttons** | `OpSimpleButton`, `OpSimpleImageButton`, `OpHoldButton` (tròn hoặc chữ nhật) | Dùng event `OnClick` / `OnPressDone` thay vì `Configurable<T>`. |
| **Decoration** | `OpLabel`, `OpLabelLong`, `OpRect`, `OpImage` (`Texture2D` hoặc sprite name), `OpContainer` (bọc `FContainer` của Futile), `OpScrollBox` | **`OpScrollBox` KHÔNG thể lồng nhau (cannot be nested)** và phải được thêm vào `OpTab` trước khi gọi `AddItems` lên nó. |
| **Cosmetic Config** | `config.Bind("_temp", ...)` hoặc constructor không key của `Configurable<T>` | Key rỗng, `null`, hoặc bắt đầu bằng `_` sẽ **không lưu xuống đĩa** (dùng cho UI động). |
| **Dùng ngoài Remix** | `MenuTabWrapper` + `UIelementWrapper` | Gắn `MenuTabWrapper` vào `menu.pages[0].subObjects`, bọc element vào `UIelementWrapper`, tự nối mảng `nextSelectable[0..3]` (Left/Up/Right/Down) và tự gọi `configurable.Save()` nếu muốn lưu. |

---

## 8. Logging, Debugging & Xử Lý Lỗi Thường Gặp

### 8.1. Hệ thống Log

| Nguồn log | File đầu ra | Ghi chú |
|---|---|---|
| **BepInEx `ManualLogSource`** (`Logger.LogInfo` / `LogDebug` / `LogWarning` / `LogError`) | `Rain World/BepInEx/LogOutput.log` | **Khuyên dùng**. In kèm tên plugin và **offset CIL dạng `[0x0014A]`** khi truyền đối tượng `Exception` vào `Logger.LogError(ex)`, giúp đối chiếu thẳng lệnh CIL gây lỗi trong dnSpy/ILSpy! |
| **Unity `Debug.Log` / `Debug.LogError`** | `Rain World/consoleLog.txt` | Ghi log chung của game và Unity. |
| **`RainWorld_Data/StreamingAssets/exceptionLog.txt`** | `Rain World/exceptionLog.txt` | Chứa các unhandled exception của game. |
| **`RWCustom.Custom.Log(...)`** | *(Không còn ghi ra file)* | Bị vô hiệu hóa từ các bản vá cuối v1.9; chỉ hiện lại nếu cài mod phụ trợ *Custom.Log() Output*. Không dùng cho mod mới. |

### 8.2. Mẹo Debug thực tế (vì không attach debugger được vào Mono của Rain World)
- **Bật cửa sổ Console riêng**: Mở `BepInEx/config/BepInEx.cfg`, đặt `[Logging.Console] Enabled = true`.
- **Lấy số dòng code trong Stacktrace**: Biên dịch với `<DebugType>portable</DebugType>` và đặt file `.pdb` cạnh `.dll` trong thư mục `plugins/`. Dùng `<PathMap>$(MSBuildProjectDirectory)=/$(SolutionName)</PathMap>` để không lộ username Windows khi chia sẻ `.pdb`.
- **Hot-Reload code DLL**: Mặc định Remix yêu cầu khởi động lại game khi bật/tắt mod chứa DLL. Có thể dùng [RainReloader](https://github.com/Twofour2/RainReloader) khi dev (nhớ implement `OnDisable()` đầy đủ để gỡ hook!).
- **Bộ công cụ Debug từ cộng đồng**:
  - [RW-ToolBox](https://github.com/casheww/RW-ToolBox/releases/latest): xem trực quan sprite, `BodyChunk`, ô tile của room.
  - **Rain World Try Catch** (Workshop `2922082966`), **Mouse Drag** (`3008864244`), **Testing Arenas** (`2929613038`), **Better Workshop Uploader** (`3534717834`).

### 8.3. Bảng chẩn đoán các Exception kinh điển

| Exception | Nguyên nhân gốc | Cách sửa |
|---|---|---|
| `NullReferenceException` (NRE) | Phổ biến nhất: truy cập `self.room.game` trong hook `Player`/`Creature` khi sinh vật đang chui trong đường ống shortcut (`self.room == null`!). | Luôn null-check (`if (self.room is null) return;` hoặc `self.room?.game`). |
| `MethodAccessException` / `FieldAccessException` | Truy cập member `private`/`protected` lúc runtime dù build thành công. | Thêm `[assembly: SecurityPermission(SecurityAction.RequestMinimum, SkipVerification = true)]` và đảm bảo chỉ reference `PUBLIC-Assembly-CSharp.dll`. |
| `BadImageFormatException` | Reference sai phiên bản DLL (hoặc lệch 32-bit vs 64-bit khi chuyển từ 1.9 sang 1.10.1+), hoặc sai TargetFramework. Nếu thấy `Expected reference type, but got type kind 17` → DLL dependency đang tham chiếu bị lệch version. | Rebuild với `net48` và lấy lại toàn bộ DLL reference từ thư mục cài đặt game hiện tại. |
| `FileNotFoundException` (`System.Collections, Version=9.0.0.0`) | Project biên dịch bằng `.NET 5+` thay vì `.NET Framework 4.8`. | Đổi `<TargetFramework>net48</TargetFramework>`, xóa `obj/` & `bin/`, rebuild. |
| `InvalidProgramException` | Lỗi mất cân bằng evaluation stack trong IL hook (nếu xảy ra lúc subscribe) hoặc DLL reference quá cũ (nếu xảy ra lúc chạy thường). | Kiểm tra số giá trị push/pop trên stack quanh vị trí IL hook, đặc biệt trước lệnh `ret`. |
| `KeyNotFoundException` | `ILCursor.GotoNext` không tìm thấy chuỗi lệnh mục tiêu (thường do game cập nhật 1.10+/1.11+ đổi IL hoặc mod khác đã sửa), hoặc tra khóa không có trong `Dictionary`/`CWT`. | Dùng `TryGotoNext` + log chi tiết, hoặc chuyển sang `FindNext` / `On.*` hook; dùng `TryGetValue` cho Dictionary/CWT. |
| `ArgumentException: opcode` | Truyền sai kiểu operand cho `c.Emit(OpCodes.*, operand)` (vd `OpCodes.Mul` không nhận operand; `OpCodes.Ldloc_S` nhận `byte`, không phải `int`). | Kiểm tra đúng kiểu operand theo đặc tả CIL hoặc dùng `OpCodes.Ldloc` / `VariableDefinition`. |

---

## 9. Breaking Changes Từ Downpour 1.9 Sang Watcher 1.10+ / 1.11.x

Bản cập nhật **v1.10 (The Watcher, 28/03/2025)** cùng chuỗi bản vá **v1.10.1 – v1.11.8** đã thay đổi sâu kiến trúc lõi của Rain World. Mọi code mod viết cho **Downpour 1.9.15b** cần rà soát toàn bộ danh sách sau khi port lên **1.10+ / 1.11.x**:

| Hạng mục | Downpour v1.9.x (Legacy `1.9.15b`) | Watcher v1.10+ / v1.11.x | Hành động cho Modder |
|---|---|---|---|
| **Kiến trúc BepInEx** | BepInEx 32-bit (hoặc cấu hình cũ). | **BepInEx 64-bit chính thức từ v1.10.1** (29/03/2025). | **Bắt buộc cập nhật reference DLL** từ bộ cài v1.10+/v1.11+ và biên dịch lại (`AnyCPU`, `net48`). Khuyến nghị xóa sạch thư mục `BepInEx/` cũ và verify game files nếu gặp crash không log. |
| **Cấu trúc thư mục đa phiên bản** | Dùng `plugins/` ở thư mục gốc (từ 1.9.14 có hỗ trợ `v<ver>/` và `newest/`). | Chuẩn mới phổ biến: đặt DLL 1.10+/1.11+ trong `newest/plugins/` (hoặc `plugins/`), ghim bản cũ trong `v1.9.15b/plugins/` (và `v1.10.4/plugins/` nếu tách 1.10 vs 1.11). | Dùng `<OutputPath>../mod/newest/plugins</OutputPath>` nếu chỉ hỗ trợ bản mới nhất, hoặc tạo các thư mục `v1.9.15b/`, `v1.10.4/` song song cho Steam Workshop. |
| **Steam Workshop Tags** | Chưa phân tách DLC rõ ràng. | Thêm tag tương thích chuẩn: `"Base"`, `"Downpour"`, `"Watcher"`. | Cập nhật mảng `"tags"` trong `modinfo.json`. |
| **DLC Check (`ModManager`)** | Chủ yếu kiểm tra `ModManager.MSC` (Downpour), `ModManager.MMF` (Remix), `ModManager.CoopAvailable`, `ModManager.Expedition`. | Thêm **`ModManager.Watcher`** và namespace **`Watcher`** (`Watcher.WarpPoint`, `Watcher.WatcherRoomSpecificScript`, `Watcher.WarpMap`, các sinh vật mới như `Watcher.Barnacle`, `Watcher.BigMoth`, `Watcher.Angler`, `Watcher.Loach`,...). Nhiều check trong game đổi từ `ModManager.MSC` sang `ModManager.MSC \|\| ModManager.Watcher`. | Kiểm tra lại các hook liên quan tới Arena, Safari (Watcher có Safari từ v1.11.7), Pearl collection, Jolly Co-op (Watcher từng bị chặn ở Jolly/Safari ở 1.10.1, sau đó mở Arena ở 1.11.1 và Safari ở 1.11.7). |
| **Timeline vs Slugcat (`SlugcatStats.Timeline`)** | Hầu hết thế giới, `world_XX.txt`, `ConditionalLinks` gán trực tiếp theo `SlugcatStats.Name`. | **Thay đổi lớn**: tách khái niệm **nhân vật (`SlugcatStats.Name`)** với **mốc thời gian thế giới (`SlugcatStats.Timeline`)**! Nhờ đó nhiều slugcat có thể chia sẻ cùng một trạng thái thế giới hoặc di chuyển qua các mốc thời gian/warp khác nhau. | Rà soát mọi hook vào `WorldLoader`, `OverWorld`, `Region`, `SaveState`, `RoomSettings` có tham số `SlugcatStats.Name` cũ — nhiều chữ ký hàm đã đổi sang hoặc bổ sung `SlugcatStats.Timeline`! |
| **Preprocessor Conditions trong `world_XX.txt` & `properties.txt`** | Chỉ hỗ trợ lọc tên slugcat dạng `(White,Yellow)` ở một số mục nhất định (`CREATURES`). | **Từ v1.10.3+**: áp dụng preprocessor trên **mọi dòng** của `world_XX.txt` và `properties.txt` theo cú pháp `(Timeline){CustomCondition}` (thứ tự bắt buộc: ngoặc tròn trước, ngoặc nhọn sau, không có khoảng trắng trước ngoặc). Hỗ trợ đăng ký điều kiện tùy chỉnh vào `WorldLoader.Preprocessing.preprocessorConditions` (`Func<string, RainWorldGame, bool?>`). | Tận dụng `WorldLoader.Preprocessing.preprocessorConditions` thay vì IL-hook `WorldLoader` để bật/tắt room link, creature spawn hoặc property theo điều kiện động lúc load region! |
| **`SaveState` & `RegionState` & Warp** | Lưu tiến trình tuyến tính theo gate/shelter. | Bổ sung dữ liệu Warp Point (UUID pair, source timeline, dynamic warp targets), Sentient Rot infection/cure states, Prince/Spinning Top/Weaver endings. | Kiểm tra tương thích khi hook `SaveState`, `DeathPersistentSaveData`, `MiscWorldSaveData`, `OverWorld.InitiateSpecialWarp_WarpPoint`, `WorldLoader.GeneratePopulation`. |
| **Nhánh quay lui (Rollback)** | — | Người chơi vẫn có thể giữ mod 1.9 bằng nhánh Steam Beta `legacy-remix-1.9.15b`. | Lưu ý không đổi save file qua lại giữa 1.9 và 1.10+ mà không backup `AppData/LocalLow/Videocult/Rain World/sav*`. |

---

## 10. Nguồn Tham Khảo Chính Thống

- **Rain World Modding Wiki (Miraheze)**:
  - [ModInfo.json](https://rainworldmodding.miraheze.org/wiki/ModInfo.json)
  - [Mod Directories](https://rainworldmodding.miraheze.org/wiki/Mod_Directories) & [Downpour Reference/BepInEx Files](https://rainworldmodding.miraheze.org/wiki/Downpour_Reference/BepInEx_Files)
  - [Modification Files](https://rainworldmodding.miraheze.org/wiki/Modification_Files) & [Conflict Merging](https://rainworldmodding.miraheze.org/wiki/Conflict_Merging)
  - [Load Order](https://rainworldmodding.miraheze.org/wiki/Load_Order)
  - [Code Environments](https://rainworldmodding.miraheze.org/wiki/Code_Environments) & [Getting Started Coding](https://rainworldmodding.miraheze.org/wiki/Getting_Started_Coding)
  - [Hooking](https://rainworldmodding.miraheze.org/wiki/Hooking), [IL Hooking Bible](https://rainworldmodding.miraheze.org/wiki/IL_Hooking_Bible), [User:Alphappy/Live/Manual hooking](https://rainworldmodding.miraheze.org/wiki/User:Alphappy/Live/Manual_hooking), [User:Alphappy/Live/IL hooking](https://rainworldmodding.miraheze.org/wiki/User:Alphappy/Live/IL_hooking), [User:Alphappy/Live/Troubleshooting](https://rainworldmodding.miraheze.org/wiki/User:Alphappy/Live/Troubleshooting)
  - [ExtEnum](https://rainworldmodding.miraheze.org/wiki/ExtEnum)
  - [Creating a Remix Menu](https://rainworldmodding.miraheze.org/wiki/Creating_a_Remix_Menu) & [List of Remix elements](https://rainworldmodding.miraheze.org/wiki/List_of_Remix_elements)
  - [Logging](https://rainworldmodding.miraheze.org/wiki/Logging) & [Preprocessor Conditions](https://rainworldmodding.miraheze.org/wiki/Preprocessor_Conditions)
- **Lịch sử phiên bản & Mã nguồn cộng đồng**:
  - [Rain World Wiki — Version History (1.9.14 – 1.11.8)](https://rainworld.miraheze.org/wiki/Version_History/en)
  - [alduris/TemplateMod](https://github.com/alduris/TemplateMod) (mẫu `.csproj` + `newest/plugins` chuẩn v1.11.x)
  - [Rain-World-Modding/RegionKit](https://github.com/Rain-World-Modding/RegionKit), [Rain-World-Modding/Pom](https://github.com/Rain-World-Modding/Pom), [Dual-Iron/fisobs](https://github.com/Dual-Iron/fisobs)
