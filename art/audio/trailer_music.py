"""Cuts the music of the trailer out of one recording: 'Corrupted Minds' by vitalezzz (CC0), 125 BPM, F sharp minor.

The recording was made to a fixed tempo, so its bars line up with the timeline without any stretching. Every section
is anchored where the recording itself has a hit, and grows or shrinks at its other end when the timeline changes.
"""

from __future__ import annotations

import numpy as np

import studio
from studio import RATE
from trailer_plan import TRACK_BPM, Plan, curve, decibels, hall, sweep

SOURCE = 'vitalezzz/corrupted_minds.mp3'
BEAT = 60 / TRACK_BPM
# Second in the recording at which its first bar begins.
GRID = 0.042
# Notes of the bars that are used, as frequencies of their roots.
FS, A, CS, D = 46.249, 55.0, 69.296, 73.416
ROOTS = {30: FS, 31: FS, 32: D / 2, 33: D / 2, 34: A, 35: A, 36: CS, 37: CS}


def bar(number: int, beat: float = 0) -> float:
    """Second in the recording."""
    return GRID + (number * 4 + beat) * BEAT


# The first bar with a bass, the swell before the first drop, the drop, the boom that ends its phrase.
OPENING, SWELL_END, DROP, FALL = bar(2), bar(22), bar(30), bar(38)
# The section with the big drums, and the boom that ends it.
DRUMS, BOOM = bar(70), bar(77, 2)
# Three single notes (A, B, C sharp) and the hit that they lead to. Slower than the rest, so each is placed by hand.
PICKUPS, ANSWER = (152.068, 152.640, 153.205), 153.775
LAST_HIT = 191.868
# dB by which its right side is louder.
LEAN = 2.4


