"""More instruments of the trailer: pulses, strings, a choir, small dark signals, and the explosion of the last boss.

Like `trailer_sounds`, everything is tuned to the key of the music.
"""

from __future__ import annotations

from functools import lru_cache

import numpy as np
from scipy.signal import butter, sosfilt

import studio
from names import A2, B, C, F, RAIN, RUMBLE, SWOSH, U, X, pick
from studio import RATE, crowd, drive, edges, filtered, mix, noise, take
from trailer_plan import decibels, hall, settled, sweep, unit
from trailer_sounds import brass, crash, ensemble, fade, low, saw, snap, stereo_noise, together


# Pulses -------------------------------------------------------------------------------------


def pulse(root: float, bright: float, seconds: float = 0.42) -> np.ndarray:
    """One beat of a dark engine: two saws under a filter that shuts at once. bright: Hz at which it opens."""
    n = int(seconds * RATE)
    t = np.arange(n) / RATE
    steady = np.full(n, root)
    body = np.stack([saw(steady * 2.004, 0.1) + saw(steady, 0.4), saw(steady * 1.996, 0.6) + saw(steady, 0.4)], axis=1)
    body = sweep(body, (0, bright), (seconds * 0.35, max(110, bright * 0.35)), (seconds, 90))
    body = np.tanh(body * 1.4) * (np.minimum(1, t / 0.004) * np.exp(-t / (seconds * 0.3)))[:, None]
    return edges(unit(body) + 0.5 * low(root * 2.2, root, 0.02, seconds * 0.35, seconds)[:, None], 0.001, 0.05)


@lru_cache(maxsize=None)
def pluck(note: float, bright: float, v: int) -> np.ndarray:
    """Short bowed stroke for running sixteenths, thrown from side to side."""
    n = int(0.2 * RATE)
    t = np.arange(n) / RATE
    x = sum(saw(np.full(n, note * detune), 0.3 * i + 0.1 * v) for i, detune in enumerate((0.996, 1, 1.004, 2.003)))
    x = x + 0.5 * filtered(noise(0.2, f'bow{v % 4}'), 6000, 900) * np.exp(-t / 0.02)
    x = filtered(x, bright, 140) * np.minimum(1, t / 0.005) * np.exp(-t / 0.055)
    side = 0.55 * (-1) ** v
    return unit(np.stack([x * (1 - side), x * (1 + side)], axis=1))


@lru_cache(maxsize=None)
def kick(root: float, v: int) -> np.ndarray:
    """What one feels in the stomach on every beat."""
    return low(root * 4.5, root, 0.03, 0.2, 0.75, 2.2)[:, None] * 1.1 + np.pad(snap(v), (0, int(0.75 * RATE) - len(snap(v))))[:, None] * 0.9


def stab(root: float, v: int, bright: float = 4200) -> np.ndarray:
    """A braam that has no time: brass for one cut."""
    x = brass(root, 0.62, open_=bright, seed=f'stab{v % 4}')
    return hall(unit(x) + 0.6 * low(root * 1.5, root, 0.04, 0.2, 0.62)[:, None], 1.6, 0.35, 2200, f'stab{v % 2}')


# Strings and voices -------------------------------------------------------------------------


def strings(notes: tuple[float, ...], seconds: float, start: float, end: float, shake: float = 0) -> np.ndarray:
    """Bowed strings that swell. start, end: cut-off in Hz. shake: strokes per second, 0 for a long bow."""
    x = ensemble(notes, seconds, cents=17, voices=7, seed=f'strings{notes[0]:.0f}')
    x = sweep(filtered(x, None, 170), (0, start), (seconds, end))
    t = np.arange(len(x)) / RATE
    if shake:
        x = x * (1 - 0.5 * (0.5 + 0.5 * np.cos(2 * np.pi * shake * t)) ** 2)[:, None]
    return hall(edges(unit(x), 0.06, 0.05), 2.2, 0.35, 4200, 'strings')


def choir(notes: tuple[float, ...], seconds: float, rise: float) -> np.ndarray:
    """Many voices on an open 'ah', far away: saws through the resonances of a throat."""
    x = ensemble(notes, seconds, cents=22, voices=7, seed='choir')
    out = np.zeros_like(x)
    for centre, width, level in ((620, 130, 1), (1080, 170, 0.6), (2650, 300, 0.16), (330, 90, 0.7)):
        sos = butter(2, (centre - width, centre + width), 'band', fs=RATE, output='sos')
        out += sosfilt(sos, x, axis=0) * level
    out += 0.02 * filtered(stereo_noise(seconds, 'breath'), 5000, 1200)
    t = np.arange(len(out)) / RATE
    out = unit(out) * (np.minimum(1, t / rise) ** 1.5 * np.minimum(1, (seconds - t) / (seconds * 0.4)))[:, None]
    return hall(out, 5.0, 1.1, 2600, 'choir')


