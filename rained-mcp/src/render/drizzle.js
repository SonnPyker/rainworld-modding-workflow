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
  expectedCameras = null,
  onProgress = null,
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
  const levelsOutDir = path.join(effectiveDataDir, 'Levels');
  const escapedLevelName = levelName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const pngRegex = new RegExp(`^${escapedLevelName}_(\\d+)\\.png$`, 'i');

  const progressState = {
    phase: 'initializing',
    percent: 3,
    currentCamera: 0,
    completedCameras: 0,
    totalCameras: Math.max(0, Math.trunc(Number(expectedCameras) || 0)),
    elapsedMs: 0,
    etaMs: null,
    message: 'Starting Drizzle console renderer…',
    lastLogLine: null,
  };

  const emitProgress = (patch = {}) => {
    Object.assign(progressState, patch);
    progressState.elapsedMs = Date.now() - startedAt;
    if (
      progressState.phase === 'cameras' &&
      progressState.totalCameras > 0 &&
      progressState.completedCameras > 0 &&
      progressState.completedCameras < progressState.totalCameras
    ) {
      const avgPerCam = progressState.elapsedMs / progressState.completedCameras;
      progressState.etaMs = Math.max(
        1000,
        Math.round(avgPerCam * (progressState.totalCameras - progressState.completedCameras))
      );
    } else if (progressState.phase === 'saving' || progressState.phase === 'copying') {
      progressState.etaMs = 2000;
    } else if (progressState.phase === 'done') {
      progressState.etaMs = 0;
    }
    if (typeof onProgress === 'function') {
      try {
        onProgress({ ...progressState });
      } catch {
        // ignore listener errors
      }
    }
  };

  const calcCameraPercent = (completed, total, inFlightFraction = 0) => {
    if (!total || total <= 0) return Math.min(90, Math.max(12, progressState.percent));
    const ratio = Math.max(0, Math.min(1, (completed + inFlightFraction) / total));
    return Math.min(92, Math.round(12 + ratio * 80));
  };

  const parseStdoutLine = (rawLine) => {
    const line = rawLine.trim();
    if (!line) return;
    progressState.lastLogLine = line;

    if (/Initializing Lingo runtime/i.test(line)) {
      emitProgress({ phase: 'initializing', percent: Math.max(progressState.percent, 6), message: 'Initializing Lingo runtime…' });
      return;
    }
    if (/^Start render/i.test(line)) {
      emitProgress({ phase: 'preparing', percent: Math.max(progressState.percent, 10), message: 'Preparing geometry, tiles, props & effects…' });
      return;
    }
    const camStart = line.match(/Rendering\s+(\d+)\s+of\s+(\d+)\s+camera/i);
    if (camStart) {
      const cur = Number(camStart[1]);
      const tot = Number(camStart[2]);
      const completed = Math.max(progressState.completedCameras, cur - 1);
      emitProgress({
        phase: 'cameras',
        currentCamera: cur,
        completedCameras: completed,
        totalCameras: tot,
        percent: Math.max(progressState.percent, calcCameraPercent(completed, tot, 0.25)),
        message: `Rendering camera ${cur} / ${tot}…`,
      });
      return;
    }
    const camDone = line.match(/Finished\s+.+_(\d+)\.png/i);
    if (camDone) {
      const idx = Number(camDone[1]);
      const completed = Math.max(progressState.completedCameras, idx);
      const tot = Math.max(progressState.totalCameras, completed);
      emitProgress({
        phase: 'cameras',
        currentCamera: Math.min(tot, completed + 1),
        completedCameras: completed,
        totalCameras: tot,
        percent: Math.max(progressState.percent, calcCameraPercent(completed, tot, 0)),
        message: `Rendered camera ${completed} / ${tot}`,
      });
      return;
    }
    if (/^saving:|^saved22:/i.test(line)) {
      emitProgress({
        phase: 'saving',
        completedCameras: progressState.totalCameras || progressState.completedCameras,
        percent: Math.max(progressState.percent, 94),
        message: 'Writing level geometry & rendered screens…',
      });
      return;
    }
    if (/Render finished in/i.test(line)) {
      emitProgress({
        phase: 'copying',
        completedCameras: progressState.totalCameras || progressState.completedCameras,
        percent: Math.max(progressState.percent, 97),
        message: line,
      });
    }
  };

  emitProgress();

  const procResult = await new Promise((resolve, reject) => {
    const child = spawn(cfg.rainedConsoleExe, args, {
      cwd: path.dirname(cfg.rainedConsoleExe),
      windowsHide: true,
    });

    let stdout = '';
    let stderr = '';
    let lineBuf = '';
    let timedOut = false;

    const timer = setTimeout(() => {
      timedOut = true;
      try {
        child.kill('SIGTERM');
      } catch {
        // ignore
      }
    }, Math.max(5000, Number(timeoutMs) || 120000));

    // Fallback disk watcher: .NET Console stdout can be block-buffered when piped on Windows,
    // so watch freshly written <levelName>_*.png timestamps directly in Data/Levels!
    const filePoll = setInterval(() => {
      try {
        if (!fs.existsSync(levelsOutDir)) {
          emitProgress();
          return;
        }
        const entries = fs.readdirSync(levelsOutDir);
        let freshCount = 0;
        let maxFreshIdx = 0;
        for (const name of entries) {
          const m = name.match(pngRegex);
          if (!m) continue;
          const st = fs.statSync(path.join(levelsOutDir, name));
          if (st.mtimeMs >= startedAt - 1500 && st.size > 0) {
            freshCount++;
            const idx = Number(m[1]);
            if (idx > maxFreshIdx) maxFreshIdx = idx;
          }
        }
        const completed = Math.max(progressState.completedCameras, freshCount, maxFreshIdx);
        const tot = Math.max(progressState.totalCameras, completed);
        if (completed > 0 && progressState.phase !== 'saving' && progressState.phase !== 'copying') {
          emitProgress({
            phase: 'cameras',
            completedCameras: completed,
            currentCamera: Math.min(tot || completed, completed + 1),
            totalCameras: tot,
            percent: Math.max(progressState.percent, calcCameraPercent(completed, tot, 0.15)),
            message: tot > 0
              ? `Rendered ${completed} / ${tot} camera${tot === 1 ? '' : 's'}…`
              : `Rendered ${completed} camera${completed === 1 ? '' : 's'}…`,
          });
        } else {
          // Gently tick elapsed time & preparing message while Lingo crunches shared geometry/effects
          const sec = Math.floor((Date.now() - startedAt) / 1000);
          const prepPct = progressState.phase === 'initializing' || progressState.phase === 'preparing'
            ? Math.min(11, 5 + Math.floor(sec / 4))
            : progressState.percent;
          emitProgress({
            phase: sec >= 3 && progressState.phase === 'initializing' ? 'preparing' : progressState.phase,
            percent: Math.max(progressState.percent, prepPct),
            message:
              sec >= 3 && (progressState.phase === 'initializing' || progressState.phase === 'preparing')
                ? `Building geometry, tiles, props & effects (${sec}s)…`
                : progressState.message,
          });
        }
      } catch {
        emitProgress();
      }
    }, 1000);

    const stopTimers = () => {
      clearTimeout(timer);
      clearInterval(filePoll);
    };

    child.stdout.on('data', (chunk) => {
      const text = chunk.toString('utf8');
      stdout += text;
      lineBuf += text;
      const parts = lineBuf.split(/\r?\n/);
      lineBuf = parts.pop() ?? '';
      for (const line of parts) parseStdoutLine(line);
    });
    child.stderr.on('data', (chunk) => {
      stderr += chunk.toString('utf8');
    });

    child.on('error', (err) => {
      stopTimers();
      reject(err);
    });

    child.on('close', (code, signal) => {
      stopTimers();
      if (lineBuf.trim()) parseStdoutLine(lineBuf);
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

    const srcTxt = path.join(levelsOutDir, `${levelName}.txt`);
    if (!fs.existsSync(srcTxt)) {
      throw new Error(
        `Drizzle exited 0 but rendered geometry file was not found at '${srcTxt}'.\nSTDOUT:\n${procResult.stdout.trim()}`
      );
    }

    // Collect rendered camera PNGs: <levelName>_1.png, <levelName>_2.png, ...
    const allFiles = fs.readdirSync(levelsOutDir);
    const srcPngs = allFiles
      .map((f) => ({ name: f, match: f.match(pngRegex) }))
      .filter((x) => x.match)
      .sort((a, b) => Number(a.match[1]) - Number(b.match[1]))
      .map((x) => path.join(levelsOutDir, x.name));

    emitProgress({
      phase: 'copying',
      completedCameras: srcPngs.length,
      totalCameras: Math.max(progressState.totalCameras, srcPngs.length),
      percent: 98,
      message: `Copying ${srcPngs.length} rendered screen${srcPngs.length === 1 ? '' : 's'}…`,
    });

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

    emitProgress({
      phase: 'done',
      completedCameras: pngInfo.length,
      totalCameras: Math.max(progressState.totalCameras, pngInfo.length),
      percent: 100,
      message: `Finished ${pngInfo.length} screen${pngInfo.length === 1 ? '' : 's'} in ${(elapsedMs / 1000).toFixed(1)}s`,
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
