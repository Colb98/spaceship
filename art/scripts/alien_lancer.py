"""Builds the alien lancer: a sniper drawn like a bow around a crystal.

    /Applications/Blender.app/Contents/MacOS/Blender --background --python art/scripts/alien_lancer.py

A cut gem in the grip of four horn prongs, a long barrel of rings behind it, raw crystals that
grow out of the back and two tall limbs, one up and one down, like a bow at full draw. From the
side it is an arrow on a bow, from the front a thin upright line with a star in the middle.
Zones: hull, lens.
"""

import math
import os
import sys

import numpy as np

sys.dont_write_bytecode = True
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from alienkit import Blade, Sweep, band, cluster, core, crystal, eye, facet, maw, rib, seam_light, shells, spike  # noqa: E402
from shipkit import HORN, MACHINERY, SHELL, SINEW, STRIP, Geo, Model, lathe, look, pipe, vec  # noqa: E402

model = Model("alien_lancer")
rng = np.random.default_rng(52)
hull = model.part("hull")

# --- body: a waisted barrel, thick at the shoulders ------------------------------------------

body = Sweep(
    [
        ((0, 0.0, 7.6), 0.95, 0.95),
        ((0, 0.0, 6.0), 1.15, 1.25),
        ((0, 0.0, 3.6), 0.95, 1.10),
        ((0, 0.0, 1.0), 1.15, 1.45),
        ((0, 0.0, -2.0), 1.55, 2.00),
        ((0, 0.0, -5.0), 1.45, 1.80),
        ((0, 0.0, -7.8), 0.95, 1.10),
    ],
    keel=1.12,
)
core(hull, body, 14, 14, 0.84, code=MACHINERY, a1=0.95)
shells(hull, body, [0.0, 0.08, 0.17, 0.26, 0.35, 0.45, 0.57, 0.70, 0.84, 1.0], count=16, flare=0.10, rng=rng, end=False)
for a in (0.17, 0.26, 0.35):  # coils of the barrel, brighter towards the lens
    band(hull, body, a - 0.004, a + 0.012, 16, 0.97, emit=1.0 - a)
for b in (0.0, 0.5):
    seam_light(hull, body, [(a, b + 0.008 * math.sin(a * 30)) for a in np.linspace(0.44, 0.92, 12)], 0.12, 0.9, lift=0.16)

# Collar in front: sockets of the four prongs around a lit bore that feeds the lens
front = look((0, 0, 7.3), (0, 0, 1))
lathe(hull, [(-0.8, 1.0), (0.0, 1.28), (0.45, 1.22), (0.62, 1.0), (0.55, 0.72), (0.1, 0.5)], front, 18,
      codes=[SHELL, SHELL, HORN, SINEW, SINEW], cap=(False, False), tone=0.6)  # fmt: skip
lathe(hull, [(0.05, 0.55), (0.30, 0.45), (0.62, 0.30), (0.95, 0.0)], front, 12, STRIP, emit=[0.3, 0.6, 0.9, 1.0], cap=(False, False))

# --- limbs of the bow ------------------------------------------------------------------------

for s, long in ((1, 1.0), (-1, 0.93)):
    limb = Blade(
        [
            ((0, s * 0.9, 1.6), (0, s * 1.0, -3.6), 1.25),
            ((0, s * 2.7 * long, 0.9), (0, s * 2.5 * long, -2.3), 0.80),
            ((0, s * 4.3 * long, -0.9), (0, s * 4.0 * long, -3.4), 0.52),
            ((0, s * 5.7 * long, -3.6), (0, s * 5.3 * long, -5.4), 0.30),
            ((0, s * 6.5 * long, -7.2), (0, s * 6.4 * long, -7.5), 0.04),
        ],
        up=(1, 0, 0), keel=1.25,
    )  # fmt: skip
    core(hull, limb, 10, 9, 0.84, code=MACHINERY)
    shells(hull, limb, [0.0, 0.19, 0.36, 0.52, 0.68, 1.0], count=14, flare=0.08, rng=rng, glow=True)
    # Sinew strings from the tips to the tail, the bow at full draw
    pipe(hull, [(0.05, s * 5.6 * long, -5.2), (0.10, s * 3.4, -6.7), (0.05, s * 1.5, -7.6)], 0.07, 5, SINEW, smooth=1)
    # Raw crystal along the front edge of the limb
    for a, size, lean, n in ((0.17, 1.35, 0.30, 4), (0.36, 0.75, -0.25, 2), (0.54, 1.0, 0.10, 3)):
        p = limb.points(np.array([a]), np.array([0.0]))[0]
        cluster(hull, p + (0, 0, -0.1), (lean, s * 0.75, 0.85), 1.25 * size, 0.19 * size, rng, n, emit=(0.05, 0.42))
    spike(hull, (0, s * 1.5, -3.2), (0.1, s * 3.0 * long, -6.6), 0.30, code=HORN, bend=(0, s * 0.35, -0.1), sides=7)

# Crystals that broke through the shoulders, one side has more of them
for s, dy, z, long, r, n in ((1, 0.35, -1.6, 2.9, 0.36, 5), (1, -0.55, 0.2, 1.3, 0.20, 3), (-1, 0.75, -2.4, 1.7, 0.27, 3)):
    p = body.centre((7.6 - z) / 15.4)[0] + (s * 1.25, dy, 0)
    cluster(hull, p, (s * 1.0, dy * 0.7 + 0.15, -0.75), long, r, rng, n, emit=(0.05, 0.42))
