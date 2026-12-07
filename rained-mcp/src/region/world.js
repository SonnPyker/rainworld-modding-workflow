import fs from 'node:fs';
import path from 'node:path';
import { loadLevel } from '../level/format.js';
import { computeRoomNodes } from '../level/nodes.js';
import { isRenderedRoomText, parseRenderedRoomText } from '../level/rendered.js';

export const VALID_ROOM_TAGS = new Set([
  'SHELTER',
  'ANCIENTSHELTER',
  'GATE',
  'SWARMROOM',
  'PERF_HEAVY',
  'SCAVOUTPOST',
  'SCAVTRADER',
  'NOTRACKERS',
  'ARENA',
]);

/**
 * Parses a Rain World world_XX.txt file (vanilla, Downpour/MSC, and Watcher 1.10+ compatible).
 */
export function parseWorldText(text) {
  const lines = String(text).replace(/\r\n/g, '\n').split('\n');
  const conditionalLinks = [];
  const rooms = [];
  const creatures = [];
  const batBlockages = [];
  const extraSections = [];

  let section = null;
  let currentExtra = null;

  for (let i = 0; i < lines.length; i++) {
    const raw = lines[i];
    const trimmed = raw.trim();
    if (!trimmed || trimmed.startsWith('//')) continue;

    if (trimmed === 'CONDITIONAL LINKS') { section = 'CONDITIONAL_LINKS'; continue; }
    if (trimmed === 'END CONDITIONAL LINKS') { section = null; continue; }
    if (trimmed === 'ROOMS') { section = 'ROOMS'; continue; }
    if (trimmed === 'END ROOMS') { section = null; continue; }
    if (trimmed === 'CREATURES') { section = 'CREATURES'; continue; }
    if (trimmed === 'END CREATURES') { section = null; continue; }
    if (trimmed === 'BAT MIGRATION BLOCKAGES') { section = 'BAT_BLOCKAGES'; continue; }
    if (trimmed === 'END BAT MIGRATION BLOCKAGES') { section = null; continue; }

    if (section === 'CONDITIONAL_LINKS') {
      const parts = trimmed.split(':').map((s) => s.trim());
      if (parts.length >= 3) {
        const slugcat = parts[0];
        const second = parts[1];
        if (second === 'EXCLUSIVEROOM' || second === 'HIDEROOM') {
          conditionalLinks.push({ kind: second, slugcat, room: parts[2], raw: trimmed });
        } else if (second === 'REPLACEROOM' && parts.length >= 4) {
          conditionalLinks.push({ kind: 'REPLACEROOM', slugcat, room: parts[2], to: parts[3], raw: trimmed });
        } else if (parts.length >= 4) {
          conditionalLinks.push({ kind: 'LINK', slugcat, room: parts[1], fromOrIndex: parts[2], to: parts[3], raw: trimmed });
        } else {
          conditionalLinks.push({ kind: 'RAW', raw: trimmed });
        }
      } else {
        conditionalLinks.push({ kind: 'RAW', raw: trimmed });
      }
      continue;
    }

    if (section === 'ROOMS') {
      const parts = trimmed.split(':').map((s) => s.trim());
      const name = parts[0];
      const connStr = parts[1] ?? '';
      const connections = connStr
        ? connStr.split(',').map((s) => s.trim()).filter(Boolean)
        : [];
      const tags = parts.slice(2).flatMap((seg) => seg.split(',').map((s) => s.trim()).filter(Boolean));
      rooms.push({ name, connections, tags });
      continue;
    }

    if (section === 'CREATURES') {
      let slugcats = null;
      let rest = trimmed;
      const slugMatch = rest.match(/^\(([^)]+)\)\s*(.*)$/);
      if (slugMatch) {
        slugcats = slugMatch[1].split(',').map((s) => s.trim()).filter(Boolean);
        rest = slugMatch[2];
      }
      if (rest.startsWith('LINEAGE')) {
        const parts = rest.split(':').map((s) => s.trim());
        creatures.push({
          kind: 'LINEAGE',
          slugcats,
          room: parts[1] || '',
          den: parts[2] || '',
          spawns: (parts[3] || '').split(',').map((s) => s.trim()).filter(Boolean),
          raw: trimmed,
        });
      } else {
        const colonIdx = rest.indexOf(':');
        if (colonIdx !== -1) {
          const room = rest.slice(0, colonIdx).trim();
          const spawnPart = rest.slice(colonIdx + 1).trim();
          creatures.push({
            kind: 'SPAWN',
            slugcats,
            room,
            spawns: spawnPart.split(',').map((s) => s.trim()).filter(Boolean),
            raw: trimmed,
          });
        } else {
          creatures.push({ kind: 'RAW', slugcats, raw: trimmed });
        }
      }
      continue;
    }

    if (section === 'BAT_BLOCKAGES') {
      batBlockages.push(trimmed);
      continue;
    }

    // Unknown top-level section preservation
    if (/^[A-Z0-9 _-]+$/.test(trimmed) && !trimmed.startsWith('END ')) {
      currentExtra = { header: trimmed, lines: [] };
      extraSections.push(currentExtra);
    } else if (trimmed.startsWith('END ')) {
      currentExtra = null;
    } else if (currentExtra) {
      currentExtra.lines.push(trimmed);
    }
  }

  return {
    conditionalLinks,
    rooms,
    creatures,
    batBlockages,
    extraSections,
  };
}

