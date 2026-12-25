"""Recipes of all sound effects. Each takes a variation number and returns layers of recordings.

Every entry of EFFECTS: name -> (loudness in dB, number of variations, recipe).
"""

from __future__ import annotations

from collections.abc import Callable

import numpy as np

from studio import bend, drive, filtered, mix, noise, ring, space, sub, take

K = 'kenney-scifi/'
U = 'kenney-ui/'
S = 'rd-scifi50/'
Z = 'rd-scifi60/'
B = 'rd-break/'
M = 'rd-metal/'
X = 'rd-sfx100/'
F = 'rd-bang/'
C = 'untamed150/'

Recipe = Callable[[int], np.ndarray]


def pick(v: int, *names: str) -> str:
    return names[v % len(names)]


# Weapons ------------------------------------------------------------------------------------


def pulse_cannon(v: int) -> np.ndarray:
    return drive(
        mix(
            take(C + pick(v, 'Laser_Pistol_1_s09.flac', 'Laser_Pistol_4_s09.flac',
                          'Laser_Pistol_5_s09.flac'), 0, hit=True, rate=1.25, high=90, fade=0.11),
            take(K + pick(v, 'laserSmall_001.ogg', 'laserSmall_002.ogg', 'laserSmall_000.ogg'),
                 -5, rate=0.95, fade=0.09),
            take(S + 'shoot_01.ogg', -8, rate=1.1 + 0.06 * v, high=500, fade=0.03),
            sub(0.2, 170, 58, 0.03, 0.05, -8),
        )[: int(0.32 * 44100)],
        1.6,
    )


def gatling_rail(v: int) -> np.ndarray:
    return drive(
        mix(
            take(F + pick(v, 'shot_01.ogg', 'shot_03.ogg', 'shot_02.ogg'), 0, rate=1.15, fade=0.05),
            take(C + pick(v, 'HeavyShot_01_s01.flac', 'HeavyShot_02_s01.flac', 'HeavyShot_03_s01.flac'),
                 -3, rate=1.2, high=120, length=0.03, fade=0.04),
            take(M + pick(v, 'metal_hit_01.ogg', 'metal_hit_05.ogg', 'metal_hit_04.ogg'),
                 -9, rate=1.2, high=1200, fade=0.03),
            sub(0.14, 210, 70, 0.02, 0.035, -5),
        )[: int(0.17 * 44100)],
        2.2,
    )


def plasma_scatter(v: int) -> np.ndarray:
    return drive(
        mix(
            take(C + 'HeavyZap_s01.flac', 0, rate=0.9 + 0.05 * v, fade=0.2),
            take(C + pick(v, 'Laser_Pistol_3_s09.flac', 'Laser_Pistol_2_s09.flac',
                          'Laser_Pistol_4_s09.flac'), -1, hit=True, rate=0.8, high=70, fade=0.25),
            take(F + pick(v, 'cannon_02.ogg', 'cannon_04.ogg', 'cannon_01.ogg'),
                 -4, low=5000, fade=0.13),
            sub(0.5, 140, 42, 0.05, 0.12, -3),
        ),
        1.7,
    )


def rift_lance(v: int) -> np.ndarray:
    return space(
        drive(
            mix(
                take(C + pick(v, 'Laser_Rifle_3_s09.flac', 'Laser_Rifle_1_s09.flac'),
                     0, hit=True, rate=0.88, fade=0.8),
                take(C + 'ZapLauncher_03_s01.flac', -4, rate=0.85, fade=0.4),
                take(F + 'cannon_02.ogg', -4, rate=0.8, fade=0.2),
                take(K + 'laserLarge_000.ogg', -6, rate=0.5, high=300),
                sub(1.0, 95, 30, 0.16, 0.3, 0),
            ),
            1.8,
        ),
        1.1,
        0.25,
        2600,
    )


def alien_bolt(v: int) -> np.ndarray:
    _, body = take(C + pick(v, 'Shoot_01_s01.flac', 'Shoot_04_s01.flac', 'Shoot_02_s01.flac'),
                   0, rate=0.8, high=110, fade=0.16)
    return drive(
        mix(
            (0, ring(body, 62 + 9 * v, 0.6)),
            take(K + pick(v, 'laserSmall_003.ogg', 'laserSmall_004.ogg', 'laserRetro_004.ogg'),
                 -5, rate=0.7, high=150, fade=0.1),
            take(Z + pick(v, 'sfx_14a.ogg', 'sfx_15a.ogg', 'sfx_14c.ogg'), -8, rate=0.8, fade=0.14),
        )[: int(0.5 * 44100)],
        1.7,
    )


