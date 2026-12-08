import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { resolveConfig } from '../config.js';

function sha256File(filePath) {
  try {
    const buf = fs.readFileSync(filePath);
    return crypto.createHash('sha256').update(buf).digest('hex');
  } catch {
    return null;
  }
}

export function getBridgePaths(overrides = {}) {
  const cfg = resolveConfig(overrides);
  const bridgeDir = cfg.bridgeDir;
  return {
    bridgeDir,
    requestsDir: path.join(bridgeDir, 'requests'),
    responsesDir: path.join(bridgeDir, 'responses'),
    eventsDir: path.join(bridgeDir, 'events'),
    statusFile: path.join(bridgeDir, 'status.json'),
    scriptSourcePath: path.join(cfg.packageRoot, 'lua-bridge', 'rained_mcp_bridge.lua'),
  };
}

export function getBridgeStatus(overrides = {}) {
  const paths = getBridgePaths(overrides);
  let pendingEventCount = 0;
  try {
    if (fs.existsSync(paths.eventsDir)) {
      pendingEventCount = fs.readdirSync(paths.eventsDir).filter((f) => f.endsWith('.json')).length;
    }
  } catch {
    pendingEventCount = 0;
  }

  if (!fs.existsSync(paths.statusFile)) {
    return {
      connected: false,
      bridgeDir: paths.bridgeDir,
      eventsDir: paths.eventsDir,
      pendingEventCount,
      scriptSourcePath: paths.scriptSourcePath,
      reason: 'No status.json found. Launch Rained.exe with lua-bridge/rained_mcp_bridge.lua copied into scripts/autoload/.',
    };
  }
  try {
    const stat = fs.statSync(paths.statusFile);
    const data = JSON.parse(fs.readFileSync(paths.statusFile, 'utf8'));
    const ageMs = Date.now() - stat.mtimeMs;
    const connected = ageMs < 10000 && Boolean(data.alive);
    return {
      connected,
      staleMs: Math.round(ageMs),
      bridgeDir: paths.bridgeDir,
      eventsDir: paths.eventsDir,
      pendingEventCount,
      status: data,
    };
  } catch (err) {
    return {
      connected: false,
      bridgeDir: paths.bridgeDir,
      eventsDir: paths.eventsDir,
      pendingEventCount,
      reason: `Failed to parse status.json: ${err.message}`,
    };
  }
}

export async function sendBridgeCommand(command, args = {}, { bridgeDir = null, timeoutMs = 5000, pollMs = 40 } = {}) {
  const paths = getBridgePaths(bridgeDir ? { bridgeDir } : {});
  fs.mkdirSync(paths.requestsDir, { recursive: true });
  fs.mkdirSync(paths.responsesDir, { recursive: true });

  const id = `${Date.now()}-${crypto.randomBytes(4).toString('hex')}`;
  const reqTmp = path.join(paths.requestsDir, `${id}.tmp`);
  const reqFile = path.join(paths.requestsDir, `${id}.json`);
  const resFile = path.join(paths.responsesDir, `${id}.json`);

  const payload = JSON.stringify({ id, command, args, createdAt: Date.now() });
  fs.writeFileSync(reqTmp, payload, 'utf8');
  fs.renameSync(reqTmp, reqFile);

  const deadline = Date.now() + Math.max(200, Number(timeoutMs) || 5000);

  while (Date.now() < deadline) {
    if (fs.existsSync(resFile)) {
      const raw = fs.readFileSync(resFile, 'utf8');
      try {
        fs.unlinkSync(resFile);
      } catch {
        // ignore cleanup
      }
      const res = JSON.parse(raw);
      if (!res.ok) {
        throw new Error(`Rained Live Bridge error (${command}): ${res.error || 'Unknown error'}`);
      }
      return res.result;
    }
    await new Promise((r) => setTimeout(r, pollMs));
  }

  // Clean up unconsumed request if timed out
  try {
    if (fs.existsSync(reqFile)) fs.unlinkSync(reqFile);
  } catch {
    // ignore
  }
  throw new Error(
    `Timed out after ${timeoutMs}ms waiting for Rained Live Bridge response to '${command}' in '${paths.bridgeDir}'. Ensure Rained.exe is running with rained_mcp_bridge.lua installed.`
  );
}

/**
 * Reads user-triggered events & review pins emitted from Live Rained GUI (<BRIDGE_DIR>/events/*.json).
 */
