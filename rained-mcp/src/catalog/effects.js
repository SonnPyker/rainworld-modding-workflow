import fs from 'node:fs';
import path from 'node:path';
import { BUNDLED_EFFECTS_PATH } from '../config.js';
import { parseLingo, propGet, isPropList, asInt, asNum } from '../lingo/parser.js';

export class EffectsDatabase {
  constructor({ dataDir = null, bundledEffectsPath = BUNDLED_EFFECTS_PATH } = {}) {
    this.groups = [];
    this.effects = [];
    this.byName = new Map();
    this.byNameLower = new Map();
    this.errors = [];

    this._loadBuiltin(bundledEffectsPath);

    // Deprecated built-in effect (matches EffectsDatabase.cs)
    this._addDeprecated();

    if (dataDir) {
      this._loadCustom(path.join(dataDir, 'Effects', 'Init.txt'));
    }
  }

  _loadBuiltin(jsonPath) {
    if (!fs.existsSync(jsonPath)) {
      this.errors.push(`Built-in effects file missing: ${jsonPath}`);
      return;
    }
    const rawGroups = JSON.parse(fs.readFileSync(jsonPath, 'utf8'));
    for (const grp of rawGroups) {
      const groupObj = { name: grp.name.trim(), effects: [] };
      this.groups.push(groupObj);

      for (const eff of grp.effects) {
        const options = [];
        let useLayers = false;
        let availableLayers = ['All', '1', '2', '3', '1:st and 2:nd', '2:nd and 3:rd'];
        let defaultLayer = 'All';
        let use3D = false;
        let usePlantColors = false;
        let defaultPlantColor = 'Color2';
        let useDecalAffect = false;
        let decalAffectDefault = false;
        let optionalInBounds = false;
        const customConfigs = [];

        for (const prop of eff.properties || []) {
          const [propName, optionList, defaultVal] = prop;
          options.push({ name: propName, values: optionList, default: defaultVal });

          if (propName === 'Layers' && Array.isArray(optionList) && optionList.length > 0) {
            useLayers = true;
            availableLayers = optionList;
            defaultLayer = String(defaultVal);
          } else if (propName === '3D' && optionList.length === 2) {
            use3D = true;
          } else if (propName === 'Affect Gradients and Decals' && optionList.length === 2) {
            useDecalAffect = true;
            decalAffectDefault = defaultVal === 'Yes';
          } else if (propName === 'Color' && optionList.length === 3 && optionList[0] === 'Color1') {
            usePlantColors = true;
            defaultPlantColor = String(defaultVal);
          } else if (propName === 'Require In-Bounds' && optionList.length === 2) {
            optionalInBounds = true;
          } else if (typeof defaultVal === 'string') {
            customConfigs.push({ name: propName, kind: 'string', options: optionList, default: defaultVal });
          } else {
            customConfigs.push({ name: propName, kind: 'int', min: 1, max: 100, default: Number(defaultVal) || 50 });
          }
        }

        const item = {
          name: eff.name,
          group: groupObj.name,
          type: eff.type, // 'nn' | 'standardErosion'
          crossScreen: Boolean(eff.crossScreen),
          binary: Boolean(eff.binary),
          single: Boolean(eff.single),
          repeats: eff.repeats ?? 0,
          affectOpenAreas: eff.affectOpenAreas ?? 0,
          fillWith: eff.fillWith ?? 0,
          useLayers,
          availableLayers,
          defaultLayer,
          use3D,
          usePlantColors,
          defaultPlantColor,
          useDecalAffect,
          decalAffectDefault,
          optionalInBounds,
          customConfigs,
          options,
          deprecated: false,
        };

        groupObj.effects.push(item);
        this.effects.push(item);
        this.byName.set(item.name, item);
        this.byNameLower.set(item.name.toLowerCase(), item);
      }
    }
  }

  _addDeprecated() {
    const depGroup = { name: '_deprecated_', effects: [] };
    const slag = {
      name: 'Slag',
      group: '_deprecated_',
      type: 'nn',
      crossScreen: false,
      binary: false,
      single: false,
      repeats: 0,
      affectOpenAreas: 0,
      fillWith: 0,
      useLayers: true,
      availableLayers: ['All', '1', '2', '3', '1:st and 2:nd', '2:nd and 3:rd'],
      defaultLayer: 'All',
      use3D: false,
      usePlantColors: false,
      defaultPlantColor: 'Color2',
      useDecalAffect: false,
      decalAffectDefault: false,
      optionalInBounds: false,
      customConfigs: [],
      options: [],
      deprecated: true,
    };
    depGroup.effects.push(slag);
    this.groups.push(depGroup);
    this.effects.push(slag);
    if (!this.byName.has('Slag')) {
      this.byName.set('Slag', slag);
      this.byNameLower.set('slag', slag);
    }
  }

  _loadCustom(initPath) {
    if (!fs.existsSync(initPath)) return;
    const lines = fs.readFileSync(initPath, 'utf8').split(/\r?\n/);
    let curGroup = null;
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i].trim();
      if (!line) continue;
      if (line.startsWith('-')) {
        curGroup = { name: line.slice(1).trim(), effects: [] };
        this.groups.push(curGroup);
        continue;
      }
      try {
        const parsed = parseLingo(line);
        if (!isPropList(parsed)) continue;
        const name = String(propGet(parsed, 'nm', ''));
        if (!name) continue;
        if (!curGroup) {
          curGroup = { name: 'Custom Effects', effects: [] };
          this.groups.push(curGroup);
        }
        const item = {
          name,
          group: curGroup.name,
          type: String(propGet(parsed, 'tp', 'nn')),
          crossScreen: asInt(propGet(parsed, 'crossScreen', 0)) !== 0,
          binary: false,
          single: false,
          repeats: asInt(propGet(parsed, 'repeats', 0)),
          affectOpenAreas: asNum(propGet(parsed, 'affectOpenAreas', 0)),
          fillWith: 0,
          useLayers: true,
          availableLayers: ['All', '1', '2', '3', '1:st and 2:nd', '2:nd and 3:rd'],
          defaultLayer: 'All',
          use3D: false,
          usePlantColors: false,
          defaultPlantColor: 'Color2',
          useDecalAffect: false,
          decalAffectDefault: false,
          optionalInBounds: false,
          customConfigs: [],
          options: [],
          deprecated: false,
          custom: true,
        };
        curGroup.effects.push(item);
        this.effects.push(item);
        this.byName.set(item.name, item);
        this.byNameLower.set(item.name.toLowerCase(), item);
      } catch (err) {
        this.errors.push(`Effects/Init.txt:${i + 1}: ${err.message}`);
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
