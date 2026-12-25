"""Small sound studio: loads recordings, layers and shapes them, and writes MP3 files.

Everything is mono at 44.1 kHz unless a function says otherwise. Signals are numpy arrays.
"""

from __future__ import annotations

import hashlib
from functools import lru_cache
from pathlib import Path

import numpy as np
import soundfile as sf
from scipy.signal import butter, fftconvolve, resample_poly, sosfilt, sosfiltfilt

RATE = 44_100
SOURCES = Path(__file__).parent / 'sources'


# Loading ------------------------------------------------------------------------------------


@lru_cache(maxsize=None)
def _read(name: str) -> np.ndarray:
    data, rate = sf.read(str(SOURCES / name), always_2d=True)
    if rate != RATE:
        divisor = np.gcd(rate, RATE)
        data = resample_poly(data, RATE // divisor, rate // divisor, axis=0)
    return data


def stereo(name: str) -> np.ndarray:
    data = _read(name)
    return np.repeat(data, 2, axis=1) if data.shape[1] == 1 else data[:, :2].copy()


def take(
    name: str,
    level: float = 0,
    *,
    at: float = 0,
    rate: float = 1,
    low: float | None = None,
    high: float | None = None,
    start: float = 0,
    length: float | None = None,
    fade: float | None = None,
    attack: float = 0,
    reverse: bool = False,
    hit: bool = False,
) -> tuple[float, np.ndarray]:
    """One layer: a recording without its leading silence, at an equal loudness.

    level: dB. at: seconds of delay. rate: playback speed, so 0.5 is an octave down.
    low / high: cut-off of a low-pass / high-pass in Hz. start, length: part of the recording in
    seconds, after the leading silence. fade: seconds in which it falls to a third.
    hit: starts right at the strongest onset and leaves out everything that leads up to it.
    """
    x = _read(name).mean(axis=1)
    loud = np.nonzero(np.abs(x) > np.abs(x).max() * 0.02)[0]
    x = x[loud[0] :] if len(loud) else x
    if hit:
        x = x[onset(x) :]
    x = x[int(start * RATE) :]
    if length is not None:
        x = x[: int(length * RATE)]
    if rate != 1:
        x = speed(x, rate)
    if reverse:
        x = x[::-1]
    x = filtered(x, low, high)
    x = x / (loudness(x) + 1e-9)
    t = np.arange(len(x)) / RATE
    if fade is not None:
        x = x * np.exp(-t / fade)
    if attack > 0:
        x = x * np.minimum(1, t / attack)
    return at, edges(x) * 10 ** (level / 20)


def onset(x: np.ndarray) -> int:
    """Sample at which the loudest attack begins."""
    n = int(0.004 * RATE)
    y = filtered(x, None, 200)
    power = np.sqrt(np.add.reduceat(y**2, np.arange(0, len(y), n)) / n)
    before = np.convolve(np.pad(power, (12, 0), mode='edge'), np.ones(12) / 12, 'valid')[: len(power)]
    rise = np.convolve(power, np.ones(5) / 5, 'full')[4 : 4 + len(power)] - before
    return max(0, int(np.argmax(rise)) - 1) * n


# Shaping ------------------------------------------------------------------------------------


def speed(x: np.ndarray, rate: float) -> np.ndarray:
    n = max(2, int(len(x) / rate))
    # Without this filter fast playback folds its treble back as noise.
    if rate > 1.05:
        x = filtered(x, RATE * 0.45 / rate, None)
    return np.interp(np.linspace(0, len(x) - 1, n), np.arange(len(x)), x)


def filtered(x: np.ndarray, low: float | None, high: float | None, order: int = 2) -> np.ndarray:
    if low is not None and low < RATE * 0.47:
        x = sosfilt(butter(order, low, 'low', fs=RATE, output='sos'), x, axis=0)
    if high is not None:
        x = sosfilt(butter(order, high, 'high', fs=RATE, output='sos'), x, axis=0)
    return x


def edges(x: np.ndarray, start: float = 0.0008, end: float = 0.012) -> np.ndarray:
    """Fades the first and last moment, so that no layer clicks."""
    x = x.copy()
    a, b = min(len(x) // 2, int(start * RATE)), min(len(x) // 2, int(end * RATE))
    shape = (-1,) + (1,) * (x.ndim - 1)
    if a:
        x[:a] *= np.linspace(0, 1, a).reshape(shape)
    if b:
        x[-b:] *= np.linspace(1, 0, b).reshape(shape)
    return x


def loudness(x: np.ndarray, window: float = 0.08) -> float:
    """Loudest moment as the ear weighs it: little bass, a bit more treble."""
    y = filtered(x, None, 120, 1) + 0.6 * filtered(x, None, 1800, 1)
    if y.ndim == 2:
        y = np.sqrt((y**2).mean(axis=1))
    n = min(len(y), int(window * RATE))
    energy = np.cumsum(np.concatenate([[0], y**2]))
    # Always divided by the whole window: a short click is not as loud as a long tone.
    return float(np.sqrt((energy[n:] - energy[:-n]).max() / (window * RATE)))


def mix(*layers: tuple[float, np.ndarray]) -> np.ndarray:
    n = max(int(at * RATE) + len(x) for at, x in layers)
    out = np.zeros(n)
    for at, x in layers:
        i = int(at * RATE)
        out[i : i + len(x)] += x
    return out


def drive(x: np.ndarray, amount: float) -> np.ndarray:
    """Soft clipping at a level relative to the loudest sample: adds weight and grit."""
    peak = np.abs(x).max() + 1e-9
    return np.tanh(x / peak * amount) / np.tanh(amount) * peak


def ring(x: np.ndarray, frequency: float, depth: float = 0.7) -> np.ndarray:
    """Ring modulation. Makes a clean sound alien."""
    t = np.arange(len(x)) / RATE
    return x * (1 - depth + depth * np.sin(2 * np.pi * frequency * t))


def bend(x: np.ndarray, start: float, end: float) -> np.ndarray:
    """Playback speed that glides from `start` to `end`."""
    steps = np.geomspace(start, end, len(x))
    position = np.cumsum(steps)
    position = position[position < len(x) - 1]
    return np.interp(position, np.arange(len(x)), x)


def space(x: np.ndarray, seconds: float, wet: float, dark: float = 1800) -> np.ndarray:
    """Long dark tail of an explosion rolling away."""
    n = int(seconds * RATE)
    t = np.arange(n) / RATE
    tail = noise(seconds, 'space') * np.exp(-t / (seconds / 4.5)) * np.minimum(1, t / 0.02)
    tail = filtered(tail, dark, 60)
    rolled = fftconvolve(x, tail)
    rolled *= loudness(x) / (loudness(rolled) + 1e-9) * wet
    rolled[: len(x)] += x
    return rolled


def shaped(x: np.ndarray, *points: tuple[float, float]) -> np.ndarray:
    """Volume along straight lines between (seconds, volume) points."""
    t = np.arange(len(x)) / RATE
    return x * np.interp(t, [at for at, _ in points], [level for _, level in points])


def tremble(x: np.ndarray, start: float, end: float, depth: float = 0.6) -> np.ndarray:
    """Beats that get faster (or slower) from `start` to `end` per second."""
    beat = np.cumsum(np.geomspace(start, end, len(x))) / RATE
    return x * (1 - depth * (0.5 + 0.5 * np.cos(2 * np.pi * beat)))


def crowd(x: np.ndarray, *rates: float) -> np.ndarray:
    """The same sound at several speeds at once: one throat becomes a huge one, a tone a chord."""
    return mix(*((0, speed(x, rate)) for rate in rates)) / np.sqrt(len(rates))


def bed(name: str, seconds: float, level: float = 0, *, rate: float = 1, start: float = 0,
        length: float | None = None, low: float | None = None, high: float | None = None) -> np.ndarray:
    """A steady recording, or a piece of it, repeated until it is long enough. Mono."""
    _, x = take(name, 0, rate=rate, start=start, length=length)
    x = looped(x, min(0.5, len(x) / RATE * 0.25), 0.05)
    n = int(seconds * RATE)
    x = filtered(np.tile(x, n // len(x) + 1)[:n], low, high)
    return x / (loudness(x, 0.3) + 1e-9) * 10 ** (level / 20)


def hall(x: np.ndarray, seconds: float, wet: float, dark: float = 1800) -> np.ndarray:
    """`space` for long sounds: they are let go gently, so that the tail takes over unnoticed."""
    return space(edges(x, 0, min(0.45, len(x) / RATE * 0.22)), seconds, wet, dark)


# Synthetic layers: what a small recording cannot have ------------------------------------------


def noise(seconds: float, seed: str) -> np.ndarray:
    number = int.from_bytes(hashlib.sha256(seed.encode()).digest()[:8], 'little')
    return np.random.default_rng(number).standard_normal(int(seconds * RATE))


def sub(
    seconds: float, start: float, end: float, glide: float, decay: float, level: float = 0
) -> tuple[float, np.ndarray]:
    """The punch below 100 Hz that one feels more than hears."""
    t = np.arange(int(seconds * RATE)) / RATE
    frequency = end + (start - end) * np.exp(-t / glide)
    x = np.sin(2 * np.pi * np.cumsum(frequency) / RATE)
    x *= np.minimum(1, t / 0.003) * np.exp(-t / decay)
    return 0, edges(x) * 10 ** (level / 20) * 1.4


# Output -------------------------------------------------------------------------------------


def finish(x: np.ndarray, target: float) -> np.ndarray:
    """Sets the loudness (dB) and keeps the peaks below full scale without flattening them."""
    x = filtered(x, None, 24)
    limit = np.abs(x).max() * 10 ** (-54 / 20)
    x = x[: np.nonzero(np.abs(x) > limit)[0][-1] + 1]
    for _ in range(4):
        x = limited(x * 10 ** (target / 20) / (loudness(x) + 1e-9))
    return edges(x, 0.0004, min(0.06, len(x) / RATE * 0.25))


def limited(x: np.ndarray, ceiling: float = 0.89) -> np.ndarray:
    """Look-ahead limiter: turns down around peaks instead of cutting them off."""
    peaks = np.abs(x) if x.ndim == 1 else np.abs(x).max(axis=1)
    if peaks.max() <= ceiling:
        return x
    gain = np.minimum(1, ceiling / np.maximum(peaks, 1e-9))
    n = int(0.0015 * RATE)
    held = -_maximum(-gain, 2 * n + 1)
    kernel = np.hanning(2 * n + 1)
    smooth = np.convolve(np.pad(held, n, mode='edge'), kernel / kernel.sum(), 'valid')
    out = x * (smooth if x.ndim == 1 else smooth[:, None])
    return np.clip(out, -ceiling, ceiling)


def _maximum(x: np.ndarray, size: int) -> np.ndarray:
    from scipy.ndimage import maximum_filter1d

    return maximum_filter1d(x, size)


def looped(x: np.ndarray, overlap: float, reach: float = 0.0) -> np.ndarray:
    """Blends the end into the start, so that the signal repeats without a seam.

    reach: how many seconds earlier it may end, so that the waves of both sides fall together.
    Out of step they would cancel each other, and an engine would stumble at every repeat.
    """
    n = int(overlap * RATE)
    mono = x if x.ndim == 1 else x.mean(axis=1)
    end = len(x) - n
    first, r = mono[:n], int(reach * RATE)
    tail = mono[end - r :]
    match = fftconvolve(tail, first[::-1], 'valid')
    total = np.cumsum(np.concatenate([[0], tail**2]))
    power = total[n:] - total[:-n]
    likeness = match / np.sqrt(np.maximum(power, 1e-12) * ((first**2).sum() + 1e-12))
    best = int(np.argmax(likeness))
    end = end - r + best
    # Alike signals add up in amplitude, unlike ones in power.
    alike = float(np.clip(likeness[best], 0, 1))
    t = np.linspace(0, 1, n).reshape((-1,) + (1,) * (x.ndim - 1))
    scale = 1 / np.sqrt(t**2 + (1 - t) ** 2 + 2 * alike * t * (1 - t))
    out = x[:end].copy()
    out[:n] = (out[:n] * t + x[end : end + n] * (1 - t)) * scale
    return out


def write(path: Path, x: np.ndarray, quality: float) -> int:
    """quality: 0 (best) to 1 (smallest), as variable bit rate."""
    path.parent.mkdir(parents=True, exist_ok=True)
    sf.write(
        str(path),
        x.astype(np.float32),
        RATE,
        format='MP3',
        subtype='MPEG_LAYER_III',
        bitrate_mode='VARIABLE',
        compression_level=quality,
    )
    return path.stat().st_size


def smooth_bass(x: np.ndarray, below: float = 120) -> np.ndarray:
    """Puts the bass of a stereo loop into the middle, where it is felt on both sides."""
    sos = butter(2, below, 'low', fs=RATE, output='sos')
    bass = sosfiltfilt(sos, x, axis=0)
    return x - bass + bass.mean(axis=1, keepdims=True)


def loudness_of_music(x: np.ndarray) -> float:
    """Loudness over a whole track in dB, without its quiet passages (as in EBU R 128)."""
    y = filtered(x, None, 60, 1)
    y = y + 0.58 * filtered(y, None, 1700, 1)
    n = int(0.4 * RATE)
    blocks = np.add.reduceat((y**2).sum(axis=1), np.arange(0, len(y) - n, n)) / n
    level = 10 * np.log10(blocks + 1e-12) - 0.7
    level = level[level > -70]
    gate = 10 * np.log10(np.mean(10 ** (level / 10))) - 10
    return float(10 * np.log10(np.mean(10 ** (level[level > gate] / 10))))
