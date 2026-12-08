/**
 * Rained Workbench — Client SPA (100% offline, zero external dependencies).
 * Implements:
 *   Tab 1: Interactive Blueprint & Co-Edit Canvas (L1/L2/L3, slopes, beams, lightmap, playtest, pins)
 *   Tab 2: Live 60 FPS Rain World LevelColor Palette LUT Compositor & Before/After Studio
 *   Tab 3: Arena Lint/Playtest Diagnostics, Review Pins Manager & UAT Checklist
 */

const GEO = {
  AIR: 0,
  SOLID: 1,
  SLOPE_RIGHT_UP: 2,   // BL ◣
  SLOPE_LEFT_UP: 3,    // BR ◢
  SLOPE_RIGHT_DOWN: 4, // TL ◤
  SLOPE_LEFT_DOWN: 5,  // TR ◥
  PLATFORM: 6,
  SHORTCUT_ENTRANCE: 7,
  GLASS: 9,
};

const GEO_LABELS = {
  0: 'Air',
  1: 'Solid',
  2: 'Slope BL ◣',
  3: 'Slope BR ◢',
  4: 'Slope TL ◤',
  5: 'Slope TR ◥',
  6: 'Platform',
  7: 'Shortcut Entrance',
  9: 'Glass',
};

const OBJ = {
  H_BEAM: 1,
  V_BEAM: 2,
  HIVE: 3,
  SHORTCUT: 5,
  ENTRANCE: 6,
  DEN: 7,
  ROCK: 9,
  SPEAR: 10,
  CRACK: 11,
  NO_BATFLY: 12,
  GARBAGE: 13,
  WATERFALL: 18,
  MOLE: 19,
  WORM_GRASS: 20,
  SCAV_HOLE: 21,
};

const OBJ_LABELS = {
  1: 'H-Beam',
  2: 'V-Beam',
  3: 'BatHive',
  5: 'Shortcut',
  6: 'Entrance',
  7: 'CreatureDen',
  9: 'Rock',
  10: 'Spear',
  11: 'Crack',
  12: 'NoBatfly',
  13: 'GarbageWorm',
  18: 'Waterfall',
  19: 'MoleHole',
  20: 'WormGrass',
  21: 'ScavHole',
};

const PLAYTEST_LABELS = {
  0: 'Solid / Unwalkable',
  1: 'Reachable',
  2: 'Unreachable Standable',
  3: 'SOFTLOCK PIT',
};

// ============================================================================
// Global Studio State
// ============================================================================

const state = {
  data: null, // full /api/state payload
  activeTab: 'blueprint',
  // Blueprint view transform (canvas px = worldTile * zoom + panX)
  view: { panX: 40, panY: 30, zoom: 14 },
  tool: 'inspect',
  slopeGeo: 4, // TL
  beamMode: 'v',
  lightRadius: 2.5,
  activeLayer: 1,
  visLayers: { 1: true, 2: true, 3: true },
  overlays: {
    cameras: true,
    lightmap: true,
    playtest: false,
    nodes: true,
    pins: true,
    grid: true,
  },
  // Co-edit buffers
  pendingOps: [],
  undoStack: [], // { opsStart, cellBackups: [{layer,x,y,geo,objects}], lightmapBackup?: ImageData, envBackup?: {...} }
  hoverTile: null,
  selectedTile: null,
  beacon: null, // { x, y, until }
  // Lightmap client preview canvas (roomWidth*4 x roomHeight*4 grayscale/alpha preview)
  lmCanvas: null,
  lmCtx: null,
  lmLoaded: false,
  // Pin popover
  pinDraft: null,
  pinFilter: 'all',
  // Tab 2 Palette Studio
  paletteCache: new Map(),
  effectColors: null,
  screenRaw: null, // { file, width, height, data: Uint8ClampedArray, metrics }
  palSettings: {
    screenFile: null,
    primary: 0,
    fade: null,
    fadeStrength: 0,
    ecA: 1,
    ecB: 4,
    darkness: 0,
    fogBoost: 0.08,
    compareMode: 'split',
    leftSrc: 'blueprint',
    splitPct: 50,
  },
  lutRaf: 0,
};

// DOM shortcut
const $ = (id) => document.getElementById(id);

// ============================================================================
// Utility & API Helpers
// ============================================================================

function toast(msg, kind = 'info', durationMs = 3400) {
  const stack = $('toast-stack');
  const el = document.createElement('div');
  el.className = `toast ${kind}`;
  el.textContent = msg;
  stack.appendChild(el);
  setTimeout(() => {
    el.style.opacity = '0';
    el.style.transition = 'opacity 0.25s';
    setTimeout(() => el.remove(), 260);
  }, durationMs);
}

async function apiGet(url) {
  const res = await fetch(url, { cache: 'no-store' });
  const json = await res.json();
  if (!res.ok || json.ok === false) {
    throw new Error(json.error || `HTTP ${res.status}`);
  }
  return json;
}

async function apiPost(url, body) {
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const json = await res.json();
  if (!res.ok) {
    throw new Error(json.error || `HTTP ${res.status}`);
  }
  return json;
}

function escapeHtml(s) {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

// Build fast per-layer object lookup Map for the loaded room
function indexRoomLookups(room) {
  if (!room) return;
  for (const layerObj of room.layers) {
    const objMap = new Map();
    for (const [x, y, objs] of layerObj.objects) {
      objMap.set(y * room.width + x, new Set(objs));
    }
    const matMap = new Map();
    for (const [x, y, mat] of layerObj.materials) {
      matMap.set(y * room.width + x, mat);
    }
    layerObj._objMap = objMap;
    layerObj._matMap = matMap;
  }
}

function getRoomLayer(layer1Based) {
  return state.data?.room?.layers?.[layer1Based - 1] ?? null;
}

function getCellGeo(layer1Based, x, y) {
  const room = state.data?.room;
  if (!room || x < 0 || y < 0 || x >= room.width || y >= room.height) return 0;
  return room.layers[layer1Based - 1].geo[y * room.width + x];
}

function setCellGeoLocal(layer1Based, x, y, geo) {
  const room = state.data?.room;
  if (!room || x < 0 || y < 0 || x >= room.width || y >= room.height) return;
  room.layers[layer1Based - 1].geo[y * room.width + x] = geo;
}

function getCellObjects(layer1Based, x, y) {
  const room = state.data?.room;
  if (!room || x < 0 || y < 0 || x >= room.width || y >= room.height) return null;
  return room.layers[layer1Based - 1]._objMap.get(y * room.width + x) || null;
}

function getOrCreateCellObjects(layer1Based, x, y) {
  const room = state.data?.room;
  const idx = y * room.width + x;
  const map = room.layers[layer1Based - 1]._objMap;
  let set = map.get(idx);
  if (!set) {
    set = new Set();
    map.set(idx, set);
  }
  return set;
}

// ============================================================================
// State Loading & Header Sync
// ============================================================================

async function loadInitialState({ preserveView = false } = {}) {
  try {
    const data = await apiGet('/api/state');
    state.data = data;
    if (data.room) indexRoomLookups(data.room);
    state.pendingOps = [];
    state.undoStack = [];

    updateHeaderAndBadges();
    updateEnvInputs();
    updateRoomSummary();
    renderSidePins();
    renderTab3Diagnostics();
    renderTab3Pins();
    renderTab3Uat();
    populatePaletteControls();

    if (data.room) {
      await loadLightmapImage();
      if (!preserveView) fitBlueprintView();
      renderBlueprint();
    } else {
      renderBlueprint();
    }

    // Load default screen in Tab 2 if available
    if (data.screens?.length > 0) {
      const preferred = data.screens.find((s) => s.isDrizzleScreen) || data.screens[0];
      if (!state.palSettings.screenFile || !data.screens.some((s) => s.file === state.palSettings.screenFile)) {
        state.palSettings.screenFile = preferred.file;
      }
      $('pal-screen-select').value = state.palSettings.screenFile;
    }

    if (state.activeTab === 'palette') {
      await ensurePaletteStudioLoaded();
    }
  } catch (err) {
    toast(`Failed to load workbench state: ${err.message}`, 'err', 6000);
  }
}

function updateHeaderAndBadges() {
  const d = state.data;
  if (!d) return;

  const pill = $('hdr-room-pill');
  if (d.room) {
    pill.textContent = `${d.room.name} (${d.room.width}×${d.room.height})`;
    pill.title = d.room.filePath || '';
  } else {
    pill.textContent = 'No target arena';
  }

  $('footer-path').textContent = `Target: ${d.server.roomPath || d.server.projectDir}`;

  // Screens badge
  const drizzleScreens = (d.screens || []).filter((s) => s.isDrizzleScreen);
  $('badge-screens').textContent = String(drizzleScreens.length || d.screens?.length || 0);

  // Open pins badge
  const openPins = (d.pins || []).filter((p) => p.status !== 'resolved').length;
  $('badge-open-pins').textContent = String(openPins);
  $('side-pin-count').textContent = String(openPins);

  // Playtest badge
  const ptBadge = $('badge-playtest');
  if (d.playtest?.available && d.playtest.score !== null) {
    ptBadge.textContent = `PT ${d.playtest.score}`;
    ptBadge.className = `badge ${d.playtest.score >= 80 ? 'ok' : d.playtest.score >= 50 ? 'open' : 'err'}`;
  } else {
    ptBadge.textContent = 'PT --';
    ptBadge.className = 'badge';
  }

  // Dirty status
  updateDirtyIndicator();

  // Bridge status
  const bridgeChip = $('status-bridge');
  const connected = Boolean(d.bridge?.connected);
  bridgeChip.className = `status-chip ${connected ? 'ok' : ''}`;
  bridgeChip.innerHTML = `<span class="dot ${connected ? 'online' : ''}"></span>Bridge: ${connected ? 'Online' : 'Offline'}`;
  bridgeChip.title = connected
    ? `Connected to Rained GUI (${d.bridge.bridgeDir})`
    : (d.bridge?.reason || 'Rained Live Bridge not running');

  // Lint status
  const lintChip = $('status-lint');
  if (!d.lint) {
    lintChip.textContent = 'Lint: --';
    lintChip.className = 'status-chip';
  } else if (d.lint.errorCount > 0) {
    lintChip.textContent = `Lint: ${d.lint.errorCount}E / ${d.lint.warningCount}W`;
    lintChip.className = 'status-chip err';
  } else if (d.lint.warningCount > 0) {
    lintChip.textContent = `Lint: 0E / ${d.lint.warningCount}W`;
    lintChip.className = 'status-chip warn';
  } else {
    lintChip.textContent = 'Lint: Clean';
    lintChip.className = 'status-chip ok';
  }
}

function updateDirtyIndicator() {
  const n = state.pendingOps.length;
  const el = $('status-dirty');
  if (n > 0) {
    el.className = 'status-chip warn';
    el.innerHTML = `<span class="dot dirty"></span>Unsaved (${n})`;
  } else {
    el.className = 'status-chip ok';
    el.innerHTML = `<span class="dot online"></span>Clean`;
  }
  $('btn-save').disabled = n === 0;
  $('btn-undo').disabled = state.undoStack.length === 0;
}

function updateEnvInputs() {
  const r = state.data?.room;
  if (!r) return;
  $('env-has-water').checked = Boolean(r.water?.hasWater);
  $('env-water-level').value = r.water?.hasWater ? r.water.waterLevel : 6;
  $('env-sunlight').checked = Boolean(r.light?.hasSunlight);
}

function updateRoomSummary() {
  const r = state.data?.room;
  if (!r) return;
  $('sum-size').textContent = `${r.width}×${r.height} (buf ${r.bufferTiles.left}/${r.bufferTiles.top}/${r.bufferTiles.right}/${r.bufferTiles.bot})`;
  $('sum-cams').textContent = String(r.cameras?.length || 0);
  $('sum-nodes').textContent = `${r.nodes?.exits?.length || 0} exits / ${r.nodes?.dens?.length || 0} dens`;
  $('sum-art').textContent = `${r.tilesSummary?.totalTileHeads || 0} tiles / ${r.props?.length || 0} props`;
  $('sum-fx').textContent = (r.effects || []).map((e) => e.name).slice(0, 3).join(', ') || 'None';
  $('sum-light').textContent = r.light?.stats ? `${r.light.stats.sunlitPercent}% sunlit` : (r.light?.hasSunlight ? 'On' : 'Off');
  $('insp-snap-count').textContent = `${state.data?.snapshots?.length || 0} snaps`;
}

// ============================================================================
// Lightmap Preview Offscreen Canvas (for Tab 1 live brush + overlay)
// ============================================================================

async function loadLightmapImage() {
  const room = state.data?.room;
  if (!room) return;
  const ver = state.data?.server?.lightmapVersion || Date.now();
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      // Scale to 4px per tile for instant client-side preview & brush painting
      const scale = 4;
      const c = document.createElement('canvas');
      c.width = room.width * scale;
      c.height = room.height * scale;
      const ctx = c.getContext('2d', { willReadFrequently: true });
      // Lightmap margin is 150px; room tiles map to [150, 150, w*20, h*20]
      ctx.drawImage(img, 150, 150, room.width * 20, room.height * 20, 0, 0, c.width, c.height);
      state.lmCanvas = c;
      state.lmCtx = ctx;
      state.lmLoaded = true;
      resolve();
    };
    img.onerror = () => {
      state.lmLoaded = false;
      resolve();
    };
    img.src = `/api/lightmap?v=${ver}&t=${Date.now()}`;
  });
}

