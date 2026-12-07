using System.Globalization;
using Fisobs.Core;
using Fisobs.Items;
using Fisobs.Properties;
using Fisobs.Sandbox;
using UnityEngine;

namespace MyFisobsMod;

/// <summary>
/// Fisobs custom item registration (Fisob + AbstractPhysicalObject + PlayerCarryableItem).
/// </summary>
public sealed class MyItemFisob : Fisob
{
    public static readonly AbstractPhysicalObject.AbstractObjectType MyItemType =
        new("MyCustomRelic", register: true);

    public static readonly MultiplayerUnlocks.SandboxUnlockID MyItemUnlock =
        new("MyCustomRelic", register: true);

    public MyItemFisob() : base(MyItemType)
    {
        Icon = new SimpleIcon("Symbol_Pearl", new Color(1f, 0.82f, 0.35f));
        SandboxPerformanceCost = new SandboxPerformanceCost(0.1f, 0.0f);
        RegisterUnlock(MyItemUnlock);
    }

    public override AbstractPhysicalObject Parse(World world, EntitySaveData entitySaveData, SandboxUnlock? unlock)
    {
        float charge = 1f;
        if (entitySaveData.CustomData.Length > 0 &&
            float.TryParse(entitySaveData.CustomData, NumberStyles.Float, CultureInfo.InvariantCulture, out float parsed))
        {
            charge = parsed;
        }

        return new MyItemAbstract(world, entitySaveData.Pos, entitySaveData.ID, charge);
    }

    public override ItemProperties Properties(PhysicalObject forObject) =>
        new MyItemProperties();
}

public sealed class MyItemAbstract : AbstractPhysicalObject
{
    public float Charge { get; set; }

    public MyItemAbstract(World world, WorldCoordinate pos, EntityID id, float charge = 1f)
        : base(world, MyItemFisob.MyItemType, null, pos, id)
    {
        Charge = charge;
    }

    public override void Realize()
    {
        base.Realize();
        realizedObject ??= new MyItem(this);
    }

    public override string ToString() =>
        this.SaveToString(Charge.ToString("0.###", CultureInfo.InvariantCulture));
}

public sealed class MyItem : PlayerCarryableItem, IDrawable
{
    public MyItemAbstract Abstr { get; }

    public MyItem(MyItemAbstract abstr) : base(abstr)
    {
        Abstr = abstr;
        bodyChunks = new[] { new BodyChunk(this, 0, Vector2.zero, 6f, 0.12f) };
        bodyChunkConnections = System.Array.Empty<BodyChunkConnection>();

        airFriction = 0.999f;
        gravity = 0.9f;
        bounce = 0.35f;
        surfaceFriction = 0.4f;
        collisionLayer = 2;
        waterFriction = 0.96f;
        buoyancy = 0.9f;
    }

    public void InitiateSprites(RoomCamera.SpriteLeaser sLeaser, RoomCamera rCam)
    {
        sLeaser.sprites = new[]
        {
            new FSprite("Circle20") { scale = 0.55f, color = new Color(1f, 0.82f, 0.35f) }
        };
        AddToContainer(sLeaser, rCam, null);
    }

    public void DrawSprites(RoomCamera.SpriteLeaser sLeaser, RoomCamera rCam, float timeStacker, Vector2 camPos)
    {
        Vector2 pos = Vector2.Lerp(firstChunk.lastPos, firstChunk.pos, timeStacker);
        sLeaser.sprites[0].SetPosition(pos - camPos);

        if (slatedForDeletetion || room != rCam.room)
        {
            sLeaser.CleanSpritesAndRemove();
        }
    }

    public void ApplyPalette(RoomCamera.SpriteLeaser sLeaser, RoomCamera rCam, RoomPalette palette) { }

    public void AddToContainer(RoomCamera.SpriteLeaser sLeaser, RoomCamera rCam, FContainer? newContatiner)
    {
        newContatiner ??= rCam.ReturnFContainer("Items");
        foreach (FSprite sprite in sLeaser.sprites)
        {
            sprite.RemoveFromContainer();
            newContatiner.AddChild(sprite);
        }
    }
}

public sealed class MyItemProperties : ItemProperties
{
    public override void Grabability(Player player, ref Player.ObjectGrabability grabability)
    {
        grabability = Player.ObjectGrabability.OneHand;
    }

    public override void Throwable(Player player, ref bool throwable)
    {
        throwable = true;
    }

    public override void ScavCollectScore(Scavenger scav, ref int score)
    {
        score = 5;
    }
}
