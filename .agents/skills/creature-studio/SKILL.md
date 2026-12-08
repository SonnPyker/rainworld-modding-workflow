---
name: creature-studio
description: AI Operator Guide & CLI Playbook for Rain World Creature Studio (`apps/creature-studio/`). Load this skill whenever creating, inspecting, sculpting anatomy/palettes/sprites, configuring Tier 1 CWT variants / Tier 2 Fisobs Critob creatures / Tier 3 Fisobs items, tuning ecosystem relationships or AI trackers, previewing authentic Rain World In-Game Renders, compiling net48 DLLs, safe-deploying, or inspecting Rain World logs & UAT checklists alongside or without a live Creature Studio browser session.
---

# Rain World Creature Studio — AI Operator Skill (`creature-studio-cli`)

**Rain World Creature Studio** (`apps/creature-studio/`, launcher: `Launch-Creature-Studio.bat`) is the standalone web studio built exclusively for **Rain World Creature & Carryable Item Mods** (`v1.11.8` / Watcher DLC `v1.5` & `Fisobs v5.1.1`; backend `127.0.0.1:4176`, Vite dev `5175`, isolated QA temp port `4178`; isolated from Arena Studio `:4174` and Region Studio `:4175`).

**Studio UI Workspace (9 Tabs + Top Bar):** `Anatomy & Sprites` · `In-Game Render` · `Stats & Formula` · `Relationships` · `AI & Behavior` · `Sound & SFX` · `Sandbox & Spawner` · `C# Code Preview` · `Build, Deploy & UAT` — plus top-bar **`Custom C# Locked`** toggle and 1-click **`Update Mod`** (Build + Safe Deploy).

Instead of clicking through the browser UI or hand-editing raw `project.json` files, **operate Creature Studio through `creature-studio-cli`** — a dual-mode CLI that automatically connects to the user's live `http://127.0.0.1:4176` server when running, or runs headlessly in-process against the exact same Express routes and Zod schemas when closed.

```powershell
# Always start by checking status (use --compact to protect context tokens!)
node apps/creature-studio/bin/creature-studio-cli.js status --compact
```

---

## 1. Dual-Mode Rule (`Live-First` vs `--headless`) & Token Hygiene

- **Live mode (default):** Probes `GET <url>/api/env` (`http://127.0.0.1:4176`, overridable via `--url` or `CREATURE_STUDIO_URL`, 800ms timeout). All mutations hit the live API so the user's open Creature Studio browser reflects changes immediately (remind the user to refresh `F5`).
- **Headless fallback:** Triggered automatically when `:4176` is offline, or forced with `--headless`. Dynamically imports `apps/creature-studio/dist/server/app.js` (`createApp`) on an ephemeral `127.0.0.1:0` server for the command duration and closes cleanly before exit. (If `dist/` is missing, run `npm --prefix apps/creature-studio run build`.)
  - **Live RAM Cache Rule:** If `dist/client/` or project `sprites/` change, the user only needs `Ctrl+Shift+R` in the browser; if `dist/server/` (codegen/services) changes, remind the user to restart `Launch-Creature-Studio.bat` (and pass `--headless` for CLI commands until restarted).
  - Test/isolation env overrides: `CREATURE_STUDIO_DATA_DIR`, `CREATURE_STUDIO_WORKSPACE_MODS_DIR`, `CREATURE_STUDIO_DEPLOY_ROOT_DIR`, `CREATURE_STUDIO_GAME_DIR`.
- **Never hand-edit raw `data/projects/<id>/project.json`** when `creature-studio-cli` is available: the CLI enforces `shared/schema.ts` Zod validation, keeps live sessions in sync, and strips base64 `dataUrl` blobs in `inspect` to protect your context window.

---

## 2. Complete CLI Command Cheatsheet (`creature-studio-cli`)

### Global Flags & Exit Codes
- **Flags:** `--compact` (terse AI-friendly output / minified JSON when combined with `--json`), `--json` (machine-readable JSON on stdout), `--url <baseUrl>`, `--headless`, `--help` / `-h`.
- **Exit Codes:** `0` success · `1` API / runtime / build error · `2` usage error or missing `--yes` confirmation (`delete`, `deploy`).

### Session, CRUD & Deep Patching
- `status [--compact] [--json]` — Mode (`live`/`headless`), `.NET` SDK, `Fisobs v5.1.1`, missing DLLs, palette (`38`) & preview room (`12`) counts, and project list summary.
- `list [--compact] [--json]` — All projects (`id`, `modId`, `tier`, `name`, chunks, relations, `updatedAt`).
- `inspect <id> [--section anatomy|stats|relationships|ai|sandbox|sprites|all] [--compact] [--json]` — Token-hygienic structured readout (base64 sprite `dataUrl` stripped).
- `create --name <name> --tier <cwt-variant|fisobs-creature|fisobs-item> [--mod-id <id>] [--blueprint <id>] [--base <CreatureType>] [--author <name>] [--desc <text>] [--json]`
- `duplicate <id> [--name <name>] [--mod-id <id>] [--json]`
- `delete <id> --yes [--json]` *(refuses with exit code `2` without `--yes`)*
- `patch <id> (--set path=value ... | --file <patch.json> | --stdin) [--json]`
  - Repeatable `--set` dot-paths with smart boolean/number/JSON literal parsing, deep-merged & Zod-validated via `PUT /api/projects/:id`.