def ears(root: float, seconds: float) -> np.ndarray:
    """Ringing in the ears after a hit that was too close."""
    t = np.arange(int(seconds * RATE)) / RATE
    sides = [sum(level * np.sin(2 * np.pi * root * factor * detune * t) for factor, level in ((64, 1), (96.3, 0.35)))
             for detune in (0.9993, 1.0007)]
    x = np.stack(sides, axis=1) * (np.minimum(1, t / 0.08) * np.exp(-t / (seconds / 3)))[:, None]
    return edges(x, 0.01, seconds * 0.3)


# Signals ------------------------------------------------------------------------------------


def verdict(note: float) -> np.ndarray:
    """The ship reports a part that is gone: one dark tone behind glass."""
    t = np.arange(int(1.5 * RATE)) / RATE
    x = np.sin(2 * np.pi * note * t + 1.6 * np.exp(-t / 0.05) * np.sin(2 * np.pi * note * 2.01 * t))
    x = (x + 0.4 * np.sin(2 * np.pi * note * 1.5 * t)) * np.exp(-t / 0.32) * np.minimum(1, t / 0.003)
    tick = take(U + 'tick_002.ogg', -8, rate=0.6)[1]
    return hall(mix((0, edges(x, 0.002, 0.2)), (0, tick)), 3.0, 0.5, 2400, 'verdict')


def landing(root: float) -> np.ndarray:
    """A line of text that is set down, softly."""
    felt = take(C + 'impact_punch_medium_002_s02.flac', -4, rate=0.5, low=900, fade=0.12)[1]
    tick = take(U + 'tick_002.ogg', -10, rate=0.7)[1]
    return hall(mix((0, felt), (0, tick), (0, low(root * 2, root, 0.05, 0.25, 1.0) * 0.8)), 3.5, 0.6, 1400, 'landing')


def inhale(seconds: float) -> np.ndarray:
    """Barely a breath."""
    t = np.arange(int(seconds * RATE)) / RATE / seconds
    air = sweep(stereo_noise(seconds, 'inhale'), (0, 700), (seconds, 3800))
    return edges(unit(filtered(air, None, 350) * (t**1.8)[:, None]), 0.02, 0.006)


def gulp(seconds: float, v: int) -> np.ndarray:
    """A piece of light that is pulled in: a far boom played backwards."""
    boom = take(F + pick(v, 'cannon_01.ogg', 'cannon_03.ogg'), 0, rate=0.42, low=1600)[1]
    wind = take(SWOSH + 'qubodup-megaswosh2.wav', -5, rate=0.4)[1]
    x = mix((0, boom), (0, wind))[: int(seconds * RATE)]
    t = np.arange(len(x)) / RATE
    return hall(edges(unit(x * np.exp(-t / (seconds / 2.5)))[::-1], 0.05, 0.004), 2.0, 0.4, 1800, f'gulp{v % 2}')


# The explosion of the last boss -------------------------------------------------------------


def _wave(v: int, dark: float, weight: float) -> np.ndarray:
    """One roll of thunder of the same explosion, from another distance."""
    body = mix(
        take('joth/chunky_explosion.mp3', 0, rate=0.4 + 0.05 * (v % 3), low=dark),
        take(F + pick(v, 'cannon_05.ogg', 'cannon_01.ogg', 'cannon_03.ogg'), -1, rate=0.34, low=dark),
        take(RAIN + 'rain-thunder.ogg', -2, start=20.6 + 2.2 * (v % 3), length=7, rate=0.62, low=dark, attack=0.02),
    )
    x = hall(unit(drive(body, 2)), 5.0, 0.6, dark, f'wave{v}')
    return together((0, x), (0, low(95, 31, 0.35, 0.9, 3.2, 2) * weight))


