using System;
using System.Security;
using System.Security.Permissions;
using BepInEx;
using static Pom.Pom;

#pragma warning disable CS0618
[module: UnverifiableCode]
[assembly: SecurityPermission(SecurityAction.RequestMinimum, SkipVerification = true)]
#pragma warning restore CS0618

namespace MyPomMod;

[BepInPlugin(MOD_ID, "My POM Placed Objects", "1.0.0")]
public sealed class Plugin : BaseUnityPlugin
{
    public const string MOD_ID = "author.my_pom_objects";

    private bool _isInit;

    private void OnEnable()
    {
        On.RainWorld.OnModsInit += RainWorld_OnModsInit;
    }

    private void OnDisable()
    {
        On.RainWorld.OnModsInit -= RainWorld_OnModsInit;
    }

    private void RainWorld_OnModsInit(On.RainWorld.orig_OnModsInit orig, RainWorld self)
    {
        orig(self);

        if (_isInit) return;
        _isInit = true;

        try
        {
            // Registers PlacedObject.Type("MyUpdraftZone") in DevTools Objects tab under category "MyMod".
            // Pass singleInstance: true if at most one UAD instance should spawn per room.
            RegisterManagedObject<MyZoneObject, MyZoneData, ManagedRepresentation>(
                key: "MyUpdraftZone",
                category: "MyMod",
                singleInstance: false);

            Logger.LogInfo("Registered POM object: MyUpdraftZone");
        }
        catch (Exception ex)
        {
            Logger.LogError($"MyPomMod init failed: {ex}");
        }
    }
}
