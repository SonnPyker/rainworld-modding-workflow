# Rain World Modding Studio Apps (`apps/`)

This directory contains dedicated, standalone interactive web applications organized **strictly by Rain World mod category** so each studio stays fast, clean, and purpose-built instead of growing into an unmaintainable monolith.

## Architecture Principles

- **One App Per Mod Category**: Each subdirectory under `apps/` is a self-contained React + TypeScript + Express web app dedicated to a single Rain World modding workflow.
- **Shared Headless Engine (`rained-mcp/`)**: All apps import Rain World `v1.11.8` / Rained `v2.5.1` parsers, geometry models, Drizzle renderers, playtest physics, semantic diffing, catalog loaders, and safe deployment logic from [`../rained-mcp/`](../rained-mcp/) rather than duplicating format logic.
- **Localhost-Only & Workspace-Confinement**: Every app binds strictly to `127.0.0.1`, keeps `Rain World/`, `rained/`, `rained_v2.5.1_win-x64/`, and reference workshop mods strictly read-only, and deploys packaged mods only to `Rain World/RainWorld_Data/StreamingAssets/mods/<mod_id>/`.

## Available & Planned Apps

| App Directory | Mod Category | Status | Description |
| --- | --- | --- | --- |
| [`arena-studio/`](./arena-studio/) | **Arena Maps** | Active | Standalone Photoshop-grade Arena Studio: multi-layer L1/L2/L3 geometry, shortcuts & dens, materials/tiles/props/ropes, Drizzle effects matrix brush, Chiaroscuro lightmap painting, Arena `*_settings.txt` & `*_arena.txt` editor, 60 FPS Rain World `LevelColor` LUT preview (126 palettes) + Panorama Stitcher, QA/Playtest, Live Rained GUI Bridge, and Safe Deploy (`426×240` + `100×50` thumbs). |
| `region-studio/` | **Regions & Worlds** | Planned | Dedicated `world_XX.txt`, `map_XX.txt`, `properties.txt`, Karma Gates, Shelters, Conditional Links, and multi-subregion palette arc studio. |
| `creature-studio/` | **Creatures & Items** | Planned | Dedicated Fisobs / CWT creature variant, sprite atlas, and sandbox unlock authoring studio. |
| `slugcat-studio/` | **Slugcats** | Planned | Dedicated SlugBase JSON, custom palette/stats, campaign timeline, and select-menu scene studio. |

## Quick Start (Arena Studio)

```bash
cd apps/arena-studio
npm install
npm run dev      # Vite frontend (127.0.0.1:5173) + Express API (127.0.0.1:4174)
npm run build    # Production build (dist/client + dist/server)
npm start        # Run standalone production server on 127.0.0.1:4174
npm test         # Vitest suite
```
