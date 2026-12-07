import fs from 'node:fs';
import path from 'node:path';
import { parseLingo, propGet, propHas, isPropList, isPoint, isColor, asInt, asNum } from '../lingo/parser.js';

// Built-in extra props from Rained PropDatabase.cs (rope, long, Fez Tree, Mosaic Plant)
const BUILTIN_EXTRA_PROPS_INIT = `
-["Rope type props", color(0, 255, 0)]
[#nm:"Wire", #tp:"rope", #depth:0, #tags:["wire"], #notes:[], #segmentLength:3, #collisionDepth:0, #segRad:1, #grav:0.5, #friction:0.5, #airFric:0.9, #stiff:0, #previewColor:color(255,0, 0), #previewEvery:4, #edgeDirection:0, #rigid:0, #selfPush:0, #sourcePush:0, #author:"Joar"]
[#nm:"Tube", #tp:"rope", #depth:4, #tags:[], #notes:[], #segmentLength:10, #collisionDepth:2, #segRad:4.5, #grav:0.5, #friction:0.5, #airFric:0.9, #stiff:1, #previewColor:color(0,0, 255), #previewEvery:2, #edgeDirection:5, #rigid:1.6, #selfPush:0, #sourcePush:0, #author:"Joar"]
[#nm:"ThickWire", #tp:"rope", #depth:3, #tags:[], #notes:[], #segmentLength:4, #collisionDepth:1, #segRad:2, #grav:0.5, #friction:0.8, #airFric:0.9, #stiff:1, #previewColor:color(255,255, 0), #previewEvery:2, #edgeDirection:0, #rigid:0.2, #selfPush:0, #sourcePush:0, #author:"Joar"]
[#nm:"RidgedTube", #tp:"rope", #depth:4, #tags:[], #notes:[], #segmentLength:5, #collisionDepth:2, #segRad:5, #grav:0.5, #friction:0.3, #airFric:0.7, #stiff:1, #previewColor:color(255,0,255), #previewEvery:2, #edgeDirection:0, #rigid:0.1, #selfPush:0, #sourcePush:0, #author:"Joar"]
[#nm:"Fuel Hose", #tp:"rope", #depth:5, #tags:[], #notes:[], #segmentLength:16, #collisionDepth:1, #segRad:7, #grav:0.5, #friction:0.8, #airFric:0.9, #stiff:1, #previewColor:color(255,150,0), #previewEvery:1, #edgeDirection:1.4, #rigid:0.2, #selfPush:0, #sourcePush:0, #author:"Joar"]
[#nm:"Broken Fuel Hose", #tp:"rope", #depth:6, #tags:[], #notes:[], #segmentLength:16, #collisionDepth:1, #segRad:7, #grav:0.5, #friction:0.8, #airFric:0.9, #stiff:1, #previewColor:color(255,150,0), #previewEvery:1, #edgeDirection:1.4, #rigid:0.2, #selfPush:0, #sourcePush:0, #author:"Joar"]
[#nm:"Large Chain", #tp:"rope", #depth:9, #tags:[], #notes:[], #segmentLength:28, #collisionDepth:3, #segRad:9.5, #grav:0.9, #friction:0.8, #airFric:0.95, #stiff:1, #previewColor:color(0,255,0), #previewEvery:1, #edgeDirection:0.0, #rigid:0.0, #selfPush:6.5, #sourcePush:0, #author:"Joar"]
[#nm:"Large Chain 2", #tp:"rope", #depth:9, #tags:[], #notes:[], #segmentLength:28, #collisionDepth:3, #segRad:9.5, #grav:0.9, #friction:0.8, #airFric:0.95, #stiff:1, #previewColor:color(20,205,0), #previewEvery:1, #edgeDirection:0.0, #rigid:0.0, #selfPush:6.5, #sourcePush:0, #author:"Joar"]
[#nm:"Bike Chain", #tp:"rope", #depth:9, #tags:[], #notes:[], #segmentLength:38, #collisionDepth:3, #segRad:16.5, #grav:0.9, #friction:0.8, #airFric:0.95, #stiff:1, #previewColor:color(100,100,100), #previewEvery:1, #edgeDirection:0.0, #rigid:0.0, #selfPush:16.5, #sourcePush:0, #author:"Joar"]
[#nm:"Zero-G Tube", #tp:"rope", #depth:4, #tags:["colorize"], #notes:[], #segmentLength:10, #collisionDepth:2, #segRad:4.5, #grav:0, #friction:0.5, #airFric:0.9, #stiff:1, #previewColor:color(0,255, 0), #previewEvery:2, #edgeDirection:0, #rigid:0.6, #selfPush:2, #sourcePush:0.5, #author:"Joar"]
[#nm:"Zero-G Wire", #tp:"rope", #depth:0, #tags:["wire"], #notes:[], #segmentLength:8, #collisionDepth:0, #segRad:1, #grav:0, #friction:0.5, #airFric:0.9, #stiff:1, #previewColor:color(255,0, 0), #previewEvery:2, #edgeDirection:0.3, #rigid:0.5, #selfPush:1.2, #sourcePush:0.5, #author:"Joar"]
[#nm:"Fat Hose", #tp:"rope", #depth:6, #tags:[], #notes:[], #segmentLength:40, #collisionDepth:3, #segRad:20, #grav:0.9, #friction:0.6, #airFric:0.95, #stiff:1, #previewColor:color(0,100,150), #previewEvery:1, #edgeDirection:0.1, #rigid:0.2, #selfPush:10, #sourcePush:0.1, #author:"Joar"]
[#nm:"Wire Bunch", #tp:"rope", #depth:9, #tags:[], #notes:[], #segmentLength:50, #collisionDepth:3, #segRad:20, #grav:0.9, #friction:0.6, #airFric:0.95, #stiff:1, #previewColor:color(255,100,150), #previewEvery:1, #edgeDirection:0.1, #rigid:0.2, #selfPush:10, #sourcePush:0.1, #author:"Joar"]
[#nm:"Wire Bunch 2", #tp:"rope", #depth:9, #tags:[], #notes:[], #segmentLength:50, #collisionDepth:3, #segRad:20, #grav:0.9, #friction:0.6, #airFric:0.95, #stiff:1, #previewColor:color(255,100,150), #previewEvery:1, #edgeDirection:0.1, #rigid:0.2, #selfPush:10, #sourcePush:0.1, #author:"Joar"]

-["Community Rope Props", color(0, 255, 0)]
[#nm:"Big Big Pipe", #tp:"rope", #depth:6, #tags:[], #notes:[], #segmentLength:40, #collisionDepth:3, #segRad:20, #grav:0.9, #friction:0.6, #airFric:0.95, #stiff:1, #previewColor:color(50,150,210), #previewEvery:1, #edgeDirection:0.1, #rigid:0.2, #selfPush:10, #sourcePush:0.1, #author:"LB"]
[#nm:"Ring Chain", #tp:"rope", #depth:6, #tags:[], #notes:[], #segmentLength:40, #collisionDepth:3, #segRad:20, #grav:0.9, #friction:0.6, #airFric:0.95, #stiff:1, #previewColor:color(100,200,0), #previewEvery:1, #edgeDirection:0.1, #rigid:0.2, #selfPush:10, #sourcePush:0.1, #author:"LB"]
[#nm:"Christmas Wire", #tp:"rope", #depth:0, #tags:[], #notes:[], #segmentLength:17, #collisionDepth:0, #segRad:8.5, #grav:0.5, #friction:0.5, #airFric:0.9, #stiff:0, #previewColor:color(200,0, 200), #previewEvery:1, #edgeDirection:0, #rigid:0, #selfPush:0, #sourcePush:0, #author:"LB"]
[#nm:"Ornate Wire", #tp:"rope", #depth:0, #tags:[], #notes:[], #segmentLength:17, #collisionDepth:0, #segRad:8.5, #grav:0.5, #friction:0.5, #airFric:0.9, #stiff:0, #previewColor:color(0,200, 200), #previewEvery:1, #edgeDirection:0, #rigid:0, #selfPush:0, #sourcePush:0, #author:"LB"]
[#nm:"Small Chain", #tp:"rope", #depth:0, #tags:[], #notes:[], #segmentLength:22, #collisionDepth:0, #segRad:3, #grav:0.5, #friction:0.65, #airFric:0.95, #stiff:1, #previewColor:color(255,0,150), #previewEvery:2, #edgeDirection:0, #rigid:0.0, #selfPush:6.5, #sourcePush:0, #author:"Alduris"]
[#nm:"Fat Chain", #tp:"rope", #depth:0, #tags:[], #notes:[], #segmentLength:44, #collisionDepth:0, #segRad:8, #grav:0.5, #friction:0.65, #airFric:0.95, #stiff:1, #previewColor:color(255,0,150), #previewEvery:2, #edgeDirection:0, #rigid:0.0, #selfPush:6.5, #sourcePush:0, #author:"Alduris"]
[#nm:"Big Chain", #tp:"rope", #depth:9, #tags:[], #notes:[], #segmentLength:56, #collisionDepth:3, #segRad:19, #grav:0.9, #friction:0.8, #airFric:0.95, #stiff:1, #previewColor:color(0,255,40), #previewEvery:1, #edgeDirection:0.0, #rigid:0.0, #selfPush:6.5, #sourcePush:0, #author:"Dakras"]
[#nm:"Chunky Chain", #tp:"rope", #depth:9, #tags:[], #notes:[], #segmentLength:28, #collisionDepth:3, #segRad:19, #grav:0.9, #friction:0.8, #airFric:0.95, #stiff:1, #previewColor:color(0,255,40), #previewEvery:1, #edgeDirection:0.0, #rigid:0.0, #selfPush:6.5, #sourcePush:0, #author:"Dakras"]
[#nm:"Big Bike Chain", #tp:"rope", #depth:9, #tags:[], #notes:[], #segmentLength:76, #collisionDepth:3, #segRad:33, #grav:0.9, #friction:0.8, #airFric:0.95, #stiff:1, #previewColor:color(100,150,100), #previewEvery:1, #edgeDirection:0.0, #rigid:0.0, #selfPush:33, #sourcePush:0, #author:"Dakras"]
[#nm:"Huge Bike Chain", #tp:"rope", #depth:9, #tags:[], #notes:[], #segmentLength:152, #collisionDepth:3, #segRad:66, #grav:0.9, #friction:0.8, #airFric:0.95, #stiff:1, #previewColor:color(100,200,100), #previewEvery:1, #edgeDirection:0.0, #rigid:0.0, #selfPush:66, #sourcePush:0, #author:"Dakras"]
[#nm:"Small Vents", #tp:"rope", #depth:6, #tags:[], #notes:[], #segmentLength:48, #collisionDepth: 6, #segRad:28, #grav:0.9, #friction:0.6, #airFric:0.95, #stiff:1, #previewColor:color(30,70,190), #previewEvery:1, #edgeDirection:0.1, #rigid:0.1, #selfPush:12, #sourcePush:0.1, #author:"Dakras"]
[#nm:"Reinforced Duct", #tp:"rope", #depth:9, #tags:[], #notes:[], #segmentLength:104, #collisionDepth:4, #segRad:50, #grav:0.9, #friction:0.6, #airFric:0.95, #stiff:1, #previewColor:color(120,10,190), #previewEvery:1, #edgeDirection:0.1, #rigid:0.2, #selfPush:50, #sourcePush:0.1, #author:"Dakras"]

-["Long props", color(0, 255, 0)]
[#nm:"Cabinet Clamp", #tp:"long", #depth:0, #tags:[], #notes:[], #author:"Joar"]
[#nm:"Drill Suspender", #tp:"long", #depth:5, #tags:[], #notes:[], #author:"Joar"]
[#nm:"Thick Chain", #tp:"long", #depth:0, #tags:[], #notes:[], #author:"Joar"]
[#nm:"Drill", #tp:"long", #depth:10, #tags:[], #notes:[], #author:"Joar"]
[#nm:"Piston", #tp:"long", #depth:4, #tags:[], #notes:[], #author:"Joar"]

-["Community Long Props", color(0, 255, 0)]
[#nm:"Stretched Pipe", #tp:"long", #depth:0, #tags:[], #notes:[], #author:"LB"]
[#nm:"Twisted Thread", #tp:"long", #depth:0, #tags:[], #notes:[], #author:"LB"]
[#nm:"Stretched Wire", #tp:"long", #depth:0, #tags:[], #notes:[], #author:"LB"]
[#nm:"Long Barbed Wire", #tp:"long", #depth:0, #tags:[], #notes:[], #author:"LB"]
[#nm:"Moss Drop", #tp:"long", #depth:3, #tags:[], #notes:["Keep in mind this long will droop in front of anything solid"], #author:"April"]
[#nm:"Moss Drop A", #tp:"long", #depth:3, #tags:["effectColorA"], #notes:["Keep in mind this long will droop in front of anything solid"], #author:"April"]
[#nm:"Moss Drop B", #tp:"long", #depth:3, #tags:["effectColorB"], #notes:["Keep in mind this long will droop in front of anything solid"], #author:"April"]
[#nm:"Moss Hang", #tp:"long", #depth:3, #tags:[], #notes:["Place on the back sublayers of the target layer"], #author:"April"]
[#nm:"Moss Hang A", #tp:"long", #depth:3, #tags:["effectColorA"], #notes:["Place on the back sublayers of the target layer"], #author:"April"]
[#nm:"Moss Hang B", #tp:"long", #depth:3, #tags:["effectColorB"], #notes:["Place on the back sublayers of the target layer"], #author:"April"]

-["Procedural Plants", color(0, 255, 0)]
[#nm:"Fez Tree", #tp:"fezTree", #depth:10, #tags:[], #notes:[], #previewColor:color(255,0, 0), #author:"Cappin"]

-["Community Procedural Plants", color(0, 255, 0)]
[#nm:"Mosaic Plant", #tp:"mosaicPlant", #depth:2, #tags:[], #notes:[], #previewColor:color(0,113,53), #author:"Alduris"]
`;

