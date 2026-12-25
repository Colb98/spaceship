"""Builds the alien frigate: a warship of 130 m that grew rather than was built.

    /Applications/Blender.app/Contents/MacOS/Blender --background --python art/scripts/alien_frigate.py

A leviathan with a jawed prow, scaled flanks behind huge ribs, two lateral lobes with the engines
behind them, and on its back the core under armoured lids with the spinal lance in front. The six
turrets, the engines and the core are zones; they sit where src/gameplay/enemies/Frigate.ts has
their collision volumes. `core_shutter` is the closed look of the core: code takes it away.
"""

import math
import os
import sys

import numpy as np

sys.dont_write_bytecode = True
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from alienkit import Sweep, band, core, eye, maw, pores, rib, scales, seam_light, shells, spike  # noqa: E402
from shipkit import (  # noqa: E402
    HEART, HIDDEN, HORN, MACHINERY, SHELL, SINEW, STRIP, Geo, Model, box, lathe, look, matrix, move, pipe, slab, unit, vec,
)  # fmt: skip
from stationkit import quad  # noqa: E402

model = Model("alien_frigate")
hull = model.part("hull")
rng = np.random.default_rng(14)


def both(build):
    """Builds each side on its own, so that the two are alike but never equal."""
    for side in (1, -1):
        build(side)


def count(label, geo, before=[0]):  # noqa: B006
    now = geo.triangles()
    print(f"    {label:<18}{now - before[0]:>7}  widest {max(abs(p[0]) for p in geo.v):.1f}")
    before[0] = now


# --- body -----------------------------------------------------------------------------------

BODY = Sweep(
    [
        ((0, -1.5, 57), 5.0, 4.2),
        ((0, -0.5, 46), 8.5, 6.6),
        ((0, 0.0, 30), 11.5, 8.8),
        ((0, 0.4, 8), 13.6, 9.8),
        ((0, 0.2, -16), 13.2, 9.4),
        ((0, 0.0, -36), 10.5, 8.0),
        ((0, 0.4, -52), 6.4, 5.4),
        ((0, 0.8, -62), 2.4, 2.4),
    ],
    keel=1.12,
)


def z_to_a(z):
    return (57 - z) / 119


core(hull, BODY, 18, 13, 0.93, code=SINEW)
rows = [z_to_a(z) for z in np.linspace(56, -60, 15)]


def open_flank(_row, a, b):
    """Leaves the hangar slits, the socket of the core and the roots of the lobes free."""
    z = 57 - a * 119
    side = abs(((b + 0.25) % 0.5) - 0.25)  # 0 at both flanks
    top = abs(b - 0.25)
    if 14 < z < 42 and side < 0.035:
        return True
    if -34 < z < 12 and side < 0.05:
        return True
    return -3 < z < 15 and top < 0.09


scales(hull, BODY, rows, lambda i: 12 if 1 < i < 11 else 10, rng, thick=0.45, rise=1.1, skip=open_flank,
       step=1 / 24)  # fmt: skip
count("body", hull)


