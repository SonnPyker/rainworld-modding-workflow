import { useState } from 'react';
import {
  CircleDot,
  Image as ImageIcon,
  Link2,
  Palette,
  Plus,
  Sparkles,
  Trash2,
} from 'lucide-react';
import {
  APPENDAGE_TYPES,
  BODY_CHUNK_ROLES,
  CHUNK_CONNECTION_TYPES,
} from '@shared/constants';
import type {
  AppendageType,
  BodyChunkRole,
  ChunkConnectionType,
} from '@shared/types';
import { useStudioStore } from '../../store/useStudioStore';
import { AnatomyCanvas } from './AnatomyCanvas';
import { PaletteMarkingsPanel } from './PaletteMarkingsPanel';
import { SpriteIconEditor } from './SpriteIconEditor';

type LeftTab = 'chunks' | 'connections' | 'appendages';
type RightTab = 'palette' | 'sprites';

export function AnatomyWorkspace() {
  const activeProject = useStudioStore((s) => s.activeProject);
  const selectedChunkId = useStudioStore((s) => s.selectedChunkId);
  const selectedAppendageId = useStudioStore((s) => s.selectedAppendageId);
  const setSelectedChunkId = useStudioStore((s) => s.setSelectedChunkId);
  const setSelectedAppendageId = useStudioStore((s) => s.setSelectedAppendageId);
  const setActiveTab = useStudioStore((s) => s.setActiveTab);
  const mutateProject = useStudioStore((s) => s.mutateProject);

  const [leftTab, setLeftTab] = useState<LeftTab>('chunks');
  const [rightTab, setRightTab] = useState<RightTab>('palette');

  if (!activeProject) return null;

  const { bodyChunks, chunkConnections, appendages } = activeProject.anatomy;
  const activeChunk =
    bodyChunks.find((c) => c.id === selectedChunkId) ?? bodyChunks[0] ?? null;
  const activeAppendage =
    appendages.find((a) => a.id === selectedAppendageId) ?? appendages[0] ?? null;

  const handleAddChunk = () => {
    const idx = bodyChunks.length;
    const last = bodyChunks[bodyChunks.length - 1];
    const newId = `chunk-${Date.now().toString(36).slice(-4)}`;
    const nextX = last ? last.x - 22 : 0;
    const nextY = last ? last.y : 0;

    mutateProject((draft) => {
      draft.anatomy.bodyChunks.push({
        id: newId,
        label: `Segment ${idx + 1}`,
        x: nextX,
        y: nextY,
        radius: 8.5,
        mass: 0.7,
        role: idx === 0 ? 'head' : 'torso',
      });
      if (last) {
        draft.anatomy.chunkConnections.push({
          id: `conn-${Date.now().toString(36).slice(-4)}`,
          fromId: last.id,
          toId: newId,
          distance: Math.max(8, Math.round(Math.hypot(nextX - last.x, nextY - last.y))),
          type: 'Normal',
          weightSymmetry: 0.5,
        });
      }
      return draft;
    });
    setSelectedChunkId(newId);
  };

  const handleRemoveChunk = (chunkId: string) => {
    if (bodyChunks.length <= 1) return;
    mutateProject((draft) => {
      draft.anatomy.bodyChunks = draft.anatomy.bodyChunks.filter((c) => c.id !== chunkId);
      draft.anatomy.chunkConnections = draft.anatomy.chunkConnections.filter(
        (e) => e.fromId !== chunkId && e.toId !== chunkId,
      );
      const fallbackAnchor = draft.anatomy.bodyChunks[0]?.id;
      draft.anatomy.appendages = draft.anatomy.appendages
        .map((a) =>
          a.anchorChunkId === chunkId && fallbackAnchor
            ? { ...a, anchorChunkId: fallbackAnchor }
            : a,
        );
      return draft;
    });
    if (selectedChunkId === chunkId) {
      const next = bodyChunks.find((c) => c.id !== chunkId);
      setSelectedChunkId(next?.id ?? null);
    }
  };

  const handleAddConnection = () => {
    if (bodyChunks.length < 2) return;
    const from = activeChunk ?? bodyChunks[0];
    const to = bodyChunks.find((c) => c.id !== from.id) ?? bodyChunks[1];
    const dist = Math.max(6, Math.round(Math.hypot(to.x - from.x, to.y - from.y)));
    mutateProject((draft) => {
      draft.anatomy.chunkConnections.push({
        id: `conn-${Date.now().toString(36).slice(-4)}`,
        fromId: from.id,
        toId: to.id,
        distance: dist,
        type: 'Normal',
        weightSymmetry: 0.5,
      });
      return draft;
    });
  };

  const handleAddAppendage = () => {
    const anchor = activeChunk ?? bodyChunks[0];
    if (!anchor) return;
    const newId = `app-${Date.now().toString(36).slice(-4)}`;
    mutateProject((draft) => {
      draft.anatomy.appendages.push({
        id: newId,
        type: 'tail',
        anchorChunkId: anchor.id,
        segments: 4,
        length: 34,
        width: 6,
        angle: 160,
        symmetrical: false,
      });
      return draft;
    });
    setSelectedAppendageId(newId);
    setLeftTab('appendages');
  };

  return (
    <div className="flex-1 min-h-0 flex overflow-hidden">
      {/* Left Pane: BodyChunks, Connections & Appendages Inspector */}
      <section className="w-72 shrink-0 bg-[#1b1d22] border-r border-[#2e3138] flex flex-col min-h-0">
        <div className="p-2 border-b border-[#2e3138] grid grid-cols-3 gap-1">
          <button
            type="button"
            onClick={() => setLeftTab('chunks')}
            className={`py-1.5 rounded text-[11px] font-medium flex items-center justify-center gap-1 cursor-pointer ${
              leftTab === 'chunks'
                ? 'bg-cyan-500/18 text-cyan-200 border border-cyan-500/40'
                : 'bg-[#15171b] text-zinc-400 hover:text-zinc-200 border border-transparent'
            }`}
          >
            <CircleDot className="w-3 h-3" />
            <span>Chunks</span>
          </button>
          <button
            type="button"
            onClick={() => setLeftTab('connections')}
            className={`py-1.5 rounded text-[11px] font-medium flex items-center justify-center gap-1 cursor-pointer ${
              leftTab === 'connections'
                ? 'bg-cyan-500/18 text-cyan-200 border border-cyan-500/40'
                : 'bg-[#15171b] text-zinc-400 hover:text-zinc-200 border border-transparent'
            }`}
          >
            <Link2 className="w-3 h-3" />
            <span>Links</span>
          </button>
          <button
            type="button"
            onClick={() => setLeftTab('appendages')}
            className={`py-1.5 rounded text-[11px] font-medium flex items-center justify-center gap-1 cursor-pointer ${
              leftTab === 'appendages'
                ? 'bg-cyan-500/18 text-cyan-200 border border-cyan-500/40'
                : 'bg-[#15171b] text-zinc-400 hover:text-zinc-200 border border-transparent'
            }`}
          >
            <Sparkles className="w-3 h-3" />
            <span>Limbs</span>
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-3 space-y-3">
          {/* CHUNKS TAB */}
          {leftTab === 'chunks' && (
            <>
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                  BodyChunks ({bodyChunks.length})
                </span>
                <button
                  type="button"
                  onClick={handleAddChunk}
                  disabled={bodyChunks.length >= 24}
                  className="h-6 px-2 rounded bg-cyan-500/18 hover:bg-cyan-500/28 border border-cyan-500/40 text-cyan-200 text-[10px] font-medium flex items-center gap-1 cursor-pointer disabled:opacity-40"
                >
                  <Plus className="w-3 h-3" />
                  <span>Add Chunk</span>
                </button>
              </div>

              <div className="space-y-1">
                {bodyChunks.map((chunk, idx) => {
                  const selected = activeChunk?.id === chunk.id;
                  return (
                    <div
                      key={chunk.id}
                      onClick={() => setSelectedChunkId(chunk.id)}
                      className={`px-2.5 py-1.5 rounded-md border flex items-center justify-between gap-2 cursor-pointer transition-colors ${
                        selected
                          ? 'bg-cyan-500/14 border-cyan-400/50 text-zinc-100'
                          : 'bg-[#15171c] border-[#282c35] text-zinc-300 hover:border-[#393f4c]'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-medium truncate">
                          <span className="text-zinc-500 font-mono mr-1">#{idx}</span>
                          {chunk.label}
                        </div>
                        <div className="text-[10px] font-mono text-zinc-500 tabular-nums">
                          {chunk.role} · r:{chunk.radius.toFixed(1)} · m:{chunk.mass.toFixed(2)}
                        </div>
                      </div>
                      <button
                        type="button"
                        disabled={bodyChunks.length <= 1}
                        onClick={(e) => {
                          e.stopPropagation();
                          handleRemoveChunk(chunk.id);
                        }}
                        title="Remove BodyChunk"
                        className="p-1 rounded text-zinc-500 hover:text-rose-300 hover:bg-rose-500/15 disabled:opacity-25 cursor-pointer"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </div>
                  );
                })}
              </div>

              {activeChunk && (
                <div className="p-2.5 rounded-lg bg-[#14161b] border border-[#2b2f39] space-y-2.5">
                  <div className="text-[10px] font-semibold uppercase tracking-wider text-cyan-300">
                    Selected Chunk Properties
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="block text-[10px] text-zinc-400 mb-1">Label</label>
                      <input
                        type="text"
                        value={activeChunk.label}
                        onChange={(e) => {
                          const label = e.target.value;
                          mutateProject((draft) => {
                            const c = draft.anatomy.bodyChunks.find((n) => n.id === activeChunk.id);
                            if (c) c.label = label;
                            return draft;
                          });
                        }}
                        className="w-full h-7 px-2 rounded bg-[#101216] border border-[#2c303a] text-xs text-zinc-100 outline-none focus:border-cyan-400/60"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] text-zinc-400 mb-1">Role</label>
                      <select
                        value={activeChunk.role}
                        onChange={(e) => {
                          const role = e.target.value as BodyChunkRole;
                          mutateProject((draft) => {
                            const c = draft.anatomy.bodyChunks.find((n) => n.id === activeChunk.id);
                            if (c) c.role = role;
                            return draft;
                          });
                        }}
                        className="w-full h-7 px-1.5 rounded bg-[#101216] border border-[#2c303a] text-xs text-zinc-100 outline-none"
                      >
                        {BODY_CHUNK_ROLES.map((r) => (
                          <option key={r} value={r}>
                            {r}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="block text-[10px] text-zinc-400 mb-1">X (px)</label>
                      <input
                        type="number"
                        step={1}
                        value={activeChunk.x}
                        onChange={(e) => {
                          const x = parseFloat(e.target.value) || 0;
                          mutateProject((draft) => {
                            const c = draft.anatomy.bodyChunks.find((n) => n.id === activeChunk.id);
                            if (c) c.x = x;
                            return draft;
                          });
                        }}
                        className="w-full h-7 px-2 rounded bg-[#101216] border border-[#2c303a] text-xs font-mono text-zinc-100 outline-none"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] text-zinc-400 mb-1">Y (px)</label>
                      <input
                        type="number"
                        step={1}
                        value={activeChunk.y}
                        onChange={(e) => {
                          const y = parseFloat(e.target.value) || 0;
                          mutateProject((draft) => {
                            const c = draft.anatomy.bodyChunks.find((n) => n.id === activeChunk.id);
                            if (c) c.y = y;
                            return draft;
                          });
                        }}
                        className="w-full h-7 px-2 rounded bg-[#101216] border border-[#2c303a] text-xs font-mono text-zinc-100 outline-none"
                      />
                    </div>
                  </div>

                  <div>
                    <div className="flex justify-between text-[10px] text-zinc-400 mb-1">
                      <span>Radius</span>
                      <span className="font-mono text-cyan-300 tabular-nums">
                        {activeChunk.radius.toFixed(1)} px
                      </span>
                    </div>
                    <input
                      type="range"
                      min={2}
                      max={48}
                      step={0.5}
                      value={activeChunk.radius}
                      onChange={(e) => {
                        const radius = parseFloat(e.target.value);
                        mutateProject((draft) => {
                          const c = draft.anatomy.bodyChunks.find((n) => n.id === activeChunk.id);
                          if (c) c.radius = radius;
                          return draft;
                        });
                      }}
                      className="w-full studio-slider"
                    />
                  </div>

                  <div>
                    <div className="flex justify-between text-[10px] text-zinc-400 mb-1">
                      <span>Mass</span>
                      <span className="font-mono text-amber-300 tabular-nums">
                        {activeChunk.mass.toFixed(2)}
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0.05}
                      max={10}
                      step={0.05}
                      value={activeChunk.mass}
                      onChange={(e) => {
                        const mass = parseFloat(e.target.value);
                        mutateProject((draft) => {
                          const c = draft.anatomy.bodyChunks.find((n) => n.id === activeChunk.id);
                          if (c) c.mass = mass;
                          return draft;
                        });
                      }}
                      className="w-full studio-slider amber"
                    />
                  </div>
                </div>
              )}
            </>
          )}

          {/* CONNECTIONS TAB */}
          {leftTab === 'connections' && (
            <>
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                  Connections ({chunkConnections.length})
                </span>
                <button
                  type="button"
                  onClick={handleAddConnection}
                  disabled={bodyChunks.length < 2}
                  className="h-6 px-2 rounded bg-cyan-500/18 hover:bg-cyan-500/28 border border-cyan-500/40 text-cyan-200 text-[10px] font-medium flex items-center gap-1 cursor-pointer disabled:opacity-40"
                >
                  <Plus className="w-3 h-3" />
                  <span>Add Link</span>
                </button>
              </div>

              {chunkConnections.length === 0 ? (
                <div className="p-3 rounded-md bg-[#15171c] border border-dashed border-[#2c303a] text-[11px] text-zinc-500 text-center">
                  Add at least 2 BodyChunks to define rigid/spring BodyChunkConnections.
                </div>
              ) : (
                <div className="space-y-2">
                  {chunkConnections.map((edge) => (
                    <div
                      key={edge.id}
                      className="p-2.5 rounded-md bg-[#14161b] border border-[#2a2e38] space-y-2"
                    >
                      <div className="flex items-center justify-between gap-1">
                        <div className="flex items-center gap-1 flex-1 min-w-0">
                          <select
                            value={edge.fromId}
                            onChange={(e) => {
                              const fromId = e.target.value;
                              mutateProject((draft) => {
                                const target = draft.anatomy.chunkConnections.find(
                                  (x) => x.id === edge.id,
                                );
                                if (target) target.fromId = fromId;
                                return draft;
                              });
                            }}
                            className="flex-1 min-w-0 h-6 px-1 rounded bg-[#101216] border border-[#2c303a] text-[11px] text-zinc-200"
                          >
                            {bodyChunks.map((c) => (
                              <option key={c.id} value={c.id}>
                                {c.label}
                              </option>
                            ))}
                          </select>
                          <span className="text-zinc-500 text-[10px]">↔</span>
                          <select
                            value={edge.toId}
                            onChange={(e) => {
                              const toId = e.target.value;
                              mutateProject((draft) => {
                                const target = draft.anatomy.chunkConnections.find(
                                  (x) => x.id === edge.id,
                                );
                                if (target) target.toId = toId;
                                return draft;
                              });
                            }}
                            className="flex-1 min-w-0 h-6 px-1 rounded bg-[#101216] border border-[#2c303a] text-[11px] text-zinc-200"
                          >
                            {bodyChunks.map((c) => (
                              <option key={c.id} value={c.id}>
                                {c.label}
                              </option>
                            ))}
                          </select>
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            mutateProject((draft) => {
                              draft.anatomy.chunkConnections =
                                draft.anatomy.chunkConnections.filter((x) => x.id !== edge.id);
                              return draft;
                            })
                          }
                          className="p-1 rounded text-zinc-500 hover:text-rose-300 cursor-pointer"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </div>

                      <div className="grid grid-cols-2 gap-2">
                        <div>
                          <label className="block text-[10px] text-zinc-500 mb-0.5">Type</label>
                          <select
                            value={edge.type}
                            onChange={(e) => {
                              const type = e.target.value as ChunkConnectionType;
                              mutateProject((draft) => {
                                const target = draft.anatomy.chunkConnections.find(
                                  (x) => x.id === edge.id,
                                );
                                if (target) target.type = type;
                                return draft;
                              });
                            }}
                            className="w-full h-6 px-1.5 rounded bg-[#101216] border border-[#2c303a] text-[11px] text-zinc-200"
                          >
                            {CHUNK_CONNECTION_TYPES.map((t) => (
                              <option key={t} value={t}>
                                {t}
                              </option>
                            ))}
                          </select>
                        </div>
                        <div>
                          <label className="block text-[10px] text-zinc-500 mb-0.5">
                            Distance (px)
                          </label>
                          <input
                            type="number"
                            min={2}
                            max={200}
                            value={edge.distance}
                            onChange={(e) => {
                              const distance = Math.max(2, parseFloat(e.target.value) || 2);
                              mutateProject((draft) => {
                                const target = draft.anatomy.chunkConnections.find(
                                  (x) => x.id === edge.id,
                                );
                                if (target) target.distance = distance;
                                return draft;
                              });
                            }}
                            className="w-full h-6 px-1.5 rounded bg-[#101216] border border-[#2c303a] text-[11px] font-mono text-zinc-200"
                          />
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </>
          )}

          {/* APPENDAGES TAB */}
          {leftTab === 'appendages' && (
            <>
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                  Appendages ({appendages.length})
                </span>
                <button
                  type="button"
                  onClick={handleAddAppendage}
                  className="h-6 px-2 rounded bg-cyan-500/18 hover:bg-cyan-500/28 border border-cyan-500/40 text-cyan-200 text-[10px] font-medium flex items-center gap-1 cursor-pointer"
                >
                  <Plus className="w-3 h-3" />
                  <span>Add Limb</span>
                </button>
              </div>

              <div className="space-y-1">
                {appendages.map((app) => {
                  const selected = activeAppendage?.id === app.id;
                  const anchor = bodyChunks.find((c) => c.id === app.anchorChunkId);
                  return (
                    <div
                      key={app.id}
                      onClick={() => setSelectedAppendageId(app.id)}
                      className={`px-2.5 py-1.5 rounded-md border flex items-center justify-between gap-2 cursor-pointer ${
                        selected
                          ? 'bg-cyan-500/14 border-cyan-400/50 text-zinc-100'
                          : 'bg-[#15171c] border-[#282c35] text-zinc-300 hover:border-[#393f4c]'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-medium capitalize truncate">
                          {app.type} {app.symmetrical ? '(Pair)' : ''}
                        </div>
                        <div className="text-[10px] font-mono text-zinc-500">
                          on {anchor?.label ?? app.anchorChunkId} · {app.segments}seg · {app.length}px
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          mutateProject((draft) => {
                            draft.anatomy.appendages = draft.anatomy.appendages.filter(
                              (a) => a.id !== app.id,
                            );
                            return draft;
                          });
                        }}
                        className="p-1 rounded text-zinc-500 hover:text-rose-300 cursor-pointer"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </div>
                  );
                })}
              </div>

              {activeAppendage && (
                <div className="p-2.5 rounded-lg bg-[#14161b] border border-[#2b2f39] space-y-2.5">
                  <div className="text-[10px] font-semibold uppercase tracking-wider text-cyan-300">
                    Selected Appendage
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="block text-[10px] text-zinc-400 mb-1">Type</label>
                      <select
                        value={activeAppendage.type}
                        onChange={(e) => {
                          const type = e.target.value as AppendageType;
                          mutateProject((draft) => {
                            const a = draft.anatomy.appendages.find(
                              (x) => x.id === activeAppendage.id,
                            );
                            if (a) a.type = type;
                            return draft;
                          });
                        }}
                        className="w-full h-7 px-1.5 rounded bg-[#101216] border border-[#2c303a] text-xs capitalize text-zinc-100"
                      >
                        {APPENDAGE_TYPES.map((t) => (
                          <option key={t} value={t}>
                            {t}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-[10px] text-zinc-400 mb-1">Anchor Chunk</label>
                      <select
                        value={activeAppendage.anchorChunkId}
                        onChange={(e) => {
                          const anchorChunkId = e.target.value;
                          mutateProject((draft) => {
                            const a = draft.anatomy.appendages.find(
                              (x) => x.id === activeAppendage.id,
                            );
                            if (a) a.anchorChunkId = anchorChunkId;
                            return draft;
                          });
                        }}
                        className="w-full h-7 px-1.5 rounded bg-[#101216] border border-[#2c303a] text-xs text-zinc-100"
                      >
                        {bodyChunks.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.label}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <div>
                    <div className="flex justify-between text-[10px] text-zinc-400 mb-1">
                      <span>Length</span>
                      <span className="font-mono text-zinc-200">{activeAppendage.length}px</span>
                    </div>
                    <input
                      type="range"
                      min={6}
                      max={140}
                      step={2}
                      value={activeAppendage.length}
                      onChange={(e) => {
                        const length = parseInt(e.target.value, 10);
                        mutateProject((draft) => {
                          const a = draft.anatomy.appendages.find(
                            (x) => x.id === activeAppendage.id,
                          );
                          if (a) a.length = length;
                          return draft;
                        });
                      }}
                      className="w-full studio-slider"
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <div className="flex justify-between text-[10px] text-zinc-400 mb-1">
                        <span>Width</span>
                        <span className="font-mono text-zinc-200">{activeAppendage.width}px</span>
                      </div>
                      <input
                        type="range"
                        min={1}
                        max={32}
                        step={1}
                        value={activeAppendage.width}
                        onChange={(e) => {
                          const width = parseInt(e.target.value, 10);
                          mutateProject((draft) => {
                            const a = draft.anatomy.appendages.find(
                              (x) => x.id === activeAppendage.id,
                            );
                            if (a) a.width = width;
                            return draft;
                          });
                        }}
                        className="w-full studio-slider amber"
                      />
                    </div>
                    <div>
                      <div className="flex justify-between text-[10px] text-zinc-400 mb-1">
                        <span>Segments</span>
                        <span className="font-mono text-zinc-200">{activeAppendage.segments}</span>
                      </div>
                      <input
                        type="range"
                        min={1}
                        max={12}
                        step={1}
                        value={activeAppendage.segments}
                        onChange={(e) => {
                          const segments = parseInt(e.target.value, 10);
                          mutateProject((draft) => {
                            const a = draft.anatomy.appendages.find(
                              (x) => x.id === activeAppendage.id,
                            );
                            if (a) a.segments = segments;
                            return draft;
                          });
                        }}
                        className="w-full studio-slider"
                      />
                    </div>
                  </div>

                  <div>
                    <div className="flex justify-between text-[10px] text-zinc-400 mb-1">
                      <span>Angle</span>
                      <span className="font-mono text-zinc-200">{activeAppendage.angle}°</span>
                    </div>
                    <input
                      type="range"
                      min={-180}
                      max={180}
                      step={5}
                      value={activeAppendage.angle}
                      onChange={(e) => {
                        const angle = parseInt(e.target.value, 10);
                        mutateProject((draft) => {
                          const a = draft.anatomy.appendages.find(
                            (x) => x.id === activeAppendage.id,
                          );
                          if (a) a.angle = angle;
                          return draft;
                        });
                      }}
                      className="w-full studio-slider"
                    />
                  </div>

                  <label className="flex items-center justify-between text-xs text-zinc-300 cursor-pointer pt-1">
                    <span>Symmetrical Pair</span>
                    <input
                      type="checkbox"
                      checked={activeAppendage.symmetrical}
                      onChange={(e) => {
                        const symmetrical = e.target.checked;
                        mutateProject((draft) => {
                          const a = draft.anatomy.appendages.find(
                            (x) => x.id === activeAppendage.id,
                          );
                          if (a) a.symmetrical = symmetrical;
                          return draft;
                        });
                      }}
                      className="accent-cyan-400 w-4 h-4 cursor-pointer"
                    />
                  </label>
                </div>
              )}
            </>
          )}
        </div>
      </section>

      {/* Center Pane: Interactive HTML5 Anatomy Canvas */}
      <AnatomyCanvas onOpenRender={() => setActiveTab('render')} />

      {/* Right Pane: Palette & Markings / Sprites & Icon Switcher */}
      <aside className="w-80 shrink-0 bg-[#1b1d22] border-l border-[#2e3138] flex flex-col min-h-0">
        <div className="p-2 border-b border-[#2e3138] grid grid-cols-2 gap-1">
          <button
            type="button"
            onClick={() => setRightTab('palette')}
            className={`py-1.5 rounded text-[11px] font-medium flex items-center justify-center gap-1.5 cursor-pointer ${
              rightTab === 'palette'
                ? 'bg-cyan-500/18 text-cyan-200 border border-cyan-500/40'
                : 'bg-[#15171b] text-zinc-400 hover:text-zinc-200 border border-transparent'
            }`}
          >
            <Palette className="w-3.5 h-3.5" />
            <span>Palette &amp; Room</span>
          </button>
          <button
            type="button"
            onClick={() => setRightTab('sprites')}
            className={`py-1.5 rounded text-[11px] font-medium flex items-center justify-center gap-1.5 cursor-pointer ${
              rightTab === 'sprites'
                ? 'bg-cyan-500/18 text-cyan-200 border border-cyan-500/40'
                : 'bg-[#15171b] text-zinc-400 hover:text-zinc-200 border border-transparent'
            }`}
          >
            <ImageIcon className="w-3.5 h-3.5" />
            <span>Icon &amp; Sprites</span>
          </button>
        </div>

        <div className="flex-1 min-h-0">
          {rightTab === 'palette' ? <PaletteMarkingsPanel /> : <SpriteIconEditor />}
        </div>
      </aside>
    </div>
  );
}
