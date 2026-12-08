import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Code2,
  Copy,
  Download,
  FileCode2,
  FileJson,
  FileText,
  FolderOutput,
  Info,
  Lock,
  RefreshCw,
  Unlock,
  WrapText,
} from 'lucide-react';
import type { CodegenWarning, GeneratedFile } from '@shared/types';
import { useStudioStore } from '../../store/useStudioStore';
import { EmptyProjectState } from './EditorPrimitives';
import { renderHighlightedLine } from './syntaxHighlight';

function getLanguageBadge(lang: GeneratedFile['language']): { label: string; cls: string } {
  switch (lang) {
    case 'csharp':
      return {
        label: 'C#',
        cls: 'bg-cyan-500/15 text-cyan-300 border-cyan-500/30',
      };
    case 'json':
      return {
        label: 'JSON',
        cls: 'bg-amber-500/15 text-amber-300 border-amber-500/30',
      };
    case 'xml':
      return {
        label: 'XML',
        cls: 'bg-violet-500/15 text-violet-300 border-violet-500/30',
      };
    default:
      return {
        label: 'TXT',
        cls: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
      };
  }
}

function getFileIcon(lang: GeneratedFile['language']) {
  if (lang === 'csharp') return <FileCode2 className="h-3.5 w-3.5 text-cyan-400 shrink-0" />;
  if (lang === 'json') return <FileJson className="h-3.5 w-3.5 text-amber-400 shrink-0" />;
  if (lang === 'xml') return <Code2 className="h-3.5 w-3.5 text-violet-400 shrink-0" />;
  return <FileText className="h-3.5 w-3.5 text-emerald-400 shrink-0" />;
}

