import { useEffect, useRef, useState } from 'react';
import {
  Check,
  ChevronDown,
  FolderOpen,
  FolderPlus,
  Layers,
  Loader2,
  Palette,
  PenTool,
  Play,
  Redo2,
  Rocket,
  Save,
  Undo2,
} from 'lucide-react';
import { useArenaStore } from '@/store/useArenaStore';
import { useUIStore, type StudioViewMode } from '@/store/useUIStore';
import {
  clearMarqueeSelection,
  copyMarqueeSelection,
  fillMarqueeSelection,
  flipMarqueeSelection,
  pasteClipboardAt,
} from '@/tools/clipboardHelpers';

type MenuKey = 'file' | 'edit' | 'view' | 'arena' | 'help' | 'projects' | null;

interface MenuItemDef {
  label: string;
  shortcut?: string;
  disabled?: boolean;
  checked?: boolean;
  onClick: () => void;
  dividerBefore?: boolean;
}

export function TopMenuBar() {
  const [openMenu, setOpenMenu] = useState<MenuKey>(null);
  const barRef = useRef<HTMLDivElement>(null);

  const mode = useUIStore((s) => s.mode);
  const setMode = useUIStore((s) => s.setMode);
  const gridVisible = useUIStore((s) => s.gridVisible);
  const rulersVisible = useUIStore((s) => s.rulersVisible);
  const onionSkin = useUIStore((s) => s.onionSkin);
  const showNodeGraph = useUIStore((s) => s.showNodeGraph);
  const marquee = useUIStore((s) => s.marquee);
  const clipboard = useUIStore((s) => s.clipboard);
  const toggleGrid = useUIStore((s) => s.toggleGrid);
  const toggleRulers = useUIStore((s) => s.toggleRulers);
  const toggleOnionSkin = useUIStore((s) => s.toggleOnionSkin);
  const toggleNodeGraph = useUIStore((s) => s.toggleNodeGraph);
  const resetLayers = useUIStore((s) => s.resetLayers);
  const requestFit = useUIStore((s) => s.requestFit);
  const setZoom = useUIStore((s) => s.setZoom);
  const clearSelection = useUIStore((s) => s.clearSelection);
  const setNewArenaModalOpen = useUIStore((s) => s.setNewArenaModalOpen);
  const setResizeModalOpen = useUIStore((s) => s.setResizeModalOpen);
  const setShortcutsModalOpen = useUIStore((s) => s.setShortcutsModalOpen);

  const room = useArenaStore((s) => s.room);
  const projects = useArenaStore((s) => s.projects);
  const studioState = useArenaStore((s) => s.studioState);
  const dirty = useArenaStore((s) => s.dirty);
  const saving = useArenaStore((s) => s.saving);
  const canUndo = useArenaStore((s) => s.canUndo);
  const canRedo = useArenaStore((s) => s.canRedo);
  const renderStatus = useArenaStore((s) => s.renderStatus);

  const undo = useArenaStore((s) => s.undo);
  const redo = useArenaStore((s) => s.redo);
  const saveRoom = useArenaStore((s) => s.saveRoom);
  const createSnapshot = useArenaStore((s) => s.createSnapshot);
  const openProject = useArenaStore((s) => s.openProject);
  const applyPatch = useArenaStore((s) => s.applyPatch);
  const startRender = useArenaStore((s) => s.startRender);
  const sendBridgeCommand = useArenaStore((s) => s.sendBridgeCommand);
  const refreshLintAndPlaytest = useArenaStore((s) => s.refreshLintAndPlaytest);
  const showToast = useArenaStore((s) => s.showToast);

  useEffect(() => {
    if (!openMenu) return;
    const onPointerDown = (e: MouseEvent) => {
      if (barRef.current && !barRef.current.contains(e.target as Node)) {
        setOpenMenu(null);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpenMenu(null);
    };
    window.addEventListener('mousedown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('mousedown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [openMenu]);

  const runAction = (fn: () => void | Promise<unknown>) => {
    setOpenMenu(null);
    void fn();
  };

  const fileItems: MenuItemDef[] = [
    {
      label: 'New Arena Project…',
      shortcut: 'Ctrl+N',
      onClick: () => runAction(() => setNewArenaModalOpen(true)),
    },
    {
      label: 'Save Arena',
      shortcut: 'Ctrl+S',
      disabled: !room || saving,
      onClick: () => runAction(() => saveRoom()),
    },
    {
      label: 'Create Backup Snapshot',
      disabled: !room || saving,
      onClick: () =>
        runAction(() =>
          createSnapshot(`manual-${new Date().toISOString().slice(11, 19).replace(/:/g, '')}`)
        ),
    },
    {
      label: 'Resize Arena Canvas…',
      dividerBefore: true,
      disabled: !room,
      onClick: () => runAction(() => setResizeModalOpen(true)),
    },
  ];

  const editItems: MenuItemDef[] = [
    {
      label: 'Undo',
      shortcut: 'Ctrl+Z',
      disabled: !canUndo,
      onClick: () => runAction(() => undo()),
    },
    {
      label: 'Redo',
      shortcut: 'Ctrl+Y',
      disabled: !canRedo,
      onClick: () => runAction(() => redo()),
    },
    {
      label: 'Copy Selection',
      shortcut: 'Ctrl+C',
      dividerBefore: true,
      disabled: !marquee,
      onClick: () =>
        runAction(() => {
          const count = copyMarqueeSelection();
          showToast(count > 0 ? `Copied ${count} cell(s)` : 'Nothing selected to copy', 'info');
        }),
    },
    {
      label: 'Paste Clipboard',
      shortcut: 'Ctrl+V',
      disabled: !clipboard || clipboard.length === 0,
      onClick: () => runAction(() => pasteClipboardAt()),
    },
    {
      label: 'Fill Selection',
      disabled: !marquee,
      onClick: () => runAction(() => fillMarqueeSelection()),
    },
    {
      label: 'Clear Selection',
      shortcut: 'Del',
      disabled: !marquee,
      onClick: () => runAction(() => clearMarqueeSelection()),
    },
    {
      label: 'Flip Selection Horizontal',
      dividerBefore: true,
      disabled: !marquee,
      onClick: () => runAction(() => flipMarqueeSelection('h')),
    },
    {
      label: 'Flip Selection Vertical',
      disabled: !marquee,
      onClick: () => runAction(() => flipMarqueeSelection('v')),
    },
    {
      label: 'Deselect All',
      shortcut: 'Esc',
      dividerBefore: true,
      onClick: () => runAction(() => clearSelection()),
    },
  ];

  const viewItems: MenuItemDef[] = [
    {
      label: 'Fit Arena to Screen',
      shortcut: 'Ctrl+0',
      onClick: () => runAction(() => requestFit()),
    },
    {
      label: 'Zoom 100% (16px/tile)',
      shortcut: 'Ctrl+1',
      onClick: () => runAction(() => setZoom(16)),
    },
    {
      label: 'Zoom 200% (32px/tile)',
      onClick: () => runAction(() => setZoom(32)),
    },
    {
      label: 'Show Tile Grid',
      shortcut: "Ctrl+'",
      dividerBefore: true,
      checked: gridVisible,
      onClick: () => runAction(() => toggleGrid()),
    },
    {
      label: 'Show Rulers',
      checked: rulersVisible,
      onClick: () => runAction(() => toggleRulers()),
    },
    {
      label: 'Onion Skin Inactive Layers',
      checked: onionSkin,
      onClick: () => runAction(() => toggleOnionSkin()),
    },
    {
      label: 'Show Shortcut & Den Node Graph',
      checked: showNodeGraph,
      onClick: () => runAction(() => toggleNodeGraph()),
    },
    {
      label: 'Reset Layer Visibility & Opacity',
      dividerBefore: true,
      onClick: () => runAction(() => resetLayers()),
    },
  ];

  const arenaItems: MenuItemDef[] = [
    {
      label: 'Auto-Tile Cameras',
      disabled: !room,
      onClick: () =>
        runAction(() => applyPatch([{ op: 'auto_tile_cameras' }], 'Auto-Tile Cameras')),
    },
    {
      label: 'Organic Sculpt: Erode Blocky Edges',
      dividerBefore: true,
      disabled: !room,
      onClick: () =>
        runAction(() =>
          applyPatch(
            [{ op: 'erode_edges', layers: [1, 2], strength: 0.45, autoSlopes: true }],
            'Erode Blocky Edges'
          )
        ),
    },
    {
      label: 'Organic Sculpt: Backdrop Framing (Arches)',
      disabled: !room,
      onClick: () =>
        runAction(() =>
          applyPatch(
            [{ op: 'backdrop_framing', style: 'arches', layer: 3, spacing: 14 }],
            'Backdrop Framing Arches'
          )
        ),
    },
    {
      label: 'Organic Sculpt: Auto-Dress Edges',
      disabled: !room,
      onClick: () =>
        runAction(() =>
          applyPatch(
            [{ op: 'auto_dress_edges', layers: [1, 2] }],
            'Auto-Dress Edges'
          )
        ),
    },
    {
      label: 'Run Lint & Slugcat Playtest',
      dividerBefore: true,
      disabled: !room,
      onClick: () =>
        runAction(async () => {
          await refreshLintAndPlaytest();
          showToast('Lint & Playtest refreshed', 'success');
        }),
    },
    {
      label: 'Open in Rained GUI Bridge',
      dividerBefore: true,
      disabled: !room,
      onClick: () => runAction(() => sendBridgeCommand({ action: 'launch' })),
    },
    {
      label: 'Push Current Arena to Rained GUI',
      disabled: !room,
      onClick: () => runAction(() => sendBridgeCommand({ action: 'open' })),
    },
  ];

  const helpItems: MenuItemDef[] = [
    {
      label: 'Keyboard Shortcuts',
      shortcut: '?',
      onClick: () => runAction(() => setShortcutsModalOpen(true)),
    },
  ];

  const menuDefs: Array<{ key: Exclude<MenuKey, null | 'projects'>; label: string; items: MenuItemDef[] }> = [
    { key: 'file', label: 'File', items: fileItems },
    { key: 'edit', label: 'Edit', items: editItems },
    { key: 'view', label: 'View', items: viewItems },
    { key: 'arena', label: 'Arena', items: arenaItems },
    { key: 'help', label: 'Help', items: helpItems },
  ];

  const modeTabs: Array<{ id: StudioViewMode; label: string; icon: typeof PenTool }> = [
    { id: 'editor', label: 'Editor', icon: PenTool },
    { id: 'preview', label: 'Preview & Palette LUT', icon: Palette },
    { id: 'deploy', label: 'QA & Deploy', icon: Rocket },
  ];

  const isRendering = renderStatus.state === 'rendering';

  return (
    <header
      ref={barRef}
      className="h-10 bg-[#1b1d22] border-b border-zinc-800 px-2.5 flex items-center justify-between gap-2 shrink-0 z-40"
    >
      {/* Left: Brand + Photoshop Menus + Project Selector */}
      <div className="flex items-center gap-1.5 min-w-0">
        {/* Studio Brand Badge */}
        <div
          className="flex items-center gap-1.5 pr-2 mr-1 border-r border-zinc-800 shrink-0"
          title="Rain World Arena Studio (v1.11.8 / Watcher Compatible)"
        >
          <div className="w-5 h-5 rounded bg-gradient-to-br from-cyan-400 to-amber-500 flex items-center justify-center text-[10px] font-black text-zinc-950 shadow-sm">
            RW
          </div>
          <span className="text-[11px] font-bold tracking-wide text-zinc-100 hidden xl:inline">
            ARENA STUDIO
          </span>
        </div>

        {/* Classic Menu Bar */}
        <nav className="flex items-center gap-0.5 shrink-0">
          {menuDefs.map((menu) => {
            const isOpen = openMenu === menu.key;
            return (
              <div key={menu.key} className="relative">
                <button
                  type="button"
                  onClick={() => setOpenMenu(isOpen ? null : menu.key)}
                  onMouseEnter={() => {
                    if (openMenu && openMenu !== 'projects') setOpenMenu(menu.key);
                  }}
                  className={`px-2 py-1 rounded text-xs transition-colors cursor-pointer ${
                    isOpen
                      ? 'bg-[#2e323c] text-white'
                      : 'text-zinc-300 hover:bg-[#272a30] hover:text-white'
                  }`}
                >
                  {menu.label}
                </button>

                {isOpen && (
                  <div className="absolute left-0 top-full mt-1 w-60 bg-[#22252b] border border-zinc-700/90 rounded-md shadow-2xl py-1 z-50">
                    {menu.items.map((item) => (
                      <div key={item.label}>
                        {item.dividerBefore && <div className="my-1 border-t border-zinc-800" />}
                        <button
                          type="button"
                          disabled={item.disabled}
                          onClick={item.onClick}
                          className="w-full px-3 py-1.5 text-left text-xs flex items-center justify-between gap-2 text-zinc-200 hover:bg-cyan-500/15 hover:text-cyan-200 disabled:opacity-40 disabled:pointer-events-none transition-colors cursor-pointer"
                        >
                          <span className="flex items-center gap-2 truncate">
                            <span className="w-3.5 inline-flex items-center justify-center">
                              {item.checked && <Check className="w-3 h-3 text-cyan-400" />}
                            </span>
                            <span className="truncate">{item.label}</span>
                          </span>
                          {item.shortcut && (
                            <span className="text-[10px] font-mono text-zinc-500 shrink-0">
                              {item.shortcut}
                            </span>
                          )}
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </nav>

        {/* Project Selector Dropdown */}
        <div className="relative ml-1 pl-2 border-l border-zinc-800 min-w-0">
          <button
            type="button"
            onClick={() => setOpenMenu(openMenu === 'projects' ? null : 'projects')}
            className="h-7 max-w-[210px] px-2 rounded bg-[#272a30] hover:bg-[#30343c] border border-zinc-700/80 flex items-center gap-1.5 text-xs text-zinc-200 transition-colors cursor-pointer"
            title={room?.filePath ?? 'Select Arena project'}
          >
            <FolderOpen className="w-3.5 h-3.5 text-amber-400 shrink-0" />
            <span className="truncate font-mono text-[11px]">
              {room ? room.name : 'Select Arena…'}
            </span>
            {dirty && (
              <span
                className="w-1.5 h-1.5 rounded-full bg-amber-400 shrink-0"
                title="Unsaved changes"
              />
            )}
            <ChevronDown className="w-3 h-3 text-zinc-400 shrink-0" />
          </button>

          {openMenu === 'projects' && (
            <div className="absolute left-2 top-full mt-1 w-72 bg-[#22252b] border border-zinc-700/90 rounded-md shadow-2xl py-1 z-50">
              <div className="px-3 py-1 text-[10px] font-semibold uppercase tracking-wider text-zinc-500 flex items-center justify-between">
                <span>Arena Projects ({projects.length})</span>
                <button
                  type="button"
                  onClick={() => runAction(() => setNewArenaModalOpen(true))}
                  className="text-cyan-400 hover:text-cyan-300 inline-flex items-center gap-1 normal-case font-medium cursor-pointer"
                >
                  <FolderPlus className="w-3 h-3" />
                  New
                </button>
              </div>
              <div className="max-h-64 overflow-y-auto">
                {projects.length === 0 ? (
                  <div className="px-3 py-3 text-xs text-zinc-500 text-center">
                    No arena projects discovered yet.
                  </div>
                ) : (
                  projects.map((p) => {
                    const active =
                      (p.roomPath && p.roomPath === room?.filePath) ||
                      p.projectDir === studioState?.server.projectDir;
                    return (
                      <button
                        key={`${p.projectDir}:${p.roomPath ?? p.slug}`}
                        type="button"
                        onClick={() =>
                          runAction(() =>
                            openProject(
                              p.roomPath ? { roomPath: p.roomPath } : { projectDir: p.projectDir }
                            )
                          )
                        }
                        className={`w-full px-3 py-1.5 text-left flex items-center justify-between gap-2 text-xs transition-colors cursor-pointer ${
                          active
                            ? 'bg-cyan-500/15 text-cyan-200'
                            : 'text-zinc-200 hover:bg-[#2c3038]'
                        }`}
                      >
                        <div className="min-w-0">
                          <div className="truncate font-medium">{p.name}</div>
                          <div className="truncate text-[10px] font-mono text-zinc-500">
                            {p.arenaName ?? p.slug}
                          </div>
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          {p.hasRenderedScreens && (
                            <span className="px-1 py-0.5 rounded bg-emerald-500/15 text-emerald-300 text-[9px] font-mono">
                              PNG
                            </span>
                          )}
                          {active && <Check className="w-3.5 h-3.5 text-cyan-400" />}
                        </div>
                      </button>
                    );
                  })
                )}
              </div>
              <div className="border-t border-zinc-800 mt-1 pt-1">
                <button
                  type="button"
                  onClick={() => runAction(() => setNewArenaModalOpen(true))}
                  className="w-full px-3 py-1.5 text-left text-xs text-cyan-300 hover:bg-cyan-500/15 flex items-center gap-2 cursor-pointer"
                >
                  <FolderPlus className="w-3.5 h-3.5" />
                  Create New Arena Project…
                </button>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Center: 3-Mode Studio Switcher */}
      <div className="flex items-center bg-[#141518] border border-zinc-800 rounded-md p-0.5 shrink-0">
        {modeTabs.map((tab) => {
          const Icon = tab.icon;
          const active = mode === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setMode(tab.id)}
              className={`px-2.5 py-1 rounded text-xs font-medium flex items-center gap-1.5 transition-all cursor-pointer ${
                active
                  ? 'bg-[#2a2e37] text-cyan-300 shadow-sm ring-1 ring-cyan-500/30'
                  : 'text-zinc-400 hover:text-zinc-200 hover:bg-[#20232a]'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* Right: Undo/Redo, Save, Render Drizzle */}
      <div className="flex items-center gap-1.5 shrink-0">
        <div className="flex items-center bg-[#272a30] border border-zinc-700/70 rounded overflow-hidden">
          <button
            type="button"
            disabled={!canUndo}
            onClick={() => void undo()}
            title="Undo (Ctrl+Z)"
            className="h-7 w-7 flex items-center justify-center text-zinc-200 hover:bg-[#32363f] disabled:opacity-35 disabled:pointer-events-none cursor-pointer"
          >
            <Undo2 className="w-3.5 h-3.5" />
          </button>
          <div className="w-px h-4 bg-zinc-700/80" />
          <button
            type="button"
            disabled={!canRedo}
            onClick={() => void redo()}
            title="Redo (Ctrl+Y / Ctrl+Shift+Z)"
            className="h-7 w-7 flex items-center justify-center text-zinc-200 hover:bg-[#32363f] disabled:opacity-35 disabled:pointer-events-none cursor-pointer"
          >
            <Redo2 className="w-3.5 h-3.5" />
          </button>
        </div>

        <button
          type="button"
          disabled={!room || saving}
          onClick={() => void saveRoom()}
          title="Save Arena to disk (Ctrl+S)"
          className={`h-7 px-2.5 rounded text-xs font-medium flex items-center gap-1.5 border transition-colors cursor-pointer disabled:opacity-40 disabled:pointer-events-none ${
            dirty
              ? 'bg-amber-500/15 border-amber-500/50 text-amber-200 hover:bg-amber-500/25'
              : 'bg-[#272a30] border-zinc-700/80 text-zinc-200 hover:bg-[#30343c]'
          }`}
        >
          {saving ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin text-amber-400" />
          ) : (
            <Save className="w-3.5 h-3.5" />
          )}
          <span className="hidden md:inline">{dirty ? 'Save*' : 'Saved'}</span>
        </button>

        <button
          type="button"
          disabled={!room || isRendering}
          onClick={() => void startRender()}
          title="Render Arena screens with official Drizzle renderer"
          className="h-7 px-2.5 rounded text-xs font-semibold flex items-center gap-1.5 bg-cyan-500 hover:bg-cyan-400 text-zinc-950 transition-colors cursor-pointer disabled:opacity-50 disabled:pointer-events-none"
        >
          {isRendering ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin" />
          ) : (
            <Play className="w-3 h-3 fill-current" />
          )}
          <span className="hidden lg:inline">
            {isRendering
              ? `${Math.round(renderStatus.percent ?? 0)}%${
                  (renderStatus.totalCameras ?? 0) > 0
                    ? ` (${Math.min(renderStatus.completedCameras ?? 0, renderStatus.totalCameras ?? 0)}/${renderStatus.totalCameras})`
                    : ''
                }`
              : 'Render Drizzle'}
          </span>
        </button>

        {room && (
          <button
            type="button"
            onClick={() => {
              useUIStore.getState().setRightTab('layers');
              if (mode !== 'editor') setMode('editor');
            }}
            title={`Active work layer: L${useUIStore.getState().activeLayer}`}
            className="hidden 2xl:flex h-7 px-2 rounded bg-[#272a30] border border-zinc-700/80 items-center gap-1 text-[11px] font-mono text-zinc-300 hover:text-cyan-300 cursor-pointer"
          >
            <Layers className="w-3 h-3 text-cyan-400" />
            <span>L{useUIStore.getState().activeLayer}</span>
          </button>
        )}
      </div>
    </header>
  );
}