export function serializeWorldText(world) {
  const out = [];

  if (world.conditionalLinks && world.conditionalLinks.length > 0) {
    out.push('CONDITIONAL LINKS');
    for (const cl of world.conditionalLinks) {
      if (cl.kind === 'EXCLUSIVEROOM' || cl.kind === 'HIDEROOM') {
        out.push(`${cl.slugcat} : ${cl.kind} : ${cl.room}`);
      } else if (cl.kind === 'REPLACEROOM') {
        out.push(`${cl.slugcat} : REPLACEROOM : ${cl.room} : ${cl.to}`);
      } else if (cl.kind === 'LINK') {
        out.push(`${cl.slugcat} : ${cl.room} : ${cl.fromOrIndex} : ${cl.to}`);
      } else if (cl.raw) {
        out.push(cl.raw);
      }
    }
    out.push('END CONDITIONAL LINKS');
    out.push('');
  }

  out.push('ROOMS');
  for (const r of world.rooms || []) {
    const conn = (r.connections || []).join(', ');
    if (r.tags && r.tags.length > 0) {
      out.push(`${r.name} : ${conn} : ${r.tags.join(', ')}`);
    } else {
      out.push(`${r.name} : ${conn}`);
    }
  }
  out.push('END ROOMS');
  out.push('');

  out.push('CREATURES');
  for (const c of world.creatures || []) {
    const prefix = c.slugcats && c.slugcats.length > 0 ? `(${c.slugcats.join(',')})` : '';
    if (c.kind === 'LINEAGE') {
      out.push(`${prefix}LINEAGE : ${c.room} : ${c.den} : ${(c.spawns || []).join(', ')}`);
    } else if (c.kind === 'SPAWN') {
      out.push(`${prefix}${c.room} : ${(c.spawns || []).join(', ')}`);
    } else if (c.raw) {
      out.push(c.raw);
    }
  }
  out.push('END CREATURES');
  out.push('');

  out.push('BAT MIGRATION BLOCKAGES');
  for (const b of world.batBlockages || []) {
    out.push(b);
  }
  out.push('END BAT MIGRATION BLOCKAGES');

  for (const sec of world.extraSections || []) {
    out.push('');
    out.push(sec.header);
    for (const line of sec.lines) out.push(line);
    out.push(`END ${sec.header}`);
  }

  return out.join('\n') + '\n';
}

export function loadWorldFile(filePath) {
  return parseWorldText(fs.readFileSync(path.resolve(filePath), 'utf8'));
}

export function saveWorldFile(world, filePath) {
  const abs = path.resolve(filePath);
  fs.mkdirSync(path.dirname(abs), { recursive: true });
  fs.writeFileSync(abs, serializeWorldText(world), 'utf8');
  return abs;
}

