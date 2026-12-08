# Rain World Creature Studio (`apps/creature-studio/`)

Standalone web studio built **exclusively for Rain World Creature & Carryable Item Mods** targeting **Rain World `v1.11.8` (Watcher DLC `v1.5`)** and **Fisobs `v5.1.1`**.

> **Đọc sổ tay hướng dẫn chi tiết (Tiếng Việt):** 👉 **[`MANUAL.md`](./MANUAL.md)**

---

## Architecture Overview

Rain World Creature Studio pairs a dark-theme React visual editor with a local-only Express backend that handles project persistence, PNG sprite validation, 3-tier C# code generation (`net48`), `dotnet build` execution, safe mod deployment, and Rain World log inspection:

- **3 Mod Architectures (Tiers):**
  1. **Tier 1 (`cwt-variant`)** — Zero-dependency `ConditionalWeakTable<AbstractCreature, VariantData>` creature variant with natural spawn rolls, `{Tag:1}` spawner tags, manual `MonoMod.RuntimeDetour.Hook` option, and single-PNG Futile sprite overlays (starter: **`Gilded Stalker`**).
  2. **Tier 2 (`fisobs-creature`)** — Full standalone Fisobs `Critob` with `CreatureTemplate.Type` (`ExtEnum`), `CreatureFormula`, `TileResist`/`ConnectionResist` grid, `Relationships` radial matrix, 7 AI trackers + `StandardPather`/`CicadaPather`, `GraphicsModule`, Watcher Ripple compatibility, guarded `TryGotoNext` IL pathing option, `SandboxUnlockID`, and **out-of-the-box vanilla Rain World physics & combat fidelity** (native `TailSegment[]` in `bodyParts`, `LimbGripRatio`/`ClimbingGripRatio`/`PlantedGripPull` + `DetachAllLimbs`, `Collide`/`Grab`/`CarryObject` bite-thrash + `LoseAllGrasps` spear rescue + `IsCarryingPrey` den-haul AI, `_turnVisual` `1.0f` PPU lock + `MoveBehindOtherNode`/`MoveInFrontOfOtherNode` limb Z-swapping, `abstractCreature.personality`, armored front spear deflection when `damageResist >= 2.5`, and `Spark` micro-FX; starter: **`Aether Moth`**).
  3. **Tier 3 (`fisobs-item`)** — Custom carryable Fisobs `Fisob` (`PhysicalObject`/`Weapon`) with `EntitySaveData` persistence, Watcher `rippleLayer` save safety, throwing/edible/explosive/glowing physics, Scavenger `ItemProperties` scores, and `SandboxUnlockID` (starter: **`Volt Relic`**).
- **Creature Sound & Bio-Acoustic SFX Studio (`Sound & SFX` Tab):**
  - **7 Event Slots** (`idleVoice`, `hiss`, `lunge`, `bite`, `step`, `hurt`, `death`) with 3 modes per slot: **`Vanilla SoundID`** (**44 binary-verified `v1.11.8` `SoundID`s** across 6 categories), **`Custom Audio`**, or **`Mute`**, plus Volume / Pitch / Pitch Variance / Doppler sliders and live `mod/modify/soundeffects/sounds.txt` preview.
  - **Built-in Pure-Node Bio-Acoustic WAV Synthesizer:** Synthesizes organic A/B `44100 Hz` Mono 16-bit PCM WAVs (`-1.5 dBFS`, click-free fades) across **6 presets** (`Skullcrawler`, `Reptilian`, `Insectoid`, `Avian`, `Ethereal`, `Heavy Armored`) + `.wav`/`.ogg` upload (`RIFF....WAVE`/`OggS` magic validation) + live HTML5 **`▶ Play A/B`** preview.
  - **Rain World `v1.11.8` SFX Pipeline:** Automatically exports `mod/soundeffects/*.wav|.ogg` + extensionless `[ADD]<SoundID>/dopplerFac=...` lines in `mod/modify/soundeffects/sounds.txt`, registers custom `SoundID`s early in `Plugin.Awake()`, guards playback via `SoundLoader.workingTriggers`, and unregisters cleanly in `OnModsDisabled`.
