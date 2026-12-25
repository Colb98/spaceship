"""Instruments of the trailer's sound design: braams, drums, risers, the big explosion, the last shimmer.

Recordings from `sources/` carry the character, synthetic layers the tuned bass and the size. Every function
returns a mono or stereo array, tuned to the key of the music.
"""

from __future__ import annotations

from collections.abc import Callable

import numpy as np

import studio
from names import A1, A2, B, BREATH, C, F, HORN, ICE, M, PORTA, RAIN, SPARK, SPLAT, SWOSH, W, X, pick
from studio import RATE, bend, crowd, drive, edges, filtered, mix, noise, take, tremble
from trailer_plan import hall, sweep, unit

# The horn recording is a clean overtone series on this frequency.
HORN_PITCH = 38.24
MEGA, SWISH, SLOW = (SWOSH + name for name in (
    'qubodup-megaswosh1.wav', '60009__qubodup__swosh_22.flac', 'qubodup-slomo1.wav'))


# Building blocks ----------------------------------------------------------------------------


def saw(frequency: np.ndarray, phase: float) -> np.ndarray:
    """Sawtooth with its corner rounded off, so that it does not alias."""
    step = frequency / RATE
    p = (np.cumsum(step) + phase) % 1
    y = 2 * p - 1
    after, before = p < step, p > 1 - step
    a, b = p[after] / step[after], (p[before] - 1) / step[before]
    y[after] -= 2 * a - a * a - 1
    y[before] -= b * b + 2 * b + 1
    return y


def ensemble(notes: tuple[float, ...], seconds: float, *, cents: float = 13, voices: int = 5,
             glide: tuple[float, float] = (1, 1), seed: str = 'ensemble') -> np.ndarray:
    """Many detuned saws on each note, spread from left to right. glide: factors of the pitch at start and end."""
    n = int(seconds * RATE)
    random = np.random.default_rng(int.from_bytes(seed.encode()[:7], 'little'))
    path = np.geomspace(*glide, n)
    drift = np.arange(n) / RATE
    out = np.zeros((n, 2))
    for note in notes:
        for i in range(voices):
            spread = 0 if voices == 1 else i / (voices - 1) * 2 - 1
            wobble = 1 + 0.0012 * np.sin(2 * np.pi * (random.uniform(0.2, 0.6) * drift + random.random()))
            y = saw(note * 2 ** (spread * cents / 1200) * path * wobble, random.random())
            angle = (spread * 0.8 * (-1) ** i + 1) * np.pi / 4
            out += y[:, None] * np.array([np.cos(angle), np.sin(angle)])
    return out / np.sqrt(voices * len(notes))


def low(start: float, end: float, glide: float, decay: float, seconds: float, grit: float = 1.6) -> np.ndarray:
    """Falling bass. A little distortion makes it audible on small speakers."""
    x = studio.sub(seconds, start, end, glide, decay)[1]
    return np.tanh(x * grit) / np.tanh(grit)


def together(*layers: tuple[float, np.ndarray]) -> np.ndarray:
    """Mixes stereo or mono layers that start at (second, array)."""
    n = max(int(at * RATE) + len(x) for at, x in layers)
    out = np.zeros((n, 2))
    for at, x in layers:
        i = int(at * RATE)
        out[i : i + len(x)] += x if x.ndim == 2 else x[:, None]
    return out


def stereo_noise(seconds: float, seed: str) -> np.ndarray:
    return np.stack([noise(seconds, seed + side) for side in 'lr'], axis=1)


def gain(level: float) -> float:
    return 10 ** (level / 20)


def fade(x: np.ndarray, *points: tuple[float, float]) -> np.ndarray:
    """`studio.shaped` for stereo."""
    t = np.arange(len(x)) / RATE
    volume = np.interp(t, [at for at, _ in points], [value for _, value in points])
    return x * (volume if x.ndim == 1 else volume[:, None])


# Drums --------------------------------------------------------------------------------------