def missile_launch(v: int) -> np.ndarray:
    return drive(
        mix(
            take(F + pick(v, 'cannon_04.ogg', 'cannon_03.ogg', 'cannon_05.ogg'),
                 -3, rate=0.9, low=4500, fade=0.07),
            take(C + pick(v, 'Wind_Spell_Impact_5_s07.flac', 'Wind_Spell_Impact_1_s07.flac',
                          'Wind_Spell_Impact_3_s07.flac'), 0, hit=True, rate=1.25, fade=0.55),
            take(S + 'rocket_01.ogg', -4, start=0.35, rate=1.25, fade=0.5, attack=0.05),
            take(F + 'fw_02.ogg', -9, start=0.12, rate=0.7, fade=0.35, attack=0.05),
            sub(0.6, 110, 52, 0.1, 0.18, -5),
        )[: int(1.5 * 44100)],
        1.6,
    )


# Explosions ---------------------------------------------------------------------------------


def blast(v: int, rate: float, fade: float) -> np.ndarray:
    """The first moment of an explosion: a hard crack with the body of the fire behind it."""
    return drive(
        mix(
            take(C + pick(v, 'Fire_Spell_Impact_1_s06.flac', 'Lightning_Spell_Impact_1_s06.flac',
                          'Fire_Spell_Impact_5_s06.flac'), 0, hit=True, rate=rate * 1.05, fade=fade * 1.4),
            take(F + pick(v, 'cannon_03.ogg', 'cannon_04.ogg', 'cannon_05.ogg'),
                 -3, rate=min(1.1, rate * 1.35), high=350, fade=fade * 0.35),
            take(F + pick(v, 'cannon_01.ogg', 'cannon_02.ogg', 'bang_06.ogg'),
                 -2, rate=rate, fade=fade),
        ),
        2.2,
    )


def fire(name: str, level: float, rate: float, rise: float, fade: float) -> tuple[float, np.ndarray]:
    """Burning gas that rolls out after the crack."""
    return take(K + name, level, rate=rate, attack=rise, fade=fade, high=90)


def explosion_small(v: int) -> np.ndarray:
    return space(
        mix(
            (0, blast(v, 1.0 - 0.07 * v, 0.2)),
            fire(pick(v, 'explosionCrunch_000.ogg', 'explosionCrunch_002.ogg',
                      'explosionCrunch_001.ogg'), -5, 0.95, 0.02, 0.24),
            take(M + pick(v, 'metal_sheet_02.ogg', 'metal_sheet_06.ogg', 'metal_sheet_01.ogg'),
                 -10, at=0.05, rate=0.85),
            sub(0.7, 120, 40, 0.06, 0.17, 1),
        ),
        1.0,
        0.28,
        2600,
    )


def explosion_medium(v: int) -> np.ndarray:
    return space(
        mix(
            (0, blast(v, 0.78 - 0.05 * v, 0.34)),
            fire(pick(v, 'explosionCrunch_003.ogg', 'explosionCrunch_001.ogg',
                      'explosionCrunch_004.ogg'), -4, 0.8, 0.03, 0.5),
            take(K + 'lowFrequency_explosion_001.ogg', -3, rate=0.9),
            take(B + pick(v, 'bfh1_metal_falling_01.ogg', 'bfh1_falling_04.ogg',
                          'bfh1_metal_falling_02.ogg'), -12, at=0.25, rate=0.8),
            sub(1.3, 105, 33, 0.09, 0.3, 3),
        ),
        1.9,
        0.34,
        2200,
    )


