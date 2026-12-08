import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  CircleDot,
  Eye,
  Grid3X3,
  Link2,
  Maximize2,
  MonitorPlay,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { ENVIRONMENT_PALETTE_THEMES } from '@shared/constants';
import type {
  BodyChunkNode,
  CreatureAppendage,
  CreaturePalette,
  CreatureProject,
} from '@shared/types';
import { useStudioStore } from '../../store/useStudioStore';

const RW_TILE_PX = 20;

interface DragState {
  mode: 'move' | 'resize' | 'pan';
  chunkId?: string;
  startScreenX: number;
  startScreenY: number;
  origChunkX?: number;
  origChunkY?: number;
  origRadius?: number;
  origPanX: number;
  origPanY: number;
  previewX?: number;
  previewY?: number;
  previewRadius?: number;
}

function degToRad(deg: number): number {
  return (deg * Math.PI) / 180;
}

function drawAppendageBranch(
  ctx: CanvasRenderingContext2D,
  anchorX: number,
  anchorY: number,
  app: CreatureAppendage,
  palette: CreaturePalette,
  angleDeg: number,
  phase: number,
  idleMotion: boolean,
) {
  const rad = degToRad(angleDeg);
  const segCount = Math.max(1, app.segments);
  const segLen = app.length / segCount;

  const points: Array<{ x: number; y: number }> = [{ x: anchorX, y: anchorY }];
  let cx = anchorX;
  let cy = anchorY;

  for (let i = 1; i <= segCount; i++) {
    const t = i / segCount;
    const sway = idleMotion
      ? Math.sin(phase * (app.type === 'wing' ? 4.2 : 2.1) - t * 2.2) *
        (app.type === 'wing' ? 0.24 : app.type === 'tail' || app.type === 'tentacle' ? 0.18 : 0.08) *
        t
      : 0;
    const curveBend =
      app.type === 'tail'
        ? Math.sin(t * Math.PI * 0.9) * 0.22
        : app.type === 'tentacle'
          ? Math.sin(t * Math.PI * 1.6) * 0.32
          : app.type === 'leg'
            ? t > 0.5
              ? 0.25
              : -0.15
            : app.type === 'antenna'
              ? -t * 0.3
              : app.type === 'horn'
                ? -t * 0.25
                : 0;
    const a = rad + curveBend + sway;
    cx += Math.cos(a) * segLen;
    cy += Math.sin(a) * segLen;
    points.push({ x: cx, y: cy });
  }

  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  if (app.type === 'wing' || app.type === 'fin') {
    // Translucent veined membrane shape
    const tip = points[points.length - 1];
    const mid = points[Math.max(1, Math.floor(points.length / 2))];
    const perpX = -Math.sin(rad);
    const perpY = Math.cos(rad);
    const halfW = app.width * 0.7;

    ctx.beginPath();
    ctx.moveTo(anchorX, anchorY);
    ctx.quadraticCurveTo(mid.x + perpX * halfW, mid.y + perpY * halfW, tip.x, tip.y);
    ctx.quadraticCurveTo(
      mid.x - perpX * halfW * 0.45,
      mid.y - perpY * halfW * 0.45,
      anchorX,
      anchorY,
    );
    ctx.closePath();

    const grad = ctx.createLinearGradient(anchorX, anchorY, tip.x, tip.y);
    grad.addColorStop(0, `${palette.accentColor}cc`);
    grad.addColorStop(0.65, `${palette.effectColor}88`);
    grad.addColorStop(1, `${palette.accentColor}33`);
    ctx.fillStyle = grad;
    ctx.fill();
    ctx.strokeStyle = palette.accentColor;
    ctx.lineWidth = 1.4;
    ctx.stroke();

    // Wing rib vein
    ctx.beginPath();
    ctx.moveTo(anchorX, anchorY);
    for (let i = 1; i < points.length; i++) {
      ctx.lineTo(points[i].x, points[i].y);
    }
    ctx.strokeStyle = palette.bodyColor;
    ctx.lineWidth = Math.max(1.2, app.width * 0.16);
    ctx.stroke();
  } else if (app.type === 'spike' || app.type === 'horn') {
    const tip = points[points.length - 1];
    const perpX = -Math.sin(rad) * (app.width * 0.5);
    const perpY = Math.cos(rad) * (app.width * 0.5);

    ctx.beginPath();
    ctx.moveTo(anchorX + perpX, anchorY + perpY);
    ctx.lineTo(tip.x, tip.y);
    ctx.lineTo(anchorX - perpX, anchorY - perpY);
    ctx.closePath();
    ctx.fillStyle = app.type === 'spike' ? palette.accentColor : palette.effectColor;
    ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,0.45)';
    ctx.lineWidth = 1;
    ctx.stroke();
  } else {
    // Segmented tapered organic appendage (tail, leg, tentacle, antenna)
    for (let i = 0; i < points.length - 1; i++) {
      const p0 = points[i];
      const p1 = points[i + 1];
      const t = i / Math.max(1, points.length - 1);
      const w = Math.max(1.5, app.width * (1 - t * 0.72));

      ctx.beginPath();
      ctx.moveTo(p0.x, p0.y);
      ctx.lineTo(p1.x, p1.y);
      ctx.strokeStyle =
        app.type === 'antenna'
          ? palette.accentColor
          : i % 2 === 1 && palette.pattern === 'striped'
            ? palette.accentColor
            : palette.bodyColor;
      ctx.lineWidth = w;
      ctx.stroke();

      // Subtle rim highlight
      ctx.beginPath();
      ctx.moveTo(p0.x, p0.y);
      ctx.lineTo(p1.x, p1.y);
      ctx.strokeStyle =
        palette.pattern === 'bioluminescent'
          ? `${palette.effectColor}88`
          : 'rgba(255,255,255,0.12)';
      ctx.lineWidth = Math.max(0.8, w * 0.25);
      ctx.stroke();
    }

    if (app.type === 'antenna' || palette.pattern === 'bioluminescent') {
      const tip = points[points.length - 1];
      ctx.beginPath();
      ctx.arc(tip.x, tip.y, Math.max(2, app.width * 0.45), 0, Math.PI * 2);
      ctx.fillStyle = palette.effectColor;
      ctx.fill();
    }
  }

  ctx.restore();
}

