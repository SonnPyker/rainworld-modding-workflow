import {
  LAYER_COUNT,
  CAMERA_SIZE,
  GEO_TYPE,
  GEO_NAMES,
  OBJECT_TYPE,
  OBJECT_NAMES,
  EFFECT_LAYER_MODES,
  PLANT_COLOR_MODES,
  parseGeoType,
  parseObjectType,
  normalizeLayer,
} from './constants.js';
import { computeRoomNodes } from './nodes.js';
import { applyLightMapOperations } from './lightmap.js';
import { applySculptOperations } from './sculpt.js';

export function createCell(geo = GEO_TYPE.AIR) {
  return {
    geo,
    objects: new Set(),
    material: null, // string name or null
    tileHead: null, // { name, group?, sub?, chainEnd?: [x,y]|null }
    tileBody: null, // { rootX, rootY, rootLayer } (0-based)
  };
}

export function createCamera(x = 1, y = 1, corners = null) {
  return {
    x: Number(x),
    y: Number(y),
    corners: corners
      ? corners.map((c) => ({ angleDeg: Number(c.angleDeg || 0), offset: Number(c.offset || 0) }))
      : [
          { angleDeg: 0, offset: 0 },
          { angleDeg: 0, offset: 0 },
          { angleDeg: 0, offset: 0 },
          { angleDeg: 0, offset: 0 },
        ],
  };
}

export class Level {
  constructor({
    name = 'untitled',
    width = 72,
    height = 43,
    bufferTiles = { left: 12, top: 3, right: 12, bot: 5 },
    defaultMaterial = 'Concrete',
    tileSeed = 100,
    defaultMedium = false,
    hasSunlight = true,
    hasWater = false,
    waterLevel = -1,
    isWaterInFront = true,
    lightAngle = 180,
    lightDistance = 1,
    workLayer = 1,
  } = {}) {
    if (width < 1 || height < 1 || width > 1000 || height > 1000) {
      throw new Error(`Invalid level dimensions: ${width}x${height}`);
    }
    this.name = name;
    this.width = Math.trunc(width);
    this.height = Math.trunc(height);
    this.bufferTiles = {
      left: Math.max(0, Math.trunc(bufferTiles.left ?? 12)),
      top: Math.max(0, Math.trunc(bufferTiles.top ?? 3)),
      right: Math.max(0, Math.trunc(bufferTiles.right ?? 12)),
      bot: Math.max(0, Math.trunc(bufferTiles.bot ?? 5)),
    };
    this.defaultMaterial = defaultMaterial;
    this.tileSeed = Math.max(0, Math.min(400, Math.trunc(tileSeed)));
    this.defaultMedium = Boolean(defaultMedium);
    this.hasSunlight = Boolean(hasSunlight);
    this.hasWater = Boolean(hasWater);
    this.waterLevel = this.hasWater ? Math.max(0, Math.trunc(waterLevel >= 0 ? waterLevel : Math.floor(height / 2))) : -1;
    this.isWaterInFront = Boolean(isWaterInFront);
    this.lightAngle = Number(lightAngle);
    this.lightDistance = Number(lightDistance);
    this.workLayer = Math.max(1, Math.min(3, Math.trunc(workLayer)));

    this.layers = Array.from({ length: LAYER_COUNT }, () =>
      Array.from({ length: this.width }, () =>
        Array.from({ length: this.height }, () => createCell(GEO_TYPE.AIR))
      )
    );

    this.cameras = [];
    this.effects = [];
    this.props = [];
    this.lightMapPng = null; // Buffer or null
    this.diagnostics = {
      unknownMaterials: [],
      unknownTiles: [],
      unknownProps: [],
      unknownEffects: [],
    };
  }

  static createDefault({
    name = 'new_room',
    width = 72,
    height = 43,
    preset = 'solid', // 'solid' (Rained default: L1/L2 solid, L3 air) | 'empty_box' (carved playable room) | 'air'
    defaultMaterial = 'Concrete',
    bufferTiles = null,
    tileSeed = 100,
    hasSunlight = true,
    autoCameras = true,
  } = {}) {
    const bt = bufferTiles ?? {
      left: width >= 30 ? 12 : 2,
      top: height >= 16 ? 3 : 2,
      right: width >= 30 ? 12 : 2,
      bot: height >= 16 ? 5 : 2,
    };
    const level = new Level({
      name,
      width,
      height,
      bufferTiles: bt,
      defaultMaterial,
      tileSeed,
      hasSunlight,
    });

    if (preset === 'solid' || preset === 'empty_box') {
      for (let l = 0; l < 2; l++) {
        for (let x = 0; x < level.width; x++) {
          for (let y = 0; y < level.height; y++) {
            level.layers[l][x][y].geo = GEO_TYPE.SOLID;
          }
        }
      }
    }

    if (preset === 'empty_box') {
      const x1 = Math.min(level.width - 2, bt.left + 2);
      const y1 = Math.min(level.height - 2, bt.top + 2);
      const x2 = Math.max(x1, level.width - bt.right - 3);
      const y2 = Math.max(y1, level.height - bt.bot - 3);
      level.carveRect(x1, y1, x2, y2, [1]);
    }

    if (autoCameras) {
      level.autoTileCameras();
    } else {
      level.cameras.push(createCamera(1, 1));
    }

    return level;
  }

  isInBounds(x, y) {
    return x >= 0 && y >= 0 && x < this.width && y < this.height;
  }

  isInBorder(x, y) {
    return (
      x >= this.bufferTiles.left &&
      y >= this.bufferTiles.top &&
      x < this.width - this.bufferTiles.right &&
      y < this.height - this.bufferTiles.bot
    );
  }

