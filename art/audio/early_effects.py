"""Recipes of chapters 2 to 5: ice, the forge, living things, crystals."""

from __future__ import annotations

import numpy as np

from names import A1, A2, B, BELL, BREATH, C, COLD, F, FREEZE, HORN, HORROR, ICE, K, M, R
from names import SPLAT, STEAM, SWOSH, TREE, TROLL, U, VOLT, W, WINCH, X, X2, Z, Effects, pick
from studio import RATE, bed, bend, crowd, drive, mix, shaped, hall, speed, sub, take, tremble

# Chapter 2: fog, ice, the Leviathan ------------------------------------------------------------


def radar_pulse(_v: int) -> np.ndarray:
    """A sonar: one clear tone that runs away into the fog."""
    _, tone = glass_tone(1.0, 0, 1.6)
    tone = shaped(bend(tone, 1.03, 0.96), (0, 0), (0.006, 1), (0.25, 0.6), (1.4, 0))
    return hall(
        mix((0, tone), take(BELL + 'bell_ding2.wav', -5, fade=0.4, high=500), sub(0.8, 140, 70, 0.1, 0.25, -8)),
        2.4, 0.8, 5200,
    )


def radar_echo(v: int) -> np.ndarray:
    return hall(
        mix(take(U + 'question_004.ogg', 0, rate=0.95 + 0.07 * v, fade=0.12),
            take(U + 'select_001.ogg', -6, rate=0.9)),
        0.7, 0.4, 6000,
    )


def alert_call(_v: int) -> np.ndarray:
    """The watcher calls its hunters: two blasts of an alien horn."""
    _, horn = take(HORN + 'theircoming_0.ogg', 0, length=1.75, rate=1.75)
    _, cry = take(A2 + 'monster_17.ogg', -7, rate=0.7)
    return hall(drive(mix((0, horn), (0.95, speed(horn, 1.19)), (0, cry), (0.95, cry)), 1.7), 2.0, 0.4, 2600)


def ice_grow(v: int) -> np.ndarray:
    return mix(
        take(FREEZE + 'freeze.wav', 0, rate=0.8 + 0.12 * v),
        take(TREE + 'tree_creak.flac', -4, start=0.9 * v, length=1.6, rate=0.8, high=300),
        take(COLD + 'ice.wav', -5, at=1.5, rate=0.8),
    )


def gun_freeze(_v: int) -> np.ndarray:
    return mix(
        take(COLD + 'ice.wav', 0, rate=0.85),
        take(FREEZE + 'freeze.wav', -3, start=0.5, length=0.9, rate=1.3),
        take(M + 'metal_slam_01.ogg', -2, at=0.42, rate=0.8),
        take(U + 'error_006.ogg', -7, at=0.46, rate=0.7),
    )


def gun_thaw(_v: int) -> np.ndarray:
    return mix(
        take(STEAM + 'steam_hisses_-_Marker_1.wav', -2, rate=0.9),
        take(ICE + 'LedasLuzta2.ogg', -4, rate=1.1),
        take(M + 'lock_open_01.ogg', -3, at=0.12, rate=1.2),
        take(U + 'confirmation_001.ogg', -8, at=0.5, rate=0.9),
    )


def ice_spine(v: int) -> np.ndarray:
    return mix(
        take(X2 + pick(v, 'sfx100v2_glass_05.ogg', 'sfx100v2_glass_06.ogg', 'sfx100v2_glass_04.ogg'),
             0, rate=0.8, fade=0.14),
        take(C + pick(v, 'Shoot_01_s01.flac', 'Shoot_02_s01.flac', 'Shoot_04_s01.flac'), -2, rate=0.9, fade=0.1),
        take(X2 + 'sfx100v2_air_03.ogg', -5, rate=0.9),
        sub(0.2, 190, 90, 0.03, 0.06, -8),
    )[: int(0.45 * RATE)]


