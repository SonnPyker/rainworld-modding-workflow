import { resolveConfig } from '../config.js';
import { MaterialDatabase } from './materials.js';
import { TileDatabase } from './tiles.js';
import { PropDatabase } from './props.js';
import { EffectsDatabase } from './effects.js';

export class Catalog {
  constructor(overrides = {}) {
    this.config = resolveConfig(overrides);
    this.materials = new MaterialDatabase(this.config.dataDir);
    this.tiles = new TileDatabase({
      dataDir: this.config.dataDir,
      drizzleCastDir: this.config.drizzleCastDir,
    });
    this.props = new PropDatabase({
      dataDir: this.config.dataDir,
      tileDatabase: this.tiles,
    });
    this.effects = new EffectsDatabase({
      dataDir: this.config.dataDir,
      bundledEffectsPath: this.config.bundledEffectsPath,
    });
  }

  summary() {
    return {
      rainedDir: this.config.rainedDir,
      dataDir: this.config.dataDir,
      drizzleCastDir: this.config.drizzleCastDir,
      hasExternalDataDir: Boolean(this.config.dataDir),
      counts: {
        materials: this.materials.materials.length,
        materialCategories: this.materials.categories.length,
        tiles: this.tiles.tiles.length,
        tileCategories: this.tiles.categories.length,
        props: this.props.props.length,
        propCategories: this.props.categories.length,
        effects: this.effects.effects.length,
        effectGroups: this.effects.groups.length,
      },
      errors: [
        ...this.materials.errors,
        ...this.tiles.errors,
        ...this.props.errors,
        ...this.effects.errors,
      ],
    };
  }

  listCategories(kind) {
    switch (kind) {
      case 'materials':
        return this.materials.categories.map((c) => ({ name: c.name, index: c.index, count: c.materials.length }));
      case 'tiles':
        return this.tiles.categories.map((c) => ({ name: c.name, index: c.index, color: c.color, source: c.source, count: c.tiles.length }));
      case 'props':
        return this.props.categories.map((c) => ({ name: c.name, index: c.index, isTileCategory: c.isTileCategory, source: c.source, count: c.props.length }));
      case 'effects':
        return this.effects.groups.map((g, i) => ({ name: g.name, index: i, count: g.effects.length }));
      default:
        throw new Error(`Unknown catalog kind '${kind}'. Expected: tiles, props, effects, materials`);
    }
  }

  search({ kind = 'all', query = '', category = '', tag = '', type = '', limit = 50, offset = 0 } = {}) {
    const q = String(query || '').trim().toLowerCase();
    const catFilter = String(category || '').trim().toLowerCase();
    const tagFilter = String(tag || '').trim().toLowerCase();
    const typeFilter = String(type || '').trim().toLowerCase();
    const maxItems = Math.max(1, Math.min(500, Number(limit) || 50));
    const start = Math.max(0, Number(offset) || 0);

    const matches = [];
    const includeKind = (k) => kind === 'all' || kind === k;

    if (includeKind('materials')) {
      for (const m of this.materials.materials) {
        if (catFilter && !m.category.toLowerCase().includes(catFilter)) continue;
        if (q && !m.name.toLowerCase().includes(q) && !m.category.toLowerCase().includes(q)) continue;
        if (tagFilter || typeFilter) continue;
        matches.push({ kind: 'material', id: m.id, name: m.name, category: m.category, color: m.color });
      }
    }

    if (includeKind('tiles')) {
      for (const t of this.tiles.tiles) {
        if (catFilter && !t.category.toLowerCase().includes(catFilter)) continue;
        if (typeFilter && t.type.toLowerCase() !== typeFilter) continue;
        if (tagFilter && !t.tags.some((x) => x.toLowerCase().includes(tagFilter))) continue;
        if (q && !t.name.toLowerCase().includes(q) && !t.category.toLowerCase().includes(q) && !t.tags.some((x) => x.toLowerCase().includes(q))) continue;
        matches.push({
          kind: 'tile',
          name: t.name,
          category: t.category,
          type: t.type,
          width: t.width,
          height: t.height,
          bfTiles: t.bfTiles,
          hasSecondLayer: t.hasSecondLayer,
          layerDepth: t.layerDepth,
          specs: t.specs,
          specs2: t.specs2,
          canBeProp: t.canBeProp,
          tags: t.tags,
        });
      }
    }

    if (includeKind('props')) {
      for (const p of this.props.props) {
        if (catFilter && !p.category.toLowerCase().includes(catFilter) && !(p.tileCategory && p.tileCategory.toLowerCase().includes(catFilter))) continue;
        if (typeFilter && p.type.toLowerCase() !== typeFilter) continue;
        if (tagFilter && !p.tags.some((x) => x.toLowerCase().includes(tagFilter))) continue;
        if (q && !p.name.toLowerCase().includes(q) && !p.category.toLowerCase().includes(q)) continue;
        matches.push({
          kind: 'prop',
          name: p.name,
          category: p.category,
          type: p.type,
          width: p.width,
          height: p.height,
          depth: p.depth,
          variationCount: p.variationCount,
          tileAsProp: p.tileAsProp,
          customColorAvailable: p.customColorAvailable,
          customDepthAvailable: p.customDepthAvailable,
          tags: p.tags,
        });
      }
    }

    if (includeKind('effects')) {
      for (const e of this.effects.effects) {
        if (catFilter && !e.group.toLowerCase().includes(catFilter)) continue;
        if (typeFilter && e.type.toLowerCase() !== typeFilter) continue;
        if (tagFilter) continue;
        if (q && !e.name.toLowerCase().includes(q) && !e.group.toLowerCase().includes(q)) continue;
        matches.push({
          kind: 'effect',
          name: e.name,
          group: e.group,
          type: e.type,
          crossScreen: e.crossScreen,
          binary: e.binary,
          single: e.single,
          useLayers: e.useLayers,
          use3D: e.use3D,
          usePlantColors: e.usePlantColors,
          options: e.options.map((o) => o.name),
          deprecated: e.deprecated,
        });
      }
    }

    return {
      total: matches.length,
      offset: start,
      limit: maxItems,
      items: matches.slice(start, start + maxItems),
    };
  }
}

const catalogCache = new Map();

export function getCatalog(overrides = {}) {
  const cfg = resolveConfig(overrides);
  const key = JSON.stringify([cfg.dataDir, cfg.drizzleCastDir, cfg.bundledEffectsPath]);
  if (!catalogCache.has(key)) {
    catalogCache.set(key, new Catalog(overrides));
  }
  return catalogCache.get(key);
}
