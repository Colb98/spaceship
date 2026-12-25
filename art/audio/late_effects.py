"""Recipes of chapters 6 to 10 and of the endless mode."""

from __future__ import annotations

import numpy as np

from early_effects import glass_tone
from names import A1, A2, B, BELL, BREATH, C, F, GRAVITY, HORN, HORROR, K, M, PORTA, PORTAL, R, RAIN
from names import S, SPARK, STEAM, SWOSH, TREE, U, VOLT, WIND, WINCH, X, X2, Z, Effects, pick
from studio import RATE, bed, bend, crowd, drive, filtered, mix, noise, ring, shaped, hall, speed, sub, take, tremble

# Chapter 6: the graveyard ------------------------------------------------------------------------


def pulsar_pass(_v: int) -> np.ndarray:
    """A lighthouse of radiation goes by. It is there after 1.9 seconds."""
    _, wind = take(X2 + 'sfx100v2_misc_37.ogg', 0, rate=1.06)
    _, beat = take(K + 'spaceEngineLow_001.ogg', -4, length=4.4, rate=1.3)
    crackle = bed(VOLT + 'snaploop.wav', 3.6, -7)
    n = int(3.4 * RATE)
    return drive(
        mix(
            (0, bend(wind, 1.1, 0.8)),
            (0, shaped(tremble(bend(beat, 0.75, 1.3)[:n], 9, 15, 0.7), (0, 0.1), (1.85, 1), (3.3, 0))),
            (0, shaped(crackle, (0, 0), (1.4, 0.2), (1.9, 1), (2.5, 0.3), (3.6, 0))),
            (1.6, sub(1.8, 74, 34, 0.5, 0.6, 3)[1]),
        ),
        1.8,
    )


def cable_hook(_v: int) -> np.ndarray:
    return hall(
        mix(take(R + 'chain_02.ogg', 0, rate=0.75), take(R + 'chain_01.ogg', -2, at=0.12, rate=0.9),
            take(M + 'metal_slam_01.ogg', 0, at=0.42, rate=0.7), take(M + 'lock_open_01.ogg', -4, at=0.4, rate=0.8),
            (0.42, sub(0.6, 95, 46, 0.08, 0.18, -1)[1])),
        0.9, 0.22, 2400,
    )


def cable_loose(_v: int) -> np.ndarray:
    return mix(
        take(M + 'metal_slam_01.ogg', 0, rate=1.1),
        take(SWOSH + 'qubodup-megaswosh1.wav', -2, at=0.03, rate=1.1),
        take(R + 'chain_03.ogg', -2, at=0.08, rate=1.0),
        take(X2 + 'sfx100v2_metal_02.ogg', -8, at=0.02, rate=0.8),
    )


def turbine_kick(_v: int) -> np.ndarray:
    return hall(
        drive(
            mix(take(SWOSH + 'qubodup-megaswosh1.wav', 0, rate=0.55), take(X + 'metal_07.ogg', -2, at=0.12, rate=0.5),
                take(WINCH + 'winch_-_Marker_7.wav', -4, at=0.15, rate=0.75, fade=0.9),
                take(K + 'thrusterFire_002.ogg', -4, length=1.8, rate=0.7, attack=0.15, fade=0.8),
                sub(1.4, 60, 34, 0.4, 0.5, 1)),
            1.7,
        ),
        1.3, 0.28, 1700,
    )


def station_wake(_v: int) -> np.ndarray:
    """Relays fall in one hall after the other, and an old heart starts to turn."""
    _, clunk = take(X + 'door_close_03.ogg', -1, rate=0.55)
    hum = bed(K + 'spaceEngineLarge_004.ogg', 4.0, -2, rate=1.0, high=80)
    return hall(
        drive(
            mix((0, clunk), (0.42, speed(clunk, 1.12)), (0.8, speed(clunk, 0.9)),
                take(VOLT + 'powerup.wav', -1, at=0.7, rate=0.62),
                (0.6, shaped(bend(hum, 0.5, 1.15), (0, 0), (2.0, 1), (3.4, 0))),
                take(SPARK + 'spark.wav', -9, at=0.44), take(SPARK + 'spark.wav', -8, at=1.3, rate=0.9),
                (0.8, sub(2.4, 44, 62, 1.0, 1.0, -4)[1])),
            1.6,
        ),
        2.0, 0.4, 2000,
    )


def charge(_v: int) -> np.ndarray:
    _, rise = take(VOLT + 'charge.wav', 0, start=0.4, length=2.4, rate=1.5)
    return hall(
        mix((0, shaped(bend(rise, 0.7, 1.7), (0, 0), (1.1, 1), (1.4, 0))), take(SPARK + 'spark.wav', -5, at=0.1),
            take(U + 'confirmation_001.ogg', -4, at=1.1, rate=0.8), take(Z + 'sfx_08a.ogg', -4, at=0.9, rate=0.9)),
        1.0, 0.3, 4000,
    )


def swarm_wakes(_v: int) -> np.ndarray:
    layers = [
        take(A1 + pick(i, 'bug_01.ogg', 'bug_03.ogg', 'bug_02.ogg'), -2 - (3 * i) % 4,
             at=i * 0.13 + 0.03 * (i % 3), rate=0.62 + 0.09 * (i % 4))
        for i in range(6)
    ]
    return hall(mix(*layers, take(A2 + 'monster_16.ogg', 0, at=0.1, rate=0.7)), 1.2, 0.35, 4200)


