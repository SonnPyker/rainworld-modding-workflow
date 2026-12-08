/**
 * Strict workspace confinement & read-only directory protection for Rain World Arena Studio.
 *
 * Guardrails enforced on EVERY file read/write:
 * - Strictly confined inside the workspace root (or explicitly configured test roots).
 * - NEVER allows writes inside:
 *     - `Rain World/` (game binaries, vanilla assets, BepInEx; deploys ONLY go through `deploy_uat.js`)
 *     - `rained/` (editor source repo)
 *     - `rained_v2.5.1_win-x64/` (editor binaries & base assets)
 *     - Reference workshop mods: `Rain_Garden/`, `Raincord_100k_Gallery_Region/`, `Metastasis/`, `Kiwis_Creatures/`
 *     - `rained-mcp/` & `.agents/`
 * - Strictly Arena-only: rejects `world_*.txt`, `map_*.txt`, `properties.txt`, `locks.txt`.
 */

import fs from 'node:fs';
import path from 'node:path';
import { DEFAULT_WORKSPACE_ROOT } from 'rained-mcp/src/config.js';
import { PROTECTED_VANILLA_MOD_IDS } from 'rained-mcp/src/workflow/deploy_uat.js';

export const WORKSPACE_ROOT = path.resolve(DEFAULT_WORKSPACE_ROOT);

export const PROTECTED_READONLY_TOP_DIRS = Object.freeze([
  'Rain World',
  'rained',
  'rained_v2.5.1_win-x64',
  'Rain_Garden',
  'Raincord_100k_Gallery_Region',
  'Metastasis',
  'Kiwis_Creatures',
  'rained-mcp',
  '.agents',
]);

const REGION_FORBIDDEN_PATTERNS = [
  /^world_[a-z0-9_-]+\.txt$/i,
  /^map_[a-z0-9_-]+\.txt$/i,
  /^properties\.txt$/i,
  /^locks\.txt$/i,
];

export class HttpError extends Error {
  statusCode: number;
  details?: unknown;

  constructor(statusCode: number, message: string, details?: unknown) {
    super(message);
    this.name = 'HttpError';
    this.statusCode = statusCode;
    this.details = details;
  }
}

export interface ConfinementOptions {
  workspaceRoot?: string;
  /** Additional explicitly permitted roots (used by isolated unit tests using temp dirs). */
  extraAllowedRoots?: string[];
}

function normalizeForCompare(p: string): string {
  const resolved = path.resolve(p);
  return process.platform === 'win32' ? resolved.toLowerCase() : resolved;
}

export function isPathInsideRoot(targetPath: string, rootPath: string): boolean {
  const normTarget = normalizeForCompare(targetPath);
  const normRoot = normalizeForCompare(rootPath);
  const rel = path.relative(normRoot, normTarget);
  return rel === '' || (!rel.startsWith('..') && !path.isAbsolute(rel));
}

function resolveRealOrParent(targetPath: string): string {
  const abs = path.resolve(targetPath);
  try {
    return fs.realpathSync(abs);
  } catch {
    // Walk up until an existing parent is found to guard against symlink escapes
    const parts: string[] = [];
    let cur = abs;
    while (true) {
      const parent = path.dirname(cur);
      if (parent === cur) return abs;
      parts.unshift(path.basename(cur));
      cur = parent;
      try {
        const realParent = fs.realpathSync(cur);
        return path.join(realParent, ...parts);
      } catch {
        // continue walking up
      }
    }
  }
}

export function getAllowedRoots(options: ConfinementOptions = {}): string[] {
  const ws = path.resolve(options.workspaceRoot ?? WORKSPACE_ROOT);
  const roots = [ws];
  if (Array.isArray(options.extraAllowedRoots)) {
    for (const r of options.extraAllowedRoots) {
      if (r && r.trim()) {
        roots.push(path.resolve(r));
      }
    }
  }
  return roots;
}

/**
 * Ensures `targetPath` resolves strictly inside the workspace root (or configured test root).
 */
export function assertWithinWorkspace(targetPath: string, options: ConfinementOptions = {}): string {
  if (!targetPath || typeof targetPath !== 'string' || targetPath.includes('\0')) {
    throw new HttpError(400, 'Invalid file path');
  }
  const abs = path.resolve(targetPath);
  const realAbs = resolveRealOrParent(abs);
  const roots = getAllowedRoots(options);

  const inAllowed = roots.some((root) => {
    const realRoot = resolveRealOrParent(root);
    return isPathInsideRoot(abs, root) && isPathInsideRoot(realAbs, realRoot);
  });

  if (!inAllowed) {
    throw new HttpError(403, `Access denied: path '${abs}' is outside allowed workspace directory`);
  }
  return abs;
}

