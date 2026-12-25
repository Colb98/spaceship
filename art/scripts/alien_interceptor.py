"""Builds the alien interceptor: a mantis-like duellist.

    /Applications/Blender.app/Contents/MacOS/Blender --background --python art/scripts/alien_interceptor.py

Head with a cluster of unequal eyes between two mandibles, a humped thorax, and two scythe wings
that sweep forward with fans of blades behind them. The left fan has four blades and a hook, the
right one three blades and a lance cannon. Zones: hull, wing_l, wing_r, engine.
"""

import os
import sys

import numpy as np

sys.dont_write_bytecode = True
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from alienkit import Sweep, band, core, eye, maw, shells, spike  # noqa: E402
from shipkit import MACHINERY, SHELL, SINEW, STRIP, Geo, Model, lathe, look, pipe, vec  # noqa: E402

model = Model("alien_interceptor")
rng = np.random.default_rng(9)

# --- body -----------------------------------------------------------------------------------

hull = model.part("hull")
body = Sweep(
    [
        ((0.00, -0.10, 4.70), 0.42, 0.34),
        ((0.00, 0.05, 3.60), 0.72, 0.60),
        ((0.00, 0.16, 2.30), 0.66, 0.56),
        ((0.05, 0.34, 0.90), 1.12, 0.98),
        ((0.05, 0.36, -0.60), 1.18, 1.02),
        ((0.02, 0.20, -2.20), 0.90, 0.78),
        ((0.00, 0.10, -3.40), 0.62, 0.56),
    ],
    keel=1.08,
)
core(hull, body, 12, 12, 0.88, code=MACHINERY)
shells(hull, body, [0.0, 0.09, 0.19, 0.29, 0.41, 0.54, 0.67, 0.80, 0.92, 1.0], count=16, flare=0.11, rng=rng, glow=True,
       end=False)  # fmt: skip

# Eyes: one large and two small, off the centre line
eye(hull, (-0.16, 0.06, 4.74), (-0.12, 0.05, 1), 0.40, sides=18)
eye(hull, (0.36, 0.22, 4.52), (0.45, 0.35, 1), 0.19, sides=12, emit=0.8)
eye(hull, (0.40, -0.16, 4.50), (0.5, -0.2, 1), 0.15, sides=12, emit=0.8)

# Mandibles
for s, reach in ((1, 6.55), (-1, 6.25)):
    jaw = Sweep(
        [
            ((s * 0.52, -0.22, 3.85), 0.26, 0.24),
            ((s * 1.00, -0.36, 4.60), 0.24, 0.20),
            ((s * 0.98, -0.42, 5.55), 0.18, 0.14),
            ((s * 0.46, -0.40, reach), 0.02, 0.02),
        ],
        keel=1.3,
    )
    core(hull, jaw, 9, 7, 0.84)
    shells(hull, jaw, [0.0, 0.24, 0.48, 1.0], count=11, flare=0.16, rng=rng, glow=True)
    for a in (0.5, 0.66):
        p = jaw.centre(a)[0]
        spike(hull, p, p + vec(-s * 0.34, 0.0, 0.22), 0.07)
    # Brow plates
    brow = Sweep([((s * 0.20, 0.52, 3.40), 0.24, 0.10), ((s * 0.40, 0.62, 4.20), 0.26, 0.11), ((s * 0.30, 0.42, 5.05), 0.02, 0.02)])
    shells(hull, brow, [0.0, 0.4, 1.0], count=9, flare=0.12, rng=rng)

# Dorsal crest that leans to one side, and a throat of ribs under the thorax
for i, z in enumerate((1.7, 1.0, 0.2, -0.7, -1.6, -2.4)):
    h = (0.55, 0.85, 1.0, 0.95, 0.75, 0.5)[i]
    top = body.at(np.array([(4.7 - z) / 8.3]), np.array([0.25]))[0][0]
    spike(hull, top - vec(0, 0.12, 0), top + vec(0.10 + 0.05 * i, h, -h * 1.05), 0.17, bend=(0, 0.14, 0.10), sides=7)
