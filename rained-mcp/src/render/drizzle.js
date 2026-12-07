import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { resolveConfig } from '../config.js';
import { readPngHeader } from '../png.js';
import { readZipEntries } from '../rwlz.js';

function createBootstrapDataDir() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rained-mcp-drizzle-data-'));
  fs.mkdirSync(path.join(dir, 'Graphics'), { recursive: true });
  fs.mkdirSync(path.join(dir, 'Props'), { recursive: true });
  fs.mkdirSync(path.join(dir, 'Levels'), { recursive: true });
  fs.mkdirSync(path.join(dir, 'Materials'), { recursive: true });
  fs.mkdirSync(path.join(dir, 'Effects'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'Graphics', 'Init.txt'), '', 'utf8');
  fs.writeFileSync(path.join(dir, 'Props', 'Init.txt'), '', 'utf8');
  fs.writeFileSync(path.join(dir, 'Props', 'propColors.txt'), '', 'utf8');
  return dir;
}

/**
 * Invokes official Rained.Console.exe --render to render a Rained .txt / .rwlz room
 * into Rain World game-ready geometry .txt + camera screen PNGs via Drizzle.
 */
export async function renderWithDrizzle({
  levelPath,
  outputDir = null,
  dataDir = null,
  rainedConsoleExe = null,
  threads = null,
  timeoutMs = 120000,
} = {}) {
  if (!levelPath) throw new Error('levelPath is required');
  const absLevel = path.resolve(levelPath);
  if (!fs.existsSync(absLevel)) {
    throw new Error(`Level file does not exist: ${absLevel}`);
  }

  const ext = path.extname(absLevel).toLowerCase();
  const levelName = path.basename(absLevel, ext);

  let renderInputPath = absLevel;
  let tempRwlzExtractDir = null;

  if (ext === '.txt') {
    const lightPng = path.join(path.dirname(absLevel), `${levelName}.png`);
    if (!fs.existsSync(lightPng)) {
      throw new Error(
        `Missing companion lightmap PNG '${lightPng}'. Drizzle --render requires both <room>.txt and <room>.png.`
      );
    }
  } else if (ext === '.rwlz') {
    // Work around Rained v2.5.1 DrizzleRender.ConsoleRender checking for sibling .txt/.png before ConvertToDrizzle
    const entries = readZipEntries(fs.readFileSync(absLevel));
    let txtBuf = null;
    let pngBuf = null;
    for (const [entryName, data] of entries) {
      if (entryName.includes('/') || entryName.includes('\\')) continue;
      if (entryName.toLowerCase().endsWith('.txt') && !txtBuf) txtBuf = data;
      else if (entryName.toLowerCase().endsWith('.png') && !pngBuf) pngBuf = data;
    }
    if (!txtBuf || !pngBuf) {
      throw new Error(`Invalid .rwlz archive '${absLevel}': must contain top-level .txt and .png files to render`);
    }
    tempRwlzExtractDir = fs.mkdtempSync(path.join(os.tmpdir(), 'rained-mcp-rwlz-'));
    renderInputPath = path.join(tempRwlzExtractDir, `${levelName}.txt`);
    fs.writeFileSync(renderInputPath, txtBuf);
    fs.writeFileSync(path.join(tempRwlzExtractDir, `${levelName}.png`), pngBuf);
  }

  const cfg = resolveConfig({ dataDir, rainedConsoleExe });
  if (!cfg.rainedConsoleExe || !fs.existsSync(cfg.rainedConsoleExe)) {
    throw new Error(
      `Rained.Console.exe not found. Set RAINED_DIR or RAINED_CONSOLE_EXE, or pass rainedConsoleExe.`
    );
  }

  let effectiveDataDir = cfg.dataDir;
  let usedBootstrapDataDir = false;
  if (!effectiveDataDir) {
    effectiveDataDir = createBootstrapDataDir();
    usedBootstrapDataDir = true;
  }

  const args = ['--no-autoloads', '--data', effectiveDataDir];
  if (threads !== null && threads !== undefined) {
    args.push('--threads', String(Math.max(0, Math.trunc(Number(threads)))));
  }
  args.push('--render', renderInputPath);

  const startedAt = Date.now();
  const procResult = await new Promise((resolve, reject) => {
    const child = spawn(cfg.rainedConsoleExe, args, {
      cwd: path.dirname(cfg.rainedConsoleExe),
      windowsHide: true,
    });

    let stdout = '';
    let stderr = '';
    let timedOut = false;

    const timer = setTimeout(() => {
      timedOut = true;
      try {
        child.kill('SIGTERM');
      } catch {
        // ignore
      }
    }, Math.max(5000, Number(timeoutMs) || 120000));

    child.stdout.on('data', (chunk) => {
      stdout += chunk.toString('utf8');
    });
    child.stderr.on('data', (chunk) => {
      stderr += chunk.toString('utf8');
    });

    child.on('error', (err) => {
      clearTimeout(timer);
      reject(err);
    });

    child.on('close', (code, signal) => {
      clearTimeout(timer);
      resolve({ code, signal, stdout, stderr, timedOut });
    });
  });

  const elapsedMs = Date.now() - startedAt;

  try {
    if (procResult.timedOut) {
      throw new Error(`Drizzle render timed out after ${timeoutMs}ms.\nSTDOUT:\n${procResult.stdout}\nSTDERR:\n${procResult.stderr}`);
    }
    if (procResult.code !== 0) {
      throw new Error(
        `Rained.Console.exe exited with code ${procResult.code}.\nSTDOUT:\n${procResult.stdout.trim()}\nSTDERR:\n${procResult.stderr.trim()}`
      );
    }

    const levelsOutDir = path.join(effectiveDataDir, 'Levels');
    const srcTxt = path.join(levelsOutDir, `${levelName}.txt`);
    if (!fs.existsSync(srcTxt)) {
      throw new Error(
        `Drizzle exited 0 but rendered geometry file was not found at '${srcTxt}'.\nSTDOUT:\n${procResult.stdout.trim()}`
      );
    }

    // Collect rendered camera PNGs: <levelName>_1.png, <levelName>_2.png, ...
    const allFiles = fs.readdirSync(levelsOutDir);
    const pngRegex = new RegExp(`^${levelName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}_(\\d+)\\.png$`, 'i');
    const srcPngs = allFiles
      .map((f) => ({ name: f, match: f.match(pngRegex) }))
      .filter((x) => x.match)
      .sort((a, b) => Number(a.match[1]) - Number(b.match[1]))
      .map((x) => path.join(levelsOutDir, x.name));

    // Determine final destination directory
    let finalDir = outputDir ? path.resolve(outputDir) : null;
    if (!finalDir && usedBootstrapDataDir) {
      finalDir = path.join(path.dirname(absLevel), 'rendered');
    }

    let finalTxt = srcTxt;
    let finalPngs = srcPngs;

    if (finalDir) {
      fs.mkdirSync(finalDir, { recursive: true });
      finalTxt = path.join(finalDir, path.basename(srcTxt));
      fs.copyFileSync(srcTxt, finalTxt);
      finalPngs = srcPngs.map((p) => {
        const dest = path.join(finalDir, path.basename(p));
        fs.copyFileSync(p, dest);
        return dest;
      });
    }

    const pngInfo = finalPngs.map((p) => {
      const hdr = readPngHeader(fs.readFileSync(p));
      return {
        path: p,
        width: hdr.width,
        height: hdr.height,
        bytes: hdr.byteLength,
      };
    });

    return {
      ok: true,
      levelName,
      sourcePath: absLevel,
      elapsedMs,
      usedBootstrapDataDir,
      dataDir: usedBootstrapDataDir ? '(temporary bootstrap)' : effectiveDataDir,
      outputTxt: finalTxt,
      outputTxtBytes: fs.statSync(finalTxt).size,
      outputPngs: pngInfo,
      stdout: procResult.stdout.trim(),
      stderr: procResult.stderr.trim(),
    };
  } finally {
    if (usedBootstrapDataDir) {
      try {
        fs.rmSync(effectiveDataDir, { recursive: true, force: true });
      } catch {
        // ignore cleanup failure
      }
    }
    if (tempRwlzExtractDir) {
      try {
        fs.rmSync(tempRwlzExtractDir, { recursive: true, force: true });
      } catch {
        // ignore cleanup failure
      }
    }
  }
}
