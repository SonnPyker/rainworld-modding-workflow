using Menu.Remix.MixedUI;
using UnityEngine;

namespace MyRainWorldMod;

/// <summary>
/// Rain World Remix OptionInterface template.
/// Registered via MachineConnector.SetRegisteredOI(Plugin.MOD_ID, Options) inside OnModsInit.
/// </summary>
public sealed class ModOptions : OptionInterface
{
    public readonly Configurable<bool> EnableFeature;
    public readonly Configurable<float> JumpBoostMultiplier;
    public readonly Configurable<float> ExtraJumpBoost;
    public readonly Configurable<int> SampleIntSetting;

    public ModOptions()
    {
        EnableFeature = config.Bind("enable_feature", true, new ConfigurableInfo(
            "Master toggle for the mod's gameplay hooks."));

        JumpBoostMultiplier = config.Bind("jump_boost_multiplier", 1.0f, new ConfigurableInfo(
            "Vertical jump velocity multiplier applied in the On.Player.Jump example.",
            new ConfigAcceptableRange<float>(1.0f, 2.0f)));

        ExtraJumpBoost = config.Bind("extra_jump_boost", 0.0f, new ConfigurableInfo(
            "Additive jumpBoost offset applied in the IL.Player.Jump example.",
            new ConfigAcceptableRange<float>(0.0f, 6.0f)));

        SampleIntSetting = config.Bind("sample_int_setting", 3, new ConfigurableInfo(
            "Example integer slider setting.",
            new ConfigAcceptableRange<int>(0, 10)));
    }

    public override void Initialize()
    {
        base.Initialize();

        var generalTab = new OpTab(this, "General");
        Tabs = new[] { generalTab };

        generalTab.AddItems(
            new OpLabel(10f, 550f, $"{Plugin.MOD_NAME} Options", bigText: true),
            new OpLabel(10f, 520f, $"Version {Plugin.MOD_VERSION} — Changes apply live in-game."),

            new OpCheckBox(EnableFeature, new Vector2(10f, 470f)),
            new OpLabel(45f, 473f, "Enable feature"),

            new OpFloatSlider(JumpBoostMultiplier, new Vector2(10f, 415f), 220, decimalNum: 2),
            new OpLabel(245f, 420f, "Jump velocity multiplier"),

            new OpFloatSlider(ExtraJumpBoost, new Vector2(10f, 360f), 220, decimalNum: 1),
            new OpLabel(245f, 365f, "Extra jumpBoost (IL hook)"),

            new OpSlider(SampleIntSetting, new Vector2(10f, 305f), 220),
            new OpLabel(245f, 310f, "Sample integer slider")
        );
    }
}