  getCell(layer1Based, x, y) {
    const l = normalizeLayer(layer1Based);
    if (!this.isInBounds(x, y)) throw new Error(`Coordinate (${x}, ${y}) is out of bounds (${this.width}x${this.height})`);
    return this.layers[l][x][y];
  }

  setCell({ x, y, layer = 1, geo, addObjects, removeObjects, setObjects, material }) {
    const cell = this.getCell(layer, Math.trunc(x), Math.trunc(y));
    if (geo !== undefined && geo !== null) {
      cell.geo = parseGeoType(geo);
    }
    if (Array.isArray(setObjects)) {
      cell.objects.clear();
      for (const obj of setObjects) cell.objects.add(parseObjectType(obj));
    }
    if (Array.isArray(addObjects)) {
      for (const obj of addObjects) cell.objects.add(parseObjectType(obj));
    }
    if (Array.isArray(removeObjects)) {
      for (const obj of removeObjects) cell.objects.delete(parseObjectType(obj));
    }
    if (material !== undefined) {
      cell.material = material === null || material === '' ? null : String(material);
    }
    return cell;
  }

  fillRect(x1, y1, x2, y2, { layers = [1], geo = GEO_TYPE.SOLID, addObjects, removeObjects, material, hollow = false } = {}) {
    const minX = Math.max(0, Math.min(Math.trunc(x1), Math.trunc(x2)));
    const maxX = Math.min(this.width - 1, Math.max(Math.trunc(x1), Math.trunc(x2)));
    const minY = Math.max(0, Math.min(Math.trunc(y1), Math.trunc(y2)));
    const maxY = Math.min(this.height - 1, Math.max(Math.trunc(y1), Math.trunc(y2)));
    const parsedGeo = geo !== undefined && geo !== null ? parseGeoType(geo) : undefined;
    const layerList = Array.isArray(layers) ? layers : [layers];
    let count = 0;

    for (const l of layerList) {
      const li = normalizeLayer(l);
      for (let x = minX; x <= maxX; x++) {
        for (let y = minY; y <= maxY; y++) {
          if (hollow && x > minX && x < maxX && y > minY && y < maxY) continue;
          const cell = this.layers[li][x][y];
          if (parsedGeo !== undefined) cell.geo = parsedGeo;
          if (Array.isArray(addObjects)) {
            for (const o of addObjects) cell.objects.add(parseObjectType(o));
          }
          if (Array.isArray(removeObjects)) {
            for (const o of removeObjects) cell.objects.delete(parseObjectType(o));
          }
          if (material !== undefined) {
            cell.material = material === null || material === '' ? null : String(material);
          }
          count++;
        }
      }
    }
    return count;
  }

  carveRect(x1, y1, x2, y2, layers = [1]) {
    return this.fillRect(x1, y1, x2, y2, { layers, geo: GEO_TYPE.AIR });
  }

  addBeam({ x1, y1, x2, y2, layer = 1 }) {
    const lx1 = Math.trunc(x1);
    const ly1 = Math.trunc(y1);
    const lx2 = Math.trunc(x2);
    const ly2 = Math.trunc(y2);
    if (lx1 !== lx2 && ly1 !== ly2) {
      throw new Error('Beam must be strictly horizontal (y1 == y2) or vertical (x1 == x2)');
    }
    const obj = ly1 === ly2 ? OBJECT_TYPE.HORIZONTAL_BEAM : OBJECT_TYPE.VERTICAL_BEAM;
    return this.fillRect(lx1, ly1, lx2, ly2, { layers: [layer], geo: null, addObjects: [obj] });
  }

  /**
   * High-level shortcut builder: creates a guaranteed-valid Rain World shortcut entrance + orthogonal pipe path + endpoint.
   * openSide: 'left' | 'right' | 'up' | 'down' — direction facing INTO the playable air room.
   */
  buildShortcut({
    entranceX,
    entranceY,
    openSide = 'right',
    endpointType = 'entrance', // 'entrance' | 'creature_den' | 'scavenger_hole' | 'whack_a_mole_hole' | 'shortcut_entrance'
    length = 4,
    pathPoints = null, // optional custom orthogonal waypoints [[x,y], ...] starting after entrance
    openWithPlatform = false,
  }) {
    const dirMap = {
      left: [-1, 0],
      right: [1, 0],
      up: [0, -1],
      down: [0, 1],
    };
    const openDir = dirMap[String(openSide).toLowerCase()];
    if (!openDir) throw new Error(`Invalid openSide '${openSide}'. Expected left, right, up, or down`);

    const ex = Math.trunc(entranceX);
    const ey = Math.trunc(entranceY);
    const [odx, ody] = openDir;
    const [pdx, pdy] = [-odx, -ody];

    if (!this.isInBorder(ex, ey)) {
      throw new Error(`Shortcut entrance (${ex}, ${ey}) must be inside playable border`);
    }

    // Build 3x3 solid frame around entrance
    for (let dx = -1; dx <= 1; dx++) {
      for (let dy = -1; dy <= 1; dy++) {
        if (this.isInBounds(ex + dx, ey + dy)) {
          this.layers[0][ex + dx][ey + dy].geo = GEO_TYPE.SOLID;
        }
      }
    }

    // Set opening cell & entrance cell
    const openX = ex + odx;
    const openY = ey + ody;
    if (!this.isInBounds(openX, openY)) throw new Error('Shortcut opening is out of bounds');
    this.layers[0][openX][openY].geo = openWithPlatform ? GEO_TYPE.PLATFORM : GEO_TYPE.AIR;
    this.layers[0][ex][ey].geo = GEO_TYPE.SHORTCUT_ENTRANCE;

    // Generate orthogonal path cells
    const cells = [];
    if (Array.isArray(pathPoints) && pathPoints.length > 0) {
      let cx = ex + pdx;
      let cy = ey + pdy;
      cells.push([cx, cy]);
      for (const pt of pathPoints) {
        const tx = Math.trunc(pt[0]);
        const ty = Math.trunc(pt[1]);
        while (cx !== tx) {
          cx += tx > cx ? 1 : -1;
          cells.push([cx, cy]);
        }
        while (cy !== ty) {
          cy += ty > cy ? 1 : -1;
          cells.push([cx, cy]);
        }
      }
    } else {
      const steps = Math.max(1, Math.trunc(length));
      for (let i = 1; i <= steps; i++) {
        cells.push([ex + pdx * i, ey + pdy * i]);
      }
    }

    for (let i = 0; i < cells.length; i++) {
      const [px, py] = cells[i];
      if (!this.isInBorder(px, py)) {
        throw new Error(`Shortcut path cell (${px}, ${py}) exits playable border`);
      }
      const cell = this.layers[0][px][py];
      cell.geo = GEO_TYPE.SOLID;
      if (i < cells.length - 1) {
        cell.objects.add(OBJECT_TYPE.SHORTCUT);
      } else {
        const endKind = String(endpointType).toLowerCase();
        if (endKind === 'shortcut_entrance') {
          cell.geo = GEO_TYPE.SHORTCUT_ENTRANCE;
        } else {
          cell.objects.add(parseObjectType(endpointType));
        }
      }
    }

    return {
      entrance: [ex, ey],
      opening: [openX, openY],
      endpoint: cells[cells.length - 1],
      endpointType,
      pathLength: cells.length,
    };
  }

