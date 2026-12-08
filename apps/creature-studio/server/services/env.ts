/**
 * Workspace & Rain World v1.11.8 environment detection service.
 * Inspects dotnet SDK, managed/BepInEx/Fisobs DLL paths, and palette assets read-only.
 */

import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  DEFAULT_CLIENT_PORT,
  DEFAULT_SERVER_PORT,
  STUDIO_APP_VERSION,
  TARGET_GAME_VERSION,
} from '../../shared/constants.js';
import type { EnvDllStatus, EnvInfo } from '../../shared/types.js';

export interface StudioPaths {
  appRoot: string;
  workspaceRoot: string;
  gameDir: string;
  modsDir: string;
  palettesDir: string;
  dataDir: string;
  workspaceModsDir: string;
  deployRootDir: string;
  clientDistDir: string;
}

export interface StudioPathOverrides {
  workspaceRoot?: string;
  gameDir?: string;
  dataDir?: string;
  workspaceModsDir?: string;
  deployRootDir?: string;
  serverPort?: number;
  clientPort?: number;
}

function findCreatureStudioRoot(): string {
  let current = path.dirname(fileURLToPath(import.meta.url));
  for (let i = 0; i < 8; i++) {
    const pkgPath = path.join(current, 'package.json');
    if (fs.existsSync(pkgPath)) {
      try {
        const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8')) as { name?: string };
        if (pkg.name === '@rainworld-studio/creature-studio') {
          return current;
        }
      } catch {
        // continue walking
      }
    }
    const parent = path.dirname(current);
    if (parent === current) break;
    current = parent;
  }
  return path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
}

export function resolveStudioPaths(overrides: StudioPathOverrides = {}): StudioPaths {
  const appRoot = findCreatureStudioRoot();
  const workspaceRoot = path.resolve(
    overrides.workspaceRoot ?? process.env.RAIN_WORLD_WORKSPACE ?? path.resolve(appRoot, '..', '..'),
  );
  const gameDir = path.resolve(
    overrides.gameDir ?? process.env.RAIN_WORLD_DIR ?? path.join(workspaceRoot, 'Rain World'),
  );
  const modsDir = path.join(gameDir, 'RainWorld_Data', 'StreamingAssets', 'mods');
  const palettesDir = path.join(gameDir, 'RainWorld_Data', 'StreamingAssets', 'palettes');
  const dataDir = path.resolve(overrides.dataDir ?? path.join(appRoot, 'data'));
  const workspaceModsDir = path.resolve(
    overrides.workspaceModsDir ?? path.join(appRoot, 'workspace-mods'),
  );
  const deployRootDir = path.resolve(overrides.deployRootDir ?? modsDir);
  const clientDistDir = path.join(appRoot, 'dist', 'client');

  return {
    appRoot,
    workspaceRoot,
    gameDir,
    modsDir,
    palettesDir,
    dataDir,
    workspaceModsDir,
    deployRootDir,
    clientDistDir,
  };
}

let cachedDotnetInfo: { available: boolean; version: string | null } | null = null;

