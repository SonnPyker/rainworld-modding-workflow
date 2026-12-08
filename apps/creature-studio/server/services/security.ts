/**
 * Strict path confinement, loopback host binding, PNG magic validation,
 * and protected mod ID guardrails for Rain World Creature Studio.
 */

import fs from 'node:fs';
import path from 'node:path';
import { PROTECTED_DEPLOY_MOD_IDS, PROTECTED_VANILLA_MOD_IDS } from '../../shared/constants.js';

export class HttpError extends Error {
  readonly statusCode: number;
  readonly details?: unknown;

  constructor(statusCode: number, message: string, details?: unknown) {
    super(message);
    this.name = 'HttpError';
    this.statusCode = statusCode;
    this.details = details;
  }
}

const SAFE_PROJECT_ID_RE = /^[a-zA-Z0-9][a-zA-Z0-9._-]{0,79}$/;
const SAFE_SPRITE_FILENAME_RE = /^[a-zA-Z0-9][a-zA-Z0-9._-]{0,115}\.png$/;
const SAFE_MOD_ID_RE = /^[a-z0-9][a-z0-9._-]{1,79}$/;
const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

const PROTECTED_SET = new Set<string>([
  ...PROTECTED_VANILLA_MOD_IDS,
  ...PROTECTED_DEPLOY_MOD_IDS,
]);

export function assertLoopbackHost(raw?: string): '127.0.0.1' {
  const host = (raw ?? '127.0.0.1').trim().toLowerCase();
  if (host === '127.0.0.1' || host === 'localhost') {
    return '127.0.0.1';
  }
  throw new Error(
    `Refusing to bind to non-loopback host "${raw}". Rain World Creature Studio binds strictly to 127.0.0.1.`,
  );
}

export function assertSafeProjectId(raw: string): string {
  const id = String(raw ?? '').trim();
  if (
    !id ||
    id.includes('..') ||
    id.includes('/') ||
    id.includes('\\') ||
    id.includes(':') ||
    !SAFE_PROJECT_ID_RE.test(id)
  ) {
    throw new HttpError(400, `Invalid project ID: "${raw}".`);
  }
  return id;
}

export function assertSafeSpriteFilename(raw: string): string {
  const filename = String(raw ?? '').trim();
  if (
    !filename ||
    filename.includes('..') ||
    filename.includes('/') ||
    filename.includes('\\') ||
    filename.includes(':') ||
    !SAFE_SPRITE_FILENAME_RE.test(filename)
  ) {
    throw new HttpError(400, `Invalid sprite filename: "${raw}". Must be a safe .png filename.`);
  }
  return filename;
}

export function assertSafeModIdForDeploy(raw: string): string {
  const modId = String(raw ?? '').trim().toLowerCase();
  if (
    !modId ||
    modId.includes('..') ||
    modId.includes('/') ||
    modId.includes('\\') ||
    modId.includes(':') ||
    !SAFE_MOD_ID_RE.test(modId)
  ) {
    throw new HttpError(
      400,
      `Invalid mod ID "${raw}". Use 2-80 lowercase alphanumeric characters, dots, underscores, or hyphens.`,
    );
  }
  if (PROTECTED_SET.has(modId)) {
    throw new HttpError(
      400,
      `Refusing to deploy over protected vanilla/dependency mod ID "${modId}". Choose a custom mod ID (e.g. "author.my_creature").`,
    );
  }
  return modId;
}

function normalizeForCompare(p: string): string {
  const resolved = path.resolve(p);
  return process.platform === 'win32' ? resolved.toLowerCase() : resolved;
}

function resolveRealOrExistingParent(targetPath: string): string {
  const abs = path.resolve(targetPath);
  try {
    return fs.realpathSync(abs);
  } catch {
    const trailing: string[] = [];
    let current = abs;
    while (true) {
      const parent = path.dirname(current);
      if (parent === current) return abs;
      trailing.unshift(path.basename(current));
      current = parent;
      if (fs.existsSync(current)) {
        try {
          return path.join(fs.realpathSync(current), ...trailing);
        } catch {
          return abs;
        }
      }
    }
  }
}

export function isPathInsideRoot(targetPath: string, rootPath: string): boolean {
  const normTarget = normalizeForCompare(targetPath);
  const normRoot = normalizeForCompare(rootPath);
  const rel = path.relative(normRoot, normTarget);
  return rel === '' || (!rel.startsWith('..') && !path.isAbsolute(rel));
}

export function assertPathInsideRoot(
  targetPath: string,
  rootPath: string,
  label = 'target path',
): string {
  const resolvedRoot = resolveRealOrExistingParent(rootPath);
  const resolvedTarget = resolveRealOrExistingParent(targetPath);
  if (!isPathInsideRoot(resolvedTarget, resolvedRoot)) {
    throw new HttpError(400, `Path traversal blocked: ${label} escapes allowed directory.`);
  }
  return path.resolve(targetPath);
}

export function assertSafeRelativeFilePath(rawRelPath: string, rootDir: string): string {
  const normalized = String(rawRelPath ?? '').replace(/\\/g, '/').trim();
  if (
    !normalized ||
    normalized.startsWith('/') ||
    /^[a-zA-Z]:/.test(normalized) ||
    normalized.split('/').some((seg) => seg === '..' || seg === '' || seg === '.')
  ) {
    throw new HttpError(400, `Unsafe relative file path: "${rawRelPath}".`);
  }
  const dest = path.resolve(rootDir, normalized);
  return assertPathInsideRoot(dest, rootDir, rawRelPath);
}

/**
 * Validates that a buffer starts with the 8-byte PNG signature and has a valid IHDR chunk,
 * returning the actual pixel dimensions.
 */
export function validatePngBuffer(buffer: Buffer): { width: number; height: number } {
  if (!Buffer.isBuffer(buffer) || buffer.length < 24) {
    throw new HttpError(400, 'Invalid PNG image: file is empty or truncated.');
  }
  if (!buffer.subarray(0, 8).equals(PNG_SIGNATURE)) {
    throw new HttpError(400, 'Invalid PNG image: missing PNG magic header (89 50 4E 47).');
  }
  const ihdrType = buffer.subarray(12, 16).toString('ascii');
  if (ihdrType !== 'IHDR') {
    throw new HttpError(400, 'Invalid PNG image: malformed IHDR chunk.');
  }
  const width = buffer.readUInt32BE(16);
  const height = buffer.readUInt32BE(20);
  if (width < 1 || height < 1 || width > 2048 || height > 2048) {
    throw new HttpError(
      400,
      `Invalid PNG dimensions (${width}x${height}). Must be between 1x1 and 2048x2048.`,
    );
  }
  return { width, height };
}

export function decodePngDataUrl(dataUrl: string): {
  buffer: Buffer;
  width: number;
  height: number;
} {
  const match = /^data:image\/png;base64,([A-Za-z0-9+/=]+)$/.exec(dataUrl.trim());
  if (!match) {
    throw new HttpError(400, 'Expected a base64 PNG data URL (data:image/png;base64,...).');
  }
  const buffer = Buffer.from(match[1], 'base64');
  if (buffer.length > 3 * 1024 * 1024) {
    throw new HttpError(400, 'PNG image exceeds 3 MB limit.');
  }
  const { width, height } = validatePngBuffer(buffer);
  return { buffer, width, height };
}