def cataclysm(root: float, seconds: float, shock: float) -> np.ndarray:
    """The loudest and longest event of the film, in slow motion.

    A crack, a falling floor and a wall of fire. Then the same thunder comes back in waves, further away each time;
    at `shock` seconds the front of the blast passes the camera. It dies on its own in a very large dark room.
    """
    crack = drive(
        mix(
            take(F + 'cannon_05.ogg', 0, rate=0.7, fade=0.2),
            take(C + 'ElectricExplosion_s01.flac', -3, hit=True, rate=0.5, fade=0.6),
            take(C + 'impact_punch_heavy_000_s02.flac', 0, rate=0.45),
        ),
        3,
    )
    fire = drive(
        mix(
            take('joth/chunky_explosion.mp3', 1, rate=0.6),
            take('joth/chunky_explosion.mp3', 0, at=0.05, rate=0.33),
            take(C + 'Fire_Spell_Impact_1_s06.flac', -1, hit=True, rate=0.4, fade=2.4),
            take(C + 'Fire_Spell_Impact_5_s06.flac', -4, at=0.1, hit=True, rate=0.32, fade=2.4),
            take(F + 'cannon_01.ogg', 0, rate=0.3, fade=1.2),
        ),
        2.4,
    )
    rumble = np.stack([studio.bed(RUMBLE + 'rumble.ogg', seconds, 0, rate=rate, low=420) for rate in (0.62, 0.7)], axis=1)
    pressure = take(SWOSH + 'qubodup-megaswosh1.wav', 0, rate=0.34)[1]
    front = int(np.argmax(np.convolve(pressure**2, np.ones(2000), 'same')))
    early = max(0.0, shock - front / RATE)
    pan = np.linspace(-0.8, 0.8, len(pressure))
    pressure = np.stack([pressure * (1 - pan), pressure * (1 + pan)], axis=1)
    x = together(
        (0, 1.3 * unit(crack)[:, None] * np.ones(2)),
        (0, 1.2 * unit(filtered(hall(fire, 6.0, 0.6, 3400, 'cataclysm'), None, 40))),
        (0, 1.6 * crash(4)),
        (0, low(root * 3.2, 29, 0.5, 2.4, 7.5, 2.2) * 0.9),
        (0, rumble * 0.6),
        (0.62, 0.55 * _wave(0, 1500, 0.4)),
        (early, 0.7 * pressure),
        (shock, 1.0 * _wave(1, 2600, 0.9)),
        (shock, 1.0 * crash(3.4)),
        (shock + 1.35, 0.6 * _wave(2, 900, 0.7)),
        (shock + 2.9, 0.42 * _wave(3, 600, 0.5)),
        (shock + 4.4, 0.25 * _wave(4, 420, 0.3)),
    )
    x = unit(np.tanh(x / np.abs(x).max() * 3.6))
    x = np.pad(x, ((0, max(0, int(seconds * RATE) - len(x))), (0, 0)))[: int(seconds * RATE)]
    x = hall(x, 8.0, 0.55, 1500, 'space')[: int(seconds * RATE)]
    # Its loudness follows one long line down, with the waves as steps in it.
    x = settled(x, (0, 0), (0.5, -1.5), (1.0, -6), (shock - 0.2, -10), (shock, -1.5), (shock + 0.45, -4), (shock + 1.1, -10),
                (shock + 1.35, -9), (shock + 2.2, -15), (shock + 2.9, -16.5), (shock + 4.4, -25), (seconds * 0.9, -40),
                (seconds, -56), window=0.22)
    return edges(x, 0.0004, 0.6)


def debris(seconds: float) -> np.ndarray:
    """Splinters and sparks that drift by, fewer and fewer."""
    random = np.random.default_rng(12)
    names = [B + name for name in ('bfh1_metal_falling_02.ogg', 'bfh1_glass_falling_02.ogg', 'bfh1_glass_falling_03.ogg',
                                   'bfh1_rock_falling_01.ogg', 'bfh1_glass_falling_04.ogg', 'bfh1_rock_falling_08.ogg')]
    layers = []
    t = 0.35
    while t < seconds - 1.2:
        x = take(names[random.integers(len(names))], 0, rate=random.uniform(0.38, 0.75), high=250, low=5200, fade=0.9)[1]
        side = random.uniform(-0.85, 0.85)
        level = decibels(np.array(-2.2 * t))
        layers.append((t, np.stack([x * (1 - side), x * (1 + side)], axis=1) * level))
        t += random.uniform(0.18, 0.4) * (1 + t / 3)
    return hall(together(*layers), 4.0, 0.6, 3200, 'debris')


def swelling(x: np.ndarray, start: float, end: float) -> np.ndarray:
    """Grows steadily from `start` to `end` dB, whatever it is made of, and stops."""
    seconds = len(x) / RATE
    return edges(settled(x, (0, start), (seconds, end), window=0.3), 0.15, 0.02)


def distant(x: np.ndarray, dark: float, seconds: float = 5.0) -> np.ndarray:
    """The same sound from very far away: only its shadow and the room."""
    far = filtered(x, dark, 40, 3)
    return hall(unit(far), seconds, 1.1, dark * 1.4, 'distant')


def hum(root: float, seconds: float) -> np.ndarray:
    """One soft low tone that comes and goes."""
    t = np.arange(int(seconds * RATE)) / RATE
    x = sum(level * np.sin(2 * np.pi * root * factor * t + factor) for factor, level in ((1, 1), (2, 0.55), (3, 0.16), (4.01, 0.06)))
    x = x * np.sin(np.pi * np.clip(t / seconds, 0, 1)) ** 1.2
    return hall(x, 3.0, 0.4, 700, 'hum')


def groan(seconds: float) -> np.ndarray:
    """Tons of metal that shift in the dark."""
    x = mix(take(X + 'metal_12.ogg', 0, rate=0.22, low=700), take(A2 + 'monster_20.ogg', -7, rate=0.32, low=420))
    x = crowd(x[: int(seconds * RATE)], 1, 0.84)
    return hall(fade(x, (0, 0), (seconds * 0.3, 1), (seconds, 0)), 5.0, 1.0, 900, 'groan')
