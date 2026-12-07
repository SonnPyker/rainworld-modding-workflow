import { GEO_TYPE, OBJECT_TYPE, CAMERA_SIZE } from './constants.js';

export const ASCII_LEGEND = [
  '# Solid  . Air  = Platform  G Glass  \\ / Floor slopes (NE/NW)  > < Ceiling slopes (SE/SW)',
  'O ShortcutEntrance  * ShortcutDot  E RoomExit  D CreatureDen  S ScavHole  M MoleHole',
  '+ H+V Beam  - H-Beam  | V-Beam  H BatHive  W Waterfall  w WormGrass  g GarbageWorm',
  '~ WaterLevel (in air)  r Rock  ^ Spear  : Crack  ! ForbidFlyChain',
].join('\n');

function cellGlyph(cell, isWaterLine = false) {
  const o = cell.objects;
  if (o.has(OBJECT_TYPE.ENTRANCE)) return 'E';
  if (o.has(OBJECT_TYPE.CREATURE_DEN)) return 'D';
  if (o.has(OBJECT_TYPE.SCAVENGER_HOLE)) return 'S';
  if (o.has(OBJECT_TYPE.WHACK_A_MOLE_HOLE)) return 'M';
  if (cell.geo === GEO_TYPE.SHORTCUT_ENTRANCE) return 'O';
  if (o.has(OBJECT_TYPE.SHORTCUT)) return '*';

  if (cell.geo === GEO_TYPE.SOLID) {
    if (o.has(OBJECT_TYPE.CRACK)) return ':';
    if (o.has(OBJECT_TYPE.GARBAGE_WORM)) return 'g';
    return '#';
  }
  if (cell.geo === GEO_TYPE.GLASS) return 'G';
  if (cell.geo === GEO_TYPE.SLOPE_RIGHT_UP) return '\\';
  if (cell.geo === GEO_TYPE.SLOPE_LEFT_UP) return '/';
  if (cell.geo === GEO_TYPE.SLOPE_RIGHT_DOWN) return '>';
  if (cell.geo === GEO_TYPE.SLOPE_LEFT_DOWN) return '<';
  if (cell.geo === GEO_TYPE.PLATFORM) return '=';

  // Air cell objects
  const hasH = o.has(OBJECT_TYPE.HORIZONTAL_BEAM);
  const hasV = o.has(OBJECT_TYPE.VERTICAL_BEAM);
  if (hasH && hasV) return '+';
  if (hasH) return '-';
  if (hasV) return '|';
  if (o.has(OBJECT_TYPE.HIVE)) return 'H';
  if (o.has(OBJECT_TYPE.WATERFALL)) return 'W';
  if (o.has(OBJECT_TYPE.WORM_GRASS)) return 'w';
  if (o.has(OBJECT_TYPE.GARBAGE_WORM)) return 'g';
  if (o.has(OBJECT_TYPE.ROCK)) return 'r';
  if (o.has(OBJECT_TYPE.SPEAR)) return '^';
  if (o.has(OBJECT_TYPE.FORBID_FLY_CHAIN)) return '!';

  if (isWaterLine) return '~';
  return '.';
}

function compositeGlyph(level, x, y, isWaterLine) {
  const c0 = level.layers[0][x][y];
  const g0 = cellGlyph(c0, isWaterLine);
  if (g0 !== '.' && g0 !== '~') return g0;
  const c1 = level.layers[1][x][y];
  if (c1.geo !== GEO_TYPE.AIR) return ',';
  const c2 = level.layers[2][x][y];
  if (c2.geo !== GEO_TYPE.AIR) return '`';
  return g0;
}

/**
 * Renders a crisp ASCII map of a Rained level so an AI agent can visually inspect room geometry
 * without needing large raster images.
 */
export function renderLevelAscii(level, options = {}) {
  const layerOpt = options.layer ?? 1; // 1, 2, 3, or 'composite'
  const showRulers = options.rulers !== false;
  const showLegend = options.legend !== false;
  const showCameras = Boolean(options.showCameras);
  const cropToPlayable = Boolean(options.playableOnly);

  let x0 = options.x ?? (cropToPlayable ? level.bufferTiles.left : 0);
  let y0 = options.y ?? (cropToPlayable ? level.bufferTiles.top : 0);
  let x1 = options.width != null
    ? x0 + options.width - 1
    : (cropToPlayable ? level.width - level.bufferTiles.right - 1 : level.width - 1);
  let y1 = options.height != null
    ? y0 + options.height - 1
    : (cropToPlayable ? level.height - level.bufferTiles.bot - 1 : level.height - 1);

  x0 = Math.max(0, Math.min(level.width - 1, Math.trunc(x0)));
  y0 = Math.max(0, Math.min(level.height - 1, Math.trunc(y0)));
  x1 = Math.max(x0, Math.min(level.width - 1, Math.trunc(x1)));
  y1 = Math.max(y0, Math.min(level.height - 1, Math.trunc(y1)));

  // Water row in level coordinates (waterLevel is measured from bottom of playable border/level)
  const waterRowY = level.hasWater ? (level.height - level.bufferTiles.bot - level.waterLevel) : -9999;

  // Optional camera corner markers
  const camCorners = new Map();
  if (showCameras) {
    level.cameras.forEach((cam, idx) => {
      const cx = Math.round(cam.x);
      const cy = Math.round(cam.y);
      const cx2 = Math.round(cam.x + CAMERA_SIZE.width - 1);
      const cy2 = Math.round(cam.y + CAMERA_SIZE.height - 1);
      const tag = String(idx % 10);
      camCorners.set(`${cx},${cy}`, tag);
      camCorners.set(`${cx2},${cy}`, tag);
      camCorners.set(`${cx},${cy2}`, tag);
      camCorners.set(`${cx2},${cy2}`, tag);
    });
  }

  const lines = [];
  const label = layerOpt === 'composite' ? 'Composite (L1 + ,=L2 + `=L3)' : `Layer ${layerOpt}`;
  lines.push(`=== ${level.name || 'Level'} | ${level.width}x${level.height} | ${label} | View (${x0},${y0})..(${x1},${y1}) ===`);

  const yPad = String(y1).length;
  const prefixPad = showRulers ? ' '.repeat(yPad + 2) : '';

  if (showRulers) {
    let tens = prefixPad;
    let ones = prefixPad;
    for (let x = x0; x <= x1; x++) {
      tens += (x % 10 === 0) ? String(Math.floor(x / 10) % 10) : ' ';
      ones += String(x % 10);
    }
    lines.push(tens);
    lines.push(ones);
  }

  const layerIdx = layerOpt === 'composite' ? -1 : Math.max(0, Math.min(2, Number(layerOpt) - 1));

  for (let y = y0; y <= y1; y++) {
    let row = showRulers ? `${String(y).padStart(yPad, ' ')}: ` : '';
    const isWaterLine = layerIdx <= 0 && level.hasWater && y === waterRowY;
    for (let x = x0; x <= x1; x++) {
      if (showCameras && camCorners.has(`${x},${y}`)) {
        row += camCorners.get(`${x},${y}`);
      } else if (layerIdx === -1) {
        row += compositeGlyph(level, x, y, isWaterLine);
      } else {
        row += cellGlyph(level.layers[layerIdx][x][y], isWaterLine);
      }
    }
    lines.push(row);
  }

  if (showLegend) {
    lines.push('');
    lines.push(ASCII_LEGEND);
    if (layerOpt === 'composite') {
      lines.push('Composite extras: , Layer 2 solid/geo  ` Layer 3 solid/geo');
    }
  }

  return lines.join('\n');
}
