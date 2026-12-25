"""Recipes of the sounds that last: engine, afterburner, storm and the hum of space. Stereo."""

from __future__ import annotations

from collections.abc import Callable

import numpy as np

from studio import RATE, filtered, loudness, looped, noise, smooth_bass, speed, stereo

K = 'kenney-scifi/'
Z = 'rd-scifi60/'
L = 'rd-loops/'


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


# name -> (loudness in dB, overlap of end and start in seconds, recipe)
LOOPS: dict[str, tuple[float, float, Callable[[], np.ndarray]]] = {
    'engine': (-16, 0.8, engine),
    'boostLoop': (-15, 0.8, boost_loop),
    'storm': (-15, 1.2, storm),
    'ambience': (-22, 3.0, ambience),
}


def make(name: str) -> tuple[float, np.ndarray]:
    level, overlap, recipe = LOOPS[name]
    return level, looped(smooth_bass(recipe()), overlap, 0.25)