function paintLightmapPreviewCircle(tx, ty, radius, isSun) {
  if (!state.lmCtx || !state.lmCanvas) return;
  const scale = 4;
  const cx = (tx + 0.5) * scale;
  const cy = (ty + 0.5) * scale;
  const r = Math.max(1, radius * scale);
  const ctx = state.lmCtx;
  const grad = ctx.createRadialGradient(cx, cy, r * 0.55, cx, cy, r);
  const col = isSun ? '255,255,255' : '0,0,0';
  grad.addColorStop(0, `rgba(${col}, 1)`);
  grad.addColorStop(1, `rgba(${col}, 0)`);
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fill();
}

// ============================================================================
// TAB 1: Blueprint Canvas Renderer
// ============================================================================

function drawSlopeOrGeo(ctx, geo, px, py, sz) {
  if (geo === GEO.AIR) return;
  if (geo === GEO.SOLID) {
    ctx.fillRect(px, py, sz, sz);
    return;
  }
  if (geo === GEO.PLATFORM) {
    ctx.fillRect(px, py, sz, Math.max(2, sz * 0.36));
    return;
  }
  if (geo === GEO.GLASS) {
    ctx.fillRect(px, py, sz, sz);
    return;
  }
  if (geo === GEO.SHORTCUT_ENTRANCE) {
    ctx.fillRect(px, py, sz, sz);
    return;
  }
  ctx.beginPath();
  if (geo === GEO.SLOPE_RIGHT_UP) {
    // BL ◣
    ctx.moveTo(px, py);
    ctx.lineTo(px, py + sz);
    ctx.lineTo(px + sz, py + sz);
  } else if (geo === GEO.SLOPE_LEFT_UP) {
    // BR ◢
    ctx.moveTo(px + sz, py);
    ctx.lineTo(px + sz, py + sz);
    ctx.lineTo(px, py + sz);
  } else if (geo === GEO.SLOPE_RIGHT_DOWN) {
    // TL ◤
    ctx.moveTo(px, py);
    ctx.lineTo(px + sz, py);
    ctx.lineTo(px, py + sz);
  } else if (geo === GEO.SLOPE_LEFT_DOWN) {
    // TR ◥
    ctx.moveTo(px, py);
    ctx.lineTo(px + sz, py);
    ctx.lineTo(px + sz, py + sz);
  }
  ctx.closePath();
  ctx.fill();
}

function renderBlueprintToContext(ctx, room, {
  ox = 0,
  oy = 0,
  tilePx = 14,
  visLayers = state.visLayers,
  activeLayer = state.activeLayer,
  overlays = state.overlays,
  showCursor = true,
  clipTiles = null,
} = {}) {
  const w = room.width;
  const h = room.height;
  const minX = clipTiles ? Math.max(0, Math.floor(clipTiles.x0)) : 0;
  const minY = clipTiles ? Math.max(0, Math.floor(clipTiles.y0)) : 0;
  const maxX = clipTiles ? Math.min(w - 1, Math.ceil(clipTiles.x1)) : w - 1;
  const maxY = clipTiles ? Math.min(h - 1, Math.ceil(clipTiles.y1)) : h - 1;

  // Room sky backdrop
  ctx.fillStyle = '#121923';
  ctx.fillRect(ox, oy, w * tilePx, h * tilePx);

  // Layer style config (back-to-front: L3 -> L2 -> L1)
  const layerStyles = {
    3: { solid: '#223146', platform: '#36506e', glass: 'rgba(100,190,220,0.22)', alpha: activeLayer === 3 ? 0.95 : 0.62 },
    2: { solid: '#394b61', platform: '#567290', glass: 'rgba(120,210,235,0.28)', alpha: activeLayer === 2 ? 0.95 : 0.78 },
    1: { solid: '#7d92a8', platform: '#d6a456', glass: 'rgba(110,225,245,0.42)', alpha: activeLayer === 1 ? 1.0 : 0.42 },
  };

  for (const lNum of [3, 2, 1]) {
    if (!visLayers[lNum]) continue;
    const layer = room.layers[lNum - 1];
    const st = layerStyles[lNum];
    ctx.save();
    ctx.globalAlpha = st.alpha;
    for (let y = minY; y <= maxY; y++) {
      const rowOff = y * w;
      const py = oy + y * tilePx;
      for (let x = minX; x <= maxX; x++) {
        const g = layer.geo[rowOff + x];
        if (g === GEO.AIR) continue;
        const px = ox + x * tilePx;
        if (g === GEO.PLATFORM) {
          ctx.fillStyle = st.platform;
        } else if (g === GEO.GLASS) {
          ctx.fillStyle = st.glass;
        } else if (g === GEO.SHORTCUT_ENTRANCE) {
          ctx.fillStyle = '#243c47';
        } else {
          ctx.fillStyle = st.solid;
        }
        drawSlopeOrGeo(ctx, g, px, py, tilePx);
        if (g === GEO.SHORTCUT_ENTRANCE && lNum === 1) {
          ctx.strokeStyle = '#4ec9d4';
          ctx.lineWidth = Math.max(1, tilePx * 0.14);
          ctx.strokeRect(px + tilePx * 0.15, py + tilePx * 0.15, tilePx * 0.7, tilePx * 0.7);
        }
      }
    }
    ctx.restore();
  }

  // Water fill & surface line (waterRowY = height - bufferTiles.bot - waterLevel)
  if (room.water?.hasWater && room.water.waterLevel >= 0) {
    const waterRowY = room.height - (room.bufferTiles?.bot ?? 0) - room.water.waterLevel;
    const wy = oy + waterRowY * tilePx;
    const wh = Math.max(0, (room.height - waterRowY) * tilePx);
    if (wh > 0) {
      ctx.fillStyle = 'rgba(38, 138, 186, 0.32)';
      ctx.fillRect(ox, wy, w * tilePx, wh);
      ctx.strokeStyle = '#5ad7f0';
      ctx.lineWidth = Math.max(1.5, tilePx * 0.12);
      ctx.beginPath();
      ctx.moveTo(ox, wy);
      ctx.lineTo(ox + w * tilePx, wy);
      ctx.stroke();
    }
  }

  // Beams / poles & special objects on visible layers
  for (const lNum of [2, 1]) {
    if (!visLayers[lNum]) continue;
    const map = room.layers[lNum - 1]._objMap;
    const isL1 = lNum === 1;
    ctx.save();
    ctx.globalAlpha = isL1 ? 0.96 : 0.45;
    for (const [idx, objSet] of map.entries()) {
      const y = Math.floor(idx / w);
      const x = idx % w;
      if (x < minX || x > maxX || y < minY || y > maxY) continue;
      const px = ox + x * tilePx;
      const py = oy + y * tilePx;

      if (objSet.has(OBJ.V_BEAM)) {
        ctx.fillStyle = isL1 ? '#f2cf7e' : '#9bb0c7';
        const bw = Math.max(2, tilePx * 0.22);
        ctx.fillRect(px + (tilePx - bw) / 2, py, bw, tilePx);
      }
      if (objSet.has(OBJ.H_BEAM)) {
        ctx.fillStyle = isL1 ? '#f2cf7e' : '#9bb0c7';
        const bh = Math.max(2, tilePx * 0.22);
        ctx.fillRect(px, py + (tilePx - bh) / 2, tilePx, bh);
      }
      if (isL1 && overlays.nodes) {
        if (objSet.has(OBJ.SHORTCUT)) {
          ctx.fillStyle = 'rgba(78, 201, 212, 0.85)';
          const r = Math.max(1.5, tilePx * 0.18);
          ctx.beginPath();
          ctx.arc(px + tilePx / 2, py + tilePx / 2, r, 0, Math.PI * 2);
          ctx.fill();
        }
        if (objSet.has(OBJ.ENTRANCE)) {
          ctx.fillStyle = '#f5c451';
          ctx.fillRect(px + tilePx * 0.15, py + tilePx * 0.15, tilePx * 0.7, tilePx * 0.7);
        }
        if (objSet.has(OBJ.DEN)) {
          ctx.fillStyle = '#e278b4';
          ctx.beginPath();
          ctx.arc(px + tilePx / 2, py + tilePx / 2, tilePx * 0.34, 0, Math.PI * 2);
          ctx.fill();
        }
        if (objSet.has(OBJ.WATERFALL)) {
          ctx.fillStyle = 'rgba(130, 232, 255, 0.55)';
          ctx.fillRect(px + tilePx * 0.2, py, tilePx * 0.6, tilePx);
        }
        if (objSet.has(OBJ.HIVE)) {
          ctx.fillStyle = '#a8e06c';
          ctx.fillRect(px + tilePx * 0.2, py + tilePx * 0.5, tilePx * 0.6, tilePx * 0.4);
        }
        if (objSet.has(OBJ.SPEAR) || objSet.has(OBJ.ROCK)) {
          ctx.fillStyle = '#e8ecf2';
          ctx.beginPath();
          ctx.arc(px + tilePx / 2, py + tilePx * 0.72, Math.max(1.8, tilePx * 0.18), 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }
    ctx.restore();
  }

  // Lightmap shadow overlay
  if (overlays.lightmap && state.lmLoaded && state.lmCanvas) {
    ctx.save();
    ctx.globalCompositeOperation = 'multiply';
    ctx.globalAlpha = 0.62;
    ctx.drawImage(state.lmCanvas, ox, oy, w * tilePx, h * tilePx);
    ctx.restore();
  }

  // Playtest reachability / softlock overlay
  const pt = state.data?.playtest;
  if (overlays.playtest && pt?.available && Array.isArray(pt.grid)) {
    const grid = pt.grid;
    for (let y = minY; y <= maxY; y++) {
      const rowOff = y * w;
      const py = oy + y * tilePx;
      for (let x = minX; x <= maxX; x++) {
        const v = grid[rowOff + x];
        if (!v) continue;
        const px = ox + x * tilePx;
        if (v === 1) ctx.fillStyle = 'rgba(76, 195, 138, 0.22)';
        else if (v === 2) ctx.fillStyle = 'rgba(226, 168, 76, 0.42)';
        else if (v === 3) ctx.fillStyle = 'rgba(232, 93, 108, 0.65)';
        else continue;
        ctx.fillRect(px, py, tilePx, tilePx);
      }
    }
    // Issue markers
    for (const iss of pt.issues || []) {
      if (iss.x === undefined || iss.y === undefined) continue;
      const px = ox + (iss.x + 0.5) * tilePx;
      const py = oy + (iss.y + 0.5) * tilePx;
      ctx.strokeStyle = iss.severity === 'error' ? '#ff5468' : '#f2b84b';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(px, py, Math.max(4, tilePx * 0.48), 0, Math.PI * 2);
      ctx.stroke();
    }
  }

  // Grid & Playable Border
  if (overlays.grid) {
    if (tilePx >= 8) {
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.05)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      for (let x = minX; x <= maxX + 1; x++) {
        const px = Math.round(ox + x * tilePx) + 0.5;
        ctx.moveTo(px, oy + minY * tilePx);
        ctx.lineTo(px, oy + (maxY + 1) * tilePx);
      }
      for (let y = minY; y <= maxY + 1; y++) {
        const py = Math.round(oy + y * tilePx) + 0.5;
        ctx.moveTo(ox + minX * tilePx, py);
        ctx.lineTo(ox + (maxX + 1) * tilePx, py);
      }
      ctx.stroke();
    }
    // Major 10-tile lines
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.13)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let x = 0; x <= w; x += 10) {
      const px = Math.round(ox + x * tilePx) + 0.5;
      ctx.moveTo(px, oy);
      ctx.lineTo(px, oy + h * tilePx);
    }
    for (let y = 0; y <= h; y += 10) {
      const py = Math.round(oy + y * tilePx) + 0.5;
      ctx.moveTo(ox, py);
      ctx.lineTo(ox + w * tilePx, py);
    }
    ctx.stroke();

    // Playable border frame
    const bt = room.bufferTiles;
    const bx = ox + bt.left * tilePx;
    const by = oy + bt.top * tilePx;
    const bw = (w - bt.left - bt.right) * tilePx;
    const bh = (h - bt.top - bt.bot) * tilePx;
    ctx.save();
    ctx.strokeStyle = 'rgba(78, 201, 212, 0.45)';
    ctx.setLineDash([5, 4]);
    ctx.lineWidth = 1.5;
    ctx.strokeRect(bx, by, bw, bh);
    ctx.restore();
  }

  // Shortcut trace lines & numbered exit labels
  if (overlays.nodes && room.nodes) {
    ctx.save();
    for (const tr of room.nodes.traces || []) {
      if (!tr.path || tr.path.length < 2) continue;
      ctx.strokeStyle = tr.valid ? 'rgba(78, 201, 212, 0.7)' : 'rgba(232, 93, 108, 0.85)';
      ctx.lineWidth = Math.max(1.5, tilePx * 0.14);
      ctx.beginPath();
      tr.path.forEach(([tx, ty], i) => {
        const px = ox + (tx + 0.5) * tilePx;
        const py = oy + (ty + 0.5) * tilePx;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      });
      ctx.stroke();
    }
    if (tilePx >= 9) {
      ctx.font = `700 ${Math.max(9, Math.min(13, Math.floor(tilePx * 0.65)))}px Consolas, monospace`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      for (const node of room.nodes.nodes || []) {
        if (node.type !== 'Exit' && node.type !== 'Den') continue;
        const [nx, ny] = node.entrancePos || node.pos;
        const px = ox + (nx + 0.5) * tilePx;
        const py = oy + (ny + 0.5) * tilePx;
        ctx.fillStyle = '#0a0d12';
        ctx.fillText(String(node.id), px, py);
      }
    }
    ctx.restore();
  }

  // Cameras (70x40)
  if (overlays.cameras && room.cameras) {
    ctx.save();
    room.cameras.forEach((cam, i) => {
      const cx = ox + cam.x * tilePx;
      const cy = oy + cam.y * tilePx;
      const cw = (cam.width || 70) * tilePx;
      const ch = (cam.height || 40) * tilePx;
      ctx.strokeStyle = 'rgba(226, 168, 76, 0.82)';
      ctx.lineWidth = 1.5;
      ctx.setLineDash([7, 4]);
      ctx.strokeRect(cx, cy, cw, ch);
      ctx.setLineDash([]);
      ctx.fillStyle = 'rgba(226, 168, 76, 0.9)';
      ctx.fillRect(cx, cy, 48, 16);
      ctx.fillStyle = '#0a0d12';
      ctx.font = '700 10px Consolas, monospace';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText(`CAM #${i + 1}`, cx + 4, cy + 8);
    });
    ctx.restore();
  }

  // Feedback Pins
  if (overlays.pins && state.data?.pins) {
    ctx.save();
    state.data.pins.forEach((pin, idx) => {
      const px = ox + (pin.x + 0.5) * tilePx;
      const py = oy + (pin.y + 0.5) * tilePx;
      const isResolved = pin.status === 'resolved';
      const r = Math.max(8, Math.min(13, tilePx * 0.55));
      ctx.beginPath();
      ctx.arc(px, py, r, 0, Math.PI * 2);
      ctx.fillStyle = isResolved ? 'rgba(76, 195, 138, 0.88)' : '#e2a84c';
      ctx.fill();
      ctx.strokeStyle = '#0a0d12';
      ctx.lineWidth = 2;
      ctx.stroke();

      ctx.fillStyle = '#0a0d12';
      ctx.font = '700 10px Consolas, monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(String(idx + 1), px, py + 0.5);
    });
    ctx.restore();
  }

  // Beacon highlight from Tab 3 Jump
  if (showCursor && state.beacon && Date.now() < state.beacon.until) {
    const progress = (state.beacon.until - Date.now()) / 2200;
    const px = ox + (state.beacon.x + 0.5) * tilePx;
    const py = oy + (state.beacon.y + 0.5) * tilePx;
    const rad = tilePx * (0.7 + (1 - progress) * 1.8);
    ctx.save();
    ctx.strokeStyle = `rgba(78, 201, 212, ${Math.min(1, progress * 1.4)})`;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(px, py, rad, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
    requestAnimationFrame(renderBlueprint);
  }

  // Hover cursor / brush ring
  if (showCursor && state.hoverTile) {
    const { x, y } = state.hoverTile;
    if (x >= 0 && y >= 0 && x < w && y < h) {
      const px = ox + x * tilePx;
      const py = oy + y * tilePx;
      if (state.tool === 'light_sun' || state.tool === 'light_shadow') {
        ctx.save();
        ctx.strokeStyle = state.tool === 'light_sun' ? '#ffe082' : '#9aa8ba';
        ctx.lineWidth = 1.5;
        ctx.setLineDash([4, 3]);
        ctx.beginPath();
        ctx.arc(px + tilePx / 2, py + tilePx / 2, state.lightRadius * tilePx, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      } else {
        ctx.strokeStyle = state.tool === 'pin' ? '#e2a84c' : '#4ec9d4';
        ctx.lineWidth = 1.8;
        ctx.strokeRect(px + 0.5, py + 0.5, tilePx - 1, tilePx - 1);
      }
    }
  }
}

function renderBlueprint() {
  const canvas = $('blueprint-canvas');
  const vp = $('blueprint-viewport');
  if (!canvas || !vp) return;
  const dpr = window.devicePixelRatio || 1;
  const rect = vp.getBoundingClientRect();
  const cw = Math.max(1, Math.floor(rect.width));
  const ch = Math.max(1, Math.floor(rect.height));
  if (canvas.width !== Math.floor(cw * dpr) || canvas.height !== Math.floor(ch * dpr)) {
    canvas.width = Math.floor(cw * dpr);
    canvas.height = Math.floor(ch * dpr);
  }
  const ctx = canvas.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, cw, ch);

  const room = state.data?.room;
  if (!room) {
    ctx.fillStyle = '#9fb0c4';
    ctx.font = '14px Segoe UI, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(
      state.data?.roomLoadError
        ? `Room load error: ${state.data.roomLoadError}`
        : 'No arena room loaded (launch workbench with an Arena .txt or .rwlz file).',
      cw / 2,
      ch / 2
    );
    return;
  }

  renderBlueprintToContext(ctx, room, {
    ox: state.view.panX,
    oy: state.view.panY,
    tilePx: state.view.zoom,
  });

  $('hud-zoom').textContent = `${Math.round((state.view.zoom / 14) * 100)}%`;
  $('hud-layer').textContent = `L${state.activeLayer}`;
}

