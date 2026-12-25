"""When things happen in the trailer: the sections of `scripts/trailer/timeline.json`, and a stereo canvas."""

from __future__ import annotations

import json
from dataclasses import dataclass
from pathlib import Path
from typing import Any

import numpy as np

import studio
from studio import RATE

ROOT = Path(__file__).parents[2]
TIMELINE = ROOT / 'scripts' / 'trailer' / 'timeline.json'
# Tempo of the recording. Another tempo in the timeline plays it, and everything tuned to it, faster or slower.
TRACK_BPM = 125.0

Item = dict[str, Any]
# Section -> the shot with which it begins.
SECTIONS = {
    'wound': 'torn', 'damage': 'damage', 'drift': 'drift', 'relight': 'relight', 'approach': 'approach', 'eye': 'eye',
    'charge': 'charge', 'race': 'canopy', 'hush': 'hush', 'storm': 'trench', 'duel': 'crown', 'collapse': 'collapse',
    'blast': 'blast', 'embers': 'aftermath', 'logo': 'logo',
}
# Beats of nothing between the collapse of the last boss and its explosion.
HOLLOW = 1.5


@dataclass(frozen=True)
class Plan:
    """Sections in beats, read from what the picture does and not from fixed numbers."""

    bpm: float
    beats: float
    # Seconds after the last beat.
    tail: float
    clips: list[Item]
    titles: list[Item]
    # Beat of each section, see `read`.
    starts: dict[str, float]

    def __getattr__(self, name: str) -> float:
        """`plan.blast` is the beat at which the section 'blast' begins."""
        starts = self.__dict__.get('starts', {})
        if name not in starts:
            raise AttributeError(name)
        return starts[name]

    @property
    def beat(self) -> float:
        """Seconds."""
        return 60 / self.bpm

    @property
    def pitch(self) -> float:
        return self.bpm / TRACK_BPM

    @property
    def samples(self) -> int:
        return round((self.beats * self.beat + self.tail) * RATE)

    @property
    def silences(self) -> list[tuple[float, float]]:
        """From where to where there is no sound at all."""
        return [(self.black, self.drop), (self.dark, self.relight), (self.hush, self.storm), (self.hollow, self.blast)]

    def at(self, beat: float) -> int:
        """Sample at which a beat begins."""
        return round(beat * self.beat * RATE)

    def cuts(self, start: float, end: float) -> list[float]:
        """Beats after `start` and before `end` at which a new shot begins."""
        return [clip['at'] for clip in self.clips if start < clip['at'] < end]

    def lines(self, start: float, end: float, kind: str = 'line') -> list[Item]:
        return [title for title in self.titles if title['kind'] == kind and start <= title['at'] < end]


def read(path: Path = TIMELINE, bpm: float | None = None) -> Plan:
    data = json.loads(path.read_text())
    clips = sorted(data['clips'], key=lambda clip: clip['at'])
    shots = {clip['shot']: clip for clip in clips}
    missing = set(SECTIONS.values()) - shots.keys()
    if missing:
        raise SystemExit(f'The timeline has no shots {sorted(missing)}, with which sections of the music begin.')
    drop = min(flash['at'] for flash in data['flashes'])
    before = [clip for clip in clips if clip['at'] < drop][-1]
    starts = {name: shots[shot]['at'] for name, shot in SECTIONS.items()}
    starts |= {
        'black': before['at'] + before['beats'],
        'drop': drop,
        'boss': min(title['at'] for title in data['titles'] if title['kind'] == 'name'),
        'dark': shots['drift']['at'] + shots['drift']['beats'],
        'hollow': starts['blast'] - HOLLOW,
        'ash': shots['aftermath']['at'] + shots['aftermath']['beats'],
        'words': next(title['at'] for title in data['titles'] if starts['blast'] < title['at'] < starts['logo']),
    }
    order = ['black', 'drop', 'boss', 'wound', 'damage', 'drift', 'dark', 'relight', 'approach', 'eye', 'charge', 'race',
             'hush', 'storm', 'duel', 'collapse', 'hollow', 'blast', 'embers', 'ash', 'words', 'logo']
    if any(starts[a] > starts[b] for a, b in zip(order, order[1:])):
        raise SystemExit(f'The sections of the timeline are out of order: {[(name, starts[name]) for name in order]}')
    plan = Plan(bpm or data['bpm'], data['beats'], data.get('tail', 1.5), clips, data['titles'], starts)
    if not 0.955 < plan.pitch < 1.045:
        raise SystemExit(f'{plan.bpm} BPM is too far from the {TRACK_BPM:.0f} BPM of the recording.')
    return plan