# Side vanes: short, so the front stays a thin line
for s, long in ((1, 1.0), (-1, 0.85)):
    vane = Blade([((s * 0.9, 0.0, -2.8), (s * 0.9, 0.0, -6.0), 0.55), ((s * 2.0 * long, -0.1, -4.6), (s * 1.9 * long, -0.1, -6.9), 0.30),
                  ((s * 2.7 * long, -0.25, -7.6), (s * 2.65 * long, -0.25, -8.1), 0.04)], keel=1.1)  # fmt: skip
    core(hull, vane, 8, 5, 0.8)
    shells(hull, vane, [0.0, 0.42, 1.0], count=10, flare=0.09, rng=rng, glow=True)
    pipe(hull, [(s * 0.45, 0.65, 3.9), (s * 0.98, 0.95, 2.4), (s * 1.42, 1.1, -0.8), (s * 0.7, 1.0, -4.2)], 0.08, 6, SINEW, smooth=1)
    pipe(hull, [(s * 0.4, -0.6, 5.0), (s * 0.95, -0.95, 3.0), (s * 1.36, -1.25, -0.8), (s * 0.7, -1.1, -4.6)], 0.07, 6, SINEW, smooth=1)

# A sight on one side: the eye of the sniper on a stalk
stalk = Sweep([((0.75, 0.85, 5.0), 0.20, 0.20), ((1.25, 1.35, 5.4), 0.17, 0.17), ((1.45, 1.50, 6.2), 0.20, 0.20)])
shells(hull, stalk, [0.0, 0.5, 1.0], count=8, flare=0.16, rng=rng, light=True, end=False)
eye(hull, (1.45, 1.50, 6.25), (0, 0, 1), 0.24, sides=14)
maw(hull, (0, 0, -7.9), (0, 0, -1), 0.95, petals=6, sides=16, rng=rng, claws=HORN, reach=0.8, light=True)

# --- lens ------------------------------------------------------------------------------------

lens = model.part("lens")
C = vec(0, 0, 10.5)


def gem(geo, centre, size, sides, light=None):
    """Brilliant cut: a crown towards +z, a girdle, a deep pavilion towards the barrel. Clear glass,
    or `light` as the share of light of the rows from front to back."""
    rows = [(1.0, 0.0, 0.0), (0.86, 0.42, 0.0), (0.42, 0.86, 0.5), (0.0, 1.0, 0.0), (-0.22, 0.94, 0.5), (-0.85, 0.46, 0.0), (-1.30, 0.0, 0.0)]
    points = []
    for z, r, turn in rows:
        t = (np.arange(sides) + turn) * 2 * math.pi / sides
        points.append([centre + size * vec(math.cos(x) * r, math.sin(x) * r, z) for x in t])
    isle = Geo.new_isle()
    for i in range(len(rows) - 1):
        for j in range(sides):
            k = (j + 1) % sides
            shift = rows[i + 1][2] - rows[i][2]
            for tri in ([(i, j), (i, k), (i + 1, j if shift >= 0 else k)], [(i, k if shift >= 0 else j), (i + 1, j), (i + 1, k)]):
                p = [points[a][b] for a, b in tri]
                if np.linalg.norm(np.cross(p[1] - p[0], p[2] - p[0])) < 1e-6:
                    continue
                shine = float(rng.choice([0.25, 0.5, 1.0, 1.6], p=[0.3, 0.3, 0.25, 0.15]))
                emit = 0.0 if light is None else [min(1.0, light[a] * shine) for a, _ in tri]
                facet(geo, p, sum(p) / 3 - centre, 0 if light is None else STRIP, isle, emit)


# A clear stone with a burning one inside it
gem(model.glass_part("lens"), C, 1.62, 8)
gem(lens, C + (0, 0, 0.05), 1.26, 7, light=[1.0, 0.8, 0.42, 0.25, 0.32, 0.7, 1.0])
# Slivers of the same crystal float around the girdle
for i in range(6):
    t = 2 * math.pi * (i + 0.5) / 6 + 0.26
    o = vec(math.cos(t), math.sin(t), 0)
    p = C + o * 1.98 + (0, 0, rng.uniform(-0.5, 0.3))
    crystal(lens, p - vec(0, 0, 0.45), p + vec(0, 0, 0.75 + 0.3 * (i % 2)) + o * 0.12, 0.13, rng, sides=5, emit=(0.05, 0.35))
# Four prongs from the collar: they hold the stone and close in front of it
for i in range(4):
    t = math.radians(45 + 90 * i + (6 if i == 1 else 0))
    o = vec(math.cos(t), math.sin(t), 0)
    long = (1.0, 1.12, 0.94, 1.05)[i]
    prong = rib(lens, [o * 1.05 + (0, 0, 7.4), o * 1.75 + (0, 0, 8.3), o * 2.18 + (0, 0, 9.9), o * 1.95 + (0, 0, 11.6), o * 1.05 + (0, 0, 12.9 * long)],
                0.34, 0.24, rng, breaks=4, count=9, up=tuple(o), flare=0.13)  # fmt: skip
    seam_light(lens, prong, [(a, 0.75) for a in np.linspace(0.16, 0.80, 9)], 0.09, 1.0, lift=0.05)
lathe(lens, [(-0.25, 1.05), (0.0, 1.30), (0.22, 1.24), (0.26, 1.0), (0.0, 0.9)], look((0, 0, 8.05), (0, 0, 1)), 18, codes=[SHELL, HORN, SINEW, SINEW], cap=(False, False))

model.point("muzzle_lens", (0, 0, 12.6), (0, 0, 1))
model.point("exhaust_tail", (0, 0, -8.4), (0, 0, -1), 0.8)
model.point("smoke_lens", (0, 0.3, 8.4), (0, 1, 0.4))
model.point("smoke_hull", (0, 1.9, -2.0), (0, 1, 0))
model.finish(ao_distance=1.6, spill=1.0)