def revenant_voice(_v: int) -> np.ndarray:
    """A dead pilot on an open channel: a breath, a scream, and the radio around both."""
    _, breath = take(BREATH + 'ghostbreath.flac', -1, start=0.2, length=2.4, rate=1.05)
    _, scream = take(A1 + 'scream_02.ogg', 0, rate=0.5)
    radio = filtered(noise(2.6, 'dead channel'), 4200, 700) * 0.035
    voice = ring(mix((0, breath), (0.35, bend(scream, 1.15, 0.8))), 38, 0.55)
    return hall(
        drive(mix((0, voice), (0, shaped(radio, (0, 0.3), (0.4, 1), (2.0, 0.8), (2.6, 0))),
                  sub(1.8, 74, 46, 0.6, 0.8, -4)), 2.4),
        2.2, 0.45, 2600,
    )


def revenant_rise(_v: int) -> np.ndarray:
    """The wreck draws itself together for a second, and he flies again."""
    _, pull = take(B + 'bfh1_metal_falling_01.ogg', 0, rate=0.75, reverse=True)
    _, scrap = take(M + 'metal_falling_01.ogg', -3, rate=1.0, reverse=True)
    at = 1.15
    return hall(
        drive(
            mix((0, shaped(pull, (0, 0.1), (at, 1), (at + 0.3, 0.5), (3, 0))), (0, shaped(scrap, (0, 0.1), (at, 1), (2, 0))),
                take(C + 'Fire_Spell_Impact_1_s06.flac', 0, at=at, hit=True, rate=0.62, fade=0.9),
                take(VOLT + 'powerup.wav', -4, at=0.5, rate=0.8), take(A1 + 'scream_02.ogg', -4, at=at, rate=0.45),
                (at, sub(1.8, 95, 32, 0.25, 0.5, 4)[1])),
            2.1,
        ),
        2.0, 0.4, 2000,
    )


def slash(v: int) -> np.ndarray:
    return drive(
        mix(take(SWOSH + pick(v, 'qubodup-megaswosh2.wav', 'qubodup-megaswosh1.wav'), 0, rate=0.95),
            take(R + pick(v, 'blade_01.ogg', 'blade_02.ogg'), -1, rate=0.62),
            take(M + 'misc_01.ogg', -6, at=0.05, length=0.4, rate=0.9),
            take(C + 'Wind_Spell_Impact_1_s07.flac', -3, hit=True, rate=0.9, fade=0.5), sub(0.7, 90, 50, 0.12, 0.2, 0)),
        1.9,
    )


GRAVE_EFFECTS: Effects = {
    'pulsarPass': (-12, 1, pulsar_pass),
    'cableHook': (-15, 1, cable_hook),
    'cableLoose': (-16, 1, cable_loose),
    'turbineKick': (-13, 1, turbine_kick),
    'stationWake': (-13, 1, station_wake),
    'charge': (-16, 1, charge),
    'swarmWakes': (-16, 1, swarm_wakes),
    'revenantVoice': (-12.5, 1, revenant_voice),
    'revenantRise': (-11, 1, revenant_rise),
    'slash': (-12, 2, slash),
}


# Chapter 7: thunder ------------------------------------------------------------------------------


def storm_bolt(v: int) -> np.ndarray:
    return drive(
        mix(take(C + pick(v, 'ZapLauncher_01_s01.flac', 'ZapLauncher_03_s01.flac', 'HeavyZap_s01.flac'),
                 0, rate=1.05, fade=0.14),
            take(SPARK + 'spark.wav', -4, rate=1.0 + 0.12 * v, fade=0.1), sub(0.3, 150, 70, 0.04, 0.08, -6)),
        1.6,
    )[: int(0.5 * RATE)]


def thunder_near(v: int) -> np.ndarray:
    """The sky tears: a crack without any warning, then the roll."""
    _, roll = take(RAIN + 'rain-thunder.ogg', -2, start=21.9 + 2.2 * v, length=5.0, rate=0.95, fade=2.0)
    return hall(
        drive(
            mix(take(C + pick(v, 'Lightning_Spell_Impact_1_s06.flac', 'Lightning_Spell_Impact_3_s06.flac'),
                     2, hit=True, rate=0.8, fade=0.7),
                take(C + 'ElectricExplosion_s01.flac', -1, rate=1.1, fade=0.3),
                take(F + 'bang_06.ogg', 0, rate=0.8, high=300, fade=0.12),
                take(SPARK + 'spark.wav', -5, at=0.06, rate=0.8), (0.05, roll), sub(1.8, 90, 28, 0.2, 0.5, 3)),
            2.2,
        )[: int(4.0 * RATE)],
        1.6, 0.25, 2200,
    )


def thunder_far(v: int) -> np.ndarray:
    _, a = take(X2 + 'sfx100v2_thunder_01.ogg', 0, start=0.55, length=4.2, rate=1.0 + 0.12 * v, fade=2.2, high=60)
    _, b = take(RAIN + 'rain-thunder.ogg', -2, start=25.5 + 2.5 * v, length=5.0, rate=1.1, low=1400, high=60, fade=2.0)
    return mix((0, a), (0.2, b), sub(3.0, 58, 38, 0.8, 1.2, -4))[: int(4.4 * RATE)]


