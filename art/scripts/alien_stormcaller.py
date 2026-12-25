"""Builds the alien stormcaller: a horseshoe crab with a lightning tower on its back.

    /Applications/Blender.app/Contents/MacOS/Blender --background --python art/scripts/alien_stormcaller.py

A low, broad shell with a fork of two conductor horns in front and grounding whips behind. On the
back stands the coil: a stack of horn rings around a column of plasma, a wide torus on top and a
crown of five hooks. From every side the tower gives it away. Zones: hull, coil.
"""

import math
import os
import sys

import numpy as np

sys.dont_write_bytecode = True
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from alienkit import Blade, Sweep, blade, core, eye, maw, rib, seam_light, shells, spike  # noqa: E402
from shipkit import HEART, HORN, MACHINERY, SHELL, SINEW, STRIP, Model, Tube, lathe, look, pipe, plate  # noqa: E402

model = Model("alien_stormcaller")
rng = np.random.default_rng(77)
hull = model.part("hull")


def shade():
    return float(np.clip(rng.normal(0.5, 0.2), 0, 1))


# --- body -----------------------------------------------------------------------------------

body = Sweep(
    [
        ((0, -0.15, 8.3), 0.75, 0.45),
        ((0, -0.05, 6.6), 1.75, 0.98),
        ((0, 0.10, 3.6), 2.45, 1.42),
        ((0, 0.18, 0.2), 2.55, 1.62),
        ((0, 0.10, -3.4), 2.10, 1.40),
        ((0, 0.00, -6.2), 1.35, 1.00),
        ((0, -0.05, -8.2), 0.75, 0.62),
    ],
    keel=1.35,
)
core(hull, body, 14, 10, 0.88, code=MACHINERY, a1=0.95)
shells(hull, body, [0.0, 0.10, 0.23, 0.38, 0.54, 0.69, 0.84, 1.0], count=18, flare=0.07, rng=rng, glow=True)
# Skirt: overlapping lappets along both flanks, broad in front, pointed behind
for s in (1, -1):
    for i in range(5):
        z = 5.6 - i * 2.45
        w = (0.85, 1.35, 1.45, 1.25, 0.95)[i]
        x = (1.35, 1.95, 2.10, 1.80, 1.20)[i]
        leaf = Blade(
            [
                ((s * x, 0.42, z + 1.35), (s * x, 0.30, z - 1.45), 0.42, 0.10),
                ((s * (x + w * 0.62), 0.02, z + 0.75), (s * (x + w * 0.60), -0.12, z - 1.95), 0.30, 0.14),
                ((s * (x + w), -0.62, z - 0.55), (s * (x + w * 0.96), -0.72, z - 2.55), 0.18, 0.06),
                ((s * (x + w * 1.02), -1.05, z - 2.75), (s * (x + w * 0.98), -1.08, z - 3.05), 0.03),
            ],
            keel=1.1,
        )  # fmt: skip
        blade(hull, leaf, 12, 8, SHELL, shade())
        seam_light(hull, leaf, [(a, 0.44) for a in np.linspace(0.12, 0.84, 8)], 0.07, 0.8, lift=0.03)
    # Conductor horns in front
    horn = rib(hull, [(s * 0.95, -0.10, 6.3), (s * 1.95, 0.0, 7.9), (s * 2.10, 0.12, 9.4), (s * 1.55, 0.20, 10.6), (s * 0.85, 0.22, 11.2)],
               0.38, 0.30, rng, breaks=5, count=10, up=(0, 1, 0), flare=0.14, glow=True)  # fmt: skip
    seam_light(hull, horn, [(a, 0.5 if s < 0 else 0.0) for a in np.linspace(0.30, 0.92, 9)], 0.10, 1.0, lift=0.04)
    # Tendons over the shoulders to the foot of the tower
    pipe(hull, [(s * 0.9, 0.9, 6.0), (s * 1.35, 1.45, 3.6), (s * 1.15, 1.75, 1.2), (s * 0.7, 1.75, -0.4)], 0.11, 6, SINEW, smooth=1)
    maw(hull, (s * 0.98, -0.12, -7.2), (s * 0.05, 0, -1), 0.60, petals=6, sides=12, rng=rng, claws=HORN, reach=0.7, light=True)
