import fs from 'node:fs';
import path from 'node:path';
import { parseLingo, propGet, propHas, isPropList, isPoint, asInt, asNum } from '../lingo/parser.js';
import { lingoFloat4, lingoNum, lingoPoint } from '../lingo/serializer.js';
import { createDefaultLightMapPng } from '../png.js';
import { readZipEntries, writeZipEntries } from '../rwlz.js';
import { GEO_TYPE, LAYER_COUNT, OBJECT_TYPE } from './constants.js';
import { Level, createCamera } from './model.js';

/**
 * Parses a Rained/Drizzle vanilla .txt level string into a Level model.
 */
export function parseLevelText(text, { name = 'untitled', catalog = null, lightMapPng = null } = {}) {
  // Split on \r\n, \r, or \n
  const rawLines = String(text).split(/\r\n|\r|\n/);
  // Trim trailing empty lines
  while (rawLines.length > 0 && rawLines[rawLines.length - 1].trim() === '') {
    rawLines.pop();
  }
  if (rawLines.length < 6) {
    throw new Error(`Invalid Rained level file: expected at least 6 lines, got ${rawLines.length}`);
  }

  const geoList = parseLingo(rawLines[0]);
  const tileData = parseLingo(rawLines[1]);
  const effectData = parseLingo(rawLines[2]);
  const lightData = parseLingo(rawLines[3]);
  const miscData = parseLingo(rawLines[4]);
  const propLine = parseLingo(rawLines[5]);
  const camData = rawLines.length >= 7 && rawLines[6].trim() ? parseLingo(rawLines[6]) : null;
  const waterData = rawLines.length >= 8 && rawLines[7].trim() ? parseLingo(rawLines[7]) : null;
  const propsData = rawLines.length >= 9 && rawLines[8].trim() ? parseLingo(rawLines[8]) : null;

  if (!Array.isArray(geoList) || !isPropList(tileData) || !isPropList(propLine)) {
    throw new Error('Malformed Rained level structure on lines 1-6');
  }

  const sizePt = propGet(propLine, 'size');
  const extraTiles = propGet(propLine, 'extraTiles', [12, 3, 12, 5]);
  const width = isPoint(sizePt) ? Math.trunc(sizePt.x) : geoList.length;
  const height = isPoint(sizePt) ? Math.trunc(sizePt.y) : (Array.isArray(geoList[0]) ? geoList[0].length : 43);

  const defaultMaterial = String(propGet(tileData, 'defaultMaterial', 'Concrete'));
  const tileSeed = asInt(propGet(propLine, 'tileSeed', 100));
  const hasSunlight = propHas(propLine, 'light') ? asInt(propGet(propLine, 'light', 1)) !== 0 : true;
  const defaultMedium = isPropList(miscData) ? asInt(propGet(miscData, 'defaultTerrain', 0)) !== 0 : false;
  const workLayer = asInt(propGet(tileData, 'workLayer', 1), 1);

  const lightAngle = isPropList(lightData) ? asNum(propGet(lightData, 'lightAngle', 180), 180) : 180;
  const lightDistance = isPropList(lightData) ? asNum(propGet(lightData, 'flatness', 1), 1) : 1;

  let hasWater = false;
  let waterLevel = -1;
  let isWaterInFront = true;
  if (isPropList(waterData)) {
    const wl = asInt(propGet(waterData, 'waterLevel', -1), -1);
    if (wl >= 0) {
      hasWater = true;
      waterLevel = wl;
    }
    isWaterInFront = asInt(propGet(waterData, 'waterInFront', 1), 1) !== 0;
  }

  const level = new Level({
    name,
    width,
    height,
    bufferTiles: {
      left: asInt(extraTiles[0], 12),
      top: asInt(extraTiles[1], 3),
      right: asInt(extraTiles[2], 12),
      bot: asInt(extraTiles[3], 5),
    },
    defaultMaterial,
    tileSeed,
    defaultMedium,
    hasSunlight,
    hasWater,
    waterLevel,
    isWaterInFront,
    lightAngle,
    lightDistance,
    workLayer,
  });

  level.lightMapPng = lightMapPng;

  if (catalog && !catalog.materials.has(defaultMaterial)) {
    level.diagnostics.unknownMaterials.push(defaultMaterial);
  }

  // Line 1: Geometry [x][y][l] -> [geoInt, [flagInt, ...]]
  for (let x = 0; x < Math.min(width, geoList.length); x++) {
    const col = geoList[x];
    if (!Array.isArray(col)) continue;
    for (let y = 0; y < Math.min(height, col.length); y++) {
      const cellLayers = col[y];
      if (!Array.isArray(cellLayers)) continue;
      for (let l = 0; l < Math.min(LAYER_COUNT, cellLayers.length); l++) {
        const entry = cellLayers[l];
        if (!Array.isArray(entry)) continue;
        const cell = level.layers[l][x][y];
        cell.geo = asInt(entry[0], 0);
        const flags = Array.isArray(entry[1]) ? entry[1] : [];
        for (const f of flags) {
          const fi = asInt(f, 0);
          if (fi !== 4 && fi > 0) cell.objects.add(fi);
        }
      }
    }
  }

  // Line 2: Tile matrix
  const tlMatrix = propGet(tileData, 'tlMatrix');
  if (Array.isArray(tlMatrix)) {
    for (let x = 0; x < Math.min(width, tlMatrix.length); x++) {
      const col = tlMatrix[x];
      if (!Array.isArray(col)) continue;
      for (let y = 0; y < Math.min(height, col.length); y++) {
        const cellLayers = col[y];
        if (!Array.isArray(cellLayers)) continue;
        for (let l = 0; l < Math.min(LAYER_COUNT, cellLayers.length); l++) {
          const entry = cellLayers[l];
          if (!isPropList(entry)) continue;
          const tp = String(propGet(entry, 'tp', 'default'));
          const data = propGet(entry, 'Data');
          const cell = level.layers[l][x][y];

          if (tp === 'material') {
            const matName = String(data);
            cell.material = matName;
            if (catalog && !catalog.materials.has(matName) && !level.diagnostics.unknownMaterials.includes(matName)) {
              level.diagnostics.unknownMaterials.push(matName);
            }
          } else if (tp === 'tileBody' && Array.isArray(data) && isPoint(data[0])) {
            cell.tileBody = {
              rootX: Math.trunc(data[0].x) - 1,
              rootY: Math.trunc(data[0].y) - 1,
              rootLayer: asInt(data[1], 1) - 1,
            };
          } else if (tp === 'tileHead' && Array.isArray(data) && data.length >= 2) {
            const tileName = String(data[1]);
            const idPt = isPoint(data[0]) ? data[0] : null;
            let chainEnd = null;
            if (data.length > 2 && isPoint(data[2])) {
              chainEnd = [Math.trunc(data[2].x) - 1, Math.trunc(data[2].y) - 1];
            }
            cell.tileHead = {
              name: tileName,
              group: idPt ? Math.trunc(idPt.x) : undefined,
              sub: idPt ? Math.trunc(idPt.y) : undefined,
              chainEnd,
            };
            if (catalog && !catalog.tiles.has(tileName) && !level.diagnostics.unknownTiles.includes(tileName)) {
              level.diagnostics.unknownTiles.push(tileName);
            }
          }
        }
      }
    }
  }

  // Line 3: Effects
  if (isPropList(effectData)) {
    const effectsList = propGet(effectData, 'effects', []);
    if (Array.isArray(effectsList)) {
      for (const effEntry of effectsList) {
        if (!isPropList(effEntry)) continue;
        const effName = String(propGet(effEntry, 'nm', ''));
        const effDef = catalog?.effects?.getByName(effName) ?? null;
        if (catalog && !effDef && !level.diagnostics.unknownEffects.includes(effName)) {
          level.diagnostics.unknownEffects.push(effName);
        }

        const mtrxRaw = propGet(effEntry, 'mtrx', []);
        const matrix = Array.from({ length: width }, (_, x) =>
          Array.from({ length: height }, (_, y) => asNum(mtrxRaw?.[x]?.[y], 0))
        );

        const eff = {
          name: effName,
          type: String(propGet(effEntry, 'tp', effDef?.type ?? 'nn')),
          crossScreen: asInt(propGet(effEntry, 'crossScreen', effDef?.crossScreen ? 1 : 0)) !== 0,
          repeats: asInt(propGet(effEntry, 'repeats', effDef?.repeats ?? 0)),
          affectOpenAreas: asNum(propGet(effEntry, 'affectOpenAreas', effDef?.affectOpenAreas ?? 0)),
          useLayers: effDef ? effDef.useLayers : false,
          use3D: effDef ? effDef.use3D : false,
          usePlantColors: effDef ? effDef.usePlantColors : false,
          useDecalAffect: effDef ? effDef.useDecalAffect : false,
          optionalInBounds: effDef ? effDef.optionalInBounds : false,
          layer: effDef?.defaultLayer ?? 'All',
          is3D: false,
          plantColor: effDef?.defaultPlantColor ?? 'Color2',
          affectGradientsAndDecals: effDef?.decalAffectDefault ?? false,
          requireInBounds: false,
          seed: 0,
          customOptions: [],
          matrix,
        };

        const optionsRaw = propGet(effEntry, 'Options', []);
        if (Array.isArray(optionsRaw)) {
          for (const opt of optionsRaw) {
            if (!Array.isArray(opt) || opt.length < 3) continue;
            const optName = String(opt[0]);
            const optVals = Array.isArray(opt[1]) ? opt[1].map(String) : [];
            const selected = opt[2];

            if (optName === 'Delete/Move') continue;
            if (optName === 'Seed') {
              eff.seed = asInt(selected, 0);
            } else if (optName === 'Layers') {
              eff.useLayers = true;
              eff.layer = String(selected);
            } else if (optName === '3D') {
              eff.use3D = true;
              eff.is3D = String(selected) === 'On';
            } else if (optName === 'Color') {
              eff.usePlantColors = true;
              eff.plantColor = String(selected);
            } else if (optName === 'Affect Gradients and Decals') {
              eff.useDecalAffect = true;
              eff.affectGradientsAndDecals = String(selected) === 'Yes';
            } else if (optName === 'Require In-Bounds') {
              eff.optionalInBounds = true;
              eff.requireInBounds = String(selected) === 'Yes';
            } else {
              eff.customOptions.push({
                name: optName,
                kind: optVals.length > 0 ? 'string' : 'int',
                options: optVals,
                value: optVals.length > 0 ? String(selected) : asInt(selected, 0),
              });
            }
          }
        }

        level.effects.push(eff);
      }
    }
  }

  // Line 7: Cameras
  if (isPropList(camData)) {
    const camPts = propGet(camData, 'cameras', []);
    const quads = propGet(camData, 'quads', []);
    if (Array.isArray(camPts)) {
      for (let i = 0; i < camPts.length; i++) {
        const pt = camPts[i];
        if (!isPoint(pt)) continue;
        const corners = [];
        const q = Array.isArray(quads) ? quads[i] : null;
        for (let c = 0; c < 4; c++) {
          const entry = Array.isArray(q) && Array.isArray(q[c]) ? q[c] : [0, 0];
          corners.push({ angleDeg: asNum(entry[0], 0), offset: asNum(entry[1], 0) });
        }
        level.cameras.push(createCamera(pt.x / 20, pt.y / 20, corners));
      }
    }
  }
  if (level.cameras.length === 0) {
    level.cameras.push(createCamera(1, 1));
  }

  // Line 9: Props
  if (isPropList(propsData)) {
    const propsList = propGet(propsData, 'props', []);
    if (Array.isArray(propsList)) {
      for (const pEntry of propsList) {
        if (!Array.isArray(pEntry) || pEntry.length < 5) continue;
        const negDepth = asInt(pEntry[0], 0);
        const propName = String(pEntry[1]);
        const idPt = isPoint(pEntry[2]) ? pEntry[2] : null;
        const rawQuad = Array.isArray(pEntry[3]) ? pEntry[3] : [];
        const more = pEntry[4];
        const settings = isPropList(more) ? propGet(more, 'settings') : null;

        if (catalog && !catalog.props.has(propName) && !level.diagnostics.unknownProps.includes(propName)) {
          level.diagnostics.unknownProps.push(propName);
        }

        const quad = [];
        for (let q = 0; q < 4; q++) {
          const pt = rawQuad[q];
          quad.push(isPoint(pt) ? { x: pt.x / 16, y: pt.y / 16 } : { x: 0, y: 0 });
        }

        let rope = null;
        if (isPropList(more) && propHas(more, 'points')) {
          const rawPts = propGet(more, 'points', []);
          const relVal = isPropList(settings) ? asInt(propGet(settings, 'release', 0), 0) : 0;
          rope = {
            releaseMode: relVal === -1 ? 'left' : relVal === 1 ? 'right' : 'none',
            thickness: isPropList(settings) && propHas(settings, 'thickness') ? asNum(propGet(settings, 'thickness', 2), 2) : 2,
            points: Array.isArray(rawPts) ? rawPts.filter(isPoint).map((pt) => ({ x: pt.x / 20, y: pt.y / 20 })) : [],
          };
        }

        let fezTree = null;
        if (isPropList(more) && propHas(more, 'treeParameters')) {
          const tp = propGet(more, 'treeParameters');
          const trunkPosPt = isPropList(tp) ? propGet(tp, 'trunkPos') : null;
          fezTree = {
            trunkPos: isPoint(trunkPosPt) ? { x: trunkPosPt.x / 20, y: trunkPosPt.y / 20 } : { x: 0, y: 0 },
            trunkAngleDeg: isPropList(tp) ? asNum(propGet(tp, 'trunkAngle', 0), 0) : 0,
            leafDensity: isPropList(settings) ? asNum(propGet(settings, 'leafDensity', 1), 1) : 1,
            effectColor: isPropList(settings) ? asInt(propGet(settings, 'effectColor', 0), 0) : 0,
          };
        }

        let mosaicPlant = null;
        if (isPropList(settings) && propHas(settings, 'colorIntensity')) {
          mosaicPlant = {
            effectColor: String(propGet(settings, 'effectColor', 'Color2')),
            colorIntensity: String(propGet(settings, 'colorIntensity', 'Medium')),
            hasFlowers: asInt(propGet(settings, 'hasFlowers', 0)) !== 0,
            flowerColor: String(propGet(settings, 'flowerColor', 'Color1')),
          };
        }

        level.props.push({
          name: propName,
          depthOffset: -negDepth,
          categoryIndex: idPt ? Math.trunc(idPt.x) - 1 : 0,
          propIndex: idPt ? Math.trunc(idPt.y) - 1 : 0,
          quad,
          renderOrder: isPropList(settings) ? asInt(propGet(settings, 'renderorder', 0)) : 0,
          seed: isPropList(settings) ? asInt(propGet(settings, 'seed', 0)) : 0,
          renderTime: isPropList(settings) && asInt(propGet(settings, 'renderTime', 0)) === 1 ? 'postEffects' : 'preEffects',
          customDepth: isPropList(settings) && propHas(settings, 'customDepth') ? asInt(propGet(settings, 'customDepth')) : null,
          customColor: isPropList(settings) && propHas(settings, 'color') ? asInt(propGet(settings, 'color')) : null,
          variation: isPropList(settings) && propHas(settings, 'variation') ? asInt(propGet(settings, 'variation'), 1) : 1,
          applyColor: isPropList(settings) && propHas(settings, 'applyColor') ? asInt(propGet(settings, 'applyColor', 0)) !== 0 : false,
          rope,
          fezTree,
          mosaicPlant,
        });
      }
    }
  }

  return level;
}

