/**
 * Read-only Rain World BepInEx & exceptionLog.txt inspector.
 * Reuses `rained-mcp/src/workflow/deploy_uat.js` (`inspectRainWorldLogs`) with resilient fallback.
 */

import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import type { LogEntry, LogInspectResult } from '../../shared/types.js';
import type { StudioPaths } from './env.js';

interface RainedMcpLogReport {
  rainWorldDir: string | null;
  filesChecked?: Array<{
    id: string;
    path: string;
    exists: boolean;
    lines: number;
  }>;
  errorCount?: number;
  warningCount?: number;
  exceptionCount?: number;
  exceptions?: Array<{
    file: string;
    lineNumber: number;
    message: string;
    stack?: string[];
  }>;
  matchedLines?: Array<{
    file: string;
    lineNumber: number;
    level: 'error' | 'warning' | 'info';
    text: string;
  }>;
  health?: 'clean' | 'warnings' | 'errors';
  note?: string;
}

type InspectFn = (options?: {
  rainWorldDir?: string;
  modId?: string;
  query?: string;
  onlyErrors?: boolean;
  tail?: number;
}) => RainedMcpLogReport;

let cachedInspectFn: InspectFn | null | undefined;

async function loadRainedInspectFn(workspaceRoot: string): Promise<InspectFn | null> {
  if (cachedInspectFn !== undefined) return cachedInspectFn;

  const candidates = [
    'rained-mcp/src/workflow/deploy_uat.js',
    pathToFileURL(path.join(workspaceRoot, 'rained-mcp', 'src', 'workflow', 'deploy_uat.js')).href,
  ];

  for (const specifier of candidates) {
    try {
      const mod = (await import(specifier)) as { inspectRainWorldLogs?: InspectFn };
      if (typeof mod.inspectRainWorldLogs === 'function') {
        cachedInspectFn = mod.inspectRainWorldLogs;
        return cachedInspectFn;
      }
    } catch {
      // Try next candidate
    }
  }

  cachedInspectFn = null;
  return null;
}

