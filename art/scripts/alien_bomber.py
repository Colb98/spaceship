"""Builds the alien bomber: a gravid whale with torpedoes for calves.

    /Applications/Blender.app/Contents/MacOS/Blender --background --python art/scripts/alien_bomber.py

A fat, blunt body under a roof of heavy scales. Ribs hold a burning pouch under it with six
torpedoes on the outside; two fat engines sit on thick arms. From the front it is three circles
and a glowing belly. Zones: hull, bay, engine_l, engine_r.
"""

import math
import os
import sys

import numpy as np

sys.dont_write_bytecode = True
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from alienkit import Blade, Sweep, band, blade, core, eye, maw, pores, rib, scales, seam_light, shells, spike  # noqa: E402
from shipkit import (  # noqa: E402
    HEART, HORN, MACHINERY, SHELL, SINEW, STRIP, Geo, Model, lathe, look, pipe, vec,
)  # fmt: skip

model = Model("alien_bomber")
rng = np.random.default_rng(14)


def shade():
    return float(np.clip(rng.normal(0.5, 0.22), 0, 1))


# --- body -----------------------------------------------------------------------------------

hull = model.part("hull")
body = Sweep(
    [
        ((0, -0.20, 14.9), 1.3, 1.1),
        ((0, 0.00, 13.6), 2.5, 2.05),
        ((0, 0.15, 11.8), 3.6, 2.95),
        ((0, 0.30, 9.2), 4.3, 3.7),
        ((0, 0.40, 4.5), 4.7, 4.3),
        ((0, 0.40, -0.5), 4.7, 4.3),
        ((0, 0.30, -5.5), 4.1, 3.7),
        ((0, 0.10, -9.8), 2.9, 2.6),
        ((0, 0.00, -12.6), 1.7, 1.45),
        ((0, -0.05, -14.3), 0.35, 0.3),
    ],
    keel=1.02,
)
core(hull, body, 16, 10, 0.93, code=MACHINERY, a1=0.95)
# Belly: plain folds of hide. Back: scales that grow towards the shoulders.
folds = [0.0, 0.11, 0.23, 0.35, 0.48, 0.61, 0.74, 0.86, 1.0]
shells(hull, body, folds, count=16, flare=0.035, rng=rng, code=SHELL, lip=0.04, light=True)
scales(hull, body, [0.05, 0.14, 0.235, 0.335, 0.44, 0.55, 0.66, 0.77, 0.87, 0.95], lambda i: (4, 4, 5, 5, 5, 5, 5, 4, 3)[i], rng,
       thick=0.22, rise=0.46, b0=0.015, b1=0.485, point=0.42, step=0.0625, bevel=0.07)  # fmt: skip
# Light between the back and the belly, broken into dashes; pores below it
for s in (0, 1):
    for a0, a1 in ((0.13, 0.24), (0.27, 0.45), (0.48, 0.66), (0.69, 0.80)):
        b = 0.985 if s == 0 else 0.515
        seam_light(hull, body, [(a, b + 0.004 * math.sin(a * 40)) for a in np.linspace(a0, a1, 6)], 0.22, 0.8, lift=0.16)
    low = [(a, (0.955 if s == 0 else 0.545) + rng.uniform(-0.008, 0.008)) for a in np.linspace(0.12, 0.82, 22)]
    pores(hull, body, low, rng, size=0.16, lift=0.14, lit=0.75)
# Spine: a crest of low horns
for a in (0.24, 0.335, 0.44, 0.55, 0.66, 0.77):
    p = body.at(np.array([a]), np.array([0.25]))[0][0]
    h = 1.1 * math.sin(math.pi * (a * 0.9 + 0.12))
    spike(hull, p - vec(0, 0.2, -0.3), p + vec(0.06, h, -h * 1.7), 0.38, code=HORN, bend=(0, 0.25, 0.12), sides=7)

