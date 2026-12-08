/**
 * Locked public clipboard & marquee manipulation helpers for Rain World Arena Studio.
 *
 * Seam shared with `frontend-studio` (TopMenuBar Edit menu, KeyboardShortcuts Ctrl+C/V/Del).
 */

import { GEO_TYPE } from '@shared/constants';
import { flipGeoHorizontal, flipGeoVertical } from '@shared/stamps';
import type { PasteCellEntry } from '@shared/types';
import { useArenaStore } from '../store/useArenaStore';
import { useUIStore, type MarqueeRect, type PhotoshopLayerId } from '../store/useUIStore';
import { getLayerData } from './geometryHelpers';

function normalizeMarquee(
  marquee: MarqueeRect,
  width: number,
  height: number
): { x1: number; y1: number; x2: number; y2: number } | null {
  const x1 = Math.max(0, Math.min(width - 1, Math.trunc(Math.min(marquee.x1, marquee.x2))));
  const x2 = Math.max(0, Math.min(width - 1, Math.trunc(Math.max(marquee.x1, marquee.x2))));
  const y1 = Math.max(0, Math.min(height - 1, Math.trunc(Math.min(marquee.y1, marquee.y2))));
  const y2 = Math.max(0, Math.min(height - 1, Math.trunc(Math.max(marquee.y1, marquee.y2))));
  if (x1 > x2 || y1 > y2) return null;
  return { x1, y1, x2, y2 };
}

function getActivePhotoshopLayerId(): PhotoshopLayerId {
  const activeLayer = useUIStore.getState().activeLayer;
  return activeLayer === 1 ? 'layer1' : activeLayer === 2 ? 'layer2' : 'layer3';
}

function warnIfActiveLayerLocked(): boolean {
  const ui = useUIStore.getState();
  const layerId = getActivePhotoshopLayerId();
  if (ui.layers[layerId]?.locked) {
    useArenaStore
      .getState()
      .showToast(`Layer ${ui.activeLayer} is locked — unlock it in Layers panel`, 'warning');
    return true;
  }
  return false;
}

/**
 * Copies cells inside the current `marquee` on `activeLayer` into `useUIStore.clipboard`
 * using 0-based relative coordinates `(x - x1, y - y1)`. Returns the copied cell count.
 */
export function copyMarqueeSelection(): number {
  const room = useArenaStore.getState().room;
  const ui = useUIStore.getState();
  if (!room || !ui.marquee) {
    useArenaStore.getState().showToast('Select a marquee region first (M)', 'info');
    return 0;
  }

  const bounds = normalizeMarquee(ui.marquee, room.width, room.height);
  if (!bounds) return 0;

  const layerData = getLayerData(room, ui.activeLayer);
  if (!layerData) return 0;

  // Index sparse objects & materials inside bounds for O(1) lookup
  const objMap = new Map<string, typeof layerData.objects[number][2]>();
  for (const [ox, oy, objs] of layerData.objects) {
    if (ox >= bounds.x1 && ox <= bounds.x2 && oy >= bounds.y1 && oy <= bounds.y2) {
      objMap.set(`${ox},${oy}`, [...objs]);
    }
  }
  const matMap = new Map<string, string>();
  for (const [mx, my, mat] of layerData.materials) {
    if (mx >= bounds.x1 && mx <= bounds.x2 && my >= bounds.y1 && my <= bounds.y2) {
      matMap.set(`${mx},${my}`, mat);
    }
  }

  const copied: PasteCellEntry[] = [];
  for (let y = bounds.y1; y <= bounds.y2; y++) {
    for (let x = bounds.x1; x <= bounds.x2; x++) {
      const key = `${x},${y}`;
      const geo = layerData.geo[y * room.width + x] ?? GEO_TYPE.AIR;
      const objects = objMap.get(key) ?? [];
      const material = matMap.get(key) ?? null;
      copied.push({
        x: x - bounds.x1,
        y: y - bounds.y1,
        layer: ui.activeLayer,
        geo,
        objects,
        material,
      });
    }
  }

  ui.setClipboard(copied);
  useArenaStore
    .getState()
    .showToast(
      `Copied ${bounds.x2 - bounds.x1 + 1}×${bounds.y2 - bounds.y1 + 1} (${copied.length} cells) from L${ui.activeLayer}`,
      'info'
    );
  return copied.length;
}

