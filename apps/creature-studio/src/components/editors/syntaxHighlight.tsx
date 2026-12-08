import React from 'react';

type SupportedLanguage = 'csharp' | 'xml' | 'json' | 'text';

interface Token {
  text: string;
  className?: string;
}

const CSHARP_KEYWORDS = new Set([
  'abstract', 'as', 'base', 'bool', 'break', 'byte', 'case', 'catch', 'char', 'checked',
  'class', 'const', 'continue', 'decimal', 'default', 'delegate', 'do', 'double', 'else',
  'enum', 'event', 'explicit', 'extern', 'false', 'finally', 'fixed', 'float', 'for',
  'foreach', 'goto', 'if', 'implicit', 'in', 'int', 'interface', 'internal', 'is', 'lock',
  'long', 'namespace', 'new', 'null', 'object', 'operator', 'out', 'override', 'params',
  'private', 'protected', 'public', 'readonly', 'ref', 'return', 'sbyte', 'sealed',
  'short', 'sizeof', 'stackalloc', 'static', 'string', 'struct', 'switch', 'this', 'throw',
  'true', 'try', 'typeof', 'uint', 'ulong', 'unchecked', 'unsafe', 'ushort', 'using',
  'var', 'virtual', 'void', 'volatile', 'where', 'while', 'yield', 'record', 'init',
]);

const RAINWORLD_TYPES = new Set([
  'BaseUnityPlugin', 'BepInPlugin', 'BepInDependency', 'ManualLogSource', 'ConditionalWeakTable',
  'Critob', 'Fisob', 'Content', 'CreatureFormula', 'Relationships', 'PreBakedPathing',
  'ShelterDanger', 'KillScore', 'ItemProperties', 'EntitySaveData', 'SimpleIcon', 'Icon',
  'SandboxPerformanceCost', 'SandboxUnlock', 'AttackResist', 'TileResist', 'ConnectionResist',
  'Creature', 'AbstractCreature', 'CreatureTemplate', 'CreatureState', 'HealthState',
  'ArtificialIntelligence', 'GraphicsModule', 'PhysicalObject', 'AbstractPhysicalObject',
  'PlayerCarryableItem', 'Weapon', 'BodyChunk', 'BodyChunkConnection', 'RoomCamera',
  'SpriteLeaser', 'RoomPalette', 'FSprite', 'FContainer', 'Futile', 'World', 'Room',
  'WorldCoordinate', 'EntityID', 'Player', 'Scavenger', 'Lizard', 'LizardAI', 'LizardGraphics',
  'PreyTracker', 'ThreatTracker', 'NoiseTracker', 'FriendTracker', 'RainTracker',
  'ItemTracker', 'StuckTracker', 'StandardPather', 'CicadaPather', 'PathCost', 'Vector2',
  'Color', 'Mathf', 'Hook', 'ILContext', 'ILCursor', 'ModManager', 'MultiplayerUnlocks',
  'CreatureCommunities', 'RainWorld', 'StaticWorld', 'AssetManager', 'IDrawable',
]);

