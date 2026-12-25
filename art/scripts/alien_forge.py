"""Builds the machines that stand about in chapter 3, one file each.

    /Applications/Blender.app/Contents/MacOS/Blender --background --python art/scripts/alien_forge.py [-- name ...]

`alien_smelter`, a floating foundry with its furnace in the belly and four radiators on booms, and
`alien_sunshade`, a sail of 340 m that keeps the storm off it. Zones: Smelter.ts in
src/gameplay/enemies.
"""

import math
import os
import sys

import numpy as np

sys.dont_write_bytecode = True
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from alienkit import seam_light  # noqa: E402
from forgekit import Sheet, cable, cast, chimney, crust, ember, gantry, gear, hoop, limb, molten, ram, windows  # noqa: E402
from shipkit import (  # noqa: E402
    ACCENT, BARE, ENGINE, FOIL, HEART, HORN, HOT, LAMP, MACHINERY, PRIMARY, RUBBER, SECONDARY, SHELL, SIGNAL, STRIP, Geo, Model, Plane, Tube, box,
    lathe, look, matrix, move, pipe, plate, prism, profile, skin, slab, unit, vec,
)  # fmt: skip

UP = (0, 1, 0)


def smelter():
    model = Model("alien_smelter")
    hull = model.part("hull")
    rng = np.random.default_rng(1500)
    axis = look((0, 0, 0), UP, (0, 0, 1))
    # A converter: belly, shoulders, throat. Heights along y
    shape_ = [(-22, 15.0), (-17, 20.0), (-9, 24.6), (4, 26.0), (22, 25.6), (33, 22.5), (43, 16.5), (52, 12.2), (60, 11.0)]
    radius = lambda z: np.interp(z, [p[0] for p in shape_], [p[1] for p in shape_])  # noqa: E731
    lathe(hull, [(z, r - 1.1) for z, r in shape_], axis, 32, MACHINERY, cap=(False, False))
    body = Tube(radius, axis)
    rows = [-21.5, -14, -4.5, 3.4, 12.6, 22.5, 32, 41.5, 51, 58.5]
    for ring, (z0, z1) in enumerate(zip(rows, rows[1:])):
        n = 16 if z0 < 40 else 10
        for k in range(n):
            w = 360 / n
            if ring == 3:
                continue  # belt of the booms
            r = rng.random()
            if r < 0.05:
                continue
            code = HOT if r < 0.13 or ring >= 7 else PRIMARY if r < 0.5 else SECONDARY
            split = 2 if rng.random() < 0.25 else 1
            for j in range(split):
                a0, a1 = z0 + (z1 - z0) * j / split, z0 + (z1 - z0) * (j + 1) / split
                plate(hull, body, [(a0 + 0.22, k * w + 0.7), (a1 - 0.22, k * w + 0.7), (a1 - 0.22, (k + 1) * w - 0.7), (a0 + 0.22, (k + 1) * w - 0.7)],
                      profile(0.5 + 0.7 * rng.random(), 0.22, base=-0.9, support=0), code, db=w / 2, tone=float(np.clip(rng.normal(0.5, 0.2), 0, 1)))  # fmt: skip
    for z, e in ((-14, 0.7), (22.5, 0.55), (41.5, 0.6)):  # heat in the joints
        r = float(radius(z))
        lathe(hull, [(z - 0.45, r - 0.15), (z, r + 0.12), (z + 0.45, r - 0.15)], axis, 32, STRIP, emit=[e * 0.3, e, e * 0.3], cap=(False, False))
    # Belt: machinery between two flanges, the booms grow out of it
    lathe(hull, [(2.6, 24.5), (2.8, 27.8), (4.2, 28.2), (4.6, 26.4), (11.4, 26.4), (11.8, 28.2), (13.2, 27.8), (13.4, 24.5)], axis, 32,
          codes=[SECONDARY, BARE, SECONDARY, MACHINERY, SECONDARY, BARE, SECONDARY], wear=[0, 1, 1, 0, 0, 1, 1, 0], cap=(False, False))  # fmt: skip
    for k in range(24):
        t = 2 * math.pi * (k + 0.5) / 24
        out = vec(math.cos(t), 0, math.sin(t))
        box(hull, (1.6, 6.0, 1.7), matrix(out * 27.0 + (0, 8, 0), np.cross(UP, out), vec(0, 1, 0), out), 0.25, (SECONDARY, HOT, PRIMARY)[k % 3])
    # Buttresses from the belly to the shoulder, between the booms
    for k in range(4):
        t = math.pi / 4 + math.pi / 2 * k
        out = vec(math.cos(t), 0, math.sin(t))
        side = np.cross(UP, out)
        path = [out * 21 + (0, -20, 0), out * 29.5 + (0, -10, 0), out * 31.5 + (0, 8, 0), out * 28.5 + (0, 27, 0), out * 18.5 + (0, 44, 0)]
        for p, q, w in zip(path, path[1:], (2.6, 3.2, 3.2, 2.6)):
            loft, long = limb(p, q, [(0, w, 2.2, 2.6, 0.8), (1, w * 0.95, 2.2, 2.6, 0.8)], up=out)
            skin(hull, loft, 0, 2, SECONDARY, tone=0.5)
            box(hull, (w * 2.5, 1.4, 2.2), loft.m @ move(0, 2.2, long * 0.5), 0.35, HOT)
        lathe(hull, [(-3.4, 2.4), (3.4, 2.4)], look(path[2], side), 10, BARE, wear=[1, 1])
        ram(hull, out * 30 + (0, 11, 0) + side * 5.4, out * 23.5 + (0, 33, 0) + side * 4.4, 1.1)
        ram(hull, out * 30 + (0, 11, 0) - side * 5.4, out * 23.5 + (0, 33, 0) - side * 4.4, 1.1)
        # Small stacks around the throat
        a = out * 15.5 + (0, 38, 0)
        chimney(hull, a, a + out * 2.5 + (0, 25 - 3 * (k % 2), 0), 2.7, rng, bands=3, sides=12)
        cable(hull, [out * 28 + (0, -6, 0) + side * 7, out * 33 + (0, 2, 0) + side * 8, out * 32 + (0, 18, 0) + side * 7, out * 25 + (0, 28, 0) + side * 6], 0.8, (HOT, RUBBER)[k % 2], 7)
    windows(hull, body, [(z, b) for z in (6.2, 9.8) for b in range(0, 360, 6)], rng, 0.9, 0.4, 1.8)
    windows(hull, body, [(z, b) for z in (-9, 17.5, 28) for b in range(3, 360, 9)], rng, 0.8, 0.4, 1.4)
    # Mouth of the converter: a crown of iron, molten metal below its rim
    lathe(hull, [(56, 10.6), (58, 12.8), (60, 13.4), (65.5, 14.2), (68, 13.8), (68, 11.6), (62, 9.6), (58, 9.4)], axis, 26, codes=[SECONDARY, BARE, HOT, BARE, SECONDARY, HOT, HOT],
          wear=[0, 1, 1, 0.5, 1, 1, 0, 0], cap=(False, False), tone=0.4)  # fmt: skip
    molten(hull, axis @ move(0, 0, 62.6), 9.9, rng, 22, 0.9, 6, 0.5)
    for k in range(9):
        t = 2 * math.pi * k / 9
        out = vec(math.cos(t), 0, math.sin(t))
        prism(hull, [(-3.5, -1.9), (3.2, -1.6), (4.6, 0), (3.2, 1.6), (-3.5, 1.9)], 1.3, matrix(out * 14.0 + (0, 65.6, 0), np.cross(UP, out), out, vec(0, 1, 0)), 0.3, SECONDARY, tone=0.3 + 0.05 * k)
    for t0, long in ((0.4, 15), (1.9, 9), (3.3, 19), (4.5, 8), (5.6, 12)):  # metal that has run over
        def wall(a, b, t0=t0):
            r = np.interp(a, [40, 51, 57, 60, 68], [20.0, 14.4, 12.2, 14.6, 15.2])
            t = t0 + b / r
            return np.stack([np.cos(t) * r, a, np.sin(t) * r], -1)

        run = Sheet(wall, vec(math.cos(t0), 0.2, math.sin(t0)))
        seam_light(hull, run, [(67.5 - long * k, 0.4 * math.sin(k * 5 + t0)) for k in np.linspace(0, 1, 7)], 1.9, 0.75, lift=0.3, code=ENGINE)

    # Booms: they stay when a radiator is shot off, and end in a flange with torn pipes
    for i, (x, z) in enumerate(((1, 0), (0, 1), (-1, 0), (0, -1))):
        d = vec(x, 0, z)
        side = np.cross(UP, d)
        beam, long = limb(d * 25 + (0, 8, 0), d * 47.5 + (0, 8, 0), [(0, 5.4, 4.4, 4.4, 1.6), (0.5, 4.2, 3.6, 3.6, 1.3), (1, 4.8, 4.0, 4.0, 1.5)], up=UP)
        cast(hull, beam, [1, long * 0.36, long * 0.72, long - 0.5], lambda _b, _f: HOT if rng.random() < 0.15 else PRIMARY if rng.random() < 0.4 else SECONDARY, rng, gap=0.25, height=0.7, bevel=0.2, inset=0.7,
             corner=1.2)  # fmt: skip
        ember(hull, beam, long * 0.36, 0.8, 0.2, 0.6)
        ram(hull, d * 27 + (0, -5, 0), d * 44 + (0, 4.6, 0), 1.2)
        ram(hull, d * 26 + (0, 20, 0), d * 42 + (0, 11.6, 0), 1.0)
        for s in (1, -1):
            pipe(hull, [d * 26 + side * s * 6.6 + (0, 10, 0), d * 36 + side * s * 6.0 + (0, 9.5, 0), d * 48.5 + side * s * 5.6 + (0, 9, 0)], 1.0, 8, HOT, smooth=1)
        end = look(d * 47.6 + (0, 8, 0), d)
        lathe(hull, [(-1.2, 5.2), (-0.8, 6.8), (1.0, 6.8), (1.4, 6.2), (1.4, 4.0), (0.6, 3.6), (0.6, 0)], end, 18, codes=[SECONDARY, BARE, SECONDARY, SECONDARY, HOT, MACHINERY], wear=[0, 1, 1, 1, 0.5, 0, 0], cap=(False, False))
        cooler(model.part(f"cooler_{i + 1}"), d, side, rng)
        model.pivot(f"cooler_{i + 1}", d * 62 + (0, 8, 0))
        model.point(f"smoke_cooler_{i + 1}", d * 50 + (0, 9, 0), d + (0, 0.5, 0), 3)

    # Belly: a collar with teeth, the furnace hangs open below it
    gear(hull, axis @ move(0, 0, -23.4), 21, 3.0, 26, HOT, tone=0.35)
    lathe(hull, [(-21, 15), (-23, 17.2), (-26, 17.6), (-27.4, 16.4), (-27.4, 13.4), (-24, 12.4), (-22, 12)], axis, 28, codes=[SECONDARY, SECONDARY, BARE, SECONDARY, HOT, HOT], wear=[0, 0.5, 1, 1, 1, 0.5, 0],
          cap=(False, False))  # fmt: skip
    fire = model.part("furnace")
    middle = vec(0, -34, 0)
    m = look(middle, (0, -1, 0), (0, 0, 1))  # local z is down
    lathe(fire, [(-12, 8.0), (-8, 10.4), (-2, 11.6), (4, 11.0), (8.4, 8.0), (10.6, 4.4), (11.2, 0)], m, 26, codes=[HEART] * 6, emit=[1] * 7, cap=(False, False))
    for z, r in ((-6.5, 12.4), (1.0, 13.4), (7.5, 10.4)):
        lathe(fire, [(z - 1.1, r), (z - 0.9, r + 1.4), (z + 0.9, r + 1.4), (z + 1.1, r), (z, r - 0.7), (z - 1.1, r)], m, 26, codes=[SECONDARY, HOT, SECONDARY, HOT, HOT], wear=[0, 1, 1, 0, 0, 0], cap=(False, False), tone=0.6)
    for k in range(8):
        t = 2 * math.pi * k / 8
        out = vec(math.cos(t), 0, math.sin(t))
        points = [out * 12.6 + (0, -24, 0), out * 14.3 + (0, -30, 0), out * 14.3 + (0, -37, 0), out * 10.4 + (0, -43.4, 0), out * 5.0 + (0, -48.0, 0)]
        for p, q, w in zip(points, points[1:], (1.3, 1.3, 1.2, 0.9)):
            loft, _ = limb(p, q, [(0, w, 0.9, 0.9, 0.3), (1, w * 0.85, 0.9, 0.9, 0.3)], up=out)
            skin(fire, loft, 0, 2, SECONDARY if k % 2 else HOT, tone=0.4)
    lathe(fire, [(12.6, 5.4), (13.8, 5.6), (14.6, 4.8), (14.6, 3.2), (13.0, 2.8)], m, 16, codes=[SECONDARY, BARE, SECONDARY, HOT], wear=[0, 1, 1, 1, 0], cap=(False, False))
    for x, z, long in ((0, 0, 9), (1.4, 0.8, 5), (-1.2, 1.0, 6.5)):  # drops on their way out
        lathe(fire, [(0, 0.9), (long * 0.4, 0.45), (long * 0.8, 0.5), (long * 0.95, 0.8), (long, 0)], m @ move(x, z, 12), 7, ENGINE, emit=[0.9, 0.7, 0.7, 0.9, 1], cap=(False, False))
    model.pivot("furnace", middle)
    shutter = model.part("furnace_shutter")

    def shell(a, b):
        t, f = np.radians(a), np.radians(b)
        return np.stack([np.sin(t) * np.cos(f), -np.cos(t) * 1.02, np.sin(t) * np.sin(f)], -1) * 15.4 + middle

    lid = Sheet(shell, lambda p: p - middle, (0.1, 0.1))
    for k in range(8):
        b = 45 * k
        crust(shutter, lid, [(28, b - 18), (28, b + 18), (60, b + 21), (112, b + 21), (112, b - 21), (60, b - 21)], 5, rng, thick=0.8, bed=-1.0, gap=0.2, bevel=0.22, emit=0.5, step=16, rough=0.4,
              codes=(SHELL, SECONDARY, PRIMARY))  # fmt: skip
    model.pivot("furnace_shutter", middle)
    for a, b in ((0, 0.6), (2.2, 2.9)):
        out0, out1 = vec(math.cos(a) * 29, 15, math.sin(a) * 29), vec(math.cos(b) * 29, 15, math.sin(b) * 29)
        gantry(hull, out0, out1, 2.6, lamps=3)
    model.point("muzzle_slag", (0, 68, 0), UP, 9)
    model.point("smoke_chimney", (0, 69, 0), UP, 9)
    model.point("smoke_furnace", (0, -28, 0), (0, -1, 0), 8)
    model.point("light_furnace", (0, -46, 0), (0, -1, 0), 120)
    model.point("smoke_hull", (18, 40, 10), UP, 5)
    for part, geo in model.parts.items():
        print(f"    {part:<18}{geo.triangles():>7}")
    model.finish(ao_distance=11, ao_samples=56, spill=0.8)


