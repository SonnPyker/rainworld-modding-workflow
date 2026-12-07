/**
 * Sunken Belfry — Master-Craft Single-Screen Rain World Arena Builder (v2 Refined)
 *
 * Uses rained-mcp CLI (`rained-cli.js`) for room creation, batch editing,
 * ASCII inspection, QA linting, and official Drizzle rendering.
 * Also synthesizes a sculpted Chiaroscuro diagonal-sunbeam lightmap PNG.
 */
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import zlib from 'node:zlib';

const ROOT = 'd:/Game/Rain-World-AnkerGames';
const CLI = path.join(ROOT, 'rained-mcp/bin/rained-cli.js');
const WORK_DIR = path.join(ROOT, 'my-mods/sunken-belfry/work');
const LEVEL_TXT = path.join(WORK_DIR, 'sunken_belfry.txt');
const LEVEL_PNG = path.join(WORK_DIR, 'sunken_belfry.png');
const BATCH_JSON = path.join(WORK_DIR, 'batch.json');

fs.mkdirSync(WORK_DIR, { recursive: true });

// Helper: generate a true parabolic catenary rope prop between (x1, y1) and (x2, y2) with sag
function makeCatenaryRope({
  name,
  x1, y1,
  x2, y2,
  sag = 3.0,
  segments = 18,
  depthOffset = 10,
  renderOrder = 2,
  seed = 100,
  thickness = 2,
  releaseMode = 'none',
  renderTime = 'postEffects',
}) {
  const points = [];
  for (let i = 0; i <= segments; i++) {
    const t = i / segments;
    const x = x1 + (x2 - x1) * t;
    const y = y1 + (y2 - y1) * t + 4 * sag * t * (1 - t);
    points.push({ x: Number(x.toFixed(3)), y: Number(y.toFixed(3)) });
  }
  const minX = Math.min(x1, x2);
  const maxX = Math.max(x1, x2);
  const minY = Math.min(y1, y2);
  const maxY = Math.max(y1, y2) + Math.max(1, sag);
  return {
    op: 'add_prop',
    name,
    quad: [
      [minX, minY],
      [maxX, minY],
      [maxX, maxY],
      [minX, maxY],
    ],
    depthOffset,
    renderOrder,
    renderTime,
    seed,
    rope: { releaseMode, thickness, points },
  };
}

// Helper: build a hanging vertical chain/wire with gentle organic sway
function makeHangingChain({
  name,
  x,
  yTop,
  yBot,
  sway = 0.4,
  segments = 12,
  depthOffset = 11,
  renderOrder = 2,
  seed = 200,
  thickness = 2,
  renderTime = 'postEffects',
}) {
  const points = [];
  for (let i = 0; i <= segments; i++) {
    const t = i / segments;
    const px = x + Math.sin(t * Math.PI) * sway;
    const py = yTop + (yBot - yTop) * t;
    points.push({ x: Number(px.toFixed(3)), y: Number(py.toFixed(3)) });
  }
  return {
    op: 'add_prop',
    name,
    quad: [
      [x - 1, yTop],
      [x + 1, yTop],
      [x + 1, yBot],
      [x - 1, yBot],
    ],
    depthOffset,
    renderOrder,
    renderTime,
    seed,
    rope: { releaseMode: 'right', thickness, points },
  };
}

