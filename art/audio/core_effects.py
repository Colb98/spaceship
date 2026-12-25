"""Recipes that came with chapters 2 to 10 and belong to every mission."""

from __future__ import annotations

import numpy as np

from names import A1, A2, B, C, COLD, F, HORN, ICE, K, M, R, S, SPARK, SPLAT, SIREN, U, VOLT, W, X, Z
from names import GRAVITY, Effects, pick
from studio import RATE, bend, crowd, drive, filtered, mix, noise, ring, shaped, hall, sub, take, tremble


# Weapons ------------------------------------------------------------------------------------


def torpedo_launch(_v: int) -> np.ndarray:
    return drive(
        mix(
            take(F + 'cannon_01.ogg', -1, rate=0.62, low=3200, fade=0.3),
            take(X + 'slam_02.ogg', -5, rate=0.7),
            take(S + 'rocket_01.ogg', 0, start=0.2, rate=0.85, fade=1.0, attack=0.08),
            take(C + 'Wind_Spell_Impact_1_s07.flac', -4, hit=True, rate=0.75, fade=0.9),
            sub(1.1, 90, 38, 0.2, 0.35, 0),
        )[: int(2.2 * RATE)],
        1.7,
    )


def mine_drop(_v: int) -> np.ndarray:
    return mix(
        take(M + 'metal_slam_01.ogg', 0, rate=0.95),
        take(GRAVITY + 'gravity_inverter.ogg', -2, at=0.12, rate=0.8),
        take(U + 'maximize_007.ogg', -12, at=0.62, rate=0.55),
        sub(0.6, 110, 48, 0.1, 0.2, -4),
    )


def flak(v: int) -> np.ndarray:
    return drive(
        mix(
            take(F + pick(v, 'cannon_05.ogg', 'cannon_03.ogg'), 0, rate=1.2, fade=0.1),
            (0, ring(take(C + pick(v, 'Shoot_02_s01.flac', 'Shoot_04_s01.flac'), -3, rate=0.6, fade=0.2)[1], 44, 0.6)),
            take(Z + 'sfx_15a.ogg', -8, rate=0.7),
            sub(0.35, 120, 60, 0.05, 0.1, -4),
        )[: int(0.6 * RATE)],
        1.8,
    )


# Blasts by what caused them -----------------------------------------------------------------


def blast_electric(v: int) -> np.ndarray:
    return hall(
        drive(
            mix(
                take(C + pick(v, 'ElectricExplosion_s01.flac', 'EMP_01_s01.flac'), 0, rate=0.8, fade=0.8),
                take(C + pick(v, 'Lightning_Spell_Impact_5_s06.flac', 'Lightning_Spell_Impact_3_s06.flac'),
                     -2, hit=True, rate=0.9, fade=0.6),
                take(SPARK + 'spark.wav', -6, rate=0.8),
                take(SPARK + 'spark.wav', -9, at=0.17 + 0.05 * v, rate=1.1),
                sub(1.0, 110, 40, 0.1, 0.25, 0),
            ),
            1.9,
        ),
        1.5,
        0.3,
        3200,
    )


def blast_rift(v: int) -> np.ndarray:
    """Folded space snaps back: first in, then out."""
    _, pull = take(C + 'Wind_Spell_Impact_3_s07.flac', -3, hit=True, rate=0.9, length=0.35, reverse=True)
    return hall(
        drive(
            mix(
                (0, shaped(pull, (0, 0), (0.3, 1), (0.4, 1))),
                take(GRAVITY + 'gravity_inverter.ogg', 0, at=0.1, rate=0.62 - 0.06 * v),
                take(VOLT + 'teleport_1.wav', -4, at=0.3, rate=0.6),
                take(C + pick(v, 'Lightning_Spell_Impact_1_s06.flac', 'Earth_Spell_Impact_4_s07.flac'),
                     -1, at=0.32, hit=True, rate=0.62, fade=0.7),
                (0.32, sub(1.5, 130, 30, 0.22, 0.4, 3)[1]),
            ),
            1.8,
        ),
        2.0,
        0.4,
        1900,
    )


def blast_plasma(v: int) -> np.ndarray:
    return hall(
        drive(
            mix(
                take(C + pick(v, 'Fire_Spell_Impact_5_s06.flac', 'Fire_Spell_Impact_1_s06.flac'),
                     0, hit=True, rate=0.82, fade=0.8),
                take(K + pick(v, 'forceField_001.ogg', 'forceField_003.ogg'), -5, rate=0.7),
                take(F + pick(v, 'cannon_02.ogg', 'cannon_04.ogg'), -4, rate=0.8, low=3500, fade=0.25),
                sub(1.0, 115, 42, 0.12, 0.28, 0),
            ),
            1.7,
        ),
        1.4,
        0.28,
        2400,
    )


