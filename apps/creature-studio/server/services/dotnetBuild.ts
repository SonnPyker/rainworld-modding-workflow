/**
 * Runs `dotnet build -c Release` against an exported Creature Studio mod project,
 * parses MSBuild error/warning diagnostics, and locates the compiled `.dll`.
 */

import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import type {
  BuildDiagnostic,
  BuildResult,
  CreatureProject,
  SourceCodeMode,
} from '../../shared/types.js';
import type { CodegenFn } from './codegenBridge.js';
import type { StudioPaths } from './env.js';
import {
  exportProjectSource,
  hasExistingCustomSource,
  resolveModSourceDir,
  syncLockedRelationshipsToSourceDir,
  syncProjectSpritesToSourceDir,
} from './exportSource.js';
import type { ProjectStore } from './projectStore.js';

const DEFAULT_BUILD_TIMEOUT_MS = 90_000;

const MSBUILD_DIAG_RE =
  /^\s*(?:(.+?)\((\d+),(\d+)\):\s+)?(error|warning)\s+([A-Za-z]+\d+):\s+(.+?)(?:\s+\[.*\])?\s*$/i;

const EXCLUDED_DEPENDENCY_DLLS = new Set([
  'bepinex.dll',
  'fisobs.dll',
  'public-assembly-csharp.dll',
  'hooks-assembly-csharp.dll',
  'assembly-csharp.dll',
  'assembly-csharp-firstpass.dll',
  'unityengine.dll',
  'unityengine.coremodule.dll',
  'unityengine.audiomodule.dll',
  'unity.mathematics.dll',
  'monomod.runtimedetour.dll',
  'monomod.utils.dll',
  'mono.cecil.dll',
]);

export function parseMsBuildDiagnostics(output: string): BuildDiagnostic[] {
  const diagnostics: BuildDiagnostic[] = [];
  const seen = new Set<string>();
  const lines = output.replace(/\r\n/g, '\n').split('\n');

  for (const line of lines) {
    const match = MSBUILD_DIAG_RE.exec(line);
    if (!match) continue;

    const file = match[1]?.trim() || undefined;
    const lineNum = match[2] ? Number.parseInt(match[2], 10) : undefined;
    const colNum = match[3] ? Number.parseInt(match[3], 10) : undefined;
    const severity: 'error' | 'warning' =
      match[4].toLowerCase() === 'error' ? 'error' : 'warning';
    const code = match[5].toUpperCase();
    const message = match[6].trim();

    const dedupKey = `${severity}|${code}|${file ?? ''}|${lineNum ?? ''}|${message}`;
    if (seen.has(dedupKey)) continue;
    seen.add(dedupKey);

    diagnostics.push({
      severity,
      code,
      message,
      file,
      line: Number.isFinite(lineNum) ? lineNum : undefined,
      column: Number.isFinite(colNum) ? colNum : undefined,
    });
  }

  return diagnostics;
}

export function locateBuiltModDll(sourceDir: string, csprojName?: string): string | null {
  const expectedBase = csprojName ? path.basename(csprojName, '.csproj').toLowerCase() : null;

  const candidateDirs = [
    path.join(sourceDir, 'mod', 'plugins'),
    path.join(sourceDir, 'plugins'),
    path.join(sourceDir, 'bin', 'Release', 'net48'),
    path.join(sourceDir, 'bin', 'Release'),
    path.join(sourceDir, 'bin', 'Debug', 'net48'),
  ];

  for (const dir of candidateDirs) {
    if (!fs.existsSync(dir)) continue;
    const dlls = fs
      .readdirSync(dir)
      .filter((name) => name.toLowerCase().endsWith('.dll'))
      .filter((name) => !EXCLUDED_DEPENDENCY_DLLS.has(name.toLowerCase()));

    if (expectedBase) {
      const exact = dlls.find((name) => name.toLowerCase() === `${expectedBase}.dll`);
      if (exact) return path.join(dir, exact);
    }
    if (dlls.length > 0) {
      return path.join(dir, dlls[0]);
    }
  }

  return null;
}

export interface DotnetBuildOptions {
  codegen?: CodegenFn;
  timeoutMs?: number;
  dotnetCommand?: string;
}

function runDotnetProcess(
  command: string,
  args: string[],
  cwd: string,
  timeoutMs: number,
): Promise<{ exitCode: number; stdout: string; stderr: string; timedOut: boolean }> {
  return new Promise((resolve) => {
    let stdout = '';
    let stderr = '';
    let settled = false;
    let timedOut = false;

    const child = spawn(command, args, {
      cwd,
      windowsHide: true,
      stdio: ['ignore', 'pipe', 'pipe'],
    });

    const timer = setTimeout(() => {
      if (settled) return;
      timedOut = true;
      try {
        child.kill();
      } catch {
        // ignore
      }
    }, timeoutMs);

    child.stdout?.on('data', (chunk: Buffer) => {
      stdout += chunk.toString('utf8');
    });

    child.stderr?.on('data', (chunk: Buffer) => {
      stderr += chunk.toString('utf8');
    });

    child.on('error', (err) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve({
        exitCode: 127,
        stdout,
        stderr: stderr ? `${stderr}\n${err.message}` : err.message,
        timedOut: false,
      });
    });

    child.on('close', (code) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve({
        exitCode: timedOut ? 124 : (code ?? 1),
        stdout,
        stderr: timedOut ? `${stderr}\ndotnet build timed out after ${timeoutMs}ms.` : stderr,
        timedOut,
      });
    });
  });
}

