"""Effects of the trailer that the game does not have, layered from `sources/` like the game's own."""

from __future__ import annotations

import numpy as np

import studio
from names import B, C, F, K, M, S, STEAM, U, VOLT, WINCH, X, pick
from studio import RATE, bend, crowd, drive, edges, hall, mix, noise, ring, shaped, sub, take, tremble


def part_break(v: int) -> np.ndarray:
    """A gun or a limb is torn off: metal screams, something bursts, and the rest of it tumbles away."""
    scream = take(WINCH + 'winch_-_Marker_7.wav', 0, start=0.1 + 0.25 * v, length=0.9, rate=0.55 + 0.09 * (v % 3))[1]
    scream = shaped(bend(scream, 1.35, 0.6), (0, 0.2), (0.05, 1), (0.35, 0.7), (0.9, 0))
    plate = take(X + pick(v, 'metal_12.ogg', 'metal_07.ogg', 'metal_08.ogg'), -1, rate=0.42 + 0.05 * (v % 2), fade=0.7)[1]
    return hall(
        drive(
            mix(
                (0, scream),
                (0, plate),
                take(M + pick(v, 'metal_slam_01.ogg', 'metal_hit_05.ogg', 'metal_hit_01.ogg'), -1, rate=0.5),
                take(F + pick(v, 'cannon_03.ogg', 'cannon_05.ogg', 'cannon_01.ogg', 'cannon_04.ogg'), 0, at=0.03, rate=0.62, fade=0.3),
                take(C + pick(v, 'Fire_Spell_Impact_5_s06.flac', 'Fire_Spell_Impact_1_s06.flac'), -3, at=0.03, hit=True,
                     rate=0.7, fade=0.7),
                take(B + pick(v, 'bfh1_metal_falling_02.ogg', 'bfh1_glass_falling_02.ogg'), -8, at=0.22, rate=0.62),
                take(B + pick(v, 'bfh1_rock_falling_01.ogg', 'bfh1_metal_falling_02.ogg'), -12, at=0.45, rate=0.5),
                (0.03, sub(1.4, 120, 36, 0.1, 0.3, 1)[1]),
            ),
            2.2,
        ),
        1.6,
        0.28,
        2600,
    )


def engine_cough(_v: int) -> np.ndarray:
    """The last engine tries: three dry coughs, each longer, then it catches and burns."""
    fire = take(S + 'rocket_01.ogg', 0, start=0.25, length=2.2, rate=0.8)[1]

    def cough(seconds: float, rate: float) -> np.ndarray:
        x = studio.speed(fire, rate)[: int(seconds * RATE)]
        return edges(tremble(x, 31, 17, 0.9), 0.004, seconds * 0.6)

    click = take(M + 'lock_open_01.ogg', -7, rate=0.75)[1]
    burn = shaped(bend(fire, 0.55, 1.15), (0, 0), (0.06, 1), (0.5, 0.8), (1.9, 0))
    return hall(
        drive(
            mix(
                (0, click), (0.05, cough(0.13, 1.5) * 0.7), (0.24, click * 0.7), (0.29, cough(0.2, 1.3) * 0.85),
                (0.53, cough(0.16, 1.6) * 0.6),
                (0.72, burn * 1.3), take(F + 'cannon_01.ogg', -1, at=0.72, rate=0.55, low=2200, fade=0.3),
                take(VOLT + 'turbo.wav', -9, at=0.76, length=2.4, rate=0.7, attack=0.4, fade=1.1),
                (0.72, sub(1.6, 52, 74, 0.5, 0.6, 1)[1]),
            ),
            1.7,
        ),
        1.6,
        0.3,
        1800,
    )


def gun_charge(v: int) -> np.ndarray:
    """A weapon as large as a city drinks its fill: 2.9 seconds, louder and higher to the very end."""
    seconds = 2.9
    whine = studio.bed(VOLT + 'charge.wav', seconds * 1.8, 0, start=0.6, length=2.4)
    whine = bend(whine, 0.45, 1.7 + 0.1 * v)[: int(seconds * RATE)]
    core = crowd(studio.bed(K + 'forceField_001.ogg', seconds * 2, 0, rate=0.6), 1, 1.5, 0.75)
    core = bend(core, 0.5, 1.4)[: int(seconds * RATE)]
    crackle = studio.bed(VOLT + 'snaploop.wav', seconds, -4)
    n = min(len(whine), len(core), len(crackle))
    t = np.arange(n) / RATE / seconds
    return tremble(whine[:n], 5, 38, 0.55) * t**1.7 + core[:n] * t**1.3 * 0.9 + crackle[:n] * t**2.4


def scan(v: int) -> np.ndarray:
    """The hologram reads one part of the ship: a sweep of light, a dry signal."""
    n = int(0.34 * RATE)
    light = studio.filtered(noise(0.34, f'scan{v}'), 6500, 1800) * np.hanning(n) * 0.12
    return mix(
        (0, ring(light, 90 + 20 * v, 0.8)),
        take(U + pick(v, 'error_008.ogg', 'error_004.ogg', 'question_002.ogg'), -4, at=0.2, rate=0.55 - 0.05 * v, low=3000),
        take(U + 'tick_002.ogg', -9, at=0.2, rate=0.8),
    )


def ember_drift(v: int) -> np.ndarray:
    """Glowing pieces that go by without a sound of their own: a hiss, a crackle, far away."""
    seconds = 4.2
    hiss = take(STEAM + 'steam_hisses_-_Marker_1.wav', 0, rate=0.35, low=2600)[1]
    hiss = np.resize(studio.looped(hiss, 0.3, 0.02), int(seconds * RATE))
    sparks = studio.bed(VOLT + 'snaploop.wav', seconds, -9, rate=0.6 + 0.1 * v, low=5000)
    n = min(len(hiss), len(sparks))
    x = hiss[:n] * 0.5 + sparks[:n]
    return hall(shaped(x, (0, 0), (1.0, 1), (2.0, 0.6), (seconds, 0)), 2.0, 0.6, 2400)