def snap(v: int) -> np.ndarray:
    """The first ten milliseconds of a hit: hard, bright and gone, so that it cuts through a full mix."""
    t = np.arange(int(0.12 * RATE)) / RATE
    burst = filtered(noise(0.12, f'snap{v % 3}'), 9500, 900) * (np.exp(-t / 0.004) + 0.22 * np.exp(-t / 0.022))
    punch = take(C + pick(v, 'impact_punch_medium_000_s02.flac', 'impact_punch_medium_002_s02.flac',
                          'impact_punch_medium_004_s02.flac'), 0, rate=0.95, high=250, fade=0.04)[1]
    return drive(mix((0, burst / np.abs(burst).max()), (0, punch / np.abs(punch).max())), 1.8)


def impact(root: float, v: int = 0, tail: float = 3.2) -> np.ndarray:
    """Trailer hit: a wall comes down. The low end is tuned to the chord."""
    body = drive(
        mix(
            take(F + pick(v, 'cannon_01.ogg', 'cannon_03.ogg', 'cannon_05.ogg'), 0, rate=0.5, low=3000, fade=0.35),
            take(A2 + 'stomp_01.ogg', 1, rate=0.55),
            take(X + pick(v, 'slam_02.ogg', 'slam_03.ogg'), -2, rate=0.5),
            take(C + pick(v, 'Earth_Spell_Impact_1_s07.flac', 'Earth_Spell_Impact_4_s07.flac',
                          'Earth_Spell_Impact_3_s07.flac'), -4, hit=True, rate=0.6, fade=0.7),
            take(C + pick(v, 'impact_punch_heavy_000_s02.flac', 'impact_punch_heavy_002_s02.flac',
                          'impact_punch_heavy_004_s02.flac'), -1, rate=0.62),
        ),
        2.4,
    )
    return together((0, hall(unit(body), tail, 0.42, 1900, f'impact{v}')), (0, low(root * 2.6, root, 0.07, 0.5, 2.4) * 0.8),
                    (0, snap(v) * 2.6))


def taiko(v: int, root: float) -> np.ndarray:
    """Big skin drum in a big room."""
    t = np.arange(int(0.25 * RATE)) / RATE
    skin = filtered(noise(0.25, f'skin{v % 4}'), 4200, 300) * (np.exp(-t / 0.02) + 0.6 * np.exp(-t / 0.003))
    body = drive(
        mix(
            take(C + pick(v, 'impact_punch_heavy_000_s02.flac', 'impact_punch_heavy_002_s02.flac',
                          'impact_punch_heavy_004_s02.flac'), 0, rate=0.55 + 0.03 * (v % 3), fade=0.16),
            take(A2 + 'stomp_01.ogg', -4, rate=0.85 + 0.05 * (v % 2), fade=0.2),
            (0, skin * 0.7),
        ),
        1.8,
    )
    return together((0, hall(unit(body), 1.3, 0.3, 1500, f'taiko{v % 3}')),
                    (0, low(root * 3.2, root * 1.5, 0.04, 0.14, 0.8) * 0.55), (0, snap(v) * 1.1))


def crash(seconds: float = 2.6) -> np.ndarray:
    """Cymbals and splinters over a hit."""
    t = np.arange(int(seconds * RATE)) / RATE
    metal = filtered(stereo_noise(seconds, 'crash'), 11_000, 2600)
    metal = unit(metal * (0.7 * np.exp(-t / 0.5) + 0.5 * np.exp(-t / 0.06))[:, None])
    glass = take(B + 'bfh1_glass_falling_03.ogg', -9, rate=0.7)[1]
    fire = take(C + 'Fire_Spell_Impact_1_s06.flac', -3, hit=True, rate=0.8, fade=0.7, high=300)[1]
    return together((0, metal), (0.02, glass), (0, fire))


def heartbeat() -> np.ndarray:
    beat = mix(
        (0, low(92, 44, 0.035, 0.085, 0.5)),
        (0.17, low(80, 41, 0.035, 0.11, 0.6) * 0.75),
        take(C + 'impact_punch_medium_002_s02.flac', -14, rate=0.42, low=260, fade=0.1),
    )
    return hall(beat, 1.6, 0.22, 420, 'heart')


# Air ----------------------------------------------------------------------------------------


