#if HAS_FISOBS
using System.Collections.Generic;
using Fisobs.Core;
using Fisobs.Creatures;
using Fisobs.Sandbox;
using UnityEngine;

namespace MyCreatureVariantMod;

/// <summary>
/// Optional Fisobs Critob registration automatically enabled when Fisobs.dll is present at build time
/// (DefineConstants += HAS_FISOBS in MyCreatureVariantMod.csproj).
/// </summary>
public sealed class VariantCritob : Critob
{
    public static CreatureTemplate.Type? MyVariantType { get; private set; }
    public static MultiplayerUnlocks.SandboxUnlockID? MyVariantUnlock { get; private set; }

    public static void Register()
    {
        MyVariantType ??= new CreatureTemplate.Type("MyCrestLizard", register: true);
        MyVariantUnlock ??= new MultiplayerUnlocks.SandboxUnlockID("MyCrestLizard", register: true);
        Content.Register(new VariantCritob(MyVariantType, MyVariantUnlock));
    }

    public static void UnregisterEnums()
    {
        MyVariantType?.Unregister();
        MyVariantType = null;

        MyVariantUnlock?.Unregister();
        MyVariantUnlock = null;
    }

    private VariantCritob(
        CreatureTemplate.Type type,
        MultiplayerUnlocks.SandboxUnlockID unlock) : base(type)
    {
        CreatureName = "Crest Lizard";
        Icon = new SimpleIcon("icon_MyVariant", Color.white);
        LoadedPerformanceCost = 100f;
        SandboxPerformanceCost = new SandboxPerformanceCost(0.5f, 0.5f);
        ShelterDanger = ShelterDanger.Hostile;

        RegisterUnlock(KillScore.Configurable(7), unlock);
    }

    public override CreatureTemplate CreateTemplate()
    {
        CreatureTemplate t = LizardBreeds.BreedTemplate(
            CreatureTemplate.Type.PinkLizard,
            null, null, null, null);
        t.type = Type;
        t.name = CreatureName;
        t.baseDamageResistance = 2.4f;
        return t;
    }

    public override void EstablishRelationships()
    {
        var r = new Relationships(Type);
        r.HasDynamicRelationship(CreatureTemplate.Type.Slugcat, 0.5f);
        r.Eats(CreatureTemplate.Type.Slugcat, 0.85f);
        r.Fears(CreatureTemplate.Type.Vulture, 0.9f);

        if (ModManager.DLCShared)
        {
            r.Eats(DLCSharedEnums.CreatureTemplateType.Yeek, 0.6f);
        }

        if (ModManager.Watcher)
        {
            r.Ignores(Watcher.WatcherEnums.CreatureTemplateType.Barnacle);
        }
    }

    public override IEnumerable<string> WorldFileAliases() =>
        new[] { "crestlizard", "mycrestlizard" };

    public override CreatureTemplate.Type? ArenaFallback() =>
        CreatureTemplate.Type.PinkLizard;

    public override ArtificialIntelligence CreateRealizedAI(AbstractCreature acrit) =>
        new LizardAI(acrit, acrit.world);

    public override Creature CreateRealizedCreature(AbstractCreature acrit) =>
        new Lizard(acrit, acrit.world);
}
#endif