def cooler(geo, d, side, rng):
    """Radiator: a stack of thin fins on glowing tubes, in an iron frame."""
    at = d * 62 + vec(0, 8, 0)
    up = vec(0, 1, 0)
    for k in range(9):
        x = (k - 4) * 2.75
        high = 12.6 - 0.18 * (k - 4) ** 2
        fin = matrix(at + side * x, up, side, d)  # polygon is (along d, along up)
        outline = [(-9.5, -high * 0.72), (-6.0, -high), (9.0, -high), (12.5, -high * 0.66), (12.5, high * 0.66), (9.0, high), (-6.0, high), (-9.5, high * 0.72)]
        # Heat is painted into the fins, so that `setStripGlow` lights them up as a whole.
        sheet = Geo()
        prism(sheet, outline, 0.42, fin, 0.12, HORN, tone=0.25 + 0.05 * k, support=2.6)
        sheet.wear = [0.05 + 0.18 * max(0.0, 1 - float(np.linalg.norm(p - at - side * x)) / 15) + (0.06 if k in (0, 8) else 0) for p in sheet.v]
        sheet.calm = [False] * len(sheet.f)
        Geo.painted.update(sheet.isle)
        geo.add(sheet)
        for a in (-3.0, 4.5):
            slab(geo, (high * 1.7, 0.7, 0.9), fin @ move(0, 0, a), SECONDARY)
    for y in (-7.6, 0.0, 7.6):
        for a in (-6.4, 1.0, 8.4):
            m = look(at + up * y + d * a, side)
            lathe(geo, [(-12.6, 0.75), (12.6, 0.75)], m, 8, STRIP, emit=[0.12, 0.12], cap=(False, False))
            for s in (-12.6, 12.6):
                lathe(geo, [(-0.7, 1.1), (-0.5, 1.4), (0.5, 1.4), (0.7, 1.1)], m @ move(0, 0, s), 8, SECONDARY, wear=[1, 1, 1, 1])
    for s in (-1, 1):  # headers and the frame
        for a in (-6.4, 1.0, 8.4):
            pipe(geo, [at + side * s * 13.4 + d * a - up * 8.6, at + side * s * 13.4 + d * a + up * 8.6], 0.8, 8, HOT)
        for y in (-10.6, 10.6):
            slab(geo, (1.2, 1.3, 19), matrix(at + side * s * 12.4 + up * y + d * 1.4, side, up, d), SECONDARY)
    for y in (-11.4, 11.4):
        for a in (-6.5, 8.6):
            slab(geo, (26, 1.1, 1.6), matrix(at + up * y + d * a, side, up, d), SECONDARY)
    lathe(geo, [(-13.0, 5.4), (-12.4, 6.2), (-11.0, 6.2), (-10.4, 5.0), (-9.6, 3.0)], look(at, d), 16, codes=[SECONDARY, BARE, SECONDARY, SECONDARY], wear=[0, 1, 1, 0.5, 0])
    lathe(geo, [(0, 0.5), (0.5, 0.5), (0.8, 0)], look(at + d * 12.8 + up * 8.8, d), 8, LAMP, emit=[1, 1, 1], cap=(False, False))


