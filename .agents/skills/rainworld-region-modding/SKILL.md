---
name: rainworld-region-modding
description: >-
  Use this skill when creating or modifying Rain World regions, world_XX.txt files,
  properties.txt, map_XX.txt, Karma Gates, Shelters, Conditional Links, DevTools room
  settings, custom level-editor tiles, or custom DataPearls for Rain World v1.11.8 (Watcher).
---

# Rain World Region Modding Runbook (`v1.11.8` / Watcher)

## Knowledge Routing (Read Only What Your Task Needs)

| Topic | Primary Doc | Secondary / Internals |
| :--- | :--- | :--- |
| **Interactive 6-Stage Workflow (Track 2: Region)** | [`rainworld-mod-workflow/SKILL.md`](../rainworld-mod-workflow/SKILL.md) | [`WORKFLOW.md`](../../../modding-knowledge/WORKFLOW.md) (Mockup SVG Gate → Build → Co-Edit → UAT) |
| Region setup, rooms, vanilla edits, gates, shelters & shelter freeze bug | [`01-07-regions-rooms-gates-shelters.md`](../../../modding-knowledge/tutorials/01-07-regions-rooms-gates-shelters.md) | [`02-regions-world-and-tools.md`](../../../modding-knowledge/wiki-and-community/02-regions-world-and-tools.md) |
| DevTools 7 pages, custom tiles (`Init.txt` + RGB layers), `CONDITIONAL LINKS`, custom DataPearls | [`08-11-devtools-tiles-links-pearls.md`](../../../modding-knowledge/tutorials/08-11-devtools-tiles-links-pearls.md) | [`04-creature-ai-and-object-internals.md`](../../../modding-knowledge/game-internals/04-creature-ai-and-object-internals.md) (§6) |
| `WorldLoader`, `AbstractRoom`, `RegionGate`, `ShelterDoor`, `RoomSettings` engine flow | [`02-world-region-room-internals.md`](../../../modding-knowledge/game-internals/02-world-region-room-internals.md) | [`HOOK-INDEX.md`](../../../modding-knowledge/HOOK-INDEX.md) (§2) |
| Starter skeleton (copy into your mod dir) | [`templates/region-starter/`](../../../modding-knowledge/templates/region-starter/modinfo.json) | [`templates/README.md`](../../../modding-knowledge/templates/README.md) |
| Programmatic room & region CLI / MCP tooling | [`tools/rained-mcp-cli-guide.md`](../../../modding-knowledge/tools/rained-mcp-cli-guide.md) | [`rained-mcp/README.md`](../../../rained-mcp/README.md) |

## End-to-End Region Workflow

1. **Scaffold Region**: Copy [`templates/region-starter/`](../../../modding-knowledge/templates/region-starter/modinfo.json) to a working mod directory and replace `XX`/`xx` with a unique 2–4 character acronym (Watcher DLC uses 4-character acronyms like `WVWA`, `WSKA`).
   - Required files in `world/xx/`: `displayname.txt`, `world_xx.txt`, `properties.txt`, `map_xx.txt`, `map_image_xx.txt`, `map_xx.png` (placeholder until exported from DevTools Map Editor).
   - Register acronym in `modify/world/regions.txt` using `[ADD]XX` (no space after `[ADD]`).
2. **Mockup Gate & Room Design**: Follow [`rainworld-mod-workflow`](../rainworld-mod-workflow/SKILL.md) — generate a fast Region topology SVG (`rained_room_mockup --world`) + representative room blockout/playtest (`rained_room_playtest`) for user approval at Stage 1 before full dressing. Use `rained-level-design` + `rained-aesthetic-taste` + `rained-mcp` (never hand-edit raw geometry matrices; protect user Workbench/Rained edits with `rained_room_snapshot` + `rained_room_diff`). Prefix every room with `xx_` (or `<VANILLA>_<XX>_` when adding rooms to a vanilla region via `modify/world/<VANILLA>/world_<VANILLA>.txt` `[MERGE]`/`[ENDMERGE]`).
3. **Wire Connections & Node Parity**:
   - Rain World indexes room exits in **row-major order (top-to-bottom, left-to-right)** (`0..N-1`), followed by creature dens (`N+`).
   - Run `rained_room_inspect` and `rained_region_validate` to verify 100% parity between every room's exits and `world_xx.txt`.
4. **Gates & Shelters Safety Checks**:
   - **Karma Gates**: Build from `dryGATE_Template.txt` into `world/gates/gate_<A>_<B>.txt`, register `[ADD]GATE_<A>_<B> : <leftKarma> : <rightKarma>` in `modify/world/gates/locks.txt`, and mirror `DISCONNECTED` + `: GATE` in both regions' `world_*.txt`. Remember Watcher `maxRippleLevel >= 1f` blocks vanilla `RegionGate.MeetRequirement`.
   - **Shelters**: Remember the **column-major bottom-left** shelter spawn scan (opposite of row-major connections!) and the inner-loop `break` bug that runs across ALL entrances — never leave an open-air scan path to the buffer border (seal with solid tiles, `Invisible` material, or `Void1`–`Void5` tiles). See Video 07 in [`01-07-regions-rooms-gates-shelters.md`](../../../modding-knowledge/tutorials/01-07-regions-rooms-gates-shelters.md).
5. **Watcher `v1.11.8` Conditional Links**:
   - `REPLACEROOM` is native in `v1.11.8`; numeric `DisconnectTarget` is **1-based counting ONLY `DISCONNECTED` slots**.
   - Vanilla `SU`, `HI`, `CC`, `LF`, `SH` hide/swap rooms for the `Watcher` campaign via `HIDEROOM`/`EXCLUSIVEROOM` — verify anchor rooms if targeting Watcher.
6. **Package, Safe Deploy & UAT Log Check (Stage 5)**:
   - Run **`rained_mod_package`** (`deploy: true`) to validate `modinfo.json` + region parity and safely mirror into `Rain World\RainWorld_Data\StreamingAssets\mods\<your_mod_id>\`. Enable in Remix, test via Warp Menu (toggle `GET FANCY` if needed) + DevTools (`O`, then `H` to cycle all 7 pages: `Room Settings`, `Objects`, `Sound`, `Map`, `Triggers`, `Dialog`, `Background`), then run **`rained_log_inspect`** to verify clean logs.