function fitBlueprintView() {
  const room = state.data?.room;
  const vp = $('blueprint-viewport');
  if (!room || !vp) return;
  const rect = vp.getBoundingClientRect();
  if (rect.width < 20 || rect.height < 20) return;
  const pad = 28;
  const z = Math.max(4, Math.min(36, Math.min((rect.width - pad * 2) / room.width, (rect.height - pad * 2) / room.height)));
  state.view.zoom = z;
  state.view.panX = (rect.width - room.width * z) / 2;
  state.view.panY = (rect.height - room.height * z) / 2;
}

function jumpToTile(x, y, layer = null) {
  switchTab('blueprint');
  const room = state.data?.room;
  const vp = $('blueprint-viewport');
  if (!room || !vp) return;
  if (layer && [1, 2, 3].includes(Number(layer))) {
    setActiveLayer(Number(layer));
  }
  const rect = vp.getBoundingClientRect();
  state.view.zoom = Math.max(state.view.zoom, 18);
  state.view.panX = rect.width / 2 - (x + 0.5) * state.view.zoom;
  state.view.panY = rect.height / 2 - (y + 0.5) * state.view.zoom;
  state.beacon = { x, y, until: Date.now() + 2200 };
  updateCellInspector(x, y);
  renderBlueprint();
}

function canvasToTile(clientX, clientY) {
  const canvas = $('blueprint-canvas');
  const rect = canvas.getBoundingClientRect();
  const sx = clientX - rect.left;
  const sy = clientY - rect.top;
  const tx = Math.floor((sx - state.view.panX) / state.view.zoom);
  const ty = Math.floor((sy - state.view.panY) / state.view.zoom);
  return { x: tx, y: ty, sx, sy };
}

function updateCellInspector(x, y) {
  const room = state.data?.room;
  if (!room || x < 0 || y < 0 || x >= room.width || y >= room.height) {
    $('hud-xy').textContent = '--, --';
    return;
  }
  $('hud-xy').textContent = `${x}, ${y}`;
  $('insp-xy').textContent = `(${x}, ${y})`;
  $('insp-l1').textContent = GEO_LABELS[getCellGeo(1, x, y)] ?? String(getCellGeo(1, x, y));
  $('insp-l2').textContent = GEO_LABELS[getCellGeo(2, x, y)] ?? String(getCellGeo(2, x, y));
  $('insp-l3').textContent = GEO_LABELS[getCellGeo(3, x, y)] ?? String(getCellGeo(3, x, y));

  const objNames = [];
  for (const l of [1, 2, 3]) {
    const set = getCellObjects(l, x, y);
    if (set && set.size > 0) {
      for (const o of set) objNames.push(`L${l}:${OBJ_LABELS[o] || o}`);
    }
  }
  $('insp-obj').textContent = objNames.length ? objNames.join(', ') : 'None';

  const mats = [];
  for (const l of [1, 2, 3]) {
    const m = room.layers[l - 1]._matMap.get(y * room.width + x);
    if (m) mats.push(`L${l}:${m}`);
  }
  $('insp-mat').textContent = mats.length ? mats.join(', ') : `Default (${room.defaultMaterial})`;

  const pt = state.data?.playtest;
  if (pt?.available && Array.isArray(pt.grid)) {
    const v = pt.grid[y * room.width + x];
    $('insp-pt').textContent = PLAYTEST_LABELS[v] ?? String(v);
  } else {
    $('insp-pt').textContent = '--';
  }
}

// ============================================================================
// Co-Editing Brush Execution & Undo Stack
// ============================================================================

let activeStroke = null;
let panDrag = null;
let spaceHeld = false;

function beginStroke() {
  const isLight = state.tool === 'light_sun' || state.tool === 'light_shadow';
  activeStroke = {
    opsStart: state.pendingOps.length,
    touched: new Set(),
    cellBackups: [],
    lightmapBackup: isLight && state.lmCtx && state.lmCanvas
      ? state.lmCtx.getImageData(0, 0, state.lmCanvas.width, state.lmCanvas.height)
      : null,
  };
}

function endStroke() {
  if (!activeStroke) return;
  if (state.pendingOps.length > activeStroke.opsStart) {
    state.undoStack.push(activeStroke);
    if (state.undoStack.length > 60) state.undoStack.shift();
    updateDirtyIndicator();
  }
  activeStroke = null;
}

function backupCellOnce(layer, x, y) {
  if (!activeStroke) return;
  const key = `${layer}:${x}:${y}`;
  if (activeStroke.touched.has(key)) return;
  activeStroke.touched.add(key);
  const objs = getCellObjects(layer, x, y);
  activeStroke.cellBackups.push({
    layer,
    x,
    y,
    geo: getCellGeo(layer, x, y),
    objects: objs ? [...objs] : [],
  });
}

