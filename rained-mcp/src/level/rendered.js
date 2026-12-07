import fs from 'node:fs';

/**
 * Parser for RENDERED Rain World game room .txt files (e.g. world/su-rooms/su_a02.txt),
 * distinct from Rained/Drizzle editable source .txt files.
 * Allows inspecting vanilla/Downpour/Watcher rooms and cross-validating world_XX.txt entrance parity.
 */
export function isRenderedRoomText(text) {
  const firstLine = String(text).split(/\r?\n/)[0]?.trim() || '';
  return firstLine.length > 0 && !firstLine.startsWith('[');
}

export function parseRenderedRoomText(text) {
  const lines = String(text).replace(/\r\n/g, '\n').split('\n');
  const roomName = (lines[0] || '').trim();
  const dimParts = (lines[1] || '').trim().split('|');
  const [wStr, hStr] = (dimParts[0] || '0*0').split('*');
  const width = Number.parseInt(wStr, 10) || 0;
  const height = Number.parseInt(hStr, 10) || 0;
  const waterLevel = Number.parseInt(dimParts[1] ?? '-1', 10);
  const waterInFront = Number.parseInt(dimParts[2] ?? '0', 10) !== 0;

  // Line 4 (index 3): camera positions "x1,y1|x2,y2|..."
  const camLine = (lines[3] || '').trim();
  const cameras = camLine
    ? camLine.split('|').filter(Boolean).map((pair) => {
        const [x, y] = pair.split(',').map(Number);
        return { x, y };
      })
    : [];

  const borderLine = (lines[4] || '').trim();
  const borderType = borderLine.startsWith('Border:') ? borderLine.slice(7).trim() : borderLine;

  // Line 12 (index 11): column-major tile definitions separated by '|'
  // Each cell is comma-separated ints: first int is terrain (0=Air, 1=Solid, 2=Slope, 3=Floor, 4=ShortcutEntrance),
  // remaining ints are flags: 1=VBeam, 2=HBeam, 3=ShortcutDot, 4=RoomExit, 5=CreatureDen, 6=WallBehind, 7=Hive, 8=Waterfall, 9=WhackAMole, 10=GarbageHole, 11=WormGrass, 12=ScavHole
  const tileLine = (lines[11] || '').trim();
  const rawCells = tileLine ? tileLine.split('|') : [];

  const grid = Array.from({ length: width }, () => Array.from({ length: height }, () => ({ terrain: 0, flags: [] })));
  let solidCount = 0;
  let slopeCount = 0;
  let platformCount = 0;
  let shortcutEntranceCount = 0;
  let roomExitCount = 0;
  let creatureDenCount = 0;
  let scavHoleCount = 0;
  const roomExits = [];
  const creatureDens = [];

  let idx = 0;
  for (let x = 0; x < width; x++) {
    for (let y = 0; y < height; y++) {
      const token = rawCells[idx++] || '0';
      const parts = token.split(',').filter(Boolean).map((n) => Number.parseInt(n, 10));
      const terrain = parts[0] ?? 0;
      const flags = parts.slice(1);
      grid[x][y] = { terrain, flags };

      if (terrain === 1) solidCount++;
      else if (terrain === 2) slopeCount++;
      else if (terrain === 3) platformCount++;
      else if (terrain === 4) shortcutEntranceCount++;

      if (flags.includes(4)) {
        roomExitCount++;
        roomExits.push([x, y]);
      }
      if (flags.includes(5)) {
        creatureDenCount++;
        creatureDens.push([x, y]);
      }
      if (flags.includes(12)) {
        scavHoleCount++;
      }
    }
  }

  return {
    format: 'rendered_game_room',
    roomName,
    width,
    height,
    hasWater: waterLevel >= 0,
    waterLevel,
    waterInFront,
    borderType,
    cameraCount: cameras.length,
    cameras,
    counts: {
      solid: solidCount,
      slopes: slopeCount,
      platforms: platformCount,
      shortcutEntrances: shortcutEntranceCount,
      roomExits: roomExitCount,
      creatureDens: creatureDenCount,
      scavengerHoles: scavHoleCount,
    },
    roomExits,
    creatureDens,
    grid,
  };
}

export function loadRenderedRoom(filePath) {
  return parseRenderedRoomText(fs.readFileSync(filePath, 'utf8'));
}

export function renderRenderedRoomAscii(room, options = {}) {
  const showRulers = options.rulers !== false;
  const lines = [`=== ${room.roomName} (Rendered Game Room) | ${room.width}x${room.height} ===`];
  const yPad = String(Math.max(0, room.height - 1)).length;

  if (showRulers) {
    let tens = ' '.repeat(yPad + 2);
    let ones = ' '.repeat(yPad + 2);
    for (let x = 0; x < room.width; x++) {
      tens += x % 10 === 0 ? String(Math.floor(x / 10) % 10) : ' ';
      ones += String(x % 10);
    }
    lines.push(tens, ones);
  }

  for (let y = 0; y < room.height; y++) {
    let row = showRulers ? `${String(y).padStart(yPad, ' ')}: ` : '';
    for (let x = 0; x < room.width; x++) {
      const c = room.grid[x][y];
      let ch = '.';
      if (c.flags.includes(4)) ch = 'E';
      else if (c.flags.includes(5)) ch = 'D';
      else if (c.flags.includes(12)) ch = 'S';
      else if (c.terrain === 4) ch = 'O';
      else if (c.flags.includes(3)) ch = '*';
      else if (c.terrain === 1) ch = '#';
      else if (c.terrain === 2) ch = '/';
      else if (c.terrain === 3) ch = '=';
      else if (c.flags.includes(1) && c.flags.includes(2)) ch = '+';
      else if (c.flags.includes(2)) ch = '-';
      else if (c.flags.includes(1)) ch = '|';
      else if (c.flags.includes(7)) ch = 'H';
      else if (c.flags.includes(8)) ch = 'W';
      else if (c.flags.includes(11)) ch = 'w';
      else if (c.flags.includes(6)) ch = ',';
      row += ch;
    }
    lines.push(row);
  }

  return lines.join('\n');
}
