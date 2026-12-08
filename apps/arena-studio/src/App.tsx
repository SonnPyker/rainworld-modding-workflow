import { useEffect, useRef } from 'react';
import { AlertTriangle, FolderPlus, Loader2, X } from 'lucide-react';
import { useArenaStore } from '@/store/useArenaStore';
import { useUIStore } from '@/store/useUIStore';
import { ArenaCanvas } from '@/canvas/ArenaCanvas';
import { TopMenuBar } from '@/components/TopMenuBar';
import { DrizzleProgressBar } from '@/components/DrizzleProgressBar';
import { ToolOptionsBar } from '@/components/ToolOptionsBar';
import { LeftToolDock } from '@/components/LeftToolDock';
import { RightStudioDock } from '@/components/RightStudioDock';
import { BottomStatusBar } from '@/components/BottomStatusBar';
import { KeyboardShortcuts } from '@/components/KeyboardShortcuts';
import { NewArenaModal, ResizeCanvasModal, ShortcutsModal } from '@/components/Modals';
import { PreviewMode } from '@/modes/PreviewMode';
import { DeployMode } from '@/modes/DeployMode';

export function App() {
  const mode = useUIStore((s) => s.mode);
  const setPreviewOptions = useUIStore((s) => s.setPreviewOptions);
  const setNewArenaModalOpen = useUIStore((s) => s.setNewArenaModalOpen);

  const room = useArenaStore((s) => s.room);
  const settings = useArenaStore((s) => s.settings);
  const loading = useArenaStore((s) => s.loading);
  const error = useArenaStore((s) => s.error);
  const roomLoadError = useArenaStore((s) => s.roomLoadError);
  const clearError = useArenaStore((s) => s.clearError);
  const toast = useArenaStore((s) => s.toast);
  const clearToast = useArenaStore((s) => s.clearToast);
  const renderStatus = useArenaStore((s) => s.renderStatus);
  const pollRenderStatus = useArenaStore((s) => s.pollRenderStatus);

  const lastSyncedRoomPathRef = useRef<string | null>(null);

  // Bootstrap Arena Studio state & catalog on initial mount
  useEffect(() => {
    void useArenaStore.getState().bootstrap();
  }, []);

  // Sync Preview LUT palette defaults when a new room/settings payload loads
  useEffect(() => {
    const currentPath = room?.filePath ?? null;
    if (!settings?.settings) return;
    if (lastSyncedRoomPathRef.current === currentPath && currentPath !== null) return;
    lastSyncedRoomPathRef.current = currentPath;

    const s = settings.settings;
    setPreviewOptions({
      palette: Number.isFinite(s.palette) ? s.palette : 0,
      fadePalette: s.fadePalette ? s.fadePalette.palette : null,
      fadeStrength: s.fadePalette?.strengths?.[0] ?? 0,
      effectColorA: Number.isFinite(s.effectColorA) ? s.effectColorA : 1,
      effectColorB: Number.isFinite(s.effectColorB) ? s.effectColorB : 4,
    });
  }, [room?.filePath, settings, setPreviewOptions]);

  // Poll live Drizzle render progress across ALL tabs (Editor, Preview, QA & Deploy)
  useEffect(() => {
    if (renderStatus.state !== 'rendering') return;
    const timer = window.setInterval(() => {
      void pollRenderStatus();
    }, 900);
    return () => window.clearInterval(timer);
  }, [renderStatus.state, pollRenderStatus]);

  // Auto-dismiss toast notifications
  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => {
      clearToast();
    }, 3800);
    return () => window.clearTimeout(timer);
  }, [toast, clearToast]);

  return (
    <div className="h-screen w-screen overflow-hidden flex flex-col bg-[#18191c] text-zinc-100 select-none">
      {/* Global Menu Bar & 3-Mode Switcher */}
      <TopMenuBar />

      {/* Live Drizzle Render Progress Indicator (Visible Across All Modes) */}
      <DrizzleProgressBar />

      {/* Dismissible Error Banner */}
      {(error || roomLoadError) && (
        <div className="flex items-center justify-between gap-3 px-3 py-1.5 bg-red-950/90 border-b border-red-800/80 text-red-100 text-xs shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <AlertTriangle className="w-3.5 h-3.5 text-red-400 shrink-0" />
            <span className="truncate font-mono">{error || roomLoadError}</span>
          </div>
          {error && (
            <button
              type="button"
              onClick={clearError}
              className="p-0.5 rounded hover:bg-red-900/70 text-red-300 hover:text-white"
              title="Dismiss error"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      )}

      {/* Mode 1: Photoshop Arena Editor */}
      {mode === 'editor' && (
        <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
          <ToolOptionsBar />
          <div className="flex-1 min-h-0 flex overflow-hidden relative">
            <LeftToolDock />
            <div className="flex-1 min-w-0 min-h-0 relative flex bg-[#18191c]">
              <ArenaCanvas className="flex-1 min-w-0 min-h-0" />

              {/* Initial loading or empty workspace overlay */}
              {!room && loading && (
                <div className="absolute inset-0 flex flex-col items-center justify-center bg-[#18191c]/90 z-20 gap-2.5">
                  <Loader2 className="w-7 h-7 text-cyan-400 animate-spin" />
                  <p className="text-xs font-mono text-zinc-400">Loading Rain World Arena Studio…</p>
                </div>
              )}

              {!room && !loading && (
                <div className="absolute inset-0 flex flex-col items-center justify-center bg-[#18191c]/95 z-20 p-6">
                  <div className="max-w-md w-full bg-[#1f2126] border border-zinc-800 rounded-lg p-6 text-center shadow-2xl">
                    <div className="w-11 h-11 rounded-lg bg-cyan-500/10 border border-cyan-500/30 flex items-center justify-center mx-auto mb-3">
                      <FolderPlus className="w-5 h-5 text-cyan-400" />
                    </div>
                    <h2 className="text-sm font-semibold text-zinc-100 mb-1">No Arena Map Loaded</h2>
                    <p className="text-xs text-zinc-400 mb-4 leading-relaxed">
                      Create a new Rain World Arena diorama (1×1 to 2×2 cameras) or open an existing project from the top bar.
                    </p>
                    <button
                      type="button"
                      onClick={() => setNewArenaModalOpen(true)}
                      className="inline-flex items-center gap-2 px-3.5 py-2 rounded bg-cyan-500 hover:bg-cyan-400 text-zinc-950 font-semibold text-xs transition-colors cursor-pointer"
                    >
                      <FolderPlus className="w-3.5 h-3.5" />
                      New Arena Project
                    </button>
                  </div>
                </div>
              )}
            </div>
            <RightStudioDock />
          </div>
        </div>
      )}

      {/* Mode 2: Live 60 FPS Palette LUT & Drizzle Preview Studio */}
      {mode === 'preview' && (
        <div className="flex-1 min-h-0 flex overflow-hidden">
          <PreviewMode />
        </div>
      )}

      {/* Mode 3: QA, Playtest, Package & Safe Deploy Center */}
      {mode === 'deploy' && (
        <div className="flex-1 min-h-0 flex overflow-hidden">
          <DeployMode />
        </div>
      )}

      {/* Persistent Studio Status Bar */}
      <BottomStatusBar />

      {/* Modals & Global Hotkeys */}
      <NewArenaModal />
      <ResizeCanvasModal />
      <ShortcutsModal />
      <KeyboardShortcuts />
    </div>
  );
}

export default App;
