import { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Eraser,
  FlipHorizontal2,
  Image as ImageIcon,
  Loader2,
  PaintBucket,
  Pencil,
  Pipette,
  RefreshCw,
  Ruler,
  Sparkles,
  Trash2,
  Upload,
  Wand2,
} from 'lucide-react';
import { RAIN_WORLD_PPU, ROOM_CAMERA_SPRITE_LAYERS } from '@shared/constants';
import type { CreatureProject, RoomCameraSpriteLayer, SpritePpuStatus } from '@shared/types';
import { useStudioStore } from '../../store/useStudioStore';

type EditorMode = 'icon' | 'atlas';
type PixelTool = 'pencil' | 'eraser' | 'eyedropper' | 'fill';

const ICON_SIZES = [20, 24, 32] as const;

function createEmptyGrid(size: number): string[] {
  return new Array<string>(size * size).fill('');
}

function renderGridToDataUrl(pixels: string[], size: number): string {
  const offscreen = document.createElement('canvas');
  offscreen.width = size;
  offscreen.height = size;
  const ctx = offscreen.getContext('2d');
  if (!ctx) return '';
  ctx.clearRect(0, 0, size, size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const color = pixels[y * size + x];
      if (color) {
        ctx.fillStyle = color;
        ctx.fillRect(x, y, 1, 1);
      }
    }
  }
  return offscreen.toDataURL('image/png');
}

function generateSilhouettePixels(project: CreatureProject, gridSize: number): string[] {
  const pixels = createEmptyGrid(gridSize);
  const { bodyChunks, appendages, palette } = project.anatomy;
  if (bodyChunks.length === 0) return pixels;

  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;

  for (const c of bodyChunks) {
    minX = Math.min(minX, c.x - c.radius);
    maxX = Math.max(maxX, c.x + c.radius);
    minY = Math.min(minY, c.y - c.radius);
    maxY = Math.max(maxY, c.y + c.radius);
  }

  for (const app of appendages) {
    const anchor = bodyChunks.find((c) => c.id === app.anchorChunkId);
    if (!anchor) continue;
    const rad = (app.angle * Math.PI) / 180;
    const tx = anchor.x + Math.cos(rad) * app.length * 0.75;
    const ty = anchor.y + Math.sin(rad) * app.length * 0.75;
    minX = Math.min(minX, tx - app.width * 0.5);
    maxX = Math.max(maxX, tx + app.width * 0.5);
    minY = Math.min(minY, ty - app.width * 0.5);
    maxY = Math.max(maxY, ty + app.width * 0.5);
    if (app.symmetrical) {
      const ty2 = anchor.y - Math.sin(rad) * app.length * 0.75;
      minY = Math.min(minY, ty2 - app.width * 0.5);
      maxY = Math.max(maxY, ty2 + app.width * 0.5);
    }
  }

  const spanX = Math.max(12, maxX - minX);
  const spanY = Math.max(12, maxY - minY);
  const span = Math.max(spanX, spanY);
  const pad = 2;
  const usable = gridSize - pad * 2;
  const scale = usable / span;
  const cx = (minX + maxX) / 2;
  const cy = (minY + maxY) / 2;

  const toGrid = (wx: number, wy: number) => ({
    gx: (wx - cx) * scale + gridSize / 2,
    gy: (wy - cy) * scale + gridSize / 2,
  });

  const paintDisk = (gx: number, gy: number, gr: number, color: string) => {
    const x0 = Math.max(0, Math.floor(gx - gr));
    const x1 = Math.min(gridSize - 1, Math.ceil(gx + gr));
    const y0 = Math.max(0, Math.floor(gy - gr));
    const y1 = Math.min(gridSize - 1, Math.ceil(gy + gr));
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        if (Math.hypot(x + 0.5 - gx, y + 0.5 - gy) <= Math.max(0.75, gr)) {
          pixels[y * gridSize + x] = color;
        }
      }
    }
  };

  // Draw appendages first
  for (const app of appendages) {
    const anchor = bodyChunks.find((c) => c.id === app.anchorChunkId);
    if (!anchor) continue;
    const angles = app.symmetrical ? [app.angle, -app.angle] : [app.angle];
    for (const deg of angles) {
      const rad = (deg * Math.PI) / 180;
      const steps = Math.max(4, Math.ceil((app.length * scale) / 0.8));
      for (let s = 0; s <= steps; s++) {
        const t = s / steps;
        const wx = anchor.x + Math.cos(rad) * app.length * 0.78 * t;
        const wy = anchor.y + Math.sin(rad) * app.length * 0.78 * t;
        const p = toGrid(wx, wy);
        const r = Math.max(0.65, (app.width * 0.35 * (1 - t * 0.65)) * scale);
        paintDisk(p.gx, p.gy, r, palette.accentColor);
      }
    }
  }

  // Draw body chunks
  for (const c of bodyChunks) {
    const p = toGrid(c.x, c.y);
    paintDisk(p.gx, p.gy, Math.max(1, c.radius * scale), palette.accentColor);
  }

  // Draw eye cutout / highlight on head or core
  const head = bodyChunks.find((c) => c.role === 'head') ?? bodyChunks.find((c) => c.role === 'core');
  if (head) {
    const p = toGrid(head.x + head.radius * 0.28, head.y - head.radius * 0.15);
    const ix = Math.max(0, Math.min(gridSize - 1, Math.floor(p.gx)));
    const iy = Math.max(0, Math.min(gridSize - 1, Math.floor(p.gy)));
    pixels[iy * gridSize + ix] = palette.eyeColor;
  }

  return pixels;
}