function normalizePropType(tp) {
  switch (String(tp).toLowerCase()) {
    case 'standard': return 'standard';
    case 'variedstandard': return 'variedStandard';
    case 'soft': return 'soft';
    case 'coloredsoft': return 'coloredSoft';
    case 'variedsoft': return 'variedSoft';
    case 'simpledecal': return 'simpleDecal';
    case 'varieddecal': return 'variedDecal';
    case 'antimatter': return 'antimatter';
    case 'rope':
    case 'customrope': return 'rope';
    case 'long':
    case 'customlong': return 'long';
    case 'feztree': return 'fezTree';
    case 'mosaicplant': return 'mosaicPlant';
    default: return null;
  }
}

export class PropDatabase {
  constructor({ dataDir = null, tileDatabase = null } = {}) {
    this.categories = [];
    this.props = [];
    this.propColors = [];
    this.byName = new Map();
    this.byNameLower = new Map();
    this.errors = [];
    this.sources = [];

    if (dataDir) {
      const propInit = path.join(dataDir, 'Props', 'Init.txt');
      if (fs.existsSync(propInit)) {
        this._loadInitLines(fs.readFileSync(propInit, 'utf8').split(/\r?\n/), 'data', propInit);
      }
    }

    if (tileDatabase) {
      this._addTilesAsProps(tileDatabase);
    }

    this._loadInitLines(BUILTIN_EXTRA_PROPS_INIT.split(/\r?\n/), 'builtin', 'builtin-extra-props');

    // Remove empty categories & assign final indices
    this.categories = this.categories.filter((c) => c.props.length > 0);
    for (let i = 0; i < this.categories.length; i++) {
      this.categories[i].index = i;
      for (let j = 0; j < this.categories[i].props.length; j++) {
        this.categories[i].props[j].categoryIndex = i;
        this.categories[i].props[j].propIndex = j;
      }
    }

    if (dataDir) {
      this._loadPropColors(path.join(dataDir, 'Props', 'propColors.txt'));
    }
  }