  placeTile({ tileName, x, y, layer = 1, mode = 'normal', chainEnd = null, catalog }) {
    if (!catalog) throw new Error('Catalog is required to place tiles');
    const tile = catalog.tiles.getByName(tileName);
    if (!tile) throw new Error(`Unknown tile '${tileName}'`);

    const li = normalizeLayer(layer);
    const rootX = Math.trunc(x);
    const rootY = Math.trunc(y);
    if (!this.isInBounds(rootX, rootY)) {
      return { status: 'out_of_bounds', placed: false };
    }

    const tileLeft = rootX - tile.centerX;
    const tileTop = rootY - tile.centerY;
    const force = mode === 'force' || mode === 'geometry';

    // Validate placement matching TilePlacement.cs
    for (let tx = 0; tx < tile.width; tx++) {
      for (let ty = 0; ty < tile.height; ty++) {
        const gx = tileLeft + tx;
        const gy = tileTop + ty;
        const spec1 = tile.requirements[tx][ty];
        const spec2 = tile.requirements2[tx][ty];
        const isHead = tx === tile.centerX && ty === tile.centerY;

        if (this.isInBounds(gx, gy)) {
          const cell1 = this.layers[li][gx][gy];
          if (spec1 >= 0 && cell1.tileHead !== null) {
            return { status: 'overlap', placed: false, reason: `Tile head overlap at (${gx},${gy}) layer ${layer}` };
          }
          if ((isHead || spec1 >= 0) && !force && (cell1.tileHead || cell1.tileBody)) {
            return { status: 'overlap', placed: false, reason: `Tile overlap at (${gx},${gy}) layer ${layer}` };
          }
          if (li < 2 && spec2 >= 0 && !force) {
            const cell2 = this.layers[li + 1][gx][gy];
            if (cell2.tileHead || cell2.tileBody) {
              return { status: 'overlap', placed: false, reason: `Tile overlap on layer ${layer + 1} at (${gx},${gy})` };
            }
          }
        }

        if (!force) {
          const cx = Math.max(0, Math.min(this.width - 1, gx));
          const cy = Math.max(0, Math.min(this.height - 1, gy));
          if (spec1 >= 0 && this.layers[li][cx][cy].geo !== spec1) {
            return {
              status: 'geometry',
              placed: false,
              reason: `Geometry mismatch at (${gx},${gy}) layer ${layer}: expected ${GEO_NAMES[spec1] ?? spec1}, found ${GEO_NAMES[this.layers[li][cx][cy].geo]}`,
            };
          }
          if (li < 2 && spec2 >= 0 && this.layers[li + 1][cx][cy].geo !== spec2) {
            return {
              status: 'geometry',
              placed: false,
              reason: `Geometry mismatch at (${gx},${gy}) layer ${layer + 1}: expected ${GEO_NAMES[spec2] ?? spec2}`,
            };
          }
        }
      }
    }

    // Stamp tile bodies & optional geometry
    const stampGeo = mode === 'geometry';
    for (let tx = 0; tx < tile.width; tx++) {
      for (let ty = 0; ty < tile.height; ty++) {
        const gx = tileLeft + tx;
        const gy = tileTop + ty;
        if (!this.isInBounds(gx, gy)) continue;

        const spec1 = tile.requirements[tx][ty];
        const spec2 = tile.requirements2[tx][ty];

        if (stampGeo) {
          if (spec1 >= 0) this.layers[li][gx][gy].geo = spec1;
          if (li < 2 && spec2 >= 0) this.layers[li + 1][gx][gy].geo = spec2;
        }

        if (spec1 >= 0) {
          this.layers[li][gx][gy].tileBody = { rootX, rootY, rootLayer: li };
        }
        if (li < 2 && spec2 >= 0) {
          this.layers[li + 1][gx][gy].tileBody = { rootX, rootY, rootLayer: li };
        }
      }
    }

    const headCell = this.layers[li][rootX][rootY];
    headCell.tileHead = {
      name: tile.name,
      chainEnd: Array.isArray(chainEnd) && chainEnd.length === 2 ? [Math.trunc(chainEnd[0]), Math.trunc(chainEnd[1])] : null,
    };

    return { status: 'success', placed: true, tile: tile.name, root: [rootX, rootY], layer };
  }

