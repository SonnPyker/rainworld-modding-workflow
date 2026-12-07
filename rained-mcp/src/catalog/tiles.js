import fs from 'node:fs';
import path from 'node:path';
import { parseLingo, propGet, isPropList, isPoint, isColor, asInt } from '../lingo/parser.js';

const VALID_TILE_TYPES = new Set([
  'voxelStruct',
  'voxelStructRockType',
  'voxelStructSandType',
  'voxelStructRandomDisplaceHorizontal',
  'voxelStructRandomDisplaceVertical',
  'box',
  'voxelStructSeamlessHorizontal',
  'voxelStructSeamlessVertical',
]);

export class TileDatabase {
  constructor({ dataDir = null, drizzleCastDir = null, voxelStructRandomDisplaceForTilesAsProps = true } = {}) {
    this.categories = [];
    this.tiles = [];
    this.byName = new Map();
    this.byNameLower = new Map();
    this.errors = [];
    this.sources = [];
    this._voxelDisplaceAsProp = voxelStructRandomDisplaceForTilesAsProps;

    if (dataDir) {
      const graphicsInit = path.join(dataDir, 'Graphics', 'Init.txt');
      if (fs.existsSync(graphicsInit)) {
        this._loadInitFile(graphicsInit, 'data');
      }
    }

    if (drizzleCastDir) {
      const droughtFile = this._findCastFile(drizzleCastDir, 'Drought Needed Init.txt');
      if (droughtFile) {
        this._loadInitFile(droughtFile, 'drizzle-cast');
      }
    }

    for (let i = 0; i < this.categories.length; i++) {
      this.categories[i].index = i;
      for (let j = 0; j < this.categories[i].tiles.length; j++) {
        this.categories[i].tiles[j].categoryIndex = i;
        this.categories[i].tiles[j].tileIndex = j;
      }
    }
  }

  _findCastFile(castDir, suffix) {
    try {
      const files = fs.readdirSync(castDir);
      const match = files.find((f) => {
        const idx1 = f.indexOf('_');
        if (idx1 === -1) return false;
        const idx2 = f.indexOf('_', idx1 + 1);
        if (idx2 === -1) return false;
        return f.slice(idx2 + 1).toLowerCase() === suffix.toLowerCase();
      });
      return match ? path.join(castDir, match) : null;
    } catch {
      return null;
    }
  }

  _loadInitFile(filePath, sourceLabel) {
    this.sources.push({ path: filePath, source: sourceLabel });
    const lines = fs.readFileSync(filePath, 'utf8').split(/\r?\n/);
    let curGroup = null;

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i].trim();
      if (!line) continue;

      if (line.startsWith('-')) {
        try {
          const header = parseLingo(line.slice(1));
          if (Array.isArray(header) && header.length >= 2) {
            const color = isColor(header[1]) ? [header[1].r, header[1].g, header[1].b] : [255, 255, 255];
            curGroup = {
              name: String(header[0]),
              index: this.categories.length,
              color,
              source: sourceLabel,
              tiles: [],
            };
            this.categories.push(curGroup);
          }
        } catch (err) {
          this.errors.push(`${path.basename(filePath)}:${i + 1}: ${err.message}`);
        }
        continue;
      }

      if (!curGroup) {
        this.errors.push(`${path.basename(filePath)}:${i + 1}: Tile before first category header`);
        continue;
      }

      try {
        const parsed = parseLingo(line);
        if (!isPropList(parsed)) continue;

        const name = String(propGet(parsed, 'nm', ''));
        const type = String(propGet(parsed, 'tp', ''));
        const sz = propGet(parsed, 'sz');
        const specsRaw = propGet(parsed, 'specs');
        const specs2Raw = propGet(parsed, 'specs2');
        const repeatLRaw = propGet(parsed, 'repeatL');
        const bfTiles = asInt(propGet(parsed, 'bfTiles', 0));
        const rnd = asInt(propGet(parsed, 'rnd', 1), 1);
        const tagsRaw = propGet(parsed, 'tags', []);
        const author = propGet(parsed, 'author', null);

        if (!name || !VALID_TILE_TYPES.has(type) || !isPoint(sz) || !Array.isArray(specsRaw)) {
          throw new Error(`Invalid tile definition '${name || '???'}'`);
        }

        const width = Math.trunc(sz.x);
        const height = Math.trunc(sz.y);
        const specs = specsRaw.map((v) => asInt(v, -1));
        const specs2 = Array.isArray(specs2Raw) ? specs2Raw.map((v) => asInt(v, -1)) : null;
        const repeatL = Array.isArray(repeatLRaw) ? repeatLRaw.map((v) => asInt(v, 1)) : null;
        const tags = Array.isArray(tagsRaw) ? tagsRaw.map(String) : [];

        const centerX = Math.ceil(width / 2) - 1;
        const centerY = Math.ceil(height / 2) - 1;
        const hasSecondLayer = specs2 !== null;
        const layerDepth = hasSecondLayer ? 20 : 10;

        let canBeProp = false;
        if (
          type === 'voxelStruct' ||
          type === 'voxelStructRandomDisplaceHorizontal' ||
          type === 'voxelStructRandomDisplaceVertical' ||
          type === 'voxelStructSeamlessHorizontal' ||
          type === 'voxelStructSeamlessVertical'
        ) {
          if (type === 'voxelStruct' || this._voxelDisplaceAsProp) {
            canBeProp = true;
          }
        }
        if (tags.includes('notProp')) canBeProp = false;

        // Build 2D requirement matrices [x][y] matching TileDatabase.cs
        const requirements = Array.from({ length: width }, (_, x) =>
          Array.from({ length: height }, (_, y) => specs[x * height + y] ?? -1)
        );
        const requirements2 = Array.from({ length: width }, (_, x) =>
          Array.from({ length: height }, (_, y) => (specs2 ? (specs2[x * height + y] ?? -1) : -1))
        );

        const tile = {
          name,
          category: curGroup.name,
          categoryIndex: curGroup.index,
          tileIndex: curGroup.tiles.length,
          type,
          width,
          height,
          centerX,
          centerY,
          bfTiles,
          specs,
          specs2,
          requirements,
          requirements2,
          hasSecondLayer,
          layerDepth,
          repeatL,
          variationCount: rnd,
          tags,
          canBeProp,
          author: author ? String(author) : null,
          source: sourceLabel,
        };

        curGroup.tiles.push(tile);
        this.tiles.push(tile);
        if (!this.byName.has(name)) {
          this.byName.set(name, tile);
          this.byNameLower.set(name.toLowerCase(), tile);
        }
      } catch (err) {
        this.errors.push(`${path.basename(filePath)}:${i + 1}: ${err.message}`);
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
