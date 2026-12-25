"""Builds the small things of the game, one file each.

    /Applications/Blender.app/Contents/MacOS/Blender --background --python art/scripts/props.py [-- name ...]

`prop_buoy`, `projectile_missile`, `pickup_scrap` (three variants as parts), `pickup_core` and
`alien_mine`.
"""

import math
import os
import sys

import numpy as np

sys.dont_write_bytecode = True
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from alienkit import Sweep, core, rib, sac, shells, spike  # noqa: E402
from shipkit import (  # noqa: E402
    ACCENT, BARE, DECAL_ACCENT, DECAL_DARK, ENGINE, FOIL, HEART, HIDDEN, HORN, HOT, LAMP, LENS, MACHINERY, PRIMARY, RUBBER, SECONDARY, SHELL,
    SIGNAL, SINEW, STRIP, UPRIGHT, Geo, Model, Plane, Tube, bolt, box, decal, lathe, light_strip, look, matrix, move, pipe, plate, port,
    prism, profile, rotate, slab, vec, vent,
)  # fmt: skip
from stationkit import truss  # noqa: E402


def buoy():
    """Navigation buoy, 9 m tall: a lamp on a mast, solar wings, a keel with instruments."""
    model = Model("prop_buoy")
    geo = model.part("hull")
    up = move() @ UPRIGHT  # local z is up
    body = Tube(lambda z: 1.02 - 0.16 * np.clip(np.abs(z) - 0.55, 0, 1), up)
    lathe(geo, [(-1.35, 0.70), (-1.1, 0.88), (1.1, 0.88), (1.35, 0.70)], up, 16, MACHINERY)
    for ring, (z0, z1) in enumerate(((-1.25, -0.42), (0.42, 1.25))):
        for k in range(8):
            b0, b1 = k * 45 + 1.4, (k + 1) * 45 - 1.4
            code = ACCENT if (k + ring) % 4 == 0 else PRIMARY
            plate(geo, body, [(z0, b0), (z1, b0), (z1, b1), (z0, b1)], profile(0.05, 0.012, support=0.03), code, db=22.5, tone=0.3 + 0.1 * (k % 4))
    # Neon collar in the waist
    for z in (-0.30, 0.30):
        lathe(geo, [(z - 0.07, 0.9), (z - 0.06, 1.0), (z - 0.03, 1.0), (z - 0.03, 0.97), (z + 0.03, 0.97), (z + 0.03, 1.0), (z + 0.06, 1.0), (z + 0.07, 0.9)], up, 24,
              codes=[RUBBER, RUBBER, RUBBER, STRIP, RUBBER, RUBBER, RUBBER], emit=[0, 0, 0, 1, 1, 0, 0, 0], cap=(False, False))  # fmt: skip
    for k in range(4):
        m = body.frame(0.0, k * 90 + 45, -0.05)
        port(geo, m, 0.13, BARE, inner=MACHINERY, sides=12)
    # Mast with the beacon in a cage
    lathe(geo, [(1.3, 0.62), (1.45, 0.60), (1.55, 0.35), (2.7, 0.20), (2.75, 0.42), (2.85, 0.44), (2.9, 0.30)], up, 16,
          codes=[SECONDARY, SECONDARY, PRIMARY, SECONDARY, SECONDARY, SECONDARY], wear=[0, 1, 0.3, 0.3, 1, 1, 0])  # fmt: skip
    lathe(geo, [(2.88, 0.24), (2.95, 0.27), (3.3, 0.25), (3.42, 0.14), (3.45, 0.0)], up, 16, SIGNAL, emit=[1] * 5, cap=(False, False))
    for k in range(4):
        t = math.radians(k * 90)
        c, s = math.cos(t) * 0.38, math.sin(t) * 0.38
        pipe(geo, [(c, 2.85, s), (c, 3.5, s), (c * 0.4, 3.72, s * 0.4), (0, 3.74, 0)], 0.022, 5, BARE)
    lathe(geo, [(3.7, 0.05), (4.6, 0.015)], up, 5, BARE)
    # Solar wings on both sides
    for s in (-1, 1):
        truss(geo, (s * 0.95, 0, 0), (s * 1.7, 0, 0), 0.26, 2, 0.03, 0.016, sides=5)
        wing = move(s * 2.75, 0, 0) @ rotate("x", 90)
        prism(geo, [(-1.15, -1.05), (1.15, -1.05), (1.15, 1.05), (-1.15, 1.05)], 0.07, wing, 0.012, SECONDARY)
        for side in (1, -1):
            face = Plane(wing @ move(0, side * 0.035, 0) @ (np.eye(4) if side > 0 else rotate("z", 180)))
            for i in range(3):
                for j in range(3):
                    a, b = -1.05 + i * 0.71, -0.97 + j * 0.655
                    plate(geo, face, [(a, b), (a + 0.67, b), (a + 0.67, b + 0.615), (a, b + 0.615)], [(0, -0.01, 0), (0, 0.012, 0.5), (0.01, 0.018, 0.6)], LENS)
        lathe(geo, [(-0.05, 0.05), (0.03, 0.05), (0.06, 0.0)], look((s * 3.82, 0, 0), (s, 0, 0)), 8, LAMP, emit=[1, 1, 1], cap=(True, False))
    # Keel: tank, thrusters, dish
    lathe(geo, [(-1.32, 0.60), (-1.6, 0.52), (-2.6, 0.52), (-2.9, 0.34), (-3.0, 0.16), (-3.3, 0.13)], up, 16,
          codes=[SECONDARY, FOIL, SECONDARY, SECONDARY, BARE], wear=[0, 0.8, 0.8, 0.8, 0.5, 0.5])  # fmt: skip
    for z in (-1.75, -2.45):
        lathe(geo, [(z - 0.05, 0.53), (z - 0.04, 0.57), (z + 0.04, 0.57), (z + 0.05, 0.53)], up, 16, BARE, wear=[0, 1, 1, 0], cap=(False, False))
    for k in range(4):
        t = k * 90 + 45
        c, s = math.cos(math.radians(t)), math.sin(math.radians(t))
        box(geo, (0.26, 0.34, 0.26), matrix(vec(c * 0.66, -2.1, s * 0.66), vec(-s, 0, c), vec(0, 1, 0), vec(c, 0, s)), 0.02, SECONDARY)
        lathe(geo, [(0, 0.035), (0.10, 0.075), (0.10, 0.06), (0.03, 0.03)], look((c * 0.80, -2.1, s * 0.80), (c, 0, s)), 8, HOT, cap=(True, True))
        pipe(geo, [(c * 0.62, -1.3, s * 0.62), (c * 0.75, -1.6, s * 0.75), (c * 0.70, -1.9, s * 0.70)], 0.03, 5, BARE)
    lathe(geo, [(-0.10, 0.04), (0.0, 0.25), (0.14, 0.44), (0.16, 0.42), (0.02, 0.24), (-0.05, 0.0)], look((0, -3.45, 0.12), (0, -0.7, 0.7)), 14, PRIMARY,
          codes=[SECONDARY, SECONDARY, BARE, PRIMARY, PRIMARY], cap=(True, False))  # fmt: skip
    lathe(geo, [(-3.3, 0.03), (-4.4, 0.012)], up, 5, BARE)
    for angle in (90, 270):
        decal(geo, body, 0.83, angle, 0.62, 0.31, "07" if angle == 90 else "05", DECAL_DARK, turn=0, lift=0.058, steps=(3, 1))
        decal(geo, body, -0.86, angle, 0.72, 0.30, "danger", DECAL_ACCENT, turn=0, lift=0.058, steps=(3, 1))
    model.point("beacon_top", (0, 3.2, 0), (0, 1, 0), 0.3)
    model.point("smoke_hull", (0, 0.6, 0.9), (0, 0.3, 1))
    model.finish(ao_distance=1.2)