export function getBridgeEvents(configOverrides = {}, { clear = false, type = null, limit = 100 } = {}) {
  const paths = getBridgePaths(configOverrides);
  if (!fs.existsSync(paths.eventsDir)) {
    return {
      eventsDir: paths.eventsDir,
      count: 0,
      cleared: false,
      events: [],
    };
  }

  const files = fs
    .readdirSync(paths.eventsDir)
    .filter((f) => f.endsWith('.json'))
    .sort();

  const matched = [];
  for (const fileName of files) {
    const fullPath = path.join(paths.eventsDir, fileName);
    try {
      const raw = fs.readFileSync(fullPath, 'utf8');
      const parsed = JSON.parse(raw);
      if (type && parsed.type !== type) continue;
      matched.push({ fileName, fullPath, event: parsed });
    } catch {
      // skip malformed or half-written files
    }
  }

  const maxCount = Number.isFinite(Number(limit)) && Number(limit) > 0 ? Math.floor(Number(limit)) : matched.length;
  const selected = matched.length > maxCount ? matched.slice(matched.length - maxCount) : matched;

  let clearedCount = 0;
  if (clear) {
    for (const item of selected) {
      try {
        fs.unlinkSync(item.fullPath);
        clearedCount++;
      } catch {
        // ignore unlink race
      }
    }
  }

  return {
    eventsDir: paths.eventsDir,
    count: selected.length,
    cleared: Boolean(clear),
    clearedCount,
    events: selected.map((m) => ({ ...m.event, _file: m.fileName })),
  };
}

/**
 * Read-only check verifying whether rained_mcp_bridge.lua is installed in Rained's autoload scripts directory.
 * Never modifies Rained binaries or directories automatically.
 */