/**
 * Returns true if `targetPath` falls inside a protected read-only workspace directory.
 */
export function isInsideProtectedReadOnlyDir(targetPath: string, workspaceRoot = WORKSPACE_ROOT): boolean {
  const abs = path.resolve(targetPath);
  const realAbs = resolveRealOrParent(abs);
  const ws = path.resolve(workspaceRoot);
  const realWs = resolveRealOrParent(ws);

  for (const dirName of PROTECTED_READONLY_TOP_DIRS) {
    const protectedAbs = path.join(ws, dirName);
    const protectedReal = path.join(realWs, dirName);
    if (isPathInsideRoot(abs, protectedAbs) || isPathInsideRoot(realAbs, protectedReal)) {
      return true;
    }
  }
  return false;
}

/**
 * Ensures `targetPath` is strictly inside allowed roots AND NOT inside any read-only protected directory.
 */
export function assertWritablePath(targetPath: string, options: ConfinementOptions = {}): string {
  const abs = assertWithinWorkspace(targetPath, options);
  const ws = path.resolve(options.workspaceRoot ?? WORKSPACE_ROOT);

  if (isInsideProtectedReadOnlyDir(abs, ws)) {
    throw new HttpError(
      403,
      `Write denied: '${abs}' is inside a strictly read-only workspace directory. Author Arena mods under my-mods/<slug>/ only.`
    );
  }
  return abs;
}

/**
 * Rejects Region/World files (`world_*.txt`, `map_*.txt`, `properties.txt`, `locks.txt`).
 */
export function assertNoRegionWorldFile(filePath: string): void {
  const base = path.basename(filePath);
  for (const pat of REGION_FORBIDDEN_PATTERNS) {
    if (pat.test(base)) {
      throw new HttpError(
        400,
        `Rain World Arena Studio is strictly Arena-only and does not edit region world files ('${base}'). Use rained_region_* MCP/CLI tools instead.`
      );
    }
  }
}

/**
 * Resolves a single filename strictly inside one of `allowedDirs`, preventing traversal.
 */
export function resolveSafeChildFile(allowedDirs: string[], requestedFileName: string): string {
  const raw = String(requestedFileName ?? '').trim();
  if (
    !raw ||
    raw.includes('\0') ||
    raw.includes('/') ||
    raw.includes('\\') ||
    raw.includes('..') ||
    path.basename(raw) !== raw
  ) {
    throw new HttpError(400, `Invalid file name '${raw}'`);
  }

  for (const dir of allowedDirs) {
    const absDir = path.resolve(dir);
    const candidate = path.resolve(absDir, raw);
    if (!isPathInsideRoot(candidate, absDir)) continue;
    if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
      const realDir = resolveRealOrParent(absDir);
      const realCand = resolveRealOrParent(candidate);
      if (isPathInsideRoot(realCand, realDir)) {
        return candidate;
      }
    }
  }

  throw new HttpError(404, `File '${raw}' not found in allowed directories`);
}

/**
 * Validates a mod/project slug for creating a new Arena project.
 */
export function validateArenaSlug(slug: string): string {
  const clean = String(slug ?? '').trim();
  if (!clean || !/^[a-z0-9][a-z0-9._-]{0,63}$/i.test(clean) || clean.includes('..')) {
    throw new HttpError(
      400,
      `Invalid arena project slug '${clean}'. Use only letters, numbers, hyphens, underscores, or dots (max 64 chars).`
    );
  }
  if (PROTECTED_VANILLA_MOD_IDS.has(clean.toLowerCase())) {
    throw new HttpError(400, `Project slug '${clean}' collides with a protected Rain World vanilla/DLC ID`);
  }
  return clean;
}

/**
 * Validates that a bind host is strictly local loopback (127.0.0.1).
 */
export function assertLoopbackHost(host: string | undefined | null): '127.0.0.1' {
  const raw = String(host ?? '127.0.0.1').trim().toLowerCase();
  if (raw === '' || raw === '127.0.0.1' || raw === 'localhost') {
    return '127.0.0.1';
  }
  throw new HttpError(400, `Refusing non-loopback bind host '${host}'. Rain World Arena Studio strictly binds to 127.0.0.1.`);
}
