"""Cuts the music: where a track is entered, and which part of it repeats without a seam."""

from __future__ import annotations

from dataclasses import dataclass

import numpy as np

import studio
from studio import RATE


@dataclass(frozen=True)
class Cut:
    source: str
    # Loudness in dB. Travelling stays behind the sounds of the ship, a boss does not.
    level: float
    # Seconds in the recording: the music starts at `enter` and jumps from `end` back to `start`.
    enter: float
    start: float
    end: float
    # Seconds in which the end blends into the start.
    blend: float = 0.25


T, F, B = -23.0, -19.5, -18.5
TRACKS: dict[str, Cut] = {
    # Travelling
    'arcanum': Cut('vitalezzz/arcanum.mp3', T, 0.0, 39.06, 136.16, 1.0),
    'arrival': Cut('vitalezzz/arrival.mp3', T, 20.39, 20.39, 135.43),
    'void': Cut('vitalezzz/claimed_by_the_void.mp3', T, 36.4, 95.90, 177.59, 0.8),
    'temple': Cut('yd/galactic_temple.ogg', T, 23.59, 23.59, 163.24, 1.0),
    'spacelife': Cut('yd/spacelife_14.ogg', T, 17.84, 17.84, 100.14, 1.0),
    'spacearray': Cut('tozan/spacearray.ogg', T, 4.0, 4.0, 96.0, 4.0),
    'ponder': Cut('ruskerdax/pondering_the_cosmos.mp3', T, 45.24, 45.24, 156.01),
    # Fighting
    'hunter': Cut('vitalezzz/hunter_class_lifeform.mp3', F, 14.9, 29.93, 119.23),
    'outworld': Cut('vitalezzz/outworld.mp3', F, 51.2, 28.41, 155.27),
    'corrupted': Cut('vitalezzz/corrupted_minds.mp3', F, 27.1, 23.45, 127.13, 0.4),
    'descent': Cut('vitalezzz/arrival_descent.mp3', F, 209.0, 204.30, 324.30, 0.6),
    # Bosses
    'eclipse': Cut('vitalezzz/eclipse_legion.mp3', B, 109.8, 85.21, 211.21),
    'inevitable': Cut('vitalezzz/inevitable.mp3', B, 55.6, 76.45, 177.99, 0.4),
    'final': Cut('iamoneabe/final_stand.mp3', B, 0.0, 0.0, 64.0, 0.05),
}


def entry(x: np.ndarray, at: float, reach: float = 1.2) -> int:
    """The strongest onset around a time: music should come in on the beat."""
    i, n = int(at * RATE), int(reach * RATE)
    if at == 0:
        return 0
    return max(0, i - n + studio.onset(x[max(0, i - n) : i + n].mean(axis=1)))


def make(name: str, padding: float) -> tuple[np.ndarray, dict[str, float]]:
    cut = TRACKS[name]
    x = studio.stereo(cut.source)
    start, end = int(cut.start * RATE), int(cut.end * RATE)
    # Music that is entered on a hit starts there, quiet music where the loop starts.
    enter = entry(x, cut.enter) if cut.level > T or cut.enter != cut.start else start
    overlap, pad = int(cut.blend * RATE), int(padding * RATE)
    tail = x[start : end + overlap]
    if len(tail) < end - start + overlap:
        # A track that its author made to repeat has nothing after its end.
        tail = np.concatenate([tail, x[: end - start + overlap - len(tail)]])
    part = studio.looped(tail, cut.blend, 0.012)
    before = x[enter:start] if enter < start else part[-pad:]
    out = np.concatenate([before, part, part[:pad]])
    loud = studio.loudness_of_music(part)
    out = studio.limited(out * 10 ** ((cut.level - loud) / 20))
    return out, {
        'enter': 0 if enter < start else (len(before) + enter - start) / RATE,
        'loopAt': len(before) / RATE + padding / 2,
        'seconds': len(part) / RATE,
    }