### Visual Anatomy, Relationships, Sprites & Sound SFX
- `anatomy <id> <subcmd>`:
  - `add-chunk --id <cid> --label <lbl> --x <n> --y <n> --radius <n> --mass <n> [--role head|torso|tail|limb|core]`
  - `update-chunk --id <cid> [--label <lbl>] [--x <n>] [--y <n>] [--radius <n>] [--mass <n>] [--role <r>]`
  - `remove-chunk --id <cid>`
  - `add-link --from <id1> --to <id2> [--distance <n>] [--type Normal|Pull|Push] [--weight-symmetry <0..1>]`
  - `remove-link --from <id1> --to <id2>`
  - `add-appendage --id <aid> --type <tail|leg|wing|tentacle|antenna|fin|horn|spike> --anchor <chunkId> [--segments <n>] [--length <n>] [--width <n>] [--angle <deg>] [--symmetrical true|false]`
  - `remove-appendage --id <aid>`
  - `set-palette [--body #hex] [--accent #hex] [--eye #hex] [--effect #hex] [--pattern solid|striped|spotted|gradient|bioluminescent] [--room-palette <idx>]`
- `relations <id> <subcmd>`:
  - `list [--dir outgoing|incoming|all]`
  - `set --dir <outgoing|incoming> --target <CreatureId> --type <RelationshipType> --intensity <0..1>`
  - `remove --dir <outgoing|incoming> --target <CreatureId>`
  - `preset --name <apex-predator|skittish-prey|territorial-pack|passive-grazer|scavenger-ally> [--replace]`
- `sprite <id> <subcmd>`:
  - `list` — Current `sandboxIcon` & `bodyAtlas` sprite metadata.
  - `upload --slot <sandboxIcon|bodyAtlas> --file <localPngPath> [--name <fileName>] [--element <atlases/Name>]` — Validates 8-byte PNG signature + IHDR before uploading.
  - `gen-icon [--size 32] [--name <icon_Name.png>]` — Procedurally rasterizes a crisp hard-edge pixel-art PNG silhouette from current chunks/appendages/palette and uploads it as `sandboxIcon`.
- `sfx <id> <subcmd>` *(7 slots: `idleVoice|hiss|lunge|bite|step|hurt|death`)*:
  - `list` — Lists active SFX modes, `SoundID`s, acoustic tuning, and `.wav`/`.ogg` clips.
  - `synth [--preset skullcrawler|reptilian|insectoid|avian|ethereal|heavy-armored] [--slot <slot>] [--variants 2] [--seed <n>]` — Synthesizes organic `44100 Hz` Mono 16-bit PCM A/B WAVs and syncs `mod/soundeffects/` + `mod/modify/soundeffects/sounds.txt`.
  - `set --slot <slot> [--mode vanilla|custom|none] [--sound-id <SoundID>] [--vol <0..1.5>] [--pitch <0.4..2.0>] [--pitch-var <0..0.4>] [--doppler <0..1>] [--enabled true|false]`
  - `upload --slot <slot> --file <localWavOrOggPath> [--name <fileName>] [--sound-id <CustomSoundID>]` — Validates `RIFF....WAVE` / `OggS` magic bytes (5 MB cap) and saves custom audio clip.

