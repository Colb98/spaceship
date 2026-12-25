"""Builds the alien leech: a lamprey with hooks.

    /Applications/Blender.app/Contents/MacOS/Blender --background --python art/scripts/alien_leech.py

A ring of teeth on a muscular neck, six hooks spread around it to hold on to a hull, and a body
that ends in a curled tail. From the front it is a star around a ring of light, from the side a
comma. Zones: hull.
"""

import math
import os
import sys

import numpy as np

sys.dont_write_bytecode = True
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from alienkit import Blade, Sweep, blade, core, organ, rib, seam_light, shells, spike  # noqa: E402
from shipkit import ENGINE, HORN, MACHINERY, SHELL, SINEW, STRIP, Model, lathe, look, vec  # noqa: E402

model = Model("alien_leech")
geo = model.part("hull")
rng = np.random.default_rng(66)

body = Sweep(
    [
        ((0, 0.00, 1.45), 0.92, 0.92),
        ((0, 0.16, 0.55), 1.02, 1.00),
        ((0.04, 0.34, -0.45), 0.90, 0.86),
        ((0.10, 0.18, -1.35), 0.66, 0.62),
        ((0.12, -0.38, -2.00), 0.44, 0.42),
        ((0.02, -0.98, -2.05), 0.27, 0.26),
        ((-0.10, -1.22, -1.50), 0.12, 0.12),
        ((-0.12, -1.02, -1.05), 0.02, 0.02),
    ],
    keel=1.0,
)
core(geo, body, 10, 8, 0.84, code=MACHINERY, a0=0.24, a1=0.8)
shells(geo, body, [0.0, 0.12, 0.24, 0.36, 0.48, 0.60, 0.72, 0.84, 1.0], count=13, flare=0.13, rng=rng, glow=True, light=True)

# The mouth: three rings of teeth around a burning gullet
m = look((0, -0.02, 1.35), (0, -0.04, 1))
lathe(geo, [(-0.35, 0.98), (0.15, 1.10), (0.42, 1.06), (0.50, 0.92), (0.36, 0.74), (-0.05, 0.52), (-0.6, 0.36)], m, 20,
      codes=[SHELL, SINEW, HORN, SINEW, SINEW, SINEW], cap=(False, False), tone=0.6)  # fmt: skip
lathe(geo, [(-0.42, 0.45), (-0.22, 0.30), (-0.12, 0.0)], m, 12, STRIP, emit=[0.4, 0.8, 1.0], cap=(False, False))
f, c = m[:3, 2], m[:3, 3]
for count, r, depth, long, size in ((15, 0.90, 0.44, 0.34, 0.070), (11, 0.70, 0.28, 0.28, 0.058), (7, 0.52, 0.0, 0.24, 0.050)):
    for i in range(count):
        t = 2 * math.pi * (i + rng.uniform(-0.15, 0.15)) / count
        o = m[:3, 0] * math.cos(t) + m[:3, 1] * math.sin(t)
        spike(geo, c + o * r + f * (depth - 0.06), c + o * (r - long * 0.75) + f * (depth + long * 0.55), size, code=HORN, bend=o * long * 0.22 + f * 0.05, sides=4)

# Hooks: two long ones above, four shorter ones, all bend back to the middle
for i, (degrees, long) in enumerate(((62, 1.12), (118, 1.0), (182, 0.86), (-2, 0.92), (-58, 1.02), (-122, 0.94))):
    t = math.radians(degrees)
    o = vec(math.cos(t), math.sin(t), 0)
    hook = rib(geo, [o * 0.85 + (0, 0, 0.75), o * 1.62 * long + (0, 0, 1.05), o * 2.02 * long + (0, 0, 1.75), o * 1.75 * long + (0, 0, 2.45), o * 1.12 * long + (0, 0, 2.70)],
               0.20, 0.15, rng, breaks=4, count=7, up=tuple(o), flare=0.16)  # fmt: skip
    if i % 2 == 0:
        seam_light(geo, hook, [(a, 0.25) for a in np.linspace(0.12, 0.62, 6)], 0.06, 0.8, lift=0.03)

# Gill slits, a ragged crest, two rudders and a jet on the back
for s in (0, 1):
    for a in (0.17, 0.24, 0.31, 0.385):
        organ(geo, body, a, 0.99 if s == 0 else 0.51, 0.075, STRIP, 0.7, lift=0.10, sides=6, long=0.55)
for a, h in ((0.14, 0.42), (0.24, 0.62), (0.34, 0.66), (0.44, 0.55), (0.54, 0.40), (0.63, 0.28)):
    p, n = (r[0] for r in body.at(a, 0.25))
    spike(geo, p - n * 0.1, p + n * h * 0.8 - vec(0, 0, h * 0.9), 0.13, bend=n * 0.10, sides=5)
for s in (1, -1):
    fin = Blade([((s * 0.75, 0.25, -0.05), (s * 0.68, 0.25, -1.05), 0.14), ((s * 1.35, 0.12, -0.65), (s * 1.25, 0.10, -1.50), 0.09), ((s * 1.75, -0.15, -1.75), (s * 1.72, -0.15, -1.85), 0.02)])
    blade(geo, fin, 8, 6, SHELL, 0.5)
    seam_light(geo, fin, [(a, 0.44) for a in np.linspace(0.12, 0.85, 6)], 0.05, 0.9, lift=0.015)
jet = look((0.10, 0.48, -1.75), (0, 0.10, -1))
lathe(geo, [(-0.7, 0.34), (-0.05, 0.36), (0.18, 0.30), (0.14, 0.22), (-0.15, 0.18)], jet, 12, codes=[SHELL, HORN, SINEW, SINEW], cap=(False, False))
lathe(geo, [(-0.2, 0.22), (-0.06, 0.16), (-0.03, 0.0)], jet, 10, ENGINE, emit=[0.2, 0.7, 1.0], cap=(False, False))

model.point("muzzle_mouth", (0, 0, 1.9), (0, 0, 1))
model.point("exhaust_tail", (0.10, 0.50, -1.95), (0, 0.10, -1), 0.24)
model.point("smoke_hull", (0, 0.9, -0.3), (0, 1, 0))
model.finish(ao_distance=0.9, spill=1.0)
