/**
 * High-level Environmental Sculpting & Organic Auto-Dressing engine for Rained levels.
 * Eliminates flat "basic block" rooms by providing:
 * - organic_terrain: undulating floors/ceilings/cliffs with automatic 45° slope bevels
 * - carve_arch: semi-circular, pointed, or vaulted masonry arches / cave domes
 * - build_pillar: architectural or broken ruined columns with capitals/bases across L1/L2/L3
 * - erode_edges: deterministic organic edge chipping + bevel slopes
 * - backdrop_framing: L2/L3 multi-layer architectural backdrop (arches, ribs, piers, distant skyline)
 * - auto_dress_edges: edge-aware feathered Effect painting (foliage on floors, ivy on ceilings,
 *   slime near water, rust/melt/erode on exposed solid rims) + secondary weathered Material patches
 * - add_hanging_rope: realistic catenary-sagging Rained Rope props (wires, chains, hoses, pipes)
 * - scatter_props: depth-layered curated prop scattering with anchor rules
 */
import { GEO_TYPE } from './constants.js';

function mulberry32(seed) {
  let a = (Number(seed) | 0) || 1337;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function isSolidGeo(g) {
  return g === GEO_TYPE.SOLID;
}

function isAnyBlockGeo(g) {
  return g === GEO_TYPE.SOLID ||
    g === GEO_TYPE.SLOPE_RIGHT_UP ||
    g === GEO_TYPE.SLOPE_LEFT_UP ||
    g === GEO_TYPE.SLOPE_RIGHT_DOWN ||
    g === GEO_TYPE.SLOPE_LEFT_DOWN;
}

function smoothNoise1D(length, roughness, rng) {
  const vals = new Float64Array(length);
  const ctrlStep = Math.max(2, Math.round(10 - roughness * 7));
  const ctrlCount = Math.ceil(length / ctrlStep) + 2;
  const ctrl = [];
  for (let i = 0; i < ctrlCount; i++) ctrl.push(rng());

  for (let i = 0; i < length; i++) {
    const pos = i / ctrlStep;
    const idx = Math.floor(pos);
    const frac = pos - idx;
    const t = frac * frac * (3 - 2 * frac);
    const base = ctrl[idx] * (1 - t) + ctrl[idx + 1] * t;
    const fine = (rng() - 0.5) * roughness * 0.35;
    vals[i] = Math.max(0, Math.min(1, base + fine));
  }
  return vals;
}

/**
 * Adds automatic 45° slope bevels on exposed staircase corners in the given box.
 */
function autoBevelSlopes(level, layer, x1, y1, x2, y2, material = null) {
  const minX = Math.max(1, Math.min(x1, x2));
  const maxX = Math.min(level.width - 2, Math.max(x1, x2));
  const minY = Math.max(1, Math.min(y1, y2));
  const maxY = Math.min(level.height - 2, Math.max(y1, y2));
  let slopesAdded = 0;

  const solid = (x, y) => isSolidGeo(level.getCell(layer, x, y).geo);
  const air = (x, y) => level.getCell(layer, x, y).geo === GEO_TYPE.AIR;

  const placements = [];
  for (let y = minY; y <= maxY; y++) {
    for (let x = minX; x <= maxX; x++) {
      if (!air(x, y)) continue;
      const up = solid(x, y - 1);
      const down = solid(x, y + 1);
      const left = solid(x - 1, y);
      const right = solid(x + 1, y);

      // Floor inner corners (solid below + one side, air above + opposite side)
      if (down && left && !up && !right) {
        placements.push({ x, y, geo: GEO_TYPE.SLOPE_RIGHT_UP });
      } else if (down && right && !up && !left) {
        placements.push({ x, y, geo: GEO_TYPE.SLOPE_LEFT_UP });
      } else if (up && left && !down && !right) {
        placements.push({ x, y, geo: GEO_TYPE.SLOPE_RIGHT_DOWN });
      } else if (up && right && !down && !left) {
        placements.push({ x, y, geo: GEO_TYPE.SLOPE_LEFT_DOWN });
      }
    }
  }

  for (const p of placements) {
    level.setCell({ x: p.x, y: p.y, layer, geo: p.geo, material: material ?? undefined });
    slopesAdded++;
  }
  return slopesAdded;
}

export function sculptOrganicTerrain(level, {
  edge = 'bottom',
  x1 = 0,
  x2 = null,
  y1 = 0,
  y2 = null,
  minThickness = 3,
  maxThickness = 8,
  roughness = 0.55,
  layers = [1],
  material = null,
  autoSlopes = true,
  seed = 101,
} = {}) {
  const rng = mulberry32(seed);
  const ax1 = Math.max(0, Math.min(level.width - 1, Math.trunc(x1)));
  const ax2 = Math.max(0, Math.min(level.width - 1, Math.trunc(x2 ?? level.width - 1)));
  const ay1 = Math.max(0, Math.min(level.height - 1, Math.trunc(y1)));
  const ay2 = Math.max(0, Math.min(level.height - 1, Math.trunc(y2 ?? level.height - 1)));
  const minX = Math.min(ax1, ax2);
  const maxX = Math.max(ax1, ax2);
  const minY = Math.min(ay1, ay2);
  const maxY = Math.max(ay1, ay2);

  let modified = 0;
  let slopes = 0;

  if (edge === 'bottom' || edge === 'top') {
    const span = maxX - minX + 1;
    const noise = smoothNoise1D(span, roughness, rng);
    for (let i = 0; i < span; i++) {
      const x = minX + i;
      const thick = Math.round(minThickness + noise[i] * Math.max(0, maxThickness - minThickness));
      if (thick <= 0) continue;
      for (const layer of layers) {
        if (edge === 'bottom') {
          const topY = Math.max(minY, maxY - thick + 1);
          for (let y = topY; y <= maxY; y++) {
            level.setCell({ x, y, layer, geo: GEO_TYPE.SOLID, material: material ?? undefined });
            modified++;
          }
        } else {
          const botY = Math.min(maxY, minY + thick - 1);
          for (let y = minY; y <= botY; y++) {
            level.setCell({ x, y, layer, geo: GEO_TYPE.SOLID, material: material ?? undefined });
            modified++;
          }
        }
      }
    }
  } else if (edge === 'left' || edge === 'right') {
    const span = maxY - minY + 1;
    const noise = smoothNoise1D(span, roughness, rng);
    for (let i = 0; i < span; i++) {
      const y = minY + i;
      const thick = Math.round(minThickness + noise[i] * Math.max(0, maxThickness - minThickness));
      if (thick <= 0) continue;
      for (const layer of layers) {
        if (edge === 'left') {
          const rightX = Math.min(maxX, minX + thick - 1);
          for (let x = minX; x <= rightX; x++) {
            level.setCell({ x, y, layer, geo: GEO_TYPE.SOLID, material: material ?? undefined });
            modified++;
          }
        } else {
          const leftX = Math.max(minX, maxX - thick + 1);
          for (let x = leftX; x <= maxX; x++) {
            level.setCell({ x, y, layer, geo: GEO_TYPE.SOLID, material: material ?? undefined });
            modified++;
          }
        }
      }
    }
  } else {
    throw new Error(`Invalid organic_terrain edge '${edge}'`);
  }

  if (autoSlopes) {
    for (const layer of layers) {
      slopes += autoBevelSlopes(level, layer, minX, minY, maxX, maxY, material);
    }
  }
  return { modifiedCells: modified, slopesAdded: slopes };
}

export function sculptCarveArch(level, {
  cx,
  baseY,
  radiusX = 8,
  radiusY = 7,
  legHeight = 4,
  archType = 'round',
  layers = [1],
  autoSlopes = true,
  material = null,
} = {}) {
  const center = Number(cx);
  const by = Math.trunc(baseY);
  const rx = Math.max(2, Number(radiusX));
  const ry = Math.max(2, Number(radiusY));
  const legs = Math.max(0, Math.trunc(legHeight));
  const archTopY = by - legs;
  let carved = 0;

  const minX = Math.max(0, Math.floor(center - rx));
  const maxX = Math.min(level.width - 1, Math.ceil(center + rx));
  const minY = Math.max(0, Math.floor(archTopY - ry));
  const maxY = Math.min(level.height - 1, by);

  for (let y = minY; y <= maxY; y++) {
    for (let x = minX; x <= maxX; x++) {
      let inside = false;
      if (y >= archTopY) {
        inside = Math.abs(x - center) <= rx;
      } else {
        const nx = Math.abs(x - center) / rx;
        const ny = (archTopY - y) / ry;
        if (archType === 'pointed') {
          // Gothic lancet arch
          inside = Math.pow(nx, 1.35) + Math.pow(ny, 1.8) <= 1.02;
        } else if (archType === 'flat_vault') {
          inside = Math.pow(nx, 3.2) + Math.pow(ny, 2.2) <= 1.02;
        } else {
          inside = nx * nx + ny * ny <= 1.02;
        }
      }

      if (inside) {
        for (const layer of layers) {
          level.setCell({ x, y, layer, geo: GEO_TYPE.AIR });
          carved++;
        }
      }
    }
  }

  let slopes = 0;
  if (autoSlopes) {
    for (const layer of layers) {
      slopes += autoBevelSlopes(level, layer, minX - 1, minY - 1, maxX + 1, maxY + 1, material);
    }
  }
  return { carvedCells: carved, slopesAdded: slopes };
}

export function sculptBuildPillar(level, {
  x,
  y1,
  y2,
  width = 3,
  layers = [1],
  material = null,
  brokenGapY1 = null,
  brokenGapY2 = null,
  capital = true,
  baseFlare = true,
  seed = 77,
} = {}) {
  const rng = mulberry32(seed);
  const topY = Math.max(0, Math.min(y1, y2));
  const botY = Math.min(level.height - 1, Math.max(y1, y2));
  const w = Math.max(1, Math.trunc(width));
  const leftX = Math.max(0, Math.trunc(x - Math.floor(w / 2)));
  const rightX = Math.min(level.width - 1, leftX + w - 1);
  let placed = 0;

  for (const layer of layers) {
    for (let y = topY; y <= botY; y++) {
      if (brokenGapY1 !== null && brokenGapY2 !== null) {
        const g1 = Math.min(brokenGapY1, brokenGapY2);
        const g2 = Math.max(brokenGapY1, brokenGapY2);
        if (y >= g1 && y <= g2) continue;
        // Jagged ruined edge right next to the break
        if ((y === g1 - 1 || y === g2 + 1) && w >= 2) {
          for (let px = leftX; px <= rightX; px++) {
            if (rng() < 0.55) {
              level.setCell({ x: px, y, layer, geo: GEO_TYPE.SOLID, material: material ?? undefined });
              placed++;
            }
          }
          continue;
        }
      }
      for (let px = leftX; px <= rightX; px++) {
        level.setCell({ x: px, y, layer, geo: GEO_TYPE.SOLID, material: material ?? undefined });
        placed++;
      }
    }

    if (capital && topY + 1 < level.height) {
      if (leftX - 1 >= 0) {
        level.setCell({ x: leftX - 1, y: topY, layer, geo: GEO_TYPE.SOLID, material: material ?? undefined });
        level.setCell({ x: leftX - 1, y: topY + 1, layer, geo: GEO_TYPE.SLOPE_LEFT_DOWN, material: material ?? undefined });
        placed += 2;
      }
      if (rightX + 1 < level.width) {
        level.setCell({ x: rightX + 1, y: topY, layer, geo: GEO_TYPE.SOLID, material: material ?? undefined });
        level.setCell({ x: rightX + 1, y: topY + 1, layer, geo: GEO_TYPE.SLOPE_RIGHT_DOWN, material: material ?? undefined });
        placed += 2;
      }
    }
    if (baseFlare && botY - 1 >= 0) {
      if (leftX - 1 >= 0) {
        level.setCell({ x: leftX - 1, y: botY, layer, geo: GEO_TYPE.SOLID, material: material ?? undefined });
        level.setCell({ x: leftX - 1, y: botY - 1, layer, geo: GEO_TYPE.SLOPE_LEFT_UP, material: material ?? undefined });
        placed += 2;
      }
      if (rightX + 1 < level.width) {
        level.setCell({ x: rightX + 1, y: botY, layer, geo: GEO_TYPE.SOLID, material: material ?? undefined });
        level.setCell({ x: rightX + 1, y: botY - 1, layer, geo: GEO_TYPE.SLOPE_RIGHT_UP, material: material ?? undefined });
        placed += 2;
      }
    }
  }
  return { modifiedCells: placed };
}

export function sculptErodeEdges(level, {
  x1 = 1,
  y1 = 1,
  x2 = null,
  y2 = null,
  layers = [1],
  strength = 0.35,
  addSlopes = true,
  material = null,
  seed = 202,
} = {}) {
  const rng = mulberry32(seed);
  const minX = Math.max(1, Math.min(x1, x2 ?? level.width - 2));
  const maxX = Math.min(level.width - 2, Math.max(x1, x2 ?? level.width - 2));
  const minY = Math.max(1, Math.min(y1, y2 ?? level.height - 2));
  const maxY = Math.min(level.height - 2, Math.max(y1, y2 ?? level.height - 2));
  let eroded = 0;
  let slopes = 0;

  for (const layer of layers) {
    const candidates = [];
    for (let y = minY; y <= maxY; y++) {
      for (let x = minX; x <= maxX; x++) {
        const cell = level.getCell(layer, x, y);
        if (!isSolidGeo(cell.geo)) continue;
        // Skip cells carrying shortcuts/entrances/dens
        if (cell.objects.size > 0) continue;
        const airNeighbors =
          (level.getCell(layer, x - 1, y).geo === GEO_TYPE.AIR ? 1 : 0) +
          (level.getCell(layer, x + 1, y).geo === GEO_TYPE.AIR ? 1 : 0) +
          (level.getCell(layer, x, y - 1).geo === GEO_TYPE.AIR ? 1 : 0) +
          (level.getCell(layer, x, y + 1).geo === GEO_TYPE.AIR ? 1 : 0);
        if (airNeighbors >= 1 && airNeighbors <= 3) {
          candidates.push({ x, y, airNeighbors });
        }
      }
    }

    for (const c of candidates) {
      const chance = c.airNeighbors >= 2 ? strength * 1.15 : strength * 0.45;
      if (rng() < chance) {
        level.setCell({ x: c.x, y: c.y, layer, geo: GEO_TYPE.AIR });
        eroded++;
      }
    }
    if (addSlopes) {
      slopes += autoBevelSlopes(level, layer, minX, minY, maxX, maxY, material);
    }
  }
  return { erodedCells: eroded, slopesAdded: slopes };
}

/**
 * Generates multi-layer L2 + L3 architectural backdrop framing behind the L1 playfield
 * so rooms/arenas hit the Rain World 58:23:19 / 67:19:14 L1:L2:L3 depth target.
 */
export function sculptBackdropFraming(level, {
  style = 'ruin',
  l2Material = null,
  l3Material = null,
  skyWindowX1 = null,
  skyWindowX2 = null,
  pillarSpacing = 14,
  seed = 303,
} = {}) {
  const rng = mulberry32(seed);
  const w = level.width;
  const h = level.height;
  const defaults = {
    ruin: { l2: 'RainStone', l3: 'Chaotic Stone' },
    industrial: { l2: 'Dense Pipes', l3: 'BigMetal' },
    cavern: { l2: 'Rough Rock', l3: 'Cliff' },
    megastructure: { l2: 'SuperStructure', l3: 'SuperStructure2' },
    organic: { l2: 'ConcreteBricks', l3: 'Dense Pipes' },
  };
  const mat2 = l2Material || defaults[style]?.l2 || 'Concrete';
  const mat3 = l3Material || defaults[style]?.l3 || 'BigMetal';

  let l2Cells = 0;
  let l3Cells = 0;

  // 1. L2 Structural Framing: thick upper/lower masonry aprons + vertical structural ribs + arches
  const topApron = Math.max(4, Math.round(h * 0.22));
  const botApron = Math.max(5, Math.round(h * 0.24));
  l2Cells += sculptOrganicTerrain(level, {
    edge: 'top', x1: 0, x2: w - 1, y1: 0, y2: topApron + 3,
    minThickness: Math.max(2, topApron - 3), maxThickness: topApron + 2,
    roughness: style === 'industrial' ? 0.25 : 0.6, layers: [2], material: mat2, autoSlopes: true, seed: seed + 1,
  }).modifiedCells;
  l2Cells += sculptOrganicTerrain(level, {
    edge: 'bottom', x1: 0, x2: w - 1, y1: h - botApron - 4, y2: h - 1,
    minThickness: Math.max(3, botApron - 2), maxThickness: botApron + 3,
    roughness: style === 'industrial' ? 0.25 : 0.55, layers: [2], material: mat2, autoSlopes: true, seed: seed + 2,
  }).modifiedCells;

  // Side buttresses on L2
  l2Cells += level.fillRect(0, 0, Math.min(8, Math.round(w * 0.14)), h - 1, { layers: [2], geo: GEO_TYPE.SOLID, material: mat2 });
  l2Cells += level.fillRect(Math.max(0, w - 1 - Math.round(w * 0.14)), 0, w - 1, h - 1, { layers: [2], geo: GEO_TYPE.SOLID, material: mat2 });

  // Vertical L2 pillars / arched bays
  const step = Math.max(8, Math.trunc(pillarSpacing));
  for (let px = Math.round(step * 0.8); px < w - 6; px += step) {
    const inSky = skyWindowX1 !== null && skyWindowX2 !== null && px >= skyWindowX1 && px <= skyWindowX2;
    const isBroken = inSky || (style === 'ruin' && rng() < 0.45);
    const gapMid = Math.round(h * (0.38 + rng() * 0.24));
    l2Cells += sculptBuildPillar(level, {
      x: px + Math.round((rng() - 0.5) * 2),
      y1: 2,
      y2: h - 2,
      width: style === 'megastructure' ? 4 : 3,
      layers: [2],
      material: mat2,
      brokenGapY1: isBroken ? gapMid - 4 : null,
      brokenGapY2: isBroken ? gapMid + 4 : null,
      capital: true,
      baseFlare: true,
      seed: seed + px,
    }).modifiedCells;
  }

  // Horizontal L2 girder / aqueduct band
  const bandY = Math.round(h * (style === 'industrial' ? 0.34 : 0.26));
  for (let x = 3; x < w - 3; x++) {
    if (skyWindowX1 !== null && skyWindowX2 !== null && x >= skyWindowX1 + 2 && x <= skyWindowX2 - 2) continue;
    if (style === 'ruin' && rng() < 0.12) continue;
    level.setCell({ x, y: bandY, layer: 2, geo: GEO_TYPE.SOLID, material: mat2 });
    if (style === 'industrial' || style === 'megastructure') {
      level.setCell({ x, y: bandY + 1, layer: 2, geo: GEO_TYPE.SOLID, material: mat2 });
      l2Cells++;
    }
    l2Cells++;
  }

  // Carve dramatic L2 arches between pillars
  for (let ax = Math.round(step * 1.3); ax < w - 8; ax += step) {
    sculptCarveArch(level, {
      cx: ax,
      baseY: h - botApron + 2,
      radiusX: Math.max(3, Math.floor(step * 0.34)),
      radiusY: Math.max(4, Math.floor(h * 0.18)),
      legHeight: Math.max(4, Math.floor(h * 0.24)),
      archType: style === 'industrial' ? 'flat_vault' : 'round',
      layers: [2],
      autoSlopes: true,
      material: mat2,
    });
  }

  // 2. L3 Distant Megastructure / Skyline / Cavern Horizon Silhouettes
  const skyStart = skyWindowX1 ?? Math.round(w * 0.22);
  const skyEnd = skyWindowX2 ?? Math.round(w * 0.78);
  // Lower distant horizon foundation
  l3Cells += sculptOrganicTerrain(level, {
    edge: 'bottom', x1: 0, x2: w - 1, y1: Math.round(h * 0.55), y2: h - 1,
    minThickness: Math.round(h * 0.16), maxThickness: Math.round(h * 0.32),
    roughness: 0.45, layers: [3], material: mat3, autoSlopes: true, seed: seed + 19,
  }).modifiedCells;

  // Distant monolith towers / spires on L3 (leaving 18-25% sky breathing room!)
  const towerCount = Math.max(3, Math.round(w / 14));
  for (let i = 0; i < towerCount; i++) {
    const tx = Math.round(4 + (i + 0.3 + rng() * 0.4) * ((w - 8) / towerCount));
    const tw = 3 + Math.floor(rng() * 5);
    const inCenterWindow = tx >= skyStart && tx <= skyEnd;
    const topY = inCenterWindow
      ? Math.round(h * (0.28 + rng() * 0.28))
      : Math.round(h * (0.08 + rng() * 0.22));
    l3Cells += level.fillRect(
      Math.max(0, tx - Math.floor(tw / 2)),
      topY,
      Math.min(w - 1, tx + Math.floor(tw / 2)),
      h - 1,
      { layers: [3], geo: GEO_TYPE.SOLID, material: mat3 }
    );
    // Optional distant horizontal bridge connecting towers
    if (i > 0 && rng() < 0.55) {
      const bridgeY = Math.round(h * (0.45 + rng() * 0.2));
      l3Cells += level.fillRect(Math.max(0, tx - 10), bridgeY, tx, bridgeY + 1, {
        layers: [3], geo: GEO_TYPE.SOLID, material: mat3,
      });
    }
  }

  return { style, l2Material: mat2, l3Material: mat3, l2Cells, l3Cells };
}

/**
 * Edge-Aware Auto-Dressing:
 * Automatically detects exposed floor tops, ceiling undersides, vertical walls,
 * solid rims, or waterline zones and paints:
 * - Feathered, noise-modulated Effect intensity masks (never flat rectangular boxes!)
 * - Optional weathered secondary Material patches along those edges
 */
export function sculptAutoDressEdges(level, {
  target = 'floor_top', // floor_top | ceiling | wall | solid_rim | waterline | all_solid
  sourceLayer = 1,
  effectName = null,
  effectLayer = null,
  effectPlantColor = null,
  minIntensity = 45,
  maxIntensity = 100,
  reach = 2, // how many tiles outward/inward from the edge to feather
  coverage = 0.85,
  patchMaterial = null,
  patchLayers = null,
  x1 = 0,
  y1 = 0,
  x2 = null,
  y2 = null,
  seed = 404,
  catalog = null,
} = {}) {
  const rng = mulberry32(seed);
  const minX = Math.max(0, Math.min(x1, x2 ?? level.width - 1));
  const maxX = Math.min(level.width - 1, Math.max(x1, x2 ?? level.width - 1));
  const minY = Math.max(0, Math.min(y1, y2 ?? level.height - 1));
  const maxY = Math.min(level.height - 1, Math.max(y1, y2 ?? level.height - 1));

  const isBlock = (x, y) => {
    if (x < 0 || y < 0 || x >= level.width || y >= level.height) return true;
    return isAnyBlockGeo(level.getCell(sourceLayer, x, y).geo);
  };
  const isAir = (x, y) => {
    if (x < 0 || y < 0 || x >= level.width || y >= level.height) return false;
    const g = level.getCell(sourceLayer, x, y).geo;
    return g === GEO_TYPE.AIR || g === GEO_TYPE.PLATFORM;
  };

  // Waterline Y in 0-based top-down coordinates
  const waterY = level.hasWater && level.waterLevel >= 0
    ? level.height - 1 - level.waterLevel
    : Math.round(level.height * 0.82);

  const edgeCells = [];
  for (let y = minY; y <= maxY; y++) {
    for (let x = minX; x <= maxX; x++) {
      const solidHere = isBlock(x, y);
      if (target === 'floor_top') {
        if (solidHere && isAir(x, y - 1)) edgeCells.push({ x, y, dx: 0, dy: -1 });
      } else if (target === 'ceiling') {
        if (solidHere && isAir(x, y + 1)) edgeCells.push({ x, y, dx: 0, dy: 1 });
      } else if (target === 'wall') {
        if (solidHere && (isAir(x - 1, y) || isAir(x + 1, y))) {
          edgeCells.push({ x, y, dx: isAir(x - 1, y) ? -1 : 1, dy: 0 });
        }
      } else if (target === 'solid_rim') {
        if (solidHere && (isAir(x, y - 1) || isAir(x, y + 1) || isAir(x - 1, y) || isAir(x + 1, y))) {
          edgeCells.push({ x, y, dx: 0, dy: 0 });
        }
      } else if (target === 'waterline') {
        if (Math.abs(y - waterY) <= Math.max(2, reach) && (solidHere || isBlock(x, y + 1) || isBlock(x - 1, y) || isBlock(x + 1, y))) {
          edgeCells.push({ x, y, dx: 0, dy: 0 });
        }
      } else if (target === 'all_solid') {
        if (solidHere) edgeCells.push({ x, y, dx: 0, dy: 0 });
      } else {
        throw new Error(`Unknown auto_dress_edges target '${target}'`);
      }
    }
  }

  let effectIndex = null;
  let paintedEffectCells = 0;
  if (effectName) {
    const added = level.addEffect({
      name: effectName,
      fillValue: 0,
      layer: effectLayer,
      plantColor: effectPlantColor,
      seed: Math.abs(Math.trunc(seed)) % 500,
      catalog,
    });
    effectIndex = added.index;
    const mat = added.effect.matrix;
    const r = Math.max(0, Math.trunc(reach));

    for (const c of edgeCells) {
      if (rng() > coverage) continue;
      const baseVal = minIntensity + rng() * Math.max(0, maxIntensity - minIntensity);
      for (let step = -Math.min(1, r); step <= r; step++) {
        const px = c.dx !== 0 ? c.x + c.dx * step : c.x;
        const py = c.dy !== 0 ? c.y + c.dy * step : c.y;
        if (px < 0 || py < 0 || px >= level.width || py >= level.height) continue;
        const falloff = r > 0 ? Math.max(0.25, 1 - Math.abs(step) / (r + 1)) : 1;
        const val = Math.max(0, Math.min(100, Math.round(baseVal * falloff)));
        if (val > mat[px][py]) {
          if (mat[px][py] === 0) paintedEffectCells++;
          mat[px][py] = val;
        }
      }
    }
  }

  let materialCells = 0;
  if (patchMaterial) {
    const targetLayers = Array.isArray(patchLayers) && patchLayers.length ? patchLayers : [sourceLayer];
    for (const c of edgeCells) {
      if (rng() > coverage) continue;
      for (const l of targetLayers) {
        if (isAnyBlockGeo(level.getCell(l, c.x, c.y).geo)) {
          level.setCell({ x: c.x, y: c.y, layer: l, material: patchMaterial });
          materialCells++;
        }
      }
    }
  }

  return {
    target,
    detectedEdges: edgeCells.length,
    effectIndex,
    effectName,
    paintedEffectCells,
    patchMaterial,
    materialCells,
  };
}

/**
 * Adds a realistically sagging catenary Rained Rope prop between (x1, y1) and (x2, y2).
 */
export function sculptAddHangingRope(level, {
  name = 'Wire',
  x1,
  y1,
  x2,
  y2,
  sag = 3.5,
  depthOffset = 6,
  thickness = 1.5,
  releaseMode = 'none',
  segments = null,
  renderTime = 'preEffects',
  seed = 500,
  catalog = null,
} = {}) {
  const ax = Number(x1);
  const ay = Number(y1);
  const bx = Number(x2);
  const by = Number(y2);
  const dist = Math.hypot(bx - ax, by - ay);
  const count = Math.max(4, Math.min(80, Math.trunc(segments ?? Math.max(6, Math.round(dist * 1.4)))));
  const points = [];

  for (let i = 0; i < count; i++) {
    const t = i / (count - 1);
    // Parabolic catenary approximation: 4*t*(1-t) peaks at 1.0 in the center, 0 at ends
    const drop = 4 * t * (1 - t) * Number(sag);
    points.push({
      x: Number((ax + (bx - ax) * t).toFixed(3)),
      y: Number((ay + (by - ay) * t + drop).toFixed(3)),
    });
  }

  // Quad bounding the endpoints with minimal height for Rained's prop framing
  const dx = bx - ax;
  const dy = by - ay;
  const len = Math.max(0.001, Math.hypot(dx, dy));
  const nx = (-dy / len) * 0.75;
  const ny = (dx / len) * 0.75;
  const quad = [
    { x: ax + nx, y: ay + ny },
    { x: bx + nx, y: by + ny },
    { x: bx - nx, y: by - ny },
    { x: ax - nx, y: ay - ny },
  ];

  const added = level.addProp({
    name,
    quad,
    depthOffset,
    renderTime,
    seed,
    rope: {
      releaseMode,
      thickness: Number(thickness),
      points,
    },
    catalog,
  });

  return { propIndex: added.index, name: added.prop.name, pointCount: points.length, depthOffset: added.prop.depthOffset };
}

/**
 * Intelligently scatters curated props across depth bands with optional surface anchoring.
 */
export function sculptScatterProps(level, {
  props = [],
  x1 = 2,
  y1 = 2,
  x2 = null,
  y2 = null,
  count = 12,
  minDepth = 8,
  maxDepth = 24,
  minScale = 0.85,
  maxScale = 1.25,
  rotationRangeDeg = 12,
  anchor = 'any', // any | floor | ceiling | solid | air
  sourceLayer = 1,
  renderTime = 'preEffects',
  seed = 505,
  catalog = null,
} = {}) {
  if (!Array.isArray(props) || props.length === 0) throw new Error('scatter_props requires a non-empty props array');
  const rng = mulberry32(seed);
  const minX = Math.max(0, Math.min(x1, x2 ?? level.width - 1));
  const maxX = Math.min(level.width - 1, Math.max(x1, x2 ?? level.width - 1));
  const minY = Math.max(0, Math.min(y1, y2 ?? level.height - 1));
  const maxY = Math.min(level.height - 1, Math.max(y1, y2 ?? level.height - 1));

  // Pre-collect valid anchor positions
  const anchors = [];
  for (let y = minY; y <= maxY; y++) {
    for (let x = minX; x <= maxX; x++) {
      const g = level.getCell(sourceLayer, x, y).geo;
      const solidHere = isAnyBlockGeo(g);
      const aboveAir = y > 0 && level.getCell(sourceLayer, x, y - 1).geo === GEO_TYPE.AIR;
      const belowAir = y + 1 < level.height && level.getCell(sourceLayer, x, y + 1).geo === GEO_TYPE.AIR;
      if (anchor === 'floor' && solidHere && aboveAir) anchors.push({ x, y: y - 0.5 });
      else if (anchor === 'ceiling' && solidHere && belowAir) anchors.push({ x, y: y + 0.5 });
      else if (anchor === 'solid' && solidHere) anchors.push({ x, y });
      else if (anchor === 'air' && g === GEO_TYPE.AIR) anchors.push({ x, y });
    }
  }

  const placed = [];
  const minDist = Math.max(2, Math.sqrt(((maxX - minX + 1) * (maxY - minY + 1)) / Math.max(1, count * 2.2)));

  let attempts = 0;
  while (placed.length < count && attempts < count * 12) {
    attempts++;
    let cx, cy;
    if (anchor === 'any' || anchors.length === 0) {
      cx = minX + rng() * Math.max(1, maxX - minX);
      cy = minY + rng() * Math.max(1, maxY - minY);
    } else {
      const pick = anchors[Math.floor(rng() * anchors.length)];
      cx = pick.x + (rng() - 0.5) * 0.8;
      cy = pick.y + (rng() - 0.5) * 0.8;
    }

    if (placed.some((p) => Math.hypot(p.x - cx, p.y - cy) < minDist * 0.65)) continue;

    const propName = props[Math.floor(rng() * props.length)];
    const propDef = catalog?.props?.getByName(propName) ?? null;
    const scale = minScale + rng() * Math.max(0, maxScale - minScale);
    const depth = Math.round(minDepth + rng() * Math.max(0, maxDepth - minDepth));
    const rot = (rng() * 2 - 1) * rotationRangeDeg;
    const w = (propDef?.width ?? 4) * scale;
    const h = (propDef?.height ?? 4) * scale;

    const added = level.addProp({
      name: propName,
      x: Number(cx.toFixed(2)),
      y: Number(cy.toFixed(2)),
      width: Number(w.toFixed(2)),
      height: Number(h.toFixed(2)),
      rotationDeg: Number(rot.toFixed(1)),
      depthOffset: depth,
      variation: 1 + Math.floor(rng() * Math.max(1, propDef?.variationCount ?? 1)),
      renderTime,
      seed: Math.floor(rng() * 1000),
      catalog,
    });
    placed.push({ index: added.index, name: added.prop.name, x: cx, y: cy, depth });
  }

  return { placedCount: placed.length, props: placed.map((p) => ({ index: p.index, name: p.name, depth: p.depth })) };
}

export function applySculptOperations(level, operations = [], catalog = null) {
  if (!Array.isArray(operations)) throw new Error('operations must be an array');
  const results = [];

  for (let i = 0; i < operations.length; i++) {
    const op = operations[i];
    if (!op || typeof op !== 'object') throw new Error(`Sculpt op #${i} must be an object`);
    switch (op.op) {
      case 'organic_terrain':
        results.push({ index: i, op: op.op, ...sculptOrganicTerrain(level, op) });
        break;
      case 'carve_arch':
        results.push({ index: i, op: op.op, ...sculptCarveArch(level, op) });
        break;
      case 'build_pillar':
        results.push({ index: i, op: op.op, ...sculptBuildPillar(level, op) });
        break;
      case 'erode_edges':
        results.push({ index: i, op: op.op, ...sculptErodeEdges(level, op) });
        break;
      case 'backdrop_framing':
        results.push({ index: i, op: op.op, ...sculptBackdropFraming(level, op) });
        break;
      case 'auto_dress_edges':
        results.push({ index: i, op: op.op, ...sculptAutoDressEdges(level, { ...op, catalog }) });
        break;
      case 'add_hanging_rope':
        results.push({ index: i, op: op.op, ...sculptAddHangingRope(level, { ...op, catalog }) });
        break;
      case 'scatter_props':
        results.push({ index: i, op: op.op, ...sculptScatterProps(level, { ...op, catalog }) });
        break;
      default:
        throw new Error(`Unknown sculpt operation '${op.op}' at index ${i}`);
    }
  }
  return results;
}
