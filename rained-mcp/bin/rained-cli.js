#!/usr/bin/env node
import fs from 'node:fs';
import { invokeTool, TOOLS } from '../src/tools/index.js';

function parseArgs(argv) {
  const positionals = [];
  const flags = {};
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--') {
      positionals.push(...argv.slice(i + 1));
      break;
    }
    if (arg.startsWith('--')) {
      const eq = arg.indexOf('=');
      if (eq !== -1) {
        flags[arg.slice(2, eq)] = arg.slice(eq + 1);
      } else {
        const key = arg.slice(2);
        const next = argv[i + 1];
        if (next === undefined || (next.startsWith('--') && next.length > 2)) {
          flags[key] = true;
        } else {
          flags[key] = next;
          i++;
        }
      }
    } else if (arg === '-h') {
      flags.help = true;
    } else if (arg === '-v') {
      flags.version = true;
    } else {
      positionals.push(arg);
    }
  }
  return { positionals, flags };
}

function asBool(v, def = undefined) {
  if (v === undefined) return def;
  if (typeof v === 'boolean') return v;
  const s = String(v).toLowerCase();
  if (s === 'true' || s === '1' || s === 'yes') return true;
  if (s === 'false' || s === '0' || s === 'no') return false;
  return def;
}

function asNumOpt(v, def = undefined) {
  if (v === undefined) return def;
  const n = Number(v);
  if (!Number.isFinite(n)) throw new Error(`Expected numeric value, got '${v}'`);
  return n;
}

function asListOpt(v) {
  if (v === undefined) return undefined;
  return String(v).split(',').map((s) => s.trim()).filter(Boolean);
}

function printHelp() {
  console.log(`rained-cli v1.0.0 — CLI for Rained Level Editor & Rain World Region Workflows

Usage:
  rained-cli <group> <subcommand> [args...] [--json] [--data-dir <path>]

Commands:
  env                                     Show Rained paths, catalog counts, and bridge status
  tools                                   List all MCP tool names and descriptions
  call <toolName> [--args '<json>' | --args-file <path>]
                                          Invoke any MCP tool directly by name

  catalog categories <tiles|props|effects|materials>
  catalog search [query] [--kind tiles|props|effects|materials|all] [--category <cat>] [--type <tp>] [--tag <tag>] [--limit N]

  room create <filePath> [--width 72] [--height 43] [--preset empty_box|solid|air] [--material Concrete]
  room inspect <filePath>                 Inspect Rained .txt/.rwlz or rendered game room .txt
  room ascii <filePath> [--layer 1|2|3|composite] [--playable-only] [--show-cameras] [--x N --y N --width N --height N]
  room geo <filePath> <set_cell|fill_rect|carve_rect|add_beam|build_shortcut> [options...]
  room tile <filePath> <place|remove> --x N --y N [--layer 1] [--tile <name>] [--mode normal|force|geometry]
  room prop <filePath> <add|remove> [--name <name> --x N --y N --width N --height N --depth N] [--index N]
  room effect <filePath> <add|paint_rect|remove> [--name <name>] [--index N --x1 N --y1 N --x2 N --y2 N --value 100]
  room camera <filePath> <add|move|remove|auto_tile> [--x N --y N --index N]
  room env <filePath> [--water-level N | --no-water] [--sunlight true|false] [--light-angle N] [--material <name>] [--tile-seed N]
  room batch <filePath> --ops '<jsonArray>' | --ops-file <path>
  room lightmap <filePath> --ops '<jsonArray>' | --ops-file <path>
  room sculpt <filePath> --ops '<jsonArray>' | --ops-file <path>
  room lint <filePath> [--world <world_XX.txt>] [--room-name <NAME>]
  room render <levelPath> [--out-dir <dir>] [--data-dir <dir>] [--threads N] [--timeout-ms N]
  room preview <renderedPngPath> [--palette 0] [--fade-palette N --fade-strength 0.3] [--effect-a 7 --effect-b 6] [--darkness 0] [--out <pngPath>]

  region inspect <world_XX.txt> [--filter <substr>]
  region edit <world_XX.txt> <init|upsert_room|remove_room|connect_rooms|add_creature|add_conditional_link|add_bat_blockage> [options...]
  region validate <world_XX.txt> [--rooms-dir <dir>]
  region file <properties|map|locks> <filePath> <inspect|set_property|add_subregion|set_gate_lock|set_map_room> [options...]

  bridge status [--bridge-dir <dir>]
  bridge send <command> [--args '<json>'] [--bridge-dir <dir>] [--timeout-ms N]

Global flags:
  --json                                  Print structured JSON output
  --data-dir <path>                       Override Drizzle Data directory
  --rained-dir <path>                     Override Rained installation directory
  --bridge-dir <path>                     Override Live Lua Bridge IPC directory
`);
}

