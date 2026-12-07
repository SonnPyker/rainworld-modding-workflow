import fs from 'node:fs';
import path from 'node:path';

/**
 * Parser & serializer for Rain World map_XX.txt files.
 * Format:
 *   ROOM_NAME: canonX><canonY><devX><devY><layer><subregion
 *   Connection: roomA,roomB,xA,yA,xB,yB,dirA,dirB
 */
export function parseMapText(text) {
  const lines = String(text).replace(/\r\n/g, '\n').split('\n');
  const rooms = [];
  const connections = [];
  const other = [];

  for (const raw of lines) {
    const trimmed = raw.trim();
    if (!trimmed) continue;

    if (trimmed.startsWith('Connection:')) {
      const parts = trimmed.slice('Connection:'.length).trim().split(',');
      connections.push({
        roomA: parts[0]?.trim() || '',
        roomB: parts[1]?.trim() || '',
        xA: Number(parts[2] ?? 0),
        yA: Number(parts[3] ?? 0),
        xB: Number(parts[4] ?? 0),
        yB: Number(parts[5] ?? 0),
        dirA: Number(parts[6] ?? 0),
        dirB: Number(parts[7] ?? 0),
      });
    } else if (trimmed.includes('><') && trimmed.includes(':')) {
      const idx = trimmed.indexOf(':');
      const name = trimmed.slice(0, idx).trim();
      const fields = trimmed.slice(idx + 1).trim().split('><');
      rooms.push({
        name,
        canonX: Number(fields[0] ?? 0),
        canonY: Number(fields[1] ?? 0),
        devX: Number(fields[2] ?? 0),
        devY: Number(fields[3] ?? 0),
        layer: Number(fields[4] ?? 0),
        subregion: fields[5] ?? '',
      });
    } else {
      other.push(trimmed);
    }
  }

  return { rooms, connections, other };
}

export function serializeMapText(mapData) {
  const out = [];
  for (const r of mapData.rooms || []) {
    out.push(`${r.name}: ${r.canonX}><${r.canonY}><${r.devX}><${r.devY}><${r.layer}><${r.subregion ?? ''}`);
  }
  for (const c of mapData.connections || []) {
    out.push(`Connection: ${c.roomA},${c.roomB},${c.xA},${c.yA},${c.xB},${c.yB},${c.dirA},${c.dirB}`);
  }
  for (const line of mapData.other || []) {
    out.push(line);
  }
  return out.join('\n') + '\n';
}

export function loadMapFile(filePath) {
  return parseMapText(fs.readFileSync(path.resolve(filePath), 'utf8'));
}

export function saveMapFile(mapData, filePath) {
  const abs = path.resolve(filePath);
  fs.mkdirSync(path.dirname(abs), { recursive: true });
  fs.writeFileSync(abs, serializeMapText(mapData), 'utf8');
  return abs;
}