  removeTile({ x, y, layer = 1, removeGeometry = false, catalog = null }) {
    const li = normalizeLayer(layer);
    const gx = Math.trunc(x);
    const gy = Math.trunc(y);
    if (!this.isInBounds(gx, gy)) return { removed: false, reason: 'Out of bounds' };

    const cell = this.layers[li][gx][gy];
    let rootX = gx;
    let rootY = gy;
    let rootL = li;

    if (!cell.tileHead) {
      if (cell.tileBody) {
        rootX = cell.tileBody.rootX;
        rootY = cell.tileBody.rootY;
        rootL = cell.tileBody.rootLayer;
      } else {
        return { removed: false, reason: 'No tile at position' };
      }
    }

    if (!this.isInBounds(rootX, rootY) || rootL < 0 || rootL > 2) {
      cell.tileBody = null;
      return { removed: true, detached: true };
    }

    const headCell = this.layers[rootL][rootX][rootY];
    const tileName = headCell.tileHead?.name;
    headCell.tileHead = null;
    headCell.tileBody = null;

    // Clear all tileBody pointers referencing (rootX, rootY, rootL)
    let clearedBodies = 0;
    for (let l = 0; l < LAYER_COUNT; l++) {
      for (let cx = 0; cx < this.width; cx++) {
        for (let cy = 0; cy < this.height; cy++) {
          const c = this.layers[l][cx][cy];
          if (c.tileBody && c.tileBody.rootX === rootX && c.tileBody.rootY === rootY && c.tileBody.rootLayer === rootL) {
            c.tileBody = null;
            if (removeGeometry) c.geo = GEO_TYPE.AIR;
            clearedBodies++;
          }
        }
      }
    }

    return { removed: true, tile: tileName || null, root: [rootX, rootY], layer: rootL + 1, clearedBodies };
  }

  addProp({
    name,
    x,
    y,
    width,
    height,
    rotationDeg = 0,
    quad = null,
    depthOffset = 0,
    renderOrder = 0,
    seed = 500,
    renderTime = 'preEffects',
    customDepth = null,
    customColor = null,
    variation = 1,
    applyColor = false,
    rope = null,
    fezTree = null,
    mosaicPlant = null,
    catalog = null,
  }) {
    const propDef = catalog?.props?.getByName(name) ?? null;
    const canonicalName = propDef ? propDef.name : String(name);
    const w = Number(width ?? propDef?.width ?? 4);
    const h = Number(height ?? propDef?.height ?? 4);

    let quadPoints;
    if (Array.isArray(quad) && quad.length === 4) {
      quadPoints = quad.map((pt) => (Array.isArray(pt) ? { x: Number(pt[0]), y: Number(pt[1]) } : { x: Number(pt.x), y: Number(pt.y) }));
    } else {
      const cx = Number(x ?? 0);
      const cy = Number(y ?? 0);
      const rad = (Number(rotationDeg) * Math.PI) / 180;
      const cos = Math.cos(rad);
      const sin = Math.sin(rad);
      const hw = w / 2;
      const hh = h / 2;
      const corners = [
        [-hw, -hh],
        [hw, -hh],
        [hw, hh],
        [-hw, hh],
      ];
      quadPoints = corners.map(([lx, ly]) => ({
        x: cx + lx * cos - ly * sin,
        y: cy + lx * sin + ly * cos,
      }));
    }

    let ropeData = rope;
    if (!ropeData && propDef?.type === 'rope') {
      // Build default straight segment points between left-mid and right-mid of quad
      const pA = { x: (quadPoints[0].x + quadPoints[3].x) / 2, y: (quadPoints[0].y + quadPoints[3].y) / 2 };
      const pB = { x: (quadPoints[1].x + quadPoints[2].x) / 2, y: (quadPoints[1].y + quadPoints[2].y) / 2 };
      const segLenCells = Math.max(0.25, (propDef.rope?.segmentLength ?? 10) / 20);
      const dist = Math.hypot(pB.x - pA.x, pB.y - pA.y);
      const count = Math.max(2, Math.min(200, Math.round(dist / segLenCells) + 1));
      const points = [];
      for (let i = 0; i < count; i++) {
        const t = count === 1 ? 0 : i / (count - 1);
        points.push({
          x: pA.x + (pB.x - pA.x) * t,
          y: pA.y + (pB.y - pA.y) * t,
        });
      }
      ropeData = { releaseMode: 'none', thickness: 2, points };
    }

    let fezTreeData = fezTree;
    if (!fezTreeData && propDef?.type === 'fezTree') {
      const cx = (quadPoints[0].x + quadPoints[1].x + quadPoints[2].x + quadPoints[3].x) / 4;
      const bottomY = (quadPoints[2].y + quadPoints[3].y) / 2;
      fezTreeData = {
        trunkPos: { x: cx, y: bottomY + 4 },
        trunkAngleDeg: 0,
        leafDensity: 1,
        effectColor: 0,
      };
    }

    let mosaicData = mosaicPlant;
    if (!mosaicData && propDef?.type === 'mosaicPlant') {
      mosaicData = {
        effectColor: 'Color2',
        colorIntensity: 'Medium',
        hasFlowers: false,
        flowerColor: 'Color1',
      };
    }

    const prop = {
      name: canonicalName,
      categoryIndex: propDef ? propDef.categoryIndex : 0,
      propIndex: propDef ? propDef.propIndex : 0,
      depthOffset: Math.max(0, Math.min(29, Math.trunc(depthOffset))),
      quad: quadPoints,
      renderOrder: Math.trunc(renderOrder),
      seed: Math.max(0, Math.min(1000, Math.trunc(seed))),
      renderTime: renderTime === 'postEffects' ? 'postEffects' : 'preEffects',
      customDepth: customDepth !== null && customDepth !== undefined ? Math.max(1, Math.trunc(customDepth)) : null,
      customColor: customColor !== null && customColor !== undefined ? Math.trunc(customColor) : null,
      variation: Math.max(1, Math.trunc(variation)),
      applyColor: Boolean(applyColor),
      rope: ropeData,
      fezTree: fezTreeData,
      mosaicPlant: mosaicData,
    };

    this.props.push(prop);
    return { index: this.props.length - 1, prop };
  }