def arc(v: int) -> np.ndarray:
    crackle = bed(VOLT + 'snaploop.wav', 0.8, -4, rate=0.9)
    return hall(
        drive(
            mix(take(C + pick(v, 'ElectricExplosion_s01.flac', 'HeavyZap_s01.flac'), 0, rate=0.75, fade=0.5),
                (0, shaped(crackle, (0, 1), (0.45, 0.7), (0.8, 0))),
                take(C + 'Lightning_Spell_Impact_5_s06.flac', -3, hit=True, rate=1.1, fade=0.35),
                sub(0.8, 100, 46, 0.1, 0.25, 0)),
            1.9,
        ),
        1.0, 0.22, 3400,
    )


def gust(_v: int) -> np.ndarray:
    """Builds up for the 1.4 seconds between the first breath and the push."""
    _, rush = take(X2 + 'sfx100v2_misc_37.ogg', 0, start=0.4, rate=1.05)
    _, howl = take(WIND + 'space-wind_0.mp3', -4, start=6.0, length=3.4, rate=0.62)
    return mix((0, shaped(rush, (0, 0.2), (1.5, 1), (3.2, 0))), (0, shaped(bend(howl, 0.8, 1.25), (0, 0), (1.5, 1), (3.2, 0))),
               (0.8, sub(1.8, 40, 58, 0.6, 0.8, -2)[1]))


def cloud_drink(_v: int) -> np.ndarray:
    _, flow = take(VOLT + 'recharge.wav', 0, start=0.8, length=2.6, rate=1.7)
    return mix(
        (0, shaped(bend(flow, 0.8, 1.35), (0, 0), (0.3, 1), (1.1, 0.8), (1.5, 0))),
        take(K + 'forceField_002.ogg', -4, rate=0.75),
        take(SPARK + 'spark.wav', -7, at=0.2, rate=1.2), take(SPARK + 'spark.wav', -9, at=0.55, rate=1.4),
    )


def gate_pass(_v: int) -> np.ndarray:
    return hall(
        mix(take(SWOSH + '60009__qubodup__swosh_22.flac', -2, rate=0.8), take(U + 'confirmation_001.ogg', 0, at=0.04, rate=0.9),
            take(U + 'confirmation_001.ogg', -1, at=0.13, rate=1.35, fade=0.4)),
        0.9, 0.3, 5000,
    )


def swap_notice(_v: int) -> np.ndarray:
    """A coil that fills up for 1.8 seconds: the shield is about to change sides."""
    _, coil = take(VOLT + 'charge.wav', 0, start=0.3, length=3.2, rate=1.35)
    whine = bed(VOLT + 'shieldloop.wav', 2.0, -3, rate=2.6)
    return mix(
        (0, shaped(tremble(bend(coil, 0.7, 1.6)[: int(1.9 * RATE)], 6, 24, 0.6), (0, 0), (1.7, 1), (1.88, 0))),
        (0, shaped(bend(whine, 0.7, 1.5), (0, 0), (1.3, 1), (1.7, 0))),
        take(SPARK + 'spark.wav', -7, at=0.6), take(SPARK + 'spark.wav', -5, at=1.2, rate=1.1),
    )


def shield_swap(_v: int) -> np.ndarray:
    _, sweep = take(K + 'forceField_003.ogg', -1, rate=1.0)
    return hall(
        drive(
            mix(take(VOLT + 'shieldhit.wav', 0, rate=0.95), take(C + 'EMP_01_s01.flac', -2, rate=0.9),
                (0.05, bend(np.concatenate([sweep, sweep]), 0.6, 1.7)), take(C + 'HeavyZap_s01.flac', -4, rate=0.8),
                sub(1.2, 65, 110, 0.35, 0.4, 0)),
            1.8,
        ),
        1.6, 0.32, 3200,
    )


def twins_voice(_v: int) -> np.ndarray:
    """A bird of prey made of steel and lightning."""
    _, cry = take(A2 + 'monster_19.ogg', 0, rate=0.55)
    _, horn = take(HORN + 'theircoming_0.ogg', -4, start=3.45, length=1.8, rate=1.3)
    crackle = bed(VOLT + 'snaploop.wav', 2.2, -8, rate=0.8)
    return hall(
        drive(mix((0, bend(cry, 1.25, 0.8)), (0, horn), (0, shaped(crackle, (0, 0), (0.3, 1), (2.2, 0))),
                  sub(2.0, 80, 52, 0.6, 0.8, -1)), 2.0),
        2.6, 0.5, 2800,
    )


def twin_revive(_v: int) -> np.ndarray:
    _, kick = take(C + 'EMP_01_s01.flac', 0, rate=0.8)
    return hall(
        drive(
            mix((0, kick), (0.45, kick), take(VOLT + 'powerup.wav', -1, at=0.5, rate=0.8),
                take(C + 'Lightning_Spell_Impact_3_s06.flac', -1, at=0.9, hit=True, rate=0.75, fade=0.9),
                (0.9, sub(1.4, 60, 96, 0.5, 0.5, -3)[1])),
            1.9,
        ),
        2.0, 0.4, 2600,
    )