def flank(s):
    # Hangar slit: a dark mouth with teeth of light between the ribs
    side = 0.0 if s > 0 else 0.5
    for z in np.arange(17, 41, 3.0):
        p, n = (r[0] for r in BODY.at(z_to_a(z), side))
        m = matrix(p - n * 0.9, vec(0, 1, 0), n, vec(0, 0, 1))
        slab(hull, (2.6, 0.3, 2.2), m, MACHINERY)
        quad(hull, _face(m), 0.0, 0.0, 0.5, 2.0, STRIP, 0.75, 0.25)
        slab(hull, (3.4, 1.4, 0.35), m @ move(0, 0.6, 1.5), SINEW)
    lip = Sweep([(BODY.points(z_to_a(z), side + s * d)[0] + vec(s * 0.5, 0, 0), 0.8, 0.55)
                 for z, d in ((44, 0.0), (38, 0.035), (28, 0.045), (18, 0.035), (12, 0.0))])  # fmt: skip
    shells(hull, lip, list(np.linspace(0, 1, 6)), count=6, flare=0.18, rng=rng)
    lower = Sweep([(BODY.points(z_to_a(z), side - s * d)[0] + vec(s * 0.5, 0, 0), 0.8, 0.55)
                   for z, d in ((44, 0.0), (38, 0.035), (28, 0.045), (18, 0.035), (12, 0.0))])  # fmt: skip
    shells(hull, lower, list(np.linspace(0, 1, 6)), count=6, flare=0.18, rng=rng)

    # Ribs that hold the body like fingers
    for i, (z, reach) in enumerate(((47, 0.84), (36.5, 0.95), (20.5, 1.0), (-24, 0.95), (-37, 0.85), (-47, 0.66))):
        bend = [(0.16, 1.06), (0.09, 1.16), (0.0, 1.22), (-0.09, 1.16), (-0.18, 1.02)]
        path = []
        for k, (b, scale) in enumerate(bend):
            angle = b if s > 0 else 0.5 - b
            path.append(BODY.points(np.array([z_to_a(z - k * 1.9 + rng.uniform(-0.4, 0.4))]), np.array([angle]), scale)[0])
        rib(hull, path, 1.15 * reach, 1.7 * reach, rng, breaks=4, count=8, up=(0, 0.2, 1), flare=0.12)
    pores(hull, BODY, [(z_to_a(z), side + s * b) for z in np.arange(50, -50, -2.1) for b in (0.075, -0.082)], rng, 0.35, lift=0.8, lit=0.42)
    # The seam: a line of light from the head to the tail, under the shoulder
    for b0, zs in ((0.052, np.linspace(50, 13, 14)), (0.066, np.linspace(-26, -56, 12)), (-0.055, np.linspace(46, 13, 12))):
        seam_light(hull, BODY, [(z_to_a(z), side + s * (b0 + 0.007 * math.sin(z * 0.55))) for z in zs], 0.75, 0.8, lift=1.25)
    # Tendons along the shoulder
    for b, r in ((0.105, 0.42), (0.13, 0.28)):
        angle = b if s > 0 else 0.5 - b
        pipe(hull, [BODY.points(np.array([z_to_a(z)]), np.array([angle]), 1.10)[0] + (0, math.sin(z) * 0.25, 0)
                    for z in np.linspace(44, -48, 14)], r, 6, SINEW, smooth=1)  # fmt: skip


def _face(m):
    from shipkit import Plane

    return Plane(m)


both(flank)
count("flanks", hull)


# --- lateral lobes --------------------------------------------------------------------------


def lobe(s):
    wing = Sweep(
        [
            ((s * 8, -0.6, -11), 25, 4.6),
            ((s * 16, -0.6, -11.6), 24, 4.0),
            ((s * 22.5, -1.0, -12.8), 19.5, 3.0),
            ((s * 27, -1.7, -14.2), 13, 1.8),
            ((s * 30, -2.2, -15.4), 5, 0.7),
        ],
        keel=1.0,
    )
    core(hull, wing, 18, 7, 0.95, code=SINEW)
    scales(hull, wing, [0.10, 0.31, 0.53, 0.74, 0.92], lambda i: (14, 14, 12, 8)[i], rng, thick=0.45, rise=0.9,
           point=0.4, step=1 / 24)  # fmt: skip
    # Blades on the leading edge, sweeping forward like a stag beetle's
    for (x, z), (dx, dz), w in (((13, 10), (5, 21), 2.1), ((19.5, 5), (5, 18), 1.8), ((25, -4), (3.0, 15), 1.5)):
        a, b = vec(s * x, -1.0, z), vec(s * (x + dx), -2.4, z + dz)
        rib(hull, [a, a * 0.6 + b * 0.4 + (s * 2.2, 0.8, 0), a * 0.25 + b * 0.75 + (s * 1.4, 0.3, 0), b], w, 0.9, rng, breaks=4,
            count=8, up=(0, 1, 0))  # fmt: skip
    # Struts that carry the engine
    for y in (2.6, -3.4):
        a, b = vec(s * 13, y * 0.8, -30), vec(s * 20, y, -40)
        rib(hull, [a, a * 0.5 + b * 0.5 + (s * 1.0, y * 0.25, 0), b, b + (s * 1.5, -y * 0.2, -8)], 1.5, 1.5, rng, breaks=4, count=8, up=(0, 1, 0))
    for a in (0.42, 0.64):
        seam_light(hull, wing, [(a + 0.02 * math.sin(b * 40), b) for b in np.linspace(0.06, 0.44, 16)], 0.7, 0.7, lift=0.95)
    pores(hull, wing, [(a, b) for a in (0.2, 0.38, 0.56, 0.74) for b in np.arange(0.06, 0.48, 0.045)], rng, 0.35, lift=0.9, lit=0.4)


