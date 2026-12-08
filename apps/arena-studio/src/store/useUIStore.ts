/**
 * Photoshop-style UI & Tool State Zustand store for Rain World Arena Studio.
 *
 * Shared between `frontend-canvas` (HTML5 Canvas engine) and `frontend-studio`
 * (top bar, left toolbar, tool options bar, right inspector/layers/catalog/history,
 * preview LUT studio, and QA/deploy panels).
 */

import { create } from 'zustand';
import {
  GEO_TYPE,
  OBJECT_TYPE,
  type AmbientSoundType,
  type EditorToolId,
  type GeoTypeId,
  type InsectGroupSpecies,
  type MultiplayerItemType,
  type ObjectTypeId,
} from '@shared/constants';
import type {
  ArenaStampId,
  CardinalDirection,
  LayerIndex,
  PasteCellEntry,
} from '@shared/types';

export type StudioViewMode = 'editor' | 'preview' | 'deploy';

export type PhotoshopLayerId =
  | 'arenaObjects'
  | 'cameras'
  | 'shortcuts'
  | 'lightmap'
  | 'effects'
  | 'props'
  | 'layer1'
  | 'layer2'
  | 'layer3'
  | 'water'
  | 'playtest'
  | 'pins';

export interface LayerDisplayConfig {
  visible: boolean;
  opacity: number;
  locked: boolean;
}

export type PhotoshopLayersMap = Record<PhotoshopLayerId, LayerDisplayConfig>;

export type BrushShape = 'circle' | 'square';

export type EntranceSubTool =
  | 'room_entrance'
  | 'shortcut_entrance'
  | 'shortcut_path'
  | 'auto_route'
  | 'creature_den'
  | 'whack_a_mole'
  | 'garbage_worm'
  | 'scavenger_hole'
  | 'stamp';

export type ShapeSubTool = 'line' | 'rect' | 'rect_hollow' | 'ellipse' | 'hill';
export type PoleSubTool = 'h' | 'v' | 'cross' | 'hive' | 'forbid_fly';
export type TileOrMaterialMode = 'material' | 'tile';
export type MaterialPaintMode = 'brush' | 'rect' | 'rect_hollow' | 'ellipse' | 'line' | 'fill';
export type TilePlaceMode = 'normal' | 'force' | 'geometry';
export type PropSubTool = 'prop' | 'rope';
export type EffectBrushMode = 'paint' | 'erase';
export type LightmapBrushMode = 'light' | 'shadow';
export type ArenaObjectKind =
  | 'MultiplayerItem'
  | 'Food'
  | 'InsectGroup'
  | 'LightBeam'
  | 'LightSource'
  | 'SpotLight'
  | 'AmbientSound'
  | 'CustomDecal';

export type RightPanelTab = 'layers' | 'inspector' | 'catalog' | 'history';
export type CatalogSubTab =
  | 'materials'
  | 'tiles'
  | 'props'
  | 'effects'
  | 'arena_items'
  | 'stamps';