function applyToolAtTile(x, y) {
  const room = state.data?.room;
  if (!room || x < 0 || y < 0 || x >= room.width || y >= room.height) return;
  const layer = state.activeLayer;

  if (state.tool === 'light_sun' || state.tool === 'light_shadow') {
    const key = `lm:${x}:${y}`;
    if (activeStroke?.touched.has(key)) return;
    activeStroke?.touched.add(key);
    const isSun = state.tool === 'light_sun';
    paintLightmapPreviewCircle(x, y, state.lightRadius, isSun);
    state.pendingOps.push({
      op: 'paint_lightmap_circle',
      x,
      y,
      radius: state.lightRadius,
      value: isSun ? 255 : 0,
      feather: 0.65,
      opacity: 1,
    });
    updateDirtyIndicator();
    return;
  }

  if (state.tool === 'beam') {
    const key = `beam:${layer}:${x}:${y}`;
    if (activeStroke?.touched.has(key)) return;
    backupCellOnce(layer, x, y);
    activeStroke?.touched.add(key);
    const set = getOrCreateCellObjects(layer, x, y);
    if (state.beamMode === 'clear') {
      set.delete(OBJ.V_BEAM);
      set.delete(OBJ.H_BEAM);
    } else {
      if (state.beamMode === 'v' || state.beamMode === 'both') set.add(OBJ.V_BEAM);
      if (state.beamMode === 'h' || state.beamMode === 'both') set.add(OBJ.H_BEAM);
    }
    state.pendingOps.push({
      op: 'set_beam',
      x,
      y,
      layer,
      direction: state.beamMode,
    });
    updateDirtyIndicator();
    return;
  }

  let targetGeo = null;
  if (state.tool === 'solid') targetGeo = GEO.SOLID;
  else if (state.tool === 'air') targetGeo = GEO.AIR;
  else if (state.tool === 'platform') targetGeo = GEO.PLATFORM;
  else if (state.tool === 'slope') targetGeo = state.slopeGeo;

  if (targetGeo !== null) {
    if (getCellGeo(layer, x, y) === targetGeo) return;
    backupCellOnce(layer, x, y);
    setCellGeoLocal(layer, x, y, targetGeo);
    state.pendingOps.push({
      op: 'set_cell',
      x,
      y,
      layer,
      geo: targetGeo,
      ignoreOutOfBounds: true,
    });
    updateDirtyIndicator();
  }
}

function applyToolLine(x0, y0, x1, y1) {
  let cx = x0;
  let cy = y0;
  const dx = Math.abs(x1 - x0);
  const dy = Math.abs(y1 - y0);
  const sx = x0 < x1 ? 1 : -1;
  const sy = y0 < y1 ? 1 : -1;
  let err = dx - dy;
  while (true) {
    applyToolAtTile(cx, cy);
    if (cx === x1 && cy === y1) break;
    const e2 = err * 2;
    if (e2 > -dy) { err -= dy; cx += sx; }
    if (e2 < dx) { err += dx; cy += sy; }
  }
}

function performUndo() {
  const entry = state.undoStack.pop();
  if (!entry) return;
  const room = state.data?.room;
  if (room) {
    for (const b of entry.cellBackups) {
      setCellGeoLocal(b.layer, b.x, b.y, b.geo);
      const map = room.layers[b.layer - 1]._objMap;
      const idx = b.y * room.width + b.x;
      if (b.objects.length > 0) map.set(idx, new Set(b.objects));
      else map.delete(idx);
    }
    if (entry.envBackup) {
      room.water = { ...entry.envBackup.water };
      room.light.hasSunlight = entry.envBackup.hasSunlight;
      updateEnvInputs();
    }
  }
  if (entry.lightmapBackup && state.lmCtx) {
    state.lmCtx.putImageData(entry.lightmapBackup, 0, 0);
  }
  state.pendingOps.length = entry.opsStart;
  updateDirtyIndicator();
  renderBlueprint();
}

async function saveEditsToDisk() {
  if (state.pendingOps.length === 0) return;
  const btn = $('btn-save');
  btn.disabled = true;
  btn.textContent = 'Saving...';
  try {
    const res = await apiPost('/api/edit', {
      ops: state.pendingOps,
      createBackupSnapshot: true,
    });
    state.pendingOps = [];
    state.undoStack = [];
    if (res.room) {
      indexRoomLookups(res.room);
      state.data.room = res.room;
    }
    if (res.lint) state.data.lint = res.lint;
    if (res.playtest) state.data.playtest = res.playtest;
    if (res.snapshots) state.data.snapshots = res.snapshots;
    if (res.lightmapVersion) state.data.server.lightmapVersion = res.lightmapVersion;
    if (res.lightmapModified) await loadLightmapImage();

    updateHeaderAndBadges();
    updateRoomSummary();
    renderTab3Diagnostics();
    renderBlueprint();
    if (state.activeTab === 'palette') renderBeforeCanvas();

    toast(
      `Saved ${res.appliedCount} op(s) to disk${res.snapshotCreated ? ' (pre-edit backup snapshot created)' : ''}.`,
      'ok'
    );
  } catch (err) {
    toast(`Save failed: ${err.message}`, 'err', 5000);
  } finally {
    btn.textContent = 'Save to Disk';
    updateDirtyIndicator();
  }
}

// ============================================================================
// Feedback Pin Creation & AI Feedback Summary
// ============================================================================

function openPinPopover(tx, ty, sx, sy) {
  const pop = $('pin-popover');
  const vp = $('blueprint-viewport');
  const rect = vp.getBoundingClientRect();
  state.pinDraft = { x: tx, y: ty, layer: state.activeLayer };
  $('pin-pop-coord').textContent = `Pin @ (${tx}, ${ty}) L${state.activeLayer}`;
  $('pin-pop-text').value = '';
  const left = Math.max(10, Math.min(rect.width - 285, sx + 14));
  const top = Math.max(10, Math.min(rect.height - 200, sy + 14));
  pop.style.left = `${left}px`;
  pop.style.top = `${top}px`;
  pop.classList.add('open');
  $('pin-pop-text').focus();
}

function closePinPopover() {
  $('pin-popover').classList.remove('open');
  state.pinDraft = null;
}

async function submitPinDraft() {
  if (!state.pinDraft) return;
  const text = $('pin-pop-text').value.trim();
  if (!text) {
    toast('Enter a feedback note for the pin.', 'err');
    return;
  }
  const category = $('pin-pop-cat').value;
  try {
    const res = await apiPost('/api/pins', {
      action: 'add',
      x: state.pinDraft.x,
      y: state.pinDraft.y,
      layer: state.pinDraft.layer,
      category,
      text,
      author: 'user',
    });
    state.data.pins = res.pins;
    closePinPopover();
    updateHeaderAndBadges();
    renderSidePins();
    renderTab3Pins();
    renderBlueprint();
    toast(`Dropped Pin #${res.pins.length} at (${res.pin.x}, ${res.pin.y}).`, 'ok');
  } catch (err) {
    toast(`Failed to save pin: ${err.message}`, 'err');
  }
}

function buildAiFeedbackSummary() {
  const d = state.data;
  const roomName = d?.room?.name || 'arena';
  const pins = d?.pins || [];
  const openPins = pins.filter((p) => p.status !== 'resolved');
  const lines = [
    `## Rain World Arena Workbench Feedback — \`${roomName}\``,
    d?.server?.roomPath ? `- Room file: \`${d.server.roomPath}\`` : '',
    d?.lint ? `- Lint: ${d.lint.errorCount} error(s), ${d.lint.warningCount} warning(s)` : '',
    d?.playtest?.available ? `- Playability Score: ${d.playtest.score}/100` : '',
    '',
    `### Open Spatial Feedback Pins (${openPins.length})`,
  ].filter((l) => l !== '');

  if (openPins.length === 0) {
    lines.push('- (No open spatial feedback pins)');
  } else {
    openPins.forEach((p, idx) => {
      lines.push(`${idx + 1}. **(${p.x}, ${p.y}) [L${p.layer} · ${p.category}]**: ${p.text}`);
    });
  }
  return lines.join('\n');
}

async function copyAiFeedbackSummary() {
  const summary = buildAiFeedbackSummary();
  try {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      await navigator.clipboard.writeText(summary);
      toast('Copied AI Feedback Summary to clipboard!', 'ok');
      return;
    }
  } catch {
    // fallback modal
  }
  $('copy-modal-text').value = summary;
  $('copy-modal').classList.add('open');
}

function renderSidePins() {
  const list = $('side-pins-list');
  const pins = state.data?.pins || [];
  if (pins.length === 0) {
    list.innerHTML = `<div style="color:var(--text-2); font-size:11.5px;">Use <b>Drop Pin (P)</b> and click any tile to leave spatial review notes.</div>`;
    return;
  }
  list.innerHTML = pins
    .map((p, idx) => `
      <div class="mini-item" data-jump-x="${p.x}" data-jump-y="${p.y}" data-jump-l="${p.layer}">
        <div class="mini-item-top">
          <span style="color:${p.status === 'resolved' ? 'var(--green)' : 'var(--amber)'}; font-weight:700;">#${idx + 1} (${p.x},${p.y}) L${p.layer}</span>
          <span class="badge">${escapeHtml(p.category)}</span>
        </div>
        <div class="mini-item-text">${escapeHtml(p.text)}</div>
      </div>
    `)
    .join('');

  list.querySelectorAll('.mini-item').forEach((el) => {
    el.addEventListener('click', () => {
      jumpToTile(Number(el.dataset.jumpX), Number(el.dataset.jumpY), Number(el.dataset.jumpL));
    });
  });
}

// ============================================================================
// Bridge & Drizzle Render Actions
// ============================================================================

async function syncBridge(action, extra = {}) {
  try {
    const res = await apiPost('/api/bridge/sync', { action, ...extra });
    if (!res.ok) {
      toast(res.message || 'Rained Live GUI Bridge is offline.', 'err', 5000);
      return;
    }
    toast(`Rained GUI Bridge '${action}' succeeded.`, 'ok');
  } catch (err) {
    toast(`Bridge sync failed: ${err.message}`, 'err', 5000);
  }
}

async function triggerDrizzleRender() {
  if (state.pendingOps.length > 0) {
    toast('Saving pending edits before Drizzle render...', 'info');
    await saveEditsToDisk();
  }
  const btns = [$('btn-render-drizzle'), $('btn-tab2-render'), $('btn-empty-render')].filter(Boolean);
  btns.forEach((b) => { b.disabled = true; });
  toast('Rendering with Rained.Console.exe (Drizzle)...', 'info', 8000);
  try {
    const res = await apiPost('/api/render', {});
    state.data.screens = res.screens || [];
    updateHeaderAndBadges();
    populatePaletteControls();
    if (res.screens?.length > 0) {
      const first = res.screens.find((s) => s.isDrizzleScreen) || res.screens[0];
      state.palSettings.screenFile = first.file;
      $('pal-screen-select').value = first.file;
      state.screenRaw = null; // force reload new PNG
      if (state.activeTab === 'palette') {
        await ensurePaletteStudioLoaded();
      }
    }
    toast(`Drizzle render complete in ${(res.elapsedMs / 1000).toFixed(1)}s (${res.outputPngs?.length || 0} screen(s)).`, 'ok', 5000);
  } catch (err) {
    toast(`Drizzle render failed: ${err.message}`, 'err', 7000);
  } finally {
    btns.forEach((b) => { b.disabled = false; });
  }
}

// ============================================================================
// TAB 2: Live 60 FPS Rain World LevelColor Palette & Before/After Studio
// ============================================================================