both(lobe)
count("lobes", hull)

# --- head -----------------------------------------------------------------------------------


def jaw(s):
    tip = (66.5, 64.0)[s < 0]
    rib(hull, [(s * 6.0, -1.0, 46), (s * 10.0, -2.2, 53), (s * 8.6, -3.2, 60), (s * 3.6, -3.6, tip)], 2.4, 2.0, rng, breaks=6, count=11,
        up=(0, 1, 0), glow=True)  # fmt: skip
    rib(hull, [(s * 4.0, 4.0, 45), (s * 6.4, 7.0, 51), (s * 5.4, 7.2, 57), (s * 2.6, 5.0, 62)], 1.5, 1.2, rng, breaks=4, count=9, up=(0, 1, 0))
    for z, r in ((52, 0.5), (55.5, 0.45), (58.5, 0.35)):
        spike(hull, (s * 8.2, -2.8, z), (s * 4.6, -3.4, z + 2.0), r)
    for k in range(3):
        spike(hull, (s * (3.5 + k * 1.6), 7.2 - k * 1.0, 40 - k * 1.5), (s * (6.5 + k * 3.2), 12.5 - k * 1.6, 33 - k * 3), 0.9 - k * 0.1,
              bend=(s * 0.8, 1.2, 0.6), sides=7)  # fmt: skip


both(jaw)
rib(hull, [(0, -5.0, 44), (0.4, -7.4, 51), (0.4, -7.0, 57), (0, -4.6, 62.5)], 2.8, 1.5, rng, breaks=5, count=10, up=(0, 1, 0), glow=True)
face = Sweep([((0, -0.6, 53), 6.2, 5.2), ((0, -0.4, 56.5), 5.2, 4.3), ((0, -0.2, 58.6), 3.4, 2.9), ((0, -0.1, 59.4), 1.2, 1.0)], keel=1.05)
shells(hull, face, [0.0, 0.5, 1.0], count=16, flare=0.08, rng=rng)
eye(hull, (-1.7, 1.2, 58.6), (-0.15, 0.12, 1), 1.75, sides=18)
eye(hull, (2.2, 2.3, 57.8), (0.3, 0.25, 1), 1.05, sides=14, emit=0.85)
eye(hull, (3.1, -0.6, 57.8), (0.35, -0.1, 1), 0.8, sides=12, emit=0.8)
eye(hull, (0.7, -1.5, 59.0), (0.1, -0.2, 1), 0.55, sides=10, emit=0.8)
count("head", hull)

# --- spinal lance ---------------------------------------------------------------------------

LANCE = (0, 16, 40)
barrel = look((0, 15.6, 13.5), (0, 0.4, 26.5))
section, codes = [(-1.0, 1.0), (0.5, 2.2)], [SINEW]
for i in range(7):
    z, r = 0.8 + i * 3.1, 2.25 - i * 0.13
    section += [(z, r), (z + 2.3, r * 1.16), (z + 2.6, r * 0.80)]
    codes += [HORN, HORN, SINEW]
section += [(23.6, 1.15), (26.4, 1.25), (26.5, 1.0), (24.0, 0.8)]
codes += [SINEW, SHELL, SHELL, SINEW]
lathe(hull, section, barrel, 12, codes=codes[: len(section) - 1], cap=(True, False), tone=0.6)
lathe(hull, [(22.0, 0.9), (24.6, 0.85), (25.0, 0.0)], barrel, 12, codes=[HIDDEN, STRIP], emit=[0.4, 0.9, 1], cap=(False, False))
for i in range(6):
    z = 3.55 + i * 3.1
    lathe(hull, [(z - 0.2, 1.95 - i * 0.1), (z + 0.15, 1.95 - i * 0.1)], barrel, 14, STRIP, emit=[0.7, 0.7], cap=(False, False))
for k in range(3):  # prongs around the muzzle
    t = math.radians(90 + k * 120)
    out = barrel[:3, 0] * math.cos(t) + barrel[:3, 1] * math.sin(t)
    at = lambda z, r: (barrel @ np.array([0, 0, z, 1]))[:3] + out * r  # noqa: B023, E731
    rib(hull, [at(19, 1.4), at(22.5, 2.9), at(26, 2.8), at(30, 1.5)], 0.55, 0.45, rng, breaks=3, count=7, up=out)