STORM_EFFECTS: Effects = {
    'stormBolt': (-17, 3, storm_bolt),
    'thunderNear': (-9.5, 2, thunder_near),
    'thunderFar': (-13, 2, thunder_far),
    'arc': (-12, 2, arc),
    'gust': (-16, 1, gust),
    'cloudDrink': (-17, 1, cloud_drink),
    'gatePass': (-20, 1, gate_pass),
    'swapNotice': (-16, 1, swap_notice),
    'shieldSwap': (-12.5, 1, shield_swap),
    'twinsVoice': (-12, 1, twins_voice),
    'twinRevive': (-12, 1, twin_revive),
}


# Chapter 8: folded space ---------------------------------------------------------------------------


def rift_bolt(v: int) -> np.ndarray:
    _, body = take(C + pick(v, 'Laser_Pistol_3_s09.flac', 'Laser_Pistol_1_s09.flac', 'Laser_Pistol_5_s09.flac'),
                   0, hit=True, rate=0.75, fade=0.14)
    _, suck = take(C + 'Wind_Spell_Impact_5_s07.flac', -7, hit=True, length=0.12, rate=1.2, reverse=True)
    return drive(
        mix((0, suck), (0.05, ring(body, 97 + 11 * v, 0.6)), take(PORTA + 'porta.ogg', -6, at=0.03, rate=0.6, fade=0.12),
            (0.05, sub(0.3, 60, 130, 0.08, 0.1, -5)[1])),
        1.6,
    )[: int(0.5 * RATE)]


def portal_open(_v: int) -> np.ndarray:
    """Space is pulled apart: a slide upwards that ends in a clear ring."""
    _, slide = take(PORTAL + '1.mp3', 0, start=0.3, length=5.2, rate=2.6)
    return hall(
        drive(mix((0, slide), take(GRAVITY + 'gravity_inverter.ogg', -2, rate=0.6), take(VOLT + 'teleport_1.wav', -8, at=0.9, rate=0.9),
                  sub(1.8, 44, 86, 0.8, 0.8, 0)), 1.6),
        1.8, 0.4, 3600,
    )


def portal_close(_v: int) -> np.ndarray:
    _, slide = take(PORTAL + '1.mp3', 0, start=0.6, length=4.6, rate=3.4, reverse=True)
    return hall(
        drive(mix((0, slide), take(GRAVITY + 'gravity_inverter.ogg', -1, at=1.15, rate=0.9),
                  (1.2, sub(0.7, 110, 40, 0.08, 0.2, 1)[1])), 1.6),
        1.4, 0.35, 2800,
    )


def portal_pass(v: int) -> np.ndarray:
    """In one ear and out of the other: a gulp of space around the cockpit."""
    _, into = take(SWOSH + 'qubodup-megaswosh1.wav', 0, rate=0.7, reverse=True)
    _, out = take(SWOSH + 'qubodup-megaswosh2.wav', 0, rate=0.6)
    _, tone = take(PORTA + 'porta.ogg', -3, rate=0.8)
    return hall(
        drive(mix((0, into), (0.62, out), (0.2, bend(tone, 0.7 + 0.1 * v, 1.7)), take(S + 'teleport_01.ogg', -3, at=0.5, rate=0.6),
                  (0.6, sub(0.9, 120, 38, 0.12, 0.25, 2)[1])), 1.6),
        1.3, 0.35, 3400,
    )


def blink(v: int) -> np.ndarray:
    _, snap = take(S + 'teleport_01.ogg', 0, rate=1.05 + 0.12 * v)
    _, tail = take(S + 'teleport_01.ogg', -4, rate=0.8, reverse=True)
    return hall(
        mix((0, tail), (0.24, snap), take(C + 'HeavyZap_s01.flac', -5, at=0.24, rate=1.2, fade=0.12),
            take(PORTA + 'porta.ogg', -6, rate=1.3)),
        0.9, 0.3, 4200,
    )


def gravity_turn(_v: int) -> np.ndarray:
    """Four seconds in which everything leans over: the groan before the fall."""
    _, slide = take(PORTAL + '2.mp3', 0, length=5.0, rate=1.12, low=1800)
    _, beam = take(X + 'metal_12.ogg', -4, rate=0.24)
    _, creak = take(TREE + 'tree_creak.flac', -7, start=2.4, length=2.2, rate=0.6, high=160)
    return drive(
        mix((0, shaped(slide, (0, 0), (0.5, 0.6), (3.6, 1), (4.6, 0))), (0.5, beam), (1.6, creak), (2.4, speed(beam, 0.85)),
            sub(4.6, 60, 29, 2.0, 2.6, 0)),
        1.7,
    )[: int(4.8 * RATE)]


def anchor_open(_v: int) -> np.ndarray:
    return hall(
        drive(
            mix(take(M + 'misc_04.ogg', 0, rate=0.5), take(M + 'lock_open_01.ogg', -3, rate=0.55),
                take(X + 'metal_08.ogg', -1, at=0.45, rate=0.6), take(PORTA + 'porta.ogg', -3, at=0.3, rate=0.5),
                take(GRAVITY + 'gravity_inverter.ogg', -3, at=0.35, rate=0.75), (0.4, sub(1.0, 60, 95, 0.4, 0.4, 0)[1])),
            1.7,
        ),
        1.4, 0.3, 2400,
    )