eye(hull, (0, -0.10, 8.35), (0, -0.05, 1), 0.44, sides=16)
eye(hull, (0.78, 0.22, 7.65), (0.55, 0.3, 1), 0.20, sides=10, emit=0.8)

# Grounding whips that trail behind
for x, y, z, dx, dy, long in ((0.0, 0.10, -7.6, 0.25, 0.55, 3.6), (0.62, -0.55, -6.6, 0.9, -0.7, 4.0), (-0.70, -0.50, -6.8, -0.7, -0.9, 3.4), (1.55, -0.2, -5.4, 1.5, -0.2, 3.6),
                              (-1.60, -0.2, -5.2, -1.6, 0.1, 4.0)):  # fmt: skip
    whip = Sweep([((x, y, z), 0.24, 0.22), ((x + dx * 0.55, y + dy * 0.15, z - long * 0.35), 0.17, 0.16), ((x + dx * 0.7, y + dy * 0.75, z - long * 0.7), 0.11, 0.10),
                  ((x + dx * 0.5, y + dy, z - long), 0.03, 0.03)], keel=1.0)  # fmt: skip
    shells(hull, whip, [0.0, 0.26, 0.5, 0.74, 1.0], count=7, flare=0.20, rng=rng, light=True, glow=True)

# Foot of the tower: a socket and four legs that stay when the coil is shot off
FOOT = look((0, 1.45, -2.0), (0, 1, -0.05), (0, 0, 1))
lathe(hull, [(-0.5, 2.0), (0.05, 1.75), (0.42, 1.45), (0.55, 1.15), (0.50, 0.85), (0.1, 0.7)], FOOT, 20,
      codes=[SHELL, SHELL, HORN, SINEW, SINEW], cap=(False, False), tone=0.6)  # fmt: skip
lathe(hull, [(0.0, 0.74), (0.22, 0.6), (0.26, 0.0)], FOOT, 12, STRIP, emit=[0.2, 0.4, 0.8], cap=(False, False))
for i in range(4):
    t = math.radians(45 + 90 * i)
    c, d = math.cos(t), math.sin(t)
    rib(hull, [(c * 2.0, 0.75, -2 + d * 2.9), (c * 2.05, 1.75, -2 + d * 2.55), (c * 1.55, 2.45, -2 + d * 1.75), (c * 1.12, 2.55, -2 + d * 1.2)], 0.34, 0.26, rng, breaks=3, count=8, up=(c, 0, d))

# --- coil ------------------------------------------------------------------------------------

coil = model.part("coil")
AXIS = look((0, 1.95, -2.0), (0, 1, -0.05), (0, 0, 1))


def along(h, r=0.0, t=0.0):
    return AXIS[:3, 3] + AXIS[:3, 2] * h + (AXIS[:3, 0] * math.cos(t) + AXIS[:3, 1] * math.sin(t)) * r


def torus(h, radius, tube, code, sides=24, around=8, inner=None, tone=0.5, tall=1.0):
    """Ring around the axis; `inner` lights the side that faces the column."""
    u = np.linspace(0, 2 * math.pi, around + 1) + math.pi / 2
    section = [(h + math.sin(x) * tube * tall, radius + math.cos(x) * tube) for x in u]
    codes = [code] * around
    emit = [0.0] * (around + 1)
    if inner is not None:  # sections run over the inside first
        for k in (1, 2):
            codes[k] = STRIP
        for k in (1, 2, 3):
            emit[k] = inner
    lathe(coil, section, AXIS, sides, codes=codes, emit=emit, cap=(False, False), tone=tone)


# Column of plasma, thicker where a ring squeezes it
lathe(coil, [(-0.1, 0.62), (0.45, 0.50), (0.95, 0.66), (1.45, 0.50), (1.95, 0.68), (2.45, 0.52), (3.1, 0.80), (3.7, 0.95)], AXIS, 16, HEART, emit=[1.0] * 8, cap=(False, False))
for k, (h, r, tube) in enumerate(((0.10, 1.32, 0.26), (0.72, 1.22, 0.22), (1.30, 1.18, 0.21), (1.88, 1.22, 0.22), (2.46, 1.36, 0.25))):
    torus(h, r, tube, HORN if k % 2 else SHELL, sides=20, around=8, inner=0.55 + 0.1 * k, tone=0.35 + 0.1 * k)