# Blunt head: brow, a row of unequal eyes, two short tusks that point down
for s in (1, -1):
    brow = Blade(
        [((s * 0.15, 1.35, 14.2), (s * 0.10, 2.9, 10.8), 0.55), ((s * 1.75, 1.15, 14.0), (s * 2.0, 2.6, 10.9), 0.50),
         ((s * 3.0, 0.35, 12.9), (s * 3.7, 1.3, 10.3), 0.36), ((s * 3.9, -0.55, 11.0), (s * 4.1, -0.2, 9.6), 0.10)],
        up=(0, 1, 0.3), keel=1.1,
    )  # fmt: skip
    blade(hull, brow, 12, 7, SHELL, 0.62)
    seam_light(hull, brow, [(a, 0.97) for a in np.linspace(0.06, 0.85, 9)], 0.10, 0.9, lift=0.05)
    tusk = Sweep([((s * 1.7, -0.9, 12.6), 0.62, 0.52), ((s * 2.2, -1.8, 14.0), 0.52, 0.42), ((s * 2.0, -2.8, 15.0), 0.33, 0.27), ((s * 1.4, -3.5, 15.6), 0.03, 0.03)], keel=1.1)
    core(hull, tusk, 9, 6, 0.84)
    shells(hull, tusk, [0.0, 0.3, 0.62, 1.0], count=10, flare=0.10, rng=rng, code=HORN, light=True)
# Eyes far out on the sides, three on one and one on the other
for a, b, size in ((0.105, 0.03, 0.52), (0.085, 0.475, 0.36), (0.118, 0.500, 0.27), (0.150, 0.522, 0.20)):
    p, n = (r[0] for r in body.at(a, b))
    eye(hull, p + n * 0.62, n * 0.8 + vec(0, 0, 0.75), size, sides=12)
    lathe(hull, [(-0.9, size * 1.5), (-0.1, size * 1.15)], look(p + n * 0.62, n * 0.8 + vec(0, 0, 0.75)), 10, SINEW, cap=(False, False))
# Closed snout: fangs that interlock over a throat with a little heat left in it
snout = look((0, -0.30, 14.5), (0, -0.10, 1))
lathe(hull, [(-1.0, 1.7), (0.0, 1.62), (0.45, 1.30), (0.40, 1.0), (-0.3, 0.75)], snout, 16, codes=[SHELL, SHELL, SINEW, SINEW], cap=(False, False), squash=(1.12, 0.9))
lathe(hull, [(-0.4, 0.8), (-0.1, 0.62), (-0.05, 0.0)], snout, 12, STRIP, emit=[0.10, 0.18, 0.35], cap=(False, False))
for i in range(7):
    t = 2 * math.pi * (i + 0.25 + rng.uniform(-0.1, 0.1)) / 7
    o = snout[:3, 0] * math.cos(t) * 1.1 + snout[:3, 1] * math.sin(t) * 0.9
    f, c = snout[:3, 2], snout[:3, 3]
    long = 1.0 + 0.35 * (i % 2)
    rib(hull, [c + o * 1.45 - f * 0.3, c + o * 1.36 + f * 0.45, c + o * 0.85 + f * 1.0 * long, c + o * 0.22 + f * 1.25 * long], 0.34, 0.20, rng, breaks=2, count=7, up=tuple(o))

# Tail gun: a stinger turret on the back
lathe(hull, [(-0.6, 1.25), (0.15, 1.2), (0.5, 0.95), (0.62, 0.5), (0.64, 0.0)], look((0, 2.45, -8.3), (0, 1, -0.32), (0, 0, 1)), 14, codes=[SHELL, SHELL, SINEW, SHELL], cap=(False, False), tone=0.6)
for s in (1, -1):
    gun = Sweep([((s * 0.42, 2.85, -8.1), 0.34, 0.34), ((s * 0.44, 3.05, -9.3), 0.26, 0.26), ((s * 0.34, 3.0, -10.7), 0.13, 0.13)])
    shells(hull, gun, [0.0, 0.3, 0.6, 1.0], count=9, flare=0.18, rng=rng, light=True, end=False)
    lathe(hull, [(-0.2, 0.10), (0.02, 0.10), (0.05, 0.0)], look((s * 0.34, 3.0, -10.7), (0, 0, -1)), 9, STRIP, emit=[0.5, 0.9, 1], cap=(False, False))