for z in (16.5, 23, 29.5):  # the back grows up to hold it
    for s in (-1, 1):
        rib(hull, [(s * 5.6, 7.0, z - 2), (s * 4.2, 11.0, z - 0.6), (s * 2.4, 14.0, z), (s * 0.5, 14.6, z + 0.4)], 0.9, 0.8, rng, breaks=3, count=7)
count("lance", hull)

# --- crest and keel -------------------------------------------------------------------------

for i, z in enumerate(np.linspace(-9, -50, 7)):
    h = (5.2, 7.4, 9.0, 9.4, 8.6, 7.0, 5.0)[i]
    y = BODY.points(np.array([z_to_a(z)]), np.array([0.25]))[0][1]
    lean = (0.5, -0.3)[i % 2]
    rib(hull, [(0, y - 0.8, z + 2), (lean, y + h * 0.45, z), (lean * 2, y + h * 0.8, z - 2.6), (lean * 2.6, y + h, z - 7.5)], 0.8, 3.2, rng, breaks=3,
        count=8, up=(0, 0, 1), code=SHELL, glow=i % 2 == 1)  # fmt: skip
for i, z in enumerate((14, 4, -26, -36)):
    h = (5.4, 7.0, 7.4, 5.6)[i]
    y = BODY.points(np.array([z_to_a(z)]), np.array([0.75]))[0][1]
    rib(hull, [(0, y + 0.8, z + 2), (0.3, y - h * 0.5, z), (0.2, y - h * 0.85, z - 3), (0, y - h * 1.1, z - 8)], 0.8, 3.0, rng, breaks=3, count=8,
        up=(0, 0, 1), code=SHELL)  # fmt: skip
for s in (-1, 1):
    rib(hull, [(s * 3, 3, -52), (s * 5.5, 5.5, -57), (s * 5.0, 6.0, -62), (s * 3.4, 4.6, -67)], 0.8, 0.8, rng, breaks=4, count=7)
count("crest and keel", hull)

# --- barbettes ------------------------------------------------------------------------------

TURRETS = [(-15, 12, 26, 1), (15, 12, 26, 1), (-17, 11, -14, 1), (17, 11, -14, 1), (0, -13, 30, -1), (0, -14, -12, -1)]
for i, (x, y, z, up) in enumerate(TURRETS):
    base = vec(x, y - up * 3.6, z)
    if x:  # a shoulder that grows out of the hull and carries the gun on its back
        s = math.copysign(1, x)
        low = 2.7 if i < 2 else 2.2
        path = [((x - s * 8.5, base[1] - low - 1.6, z - 1), 6.4, 3.4), ((x - s * 3, base[1] - low, z), 6.0, low + 0.2), ((x + s * 1.5, base[1] - low, z), 5.2, low),
                ((x + s * 5.5, base[1] - low - 0.6, z - 1), 3.2, 1.5), ((x + s * 8, base[1] - low - 1.6, z - 3), 0.5, 0.4)]  # fmt: skip
        pedestal = Sweep(path, up=(0, 1, 0), keel=1.05)
        shells(hull, pedestal, [0.0, 0.3, 0.62, 1.0], count=14, flare=0.08, rng=rng)
    else:
        pedestal = Sweep([((x, base[1] - up * 4, z), 5.4, 7.0), ((x, base[1] - up * 1.4, z), 4.8, 5.6), (base, 3.8, 3.8)], up=(0, 0, 1), keel=1.0)
        shells(hull, pedestal, [0.0, 0.5, 1.0], count=12, flare=0.10, rng=rng)
    seat = look(base, (0, up, 0), (0, 0, 1))
    lathe(hull, [(-0.8, 3.4), (0.1, 4.1), (0.35, 4.0), (0.35, 0.0)], seat, 16, codes=[SHELL, SHELL, MACHINERY])
count("barbettes", hull)

# --- core socket ----------------------------------------------------------------------------

SOCKET = look((0, 8.6, 6), (0, 1, 0), (0, 0, 1))
lathe(hull, [(-3.0, 8.6), (0.4, 8.4), (1.3, 7.7), (1.2, 6.9), (-1.6, 6.2), (-2.4, 0.0)], SOCKET, 28, codes=[SHELL, SHELL, SINEW, SINEW, MACHINERY],
      cap=(True, False))  # fmt: skip