def weaver_voice(_v: int) -> np.ndarray:
    """A spider as large as a cathedral: chitin, a hiss, and a shriek folded onto itself."""
    _, shriek = take(A1 + 'scream_01.ogg', 0, rate=0.55)
    _, hiss = take(A2 + 'monster_17.ogg', -2, rate=0.45)
    _, click = take(A1 + 'bug_02.ogg', -3, rate=0.45)
    return hall(
        drive(mix((0, ring(bend(shriek, 0.8, 1.2), 71, 0.6)), (0.2, hiss), (0, click), (0.55, speed(click, 0.8)),
                  (1.05, speed(click, 1.15)), sub(1.8, 92, 60, 0.5, 0.7, -3)), 1.9),
        2.4, 0.45, 3200,
    )


def weaver_thread(_v: int) -> np.ndarray:
    """A string is drawn tight, from low to high, behind one's back."""
    _, string = take(X + 'metal_05.ogg', 0, rate=0.36)
    _, sing = glass_tone(0.5, -5, 1.2)
    return hall(
        mix((0, bend(np.concatenate([string, string[::-1], string]), 0.6, 2.2)[: int(1.6 * RATE)]),
            (0.1, shaped(bend(sing, 0.5, 1.6), (0, 0), (1.0, 1), (1.6, 0))),
            take(TREE + 'tree_creak.flac', -5, start=0.95, length=0.9, rate=0.8, high=500),
            sub(1.4, 50, 100, 0.8, 0.6, -2)),
        1.5, 0.4, 3600,
    )


def thread_beam(_v: int) -> np.ndarray:
    _, string = take(X + 'metal_05.ogg', -1, rate=0.8)
    return hall(
        drive(mix(take(C + 'Laser_Rifle_3_s09.flac', 0, hit=True, rate=0.62, fade=0.7), (0, bend(string, 1.8, 0.6)),
                  take(C + 'ZapLauncher_03_s01.flac', -4, rate=0.6, fade=0.5), take(F + 'cannon_04.ogg', -5, rate=0.7, fade=0.2),
                  sub(1.2, 120, 44, 0.12, 0.3, -1)), 2.0),
        1.6, 0.32, 2800,
    )


def weaver_swap(_v: int) -> np.ndarray:
    _, back = take(C + 'Lightning_Spell_Impact_5_s06.flac', -1, hit=True, rate=0.7, length=0.9, reverse=True)
    return hall(
        drive(mix((0, back), take(S + 'teleport_02.ogg', 0, at=0.0, rate=0.9), take(GRAVITY + 'gravity_inverter.ogg', 0, at=0.85, rate=0.5),
                  take(A1 + 'scream_01.ogg', -7, at=0.9, rate=0.5), (0.85, sub(1.4, 130, 30, 0.2, 0.4, 3)[1])), 1.8),
        1.8, 0.4, 2600,
    )


RIFT_EFFECTS: Effects = {
    'riftBolt': (-17, 3, rift_bolt),
    'portalOpen': (-14, 1, portal_open),
    'portalClose': (-16, 1, portal_close),
    'portalPass': (-13, 2, portal_pass),
    'blink': (-15, 2, blink),
    'gravityTurn': (-13, 1, gravity_turn),
    'anchorOpen': (-14, 1, anchor_open),
    'weaverVoice': (-12, 1, weaver_voice),
    'weaverThread': (-14, 1, weaver_thread),
    'threadBeam': (-10.5, 1, thread_beam),
    'weaverSwap': (-12, 1, weaver_swap),
}


# Chapter 9: the fortress -----------------------------------------------------------------------------


def dome_hit(v: int) -> np.ndarray:
    return hall(
        mix(take(K + pick(v, 'forceField_001.ogg', 'forceField_003.ogg', 'forceField_000.ogg'), 0, rate=1.15, fade=0.25),
            take(VOLT + 'shieldhit.wav', -3, rate=1.4 + 0.15 * v, fade=0.2),
            take(Z + pick(v, 'sfx_13a.ogg', 'sfx_13b.ogg', 'sfx_13c.ogg'), -8, rate=0.8, fade=0.1)),
        0.8, 0.25, 2600,
    )


def dome_pass(_v: int) -> np.ndarray:
    _, skin = take(K + 'forceField_002.ogg', 0, rate=0.55)
    return hall(
        mix((0, bend(skin, 1.5, 0.7)), take(SPARK + 'continuousspark.wav', -8, at=0.1, rate=0.8),
            take(SWOSH + 'qubodup-megaswosh1.wav', -3, rate=0.8), sub(0.8, 75, 52, 0.2, 0.3, -1)),
        1.0, 0.3, 3000,
    )


def dome_fall(_v: int) -> np.ndarray:
    _, fall = take(K + 'forceField_001.ogg', 0, rate=0.8)
    return hall(
        drive(
            mix((0, bend(np.concatenate([fall, fall]), 2.4, 0.5)), take(VOLT + 'powerdown.wav', 1, rate=1.1, high=90),
                take(C + 'EMP_01_s01.flac', -1, rate=0.62), take(B + 'bfh1_glass_falling_02.ogg', -9, at=0.1, rate=0.6),
                sub(1.8, 130, 40, 0.4, 0.5, -4)),
            1.8,
        ),
        2.0, 0.36, 2800,
    )


def alarm_step(_v: int) -> np.ndarray:
    """Three barks of a klaxon. Lower and rougher than any beep of the own cockpit."""
    _, bark = take(HORN + 'theircoming_0.ogg', 0, start=0.1, length=0.62, rate=1.9, high=180)
    bark = shaped(bark, (0, 1), (0.2, 1), (0.27, 0))
    return hall(drive(mix((0, bark), (0.34, bark), (0.68, bark)), 2.2), 1.2, 0.35, 2600)


