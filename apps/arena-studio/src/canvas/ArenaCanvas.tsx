/**
 * Rain World Arena Studio — Photoshop-Grade HiDPI Interactive Canvas Component.
 *
 * Locked public seam shared with `frontend-studio`:
 *   `export function ArenaCanvas({ className }: { className?: string })`
 *   `export default ArenaCanvas`
 */

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { getLightmapUrl } from '../api/client';
import { useArenaStore } from '../store/useArenaStore';
import { useUIStore } from '../store/useUIStore';
import {
  cancelToolInteraction,
  createInitialToolInteraction,
  handleToolPointerDown,
  handleToolPointerMove,
  handleToolPointerUp,
  type PendingPinPopover,
  type ToolInteractionState,
} from '../tools/toolHandlers';
import {
  makeViewportTransform,
  renderArenaCanvas,
  RULER_SIZE,
  screenToTileCoords,
} from './renderer';

export interface ArenaCanvasProps {
  className?: string;
}

const PIN_CATEGORIES = ['gameplay', 'aesthetics', 'shortcut', 'lighting', 'bug'] as const;

function isEditableElement(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  return (
    tag === 'INPUT' ||
    tag === 'TEXTAREA' ||
    tag === 'SELECT' ||
    target.isContentEditable
  );
}