export function SpriteIconEditor() {
  const activeProject = useStudioStore((s) => s.activeProject);
  const ppuAudit = useStudioStore((s) => s.ppuAudit);
  const auditingPpu = useStudioStore((s) => s.auditingPpu);
  const normalizingPpu = useStudioStore((s) => s.normalizingPpu);
  const mutateProject = useStudioStore((s) => s.mutateProject);
  const uploadSprite = useStudioStore((s) => s.uploadSprite);
  const fetchPpuAudit = useStudioStore((s) => s.fetchPpuAudit);
  const normalizeProjectPpu = useStudioStore((s) => s.normalizeProjectPpu);
  const notify = useStudioStore((s) => s.notify);

  const [mode, setMode] = useState<EditorMode>('icon');
  const [gridSize, setGridSize] = useState<number>(24);
  const [pixels, setPixels] = useState<string[]>(() => createEmptyGrid(24));
  const [tool, setTool] = useState<PixelTool>('pencil');
  const [mirrorX, setMirrorX] = useState(false);
  const [brushColor, setBrushColor] = useState('#38e8ff');
  const [uploading, setUploading] = useState(false);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const paintingRef = useRef(false);
  const iconFileRef = useRef<HTMLInputElement | null>(null);
  const atlasFileRef = useRef<HTMLInputElement | null>(null);

  // Sync grid when active project changes
  const projectId = activeProject?.id;
  useEffect(() => {
    if (!activeProject) return;
    const saved = activeProject.anatomy.sprites.sandboxIcon;
    const nextSize =
      saved.width === 20 || saved.width === 24 || saved.width === 32 ? saved.width : 24;
    setGridSize(nextSize);
    setBrushColor(activeProject.anatomy.palette.accentColor);
    if (saved.pixels && saved.pixels.length === nextSize * nextSize) {
      setPixels([...saved.pixels]);
    } else {
      setPixels(generateSilhouettePixels(activeProject, nextSize));
    }
    if (!ppuAudit || ppuAudit.projectId !== activeProject.id) {
      void fetchPpuAudit();
    }
  }, [projectId]);

  // Draw pixel canvas
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const displaySize = 240;
    canvas.width = displaySize;
    canvas.height = displaySize;
    const cell = displaySize / gridSize;

    ctx.clearRect(0, 0, displaySize, displaySize);

    // Checkerboard
    for (let y = 0; y < gridSize; y++) {
      for (let x = 0; x < gridSize; x++) {
        ctx.fillStyle = (x + y) % 2 === 0 ? '#181a20' : '#20232b';
        ctx.fillRect(x * cell, y * cell, cell, cell);
        const col = pixels[y * gridSize + x];
        if (col) {
          ctx.fillStyle = col;
          ctx.fillRect(x * cell, y * cell, cell, cell);
        }
      }
    }

    // Subtle pixel grid
    ctx.strokeStyle = 'rgba(255,255,255,0.06)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let i = 0; i <= gridSize; i++) {
      const pos = Math.round(i * cell) + 0.5;
      ctx.moveTo(pos, 0);
      ctx.lineTo(pos, displaySize);
      ctx.moveTo(0, pos);
      ctx.lineTo(displaySize, pos);
    }
    ctx.stroke();

    // Mirror X center line
    if (mirrorX) {
      ctx.strokeStyle = 'rgba(34, 211, 238, 0.55)';
      ctx.setLineDash([4, 3]);
      ctx.beginPath();
      ctx.moveTo(displaySize / 2, 0);
      ctx.lineTo(displaySize / 2, displaySize);
      ctx.stroke();
      ctx.setLineDash([]);
    }
  }, [gridSize, mirrorX, pixels]);

  if (!activeProject) return null;

  const { palette, sprites } = activeProject.anatomy;

  const applyToolAt = (gx: number, gy: number) => {
    if (gx < 0 || gy < 0 || gx >= gridSize || gy >= gridSize) return;
    const idx = gy * gridSize + gx;

    if (tool === 'eyedropper') {
      const picked = pixels[idx];
      if (picked) {
        setBrushColor(picked);
        setTool('pencil');
      }
      return;
    }

    if (tool === 'fill') {
      const targetColor = pixels[idx];
      if (targetColor === brushColor) return;
      const next = [...pixels];
      const queue: Array<[number, number]> = [[gx, gy]];
      const visited = new Set<number>();
      while (queue.length > 0) {
        const [cx, cy] = queue.shift()!;
        const ci = cy * gridSize + cx;
        if (visited.has(ci) || next[ci] !== targetColor) continue;
        visited.add(ci);
        next[ci] = brushColor;
        if (cx > 0) queue.push([cx - 1, cy]);
        if (cx < gridSize - 1) queue.push([cx + 1, cy]);
        if (cy > 0) queue.push([cx, cy - 1]);
        if (cy < gridSize - 1) queue.push([cx, cy + 1]);
      }
      setPixels(next);
      return;
    }

    const nextColor = tool === 'eraser' ? '' : brushColor;
    setPixels((prev) => {
      const next = [...prev];
      next[idx] = nextColor;
      if (mirrorX) {
        const mx = gridSize - 1 - gx;
        next[gy * gridSize + mx] = nextColor;
      }
      return next;
    });
  };

  const getCellFromPointer = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return null;
    const rect = canvas.getBoundingClientRect();
    const gx = Math.floor(((e.clientX - rect.left) / rect.width) * gridSize);
    const gy = Math.floor(((e.clientY - rect.top) / rect.height) * gridSize);
    return { gx, gy };
  };

  const handlePixelPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const cell = getCellFromPointer(e);
    if (!cell) return;
    paintingRef.current = true;
    canvasRef.current?.setPointerCapture(e.pointerId);
    applyToolAt(cell.gx, cell.gy);
  };

  const handlePixelPointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!paintingRef.current || tool === 'fill' || tool === 'eyedropper') return;
    const cell = getCellFromPointer(e);
    if (!cell) return;
    applyToolAt(cell.gx, cell.gy);
  };

  const handlePixelPointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    paintingRef.current = false;
    try {
      canvasRef.current?.releasePointerCapture(e.pointerId);
    } catch {
      // ignore
    }
  };

  const handleResizeGrid = (nextSize: number) => {
    setGridSize(nextSize);
    setPixels(generateSilhouettePixels(activeProject, nextSize));
  };

  const handleSavePixelIcon = async () => {
    const dataUrl = renderGridToDataUrl(pixels, gridSize);
    if (!dataUrl) return;

    // Persist editable pixel array on project
    mutateProject((draft) => {
      draft.anatomy.sprites.sandboxIcon = {
        ...draft.anatomy.sprites.sandboxIcon,
        width: gridSize,
        height: gridSize,
        pixels: [...pixels],
        dataUrl,
      };
      return draft;
    });

    setUploading(true);
    try {
      const iconId =
        activeProject.tier === 'fisobs-creature'
          ? activeProject.fisobsCreature.critobId
          : activeProject.tier === 'fisobs-item'
            ? activeProject.fisobsItem.fisobId
            : activeProject.cwtVariant.variantName;
      await uploadSprite('sandboxIcon', {
        dataUrl,
        width: gridSize,
        height: gridSize,
        fileName: `icon_${iconId}.png`,
      });
    } finally {
      setUploading(false);
    }
  };

  const handleFileUpload = (slot: 'sandboxIcon' | 'bodyAtlas', file: File | undefined) => {
    if (!file) return;
    if (file.type !== 'image/png' && !file.name.toLowerCase().endsWith('.png')) {
      notify('error', 'Only PNG files are supported for Rain World icons & Futile sprites.');
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = typeof reader.result === 'string' ? reader.result : '';
      if (!dataUrl.startsWith('data:image/png;base64,')) {
        notify('error', 'Could not read PNG file as base64 data URL.');
        return;
      }

      const img = new Image();
      img.onload = async () => {
        setUploading(true);
        try {
          const safeName = file.name.replace(/[^A-Za-z0-9._-]/g, '_');
          await uploadSprite(slot, {
            dataUrl,
            width: img.naturalWidth,
            height: img.naturalHeight,
            fileName: safeName,
            ...(slot === 'bodyAtlas'
              ? { elementName: activeProject.anatomy.sprites.bodyAtlas.elementName }
              : {}),
          });

          // If uploaded icon is <= 32px square, load into pixel editor too
          if (
            slot === 'sandboxIcon' &&
            img.naturalWidth === img.naturalHeight &&
            (img.naturalWidth === 20 || img.naturalWidth === 24 || img.naturalWidth === 32)
          ) {
            const off = document.createElement('canvas');
            off.width = img.naturalWidth;
            off.height = img.naturalHeight;
            const octx = off.getContext('2d');
            if (octx) {
              octx.drawImage(img, 0, 0);
              const imgData = octx.getImageData(0, 0, img.naturalWidth, img.naturalHeight).data;
              const imported: string[] = [];
              for (let i = 0; i < imgData.length; i += 4) {
                if (imgData[i + 3] < 20) {
                  imported.push('');
                } else {
                  const hex =
                    '#' +
                    [imgData[i], imgData[i + 1], imgData[i + 2]]
                      .map((v) => v.toString(16).padStart(2, '0'))
                      .join('');
                  imported.push(hex);
                }
              }
              setGridSize(img.naturalWidth);
              setPixels(imported);
            }
          }
        } finally {
          setUploading(false);
        }
      };
      img.src = dataUrl;
    };
    reader.readAsDataURL(file);
  };

  const quickSwatches = [
    palette.accentColor,
    palette.bodyColor,
    palette.eyeColor,
    palette.effectColor,
    '#ffffff',
    '#000000',
  ];

  const toolBtn = (t: PixelTool, label: string, Icon: typeof Pencil) => (
    <button
      type="button"
      onClick={() => setTool(t)}
      title={label}
      className={`h-7 px-2 rounded border text-[11px] flex items-center gap-1 cursor-pointer transition-colors ${
        tool === t
          ? 'bg-cyan-500/20 border-cyan-400/55 text-cyan-100'
          : 'bg-[#16181d] border-[#2c303a] text-zinc-400 hover:text-zinc-200'
      }`}
    >
      <Icon className="w-3.5 h-3.5" />
    </button>
  );

  return (
    <div className="p-3 space-y-3 overflow-y-auto h-full">
      {/* Mode Switcher */}
      <div className="grid grid-cols-2 gap-1 p-1 rounded-md bg-[#131519] border border-[#2a2e37]">
        <button
          type="button"
          onClick={() => setMode('icon')}
          className={`py-1.5 rounded text-[11px] font-medium transition-colors cursor-pointer ${
            mode === 'icon'
              ? 'bg-[#262a33] text-cyan-200 shadow-sm'
              : 'text-zinc-400 hover:text-zinc-200'
          }`}
        >
          Sandbox Icon
        </button>
        <button
          type="button"
          onClick={() => setMode('atlas')}
          className={`py-1.5 rounded text-[11px] font-medium transition-colors cursor-pointer ${
            mode === 'atlas'
              ? 'bg-[#262a33] text-amber-200 shadow-sm'
              : 'text-zinc-400 hover:text-zinc-200'
          }`}
        >
          Futile PNG Atlas
        </button>
      </div>

      {mode === 'icon' ? (
        <div className="space-y-3">
          {/* Resolution & Auto-Generate */}
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1">
              {ICON_SIZES.map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => handleResizeGrid(s)}
                  className={`px-2 py-0.5 rounded text-[10px] font-mono border cursor-pointer ${
                    gridSize === s
                      ? 'bg-cyan-500/18 border-cyan-400/50 text-cyan-200'
                      : 'bg-[#16181d] border-[#2b2f38] text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  {s}×{s}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={() => setPixels(generateSilhouettePixels(activeProject, gridSize))}
              title="Rasterize current BodyChunks & Appendages into icon"
              className="h-6 px-2 rounded bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/35 text-amber-200 text-[10px] font-medium flex items-center gap-1 cursor-pointer"
            >
              <Sparkles className="w-3 h-3" />
              <span>Auto Silhouette</span>
            </button>
          </div>

          {/* Interactive Pixel Paint Canvas */}
          <div className="flex justify-center">
            <canvas
              ref={canvasRef}
              onPointerDown={handlePixelPointerDown}
              onPointerMove={handlePixelPointerMove}
              onPointerUp={handlePixelPointerUp}
              onPointerCancel={handlePixelPointerUp}
              className="w-[240px] h-[240px] rounded-md border border-[#343844] pixelated cursor-crosshair touch-none shadow-inner"
            />
          </div>

          {/* Pixel Tools */}
          <div className="flex items-center justify-between gap-1">
            <div className="flex items-center gap-1">
              {toolBtn('pencil', 'Pencil', Pencil)}
              {toolBtn('eraser', 'Eraser', Eraser)}
              {toolBtn('eyedropper', 'Eyedropper', Pipette)}
              {toolBtn('fill', 'Flood Fill', PaintBucket)}
              <button
                type="button"
                onClick={() => setMirrorX((v) => !v)}
                title="Mirror-X Symmetry"
                className={`h-7 px-2 rounded border text-[11px] flex items-center gap-1 cursor-pointer ${
                  mirrorX
                    ? 'bg-amber-500/20 border-amber-400/55 text-amber-200'
                    : 'bg-[#16181d] border-[#2c303a] text-zinc-400 hover:text-zinc-200'
                }`}
              >
                <FlipHorizontal2 className="w-3.5 h-3.5" />
              </button>
            </div>
            <button
              type="button"
              onClick={() => setPixels(createEmptyGrid(gridSize))}
              title="Clear Pixel Grid"
              className="h-7 px-2 rounded bg-[#16181d] hover:bg-rose-500/15 border border-[#2c303a] hover:border-rose-500/40 text-zinc-400 hover:text-rose-300 cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          </div>

          {/* Brush Color Swatches */}
          <div className="flex items-center justify-between gap-2 bg-[#15171c] border border-[#2a2e37] rounded-md p-2">
            <div className="flex items-center gap-1.5">
              {quickSwatches.map((hex) => (
                <button
                  key={hex}
                  type="button"
                  onClick={() => {
                    setBrushColor(hex);
                    if (tool === 'eraser') setTool('pencil');
                  }}
                  style={{ backgroundColor: hex }}
                  className={`w-5 h-5 rounded border cursor-pointer ${
                    brushColor.toLowerCase() === hex.toLowerCase()
                      ? 'border-cyan-300 scale-110 ring-1 ring-cyan-400/60'
                      : 'border-white/20'
                  }`}
                />
              ))}
            </div>
            <input
              type="color"
              value={brushColor.slice(0, 7)}
              onChange={(e) => {
                setBrushColor(e.target.value);
                if (tool === 'eraser') setTool('pencil');
              }}
              className="w-6 h-5 rounded border border-zinc-700 bg-transparent cursor-pointer"
            />
          </div>

          {/* Save Pixel Icon & Upload PNG Buttons */}
          <div className="grid grid-cols-2 gap-1.5">
            <button
              type="button"
              disabled={uploading}
              onClick={() => void handleSavePixelIcon()}
              className="h-8 px-2.5 rounded-md bg-cyan-500/20 hover:bg-cyan-500/30 border border-cyan-400/50 text-cyan-100 text-[11px] font-semibold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-40"
            >
              <Upload className="w-3.5 h-3.5" />
              <span>{uploading ? 'Saving...' : 'Save Icon PNG'}</span>
            </button>
            <button
              type="button"
              disabled={uploading}
              onClick={() => iconFileRef.current?.click()}
              className="h-8 px-2.5 rounded-md bg-[#23262e] hover:bg-[#2d313c] border border-[#343844] text-zinc-200 text-[11px] font-medium flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-40"
            >
              <ImageIcon className="w-3.5 h-3.5 text-zinc-400" />
              <span>Import PNG</span>
            </button>
            <input
              ref={iconFileRef}
              type="file"
              accept="image/png"
              className="hidden"
              onChange={(e) => {
                handleFileUpload('sandboxIcon', e.target.files?.[0]);
                e.target.value = '';
              }}
            />
          </div>

          {sprites.sandboxIcon.fileName && (
            <div className="text-[10px] font-mono text-zinc-400 bg-[#14161b] border border-[#292d36] rounded px-2 py-1.5 flex items-center justify-between">
              <span className="truncate">{sprites.sandboxIcon.fileName}</span>
              <span className="text-cyan-300 shrink-0 ml-2">
                {sprites.sandboxIcon.width}×{sprites.sandboxIcon.height}px
              </span>
            </div>
          )}
        </div>
      ) : (
        /* Single-PNG Futile Atlas Mode (Kiwi's Creatures LoadImage Pattern) */
        <div className="space-y-3">
          <div className="flex items-center justify-between bg-[#15171c] border border-[#2b2f38] rounded-md px-2.5 py-2">
            <div>
              <div className="text-xs font-medium text-zinc-200">Single-PNG Futile Atlas</div>
              <div className="text-[10px] text-zinc-500">
                Kiwi&apos;s Creatures <span className="font-mono">LoadImage</span> (no .txt needed)
              </div>
            </div>
            <input
              type="checkbox"
              checked={sprites.bodyAtlas.enabled}
              onChange={(e) => {
                const enabled = e.target.checked;
                mutateProject((draft) => {
                  draft.anatomy.sprites.bodyAtlas.enabled = enabled;
                  draft.cwtVariant.singlePngSprite.enabled = enabled;
                  return draft;
                });
              }}
              className="accent-cyan-400 w-4 h-4 cursor-pointer"
            />
          </div>

          {/* Atlas Preview Box */}
          <div className="h-32 rounded-md border border-[#323642] studio-checkerboard flex items-center justify-center relative overflow-hidden">
            {sprites.bodyAtlas.dataUrl ? (
              <img
                src={sprites.bodyAtlas.dataUrl}
                alt="Body atlas sprite preview"
                className="max-h-28 max-w-full object-contain pixelated"
              />
            ) : (
              <div className="text-center text-[11px] text-zinc-500 px-3">
                <ImageIcon className="w-6 h-6 mx-auto mb-1 text-zinc-600" />
                Upload a transparent PNG sprite for live canvas &amp; Futile preview
              </div>
            )}
            {sprites.bodyAtlas.dataUrl && (
              <span className="absolute bottom-1.5 right-1.5 text-[10px] font-mono bg-black/75 text-zinc-200 px-1.5 py-0.5 rounded">
                {sprites.bodyAtlas.width}×{sprites.bodyAtlas.height}px
              </span>
            )}
          </div>

          <button
            type="button"
            disabled={uploading}
            onClick={() => atlasFileRef.current?.click()}
            className="w-full h-8 rounded-md bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400/50 text-amber-100 text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-40"
          >
            <Upload className="w-3.5 h-3.5" />
            <span>{uploading ? 'Uploading PNG...' : 'Upload Single-PNG Sprite'}</span>
          </button>
          <input
            ref={atlasFileRef}
            type="file"
            accept="image/png"
            className="hidden"
            onChange={(e) => {
              handleFileUpload('bodyAtlas', e.target.files?.[0]);
              e.target.value = '';
            }}
          />

          {/* Element Name & Placement Controls */}
          <div className="space-y-2">
            <div>
              <label className="block text-[10px] text-zinc-400 mb-1">
                Futile Element / Atlas Path
              </label>
              <input
                type="text"
                value={sprites.bodyAtlas.elementName}
                onChange={(e) => {
                  const val = e.target.value;
                  mutateProject((draft) => {
                    draft.anatomy.sprites.bodyAtlas.elementName = val;
                    draft.cwtVariant.singlePngSprite.atlasPath = val;
                    return draft;
                  });
                }}
                className="w-full h-7 px-2 rounded bg-[#13151a] border border-[#2e323c] text-[11px] font-mono text-zinc-100 outline-none focus:border-cyan-400/60"
              />
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-[10px] text-zinc-400 mb-1">Attach Target</label>
                <select
                  value={activeProject.cwtVariant.singlePngSprite.attachTarget}
                  onChange={(e) => {
                    const attachTarget = e.target.value as 'head' | 'spine' | 'tail' | 'body';
                    mutateProject((draft) => {
                      draft.cwtVariant.singlePngSprite.attachTarget = attachTarget;
                      return draft;
                    });
                  }}
                  className="w-full h-7 px-1.5 rounded bg-[#13151a] border border-[#2e323c] text-[11px] text-zinc-200 outline-none"
                >
                  <option value="head">Head</option>
                  <option value="spine">Spine</option>
                  <option value="body">Body</option>
                  <option value="tail">Tail</option>
                </select>
              </div>
              <div>
                <label className="block text-[10px] text-zinc-400 mb-1">Sprite Layer (15)</label>
                <select
                  value={activeProject.cwtVariant.singlePngSprite.containerLayer}
                  onChange={(e) => {
                    const layer = e.target.value as RoomCameraSpriteLayer;
                    mutateProject((draft) => {
                      draft.cwtVariant.singlePngSprite.containerLayer = layer;
                      return draft;
                    });
                  }}
                  className="w-full h-7 px-1.5 rounded bg-[#13151a] border border-[#2e323c] text-[11px] text-zinc-200 outline-none"
                >
                  {ROOM_CAMERA_SPRITE_LAYERS.map((layer) => (
                    <option key={layer} value={layer}>
                      {layer}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <div className="flex justify-between text-[10px] text-zinc-400 mb-1">
                  <span>Scale</span>
                  <span className="font-mono text-zinc-200">
                    {activeProject.cwtVariant.singlePngSprite.scale.toFixed(2)}×
                  </span>
                </div>
                <input
                  type="range"
                  min={0.15}
                  max={2.5}
                  step={0.05}
                  value={activeProject.cwtVariant.singlePngSprite.scale}
                  onChange={(e) => {
                    const scale = parseFloat(e.target.value);
                    mutateProject((draft) => {
                      draft.cwtVariant.singlePngSprite.scale = scale;
                      return draft;
                    });
                  }}
                  className="w-full studio-slider amber"
                />
              </div>
              <div>
                <div className="flex justify-between text-[10px] text-zinc-400 mb-1">
                  <span>Sprite Count</span>
                  <span className="font-mono text-zinc-200">
                    {activeProject.cwtVariant.singlePngSprite.spriteCount}
                  </span>
                </div>
                <input
                  type="range"
                  min={1}
                  max={6}
                  step={1}
                  value={activeProject.cwtVariant.singlePngSprite.spriteCount}
                  onChange={(e) => {
                    const spriteCount = parseInt(e.target.value, 10);
                    mutateProject((draft) => {
                      draft.cwtVariant.singlePngSprite.spriteCount = spriteCount;
                      return draft;
                    });
                  }}
                  className="w-full studio-slider amber"
                />
              </div>
            </div>
          </div>

          {/* Live Futile C# Snippet Preview */}
          <div className="p-2 rounded bg-[#111317] border border-[#2a2e38] studio-code text-[10px] text-cyan-200/90 break-all">
            <div className="text-[9px] uppercase tracking-wider text-zinc-500 mb-1">
              Generated Futile Load
            </div>
            Futile.atlasManager.LoadImage(&quot;{sprites.bodyAtlas.elementName}&quot;);
          </div>
        </div>
      )}

      {/* Rain World PPU Health Card (20 px/tile) */}
      {(() => {
        const auditForProject = ppuAudit?.projectId === activeProject.id ? ppuAudit : null;
        const status: SpritePpuStatus | null = auditForProject?.overallStatus ?? null;
        const hasIssues = Boolean(
          auditForProject &&
            (auditForProject.overallStatus !== 'ok' ||
              auditForProject.items.some((item) => item.status !== 'ok')),
        );
        const badgeStyle =
          status === 'ok'
            ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
            : status === 'warn'
              ? 'bg-amber-500/15 border-amber-500/40 text-amber-300'
              : status === 'mismatch'
                ? 'bg-rose-500/15 border-rose-500/45 text-rose-300'
                : 'bg-zinc-800/80 border-zinc-700 text-zinc-400';
        const badgeLabel =
          status === 'ok'
            ? '1:1 PPU OK'
            : status === 'warn'
              ? 'PPU Drift'
              : status === 'mismatch'
                ? 'PPU Mismatch'
                : 'Not Audited';

        return (
          <section className="rounded-lg bg-[#14161b] border border-[#2a2e38] p-2.5 space-y-2">
            <div className="flex items-center justify-between gap-1.5">
              <div className="flex items-center gap-1.5 min-w-0">
                <Ruler className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
                <span className="text-[11px] font-semibold text-zinc-200 truncate">
                  Rain World PPU Health ({RAIN_WORLD_PPU} px/tile)
                </span>
              </div>
              <button
                type="button"
                onClick={() => void fetchPpuAudit()}
                disabled={auditingPpu}
                title="Refresh Audit"
                className="h-6 px-1.5 rounded bg-[#1d2028] hover:bg-[#262a34] border border-[#303542] text-zinc-300 text-[10px] flex items-center gap-1 shrink-0 cursor-pointer disabled:opacity-45"
              >
                <RefreshCw className={`w-3 h-3 ${auditingPpu ? 'animate-spin text-cyan-300' : ''}`} />
                <span>Refresh</span>
              </button>
            </div>

            <div className="flex items-center justify-between gap-2">
              <span
                className={`inline-flex items-center gap-1 text-[10px] font-semibold px-2 py-0.5 rounded-full border ${badgeStyle}`}
              >
                {status === 'ok' ? (
                  <CheckCircle2 className="w-3 h-3" />
                ) : status ? (
                  <AlertTriangle className="w-3 h-3" />
                ) : null}
                <span>{badgeLabel}</span>
              </span>
              {auditForProject && (
                <span className="text-[10px] font-mono text-zinc-400 tabular-nums">
                  {auditForProject.estimatedBodyPx.tilesW.toFixed(1)}×
                  {auditForProject.estimatedBodyPx.tilesH.toFixed(1)} tiles
                </span>
              )}
            </div>

            {auditForProject ? (
              <>
                <p className="text-[10px] text-zinc-400 leading-snug">{auditForProject.summary}</p>

                {auditForProject.items.length > 0 ? (
                  <div className="space-y-1 max-h-36 overflow-y-auto pr-0.5">
                    {auditForProject.items.map((item) => {
                      const rowTone =
                        item.status === 'ok'
                          ? 'text-emerald-300'
                          : item.status === 'warn'
                            ? 'text-amber-300'
                            : 'text-rose-300';
                      const dotTone =
                        item.status === 'ok'
                          ? 'bg-emerald-400'
                          : item.status === 'warn'
                            ? 'bg-amber-400'
                            : 'bg-rose-400';

                      return (
                        <div
                          key={`${item.slot}-${item.fileName}`}
                          title={item.reason}
                          className="px-2 py-1 rounded bg-[#101216] border border-[#232730] flex items-center justify-between gap-1.5 text-[10px] font-mono"
                        >
                          <div className="flex items-center gap-1.5 min-w-0">
                            <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${dotTone}`} />
                            <span className="text-zinc-200 truncate">{item.fileName}</span>
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0 tabular-nums">
                            <span className="text-zinc-500">
                              {item.detectedArtPixelSize.toFixed(2)}×px
                            </span>
                            <span className={rowTone}>{item.effectivePpu.toFixed(1)} ppu</span>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <div className="text-[10px] text-zinc-500 italic">
                    No PNG sprites found for this project yet.
                  </div>
                )}

                {hasIssues && (
                  <button
                    type="button"
                    disabled={normalizingPpu}
                    onClick={() => void normalizeProjectPpu()}
                    className="w-full h-7 px-2.5 rounded-md bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400/50 text-amber-100 text-[11px] font-semibold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-45"
                  >
                    {normalizingPpu ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin text-amber-300" />
                    ) : (
                      <Wand2 className="w-3.5 h-3.5 text-amber-300" />
                    )}
                    <span>{normalizingPpu ? 'Normalizing...' : 'Normalize PPU (1:1)'}</span>
                  </button>
                )}
              </>
            ) : (
              <div className="text-[10px] text-zinc-500">
                {auditingPpu ? 'Scanning project sprites...' : 'Click Refresh to audit sprite texel density.'}
              </div>
            )}
          </section>
        );
      })()}
    </div>
  );
}
