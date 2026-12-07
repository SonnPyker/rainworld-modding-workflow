namespace MyCreatureVariantMod;

/// <summary>
/// Custom SoundID registration with safe workingTriggers check and vanilla fallback.
/// </summary>
public static class VariantAudio
{
    public static SoundID? VariantCall { get; private set; }

    public static void RegisterEnums()
    {
        VariantCall ??= new SoundID("MyVariant_Call", register: true);
    }

    public static void UnregisterEnums()
    {
        VariantCall?.Unregister();
        VariantCall = null;
    }

    public static void TryPlayCall(Creature creature)
    {
        if (creature.room == null) return;

        SoundLoader? loader = creature.room.game?.manager?.soundLoader;
        bool customLoaded = VariantCall != null
                            && VariantCall.Index >= 0
                            && loader?.workingTriggers != null
                            && VariantCall.Index < loader.workingTriggers.Length
                            && loader.workingTriggers[VariantCall.Index];

        SoundID id = customLoaded ? VariantCall! : SoundID.Lizard_Voice_Pink_A;
        creature.room.PlaySound(id, creature.mainBodyChunk, loop: false, vol: 0.75f, pitch: 1.15f);
    }
}