def missile():
    """Player missile, 2.2 m, nose to +Z."""
    model = Model("projectile_missile")
    geo = model.part("hull")
    m = move()
    lathe(geo, [(-1.02, 0.095), (-0.98, 0.125), (-0.30, 0.125), (-0.29, 0.118), (-0.26, 0.118), (-0.25, 0.125), (0.42, 0.125), (0.43, 0.118), (0.46, 0.118), (0.47, 0.123),
                (0.74, 0.112), (0.92, 0.078), (1.04, 0.040), (1.10, 0.0)], m, 16,
          codes=[BARE, PRIMARY, PRIMARY, RUBBER, PRIMARY, PRIMARY, PRIMARY, RUBBER, ACCENT, ACCENT, SECONDARY, LENS, LENS],
          wear=[0, 1, 0.4, 0, 0, 0.4, 0.4, 0, 0, 0.5, 0.2, 0.3, 0, 0], cap=(False, False), tone=0.6)  # fmt: skip
    lathe(geo, [(-1.02, 0.095), (-1.10, 0.10), (-1.11, 0.085), (-1.0, 0.07)], m, 14, HOT, cap=(False, False))
    lathe(geo, [(-0.96, 0.088), (-1.02, 0.088), (-1.03, 0.045), (-1.04, 0.0)], m, 14, codes=[HIDDEN, ENGINE, ENGINE], emit=[0.4, 0.5, 1, 1], cap=(False, False))
    for k in range(4):
        t = math.radians(45 + 90 * k)
        out = vec(math.cos(t), math.sin(t), 0)
        frame = matrix(out * 0.11, out, np.cross((0, 0, 1), out), vec(0, 0, 1))
        prism(geo, [(-0.98, 0.0), (-0.62, 0.0), (-0.80, 0.17), (-1.04, 0.19)], 0.016, frame, 0.004, SECONDARY)
        prism(geo, [(0.16, 0.0), (0.38, 0.0), (0.22, 0.10), (0.12, 0.10)], 0.012, frame, 0.003, BARE)
        slab(geo, (0.02, 0.012, 0.62), frame @ move(0.018, 0, -0.10), BARE)
    model.point("exhaust_tail", (0, 0, -1.1), (0, 0, -1), 0.09)
    model.finish(ao_distance=0.4)


