import { useEffect, useState } from 'react';
import { CheckCircle2, Eye, Loader2, X, XCircle } from 'lucide-react';
import { useArenaStore } from '@/store/useArenaStore';
import { useUIStore } from '@/store/useUIStore';

function formatDuration(ms: number | null | undefined): string {
  if (ms === null || ms === undefined || !Number.isFinite(ms) || ms < 0) return '--:--';
  const totalSec = Math.floor(ms / 1000);
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

const PHASE_LABELS: Record<string, string> = {
  initializing: 'INIT',
  preparing: 'PREPARE',
  cameras: 'CAMERAS',
  saving: 'SAVING',
  copying: 'PACKING',
  done: 'DONE',
  error: 'FAILED',
};

export function DrizzleProgressBar() {
  const renderStatus = useArenaStore((s) => s.renderStatus);
  const mode = useUIStore((s) => s.mode);
  const setMode = useUIStore((s) => s.setMode);

  const [dismissedKey, setDismissedKey] = useState<string | null>(null);
  const [tickNow, setTickNow] = useState(() => Date.now());

  // Tick elapsed timer smoothly at 500ms while rendering
  useEffect(() => {
    if (renderStatus.state !== 'rendering') return;
    setDismissedKey(null);
    const id = window.setInterval(() => setTickNow(Date.now()), 500);
    return () => window.clearInterval(id);
  }, [renderStatus.state, renderStatus.startedAt]);

  const statusKey = `${renderStatus.state}:${renderStatus.finishedAt ?? renderStatus.startedAt ?? ''}`;
  if (renderStatus.state === 'idle') return null;
  if (renderStatus.state !== 'rendering' && dismissedKey === statusKey) return null;

  const isRendering = renderStatus.state === 'rendering';
  const isDone = renderStatus.state === 'done';
  const isError = renderStatus.state === 'error';

  const rawPercent = isDone
    ? 100
    : isError
      ? Math.max(0, Math.min(100, renderStatus.percent ?? 0))
      : Math.max(2, Math.min(99, renderStatus.percent ?? 2));

  const totalCams = renderStatus.totalCameras ?? 0;
  const completedCams = renderStatus.completedCameras ?? 0;
  const phaseLabel = PHASE_LABELS[renderStatus.phase ?? renderStatus.state] ?? 'DRIZZLE';

  const liveElapsedMs =
    isRendering && renderStatus.startedAt
      ? Math.max(renderStatus.elapsedMs ?? 0, tickNow - Date.parse(renderStatus.startedAt))
      : renderStatus.elapsedMs;

  return (
    <div
      className={`px-3 py-1.5 border-b text-xs shrink-0 flex flex-col gap-1 ${
        isError
          ? 'bg-red-950/90 border-red-800/80 text-red-100'
          : isDone
            ? 'bg-emerald-950/75 border-emerald-800/70 text-emerald-100'
            : 'bg-[#1a222b] border-cyan-900/70 text-cyan-50'
      }`}
    >
      <div className="flex items-center justify-between gap-3 min-w-0">
        <div className="flex items-center gap-2 min-w-0">
          {isRendering && <Loader2 className="w-3.5 h-3.5 text-cyan-400 animate-spin shrink-0" />}
          {isDone && <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />}
          {isError && <XCircle className="w-3.5 h-3.5 text-red-400 shrink-0" />}

          <span
            className={`px-1.5 py-0.5 rounded font-mono text-[10px] font-semibold tracking-wider shrink-0 ${
              isError
                ? 'bg-red-500/20 text-red-300 border border-red-500/40'
                : isDone
                  ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                  : 'bg-cyan-500/20 text-cyan-300 border border-cyan-500/40'
            }`}
          >
            DRIZZLE · {phaseLabel}
          </span>

          <span className="truncate text-[11px] text-zinc-200">
            {isError
              ? renderStatus.error || 'Drizzle render failed'
              : renderStatus.message ||
                (isRendering ? 'Rendering Arena screens with Drizzle…' : 'Drizzle render completed')}
          </span>
        </div>

        <div className="flex items-center gap-3 font-mono text-[11px] shrink-0">
          {totalCams > 0 && (
            <span className="text-cyan-300 font-semibold">
              Cam {Math.min(completedCams, totalCams)}/{totalCams}
            </span>
          )}

          <span className="text-zinc-300">{formatDuration(liveElapsedMs)}</span>

          {isRendering && renderStatus.etaMs !== null && renderStatus.etaMs !== undefined && renderStatus.etaMs > 0 && (
            <span className="text-zinc-400 hidden sm:inline">
              ETA ~{formatDuration(renderStatus.etaMs)}
            </span>
          )}

          <span
            className={`font-bold min-w-[36px] text-right ${
              isError ? 'text-red-300' : isDone ? 'text-emerald-300' : 'text-cyan-300'
            }`}
          >
            {Math.round(rawPercent)}%
          </span>

          {isDone && mode !== 'preview' && (
            <button
              type="button"
              onClick={() => {
                setMode('preview');
                setDismissedKey(statusKey);
              }}
              className="h-5 px-2 rounded bg-emerald-500/25 hover:bg-emerald-500/35 border border-emerald-500/50 text-emerald-200 text-[10px] font-sans font-semibold inline-flex items-center gap-1 cursor-pointer"
            >
              <Eye className="w-3 h-3" />
              Open Preview
            </button>
          )}

          {!isRendering && (
            <button
              type="button"
              onClick={() => setDismissedKey(statusKey)}
              className="p-0.5 rounded hover:bg-white/10 text-zinc-400 hover:text-white cursor-pointer"
              title="Dismiss render status"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Linear Progress Track */}
      <div className="h-1.5 w-full rounded-full bg-black/50 overflow-hidden ring-1 ring-white/5">
        <div
          style={{ width: `${rawPercent}%` }}
          className={`h-full rounded-full transition-[width] duration-500 ease-out ${
            isError
              ? 'bg-red-500'
              : isDone
                ? 'bg-emerald-400'
                : 'bg-gradient-to-r from-cyan-500 via-sky-400 to-emerald-400 animate-pulse'
          }`}
        />
      </div>
    </div>
  );
}