def siege_fire(v: int) -> np.ndarray:
    return hall(
        drive(
            mix(take(F + 'cannon_02.ogg', 1, rate=0.5, fade=0.45), take(K + 'laserLarge_000.ogg', -1, rate=0.36),
                take(C + 'Laser_Beam_5_s09.flac', -1, hit=True, length=1.8, rate=0.5 + 0.06 * v, fade=1.0),
                take(C + 'Lightning_Spell_Impact_3_s06.flac', -1, hit=True, rate=0.6, fade=1.0),
                take(X + 'metal_12.ogg', -7, at=0.1, rate=0.45), sub(2.6, 95, 24, 0.2, 0.7, 5)),
            2.3,
        ),
        3.0, 0.42, 1500,
    )


def backfire(_v: int) -> np.ndarray:
    """The charge has nowhere to go: a choke, half a second of nothing, then the barrel bursts."""
    _, choke = take(VOLT + 'powerdown.wav', -2, rate=1.7, length=0.9)
    at = 0.42
    return hall(
        drive(
            mix((0, shaped(choke, (0, 1), (0.4, 0.5), (0.5, 0))), take(X + 'metal_08.ogg', -2, rate=0.7),
                take(C + 'Fire_Spell_Impact_5_s06.flac', 1, at=at, hit=True, rate=0.62, fade=0.9),
                take(C + 'ElectricExplosion_s01.flac', -1, at=at, rate=0.65, fade=0.8),
                take(X + 'metal_12.ogg', -3, at=at + 0.05, rate=0.6), take(B + 'bfh1_metal_falling_01.ogg', -8, at=at + 0.4, rate=0.7),
                (at, sub(1.8, 105, 28, 0.15, 0.45, 4)[1])),
            2.2,
        ),
        2.0, 0.34, 1900,
    )


def wall_rise(_v: int) -> np.ndarray:
    """The bars of a laser wall switch on, one after the other."""
    layers: list[tuple[float, np.ndarray]] = []
    for i, rate in enumerate((0.8, 0.95, 1.07, 1.27)):
        layers.append(take(M + 'metal_slam_01.ogg', -4, at=i * 0.075, rate=rate, fade=0.1))
        layers.append(take(Z + 'sfx_13a.ogg', -5, at=i * 0.075, rate=0.55 * rate, fade=0.12))
    hum = bed(VOLT + 'shieldloop.wav', 1.0, -1, rate=2.0)
    return hall(mix(*layers, (0.2, shaped(hum, (0, 0), (0.15, 1), (1.0, 0)))), 0.8, 0.22, 3200)


def reactor_vent(_v: int) -> np.ndarray:
    hiss = bed(X2 + 'sfx100v2_air_01.ogg', 2.6, 0, rate=0.85, start=0.2, length=1.8)
    _, over = take(VOLT + 'charge.wav', -3, start=0.4, length=2.6, rate=1.5)
    return hall(
        drive(mix((0, shaped(hiss, (0, 0), (1.4, 1), (2.6, 0))), (0, shaped(bend(over, 0.8, 1.5), (0, 0.2), (1.4, 1), (1.7, 0))),
                  take(STEAM + 'steam_hisses_-_Marker_1.wav', -3, rate=0.6), sub(2.0, 52, 84, 1.0, 1.0, -1)), 1.5),
        1.4, 0.3, 2600,
    )


def bastion_voice(_v: int) -> np.ndarray:
    """The horn of a fortress nine hundred metres long. It calls twice, the second time deeper."""
    _, horn = take(HORN + 'theircoming_0.ogg', 0, length=1.8, rate=0.72)
    return hall(
        drive(mix((0, crowd(horn, 1, 0.5)), (1.9, crowd(speed(horn, 0.84), 1, 0.5)), take(X + 'metal_12.ogg', -9, rate=0.3),
                  sub(4.4, 40, 34, 1.0, 2.6, -2))[: int(5.2 * RATE)], 2.0),
        2.4, 0.45, 1700,
    )


def hangar(_v: int) -> np.ndarray:
    return hall(
        drive(mix(take(M + 'misc_07.ogg', 0, rate=0.42), take(WINCH + 'winch_-_Marker_7.wav', -3, rate=0.8, fade=0.9),
                  take(X + 'slam_03.ogg', 0, at=1.1, rate=0.5), take(K + 'thrusterFire_002.ogg', -3, at=0.9, length=1.6, rate=1.4, fade=0.7, attack=0.2),
                  (1.1, sub(1.0, 80, 32, 0.1, 0.3, 1)[1])), 1.8),
        1.8, 0.35, 1700,
    )


FORTRESS_EFFECTS: Effects = {
    'domeHit': (-17, 3, dome_hit),
    'domePass': (-15, 1, dome_pass),
    'domeFall': (-12, 1, dome_fall),
    'alarmStep': (-14, 1, alarm_step),
    'siegeFire': (-9.5, 2, siege_fire),
    'backfire': (-10, 1, backfire),
    'wallRise': (-16, 1, wall_rise),
    'reactorVent': (-14, 1, reactor_vent),
    'bastionVoice': (-11, 1, bastion_voice),
    'hangar': (-14, 1, hangar),
}