def whoosh(v: int, seconds: float = 0.5) -> np.ndarray:
    """Passes from one side to the other. Its loudest moment is `seconds` after its start."""
    name, rate = pick(v, (MEGA, 0.5), (SWISH, 0.42), (MEGA, 0.62), (SWISH, 0.55))
    x = take(name, 0, rate=rate)[1]
    x = mix((0, x), take(C + pick(v, 'Wind_Spell_Impact_1_s07.flac', 'Wind_Spell_Impact_5_s07.flac'), -6,
                         rate=0.9, reverse=True, length=0.5))
    n = int(0.03 * RATE)
    peak = int(np.argmax(np.convolve(x**2, np.ones(n), 'same')))
    start = peak - int(seconds * RATE)
    x = x[start:] if start > 0 else np.concatenate([np.zeros(-start), x])
    x = unit(filtered(x, None, 260))
    side = np.clip(np.arange(len(x)) / (2 * seconds * RATE), 0, 1)
    side = side if v % 2 else 1 - side
    return np.stack([x * np.cos(side * np.pi / 2), x * np.sin(side * np.pi / 2)], axis=1)


def swell(seconds: float, seed: str = 'swell') -> np.ndarray:
    """Cymbal played backwards: grows into the moment at its very end."""
    t = np.arange(int(seconds * RATE)) / RATE - seconds
    metal = filtered(stereo_noise(seconds, seed), 9000, 1400) * np.exp(t / (seconds / 4.2))[:, None]
    fire = take(C + 'Fire_Spell_Impact_5_s06.flac', -3, hit=True, rate=0.6, reverse=True)[1][-len(t) :]
    glass = take(ICE + 'LedasLuzta33.ogg', -9, rate=0.5, reverse=True)[1][-len(t) :]
    return together((0, unit(metal)), (seconds - len(fire) / RATE, fire), (seconds - len(glass) / RATE, glass))


def riser(root: float, seconds: float, octaves: float = 1, pulse: tuple[float, float] = (4, 16)) -> np.ndarray:
    """Climbs to its end: strings that slide up, a storm that opens, a tremor that gets faster."""
    t = np.arange(int(seconds * RATE)) / RATE / seconds
    strings = ensemble((root * 2, root * 3, root * 4), seconds, cents=18, glide=(1, 2**octaves), seed='riser')
    strings = sweep(strings, (0, 300), (seconds * 0.6, 1300), (seconds, 6500))
    shake = 1 - 0.55 * (0.5 + 0.5 * np.cos(2 * np.pi * np.cumsum(np.geomspace(*pulse, len(t))) / RATE))
    wind = stereo_noise(seconds, 'riser')
    wind = sweep(wind, (0, 400), (seconds, 9000)) - 0.75 * sweep(wind, (0, 150), (seconds, 2800))
    x = unit(strings * (shake * t**1.6)[:, None]) + 0.55 * unit(wind * (t**2.4)[:, None])
    return together((0, edges(x, 0.02, 0.004)), (0, gain(-3) * _last(swell(min(seconds, 2.4)), seconds)))


def _last(x: np.ndarray, seconds: float) -> np.ndarray:
    """Silence in front, so that it ends after `seconds`."""
    return np.concatenate([np.zeros((max(0, int(seconds * RATE) - len(x)), 2)), x])


def downfall(root: float, seconds: float) -> np.ndarray:
    """The energy drains away: everything slides down into the dark."""
    x = ensemble((root * 4, root * 6), seconds, cents=25, glide=(1, 0.25), seed='down')
    wind = stereo_noise(seconds, 'down')
    t = np.arange(len(x)) / RATE
    x = unit(sweep(x + 0.5 * wind, (0, 5000), (seconds * 0.5, 700), (seconds, 120)) * np.exp(-t / (seconds / 3))[:, None])
    return hall(x, 2.5, 0.4, 900, 'down')


def drone(root: float, seconds: float) -> np.ndarray:
    """Awe: a slow deep chord without a third, under a far shimmer."""
    base = sweep(ensemble((root, root * 1.5, root * 2, root * 3), seconds, cents=9, seed='drone'),
                 (0, 160), (seconds * 0.7, 420), (seconds, 900))
    t = np.arange(len(base)) / RATE
    air = shimmer(root, seconds)[: len(t)]
    return unit(base) + 0.16 * unit(air) * np.minimum(1, t / (seconds * 0.4))[:, None]