### Codegen, PPU Audit, Source Lock, Build, Safe Deploy, Logs, UAT & Read-Only Game Assets
- `ppu <id> [--normalize] [--compact] [--json]` — Audits every sprite's Rain World PPU (`20 px/tile`, `effectivePpu`, `detectedArtPixelSize` `1.0`, `ok`/`warn`/`mismatch`); pass `--normalize` to auto-normalize off-PPU sprites to crisp `1:1` (`20 px/tile`) and sync `mod/atlases/`.
- `lock <id> --on|--off [--json]` — Toggles **`Custom C# Source Lock`** (`customSourceLock: true|false`). When locked, `status`/`list` tag `[LOCKED]`, `generate` reads live bespoke disk files (`sourceMode: 'custom-locked'`), `export-source` & `build` preserve bespoke `src/*.cs` while still auto-syncing sprites (`preserveExisting: true`) and opt-in pure-data marker blocks (`<STUDIO:RELATIONSHIPS>`, `<STUDIO:ATTACK_RESIST>`, `<STUDIO:TEMPLATE_STATS>`, `<STUDIO:COMBAT>`), and `deploy --auto-build` compiles the bespoke `*.csproj` directly!
- `generate <id> [--save-source] [--list-files] [--file <relPath>] [--json]` — Generates C#, `.csproj`, `mod/modinfo.json`, `world_XX_spawner_snippet.txt`, and compliance warnings (or serves live bespoke disk files when locked; `--save-source` writes to `workspace-mods/<modId>/` or syncs sprites only when locked).
- `build <id> [--json]` — Exports source (or syncs sprites non-destructively when `customSourceLock` is ON) & runs `dotnet build -c Release --nologo` (90s timeout), returning `sourceMode`, status, duration, DLL path, and MSBuild diagnostics.
- `deploy <id> [--auto-build] --yes [--json]` — Safely deploys ONLY into `Rain World\RainWorld_Data\StreamingAssets\mods\<modId>\` *(requires `--yes`; honors `customSourceLock`; returns HTTP `409` if Rain World is open locking the DLL; strictly rejects `PROTECTED_DEPLOY_MOD_IDS`)*.
- `logs [--mod-id <id>] [--errors-only] [--tail <n>] [--json]` — Read-only inspection of `BepInEx\LogOutput.log` & `exceptionLog.txt`.
- `uat <id> <show|set|reset>` — View/update persisted UAT items (`set --item <itemId> --status <pass|fail|skip|pending> [--note <text>]`).
- `assets <palettes|rooms> [--compact] [--json]` — Lists all `38` real Rain World `32×16` `palette*.png` files (with decoded hex swatches) and `12` curated `1400×800` Drizzle preview rooms.

---

## 3. Tier Selection Playbook & Rain World `v1.11.8` / Watcher Rules

| Tier | `--tier` value | Dependency | Core Architecture | Starter Blueprint |
|---|---|---|---|---|
| **Tier 1** | `cwt-variant` | **None** (`Zero Dependency`) | Hooks vanilla creature via `ConditionalWeakTable<AbstractCreature, VariantData>`, natural spawn roll + `{Tag:1}`, optional single-PNG overlay | `gilded-stalker-cwt` (`Gilded Stalker`) |
| **Tier 2** | `fisobs-creature` | **`Fisobs v5.1.1`** | Standalone `Critob` (`CreatureTemplate.Type`, `CreatureFormula`, `TileResist`/`ConnectionResist`, `Relationships`, 7 AI Trackers, `GraphicsModule`, `SandboxUnlockID`) | `aether-moth-critob` (`Aether Moth`) |
| **Tier 3** | `fisobs-item` | **`Fisobs v5.1.1`** | Carryable `Fisob` (`PhysicalObject`/`Weapon`, `EntitySaveData`, physics/edible/explosive/glowing, Scavenger `ItemProperties`, `SandboxUnlockID`) | `volt-relic-fisob` (`Volt Relic`) |

### Mandatory `v1.11.8` / Watcher Compliance Rules
*(Automatically enforced by Creature Studio codegen; keep intact if extending exported C# in `workspace-mods/<modId>/src/`!)*
1. **Lifecycle & ExtEnums:** Wrap `OnModsInit` in `_isInit` + `try/catch`; register `ExtEnum(..., register: true)` and call `.Unregister()` in `OnModsDisabled`.
2. **Flier Pathing:** Setting `patherType = "FlierPather"` compiles to Rain World's **`CicadaPather`** (no standalone `FlierPather` class exists in `v1.11.8`).
3. **IL Pathing Guard:** `roomPreparerPathingGuard = true` emits a guarded `IL.RoomPreparer.UpdateThread` hook using **`TryGotoNext`** (never unchecked `GotoNext`) and never touches UnityEngine APIs off the Main Thread.
4. **Property Hooks & Sprite Layers:** `HOOKS-Assembly-CSharp.dll` skips C# property getters/setters — use manual `MonoMod.RuntimeDetour.Hook` (e.g., `Creature.VisibilityBonus`). `v1.11.8` has **15 `RoomCamera.SpriteLayers`** (`"Sand"` #6, `"WarpPoint"` #12); always `Array.Resize` in universal `SpriteLeaser` hooks.
5. **Watcher & Save Safety:** Keep `watcherRippleCompat` / `watcherRippleSaveCompat` enabled. For Tier 3 `EntitySaveData`, **NEVER put `<` in field names or string values** (`<oA>`/`<oB>`/`<pA>` are Rain World save delimiters). Wrap DLC creature references (`Downpour`/`Watcher`) with `ModManager.MSC` / `ModManager.DLCShared` / `ModManager.Watcher`, and respect vanilla spelling `AgressiveRival` (one `g`).
6. **Binary-Verified Custom Audio (`v1.11.8` SFX Spec):**
   - Put clips in **`mod/soundeffects/<clip>.wav`** (optimal native format: **`44100 Hz` Mono 16-bit PCM WAV**, or `.ogg`).
   - Define triggers in **`mod/modify/soundeffects/sounds.txt`** with exact syntax (note spaces around ` : `, exact camelCase `dopplerFac=`, **NO** file extension):
     ```text
     [ADD]<SoundID>/dopplerFac=0.15 : <clip-1>/vol=0.90/minPitch=0.88/maxPitch=1.04, <clip-2>/vol=0.90/minPitch=0.88/maxPitch=1.04
     ```
   - Register custom `new SoundID("<SoundID>", register: true)` **EARLY in `Plugin.Awake()`** (before `SoundLoader.LoadSounds()`), guard playback with **`SoundLoader.workingTriggers[id.Index]`** falling back to one of the 44 verified vanilla `SoundID`s, and call **`.Unregister()`** in `OnDisable()` + `OnModsDisabled()`.
   - Use **`sfx <id> synth --preset <skullcrawler|reptilian|insectoid|avian|ethereal|heavy-armored> --variants 2 --compact`** to generate a complete 7-slot organic A/B WAV suite + valid `sounds.txt` in one command!
   - **Clean, Restrained Rain World Audio Mixing (Anti-Clutter Law):** Vanilla Rain World creatures are quiet when stalking. Always enforce: a **global vocalization lock** (`_vocalSfxCooldown` `>= 40–55` ticks so `Stalk`/`Hiss`/`Lunge`/`Bite`/`Hurt` never stack), rare quiet idle breath (`440–720` ticks, `vol ~0.26`), speed-gated throttled steps (`>= 18–26` ticks, `speed > 1.8f`, `vol ~0.20–0.38`), restrained aggro hiss (`>= 200` ticks), no lunge SFX on ordinary hops, no double hurt SFX when armor deflects a spear, and balanced `sounds.txt` (`vol=0.30..0.56`, `rangeFac=0.70..0.90`).
7. **Zero-MipMap + `Clamp` Texture Loading (Preventing Black Borders Under Full-Room Zoom Mods like `SBCameraScroll`):**
   - `Futile.atlasManager.LoadImage(...)` calls `AssetManager.SafeWWWLoadTexture(..., clampWrapMode: false, crispPixels: true)`, leaving `TextureWrapMode.Repeat` and Unity's default `mipChain: true`. When a zoom mod (`SBCameraScroll`) zooms out, the GPU switches to Mip 1/2, averaging `(0,0,0,0)` transparent pixels and wrapping quad edges into a **visible black halo/box border**!
   - **Mandatory 3-layer fix** *(built into all 3 Studio codegen templates; ALWAYS preserve in bespoke C#)*:
     1. Load custom PNGs into `new Texture2D(1, 1, TextureFormat.ARGB32, mipChain: false)` via `AssetManager.SafeWWWLoadTexture(ref tex, "file:///" + pngPath, clampWrapMode: true, crispPixels: true)` + `tex.filterMode = FilterMode.Point; tex.wrapMode = TextureWrapMode.Clamp; tex.anisoLevel = 0;` → `Futile.atlasManager.LoadAtlasFromTexture(atlasPath, tex, textureFromAsset: false)`.
     2. Run **Alpha-Zero RGB Color Dilation** (8–10 passes) on every custom PNG so zero `alpha == 0` pixels carry pure black `(0,0,0)` RGB.
     3. Strip harsh `1px` pure-black outer "sticker outlines" around bright white/bone edges (matching vanilla Rain World Vulture Mask / Lizard silhouettes).
8. **Studio-First Generality Rule & Built-In Vanilla Rain World Physics, Combat & Relationships Fidelity (`critobGenerator.ts`):**
   - **Always Design for ALL Creature Archetypes:** Creature Studio serves passive prey, grazers, flyers, swimmers, pack hunters, armored predators, and carryable items — NEVER hardcode assumptions for a single showcase creature!
   - **Optional Combat & Bite Mechanics (`fisobsCreature.combat`):** Toggle `enabled: false` for passive/non-attacking creatures (emits `template.grasps = 0`, `CanAttack = false`, disables bite/grab/hunt-lunge). For predators (`enabled: true`), tune `biteWindupTicks` (jaw telegraph before snap, ~`7–10` ticks), `biteReachBonus` (`0–4 px` realistic contact), `biteCooldownTicks`, `biteDamage`, `biteLethality`, and `heavyPreyEscapeMass` (heavy rivals wrestle free after thrash). Remember Rain World's `AttackResist` breakdown (`Blunt/Stab/Bite`) **multiplies** on top of `Base HP` (`1.0` = neutral).
   Every generated Tier 2 `Critob` ships out of the box with genuine Rain World engine physics & combat mechanics (preserve these patterns when authoring bespoke C# mods):
   - **Native `TailSegment[]` Terrain Physics:** Any creature with `tail` appendages registers `TailSegment[]` in `GraphicsModule.bodyParts` for genuine `PushOutOfTerrain` ledge/pipe draping, floor friction, and water drag (zero wall clipping).
   - **Real Limb Traction & Knock-Off:** Exposes `LimbGripRatio`, `ClimbingGripRatio`, and `PlantedGripPull` from `GraphicsModule` so climbing gravity cancellation & hauling impulses follow actual planted footholds, while heavy spear hits invoke `DetachAllLimbs(...)` to knock wall-climbers off walls.
   - **Bite-Grab-Thrash-Carry + Den-Haul Loop:** Wires `template.grasps = 1`, `Collide` + `Grab()` (using `Vector2.zero` knockback + `CreatureSpasmer` + `ScreenMovement`), `CarryObject()` with counter-gravity wall-hauling and mid-thrash rebite, `LoseAllGrasps()` on heavy spear/rock rescue hits or death, and `IsCarryingPrey` den-haul routing in AI.
   - **Smooth `_turnVisual` + Dynamic Limb Z-Swapping:** Smoothly foreshortens mid-turn while snapping strictly back to `1.0f` resting PPU lock, and swaps near/far limb `FNode` Z-order across the body via `MoveBehindOtherNode` / `MoveInFrontOfOtherNode`.
   - **Personality, Armored Deflection & Micro-FX:** Modulates behavior/voice pitch from `abstractCreature.personality`, deflects frontal spears on armored head/shoulder/ribcage chunks (`damageResist >= 2.5`) with `SoundID.Lizard_Head_Shield_Deflect` + bone `Spark`s while dealing `100%` damage on unarmored hind chunks, and emits `Spark` dust/bite micro-FX.
   - **Head-First Multi-Chunk Ordering, Zero-Spin Flight & 2.5D Legs:** Always place the `head` chunk at **`bodyChunks[0]`** so `PathFinder.FollowPath` (with 3–5 step lookahead) steers from the front. For flyers (`canFly = true`), cancel gravity cleanly across **all** chunks and NEVER apply rigid `-FacingDir` spine-yank torque (causes perpetual spinning). In 2.5D side-view, NEVER draw symmetrical dorsal "butterfly" legs sticking upward — far-side (`Side < 0`) legs hang **downward beneath the belly**, rendered darker & behind the torso in alternating diagonal/tripod gait.
   - **`bodySize` vs Visual/Hitbox Scale:** `template.bodySize` does **NOT** change visual sprite size or physics hitbox (`BodyChunk.rad`, `BodyChunkConnection` distances, PNG dimensions, and `rigScale` do!). `bodySize` only drives Rain World shortcut squeeze (`BigCreatureShortCutSqueeze`) and how other creatures' AI / Pole Plants / Monster Kelp / Leeches weigh the creature.
   - **1-Way vs 2-Way Fisobs Relationships & AI Coverage:** `r.Attacks(Other)` is **1-way** (`self → other`); for guaranteed mutual fights use symmetric `AgressiveRival` (`r.Rivals(...)`) or add an explicit **Incoming** `AttackedBy` (`other → self`). Always register `RelationshipTracker(this, tracker)` in custom AI and handle `Eats`/`Attacks`/`Antagonizes`/`AgressiveRival` (hunt/bite) plus `Afraid`/`StayOutOfWay` (flee / close-range keep-away).

---

## 4. Skeleton Rigs, Unified 1:1 `rigScale` & Modular Multi-Part Sprites

### 6 Skeleton Rig & Movement Archetypes (`anatomy.locomotionRig`)
Configurable in **Tab 5 (`AI & Behavior`) -> `Skeleton Rig & Movement Archetype`** (with one-click **`Apply Skeleton Body Layout`**) or via `creature-studio-cli patch`:

| `skeletonRig` | Archetype | Kinematics & Usage |
|---|---|---|
| `skullcrawler` | **Skullcrawler** (*2-Forelimb Hauling Serpent*) | Kong-inspired: **ONLY 2 massive clawed forelimbs (ZERO hind legs)** hauling & double-arm bounding while a serpentine hind body + barbed whip-tail slither and thrash |
| `quadruped` | **Quadruped** (*4-Leg Climber / Stalker*) | Classic Rain World 4-leg diagonal trot, wall/pole traction, crouch-coil pounce |
| `hexapod` | **Hexapod** (*6-Leg Tripod Crawler*) | Armored 6-leg alternating tripod gait with heavy wall/ceiling grip |
| `serpent` | **Serpent** (*Limbless Slitherer / Swimmer*) | Zero-leg lateral S-wave locomotion across floors, pipes, and water |
| `biped` | **Biped** (*2-Leg Strider / Leaper*) | Upright high-clearance 2-leg stride + springy vertical leaps |
| `flier` | **Flier** (*Winged Glider / Swooper*) | Auto-syncs `canFly` + `FlierPather` (`CicadaPather`) for `SkyHighway` flight & dive swoops |

- **Unified 1:1 `In-Game Scale (rigScale)` (`0.5×–3.0×`) & Tuning Sliders:**
  - `rigScale` scales **1:1 identically** in **`In-Game Render`** (`1× Native` = exact `1366×768` Rain World gameplay pixel size vs Survivor Slugcat — zero zoom illusion!) AND in generated Rain World C# (`critobGenerator.ts` scales `BodyChunks` radii/offsets, `BodyChunkConnection` distances, appendages, `bodyAtlas`, and `mass * rigScale^1.35`).
  - Locomotion tuning fields on `anatomy.locomotionRig`: `strideReach` (`Stride / Arm Reach`), `bodyUndulation` (`Serpentine Undulation`), `lungePower` (`Lunge / Vault Power`), `climbGrip` (`Wall / Pole Climb Grip`), and `jawSnapOnHunt` (`Wide-Jaw Snap on Hunt`).
  ```powershell
  node apps/creature-studio/bin/creature-studio-cli.js patch <id> `
    --set anatomy.locomotionRig.skeletonRig=skullcrawler `
    --set anatomy.locomotionRig.rigScale=1.0 `
    --set fisobsCreature.combat.enabled=true `
    --set fisobsCreature.combat.biteWindupTicks=9 `
    --set fisobsCreature.combat.biteReachBonus=2 `
    --set fisobsCreature.combat.biteDamage=1.65 `
    --set fisobsCreature.combat.heavyPreyEscapeMass=2.4 --compact
  # For passive / non-attacking creatures (prey, grazers, ambient fliers):
  node apps/creature-studio/bin/creature-studio-cli.js patch <id> --set fisobsCreature.combat.enabled=false --compact
  ```