for z in (1.6, 1.15, 0.7, 0.25, -0.2):
    pipe(hull, [(-0.85, 0.05, z + 0.1), (-0.6, -0.52, z), (0.0, -0.80, z - 0.12), (0.6, -0.52, z), (0.85, 0.05, z + 0.1)],
         0.075, 6, SHELL, smooth=1)  # fmt: skip
for s in (-1, 1):
    pipe(hull, [(s * 0.5, 0.75, 2.6), (s * 0.95, 0.95, 1.6), (s * 1.15, 0.85, 0.4), (s * 0.95, 0.7, -1.2), (s * 0.55, 0.55, -2.8)],
         0.07, 6, SINEW, smooth=1)  # fmt: skip
    # Stumps that stay when a wing is torn off
    stump = Sweep([((s * 0.75, 0.42, 0.25), 0.62, 0.46), ((s * 1.45, 0.56, 0.05), 0.52, 0.36)])
    core(hull, stump, 12, 3, 1.0)
    band(hull, stump, 0.90, 0.99, 12, 0.80)
# Small legs folded under the belly
for s, z, k in ((1, 1.9, 1.0), (-1, 1.7, 0.85), (1, 0.6, 0.9), (-1, 0.3, 1.1)):
    leg = Sweep([((s * 0.5, -0.35, z), 0.13, 0.12), ((s * 0.95 * k, -0.85 * k, z + 0.25), 0.13, 0.10),
                 ((s * 0.62 * k, -1.30 * k, z - 0.75), 0.02, 0.02)])  # fmt: skip
    shells(hull, leg, [0.0, 0.46, 1.0], count=7, flare=0.18, rng=rng)


# --- wings ----------------------------------------------------------------------------------


def wing(side, blades, tip):
    s = side
    geo = Geo()
    spar = Sweep(
        [
            ((s * 1.30, 0.54, 0.05), 0.55, 0.36),
            ((s * 2.70, 1.02, -0.55), 0.50, 0.30),
            ((s * 4.40, 0.98, -0.35), 0.46, 0.24),
            ((s * 6.00, 0.55, 0.85), 0.42, 0.19),
            ((s * 6.90, 0.02, 2.55), 0.30, 0.13),
            (tip, 0.02, 0.02),
        ],
        keel=1.3,
    )
    core(geo, spar, 9, 12, 0.85, code=MACHINERY)
    shells(geo, spar, [0.0, 0.11, 0.22, 0.34, 0.46, 0.58, 0.70, 0.82, 1.0], count=12, flare=0.14, rng=rng, glow=True)
    for a, out, length, droop, width in blades:
        root = spar.centre(a)[0]
        end = root + vec(s * out, droop, -length)
        blade = Sweep(
            [
                (root + vec(0, -0.02, 0.10), width * 0.75, 0.12),
                (root + (end - root) * 0.35 + vec(s * 0.10, 0.10, 0), width, 0.085),
                (root + (end - root) * 0.72 + vec(s * 0.12, 0.08, 0), width * 0.78, 0.06),
                (end, 0.03, 0.015),
            ],
            keel=1.0,
        )
        core(geo, blade, 8, 6, 0.8, code=SINEW)
        shells(geo, blade, [0.0, 0.30, 0.60, 1.0], count=10, flare=0.10, rng=rng, glow=True)
    # Thorns on the leading edge
    for a in (0.38, 0.52, 0.66):
        p = spar.centre(a)[0]
        _, out, _ = spar.axes(a)
        out = out[0] * (1 if out[0][2] > 0 else -1)
        spike(geo, p + out * 0.25, p + out * 0.72 + vec(s * 0.28, 0.02, 0.10), 0.12)
    return geo, spar


right, _ = wing(
    1,
    [(0.24, 0.35, 3.3, -0.35, 0.50), (0.44, 0.75, 3.9, -0.55, 0.52), (0.62, 1.05, 3.3, -0.75, 0.44)],
    (6.85, -0.42, 4.75),
)
left, _ = wing(
    -1,
    [(0.20, 0.25, 2.9, -0.30, 0.42), (0.36, 0.55, 3.8, -0.45, 0.46), (0.52, 0.85, 4.2, -0.65, 0.46), (0.67, 0.95, 3.0, -0.8, 0.36)],
    (-6.55, -0.50, 4.30),
)