function populatePaletteControls() {
  const d = state.data;
  if (!d) return;

  // Screen selector
  const scrSel = $('pal-screen-select');
  const screens = d.screens || [];
  const drizzleScreens = screens.filter((s) => s.isDrizzleScreen);
  const canStitchFull = drizzleScreens.length > 1 && (d.room?.cameras?.length || 0) > 1;
  if (screens.length === 0) {
    scrSel.innerHTML = `<option value="">(No rendered screens)</option>`;
  } else {
    const opts = [];
    if (canStitchFull) {
      const b = d.room.bufferTiles || { left: 2, top: 2, right: 2, bot: 2 };
      const pw = Math.max(1, d.room.width - (b.left || 0) - (b.right || 0)) * 20;
      const ph = Math.max(1, d.room.height - (b.top || 0) - (b.bot || 0)) * 20;
      opts.push(`<option value="__full_drizzle__">★ Full Scene Panorama (${drizzleScreens.length} Cams · Live 60 FPS · ${pw}×${ph})</option>`);
    }
    for (const s of screens) {
      const tag = s.isDrizzleScreen ? '[Drizzle]' : s.isPreview ? '[Preview]' : '[PNG]';
      opts.push(`<option value="${escapeHtml(s.file)}">${escapeHtml(s.file)} ${tag} (${s.width}×${s.height})</option>`);
    }
    scrSel.innerHTML = opts.join('');
    if (state.palSettings.screenFile) scrSel.value = state.palSettings.screenFile;
  }

  // Palettes (0..35+)
  const indices = d.palettes?.indices?.length ? d.palettes.indices : Array.from({ length: 36 }, (_, i) => i);
  const pSel = $('pal-primary-select');
  const fSel = $('pal-fade-select');
  const prevP = state.palSettings.primary;
  const prevF = state.palSettings.fade;

  pSel.innerHTML = indices.map((i) => `<option value="${i}">Palette ${i}</option>`).join('');
  fSel.innerHTML = `<option value="">None</option>` + indices.map((i) => `<option value="${i}">Palette ${i}</option>`).join('');
  pSel.value = String(indices.includes(prevP) ? prevP : (indices.includes(0) ? 0 : indices[0]));
  state.palSettings.primary = Number(pSel.value);
  fSel.value = prevF !== null && prevF !== undefined ? String(prevF) : '';

  // Effect Colors (0..19)
  const ecList = d.palettes?.effectColors?.length
    ? d.palettes.effectColors
    : Array.from({ length: 20 }, (_, i) => ({ index: i, name: `Color ${i}` }));
  const ecOpts = ecList.map((e) => `<option value="${e.index}">${e.index}: ${escapeHtml(e.name)}</option>`).join('');
  $('pal-eca-select').innerHTML = ecOpts;
  $('pal-ecb-select').innerHTML = ecOpts;
  $('pal-eca-select').value = String(state.palSettings.ecA);
  $('pal-ecb-select').value = String(state.palSettings.ecB);
}

async function fetchPaletteData(id) {
  const key = String(id);
  if (state.paletteCache.has(key)) return state.paletteCache.get(key);
  const data = await apiGet(`/api/palette/${encodeURIComponent(key)}`);
  state.paletteCache.set(key, data);
  return data;
}

async function loadEffectColorsData() {
  if (state.effectColors) return state.effectColors;
  if (!state.data?.palettes?.hasEffectColorsPng) return null;
  try {
    state.effectColors = await fetchPaletteData('effectcolors');
    return state.effectColors;
  } catch {
    return null;
  }
}

function computeDrizzleMetrics(data, width, height) {
  const totalPx = width * height;
  let skyPx = 0, l1Px = 0, l2Px = 0, l3Px = 0, sunlitPx = 0, shadedPx = 0, effectPx = 0;
  const cPx = [0, 0, 0];

  for (let i = 0; i < data.length; i += 4) {
    const r = data[i];
    const g = data[i + 1];
    const b = data[i + 2];
    if (r === 255 && g === 255 && b === 255) {
      skyPx++;
      continue;
    }
    if (r === 0) continue;
    const sunlit = r > 90;
    const rNorm = Math.max(0, Math.min(89, sunlit ? r - 91 : r - 1));
    const depth = rNorm % 30;
    const shadeGroup = (rNorm / 30) | 0;
    if (sunlit) sunlitPx++;
    else shadedPx++;
    cPx[shadeGroup]++;
    if (depth < 10) l1Px++;
    else if (depth < 20) l2Px++;
    else l3Px++;
    const ecMode = g & 3;
    if ((ecMode === 1 || ecMode === 2) && b > 0) effectPx++;
  }

  const archPx = Math.max(1, totalPx - skyPx);
  const pct = (v, den) => Number(((v * 100) / Math.max(1, den)).toFixed(1));
  return {
    skyPercent: pct(skyPx, totalPx),
    l1Percent: pct(l1Px, archPx),
    l2Percent: pct(l2Px, archPx),
    l3Percent: pct(l3Px, archPx),
    sunlitPercent: pct(sunlitPx, archPx),
    c0Percent: pct(cPx[0], archPx),
    c1Percent: pct(cPx[1], archPx),
    c2Percent: pct(cPx[2], archPx),
    effectPercent: pct(effectPx, archPx),
  };
}

function loadImageUrl(url) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`Failed to load image '${url}'`));
    img.src = url;
  });
}

async function loadScreenRawPixels(file) {
  if (!file) return null;
  if (state.screenRaw && state.screenRaw.file === file) return state.screenRaw;

  if (file === '__full_drizzle__') {
    const room = state.data?.room;
    const drizzleScreens = (state.data?.screens || []).filter((s) => s.isDrizzleScreen);
    if (!room || drizzleScreens.length === 0) {
      throw new Error('No Drizzle screens available to stitch.');
    }
    const b = room.bufferTiles || { left: 2, top: 2, right: 2, bot: 2 };
    const x0 = b.left || 0;
    const y0 = b.top || 0;
    const playW = Math.max(1, room.width - x0 - (b.right || 0));
    const playH = Math.max(1, room.height - y0 - (b.bot || 0));
    const outW = playW * 20;
    const outH = playH * 20;

    const c = document.createElement('canvas');
    c.width = outW;
    c.height = outH;
    const ctx = c.getContext('2d', { willReadFrequently: true });
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, outW, outH);

    const ts = Date.now();
    const loaded = await Promise.all(
      drizzleScreens.map(async (s) => {
        const m = s.file.match(/_(\d+)\.png$/i);
        const camIdx = m ? Math.max(0, Number(m[1]) - 1) : 0;
        const img = await loadImageUrl(`/api/screen?file=${encodeURIComponent(s.file)}&t=${ts}`);
        return { camIdx, img };
      }),
    );
    loaded.sort((a, bItem) => a.camIdx - bItem.camIdx);
    for (const { camIdx, img } of loaded) {
      const cam = room.cameras?.[camIdx] || { x: 1, y: 1 };
      const dx = Math.round((cam.x - x0) * 20);
      const dy = Math.round((cam.y - y0) * 20);
      ctx.drawImage(img, dx, dy);
    }

    const imgData = ctx.getImageData(0, 0, outW, outH);
    const data = imgData.data;
    const metrics = computeDrizzleMetrics(data, outW, outH);
    state.screenRaw = {
      file,
      width: outW,
      height: outH,
      data,
      metrics,
      isFullRoom: true,
      isLiveDrizzle: true,
      viewBounds: { x0, y0, w: playW, h: playH },
    };
    return state.screenRaw;
  }

  const img = await loadImageUrl(`/api/screen?file=${encodeURIComponent(file)}&t=${Date.now()}`);
  const c = document.createElement('canvas');
  c.width = img.naturalWidth;
  c.height = img.naturalHeight;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(img, 0, 0);
  const imgData = ctx.getImageData(0, 0, c.width, c.height);
  const data = imgData.data;
  const metrics = computeDrizzleMetrics(data, c.width, c.height);
  state.screenRaw = { file, width: c.width, height: c.height, data, metrics };
  return state.screenRaw;
}

function samplePalRow(pal, x, y) {
  const cy = Math.max(0, Math.min(pal.height - 1, y));
  const cx = Math.max(0, Math.min(pal.width - 1, x));
  return pal.rows[cy][cx];
}

function blendPalRgb(palA, palB, fade, x, y, dark) {
  const dA = samplePalRow(palA, x, y);
  const nA = palA.height >= 16 ? samplePalRow(palA, x, y + 8) : dA;
  let r = dA[0] + (nA[0] - dA[0]) * dark;
  let g = dA[1] + (nA[1] - dA[1]) * dark;
  let b = dA[2] + (nA[2] - dA[2]) * dark;
  if (palB && fade > 0) {
    const dB = samplePalRow(palB, x, y);
    const nB = palB.height >= 16 ? samplePalRow(palB, x, y + 8) : dB;
    const br = dB[0] + (nB[0] - dB[0]) * dark;
    const bg = dB[1] + (nB[1] - dB[1]) * dark;
    const bb = dB[2] + (nB[2] - dB[2]) * dark;
    r += (br - r) * fade;
    g += (bg - g) * fade;
    b += (bb - b) * fade;
  }
  return [r, g, b];
}

function buildEcLutClient(ecImg, ecIdx) {
  if (!ecImg) return null;
  const colX = Math.max(0, Math.min(ecImg.width - 2, Math.trunc(ecIdx) * 2));
  const litF = samplePalRow(ecImg, colX, 0);
  const litB = samplePalRow(ecImg, colX, 1);
  const shdF = samplePalRow(ecImg, colX, 2);
  const shdB = samplePalRow(ecImg, colX, 3);
  const sun = new Float32Array(30 * 3);
  const shade = new Float32Array(30 * 3);
  for (let d = 0; d < 30; d++) {
    const t = d / 29;
    const o = d * 3;
    sun[o] = litF[0] + (litB[0] - litF[0]) * t;
    sun[o + 1] = litF[1] + (litB[1] - litF[1]) * t;
    sun[o + 2] = litF[2] + (litB[2] - litF[2]) * t;
    shade[o] = shdF[0] + (shdB[0] - shdF[0]) * t;
    shade[o + 1] = shdF[1] + (shdB[1] - shdF[1]) * t;
    shade[o + 2] = shdF[2] + (shdB[2] - shdF[2]) * t;
  }
  return { sun, shade };
}

