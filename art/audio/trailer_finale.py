"""Sound design of the second half: the climb, the second drop, the death of the last boss, and the words after it."""

from __future__ import annotations

import numpy as np

import trailer_sounds as sounds
import trailer_tones as tones
from studio import RATE
from trailer_music import A, B, CS, D, ES, FS, root
from trailer_parts import Hits, roll, voice
from trailer_plan import Canvas, Plan, hall

E = 82.407


def climb(plan: Plan, out: Canvas, hits: Hits) -> None:
    """Twenty beats that only ever grow.

    Every section adds one thing: a pulse in quarters, a second voice, eighths and a riser, sixteenths. The strings
    climb through the motif (A, B, C sharp) and on through the chord that wants to go home to F sharp.
    """
    up, second = plan.pitch, plan.beat
    home, lead_in = FS * up, ES * up
    # The chord changes two bars before the end.
    turn = plan.hush - 8

    def under(beat: float) -> float:
        return home if beat < turn else lead_in

    # Quarters.
    beat, count = plan.approach, 0
    while beat < plan.hush - 0.01:
        if beat < plan.eye:
            step, level, bright = 1.0, -23.5 + 0.8 * (beat - plan.approach), 200 + 14 * count
        elif beat < plan.charge:
            step, level, bright = 0.5, -16.5 + 0.5 * (beat - plan.eye) - (3 if beat % 1 else 0), 450
        elif beat < plan.race:
            step, level, bright = 0.5, -11.5 + 0.6 * (beat - plan.charge) - (1.5 if beat % 1 else 0), 850
        else:
            done = (beat - plan.race) / (plan.hush - plan.race)
            step, level, bright = 0.25, -9.5 + 4 * done - (1.5 if beat % 1 else 0), 1500 + 4500 * done
        octave = 2 if beat >= plan.eye and beat % 1 else 1
        out.add(beat, tones.pulse(under(beat) * octave, bright), level, pan=0.25 * (-1) ** count if octave == 2 else 0)
        beat, count = round((beat + step) * 4) / 4, count + 1

    # Drums from the far end of the room.
    for beat in np.arange(plan.approach, plan.eye, 2):
        out.add(beat, tones.distant(sounds.taiko(int(beat), home / 2), 600, 3.5), -23 + 0.7 * (beat - plan.approach))
    for i, beat in enumerate(np.arange(plan.eye, plan.charge, 1)):
        out.add(beat, hall(sounds.taiko(i, home), 2.5, 0.7, 900, 'far'), -16.5)
    for i, beat in enumerate(np.arange(plan.charge, plan.race, 0.5)):
        out.add(beat, sounds.taiko(i, home), -13 + 0.7 * i - (2 if beat % 1 else 0), pan=0.35 * np.sin(i * 1.9))
    roll(out, plan.race, plan.hush, -14, -6.5)

    # The strings: (beat, note, dB, how open at the start and at the end).
    line = [(plan.approach, A * 4, -30, 500, 900), (plan.approach + 4, B * 4, -22, 800, 1500),
            (turn, CS * 4, -20.5, 1200, 2000), (plan.race, ES * 8, -14.5, 2000, 3400),
            (plan.race + 2, B * 8 * 0.841, -12.5, 3000, 5000), (plan.race + 3, B * 8, -11, 4200, 7500)]
    ends = [at for at, *_ in line[1:]] + [plan.hush]
    for (at, note, level, start, end), until in zip(line, ends):
        notes = (note * up, note * up * 2) if at < plan.race else (note * up, note * up * 2, note * up / 2)
        shake = 0 if at < turn else 8.33 if at < plan.race else 16.67
        out.add(at, tones.strings(notes, (until - at) * second + 0.15, start, end, shake), level)

    # Her name: a threat far away, not yet an attack.
    for title in plan.lines(plan.relight, plan.hush, 'name'):
        far = tones.distant(sounds.eclipsed(home, 2.4), 480, 7)
        out.add(title['at'], far, -21.5)
        out.add(title['at'], tones.distant(voice('ECLIPSE', 3.0), 700, 6), -28.5, pan=0.2)
        out.add(title['at'], sounds.swell(1.4, 'name'), -34, lead=1.4)
    # Her eye opens, her gun begins to glow.
    out.add(plan.eye, sounds.swell(1.0, 'eye'), -26, lead=1.0)
    out.add(plan.eye, tones.distant(sounds.braam(home, 1.6, seed='eye'), 900, 3), -18)
    out.add(plan.charge, sounds.swell(0.8, 'charge'), -23, lead=0.8)
    out.add(plan.charge, sounds.braam(lead_in, 1.5, open_=1500, seed='charge', wet=0.7), -14)
    length = (plan.hush - plan.charge) * second
    out.add(plan.hush, sounds.riser(CS / 2 * up, length, 1.585, (3, 27)), -11, lead=length)
    # The last cuts: each a step higher, louder and more open.
    ladder = (CS / 2, D / 2, ES, FS, FS * 1.1892, B)
    for i, at in enumerate([plan.race, *plan.cuts(plan.race, plan.hush)]):
        note = ladder[min(i, len(ladder) - 1)] * up
        out.add(at, tones.stab(note, i, 1800 + 700 * i), -14 + 1.1 * i)
        out.add(at, sounds.impact(max(note, 41), i, 1.0), -14.5 + 1.1 * i)
        hits.append((at, 2, 0.12))
    out.add(plan.hush, sounds.suction(CS * up / 2, 3 * second), -14, lead=3 * second)