def root(plan: Plan, beat: float) -> float:
    """Root of the chord under a beat between the drop and the breakdown."""
    source = DROP + (beat - plan.drop) * BEAT if beat < plan.boss else FALL - (plan.breakdown - beat) * BEAT
    return ROOTS.get(int((source - GRID + 0.01) / BEAT // 4), FS)


def make(plan: Plan) -> np.ndarray:
    x = studio.stereo(SOURCE)
    # Worked out in the tempo of the recording, `faster` brings it to that of the timeline.
    n = round(plan.samples * plan.pitch)
    out = np.zeros((n, 2))

    def place(
        at: float, until: float, source: float, *, level: float = 0, rise: float = 0.008, fall: float = 0.008,
        shape: tuple[tuple[float, float], ...] = (), dull: tuple[tuple[float, float], ...] = (), room: float = 0,
    ) -> None:
        """Puts the recording from second `source` at beat `at`.

        It fades in during `rise` seconds before that beat, so that the attack on the beat stays whole, and is gone
        at beat `until`. shape: dB, and dull: cut-off of a low-pass, both along beats after `at`.
        """
        before, after = round(rise * RATE), round((until - at) * BEAT * RATE)
        start = round(source * RATE)
        part = x[max(0, start - before) : start + after].copy()
        lead = min(before, start)
        ramp = np.ones(len(part))
        if lead:
            ramp[:lead] = np.sin(np.linspace(0, np.pi / 2, lead))
        end = min(len(part), round(fall * RATE))
        ramp[-end:] *= np.cos(np.linspace(0, np.pi / 2, end))
        beats = (np.arange(len(part)) - lead) / RATE / BEAT
        if shape:
            ramp *= decibels(np.interp(beats, [b for b, _ in shape], [v for _, v in shape]))
        if dull:
            part = sweep(part, *((b * BEAT + lead / RATE, hz) for b, hz in dull))
        part *= (ramp * 10 ** (level / 20))[:, None]
        if room:
            part = hall(part, 2.6, room, 3500, 'music')
        i = round(at * BEAT * RATE) - lead
        if i < 0:
            part, i = part[-i:], 0
        part = part[: max(0, n - i)]
        out[i : i + len(part)] += part

    # Act 1: the recording's own opening. Its bass comes in with the second shot.
    act = [clip['at'] for clip in plan.clips if clip['at'] < plan.drop]
    second = act[1] if len(act) > 1 else 4
    place(0, plan.blackout, OPENING - second * BEAT, rise=0, fall=0.02,
          shape=((0, 0), (second - 0.1, 1), (second, -2), (plan.blackout - 3, -1), (plan.blackout, 3)))
    swell = min(3.0, plan.blackout - act[-1])
    place(plan.blackout - swell, plan.blackout, SWELL_END - swell * BEAT, rise=0.05, fall=0.02, level=-2)

    # The drop, and the second half of its phrase, which ends with the boom of the breakdown.
    place(plan.drop, plan.boss, DROP, rise=0.003, level=1.5)
    length = plan.breakdown - plan.boss
    still = min(5.0, plan.climax - plan.breakdown - 2)
    place(plan.boss, plan.breakdown + still, FALL - length * BEAT, fall=1.0,
          shape=((length, 0), (length + 1, -10), (length + 2, -16), (length + still, -22)),
          dull=((length + 0.1, 18_000), (length + 1.2, 1100), (length + still, 420)))

    # Three notes in the emptiness, one on each beat.
    for i, source in enumerate(PICKUPS):
        last = i == len(PICKUPS) - 1
        at = plan.climax - len(PICKUPS) + i
        place(at, at + (0.72 if last else 1), source, rise=0.006, fall=0.02 if last else 0.012, level=1 + i, room=0.35)

    # The climax: big drums on F sharp minor, then the bar on C sharp that runs into the boom.
    run = min(4.0, (plan.blast - plan.climax) / 2)
    place(plan.climax, plan.blast - run, DRUMS, level=2)
    # The boom rings for one beat, then everything is sucked away.
    place(plan.blast - run, plan.blast + 1.05, BOOM - run * BEAT, fall=0.12, level=2,
          shape=((run, 0), (run + 0.55, -3), (run + 1.05, -26)), dull=((run + 0.35, 18_000), (run + 1.05, 160)))

    # The logo: the chord that the three notes led to in the recording, and its very last hit.
    ring = plan.beats - plan.logo + 4
    place(plan.logo, plan.logo + ring, ANSWER, level=4, fall=1.2, shape=((0, 0), (2, 0), (5, -8), (ring, -30)))
    place(plan.logo, plan.logo + ring, LAST_HIT, level=2, fall=0.5)
    # The recording is dark and leans to the right: a shelf above 4.5 kHz gives it air, the sides are evened out.
    out += 0.9 * studio.filtered(out, None, 4500, 1)
    out *= decibels(np.array([LEAN / 2, -LEAN / 2]))
    return faster(out, plan.pitch)[: plan.samples]


def faster(x: np.ndarray, rate: float) -> np.ndarray:
    if abs(rate - 1) < 1e-6:
        return x
    return np.stack([studio.speed(side, rate) for side in x.T], axis=1)


def ducked(plan: Plan, hits: list[tuple[float, float, float]]) -> np.ndarray:
    """Volume of the music: it makes room for each hit (beat, dB, seconds until it is back)."""
    seconds = np.arange(plan.samples) / RATE
    level = np.zeros(plan.samples)
    for beat, depth, back in hits:
        t = seconds - beat * plan.beat
        dip = np.where(t < 0, np.clip(1 + t / 0.006, 0, 1), np.clip(1 - t / back, 0, 1) ** 1.5)
        level = np.minimum(level, -depth * dip)
    return decibels(level)


def breath(plan: Plan) -> np.ndarray:
    """Short holes right before the big hits: what comes after silence sounds twice as big."""
    points: list[tuple[float, float]] = [(0, 0)]
    for beat, depth, length in ((plan.boss, -12, 0.25), (plan.blast, -15, 0.25)):
        points += [(beat - length - 0.08, 0), (beat - length, depth), (beat - 0.02, depth), (beat - 0.005, 0)]
    return decibels(curve(plan, *points))