/**
 * Serializes a Level model into exact Rained/Drizzle .txt text with \r line endings!
 */
export function serializeLevelText(level, catalog = null) {
  const NL = '\r'; // CRITICAL: Drizzle Lingo requires CR (\r) line endings!
  const lines = [];

  // Line 1: Geometry
  {
    const cols = new Array(level.width);
    for (let x = 0; x < level.width; x++) {
      const rows = new Array(level.height);
      for (let y = 0; y < level.height; y++) {
        const layers = new Array(LAYER_COUNT);
        for (let l = 0; l < LAYER_COUNT; l++) {
          const cell = level.layers[l][x][y];
          const objs = [];
          if (cell.geo === GEO_TYPE.SHORTCUT_ENTRANCE) objs.push(4);
          const sortedObjs = [...cell.objects].sort((a, b) => a - b);
          for (const o of sortedObjs) {
            if (o !== 4) objs.push(o);
          }
          layers[l] = `[${cell.geo}, [${objs.join(', ')}]]`;
        }
        rows[y] = `[${layers.join(', ')}]`;
      }
      cols[x] = `[${rows.join(', ')}]`;
    }
    lines.push(`[${cols.join(', ')}]`);
  }

  // Line 2: Tiles
  {
    const matCatCount = catalog ? catalog.materials.categories.length : 3;
    const cols = new Array(level.width);
    for (let x = 0; x < level.width; x++) {
      const rows = new Array(level.height);
      for (let y = 0; y < level.height; y++) {
        const layers = new Array(LAYER_COUNT);
        for (let l = 0; l < LAYER_COUNT; l++) {
          const cell = level.layers[l][x][y];
          if (cell.tileHead) {
            const tileDef = catalog?.tiles?.getByName(cell.tileHead.name) ?? null;
            const group = tileDef
              ? tileDef.categoryIndex + 2 + matCatCount
              : (cell.tileHead.group ?? (2 + matCatCount));
            const sub = tileDef
              ? tileDef.tileIndex + 1
              : (cell.tileHead.sub ?? 1);
            const isChainHolder = tileDef ? tileDef.tags.includes('Chain Holder') : Boolean(cell.tileHead.chainEnd);
            if (isChainHolder) {
              const chainStr = cell.tileHead.chainEnd
                ? `point(${cell.tileHead.chainEnd[0] + 1}, ${cell.tileHead.chainEnd[1] + 1})`
                : '"NONE"';
              layers[l] = `[#tp: "tileHead", #Data: [point(${group}, ${sub}), "${cell.tileHead.name}", ${chainStr}]]`;
            } else {
              layers[l] = `[#tp: "tileHead", #Data: [point(${group}, ${sub}), "${cell.tileHead.name}"]]`;
            }
          } else if (cell.tileBody) {
            layers[l] = `[#tp: "tileBody", #Data: [point(${cell.tileBody.rootX + 1}, ${cell.tileBody.rootY + 1}), ${cell.tileBody.rootLayer + 1}]]`;
          } else if (cell.material) {
            layers[l] = `[#tp: "material", #Data: "${cell.material}"]`;
          } else {
            layers[l] = `[#tp: "default", #Data: 0]`;
          }
        }
        rows[y] = `[${layers.join(', ')}]`;
      }
      cols[x] = `[${rows.join(', ')}]`;
    }
    lines.push(
      `[#lastKeys: [], #Keys: [], #workLayer: ${level.workLayer}, #lstMsPs: point(0, 0), #tlMatrix: [${cols.join(', ')}], #defaultMaterial: "${level.defaultMaterial}", #toolType: "material", #toolData: "Big Metal", #tmPos: point(1, 1), #tmSavPosL: [], #specialEdit: 0]`
    );
  }

  // Line 3: Effects
  {
    const effStrings = level.effects.map((eff) => {
      const mCols = new Array(level.width);
      for (let x = 0; x < level.width; x++) {
        const mRows = new Array(level.height);
        for (let y = 0; y < level.height; y++) {
          mRows[y] = lingoFloat4(eff.matrix?.[x]?.[y] ?? 0);
        }
        mCols[x] = `[${mRows.join(', ')}]`;
      }

      const opts = ['["Delete/Move", ["Delete", "Move Back", "Move Forth"], ""]'];
      if (eff.useLayers) {
        opts.push(`["Layers", ["All", "1", "2", "3", "1:st and 2:nd", "2:nd and 3:rd"], "${eff.layer}"]`);
      }
      if (eff.use3D) {
        opts.push(`["3D", ["Off", "On"], "${eff.is3D ? 'On' : 'Off'}"]`);
      }
      if (eff.usePlantColors) {
        opts.push(`["Color", ["Color1", "Color2", "Dead"], "${eff.plantColor}"]`);
      }
      if (eff.useDecalAffect) {
        opts.push(`["Affect Gradients and Decals", ["Yes", "No"], "${eff.affectGradientsAndDecals ? 'Yes' : 'No'}"]`);
      }
      if (eff.optionalInBounds) {
        opts.push(`["Require In-Bounds", ["Yes", "No"], "${eff.requireInBounds ? 'Yes' : 'No'}"]`);
      }
      for (const co of eff.customOptions || []) {
        if (co.kind === 'string') {
          const vals = co.options.map((v) => `"${v}"`).join(', ');
          opts.push(`["${co.name}", [${vals}], "${co.value}"]`);
        } else {
          opts.push(`["${co.name}", [], ${Math.trunc(Number(co.value) || 0)}]`);
        }
      }
      opts.push(`["Seed", [], ${Math.trunc(eff.seed || 0)}]`);

      const tp = eff.type === 'standardErosion' ? 'standardErosion' : 'nn';
      return `[#nm: "${eff.name}", #tp: "${tp}", #crossScreen: ${eff.crossScreen ? 1 : 0}, #mtrx: [${mCols.join(', ')}], #Options: [${opts.join(', ')}], #repeats: ${Math.trunc(eff.repeats || 0)}, #affectOpenAreas: ${lingoNum(eff.affectOpenAreas || 0)}]`;
    });

    const activeIdx = level.effects.length > 0 ? 1 : 0;
    lines.push(
      `[#lastKeys: [], #Keys: [], #lstMsPs: point(0, 0), #effects: [${effStrings.join(', ')}], #emPos: point(1, 1), #editEffect: ${activeIdx}, #selectEditEffect: ${activeIdx}, #mode: "createNew", #brushSize: 5]`
    );
  }

  // Line 4: Light data
  lines.push(
    `[#pos: point(0, 0), #rot: 0, #sz: point(50, 70), #col: 1, #Keys: [#m1: 0, #m2: 0, #w: 0, #a: 0, #s: 0, #d: 0, #r: 0, #f: 0, #z: 0, #m: 0], #lastKeys: [#m1: 0, #m2: 0, #w: 0, #a: 0, #s: 0, #d: 0, #r: 0, #f: 0, #z: 0, #m: 0], #lastTm: 0, #lightAngle: ${lingoNum(level.lightAngle)}, #flatness: ${lingoNum(level.lightDistance)}, #lightRect: rect(1000, 1000, -1000, -1000), #paintShape: "pxl"]`
  );

  // Line 5: Misc data
  lines.push(
    `[#timeLimit: 4800, #defaultTerrain: ${level.defaultMedium ? 1 : 0}, #maxFlies: 10, #flySpawnRate: 50, #lizards: [], #ambientSounds: [], #music: "NONE", #tags: [], #lightType: "Static", #waterDrips: 1, #lightRect: rect(0, 0, 1040, 800), #Matrix: []]`
  );

  // Line 6: Properties
  lines.push(
    `[#mouse: 1, #lastMouse: 0, #mouseClick: 0, #pal: 1, #pals: [[#detCol: color( 255, 0, 0 )]], #eCol1: 1, #eCol2: 2, #totEcols: 5, #tileSeed: ${level.tileSeed}, #colGlows: [0, 0], #size: point(${level.width}, ${level.height}), #extraTiles: [${level.bufferTiles.left}, ${level.bufferTiles.top}, ${level.bufferTiles.right}, ${level.bufferTiles.bot}], #light: ${level.hasSunlight ? 1 : 0}]`
  );

  // Line 7: Cameras
  {
    const cams = level.cameras.length > 0 ? level.cameras : [createCamera(1, 1)];
    const camPts = cams.map((c) => lingoPoint(c.x * 20, c.y * 20)).join(', ');
    const quads = cams.map((c) => {
      const corners = c.corners.map((co) => `[${lingoNum(co.angleDeg)}, ${lingoNum(co.offset)}]`).join(', ');
      return `[${corners}]`;
    }).join(', ');
    lines.push(
      `[#cameras: [${camPts}], #selectedCamera: 0, #quads: [${quads}], #Keys: [#n: 0, #d: 0, #e: 0, #p: 0], #lastKeys: [#n: 0, #d: 0, #e: 0, #p: 0]]`
    );
  }

  // Line 8: Water
  lines.push(
    `[#waterLevel: ${level.hasWater ? level.waterLevel : -1}, #waterInFront: ${level.isWaterInFront ? 1 : 0}, #waveLength: 60, #waveAmplitude: 5, #waveSpeed: 10]`
  );

  // Line 9: Props
  {
    const propStrings = level.props.map((p) => {
      const propDef = catalog?.props?.getByName(p.name) ?? null;
      const catIdx = propDef ? propDef.categoryIndex : p.categoryIndex;
      const propIdx = propDef ? propDef.propIndex : p.propIndex;
      const quadStr = p.quad.map((pt) => lingoPoint(pt.x * 16, pt.y * 16, true)).join(', ');

      const settings = [
        `#renderorder: ${Math.trunc(p.renderOrder || 0)}`,
        `#seed: ${Math.trunc(p.seed || 0)}`,
        `#renderTime: ${p.renderTime === 'postEffects' ? 1 : 0}`,
      ];

      if (p.customDepth !== null && p.customDepth !== undefined) {
        settings.push(`#customDepth: ${Math.trunc(p.customDepth)}`);
      }
      if (p.customColor !== null && p.customColor !== undefined) {
        settings.push(`#color: ${Math.trunc(p.customColor)}`);
      }
      if (propDef && (propDef.type === 'variedStandard' || propDef.type === 'variedSoft' || propDef.type === 'variedDecal')) {
        settings.push(`#variation: ${Math.max(1, Math.trunc(p.variation || 1))}`);
      }
      if (propDef?.colorize || p.applyColor) {
        settings.push(`#applyColor: ${p.applyColor ? 1 : 0}`);
      }
      if (p.fezTree) {
        settings.push(`#leafDensity: ${lingoFloat4(p.fezTree.leafDensity ?? 1)}`);
        settings.push(`#effectColor: ${Math.trunc(p.fezTree.effectColor ?? 0)}`);
      }
      if (p.mosaicPlant) {
        settings.push(`#effectColor: "${p.mosaicPlant.effectColor || 'Color2'}"`);
        settings.push(`#colorIntensity: "${p.mosaicPlant.colorIntensity || 'Medium'}"`);
        settings.push(`#hasFlowers: ${p.mosaicPlant.hasFlowers ? 1 : 0}`);
        settings.push(`#flowerColor: "${p.mosaicPlant.flowerColor || 'Color1'}"`);
      }
      if (p.rope) {
        const rel = p.rope.releaseMode === 'left' ? -1 : p.rope.releaseMode === 'right' ? 1 : 0;
        settings.push(`#release: ${rel}`);
        if (propDef?.canSetThickness) {
          settings.push(`#thickness: ${lingoFloat4(p.rope.thickness ?? 2)}`);
        }
      }

      const moreParts = [`#settings: [${settings.join(', ')}]`];
      if (p.rope) {
        const pts = (p.rope.points || []).map((pt) => lingoPoint(pt.x * 20, pt.y * 20, true)).join(', ');
        moreParts.push(`#points: [${pts}]`);
      }
      if (p.fezTree) {
        const leafPosX = (p.quad[2].x + p.quad[3].x) / 2;
        const leafPosY = (p.quad[2].y + p.quad[3].y) / 2;
        const w = Math.hypot(p.quad[1].x - p.quad[0].x, p.quad[1].y - p.quad[0].y);
        const h = Math.hypot(p.quad[3].x - p.quad[0].x, p.quad[3].y - p.quad[0].y);
        const angleRad = Math.atan2(p.quad[1].y - p.quad[0].y, p.quad[1].x - p.quad[0].x);
        const angleDeg = (angleRad * 180) / Math.PI;
        moreParts.push(
          `#treeParameters: [#trunkPos: ${lingoPoint(p.fezTree.trunkPos.x * 20, p.fezTree.trunkPos.y * 20, true)}, #trunkAngle: ${lingoFloat4(p.fezTree.trunkAngleDeg ?? 0)}, #leafPos: ${lingoPoint(leafPosX * 20, leafPosY * 20, true)}, #leafSize: ${lingoPoint(w * 20 * 0.6875, h * 20 * 0.84375, true)}, #leafAngle: ${lingoFloat4(angleDeg)}]`
        );
      }

      return `[${-p.depthOffset}, "${p.name}", point(${catIdx + 1}, ${propIdx + 1}), [${quadStr}], [${moreParts.join(', ')}]]`;
    });

    lines.push(
      `[#props: [${propStrings.join(', ')}], #lastKeys: [#w: 0, #a: 0, #s: 0, #d: 0, #L: 0, #n: 0, #m1: 0, #m2: 0, #c: 0, #z: 0], #Keys: [#w: 0, #a: 0, #s: 0, #d: 0, #L: 0, #n: 0, #m1: 0, #m2: 0, #c: 0, #z: 0], #workLayer: ${level.workLayer}, #lstMsPs: point(0, 0), #pmPos: point(1, 1), #pmSavPosL: [1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1], #propRotation: 0, #propStretchX: 1, #propStretchY: 1, #propFlipX: 1, #propFlipY: 1, #depth: 0, #color: 0]`
    );
  }

  return lines.join(NL) + NL;
}

