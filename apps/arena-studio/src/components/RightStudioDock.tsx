import { useState } from 'react';
import {
  BookOpen,
  History,
  Layers,
  PanelRightClose,
  PanelRightOpen,
  SlidersHorizontal,
} from 'lucide-react';
import { useUIStore, type RightPanelTab } from '@/store/useUIStore';
import { LayersPanel } from './LayersPanel';
import { InspectorPanel } from './InspectorPanel';
import { CatalogPanel } from './CatalogPanel';
import { HistorySnapshotsPanel } from './HistorySnapshotsPanel';

const RIGHT_TABS: Array<{ id: RightPanelTab; label: string; icon: typeof Layers }> = [
  { id: 'layers', label: 'Layers', icon: Layers },
  { id: 'inspector', label: 'Inspect', icon: SlidersHorizontal },
  { id: 'catalog', label: 'Catalog', icon: BookOpen },
  { id: 'history', label: 'History', icon: History },
];

export function RightStudioDock() {
  const [collapsed, setCollapsed] = useState(false);
  const rightTab = useUIStore((s) => s.rightTab);
  const setRightTab = useUIStore((s) => s.setRightTab);

  if (collapsed) {
    return (
      <aside className="w-10 bg-[#1f2126] border-l border-zinc-800 flex flex-col items-center py-2 gap-2 shrink-0">
        <button
          type="button"
          onClick={() => setCollapsed(false)}
          title="Expand Studio Dock"
          className="w-7 h-7 rounded bg-[#272a30] hover:bg-[#32363f] text-zinc-300 flex items-center justify-center cursor-pointer"
        >
          <PanelRightOpen className="w-4 h-4" />
        </button>
        <div className="w-5 h-px bg-zinc-800" />
        {RIGHT_TABS.map((t) => {
          const Icon = t.icon;
          const active = rightTab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => {
                setRightTab(t.id);
                setCollapsed(false);
              }}
              title={t.label}
              className={`w-7 h-7 rounded flex items-center justify-center cursor-pointer ${
                active
                  ? 'bg-cyan-500/20 text-cyan-300 ring-1 ring-cyan-500/50'
                  : 'text-zinc-400 hover:bg-[#272a30] hover:text-zinc-100'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
            </button>
          );
        })}
      </aside>
    );
  }

  return (
    <aside className="w-[300px] bg-[#1f2126] border-l border-zinc-800 flex flex-col min-h-0 shrink-0">
      {/* Dock Tab Bar */}
      <div className="h-9 border-b border-zinc-800 px-1.5 flex items-center justify-between gap-1.5 shrink-0 bg-[#1b1d22]">
        <div className="flex items-center gap-0.5 flex-1 min-w-0 overflow-hidden">
          {RIGHT_TABS.map((tab) => {
            const Icon = tab.icon;
            const active = rightTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setRightTab(tab.id)}
                className={`flex-1 min-w-0 h-7 px-1 rounded text-[11px] font-medium flex items-center justify-center gap-1 transition-colors cursor-pointer ${
                  active
                    ? 'bg-[#2a2e37] text-cyan-300 ring-1 ring-cyan-500/35'
                    : 'text-zinc-400 hover:text-zinc-200 hover:bg-[#252830]'
                }`}
              >
                <Icon className="w-3 h-3 shrink-0" />
                <span className="truncate">{tab.label}</span>
              </button>
            );
          })}
        </div>
        <button
          type="button"
          onClick={() => setCollapsed(true)}
          title="Collapse Studio Dock"
          className="w-6 h-7 rounded flex items-center justify-center text-zinc-500 hover:text-zinc-200 hover:bg-[#272a30] shrink-0 cursor-pointer"
        >
          <PanelRightClose className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* Active Panel Content */}
      <div className="flex-1 min-h-0 overflow-hidden flex flex-col">
        {rightTab === 'layers' && <LayersPanel />}
        {rightTab === 'inspector' && <InspectorPanel />}
        {rightTab === 'catalog' && <CatalogPanel />}
        {rightTab === 'history' && <HistorySnapshotsPanel />}
      </div>
    </aside>
  );
}
