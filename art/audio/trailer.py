"""Builds the sound of the trailer from `scripts/trailer/timeline.json` into `.trailer/audio/`.

python art/audio/trailer.py [--bpm 125] [--events path] [--out folder]

music.wav, design.wav and effects.wav add up to mix.wav exactly: the master changes only their common volume.
Needs numpy, scipy, soundfile and pillow. Takes ten seconds, measures the result and draws it to check.png.
"""

from __future__ import annotations

import argparse
import time
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

import numpy as np
import soundfile as sf

import trailer_check
import trailer_design
import trailer_effects
import trailer_master
import trailer_music
import trailer_plan
from studio import filtered
from trailer_plan import ROOT, decibels

# LUFS of the two drops, dB of the highest true peak.
LOUDNESS, CEILING = -11.2, -1.2
# Balance of the stems in dB.
MUSIC, DESIGN, SOUNDS = 1.0, -5.5, -3.0


def main() -> None:
    options = argparse.ArgumentParser(description=__doc__)
    options.add_argument('--timeline', type=Path, default=trailer_plan.TIMELINE)
    options.add_argument('--bpm', type=float, help='instead of the tempo in the timeline')
    options.add_argument('--events', type=Path, default=ROOT / '.trailer' / 'events.json')
    options.add_argument('--out', type=Path, default=ROOT / '.trailer' / 'audio')
    given = options.parse_args()
    began = time.time()
    plan = trailer_plan.read(given.timeline, given.bpm)

    with ProcessPoolExecutor(3) as pool:
        music_job = pool.submit(trailer_music.make, plan)
        design_job = pool.submit(trailer_design.make, plan)
        effects_job = pool.submit(trailer_effects.make, plan, given.events)
        music, (design, hits), (effects, count) = music_job.result(), design_job.result(), effects_job.result()

    effects = effects * 10 ** (SOUNDS / 20)
    room = trailer_music.ducked(plan, hits) * trailer_music.breath(plan) * decibels(trailer_effects.following(effects, 3))
    music = music * (room * 10 ** (MUSIC / 20))[:, None]
    design = design * 10 ** (DESIGN / 20)
    volume = (trailer_design.quiet(plan) * trailer_design.gasp(plan, hits))[:, None]
    # Only what is too quiet to hear is left when the file ends.
    end = np.interp(np.arange(plan.samples), [0, 400, plan.samples - 13_000, plan.samples - 50], [0, 1, 1, 0])[:, None]
    stems = {'music': music, 'design': design, 'effects': effects}
    stems = {name: trailer_master.to_output(filtered(x, None, 26) * volume * end) for name, x in stems.items()}
    place = trailer_master.OUT_RATE * plan.beat
    loud = [(round(start * place), round(stop * place)) for start, stop in ((plan.drop, plan.wound), (plan.storm, plan.collapse))]
    stems, limit = trailer_master.master(stems, loud, LOUDNESS, CEILING)
    mix = sum(stems.values())

    given.out.mkdir(parents=True, exist_ok=True)
    for name, x in {**stems, 'mix': mix}.items():
        sf.write(str(given.out / f'{name}.wav'), x, trailer_master.OUT_RATE, subtype='PCM_24')
    print(f'{plan.bpm:g} BPM, {len(mix) / trailer_master.OUT_RATE:.2f} s, {count} effects, built in {time.time() - began:.0f} s')
    trailer_check.report(plan, {**stems, 'mix': mix}, limit, given.out)


if __name__ == '__main__':
    main()
