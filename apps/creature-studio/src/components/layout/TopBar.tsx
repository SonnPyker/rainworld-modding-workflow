import {
  Code2,
  Hammer,
  Loader2,
  Lock,
  Plus,
  Redo2,
  Rocket,
  Save,
  Sparkles,
  Undo2,
  Unlock,
} from 'lucide-react';
import {
  MOD_TIER_META,
  PROTECTED_DEPLOY_MOD_IDS,
  TARGET_GAME_VERSION,
} from '@shared/constants';
import { useStudioStore } from '../../store/useStudioStore';

export function TopBar() {
  const activeProject = useStudioStore((s) => s.activeProject);
  const dirty = useStudioStore((s) => s.dirty);
  const saving = useStudioStore((s) => s.saving);
  const canUndo = useStudioStore((s) => s.canUndo);
  const canRedo = useStudioStore((s) => s.canRedo);
  const generating = useStudioStore((s) => s.generating);
  const building = useStudioStore((s) => s.building);
  const deploying = useStudioStore((s) => s.deploying);
  const updatingMod = useStudioStore((s) => s.updatingMod);

  const undo = useStudioStore((s) => s.undo);
  const redo = useStudioStore((s) => s.redo);
  const saveProject = useStudioStore((s) => s.saveProject);
  const generateCode = useStudioStore((s) => s.generateCode);
  const buildProject = useStudioStore((s) => s.buildProject);
  const toggleCustomSourceLock = useStudioStore((s) => s.toggleCustomSourceLock);
  const oneClickUpdateMod = useStudioStore((s) => s.oneClickUpdateMod);
  const setActiveTab = useStudioStore((s) => s.setActiveTab);
  const setWizardOpen = useStudioStore((s) => s.setWizardOpen);

  const tierMeta = activeProject ? MOD_TIER_META[activeProject.tier] : null;
  const isLocked = Boolean(activeProject?.customSourceLock);
  const isProtectedModId = activeProject
    ? (PROTECTED_DEPLOY_MOD_IDS as readonly string[]).includes(
        activeProject.modId.trim().toLowerCase(),
      )
    : false;
  const isUpdating = updatingMod || deploying;

  const tierBadgeClasses =
    activeProject?.tier === 'cwt-variant'
      ? 'bg-amber-500/15 text-amber-300 border-amber-500/35'
      : activeProject?.tier === 'fisobs-creature'
        ? 'bg-cyan-500/15 text-cyan-300 border-cyan-500/35'
        : 'bg-violet-500/15 text-violet-300 border-violet-500/35';

  const handleQuickGenerate = async () => {
    setActiveTab('code');
    await generateCode();
  };

  const handleQuickBuild = async () => {
    setActiveTab('deploy');
    await buildProject();
  };

  return (
    <header className="h-12 shrink-0 bg-[#1b1d22] border-b border-[#2e3138] px-3 flex items-center justify-between gap-3 select-none">
      {/* Left: Brand & Active Project */}
      <div className="flex items-center gap-3 min-w-0">
        <div className="flex items-center gap-2 shrink-0">
          <div className="w-7 h-7 rounded-md bg-gradient-to-br from-cyan-500/25 via-slate-800 to-amber-500/25 border border-cyan-400/40 flex items-center justify-center shadow-inner">
            <Sparkles className="w-4 h-4 text-cyan-300" />
          </div>
          <div className="leading-tight">
            <div className="text-[13px] font-semibold tracking-tight text-zinc-100 flex items-center gap-1.5">
              <span>Rain World Creature Studio</span>
              <span className="text-[10px] font-mono font-medium px-1.5 py-0.5 rounded bg-zinc-800/90 text-zinc-400 border border-zinc-700/80">
                v{TARGET_GAME_VERSION}
              </span>
            </div>
          </div>
        </div>

        <div className="h-5 w-px bg-[#2e3138] shrink-0" />

        {activeProject && tierMeta ? (
          <div className="flex items-center gap-2 min-w-0">
            <span
              className="w-2.5 h-2.5 rounded-full shrink-0 ring-1 ring-white/20"
              style={{ backgroundColor: activeProject.anatomy.palette.accentColor }}
            />
            <span className="text-[13px] font-medium text-zinc-100 truncate max-w-[200px]">
              {activeProject.name}
            </span>
            <span
              className={`text-[10px] font-medium px-2 py-0.5 rounded-full border shrink-0 ${tierBadgeClasses}`}
            >
              {activeProject.tier === 'cwt-variant'
                ? 'Tier 1: CWT Variant'
                : activeProject.tier === 'fisobs-creature'
                  ? 'Tier 2: Fisobs Critob'
                  : 'Tier 3: Fisobs Item'}
            </span>
            <span className="hidden lg:inline-block text-[11px] font-mono text-zinc-400 bg-zinc-900/70 px-1.5 py-0.5 rounded border border-zinc-800 truncate max-w-[160px]">
              {activeProject.modId}
            </span>
            <button
              type="button"
              onClick={() => void toggleCustomSourceLock()}
              disabled={saving}
              title={
                isLocked
                  ? 'Custom C# protected — Build & Update compile bespoke source directly'
                  : 'Click to lock bespoke C# source against overwrite'
              }
              className={`h-6 px-2 rounded-full border text-[10px] font-semibold flex items-center gap-1 shrink-0 transition-colors cursor-pointer disabled:opacity-45 ${
                isLocked
                  ? 'bg-amber-500/18 border-amber-400/50 text-amber-200 hover:bg-amber-500/28'
                  : 'bg-zinc-800/70 border-zinc-700/80 text-zinc-400 hover:text-zinc-200 hover:border-zinc-600'
              }`}
            >
              {isLocked ? (
                <>
                  <Lock className="w-3 h-3 text-amber-300" />
                  <span>Custom C# Locked</span>
                </>
              ) : (
                <>
                  <Unlock className="w-3 h-3 text-zinc-400" />
                  <span>Auto C#</span>
                </>
              )}
            </button>
          </div>
        ) : (
          <span className="text-xs text-zinc-500 italic">No active project</span>
        )}
      </div>

      {/* Right: Studio Actions */}
      <div className="flex items-center gap-1.5 shrink-0">
        {/* Undo / Redo */}
        <div className="flex items-center bg-[#14161a] rounded-md border border-[#2e3138] p-0.5">
          <button
            type="button"
            onClick={undo}
            disabled={!canUndo}
            title="Undo (Ctrl+Z)"
            className="p-1.5 rounded text-zinc-300 hover:bg-zinc-800 hover:text-zinc-100 disabled:opacity-35 disabled:hover:bg-transparent transition-colors cursor-pointer disabled:cursor-not-allowed"
          >
            <Undo2 className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={redo}
            disabled={!canRedo}
            title="Redo (Ctrl+Y)"
            className="p-1.5 rounded text-zinc-300 hover:bg-zinc-800 hover:text-zinc-100 disabled:opacity-35 disabled:hover:bg-transparent transition-colors cursor-pointer disabled:cursor-not-allowed"
          >
            <Redo2 className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* Save */}
        <button
          type="button"
          onClick={() => void saveProject()}
          disabled={!activeProject || saving}
          title="Save Project (Ctrl+S)"
          className={`h-8 px-2.5 rounded-md border text-xs font-medium flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
            dirty
              ? 'bg-amber-500/15 border-amber-500/45 text-amber-200 hover:bg-amber-500/25'
              : 'bg-[#24272e] border-[#343842] text-zinc-200 hover:bg-[#2c303a]'
          }`}
        >
          {saving ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin text-amber-300" />
          ) : (
            <Save className="w-3.5 h-3.5" />
          )}
          <span>Save</span>
          {dirty && (
            <span
              className="w-1.5 h-1.5 rounded-full bg-amber-400 shadow-[0_0_6px_rgba(251,191,36,0.9)]"
              aria-label="Unsaved changes"
            />
          )}
        </button>

        {/* Quick Generate */}
        <button
          type="button"
          onClick={() => void handleQuickGenerate()}
          disabled={!activeProject || generating}
          title="Generate C# & open Code Preview"
          className="h-8 px-2.5 rounded-md bg-[#24272e] hover:bg-[#2c303a] border border-[#343842] text-zinc-200 text-xs font-medium flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
        >
          {generating ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin text-cyan-300" />
          ) : (
            <Code2 className="w-3.5 h-3.5 text-cyan-400" />
          )}
          <span className="hidden sm:inline">Generate</span>
        </button>

        {/* Quick Build */}
        <button
          type="button"
          onClick={() => void handleQuickBuild()}
          disabled={!activeProject || building || isUpdating}
          title={
            isLocked
              ? 'Compile bespoke workspace-mods/ C# with dotnet build (no overwrite)'
              : 'Compile C# mod with dotnet build'
          }
          className="h-8 px-2.5 rounded-md bg-[#24272e] hover:bg-[#2c303a] border border-[#343842] text-zinc-200 text-xs font-medium flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
        >
          {building ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin text-emerald-300" />
          ) : (
            <Hammer className="w-3.5 h-3.5 text-emerald-400" />
          )}
          <span className="hidden sm:inline">Build</span>
        </button>

        {/* 1-Click Update Mod (Build + Safe Deploy) */}
        <button
          type="button"
          onClick={() => void oneClickUpdateMod()}
          disabled={!activeProject || building || isUpdating || isProtectedModId}
          title={
            isProtectedModId
              ? 'Cannot overwrite protected vanilla/DLC/fisobs mod ID'
              : isLocked
                ? '1-Click Build bespoke C# & Safe Deploy to Rain World'
                : '1-Click Build & Safe Deploy mod to Rain World'
          }
          className="h-8 px-2.5 rounded-md bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-400/50 text-emerald-100 text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
        >
          {isUpdating ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin text-emerald-300" />
          ) : (
            <Rocket className="w-3.5 h-3.5 text-emerald-300" />
          )}
          <span className="hidden md:inline">{isUpdating ? 'Updating...' : 'Update Mod'}</span>
        </button>

        <div className="h-5 w-px bg-[#2e3138] mx-0.5" />

        {/* New Project */}
        <button
          type="button"
          onClick={() => setWizardOpen(true)}
          className="h-8 px-3 rounded-md bg-cyan-500/20 hover:bg-cyan-500/30 border border-cyan-400/45 text-cyan-200 text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer"
        >
          <Plus className="w-3.5 h-3.5" />
          <span>New Project</span>
        </button>
      </div>
    </header>
  );
}
