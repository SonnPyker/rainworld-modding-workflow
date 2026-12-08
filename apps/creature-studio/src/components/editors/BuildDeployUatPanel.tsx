import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  ClipboardCheck,
  FileWarning,
  FolderOutput,
  Hammer,
  Lock,
  RefreshCw,
  Rocket,
  RotateCcw,
  Ruler,
  ScrollText,
  ShieldCheck,
  ShieldX,
  Terminal,
  Unlock,
  Wand2,
  XCircle,
} from 'lucide-react';
import {
  createDefaultUatChecklist,
  getEffectiveLocomotionRig,
  PROTECTED_DEPLOY_MOD_IDS,
  RAIN_WORLD_PPU,
} from '@shared/constants';
import type { UatChecklistItem, UatItemStatus } from '@shared/types';
import { useStudioStore } from '../../store/useStudioStore';
import { clearSpriteImageCache } from '../render/rwCreatureRenderer';
import { EmptyProjectState, SectionCard } from './EditorPrimitives';

const UAT_STATUS_STYLES: Record<
  UatItemStatus,
  { label: string; activeCls: string }
> = {
  pending: {
    label: 'Pending',
    activeCls: 'border-zinc-500/60 bg-zinc-700/50 text-zinc-200',
  },
  pass: {
    label: 'Pass',
    activeCls: 'border-emerald-500/60 bg-emerald-500/20 text-emerald-200',
  },
  fail: {
    label: 'Fail',
    activeCls: 'border-rose-500/60 bg-rose-500/20 text-rose-200',
  },
  skipped: {
    label: 'Skip',
    activeCls: 'border-amber-500/50 bg-amber-500/15 text-amber-200',
  },
};

