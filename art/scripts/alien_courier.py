"""Builds the alien courier: a dart that is all engine.

    /Applications/Blender.app/Contents/MacOS/Blender --background --python art/scripts/alien_courier.py

Everything the interceptor is not: no spread wings and no claws, but one needle body around one
large engine, three swept fins at the tail and a long feeler in front. From behind it is a ring
of fire with three points, from the side an arrow.
"""

import math
import os
import sys

import numpy as np

sys.dont_write_bytecode = True
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from alienkit import Sweep, band, core, eye, maw, rib, seam_light, shells, spike  # noqa: E402
from shipkit import HORN, MACHINERY, SHELL, SINEW, Model, pipe, vec  # noqa: E402

model = Model("alien_courier")
geo = model.part("hull")
rng = np.random.default_rng(31)

body = Sweep(
    [
        ((0, -0.05, 6.2), 0.10, 0.10), ((0, 0.0, 4.6), 0.42, 0.36), ((0, 0.08, 2.4), 0.82, 0.70), ((0, 0.12, 0.0), 1.12, 0.98),
        ((0, 0.10, -2.4), 1.42, 1.28), ((0, 0.05, -4.2), 1.52, 1.42), ((0, 0.0, -5.2), 1.34, 1.28),
    ],
    keel=1.05,
)  # fmt: skip
core(geo, body, 14, 9, 0.88, code=MACHINERY, a1=0.9)
shells(geo, body, [0.0, 0.15, 0.30, 0.44, 0.57, 0.69, 0.80, 0.90, 1.0], count=16, flare=0.09, rng=rng, end=False)
for a in (0.30, 0.57, 0.80):
    band(geo, body, a - 0.004, a + 0.010, 16, 0.96, emit=0.8)
for b in (0.08, 0.42):  # racing stripes of light along the shoulders
    seam_light(geo, body, [(a, b + 0.01 * math.sin(a * 20)) for a in np.linspace(0.18, 0.88, 14)], 0.10, 0.9, lift=0.17)
seam_light(geo, body, [(a, 0.75) for a in np.linspace(0.3, 0.85, 10)], 0.12, 0.8, lift=0.17)

maw(geo, (0, 0, -5.35), (0, 0, -1), 1.28, petals=9, sides=20, rng=rng, throat=SINEW, claws=HORN, reach=0.55)

# Three fins, one up and two down, swept far back
for k in range(3):
    t = math.radians(90 + k * 120 + (4 if k == 1 else 0))
    out = vec(math.cos(t), math.sin(t), 0)
    long = (1.0, 1.12, 0.94)[k]
    fin = Sweep(
        [(out * 0.8 + (0, 0, -1.2), 1.7, 0.17), (out * 1.9 * long + (0, 0, -3.0), 1.35, 0.13), (out * 2.9 * long + (0, 0, -5.0), 0.85, 0.08),
         (out * 3.5 * long + (0, 0, -7.0), 0.05, 0.03)],
        up=np.cross(out, (0, 0, 1)), keel=1.0,
    )  # fmt: skip
    core(geo, fin, 8, 5, 0.8)
    shells(geo, fin, [0.0, 0.3, 0.62, 1.0], count=10, flare=0.10, rng=rng, glow=True)
    spike(geo, out * 1.0 + (0, 0, 0.8), out * 1.75 + (0, 0, -1.2), 0.16, code=HORN, bend=out * 0.15)

# Feelers, an eye on one side only, coolant tendons
rib(geo, [(0.12, 0.05, 5.6), (0.30, 0.10, 6.5), (0.22, 0.14, 7.3), (0.05, 0.10, 7.9)], 0.07, 0.06, rng, breaks=3, count=6, up=(0, 1, 0))
rib(geo, [(-0.12, 0.02, 5.5), (-0.34, 0.0, 6.2), (-0.26, -0.04, 6.8), (-0.1, -0.05, 7.2)], 0.06, 0.05, rng, breaks=3, count=6, up=(0, 1, 0))
eye(geo, (0.34, 0.24, 4.1), (0.75, 0.35, 0.7), 0.20, sides=12)
eye(geo, (0.52, 0.02, 3.3), (0.95, 0.05, 0.45), 0.12, sides=10, emit=0.8)
for s in (1, -1):
    pipe(geo, [(s * 0.62, 0.62, 2.0), (s * 0.95, 0.80, 0.4), (s * 1.18, 0.95, -1.6), (s * 1.10, 1.05, -3.6)], 0.07, 6, SINEW, smooth=1)
    pipe(geo, [(s * 0.70, -0.40, 1.6), (s * 1.02, -0.62, -0.4), (s * 1.28, -0.70, -2.4), (s * 1.25, -0.80, -4.2)], 0.06, 6, SINEW, smooth=1)
del SHELL

model.point("exhaust_tail", (0, 0, -5.9), (0, 0, -1), 1.1)
model.point("smoke_hull", (0, 1.2, -1.5), (0, 1, 0))
model.finish(ao_distance=1.4, spill=1.0)