  _loadInitLines(lines, sourceLabel, sourcePath) {
    this.sources.push({ path: sourcePath, source: sourceLabel });
    let curCat = null;

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i].trim();
      if (!line) continue;

      if (line.startsWith('-')) {
        try {
          const header = parseLingo(line.slice(1));
          if (Array.isArray(header) && header.length >= 2) {
            const color = isColor(header[1]) ? [header[1].r, header[1].g, header[1].b] : [0, 255, 0];
            curCat = {
              name: String(header[0]),
              index: this.categories.length,
              color,
              isTileCategory: false,
              source: sourceLabel,
              props: [],
            };
            this.categories.push(curCat);
          }
        } catch (err) {
          this.errors.push(`${sourcePath}:${i + 1}: ${err.message}`);
        }
        continue;
      }

      if (!curCat) continue;

      try {
        const parsed = parseLingo(line);
        if (!isPropList(parsed)) continue;

        const name = String(propGet(parsed, 'nm', ''));
        const type = normalizePropType(propGet(parsed, 'tp', ''));
        if (!name || !type) throw new Error(`Invalid prop '${name || '???'}'`);

        const tagsRaw = propGet(parsed, 'tags', []);
        const tags = Array.isArray(tagsRaw) ? tagsRaw.map(String) : [];
        const notesRaw = propGet(parsed, 'notes', []);
        const notes = Array.isArray(notesRaw) ? notesRaw.map(String) : [];
        const author = propGet(parsed, 'author', null);

        let pixelWidth = 40;
        let pixelHeight = 40;
        const pxlSize = propGet(parsed, 'pxlSize');
        const sz = propGet(parsed, 'sz');
        if (isPoint(pxlSize)) {
          pixelWidth = Math.trunc(pxlSize.x);
          pixelHeight = Math.trunc(pxlSize.y);
        } else if (isPoint(sz)) {
          pixelWidth = Math.trunc(sz.x * 20);
          pixelHeight = Math.trunc(sz.y * 20);
        } else if (type === 'rope' || type === 'long') {
          pixelWidth = 100;
          pixelHeight = Math.max(10, Math.round(asNum(propGet(parsed, 'segRad', 5), 5) * 2));
        } else if (type === 'fezTree' || type === 'mosaicPlant') {
          pixelWidth = 160;
          pixelHeight = 160;
        }

        let depth = 0;
        const repeatL = propGet(parsed, 'repeatL');
        if (Array.isArray(repeatL)) {
          depth = repeatL.reduce((sum, v) => sum + asInt(v, 0), 0);
        } else if (propHas(parsed, 'depth')) {
          depth = asInt(propGet(parsed, 'depth', 0));
        }

        const variationCount = asInt(propGet(parsed, 'vars', 1), 1);
        const colorTreatment = propGet(parsed, 'colorTreatment', null);
        const colorize = (type === 'variedSoft' || type === 'coloredSoft') && asInt(propGet(parsed, 'colorize', 0)) !== 0;
        const customColorAvailable = tags.includes('customColor') || tags.includes('customColorRainBow');
        const customDepthAvailable = type === 'simpleDecal' || type === 'variedDecal' || type === 'antimatter' || type === 'soft' || type === 'variedSoft' || type === 'coloredSoft';
        const canSetThickness = type === 'rope' && tags.includes('wire');

        const rope = type === 'rope' ? {
          segmentLength: asNum(propGet(parsed, 'segmentLength', 10), 10),
          collisionDepth: asInt(propGet(parsed, 'collisionDepth', 0), 0),
          segRad: asNum(propGet(parsed, 'segRad', 4), 4),
          grav: asNum(propGet(parsed, 'grav', 0.5), 0.5),
        } : null;

        const prop = {
          name,
          category: curCat.name,
          categoryIndex: curCat.index,
          propIndex: curCat.props.length,
          type,
          tileAsProp: false,
          pixelWidth,
          pixelHeight,
          width: pixelWidth / 20,
          height: pixelHeight / 20,
          depth,
          variationCount,
          colorTreatment: colorTreatment ? String(colorTreatment) : null,
          colorize,
          customColorAvailable,
          customDepthAvailable,
          canSetThickness,
          rope,
          tags,
          notes,
          author: author ? String(author) : null,
          source: sourceLabel,
        };

        curCat.props.push(prop);
        this.props.push(prop);
        this.byName.set(name, prop);
        this.byNameLower.set(name.toLowerCase(), prop);
      } catch (err) {
        this.errors.push(`${sourcePath}:${i + 1}: ${err.message}`);
      }
    }
  }

  _addTilesAsProps(tileDatabase) {
    let pageNum = 1;
    let curCat = {
      name: `Tiles as props ${pageNum++}`,
      index: this.categories.length,
      color: [255, 0, 0],
      isTileCategory: true,
      source: 'tile-as-prop',
      props: [],
    };
    this.categories.push(curCat);

    for (const tileCat of tileDatabase.categories) {
      for (const tile of tileCat.tiles) {
        if (!tile.canBeProp) continue;
        const depth = tile.repeatL ? tile.repeatL.reduce((a, b) => a + b, 0) : tile.layerDepth;
        const prop = {
          name: tile.name,
          category: curCat.name,
          tileCategory: tileCat.name,
          categoryIndex: curCat.index,
          propIndex: curCat.props.length,
          type: 'standard',
          tileAsProp: true,
          pixelWidth: (tile.width + tile.bfTiles * 2) * 20,
          pixelHeight: (tile.height + tile.bfTiles * 2) * 20,
          width: tile.width + tile.bfTiles * 2,
          height: tile.height + tile.bfTiles * 2,
          depth,
          variationCount: tile.variationCount,
          colorTreatment: 'standard',
          colorize: false,
          customColorAvailable: false,
          customDepthAvailable: false,
          canSetThickness: false,
          rope: null,
          tags: tile.tags,
          notes: [],
          author: tile.author,
          source: 'tile-as-prop',
        };
        curCat.props.push(prop);
        this.props.push(prop);
        this.byName.set(prop.name, prop);
        this.byNameLower.set(prop.name.toLowerCase(), prop);

        if (curCat.props.length >= 21) {
          curCat = {
            name: `Tiles as props ${pageNum++}`,
            index: this.categories.length,
            color: [255, 0, 0],
            isTileCategory: true,
            source: 'tile-as-prop',
            props: [],
          };
          this.categories.push(curCat);
        }
      }
    }
  }

  _loadPropColors(filePath) {
    if (!fs.existsSync(filePath)) return;
    const lines = fs.readFileSync(filePath, 'utf8').split(/\r?\n/);
    for (const raw of lines) {
      const line = raw.trim();
      if (!line) continue;
      try {
        const parsed = parseLingo(line);
        if (Array.isArray(parsed) && parsed.length >= 2) {
          const col = isColor(parsed[1]) ? [parsed[1].r, parsed[1].g, parsed[1].b] : [255, 255, 255];
          this.propColors.push({ index: this.propColors.length + 1, name: String(parsed[0]), color: col });
        }
      } catch {
        // ignore bad color line
      }
    }
  }

  getByName(name) {
    if (!name) return null;
    return this.byName.get(name) ?? this.byNameLower.get(String(name).toLowerCase()) ?? null;
  }

  has(name) {
    return this.getByName(name) !== null;
  }
}
