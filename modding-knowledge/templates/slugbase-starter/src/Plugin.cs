using System;
using System.Security;
using System.Security.Permissions;
using BepInEx;
using SlugBase.Features;
using UnityEngine;
using static SlugBase.Features.FeatureTypes;

#pragma warning disable CS0618
[module: UnverifiableCode]
[assembly: SecurityPermission(SecurityAction.RequestMinimum, SkipVerification = true)]
#pragma warning restore CS0618

namespace MySlugcatMod;

[BepInPlugin(MOD_ID, "My Custom Slugcat", "1.0.0")]
[BepInDependency("slime-cubed.slugbase", BepInDependency.DependencyFlags.HardDependency)]
public sealed class Plugin : BaseUnityPlugin
{
    public const string MOD_ID = "author.my_slugcat";

    // Option A: Look up the SlugcatStats.Name ExtEnum that SlugBase registered from JSON (register: false!)
    public static SlugcatStats.Name MySlugcatName = null!;

    // Option B (Recommended for reusable abilities): Custom SlugBase JSON Features
    public static readonly PlayerFeature<float> DashImpulse = PlayerFloat("myslugcat/dash_impulse");
    public static readonly GameFeature<float> CalmLizards = GameFloat("myslugcat/calm_lizards");

    private bool _isInit;

    private void OnEnable()
    {
        On.RainWorld.OnModsInit += RainWorld_OnModsInit;
    }

    private void OnDisable()
    {
        On.RainWorld.OnModsInit -= RainWorld_OnModsInit;
        if (_isInit)
        {
            On.Player.Jump -= Player_Jump;
            On.Lizard.ctor -= Lizard_ctor;
            _isInit = false;
        }
    }

    private void RainWorld_OnModsInit(On.RainWorld.orig_OnModsInit orig, RainWorld self)
    {
        orig(self);

        if (_isInit) return;
        _isInit = true;

        try
        {
            // Match the exact "id" key in mod/slugbase/my_slugcat.json (do NOT pass register: true)
            MySlugcatName = new SlugcatStats.Name("MyCustomSlugcat", register: false);

            On.Player.Jump += Player_Jump;
            On.Lizard.ctor += Lizard_ctor;
        }
        catch (Exception ex)
        {
            Logger.LogError($"MySlugcatMod init failed: {ex}");
        }
    }

    private void Player_Jump(On.Player.orig_Jump orig, Player self)
    {
        orig(self);

        // Check custom JSON feature (works for any SlugBase slugcat that declares "myslugcat/dash_impulse")
        if (DashImpulse.TryGet(self, out float impulse) && self.input[0].x != 0)
        {
            self.bodyChunks[0].vel.x += self.input[0].x * impulse * 0.25f;
        }

        // Or check specifically for this slugcat by ExtEnum:
        // if (self.SlugCatClass == MySlugcatName) { ... }
    }

    private void Lizard_ctor(On.Lizard.orig_ctor orig, Lizard self, AbstractCreature abstractCreature, World world)
    {
        orig(self, abstractCreature, world);

        if (CalmLizards.TryGet(world.game, out float calmCap))
        {
            self.spawnDataEvil = Mathf.Min(self.spawnDataEvil, calmCap);
        }
    }
}