function renderPaletteSwatchPreview(palA, palB, fade, dark) {
  const c = $('palette-lut-canvas');
  const ctx = c.getContext('2d');
  const img = ctx.createImageData(32, 16);
  for (let y = 0; y < 16; y++) {
    for (let x = 0; x < 32; x++) {
      const baseRow = y < 8 ? y : y - 8;
      const d = y < 8 ? dark : Math.min(1, dark + 0.5);
      const col = blendPalRgb(palA, palB, fade, x, baseRow, y < 8 ? 0 : 1);
      const i = (y * 32 + x) * 4;
      img.data[i] = col[0] | 0;
      img.data[i + 1] = col[1] | 0;
      img.data[i + 2] = col[2] | 0;
      img.data[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  $('pal-swatch-info').textContent = palB && fade > 0
    ? `Palette ${state.palSettings.primary} → ${state.palSettings.fade} (${Math.round(fade * 100)}%) · Dark ${Math.round(dark * 100)}%`
    : `Palette ${state.palSettings.primary} · Dark ${Math.round(dark * 100)}%`;
}

function updateTasteMetricBadges(metrics, ms) {
  const skyEl = $('tm-sky');
  skyEl.innerHTML = `Sky: <strong>${metrics.skyPercent}%</strong>`;
  skyEl.className = `metric-badge ${metrics.skyPercent >= 8 && metrics.skyPercent <= 40 ? 'good' : 'caution'}`;

  const layEl = $('tm-layers');
  layEl.innerHTML = `L1:L2:L3 <strong>${metrics.l1Percent} : ${metrics.l2Percent} : ${metrics.l3Percent}</strong>`;
  layEl.className = `metric-badge ${(metrics.l2Percent + metrics.l3Percent) >= 22 ? 'good' : 'caution'}`;

  const sunEl = $('tm-sunlit');
  sunEl.innerHTML = `Sunlit: <strong>${metrics.sunlitPercent}%</strong>`;
  sunEl.className = `metric-badge ${metrics.sunlitPercent >= 18 && metrics.sunlitPercent <= 72 ? 'good' : 'caution'}`;

  $('tm-bands').innerHTML = `C0/C1/C2: <strong>${metrics.c0Percent}/${metrics.c1Percent}/${metrics.c2Percent}</strong>`;
  $('tm-fx').innerHTML = `Effect: <strong>${metrics.effectPercent}%</strong>`;
  $('tm-perf').innerHTML = `LUT: <strong>${ms.toFixed(1)} ms</strong>`;
}

function renderBeforeCanvas() {
  const scr = state.screenRaw;
  if (!scr) return;
  const beforeCanvas = $('canvas-before');
  if (beforeCanvas.width !== scr.width || beforeCanvas.height !== scr.height) {
    beforeCanvas.width = scr.width;
    beforeCanvas.height = scr.height;
  }
  const ctx = beforeCanvas.getContext('2d');

  if (state.palSettings.leftSrc === 'raw' || !state.data?.room) {
    const imgData = new ImageData(new Uint8ClampedArray(scr.data), scr.width, scr.height);
    ctx.putImageData(imgData, 0, 0);
    $('compare-label-left').textContent = 'Raw Drizzle Buffer';
    return;
  }

  // Pixel-aligned Blueprint Overlay matching EITHER the full stitched room OR the selected camera screen!
  const room = state.data.room;
  const screenMeta = state.data?.screens?.find((s) => s.file === scr.file);
  const b = room.bufferTiles || { left: 2, top: 2, right: 2, bot: 2 };
  const playX0 = b.left || 0;
  const playY0 = b.top || 0;
  const playW = Math.max(1, room.width - playX0 - (b.right || 0));
  const playH = Math.max(1, room.height - playY0 - (b.bot || 0));

  const isFullScene = Boolean(
    scr.isFullRoom ||
    (!screenMeta?.isDrizzleScreen && (
      /panorama|stitched|full/i.test(scr.file) ||
      (room.cameras?.length > 1 && (scr.width > 1600 || Math.abs((scr.width / Math.max(1, scr.height)) - (playW / playH)) < 0.04 && !/_cam\d+/i.test(scr.file)))
    ))
  );

  ctx.fillStyle = '#0c1118';
  ctx.fillRect(0, 0, scr.width, scr.height);

  if (isFullScene) {
    const vb = scr.viewBounds || { x0: playX0, y0: playY0, w: playW, h: playH };
    const tilePxX = scr.width / vb.w;
    const tilePxY = scr.height / vb.h;
    const tilePx = (tilePxX + tilePxY) / 2;
    renderBlueprintToContext(ctx, room, {
      ox: -vb.x0 * tilePx,
      oy: -vb.y0 * tilePx,
      tilePx,
      visLayers: { 1: true, 2: true, 3: true },
      activeLayer: 1,
      overlays: { cameras: true, lightmap: true, playtest: state.overlays.playtest, nodes: true, pins: true, grid: true },
      showCursor: false,
      clipTiles: { x0: vb.x0 - 1, y0: vb.y0 - 1, x1: vb.x0 + vb.w + 1, y1: vb.y0 + vb.h + 1 },
    });
    $('compare-label-left').textContent = `Blueprint (Full Scene ${vb.w}×${vb.h})`;
    return;
  }

  const mCam = scr.file.match(/_cam(\d+)/i) || scr.file.match(/_(\d+)\.png$/i);
  const camIdx = mCam ? Math.max(0, Number(mCam[1]) - 1) : 0;
  const cam = room.cameras?.[camIdx] || room.cameras?.[0] || { x: 1, y: 1, width: 70, height: 40 };
  const tilePxX = scr.width / (cam.width || 70);
  const tilePxY = scr.height / (cam.height || 40);
  const tilePx = (tilePxX + tilePxY) / 2;

  renderBlueprintToContext(ctx, room, {
    ox: -cam.x * tilePx,
    oy: -cam.y * tilePx,
    tilePx,
    visLayers: { 1: true, 2: true, 3: true },
    activeLayer: 1,
    overlays: { cameras: false, lightmap: true, playtest: state.overlays.playtest, nodes: true, pins: true, grid: true },
    showCursor: false,
    clipTiles: { x0: cam.x - 1, y0: cam.y - 1, x1: cam.x + 71, y1: cam.y + 41 },
  });
  $('compare-label-left').textContent = `Blueprint (Cam #${camIdx + 1})`;
}

async function compositeLivePaletteNow() {
  const scr = state.screenRaw;
  if (!scr) return;
  const t0 = performance.now();

  const palA = await fetchPaletteData(state.palSettings.primary);
  const fade = state.palSettings.fade !== null && state.palSettings.fade !== ''
    ? Math.max(0, Math.min(1, state.palSettings.fadeStrength / 100))
    : 0;
  const palB = fade > 0 ? await fetchPaletteData(state.palSettings.fade) : null;
  const ecImg = await loadEffectColorsData();

  const dark = Math.max(0, Math.min(1, state.palSettings.darkness / 100));
  const fogBoost = state.palSettings.fogBoost;

  const skyCol = blendPalRgb(palA, palB, fade, 0, 0, dark);
  const fogCol = blendPalRgb(palA, palB, fade, 1, 0, dark);

  // Flattened 6 * 30 * 3 LUT for tight zero-allocation inner loop
  const lut = new Float32Array(6 * 30 * 3);
  for (let ri = 0; ri < 6; ri++) {
    for (let d = 0; d < 30; d++) {
      const c = blendPalRgb(palA, palB, fade, d, 2 + ri, dark);
      const off = (ri * 30 + d) * 3;
      lut[off] = c[0];
      lut[off + 1] = c[1];
      lut[off + 2] = c[2];
    }
  }

  const ecA = buildEcLutClient(ecImg, state.palSettings.ecA);
  const ecB = buildEcLutClient(ecImg, state.palSettings.ecB);

  const canvas = $('canvas-rendered');
  if (canvas.width !== scr.width || canvas.height !== scr.height) {
    canvas.width = scr.width;
    canvas.height = scr.height;
  }
  const ctx = canvas.getContext('2d');
  const outImg = ctx.createImageData(scr.width, scr.height);
  const out = outImg.data;
  const src = scr.data;
  const w = scr.width;
  const h = scr.height;
  const invH = 1 / Math.max(1, h - 1);

  const skyR = skyCol[0], skyG = skyCol[1], skyB = skyCol[2];
  const fogR = fogCol[0], fogG = fogCol[1], fogB = fogCol[2];

  // Check if selected screen is an already-composited preview PNG (not a Drizzle buffer)
  const screenMeta = state.data?.screens?.find((s) => s.file === scr.file);
  if (!scr.isLiveDrizzle && screenMeta && !screenMeta.isDrizzleScreen) {
    out.set(src);
    ctx.putImageData(outImg, 0, 0);
    renderPaletteSwatchPreview(palA, palB, fade, dark);
    $('compare-label-right').textContent = `${scr.file} (Static Preview)`;
    $('pal-screen-info').textContent = `${scr.file} · ${w}×${h} (non-Drizzle static PNG)`;
    return;
  }

  for (let y = 0; y < h; y++) {
    const skyGrad = y * invH * 0.28;
    const sr = (skyR + (fogR - skyR) * skyGrad) | 0;
    const sg = (skyG + (fogG - skyG) * skyGrad) | 0;
    const sb = (skyB + (fogB - skyB) * skyGrad) | 0;
    let i = y * w * 4;
    const rowEnd = i + w * 4;

    for (; i < rowEnd; i += 4) {
      const r = src[i];
      const g = src[i + 1];
      const b = src[i + 2];

      if (r === 255 && g === 255 && b === 255) {
        out[i] = sr;
        out[i + 1] = sg;
        out[i + 2] = sb;
        out[i + 3] = 255;
        continue;
      }
      if (r === 0) {
        out[i] = 0;
        out[i + 1] = 0;
        out[i + 2] = 0;
        out[i + 3] = 255;
        continue;
      }

      const sunlit = r > 90;
      let rNorm = sunlit ? r - 91 : r - 1;
      if (rNorm < 0) rNorm = 0;
      else if (rNorm > 89) rNorm = 89;

      const depth = rNorm % 30;
      const shadeGroup = (rNorm / 30) | 0;
      const lutIdx = (sunlit ? 2 : 5) - shadeGroup;
      const lOff = (lutIdx * 30 + depth) * 3;
      let cr = lut[lOff];
      let cg = lut[lOff + 1];
      let cb = lut[lOff + 2];

      const ecMode = g & 3;
      if ((ecMode === 1 || ecMode === 2) && b > 0) {
        const ecLut = ecMode === 1 ? ecA : ecB;
        if (ecLut) {
          const arr = sunlit ? ecLut.sun : ecLut.shade;
          const eOff = depth * 3;
          const mix = b * (1 / 255);
          cr += (arr[eOff] - cr) * mix;
          cg += (arr[eOff + 1] - cg) * mix;
          cb += (arr[eOff + 2] - cb) * mix;
        }
      }

      if (depth >= 18 && fogBoost > 0) {
        const fMix = ((depth - 17) / 12) * fogBoost;
        cr += (fogR - cr) * fMix;
        cg += (fogG - cg) * fMix;
        cb += (fogB - cb) * fMix;
      }

      out[i] = cr <= 0 ? 0 : cr >= 255 ? 255 : (cr + 0.5) | 0;
      out[i + 1] = cg <= 0 ? 0 : cg >= 255 ? 255 : (cg + 0.5) | 0;
      out[i + 2] = cb <= 0 ? 0 : cb >= 255 ? 255 : (cb + 0.5) | 0;
      out[i + 3] = 255;
    }
  }

  ctx.putImageData(outImg, 0, 0);
  const elapsed = performance.now() - t0;
  renderPaletteSwatchPreview(palA, palB, fade, dark);
  updateTasteMetricBadges(scr.metrics, elapsed);
  $('compare-label-right').textContent = fade > 0
    ? `${scr.isFullRoom ? 'Full Scene · ' : ''}Pal ${state.palSettings.primary}→${state.palSettings.fade} (${Math.round(fade * 100)}%)`
    : `${scr.isFullRoom ? 'Full Scene · ' : ''}Palette ${state.palSettings.primary}`;
  $('pal-screen-info').textContent = `${scr.isFullRoom ? 'Full Stitched Scene' : scr.file} · ${w}×${h}`;
}

function schedulePaletteComposite() {
  if (state.lutRaf) return;
  state.lutRaf = requestAnimationFrame(async () => {
    state.lutRaf = 0;
    try {
      await compositeLivePaletteNow();
    } catch (err) {
      toast(`Palette LUT error: ${err.message}`, 'err');
    }
  });
}

function updateCompareClip() {
  const mode = state.palSettings.compareMode;
  const pct = state.palSettings.splitPct;
  const beforeC = $('canvas-before');
  const div = $('compare-divider');
  const lblL = $('compare-label-left');
  const lblR = $('compare-label-right');

  if (mode === 'split') {
    beforeC.style.display = 'block';
    beforeC.style.clipPath = `inset(0 ${100 - pct}% 0 0)`;
    div.style.display = 'block';
    div.style.left = `${pct}%`;
    lblL.style.display = pct > 8 ? 'block' : 'none';
    lblR.style.display = pct < 92 ? 'block' : 'none';
  } else if (mode === 'rendered') {
    beforeC.style.display = 'none';
    div.style.display = 'none';
    lblL.style.display = 'none';
    lblR.style.display = 'block';
  } else if (mode === 'blueprint' || mode === 'raw') {
    beforeC.style.display = 'block';
    beforeC.style.clipPath = 'inset(0 0 0 0)';
    div.style.display = 'none';
    lblL.style.display = 'block';
    lblR.style.display = 'none';
  }
}

function fitCompareFrame() {
  const wrap = $('compare-wrapper');
  const frame = $('compare-frame');
  if (!wrap || !frame || frame.style.display === 'none') return;
  const srcW = state.screenRaw?.width || 1400;
  const srcH = state.screenRaw?.height || 800;
  const ratio = srcW / Math.max(1, srcH);
  frame.style.setProperty('--frame-ratio', String(ratio));
  const availW = Math.max(0, wrap.clientWidth - 24);
  const availH = Math.max(0, wrap.clientHeight - 24);
  if (availW > 10 && availH > 10) {
    const scale = Math.min(availW / srcW, availH / srcH);
    frame.style.width = `${Math.max(120, Math.floor(srcW * scale))}px`;
    frame.style.height = `${Math.max(68, Math.floor(srcH * scale))}px`;
  }
}

async function ensurePaletteStudioLoaded() {
  const file = state.palSettings.screenFile;
  if (!file) {
    $('palette-empty').style.display = 'flex';
    $('compare-frame').style.display = 'none';
    return;
  }
  $('palette-empty').style.display = 'none';
  $('compare-frame').style.display = 'block';
  fitCompareFrame();
  try {
    await loadScreenRawPixels(file);
    fitCompareFrame();
    renderBeforeCanvas();
    updateCompareClip();
    await compositeLivePaletteNow();
  } catch (err) {
    toast(`Screen load error: ${err.message}`, 'err');
  }
}

// ============================================================================
// TAB 3: Arena Diagnostics, Pins Manager & UAT Checklist
// ============================================================================

function renderTab3Diagnostics() {
  const d = state.data;
  if (!d) return;

  const pt = d.playtest;
  const ptScoreEl = $('diag-pt-score');
  if (pt?.available && pt.score !== null) {
    ptScoreEl.textContent = `${pt.score} / 100`;
    ptScoreEl.style.color = pt.score >= 80 ? 'var(--green)' : pt.score >= 50 ? 'var(--amber)' : 'var(--red)';
    $('diag-pt-summary').textContent = pt.summary || `${pt.issues?.length || 0} traversal issue(s)`;
  } else {
    ptScoreEl.textContent = '--';
    ptScoreEl.style.color = 'var(--text-2)';
    $('diag-pt-summary').textContent = pt?.summary || 'Playtest analyzer not loaded';
  }

  const lint = d.lint;
  const lintEl = $('diag-lint-status');
  if (lint) {
    lintEl.textContent = lint.valid ? 'VALID' : `${lint.errorCount} ERR`;
    lintEl.style.color = lint.valid ? (lint.warningCount ? 'var(--amber)' : 'var(--green)') : 'var(--red)';
    $('diag-lint-summary').textContent = `${lint.errorCount} error(s), ${lint.warningCount} warning(s) · ${lint.nodes?.exitCount || 0} exits`;
  } else {
    lintEl.textContent = '--';
    $('diag-lint-summary').textContent = 'No room loaded';
  }

  const combined = [];
  for (const iss of lint?.issues || []) {
    combined.push({
      source: 'LINT',
      severity: iss.severity || 'warning',
      code: iss.code,
      message: iss.message,
      x: iss.location?.x,
      y: iss.location?.y,
      layer: iss.location?.layer ?? 1,
      fixHint: null,
    });
  }
  for (const iss of pt?.issues || []) {
    combined.push({
      source: 'PLAYTEST',
      severity: iss.severity || 'warning',
      code: iss.code,
      message: iss.message,
      x: iss.x,
      y: iss.y,
      layer: 1,
      fixHint: iss.fixHint || null,
    });
  }

  const list = $('diag-issues-list');
  if (combined.length === 0) {
    list.innerHTML = `<div class="issue-card info"><strong>All Clear!</strong><span>Zero lint or playtest issues detected.</span></div>`;
    return;
  }

  list.innerHTML = combined
    .map((iss, idx) => {
      const hasCoord = Number.isFinite(iss.x) && Number.isFinite(iss.y);
      return `
        <div class="issue-card ${escapeHtml(iss.severity)} ${hasCoord ? 'clickable' : ''}" data-idx="${idx}" ${hasCoord ? `data-jx="${iss.x}" data-jy="${iss.y}" data-jl="${iss.layer}"` : ''}>
          <div style="display:flex; align-items:center; justify-content:space-between; gap:6px;">
            <span style="font-family:var(--font-mono); font-size:11px; font-weight:700;">
              [${iss.source}] ${escapeHtml(iss.code)}
            </span>
            ${hasCoord ? `<span class="btn sm cyan">Jump (${iss.x}, ${iss.y})</span>` : `<span class="badge">${escapeHtml(iss.severity)}</span>`}
          </div>
          <div style="font-size:12px; color:var(--text-0);">${escapeHtml(iss.message)}</div>
          ${iss.fixHint ? `<div style="font-size:11.5px; color:var(--cyan);">Fix: ${escapeHtml(iss.fixHint)}</div>` : ''}
        </div>
      `;
    })
    .join('');

  list.querySelectorAll('.issue-card.clickable').forEach((el) => {
    el.addEventListener('click', () => {
      jumpToTile(Number(el.dataset.jx), Number(el.dataset.jy), Number(el.dataset.jl));
    });
  });
}

function renderTab3Pins() {
  const pins = state.data?.pins || [];
  const filtered = pins
    .map((p, idx) => ({ ...p, num: idx + 1 }))
    .filter((p) => state.pinFilter === 'all' || (state.pinFilter === 'open' ? p.status !== 'resolved' : p.status === 'resolved'));

  const container = $('tab3-pins-list');
  if (filtered.length === 0) {
    container.innerHTML = `<div style="color:var(--text-2); padding:8px;">No pins matching filter <b>${state.pinFilter}</b>. Switch to Tab 1 → Drop Pin (P) to add spatial pins.</div>`;
    return;
  }

  container.innerHTML = filtered
    .map((p) => {
      const isRes = p.status === 'resolved';
      return `
        <div class="pin-card ${isRes ? 'resolved' : ''}">
          <div class="pin-card-head">
            <div style="display:flex; align-items:center; gap:6px;">
              <span class="pin-num">#${p.num}</span>
              <span style="font-family:var(--font-mono); font-size:11.5px; color:var(--cyan);">(${p.x}, ${p.y}) L${p.layer}</span>
              <span class="badge">${escapeHtml(p.category)}</span>
            </div>
            <div style="display:flex; gap:4px;">
              <button class="btn sm cyan" data-pin-jump="${escapeHtml(p.id)}" data-x="${p.x}" data-y="${p.y}" data-l="${p.layer}">Jump</button>
              <button class="btn sm" data-pin-toggle="${escapeHtml(p.id)}" data-next="${isRes ? 'reopen' : 'resolve'}">${isRes ? 'Reopen' : 'Resolve'}</button>
              <button class="btn sm danger" data-pin-del="${escapeHtml(p.id)}">Del</button>
            </div>
          </div>
          <div style="font-size:12.5px; color:var(--text-0); line-height:1.35;">${escapeHtml(p.text)}</div>
          <div style="font-family:var(--font-mono); font-size:10.5px; color:var(--text-2);">
            ${escapeHtml(p.author || 'user')} · ${p.createdAt ? new Date(p.createdAt).toLocaleString() : ''} · ${p.status}
          </div>
        </div>
      `;
    })
    .join('');

  container.querySelectorAll('[data-pin-jump]').forEach((btn) => {
    btn.addEventListener('click', () => jumpToTile(Number(btn.dataset.x), Number(btn.dataset.y), Number(btn.dataset.l)));
  });
  container.querySelectorAll('[data-pin-toggle]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      try {
        const res = await apiPost('/api/pins', { action: btn.dataset.next, id: btn.dataset.pinToggle });
        state.data.pins = res.pins;
        updateHeaderAndBadges();
        renderSidePins();
        renderTab3Pins();
        renderBlueprint();
      } catch (err) {
        toast(`Pin update failed: ${err.message}`, 'err');
      }
    });
  });
  container.querySelectorAll('[data-pin-del]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      try {
        const res = await apiPost('/api/pins', { action: 'delete', id: btn.dataset.pinDel });
        state.data.pins = res.pins;
        updateHeaderAndBadges();
        renderSidePins();
        renderTab3Pins();
        renderBlueprint();
      } catch (err) {
        toast(`Pin delete failed: ${err.message}`, 'err');
      }
    });
  });
}

