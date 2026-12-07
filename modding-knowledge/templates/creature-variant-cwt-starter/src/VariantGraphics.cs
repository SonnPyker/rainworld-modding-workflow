using System;
using System.IO;
using System.Runtime.CompilerServices;
using BepInEx.Logging;
using UnityEngine;

namespace MyCreatureVariantMod;

/// <summary>
/// Tier-1 GraphicsModule extension without subclassing LizardGraphics:
/// - Loads single standalone PNG via Futile.atlasManager.LoadImage (no .txt atlas required!)
/// - Tracks appended sprite ranges in a ConditionalWeakTable keyed by RoomCamera.SpriteLeaser
/// - Expands sLeaser.sprites safely via Array.Resize (never hardcodes vanilla sprite counts)
/// </summary>
public static class VariantGraphics
{
    public const string CrestAtlasPath = "atlases/MyVariantCrest";
    public const string FallbackSpriteName = "Circle20";

    private sealed class LeaserInfo
    {
        public int FirstExtraSprite;
        public int ExtraSpriteCount;
    }

    private static readonly ConditionalWeakTable<RoomCamera.SpriteLeaser, LeaserInfo> LeaserTable = new();
    private static string _resolvedElementName = FallbackSpriteName;

    public static void EnsureAtlasLoaded(ManualLogSource logger)
    {
        if (Futile.atlasManager.DoesContainElementWithName(CrestAtlasPath))
        {
            _resolvedElementName = CrestAtlasPath;
            return;
        }

        string pngPath = AssetManager.ResolveFilePath(CrestAtlasPath + ".png");
        if (!string.IsNullOrEmpty(pngPath) && File.Exists(pngPath))
        {
            Futile.atlasManager.LoadImage(CrestAtlasPath);
            if (Futile.atlasManager.DoesContainElementWithName(CrestAtlasPath))
            {
                _resolvedElementName = CrestAtlasPath;
                logger.LogInfo($"Loaded standalone sprite PNG '{CrestAtlasPath}'.");
                return;
            }
        }

        _resolvedElementName = FallbackSpriteName;
        logger.LogInfo($"Optional sprite '{CrestAtlasPath}.png' not present; using vanilla fallback '{FallbackSpriteName}'.");
    }

    public static void EnableHooks()
    {
        On.LizardGraphics.InitiateSprites += LizardGraphics_InitiateSprites;
        On.LizardGraphics.AddToContainer += LizardGraphics_AddToContainer;
        On.LizardGraphics.DrawSprites += LizardGraphics_DrawSprites;
        On.LizardGraphics.ApplyPalette += LizardGraphics_ApplyPalette;
    }

    public static void DisableHooks()
    {
        On.LizardGraphics.InitiateSprites -= LizardGraphics_InitiateSprites;
        On.LizardGraphics.AddToContainer -= LizardGraphics_AddToContainer;
        On.LizardGraphics.DrawSprites -= LizardGraphics_DrawSprites;
        On.LizardGraphics.ApplyPalette -= LizardGraphics_ApplyPalette;
    }

    private static void LizardGraphics_InitiateSprites(
        On.LizardGraphics.orig_InitiateSprites orig,
        LizardGraphics self,
        RoomCamera.SpriteLeaser sLeaser,
        RoomCamera rCam)
    {
        orig(self, sLeaser, rCam);

        if (!VariantState.IsVariant(self.lizard?.abstractCreature)) return;

        int start = sLeaser.sprites.Length;
        const int extraCount = 2;
        Array.Resize(ref sLeaser.sprites, start + extraCount);

        for (int i = 0; i < extraCount; i++)
        {
            sLeaser.sprites[start + i] = new FSprite(_resolvedElementName)
            {
                scale = i == 0 ? 0.55f : 0.42f,
                color = new Color(0.95f, 0.72f, 0.25f)
            };
        }

        LeaserTable.Remove(sLeaser);
        LeaserTable.Add(sLeaser, new LeaserInfo
        {
            FirstExtraSprite = start,
            ExtraSpriteCount = extraCount
        });

        self.AddToContainer(sLeaser, rCam, null);
    }

    private static void LizardGraphics_AddToContainer(
        On.LizardGraphics.orig_AddToContainer orig,
        LizardGraphics self,
        RoomCamera.SpriteLeaser sLeaser,
        RoomCamera rCam,
        FContainer? newContatiner)
    {
        orig(self, sLeaser, rCam, newContatiner);

        if (!LeaserTable.TryGetValue(sLeaser, out LeaserInfo info)) return;

        FContainer target = newContatiner ?? rCam.ReturnFContainer("Midground");
        for (int i = info.FirstExtraSprite; i < info.FirstExtraSprite + info.ExtraSpriteCount; i++)
        {
            if (i < sLeaser.sprites.Length && sLeaser.sprites[i] != null)
            {
                sLeaser.sprites[i].RemoveFromContainer();
                target.AddChild(sLeaser.sprites[i]);
            }
        }
    }

    private static void LizardGraphics_DrawSprites(
        On.LizardGraphics.orig_DrawSprites orig,
        LizardGraphics self,
        RoomCamera.SpriteLeaser sLeaser,
        RoomCamera rCam,
        float timeStacker,
        Vector2 camPos)
    {
        orig(self, sLeaser, rCam, timeStacker, camPos);

        if (!LeaserTable.TryGetValue(sLeaser, out LeaserInfo info)) return;
        if (self.culled || self.dispose || self.lizard == null ||
            self.lizard.slatedForDeletetion || self.lizard.room != rCam.room)
        {
            return;
        }

        VariantState.Data state = VariantState.GetOrCreate(self.lizard.abstractCreature);
        float pulse = state.AlertTimer > 0 ? 1.15f + 0.1f * Mathf.Sin(Time.time * 24f) : 1.0f;

        for (int i = 0; i < info.ExtraSpriteCount; i++)
        {
            int idx = info.FirstExtraSprite + i;
            if (idx >= sLeaser.sprites.Length) break;

            LizardGraphics.LizardSpineData spine = self.SpinePosition(0.18f + i * 0.16f, timeStacker);
            FSprite crest = sLeaser.sprites[idx];
            crest.SetPosition(spine.pos - camPos);
            crest.rotation = RWCustom.Custom.VecToDeg(spine.dir);
            crest.scale = (i == 0 ? 0.55f : 0.42f) * pulse;

            if (self.SpriteHeadStart < sLeaser.sprites.Length && sLeaser.sprites[self.SpriteHeadStart] != null)
            {
                crest.MoveInFrontOfOtherNode(sLeaser.sprites[self.SpriteHeadStart]);
            }
        }
    }

    private static void LizardGraphics_ApplyPalette(
        On.LizardGraphics.orig_ApplyPalette orig,
        LizardGraphics self,
        RoomCamera.SpriteLeaser sLeaser,
        RoomCamera rCam,
        RoomPalette palette)
    {
        orig(self, sLeaser, rCam, palette);

        if (!LeaserTable.TryGetValue(sLeaser, out LeaserInfo info)) return;

        Color tint = Color.Lerp(self.effectColor, new Color(1f, 0.8f, 0.3f), 0.5f);
        tint = Color.Lerp(tint, palette.blackColor, 0.15f);

        for (int i = info.FirstExtraSprite; i < info.FirstExtraSprite + info.ExtraSpriteCount; i++)
        {
            if (i < sLeaser.sprites.Length && sLeaser.sprites[i] != null)
            {
                sLeaser.sprites[i].color = tint;
            }
        }
    }
}