def storm(plan: Plan, out: Canvas, hits: Hits) -> None:
    """The second drop: a hit on every cut, a kick on every beat, running sixteenths. One step up for the duel."""
    up, start, end = plan.pitch, plan.storm, plan.collapse
    out.add(start, tones.inhale(0.5 * plan.beat), -33, lead=0.5 * plan.beat)
    for at, more in ((start, 0.0), (plan.duel, 1.0)):
        note = root(plan, at) * up
        out.add(at, sounds.impact(note, 0 if at == start else 2, 4), 0.5 + more)
        out.add(at, sounds.low(note * 4, note, 0.16, 1.0, 3.4, 2.4), -3 + more)
        out.add(at, sounds.crash(3.4), -9 + more)
        out.add(at, sounds.braam(note, 3 * plan.beat, open_=4800, seed='storm' if at == start else 'duel'), -3 + more)
        hits.append((at, 5, 0.4))
    cuts = plan.cuts(start, end)
    for i, at in enumerate(cuts):
        if at == plan.duel:
            continue
        note, more = root(plan, at) * up, 1.0 if at > plan.duel else 0.0
        on_bar, on_two, on_beat = (at - start) % 4 == 0, at % 2 == 0, at % 1 == 0
        deep = note if note > 41 else note * 1.5
        level = -4.5 if on_bar else -6 if on_two else -7.5 if on_beat else -9.5
        out.add(at, sounds.impact(deep, i, 1.8 if on_two else 0.9), level + more)
        # In quick runs the stabs climb.
        run = sum(1 for other in cuts if at - 2 < other <= at and other % 1) + (0 if on_beat else 0.5)
        out.add(at, tones.stab(note * 1.06 ** round(run), i, 4600), level - 1.5 + more)
        if on_bar:
            out.add(at, sounds.crash(2.4), -13 + more)
        if on_two:
            out.add(at, sounds.whoosh(i, 0.3), -19, lead=0.3)
        hits.append((at, 3.2 if on_two else 2.4 if on_beat else 1.6, 0.2 if on_beat else 0.1))
    # The floor: every beat.
    for i, beat in enumerate(np.arange(start, end, 1)):
        note = root(plan, beat) * up
        out.add(beat, tones.kick(note if note > 38 else note * 1.5, i), -8 + (1 if beat >= plan.duel else 0))
    # Running sixteenths over the chord, and drums that never stop.
    figure = (1, 1, 2, 1, 1.5, 1, 2, 1.5)
    for step in range(round((end - start) * 4)):
        beat = start + step / 4
        note, duel = root(plan, beat) * up, beat >= plan.duel
        note = (note if note > 45 else note * 2) * (4 if duel else 2) * figure[step % 8]
        out.add(beat, tones.pluck(note, 4200 if duel else 2800, step), (-14.5 if duel else -17) + (1.5 if step % 4 == 0 else 0))
        accent = 0 if step % 4 == 0 else -5 if step % 2 == 0 else -9
        # Louder towards the end of every other bar.
        push = 3.5 * ((beat - start) % 8) / 8
        out.add(beat, sounds.taiko(step, FS), -11.5 + accent + push + (1.5 if duel else 0), pan=0.5 * np.sin(step * 2.2))
    for at, length in ((plan.duel, 2.5), (end, 3.0)):
        seconds = length * plan.beat
        out.add(at, sounds.riser(FS * up, seconds, 1, (8, 26)), -11, lead=seconds)


