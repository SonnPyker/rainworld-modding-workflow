import { useEffect } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Info,
  Loader2,
  Plus,
  Sparkles,
  X,
} from 'lucide-react';
import { useStudioStore } from './store/useStudioStore';
import { TopBar } from './components/layout/TopBar';
import { Sidebar } from './components/layout/Sidebar';
import { StatusBar } from './components/layout/StatusBar';
import { ProjectWizardModal } from './components/layout/ProjectWizardModal';
import { AnatomyWorkspace } from './components/canvas/AnatomyWorkspace';
import { InGameRenderWorkspace } from './components/render/InGameRenderWorkspace';
import {
  AiBehaviorBuilder,
  BuildDeployUatPanel,
  CodePreviewPanel,
  RelationshipMatrix,
  SandboxSpawnerPanel,
  SfxStudioPanel,
  StatsEditor,
} from './components/editors';

export function App() {
  const init = useStudioStore((s) => s.init);
  const loading = useStudioStore((s) => s.loading);
  const activeProject = useStudioStore((s) => s.activeProject);
  const activeTab = useStudioStore((s) => s.activeTab);
  const toast = useStudioStore((s) => s.toast);
  const clearToast = useStudioStore((s) => s.clearToast);
  const setWizardOpen = useStudioStore((s) => s.setWizardOpen);
  const saveProject = useStudioStore((s) => s.saveProject);
  const undo = useStudioStore((s) => s.undo);
  const redo = useStudioStore((s) => s.redo);

  useEffect(() => {
    void init();
  }, [init]);

  // Global keyboard shortcuts: Ctrl+S, Ctrl+Z, Ctrl+Y / Ctrl+Shift+Z
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const mod = e.ctrlKey || e.metaKey;
      if (!mod) return;

      const key = e.key.toLowerCase();
      if (key === 's') {
        e.preventDefault();
        void saveProject();
        return;
      }

      const target = e.target as HTMLElement | null;
      const isTextInput =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.isContentEditable);
      if (isTextInput) return;

      if (key === 'z' && !e.shiftKey) {
        e.preventDefault();
        undo();
      } else if (key === 'y' || (key === 'z' && e.shiftKey)) {
        e.preventDefault();
        redo();
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [redo, saveProject, undo]);

  // Auto-dismiss toast notifications
  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => {
      clearToast();
    }, 4500);
    return () => window.clearTimeout(timer);
  }, [toast, clearToast]);

  const renderWorkspace = () => {
    if (loading && !activeProject) {
      return (
        <div className="flex-1 flex flex-col items-center justify-center gap-3 text-zinc-400">
          <Loader2 className="w-7 h-7 animate-spin text-cyan-400" />
          <div className="text-xs font-mono">Loading Rain World Creature Studio...</div>
        </div>
      );
    }

    if (!activeProject) {
      return (
        <div className="flex-1 flex items-center justify-center p-8">
          <div className="max-w-md w-full p-6 rounded-xl bg-[#1d2027] border border-[#2f333f] text-center space-y-4 shadow-xl">
            <div className="w-12 h-12 mx-auto rounded-xl bg-cyan-500/15 border border-cyan-400/40 flex items-center justify-center">
              <Sparkles className="w-6 h-6 text-cyan-300" />
            </div>
            <div className="space-y-1">
              <h1 className="text-base font-semibold text-zinc-100">
                Welcome to Rain World Creature Studio
              </h1>
              <p className="text-xs text-zinc-400 leading-relaxed">
                Sculpt creature anatomy, tune Fisobs Critob/Fisob templates or zero-dependency CWT
                variants, preview Rain World v1.11.8 C# code, build with dotnet, and deploy safely.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setWizardOpen(true)}
              className="inline-flex items-center gap-1.5 h-9 px-4 rounded-md bg-cyan-500/25 hover:bg-cyan-500/35 border border-cyan-400/50 text-cyan-100 text-xs font-semibold cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>Create Creature / Item Mod</span>
            </button>
          </div>
        </div>
      );
    }

    switch (activeTab) {
      case 'anatomy':
        return <AnatomyWorkspace />;
      case 'render':
        return <InGameRenderWorkspace />;
      case 'stats':
        return <StatsEditor />;
      case 'relationships':
        return <RelationshipMatrix />;
      case 'ai':
        return <AiBehaviorBuilder />;
      case 'sfx':
        return <SfxStudioPanel />;
      case 'sandbox':
        return <SandboxSpawnerPanel />;
      case 'code':
        return <CodePreviewPanel />;
      case 'deploy':
        return <BuildDeployUatPanel />;
    }
  };

  return (
    <div className="w-full h-full flex flex-col bg-[#18191c] text-zinc-100 overflow-hidden">
      <TopBar />

      <div className="flex-1 min-h-0 flex overflow-hidden">
        <Sidebar />
        <main className="flex-1 min-w-0 min-h-0 flex flex-col overflow-hidden bg-[#16181c]">
          {renderWorkspace()}
        </main>
      </div>

      <StatusBar />
      <ProjectWizardModal />

      {/* Floating Toast Notification */}
      {toast && (
        <div
          role="status"
          className={`fixed bottom-10 right-4 z-50 max-w-sm px-3.5 py-2.5 rounded-lg border shadow-2xl flex items-center gap-2.5 text-xs backdrop-blur-md ${
            toast.kind === 'success'
              ? 'bg-emerald-950/90 border-emerald-500/45 text-emerald-100'
              : toast.kind === 'error'
                ? 'bg-rose-950/90 border-rose-500/50 text-rose-100'
                : toast.kind === 'warning'
                  ? 'bg-amber-950/90 border-amber-500/45 text-amber-100'
                  : 'bg-[#1f232c]/95 border-cyan-500/40 text-zinc-100'
          }`}
        >
          {toast.kind === 'success' && <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />}
          {toast.kind === 'error' && <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />}
          {toast.kind === 'warning' && <AlertCircle className="w-4 h-4 text-amber-400 shrink-0" />}
          {toast.kind === 'info' && <Info className="w-4 h-4 text-cyan-400 shrink-0" />}
          <span className="flex-1 leading-snug">{toast.message}</span>
          <button
            type="button"
            onClick={clearToast}
            className="p-0.5 rounded hover:bg-white/10 text-zinc-300 cursor-pointer shrink-0"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}
    </div>
  );
}