# Two short flukes at the tail
for s in (1, -1):
    fluke = Blade(
        [((s * 0.9, 0.1, -9.6), (s * 0.7, 0.0, -12.4), 0.7), ((s * 2.6, 0.35, -11.2), (s * 2.3, 0.3, -13.3), 0.42),
         ((s * 4.3, 0.3, -13.2), (s * 4.1, 0.3, -14.0), 0.16), ((s * 5.1, 0.1, -14.9), (s * 5.05, 0.1, -15.1), 0.03)], keel=1.2,
    )  # fmt: skip
    core(hull, fluke, 9, 6, 0.8)
    shells(hull, fluke, [0.0, 0.32, 0.64, 1.0], count=11, flare=0.07, rng=rng, glow=True, light=True)
    # Arms that carry the engines; they stay when an engine dies
    arm = Sweep([((s * 3.0, 0.7, -2.6), 2.0, 1.25), ((s * 4.9, 0.95, -3.8), 1.65, 1.02), ((s * 6.7, 0.45, -5.0), 1.5, 0.95)], keel=1.25)
    core(hull, arm, 12, 5, 0.9, code=MACHINERY)
    shells(hull, arm, [0.0, 0.5, 1.0], count=12, flare=0.08, rng=rng, glow=False, end=False, light=True)
    for dz, dy in ((1.3, 0.1), (-1.1, -0.2)):
        pipe(hull, [(s * 3.7, dy - 1.0, -2.4 + dz), (s * 5.2, dy - 1.15, -3.4 + dz), (s * 6.8, dy - 0.5, -4.6 + dz)], 0.18, 7, SINEW, smooth=1)

# --- bay ------------------------------------------------------------------------------------

bay = model.part("bay")
CENTRE = vec(0, -4.15, 2.0)
pouch = Sweep([(CENTRE + (0, 0.5, 4.6), 0.5, 0.4), (CENTRE + (0, 0.05, 3.2), 1.75, 1.6), (CENTRE + (0, -0.05, 0.6), 2.35, 2.35),
               (CENTRE + (0, -0.05, -1.6), 2.1, 2.1), (CENTRE + (0, 0.35, -3.6), 0.8, 0.7)], keel=1.0)  # fmt: skip
isle = Geo.new_isle()
rings = [bay.verts(pouch.ring(a, 18), 0, 0.9) for a in np.linspace(0, 1, 9)]
for one, two in zip(rings, rings[1:]):
    bay.strip(one, two, HEART, isle)
bay.face(rings[0], SINEW, isle)
bay.face(rings[-1], SINEW, isle)
# Lips of hide where the pouch hangs from the belly
for s in (1, -1):
    lip = Blade([((s * 1.0, -3.0, 6.9), (s * 0.5, -3.6, 6.9), 0.3), ((s * 3.3, -2.6, 4.2), (s * 2.1, -4.2, 4.2), 0.8), ((s * 3.6, -2.4, 0.8), (s * 2.3, -4.1, 0.8), 0.9),
                 ((s * 2.9, -2.5, -1.8), (s * 1.6, -4.0, -1.8), 0.7), ((s * 0.8, -2.9, -3.6), (s * 0.4, -3.4, -3.6), 0.2)], up=(s, 0.6, 0), keel=1.0)  # fmt: skip
    blade(bay, lip, 12, 10, SHELL, 0.5)
# Torpedoes in the grip of the ribs
for k, degrees in enumerate((-158, -124, -90, -56, -22)):
    t = math.radians(degrees)
    out = vec(math.cos(t), math.sin(t), 0)
    p = CENTRE + out * 2.72 + (0, 0, 0.5 + 0.35 * (k % 2) - 0.7 * (k in (0, 4)))
    long = 1.0 if k != 2 else 1.12
    m = look(p, (0, -0.02, 1))
    lathe(bay, [(-2.0 * long, 0.24), (-1.75 * long, 0.52), (-0.55, 0.62), (-0.48, 0.52), (-0.30, 0.52), (-0.24, 0.62), (0.90, 0.60),
                (0.95, 0.52), (1.65 * long, 0.36), (2.25 * long, 0.0)], m, 10,
          codes=[SINEW, SHELL, SINEW, STRIP, SINEW, SHELL, SINEW, HORN, HORN],
          emit=[0, 0, 0, 0.8, 0.8, 0, 0, 0, 0, 0], cap=(True, False), tone=shade())  # fmt: skip
    for j in range(3):
        u = t + math.radians(-60 + 60 * j)
        o = vec(math.cos(u), math.sin(u), 0)
        spike(bay, p + o * 0.45 - (0, 0, 1.3 * long), p + o * 0.95 - (0, 0, 2.5 * long), 0.17, bend=o * 0.12, sides=5)