def explosion_large(v: int) -> np.ndarray:
    return space(
        mix(
            (0, blast(v, 0.6 - 0.04 * v, 0.5) * 1.25),
            take(C + pick(v, 'Lightning_Spell_Impact_3_s06.flac', 'Earth_Spell_Impact_1_s07.flac'),
                 -4, rate=0.72, fade=1.1),
            take('joth/chunky_explosion.mp3', -7, rate=0.85 - 0.05 * v, fade=0.8),
            take(K + 'lowFrequency_explosion_000.ogg', -2, rate=0.75),
            (0.34 + 0.06 * v, blast(v + 1, 0.55, 0.4) * 0.6),
            take(X + 'metal_12.ogg', -11, at=0.5, rate=0.6),
            take(M + 'metal_falling_01.ogg', -15, at=1.1, rate=0.7),
            sub(2.4, 92, 27, 0.15, 0.55, 4),
        ),
        3.4,
        0.36,
        1700,
    )


def explosion_boss(v: int) -> np.ndarray:
    layers = [
        sub(4.5, 85, 23, 0.25, 0.9, 5),
        take(X + 'metal_12.ogg', -9, at=1.35, rate=0.42),
        take(B + 'bfh1_metal_falling_01.ogg', -13, at=2.4, rate=0.5),
        take(M + 'metal_falling_01.ogg', -15, at=3.1, rate=0.5),
    ]
    # A chain of blasts through the hull, then the reactor goes.
    for i, (at, rate, level) in enumerate(((0, 0.55, 1.3), (0.5, 0.8, 0.5), (0.78, 0.72, 0.6), (1.5, 0.42, 1.5))):
        layers.append((at, blast(v + i, rate, 0.45 if level < 1 else 0.7) * level))
        layers.append(take('joth/chunky_explosion.mp3', 20 * np.log10(level) - 5, at=at, rate=rate, fade=0.9))
    layers.append((1.5, sub(3.5, 80, 21, 0.3, 1.0, 6)[1]))
    layers.append(take(C + 'Lightning_Spell_Impact_5_s06.flac', -3, at=1.55, rate=0.6, attack=0.1, fade=2.2))
    return space(mix(*layers), 5.0, 0.4, 1400)


# Hits ---------------------------------------------------------------------------------------


def hit_metal(v: int) -> np.ndarray:
    return drive(
        mix(
            take(M + pick(v, 'metal_hit_01.ogg', 'metal_hit_04.ogg', 'hammer_04.ogg'), 0, rate=0.85),
            take(X + pick(v, 'metal_03.ogg', 'metal_09.ogg', 'metal_07.ogg'), -4, fade=0.12),
            take(C + pick(v, 'impact_punch_medium_000_s02.flac', 'impact_punch_medium_002_s02.flac',
                          'impact_punch_medium_004_s02.flac'), -4, rate=1.1, fade=0.1),
        ),
        1.7,
    )


def hit_deflected(v: int) -> np.ndarray:
    _, ping = take(M + pick(v, 'metal_hit_02.ogg', 'metal_hit_05.ogg', 'hammer_01.ogg'), 0)
    return mix(
        (0, ping),
        # The whine of something bouncing off at speed.
        (0.01, bend(take(X + 'metal_05.ogg', -5, rate=2.2, fade=0.2)[1], 1.5, 0.75)),
        take(Z + pick(v, 'sfx_20a.ogg', 'sfx_20b.ogg', 'sfx_20c.ogg'), -10),
    )


def hit_shield(v: int) -> np.ndarray:
    return mix(
        take(K + pick(v, 'forceField_000.ogg', 'forceField_002.ogg', 'forceField_004.ogg'),
             0, start=0.07, rate=1.7, fade=0.13),
        take(Z + pick(v, 'sfx_13a.ogg', 'sfx_13b.ogg', 'sfx_13c.ogg'), -3, start=0.03, rate=1.2, fade=0.1),
        take(S + pick(v, 'misc_08.ogg', 'misc_11.ogg', 'weird_05.ogg'), -8, fade=0.1),
    )


def hit_rock(v: int) -> np.ndarray:
    return drive(
        mix(
            take(B + pick(v, 'bfh1_rock_falling_01.ogg', 'bfh1_rock_falling_03.ogg',
                          'bfh1_rock_falling_09.ogg'), -1, rate=0.8, fade=0.3),
            take(B + pick(v, 'bfh1_hit_08.ogg', 'bfh1_hit_03.ogg', 'bfh1_hit_06.ogg'), 0, rate=0.85),
            take(B + pick(v, 'bfh1_rock_breaking_03.ogg', 'bfh1_rock_hit_01.ogg',
                          'bfh1_rock_falling_08.ogg'), -4, rate=0.75),
        ),
        1.6,
    )