def leviathan_voice(_v: int) -> np.ndarray:
    """Half whale, half ship: a call under water with steel in its throat."""
    _, call = take(A2 + 'roar_05.ogg', 0, rate=0.5, high=70)
    _, whale = take(A2 + 'roar_04.ogg', 0, rate=0.45, high=90)
    _, steel = take(TREE + 'tree_creak.flac', -7, start=2.6, length=2.0, rate=0.55, high=200)
    return hall(
        drive(
            mix((0, bend(crowd(call, 1, 0.75), 0.85, 1.12)), (0.7, bend(whale, 1.25, 0.7)), (0.25, steel),
                sub(3.0, 50, 66, 0.8, 1.3, -5)),
            1.8,
        ),
        3.0, 0.5, 1900,
    )


def leviathan_coil(_v: int) -> np.ndarray:
    """Link after link closes: a chain as thick as a house."""
    _, chain = take(WINCH + 'winch_-_Marker_7.wav', 0, rate=0.42)
    _, groan = take(X + 'metal_12.ogg', -2, rate=0.3)
    return hall(
        drive(
            mix((0, shaped(chain, (0, 0.5), (3.6, 1), (4.3, 0))), (0.2, groan), (1.9, speed(groan, 0.85)),
                take(A2 + 'roar_06.ogg', -6, at=0.3, rate=0.33), sub(3.6, 40, 58, 1.6, 2.0, -2)),
            1.7,
        )[: int(4.2 * RATE)],
        1.6, 0.35, 1600,
    )


def leviathan_breath(_v: int) -> np.ndarray:
    return hall(
        drive(
            mix(
                take(X2 + 'sfx100v2_air_01.ogg', 0, rate=0.62, fade=1.0),
                take(FREEZE + 'freeze.wav', -1, start=0.4, rate=0.95),
                take(COLD + 'coldsnap.wav', -2, rate=0.8),
                take(BREATH + 'ghostbreath.flac', -4, rate=1.4, fade=1.1),
                sub(1.6, 72, 40, 0.4, 0.6, -2),
            ),
            1.6,
        ),
        1.6, 0.3, 5000,
    )


def leviathan_rush(_v: int) -> np.ndarray:
    """Fourteen links go by in a second. Loudest after 1.1 seconds."""
    _, wind = take(X2 + 'sfx100v2_misc_37.ogg', 0, rate=1.7)
    _, chain = take(WINCH + 'winch_-_Marker_7.wav', -4, rate=1.0)
    return drive(
        mix((0, bend(wind, 1.05, 0.85)), (0.55, shaped(chain, (0, 0.2), (0.5, 1), (1.3, 0))),
            (0.5, sub(1.6, 50, 80, 0.6, 0.6, 1)[1]), take(A2 + 'roar_05.ogg', -5, at=0.35, rate=0.55)),
        1.9,
    )


def uncloak(v: int) -> np.ndarray:
    """A cloak lets go: air rushes back, and the field crackles off the hull."""
    _, rush = take(SWOSH + '60009__qubodup__swosh_22.flac', -3, rate=1.25 + 0.15 * v, reverse=True)
    return hall(
        mix((0, rush), take(BREATH + 'ghostbreath.flac', -5, rate=2.1 + 0.2 * v, length=0.8, fade=0.4),
            take(VOLT + 'teleport_1.wav', -2, at=0.12, rate=1.3 + 0.12 * v, fade=0.35),
            take(VOLT + 'shieldhit.wav', -7, at=0.2, rate=1.9, fade=0.2)),
        0.9, 0.3, 4200,
    )


ICE_EFFECTS: Effects = {
    'radarPulse': (-16, 1, radar_pulse),
    'radarEcho': (-23, 2, radar_echo),
    'alertCall': (-13, 1, alert_call),
    'iceGrow': (-15, 2, ice_grow),
    'gunFreeze': (-14, 1, gun_freeze),
    'gunThaw': (-19, 1, gun_thaw),
    'iceSpine': (-17, 3, ice_spine),
    'uncloak': (-16, 2, uncloak),
    'leviathanVoice': (-11, 1, leviathan_voice),
    'leviathanCoil': (-13, 1, leviathan_coil),
    'leviathanBreath': (-12, 1, leviathan_breath),
    'leviathanRush': (-11, 1, leviathan_rush),
}


# Chapter 3: fire and molten metal ----------------------------------------------------------------