export interface MarqueeRect {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

export interface ViewportState {
  zoom: number;
  panX: number;
  panY: number;
  fitRequestId: number;
  jumpTarget: { x: number; y: number; nonce: number } | null;
}

export interface PreviewOptionsState {
  palette: number;
  fadePalette: number | null;
  fadeStrength: number;
  effectColorA: number;
  effectColorB: number;
  darkness: number;
  screenFile: string | null;
  splitCompare: boolean;
  splitRatio: number;
  viewMode: 'screen' | 'panorama';
}

export interface ToolOptionsState {
  brushSize: number;
  brushShape: BrushShape;
  brushHardness: number;
  symmetryX: boolean;
  activeGeo: GeoTypeId;
  activeObject: ObjectTypeId;
  entranceSubTool: EntranceSubTool;
  entranceFacing: CardinalDirection;
  activeStampId: ArenaStampId;
  stampFlipX: boolean;
  stampFlipY: boolean;
  stampPipeLength: number;
  activeShape: ShapeSubTool;
  poleMode: PoleSubTool;
  tileOrMaterialMode: TileOrMaterialMode;
  materialPaintMode: MaterialPaintMode;
  materialSolidOnly: boolean;
  activeMaterial: string;
  activeTile: string | null;
  tilePlaceMode: TilePlaceMode;
  propSubTool: PropSubTool;
  activeProp: string | null;
  propDepth: number;
  propScale: number;
  propRotation: number;
  ropeSag: number;
  ropeRelease: 'none' | 'left' | 'right';
  activeEffectIndex: number;
  effectIntensity: number;
  effectMode: EffectBrushMode;
  lightmapMode: LightmapBrushMode;
  lightmapFeather: number;
  lightmapOpacity: number;
  arenaObjectKind: ArenaObjectKind;
  arenaItemName: MultiplayerItemType | string;
  arenaFoodType: string;
  arenaInsectSpecies: InsectGroupSpecies | string;
  arenaSoundSample: string;
  arenaSoundKind: AmbientSoundType;
  lightBeamWidth: number;
  lightBeamLength: number;
  lightBeamAngle: number;
}

export const DEFAULT_PHOTOSHOP_LAYERS: PhotoshopLayersMap = {
  arenaObjects: { visible: true, opacity: 1, locked: false },
  cameras: { visible: true, opacity: 0.9, locked: false },
  shortcuts: { visible: true, opacity: 1, locked: false },
  lightmap: { visible: true, opacity: 0.45, locked: false },
  effects: { visible: true, opacity: 0.65, locked: false },
  props: { visible: true, opacity: 0.9, locked: false },
  layer1: { visible: true, opacity: 1, locked: false },
  layer2: { visible: true, opacity: 0.72, locked: false },
  layer3: { visible: true, opacity: 0.45, locked: false },
  water: { visible: true, opacity: 0.65, locked: false },
  playtest: { visible: false, opacity: 0.55, locked: true },
  pins: { visible: true, opacity: 1, locked: false },
};

export interface UIStoreState extends ToolOptionsState {
  mode: StudioViewMode;
  activeTool: EditorToolId;
  activeLayer: LayerIndex;
  viewport: ViewportState;

  // Layer stack & visual guides
  layers: PhotoshopLayersMap;
  gridVisible: boolean;
  rulersVisible: boolean;
  onionSkin: boolean;
  showNodeGraph: boolean;

  // Selection & clipboard
  marquee: MarqueeRect | null;
  clipboard: PasteCellEntry[] | null;
  selectedPropIndex: number | null;
  selectedCameraIndex: number | null;
  selectedArenaObjectIndex: number | null;
  selectedPinId: string | null;

  // Panels, modals & live cursor
  rightTab: RightPanelTab;
  catalogTab: CatalogSubTab;
  newArenaModalOpen: boolean;
  resizeModalOpen: boolean;
  shortcutsModalOpen: boolean;
  cursorTile: { x: number; y: number } | null;

  // Preview LUT mode state
  preview: PreviewOptionsState;

  // Actions
  setMode: (mode: StudioViewMode) => void;
  setActiveTool: (tool: EditorToolId) => void;
  setActiveLayer: (layer: LayerIndex) => void;

  setZoom: (zoom: number) => void;
  setPan: (panX: number, panY: number) => void;
  requestFit: () => void;
  jumpToCell: (x: number, y: number) => void;

  setLayerVisible: (id: PhotoshopLayerId, visible: boolean) => void;
  toggleLayerVisible: (id: PhotoshopLayerId) => void;
  setLayerOpacity: (id: PhotoshopLayerId, opacity: number) => void;
  toggleLayerLocked: (id: PhotoshopLayerId) => void;
  soloLayer: (id: PhotoshopLayerId) => void;
  resetLayers: () => void;

  setGridVisible: (visible: boolean) => void;
  toggleGrid: () => void;
  toggleRulers: () => void;
  toggleOnionSkin: () => void;
  toggleNodeGraph: () => void;

  setToolOptions: (patch: Partial<ToolOptionsState>) => void;
  setPreviewOptions: (patch: Partial<PreviewOptionsState>) => void;