def sunshade():
    model = Model("alien_sunshade")
    hull = model.part("hull")
    rng = np.random.default_rng(340)

    def sail(a, b):  # a along y, b along x: it bellies towards the sun between its masts
        return np.stack([b, a, 2.2 + 3.2 * np.cos(np.pi * a / 90) * np.cos(np.pi * b / 90) - 3.0 * ((np.abs(a) / 170) ** 4 + (np.abs(b) / 170) ** 4)], -1)

    lane = 336 / 10

    def quilt(a, b):  # every lane is blown out between its seams
        across = ((np.asarray(b) + 168) / lane) % 1.0
        return sail(a, b) + np.stack([0 * across, 0 * across, 4.6 * np.sqrt(np.clip(4 * across * (1 - across), 0, 1))], -1)

    front, rear = Sheet(quilt, (0, 0, 1), (0.5, 0.05)), Sheet(sail, (0, 0, -1), (0.5, 0.5))
    # Lanes of foil, each patched from sheets of its own length
    edges = np.linspace(-168, 168, 11)
    for i, (b0, b1) in enumerate(zip(edges, edges[1:])):
        a = -168.0
        while a < 167:
            step = float(rng.uniform(20, 46))
            a1 = min(168.0, a + step) if 168 - a - step > 14 else 168.0
            r = rng.random()
            code = FOIL if r < 0.80 else HOT if r < 0.92 else ACCENT
            corners = [(a + 0.35, b0 + 0.3), (a1 - 0.35, b0 + 0.3), (a1 - 0.35, b1 - 0.3), (a + 0.35, b1 - 0.3)]
            lift = float(rng.uniform(0.0, 0.7))
            plate(hull, front, corners, [(0, -0.5, 0), (0, 0.25 + lift, 0.4), (0.3, 0.45 + lift, 0.6)], code, da=34, db=lane / 5, tone=float(np.clip(rng.normal(0.5, 0.25), 0, 1)))
            plate(hull, rear, corners, [(0, -0.5, 0), (0, 0.2, 0.3), (0.3, 0.35, 0.5)], RUBBER if rng.random() < 0.6 else SECONDARY, da=34, db=34, tone=float(rng.uniform(0.2, 0.8)))
            if rng.random() < 0.22:  # a patch over a hole
                pa, pb = rng.uniform(a + 6, a1 - 6), rng.uniform(b0 + 8, b1 - 8)
                n = int(rng.integers(5, 7))
                spots = [(pa + math.sin(q) * rng.uniform(3.5, 6.5), pb + math.cos(q) * rng.uniform(3.5, 6.5)) for q in np.arange(n) * 2 * math.pi / n]
                plate(hull, front, spots, [(0, 0, 0), (0, 0.9 + lift, 0.5), (0.25, 1.15 + lift, 0.8)], PRIMARY if rng.random() < 0.5 else FOIL, tone=float(rng.uniform(0.2, 0.8)))
            a = a1
    # Frame: a yard along every edge, with claws that grip the foil
    corners = [vec(170, 170, -3), vec(-170, 170, -3), vec(-170, -170, -3), vec(170, -170, -3)]
    for p, q in zip(corners, [*corners[1:], corners[0]]):
        for k in range(4):
            a, b = p + (q - p) * k / 4, p + (q - p) * (k + 1) / 4
            loft, long = limb(a, b, [(0, 2.6, 2.6, 2.6, 0.9), (0.5, 3.2, 3.2, 3.2, 1.1), (1, 2.6, 2.6, 2.6, 0.9)], up=(0, 0, -1))
            skin(hull, loft, 0, 3, SECONDARY if k % 2 else PRIMARY, tone=0.5)
            for j in range(3):
                box(hull, (7.4, 2.0, 2.6), loft.m @ move(0, -1.6, long * (0.2 + 0.3 * j)), 0.4, BARE if j == 1 else HOT)
        d = unit(p)
        box(hull, (15, 15, 9), look(p * (0.985, 0.985, 1), (0, 0, 1), UP), 1.6, SECONDARY)
        lathe(hull, [(0, 1.0), (0.8, 1.0), (1.4, 0)], look(p + d * 9 + (0, 0, -2), d), 8, SIGNAL, emit=[1, 1, 1], cap=(False, False))
    # Hub in the middle of the dark side, spars to the masts, a web of stays
    hub = look((0, 0, -3), (0, 0, -1), UP)
    lathe(hull, [(0, 17), (3, 17), (4, 15), (8, 12), (9, 9), (22, 5.0), (24, 6.2), (27, 6.2), (28, 5.0), (40, 1.2)], hub, 18,
          codes=[SECONDARY, BARE, PRIMARY, SECONDARY, SECONDARY, SECONDARY, BARE, SECONDARY, HOT], wear=[0, 1, 1, 0.5, 1, 0, 1, 1, 1, 0.5], cap=(False, True))  # fmt: skip
    hoop(hull, hub, 11.0, 7.6, 0.9, 1.6, 18, 0.7)
    for i, (x, y) in enumerate(((1, 1), (-1, 1), (-1, -1), (1, -1))):
        way = vec(x, y, 0)
        a, b = vec(x * 10, y * 10, -9), vec(x * 82, y * 82, -13)
        loft, long = limb(a, b, [(0, 3.4, 3.0, 3.0, 1.0), (1, 2.4, 2.4, 2.4, 0.8)], up=(0, 0, -1))
        skin(hull, loft, 0, 2, SECONDARY)
        for k in range(6):
            box(hull, (8, 1.4, 1.8), loft.m @ move(0, 0, long * (k + 0.5) / 6), 0.3, HOT)
        strip = Plane(loft.m @ move(0, 3.05, long / 2))
        for k in range(5):
            plate(hull, strip, [(-long / 2 + 6 + k * 19, -0.5), (-long / 2 + 20 + k * 19, -0.5), (-long / 2 + 20 + k * 19, 0.5), (-long / 2 + 6 + k * 19, 0.5)],
                  [(0, -0.5, 0), (0, 0.25, 0.3), (0.12, 0.25, 0.3), (0.15, 0.1, 0)], RUBBER, fill_code=STRIP, emit=0.7)  # fmt: skip
        for far in ((168, 168), (168, 60), (60, 168)):
            pipe(hull, [(0, 0, -40), (x * far[0], y * far[1], -5)], 0.45, 4, BARE)
        for far in ((168, 92), (92, 168), (168, 168), (20, 92), (92, 20)):
            pipe(hull, [(x * 90, y * 90, -12), (x * far[0], y * far[1], 0.5)], 0.7, 5, SECONDARY)
        # Socket that stays when the mast is gone
        socket = look((x * 90, y * 90, -1), (0, 0, -1), UP)
        lathe(hull, [(0, 8), (3, 8), (4, 7), (4, 4.6), (2, 4)], socket, 16, codes=[SECONDARY, BARE, SECONDARY, HOT], wear=[0, 1, 1, 1, 0], cap=(False, True))
        strut(model.part(f"strut_{i + 1}"), vec(x * 90, y * 90, -16), way)
        model.pivot(f"strut_{i + 1}", (x * 90, y * 90, -3))
        model.point(f"smoke_strut_{i + 1}", (x * 90, y * 90, -18), (0, 0, -1), 4)
    model.point("smoke_hull", (0, 0, -30), (0, 0, -1), 5)
    for part, geo in model.parts.items():
        print(f"    {part:<18}{geo.triangles():>7}")
    model.finish(ao_distance=14, ao_samples=48, spill=0.6)