export function detectDotnetVersion(forceRefresh = false): {
  available: boolean;
  version: string | null;
} {
  if (cachedDotnetInfo && !forceRefresh) {
    return cachedDotnetInfo;
  }
  try {
    const stdout = execFileSync('dotnet', ['--version'], {
      encoding: 'utf8',
      timeout: 5000,
      windowsHide: true,
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim();
    cachedDotnetInfo = {
      available: stdout.length > 0,
      version: stdout || null,
    };
  } catch {
    cachedDotnetInfo = { available: false, version: null };
  }
  return cachedDotnetInfo;
}

function locateDllCandidates(gameDir: string): EnvDllStatus[] {
  const specs: { name: string; candidates: string[] }[] = [
    {
      name: 'PUBLIC-Assembly-CSharp.dll',
      candidates: [
        path.join(gameDir, 'BepInEx', 'utils', 'PUBLIC-Assembly-CSharp.dll'),
        path.join(gameDir, 'RainWorld_Data', 'Managed', 'PUBLIC-Assembly-CSharp.dll'),
      ],
    },
    {
      name: 'HOOKS-Assembly-CSharp.dll',
      candidates: [
        path.join(gameDir, 'BepInEx', 'plugins', 'HOOKS-Assembly-CSharp.dll'),
      ],
    },
    {
      name: 'BepInEx.dll',
      candidates: [path.join(gameDir, 'BepInEx', 'core', 'BepInEx.dll')],
    },
    {
      name: 'UnityEngine.dll',
      candidates: [path.join(gameDir, 'RainWorld_Data', 'Managed', 'UnityEngine.dll')],
    },
    {
      name: 'UnityEngine.CoreModule.dll',
      candidates: [
        path.join(gameDir, 'RainWorld_Data', 'Managed', 'UnityEngine.CoreModule.dll'),
      ],
    },
    {
      name: 'MonoMod.RuntimeDetour.dll',
      candidates: [
        path.join(gameDir, 'BepInEx', 'core', 'MonoMod.RuntimeDetour.dll'),
        path.join(gameDir, 'RainWorld_Data', 'Managed', 'MonoMod.RuntimeDetour.dll'),
      ],
    },
    {
      name: 'MonoMod.Utils.dll',
      candidates: [
        path.join(gameDir, 'BepInEx', 'core', 'MonoMod.Utils.dll'),
        path.join(gameDir, 'RainWorld_Data', 'Managed', 'MonoMod.Utils.dll'),
      ],
    },
    {
      name: 'Mono.Cecil.dll',
      candidates: [
        path.join(gameDir, 'BepInEx', 'core', 'Mono.Cecil.dll'),
        path.join(gameDir, 'RainWorld_Data', 'Managed', 'Mono.Cecil.dll'),
      ],
    },
    {
      name: 'Fisobs.dll',
      candidates: [
        path.join(
          gameDir,
          'RainWorld_Data',
          'StreamingAssets',
          'mods',
          'fisobs',
          'newest',
          'plugins',
          'Fisobs.dll',
        ),
        path.join(
          gameDir,
          'RainWorld_Data',
          'StreamingAssets',
          'mods',
          'fisobs',
          'plugins',
          'Fisobs.dll',
        ),
      ],
    },
  ];

  return specs.map((spec) => {
    const found = spec.candidates.find((p) => fs.existsSync(p)) ?? null;
    return {
      name: spec.name,
      path: found,
      exists: found !== null,
    };
  });
}

function countPalettePngs(palettesDir: string): number {
  if (!fs.existsSync(palettesDir)) return 0;
  try {
    return fs
      .readdirSync(palettesDir)
      .filter((name) => /^palette-?\d+\.png$/i.test(name)).length;
  } catch {
    return 0;
  }
}

export function inspectEnvironment(
  paths: StudioPaths,
  options: { serverPort?: number; clientPort?: number; refreshDotnet?: boolean } = {},
): EnvInfo {
  const dotnet = detectDotnetVersion(options.refreshDotnet);
  const dlls = locateDllCandidates(paths.gameDir);
  const fisobsEntry = dlls.find((d) => d.name === 'Fisobs.dll');
  const paletteCount = countPalettePngs(paths.palettesDir);

  return {
    ok: true,
    appVersion: STUDIO_APP_VERSION,
    targetGameVersion: TARGET_GAME_VERSION,
    workspaceRoot: paths.workspaceRoot,
    gameDir: paths.gameDir,
    modsDir: paths.modsDir,
    palettesDir: paths.palettesDir,
    paletteCount,
    dotnetAvailable: dotnet.available,
    dotnetVersion: dotnet.version,
    fisobsAvailable: Boolean(fisobsEntry?.exists),
    fisobsDllPath: fisobsEntry?.path ?? null,
    dlls,
    serverPort: options.serverPort ?? DEFAULT_SERVER_PORT,
    clientPort: options.clientPort ?? DEFAULT_CLIENT_PORT,
  };
}