def blast_impact(v: int) -> np.ndarray:
    """Something heavy lands: weight without any fire."""
    return hall(
        drive(
            mix(
                take(X + pick(v, 'slam_02.ogg', 'slam_03.ogg'), 0, rate=0.5),
                take(A2 + 'stomp_01.ogg', 0, rate=0.62),
                take(C + pick(v, 'Earth_Spell_Impact_1_s07.flac', 'Earth_Spell_Impact_3_s07.flac'),
                     -2, hit=True, rate=0.6, fade=0.8),
                take(X + 'metal_12.ogg', -5, at=0.02, start=0.25, rate=0.5, fade=0.9),
                take(B + 'bfh1_metal_falling_02.ogg', -13, at=0.35, rate=0.6),
                sub(1.8, 95, 28, 0.13, 0.42, 4),
            ),
            2.2,
        ),
        2.2,
        0.34,
        1500,
    )


# Hits ---------------------------------------------------------------------------------------


def hit_ice(v: int) -> np.ndarray:
    return mix(
        take(ICE + pick(v, 'LedasLuzta.ogg', 'LedasLuzta2.ogg', 'LedasLuzta4.ogg'), 0, rate=0.95, fade=0.25),
        take(B + pick(v, 'bfh1_glass_hit_01.ogg', 'bfh1_glass_hit_02.ogg', 'bfh1_rock_hit_01.ogg'),
             -4, rate=0.75, fade=0.2),
        sub(0.25, 170, 80, 0.03, 0.07, -6),
    )[: int(0.7 * RATE)]


def hit_flesh(v: int) -> np.ndarray:
    return mix(
        take(W + pick(v, 'slime_04.ogg', 'slime_10.ogg', 'slime_13.ogg'), 0, rate=0.85),
        take(C + pick(v, 'impact_punch_medium_000_s02.flac', 'impact_punch_medium_002_s02.flac',
                      'impact_punch_medium_004_s02.flac'), -3, rate=0.8, fade=0.12),
        take(W + pick(v, 'splash_09.ogg', 'splash_10.ogg', 'slime_16.ogg'), -6, rate=0.8),
    )


def flesh_burst(v: int) -> np.ndarray:
    return hall(
        drive(
            mix(
                take(SPLAT + pick(v, 'impactsplat05.mp3.flac', 'impactsplat03.mp3.flac', 'impactsplat04.mp3.flac'),
                     0, rate=0.72),
                take(W + pick(v, 'splash_04.ogg', 'splash_13.ogg', 'splash_02.ogg'), -4, at=0.04, rate=0.7),
                take(F + 'cannon_01.ogg', -6, rate=0.7, low=1500, fade=0.2),
                take(W + pick(v, 'slime_09.ogg', 'slime_15.ogg', 'slime_08.ogg'), -7, at=0.3, rate=0.6),
                sub(0.8, 120, 42, 0.08, 0.2, 0),
            ),
            1.7,
        ),
        1.0,
        0.2,
        1600,
    )


def ice_break(v: int) -> np.ndarray:
    return hall(
        drive(
            mix(
                take(ICE + pick(v, 'LedasLuzta33.ogg', 'LedasLuzta4.ogg', 'LedasLuzta5.ogg'), 0, rate=0.68),
                take(B + pick(v, 'bfh1_rock_breaking_03.ogg', 'bfh1_rock_falling_08.ogg', 'bfh1_rock_falling_01.ogg'),
                     -2, rate=0.6, fade=0.6),
                take(COLD + 'coldsnap.wav', -4, rate=0.75 + 0.1 * v),
                take(B + pick(v, 'bfh1_glass_falling_02.ogg', 'bfh1_glass_falling_03.ogg', 'bfh1_glass_falling_04.ogg'),
                     -7, at=0.16, rate=0.7),
                sub(0.8, 120, 40, 0.07, 0.2, 0),
            ),
            1.6,
        ),
        1.3,
        0.26,
        4200,
    )


