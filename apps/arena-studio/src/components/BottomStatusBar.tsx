import {
  AlertCircle,
  CheckCircle2,
  Info,
  Loader2,
  Maximize2,
  X,
} from 'lucide-react';
import { useArenaStore } from '@/store/useArenaStore';
import { useUIStore } from '@/store/useUIStore';

export function BottomStatusBar() {
  const room = useArenaStore((s) => s.room);
  const dirty = useArenaStore((s) => s.dirty);
  const saving = useArenaStore((s) => s.saving);
  const toast = useArenaStore((s) => s.toast);
  const clearToast = useArenaStore((s) => s.clearToast);
  const playtest = useArenaStore((s) => s.playtest);

  const cursorTile = useUIStore((s) => s.cursorTile);
  const activeLayer = useUIStore((s) => s.activeLayer);
  const zoom = useUIStore((s) => s.viewport.zoom);
  const setZoom = useUIStore((s) => s.setZoom);
  const requestFit = useUIStore((s) => s.requestFit);

  const zoomPercent = Math.round((zoom / 16) * 100);
  const exitsCount = room?.nodes.exits.length ?? 0;
  const densCount = room?.nodes.dens.length ?? 0;
  const validTracesCount = room?.nodes.traces.filter((t) => t.valid).length ?? 0;
  const totalTracesCount = room?.nodes.traces.length ?? 0;

  return (
    <footer className="h-7 bg-[#1b1d22] border-t border-zinc-800 px-3 flex items-center justify-between gap-3 text-[11px] text-zinc-400 shrink-0 relative z-30">
      {/* Left: Cursor + Room Metrics + Layer */}
      <div className="flex items-center gap-3 min-w-0 font-mono tabular-nums">
        <span className="text-zinc-300 w-24 shrink-0">
          {cursorTile ? `(${cursorTile.x}, ${cursorTile.y})` : '(—, —)'}
        </span>

        {room && (
          <>
            <span className="text-zinc-600">|</span>
            <span className="shrink-0" title="Arena width × height in tiles and camera count">
              {room.width}×{room.height} · {room.cameras.length} cam
              {room.cameras.length === 1 ? '' : 's'}
            </span>

            <span className="text-zinc-600 hidden sm:inline">|</span>
            <span
              className={`shrink-0 hidden sm:inline font-semibold ${
                activeLayer === 1
                  ? 'text-cyan-400'
                  : activeLayer === 2
                    ? 'text-amber-400'
                    : 'text-purple-400'
              }`}
            >
              Layer L{activeLayer}
            </span>

            <span className="text-zinc-600 hidden md:inline">|</span>
            <span
              className="hidden md:inline truncate"
              title="Room Entrances (Player Spawns) / Creature Dens / Valid Shortcut Traces"
            >
              <span className="text-emerald-400">{exitsCount} Exits</span>
              {' · '}
              <span className="text-rose-400">{densCount} Dens</span>
              {' · '}
              <span className="text-sky-400">
                {validTracesCount}/{totalTracesCount} Traces
              </span>
            </span>

            {playtest?.score !== null && playtest?.score !== undefined && (
              <>
                <span className="text-zinc-600 hidden lg:inline">|</span>
                <span
                  className={`hidden lg:inline shrink-0 ${
                    playtest.score >= 80
                      ? 'text-emerald-400'
                      : playtest.score >= 55
                        ? 'text-amber-400'
                        : 'text-rose-400'
                  }`}
                  title={playtest.summary}
                >
                  Playtest {playtest.score}/100
                </span>
              </>
            )}
          </>
        )}
      </div>

      {/* Center/Right: Toast Notification + Zoom + Save Status */}
      <div className="flex items-center gap-2.5 shrink-0">
        {toast && (
          <div
            className={`flex items-center gap-1.5 px-2 py-0.5 rounded border text-[11px] max-w-[340px] ${
              toast.kind === 'error'
                ? 'bg-red-950/90 border-red-700/70 text-red-200'
                : toast.kind === 'warning'
                  ? 'bg-amber-950/90 border-amber-700/70 text-amber-200'
                  : toast.kind === 'success'
                    ? 'bg-emerald-950/90 border-emerald-700/70 text-emerald-200'
                    : 'bg-cyan-950/90 border-cyan-700/70 text-cyan-200'
            }`}
          >
            {toast.kind === 'error' || toast.kind === 'warning' ? (
              <AlertCircle className="w-3 h-3 shrink-0" />
            ) : toast.kind === 'success' ? (
              <CheckCircle2 className="w-3 h-3 shrink-0" />
            ) : (
              <Info className="w-3 h-3 shrink-0" />
            )}
            <span className="truncate">{toast.message}</span>
            <button
              type="button"
              onClick={clearToast}
              className="opacity-70 hover:opacity-100 cursor-pointer"
            >
              <X className="w-3 h-3" />
            </button>
          </div>
        )}

        {/* Zoom Controls */}
        <div className="flex items-center gap-1 font-mono tabular-nums">
          <button
            type="button"
            onClick={() => requestFit()}
            title="Fit Arena to viewport (Ctrl+0)"
            className="px-1.5 py-0.5 rounded hover:bg-[#272a30] text-zinc-300 inline-flex items-center gap-1 cursor-pointer"
          >
            <Maximize2 className="w-3 h-3" />
            Fit
          </button>
          <button
            type="button"
            onClick={() => setZoom(16)}
            title="Reset zoom to 100% (Ctrl+1)"
            className="px-1.5 py-0.5 rounded hover:bg-[#272a30] text-zinc-200 cursor-pointer"
          >
            {zoomPercent}%
          </button>
        </div>

        <span className="text-zinc-700">|</span>

        {/* Save / Dirty Status */}
        <div className="flex items-center gap-1.5 font-mono text-[10px] w-16 justify-end">
          {saving ? (
            <>
              <Loader2 className="w-3 h-3 text-cyan-400 animate-spin" />
              <span className="text-cyan-300">Saving</span>
            </>
          ) : dirty ? (
            <>
              <span className="w-1.5 h-1.5 rounded-full bg-amber-400" />
              <span className="text-amber-300">Unsaved</span>
            </>
          ) : (
            <>
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
              <span className="text-zinc-400">Synced</span>
            </>
          )}
        </div>
      </div>
    </footer>
  );
}
