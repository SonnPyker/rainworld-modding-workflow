import fs from 'node:fs';
import path from 'node:path';
import { parseLingo, propGet, isPropList, isColor } from '../lingo/parser.js';

const BUILTIN_MATERIAL_GROUPS = [
  {
    name: 'Materials',
    materials: [
      ['Standard', [148, 148, 148]],
      ['Concrete', [148, 255, 255]],
      ['RainStone', [0, 0, 255]],
      ['Bricks', [206, 148, 99]],
      ['BigMetal', [255, 0, 0]],
      ['Tiny Signs', [255, 206, 255]],
      ['Scaffolding', [57, 57, 41]],
      ['Dense Pipes', [0, 0, 148]],
      ['SuperStructure', [165, 181, 255]],
      ['SuperStructure2', [189, 165, 0]],
      ['Tiled Stone', [99, 0, 255]],
      ['Chaotic Stone', [255, 0, 255]],
      ['Small Pipes', [255, 255, 0]],
      ['Trash', [90, 255, 0]],
      ['Invisible', [206, 206, 206]],
      ['LargeTrash', [173, 24, 255]],
      ['3DBricks', [255, 148, 0]],
      ['Random Machines', [74, 115, 82]],
      ['Dirt', [123, 74, 49]],
      ['Ceramic Tile', [57, 57, 99]],
      ['Temple Stone', [0, 123, 181]],
      ['Circuits', [0, 148, 0]],
      ['Ridge', [206, 8, 57]],
    ],
  },
  {
    name: 'LB Materials',
    materials: [
      ['Steel', [220, 170, 195]],
      ['4Mosaic', [227, 76, 13]],
      ['Color A Ceramic', [120, 0, 90]],
      ['Color B Ceramic', [0, 175, 175]],
      ['Random Pipes', [80, 0, 140]],
      ['Rocks', [185, 200, 0]],
      ['Rough Rock', [155, 170, 0]],
      ['Random Metal', [180, 10, 10]],
      ['Cliff', [75, 75, 75]],
      ['Non-Slip Metal', [180, 80, 80]],
      ['Stained Glass', [180, 80, 180]],
      ['Sandy Dirt', [180, 180, 80]],
      ['MegaTrash', [135, 10, 255]],
      ['Shallow Dense Pipes', [13, 23, 110]],
      ['Sheet Metal', [145, 135, 125]],
      ['Chaotic Stone 2', [90, 90, 90]],
      ['Asphalt', [115, 115, 115]],
    ],
  },
  {
    name: 'Community Materials',
    materials: [
      ['Shallow Circuits', [15, 200, 155]],
      ['Random Machines 2', [116, 116, 80]],
      ['Small Machines', [80, 116, 116]],
      ['Random Metals', [255, 0, 80]],
      ['ElectricMetal', [255, 0, 100]],
      ['Grate', [190, 50, 190]],
      ['CageGrate', [50, 190, 190]],
      ['BulkMetal', [50, 19, 190]],
      ['MassiveBulkMetal', [255, 19, 19]],
      ['Dune Sand', [255, 255, 100]],
      ['Chaotic Greeble', [100, 100, 100]],
    ],
  },
];

export class MaterialDatabase {
  constructor(dataDir = null) {
    this.categories = [];
    this.materials = [];
    this.byName = new Map();
    this.byNameLower = new Map();
    this.errors = [];

    for (const grp of BUILTIN_MATERIAL_GROUPS) {
      const cat = { name: grp.name, index: this.categories.length, materials: [] };
      this.categories.push(cat);
      for (const [name, color] of grp.materials) {
        this._add(name, color, cat, false);
      }
    }

    if (dataDir) {
      this._loadCustom(path.join(dataDir, 'Materials', 'Init.txt'));
    }
  }

  _add(name, color, category, isCustom) {
    const mat = {
      id: this.materials.length + 1,
      name,
      color,
      category: category.name,
      categoryIndex: category.index,
      custom: isCustom,
    };
    this.materials.push(mat);
    category.materials.push(mat);
    this.byName.set(name, mat);
    this.byNameLower.set(name.toLowerCase(), mat);
    return mat;
  }

  _loadCustom(initFile) {
    if (!fs.existsSync(initFile)) return;
    const lines = fs.readFileSync(initFile, 'utf8').split(/\r?\n/);
    let curCat = null;
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i].trim();
      if (!line) continue;
      if (line.startsWith('-')) {
        curCat = { name: line.slice(1).trim(), index: this.categories.length, materials: [] };
        this.categories.push(curCat);
      } else {
        try {
          const parsed = parseLingo(line);
          if (!isPropList(parsed)) continue;
          const name = String(propGet(parsed, 'nm', ''));
          const col = propGet(parsed, 'color');
          const rgb = isColor(col) ? [col.r, col.g, col.b] : [128, 128, 128];
          if (!curCat) {
            curCat = { name: 'Custom Materials', index: this.categories.length, materials: [] };
            this.categories.push(curCat);
          }
          if (name) this._add(name, rgb, curCat, true);
        } catch (err) {
          this.errors.push(`Materials/Init.txt:${i + 1}: ${err.message}`);
        }
      }
    }
  }

  getById(id) {
    return this.materials[id - 1] ?? null;
  }

  getByName(name) {
    if (!name) return null;
    return this.byName.get(name) ?? this.byNameLower.get(String(name).toLowerCase()) ?? null;
  }

  has(name) {
    return this.getByName(name) !== null;
  }
}
