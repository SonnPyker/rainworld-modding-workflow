using DevInterface;

namespace RegionMechanicsMod;

/// <summary>
/// Central ExtEnum registry with safe Register() / Unregister() lifecycle for Rain World v1.11.8.
/// Never allocate new ExtEnum instances inside hot Update/Collision paths — always compare cached fields.
/// </summary>
public static class RegionEnums
{
    public static PlacedObject.Type? BounceZone { get; private set; }
    public static RoomSettings.RoomEffect.Type? AmbientTint { get; private set; }
    public static SoundID? RegionChime { get; private set; }
    public static ObjectsPage.DevObjectCategories? RegionCategory { get; private set; }

    public static void RegisterSoundEnums()
    {
        RegionChime ??= new SoundID("MyRegion_Chime", register: true);
    }

    public static void RegisterAll()
    {
        RegisterSoundEnums();
        BounceZone ??= new PlacedObject.Type("MyRegion_BounceZone", register: true);
        AmbientTint ??= new RoomSettings.RoomEffect.Type("MyRegion_AmbientTint", register: true);
        RegionCategory ??= new ObjectsPage.DevObjectCategories("MyRegion", register: true);
    }

    public static void UnregisterAll()
    {
        BounceZone?.Unregister();
        BounceZone = null;

        AmbientTint?.Unregister();
        AmbientTint = null;

        RegionChime?.Unregister();
        RegionChime = null;

        RegionCategory?.Unregister();
        RegionCategory = null;
    }
}
