"""Cuts the music of the trailer out of one recording: 'Corrupted Minds' by vitalezzz (CC0), 125 BPM, F sharp minor.

The recording was made to a fixed tempo, so its bars line up with the timeline without any stretching. Every section
is anchored where the recording itself has a hit, and grows or shrinks at its other end when the timeline changes.

One motif holds the film together: three notes, A, B and C sharp. Two of them are heard, unfinished, while the wreck
drifts. All three rise in the strings before the second drop (`trailer_finale`), and again before the logo, whose chord
they lead to in the recording as well.
"""

from __future__ import annotations

import numpy as np

import studio
from studio import RATE
from trailer_plan import TRACK_BPM, Plan, curve, decibels, hall, sweep, unit

SOURCE = 'vitalezzz/corrupted_minds.mp3'
BEAT = 60 / TRACK_BPM
# Second in the recording at which its first bar begins.
GRID = 0.042
# Roots of the chords. E sharp is the leading note under the C sharp chord: it wants to go up to F sharp.
FS, GS, A, B, CS, D, ES = 46.249, 51.913, 55.0, 61.735, 69.296, 73.416, 43.654


def bar(number: int, beat: float = 0) -> float:
    """Second in the recording."""
    return GRID + (number * 4 + beat) * BEAT


# The first bar with a bass, the swell before the first drop, the drop, the boom that ends its phrase.
OPENING, SWELL_END, DROP, FALL = bar(2), bar(22), bar(30), bar(38)
# The section with the big drums, the same two and a half beats before its last bars, and the boom that ends it.
DRUMS, BOOM = bar(70), bar(77, 2)
# Three single notes and the hit that they lead to. Slower than the rest, so each is placed by hand.
MOTIF, ANSWER = ((152.068, 0.55), (152.640, 0.55), (153.205, 0.55)), 153.775
# The slow end of the recording: the chord on B, and the very last hit.
LAMENT, LAST_HIT = 158.36, 191.868
# dB by which its right side is louder.
LEAN = 2.4

# Chords of the first drop by bar, and of the big drums by two beats.
DROP_ROOTS = {30: FS, 31: FS, 32: D / 2, 33: D / 2, 34: A, 35: A, 36: CS, 37: CS}
DRUM_ROOTS = (FS, FS, A, CS / 2, ES, GS, CS / 2, D / 2, A, B, GS, FS, CS / 2, CS / 2, CS / 2)


def drums_at(plan: Plan, beat: float) -> float:
    """Beat of the section with the big drums that is heard at a beat of the second drop.

    It starts at its beginning. The duel ends with its boom, so the two beats that are too many are left out there.
    """
    return beat - plan.storm if beat < plan.duel else 30 - (plan.collapse - beat)


