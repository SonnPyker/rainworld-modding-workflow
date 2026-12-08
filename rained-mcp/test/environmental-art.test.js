import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { invokeTool, TOOLS } from '../src/tools/index.js';
import { decodePng } from '../src/png.js';

test('environmental art tools registered (33 total MCP tools)', () => {
  const names = new Set(TOOLS.map((t) => t.name));
  assert.equal(TOOLS.length, 33);
  assert.ok(names.has('rained_room_edit_lightmap'));
  assert.ok(names.has('rained_room_sculpt'));
  assert.ok(names.has('rained_room_preview'));
});

test('sculpt + lightmap + Drizzle render + true-color palette preview end-to-end', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'rained-env-art-'));
  const roomPath = path.join(tmpDir, 'AR_TEST.txt');
  const outDir = path.join(tmpDir, 'rendered');

  try {
    await invokeTool('rained_room_create', {
      filePath: roomPath,
      width: 68,
      height: 40,
      preset: 'empty_box',
      defaultMaterial: 'Concrete',
      cameras: [{ x: 0, y: 0 }],
    });

    // Sculpt non-boxy organic environment + L2/L3 backdrop + edge-aware effects + hanging ropes + props
    const sculptRes = await invokeTool('rained_room_sculpt', {
      filePath: roomPath,
      operations: [
        { op: 'organic_terrain', edge: 'bottom', x1: 2, x2: 65, y1: 28, y2: 38, minThickness: 3, maxThickness: 8, roughness: 0.6, layers: [1], material: 'RainStone', seed: 11 },
        { op: 'organic_terrain', edge: 'top', x1: 2, x2: 65, y1: 1, y2: 9, minThickness: 2, maxThickness: 6, roughness: 0.5, layers: [1], material: 'Concrete', seed: 12 },
        { op: 'build_pillar', x: 34, y1: 4, y2: 34, width: 4, layers: [1], material: 'Bricks', brokenGapY1: 14, brokenGapY2: 20, seed: 13 },
        { op: 'carve_arch', cx: 18, baseY: 34, radiusX: 6, radiusY: 5, legHeight: 3, archType: 'round', layers: [1] },
        { op: 'erode_edges', x1: 4, y1: 4, x2: 63, y2: 35, layers: [1], strength: 0.25, seed: 14 },
        { op: 'backdrop_framing', style: 'ruin', l2Material: 'Dense Pipes', l3Material: 'BigMetal', skyWindowX1: 22, skyWindowX2: 46, seed: 15 },
        { op: 'auto_dress_edges', target: 'floor_top', sourceLayer: 1, effectName: 'Root Grass', minIntensity: 55, maxIntensity: 100, reach: 2, seed: 16 },
        { op: 'auto_dress_edges', target: 'ceiling', sourceLayer: 1, effectName: 'Ivy', minIntensity: 50, maxIntensity: 95, reach: 3, seed: 17 },
        { op: 'auto_dress_edges', target: 'solid_rim', sourceLayer: 1, effectName: 'Erode', minIntensity: 40, maxIntensity: 85, reach: 1, patchMaterial: 'Chaotic Stone', coverage: 0.35, seed: 18 },
        { op: 'add_hanging_rope', name: 'Wire', x1: 10, y1: 6, x2: 32, y2: 12, sag: 4, depthOffset: 8, thickness: 1.5 },
        { op: 'add_hanging_rope', name: 'Large Chain', x1: 36, y1: 7, x2: 58, y2: 9, sag: 5, depthOffset: 14, thickness: 2 },
        { op: 'scatter_props', props: ['CogA1', 'Small Brick', 'Big Brick'], x1: 6, y1: 8, x2: 62, y2: 34, count: 10, minDepth: 10, maxDepth: 24, seed: 19 },
      ],
    });
    assert.equal(sculptRes.operationCount, 12);
    assert.ok(sculptRes.summary.props >= 12);
    assert.ok(sculptRes.summary.effects >= 3);

    // Paint Chiaroscuro lightmap (~20-40% sunlit, 60-80% shaded)
    const lmRes = await invokeTool('rained_room_edit_lightmap', {
      filePath: roomPath,
      operations: [
        { op: 'fill', mode: 'shadow' },
        { op: 'sun_shaft', x: 26, y: 0, width: 9, length: 42, angleDeg: 72, spread: 0.14, feather: 2, mode: 'light' },
        { op: 'sun_shaft', x: 46, y: 0, width: 6, length: 36, angleDeg: 72, spread: 0.12, feather: 1.8, mode: 'light' },
        { op: 'overhang_shadow', layers: [1], angleDeg: 72, distanceTiles: 5, opacity: 0.9 },
        { op: 'dapple', x1: 16, y1: 10, x2: 54, y2: 32, count: 18, minRadius: 0.8, maxRadius: 2.0, mode: 'light', opacity: 0.7, seed: 20 },
        { op: 'blur', radiusPx: 6, passes: 2 },
      ],
    });
    assert.equal(lmRes.appliedCount, 6);
    assert.ok(lmRes.stats.sunlitPercent > 5 && lmRes.stats.sunlitPercent < 70, `Expected balanced Chiaroscuro, got ${lmRes.stats.sunlitPercent}%`);

    // Verify magic black corners on lightmap PNG
    const lmPng = decodePng(fs.readFileSync(lmRes.lightMapPath));
    assert.equal(lmPng.width, 68 * 20 + 300);
    assert.equal(lmPng.height, 40 * 20 + 300);
    assert.equal(lmPng.data[0], 0);
    assert.equal(lmPng.data[lmPng.width * lmPng.height - 1], 0);

    // Lint should pass with 0 errors
    const lint = await invokeTool('rained_room_lint', { filePath: roomPath });
    assert.equal(lint.errorCount, 0, `Lint errors: ${JSON.stringify(lint.issues)}`);

    // Render with Drizzle & generate true-color Rain World palette preview
    const renderRes = await invokeTool('rained_room_render', {
      levelPath: roomPath,
      outputDir: outDir,
      timeoutMs: 120000,
    });
    assert.ok(renderRes.outputPngs.length >= 1);

    const previewRes = await invokeTool('rained_room_preview', {
      renderedPngPath: renderRes.outputPngs[0].path,
      palette: 0,
      fadePalette: 18,
      fadeStrength: 0.2,
      effectColorA: 7,
      effectColorB: 6,
    });
    assert.ok(fs.existsSync(previewRes.previewPng));
    assert.equal(previewRes.width, 1400);
    assert.equal(previewRes.height, 800);
    assert.ok(previewRes.tasteMetrics.archDepthRatio.backdropPercent > 15, 'Expected substantial L2+L3 backdrop depth');
    assert.ok(previewRes.tasteMetrics.chiaroscuro.sunlitPercent > 3 && previewRes.tasteMetrics.chiaroscuro.shadedPercent > 40, 'Expected visible Chiaroscuro contrast');
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