- **Custom C# Source Lock & 1-Click Build & Update Mod:**
  - **`Custom C# Source Lock` (`customSourceLock`)** toggle in `TopBar`, `C# Code Preview` (live bespoke workspace tree + `Sync Sprites Only (Locked)`), and `Build, Deploy & UAT` protects hand-written `workspace-mods/<modId>/src/*.cs`, `*.csproj`, `modinfo.json`, and custom `mod/atlases/*.png` from ever being overwritten by auto-codegen (`sourceMode: 'custom-locked'`, `skippedOverwrite: true`).
  - **`1-Click Build & Update Mod`** (`TopBar` `Update Mod` button & `Build, Deploy & UAT` panel) saves, compiles Release DLL (honoring `Custom C# Source Lock`), and safely deploys into `Rain World/RainWorld_Data/StreamingAssets/mods/<modId>/` with automatic HTTP `409` detection if Rain World is currently open locking the DLL.
- **Rain World PPU Consistency (`20 px/tile` / `1.0` PPU) System:**
  - Automated sprite audit & 1-click normalizer (`GET /api/projects/:id/ppu-audit`, `POST /api/projects/:id/sprites/normalize-ppu`, `SpriteIconEditor` PPU Health card, `Build, Deploy & UAT` PPU check row, `In-Game Render` PPU Health pill) checking `effectivePpu` & `detectedArtPixelSize` (`1.0`).
  - **`PPU Lock (Strict 1:1)`** (`ppuLock: true` by default) enforces native `1.0` `FSprite` scale in both `In-Game Render` and C# codegen (emitting `PPU_SCALE_DRIFT` warnings on fractional drift), supports pre-baked native plates (`carapacePlateFiles: ["*Plate1..4.png"]`), adds a **`Pink Lizard Scale (1:1)`** (`128px`) vanilla benchmark and **`1px RW Texel Grid`** (`20px = 1 tile` ruler), and harmonizes bone/armor highlights with `RoomPalette.fogColor` + `palette.blackColor`.
- **Custom Skeleton Rigs, Unified 1:1 `rigScale` & Modular Sprites:**
  - **6 Skeleton Rig & Movement Archetypes** (`AI & Behavior` tab -> `Skeleton Rig & Movement Archetype` + `Apply Skeleton Body Layout`): `skullcrawler` (Kong-inspired 2-forelimb hauling serpent, zero hind legs), `quadruped`, `hexapod`, `serpent`, `biped`, and `flier`.
  - **Unified `In-Game Scale (rigScale)` (`0.5×–3.0×`)** + locomotion tuning sliders (`Stride / Arm Reach`, `Serpentine Undulation`, `Lunge / Vault Power`, `Wall / Pole Climb Grip`, `Wide-Jaw Snap on Hunt`), synced 1:1 between **`In-Game Render`** (`1× Native` = exact `1366×768` Rain World gameplay pixel size vs Survivor Slugcat & Pink Lizard) and generated Rain World C# (`BodyChunks` radii/offsets/connections/masses, appendages & sprites).
  - **Modular Multi-Part Sprites (`anatomy.modularSprites`):** Supports transparent `1.0` PPU multi-part PNG assemblies (`headClosedFile`, `headOpenFile`, `carapacePlateFiles`, `carapacePlateFile`, `clawFootFile`, `tailTipFile`, `plateCount`) extracted & verified with `pixelcore` for both `In-Game Render` and bespoke C# `GraphicsModule` rigs.
- **In-Game Render Preview (`In-Game Render` Tab):** Pixel-native `1400×800` (`1 RW Tile = 20px`, `imageSmoothingEnabled = false`) renderer using the authentic Rain World `LevelColor` `32×16` Palette LUT shader over **12 curated real Drizzle rooms** + `Procedural Test Chamber` and all **38 real `palette*.png`** files (`Room Default` button, `0%–100%` `Room Darkness` day/night ramp, `LightSource Glow`, `Depth Fog`, `Water Line`, `Watcher Ripple Aura`), hard-edge `740×500` pixel actor buffer with Catmull-Rom `TriangleMesh` skin + real-time Verlet/IK appendages, `bodyAtlas`/`modularSprites`/`sandboxIcon` PNG compositing, live `Skeleton & Scale` sidebar control, 4 animation states (`Idle`, `Move`, `Hunt`, `Stunned`) with cursor eye tracking & click-to-lunge, 1:1 `Slugcat Scale` & `Lantern Mouse` refs, Tier 1 `Compare Vanilla vs Variant`, Tier 3 held/thrown arc preview, and `Export Render PNG`.
- **Stack:** React 19 · TypeScript 5.8 · Vite 6 · Zustand 5 · Tailwind CSS v4 · Lucide Icons · Express 4 · Zod 3 · Vitest 3 + Supertest · read-only log parser from [`rained-mcp`](../../rained-mcp/).

