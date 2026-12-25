"""Places the trailer's sound design on the timeline: every hit, riser and whoosh belongs to a cut or a title."""

from __future__ import annotations

import numpy as np

import studio
import trailer_sounds as sounds
from names import TREE, U
from studio import RATE, take
from trailer_music import CS, FS, root
from trailer_plan import Canvas, Plan, curve, decibels, unit

# A hit in the music's way: (beat, dB by which the music steps back, seconds until it is back).
Hits = list[tuple[float, float, float]]

EFFECTS = studio.SOURCES.parents[2] / 'assets' / 'audio' / 'effects'
# The voice that each boss has in the game, under its name in the roll.
VOICES = {
    'LEVIATHAN': 'leviathanVoice_1', 'FORGE TITAN': 'titanVoice_1', 'PRISM WARDEN': 'wardenVoice_1',
    'BROODMOTHER': 'broodVoice_1', 'RIFTWEAVER': 'weaverVoice_1', 'TEMPEST TWINS': 'twinsVoice_1', 'BASTION': 'bastionVoice_1',
    'MYCELION': 'mycelionVoice_1', 'REVENANT': 'revenantVoice_1', 'ECLIPSE': 'eclipseVoice_1',
}


def make(plan: Plan) -> tuple[np.ndarray, Hits]:
    out, hits = Canvas(plan), Hits()
    _awe(plan, out)
    _action(plan, out, hits)
    _bosses(plan, out, hits)
    _breakdown(plan, out, hits)
    _climax(plan, out, hits)
    out.x *= swallowed(plan)[:, None]
    _end(plan, out, hits)
    return out.x, hits


def _awe(plan: Plan, out: Canvas) -> None:
    """Act 1: a deep chord in an empty room, one far drum for each line of text, then the climb into the dark."""
    second, note = plan.beat, FS * plan.pitch
    length = plan.blackout * second
    out.add(0, sounds.edges(sounds.drone(note, length), 0.9, 0.02), -27)
    # Louder with every line.
    for i, title in enumerate(plan.lines(0, plan.drop)):
        out.add(title['at'], sounds.hall(sounds.taiko(i, note / 2), 3.4, 0.9, 900, 'far'), -17 + 2.5 * i)
        out.add(title['at'], sounds.swell(0.9, f'line{i}'), -33 + 2 * i, pan=-0.4 + 0.4 * i, lead=0.9)
    acts = plan.cuts(0, plan.drop)
    for i, at in enumerate(acts):
        out.add(at, sounds.impact(note, i, 4.5), -17 + 3 * i)
    last = acts[-1] if acts else 0
    climb = (plan.blackout - last) * second
    out.add(plan.blackout, sounds.riser(note, climb, 1, (4, 18)), -13, lead=climb)


def _action(plan: Plan, out: Canvas, hits: Hits) -> None:
    """The drop, and a drum with a whoosh on every cut."""
    note, start = FS * plan.pitch, plan.drop
    out.add(start, sounds.impact(note, 0, 4), -1.5)
    out.add(start, sounds.low(note * 4, note, 0.16, 1.1, 3.4, 2), -5)
    out.add(start, sounds.crash(3), -12)
    out.add(start, sounds.braam(note, 4 * plan.beat, wet=0.45), -5.5)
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


def _boss(plan: Plan, out: Canvas, at: float, name: str, note: float, seconds: float, level: float) -> None:
    """One name: a braam in its own colour and the voice that it has in the game."""
    colours = list(sounds.COLOURS.values())
    colour = sounds.COLOURS.get(name, colours[round(at) % len(colours)])
    out.add(at, colour(note, max(0.7, seconds * 1.05)), level)
    if name in VOICES:
        voice = studio.stereo(str(EFFECTS / f'{VOICES[name]}.mp3'))[: int((seconds + 0.5) * RATE)]
        voice = sounds.fade(unit(voice), (0, 0), (0.04, 1), (seconds * 0.8, 0.8), (seconds + 0.5, 0))
        out.add(at + 0.12, voice, level - 8)


