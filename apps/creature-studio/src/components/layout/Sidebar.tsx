import { useState } from 'react';
import {
  Brain,
  ChevronDown,
  Code2,
  Copy,
  FolderKanban,
  Lock,
  MonitorPlay,
  Network,
  Palette,
  Plus,
  Rocket,
  Sliders,
  Sparkles,
  Trash2,
  Volume2,
} from 'lucide-react';
import { SFX_EVENT_SLOTS } from '@shared/constants';
import type { CreatureModTier } from '@shared/types';
import { type StudioTab, useStudioStore } from '../../store/useStudioStore';

interface NavTabDef {
  id: StudioTab;
  label: string;
  icon: typeof Palette;
}

const WORKFLOW_TABS: readonly NavTabDef[] = [
  { id: 'anatomy', label: 'Anatomy & Sprites', icon: Palette },
  { id: 'render', label: 'In-Game Render', icon: MonitorPlay },
  { id: 'stats', label: 'Stats & Formula', icon: Sliders },
  { id: 'relationships', label: 'Relationships', icon: Network },
  { id: 'ai', label: 'AI & Behavior', icon: Brain },
  { id: 'sfx', label: 'Sound & SFX', icon: Volume2 },
  { id: 'sandbox', label: 'Sandbox & Spawner', icon: Sparkles },
  { id: 'code', label: 'C# Code Preview', icon: Code2 },
  { id: 'deploy', label: 'Build, Deploy & UAT', icon: Rocket },
];

function tierPillText(tier: CreatureModTier): string {
  switch (tier) {
    case 'cwt-variant':
      return 'CWT';
    case 'fisobs-creature':
      return 'Critob';
    case 'fisobs-item':
      return 'Fisob';
  }
}

function tierPillClasses(tier: CreatureModTier): string {
  switch (tier) {
    case 'cwt-variant':
      return 'bg-amber-500/15 text-amber-300 border-amber-500/35';
    case 'fisobs-creature':
      return 'bg-cyan-500/15 text-cyan-300 border-cyan-500/35';
    case 'fisobs-item':
      return 'bg-violet-500/15 text-violet-300 border-violet-500/35';
  }
}