# Chapter 10: the black hole --------------------------------------------------------------------------


def slingshot(_v: int) -> np.ndarray:
    """Thrown out by a well: a wind-up, and then the ship is simply faster."""
    _, rush = take(X2 + 'sfx100v2_misc_37.ogg', 0, start=0.7, rate=1.9)
    _, slide = take(PORTAL + '1.mp3', -4, start=0.3, length=3.6, rate=2.6)
    return drive(
        mix((0, rush), (0, slide), take(SWOSH + 'qubodup-megaswosh1.wav', 0, at=0.55, rate=0.5),
            take(C + 'Wind_Spell_Impact_5_s07.flac', -1, at=0.62, hit=True, rate=0.7, fade=0.9),
            (0.5, sub(1.6, 44, 88, 0.4, 0.6, 3)[1])),
        1.9,
    )


def slow_in(_v: int) -> np.ndarray:
    """The world runs down like a gramophone."""
    _, morph = take(SWOSH + 'qubodup-slomo1.wav', 0, rate=0.7)
    _, tone = glass_tone(0.5, -4, 1.0)
    return hall(mix((0, bend(morph, 1.3, 0.6)), (0, shaped(bend(tone, 1.3, 0.4), (0, 0), (0.1, 1), (1.6, 0))), sub(1.6, 90, 34, 0.5, 0.7, 0)),
                 1.4, 0.4, 2000)


def slow_out(_v: int) -> np.ndarray:
    _, morph = take(SWOSH + 'qubodup-slomo1.wav', 0, rate=0.9)
    _, tone = glass_tone(0.5, -4, 0.8)
    return hall(mix((0, bend(morph, 0.6, 1.4)), (0, shaped(bend(tone, 0.5, 1.5), (0, 0), (0.7, 1), (1.0, 0))), sub(1.0, 40, 95, 0.5, 0.5, 0)),
                 0.9, 0.3, 3400)


def well_open(_v: int) -> np.ndarray:
    _, slide = take(PORTAL + '2.mp3', 0, length=5.0, rate=1.8, low=2400, reverse=True)
    return hall(
        drive(mix((0, slide), take(GRAVITY + 'gravity_inverter.ogg', -1, at=0.3, rate=0.38), sub(3.0, 92, 27, 0.9, 1.3, 3)), 1.8),
        2.2, 0.4, 1500,
    )


def well_burst(v: int) -> np.ndarray:
    """It falls in on itself before it goes out: the air is gone, then it comes back at once."""
    _, pull = take(C + 'Lightning_Spell_Impact_3_s06.flac', -2, hit=True, rate=0.8, length=0.7, reverse=True)
    at = 0.6
    return hall(
        drive(
            mix((0, shaped(pull, (0, 0), (0.55, 1), (0.6, 0))), take(C + 'Earth_Spell_Impact_1_s07.flac', 1, at=at, hit=True, rate=0.5, fade=1.1),
                take(GRAVITY + 'gravity_inverter.ogg', 0, at=at, rate=0.42 + 0.05 * v), take('joth/chunky_explosion.mp3', -3, at=at, rate=0.62, fade=1.2),
                take(VOLT + 'teleport_1.wav', -7, at=at, rate=0.5), (at, sub(2.6, 120, 22, 0.3, 0.8, 5)[1])),
            2.1,
        ),
        3.0, 0.42, 1500,
    )


def lamp(_v: int) -> np.ndarray:
    """A light in the dark for those who come after."""
    chord = [(i * 0.16, shaped(glass_tone(rate, -4 - i, 1.6)[1], (0, 0), (0.12, 1), (2.6, 0)))
             for i, rate in enumerate((0.375, 0.5, 0.63, 0.75))]
    return hall(mix(*chord, take(BELL + 'bell_ding3.wav', 0, rate=0.95, fade=0.9), take(R + 'lock_02.ogg', -5, rate=0.8),
                     sub(1.8, 74, 74, 1, 0.9, -4)), 2.4, 0.55, 4500)


def eclipse_voice(_v: int) -> np.ndarray:
    """She is older than the light. A choir without any breath, and a horn from below."""
    _, choir = take(HORROR + 'ambient_horror.ogg', 0, start=0.6, length=6.0, rate=0.95)
    _, horn = take(HORN + 'theircoming3_0.ogg', -3, rate=0.42, length=2.4, low=1500)
    _, whisper = take(BREATH + 'ghostbreath.flac', -6, rate=0.7)
    return hall(
        drive(mix((0, shaped(crowd(choir, 1, 0.749), (0, 0), (0.7, 1), (4.2, 0.8), (5.6, 0))), (0.2, horn), (0.5, whisper),
                  sub(4.6, 40, 33, 2, 2.2, -2)), 1.8)[: int(5.0 * RATE)],
        2.4, 0.45, 2100,
    )


def eclipse_drink(_v: int) -> np.ndarray:
    """All her light runs into the gun, for 2.3 seconds, and then there is none."""
    _, back = take(C + 'Fire_Spell_Impact_1_s06.flac', 0, hit=True, rate=0.42, length=1.0, reverse=True)
    _, choir = take(HORROR + 'ambient_horror.ogg', -1, start=13.0, length=3.0, rate=1.1)
    _, wind = take(X2 + 'sfx100v2_misc_37.ogg', -2, start=0.2, length=2.2, rate=1.0)
    return drive(
        mix((0, shaped(back, (0, 0), (2.2, 1), (2.36, 0))), (0, shaped(bend(choir, 0.6, 1.7), (0, 0), (2.1, 1), (2.3, 0))),
            (0, shaped(wind, (0, 0), (2.1, 1), (2.3, 0))), sub(2.3, 34, 96, 1.6, 2.4, 0)),
        1.9,
    )


