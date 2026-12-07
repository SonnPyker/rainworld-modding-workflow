/**
 * Fast single-pass Lingo expression parser compatible with Rained/Drizzle level files and Init.txt assets.
 *
 * Representations:
 * - LinearList: plain Array
 * - PropertyList: { __lingoType: 'proplist', entries: [[key, value], ...], map: Map<lowercaseKey, value> }
 * - point(x, y): { __lingoType: 'point', x: number, y: number }
 * - rect(l, t, r, b): { __lingoType: 'rect', left, top, right, bottom }
 * - color(r, g, b): { __lingoType: 'color', r, g, b }
 */

export function isPropList(v) {
  return v !== null && typeof v === 'object' && v.__lingoType === 'proplist';
}

export function isPoint(v) {
  return v !== null && typeof v === 'object' && v.__lingoType === 'point';
}

export function isRect(v) {
  return v !== null && typeof v === 'object' && v.__lingoType === 'rect';
}

export function isColor(v) {
  return v !== null && typeof v === 'object' && v.__lingoType === 'color';
}

export function propGet(pl, key, fallback = undefined) {
  if (!isPropList(pl)) return fallback;
  const v = pl.map.get(String(key).toLowerCase());
  return v === undefined ? fallback : v;
}

export function propHas(pl, key) {
  if (!isPropList(pl)) return false;
  return pl.map.has(String(key).toLowerCase());
}

export function makePoint(x, y) {
  return { __lingoType: 'point', x, y };
}

export function makeColor(r, g, b) {
  return { __lingoType: 'color', r, g, b };
}

export function makeRect(left, top, right, bottom) {
  return { __lingoType: 'rect', left, top, right, bottom };
}

export function asNum(v, fallback = 0) {
  if (typeof v === 'number' && Number.isFinite(v)) return v;
  const n = Number(v);
  return Number.isFinite(n) ? n : fallback;
}

export function asInt(v, fallback = 0) {
  return Math.trunc(asNum(v, fallback));
}

function isWhitespace(c) {
  return c === 32 || c === 9 || c === 10 || c === 13;
}

function isDigit(c) {
  return c >= 48 && c <= 57;
}

function isIdentStart(c) {
  return (c >= 65 && c <= 90) || (c >= 97 && c <= 122) || c === 95;
}

function isIdentPart(c) {
  return isIdentStart(c) || isDigit(c);
}

export class LingoParseError extends Error {
  constructor(message, offset) {
    super(`Lingo parse error at offset ${offset}: ${message}`);
    this.name = 'LingoParseError';
    this.offset = offset;
  }
}

