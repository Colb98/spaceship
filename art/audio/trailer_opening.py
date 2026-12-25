"""Sound design of the first half: awe, the first drop, the bosses, the hit, the wreck in the dark."""

from __future__ import annotations

import numpy as np

import trailer_sounds as sounds
import trailer_tones as tones
from names import TREE
from studio import take
from trailer_music import A, CS, FS, root
from trailer_parts import Hits, boss, roll, voice
from trailer_plan import Canvas, Plan, hall


def awe(plan: Plan, out: Canvas) -> None:
    """A deep chord in an empty room, one far drum for each line of text, then an engine and a climb into the dark."""
    second, note = plan.beat, FS * plan.pitch
    length = plan.black * second
    out.add(0, sounds.edges(sounds.drone(note, length), 2.0, 0.03), -30)
    for i, title in enumerate(plan.lines(0, plan.drop)):
        out.add(title['at'], hall(sounds.taiko(i, note / 2), 5.0, 1.0, 800, 'far'), -19 + 2 * i)
        out.add(title['at'], sounds.swell(1.6, f'line{i}'), -36 + 2 * i, pan=-0.4 + 0.4 * i, lead=1.6)
    acts = plan.cuts(0, plan.drop)
    for i, at in enumerate(acts[:-1]):
        out.add(at, tones.distant(sounds.impact(note, i, 4.5), 500, 6), -18 + 2 * i)
    # Something breathes in the abyss, far below.
    out.add(acts[0] + 4.2, tones.distant(voice('LEVIATHAN', 3.5), 520, 6), -31, pan=0.3)
    if len(acts) > 2:
        out.add(acts[1] + 1.2, tones.groan(2.6), -33, pan=-0.4)
    # The engine lights in the middle of the last shot.
    light = (acts[-1] + plan.black) / 2
    out.add(light, sounds.impact(note, 1, 3.5), -13)
    climb = (plan.black - acts[-1]) * second
    rising = hall(sounds.riser(note, climb, 1, (3, 18)), 1.1, 0.22, 3000, 'cutoff')
    out.add(plan.black, rising, -11.5, lead=climb)


def action(plan: Plan, out: Canvas, hits: Hits) -> None:
    """The first drop, and a drum with a whoosh on every cut."""
    note, start = FS * plan.pitch, plan.drop
    out.add(start, sounds.impact(note, 0, 4), -2)
    out.add(start, sounds.low(note * 4, note, 0.16, 1.1, 3.4, 2), -6)
    out.add(start, sounds.crash(3), -13)
    out.add(start, sounds.braam(note, 4 * plan.beat, wet=0.45), -6)
    hits.append((start, 5, 0.5))
    slams = {title['at'] for title in plan.titles if title['kind'] == 'slam'}
    for i, at in enumerate(plan.cuts(start, plan.boss)):
        big = at in slams
        chord = root(plan, at) * plan.pitch
        out.add(at, sounds.impact(chord if chord > 45 else chord * 1.5, i + 1, 2.4), -7 if big else -9.5)
        if big:
            out.add(at, sounds.braam(chord if chord > 34 else chord * 2, 2 * plan.beat, seed='slam'), -13)
            out.add(at, sounds.crash(2), -21)
        hits.append((at, 3.5 if big else 2.5, 0.25))
        out.add(at, sounds.whoosh(i), -19, lead=0.5)
        # Two quick strokes that throw the cut forward.
        for early, level in ((0.5, -18), (0.25, -16)):
            out.add(at - early, sounds.taiko(i, chord), level, pan=0.35 * (-1) ** i)
    climb = 4 * plan.beat
    out.add(plan.boss, sounds.riser(note, climb, 1, (4, 16)), -16, lead=climb)