export function addOrUpdateRoom(world, { name, connections = [], tags = [] }) {
  const upper = String(name).trim();
  const idx = world.rooms.findIndex((r) => r.name.toUpperCase() === upper.toUpperCase());
  const entry = {
    name: upper,
    connections: connections.map((c) => String(c).trim()),
    tags: tags.map((t) => String(t).trim().toUpperCase()).filter(Boolean),
  };
  if (idx >= 0) {
    world.rooms[idx] = entry;
    return { action: 'updated', room: entry };
  }
  world.rooms.push(entry);
  return { action: 'added', room: entry };
}

export function connectRooms(world, { roomA, roomB, slotA = null, slotB = null }) {
  const a = world.rooms.find((r) => r.name.toUpperCase() === String(roomA).toUpperCase());
  const b = world.rooms.find((r) => r.name.toUpperCase() === String(roomB).toUpperCase());
  if (!a) throw new Error(`Room '${roomA}' not found in world`);
  if (!b) throw new Error(`Room '${roomB}' not found in world`);

  const setSlot = (room, targetName, slot) => {
    if (slot !== null && slot !== undefined) {
      const idx = Math.trunc(Number(slot));
      while (room.connections.length <= idx) room.connections.push('DISCONNECTED');
      room.connections[idx] = targetName;
    } else if (!room.connections.some((c) => c.toUpperCase() === targetName.toUpperCase())) {
      const discIdx = room.connections.findIndex((c) => c.toUpperCase() === 'DISCONNECTED');
      if (discIdx >= 0) room.connections[discIdx] = targetName;
      else room.connections.push(targetName);
    }
  };

  setSlot(a, b.name, slotA);
  setSlot(b, a.name, slotB);
  return { roomA: a, roomB: b };
}

export function addCreatureSpawn(world, { room, spawns, slugcats = null, lineage = false, den = null }) {
  const spawnList = Array.isArray(spawns) ? spawns.map(String) : [String(spawns)];
  const entry = lineage
    ? { kind: 'LINEAGE', slugcats, room: String(room), den: String(den ?? 0), spawns: spawnList }
    : { kind: 'SPAWN', slugcats, room: String(room), spawns: spawnList };
  world.creatures.push(entry);
  return entry;
}

export function addConditionalLink(world, { kind = 'LINK', slugcat, room, fromOrIndex = null, to = null }) {
  const k = String(kind).toUpperCase();
  let entry;
  if (k === 'EXCLUSIVEROOM' || k === 'HIDEROOM') {
    entry = { kind: k, slugcat: String(slugcat), room: String(room) };
  } else if (k === 'REPLACEROOM') {
    entry = { kind: 'REPLACEROOM', slugcat: String(slugcat), room: String(room), to: String(to) };
  } else {
    entry = { kind: 'LINK', slugcat: String(slugcat), room: String(room), fromOrIndex: String(fromOrIndex), to: String(to) };
  }
  world.conditionalLinks.push(entry);
  return entry;
}

/**
 * Validates world_XX.txt internal graph integrity AND optionally cross-checks every room's
 * actual entrance count against room .txt / .rwlz files (supporting both Rained source files AND rendered game rooms!).
 */