  updateProp(index, patch = {}) {
    const idx = Math.trunc(index);
    const prop = this.props[idx];
    if (!prop) throw new Error(`Prop index ${idx} not found`);
    if (patch.depthOffset !== undefined) prop.depthOffset = Math.max(0, Math.min(29, Math.trunc(patch.depthOffset)));
    if (patch.renderOrder !== undefined) prop.renderOrder = Math.trunc(patch.renderOrder);
    if (patch.seed !== undefined) prop.seed = Math.max(0, Math.min(1000, Math.trunc(patch.seed)));
    if (patch.renderTime !== undefined) prop.renderTime = patch.renderTime === 'postEffects' ? 'postEffects' : 'preEffects';
    if (patch.variation !== undefined) prop.variation = Math.max(1, Math.trunc(patch.variation));
    if (patch.applyColor !== undefined) prop.applyColor = Boolean(patch.applyColor);
    if (patch.customDepth !== undefined) {
      prop.customDepth = patch.customDepth === null ? null : Math.max(1, Math.trunc(patch.customDepth));
    }
    if (patch.customColor !== undefined) {
      prop.customColor = patch.customColor === null ? null : Math.trunc(patch.customColor);
    }
    if (Array.isArray(patch.quad) && patch.quad.length === 4) {
      prop.quad = patch.quad.map((p) => (Array.isArray(p) ? { x: Number(p[0]), y: Number(p[1]) } : { x: Number(p.x), y: Number(p.y) }));
    }
    if (patch.rope !== undefined) prop.rope = patch.rope;
    if (patch.fezTree !== undefined) prop.fezTree = patch.fezTree;
    if (patch.mosaicPlant !== undefined) prop.mosaicPlant = patch.mosaicPlant;
    return { index: idx, prop };
  }

  removeProp(index) {
    const idx = Math.trunc(index);
    if (idx < 0 || idx >= this.props.length) return { removed: false };
    const [removed] = this.props.splice(idx, 1);
    return { removed: true, prop: removed };
  }

  addEffect({ name, fillValue = null, layer = null, is3D = false, plantColor = null, affectGradientsAndDecals = null, requireInBounds = false, seed = 250, customOptions = null, catalog = null }) {
    const effDef = catalog?.effects?.getByName(name) ?? null;
    const canonicalName = effDef ? effDef.name : String(name);
    const defaultFill = fillValue !== null && fillValue !== undefined ? Number(fillValue) : (effDef?.fillWith ?? 0);

    const matrix = Array.from({ length: this.width }, () =>
      Array.from({ length: this.height }, () => Math.max(0, Math.min(100, defaultFill)))
    );

    const resolvedCustom = [];
    if (effDef?.customConfigs?.length) {
      for (const cfg of effDef.customConfigs) {
        const override = customOptions && cfg.name in customOptions ? customOptions[cfg.name] : undefined;
        resolvedCustom.push({
          name: cfg.name,
          kind: cfg.kind,
          options: cfg.options ?? [],
          value: override !== undefined ? override : cfg.default,
        });
      }
    }

    const effect = {
      name: canonicalName,
      type: effDef ? effDef.type : 'nn',
      crossScreen: effDef ? effDef.crossScreen : false,
      repeats: effDef ? effDef.repeats : 0,
      affectOpenAreas: effDef ? effDef.affectOpenAreas : 0,
      useLayers: effDef ? effDef.useLayers : true,
      use3D: effDef ? effDef.use3D : false,
      usePlantColors: effDef ? effDef.usePlantColors : false,
      useDecalAffect: effDef ? effDef.useDecalAffect : false,
      optionalInBounds: effDef ? effDef.optionalInBounds : false,
      layer: layer ?? effDef?.defaultLayer ?? 'All',
      is3D: Boolean(is3D),
      plantColor: plantColor ?? effDef?.defaultPlantColor ?? 'Color2',
      affectGradientsAndDecals: affectGradientsAndDecals !== null && affectGradientsAndDecals !== undefined
        ? Boolean(affectGradientsAndDecals)
        : (effDef?.decalAffectDefault ?? false),
      requireInBounds: Boolean(requireInBounds),
      seed: Math.max(0, Math.min(500, Math.trunc(seed))),
      customOptions: resolvedCustom,
      matrix,
    };

    this.effects.push(effect);
    return { index: this.effects.length - 1, effect };
  }

  paintEffectRect(effectIndex, x1, y1, x2, y2, value = 100) {
    const idx = Math.trunc(effectIndex);
    const eff = this.effects[idx];
    if (!eff) throw new Error(`Effect index ${idx} not found`);
    const v = Math.max(0, Math.min(100, Number(value)));
    const minX = Math.max(0, Math.min(Math.trunc(x1), Math.trunc(x2)));
    const maxX = Math.min(this.width - 1, Math.max(Math.trunc(x1), Math.trunc(x2)));
    const minY = Math.max(0, Math.min(Math.trunc(y1), Math.trunc(y2)));
    const maxY = Math.min(this.height - 1, Math.max(Math.trunc(y1), Math.trunc(y2)));
    let count = 0;
    for (let x = minX; x <= maxX; x++) {
      for (let y = minY; y <= maxY; y++) {
        eff.matrix[x][y] = v;
        count++;
      }
    }
    return count;
  }