def root(plan: Plan, beat: float) -> float:
    """Root of the chord under a beat of the two drops."""
    if beat >= plan.storm:
        return DRUM_ROOTS[int(np.clip(drums_at(plan, beat) + 0.01, 0, 29) // 2)]
    source = DROP + (beat - plan.drop) * BEAT if beat < plan.boss else FALL - (plan.wound - beat) * BEAT
    return DROP_ROOTS.get(int((source - GRID + 0.01) / BEAT // 4), FS)


def make(plan: Plan) -> np.ndarray:
    x = studio.stereo(SOURCE)
    # Worked out in the tempo of the recording, `faster` brings it to that of the timeline.
    n = round(plan.samples * plan.pitch)
    out = np.zeros((n, 2))
    Shape = tuple[tuple[float, float], ...]

    def lay(at: float, part: np.ndarray, lead: int = 0) -> None:
        i = round(at * BEAT * RATE) - lead
        if i < 0:
            part, i = part[-i:], 0
        part = part[: max(0, n - i)]
        out[i : i + len(part)] += part

    def place(
        at: float, until: float, source: float, *, level: float = 0, rise: float = 0.008, fall: float = 0.008,
        shape: Shape = (), dull: Shape = (), high: float | None = None, room: float = 0, wide: float = 1,
    ) -> None:
        """Puts the recording from second `source` at beat `at`.

        It fades in during `rise` seconds before that beat, so that the attack on the beat stays whole, and is gone
        at beat `until`. shape: dB, and dull: cut-off of a low-pass, both along beats after `at`. high: cut-off of a
        high-pass. wide: factor of what the two sides do not share.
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
        if high:
            part = studio.filtered(part, None, high, 3)
        if wide != 1:
            middle = part.mean(axis=1, keepdims=True)
            part = middle + (part - middle) * wide
        part *= (ramp * 10 ** (level / 20))[:, None]
        lay(at, hall(part, 2.6, room, 3500, 'music') if room else part, lead)

    def note(at: float, which: int, level: float, seconds: float, dark: float) -> None:
        """One note of the motif, held and left alone in a very large room."""
        start, length = MOTIF[which]
        tone = x[round((start + 0.02) * RATE) : round((start + length) * RATE)]
        held = studio.looped(tone, 0.2, 0.02)
        many = np.tile(held, (int(seconds * RATE) // len(held) + 2, 1))[: int(seconds * RATE)]
        t = np.arange(len(many)) / RATE
        many = many * (np.minimum(1, t / 0.03) * np.exp(-t / (seconds / 3.5)))[:, None]
        many = unit(studio.edges(studio.filtered(many, dark, 160), 0.01, seconds * 0.4))
        lay(at, hall(many, 5.5, 0.9, dark, 'motif') * 10 ** (level / 20))

    # The recording's own opening, seen from far away. Its bass comes in with the second shot.
    act = [clip['at'] for clip in plan.clips if clip['at'] < plan.drop]
    place(0, plan.black, OPENING - act[1] * BEAT, rise=0, fall=0.03, room=0.35,
          shape=((0, -3), (act[1] - 0.1, -2), (act[1], -6), (plan.black - 6, -5), (plan.black, 1)),
          dull=((0, 2600), (plan.black - 8, 3200), (plan.black, 14_000)))
    place(plan.black - 3, plan.black, SWELL_END - 3 * BEAT, rise=0.05, fall=0.03, level=-1, room=0.2)

    # The first drop, and the second half of its phrase. The boom that ends it is the hit that tears the wing off:
    # after it the ears are shut.
    place(plan.drop, plan.boss, DROP, rise=0.003)
    length, still = plan.wound - plan.boss, plan.damage - plan.wound + 2
    place(plan.boss, plan.wound + still, FALL - length * BEAT, fall=1.6,
          shape=((length, 0), (length + 0.3, -9), (length + 1.5, -14), (length + still, -26)),
          dull=((length + 0.06, 18_000), (length + 0.3, 620), (length + 2.5, 380), (length + still, 230)))

    # Two notes of three.
    note(plan.drift + 1.5, 0, -22, 2.0, 2200)
    note(plan.drift + 4.5, 1, -23, 2.0, 1700)

    # The five bars that lead to the big drums in the recording, uncovered step by step.
    length = plan.hush - plan.relight
    steps = [(plan.relight, -32, 200), (plan.approach, -21, 300), (plan.eye, -15, 700), (plan.charge, -10, 1700),
             (plan.race, -5.5, 4200), (plan.race + 2, -1.5, 9000), (plan.hush, 0.5, 18_000)]
    shape, dull = [], []
    for (at, level, hz), (after, _, _) in zip(steps, steps[1:]):
        for beat, more in ((at, 0), (after - 0.12, 1.6)):
            shape.append((max(0, beat - plan.relight), level + more))
            dull.append((max(0, beat - plan.relight), hz * (1.25 if more else 1)))
    place(plan.relight, plan.hush, DRUMS - length * BEAT, rise=0.5, fall=0.012, shape=tuple(shape), dull=tuple(dull))

    # The second drop: the big drums, wider and with the cymbals of the first drop on top. One step up for the duel.
    place(plan.storm, plan.duel, DRUMS, rise=0.003, level=2.5, wide=1.35)
    fight = plan.collapse - plan.duel
    ring = plan.hollow - plan.collapse
    place(plan.duel, plan.hollow, BOOM - fight * BEAT, level=3.5, wide=1.4, fall=0.8,
          shape=((fight, 0), (fight + 0.6, -6), (fight + 1.5, -15), (fight + 3.5, -30), (fight + ring, -50)),
          dull=((fight + 0.2, 18_000), (fight + 1.2, 900)))
    place(plan.storm, plan.collapse, DROP, rise=0.003, high=4200, level=4.5, wide=1.5)

    # The lament under the embers.
    glow = plan.ash - plan.embers
    place(plan.embers - 0.5, plan.ash + 0.5, LAMENT, rise=0.02, fall=1.2, level=-9, room=0.8, wide=1.4,
          shape=((0, -26), (3, -5), (5, 0), (glow - 3, 0), (glow + 1, -20)), dull=((0, 500), (5, 1500), (glow, 700)))

    # The motif again, whole, and the chord that it leads to.
    first, gap = plan.words + 1.5, (plan.logo - plan.words - 1.5) / 3
    for i in range(3):
        note(first + i * gap, i, -22.5 + 1.5 * i, 1.9, 3200)
    ring = plan.beats - plan.logo + plan.tail / plan.beat
    place(plan.logo, plan.beats + plan.tail / plan.beat, ANSWER, level=4, fall=1.5,
          shape=((0, 0), (2, 0), (5, -7), (9, -24), (ring, -50)))
    place(plan.logo, plan.beats + plan.tail / plan.beat, LAST_HIT, level=2, fall=0.5)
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
    """Short holes right before hits that do not come out of silence."""
    points: list[tuple[float, float]] = [(0, 0)]
    # In the second drop they follow a run of cuts on half beats.
    storm = plan.cuts(plan.storm, plan.collapse)
    landings = [at for before, at in zip(storm, storm[1:]) if before % 1 and at % 4 == 0]
    for beat, depth, length in ((plan.boss, -12, 0.25), *((at, -11, 0.2) for at in landings)):
        points += [(beat - length - 0.08, 0), (beat - length, depth), (beat - 0.02, depth), (beat - 0.005, 0)]
    return decibels(curve(plan, *points))