export function validateWorld(world, { roomsDir = null, catalog = null } = {}) {
  const issues = [];
  const add = (severity, code, message, room = null) => {
    issues.push({ severity, code, message, ...(room ? { room } : {}) });
  };

  const roomMap = new Map();
  for (const r of world.rooms) {
    const key = r.name.toUpperCase();
    if (roomMap.has(key)) {
      add('error', 'DUPLICATE_ROOM', `Duplicate room entry '${r.name}'`, r.name);
    }
    roomMap.set(key, r);

    for (const tag of r.tags) {
      if (!VALID_ROOM_TAGS.has(tag.toUpperCase())) {
        add('warning', 'UNKNOWN_ROOM_TAG', `Unrecognized room tag '${tag}' on '${r.name}'`, r.name);
      }
    }
    if (r.name.toUpperCase().startsWith('GATE_') && !r.tags.includes('GATE')) {
      add('warning', 'GATE_MISSING_TAG', `Gate room '${r.name}' is missing the ': GATE' tag`, r.name);
    }
  }

  // Bidirectional link consistency
  for (const r of world.rooms) {
    r.connections.forEach((target, idx) => {
      const tUpper = target.toUpperCase();
      if (tUpper === 'DISCONNECTED' || tUpper === 'DISCONECTED') return;
      const other = roomMap.get(tUpper);
      if (!other) {
        add('error', 'MISSING_TARGET_ROOM', `Room '${r.name}' exit #${idx} references unknown room '${target}'`, r.name);
      } else {
        const backLink = other.connections.some((c) => c.toUpperCase() === r.name.toUpperCase());
        if (!backLink) {
          add('error', 'ONE_WAY_CONNECTION', `Room '${r.name}' connects to '${target}', but '${target}' does not connect back to '${r.name}'`, r.name);
        }
      }
    });
  }

  // Creature room reference checks
  for (const c of world.creatures) {
    if (!c.room || c.room.toUpperCase() === 'OFFSCREEN') continue;
    if (!roomMap.has(c.room.toUpperCase())) {
      add('warning', 'CREATURE_UNKNOWN_ROOM', `Creature entry references room '${c.room}' not declared in ROOMS`, c.room);
    }
  }

  // Optional entrance-index parity check against room files on disk
  const roomFileChecks = [];
  if (roomsDir && fs.existsSync(roomsDir)) {
    const dirFiles = fs.readdirSync(roomsDir);
    const fileByStem = new Map();
    for (const f of dirFiles) {
      const ext = path.extname(f).toLowerCase();
      if (ext === '.txt' || ext === '.rwlz') {
        const stem = path.basename(f, ext).toUpperCase();
        // Skip *_settings.txt files
        if (stem.endsWith('_SETTINGS')) continue;
        if (!fileByStem.has(stem) || ext === '.txt') {
          fileByStem.set(stem, path.join(roomsDir, f));
        }
      }
    }

    for (const r of world.rooms) {
      if (r.name.toUpperCase().startsWith('GATE_')) continue; // gates live in world/gates/
      const fp = fileByStem.get(r.name.toUpperCase());
      if (!fp) {
        add('warning', 'MISSING_ROOM_FILE', `No room file found for '${r.name}' in '${roomsDir}'`, r.name);
        continue;
      }

      try {
        let actualExits = 0;
        let actualDens = 0;
        let format = 'rained';
        if (fp.toLowerCase().endsWith('.txt')) {
          const text = fs.readFileSync(fp, 'utf8');
          if (isRenderedRoomText(text)) {
            format = 'rendered';
            const parsed = parseRenderedRoomText(text);
            actualExits = parsed.counts.roomExits;
            actualDens = parsed.counts.creatureDens;
          } else {
            const lvl = loadLevel(fp, catalog);
            const nodes = computeRoomNodes(lvl);
            actualExits = nodes.exits.length;
            actualDens = nodes.dens.length;
          }
        } else {
          const lvl = loadLevel(fp, catalog);
          const nodes = computeRoomNodes(lvl);
          actualExits = nodes.exits.length;
          actualDens = nodes.dens.length;
        }

        const expectedExits = r.connections.length;
        roomFileChecks.push({ room: r.name, file: fp, format, worldExits: expectedExits, roomExits: actualExits, roomDens: actualDens, match: expectedExits === actualExits });
        if (expectedExits !== actualExits) {
          add(
            'error',
            'ENTRANCE_PARITY_MISMATCH',
            `Room '${r.name}' (${format}): world file has ${expectedExits} connection slot(s) [${r.connections.join(', ')}], but room file has ${actualExits} room exit(s)`,
            r.name
          );
        }
      } catch (err) {
        add('error', 'ROOM_PARSE_ERROR', `Failed to parse '${fp}': ${err.message}`, r.name);
      }
    }
  }

  const errors = issues.filter((i) => i.severity === 'error');
  const warnings = issues.filter((i) => i.severity === 'warning');

  return {
    valid: errors.length === 0,
    roomCount: world.rooms.length,
    shelterCount: world.rooms.filter((r) => r.tags.includes('SHELTER') || r.tags.includes('ANCIENTSHELTER')).length,
    gateCount: world.rooms.filter((r) => r.tags.includes('GATE')).length,
    creatureEntryCount: world.creatures.length,
    conditionalLinkCount: world.conditionalLinks.length,
    errorCount: errors.length,
    warningCount: warnings.length,
    issues,
    roomFileChecks,
  };
}