def shimmer(root: float, seconds: float, bright: float = 1) -> np.ndarray:
    """Glass bells far above: tonic, fifth and ninth, each trembling in its own time."""
    t = np.arange(int(seconds * RATE)) / RATE
    random = np.random.default_rng(7)
    out = np.zeros((len(t), 2))
    for i, factor in enumerate((8, 12, 16, 18, 24, 32, 36)):
        side = 0.5 + 0.42 * (-1) ** i
        slow, start = random.uniform(0.3, 1.1), random.random()
        for ear in range(2):
            detune = 1 + (0.0011 if ear else -0.0011)
            tremor = 0.6 + 0.4 * np.sin(2 * np.pi * (slow * t + start + ear * 0.2))
            y = np.sin(2 * np.pi * root * factor * detune * t + random.random() * 6) * tremor
            out[:, ear] += y * (side if ear else 1 - side) / (1 + i * 0.55 / bright)
    return hall(out, 3.0, 0.8, 6000, 'shimmer')


# Braams -------------------------------------------------------------------------------------


def brass(root: float, seconds: float, *, open_: float = 3200, seed: str = 'braam',
          glide: tuple[float, float] = (1, 1)) -> np.ndarray:
    """Wall of low brass: saws whose filter is torn open and closes again, overblown."""
    x = ensemble((root, root * 2, root * 3, root * 4), seconds, cents=15, voices=5, glide=glide, seed=seed)
    x = sweep(x, (0, 250), (0.05, open_), (0.3, open_ * 0.6), (seconds * 0.6, 700), (seconds, 220))
    x = np.tanh(x / np.abs(x).max() * 3.4)
    x = filtered(x, 5200, 38)
    return fade(x, (0, 0), (0.018, 1), (seconds * 0.2, 0.72), (seconds * 0.5, 0.38), (seconds * 0.75, 0.16), (seconds, 0))


def horn(root: float, seconds: float) -> np.ndarray:
    """The recorded ship's horn at the pitch of the chord, with its own octave."""
    x = take(HORN + 'theircoming_0.ogg', 0, rate=root / HORN_PITCH, low=3800, length=min(1.75, seconds * 1.6))[1]
    x = drive(crowd(x, 1, 2.003), 2.2)
    return edges(x[: int(seconds * RATE)], 0.004, seconds * 0.5)


def braam(root: float, seconds: float, *extra: tuple[float, np.ndarray], open_: float = 3200, seed: str = 'braam',
          wet: float = 0.4) -> np.ndarray:
    """root: between 34 and 70 Hz. extra: (second, sound) layers that give it a colour of its own."""
    x = together(
        (0, unit(brass(root, seconds, open_=open_, seed=seed))),
        (0, unit(horn(root, seconds)) * 0.75),
        (0, low(root * 1.5, root, 0.06, seconds * 0.4, seconds) * 0.55),
        *extra,
    )
    return hall(x, 2.2, wet, 1700, seed)


Colour = Callable[[float, float], np.ndarray]


def frozen(root: float, seconds: float) -> np.ndarray:
    """Ice splits under a long call from the deep."""
    call = bend(take(A2 + 'monster_20.ogg', 0, rate=0.5, high=90)[1], 1.25, 0.7)
    return braam(root, seconds, take(ICE + 'LedasLuzta33.ogg', -1, rate=0.62), (0.05, call * 0.7),
                 take(B + 'bfh1_glass_falling_02.ogg', -9, at=0.1, rate=0.75), seed='frozen')


def forged(root: float, seconds: float) -> np.ndarray:
    """A hammer on an anvil as large as a house."""
    anvil = mix(take(X + 'metal_12.ogg', 0, rate=0.42), take(M + 'metal_slam_01.ogg', -1, rate=0.45),
                take(M + 'metal_hit_05.ogg', -5, rate=0.4, fade=0.5))
    return braam(root, seconds, (0, unit(drive(anvil, 2.6))), open_=4200, seed='forged')