  paintEffectCells(effectIndex, cells = []) {
    const idx = Math.trunc(effectIndex);
    const eff = this.effects[idx];
    if (!eff) throw new Error(`Effect index ${idx} not found`);
    let count = 0;
    for (const entry of cells) {
      const x = Math.trunc(Array.isArray(entry) ? entry[0] : entry.x);
      const y = Math.trunc(Array.isArray(entry) ? entry[1] : entry.y);
      const rawVal = Array.isArray(entry) ? entry[2] : entry.value;
      if (!this.isInBounds(x, y)) continue;
      eff.matrix[x][y] = Math.max(0, Math.min(100, Number(rawVal) || 0));
      count++;
    }
    return count;
  }

  updateEffect(index, patch = {}) {
    const idx = Math.trunc(index);
    const eff = this.effects[idx];
    if (!eff) throw new Error(`Effect index ${idx} not found`);
    if (patch.layer !== undefined) eff.layer = String(patch.layer);
    if (patch.is3D !== undefined) eff.is3D = Boolean(patch.is3D);
    if (patch.plantColor !== undefined) eff.plantColor = String(patch.plantColor);
    if (patch.affectGradientsAndDecals !== undefined) eff.affectGradientsAndDecals = Boolean(patch.affectGradientsAndDecals);
    if (patch.requireInBounds !== undefined) eff.requireInBounds = Boolean(patch.requireInBounds);
    if (patch.seed !== undefined) eff.seed = Math.max(0, Math.min(500, Math.trunc(patch.seed)));
    if (patch.customOptions && typeof patch.customOptions === 'object' && Array.isArray(eff.customOptions)) {
      for (const opt of eff.customOptions) {
        if (opt.name in patch.customOptions) {
          opt.value = patch.customOptions[opt.name];
        }
      }
    }
    return { index: idx, effect: eff };
  }

  removeEffect(index) {
    const idx = Math.trunc(index);
    if (idx < 0 || idx >= this.effects.length) return { removed: false };
    const [removed] = this.effects.splice(idx, 1);
    return { removed: true, name: removed.name };
  }

  addCamera(x = 1, y = 1, corners = null) {
    const cam = createCamera(x, y, corners);
    this.cameras.push(cam);
    return { index: this.cameras.length - 1, camera: cam };
  }

  moveCamera(index, x, y) {
    const idx = Math.trunc(index);
    if (!this.cameras[idx]) throw new Error(`Camera index ${idx} not found`);
    this.cameras[idx].x = Number(x);
    this.cameras[idx].y = Number(y);
    return this.cameras[idx];
  }

  removeCamera(index) {
    const idx = Math.trunc(index);
    if (idx < 0 || idx >= this.cameras.length) return { removed: false };
    this.cameras.splice(idx, 1);
    return { removed: true };
  }

  /**
   * Automatically tiles standard 70x40 Rain World cameras across the room with comfortable overlap.
   */
  autoTileCameras({ overlapX = 6, overlapY = 4 } = {}) {
    this.cameras = [];
    const camW = CAMERA_SIZE.width;
    const camH = CAMERA_SIZE.height;
    const stepX = Math.max(1, camW - overlapX);
    const stepY = Math.max(1, camH - overlapY);

    const xs = [];
    if (this.width <= camW + 2) {
      xs.push(Math.max(0, Math.floor((this.width - camW) / 2)));
    } else {
      for (let x = 1; x + camW < this.width; x += stepX) {
        xs.push(x);
      }
      const lastX = Math.max(1, this.width - camW - 1);
      if (xs.length === 0 || xs[xs.length - 1] < lastX) xs.push(lastX);
    }

    const ys = [];
    if (this.height <= camH + 3) {
      ys.push(Math.max(0, Math.floor((this.height - camH) / 2)));
    } else {
      for (let y = 1; y + camH < this.height; y += stepY) {
        ys.push(y);
      }
      const lastY = Math.max(1, this.height - camH - 1);
      if (ys.length === 0 || ys[ys.length - 1] < lastY) ys.push(lastY);
    }

    for (const y of ys) {
      for (const x of xs) {
        this.cameras.push(createCamera(x, y));
      }
    }
    return this.cameras;
  }

  setWater({ hasWater, waterLevel, isWaterInFront }) {
    if (hasWater !== undefined) this.hasWater = Boolean(hasWater);
    if (waterLevel !== undefined) {
      const wl = Math.trunc(Number(waterLevel));
      if (wl < 0) {
        this.hasWater = false;
        this.waterLevel = -1;
      } else {
        this.hasWater = true;
        this.waterLevel = wl;
      }
    }
    if (!this.hasWater) this.waterLevel = -1;
    else if (this.waterLevel < 0) this.waterLevel = Math.floor(this.height / 2);
    if (isWaterInFront !== undefined) this.isWaterInFront = Boolean(isWaterInFront);
  }

  setLight({ hasSunlight, lightAngle, lightDistance }) {
    if (hasSunlight !== undefined) this.hasSunlight = Boolean(hasSunlight);
    if (lightAngle !== undefined) this.lightAngle = Number(lightAngle);
    if (lightDistance !== undefined) this.lightDistance = Math.max(0, Math.min(10, Number(lightDistance)));
  }

