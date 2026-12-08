import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Bone,
  Camera,
  CheckCircle2,
  ChevronDown,
  Crosshair,
  Droplets,
  Eye,
  Flame,
  Grid,
  Lock,
  Moon,
  Palette,
  Pause,
  Pencil,
  Play,
  RefreshCw,
  Ruler,
  Sparkles,
  Sun,
  Unlock,
  Wand2,
  Waves,
} from 'lucide-react';
import {
  CURATED_PREVIEW_ROOMS,
  getEffectiveLocomotionRig,
  RAIN_WORLD_PALETTE_NAMES,
  RAIN_WORLD_PPU,
  SKELETON_RIG_META,
} from '@shared/constants';
import type {
  CreatureProject,
  PreviewRoomInfo,
  RainWorldPaletteInfo,
  RenderAnimationState,
} from '@shared/types';
import { useStudioStore } from '../../store/useStudioStore';
import { EmptyProjectState, SliderField, ToggleRow } from '../editors/EditorPrimitives';
import {
  clearSpriteImageCache,
  computeCreatureScaleMetrics,
  createCreatureSimState,
  renderInGameFrame,
  stepCreatureSimulation,
  type CreatureSimState,
  type CursorTarget,
  type RenderViewportOptions,
} from './rwCreatureRenderer';
import {
  PROCEDURAL_ROOM_ID,
  renderShadedRoom,
  type ShadedRoomResult,
} from './rwPaletteShader';

type ZoomMode = 'fit' | '1x' | '2x' | '3x';

const ANIMATION_STATES: Array<{ id: RenderAnimationState; label: string; hint: string }> = [
  { id: 'idle', label: 'Idle', hint: 'Hover / breathing sway, eye cursor tracking & blinks' },
  { id: 'move', label: 'Move', hint: 'Graceful figure-8 flight or floor prowl traversal' },
  { id: 'hunt', label: 'Hunt', hint: 'Agile ambush lunge & recoil with flared glow' },
  { id: 'stunned', label: 'Stunned', hint: 'Rain World bright stun-flash jitter & droop' },
];

const DARKNESS_PRESETS: Array<{ label: string; value: number }> = [
  { label: 'Day 0%', value: 0 },
  { label: 'Dusk 35%', value: 0.35 },
  { label: 'Shaded 65%', value: 0.65 },
  { label: 'Pitch Black 90%', value: 0.9 },
];

const ZOOM_MODES: Array<{ id: ZoomMode; label: string; title: string }> = [
  { id: 'fit', label: 'Fit', title: 'Fit entire 1400×800 Rain World room inside viewport' },
  {
    id: '1x',
    label: '1× Native',
    title: 'Exact 1366×768 Rain World gameplay pixel size (1 tile = 20px)',
  },
  { id: '2x', label: '2× Crisp', title: '2× nearest-neighbor crisp zoom centered on creature & Slugcat' },
  { id: '3x', label: '3× Close-Up', title: '3× pixel inspection close-up on creature anatomy' },
];

function pickDefaultRoomForProject(
  project: CreatureProject,
  rooms: PreviewRoomInfo[],
): { roomId: string; paletteIndex: number; darkness: number } {
  const available = rooms.length > 0 ? rooms : CURATED_PREVIEW_ROOMS.map((r) => ({
    id: r.id,
    name: r.name,
    region: r.region,
    defaultPalette: r.defaultPalette,
    defaultDarkness: r.defaultDarkness,
    width: 1400,
    height: 800,
    pngUrl: '',
  }));

  if (project.anatomy.palette.pattern === 'bioluminescent') {
    const shaded =
      available.find((r) => r.id === 'sh_bigroom') ??
      available.find((r) => r.id === 'sh_planters');
    if (shaded) {
      return {
        roomId: shaded.id,
        paletteIndex: shaded.defaultPalette,
        darkness: shaded.defaultDarkness,
      };
    }
  }

  if (project.tier === 'cwt-variant' && project.cwtVariant.targetRegion) {
    const regionPrefix = `${project.cwtVariant.targetRegion.toUpperCase()} `;
    const byRegion = available.find((r) => r.region.toUpperCase().startsWith(regionPrefix));
    if (byRegion) {
      return {
        roomId: byRegion.id,
        paletteIndex: byRegion.defaultPalette,
        darkness: byRegion.defaultDarkness,
      };
    }
  }

  const first = available[0];
  return first
    ? { roomId: first.id, paletteIndex: first.defaultPalette, darkness: first.defaultDarkness }
    : { roomId: PROCEDURAL_ROOM_ID, paletteIndex: 12, darkness: 0.45 };
}

