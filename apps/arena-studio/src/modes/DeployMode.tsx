import { useEffect, useState } from 'react';
import {
  Activity,
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  ClipboardCheck,
  Crosshair,
  ExternalLink,
  FileWarning,
  FolderCheck,
  Info,
  Loader2,
  Package,
  Play,
  Plus,
  RefreshCw,
  Rocket,
  RotateCcw,
  ScrollText,
  Send,
  ShieldCheck,
  Terminal,
} from 'lucide-react';
import type { UatStatus } from '@shared/types';
import { useArenaStore } from '@/store/useArenaStore';
import { useUIStore } from '@/store/useUIStore';

function slugifyId(name: string): string {
  return (
    name
      .toLowerCase()
      .trim()
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '') || 'custom_arena'
  );
}

export function DeployMode() {
  const room = useArenaStore((s) => s.room);
  const settings = useArenaStore((s) => s.settings);
  const studioState = useArenaStore((s) => s.studioState);
  const lint = useArenaStore((s) => s.lint);
  const playtest = useArenaStore((s) => s.playtest);
  const lastDeployResult = useArenaStore((s) => s.lastDeployResult);
  const bridgeStatus = useArenaStore((s) => s.bridgeStatus);
  const logs = useArenaStore((s) => s.logs);
  const uat = useArenaStore((s) => s.uat);
  const saving = useArenaStore((s) => s.saving);
  const loading = useArenaStore((s) => s.loading);

  const refreshLintAndPlaytest = useArenaStore((s) => s.refreshLintAndPlaytest);
  const deployMod = useArenaStore((s) => s.deployMod);
  const refreshBridge = useArenaStore((s) => s.refreshBridge);
  const sendBridgeCommand = useArenaStore((s) => s.sendBridgeCommand);
  const refreshState = useArenaStore((s) => s.refreshState);
  const loadLogs = useArenaStore((s) => s.loadLogs);
  const saveUat = useArenaStore((s) => s.saveUat);

  const setMode = useUIStore((s) => s.setMode);
  const jumpToCell = useUIStore((s) => s.jumpToCell);

  // Deploy Form State
  const [modId, setModId] = useState('custom_arena');
  const [modName, setModName] = useState('Custom Arena');
  const [author, setAuthor] = useState('Arena Studio');
  const [version, setVersion] = useState('1.0.0');
  const [description, setDescription] = useState('Custom Rain World Arena map crafted in Arena Studio.');
  const [arenaName, setArenaName] = useState('');
  const [generateThumbnail, setGenerateThumbnail] = useState(true);
  const [copyToGame, setCopyToGame] = useState(true);

  // Log Inspector Filters
  const [logQuery, setLogQuery] = useState('');
  const [onlyErrors, setOnlyErrors] = useState(true);

  // Add Custom UAT Item
  const [newUatTitle, setNewUatTitle] = useState('');

  // Sync defaults from active project / room
  useEffect(() => {
    const baseName = settings?.arenaName || room?.name || 'Custom Arena';
    setArenaName(baseName);
    setModName(baseName.replace(/[_-]+/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase()));
    setModId(slugifyId(baseName));
  }, [room?.name, settings?.arenaName]);

  const jumpToEditorTile = (x: number, y: number) => {
    setMode('editor');
    window.setTimeout(() => {
      jumpToCell(x, y);
    }, 30);
  };

  const handleDeploy = async (e: React.FormEvent) => {
    e.preventDefault();
    const s = settings?.settings;
    await deployMod({
      deploy: copyToGame,
      deployFolderName: modId.trim() || slugifyId(modName),
      arenaName: arenaName.trim() || room?.name || undefined,
      generateThumbnail,
      palette: s ? s.palette : undefined,
      fadePalette: s?.fadePalette ? s.fadePalette.palette : null,
      fadeStrength: s?.fadePalette?.strengths?.[0] ?? 0,
      effectColorA: s?.effectColorA,
      effectColorB: s?.effectColorB,
      modInfo: {
        id: modId.trim() || slugifyId(modName),
        name: modName.trim() || 'Custom Arena',
        version: version.trim() || '1.0.0',
        authors: author.trim() || 'Arena Studio',
        description: description.trim(),
      },
    });
  };

  const handleAddUatItem = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newUatTitle.trim()) return;
    await saveUat({
      action: 'add',
      category: 'arena',
      title: newUatTitle.trim(),
      description: 'Custom arena verification check',
    });
    setNewUatTitle('');
  };

  const score = playtest?.score ?? null;
  const grade = playtest?.grade ?? (score === null ? '—' : score >= 90 ? 'A' : score >= 75 ? 'B' : score >= 60 ? 'C' : score >= 40 ? 'D' : 'F');
  const reachability = playtest?.stats?.reachabilityPercent ?? null;

  const uatItems = uat?.items ?? [];
  const uatPassed = uatItems.filter((i) => i.checked || i.status === 'pass').length;

  return (
    <div className="flex-1 min-h-0 overflow-y-auto bg-[#18191c] p-4">
      <div className="max-w-7xl mx-auto grid grid-cols-1 xl:grid-cols-2 gap-4">
        {/* ================================================================
            CARD 1: QA & SLUGCAT PLAYTEST
           ================================================================ */}
        <section className="bg-[#1f2126] border border-zinc-800 rounded-lg overflow-hidden flex flex-col">
          <div className="px-4 py-3 bg-[#1b1d22] border-b border-zinc-800 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Activity className="w-4 h-4 text-emerald-400" />
              <h2 className="text-sm font-semibold text-zinc-100">QA Lint & Slugcat Playtest</h2>
            </div>
            <button
              type="button"
              disabled={!room}
              onClick={() => void refreshLintAndPlaytest()}
              className="h-7 px-3 rounded bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/50 text-emerald-200 font-semibold text-xs inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-40"
            >
              <Play className="w-3 h-3 fill-current" />
              Run Lint & Playtest
            </button>
          </div>

          <div className="p-4 space-y-4">
            {/* Big Playability Score + Node Summary Matrix */}
            <div className="grid grid-cols-12 gap-3 items-stretch">
              <div className="col-span-5 p-3 rounded-md bg-[#141518] border border-zinc-800 flex items-center gap-3">
                <div
                  className={`w-14 h-14 rounded-lg border-2 flex flex-col items-center justify-center shrink-0 ${
                    score === null
                      ? 'border-zinc-700 bg-zinc-900 text-zinc-400'
                      : score >= 80
                        ? 'border-emerald-500 bg-emerald-500/15 text-emerald-300'
                        : score >= 55
                          ? 'border-amber-500 bg-amber-500/15 text-amber-300'
                          : 'border-rose-500 bg-rose-500/15 text-rose-300'
                  }`}
                >
                  <span className="text-xl font-black font-mono leading-none">
                    {score ?? '—'}
                  </span>
                  <span className="text-[10px] font-mono opacity-80">GRADE {grade}</span>
                </div>
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-zinc-100">Playability Score</div>
                  <div className="text-[11px] font-mono text-cyan-300 mt-0.5">
                    {reachability !== null ? `${reachability.toFixed(1)}% Reachable` : 'Not tested'}
                  </div>
                  <div className="text-[10px] text-zinc-500 truncate mt-0.5">
                    {playtest?.summary || 'Click Run Lint & Playtest'}
                  </div>
                </div>
              </div>

              <div className="col-span-7 grid grid-cols-3 gap-2">
                <div className="p-2.5 rounded-md bg-[#141518] border border-zinc-800">
                  <div className="text-[10px] uppercase text-zinc-500">Exits (Spawns)</div>
                  <div className="text-lg font-mono font-bold text-emerald-400">
                    {room?.nodes.exits.length ?? 0}
                  </div>
                  <div className="text-[10px] text-zinc-500">Player pipes</div>
                </div>
                <div className="p-2.5 rounded-md bg-[#141518] border border-zinc-800">
                  <div className="text-[10px] uppercase text-zinc-500">Creature Dens</div>
                  <div className="text-lg font-mono font-bold text-rose-400">
                    {room?.nodes.dens.length ?? 0}
                  </div>
                  <div className="text-[10px] text-zinc-500">_arena.txt dens</div>
                </div>
                <div className="p-2.5 rounded-md bg-[#141518] border border-zinc-800">
                  <div className="text-[10px] uppercase text-zinc-500">Pipe Traces</div>
                  <div className="text-lg font-mono font-bold text-sky-400">
                    {room?.nodes.traces.filter((t) => t.valid).length ?? 0}
                    <span className="text-xs text-zinc-500">
                      /{room?.nodes.traces.length ?? 0}
                    </span>
                  </div>
                  <div className="text-[10px] text-zinc-500">Valid paths</div>
                </div>
              </div>
            </div>

            {/* Clickable Lint & Playtest Issues List */}
            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-zinc-300">
                  Issues ({(lint?.issues.length ?? 0) + (playtest?.issues.length ?? 0)})
                </span>
                <span className="text-[10px] text-zinc-500">
                  Click an issue with coordinates to jump straight into Editor
                </span>
              </div>

              <div className="max-h-60 overflow-y-auto space-y-1.5 pr-1">
                {(!lint || lint.issues.length === 0) &&
                (!playtest || playtest.issues.length === 0) ? (
                  <div className="p-4 rounded bg-emerald-950/20 border border-emerald-800/40 text-emerald-300 text-xs flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4 shrink-0" />
                    All geometry, shortcut collar, and Slugcat reachability checks passed!
                  </div>
                ) : (
                  <>
                    {(lint?.issues ?? []).map((issue, idx) => {
                      const hasCoord =
                        issue.location?.x !== undefined && issue.location?.y !== undefined;
                      return (
                        <button
                          key={`lint-${idx}`}
                          type="button"
                          disabled={!hasCoord}
                          onClick={() => {
                            if (hasCoord) {
                              jumpToEditorTile(issue.location!.x!, issue.location!.y!);
                            }
                          }}
                          className={`w-full p-2 rounded border text-left flex items-start justify-between gap-2 text-xs transition-colors ${
                            issue.severity === 'error'
                              ? 'bg-red-950/30 border-red-800/60 text-red-200'
                              : issue.severity === 'warning'
                                ? 'bg-amber-950/25 border-amber-800/50 text-amber-200'
                                : 'bg-[#18191c] border-zinc-800 text-zinc-300'
                          } ${hasCoord ? 'hover:brightness-125 cursor-pointer' : 'cursor-default'}`}
                        >
                          <div className="flex items-start gap-2 min-w-0">
                            {issue.severity === 'error' ? (
                              <AlertCircle className="w-3.5 h-3.5 text-red-400 mt-0.5 shrink-0" />
                            ) : issue.severity === 'warning' ? (
                              <AlertTriangle className="w-3.5 h-3.5 text-amber-400 mt-0.5 shrink-0" />
                            ) : (
                              <Info className="w-3.5 h-3.5 text-cyan-400 mt-0.5 shrink-0" />
                            )}
                            <div className="min-w-0">
                              <div className="font-mono text-[10px] opacity-80">
                                LINT · {issue.code}
                              </div>
                              <div className="leading-snug">{issue.message}</div>
                            </div>
                          </div>
                          {hasCoord && (
                            <span className="px-1.5 py-0.5 rounded bg-black/40 text-cyan-300 font-mono text-[10px] inline-flex items-center gap-1 shrink-0">
                              <Crosshair className="w-3 h-3" />({issue.location!.x},{' '}
                              {issue.location!.y})
                            </span>
                          )}
                        </button>
                      );
                    })}

                    {(playtest?.issues ?? []).map((issue, idx) => (
                      <button
                        key={`pt-${idx}`}
                        type="button"
                        onClick={() => jumpToEditorTile(issue.x, issue.y)}
                        className={`w-full p-2 rounded border text-left flex items-start justify-between gap-2 text-xs hover:brightness-125 transition-colors cursor-pointer ${
                          issue.severity === 'error'
                            ? 'bg-red-950/30 border-red-800/60 text-red-200'
                            : issue.severity === 'warning'
                              ? 'bg-amber-950/25 border-amber-800/50 text-amber-200'
                              : 'bg-[#18191c] border-zinc-800 text-zinc-300'
                        }`}
                      >
                        <div className="flex items-start gap-2 min-w-0">
                          {issue.severity === 'error' ? (
                            <AlertCircle className="w-3.5 h-3.5 text-red-400 mt-0.5 shrink-0" />
                          ) : (
                            <AlertTriangle className="w-3.5 h-3.5 text-amber-400 mt-0.5 shrink-0" />
                          )}
                          <div className="min-w-0">
                            <div className="font-mono text-[10px] opacity-80">
                              PLAYTEST · {issue.code}
                            </div>
                            <div className="leading-snug">{issue.message}</div>
                            {issue.fixHint && (
                              <div className="text-[10px] text-cyan-300/90 mt-0.5">
                                Hint: {issue.fixHint}
                              </div>
                            )}
                          </div>
                        </div>
                        <span className="px-1.5 py-0.5 rounded bg-black/40 text-cyan-300 font-mono text-[10px] inline-flex items-center gap-1 shrink-0">
                          <Crosshair className="w-3 h-3" />({issue.x}, {issue.y})
                        </span>
                      </button>
                    ))}
                  </>
                )}
              </div>
            </div>
          </div>
        </section>

        {/* ================================================================
            CARD 2: ARENA MOD PACKAGER & SAFE DEPLOYER
           ================================================================ */}
        <section className="bg-[#1f2126] border border-zinc-800 rounded-lg overflow-hidden flex flex-col">
          <div className="px-4 py-3 bg-[#1b1d22] border-b border-zinc-800 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Package className="w-4 h-4 text-cyan-400" />
              <h2 className="text-sm font-semibold text-zinc-100">
                Arena Mod Packager & Safe Deployer
              </h2>
            </div>
            <span className="px-2 py-0.5 rounded bg-emerald-500/15 border border-emerald-500/40 text-emerald-300 text-[10px] font-mono inline-flex items-center gap-1">
              <ShieldCheck className="w-3 h-3" />
              SAFE PATH
            </span>
          </div>

          <form onSubmit={(e) => void handleDeploy(e)} className="p-4 space-y-3">
            {/* Safe Target Path Readout */}
            <div className="p-2 rounded bg-[#141518] border border-zinc-800 text-[11px] font-mono text-zinc-400 break-all">
              Target:{' '}
              <span className="text-cyan-300">
                Rain World/RainWorld_Data/StreamingAssets/mods/{modId || '<modId>'}/
              </span>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <label className="block">
                <span className="block text-[11px] text-zinc-400 mb-0.5">Mod ID</span>
                <input
                  type="text"
                  required
                  value={modId}
                  onChange={(e) => setModId(e.target.value)}
                  className="w-full h-8 px-2.5 rounded bg-[#141518] border border-zinc-700 font-mono text-xs text-zinc-100"
                />
              </label>
              <label className="block">
                <span className="block text-[11px] text-zinc-400 mb-0.5">Mod Display Name</span>
                <input
                  type="text"
                  required
                  value={modName}
                  onChange={(e) => setModName(e.target.value)}
                  className="w-full h-8 px-2.5 rounded bg-[#141518] border border-zinc-700 text-xs text-zinc-100"
                />
              </label>
              <label className="block">
                <span className="block text-[11px] text-zinc-400 mb-0.5">Author</span>
                <input
                  type="text"
                  value={author}
                  onChange={(e) => setAuthor(e.target.value)}
                  className="w-full h-8 px-2.5 rounded bg-[#141518] border border-zinc-700 text-xs text-zinc-100"
                />
              </label>
              <div className="grid grid-cols-2 gap-2">
                <label className="block">
                  <span className="block text-[11px] text-zinc-400 mb-0.5">Version</span>
                  <input
                    type="text"
                    value={version}
                    onChange={(e) => setVersion(e.target.value)}
                    className="w-full h-8 px-2 rounded bg-[#141518] border border-zinc-700 font-mono text-xs text-zinc-100"
                  />
                </label>
                <label className="block">
                  <span className="block text-[11px] text-zinc-400 mb-0.5">Arena Name</span>
                  <input
                    type="text"
                    value={arenaName}
                    onChange={(e) => setArenaName(e.target.value)}
                    className="w-full h-8 px-2 rounded bg-[#141518] border border-zinc-700 font-mono text-xs text-zinc-100"
                  />
                </label>
              </div>
            </div>

            <label className="block">
              <span className="block text-[11px] text-zinc-400 mb-0.5">Description</span>
              <textarea
                rows={2}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                className="w-full px-2.5 py-1.5 rounded bg-[#141518] border border-zinc-700 text-xs text-zinc-100 resize-none"
              />
            </label>

            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <label className="flex items-center gap-2 cursor-pointer text-zinc-300">
                <input
                  type="checkbox"
                  checked={generateThumbnail}
                  onChange={(e) => setGenerateThumbnail(e.target.checked)}
                  className="accent-cyan-400"
                />
                <span>
                  Auto-generate <code className="text-cyan-300">426×240</code> +{' '}
                  <code className="text-cyan-300">100×50</code> thumbs (Pal{' '}
                  {settings?.settings.palette ?? 0})
                </span>
              </label>

              <label className="flex items-center gap-2 cursor-pointer text-zinc-300">
                <input
                  type="checkbox"
                  checked={copyToGame}
                  onChange={(e) => setCopyToGame(e.target.checked)}
                  className="accent-amber-400"
                />
                <span>Deploy to Rain World mods/</span>
              </label>
            </div>

            <button
              type="submit"
              disabled={!room || saving}
              className="w-full h-9 rounded bg-gradient-to-r from-cyan-500 to-amber-500 hover:brightness-110 text-zinc-950 font-bold text-xs flex items-center justify-center gap-2 cursor-pointer disabled:opacity-45"
            >
              {saving ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Rocket className="w-4 h-4" />
              )}
              {copyToGame ? 'Package & Deploy Arena Mod' : 'Package Arena Mod Locally'}
            </button>

            {/* Deploy Result Summary */}
            {lastDeployResult && (
              <div
                className={`p-3 rounded border text-xs space-y-1.5 ${
                  lastDeployResult.ok
                    ? 'bg-emerald-950/25 border-emerald-700/50 text-emerald-100'
                    : 'bg-red-950/25 border-red-700/50 text-red-100'
                }`}
              >
                <div className="flex items-center justify-between font-semibold">
                  <span className="flex items-center gap-1.5">
                    {lastDeployResult.ok ? (
                      <FolderCheck className="w-4 h-4 text-emerald-400" />
                    ) : (
                      <FileWarning className="w-4 h-4 text-red-400" />
                    )}
                    {lastDeployResult.ok ? 'Packaging & Deploy Succeeded' : 'Packaging Issues Found'}
                  </span>
                  <span className="font-mono text-[10px]">
                    {lastDeployResult.thumbnailGenerated.length} thumb(s)
                  </span>
                </div>
                {lastDeployResult.deployedPath && (
                  <div className="font-mono text-[10px] text-cyan-300 break-all">
                    Deployed → {lastDeployResult.deployedPath}
                  </div>
                )}
                {lastDeployResult.thumbnailGenerated.map((t) => (
                  <div key={t.path} className="font-mono text-[10px] text-zinc-300 truncate">
                    Thumb {t.width}×{t.height} ({Math.round(t.bytes / 1024)} KB): {t.path}
                  </div>
                ))}
                {lastDeployResult.errors.map((err, i) => (
                  <div key={i} className="text-[11px] text-red-300">
                    • {err}
                  </div>
                ))}
                {lastDeployResult.warnings.map((w, i) => (
                  <div key={i} className="text-[11px] text-amber-300">
                    • {w}
                  </div>
                ))}
              </div>
            )}
          </form>
        </section>

        {/* ================================================================
            CARD 3: LIVE RAINED GUI BRIDGE
           ================================================================ */}
        <section className="bg-[#1f2126] border border-zinc-800 rounded-lg overflow-hidden">
          <div className="px-4 py-3 bg-[#1b1d22] border-b border-zinc-800 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <ExternalLink className="w-4 h-4 text-amber-400" />
              <h2 className="text-sm font-semibold text-zinc-100">Live Rained GUI Bridge</h2>
            </div>
            <div className="flex items-center gap-2">
              <span
                className={`px-2 py-0.5 rounded text-[10px] font-mono border ${
                  bridgeStatus?.connected
                    ? 'bg-emerald-500/15 border-emerald-500/50 text-emerald-300'
                    : 'bg-zinc-800 border-zinc-700 text-zinc-400'
                }`}
              >
                {bridgeStatus?.connected ? '● CONNECTED' : '○ OFFLINE'}
              </span>
              <button
                type="button"
                onClick={() => void refreshBridge()}
                className="p-1 rounded hover:bg-[#272a30] text-zinc-400 hover:text-zinc-100 cursor-pointer"
                title="Refresh Bridge Status"
              >
                <RefreshCw className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          <div className="p-4 space-y-3">
            <p className="text-xs text-zinc-400 leading-relaxed">
              Co-edit live with desktop <code className="text-zinc-200">Rained.exe</code> using the
              autoload Lua bridge. Push your Arena straight into Rained or reload external edits back
              into Arena Studio.
            </p>

            <div className="grid grid-cols-3 gap-2">
              <button
                type="button"
                onClick={() => void sendBridgeCommand({ action: 'launch' })}
                className="h-8 px-2.5 rounded bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/50 text-amber-200 font-semibold text-xs inline-flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                Launch Rained GUI
              </button>
              <button
                type="button"
                disabled={!room}
                onClick={() => void sendBridgeCommand({ action: 'open' })}
                className="h-8 px-2.5 rounded bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-500/50 text-cyan-200 font-semibold text-xs inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-40"
              >
                <Send className="w-3.5 h-3.5" />
                Push Room to Rained
              </button>
              <button
                type="button"
                onClick={() => {
                  void sendBridgeCommand({ action: 'reload' });
                  void refreshState();
                }}
                className="h-8 px-2.5 rounded bg-[#272a30] hover:bg-[#32363f] border border-zinc-700 text-zinc-200 font-medium text-xs inline-flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                Reload from Disk
              </button>
            </div>

            {bridgeStatus && (
              <div className="text-[11px] font-mono text-zinc-500 bg-[#141518] border border-zinc-800 rounded p-2 flex flex-wrap items-center justify-between gap-2">
                <span>Bridge Dir: {bridgeStatus.bridgeDir}</span>
                <span>Pending Events: {bridgeStatus.pendingEventCount}</span>
              </div>
            )}
          </div>
        </section>

        {/* ================================================================
            CARD 4: RAIN WORLD LOG INSPECTOR & ARENA UAT CHECKLIST
           ================================================================ */}
        <section className="bg-[#1f2126] border border-zinc-800 rounded-lg overflow-hidden xl:row-span-2 flex flex-col">
          <div className="px-4 py-3 bg-[#1b1d22] border-b border-zinc-800 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <ClipboardCheck className="w-4 h-4 text-cyan-400" />
              <h2 className="text-sm font-semibold text-zinc-100">
                Arena UAT Checklist & Rain World Log Inspector
              </h2>
            </div>
            <span className="font-mono text-[11px] text-cyan-300">
              UAT {uatPassed}/{uatItems.length}
            </span>
          </div>

          <div className="p-4 space-y-5">
            {/* Interactive Arena UAT Checklist */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-zinc-200">
                  Persisted Arena UAT Checklist
                </span>
                <button
                  type="button"
                  onClick={() => void saveUat({ action: 'reset' })}
                  className="text-[11px] text-zinc-500 hover:text-zinc-200 inline-flex items-center gap-1 cursor-pointer"
                >
                  <RotateCcw className="w-3 h-3" />
                  Reset Defaults
                </button>
              </div>

              <div className="w-full h-1.5 rounded-full bg-[#141518] overflow-hidden">
                <div
                  className="h-full bg-gradient-to-r from-cyan-400 to-emerald-400 transition-all"
                  style={{
                    width: `${uatItems.length > 0 ? Math.round((uatPassed / uatItems.length) * 100) : 0}%`,
                  }}
                />
              </div>

              <div className="space-y-1.5 max-h-56 overflow-y-auto pr-1">
                {uatItems.map((item) => (
                  <div
                    key={item.id}
                    className="p-2 rounded bg-[#18191c] border border-zinc-800 flex items-start justify-between gap-2"
                  >
                    <label className="flex items-start gap-2 cursor-pointer flex-1 min-w-0">
                      <input
                        type="checkbox"
                        checked={item.checked}
                        onChange={() => void saveUat({ action: 'toggle', id: item.id })}
                        className="accent-emerald-400 mt-0.5"
                      />
                      <div className="min-w-0">
                        <div
                          className={`text-xs font-medium ${
                            item.checked ? 'text-zinc-500 line-through' : 'text-zinc-100'
                          }`}
                        >
                          {item.title}
                        </div>
                        {item.description && (
                          <div className="text-[10px] text-zinc-500 leading-snug">
                            {item.description}
                          </div>
                        )}
                      </div>
                    </label>
                    <select
                      value={item.status}
                      onChange={(e) =>
                        void saveUat({
                          action: 'update',
                          id: item.id,
                          status: e.target.value as UatStatus,
                          checked: e.target.value === 'pass',
                        })
                      }
                      className="h-6 px-1.5 rounded bg-[#272a30] border border-zinc-700 text-[10px] font-mono text-zinc-200 shrink-0"
                    >
                      <option value="pending">pending</option>
                      <option value="pass">pass</option>
                      <option value="fail">fail</option>
                      <option value="blocked">blocked</option>
                    </select>
                  </div>
                ))}
              </div>

              <form onSubmit={(e) => void handleAddUatItem(e)} className="flex gap-1.5">
                <input
                  type="text"
                  value={newUatTitle}
                  onChange={(e) => setNewUatTitle(e.target.value)}
                  placeholder="Add custom Arena UAT verification check…"
                  className="flex-1 h-7 px-2 rounded bg-[#141518] border border-zinc-700 text-xs text-zinc-100 placeholder:text-zinc-500"
                />
                <button
                  type="submit"
                  disabled={!newUatTitle.trim()}
                  className="h-7 px-2.5 rounded bg-[#272a30] hover:bg-[#32363f] border border-zinc-700 text-xs text-zinc-200 inline-flex items-center gap-1 cursor-pointer disabled:opacity-40"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Add
                </button>
              </form>
            </div>

            {/* Rain World Log Inspector */}
            <div className="space-y-2.5 pt-3 border-t border-zinc-800">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-zinc-200">
                  <ScrollText className="w-3.5 h-3.5 text-amber-400" />
                  Rain World Log Inspector
                </div>
                {logs && (
                  <span
                    className={`px-2 py-0.5 rounded text-[10px] font-mono uppercase ${
                      logs.health === 'clean'
                        ? 'bg-emerald-500/15 text-emerald-300'
                        : logs.health === 'warnings'
                          ? 'bg-amber-500/15 text-amber-300'
                          : 'bg-red-500/15 text-red-300'
                    }`}
                  >
                    {logs.health} ({logs.errorCount} err / {logs.warningCount} warn)
                  </span>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="text"
                  value={logQuery}
                  onChange={(e) => setLogQuery(e.target.value)}
                  placeholder="Filter BepInEx / exceptionLog.txt…"
                  className="flex-1 min-w-[160px] h-7 px-2 rounded bg-[#141518] border border-zinc-700 text-xs text-zinc-100 placeholder:text-zinc-500"
                />
                <label className="flex items-center gap-1.5 text-xs text-zinc-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={onlyErrors}
                    onChange={(e) => setOnlyErrors(e.target.checked)}
                    className="accent-rose-400"
                  />
                  Errors/Warnings
                </label>
                <button
                  type="button"
                  disabled={loading}
                  onClick={() =>
                    void loadLogs({
                      modId: modId.trim() || undefined,
                      query: logQuery.trim() || undefined,
                      onlyErrors,
                      tail: 120,
                    })
                  }
                  className="h-7 px-3 rounded bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-500/50 text-cyan-200 font-semibold text-xs inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-40"
                >
                  <Terminal className="w-3.5 h-3.5" />
                  Inspect Logs
                </button>
              </div>

              {logs ? (
                <div className="space-y-2">
                  <div className="flex flex-wrap gap-1.5 text-[10px] font-mono text-zinc-500">
                    {logs.filesChecked.map((f) => (
                      <span
                        key={f.id}
                        className={`px-1.5 py-0.5 rounded bg-[#141518] border ${
                          f.exists ? 'border-zinc-700 text-zinc-300' : 'border-zinc-800 text-zinc-600'
                        }`}
                      >
                        {f.id}: {f.exists ? `${f.lines} lines` : 'missing'}
                      </span>
                    ))}
                  </div>

                  <div className="max-h-48 overflow-y-auto rounded bg-[#111215] border border-zinc-800 p-2 font-mono text-[11px] space-y-1">
                    {logs.matchedLines.length === 0 ? (
                      <div className="text-emerald-400">
                        No matching error/warning lines found in Rain World logs.
                      </div>
                    ) : (
                      logs.matchedLines.map((line, i) => (
                        <div
                          key={`${line.file}:${line.lineNumber}:${i}`}
                          className={`break-all leading-snug ${
                            line.level === 'error'
                              ? 'text-red-300'
                              : line.level === 'warning'
                                ? 'text-amber-300'
                                : 'text-zinc-300'
                          }`}
                        >
                          <span className="text-zinc-600 mr-1.5">
                            [{line.file}:{line.lineNumber}]
                          </span>
                          {line.text}
                        </div>
                      ))
                    )}
                  </div>
                </div>
              ) : (
                <div className="p-3 rounded bg-[#141518] border border-zinc-800 text-[11px] text-zinc-500">
                  {studioState?.server.hasRainWorldDir
                    ? 'Click "Inspect Logs" after launching Rain World to inspect BepInEx/LogOutput.log & exceptionLog.txt.'
                    : 'Rain World directory not auto-detected on server; logs will appear once available.'}
                </div>
              )}
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