  setProperties({ defaultMaterial, tileSeed, defaultMedium, bufferTiles }) {
    if (defaultMaterial !== undefined) this.defaultMaterial = String(defaultMaterial);
    if (tileSeed !== undefined) this.tileSeed = Math.max(0, Math.min(400, Math.trunc(tileSeed)));
    if (defaultMedium !== undefined) this.defaultMedium = Boolean(defaultMedium);
    if (bufferTiles) {
      if (bufferTiles.left !== undefined) this.bufferTiles.left = Math.max(0, Math.trunc(bufferTiles.left));
      if (bufferTiles.top !== undefined) this.bufferTiles.top = Math.max(0, Math.trunc(bufferTiles.top));
      if (bufferTiles.right !== undefined) this.bufferTiles.right = Math.max(0, Math.trunc(bufferTiles.right));
      if (bufferTiles.bot !== undefined) this.bufferTiles.bot = Math.max(0, Math.trunc(bufferTiles.bot));
    }
  }

  resize({ width, height, anchorX = -1, anchorY = -1 }) {
    const newW = Math.trunc(width);
    const newH = Math.trunc(height);
    if (newW < 1 || newH < 1 || newW > 1000 || newH > 1000) {
      throw new Error(`Invalid resize dimensions: ${newW}x${newH}`);
    }
    if (newW === this.width && newH === this.height) return { offsetX: 0, offsetY: 0 };

    const dstOriginX = Math.trunc((newW - this.width) * ((anchorX + 1) / 2));
    const dstOriginY = Math.trunc((newH - this.height) * ((anchorY + 1) / 2));

    const newLayers = Array.from({ length: LAYER_COUNT }, (_, l) =>
      Array.from({ length: newW }, (_, x) =>
        Array.from({ length: newH }, (_, y) => {
          const oldX = x - dstOriginX;
          const oldY = y - dstOriginY;
          if (this.isInBounds(oldX, oldY)) {
            const cell = this.layers[l][oldX][oldY];
            if (cell.tileBody) {
              const rx = cell.tileBody.rootX + dstOriginX;
              const ry = cell.tileBody.rootY + dstOriginY;
              if (rx < 0 || ry < 0 || rx >= newW || ry >= newH) {
                cell.tileBody = null;
              } else {
                cell.tileBody = { rootX: rx, rootY: ry, rootLayer: cell.tileBody.rootLayer };
              }
            }
            if (cell.tileHead?.chainEnd) {
              cell.tileHead.chainEnd = [
                cell.tileHead.chainEnd[0] + dstOriginX,
                cell.tileHead.chainEnd[1] + dstOriginY,
              ];
            }
            return cell;
          }
          return createCell(this.defaultMedium ? GEO_TYPE.SOLID : GEO_TYPE.AIR);
        })
      )
    );

    for (const eff of this.effects) {
      const oldM = eff.matrix;
      eff.matrix = Array.from({ length: newW }, (_, x) =>
        Array.from({ length: newH }, (_, y) => {
          const ox = x - dstOriginX;
          const oy = y - dstOriginY;
          return this.isInBounds(ox, oy) ? oldM[ox][oy] : 0;
        })
      );
    }

    for (const cam of this.cameras) {
      cam.x += dstOriginX;
      cam.y += dstOriginY;
    }

    for (const prop of this.props) {
      for (const pt of prop.quad) {
        pt.x += dstOriginX;
        pt.y += dstOriginY;
      }
      if (prop.rope?.points) {
        for (const pt of prop.rope.points) {
          pt.x += dstOriginX;
          pt.y += dstOriginY;
        }
      }
      if (prop.fezTree?.trunkPos) {
        prop.fezTree.trunkPos.x += dstOriginX;
        prop.fezTree.trunkPos.y += dstOriginY;
      }
    }

    this.layers = newLayers;
    this.width = newW;
    this.height = newH;
    this.lightMapPng = null; // regenerate on save to match new dimensions
    return { offsetX: dstOriginX, offsetY: dstOriginY };
  }