def storm_front(_v: int) -> np.ndarray:
    """The wall of fire arrives one second after the start."""
    _, rush = take(X2 + 'sfx100v2_misc_37.ogg', -1, start=0.8, rate=1.15)
    return hall(
        drive(
            mix(
                (0, shaped(rush, (0, 0.2), (1.0, 1), (3, 0.4))),
                take(C + 'Fire_Spell_Impact_1_s06.flac', 1, at=1.0, hit=True, rate=0.5, fade=1.6),
                take(C + 'Fire_Spell_Impact_5_s06.flac', -2, at=1.12, hit=True, rate=0.42, fade=1.8),
                take(K + 'thrusterFire_000.ogg', -3, at=0.8, length=3.0, rate=0.7, attack=0.3, fade=1.6),
                (1.0, sub(2.8, 70, 26, 0.4, 0.9, 4)[1]),
            ),
            2.0,
        ),
        2.4, 0.35, 1800,
    )


def titan_voice(_v: int) -> np.ndarray:
    """The horn of a foundry, with a furnace breathing in it."""
    _, horn = take(HORN + 'theircoming3_0.ogg', 0, rate=0.62, length=3.0)
    _, growl = take(TROLL + 'troll-roars_0.ogg', -5, start=7.0, length=1.8, rate=0.42)
    return hall(
        drive(
            mix((0, shaped(crowd(horn, 1, 1.335, 2.0), (0, 0), (0.12, 1), (3.0, 0.9), (4.8, 0))), (0.1, growl),
                take(STEAM + 'steam_hisses_-_Marker_3.wav', -8, at=0.05, rate=0.5), sub(3.4, 44, 50, 1.0, 1.4, -5)),
            2.1,
        ),
        2.6, 0.4, 1500,
    )


def titan_step(v: int) -> np.ndarray:
    return hall(
        drive(
            mix(
                take(A2 + 'stomp_01.ogg', 0, rate=0.5),
                take(X + pick(v, 'slam_03.ogg', 'slam_02.ogg'), -1, rate=0.4),
                take(M + pick(v, 'misc_07.ogg', 'misc_04.ogg'), -6, at=0.05, rate=0.45),
                take(X + 'metal_08.ogg', -5, at=0.02, rate=0.42),
                sub(1.6, 72, 25, 0.12, 0.4, 4),
            ),
            2.2,
        ),
        1.8, 0.3, 1200,
    )


def titan_vent(_v: int) -> np.ndarray:
    hiss = bed(X2 + 'sfx100v2_air_01.ogg', 3.6, 0, rate=0.7, start=0.2, length=1.8)
    return hall(
        drive(
            mix((0, shaped(hiss, (0, 0), (0.06, 1), (1.4, 0.7), (3.6, 0))),
                take(STEAM + 'steam_hisses_-_Marker_2.wav', -2, rate=0.45),
                take(M + 'metal_slam_01.ogg', -1, rate=0.45), take(X + 'metal_12.ogg', -7, at=0.1, rate=0.4),
                take(K + 'thrusterFire_002.ogg', -3, length=3.0, rate=0.8, attack=0.2, fade=1.6),
                sub(1.4, 80, 36, 0.2, 0.5, 0)),
            1.6,
        ),
        1.6, 0.3, 2600,
    )


def plate_hot(_v: int) -> np.ndarray:
    """Steel that heats up: a hiss and a tone that both climb."""
    _, glow = take(X2 + 'sfx100v2_misc_12.ogg', -7, length=1.8, rate=0.5)
    sizzle = bed(R + 'spell_fire_04.ogg', 2.4, 0, rate=0.8, high=300)
    return hall(
        mix((0, shaped(sizzle, (0, 0), (1.2, 1), (2.0, 0.8), (2.4, 0))),
            (0, shaped(bend(glow, 0.7, 1.5), (0, 0), (1.4, 1), (2.4, 0))),
            take(TREE + 'tree_creak.flac', -5, at=0.4, start=0.9, length=1.2, rate=0.7, high=200),
            sub(2.0, 48, 74, 1.0, 1.0, -3)),
        1.2, 0.25, 2600,
    )