### Mandatory Rain World PPU Law (`20 px/tile = 1.0 px/unit`)
Every Rain World tile is strictly **`20×20` native pixels** (`RAIN_WORLD_PPU = 20`, vanilla benchmarks: `LanternMouse` `20px`, `Slugcat` `38px`, `CicadaA` `48px`, `PinkLizard` `130px`, `GreenLizard` `165px`, `RedLizard` `195px`, `Vulture` `280px`). Mismatched pixel densities ("mixels") immediately break immersion next to vanilla actors — enforce these 4 rules on EVERY sprite-bearing creature:

1. **Strict `1×1` Art Pixels & `1.0` Runtime Scale:** Every custom PNG sprite MUST have **`detectedArtPixelSize = 1.0`** (`ok` band `<= 1.32`) — **NO chunky `2×2` fake-pixels, NO fat `2–3px` cartoon outlines** (use sleek `0–1px` dark Rain World silhouette edges with zero semi-transparent fringe halos) — and render in C# & `In-Game Render` at **strict `FSprite.scale = 1.0`** (`anatomy.locomotionRig.ppuLock: true`, default ON; codegen emits `PPU_SCALE_DRIFT` when scaled away from `1.0`).
2. **Pre-Bake Multi-Size Modular Parts (Never Fractionally Scale 1 PNG):** When a creature uses graduated modular parts (e.g., 4 overlapping dorsal carapace plates), **pre-bake each size as its own native `1.0×` PPU PNG** and register them in `anatomy.modularSprites.carapacePlateFiles: ["<Name>Plate1.png", "<Name>Plate2.png", "<Name>Plate3.png", "<Name>Plate4.png"]` rather than drawing 1 PNG at `0.80× / 1.14×`!
3. **Biome Palette Atmospheric Harmony:** Always blend light/bone/ivory sprite highlights subtly with **`RoomPalette.fogColor` (`~18–22%`) + `palette.blackColor` (`~12–14%`)** (and ground matte dark limbs deeply into `palette.blackColor`) so custom PNGs harmonize naturally across Outskirts, Industrial, Shaded Citadel, and Five Pebbles instead of floating like bright stickers.
4. **Always Audit PPU Before Shipping:** Run the built-in PPU guard on every sprite-bearing project before build/deploy (and normalize if any sprite reports `warn` or `mismatch`):
   ```powershell
   node apps/creature-studio/bin/creature-studio-cli.js ppu <id> --compact
   # If any sprite is off-PPU, auto-normalize to strict 1:1 (20 px/tile):
   node apps/creature-studio/bin/creature-studio-cli.js ppu <id> --normalize --compact
   ```

