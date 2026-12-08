import { useMemo } from 'react';
import { Contrast, Palette, Sparkles } from 'lucide-react';
import { ENVIRONMENT_PALETTE_THEMES, PALETTE_PATTERNS } from '@shared/constants';
import type { CreaturePalette, PalettePattern } from '@shared/types';
import { useStudioStore } from '../../store/useStudioStore';

const SWATCH_PRESETS: readonly {
  name: string;
  bodyColor: string;
  accentColor: string;
  eyeColor: string;
  effectColor: string;
  pattern: PalettePattern;
}[] = [
  {
    name: 'Gilded Obsidian',
    bodyColor: '#1d1c24',
    accentColor: '#f5b841',
    eyeColor: '#fff2a6',
    effectColor: '#ff9d2e',
    pattern: 'striped',
  },
  {
    name: 'Aether Biolume',
    bodyColor: '#1b2038',
    accentColor: '#38e8ff',
    eyeColor: '#e9d5ff',
    effectColor: '#a855f7',
    pattern: 'bioluminescent',
  },
  {
    name: 'Crimson Apex',
    bodyColor: '#1a1114',
    accentColor: '#ef4444',
    eyeColor: '#fef08a',
    effectColor: '#f97316',
    pattern: 'spotted',
  },
  {
    name: 'Outskirts Moss',
    bodyColor: '#1f2b24',
    accentColor: '#4ade80',
    eyeColor: '#ecfccb',
    effectColor: '#2dd4bf',
    pattern: 'gradient',
  },
];

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  const r = parseInt(clean.slice(0, 2), 16) || 0;
  const g = parseInt(clean.slice(2, 4), 16) || 0;
  const b = parseInt(clean.slice(4, 6), 16) || 0;
  return [r, g, b];
}