def metal_pour(_v: int) -> np.ndarray:
    return hall(
        drive(
            mix(
                take(M + 'metal_slam_01.ogg', -1, rate=0.42),
                take(SPLAT + 'impactsplat05.mp3.flac', 0, at=0.12, rate=0.42, low=2600),
                take(A1 + 'burble_01.ogg', -2, at=0.4, rate=0.36),
                take(C + 'Fire_Spell_Impact_5_s06.flac', -1, at=0.2, hit=True, rate=0.5, fade=1.6),
                (0.15, sub(2.4, 66, 30, 0.4, 0.8, 3)[1]),
            ),
            1.9,
        ),
        1.8, 0.3, 1500,
    )


def slag_throw(v: int) -> np.ndarray:
    """Tons of glowing slag leave the furnace: a dull shot, a wet smack and a whiff of fire."""
    return hall(
        drive(
            mix(
                take(F + 'cannon_05.ogg', 0, rate=0.62 + 0.05 * v, low=1500, fade=0.5),
                take(SPLAT + 'impactsplat05.mp3.flac', -3, at=0.05, rate=0.6 + 0.06 * v, low=3000),
                take(C + 'Fire_Spell_Impact_5_s06.flac', -3, at=0.06, hit=True, rate=0.75, fade=0.8),
            ),
            1.7,
        ),
        1.0, 0.25, 1800,
    )


FORGE_EFFECTS: Effects = {
    'stormFront': (-10, 1, storm_front),
    'titanVoice': (-11, 1, titan_voice),
    'titanStep': (-12, 2, titan_step),
    'titanVent': (-14, 1, titan_vent),
    'plateHot': (-16, 1, plate_hot),
    'metalPour': (-12, 1, metal_pour),
    'slagThrow': (-13, 2, slag_throw),
}


# Chapter 4: living things ------------------------------------------------------------------------


def spore_shot(v: int) -> np.ndarray:
    return mix(
        take(A1 + pick(v, 'spit_01.ogg', 'spit_03.ogg'), 0, rate=0.72, fade=0.25),
        take(W + pick(v, 'bubble_01.ogg', 'bubble_03.ogg'), -4, rate=0.7),
        take(F + 'cannon_05.ogg', -5, rate=0.8, low=1200, fade=0.1),
    )


def spore_puff(v: int) -> np.ndarray:
    return mix(
        take(A1 + 'spit_02.ogg', 0, rate=0.5 + 0.08 * v, low=5000),
        take(X2 + 'sfx100v2_air_02.ogg', -3, rate=0.6, attack=0.1),
        take(W + pick(v, 'slime_09.ogg', 'slime_15.ogg'), -4, rate=0.55),
        sub(0.7, 80, 50, 0.2, 0.25, -4),
    )


def serum(_v: int) -> np.ndarray:
    return hall(
        mix(take(X2 + 'sfx100v2_air_03.ogg', 0, rate=0.6), take(W + 'bubble_03.ogg', -3, at=0.08, rate=1.2),
            take(R + 'item_gem_02.ogg', -3, at=0.12, rate=0.9), take(U + 'confirmation_002.ogg', -6, at=0.2, rate=0.8)),
        0.8, 0.3, 5000,
    )


def pick_rate(v: int, *rates: float) -> float:
    return rates[v % len(rates)]


def grazer_song(v: int) -> np.ndarray:
    """A peaceful giant calls: long, sliding, and answered by the void."""
    _, call = take(A2 + pick(v, 'weird_06.ogg', 'weird_07.ogg'), 0, rate=pick_rate(v, 0.36, 0.3), high=160)
    _, under = take(A2 + pick(v, 'grunt_08.ogg', 'weird_09.ogg'), -4, rate=pick_rate(v, 0.95, 0.55), high=140)
    slide = bend(crowd(call, 1, 1.498), 0.8, 1.35) if v == 0 else bend(crowd(call, 1, 1.334), 1.3, 0.75)
    return hall(mix((0, slide), (0.6, bend(under, 0.8, 1.1)), sub(2.2, 88, 74, 1.0, 1.0, -16)), 3.4, 0.7, 2200)