  /**
   * Executes a batch of editing operations atomically on this level instance.
   */
  applyBatch(operations, catalog = null) {
    if (!Array.isArray(operations)) throw new Error('operations must be an array');
    const results = [];

    for (let i = 0; i < operations.length; i++) {
      const op = operations[i];
      if (!op || typeof op !== 'object') throw new Error(`Batch op #${i} must be an object`);
      switch (op.op) {
        case 'set_cell':
          this.setCell(op);
          results.push({ index: i, op: op.op, ok: true });
          break;
        case 'fill_rect':
          results.push({ index: i, op: op.op, modifiedCells: this.fillRect(op.x1, op.y1, op.x2, op.y2, op) });
          break;
        case 'carve_rect':
          results.push({ index: i, op: op.op, modifiedCells: this.carveRect(op.x1, op.y1, op.x2, op.y2, op.layers ?? [1]) });
          break;
        case 'add_beam':
          results.push({ index: i, op: op.op, modifiedCells: this.addBeam(op) });
          break;
        case 'build_shortcut':
          results.push({ index: i, op: op.op, ...this.buildShortcut(op) });
          break;
        case 'place_tile':
          results.push({ index: i, op: op.op, ...this.placeTile({ ...op, catalog }) });
          break;
        case 'remove_tile':
          results.push({ index: i, op: op.op, ...this.removeTile({ ...op, catalog }) });
          break;
        case 'add_prop': {
          const added = this.addProp({ ...op, catalog });
          results.push({ index: i, op: op.op, propIndex: added.index, name: added.prop.name });
          break;
        }
        case 'update_prop': {
          const updated = this.updateProp(op.index, op);
          results.push({ index: i, op: op.op, propIndex: updated.index, name: updated.prop.name });
          break;
        }
        case 'remove_prop':
          results.push({ index: i, op: op.op, ...this.removeProp(op.index) });
          break;
        case 'add_effect': {
          const added = this.addEffect({ ...op, catalog });
          results.push({ index: i, op: op.op, effectIndex: added.index, name: added.effect.name });
          break;
        }
        case 'paint_effect_rect':
          results.push({ index: i, op: op.op, paintedCells: this.paintEffectRect(op.effectIndex, op.x1, op.y1, op.x2, op.y2, op.value) });
          break;
        case 'paint_effect_cells':
          results.push({ index: i, op: op.op, paintedCells: this.paintEffectCells(op.effectIndex, op.cells) });
          break;
        case 'update_effect': {
          const updated = this.updateEffect(op.effectIndex ?? op.index, op);
          results.push({ index: i, op: op.op, effectIndex: updated.index, name: updated.effect.name });
          break;
        }
        case 'remove_effect':
          results.push({ index: i, op: op.op, ...this.removeEffect(op.index) });
          break;
        case 'add_camera':
          results.push({ index: i, op: op.op, ...this.addCamera(op.x, op.y, op.corners) });
          break;
        case 'move_camera':
          results.push({ index: i, op: op.op, camera: this.moveCamera(op.index, op.x, op.y) });
          break;
        case 'remove_camera':
          results.push({ index: i, op: op.op, ...this.removeCamera(op.index) });
          break;
        case 'auto_tile_cameras':
          results.push({ index: i, op: op.op, cameraCount: this.autoTileCameras(op).length });
          break;
        case 'set_water':
          this.setWater(op);
          results.push({ index: i, op: op.op, ok: true });
          break;
        case 'set_light':
          this.setLight(op);
          results.push({ index: i, op: op.op, ok: true });
          break;
        case 'set_properties':
          this.setProperties(op);
          results.push({ index: i, op: op.op, ok: true });
          break;
        case 'resize':
          results.push({ index: i, op: op.op, ...this.resize(op) });
          break;
        case 'organic_terrain':
        case 'carve_arch':
        case 'build_pillar':
        case 'erode_edges':
        case 'backdrop_framing':
        case 'auto_dress_edges':
        case 'add_hanging_rope':
        case 'scatter_props': {
          const [scRes] = applySculptOperations(this, [op], catalog);
          results.push({ index: i, ...scRes });
          break;
        }
        case 'lightmap': {
          const lmRes = applyLightMapOperations(this, op.operations ?? []);
          results.push({ index: i, op: 'lightmap', ...lmRes });
          break;
        }
        default:
          throw new Error(`Unknown batch operation '${op.op}' at index ${i}`);
      }
    }

    return results;
  }

  inspect() {
    const layerStats = [0, 1, 2].map((l) => {
      const geoCounts = {};
      const objectCounts = {};
      let tileHeadCount = 0;
      let materialCellCount = 0;

      for (let x = 0; x < this.width; x++) {
        for (let y = 0; y < this.height; y++) {
          const cell = this.layers[l][x][y];
          const gName = GEO_NAMES[cell.geo] ?? String(cell.geo);
          geoCounts[gName] = (geoCounts[gName] || 0) + 1;
          for (const objId of cell.objects) {
            const oName = OBJECT_NAMES[objId] ?? String(objId);
            objectCounts[oName] = (objectCounts[oName] || 0) + 1;
          }
          if (cell.tileHead) tileHeadCount++;
          if (cell.material) materialCellCount++;
        }
      }
      return { layer: l + 1, geoCounts, objectCounts, tileHeadCount, materialCellCount };
    });

    const nodeReport = computeRoomNodes(this);

    return {
      format: 'rained_level',
      name: this.name,
      width: this.width,
      height: this.height,
      playableBounds: {
        xMin: this.bufferTiles.left,
        yMin: this.bufferTiles.top,
        xMax: this.width - this.bufferTiles.right - 1,
        yMax: this.height - this.bufferTiles.bot - 1,
        playableWidth: Math.max(0, this.width - this.bufferTiles.left - this.bufferTiles.right),
        playableHeight: Math.max(0, this.height - this.bufferTiles.top - this.bufferTiles.bot),
      },
      bufferTiles: { ...this.bufferTiles },
      defaultMaterial: this.defaultMaterial,
      tileSeed: this.tileSeed,
      defaultMedium: this.defaultMedium,
      light: {
        hasSunlight: this.hasSunlight,
        angleDeg: this.lightAngle,
        distance: this.lightDistance,
        hasLightMapPng: Boolean(this.lightMapPng),
      },
      water: {
        hasWater: this.hasWater,
        waterLevel: this.waterLevel,
        isWaterInFront: this.isWaterInFront,
      },
      cameras: this.cameras.map((c, idx) => ({ index: idx, x: c.x, y: c.y, width: CAMERA_SIZE.width, height: CAMERA_SIZE.height })),
      nodes: {
        total: nodeReport.nodes.length,
        exitCount: nodeReport.exits.length,
        denCount: nodeReport.dens.length,
        scavengerHoleCount: nodeReport.scavHoles.length,
        list: nodeReport.nodes,
      },
      counts: {
        cameras: this.cameras.length,
        tileHeads: layerStats.reduce((s, l) => s + l.tileHeadCount, 0),
        props: this.props.length,
        effects: this.effects.length,
      },
      layers: layerStats,
      effects: this.effects.map((e, i) => ({ index: i, name: e.name, type: e.type, layer: e.layer, seed: e.seed })),
      props: this.props.map((p, i) => ({
        index: i,
        name: p.name,
        depthOffset: p.depthOffset,
        renderOrder: p.renderOrder,
        renderTime: p.renderTime,
        quad: p.quad,
      })),
      diagnostics: this.diagnostics,
    };
  }
}
