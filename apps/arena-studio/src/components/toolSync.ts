/**
 * Helpers to keep `useUIStore`'s `activeTool` and related sub-tool options
 * tightly synchronized across LeftToolDock, ToolOptionsBar, CatalogPanel, and KeyboardShortcuts.
 */

import { GEO_TYPE, type EditorToolId } from '@shared/constants';
import { useUIStore, type ToolOptionsState } from '@/store/useUIStore';

export function selectEditorTool(toolId: EditorToolId, extraOptions?: Partial<ToolOptionsState>): void {
  const ui = useUIStore.getState();
  const patch: Partial<ToolOptionsState> = { ...extraOptions };

  switch (toolId) {
    case 'geo_brush':
      if (ui.activeGeo === GEO_TYPE.AIR) {
        patch.activeGeo = GEO_TYPE.SOLID;
      }
      break;
    case 'geo_eraser':
      patch.activeGeo = GEO_TYPE.AIR;
      break;
    case 'geo_platform':
      patch.activeGeo = GEO_TYPE.PLATFORM;
      break;
    case 'geo_glass':
      patch.activeGeo = GEO_TYPE.GLASS;
      break;
    case 'geo_rect':
      if (ui.activeShape !== 'rect' && ui.activeShape !== 'rect_hollow' && ui.activeShape !== 'ellipse') {
        patch.activeShape = 'rect';
      }
      break;
    case 'geo_line':
      patch.activeShape = 'line';
      break;
    case 'organic_sculpt':
      patch.activeShape = 'hill';
      break;
    case 'pole_v':
      patch.poleMode = 'v';
      break;
    case 'pole_h':
      patch.poleMode = 'h';
      break;
    case 'pole_cross':
      patch.poleMode = 'cross';
      break;
    case 'room_entrance':
      patch.entranceSubTool = 'room_entrance';
      break;
    case 'shortcut_entrance':
      patch.entranceSubTool = 'shortcut_entrance';
      break;
    case 'shortcut_path':
      if (ui.entranceSubTool !== 'shortcut_path' && ui.entranceSubTool !== 'auto_route') {
        patch.entranceSubTool = 'shortcut_path';
      }
      break;
    case 'creature_den':
      patch.entranceSubTool = 'creature_den';
      break;
    case 'whack_a_mole':
      patch.entranceSubTool = 'whack_a_mole';
      break;
    case 'garbage_worm':
      patch.entranceSubTool = 'garbage_worm';
      break;
    case 'scavenger_hole':
      patch.entranceSubTool = 'scavenger_hole';
      break;
    case 'stamp':
      patch.entranceSubTool = 'stamp';
      break;
    case 'material_brush':
      patch.tileOrMaterialMode = 'material';
      break;
    case 'tile_place':
      patch.tileOrMaterialMode = 'tile';
      break;
    case 'prop_place':
      patch.propSubTool = 'prop';
      break;
    case 'rope_place':
      patch.propSubTool = 'rope';
      break;
    case 'ambient_sound':
      patch.arenaObjectKind = 'AmbientSound';
      break;
    case 'placed_object':
      if (ui.arenaObjectKind === 'AmbientSound') {
        patch.arenaObjectKind = 'MultiplayerItem';
      }
      break;
    default:
      break;
  }

  ui.setActiveTool(toolId);
  if (Object.keys(patch).length > 0) {
    ui.setToolOptions(patch);
  }
}

export function isTypingElement(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
  if (target.isContentEditable) return true;
  return false;
}