export function BuildDeployUatPanel() {
  const env = useStudioStore((s) => s.env);
  const activeProject = useStudioStore((s) => s.activeProject);
  const exportResult = useStudioStore((s) => s.exportResult);
  const exporting = useStudioStore((s) => s.exporting);
  const buildResult = useStudioStore((s) => s.buildResult);
  const building = useStudioStore((s) => s.building);
  const deployResult = useStudioStore((s) => s.deployResult);
  const deploying = useStudioStore((s) => s.deploying);
  const updatingMod = useStudioStore((s) => s.updatingMod);
  const saving = useStudioStore((s) => s.saving);
  const ppuAudit = useStudioStore((s) => s.ppuAudit);
  const auditingPpu = useStudioStore((s) => s.auditingPpu);
  const normalizingPpu = useStudioStore((s) => s.normalizingPpu);
  const logs = useStudioStore((s) => s.logs);
  const loadingLogs = useStudioStore((s) => s.loadingLogs);
  const uatChecklist = useStudioStore((s) => s.uatChecklist);
  const uatUpdatedAt = useStudioStore((s) => s.uatUpdatedAt);
  const savingUat = useStudioStore((s) => s.savingUat);

  const exportSource = useStudioStore((s) => s.exportSource);
  const buildProject = useStudioStore((s) => s.buildProject);
  const deployProject = useStudioStore((s) => s.deployProject);
  const toggleCustomSourceLock = useStudioStore((s) => s.toggleCustomSourceLock);
  const oneClickUpdateMod = useStudioStore((s) => s.oneClickUpdateMod);
  const fetchPpuAudit = useStudioStore((s) => s.fetchPpuAudit);
  const normalizeProjectPpu = useStudioStore((s) => s.normalizeProjectPpu);
  const togglePpuLock = useStudioStore((s) => s.togglePpuLock);
  const fetchLogs = useStudioStore((s) => s.fetchLogs);
  const updateUatChecklist = useStudioStore((s) => s.updateUatChecklist);

  const [autoBuildOnDeploy, setAutoBuildOnDeploy] = useState(true);
  const [showBuildConsole, setShowBuildConsole] = useState(false);
  const [filterLogsByModId, setFilterLogsByModId] = useState(false);
  const [errorsOnlyLogs, setErrorsOnlyLogs] = useState(false);
  const [showLogTail, setShowLogTail] = useState(false);
  const [noteDrafts, setNoteDrafts] = useState<Record<string, string>>({});

  useEffect(() => {
    setNoteDrafts({});
  }, [activeProject?.id]);

  useEffect(() => {
    if (!activeProject) return;
    if (!auditingPpu && ppuAudit?.projectId !== activeProject.id) {
      void fetchPpuAudit();
    }
  }, [activeProject?.id, ppuAudit?.projectId, auditingPpu, fetchPpuAudit]);

  // UAT Progress (all hooks run unconditionally before early return)
  const effectiveUat: UatChecklistItem[] = useMemo(() => {
    if (!activeProject) return [];
    return uatChecklist.length > 0 ? uatChecklist : createDefaultUatChecklist(activeProject.tier);
  }, [activeProject, uatChecklist]);

  const uatStats = useMemo(() => {
    const total = effectiveUat.length;
    const passed = effectiveUat.filter((i) => i.status === 'pass').length;
    const failed = effectiveUat.filter((i) => i.status === 'fail').length;
    const skipped = effectiveUat.filter((i) => i.status === 'skipped').length;
    const pct = total > 0 ? Math.round(((passed + skipped) / total) * 100) : 0;
    return { total, passed, failed, skipped, pct };
  }, [effectiveUat]);

  const uatCategories = useMemo(() => {
    const map = new Map<string, UatChecklistItem[]>();
    for (const item of effectiveUat) {
      const list = map.get(item.category) ?? [];
      list.push(item);
      map.set(item.category, list);
    }
    return Array.from(map.entries());
  }, [effectiveUat]);

  const displayedLogEntries = useMemo(() => {
    if (!logs) return [];
    const combined = errorsOnlyLogs ? logs.errors : [...logs.errors, ...logs.warnings];
    if (!filterLogsByModId || !activeProject) return combined;
    const needle = activeProject.modId.toLowerCase();
    const nsNeedle = activeProject.namespace.toLowerCase();
    return combined.filter(
      (entry) =>
        entry.message.toLowerCase().includes(needle) ||
        entry.message.toLowerCase().includes(nsNeedle),
    );
  }, [logs, errorsOnlyLogs, filterLogsByModId, activeProject]);

  if (!activeProject) {
    return <EmptyProjectState />;
  }

  const isProtectedModId = (PROTECTED_DEPLOY_MOD_IDS as readonly string[]).includes(
    activeProject.modId.toLowerCase(),
  );
  const isCustomLocked = Boolean(activeProject.customSourceLock);
  const isUpdatingAny = updatingMod || building || deploying;
  const activePpuAudit = ppuAudit?.projectId === activeProject.id ? ppuAudit : null;
  const ppuLockEnabled = getEffectiveLocomotionRig(activeProject).ppuLock !== false;

  const activeExport = exportResult?.projectId === activeProject.id ? exportResult : null;
  const activeBuild = buildResult?.projectId === activeProject.id ? buildResult : null;
  const activeDeploy = deployResult?.projectId === activeProject.id ? deployResult : null;

  const targetDeployPath = env?.modsDir
    ? `${env.modsDir}\\${activeProject.modId}`
    : `Rain World\\RainWorld_Data\\StreamingAssets\\mods\\${activeProject.modId}`;

  const setUatItem = (itemId: string, patch: Partial<UatChecklistItem>) => {
    const next = effectiveUat.map((item) => {
      const mergedNote = noteDrafts[item.id] ?? item.notes;
      return item.id === itemId
        ? { ...item, notes: mergedNote, ...patch }
        : { ...item, notes: mergedNote };
    });
    void updateUatChecklist(next);
  };

  const commitNoteDraft = (itemId: string, originalNote: string) => {
    const draft = noteDrafts[itemId];
    if (draft === undefined || draft === originalNote) return;
    setUatItem(itemId, { notes: draft });
  };

  const resetUat = () => {
    setNoteDrafts({});
    void updateUatChecklist(createDefaultUatChecklist(activeProject.tier));
  };

  return (
    <div className="h-full overflow-y-auto px-5 py-4 space-y-4">
      {/* ==================================================================== */}
      {/* 1-CLICK UPDATE & CUSTOM C# SOURCE PROTECTION BAR                     */}
      {/* ==================================================================== */}
      <div className="grid grid-cols-1 gap-3 xl:grid-cols-12">
        {/* Left: Custom C# Source Lock Toggle Card */}
        <div
          className={`xl:col-span-7 flex flex-col justify-between gap-3 rounded-lg border p-4 transition-colors ${
            isCustomLocked
              ? 'border-amber-500/45 bg-amber-500/[0.08]'
              : 'border-[#2e3138] bg-[#1f2126]'
          }`}
        >
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="flex items-start gap-2.5 min-w-0 flex-1">
              <div
                className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-md border ${
                  isCustomLocked
                    ? 'border-amber-500/45 bg-amber-500/20 text-amber-300'
                    : 'border-[#343842] bg-[#272a30] text-zinc-400'
                }`}
              >
                {isCustomLocked ? <Lock className="h-4 w-4" /> : <Unlock className="h-4 w-4" />}
              </div>
              <div className="min-w-0 space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="text-[13px] font-semibold text-zinc-100">
                    Custom C# Source Lock
                  </h3>
                  {isCustomLocked ? (
                    <span className="inline-flex items-center gap-1 rounded-full border border-amber-500/50 bg-amber-500/15 px-2 py-0.5 text-[10px] font-semibold text-amber-200">
                      <Lock className="h-2.5 w-2.5" />
                      LOCKED · Bespoke C# Protected
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 rounded-full border border-cyan-500/35 bg-cyan-500/10 px-2 py-0.5 text-[10px] font-semibold text-cyan-200">
                      <Unlock className="h-2.5 w-2.5" />
                      UNLOCKED · Auto-Generated C#
                    </span>
                  )}
                </div>
                <p className="text-[11px] leading-relaxed text-zinc-300">
                  {isCustomLocked ? (
                    <>
                      1-Click Update &amp; Build DLL compile{' '}
                      <code className="rounded bg-black/35 px-1 py-0.5 font-mono text-[10px] text-amber-200">
                        workspace-mods/{activeProject.modId}/src/*.cs
                      </code>{' '}
                      directly without overwriting hand-crafted code.
                    </>
                  ) : (
                    <>
                      Build DLL regenerates C# from Creature Studio tabs before compiling. Enable
                      Lock if you hand-edited{' '}
                      <code className="rounded bg-black/35 px-1 py-0.5 font-mono text-[10px] text-zinc-200">
                        workspace-mods/{activeProject.modId}/src/
                      </code>
                      .
                    </>
                  )}
                </p>
              </div>
            </div>

            <button
              type="button"
              role="switch"
              aria-checked={isCustomLocked}
              onClick={() => void toggleCustomSourceLock()}
              disabled={saving || isUpdatingAny}
              className={`inline-flex shrink-0 items-center gap-2 rounded-md border px-3 py-1.5 text-[11px] font-semibold transition-colors disabled:opacity-50 ${
                isCustomLocked
                  ? 'border-amber-500/50 bg-amber-500/20 text-amber-100 hover:bg-amber-500/30'
                  : 'border-[#3a3e48] bg-[#272a30] text-zinc-200 hover:border-cyan-500/50 hover:text-cyan-200'
              }`}
              title={
                isCustomLocked
                  ? 'Unlock to let Creature Studio regenerate C# from tabs'
                  : 'Lock to protect hand-crafted C# files under workspace-mods/'
              }
            >
              <span
                className={`relative inline-flex h-4 w-7 items-center rounded-full transition-colors ${
                  isCustomLocked ? 'bg-amber-400' : 'bg-zinc-600'
                }`}
              >
                <span
                  className={`inline-block h-3 w-3 transform rounded-full bg-[#131519] transition-transform ${
                    isCustomLocked ? 'translate-x-3.5' : 'translate-x-0.5'
                  }`}
                />
              </span>
              {isCustomLocked ? 'Locked' : 'Unlocked'}
            </button>
          </div>
        </div>

        {/* Right: Primary 1-Click Build & Update Mod Card */}
        <div
          className={`xl:col-span-5 flex flex-col justify-between gap-2.5 rounded-lg border p-4 ${
            isProtectedModId
              ? 'border-rose-500/40 bg-rose-500/[0.06]'
              : 'border-emerald-500/35 bg-[#192320]/80'
          }`}
        >
          <div className="space-y-1">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[12px] font-semibold text-zinc-100">
                1-Click Build &amp; Update Rain World
              </span>
              <span
                className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${
                  isCustomLocked
                    ? 'border-amber-500/40 bg-amber-500/15 text-amber-200'
                    : 'border-cyan-500/35 bg-cyan-500/15 text-cyan-200'
                }`}
              >
                {isCustomLocked ? 'Bespoke C# -> Deploy' : 'Auto C# -> Deploy'}
              </span>
            </div>
            <p className="text-[10px] font-mono text-zinc-400 truncate" title={targetDeployPath}>
              {targetDeployPath}
            </p>
          </div>

          <div className="space-y-1.5">
            <button
              type="button"
              onClick={() => void oneClickUpdateMod()}
              disabled={isProtectedModId || isUpdatingAny}
              title={
                isProtectedModId
                  ? `Cannot deploy over protected Rain World mod ID "${activeProject.modId}"`
                  : isCustomLocked
                    ? 'Compile locked bespoke C# directly and copy DLL + atlases to Rain World'
                    : 'Regenerate C#, compile DLL, and safe-deploy to Rain World'
              }
              className="inline-flex w-full items-center justify-center gap-2 rounded-md border border-emerald-400/55 bg-emerald-500/25 px-4 py-2.5 text-[13px] font-semibold text-emerald-100 shadow-sm hover:bg-emerald-500/35 disabled:cursor-not-allowed disabled:opacity-45 transition-colors"
            >
              {isUpdatingAny ? (
                <RefreshCw className="h-4 w-4 animate-spin" />
              ) : (
                <Rocket className="h-4 w-4" />
              )}
              {isUpdatingAny ? 'Building & Updating Mod...' : '1-Click Build & Update Mod'}
            </button>
            <p className="flex items-center gap-1.5 text-[10px] text-zinc-400">
              <AlertTriangle className="h-3 w-3 shrink-0 text-amber-400/80" />
              <span>Close Rain World before updating so Windows doesn&apos;t lock the DLL.</span>
            </p>
          </div>
        </div>
      </div>

      {/* ==================================================================== */}
      {/* RAIN WORLD PPU CONSISTENCY CHECK ROW (20 px/tile)                    */}
      {/* ==================================================================== */}
      <div
        className={`flex flex-wrap items-center justify-between gap-3 rounded-lg border px-4 py-2.5 text-[11px] ${
          !activePpuAudit || activePpuAudit.overallStatus === 'ok'
            ? 'border-emerald-500/30 bg-emerald-500/[0.06]'
            : activePpuAudit.overallStatus === 'warn'
              ? 'border-amber-500/40 bg-amber-500/[0.08]'
              : 'border-rose-500/45 bg-rose-500/[0.09]'
        }`}
      >
        <div className="flex flex-wrap items-center gap-2.5 min-w-0 flex-1">
          <Ruler
            className={`h-4 w-4 shrink-0 ${
              !activePpuAudit || activePpuAudit.overallStatus === 'ok'
                ? 'text-emerald-400'
                : activePpuAudit.overallStatus === 'warn'
                  ? 'text-amber-400'
                  : 'text-rose-400'
            }`}
          />
          <span className="font-semibold text-zinc-100">
            Rain World PPU Consistency ({RAIN_WORLD_PPU} px/tile)
          </span>
          <span
            className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 font-mono text-[10px] font-semibold ${
              !activePpuAudit
                ? 'border-zinc-500/40 bg-zinc-700/40 text-zinc-200'
                : activePpuAudit.overallStatus === 'ok'
                  ? 'border-emerald-500/45 bg-emerald-500/15 text-emerald-200'
                  : activePpuAudit.overallStatus === 'warn'
                    ? 'border-amber-500/50 bg-amber-500/15 text-amber-200'
                    : 'border-rose-500/50 bg-rose-500/20 text-rose-200'
            }`}
          >
            {!activePpuAudit
              ? auditingPpu
                ? 'Auditing…'
                : 'Not Audited'
              : activePpuAudit.overallStatus === 'ok'
                ? '1:1 PPU OK'
                : activePpuAudit.overallStatus === 'warn'
                  ? 'PPU Drift'
                  : 'PPU Mismatch'}
          </span>
          <span className="text-zinc-300 truncate max-w-[540px]" title={activePpuAudit?.summary}>
            {activePpuAudit
              ? activePpuAudit.summary
              : 'Checks sprite texel density & strict FSprite.scale = 1.0 parity.'}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => void togglePpuLock()}
            disabled={saving || isUpdatingAny}
            className={`inline-flex items-center gap-1 rounded border px-2 py-1 text-[10px] font-semibold transition-colors disabled:opacity-50 ${
              ppuLockEnabled
                ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-200 hover:bg-emerald-500/25'
                : 'border-[#3a3e48] bg-[#272a30] text-zinc-400 hover:text-zinc-200'
            }`}
            title="Toggle strict 1:1 PPU Lock (FSprite.scale = 1.0)"
          >
            {ppuLockEnabled ? <Lock className="h-3 w-3" /> : <Unlock className="h-3 w-3" />}
            PPU Lock: {ppuLockEnabled ? 'ON' : 'OFF'}
          </button>

          <button
            type="button"
            onClick={() => void fetchPpuAudit()}
            disabled={auditingPpu}
            className="inline-flex items-center gap-1 rounded border border-[#2e3138] bg-[#272a30] px-2 py-1 text-[10px] font-medium text-zinc-200 hover:border-cyan-500/50 disabled:opacity-50"
          >
            <RefreshCw className={`h-3 w-3 ${auditingPpu ? 'animate-spin' : ''}`} />
            Re-Audit
          </button>

          {activePpuAudit && activePpuAudit.overallStatus !== 'ok' && (
            <button
              type="button"
              onClick={() => {
                void normalizeProjectPpu().then(() => clearSpriteImageCache());
              }}
              disabled={normalizingPpu || isUpdatingAny}
              className="inline-flex items-center gap-1.5 rounded-md border border-amber-400/55 bg-amber-500/20 px-2.5 py-1 text-[11px] font-semibold text-amber-100 hover:bg-amber-500/30 disabled:opacity-50"
            >
              <Wand2 className={`h-3.5 w-3.5 ${normalizingPpu ? 'animate-spin' : ''}`} />
              {normalizingPpu ? 'Normalizing PPU…' : 'Normalize PPU'}
            </button>
          )}
        </div>
      </div>

      {/* ==================================================================== */}
      {/* PIPELINE ACTION BAR: 1. Export -> 2. Build DLL -> 3. Safe Deploy     */}
      {/* ==================================================================== */}
      <SectionCard
        title="Build & Safe Deploy Pipeline"
        subtitle="Export workspace C# source, compile against Rain World v1.11.8 managed DLLs via dotnet build, and deploy cleanly to StreamingAssets\\mods."
        icon={<Rocket className="h-4 w-4 text-cyan-400" />}
        badge={
          isProtectedModId ? (
            <span className="inline-flex items-center gap-1 rounded-full border border-rose-500/40 bg-rose-500/15 px-2 py-0.5 text-[10px] font-semibold text-rose-300">
              <ShieldX className="h-3 w-3" /> Protected ID Blocked
            </span>
          ) : (
            <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/40 bg-emerald-500/15 px-2 py-0.5 text-[10px] font-semibold text-emerald-300">
              <ShieldCheck className="h-3 w-3" /> Safe Custom Mod ID
            </span>
          )
        }
      >
        <div className="grid grid-cols-1 gap-3 lg:grid-cols-3">
          {/* Step 1: Export Source */}
          <div className="flex flex-col justify-between rounded-md border border-[#2e3138] bg-[#18191c]/80 p-3.5 space-y-3">
            <div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-[12px] font-semibold text-zinc-100">
                  {isCustomLocked ? '1. Sync Sprites (C# Locked)' : '1. Export Source'}
                </span>
                {isCustomLocked ? (
                  <span className="inline-flex items-center gap-1 rounded border border-amber-500/40 bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-amber-200">
                    <Lock className="h-2.5 w-2.5" /> Protected
                  </span>
                ) : (
                  <span className="rounded bg-[#272a30] px-1.5 py-0.5 font-mono text-[10px] text-zinc-400">
                    workspace-mods/
                  </span>
                )}
              </div>
              <p className="mt-1 text-[11px] text-zinc-400 leading-snug">
                {isCustomLocked ? (
                  <>
                    Skips overwriting bespoke <code className="font-mono">src/*.cs</code> &amp;{' '}
                    <code className="font-mono">.csproj</code>; only syncs missing/new sprite PNGs.
                  </>
                ) : (
                  <>
                    Writes generated <code className="font-mono">.cs</code>,{' '}
                    <code className="font-mono">.csproj</code>,{' '}
                    <code className="font-mono">modinfo.json</code>, and uploaded PNG sprites.
                  </>
                )}
              </p>
              {activeExport && (
                <div
                  className={`mt-2 rounded border px-2 py-1.5 text-[11px] ${
                    activeExport.skippedOverwrite
                      ? 'border-amber-500/35 bg-amber-500/10 text-amber-200'
                      : 'border-emerald-500/30 bg-emerald-500/10 text-emerald-200'
                  }`}
                >
                  {activeExport.skippedOverwrite
                    ? `Bespoke C# preserved (skipped overwrite) · ${activeExport.filesWritten.length} file(s) in `
                    : `Wrote ${activeExport.filesWritten.length} file(s) to `}
                  <span className="font-mono break-all text-[10px]">{activeExport.sourceDir}</span>
                </div>
              )}
            </div>
            <button
              type="button"
              onClick={() => void exportSource()}
              disabled={exporting || isUpdatingAny}
              className={`inline-flex w-full items-center justify-center gap-1.5 rounded-md border px-3 py-2 text-[12px] font-semibold disabled:opacity-50 ${
                isCustomLocked
                  ? 'border-amber-500/40 bg-amber-500/15 text-amber-200 hover:bg-amber-500/25'
                  : 'border-cyan-500/40 bg-cyan-500/15 text-cyan-200 hover:bg-cyan-500/25'
              }`}
            >
              {isCustomLocked ? (
                <Lock className="h-3.5 w-3.5" />
              ) : (
                <FolderOutput className="h-4 w-4" />
              )}
              {exporting
                ? isCustomLocked
                  ? 'Syncing Sprites...'
                  : 'Exporting Source...'
                : isCustomLocked
                  ? 'Sync Sprites Only (Locked)'
                  : 'Export Source'}
            </button>
          </div>

          {/* Step 2: Build DLL */}
          <div className="flex flex-col justify-between rounded-md border border-[#2e3138] bg-[#18191c]/80 p-3.5 space-y-3">
            <div>
              <div className="flex flex-wrap items-center justify-between gap-1.5">
                <span className="text-[12px] font-semibold text-zinc-100">
                  2. Build DLL (<code className="font-mono">dotnet build</code>)
                </span>
                <div className="flex items-center gap-1">
                  {activeBuild?.sourceMode && (
                    <span
                      className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-semibold ${
                        activeBuild.sourceMode === 'custom-locked'
                          ? 'border-amber-500/45 bg-amber-500/15 text-amber-200'
                          : 'border-cyan-500/40 bg-cyan-500/15 text-cyan-200'
                      }`}
                    >
                      {activeBuild.sourceMode === 'custom-locked' ? 'Bespoke C#' : 'Generated C#'}
                    </span>
                  )}
                  {activeBuild ? (
                    <span
                      className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${
                        activeBuild.ok
                          ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
                          : 'border-rose-500/40 bg-rose-500/15 text-rose-300'
                      }`}
                    >
                      {activeBuild.ok ? `Passed (${activeBuild.durationMs}ms)` : 'Build Failed'}
                    </span>
                  ) : (
                    <span className="rounded bg-[#272a30] px-1.5 py-0.5 font-mono text-[10px] text-zinc-400">
                      {env?.dotnetVersion ? `SDK ${env.dotnetVersion}` : 'net48'}
                    </span>
                  )}
                </div>
              </div>
              <p className="mt-1 text-[11px] text-zinc-400 leading-snug">
                {isCustomLocked ? (
                  <>
                    Compiles locked bespoke <code className="font-mono">src/*.cs</code> directly in
                    Release mode without overwriting
                    {activeProject.tier !== 'cwt-variant' ? ' (+ Fisobs.dll)' : ''}.
                  </>
                ) : (
                  <>
                    Compiles C# mod in Release mode against local Rain World &amp; BepInEx DLLs
                    {activeProject.tier !== 'cwt-variant' ? ' + Fisobs.dll' : ''}.
                  </>
                )}
              </p>
              {activeBuild?.outputDllPath && (
                <div className="mt-2 rounded border border-emerald-500/30 bg-emerald-500/10 px-2 py-1.5 font-mono text-[10px] text-emerald-200 break-all">
                  DLL: {activeBuild.outputDllPath}
                </div>
              )}
            </div>
            <button
              type="button"
              onClick={() => void buildProject()}
              disabled={isUpdatingAny}
              className="inline-flex w-full items-center justify-center gap-1.5 rounded-md border border-amber-500/40 bg-amber-500/15 px-3 py-2 text-[12px] font-semibold text-amber-200 hover:bg-amber-500/25 disabled:opacity-50"
            >
              <Hammer className={`h-4 w-4 ${building ? 'animate-pulse' : ''}`} />
              {building
                ? 'Building DLL...'
                : isCustomLocked
                  ? 'Build Bespoke DLL'
                  : 'Build DLL (dotnet build)'}
            </button>
          </div>

          {/* Step 3: Safe Deploy */}
          <div className="flex flex-col justify-between rounded-md border border-[#2e3138] bg-[#18191c]/80 p-3.5 space-y-3">
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[12px] font-semibold text-zinc-100">
                  3. Safe Deploy to Rain World
                </span>
                {activeDeploy?.ok && (
                  <span className="rounded-full border border-emerald-500/40 bg-emerald-500/15 px-2 py-0.5 text-[10px] font-semibold text-emerald-300">
                    Deployed
                  </span>
                )}
              </div>
              <div className="rounded border border-[#2e3138] bg-[#131519] px-2 py-1.5 font-mono text-[10px] text-zinc-300 break-all">
                {targetDeployPath}
              </div>
              <label className="flex items-center gap-2 text-[11px] text-zinc-300 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={autoBuildOnDeploy}
                  onChange={(e) => setAutoBuildOnDeploy(e.target.checked)}
                  className="h-3.5 w-3.5 rounded border-zinc-600 bg-[#18191c] accent-emerald-500"
                />
                Auto-build DLL before deploy{isCustomLocked ? ' (honors Lock)' : ''}
              </label>
            </div>
            <button
              type="button"
              onClick={() => void deployProject(autoBuildOnDeploy)}
              disabled={isUpdatingAny || isProtectedModId}
              className="inline-flex w-full items-center justify-center gap-1.5 rounded-md border border-emerald-500/40 bg-emerald-500/20 px-3 py-2 text-[12px] font-semibold text-emerald-200 hover:bg-emerald-500/30 disabled:opacity-40"
            >
              <Rocket className="h-4 w-4" />
              {deploying ? 'Deploying...' : 'Safe Deploy to Rain World'}
            </button>
          </div>
        </div>

        {/* Build Diagnostics & Collapsible MSBuild Console */}
        {activeBuild && (
          <div className="mt-4 rounded-md border border-[#2e3138] bg-[#14161a] overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#262930] px-3 py-2">
              <div className="flex flex-wrap items-center gap-2 text-[12px]">
                {activeBuild.ok ? (
                  <CheckCircle2 className="h-4 w-4 text-emerald-400" />
                ) : (
                  <XCircle className="h-4 w-4 text-rose-400" />
                )}
                <span className="font-semibold text-zinc-100">
                  MSBuild {activeBuild.ok ? 'Succeeded' : `Failed (exit ${activeBuild.exitCode})`}
                </span>
                {activeBuild.sourceMode && (
                  <span
                    className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${
                      activeBuild.sourceMode === 'custom-locked'
                        ? 'border-amber-500/45 bg-amber-500/15 text-amber-200'
                        : 'border-cyan-500/40 bg-cyan-500/15 text-cyan-200'
                    }`}
                  >
                    {activeBuild.sourceMode === 'custom-locked' ? 'Bespoke C#' : 'Generated C#'}
                  </span>
                )}
                <span className="text-[11px] text-zinc-400 tabular-nums">
                  {activeBuild.durationMs}ms · {activeBuild.diagnostics.length} diagnostic(s)
                </span>
              </div>
              <button
                type="button"
                onClick={() => setShowBuildConsole((v) => !v)}
                className="inline-flex items-center gap-1 text-[11px] text-cyan-300 hover:underline"
              >
                <Terminal className="h-3.5 w-3.5" />
                {showBuildConsole ? 'Hide MSBuild Output' : 'Show MSBuild Output'}
              </button>
            </div>

            {activeBuild.diagnostics.length > 0 && (
              <div className="divide-y divide-[#22252b] max-h-44 overflow-y-auto">
                {activeBuild.diagnostics.map((d, idx) => (
                  <div
                    key={idx}
                    className={`flex items-start gap-2 px-3 py-1.5 text-[11px] ${
                      d.severity === 'error'
                        ? 'bg-rose-500/10 text-rose-200'
                        : 'bg-amber-500/5 text-amber-200'
                    }`}
                  >
                    <span className="font-mono font-semibold shrink-0">{d.code}</span>
                    <span className="flex-1">{d.message}</span>
                    {d.file && (
                      <span className="font-mono text-[10px] opacity-75 shrink-0">
                        {d.file}
                        {d.line ? `:${d.line}` : ''}
                      </span>
                    )}
                  </div>
                ))}
              </div>
            )}

            {showBuildConsole && (
              <pre className="studio-code max-h-60 overflow-auto border-t border-[#262930] bg-[#0e1013] p-3 text-[11px] text-zinc-300 whitespace-pre-wrap">
                {activeBuild.stdout || activeBuild.stderr || '(no console output)'}
              </pre>
            )}
          </div>
        )}

        {/* Deploy Manifest */}
        {activeDeploy && (
          <div className="mt-3 rounded-md border border-emerald-500/30 bg-emerald-500/10 p-3 text-[11px]">
            <div className="flex flex-wrap items-center justify-between gap-2 text-emerald-200 font-semibold">
              <span>
                Deployed {activeDeploy.copiedFiles.length} file(s) to {activeDeploy.deployDir}
              </span>
              <span className="font-mono text-[10px] opacity-80">
                {new Date(activeDeploy.deployedAt).toLocaleTimeString()}
              </span>
            </div>
            <div className="mt-1.5 flex flex-wrap gap-1.5">
              {activeDeploy.copiedFiles.map((f) => (
                <span
                  key={f}
                  className="rounded border border-emerald-500/30 bg-[#141918] px-2 py-0.5 font-mono text-[10px] text-emerald-300"
                >
                  {f}
                </span>
              ))}
            </div>
            {activeDeploy.warnings.length > 0 && (
              <div className="mt-2 space-y-1 text-amber-200">
                {activeDeploy.warnings.map((w, i) => (
                  <div key={i} className="flex items-center gap-1.5">
                    <AlertTriangle className="h-3.5 w-3.5 text-amber-400 shrink-0" />
                    <span>{w}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </SectionCard>

      {/* ==================================================================== */}
      {/* RAIN WORLD LOG INSPECTOR (BepInEx\LogOutput.log + exceptionLog.txt)  */}
      {/* ==================================================================== */}
      <SectionCard
        title="Rain World Log Inspector"
        subtitle="Inspects BepInEx\\LogOutput.log and Rain World\\exceptionLog.txt for plugin load issues or runtime exceptions."
        icon={<ScrollText className="h-4 w-4 text-amber-400" />}
        badge={
          logs ? (
            <span
              className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${
                logs.hasErrors
                  ? 'border-rose-500/40 bg-rose-500/15 text-rose-300'
                  : 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
              }`}
            >
              {logs.errors.length} Error{logs.errors.length === 1 ? '' : 's'} ·{' '}
              {logs.warnings.length} Warn
            </span>
          ) : null
        }
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <label className="flex items-center gap-1.5 text-[11px] text-zinc-300 cursor-pointer">
              <input
                type="checkbox"
                checked={filterLogsByModId}
                onChange={(e) => setFilterLogsByModId(e.target.checked)}
                className="accent-cyan-500"
              />
              Filter by <code className="font-mono text-cyan-300">{activeProject.modId}</code>
            </label>
            <label className="flex items-center gap-1.5 text-[11px] text-zinc-300 cursor-pointer">
              <input
                type="checkbox"
                checked={errorsOnlyLogs}
                onChange={(e) => setErrorsOnlyLogs(e.target.checked)}
                className="accent-rose-500"
              />
              Errors only
            </label>
            <button
              type="button"
              onClick={() => void fetchLogs(filterLogsByModId ? activeProject.modId : undefined)}
              disabled={loadingLogs}
              className="inline-flex items-center gap-1.5 rounded-md border border-[#2e3138] bg-[#272a30] px-2.5 py-1 text-[11px] font-medium text-zinc-100 hover:border-cyan-500/50 disabled:opacity-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loadingLogs ? 'animate-spin' : ''}`} />
              {loadingLogs ? 'Reading...' : 'Refresh Logs'}
            </button>
          </div>
        }
      >
        {!logs ? (
          <div className="flex flex-col items-center justify-center rounded-md border border-dashed border-[#2e3138] py-6 text-center">
            <FileWarning className="h-6 w-6 text-zinc-500 mb-2" />
            <p className="text-[12px] text-zinc-300">No log snapshot loaded yet.</p>
            <p className="text-[11px] text-zinc-500 mt-0.5">
              Click &ldquo;Refresh Logs&rdquo; after launching Rain World to inspect{' '}
              <code className="font-mono">LogOutput.log</code> &amp;{' '}
              <code className="font-mono">exceptionLog.txt</code>.
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3 text-[11px]">
              <div className="rounded border border-[#2e3138] bg-[#18191c] px-3 py-2">
                <div className="text-zinc-400">BepInEx\LogOutput.log</div>
                <div
                  className={`mt-0.5 font-medium ${
                    logs.bepinexLogExists ? 'text-emerald-300' : 'text-zinc-500'
                  }`}
                >
                  {logs.bepinexLogExists ? 'Found' : 'Not found yet'}
                </div>
              </div>
              <div className="rounded border border-[#2e3138] bg-[#18191c] px-3 py-2">
                <div className="text-zinc-400">exceptionLog.txt</div>
                <div
                  className={`mt-0.5 font-medium ${
                    logs.exceptionLogExists ? 'text-amber-300' : 'text-emerald-300'
                  }`}
                >
                  {logs.exceptionLogExists ? 'Present (check errors)' : 'Clean (not present)'}
                </div>
              </div>
              <div className="rounded border border-[#2e3138] bg-[#18191c] px-3 py-2">
                <div className="text-zinc-400">Summary</div>
                <div className="mt-0.5 text-zinc-200 truncate" title={logs.summary}>
                  {logs.summary}
                </div>
              </div>
            </div>

            {displayedLogEntries.length > 0 ? (
              <div className="max-h-52 overflow-y-auto rounded-md border border-[#2e3138] divide-y divide-[#252830]">
                {displayedLogEntries.map((entry, idx) => (
                  <div
                    key={idx}
                    className={`flex items-start gap-2 px-3 py-1.5 text-[11px] ${
                      entry.level === 'error'
                        ? 'bg-rose-500/10 text-rose-200'
                        : 'bg-amber-500/5 text-amber-200'
                    }`}
                  >
                    <span className="rounded bg-black/40 px-1.5 py-0.5 font-mono text-[10px] shrink-0">
                      {entry.source}
                      {entry.lineNumber ? `:${entry.lineNumber}` : ''}
                    </span>
                    <span className="font-mono break-all">{entry.message}</span>
                  </div>
                ))}
              </div>
            ) : (
              <div className="rounded-md border border-emerald-500/25 bg-emerald-500/10 px-3 py-2 text-[11px] text-emerald-200">
                No matching errors or warnings found in current Rain World logs.
              </div>
            )}

            {logs.recentLines.length > 0 && (
              <div className="rounded-md border border-[#2e3138] bg-[#131519]">
                <button
                  type="button"
                  onClick={() => setShowLogTail((v) => !v)}
                  className="flex w-full items-center justify-between px-3 py-1.5 text-[11px] text-zinc-300 hover:text-zinc-100"
                >
                  <span className="flex items-center gap-1.5">
                    {showLogTail ? (
                      <ChevronDown className="h-3.5 w-3.5" />
                    ) : (
                      <ChevronRight className="h-3.5 w-3.5" />
                    )}
                    Recent Tail Lines ({logs.recentLines.length})
                  </span>
                  <span className="font-mono text-[10px] text-zinc-500">
                    {new Date(logs.inspectedAt).toLocaleTimeString()}
                  </span>
                </button>
                {showLogTail && (
                  <pre className="studio-code max-h-52 overflow-auto border-t border-[#262930] p-3 text-[11px] text-zinc-400">
                    {logs.recentLines.join('\n')}
                  </pre>
                )}
              </div>
            )}
          </div>
        )}
      </SectionCard>

      {/* ==================================================================== */}
      {/* PERSISTED CREATURE UAT CHECKLIST                                     */}
      {/* ==================================================================== */}
      <SectionCard
        title="Creature Mod UAT Checklist"
        subtitle="Persisted in-game verification checklist covering Remix load, Sandbox spawn, AI/physics, save persistence, and clean disable."
        icon={<ClipboardCheck className="h-4 w-4 text-emerald-400" />}
        badge={
          <span className="rounded-full border border-emerald-500/40 bg-emerald-500/15 px-2 py-0.5 font-mono text-[10px] font-semibold text-emerald-300 tabular-nums">
            {uatStats.passed}/{uatStats.total} Pass ({uatStats.pct}%)
          </span>
        }
        actions={
          <div className="flex items-center gap-2">
            {savingUat && <span className="text-[11px] text-cyan-300">Saving...</span>}
            {uatUpdatedAt && !savingUat && (
              <span className="text-[10px] text-zinc-500">
                Saved {new Date(uatUpdatedAt).toLocaleTimeString()}
              </span>
            )}
            <button
              type="button"
              onClick={resetUat}
              className="inline-flex items-center gap-1 rounded border border-[#2e3138] bg-[#272a30] px-2 py-1 text-[11px] text-zinc-300 hover:text-zinc-100"
            >
              <RotateCcw className="h-3 w-3" /> Reset
            </button>
          </div>
        }
      >
        {/* Progress Bar */}
        <div className="mb-4 space-y-1.5">
          <div className="h-2 w-full overflow-hidden rounded-full bg-[#14161a] border border-[#2e3138]">
            <div
              className="h-full bg-gradient-to-r from-cyan-500 to-emerald-400 transition-all duration-300"
              style={{ width: `${uatStats.pct}%` }}
            />
          </div>
          <div className="flex flex-wrap items-center justify-between text-[11px] text-zinc-400">
            <span>
              <strong className="text-emerald-300">{uatStats.passed}</strong> Passed ·{' '}
              <strong className="text-rose-300">{uatStats.failed}</strong> Failed ·{' '}
              <strong className="text-amber-300">{uatStats.skipped}</strong> Skipped ·{' '}
              <strong className="text-zinc-200">
                {uatStats.total - uatStats.passed - uatStats.failed - uatStats.skipped}
              </strong>{' '}
              Pending
            </span>
          </div>
        </div>

        {/* Grouped Checklist Items */}
        <div className="space-y-4">
          {uatCategories.map(([category, items]) => (
            <div key={category} className="space-y-2">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                {category}
              </div>
              <div className="space-y-2">
                {items.map((item) => (
                  <div
                    key={item.id}
                    className="rounded-md border border-[#2e3138] bg-[#18191c]/80 p-3 space-y-2"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <span className="text-[12px] font-semibold text-zinc-100">
                            {item.title}
                          </span>
                        </div>
                        <p className="mt-0.5 text-[11px] text-zinc-400 leading-snug">
                          {item.description}
                        </p>
                      </div>

                      <div className="flex items-center gap-1 shrink-0">
                        {(['pass', 'fail', 'skipped', 'pending'] as UatItemStatus[]).map((st) => {
                          const active = item.status === st;
                          return (
                            <button
                              key={st}
                              type="button"
                              onClick={() => setUatItem(item.id, { status: st })}
                              className={`rounded border px-2 py-0.5 text-[10px] font-medium transition-colors ${
                                active
                                  ? UAT_STATUS_STYLES[st].activeCls
                                  : 'border-[#2e3138] bg-[#1f2126] text-zinc-500 hover:text-zinc-200'
                              }`}
                            >
                              {UAT_STATUS_STYLES[st].label}
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <input
                      type="text"
                      value={noteDrafts[item.id] ?? item.notes}
                      onChange={(e) =>
                        setNoteDrafts((prev) => ({ ...prev, [item.id]: e.target.value }))
                      }
                      onBlur={() => commitNoteDraft(item.id, item.notes)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.currentTarget.blur();
                        }
                      }}
                      placeholder="Add in-game UAT notes, screenshot ref, or log observation... (saves on blur/Enter)"
                      className="w-full rounded border border-[#262930] bg-[#14161a] px-2.5 py-1 text-[11px] text-zinc-200 placeholder:text-zinc-600 focus:border-cyan-500/60 focus:outline-none"
                    />
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      </SectionCard>
    </div>
  );
}
