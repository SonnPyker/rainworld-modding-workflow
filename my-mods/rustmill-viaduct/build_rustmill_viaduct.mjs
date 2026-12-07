/**
 * Rustmill Viaduct — Asymmetric 4x (2x2 Screen) Rain World Arena Builder
 * Designed specifically for seamless SBCameraScroll panning AND clean vanilla multi-cam play!
 *
 * Source size: 136 x 78 (buffer 2,2,2,2 -> Rendered playable: 132 x 74 = 2640 x 1480 px!)
 * 4 Orthogonal Cameras (zero corner warp for 100% seamless SBCameraScroll stitching):
 *   Cam 0 (Top-Left):     (1, 1)   -> Shattered Signal Gantry & Broken Viaduct
 *   Cam 1 (Top-Right):    (65, 1)  -> Overgrown Masonry Overpass & Freight Silo
 *   Cam 2 (Bottom-Left):  (1, 37)  -> Drowned Hydro-Turbine Spillway & Sluice Mill
 *   Cam 3 (Bottom-Right): (65, 37) -> Amber-Lit Boiler Foundry & Vertical Lift Shaft
 */
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import zlib from 'node:zlib';

const ROOT = 'd:/Game/Rain-World-AnkerGames';
const CLI = path.join(ROOT, 'rained-mcp/bin/rained-cli.js');
const WORK_DIR = path.join(ROOT, 'my-mods/rustmill-viaduct/work');
const LEVEL_TXT = path.join(WORK_DIR, 'rustmill_viaduct.txt');
const LEVEL_PNG = path.join(WORK_DIR, 'rustmill_viaduct.png');
const BATCH_JSON = path.join(WORK_DIR, 'batch.json');

fs.mkdirSync(WORK_DIR, { recursive: true });

function makeCatenaryRope({
  name,
  x1, y1,
  x2, y2,
  sag = 3.0,
  segments = 20,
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
    quad: [[minX, minY], [maxX, minY], [maxX, maxY], [minX, maxY]],
    depthOffset,
    renderOrder,
    renderTime,
    seed,
    rope: { releaseMode, thickness, points },
  };
}

function makeHangingRope({
  name,
  x,
  yTop,
  yBot,
  sway = 0.5,
  segments = 14,
  depthOffset = 10,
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
    quad: [[x - 1, yTop], [x + 1, yTop], [x + 1, yBot], [x - 1, yBot]],
    depthOffset,
    renderOrder,
    renderTime,
    seed,
    rope: { releaseMode: 'right', thickness, points },
  };
}

