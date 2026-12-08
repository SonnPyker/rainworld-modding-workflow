/**
 * Safe deployment of compiled Rain World Creature Studio mods into
 * `Rain World/RainWorld_Data/StreamingAssets/mods/<modId>/` (or an isolated test deployRootDir).
 *
 * Strictly refuses protected vanilla/DLC/dependency mod IDs (HTTP 400).
 */

import fs from 'node:fs';
import path from 'node:path';
import { sanitizeModId } from '../../shared/schema.js';
import type { CreatureProject, DeployResult } from '../../shared/types.js';
import type { CodegenFn } from './codegenBridge.js';
import { buildCreatureProject, locateBuiltModDll } from './dotnetBuild.js';
import type { StudioPaths } from './env.js';
import { exportProjectSource } from './exportSource.js';
import type { ProjectStore } from './projectStore.js';
import {
  HttpError,
  assertPathInsideRoot,
  assertSafeModIdForDeploy,
} from './security.js';
import {
  buildSoundsTxt,
  resolveProjectSfxDir,
  syncProjectSfxToModDir,
} from './sfxManager.js';

function copyFileHandlingLock(srcPath: string, dstPath: string): void {
  try {
    fs.copyFileSync(srcPath, dstPath);
  } catch (err) {
    const code = err && typeof err === 'object' && 'code' in err ? String((err as { code?: unknown }).code) : '';
    if (code === 'EBUSY' || code === 'EPERM' || code === 'EACCES') {
      throw new HttpError(
        409,
        'Cannot overwrite DLL because Rain World is currently running and locking the file. Close Rain World and click Update Mod again.',
        { code, targetPath: dstPath },
      );
    }
    throw err;
  }
}

function copyDirectoryRecursive(
  srcDir: string,
  dstDir: string,
  baseDeployDir: string,
  copiedFiles: string[],
  skipDirNames: Set<string> = new Set(),
): void {
  if (!fs.existsSync(srcDir)) return;
  fs.mkdirSync(dstDir, { recursive: true });

  for (const entry of fs.readdirSync(srcDir, { withFileTypes: true })) {
    if (entry.isDirectory()) {
      if (skipDirNames.has(entry.name.toLowerCase())) continue;
      copyDirectoryRecursive(
        path.join(srcDir, entry.name),
        path.join(dstDir, entry.name),
        baseDeployDir,
        copiedFiles,
        skipDirNames,
      );
    } else if (entry.isFile()) {
      const srcPath = path.join(srcDir, entry.name);
      const dstPath = assertPathInsideRoot(
        path.join(dstDir, entry.name),
        baseDeployDir,
        entry.name,
      );
      copyFileHandlingLock(srcPath, dstPath);
      copiedFiles.push(path.relative(baseDeployDir, dstPath).replace(/\\/g, '/'));
    }
  }
}

export interface DeployOptions {
  autoBuild?: boolean;
  codegen?: CodegenFn;
  dotnetCommand?: string;
}