/**
 * Loads a Rained level from .txt (plus sibling .png lightmap if present) or .rwlz archive.
 */
export function loadLevel(filePath, catalog = null) {
  const absPath = path.resolve(filePath);
  const ext = path.extname(absPath).toLowerCase();
  const baseName = path.basename(absPath, ext);

  if (ext === '.rwlz') {
    const entries = readZipEntries(fs.readFileSync(absPath));
    let txtBuf = null;
    let pngBuf = null;
    for (const [entryName, data] of entries) {
      if (entryName.includes('/') || entryName.includes('\\')) continue;
      if (entryName.toLowerCase().endsWith('.txt') && !txtBuf) txtBuf = data;
      else if (entryName.toLowerCase().endsWith('.png') && !pngBuf) pngBuf = data;
    }
    if (!txtBuf) throw new Error(`Invalid .rwlz archive '${absPath}': missing top-level .txt file`);
    return parseLevelText(txtBuf.toString('utf8'), { name: baseName, catalog, lightMapPng: pngBuf });
  }

  const txt = fs.readFileSync(absPath, 'utf8');
  const pngPath = path.join(path.dirname(absPath), `${baseName}.png`);
  const lightMapPng = fs.existsSync(pngPath) ? fs.readFileSync(pngPath) : null;
  return parseLevelText(txt, { name: baseName, catalog, lightMapPng });
}