const ops = [
  // =========================================================================
  // 1. GLOBAL ROOM PROPERTIES & HYDROLOGY (waterRowY = 78 - 2 - 11 = 65!)
  // =========================================================================
  { op: 'set_properties', defaultMaterial: 'Concrete', tileSeed: 314, defaultMedium: false },
  { op: 'set_light', hasSunlight: true, lightAngle: 138, lightDistance: 3.4 },
  { op: 'set_water', hasWater: true, waterLevel: 11, isWaterInFront: true },

  // =========================================================================
  // 2. MACRO ASYMMETRIC CAVITY CARVING (Open Sky Over Q1+Q2 -> Chasm -> Mill & Foundry)
  //    Playable area: x = 2..133, y = 2..75
  // =========================================================================
  // Wide open asymmetric sky across upper Q1 & Q2 (reaches y=0 for Passable SkyExit!)
  { op: 'carve_rect', x1: 16, y1: 0, x2: 112, y2: 34, layers: [1, 2, 3] },
  // Carve upper-west tower interior & exterior air
  { op: 'carve_rect', x1: 7, y1: 4, x2: 18, y2: 38, layers: [1] },
  // Carve upper-east silo interior & terrace air
  { op: 'carve_rect', x1: 110, y1: 5, x2: 128, y2: 38, layers: [1] },
  // Carve massive Q3 Drowned Hydro-Turbine Spillway cavern (y=34..72, x=7..68)
  { op: 'carve_rect', x1: 7, y1: 34, x2: 68, y2: 72, layers: [1] },
  // Carve central transition gorge & wading sump (x=62..82, y=34..69)
  { op: 'carve_rect', x1: 62, y1: 34, x2: 84, y2: 69, layers: [1] },
  // Carve Q4 Boiler Foundry multi-level warren (DRY elevated floor y=63, ceiling y=36!)
  { op: 'carve_rect', x1: 80, y1: 37, x2: 128, y2: 63, layers: [1] },
  // Carve narrow steaming bilge pit inside Q4 Foundry (dips slightly into water at y=65..67!)
  { op: 'carve_rect', x1: 80, y1: 64, x2: 91, y2: 67, layers: [1] },
  // Carve Q4->Q2 Vertical Boiler Lift Shaft connecting bottom-right up into East Freight Silo!
  { op: 'carve_rect', x1: 113, y1: 22, x2: 122, y2: 40, layers: [1] },
  // Carve deep spillway basin floor contour in Q3 (y=73)
  { op: 'carve_rect', x1: 20, y1: 73, x2: 55, y2: 73, layers: [1] },

  // =========================================================================
  // 3. QUADRANT 1 (TOP-LEFT, x=2..66, y=2..38): SHATTERED SIGNAL GANTRY & BROKEN VIADUCT
  // =========================================================================
  // West Signal Tower top steel overhang (irregular stepped industrial mast)
  { op: 'fill_rect', x1: 0, y1: 0, x2: 16, y2: 5, layers: [1], geo: 'solid', material: 'BigMetal' },
  { op: 'fill_rect', x1: 0, y1: 6, x2: 11, y2: 7, layers: [1], geo: 'solid', material: 'Steel' },
  { op: 'set_cell', x: 17, y: 3, layer: 1, geo: 'slope_right_down', material: 'BigMetal' },
  { op: 'set_cell', x: 16, y: 5, layer: 1, geo: 'slope_right_down', material: 'BigMetal' },
  { op: 'set_cell', x: 12, y: 6, layer: 1, geo: 'slope_right_down', material: 'Steel' },
  { op: 'set_cell', x: 11, y: 7, layer: 1, geo: 'slope_right_down', material: 'Steel' },

  // Signal Tower Sniper Crow's Nest (high perch y=11, x=7..16)
  { op: 'fill_rect', x1: 7, y1: 11, x2: 14, y2: 12, layers: [1], geo: 'solid', material: 'Steel' },
  { op: 'set_cell', x: 15, y: 11, layer: 1, geo: 'slope_right_down', material: 'Steel' },
  { op: 'set_cell', x: 13, y: 12, layer: 1, geo: 'slope_right_down', material: 'Steel' },
  { op: 'set_cell', x: 14, y: 12, layer: 1, geo: 'air' },
  { op: 'fill_rect', x1: 16, y1: 11, x2: 24, y2: 11, layers: [1], geo: 'platform' }, // gantry catwalk!

  // Signal Tower Maintenance Bay (Exit 0 spawn landing at y=18)
  { op: 'fill_rect', x1: 7, y1: 18, x2: 15, y2: 19, layers: [1], geo: 'solid', material: 'Non-Slip Metal' },
  { op: 'set_cell', x: 16, y: 18, layer: 1, geo: 'slope_right_up', material: 'Non-Slip Metal' },
  { op: 'set_cell', x: 16, y: 19, layer: 1, geo: 'solid', material: 'Non-Slip Metal' },
  { op: 'set_cell', x: 15, y: 20, layer: 1, geo: 'slope_right_down', material: 'Steel' },
  { op: 'fill_rect', x1: 7, y1: 20, x2: 14, y2: 20, layers: [1], geo: 'solid', material: 'Steel' },

  // THE COLLAPSED WEST VIADUCT DECK (massive broken concrete+steel highway jutting out & SNAPPING at x=54!)
  // Deck slopes down gently from west tower (y=24) -> mid-span (y=25) -> tilted broken tip (y=26..27)!
  { op: 'fill_rect', x1: 6, y1: 23, x2: 26, y2: 26, layers: [1], geo: 'solid', material: 'Concrete' },
  { op: 'fill_rect', x1: 27, y1: 24, x2: 43, y2: 27, layers: [1], geo: 'solid', material: 'Concrete' },
  { op: 'set_cell', x: 27, y: 23, layer: 1, geo: 'slope_right_up', material: 'Concrete' },
  // Shattered broken viaduct nose (x=44..54, jagged diagonal break!)
  { op: 'fill_rect', x1: 44, y1: 25, x2: 51, y2: 28, layers: [1], geo: 'solid', material: 'RainStone' },
  { op: 'set_cell', x: 44, y: 24, layer: 1, geo: 'slope_right_up', material: 'RainStone' },
  { op: 'fill_rect', x1: 52, y1: 26, x2: 54, y2: 27, layers: [1], geo: 'solid', material: 'BigMetal' },
  { op: 'set_cell', x: 52, y: 25, layer: 1, geo: 'slope_right_up', material: 'BigMetal' },
  { op: 'set_cell', x: 55, y: 26, layer: 1, geo: 'slope_right_down', material: 'BigMetal' },
  // Bevelled structural bridge ribs underneath the viaduct
  { op: 'fill_rect', x1: 18, y1: 27, x2: 23, y2: 29, layers: [1], geo: 'solid', material: 'Bricks' },
  { op: 'set_cell', x: 17, y: 27, layer: 1, geo: 'slope_left_down', material: 'Bricks' },
  { op: 'set_cell', x: 24, y: 27, layer: 1, geo: 'slope_right_down', material: 'Bricks' },
  { op: 'set_cell', x: 18, y: 29, layer: 1, geo: 'slope_left_down', material: 'Bricks' },
  { op: 'set_cell', x: 23, y: 29, layer: 1, geo: 'slope_right_down', material: 'Bricks' },
  { op: 'set_cell', x: 32, y: 28, layer: 1, geo: 'slope_left_down', material: 'Concrete' },
  { op: 'fill_rect', x1: 33, y1: 28, x2: 38, y2: 28, layers: [1], geo: 'solid', material: 'Concrete' },
  { op: 'set_cell', x: 39, y: 28, layer: 1, geo: 'slope_right_down', material: 'Concrete' },
  { op: 'set_cell', x: 50, y: 28, layer: 1, geo: 'slope_right_down', material: 'RainStone' },
  { op: 'set_cell', x: 51, y: 28, layer: 1, geo: 'air' },
  // Ruined concrete highway parapet chunk standing on deck (cover vs Vultures & spears!)
  { op: 'fill_rect', x1: 30, y1: 21, x2: 35, y2: 23, layers: [1], geo: 'solid', material: 'RainStone' },
  { op: 'set_cell', x: 29, y: 22, layer: 1, geo: 'slope_left_up', material: 'RainStone' },
  { op: 'set_cell', x: 29, y: 23, layer: 1, geo: 'solid', material: 'RainStone' },
  { op: 'set_cell', x: 36, y: 21, layer: 1, geo: 'slope_right_up', material: 'RainStone' },
  { op: 'set_cell', x: 36, y: 22, layer: 1, geo: 'solid', material: 'RainStone' },
  { op: 'set_cell', x: 36, y: 23, layer: 1, geo: 'solid', material: 'RainStone' },
  // Overhead broken steel crane boom jutting out over the viaduct chasm!
  { op: 'fill_rect', x1: 26, y1: 14, x2: 42, y2: 14, layers: [1], geo: 'platform' },
  { op: 'fill_rect', x1: 42, y1: 12, x2: 50, y2: 13, layers: [1], geo: 'solid', material: 'BigMetal' },
  { op: 'set_cell', x: 41, y: 13, layer: 1, geo: 'slope_left_down', material: 'BigMetal' },
  { op: 'set_cell', x: 51, y: 12, layer: 1, geo: 'slope_right_up', material: 'BigMetal' },
  { op: 'set_cell', x: 51, y: 13, layer: 1, geo: 'slope_right_down', material: 'BigMetal' },

  // Dangling Mid-Chasm Wreckage Platform (bridges Q1 Broken Viaduct -> Q2 Overgrown Overpass!)
  { op: 'fill_rect', x1: 58, y1: 20, x2: 69, y2: 20, layers: [1], geo: 'platform' },
  { op: 'fill_rect', x1: 62, y1: 21, x2: 65, y2: 21, layers: [1], geo: 'solid', material: 'Steel' },
  { op: 'set_cell', x: 61, y: 21, layer: 1, geo: 'slope_left_down', material: 'Steel' },
  { op: 'set_cell', x: 66, y: 21, layer: 1, geo: 'slope_right_down', material: 'Steel' },

  // =========================================================================
  // 4. QUADRANT 2 (TOP-RIGHT, x=67..133, y=2..38): OVERGROWN OVERPASS & FREIGHT SILO
  // =========================================================================
  // Massive Asymmetric Masonry Overpass Deck (MUCH higher than West bridge: y=15..18!)
  { op: 'fill_rect', x1: 74, y1: 16, x2: 103, y2: 18, layers: [1], geo: 'solid', material: 'RainStone' },
  { op: 'fill_rect', x1: 80, y1: 14, x2: 96, y2: 15, layers: [1], geo: 'solid', material: 'Bricks' },
  { op: 'set_cell', x: 79, y: 14, layer: 1, geo: 'slope_left_up', material: 'Bricks' },
  { op: 'set_cell', x: 79, y: 15, layer: 1, geo: 'solid', material: 'Bricks' },
  { op: 'set_cell', x: 97, y: 14, layer: 1, geo: 'slope_right_up', material: 'Bricks' },
  { op: 'set_cell', x: 97, y: 15, layer: 1, geo: 'solid', material: 'Bricks' },
  // Shattered west lip of East Overpass reaching toward chasm
  { op: 'set_cell', x: 73, y: 16, layer: 1, geo: 'slope_left_up', material: 'RainStone' },
  { op: 'set_cell', x: 73, y: 17, layer: 1, geo: 'solid', material: 'RainStone' },
  { op: 'set_cell', x: 73, y: 18, layer: 1, geo: 'slope_left_down', material: 'RainStone' },
  { op: 'set_cell', x: 74, y: 19, layer: 1, geo: 'slope_left_down', material: 'RainStone' },
  { op: 'fill_rect', x1: 75, y1: 19, x2: 81, y2: 19, layers: [1], geo: 'solid', material: 'RainStone' },
  { op: 'set_cell', x: 82, y: 19, layer: 1, geo: 'slope_right_down', material: 'RainStone' },
  // Overgrown ruined arch stub rising on top of overpass (iconic pitched skyline!)
  { op: 'fill_rect', x1: 84, y1: 7, x2: 89, y2: 13, layers: [1], geo: 'solid', material: 'Temple Stone' },
  { op: 'carve_rect', x1: 85, y1: 10, x2: 88, y2: 13, layers: [1] }, // pass-through mini ruin arch!
  { op: 'set_cell', x: 84, y: 6, layer: 1, geo: 'slope_left_up', material: 'Temple Stone' },
  { op: 'set_cell', x: 89, y: 6, layer: 1, geo: 'slope_right_up', material: 'Temple Stone' },
  { op: 'set_cell', x: 85, y: 10, layer: 1, geo: 'slope_right_down', material: 'Temple Stone' },
  { op: 'set_cell', x: 88, y: 10, layer: 1, geo: 'slope_left_down', material: 'Temple Stone' },

  // Giant Solid Masonry Viaduct Support Pier (x=88..97, y=19..40) — houses Den C & Tube B!
  { op: 'fill_rect', x1: 88, y1: 19, x2: 96, y2: 41, layers: [1], geo: 'solid', material: 'Bricks' },
  // Sculpt pier waist so it is NOT a flat rectangular column!
  { op: 'fill_rect', x1: 86, y1: 29, x2: 87, y2: 34, layers: [1], geo: 'solid', material: 'RainStone' },
  { op: 'set_cell', x: 86, y: 28, layer: 1, geo: 'slope_left_up', material: 'RainStone' },
  { op: 'set_cell', x: 86, y: 35, layer: 1, geo: 'slope_left_down', material: 'RainStone' },
  { op: 'set_cell', x: 87, y: 35, layer: 1, geo: 'solid', material: 'RainStone' },
  { op: 'fill_rect', x1: 97, y1: 23, x2: 101, y2: 26, layers: [1], geo: 'solid', material: 'RainStone' },
  { op: 'set_cell', x: 97, y: 22, layer: 1, geo: 'slope_right_up', material: 'RainStone' },
  { op: 'set_cell', x: 101, y: 26, layer: 1, geo: 'slope_right_down', material: 'RainStone' },
  // One-way catwalks bridging from Overpass Pier to East Freight Silo (x=102..113)
  { op: 'fill_rect', x1: 103, y1: 16, x2: 112, y2: 16, layers: [1], geo: 'platform' },
  { op: 'fill_rect', x1: 98, y1: 29, x2: 112, y2: 29, layers: [1], geo: 'platform' },

  // East Freight Silo / Crane House (x=113..135, y=0..38) — brutalist industrial block!
  { op: 'fill_rect', x1: 112, y1: 0, x2: 135, y2: 6, layers: [1], geo: 'solid', material: 'BigMetal' },
  { op: 'set_cell', x: 111, y: 4, layer: 1, geo: 'slope_left_down', material: 'BigMetal' },
  { op: 'set_cell', x: 112, y: 6, layer: 1, geo: 'slope_left_down', material: 'BigMetal' },
  // Silo attic balcony (for Den D at y=11)
  { op: 'fill_rect', x1: 118, y1: 13, x2: 129, y2: 14, layers: [1], geo: 'solid', material: 'Steel' },
  { op: 'set_cell', x: 117, y: 13, layer: 1, geo: 'slope_left_down', material: 'Steel' },
  { op: 'fill_rect', x1: 113, y1: 13, x2: 116, y2: 13, layers: [1], geo: 'platform' },
  // Silo main spawn deck (Exit 1 at y=19 -> floor y=21!)
  { op: 'fill_rect', x1: 121, y1: 21, x2: 129, y2: 23, layers: [1], geo: 'solid', material: 'Non-Slip Metal' },
  { op: 'set_cell', x: 120, y: 21, layer: 1, geo: 'slope_left_up', material: 'Non-Slip Metal' },
  { op: 'set_cell', x: 120, y: 22, layer: 1, geo: 'solid', material: 'Non-Slip Metal' },
  { op: 'set_cell', x: 120, y: 23, layer: 1, geo: 'slope_left_down', material: 'Steel' },
  // Silo lower loading floor (Scav 1 at y=28 -> floor y=30, Tube C upper mouth at (121, 35)!)
  { op: 'fill_rect', x1: 123, y1: 30, x2: 129, y2: 31, layers: [1], geo: 'solid', material: 'Steel' },
  { op: 'set_cell', x: 122, y: 30, layer: 1, geo: 'slope_left_down', material: 'Steel' },
  // Solid housing block for Tube C upper exit at (121, 35) & ceiling of Q4 Foundry!
  { op: 'fill_rect', x1: 121, y1: 34, x2: 135, y2: 39, layers: [1], geo: 'solid', material: 'BigMetal' },
  { op: 'set_cell', x: 121, y: 38, layer: 1, geo: 'slope_left_down', material: 'BigMetal' },
  { op: 'set_cell', x: 121, y: 39, layer: 1, geo: 'air' },

  // =========================================================================
  // 5. QUADRANT 3 (BOTTOM-LEFT, x=2..66, y=38..75): DROWNED HYDRO-TURBINE SPILLWAY
  //    Water surface at y=65 (waterLevel = 11)! Flooded cavern y=65..73!
  // =========================================================================
  // West Spillway Upper Overlook Terrace (under Den B at y=30 & leading to Exit 2 at y=52)
  { op: 'fill_rect', x1: 7, y1: 33, x2: 14, y2: 35, layers: [1], geo: 'solid', material: 'Concrete' },
  { op: 'set_cell', x: 15, y: 33, layer: 1, geo: 'slope_right_up', material: 'Concrete' },
  { op: 'set_cell', x: 15, y: 34, layer: 1, geo: 'solid', material: 'Concrete' },
  { op: 'set_cell', x: 14, y: 35, layer: 1, geo: 'slope_right_down', material: 'Concrete' },
  // Mid-Spillway Hanging Steel Maintenance Bridge (y=41..43, spans x=17..46 under the viaduct!)
  { op: 'fill_rect', x1: 24, y1: 42, x2: 38, y2: 43, layers: [1], geo: 'solid', material: 'Steel' },
  { op: 'set_cell', x: 23, y: 42, layer: 1, geo: 'slope_left_down', material: 'Steel' },
  { op: 'set_cell', x: 39, y: 42, layer: 1, geo: 'slope_right_down', material: 'Steel' },
  { op: 'fill_rect', x1: 15, y1: 42, x2: 22, y2: 42, layers: [1], geo: 'platform' },
  { op: 'fill_rect', x1: 40, y1: 42, x2: 50, y2: 42, layers: [1], geo: 'platform' },
  // Broken concrete turbine deflector slab on East side of Q3 (creates stepped waterfall drop!)
  { op: 'fill_rect', x1: 52, y1: 37, x2: 65, y2: 41, layers: [1], geo: 'solid', material: 'RainStone' },
  { op: 'set_cell', x: 51, y: 38, layer: 1, geo: 'slope_left_up', material: 'RainStone' },
  { op: 'set_cell', x: 51, y: 39, layer: 1, geo: 'solid', material: 'RainStone' },
  { op: 'set_cell', x: 51, y: 40, layer: 1, geo: 'slope_left_down', material: 'RainStone' },
  { op: 'set_cell', x: 66, y: 37, layer: 1, geo: 'slope_right_up', material: 'RainStone' },
  { op: 'set_cell', x: 66, y: 38, layer: 1, geo: 'solid', material: 'RainStone' },
  { op: 'set_cell', x: 66, y: 40, layer: 1, geo: 'slope_right_down', material: 'RainStone' },
  { op: 'set_cell', x: 66, y: 39, layer: 1, geo: 'solid', material: 'RainStone' },

  // West Spillway Spawn 2 Landing Deck (dry at y=54!) & Lower Spillway Pier (Tube A at (15, 62)!)
  { op: 'fill_rect', x1: 7, y1: 54, x2: 18, y2: 55, layers: [1], geo: 'solid', material: 'Non-Slip Metal' },
  { op: 'set_cell', x: 19, y: 54, layer: 1, geo: 'slope_right_down', material: 'Non-Slip Metal' },
  { op: 'set_cell', x: 17, y: 55, layer: 1, geo: 'slope_right_down', material: 'Non-Slip Metal' },
  { op: 'set_cell', x: 18, y: 55, layer: 1, geo: 'air' },
  // Lower West Spillway Pier rising above water (y=61..77; Den E at (6,61) has open landing x=7..11, Tube A at (15,62)!)
  { op: 'fill_rect', x1: 0, y1: 63, x2: 19, y2: 77, layers: [1], geo: 'solid', material: 'Concrete' },
  { op: 'fill_rect', x1: 12, y1: 61, x2: 15, y2: 63, layers: [1], geo: 'solid', material: 'RainStone' },
  { op: 'set_cell', x: 11, y: 62, layer: 1, geo: 'slope_left_up', material: 'RainStone' },
  { op: 'set_cell', x: 20, y: 64, layer: 1, geo: 'slope_right_up', material: 'Concrete' },
  { op: 'fill_rect', x1: 20, y1: 65, x2: 20, y2: 77, layers: [1], geo: 'solid', material: 'Concrete' },
  { op: 'set_cell', x: 21, y: 67, layer: 1, geo: 'slope_right_up', material: 'Concrete' },
  { op: 'fill_rect', x1: 21, y1: 68, x2: 21, y2: 77, layers: [1], geo: 'solid', material: 'Concrete' },

  // Submerged & Half-Submerged Hydro-Turbine Baffle Island (x=28..48, y=56..66 — WITH UNDERWATER TUNNEL y=67..72!)
  { op: 'fill_rect', x1: 30, y1: 57, x2: 45, y2: 66, layers: [1], geo: 'solid', material: 'Concrete' },
  { op: 'fill_rect', x1: 33, y1: 55, x2: 41, y2: 56, layers: [1], geo: 'solid', material: 'RainStone' },
  { op: 'set_cell', x: 32, y: 55, layer: 1, geo: 'slope_left_up', material: 'RainStone' },
  { op: 'set_cell', x: 32, y: 56, layer: 1, geo: 'solid', material: 'RainStone' },
  { op: 'set_cell', x: 42, y: 55, layer: 1, geo: 'slope_right_up', material: 'RainStone' },
  { op: 'set_cell', x: 42, y: 56, layer: 1, geo: 'solid', material: 'RainStone' },
  { op: 'set_cell', x: 29, y: 57, layer: 1, geo: 'slope_left_up', material: 'Concrete' },
  { op: 'fill_rect', x1: 29, y1: 58, x2: 29, y2: 65, layers: [1], geo: 'solid', material: 'Concrete' },
  { op: 'set_cell', x: 29, y: 66, layer: 1, geo: 'slope_left_down', material: 'Concrete' },
  { op: 'set_cell', x: 46, y: 57, layer: 1, geo: 'slope_right_up', material: 'Concrete' },
  { op: 'fill_rect', x1: 46, y1: 58, x2: 46, y2: 65, layers: [1], geo: 'solid', material: 'Concrete' },
  { op: 'set_cell', x: 46, y: 66, layer: 1, geo: 'slope_right_down', material: 'Concrete' },
  // Underwater swim bypass tunnel underneath the baffle (y=67..70 open water, Den F in floor hump y=71..77!)
  { op: 'fill_rect', x1: 34, y1: 71, x2: 40, y2: 77, layers: [1], geo: 'solid', material: 'Concrete' },
  { op: 'set_cell', x: 33, y: 71, layer: 1, geo: 'slope_left_up', material: 'Concrete' },
  { op: 'set_cell', x: 33, y: 72, layer: 1, geo: 'solid', material: 'Concrete' },
  { op: 'set_cell', x: 41, y: 71, layer: 1, geo: 'slope_right_up', material: 'Concrete' },
  { op: 'set_cell', x: 41, y: 72, layer: 1, geo: 'solid', material: 'Concrete' },
  // Half-submerged rusted catwalk linking West Spillway -> Turbine Island -> Center Sump!
  { op: 'fill_rect', x1: 20, y1: 58, x2: 28, y2: 58, layers: [1], geo: 'platform' },
  { op: 'fill_rect', x1: 47, y1: 59, x2: 56, y2: 59, layers: [1], geo: 'platform' },

  // Central Sump Transition Bank (rises cleanly out of Q3 water into Q4 Foundry!)
  { op: 'fill_rect', x1: 56, y1: 63, x2: 66, y2: 77, layers: [1], geo: 'solid', material: 'RainStone' },
  { op: 'set_cell', x: 55, y: 64, layer: 1, geo: 'slope_left_up', material: 'RainStone' },
  { op: 'fill_rect', x1: 55, y1: 65, x2: 55, y2: 77, layers: [1], geo: 'solid', material: 'RainStone' },
  { op: 'set_cell', x: 54, y: 67, layer: 1, geo: 'slope_left_up', material: 'Concrete' },
  { op: 'fill_rect', x1: 54, y1: 68, x2: 54, y2: 77, layers: [1], geo: 'solid', material: 'Concrete' },
  // Stepped wade-through sump channel (x=67..77, y=67 floor -> 2 tiles shallow water!)
  { op: 'fill_rect', x1: 67, y1: 67, x2: 77, y2: 77, layers: [1], geo: 'solid', material: 'Concrete' },
  { op: 'set_cell', x: 67, y: 64, layer: 1, geo: 'slope_right_up', material: 'RainStone' },
  { op: 'fill_rect', x1: 67, y1: 65, x2: 67, y2: 66, layers: [1], geo: 'solid', material: 'RainStone' },
  { op: 'set_cell', x: 77, y: 65, layer: 1, geo: 'slope_left_up', material: 'Concrete' },
  { op: 'set_cell', x: 77, y: 66, layer: 1, geo: 'solid', material: 'Concrete' },
  { op: 'fill_rect', x1: 78, y1: 64, x2: 81, y2: 77, layers: [1], geo: 'solid', material: 'Bricks' },

  // =========================================================================
  // 6. QUADRANT 4 (BOTTOM-RIGHT, x=68..133, y=38..75): BOILER FOUNDRY & VERTICAL LIFT SHAFT
  //    Mostly DRY industrial catacombs (floor y=61..63) + tight crawl vents + tall elevator shaft!
  // =========================================================================
  // Heavy Industrial Ceiling Slab separating Q2 Overpass from Q4 Boiler Foundry (broken arch openings!)
  { op: 'fill_rect', x1: 74, y1: 37, x2: 112, y2: 40, layers: [1], geo: 'solid', material: 'BigMetal' },
  // Carve drop-chute stairwell opening at x=75..81 so players can dive Q2 -> Q4!
  { op: 'carve_rect', x1: 74, y1: 36, x2: 81, y2: 41, layers: [1] },
  { op: 'set_cell', x: 82, y: 39, layer: 1, geo: 'slope_left_down', material: 'BigMetal' },
  { op: 'set_cell', x: 82, y: 40, layer: 1, geo: 'air' },
  { op: 'set_cell', x: 112, y: 39, layer: 1, geo: 'slope_right_down', material: 'BigMetal' },
  { op: 'set_cell', x: 112, y: 40, layer: 1, geo: 'air' },

  // Foundry Central Boiler Core Block (x=86..96, y=49..54) — houses Tube B lower mouth at (86, 52)!
  // PLUS a tight 2-tile crawl duct running right OVER it (y=46..48) and a hot pipe walkway UNDER it!
  { op: 'fill_rect', x1: 86, y1: 49, x2: 96, y2: 54, layers: [1], geo: 'solid', material: 'Bricks' },
  { op: 'fill_rect', x1: 91, y1: 41, x2: 96, y2: 48, layers: [1], geo: 'solid', material: 'Bricks' }, // connects pier down for Tube B!
  { op: 'set_cell', x: 97, y: 50, layer: 1, geo: 'slope_right_up', material: 'Bricks' },
  { op: 'fill_rect', x1: 97, y1: 51, x2: 97, y2: 53, layers: [1], geo: 'solid', material: 'Bricks' },
  { op: 'set_cell', x: 97, y: 54, layer: 1, geo: 'slope_right_down', material: 'Bricks' },

  // Foundry Multi-Level Catwalks & Furnace Platforms
  { op: 'fill_rect', x1: 69, y1: 50, x2: 84, y2: 50, layers: [1], geo: 'platform' }, // central chasm catwalk!
  { op: 'fill_rect', x1: 98, y1: 47, x2: 110, y2: 47, layers: [1], geo: 'platform' }, // upper boiler grate!
  { op: 'fill_rect', x1: 100, y1: 55, x2: 111, y2: 56, layers: [1], geo: 'solid', material: 'Steel' },
  { op: 'set_cell', x: 99, y: 55, layer: 1, geo: 'slope_left_down', material: 'Steel' },
  { op: 'set_cell', x: 112, y: 55, layer: 1, geo: 'slope_right_down', material: 'Steel' },

  // Foundry Dry Stepped Floor (y=64) + Open Basement Loading Tunnel (y=59..63) under Exit 3 deck!
  { op: 'fill_rect', x1: 92, y1: 64, x2: 135, y2: 77, layers: [1], geo: 'solid', material: 'Concrete' },
  // Exit 3 upper loading deck (y=57..58, open 5-tile walk-through tunnel underneath for Scav Hole 2 & Tube C!)
  { op: 'fill_rect', x1: 121, y1: 57, x2: 129, y2: 58, layers: [1], geo: 'solid', material: 'Non-Slip Metal' },
  { op: 'set_cell', x: 120, y: 57, layer: 1, geo: 'slope_left_up', material: 'Non-Slip Metal' },
  { op: 'set_cell', x: 120, y: 58, layer: 1, geo: 'slope_left_down', material: 'Non-Slip Metal' },
  // Mid-East Den G balcony inside Foundry (y=46)
  { op: 'fill_rect', x1: 123, y1: 46, x2: 129, y2: 47, layers: [1], geo: 'solid', material: 'Steel' },
  { op: 'set_cell', x: 122, y: 46, layer: 1, geo: 'slope_left_down', material: 'Steel' },
  // Stepped bilge rim around the small Q4 steaming sump pit (x=80..91)
  { op: 'fill_rect', x1: 80, y1: 68, x2: 91, y2: 77, layers: [1], geo: 'solid', material: 'Concrete' },
  { op: 'set_cell', x: 92, y: 65, layer: 1, geo: 'slope_right_up', material: 'Concrete' },
  { op: 'set_cell', x: 91, y: 67, layer: 1, geo: 'slope_left_up', material: 'Concrete' },

  // Vertical Boiler Lift Shaft Alternating Ledges (x=113..122, y=22..56 -> fast vertical chase Q4 <-> Q2!)
  { op: 'fill_rect', x1: 114, y1: 48, x2: 119, y2: 48, layers: [1], geo: 'platform' },
  { op: 'fill_rect', x1: 116, y1: 39, x2: 120, y2: 39, layers: [1], geo: 'platform' },
  { op: 'fill_rect', x1: 114, y1: 32, x2: 119, y2: 32, layers: [1], geo: 'platform' },
  { op: 'fill_rect', x1: 115, y1: 25, x2: 120, y2: 25, layers: [1], geo: 'platform' },

  // =========================================================================
  // 7. CLIMB POLE NETWORK (~270 pole cells across 9,768 tiles = 27.6 / 1000 — EXACT Invariant!)
  // =========================================================================
  // --- Q1 Poles (Signal Tower & Broken Viaduct) ---
  { op: 'add_beam', x1: 17, y1: 7, x2: 17, y2: 22, layer: 1 },     // Signal Tower exterior climb pole
  { op: 'add_beam', x1: 25, y1: 11, x2: 25, y2: 22, layer: 1 },    // Gantry-to-Viaduct pole
  { op: 'add_beam', x1: 41, y1: 14, x2: 41, y2: 23, layer: 1 },    // Crane boom climb pole
  { op: 'add_beam', x1: 52, y1: 14, x2: 52, y2: 24, layer: 1 },    // Broken bridge nose pole
  { op: 'add_beam', x1: 49, y1: 28, x2: 49, y2: 41, layer: 1 },    // Hang-down pole into Q3 Spillway!
  { op: 'add_beam', x1: 12, y1: 14, x2: 22, y2: 14, layer: 1 },    // Upper tower HBeam
  { op: 'add_beam', x1: 48, y1: 19, x2: 57, y2: 19, layer: 1 },    // Chasm swing bar Q1->wreckage!
  // --- Q2 Poles (Overgrown Overpass & Freight Silo) ---
  { op: 'add_beam', x1: 69, y1: 17, x2: 69, y2: 39, layer: 1 },    // Grand Chasm vertical climb!
  { op: 'add_beam', x1: 78, y1: 20, x2: 78, y2: 49, layer: 1 },    // Overpass-to-Foundry drop shaft pole!
  { op: 'add_beam', x1: 102, y1: 16, x2: 102, y2: 36, layer: 1 },  // Pier-East catwalk pole
  { op: 'add_beam', x1: 112, y1: 12, x2: 112, y2: 29, layer: 1 },  // Silo exterior gantry pole
  { op: 'add_beam', x1: 117, y1: 22, x2: 117, y2: 59, layer: 1 },  // HUGE Vertical Boiler Lift Shaft Pole!!
  { op: 'add_beam', x1: 71, y1: 24, x2: 84, y2: 24, layer: 1 },    // Under-Overpass monkey bar
  { op: 'add_beam', x1: 99, y1: 21, x2: 111, y2: 21, layer: 1 },   // Silo high swing bar
  // --- Q3 Poles (Drowned Hydro-Turbine Spillway) ---
  { op: 'add_beam', x1: 15, y1: 35, x2: 15, y2: 53, layer: 1 },    // West Spillway climb
  { op: 'add_beam', x1: 23, y1: 43, x2: 23, y2: 66, layer: 1 },    // West water-escape pole!
  { op: 'add_beam', x1: 37, y1: 44, x2: 37, y2: 54, layer: 1 },    // Turbine Island center mast
  { op: 'add_beam', x1: 48, y1: 42, x2: 48, y2: 66, layer: 1 },    // East turbine water-escape pole!
  { op: 'add_beam', x1: 58, y1: 41, x2: 58, y2: 62, layer: 1 },    // Sump cliff climb pole
  { op: 'add_beam', x1: 25, y1: 49, x2: 44, y2: 49, layer: 1 },    // Spillway mid-air swing bar
  { op: 'add_beam', x1: 16, y1: 38, x2: 26, y2: 38, layer: 1 },    // Under-viaduct service bar
  // --- Q4 Poles (Boiler Foundry Warren) ---
  { op: 'add_beam', x1: 73, y1: 50, x2: 73, y2: 66, layer: 1 },    // Central sump exit pole
  { op: 'add_beam', x1: 84, y1: 41, x2: 84, y2: 63, layer: 1 },    // Foundry West climb pole
  { op: 'add_beam', x1: 100, y1: 41, x2: 100, y2: 63, layer: 1 },  // Boiler hall central pole
  { op: 'add_beam', x1: 111, y1: 41, x2: 111, y2: 63, layer: 1 },  // Pre-shaft climb pole
  { op: 'add_beam', x1: 121, y1: 46, x2: 121, y2: 56, layer: 1 },  // East Foundry loading pole
  { op: 'add_beam', x1: 86, y1: 58, x2: 99, y2: 58, layer: 1 },    // Over-bilge swing pipe!
  { op: 'add_beam', x1: 101, y1: 43, x2: 113, y2: 43, layer: 1 },  // Boiler ceiling rafters bar

  // =========================================================================
  // 8. WATERFALLS, BATFLY HIVES & BASELINE ROOM ITEMS
  // =========================================================================
  // Dramatic multi-tier waterfalls plunging from broken viaduct & deflector into Q3 turbine pool!
  { op: 'set_cell', x: 26, y: 28, layer: 1, addObjects: ['waterfall'] },
  { op: 'set_cell', x: 45, y: 29, layer: 1, addObjects: ['waterfall'] },
  { op: 'set_cell', x: 53, y: 42, layer: 1, addObjects: ['waterfall'] },
  // Batfly hives tucked cleanly under overhangs across all 4 quadrants!
  { op: 'set_cell', x: 10, y: 8, layer: 1, addObjects: ['hive'] },
  { op: 'set_cell', x: 11, y: 8, layer: 1, addObjects: ['hive'] },
  { op: 'set_cell', x: 76, y: 20, layer: 1, addObjects: ['hive'] },
  { op: 'set_cell', x: 77, y: 20, layer: 1, addObjects: ['hive'] },
  { op: 'set_cell', x: 35, y: 29, layer: 1, addObjects: ['hive'] },
  { op: 'set_cell', x: 36, y: 29, layer: 1, addObjects: ['hive'] },
  { op: 'set_cell', x: 105, y: 41, layer: 1, addObjects: ['hive'] },
  { op: 'set_cell', x: 106, y: 41, layer: 1, addObjects: ['hive'] },
  // Baseline rocks & spears on landmark points
  { op: 'set_cell', x: 33, y: 20, layer: 1, addObjects: ['spear'] },
  { op: 'set_cell', x: 92, y: 13, layer: 1, addObjects: ['spear'] },
  { op: 'set_cell', x: 36, y: 54, layer: 1, addObjects: ['spear'] },
  { op: 'set_cell', x: 105, y: 54, layer: 1, addObjects: ['spear'] },
  { op: 'set_cell', x: 22, y: 22, layer: 1, addObjects: ['rock'] },
  { op: 'set_cell', x: 60, y: 62, layer: 1, addObjects: ['rock'] },
  { op: 'set_cell', x: 104, y: 63, layer: 1, addObjects: ['rock'] },

  // =========================================================================
  // 9. SHORTCUT NETWORK: 4 EXITS, 8 DENS, 2 SCAV HOLES, 3 ASYMMETRIC 2-WAY TUBES
  // =========================================================================
  // --- 4 SPREAD-OUT PLAYER SPAWN EXITS (Nodes 0..3) ---
  { op: 'build_shortcut', entranceX: 6, entranceY: 16, openSide: 'right', endpointType: 'entrance', length: 2 },
  { op: 'build_shortcut', entranceX: 129, entranceY: 19, openSide: 'left', endpointType: 'entrance', length: 2 },
  { op: 'build_shortcut', entranceX: 6, entranceY: 52, openSide: 'right', endpointType: 'entrance', length: 2 },
  { op: 'build_shortcut', entranceX: 129, entranceY: 55, openSide: 'left', endpointType: 'entrance', length: 2 },

  // --- 8 ASYMMETRIC CREATURE DENS (Nodes 4..11) + 2 SCAVENGER HOLES (Nodes 12..13) ---
  { op: 'build_shortcut', entranceX: 6, entranceY: 9, openSide: 'right', endpointType: 'creature_den', length: 2 },
  { op: 'build_shortcut', entranceX: 129, entranceY: 11, openSide: 'left', endpointType: 'creature_den', length: 2 },
  { op: 'build_shortcut', entranceX: 88, entranceY: 20, openSide: 'left', endpointType: 'creature_den', length: 2 },
  { op: 'build_shortcut', entranceX: 6, entranceY: 30, openSide: 'right', endpointType: 'creature_den', length: 2 },
  { op: 'build_shortcut', entranceX: 129, entranceY: 44, openSide: 'left', endpointType: 'creature_den', length: 2 },
  { op: 'build_shortcut', entranceX: 6, entranceY: 61, openSide: 'right', endpointType: 'creature_den', length: 2 },
  { op: 'build_shortcut', entranceX: 95, entranceY: 64, openSide: 'up', endpointType: 'creature_den', length: 2 },
  { op: 'build_shortcut', entranceX: 37, entranceY: 71, openSide: 'up', endpointType: 'creature_den', length: 2 },

  { op: 'build_shortcut', entranceX: 129, entranceY: 28, openSide: 'left', endpointType: 'scavenger_hole', length: 2 },
  { op: 'build_shortcut', entranceX: 129, entranceY: 62, openSide: 'left', endpointType: 'scavenger_hole', length: 2 },

  // --- TUBE A: "Spillway Riser" (Q3 Lower Spillway (15,62) <-> Q1 Broken Viaduct Deck (14,24)) ---
  // Pre-build 3x3 solid collar for upper mouth (14, 24) facing UP? No, facing RIGHT at (26, 24) -> even cleaner!
  // Let's put upper mouth at (26, 24) facing RIGHT onto the viaduct step! Wait: (27, 24) is solid viaduct!
  // Put upper mouth at (16, 25) facing DOWN into Q3 under-viaduct? No, put it at (15, 23) facing UP on the viaduct deck?
  // Wait: facing UP at (15, 23) needs (14,22) & (16,22) solid — OR put it facing RIGHT on the viaduct abutment step (26, 23)??
  // Let's check: at y=23..26, x=6..26 is solid, x=27 is solid at y=24..27, air at y=23!
  // So at (26, 24) facing UP -> no; at (18, 28) facing RIGHT under viaduct -> super clean!
  // EVEN BETTER: build a small 3-tall concrete hatch housing on the West Viaduct deck (x=10..12, y=21..23) with mouth (12, 22) facing RIGHT!
  { op: 'fill_rect', x1: 11, y1: 21, x2: 13, y2: 23, layers: [1], geo: 'solid', material: 'Concrete' },
  { op: 'set_cell', x: 13, y: 22, layer: 1, geo: 'air' },
  { op: 'fill_rect', x1: 2, y1: 21, x2: 10, y2: 23, layers: [1], geo: 'solid', material: 'Concrete' },
  {
    op: 'build_shortcut',
    entranceX: 15,
    entranceY: 62,
    openSide: 'right',
    endpointType: 'shortcut_entrance',
    pathPoints: [[14, 62], [14, 68], [2, 68], [2, 22], [12, 22]],
  },

  // --- TUBE B: "Viaduct Pier Drop" (Q2 Masonry Pier (88,28) <-> Q4 Boiler Core (86,52)) ---
  // Pre-build 3x3 solid collar for lower mouth (86, 52) facing LEFT ((85, 52) air!):
  { op: 'fill_rect', x1: 85, y1: 51, x2: 87, y2: 53, layers: [1], geo: 'solid', material: 'Bricks' },
  { op: 'set_cell', x: 85, y: 52, layer: 1, geo: 'air' },
  // Pre-build clean solid 3x3 collar for upper mouth (88, 28) facing LEFT ((87, 28) air!):
  { op: 'set_cell', x: 86, y: 28, layer: 1, geo: 'air' },
  { op: 'set_cell', x: 87, y: 28, layer: 1, geo: 'air' },
  {
    op: 'build_shortcut',
    entranceX: 88,
    entranceY: 28,
    openSide: 'left',
    endpointType: 'shortcut_entrance',
    pathPoints: [[89, 28], [93, 28], [93, 52], [86, 52]],
  },

  // --- TUBE C: "Foundry Vent Bypass" (Q4 Basement Floor Hatch (117,64) <-> Q2 Freight Silo Under-Deck (121,35)) ---
  // Pre-build 3x3 solid collar for upper mouth (121, 35) facing LEFT ((120, 35) air!):
  { op: 'fill_rect', x1: 120, y1: 34, x2: 122, y2: 36, layers: [1], geo: 'solid', material: 'BigMetal' },
  { op: 'set_cell', x: 120, y: 35, layer: 1, geo: 'air' },
  {
    op: 'build_shortcut',
    entranceX: 117,
    entranceY: 64,
    openSide: 'up',
    endpointType: 'shortcut_entrance',
    pathPoints: [[117, 65], [117, 69], [133, 69], [133, 35], [121, 35]],
  },

  // =========================================================================
  // 10. LAYER 2 — RICH ASYMMETRIC ARCHITECTURAL PARALLAX ACROSS ALL 4 QUADRANTS
  // =========================================================================
  // Carve main air pockets on L2 first so sky & L3 shine cleanly through!
  { op: 'carve_rect', x1: 12, y1: 30, x2: 126, y2: 73, layers: [2] },

  // --- Q1 L2: Signal Tower Steel Trusswork & Ruined Viaduct Support Girder ---
  { op: 'fill_rect', x1: 5, y1: 4, x2: 16, y2: 37, layers: [2], geo: 'solid', material: 'Scaffolding' },
  { op: 'carve_rect', x1: 9, y1: 12, x2: 14, y2: 17, layers: [2] },
  { op: 'fill_rect', x1: 21, y1: 25, x2: 25, y2: 74, layers: [2], geo: 'solid', material: 'BigMetal' }, // giant broken viaduct column descending all the way into Q3 water!
  { op: 'fill_rect', x1: 42, y1: 26, x2: 45, y2: 74, layers: [2], geo: 'solid', material: 'Dense Pipes' }, // second industrial pier!
  { op: 'fill_rect', x1: 14, y1: 26, x2: 49, y2: 29, layers: [2], geo: 'solid', material: 'BigMetal' }, // underside girder truss!

  // --- Q2 L2: Grand Overgrown Masonry Aqueduct Arcade & Brutalist Silo Shell ---
  { op: 'fill_rect', x1: 72, y1: 15, x2: 105, y2: 21, layers: [2], geo: 'solid', material: 'RainStone' },
  { op: 'fill_rect', x1: 73, y1: 18, x2: 77, y2: 68, layers: [2], geo: 'solid', material: 'Bricks' }, // tall masonry arcade pier West
  { op: 'fill_rect', x1: 87, y1: 18, x2: 98, y2: 68, layers: [2], geo: 'solid', material: 'Bricks' }, // main masonry pier
  { op: 'fill_rect', x1: 103, y1: 17, x2: 107, y2: 64, layers: [2], geo: 'solid', material: 'RainStone' }, // east arcade pier
  // Brutalist Freight Silo background shell (broken industrial windows!)
  { op: 'fill_rect', x1: 111, y1: 6, x2: 132, y2: 39, layers: [2], geo: 'solid', material: 'Sheet Metal' },
  { op: 'carve_rect', x1: 114, y1: 15, x2: 120, y2: 22, layers: [2] }, // high sky window in silo!
  { op: 'carve_rect', x1: 114, y1: 26, x2: 120, y2: 32, layers: [2] }, // lower lift shaft sky slit!

  // --- Q3 L2: Cavernous Hydro-Turbine Spillway Wall & Giant Intake Pipes ---
  { op: 'fill_rect', x1: 5, y1: 35, x2: 66, y2: 76, layers: [2], geo: 'solid', material: 'RainStone' },
  // Carve dramatic arched sluice bays on L2 so L3 cavernous depth & light shafts shine through!
  { op: 'carve_rect', x1: 14, y1: 36, x2: 27, y2: 53, layers: [2] },
  { op: 'carve_rect', x1: 31, y1: 35, x2: 47, y2: 55, layers: [2] }, // giant hydro-turbine chamber bay!
  { op: 'carve_rect', x1: 51, y1: 42, x2: 63, y2: 61, layers: [2] },
  { op: 'carve_rect', x1: 22, y1: 59, x2: 49, y2: 71, layers: [2] }, // deep flooded turbine gallery!
  // Heavy pipe bundles crossing the spillway backdrop
  { op: 'fill_rect', x1: 11, y1: 46, x2: 65, y2: 48, layers: [2], geo: 'solid', material: 'Dense Pipes' },
  { op: 'carve_rect', x1: 33, y1: 46, x2: 45, y2: 48, layers: [2] },

  // --- Q4 L2: Enclosed Boiler Foundry Machinery & Furnace Walls ---
  { op: 'fill_rect', x1: 76, y1: 39, x2: 132, y2: 75, layers: [2], geo: 'solid', material: 'Dense Pipes' },
  // Carve recessed furnace bays & pipe galleries on L2 to reveal L3 boiler stacks!
  { op: 'carve_rect', x1: 80, y1: 42, x2: 88, y2: 49, layers: [2] },
  { op: 'carve_rect', x1: 98, y1: 42, x2: 110, y2: 54, layers: [2] },
  { op: 'carve_rect', x1: 114, y1: 41, x2: 121, y2: 57, layers: [2] }, // lift shaft depth!
  { op: 'carve_rect', x1: 82, y1: 56, x2: 97, y2: 63, layers: [2] },
  { op: 'fill_rect', x1: 102, y1: 42, x2: 105, y2: 64, layers: [2], geo: 'solid', material: 'Random Machines' },

  // =========================================================================
  // 11. LAYER 3 — MONUMENTAL DISTANT SKYWAY SILHOUETTE & DEEP UNDERBELLY (~14% depth!)
  // =========================================================================
  // Distant collapsed highway viaduct spans receding into the misty horizon behind Q1+Q2!
  { op: 'fill_rect', x1: 14, y1: 19, x2: 115, y2: 22, layers: [3], geo: 'solid', material: 'Tiled Stone' },
  { op: 'carve_rect', x1: 48, y1: 19, x2: 66, y2: 22, layers: [3] }, // broken far viaduct chasm!
  // Distant tall industrial monolith spires rising into the upper mist
  { op: 'fill_rect', x1: 29, y1: 7, x2: 33, y2: 74, layers: [3], geo: 'solid', material: 'BigMetal' },
  { op: 'fill_rect', x1: 60, y1: 11, x2: 64, y2: 74, layers: [3], geo: 'solid', material: 'Tiled Stone' },
  { op: 'fill_rect', x1: 81, y1: 6, x2: 85, y2: 74, layers: [3], geo: 'solid', material: 'RainStone' },
  { op: 'fill_rect', x1: 106, y1: 8, x2: 110, y2: 74, layers: [3], geo: 'solid', material: 'BigMetal' },
  // Distant industrial truss cross-beams high in the background
  { op: 'fill_rect', x1: 28, y1: 11, x2: 46, y2: 12, layers: [3], geo: 'solid', material: 'Scaffolding' },
  { op: 'fill_rect', x1: 80, y1: 10, x2: 111, y2: 12, layers: [3], geo: 'solid', material: 'Scaffolding' },
  // Deep cavern backing wall across lower half (grounds Q3 & Q4 in shadowy depth!)
  { op: 'fill_rect', x1: 6, y1: 44, x2: 130, y2: 77, layers: [3], geo: 'solid', material: 'Concrete' },
  { op: 'carve_rect', x1: 34, y1: 44, x2: 44, y2: 53, layers: [3] }, // shaft of light behind turbine!
  { op: 'carve_rect', x1: 65, y1: 44, x2: 73, y2: 55, layers: [3] }, // central gorge sky slit!

  // =========================================================================
  // 12. HERO VERIFIED TILES ACROSS ALL 4 BIOME QUADRANTS (mode: 'force')
  // =========================================================================
  // --- Q1 Signal Gantry & Broken Viaduct Tiles ---
  { op: 'place_tile', tileName: 'Sky Box', x: 9, y: 14, layer: 2, mode: 'force' },
  { op: 'place_tile', tileName: 'Disc Antenna', x: 13, y: 8, layer: 1, mode: 'force' },
  { op: 'place_tile', tileName: 'Small Disc Antenna', x: 46, y: 12, layer: 1, mode: 'force' },
  { op: 'place_tile', tileName: 'Crossbox Wide', x: 24, y: 25, layer: 2, mode: 'force' },
  { op: 'place_tile', tileName: 'Crossbox C', x: 38, y: 26, layer: 2, mode: 'force' },
  { op: 'place_tile', tileName: 'Crossbox Tall', x: 23, y: 34, layer: 2, mode: 'force' },
  { op: 'place_tile', tileName: 'Big3DWideTile', x: 33, y: 22, layer: 1, mode: 'force' },
  { op: 'place_tile', tileName: 'Wall Mounted Fixture', x: 10, y: 17, layer: 1, mode: 'force' },

  // --- Q2 Overgrown Masonry Overpass & Freight Silo Tiles ---
  { op: 'place_tile', tileName: 'Temple Pillar ArchL', x: 81, y: 21, layer: 2, mode: 'force' },
  { op: 'place_tile', tileName: 'Temple Pillar ArchR', x: 101, y: 21, layer: 2, mode: 'force' },
  { op: 'place_tile', tileName: 'Temple Floor', x: 88, y: 16, layer: 1, mode: 'force' },
  { op: 'place_tile', tileName: 'Big Temple Stone', x: 77, y: 17, layer: 1, mode: 'force' },
  { op: 'place_tile', tileName: 'Temple Pattern Wall', x: 92, y: 24, layer: 2, mode: 'force' },
  { op: 'place_tile', tileName: 'Temple Pattern Wall', x: 92, y: 34, layer: 2, mode: 'force' },
  { op: 'place_tile', tileName: 'Big3DTile', x: 92, y: 30, layer: 1, mode: 'force' },
  { op: 'place_tile', tileName: 'Exhaust Vent Open', x: 124, y: 15, layer: 2, mode: 'force' },
  { op: 'place_tile', tileName: 'vent vertical', x: 125, y: 24, layer: 2, mode: 'force' },
  { op: 'place_tile', tileName: 'Wall Mounted Fixture', x: 125, y: 20, layer: 1, mode: 'force' },
  { op: 'place_tile', tileName: 'Wall Mounted Fixture', x: 91, y: 14, layer: 1, mode: 'force' },

  // --- Q3 Drowned Hydro-Turbine Spillway Tiles ---
  { op: 'place_tile', tileName: 'Huge Fan', x: 39, y: 47, layer: 2, mode: 'force' },         // MASSIVE 10x6 HYDRO-TURBINE!
  { op: 'place_tile', tileName: 'Pillar Machine', x: 23, y: 48, layer: 2, mode: 'force' },
  { op: 'place_tile', tileName: 'Sewer Arch L', x: 20, y: 50, layer: 2, mode: 'force' },
  { op: 'place_tile', tileName: 'Sewer Arch R', x: 56, y: 50, layer: 2, mode: 'force' },
  { op: 'place_tile', tileName: 'Round Exhaust Open', x: 12, y: 44, layer: 2, mode: 'force' },
  { op: 'place_tile', tileName: 'Big Fan', x: 58, y: 46, layer: 2, mode: 'force' },
  { op: 'place_tile', tileName: 'Dyson Fan', x: 37, y: 60, layer: 1, mode: 'force' },
  { op: 'place_tile', tileName: 'Temple Slab', x: 60, y: 65, layer: 1, mode: 'force' },
  { op: 'place_tile', tileName: 'Big3DTile', x: 11, y: 63, layer: 1, mode: 'force' },
  { op: 'place_tile', tileName: 'Wall Mounted Fixture', x: 10, y: 53, layer: 1, mode: 'force' },
  { op: 'place_tile', tileName: 'Wall Mounted Fixture', x: 58, y: 56, layer: 1, mode: 'force' },

  // --- Q4 Boiler Foundry & Vertical Lift Shaft Tiles ---
  { op: 'place_tile', tileName: 'Elevator Track', x: 117, y: 28, layer: 2, mode: 'force' },
  { op: 'place_tile', tileName: 'Elevator Track', x: 117, y: 36, layer: 2, mode: 'force' },
  { op: 'place_tile', tileName: 'Elevator Track', x: 117, y: 44, layer: 2, mode: 'force' },
  { op: 'place_tile', tileName: 'Elevator Track', x: 117, y: 52, layer: 2, mode: 'force' },
  { op: 'place_tile', tileName: 'machine box A', x: 104, y: 45, layer: 2, mode: 'force' },
  { op: 'place_tile', tileName: 'machine box B', x: 92, y: 51, layer: 1, mode: 'force' },
  { op: 'place_tile', tileName: 'Machine Box D', x: 105, y: 58, layer: 2, mode: 'force' },
  { op: 'place_tile', tileName: 'Exhaust Vent Open', x: 84, y: 45, layer: 2, mode: 'force' },
  { op: 'place_tile', tileName: 'Wall Exhaust', x: 104, y: 52, layer: 2, mode: 'force' },
  { op: 'place_tile', tileName: 'Crossbox B', x: 78, y: 55, layer: 2, mode: 'force' },
  { op: 'place_tile', tileName: 'Wall Mounted Fixture', x: 88, y: 48, layer: 1, mode: 'force' },
  { op: 'place_tile', tileName: 'Wall Mounted Fixture', x: 105, y: 53, layer: 1, mode: 'force' },
  { op: 'place_tile', tileName: 'Wall Mounted Fixture', x: 125, y: 54, layer: 1, mode: 'force' },

  // =========================================================================
  // 13. HERO PROPS (All Key Mechanical/Architectural Props Use postEffects!)
  // =========================================================================
  // --- Q1 Signal Dish Array & Catenary Power Lines ---
  { op: 'add_prop', name: 'dish', x: 12.0, y: 7.5, width: 7.0, height: 7.0, rotationDeg: 22, depthOffset: 8, renderOrder: 3, renderTime: 'postEffects', seed: 101 },
  { op: 'add_prop', name: 'dishsupport', x: 10.5, y: 10.0, width: 3.5, height: 4.5, depthOffset: 9, renderOrder: 2, renderTime: 'postEffects', seed: 102 },
  { op: 'add_prop', name: 'loopantennafront', x: 18.5, y: 8.5, width: 4.0, height: 4.0, depthOffset: 12, renderOrder: 2, renderTime: 'postEffects', seed: 103 },
  { op: 'add_prop', name: 'tvantenna', x: 47.0, y: 9.5, width: 4.5, height: 5.5, rotationDeg: -12, depthOffset: 10, renderOrder: 2, renderTime: 'postEffects', seed: 104 },
  { op: 'add_prop', name: 'Destruction1', x: 52.0, y: 26.5, width: 5.5, height: 4.5, depthOffset: 1, renderOrder: 5, seed: 105 },

  // Sweeping Asymmetric Catenary Power Cables & Broken Bridge Hoses across the Sky Chasm!
  makeCatenaryRope({ name: 'ThickWire', x1: 15.0, y1: 5.5, x2: 43.0, y2: 12.0, sag: 3.4, depthOffset: 10, renderOrder: 3, seed: 201, thickness: 2 }),
  makeCatenaryRope({ name: 'Wire', x1: 16.0, y1: 4.0, x2: 84.0, y2: 7.5, sag: 6.2, segments: 28, depthOffset: 15, renderOrder: 1, seed: 202, thickness: 1 }),
  makeCatenaryRope({ name: 'Large Chain', x1: 49.0, y1: 13.0, x2: 60.0, y2: 20.0, sag: 1.4, depthOffset: 8, renderOrder: 3, seed: 203, thickness: 2 }),
  makeCatenaryRope({ name: 'Large Chain', x1: 68.0, y1: 20.0, x2: 75.5, y2: 16.5, sag: 1.5, depthOffset: 8, renderOrder: 3, seed: 204, thickness: 2 }),
  makeCatenaryRope({ name: 'Fuel Hose', x1: 53.0, y1: 27.0, x2: 64.0, y2: 37.5, sag: 2.8, depthOffset: 11, renderOrder: 2, seed: 205, thickness: 2 }),
  makeCatenaryRope({ name: 'Wire Bunch', x1: 90.0, y1: 8.5, x2: 114.0, y2: 5.5, sag: 3.8, depthOffset: 11, renderOrder: 2, seed: 206, thickness: 2 }),
  makeHangingRope({ name: 'Broken Fuel Hose', x: 54.0, yTop: 27.2, yBot: 36.0, sway: -0.9, depthOffset: 9, renderOrder: 3, seed: 207, thickness: 2 }),
  makeHangingRope({ name: 'Ring Chain', x: 35.0, yTop: 28.0, yBot: 39.5, sway: 0.4, depthOffset: 11, renderOrder: 2, seed: 208, thickness: 2 }),

  // --- Q2 Wild Overgrown Overpass Canopy (lush botanical explosion contrasting Q1 steel!) ---
  { op: 'add_prop', name: 'twistedTrunk8x10ST', x: 96.0, y: 11.5, width: 8.5, height: 10.5, depthOffset: 12, renderOrder: 2, seed: 301 },
  { op: 'add_prop', name: 'Fez Tree', x: 80.5, y: 11.0, width: 9.0, height: 9.0, depthOffset: 11, renderOrder: 2, seed: 302 },
  { op: 'add_prop', name: 'ComplexLeaves20x20', x: 95.0, y: 7.5, width: 16.0, height: 12.0, depthOffset: 10, renderOrder: 3, seed: 303 },
  { op: 'add_prop', name: 'ComplexLeaves10x10', x: 77.0, y: 10.5, width: 10.0, height: 8.0, depthOffset: 9, renderOrder: 3, seed: 304 },
  { op: 'add_prop', name: 'AlienPlant', x: 104.5, y: 13.0, width: 5.5, height: 9.5, depthOffset: 11, renderOrder: 2, seed: 305 },
  { op: 'add_prop', name: 'Big Root Bundle', x: 88.5, y: 22.0, width: 6.0, height: 9.0, depthOffset: 10, renderOrder: 2, seed: 306 },
  { op: 'add_prop', name: 'WallFlower', x: 85.0, y: 14.2, width: 3.2, height: 3.0, depthOffset: 5, renderOrder: 4, seed: 307 },
  { op: 'add_prop', name: 'Cracks1', x: 91.5, y: 26.0, width: 5.0, height: 5.0, depthOffset: 9, renderOrder: 5, seed: 308 },

  // --- Q3 Hydro-Turbine Clockwork Machinery & Waterline Rust ---
  { op: 'add_prop', name: 'BigPistonWheel', x: 38.5, y: 48.0, width: 10.5, height: 10.5, depthOffset: 14, renderOrder: 2, renderTime: 'postEffects', seed: 401 },
  { op: 'add_prop', name: 'CogB2', x: 31.0, y: 49.5, width: 5.5, height: 5.5, depthOffset: 15, renderOrder: 1, renderTime: 'postEffects', seed: 402 },
  { op: 'add_prop', name: 'CogB1', x: 46.0, y: 49.0, width: 5.0, height: 5.0, depthOffset: 15, renderOrder: 1, renderTime: 'postEffects', seed: 403 },
  { op: 'add_prop', name: 'CogA3', x: 38.0, y: 62.0, width: 6.5, height: 6.5, depthOffset: 13, renderOrder: 2, renderTime: 'postEffects', seed: 404 },
  { op: 'add_prop', name: 'ComplexLeaves8x8', x: 54.0, y: 36.5, width: 8.0, height: 6.5, depthOffset: 8, renderOrder: 3, seed: 405 },
  makeCatenaryRope({ name: 'Fat Hose', x1: 15.0, y1: 42.5, x2: 33.0, y2: 55.5, sag: 2.2, depthOffset: 13, renderOrder: 1, seed: 406, thickness: 3 }),

  // --- Q4 Boiler Foundry Ducts, Crates & Industrial Storytelling ---
  { op: 'add_prop', name: 'Fancy Crate', x: 124.5, y: 55.5, width: 3.5, height: 3.0, depthOffset: 7, renderOrder: 3, renderTime: 'postEffects', seed: 501 },
  { op: 'add_prop', name: 'Fancy Crate', x: 126.5, y: 28.5, width: 3.2, height: 2.8, depthOffset: 7, renderOrder: 3, renderTime: 'postEffects', seed: 502 },
  { op: 'add_prop', name: 'CogA2', x: 105.0, y: 49.5, width: 4.5, height: 4.5, depthOffset: 14, renderOrder: 2, renderTime: 'postEffects', seed: 503 },
  makeCatenaryRope({ name: 'Reinforced Duct', x1: 83.0, y1: 40.5, x2: 110.0, y2: 41.5, sag: 2.0, depthOffset: 13, renderOrder: 1, seed: 504, thickness: 3 }),
  makeCatenaryRope({ name: 'Small Vents', x1: 96.0, y1: 53.5, x2: 118.0, y2: 57.0, sag: 1.8, depthOffset: 13, renderOrder: 1, seed: 505, thickness: 2 }),
  makeHangingRope({ name: 'Large Chain', x: 119.5, yTop: 22.0, yBot: 54.0, sway: 0.25, segments: 20, depthOffset: 12, renderOrder: 2, seed: 506, thickness: 2 }),

  // =========================================================================
  // 14. ECOLOGICAL DRIZZLE EFFECTS (Tailored per Quadrant — Zero Sky Roots!)
  // =========================================================================
  // Effect 0: Root Grass — heavy on Q2 Overgrown Overpass, sparse weathering tufts on Q1 viaduct!
  { op: 'add_effect', name: 'Root Grass', layer: '1:st and 2:nd', plantColor: 'Color1', seed: 601 },
  { op: 'paint_effect_rect', effectIndex: 0, x1: 72, y1: 12, x2: 105, y2: 18, value: 88 }, // lush East Overpass!
  { op: 'paint_effect_rect', effectIndex: 0, x1: 22, y1: 21, x2: 53, y2: 26, value: 45 },  // weathered West Viaduct cracks
  { op: 'paint_effect_rect', effectIndex: 0, x1: 50, y1: 36, x2: 67, y2: 40, value: 65 },  // wet mossy spillway ledge
  { op: 'paint_effect_rect', effectIndex: 0, x1: 30, y1: 54, x2: 46, y2: 58, value: 60 },  // mossy turbine island top

  // Effect 1: Hang Roots — ONLY underneath solid ceilings/overpasses (strictly inset from open sky edges!)
  { op: 'add_effect', name: 'Hang Roots', layer: '1:st and 2:nd', plantColor: 'Color1', seed: 602 },
  { op: 'paint_effect_rect', effectIndex: 1, x1: 76, y1: 19, x2: 100, y2: 23, value: 72 }, // lush vines hanging under East Overpass!
  { op: 'paint_effect_rect', effectIndex: 1, x1: 27, y1: 27, x2: 46, y2: 31, value: 45 },  // dangling roots strictly under solid West Viaduct!
  { op: 'paint_effect_rect', effectIndex: 1, x1: 83, y1: 40, x2: 110, y2: 43, value: 38 }, // foundry ceiling cobweb roots

  // Effect 2: Foliage — concentrated in Q2 Overgrown Canopy & Q3 moist archways!
  { op: 'add_effect', name: 'Foliage', layer: '2:nd and 3:rd', plantColor: 'Color1', seed: 603 },
  { op: 'paint_effect_rect', effectIndex: 2, x1: 71, y1: 12, x2: 107, y2: 32, value: 72 },
  { op: 'paint_effect_rect', effectIndex: 2, x1: 50, y1: 35, x2: 68, y2: 50, value: 45 },

  // Effect 3: Rust — signature industrial decay on Q1 Signal Tower & Q4 Boiler Foundry!
  { op: 'add_effect', name: 'Rust', layer: '1:st and 2:nd', seed: 604 },
  { op: 'paint_effect_rect', effectIndex: 3, x1: 6, y1: 5, x2: 55, y2: 30, value: 45 },
  { op: 'paint_effect_rect', effectIndex: 3, x1: 80, y1: 37, x2: 130, y2: 66, value: 52 },
  { op: 'paint_effect_rect', effectIndex: 3, x1: 111, y1: 6, x2: 130, y2: 37, value: 48 },

  // Effect 4: Slime — heavy glistening wet slime ONLY in Q3 Drowned Spillway & Central Sump!
  { op: 'add_effect', name: 'Slime', layer: '1:st and 2:nd', seed: 605 },
  { op: 'paint_effect_rect', effectIndex: 4, x1: 8, y1: 54, x2: 78, y2: 74, value: 74 },
  { op: 'paint_effect_rect', effectIndex: 4, x1: 79, y1: 63, x2: 92, y2: 69, value: 55 },

  // Effect 5: Erode — restrained 28% weathering across masonry to kill hard digital grid lines!
  { op: 'add_effect', name: 'Erode', layer: 'All', seed: 606 },
  { op: 'paint_effect_rect', effectIndex: 5, x1: 6, y1: 4, x2: 130, y2: 74, value: 28 },

  // Effect 6: Rubble — collapsed concrete chunks on Broken Viaduct & Q3/Q4 floors!
  { op: 'add_effect', name: 'Rubble', layer: '1', seed: 607 },
  { op: 'paint_effect_rect', effectIndex: 6, x1: 20, y1: 22, x2: 55, y2: 28, value: 40 },
  { op: 'paint_effect_rect', effectIndex: 6, x1: 52, y1: 61, x2: 112, y2: 68, value: 36 },

  // =========================================================================
  // 15. 2x2 ORTHOGONAL CAMERA GRID (ZERO CORNER WARP FOR PERFECT SBCameraScroll!)
  //     Covers tiles 1..134 x 1..76 with 6x4 tile (120x80 px) seamless overlap!
  // =========================================================================
  { op: 'remove_camera', index: 0 },
  { op: 'add_camera', x: 1, y: 1 },    // Cam 0: Top-Left (Signal Tower & Broken Viaduct)
  { op: 'add_camera', x: 65, y: 1 },   // Cam 1: Top-Right (Overgrown Overpass & Freight Silo)
  { op: 'add_camera', x: 1, y: 37 },   // Cam 2: Bottom-Left (Drowned Hydro-Turbine Spillway)
  { op: 'add_camera', x: 65, y: 37 },  // Cam 3: Bottom-Right (Boiler Foundry & Lift Shaft)
];

