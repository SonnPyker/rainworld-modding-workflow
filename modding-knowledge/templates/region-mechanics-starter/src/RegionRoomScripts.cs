using System;
using UnityEngine;

namespace RegionMechanicsMod;

/// <summary>
/// Demonstrates the verified v1.11.8 RoomSpecificScript dispatch hook AND
/// zero-subclass region-scoped cosmetic hooks (Metastasis pattern).
/// </summary>
public static class RegionRoomScripts
{
    public static void EnableHooks()
    {
        // Always hook vanilla RoomSpecificScript.AddRoomSpecificScript (works without MSC/Downpour!).
        // Never hook MSCRoomSpecificScript unless your mod requires "moreslugcats".
        On.RoomSpecificScript.AddRoomSpecificScript += RoomSpecificScript_AddRoomSpecificScript;
        On.WaterDrip.ApplyPalette += WaterDrip_ApplyPalette;
    }

    public static void DisableHooks()
    {
        On.RoomSpecificScript.AddRoomSpecificScript -= RoomSpecificScript_AddRoomSpecificScript;
        On.WaterDrip.ApplyPalette -= WaterDrip_ApplyPalette;
    }

    private static void RoomSpecificScript_AddRoomSpecificScript(
        On.RoomSpecificScript.orig_AddRoomSpecificScript orig,
        Room room)
    {
        orig(room);

        if (room?.game == null || !room.game.IsStorySession) return;
        if (ModManager.Expedition && room.game.manager.rainWorld.ExpeditionMode) return;

        // Rooms opt in by placing "RoomSpecificScriptActive: ON" in their *_settings.txt
        string roomName = room.abstractRoom.name;
        if (string.Equals(roomName, $"{Plugin.RegionAcronym}_A01", StringComparison.OrdinalIgnoreCase))
        {
            room.AddObject(new IntroAtmosphereScript(room));
        }
    }

    /// <summary>
    /// Region-scoped cosmetic override (zero subclasses): tints WaterDrip droplets inside your region.
    /// Always compare world names case-insensitively with OrdinalIgnoreCase.
    /// </summary>
    private static void WaterDrip_ApplyPalette(
        On.WaterDrip.orig_ApplyPalette orig,
        WaterDrip self,
        RoomCamera.SpriteLeaser sLeaser,
        RoomCamera rCam,
        RoomPalette palette)
    {
        orig(self, sLeaser, rCam, palette);

        if (string.Equals(self.room?.world?.name, Plugin.RegionAcronym, StringComparison.OrdinalIgnoreCase))
        {
            Color tint = new Color(0.55f, 0.92f, 0.88f);
            for (int i = 0; i < sLeaser.sprites.Length; i++)
            {
                sLeaser.sprites[i].color = Color.Lerp(sLeaser.sprites[i].color, tint, 0.45f);
            }
        }
    }
}

/// <summary>
/// Example one-shot RoomSpecificScript triggered when entering XX_A01 with RoomSpecificScriptActive: ON.
/// </summary>
public sealed class IntroAtmosphereScript : UpdatableAndDeletable
{
    private bool _triggered;

    public IntroAtmosphereScript(Room room)
    {
        this.room = room;
    }

    public override void Update(bool eu)
    {
        base.Update(eu);

        if (_triggered || room == null || !room.fullyLoaded) return;

        for (int i = 0; i < room.game.Players.Count; i++)
        {
            if (room.game.Players[i].realizedCreature is Player player && player.room == room)
            {
                _triggered = true;
                Plugin.Logger.LogInfo($"Player entered scripted room {room.abstractRoom.name}.");
                Destroy();
                break;
            }
        }
    }
}