lathe(hull, [(0.10, 6.75), (0.45, 6.85), (0.45, 6.6), (0.10, 6.5)], SOCKET, 28, STRIP, emit=[0.6, 1, 1, 0.6], cap=(False, False))
for k in range(8):
    t = 2 * math.pi * (k + 0.5) / 8
    c, s = math.cos(t), math.sin(t)
    rib(hull, [(c * 11.0, 6.0, 6 + s * 11.0), (c * 9.6, 9.2, 6 + s * 9.6), (c * 8.0, 10.4, 6 + s * 8.0), (c * 6.6, 9.8, 6 + s * 6.6)], 0.9, 0.7, rng,
        breaks=3, count=7, up=(c, 0.4, s))  # fmt: skip
count("socket", hull)

# --- zones ----------------------------------------------------------------------------------


def turret(index, x, y, z, up):
    geo = model.part(f"turret_{index}")
    base = vec(x, y - up * 3.3, z)
    model.pivot(f"turret_{index}", base)
    seat = look(base, (0, up, 0), (0, 0, 1))
    # Collar, then a shell-backed dome that leans forward over the guns
    lathe(geo, [(-0.3, 3.5), (0.3, 3.7), (0.9, 3.2), (1.2, 2.4), (1.6, 2.3)], seat, 16, codes=[SHELL, SHELL, SINEW, MACHINERY], cap=(True, False))
    head = Sweep(
        [
            (base + (0, up * 1.9, -4.8), 1.5, 0.7),
            (base + (0, up * 2.4, -2.6), 3.5, 1.5),
            (base + (0, up * 2.5, 0.4), 3.7, 1.7),
            (base + (0, up * 2.2, 2.9), 2.6, 1.2),
            (base + (0, up * 2.0, 4.1), 1.3, 0.7),
        ],
        up=(0, up, 0), keel=1.1,
    )  # fmt: skip
    core(geo, head, 10, 5, 0.86, code=MACHINERY)
    shells(geo, head, [0.0, 0.3, 0.62, 1.0], count=12, flare=0.13, rng=rng, glow=True, end=False)
    eye(geo, base + (0, up * 2.05, 4.0), (0, up * 0.1, 1), 0.75, sides=10)
    for s in (-1, 1):
        gun = look(base + (s * 3.1, up * 2.5, 0.6), (0, up * 0.03, 1))
        rings, codes = [(-2.2, 0.35), (-1.6, 0.85)], [SINEW]
        for i in range(3):
            q, r = -1.4 + i * 2.6, 1.15 - i * 0.17
            rings += [(q, r), (q + 2.05, r * 1.18), (q + 2.3, r * 0.72)]
            codes += [HORN, HORN, SINEW]
        rings += [(8.4, 0.62), (8.5, 0.42), (7.6, 0.34)]
        codes += [SINEW, SHELL, SINEW]
        lathe(geo, rings, gun, 8, codes=codes[: len(rings) - 1], cap=(True, False), tone=0.55)
        lathe(geo, [(6.6, 0.36), (7.8, 0.35), (7.95, 0.0)], gun, 8, codes=[HIDDEN, STRIP], emit=[0.5, 1, 1], cap=(False, False))
        spike(geo, base + (s * 2.6, up * 3.2, -1.4), base + (s * 3.8, up * 5.2, -5.4), 0.55, bend=(s * 0.3, up * 0.6, 0))
        pipe(geo, [base + (s * 1.8, up * 1.0, -2.6), base + (s * 3.4, up * 1.4, -3.2), base + (s * 3.2, up * 2.4, -1.6)], 0.2, 5, SINEW, smooth=1)
        model.point(f"muzzle_{index}_{'r' if s > 0 else 'l'}", base + (s * 3.1, up * 2.7, 9.1))
    model.point(f"smoke_turret_{index}", base + (0, up * 5, 0), (0, up, 0))


for i, place in enumerate(TURRETS):
    turret(i + 1, *place)

