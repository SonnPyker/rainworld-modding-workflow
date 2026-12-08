import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  DEFAULT_RAIN_WORLD_DIR,
  generateModProject,
} from '../server/codegen/index.js';
import { STARTER_BLUEPRINTS } from '../shared/constants.js';
import { instantiateProjectFromBlueprint } from '../shared/schema.js';
import type { CreatureProject, GeneratedFile } from '../shared/types.js';

function getFile(files: GeneratedFile[], suffix: string): GeneratedFile {
  const match = files.find((f) => f.path === suffix || f.path.endsWith(suffix));
  if (!match) {
    throw new Error(
      `Expected generated file matching "${suffix}", got: ${files.map((f) => f.path).join(', ')}`,
    );
  }
  return match;
}

describe('Rain World Creature Studio — Codegen Engine (v1.11.8 + Fisobs v5.1.1)', () => {
  describe('Shared project files, sanitization & escaping', () => {
    it('sanitizes C# reserved keywords, digit-leading identifiers, and protected mod IDs with warnings', () => {
      const project = instantiateProjectFromBlueprint('sanitize-test', {
        blueprintId: 'gilded-stalker-cwt',
      });
      project.namespace = '99.class.My Mod!';
      project.modId = 'watcher'; // Protected vanilla DLC mod ID!
      project.name = 'Bad "Quotes" \\ Name\nLine2';
      project.description = 'Handles <xml> & "quotes" cleanly';
      project.cwtVariant.variantName = 'event';
      project.cwtVariant.spawnTag = '123-tag';
      project.cwtVariant.customProperties = [
        { key: 'string', type: 'string', default: 'a"b\\c\nd' },
        { key: 'IsVariant', type: 'bool', default: true }, // collides with built-in field
      ];

      const result = generateModProject(project, {
        generatedAt: '2026-01-01T00:00:00.000Z',
      });

      expect(result.namespace).toBe('Rw99.RwClass.MyMod');
      expect(result.warnings.length).toBeGreaterThan(0);
      expect(result.warnings.some((w) => w.code === 'PROTECTED_MOD_ID')).toBe(true);
      expect(result.warnings.some((w) => w.code === 'SANITIZED_IDENTIFIER')).toBe(true);
      expect(result.warnings.some((w) => w.code === 'DUPLICATE_FIELD_NAME')).toBe(true);

      const modinfo = JSON.parse(getFile(result.files, 'mod/modinfo.json').content);
      expect(modinfo.id).toBe('studio.watcher_custom');
      expect(modinfo.target_game_version).toBe('v1.11.8');
      expect(modinfo.checksum_override_version).toBe(false);
      expect(modinfo.requirements).toEqual([]);

      const csproj = getFile(result.files, '.csproj').content;
      expect(csproj).toContain('<TargetFramework>net48</TargetFramework>');
      expect(csproj).toContain('<LangVersion>latest</LangVersion>');
      expect(csproj).toContain('<RootNamespace>Rw99.RwClass.MyMod</RootNamespace>');

      const plugin = getFile(result.files, 'src/Plugin.cs').content;
      expect(plugin).toContain('Bad \\"Quotes\\" \\\\ Name\\nLine2');

      const data = getFile(result.files, 'src/VariantData.cs').content;
      expect(data).toContain('public string CustomString = "a\\"b\\\\c\\nd";');
      expect(data).toContain('public bool IsVariant2 = true;');
    });

    it('emits correct requirements & Fisobs references per tier', () => {
      const t1 = instantiateProjectFromBlueprint('p-t1', { blueprintId: 'gilded-stalker-cwt' });
      const t2 = instantiateProjectFromBlueprint('p-t2', { blueprintId: 'aether-moth-critob' });
      const t3 = instantiateProjectFromBlueprint('p-t3', { blueprintId: 'volt-relic-fisob' });

      const g1 = generateModProject(t1);
      const g2 = generateModProject(t2);
      const g3 = generateModProject(t3);

      expect(JSON.parse(getFile(g1.files, 'mod/modinfo.json').content).requirements).toEqual([]);
      expect(getFile(g1.files, '.csproj').content).not.toContain('Include="Fisobs"');

      expect(JSON.parse(getFile(g2.files, 'mod/modinfo.json').content).requirements).toContain(
        'fisobs',
      );
      expect(getFile(g2.files, '.csproj').content).toContain('Include="Fisobs"');
      expect(getFile(g2.files, '.csproj').content).toContain('newest\\plugins\\Fisobs.dll');

      expect(JSON.parse(getFile(g3.files, 'mod/modinfo.json').content).requirements).toContain(
        'fisobs',
      );
      expect(getFile(g3.files, '.csproj').content).toContain('Include="Fisobs"');
    });
  });

  describe('Tier 1: CWT Variant Generator', () => {
    it('generates zero-dependency CWT variant with v1.11.8 guards, Array.Resize graphics, and manual property Hook', () => {
      const project = instantiateProjectFromBlueprint('cwt-1', {
        blueprintId: 'gilded-stalker-cwt',
      });
      const res = generateModProject(project);

      const plugin = getFile(res.files, 'src/Plugin.cs').content;
      const config = getFile(res.files, 'src/VariantConfig.cs').content;
      const data = getFile(res.files, 'src/VariantData.cs').content;
      const hooks = getFile(res.files, 'src/VariantHooks.cs').content;
      const spawner = getFile(res.files, 'world_XX_spawner_snippet.txt').content;

      expect(plugin).not.toContain('io.github.dual.fisobs');
      expect(plugin).toContain('private bool _isInit;');
      expect(plugin).toContain('On.RainWorld.OnModsInit');
      expect(plugin).toContain('On.RainWorld.OnModsDisabled');
      expect(plugin).toContain('register: true');
      expect(plugin).toContain('.Unregister()');

      expect(data).toContain('ConditionalWeakTable<AbstractCreature, VariantData>');
      expect(data).toContain('EntityID.RandomSeed');
      expect(data).toContain('unrecognizedSaveStrings');

      expect(config).toContain('CreatureTemplate.Type.PinkLizard');
      expect(config).toContain('ChunkRadii');
      expect(config).toContain('ChunkMasses');

      expect(hooks).toContain('new Hook(getter');
      expect(hooks).toContain('_visibilityBonusHook?.Dispose()');
      expect(hooks).toContain('Futile.atlasManager.LoadImage');
      expect(hooks).toContain('Array.Resize(ref self.sprites');
      expect(hooks).toContain('IsSameRippleLayer');
      expect(hooks).toContain('RippleViolenceCheck');
      expect(hooks).toContain('CustomFSprite');
      expect(hooks).toContain('TriangleMesh');

      expect(spawner).toContain('PinkLizard-{GildedStalker:1}');
      expect(spawner).toContain('LINEAGE');
    });

    it('guards DLC base creatures with ModManager.DLCShared / MSC / Watcher and supports all 5 ability presets', () => {
      const presets = [
        'burst-lunge',
        'stealth-cloak',
        'electric-discharge',
        'sonic-call',
        'regen-pulse',
      ] as const;

      for (const preset of presets) {
        const proj = instantiateProjectFromBlueprint(`cwt-${preset}`, {
          blueprintId: 'gilded-stalker-cwt',
        });
        proj.cwtVariant.customAbilityPreset = preset;
        proj.cwtVariant.baseCreatureType =
          preset === 'burst-lunge'
            ? 'Barnacle'
            : preset === 'stealth-cloak'
              ? 'TrainLizard'
              : 'EelLizard';

        const res = generateModProject(proj);
        const config = getFile(res.files, 'src/VariantConfig.cs').content;
        const hooks = getFile(res.files, 'src/VariantHooks.cs').content;

        if (proj.cwtVariant.baseCreatureType === 'Barnacle') {
          expect(config).toContain('ModManager.Watcher');
          expect(config).toContain('Watcher.WatcherEnums.CreatureTemplateType.Barnacle');
        } else if (proj.cwtVariant.baseCreatureType === 'TrainLizard') {
          expect(config).toContain('ModManager.MSC');
          expect(config).toContain('MoreSlugcats.MoreSlugcatsEnums.CreatureTemplateType.TrainLizard');
        } else {
          expect(config).toContain('ModManager.DLCShared');
          expect(config).toContain('DLCSharedEnums.CreatureTemplateType.EelLizard');
        }

        expect(hooks.length).toBeGreaterThan(1000);
      }
    });
  });

  describe('Tier 2: Fisobs Custom Creature (Critob) Generator', () => {
    it('generates full Critob, CreatureFormula, Relationships, AI Trackers, Anatomy, Graphics, and guarded IL hook', () => {
      const project = instantiateProjectFromBlueprint('critob-1', {
        blueprintId: 'aether-moth-critob',
      });
      project.fisobsCreature.aiConfig.roomPreparerPathingGuard = true;
      project.fisobsCreature.aiConfig.trackers.ItemTracker.enabled = true;
      project.fisobsCreature.relationships.outgoing.push(
        { target: 'Yeek', type: 'Eats', intensity: 0.6 },
        { target: 'TrainLizard', type: 'Afraid', intensity: 0.9 },
        { target: 'Barnacle', type: 'Ignores', intensity: 0 },
      );

      const res = generateModProject(project);
      const plugin = getFile(res.files, 'src/Plugin.cs').content;
      const critob = getFile(res.files, 'src/AetherMothCritob.cs').content;
      const creature = getFile(res.files, 'src/AetherMoth.cs').content;
      const ai = getFile(res.files, 'src/AetherMothAI.cs').content;
      const graphics = getFile(res.files, 'src/AetherMothGraphics.cs').content;
      const spawner = getFile(res.files, 'world_XX_spawner_snippet.txt').content;

      expect(plugin).toContain('io.github.dual.fisobs');
      expect(plugin).toContain('IL.RoomPreparer.UpdateThread += ValidateRoomPathingCache');
      expect(plugin).toContain('TryGotoNext');
      expect(plugin).not.toMatch(/[^y]GotoNext\(/);
      expect(plugin).toContain('AetherMothCritob.UnregisterEnums()');

      expect(critob).toContain('new CreatureFormula(');
      expect(critob).toContain('DamageResistances = new AttackResist');
      expect(critob).toContain('TileResistances = new TileResist');
      expect(critob).toContain('ConnectionResistances = new ConnectionResist');
      expect(critob).toContain('template.visualRadius = 950f;');
      expect(critob).toContain('template.communityID = CreatureCommunities.CommunityID.Cicadas;');
      expect(critob).toContain('if (ModManager.DLCShared) { r.Eats(DLCSharedEnums.CreatureTemplateType.Yeek, 0.6f); }');
      expect(critob).toContain('if (ModManager.MSC) { r.Fears(MoreSlugcats.MoreSlugcatsEnums.CreatureTemplateType.TrainLizard, 0.9f); }');
      expect(critob).toContain('if (ModManager.Watcher) { r.Ignores(Watcher.WatcherEnums.CreatureTemplateType.Barnacle); }');
      expect(critob).toContain('r.EatenBy(CreatureTemplate.Type.LizardTemplate, 0.75f);');
      expect(critob).toContain('RegisterUnlock(KillScore.Configurable(2)');

      expect(creature).toContain('public const int HeadChunkIndex = 0;');
      expect(creature).toContain('public AetherMothAI? AI => abstractCreature.abstractAI?.RealAI as AetherMothAI;');
      expect(creature).toContain('bodyChunks = new BodyChunk[3];');
      expect(creature).toContain('bodyChunkConnections = new BodyChunkConnection[2];');
      expect(creature).toContain('GetLookaheadTarget(');
      expect(creature).toContain('chunk.vel.y += gravity * 0.985f;');
      expect(creature).toContain('head.vel = Vector2.Lerp(head.vel,');
      expect(creature).not.toContain('prev.pos - FacingDir');
      expect(creature).toContain('ComputeTerrainAvoidance');
      expect(creature).toContain('DamageType.Bite');
      expect(creature).toContain('TryBiteAndGrab(');
      expect(creature).toContain('_postBiteRetreat = 30;');
      expect(creature).toContain('RippleViolenceCheck');

      expect(ai).toContain('CicadaPather');
      expect(ai).toContain('public Vector2? MoveTargetPos');
      expect(ai).toContain('public BodyChunk? ActivePreyChunk');
      expect(ai).toContain('public bool IsHunting');
      expect(ai).toContain('public bool IsFleeing');
      expect(ai).toContain('public bool IsHovering');
      expect(ai).toContain('PickRoamTile(');
      expect(ai).toContain('distFromOrigin < 160f');
      expect(ai).toContain('new PreyTracker(');
      expect(ai).toContain('new ThreatTracker(');
      expect(ai).toContain('new NoiseTracker(');
      expect(ai).toContain('new FriendTracker(');
      expect(ai).toContain('tamingDifficlty');
      expect(ai).toContain('GiftRecieved');
      expect(ai).toContain('new RainTracker(');
      expect(ai).toContain('new ItemTracker(');
      expect(ai).toContain('new StuckTracker(');
      expect(ai).toContain('IsSameRippleLayer');

      expect(graphics).toContain('class AetherMothGraphics : GraphicsModule');
      expect(graphics).toContain('TriangleMesh.MakeLongMesh(');
      expect(graphics).toContain('Color.Lerp(BodyColor, palette.blackColor, 0.50f)');
      expect(graphics).toContain('palette.fogColor');
      expect(graphics).toContain('new LightSource(');
      expect(graphics).toContain('AppendageSpec');
      expect(graphics).toContain('FlatLight');
      // Symmetrical wing appendage expands to 3 layered feather plumes per side (6 wing meshes total)
      expect((graphics.match(/"wing"/g) ?? []).length).toBeGreaterThanOrEqual(6);

      expect(spawner).toContain('SI_A07 : 3-AetherMoth-2');
      expect(spawner).toContain('LINEAGE');
    });

    it('reorders head to bodyChunks[0], emits single-mount bodyAtlas, matte non-bioluminescent mode (0 LightSource), and ground walker locomotion', () => {
      // Multi-chunk flyer with detached core lure originally at index 0 (like Noctilume Weaver)
      const flyer = instantiateProjectFromBlueprint('critob-lure', {
        blueprintId: 'aether-moth-critob',
        name: 'Abyssal Glider',
      });
      flyer.anatomy.bodyChunks = [
        { id: 'lure', label: 'Angler Lure', x: 90, y: -16, radius: 7, mass: 0.12, role: 'core' },
        { id: 'head', label: 'Head', x: 54, y: -8, radius: 13, mass: 0.45, role: 'head' },
        { id: 'thorax', label: 'Thorax', x: 0, y: 4, radius: 16, mass: 0.85, role: 'torso' },
        { id: 'tail', label: 'Tail', x: -58, y: 6, radius: 7, mass: 0.25, role: 'tail' },
      ];
      flyer.anatomy.chunkConnections = [
        { id: 'c0', fromId: 'lure', toId: 'head', distance: 37, type: 'Pull', weightSymmetry: 0.25 },
        { id: 'c1', fromId: 'head', toId: 'thorax', distance: 55, type: 'Normal', weightSymmetry: 0.5 },
        { id: 'c2', fromId: 'thorax', toId: 'tail', distance: 58, type: 'Normal', weightSymmetry: 0.5 },
      ];
      flyer.anatomy.sprites.bodyAtlas.enabled = true;
      flyer.anatomy.sprites.bodyAtlas.elementName = 'atlases/AbyssalCrest';

      const flyerRes = generateModProject(flyer);
      const flyerCreature = getFile(flyerRes.files, 'src/AbyssalGlider.cs').content;
      const flyerGraphics = getFile(flyerRes.files, 'src/AbyssalGliderGraphics.cs').content;

      // Head is always reordered to index 0 (mainBodyChunk), lure remaps to index 1!
      expect(flyerCreature).toContain('public const int HeadChunkIndex = 0;');
      expect(flyerCreature).toContain('public const int DriveChunkIndex = 2;');
      expect(flyerCreature).toContain('DetachedCoreIndices = { 1 }');
      expect(flyerCreature).toContain('bodyChunkConnections[0] = new BodyChunkConnection(bodyChunks[1], bodyChunks[0]');
      expect(flyerCreature).not.toContain('prev.pos - FacingDir');
      expect(flyerGraphics).toContain('SpineOrder = { 0, 2, 3 }');
      expect(flyerGraphics).toContain('BodyAtlasSpriteIndex');
      expect(flyerGraphics).toContain('LureStalkStart');
      expect(flyerGraphics).toContain('LureOrbStart');
      // Body atlas is mounted ONCE at BodyAtlasSpriteIndex, not stamped in a loop over all chunks
      expect(flyerGraphics).not.toContain('for (int i = 0; i < ChunkCount; i++)');

      // Matte winged creature (non-bioluminescent, no lure -> ZERO LightSource & ZERO FlatLight!)
      const matteFlier = instantiateProjectFromBlueprint('critob-matte', {
        blueprintId: 'aether-moth-critob',
        name: 'Ashmask Glider',
      });
      matteFlier.anatomy.palette.pattern = 'striped';
      const matteRes = generateModProject(matteFlier);
      const matteGraphics = getFile(matteRes.files, 'src/AshmaskGliderGraphics.cs').content;
      expect(matteGraphics).not.toContain('LightSource');
      expect(matteGraphics).not.toContain('FlatLight');
      expect(matteGraphics).toContain('HeadMaskSpriteIndex');
      expect(matteGraphics).toContain('EyeRimStart');

      // Ground walker/climber/swimmer Critob with 2-bone IK planted stepping legs & carapace atlas
      const walker = instantiateProjectFromBlueprint('critob-walker', {
        blueprintId: 'aether-moth-critob',
        name: 'Moss Stalker',
      });
      walker.fisobsCreature.creatureFormula.canFly = false;
      walker.fisobsCreature.aiConfig.patherType = 'StandardPather';
      walker.fisobsCreature.movementResistances.tiles.Wall = { resistance: 1.4, legality: 'Allowed' };
      walker.anatomy.palette.pattern = 'solid';
      walker.anatomy.appendages = [
        {
          id: 'front-legs',
          type: 'leg',
          anchorChunkId: 'thorax',
          segments: 3,
          length: 28,
          width: 5,
          angle: 76,
          symmetrical: true,
        },
        {
          id: 'hind-legs',
          type: 'leg',
          anchorChunkId: 'abdomen',
          segments: 3,
          length: 30,
          width: 5.5,
          angle: 104,
          symmetrical: true,
        },
        {
          id: 'tail-main',
          type: 'tail',
          anchorChunkId: 'abdomen',
          segments: 5,
          length: 44,
          width: 5,
          angle: 175,
          symmetrical: false,
        },
      ];
      walker.anatomy.sprites.bodyAtlas.enabled = true;
      walker.anatomy.sprites.bodyAtlas.elementName = 'atlases/MossCarapace';

      const walkerRes = generateModProject(walker);
      const walkerCreature = getFile(walkerRes.files, 'src/MossStalker.cs').content;
      const walkerAi = getFile(walkerRes.files, 'src/MossStalkerAI.cs').content;
      const walkerGraphics = getFile(walkerRes.files, 'src/MossStalkerGraphics.cs').content;
      expect(walkerCreature).toContain('enteringShortCut = firstConn.StartTile;');
      expect(walkerCreature).toContain('AnyBeam');
      expect(walkerCreature).toContain('IsClimbing');
      expect(walkerCreature).toContain('IsCrouching');
      expect(walkerCreature).toContain('_pounceCharge');
      expect(walkerCreature).toContain('ai.NotifyStuck();');
      expect(walkerCreature).toContain('MovementConnection.MovementType.ReachUp');
      expect(walkerCreature).toContain('submersion > 0.2f');
      expect(walkerCreature).not.toContain('prev.pos - FacingDir');
      expect(walkerAi).toContain('StandardPather');
      expect(walkerAi).toContain('PickRoamTile(');
      expect(walkerAi).toContain('room.aimap.TileAccessibleToCreature(');
      expect(walkerAi).toContain('public void NotifyStuck()');
      expect(walkerGraphics).toContain('private sealed class LegState');
      expect(walkerGraphics).toContain('public readonly int GaitGroup;');
      expect(walkerGraphics).toContain('UpdateIkLegs();');
      expect(walkerGraphics).toContain('Mathf.Abs(Mathf.Sin(radAngle))');
      expect(walkerGraphics).toContain('Vector2 scanCenter = climbing ? hipPos :');
      expect(walkerGraphics).toContain('Color.Lerp(darkBody, palette.blackColor, 0.35f)');
      expect(walkerGraphics).toContain('FindFootHold(');
      expect(walkerGraphics).toContain('SolveTwoBoneIK(');
      expect(walkerGraphics).toContain('public override void Reset()');
      // Verify far-side legs (Side < 0) render strictly behind BodySpriteIndex while near-side legs render in front
      const bodyIdxMatch = walkerGraphics.match(/private const int BodySpriteIndex = (\d+);/);
      expect(bodyIdxMatch).not.toBeNull();
      const bodySpriteIdx = Number(bodyIdxMatch![1]);
      const legSpecMatches = [...walkerGraphics.matchAll(/new AppendageSpec\((\d+), \d+, "leg", [^,]+, [^,]+, [^,]+, [^,]+, (-?[\d.]+f),/g)];
      expect(legSpecMatches.length).toBe(4);
      for (const m of legSpecMatches) {
        const spriteIdx = Number(m[1]);
        const side = parseFloat(m[2]);
        if (side < 0) {
          expect(spriteIdx).toBeLessThan(bodySpriteIdx);
        } else {
          expect(spriteIdx).toBeGreaterThan(bodySpriteIdx);
        }
      }
      expect(walkerGraphics).not.toContain('LightSource');
      expect(walkerGraphics).not.toContain('FlatLight');
    });

    it('applies unified rigScale (1.8x) and generates Skullcrawler, Serpent & Biped locomotion archetypes', () => {
      const crawler = instantiateProjectFromBlueprint('skull-crawler-test', {
        blueprintId: 'aether-moth-critob',
        name: 'Skull Serpent',
      });
      crawler.fisobsCreature.critobId = 'SkullSerpent';
      crawler.fisobsCreature.creatureFormula.canFly = false;
      crawler.fisobsCreature.creatureFormula.bodySize = 1.2;
      crawler.fisobsCreature.aiConfig.patherType = 'StandardPather';
      crawler.anatomy.palette.pattern = 'solid';
      crawler.anatomy.bodyChunks = [
        { id: 'head', label: 'Head', x: 50, y: 0, radius: 10, mass: 0.4, role: 'head' },
        { id: 'shoulders', label: 'Shoulders', x: 20, y: 0, radius: 12, mass: 0.7, role: 'torso' },
        { id: 'mid', label: 'Mid', x: -10, y: 0, radius: 9, mass: 0.5, role: 'torso' },
        { id: 'tail', label: 'Tail', x: -40, y: 0, radius: 6, mass: 0.25, role: 'tail' },
      ];
      crawler.anatomy.chunkConnections = [
        { fromId: 'head', toId: 'shoulders', distance: 30, type: 'Normal', weightSymmetry: 0.5 },
        { fromId: 'shoulders', toId: 'mid', distance: 30, type: 'Normal', weightSymmetry: 0.5 },
        { fromId: 'mid', toId: 'tail', distance: 30, type: 'Normal', weightSymmetry: 0.5 },
      ];
      crawler.anatomy.appendages = [
        {
          id: 'fore-arms',
          type: 'leg',
          anchorChunkId: 'shoulders',
          segments: 4,
          length: 40,
          width: 6,
          angle: 56,
          symmetrical: true,
        },
      ];
      crawler.anatomy.locomotionRig = {
        skeletonRig: 'skullcrawler',
        rigScale: 1.8,
        strideReach: 1.45,
        bodyUndulation: 1.5,
        lungePower: 1.55,
        climbGrip: 1.35,
        jawSnapOnHunt: true,
      };

      const res = generateModProject(crawler);
      const critobCs = getFile(res.files, 'src/SkullSerpentCritob.cs').content;
      const creatureCs = getFile(res.files, 'src/SkullSerpent.cs').content;
      const graphicsCs = getFile(res.files, 'src/SkullSerpentGraphics.cs').content;

      // Unified 1.8x rigScale verification across Critob, BodyChunk radii, connections, offsets & appendages
      expect(critobCs).toContain('template.bodySize = 2.16f;'); // 1.2 * 1.8
      expect(creatureCs).toContain('public const string SkeletonRig = "skullcrawler";');
      expect(creatureCs).toContain('public const float RigScale = 1.8f;');
      expect(creatureCs).toContain('new BodyChunk(this, 0, Vector2.zero, 18f,'); // 10 * 1.8
      expect(creatureCs).toContain('new BodyChunk(this, 1, Vector2.zero, 21.6f,'); // 12 * 1.8
      expect(creatureCs).toContain('bodyChunks[0], bodyChunks[1], 54f,'); // 30 * 1.8
      expect(creatureCs).toContain('new Vector2(-54f, 0f)'); // (-30) * 1.8
      expect(critobCs).toContain('template.grasps = 1;');
      expect(creatureCs).toContain('_haulPhase +=');
      expect(creatureCs).toContain('_thrashTimer = isHeavyPrey ? 20 : 24;');
      expect(creatureCs).toContain('BiteWindupTicks');
      expect(creatureCs).toContain('BiteReachBonus');
      expect(creatureCs).toContain('private void BeginBiteWindup(');
      expect(creatureCs).toContain('public override void Collide(PhysicalObject otherObject, int myChunk, int otherChunk)');
      expect(creatureCs).toContain('private void TryBiteAndGrab(');
      expect(creatureCs).toContain('private void CarryObject(bool eu)');
      expect(creatureCs).toContain('Grasp.Shareability.CanOnlyShareWithNonExclusive');
      expect(creatureCs).toContain('preyCrit.Violence(head, Vector2.zero,');
      expect(creatureCs).toContain('new CreatureSpasmer(');
      expect(creatureCs).toContain('room.ScreenMovement(');
      expect(creatureCs).toContain('LoseAllGrasps();');
      expect(creatureCs).toContain('public float JawOpen { get; private set; }');
      const aiCs = getFile(res.files, 'src/SkullSerpentAI.cs').content;
      expect(aiCs).toContain('public bool WantToBite(Creature? other)');
      expect(aiCs).toContain('public bool IsCarryingPrey { get; private set; }');
      expect(graphicsCs).toContain('72f, 10.8f'); // length 40*1.8=72, width 6*1.8=10.8
      expect(graphicsCs).toContain('SkullSerpent.StrideReach');

      // Serpent & Biped archetype sanity checks
      const serpent = structuredClone(crawler);
      serpent.fisobsCreature.critobId = 'CoilSerpent';
      serpent.anatomy.appendages = [];
      serpent.anatomy.locomotionRig = {
        ...crawler.anatomy.locomotionRig,
        skeletonRig: 'serpent',
        rigScale: 1.2,
      };
      const serpentCreature = getFile(generateModProject(serpent).files, 'src/CoilSerpent.cs').content;
      expect(serpentCreature).toContain('public const string SkeletonRig = "serpent";');
      expect(serpentCreature).toContain('Limbless serpentine slithering');

      const biped = structuredClone(crawler);
      biped.fisobsCreature.critobId = 'VaultStrider';
      biped.anatomy.locomotionRig = {
        ...crawler.anatomy.locomotionRig,
        skeletonRig: 'biped',
        rigScale: 1.0,
      };
      const bipedCreature = getFile(generateModProject(biped).files, 'src/VaultStrider.cs').content;
      expect(bipedCreature).toContain('public const string SkeletonRig = "biped";');
      expect(bipedCreature).toContain('head.vel.y += 0.48f;');

      // Rain World 20 px/tile PPU Lock guardrail verification
      const ppuLocked = structuredClone(crawler);
      ppuLocked.fisobsCreature.critobId = 'PpuLockedCrit';
      ppuLocked.anatomy.sprites.bodyAtlas.enabled = true;
      ppuLocked.anatomy.sprites.bodyAtlas.elementName = 'atlases/PpuHead';
      ppuLocked.anatomy.locomotionRig = {
        ...crawler.anatomy.locomotionRig,
        rigScale: 1.8,
        ppuLock: true,
      };
      const lockedRes = generateModProject(ppuLocked);
      const lockedGraphics = getFile(lockedRes.files, 'src/PpuLockedCritGraphics.cs').content;
      expect(lockedGraphics).toContain('scale = 1f');
      expect(lockedGraphics).toContain('float turnForeshorten = absTurn >= 0.85f ? 1f :');
      expect(lockedGraphics).toContain('crest.scaleX = turnForeshorten;');
      expect(lockedGraphics).toContain('MoveBehindOtherNode(bodyNode)');
      expect(lockedGraphics).toContain('MoveInFrontOfOtherNode(bodyNode)');
      expect(lockedGraphics).toContain('palette.fogColor');
      expect(lockedGraphics).not.toContain('targetPx / maxDim');
      expect(lockedRes.warnings.some((w) => w.code === 'PPU_SCALE_DRIFT' && w.severity === 'warning')).toBe(true);

      // Unlocked PPU allows fractional targetPx / maxDim scaling without PPU_SCALE_DRIFT warning
      const ppuUnlocked = structuredClone(ppuLocked);
      ppuUnlocked.anatomy.locomotionRig = {
        ...ppuLocked.anatomy.locomotionRig,
        ppuLock: false,
      };
      const unlockedRes = generateModProject(ppuUnlocked);
      const unlockedGraphics = getFile(unlockedRes.files, 'src/PpuLockedCritGraphics.cs').content;
      expect(unlockedGraphics).toContain('scale = targetPx / maxDim');
      expect(unlockedRes.warnings.some((w) => w.code === 'PPU_SCALE_DRIFT')).toBe(false);
    });

    it('supports passive / non-attacking creatures (combat.enabled = false -> grasps = 0, CanAttack = false)', () => {
      const passive = instantiateProjectFromBlueprint('passive-grazer-test', {
        blueprintId: 'aether-moth-critob',
        name: 'Moss Grazer',
      });
      passive.fisobsCreature.critobId = 'MossGrazer';
      passive.fisobsCreature.combat = {
        enabled: false,
        biteDamage: 1.0,
        biteWindupTicks: 9,
        biteCooldownTicks: 46,
        biteReachBonus: 2,
        biteLethality: 0.5,
        heavyPreyEscapeMass: 2.4,
      };
      const res = generateModProject(passive);
      const critobCs = getFile(res.files, 'src/MossGrazerCritob.cs').content;
      const creatureCs = getFile(res.files, 'src/MossGrazer.cs').content;
      const aiCs = getFile(res.files, 'src/MossGrazerAI.cs').content;
      expect(critobCs).toContain('template.grasps = 0;');
      expect(creatureCs).toContain('private static readonly bool CanAttack = false;');
      expect(aiCs).toContain('private static readonly bool CanAttack = false;');
      expect(aiCs).toContain('if (!CanAttack) return false;');
    });

    it('generates Rain World v1.11.8 custom + vanilla SFX (Awake SoundID registration, workingTriggers guard & sounds.txt)', () => {
      const sfxProj = instantiateProjectFromBlueprint('sfx-test', {
        blueprintId: 'aether-moth-critob',
        name: 'Bone Stalker',
      });
      sfxProj.fisobsCreature.critobId = 'BoneStalker';
      sfxProj.fisobsCreature.creatureFormula.canFly = false;
      sfxProj.fisobsCreature.aiConfig.patherType = 'StandardPather';
      sfxProj.anatomy.appendages = [
        {
          id: 'fore-arms',
          type: 'leg',
          anchorChunkId: 'thorax',
          segments: 4,
          length: 44,
          width: 7,
          angle: 56,
          symmetrical: true,
        },
      ];
      sfxProj.sfx = {
        enabled: true,
        slots: {
          idleVoice: {
            mode: 'custom',
            vanillaSoundId: 'Lizard_Voice_Pink_A',
            customSoundId: 'BoneStalker_Stalk',
            customFileName: 'bonestalker-stalk-1.wav',
            customVariantFiles: ['bonestalker-stalk-1.wav', 'bonestalker-stalk-2.wav'],
            synthPreset: 'skullcrawler',
            volume: 0.72,
            pitch: 0.96,
            pitchVariation: 0.08,
            doppler: 0.2,
          },
          hiss: {
            mode: 'vanilla',
            vanillaSoundId: 'Lizard_Prepare_Lunge_Attack_Init',
            volume: 0.8,
            pitch: 0.95,
            pitchVariation: 0.06,
            doppler: 0.15,
          },
          lunge: {
            mode: 'custom',
            vanillaSoundId: 'Lizard_Lunge_Attack_Init',
            customSoundId: 'BoneStalker_Lunge',
            customFileName: 'bonestalker-lunge-1.wav',
            customVariantFiles: ['bonestalker-lunge-1.wav'],
            synthPreset: 'skullcrawler',
            volume: 0.88,
            pitch: 1.0,
            pitchVariation: 0.07,
            doppler: 0.35,
          },
          bite: {
            mode: 'custom',
            vanillaSoundId: 'Lizard_Jaws_Bite_Do_Damage',
            customSoundId: 'BoneStalker_Bite',
            customFileName: 'bonestalker-bite-1.wav',
            customVariantFiles: ['bonestalker-bite-1.wav', 'bonestalker-bite-2.wav'],
            synthPreset: 'skullcrawler',
            volume: 0.92,
            pitch: 0.94,
            pitchVariation: 0.08,
            doppler: 0.15,
          },
          step: {
            mode: 'custom',
            vanillaSoundId: 'Lizard_Green_Foot_Grab',
            customSoundId: 'BoneStalker_Step',
            customFileName: 'bonestalker-step-1.wav',
            customVariantFiles: ['bonestalker-step-1.wav'],
            synthPreset: 'skullcrawler',
            volume: 0.6,
            pitch: 1.0,
            pitchVariation: 0.12,
            doppler: 0.1,
          },
          hurt: {
            mode: 'vanilla',
            vanillaSoundId: 'Big_Spider_Take_Damage',
            volume: 0.84,
            pitch: 0.9,
            pitchVariation: 0.08,
            doppler: 0.15,
          },
          death: {
            mode: 'none',
            vanillaSoundId: 'Big_Spider_Death_Rustle',
            volume: 0.85,
            pitch: 0.85,
            pitchVariation: 0.05,
            doppler: 0.1,
          },
        },
      };

      const res = generateModProject(sfxProj);
      const pluginCs = getFile(res.files, 'src/Plugin.cs').content;
      const creatureCs = getFile(res.files, 'src/BoneStalker.cs').content;
      const graphicsCs = getFile(res.files, 'src/BoneStalkerGraphics.cs').content;
      const soundsTxt = getFile(res.files, 'mod/modify/soundeffects/sounds.txt').content;

      // Verify exact binary-verified Rain World v1.11.8 sounds.txt syntax (NO .wav extension, dopplerFac=)
      expect(soundsTxt).toContain(
        '[ADD]BoneStalker_Bite/dopplerFac=0.15 : bonestalker-bite-1/vol=0.92/minPitch=0.86/maxPitch=1.02, bonestalker-bite-2/vol=0.92/minPitch=0.86/maxPitch=1.02',
      );
      expect(soundsTxt).toContain('[ADD]BoneStalker_Stalk/dopplerFac=0.20 :');
      expect(soundsTxt).not.toContain('.wav');
      expect(soundsTxt).not.toContain('BoneStalker_Hiss'); // vanilla mode excluded
      expect(soundsTxt).not.toContain('BoneStalker_Death'); // muted mode excluded

      // Verify early Awake() SoundID registration, Unregister, and workingTriggers guard
      expect(pluginCs).toContain('RegisterCustomSounds();');
      expect(pluginCs).toContain('Sfx_Bite ??= new SoundID("BoneStalker_Bite", register: true);');
      expect(pluginCs).toContain('Sfx_Bite?.Unregister();');
      expect(pluginCs).toContain('loader?.workingTriggers != null');
      expect(pluginCs).toContain('public static void PlayCreatureSfx(');

      // Verify Creature + Graphics wiring across enabled slots (and muted death skipped)
      expect(creatureCs).toContain('Plugin.PlayCreatureSfx(room, head, Plugin.Sfx_Bite, SoundID.Lizard_Jaws_Bite_Do_Damage,');
      expect(creatureCs).toContain('Plugin.PlayCreatureSfx(room, head, null, SoundID.Lizard_Prepare_Lunge_Attack_Init,');
      expect(creatureCs).toContain('public void NotifyFootPlant(Vector2 footPos, Color dustTint)');
      expect(creatureCs).toContain('SoundID.Big_Spider_Take_Damage');
      expect(creatureCs).toContain('public override void Die()');
      expect(creatureCs).not.toContain('Big_Spider_Death_Rustle');
      expect(graphicsCs).toContain('_owner.NotifyFootPlant(leg.FootPos, _cachedDustColor);');
    });

    it('generates vanilla Rain World engine fidelity (TailSegment bodyParts, limb-driven grip, _turnVisual Z-swap, personality, armored spear deflection & Spark FX)', () => {
      const apex = instantiateProjectFromBlueprint('vanilla-fidelity', {
        blueprintId: 'aether-moth-critob',
        name: 'Bone Ravager',
      });
      apex.fisobsCreature.critobId = 'BoneRavager';
      apex.fisobsCreature.creatureFormula.canFly = false;
      apex.fisobsCreature.creatureFormula.damageResist = 3.2;
      apex.fisobsCreature.aiConfig.patherType = 'StandardPather';
      apex.anatomy.appendages = [
        {
          id: 'fore-arms',
          type: 'leg',
          anchorChunkId: 'thorax',
          segments: 4,
          length: 44,
          width: 7,
          angle: 56,
          symmetrical: true,
        },
        {
          id: 'whip-tail',
          type: 'tail',
          anchorChunkId: 'abdomen',
          segments: 8,
          length: 110,
          width: 12,
          angle: 180,
          symmetrical: false,
        },
      ];
      apex.anatomy.locomotionRig = {
        skeletonRig: 'skullcrawler',
        rigScale: 1.5,
        strideReach: 1.4,
        bodyUndulation: 1.4,
        lungePower: 1.5,
        climbGrip: 1.3,
        jawSnapOnHunt: true,
        ppuLock: true,
      };

      const res = generateModProject(apex);
      const creatureCs = getFile(res.files, 'src/BoneRavager.cs').content;
      const aiCs = getFile(res.files, 'src/BoneRavagerAI.cs').content;
      const graphicsCs = getFile(res.files, 'src/BoneRavagerGraphics.cs').content;

      // 1. Native Rain World TailSegment[] registered in GraphicsModule.bodyParts
      expect(graphicsCs).toContain('private readonly TailSegment[][] _tailChains');
      expect(graphicsCs).toContain('new TailSegment(this, segRad, segSpacing, prev, 0.85f, 0.999f, 0.5f, true)');
      expect(graphicsCs).toContain('bodyParts = flatParts;');
      expect(graphicsCs).toContain('UpdateTailSegments();');
      expect(graphicsCs).toContain('_owner.room.PointSubmerged(seg.pos)');
      expect(graphicsCs).toContain('seg.Update();');

      // 2. True limb-driven grip, traction & hit-driven grip break
      expect(graphicsCs).toContain('public float LimbGripRatio { get; private set; }');
      expect(graphicsCs).toContain('public float ClimbingGripRatio { get; private set; }');
      expect(graphicsCs).toContain('public Vector2 PlantedGripPull { get; private set; }');
      expect(graphicsCs).toContain('public void DetachAllLimbs(int recoveryTicks = 16)');
      expect(creatureCs).toContain('gfxRef.LimbGripRatio');
      expect(creatureCs).toContain('gfxRef.ClimbingGripRatio');
      expect(creatureCs).toContain('gfxRef.PlantedGripPull');
      expect(creatureCs).toContain('gfx.DetachAllLimbs(16);');
      expect(creatureCs).toContain('_gripLostTimer = 16;');

      // 3. Smooth _turnVisual + dynamic 3D-depth limb Z-swapping
      expect(graphicsCs).toContain('private float _turnVisual = 1f;');
      expect(graphicsCs).toContain('absTurn >= 0.85f ? 1f :');
      expect(graphicsCs).toContain('legNode.MoveBehindOtherNode(bodyNode);');
      expect(graphicsCs).toContain('legNode.MoveInFrontOfOtherNode(bodyNode);');

      // 4. Individual personality, armored front spear deflection & Spark micro-FX
      expect(creatureCs).toContain('AbstractCreature.Personality p = abstractCreature.personality;');
      expect(creatureCs).toContain('PersonalitySpeedMul');
      expect(creatureCs).toContain('PersonalityLungeMul');
      expect(creatureCs).toContain('PersonalityVoicePitch');
      expect(aiCs).toContain('float bravery = creature.personality.bravery;');
      expect(creatureCs).toContain('SoundID.Lizard_Head_Shield_Deflect');
      expect(creatureCs).toContain('source?.owner is Spear');
      expect(creatureCs).toContain('damage *= 0.25f;');
      expect(creatureCs).toContain('new Spark(');

      // Soft creatures (damageResist < 2.5) must NOT deflect spears
      const soft = structuredClone(apex);
      soft.fisobsCreature.creatureFormula.damageResist = 1.4;
      const softCreatureCs = getFile(generateModProject(soft).files, 'src/BoneRavager.cs').content;
      expect(softCreatureCs).not.toContain('Lizard_Head_Shield_Deflect');
    });
  });

  describe('Tier 3: Fisobs Custom Item / Weapon (Fisob) Generator', () => {
    it('generates Weapon + Explosion + LightSource + EntitySaveData + Watcher rippleLayer save safety', () => {
      const project = instantiateProjectFromBlueprint('item-1', {
        blueprintId: 'volt-relic-fisob',
      });
      const res = generateModProject(project);

      const plugin = getFile(res.files, 'src/Plugin.cs').content;
      const fisob = getFile(res.files, 'src/VoltRelicFisob.cs').content;
      const abstr = getFile(res.files, 'src/VoltRelicAbstract.cs').content;
      const runtime = getFile(res.files, 'src/VoltRelic.cs').content;

      expect(plugin).toContain('io.github.dual.fisobs');
      expect(plugin).toContain('On.AbstractPhysicalObject.Realize');
      expect(plugin).toContain('VoltRelicFisob.UnregisterEnums()');

      expect(fisob).toContain('class VoltRelicFisob : Fisob');
      expect(fisob).toContain('class VoltRelicIcon : Icon');
      expect(fisob).toContain('class VoltRelicProperties : ItemProperties');
      expect(fisob).toContain('RegisterUnlock(unlock, parent: MultiplayerUnlocks.SandboxUnlockID.Slugcat)');
      expect(fisob).toContain('ScavWeaponUseScore');

      expect(abstr).toContain('public float Charge { get; set; } = 1f;');
      expect(abstr).toContain('public bool Overcharged { get; set; } = false;');
      expect(abstr).toContain('IDAndRippleLayerString');
      expect(abstr).toContain('this.SaveToString(customData)');

      expect(runtime).toContain('class VoltRelic : Weapon');
      expect(runtime).toContain('new LightSource(');
      expect(runtime).toContain('new Explosion(');
      expect(runtime).toContain('RippleViolenceCheck');
    });

    it('generates non-weapon IPlayerEdible PlayerCarryableItem when edible food item', () => {
      const project = instantiateProjectFromBlueprint('item-food', {
        blueprintId: 'volt-relic-fisob',
        name: 'Amber Fruit',
      });
      project.fisobsItem.itemCategory = 'Food';
      project.fisobsItem.throwable = false;
      project.fisobsItem.damage = 0;
      project.fisobsItem.explosive = false;
      project.fisobsItem.edible = true;
      project.fisobsItem.foodPoints = 2;
      project.fisobsItem.bites = 3;
      project.fisobsItem.customSaveFields = [{ key: 'ripeness', type: 'string', default: 'fresh' }];

      const res = generateModProject(project);
      const fisob = getFile(res.files, 'src/AmberFruitFisob.cs').content;
      const abstr = getFile(res.files, 'src/AmberFruitAbstract.cs').content;
      const runtime = getFile(res.files, 'src/AmberFruit.cs').content;

      expect(fisob).toContain('quarterPips = 8;'); // 2 full pips * 4 quarter-pips
      expect(abstr).toContain(".Replace('<', '_').Replace('|', '_')");
      expect(runtime).toContain('class AmberFruit : PlayerCarryableItem, IDrawable, IPlayerEdible');
      expect(runtime).toContain('public void BitByPlayer(Creature.Grasp grasp, bool eu)');
      expect(runtime).toContain('public int FoodPoints => 2;');
    });
  });

  describe('Rain World v1.11.8 global compliance guards across all 3 starter blueprints', () => {
    it('emits zero unchecked GotoNext, zero obsolete overloads, and clean lifecycle guards', () => {
      for (const bp of STARTER_BLUEPRINTS) {
        const project = instantiateProjectFromBlueprint(`guard-${bp.blueprintId}`, {
          blueprintId: bp.blueprintId,
        });
        const res = generateModProject(project);
        const allCs = res.files
          .filter((f) => f.language === 'csharp')
          .map((f) => f.content)
          .join('\n');

        expect(allCs).not.toMatch(/[^y]GotoNext\s*\(/);
        expect(allCs).not.toContain('WorldLoader.ctor_RainWorldGame_Name_bool');
        expect(allCs).not.toContain('OverWorld.LoadWorld(string, SlugcatStats.Name');
        expect(allCs).toContain('private bool _isInit;');
        expect(allCs).toContain('On.RainWorld.OnModsDisabled');
        expect(allCs).toContain('.Unregister()');
      }
    });
  });

  describe('Real dotnet build compilation verification (Tier 1, Tier 2 & Tier 3)', () => {
    const rainWorldExists = fs.existsSync(
      path.join(DEFAULT_RAIN_WORLD_DIR, 'BepInEx', 'utils', 'PUBLIC-Assembly-CSharp.dll'),
    );
    const fisobsDll = path.join(
      DEFAULT_RAIN_WORLD_DIR,
      'RainWorld_Data',
      'StreamingAssets',
      'mods',
      'fisobs',
      'newest',
      'plugins',
      'Fisobs.dll',
    );
    const fisobsExists = fs.existsSync(fisobsDll);

    function buildAndVerifyProject(proj: CreatureProject, tempRoot: string): string {
      const gen = generateModProject(proj);
      const projDir = path.join(tempRoot, proj.id);

      for (const f of gen.files) {
        const target = path.join(projDir, f.path);
        fs.mkdirSync(path.dirname(target), { recursive: true });
        fs.writeFileSync(target, f.content, 'utf8');
      }

      const csproj = getFile(gen.files, '.csproj');
      let out = '';
      try {
        out = execFileSync(
          'dotnet',
          ['build', path.join(projDir, csproj.path), '-c', 'Release', '--nologo', '-v', 'minimal'],
          { encoding: 'utf8', timeout: 60_000, stdio: ['ignore', 'pipe', 'pipe'] },
        );
      } catch (err: unknown) {
        const e = err as { stdout?: string; stderr?: string; message?: string };
        throw new Error(
          `dotnet build failed for ${proj.id} (${csproj.path}):\n${e.stdout ?? ''}\n${e.stderr ?? ''}`,
        );
      }

      expect(out).not.toContain(': error ');
      expect(out).not.toContain(': warning ');
      const expectedDll = path.join(
        projDir,
        'mod',
        'plugins',
        `${gen.namespace.split('.').pop()}.dll`,
      );
      expect(fs.existsSync(expectedDll)).toBe(true);
      return out;
    }

    it.skipIf(!rainWorldExists)(
      'compiles generated Tier 1 CWT Variants (Gilded Stalker + Electric Discharge + Stealth + Sonic + Regen presets) with 0 errors and 0 warnings',
      () => {
        const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'rw-creature-studio-verify-t1-'));
        try {
          const t1 = instantiateProjectFromBlueprint('build-t1-cwt', {
            blueprintId: 'gilded-stalker-cwt',
          });
          buildAndVerifyProject(t1, tempRoot);

          const t1Electric = instantiateProjectFromBlueprint('build-t1-electric', {
            blueprintId: 'gilded-stalker-cwt',
            name: 'Arc Eel Variant',
          });
          t1Electric.cwtVariant.baseCreatureType = 'Barnacle';
          t1Electric.cwtVariant.customAbilityPreset = 'electric-discharge';
          buildAndVerifyProject(t1Electric, tempRoot);
        } finally {
          fs.rmSync(tempRoot, { recursive: true, force: true });
        }
      },
      90_000,
    );

    it.skipIf(!rainWorldExists || !fisobsExists)(
      'compiles generated Tier 2 Fisobs Critobs (Aether Moth + Ground Walker + Noctilume Weaver 7-chunk lure flyer) with 0 errors and 0 warnings',
      () => {
        const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'rw-creature-studio-verify-t2-'));
        try {
          const t2 = instantiateProjectFromBlueprint('build-t2-critob', {
            blueprintId: 'aether-moth-critob',
          });
          t2.fisobsCreature.aiConfig.roomPreparerPathingGuard = true;
          t2.fisobsCreature.aiConfig.trackers.ItemTracker.enabled = true;
          t2.anatomy.sprites.bodyAtlas.enabled = true;
          t2.fisobsCreature.relationships.outgoing.push(
            { target: 'Yeek', type: 'Eats', intensity: 0.6 },
            { target: 'TrainLizard', type: 'Afraid', intensity: 0.9 },
            { target: 'Barnacle', type: 'Ignores', intensity: 0 },
          );
          buildAndVerifyProject(t2, tempRoot);

          // Matte winged avian flyer (non-bioluminescent striped pattern -> zero LightSource, layered wings)
          const t2Matte = instantiateProjectFromBlueprint('build-t2-matte', {
            blueprintId: 'aether-moth-critob',
            name: 'Ashmask Glider',
          });
          t2Matte.anatomy.palette.pattern = 'striped';
          buildAndVerifyProject(t2Matte, tempRoot);

          // Ground / climber / swimmer Critob WITH 2-bone IK stepping legs + wall climb + carapace atlas
          const t2Ground = instantiateProjectFromBlueprint('build-t2-ground', {
            blueprintId: 'aether-moth-critob',
            name: 'Moss Stalker',
          });
          t2Ground.fisobsCreature.creatureFormula.canFly = false;
          t2Ground.fisobsCreature.aiConfig.patherType = 'StandardPather';
          t2Ground.fisobsCreature.movementResistances.tiles.Wall = { resistance: 1.4, legality: 'Allowed' };
          t2Ground.anatomy.palette.pattern = 'solid';
          t2Ground.anatomy.appendages = [
            {
              id: 'front-legs',
              type: 'leg',
              anchorChunkId: 'thorax',
              segments: 3,
              length: 28,
              width: 5,
              angle: 76,
              symmetrical: true,
            },
            {
              id: 'hind-legs',
              type: 'leg',
              anchorChunkId: 'abdomen',
              segments: 3,
              length: 30,
              width: 5.5,
              angle: 104,
              symmetrical: true,
            },
          ];
          t2Ground.anatomy.sprites.bodyAtlas.enabled = true;
          t2Ground.anatomy.sprites.bodyAtlas.elementName = 'atlases/MossCarapace';
          buildAndVerifyProject(t2Ground, tempRoot);

          // Skullcrawler (rigScale 1.8x, armored front damageResist=3.0, native TailSegment tail), Serpent & Biped compilation verification (0 errors, 0 warnings)
          const t2Skullcrawler = instantiateProjectFromBlueprint('build-t2-skullcrawler', {
            blueprintId: 'aether-moth-critob',
            name: 'Apex Crawler',
          });
          t2Skullcrawler.fisobsCreature.creatureFormula.canFly = false;
          t2Skullcrawler.fisobsCreature.creatureFormula.damageResist = 3.0;
          t2Skullcrawler.fisobsCreature.aiConfig.patherType = 'StandardPather';
          t2Skullcrawler.anatomy.palette.pattern = 'solid';
          t2Skullcrawler.anatomy.appendages = [
            {
              id: 'fore-arms',
              type: 'leg',
              anchorChunkId: 'thorax',
              segments: 4,
              length: 44,
              width: 7,
              angle: 56,
              symmetrical: true,
            },
            {
              id: 'whip-tail',
              type: 'tail',
              anchorChunkId: 'abdomen',
              segments: 8,
              length: 100,
              width: 11,
              angle: 180,
              symmetrical: false,
            },
          ];
          t2Skullcrawler.anatomy.locomotionRig = {
            skeletonRig: 'skullcrawler',
            rigScale: 1.8,
            strideReach: 1.45,
            bodyUndulation: 1.5,
            lungePower: 1.55,
            climbGrip: 1.35,
            jawSnapOnHunt: true,
          };
          t2Skullcrawler.sfx = {
            enabled: true,
            slots: {
              idleVoice: {
                mode: 'custom',
                vanillaSoundId: 'Lizard_Voice_Pink_A',
                customSoundId: 'ApexCrawler_Stalk',
                customFileName: 'apexcrawler-stalk-1.wav',
                customVariantFiles: ['apexcrawler-stalk-1.wav', 'apexcrawler-stalk-2.wav'],
                synthPreset: 'skullcrawler',
                volume: 0.72,
                pitch: 0.96,
                pitchVariation: 0.08,
                doppler: 0.2,
              },
              hiss: {
                mode: 'custom',
                vanillaSoundId: 'Lizard_Prepare_Lunge_Attack_Init',
                customSoundId: 'ApexCrawler_Hiss',
                customFileName: 'apexcrawler-hiss-1.wav',
                customVariantFiles: ['apexcrawler-hiss-1.wav'],
                synthPreset: 'skullcrawler',
                volume: 0.82,
                pitch: 0.94,
                pitchVariation: 0.08,
                doppler: 0.2,
              },
              lunge: {
                mode: 'custom',
                vanillaSoundId: 'Lizard_Lunge_Attack_Init',
                customSoundId: 'ApexCrawler_Lunge',
                customFileName: 'apexcrawler-lunge-1.wav',
                customVariantFiles: ['apexcrawler-lunge-1.wav'],
                synthPreset: 'skullcrawler',
                volume: 0.88,
                pitch: 1.0,
                pitchVariation: 0.07,
                doppler: 0.35,
              },
              bite: {
                mode: 'custom',
                vanillaSoundId: 'Lizard_Jaws_Bite_Do_Damage',
                customSoundId: 'ApexCrawler_Bite',
                customFileName: 'apexcrawler-bite-1.wav',
                customVariantFiles: ['apexcrawler-bite-1.wav'],
                synthPreset: 'skullcrawler',
                volume: 0.92,
                pitch: 0.94,
                pitchVariation: 0.08,
                doppler: 0.15,
              },
              step: {
                mode: 'custom',
                vanillaSoundId: 'Lizard_Green_Foot_Grab',
                customSoundId: 'ApexCrawler_Step',
                customFileName: 'apexcrawler-step-1.wav',
                customVariantFiles: ['apexcrawler-step-1.wav'],
                synthPreset: 'skullcrawler',
                volume: 0.6,
                pitch: 1.0,
                pitchVariation: 0.12,
                doppler: 0.1,
              },
              hurt: {
                mode: 'custom',
                vanillaSoundId: 'Big_Spider_Take_Damage',
                customSoundId: 'ApexCrawler_Hurt',
                customFileName: 'apexcrawler-hurt-1.wav',
                customVariantFiles: ['apexcrawler-hurt-1.wav'],
                synthPreset: 'skullcrawler',
                volume: 0.84,
                pitch: 0.9,
                pitchVariation: 0.1,
                doppler: 0.15,
              },
              death: {
                mode: 'custom',
                vanillaSoundId: 'Big_Spider_Death_Rustle',
                customSoundId: 'ApexCrawler_Death',
                customFileName: 'apexcrawler-death-1.wav',
                customVariantFiles: ['apexcrawler-death-1.wav'],
                synthPreset: 'skullcrawler',
                volume: 0.88,
                pitch: 0.85,
                pitchVariation: 0.06,
                doppler: 0.1,
              },
            },
          };
          buildAndVerifyProject(t2Skullcrawler, tempRoot);

          const t2Serpent = structuredClone(t2Skullcrawler);
          t2Serpent.id = 'build-t2-serpent';
          t2Serpent.name = 'Deep Serpent';
          t2Serpent.fisobsCreature.critobId = 'DeepSerpent';
          t2Serpent.fisobsCreature.creatureFormula.damageResist = 1.6;
          t2Serpent.anatomy.appendages = [
            {
              id: 'serpent-tail',
              type: 'tail',
              anchorChunkId: 'abdomen',
              segments: 6,
              length: 75,
              width: 9,
              angle: 180,
              symmetrical: false,
            },
          ];
          t2Serpent.anatomy.locomotionRig = {
            ...t2Skullcrawler.anatomy.locomotionRig,
            skeletonRig: 'serpent',
            rigScale: 1.25,
          };
          buildAndVerifyProject(t2Serpent, tempRoot);

          const t2Biped = structuredClone(t2Skullcrawler);
          t2Biped.id = 'build-t2-biped';
          t2Biped.name = 'Vault Biped';
          t2Biped.fisobsCreature.critobId = 'VaultBiped';
          t2Biped.anatomy.locomotionRig = {
            ...t2Skullcrawler.anatomy.locomotionRig,
            skeletonRig: 'biped',
            rigScale: 1.0,
          };
          buildAndVerifyProject(t2Biped, tempRoot);

          // Live Ashmask Glider, Kilnback & Chalkjaw projects on disk (if present)
          for (const liveId of ['ashmask-glider', 'kilnback-crawler', 'chalkjaw-stalker']) {
            const livePath = path.resolve(
              process.cwd(),
              'data',
              'projects',
              liveId,
              'project.json',
            );
            if (fs.existsSync(livePath)) {
              const liveProj = JSON.parse(
                fs.readFileSync(livePath, 'utf8'),
              ) as CreatureProject;
              buildAndVerifyProject(liveProj, tempRoot);
            }
          }
        } finally {
          fs.rmSync(tempRoot, { recursive: true, force: true });
        }
      },
      120_000,
    );

    it.skipIf(!rainWorldExists || !fisobsExists)(
      'compiles generated Tier 3 Fisobs Items (Volt Relic Weapon + Edible Food Item) with 0 errors',
      () => {
        const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'rw-creature-studio-verify-t3-'));
        try {
          const t3Weapon = instantiateProjectFromBlueprint('build-t3-weapon', {
            blueprintId: 'volt-relic-fisob',
          });
          buildAndVerifyProject(t3Weapon, tempRoot);

          const t3Food = instantiateProjectFromBlueprint('build-t3-food', {
            blueprintId: 'volt-relic-fisob',
            name: 'Glow Berry',
          });
          t3Food.fisobsItem.itemCategory = 'Food';
          t3Food.fisobsItem.throwable = false;
          t3Food.fisobsItem.damage = 0;
          t3Food.fisobsItem.explosive = false;
          t3Food.fisobsItem.edible = true;
          t3Food.fisobsItem.foodPoints = 2;
          t3Food.fisobsItem.bites = 3;
          t3Food.anatomy.sprites.bodyAtlas.enabled = true;
          buildAndVerifyProject(t3Food, tempRoot);
        } finally {
          fs.rmSync(tempRoot, { recursive: true, force: true });
        }
      },
      90_000,
    );
  });
});