/**
 * Pastes `useUIStore.clipboard` onto `activeLayer` at `(targetX, targetY)` (defaults to
 * cursorTile, then marquee top-left offset by (+2,+2), or room center) via `paste_cells`.
 */
export async function pasteClipboardAt(targetX?: number, targetY?: number): Promise<void> {
  const arena = useArenaStore.getState();
  const ui = useUIStore.getState();
  const room = arena.room;
  if (!room || !ui.clipboard || ui.clipboard.length === 0) {
    arena.showToast('Clipboard is empty — copy a marquee selection first (Ctrl+C)', 'info');
    return;
  }
  if (warnIfActiveLayerLocked()) return;

  let maxRelX = 0;
  let maxRelY = 0;
  for (const entry of ui.clipboard) {
    if (entry.x > maxRelX) maxRelX = entry.x;
    if (entry.y > maxRelY) maxRelY = entry.y;
  }

  let originX: number;
  let originY: number;
  if (targetX !== undefined && targetY !== undefined) {
    originX = Math.trunc(targetX);
    originY = Math.trunc(targetY);
  } else if (ui.cursorTile) {
    originX = Math.trunc(ui.cursorTile.x);
    originY = Math.trunc(ui.cursorTile.y);
  } else if (ui.marquee) {
    originX = Math.min(room.width - 1, Math.trunc(Math.min(ui.marquee.x1, ui.marquee.x2)) + 2);
    originY = Math.min(room.height - 1, Math.trunc(Math.min(ui.marquee.y1, ui.marquee.y2)) + 2);
  } else {
    originX = Math.max(0, Math.floor((room.width - (maxRelX + 1)) / 2));
    originY = Math.max(0, Math.floor((room.height - (maxRelY + 1)) / 2));
  }

  const cells: PasteCellEntry[] = ui.clipboard.map((entry) => ({
    x: originX + entry.x,
    y: originY + entry.y,
    layer: ui.activeLayer,
    geo: entry.geo,
    objects: entry.objects ? [...entry.objects] : [],
    material: entry.material ?? null,
  }));

  const res = await arena.applyPatch(
    [{ op: 'paste_cells', cells, replaceObjects: true, ignoreOutOfBounds: true }],
    `Paste ${maxRelX + 1}×${maxRelY + 1} to L${ui.activeLayer}`
  );
  if (res) {
    ui.setMarquee({
      x1: Math.max(0, originX),
      y1: Math.max(0, originY),
      x2: Math.min(room.width - 1, originX + maxRelX),
      y2: Math.min(room.height - 1, originY + maxRelY),
    });
  }
}

/**
 * Clears all cells inside `marquee` on `activeLayer` to AIR (also clearing objects & materials).
 */
export async function clearMarqueeSelection(): Promise<void> {
  const arena = useArenaStore.getState();
  const ui = useUIStore.getState();
  const room = arena.room;
  if (!room || !ui.marquee) return;
  if (warnIfActiveLayerLocked()) return;

  const bounds = normalizeMarquee(ui.marquee, room.width, room.height);
  if (!bounds) return;

  const cells: PasteCellEntry[] = [];
  for (let y = bounds.y1; y <= bounds.y2; y++) {
    for (let x = bounds.x1; x <= bounds.x2; x++) {
      cells.push({
        x,
        y,
        layer: ui.activeLayer,
        geo: GEO_TYPE.AIR,
        objects: [],
        material: null,
      });
    }
  }

  await arena.applyPatch(
    [{ op: 'paste_cells', cells, replaceObjects: true, ignoreOutOfBounds: true }],
    `Clear ${bounds.x2 - bounds.x1 + 1}×${bounds.y2 - bounds.y1 + 1} on L${ui.activeLayer}`
  );
}

