"""Builds the alien minelayer: living flesh with a swollen sac of mines behind it.

    /Applications/Blender.app/Contents/MacOS/Blender --background --python art/scripts/alien_minelayer.py

A soft body in folds under a few saddles of shell, a ruff of rose gills behind a blunt head, dangling
feelers, and at the end of a thin waist a clear sac, larger than the body, in which the mines
ripen and glow. From the side it is a small body with a big round light behind it,
from the front and the rear a ball in a ruff. Zones:
hull, sac. Rose light uses the engine channel, green light the strips.
"""

import math
import os
import sys

import numpy as np

sys.dont_write_bytecode = True
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from alienkit import Blade, Sweep, blade, core, eye, maw, organ, rib, seam_light, shells, spike  # noqa: E402
from shipkit import ENGINE, HEART, HORN, MACHINERY, SHELL, SINEW, STRIP, Geo, Model, lathe, look, pipe, plate, unit, vec  # noqa: E402

model = Model("alien_minelayer")
rng = np.random.default_rng(43)
hull = model.part("hull")


def shade():
    return float(np.clip(rng.normal(0.5, 0.2), 0, 1))


# --- body -----------------------------------------------------------------------------------

body = Sweep(
    [
        ((0, -0.35, 11.2), 0.85, 0.60),
        ((0, -0.15, 9.6), 1.95, 1.40),
        ((0, 0.15, 6.6), 2.55, 2.10),
        ((0, 0.40, 2.8), 2.85, 2.55),
        ((0, 0.35, -0.8), 2.55, 2.30),
        ((0, 0.12, -3.8), 1.65, 1.55),
        ((0, 0.00, -5.9), 1.05, 1.05),
        ((0, 0.00, -7.0), 1.35, 1.35),
    ],
    keel=1.0,
)
core(hull, body, 14, 10, 0.86, code=MACHINERY, a0=0.02, a1=0.97)
folds = [0.0, 0.07, 0.16, 0.25, 0.34, 0.43, 0.52, 0.61, 0.70, 0.79, 0.88, 1.0]
shells(hull, body, folds, count=16, flare=0.075, rng=rng, code=SINEW, lip=0.22, tuck=0.10, light=True, end=False)
# Saddles of shell on the back, each lies on the next one
for i, (a0, a1) in enumerate(((0.62, 0.86), (0.47, 0.70), (0.32, 0.55), (0.17, 0.40), (0.05, 0.25))):
    w = (0.085, 0.112, 0.122, 0.118, 0.100)[i]
    outline = []
    for t in np.linspace(0, 1, 6):
        outline.append((a0 + (a1 - a0) * (0.06 + 0.72 * t), 0.25 + w * (0.80 + 0.32 * math.sin(math.pi * t * 0.8))))
    outline += [(a1, 0.25 + w * 0.42), (a1 + 0.018, 0.25), (a1, 0.25 - w * 0.42)]
    for t in np.linspace(1, 0, 6):
        outline.append((a0 + (a1 - a0) * (0.06 + 0.72 * t), 0.25 - w * (0.80 + 0.32 * math.sin(math.pi * t * 0.8))))
    plate(hull, body, outline, [(0, -0.35, 0), (0, 0.20, 0.4), (0.09, 0.30, 0.6)], SHELL, da=0.06, db=0.05, tone=shade(),
          lift=lambda a, _b, a0=a0, a1=a1: 0.30 * np.clip((a - a0) / (a1 - a0), 0, 1.1))  # fmt: skip
    p = body.at((a0 + a1) / 2 + 0.03, 0.25)[0][0]
    spike(hull, p + vec(0, 0.2, 0), p + vec(0.12 * (-1) ** i, 1.15, -1.25), 0.24, code=HORN, bend=(0, 0.2, 0.1), sides=6)