export async function buildCreatureProject(
  project: CreatureProject,
  paths: StudioPaths,
  store: ProjectStore,
  options: DotnetBuildOptions = {},
): Promise<BuildResult> {
  const startedAt = Date.now();
  const candidateSourceDir = resolveModSourceDir(project, paths);
  const useLockedCustomSource =
    project.customSourceLock === true && hasExistingCustomSource(candidateSourceDir);

  let sourceDir: string;
  let sourceMode: SourceCodeMode;
  const preWarnings: BuildDiagnostic[] = [];

  if (useLockedCustomSource) {
    // Honor Custom C# Source Lock: compile bespoke *.csproj directly without overwriting src/!
    // Still sync opt-in `// <STUDIO:RELATIONSHIPS>` blocks + sprites so UI relationship edits always apply.
    sourceDir = candidateSourceDir;
    sourceMode = 'custom-locked';
    syncProjectSpritesToSourceDir(project, store, sourceDir, { preserveExisting: true });
    syncLockedRelationshipsToSourceDir(project, sourceDir);
  } else {
    const exported = await exportProjectSource(project, paths, store, {
      codegen: options.codegen,
    });
    sourceDir = exported.sourceDir;
    sourceMode = 'generated';
    if (project.customSourceLock === true) {
      preWarnings.push({
        severity: 'warning',
        code: 'STUDIO_LOCK_BOOTSTRAPPED',
        message:
          'Custom C# Source Lock was enabled before any .csproj existed; bootstrapped initial source once so build can proceed.',
      });
    }
  }

  const csprojFile = fs
    .readdirSync(sourceDir)
    .find((name) => name.toLowerCase().endsWith('.csproj'));

  if (!csprojFile) {
    return {
      ok: false,
      projectId: project.id,
      sourceDir,
      csprojPath: '',
      outputDllPath: null,
      durationMs: Date.now() - startedAt,
      exitCode: 1,
      stdout: '',
      stderr: 'Generated source directory does not contain a .csproj file.',
      diagnostics: [
        ...preWarnings,
        {
          severity: 'error',
          code: 'STUDIO001',
          message: 'No .csproj file found in exported source directory.',
        },
      ],
      builtAt: new Date().toISOString(),
      sourceMode,
    };
  }

  const csprojPath = path.join(sourceDir, csprojFile);
  // Clear previous mod/plugins DLLs so a renamed assembly never leaves stale DLLs behind
  const modPluginsDir = path.join(sourceDir, 'mod', 'plugins');
  if (fs.existsSync(modPluginsDir)) {
    for (const file of fs.readdirSync(modPluginsDir)) {
      if (file.toLowerCase().endsWith('.dll')) {
        fs.rmSync(path.join(modPluginsDir, file), { force: true });
      }
    }
  }

  const timeoutMs = options.timeoutMs ?? DEFAULT_BUILD_TIMEOUT_MS;
  const cmd = options.dotnetCommand ?? 'dotnet';
  const args = [
    'build',
    csprojPath,
    '-c',
    'Release',
    '--nologo',
    `-p:RainWorldDir=${paths.gameDir}`,
  ];

  const proc = await runDotnetProcess(cmd, args, sourceDir, timeoutMs);
  const combinedOutput = `${proc.stdout}\n${proc.stderr}`;
  const diagnostics = [...preWarnings, ...parseMsBuildDiagnostics(combinedOutput)];

  if (proc.exitCode !== 0 && !diagnostics.some((d) => d.severity === 'error')) {
    diagnostics.push({
      severity: 'error',
      code: proc.timedOut ? 'DOTNET_TIMEOUT' : 'DOTNET_BUILD_FAILED',
      message:
        proc.stderr.trim() ||
        proc.stdout.trim().split('\n').slice(-5).join(' | ') ||
        `dotnet build failed with exit code ${proc.exitCode}`,
    });
  }

  const outputDllPath = proc.exitCode === 0 ? locateBuiltModDll(sourceDir, csprojFile) : null;
  const ok = proc.exitCode === 0 && outputDllPath !== null;

  if (proc.exitCode === 0 && !outputDllPath) {
    diagnostics.push({
      severity: 'error',
      code: 'STUDIO002',
      message: 'dotnet build exited 0, but compiled mod DLL could not be located in mod/plugins or bin/Release.',
    });
  }

  return {
    ok,
    projectId: project.id,
    sourceDir,
    csprojPath,
    outputDllPath,
    durationMs: Date.now() - startedAt,
    exitCode: proc.exitCode,
    stdout: proc.stdout,
    stderr: proc.stderr,
    diagnostics,
    builtAt: new Date().toISOString(),
    sourceMode,
  };
}