export function InGameRenderWorkspace() {
  const activeProject = useStudioStore((s) => s.activeProject);
  const mutateProject = useStudioStore((s) => s.mutateProject);
  const rwPalettes = useStudioStore((s) => s.rwPalettes);
  const previewRooms = useStudioStore((s) => s.previewRooms);
  const loadingRenderAssets = useStudioStore((s) => s.loadingRenderAssets);
  const loadRenderAssets = useStudioStore((s) => s.loadRenderAssets);
  const ppuAudit = useStudioStore((s) => s.ppuAudit);
  const auditingPpu = useStudioStore((s) => s.auditingPpu);
  const normalizingPpu = useStudioStore((s) => s.normalizingPpu);
  const fetchPpuAudit = useStudioStore((s) => s.fetchPpuAudit);
  const normalizeProjectPpu = useStudioStore((s) => s.normalizeProjectPpu);
  const togglePpuLock = useStudioStore((s) => s.togglePpuLock);
  const setActiveTab = useStudioStore((s) => s.setActiveTab);
  const notify = useStudioStore((s) => s.notify);

  // Room & Palette state
  const [selectedRoomId, setSelectedRoomId] = useState<string>('sh_bigroom');
  const [selectedPaletteIdx, setSelectedPaletteIdx] = useState<number>(12);
  const [paletteMenuOpen, setPaletteMenuOpen] = useState<boolean>(false);
  const [paletteSearch, setPaletteSearch] = useState<string>('');
  const [zoomMode, setZoomMode] = useState<ZoomMode>('2x');
  const [playing, setPlaying] = useState<boolean>(true);

  // Animation & Atmosphere controls
  const [animationState, setAnimationState] = useState<RenderAnimationState>('idle');
  const [animationSpeed, setAnimationSpeed] = useState<number>(1.0);
  const [followCursor, setFollowCursor] = useState<boolean>(true);
  const [darkness, setDarkness] = useState<number>(0.45);
  const [lightGlow, setLightGlow] = useState<number>(1.15);
  const [fogBoost, setFogBoost] = useState<number>(0.28);
  const [waterEnabled, setWaterEnabled] = useState<boolean>(false);
  const [waterHeightFraction, setWaterHeightFraction] = useState<number>(0.18);
  const [watcherRipple, setWatcherRipple] = useState<boolean>(false);

  // Reference & Overlay toggles
  const [showSlugcat, setShowSlugcat] = useState<boolean>(true);
  const [showPinkLizardRef, setShowPinkLizardRef] = useState<boolean>(true);
  const [showLanternMouse, setShowLanternMouse] = useState<boolean>(true);
  const [showBodyAtlas, setShowBodyAtlas] = useState<boolean>(true);
  const [showHitboxes, setShowHitboxes] = useState<boolean>(false);
  const [showTileGrid, setShowTileGrid] = useState<boolean>(false);
  const [showTexelGrid, setShowTexelGrid] = useState<boolean>(false);
  const [compareVanilla, setCompareVanilla] = useState<boolean>(false);

  // Telemetry & Shading status
  const [fps, setFps] = useState<number>(60);
  const [shadingRoom, setShadingRoom] = useState<boolean>(false);
  const [roomUsingProcedural, setRoomUsingProcedural] = useState<boolean>(false);

  // Canvas & Sim refs
  const viewportScrollRef = useRef<HTMLDivElement | null>(null);
  const displayCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const roomCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const shadedRoomRef = useRef<ShadedRoomResult | null>(null);
  const simRef = useRef<CreatureSimState | null>(null);
  const cursorRef = useRef<CursorTarget>({ x: 700, y: 400, active: false, clickPulse: 0 });
  const initProjectIdRef = useRef<string | null>(null);

  // Ensure real Rain World palettes & preview rooms are loaded
  useEffect(() => {
    if (rwPalettes.length === 0 || previewRooms.length === 0) {
      void loadRenderAssets();
    }
  }, [rwPalettes.length, previewRooms.length, loadRenderAssets]);

  // Ensure live Rain World PPU audit is loaded for active project
  useEffect(() => {
    if (!activeProject) return;
    if (!auditingPpu && ppuAudit?.projectId !== activeProject.id) {
      void fetchPpuAudit();
    }
  }, [activeProject?.id, ppuAudit?.projectId, auditingPpu, fetchPpuAudit]);

  // Synchronize smart room/palette/ripple defaults when switching active project
  useEffect(() => {
    if (!activeProject) return;
    if (initProjectIdRef.current === activeProject.id) return;
    initProjectIdRef.current = activeProject.id;

    const defaults = pickDefaultRoomForProject(activeProject, previewRooms);
    setSelectedRoomId(defaults.roomId);
    setSelectedPaletteIdx(defaults.paletteIndex);
    setDarkness(defaults.darkness);

    // Keep Watcher Ripple Aura OFF by default so actors stay pure crisp Rain World pixel art
    setWatcherRipple(false);
    setCompareVanilla(activeProject.tier === 'cwt-variant');
    simRef.current = null;
  }, [activeProject, previewRooms]);

  // Effective room list (backend-verified rooms with curated fallback)
  const effectiveRooms = useMemo<PreviewRoomInfo[]>(() => {
    if (previewRooms.length > 0) return previewRooms;
    return CURATED_PREVIEW_ROOMS.map((r) => ({
      id: r.id,
      name: r.name,
      region: r.region,
      defaultPalette: r.defaultPalette,
      defaultDarkness: r.defaultDarkness,
      width: 1400,
      height: 800,
      pngUrl: '',
    }));
  }, [previewRooms]);

  const roomsGrouped = useMemo(() => {
    const groups = new Map<string, PreviewRoomInfo[]>();
    for (const room of effectiveRooms) {
      const list = groups.get(room.region) ?? [];
      list.push(room);
      groups.set(room.region, list);
    }
    return Array.from(groups.entries());
  }, [effectiveRooms]);

  const activeRoomMeta = useMemo(
    () => effectiveRooms.find((r) => r.id === selectedRoomId) ?? null,
    [effectiveRooms, selectedRoomId],
  );

  // Effective palette list (all 38 backend palettes with constants fallback)
  const effectivePalettes = useMemo<RainWorldPaletteInfo[]>(() => {
    if (rwPalettes.length > 0) return rwPalettes;
    return Object.entries(RAIN_WORLD_PALETTE_NAMES)
      .map(([idxStr, meta]) => {
        const index = Number(idxStr);
        return {
          index,
          name: meta.name,
          regionHint: meta.regionHint,
          fileName: `palette${index}.png`,
          pngUrl: `/api/palettes/${index}`,
          colors: {
            sky: '#4b5563',
            fog: '#64748b',
            black: '#090b10',
            shortcut: '#e2e8f0',
            waterSurface: '#22d3ee',
            waterDeep: '#0f172a',
            sunlight: '#94a3b8',
            shade: '#334155',
          },
        };
      })
      .sort((a, b) => a.index - b.index);
  }, [rwPalettes]);

  const activePaletteMeta = useMemo(
    () => effectivePalettes.find((p) => p.index === selectedPaletteIdx) ?? effectivePalettes[0] ?? null,
    [effectivePalettes, selectedPaletteIdx],
  );

  const filteredPalettes = useMemo(() => {
    const q = paletteSearch.trim().toLowerCase();
    if (!q) return effectivePalettes;
    return effectivePalettes.filter(
      (p) =>
        String(p.index).includes(q) ||
        p.name.toLowerCase().includes(q) ||
        p.regionHint.toLowerCase().includes(q),
    );
  }, [effectivePalettes, paletteSearch]);

  const effectiveRig = useMemo(
    () => (activeProject ? getEffectiveLocomotionRig(activeProject) : null),
    [activeProject],
  );

  const scaleMetrics = useMemo(
    () => (activeProject ? computeCreatureScaleMetrics(activeProject) : null),
    [activeProject],
  );

  // Re-render shaded Rain World room whenever room / palette / darkness / fog / water changes
  useEffect(() => {
    let cancelled = false;
    setShadingRoom(true);

    void renderShadedRoom(
      {
        roomId: selectedRoomId,
        paletteIndex: selectedPaletteIdx,
        paletteInfo: activePaletteMeta,
        darkness,
        fogBoost,
        waterEnabled,
        waterHeightFraction,
      },
      roomCanvasRef.current,
    ).then((res) => {
      if (cancelled) return;
      roomCanvasRef.current = res.canvas;
      shadedRoomRef.current = res;
      setRoomUsingProcedural(res.isProcedural);
      setShadingRoom(false);
    });

    return () => {
      cancelled = true;
    };
  }, [
    selectedRoomId,
    selectedPaletteIdx,
    activePaletteMeta,
    darkness,
    fogBoost,
    waterEnabled,
    waterHeightFraction,
  ]);

  // Keep latest render options in ref for zero-restart 60 FPS animation loop
  const optionsRef = useRef<RenderViewportOptions>({
    animationState,
    animationSpeed,
    followCursor,
    darkness,
    lightGlow,
    watcherRipple,
    showSlugcat,
    showPinkLizardRef,
    showLanternMouse,
    showBodyAtlas,
    showHitboxes,
    showTileGrid,
    showTexelGrid,
    compareVanilla,
  });

  useEffect(() => {
    optionsRef.current = {
      animationState,
      animationSpeed,
      followCursor,
      darkness,
      lightGlow,
      watcherRipple,
      showSlugcat,
      showPinkLizardRef,
      showLanternMouse,
      showBodyAtlas,
      showHitboxes,
      showTileGrid,
      showTexelGrid,
      compareVanilla,
    };
  }, [
    animationState,
    animationSpeed,
    followCursor,
    darkness,
    lightGlow,
    watcherRipple,
    showSlugcat,
    showPinkLizardRef,
    showLanternMouse,
    showBodyAtlas,
    showHitboxes,
    showTileGrid,
    showTexelGrid,
    compareVanilla,
  ]);

  const projectRef = useRef<CreatureProject | null>(activeProject);
  useEffect(() => {
    projectRef.current = activeProject;
  }, [activeProject]);

  const playingRef = useRef<boolean>(playing);
  useEffect(() => {
    playingRef.current = playing;
  }, [playing]);

  // 60 FPS Native Pixel-Scale Rain World Animation Loop
  useEffect(() => {
    let rafId = 0;
    let lastTs = performance.now();
    let fpsAccum = 0;
    let fpsFrames = 0;

    const tick = (now: number) => {
      rafId = requestAnimationFrame(tick);
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTs) / 1000));
      lastTs = now;

      fpsAccum += dt;
      fpsFrames += 1;
      if (fpsAccum >= 0.5) {
        setFps(Math.round(fpsFrames / fpsAccum));
        fpsAccum = 0;
        fpsFrames = 0;
      }

      const proj = projectRef.current;
      const shaded = shadedRoomRef.current;
      const canvas = displayCanvasRef.current;
      if (!proj || !shaded || !canvas) return;

      if (!simRef.current || simRef.current.projectId !== proj.id) {
        simRef.current = createCreatureSimState(proj, shaded.bounds);
      }

      if (playingRef.current) {
        stepCreatureSimulation(
          simRef.current,
          proj,
          shaded.bounds,
          optionsRef.current,
          cursorRef.current,
          dt,
          shaded.width,
          shaded.height,
        );
      }

      renderInGameFrame(
        canvas,
        shaded.canvas,
        shaded.paletteColors,
        shaded.bounds,
        proj,
        simRef.current,
        optionsRef.current,
        cursorRef.current,
      );
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, []);

  // Center scroll container onto creature & Slugcat midpoint when zoomed (initial load, room switch, or zoom change)
  const centerViewportOnActors = useCallback(
    (mode: ZoomMode) => {
      const el = viewportScrollRef.current;
      if (!el || mode === 'fit') return;
      requestAnimationFrame(() => {
        const scale = mode === '3x' ? 3 : mode === '2x' ? 2 : 1;
        const shaded = shadedRoomRef.current;
        const sim = simRef.current;
        const creatureX = sim?.posX ?? shaded?.bounds.centerX ?? 700;
        const creatureY = sim?.posY ?? shaded?.bounds.centerY ?? 420;
        const slugX = shaded?.bounds.slugcatX ?? creatureX;
        const floorY = shaded?.bounds.floorY ?? creatureY + 90;
        // Frame smoothly between creature and 1:1 Slugcat so both appear big & crisp immediately
        const focusX = (creatureX * 0.68 + slugX * 0.32) * scale;
        const focusY = (creatureY * 0.65 + (floorY - 30) * 0.35) * scale;
        el.scrollLeft = Math.max(0, Math.round(focusX - el.clientWidth / 2));
        el.scrollTop = Math.max(0, Math.round(focusY - el.clientHeight / 2));
      });
    },
    [],
  );

  useEffect(() => {
    centerViewportOnActors(zoomMode);
  }, [zoomMode, selectedRoomId, activeProject?.id, shadingRoom, centerViewportOnActors]);

  const handleRoomSelect = (nextRoomId: string) => {
    setSelectedRoomId(nextRoomId);
    const meta = effectiveRooms.find((r) => r.id === nextRoomId);
    if (meta) {
      setSelectedPaletteIdx(meta.defaultPalette);
      setDarkness(meta.defaultDarkness);
    }
    simRef.current = null;
  };

  const handleApplyRoomDefaultPalette = () => {
    if (!activeRoomMeta) {
      setSelectedPaletteIdx(12);
      setDarkness(0.45);
      return;
    }
    setSelectedPaletteIdx(activeRoomMeta.defaultPalette);
    setDarkness(activeRoomMeta.defaultDarkness);
  };

  const handleCanvasPointerMove = useCallback((e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = displayCanvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const rx = ((e.clientX - rect.left) / rect.width) * canvas.width;
    const ry = ((e.clientY - rect.top) / rect.height) * canvas.height;
    cursorRef.current = { x: rx, y: ry, active: true, clickPulse: cursorRef.current.clickPulse };
  }, []);

  const handleCanvasPointerLeave = useCallback(() => {
    cursorRef.current.active = false;
  }, []);

  const handleCanvasClick = useCallback((e: React.MouseEvent<HTMLCanvasElement>) => {
    const canvas = displayCanvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const rx = ((e.clientX - rect.left) / rect.width) * canvas.width;
    const ry = ((e.clientY - rect.top) / rect.height) * canvas.height;
    cursorRef.current = { x: rx, y: ry, active: true, clickPulse: 1 };
    if (simRef.current) {
      simRef.current.lungePhase = Math.PI * 0.42;
    }
  }, []);

  const handleExportPng = () => {
    const canvas = displayCanvasRef.current;
    if (!canvas || !activeProject) return;
    try {
      const dataUrl = canvas.toDataURL('image/png');
      const a = document.createElement('a');
      a.href = dataUrl;
      a.download = `${activeProject.modId || 'creature'}_rw_pal${selectedPaletteIdx}_${selectedRoomId}.png`;
      a.click();
      notify('success', `Exported crisp in-game render PNG (${canvas.width}×${canvas.height})`);
    } catch {
      notify('error', 'Failed to export render PNG');
    }
  };

  const handleNormalizePpu = async () => {
    await normalizeProjectPpu();
    clearSpriteImageCache();
  };

  if (!activeProject) {
    return <EmptyProjectState />;
  }

  const activePpuAudit = ppuAudit?.projectId === activeProject.id ? ppuAudit : null;
  const hasCustomMountedSprites = Boolean(
    activeProject.anatomy.modularSprites?.enabled ||
      activeProject.anatomy.sprites.bodyAtlas.enabled ||
      activeProject.id === 'chalkjaw-stalker',
  );
  const ppuLockEnabled = effectiveRig ? effectiveRig.ppuLock !== false : true;
  const texelGridStepPx = zoomMode === '3x' ? 3 : zoomMode === '2x' ? 2 : 0;

  const canvasZoomStyle: React.CSSProperties =
    zoomMode === 'fit'
      ? { maxWidth: '100%', maxHeight: '100%', width: 'auto', height: 'auto', aspectRatio: '1400 / 800' }
      : zoomMode === '1x'
        ? { width: 1400, height: 800, flexShrink: 0 }
        : zoomMode === '2x'
          ? { width: 2800, height: 1600, flexShrink: 0 }
          : { width: 4200, height: 2400, flexShrink: 0 };

  return (
    <div className="flex h-full flex-col overflow-hidden bg-[#141518]">
      {/* ==================================================================== */}
      {/* TOP BAR: Room Picker · Real 38-Palette Picker · Zoom · Play · Export */}
      {/* ==================================================================== */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#2e3138] bg-[#1f2126] px-3.5 py-2">
        <div className="flex flex-wrap items-center gap-2">
          {/* Room Picker */}
          <div className="flex items-center gap-1.5">
            <span className="text-[11px] font-medium text-zinc-400">Room</span>
            <select
              aria-label="Rain World Room"
              value={selectedRoomId}
              onChange={(e) => handleRoomSelect(e.target.value)}
              className="rounded-md border border-[#2e3138] bg-[#18191c] px-2.5 py-1 text-[12px] text-zinc-100 focus:border-cyan-500/70 focus:outline-none"
            >
              {roomsGrouped.map(([region, rooms]) => (
                <optgroup key={region} label={region}>
                  {rooms.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.name} (Pal {r.defaultPalette})
                    </option>
                  ))}
                </optgroup>
              ))}
              <optgroup label="Fallback">
                <option value={PROCEDURAL_ROOM_ID}>Procedural Test Chamber</option>
              </optgroup>
            </select>
          </div>

          {/* 38-Palette Picker with Live Swatch Dots */}
          <div className="relative flex items-center gap-1.5">
            <span className="text-[11px] font-medium text-zinc-400">Palette</span>
            <button
              type="button"
              onClick={() => setPaletteMenuOpen((v) => !v)}
              className="inline-flex items-center gap-2 rounded-md border border-[#2e3138] bg-[#18191c] px-2.5 py-1 text-[12px] text-zinc-100 hover:border-cyan-500/60"
            >
              {activePaletteMeta && (
                <span className="inline-flex items-center gap-0.5">
                  <span
                    className="h-2.5 w-2.5 rounded-full border border-black/40"
                    style={{ backgroundColor: activePaletteMeta.colors.sky }}
                  />
                  <span
                    className="h-2.5 w-2.5 rounded-full border border-black/40"
                    style={{ backgroundColor: activePaletteMeta.colors.sunlight }}
                  />
                  <span
                    className="h-2.5 w-2.5 rounded-full border border-black/40"
                    style={{ backgroundColor: activePaletteMeta.colors.waterSurface }}
                  />
                </span>
              )}
              <span className="font-mono text-[11px] text-cyan-300">#{selectedPaletteIdx}</span>
              <span className="max-w-[150px] truncate">
                {activePaletteMeta?.name ?? `Palette ${selectedPaletteIdx}`}
              </span>
              <ChevronDown className="h-3.5 w-3.5 text-zinc-400" />
            </button>

            <button
              type="button"
              onClick={handleApplyRoomDefaultPalette}
              title="Reset palette & darkness to selected room's authentic Rain World defaults"
              className="rounded-md border border-[#2e3138] bg-[#272a30] px-2 py-1 text-[11px] font-medium text-zinc-200 hover:border-cyan-500/50 hover:text-cyan-200"
            >
              Room Default
            </button>

            {paletteMenuOpen && (
              <>
                <div className="fixed inset-0 z-30" onClick={() => setPaletteMenuOpen(false)} />
                <div className="absolute left-0 top-full z-40 mt-1 w-80 rounded-lg border border-[#3a3e48] bg-[#1f2126] shadow-2xl">
                  <div className="border-b border-[#2e3138] p-2">
                    <input
                      type="text"
                      value={paletteSearch}
                      onChange={(e) => setPaletteSearch(e.target.value)}
                      placeholder="Filter 38 Rain World palettes (e.g. Shaded, 10, Five Pebbles)..."
                      autoFocus
                      className="w-full rounded border border-[#2e3138] bg-[#18191c] px-2.5 py-1 text-[12px] text-zinc-100 placeholder:text-zinc-500 focus:border-cyan-500/70 focus:outline-none"
                    />
                  </div>
                  <div className="max-h-72 overflow-y-auto p-1 space-y-0.5">
                    {filteredPalettes.map((pal) => {
                      const active = pal.index === selectedPaletteIdx;
                      return (
                        <button
                          key={pal.index}
                          type="button"
                          onClick={() => {
                            setSelectedPaletteIdx(pal.index);
                            setPaletteMenuOpen(false);
                          }}
                          className={`flex w-full items-center justify-between gap-2 rounded px-2 py-1.5 text-left text-[12px] ${
                            active
                              ? 'bg-cyan-500/20 text-cyan-100'
                              : 'text-zinc-200 hover:bg-[#272a30]'
                          }`}
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            <span className="inline-flex items-center gap-0.5 shrink-0">
                              <span
                                className="h-3 w-3 rounded-sm border border-black/40"
                                style={{ backgroundColor: pal.colors.sky }}
                              />
                              <span
                                className="h-3 w-3 rounded-sm border border-black/40"
                                style={{ backgroundColor: pal.colors.sunlight }}
                              />
                              <span
                                className="h-3 w-3 rounded-sm border border-black/40"
                                style={{ backgroundColor: pal.colors.shade }}
                              />
                              <span
                                className="h-3 w-3 rounded-sm border border-black/40"
                                style={{ backgroundColor: pal.colors.waterSurface }}
                              />
                            </span>
                            <span className="font-mono text-[11px] text-cyan-300 shrink-0 w-7">
                              #{pal.index}
                            </span>
                            <div className="min-w-0">
                              <div className="truncate font-medium">{pal.name}</div>
                              <div className="truncate text-[10px] text-zinc-500">
                                {pal.regionHint}
                              </div>
                            </div>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </>
            )}
          </div>
        </div>

        {/* Right Top Controls: Zoom · Play/Pause · Edit Anatomy · Export PNG */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center rounded-md border border-[#2e3138] bg-[#18191c] p-0.5 text-[11px]">
            {ZOOM_MODES.map((zm) => (
              <button
                key={zm.id}
                type="button"
                title={zm.title}
                onClick={() => setZoomMode(zm.id)}
                className={`rounded px-2 py-1 font-medium transition-colors ${
                  zoomMode === zm.id
                    ? 'bg-cyan-500/20 text-cyan-200'
                    : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                {zm.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => setPlaying((p) => !p)}
            className={`inline-flex items-center gap-1 rounded-md border px-2.5 py-1 text-[12px] font-medium ${
              playing
                ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-200 hover:bg-emerald-500/25'
                : 'border-amber-500/40 bg-amber-500/15 text-amber-200 hover:bg-amber-500/25'
            }`}
          >
            {playing ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
            {playing ? 'Pause' : 'Play'}
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('anatomy')}
            className="inline-flex items-center gap-1 rounded-md border border-[#2e3138] bg-[#272a30] px-2.5 py-1 text-[12px] font-medium text-zinc-200 hover:border-cyan-500/50 hover:text-cyan-200"
          >
            <Pencil className="h-3.5 w-3.5" />
            Edit Anatomy
          </button>

          <button
            type="button"
            onClick={handleExportPng}
            className="inline-flex items-center gap-1.5 rounded-md border border-cyan-500/45 bg-cyan-500/20 px-3 py-1 text-[12px] font-semibold text-cyan-100 hover:bg-cyan-500/30"
          >
            <Camera className="h-3.5 w-3.5" />
            Export Render PNG
          </button>
        </div>
      </div>

      {/* ==================================================================== */}
      {/* BODY: Center Pixel-Native Viewport + Right Control Panel             */}
      {/* ==================================================================== */}
      <div className="flex flex-1 min-h-0 overflow-hidden">
        {/* Center Rain World Viewport */}
        <div className="relative flex flex-1 min-w-0 flex-col overflow-hidden bg-[#0b0c0f]">
          <div
            ref={viewportScrollRef}
            className={`flex flex-1 min-h-0 ${
              zoomMode === 'fit'
                ? 'items-center justify-center overflow-hidden p-3'
                : 'items-start justify-start overflow-auto p-4'
            }`}
          >
            <div
              className={`relative inline-flex items-center justify-center ${
                zoomMode === 'fit' ? 'max-h-full max-w-full' : 'shrink-0'
              }`}
              style={zoomMode === 'fit' ? undefined : canvasZoomStyle}
            >
              <canvas
                ref={displayCanvasRef}
                width={1400}
                height={800}
                onPointerMove={handleCanvasPointerMove}
                onPointerLeave={handleCanvasPointerLeave}
                onClick={handleCanvasClick}
                style={
                  zoomMode === 'fit'
                    ? canvasZoomStyle
                    : { width: '100%', height: '100%', maxWidth: 'none', maxHeight: 'none' }
                }
                className="pixelated block cursor-crosshair rounded border border-[#2e3138] bg-black shadow-2xl"
              />
              {showTexelGrid && texelGridStepPx >= 2 && (
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 rounded"
                  style={{
                    backgroundImage:
                      'linear-gradient(to right, rgba(255,255,255,0.09) 1px, transparent 1px), linear-gradient(to bottom, rgba(255,255,255,0.09) 1px, transparent 1px)',
                    backgroundSize: `${texelGridStepPx}px ${texelGridStepPx}px`,
                  }}
                />
              )}
            </div>
          </div>

          {/* Subtle Corner Telemetry Pill (clickable PPU health pill) */}
          <div className="pointer-events-none absolute bottom-3 left-3 flex flex-wrap items-center gap-2 rounded-md border border-[#2e3138]/90 bg-[#14161b]/90 px-3 py-1.5 text-[11px] text-zinc-200 backdrop-blur-sm shadow-lg">
            {scaleMetrics && (
              <span className="font-mono tabular-nums text-cyan-300">
                {scaleMetrics.widthTiles.toFixed(1)}×{scaleMetrics.heightTiles.toFixed(1)} RW tiles
                {' · '}
                {scaleMetrics.slugcatRatio.toFixed(1)}× Slugcat
              </span>
            )}
            <span className="text-zinc-600">|</span>
            <button
              type="button"
              onClick={() => {
                if (activePpuAudit && activePpuAudit.overallStatus !== 'ok') {
                  setActiveTab('anatomy');
                } else {
                  void fetchPpuAudit();
                }
              }}
              title={
                activePpuAudit
                  ? `${activePpuAudit.summary} — Click to ${
                      activePpuAudit.overallStatus === 'ok'
                        ? 'refresh PPU audit'
                        : 'inspect & Normalize PPU (1:1)'
                    }`
                  : `Rain World native texel density (${RAIN_WORLD_PPU} px/tile) — click to audit`
              }
              className={`pointer-events-auto inline-flex items-center gap-1 rounded border px-1.5 py-0.5 font-mono text-[10px] font-semibold transition-colors ${
                !activePpuAudit || activePpuAudit.overallStatus === 'ok'
                  ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-200 hover:bg-emerald-500/25'
                  : activePpuAudit.overallStatus === 'warn'
                    ? 'border-amber-500/50 bg-amber-500/15 text-amber-200 hover:bg-amber-500/25'
                    : 'border-rose-500/55 bg-rose-500/20 text-rose-200 hover:bg-rose-500/30'
              }`}
            >
              {auditingPpu ? (
                <RefreshCw className="h-2.5 w-2.5 animate-spin" />
              ) : !activePpuAudit || activePpuAudit.overallStatus === 'ok' ? (
                <CheckCircle2 className="h-2.5 w-2.5" />
              ) : (
                <AlertTriangle className="h-2.5 w-2.5" />
              )}
              {!activePpuAudit
                ? `PPU: ${RAIN_WORLD_PPU} px/tile`
                : activePpuAudit.overallStatus === 'ok'
                  ? `PPU: ${activePpuAudit.targetPpu} px/tile · 1:1 OK`
                  : activePpuAudit.overallStatus === 'warn'
                    ? 'PPU Drift'
                    : 'PPU Mismatch'}
            </button>
            <span className="text-zinc-600">|</span>
            <span className="inline-flex items-center gap-1 text-zinc-300">
              <Palette className="h-3 w-3 text-amber-400" />
              Pal #{selectedPaletteIdx} ({activePaletteMeta?.name ?? 'Custom'})
            </span>
            <span className="text-zinc-600">|</span>
            <span className="text-zinc-300">
              {roomUsingProcedural ? 'Procedural Chamber' : activeRoomMeta?.name ?? selectedRoomId}
            </span>
            <span className="text-zinc-600">|</span>
            <span className="font-mono tabular-nums text-emerald-300">{fps} FPS</span>
            {(shadingRoom || loadingRenderAssets) && (
              <>
                <span className="text-zinc-600">|</span>
                <span className="inline-flex items-center gap-1 text-cyan-300">
                  <RefreshCw className="h-3 w-3 animate-spin" />
                  Shading…
                </span>
              </>
            )}
          </div>

          {/* Interactive Hint Pill */}
          <div className="pointer-events-none absolute right-3 top-3 rounded-md border border-[#2e3138]/80 bg-[#14161b]/80 px-2.5 py-1 text-[10px] text-zinc-400 backdrop-blur-sm">
            Move cursor to aim gaze/flight · Click viewport to trigger lunge · 1 RW Tile = 20px
          </div>
        </div>

        {/* Right Control Panel */}
        <aside className="w-80 shrink-0 overflow-y-auto border-l border-[#2e3138] bg-[#1f2126] p-3.5 space-y-4">
          {/* 0. Skeleton & 1:1 Scale */}
          {effectiveRig && activeProject.tier !== 'fisobs-item' && (
            <>
              <div className="space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="flex items-center gap-1.5 text-[12px] font-semibold text-zinc-100">
                    <Bone className="h-3.5 w-3.5 text-amber-400" />
                    Skeleton &amp; Scale
                  </h3>
                  <button
                    type="button"
                    onClick={() => setActiveTab('ai')}
                    title="Customize skeleton rig & locomotion parameters in AI & Behavior"
                    className="rounded border border-amber-500/40 bg-amber-500/15 px-2 py-0.5 font-mono text-[10px] font-semibold text-amber-200 hover:bg-amber-500/25"
                  >
                    {SKELETON_RIG_META[effectiveRig.skeletonRig].label}
                  </button>
                </div>
                <SliderField
                  label="Rig Scale (0.5×–3.0×)"
                  value={effectiveRig.rigScale}
                  min={0.5}
                  max={3.0}
                  step={0.05}
                  unit="×"
                  accent="amber"
                  hint="1:1 synced with Rain World C# BodyChunks & sprites next to 38px Slugcat."
                  onChange={(val) =>
                    mutateProject((draft) => {
                      draft.anatomy.locomotionRig = {
                        ...getEffectiveLocomotionRig(draft),
                        rigScale: Number(val.toFixed(2)),
                      };
                      return draft;
                    })
                  }
                />

                <ToggleRow
                  label="PPU Lock (Strict 1:1)"
                  description="Enforces 20 px/tile native FSprite scale = 1.0 to eliminate fractional mixels."
                  checked={ppuLockEnabled}
                  accent="emerald"
                  badge={
                    ppuLockEnabled ? (
                      <Lock className="h-3.5 w-3.5 text-emerald-400" />
                    ) : (
                      <Unlock className="h-3.5 w-3.5 text-zinc-500" />
                    )
                  }
                  onChange={() => void togglePpuLock()}
                />

                {hasCustomMountedSprites && Math.abs(effectiveRig.rigScale - 1.0) > 0.04 && (
                  <div className="flex items-start gap-2 rounded-md border border-amber-500/40 bg-amber-500/10 px-2.5 py-2 text-[10px] leading-snug text-amber-200">
                    <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-400" />
                    <span>
                      For exact 20 px/tile PPU harmony, re-extract PNGs at target scale rather than
                      fractionally stretching sprites.
                    </span>
                  </div>
                )}

                {activePpuAudit && activePpuAudit.overallStatus !== 'ok' && (
                  <div className="flex items-center justify-between gap-2 rounded-md border border-rose-500/35 bg-rose-500/10 px-2.5 py-1.5 text-[10px] text-rose-200">
                    <span className="truncate" title={activePpuAudit.summary}>
                      {activePpuAudit.summary}
                    </span>
                    <button
                      type="button"
                      disabled={normalizingPpu}
                      onClick={() => void handleNormalizePpu()}
                      className="inline-flex shrink-0 items-center gap-1 rounded border border-amber-400/50 bg-amber-500/20 px-2 py-0.5 text-[10px] font-semibold text-amber-100 hover:bg-amber-500/30 disabled:opacity-50"
                    >
                      <Wand2 className={`h-3 w-3 ${normalizingPpu ? 'animate-spin' : ''}`} />
                      {normalizingPpu ? 'Fixing…' : 'Normalize'}
                    </button>
                  </div>
                )}
              </div>
              <hr className="border-[#2e3138]" />
            </>
          )}

          {/* 1. Animation State */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <h3 className="flex items-center gap-1.5 text-[12px] font-semibold text-zinc-100">
                <Sparkles className="h-3.5 w-3.5 text-cyan-400" />
                Animation State
              </h3>
              <span className="rounded bg-[#272a30] px-1.5 py-0.5 font-mono text-[10px] text-zinc-400">
                {activeProject.tier}
              </span>
            </div>

            <div className="grid grid-cols-2 gap-1.5">
              {ANIMATION_STATES.map((st) => {
                const active = animationState === st.id;
                return (
                  <button
                    key={st.id}
                    type="button"
                    title={st.hint}
                    onClick={() => setAnimationState(st.id)}
                    className={`rounded-md border px-2.5 py-1.5 text-[12px] font-medium transition-colors ${
                      active
                        ? 'border-cyan-400/70 bg-cyan-500/20 text-cyan-100'
                        : 'border-[#2e3138] bg-[#18191c] text-zinc-300 hover:border-zinc-500'
                    }`}
                  >
                    {st.label}
                  </button>
                );
              })}
            </div>

            <SliderField
              label="Animation Speed"
              value={animationSpeed}
              min={0.2}
              max={2.5}
              step={0.1}
              unit="×"
              onChange={setAnimationSpeed}
            />

            <ToggleRow
              label="Follow Cursor"
              description="Aims eyes, heading, hunt lunges, and Tier 3 throws toward mouse."
              checked={followCursor}
              onChange={setFollowCursor}
            />
          </div>

          <hr className="border-[#2e3138]" />

          {/* 2. Atmosphere & Darkness */}
          <div className="space-y-2.5">
            <h3 className="flex items-center gap-1.5 text-[12px] font-semibold text-zinc-100">
              <Moon className="h-3.5 w-3.5 text-violet-400" />
              Atmosphere &amp; Darkness
            </h3>

            <SliderField
              label="Room Darkness"
              value={Math.round(darkness * 100)}
              min={0}
              max={100}
              step={1}
              unit="%"
              accent="violet"
              hint="Interpolates palette rows 0–7 (day) to rows 8–15 (night) + ambient dimming."
              onChange={(pct) => setDarkness(pct / 100)}
            />

            <div className="grid grid-cols-2 gap-1.5">
              {DARKNESS_PRESETS.map((preset) => (
                <button
                  key={preset.label}
                  type="button"
                  onClick={() => setDarkness(preset.value)}
                  className={`inline-flex items-center justify-center gap-1 rounded border px-2 py-1 text-[11px] font-medium transition-colors ${
                    Math.abs(darkness - preset.value) < 0.03
                      ? 'border-violet-400/70 bg-violet-500/20 text-violet-100'
                      : 'border-[#2e3138] bg-[#18191c] text-zinc-300 hover:border-zinc-500'
                  }`}
                >
                  {preset.value === 0 ? (
                    <Sun className="h-3 w-3 text-amber-300" />
                  ) : (
                    <Moon className="h-3 w-3 text-violet-300" />
                  )}
                  {preset.label}
                </button>
              ))}
            </div>

            <SliderField
              label="LightSource Glow"
              value={Math.round(lightGlow * 100)}
              min={0}
              max={200}
              step={5}
              unit="%"
              accent="amber"
              hint="Controls additive bioluminescent veins, eyes, angler-lure & item LightSource."
              onChange={(pct) => setLightGlow(pct / 100)}
            />

            <SliderField
              label="Depth Fog"
              value={Math.round(fogBoost * 100)}
              min={0}
              max={100}
              step={5}
              unit="%"
              hint="Atmospheric haze blend across L2/L3 room depths (18–29)."
              onChange={(pct) => setFogBoost(pct / 100)}
            />

            <ToggleRow
              label="Water Line"
              description="Overlays Rain World palette meniscus & underwater tint."
              checked={waterEnabled}
              badge={<Droplets className="h-3.5 w-3.5 text-cyan-400" />}
              onChange={setWaterEnabled}
            />

            {waterEnabled && (
              <SliderField
                label="Water Height"
                value={Math.round(waterHeightFraction * 100)}
                min={5}
                max={65}
                step={1}
                unit="%"
                onChange={(pct) => setWaterHeightFraction(pct / 100)}
              />
            )}

            <ToggleRow
              label="Watcher Ripple Aura"
              description="Renders shimmering Watcher DLC Ripple refraction waves."
              checked={watcherRipple}
              accent="violet"
              badge={<Waves className="h-3.5 w-3.5 text-violet-400" />}
              onChange={setWatcherRipple}
            />
          </div>

          <hr className="border-[#2e3138]" />

          {/* 3. In-Game References & Debug Overlays */}
          <div className="space-y-2">
            <h3 className="flex items-center gap-1.5 text-[12px] font-semibold text-zinc-100">
              <Eye className="h-3.5 w-3.5 text-emerald-400" />
              In-Game References
            </h3>

            <ToggleRow
              label="Slugcat Scale (1:1)"
              description="Survivor Slugcat (~38px tall) standing on room floor."
              checked={showSlugcat}
              accent="emerald"
              onChange={setShowSlugcat}
            />

            <ToggleRow
              label="Pink Lizard Scale (1:1)"
              description="Vanilla Pink Lizard (~128px, 20 px/tile) for size & texel density harmony."
              checked={showPinkLizardRef}
              accent="amber"
              onChange={setShowPinkLizardRef}
            />

            <ToggleRow
              label="Lantern Mouse Prey"
              description="Glowing reference Lantern Mouse (~20px) & Hunt target."
              checked={showLanternMouse}
              accent="cyan"
              onChange={setShowLanternMouse}
            />

            <ToggleRow
              label="Body Atlas Sprite"
              description="Composites uploaded single-PNG Futile atlas overlay."
              checked={showBodyAtlas}
              accent="cyan"
              badge={<Flame className="h-3.5 w-3.5 text-amber-400" />}
              onChange={setShowBodyAtlas}
            />

            <ToggleRow
              label="Hitbox / Chunk Overlay"
              description="Displays animated BodyChunk radii & spine connections."
              checked={showHitboxes}
              accent="amber"
              badge={<Crosshair className="h-3.5 w-3.5 text-amber-400" />}
              onChange={setShowHitboxes}
            />

            <ToggleRow
              label="20px Tile Grid"
              description="Native Rain World 20×20px room geometry tile grid."
              checked={showTileGrid}
              badge={<Grid className="h-3.5 w-3.5 text-zinc-400" />}
              onChange={setShowTileGrid}
            />

            <ToggleRow
              label="1px RW Texel Grid"
              description="Overlays 1px Rain World pixel boundaries (best at 2×/3×) + 20px PPU ruler."
              checked={showTexelGrid}
              accent="cyan"
              badge={<Ruler className="h-3.5 w-3.5 text-cyan-400" />}
              onChange={setShowTexelGrid}
            />

            {activeProject.tier === 'cwt-variant' && (
              <ToggleRow
                label="Compare Vanilla vs Variant"
                description={`Shows baseline 1.0× ${activeProject.cwtVariant.baseCreatureType} beside scaled CWT variant.`}
                checked={compareVanilla}
                accent="amber"
                onChange={setCompareVanilla}
              />
            )}
          </div>
        </aside>
      </div>
    </div>
  );
}