def valve_close(v: int) -> np.ndarray:
    return hall(
        drive(
            mix(take(SPLAT + pick(v, 'impactsplat04.mp3.flac', 'impactsplat03.mp3.flac'), 0, rate=0.55),
                take(W + 'slime_10.ogg', -2, rate=0.5), take(X + 'door_close_03.ogg', -3, at=0.18, rate=0.4),
                (0.15, sub(1.0, 85, 34, 0.1, 0.28, 2)[1])),
            1.8,
        ),
        1.0, 0.25, 1300,
    )


def valve_open(v: int) -> np.ndarray:
    return hall(
        mix(take(SPLAT + 'impactsplat07.mp3.flac', 0, rate=0.55 + 0.08 * v),
            take(W + pick(v, 'slime_09.ogg', 'slime_03.ogg'), -2, at=0.1, rate=0.42),
            take(A1 + 'breath.ogg', -5, at=0.3, rate=0.45), sub(0.9, 45, 70, 0.4, 0.3, -3)),
        1.0, 0.25, 1500,
    )


def cough(_v: int) -> np.ndarray:
    """Everything inside is thrown out: three heaves and a gale."""
    _, heave = take(A1 + 'cough_01.ogg', 0, rate=0.36)
    _, deep = take(TROLL + 'troll-roars_0.ogg', -3, length=1.1, rate=0.5)
    return hall(
        drive(
            mix((0, heave), (0, deep), (0.75, speed(heave, 0.9)), (1.45, speed(heave, 0.8)),
                take(C + 'Wind_Spell_Impact_5_s07.flac', -2, at=0.1, hit=True, rate=0.5, fade=1.6),
                (0, sub(1.4, 80, 30, 0.2, 0.4, 3)[1]), (1.45, sub(1.4, 80, 28, 0.2, 0.5, 3)[1])),
            2.1,
        ),
        1.8, 0.35, 1300,
    )


def mycelion_voice(_v: int) -> np.ndarray:
    """A stomach that roars: wet, slow, and far too large."""
    _, belly = take(TROLL + 'troll-idle-noises_0.ogg', 0, start=14.2, length=2.0, rate=0.6, high=70)
    _, throat = take(A2 + 'monster_20.ogg', -3, rate=0.5, high=70)
    return hall(
        drive(
            mix((0, crowd(belly, 1, 0.8)), (0.4, throat), take(A1 + 'burble_02.ogg', -3, at=0.7, rate=0.45),
                take(W + 'slime_09.ogg', -5, at=0.1, rate=0.4), sub(3.0, 48, 58, 1.0, 1.2, -3)),
            2.0,
        ),
        2.2, 0.4, 1500,
    )


def tentacle_rise(v: int) -> np.ndarray:
    return mix(
        take(SWOSH + 'qubodup-slomo1.wav', 0, rate=0.75 - 0.08 * v),
        take(W + pick(v, 'slime_03.ogg', 'slime_06.ogg'), -4, rate=0.5),
        take(A2 + 'monster_13.ogg', -5, at=0.15, rate=0.5),
        sub(1.0, 44, 74, 0.5, 0.5, -3),
    )


def tentacle_hit(v: int) -> np.ndarray:
    return hall(
        drive(
            mix(take(SPLAT + pick(v, 'impactsplat03.mp3.flac', 'impactsplat02.mp3.flac'), 0, rate=0.8, start=0.02),
                take(X + 'slam_02.ogg', -1, rate=0.55), take(SWOSH + 'qubodup-megaswosh2.wav', -2, rate=0.8),
                take(W + 'splash_13.ogg', -7, at=0.1, rate=0.7), sub(1.0, 105, 34, 0.08, 0.26, 3)),
            2.1,
        ),
        1.1, 0.26, 1500,
    )


def maw_open(_v: int) -> np.ndarray:
    return hall(
        drive(
            mix(take(W + 'slime_09.ogg', 0, rate=0.26), take(A1 + 'burp_02.ogg', -1, at=0.2, rate=0.3),
                take(TREE + 'tree_creak.flac', -7, at=0.1, start=0.8, length=1.6, rate=0.5, high=150),
                take(SPLAT + 'impactsplat05.mp3.flac', -3, at=0.6, rate=0.5), sub(2.8, 60, 32, 0.9, 1.2, 2)),
            1.8,
        ),
        1.8, 0.35, 1400,
    )


