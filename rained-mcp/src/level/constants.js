export const LAYER_COUNT = 3;
export const TILE_PIXEL_SIZE = 20;

export const CAMERA_SIZE = Object.freeze({ width: 70, height: 40 });
export const CAMERA_WIDESCREEN_SIZE = Object.freeze({ width: 68.3, height: 38.4 });
export const CAMERA_STANDARD_SIZE = Object.freeze({ width: 51.2, height: 38.4 });

export const GEO_TYPE = Object.freeze({
  AIR: 0,
  SOLID: 1,
  SLOPE_RIGHT_UP: 2,   // NE: solid bottom-left (◣), visual slope '\'
  SLOPE_LEFT_UP: 3,    // NW: solid bottom-right (◢), visual slope '/'
  SLOPE_RIGHT_DOWN: 4, // SE: solid top-left (◤), ceiling slope '>'
  SLOPE_LEFT_DOWN: 5,  // SW: solid top-right (◥), ceiling slope '<'
  PLATFORM: 6,
  SHORTCUT_ENTRANCE: 7,
  GLASS: 9,
});

export const GEO_NAMES = Object.freeze({
  0: 'air',
  1: 'solid',
  2: 'slope_right_up',
  3: 'slope_left_up',
  4: 'slope_right_down',
  5: 'slope_left_down',
  6: 'platform',
  7: 'shortcut_entrance',
  9: 'glass',
});

const GEO_ALIASES = new Map([
  ['0', 0], ['air', 0], ['empty', 0],
  ['1', 1], ['solid', 1], ['wall', 1], ['block', 1],
  ['2', 2], ['slope_right_up', 2], ['sloperightup', 2], ['slope_ne', 2], ['ne', 2],
  ['3', 3], ['slope_left_up', 3], ['slopeleftup', 3], ['slope_nw', 3], ['nw', 3],
  ['4', 4], ['slope_right_down', 4], ['sloperightdown', 4], ['slope_se', 4], ['se', 4],
  ['5', 5], ['slope_left_down', 5], ['slopeleftdown', 5], ['slope_sw', 5], ['sw', 5],
  ['6', 6], ['platform', 6], ['floor', 6], ['halfblock', 6], ['half_block', 6],
  ['7', 7], ['shortcut_entrance', 7], ['shortcutentrance', 7], ['pipe_entrance', 7],
  ['9', 9], ['glass', 9], ['invisible', 9], ['invisible_wall', 9],
]);

export function parseGeoType(value) {
  if (typeof value === 'number') {
    if (value in GEO_NAMES) return value;
    throw new Error(`Invalid geo type number: ${value}`);
  }
  const key = String(value).trim().toLowerCase().replace(/[\s-]+/g, '_');
  if (GEO_ALIASES.has(key)) return GEO_ALIASES.get(key);
  throw new Error(`Unknown geo type '${value}'. Valid: ${Object.values(GEO_NAMES).join(', ')}`);
}

// 1-based LevelObject IDs matching Rained VanillaFileFormat.cs & Lua OBJECT_TYPE
export const OBJECT_TYPE = Object.freeze({
  HORIZONTAL_BEAM: 1,
  VERTICAL_BEAM: 2,
  HIVE: 3,
  // 4 is auto-serialized with ShortcutEntrance
  SHORTCUT: 5,
  ENTRANCE: 6,
  CREATURE_DEN: 7,
  ROCK: 9,
  SPEAR: 10,
  CRACK: 11,
  FORBID_FLY_CHAIN: 12,
  GARBAGE_WORM: 13,
  WATERFALL: 18,
  WHACK_A_MOLE_HOLE: 19,
  WORM_GRASS: 20,
  SCAVENGER_HOLE: 21,
});

export const OBJECT_NAMES = Object.freeze({
  1: 'horizontal_beam',
  2: 'vertical_beam',
  3: 'hive',
  5: 'shortcut',
  6: 'entrance',
  7: 'creature_den',
  9: 'rock',
  10: 'spear',
  11: 'crack',
  12: 'forbid_fly_chain',
  13: 'garbage_worm',
  18: 'waterfall',
  19: 'whack_a_mole_hole',
  20: 'worm_grass',
  21: 'scavenger_hole',
});

const OBJECT_ALIASES = new Map([
  ['1', 1], ['horizontal_beam', 1], ['hbeam', 1], ['hpole', 1], ['horizontal_pole', 1], ['beam_h', 1],
  ['2', 2], ['vertical_beam', 2], ['vbeam', 2], ['vpole', 2], ['vertical_pole', 2], ['beam_v', 2],
  ['3', 3], ['hive', 3], ['batfly_hive', 3], ['bathive', 3],
  ['5', 5], ['shortcut', 5], ['shortcut_dot', 5], ['pipe', 5], ['dot', 5],
  ['6', 6], ['entrance', 6], ['room_entrance', 6], ['exit', 6], ['room_exit', 6], ['player_entrance', 6],
  ['7', 7], ['creature_den', 7], ['den', 7], ['dragon_den', 7],
  ['9', 9], ['rock', 9],
  ['10', 10], ['spear', 10],
  ['11', 11], ['crack', 11], ['fissure', 11],
  ['12', 12], ['forbid_fly_chain', 12], ['no_batfly', 12], ['nobatfly', 12],
  ['13', 13], ['garbage_worm', 13], ['garbage_hole', 13],
  ['18', 18], ['waterfall', 18],
  ['19', 19], ['whack_a_mole_hole', 19], ['whack_a_mole', 19], ['mole_hole', 19],
  ['20', 20], ['worm_grass', 20], ['wormgrass', 20],
  ['21', 21], ['scavenger_hole', 21], ['scav_hole', 21], ['scav', 21],
]);

export function parseObjectType(value) {
  if (typeof value === 'number') {
    if (value in OBJECT_NAMES) return value;
    throw new Error(`Invalid object type number: ${value}`);
  }
  const key = String(value).trim().toLowerCase().replace(/[\s-]+/g, '_');
  if (OBJECT_ALIASES.has(key)) return OBJECT_ALIASES.get(key);
  throw new Error(`Unknown object type '${value}'. Valid: ${Object.values(OBJECT_NAMES).join(', ')}`);
}

export const SHORTCUT_OBJECTS = new Set([
  OBJECT_TYPE.SHORTCUT,
  OBJECT_TYPE.ENTRANCE,
  OBJECT_TYPE.CREATURE_DEN,
  OBJECT_TYPE.WHACK_A_MOLE_HOLE,
  OBJECT_TYPE.SCAVENGER_HOLE,
]);

export const EFFECT_LAYER_MODES = ['All', '1', '2', '3', '1:st and 2:nd', '2:nd and 3:rd'];
export const PLANT_COLOR_MODES = ['Color1', 'Color2', 'Dead'];
export const MOSAIC_INTENSITIES = ['None', 'Low', 'Medium', 'High', 'Random'];

export function normalizeLayer(layer) {
  const n = Number(layer);
  if (n === 1 || n === 2 || n === 3) return n - 1; // 1-based user input -> 0-based internal
  throw new Error(`Layer must be 1, 2, or 3 (got ${layer})`);
}
