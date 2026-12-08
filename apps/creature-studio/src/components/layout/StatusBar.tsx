import { CheckCircle2, CircleAlert, Cpu, Layers, Server } from 'lucide-react';
import { DEFAULT_SERVER_PORT, FISOBS_VERSION, STUDIO_HOST } from '@shared/constants';
import { useStudioStore } from '../../store/useStudioStore';

export function StatusBar() {
  const env = useStudioStore((s) => s.env);
  const activeProject = useStudioStore((s) => s.activeProject);
  const dirty = useStudioStore((s) => s.dirty);

  const totalMass = activeProject
    ? activeProject.anatomy.bodyChunks.reduce((sum, c) => sum + c.mass, 0)
    : 0;

  return (
    <footer className="h-7 shrink-0 bg-[#15171b] border-t border-[#2b2e36] px-3 flex items-center justify-between text-[11px] text-zinc-400 select-none">
      {/* Left: Host & Toolchain Badges */}
      <div className="flex items-center gap-3 min-w-0">
        <span className="flex items-center gap-1.5 font-mono">
          <span
            className={`w-1.5 h-1.5 rounded-full ${
              env?.ok ? 'bg-emerald-400 shadow-[0_0_5px_rgba(52,211,153,0.8)]' : 'bg-amber-400'
            }`}
          />
          <Server className="w-3 h-3 text-zinc-500" />
          <span>
            {STUDIO_HOST}:{env?.serverPort ?? DEFAULT_SERVER_PORT}
          </span>
        </span>

        <span className="h-3 w-px bg-[#2b2e36]" />

        <span className="flex items-center gap-1 font-mono">
          <Cpu className="w-3 h-3 text-zinc-500" />
          {env?.dotnetAvailable ? (
            <span className="text-emerald-300">.NET {env.dotnetVersion}</span>
          ) : (
            <span className="text-amber-300">.NET SDK unavailable</span>
          )}
        </span>

        <span className="h-3 w-px bg-[#2b2e36]" />

        <span className="flex items-center gap-1 font-mono">
          {env?.fisobsAvailable ? (
            <>
              <CheckCircle2 className="w-3 h-3 text-cyan-400" />
              <span className="text-cyan-300">Fisobs v{FISOBS_VERSION}</span>
            </>
          ) : (
            <>
              <CircleAlert className="w-3 h-3 text-amber-400" />
              <span className="text-amber-300">Fisobs DLL missing</span>
            </>
          )}
        </span>
      </div>

      {/* Right: Anatomy Metrics, Dirty Indicator & Shortcuts */}
      <div className="flex items-center gap-3 shrink-0 font-mono">
        {activeProject && (
          <>
            <span className="flex items-center gap-1 text-zinc-300 tabular-nums">
              <Layers className="w-3 h-3 text-zinc-500" />
              <span>{activeProject.anatomy.bodyChunks.length} chunks</span>
              <span className="text-zinc-600">·</span>
              <span>{totalMass.toFixed(2)} mass</span>
            </span>

            <span className="h-3 w-px bg-[#2b2e36]" />

            {dirty ? (
              <span className="text-amber-300">Unsaved changes</span>
            ) : (
              <span className="text-zinc-500">Saved</span>
            )}
          </>
        )}

        <span className="hidden xl:inline text-zinc-600">
          Ctrl+S Save · Ctrl+Z Undo · Ctrl+Y Redo
        </span>
      </div>
    </footer>
  );
}