def beam_heavy(_v: int) -> np.ndarray:
    return hall(
        drive(
            mix(
                take(C + 'Laser_Beam_5_s09.flac', 0, hit=True, length=2.0, rate=0.62, fade=0.8),
                take(K + 'laserLarge_000.ogg', -1, rate=0.42),
                take(F + 'cannon_02.ogg', -2, rate=0.6, fade=0.3),
                take(C + 'Fire_Spell_Impact_1_s06.flac', -5, hit=True, rate=0.6, fade=0.9),
                sub(1.8, 100, 32, 0.12, 0.55, 3),
            )[: int(2.0 * RATE)],
            2.2,
        ),
        1.8,
        0.3,
        2200,
    )


# Instruments --------------------------------------------------------------------------------


def shelter_call(_v: int) -> np.ndarray:
    """One long rising wail, twice. Slow and round where the red warning is short and hard."""
    _, wail = take(SIREN + 'siren_0.mp3', 0, start=26.3, length=1.3, rate=0.62, low=1500)
    wail = shaped(bend(wail, 0.72, 1.12), (0, 0), (0.12, 0.8), (1.3, 1), (1.75, 0))
    return hall(mix((0, wail), (1.6, wail * 0.8)), 1.4, 0.35, 1800)


def spotted(_v: int) -> np.ndarray:
    _, eye = take(U + 'question_004.ogg', 0, rate=0.7)
    return mix(
        (0, bend(np.concatenate([eye, eye]), 0.8, 1.9)),
        take(A1 + 'alien_02.ogg', -8, rate=1.3),
        take(U + 'question_004.ogg', -1, at=0.2, rate=1.5, fade=0.3),
    )


def clock_tick(_v: int) -> np.ndarray:
    return mix(take(U + 'tick_002.ogg', 0, rate=0.8), take(U + 'select_001.ogg', -4, rate=0.7))


def glitch(_v: int) -> np.ndarray:
    n = int(0.9 * RATE)
    static = filtered(noise(0.9, 'glitch'), 7000, 900) * 0.1
    gate = (np.interp(np.arange(n), np.arange(0, n, 1400), noise(1, 'gate')[: len(range(0, n, 1400))]) > -0.1)
    return mix(
        (0, shaped(static * gate, (0, 1), (0.5, 0.7), (0.9, 0))),
        take(VOLT + 'snaploop.wav', -4, length=0.7, fade=0.4),
        take(U + 'error_008.ogg', -3, rate=0.6),
        take(U + 'error_004.ogg', -6, at=0.22, rate=0.55),
    )


def ability_ready(_v: int) -> np.ndarray:
    return mix(
        take(U + 'confirmation_002.ogg', 0, rate=0.95),
        take(U + 'confirmation_001.ogg', -6, at=0.05, rate=1.5, fade=0.2),
    )


def objective(_v: int) -> np.ndarray:
    return hall(
        mix(
            take(U + 'confirmation_001.ogg', 0, rate=0.67, fade=0.4),
            take(U + 'confirmation_001.ogg', -1, at=0.14, rate=1.0, fade=0.5),
        ),
        0.9,
        0.25,
        4000,
    )


# Abilities and pickups ----------------------------------------------------------------------


def shield_burst(_v: int) -> np.ndarray:
    _, rise = take(K + 'forceField_002.ogg', -3, rate=1.2, reverse=True)
    return hall(
        drive(
            mix(
                (0, bend(rise, 0.8, 1.6)),
                take(VOLT + 'shieldhit.wav', 0, at=0.16, rate=1.1),
                take(Z + 'sfx_08a.ogg', -5, at=0.2, rate=0.8),
                take(C + 'Wind_Spell_Impact_5_s07.flac', -7, at=0.18, hit=True, rate=1.0, fade=0.5),
                (0.18, sub(0.9, 130, 58, 0.15, 0.3, 0)[1]),
            ),
            1.6,
        ),
        1.3,
        0.3,
        3500,
    )


def decoy(_v: int) -> np.ndarray:
    _, copy = take(S + 'teleport_01.ogg', 0, rate=1.25)
    return hall(
        mix((0, copy), (0.1, copy * 0.7), (0.2, copy * 0.45), take(Z + 'sfx_10a.ogg', -5, rate=0.7)), 0.9, 0.3, 5000
    )


def drones_out(_v: int) -> np.ndarray:
    return mix(
        take(M + 'lock_open_01.ogg', -2, rate=1.1),
        take(K + 'thrusterFire_002.ogg', -2, at=0.24, start=0.5, length=0.9, rate=1.6, fade=0.3, attack=0.03),
        take(K + 'thrusterFire_002.ogg', -3, at=0.4, start=1.2, length=0.9, rate=1.85, fade=0.3, attack=0.03),
        take(S + 'terminal_02.ogg', -10, at=0.3, rate=0.6),
        take(S + 'terminal_02.ogg', -10, at=0.46, rate=0.72),
    )


