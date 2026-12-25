"""Recipes of the sounds that last: engines, weather, machines, and the breath of giants.

Those that surround the ship are stereo. Those with a place in the world are mono: the game puts
them where they belong. All of them are steady, because the game moves their volume and speed.
"""

from __future__ import annotations

from collections.abc import Callable

import numpy as np

from names import (
    A1, A2, BOILER, BREATH, DEEP, GRAVITY, HORROR, K, L, M, PORTAL, R, RUMBLE, SIREN, SPARK, TREE, VOLT, W,
    WHOOSH, WIND, WINCH, X, X2, Z,
)
from studio import RATE, bed as steady
from studio import crowd, drive, filtered, loudness, looped, mix, noise, ring, smooth_bass, speed, stereo
from studio import take, tremble


def bed(name: str, seconds: float, rate: float = 1, low: float | None = None,
        high: float | None = None, turn: bool = False) -> np.ndarray:
    """A recording made longer by looping it, at an equal loudness.

    turn: swaps the sides, so that two beds of the same recording sound wide together.
    """
    x = stereo(name)
    if rate != 1:
        x = np.stack([speed(x[:, 0], rate), speed(x[:, 1], rate)], axis=1)
    x = looped(x, min(0.6, len(x) / RATE * 0.25), 0.1)
    n = int(seconds * RATE)
    x = np.tile(x, (n // len(x) + 1, 1))[:n]
    x = filtered(x, low, high)
    return (x[:, ::-1] if turn else x) / (loudness(x) + 1e-9)


def wide(x: np.ndarray, seconds: float = 0.013) -> np.ndarray:
    """Delays the right side of a mono recording a little: it then surrounds the listener."""
    n = int(seconds * RATE)
    return np.stack([x[:, 0], np.roll(x[:, 1], n)], axis=1)


def gain(db: float) -> float:
    return 10 ** (db / 20)


def engine() -> np.ndarray:
    n = 9.4
    return wide(
        bed(K + 'spaceEngineLow_001.ogg', n, 0.8) * gain(0)
        + bed(K + 'spaceEngineLarge_002.ogg', n, 0.9, low=900) * gain(-5)
        + bed(K + 'engineCircular_001.ogg', n, 0.85, low=2600) * gain(-13)
    )


def boost_loop() -> np.ndarray:
    n = 7.4
    return wide(
        bed(K + 'thrusterFire_003.ogg', n, 0.9) * gain(0)
        + bed(K + 'spaceEngineLarge_004.ogg', n, 1.05, low=5000) * gain(-3)
        + bed(K + 'engineCircular_004.ogg', n, 1.0, high=700) * gain(-11),
        0.017,
    )


def storm() -> np.ndarray:
    n = 11.4
    t = np.arange(int(n * RATE)) / RATE
    swell = 0.75 + 0.25 * np.sin(2 * np.pi * t / 5.7)[:, None]
    hiss = np.stack([noise(n, 'left'), noise(n, 'right')], axis=1)
    hiss = filtered(hiss, 9000, 2800)
    return (
        bed(K + 'spaceEngineLarge_001.ogg', n, 0.7) * gain(0) * swell
        + wide(bed(K + 'thrusterFire_000.ogg', n, 0.6)) * gain(-1)
        + bed(Z + 'sfx_11c.ogg', n, 0.7, low=6000) * gain(-9) * (1.5 - swell)
        + hiss / loudness(hiss) * gain(-17) * swell
    )


def ambience() -> np.ndarray:
    n = 38.0
    return (
        bed(Z + 'sfx_19b.ogg', n, 1.0) * gain(0)
        + bed(Z + 'sfx_19a.ogg', n, 0.8, low=1200, turn=True) * gain(-4)
        + bed(L + 'ambient_01.ogg', n, 0.6) * gain(-7)
    )


# Around the ship ----------------------------------------------------------------------------------


def both(left: np.ndarray, right: np.ndarray) -> np.ndarray:
    n = min(len(left), len(right))
    return np.stack([left[:n], right[:n]], axis=1)


def scattered(seconds: float, seed: str, per_second: float, *layers: tuple[float, np.ndarray]) -> np.ndarray:
    """Short sounds thrown over a stretch of time, never two alike. Repeats without a seam."""
    n = int(seconds * RATE)
    out = np.zeros(n)
    dice = np.abs(noise(1, seed))
    for i in range(int(seconds * per_second)):
        level, x = layers[int(dice[4 * i] * 977) % len(layers)]
        x = speed(x, 0.8 + 0.4 * (dice[4 * i + 1] % 1)) * level * (0.4 + 0.6 * (dice[4 * i + 2] % 1))
        at = int((i + dice[4 * i + 3] % 1) / per_second * RATE) % n
        place = (at + np.arange(len(x))) % n
        np.add.at(out, place, x)
    return out


def level(x: np.ndarray, db: float) -> np.ndarray:
    return x / (loudness(x, 0.3) + 1e-9) * gain(db)


def player_laser() -> np.ndarray:
    n = 3.6
    return drive(
        steady(VOLT + 'shieldloop.wav', n, 0, rate=5.6)
        + steady(VOLT + 'snaploop.wav', n, -4, rate=1.3)
        + ring(steady(K + 'engineCircular_004.ogg', n, -1, rate=2.6, high=400), 310, 0.5),
        1.6,
    )


def jamming() -> np.ndarray:
    """The radar is blind: noise that comes in waves, with torn pieces of signal in it."""
    n = 7.0
    side = []
    for name in ('jam left', 'jam right'):
        hiss = filtered(noise(n, name), 6200, 1100)
        t = np.arange(len(hiss)) / RATE
        hiss = hiss * (0.55 + 0.45 * np.sin(2 * np.pi * t / 1.4 + len(name)) * np.sin(2 * np.pi * t / 0.5))
        _, tone = take(Z + 'sfx_10a.ogg', 0, rate=0.6)
        _, chirp = take(Z + 'sfx_20b.ogg', 0, rate=0.5)
        side.append(level(hiss, 0) + level(scattered(n, name, 3, (1, tone), (1, chirp)), -5)
                    + steady(VOLT + 'shieldloop.wav', n, -11, rate=2.4, high=150))
    return both(*side)


def stomach() -> np.ndarray:
    n = 9.0
    _, gulp = take(A1 + 'burble_01.ogg', 0, rate=0.45)
    _, drip = take(W + 'bubble_02.ogg', 0, rate=0.6)
    parts = []
    for name in ('stomach left', 'stomach right'):
        parts.append(
            steady(W + 'loop_bubbles_02.ogg', n, 0, rate=0.32 if 'left' in name else 0.36)
            + steady(W + 'loop_water_02.ogg', n, -5, rate=0.4, low=900)
            + level(scattered(n, name, 0.9, (1, gulp), (0.7, drip)), -4)
            + steady(DEEP + 'deep_rumble.ogg', n, -8, start=5, length=10)
        )
    return both(*parts)


def breathing() -> np.ndarray:
    n = 7.0
    return both(*(
        steady(WHOOSH + 'wind_woosh_loop.ogg', n, 0, rate=0.62 + 0.03 * i)
        + steady(BREATH + 'ghostbreath.flac', n, -4, rate=0.62, start=0.6, length=2.2, low=2200)
        + steady(K + 'thrusterFire_002.ogg', n, -7, rate=0.5, low=600)
        for i in range(2)
    ))


def spores() -> np.ndarray:
    """They fizz as they eat: like acid on a hull."""
    n = 6.0
    _, pop = take(W + 'bubble_01.ogg', 0, rate=1.6)
    return both(*(
        steady(W + 'loop_rain.ogg', n, 0, rate=0.8 + 0.05 * i, high=900)
        + steady(W + 'loop_bubbles_1.ogg', n, -3, rate=1.25 - 0.1 * i)
        + level(scattered(n, f'spores {i}', 5, (1, pop)), -5)
        for i in range(2)
    ))


def radiation() -> np.ndarray:
    n = 5.0
    _, tick = take(SPARK + 'spark.wav', 0, rate=1.6, length=0.04)
    return both(*(
        level(scattered(n, f'geiger {i}', 34, (1, tick)), 0)
        + steady(VOLT + 'snaploop.wav', n, -4, rate=0.85 + 0.1 * i)
        + steady(VOLT + 'shieldloop.wav', n, -5, rate=2.2, high=160)
        for i in range(2)
    ))


def cable() -> np.ndarray:
    """A steel rope under load."""
    n = 8.0
    _, groan = take(X + 'metal_12.ogg', 0, rate=0.32)
    _, creak = take(TREE + 'tree_creak.flac', 0, start=0.8, length=1.0, rate=0.7, high=250)
    return (
        steady(VOLT + 'shieldloop.wav', n, -6, rate=0.9, high=110)
        + level(scattered(n, 'cable', 0.9, (1, groan), (1, creak)), 1)
        + steady(K + 'spaceEngineLow_001.ogg', n, -5, rate=0.7)
    )


def wind() -> np.ndarray:
    n = 9.0
    t = np.arange(int(n * RATE)) / RATE
    sides = []
    for i in range(2):
        howl = steady(WIND + 'space-wind_0.mp3', n, 0, rate=0.8 + 0.06 * i, start=14.6, length=3.2)
        body = steady(WIND + 'space-wind_0.mp3', n, -2, rate=0.7, start=24.0 + i * 0.4, length=2.8)
        swell = 0.75 + 0.25 * np.sin(2 * np.pi * (t / 4.5 + 0.3 * i))
        sides.append(howl[: len(t)] * swell + body[: len(t)] + steady(WHOOSH + 'wind_woosh_loop.ogg', n, -3)[: len(t)])
    return both(*sides)


def crackle() -> np.ndarray:
    n = 5.0
    _, spark = take(SPARK + 'spark.wav', 0, rate=1.2)
    _, snap = take(SPARK + 'continuousspark.wav', 0, rate=0.9)
    return both(*(
        steady(VOLT + 'snaploop.wav', n, -2, rate=1.05 + 0.1 * i)
        + level(scattered(n, f'static {i}', 4, (1, spark), (0.8, snap)), 0)
        for i in range(2)
    ))


def falling() -> np.ndarray:
    """Down is somewhere, and everything goes there."""
    n = 8.0
    return both(*(
        steady(WIND + 'space-wind_0.mp3', n, 0, rate=0.6 + 0.05 * i, start=10.2, length=3.0)
        + steady(RUMBLE + 'rumble.ogg', n, -1, start=3, length=9, high=120)
        + steady(K + 'spaceEngineLow_001.ogg', n, -7, rate=0.6 + 0.02 * i)
        for i in range(2)
    ))


def collapse() -> np.ndarray:
    n = 11.0
    names = ('bfh1_metal_falling_01.ogg', 'bfh1_falling_04.ogg', 'bfh1_metal_falling_02.ogg')
    pieces = [(1.0, take('rd-break/' + name, 0, rate=0.5)[1]) for name in names]
    pieces.append((1.3, take(K + 'lowFrequency_explosion_000.ogg', 0, rate=0.6)[1]))
    pieces.append((1.0, take(X + 'metal_12.ogg', 0, rate=0.35)[1]))
    return both(*(
        steady(RUMBLE + 'rumble.ogg', n, 0, start=3, length=12)
        + steady(DEEP + 'deep_rumble.ogg', n, -5, start=20 + 9 * i, length=14)
        + level(scattered(n, f'collapse {i}', 1.6, *pieces), 1)
        for i in range(2)
    ))


def stream() -> np.ndarray:
    """Glowing sand at the speed of a bullet, from bow to stern."""
    n = 9.0
    _, grain = take('rd-break/bfh1_rock_falling_01.ogg', 0, rate=1.7, length=0.14, high=700)
    return both(*(
        steady(K + 'spaceEngineLarge_001.ogg', n, -4, rate=0.8 + 0.04 * i, high=90)
        + steady(WIND + 'space-wind_0.mp3', n, 0, rate=1.0 + 0.05 * i, start=28.2, length=3.0, high=300, low=5000)
        + steady(WIND + 'space-wind_0.mp3', n, 0, rate=0.9 + 0.05 * i, start=24.0, length=2.8, high=150)
        + level(scattered(n, f'grains {i}', 16, (1, grain)), -6)
        + steady(DEEP + 'deep_rumble.ogg', n, -7, start=30, length=12)
        for i in range(2)
    ))


def sling() -> np.ndarray:
    n = 5.0
    return both(*(
        steady(VOLT + 'turbo.wav', n, 0, start=1.0, length=4.4, rate=0.9 + 0.04 * i, low=6000)
        + steady(WHOOSH + 'wind_woosh_loop.ogg', n, 0, rate=1.5)
        for i in range(2)
    ))


def slow_time() -> np.ndarray:
    """Seconds that do not pass: something swells backwards, again and again."""
    n = 7.2
    _, morph = take(X2 + 'sfx100v2_misc_12.ogg', 0, rate=0.25, length=1.0, reverse=True)
    _, beat = take(A2 + 'stomp_01.ogg', 0, rate=0.55, reverse=True)
    out = []
    for i in range(2):
        pulse = np.zeros(int(n * RATE))
        for k in range(4):
            for x, db in ((morph, -3), (beat, 0)):
                place = (int((k * 1.8 + 0.12 * i) * RATE) + np.arange(len(x))) % len(pulse)
                np.add.at(pulse, place, x * gain(db))
        out.append(level(pulse, 0) + steady(HORROR + 'ambient_horror.ogg', n, -4, rate=0.5, start=12, length=5, low=900))
    return both(*out)


def well() -> np.ndarray:
    n = 9.0
    t = np.arange(int(n * RATE)) / RATE
    return both(*(
        steady(DEEP + 'underwater_or_space_engine_0.ogg', n, -2, rate=1.1, start=10 + 8 * i, length=13)[: len(t)]
        * (0.7 + 0.3 * np.sin(2 * np.pi * (t / 1.5 + 0.25 * i)))
        + steady(PORTAL + '2.mp3', n, 0, rate=0.42 + 0.01 * i, start=5.6, length=1.6, high=130)[: len(t)]
        + steady(HORROR + 'ambient_horror.ogg', n, -3, rate=0.62, start=2, length=6, high=120, low=900)[: len(t)]
        + steady(DEEP + 'deep_rumble.ogg', n, -5, start=40, length=11)[: len(t)]
        for i in range(2)
    ))


# At a place in the world --------------------------------------------------------------------------


def serpent() -> np.ndarray:
    """The links of the Leviathan grind over each other as it swims."""
    n = 8.0
    _, link = take(M + 'misc_07.ogg', 0, rate=0.5)
    _, scrape = take(M + 'misc_01.ogg', 0, rate=0.45)
    return (
        steady(WINCH + 'winch_-_Marker_7.wav', n, 0, rate=0.55)
        + level(scattered(n, 'links', 2.2, (1, link), (0.6, scrape)), -1)
        + steady(K + 'spaceEngineLow_001.ogg', n, -5, rate=0.8)
        + steady(WHOOSH + 'wind_woosh_loop.ogg', n, -5, rate=0.7)
    )


def magnet() -> np.ndarray:
    n = 5.0
    hum = steady(K + 'engineCircular_001.ogg', n, 0, rate=0.8, low=1800, high=90) + steady(VOLT + 'shieldloop.wav', n, 0, rate=1.0, high=110)
    t = np.arange(len(hum)) / RATE
    return drive(hum * (0.6 + 0.4 * np.sin(2 * np.pi * 7 * t)), 2.0)


def molten() -> np.ndarray:
    n = 7.0
    _, gulp = take(A1 + 'burble_01.ogg', 0, rate=0.4)
    return (
        steady(BOILER + 'generator_loop.ogg', n, 0, length=12, rate=0.8)
        + steady(W + 'loop_bubbles_02.ogg', n, -2, rate=0.4)
        + steady(R + 'spell_fire_04.ogg', n, -4, rate=0.6)
        + level(scattered(n, 'molten', 1.3, (1, gulp)), -3)
    )


def forge() -> np.ndarray:
    """A factory that walks: pistons, and a hammer somewhere deep inside."""
    n = 8.4
    _, hit = take(X + 'metal_08.ogg', 0, rate=0.55)
    _, hiss = take(X2 + 'sfx100v2_air_02.ogg', -4, rate=0.8)
    beat = np.zeros(int(n * RATE))
    for k in range(6):
        for x, at in ((hit, 0.0), (hiss, 0.5)):
            np.add.at(beat, (int((k * 1.4 + at) * RATE) + np.arange(len(x))) % len(beat), x)
    return (
        level(beat, 0)
        + steady(X2 + 'sfx100v2_loop_machine_01.ogg', n, -1, rate=0.9)
        + steady(BOILER + 'generator_loop.ogg', n, -2, start=4, length=11, rate=0.7)
    )


def heartbeat() -> np.ndarray:
    n = 6.0
    _, lub = take('rd-sfx100/slam_03.ogg', 0, rate=0.62, low=700, fade=0.16)
    _, dub = take('rd-sfx100/slam_03.ogg', -4, rate=0.78, low=900, fade=0.12)
    _, wet = take(W + 'slime_10.ogg', -9, rate=0.5, high=150)
    beat = np.zeros(int(n * RATE))
    for k in range(4):
        for x, at in ((lub, 0.0), (dub, 0.36), (wet, 0.02)):
            np.add.at(beat, (int((k * 1.5 + at) * RATE) + np.arange(len(x))) % len(beat), x)
    return drive(beat, 3.0)


def tone_of_glass(seconds: float, rate: float, db: float = 0) -> np.ndarray:
    return steady(X2 + 'sfx100v2_misc_12.ogg', seconds, db, rate=rate, start=0.25, length=0.75)


def light_beam() -> np.ndarray:
    n = 5.0
    return (
        tone_of_glass(n, 0.375)
        + tone_of_glass(n, 0.377, -1)
        + tone_of_glass(n, 0.75, -8)
        + steady(VOLT + 'shieldloop.wav', n, -8, rate=2.4, high=200)
    )


def warden_hum() -> np.ndarray:
    n = 9.0
    t = np.arange(int(n * RATE)) / RATE
    layers = ((0.25, 0, 3.0), (0.2515, 0, 4.5), (0.3765, -4, 2.25), (0.53, -8, 1.8))
    return sum(
        tone_of_glass(n, rate, db)[: len(t)] * (0.7 + 0.3 * np.sin(2 * np.pi * t / period)) for rate, db, period in layers
    )


def turbine() -> np.ndarray:
    n = 6.0
    wheel = steady(X2 + 'sfx100v2_loop_machine_02.ogg', n, 0, rate=0.9) + steady(K + 'engineCircular_004.ogg', n, -2, rate=0.8)
    t = np.arange(len(wheel)) / RATE
    return wheel * (0.65 + 0.35 * np.sin(2 * np.pi * 8 * t)) + steady(K + 'thrusterFire_002.ogg', n, -3, rate=0.8)


def mending() -> np.ndarray:
    """He welds himself together, piece by piece."""
    n = 6.0
    _, spark = take(SPARK + 'continuousspark.wav', 0, rate=0.7)
    _, tool = take(M + 'tools_10.ogg', 0, rate=0.7)
    _, plate = take(M + 'metal_sheet_03.ogg', 0, rate=0.6)
    return (
        level(scattered(n, 'weld', 7, (1, spark)), 0)
        + level(scattered(n, 'tools', 1.6, (1, tool), (1, plate)), -1)
        + steady(VOLT + 'snaploop.wav', n, -3, rate=0.7)
        + steady(BREATH + 'ghostbreath.flac', n, -7, rate=0.8, start=0.6, length=2.2)
    )


def tesla() -> np.ndarray:
    n = 5.0
    _, spark = take(SPARK + 'spark.wav', 0, rate=0.9)
    return (
        drive(steady(VOLT + 'shieldloop.wav', n, 0, rate=1.6, high=170) + steady(K + 'engineCircular_004.ogg', n, -5, rate=1.2, high=300), 1.8)
        + steady(VOLT + 'snaploop.wav', n, -4, rate=0.9)
        + level(scattered(n, 'tesla', 1.8, (1, spark)), -3)
    )


def portal() -> np.ndarray:
    n = 7.0
    t = np.arange(int(n * RATE)) / RATE
    ring_tone = steady(PORTAL + '1.mp3', n, 0, rate=0.6, start=5.2, length=1.2, high=150)
    under = steady(GRAVITY + 'gravity_inverter.ogg', n, -5, rate=0.5, start=0.15, length=0.3)
    return ring_tone[: len(t)] * (0.7 + 0.3 * np.sin(2 * np.pi * t / 1.75)) + under[: len(t)]


def anchor() -> np.ndarray:
    n = 6.0
    core = ring(steady(VOLT + 'shieldloop.wav', n, -3, rate=1.25, high=100), 13, 0.5)
    return core + ring(steady(X + 'metal_12.ogg', n, 0, rate=0.4, start=0.25, length=0.7, high=110), 6, 0.6) + steady(
        PORTAL + '3.mp3', n, -3, rate=0.45, start=3.4, length=1.4, high=150
    )


def weaver() -> np.ndarray:
    """Six legs on nothing at all, and the loom behind them."""
    n = 7.0
    _, step = take(A1 + 'bug_02.ogg', 0, rate=0.5)
    _, claw = take(A2 + 'bug_10.ogg', 0, rate=0.42)
    _, tap = take(M + 'metal_hit_01.ogg', 0, rate=0.55)
    return (
        level(scattered(n, 'legs', 3.4, (1, step), (0.9, claw), (0.5, tap)), 0)
        + tremble(steady(VOLT + 'shieldloop.wav', n, -2, rate=1.4), 11, 11, 0.6)
        + steady(A2 + 'monster_17.ogg', n, -9, rate=0.4, start=0.05, length=0.5)
    )


def dome() -> np.ndarray:
    n = 6.0
    t = np.arange(int(n * RATE)) / RATE
    field = steady(K + 'forceField_002.ogg', n, 0, rate=1.0, start=0.12, length=0.4, high=150)[: len(t)]
    return (
        field * (0.75 + 0.25 * np.sin(2 * np.pi * t / 1.2))
        + steady(VOLT + 'shieldloop.wav', n, -6, rate=3.0, high=200)[: len(t)]
        + steady(VOLT + 'snaploop.wav', n, -13, rate=1.2)[: len(t)]
    )


def siren() -> np.ndarray:
    """Somewhere in the fortress. It rises and falls every two seconds."""
    _, wail = take(SIREN + 'siren_0.mp3', 0, start=21.6, length=2.5, rate=0.62, low=1800, high=150)
    n = int(4.0 * RATE)
    wail = np.pad(wail, (0, max(0, n + int(0.6 * RATE) - len(wail))))
    far = mix((0, wail), (0.31, wail * 0.35), (0.57, wail * 0.2))
    out = np.zeros(2 * n)
    for k in range(2):
        np.add.at(out, (k * n + np.arange(len(far))) % (2 * n), far)
    return np.concatenate([out, out[: int(0.6 * RATE)]])


def cannon_load() -> np.ndarray:
    n = 5.0
    coil = steady(VOLT + 'charge.wav', n, 0, start=1.6, length=1.6, rate=1.7, high=160)
    t = np.arange(len(coil)) / RATE
    return drive(
        coil * (0.55 + 0.45 * np.sin(2 * np.pi * 9 * t)) + steady(VOLT + 'shieldloop.wav', n, -3, rate=1.3, high=120)[: len(coil)], 2.0
    ) + steady(X2 + 'sfx100v2_loop_machine_03.ogg', n, -3, rate=0.45)[: len(coil)]


def reactor() -> np.ndarray:
    n = 6.0
    t = np.arange(int(n * RATE)) / RATE
    return (
        steady(BOILER + 'generator_loop.ogg', n, 0, start=8, length=10, high=80)[: len(t)]
        + steady(K + 'engineCircular_001.ogg', n, 0, rate=1.1, high=110)[: len(t)] * (0.6 + 0.4 * np.sin(2 * np.pi * 2 * t))
        + steady(VOLT + 'shieldloop.wav', n, -6, rate=2.0, high=150)[: len(t)]
    )


def corona() -> np.ndarray:
    """The light of Eclipse: a choir that never draws breath, over a star that burns."""
    n = 13.0
    choir = steady(HORROR + 'ambient_horror.ogg', n, 0, rate=0.8, start=1.5, length=14, high=110)
    return crowd(choir, 1, 0.749)[: int(12.4 * RATE)] + (
        steady(K + 'thrusterFire_000.ogg', n, -4, rate=0.7, high=90) + steady(DEEP + 'deep_rumble.ogg', n, -6, start=50, length=15)
    )[: int(12.4 * RATE)]


def hulk() -> np.ndarray:
    """What is left of her: a mountain of steel that bends, and something that still sings."""
    n = 12.0
    _, groan = take(X + 'metal_12.ogg', 0, rate=0.26)
    _, creak = take(TREE + 'tree_creak.flac', 0, start=2.4, length=2.4, rate=0.45, high=120)
    _, cry = take(A2 + 'roar_05.ogg', -2, rate=0.3)
    return (
        level(scattered(n, 'hulk', 0.7, (1, groan), (0.9, creak), (0.8, cry)), 0)
        + steady(HORROR + 'ambient_horror.ogg', n, -3, rate=0.6, start=12, length=7)
        + steady(DEEP + 'deep_rumble.ogg', n, -7, start=60, length=14)
    )


# The bed of every mission is heard all the time and keeps the better quality.
NEAR = {'engine', 'boostLoop', 'storm', 'ambience'}
# name -> (loudness in dB, overlap of end and start in seconds, recipe)
LOOPS: dict[str, tuple[float, float, Callable[[], np.ndarray]]] = {
    'engine': (-16, 0.8, engine),
    'boostLoop': (-15, 0.8, boost_loop),
    'storm': (-15, 1.2, storm),
    'ambience': (-22, 3.0, ambience),
    'playerLaser': (-17, 0.3, player_laser),
    'jamming': (-19, 0.6, jamming),
    'serpent': (-16, 0.8, serpent),
    'magnet': (-15, 0.5, magnet),
    'molten': (-15, 0.8, molten),
    'forge': (-16, 0.3, forge),
    'stomach': (-19, 0.8, stomach),
    'breathing': (-15, 0.8, breathing),
    'spores': (-18, 0.6, spores),
    'heartbeat': (-15, 0.1, heartbeat),
    'lightBeam': (-18, 0.5, light_beam),
    'wardenHum': (-17, 1.0, warden_hum),
    'radiation': (-16, 0.4, radiation),
    'turbine': (-16, 0.5, turbine),
    'cable': (-18, 0.6, cable),
    'mending': (-16, 0.4, mending),
    'wind': (-15, 1.0, wind),
    'crackle': (-18, 0.4, crackle),
    'tesla': (-17, 0.4, tesla),
    'portal': (-17, 0.8, portal),
    'anchor': (-16, 0.6, anchor),
    'falling': (-15, 1.0, falling),
    'weaver': (-16, 0.5, weaver),
    'dome': (-17, 0.6, dome),
    'siren': (-18, 0.6, siren),
    'cannonLoad': (-15, 0.4, cannon_load),
    'reactor': (-16, 0.6, reactor),
    'collapse': (-14, 1.2, collapse),
    'stream': (-15, 1.0, stream),
    'sling': (-16, 0.5, sling),
    'slowTime': (-17, 0.3, slow_time),
    'well': (-15, 1.0, well),
    'corona': (-15, 1.5, corona),
    'hulk': (-15, 1.2, hulk),
}


def make(name: str) -> tuple[float, np.ndarray]:
    level_db, overlap, recipe = LOOPS[name]
    x = recipe()
    return level_db, looped(smooth_bass(x) if x.ndim == 2 else filtered(x, None, 24), overlap, 0.25)