### Modular Multi-Part Sprites, Train-Lizard Body Slicing & Custom C# Source Lock
- Configure `anatomy.modularSprites`: `{ enabled, headClosedFile, headOpenFile, carapacePlateFile, carapacePlateFiles, clawFootFile, tailTipFile, plateCount }`.
- **Train-Lizard / Centipede Articulated Body & Tail Slicing (Best Practice for Detailed Pixel-Art Bodies):**
  - Never slap 1 rigid PNG across a creature's whole body (cannot flex 90° around corners/pipes), and **never leave a long bare procedural noodle** between a pixel-art torso and a pixel-art tail tip!
  - **Unified Native Grid Law:** Detect ONE shared native art-pixel pitch (e.g. `5.72–5.75 px` via FFT/gradient autocorrelation) across ALL concept sheets (head, torso, limbs, tail) BEFORE extracting — never extract head/claws at a larger scale than the torso (causes bobblehead mismatch!).
  - **Tooth-Valley Perpendicular Slicing:** From an uncut torso PNG, trace the smooth spine centerline, place cuts perpendicular to the spine strictly in the dark valleys **between** dorsal teeth/spines (`0` chopped or duplicated teeth), and extend ONLY the dark lower flesh by `+4–5 px` rounded ball-and-socket overlap (`Body0..4.png`). Slice the tail the same way (`Tail0..1.png`) mounted on **2–3 short `TailSegment[]` nodes** immediately behind the rear chunk!
  - **1-to-1 Chunk Mapping + Dedicated Neck Joint:** Set each `BodyChunkConnection` length to its exact slice chord length (`spanPx`), give the skull its own **Neck Joint** (`Head [0]` ↔ `Neck [1]`, `~14 px` bridged by a slim dark inner `TriangleMesh` core so nodding/roaring never detaches from `Body0`), and compensate each slice's built-in rest angle (`restCanvasDeg`: `-restDeg` facing right, `+restDeg` when vertically flipped `scaleY = -1`) at strict `FSprite.scale = 1.0f`.
