import fs from 'node:fs';
import path from 'node:path';

/**
 * Parser & serializer for Rain World world/gates/locks.txt (and modify/world/gates/locks.txt).
 * Format: [ADD]GATE_A_B : leftKarma : rightKarma [: SWAPMAPSYMBOL]
 */
export function parseLocksText(text) {
  const lines = String(text).replace(/\r\n/g, '\n').split('\n');
  const gates = [];

  for (const raw of lines) {
    const trimmed = raw.trim();
    if (!trimmed || trimmed.startsWith('//')) continue;

    let prefix = '';
    let body = trimmed;
    const prefixMatch = body.match(/^(\[(?:ADD|MERGE)\])\s*(.*)$/i);
    if (prefixMatch) {
      prefix = prefixMatch[1].toUpperCase();
      body = prefixMatch[2];
    }

    const parts = body.split(':').map((s) => s.trim());
    if (parts.length >= 3) {
      gates.push({
        prefix,
        gate: parts[0],
        leftKarma: parts[1],
        rightKarma: parts[2],
        swapMapSymbol: parts.slice(3).some((p) => p.toUpperCase() === 'SWAPMAPSYMBOL'),
        extra: parts.slice(3).filter((p) => p.toUpperCase() !== 'SWAPMAPSYMBOL'),
      });
    }
  }

  return { gates };
}

export function serializeLocksText(locksData) {
  const out = [];
  for (const g of locksData.gates || []) {
    const parts = [`${g.prefix || ''}${g.gate}`, String(g.leftKarma), String(g.rightKarma)];
    if (g.swapMapSymbol) parts.push('SWAPMAPSYMBOL');
    for (const e of g.extra || []) parts.push(e);
    out.push(parts.join(' : '));
  }
  return out.join('\n') + '\n';
}

export function loadLocksFile(filePath) {
  return parseLocksText(fs.readFileSync(path.resolve(filePath), 'utf8'));
}

export function saveLocksFile(locksData, filePath) {
  const abs = path.resolve(filePath);
  fs.mkdirSync(path.dirname(abs), { recursive: true });
  fs.writeFileSync(abs, serializeLocksText(locksData), 'utf8');
  return abs;
}

export function setGateLock(locksData, { gate, leftKarma, rightKarma, swapMapSymbol = false, prefix = '' }) {
  const idx = locksData.gates.findIndex((g) => g.gate.toUpperCase() === String(gate).toUpperCase());
  const entry = {
    prefix,
    gate: String(gate),
    leftKarma: String(leftKarma),
    rightKarma: String(rightKarma),
    swapMapSymbol: Boolean(swapMapSymbol),
    extra: [],
  };
  if (idx >= 0) {
    locksData.gates[idx] = entry;
    return { action: 'updated', entry };
  }
  locksData.gates.push(entry);
  return { action: 'added', entry };
}