def swallow(_v: int) -> np.ndarray:
    _, gulp = take(A1 + 'burble_02.ogg', 0, rate=0.45)
    return hall(
        drive(
            mix((0, gulp), take(SPLAT + 'impactsplat08.mp3.flac', -1, at=0.35, rate=0.55),
                take(A2 + 'snore_02.ogg', -3, rate=0.5), (0.9, sub(1.2, 95, 30, 0.2, 0.35, 4)[1]),
                take(W + 'slime_10.ogg', -4, at=1.1, rate=0.45)),
            1.8,
        ),
        1.4, 0.3, 1200,
    )


def spit(_v: int) -> np.ndarray:
    return hall(
        drive(
            mix(take(A1 + 'roar_03.ogg', 0, rate=0.36), take(A1 + 'spit_03.ogg', -2, at=0.35, rate=0.4),
                take(W + 'splash_04.ogg', -1, at=0.45, rate=0.5),
                take(C + 'Wind_Spell_Impact_1_s07.flac', -1, at=0.4, hit=True, rate=0.6, fade=1.0),
                (0.4, sub(1.4, 100, 32, 0.15, 0.4, 3)[1])),
            2.0,
        ),
        1.4, 0.3, 1600,
    )


def acid(v: int) -> np.ndarray:
    return mix(
        take(W + pick(v, 'splash_05.ogg', 'splash_07.ogg'), 0, rate=0.8),
        take(X2 + 'sfx100v2_air_02.ogg', -2, at=0.05, rate=0.75),
        take(R + 'spell_fire_02.ogg', -5, at=0.1, rate=1.1, high=900),
        take(W + 'bubble_01.ogg', -6, at=0.3, rate=0.8),
        sub(0.5, 130, 60, 0.08, 0.14, -4),
    )[: int(1.3 * RATE)]


LIVING_EFFECTS: Effects = {
    'sporeShot': (-18, 2, spore_shot),
    'sporePuff': (-17, 2, spore_puff),
    'serum': (-18, 1, serum),
    'grazerSong': (-14, 2, grazer_song),
    'valveClose': (-12, 2, valve_close),
    'valveOpen': (-15, 2, valve_open),
    'cough': (-10.5, 1, cough),
    'mycelionVoice': (-11, 1, mycelion_voice),
    'tentacleRise': (-16, 2, tentacle_rise),
    'tentacleHit': (-11.5, 2, tentacle_hit),
    'mawOpen': (-11.5, 1, maw_open),
    'swallow': (-11.5, 1, swallow),
    'spit': (-11, 1, spit),
    'acid': (-14, 2, acid),
}


# Chapter 5: light and crystals ---------------------------------------------------------------------


def glass_tone(rate: float, level: float = 0, length: float = 2.2) -> tuple[float, np.ndarray]:
    """A singing glass: the purest long tone among the recordings, 880 Hz at its own speed."""
    return take(X2 + 'sfx100v2_misc_12.ogg', level, rate=rate, length=length)


def crystal_shard(v: int) -> np.ndarray:
    return mix(
        take(X2 + pick(v, 'sfx100v2_glass_04.ogg', 'sfx100v2_glass_05.ogg', 'sfx100v2_glass_06.ogg'),
             0, rate=1.2, fade=0.1),
        take(R + pick(v, 'item_gem_01.ogg', 'item_gem_03.ogg', 'item_gem_04.ogg'), -4, rate=1.1, fade=0.1),
        take(C + pick(v, 'Shoot_04_s01.flac', 'Shoot_01_s01.flac', 'Shoot_02_s01.flac'), -5, rate=1.15, fade=0.07),
    )[: int(0.4 * RATE)]


def mirror_turn(v: int) -> np.ndarray:
    return hall(
        mix(take(R + pick(v, 'item_gem_01.ogg', 'item_gem_04.ogg'), 0, rate=0.7),
            take(M + 'lock_open_01.ogg', -4, start=0.35, length=0.25, rate=0.9),
            glass_tone(0.67 if v == 0 else 0.75, -8, 0.5)),
        0.9, 0.3, 6000,
    )