def hit_crystal(v: int) -> np.ndarray:
    return mix(
        take(B + pick(v, 'bfh1_glass_hit_02.ogg', 'bfh1_glass_hit_01.ogg',
                      'bfh1_glass_breaking_02.ogg'), 0, rate=0.9),
        take(B + pick(v, 'bfh1_glass_falling_01.ogg', 'bfh1_glass_falling_04.ogg',
                      'bfh1_glass_falling_03.ogg'), -5, at=0.03, rate=1.05),
        take(X + pick(v, 'glass_02.ogg', 'glass_01.ogg', 'glass_04.ogg'), -7, rate=1.3),
    )


def player_hit(v: int) -> np.ndarray:
    return drive(
        mix(
            take(C + pick(v, 'impact_punch_heavy_000_s02.flac', 'impact_punch_heavy_002_s02.flac',
                          'impact_punch_heavy_004_s02.flac'), 0, rate=0.85),
            take(X + pick(v, 'slam_02.ogg', 'slam_04.ogg', 'slam_06.ogg'), -3, rate=0.8),
            take(X + pick(v, 'metal_09.ogg', 'metal_07.ogg', 'metal_08.ogg'), -2, rate=0.72, fade=0.3),
            take(B + pick(v, 'bfh1_metal_hit_02.ogg', 'bfh1_metal_hit_06.ogg', 'bfh1_hit_12.ogg'), -4),
            take(M + pick(v, 'metal_sheet_05.ogg', 'metal_sheet_04.ogg', 'metal_sheet_01.ogg'),
                 -8, at=0.02, rate=0.8),
            sub(0.6, 115, 38, 0.06, 0.16, 1),
        ),
        2.2,
    )


def part_broken(_v: int) -> np.ndarray:
    return space(
        drive(
            mix(
                take(C + 'Earth_Spell_Impact_3_s07.flac', 0, hit=True, rate=0.95, fade=0.8),
                take(X + 'metal_08.ogg', 0, rate=0.62),
                take(M + 'metal_slam_01.ogg', -1, rate=0.7),
                take(M + 'metal_sheet_03.ogg', -4, at=0.05, rate=0.7),
                take(B + 'bfh1_falling_04.ogg', -8, at=0.2, rate=0.72),
                take(M + 'misc_07.ogg', -8, at=0.32, rate=0.7),
                sub(1.2, 95, 34, 0.1, 0.3, 1),
            ),
            2.1,
        ),
        1.4,
        0.3,
    )


def crash(v: int) -> np.ndarray:
    return drive(
        mix(
            take(C + pick(v, 'Earth_Spell_Impact_4_s07.flac', 'Earth_Spell_Impact_1_s07.flac',
                          'Earth_Spell_Impact_3_s07.flac'), -1, hit=True, rate=0.9, fade=0.7),
            take(X + pick(v, 'slam_03.ogg', 'slam_02.ogg', 'slam_01.ogg'), 0, rate=0.62),
            take(X + 'metal_12.ogg', -1, start=0.28, rate=0.8 + 0.06 * v, fade=0.6),
            take(M + pick(v, 'misc_04.ogg', 'misc_07.ogg', 'misc_09.ogg'), -4, at=0.05, rate=0.75),
            take(B + pick(v, 'bfh1_metal_falling_02.ogg', 'bfh1_metal_falling_01.ogg',
                          'bfh1_falling_05.ogg'), -8, at=0.18, rate=0.75),
            take(K + 'explosionCrunch_000.ogg', -6, rate=0.8, fade=0.3),
            sub(1.0, 100, 32, 0.09, 0.26, 2),
        ),
        2.4,
    )


def scrape(v: int) -> np.ndarray:
    _, x = take(M + 'misc_01.ogg', 0, start=0.1 + 0.22 * v, length=0.42, rate=0.72, attack=0.05)
    return mix(
        (0, x),
        take(M + pick(v, 'metal_sheet_06.ogg', 'misc_09.ogg', 'metal_sheet_03.ogg'),
             -4, rate=0.6, attack=0.06, length=0.35),
    )


# Warnings and targeting -----------------------------------------------------------------------


def beep(name: str, level: float, at: float, rate: float, length: float) -> tuple[float, np.ndarray]:
    return take(name, level, at=at, rate=rate, length=length * rate, fade=length * 0.8)


