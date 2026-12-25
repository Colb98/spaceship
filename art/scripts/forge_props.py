"""Builds what the machines of chapter 3 throw.

    /Applications/Blender.app/Contents/MacOS/Blender --background --python art/scripts/forge_props.py [-- name ...]

`forge_core`, the cracked iron ball of 17 m out of the titan's furnace, and `slag_ball`, a lump of
half-cooled metal of 14 m from the chimney of a smelter.
"""

import math
import os
import sys

import numpy as np

sys.dont_write_bytecode = True
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from forgekit import ball_crust  # noqa: E402
from shipkit import BARE, ENGINE, HOT, SECONDARY, Geo, Model, lathe, look, move, rotate, unit, vec  # noqa: E402


def forge_core():
    """A bomb that was cast: white fire in a cracked shell, held by three riveted bands."""
    model = Model("forge_core")
    geo = model.part("hull")
    rng = np.random.default_rng(4)
    ball_crust(geo, 7.6, rng, 1, thick=0.13, gap=0.055, emit=0.95, lost=0.10, light=ENGINE)
    for turn in ((0, 0), (90, 0), (90, 90)):
        m = rotate("y", turn[1]) @ rotate("x", turn[0]) @ rotate("z", 9)
        lathe(geo, [(-0.75, 7.2), (-0.7, 8.15), (-0.45, 8.4), (0.45, 8.4), (0.7, 8.15), (0.75, 7.2)], m, 30, codes=[SECONDARY, BARE, SECONDARY, BARE, SECONDARY], wear=[0, 0.8, 1, 1, 0.8, 0],
              cap=(False, False), tone=0.4)  # fmt: skip
        for k in range(16):
            t = 2 * math.pi * (k + 0.5) / 16
            out = vec(math.cos(t), math.sin(t), 0)
            lathe(geo, [(8.3, 0.24), (8.55, 0.22), (8.62, 0.12)], m @ look((0, 0, 0), out, (0, 0, 1)), 6, BARE, wear=[0, 1, 1], cap=(False, True))
    for d in ((1, 0, 0), (-1, 0, 0), (0, 1, 0), (0, -1, 0), (0, 0, 1), (0, 0, -1)):  # bosses where the bands cross
        m = look((0, 0, 0), d, (0, 0, 1) if d[1] else (0, 1, 0))
        lathe(geo, [(7.0, 2.3), (8.5, 2.1), (8.75, 1.8), (8.75, 1.15), (8.2, 1.0)], m, 12, codes=[SECONDARY, BARE, SECONDARY, HOT], wear=[0, 1, 1, 0.6, 0], cap=(False, False), tone=0.6)
        lathe(geo, [(7.9, 1.1), (8.25, 1.0), (8.35, 0)], m, 12, ENGINE, emit=[0.5, 0.7, 1], cap=(False, False))
    model.finish(ao_distance=2.4)


def slag_ball():
    """Slag: a crust that has begun to close over the melt, drawn out by its flight."""
    model = Model("slag_ball")
    geo = model.part("hull")
    rng = np.random.default_rng(23)
    ball_crust(geo, 6.4, rng, 1, thick=0.16, gap=0.035, emit=0.75, lost=0.16, squash=(1.0, 0.86, 1.08), jitter=0.34)
    for k in range(7):  # drops that never let go
        d = unit(rng.normal(0, 1, 3) + (0, 0, -0.5))
        small = Geo()
        ball_crust(small, float(rng.uniform(1.2, 2.3)), rng, 0, thick=0.2, gap=0.08, emit=0.8, lost=0.1, jitter=0.2)
        geo.add(small, move(*(d * rng.uniform(5.6, 6.8))))
    model.finish(ao_distance=2.4)


MODELS = {"forge_core": forge_core, "slag_ball": slag_ball}
wanted = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else list(MODELS)
for name in wanted:
    MODELS[name]()
