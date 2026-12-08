import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AudioLines,
  Check,
  Copy,
  FileAudio,
  Flame,
  Footprints,
  Play,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldAlert,
  Skull,
  Sparkles,
  Square,
  Swords,
  Upload,
  Volume2,
  VolumeX,
  Wand2,
  Zap,
} from 'lucide-react';
import {
  API_ROUTES,
  createDefaultSfxConfig,
  getEffectiveLocomotionRig,
  SFX_EVENT_SLOTS,
  SFX_SLOT_META,
  SFX_SYNTH_PRESETS,
  VANILLA_SOUND_IDS,
} from '@shared/constants';
import type {
  CreatureProject,
  CreatureSfxConfig,
  CreatureSfxSlotConfig,
  SfxEventSlot,
  SfxSourceMode,
  SfxSynthPreset,
} from '@shared/types';
import { useStudioStore } from '../../store/useStudioStore';
import { EmptyProjectState, SectionCard, SliderField } from './EditorPrimitives';

const SLOT_ICON_MAP: Record<SfxEventSlot, typeof AudioLines> = {
  idleVoice: AudioLines,
  hiss: Flame,
  lunge: Zap,
  bite: Swords,
  step: Footprints,
  hurt: ShieldAlert,
  death: Skull,
};

const SLOT_DEFAULT_SUFFIX: Record<SfxEventSlot, string> = {
  idleVoice: 'Voice',
  hiss: 'Hiss',
  lunge: 'Lunge',
  bite: 'Bite',
  step: 'Step',
  hurt: 'Hurt',
  death: 'Death',
};

function sanitizeSoundId(raw: string): string {
  const cleaned = raw.replace(/[^A-Za-z0-9_]/g, '_').replace(/_+/g, '_');
  if (!cleaned) return '';
  return /^[0-9]/.test(cleaned) ? `Sfx_${cleaned}` : cleaned;
}

function defaultCustomSoundIdForProject(project: CreatureProject, slot: SfxEventSlot): string {
  const base =
    project.name
      .replace(/[^A-Za-z0-9]+/g, ' ')
      .trim()
      .split(/\s+/)
      .map((w) => (w ? w[0].toUpperCase() + w.slice(1) : ''))
      .join('') || 'Creature';
  return sanitizeSoundId(`${base}_${SLOT_DEFAULT_SUFFIX[slot]}`);
}

function guessPresetForProject(project: CreatureProject): SfxSynthPreset {
  const existing = project.sfx
    ? SFX_EVENT_SLOTS.map((s) => project.sfx?.slots?.[s]?.synthPreset).find(Boolean)
    : undefined;
  if (existing) return existing;

  const rig = getEffectiveLocomotionRig(project).skeletonRig;
  if (rig === 'skullcrawler') return 'skullcrawler';
  if (rig === 'flier') return 'avian';
  if (rig === 'hexapod') return 'insectoid';
  if (project.anatomy.palette.pattern === 'bioluminescent') return 'ethereal';
  if (
    project.tier === 'fisobs-creature' &&
    project.fisobsCreature.creatureFormula.damageResist >= 2.8
  ) {
    return 'heavy-armored';
  }
  return 'reptilian';
}

function stripAudioExtension(fileName: string): string {
  return fileName.replace(/\.(wav|ogg)$/i, '');
}

/**
 * Generates exact binary-verified Rain World v1.11.8 `mod/modify/soundeffects/sounds.txt` lines:
 * `[ADD]<SoundID>/dopplerFac=<d> : <clip1>/vol=<v>/minPitch=<lo>/maxPitch=<hi>, ...`
 */
function buildSoundsTxtPreview(project: CreatureProject, sfx: CreatureSfxConfig): string {
  if (!sfx.enabled) return '';
  const lines: string[] = [];

  for (const slot of SFX_EVENT_SLOTS) {
    const cfg = sfx.slots[slot];
    if (!cfg || cfg.mode !== 'custom') continue;

    const clips =
      cfg.customVariantFiles && cfg.customVariantFiles.length > 0
        ? cfg.customVariantFiles
        : cfg.customFileName
          ? [cfg.customFileName]
          : [];
    if (clips.length === 0) continue;

    const soundId =
      sanitizeSoundId(cfg.customSoundId ?? '') || defaultCustomSoundIdForProject(project, slot);
    const vol = Math.max(0.05, Math.min(1.5, cfg.volume)).toFixed(2);
    const minPitch = Math.max(0.25, cfg.pitch - cfg.pitchVariation).toFixed(2);
    const maxPitch = Math.min(3.0, cfg.pitch + cfg.pitchVariation).toFixed(2);
    const dopplerFac = Math.max(0, Math.min(1, cfg.doppler)).toFixed(2);

    const pitchPart =
      cfg.pitchVariation > 0.005
        ? `/minPitch=${minPitch}/maxPitch=${maxPitch}`
        : `/pitch=${Math.max(0.25, Math.min(3.0, cfg.pitch)).toFixed(2)}`;

    const clipTokens = clips.map((f) => `${stripAudioExtension(f)}/vol=${vol}${pitchPart}`);
    const lhsParams = cfg.doppler > 0.005 ? `/dopplerFac=${dopplerFac}` : '';
    lines.push(`[ADD]${soundId}${lhsParams} : ${clipTokens.join(', ')}`);
  }

  return lines.join('\n');
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error('Failed to read audio file as data URL'));
      }
    };
    reader.onerror = () => reject(reader.error ?? new Error('Failed to read audio file'));
    reader.readAsDataURL(file);
  });
}