function renderTab3Uat() {
  const uat = state.data?.uat;
  const items = uat?.items || [];
  const passed = items.filter((it) => it.status === 'pass' || it.checked).length;
  const pct = items.length ? Math.round((passed * 100) / items.length) : 0;
  $('uat-progress-fill').style.width = `${pct}%`;
  $('uat-progress-text').textContent = `${passed}/${items.length}`;

  const container = $('tab3-uat-list');
  container.innerHTML = items
    .map((it) => {
      const st = it.status || (it.checked ? 'pass' : 'pending');
      return `
        <div class="uat-item" data-uat-id="${escapeHtml(it.id)}">
          <div class="uat-item-row">
            <label class="uat-item-main" style="cursor:pointer;">
              <input type="checkbox" class="uat-chk" ${st === 'pass' ? 'checked' : ''} style="margin-top:2px; accent-color:var(--green);">
              <div>
                <div class="uat-item-title">${escapeHtml(it.title)}</div>
                ${it.description ? `<div class="uat-item-desc">${escapeHtml(it.description)}</div>` : ''}
              </div>
            </label>
            <select class="uat-status-sel" style="width:94px; font-size:11px; padding:3px 5px;">
              <option value="pending" ${st === 'pending' ? 'selected' : ''}>pending</option>
              <option value="pass" ${st === 'pass' ? 'selected' : ''}>pass</option>
              <option value="fail" ${st === 'fail' ? 'selected' : ''}>fail</option>
              <option value="blocked" ${st === 'blocked' ? 'selected' : ''}>blocked</option>
            </select>
          </div>
          <input type="text" class="uat-notes" value="${escapeHtml(it.notes || '')}" placeholder="Tester notes (saved on blur/Enter)...">
        </div>
      `;
    })
    .join('');

  container.querySelectorAll('.uat-item').forEach((row) => {
    const id = row.dataset.uatId;
    const chk = row.querySelector('.uat-chk');
    const sel = row.querySelector('.uat-status-sel');
    const notes = row.querySelector('.uat-notes');

    const saveItem = async (patch) => {
      try {
        const res = await apiPost('/api/uat', { action: 'update', id, ...patch });
        state.data.uat = res.uat;
        renderTab3Uat();
      } catch (err) {
        toast(`Failed to save UAT: ${err.message}`, 'err');
      }
    };

    chk.addEventListener('change', () => saveItem({ status: chk.checked ? 'pass' : 'pending' }));
    sel.addEventListener('change', () => saveItem({ status: sel.value }));
    notes.addEventListener('change', () => saveItem({ notes: notes.value }));
  });
}

// ============================================================================
// Tab / Tool / UI Event Wiring
// ============================================================================

function switchTab(tabId) {
  state.activeTab = tabId;
  document.querySelectorAll('.tab-btn').forEach((b) => {
    b.classList.toggle('active', b.dataset.tab === tabId);
  });
  document.querySelectorAll('.tab-panel').forEach((p) => {
    p.classList.toggle('active', p.id === `tab-${tabId}`);
  });
  if (tabId === 'blueprint') {
    requestAnimationFrame(renderBlueprint);
  } else if (tabId === 'palette') {
    requestAnimationFrame(() => {
      fitCompareFrame();
      ensurePaletteStudioLoaded();
    });
  }
}

function setTool(toolName) {
  state.tool = toolName;
  document.querySelectorAll('#tool-grid .tool-btn').forEach((b) => {
    b.classList.toggle('active', b.dataset.tool === toolName);
  });
  $('sub-slope').style.display = toolName === 'slope' ? 'flex' : 'none';
  $('sub-beam').style.display = toolName === 'beam' ? 'flex' : 'none';
  $('sub-light').style.display = (toolName === 'light_sun' || toolName === 'light_shadow') ? 'flex' : 'none';
  $('blueprint-canvas').style.cursor = toolName === 'pan' ? 'grab' : toolName === 'inspect' ? 'default' : 'crosshair';
  renderBlueprint();
}

function setActiveLayer(layerNum) {
  state.activeLayer = layerNum;
  document.querySelectorAll('#layer-seg .seg-btn').forEach((b) => {
    b.classList.toggle('active', Number(b.dataset.layer) === layerNum);
  });
  renderBlueprint();
}

