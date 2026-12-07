# `world/gates/`

Place your Drizzle-rendered Karma Gate files here:

- `gate_xx_su.txt`
- `gate_xx_su_1.png`
- `gate_xx_su_settings.txt`

Checklist:
1. Build from `dryGATE_Template.txt` (or clone a vanilla gate room) so gate geometry, water/steam pipes, and 2 horizontal room entrances are valid.
2. Ensure `modify/world/gates/locks.txt` has `[ADD]GATE_XX_SU : <leftKarma> : <rightKarma>` matching the physical left/right rooms.
3. Mirror `GATE_XX_SU` in BOTH `world/xx/world_xx.txt` (`XX_A01, DISCONNECTED`) and `modify/world/su/world_su.txt` (`DISCONNECTED, SU_A02`).