def bosses(plan: Plan, out: Canvas, hits: Hits) -> None:
    """A hit of another colour for each name, over a drum pattern that gets denser.

    Names that follow each other quickly climb through the chord, the last one falls to its lowest note.
    """
    end = plan.wound
    names = plan.lines(plan.boss, end, 'name')
    out.add(plan.boss, sounds.crash(2.4), -18)
    lengths = [(names[i + 1]['at'] if i + 1 < len(names) else end) - names[i]['at'] for i in range(len(names))]
    quick = [title['at'] for title, length in zip(names, lengths) if length < 1.5]
    for i, (title, length) in enumerate(zip(names, lengths)):
        at, seconds = title['at'], length * plan.beat
        chord = root(plan, at) * plan.pitch
        if at in quick:
            step, deep = quick.index(at), chord / 2 if chord > 60 else chord
            note = deep if i == len(names) - 1 else deep * (1, 1.189, 1.498, 2, 2.378)[min(step, 4)]
            hits.append((at, 3.5, 0.22))
        else:
            step, note = 0, chord * (1, 0.75, 0.75)[i % 3]
            hits.append((at, 4.5, 0.4))
        boss(plan, out, at, title['text'].upper(), note, seconds, -8.5 + 0.35 * step)
        out.add(at, sounds.impact(note if note > 41 else note * 1.5, i, 1.4), -8.5 + 0.3 * step)
        out.add(at, sounds.whoosh(i + 1, 0.4), -20, lead=0.4)
    length = end - plan.boss
    accents = (0, -9, -6, -8, -2, -9, -5, -4)
    taken = {title['at'] for title in names}
    for step in range(round(length * 2)):
        beat = plan.boss + step / 2
        if beat not in taken:
            level = -14 + 0.6 * accents[step % 8] + 3 * step / 2 / length
            out.add(beat, sounds.taiko(step, FS), level, pan=0.4 * np.sin(step * 1.9))
    if quick:
        # The quick names ride on a roll and a climb of their own.
        roll(out, quick[0], end, -24, -12)
        climb = (end - quick[0]) * plan.beat
        out.add(end, sounds.riser(CS * plan.pitch / 2, climb, 1.585, (8, 25)), -12, lead=climb)


def wound(plan: Plan, out: Canvas, hits: Hits) -> None:
    """The hit that ends the music. Ringing ears, a heart, and the list of what is gone."""
    note, start = FS * plan.pitch, plan.wound
    out.add(start, hall(sounds.impact(note, 2, 1.6), 3.0, 0.5, 700, 'deep'), -2)
    out.add(start, sounds.low(note * 3, note * 0.7, 0.3, 0.6, 2.4), -5)
    out.add(start, sounds.downfall(note, 2.6), -17)
    hits.append((start, 4, 0.05))
    out.add(start + 0.15, tones.ears(note, 4.2), -23)
    length = (plan.dark - start) * plan.beat
    out.add(start + 1, sounds.edges(tones.hum(note, length - plan.beat), 1.0, 1.5), -27)
    for title in plan.lines(start, plan.dark):
        out.add(title['at'], hall(sounds.taiko(1, note / 2), 5.0, 1.0, 700, 'far'), -17)
        out.add(title['at'], sounds.swell(1.0, 'verdict'), -38, lead=1.0)
    # Part by part: each tone lower than the one before.
    for i, factor in enumerate((4, 3.364, 2.67)):
        out.add(plan.damage + 1 + 2 * i, tones.verdict(A * plan.pitch * factor), -18 + 0.8 * i, pan=(-0.35, 0.35, 0)[i])
    creak = take(TREE + 'tree_creak.flac', 0, rate=0.45, length=2.2, low=1800)[1]
    out.add(start + 4.2, hall(sounds.edges(creak, 0.3, 0.6), 4, 0.9, 1200, 'creak'), -27, pan=-0.3)


def drift(plan: Plan, out: Canvas) -> None:
    """The heart: even while the damage is counted, then slower and weaker until it stops."""
    beat = plan.wound + 4
    while beat < plan.drift:
        out.add(beat, sounds.heartbeat(), -11 if beat < plan.damage else -7)
        beat += 2
    length = plan.dark - plan.drift
    # The last one comes so late that one waits for it, and then for the next one.
    for part, level in ((0, -8), (0.27, -9.5), (0.57, -11.5), (0.9, -14.5)):
        out.add(plan.drift + part * length, sounds.heartbeat(), level)
    out.add(plan.drift + 0.5, tones.groan(3.0), -31, pan=0.35)