export function SfxStudioPanel() {
  const activeProject = useStudioStore((s) => s.activeProject);
  const mutateProject = useStudioStore((s) => s.mutateProject);
  const synthesizingSfx = useStudioStore((s) => s.synthesizingSfx);
  const uploadingSfx = useStudioStore((s) => s.uploadingSfx);
  const synthesizeProjectSfx = useStudioStore((s) => s.synthesizeProjectSfx);
  const uploadProjectSfx = useStudioStore((s) => s.uploadProjectSfx);
  const notify = useStudioStore((s) => s.notify);

  const [selectedPreset, setSelectedPreset] = useState<SfxSynthPreset>('skullcrawler');
  const [vanillaSearch, setVanillaSearch] = useState('');
  const [audioBust, setAudioBust] = useState<number>(1);
  const [playingKey, setPlayingKey] = useState<string | null>(null);
  const [busySlot, setBusySlot] = useState<SfxEventSlot | 'all' | null>(null);
  const [copiedManifest, setCopiedManifest] = useState(false);

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const uploadSlotRef = useRef<SfxEventSlot>('bite');

  // Stop playback cleanly on unmount or active project switch
  useEffect(() => {
    return () => {
      if (audioRef.current) {
        audioRef.current.pause();
        audioRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current = null;
    }
    setPlayingKey(null);
    if (activeProject) {
      setSelectedPreset(guessPresetForProject(activeProject));
    }
  }, [activeProject?.id]);

  // Effective SFX config with safe fallback defaults for legacy projects
  const effectiveSfx: CreatureSfxConfig | null = useMemo(() => {
    if (!activeProject) return null;
    const defaults = createDefaultSfxConfig(activeProject.tier);
    if (!activeProject.sfx) return defaults;
    const mergedSlots = {} as Record<SfxEventSlot, CreatureSfxSlotConfig>;
    for (const slot of SFX_EVENT_SLOTS) {
      mergedSlots[slot] = {
        ...defaults.slots[slot],
        ...(activeProject.sfx.slots?.[slot] ?? {}),
      };
    }
    return {
      enabled: activeProject.sfx.enabled,
      slots: mergedSlots,
    };
  }, [activeProject]);

  // Filtered vanilla sound categories
  const filteredVanillaCategories = useMemo(() => {
    const q = vanillaSearch.trim().toLowerCase();
    if (!q) return VANILLA_SOUND_IDS;
    return VANILLA_SOUND_IDS.map((cat) => ({
      ...cat,
      sounds: cat.sounds.filter(
        (s) =>
          s.id.toLowerCase().includes(q) ||
          s.label.toLowerCase().includes(q) ||
          cat.category.toLowerCase().includes(q),
      ),
    })).filter((cat) => cat.sounds.length > 0);
  }, [vanillaSearch]);

  const soundsTxtPreview = useMemo(() => {
    if (!activeProject || !effectiveSfx) return '';
    return buildSoundsTxtPreview(activeProject, effectiveSfx);
  }, [activeProject, effectiveSfx]);

  const slotCounts = useMemo(() => {
    if (!effectiveSfx) return { custom: 0, vanilla: 0, muted: 0, active: 0 };
    let custom = 0;
    let vanilla = 0;
    let muted = 0;
    for (const slot of SFX_EVENT_SLOTS) {
      const m = effectiveSfx.slots[slot].mode;
      if (m === 'custom') custom += 1;
      else if (m === 'vanilla') vanilla += 1;
      else muted += 1;
    }
    return { custom, vanilla, muted, active: custom + vanilla };
  }, [effectiveSfx]);

  if (!activeProject || !effectiveSfx) {
    return <EmptyProjectState />;
  }

  const updateSfx = (updater: (sfx: CreatureSfxConfig) => void) => {
    mutateProject((draft) => {
      const defaults = createDefaultSfxConfig(draft.tier);
      const nextSlots = {} as Record<SfxEventSlot, CreatureSfxSlotConfig>;
      for (const slot of SFX_EVENT_SLOTS) {
        nextSlots[slot] = {
          ...defaults.slots[slot],
          ...(draft.sfx?.slots?.[slot] ?? {}),
        };
      }
      const next: CreatureSfxConfig = {
        enabled: draft.sfx?.enabled ?? defaults.enabled,
        slots: nextSlots,
      };
      updater(next);
      draft.sfx = next;
      return draft;
    });
  };

  const updateSlot = (slot: SfxEventSlot, patch: Partial<CreatureSfxSlotConfig>) => {
    updateSfx((sfx) => {
      sfx.slots[slot] = { ...sfx.slots[slot], ...patch };
    });
  };

  const stopAudio = () => {
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.currentTime = 0;
      audioRef.current = null;
    }
    setPlayingKey(null);
  };

  const handlePlayClip = (slot: SfxEventSlot, fileName: string, volume: number, pitch: number) => {
    const key = `${slot}:${fileName}`;
    if (playingKey === key) {
      stopAudio();
      return;
    }
    stopAudio();

    const url = `${API_ROUTES.PROJECT_SFX_FILE(activeProject.id, fileName)}?v=${audioBust}`;
    const audio = new Audio(url);
    audio.volume = Math.max(0.05, Math.min(1, volume));
    try {
      audio.playbackRate = Math.max(0.5, Math.min(2.0, pitch));
    } catch {
      // Ignore browser playbackRate limits
    }
    audio.onended = () => {
      if (audioRef.current === audio) {
        audioRef.current = null;
        setPlayingKey(null);
      }
    };
    audio.onerror = () => {
      if (audioRef.current === audio) {
        audioRef.current = null;
        setPlayingKey(null);
      }
      notify('error', `Could not play ${fileName} — click Synthesize or upload a valid WAV/OGG.`);
    };
    audioRef.current = audio;
    setPlayingKey(key);
    void audio.play().catch(() => {
      if (audioRef.current === audio) {
        audioRef.current = null;
        setPlayingKey(null);
      }
      notify('warning', `Browser blocked audio playback for ${fileName}`);
    });
  };

  const handleSynthesizeAll = async () => {
    stopAudio();
    setBusySlot('all');
    try {
      const res = await synthesizeProjectSfx({
        preset: selectedPreset,
        variants: 2,
        seed: Math.floor(Date.now() % 100000),
      });
      if (res?.ok) {
        setAudioBust((n) => n + 1);
      }
    } finally {
      setBusySlot(null);
    }
  };

  const handleSynthesizeSlot = async (slot: SfxEventSlot) => {
    stopAudio();
    setBusySlot(slot);
    try {
      const res = await synthesizeProjectSfx({
        slot,
        preset: selectedPreset,
        variants: 2,
        seed: Math.floor(Date.now() % 100000),
      });
      if (res?.ok) {
        setAudioBust((n) => n + 1);
      }
    } finally {
      setBusySlot(null);
    }
  };

  const handleTriggerUpload = (slot: SfxEventSlot) => {
    uploadSlotRef.current = slot;
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
      fileInputRef.current.click();
    }
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const slot = uploadSlotRef.current;

    if (!/\.(wav|ogg)$/i.test(file.name)) {
      notify('error', 'Please choose a .wav or .ogg audio file (Rain World native SFX formats).');
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      notify('error', 'Audio file exceeds 5 MB limit — trim to a crisp game SFX clip.');
      return;
    }

    stopAudio();
    setBusySlot(slot);
    try {
      const dataUrl = await readFileAsDataUrl(file);
      const currentId = effectiveSfx.slots[slot].customSoundId;
      const ok = await uploadProjectSfx({
        slot,
        fileName: file.name,
        dataUrl,
        customSoundId: currentId || defaultCustomSoundIdForProject(activeProject, slot),
      });
      if (ok) {
        setAudioBust((n) => n + 1);
      }
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Failed to upload SFX file');
    } finally {
      setBusySlot(null);
    }
  };

  const handleResetAllVanilla = () => {
    stopAudio();
    const defaults = createDefaultSfxConfig(activeProject.tier);
    updateSfx((sfx) => {
      sfx.enabled = true;
      for (const slot of SFX_EVENT_SLOTS) {
        sfx.slots[slot] = { ...defaults.slots[slot], mode: 'vanilla' };
      }
    });
    notify('info', 'Reset all 7 SFX slots to binary-verified Rain World vanilla SoundIDs');
  };

  const handleCopyManifest = async () => {
    if (!soundsTxtPreview) return;
    try {
      await navigator.clipboard.writeText(soundsTxtPreview);
      setCopiedManifest(true);
      notify('success', 'Copied mod/modify/soundeffects/sounds.txt manifest');
      setTimeout(() => setCopiedManifest(false), 1600);
    } catch {
      notify('warning', 'Clipboard copy failed — select manifest text manually');
    }
  };

  const isBusyAny = synthesizingSfx || uploadingSfx || busySlot !== null;

  return (
    <div className="h-full overflow-y-auto px-5 py-4 space-y-4">
      {/* Hidden shared audio file uploader */}
      <input
        ref={fileInputRef}
        type="file"
        accept=".wav,.ogg,audio/wav,audio/ogg"
        onChange={(e) => void handleFileChange(e)}
        className="hidden"
      />

      {/* ==================================================================== */}
      {/* 1. TOP BIO-ACOUSTIC STUDIO BAR & SYNTH PRESETS                       */}
      {/* ==================================================================== */}
      <SectionCard
        title="Creature Sound & Bio-Acoustic SFX Studio"
        subtitle="Assign binary-verified Rain World v1.11.8 vanilla SoundIDs or synthesize/upload custom mono 16-bit 44.1 kHz .WAV/.OGG clips with live browser playback."
        icon={<Volume2 className="h-4 w-4 text-cyan-400" />}
        badge={
          <span
            className={`rounded-full border px-2 py-0.5 font-mono text-[10px] font-semibold ${
              effectiveSfx.enabled
                ? 'border-emerald-500/45 bg-emerald-500/15 text-emerald-200'
                : 'border-zinc-600/60 bg-zinc-700/40 text-zinc-400'
            }`}
          >
            {effectiveSfx.enabled
              ? `${slotCounts.active}/7 Active · ${slotCounts.custom} Custom · ${slotCounts.vanilla} Vanilla`
              : 'SFX Disabled'}
          </span>
        }
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {/* Master SFX Enabled Switch */}
            <button
              type="button"
              role="switch"
              aria-checked={effectiveSfx.enabled}
              onClick={() =>
                updateSfx((sfx) => {
                  sfx.enabled = !sfx.enabled;
                })
              }
              className={`inline-flex items-center gap-2 rounded-md border px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                effectiveSfx.enabled
                  ? 'border-emerald-500/45 bg-emerald-500/15 text-emerald-200 hover:bg-emerald-500/25'
                  : 'border-[#3a3e48] bg-[#272a30] text-zinc-400 hover:text-zinc-200'
              }`}
            >
              <span
                className={`relative inline-flex h-3.5 w-6 items-center rounded-full transition-colors ${
                  effectiveSfx.enabled ? 'bg-emerald-400' : 'bg-zinc-600'
                }`}
              >
                <span
                  className={`inline-block h-2.5 w-2.5 transform rounded-full bg-[#131519] transition-transform ${
                    effectiveSfx.enabled ? 'translate-x-3' : 'translate-x-0.5'
                  }`}
                />
              </span>
              SFX Enabled
            </button>

            <button
              type="button"
              onClick={handleResetAllVanilla}
              disabled={isBusyAny}
              className="inline-flex items-center gap-1.5 rounded-md border border-[#3a3e48] bg-[#272a30] px-2.5 py-1 text-[11px] font-medium text-zinc-200 hover:border-cyan-500/50 hover:text-cyan-200 disabled:opacity-50"
            >
              <RotateCcw className="h-3 w-3" />
              Reset All to Vanilla
            </button>

            <button
              type="button"
              onClick={() => void handleSynthesizeAll()}
              disabled={isBusyAny}
              className="inline-flex items-center gap-1.5 rounded-md border border-amber-400/55 bg-amber-500/20 px-3 py-1 text-[12px] font-semibold text-amber-100 hover:bg-amber-500/30 disabled:opacity-50"
            >
              {busySlot === 'all' || (synthesizingSfx && busySlot === null) ? (
                <RefreshCw className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Wand2 className="h-3.5 w-3.5" />
              )}
              {busySlot === 'all' ? 'Synthesizing 7 Slots…' : 'Synthesize All 7 Custom SFX'}
            </button>
          </div>
        }
      >
        <div className="space-y-3">
          {/* 6 Bio-Acoustic Synthesis Preset Cards */}
          <div>
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                Bio-Acoustic Synthesis Preset (Generates 2 Organic A/B .WAV Variants Per Slot)
              </span>
              <span className="font-mono text-[10px] text-zinc-500">
                Mono 16-bit 44100 Hz PCM · mod/soundeffects/*.wav
              </span>
            </div>

            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {SFX_SYNTH_PRESETS.map((preset) => {
                const active = selectedPreset === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => setSelectedPreset(preset.id)}
                    className={`flex flex-col items-start rounded-md border p-2.5 text-left transition-colors ${
                      active
                        ? 'border-amber-400/70 bg-amber-500/12 text-zinc-100'
                        : 'border-[#2e3138] bg-[#18191c]/80 text-zinc-300 hover:border-zinc-500'
                    }`}
                  >
                    <div className="flex w-full items-center justify-between gap-2">
                      <span className="flex items-center gap-1.5 text-[12px] font-semibold">
                        <span
                          className="h-2.5 w-2.5 rounded-full shrink-0"
                          style={{ backgroundColor: preset.accentHex }}
                        />
                        {preset.label}
                      </span>
                      {active && (
                        <span className="rounded bg-amber-500/20 px-1.5 py-0.5 font-mono text-[9px] font-semibold text-amber-200">
                          ACTIVE
                        </span>
                      )}
                    </div>
                    <span className="mt-0.5 text-[10px] text-zinc-400 leading-snug">
                      {preset.subtitle}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Quick Global Vanilla SoundID Search Filter */}
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-[#2e3138] bg-[#16181d] px-3 py-2">
            <div className="flex items-center gap-2 min-w-[240px] flex-1">
              <Search className="h-3.5 w-3.5 text-zinc-500 shrink-0" />
              <input
                type="text"
                value={vanillaSearch}
                onChange={(e) => setVanillaSearch(e.target.value)}
                placeholder="Filter 44 binary-verified Rain World v1.11.8 vanilla SoundIDs (e.g. Lizard, Vulture, Spider, Bite)..."
                className="w-full bg-transparent text-[11px] text-zinc-200 placeholder:text-zinc-500 focus:outline-none"
              />
              {vanillaSearch && (
                <button
                  type="button"
                  onClick={() => setVanillaSearch('')}
                  className="text-[10px] text-zinc-400 hover:text-zinc-200"
                >
                  Clear
                </button>
              )}
            </div>
            <span className="font-mono text-[10px] text-zinc-500">
              {filteredVanillaCategories.reduce((acc, c) => acc + c.sounds.length, 0)}/44 vanilla
              SoundIDs shown
            </span>
          </div>
        </div>
      </SectionCard>

      {/* ==================================================================== */}
      {/* 2. ALL 7 CREATURE SFX EVENT SLOTS                                    */}
      {/* ==================================================================== */}
      <div
        className={`grid grid-cols-1 gap-3.5 xl:grid-cols-2 transition-opacity ${
          effectiveSfx.enabled ? 'opacity-100' : 'opacity-55'
        }`}
      >
        {SFX_EVENT_SLOTS.map((slot) => {
          const meta = SFX_SLOT_META[slot];
          const cfg = effectiveSfx.slots[slot];
          const Icon = SLOT_ICON_MAP[slot];
          const clips =
            cfg.customVariantFiles && cfg.customVariantFiles.length > 0
              ? cfg.customVariantFiles
              : cfg.customFileName
                ? [cfg.customFileName]
                : [];
          const isSlotBusy = busySlot === slot || busySlot === 'all';
          const effectiveCustomId =
            cfg.customSoundId ?? defaultCustomSoundIdForProject(activeProject, slot);

          // Ensure current vanillaSoundId remains selectable even when search filter is active
          const currentVanillaInFiltered = filteredVanillaCategories.some((cat) =>
            cat.sounds.some((s) => s.id === cfg.vanillaSoundId),
          );

          return (
            <div
              key={slot}
              className={`flex flex-col justify-between rounded-lg border p-3.5 space-y-3 transition-colors ${
                cfg.mode === 'custom'
                  ? 'border-amber-500/35 bg-[#1d1e24]'
                  : cfg.mode === 'vanilla'
                    ? 'border-[#2e3138] bg-[#1c1e24]'
                    : 'border-[#262930] bg-[#17181d]'
              }`}
            >
              {/* Slot Header + 3-Way Mode Switch */}
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="flex items-start gap-2.5 min-w-0 flex-1">
                  <div
                    className={`mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-md border ${
                      cfg.mode === 'custom'
                        ? 'border-amber-500/45 bg-amber-500/15 text-amber-300'
                        : cfg.mode === 'vanilla'
                          ? 'border-cyan-500/40 bg-cyan-500/15 text-cyan-300'
                          : 'border-[#323640] bg-[#23262e] text-zinc-500'
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5" />
                  </div>
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-[12px] font-semibold text-zinc-100">{meta.label}</span>
                      <span className="rounded bg-[#272a30] px-1.5 py-0.5 font-mono text-[9px] text-zinc-400">
                        {slot}
                      </span>
                    </div>
                    <p className="mt-0.5 text-[10px] leading-snug text-zinc-400">
                      {meta.description}
                    </p>
                  </div>
                </div>

                {/* 3-Way Mode Segmented Control */}
                <div className="inline-flex shrink-0 items-center rounded-md border border-[#2e3138] bg-[#14161a] p-0.5 text-[10px] font-semibold">
                  {(
                    [
                      { id: 'vanilla', label: 'Vanilla SoundID' },
                      { id: 'custom', label: 'Custom Audio' },
                      { id: 'none', label: 'Mute' },
                    ] as Array<{ id: SfxSourceMode; label: string }>
                  ).map((opt) => {
                    const active = cfg.mode === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() =>
                          updateSlot(slot, {
                            mode: opt.id,
                            ...(opt.id === 'custom' && !cfg.customSoundId
                              ? { customSoundId: defaultCustomSoundIdForProject(activeProject, slot) }
                              : {}),
                          })
                        }
                        className={`rounded px-2 py-1 transition-colors ${
                          active
                            ? opt.id === 'custom'
                              ? 'bg-amber-500/25 text-amber-100'
                              : opt.id === 'vanilla'
                                ? 'bg-cyan-500/20 text-cyan-100'
                                : 'bg-zinc-700/60 text-zinc-200'
                            : 'text-zinc-500 hover:text-zinc-200'
                        }`}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Mode-Specific Body */}
              {cfg.mode === 'none' ? (
                <div className="flex items-center gap-2 rounded-md border border-dashed border-[#2e3138] bg-[#14161a] px-3 py-2.5 text-[11px] text-zinc-500">
                  <VolumeX className="h-3.5 w-3.5 shrink-0" />
                  <span>Slot muted — no sound trigger will fire for {meta.label.toLowerCase()}.</span>
                </div>
              ) : cfg.mode === 'vanilla' ? (
                <div className="space-y-1.5 rounded-md border border-[#2b2f38] bg-[#15171c] p-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <label
                      htmlFor={`sfx-vanilla-${slot}`}
                      className="text-[10px] font-semibold uppercase tracking-wider text-zinc-400"
                    >
                      Vanilla Rain World SoundID
                    </label>
                    <span className="font-mono text-[10px] text-cyan-300 truncate max-w-[230px]">
                      SoundID.{cfg.vanillaSoundId}
                    </span>
                  </div>
                  <select
                    id={`sfx-vanilla-${slot}`}
                    value={cfg.vanillaSoundId}
                    onChange={(e) => updateSlot(slot, { vanillaSoundId: e.target.value })}
                    className="w-full rounded-md border border-[#2e3138] bg-[#18191c] px-2.5 py-1.5 font-mono text-[11px] text-zinc-100 focus:border-cyan-500/70 focus:outline-none"
                  >
                    {!currentVanillaInFiltered && (
                      <option value={cfg.vanillaSoundId}>{cfg.vanillaSoundId} (current)</option>
                    )}
                    {filteredVanillaCategories.map((cat) => (
                      <optgroup key={cat.category} label={cat.category}>
                        {cat.sounds.map((s) => (
                          <option key={s.id} value={s.id}>
                            {s.label} — {s.id}
                          </option>
                        ))}
                      </optgroup>
                    ))}
                  </select>
                </div>
              ) : (
                <div className="space-y-2.5 rounded-md border border-amber-500/25 bg-[#15171c] p-2.5">
                  {/* Live Built-In HTML5 Audio Preview + Synthesize + Upload */}
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      {clips.length > 0 ? (
                        clips.map((clipFile, idx) => {
                          const clipKey = `${slot}:${clipFile}`;
                          const isPlaying = playingKey === clipKey;
                          const label =
                            clips.length === 1
                              ? 'Play'
                              : `Play ${String.fromCharCode(65 + idx)}`;
                          return (
                            <button
                              key={clipFile}
                              type="button"
                              onClick={() =>
                                handlePlayClip(slot, clipFile, cfg.volume, cfg.pitch)
                              }
                              title={`Preview ${clipFile} (${cfg.volume.toFixed(2)} vol, ${cfg.pitch.toFixed(2)}× pitch)`}
                              className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                                isPlaying
                                  ? 'border-emerald-400/70 bg-emerald-500/25 text-emerald-100'
                                  : 'border-cyan-500/40 bg-cyan-500/15 text-cyan-100 hover:bg-cyan-500/25'
                              }`}
                            >
                              {isPlaying ? (
                                <>
                                  <Square className="h-3 w-3 fill-current" />
                                  <span>Stop</span>
                                  <span className="inline-flex items-end gap-0.5 h-3">
                                    <span className="w-0.5 h-2 bg-emerald-300 animate-pulse" />
                                    <span className="w-0.5 h-3 bg-emerald-200 animate-pulse" />
                                    <span className="w-0.5 h-1.5 bg-emerald-300 animate-pulse" />
                                  </span>
                                </>
                              ) : (
                                <>
                                  <Play className="h-3 w-3 fill-current" />
                                  <span>{label}</span>
                                </>
                              )}
                            </button>
                          );
                        })
                      ) : (
                        <span className="inline-flex items-center gap-1.5 text-[11px] text-zinc-400">
                          <FileAudio className="h-3.5 w-3.5 text-zinc-500" />
                          No audio file yet — Synthesize or Upload
                        </span>
                      )}
                    </div>

                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => void handleSynthesizeSlot(slot)}
                        disabled={isBusyAny}
                        className="inline-flex items-center gap-1 rounded border border-amber-500/45 bg-amber-500/15 px-2 py-1 text-[10px] font-semibold text-amber-200 hover:bg-amber-500/25 disabled:opacity-50"
                        title={`Synthesize fresh A/B ${selectedPreset} clips for ${meta.label}`}
                      >
                        {isSlotBusy ? (
                          <RefreshCw className="h-3 w-3 animate-spin" />
                        ) : (
                          <Sparkles className="h-3 w-3" />
                        )}
                        Synthesize
                      </button>

                      <button
                        type="button"
                        onClick={() => handleTriggerUpload(slot)}
                        disabled={isBusyAny}
                        className="inline-flex items-center gap-1 rounded border border-[#3a3e48] bg-[#272a30] px-2 py-1 text-[10px] font-medium text-zinc-200 hover:border-cyan-500/50 hover:text-cyan-200 disabled:opacity-50"
                        title="Upload custom .WAV or .OGG file for this SFX slot"
                      >
                        <Upload className="h-3 w-3" />
                        Upload .WAV / .OGG
                      </button>
                    </div>
                  </div>

                  {/* Clip File Chips */}
                  {clips.length > 0 && (
                    <div className="flex flex-wrap items-center gap-1.5">
                      {clips.map((clipFile) => (
                        <span
                          key={clipFile}
                          className="rounded border border-[#2e3138] bg-[#101216] px-1.5 py-0.5 font-mono text-[10px] text-zinc-300"
                        >
                          {clipFile}
                        </span>
                      ))}
                      {cfg.synthPreset && (
                        <span className="rounded border border-amber-500/30 bg-amber-500/10 px-1.5 py-0.5 font-mono text-[9px] text-amber-200">
                          preset: {cfg.synthPreset}
                        </span>
                      )}
                    </div>
                  )}

                  {/* Editable Custom SoundID + Vanilla Fallback */}
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    <div>
                      <label
                        htmlFor={`sfx-custom-id-${slot}`}
                        className="block text-[10px] font-medium text-zinc-400 mb-0.5"
                      >
                        Custom SoundID (ExtEnum)
                      </label>
                      <input
                        id={`sfx-custom-id-${slot}`}
                        type="text"
                        value={effectiveCustomId}
                        onChange={(e) =>
                          updateSlot(slot, { customSoundId: sanitizeSoundId(e.target.value) })
                        }
                        placeholder={defaultCustomSoundIdForProject(activeProject, slot)}
                        className="w-full rounded border border-[#2e3138] bg-[#18191c] px-2 py-1 font-mono text-[11px] text-amber-200 focus:border-amber-500/60 focus:outline-none"
                      />
                    </div>
                    <div>
                      <label
                        htmlFor={`sfx-fallback-${slot}`}
                        className="block text-[10px] font-medium text-zinc-400 mb-0.5"
                      >
                        Safe Vanilla Fallback
                      </label>
                      <select
                        id={`sfx-fallback-${slot}`}
                        value={cfg.vanillaSoundId}
                        onChange={(e) => updateSlot(slot, { vanillaSoundId: e.target.value })}
                        className="w-full rounded border border-[#2e3138] bg-[#18191c] px-2 py-1 font-mono text-[10px] text-zinc-300 focus:border-cyan-500/60 focus:outline-none"
                      >
                        {!currentVanillaInFiltered && (
                          <option value={cfg.vanillaSoundId}>{cfg.vanillaSoundId}</option>
                        )}
                        {filteredVanillaCategories.map((cat) => (
                          <optgroup key={cat.category} label={cat.category}>
                            {cat.sounds.map((s) => (
                              <option key={s.id} value={s.id}>
                                {s.id}
                              </option>
                            ))}
                          </optgroup>
                        ))}
                      </select>
                    </div>
                  </div>
                </div>
              )}

              {/* Acoustic Tuning Sliders (Shared by Vanilla & Custom modes) */}
              {cfg.mode !== 'none' && (
                <div className="grid grid-cols-2 gap-x-3 gap-y-2 pt-0.5">
                  <SliderField
                    label="Volume"
                    value={Number(cfg.volume.toFixed(2))}
                    min={0}
                    max={1.5}
                    step={0.05}
                    accent="cyan"
                    onChange={(v) => updateSlot(slot, { volume: Number(v.toFixed(2)) })}
                  />
                  <SliderField
                    label="Pitch"
                    value={Number(cfg.pitch.toFixed(2))}
                    min={0.4}
                    max={2.0}
                    step={0.02}
                    unit="×"
                    accent="amber"
                    onChange={(v) => updateSlot(slot, { pitch: Number(v.toFixed(2)) })}
                  />
                  <SliderField
                    label="Pitch Variance"
                    value={Number(cfg.pitchVariation.toFixed(2))}
                    min={0}
                    max={0.4}
                    step={0.01}
                    unit="±"
                    accent="violet"
                    onChange={(v) => updateSlot(slot, { pitchVariation: Number(v.toFixed(2)) })}
                  />
                  <SliderField
                    label="Doppler"
                    value={Number(cfg.doppler.toFixed(2))}
                    min={0}
                    max={1.0}
                    step={0.05}
                    accent="emerald"
                    onChange={(v) => updateSlot(slot, { doppler: Number(v.toFixed(2)) })}
                  />
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* ==================================================================== */}
      {/* 3. LIVE RAIN WORLD v1.11.8 `mod/modify/soundeffects/sounds.txt`      */}
      {/* ==================================================================== */}
      <SectionCard
        title="Live mod/modify/soundeffects/sounds.txt Manifest"
        subtitle="Exact Rain World v1.11.8 Remix merge manifest (per-line [ADD] SoundID/dopplerFac= : clip/vol=/minPitch=/maxPitch=, no file extension). Synced automatically on Export & 1-Click Update Mod."
        icon={<FileAudio className="h-4 w-4 text-emerald-400" />}
        badge={
          <span className="rounded bg-[#272a30] px-2 py-0.5 font-mono text-[10px] text-emerald-300">
            {soundsTxtPreview
              ? `${soundsTxtPreview.split('\n').length} [ADD] line(s)`
              : '0 custom lines'}
          </span>
        }
        actions={
          <button
            type="button"
            onClick={() => void handleCopyManifest()}
            disabled={!soundsTxtPreview}
            className="inline-flex items-center gap-1.5 rounded-md border border-[#3a3e48] bg-[#272a30] px-2.5 py-1 text-[11px] font-medium text-zinc-200 hover:border-cyan-500/50 disabled:opacity-40"
          >
            {copiedManifest ? (
              <>
                <Check className="h-3.5 w-3.5 text-emerald-400" />
                Copied
              </>
            ) : (
              <>
                <Copy className="h-3.5 w-3.5" />
                Copy sounds.txt
              </>
            )}
          </button>
        }
      >
        {soundsTxtPreview ? (
          <pre className="studio-code overflow-x-auto rounded-md border border-[#262930] bg-[#101216] p-3 text-[11px] leading-relaxed text-emerald-200">
            {soundsTxtPreview}
          </pre>
        ) : (
          <div className="rounded-md border border-dashed border-[#2e3138] bg-[#14161a] px-3 py-4 text-center text-[11px] text-zinc-500">
            No custom audio slots configured yet — switch any slot to{' '}
            <strong className="text-zinc-300">Custom Audio</strong> and click{' '}
            <strong className="text-amber-300">Synthesize All 7 Custom SFX</strong> or upload a{' '}
            <code className="font-mono">.wav</code> / <code className="font-mono">.ogg</code> file
            to generate <code className="font-mono">mod/modify/soundeffects/sounds.txt</code>.
          </div>
        )}
      </SectionCard>
    </div>
  );
}