export function ArenaCanvas({ className }: ArenaCanvasProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const interactionRef = useRef<ToolInteractionState>(createInitialToolInteraction());
  const lightmapImgRef = useRef<HTMLImageElement | null>(null);
  const sizeRef = useRef<{ width: number; height: number }>({ width: 0, height: 0 });
  const jumpPingRef = useRef<{ x: number; y: number; startedAt: number } | null>(null);
  const lastFitKeyRef = useRef<string>('');
  const lastJumpNonceRef = useRef<number>(0);

  const [cursorStyle, setCursorStyle] = useState<string>('crosshair');
  const [pinPopover, setPinPopover] = useState<PendingPinPopover | null>(null);
  const [pinText, setPinText] = useState<string>('');
  const [pinCategory, setPinCategory] = useState<string>('gameplay');
  const [twoPointBanner, setTwoPointBanner] = useState<string | null>(null);

  // Domain store subscriptions
  const room = useArenaStore((s) => s.room);
  const roomLoadError = useArenaStore((s) => s.roomLoadError);
  const loading = useArenaStore((s) => s.loading);
  const lightmapVersion = useArenaStore((s) => s.lightmapVersion);
  const addPin = useArenaStore((s) => s.addPin);

  // UI store triggers that affect auto-fit / jump / cursor
  const activeTool = useUIStore((s) => s.activeTool);
  const fitRequestId = useUIStore((s) => s.viewport.fitRequestId);
  const jumpTarget = useUIStore((s) => s.viewport.jumpTarget);
  const rulersVisible = useUIStore((s) => s.rulersVisible);

  // Compute and apply auto-fit viewport centering for current room
  const fitRoomToContainer = useCallback(() => {
    const currentRoom = useArenaStore.getState().room;
    const { width, height } = sizeRef.current;
    if (!currentRoom || width <= 40 || height <= 40) return;

    const ui = useUIStore.getState();
    const rulerOff = ui.rulersVisible ? RULER_SIZE : 0;
    const availW = Math.max(80, width - rulerOff - 56);
    const availH = Math.max(80, height - rulerOff - 56);

    const fitZoom = Math.max(
      3,
      Math.min(64, Math.min(availW / currentRoom.width, availH / currentRoom.height))
    );
    const roundedZoom = Math.round(fitZoom * 100) / 100;
    const panX = Math.round((width - rulerOff - currentRoom.width * roundedZoom) / 2);
    const panY = Math.round((height - rulerOff - currentRoom.height * roundedZoom) / 2);

    ui.setZoom(roundedZoom);
    ui.setPan(panX, panY);
  }, []);

  // Load companion lightmap PNG whenever room or lightmapVersion changes
  useEffect(() => {
    if (!room) {
      lightmapImgRef.current = null;
      return;
    }
    let cancelled = false;
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      if (!cancelled) {
        lightmapImgRef.current = img;
      }
    };
    img.onerror = () => {
      if (!cancelled) {
        lightmapImgRef.current = null;
      }
    };
    img.src = getLightmapUrl(lightmapVersion);
    return () => {
      cancelled = true;
    };
  }, [room?.filePath, lightmapVersion]);

  // Cancel stale two-point anchor when user switches tool
  useEffect(() => {
    const interaction = interactionRef.current;
    if (interaction.twoPointAnchor) {
      interaction.twoPointAnchor = null;
      setTwoPointBanner(null);
    }
    if (interaction.pendingPinPopover) {
      interaction.pendingPinPopover = null;
      setPinPopover(null);
    }
  }, [activeTool]);

  // ResizeObserver for sharp DPR-aware HiDPI canvas sizing
  useEffect(() => {
    const container = containerRef.current;
    const canvas = canvasRef.current;
    if (!container || !canvas) return;

    const updateSize = () => {
      const rect = container.getBoundingClientRect();
      const cssW = Math.max(1, Math.floor(rect.width));
      const cssH = Math.max(1, Math.floor(rect.height));
      const dpr = Math.min(window.devicePixelRatio || 1, 3);
      sizeRef.current = { width: cssW, height: cssH };

      const targetW = Math.round(cssW * dpr);
      const targetH = Math.round(cssH * dpr);
      if (canvas.width !== targetW || canvas.height !== targetH) {
        canvas.width = targetW;
        canvas.height = targetH;
      }

      // Trigger initial fit once container has real dimensions
      const currentRoom = useArenaStore.getState().room;
      const currentFitId = useUIStore.getState().viewport.fitRequestId;
      if (currentRoom && cssW > 40 && cssH > 40) {
        const key = `${currentRoom.filePath}:${currentRoom.width}x${currentRoom.height}:${currentFitId}`;
        if (lastFitKeyRef.current !== key) {
          lastFitKeyRef.current = key;
          fitRoomToContainer();
        }
      }
    };

    updateSize();
    const observer = new ResizeObserver(updateSize);
    observer.observe(container);
    return () => observer.disconnect();
  }, [fitRoomToContainer]);

  // Auto-fit when a new room opens or fitRequestId increments
  useEffect(() => {
    if (!room) return;
    const { width, height } = sizeRef.current;
    if (width <= 40 || height <= 40) return;
    const key = `${room.filePath}:${room.width}x${room.height}:${fitRequestId}`;
    if (lastFitKeyRef.current !== key) {
      lastFitKeyRef.current = key;
      fitRoomToContainer();
    }
  }, [room?.filePath, room?.width, room?.height, fitRequestId, fitRoomToContainer]);

  // Center viewport + play beacon ping when jumpTarget updates
  useEffect(() => {
    if (!jumpTarget || jumpTarget.nonce === lastJumpNonceRef.current) return;
    lastJumpNonceRef.current = jumpTarget.nonce;

    const { width, height } = sizeRef.current;
    if (width <= 40 || height <= 40) return;

    const ui = useUIStore.getState();
    const rulerOff = ui.rulersVisible ? RULER_SIZE : 0;
    const targetZoom = Math.max(ui.viewport.zoom, 18);
    const panX = Math.round((width - rulerOff) / 2 - (jumpTarget.x + 0.5) * targetZoom);
    const panY = Math.round((height - rulerOff) / 2 - (jumpTarget.y + 0.5) * targetZoom);
    ui.setZoom(targetZoom);
    ui.setPan(panX, panY);
    jumpPingRef.current = { x: jumpTarget.x, y: jumpTarget.y, startedAt: performance.now() };
  }, [jumpTarget]);

  // Local Spacebar (temporary Hand/Pan) and Escape (cancel drag / 2-point / popover)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (isEditableElement(e.target)) return;

      if (e.code === 'Space' && !e.repeat) {
        e.preventDefault();
        interactionRef.current.spaceHeld = true;
        setCursorStyle('grab');
      } else if (e.key === 'Escape') {
        const cancelled = cancelToolInteraction(interactionRef.current);
        setPinPopover(null);
        setTwoPointBanner(null);
        if (!cancelled) {
          const ui = useUIStore.getState();
          if (ui.marquee) ui.setMarquee(null);
        }
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'Space') {
        interactionRef.current.spaceHeld = false;
        if (interactionRef.current.activeDrag?.kind === 'pan') {
          interactionRef.current.activeDrag = null;
        }
        setCursorStyle('crosshair');
      }
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, []);

  // Main 60 FPS Render Loop
  useEffect(() => {
    let rafId = 0;

    const drawFrame = (timeMs: number) => {
      const canvas = canvasRef.current;
      const arena = useArenaStore.getState();
      const ui = useUIStore.getState();

      if (canvas && arena.room) {
        const ctx = canvas.getContext('2d');
        const { width, height } = sizeRef.current;
        if (ctx && width > 0 && height > 0) {
          const dpr = canvas.width / width;
          ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

          if (jumpPingRef.current && timeMs - jumpPingRef.current.startedAt > 1700) {
            jumpPingRef.current = null;
          }

          renderArenaCanvas({
            ctx,
            width,
            height,
            room: arena.room,
            settings: arena.settings,
            playtest: arena.playtest,
            pins: arena.pins,
            materialsCatalog: arena.materials,
            tilesCatalog: arena.tiles,
            lightmapImage: lightmapImgRef.current,
            ui,
            interaction: interactionRef.current,
            timeMs,
            jumpPing: jumpPingRef.current,
          });
        }
      }

      rafId = window.requestAnimationFrame(drawFrame);
    };

    rafId = window.requestAnimationFrame(drawFrame);
    return () => window.cancelAnimationFrame(rafId);
  }, []);

  // Resolve CSS cursor based on active tool, drag, spaceHeld & hoverTarget
  const syncCursorStyle = useCallback(() => {
    const interaction = interactionRef.current;
    const ui = useUIStore.getState();

    if (interaction.activeDrag?.kind === 'pan') {
      setCursorStyle('grabbing');
      return;
    }
    if (interaction.spaceHeld || ui.activeTool === 'pan') {
      setCursorStyle('grab');
      return;
    }
    if (interaction.activeDrag) {
      if (
        interaction.activeDrag.kind === 'prop_move' ||
        interaction.activeDrag.kind === 'camera_move' ||
        interaction.activeDrag.kind === 'arena_obj_move' ||
        interaction.activeDrag.kind === 'ambient_sound_move'
      ) {
        setCursorStyle('move');
        return;
      }
      if (interaction.activeDrag.kind === 'water_drag') {
        setCursorStyle('ns-resize');
        return;
      }
      setCursorStyle('crosshair');
      return;
    }

    if (ui.activeTool === 'water_level') {
      setCursorStyle('ns-resize');
      return;
    }

    const ht = interaction.hoverTarget;
    if (ht) {
      if (
        ui.activeTool === 'select_marquee' ||
        (ui.activeTool === 'prop_place' && ht.kind.startsWith('prop')) ||
        (ui.activeTool === 'camera_move' && ht.kind.startsWith('camera')) ||
        (ui.activeTool === 'placed_object' && ht.kind.startsWith('arena-obj')) ||
        (ui.activeTool === 'ambient_sound' && ht.kind === 'ambient-sound') ||
        (ui.activeTool === 'feedback_pin' && ht.kind === 'pin')
      ) {
        if (ht.kind === 'prop-corner' || ht.kind === 'camera-corner' || ht.kind === 'arena-obj-handle') {
          setCursorStyle('nwse-resize');
          return;
        }
        if (ht.kind === 'prop-rotate') {
          setCursorStyle('grab');
          return;
        }
        if (ht.kind === 'pin') {
          setCursorStyle('pointer');
          return;
        }
        setCursorStyle('move');
        return;
      }
    }

    setCursorStyle('crosshair');
  }, []);

  const syncAuxiliaryOverlays = useCallback(() => {
    const interaction = interactionRef.current;
    setPinPopover(interaction.pendingPinPopover ? { ...interaction.pendingPinPopover } : null);
    if (interaction.twoPointAnchor?.tool === 'rope') {
      setTwoPointBanner('Catenary Rope: Click end anchor point · Esc to cancel');
    } else if (interaction.twoPointAnchor?.tool === 'auto_route') {
      setTwoPointBanner('Auto-Route Shortcut: Click destination tile · Esc to cancel');
    } else {
      setTwoPointBanner(null);
    }
  }, []);

  const getPointerCoords = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    const rect = canvas?.getBoundingClientRect();
    const screenX = rect ? e.clientX - rect.left : 0;
    const screenY = rect ? e.clientY - rect.top : 0;
    const ui = useUIStore.getState();
    const vp = makeViewportTransform(ui.viewport, ui.rulersVisible);
    const { fracX, fracY, tileX, tileY } = screenToTileCoords(screenX, screenY, vp);
    return { screenX, screenY, fracX, fracY, tileX, tileY };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const currentRoom = useArenaStore.getState().room;
    if (!currentRoom) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);

    const coords = getPointerCoords(e);
    handleToolPointerDown({
      ...coords,
      button: e.button,
      shiftKey: e.shiftKey,
      altKey: e.altKey,
      ctrlKey: e.ctrlKey || e.metaKey,
      room: currentRoom,
      interaction: interactionRef.current,
    });

    if (interactionRef.current.pendingPinPopover) {
      setPinText('');
    }
    syncAuxiliaryOverlays();
    syncCursorStyle();
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const currentRoom = useArenaStore.getState().room;
    if (!currentRoom) return;

    const coords = getPointerCoords(e);
    const ui = useUIStore.getState();
    const inBounds =
      coords.tileX >= 0 &&
      coords.tileY >= 0 &&
      coords.tileX < currentRoom.width &&
      coords.tileY < currentRoom.height;

    const prev = ui.cursorTile;
    if (inBounds) {
      if (!prev || prev.x !== coords.tileX || prev.y !== coords.tileY) {
        ui.setCursorTile({ x: coords.tileX, y: coords.tileY });
      }
    } else if (prev !== null) {
      ui.setCursorTile(null);
    }

    handleToolPointerMove({
      ...coords,
      button: e.button,
      shiftKey: e.shiftKey,
      altKey: e.altKey,
      ctrlKey: e.ctrlKey || e.metaKey,
      room: currentRoom,
      interaction: interactionRef.current,
    });
    syncCursorStyle();
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const currentRoom = useArenaStore.getState().room;
    if (!currentRoom) return;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }

    const coords = getPointerCoords(e);
    void handleToolPointerUp({
      ...coords,
      button: e.button,
      shiftKey: e.shiftKey,
      altKey: e.altKey,
      ctrlKey: e.ctrlKey || e.metaKey,
      room: currentRoom,
      interaction: interactionRef.current,
    });
    syncAuxiliaryOverlays();
    syncCursorStyle();
  };

  const handlePointerLeave = () => {
    if (!interactionRef.current.activeDrag) {
      interactionRef.current.hoverTile = null;
      interactionRef.current.hoverTarget = null;
      useUIStore.getState().setCursorTile(null);
    }
  };

  // Cursor-centered Wheel Zoom (`3..64` px/tile)
  const handleWheel = (e: React.WheelEvent<HTMLCanvasElement>) => {
    e.preventDefault();
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const mouseX = e.clientX - rect.left;
    const mouseY = e.clientY - rect.top;

    const ui = useUIStore.getState();
    const rulerOff = ui.rulersVisible ? RULER_SIZE : 0;
    const oldZoom = ui.viewport.zoom;
    const factor = e.deltaY < 0 ? 1.14 : 1 / 1.14;
    const nextZoom = Math.max(3, Math.min(64, Number((oldZoom * factor).toFixed(3))));
    if (nextZoom === oldZoom) return;

    // Keep tile coordinate under mouse fixed on screen
    const tileX = (mouseX - rulerOff - ui.viewport.panX) / oldZoom;
    const tileY = (mouseY - rulerOff - ui.viewport.panY) / oldZoom;
    const nextPanX = mouseX - rulerOff - tileX * nextZoom;
    const nextPanY = mouseY - rulerOff - tileY * nextZoom;

    ui.setZoom(nextZoom);
    ui.setPan(nextPanX, nextPanY);
  };

  const handlePinSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pinPopover || !pinText.trim()) return;
    const layer = useUIStore.getState().activeLayer;
    const created = await addPin({
      x: pinPopover.x,
      y: pinPopover.y,
      layer,
      category: pinCategory,
      text: pinText.trim(),
      author: 'user',
    });
    if (created) {
      useUIStore.getState().setSelectedPinId(created.id);
    }
    interactionRef.current.pendingPinPopover = null;
    setPinPopover(null);
    setPinText('');
  };

  // Clamp inline pin popover cleanly inside canvas bounds
  const popoverLeft = pinPopover
    ? Math.max(12, Math.min((sizeRef.current.width || 600) - 272, pinPopover.screenX + 12))
    : 0;
  const popoverTop = pinPopover
    ? Math.max(12, Math.min((sizeRef.current.height || 400) - 165, pinPopover.screenY + 12))
    : 0;

  return (
    <div
      ref={containerRef}
      className={`relative h-full w-full overflow-hidden bg-[#131519] select-none ${className ?? ''}`}
      data-rulers={rulersVisible ? 'on' : 'off'}
    >
      <canvas
        ref={canvasRef}
        className="block h-full w-full touch-none"
        style={{ cursor: cursorStyle }}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        onPointerLeave={handlePointerLeave}
        onWheel={handleWheel}
        onContextMenu={(e) => e.preventDefault()}
      />

      {/* Active 2-Point Tool Hint Pill */}
      {twoPointBanner && (
        <div className="pointer-events-none absolute top-8 left-1/2 z-20 -translate-x-1/2 rounded-full border border-cyan-500/50 bg-zinc-900/95 px-3.5 py-1 text-xs font-medium text-cyan-200 shadow-lg backdrop-blur">
          {twoPointBanner}
        </div>
      )}

      {/* Inline Feedback Pin Creator Popover */}
      {pinPopover && (
        <form
          onSubmit={handlePinSubmit}
          style={{ left: popoverLeft, top: popoverTop }}
          className="absolute z-30 w-64 rounded-lg border border-zinc-700 bg-[#1f2126]/98 p-3 shadow-2xl backdrop-blur"
          onPointerDown={(e) => e.stopPropagation()}
        >
          <div className="mb-2 flex items-center justify-between text-[11px] font-medium text-zinc-300">
            <span>
              New Feedback Pin{' '}
              <span className="font-mono text-cyan-400">
                ({pinPopover.x}, {pinPopover.y})
              </span>
            </span>
            <button
              type="button"
              onClick={() => {
                interactionRef.current.pendingPinPopover = null;
                setPinPopover(null);
              }}
              className="text-zinc-500 hover:text-zinc-200"
            >
              ✕
            </button>
          </div>
          <div className="mb-2 flex flex-wrap gap-1">
            {PIN_CATEGORIES.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setPinCategory(cat)}
                className={`rounded px-1.5 py-0.5 text-[10px] capitalize transition ${
                  pinCategory === cat
                    ? 'bg-cyan-500/25 text-cyan-300 ring-1 ring-cyan-400/60'
                    : 'bg-zinc-800 text-zinc-400 hover:bg-zinc-700 hover:text-zinc-200'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>
          <textarea
            autoFocus
            rows={2}
            value={pinText}
            onChange={(e) => setPinText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                void handlePinSubmit(e);
              } else if (e.key === 'Escape') {
                interactionRef.current.pendingPinPopover = null;
                setPinPopover(null);
              }
            }}
            placeholder="Describe feedback for AI or co-edit..."
            className="mb-2 w-full resize-none rounded border border-zinc-700 bg-zinc-900 px-2 py-1.5 text-xs text-zinc-100 placeholder-zinc-500 focus:border-cyan-500 focus:outline-none"
          />
          <div className="flex justify-end gap-1.5">
            <button
              type="button"
              onClick={() => {
                interactionRef.current.pendingPinPopover = null;
                setPinPopover(null);
              }}
              className="rounded px-2 py-1 text-[11px] text-zinc-400 hover:bg-zinc-800 hover:text-zinc-200"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={!pinText.trim()}
              className="rounded bg-cyan-600 px-2.5 py-1 text-[11px] font-medium text-white hover:bg-cyan-500 disabled:opacity-40"
            >
              Save Pin
            </button>
          </div>
        </form>
      )}

      {/* Empty / Loading Overlay when no Arena room is open */}
      {!room && (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
          <div className="max-w-sm rounded-xl border border-zinc-800 bg-[#1f2126]/90 px-6 py-5 text-center shadow-xl">
            <div className="mb-1 text-sm font-semibold text-zinc-200">
              {loading ? 'Loading Arena room…' : 'No Arena Open'}
            </div>
            <p className="text-xs text-zinc-400">
              {roomLoadError
                ? roomLoadError
                : 'Select an Arena project from the top menu or create a new Arena to start sculpting.'}
            </p>
          </div>
        </div>
      )}
    </div>
  );
}

export default ArenaCanvas;