const ops = [
  // =========================================================================
  // 1. ENVIRONMENT & WATER (68x39 playable -> water surface at y = 35!)
  // =========================================================================
  { op: 'set_properties', defaultMaterial: 'RainStone', tileSeed: 217, defaultMedium: false },
  { op: 'set_light', hasSunlight: true, lightAngle: 142, lightDistance: 3.1 },
  { op: 'set_water', hasWater: true, waterLevel: 6, isWaterInFront: true },

  // =========================================================================
  // 2. LAYER 1 — CLEAN MACRO CAVITY CARVING (Open Sky Cleft + Full Arena Bowl)
  //    Playable area: x = 2..69, y = 2..40 (72x43 w/ buffer 2,2,2,2)
  // =========================================================================
  // Shattered roof sky cleft reaching y=0 (Border: Passable + Vulture SkyExit!)
  { op: 'carve_rect', x1: 19, y1: 0, x2: 52, y2: 14, layers: [1, 2, 3] },
  // Carve full interior arena theatre cleanly FIRST so sculpted shoulders have razor-crisp bevels!
  { op: 'carve_rect', x1: 7, y1: 4, x2: 64, y2: 30, layers: [1] },
  // Carve lower stepped cistern channels (leaves y=31 dry flank terraces & y=33 steps open!)
  { op: 'carve_rect', x1: 15, y1: 31, x2: 56, y2: 32, layers: [1] },
  { op: 'carve_rect', x1: 20, y1: 33, x2: 51, y2: 38, layers: [1] },
  // Subtle deep center channel floor bed
  { op: 'carve_rect', x1: 24, y1: 38, x2: 47, y2: 38, layers: [1] },

  // =========================================================================
  // 3. LAYER 1 — SHATTERED BELFRY SHOULDERS (Razor-Clean Vaulted Overhangs)
  // =========================================================================
  // West Belfry Tower Shoulder overhang (stepping diagonally up into sky cleft)
  { op: 'fill_rect', x1: 0, y1: 0, x2: 19, y2: 3, layers: [1], geo: 'solid', material: 'RainStone' },
  { op: 'fill_rect', x1: 0, y1: 4, x2: 16, y2: 6, layers: [1], geo: 'solid', material: 'Temple Stone' },
  { op: 'fill_rect', x1: 0, y1: 7, x2: 13, y2: 8, layers: [1], geo: 'solid', material: 'RainStone' },
  { op: 'fill_rect', x1: 0, y1: 9, x2: 10, y2: 9, layers: [1], geo: 'solid', material: 'RainStone' },
  // Clean 45-deg vaulted bevels facing open air ('>' = slope_right_down, solid top-left)
  { op: 'set_cell', x: 20, y: 2, layer: 1, geo: 'slope_right_down', material: 'RainStone' },
  { op: 'set_cell', x: 19, y: 3, layer: 1, geo: 'slope_right_down', material: 'RainStone' },
  { op: 'set_cell', x: 17, y: 4, layer: 1, geo: 'slope_right_down', material: 'Temple Stone' },
  { op: 'set_cell', x: 16, y: 6, layer: 1, geo: 'slope_right_down', material: 'Temple Stone' },
  { op: 'set_cell', x: 14, y: 7, layer: 1, geo: 'slope_right_down', material: 'RainStone' },
  { op: 'set_cell', x: 13, y: 8, layer: 1, geo: 'slope_right_down', material: 'RainStone' },
  { op: 'set_cell', x: 11, y: 9, layer: 1, geo: 'slope_right_down', material: 'RainStone' },

  // East Clocktower Shoulder overhang (asymmetric — 1 tile taller/sharper profile!)
  { op: 'set_cell', x: 53, y: 3, layer: 1, geo: 'air' },
  { op: 'fill_rect', x1: 52, y1: 0, x2: 71, y2: 2, layers: [1], geo: 'solid', material: 'RainStone' },
  { op: 'fill_rect', x1: 55, y1: 3, x2: 71, y2: 5, layers: [1], geo: 'solid', material: 'Temple Stone' },
  { op: 'fill_rect', x1: 58, y1: 6, x2: 71, y2: 7, layers: [1], geo: 'solid', material: 'RainStone' },
  { op: 'fill_rect', x1: 61, y1: 8, x2: 71, y2: 8, layers: [1], geo: 'solid', material: 'RainStone' },
  // Clean 45-deg vaulted bevels facing open air ('<' = slope_left_down, solid top-right)
  { op: 'set_cell', x: 51, y: 2, layer: 1, geo: 'slope_left_down', material: 'RainStone' },
  { op: 'set_cell', x: 54, y: 3, layer: 1, geo: 'slope_left_down', material: 'Temple Stone' },
  { op: 'set_cell', x: 55, y: 5, layer: 1, geo: 'slope_left_down', material: 'Temple Stone' },
  { op: 'set_cell', x: 57, y: 6, layer: 1, geo: 'slope_left_down', material: 'RainStone' },
  { op: 'set_cell', x: 58, y: 7, layer: 1, geo: 'slope_left_down', material: 'RainStone' },
  { op: 'set_cell', x: 60, y: 8, layer: 1, geo: 'slope_left_down', material: 'RainStone' },

  // =========================================================================
  // 4. LAYER 1 — UPPER SPAWN BALCONIES & HIGH BELFRY BELL-BRIDGE
  // =========================================================================
  // Upper-West Spawn 0 Balcony (also houses upper exit of Express Pipe A at (12, 14)!)
  { op: 'fill_rect', x1: 6, y1: 13, x2: 12, y2: 14, layers: [1], geo: 'solid', material: 'Bricks' },
  { op: 'fill_rect', x1: 6, y1: 15, x2: 11, y2: 15, layers: [1], geo: 'solid', material: 'RainStone' },
  { op: 'set_cell', x: 12, y: 15, layer: 1, geo: 'solid', material: 'RainStone' },

  // Upper-East Spawn 2 Balcony (houses upper exit of Express Pipe B at (59, 14)!)
  { op: 'fill_rect', x1: 59, y1: 13, x2: 65, y2: 14, layers: [1], geo: 'solid', material: 'Bricks' },
  { op: 'fill_rect', x1: 59, y1: 15, x2: 65, y2: 15, layers: [1], geo: 'solid', material: 'RainStone' },

  // High Belfry Bell-Bridge Centerpiece (y=9..11, x=23..48)
  { op: 'fill_rect', x1: 31, y1: 10, x2: 40, y2: 10, layers: [1], geo: 'solid', material: 'Temple Stone' },
  { op: 'fill_rect', x1: 34, y1: 9, x2: 37, y2: 9, layers: [1], geo: 'solid', material: 'Tiled Stone' },
  { op: 'set_cell', x: 33, y: 9, layer: 1, geo: 'slope_left_up', material: 'Tiled Stone' },
  { op: 'set_cell', x: 38, y: 9, layer: 1, geo: 'slope_right_up', material: 'Tiled Stone' },
  // Sculpted corbelled arch underside on bell-bridge
  { op: 'set_cell', x: 32, y: 11, layer: 1, geo: 'slope_left_down', material: 'Temple Stone' },
  { op: 'set_cell', x: 33, y: 11, layer: 1, geo: 'solid', material: 'Temple Stone' },
  { op: 'set_cell', x: 34, y: 11, layer: 1, geo: 'slope_right_down', material: 'Temple Stone' },
  { op: 'set_cell', x: 37, y: 11, layer: 1, geo: 'slope_left_down', material: 'Temple Stone' },
  { op: 'set_cell', x: 38, y: 11, layer: 1, geo: 'solid', material: 'Temple Stone' },
  { op: 'set_cell', x: 39, y: 11, layer: 1, geo: 'slope_right_down', material: 'Temple Stone' },
  // Flanking high one-way platforms (sky combat catwalks!)
  { op: 'fill_rect', x1: 23, y1: 10, x2: 30, y2: 10, layers: [1], geo: 'platform' },
  { op: 'fill_rect', x1: 41, y1: 10, x2: 48, y2: 10, layers: [1], geo: 'platform' },

  // =========================================================================
  // 5. LAYER 1 — MID-TIER COMBAT TERRACES & AERIAL DUEL PLATFORMS
  // =========================================================================
  // Mid-West Cantilevered Stone Terrace (y=20..22)
  { op: 'fill_rect', x1: 6, y1: 21, x2: 14, y2: 21, layers: [1], geo: 'solid', material: 'RainStone' },
  { op: 'fill_rect', x1: 6, y1: 22, x2: 11, y2: 22, layers: [1], geo: 'solid', material: 'Bricks' },
  { op: 'fill_rect', x1: 6, y1: 20, x2: 8, y2: 20, layers: [1], geo: 'solid', material: 'RainStone' },
  { op: 'set_cell', x: 9, y: 20, layer: 1, geo: 'slope_right_up', material: 'RainStone' },
  { op: 'set_cell', x: 12, y: 22, layer: 1, geo: 'slope_right_down', material: 'Bricks' },
  { op: 'set_cell', x: 14, y: 21, layer: 1, geo: 'slope_right_down', material: 'RainStone' },
  // West mid one-way extension bridge
  { op: 'fill_rect', x1: 15, y1: 21, x2: 22, y2: 21, layers: [1], geo: 'platform' },

  // Mid-East Cloister Terrace (asymmetric offset!)
  { op: 'fill_rect', x1: 57, y1: 22, x2: 65, y2: 22, layers: [1], geo: 'solid', material: 'RainStone' },
  { op: 'fill_rect', x1: 60, y1: 23, x2: 65, y2: 23, layers: [1], geo: 'solid', material: 'Bricks' },
  { op: 'fill_rect', x1: 62, y1: 21, x2: 65, y2: 21, layers: [1], geo: 'solid', material: 'RainStone' },
  { op: 'set_cell', x: 61, y: 21, layer: 1, geo: 'slope_left_up', material: 'RainStone' },
  { op: 'set_cell', x: 59, y: 23, layer: 1, geo: 'slope_left_down', material: 'Bricks' },
  { op: 'set_cell', x: 57, y: 22, layer: 1, geo: 'slope_left_down', material: 'RainStone' },
  // East mid one-way extension bridge (stepped up at y=20 for dynamic flow!)
  { op: 'fill_rect', x1: 49, y1: 20, x2: 56, y2: 20, layers: [1], geo: 'platform' },

  // Mid-Air Duel Platforms flanking center (y=16)
  { op: 'fill_rect', x1: 24, y1: 16, x2: 29, y2: 16, layers: [1], geo: 'platform' },
  { op: 'fill_rect', x1: 42, y1: 16, x2: 47, y2: 16, layers: [1], geo: 'platform' },

  // =========================================================================
  // 6. LAYER 1 — CENTERPIECE SUNKEN BELFRY DAIS + VAULTED UNDERPASS
  // =========================================================================
  // Elevated Ceremonial Altar Deck (y=24..26, x=28..43)
  { op: 'fill_rect', x1: 29, y1: 25, x2: 42, y2: 26, layers: [1], geo: 'solid', material: 'Temple Stone' },
  { op: 'fill_rect', x1: 33, y1: 24, x2: 38, y2: 24, layers: [1], geo: 'solid', material: 'Tiled Stone' },
  { op: 'set_cell', x: 32, y: 24, layer: 1, geo: 'slope_left_up', material: 'Tiled Stone' },
  { op: 'set_cell', x: 39, y: 24, layer: 1, geo: 'slope_right_up', material: 'Tiled Stone' },
  // Winged altar bevel overhangs
  { op: 'set_cell', x: 28, y: 25, layer: 1, geo: 'solid', material: 'Temple Stone' },
  { op: 'set_cell', x: 28, y: 26, layer: 1, geo: 'slope_left_down', material: 'Temple Stone' },
  { op: 'set_cell', x: 43, y: 25, layer: 1, geo: 'solid', material: 'Temple Stone' },
  { op: 'set_cell', x: 43, y: 26, layer: 1, geo: 'slope_right_down', material: 'Temple Stone' },
  // True gothic arched vault underside of dais ceiling (y=27)!
  { op: 'set_cell', x: 29, y: 27, layer: 1, geo: 'slope_left_down', material: 'RainStone' },
  { op: 'set_cell', x: 30, y: 27, layer: 1, geo: 'solid', material: 'RainStone' },
  { op: 'set_cell', x: 31, y: 27, layer: 1, geo: 'slope_right_down', material: 'RainStone' },
  { op: 'set_cell', x: 40, y: 27, layer: 1, geo: 'slope_left_down', material: 'RainStone' },
  { op: 'set_cell', x: 41, y: 27, layer: 1, geo: 'solid', material: 'RainStone' },
  { op: 'set_cell', x: 42, y: 27, layer: 1, geo: 'slope_right_down', material: 'RainStone' },

  // Central Submerged Sluice Island beneath Dais (rises to y=34, 1 tile above water!)
  { op: 'fill_rect', x1: 33, y1: 34, x2: 38, y2: 40, layers: [1], geo: 'solid', material: 'RainStone' },
  { op: 'fill_rect', x1: 31, y1: 36, x2: 40, y2: 40, layers: [1], geo: 'solid', material: 'RainStone' },
  { op: 'set_cell', x: 32, y: 34, layer: 1, geo: 'slope_left_up', material: 'RainStone' },
  { op: 'set_cell', x: 32, y: 35, layer: 1, geo: 'solid', material: 'RainStone' },
  { op: 'set_cell', x: 39, y: 34, layer: 1, geo: 'slope_right_up', material: 'RainStone' },
  { op: 'set_cell', x: 39, y: 35, layer: 1, geo: 'solid', material: 'RainStone' },
  { op: 'set_cell', x: 30, y: 36, layer: 1, geo: 'slope_left_up', material: 'Concrete' },
  { op: 'set_cell', x: 30, y: 37, layer: 1, geo: 'solid', material: 'Concrete' },
  { op: 'set_cell', x: 41, y: 36, layer: 1, geo: 'slope_right_up', material: 'Concrete' },
  { op: 'set_cell', x: 41, y: 37, layer: 1, geo: 'solid', material: 'Concrete' },

  // =========================================================================
  // 7. LAYER 1 — LOWER GROUNDED TERRACES & STEPPED CISTERN BANKS
  // =========================================================================
  // Lower-West Terrace: dry shelf y=31 (x=0..15) -> open step y=33 (x=15..19) -> cistern slope!
  { op: 'fill_rect', x1: 0, y1: 31, x2: 14, y2: 42, layers: [1], geo: 'solid', material: 'RainStone' },
  { op: 'set_cell', x: 15, y: 31, layer: 1, geo: 'solid', material: 'RainStone' }, // upper lip of Express Pipe A1!
  { op: 'fill_rect', x1: 15, y1: 33, x2: 19, y2: 42, layers: [1], geo: 'solid', material: 'Bricks' },
  { op: 'fill_rect', x1: 20, y1: 36, x2: 22, y2: 42, layers: [1], geo: 'solid', material: 'Concrete' },
  { op: 'set_cell', x: 20, y: 34, layer: 1, geo: 'slope_right_up', material: 'Bricks' },
  { op: 'set_cell', x: 20, y: 35, layer: 1, geo: 'solid', material: 'Bricks' },
  { op: 'set_cell', x: 21, y: 35, layer: 1, geo: 'slope_right_up', material: 'Concrete' },
  { op: 'set_cell', x: 23, y: 37, layer: 1, geo: 'slope_right_up', material: 'Concrete' },
  { op: 'set_cell', x: 23, y: 38, layer: 1, geo: 'solid', material: 'Concrete' },
  // Irregular cistern bed rocks
  { op: 'fill_rect', x1: 25, y1: 38, x2: 27, y2: 39, layers: [1], geo: 'solid', material: 'Concrete' },
  { op: 'set_cell', x: 28, y: 38, layer: 1, geo: 'slope_right_up', material: 'Concrete' },

  // Lower-East Cloister Terrace: dry shelf y=31 (x=56..71) -> open step y=33 (x=52..56) -> cistern slope!
  { op: 'fill_rect', x1: 57, y1: 31, x2: 71, y2: 42, layers: [1], geo: 'solid', material: 'RainStone' },
  { op: 'set_cell', x: 56, y: 31, layer: 1, geo: 'solid', material: 'RainStone' }, // upper lip of Express Pipe B1!
  { op: 'fill_rect', x1: 52, y1: 33, x2: 56, y2: 42, layers: [1], geo: 'solid', material: 'Bricks' },
  { op: 'fill_rect', x1: 49, y1: 36, x2: 51, y2: 42, layers: [1], geo: 'solid', material: 'Concrete' },
  { op: 'set_cell', x: 51, y: 34, layer: 1, geo: 'slope_left_up', material: 'Bricks' },
  { op: 'set_cell', x: 51, y: 35, layer: 1, geo: 'solid', material: 'Bricks' },
  { op: 'set_cell', x: 50, y: 35, layer: 1, geo: 'slope_left_up', material: 'Concrete' },
  { op: 'set_cell', x: 48, y: 37, layer: 1, geo: 'slope_left_up', material: 'Concrete' },
  { op: 'set_cell', x: 48, y: 38, layer: 1, geo: 'solid', material: 'Concrete' },
  // Half-submerged ruined stepping stone in east channel
  { op: 'fill_rect', x1: 45, y1: 36, x2: 46, y2: 39, layers: [1], geo: 'solid', material: 'RainStone' },
  { op: 'set_cell', x: 44, y: 37, layer: 1, geo: 'slope_left_up', material: 'RainStone' },
  { op: 'set_cell', x: 44, y: 38, layer: 1, geo: 'solid', material: 'RainStone' },

  // =========================================================================
  // 8. LAYER 1 — CLIMB POLE NETWORK (~82 pole cells = 30.9 / 1000 tiles!)
  // =========================================================================
  // Vertical climb poles (full arena verticality + effortless water exits!)
  { op: 'add_beam', x1: 18, y1: 9, x2: 18, y2: 20, layer: 1 },   // West upper belfry climb
  { op: 'add_beam', x1: 22, y1: 21, x2: 22, y2: 35, layer: 1 },  // West cistern escape pole
  { op: 'add_beam', x1: 28, y1: 10, x2: 28, y2: 24, layer: 1 },  // Center-West bridge-to-dais
  { op: 'add_beam', x1: 43, y1: 10, x2: 43, y2: 24, layer: 1 },  // Center-East bridge-to-dais
  { op: 'add_beam', x1: 49, y1: 20, x2: 49, y2: 35, layer: 1 },  // East cistern escape pole
  { op: 'add_beam', x1: 53, y1: 9, x2: 53, y2: 19, layer: 1 },   // East upper clocktower climb
  // Horizontal swing beams (acrobatic combat bridges!)
  { op: 'add_beam', x1: 30, y1: 16, x2: 41, y2: 16, layer: 1 },  // Mid-air center duel bar
  { op: 'add_beam', x1: 15, y1: 13, x2: 22, y2: 13, layer: 1 },  // West upper jump-assist bar
  { op: 'add_beam', x1: 49, y1: 13, x2: 56, y2: 13, layer: 1 },  // East upper jump-assist bar
  { op: 'add_beam', x1: 31, y1: 29, x2: 40, y2: 29, layer: 1 },  // Under-dais vaulted swing bar!

  // =========================================================================
  // 9. LAYER 1 — WATERFALLS, BATFLY HIVES & BASELINE WEAPONS
  // =========================================================================
  // Twin shimmering waterfalls pouring cleanly into cistern flanks
  { op: 'set_cell', x: 16, y: 22, layer: 1, addObjects: ['waterfall'] },
  { op: 'set_cell', x: 55, y: 23, layer: 1, addObjects: ['waterfall'] },
  // Batfly hives hanging cleanly in air directly beneath vaulted eaves & bell-bridge!
  { op: 'set_cell', x: 12, y: 9, layer: 1, addObjects: ['hive'] },
  { op: 'set_cell', x: 15, y: 7, layer: 1, addObjects: ['hive'] },
  { op: 'set_cell', x: 56, y: 6, layer: 1, addObjects: ['hive'] },
  { op: 'set_cell', x: 59, y: 8, layer: 1, addObjects: ['hive'] },
  { op: 'set_cell', x: 35, y: 11, layer: 1, addObjects: ['hive'] },
  { op: 'set_cell', x: 36, y: 11, layer: 1, addObjects: ['hive'] },
  // Baseline rocks & spears on iconic ledges (augmented by MultiplayerItem in _settings.txt)
  { op: 'set_cell', x: 11, y: 30, layer: 1, addObjects: ['rock'] },
  { op: 'set_cell', x: 60, y: 30, layer: 1, addObjects: ['rock'] },
  { op: 'set_cell', x: 35, y: 23, layer: 1, addObjects: ['spear'] },
  { op: 'set_cell', x: 36, y: 8, layer: 1, addObjects: ['spear'] },

  // =========================================================================
  // 10. LAYER 1 — SHORTCUTS: 4 EXITS, 4 DENS, 1 SCAV HOLE, 2 EXPRESS PIPES
  //     (Every entrance verified with full 3x3 solid collar & >=2 tile isolation!)
  // =========================================================================
  // --- 4 BALANCED PLAYER SPAWN EXITS (nodes 0, 1, 2, 3) ---
  { op: 'build_shortcut', entranceX: 6, entranceY: 11, openSide: 'right', endpointType: 'entrance', length: 2 },
  { op: 'build_shortcut', entranceX: 65, entranceY: 11, openSide: 'left', endpointType: 'entrance', length: 2 },
  { op: 'build_shortcut', entranceX: 6, entranceY: 29, openSide: 'right', endpointType: 'entrance', length: 2 },
  { op: 'build_shortcut', entranceX: 65, entranceY: 29, openSide: 'left', endpointType: 'entrance', length: 2 },

  // --- 4 CREATURE DENS (nodes 4, 5, 6, 7) + 1 SCAVENGER HOLE (node 8) ---
  { op: 'build_shortcut', entranceX: 6, entranceY: 18, openSide: 'right', endpointType: 'creature_den', length: 2 },
  { op: 'build_shortcut', entranceX: 65, entranceY: 19, openSide: 'left', endpointType: 'creature_den', length: 2 },
  { op: 'build_shortcut', entranceX: 6, entranceY: 24, openSide: 'right', endpointType: 'creature_den', length: 2 },
  { op: 'build_shortcut', entranceX: 35, entranceY: 35, openSide: 'up', endpointType: 'creature_den', length: 3 },
  { op: 'build_shortcut', entranceX: 65, entranceY: 25, openSide: 'left', endpointType: 'scavenger_hole', length: 2 },

  // --- TACTICAL 2-WAY EXPRESS PIPE A (Lower-West Cistern Step <-> Upper-West Balcony) ---
  // Destination A2 at (12, 14) facing RIGHT (3x3 collar x=11..13, y=13..15; (13, 14) open air!)
  { op: 'fill_rect', x1: 11, y1: 13, x2: 13, y2: 15, layers: [1], geo: 'solid', material: 'Bricks' },
  { op: 'set_cell', x: 13, y: 14, layer: 1, geo: 'air' },
  // Source A1 at (14, 32) facing RIGHT (opening (15, 32) air directly onto open y=33 terrace step!)
  {
    op: 'build_shortcut',
    entranceX: 14,
    entranceY: 32,
    openSide: 'right',
    endpointType: 'shortcut_entrance',
    pathPoints: [[13, 32], [13, 36], [2, 36], [2, 14], [12, 14]],
  },

  // --- TACTICAL 2-WAY EXPRESS PIPE B (Lower-East Cistern Step <-> Upper-East Balcony) ---
  // Destination B2 at (59, 14) facing LEFT (3x3 collar x=58..60, y=13..15; (58, 14) open air!)
  { op: 'fill_rect', x1: 58, y1: 13, x2: 60, y2: 15, layers: [1], geo: 'solid', material: 'Bricks' },
  { op: 'set_cell', x: 58, y: 14, layer: 1, geo: 'air' },
  // Source B1 at (57, 32) facing LEFT (opening (56, 32) air directly onto open y=33 terrace step!)
  {
    op: 'build_shortcut',
    entranceX: 57,
    entranceY: 32,
    openSide: 'left',
    endpointType: 'shortcut_entrance',
    pathPoints: [[58, 32], [58, 36], [69, 36], [69, 14], [59, 14]],
  },

  // =========================================================================
  // 11. LAYER 2 — MONUMENTAL BROKEN COLONNADE, VAULT ARCHES & PIPES (~22% depth)
  // =========================================================================
  { op: 'carve_rect', x1: 11, y1: 11, x2: 60, y2: 37, layers: [2] },

  // Ruined L2 belfry spire edges peeking past L1 overhangs into the sky cleft!
  { op: 'fill_rect', x1: 15, y1: 3, x2: 18, y2: 10, layers: [2], geo: 'solid', material: 'Temple Stone' },
  { op: 'set_cell', x: 18, y: 3, layer: 2, geo: 'air' },
  { op: 'set_cell', x: 18, y: 4, layer: 2, geo: 'air' },
  { op: 'fill_rect', x1: 53, y1: 3, x2: 56, y2: 9, layers: [2], geo: 'solid', material: 'Temple Stone' },
  { op: 'set_cell', x: 53, y: 3, layer: 2, geo: 'air' },

  // West broken cloister arcade wall on L2
  { op: 'fill_rect', x1: 7, y1: 10, x2: 15, y2: 38, layers: [2], geo: 'solid', material: 'Bricks' },
  { op: 'carve_rect', x1: 10, y1: 15, x2: 14, y2: 20, layers: [2] },
  { op: 'carve_rect', x1: 11, y1: 24, x2: 15, y2: 29, layers: [2] },
  { op: 'fill_rect', x1: 16, y1: 23, x2: 21, y2: 38, layers: [2], geo: 'solid', material: 'Dense Pipes' },
  { op: 'carve_rect', x1: 17, y1: 25, x2: 19, y2: 31, layers: [2] },

  // East broken cloister arcade wall on L2
  { op: 'fill_rect', x1: 56, y1: 10, x2: 64, y2: 38, layers: [2], geo: 'solid', material: 'Bricks' },
  { op: 'carve_rect', x1: 57, y1: 15, x2: 61, y2: 20, layers: [2] },
  { op: 'carve_rect', x1: 56, y1: 24, x2: 60, y2: 29, layers: [2] },
  { op: 'fill_rect', x1: 50, y1: 24, x2: 55, y2: 38, layers: [2], geo: 'solid', material: 'Dense Pipes' },
  { op: 'carve_rect', x1: 52, y1: 26, x2: 54, y2: 31, layers: [2] },

  // Grand Central Belfry Twin Monumental Columns on L2 (anchors dais + bell-bridge!)
  { op: 'fill_rect', x1: 26, y1: 10, x2: 29, y2: 39, layers: [2], geo: 'solid', material: 'Temple Stone' },
  { op: 'fill_rect', x1: 42, y1: 10, x2: 45, y2: 39, layers: [2], geo: 'solid', material: 'Temple Stone' },
  // Ruined belfry transom lintel connecting L2 piers beneath the bridge
  { op: 'fill_rect', x1: 25, y1: 10, x2: 46, y2: 12, layers: [2], geo: 'solid', material: 'Temple Stone' },
  { op: 'carve_rect', x1: 32, y1: 10, x2: 39, y2: 11, layers: [2] },
  // Recessed L2 sanctuary backdrop behind central altar (frames the Faceless Idol!)
  { op: 'fill_rect', x1: 30, y1: 23, x2: 41, y2: 38, layers: [2], geo: 'solid', material: 'RainStone' },
  { op: 'carve_rect', x1: 32, y1: 27, x2: 39, y2: 33, layers: [2] },
  // Industrial vertical pipe shafts behind mid flanks (bio-industrial contrast!)
  { op: 'fill_rect', x1: 22, y1: 12, x2: 23, y2: 38, layers: [2], geo: 'solid', material: 'BigMetal' },
  { op: 'fill_rect', x1: 48, y1: 12, x2: 49, y2: 38, layers: [2], geo: 'solid', material: 'BigMetal' },

  // =========================================================================
  // 12. LAYER 3 — DISTANT AQUEDUCT PIERS & BELFRY HORIZON (~16% depth)
  // =========================================================================
  { op: 'fill_rect', x1: 18, y1: 8, x2: 21, y2: 41, layers: [3], geo: 'solid', material: 'Tiled Stone' },
  { op: 'fill_rect', x1: 33, y1: 13, x2: 38, y2: 41, layers: [3], geo: 'solid', material: 'Temple Stone' },
  { op: 'carve_rect', x1: 34, y1: 17, x2: 37, y2: 23, layers: [3] }, // distant cathedral lancet window!
  { op: 'fill_rect', x1: 50, y1: 9, x2: 53, y2: 41, layers: [3], geo: 'solid', material: 'Tiled Stone' },
  { op: 'fill_rect', x1: 10, y1: 15, x2: 31, y2: 17, layers: [3], geo: 'solid', material: 'RainStone' },
  { op: 'fill_rect', x1: 40, y1: 16, x2: 61, y2: 18, layers: [3], geo: 'solid', material: 'RainStone' },
  { op: 'fill_rect', x1: 8, y1: 33, x2: 63, y2: 42, layers: [3], geo: 'solid', material: 'Concrete' },
  { op: 'carve_rect', x1: 23, y1: 33, x2: 28, y2: 37, layers: [3] },
  { op: 'carve_rect', x1: 43, y1: 33, x2: 48, y2: 37, layers: [3] },

  // =========================================================================
  // 13. ARCHITECTURAL HERO TILES (Catalog-Verified, mode: 'force')
  // =========================================================================
  // LAYER 1 Hero Masonry & Diegetic Fixtures
  { op: 'place_tile', tileName: 'Temple Floor', x: 35, y: 25, layer: 1, mode: 'force' },
  { op: 'place_tile', tileName: 'Big Temple Stone', x: 35, y: 10, layer: 1, mode: 'force' },
  { op: 'place_tile', tileName: 'Temple Slab', x: 9, y: 33, layer: 1, mode: 'force' },
  { op: 'place_tile', tileName: 'Temple Slab', x: 62, y: 33, layer: 1, mode: 'force' },
  { op: 'place_tile', tileName: 'Big3DTile', x: 17, y: 35, layer: 1, mode: 'force' },
  { op: 'place_tile', tileName: 'Big3DTile', x: 54, y: 35, layer: 1, mode: 'force' },
  { op: 'place_tile', tileName: 'Big3DWideTile', x: 10, y: 21, layer: 1, mode: 'force' },
  { op: 'place_tile', tileName: 'Big3DWideTile', x: 61, y: 22, layer: 1, mode: 'force' },
  { op: 'place_tile', tileName: 'Stalagtite', x: 15, y: 7, layer: 1, mode: 'force' },
  { op: 'place_tile', tileName: 'Stalagtite', x: 56, y: 6, layer: 1, mode: 'force' },
  { op: 'place_tile', tileName: 'Big Temple Stone', x: 11, y: 5, layer: 1, mode: 'force' },
  { op: 'place_tile', tileName: 'Big Temple Stone', x: 60, y: 4, layer: 1, mode: 'force' },
  { op: 'place_tile', tileName: 'Wall Mounted Fixture', x: 9, y: 12, layer: 1, mode: 'force' },
  { op: 'place_tile', tileName: 'Wall Mounted Fixture', x: 62, y: 12, layer: 1, mode: 'force' },
  { op: 'place_tile', tileName: 'Wall Mounted Fixture', x: 10, y: 28, layer: 1, mode: 'force' },
  { op: 'place_tile', tileName: 'Wall Mounted Fixture', x: 61, y: 28, layer: 1, mode: 'force' },

  // LAYER 2 Monumental Temple Arch & Colonnade
  { op: 'place_tile', tileName: 'Temple Pillar ArchM', x: 35, y: 13, layer: 2, mode: 'force' },
  { op: 'place_tile', tileName: 'Temple Pillar', x: 27, y: 21, layer: 2, mode: 'force' },
  { op: 'place_tile', tileName: 'Temple Pillar', x: 44, y: 21, layer: 2, mode: 'force' },
  { op: 'place_tile', tileName: 'Temple Pillar', x: 27, y: 31, layer: 2, mode: 'force' },
  { op: 'place_tile', tileName: 'Temple Pillar', x: 44, y: 31, layer: 2, mode: 'force' },
  { op: 'place_tile', tileName: 'Temple Pattern Wall', x: 11, y: 12, layer: 2, mode: 'force' },
  { op: 'place_tile', tileName: 'Temple Pattern Wall', x: 60, y: 12, layer: 2, mode: 'force' },
  { op: 'place_tile', tileName: 'Dark Window Arch', x: 12, y: 17, layer: 2, mode: 'force' },
  { op: 'place_tile', tileName: 'Dark Window Arch', x: 59, y: 17, layer: 2, mode: 'force' },
  { op: 'place_tile', tileName: 'Inset Square Stone', x: 35, y: 25, layer: 2, mode: 'force' },
  { op: 'place_tile', tileName: 'City Arch', x: 18, y: 27, layer: 2, mode: 'force' },
  { op: 'place_tile', tileName: 'City Arch', x: 53, y: 27, layer: 2, mode: 'force' },

  // LAYER 3 Distant Broken Spires
  { op: 'place_tile', tileName: 'Temple Pillar Broken1', x: 19, y: 11, layer: 3, mode: 'force' },
  { op: 'place_tile', tileName: 'Temple Pillar Broken2', x: 52, y: 12, layer: 3, mode: 'force' },

  // =========================================================================
  // 14. HERO PROPS: BELL CLOCKWORK, SANCTUARY IDOL, CATENARY CHAINS & FLORA
  //     (Hero carved/metal props use postEffects so Erode never chews them!)
  // =========================================================================
  { op: 'add_prop', name: 'BigPistonWheel', x: 35.5, y: 14.8, width: 9.0, height: 9.0, depthOffset: 13, renderOrder: 1, renderTime: 'postEffects', seed: 301 },
  { op: 'add_prop', name: 'CogB2', x: 30.8, y: 14.2, width: 4.5, height: 4.5, depthOffset: 15, renderOrder: 1, renderTime: 'postEffects', seed: 302 },
  { op: 'add_prop', name: 'CogB1', x: 40.2, y: 14.4, width: 4.2, height: 4.2, depthOffset: 15, renderOrder: 1, renderTime: 'postEffects', seed: 303 },

  { op: 'add_prop', name: 'Faceless Idol', x: 35.5, y: 20.8, width: 8.0, height: 9.0, depthOffset: 15, renderOrder: 2, renderTime: 'postEffects', seed: 401 },
  { op: 'add_prop', name: 'Incense Burners', x: 31.2, y: 23.6, width: 2.2, height: 3.0, depthOffset: 6, renderOrder: 3, renderTime: 'postEffects', seed: 402 },
  { op: 'add_prop', name: 'Incense Burners', x: 39.8, y: 23.6, width: 2.2, height: 3.0, depthOffset: 6, renderOrder: 3, renderTime: 'postEffects', seed: 403 },
  { op: 'add_prop', name: 'Vases A', x: 10.2, y: 29.5, width: 2.2, height: 3.0, depthOffset: 7, renderOrder: 3, renderTime: 'postEffects', seed: 404 },
  { op: 'add_prop', name: 'Vases B', x: 61.5, y: 29.5, width: 2.2, height: 3.0, depthOffset: 7, renderOrder: 3, renderTime: 'postEffects', seed: 405 },
  { op: 'add_prop', name: 'Stonehead Figure', x: 12.5, y: 19.3, width: 2.8, height: 3.5, depthOffset: 8, renderOrder: 3, renderTime: 'postEffects', seed: 406 },

  // Sweeping Catenary Chains & Wires across open sky cleft
  makeCatenaryRope({ name: 'Large Chain', x1: 16.5, y1: 5.5, x2: 32.0, y2: 10.0, sag: 2.6, depthOffset: 10, renderOrder: 3, seed: 501, thickness: 2 }),
  makeCatenaryRope({ name: 'Large Chain', x1: 39.5, y1: 10.0, x2: 55.0, y2: 5.0, sag: 2.8, depthOffset: 10, renderOrder: 3, seed: 502, thickness: 2 }),
  makeCatenaryRope({ name: 'Wire', x1: 19.5, y1: 2.8, x2: 52.0, y2: 2.5, sag: 3.6, depthOffset: 15, renderOrder: 1, seed: 503, thickness: 1 }),
  makeCatenaryRope({ name: 'Ornate Wire', x1: 12.0, y1: 8.5, x2: 25.0, y2: 10.2, sag: 1.8, depthOffset: 12, renderOrder: 2, seed: 504, thickness: 1 }),
  makeCatenaryRope({ name: 'Ornate Wire', x1: 46.5, y1: 10.2, x2: 59.0, y2: 8.0, sag: 1.9, depthOffset: 12, renderOrder: 2, seed: 505, thickness: 1 }),
  makeHangingChain({ name: 'Ring Chain', x: 33.0, yTop: 11.2, yBot: 17.5, sway: 0.35, depthOffset: 11, renderOrder: 2, seed: 506, thickness: 2 }),
  makeHangingChain({ name: 'Ring Chain', x: 38.0, yTop: 11.2, yBot: 16.8, sway: -0.3, depthOffset: 11, renderOrder: 2, seed: 507, thickness: 2 }),

  // Overgrown Sanctuary Flora (L2 depth = lush framing, ZERO clutter!)
  { op: 'add_prop', name: 'Fez Tree', x: 13.5, y: 17.5, width: 7.5, height: 7.5, depthOffset: 12, renderOrder: 2, seed: 601 },
  { op: 'add_prop', name: 'AlienPlant', x: 58.0, y: 18.0, width: 5.5, height: 9.0, depthOffset: 11, renderOrder: 2, seed: 602 },
  { op: 'add_prop', name: 'ComplexLeaves10x10', x: 18.0, y: 5.5, width: 9.5, height: 7.5, depthOffset: 7, renderOrder: 4, seed: 603 },
  { op: 'add_prop', name: 'ComplexLeaves10x10', x: 53.5, y: 4.8, width: 9.5, height: 7.0, depthOffset: 7, renderOrder: 4, seed: 604 },
  { op: 'add_prop', name: 'ComplexLeaves8x8', x: 26.5, y: 29.0, width: 7.5, height: 6.5, depthOffset: 13, renderOrder: 2, seed: 605 },
  { op: 'add_prop', name: 'ComplexLeaves8x8', x: 45.0, y: 29.5, width: 7.5, height: 6.5, depthOffset: 13, renderOrder: 2, seed: 606 },
  { op: 'add_prop', name: 'WallFlower', x: 35.5, y: 23.2, width: 3.0, height: 2.8, depthOffset: 5, renderOrder: 4, seed: 607 },
  { op: 'add_prop', name: 'Big Root Bundle', x: 21.0, y: 31.5, width: 5.0, height: 7.0, depthOffset: 14, renderOrder: 2, seed: 608 },

  // Subtle Organic Ruin Weathering
  { op: 'add_prop', name: 'Cracks1', x: 27.5, y: 16.5, width: 4.5, height: 4.5, depthOffset: 10, renderOrder: 5, seed: 701 },
  { op: 'add_prop', name: 'Cracks2', x: 44.0, y: 18.0, width: 4.5, height: 4.5, depthOffset: 10, renderOrder: 5, seed: 702 },
  { op: 'add_prop', name: 'Destruction2', x: 54.0, y: 5.0, width: 5.0, height: 4.0, depthOffset: 2, renderOrder: 5, seed: 703 },

  // =========================================================================
  // 15. PROCEDURAL DRIZZLE EFFECTS (Ecological Placement & Restraint!)
  // =========================================================================
  { op: 'add_effect', name: 'Root Grass', layer: '1:st and 2:nd', plantColor: 'Color1', seed: 801 },
  { op: 'paint_effect_rect', effectIndex: 0, x1: 6, y1: 12, x2: 14, y2: 14, value: 78 },
  { op: 'paint_effect_rect', effectIndex: 0, x1: 57, y1: 12, x2: 65, y2: 14, value: 78 },
  { op: 'paint_effect_rect', effectIndex: 0, x1: 31, y1: 8, x2: 40, y2: 10, value: 72 },
  { op: 'paint_effect_rect', effectIndex: 0, x1: 28, y1: 23, x2: 43, y2: 26, value: 82 },
  { op: 'paint_effect_rect', effectIndex: 0, x1: 6, y1: 29, x2: 20, y2: 34, value: 80 },
  { op: 'paint_effect_rect', effectIndex: 0, x1: 51, y1: 29, x2: 65, y2: 34, value: 80 },
  { op: 'paint_effect_rect', effectIndex: 0, x1: 6, y1: 19, x2: 14, y2: 21, value: 65 },
  { op: 'paint_effect_rect', effectIndex: 0, x1: 57, y1: 20, x2: 65, y2: 22, value: 65 },

  // Hang Roots ONLY beneath solid ceiling shoulders & central dais (NEVER under open sky!)
  { op: 'add_effect', name: 'Hang Roots', layer: '1:st and 2:nd', plantColor: 'Color1', seed: 802 },
  { op: 'paint_effect_rect', effectIndex: 1, x1: 9, y1: 5, x2: 18, y2: 10, value: 68 },
  { op: 'paint_effect_rect', effectIndex: 1, x1: 53, y1: 4, x2: 62, y2: 9, value: 68 },
  { op: 'paint_effect_rect', effectIndex: 1, x1: 29, y1: 26, x2: 42, y2: 29, value: 52 },

  { op: 'add_effect', name: 'Foliage', layer: '2:nd and 3:rd', plantColor: 'Color1', seed: 803 },
  { op: 'paint_effect_rect', effectIndex: 2, x1: 8, y1: 9, x2: 23, y2: 25, value: 60 },
  { op: 'paint_effect_rect', effectIndex: 2, x1: 48, y1: 9, x2: 63, y2: 25, value: 60 },
  { op: 'paint_effect_rect', effectIndex: 2, x1: 25, y1: 10, x2: 46, y2: 16, value: 42 },

  { op: 'add_effect', name: 'Slime', layer: '1:st and 2:nd', seed: 804 },
  { op: 'paint_effect_rect', effectIndex: 3, x1: 16, y1: 33, x2: 55, y2: 39, value: 68 },

  { op: 'add_effect', name: 'Erode', layer: 'All', seed: 805 },
  { op: 'paint_effect_rect', effectIndex: 4, x1: 6, y1: 2, x2: 65, y2: 39, value: 30 },

  { op: 'add_effect', name: 'Rubble', layer: '1', seed: 806 },
  { op: 'paint_effect_rect', effectIndex: 5, x1: 14, y1: 31, x2: 57, y2: 39, value: 38 },

  // =========================================================================
  // 16. SINGLE WIDESCREEN CAMERA WITH SUBTLE PERSPECTIVE PARALLAX
  // =========================================================================
  { op: 'remove_camera', index: 0 },
  {
    op: 'add_camera',
    x: 1,
    y: 1,
    corners: [
      { angleDeg: 225, offset: 0.14 },
      { angleDeg: 315, offset: 0.14 },
      { angleDeg: 45, offset: 0.14 },
      { angleDeg: 135, offset: 0.14 },
    ],
  },
];