def _bosses(plan: Plan, out: Canvas, hits: Hits) -> None:
    """A hit of another colour for each name, over a drum pattern that gets denser.

    Names that follow each other quickly climb through the chord, the last one falls to its lowest note.
    """
    names = plan.lines(plan.boss, plan.breakdown, 'name')
    out.add(plan.boss, sounds.crash(2.4), -18)
    lengths = [(names[i + 1]['at'] if i + 1 < len(names) else plan.breakdown) - names[i]['at'] for i in range(len(names))]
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
        _boss(plan, out, at, title['text'].upper(), note, seconds, -8.5 + 0.35 * step)
        out.add(at, sounds.impact(note if note > 41 else note * 1.5, i, 1.4), -8.5 + 0.3 * step)
        out.add(at, sounds.whoosh(i + 1, 0.4), -20, lead=0.4)
    length = plan.breakdown - plan.boss
    accents = (0, -9, -6, -8, -2, -9, -5, -4)
    taken = {title['at'] for title in names}
    for step in range(round(length * 2)):
        beat = plan.boss + step / 2
        if beat not in taken:
            level = -14 + 0.6 * accents[step % 8] + 3 * step / 2 / length
            out.add(beat, sounds.taiko(step, FS), level, pan=0.4 * np.sin(step * 1.9))
    if quick:
        # The quick names ride on a roll and a climb of their own.
        _roll(plan, out, quick[0], plan.breakdown, -24, -12)
        climb = (plan.breakdown - quick[0]) * plan.beat
        out.add(plan.breakdown, sounds.riser(CS * plan.pitch / 2, climb, 1.585, (8, 25)), -12, lead=climb)
    else:
        _roll(plan, out, plan.breakdown - 2, plan.breakdown, -21, -13)


def _roll(plan: Plan, out: Canvas, start: float, end: float, soft: float, loud: float) -> None:
    """Drum roll in sixteenths that grows from `soft` to `loud`."""
    steps = round((end - start) * 4)
    for step in range(steps):
        level = soft + (loud - soft) * (step / max(1, steps - 1)) ** 1.3 - (0 if step % 4 == 0 else 2)
        out.add(start + step / 4, sounds.taiko(step, FS), level, pan=0.5 * np.sin(step * 1.7))


def _breakdown(plan: Plan, out: Canvas, hits: Hits) -> None:
    """The floor falls away. A heart, a clock, torn metal in the distance."""
    note, start = FS * plan.pitch, plan.breakdown
    length = plan.climax - start
    out.add(start, sounds.hall(sounds.impact(note, 2, 1.6), 2.6, 0.4, 700, 'deep'), -4)
    out.add(start, sounds.low(note * 3, note * 0.7, 0.3, 0.6, 2.4), -7)
    out.add(start, sounds.downfall(note, min(4.5, length * 0.55) * plan.beat), -17)
    hits.append((start, 4, 0.05))
    for i, beat in enumerate((2, 4, 5.5, 6.5)):
        if beat < length - 1:
            out.add(start + beat, sounds.heartbeat(), -4 + 0.8 * i)
    tick = unit(take(U + 'tick_002.ogg', 0, rate=0.62)[1])
    for step in range(2, int(length)):
        out.add(start + step, sounds.hall(tick, 1.2, 0.5, 5000, 'tick'), -37 + step * 0.7, pan=0.5 * (-1) ** step)
    creak = take(TREE + 'tree_creak.flac', 0, rate=0.45, length=2.2, low=1800)[1]
    out.add(start + 2.6, sounds.hall(sounds.edges(creak, 0.3, 0.6), 3, 0.8, 1200, 'creak'), -27, pan=-0.3)
    # Climbs into a hole of a quarter of a beat.
    climb, hole = 3 * plan.beat, 0.25
    out.add(plan.climax - hole, sounds.riser(note, climb - hole * plan.beat, 1, (5, 20)), -7, lead=climb - hole * plan.beat)