---

## Quick Start & Scripts

### Windows Double-Click Launcher
Double-click **`Launch-Creature-Studio.bat`** at the workspace root (`d:\Game\Rain-World-AnkerGames\Launch-Creature-Studio.bat`, matching `Launch-Arena-Studio.bat`) or run `apps\creature-studio\start-creature-studio.bat` directly. It auto-checks `node`/`npm`, auto-installs/auto-builds if missing, detects whether `127.0.0.1:4176` is already running, and opens the browser automatically.

```powershell
.\Launch-Creature-Studio.bat            # Production mode (http://127.0.0.1:4176)
.\Launch-Creature-Studio.bat --dev      # Dev mode with Vite hot-reload (http://127.0.0.1:5175)
.\Launch-Creature-Studio.bat --check    # Environment/port check without launching
.\Launch-Creature-Studio.bat --help     # Print CLI options
```

### Manual npm Commands
Requires **Node.js `>= 22.0.0`** (plus **.NET SDK** targeting `net48` for C# builds). Run from the workspace root (`d:\Game\Rain-World-AnkerGames`):

```powershell
# 1. Install dependencies (first time)
npm --prefix apps/creature-studio install

# 2. Development mode — Vite UI (127.0.0.1:5175) + Express API (127.0.0.1:4176)
npm --prefix apps/creature-studio run dev

# 3. Production build & standalone server (127.0.0.1:4176)
npm --prefix apps/creature-studio run build
npm --prefix apps/creature-studio start
```

### All npm Scripts

| Script | Command | Purpose |
|---|---|---|
| `dev` | `npm --prefix apps/creature-studio run dev` | Run Express (`4176`) + Vite (`5175`) concurrently with hot reload |
| `dev:server` | `npm --prefix apps/creature-studio run dev:server` | Watch & run Express server only via `tsx watch` |
| `dev:client` | `npm --prefix apps/creature-studio run dev:client` | Run Vite frontend dev server only (`127.0.0.1:5175`) |
| `build` | `npm --prefix apps/creature-studio run build` | Build frontend (`dist/client/`) and backend (`dist/server/`) |
| `start` | `npm --prefix apps/creature-studio start` | Serve built client + API from `http://127.0.0.1:4176` |
| `typecheck` | `npm --prefix apps/creature-studio run typecheck` | Run `tsc --noEmit` for both client (`tsconfig.json`) and server (`tsconfig.server.json`) |
| `test` | `npm --prefix apps/creature-studio test` | Run Vitest codegen + Supertest integration suite (`tests/*.test.ts`) |
| `test:watch` | `npm --prefix apps/creature-studio run test:watch` | Run Vitest in interactive watch mode |

---

## Ports & Environment Variables

| App | Backend API (`127.0.0.1`) | Frontend Dev (`127.0.0.1`) |
|---|---:|---:|
| Arena Studio (`apps/arena-studio/`) | `4174` | `5173` |
| Region Studio (`apps/region-studio/`) | `4175` | `5174` |
| **Creature Studio (`apps/creature-studio/`)** | **`4176`** | **`5175`** |

- **`CREATURE_STUDIO_PORT` / `PORT`**: Override backend listen port (defaults to `4176`; host is strictly locked to `127.0.0.1`).
- **`RAIN_WORLD_WORKSPACE`**: Override workspace root detection.
- **`RAIN_WORLD_DIR`**: Override `Rain World/` installation path (defaults to `<workspaceRoot>/Rain World`).

---

## REST API (`21` Canonical Route Contracts)

Defined in [`shared/constants.ts`](./shared/constants.ts) (`API_ROUTES`) and implemented in [`server/routes/api.ts`](./server/routes/api.ts):

| # | Route Key | Method(s) & Endpoint | Description |
|---:|---|---|---|
| 1 | `ENV` | `GET /api/env` | Inspect `.NET` SDK version, Rain World/BepInEx/Fisobs DLL presence, palette count (`38`), and server ports |
| 2 | `PROJECTS` | `GET /api/projects`<br>`POST /api/projects` | List all projects (`ProjectSummary[]` incl. `customSourceLock`); create a new project (optional `blueprintId` seed) |
| 3 | `PROJECT` | `GET /api/projects/:id`<br>`PUT /api/projects/:id`<br>`DELETE /api/projects/:id` | Read, update (Zod-validated atomic JSON write), or delete a project |
| 4 | `PROJECT_DUPLICATE` | `POST /api/projects/:id/duplicate` | Clone an existing project (including sprites) under a new ID & sanitized `modId` |
| 5 | `PROJECT_GENERATE` | `POST /api/projects/:id/generate` | Generate C# sources, `.csproj`, `modinfo.json`, spawner snippet, and compliance warnings (serves live bespoke disk files with `sourceMode: 'custom-locked'` when locked; supports unsaved `{ project }` preview) |
| 6 | `PROJECT_EXPORT_SOURCE` | `POST /api/projects/:id/export-source` | Write generated mod project + PNG icons/atlases into `workspace-mods/<modId>/` (syncs sprites non-destructively with `skippedOverwrite: true` when `customSourceLock` is ON unless `forceOverwrite: true`) |
| 7 | `PROJECT_SPRITES` | `POST /api/projects/:id/sprites` | Validate (8-byte PNG signature + IHDR) and persist a base64 PNG sprite/icon |
| 8 | `PROJECT_SPRITE_FILE` | `GET /api/projects/:id/sprites/:filename` | Serve a stored project PNG sprite (`image/png`, `no-cache`) |
| 9 | `PROJECT_BUILD` | `POST /api/projects/:id/build` | Export source (or sync sprites only when locked) and run `dotnet build -c Release --nologo` (90s timeout), returning `sourceMode`, structured MSBuild diagnostics, and output DLL path |
| 10 | `PROJECT_DEPLOY` | `POST /api/projects/:id/deploy` | Safely deploy compiled DLL, `modinfo.json`, icons, and atlases into `Rain World/RainWorld_Data/StreamingAssets/mods/<modId>/` (optional `{ autoBuild: true }` honoring `customSourceLock`; returns HTTP `409` if Rain World is open locking the DLL; blocks protected vanilla/DLC/`fisobs` IDs with HTTP `400`) |
| 11 | `LOGS` | `GET /api/logs` | Read-only inspection of `BepInEx/LogOutput.log` and `exceptionLog.txt` (query params: `modId`, `query`, `onlyErrors`, `tail`) |
| 12 | `PROJECT_UAT` | `GET /api/projects/:id/uat`<br>`PUT /api/projects/:id/uat` | Load or persist the project's `Creature Mod UAT Checklist` (`uat.json`) |
| 13 | `PALETTES` | `GET /api/palettes` | Read-only list of all `38` Rain World `32×16` `palette*.png` files with decoded hex swatches (`sky`, `fog`, `black`, `waterSurface`, `waterDeep`, `shortcut`, `sunlight`, `shade`) |
| 14 | `PALETTE_PNG` | `GET /api/palettes/:index` | Stream raw `palette<index>.png` (`image/png`, supports `-1..35` & `332`, strictly read-only inside `StreamingAssets/palettes/`) |
| 15 | `PREVIEW_ROOMS` | `GET /api/preview-rooms` | Read-only list of all `12` curated iconic `1400×800` Drizzle preview rooms (region, default palette & darkness) |
| 16 | `PREVIEW_ROOM_PNG` | `GET /api/preview-rooms/:id.png` | Stream allowlisted curated Drizzle room PNG (`image/png`, strictly read-only inside `StreamingAssets/`) |
| 17 | `PROJECT_PPU_AUDIT` | `GET /api/projects/:id/ppu-audit` | Audit all project PNG sprites against Rain World's `20 px/tile` (`1.0` PPU) standard (`effectivePpu`, `detectedArtPixelSize`, `ok`/`warn`/`mismatch`) |
| 18 | `PROJECT_NORMALIZE_PPU` | `POST /api/projects/:id/sprites/normalize-ppu` | Auto-normalize off-PPU project sprites to strict `1:1` (`20 px/tile`) crisp pixel art and re-sync `mod/atlases/` |
| 19 | `PROJECT_SFX_UPLOAD` | `POST /api/projects/:id/sfx` | Validate (`.wav` `RIFF....WAVE` / `.ogg` `OggS` magic bytes, 5 MB cap) and save a custom creature SFX clip |
| 20 | `PROJECT_SFX_FILE` | `GET /api/projects/:id/sfx/:filename` | Stream a stored custom SFX clip (`audio/wav` or `audio/ogg`) for live `▶ Play A/B` browser preview |
| 21 | `PROJECT_SFX_SYNTH` | `POST /api/projects/:id/sfx/synth` | Synthesize organic bio-acoustic `44100 Hz` Mono 16-bit PCM WAV clip(s) across 6 presets (`skullcrawler`, `reptilian`, `insectoid`, `avian`, `ethereal`, `heavy-armored`) and sync `mod/soundeffects/` + `sounds.txt` |

---

## Dual-Mode CLI & AI Operator Skill (`creature-studio-cli`)

Operate Creature Studio directly from the terminal or via AI agents using **`apps/creature-studio/bin/creature-studio-cli.js`** (**19 subcommands**, zero extra npm deps):

- **Live-first (`127.0.0.1:4176`):** Auto-detects a running Creature Studio server (`800ms` `/api/env` probe) so changes sync immediately with the open browser.
- **Headless fallback (`--headless` or offline):** Loads `dist/server/app.js` on an ephemeral `127.0.0.1:0` server with identical Express routes & Zod validation.
- **Global flags:** `--compact` (token-friendly output), `--json`, `--url <baseUrl>`, `--headless`, `--help`.
- **Subcommands (19):** `status`, `list`, `inspect`, `create`, `duplicate`, `delete --yes`, `patch`, `anatomy`, `relations`, `sprite`, `sfx <list|synth|set|upload>`, `ppu [--normalize]`, `lock --on|--off`, `generate`, `build`, `deploy --yes`, `logs`, `uat`, `assets <palettes|rooms>`.

```powershell
# Inspect environment & projects (live or headless; shows [LOCKED] tags)
node apps/creature-studio/bin/creature-studio-cli.js status --compact

# Synthesize 7-slot bio-acoustic A/B WAVs, audit PPU (20 px/tile), lock bespoke C#, and build DLL
node apps/creature-studio/bin/creature-studio-cli.js sfx <id> synth --preset skullcrawler --variants 2 --compact
node apps/creature-studio/bin/creature-studio-cli.js ppu <id> --compact
node apps/creature-studio/bin/creature-studio-cli.js lock <id> --on --compact
node apps/creature-studio/bin/creature-studio-cli.js build <id> --compact
```

> **AI Operator Playbook (Workspace Skill):** Load **[`.agents/skills/creature-studio/SKILL.md`](../../.agents/skills/creature-studio/SKILL.md)** whenever an AI assistant co-edits, sculpts, synthesizes SFX, PPU-audits, compiles, or UAT-tests mods in Creature Studio.

---

## Folder Structure

```text
apps/creature-studio/
├── bin/
│   └── creature-studio-cli.js    # Dual-mode (live :4176 + headless) AI/operator CLI (19 subcommands)
├── shared/
│   ├── types.ts                  # Canonical v1.11.8 + Fisobs v5.1.1 DTOs, SFX, SourceLock, PPU Audit, SkeletonRig & ModularSprites
│   ├── constants.ts              # API_ROUTES (21), 44 VANILLA_SOUND_IDS, 6 SFX presets, RAIN_WORLD_PPU (20), 92 creatures, 38 palettes, 12 rooms
│   └── schema.ts                 # Strict Zod schemas (incl. sfx, customSourceLock, ppuLock, carapacePlateFiles) & sanitizers
├── server/
│   ├── index.ts                  # Loopback 127.0.0.1:4176 entrypoint (exports createApp for tests)
│   ├── app.ts                    # Express factory, 10MB JSON limit, SPA static hosting & error handling
│   ├── routes/api.ts             # All 21 REST API route contracts
│   ├── codegen/
│   │   ├── index.ts              # Unified generateModProject() dispatcher
│   │   ├── projectFiles.ts       # .csproj (net48), mod/modinfo.json, mod/modify/soundeffects/sounds.txt, spawner snippet
│   │   ├── cwtGenerator.ts       # Tier 1 CWT Variant C# generator
│   │   ├── critobGenerator.ts    # Tier 2 Critob C# generator (rigScale, ppuLock, 6 Rigs, 7 SFX, TailSegment, Grip/Grab/Den-Haul, Armor/FX)
│   │   └── fisobItemGenerator.ts # Tier 3 Fisobs Carryable Item C# generator
│   └── services/
│       ├── security.ts           # Loopback check, path/symlink containment, PNG/WAV/OGG header & modId guards
│       ├── env.ts                # Workspace, dotnet SDK, Rain World/BepInEx/Fisobs DLL detection
│       ├── projectStore.ts       # Atomic persistence under data/projects/<id>/project.json
│       ├── codegenBridge.ts      # Server bridge to server/codegen/index.ts
│       ├── exportSource.ts       # Exports C# + sprites + SFX (honors customSourceLock non-destructive sync)
│       ├── dotnetBuild.ts        # Runs dotnet build (bespoke or generated) & parses MSBuild diagnostics
│       ├── deploy.ts             # Safe mod deployment (PROTECTED_DEPLOY_MOD_IDS guard + HTTP 409 DLL-lock check + SFX)
│       ├── logs.ts               # Read-only LogOutput.log & exceptionLog.txt inspector
│       ├── ppuGuard.ts           # Rain World 20 px/tile PPU auditor & 1:1 pixel normalizer
│       ├── sfxManager.ts         # Pure-Node bio-acoustic WAV synthesizer, WAV/OGG validator & sounds.txt sync
│       └── rainWorldAssets.ts    # Read-only 38 palette*.png decoder & 12 allowlisted preview rooms
├── src/
│   ├── api/client.ts             # Typed HTTP client for all 21 API_ROUTES
│   ├── store/useStudioStore.ts   # Zustand store (60-step undo/redo, dirty tracking, render assets, SFX, PPU, UAT & codegen)
│   ├── components/
│   │   ├── layout/               # TopBar, Sidebar (9 tabs), StatusBar, ProjectWizardModal
│   │   ├── canvas/               # AnatomyWorkspace, AnatomyCanvas, PaletteMarkingsPanel, SpriteIconEditor
│   │   ├── render/               # InGameRenderWorkspace, rwPaletteShader (LevelColor LUT), rwCreatureRenderer
│   │   └── editors/              # StatsEditor, RelationshipMatrix, AiBehaviorBuilder, SfxStudioPanel,
│   │                             # SandboxSpawnerPanel, CodePreviewPanel, BuildDeployUatPanel
│   ├── App.tsx                   # 9-tab app shell & keyboard shortcuts
│   └── main.tsx                  # React root mount
├── tests/
│   ├── codegen.test.ts           # 3-tier C# codegen, SFX, Watcher compliance & live dotnet build tests
│   ├── server.test.ts            # Supertest REST API, SFX, PPU, palettes/rooms, security, build & safe deploy tests
│   └── cli.test.ts               # End-to-end headless CLI tests in isolated temp directories
├── data/projects/<id>/           # Runtime persisted projects (project.json, uat.json, sprites/, sfx/)
├── workspace-mods/<modId>/       # Runtime exported C# source & Release build output
├── start-creature-studio.bat     # Standalone Windows launcher (delegated by root Launch-Creature-Studio.bat)
├── MANUAL.md                     # Comprehensive Vietnamese User Manual
└── README.md                     # This developer overview
```

---

## Security & Workspace Guardrails

- **Loopback only:** Refuses non-`127.0.0.1` hosts.
- **Protected Deploy IDs (`PROTECTED_DEPLOY_MOD_IDS`):** Deployment strictly rejects `watcher`, `moreslugcats`, `rwremix`, `jollycoop`, `expedition`, `devtools`, and `fisobs` with HTTP `400`.
- **Containment & Validation:** All filesystem writes verify canonical realpath containment (blocking path traversal and symlink escapes); PNG uploads verify the 8-byte PNG signature and IHDR dimensions.
- **Read-Only Core Game:** Never modifies Rain World core binaries, vanilla assets, BepInEx core, `rained/`, or reference workshop mods.

---

## Related Documentation

- **[`.agents/skills/creature-studio/SKILL.md`](../../.agents/skills/creature-studio/SKILL.md)** — AI Operator Guide & `creature-studio-cli` playbook.
- **[`MANUAL.md`](./MANUAL.md)** — Full Vietnamese User Manual (UI anatomy, shortcuts, 3 tiers, 9-tab walkthrough including `In-Game Render` & `Sound & SFX`, AI co-editing & troubleshooting).
- **[`apps/README.md`](../README.md)** — Per-mod-category workspace studio architecture.
- **[`modding-knowledge/WORKFLOW.md`](../../modding-knowledge/WORKFLOW.md)** — Master 6-stage Rain World modding workflow.
- **[`AGENTS.md`](../../AGENTS.md)** — Workspace guardrails & entry points.