def eclipse_fire(_v: int) -> np.ndarray:
    """One beam of a salvo, half a second apart: hard, black, and quickly gone."""
    return hall(
        drive(
            mix(take(F + 'cannon_04.ogg', 1, rate=0.55, fade=0.3), take(K + 'laserLarge_000.ogg', 0, rate=0.4, fade=0.5),
                take(C + 'Laser_Beam_5_s09.flac', -2, hit=True, length=1.0, rate=0.5, fade=0.5),
                take(C + 'Earth_Spell_Impact_4_s07.flac', -1, hit=True, rate=0.55, fade=0.6),
                take(A1 + 'scream_02.ogg', -10, rate=0.32), sub(1.5, 125, 26, 0.14, 0.4, 5)),
            2.4,
        )[: int(1.3 * RATE)],
        1.4, 0.26, 1600,
    )


def eclipse_light(_v: int) -> np.ndarray:
    """The corona comes back, wide and warm. The generators close."""
    _, choir = take(HORROR + 'ambient_horror.ogg', -2, start=12.0, length=4.0, rate=1.25)
    return hall(
        drive(mix(take(C + 'Fire_Spell_Impact_5_s06.flac', 0, at=0.25, hit=True, rate=0.45, fade=1.6),
                  take(K + 'thrusterFire_000.ogg', -2, length=3.0, rate=0.9, attack=0.4, fade=1.4),
                  (0, shaped(choir, (0, 0), (0.6, 1), (2.8, 0))), take(M + 'misc_07.ogg', -5, at=0.5, rate=0.5),
                  sub(2.4, 40, 66, 0.8, 1.0, 1)), 1.6)[: int(3.0 * RATE)],
        1.8, 0.35, 2200,
    )


def echo_come(_v: int) -> np.ndarray:
    """A memory takes shape: it is heard backwards."""
    _, breath = take(BREATH + 'ghostbreath.flac', 0, start=0.5, length=2.0, rate=1.2, reverse=True)
    _, tone = glass_tone(0.42, -2, 1.4)
    return hall(mix((0, shaped(breath, (0, 0), (1.3, 1), (1.6, 0))), (0, shaped(tone[::-1], (0, 0), (1.3, 1), (1.7, 0))),
                     take(Z + 'sfx_16a.ogg', -4, rate=1.6), sub(1.6, 48, 80, 0.8, 0.9, -3)), 2.4, 0.6, 3000)


CROWN_EFFECTS: Effects = {
    'slingshot': (-12, 1, slingshot),
    'slowIn': (-16, 1, slow_in),
    'slowOut': (-17, 1, slow_out),
    'wellOpen': (-13, 1, well_open),
    'wellBurst': (-10.5, 2, well_burst),
    'lamp': (-17, 1, lamp),
    'eclipseVoice': (-11, 1, eclipse_voice),
    'eclipseDrink': (-12, 1, eclipse_drink),
    'eclipseFire': (-9.5, 1, eclipse_fire),
    'eclipseLight': (-14, 1, eclipse_light),
    'echoCome': (-17, 1, echo_come),
}


# The endless mode ------------------------------------------------------------------------------------


def wave_start(_v: int) -> np.ndarray:
    _, drum = take(A2 + 'stomp_01.ogg', 0, rate=0.75)
    _, horn = take(HORN + 'theircoming_0.ogg', -3, start=3.45, length=1.6, rate=1.05, low=3000)
    return hall(
        drive(mix((0, drum), (0.24, drum), (0.48, drum), (0.48, horn), take(X + 'slam_02.ogg', -4, at=0.48, rate=0.6),
                  (0.48, sub(1.4, 80, 40, 0.2, 0.5, 1)[1])), 1.9),
        1.8, 0.35, 2000,
    )


def wave_clear(_v: int) -> np.ndarray:
    chord = [(at, shaped(glass_tone(rate, level, 1.2)[1], (0, 0), (0.04, 1), (1.9, 0)))
             for at, rate, level in ((0, 0.375, -2), (0.14, 0.5, -3), (0.28, 0.63, -3), (0.28, 0.75, -5))]
    return hall(mix(*chord, take(U + 'confirmation_001.ogg', -3, at=0.28, rate=0.75), take(A2 + 'stomp_01.ogg', -3, rate=0.9)), 1.8, 0.45, 5000)


def gift(_v: int) -> np.ndarray:
    notes = [take(U + 'question_004.ogg', -i, at=i * 0.08, rate=0.8 * 2 ** (step / 12), fade=0.4)
             for i, step in enumerate((0, 5, 9, 12, 17))]
    return hall(mix(*notes, take(R + 'item_gem_02.ogg', -4, at=0.32, rate=0.8), take(R + 'lock_02.ogg', -3, rate=0.9)), 1.4, 0.45, 5500)


ENDLESS_EFFECTS: Effects = {
    'waveStart': (-14, 1, wave_start),
    'waveClear': (-17, 1, wave_clear),
    'gift': (-18, 1, gift),
}