def crystal(root: float, seconds: float) -> np.ndarray:
    """A chord of glass over the brass."""
    t = np.arange(int(seconds * RATE)) / RATE
    glass = np.zeros((len(t), 2))
    for i, factor in enumerate((8, 12, 16.1, 21.3, 27.4, 32.2)):
        for ear in range(2):
            y = np.sin(2 * np.pi * root * factor * (1 + 0.0016 * (ear - 0.5)) * t + i + ear)
            glass[:, ear] += y * np.exp(-t * (1.6 + i * 0.9)) / (1 + 0.35 * i)
    return braam(root, seconds, (0, unit(glass) * 0.75), take(ICE + 'LedasLuzta4.ogg', -2, rate=0.8),
                 take(B + 'bfh1_glass_falling_04.ogg', -6, at=0.04, rate=0.9), open_=2400, seed='crystal', wet=0.55)


def torn(root: float, seconds: float) -> np.ndarray:
    """The pitch tears downwards, as if tape were stopped by hand."""
    x = brass(root, seconds, open_=3600, seed='torn', glide=(1.5, 1))
    t = np.arange(len(x)) / RATE
    x = x * (0.45 + 0.55 * np.sin(2 * np.pi * root * 1.41 * t))[:, None]
    gate = take(PORTA + 'porta.ogg', -4, rate=0.6)[1]
    return braam(root, seconds, (0, unit(x) * 0.9), (0, gate[: int(seconds * RATE)]),
                 take(C + 'Lightning_Spell_Impact_1_s06.flac', -3, hit=True, rate=0.55, fade=0.5), open_=1500,
                 seed='torn', wet=0.5)


def charged(root: float, seconds: float) -> np.ndarray:
    """Two hits for two bosses, left and right, full of electricity."""
    def side(ear: int, rate: float) -> np.ndarray:
        x = mix(take(C + pick(ear, 'Lightning_Spell_Impact_5_s06.flac', 'Lightning_Spell_Impact_3_s06.flac'), 0,
                     hit=True, rate=rate, fade=0.5), take(SPARK + 'spark.wav', -5, rate=rate),
                take(F + 'cannon_02.ogg', -3, rate=0.6, fade=0.25))
        x = drive(x, 2.4)
        return np.stack([x * (1 if ear == 0 else 0.25), x * (0.25 if ear == 0 else 1)], axis=1)

    body = brass(root * 2, seconds, open_=3600, seed='charged')
    t = np.arange(len(body)) / RATE
    body = body * (0.62 + 0.38 * np.sign(np.sin(2 * np.pi * 33 * t)))[:, None]
    return braam(root, seconds, (0, side(0, 0.8)), (seconds * 0.235, side(1, 0.9)), (0, unit(filtered(body, 5000, None)) * 0.6),
                 seed='charged')


def walled(root: float, seconds: float) -> np.ndarray:
    """A gate falls shut. The lowest and heaviest of them."""
    gate = mix(take(M + 'metal_slam_01.ogg', 0, rate=0.32), take(X + 'slam_03.ogg', 0, rate=0.38),
               take(X + 'metal_12.ogg', -4, at=0.02, rate=0.3, fade=0.9),
               take(B + 'bfh1_rock_falling_08.ogg', -7, at=0.12, rate=0.55))
    return braam(root, seconds, (0, unit(drive(gate, 2.8))), (0, unit(horn(root * 1.5, seconds)) * 0.45), open_=2600,
                 seed='walled')


def swarming(root: float, seconds: float) -> np.ndarray:
    """A thousand wings around one throat."""
    wings = take(A1 + 'bug_04.ogg', 0, rate=0.42)[1]
    wings = tremble(crowd(wings, 1, 1.26, 0.8), 22, 11, 0.7)[: int(seconds * RATE)]
    throat = take(A2 + 'monster_20.ogg', 0, rate=0.62, high=80)[1]
    return braam(root, seconds, (0, unit(edges(wings, 0.02, 0.2)) * 0.7), (0, unit(crowd(throat, 1, 0.74)) * 0.7),
                 take(W + 'slime_09.ogg', -6, rate=0.6), seed='swarming')


