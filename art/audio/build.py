"""Builds assets/audio/ from the recordings in art/audio/sources/.

    python3 -m venv art/audio/.venv
    art/audio/.venv/bin/pip install numpy scipy soundfile
    art/audio/.venv/bin/python art/audio/build.py [name ...]      only these sounds, default all
    art/audio/.venv/bin/python art/audio/build.py --no-music      all effects and loops

The originals of the music are large and not in the repository: `fetch.py` downloads them.

Loops and music are written with a piece of their own end before and of their start after them.
The game repeats the part between, so the silence that MP3 adds at both ends is never heard.
"""

from __future__ import annotations

import json
import sys
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

import numpy as np

import loops
import music
import studio
from effects import EFFECTS

OUT = Path(__file__).parents[2] / 'assets' / 'audio'
PADDING = 0.25
# Where loops and music are entered and which part repeats, read by src/audio/recordings.ts.
LENGTHS = OUT / 'lengths.json'


def effect(name: str) -> tuple[str, int]:
    level, count, recipe = EFFECTS[name]
    size = 0
    for v in range(count):
        x = studio.finish(recipe(v), level)
        size += studio.write(OUT / 'effects' / f'{name}_{v + 1}.mp3', x, 0.45)
    return name, size


Lengths = dict[str, float]


def loop(name: str) -> tuple[str, int, Lengths]:
    level, x = loops.make(name)
    n = int(PADDING * studio.RATE)
    for _ in range(3):
        # Limited together with its neighbours, or a peak near the seam would leave a step there.
        whole = np.concatenate([x[-n:], x, x[:n]])
        whole = studio.limited(whole * 10 ** (level / 20) / (studio.loudness(x, 0.4) + 1e-9), 0.84)
        x = whole[n:-n]
    padded = np.concatenate([x[-n:], x, x[:n]])
    size = studio.write(OUT / 'loops' / f'{name}.mp3', padded, 0.55 if name in loops.NEAR else 0.7)
    where = {'enter': PADDING / 2, 'loopAt': PADDING / 2, 'seconds': len(x) / studio.RATE}
    return name, size, where


def track(name: str) -> tuple[str, int, Lengths]:
    x, where = music.make(name, PADDING)
    return name, studio.write(OUT / 'music' / f'{name}.mp3', x, 0.62), where


def main() -> None:
    wanted = set(sys.argv[1:])
    if '--no-music' in wanted:
        wanted = {*EFFECTS, *loops.LOOPS}
    with ProcessPoolExecutor(5) as pool:
        jobs = [pool.submit(effect, name) for name in EFFECTS if not wanted or name in wanted]
        jobs += [pool.submit(loop, name) for name in loops.LOOPS if not wanted or name in wanted]
        jobs += [pool.submit(track, name) for name in music.TRACKS if not wanted or name in wanted]
        total, lengths = 0, {}
        if LENGTHS.exists():
            lengths = json.loads(LENGTHS.read_text())
        for job in jobs:
            name, size, *where = job.result()
            if where:
                lengths[name] = {key: round(value, 5) for key, value in where[0].items()}
            total += size
            print(f'{name:16s} {size / 1024:6.0f} KB')
    print(f'{total / 1024:.0f} KB in all')
    LENGTHS.write_text(json.dumps(dict(sorted(lengths.items())), indent=2) + '\n')


if __name__ == '__main__':
    main()