function printOutput(data, asJson, customPretty = null) {
  if (asJson) {
    console.log(JSON.stringify(data, null, 2));
  } else if (customPretty) {
    console.log(customPretty(data));
  } else {
    console.log(JSON.stringify(data, null, 2));
  }
}

async function main() {
  const { positionals, flags } = parseArgs(process.argv.slice(2));
  if (flags.version) {
    console.log('rained-cli 1.0.0');
    return;
  }
  if (flags.help || positionals.length === 0) {
    printHelp();
    return;
  }

  const asJson = Boolean(flags.json);
  const common = {};
  if (flags['data-dir']) common.dataDir = flags['data-dir'];
  if (flags['rained-dir']) common.rainedDir = flags['rained-dir'];
  if (flags['bridge-dir']) common.bridgeDir = flags['bridge-dir'];

  const [group, sub, ...rest] = positionals;

  if (group === 'env') {
    const res = await invokeTool('rained_env_info', common);
    printOutput(res, asJson, (d) => [
      `Rained Dir:   ${d.config.rainedDir || '(not found)'}`,
      `Console Exe:  ${d.config.rainedConsoleExe || '(not found)'}`,
      `Drizzle Data: ${d.config.dataDir || '(not configured — built-in/bootstrap mode)'}`,
      `Catalog:      ${d.catalog.counts.materials} materials, ${d.catalog.counts.tiles} tiles, ${d.catalog.counts.props} props, ${d.catalog.counts.effects} effects`,
      `Live Bridge:  ${d.bridge.connected ? 'CONNECTED' : 'disconnected'} (${d.config.bridgeDir})`,
    ].join('\n'));
    return;
  }

  if (group === 'tools') {
    const list = TOOLS.map((t) => ({ name: t.name, description: t.description }));
    printOutput(list, asJson, (items) => items.map((t) => `- ${t.name}: ${t.description}`).join('\n'));
    return;
  }

  if (group === 'call') {
    if (!sub) throw new Error('Usage: rained-cli call <toolName> [--args \'<json>\' | --args-file <path>]');
    let toolArgs = {};
    if (flags['args-file']) toolArgs = JSON.parse(fs.readFileSync(flags['args-file'], 'utf8'));
    else if (flags.args) toolArgs = JSON.parse(flags.args);
    const res = await invokeTool(sub, { ...common, ...toolArgs });
    printOutput(res, true);
    return;
  }

  if (group === 'catalog') {
    if (sub === 'categories') {
      const kind = rest[0] || flags.kind || 'tiles';
      const res = await invokeTool('rained_catalog_categories', { ...common, kind });
      printOutput(res, asJson, (d) =>
        `${d.kind} categories (${d.categories.length}):\n` +
        d.categories.map((c) => `  [${c.index}] ${c.name} (${c.count})`).join('\n')
      );
      return;
    }
    if (sub === 'search') {
      const query = rest[0] ?? flags.query ?? '';
      const res = await invokeTool('rained_catalog_search', {
        ...common,
        kind: flags.kind || 'all',
        query,
        category: flags.category || '',
        type: flags.type || '',
        tag: flags.tag || '',
        limit: asNumOpt(flags.limit, 50),
        offset: asNumOpt(flags.offset, 0),
      });
      printOutput(res, asJson, (d) =>
        `Found ${d.total} match(es) (showing ${d.items.length}):\n` +
        d.items.map((x) => {
          if (x.kind === 'tile') return `  [tile] ${x.name} (${x.width}x${x.height}, ${x.type}) — ${x.category}`;
          if (x.kind === 'prop') return `  [prop] ${x.name} (${x.type}, depth=${x.depth}) — ${x.category}`;
          if (x.kind === 'effect') return `  [effect] ${x.name} (${x.type}) — ${x.group}`;
          return `  [material] ${x.name} (#${x.id}) — ${x.category}`;
        }).join('\n')
      );
      return;
    }
    throw new Error(`Unknown catalog subcommand '${sub}'`);
  }

  if (group === 'room') {
    const filePath = rest[0] ?? flags.file;
    if (!filePath) throw new Error(`Missing <filePath> for 'room ${sub}'`);

    if (sub === 'create') {
      const res = await invokeTool('rained_room_create', {
        ...common,
        filePath,
        width: asNumOpt(flags.width, 72),
        height: asNumOpt(flags.height, 43),
        preset: flags.preset || 'empty_box',
        defaultMaterial: flags.material || 'Concrete',
        tileSeed: asNumOpt(flags['tile-seed'], 100),
        hasSunlight: asBool(flags.sunlight, true),
        autoCameras: asBool(flags['auto-cameras'], true),
      });
      printOutput(res, asJson, (d) => `Created ${d.path} (${d.width}x${d.height}, ${d.cameras} camera(s), lightmap=${d.lightMapPath})`);
      return;
    }

    if (sub === 'inspect') {
      const res = await invokeTool('rained_room_inspect', { ...common, filePath });
      printOutput(res, asJson, (d) => {
        if (d.format === 'rendered_game_room') {
          return `${d.roomName} (rendered) ${d.width}x${d.height} | cameras=${d.cameraCount} | water=${d.hasWater ? d.waterLevel : 'off'} | exits=${d.counts.roomExits} dens=${d.counts.creatureDens}`;
        }
        return [
          `Room: ${d.name} (${d.width}x${d.height}, playable ${d.playableBounds.xMin}..${d.playableBounds.xMax} x ${d.playableBounds.yMin}..${d.playableBounds.yMax})`,
          `Material: ${d.defaultMaterial} | Seed: ${d.tileSeed} | Sunlight: ${d.light.hasSunlight} | Water: ${d.water.hasWater ? d.water.waterLevel : 'off'}`,
          `Cameras: ${d.counts.cameras} | TileHeads: ${d.counts.tileHeads} | Props: ${d.counts.props} | Effects: ${d.counts.effects}`,
          `Nodes: ${d.nodes.exitCount} exit(s), ${d.nodes.denCount} den(s), ${d.nodes.scavengerHoleCount} scav hole(s) (total=${d.nodes.total})`,
        ].join('\n');
      });
      return;
    }

    if (sub === 'ascii') {
      const layer = flags.layer === 'composite' ? 'composite' : asNumOpt(flags.layer, 1);
      const res = await invokeTool('rained_room_ascii', {
        ...common,
        filePath,
        layer,
        playableOnly: Boolean(flags['playable-only']),
        showCameras: Boolean(flags['show-cameras']),
        x: asNumOpt(flags.x),
        y: asNumOpt(flags.y),
        width: asNumOpt(flags.width),
        height: asNumOpt(flags.height),
        rulers: asBool(flags.rulers, true),
        legend: asBool(flags.legend, true),
      });
      printOutput(res, asJson, (d) => d.ascii);
      return;
    }

    if (sub === 'geo') {
      const action = rest[1] ?? flags.action;
      if (!action) throw new Error('Usage: rained-cli room geo <filePath> <set_cell|fill_rect|carve_rect|add_beam|build_shortcut> [options]');
      const res = await invokeTool('rained_room_edit_geometry', {
        ...common,
        filePath,
        action,
        layer: asNumOpt(flags.layer, 1),
        layers: flags.layers ? asListOpt(flags.layers).map(Number) : undefined,
        x: asNumOpt(flags.x),
        y: asNumOpt(flags.y),
        x1: asNumOpt(flags.x1),
        y1: asNumOpt(flags.y1),
        x2: asNumOpt(flags.x2),
        y2: asNumOpt(flags.y2),
        geo: flags.geo,
        addObjects: asListOpt(flags['add-objects']),
        removeObjects: asListOpt(flags['remove-objects']),
        setObjects: asListOpt(flags['set-objects']),
        material: flags.material,
        hollow: Boolean(flags.hollow),
        entranceX: asNumOpt(flags['entrance-x'] ?? flags.x),
        entranceY: asNumOpt(flags['entrance-y'] ?? flags.y),
        openSide: flags['open-side'] || 'right',
        endpointType: flags['endpoint-type'] || 'entrance',
        length: asNumOpt(flags.length, 4),
        openWithPlatform: Boolean(flags['open-with-platform']),
      });
      printOutput(res, asJson);
      return;
    }

    if (sub === 'tile') {
      const action = rest[1] ?? flags.action;
      const res = await invokeTool('rained_room_edit_tile', {
        ...common,
        filePath,
        action,
        tileName: flags.tile || flags.name,
        x: asNumOpt(flags.x),
        y: asNumOpt(flags.y),
        layer: asNumOpt(flags.layer, 1),
        mode: flags.mode || 'normal',
        removeGeometry: Boolean(flags['remove-geo']),
      });
      printOutput(res, asJson);
      return;
    }

    if (sub === 'prop') {
      const action = rest[1] ?? flags.action;
      const res = await invokeTool('rained_room_edit_prop', {
        ...common,
        filePath,
        action,
        name: flags.name,
        index: asNumOpt(flags.index),
        x: asNumOpt(flags.x),
        y: asNumOpt(flags.y),
        width: asNumOpt(flags.width),
        height: asNumOpt(flags.height),
        rotationDeg: asNumOpt(flags.rotation, 0),
        depthOffset: asNumOpt(flags.depth, 0),
        renderOrder: asNumOpt(flags['render-order'], 0),
        seed: asNumOpt(flags.seed, 500),
        renderTime: flags['render-time'] || 'preEffects',
        variation: asNumOpt(flags.variation, 1),
        applyColor: Boolean(flags['apply-color']),
      });
      printOutput(res, asJson);
      return;
    }

    if (sub === 'effect') {
      const action = rest[1] ?? flags.action;
      const res = await invokeTool('rained_room_edit_effect', {
        ...common,
        filePath,
        action,
        name: flags.name,
        effectIndex: asNumOpt(flags.index),
        x1: asNumOpt(flags.x1),
        y1: asNumOpt(flags.y1),
        x2: asNumOpt(flags.x2),
        y2: asNumOpt(flags.y2),
        value: asNumOpt(flags.value, 100),
        fillValue: asNumOpt(flags['fill-value']),
        layer: flags.layer,
        plantColor: flags['plant-color'],
        seed: asNumOpt(flags.seed),
      });
      printOutput(res, asJson);
      return;
    }

    if (sub === 'camera') {
      const action = rest[1] ?? flags.action;
      const res = await invokeTool('rained_room_edit_camera', {
        ...common,
        filePath,
        action,
        index: asNumOpt(flags.index),
        x: asNumOpt(flags.x),
        y: asNumOpt(flags.y),
        overlapX: asNumOpt(flags['overlap-x'], 6),
        overlapY: asNumOpt(flags['overlap-y'], 4),
      });
      printOutput(res, asJson);
      return;
    }

    if (sub === 'env') {
      const res = await invokeTool('rained_room_edit_env', {
        ...common,
        filePath,
        hasWater: flags['no-water'] ? false : asBool(flags['has-water']),
        waterLevel: asNumOpt(flags['water-level']),
        isWaterInFront: asBool(flags['water-in-front']),
        hasSunlight: asBool(flags.sunlight),
        lightAngle: asNumOpt(flags['light-angle']),
        lightDistance: asNumOpt(flags['light-distance']),
        defaultMaterial: flags.material,
        tileSeed: asNumOpt(flags['tile-seed']),
      });
      printOutput(res, asJson);
      return;
    }

    if (sub === 'batch') {
      const ops = flags['ops-file']
        ? JSON.parse(fs.readFileSync(flags['ops-file'], 'utf8'))
        : JSON.parse(flags.ops || '[]');
      const res = await invokeTool('rained_room_batch', { ...common, filePath, operations: ops });
      printOutput(res, asJson);
      return;
    }

    if (sub === 'lightmap') {
      const ops = flags['ops-file']
        ? JSON.parse(fs.readFileSync(flags['ops-file'], 'utf8'))
        : JSON.parse(flags.ops || '[]');
      const res = await invokeTool('rained_room_edit_lightmap', { ...common, filePath, operations: ops });
      printOutput(res, asJson, (d) =>
        `Updated lightmap ${d.lightMapPath} (${d.appliedCount} ops) — Sunlit=${d.stats.sunlitPercent}% / Shaded=${d.stats.shadedPercent}%`
      );
      return;
    }

    if (sub === 'sculpt') {
      const ops = flags['ops-file']
        ? JSON.parse(fs.readFileSync(flags['ops-file'], 'utf8'))
        : JSON.parse(flags.ops || '[]');
      const res = await invokeTool('rained_room_sculpt', { ...common, filePath, operations: ops });
      printOutput(res, asJson);
      return;
    }

    if (sub === 'preview') {
      const res = await invokeTool('rained_room_preview', {
        ...common,
        renderedPngPath: filePath,
        outputPath: flags.out || flags.output || null,
        palette: flags.palette !== undefined ? (/^\-?\d+$/.test(String(flags.palette)) ? Number(flags.palette) : flags.palette) : 0,
        fadePalette: flags['fade-palette'] !== undefined ? (/^\-?\d+$/.test(String(flags['fade-palette'])) ? Number(flags['fade-palette']) : flags['fade-palette']) : null,
        fadeStrength: asNumOpt(flags['fade-strength'], 0),
        effectColorA: asNumOpt(flags['effect-a'], 1),
        effectColorB: asNumOpt(flags['effect-b'], 4),
        darkness: asNumOpt(flags.darkness, 0),
        fogBoost: asNumOpt(flags['fog-boost'], 0.08),
      });
      printOutput(res, asJson, (d) => {
        const m = d.tasteMetrics;
        return [
          `Preview: ${d.previewPng} (${d.width}x${d.height}, ${d.bytes} bytes)`,
          `Palette: ${d.palettePath}`,
          `Metrics: Sky=${m.skyPercent}% | L1:L2:L3=${m.archDepthRatio.l1Percent}:${m.archDepthRatio.l2Percent}:${m.archDepthRatio.l3Percent} (Backdrop=${m.archDepthRatio.backdropPercent}%) | Sunlit=${m.chiaroscuro.sunlitPercent}% / Shaded=${m.chiaroscuro.shadedPercent}% | C0:C1:C2=${m.materialBands.c0Percent}:${m.materialBands.c1Percent}:${m.materialBands.c2Percent} | Effect=${m.effectPixelPercent}% | Thirds(T/M/B)=${m.verticalThirdsL1.topPercent}/${m.verticalThirdsL1.midPercent}/${m.verticalThirdsL1.bottomPercent}%`,
        ].join('\n');
      });
      return;
    }

    if (sub === 'lint') {
      const res = await invokeTool('rained_room_lint', {
        ...common,
        filePath,
        worldFile: flags.world,
        roomName: flags['room-name'],
      });
      printOutput(res, asJson, (d) => {
        const header = `${d.valid ? 'PASS' : 'FAIL'} (${d.errorCount} error(s), ${d.warningCount} warning(s)) — exits=${d.nodes.exitCount}, dens=${d.nodes.denCount}`;
        const lines = d.issues.map((i) => `  [${i.severity.toUpperCase()}] ${i.code}: ${i.message}`);
        return [header, ...lines].join('\n');
      });
      if (!res.valid) process.exitCode = 1;
      return;
    }

    if (sub === 'render') {
      const res = await invokeTool('rained_room_render', {
        ...common,
        levelPath: filePath,
        outputDir: flags['out-dir'] || flags.out || null,
        threads: asNumOpt(flags.threads),
        timeoutMs: asNumOpt(flags['timeout-ms'], 120000),
      });
      printOutput(res, asJson, (d) =>
        `Rendered ${d.levelName} in ${d.elapsedMs}ms\n` +
        `  Geometry: ${d.outputTxt} (${d.outputTxtBytes} bytes)\n` +
        d.outputPngs.map((p) => `  Screen:   ${p.path} (${p.width}x${p.height}, ${p.bytes} bytes)`).join('\n')
      );
      return;
    }

    throw new Error(`Unknown room subcommand '${sub}'`);
  }

  if (group === 'region') {
    if (sub === 'inspect') {
      const worldFile = rest[0];
      const res = await invokeTool('rained_region_world_inspect', { ...common, worldFile, roomFilter: flags.filter });
      printOutput(res, asJson, (d) =>
        `World: ${d.path}\n` +
        `Rooms=${d.counts.rooms} Shelters=${d.counts.shelters} Gates=${d.counts.gates} Creatures=${d.counts.creatures} CondLinks=${d.counts.conditionalLinks}`
      );
      return;
    }

    if (sub === 'edit') {
      const worldFile = rest[0];
      const action = rest[1];
      const res = await invokeTool('rained_region_world_edit', {
        ...common,
        worldFile,
        action,
        name: flags.name,
        connections: asListOpt(flags.connections),
        tags: asListOpt(flags.tags),
        roomA: flags['room-a'],
        roomB: flags['room-b'],
        slotA: asNumOpt(flags['slot-a']),
        slotB: asNumOpt(flags['slot-b']),
        room: flags.room,
        spawns: asListOpt(flags.spawns),
        slugcats: asListOpt(flags.slugcats),
        lineage: Boolean(flags.lineage),
        den: asNumOpt(flags.den),
        kind: flags.kind,
        slugcat: flags.slugcat,
        fromOrIndex: flags.from,
        to: flags.to,
      });
      printOutput(res, asJson);
      return;
    }

    if (sub === 'validate') {
      const worldFile = rest[0];
      const res = await invokeTool('rained_region_validate', {
        ...common,
        worldFile,
        roomsDir: flags['rooms-dir'],
      });
      printOutput(res, asJson, (d) => {
        const hdr = `${d.valid ? 'PASS' : 'FAIL'} (${d.errorCount} error(s), ${d.warningCount} warning(s)) — ${d.roomCount} rooms checked, ${d.roomFileChecks.length} room files verified`;
        const lines = d.issues.map((i) => `  [${i.severity.toUpperCase()}] ${i.code}: ${i.message}`);
        return [hdr, ...lines].join('\n');
      });
      if (!res.valid) process.exitCode = 1;
      return;
    }

    if (sub === 'file') {
      const [fileType, filePath, action] = rest;
      const res = await invokeTool('rained_region_file', {
        ...common,
        fileType,
        filePath,
        action,
        key: flags.key,
        value: flags.value,
        subregion: flags.subregion,
        gate: flags.gate,
        leftKarma: flags['left-karma'],
        rightKarma: flags['right-karma'],
        swapMapSymbol: Boolean(flags['swap-map-symbol']),
        prefix: flags.prefix || '',
        roomName: flags.room,
        canonX: asNumOpt(flags.x),
        canonY: asNumOpt(flags.y),
        layer: asNumOpt(flags.layer, 0),
      });
      printOutput(res, asJson);
      return;
    }

    throw new Error(`Unknown region subcommand '${sub}'`);
  }

  if (group === 'bridge') {
    if (sub === 'status') {
      const res = await invokeTool('rained_bridge_status', common);
      printOutput(res, asJson);
      return;
    }
    if (sub === 'send') {
      const command = rest[0];
      const cmdArgs = flags.args ? JSON.parse(flags.args) : {};
      const res = await invokeTool('rained_bridge_send', {
        ...common,
        command,
        args: cmdArgs,
        timeoutMs: asNumOpt(flags['timeout-ms'], 5000),
      });
      printOutput(res, asJson);
      return;
    }
    throw new Error(`Unknown bridge subcommand '${sub}'`);
  }

  throw new Error(`Unknown command '${group}'. Run 'rained-cli --help' for usage.`);
}

main().catch((err) => {
  console.error(`Error: ${err.message}`);
  process.exitCode = 1;
});
