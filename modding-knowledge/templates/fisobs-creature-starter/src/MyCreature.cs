using RWCustom;
using UnityEngine;

namespace MyFisobsMod;

/// <summary>
/// Minimal realized Creature skeleton (physics bodyChunks + AI tick + GraphicsModule).
/// </summary>
public sealed class MyCreature : Creature
{
    public MyCreatureAI AI { get; }

    public MyCreature(AbstractCreature abstractCreature, World world)
        : base(abstractCreature, world)
    {
        bodyChunks = new BodyChunk[2];
        bodyChunks[0] = new BodyChunk(this, 0, Vector2.zero, 7f, 0.35f);
        bodyChunks[1] = new BodyChunk(this, 1, Vector2.zero, 6f, 0.30f);

        bodyChunkConnections = new BodyChunkConnection[1];
        bodyChunkConnections[0] = new BodyChunkConnection(
            bodyChunks[0], bodyChunks[1], 12f, BodyChunkConnection.Type.Normal, 1f, 0.5f);

        airFriction = 0.999f;
        gravity = 0.9f;
        bounce = 0.1f;
        surfaceFriction = 0.45f;
        collisionLayer = 1;
        waterFriction = 0.95f;
        buoyancy = 0.95f;

        AI = (MyCreatureAI)abstractCreature.abstractAI.RealAI;
    }

    public override void InitiateGraphicsModule()
    {
        graphicsModule ??= new MyCreatureGraphics(this);
    }

    public override void Update(bool eu)
    {
        base.Update(eu);

        if (room == null) return;

        if (Consious)
        {
            AI.Update();
            Act();
        }
    }

    private void Act()
    {
        if (AI.pathFinder is not StandardPather pather) return;

        MovementConnection next = pather.FollowPath(
            room.GetWorldCoordinate(mainBodyChunk.pos),
            actuallyFollowingThisPath: true);

        if (next != default)
        {
            Vector2 targetPos = room.MiddleOfTile(next.DestTile);
            Vector2 dir = Custom.DirVec(mainBodyChunk.pos, targetPos);
            mainBodyChunk.vel += dir * 0.8f;
        }
    }
}

/// <summary>
/// Minimal ArtificialIntelligence using standard Rain World Tracker + ThreatTracker + StandardPather.
/// </summary>
public sealed class MyCreatureAI : ArtificialIntelligence, IUseARelationshipTracker
{
    private readonly MyCreature _creature;

    public MyCreatureAI(AbstractCreature creature, World world)
        : base(creature, world)
    {
        _creature = (MyCreature)creature.realizedCreature;

        AddModule(new StandardPather(this, world, creature));
        AddModule(new Tracker(this, 10, 10, 450, 0.5f, 5, 5, 10));
        AddModule(new ThreatTracker(this, 3));
        AddModule(new RelationshipTracker(this, tracker));
        AddModule(new UtilityComparer(this));

        utilityComparer.AddComparedModule(threatTracker, null, 1f, 1.1f);
    }

    public override void Update()
    {
        base.Update();

        if (_creature.room == null) return;

        AIModule? top = utilityComparer.HighestUtilityModule();
        if (top == threatTracker && threatTracker.mostThreateningCreature != null)
        {
            WorldCoordinate fleeDest = threatTracker.FleeTo(
                creature.pos, 10, 20, considerLeavingRoom: true);
            creature.abstractAI.SetDestination(fleeDest);
        }
    }

    public AIModule? ModuleToTrackRelationship(CreatureTemplate.Relationship relationship)
    {
        if (relationship.type == CreatureTemplate.Relationship.Type.Afraid)
            return threatTracker;
        return null;
    }

    public RelationshipTracker.TrackedCreatureState CreateTrackedCreatureState(
        RelationshipTracker.DynamicRelationship rel) => new();

    public CreatureTemplate.Relationship UpdateDynamicRelationship(
        RelationshipTracker.DynamicRelationship dRelation) =>
        StaticRelationship(dRelation.trackerRep.representedCreature);
}

/// <summary>
/// Minimal Futile GraphicsModule rendering two Circle20 sprites for the body chunks.
/// </summary>
public sealed class MyCreatureGraphics : GraphicsModule
{
    private readonly MyCreature _owner;

    public MyCreatureGraphics(MyCreature owner) : base(owner, internalContainers: false)
    {
        _owner = owner;
    }

    public override void InitiateSprites(RoomCamera.SpriteLeaser sLeaser, RoomCamera rCam)
    {
        sLeaser.sprites = new FSprite[2];
        for (int i = 0; i < 2; i++)
        {
            sLeaser.sprites[i] = new FSprite("Circle20")
            {
                scale = (i == 0 ? 0.7f : 0.6f),
                color = new Color(0.45f, 0.85f, 0.9f)
            };
        }

        AddToContainer(sLeaser, rCam, null);
    }

    public override void DrawSprites(RoomCamera.SpriteLeaser sLeaser, RoomCamera rCam, float timeStacker, Vector2 camPos)
    {
        for (int i = 0; i < 2; i++)
        {
            Vector2 pos = Vector2.Lerp(
                _owner.bodyChunks[i].lastPos,
                _owner.bodyChunks[i].pos,
                timeStacker);
            sLeaser.sprites[i].SetPosition(pos - camPos);
        }

        base.DrawSprites(sLeaser, rCam, timeStacker, camPos);
    }

    public override void AddToContainer(RoomCamera.SpriteLeaser sLeaser, RoomCamera rCam, FContainer? newContatiner)
    {
        newContatiner ??= rCam.ReturnFContainer("Midground");
        foreach (FSprite sprite in sLeaser.sprites)
        {
            sprite.RemoveFromContainer();
            newContatiner.AddChild(sprite);
        }
    }
}
