using DevInterface;
using UnityEngine;

namespace CustomShaderMod;

/// <summary>
/// Registers a custom RoomEffect that attaches a screen-covering FSprite using ShaderRegistry.OverlayShader.
/// </summary>
public static class ShaderOverlayEffect
{
    public static RoomSettings.RoomEffect.Type? OverlayEffect { get; private set; }

    public static void RegisterEnums()
    {
        OverlayEffect ??= new RoomSettings.RoomEffect.Type("CustomShaderOverlay", register: true);
    }

    public static void UnregisterEnums()
    {
        OverlayEffect?.Unregister();
        OverlayEffect = null;
    }

    public static void EnableHooks()
    {
        On.DevInterface.RoomSettingsPage.DevEffectGetCategoryFromEffectType +=
            RoomSettingsPage_DevEffectGetCategoryFromEffectType;
        On.Room.Loaded += Room_Loaded;
    }

    public static void DisableHooks()
    {
        On.DevInterface.RoomSettingsPage.DevEffectGetCategoryFromEffectType -=
            RoomSettingsPage_DevEffectGetCategoryFromEffectType;
        On.Room.Loaded -= Room_Loaded;
    }

    private static RoomSettingsPage.DevEffectsCategories RoomSettingsPage_DevEffectGetCategoryFromEffectType(
        On.DevInterface.RoomSettingsPage.orig_DevEffectGetCategoryFromEffectType orig,
        RoomSettingsPage self,
        RoomSettings.RoomEffect.Type type)
    {
        if (OverlayEffect != null && type == OverlayEffect)
        {
            return RoomSettingsPage.DevEffectsCategories.Lighting;
        }

        return orig(self, type);
    }

    private static void Room_Loaded(On.Room.orig_Loaded orig, Room self)
    {
        orig(self);

        if (OverlayEffect == null || self.roomSettings == null) return;

        RoomSettings.RoomEffect? effect = self.roomSettings.GetEffect(OverlayEffect);
        if (effect != null)
        {
            self.AddObject(new ShaderOverlayDrawable(effect));
        }
    }
}

/// <summary>
/// Screen-space Futile drawable driving cached shader uniforms for a single RoomEffect instance.
/// </summary>
public sealed class ShaderOverlayDrawable : UpdatableAndDeletable, IDrawable
{
    private readonly RoomSettings.RoomEffect _effect;

    public ShaderOverlayDrawable(RoomSettings.RoomEffect effect)
    {
        _effect = effect;
    }

    public void InitiateSprites(RoomCamera.SpriteLeaser sLeaser, RoomCamera rCam)
    {
        var sprite = new FSprite("pixel")
        {
            anchorX = 0f,
            anchorY = 0f,
            scaleX = rCam.sSize.x,
            scaleY = rCam.sSize.y,
            color = new Color(0.75f, 0.9f, 1.0f, 1f),
            shader = ShaderRegistry.OverlayShader ?? rCam.game.rainWorld.Shaders["Basic"]
        };

        sLeaser.sprites = new[] { sprite };
        AddToContainer(sLeaser, rCam, null);
    }

    public void DrawSprites(RoomCamera.SpriteLeaser sLeaser, RoomCamera rCam, float timeStacker, Vector2 camPos)
    {
        if (slatedForDeletetion || room != rCam.room)
        {
            sLeaser.CleanSpritesAndRemove();
            return;
        }

        // Note: Shader.SetGlobalFloat is global across instances; RoomEffect guarantees 1 instance per room.
        // For multi-instance objects, pass per-sprite data via sLeaser.sprites[0].color instead!
        Shader.SetGlobalFloat(ShaderRegistry.TintStrengthId, _effect.amount);
        Shader.SetGlobalFloat(ShaderRegistry.WaveSpeedId, 1.5f);

        FSprite sprite = sLeaser.sprites[0];
        sprite.SetPosition(Vector2.zero);
        sprite.scaleX = rCam.sSize.x;
        sprite.scaleY = rCam.sSize.y;
        sprite.alpha = Mathf.Clamp01(_effect.amount);
    }

    public void ApplyPalette(RoomCamera.SpriteLeaser sLeaser, RoomCamera rCam, RoomPalette palette)
    {
        sLeaser.sprites[0].color = Color.Lerp(palette.fogColor, Color.white, 0.35f);
    }

    public void AddToContainer(RoomCamera.SpriteLeaser sLeaser, RoomCamera rCam, FContainer? newContatiner)
    {
        // "GrabShaders" is ideal for post-process overlays; use "Foreground" or "Water" for layered sprites.
        // Reminder: Rain World v1.11.8 has 15 SpriteLayers (including "Sand" #6 and "WarpPoint" #12).
        newContatiner ??= rCam.ReturnFContainer("GrabShaders");
        foreach (FSprite sprite in sLeaser.sprites)
        {
            sprite.RemoveFromContainer();
            newContatiner.AddChild(sprite);
        }
    }
}
