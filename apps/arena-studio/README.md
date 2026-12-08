# Rain World Arena Studio (`apps/arena-studio/`)

Standalone, Photoshop-grade web studio built **exclusively for Rain World Arena Map Mods** (`v1.11.8` / Watcher DLC `v1.5` & Rained `v2.5.1`).

> **Đọc hướng dẫn thao tác chi tiết & Workflow 6 bước (Tiếng Việt):** 👉 **[`MANUAL.md`](./MANUAL.md)**

---

## Quick Start

Run from the workspace root (`d:\Game\Rain-World-AnkerGames`) with **Node.js >= 22**:

```powershell
# 1. Install dependencies (first time)
npm --prefix apps/arena-studio install

# 2. Development mode — Vite UI (127.0.0.1:5173) + Express API (127.0.0.1:4174)
npm --prefix apps/arena-studio run dev

# 3. Production build & standalone server (127.0.0.1:4174)
npm --prefix apps/arena-studio run build
npm --prefix apps/arena-studio start

# 4. Open a specific Arena room directly
npm --prefix apps/arena-studio start -- --room my-mods/skyward-reliquary/work/skyward_reliquary.txt

# 5. Or double-click the Windows root launcher
.\Launch-Arena-Studio.bat

# 6. Operate Arena Studio from CLI (auto-detects live :4174 server or runs headless with --room)
node apps/arena-studio/bin/arena-studio-cli.js status --compact
node apps/arena-studio/bin/arena-studio-cli.js --help

# 7. Or launch via rained-workbench (auto-detects built apps/arena-studio/)
node rained-mcp/bin/rained-workbench.js my-mods/skyward-reliquary/work/skyward_reliquary.txt --open
```

### Verification Commands

```powershell
npm --prefix apps/arena-studio run typecheck   # TypeScript check (client + server)
npm --prefix apps/arena-studio test            # Vitest suite
```

---

## Key Capabilities

- **3-Mode Photoshop Studio:**
  1. **`Editor`** — 60 FPS HiDPI multi-layer canvas, **35 tools** across 8 groups, **12 Photoshop layers** (Eye / Lock / Solo / Opacity), contextual Tool Options Bar, 6-tab Catalog (`Mat`, `Tiles`, `Props`, `FX`, `Arena`, `Stamps`), Inspector (`Drizzle Effects`, `*_arena.txt` Creature Dens, `Environment/Water/Light`, `*_settings.txt` Globals), and 100-step History + Snapshots/Semantic Diff + Feedback Pins.
  2. **`Preview & Palette LUT`** — Official **Drizzle** rendering (`Render with Drizzle`), live 60 FPS Rain World `LevelColor` LUT across **126 palettes** + `FadePalette` + `Darkness` + `EffectColorA/B`, multi-camera **`★ Full Scene Panorama`** stitcher, `Before / After Split`, `Drizzle Taste Telemetry`, and one-click `Save Palette to _settings.txt`.
  3. **`QA & Deploy`** — Click-to-jump **Lint & Slugcat Playtest**, **Safe Arena Mod Packager & Deployer** (`modinfo.json` + auto `426×240` & `100×50` thumbnails), **Live Rained GUI Bridge**, persisted **Arena UAT Checklist**, and **Rain World Log Inspector** (`BepInEx\LogOutput.log`, `exceptionLog.txt`).
- **Arena-Specific Mechanics Built In:** Guaranteed `3×3` solid-collar `Room Entrance` / `Creature Den` / `Shortcut Entrance` tools, 2-point **`Auto-Route Pipe`**, live color-coded **Node Graph**, **6 Arena Stamps** (including `Blast-Door / Gate Arch Frame`, `Organic Rock Pillar`, and `Ruined Girder Bridge`), Catenary Ropes, Chiaroscuro Lightmap brush, and visual `LightBeam` / `LightSource` / `MultiplayerItem` placement.

---

## Architecture & Guardrails

- **Stack:** React 19 · TypeScript 5.8 · Vite 6 · Zustand 5 · Tailwind CSS v4 · Express 4 · Zod 3 · shared headless engine [`rained-mcp/src/`](../../rained-mcp/).
- **Strict Scope & Safety:**
  - Binds exclusively to **`127.0.0.1`**.
  - **Arena-only:** rejects region files (`world_*.txt`, `map_*.txt`, `properties.txt`, `locks.txt`). For Region authoring, use `rained_region_*` / `rained-cli` (see [`modding-knowledge/tools/rained-mcp-cli-guide.md`](../../modding-knowledge/tools/rained-mcp-cli-guide.md)).
  - Keeps `Rain World/`, `rained/`, `rained_v2.5.1_win-x64/`, reference workshop mods, `rained-mcp/`, and `.agents/` strictly read-only. Deploys mods solely into `Rain World/RainWorld_Data/StreamingAssets/mods/<modId>/`.
  - Automatically creates a `studio-pre-edit` backup snapshot in `.workflow/snapshots/` before the first edit.

---

## Related Documentation

- **[`MANUAL.md`](./MANUAL.md)** — Full Vietnamese Instruction Manual, complete shortcuts cheat sheet, step-by-step Arena guides, 6-stage workflow & troubleshooting.
- **[`.agents/skills/arena-studio/SKILL.md`](../../.agents/skills/arena-studio/SKILL.md)** — AI Operator Guide & `arena-studio-cli` command playbook (auto-discovered by AI sessions in this workspace).
- **[`apps/README.md`](../README.md)** — Multi-app per-mod-category workspace architecture.
- **[`modding-knowledge/WORKFLOW.md`](../../modding-knowledge/WORKFLOW.md)** — Master 6-stage Rain World modding workflow.
- **[`AGENTS.md`](../../AGENTS.md)** — Workspace rules & quick entry points.
