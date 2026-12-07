import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { parseLingo, propGet, isPropList, isPoint, isColor, isRect } from '../src/lingo/parser.js';
import { Catalog } from '../src/catalog/index.js';

test('Lingo parser handles lists, proplists, point, rect, color, negatives, empty proplist', () => {
  const parsed = parseLingo(
    '[#nm: "Test Tile", #sz: point(3, 2), #col: color(255, 128, 0), #r: rect(-10, 0, 100.5, 200), #emptyP: [:], #arr: [1, -2.5, "ok"]]'
  );
  assert.ok(isPropList(parsed));
  assert.equal(propGet(parsed, 'nm'), 'Test Tile');
  assert.equal(propGet(parsed, 'NM'), 'Test Tile'); // case-insensitive lookup

  const sz = propGet(parsed, 'sz');
  assert.ok(isPoint(sz));
  assert.equal(sz.x, 3);
  assert.equal(sz.y, 2);

  const col = propGet(parsed, 'col');
  assert.ok(isColor(col));
  assert.deepEqual([col.r, col.g, col.b], [255, 128, 0]);

  const r = propGet(parsed, 'r');
  assert.ok(isRect(r));
  assert.deepEqual([r.left, r.top, r.right, r.bottom], [-10, 0, 100.5, 200]);

  assert.ok(isPropList(propGet(parsed, 'emptyP')));
  assert.deepEqual(propGet(parsed, 'arr'), [1, -2.5, 'ok']);
});

test('Catalog loads built-in materials, Drizzle cast tiles, built-in props, and official effects', () => {
  const catalog = new Catalog();
  const sum = catalog.summary();

  assert.ok(sum.counts.materials >= 51, `Expected >=51 built-in materials, got ${sum.counts.materials}`);
  assert.ok(sum.counts.tiles >= 50, `Expected >=50 Drought Needed tiles from drizzle-cast, got ${sum.counts.tiles}`);
  assert.ok(sum.counts.props >= 35, `Expected >=35 built-in props, got ${sum.counts.props}`);
  assert.ok(sum.counts.effects >= 90, `Expected >=90 official Drizzle effects, got ${sum.counts.effects}`);

  assert.ok(catalog.materials.has('Concrete'));
  assert.ok(catalog.tiles.has('4Mosaic Square'));
  assert.ok(catalog.props.has('Wire'));
  assert.ok(catalog.props.has('Fez Tree'));
  assert.ok(catalog.effects.has('Slime'));
  assert.ok(catalog.effects.has('BlackGoo'));

  const searchRes = catalog.search({ kind: 'effects', query: 'slime' });
  assert.ok(searchRes.total >= 2);
  assert.ok(searchRes.items.some((i) => i.name === 'Slime'));
});

test('Catalog loads custom external Data directory (Graphics/Props/Materials/Effects Init.txt)', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'rained-mcp-cat-'));
  try {
    fs.mkdirSync(path.join(tmpDir, 'Graphics'), { recursive: true });
    fs.mkdirSync(path.join(tmpDir, 'Props'), { recursive: true });
    fs.mkdirSync(path.join(tmpDir, 'Materials'), { recursive: true });
    fs.mkdirSync(path.join(tmpDir, 'Effects'), { recursive: true });

    fs.writeFileSync(
      path.join(tmpDir, 'Graphics', 'Init.txt'),
      `-["Custom Stone", color(100, 200, 150)]\n[#nm:"My Custom Pillar", #sz:point(2,3), #specs:[1,1,1,1,1,1], #specs2:0, #tp:"voxelStruct", #repeatL:[1,9], #bfTiles:0, #rnd:1, #tags:["testTag"]]\n`
    );
    fs.writeFileSync(
      path.join(tmpDir, 'Props', 'Init.txt'),
      `-["Custom Props", color(200, 100, 50)]\n[#nm:"My Custom Crate", #tp:"standard", #colorTreatment:"standard", #sz:point(2,2), #repeatL:[1,4], #tags:["customColor"], #notes:[]]\n`
    );
    fs.writeFileSync(
      path.join(tmpDir, 'Props', 'propColors.txt'),
      `["RustRed", color(180, 40, 20)]\n`
    );
    fs.writeFileSync(
      path.join(tmpDir, 'Materials', 'Init.txt'),
      `-CustomMats\n[#nm:"Obsidian", #color:color(20, 10, 30)]\n`
    );

    const cat = new Catalog({ dataDir: tmpDir });
    assert.ok(cat.tiles.has('My Custom Pillar'));
    assert.equal(cat.tiles.getByName('My Custom Pillar').width, 2);
    assert.equal(cat.tiles.getByName('My Custom Pillar').height, 3);
    assert.ok(cat.props.has('My Custom Crate'));
    assert.ok(cat.props.has('My Custom Pillar')); // voxelStruct tile-as-prop!
    assert.equal(cat.props.propColors.length, 1);
    assert.ok(cat.materials.has('Obsidian'));
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