def scrap():
    """Three pieces of wreckage worth picking up, about 2 m each, as parts of one file."""
    model = Model("pickup_scrap")
    rng = np.random.default_rng(3)

    def torn(geo, m, w, h, code, tone=0.5):
        """Plate with ragged edges."""
        n = 11
        outline = []
        for i in range(n):
            t = 2 * math.pi * i / n
            r = 1 / max(abs(math.cos(t)) / w, abs(math.sin(t)) / h) * rng.uniform(0.72, 1.05)
            outline.append((math.sin(t) * r, math.cos(t) * r))
        prism(geo, outline, 0.07, m, 0.014, code, side_code=BARE, tone=tone, support=0.03)

    a = model.part("scrap_a")  # hull plates on a bent spar
    torn(a, move(0, 0.12, 0.05) @ rotate("x", 12), 0.62, 0.78, PRIMARY)
    torn(a, move(0.32, -0.10, -0.25) @ rotate("z", -38) @ rotate("x", -15), 0.48, 0.55, SECONDARY, 0.7)
    torn(a, move(-0.36, -0.06, 0.30) @ rotate("z", 30), 0.40, 0.48, ACCENT)
    truss(a, (-0.15, -0.16, -0.95), (0.10, 0.0, 0.95), 0.20, 5, 0.026, 0.016, sides=5)
    for k in range(4):
        y = -0.10 + 0.05 * k
        pipe(a, [(-0.3 + 0.18 * k, y, -0.5), (-0.2 + 0.16 * k, y - 0.10, -0.1), (-0.28 + 0.2 * k, y, 0.45), (-0.1 + 0.2 * k, y + 0.22, 0.78)], 0.026, 6,
             (HOT, BARE, RUBBER, BARE)[k], smooth=1)  # fmt: skip
    vent(a, move(0.05, 0.185, 0.10) @ rotate("x", 12), 0.5, 0.30, 6, SECONDARY)

    b = model.part("scrap_b")  # a turbine torn from its pod
    lathe(b, [(-0.62, 0.44), (-0.55, 0.52), (-0.1, 0.56), (0.0, 0.50), (0.12, 0.50), (0.2, 0.55), (0.42, 0.50), (0.46, 0.44), (0.40, 0.40), (-0.2, 0.36)], move(), 20,
          codes=[BARE, HOT, BARE, MACHINERY, BARE, PRIMARY, BARE, BARE, RUBBER], wear=[0.5, 1, 1, 0, 0, 1, 1, 1, 1, 0], cap=(True, True), tone=0.4)  # fmt: skip
    for k in range(12):
        t = 2 * math.pi * k / 12
        c, s = math.cos(t), math.sin(t)
        slab(b, (0.05, 0.014, 0.12), matrix(vec(c * 0.25, s * 0.25, 0.28), vec(c, s, 0), vec(-s * 0.8, c * 0.8, 0.6), vec(s * 0.6, -c * 0.6, 0.8)) @ move(0, 0, 0)
             @ np.diag([5.0, 1, 1, 1]), BARE)  # fmt: skip
    lathe(b, [(0.1, 0.10), (0.34, 0.10), (0.44, 0.0)], move(), 12, BARE, cap=(False, False))
    for k in range(5):
        t = 2 * math.pi * k / 5
        c, s = math.cos(t) * 0.60, math.sin(t) * 0.60
        pipe(b, [(c * 0.9, s * 0.9, -0.5), (c * 1.05, s * 1.05, -0.2), (c, s, 0.1), (c * 1.15, s * 1.15, 0.45 + 0.1 * (k % 2))], 0.028, 6, (HOT, BARE)[k % 2], smooth=1)
    torn(b, move(0.55, 0.30, -0.10) @ rotate("z", -55), 0.36, 0.55, SECONDARY)

    c = model.part("scrap_c")  # a power cell that still holds charge
    prism(c, [(-0.72, -0.30), (0.72, -0.30), (0.78, 0.0), (0.72, 0.30), (-0.72, 0.30), (-0.78, 0.0)], 0.56, move(), 0.04, SECONDARY, support=0.03)
    for side in (1, -1):
        face = Plane(move(0, side * 0.28, 0) @ (np.eye(4) if side > 0 else rotate("z", 180)))
        plate(c, face, [(-0.62, -0.22), (0.10, -0.22), (0.10, 0.22), (-0.62, 0.22)], profile(0.035, 0.01, support=0.02), PRIMARY)
        light_strip(c, face, 0.18, 0.62, -0.17, -0.05, height=0.05, frame=0.014)
        light_strip(c, face, 0.18, 0.62, 0.05, 0.17, height=0.05, frame=0.014)
        decal(c, face, -0.26, 0, 0.42, 0.21, "danger", DECAL_ACCENT, turn=90, lift=0.039)
        for p in ((-0.55, -0.16), (-0.55, 0.16), (0.03, -0.16), (0.03, 0.16)):
            bolt(c, face.frame(*p, 0.035), 0.022)
    for s in (1, -1):
        lathe(c, [(-0.05, 0.16), (0.10, 0.18), (0.16, 0.15), (0.16, 0.10), (0.05, 0.08)], look((0, 0, s * 0.74), (0, 0, s)), 12, BARE, wear=[0, 1, 1, 1, 0])
        for k in range(3):
            pipe(c, [(0.1 * (k - 1), 0.02 * k, s * 0.82), (0.16 * (k - 1), 0.12, s * 0.98), (0.28 * (k - 1), 0.05 - 0.1 * k, s * 1.10)], 0.018, 5, (HOT, RUBBER, ACCENT)[k])
    for x in (-0.33, 0.33):
        box(c, (0.05, 0.62, 1.2), move(x, 0, 0), 0.015, BARE)
    model.finish(ao_distance=0.6)