export function parseLingo(input) {
  const src = String(input);
  const len = src.length;
  let pos = 0;

  function skipWs() {
    while (pos < len) {
      const c = src.charCodeAt(pos);
      if (isWhitespace(c)) {
        pos++;
      } else if (c === 45 && pos + 1 < len && src.charCodeAt(pos + 1) === 45) {
        // Lingo comment -- to end of line
        pos += 2;
        while (pos < len && src.charCodeAt(pos) !== 10 && src.charCodeAt(pos) !== 13) pos++;
      } else {
        break;
      }
    }
  }

  function parseString() {
    pos++; // skip opening "
    let out = '';
    while (pos < len) {
      const ch = src[pos++];
      if (ch === '"') return out;
      out += ch;
    }
    throw new LingoParseError('Unterminated string literal', pos);
  }

  function parseNumber() {
    const start = pos;
    if (src.charCodeAt(pos) === 45) pos++; // '-'
    skipWs();
    const numStart = pos;
    let hasDigits = false;
    while (pos < len && isDigit(src.charCodeAt(pos))) {
      pos++;
      hasDigits = true;
    }
    if (pos < len && src.charCodeAt(pos) === 46) {
      pos++;
      while (pos < len && isDigit(src.charCodeAt(pos))) {
        pos++;
        hasDigits = true;
      }
    }
    if (pos < len && (src.charCodeAt(pos) === 101 || src.charCodeAt(pos) === 69)) {
      pos++;
      if (pos < len && (src.charCodeAt(pos) === 43 || src.charCodeAt(pos) === 45)) pos++;
      while (pos < len && isDigit(src.charCodeAt(pos))) pos++;
    }
    if (!hasDigits) {
      throw new LingoParseError(`Expected number`, start);
    }
    const raw = (src.charCodeAt(start) === 45 ? '-' : '') + src.slice(numStart, pos);
    const val = Number(raw);
    if (!Number.isFinite(val)) {
      throw new LingoParseError(`Invalid number '${raw}'`, start);
    }
    return val;
  }

  function parseIdent() {
    const start = pos;
    while (pos < len && isIdentPart(src.charCodeAt(pos))) pos++;
    return src.slice(start, pos);
  }

  function expectChar(ch) {
    skipWs();
    if (pos >= len || src[pos] !== ch) {
      throw new LingoParseError(`Expected '${ch}', got '${src[pos] ?? 'EOF'}'`, pos);
    }
    pos++;
  }

  function parseArgs(count) {
    expectChar('(');
    const args = [];
    for (let i = 0; i < count; i++) {
      skipWs();
      args.push(parseNumber());
      if (i < count - 1) expectChar(',');
    }
    expectChar(')');
    return args;
  }

  function parseBracketed(closeChar) {
    pos++; // skip '[' or '{'
    skipWs();
    if (pos < len && src[pos] === closeChar) {
      pos++;
      return [];
    }
    if (pos < len && src[pos] === ':') {
      pos++;
      expectChar(closeChar);
      return { __lingoType: 'proplist', entries: [], map: new Map() };
    }

    // Look ahead to decide whether this is a property list ([ #key: val ]) or linear list
    const savePos = pos;
    let isProp = false;
    if (pos < len && (src[pos] === '#' || isIdentStart(src.charCodeAt(pos)))) {
      if (src[pos] === '#') pos++;
      while (pos < len && isIdentPart(src.charCodeAt(pos))) pos++;
      skipWs();
      if (pos < len && src[pos] === ':') {
        isProp = true;
      }
    }
    pos = savePos;

    if (isProp) {
      const entries = [];
      const map = new Map();
      while (true) {
        skipWs();
        if (pos < len && src[pos] === closeChar) {
          pos++;
          break;
        }
        if (src[pos] === '#') pos++;
        const key = parseIdent();
        if (!key) throw new LingoParseError('Expected property key', pos);
        expectChar(':');
        const val = parseExpr();
        entries.push([key, val]);
        map.set(key.toLowerCase(), val);
        skipWs();
        if (pos < len && src[pos] === ',') {
          pos++;
          continue;
        }
        expectChar(closeChar);
        break;
      }
      return { __lingoType: 'proplist', entries, map };
    } else {
      const list = [];
      while (true) {
        skipWs();
        if (pos < len && src[pos] === closeChar) {
          pos++;
          break;
        }
        list.push(parseExpr());
        skipWs();
        if (pos < len && src[pos] === ',') {
          pos++;
          continue;
        }
        expectChar(closeChar);
        break;
      }
      return list;
    }
  }

  function parseAtom() {
    skipWs();
    if (pos >= len) throw new LingoParseError('Unexpected EOF', pos);
    const ch = src[pos];
    const code = src.charCodeAt(pos);

    if (ch === '"') return parseString();
    if (ch === '[') return parseBracketed(']');
    if (ch === '{') return parseBracketed('}');
    if (ch === '-' || isDigit(code) || ch === '.') return parseNumber();

    if (ch === '#') {
      pos++;
      return parseIdent();
    }

    if (isIdentStart(code)) {
      const word = parseIdent();
      const lower = word.toLowerCase();
      if (lower === 'point') {
        const [x, y] = parseArgs(2);
        return makePoint(x, y);
      }
      if (lower === 'color') {
        const [r, g, b] = parseArgs(3);
        return makeColor(Math.trunc(r), Math.trunc(g), Math.trunc(b));
      }
      if (lower === 'rect') {
        const [l, t, r, b] = parseArgs(4);
        return makeRect(l, t, r, b);
      }
      if (lower === 'void') return null;
      if (lower === 'true') return 1;
      if (lower === 'false') return 0;
      if (lower === 'empty') return '';
      if (lower === 'return') return '\r';
      if (lower === 'quote') return '"';
      if (lower === 'space') return ' ';
      return word;
    }

    throw new LingoParseError(`Unexpected character '${ch}'`, pos);
  }

  function parseExpr() {
    let left = parseAtom();
    // Handle Lingo string concatenation (& and &&) occasionally seen in Init.txt
    while (true) {
      skipWs();
      if (pos < len && src[pos] === '&') {
        pos++;
        let addSpace = false;
        if (pos < len && src[pos] === '&') {
          pos++;
          addSpace = true;
        }
        const right = parseAtom();
        left = String(left ?? '') + (addSpace ? ' ' : '') + String(right ?? '');
      } else {
        break;
      }
    }
    return left;
  }

  skipWs();
  if (pos >= len) return null;
  return parseExpr();
}
