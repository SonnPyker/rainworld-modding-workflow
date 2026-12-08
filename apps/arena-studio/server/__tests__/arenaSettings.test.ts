import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { WORKSPACE_ROOT } from '../security.js';
import {
  parseArenaSpawnsText,
  parseRoomSettingsText,
  serializeArenaSpawnsText,
  serializeRoomSettingsText,
} from '../arenaSettings.js';

describe('arenaSettings — Rain World v1.11.8 round-trip parser & serializer', () => {
  const skywardLevelsDir = path.join(WORKSPACE_ROOT, 'my-mods', 'skyward-reliquary', 'mod', 'levels');
  const rustmillLevelsDir = path.join(WORKSPACE_ROOT, 'my-mods', 'rustmill-viaduct', 'mod', 'levels');

  it('round-trips real skyward reliquary_settings.txt losslessly', () => {
    const filePath = path.join(skywardLevelsDir, 'skyward reliquary_settings.txt');
    const raw = fs.existsSync(filePath)
      ? fs.readFileSync(filePath, 'utf8')
      : [
          'Template: NONE',
          'DangerType: FloodAndRain',
          'Palette: 5',
          'EffectColorA: 1',
          'EffectColorB: 13',
          'CeilingDrips: 0.42',
          'Grime: 0.28',
          'Effects: Fog-0.32-20-20, Flies-0.12-20-40, Bloom-0.14-20-60, LightBurn-0.08-20-80',
          'PlacedObjects: LightBeam><120><800><-420~1180~-260~1180~0~0~-160~0~0.2~0~None~0~1~0, LightBeam><700><800><-200~900~-100~900~0~0~-100~0~0.2~0~None~0~1~0, LightBeam><1200><800><-200~900~-100~900~0~0~-100~0~0.2~0~None~0~1~0, LightSource><200><200><0.8~EffectColor2~210~0~45~75~0~0~None~0~0, LightSource><300><200><0.8~EffectColor2~210~0~45~75~0~0~None~0~0, LightSource><400><200><0.8~EffectColor2~210~0~45~75~0~0~None~0~0, LightSource><500><200><0.8~EffectColor2~210~0~45~75~0~0~None~0~0, LightSource><600><200><0.8~EffectColor2~210~0~45~75~0~0~None~0~0, LightSource><700><200><0.8~EffectColor2~210~0~45~75~0~0~None~0~0, LightSource><800><200><0.8~EffectColor2~210~0~45~75~0~0~None~0~0, DangleFruit><300><400><0~0~2~3, DangleFruit><400><400><0~0~2~3, DangleFruit><500><400><0~0~2~3, WaterNut><300><100><0~0~2~3, WaterNut><400><100><0~0~2~3, WaterNut><500><100><0~0~2~3, InsectGroup><300><300><0~0~0~0~ButterflyA~0.5, InsectGroup><400><300><0~0~0~0~FireFly~0.5, InsectGroup><500><300><0~0~0~0~FireFly~0.5, ' +
            Array.from({ length: 22 }, (_, i) => `MultiplayerItem><${100 + i * 20}><200><Spear~17~-10~0.92`).join(', '),
          'AmbientSounds: OMNI><AM_ENV-Wind.ogg><100><100><0.4><1, OMNI><AM_ENV-Rain.ogg><100><200><0.3><1, SPOT><AM_ENV-WaterCave.ogg><200><200><0.6><1><400><200><-160><-140><0><0.45, SPOT><AM_ENV-Drips.ogg><300><200><0.5><1><800><300><-160><-140><0><0.45',
        ].join('\n');

    const parsed = parseRoomSettingsText(raw);
    expect(parsed.template).toBe('NONE');
    expect(parsed.dangerType).toBe('FloodAndRain');
    expect(parsed.palette).toBe(5);
    expect(parsed.effectColorA).toBe(1);
    expect(parsed.effectColorB).toBe(13);
    expect(parsed.ceilingDrips).toBeCloseTo(0.42);
    expect(parsed.grime).toBeCloseTo(0.28);
    expect(parsed.effects).toHaveLength(4);
    expect(parsed.effects[0]).toEqual({ type: 'Fog', amount: 0.32, panelX: 20, panelY: 20 });

    const lightBeams = parsed.placedObjects.filter((p) => p.type === 'LightBeam');
    const lightSources = parsed.placedObjects.filter((p) => p.type === 'LightSource');
    const dangleFruits = parsed.placedObjects.filter((p) => p.type === 'DangleFruit');
    const waterNuts = parsed.placedObjects.filter((p) => p.type === 'WaterNut');
    const insectGroups = parsed.placedObjects.filter((p) => p.type === 'InsectGroup');
    const mpItems = parsed.placedObjects.filter((p) => p.type === 'MultiplayerItem');

    expect(lightBeams).toHaveLength(3);
    expect(lightBeams[0].lightBeam?.quadOffsets[0]).toEqual({ x: -420, y: 1180 });
    expect(lightBeams[0].lightBeam?.alpha).toBeCloseTo(0.2);

    expect(lightSources).toHaveLength(7);
    expect(lightSources[0].lightSource?.colorType).toBe('EffectColor2');
    expect(lightSources[0].lightSource?.radius).toBe(210);

    expect(dangleFruits).toHaveLength(3);
    expect(dangleFruits[0].food).toEqual({ handleX: 0, handleY: 0, minCount: 2, maxCount: 3 });

    expect(waterNuts).toHaveLength(3);
    expect(insectGroups).toHaveLength(3);
    expect(insectGroups[0].insectGroup?.insectType).toBe('ButterflyA');
    expect(insectGroups[1].insectGroup?.insectType).toBe('FireFly');

    expect(mpItems).toHaveLength(22);
    expect(mpItems[0].multiplayerItem).toEqual({
      itemType: 'Spear',
      handleX: 17,
      handleY: -10,
      chance: 0.92,
    });

    expect(parsed.ambientSounds).toHaveLength(4);
    expect(parsed.ambientSounds.filter((s) => s.kind === 'OMNI')).toHaveLength(2);
    expect(parsed.ambientSounds.filter((s) => s.kind === 'SPOT')).toHaveLength(2);
    expect(parsed.ambientSounds[2].sample).toBe('AM_ENV-WaterCave.ogg');
    expect(parsed.ambientSounds[2].taper).toBeCloseTo(0.45);
    expect(parsed.extraLines).toEqual([]);

    // Serialize -> Re-parse must match structurally 1:1
    const serialized = serializeRoomSettingsText(parsed);
    const reparsed = parseRoomSettingsText(serialized);
    expect(reparsed).toEqual(parsed);
  });

  it('round-trips real skyward reliquary_arena.txt losslessly', () => {
    const filePath = path.join(skywardLevelsDir, 'skyward reliquary_arena.txt');
    const raw = fs.existsSync(filePath)
      ? fs.readFileSync(filePath, 'utf8')
      : [
          'GoalAmount - 10',
          'DenGroup - WEST_CRAG - 4',
          'DenGroup - EAST_DOME - 5',
          'DenGroup - ALLDENS - 4,5',
          'CreatureGroup - LIZARDS - chance:0.85',
          'CreatureGroup - PREDATORS - chance:0.5',
          'CreatureGroup - FLYERS - chance:0.6',
          'CreatureGroup - BOSSES - chance:0.25',
          'Creature - PinkLizard - dens:WEST_CRAG - chance:0.8 - amount:1-1 - group:LIZARDS',
          'Creature - GreenLizard - dens:EAST_DOME - chance:0.8 - amount:1-1 - group:LIZARDS',
          'Creature - WhiteLizard - dens:ALLDENS - chance:0.7 - amount:1-1 - group:PREDATORS',
          'Creature - CyanLizard - dens:ALLDENS - chance:0.7 - amount:1-1 - group:PREDATORS',
          'Creature - BlueLizard - dens:WEST_CRAG - chance:0.7 - amount:1-1 - group:LIZARDS',
          'Creature - Salamander - dens:EAST_DOME - chance:0.7 - amount:1-1 - group:LIZARDS',
          'Creature - Squidcada - dens:ALLDENS - chance:0.8 - amount:1-2 - group:FLYERS',
          'Creature - Scavenger - dens:ALLDENS - chance:0.6 - amount:1-1 - group:PREDATORS',
          'Creature - DropBug - dens:WEST_CRAG - chance:0.4 - amount:1-1 - RARE',
          'Creature - Vulture - dens:ALLDENS - chance:0.3 - amount:1-1 - group:BOSSES - RARE',
          'Creature - KingVulture - dens:ALLDENS - chance:0.2 - amount:1-1 - group:BOSSES - RARE',
        ].join('\n');

    const parsed = parseArenaSpawnsText(raw);
    expect(parsed.goalAmount).toBe(10);
    expect(parsed.denGroups).toEqual([
      { name: 'WEST_CRAG', dens: [4] },
      { name: 'EAST_DOME', dens: [5] },
      { name: 'ALLDENS', dens: [4, 5] },
    ]);
    expect(parsed.creatureGroups).toHaveLength(4);
    expect(parsed.creatures).toHaveLength(11);
    expect(parsed.creatures.filter((c) => c.rare).map((c) => c.creature)).toEqual([
      'DropBug',
      'Vulture',
      'KingVulture',
    ]);
    expect(parsed.extraLines).toEqual([]);

    const serialized = serializeArenaSpawnsText(parsed);
    const reparsed = parseArenaSpawnsText(serialized);
    expect(reparsed.goalAmount).toBe(parsed.goalAmount);
    expect(reparsed.denGroups).toEqual(parsed.denGroups);
    expect(reparsed.creatureGroups).toEqual(parsed.creatureGroups);
    expect(reparsed.creatures.map(({ id: _id, ...rest }) => rest)).toEqual(
      parsed.creatures.map(({ id: _id, ...rest }) => rest)
    );
  });

  it('round-trips multi-camera FadePalette and CustomDecal in rustmill viaduct_settings.txt', () => {
    const filePath = path.join(rustmillLevelsDir, 'rustmill viaduct_settings.txt');
    const raw = fs.existsSync(filePath)
      ? fs.readFileSync(filePath, 'utf8')
      : [
          'Template: NONE',
          'Palette: 18',
          'FadePalette: 14, 0.08, 0.18, 0.78, 0.46',
          'PlacedObjects: ' +
            Array.from(
              { length: 5 },
              (_, i) =>
                `CustomDecal><${200 + i * 100}><300><-60~-60~60~-60~60~60~-60~60~0~0~0~rust1~0.2~0~0.2~0~0.2~0~0.2~0`
            ).join(', '),
        ].join('\n');

    const parsed = parseRoomSettingsText(raw);
    expect(parsed.palette).toBe(18);
    expect(parsed.fadePalette).toEqual({
      palette: 14,
      strengths: [0.08, 0.18, 0.78, 0.46],
    });
    const decals = parsed.placedObjects.filter((p) => p.type === 'CustomDecal');
    expect(decals).toHaveLength(5);
    expect(decals[0].customDecal?.imageName).toBe('rust1');
    expect(decals[0].customDecal?.alpha).toBeCloseTo(0.2);

    // Modify a CustomDecal imageName and ensure the rest of the 20-token quad is preserved
    decals[0].customDecal = { imageName: 'rust_custom', alpha: 0.35 };
    const serialized = serializeRoomSettingsText(parsed);
    const reparsed = parseRoomSettingsText(serialized);
    const updatedDecal = reparsed.placedObjects.find((p) => p.type === 'CustomDecal')!;
    expect(updatedDecal.customDecal?.imageName).toBe('rust_custom');
    expect(updatedDecal.customDecal?.alpha).toBeCloseTo(0.35);
    expect(updatedDecal.rawData.split('~')).toHaveLength(20);
    expect(reparsed.fadePalette).toEqual(parsed.fadePalette);
  });

  it('preserves unknown lines, SpotLight, RainIntensity, and custom POM placed objects verbatim', () => {
    const sample = [
      'Template: NONE',
      'DangerType: Blizzard',
      'RainIntensity: 0.75',
      'RumbleIntensity: 0.4',
      'Grime: 0.15',
      'Palette: 21',
      'FadePalette: 7, 0.35',
      'EffectColorA: 3',
      'EffectColorB: 18',
      'CustomModFlag: Enabled|42',
      'PlacedObjects: SpotLight><400><600><240~0.75~White~25~-150, SeedCob><320><420><0~0~1~2, CustomPomPortal><500><500><warp~alpha~99, ',
      'AmbientSounds: OMNI><AM_ENV-NatWind.ogg><500><500><0.3><1, ',
    ].join('\r\n');

    const parsed = parseRoomSettingsText(sample);
    expect(parsed.rainIntensity).toBeCloseTo(0.75);
    expect(parsed.rumbleIntensity).toBeCloseTo(0.4);
    expect(parsed.extraLines).toEqual(['CustomModFlag: Enabled|42']);
    expect(parsed.placedObjects).toHaveLength(3);
    expect(parsed.placedObjects[0].spotLight).toEqual({
      radius: 240,
      alpha: 0.75,
      colorType: 'White',
      handleX: 25,
      handleY: -150,
    });
    expect(parsed.placedObjects[1].food).toEqual({
      handleX: 0,
      handleY: 0,
      minCount: 1,
      maxCount: 2,
    });
    expect(parsed.placedObjects[2].type).toBe('CustomPomPortal');
    expect(parsed.placedObjects[2].rawData).toBe('warp~alpha~99');

    // Mutate SpotLight radius and serialize
    parsed.placedObjects[0].spotLight!.radius = 310;
    const out = serializeRoomSettingsText(parsed);
    expect(out).toContain('CustomModFlag: Enabled|42');
    expect(out).toContain('CustomPomPortal><500><500><warp~alpha~99');
    expect(out).toContain('SpotLight><400><600><310~0.75~White~25~-150');

    const reparsed = parseRoomSettingsText(out);
    expect(reparsed.rainIntensity).toBeCloseTo(0.75);
    expect(reparsed.extraLines).toEqual(['CustomModFlag: Enabled|42']);
    expect(reparsed.placedObjects[0].spotLight?.radius).toBe(310);
  });
});
