using System.Collections.Generic;
using Fisobs.Core;
using Fisobs.Creatures;
using Fisobs.Properties;
using Fisobs.Sandbox;
using UnityEngine;

namespace MyFisobsMod;

/// <summary>
/// Fisobs Critob registration: defines CreatureTemplate, relationships, sandbox unlock,
/// and factories for realized Creature + ArtificialIntelligence.
/// </summary>
public sealed class MyCreatureCritob : Critob
{
    public static readonly CreatureTemplate.Type MyCreatureType =
        new("MyCustomCreature", register: true);

    public static readonly MultiplayerUnlocks.SandboxUnlockID MyCreatureUnlock =
        new("MyCustomCreature", register: true);

    public MyCreatureCritob() : base(MyCreatureType)
    {
        CreatureName = "My Custom Creature";
        Icon = new SimpleIcon("Kill_Mouse", new Color(0.45f, 0.85f, 0.9f));
        LoadedPerformanceCost = 10f;
        SandboxPerformanceCost = new SandboxPerformanceCost(0.3f, 0.1f);
        ShelterDanger = ShelterDanger.Safe;

        RegisterUnlock(KillScore.Configurable(2), MyCreatureUnlock);
    }

    public override CreatureTemplate CreateTemplate()
    {
        // Inherit pathing & defaults from a vanilla creature ancestor (e.g. LanternMouse)
        var formula = new CreatureFormula(
            CreatureTemplate.Type.LanternMouse,
            Type,
            CreatureName)
        {
            HasAI = true,
            InstantDeathDamage = 1.5f,
            Pathing = PreBakedPathing.Ancestral(CreatureTemplate.Type.LanternMouse),
            DefaultRelationship = new CreatureTemplate.Relationship(
                CreatureTemplate.Relationship.Type.Ignores, 0f)
        };

        CreatureTemplate template = formula.IntoTemplate();
        template.meatPoints = 2;
        template.visualRadius = 800f;
        template.waterVision = 0.5f;
        template.throughSurfaceVision = 0.8f;
        return template;
    }

    public override void EstablishRelationships()
    {
        var r = new Relationships(Type);
        r.Fears(CreatureTemplate.Type.LizardTemplate, 0.9f);
        r.Fears(CreatureTemplate.Type.Vulture, 1.0f);
        r.Ignores(CreatureTemplate.Type.Slugcat);
    }

    public override IEnumerable<string> WorldFileAliases() =>
        new[] { "mycreature", "mycustomcreature" };

    public override CreatureState CreateState(AbstractCreature acrit) =>
        new HealthState(acrit);

    public override ArtificialIntelligence CreateRealizedAI(AbstractCreature acrit) =>
        new MyCreatureAI(acrit, acrit.world);

    public override Creature CreateRealizedCreature(AbstractCreature acrit) =>
        new MyCreature(acrit, acrit.world);

    public override ItemProperties Properties(Creature crit) =>
        new MyCreatureProperties();
}

public sealed class MyCreatureProperties : ItemProperties
{
    public override void Grabability(Player player, ref Player.ObjectGrabability grabability)
    {
        grabability = Player.ObjectGrabability.OneHand;
    }
}