# Ribs: horn claws from the belly around the pouch
for z, reach in ((4.3, 0.86), (2.55, 1.0), (0.75, 1.0), (-1.0, 0.86)):
    for s in (1, -1):
        r = 3.45 * reach
        path = [CENTRE + (s * r * 0.86, 1.75, z - 2.0 + 0.2), CENTRE + (s * r * 1.02, 0.2, z - 2.0 + 0.1), CENTRE + (s * r * 0.80, -1.75 * reach, z - 2.0),
                CENTRE + (s * r * 0.12, -3.35 * reach, z - 2.0 - 0.2)]  # fmt: skip
        rib(bay, path, 0.30, 0.24, rng, breaks=2, count=7, up=(0, 0, 1), flare=0.10)

# --- engines --------------------------------------------------------------------------------


def engine(s):
    geo = Geo()
    pod = Sweep(
        [((s * 8.0, 0.0, 0.4), 0.7, 0.7), ((s * 8.0, 0.05, -1.2), 1.9, 1.85), ((s * 8.0, 0.05, -3.8), 2.5, 2.45), ((s * 8.0, 0.0, -6.8), 2.45, 2.4),
         ((s * 8.0, 0.0, -9.2), 2.0, 2.0)], keel=1.02)  # fmt: skip
    core(geo, pod, 14, 7, 0.88, code=MACHINERY, a1=0.82)
    shells(geo, pod, [0.0, 0.18, 0.42, 0.66, 0.92], count=14, flare=0.07, rng=rng, glow=True, end=False, light=True)
    maw(geo, (s * 8.0, 0.0, -9.3), (0, 0, -1), 1.75, petals=6, sides=16, rng=rng, claws=HORN, reach=0.62, light=True)
    # Horn beak in front, three blades around the pod
    rib(geo, [(s * 8.0, 0.1, -0.4), (s * 8.0, 0.25, 1.0), (s * 7.9, 0.1, 2.1), (s * 7.7, -0.3, 3.0)], 0.6, 0.5, rng, breaks=2, count=8, up=(0, 1, 0))
    for degrees, long in ((72, 1.0), (-35, 0.8), (-115, 0.62)):
        t = math.radians(degrees)
        out = vec(s * math.cos(t), math.sin(t), 0)
        c = vec(s * 8.0, 0, 0)
        fin = Blade([(c + out * 2.0 + (0, 0, -3.0), c + out * 2.0 + (0, 0, -7.4), 0.55), (c + out * (2.0 + 1.5 * long) + (0, 0, -5.4), c + out * (2.0 + 1.5 * long) + (0, 0, -8.6), 0.32),
                     (c + out * (2.0 + 2.9 * long) + (0, 0, -8.6), c + out * (2.0 + 2.9 * long) + (0, 0, -9.4), 0.06)], up=np.cross(out, (0, 0, 1)), keel=1.2)  # fmt: skip
        core(geo, fin, 8, 5, 0.8)
        shells(geo, fin, [0.0, 0.45, 1.0], count=8, flare=0.06, rng=rng, glow=True, light=True)
    band(geo, pod, 0.655, 0.675, 14, 0.99, emit=0.7)
    return geo


model.part("engine_r").add(engine(1))
model.part("engine_l").add(engine(-1))

model.point("muzzle_bay", (0, -6.2, 5.0), (0, -0.3, 1))
model.point("muzzle_tail", (0, 3.0, -10.9), (0, 0, -1))
for side, s in (("r", 1), ("l", -1)):
    model.point(f"exhaust_{side}", (s * 8.0, 0, -10.0), (0, 0, -1), 1.45)
    model.point(f"smoke_engine_{side}", (s * 8.0, 2.4, -5.0), (0, 1, -0.4))
model.point("smoke_bay", (0, -5.5, 0.5), (0, -1, -0.5))
model.point("smoke_hull", (0, 4.6, -1.0), (0, 1, -0.4))
model.finish(ao_distance=2.6, spill=1.0)