/**
 * Fills all cells inside `marquee` on `activeLayer` with `activeGeo`
 * (and `activeMaterial` when filling non-air geometry).
 */
export async function fillMarqueeSelection(): Promise<void> {
  const arena = useArenaStore.getState();
  const ui = useUIStore.getState();
  const room = arena.room;
  if (!room || !ui.marquee) return;
  if (warnIfActiveLayerLocked()) return;

  const bounds = normalizeMarquee(ui.marquee, room.width, room.height);
  if (!bounds) return;

  const material =
    ui.activeGeo === GEO_TYPE.AIR
      ? null
      : ui.activeMaterial && ui.activeMaterial !== room.defaultMaterial
        ? ui.activeMaterial
        : undefined;

  await arena.applyPatch(
    [
      {
        op: 'fill_rect',
        x1: bounds.x1,
        y1: bounds.y1,
        x2: bounds.x2,
        y2: bounds.y2,
        layer: ui.activeLayer,
        geo: ui.activeGeo,
        ...(material !== undefined ? { material } : {}),
      },
    ],
    `Fill ${bounds.x2 - bounds.x1 + 1}×${bounds.y2 - bounds.y1 + 1} on L${ui.activeLayer}`
  );
}

/**
 * Flips geometry (including properly mirrored 45° slopes!), objects, and materials
 * inside `marquee` on `activeLayer` horizontally (`'h'`) or vertically (`'v'`).
 */
export async function flipMarqueeSelection(axis: 'h' | 'v'): Promise<void> {
  const arena = useArenaStore.getState();
  const ui = useUIStore.getState();
  const room = arena.room;
  if (!room || !ui.marquee) {
    arena.showToast('Select a marquee region first to flip (M)', 'info');
    return;
  }
  if (warnIfActiveLayerLocked()) return;

  const bounds = normalizeMarquee(ui.marquee, room.width, room.height);
  if (!bounds) return;

  const layerData = getLayerData(room, ui.activeLayer);
  if (!layerData) return;

  const objMap = new Map<string, typeof layerData.objects[number][2]>();
  for (const [ox, oy, objs] of layerData.objects) {
    if (ox >= bounds.x1 && ox <= bounds.x2 && oy >= bounds.y1 && oy <= bounds.y2) {
      objMap.set(`${ox},${oy}`, [...objs]);
    }
  }
  const matMap = new Map<string, string>();
  for (const [mx, my, mat] of layerData.materials) {
    if (mx >= bounds.x1 && mx <= bounds.x2 && my >= bounds.y1 && my <= bounds.y2) {
      matMap.set(`${mx},${my}`, mat);
    }
  }

  const cells: PasteCellEntry[] = [];
  for (let y = bounds.y1; y <= bounds.y2; y++) {
    for (let x = bounds.x1; x <= bounds.x2; x++) {
      const srcX = axis === 'h' ? bounds.x1 + (bounds.x2 - x) : x;
      const srcY = axis === 'v' ? bounds.y1 + (bounds.y2 - y) : y;
      const srcKey = `${srcX},${srcY}`;
      const rawGeo = layerData.geo[srcY * room.width + srcX] ?? GEO_TYPE.AIR;
      const flippedGeo =
        axis === 'h' ? flipGeoHorizontal(rawGeo) : flipGeoVertical(rawGeo);
      cells.push({
        x,
        y,
        layer: ui.activeLayer,
        geo: flippedGeo,
        objects: objMap.get(srcKey) ?? [],
        material: matMap.get(srcKey) ?? null,
      });
    }
  }

  await arena.applyPatch(
    [{ op: 'paste_cells', cells, replaceObjects: true, ignoreOutOfBounds: true }],
    `Flip ${axis === 'h' ? 'Horizontal' : 'Vertical'} on L${ui.activeLayer}`
  );
}