export function CodePreviewPanel() {
  const activeProject = useStudioStore((s) => s.activeProject);
  const dirty = useStudioStore((s) => s.dirty);
  const generatedCode = useStudioStore((s) => s.generatedCode);
  const generating = useStudioStore((s) => s.generating);
  const exporting = useStudioStore((s) => s.exporting);
  const saving = useStudioStore((s) => s.saving);
  const exportResult = useStudioStore((s) => s.exportResult);
  const generateCode = useStudioStore((s) => s.generateCode);
  const exportSource = useStudioStore((s) => s.exportSource);
  const toggleCustomSourceLock = useStudioStore((s) => s.toggleCustomSourceLock);
  const notify = useStudioStore((s) => s.notify);

  const [selectedPath, setSelectedPath] = useState<string | null>(null);
  const [wordWrap, setWordWrap] = useState(false);
  const [copiedPath, setCopiedPath] = useState<string | null>(null);
  const [showWarnings, setShowWarnings] = useState(true);

  // Auto-generate when opening Code Preview for a project that hasn't been generated yet
  useEffect(() => {
    if (!activeProject) return;
    if (!generating && generatedCode?.projectId !== activeProject.id) {
      void generateCode();
    }
  }, [activeProject?.id, generatedCode?.projectId, generating, generateCode]);

  const files = useMemo(() => {
    if (!activeProject || generatedCode?.projectId !== activeProject.id) return [];
    return generatedCode.files;
  }, [activeProject, generatedCode]);

  useEffect(() => {
    if (files.length === 0) {
      setSelectedPath(null);
      return;
    }
    if (!selectedPath || !files.some((f) => f.path === selectedPath)) {
      const preferred =
        files.find((f) => f.path.endsWith('Plugin.cs')) ??
        files.find((f) => f.language === 'csharp') ??
        files[0];
      setSelectedPath(preferred.path);
    }
  }, [files, selectedPath]);

  const activeFile = files.find((f) => f.path === selectedPath) ?? files[0] ?? null;

  const allWarnings: CodegenWarning[] = useMemo(() => {
    if (!activeProject || !generatedCode || generatedCode.projectId !== activeProject.id) {
      return [];
    }
    const list: CodegenWarning[] = [...generatedCode.warnings];
    for (const f of generatedCode.files) {
      for (const w of f.warnings) {
        if (!list.some((x) => x.code === w.code && x.message === w.message && x.file === w.file)) {
          list.push({ ...w, file: w.file ?? f.path });
        }
      }
    }
    return list;
  }, [generatedCode, activeProject]);

  const activeLines = useMemo(
    () => (activeFile ? activeFile.content.split(/\r?\n/) : []),
    [activeFile],
  );

  if (!activeProject) {
    return <EmptyProjectState />;
  }

  const isCustomLocked =
    Boolean(activeProject.customSourceLock) ||
    (generatedCode?.projectId === activeProject.id &&
      generatedCode?.sourceMode === 'custom-locked');
  const errorCount = allWarnings.filter((w) => w.severity === 'error').length;
  const warnCount = allWarnings.filter((w) => w.severity === 'warning').length;

  const handleCopyFile = async () => {
    if (!activeFile) return;
    try {
      await navigator.clipboard.writeText(activeFile.content);
      setCopiedPath(activeFile.path);
      notify('success', `Copied ${activeFile.path}`);
      setTimeout(() => setCopiedPath(null), 1600);
    } catch {
      notify('warning', 'Clipboard copy failed — select text directly');
    }
  };

  const handleDownloadFile = () => {
    if (!activeFile) return;
    const blob = new Blob([activeFile.content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = activeFile.path.split('/').pop() || 'generated.txt';
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="flex h-full flex-col overflow-hidden bg-[#18191c]">
      {/* Top Action Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#2e3138] bg-[#1f2126] px-4 py-2.5">
        <div className="flex flex-wrap items-center gap-2 min-w-0">
          <Code2 className="h-4 w-4 text-cyan-400 shrink-0" />
          <span className="text-[13px] font-semibold text-zinc-100">C# Mod Source Preview</span>
          <span className="rounded bg-[#272a30] px-2 py-0.5 font-mono text-[11px] text-cyan-300 border border-[#3a3e48]">
            {generatedCode?.namespace ?? activeProject.namespace}
          </span>
          <span className="text-[11px] text-zinc-400">
            {files.length} file{files.length === 1 ? '' : 's'}
          </span>
          {isCustomLocked && (
            <span className="inline-flex items-center gap-1 rounded-full border border-amber-500/45 bg-amber-500/15 px-2 py-0.5 text-[10px] font-semibold text-amber-200">
              <Lock className="h-2.5 w-2.5" />
              Bespoke C# Locked
            </span>
          )}
          {dirty && !isCustomLocked && (
            <span className="rounded-full border border-amber-500/40 bg-amber-500/15 px-2 py-0.5 text-[10px] font-medium text-amber-300">
              Project edited — click Regenerate C#
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {!isCustomLocked && (
            <button
              type="button"
              onClick={() => void toggleCustomSourceLock()}
              disabled={saving || generating}
              className="inline-flex items-center gap-1.5 rounded-md border border-[#3a3e48] bg-[#272a30] px-2.5 py-1.5 text-[12px] font-medium text-zinc-300 hover:border-amber-500/50 hover:text-amber-200 disabled:opacity-50"
              title="Lock bespoke C# files in workspace-mods/ against auto-codegen overwrite"
            >
              <Unlock className="h-3.5 w-3.5" />
              Lock C#
            </button>
          )}

          <button
            type="button"
            onClick={() => void generateCode()}
            disabled={generating}
            className="inline-flex items-center gap-1.5 rounded-md border border-cyan-500/40 bg-cyan-500/15 px-3 py-1.5 text-[12px] font-medium text-cyan-200 hover:bg-cyan-500/25 disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${generating ? 'animate-spin' : ''}`} />
            {generating
              ? isCustomLocked
                ? 'Loading...'
                : 'Generating...'
              : isCustomLocked
                ? 'Reload Bespoke C#'
                : 'Regenerate C#'}
          </button>

          <button
            type="button"
            onClick={() => void exportSource()}
            disabled={exporting}
            className={`inline-flex items-center gap-1.5 rounded-md border px-3 py-1.5 text-[12px] font-medium disabled:opacity-50 ${
              isCustomLocked
                ? 'border-amber-500/45 bg-amber-500/15 text-amber-200 hover:bg-amber-500/25'
                : 'border-emerald-500/40 bg-emerald-500/15 text-emerald-200 hover:bg-emerald-500/25'
            }`}
            title={
              isCustomLocked
                ? 'Safe: bespoke C# is protected; only missing/new sprite PNGs are synced'
                : 'Export generated C# project to workspace-mods/'
            }
          >
            {isCustomLocked ? (
              <Lock className="h-3.5 w-3.5" />
            ) : (
              <FolderOutput className="h-3.5 w-3.5" />
            )}
            {exporting
              ? isCustomLocked
                ? 'Syncing Sprites...'
                : 'Exporting...'
              : isCustomLocked
                ? 'Sync Sprites Only (Locked)'
                : 'Export Source to Workspace'}
          </button>
        </div>
      </div>

      {/* Prominent Custom C# Source Locked Banner */}
      {isCustomLocked && (
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-amber-500/35 bg-amber-500/10 px-4 py-2.5 text-[11px]">
          <div className="flex items-start gap-2 min-w-0 flex-1 text-amber-100">
            <Lock className="h-4 w-4 text-amber-300 shrink-0 mt-0.5" />
            <div className="min-w-0 leading-snug">
              <span className="font-semibold text-amber-200">Custom C# Source Locked</span>
              <span className="mx-1.5 text-amber-400/60">·</span>
              <span className="text-amber-100/90">
                Previewing live hand-crafted files from{' '}
                <code className="rounded bg-black/35 px-1 py-0.5 font-mono text-[10px] text-amber-200">
                  workspace-mods/{activeProject.modId}/
                </code>
                . Studio auto-codegen will NOT overwrite these files while locked.
              </span>
            </div>
          </div>
          <button
            type="button"
            onClick={() => void toggleCustomSourceLock()}
            disabled={saving || generating}
            className="inline-flex shrink-0 items-center gap-1.5 rounded-md border border-amber-400/45 bg-amber-500/20 px-2.5 py-1 text-[11px] font-semibold text-amber-100 hover:bg-amber-500/30 disabled:opacity-50"
          >
            <Unlock className="h-3 w-3" />
            Unlock Auto-Codegen
          </button>
        </div>
      )}

      {/* Watcher v1.11.8 Compliance / Warnings Banner */}
      <div className="border-b border-[#2e3138] bg-[#1a1c21] px-4 py-2">
        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
          <div className="flex items-center gap-2">
            {errorCount > 0 ? (
              <AlertTriangle className="h-3.5 w-3.5 text-rose-400 shrink-0" />
            ) : warnCount > 0 ? (
              <AlertTriangle className="h-3.5 w-3.5 text-amber-400 shrink-0" />
            ) : (
              <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400 shrink-0" />
            )}
            <span className="font-medium text-zinc-200">
              Rain World v1.11.8 / Watcher Compliance:
            </span>
            {errorCount === 0 && warnCount === 0 ? (
              <span className="text-emerald-300">
                0 errors, 0 warnings · Clean OnModsInit guards, ExtEnum Unregister &amp; Watcher
                APIs
              </span>
            ) : (
              <span className="text-amber-300">
                {errorCount} error{errorCount === 1 ? '' : 's'}, {warnCount} warning
                {warnCount === 1 ? '' : 's'}
              </span>
            )}
          </div>

          <div className="flex items-center gap-3">
            {exportResult && exportResult.projectId === activeProject.id && (
              <span
                className={`font-mono text-[10px] truncate max-w-[360px] ${
                  exportResult.skippedOverwrite ? 'text-amber-300' : 'text-emerald-300'
                }`}
              >
                {exportResult.skippedOverwrite ? 'Sprites synced (C# locked): ' : 'Exported: '}
                {exportResult.sourceDir}
              </span>
            )}
            {allWarnings.length > 0 && (
              <button
                type="button"
                onClick={() => setShowWarnings((s) => !s)}
                className="text-[11px] text-cyan-300 hover:underline"
              >
                {showWarnings ? 'Hide details' : `Show ${allWarnings.length} notes`}
              </button>
            )}
          </div>
        </div>

        {showWarnings && allWarnings.length > 0 && (
          <div className="mt-2 max-h-28 overflow-y-auto space-y-1">
            {allWarnings.map((w, idx) => (
              <div
                key={`${w.code}-${idx}`}
                className={`flex items-start gap-2 rounded px-2 py-1 text-[11px] ${
                  w.severity === 'error'
                    ? 'bg-rose-500/10 text-rose-200 border border-rose-500/30'
                    : w.severity === 'warning'
                      ? 'bg-amber-500/10 text-amber-200 border border-amber-500/30'
                      : 'bg-cyan-500/10 text-cyan-200 border border-cyan-500/20'
                }`}
              >
                {w.severity === 'info' ? (
                  <Info className="h-3.5 w-3.5 shrink-0 mt-0.5" />
                ) : (
                  <AlertTriangle className="h-3.5 w-3.5 shrink-0 mt-0.5" />
                )}
                <span className="font-mono text-[10px] opacity-80 shrink-0">[{w.code}]</span>
                <span className="flex-1">{w.message}</span>
                {w.file && <span className="font-mono text-[10px] opacity-70">{w.file}</span>}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Main Split: File Tree (Left) + Syntax-Highlighted Code Viewer (Right) */}
      <div className="flex flex-1 min-h-0 overflow-hidden">
        {/* Left File Tree */}
        <aside className="w-64 shrink-0 overflow-y-auto border-r border-[#2e3138] bg-[#1a1c20] p-2 space-y-1">
          <div className="px-2 py-1 text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
            {isCustomLocked ? 'Bespoke Workspace Tree' : 'Generated Project Tree'}
          </div>

          {files.length === 0 ? (
            <div className="px-2 py-6 text-center text-[11px] text-zinc-500">
              {generating
                ? 'Generating mod source files...'
                : 'Click "Regenerate C#" to preview generated source.'}
            </div>
          ) : (
            files.map((file) => {
              const active = activeFile?.path === file.path;
              const badge = getLanguageBadge(file.language);
              const fileWarnCount = file.warnings.filter((w) => w.severity !== 'info').length;
              return (
                <button
                  key={file.path}
                  type="button"
                  onClick={() => setSelectedPath(file.path)}
                  className={`flex w-full items-center justify-between gap-2 rounded-md px-2.5 py-1.5 text-left text-[12px] transition-colors ${
                    active
                      ? 'bg-[#272a30] text-zinc-100 border border-cyan-500/40'
                      : 'text-zinc-300 border border-transparent hover:bg-[#22252b]'
                  }`}
                >
                  <div className="flex items-center gap-2 min-w-0">
                    {getFileIcon(file.language)}
                    <span className="truncate font-mono text-[11px]" title={file.path}>
                      {file.path}
                    </span>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    {fileWarnCount > 0 && (
                      <span className="rounded bg-amber-500/20 px-1 text-[9px] font-bold text-amber-300">
                        {fileWarnCount}
                      </span>
                    )}
                    <span
                      className={`rounded border px-1 py-0 text-[9px] font-semibold ${badge.cls}`}
                    >
                      {badge.label}
                    </span>
                  </div>
                </button>
              );
            })
          )}
        </aside>

        {/* Right Code Viewer */}
        <div className="flex flex-1 flex-col min-w-0 overflow-hidden bg-[#131519]">
          {activeFile ? (
            <>
              <div className="flex items-center justify-between gap-2 border-b border-[#262930] bg-[#1b1d22] px-3.5 py-1.5">
                <div className="flex items-center gap-2 min-w-0">
                  {getFileIcon(activeFile.language)}
                  <span className="font-mono text-[12px] text-zinc-200 truncate">
                    {activeFile.path}
                  </span>
                  <span className="text-[11px] text-zinc-500 tabular-nums">
                    {activeLines.length} lines · {(activeFile.content.length / 1024).toFixed(1)} KB
                  </span>
                </div>

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setWordWrap((w) => !w)}
                    className={`inline-flex items-center gap-1 rounded border px-2 py-1 text-[11px] ${
                      wordWrap
                        ? 'border-cyan-500/40 bg-cyan-500/15 text-cyan-200'
                        : 'border-[#2e3138] bg-[#23262d] text-zinc-400 hover:text-zinc-200'
                    }`}
                    title="Toggle Word Wrap"
                  >
                    <WrapText className="h-3 w-3" />
                    Wrap
                  </button>
                  <button
                    type="button"
                    onClick={handleCopyFile}
                    className="inline-flex items-center gap-1 rounded border border-[#2e3138] bg-[#23262d] px-2 py-1 text-[11px] text-zinc-200 hover:border-cyan-500/50"
                  >
                    {copiedPath === activeFile.path ? (
                      <Check className="h-3 w-3 text-emerald-400" />
                    ) : (
                      <Copy className="h-3 w-3" />
                    )}
                    {copiedPath === activeFile.path ? 'Copied' : 'Copy File'}
                  </button>
                  <button
                    type="button"
                    onClick={handleDownloadFile}
                    className="inline-flex items-center gap-1 rounded border border-[#2e3138] bg-[#23262d] px-2 py-1 text-[11px] text-zinc-300 hover:text-zinc-100"
                    title="Download single file"
                  >
                    <Download className="h-3 w-3" />
                  </button>
                </div>
              </div>

              <div className="flex-1 overflow-auto p-3">
                <table className="w-full border-collapse studio-code">
                  <tbody>
                    {activeLines.map((line, i) => (
                      <tr key={i} className="hover:bg-white/[0.03]">
                        <td className="w-11 select-none pr-3 text-right align-top font-mono text-[11px] tabular-nums text-zinc-600">
                          {i + 1}
                        </td>
                        <td
                          className={`align-top ${
                            wordWrap ? 'whitespace-pre-wrap break-words' : 'whitespace-pre'
                          }`}
                        >
                          {renderHighlightedLine(line, activeFile.language)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          ) : (
            <div className="flex flex-1 items-center justify-center text-[12px] text-zinc-500">
              Select a generated file from the left tree to inspect its source.
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
