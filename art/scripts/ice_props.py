"""Builds the ice of chapter 2 that flies about on its own.

    /Applications/Blender.app/Contents/MacOS/Blender --background --python art/scripts/ice_props.py [-- name ...]

`ice_chunk`, a block of 18 m that the Leviathan hurls, and `ice_clamp`, a claw of clear ice of
radius 1 that the game scales to 14 to 17 m.
"""

import math
import os
import sys

import numpy as np

sys.dont_write_bytecode = True
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from icekit import block, spear  # noqa: E402
from shipkit import Model, move, rotate, unit, vec  # noqa: E402


def turned(rng, at):
    return move(*at) @ rotate("y", rng.uniform(0, 360)) @ rotate("x", rng.uniform(0, 360))


def chunk():
    model = Model("ice_chunk")
    geo = model.part("hull")
    rng = np.random.default_rng(5)
    block(geo, turned(rng, (0.2, 0, 0.4)), (9.4, 6.2, 7.4), rng, 8, 24, dark=0.12, glow=1.0, deep=0.42)
    # Pieces that froze onto it, the way broken ice heals
    for at, size in (((-4.4, 2.6, -3.0), (5.8, 2.6, 3.6)), ((4.6, -2.6, -2.2), (3.2, 2.2, 6.0)), ((-2.0, -3.8, 4.2), (4.6, 2.0, 2.8)), ((3.2, 3.8, 3.0), (3.4, 1.8, 3.0))):
        block(geo, turned(rng, at), size, rng, 6, 10, dark=0.2, glow=1.0, deep=0.40)
    for d in ((1, 0.5, 0.3), (0.8, 0.7, 0.1), (0.9, 0.3, 0.5), (-0.5, -0.9, -0.2), (-0.4, -0.8, -0.5)):
        d = unit(vec(*d) + rng.normal(0, 0.1, 3))
        spear(geo, d * 4.0, d * rng.uniform(8.6, 10.6), rng.uniform(0.8, 1.5), rng, root=0.4, clear=0.3)
    model.finish(ao_distance=5)


def clamp():
    """A burst of clear ice, the same from all sides: it has to sit well wherever it grows."""
    model = Model("ice_clamp")
    geo = model.part("hull")
    rng = np.random.default_rng(12)
    block(geo, turned(rng, (0, 0, 0)), (0.80, 0.66, 0.74), rng, 9, 24, 0.012, dark=0.65, glow=0.8, deep=0.16)
    ways = []
    for i in range(13):  # evenly spread directions
        y = 1 - 2 * (i + 0.5) / 13
        t = i * 2.39996
        ways.append(vec(math.cos(t) * math.sqrt(1 - y * y), y, math.sin(t) * math.sqrt(1 - y * y)))
    for i, d in enumerate(ways):
        if i % 3 == 0:
            block(geo, turned(rng, d * 0.50), (0.46, 0.30, 0.38), rng, 5, 10, 0.010, dark=0.6, glow=0.85, deep=0.16)
        d = unit(d + rng.normal(0, 0.12, 3))
        far = float(rng.uniform(0.84, 1.06)) if i % 3 else 0.80
        spear(geo, d * 0.18, d * far, 0.19 if i % 3 else 0.12, rng, clear=0.6)
        side = unit(np.cross(d, (0.4, 0.8, 0.3)))
        for k in range(1 + i % 2):  # smaller ones that lean away from it
            turn = rng.uniform(0, 2 * math.pi)
            away = side * math.cos(turn) + np.cross(d, side) * math.sin(turn)
            spear(geo, d * 0.34 + away * 0.10, d * far * 0.74 + away * float(rng.uniform(0.2, 0.36)), float(rng.uniform(0.05, 0.085)), rng, sides=5, clear=0.5)
    model.finish(ao_distance=0.4)


MODELS = {"ice_chunk": chunk, "ice_clamp": clamp}
wanted = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else list(MODELS)
for name in wanted:
    MODELS[name]()