def alien_core():
    """Alien core, 2.5 m: what is left of a big one. It floats and glows."""
    model = Model("pickup_core")
    geo = model.part("hull")
    rng = np.random.default_rng(12)
    lathe(geo, [(-0.62 * math.cos(t), 0.60 * math.sin(t)) for t in np.linspace(0.03, math.pi - 0.03, 11)], look((0, 0, 0), (0, 1, 0), (0, 0, 1)), 22, HEART,
          emit=[1] * 11, cap=(False, False))  # fmt: skip
    for k in range(5):  # shards of shell that still hug it
        t = 2 * math.pi * k / 5
        c, s = math.cos(t), math.sin(t)
        lean = rng.uniform(-0.15, 0.15)
        rib(geo, [(c * 0.42, -0.86, s * 0.42), (c * 0.90, -0.38, s * 0.90), (c * 0.98 + lean, 0.28, s * 0.98), (c * 0.62 + lean, 0.86 + 0.18 * (k % 2), s * 0.62)], 0.24, 0.10,
            rng, breaks=4, count=9, up=(c, 0.1, s), code=SHELL if k % 2 else HORN, flare=0.12)  # fmt: skip
    for k in range(6):
        t = 2 * math.pi * (k + 0.5) / 6
        c, s = math.cos(t), math.sin(t)
        pipe(geo, [(c * 0.5, -0.3, s * 0.5), (c * 0.72, -0.62, s * 0.72), (c * 0.45, -0.95, s * 0.45), (c * 0.55, -1.25 - 0.06 * k, s * 0.4)], 0.05, 6, SINEW, smooth=1)
    model.finish(ao_distance=0.8, spill=1.0)


