#!/usr/bin/env node
import fs from 'node:fs';
import { spawn } from 'node:child_process';
import { invokeTool, TOOLS } from '../src/tools/index.js';
import { startWorkbench, stopWorkbench } from '../src/workbench/server.js';

const BOOLEAN_FLAGS = new Set([
  'json',
  'help',
  'version',
  'playable-only',
  'show-cameras',
  'hollow',
  'open-with-platform',
  'remove-geo',
  'apply-color',
  'no-water',
  'lineage',
  'swap-map-symbol',
  'no-playtest',
  'no-lightmap',
  'no-cameras',
  'no-grid',
  'include-grid',
  'include-cells',
  'include-svg',
  'list',
  'filter-by-source',
  'open',
  'overwrite',
  'deploy',
  'force-deploy',
  'build-cs',
  'no-thumbnail',
  'errors-only',
  'only-errors',
  'clear',
  'clear-bridge-events',
  'no-splash',
  'new-instance',
  'fallback',
]);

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
        if (
          next === undefined ||
          (next.startsWith('--') && next.length > 2) ||
          (BOOLEAN_FLAGS.has(key) && next !== 'true' && next !== 'false')
        ) {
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

function parsePaletteOpt(v, def = undefined) {
  if (v === undefined) return def;
  return /^-?\d+$/.test(String(v)) ? Number(v) : String(v);
}

function openLocalBrowser(url) {
  if (!/^http:\/\/127\.0\.0\.1:\d+$/.test(url)) return;
  try {
    if (process.platform === 'win32') {
      const child = spawn('cmd', ['/c', 'start', '', url], { detached: true, stdio: 'ignore', windowsHide: true });
      child.unref();
    } else if (process.platform === 'darwin') {
      const child = spawn('open', [url], { detached: true, stdio: 'ignore' });
      child.unref();
    } else {
      const child = spawn('xdg-open', [url], { detached: true, stdio: 'ignore' });
      child.unref();
    }
  } catch {
    // non-fatal
  }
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
  room mockup <filePath|--world world_XX.txt> [--out <png|svg>] [--palette N] [--scale 8] [--no-playtest] [--no-lightmap] [--no-cameras] [--no-grid] [--map <map_XX.txt>]
  room playtest <filePath> [--include-grid] [--include-cells]
  room snapshot <filePath> [create|save|list] [--label <name>] [--list] [--workflow-dir <dir>]
  room diff <beforeFile> <afterFile>
  room lint <filePath> [--world <world_XX.txt>] [--room-name <NAME>]
  room render <levelPath> [--out-dir <dir>] [--data-dir <dir>] [--threads N] [--timeout-ms N]
  room preview <renderedPngPath> [--palette 0] [--fade-palette N --fade-strength 0.3] [--effect-a 7 --effect-b 6] [--darkness 0] [--out <pngPath>]

  region inspect <world_XX.txt> [--filter <substr>]
  region edit <world_XX.txt> <init|upsert_room|remove_room|connect_rooms|add_creature|add_conditional_link|add_bat_blockage> [options...]
  region validate <world_XX.txt> [--rooms-dir <dir>]
  region file <properties|map|locks> <filePath> <inspect|set_property|add_subregion|set_gate_lock|set_map_room> [options...]

  workbench <targetPath> [--rendered <dir>] [--workflow <dir>] [--port <n>] [--engine <auto|arena-studio|fallback>] [--fallback] [--open]
  workflow <init|status|advance|pins|uat> <projectDir> [options...]
  mod package <projectDir> [--deploy] [--build-cs] [--palette N] [--no-thumbnail] [--rain-world-dir <dir>]
  mod logs [--mod-id <id>] [--query <substr>] [--errors-only] [--tail 80] [--rain-world-dir <dir>]

  bridge status [--bridge-dir <dir>]
  bridge check [--rained-dir <dir>]
  bridge launch [filePath] [--no-splash] [--new-instance] [--rained-dir <dir>] [--bridge-dir <dir>]
  bridge events [--clear] [--type <user_pin|user_saved>] [--limit 100] [--bridge-dir <dir>]
  bridge send <command> [--args '<json>'] [--bridge-dir <dir>] [--timeout-ms N]

Global flags:
  --json                                  Print structured JSON output
  --data-dir <path>                       Override Drizzle Data directory
  --rained-dir <path>                     Override Rained installation directory
  --rain-world-dir <path>                 Override Rain World installation directory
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
  if (flags['rain-world-dir']) common.rainWorldDir = flags['rain-world-dir'];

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
    if (sub === 'mockup') {
      const worldPath = flags.world || null;
      const filePath = rest[0] ?? flags.file ?? null;
      if (!filePath && !worldPath) {
        throw new Error('Usage: rained-cli room mockup <filePath> [--out <png>] [--palette N] | --world <world_XX.txt> [--out <svg>]');
      }
      const res = await invokeTool('rained_room_mockup', {
        ...common,
        ...(filePath ? { filePath } : {}),
        ...(worldPath ? { worldPath } : {}),
        mapFile: flags.map || undefined,
        outPath: flags.out || flags.output || undefined,
        palette: parsePaletteOpt(flags.palette),
        scale: asNumOpt(flags.scale, 8),
        showPlaytest: flags['no-playtest'] ? false : asBool(flags.playtest, true),
        showLightmap: flags['no-lightmap'] ? false : asBool(flags.lightmap, true),
        showCameras: flags['no-cameras'] ? false : asBool(flags.cameras, true),
        showGrid: flags['no-grid'] ? false : asBool(flags.grid, true),
        title: flags.title,
        includeSvg: Boolean(flags['include-svg']),
      });
      printOutput(res, asJson, (d) => {
        if (d.mode === 'region_svg') {
          return `Region SVG: ${d.outPath || '(inline)'} (${d.roomCount} rooms, ${d.edgeCount} links, shelters=${d.stats.shelters}, gates=${d.stats.gates}, ${d.svgBytes} bytes)`;
        }
        const play = d.playtestSummary ? ` | ${d.playtestSummary.summary}` : '';
        return `Mockup PNG: ${d.outPath} (${d.width}x${d.height}, scale=${d.scale}, ${d.bytes} bytes, ${d.elapsedMs}ms)${play}`;
      });
      return;
    }

    if (sub === 'snapshot') {
      const SNAP_ACTIONS = new Set(['create', 'save', 'list']);
      let action = flags.list ? 'list' : 'create';
      let targetFile = rest[0] ?? flags.file ?? null;
      if (targetFile && SNAP_ACTIONS.has(targetFile.toLowerCase())) {
        action = targetFile.toLowerCase();
        targetFile = rest[1] ?? flags.file ?? null;
      } else if (rest[1] && SNAP_ACTIONS.has(rest[1].toLowerCase())) {
        action = rest[1].toLowerCase();
      }
      if (action !== 'list' && !targetFile) {
        throw new Error('Usage: rained-cli room snapshot <filePath> [create|save|list] [--label <name>] [--list] [--workflow-dir <dir>]');
      }
      const res = await invokeTool('rained_room_snapshot', {
        ...common,
        action,
        filePath: targetFile || undefined,
        label: flags.label || 'snapshot',
        notes: flags.notes,
        workflowDir: flags['workflow-dir'],
        filterBySource: Boolean(flags['filter-by-source']),
        limit: asNumOpt(flags.limit, 50),
      });
      printOutput(res, asJson, (d) => {
        if (d.action === 'list') {
          if (d.count === 0) return 'Snapshots (0): none found';
          return (
            `Snapshots (${d.count}):\n` +
            d.snapshots.map((s) => `  - ${s.id} [${s.label}] ${s.createdAt} -> ${s.snapshotFilePath}`).join('\n')
          );
        }
        return `Snapshot created: ${d.id} (${d.label}) -> ${d.snapshotFilePath} [sha256=${String(d.sha256 || '').slice(0, 12)}]`;
      });
      return;
    }

    if (sub === 'diff') {
      const beforePath = rest[0] ?? flags.before;
      const afterPath = rest[1] ?? flags.after;
      if (!beforePath || !afterPath) {
        throw new Error('Usage: rained-cli room diff <beforeFile> <afterFile>');
      }
      const res = await invokeTool('rained_room_diff', { ...common, beforePath, afterPath });
      printOutput(res, asJson, (d) => {
        if (d.identical) return `Identical: no differences between ${d.beforePath} and ${d.afterPath}`;
        return `Diff (${d.summary.length} change group(s)):\n` + d.summary.map((line) => `  - ${line}`).join('\n');
      });
      return;
    }

    const filePath = rest[0] ?? flags.file;
    if (!filePath) throw new Error(`Missing <filePath> for 'room ${sub}'`);

    if (sub === 'playtest') {
      const res = await invokeTool('rained_room_playtest', {
        ...common,
        filePath,
        includeGrid: Boolean(flags['include-grid']),
        includeCells: Boolean(flags['include-cells']),
      });
      printOutput(res, asJson, (d) => {
        const hdr = `Playtest: ${d.summary}`;
        const lines = (d.issues || []).map(
          (i) => `  [${String(i.severity || 'info').toUpperCase()}] ${i.code}${i.x !== undefined ? ` @(${i.x},${i.y})` : ''}: ${i.message}`
        );
        return [hdr, ...lines].join('\n');
      });
      return;
    }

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

  if (group === 'workbench') {
    const targetPath = sub ?? flags.room ?? flags.project ?? null;
    if (!targetPath) {
      throw new Error('Usage: rained-cli workbench <targetPath> [--rendered <dir>] [--workflow <dir>] [--port <n>] [--engine <auto|arena-studio|fallback>] [--fallback] [--open]');
    }
    const engine = flags.fallback ? 'fallback' : (flags.engine || 'auto');
    const port = flags.port !== undefined ? asNumOpt(flags.port, 4173) : undefined;
    const info = await startWorkbench({
      targetPath,
      renderedDir: flags.rendered || undefined,
      workflowDir: flags.workflow || undefined,
      arenaStudioDir: flags['studio-dir'] || undefined,
      engine,
      port,
      configOverrides: common,
    });
    const payload = {
      ok: true,
      engine: info.engine,
      url: info.url,
      host: info.host,
      port: info.port,
      pid: info.pid,
      roomPath: info.roomPath,
      projectDir: info.projectDir,
      renderedDir: info.renderedDir,
      workflowDir: info.workflowDir,
      ...(info.studioDir ? { studioDir: info.studioDir } : {}),
      ...(info.arenaStudio ? { arenaStudio: info.arenaStudio } : {}),
    };
    if (asJson) {
      console.log(JSON.stringify(payload));
    } else {
      const label = info.engine === 'arena-studio'
        ? 'Rain World Arena Studio (standalone)'
        : 'Rained Arena Workbench (built-in fallback)';
      console.log(`${label} running at ${info.url}`);
      if (info.roomPath) console.log(`  Room:     ${info.roomPath}`);
      console.log(`  Project:  ${info.projectDir}`);
      console.log(`  Rendered: ${info.renderedDir}`);
      console.log(`  Workflow: ${info.workflowDir}`);
      console.log('Press Ctrl+C to stop.');
    }
    if (flags.open) openLocalBrowser(info.url);

    let shuttingDown = false;
    const shutdown = async () => {
      if (shuttingDown) return;
      shuttingDown = true;
      try {
        await stopWorkbench();
      } catch {
        // ignore
      }
      process.exit(0);
    };
    process.on('SIGINT', shutdown);
    process.on('SIGTERM', shutdown);
    return;
  }

  if (group === 'workflow') {
    const WORKFLOW_ACTIONS = new Set(['init', 'status', 'advance', 'pins', 'uat']);
    let action = null;
    let projectDir = null;
    let extra = [];
    if (sub && WORKFLOW_ACTIONS.has(sub.toLowerCase())) {
      action = sub.toLowerCase();
      projectDir = rest[0] ?? flags.project ?? flags['project-dir'];
      extra = rest.slice(1);
    } else if (rest[0] && WORKFLOW_ACTIONS.has(rest[0].toLowerCase())) {
      projectDir = sub;
      action = rest[0].toLowerCase();
      extra = rest.slice(1);
    } else {
      throw new Error('Usage: rained-cli workflow <init|status|advance|pins|uat> <projectDir> [options...]');
    }
    if (!projectDir) {
      throw new Error(`Missing <projectDir> for 'workflow ${action}'`);
    }

    const toolArgs = { ...common, projectDir, action };
    if (action === 'init') {
      toolArgs.modId = flags['mod-id'];
      toolArgs.modName = flags['mod-name'];
      toolArgs.modType = flags['mod-type'] || 'arena';
      toolArgs.description = flags.description;
      toolArgs.biome = flags.biome;
      toolArgs.palette = parsePaletteOpt(flags.palette, null);
      toolArgs.rooms = asListOpt(flags.rooms) || [];
      toolArgs.targetFiles = asListOpt(flags['target-files']) || [];
      toolArgs.overwrite = Boolean(flags.overwrite);
    } else if (action === 'advance') {
      toolArgs.stage = flags.stage ?? extra[0];
      toolArgs.gateApproved = asBool(flags['gate-approved']);
      toolArgs.gateStage = flags['gate-stage'];
      toolArgs.notes = flags.notes ?? '';
      toolArgs.artifacts = asListOpt(flags.artifacts);
    } else if (action === 'pins') {
      toolArgs.pinAction = flags['pin-action'] || flags.action || extra[0] || 'list';
      if (flags.pin) toolArgs.pin = JSON.parse(flags.pin);
      toolArgs.pinId = flags['pin-id'] || flags.id || extra[1];
      toolArgs.x = asNumOpt(flags.x);
      toolArgs.y = asNumOpt(flags.y);
      toolArgs.layer = asNumOpt(flags.layer);
      toolArgs.category = flags.category;
      toolArgs.text = flags.text;
      toolArgs.author = flags.author;
      toolArgs.filePath = flags.file;
      toolArgs.status = flags.status;
      toolArgs.resolutionNote = flags['resolution-note'] || flags.note;
      toolArgs.clearBridgeEvents = Boolean(flags['clear-bridge-events'] || flags.clear);
    } else if (action === 'uat') {
      toolArgs.uatAction = flags['uat-action'] || flags.action || extra[0] || 'list';
      toolArgs.itemId = flags['item-id'] || flags.id || extra[1];
      toolArgs.status = flags.status ?? extra[2];
      toolArgs.notes = flags.notes;
      toolArgs.modType = flags['mod-type'];
    }

    const res = await invokeTool('rained_workflow_state', toolArgs);
    printOutput(res, asJson, (d) => {
      if (action === 'status') {
        if (!d.initialized) return `Workflow not initialized at ${d.workflowDir}\nNext: ${d.recommendedNextAction}`;
        return [
          `Workflow: ${d.modName} (${d.modId}, type=${d.modType})`,
          `Stage:    ${d.currentStage} (${d.stageIndex + 1}/${d.stages.length}) | Gates approved: ${d.gatesSummary.approvedCount}/${d.gatesSummary.totalStages}`,
          `Pins:     ${d.pins.open} open / ${d.pins.resolved} resolved | UAT: ${d.uat.pass}/${d.uat.total} (${d.uat.completionPct}%) | Snapshots: ${d.snapshotsCount}`,
          `Next:     ${d.recommendedNextAction}`,
        ].join('\n');
      }
      if (action === 'init') {
        return `Initialized workflow at ${d.workflowDir} (${d.state.modId}, type=${d.state.modType}, UAT items=${d.uat.items.length})`;
      }
      if (action === 'advance') {
        return `Workflow stage: ${d.previousStage} -> ${d.currentStage}${d.gateUpdated ? ` (gate ${d.gateUpdated.stage}=${d.gateUpdated.approved})` : ''}`;
      }
      if (action === 'pins') {
        if (d.action === 'list') {
          return `Pins (${d.count}, open=${d.openCount}, resolved=${d.resolvedCount}):\n` +
            (d.pins || []).map((p) => `  [${p.status}] ${p.id} @(${p.x},${p.y} L${p.layer}) ${p.category}: ${p.text}`).join('\n');
        }
        return JSON.stringify(d, null, 2);
      }
      if (action === 'uat') {
        if (d.action === 'list') {
          return `UAT Checklist (${d.summary.pass}/${d.summary.total} passed, ${d.summary.completionPct}%):\n` +
            (d.items || []).map((it) => `  [${it.status.toUpperCase()}] ${it.id}: ${it.title}`).join('\n');
        }
        return JSON.stringify(d, null, 2);
      }
      return JSON.stringify(d, null, 2);
    });
    return;
  }

  if (group === 'mod') {
    if (sub === 'package') {
      const projectDir = rest[0] ?? flags.project ?? flags['project-dir'];
      if (!projectDir) {
        throw new Error('Usage: rained-cli mod package <projectDir> [--deploy] [--build-cs] [--palette N]');
      }
      const res = await invokeTool('rained_mod_package', {
        ...common,
        projectDir,
        deploy: Boolean(flags.deploy),
        forceDeploy: Boolean(flags['force-deploy']),
        buildCs: Boolean(flags['build-cs']),
        modType: flags['mod-type'],
        palette: parsePaletteOpt(flags.palette),
        generateThumbnail: flags['no-thumbnail'] ? false : asBool(flags.thumbnail, true),
        deployFolderName: flags['deploy-folder'],
      });
      printOutput(res, asJson, (d) => {
        const lines = [
          `Mod Package: ${d.ok ? 'PASS' : 'FAIL'} — ${d.modName || d.modId || '(unknown)'} (type=${d.modType})`,
          `  ModDir:     ${d.modDir}`,
          `  Errors:     ${d.errors.length} | Warnings: ${d.warnings.length}`,
        ];
        if (d.thumbnailGenerated?.length) {
          lines.push(`  Thumbnails: ${d.thumbnailGenerated.map((t) => `${t.path} (${t.width}x${t.height})`).join(', ')}`);
        }
        if (d.deployedPath) {
          lines.push(`  Deployed:   ${d.deployedPath}`);
        }
        for (const e of d.errors) lines.push(`  [ERROR] ${e}`);
        for (const w of d.warnings) lines.push(`  [WARN]  ${w}`);
        return lines.join('\n');
      });
      if (!res.ok) process.exitCode = 1;
      return;
    }

    if (sub === 'logs') {
      const res = await invokeTool('rained_log_inspect', {
        ...common,
        modId: flags['mod-id'] || flags.mod,
        query: flags.query,
        onlyErrors: Boolean(flags['errors-only'] || flags['only-errors']),
        tail: asNumOpt(flags.tail, 80),
      });
      printOutput(res, asJson, (d) => {
        const lines = [
          `Rain World Logs: health=${String(d.health || 'clean').toUpperCase()} (errors=${d.errorCount}, warnings=${d.warningCount}, exceptions=${d.exceptionCount})`,
          `  Dir: ${d.rainWorldDir || '(not found)'}`,
        ];
        for (const f of d.filesChecked || []) {
          lines.push(`  File: ${f.id} -> ${f.exists ? `${f.lines} lines (${f.bytes} bytes)` : 'missing'}`);
        }
        for (const m of (d.matchedLines || []).slice(-30)) {
          lines.push(`  [${m.level.toUpperCase()}] ${m.file}:${m.lineNumber} ${m.text}`);
        }
        return lines.join('\n');
      });
      return;
    }

    throw new Error(`Unknown mod subcommand '${sub}'. Expected: package, logs`);
  }

  if (group === 'bridge') {
    if (sub === 'status') {
      const res = await invokeTool('rained_bridge_status', common);
      printOutput(res, asJson);
      return;
    }
    if (sub === 'check') {
      const res = await invokeTool('rained_bridge_launch', { ...common, action: 'check' });
      printOutput(res, asJson, (d) => [
        `Bridge Install: ${d.installed ? (d.upToDate ? 'INSTALLED (up to date)' : 'INSTALLED (outdated)') : 'NOT INSTALLED'}`,
        `  Rained Exe: ${d.rainedExePath || '(not found)'}`,
        `  Target:     ${d.targetPath || '(none)'}`,
        `  Hint:       ${d.hint}`,
      ].join('\n'));
      return;
    }
    if (sub === 'launch') {
      const filePath = rest[0] ?? flags.file ?? null;
      const res = await invokeTool('rained_bridge_launch', {
        ...common,
        action: 'launch',
        filePath,
        noSplash: Boolean(flags['no-splash']),
        newInstance: Boolean(flags['new-instance']),
      });
      printOutput(res, asJson, (d) => (d.launched ? `Launched Rained GUI (pid=${d.pid}): ${d.hint}` : `Launch failed: ${d.error}`));
      if (!res.launched) process.exitCode = 1;
      return;
    }
    if (sub === 'events') {
      const res = await invokeTool('rained_bridge_launch', {
        ...common,
        action: 'events',
        clear: Boolean(flags.clear),
        type: flags.type || null,
        limit: asNumOpt(flags.limit, 100),
      });
      printOutput(res, asJson, (d) => {
        const hdr = `Bridge Events (${d.count}, cleared=${d.cleared}): ${d.eventsDir}`;
        const lines = (d.events || []).map((e) => `  - [${e.type || 'event'}] ${JSON.stringify(e)}`);
        return [hdr, ...lines].join('\n');
      });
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