export function Sidebar() {
  const projects = useStudioStore((s) => s.projects);
  const activeProject = useStudioStore((s) => s.activeProject);
  const activeTab = useStudioStore((s) => s.activeTab);
  const generatedCode = useStudioStore((s) => s.generatedCode);
  const buildResult = useStudioStore((s) => s.buildResult);
  const uatChecklist = useStudioStore((s) => s.uatChecklist);

  const selectProject = useStudioStore((s) => s.selectProject);
  const duplicateProject = useStudioStore((s) => s.duplicateProject);
  const deleteProject = useStudioStore((s) => s.deleteProject);
  const setActiveTab = useStudioStore((s) => s.setActiveTab);
  const setWizardOpen = useStudioStore((s) => s.setWizardOpen);

  const [switcherOpen, setSwitcherOpen] = useState(true);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const getTabBadge = (tabId: StudioTab): { text: string; tone?: string } | null => {
    if (!activeProject) return null;

    switch (tabId) {
      case 'anatomy':
        return {
          text: `${activeProject.anatomy.bodyChunks.length}`,
          tone: 'text-zinc-400 bg-zinc-800/80',
        };
      case 'render':
        return {
          text: 'RW',
          tone: 'text-emerald-300 bg-emerald-500/15',
        };
      case 'stats': {
        if (activeProject.tier === 'cwt-variant') {
          return { text: 'CWT', tone: 'text-amber-300 bg-amber-500/15' };
        }
        if (activeProject.tier === 'fisobs-creature') {
          return { text: 'Formula', tone: 'text-cyan-300 bg-cyan-500/15' };
        }
        return { text: activeProject.fisobsItem.itemCategory, tone: 'text-violet-300 bg-violet-500/15' };
      }
      case 'relationships': {
        if (activeProject.tier === 'fisobs-item') {
          return { text: 'Scav', tone: 'text-zinc-500 bg-zinc-800/70' };
        }
        const total =
          activeProject.fisobsCreature.relationships.outgoing.length +
          activeProject.fisobsCreature.relationships.incoming.length;
        return { text: `${total}`, tone: 'text-zinc-400 bg-zinc-800/80' };
      }
      case 'ai': {
        if (activeProject.tier === 'fisobs-item') {
          return { text: 'Item', tone: 'text-violet-300 bg-violet-500/15' };
        }
        if (activeProject.tier === 'cwt-variant') {
          return { text: 'Hooks', tone: 'text-amber-300 bg-amber-500/15' };
        }
        const enabledTrackers = Object.values(activeProject.fisobsCreature.aiConfig.trackers).filter(
          (t) => t.enabled,
        ).length;
        return { text: `${enabledTrackers}/7`, tone: 'text-cyan-300 bg-cyan-500/15' };
      }
      case 'sfx': {
        const sfx = activeProject.sfx;
        const totalSlots = SFX_EVENT_SLOTS.length;
        if (!sfx) {
          return { text: `${totalSlots}/${totalSlots}`, tone: 'text-zinc-400 bg-zinc-800/80' };
        }
        if (!sfx.enabled) {
          return { text: 'OFF', tone: 'text-zinc-500 bg-zinc-800/70' };
        }
        const activeSlots = SFX_EVENT_SLOTS.filter((slot) => sfx.slots[slot]?.mode !== 'none');
        const hasCustom = activeSlots.some((slot) => sfx.slots[slot]?.mode === 'custom');
        return {
          text: `${activeSlots.length}/${totalSlots}`,
          tone: hasCustom
            ? 'text-emerald-300 bg-emerald-500/15'
            : 'text-cyan-300 bg-cyan-500/15',
        };
      }
      case 'sandbox': {
        const enabled =
          activeProject.tier === 'fisobs-item'
            ? activeProject.fisobsItem.sandboxUnlock.enabled
            : activeProject.fisobsCreature.sandboxUnlock.enabled;
        if (activeProject.tier === 'cwt-variant') {
          return { text: 'Spawn', tone: 'text-amber-300 bg-amber-500/15' };
        }
        return enabled
          ? { text: 'ON', tone: 'text-emerald-300 bg-emerald-500/15' }
          : { text: 'OFF', tone: 'text-zinc-500 bg-zinc-800/70' };
      }
      case 'code':
        return generatedCode
          ? { text: `${generatedCode.files.length} files`, tone: 'text-cyan-300 bg-cyan-500/15' }
          : null;
      case 'deploy': {
        if (buildResult) {
          return buildResult.ok
            ? { text: 'OK', tone: 'text-emerald-300 bg-emerald-500/15' }
            : { text: 'ERR', tone: 'text-rose-300 bg-rose-500/15' };
        }
        if (uatChecklist.length > 0) {
          const passed = uatChecklist.filter((i) => i.status === 'pass').length;
          return { text: `${passed}/${uatChecklist.length}`, tone: 'text-zinc-400 bg-zinc-800/80' };
        }
        return null;
      }
    }
  };

  return (
    <aside className="w-60 shrink-0 bg-[#1b1d22] border-r border-[#2e3138] flex flex-col min-h-0 select-none">
      {/* Workflow Tabs */}
      <div className="p-2.5 border-b border-[#2e3138]">
        <div className="px-2 pb-1.5 text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
          Studio Workspace
        </div>
        <nav className="space-y-0.5" aria-label="Studio workflow tabs">
          {WORKFLOW_TABS.map((tab) => {
            const Icon = tab.icon;
            const isActive = activeTab === tab.id;
            const badge = getTabBadge(tab.id);
            const isMutedForItem =
              tab.id === 'relationships' && activeProject?.tier === 'fisobs-item';

            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                disabled={!activeProject}
                className={`w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-md text-left text-xs font-medium transition-all cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed relative ${
                  isActive
                    ? 'bg-cyan-500/14 text-cyan-100 border border-cyan-500/35 shadow-[inset_2px_0_0_0_#22d3ee]'
                    : isMutedForItem
                      ? 'text-zinc-500 hover:text-zinc-300 hover:bg-zinc-800/50 border border-transparent'
                      : 'text-zinc-300 hover:text-zinc-100 hover:bg-[#252830] border border-transparent'
                }`}
              >
                <span className="flex items-center gap-2 min-w-0">
                  <Icon
                    className={`w-3.5 h-3.5 shrink-0 ${
                      isActive ? 'text-cyan-300' : isMutedForItem ? 'text-zinc-600' : 'text-zinc-400'
                    }`}
                  />
                  <span className="truncate">{tab.label}</span>
                </span>
                {badge && (
                  <span
                    className={`text-[10px] font-mono px-1.5 py-0.5 rounded shrink-0 ${badge.tone ?? 'text-zinc-400 bg-zinc-800'}`}
                  >
                    {badge.text}
                  </span>
                )}
              </button>
            );
          })}
        </nav>
      </div>

      {/* Project Switcher */}
      <div className="flex-1 min-h-0 flex flex-col">
        <button
          type="button"
          onClick={() => setSwitcherOpen((v) => !v)}
          className="px-3 py-2 flex items-center justify-between text-[10px] font-semibold uppercase tracking-wider text-zinc-400 hover:text-zinc-200 border-b border-[#262930] cursor-pointer"
        >
          <span className="flex items-center gap-1.5">
            <FolderKanban className="w-3.5 h-3.5 text-zinc-500" />
            <span>Projects ({projects.length})</span>
          </span>
          <ChevronDown
            className={`w-3.5 h-3.5 transition-transform ${switcherOpen ? '' : '-rotate-90'}`}
          />
        </button>

        {switcherOpen && (
          <div className="flex-1 overflow-y-auto p-2 space-y-1">
            {projects.length === 0 ? (
              <div className="p-3 rounded-md bg-[#16181c] border border-dashed border-[#2e3138] text-center space-y-2">
                <p className="text-[11px] text-zinc-500">No creature projects yet.</p>
                <button
                  type="button"
                  onClick={() => setWizardOpen(true)}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-cyan-500/15 hover:bg-cyan-500/25 text-cyan-300 border border-cyan-500/30 text-[11px] font-medium cursor-pointer"
                >
                  <Plus className="w-3 h-3" />
                  Create First Mod
                </button>
              </div>
            ) : (
              projects.map((proj) => {
                const selected = activeProject?.id === proj.id;
                const confirmingDelete = confirmDeleteId === proj.id;

                return (
                  <div
                    key={proj.id}
                    className={`group rounded-md border transition-colors ${
                      selected
                        ? 'bg-[#252932] border-cyan-500/40'
                        : 'bg-[#17191e] border-[#262930] hover:border-[#353945]'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => {
                        setConfirmDeleteId(null);
                        if (!selected) void selectProject(proj.id);
                      }}
                      className="w-full px-2.5 py-2 text-left cursor-pointer"
                    >
                      <div className="flex items-center justify-between gap-1.5">
                        <div className="flex items-center gap-1.5 min-w-0">
                          <span
                            className="w-2 h-2 rounded-full shrink-0"
                            style={{ backgroundColor: proj.accentColor || '#22d3ee' }}
                          />
                          <span className="text-xs font-medium text-zinc-100 truncate">
                            {proj.name}
                          </span>
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          {proj.customSourceLock && (
                            <span
                              title="Custom C# Source Locked"
                              aria-label="Custom C# Source Locked"
                              className="inline-flex items-center justify-center w-4 h-4 rounded bg-amber-500/18 border border-amber-400/45 text-amber-300"
                            >
                              <Lock className="w-2.5 h-2.5" />
                            </span>
                          )}
                          <span
                            className={`text-[9px] font-mono font-semibold px-1.5 py-0.5 rounded border shrink-0 ${tierPillClasses(proj.tier)}`}
                          >
                            {tierPillText(proj.tier)}
                          </span>
                        </div>
                      </div>
                      <div className="mt-1 flex items-center justify-between text-[10px] text-zinc-500 font-mono">
                        <span className="truncate">{proj.modId}</span>
                        <span className="shrink-0 ml-1">{proj.bodyChunkCount}ch</span>
                      </div>
                    </button>

                    {/* Quick row actions */}
                    <div className="px-2 pb-1.5 flex items-center justify-end gap-1 border-t border-white/[0.04] pt-1">
                      {confirmingDelete ? (
                        <>
                          <span className="text-[10px] text-rose-300 mr-auto">Delete?</span>
                          <button
                            type="button"
                            onClick={() => {
                              setConfirmDeleteId(null);
                              void deleteProject(proj.id);
                            }}
                            className="px-1.5 py-0.5 rounded bg-rose-500/25 hover:bg-rose-500/35 text-rose-200 text-[10px] font-medium cursor-pointer"
                          >
                            Confirm
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(null)}
                            className="px-1.5 py-0.5 rounded bg-zinc-800 hover:bg-zinc-700 text-zinc-300 text-[10px] cursor-pointer"
                          >
                            Cancel
                          </button>
                        </>
                      ) : (
                        <>
                          <button
                            type="button"
                            onClick={() => void duplicateProject(proj.id)}
                            title="Duplicate project"
                            className="p-1 rounded text-zinc-500 hover:text-zinc-200 hover:bg-zinc-800 transition-colors cursor-pointer"
                          >
                            <Copy className="w-3 h-3" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(proj.id)}
                            title="Delete project"
                            className="p-1 rounded text-zinc-500 hover:text-rose-300 hover:bg-rose-500/15 transition-colors cursor-pointer"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </div>
        )}
      </div>
    </aside>
  );
}
