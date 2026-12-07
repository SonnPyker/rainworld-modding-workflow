using DevInterface;
using UnityEngine;

namespace RegionMechanicsMod;

/// <summary>
/// Zero-POM manual PlacedObject + DevTools handle + runtime UpdatableAndDeletable pattern.
/// Compiles standalone with zero external mod DLL dependencies.
/// </summary>
public static class BouncePadObject
{
    public static void EnableHooks()
    {
        On.DevInterface.ObjectsPage.DevObjectGetCategoryFromPlacedType +=
            ObjectsPage_DevObjectGetCategoryFromPlacedType;
        On.PlacedObject.GenerateEmptyData += PlacedObject_GenerateEmptyData;
        On.DevInterface.ObjectsPage.CreateObjRep += ObjectsPage_CreateObjRep;
        On.Room.Loaded += Room_Loaded;
    }

    public static void DisableHooks()
    {
        On.DevInterface.ObjectsPage.DevObjectGetCategoryFromPlacedType -=
            ObjectsPage_DevObjectGetCategoryFromPlacedType;
        On.PlacedObject.GenerateEmptyData -= PlacedObject_GenerateEmptyData;
        On.DevInterface.ObjectsPage.CreateObjRep -= ObjectsPage_CreateObjRep;
        On.Room.Loaded -= Room_Loaded;
    }

    private static ObjectsPage.DevObjectCategories ObjectsPage_DevObjectGetCategoryFromPlacedType(
        On.DevInterface.ObjectsPage.orig_DevObjectGetCategoryFromPlacedType orig,
        ObjectsPage self,
        PlacedObject.Type type)
    {
        if (RegionEnums.BounceZone != null && RegionEnums.RegionCategory != null && type == RegionEnums.BounceZone)
        {
            return RegionEnums.RegionCategory;
        }

        return orig(self, type);
    }

    private static void PlacedObject_GenerateEmptyData(On.PlacedObject.orig_GenerateEmptyData orig, PlacedObject self)
    {
        if (RegionEnums.BounceZone != null && self.type == RegionEnums.BounceZone)
        {
            // Note vanilla spelling: PlacedObject.ResizableObjectData (no 'e')
            self.data = new PlacedObject.ResizableObjectData(self);
            return;
        }

        orig(self);
    }

    private static void ObjectsPage_CreateObjRep(
        On.DevInterface.ObjectsPage.orig_CreateObjRep orig,
        ObjectsPage self,
        PlacedObject.Type tp,
        PlacedObject? pObj)
    {
        if (RegionEnums.BounceZone == null || tp != RegionEnums.BounceZone)
        {
            orig(self, tp, pObj);
            return;
        }

        if (pObj == null)
        {
            pObj = new PlacedObject(tp, null);
            pObj.pos = self.owner.room.game.cameras[0].pos + Vector2.Lerp(self.owner.mousePos, new Vector2(-683f, 384f), 0.25f) + RWCustom.Custom.DegToVec(Random.value * 360f) * 0.2f;
            self.RoomSettings.placedObjects.Add(pObj);
        }

        // Note vanilla spelling quirk: ResizeableObjectRepresentation HAS an 'e'!
        var rep = new ResizeableObjectRepresentation(
            self.owner,
            tp.ToString() + "_Rep",
            self,
            pObj,
            tp.ToString(),
            showRing: true);

        self.tempNodes.Add(rep);
        self.subNodes.Add(rep);
    }

    private static void Room_Loaded(On.Room.orig_Loaded orig, Room self)
    {
        // Always snapshot firstTimeRealized BEFORE orig(self); after orig it is always false!
        bool firstTime = self.abstractRoom.firstTimeRealized;

        orig(self);

        if (RegionEnums.BounceZone == null || self.roomSettings == null) return;

        for (int i = 0; i < self.roomSettings.placedObjects.Count; i++)
        {
            PlacedObject pObj = self.roomSettings.placedObjects[i];
            if (pObj.active && pObj.type == RegionEnums.BounceZone)
            {
                self.AddObject(new BounceZoneBehavior(pObj, firstTime));
            }
        }
    }
}

/// <summary>
/// Runtime bounce zone that lifts PhysicalObjects entering its DevTools radius and plays a cached SoundID.
/// </summary>
public sealed class BounceZoneBehavior : UpdatableAndDeletable
{
    private readonly PlacedObject _placedObject;
    private readonly bool _firstTimeRealized;
    private int _cooldown;

    public BounceZoneBehavior(PlacedObject placedObject, bool firstTimeRealized)
    {
        _placedObject = placedObject;
        _firstTimeRealized = firstTimeRealized;
    }

    public override void Update(bool eu)
    {
        base.Update(eu);

        if (_cooldown > 0) _cooldown--;
        if (room == null || !_placedObject.active) return;

        float radius = _placedObject.data is PlacedObject.ResizableObjectData resizable
            ? Mathf.Max(20f, resizable.Rad)
            : 60f;
        float radiusSqr = radius * radius;
        Vector2 center = _placedObject.pos;

        for (int layer = 0; layer < room.physicalObjects.Length; layer++)
        {
            var list = room.physicalObjects[layer];
            for (int i = 0; i < list.Count; i++)
            {
                PhysicalObject obj = list[i];
                if (obj.slatedForDeletetion || obj.bodyChunks == null || obj.bodyChunks.Length == 0) continue;

                BodyChunk chunk = obj.firstChunk;
                if ((chunk.pos - center).sqrMagnitude <= radiusSqr && chunk.vel.y < 14f)
                {
                    chunk.vel.y = Mathf.Max(chunk.vel.y + 5.5f, 12f);

                    if (obj is Player player)
                    {
                        player.stun = 0;
                    }

                    if (_cooldown == 0)
                    {
                        PlayBounceSound(chunk);
                        _cooldown = _firstTimeRealized ? 14 : 18;
                    }
                }
            }
        }
    }

    private void PlayBounceSound(BodyChunk chunk)
    {
        if (room == null) return;

        SoundID? custom = RegionEnums.RegionChime;
        SoundLoader? loader = room.game?.manager?.soundLoader;
        bool hasCustom = custom != null
                         && custom.Index >= 0
                         && loader?.workingTriggers != null
                         && custom.Index < loader.workingTriggers.Length
                         && loader.workingTriggers[custom.Index];

        room.PlaySound(hasCustom ? custom! : SoundID.Slugcat_Super_Jump, chunk, loop: false, vol: 0.7f, pitch: 1f);
    }
}