def strut(geo, at, way):
    """Mast with a winch: it keeps one quarter of the sail taut."""
    m = look(at, (0, 0, -1), UP)
    lathe(geo, [(-13, 4.4), (-11, 5.4), (-7, 5.4), (-6, 6.6), (5, 6.6), (6, 5.0), (12, 3.4), (12.4, 4.4), (14.4, 4.4), (14.8, 3.0), (19, 0.8)], m, 18,
          codes=[SECONDARY, SECONDARY, SECONDARY, PRIMARY, SECONDARY, SECONDARY, BARE, HOT, BARE, SECONDARY], wear=[0, 1, 0.5, 1, 1, 0.5, 0.5, 1, 1, 1, 0], tone=0.5)  # fmt: skip
    hoop(geo, m, 6.5, 0, 1.4, 1.0, 18, 0.9)
    for k in range(4):  # arms with claws that hold the stays
        t = math.pi / 4 + math.pi / 2 * k + 0.4
        out = m[:3, 0] * math.cos(t) + m[:3, 1] * math.sin(t)
        a, b, c = at + out * 5.5 + (0, 0, -3), at + out * 11 + (0, 0, -5), at + out * 13 + (0, 0, 9)
        for p, q, w in ((a, b, 1.7), (b, c, 1.4)):
            loft, _ = limb(p, q, [(0, w, w, w, 0.5), (1, w * 0.8, w * 0.8, w * 0.8, 0.4)], up=np.cross(out, (0, 0, 1)))
            skin(geo, loft, 0, 2, SECONDARY)
        lathe(geo, [(-2.0, 1.6), (-1.8, 2.3), (1.8, 2.3), (2.0, 1.6)], look(b, np.cross(out, (0, 0, 1))), 9, HOT, wear=[1, 1, 1, 1])
        ram(geo, at + out * 6 + (0, 0, 6), at + out * 12 + (0, 0, 2), 0.8)
    spool = look(at + (0, 0, -8), unit(way), (0, 0, 1))
    lathe(geo, [(-7, 2.6), (-6.4, 4.6), (-5.4, 4.6), (-5.0, 3.0), (5.0, 3.0), (5.4, 4.6), (6.4, 4.6), (7, 2.6)], spool, 14, codes=[SECONDARY, BARE, SECONDARY, ACCENT, SECONDARY, BARE, SECONDARY],
          wear=[0, 1, 1, 0, 0, 1, 1, 0])  # fmt: skip
    for k in range(5):
        lathe(geo, [(-0.5 + k * 1.9 - 3.8, 2.9), (k * 1.9 - 3.8, 3.5), (0.5 + k * 1.9 - 3.8, 2.9)], spool, 14, HOT, cap=(False, False))
    lathe(geo, [(18.6, 0.7), (19.4, 0.9), (20.2, 0)], m, 8, LAMP, emit=[1, 1, 1], cap=(False, False))


MODELS = {"alien_smelter": smelter, "alien_sunshade": sunshade}
wanted = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else list(MODELS)
for name in wanted:
    MODELS[name]()
