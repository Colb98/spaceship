"""Builds the alien drone: a crab-like hunter that flies in swarms.

    /Applications/Blender.app/Contents/MacOS/Blender --background --python art/scripts/alien_drone.py

One burning eye between two scythes that reach forward. The right scythe is longer and carries
a second claw; no two sides of an alien are alike. From 300 m it reads as a crescent with a
light in the middle.
"""

import os
import sys

import numpy as np

sys.dont_write_bytecode = True
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from alienkit import Sweep, core, eye, maw, shells, spike  # noqa: E402
from shipkit import MACHINERY, SINEW, Model, pipe, vec  # noqa: E402

model = Model("alien_drone")
geo = model.part("hull")
rng = np.random.default_rng(5)

# Body: a humped carapace, low at the front
body = Sweep(
    [
        ((0, 0.06, 1.05), 0.34, 0.26),
        ((0, 0.12, 0.45), 0.66, 0.50),
        ((0, 0.16, -0.35), 0.78, 0.60),
        ((0, 0.10, -1.10), 0.58, 0.44),
        ((0, 0.02, -1.75), 0.30, 0.24),
    ],
    keel=1.05,
)
core(geo, body, 12, 8, 0.88, code=MACHINERY)
shells(geo, body, [0.0, 0.17, 0.36, 0.56, 0.78, 1.0], count=16, flare=0.12, rng=rng, glow=True, end=False)

eye(geo, (0, 0.05, 1.12), (0, -0.05, 1), 0.33, sides=18)
# Brow and jaw close around the eye
for x, y, tip in ((-0.34, 0.30, (-0.12, 0.42, 1.72)), (0.34, 0.30, (0.14, 0.44, 1.66)), (0.0, -0.32, (0.05, -0.30, 1.62))):
    spike(geo, (x, y, 0.75), tip, 0.17, bend=(x * 0.4, y * 0.35, 0.05), sides=7)


def scythe(side, reach, drop, lean):
    """Arm that sweeps out, then forward to a point."""
    s = side
    arm = Sweep(
        [
            ((s * 0.45, 0.16, -0.35), 0.34, 0.24),
            ((s * 1.08, 0.34 + lean, -0.72), 0.36, 0.20),
            ((s * 1.84, 0.30 + lean, -0.58), 0.36, 0.17),
            ((s * 2.40, 0.10 + lean, 0.22), 0.33, 0.12),
            ((s * 2.50, -0.06 + drop, 1.20), 0.21, 0.08),
            ((s * 2.16, -0.16 + drop, reach), 0.02, 0.015),
        ],
        keel=1.35,
    )
    core(geo, arm, 10, 12, 0.84)
    shells(geo, arm, [0.02, 0.17, 0.32, 0.47, 0.62, 0.77, 1.0], count=12, flare=0.15, rng=rng, glow=True)
    # Thorns along the outer edge
    for a, size in ((0.34, 0.34), (0.49, 0.42), (0.64, 0.30)):
        p = arm.centre(a)[0]
        _, out, _ = arm.axes(a)
        out = out[0] * (1 if out[0][0] * s > 0 else -1)
        spike(geo, p + out * 0.18, p + out * (0.22 + size * 0.75) + vec(0, 0.02, -size * 1.0), 0.09)
    return arm


right = scythe(1, 2.62, 0.0, 0.02)
left = scythe(-1, 2.20, 0.08, 0.10)

# Second claw under the right arm holds the gun
claw = Sweep(
    [
        ((0.55, -0.12, -0.20), 0.20, 0.17),
        ((1.15, -0.40, 0.05), 0.22, 0.15),
        ((1.45, -0.52, 0.80), 0.17, 0.12),
        ((1.28, -0.50, 1.85), 0.02, 0.02),
    ],
    keel=1.2,
)
core(geo, claw, 9, 8, 0.84)
shells(geo, claw, [0.0, 0.26, 0.52, 1.0], count=10, flare=0.16, rng=rng, glow=True)
# Vestigial leg on the left
leg = Sweep([((-0.5, -0.15, -0.3), 0.15, 0.13), ((-0.95, -0.55, -0.55), 0.13, 0.10), ((-0.85, -0.85, -1.25), 0.02, 0.02)])
shells(geo, leg, [0.0, 0.45, 1.0], count=8, flare=0.18, rng=rng)

# Tendons from the body to the arms
for s in (-1, 1):
    pipe(geo, [(s * 0.35, 0.55, -0.45), (s * 0.95, 0.72, -0.85), (s * 1.6, 0.52, -0.95), (s * 2.0, 0.40, -0.62)], 0.045, 6,
         SINEW, smooth=1)  # fmt: skip
    pipe(geo, [(s * 0.3, -0.25, -0.5), (s * 0.9, -0.05, -0.9), (s * 1.5, 0.1, -0.9), (s * 1.9, 0.2, -0.6)], 0.035, 6,
         SINEW, smooth=1)  # fmt: skip

# Dorsal crest, tail engine
for z, h in ((-0.15, 0.36), (-0.62, 0.48), (-1.08, 0.36)):
    spike(geo, (0.02, 0.56 - abs(z + 0.4) * 0.1, z), (0.05, 0.62 + h, z - 0.55), 0.13, bend=(0, 0.08, 0.04))
maw(geo, (0, 0.02, -1.85), (0, 0, -1), 0.30, petals=6, sides=14, rng=rng)

model.point("muzzle_claw", (1.28, -0.5, 1.9), (0, 0, 1))
model.point("muzzle_eye", (0, 0.05, 1.5), (0, 0, 1))
model.point("exhaust_tail", (0, 0.02, -2.1), (0, 0, -1), 0.26)
model.point("smoke_hull", (0, 0.7, -0.4), (0, 1, 0))
model.finish(ao_distance=1.0, spill=1.0)