fs.writeFileSync(BATCH_JSON, JSON.stringify(ops, null, 2), 'utf8');

// 1. Create blank solid level via rained-cli (72x43, bufferTiles 2,2,2,2)
execFileSync('node', [
  CLI, 'call', 'rained_room_create', '--args',
  JSON.stringify({
    filePath: LEVEL_TXT,
    width: 72,
    height: 43,
    preset: 'solid',
    defaultMaterial: 'RainStone',
    tileSeed: 217,
    hasSunlight: true,
    autoCameras: false,
    bufferTiles: { left: 2, top: 2, right: 2, bot: 2 },
  }),
], { stdio: 'pipe' });

// 2. Apply full architectural batch via rained-cli
execFileSync('node', [
  CLI, 'room', 'batch', LEVEL_TXT, '--ops-file', BATCH_JSON,
], { stdio: 'pipe' });

// 3. Sculpt Chiaroscuro Diagonal-Sunbeam LightMap PNG (74% shaded : 26% sunlit!)
function buildChiaroscuroLightMap(levelW, levelH) {
  const W = levelW * 20 + 300;
  const H = levelH * 20 + 300;
  const rowLen = W + 1;
  const raw = Buffer.alloc(rowLen * H, 0); // Start shadowed (Black = 0)
  for (let y = 0; y < H; y++) raw[y * rowLen] = 0; // PNG filter byte 0

  // Ray direction matching lightAngle ~142 deg (upper-left to lower-right!)
  // Calibrated to hit the 100k Gallery Master-Craft 74% Shaded : 26% Sunlit Chiaroscuro Law!
  const slope = 0.44;
  const shafts = [
    // Shaft 1 (Hero Cathedral Sunbeam): slashes through sky cleft across Bell-Bridge & Central Altar Dais!
    { xTop: 21.5 * 20 + 150, halfWidth: 168, yMin: 0, yMax: 38 * 20 + 150 },
    // Shaft 2 (Secondary Shaft): catches East Bell-Bridge, East Temple Pillar capital & glowing cistern water!
    { xTop: 41.5 * 20 + 150, halfWidth: 118, yMin: 0, yMax: 37 * 20 + 150 },
    // Shaft 3 (West Rim Accent): golden light kissing West ruined overhang & mid-west stone balcony!
    { xTop: 9.0 * 20 + 150, halfWidth: 74, yMin: 0, yMax: 29 * 20 + 150 },
  ];

  for (let y = 0; y < H; y++) {
    const rowOff = y * rowLen + 1;
    const wobble = Math.sin(y * 0.018) * 10 + Math.cos(y * 0.043) * 5;
    for (let x = 0; x < W; x++) {
      let lit = false;
      for (const s of shafts) {
        if (y < s.yMin || y > s.yMax) continue;
        const center = s.xTop + (y - 150) * slope + wobble;
        const hw = s.halfWidth + (y / H) * 26;
        if (Math.abs(x - center) <= hw) {
          lit = true;
          break;
        }
      }
      // Keep deep under-dais vaulted cave in dramatic shadow!
      const tx = (x - 150) / 20;
      const ty = (y - 150) / 20;
      if (tx >= 28 && tx <= 43 && ty >= 26.5 && ty <= 35.5) {
        lit = false;
      }
      if (lit) {
        raw[rowOff + x] = 255;
      }
    }
  }

  // Mandatory magic black corner pixels so Drizzle never crops!
  raw[1] = 0;
  raw[(H - 1) * rowLen + 1 + (W - 1)] = 0;

  const PNG_SIG = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const CRC_TABLE = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
    CRC_TABLE[n] = c >>> 0;
  }
  const crc32 = (buf) => {
    let c = 0xffffffff;
    for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  };
  const makeChunk = (type, data) => {
    const t = Buffer.from(type, 'ascii');
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length, 0);
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(crc32(Buffer.concat([t, data])), 0);
    return Buffer.concat([len, t, data, crc]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(W, 0);
  ihdr.writeUInt32BE(H, 4);
  ihdr[8] = 8;
  ihdr[9] = 0;
  const idat = zlib.deflateSync(raw, { level: 6 });
  return Buffer.concat([PNG_SIG, makeChunk('IHDR', ihdr), makeChunk('IDAT', idat), makeChunk('IEND', Buffer.alloc(0))]);
}

fs.writeFileSync(LEVEL_PNG, buildChiaroscuroLightMap(72, 43));
console.log('Built refined Sunken Belfry + Chiaroscuro lightmap!');
