import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export const PACKAGE_ROOT = path.resolve(__dirname, '..');
export const DEFAULT_WORKSPACE_ROOT = path.resolve(PACKAGE_ROOT, '..');
export const BUNDLED_EFFECTS_PATH = path.join(PACKAGE_ROOT, 'data', 'effects-builtin.json');

function firstExisting(candidates, type = 'dir') {
  for (const candidate of candidates) {
    if (!candidate) continue;
    try {
      const stat = fs.statSync(candidate);
      if (type === 'dir' && stat.isDirectory()) return path.resolve(candidate);
      if (type === 'file' && stat.isFile()) return path.resolve(candidate);
    } catch {
      // ignore missing path
    }
  }
  return null;
}

function readPreferencesDataPath(rainedDir) {
  const prefCandidates = [
    rainedDir ? path.join(rainedDir, 'config', 'preferences.json') : null,
    process.env.APPDATA ? path.join(process.env.APPDATA, 'rained', 'config', 'preferences.json') : null,
  ];
  for (const prefPath of prefCandidates) {
    if (!prefPath || !fs.existsSync(prefPath)) continue;
    try {
      const raw = JSON.parse(fs.readFileSync(prefPath, 'utf8'));
      const dataPath = raw.dataPath ?? raw.DataPath;
      if (typeof dataPath === 'string' && dataPath.trim() && fs.existsSync(dataPath)) {
        return path.resolve(dataPath);
      }
    } catch {
      // ignore malformed preferences
    }
  }
  return null;
}

export function resolveConfig(overrides = {}) {
  const rainedDir = firstExisting([
    overrides.rainedDir,
    process.env.RAINED_DIR,
    path.join(DEFAULT_WORKSPACE_ROOT, 'rained_v2.5.1_win-x64'),
  ], 'dir');

  const rainedConsoleExe = firstExisting([
    overrides.rainedConsoleExe,
    process.env.RAINED_CONSOLE_EXE,
    rainedDir ? path.join(rainedDir, 'Rained.Console.exe') : null,
    rainedDir ? path.join(rainedDir, 'Rained') : null,
  ], 'file');

  const assetsDir = firstExisting([
    overrides.assetsDir,
    process.env.RAINED_ASSETS_DIR,
    rainedDir ? path.join(rainedDir, 'assets') : null,
    path.join(DEFAULT_WORKSPACE_ROOT, 'rained', 'assets'),
  ], 'dir');

  const drizzleCastDir = firstExisting([
    assetsDir ? path.join(assetsDir, 'drizzle-cast') : null,
  ], 'dir');

  const dataDir = firstExisting([
    overrides.dataDir,
    process.env.RAINED_DATA_DIR,
    readPreferencesDataPath(rainedDir),
    rainedDir ? path.join(rainedDir, 'Data') : null,
    path.join(DEFAULT_WORKSPACE_ROOT, 'Data'),
  ], 'dir');

  const rainWorldDir = firstExisting([
    overrides.rainWorldDir,
    process.env.RAIN_WORLD_DIR,
    path.join(DEFAULT_WORKSPACE_ROOT, 'Rain World'),
  ], 'dir');

  const bridgeDir = path.resolve(
    overrides.bridgeDir ||
    process.env.RAINED_BRIDGE_DIR ||
    path.join(os.tmpdir(), 'rained-mcp-bridge')
  );

  return {
    packageRoot: PACKAGE_ROOT,
    rainedDir,
    rainedConsoleExe,
    assetsDir,
    drizzleCastDir,
    dataDir,
    rainWorldDir,
    bridgeDir,
    bundledEffectsPath: BUNDLED_EFFECTS_PATH,
  };
}
