import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { resolveConfig } from '../config.js';

export function getBridgePaths(overrides = {}) {
  const cfg = resolveConfig(overrides);
  const bridgeDir = cfg.bridgeDir;
  return {
    bridgeDir,
    requestsDir: path.join(bridgeDir, 'requests'),
    responsesDir: path.join(bridgeDir, 'responses'),
    statusFile: path.join(bridgeDir, 'status.json'),
    scriptSourcePath: path.join(cfg.packageRoot, 'lua-bridge', 'rained_mcp_bridge.lua'),
  };
}

export function getBridgeStatus(overrides = {}) {
  const paths = getBridgePaths(overrides);
  if (!fs.existsSync(paths.statusFile)) {
    return {
      connected: false,
      bridgeDir: paths.bridgeDir,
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
      status: data,
    };
  } catch (err) {
    return {
      connected: false,
      bridgeDir: paths.bridgeDir,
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