# Rows of light organs: green along the flank, rose under it
for s in (0, 1):
    for a in np.linspace(0.16, 0.78, 11):
        b = 0.985 if s == 0 else 0.515
        k = 0.75 + 0.45 * math.sin(a * 23)
        organ(hull, body, a, b + 0.01 * math.sin(a * 31), 0.13 * k + 0.05, STRIP, 0.4 + 0.4 * k, lift=0.17)
        if rng.random() < 0.7:
            organ(hull, body, a + 0.025, (b - 0.055 if s == 0 else b + 0.055), 0.09, ENGINE, 0.22, lift=0.17, sides=6)

# Head: feelers, unequal eyes, a soft ring mouth with teeth
maw(hull, (0, -0.42, 11.0), (0, -0.12, 1), 0.62, petals=8, sides=14, rng=rng, plain=True, throat=SINEW, claws=HORN)
eye(hull, (-1.25, 0.55, 10.25), (-0.55, 0.35, 0.8), 0.40, sides=14)
eye(hull, (1.12, 0.72, 10.35), (0.45, 0.45, 0.8), 0.28, sides=12)
eye(hull, (1.60, 0.20, 9.85), (0.8, 0.1, 0.6), 0.20, sides=10, emit=0.8)
for s, long in ((1, 1.0), (-1, 0.86)):
    rib(hull, [(s * 0.9, -0.75, 10.2), (s * 1.5, -1.25, 11.3), (s * 1.35, -1.6, 12.5 * long + 1.4 * (1 - long)), (s * 0.6, -1.7, 13.4 * long)], 0.24, 0.20, rng, breaks=3, count=8, up=(0, 1, 0), flare=0.12)
    # Gills: a fan of soft blades behind the head, rose light in their edges
    for i in range(6):
        t = math.radians(-52 + i * 27 + rng.uniform(-4, 4))
        o = vec(s * math.cos(t), math.sin(t), 0)
        z, k = 7.6 - 0.28 * i, (0.75, 1.0, 1.15, 1.1, 0.95, 0.7)[i]
        c = vec(0, 0.05, 0)
        gill = Blade(
            [(c + o * 1.9 + (0, 0, z + 0.6), c + o * 1.9 + (0, 0, z - 1.7), 0.26), (c + o * (1.9 + 1.7 * k) + (0, 0, z + 0.1), c + o * (1.9 + 1.6 * k) + (0, 0, z - 2.5), 0.18),
             (c + o * (1.9 + 3.0 * k) + (0, 0, z - 1.5), c + o * (1.9 + 2.6 * k) + (0, 0, z - 3.6), 0.11), (c + o * (1.9 + 3.5 * k) + (0, 0, z - 4.2), c + o * (1.9 + 3.4 * k) + (0, 0, z - 4.5), 0.02)],
            up=np.cross(o, (0, 0, 1)), keel=1.0,
        )  # fmt: skip
        blade(hull, gill, 8, 6, SINEW, shade())
        for b in (0.40, 0.60):
            seam_light(hull, gill, [(a, b) for a in np.linspace(0.12, 0.88, 7)], 0.12, 0.2, lift=0.03, code=ENGINE)
    # Siphons that push it along
    m = vec(s * 1.95, -0.35, -2.6)
    arm = Sweep([((s * 1.7, 0.0, 0.6), 0.75, 0.65), (m + (s * 0.35, 0, 1.0), 0.80, 0.72), (m + (s * 0.35, 0, -0.9), 0.62, 0.58)], keel=1.0)
    shells(hull, arm, [0.0, 0.5, 1.0], count=11, flare=0.10, rng=rng, code=SINEW, light=True, end=False)
    maw(hull, m + (s * 0.35, 0, -0.95), (s * 0.12, 0, -1), 0.50, petals=6, sides=11, rng=rng, plain=True, throat=SINEW, claws=HORN)