def light_arrives(_v: int) -> np.ndarray:
    layers = [glass_tone(rate, -4 - i, 1.2) for i, rate in enumerate((0.5, 0.63, 0.75, 1.0))]
    notes = [(i * 0.12, shaped(x, (0, 0), (0.05, 1), (1.8, 0))) for i, (_, x) in enumerate(layers)]
    return hall(
        mix(*notes, take(BELL + 'bell_ding2.wav', -3, at=0.36, rate=0.92, fade=0.6),
            take(R + 'item_gem_02.ogg', -6, at=0.36, rate=0.8)),
        2.0, 0.55, 6500,
    )


def light_charge(_v: int) -> np.ndarray:
    _, tone = glass_tone(0.8, 0, 1.6)
    _, whirr = take(VOLT + 'charge.wav', -5, start=0.6, length=2.2, rate=1.6)
    return mix(
        (0, shaped(tremble(bend(tone, 0.6, 1.5), 7, 26, 0.5), (0, 0), (1.0, 1), (1.4, 0))),
        (0, shaped(bend(whirr, 0.8, 1.6), (0, 0), (1.0, 1), (1.2, 0))),
    )


def crystal_ring(_v: int) -> np.ndarray:
    """It rings, louder and faster, for 1.1 seconds. Then it bursts."""
    _, a = glass_tone(1.0, 0, 2.2)
    _, b = glass_tone(1.06, -2, 2.2)
    _, c = glass_tone(1.51, -5, 2.2)
    chord = mix((0, a), (0, b), (0, c))[: int(1.45 * RATE)]
    return mix(
        (0, shaped(tremble(chord, 9, 40, 0.6), (0, 0.35), (1.1, 1), (1.45, 0))),
        take(B + 'bfh1_glass_hit_02.ogg', -1, rate=0.8),
        take(X2 + 'sfx100v2_glass_03.ogg', -6, at=0.45, rate=0.9),
        take(X2 + 'sfx100v2_glass_02.ogg', -4, at=0.85, rate=0.9),
    )


def crystal_burst(v: int) -> np.ndarray:
    return hall(
        drive(
            mix(
                take(B + 'bfh1_glass_breaking_02.ogg', 0, rate=0.62),
                take(X + pick(v, 'glass_04.ogg', 'glass_01.ogg'), -1, rate=0.6),
                take(ICE + pick(v, 'LedasLuzta4.ogg', 'LedasLuzta33.ogg'), -3, rate=0.8),
                take(B + pick(v, 'bfh1_glass_falling_01.ogg', 'bfh1_glass_falling_04.ogg'), -4, at=0.12, rate=0.75),
                take(B + pick(v, 'bfh1_glass_falling_03.ogg', 'bfh1_glass_falling_02.ogg'), -6, at=0.4, rate=0.85),
                take(C + 'Earth_Spell_Impact_4_s07.flac', -3, hit=True, rate=0.7, fade=0.5),
                sub(1.1, 125, 36, 0.09, 0.28, 2),
            ),
            1.7,
        ),
        2.0, 0.36, 5200,
    )


def splinters(v: int) -> np.ndarray:
    return hall(
        mix(
            take(SWOSH + 'qubodup-megaswosh1.wav', -2, rate=1.3),
            take(B + pick(v, 'bfh1_glass_falling_04.ogg', 'bfh1_glass_falling_01.ogg'), 0, at=0.08, rate=1.05),
            take(X2 + pick(v, 'sfx100v2_glass_02.ogg', 'sfx100v2_glass_03.ogg'), -1, at=0.1, rate=0.9),
            take(X + 'glass_02.ogg', -4, at=0.2, rate=1.2),
            (0.08, sub(0.4, 150, 60, 0.05, 0.1, -3)[1]),
        ),
        1.0, 0.25, 6000,
    )


def cage_rise(_v: int) -> np.ndarray:
    """Bars of light close in, one tone after the other."""
    layers = [
        (i * 0.085, shaped(glass_tone(0.5 * 2 ** (step / 12), -3, 0.9)[1], (0, 0), (0.02, 1), (1.6, 0)))
        for i, step in enumerate((0, 1, 6, 7, 12, 13, 18))
    ]
    return hall(mix(*layers, take(Z + 'sfx_16a.ogg', -5, rate=1.4), sub(1.6, 60, 90, 0.7, 0.7, -5)), 1.6, 0.35, 5000)


