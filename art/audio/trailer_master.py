"""Loudness, true peaks and the last limiter, as in ITU-R BS.1770-4. Stereo at 48 kHz."""

from __future__ import annotations

import numpy as np
from scipy.ndimage import maximum_filter1d
from scipy.signal import lfilter, resample_poly

from studio import RATE

OUT_RATE = 48_000


def to_output(x: np.ndarray) -> np.ndarray:
    return resample_poly(x, OUT_RATE // 300, RATE // 300, axis=0)


def _weighted(x: np.ndarray) -> np.ndarray:
    y = lfilter([1.53512485958697, -2.69169618940638, 1.19839281085285], [1, -1.69065929318241, 0.73248077421585], x, axis=0)
    return lfilter([1, -2, 1], [1, -1.99004745483398, 0.99007225036621], y, axis=0)


def loudness_over_time(x: np.ndarray, window: float, step: float = 0.1) -> tuple[np.ndarray, np.ndarray]:
    """Seconds (middle of each window) and LUFS. 0.4 s is 'momentary', 3 s 'short-term'."""
    power = np.cumsum(np.concatenate([[0], (_weighted(x) ** 2).sum(axis=1)]))
    n = int(window * OUT_RATE)
    starts = np.arange(0, max(1, len(x) - n), int(step * OUT_RATE))
    level = -0.691 + 10 * np.log10((power[np.minimum(starts + n, len(x))] - power[starts]) / n + 1e-12)
    return (starts + n / 2) / OUT_RATE, level


def integrated(x: np.ndarray) -> float:
    _, level = loudness_over_time(x, 0.4)
    level = level[level > -70]
    gate = 10 * np.log10(np.mean(10 ** (level / 10))) - 10
    return float(10 * np.log10(np.mean(10 ** (level[level > gate] / 10))))


def true_peaks(x: np.ndarray) -> np.ndarray:
    """Highest value between the samples around each of them, both sides together."""
    fine = np.abs(resample_poly(x, 4, 1, axis=0)).max(axis=1)
    return fine[: len(x) * 4].reshape(-1, 4).max(axis=1)


def true_peak(x: np.ndarray) -> float:
    return float(20 * np.log10(true_peaks(x).max() + 1e-12))


def limiter(x: np.ndarray, ceiling: float, release: float = 0.09) -> np.ndarray:
    """Volume (0..1) for each sample that keeps the true peaks below `ceiling` dB.

    A pure change of volume: used on every stem alike, so the stems still add up to the mix.
    """
    top = 10 ** (ceiling / 20)
    needed = np.minimum(1, top / np.maximum(true_peaks(x), 1e-9))
    step, ahead = 24, 5
    # In steps of half a millisecond: turned down 2.5 ms ahead of a peak, then slowly let go.
    n = -(-len(x) // step)
    coarse = np.minimum.reduceat(needed, np.arange(0, len(x), step))
    coarse = -maximum_filter1d(-coarse, 2 * ahead + 1)
    fall = 1 - np.exp(-step / OUT_RATE / release)
    for i in range(1, n):
        coarse[i] = min(coarse[i], coarse[i - 1] + (1 - coarse[i - 1]) * fall)
    kernel = np.hanning(2 * ahead + 1)[1:-1]
    smooth = np.convolve(np.pad(coarse, len(kernel) // 2, mode='edge'), kernel / kernel.sum(), 'valid')
    return np.interp(np.arange(len(x)), np.arange(n) * step + step / 2, smooth)


def master(stems: dict[str, np.ndarray], target: float, ceiling: float) -> tuple[dict[str, np.ndarray], float]:
    """Brings the sum of the stems to a loudness. Returns the stems and the deepest limiting in dB."""
    total = sum(stems.values())
    volume = 10 ** ((target - integrated(total)) / 20)
    for _ in range(6):
        change = limiter(total * volume, ceiling) * volume
        volume *= 10 ** ((target - integrated(total * change[:, None])) / 20)
    change = limiter(total * volume, ceiling)
    deepest = float(20 * np.log10(change.min()))
    return {name: x * (change * volume)[:, None] for name, x in stems.items()}, deepest
