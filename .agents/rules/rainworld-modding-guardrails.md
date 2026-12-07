---
trigger: always_on
description: Core safety, Watcher v1.11.8 compatibility, and tooling guardrails for Rain World modding in this workspace.
---

# Rain World Modding Workspace Guardrails

1. **Read-Only Protection**:
   - NEVER modify files in `Rain World\` (game binaries, vanilla `StreamingAssets\world\`, BepInEx core/patchers), `rained\` (keep git working tree 100% clean), `rained_v2.5.1_win-x64\` (editor binaries & base assets), or the 4 reference workshop mods (`Rain_Garden\`, `Raincord_100k_Gallery_Region\`, `Metastasis\`, `Kiwis_Creatures\`).
   - Author new mods in dedicated working directories and deploy/junction only into `Rain World\RainWorld_Data\StreamingAssets\mods\<your_mod_id>\`.
2. **Strictly Workspace-Scoped Only**:
   - Keep all skills, rules, plugins, and configs inside `d:\Game\Rain-World-AnkerGames\`. NEVER write into global directories (`C:\Users\aston\.gemini\...`, `C:\Users\aston\.agents\...`).
   - Do NOT create a `MEMORY.md` file (environment facts live statically in [`modding-knowledge/INDEX.md`](../../modding-knowledge/INDEX.md)).
3. **Prefer `rained-mcp` / `rained-cli` Over Raw Text Editing**:
   - Never hand-edit raw Rained `.txt` geometry matrices or shortcut grids. Use `rained-mcp` (or `node rained-mcp/bin/rained-cli.js`) for room creation, batch edits, ASCII inspection (`rained_room_ascii`), QA linting (`rained_room_lint`), region parity checks (`rained_region_validate`), and official Drizzle rendering (`rained_room_render`).
4. **Rain World `v1.11.8` / Watcher Compatibility Rules**:
   - Use `SlugcatStats.Timeline` overloads for `WorldLoader`, `OverWorld.LoadWorld`, `RoomSettings.Load`, and `Region.GetFullRegionOrder` (legacy `SlugcatStats.Name`-only overloads are `[Obsolete]`). Remember `Timeline.Watcher` is NOT in `SlugcatTimelineOrder()`.
   - Use the 2-argument signature `RainWorldGame.Win(bool malnourished, bool fromWarpPoint)`.
   - Never hardcode `PlayerGraphics` sprite array length (`Array.Resize` after `orig`) or `RoomCamera` layer count (`v1.11.8` has 15 `SpriteLayers`, adding `"Sand"` #6 and `"WarpPoint"` #12).
   - `HOOKS-Assembly-CSharp.dll` skips C# property getters/setters — use manual `new MonoMod.RuntimeDetour.Hook(typeof(T).GetProperty("Prop").GetGetMethod(), ...)` (e.g., `RegionGate.MeetRequirement`).
   - Always pass `register: true` when creating new `ExtEnum` values, call `.Unregister()` in `OnModsDisabled`, wrap `OnModsInit` in an `_isInit` guard + `try/catch`, and use `TryGotoNext` (never unchecked `GotoNext`) in `IL.*` hooks.
   - Respect thread boundaries: `WorldLoader` and `RoomPreparer` worker methods run off the Unity Main Thread (never call UnityEngine APIs inside them).
5. **Context Hygiene**:
   - Start from [`modding-knowledge/INDEX.md`](../../modding-knowledge/INDEX.md) and grep [`modding-knowledge/HOOK-INDEX.md`](../../modding-knowledge/HOOK-INDEX.md) instead of loading entire reference guides into context.