def warden_voice(_v: int) -> np.ndarray:
    """A choir of glass: a chord nobody would sing, slowly beating."""
    _, a = glass_tone(0.25, 0)
    _, b = glass_tone(0.354, -2)
    _, c = glass_tone(0.53, -4)
    _, d = take(HORROR + 'ambient_horror.ogg', -4, start=12.0, length=4.5, rate=1.1, high=180)
    chord = mix((0, a), (0.1, b), (0.25, c))[: int(4.0 * RATE)]
    return hall(
        mix((0, shaped(tremble(chord, 5, 3, 0.35), (0, 0), (0.4, 1), (2.4, 0.9), (4.0, 0))),
            (0, shaped(d, (0, 0), (0.6, 1), (4.0, 0))), take(BELL + 'bell_ding3.wav', -1, rate=0.42), sub(3, 55, 49, 1, 1.3, -4)),
        3.0, 0.6, 4200,
    )


def warden_open(_v: int) -> np.ndarray:
    steps = [
        (0.1 + i * 0.11, shaped(glass_tone(0.42 * 2 ** (step / 12), -3, 0.8)[1], (0, 0), (0.03, 1), (1.4, 0)))
        for i, step in enumerate((0, 4, 7, 11, 14))
    ]
    return hall(
        drive(mix(*steps, take(M + 'misc_07.ogg', -2, rate=0.5), take(R + 'stones_01.ogg', -3, rate=0.5),
                  take(B + 'bfh1_glass_hit_01.ogg', -4, at=0.05, rate=0.5), sub(1.2, 60, 100, 0.4, 0.4, -2)), 1.4),
        2.0, 0.45, 5000,
    )


def warden_close(_v: int) -> np.ndarray:
    steps = [
        (i * 0.09, shaped(glass_tone(0.42 * 2 ** (step / 12), -4, 0.6)[1], (0, 0), (0.03, 1), (1.0, 0)))
        for i, step in enumerate((14, 11, 7, 4, 0))
    ]
    return hall(
        drive(mix(*steps, take(X + 'slam_03.ogg', 0, at=0.5, rate=0.55), take(M + 'misc_07.ogg', -4, rate=0.6),
                  take(B + 'bfh1_glass_hit_02.ogg', -2, at=0.5, rate=0.5), (0.5, sub(1.1, 90, 34, 0.1, 0.3, 2)[1])), 1.6),
        1.6, 0.35, 3000,
    )


def warden_split(_v: int) -> np.ndarray:
    """One becomes four: the same shatter four times, each in another pitch."""
    _, shatter = take(B + 'bfh1_glass_breaking_02.ogg', 0, rate=0.7)
    _, tone = glass_tone(0.6, -2, 1.2)
    layers: list[tuple[float, np.ndarray]] = []
    for i, rate in enumerate((1.0, 0.84, 1.19, 0.71)):
        layers += [(i * 0.16, speed(shatter, rate)), (i * 0.16, shaped(speed(tone, rate), (0, 0), (0.05, 1), (1.6, 0)))]
    _, breath = take(BREATH + 'ghostbreath.flac', -5, rate=1.5, length=1.6, reverse=True)
    return hall(drive(mix(*layers, (0, breath), sub(1.4, 110, 44, 0.3, 0.4, -1)), 1.4), 2.4, 0.5, 5000)


PRISM_EFFECTS: Effects = {
    'crystalShard': (-18, 3, crystal_shard),
    'mirrorTurn': (-19, 2, mirror_turn),
    'lightArrives': (-17, 1, light_arrives),
    'lightCharge': (-18, 1, light_charge),
    'crystalRing': (-15, 1, crystal_ring),
    'crystalBurst': (-10.5, 2, crystal_burst),
    'splinters': (-14, 2, splinters),
    'cageRise': (-16, 1, cage_rise),
    'wardenVoice': (-12, 1, warden_voice),
    'wardenOpen': (-14, 1, warden_open),
    'wardenClose': (-13, 1, warden_close),
    'wardenSplit': (-12, 1, warden_split),
}