function drawChunkWithPattern(
  ctx: CanvasRenderingContext2D,
  chunk: BodyChunkNode,
  palette: CreaturePalette,
  headFacingDir: number,
  isSelected: boolean,
  showHitboxes: boolean,
  scaleFactor: number,
) {
  const r = Math.max(2, chunk.radius * scaleFactor);

  ctx.save();

  // Bioluminescent outer aura
  if (palette.pattern === 'bioluminescent') {
    const halo = ctx.createRadialGradient(chunk.x, chunk.y, r * 0.5, chunk.x, chunk.y, r * 1.9);
    halo.addColorStop(0, `${palette.effectColor}44`);
    halo.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = halo;
    ctx.beginPath();
    ctx.arc(chunk.x, chunk.y, r * 1.9, 0, Math.PI * 2);
    ctx.fill();
  }

  // Clipped chunk silhouette
  ctx.beginPath();
  ctx.arc(chunk.x, chunk.y, r, 0, Math.PI * 2);
  ctx.save();
  ctx.clip();

  if (palette.pattern === 'gradient') {
    const grad = ctx.createLinearGradient(chunk.x - r, chunk.y - r, chunk.x + r, chunk.y + r);
    grad.addColorStop(0, palette.accentColor);
    grad.addColorStop(0.55, palette.bodyColor);
    grad.addColorStop(1, palette.effectColor);
    ctx.fillStyle = grad;
    ctx.fillRect(chunk.x - r, chunk.y - r, r * 2, r * 2);
  } else {
    ctx.fillStyle = palette.bodyColor;
    ctx.fillRect(chunk.x - r, chunk.y - r, r * 2, r * 2);
  }

  if (palette.pattern === 'striped') {
    ctx.fillStyle = palette.accentColor;
    const stripeW = Math.max(2.5, r * 0.3);
    for (let sx = -r * 1.4; sx < r * 1.4; sx += stripeW * 2.2) {
      ctx.save();
      ctx.translate(chunk.x + sx, chunk.y);
      ctx.rotate(-0.35);
      ctx.fillRect(-stripeW * 0.5, -r * 1.5, stripeW, r * 3);
      ctx.restore();
    }
  } else if (palette.pattern === 'spotted') {
    ctx.fillStyle = palette.accentColor;
    const spots = [
      { ox: -0.35, oy: -0.25, sr: 0.24 },
      { ox: 0.25, oy: -0.35, sr: 0.19 },
      { ox: -0.1, oy: 0.3, sr: 0.22 },
      { ox: 0.38, oy: 0.18, sr: 0.16 },
    ];
    for (const s of spots) {
      ctx.beginPath();
      ctx.arc(chunk.x + s.ox * r, chunk.y + s.oy * r, Math.max(1.5, s.sr * r), 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (palette.pattern === 'bioluminescent') {
    const inner = ctx.createRadialGradient(chunk.x, chunk.y, r * 0.1, chunk.x, chunk.y, r);
    inner.addColorStop(0, `${palette.accentColor}dd`);
    inner.addColorStop(0.55, `${palette.bodyColor}ee`);
    inner.addColorStop(1, palette.bodyColor);
    ctx.fillStyle = inner;
    ctx.fillRect(chunk.x - r, chunk.y - r, r * 2, r * 2);
  }

  // Subtle top specular shade for Rain World sculptural depth
  const shade = ctx.createRadialGradient(
    chunk.x - r * 0.3,
    chunk.y - r * 0.35,
    r * 0.1,
    chunk.x,
    chunk.y,
    r * 1.1,
  );
  shade.addColorStop(0, 'rgba(255,255,255,0.18)');
  shade.addColorStop(0.65, 'rgba(0,0,0,0)');
  shade.addColorStop(1, 'rgba(0,0,0,0.42)');
  ctx.fillStyle = shade;
  ctx.fillRect(chunk.x - r, chunk.y - r, r * 2, r * 2);

  ctx.restore();

  // Chunk outline
  ctx.beginPath();
  ctx.arc(chunk.x, chunk.y, r, 0, Math.PI * 2);
  ctx.strokeStyle = isSelected ? '#22d3ee' : 'rgba(255,255,255,0.22)';
  ctx.lineWidth = isSelected ? 2 : 1;
  ctx.stroke();

  // Eye highlight on head chunk or glowing core on item core
  if (chunk.role === 'head') {
    const eyeX = chunk.x + headFacingDir * r * 0.34;
    const eyeY = chunk.y - r * 0.18;
    const eyeR = Math.max(2, r * 0.24);
    ctx.beginPath();
    ctx.arc(eyeX, eyeY, eyeR * 1.7, 0, Math.PI * 2);
    ctx.fillStyle = `${palette.eyeColor}44`;
    ctx.fill();

    ctx.beginPath();
    ctx.arc(eyeX, eyeY, eyeR, 0, Math.PI * 2);
    ctx.fillStyle = palette.eyeColor;
    ctx.fill();
  } else if (chunk.role === 'core') {
    ctx.beginPath();
    ctx.arc(chunk.x, chunk.y, Math.max(2.5, r * 0.35), 0, Math.PI * 2);
    ctx.fillStyle = palette.eyeColor;
    ctx.fill();
  }

  // Hitbox ring + labels + resize handle
  if (showHitboxes) {
    ctx.save();
    ctx.setLineDash([3, 3]);
    ctx.beginPath();
    ctx.arc(chunk.x, chunk.y, r + 2, 0, Math.PI * 2);
    ctx.strokeStyle = isSelected ? '#67e8f9' : 'rgba(34, 211, 238, 0.45)';
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.restore();

    ctx.font = '10px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.textAlign = 'center';
    ctx.fillStyle = isSelected ? '#a5f3fc' : 'rgba(228, 228, 231, 0.85)';
    ctx.fillText(chunk.label, chunk.x, chunk.y - r - 6);
    ctx.fillStyle = 'rgba(161, 161, 170, 0.9)';
    ctx.fillText(`r:${chunk.radius.toFixed(1)} · ${chunk.mass.toFixed(2)}m`, chunk.x, chunk.y + r + 12);
  }

  // Interactive radius resize handle on selected chunk
  if (isSelected) {
    const handleX = chunk.x + r;
    const handleY = chunk.y;
    ctx.beginPath();
    ctx.arc(handleX, handleY, 4.5, 0, Math.PI * 2);
    ctx.fillStyle = '#22d3ee';
    ctx.fill();
    ctx.strokeStyle = '#083344';
    ctx.lineWidth = 1.5;
    ctx.stroke();
  }

  ctx.restore();
}

export interface AnatomyCanvasProps {
  onOpenRender?: () => void;
}

export function AnatomyCanvas({ onOpenRender }: AnatomyCanvasProps = {}) {
  const activeProject = useStudioStore((s) => s.activeProject);
  const selectedChunkId = useStudioStore((s) => s.selectedChunkId);
  const setSelectedChunkId = useStudioStore((s) => s.setSelectedChunkId);
  const mutateProject = useStudioStore((s) => s.mutateProject);

  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const atlasImgRef = useRef<HTMLImageElement | null>(null);
  const iconImgRef = useRef<HTMLImageElement | null>(null);
  const dragRef = useRef<DragState | null>(null);

  const [size, setSize] = useState({ width: 640, height: 480 });
  const [zoom, setZoom] = useState(2.2);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [showHitboxes, setShowHitboxes] = useState(true);
  const [showConnections, setShowConnections] = useState(true);
  const [showVision, setShowVision] = useState(false);
  const [showGrid, setShowGrid] = useState(true);
  const [idleMotion, setIdleMotion] = useState(true);
  const [dragTick, setDragTick] = useState(0);
  const [animPhase, setAnimPhase] = useState(0);

  // Track container dimensions
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const observer = new ResizeObserver((entries) => {
      const rect = entries[0]?.contentRect;
      if (rect && rect.width > 0 && rect.height > 0) {
        setSize({ width: Math.floor(rect.width), height: Math.floor(rect.height) });
      }
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  // Load uploaded bodyAtlas / sandboxIcon image refs for live canvas preview
  const bodyAtlasDataUrl = activeProject?.anatomy.sprites.bodyAtlas.dataUrl;
  const sandboxIconDataUrl = activeProject?.anatomy.sprites.sandboxIcon.dataUrl;

  useEffect(() => {
    if (!bodyAtlasDataUrl) {
      atlasImgRef.current = null;
      return;
    }
    const img = new Image();
    img.onload = () => {
      atlasImgRef.current = img;
      setDragTick((t) => t + 1);
    };
    img.src = bodyAtlasDataUrl;
  }, [bodyAtlasDataUrl]);

  useEffect(() => {
    if (!sandboxIconDataUrl) {
      iconImgRef.current = null;
      return;
    }
    const img = new Image();
    img.onload = () => {
      iconImgRef.current = img;
      setDragTick((t) => t + 1);
    };
    img.src = sandboxIconDataUrl;
  }, [sandboxIconDataUrl]);

  // Idle motion loop (only active when idleMotion === true)
  useEffect(() => {
    if (!idleMotion) return;
    let rafId = 0;
    const start = performance.now();
    const tick = (now: number) => {
      const elapsed = (now - start) / 1000;
      setAnimPhase(elapsed);
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [idleMotion]);

  // Non-passive wheel zoom listener so browser never logs passive preventDefault warnings
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const factor = e.deltaY < 0 ? 1.12 : 0.89;
      setZoom((z) => Math.max(0.5, Math.min(4.5, Number((z * factor).toFixed(2)))));
    };
    canvas.addEventListener('wheel', onWheel, { passive: false });
    return () => canvas.removeEventListener('wheel', onWheel);
  }, []);

  const theme = useMemo(() => {
    const idx = activeProject?.anatomy.palette.previewPaletteIndex ?? 0;
    return (
      ENVIRONMENT_PALETTE_THEMES.find((t) => t.paletteIndex === idx) ??
      ENVIRONMENT_PALETTE_THEMES[0]
    );
  }, [activeProject?.anatomy.palette.previewPaletteIndex]);

  const getEffectiveChunks = useCallback(
    (project: CreatureProject): BodyChunkNode[] => {
      const drag = dragRef.current;
      return project.anatomy.bodyChunks.map((chunk) => {
        if (drag && drag.chunkId === chunk.id) {
          return {
            ...chunk,
            x: drag.mode === 'move' && drag.previewX !== undefined ? drag.previewX : chunk.x,
            y: drag.mode === 'move' && drag.previewY !== undefined ? drag.previewY : chunk.y,
            radius:
              drag.mode === 'resize' && drag.previewRadius !== undefined
                ? drag.previewRadius
                : chunk.radius,
          };
        }
        return chunk;
      });
    },
    [],
  );

  const screenToWorld = useCallback(
    (clientX: number, clientY: number) => {
      const canvas = canvasRef.current;
      if (!canvas) return { x: 0, y: 0 };
      const rect = canvas.getBoundingClientRect();
      const sx = clientX - rect.left;
      const sy = clientY - rect.top;
      const wx = (sx - size.width / 2 - pan.x) / zoom;
      const wy = (sy - size.height / 2 - pan.y) / zoom;
      return { x: wx, y: wy };
    },
    [pan.x, pan.y, size.height, size.width, zoom],
  );

  // Main Canvas Render
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !activeProject) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = window.devicePixelRatio || 1;
    canvas.width = Math.max(1, Math.floor(size.width * dpr));
    canvas.height = Math.max(1, Math.floor(size.height * dpr));
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const { width, height } = size;
    const { palette, chunkConnections, appendages, sprites } = activeProject.anatomy;
    const scaleFactor =
      activeProject.tier === 'cwt-variant' && activeProject.cwtVariant.hookPresetFlags.sizeScale
        ? activeProject.cwtVariant.sizeScale
        : 1;

    // 1. Rain World Environment Backdrop Gradient
    const skyGrad = ctx.createLinearGradient(0, 0, 0, height);
    skyGrad.addColorStop(0, theme.skyTop);
    skyGrad.addColorStop(0.62, theme.skyBottom);
    skyGrad.addColorStop(1, theme.midgroundTint);
    ctx.fillStyle = skyGrad;
    ctx.fillRect(0, 0, width, height);

    // Distant Rain World industrial architectural silhouettes (pipes & monoliths)
    ctx.fillStyle = theme.bgSilhouette;
    ctx.globalAlpha = 0.55;
    const silhouetteCols = [
      { x: 0.08, w: 0.09, h: 0.65 },
      { x: 0.22, w: 0.03, h: 0.85 },
      { x: 0.72, w: 0.06, h: 0.72 },
      { x: 0.84, w: 0.11, h: 0.58 },
    ];
    for (const col of silhouetteCols) {
      ctx.fillRect(width * col.x, height * (1 - col.h), width * col.w, height * col.h);
    }
    ctx.globalAlpha = 1;

    // Fog veil
    ctx.fillStyle = theme.fogColor;
    ctx.fillRect(0, 0, width, height);

    // Transform into world-space camera
    ctx.save();
    ctx.translate(width / 2 + pan.x, height / 2 + pan.y);
    ctx.scale(zoom, zoom);

    const chunks = getEffectiveChunks(activeProject);
    const lowestY =
      chunks.reduce((maxY, c) => Math.max(maxY, c.y + c.radius * scaleFactor), 18) + 18;

    // Ground slab in world coordinates
    const groundTop = Math.max(36, Math.ceil(lowestY / RW_TILE_PX) * RW_TILE_PX);
    ctx.fillStyle = theme.groundColor;
    ctx.fillRect(-1200, groundTop, 2400, 800);
    ctx.strokeStyle = theme.blackColor;
    ctx.lineWidth = 2 / zoom;
    ctx.beginPath();
    ctx.moveTo(-1200, groundTop);
    ctx.lineTo(1200, groundTop);
    ctx.stroke();

    // 2. 20px = 1 Rain World Tile Grid
    if (showGrid) {
      const halfW = width / (2 * zoom) + Math.abs(pan.x / zoom) + RW_TILE_PX * 2;
      const halfH = height / (2 * zoom) + Math.abs(pan.y / zoom) + RW_TILE_PX * 2;
      const startX = Math.floor(-halfW / RW_TILE_PX) * RW_TILE_PX;
      const endX = Math.ceil(halfW / RW_TILE_PX) * RW_TILE_PX;
      const startY = Math.floor(-halfH / RW_TILE_PX) * RW_TILE_PX;
      const endY = Math.ceil(halfH / RW_TILE_PX) * RW_TILE_PX;

      ctx.beginPath();
      for (let gx = startX; gx <= endX; gx += RW_TILE_PX) {
        ctx.moveTo(gx, startY);
        ctx.lineTo(gx, endY);
      }
      for (let gy = startY; gy <= endY; gy += RW_TILE_PX) {
        ctx.moveTo(startX, gy);
        ctx.lineTo(endX, gy);
      }
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.08)';
      ctx.lineWidth = 1 / zoom;
      ctx.stroke();

      // Origin crosshair
      ctx.beginPath();
      ctx.moveTo(-12, 0);
      ctx.lineTo(12, 0);
      ctx.moveTo(0, -12);
      ctx.lineTo(0, 12);
      ctx.strokeStyle = 'rgba(34, 211, 238, 0.35)';
      ctx.lineWidth = 1 / zoom;
      ctx.stroke();
    }

    const chunkMap = new Map<string, BodyChunkNode>();
    for (const c of chunks) {
      const breathY = idleMotion ? Math.sin(animPhase * 2.4 + c.x * 0.04) * 1.1 : 0;
      chunkMap.set(c.id, { ...c, y: c.y + breathY });
    }
    const animatedChunks = chunks.map((c) => chunkMap.get(c.id) ?? c);

    // 3. Vision Radius / Item Throw Arc Overlay
    const leadChunk =
      animatedChunks.find((c) => c.role === 'head') ??
      animatedChunks.find((c) => c.role === 'core') ??
      animatedChunks[0];

    if (activeProject.tier === 'fisobs-item' && leadChunk) {
      const item = activeProject.fisobsItem;

      // Glowing radial aura
      if (item.glowing) {
        const glowR = Math.min(180, item.glowRadius * 0.65);
        const g = ctx.createRadialGradient(
          leadChunk.x,
          leadChunk.y,
          leadChunk.radius * 0.4,
          leadChunk.x,
          leadChunk.y,
          glowR,
        );
        g.addColorStop(0, `${item.glowColor}55`);
        g.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(leadChunk.x, leadChunk.y, glowR, 0, Math.PI * 2);
        ctx.fill();
      }

      // Explosion radius ring
      if (item.explosive && showVision) {
        ctx.save();
        ctx.setLineDash([5 / zoom, 4 / zoom]);
        ctx.beginPath();
        ctx.arc(leadChunk.x, leadChunk.y, item.explosionRadius * 0.6, 0, Math.PI * 2);
        ctx.strokeStyle = 'rgba(244, 63, 94, 0.7)';
        ctx.lineWidth = 1.4 / zoom;
        ctx.stroke();
        ctx.restore();
      }

      // Parabolic throw trajectory preview
      if (item.throwable) {
        ctx.save();
        ctx.setLineDash([4 / zoom, 4 / zoom]);
        ctx.beginPath();
        const vx = Math.max(8, item.throwSpeed * 0.9);
        const vy0 = -item.throwSpeed * 0.22;
        const grav = Math.max(0.15, item.gravity) * 4.5;
        ctx.moveTo(leadChunk.x, leadChunk.y);
        for (let step = 1; step <= 22; step++) {
          const t = step * 0.16;
          const px = leadChunk.x + vx * t;
          const py = leadChunk.y + vy0 * t + 0.5 * grav * t * t;
          ctx.lineTo(px, py);
          if (py > groundTop) break;
        }
        ctx.strokeStyle = 'rgba(167, 139, 250, 0.78)';
        ctx.lineWidth = 1.5 / zoom;
        ctx.stroke();
        ctx.restore();
      }
    } else if (showVision && leadChunk) {
      const rawVision =
        activeProject.tier === 'fisobs-creature'
          ? activeProject.fisobsCreature.creatureFormula.visualRadius
          : 900;
      const previewR = Math.min(260, rawVision * 0.18);
      ctx.save();
      ctx.setLineDash([5 / zoom, 5 / zoom]);
      ctx.beginPath();
      ctx.arc(leadChunk.x, leadChunk.y, previewR, 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(34, 211, 238, 0.5)';
      ctx.lineWidth = 1.2 / zoom;
      ctx.stroke();
      ctx.fillStyle = 'rgba(34, 211, 238, 0.05)';
      ctx.fill();
      ctx.font = `${10 / zoom}px ui-monospace, monospace`;
      ctx.fillStyle = 'rgba(165, 243, 252, 0.85)';
      ctx.fillText(`Vision ${rawVision}px (scaled)`, leadChunk.x - previewR * 0.45, leadChunk.y - previewR - 4 / zoom);
      ctx.restore();
    }

    // 4. Procedural Appendages (drawn behind chunks)
    for (const app of appendages) {
      const anchor = chunkMap.get(app.anchorChunkId);
      if (!anchor) continue;
      drawAppendageBranch(ctx, anchor.x, anchor.y, app, palette, app.angle, animPhase, idleMotion);
      if (app.symmetrical) {
        drawAppendageBranch(
          ctx,
          anchor.x,
          anchor.y,
          app,
          palette,
          -app.angle,
          animPhase + 0.4,
          idleMotion,
        );
      }
    }

    // 5. BodyChunk Connections
    if (showConnections) {
      for (const edge of chunkConnections) {
        const a = chunkMap.get(edge.fromId);
        const b = chunkMap.get(edge.toId);
        if (!a || !b) continue;

        ctx.save();
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
        if (edge.type === 'Pull') {
          ctx.setLineDash([4 / zoom, 3 / zoom]);
          ctx.strokeStyle = 'rgba(34, 211, 238, 0.78)';
        } else if (edge.type === 'Push') {
          ctx.setLineDash([2 / zoom, 2 / zoom]);
          ctx.strokeStyle = 'rgba(245, 158, 11, 0.85)';
        } else {
          ctx.strokeStyle = 'rgba(228, 228, 231, 0.55)';
        }
        ctx.lineWidth = 2 / zoom;
        ctx.stroke();

        const mx = (a.x + b.x) / 2;
        const my = (a.y + b.y) / 2;
        ctx.font = `${9 / zoom}px ui-monospace, monospace`;
        ctx.textAlign = 'center';
        ctx.fillStyle = 'rgba(228, 228, 231, 0.8)';
        ctx.fillText(`${Math.round(edge.distance)}px`, mx, my - 4 / zoom);
        ctx.restore();
      }
    }

    // 6. BodyChunks
    const avgX =
      animatedChunks.reduce((acc, c) => acc + c.x, 0) / Math.max(1, animatedChunks.length);

    for (const chunk of animatedChunks) {
      const headFacingDir = chunk.x >= avgX ? 1 : -1;
      drawChunkWithPattern(
        ctx,
        chunk,
        palette,
        headFacingDir,
        selectedChunkId === chunk.id,
        showHitboxes,
        scaleFactor,
      );
    }

    // 7. Single-PNG Body Atlas Sprite Overlay (or Item Sandbox Icon overlay)
    if (sprites.bodyAtlas.enabled && atlasImgRef.current && leadChunk) {
      const img = atlasImgRef.current;
      const spriteScale =
        activeProject.tier === 'cwt-variant' ? activeProject.cwtVariant.singlePngSprite.scale : 0.8;
      const drawW = img.width * spriteScale;
      const drawH = img.height * spriteScale;
      ctx.save();
      ctx.imageSmoothingEnabled = false;
      ctx.globalAlpha = 0.92;
      ctx.drawImage(img, leadChunk.x - drawW / 2, leadChunk.y - drawH / 2, drawW, drawH);
      ctx.restore();
    } else if (activeProject.tier === 'fisobs-item' && iconImgRef.current && leadChunk) {
      const img = iconImgRef.current;
      const drawSize = leadChunk.radius * 2.2;
      ctx.save();
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(
        img,
        leadChunk.x - drawSize / 2,
        leadChunk.y - drawSize / 2,
        drawSize,
        drawSize,
      );
      ctx.restore();
    }

    ctx.restore();

    // 8. Screen-space Scale Ruler (20px = 1 Rain World tile)
    const oneTileScreenPx = RW_TILE_PX * zoom;
    const fiveTilesScreenPx = oneTileScreenPx * 5;
    const rulerX = 16;
    const rulerY = height - 20;

    ctx.save();
    ctx.fillStyle = 'rgba(15, 17, 22, 0.72)';
    ctx.fillRect(rulerX - 6, rulerY - 22, Math.max(115, fiveTilesScreenPx + 14), 30);
    ctx.strokeStyle = 'rgba(255,255,255,0.16)';
    ctx.lineWidth = 1;
    ctx.strokeRect(rulerX - 6, rulerY - 22, Math.max(115, fiveTilesScreenPx + 14), 30);

    // 1-tile accent bar + 5-tile bar
    ctx.strokeStyle = '#e4e4e7';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(rulerX, rulerY);
    ctx.lineTo(rulerX + fiveTilesScreenPx, rulerY);
    ctx.moveTo(rulerX, rulerY - 5);
    ctx.lineTo(rulerX, rulerY + 2);
    ctx.moveTo(rulerX + oneTileScreenPx, rulerY - 4);
    ctx.lineTo(rulerX + oneTileScreenPx, rulerY + 1);
    ctx.moveTo(rulerX + fiveTilesScreenPx, rulerY - 5);
    ctx.lineTo(rulerX + fiveTilesScreenPx, rulerY + 2);
    ctx.stroke();

    ctx.font = '10px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.fillStyle = '#d4d4d8';
    ctx.fillText('1 Tile = 20px (5 Tiles bar)', rulerX, rulerY - 9);

    // Palette badge in bottom-right
    const badgeText = `${theme.regionCode} · ${theme.name} (Pal ${theme.paletteIndex})`;
    ctx.font = '10px ui-monospace, SFMono-Regular, Menlo, monospace';
    const textW = ctx.measureText(badgeText).width;
    ctx.fillStyle = 'rgba(15, 17, 22, 0.74)';
    ctx.fillRect(width - textW - 26, height - 30, textW + 16, 20);
    ctx.strokeStyle = 'rgba(255,255,255,0.14)';
    ctx.strokeRect(width - textW - 26, height - 30, textW + 16, 20);
    ctx.fillStyle = '#a1a1aa';
    ctx.fillText(badgeText, width - textW - 18, height - 17);
    ctx.restore();
  }, [
    activeProject,
    animPhase,
    dragTick,
    getEffectiveChunks,
    idleMotion,
    pan.x,
    pan.y,
    selectedChunkId,
    showConnections,
    showGrid,
    showHitboxes,
    showVision,
    size,
    theme,
    zoom,
  ]);

  // Pointer interactions: select chunk, drag move, drag resize handle, pan
  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!activeProject) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    canvas.setPointerCapture(e.pointerId);

    const world = screenToWorld(e.clientX, e.clientY);
    const scaleFactor =
      activeProject.tier === 'cwt-variant' && activeProject.cwtVariant.hookPresetFlags.sizeScale
        ? activeProject.cwtVariant.sizeScale
        : 1;

    // Middle mouse or Alt-drag -> Pan
    if (e.button === 1 || e.altKey) {
      dragRef.current = {
        mode: 'pan',
        startScreenX: e.clientX,
        startScreenY: e.clientY,
        origPanX: pan.x,
        origPanY: pan.y,
      };
      return;
    }

    const chunks = activeProject.anatomy.bodyChunks;

    // 1. Check resize handle of currently selected chunk first
    const selectedChunk = chunks.find((c) => c.id === selectedChunkId);
    if (selectedChunk) {
      const handleX = selectedChunk.x + selectedChunk.radius * scaleFactor;
      const handleY = selectedChunk.y;
      const distHandle = Math.hypot(world.x - handleX, world.y - handleY);
      if (distHandle <= Math.max(6, 9 / zoom)) {
        dragRef.current = {
          mode: 'resize',
          chunkId: selectedChunk.id,
          startScreenX: e.clientX,
          startScreenY: e.clientY,
          origChunkX: selectedChunk.x,
          origChunkY: selectedChunk.y,
          origRadius: selectedChunk.radius,
          origPanX: pan.x,
          origPanY: pan.y,
          previewRadius: selectedChunk.radius,
        };
        return;
      }
    }

    // 2. Hit-test body chunks (topmost last in array)
    for (let i = chunks.length - 1; i >= 0; i--) {
      const c = chunks[i];
      const dist = Math.hypot(world.x - c.x, world.y - c.y);
      if (dist <= Math.max(6, c.radius * scaleFactor + 3 / zoom)) {
        setSelectedChunkId(c.id);
        dragRef.current = {
          mode: 'move',
          chunkId: c.id,
          startScreenX: e.clientX,
          startScreenY: e.clientY,
          origChunkX: c.x,
          origChunkY: c.y,
          origPanX: pan.x,
          origPanY: pan.y,
          previewX: c.x,
          previewY: c.y,
        };
        return;
      }
    }

    // 3. Drag empty space -> Pan
    dragRef.current = {
      mode: 'pan',
      startScreenX: e.clientX,
      startScreenY: e.clientY,
      origPanX: pan.x,
      origPanY: pan.y,
    };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const drag = dragRef.current;
    if (!drag || !activeProject) return;

    if (drag.mode === 'pan') {
      setPan({
        x: drag.origPanX + (e.clientX - drag.startScreenX),
        y: drag.origPanY + (e.clientY - drag.startScreenY),
      });
      return;
    }

    if (drag.mode === 'move' && drag.origChunkX !== undefined && drag.origChunkY !== undefined) {
      const dx = (e.clientX - drag.startScreenX) / zoom;
      const dy = (e.clientY - drag.startScreenY) / zoom;
      drag.previewX = Math.round((drag.origChunkX + dx) * 2) / 2;
      drag.previewY = Math.round((drag.origChunkY + dy) * 2) / 2;
      setDragTick((t) => t + 1);
      return;
    }

    if (drag.mode === 'resize' && drag.origChunkX !== undefined && drag.origChunkY !== undefined) {
      const world = screenToWorld(e.clientX, e.clientY);
      const scaleFactor =
        activeProject.tier === 'cwt-variant' && activeProject.cwtVariant.hookPresetFlags.sizeScale
          ? activeProject.cwtVariant.sizeScale
          : 1;
      const rawDist = Math.hypot(world.x - drag.origChunkX, world.y - drag.origChunkY) / scaleFactor;
      drag.previewRadius = Math.max(2, Math.min(60, Math.round(rawDist * 2) / 2));
      setDragTick((t) => t + 1);
    }
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const drag = dragRef.current;
    if (!drag) return;
    dragRef.current = null;
    try {
      canvasRef.current?.releasePointerCapture(e.pointerId);
    } catch {
      // ignore
    }

    if (drag.mode === 'move' && drag.chunkId && drag.previewX !== undefined && drag.previewY !== undefined) {
      if (drag.previewX !== drag.origChunkX || drag.previewY !== drag.origChunkY) {
        const nextX = drag.previewX;
        const nextY = drag.previewY;
        const targetId = drag.chunkId;
        mutateProject((draft) => {
          const target = draft.anatomy.bodyChunks.find((c) => c.id === targetId);
          if (target) {
            target.x = nextX;
            target.y = nextY;
          }
          return draft;
        });
      }
    } else if (drag.mode === 'resize' && drag.chunkId && drag.previewRadius !== undefined) {
      if (drag.previewRadius !== drag.origRadius) {
        const nextRadius = drag.previewRadius;
        const targetId = drag.chunkId;
        mutateProject((draft) => {
          const target = draft.anatomy.bodyChunks.find((c) => c.id === targetId);
          if (target) {
            target.radius = nextRadius;
          }
          return draft;
        });
      }
    }
  };

  const resetView = () => {
    setZoom(2.2);
    setPan({ x: 0, y: 0 });
  };

  const toggleBtnClass = (active: boolean) =>
    `h-7 px-2 rounded text-[11px] font-medium flex items-center gap-1 border transition-colors cursor-pointer ${
      active
        ? 'bg-cyan-500/20 border-cyan-400/50 text-cyan-200'
        : 'bg-[#1a1c22]/90 border-[#2f333d] text-zinc-400 hover:text-zinc-200 hover:bg-[#242830]'
    }`;

  return (
    <div className="flex-1 min-w-0 flex flex-col bg-[#14161a] relative overflow-hidden">
      {/* Top Floating Canvas Toolbar */}
      <div className="h-10 shrink-0 px-3 bg-[#1b1d22] border-b border-[#2e3138] flex items-center justify-between gap-2 overflow-x-auto select-none">
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => setShowHitboxes((v) => !v)}
            className={toggleBtnClass(showHitboxes)}
            title="Toggle BodyChunk hitbox circles & labels"
          >
            <CircleDot className="w-3.5 h-3.5" />
            <span>Hitboxes</span>
          </button>
          <button
            type="button"
            onClick={() => setShowConnections((v) => !v)}
            className={toggleBtnClass(showConnections)}
            title="Toggle BodyChunkConnections bars"
          >
            <Link2 className="w-3.5 h-3.5" />
            <span>Connections</span>
          </button>
          <button
            type="button"
            onClick={() => setShowVision((v) => !v)}
            className={toggleBtnClass(showVision)}
            title={
              activeProject?.tier === 'fisobs-item'
                ? 'Toggle Explosion / Effect Radius'
                : 'Toggle Scaled Vision Radius Ring'
            }
          >
            <Eye className="w-3.5 h-3.5" />
            <span>{activeProject?.tier === 'fisobs-item' ? 'Blast Radius' : 'Vision Radius'}</span>
          </button>
          <button
            type="button"
            onClick={() => setShowGrid((v) => !v)}
            className={toggleBtnClass(showGrid)}
            title="Toggle 20px = 1 Rain World tile grid"
          >
            <Grid3X3 className="w-3.5 h-3.5" />
            <span>Grid (20px)</span>
          </button>
          <button
            type="button"
            onClick={() => setIdleMotion((v) => !v)}
            className={toggleBtnClass(idleMotion)}
            title="Toggle procedural breathing & appendage sway preview"
          >
            <Activity className="w-3.5 h-3.5" />
            <span>Idle Motion</span>
          </button>
        </div>

        {/* Zoom Controls */}
        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={() => setZoom((z) => Math.max(0.5, Number((z * 0.85).toFixed(2))))}
            title="Zoom Out"
            className="h-7 w-7 rounded bg-[#23262e] hover:bg-[#2c303a] border border-[#323642] text-zinc-300 flex items-center justify-center cursor-pointer"
          >
            <ZoomOut className="w-3.5 h-3.5" />
          </button>
          <span className="w-12 text-center text-[11px] font-mono text-zinc-300 tabular-nums">
            {Math.round(zoom * 100)}%
          </span>
          <button
            type="button"
            onClick={() => setZoom((z) => Math.min(4.5, Number((z * 1.15).toFixed(2))))}
            title="Zoom In"
            className="h-7 w-7 rounded bg-[#23262e] hover:bg-[#2c303a] border border-[#323642] text-zinc-300 flex items-center justify-center cursor-pointer"
          >
            <ZoomIn className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={resetView}
            title="Reset View"
            className="h-7 px-2 rounded bg-[#23262e] hover:bg-[#2c303a] border border-[#323642] text-[11px] text-zinc-300 flex items-center gap-1 cursor-pointer"
          >
            <Maximize2 className="w-3 h-3" />
            <span>Reset</span>
          </button>
          {onOpenRender && (
            <>
              <div className="h-4 w-px bg-[#2e3138] mx-1" />
              <button
                type="button"
                onClick={onOpenRender}
                title="Open live Rain World In-Game Render Preview"
                className="h-7 px-2.5 rounded bg-emerald-500/18 hover:bg-emerald-500/28 border border-emerald-400/45 text-[11px] font-medium text-emerald-200 flex items-center gap-1.5 cursor-pointer transition-colors"
              >
                <MonitorPlay className="w-3.5 h-3.5 text-emerald-300" />
                <span>In-Game Render</span>
              </button>
            </>
          )}
        </div>
      </div>

      {/* Interactive Canvas Viewport */}
      <div ref={containerRef} className="flex-1 min-h-0 relative">
        <canvas
          ref={canvasRef}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
          className="w-full h-full block cursor-grab active:cursor-grabbing touch-none"
        />

        {/* Subtle interaction hint pill */}
        <div className="pointer-events-none absolute top-2.5 left-3 px-2 py-1 rounded bg-[#111318]/75 border border-white/10 text-[10px] text-zinc-400">
          Drag chunk to move · Drag cyan dot to resize · Scroll to zoom · Drag backdrop to pan
        </div>
      </div>
    </div>
  );
}