def warning(_v: int) -> np.ndarray:
    """Three urgent double tones: the one sound that always means danger."""
    layers = []
    for at in (0.0, 0.155, 0.31):
        layers += [
            beep(U + 'maximize_009.ogg', 0, at, 0.72, 0.13),
            beep(U + 'maximize_009.ogg', -3, at, 1.08, 0.13),
            beep(U + 'error_004.ogg', -7, at, 1.0, 0.1),
        ]
    return drive(mix(*layers), 1.8)


def warning_locked(_v: int) -> np.ndarray:
    layers = []
    for i in range(7):
        layers.append(beep(U + 'maximize_009.ogg', 0, i * 0.052, 1.05 + 0.055 * i, 0.045))
    return drive(mix(*layers), 1.8)


def lock_tick(_v: int) -> np.ndarray:
    return mix(take(U + 'select_002.ogg', 0, rate=1.25), take(U + 'tick_002.ogg', -8))


def locked(_v: int) -> np.ndarray:
    return mix(
        beep(U + 'maximize_007.ogg', 0, 0, 0.82, 0.07),
        beep(U + 'maximize_007.ogg', 0, 0.09, 0.82, 0.07),
        beep(U + 'maximize_007.ogg', 0, 0.18, 1.1, 0.12),
    )


def alarm(_v: int) -> np.ndarray:
    return mix(
        beep(U + 'question_002.ogg', 0, 0, 0.9, 0.24),
        beep(U + 'question_002.ogg', 0, 0.26, 0.68, 0.26),
    )


# Flight -------------------------------------------------------------------------------------


def boost(_v: int) -> np.ndarray:
    return drive(
        mix(
            take(C + 'Wind_Spell_Impact_5_s07.flac', 0, hit=True, rate=0.85, fade=0.9),
            take(Z + 'sfx_18b.ogg', -3, rate=0.85),
            take(K + 'thrusterFire_003.ogg', -1, start=0.4, length=1.6, rate=0.9, fade=0.7),
            take(F + 'cannon_02.ogg', -4, rate=0.55, low=1800, fade=0.35),
            sub(1.4, 52, 78, 0.3, 0.45, 1),
        ),
        1.9,
    )


def dodge(v: int) -> np.ndarray:
    return mix(
        take(Z + pick(v, 'sfx_01a.ogg', 'sfx_01b.ogg', 'sfx_01c.ogg'), 0, rate=0.85, low=6500),
        take(Z + pick(v, 'sfx_15a.ogg', 'sfx_15b.ogg', 'sfx_15c.ogg'), -3, rate=0.8),
        sub(0.4, 90, 55, 0.1, 0.12, -6),
    )


def warp(_v: int) -> np.ndarray:
    rise = take(S + 'teleport_02.ogg', 0, rate=0.52, length=1.0)
    n = int(2.1 * 44100)
    t = np.arange(n) / n
    rush = filtered(noise(2.1, 'rush'), 5200, 300) * t**3 * 0.12
    hum = take(K + 'spaceEngineLow_001.ogg', 0, length=4.2, rate=2.0)[1][:n]
    hum = bend(np.concatenate([hum, hum]), 0.6, 1.9)[:n]
    hum = hum * np.linspace(0, 1, len(hum)) ** 2
    return space(
        drive(
            mix(
                rise,
                (0, rush),
                (0, hum),
                take(Z + 'sfx_16a.ogg', -5, rate=1.05, at=0.0),
                take(C + 'Lightning_Spell_Impact_1_s06.flac', 2, at=2.08, hit=True, rate=0.8, fade=1.3),
                take(F + 'cannon_02.ogg', -1, at=2.08, rate=0.6, fade=0.4),
                take(Z + 'sfx_01b.ogg', -5, at=2.1, rate=0.6),
                (2.08, sub(1.4, 100, 28, 0.15, 0.4, 3)[1]),
            ),
            2.0,
        ),
        2.2,
        0.35,
    )


# Systems of the ship ----------------------------------------------------------------------------