def rotten(root: float, seconds: float) -> np.ndarray:
    """Something wet and huge bursts open."""
    burst = mix(take(SPLAT + 'impactsplat05.mp3.flac', 0, rate=0.6), take(W + 'splash_04.ogg', -3, at=0.03, rate=0.6),
                take(W + 'slime_15.ogg', -5, at=0.12, rate=0.5))
    return braam(root, seconds, (0, unit(drive(burst, 2)) * 0.95), open_=2000, seed='rotten')


def undead(root: float, seconds: float) -> np.ndarray:
    """A dead ship breathes in: hollow, cold, torn."""
    breath = take(BREATH + 'ghostbreath.flac', 0, rate=0.7)[1]
    hollow = brass(root * 1.5, seconds, open_=1600, seed='undead')
    t = np.arange(len(hollow)) / RATE
    hollow = hollow * (0.5 + 0.5 * np.sin(2 * np.pi * root * 0.5 * t))[:, None]
    return braam(root, seconds, (0, unit(breath[: int(seconds * 1.4 * RATE)]) * 0.6), (0, unit(hollow) * 0.7),
                 take(X + 'metal_12.ogg', -5, rate=0.55, fade=0.4),
                 take(B + 'bfh1_metal_falling_02.ogg', -10, at=0.08, rate=0.8), open_=2200, seed='undead', wet=0.55)


def eclipsed(root: float, seconds: float) -> np.ndarray:
    """The last of them. A star goes dark: the widest chord, a falling floor and a beam through it."""
    t = np.arange(int(seconds * RATE)) / RATE
    choir = ensemble((root * 4, root * 6, root * 8, root * 12), seconds, cents=24, voices=7, seed='eclipsed')
    choir = sweep(choir, (0, 700), (0.12, 3800), (seconds, 900)) * np.exp(-t / (seconds * 0.6))[:, None]
    fall = low(root * 5, root, 0.3, seconds * 0.5, seconds, 2.4)
    return braam(root, seconds, (0, unit(choir) * 0.8), (0, unit(horn(root * 1.5, seconds)) * 0.5), (0, fall * 0.7),
                 take(C + 'Laser_Beam_5_s09.flac', -4, hit=True, length=1.5, rate=0.55, fade=0.5),
                 take(F + 'cannon_05.ogg', -2, rate=0.55, fade=0.3), open_=4600, seed='eclipsed', wet=0.55)


# The colour of each boss under the name that the timeline shows.
COLOURS: dict[str, Colour] = {
    'BROODMOTHER': swarming, 'LEVIATHAN': frozen, 'FORGE TITAN': forged, 'MYCELION': rotten, 'PRISM WARDEN': crystal,
    'REVENANT': undead, 'TEMPEST TWINS': charged, 'RIFTWEAVER': torn, 'BASTION': walled, 'ECLIPSE': eclipsed,
}


# The end ------------------------------------------------------------------------------------


def explosion(root: float, seconds: float, suck: float) -> np.ndarray:
    """The largest one: crack, fire, falling bass and debris. After `seconds` it is sucked away within `suck`."""
    crack = drive(
        mix(
            take(F + 'cannon_05.ogg', 0, rate=0.8, fade=0.12),
            take(C + 'ElectricExplosion_s01.flac', -2, hit=True, rate=0.6, fade=0.4),
            take(C + 'impact_punch_heavy_000_s02.flac', 0, rate=0.5),
        ),
        3,
    )
    fire = drive(
        mix(
            take('joth/chunky_explosion.mp3', 1, rate=0.62),
            take('joth/chunky_explosion.mp3', -2, at=0.04, rate=0.44, low=2500),
            take(C + 'Fire_Spell_Impact_1_s06.flac', -1, hit=True, rate=0.5, fade=1.6),
            take(RAIN + 'rain-thunder.ogg', -3, hit=True, length=4, rate=0.7, fade=1.6),
            take(F + 'cannon_01.ogg', 0, rate=0.38, fade=0.7),
        ),
        2.6,
    )
    debris = mix(take(B + 'bfh1_metal_falling_02.ogg', -10, at=0.18, rate=0.55),
                 take(B + 'bfh1_rock_falling_01.ogg', -9, at=0.1, rate=0.5))
    x = together((0, 1.2 * unit(crack)), (0, unit(filtered(hall(fire, 3.0, 0.5, 3600, 'blast'), None, 45))), (0.1, debris),
                 (0, 1.1 * crash()), (0, low(root * 3, root * 0.8, 0.22, 1.1, 3.0, 2.4) * 0.6))
    x = unit(np.tanh(x / np.abs(x).max() * 4))
    n = int((seconds + suck) * RATE)
    x = np.pad(x, ((0, max(0, n - len(x))), (0, 0)))[:n]
    return fade(sweep(x, (0, 18_000), (seconds, 9000), (seconds + suck, 120)), (0, 1), (seconds, 0.62),
                (seconds + suck * 0.5, 0.2), (seconds + suck, 0))