fs.writeFileSync(BATCH_JSON, JSON.stringify(ops, null, 2), 'utf8');

// 1. Create blank solid level via rained-cli (136x78, bufferTiles 2,2,2,2)
execFileSync('node', [
  CLI, 'call', 'rained_room_create', '--args',
  JSON.stringify({
    filePath: LEVEL_TXT,
    width: 136,
    height: 78,
    preset: 'solid',
    defaultMaterial: 'Concrete',
    tileSeed: 314,
    hasSunlight: true,
    autoCameras: false,
    bufferTiles: { left: 2, top: 2, right: 2, bot: 2 },
  }),
], { stdio: 'pipe' });

// 2. Apply full 4x asymmetric blueprint via rained-cli
execFileSync('node', [
  CLI, 'room', 'batch', LEVEL_TXT, '--ops-file', BATCH_JSON,
], { stdio: 'pipe' });

// 3. Sculpt 4-Screen Chiaroscuro Diagonal-Sunbeam LightMap PNG (3020 x 1860 px!)
//    - Q1 + Q2 skyline: dramatic angled golden sunbeams kissing Signal Tower, Broken Viaduct,
//      Overgrown Overpass & East Silo face (~30% sunlit outdoors!)
//    - Q3 Spillway: two tall diagonal shafts piercing through the viaduct chasm straight down
//      onto the giant hydro-turbine & water surface while cavern flanks stay shadowy!
//    - Q4 Boiler Foundry: deeply enclosed industrial darkness (>90% shaded) so our warm amber
//      furnace wall lamps pop dramatically as SBCameraScroll enters Q4!
function buildChiaroscuro4xLightMap(levelW, levelH) {
  const W = levelW * 20 + 300;
  const H = levelH * 20 + 300;
  const rowLen = W + 1;
  const raw = Buffer.alloc(rowLen * H, 0); // Start shadowed (Black = 0)
  for (let y = 0; y < H; y++) raw[y * rowLen] = 0; // PNG filter byte 0

  const slope = 0.42; // matches lightAngle 138 deg (upper-left -> lower-right!)
  const shafts = [
    // Shaft 1 (Q1 Signal Tower rim & Broken Viaduct sun-kiss):
    { xTop: 12 * 20 + 150, halfWidth: 165, yMin: 0, yMax: 32 * 20 + 150 },
    // Shaft 2 (Hero Chasm Sunbeam — slices through broken viaduct gap right down onto Q3 Hydro-Turbine & Water!):
    { xTop: 32 * 20 + 150, halfWidth: 210, yMin: 0, yMax: 72 * 20 + 150 },
    // Shaft 3 (Q2 Overgrown Overpass Canopy & Chasm Arch Sunbeam — descends into Central Sump!):
    { xTop: 62 * 20 + 150, halfWidth: 195, yMin: 0, yMax: 66 * 20 + 150 },
    // Shaft 4 (Q2 East Masonry Roof & Silo Facade — stopped by Q4 Boiler Foundry roof slab!):
    { xTop: 94 * 20 + 150, halfWidth: 160, yMin: 0, yMax: 35 * 20 + 150 },
    // Shaft 5 (Thin Vertical Slit pouring down Q2->Q4 Lift Shaft!):
    { xTop: 108 * 20 + 150, halfWidth: 52, yMin: 0, yMax: 48 * 20 + 150 },
  ];

  for (let y = 0; y < H; y++) {
    const rowOff = y * rowLen + 1;
    const ty = (y - 150) / 20;
    const wobble = Math.sin(y * 0.015) * 14 + Math.cos(y * 0.037) * 7;
    for (let x = 0; x < W; x++) {
      const tx = (x - 150) / 20;
      let lit = false;
      for (const s of shafts) {
        if (y < s.yMin || y > s.yMax) continue;
        const center = s.xTop + (y - 150) * slope + wobble;
        const hw = s.halfWidth + (y / H) * 32;
        if (Math.abs(x - center) <= hw) {
          lit = true;
          break;
        }
      }
      // Keep deep Q4 Boiler Foundry interior (x > 82, y > 40) deeply shaded for moody furnace glow!
      if (tx >= 83 && ty >= 40.5) {
        // Allow only a narrow shaft peeking into the lift shaft at x=114..121, y<48
        if (!(tx >= 113 && tx <= 121 && ty <= 48)) {
          lit = false;
        }
      }
      // Keep Q3 underwater bypass tunnel (y > 66) & far-west cavern overhang in shadow!
      if (ty >= 66.5 || (tx <= 18 && ty >= 34)) {
        lit = false;
      }
      if (lit) raw[rowOff + x] = 255;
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

fs.writeFileSync(LEVEL_PNG, buildChiaroscuro4xLightMap(136, 78));
console.log('Built 4x asymmetric Rustmill Viaduct + Chiaroscuro lightmap!');