- **Extraction & QA (`pixelcore`):** Extract clean transparent `1.0` PPU PNG parts (matched eye-locked closed/open head pivots, Alpha-Zero RGB dilated, outer bone black sticker outline stripped) and verify with `pixelcore`'s `look.mjs --dark` (`isolated <= 2.5%`, `saturatedHot = 0%`) + `creature-studio-cli ppu <id> --compact` (`overallStatus: ok`, `artPx = 1.0`, `effPpu = 20`).
- **Asset placement:** Sync extracted PNGs to BOTH `apps/creature-studio/data/projects/<id>/sprites/` (loaded by `In-Game Render`) AND `apps/creature-studio/workspace-mods/<modId>/mod/atlases/` (plus `mod/icon_<EntityId>.png` & `mod/thumbnail.png`).
- **ALWAYS Enable `Custom C# Source Lock` + Opt-In `<STUDIO:...>` Smart-Sync for Bespoke Mods:**
  - Before editing custom C# in `workspace-mods/<modId>/src/`, lock the project (`lock <id> --on --compact`) so Studio never clobbers bespoke `.cs`/`.csproj`/`modinfo.json` files.
  - Keep opt-in marker blocks in bespoke C# so UI edits in **`Stats & Formula`** and **`Relationships`** still auto-sync on every `Build` / `Update Mod` even while locked:
    - `// <STUDIO:RELATIONSHIPS>` ... `// </STUDIO:RELATIONSHIPS>` (in `*Critob.cs`)
    - `// <STUDIO:ATTACK_RESIST>` ... `// </STUDIO:ATTACK_RESIST>` (in `*Critob.cs`)
    - `// <STUDIO:TEMPLATE_STATS>` ... `// </STUDIO:TEMPLATE_STATS>` (in `*Critob.cs`, incl. `template.grasps`)
    - `// <STUDIO:COMBAT>` ... `// </STUDIO:COMBAT>` (in `<Class>.cs`, incl. `CanAttack`, wind-up, reach, damage, escape mass)
  ```powershell
  node apps/creature-studio/bin/creature-studio-cli.js lock <id> --on --compact
  # Once locked, build & 1-click deploy preserve src/*.cs while still syncing sprites & all 4 <STUDIO:*> blocks:
  node apps/creature-studio/bin/creature-studio-cli.js build <id> --compact
  ```
  *(If you leave `customSourceLock` OFF, `generate --save-source` / `build` WILL overwrite `workspace-mods/<modId>/src/` from `project.json`!)*

