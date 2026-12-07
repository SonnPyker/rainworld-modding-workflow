using System;
using System.Security;
using System.Security.Permissions;
using BepInEx;
using Fisobs.Core;

#pragma warning disable CS0618
[module: UnverifiableCode]
[assembly: SecurityPermission(SecurityAction.RequestMinimum, SkipVerification = true)]
#pragma warning restore CS0618

namespace MyFisobsMod;

[BepInPlugin(MOD_ID, "My Fisobs Creature & Item", "1.0.0")]
[BepInDependency("io.github.dual.fisobs", BepInDependency.DependencyFlags.HardDependency)]
public sealed class Plugin : BaseUnityPlugin
{
    public const string MOD_ID = "author.my_fisobs_mod";

    private void OnEnable()
    {
        try
        {
            // Fisobs Content.Register hooks RainWorld startup and ExtEnum registration automatically.
            Content.Register(
                new MyCreatureCritob(),
                new MyItemFisob()
            );

            Logger.LogInfo("Registered custom Critob and Fisob via Fisobs.");
        }
        catch (Exception ex)
        {
            Logger.LogError($"MyFisobsMod registration failed: {ex}");
        }
    }
}