function fallbackInspectLogs(
  gameDir: string,
  options: { modId?: string; query?: string; onlyErrors?: boolean; tail?: number },
): LogInspectResult {
  const bepinexLogPath = path.join(gameDir, 'BepInEx', 'LogOutput.log');
  const exceptionLogPath = path.join(gameDir, 'exceptionLog.txt');
  const bepinexLogExists = fs.existsSync(bepinexLogPath);
  const exceptionLogExists = fs.existsSync(exceptionLogPath);

  const modFilter = options.modId?.trim().toLowerCase() || null;
  const queryFilter = options.query?.trim().toLowerCase() || null;
  const onlyErrors = Boolean(options.onlyErrors);
  const tail = options.tail && options.tail > 0 ? Math.min(options.tail, 500) : 80;

  const errors: LogEntry[] = [];
  const warnings: LogEntry[] = [];
  const recentLines: string[] = [];

  const errRe =
    /\[(?:Error|Fatal)\s*:|Exception\b|NullReferenceException|MissingMethodException|TypeLoadException|Failed to load|Could not load/i;
  const warnRe = /\[Warning\s*:|\bWARN(?:ING)?\b/i;

  const inspectFile = (filePath: string, source: 'BepInEx' | 'exceptionLog', alwaysError: boolean) => {
    if (!fs.existsSync(filePath)) return;
    const lines = fs.readFileSync(filePath, 'utf8').replace(/\r\n/g, '\n').split('\n');
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      if (!line.trim()) continue;
      const lower = line.toLowerCase();
      if (modFilter && !lower.includes(modFilter)) continue;
      if (queryFilter && !lower.includes(queryFilter)) continue;

      const isErr = alwaysError || errRe.test(line);
      const isWarn = !isErr && warnRe.test(line);
      if (isErr && errors.length < 100) {
        errors.push({ source, level: 'error', message: line.trim(), lineNumber: i + 1 });
      } else if (isWarn && warnings.length < 100) {
        warnings.push({ source, level: 'warning', message: line.trim(), lineNumber: i + 1 });
      }
      if (!onlyErrors || isErr) {
        recentLines.push(`[${source}:${i + 1}] ${line.trimEnd()}`);
      }
    }
  };

  inspectFile(bepinexLogPath, 'BepInEx', false);
  inspectFile(exceptionLogPath, 'exceptionLog', true);

  const hasErrors = errors.length > 0;
  const summary = !bepinexLogExists && !exceptionLogExists
    ? 'No Rain World log files found yet. Launch Rain World once to generate BepInEx/LogOutput.log.'
    : hasErrors
      ? `Detected ${errors.length} error(s) and ${warnings.length} warning(s).`
      : warnings.length > 0
        ? `Clean of errors (${warnings.length} warning(s)).`
        : 'Logs are clean (0 errors, 0 warnings).';

  return {
    ok: true,
    gameDir,
    bepinexLogPath,
    exceptionLogPath,
    bepinexLogExists,
    exceptionLogExists,
    hasErrors,
    summary,
    errors,
    warnings,
    recentLines: recentLines.slice(-tail),
    inspectedAt: new Date().toISOString(),
  };
}

export async function inspectLogs(
  paths: StudioPaths,
  options: { modId?: string; query?: string; onlyErrors?: boolean; tail?: number } = {},
): Promise<LogInspectResult> {
  const inspectFn = await loadRainedInspectFn(paths.workspaceRoot);
  if (!inspectFn) {
    return fallbackInspectLogs(paths.gameDir, options);
  }

  try {
    const report = inspectFn({
      rainWorldDir: paths.gameDir,
      modId: options.modId,
      query: options.query,
      onlyErrors: options.onlyErrors,
      tail: options.tail ?? 80,
    });

    const bepinexFile = report.filesChecked?.find((f) => f.id === 'bepinex');
    const exceptionFile = report.filesChecked?.find((f) => f.id === 'exceptionLog');
    const bepinexLogPath = bepinexFile?.path ?? path.join(paths.gameDir, 'BepInEx', 'LogOutput.log');
    const exceptionLogPath = exceptionFile?.path ?? path.join(paths.gameDir, 'exceptionLog.txt');
    const bepinexLogExists = Boolean(bepinexFile?.exists);
    const exceptionLogExists = Boolean(exceptionFile?.exists);

    const errors: LogEntry[] = [];
    const warnings: LogEntry[] = [];
    const recentLines: string[] = [];

    for (const exc of report.exceptions ?? []) {
      const source: 'BepInEx' | 'exceptionLog' = exc.file.toLowerCase().includes('exceptionlog')
        ? 'exceptionLog'
        : 'BepInEx';
      const stackSuffix = exc.stack && exc.stack.length > 0 ? `\n  ${exc.stack.join('\n  ')}` : '';
      errors.push({
        source,
        level: 'error',
        message: `${exc.message}${stackSuffix}`,
        lineNumber: exc.lineNumber,
      });
    }

    const seenErrKey = new Set(errors.map((e) => `${e.source}:${e.lineNumber}`));
    for (const line of report.matchedLines ?? []) {
      const source: 'BepInEx' | 'exceptionLog' = line.file.toLowerCase().includes('exceptionlog')
        ? 'exceptionLog'
        : 'BepInEx';
      recentLines.push(`[${line.file}:${line.lineNumber}] ${line.text}`);

      if (line.level === 'error' && !seenErrKey.has(`${source}:${line.lineNumber}`)) {
        errors.push({
          source,
          level: 'error',
          message: line.text.trim(),
          lineNumber: line.lineNumber,
        });
      } else if (line.level === 'warning') {
        warnings.push({
          source,
          level: 'warning',
          message: line.text.trim(),
          lineNumber: line.lineNumber,
        });
      }
    }

    const errorTotal = Math.max(report.errorCount ?? 0, errors.length);
    const warningTotal = Math.max(report.warningCount ?? 0, warnings.length);
    const hasErrors = report.health === 'errors' || errorTotal > 0;
    const summary = report.note
      ? report.note
      : !bepinexLogExists && !exceptionLogExists
        ? 'No Rain World log files found yet. Launch Rain World once to generate BepInEx/LogOutput.log.'
        : hasErrors
          ? `Detected ${errorTotal} error(s) and ${warningTotal} warning(s).`
          : warningTotal > 0
            ? `Clean of errors (${warningTotal} warning(s)).`
            : 'Logs are clean (0 errors, 0 warnings).';

    return {
      ok: true,
      gameDir: report.rainWorldDir ?? paths.gameDir,
      bepinexLogPath,
      exceptionLogPath,
      bepinexLogExists,
      exceptionLogExists,
      hasErrors,
      summary,
      errors: errors.slice(0, 100),
      warnings: warnings.slice(0, 100),
      recentLines,
      inspectedAt: new Date().toISOString(),
    };
  } catch {
    return fallbackInspectLogs(paths.gameDir, options);
  }
}