def pull(seconds: float) -> np.ndarray:
    """Air rushing back into the hole that the explosion left."""
    x = take(SLOW, 0, rate=0.8)[1][::-1]
    wind = sweep(stereo_noise(seconds, 'pull'), (0, 4000), (seconds, 200))
    t = np.arange(len(wind)) / RATE / seconds
    return together((0, unit(wind * (np.sin(np.pi * t) ** 1.5)[:, None])), (0, fade(x, (0, 0), (0.1, 0.6), (seconds, 0))[: len(wind)]))


def suction(root: float, seconds: float) -> np.ndarray:
    """Light falls into a point: air and pitch rush inwards, faster and faster, and end at once."""
    t = np.arange(int(seconds * RATE)) / RATE / seconds
    wind = sweep(stereo_noise(seconds, 'suction'), (0, 260), (seconds * 0.7, 1500), (seconds, 10_000))
    tone = ensemble((root * 8, root * 12), seconds, cents=30, glide=(0.5, 2), seed='suction')
    shake = 1 - 0.6 * (0.5 + 0.5 * np.cos(2 * np.pi * np.cumsum(np.geomspace(6, 34, len(t))) / RATE))
    x = unit(wind * (t**3)[:, None]) + 0.5 * unit(sweep(tone, (0, 500), (seconds, 7000)) * (shake * t**2)[:, None])
    # From both sides into the middle.
    side = np.stack([1 - 0.5 * t, 1 - 0.5 * t], axis=1)
    middle = x.mean(axis=1, keepdims=True)
    return edges(middle + (x - middle) * side * 1.6, 0.05, 0.004)


def ringing(root: float, seconds: float) -> np.ndarray:
    """What the ears do after a blast. Barely there."""
    t = np.arange(int(seconds * RATE)) / RATE
    x = np.sin(2 * np.pi * root * 48 * t) * np.exp(-t / (seconds / 2.5)) * np.minimum(1, t / 0.15)
    return edges(np.stack([x, np.roll(x, 9)], axis=1), 0.01, 0.2)


def logo(root: float, seconds: float) -> np.ndarray:
    """The last hit: the widest braam, an open chord over it and glass that rings on."""
    chord = ensemble((root * 2, root * 3, root * 4, root * 6, root * 9), seconds, cents=11, voices=7, seed='logo')
    chord = sweep(chord, (0, 500), (0.08, 5200), (0.8, 2600), (seconds * 0.7, 900), (seconds, 300))
    t = np.arange(len(chord)) / RATE
    chord = unit(chord * (np.minimum(1, t / 0.012) * np.exp(-t / (seconds / 2.6)))[:, None])
    glass = shimmer(root, seconds, 1.6)[: len(t)]
    glass = unit(glass * (np.minimum(1, t / 0.35) * np.exp(-t / (seconds / 1.5)))[:, None])
    ding = take('pwl/bell_ding2.wav', -10, rate=root * 8 / 331.1)[1]
    x = together((0, braam(root, min(seconds, 2.6), wet=0.6, seed='final')), (0, hall(chord, 3.5, 0.6, 3200, 'logo') * 0.75),
                 (0.05, glass * 0.5), (0, hall(ding, 3.5, 0.9, 6000, 'ding')))
    n = int(seconds * RATE)
    return edges(np.pad(x, ((0, max(0, n - len(x))), (0, 0)))[:n], 0, seconds * 0.35)