export function checkBridgeInstall(configOverrides = {}) {
  const cfg = resolveConfig(configOverrides);
  const paths = getBridgePaths(configOverrides);

  const rainedExePath = cfg.rainedDir
    ? [
        configOverrides.rainedExe,
        path.join(cfg.rainedDir, 'Rained.exe'),
        path.join(cfg.rainedDir, 'Rained'),
      ].find((p) => p && fs.existsSync(p) && fs.statSync(p).isFile()) || null
    : (configOverrides.rainedExe && fs.existsSync(configOverrides.rainedExe) ? path.resolve(configOverrides.rainedExe) : null);

  // Rained v2.5.1 portable zip uses <rainedDir>/scripts/autoload (UserFilesPath=[asm]);
  // installer builds may use %APPDATA%/rained/scripts/autoload (Windows) or ~/.config/rained/scripts/autoload (Linux).
  const candidateTargets = [];
  if (cfg.rainedDir) {
    candidateTargets.push({
      kind: 'portable',
      scriptsDir: path.join(cfg.rainedDir, 'scripts'),
      targetPath: path.join(cfg.rainedDir, 'scripts', 'autoload', 'rained_mcp_bridge.lua'),
    });
  }
  if (process.env.APPDATA) {
    candidateTargets.push({
      kind: 'winappdata',
      scriptsDir: path.join(process.env.APPDATA, 'rained', 'scripts'),
      targetPath: path.join(process.env.APPDATA, 'rained', 'scripts', 'autoload', 'rained_mcp_bridge.lua'),
    });
  }
  if (process.platform !== 'win32') {
    const xdgConfig = process.env.XDG_CONFIG_HOME || path.join(os.homedir(), '.config');
    candidateTargets.push({
      kind: 'xdg',
      scriptsDir: path.join(xdgConfig, 'rained', 'scripts'),
      targetPath: path.join(xdgConfig, 'rained', 'scripts', 'autoload', 'rained_mcp_bridge.lua'),
    });
  }

  const sourceHash = sha256File(paths.scriptSourcePath);
  const primary = candidateTargets[0] || null;
  let foundEntry = null;

  for (const entry of candidateTargets) {
    if (fs.existsSync(entry.targetPath)) {
      foundEntry = entry;
      break;
    }
  }

  const activeEntry = foundEntry || primary;
  const initLuaPath = activeEntry ? path.join(activeEntry.scriptsDir, 'init.lua') : null;
  let initLuaPresent = false;
  let initLuaLoadsAutoload = false;
  if (initLuaPath && fs.existsSync(initLuaPath)) {
    initLuaPresent = true;
    try {
      const content = fs.readFileSync(initLuaPath, 'utf8');
      initLuaLoadsAutoload = /autorequire\s*\(\s*["']autoload["']/.test(content);
    } catch {
      initLuaLoadsAutoload = false;
    }
  }

  const installed = Boolean(foundEntry);
  const installedHash = foundEntry ? sha256File(foundEntry.targetPath) : null;
  const upToDate = Boolean(installed && sourceHash && installedHash && sourceHash === installedHash);
  const targetPath = primary ? primary.targetPath : null;
  const installCommand = targetPath
    ? (process.platform === 'win32'
        ? `Copy-Item "${paths.scriptSourcePath}" "${targetPath}"`
        : `cp "${paths.scriptSourcePath}" "${targetPath}"`)
    : null;

  let hint;
  if (!cfg.rainedDir) {
    hint = 'Rained installation directory was not found. Set RAINED_DIR or pass rainedDir.';
  } else if (!installed) {
    hint = `Live bridge script is not yet installed. Copy it once (non-invasively) with: ${installCommand}`;
  } else if (!upToDate) {
    hint = `Installed bridge script at '${foundEntry.targetPath}' differs from the latest v2.0 bridge. Update with: ${installCommand}`;
  } else if (!initLuaLoadsAutoload) {
    hint = `Bridge script is installed at '${foundEntry.targetPath}', but '${initLuaPath}' does not call autorequire("autoload", true).`;
  } else {
    hint = `Live bridge v2.0 is installed and up to date at '${foundEntry.targetPath}'.`;
  }

  return {
    installed,
    upToDate,
    rainedDir: cfg.rainedDir,
    rainedExePath,
    sourcePath: paths.scriptSourcePath,
    targetPath,
    foundAt: foundEntry ? foundEntry.targetPath : null,
    installKind: activeEntry ? activeEntry.kind : null,
    initLuaPresent,
    initLuaLoadsAutoload,
    checkedPaths: candidateTargets.map((c) => c.targetPath),
    installCommand,
    hint,
  };
}

/**
 * Launches Rained GUI (Rained.exe) detached with an optional level file path.
 * Single-instance Rained automatically forwards filePath to an already running GUI unless newInstance=true.
 */
export function launchRainedGui(filePath = null, configOverrides = {}) {
  const cfg = resolveConfig(configOverrides);
  const paths = getBridgePaths(configOverrides);
  const install = checkBridgeInstall(configOverrides);

  const resolvedFile = filePath ? path.resolve(filePath) : null;
  if (resolvedFile && !fs.existsSync(resolvedFile)) {
    return {
      launched: false,
      exePath: install.rainedExePath,
      filePath: resolvedFile,
      bridgeInstalled: install.installed,
      bridgeUpToDate: install.upToDate,
      error: `Level file not found: ${resolvedFile}`,
      hint: 'Pass an existing .txt or .rwlz level file path, or omit filePath to open Rained Home.',
    };
  }

  if (!install.rainedExePath) {
    return {
      launched: false,
      exePath: null,
      filePath: resolvedFile,
      bridgeInstalled: install.installed,
      bridgeUpToDate: install.upToDate,
      error: 'Rained GUI executable (Rained.exe) not found.',
      hint: 'Set RAINED_DIR or pass rainedDir pointing to your Rained v2.5.1 directory.',
    };
  }

  const args = [];
  if (configOverrides.noSplash) args.push('--no-splash-screen');
  if (configOverrides.newInstance) args.push('--new-instance');
  if (configOverrides.dataDir) args.push('--data', path.resolve(configOverrides.dataDir));
  if (resolvedFile) args.push(resolvedFile);

  const child = spawn(install.rainedExePath, args, {
    cwd: path.dirname(install.rainedExePath),
    detached: true,
    stdio: 'ignore',
    windowsHide: false,
    env: {
      ...process.env,
      RAINED_BRIDGE_DIR: paths.bridgeDir,
    },
  });
  child.unref();

  const hint = install.installed
    ? (install.upToDate
        ? `Rained GUI launched${resolvedFile ? ` with ${path.basename(resolvedFile)}` : ''}. Live bridge will report ready at ${paths.bridgeDir} within a few seconds.`
        : `Rained GUI launched, but the installed Lua bridge is outdated. To enable v2.0 commands/pins, run: ${install.installCommand}`)
    : `Rained GUI launched WITHOUT the live MCP bridge installed. For live sync & review pins, copy the script once: ${install.installCommand}`;

  return {
    launched: true,
    pid: child.pid ?? null,
    exePath: install.rainedExePath,
    filePath: resolvedFile,
    bridgeDir: paths.bridgeDir,
    bridgeInstalled: install.installed,
    bridgeUpToDate: install.upToDate,
    installCommand: install.installed && install.upToDate ? null : install.installCommand,
    hint,
  };
}