class Canvas:
    """One stereo stem. Sounds are placed by beat."""

    def __init__(self, plan: Plan) -> None:
        self.plan = plan
        self.x = np.zeros((plan.samples, 2))

    def add(self, beat: float, sound: np.ndarray, level: float = 0, pan: float = 0, lead: float = 0) -> None:
        """level: dB. pan: -1 (left) to 1. lead: seconds of the sound that lie before the beat."""
        angle = (pan + 1) * np.pi / 4
        sides = np.array([np.cos(angle), np.sin(angle)]) * np.sqrt(2) * 10 ** (level / 20)
        x = (sound[:, None] if sound.ndim == 1 else sound) * sides
        start = self.plan.at(beat) - round(lead * RATE)
        if start < 0:
            x, start = x[-start:], 0
        x = x[: max(0, len(self.x) - start)]
        self.x[start : start + len(x)] += x


def unit(x: np.ndarray) -> np.ndarray:
    """At the loudness that `Canvas.add` counts its level from."""
    return x / (studio.loudness(x) + 1e-9)


def curve(plan: Plan, *points: tuple[float, float]) -> np.ndarray:
    """Straight lines between (beat, value) points over the whole trailer, one value for each sample."""
    beats = np.arange(plan.samples) / RATE / plan.beat
    return np.interp(beats, [at for at, _ in points], [value for _, value in points])


def decibels(x: np.ndarray) -> np.ndarray:
    return 10 ** (x / 20)


def settled(x: np.ndarray, *points: tuple[float, float], window: float = 0.35) -> np.ndarray:
    """Bends the loudness of a long sound to a line through (second, dB) points, slowly enough not to be noticed."""
    from scipy.ndimage import gaussian_filter1d

    step = RATE // 100
    y = studio.filtered(x, None, 90, 1)
    power = np.add.reduceat((y**2).reshape(len(y), -1).mean(axis=1), np.arange(0, len(y), step)) / step
    level = 10 * np.log10(gaussian_filter1d(power, window * 100 / 2) + 1e-12)
    seconds = np.arange(len(level)) / 100
    wanted = np.interp(seconds, [at for at, _ in points], [value for _, value in points])
    change = gaussian_filter1d(np.clip(wanted - level, -40, 24), window * 100 / 4)
    volume = decibels(np.interp(np.arange(len(x)) / RATE, seconds, change))
    return x * (volume if x.ndim == 1 else volume[:, None])


def sweep(x: np.ndarray, *points: tuple[float, float]) -> np.ndarray:
    """Low-pass whose cut-off moves along (second, Hz) points. Fades between fixed filters, so nothing clicks."""
    from scipy.signal import butter, sosfiltfilt

    steps = np.geomspace(70, 18_000, 15)
    seconds = np.arange(len(x)) / RATE
    cutoff = np.exp(np.interp(seconds, [at for at, _ in points], [np.log(hz) for _, hz in points]))
    where = np.interp(np.log(cutoff), np.log(steps), np.arange(len(steps)))
    out = np.zeros_like(x)
    for i, step in enumerate(steps):
        weight = np.clip(1 - np.abs(where - i), 0, 1)
        if weight.any():
            y = x if i == len(steps) - 1 else sosfiltfilt(butter(2, step, 'low', fs=RATE, output='sos'), x, axis=0)
            out += y * (weight if x.ndim == 1 else weight[:, None])
    return out


def hall(x: np.ndarray, seconds: float, wet: float, dark: float = 2200, seed: str = 'hall') -> np.ndarray:
    """A huge dark room around a mono or stereo sound: another tail on each side makes it wide."""
    from scipy.signal import fftconvolve

    both = np.repeat(x[:, None], 2, axis=1) if x.ndim == 1 else x
    n = int(seconds * RATE)
    t = np.arange(n) / RATE
    tail = np.stack([studio.noise(seconds, f'{seed}{side}') for side in 'lr'], axis=1)
    tail = studio.filtered(tail * (np.exp(-t / (seconds / 5)) * np.minimum(1, t / 0.025))[:, None], dark, 90)
    # The room swallows its treble first.
    tail = tail * 0.6 + studio.filtered(tail, dark / 3, None) * 0.8
    rolled = fftconvolve(both, tail, axes=0)
    rolled *= studio.loudness(both) / (studio.loudness(rolled) + 1e-9) * wet
    rolled[: len(both)] += both
    return rolled