# Feelers hang from the belly and trail aft
for i, (x, z, long) in enumerate(((0.9, 6.4, 1.0), (-1.1, 5.4, 1.15), (1.25, 3.2, 1.2), (-1.0, 2.0, 0.95), (0.8, 0.0, 1.05), (-0.9, -1.2, 0.9))):
    s = 1 if x > 0 else -1
    y = -1.45 if z > 4 else -1.75
    leg = Sweep([((x, y + 0.3, z), 0.26, 0.24), ((x * 1.35, y - 1.15 * long, z + 0.3), 0.20, 0.18), ((x * 1.25, y - 1.75 * long, z - 1.4), 0.14, 0.13),
                 ((x * 0.9, y - 1.35 * long, z - 3.4 * long), 0.02, 0.02)])  # fmt: skip
    shells(hull, leg, [0.0, 0.33, 0.66, 1.0], count=6, flare=0.20, rng=rng, light=True, code=SINEW if i % 2 else SHELL)

# Cup of the sac: stays on the hull when the sac is torn off
CUP = look((0, 0, -6.6), (0, 0, -1))
lathe(hull, [(-0.8, 1.15), (0.1, 1.45), (0.65, 1.75), (0.85, 1.55), (0.6, 1.1), (0.3, 0.6)], CUP, 18, codes=[SINEW, SHELL, SINEW, SINEW, SINEW], cap=(False, False))
lathe(hull, [(0.25, 0.65), (0.45, 0.4), (0.5, 0.0)], CUP, 12, STRIP, emit=[0.15, 0.3, 0.6], cap=(False, False))

# --- sac -------------------------------------------------------------------------------------

sac = model.part("sac")
C = vec(0, 0, -10.0)
R = 3.75


def lump(d, r):
    """The sac bulges over the mines inside."""
    d = unit(d)
    return r * (1 + 0.035 * math.sin(d[0] * 5 + d[1] * 3) + 0.03 * math.sin(d[1] * 6 - d[2] * 4 + 1)) * (1 - 0.07 * max(0, d[2]) ** 2)


def direction(theta, phi):
    """theta from the rear pole, phi around the axis."""
    return vec(math.sin(theta) * math.cos(phi), math.sin(theta) * math.sin(phi), -math.cos(theta))


membrane = model.glass_part("sac")
isle = Geo.new_isle()
sides, rows = 22, 10
rings = [membrane.verts([C + direction(t, 2 * math.pi * j / sides) * lump(direction(t, 2 * math.pi * j / sides), R) for j in range(sides)])
         for t in np.linspace(0.10, math.pi - 0.42, rows)]  # fmt: skip
for one, two in zip(rings, rings[1:]):
    membrane.strip(one, two, 0, isle)
membrane.face(rings[0], 0, isle)
membrane.face(rings[-1], 0, isle)
# Mines in all stages: burning eggs with soft thorns, packed around a warm heart
lathe(sac, [(1.55 * math.sin(x), 1.55 * math.cos(x)) for x in np.linspace(-1.5, 1.5, 9)], look(C, (0, 0, -1)), 14, HEART, emit=[0.8] * 9, cap=(False, False))
golden = math.pi * (3 - math.sqrt(5))
for i in range(13):
    y = 1 - 2 * (i + 0.5) / 13
    r = math.sqrt(1 - y * y)
    d = vec(r * math.cos(golden * i), r * math.sin(golden * i), y)
    size = float(rng.uniform(0.62, 0.98)) * (0.8 if d[2] > 0.6 else 1.0)
    p = C + d * (R - size - 0.28)
    m = look(p, d, (0, 1, 0) if abs(d[1]) < 0.9 else (0, 0, 1))
    lathe(sac, [(size * math.sin(x), size * math.cos(x)) for x in np.linspace(-1.2, math.pi / 2, 6)], m, 10, HEART if i % 3 else STRIP, emit=[1.0] * 6 if i % 3 else [0.05, 0.06, 0.09, 0.14, 0.24, 0.4], cap=(False, False))
    lathe(sac, [(-size * 1.02, size * 0.4), (-size * 0.35, size * 1.05), (-size * 0.10, size * 1.02)], m, 10, SINEW, cap=(True, False), tone=0.7)
    for k in range(3):
        t = 2 * math.pi * k / 3 + i
        o = m[:3, 0] * math.cos(t) + m[:3, 1] * math.sin(t)
        spike(sac, p + o * size * 0.85 - m[:3, 2] * size * 0.3, p + o * size * 1.0 + m[:3, 2] * size * 0.85, size * 0.13, code=HORN, bend=o * size * 0.22, sides=4)