def overdrive(_v: int) -> np.ndarray:
    return hall(
        drive(
            mix(
                take(VOLT + 'powerup.wav', 0, rate=1.1),
                take(VOLT + 'turbo.wav', -6, length=2.0, rate=1.2, fade=0.7, attack=0.25),
                take(C + 'Fire_Spell_Impact_5_s06.flac', -3, at=0.32, hit=True, rate=1.0, fade=0.6),
                (0.32, sub(1.0, 60, 95, 0.3, 0.4, 1)[1]),
            )[: int(2.0 * RATE)],
            1.9,
        ),
        0.9,
        0.2,
    )


def pickup_kit(_v: int) -> np.ndarray:
    return mix(
        take(M + 'tools_08.ogg', -2, rate=1.05),
        take(U + 'confirmation_002.ogg', 0, at=0.08, rate=0.6),
        take(U + 'confirmation_002.ogg', -2, at=0.2, rate=0.75),
    )


def pickup_ammo(_v: int) -> np.ndarray:
    return mix(
        take(R + 'lock_02.ogg', 0, rate=0.95),
        take(M + 'metal_slam_01.ogg', -5, at=0.05, rate=1.5, fade=0.1),
        take(U + 'confirmation_002.ogg', -3, at=0.12, rate=0.5),
    )


# Bosses and endings -------------------------------------------------------------------------


def boss_phase(_v: int) -> np.ndarray:
    _, horn = take(HORN + 'theircoming3_0.ogg', 0, rate=0.8, low=2600, length=3.6, fade=1.6)
    return hall(
        drive(mix((0, horn), take(X + 'metal_12.ogg', -6, rate=0.4), sub(2.4, 70, 34, 0.4, 0.9, 2)), 1.8), 2.0, 0.3, 1500
    )


def brood_voice(_v: int) -> np.ndarray:
    """Mother of a swarm: a thousand wings under one throat."""
    _, throat = take(A2 + 'monster_20.ogg', 0, rate=0.6, high=80)
    _, wings = take(A1 + 'bug_04.ogg', -4, rate=0.3)
    return hall(
        drive(
            mix((0, crowd(throat, 1, 0.74)), (0.15, tremble(crowd(wings, 1, 1.26, 0.8), 18, 9, 0.7)),
                sub(2.4, 74, 46, 0.6, 0.9, -6)),
            1.7,
        ),
        2.2,
        0.4,
        1700,
    )


def defeat(_v: int) -> np.ndarray:
    _, fall = take(VOLT + 'powerdown.wav', 0, rate=0.8, low=3500)
    return hall(mix((0, fall), take(U + 'question_002.ogg', -3, at=0.3, rate=0.4), sub(2.0, 80, 36, 0.7, 0.8, -3)), 2.0, 0.4)


CORE: Effects = {
    'torpedoLaunch': (-12, 1, torpedo_launch),
    'mineDrop': (-16, 1, mine_drop),
    'flak': (-17, 2, flak),
    'blastElectric': (-12, 2, blast_electric),
    'blastRift': (-12, 2, blast_rift),
    'blastPlasma': (-13, 2, blast_plasma),
    'blastImpact': (-10.5, 2, blast_impact),
    'hitIce': (-18, 3, hit_ice),
    'hitFlesh': (-17, 3, hit_flesh),
    'fleshBurst': (-13, 3, flesh_burst),
    'iceBreak': (-13, 3, ice_break),
    'beamHeavy': (-10.5, 1, beam_heavy),
    'shelterCall': (-16, 1, shelter_call),
    'spotted': (-17, 1, spotted),
    'clockTick': (-23, 1, clock_tick),
    'glitch': (-17, 1, glitch),
    'abilityReady': (-25, 1, ability_ready),
    'objective': (-23, 1, objective),
    'shieldBurst': (-13, 1, shield_burst),
    'decoy': (-17, 1, decoy),
    'dronesOut': (-17, 1, drones_out),
    'overdrive': (-13, 1, overdrive),
    'pickupKit': (-20, 1, pickup_kit),
    'pickupAmmo': (-20, 1, pickup_ammo),
    'bossPhase': (-13, 1, boss_phase),
    'broodVoice': (-12, 1, brood_voice),
    'defeat': (-18, 1, defeat),
}
