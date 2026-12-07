import fs from 'node:fs';
import path from 'node:path';

/**
 * Parser & serializer for Rain World region properties.txt files.
 */
export function parsePropertiesText(text) {
  const lines = String(text).replace(/\r\n/g, '\n').split('\n');
  const settings = {};
  const subregions = [];
  const roomAttrs = [];
  const rawLines = [];

  for (const raw of lines) {
    const trimmed = raw.trim();
    if (!trimmed || trimmed.startsWith('//')) continue;

    if (trimmed.startsWith('Subregion:')) {
      subregions.push(trimmed.slice('Subregion:'.length).trim());
    } else if (trimmed.startsWith('Room_Attr:')) {
      const rest = trimmed.slice('Room_Attr:'.length).trim();
      const idx = rest.indexOf(':');
      if (idx !== -1) {
        const room = rest.slice(0, idx).trim();
        const attrs = rest.slice(idx + 1).split(',').map((s) => s.trim()).filter(Boolean);
        roomAttrs.push({ room, attrs });
      }
    } else {
      const idx = trimmed.indexOf(':');
      if (idx !== -1) {
        const key = trimmed.slice(0, idx).trim();
        const value = trimmed.slice(idx + 1).trim();
        settings[key] = value;
      } else {
        rawLines.push(trimmed);
      }
    }
  }

  return { settings, subregions, roomAttrs, rawLines };
}

export function serializePropertiesText(props) {
  const out = [];
  for (const [k, v] of Object.entries(props.settings || {})) {
    out.push(`${k}: ${v}`);
  }
  for (const sub of props.subregions || []) {
    out.push(`Subregion: ${sub}`);
  }
  for (const ra of props.roomAttrs || []) {
    const suffix = ra.attrs.length > 0 ? `${ra.attrs.join(',')},` : '';
    out.push(`Room_Attr: ${ra.room}: ${suffix}`);
  }
  for (const line of props.rawLines || []) {
    out.push(line);
  }
  return out.join('\n') + '\n';
}

export function loadPropertiesFile(filePath) {
  return parsePropertiesText(fs.readFileSync(path.resolve(filePath), 'utf8'));
}

export function savePropertiesFile(props, filePath) {
  const abs = path.resolve(filePath);
  fs.mkdirSync(path.dirname(abs), { recursive: true });
  fs.writeFileSync(abs, serializePropertiesText(props), 'utf8');
  return abs;
}