/**
 * Saves a Level model to .txt (+ sibling .png lightmap) or .rwlz archive.
 */
export function saveLevel(level, filePath, catalog = null) {
  const absPath = path.resolve(filePath);
  const ext = path.extname(absPath).toLowerCase() || '.txt';
  const baseName = path.basename(absPath, ext);
  fs.mkdirSync(path.dirname(absPath), { recursive: true });

  const txtContent = serializeLevelText(level, catalog);
  const lightMapPng = level.lightMapPng ?? createDefaultLightMapPng(level.width, level.height);
  level.lightMapPng = lightMapPng;

  if (ext === '.rwlz') {
    const zipBuf = writeZipEntries([
      { name: `${baseName}.txt`, data: Buffer.from(txtContent, 'utf8') },
      { name: `${baseName}.png`, data: lightMapPng },
    ]);
    fs.writeFileSync(absPath, zipBuf);
    return { path: absPath, format: 'rwlz', wroteLightMap: true, lightMapPath: absPath };
  }

  fs.writeFileSync(absPath, txtContent, 'utf8');
  const lightMapPath = path.join(path.dirname(absPath), `${baseName}.png`);
  fs.writeFileSync(lightMapPath, lightMapPng);
  return { path: absPath, format: 'txt', wroteLightMap: true, lightMapPath };
}