function tokenizeCSharpLine(line: string): Token[] {
  const trimmed = line.trimStart();
  if (trimmed.startsWith('#')) {
    return [{ text: line, className: 'text-fuchsia-400' }];
  }

  const tokens: Token[] = [];
  let i = 0;
  const len = line.length;

  while (i < len) {
    const ch = line[i];
    const next = line[i + 1];

    // Single-line comment
    if (ch === '/' && next === '/') {
      tokens.push({
        text: line.slice(i),
        className: line.slice(i).startsWith('///') ? 'text-emerald-400/80 italic' : 'text-zinc-500 italic',
      });
      break;
    }

    // String literal ($"...", @"...", "...")
    if (
      ch === '"' ||
      ((ch === '$' || ch === '@') && next === '"') ||
      (ch === '$' && next === '@' && line[i + 2] === '"')
    ) {
      let j = i;
      while (j < len && line[j] !== '"') j++;
      j++; // past opening quote
      while (j < len) {
        if (line[j] === '\\' && ch !== '@') {
          j += 2;
          continue;
        }
        if (line[j] === '"') {
          j++;
          break;
        }
        j++;
      }
      tokens.push({ text: line.slice(i, j), className: 'text-amber-300' });
      i = j;
      continue;
    }

    // Char literal
    if (ch === "'") {
      let j = i + 1;
      while (j < len) {
        if (line[j] === '\\') {
          j += 2;
          continue;
        }
        if (line[j] === "'") {
          j++;
          break;
        }
        j++;
      }
      tokens.push({ text: line.slice(i, j), className: 'text-amber-300' });
      i = j;
      continue;
    }

    // Numbers
    if (/[0-9]/.test(ch) && (i === 0 || !/[A-Za-z0-9_]/.test(line[i - 1]))) {
      let j = i + 1;
      while (j < len && /[0-9._xXa-fA-FfFdDmMuUlL]/.test(line[j])) j++;
      tokens.push({ text: line.slice(i, j), className: 'text-orange-300' });
      i = j;
      continue;
    }

    // Identifiers / keywords / types
    if (/[A-Za-z_]/.test(ch)) {
      let j = i + 1;
      while (j < len && /[A-Za-z0-9_]/.test(line[j])) j++;
      const word = line.slice(i, j);
      if (CSHARP_KEYWORDS.has(word)) {
        tokens.push({ text: word, className: 'text-violet-400 font-medium' });
      } else if (RAINWORLD_TYPES.has(word)) {
        tokens.push({ text: word, className: 'text-cyan-300' });
      } else if (/^[A-Z][A-Za-z0-9_]*$/.test(word) && line[j] !== '(') {
        tokens.push({ text: word, className: 'text-sky-200' });
      } else if (line[j] === '(') {
        tokens.push({ text: word, className: 'text-emerald-300' });
      } else {
        tokens.push({ text: word, className: 'text-zinc-200' });
      }
      i = j;
      continue;
    }

    // Attribute brackets or punctuation
    let j = i + 1;
    while (j < len && !/[A-Za-z0-9_"'/$@#]/.test(line[j])) j++;
    tokens.push({ text: line.slice(i, j), className: 'text-zinc-400' });
    i = j;
  }

  return tokens;
}

function tokenizeJsonLine(line: string): Token[] {
  const tokens: Token[] = [];
  const regex = /("(?:\\.|[^"\\])*"\s*:)|("(?:\\.|[^"\\])*")|(\b(?:true|false|null)\b)|(-?\d+(?:\.\d+)?)/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = regex.exec(line)) !== null) {
    if (match.index > lastIndex) {
      tokens.push({ text: line.slice(lastIndex, match.index), className: 'text-zinc-400' });
    }
    if (match[1]) {
      const colonIdx = match[1].lastIndexOf(':');
      tokens.push({ text: match[1].slice(0, colonIdx), className: 'text-cyan-300' });
      tokens.push({ text: match[1].slice(colonIdx), className: 'text-zinc-400' });
    } else if (match[2]) {
      tokens.push({ text: match[2], className: 'text-amber-300' });
    } else if (match[3]) {
      tokens.push({ text: match[3], className: 'text-violet-400 font-medium' });
    } else if (match[4]) {
      tokens.push({ text: match[4], className: 'text-orange-300' });
    }
    lastIndex = regex.lastIndex;
  }

  if (lastIndex < line.length) {
    tokens.push({ text: line.slice(lastIndex), className: 'text-zinc-400' });
  }
  return tokens;
}

function tokenizeXmlLine(line: string): Token[] {
  const trimmed = line.trim();
  if (trimmed.startsWith('<!--')) {
    return [{ text: line, className: 'text-zinc-500 italic' }];
  }

  const tokens: Token[] = [];
  const regex = /(<\/?[A-Za-z0-9_:-]+)|(\/?>)|([A-Za-z0-9_:-]+)=("[^"]*")/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = regex.exec(line)) !== null) {
    if (match.index > lastIndex) {
      tokens.push({ text: line.slice(lastIndex, match.index), className: 'text-zinc-200' });
    }
    if (match[1]) {
      tokens.push({ text: match[1], className: 'text-cyan-400' });
    } else if (match[2]) {
      tokens.push({ text: match[2], className: 'text-cyan-400' });
    } else if (match[3] && match[4]) {
      tokens.push({ text: match[3], className: 'text-violet-300' });
      tokens.push({ text: '=', className: 'text-zinc-400' });
      tokens.push({ text: match[4], className: 'text-amber-300' });
    }
    lastIndex = regex.lastIndex;
  }

  if (lastIndex < line.length) {
    tokens.push({ text: line.slice(lastIndex), className: 'text-zinc-200' });
  }
  return tokens;
}

function tokenizeTextLine(line: string): Token[] {
  const trimmed = line.trimStart();
  if (trimmed.startsWith('//') || trimmed.startsWith('#')) {
    return [{ text: line, className: 'text-zinc-500 italic' }];
  }
  if (trimmed === 'CREATURES' || trimmed === 'END CREATURES') {
    return [{ text: line, className: 'text-cyan-300 font-semibold' }];
  }
  if (line.includes(' : ')) {
    const idx = line.indexOf(' : ');
    return [
      { text: line.slice(0, idx), className: 'text-amber-300 font-medium' },
      { text: ' : ', className: 'text-zinc-500' },
      { text: line.slice(idx + 3), className: 'text-emerald-300' },
    ];
  }
  return [{ text: line, className: 'text-zinc-200' }];
}

export function renderHighlightedLine(line: string, language: SupportedLanguage): React.ReactNode {
  if (!line) return '\u00A0';
  const tokens =
    language === 'csharp'
      ? tokenizeCSharpLine(line)
      : language === 'json'
        ? tokenizeJsonLine(line)
        : language === 'xml'
          ? tokenizeXmlLine(line)
          : tokenizeTextLine(line);

  return tokens.map((tok, idx) => (
    <span key={idx} className={tok.className}>
      {tok.text}
    </span>
  ));
}