function wireEvents() {
  // Tabs
  document.querySelectorAll('.tab-btn').forEach((b) => {
    b.addEventListener('click', () => switchTab(b.dataset.tab));
  });

  // Action Bar
  $('btn-undo').addEventListener('click', performUndo);
  $('btn-save').addEventListener('click', saveEditsToDisk);
  $('btn-reload-state').addEventListener('click', () => loadInitialState({ preserveView: true }));
  $('btn-sync-rained').addEventListener('click', () => syncBridge('reload'));
  $('btn-focus-rained').addEventListener('click', () => {
    const vp = $('blueprint-viewport').getBoundingClientRect();
    const cx = Math.round((vp.width / 2 - state.view.panX) / state.view.zoom);
    const cy = Math.round((vp.height / 2 - state.view.panY) / state.view.zoom);
    syncBridge('focus', { x: cx, y: cy, layer: state.activeLayer });
  });
  $('btn-render-drizzle').addEventListener('click', triggerDrizzleRender);
  $('btn-tab2-render').addEventListener('click', triggerDrizzleRender);
  $('btn-empty-render').addEventListener('click', triggerDrizzleRender);
  $('btn-tab2-refresh').addEventListener('click', () => {
    state.screenRaw = null;
    loadInitialState({ preserveView: true });
  });
  $('btn-copy-feedback').addEventListener('click', copyAiFeedbackSummary);
  $('btn-tab3-copy').addEventListener('click', copyAiFeedbackSummary);

  // Copy modal
  $('copy-modal-close').addEventListener('click', () => $('copy-modal').classList.remove('open'));
  $('copy-modal-copy').addEventListener('click', () => {
    $('copy-modal-text').select();
    document.execCommand('copy');
    toast('Copied to clipboard!', 'ok');
    $('copy-modal').classList.remove('open');
  });

  // Tool Dock
  document.querySelectorAll('#tool-grid .tool-btn').forEach((b) => {
    b.addEventListener('click', () => setTool(b.dataset.tool));
  });
  document.querySelectorAll('#slope-seg .seg-btn').forEach((b) => {
    b.addEventListener('click', () => {
      state.slopeGeo = Number(b.dataset.slope);
      document.querySelectorAll('#slope-seg .seg-btn').forEach((x) => x.classList.toggle('active', x === b));
    });
  });
  document.querySelectorAll('#beam-seg .seg-btn').forEach((b) => {
    b.addEventListener('click', () => {
      state.beamMode = b.dataset.beam;
      document.querySelectorAll('#beam-seg .seg-btn').forEach((x) => x.classList.toggle('active', x === b));
    });
  });
  $('light-radius-slider').addEventListener('input', (e) => {
    state.lightRadius = Number(e.target.value);
    $('light-radius-val').textContent = `${state.lightRadius.toFixed(1)}t`;
    renderBlueprint();
  });

  // Layer Controls
  document.querySelectorAll('#layer-seg .seg-btn').forEach((b) => {
    b.addEventListener('click', () => setActiveLayer(Number(b.dataset.layer)));
  });
  [1, 2, 3].forEach((l) => {
    $(`vis-l${l}`).addEventListener('change', (e) => {
      state.visLayers[l] = e.target.checked;
      renderBlueprint();
    });
  });

  // Overlay Toggles
  ['cameras', 'lightmap', 'playtest', 'nodes', 'pins', 'grid'].forEach((k) => {
    $(`ov-${k}`).addEventListener('change', (e) => {
      state.overlays[k] = e.target.checked;
      renderBlueprint();
    });
  });

  // Environment Queue
  $('btn-apply-env').addEventListener('click', () => {
    const room = state.data?.room;
    if (!room) return;
    const hasWater = $('env-has-water').checked;
    const waterLevel = Math.max(0, Math.trunc(Number($('env-water-level').value) || 0));
    const hasSunlight = $('env-sunlight').checked;
    state.undoStack.push({
      opsStart: state.pendingOps.length,
      cellBackups: [],
      envBackup: { water: { ...room.water }, hasSunlight: room.light.hasSunlight },
    });
    room.water.hasWater = hasWater;
    room.water.waterLevel = hasWater ? waterLevel : -1;
    room.light.hasSunlight = hasSunlight;
    state.pendingOps.push({ op: 'set_water', hasWater, waterLevel: hasWater ? waterLevel : -1 });
    state.pendingOps.push({ op: 'set_light', hasSunlight });
    updateDirtyIndicator();
    renderBlueprint();
    toast('Queued environment change (click Save to Disk).', 'info');
  });

  // Pin Popover
  $('pin-pop-close').addEventListener('click', closePinPopover);
  $('pin-pop-cancel').addEventListener('click', closePinPopover);
  $('pin-pop-save').addEventListener('click', submitPinDraft);
  $('pin-pop-text').addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') submitPinDraft();
    if (e.key === 'Escape') closePinPopover();
  });

  // Blueprint Canvas Mouse / Wheel Interaction
  const bpCanvas = $('blueprint-canvas');
  let lastPaintTile = null;

  bpCanvas.addEventListener('contextmenu', (e) => e.preventDefault());

  bpCanvas.addEventListener('pointerdown', (e) => {
    if (!state.data?.room) return;
    bpCanvas.setPointerCapture(e.pointerId);
    const { x, y, sx, sy } = canvasToTile(e.clientX, e.clientY);

    if (e.button === 1 || e.button === 2 || spaceHeld || state.tool === 'pan') {
      panDrag = { startX: e.clientX, startY: e.clientY, panX: state.view.panX, panY: state.view.panY };
      bpCanvas.style.cursor = 'grabbing';
      return;
    }

    if (e.button !== 0) return;

    if (state.tool === 'inspect') {
      state.selectedTile = { x, y };
      updateCellInspector(x, y);
      return;
    }

    if (state.tool === 'pin') {
      if (x >= 0 && y >= 0 && x < state.data.room.width && y < state.data.room.height) {
        openPinPopover(x, y, sx, sy);
      }
      return;
    }

    beginStroke();
    applyToolAtTile(x, y);
    lastPaintTile = { x, y };
    renderBlueprint();
  });

  bpCanvas.addEventListener('pointermove', (e) => {
    if (panDrag) {
      state.view.panX = panDrag.panX + (e.clientX - panDrag.startX);
      state.view.panY = panDrag.panY + (e.clientY - panDrag.startY);
      renderBlueprint();
      return;
    }
    const { x, y } = canvasToTile(e.clientX, e.clientY);
    state.hoverTile = { x, y };
    updateCellInspector(x, y);
    if (activeStroke && lastPaintTile) {
      if (x !== lastPaintTile.x || y !== lastPaintTile.y) {
        applyToolLine(lastPaintTile.x, lastPaintTile.y, x, y);
        lastPaintTile = { x, y };
      }
    }
    renderBlueprint();
  });

  const finishPointer = () => {
    if (panDrag) {
      panDrag = null;
      bpCanvas.style.cursor = state.tool === 'pan' ? 'grab' : state.tool === 'inspect' ? 'default' : 'crosshair';
    }
    if (activeStroke) {
      endStroke();
      lastPaintTile = null;
      renderBlueprint();
    }
  };
  bpCanvas.addEventListener('pointerup', finishPointer);
  bpCanvas.addEventListener('pointercancel', finishPointer);

  bpCanvas.addEventListener('wheel', (e) => {
    e.preventDefault();
    const rect = bpCanvas.getBoundingClientRect();
    const mx = e.clientX - rect.left;
    const my = e.clientY - rect.top;
    const factor = e.deltaY < 0 ? 1.15 : 1 / 1.15;
    const oldZ = state.view.zoom;
    const newZ = Math.max(3.5, Math.min(48, oldZ * factor));
    state.view.panX = mx - ((mx - state.view.panX) / oldZ) * newZ;
    state.view.panY = my - ((my - state.view.panY) / oldZ) * newZ;
    state.view.zoom = newZ;
    renderBlueprint();
  }, { passive: false });

  // Zoom HUD buttons
  $('btn-zoom-in').addEventListener('click', () => { state.view.zoom = Math.min(48, state.view.zoom * 1.25); renderBlueprint(); });
  $('btn-zoom-out').addEventListener('click', () => { state.view.zoom = Math.max(3.5, state.view.zoom / 1.25); renderBlueprint(); });
  $('btn-zoom-fit').addEventListener('click', () => { fitBlueprintView(); renderBlueprint(); });

  // Keyboard shortcuts
  window.addEventListener('keydown', (e) => {
    if (e.target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(e.target.tagName)) return;
    if (e.code === 'Space') { spaceHeld = true; return; }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
      e.preventDefault();
      performUndo();
      return;
    }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
      e.preventDefault();
      saveEditsToDisk();
      return;
    }
    if (state.activeTab !== 'blueprint') return;
    const keyMap = {
      v: 'inspect', p: 'pin', '1': 'solid', '2': 'air', '3': 'platform',
      '4': 'slope', '5': 'beam', '6': 'light_sun', '7': 'light_shadow', h: 'pan',
    };
    const mapped = keyMap[e.key.toLowerCase()];
    if (mapped) setTool(mapped);
  });
  window.addEventListener('keyup', (e) => {
    if (e.code === 'Space') spaceHeld = false;
  });

  // Tab 2 Palette Controls
  $('pal-screen-select').addEventListener('change', async (e) => {
    state.palSettings.screenFile = e.target.value || null;
    await ensurePaletteStudioLoaded();
  });
  $('pal-primary-select').addEventListener('change', (e) => {
    state.palSettings.primary = Number(e.target.value);
    $('pal-primary-label').textContent = String(state.palSettings.primary);
    schedulePaletteComposite();
  });
  $('pal-fade-select').addEventListener('change', (e) => {
    state.palSettings.fade = e.target.value === '' ? null : Number(e.target.value);
    $('pal-fade-label').textContent = state.palSettings.fade === null ? 'None' : String(state.palSettings.fade);
    schedulePaletteComposite();
  });
  $('pal-fade-slider').addEventListener('input', (e) => {
    state.palSettings.fadeStrength = Number(e.target.value);
    $('pal-fade-val').textContent = `${state.palSettings.fadeStrength}%`;
    schedulePaletteComposite();
  });
  $('pal-eca-select').addEventListener('change', (e) => {
    state.palSettings.ecA = Number(e.target.value);
    schedulePaletteComposite();
  });
  $('pal-ecb-select').addEventListener('change', (e) => {
    state.palSettings.ecB = Number(e.target.value);
    schedulePaletteComposite();
  });
  $('pal-dark-slider').addEventListener('input', (e) => {
    state.palSettings.darkness = Number(e.target.value);
    $('pal-dark-val').textContent = `${state.palSettings.darkness}%`;
    schedulePaletteComposite();
  });
  document.querySelectorAll('#dark-presets .seg-btn').forEach((b) => {
    b.addEventListener('click', () => {
      const v = Number(b.dataset.dark);
      state.palSettings.darkness = v;
      $('pal-dark-slider').value = String(v);
      $('pal-dark-val').textContent = `${v}%`;
      document.querySelectorAll('#dark-presets .seg-btn').forEach((x) => x.classList.toggle('active', x === b));
      schedulePaletteComposite();
    });
  });
  $('pal-fog-slider').addEventListener('input', (e) => {
    const v = Number(e.target.value);
    state.palSettings.fogBoost = v / 100;
    $('pal-fog-val').textContent = `${v}%`;
    schedulePaletteComposite();
  });

  // Tab 2 Before/After controls & draggable divider
  document.querySelectorAll('#compare-mode-seg .seg-btn').forEach((b) => {
    b.addEventListener('click', () => {
      const m = b.dataset.mode;
      state.palSettings.compareMode = m;
      if (m === 'raw' || m === 'blueprint') {
        state.palSettings.leftSrc = m;
        $('compare-left-src').value = m;
        renderBeforeCanvas();
      }
      document.querySelectorAll('#compare-mode-seg .seg-btn').forEach((x) => x.classList.toggle('active', x === b));
      updateCompareClip();
    });
  });
  $('compare-left-src').addEventListener('change', (e) => {
    state.palSettings.leftSrc = e.target.value;
    renderBeforeCanvas();
  });
  $('compare-pos-slider').addEventListener('input', (e) => {
    state.palSettings.splitPct = Number(e.target.value);
    $('compare-pos-val').textContent = `${state.palSettings.splitPct}%`;
    updateCompareClip();
  });

  const divider = $('compare-divider');
  let draggingSplit = false;
  divider.addEventListener('pointerdown', (e) => {
    draggingSplit = true;
    divider.setPointerCapture(e.pointerId);
  });
  divider.addEventListener('pointermove', (e) => {
    if (!draggingSplit) return;
    const frame = $('compare-frame').getBoundingClientRect();
    const pct = Math.max(0, Math.min(100, Math.round(((e.clientX - frame.left) / frame.width) * 100)));
    state.palSettings.splitPct = pct;
    $('compare-pos-slider').value = String(pct);
    $('compare-pos-val').textContent = `${pct}%`;
    updateCompareClip();
  });
  divider.addEventListener('pointerup', () => { draggingSplit = false; });

  // Tab 3 controls
  document.querySelectorAll('#pin-filter-seg .seg-btn').forEach((b) => {
    b.addEventListener('click', () => {
      state.pinFilter = b.dataset.filter;
      document.querySelectorAll('#pin-filter-seg .seg-btn').forEach((x) => x.classList.toggle('active', x === b));
      renderTab3Pins();
    });
  });

  // UAT add/reset
  $('btn-uat-add').addEventListener('click', async () => {
    const title = window.prompt('New UAT check title:');
    if (!title || !title.trim()) return;
    try {
      const res = await apiPost('/api/uat', { action: 'add', title: title.trim(), category: 'Custom' });
      state.data.uat = res.uat;
      renderTab3Uat();
    } catch (err) {
      toast(`Failed to add UAT item: ${err.message}`, 'err');
    }
  });
  $('btn-uat-reset').addEventListener('click', async () => {
    if (!window.confirm('Reset all UAT checklist items to pending?')) return;
    try {
      const res = await apiPost('/api/uat', { action: 'reset' });
      state.data.uat = res.uat;
      renderTab3Uat();
      toast('UAT checklist reset.', 'info');
    } catch (err) {
      toast(`Failed to reset UAT: ${err.message}`, 'err');
    }
  });

  window.addEventListener('resize', () => {
    renderBlueprint();
    if (state.activeTab === 'palette') fitCompareFrame();
  });
}

// ============================================================================
// Boot
// ============================================================================

wireEvents();
loadInitialState();
