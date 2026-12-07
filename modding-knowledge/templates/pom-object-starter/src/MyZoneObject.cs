using UnityEngine;
using static Pom.Pom;

namespace MyPomMod;

/// <summary>
/// Serialized DevTools data for MyUpdraftZone.
/// Attributes automatically generate sliders/toggles in DevTools; constructor fields add handle widgets.
/// </summary>
public sealed class MyZoneData : ManagedData
{
    [FloatField("strength", 0f, 5f, 1.2f, 0.1f, ManagedFieldWithPanel.ControlType.slider, "Updraft Strength")]
    public float strength;

    [BooleanField("active", true, ManagedFieldWithPanel.ControlType.button, "Active")]
    public bool active;

    [IntegerField("affect_mode", 0, 2, 0, ManagedFieldWithPanel.ControlType.arrows, "Target Mode")]
    public int affectMode;

    [StringField("tag", "default", "Zone Tag")]
    public string tag = "default";

    private static readonly ManagedField[] HandleFields =
    {
        new Vector2Field("size", new Vector2(120f, 120f), Vector2Field.VectorReprType.rect, "Zone Bounds")
    };

    public Vector2 Size => GetValue<Vector2>("size");

    public MyZoneData(PlacedObject owner) : base(owner, HandleFields)
    {
    }
}

/// <summary>
/// Runtime UpdatableAndDeletable spawned by POM whenever a room contains MyUpdraftZone.
/// </summary>
public sealed class MyZoneObject : UpdatableAndDeletable
{
    private readonly PlacedObject _placedObject;
    private readonly MyZoneData _data;

    public MyZoneObject(Room room, PlacedObject placedObject)
    {
        this.room = room;
        _placedObject = placedObject;
        _data = (MyZoneData)placedObject.data;
    }

    public override void Update(bool eu)
    {
        base.Update(eu);

        if (!_data.active || room == null) return;

        Vector2 origin = _placedObject.pos;
        Vector2 size = _data.Size;
        Rect bounds = new Rect(
            Mathf.Min(origin.x, origin.x + size.x),
            Mathf.Min(origin.y, origin.y + size.y),
            Mathf.Abs(size.x),
            Mathf.Abs(size.y));

        // Gently lift players/creatures inside the DevTools rectangle
        for (int i = 0; i < room.abstractRoom.creatures.Count; i++)
        {
            Creature? crit = room.abstractRoom.creatures[i].realizedCreature;
            if (crit == null) continue;
            if (_data.affectMode == 1 && crit is not Player) continue;

            for (int c = 0; c < crit.bodyChunks.Length; c++)
            {
                BodyChunk chunk = crit.bodyChunks[c];
                if (bounds.Contains(chunk.pos))
                {
                    chunk.vel.y += _data.strength * 0.15f;
                }
            }
        }
    }
}