def mine():
    """Alien mine, 3.4 m in radius: a seed pod with a burning heart, thorns on all sides."""
    model = Model("alien_mine")
    geo = model.part("hull")
    rng = np.random.default_rng(8)
    lathe(geo, [(-1.25 * math.cos(t), 1.25 * math.sin(t)) for t in np.linspace(0.03, math.pi - 0.03, 11)], move(), 22, HEART, emit=[1] * 11, cap=(False, False))
    # Evenly spread directions
    points = []
    for i in range(20):
        y = 1 - 2 * (i + 0.5) / 20
        t = i * 2.39996
        points.append(vec(math.cos(t) * math.sqrt(1 - y * y), y, math.sin(t) * math.sqrt(1 - y * y)))
    for i, d in enumerate(points):
        side = np.cross(d, (0.3, 1, 0.2))
        side = side / np.linalg.norm(side)
        if i % 2 == 0:  # long thorns with a shelled foot
            reach = float(rng.uniform(2.9, 3.4))
            thorn = Sweep([(d * 1.05, 0.50, 0.42), (d * 1.55 + side * 0.10, 0.40, 0.32), (d * 2.3 + side * 0.16, 0.20, 0.16), (d * reach, 0.02, 0.02)], up=side, keel=1.1)
            shells(geo, thorn, [0.0, 0.26, 0.52, 1.0], count=9, flare=0.18, rng=rng, code=(SHELL, SHELL, HORN)[i // 2 % 3])
        else:  # plates that let the fire through between them
            petal = Sweep([(d * 1.18 - side * 0.78, 0.05, 0.03), (d * 1.44 - side * 0.35, 0.50, 0.10), (d * 1.50 + side * 0.12, 0.56, 0.12), (d * 1.30 + side * 0.72, 0.06, 0.03)],
                          up=d, keel=1.0)  # fmt: skip
            shells(geo, petal, [0.0, 0.5, 1.0], count=9, flare=0.10, rng=rng)
            spike(geo, d * 1.5, d * rng.uniform(2.0, 2.4) + side * 0.2, 0.13, code=HORN, sides=5)
    for i in range(0, 20, 5):
        d = points[i + 1]
        sac(geo, d * 1.5 + (0.3, 0.1, 0.2), d, 0.30, rng, claws=3, sides=9, emit=0.9)
    core(geo, Sweep([((0, -1.18, 0), 0.2, 0.2), ((0, -1.6, 0.1), 0.16, 0.16)], up=(0, 0, 1)), 7, 2, 1.0)
    model.finish(ao_distance=1.2, spill=0.8)


MODELS = {"prop_buoy": buoy, "projectile_missile": missile, "pickup_scrap": scrap, "pickup_core": alien_core, "alien_mine": mine}
wanted = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else list(MODELS)
del Geo
for name in wanted:
    MODELS[name]()