function relativeLuminance(hex: string): number {
  const [r, g, b] = hexToRgb(hex).map((v) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrastRatio(hexA: string, hexB: string): number {
  const l1 = relativeLuminance(hexA);
  const l2 = relativeLuminance(hexB);
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return (lighter + 0.05) / (darker + 0.05);
}

interface ColorFieldProps {
  label: string;
  value: string;
  onChange: (hex: string) => void;
}

function ColorField({ label, value, onChange }: ColorFieldProps) {
  return (
    <div className="flex items-center justify-between gap-2 bg-[#16181d] border border-[#2a2e37] rounded-md px-2.5 py-1.5">
      <span className="text-[11px] text-zinc-300">{label}</span>
      <div className="flex items-center gap-1.5">
        <input
          type="color"
          value={value.slice(0, 7)}
          onChange={(e) => onChange(e.target.value)}
          className="w-6 h-5 rounded border border-zinc-700 bg-transparent cursor-pointer"
        />
        <input
          type="text"
          value={value}
          onChange={(e) => {
            const v = e.target.value.trim();
            if (/^#[0-9a-fA-F]{6}$/.test(v)) onChange(v);
          }}
          className="w-18 bg-[#101216] border border-[#2d313b] rounded px-1.5 py-0.5 text-[11px] font-mono text-zinc-200 uppercase outline-none focus:border-cyan-400/60"
        />
      </div>
    </div>
  );
}

export function PaletteMarkingsPanel() {
  const activeProject = useStudioStore((s) => s.activeProject);
  const mutateProject = useStudioStore((s) => s.mutateProject);

  const palette = activeProject?.anatomy.palette;

  const activeTheme = useMemo(() => {
    const idx = palette?.previewPaletteIndex ?? 0;
    return (
      ENVIRONMENT_PALETTE_THEMES.find((t) => t.paletteIndex === idx) ??
      ENVIRONMENT_PALETTE_THEMES[0]
    );
  }, [palette?.previewPaletteIndex]);

  if (!activeProject || !palette) return null;

  const updatePalette = (patch: Partial<CreaturePalette>) => {
    mutateProject((draft) => {
      draft.anatomy.palette = {
        ...draft.anatomy.palette,
        ...patch,
      };
      return draft;
    });
  };

  const bodyContrast = contrastRatio(palette.bodyColor, activeTheme.skyBottom);
  const accentContrast = contrastRatio(palette.accentColor, activeTheme.midgroundTint);

  const readabilityLabel =
    Math.max(bodyContrast, accentContrast) >= 4.5
      ? { text: 'Crisp Silhouette', cls: 'text-emerald-300 bg-emerald-500/15 border-emerald-500/35' }
      : Math.max(bodyContrast, accentContrast) >= 2.8
        ? { text: 'Balanced Camo', cls: 'text-amber-300 bg-amber-500/15 border-amber-500/35' }
        : { text: 'Low Visibility', cls: 'text-rose-300 bg-rose-500/15 border-rose-500/35' };

  return (
    <div className="p-3 space-y-4 overflow-y-auto h-full">
      {/* Core Colors */}
      <section className="space-y-2">
        <div className="flex items-center justify-between">
          <h3 className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400 flex items-center gap-1.5">
            <Palette className="w-3.5 h-3.5 text-cyan-400" />
            <span>Creature Pigments</span>
          </h3>
        </div>
        <div className="space-y-1.5">
          <ColorField
            label="Body Base"
            value={palette.bodyColor}
            onChange={(bodyColor) => updatePalette({ bodyColor })}
          />
          <ColorField
            label="Accent / Markings"
            value={palette.accentColor}
            onChange={(accentColor) => updatePalette({ accentColor })}
          />
          <ColorField
            label="Eye / Core"
            value={palette.eyeColor}
            onChange={(eyeColor) => updatePalette({ eyeColor })}
          />
          <ColorField
            label="Effect / Glow"
            value={palette.effectColor}
            onChange={(effectColor) => updatePalette({ effectColor })}
          />
        </div>

        {/* Quick Pigment Swatches */}
        <div className="grid grid-cols-2 gap-1.5 pt-1">
          {SWATCH_PRESETS.map((preset) => (
            <button
              key={preset.name}
              type="button"
              onClick={() =>
                updatePalette({
                  bodyColor: preset.bodyColor,
                  accentColor: preset.accentColor,
                  eyeColor: preset.eyeColor,
                  effectColor: preset.effectColor,
                  pattern: preset.pattern,
                })
              }
              className="px-2 py-1.5 rounded bg-[#16181d] hover:bg-[#22262f] border border-[#2a2e37] flex items-center gap-1.5 text-left cursor-pointer transition-colors"
            >
              <span className="flex -space-x-1 shrink-0">
                <span
                  className="w-3 h-3 rounded-full border border-black/60"
                  style={{ backgroundColor: preset.bodyColor }}
                />
                <span
                  className="w-3 h-3 rounded-full border border-black/60"
                  style={{ backgroundColor: preset.accentColor }}
                />
              </span>
              <span className="text-[10px] text-zinc-300 truncate">{preset.name}</span>
            </button>
          ))}
        </div>
      </section>

      {/* Markings Pattern */}
      <section className="space-y-2">
        <h3 className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400 flex items-center gap-1.5">
          <Sparkles className="w-3.5 h-3.5 text-amber-400" />
          <span>Markings Pattern</span>
        </h3>
        <div className="grid grid-cols-2 gap-1.5">
          {PALETTE_PATTERNS.map((pat) => {
            const active = palette.pattern === pat;
            return (
              <button
                key={pat}
                type="button"
                onClick={() => updatePalette({ pattern: pat })}
                className={`px-2.5 py-1.5 rounded-md border text-[11px] font-medium capitalize text-left transition-colors cursor-pointer ${
                  active
                    ? 'bg-cyan-500/18 border-cyan-400/55 text-cyan-100'
                    : 'bg-[#16181d] border-[#2a2e37] text-zinc-400 hover:text-zinc-200 hover:border-[#3a3f4b]'
                }`}
              >
                {pat}
              </button>
            );
          })}
        </div>
      </section>

      {/* Rain World Environment Palette Preview */}
      <section className="space-y-2">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400 flex items-center gap-1.5">
            <Contrast className="w-3.5 h-3.5 text-violet-400" />
            <span>Room Palette Test</span>
          </h3>
          <span className={`text-[10px] font-medium px-1.5 py-0.5 rounded border ${readabilityLabel.cls}`}>
            {readabilityLabel.text}
          </span>
        </div>

        {/* Contrast Readout */}
        <div className="grid grid-cols-2 gap-1.5 p-2 rounded-md bg-[#14161a] border border-[#2a2e37] text-[10px] font-mono">
          <div>
            <div className="text-zinc-500">Body vs Sky</div>
            <div className="text-zinc-200 tabular-nums">{bodyContrast.toFixed(2)}:1</div>
          </div>
          <div>
            <div className="text-zinc-500">Accent vs Mid</div>
            <div className="text-zinc-200 tabular-nums">{accentContrast.toFixed(2)}:1</div>
          </div>
        </div>

        {/* 7 Rain World Region Themes */}
        <div className="space-y-1">
          {ENVIRONMENT_PALETTE_THEMES.map((theme) => {
            const selected = theme.paletteIndex === activeTheme.paletteIndex;
            return (
              <button
                key={theme.id}
                type="button"
                onClick={() => updatePalette({ previewPaletteIndex: theme.paletteIndex })}
                className={`w-full px-2.5 py-1.5 rounded-md border flex items-center justify-between gap-2 text-left transition-colors cursor-pointer ${
                  selected
                    ? 'bg-cyan-500/14 border-cyan-400/50 text-cyan-100'
                    : 'bg-[#16181d] border-[#292d36] text-zinc-300 hover:border-[#3b404d]'
                }`}
              >
                <div className="flex items-center gap-2 min-w-0">
                  <div className="flex rounded overflow-hidden border border-black/50 shrink-0">
                    <span className="w-3 h-4" style={{ backgroundColor: theme.skyBottom }} />
                    <span className="w-3 h-4" style={{ backgroundColor: theme.midgroundTint }} />
                    <span className="w-2.5 h-4" style={{ backgroundColor: theme.groundColor }} />
                  </div>
                  <span className="text-[11px] font-medium truncate">{theme.name}</span>
                </div>
                <span className="text-[10px] font-mono text-zinc-500 shrink-0">
                  {theme.regionCode} #{theme.paletteIndex}
                </span>
              </button>
            );
          })}
        </div>
      </section>
    </div>
  );
}