---

## 5. Rain World Creature Aesthetic & Visual Craft Rules

Lessons codified from building **Noctilume Weaver**, **Chalkjaw (Apex Skullcrawler, `1.0` PPU)**, and Creature Studio's hard-edge pixel-native renderer:

1. **Sculpt Organic Multi-Chunk Silhouettes (Never Boxy 1-Chunk Blobs):**
   - Compose **5–7 tapered chunks** in a flowing S-curve facing right around `(0, 0)` (e.g. `head` → `neck`/`shoulders` → `thorax`/`mid-spine` → `abdomen`/`lower-spine` → `tail-base`, plus optional tethered `core` lure on `Pull` link) with gradual `radius` and `mass` tapering (`1 RW Tile = 20px`).
   - Match appendages to the chosen `skeletonRig` (`skullcrawler` = ONLY 1 pair of muscular `fore-arms` with zero hind legs + `2–3` seg sliced pixel-art tail or `6–10` seg procedural `TailSegment[]`; `flier` = 5–7 seg symmetrical `wing` + `fin`/`horn`/`antenna`) so the silhouette reads cleanly at 1:1 scale next to Survivor Slugcat (`~38px`) and Pink Lizard (`~128px`).
2. **Test Palette & Room Contrast Against Real Drizzle Rooms:**
   - Check available rooms/palettes via `assets rooms --compact` and `assets palettes --compact`.
   - Best visual benchmarks: **`Shaded Great Hall` (`sh_bigroom`, `Pal #12`)** for bioluminescent / dark-zone creatures, **`Shaded Planters` (`sh_planters`, `Pal #8`)**, **`Industrial Stovepipes` (`hi_stovepipes`, `Pal #5`)**, and **`Outskirts Platforms` (`platforms`, `Pal #0`)** for daylight readability.
   - **Beware Rain World's 4 pitch-black fade-target palettes (`-1`, `10`, `17`, `31`)**: their depth columns `0..29` are `<= #020202`! Do not set `room-palette` to `10` as a default static room showcase; use `12` (`Shaded Great Hall`) or `8` (`Shaded Planters`) instead.