# The wide torus on top: segments of shell with sparks in the joints
HEAD = 3.45
torus(HEAD, 1.78, 0.52, SINEW, sides=24, around=10, tall=0.9)
cover = Tube(lambda z: 1.78 + 0.56 * np.sqrt(np.clip(1 - ((z - HEAD) / 0.56) ** 2, 0.02, 1)), AXIS)
for i in range(8):
    b0, b1 = i * 45 + 3.0, i * 45 + 42.0
    plate(coil, cover, [(HEAD - 0.44, b0 + 4), (HEAD - 0.44, b1 - 4), (HEAD + 0.05, b1), (HEAD + 0.50, b1 - 6), (HEAD + 0.50, b0 + 6), (HEAD + 0.05, b0)],
          [(0, -0.12, 0), (0, 0.05, 0.4), (0.05, 0.10, 0.6)], SHELL, da=0.22, db=13, tone=shade())  # fmt: skip
    p = along(HEAD, 2.26, math.radians(b1 + 1.5))
    o = p - along(HEAD, 0, 0)
    pipe(coil, [along(HEAD - 0.42, 2.02, math.radians(b1 + 1.5)), p + o * 0.03, along(HEAD + 0.42, 2.02, math.radians(b1 + 1.5))], 0.05, 4, SINEW)
# Cap: petals that close over the column, light in the middle
lathe(coil, [(HEAD + 0.15, 1.45), (HEAD + 0.55, 1.20), (HEAD + 0.80, 0.80), (HEAD + 0.78, 0.55), (HEAD + 0.55, 0.42)], AXIS, 20,
      codes=[SHELL, SHELL, HORN, SINEW], cap=(False, False), tone=0.55)  # fmt: skip
lathe(coil, [(HEAD + 0.55, 0.46), (HEAD + 0.90, 0.38), (HEAD + 1.12, 0.0)], AXIS, 12, STRIP, emit=[0.4, 0.8, 1.0], cap=(False, False))
# Crown: five hooks that spray the lightning, one broken short
for i in range(5):
    t = 2 * math.pi * i / 5 + 0.3
    long = 0.62 if i == 3 else 1.0
    path = [along(HEAD + 0.2, 1.55, t), along(HEAD + 0.75 * long, 2.05, t + 0.05), along(HEAD + 1.45 * long, 2.15, t + 0.10), along(HEAD + 2.15 * long, 1.75 if i != 3 else 2.0, t + 0.12)]
    hook = rib(coil, path, 0.27, 0.20, rng, breaks=3, count=8, up=tuple(AXIS[:3, 0] * math.cos(t) + AXIS[:3, 1] * math.sin(t)), flare=0.12)
    seam_light(coil, hook, [(a, 0.75) for a in np.linspace(0.25, 0.85, 7)], 0.07, 1.0, lift=0.03)
# Stays outside the rings
for i in range(5):
    t = 2 * math.pi * (i + 0.5) / 5 + 0.3
    rib(coil, [along(-0.25, 1.35, t), along(0.7, 1.62, t), along(1.9, 1.66, t), along(3.0, 1.85, t), along(3.5, 2.30, t)], 0.17, 0.14, rng, breaks=4, count=6,
        up=tuple(AXIS[:3, 0] * math.cos(t) + AXIS[:3, 1] * math.sin(t)), flare=0.12)  # fmt: skip
    spike(coil, along(1.0, 1.66, t), along(1.55, 2.15, t), 0.09, code=HORN, sides=5)

model.point("muzzle_coil", (0, 4.6, 0.4), (0, 0, 1))
model.point("exhaust_1", (1.0, -0.12, -7.7), (0.05, 0, -1), 0.5)
model.point("exhaust_2", (-1.0, -0.12, -7.7), (-0.05, 0, -1), 0.5)
model.point("smoke_coil", (0, 2.2, -2.0), (0, 1, 0))
model.point("smoke_hull", (0, 1.6, 2.4), (0, 1, 0))
model.finish(ao_distance=1.6, spill=1.0)