export async function deployCreatureProject(
  project: CreatureProject,
  paths: StudioPaths,
  store: ProjectStore,
  options: DeployOptions = {},
): Promise<DeployResult> {
  // 1. Strict modId safety check (blocks watcher, moreslugcats, rwremix, jollycoop, expedition, devtools, fisobs)
  const modId = assertSafeModIdForDeploy(project.modId);
  const deployRoot = path.resolve(paths.deployRootDir);
  const deployDir = assertPathInsideRoot(
    path.join(deployRoot, modId),
    deployRoot,
    `deploy directory for ${modId}`,
  );

  const safeWorkspaceFolder = sanitizeModId(project.modId, project.id);
  const sourceDir = assertPathInsideRoot(
    path.join(paths.workspaceModsDir, safeWorkspaceFolder),
    paths.workspaceModsDir,
    'workspace mod directory',
  );

  const warnings: string[] = [];

  // 2. Optionally run build first, or ensure source files (modinfo.json & sprites) are exported
  let builtDllPath: string | null = null;
  if (options.autoBuild) {
    const buildRes = await buildCreatureProject(project, paths, store, {
      codegen: options.codegen,
      dotnetCommand: options.dotnetCommand,
    });
    if (!buildRes.ok || !buildRes.outputDllPath) {
      throw new HttpError(
        400,
        'Auto-build failed before deploy. Fix C# build diagnostics first.',
        { buildResult: buildRes },
      );
    }
    builtDllPath = buildRes.outputDllPath;
  } else {
    if (!fs.existsSync(sourceDir)) {
      await exportProjectSource(project, paths, store, { codegen: options.codegen });
    }
    const csprojName = fs
      .readdirSync(sourceDir)
      .find((name) => name.toLowerCase().endsWith('.csproj'));
    builtDllPath = locateBuiltModDll(sourceDir, csprojName);
  }

  if (!builtDllPath || !fs.existsSync(builtDllPath)) {
    throw new HttpError(
      400,
      `Compiled mod DLL not found for "${modId}". Run Build DLL first or deploy with autoBuild: true.`,
    );
  }

  // Ensure modinfo.json exists (re-export if missing)
  let modInfoPath = path.join(sourceDir, 'mod', 'modinfo.json');
  if (!fs.existsSync(modInfoPath)) {
    const rootModInfo = path.join(sourceDir, 'modinfo.json');
    if (fs.existsSync(rootModInfo)) {
      modInfoPath = rootModInfo;
    } else {
      await exportProjectSource(project, paths, store, { codegen: options.codegen });
    }
  }

  if (!fs.existsSync(modInfoPath)) {
    throw new HttpError(
      400,
      `modinfo.json not found in exported source for "${modId}". Run Export Source first.`,
    );
  }

  // 3. Copy mod payload into `<deployRootDir>/<modId>/`
  fs.mkdirSync(deployDir, { recursive: true });
  const copiedFiles: string[] = [];

  // Copy modinfo.json
  const dstModInfo = assertPathInsideRoot(
    path.join(deployDir, 'modinfo.json'),
    deployDir,
    'modinfo.json',
  );
  copyFileHandlingLock(modInfoPath, dstModInfo);
  copiedFiles.push('modinfo.json');

  // Copy compiled DLL into plugins/<DllName>.dll
  const pluginsDir = assertPathInsideRoot(
    path.join(deployDir, 'plugins'),
    deployDir,
    'plugins',
  );
  fs.mkdirSync(pluginsDir, { recursive: true });
  const dllFileName = path.basename(builtDllPath);
  const dstDllPath = assertPathInsideRoot(
    path.join(pluginsDir, dllFileName),
    deployDir,
    `plugins/${dllFileName}`,
  );
  copyFileHandlingLock(builtDllPath, dstDllPath);
  copiedFiles.push(`plugins/${dllFileName}`);

  // Ensure project custom SFX (.wav/.ogg + modify/soundeffects/sounds.txt) are synced into mod/ before deploy
  const modAssetsDir = path.join(sourceDir, 'mod');
  const projectSfxDir = resolveProjectSfxDir(project.id, paths);
  if (fs.existsSync(projectSfxDir) || buildSoundsTxt(project).length > 0) {
    fs.mkdirSync(modAssetsDir, { recursive: true });
    syncProjectSfxToModDir(project, projectSfxDir, modAssetsDir);
  }

  // Copy mod/ assets (atlases/, sprites/, soundeffects/, modify/, icon_*.png, thumbnail.png) — skipping plugins/ already copied
  if (fs.existsSync(modAssetsDir)) {
    for (const entry of fs.readdirSync(modAssetsDir, { withFileTypes: true })) {
      const lower = entry.name.toLowerCase();
      if (lower === 'modinfo.json' || lower === 'plugins') continue;
      const srcEntry = path.join(modAssetsDir, entry.name);
      const dstEntry = assertPathInsideRoot(
        path.join(deployDir, entry.name),
        deployDir,
        entry.name,
      );
      if (entry.isDirectory()) {
        copyDirectoryRecursive(srcEntry, dstEntry, deployDir, copiedFiles);
      } else if (entry.isFile()) {
        copyFileHandlingLock(srcEntry, dstEntry);
        copiedFiles.push(entry.name);
      }
    }
  }

  // Also ensure sprites/ from sourceDir root are copied if mod/sprites didn't exist
  const rootSpritesDir = path.join(sourceDir, 'sprites');
  const deploySpritesDir = path.join(deployDir, 'sprites');
  if (fs.existsSync(rootSpritesDir) && !fs.existsSync(deploySpritesDir)) {
    copyDirectoryRecursive(rootSpritesDir, deploySpritesDir, deployDir, copiedFiles);
  }

  if (
    (project.tier === 'fisobs-creature' || project.tier === 'fisobs-item') &&
    !project.requirements.includes('fisobs')
  ) {
    warnings.push(
      'Fisobs tier mod requires the "fisobs" mod enabled in Rain World Remix menu.',
    );
  }

  return {
    ok: true,
    projectId: project.id,
    modId,
    deployDir,
    copiedFiles: Array.from(new Set(copiedFiles)),
    warnings,
    deployedAt: new Date().toISOString(),
  };
}
