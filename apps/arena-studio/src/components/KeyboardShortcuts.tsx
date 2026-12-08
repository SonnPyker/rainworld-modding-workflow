import { useEffect } from 'react';
import { EDITOR_TOOL_META, GEO_TYPE, type EditorToolId, type GeoTypeId } from '@shared/constants';
import type { CardinalDirection } from '@shared/types';
import { useArenaStore } from '@/store/useArenaStore';
import { useUIStore } from '@/store/useUIStore';
import {
  clearMarqueeSelection,
  copyMarqueeSelection,
  pasteClipboardAt,
} from '@/tools/clipboardHelpers';
import { isTypingElement, selectEditorTool } from './toolSync';

const SINGLE_KEY_TOOL_MAP: Record<string, EditorToolId> = {};
for (const meta of EDITOR_TOOL_META) {
  if (meta.shortcut && meta.shortcut.length === 1) {
    SINGLE_KEY_TOOL_MAP[meta.shortcut.toLowerCase()] = meta.id;
  }
}

export function KeyboardShortcuts() {
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (isTypingElement(e.target)) return;

      const ctrl = e.ctrlKey || e.metaKey;
      const key = e.key.toLowerCase();
      const ui = useUIStore.getState();
      const arena = useArenaStore.getState();

      // Help modal: ?
      if (e.key === '?' && !ctrl && !e.altKey) {
        e.preventDefault();
        ui.setShortcutsModalOpen(!ui.shortcutsModalOpen);
        return;
      }

      // Close open modals on Escape
      if (e.key === 'Escape') {
        if (ui.shortcutsModalOpen || ui.newArenaModalOpen || ui.resizeModalOpen) {
          e.preventDefault();
          ui.setShortcutsModalOpen(false);
          ui.setNewArenaModalOpen(false);
          ui.setResizeModalOpen(false);
          return;
        }
      }

      // Ctrl/Cmd combinations
      if (ctrl) {
        if (key === 's') {
          e.preventDefault();
          if (arena.room) void arena.saveRoom();
          return;
        }
        if (key === 'n' && !e.shiftKey) {
          e.preventDefault();
          ui.setNewArenaModalOpen(true);
          return;
        }
        if (key === 'z' && !e.shiftKey) {
          e.preventDefault();
          void arena.undo();
          return;
        }
        if (key === 'y' || (key === 'z' && e.shiftKey)) {
          e.preventDefault();
          void arena.redo();
          return;
        }
        if (key === '0') {
          e.preventDefault();
          ui.requestFit();
          return;
        }
        if (key === '1') {
          e.preventDefault();
          ui.setZoom(16);
          return;
        }
        if (e.key === "'") {
          e.preventDefault();
          ui.toggleGrid();
          return;
        }
        if (key === 'c' && ui.mode === 'editor') {
          if (ui.marquee) {
            e.preventDefault();
            const count = copyMarqueeSelection();
            arena.showToast(
              count > 0 ? `Copied ${count} cell(s)` : 'Selection empty',
              'info'
            );
          }
          return;
        }
        if (key === 'v' && ui.mode === 'editor') {
          if (ui.clipboard && ui.clipboard.length > 0) {
            e.preventDefault();
            void pasteClipboardAt();
          }
          return;
        }
        return;
      }

      // Remaining shortcuts only apply in Editor mode without Alt
      if (ui.mode !== 'editor' || e.altKey) return;

      // Active Layer switching: 1 / 2 / 3
      if (e.key === '1' || e.key === '2' || e.key === '3') {
        e.preventDefault();
        ui.setActiveLayer(Number(e.key) as 1 | 2 | 3);
        return;
      }

      // Brush Size: [ / ]
      if (e.key === '[') {
        e.preventDefault();
        ui.setToolOptions({ brushSize: Math.max(1, ui.brushSize - 1) });
        return;
      }
      if (e.key === ']') {
        e.preventDefault();
        ui.setToolOptions({ brushSize: Math.min(15, ui.brushSize + 1) });
        return;
      }

      // Context-aware Rotate: R (clockwise) / Shift+R (counter-clockwise)
      if (key === 'r') {
        const dirStep = e.shiftKey ? -1 : 1;
        const slopeCycle: GeoTypeId[] = [
          GEO_TYPE.SLOPE_RIGHT_UP,
          GEO_TYPE.SLOPE_LEFT_UP,
          GEO_TYPE.SLOPE_LEFT_DOWN,
          GEO_TYPE.SLOPE_RIGHT_DOWN,
        ];
        const facingCycle: CardinalDirection[] = ['right', 'down', 'left', 'up'];

        if (
          ui.activeTool === 'room_entrance' ||
          ui.activeTool === 'creature_den' ||
          ui.activeTool === 'shortcut_entrance' ||
          ui.activeTool === 'stamp'
        ) {
          e.preventDefault();
          const idx = facingCycle.indexOf(ui.entranceFacing);
          const next = facingCycle[(idx + dirStep + facingCycle.length) % facingCycle.length];
          ui.setToolOptions({ entranceFacing: next });
          return;
        }
        if (
          ui.activeTool === 'geo_slope' ||
          (ui.activeTool === 'geo_brush' && slopeCycle.includes(ui.activeGeo))
        ) {
          e.preventDefault();
          const idx = Math.max(0, slopeCycle.indexOf(ui.activeGeo));
          const next = slopeCycle[(idx + dirStep + slopeCycle.length) % slopeCycle.length];
          ui.setToolOptions({ activeGeo: next });
          return;
        }
        if (ui.activeTool === 'prop_place') {
          e.preventDefault();
          const nextDeg = ((ui.propRotation + dirStep * 15) % 360 + 360) % 360;
          ui.setToolOptions({ propRotation: nextDeg });
          return;
        }
        if (ui.activeTool === 'placed_object' && ui.arenaObjectKind === 'LightBeam') {
          e.preventDefault();
          const nextDeg = Math.max(-180, Math.min(180, ui.lightBeamAngle + dirStep * 15));
          ui.setToolOptions({ lightBeamAngle: nextDeg });
          return;
        }
        return;
      }

      // Flip Stamp horizontally (X) / vertically (Y)
      if (ui.activeTool === 'stamp' && !e.shiftKey) {
        if (key === 'x') {
          e.preventDefault();
          ui.setToolOptions({ stampFlipX: !ui.stampFlipX });
          return;
        }
        if (key === 'y') {
          e.preventDefault();
          ui.setToolOptions({ stampFlipY: !ui.stampFlipY });
          return;
        }
      }

      // Delete / Backspace: clear marquee or delete selected prop / camera / arena object
      if (e.key === 'Delete' || e.key === 'Backspace') {
        if (ui.marquee) {
          e.preventDefault();
          void clearMarqueeSelection();
          return;
        }
        if (ui.selectedPropIndex !== null && arena.room?.props[ui.selectedPropIndex]) {
          e.preventDefault();
          const idx = ui.selectedPropIndex;
          ui.setSelectedPropIndex(null);
          void arena.applyPatch([{ op: 'remove_prop', index: idx }], `Delete Prop #${idx}`);
          return;
        }
        if (
          ui.selectedCameraIndex !== null &&
          arena.room &&
          arena.room.cameras.length > 1 &&
          arena.room.cameras[ui.selectedCameraIndex]
        ) {
          e.preventDefault();
          const idx = ui.selectedCameraIndex;
          ui.setSelectedCameraIndex(null);
          void arena.applyPatch([{ op: 'remove_camera', index: idx }], `Remove Camera #${idx}`);
          return;
        }
        if (
          ui.selectedArenaObjectIndex !== null &&
          arena.settings?.settings.placedObjects[ui.selectedArenaObjectIndex]
        ) {
          e.preventDefault();
          const idx = ui.selectedArenaObjectIndex;
          const nextPlaced = arena.settings.settings.placedObjects.filter((_, i) => i !== idx);
          ui.setSelectedArenaObjectIndex(null);
          void arena.saveSettings({
            settings: { ...arena.settings.settings, placedObjects: nextPlaced },
          });
          return;
        }
        return;
      }

      // Single-letter tool shortcuts
      const mappedTool = SINGLE_KEY_TOOL_MAP[key];
      if (mappedTool) {
        e.preventDefault();
        selectEditorTool(mappedTool);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  return null;
}