def _climax(plan: Plan, out: Canvas, hits: Hits) -> None:
    """Everything at once: drums in eighths, then sixteenths, brass that climbs, a riser over the whole length."""
    note, start, end = FS * plan.pitch, plan.climax, plan.blast
    length = end - start
    out.add(start, sounds.impact(note, 3, 3), -1)
    out.add(start, sounds.low(note * 4, note, 0.14, 0.9, 3, 2), -5)
    out.add(start, sounds.crash(3), -11)
    out.add(start, sounds.braam(note, 3 * plan.beat, open_=4200, seed='climax'), -4.5)
    hits.append((start, 5, 0.45))
    turn = end - min(4.0, length / 2)
    names = plan.lines(start, end, 'name')
    for i, at in enumerate(sorted({*plan.cuts(start, end), start + 2, turn, turn + 2})):
        if start < at < end:
            cut = at in plan.cuts(start, end)
            chord = note if at < turn else CS * plan.pitch
            out.add(at, sounds.impact(chord, i + 1, 2), -8 if cut else -10)
            if at in (turn, turn + 2) and not any(0 <= at - title['at'] < 2 for title in names):
                out.add(at, sounds.braam(chord if at == turn else chord * 0.75, 2 * plan.beat, open_=4600, seed='turn'),
                        -9 if at == turn else -8)
            out.add(at, sounds.whoosh(i, 0.35), -20, lead=0.35)
            hits.append((at, 3.5, 0.25))
    for title in names:
        # The widest braam of all, on the note under both chords, until its light is sucked in for the explosion.
        at, deep = title['at'], CS * plan.pitch / 2
        _boss(plan, out, at, title['text'].upper(), deep, (end - 1 - at) * plan.beat, -4.5)
        out.add(at, sounds.low(deep * 4, deep, 0.2, 0.9, 2.4, 2), -9)
        out.add(at, sounds.crash(2.4), -16)
        hits.append((at, 6, 0.6))
    steps = round((turn - start) * 2)
    for step in range(steps):
        out.add(start + step / 2, sounds.taiko(step, FS), -8 if step % 2 == 0 else -11, pan=0.45 * np.sin(step * 2.2))
    _roll(plan, out, turn, end - 0.25, -13, -6)
    # Brass on the two chords, an octave higher on the second.
    brass = sounds.together(
        (0, sounds.ensemble((note * 4, note * 6, note * 8), (turn - start) * plan.beat, cents=16, seed='call')),
        ((turn - start) * plan.beat, sounds.ensemble((CS * plan.pitch * 4, CS * plan.pitch * 6, CS * plan.pitch * 8),
                                                     (end - 0.25 - turn) * plan.beat, cents=16, seed='answer')),
    )
    seconds = length * plan.beat
    out.add(start, sounds.edges(unit(sounds.sweep(brass, (0, 700), (seconds, 4200))), 0.05, 0.01), -17)
    pull = min(3.0, length / 2) * plan.beat
    out.add(end - 0.12, sounds.suction(note, pull), -10, lead=pull)
    climb = (length - 0.25) * plan.beat
    out.add(end - 0.25, sounds.riser(note, climb, 2, (4, 24)), -13, lead=climb)


def _end(plan: Plan, out: Canvas, hits: Hits) -> None:
    """The explosion that takes all sound with it, silence, and the logo."""
    note = FS * plan.pitch
    out.add(plan.blast, sounds.explosion(note, 0.75 * plan.beat, 0.45 * plan.beat), 7.5)
    hits.append((plan.blast, 6, 0.3))
    out.add(plan.blast + 0.6, sounds.pull(0.6 * plan.beat), -12)
    quiet = plan.logo - plan.blast
    out.add(plan.blast + 1, sounds.ringing(note, (quiet - 1) * plan.beat), -38)
    breath = min(0.75, quiet * 0.25) * plan.beat
    out.add(plan.logo, sounds.swell(breath, 'last'), -13, lead=breath)
    left = (plan.samples - plan.at(plan.logo)) / RATE
    out.add(plan.logo, sounds.logo(note, left), -5)
    out.add(plan.logo, sounds.impact(note, 0, 4.5), -4.5)
    out.add(plan.logo, sounds.low(note * 4, note, 0.18, 1.5, left, 2), -8)
    out.add(plan.logo, sounds.crash(3), -18)
    hits.append((plan.logo, 4, 0.5))


def gasp(plan: Plan, hits: Hits) -> np.ndarray:
    """Volume of everything: for a moment before each hit all else holds its breath, and the hit stands alone."""
    seconds = np.arange(plan.samples) / RATE
    level = np.zeros(plan.samples)
    for beat, depth, _ in hits:
        t = beat * plan.beat - seconds
        level = np.minimum(level, -1.6 * depth * np.interp(t, [0.0015, 0.004, 0.05, 0.085], [0, 1, 1, 0], left=0, right=0))
    return decibels(level)


def swallowed(plan: Plan) -> np.ndarray:
    """Volume of what came before the logo: the explosion takes every tail with it."""
    gone = plan.blast + 1.2
    return decibels(curve(plan, (0, 0), (plan.blast + 0.7, 0), (gone, -40), (gone + 0.3, -120)))


def quiet(plan: Plan) -> np.ndarray:
    """Volume of all stems: real silence before the drop."""
    edge = 0.02 / plan.beat
    return decibels(curve(plan, (0, 0), (plan.blackout, 0), (plan.blackout + edge, -120),
                          (plan.drop - edge, -120), (plan.drop - edge / 2, 0)))