for s, name in ((1, "engine_r"), (-1, "engine_l")):
    geo = model.part(name)
    pod = Sweep(
        [
            ((s * 21, 0, -29.5), 1.5, 1.5),
            ((s * 21, 0, -34), 5.0, 5.2),
            ((s * 21, 0, -43), 7.0, 7.2),
            ((s * 21, 0, -52), 6.6, 6.8),
            ((s * 21, 0, -57.5), 5.4, 5.6),
        ],
        keel=1.02,
    )
    core(geo, pod, 16, 6, 0.92, code=SINEW, a1=0.86)
    scales(geo, pod, [0.03, 0.24, 0.44, 0.64, 0.84], lambda i: 8 if i else 6, rng, thick=0.45, rise=1.0, step=1 / 20)
    for k in range(3):
        band(geo, pod, 0.90 + k * 0.03, 0.912 + k * 0.03, 20, 0.985, emit=0.7)
    maw(geo, (s * 21, 0, -58.0), (0, 0, -1), 5.0, petals=7, sides=24, rng=rng, throat=SINEW, claws=HORN, reach=0.7)
    for k in range(4):
        t = 2 * math.pi * (k + 0.5) / 4
        c, d = math.cos(t), math.sin(t)
        rib(geo, [(s * 21 + c * 5.4, d * 5.4, -36), (s * 21 + c * 8.4, d * 8.4, -44), (s * 21 + c * 9.0, d * 9.0, -53), (s * 21 + c * 7.6, d * 7.6, -63)],
            0.9, 1.1, rng, breaks=4, count=8, up=(c, d, 0))  # fmt: skip
    model.point(f"exhaust_{name[-1]}", (s * 21, 0, -62), (0, 0, -1), 4.0)
    model.point(f"smoke_{name}", (s * 21, 7, -44), (0, 1, 0))

heart = model.part("core")
orb = look((0, 10.6, 6), (0, 1, 0), (0, 0, 1))
R = 5.3
profile = [(-R * math.cos(t), R * math.sin(t)) for t in np.linspace(0.45, math.pi - 0.02, 9)]
lathe(heart, profile, orb, 24, HEART, emit=[0.6, 0.7, 0.8, 0.9, 1.0, 1.0, 1.0, 1.0, 1.0], cap=(False, False))
for k in range(9):  # veins that grip it
    t = 2 * math.pi * k / 9 + 0.2 * math.sin(k * 2.4)
    path = []
    for j, q in enumerate(np.linspace(0.5, 2.55 + 0.25 * math.sin(k * 1.7), 6)):
        w = t + 0.16 * math.sin(j * 1.9 + k)
        path.append(vec(math.cos(w) * math.sin(q) * R * 1.03, 10.6 - math.cos(q) * R * 1.03, 6 + math.sin(w) * math.sin(q) * R * 1.03))
    rib(heart, path, 0.34, 0.30, rng, breaks=3, count=6, up=(0, 1, 0.01), flare=0.2)
model.point("smoke_core", (0, 16, 6), (0, 1, 0))
model.pivot("core", (0, 10.6, 6))

shutter = model.part("core_shutter")
for k in range(8):  # lids that close to a dome
    t = 2 * math.pi * k / 8
    c, s = math.cos(t), math.sin(t)
    low = 0.35 * (k % 2)
    lid = Sweep(
        [
            (vec(c * 7.5, 9.0 + low, 6 + s * 7.5), 3.1, 0.55),
            (vec(c * 6.9, 12.6 + low, 6 + s * 6.9), 2.95, 0.60),
            (vec(c * 4.6, 15.6 + low, 6 + s * 4.6), 2.05, 0.55),
            (vec(c * 1.5, 17.3 + low, 6 + s * 1.5), 0.75, 0.40),
            (vec(-c * 0.4, 17.6 + low, 6 - s * 0.4), 0.1, 0.1),
        ],
        up=(c, 0.35, s), keel=1.0,
    )  # fmt: skip
    shells(shutter, lid, [0.0, 0.36, 1.0], count=10, flare=0.09, rng=rng, glow=True)
    spike(shutter, (c * 7.2, 12.8, 6 + s * 7.2), (c * 10.0, 16.0, 6 + s * 10.0), 0.5, bend=(c * 0.5, -0.3, s * 0.5))
model.pivot("core_shutter", (0, 8.6, 6))

model.point("muzzle_lance", LANCE)
model.point("smoke_hull_1", (0, 9.5, 30), (0, 1, 0))
model.point("smoke_hull_2", (-6, 8, -24), (-0.4, 1, 0))
model.finish(ao_distance=9, ao_samples=64, spill=1.0)
