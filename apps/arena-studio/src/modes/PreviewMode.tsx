import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Columns2,
  Image as ImageIcon,
  Loader2,
  Maximize2,
  Minimize2,
  Play,
  RefreshCw,
  Save,
  Search,
  Sparkles,
  Waves,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { EFFECT_COLOR_NAMES } from '@shared/constants';
import type { PaletteDataResponse } from '@shared/types';
import { useArenaStore } from '@/store/useArenaStore';
import { useUIStore } from '@/store/useUIStore';
import {
  compositeDrizzleToCanvas,
  computeWaterOverlayForScreen,
  loadRawScreenPixels,
  renderBeforeSplitCanvas,
  renderPaletteStripCanvas,
  sampleEffectColorSwatchCss,
  selectPrimaryDrizzleScreens,
  type LoadedRawScreen,
} from './paletteLut';

export function PreviewMode() {
  const room = useArenaStore((s) => s.room);
  const palettes = useArenaStore((s) => s.palettes);
  const paletteCache = useArenaStore((s) => s.paletteCache);
  const screens = useArenaStore((s) => s.screens);
  const renderStatus = useArenaStore((s) => s.renderStatus);
  const loadPaletteData = useArenaStore((s) => s.loadPaletteData);
  const startRender = useArenaStore((s) => s.startRender);
  const savePaletteToSettings = useArenaStore((s) => s.savePaletteToSettings);
  const generatePanorama = useArenaStore((s) => s.generatePanorama);
  const showToast = useArenaStore((s) => s.showToast);

  const preview = useUIStore((s) => s.preview);
  const setPreviewOptions = useUIStore((s) => s.setPreviewOptions);

  const [paletteQuery, setPaletteQuery] = useState('');
  const [beforeSource, setBeforeSource] = useState<'geometry' | 'raw'>('geometry');
  const [showWaterPreview, setShowWaterPreview] = useState(true);
  const [zoom, setZoom] = useState<number | null>(null); // null = auto-fit to stage
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [panning, setPanning] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);
  const [screenBust, setScreenBust] = useState(() => Date.now());
  const [rawScreen, setRawScreen] = useState<LoadedRawScreen | null>(null);
  const [screenLoading, setScreenLoading] = useState(false);
  const [screenError, setScreenError] = useState<string | null>(null);
  const [lutMs, setLutMs] = useState<number | null>(null);
  const [effectColorsData, setEffectColorsData] = useState<PaletteDataResponse | null>(null);
  const [stageSize, setStageSize] = useState({ width: 960, height: 540 });
  const [draggingSplit, setDraggingSplit] = useState(false);

  const stageRef = useRef<HTMLDivElement>(null);
  const compareBoxRef = useRef<HTMLDivElement>(null);
  const beforeCanvasRef = useRef<HTMLCanvasElement>(null);
  const afterCanvasRef = useRef<HTMLCanvasElement>(null);
  const panStartRef = useRef<{ clientX: number; clientY: number; panX: number; panY: number } | null>(null);
  const stripCanvasRef = useRef<HTMLCanvasElement>(null);

  const drizzleScreens = useMemo(
    () => selectPrimaryDrizzleScreens(screens, room?.name),
    [screens, room?.name]
  );

  // Determine effective screen selection key (defaults to Full Scene Panorama when multiple Drizzle screens exist)
  const activeScreenKey = useMemo(() => {
    if (preview.viewMode === 'panorama' && drizzleScreens.length > 0) {
      return '__full_panorama__';
    }
    if (preview.screenFile && screens.some((s) => s.file === preview.screenFile)) {
      return preview.screenFile;
    }
    if (drizzleScreens.length > 1) return '__full_panorama__';
    if (drizzleScreens.length === 1) return drizzleScreens[0].file;
    return screens[0]?.file ?? null;
  }, [preview.viewMode, preview.screenFile, drizzleScreens, screens]);

  // Load effectcolors.png palette LUT once
  useEffect(() => {
    if (!palettes.hasEffectColorsPng) return;
    let cancelled = false;
    void loadPaletteData('effectcolors')
      .then((data) => {
        if (!cancelled) setEffectColorsData(data);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [palettes.hasEffectColorsPng, loadPaletteData]);

  // Bust screen cache whenever render finishes
  useEffect(() => {
    if (renderStatus.state === 'done' && renderStatus.finishedAt) {
      setScreenBust(Date.now());
    }
  }, [renderStatus.state, renderStatus.finishedAt]);

  // Rock-solid ResizeObserver so split-screen container NEVER collapses to 0x0
  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    const update = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        setStageSize({ width: rect.width, height: rect.height });
      }
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, [fullscreen]);

  // Load raw pixels for selected camera or Full Scene Panorama
  useEffect(() => {
    if (!activeScreenKey) {
      setRawScreen(null);
      setScreenError(null);
      return;
    }
    let cancelled = false;
    setScreenLoading(true);
    setScreenError(null);
    void loadRawScreenPixels(activeScreenKey, room, screens, screenBust)
      .then((loaded) => {
        if (!cancelled) {
          setRawScreen(loaded);
          setScreenLoading(false);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setScreenError(err instanceof Error ? err.message : String(err));
          setRawScreen(null);
          setScreenLoading(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [activeScreenKey, room, screens, screenBust]);

  // Re-render Before canvas whenever rawScreen, room, or beforeSource changes
  useEffect(() => {
    if (!rawScreen || !beforeCanvasRef.current) return;
    renderBeforeSplitCanvas(beforeCanvasRef.current, room, rawScreen, beforeSource);
  }, [rawScreen, room, beforeSource]);

  // Live 60 FPS Rain World LevelColor LUT Compositor
  useEffect(() => {
    let cancelled = false;
    let rafId = 0;

    const run = async () => {
      try {
        const palA = await loadPaletteData(preview.palette);
        const palB =
          preview.fadePalette !== null && preview.fadeStrength > 0
            ? await loadPaletteData(preview.fadePalette)
            : null;
        if (cancelled) return;

        rafId = requestAnimationFrame(() => {
          if (cancelled) return;
          if (stripCanvasRef.current) {
            renderPaletteStripCanvas(
              stripCanvasRef.current,
              palA,
              palB,
              preview.fadePalette !== null ? preview.fadeStrength : 0
            );
          }
          if (rawScreen && afterCanvasRef.current) {
            const ms = compositeDrizzleToCanvas(afterCanvasRef.current, rawScreen, {
              palA,
              palB,
              fade: preview.fadePalette !== null ? preview.fadeStrength : 0,
              darkness: preview.darkness,
              ecImg: effectColorsData,
              effectColorA: preview.effectColorA,
              effectColorB: preview.effectColorB,
              water: showWaterPreview ? computeWaterOverlayForScreen(room, rawScreen) : null,
            });
            setLutMs(ms);
          }
        });
      } catch (err) {
        if (!cancelled) {
          showToast(
            `Palette load error: ${err instanceof Error ? err.message : String(err)}`,
            'error'
          );
        }
      }
    };

    void run();
    return () => {
      cancelled = true;
      if (rafId) cancelAnimationFrame(rafId);
    };
  }, [
    rawScreen,
    room,
    showWaterPreview,
    preview.palette,
    preview.fadePalette,
    preview.fadeStrength,
    preview.darkness,
    preview.effectColorA,
    preview.effectColorB,
    effectColorsData,
    loadPaletteData,
    showToast,
  ]);

  // Interactive Split-Screen Dragging
  const updateSplitFromClientX = useCallback(
    (clientX: number) => {
      const box = compareBoxRef.current;
      if (!box) return;
      const rect = box.getBoundingClientRect();
      if (rect.width <= 0) return;
      const ratio = Math.max(0.02, Math.min(0.98, (clientX - rect.left) / rect.width));
      setPreviewOptions({ splitRatio: ratio });
    },
    [setPreviewOptions]
  );

  useEffect(() => {
    if (!draggingSplit) return;
    const onMove = (e: PointerEvent) => updateSplitFromClientX(e.clientX);
    const onUp = () => setDraggingSplit(false);
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
  }, [draggingSplit, updateSplitFromClientX]);

  // Compute fit scale & effective zoom + pan transform for Preview Stage
  const fitScale = useMemo(() => {
    if (!rawScreen || rawScreen.width <= 0 || rawScreen.height <= 0) return 1;
    const padW = Math.max(240, stageSize.width - 32);
    const padH = Math.max(180, stageSize.height - 32);
    return Math.min(padW / rawScreen.width, padH / rawScreen.height);
  }, [rawScreen, stageSize]);

  const effectiveZoom = zoom ?? fitScale;

  const displayBox = useMemo(() => {
    if (!rawScreen) return { width: 0, height: 0 };
    return {
      width: Math.max(40, Math.round(rawScreen.width * effectiveZoom)),
      height: Math.max(30, Math.round(rawScreen.height * effectiveZoom)),
    };
  }, [rawScreen, effectiveZoom]);

  // Reset to clean fit when switching screens
  useEffect(() => {
    setZoom(null);
    setPan({ x: 0, y: 0 });
  }, [activeScreenKey]);

  const zoomToPoint = useCallback(
    (nextZoomRaw: number, clientX?: number, clientY?: number) => {
      const el = stageRef.current;
      const oldZoom = zoom ?? fitScale;
      const clamped = Math.max(0.05, Math.min(8, nextZoomRaw));
      if (!el || oldZoom <= 0) {
        setZoom(clamped);
        return;
      }
      const rect = el.getBoundingClientRect();
      const cx = (clientX ?? rect.left + rect.width / 2) - (rect.left + rect.width / 2);
      const cy = (clientY ?? rect.top + rect.height / 2) - (rect.top + rect.height / 2);
      const ratio = clamped / oldZoom;
      setPan((prev) => ({
        x: cx - (cx - prev.x) * ratio,
        y: cy - (cy - prev.y) * ratio,
      }));
      setZoom(clamped);
    },
    [zoom, fitScale]
  );

  // Smooth cursor-anchored mouse-wheel zoom on Preview Stage
  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      if (!rawScreen) return;
      e.preventDefault();
      const current = zoom ?? fitScale;
      const factor = Math.exp(-e.deltaY * 0.0014);
      zoomToPoint(current * factor, e.clientX, e.clientY);
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [rawScreen, zoom, fitScale, zoomToPoint]);

  // Smooth drag-to-pan on Preview Stage
  useEffect(() => {
    if (!panning) return;
    const onMove = (e: PointerEvent) => {
      const start = panStartRef.current;
      if (!start) return;
      setPan({
        x: start.panX + (e.clientX - start.clientX),
        y: start.panY + (e.clientY - start.clientY),
      });
    };
    const onUp = () => {
      setPanning(false);
      panStartRef.current = null;
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
  }, [panning]);

  const paletteIndices = useMemo(() => {
    const all = palettes.indices.length > 0 ? palettes.indices : Array.from({ length: 126 }, (_, i) => i);
    const q = paletteQuery.trim();
    if (!q) return all;
    return all.filter((idx) => String(idx).includes(q));
  }, [palettes.indices, paletteQuery]);

  const stepPalette = (delta: number) => {
    const all = palettes.indices.length > 0 ? palettes.indices : Array.from({ length: 126 }, (_, i) => i);
    const pos = all.indexOf(preview.palette);
    const nextPos = pos < 0 ? 0 : (pos + delta + all.length) % all.length;
    setPreviewOptions({ palette: all[nextPos] });
  };

  const handleSavePalette = async () => {
    await savePaletteToSettings({
      palette: preview.palette,
      fadePalette: preview.fadePalette,
      fadeStrength: preview.fadePalette !== null ? preview.fadeStrength : 0,
      effectColorA: preview.effectColorA,
      effectColorB: preview.effectColorB,
    });
  };

  const isRendering = renderStatus.state === 'rendering';

  return (
    <div className="flex-1 min-h-0 flex overflow-hidden bg-[#18191c]">
      {/* Left Control Sidebar (hidden in fullscreen) */}
      {!fullscreen && (
        <aside className="w-[300px] bg-[#1f2126] border-r border-zinc-800 flex flex-col min-h-0 shrink-0">
          <div className="p-3 border-b border-zinc-800 bg-[#1b1d22] space-y-2 shrink-0">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-cyan-400">
                Screen & Panorama Source
              </span>
              <button
                type="button"
                onClick={() => setScreenBust(Date.now())}
                title="Reload screen PNGs from disk"
                className="p-1 rounded hover:bg-[#272a30] text-zinc-400 hover:text-zinc-100 cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" />
              </button>
            </div>

            <select
              value={activeScreenKey ?? ''}
              onChange={(e) => {
                const val = e.target.value;
                if (val === '__full_panorama__') {
                  setPreviewOptions({ viewMode: 'panorama' });
                } else {
                  setPreviewOptions({ viewMode: 'screen', screenFile: val });
                }
              }}
              className="w-full h-8 px-2 rounded bg-[#141518] border border-zinc-700 text-xs text-zinc-100 outline-none focus:border-cyan-500"
            >
              {drizzleScreens.length > 0 && (
                <option value="__full_panorama__">
                  ★ Full Scene Panorama ({drizzleScreens.length} cams · Live LUT)
                </option>
              )}
              {drizzleScreens.map((scr, idx) => (
                <option key={scr.file} value={scr.file}>
                  Cam {scr.screenIndex ?? idx + 1} — {scr.file} ({scr.width}×{scr.height})
                </option>
              ))}
              {screens
                .filter((s) => !s.isDrizzleScreen && !s.isThumb)
                .map((scr) => (
                  <option key={scr.file} value={scr.file}>
                    Static PNG — {scr.file} ({scr.width}×{scr.height})
                  </option>
                ))}
            </select>

            {drizzleScreens.length > 1 && (
              <button
                type="button"
                onClick={() =>
                  void generatePanorama({
                    applyPalette: true,
                    palette: preview.palette,
                    fadePalette: preview.fadePalette,
                    fadeStrength: preview.fadeStrength,
                    effectColorA: preview.effectColorA,
                    effectColorB: preview.effectColorB,
                    darkness: preview.darkness,
                  })
                }
                className="w-full h-7 rounded bg-[#272a30] hover:bg-[#32363f] border border-zinc-700/80 text-[11px] text-amber-300 inline-flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Sparkles className="w-3 h-3" />
                Export Stitched Panorama PNG
              </button>
            )}
          </div>

          {/* Palette LUT Strip & Controls */}
          <div className="flex-1 min-h-0 overflow-y-auto p-3 space-y-4">
            {/* Active Palette Strip Preview */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-semibold text-zinc-200">
                  Primary Palette #{preview.palette}
                </span>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => stepPalette(-1)}
                    className="w-6 h-6 rounded bg-[#272a30] hover:bg-[#32363f] flex items-center justify-center text-zinc-300 cursor-pointer"
                    title="Previous Palette"
                  >
                    <ChevronLeft className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => stepPalette(1)}
                    className="w-6 h-6 rounded bg-[#272a30] hover:bg-[#32363f] flex items-center justify-center text-zinc-300 cursor-pointer"
                    title="Next Palette"
                  >
                    <ChevronRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              <canvas
                ref={stripCanvasRef}
                width={32}
                height={16}
                className="w-full h-14 rounded border border-zinc-700 pixelated bg-black"
              />

              {/* Searchable 126 Palette Picker */}
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-zinc-500 absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={paletteQuery}
                  onChange={(e) => setPaletteQuery(e.target.value)}
                  placeholder={`Filter ${palettes.indices.length || 126} palettes by #…`}
                  className="w-full h-7 pl-8 pr-2 rounded bg-[#141518] border border-zinc-700 text-xs text-zinc-100 placeholder:text-zinc-500 outline-none focus:border-cyan-500"
                />
              </div>

              <div className="grid grid-cols-5 gap-1 max-h-36 overflow-y-auto p-1 rounded bg-[#141518] border border-zinc-800">
                {paletteIndices.map((palIdx) => {
                  const cached = paletteCache[String(palIdx)];
                  const sky = cached?.swatches?.sky;
                  const l1 = cached?.swatches?.l1Lit;
                  const active = preview.palette === palIdx;
                  return (
                    <button
                      key={palIdx}
                      type="button"
                      onClick={() => setPreviewOptions({ palette: palIdx })}
                      className={`h-7 rounded text-[11px] font-mono relative overflow-hidden border transition-all cursor-pointer ${
                        active
                          ? 'border-cyan-400 text-white font-bold ring-1 ring-cyan-400/60 bg-cyan-500/20'
                          : 'border-zinc-800 text-zinc-300 hover:border-zinc-500 bg-[#22252c]'
                      }`}
                    >
                      {sky && l1 && (
                        <span
                          className="absolute inset-x-0 bottom-0 h-1.5"
                          style={{
                            background: `linear-gradient(90deg, rgb(${sky[0]},${sky[1]},${sky[2]}), rgb(${l1[0]},${l1[1]},${l1[2]}))`,
                          }}
                        />
                      )}
                      <span className="relative z-10">{palIdx}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Fade Palette & Darkness */}
            <div className="space-y-2.5 pt-2 border-t border-zinc-800">
              <label className="block">
                <span className="block text-[11px] text-zinc-400 mb-1">Fade Palette (Optional)</span>
                <select
                  value={preview.fadePalette ?? ''}
                  onChange={(e) =>
                    setPreviewOptions({
                      fadePalette: e.target.value === '' ? null : Number(e.target.value),
                      fadeStrength:
                        e.target.value === ''
                          ? 0
                          : preview.fadeStrength > 0
                            ? preview.fadeStrength
                            : 0.35,
                    })
                  }
                  className="w-full h-7 px-2 rounded bg-[#141518] border border-zinc-700 text-xs text-zinc-100"
                >
                  <option value="">None (Single Palette)</option>
                  {(palettes.indices.length > 0 ? palettes.indices : Array.from({ length: 126 }, (_, i) => i)).map(
                    (idx) => (
                      <option key={idx} value={idx}>
                        Palette #{idx}
                      </option>
                    )
                  )}
                </select>
              </label>

              <label className="block">
                <div className="flex justify-between text-[11px] text-zinc-400 mb-1">
                  <span>Fade Strength</span>
                  <span className="font-mono text-cyan-300 tabular-nums">
                    {Math.round(preview.fadeStrength * 100)}%
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.02}
                  disabled={preview.fadePalette === null}
                  value={preview.fadeStrength}
                  onChange={(e) => setPreviewOptions({ fadeStrength: Number(e.target.value) })}
                  className="studio-slider w-full disabled:opacity-40"
                />
              </label>

              <label className="block">
                <div className="flex justify-between text-[11px] text-zinc-400 mb-1">
                  <span>Darkness (Day ↔ Night Row)</span>
                  <span className="font-mono text-amber-300 tabular-nums">
                    {Math.round(preview.darkness * 100)}%
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.02}
                  value={preview.darkness}
                  onChange={(e) => setPreviewOptions({ darkness: Number(e.target.value) })}
                  className="studio-slider amber w-full"
                />
              </label>
            </div>

            {/* Effect Colors A & B */}
            <div className="space-y-2 pt-2 border-t border-zinc-800">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                Effect Colors (0–19)
              </div>
              {(
                [
                  ['EffectColorA', 'effectColorA', preview.effectColorA],
                  ['EffectColorB', 'effectColorB', preview.effectColorB],
                ] as const
              ).map(([label, key, value]) => (
                <label key={key} className="block">
                  <div className="flex items-center justify-between text-[11px] text-zinc-400 mb-1">
                    <span>{label}</span>
                    <span
                      className="w-4 h-3 rounded-sm border border-zinc-600"
                      style={{
                        backgroundColor: sampleEffectColorSwatchCss(effectColorsData, value),
                      }}
                    />
                  </div>
                  <select
                    value={value}
                    onChange={(e) => setPreviewOptions({ [key]: Number(e.target.value) })}
                    className="w-full h-7 px-2 rounded bg-[#141518] border border-zinc-700 text-xs text-zinc-100"
                  >
                    {EFFECT_COLOR_NAMES.map((ec) => (
                      <option key={ec.index} value={ec.index}>
                        {ec.index}: {ec.name}
                      </option>
                    ))}
                  </select>
                </label>
              ))}
            </div>

            {/* Aesthetic Taste Telemetry */}
            {rawScreen && rawScreen.isLiveDrizzle && (
              <div className="p-2.5 rounded bg-[#141518] border border-zinc-800 space-y-1.5 text-[11px]">
                <div className="flex items-center justify-between text-zinc-400">
                  <span className="font-semibold uppercase tracking-wider text-[10px]">
                    Drizzle Taste Telemetry
                  </span>
                  {lutMs !== null && (
                    <span className="font-mono text-[10px] text-emerald-400">
                      LUT {lutMs.toFixed(1)} ms
                    </span>
                  )}
                </div>
                <div className="grid grid-cols-2 gap-1.5 font-mono text-[10px]">
                  <div className="p-1.5 rounded bg-[#1f2126]">
                    <span className="text-zinc-500">Sky:</span>{' '}
                    <span
                      className={
                        rawScreen.metrics.skyPercent >= 8 && rawScreen.metrics.skyPercent <= 40
                          ? 'text-emerald-300'
                          : 'text-amber-300'
                      }
                    >
                      {rawScreen.metrics.skyPercent}%
                    </span>
                  </div>
                  <div className="p-1.5 rounded bg-[#1f2126]">
                    <span className="text-zinc-500">Sunlit:</span>{' '}
                    <span
                      className={
                        rawScreen.metrics.sunlitPercent >= 18 &&
                        rawScreen.metrics.sunlitPercent <= 72
                          ? 'text-emerald-300'
                          : 'text-amber-300'
                      }
                    >
                      {rawScreen.metrics.sunlitPercent}%
                    </span>
                  </div>
                  <div className="p-1.5 rounded bg-[#1f2126] col-span-2">
                    <span className="text-zinc-500">L1 : L2 : L3:</span>{' '}
                    <span className="text-cyan-300">
                      {rawScreen.metrics.l1Percent} : {rawScreen.metrics.l2Percent} :{' '}
                      {rawScreen.metrics.l3Percent}
                    </span>
                  </div>
                  <div className="p-1.5 rounded bg-[#1f2126] col-span-2">
                    <span className="text-zinc-500">Effect Coverage:</span>{' '}
                    <span className="text-purple-300">{rawScreen.metrics.effectPercent}%</span>
                  </div>
                </div>
              </div>
            )}
          </div>
        </aside>
      )}

      {/* Main Live Preview Stage */}
      <div className="flex-1 min-w-0 flex flex-col overflow-hidden">
        {/* Top Preview Action Toolbar */}
        <div className="h-10 bg-[#1f2126] border-b border-zinc-800 px-3 flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <button
              type="button"
              disabled={!room || isRendering}
              onClick={() => void startRender()}
              className="h-7 px-3 rounded bg-cyan-500 hover:bg-cyan-400 text-zinc-950 font-semibold text-xs inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              {isRendering ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Play className="w-3 h-3 fill-current" />
              )}
              {isRendering
                ? `Rendering ${Math.round(renderStatus.percent ?? 0)}%${
                    (renderStatus.totalCameras ?? 0) > 0
                      ? ` (${Math.min(renderStatus.completedCameras ?? 0, renderStatus.totalCameras ?? 0)}/${renderStatus.totalCameras})`
                      : '…'
                  }`
                : 'Render with Drizzle'}
            </button>

            <button
              type="button"
              disabled={!room}
              onClick={() => void handleSavePalette()}
              className="h-7 px-3 rounded bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/50 text-amber-200 font-semibold text-xs inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-40"
            >
              <Save className="w-3.5 h-3.5" />
              Save Palette to _settings.txt
            </button>

            {rawScreen && (
              <span className="text-[11px] font-mono text-zinc-400 truncate hidden xl:inline">
                {rawScreen.label} · {rawScreen.width}×{rawScreen.height}px
              </span>
            )}
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {room?.water.hasWater && (
              <button
                type="button"
                onClick={() => setShowWaterPreview((v) => !v)}
                className={`h-7 px-2.5 rounded text-xs font-medium inline-flex items-center gap-1.5 border cursor-pointer ${
                  showWaterPreview
                    ? 'bg-sky-500/20 border-sky-500/60 text-sky-200'
                    : 'bg-[#272a30] border-zinc-700/80 text-zinc-400 hover:text-white'
                }`}
                title="Toggle live Rain World palette water shader preview (Drizzle PNGs never bake dynamic water)"
              >
                <Waves className="w-3.5 h-3.5" />
                Water {room.water.isWaterInFront ? '(In Front)' : '(Behind L1)'}
              </button>
            )}

            <button
              type="button"
              onClick={() => setPreviewOptions({ splitCompare: !preview.splitCompare })}
              className={`h-7 px-2.5 rounded text-xs font-medium inline-flex items-center gap-1.5 border cursor-pointer ${
                preview.splitCompare
                  ? 'bg-cyan-500/20 border-cyan-500/60 text-cyan-200'
                  : 'bg-[#272a30] border-zinc-700/80 text-zinc-300 hover:text-white'
              }`}
            >
              <Columns2 className="w-3.5 h-3.5" />
              Before / After Split
            </button>

            {preview.splitCompare && (
              <select
                value={beforeSource}
                onChange={(e) => setBeforeSource(e.target.value as 'geometry' | 'raw')}
                className="h-7 px-2 rounded bg-[#272a30] border border-zinc-700 text-xs text-zinc-200"
              >
                <option value="geometry">Before: Geometry Mockup</option>
                <option value="raw">Before: Raw Drizzle Buffer</option>
              </select>
            )}

            <div className="inline-flex items-center rounded bg-[#272a30] border border-zinc-700/80 overflow-hidden">
              <button
                type="button"
                onClick={() => zoomToPoint(effectiveZoom / 1.25)}
                title="Zoom Out (Scroll Down)"
                className="h-7 w-7 hover:bg-[#32363f] text-zinc-300 flex items-center justify-center cursor-pointer"
              >
                <ZoomOut className="w-3.5 h-3.5" />
              </button>
              <span
                className="px-2 text-[11px] font-mono text-zinc-200 select-none min-w-[46px] text-center"
                title="Mouse wheel to zoom · Drag to pan"
              >
                {Math.round(effectiveZoom * 100)}%
              </span>
              <button
                type="button"
                onClick={() => zoomToPoint(effectiveZoom * 1.25)}
                title="Zoom In (Scroll Up)"
                className="h-7 w-7 hover:bg-[#32363f] text-zinc-300 flex items-center justify-center cursor-pointer"
              >
                <ZoomIn className="w-3.5 h-3.5" />
              </button>
            </div>

            <button
              type="button"
              onClick={() => {
                setZoom(null);
                setPan({ x: 0, y: 0 });
              }}
              className={`h-7 px-2 rounded border text-xs font-mono cursor-pointer ${
                zoom === null
                  ? 'bg-cyan-500/20 border-cyan-500/60 text-cyan-200'
                  : 'bg-[#272a30] hover:bg-[#32363f] border-zinc-700/80 text-zinc-300'
              }`}
            >
              Fit
            </button>

            <button
              type="button"
              onClick={() => {
                setZoom(1);
                setPan({ x: 0, y: 0 });
              }}
              className={`h-7 px-2 rounded border text-xs font-mono cursor-pointer ${
                zoom === 1
                  ? 'bg-cyan-500/20 border-cyan-500/60 text-cyan-200'
                  : 'bg-[#272a30] hover:bg-[#32363f] border-zinc-700/80 text-zinc-300'
              }`}
            >
              1:1
            </button>

            <button
              type="button"
              onClick={() => setFullscreen(!fullscreen)}
              title={fullscreen ? 'Exit Preview Fullscreen' : 'Expand Preview Fullscreen'}
              className="h-7 w-7 rounded bg-[#272a30] hover:bg-[#32363f] border border-zinc-700/80 text-zinc-300 flex items-center justify-center cursor-pointer"
            >
              {fullscreen ? (
                <Minimize2 className="w-3.5 h-3.5" />
              ) : (
                <Maximize2 className="w-3.5 h-3.5" />
              )}
            </button>
          </div>
        </div>

        {/* Measured Zoomable & Pannable Split-Screen Canvas Stage */}
        <div
          ref={stageRef}
          onContextMenu={(e) => e.preventDefault()}
          onPointerDown={(e) => {
            if (!rawScreen || draggingSplit) return;
            if (e.button === 0 || e.button === 1 || e.button === 2) {
              e.preventDefault();
              setPanning(true);
              panStartRef.current = {
                clientX: e.clientX,
                clientY: e.clientY,
                panX: pan.x,
                panY: pan.y,
              };
            }
          }}
          className={`flex-1 min-h-0 overflow-hidden studio-checkerboard flex items-center justify-center p-4 relative select-none ${
            rawScreen ? (panning ? 'cursor-grabbing' : 'cursor-grab') : ''
          }`}
        >
          {screenLoading && (
            <div className="flex flex-col items-center gap-2 text-zinc-400">
              <Loader2 className="w-7 h-7 text-cyan-400 animate-spin" />
              <span className="text-xs font-mono">Loading Drizzle pixels…</span>
            </div>
          )}

          {!screenLoading && screenError && (
            <div className="max-w-md bg-[#1f2126] border border-red-800/70 rounded-lg p-5 text-center space-y-2">
              <p className="text-xs text-red-300 font-mono">{screenError}</p>
            </div>
          )}

          {!screenLoading && !screenError && !rawScreen && (
            <div className="max-w-md bg-[#1f2126] border border-zinc-800 rounded-lg p-6 text-center space-y-3 shadow-2xl">
              <div className="w-11 h-11 rounded-lg bg-cyan-500/10 border border-cyan-500/30 flex items-center justify-center mx-auto">
                <ImageIcon className="w-5 h-5 text-cyan-400" />
              </div>
              <h3 className="text-sm font-semibold text-zinc-100">No Rendered Screens Yet</h3>
              <p className="text-xs text-zinc-400 leading-relaxed">
                Click <strong>Render with Drizzle</strong> to compile your Arena geometry, tiles,
                props, effects, and lightmap into live Rain World `LevelColor` buffers!
              </p>
              <button
                type="button"
                disabled={!room || isRendering}
                onClick={() => void startRender()}
                className="px-4 py-2 rounded bg-cyan-500 hover:bg-cyan-400 text-zinc-950 font-semibold text-xs inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <Play className="w-3.5 h-3.5 fill-current" />
                Render Arena with Drizzle
              </button>
            </div>
          )}

          {!screenLoading && rawScreen && displayBox.width > 0 && displayBox.height > 0 && (
            <div
              ref={compareBoxRef}
              style={{
                width: displayBox.width,
                height: displayBox.height,
                transform: `translate3d(${pan.x}px, ${pan.y}px, 0)`,
              }}
              className="relative shadow-2xl ring-1 ring-zinc-700/80 rounded-sm overflow-hidden bg-black shrink-0"
            >
              {/* AFTER: Live 60 FPS Palette LUT Composited Canvas */}
              <canvas
                ref={afterCanvasRef}
                className="absolute inset-0 w-full h-full block pixelated"
              />

              {/* BEFORE: Geometry Blueprint or Raw Drizzle Buffer (Clipped) */}
              <canvas
                ref={beforeCanvasRef}
                style={{
                  display: preview.splitCompare ? 'block' : 'none',
                  clipPath: `inset(0 ${(1 - preview.splitRatio) * 100}% 0 0)`,
                }}
                className="absolute inset-0 w-full h-full pixelated pointer-events-none"
              />

              {/* Interactive Split Slider Bar & Labels */}
              {preview.splitCompare && (
                <>
                  <div
                    style={{ left: `${preview.splitRatio * 100}%` }}
                    onPointerDown={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      setDraggingSplit(true);
                      updateSplitFromClientX(e.clientX);
                    }}
                    className="absolute inset-y-0 -translate-x-1/2 w-5 cursor-ew-resize flex items-center justify-center z-20 group"
                  >
                    <div className="w-0.5 h-full bg-cyan-400 shadow-[0_0_8px_rgba(34,211,238,0.8)]" />
                    <div className="absolute w-7 h-7 rounded-full bg-[#18191c] border-2 border-cyan-400 shadow-lg flex items-center justify-center text-cyan-300 group-hover:scale-110 transition-transform">
                      <Columns2 className="w-3.5 h-3.5" />
                    </div>
                  </div>

                  <div className="absolute top-2.5 left-2.5 px-2 py-0.5 rounded bg-black/75 border border-zinc-700 text-[10px] font-mono text-zinc-200 pointer-events-none z-10">
                    {beforeSource === 'geometry' ? 'Before · Geometry Mockup' : 'Before · Raw Drizzle'}
                  </div>
                </>
              )}

              <div className="absolute top-2.5 right-2.5 px-2 py-0.5 rounded bg-black/75 border border-cyan-500/40 text-[10px] font-mono text-cyan-200 pointer-events-none z-10">
                After · Pal {preview.palette}
                {preview.fadePalette !== null && preview.fadeStrength > 0
                  ? ` → ${preview.fadePalette} (${Math.round(preview.fadeStrength * 100)}%)`
                  : ''}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