def shield_down(_v: int) -> np.ndarray:
    _, fall = take(K + 'forceField_001.ogg', 0, rate=1.6)
    return drive(
        mix(
            (0, bend(fall, 1.3, 0.35)),
            take(C + 'ZapLauncher_01_s01.flac', -1, rate=0.7),
            take(Z + 'sfx_15b.ogg', -3, rate=0.6),
            take(S + 'weird_02.ogg', -5, rate=0.85, fade=0.3),
            take(B + 'bfh1_glass_falling_02.ogg', -12, at=0.05, rate=0.8),
            sub(0.9, 160, 45, 0.18, 0.25, -3),
        ),
        1.7,
    )


def shield_up(_v: int) -> np.ndarray:
    _, rise = take(K + 'forceField_002.ogg', 0, rate=1.0, reverse=True)
    return mix(
        (0, bend(rise, 0.8, 1.7)),
        take(Z + 'sfx_08a.ogg', -4, rate=0.9, at=0.05),
        take(U + 'confirmation_001.ogg', -12, at=0.45, rate=0.9),
    )


def overheat(_v: int) -> np.ndarray:
    return mix(
        take(S + 'misc_09.ogg', 0, rate=0.8, fade=0.6),
        take(S + 'misc_10.ogg', -7, rate=0.7),
        beep(U + 'error_006.ogg', 2, 0, 1.2, 0.2),
        beep(U + 'error_006.ogg', 2, 0.18, 0.95, 0.25),
    )


def pickup(v: int) -> np.ndarray:
    rate = (0.84, 0.94, 1.05)[v % 3]
    return mix(
        take(U + 'confirmation_002.ogg', 0, rate=rate * 0.62),
        take(M + pick(v, 'metal_hit_02.ogg', 'metal_hit_05.ogg', 'metal_hit_01.ogg'), -13, rate=1.1),
    )


def core(_v: int) -> np.ndarray:
    layers = []
    for i, step in enumerate((0, 4, 7, 12, 16)):
        layers.append(take(U + 'question_004.ogg', -i, at=i * 0.09, rate=2 ** (step / 12), fade=0.35))
        layers.append(
            take(U + 'confirmation_001.ogg', -8 - i, at=i * 0.09, rate=1.48 * 2 ** (step / 12), fade=0.3)
        )
    return space(mix(*layers), 1.6, 0.45, 5000)


def repair_step(v: int) -> np.ndarray:
    return mix(
        take(M + pick(v, 'tools_05.ogg', 'tools_08.ogg', 'tools_10.ogg'), 0, rate=0.9),
        take(S + pick(v, 'terminal_02.ogg', 'terminal_04.ogg', 'terminal_03.ogg'), -6, at=0.1),
        take(U + 'confirmation_001.ogg', -6, at=0.26, rate=0.9 + 0.12 * v),
    )


def refuel(_v: int) -> np.ndarray:
    _, flow = take(K + 'thrusterFire_002.ogg', 0, start=0.5, length=1.9, rate=1.1, attack=0.3)
    flow = flow * np.minimum(1, np.linspace(len(flow) / 44100 / 0.35, 0, len(flow)))
    return mix(
        take(X + 'door_close_03.ogg', 0, rate=0.8),
        (0.15, flow),
        take('rd-loops/pump_02.ogg', -5, at=0.2, length=1.5, rate=0.9, attack=0.2),
        take(U + 'confirmation_001.ogg', -8, at=1.7),
    )


def docked(_v: int) -> np.ndarray:
    return space(
        mix(
            take(X + 'metal_08.ogg', 0, rate=0.6),
            take(M + 'metal_slam_01.ogg', -2, rate=0.72),
            take(S + 'misc_09.ogg', -7, at=0.3, rate=0.7, attack=0.1),
            take(M + 'lock_open_01.ogg', -8, at=0.42, rate=0.8),
            sub(0.8, 80, 45, 0.1, 0.2, -1),
        ),
        1.6,
        0.3,
    )


def emp(_v: int) -> np.ndarray:
    _, arc = take(K + 'forceField_003.ogg', 0, rate=1.2)
    return space(
        drive(
            mix(
                (0, bend(np.concatenate([arc, arc]), 2.2, 0.35)),
                take(S + 'weird_03.ogg', -2, rate=0.8),
                take(C + 'EMP_01_s01.flac', 1, rate=0.75),
                take(C + 'ElectricExplosion_s01.flac', -4, rate=0.85, fade=0.6),
                take(Z + 'sfx_01b.ogg', -5, at=0.05, rate=0.55),
                sub(1.7, 88, 27, 0.25, 0.5, 2),
            ),
            2.0,
        ),
        2.0,
        0.4,
    )