3. **Always Ship Crisp `1.0` PPU Pixel-Art Sprites:**
   - Run `sprite <id> gen-icon --size 32` (or upload a hand-crafted `32×32` PNG via `sprite <id> upload --slot sandboxIcon --file ...`) so `mod/icon_<EntityId>.png` and `mod/thumbnail.png` are never missing in Sandbox.
   - For single-PNG custom overlays (`Kiwis_Creatures` style), upload to `--slot bodyAtlas --element atlases/<Name>` so export writes `mod/atlases/<Name>.png` matching `Futile.atlasManager.LoadImage("atlases/<Name>")`, then run `ppu <id> --compact` to confirm `1:1 PPU OK`.
4. **Verify in the `In-Game Render` Tab (Visually Inspect Both Directions Before Shipping!):**
   - Check **`1× Native`** first to verify TRUE `1366×768` Rain World gameplay size vs **`Slugcat Scale (1:1)`** and **`Pink Lizard Scale (1:1)`** (no zoom illusion!), then inspect **`2× Crisp`** / **`3× Close-Up`** with **`PPU Lock (Strict 1:1)`** ON and **`1px RW Texel Grid`** toggled across **`Idle` / `Move` / `Hunt`** (both facing right AND facing left to catch mirrored rotation bugs!), **`Room Darkness`** presets (`Day 0%` / `Shaded 65%` / `Pitch Black 90%`), **`LightSource Glow`**, and **`Skeleton & Scale`**.
   - **Isolated Headless Visual QA:** When the user's live server is running on `:4176`, NEVER kill `:4176` — spin up an isolated temp server (`CREATURE_STUDIO_PORT=4178 node dist/server/server/index.js`), capture `1440×900` screenshots via Edge CDP (`msedge.exe --headless=new --remote-debugging-port=...`), visually inspect with `read_file`, then stop the temp process and clean `.tmp-edge-*`.
   - *Honest boundary:* `In-Game Render` gives ~90–95% visual fidelity; real Unity physics, AI pathing, room-zoom (`SBCameraScroll`) rendering, and Shelter save/load must still be verified in Rain World's Arena Sandbox.

---

## 6. Mandatory Human-in-the-Loop Co-Editing & Safe Deploy Protocol

1. **Inspect BEFORE modifying** (never clobber user browser edits):
   ```powershell
   node apps/creature-studio/bin/creature-studio-cli.js status --compact
   node apps/creature-studio/bin/creature-studio-cli.js inspect <id> --compact
   ```
2. **Apply incremental mutations** (`patch`, `anatomy`, `relations`, `sprite`) rather than deleting/recreating projects. Remind the user to press `F5` in their browser if Creature Studio is open.
3. **Protect bespoke C# with `Custom C# Source Lock`:** Check `[LOCKED]` in `status --compact` (or run `lock <id> --on --compact` before writing custom C# in `workspace-mods/<modId>/src/`). When locked, `build <id>` compiles bespoke C# directly without clobbering `src/` or custom `mod/atlases/*.png`.
4. **PPU-audit & compile-verify BEFORE proposing deploy:**
   ```powershell
   node apps/creature-studio/bin/creature-studio-cli.js ppu <id> --compact
   node apps/creature-studio/bin/creature-studio-cli.js build <id> --compact
   ```
   Confirm PPU is `ok` (or explain any intentional exception), `build` returns `ok: true` with `0` MSBuild errors, and a compiled `.dll` path exists before asking the user whether to deploy.
5. **NEVER run `deploy <id> --yes` without explicit user permission:**
   - Deployment writes ONLY into `Rain World\RainWorld_Data\StreamingAssets\mods\<modId>\`, strictly blocks `PROTECTED_DEPLOY_MOD_IDS` (`watcher`, `moreslugcats`, `rwremix`, `jollycoop`, `expedition`, `devtools`, `fisobs`), and returns **HTTP `409`** if Rain World is currently open and locking the `.dll` (remind the user to close Rain World before updating!). Never touch `Rain World/` core files, `rained/`, `apps/arena-studio/`, or reference workshop mods.
6. **Post-Deploy UAT Loop:**
   - Ask the user to enable their mod (plus **`Fisobs`** for Tiers 2–3) in **Remix**, click **Apply**, and test in **Arena → Sandbox**.
   - Triage logs and record UAT verification:
     ```powershell
     node apps/creature-studio/bin/creature-studio-cli.js logs --mod-id <modId> --errors-only --compact
     node apps/creature-studio/bin/creature-studio-cli.js uat <id> show --compact
     node apps/creature-studio/bin/creature-studio-cli.js uat <id> set --item build-clean --status pass --note "0 errors" --compact
     ```
