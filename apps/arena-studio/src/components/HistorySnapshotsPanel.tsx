import { useState } from 'react';
import {
  Camera,
  CheckCircle2,
  Clock,
  Crosshair,
  GitCompareArrows,
  History,
  MapPin,
  Plus,
  RotateCcw,
  Trash2,
} from 'lucide-react';
import { useArenaStore } from '@/store/useArenaStore';
import { useUIStore } from '@/store/useUIStore';

type SubTab = 'history' | 'snapshots' | 'pins';

function formatTime(ts: number | string): string {
  const d = typeof ts === 'number' ? new Date(ts) : new Date(ts);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
}

export function HistorySnapshotsPanel() {
  const [subTab, setSubTab] = useState<SubTab>('history');
  const [snapLabel, setSnapLabel] = useState('');
  const [pinFilter, setPinFilter] = useState<'all' | 'open' | 'resolved'>('open');
  const [pinText, setPinText] = useState('');
  const [pinCategory, setPinCategory] = useState('layout');

  const historyEntries = useArenaStore((s) => s.historyEntries);
  const historyIndex = useArenaStore((s) => s.historyIndex);
  const jumpToHistory = useArenaStore((s) => s.jumpToHistory);

  const snapshots = useArenaStore((s) => s.snapshots);
  const latestDiff = useArenaStore((s) => s.latestDiff);
  const createSnapshot = useArenaStore((s) => s.createSnapshot);
  const computeDiff = useArenaStore((s) => s.computeDiff);
  const restoreSnapshot = useArenaStore((s) => s.restoreSnapshot);

  const pins = useArenaStore((s) => s.pins);
  const addPin = useArenaStore((s) => s.addPin);
  const updatePin = useArenaStore((s) => s.updatePin);
  const deletePin = useArenaStore((s) => s.deletePin);
  const clearResolvedPins = useArenaStore((s) => s.clearResolvedPins);

  const room = useArenaStore((s) => s.room);
  const activeLayer = useUIStore((s) => s.activeLayer);
  const cursorTile = useUIStore((s) => s.cursorTile);
  const jumpToCell = useUIStore((s) => s.jumpToCell);
  const setSelectedPinId = useUIStore((s) => s.setSelectedPinId);

  const openPinCount = pins.filter((p) => p.status === 'open').length;
  const filteredPins = pins.filter((p) =>
    pinFilter === 'all' ? true : p.status === pinFilter
  );

  const handleCreateSnapshot = async (e: React.FormEvent) => {
    e.preventDefault();
    const label = snapLabel.trim() || `checkpoint-${snapshots.length + 1}`;
    await createSnapshot(label);
    setSnapLabel('');
  };

  const handleAddPin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!room || !pinText.trim()) return;
    const x = cursorTile?.x ?? Math.floor(room.width / 2);
    const y = cursorTile?.y ?? Math.floor(room.height / 2);
    await addPin({
      x,
      y,
      layer: activeLayer,
      category: pinCategory,
      text: pinText.trim(),
      author: 'user',
    });
    setPinText('');
  };

  return (
    <div className="flex-1 min-h-0 flex flex-col">
      {/* Sub-Tabs */}
      <div className="grid grid-cols-3 gap-1 p-1.5 border-b border-zinc-800 bg-[#1b1d22] shrink-0">
        <button
          type="button"
          onClick={() => setSubTab('history')}
          className={`h-6 rounded text-[11px] font-medium flex items-center justify-center gap-1 cursor-pointer ${
            subTab === 'history'
              ? 'bg-cyan-500/20 text-cyan-300 ring-1 ring-cyan-500/50'
              : 'bg-[#272a30]/70 text-zinc-400 hover:text-zinc-200'
          }`}
        >
          <History className="w-3 h-3" />
          Steps ({historyEntries.length})
        </button>
        <button
          type="button"
          onClick={() => setSubTab('snapshots')}
          className={`h-6 rounded text-[11px] font-medium flex items-center justify-center gap-1 cursor-pointer ${
            subTab === 'snapshots'
              ? 'bg-amber-500/20 text-amber-300 ring-1 ring-amber-500/50'
              : 'bg-[#272a30]/70 text-zinc-400 hover:text-zinc-200'
          }`}
        >
          <Camera className="w-3 h-3" />
          Snaps ({snapshots.length})
        </button>
        <button
          type="button"
          onClick={() => setSubTab('pins')}
          className={`h-6 rounded text-[11px] font-medium flex items-center justify-center gap-1 cursor-pointer ${
            subTab === 'pins'
              ? 'bg-rose-500/20 text-rose-300 ring-1 ring-rose-500/50'
              : 'bg-[#272a30]/70 text-zinc-400 hover:text-zinc-200'
          }`}
        >
          <MapPin className="w-3 h-3" />
          Pins ({openPinCount})
        </button>
      </div>

      {/* 1. 100-STEP PHOTOSHOP HISTORY */}
      {subTab === 'history' && (
        <div className="flex-1 min-h-0 overflow-y-auto p-2 space-y-1">
          {historyEntries.length === 0 ? (
            <div className="text-xs text-zinc-500 text-center py-6">No history yet.</div>
          ) : (
            historyEntries.map((entry, idx) => {
              const isCurrent = idx === historyIndex;
              const isFuture = idx > historyIndex;
              return (
                <button
                  key={entry.id}
                  type="button"
                  onClick={() => void jumpToHistory(idx)}
                  className={`w-full px-2.5 py-1.5 rounded border text-left flex items-center justify-between gap-2 text-xs transition-colors cursor-pointer ${
                    isCurrent
                      ? 'bg-cyan-500/20 border-cyan-500/60 text-cyan-100 font-semibold'
                      : isFuture
                        ? 'bg-[#1a1c21] border-zinc-800/70 text-zinc-500 hover:text-zinc-300'
                        : 'bg-[#272a30]/60 border-zinc-800 text-zinc-300 hover:border-zinc-600'
                  }`}
                >
                  <span className="flex items-center gap-1.5 truncate">
                    <span className="font-mono text-[10px] text-zinc-500 w-5">{idx + 1}.</span>
                    <span className="truncate">{entry.label}</span>
                  </span>
                  <span className="text-[10px] font-mono text-zinc-500 shrink-0">
                    {formatTime(entry.timestamp)}
                  </span>
                </button>
              );
            })
          )}
        </div>
      )}

      {/* 2. ANTI-OVERWRITE SNAPSHOTS & SEMANTIC DIFF */}
      {subTab === 'snapshots' && (
        <div className="flex-1 min-h-0 overflow-y-auto p-2 space-y-2.5">
          <form onSubmit={(e) => void handleCreateSnapshot(e)} className="flex gap-1.5">
            <input
              type="text"
              value={snapLabel}
              onChange={(e) => setSnapLabel(e.target.value)}
              placeholder="Snapshot label (e.g. pre-sculpt)…"
              className="flex-1 h-7 px-2 rounded bg-[#141518] border border-zinc-700 text-xs text-zinc-100 placeholder:text-zinc-500 outline-none focus:border-amber-500"
            />
            <button
              type="submit"
              disabled={!room}
              className="h-7 px-2.5 rounded bg-amber-500 hover:bg-amber-400 text-zinc-950 font-semibold text-xs inline-flex items-center gap-1 cursor-pointer disabled:opacity-40"
            >
              <Plus className="w-3.5 h-3.5" />
              Save
            </button>
          </form>

          {/* Latest Diff Summary Card */}
          {latestDiff && (
            <div className="p-2.5 rounded bg-[#141518] border border-cyan-500/40 space-y-1.5 text-[11px]">
              <div className="flex items-center justify-between text-cyan-300 font-semibold">
                <span className="flex items-center gap-1">
                  <GitCompareArrows className="w-3.5 h-3.5" />
                  Semantic Diff vs Current
                </span>
                <span className="font-mono text-[10px]">
                  {latestDiff.identical ? 'Identical' : `${latestDiff.geometryChanges.totalChangedCells} cells`}
                </span>
              </div>
              {latestDiff.summary.length > 0 ? (
                <ul className="space-y-0.5 text-zinc-300 list-disc pl-4">
                  {latestDiff.summary.slice(0, 8).map((line, i) => (
                    <li key={i} className="leading-snug">
                      {line}
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-zinc-400">No geometry, prop, effect, or lightmap changes.</p>
              )}
              <div className="flex flex-wrap gap-1.5 pt-1 font-mono text-[10px] text-zinc-400">
                <span>
                  Tiles +{latestDiff.tileChanges.addedCount}/-{latestDiff.tileChanges.removedCount}
                </span>
                <span>
                  Props +{latestDiff.propChanges.addedCount}/-{latestDiff.propChanges.removedCount}
                </span>
                <span>
                  FX +{latestDiff.effectChanges.addedCount}/~{latestDiff.effectChanges.modifiedCount}
                </span>
                {latestDiff.lightmapChanges.changed && (
                  <span className="text-amber-300">
                    LM {latestDiff.lightmapChanges.changedPercent?.toFixed(1)}%
                  </span>
                )}
              </div>
            </div>
          )}

          {/* Snapshots List */}
          {snapshots.length === 0 ? (
            <div className="text-xs text-zinc-500 text-center py-6">
              No backup snapshots yet. Create one before major edits or AI co-editing!
            </div>
          ) : (
            <div className="space-y-1.5">
              {[...snapshots].reverse().map((snap) => (
                <div
                  key={snap.id}
                  className="p-2 rounded bg-[#272a30]/60 border border-zinc-800 space-y-1.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-zinc-100 truncate">
                      {snap.label}
                    </span>
                    <span className="text-[10px] font-mono text-zinc-500 flex items-center gap-1 shrink-0">
                      <Clock className="w-2.5 h-2.5" />
                      {formatTime(snap.createdAt)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-1.5">
                    <span className="text-[10px] font-mono text-zinc-500 truncate">{snap.id}</span>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => void computeDiff(snap.id)}
                        className="px-2 py-0.5 rounded bg-[#18191c] hover:bg-cyan-500/20 text-cyan-300 border border-zinc-700 text-[10px] cursor-pointer"
                      >
                        Diff
                      </button>
                      <button
                        type="button"
                        onClick={() => void restoreSnapshot(snap.id)}
                        className="px-2 py-0.5 rounded bg-[#18191c] hover:bg-amber-500/20 text-amber-300 border border-zinc-700 text-[10px] inline-flex items-center gap-1 cursor-pointer"
                      >
                        <RotateCcw className="w-2.5 h-2.5" />
                        Restore
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* 3. SPATIAL FEEDBACK PINS (AI CO-EDITING) */}
      {subTab === 'pins' && (
        <div className="flex-1 min-h-0 flex flex-col">
          <div className="p-2 border-b border-zinc-800 space-y-2 shrink-0">
            <div className="flex items-center justify-between gap-1">
              <div className="flex items-center gap-1">
                {(['open', 'resolved', 'all'] as const).map((f) => (
                  <button
                    key={f}
                    type="button"
                    onClick={() => setPinFilter(f)}
                    className={`px-2 py-0.5 rounded text-[10px] capitalize cursor-pointer ${
                      pinFilter === f
                        ? 'bg-rose-500/20 text-rose-200 ring-1 ring-rose-500/50'
                        : 'bg-[#272a30] text-zinc-400 hover:text-zinc-200'
                    }`}
                  >
                    {f}
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={() => void clearResolvedPins()}
                className="text-[10px] text-zinc-500 hover:text-zinc-200 cursor-pointer"
              >
                Clear Resolved
              </button>
            </div>

            <form onSubmit={(e) => void handleAddPin(e)} className="space-y-1.5">
              <div className="flex gap-1.5">
                <select
                  value={pinCategory}
                  onChange={(e) => setPinCategory(e.target.value)}
                  className="h-7 px-1.5 rounded bg-[#141518] border border-zinc-700 text-[11px] text-zinc-200"
                >
                  <option value="layout">layout</option>
                  <option value="polish">polish</option>
                  <option value="lighting">lighting</option>
                  <option value="gameplay">gameplay</option>
                  <option value="bug">bug</option>
                </select>
                <input
                  type="text"
                  value={pinText}
                  onChange={(e) => setPinText(e.target.value)}
                  placeholder="Add AI co-edit note at cursor…"
                  className="flex-1 h-7 px-2 rounded bg-[#141518] border border-zinc-700 text-xs text-zinc-100 placeholder:text-zinc-500 outline-none focus:border-rose-500"
                />
                <button
                  type="submit"
                  disabled={!room || !pinText.trim()}
                  className="h-7 px-2 rounded bg-rose-500 hover:bg-rose-400 text-zinc-950 font-semibold text-xs cursor-pointer disabled:opacity-40"
                >
                  <Plus className="w-3.5 h-3.5" />
                </button>
              </div>
            </form>
          </div>

          <div className="flex-1 min-h-0 overflow-y-auto p-2 space-y-1.5">
            {filteredPins.length === 0 ? (
              <div className="text-xs text-zinc-500 text-center py-6">
                No {pinFilter === 'all' ? '' : pinFilter} feedback pins.
              </div>
            ) : (
              filteredPins.map((pin) => (
                <div
                  key={pin.id}
                  className={`p-2 rounded border space-y-1.5 ${
                    pin.status === 'resolved'
                      ? 'bg-[#18191c] border-zinc-800/70 opacity-70'
                      : 'bg-[#272a30]/70 border-zinc-700/80'
                  }`}
                >
                  <div className="flex items-center justify-between gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedPinId(pin.id);
                        jumpToCell(pin.x, pin.y);
                      }}
                      className="text-[10px] font-mono text-cyan-300 hover:text-cyan-200 inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Crosshair className="w-3 h-3" />({pin.x}, {pin.y}) L{pin.layer}
                    </button>
                    <span className="px-1.5 py-0.5 rounded bg-[#141518] text-[9px] font-mono text-zinc-400 uppercase">
                      {pin.category}
                    </span>
                  </div>

                  <p className="text-xs text-zinc-200 leading-snug">{pin.text}</p>

                  <div className="flex items-center justify-end gap-1">
                    <button
                      type="button"
                      onClick={() =>
                        void updatePin(pin.id, {
                          status: pin.status === 'open' ? 'resolved' : 'open',
                        })
                      }
                      className={`px-2 py-0.5 rounded text-[10px] inline-flex items-center gap-1 cursor-pointer ${
                        pin.status === 'open'
                          ? 'bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300'
                          : 'bg-amber-500/15 hover:bg-amber-500/25 text-amber-300'
                      }`}
                    >
                      <CheckCircle2 className="w-2.5 h-2.5" />
                      {pin.status === 'open' ? 'Resolve' : 'Reopen'}
                    </button>
                    <button
                      type="button"
                      onClick={() => void deletePin(pin.id)}
                      className="p-1 rounded hover:bg-red-500/20 text-zinc-500 hover:text-red-300 cursor-pointer"
                      title="Delete pin"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
}