# Veins over the membrane, from the cup to the vent, with side branches
for i in range(7):
    phi = 2 * math.pi * i / 7 + 0.25
    path = []
    for t in np.linspace(math.pi - 0.45, 0.32, 8):
        d = direction(t, phi + 0.16 * math.sin(t * 4 + i * 2))
        path.append(C + d * (lump(d, R) + 0.06))
    pipe(sac, path, 0.13 if i % 2 else 0.095, 5, SINEW, tone=0.7, smooth=1)
    for start, turn in ((2, 0.42), (4, -0.40)):
        branch = [path[start]]
        t0 = np.linspace(math.pi - 0.45, 0.32, 8)[start]
        for k in range(1, 4):
            d = direction(t0 - 0.16 * k, phi + 0.16 * math.sin(t0 * 4 + i * 2) + turn * k / 3 / max(math.sin(t0 - 0.16 * k), 0.4))
            branch.append(C + d * (lump(d, R) + 0.0))
        pipe(sac, branch, 0.05, 4, SINEW, tone=0.6)
# Sepals: the cup reaches over the front of the sac
for i in range(8):
    phi = 2 * math.pi * (i + 0.5) / 8
    side = vec(-math.sin(phi), math.cos(phi), 0)
    stations = []
    for t, w, thick, off in ((math.pi - 0.30, 0.45, 0.30, 0.10), (math.pi - 0.75, 0.95, 0.26, 0.18), (math.pi - 1.20, 0.85, 0.18, 0.20), (math.pi - 1.62 - 0.14 * (i % 2), 0.05, 0.05, 0.22)):
        d = direction(t, phi)
        p = C + d * (lump(d, R) + off)
        stations.append((p + side * w, p - side * w, thick, 0.05))
    sepal = Blade(stations, up=(math.cos(phi), math.sin(phi), 0.4), keel=1.0)
    blade(sac, sepal, 8, 7, SHELL if i % 2 else SINEW, shade())
    seam_light(sac, sepal, [(a, 0.25) for a in np.linspace(0.12, 0.85, 8)], 0.10, 0.8, lift=0.04)
lathe(sac, [(0.35, 1.3), (0.62, 1.5), (0.95, 1.6), (1.2, 1.3)], look((0, 0, -6.2), (0, 0, -1)), 16, SINEW, cap=(True, True))
# The vent, half open: a ring of flesh and claws that lets the mines out
VENT = look((0, 0, -13.45), (0, 0, -1))
lathe(sac, [(-0.35, 1.35), (0.10, 1.22), (0.42, 0.95), (0.40, 0.72), (0.0, 0.62), (-0.5, 0.7)], VENT, 16, codes=[SINEW, SHELL, SINEW, SINEW, SINEW], cap=(False, False), tone=0.6)
lathe(sac, [(-0.35, 0.62), (-0.2, 0.45), (-0.15, 0.0)], VENT, 10, STRIP, emit=[0.3, 0.6, 1.0], cap=(False, False))
for i in range(6):
    t = 2 * math.pi * i / 6
    o = vec(math.cos(t), math.sin(t), 0)
    spike(sac, vec(0, 0, -13.5) + o * 1.05, vec(0, 0, -14.9 - 0.25 * (i % 2)) + o * 0.55, 0.20, code=HORN, bend=o * 0.35, sides=6)

model.point("muzzle_sac", (0, 0, -14.4), (0, 0, -1))
model.point("exhaust_1", (2.4, -0.35, -3.9), (0.12, 0, -1), 0.42)
model.point("exhaust_2", (-2.4, -0.35, -3.9), (-0.12, 0, -1), 0.42)
model.point("smoke_sac", (0, 0.6, -6.8), (0, 1, -0.6))
model.point("smoke_hull", (0, 2.9, 2.0), (0, 1, 0))
model.finish(ao_distance=1.8, spill=1.0)