def collapse(plan: Plan, out: Canvas, hits: Hits) -> None:
    """The drums stop dead. Light breaks out: two chords that climb, D and E, and stop before the third."""
    up, start, end, second = plan.pitch, plan.collapse, plan.hollow, plan.beat
    out.add(start, hall(sounds.impact(CS / 2 * up, 1, 2.5), 5.0, 0.8, 1200, 'stop'), -6.5)
    hits.append((start, 4, 0.05))
    begin = start + 1
    middle = begin + (end - begin) * 0.42
    first, last = (middle - begin) * second, (end - middle) * second
    low_chord = tuple(D * up * factor for factor in (1, 1.5, 2, 3, 5.04, 6))
    high_chord = tuple(E * up * factor for factor in (1, 1.5, 2, 3, 5.04, 6, 8))
    light = sounds.together(
        (0, sounds.edges(tones.strings(low_chord, first + 0.35, 400, 2600)[: int((first + 0.35) * RATE)], 0.3, 0.35)),
        (0, tones.choir(tuple(D * up * factor for factor in (2, 3, 4)), first + 1.0, 0.8) * 0.8),
        (first, sounds.edges(tones.strings(high_chord, last, 1500, 9500), 0.12, 0.02)),
        (first, tones.choir(tuple(E * up * factor for factor in (2, 3, 4, 6)), last + 1.0, 0.4) * 0.8),
        (0, sounds.suction(E * up / 2, first + last) * 0.8),
    )[: int((first + last) * RATE)]
    # From behind the last echo of the drums to the edge of too loud, and gone.
    out.add(begin, tones.swelling(light, -20, 0), 1.5)
    # Sound is pulled in, slower and slower.
    at, gap = start + 1.0, 0.6
    for i in range(12):
        if at > end + 0.01:
            break
        out.add(at, tones.gulp(min(1.2, gap * second * 1.5), i), -15 + 1.2 * i, pan=0.5 * (-1) ** i, lead=min(1.2, gap * second * 1.5))
        gap *= 1.33
        at += gap


def blast(plan: Plan, out: Canvas, shock: float) -> None:
    """The explosion rings out over everything that follows. shock: beat at which its front passes the camera."""
    up, start = plan.pitch, plan.blast
    seconds = (plan.words + 0.5 - start) * plan.beat
    out.add(start, tones.cataclysm(FS * up, seconds, (shock - start) * plan.beat), 6)
    out.add(start + 0.6, tones.debris(seconds - 1.5), -15)
    # Embers: a choir on B minor, wide and sad, that was hidden under the thunder.
    glow = (plan.ash - plan.embers) * plan.beat
    notes = tuple(note * up for note in (B * 2, FS * 4, B * 4, D * 4, FS * 8))
    out.add(plan.embers - 0.5, tones.choir(notes, glow, 1.8)[: int((glow + 2.0) * RATE)], -18)


def words(plan: Plan, out: Canvas, hits: Hits) -> None:
    """Almost nothing under the text, then the logo and a tail that dies by itself."""
    up, second = plan.pitch, plan.beat
    out.add(plan.words, tones.hum(FS * up, (plan.logo - plan.words) * second), -25)
    out.add(plan.words + 1.5, tones.landing(FS * up), -17)
    breath = 1.0 * second
    out.add(plan.logo, sounds.swell(breath, 'last'), -17, lead=breath)
    left = (plan.samples - plan.at(plan.logo)) / RATE
    note = FS * up
    out.add(plan.logo, sounds.logo(note, left), -5)
    out.add(plan.logo, hall(sounds.impact(note, 0, 4.5), 6.0, 0.5, 1500, 'logo'), -4)
    out.add(plan.logo, sounds.low(note * 4, note, 0.18, 1.5, left, 2), -8)
    out.add(plan.logo, sounds.crash(4), -17)
    hits.append((plan.logo, 4, 0.5))