  setMarquee: (rect: MarqueeRect | null) => void;
  setClipboard: (cells: PasteCellEntry[] | null) => void;
  setSelectedPropIndex: (index: number | null) => void;
  setSelectedCameraIndex: (index: number | null) => void;
  setSelectedArenaObjectIndex: (index: number | null) => void;
  setSelectedPinId: (id: string | null) => void;
  clearSelection: () => void;

  setRightTab: (tab: RightPanelTab) => void;
  setCatalogTab: (tab: CatalogSubTab) => void;
  setNewArenaModalOpen: (open: boolean) => void;
  setResizeModalOpen: (open: boolean) => void;
  setShortcutsModalOpen: (open: boolean) => void;
  setCursorTile: (tile: { x: number; y: number } | null) => void;
}

let jumpNonce = 1;

export const useUIStore = create<UIStoreState>((set) => ({
  mode: 'editor',
  activeTool: 'geo_brush',
  activeLayer: 1,
  viewport: {
    zoom: 16,
    panX: 40,
    panY: 40,
    fitRequestId: 1,
    jumpTarget: null,
  },

  layers: structuredClone(DEFAULT_PHOTOSHOP_LAYERS),
  gridVisible: true,
  rulersVisible: true,
  onionSkin: true,
  showNodeGraph: true,

  // Tool options defaults
  brushSize: 1,
  brushShape: 'circle',
  brushHardness: 0.75,
  symmetryX: false,
  activeGeo: GEO_TYPE.SOLID,
  activeObject: OBJECT_TYPE.CRACK,
  entranceSubTool: 'room_entrance',
  entranceFacing: 'right',
  activeStampId: 'framed_room_entrance',
  stampFlipX: false,
  stampFlipY: false,
  stampPipeLength: 4,
  activeShape: 'rect',
  poleMode: 'v',
  tileOrMaterialMode: 'material',
  materialPaintMode: 'brush',
  materialSolidOnly: true,
  activeMaterial: 'Concrete',
  activeTile: null,
  tilePlaceMode: 'normal',
  propSubTool: 'prop',
  activeProp: 'Wire',
  propDepth: 5,
  propScale: 1,
  propRotation: 0,
  ropeSag: 4,
  ropeRelease: 'none',
  activeEffectIndex: 0,
  effectIntensity: 75,
  effectMode: 'paint',
  lightmapMode: 'light',
  lightmapFeather: 1.2,
  lightmapOpacity: 0.85,
  arenaObjectKind: 'MultiplayerItem',
  arenaItemName: 'Spear',
  arenaFoodType: 'DangleFruit',
  arenaInsectSpecies: 'ButterflyA',
  arenaSoundSample: 'AM_ENV-NatWind.ogg',
  arenaSoundKind: 'OMNI',
  lightBeamWidth: 260,
  lightBeamLength: 860,
  lightBeamAngle: 68,

  // Selection & clipboard
  marquee: null,
  clipboard: null,
  selectedPropIndex: null,
  selectedCameraIndex: null,
  selectedArenaObjectIndex: null,
  selectedPinId: null,

  // Panels, modals & cursor
  rightTab: 'layers',
  catalogTab: 'materials',
  newArenaModalOpen: false,
  resizeModalOpen: false,
  shortcutsModalOpen: false,
  cursorTile: null,

  preview: {
    palette: 0,
    fadePalette: null,
    fadeStrength: 0,
    effectColorA: 1,
    effectColorB: 4,
    darkness: 0,
    screenFile: null,
    splitCompare: false,
    splitRatio: 0.5,
    viewMode: 'screen',
  },

  setMode: (mode) => set({ mode }),
  setActiveTool: (activeTool) => set({ activeTool }),
  setActiveLayer: (activeLayer) => set({ activeLayer }),

  setZoom: (zoom) =>
    set((s) => ({
      viewport: {
        ...s.viewport,
        zoom: Math.max(3, Math.min(64, Number.isFinite(zoom) ? zoom : s.viewport.zoom)),
      },
    })),

  setPan: (panX, panY) =>
    set((s) => ({
      viewport: { ...s.viewport, panX, panY },
    })),

  requestFit: () =>
    set((s) => ({
      viewport: { ...s.viewport, fitRequestId: s.viewport.fitRequestId + 1 },
    })),

  jumpToCell: (x, y) =>
    set((s) => ({
      viewport: {
        ...s.viewport,
        jumpTarget: { x, y, nonce: jumpNonce++ },
      },
    })),

  setLayerVisible: (id, visible) =>
    set((s) => ({
      layers: {
        ...s.layers,
        [id]: { ...s.layers[id], visible },
      },
    })),

  toggleLayerVisible: (id) =>
    set((s) => ({
      layers: {
        ...s.layers,
        [id]: { ...s.layers[id], visible: !s.layers[id].visible },
      },
    })),

  setLayerOpacity: (id, opacity) =>
    set((s) => ({
      layers: {
        ...s.layers,
        [id]: {
          ...s.layers[id],
          opacity: Math.max(0, Math.min(1, opacity)),
        },
      },
    })),

  toggleLayerLocked: (id) =>
    set((s) => ({
      layers: {
        ...s.layers,
        [id]: { ...s.layers[id], locked: !s.layers[id].locked },
      },
    })),

  soloLayer: (id) =>
    set((s) => {
      const next = { ...s.layers };
      for (const key of Object.keys(next) as PhotoshopLayerId[]) {
        next[key] = { ...next[key], visible: key === id };
      }
      return { layers: next };
    }),

  resetLayers: () => set({ layers: structuredClone(DEFAULT_PHOTOSHOP_LAYERS) }),

  setGridVisible: (gridVisible) => set({ gridVisible }),
  toggleGrid: () => set((s) => ({ gridVisible: !s.gridVisible })),
  toggleRulers: () => set((s) => ({ rulersVisible: !s.rulersVisible })),
  toggleOnionSkin: () => set((s) => ({ onionSkin: !s.onionSkin })),
  toggleNodeGraph: () => set((s) => ({ showNodeGraph: !s.showNodeGraph })),

  setToolOptions: (patch) => set((s) => ({ ...s, ...patch })),

  setPreviewOptions: (patch) =>
    set((s) => ({
      preview: { ...s.preview, ...patch },
    })),

  setMarquee: (marquee) => set({ marquee }),
  setClipboard: (clipboard) => set({ clipboard }),
  setSelectedPropIndex: (selectedPropIndex) =>
    set({
      selectedPropIndex,
      ...(selectedPropIndex !== null
        ? { selectedCameraIndex: null, selectedArenaObjectIndex: null, selectedPinId: null }
        : {}),
    }),
  setSelectedCameraIndex: (selectedCameraIndex) =>
    set({
      selectedCameraIndex,
      ...(selectedCameraIndex !== null
        ? { selectedPropIndex: null, selectedArenaObjectIndex: null, selectedPinId: null }
        : {}),
    }),
  setSelectedArenaObjectIndex: (selectedArenaObjectIndex) =>
    set({
      selectedArenaObjectIndex,
      ...(selectedArenaObjectIndex !== null
        ? { selectedPropIndex: null, selectedCameraIndex: null, selectedPinId: null }
        : {}),
    }),
  setSelectedPinId: (selectedPinId) =>
    set({
      selectedPinId,
      ...(selectedPinId !== null
        ? { selectedPropIndex: null, selectedCameraIndex: null, selectedArenaObjectIndex: null }
        : {}),
    }),
  clearSelection: () =>
    set({
      marquee: null,
      selectedPropIndex: null,
      selectedCameraIndex: null,
      selectedArenaObjectIndex: null,
      selectedPinId: null,
    }),

  setRightTab: (rightTab) => set({ rightTab }),
  setCatalogTab: (catalogTab) => set({ catalogTab }),
  setNewArenaModalOpen: (newArenaModalOpen) => set({ newArenaModalOpen }),
  setResizeModalOpen: (resizeModalOpen) => set({ resizeModalOpen }),
  setShortcutsModalOpen: (shortcutsModalOpen) => set({ shortcutsModalOpen }),
  setCursorTile: (cursorTile) => set({ cursorTile }),
}));