# Lance cannon grown into the right wing: a horn of rings around a glowing bore
m = look((3.55, 0.42, 0.10), (0, -0.02, 1))
rings, codes, wear = [(-1.1, 0.10), (-0.7, 0.26)], [SINEW], [0, 0]
for i in range(6):
    z, r = -0.7 + i * 0.52, 0.27 - i * 0.026
    rings += [(z + 0.04, r), (z + 0.40, r * 1.20), (z + 0.44, r * 0.86)]
    codes += [SHELL, SHELL, SINEW]
rings += [(2.62, 0.115), (2.50, 0.09)]
codes += [SHELL, SINEW]
codes = codes[: len(rings) - 1]
lathe(right, rings, m, 12, codes=codes, cap=(True, False), tone=0.6)
lathe(right, [(2.30, 0.10), (2.52, 0.095), (2.56, 0.0)], m, 10, STRIP, emit=[0.4, 1, 1], cap=(False, False))
grip = Sweep([((3.55, 0.95, -0.55), 0.24, 0.20), ((3.55, 0.55, -0.30), 0.26, 0.22)], up=(0, 0, 1))
core(right, grip, 9, 3, 1.0)

# Hook under the left wing
hook = Sweep(
    [
        ((-3.3, 0.78, -0.45), 0.26, 0.22),
        ((-3.7, 0.05, -0.10), 0.27, 0.19),
        ((-3.75, -0.55, 0.85), 0.22, 0.15),
        ((-3.25, -0.70, 2.35), 0.02, 0.02),
    ],
    up=(1, 0, 0), keel=1.3,
)  # fmt: skip
core(left, hook, 9, 8, 0.85)
shells(left, hook, [0.0, 0.22, 0.44, 0.66, 1.0], count=10, flare=0.17, rng=rng, glow=True)
model.part("wing_r").add(right)
model.part("wing_l").add(left)

# --- engine ---------------------------------------------------------------------------------

engine = model.part("engine")
tail = Sweep([((0, 0.12, -3.00), 0.70, 0.62), ((0, 0.10, -3.90), 0.86, 0.72), ((0, 0.08, -4.70), 0.62, 0.55)])
core(engine, tail, 12, 4, 0.9, code=MACHINERY)
shells(engine, tail, [0.0, 0.5, 1.0], count=16, flare=0.10, rng=rng, glow=True, end=False)
maw(engine, (0.0, 0.16, -4.95), (0, 0.02, -1), 0.60, petals=7, sides=16, rng=rng)
maw(engine, (0.82, -0.18, -4.30), (0.12, -0.05, -1), 0.34, petals=5, sides=10, rng=rng, plain=True)
maw(engine, (-0.86, -0.10, -4.15), (-0.12, -0.03, -1), 0.30, petals=5, sides=10, rng=rng, plain=True)
for x, y, dx, dy in ((0.35, 0.72, 0.35, 0.9), (-0.45, 0.66, -0.55, 0.65), (0.1, -0.5, 0.1, -0.6)):
    spike(engine, (x, y, -3.6), (x + dx, y + dy, -5.9), 0.16, bend=(dx * 0.3, dy * 0.3, 0), sides=7)

model.point("muzzle_lance", (3.55, 0.36, 2.75), (0, 0, 1))
model.point("muzzle_jaw", (0.1, -0.4, 6.3), (0, 0, 1))
model.point("exhaust_1", (0, 0.16, -5.5), (0, 0, -1), 0.52)
model.point("exhaust_2", (0.86, -0.18, -4.7), (0.12, -0.05, -1), 0.28)
model.point("exhaust_3", (-0.90, -0.10, -4.5), (-0.12, -0.03, -1), 0.25)
model.point("smoke_hull", (0, 1.3, 0.0), (0, 1, 0))
model.point("smoke_engine", (0, 0.8, -3.8), (0, 1, -0.5))
model.point("smoke_wing_r", (1.9, 0.9, -0.3), (0, 1, 0))
model.point("smoke_wing_l", (-1.9, 0.9, -0.3), (0, 1, 0))
model.finish(ao_distance=1.6, spill=1.0)