def ability(_v: int) -> np.ndarray:
    return drive(
        mix(
            take(S + 'teleport_01.ogg', 0, rate=0.9),
            take(Z + 'sfx_18b.ogg', -4, rate=1.4, at=0.08),
            take(Z + 'sfx_10a.ogg', -8, at=0.1, rate=0.8),
            sub(0.7, 130, 60, 0.12, 0.2, -2),
        ),
        1.6,
    )


def beam(_v: int) -> np.ndarray:
    return drive(
        mix(
            take(C + 'Laser_Beam_5_s09.flac', 0, hit=True, length=2.2, rate=1.0, fade=0.9),
            take(C + 'Laser_Rifle_1_s09.flac', -2, hit=True, rate=0.7, fade=0.7),
            take(F + 'cannon_04.ogg', -4, rate=0.7, fade=0.2),
            sub(1.4, 110, 48, 0.1, 0.45, 0),
        ),
        2.0,
    )


# Interface ------------------------------------------------------------------------------------


def radio(_v: int) -> np.ndarray:
    return mix(
        take(S + 'terminal_01.ogg', -4, rate=0.75, length=0.12),
        take(Z + 'sfx_22a.ogg', 0, high=900, low=5000, fade=0.08),
    )


def ui_hover(_v: int) -> np.ndarray:
    return take(U + 'select_001.ogg', 0, rate=1.1)[1]


def ui_click(_v: int) -> np.ndarray:
    return mix(take(U + 'select_002.ogg', 0), take(U + 'back_002.ogg', -4))


def ui_confirm(_v: int) -> np.ndarray:
    return mix(
        take(U + 'confirmation_001.ogg', 0),
        take(U + 'select_002.ogg', -5),
        take(U + 'confirmation_002.ogg', -9, at=0.05, rate=0.75),
    )


def ui_deny(_v: int) -> np.ndarray:
    return mix(take(U + 'error_006.ogg', 0), take(U + 'error_008.ogg', -4))


EFFECTS: dict[str, tuple[float, int, Recipe]] = {
    'pulseCannon': (-14, 3, pulse_cannon),
    'gatlingRail': (-14, 3, gatling_rail),
    'plasmaScatter': (-12, 3, plasma_scatter),
    'riftLance': (-11, 2, rift_lance),
    'alienBolt': (-16, 3, alien_bolt),
    'missileLaunch': (-13, 3, missile_launch),
    'explosionSmall': (-12, 3, explosion_small),
    'explosionMedium': (-11, 3, explosion_medium),
    'explosionLarge': (-10, 2, explosion_large),
    'explosionBoss': (-9.5, 1, explosion_boss),
    'hitMetal': (-17, 3, hit_metal),
    'hitDeflected': (-20, 3, hit_deflected),
    'hitShield': (-18, 3, hit_shield),
    'hitRock': (-17, 3, hit_rock),
    'hitCrystal': (-19, 3, hit_crystal),
    'playerHit': (-11, 3, player_hit),
    'partBroken': (-10, 1, part_broken),
    'crash': (-10, 3, crash),
    'scrape': (-17, 3, scrape),
    'warning': (-13, 1, warning),
    'warningLocked': (-13, 1, warning_locked),
    'lockTick': (-24, 1, lock_tick),
    'locked': (-18, 1, locked),
    'alarm': (-18, 1, alarm),
    'boost': (-12, 1, boost),
    'dodge': (-15, 3, dodge),
    'warp': (-10, 1, warp),
    'shieldDown': (-14, 1, shield_down),
    'shieldUp': (-18, 1, shield_up),
    'overheat': (-17, 1, overheat),
    'pickup': (-21, 3, pickup),
    'core': (-17, 1, core),
    'repairStep': (-18, 3, repair_step),
    'refuel': (-18, 1, refuel),
    'docked': (-14, 1, docked),
    'emp': (-11, 1, emp),
    'ability': (-14, 1, ability),
    'beam': (-11, 1, beam),
    'radio': (-25, 1, radio),
    'uiHover': (-31, 1, ui_hover),
    'uiClick': (-24, 1, ui_click),
    'uiConfirm': (-21, 1, ui_confirm),
    'uiDeny': (-22, 1, ui_deny),
}
