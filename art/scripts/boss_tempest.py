"""Builds the Tempest Twins, the boss of chapter 7: Gale and Surge, one file each.

    /Applications/Blender.app/Contents/MacOS/Blender --background --python art/scripts/boss_tempest.py [-- name ...]

Two armoured fish of 180 m with a forked horn at the bow and a coil on the back. They share all
zones (src/gameplay/enemies/TempestTwins.ts) but are mirror images: Gale wears copper and lays
everything back, fins, barbels and the seams of its armour; Surge is black silver, and everything
on it leans forward like an animal about to strike.

All of their light can be put out, because a fallen twin goes dark: only strips, engines and hearts,
no lamps. The part `seams` holds the lines between the plates, which glow on whoever has the shield.
"""

import math
import os
import sys

import numpy as np

sys.dont_write_bytecode = True
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import finekit  # noqa: E402
from forgekit import bent, block, casting, member, spline, strap, stud  # noqa: E402
from shipkit import (  # noqa: E402
    BARE, ENGINE, HEART, HIDDEN, HOT, MACHINERY, PRIMARY, RUBBER, SECONDARY, SINEW, STRIP, Geo, Loft, Model, Plane, lathe, look, matrix, move, pipe, rotate,
    skin, slab, unit, vec,
)  # fmt: skip
from stormkit import ball_net, bushing, fin, helix, hide, insulator, sleeve, spark, torus, winding  # noqa: E402

UP = (0, 1, 0)


def ring(w, top, low, y=0.0):
    """Right half of a section: back, shoulder, flank, flank below, belly."""
    return [(w * 0.30, y + top), (w * 0.78, y + top * 0.66), (w, y + top * 0.02), (w * 0.80, y - low * 0.62), (w * 0.30, y - low)]


BODY = Loft(
    [
        (-90, ring(1.6, 3.2, 2.8, 1.0)), (-76, ring(5.0, 6.4, 5.6, 0.6)), (-58, ring(9.4, 9.8, 8.6, 0.2)), (-36, ring(13.4, 13.6, 11.4)),
        (-12, ring(16.0, 15.6, 13.0)), (14, ring(17.4, 14.6, 13.2)),
        (36, ring(19.6, 12.8, 12.4)), (54, ring(20.6, 11.0, 11.4)), (66, ring(17.6, 8.6, 9.4)), (72.5, ring(12.0, 5.8, 6.8)),
    ],
    bulge=[0.085, 0.085, 0.075, 0.085, 0.05, 0.035],
)  # fmt: skip


def twin(name, lean):
    """`lean` is -1 for Gale, whose parts are swept back, and 1 for Surge."""
    model = Model(name, fine=0.1)
    rng = np.random.default_rng(180)
    parts = {part: Geo() for part in ("hull", "seams", "horn", "coil")}
    hull, seams = parts["hull"], parts["seams"]
    armour(hull, seams, lean, rng)
    bow(hull, lean)
    mast(parts["horn"], lean)
    generator(parts["coil"], lean)
    fins(hull, seams, lean, rng)
    details(hull, seams, lean, rng)
    engine = Geo()
    nacelle(engine, lean)
    # Everything so far is Gale's side of the pair; Surge is its reflection.
    for part, geo in parts.items():
        model.part(part).add(geo if lean < 0 else geo.mirrored())
    model.part("engine_r").add(engine)
    model.part("engine_l").add(engine.mirrored())
    flip = 1 if lean < 0 else -1

    model.pivot("seams", (0, 0, 0))
    model.pivot("horn", (0, 5, 80))
    model.pivot("coil", (0, 25, -12))
    model.point("muzzle_horn", (0, 5, 93), (0, 0, 1))
    model.point("muzzle_bolt", (0, -8, 72), (0, -0.1, 1))
    model.point("light_horn", (0, 5, 84), (0, 0, 1), 90)
    model.point("light_coil", (0, 27, -12), UP, 90)
    for s, side in ((1, "r"), (-1, "l")):
        model.point(f"exhaust_{side}", (s * 23, 0, -83), (0, 0, -1), 4.6)
        model.point(f"smoke_engine_{side}", (s * 23, 7, -64), UP)
    model.point("smoke_horn", (0, 8, 70), (0, 1, 0.4))
    model.point("smoke_coil", (0, 17, -12), UP)
    model.point("smoke_hull_1", (flip * 8, 12, 34), UP)
    model.point("smoke_hull_2", (-flip * 6, 11, -40), UP)
    for part, geo in model.parts.items():
        print(f"    {part:<12}{geo.triangles():>7}")
    model.finish(ao_distance=9, ao_samples=64, spill=0.10)


CUTS = (70.0, 58.0, 45.0, 32.0, 19.0, 6.0, -7.0, -20.0, -33.0, -46.0, -58.0, -70.0, -82.0)
SLANTS = np.array([0.0, 0.42, 1.0, 0.50, 0.10])
# Scales of one ring as (b0, b1), right half; the rings alternate, so that joints never meet
EVEN = ((-1.1, 0.1), (0.1, 1.05), (1.05, 2.0), (2.0, 3.05), (3.05, 3.95), (3.95, 5.05))
ODD = ((-0.5, 0.5), (0.5, 1.5), (1.5, 2.55), (2.55, 3.5), (3.5, 4.5))


def cut(z, b, lean):
    """Height along the ship of a joint between two rings of armour, at a place round the body. The
    joints are arrows: the flank runs ahead of the back (Surge) or behind it (Gale)."""
    k = 9.0 * np.clip((72 - np.abs(np.asarray(z) + 6)) / 26, 0.15, 1.0)
    fold = np.interp(np.mod(b, 10), np.arange(11), [*SLANTS, *SLANTS[::-1], SLANTS[0]])
    return z + lean * k * fold


def armour(hull, seams, lean, rng):
    """Overlapping scales like those of an armoured fish: thick, domed, with a rolled rim, held at the
    root and standing up a little at the free end."""
    skin(hull, BODY, -1.7, 23, MACHINERY, z=(-89, 64.5), sub=4)
    for bay, (front, back) in enumerate(zip(CUTS, CUTS[1:])):
        root, end = (front, back) if lean < 0 else (back, front)
        way = -1 if lean < 0 else 1  # from the root to the free end, along z
        stripe = bay in (1, 4, 7, 10)
        for low, high in EVEN if bay % 2 == 0 else ODD:
            for s in (1, -1):
                b0, b1 = (low, high) if s > 0 else (9 - high, 9 - low)
                middle = (b0 + b1) / 2
                row = (low + high) / 2 + 0.5  # 0 on the back, 5 under the belly
                if s < 0 and row in (0, 5):
                    continue  # it lies across the middle
                if bay in (6, 7) and row < 0.8 or bay == 0 and row == 5:
                    continue  # the coil stands there, and the chin
                copper = stripe and 1.2 < row < 3.4 or row < 0.8 and bay % 3 != 0 or 0.8 < row < 1.6 and bay % 3 == 2
                half, gap = (b1 - b0) / 2, 0.55
                per = np.linalg.norm(BODY.points(np.array([root]), np.array([middle + 0.02])) - BODY.points(np.array([root]),
                        np.array([middle - 0.02]))) / 0.04
                slim = 0.26 / per
                u = np.linspace(-1, 1, 13)
                over = np.clip((np.abs(u) - 0.55) / 0.45, 0, 1)
                pull = 3.4 * (1 - np.sqrt(1 - over**2 * 0.98)) + 0.5 * u * u
                b = middle + u * (half - slim)
                free = np.stack([cut(end, b, lean) - way * (gap + pull), b], -1)
                foot = np.stack([cut(root, b[::3], lean) + way * gap, b[::3]], -1)
                outline = np.concatenate([foot, free[::-1]])
                tall = float(rng.uniform(0.75, 1.05))
                code = PRIMARY if copper else SECONDARY
                casting(hull, BODY, outline, tall, code, float(np.clip(rng.normal(0.5, 0.2), 0, 1)), edge=0.22, border=0.42, sink=0.16, dome=0.35,
                        base=-1.3, rim=PRIMARY if not copper else HOT if rng.random() < 0.25 else PRIMARY,
                        da=3.2, db=0.16, corners=0, rise=(cut(root, middle, lean), cut(end, middle, lean), 0.95))  # fmt: skip
                for x in (-0.6, -0.2, 0.2, 0.6):  # rivets at the root
                    stud(hull, BODY.frame(float(cut(root, middle + x * half, lean)) + way * 1.35, middle + x * half, tall - 0.12), 0.21)
                if not copper and 0.8 < row < 3.5 and rng.random() < 0.22:
                    at = float(cut(root, middle, lean)) + way * 5.6
                    finekit.dress(hull, BODY, at, middle, half * per * 1.1, 4.2, 0.55, tall + 0.25, turn=0, kinds=("vent", "ribs", "hatch", "ducts"))
    # Light in the gaps, right round the body
    around = np.arange(0, 10, 0.125)
    for i, z in enumerate(CUTS[1:-1], 1):
        bright = 0.36 if i % 2 else 0.13
        isle, rows = Geo.new_isle(), []
        for shift, high, e in ((-0.36, 0.05, 0.2), (-0.17, 0.32, 0.85), (0.17, 0.32, 0.85), (0.36, 0.05, 0.2)):
            p, n = BODY.at(cut(z, around, lean) + shift, around)
            fade = np.where(p[:, 1] > -3, 1.0, 0.45)  # darker on the belly: the light comes down from the coil
            start = len(seams.v)
            rows.append(seams.verts(p + n * high))
            seams.emit[start:] = list(e * bright * fade)
        for a, b in zip(rows, rows[1:]):
            seams.strip(a, b, STRIP, isle)
        seams.face(rows[0], HIDDEN, isle)
        seams.face(rows[-1], HIDDEN, isle)
        for shift in (-0.62, 0.62):  # wires that lead the charge round the ship beside it
            p, n = BODY.at(cut(z, around[::2], lean) + shift, around[::2])
            pipe(hull, [*(p + n * 0.1), (p + n * 0.1)[0]], 0.17, 4, PRIMARY)
    # Conductor along both flanks: a rail of copper on insulators, with the light in its groove
    for s in (1, -1):
        b = 2.12 if s > 0 else 6.88
        line = [(z, b) for z in np.linspace(61, -79, 36)]
        strap(hull, BODY, line, 1.7, 2.15, SECONDARY, 0.5, base=0.9, step=4)
        for side in (-0.62, 0.62):
            p, n = BODY.at(np.linspace(61, -79, 30), np.full(30, b))
            pipe(hull, list(p + n * 2.2 + np.array([0, side, 0])), 0.22, 7, PRIMARY)
        for z in np.linspace(57, -75, 17):
            block(hull, (2.6, 1.0, 1.3), BODY.frame(float(z), b, 2.05), 0.3, SECONDARY)
            for x in (-1.0, 1.0):
                stud(hull, BODY.frame(float(z), b, 2.55) @ move(x, 0, 0), 0.17)
        isle, rows = Geo.new_isle(), []
        for z in np.linspace(60.5, -78.5, 60):
            p, n = BODY.at(z, b)
            rows.append([seams.vert(p[0] + n[0] * high + (0, d * 0.36, 0), 0, e * 0.34) for d, high, e in ((-1, 2.2, 0.3), (-0.4, 2.42, 1),
                    (0.4, 2.42, 1), (1, 2.2, 0.3))])
        for a, c in zip(rows, rows[1:]):
            for k in range(3):
                q = (a[k], a[k + 1], c[k + 1], c[k])
                if np.dot(np.cross(seams.v[q[1]] - seams.v[q[0]], seams.v[q[2]] - seams.v[q[0]]), (s, 0, 0)) > 0:
                    q = q[::-1]
                seams.face(q, STRIP, isle, 0.5, uv=((0, 0),) * 4, decal=0.0)


def bow(hull, lean):
    """Broad blunt head: a wide mouth full of electrodes, living eyes, barbels on both sides."""
    front = look((0, -1.0, 72.2), (0, -0.08, 1))
    wide = (1.62, 0.78)
    lathe(hull, [(-5, 9.7), (-2.0, 9.75), (-1.7, 10.15), (-0.9, 10.2), (-0.5, 9.8), (0.4, 9.2), (0.9, 8.5), (1.1, 7.8), (0.9, 7.1), (0.3, 6.7),
            (-0.6, 6.5), (-1.4, 6.3), (-1.6, 5.9), (-3.4, 5.6), (-6.4, 5.0)], front, 40,
          codes=[SECONDARY, SECONDARY, BARE, SECONDARY, PRIMARY, PRIMARY, SECONDARY, SECONDARY, SECONDARY, RUBBER, SINEW, SINEW, RUBBER, MACHINERY],
          wear=[0, 0.3, 0.9, 0.9, 0.4, 0.4, 0.8, 1, 0.8, 0.6, 0.3, 0, 0, 0, 0], cap=(False, False), squash=wide)  # fmt: skip
    for k in range(34):
        t = 2 * math.pi * (k + 0.5) / 34
        stud(hull, front @ matrix(vec(math.cos(t) * 10.2 * wide[0], math.sin(t) * 10.2 * wide[1], -1.3), vec(0, 0, 1),
                unit(vec(math.cos(t), math.sin(t) * 2, 0)), unit(vec(-math.sin(t) * 2, math.cos(t), 0))), 0.26)
    # Throat: rings of electrodes round a fire
    lathe(hull, [(-7.0, 5.6), (-6.2, 5.0), (-5.9, 2.6), (-5.8, 0)], front, 28, codes=[HIDDEN, ENGINE, ENGINE], emit=[0.1, 0.25, 0.5, 0.8],
            cap=(False, False), squash=wide)
    for z, r in ((-5.3, 4.1), (-4.7, 2.3)):
        lathe(hull, [(z + 0.26 * math.sin(x), r + 0.26 * math.cos(x)) for x in np.linspace(0, 2 * math.pi, 8)], front, 30, PRIMARY, wear=[0.5] * 8,
                cap=(False, False), squash=wide)
    for k in range(12):
        t = 2 * math.pi * k / 12
        a, b = ((front @ vec(math.cos(t) * r * wide[0], math.sin(t) * r * wide[1], z, 1))[:3] for r, z in ((5.7, -4.6), (1.0, -4.4)))
        bent(hull, [a, a * 0.5 + b * 0.5 + (0, 0, 0.5), b], [(0, 0.5), (0.2, 0.45), (0.22, 0.24), (0.8, 0.16), (1, 0.03)], 8, codes=[SECONDARY, BARE,
                PRIMARY, PRIMARY])
    # Teeth: electrodes in glazed sockets, bent inwards, from above and from below
    for up, count, long in ((1, 11, 6.3), (-1, 10, 5.4)):
        for k in range(count):
            x = (k - (count - 1) / 2) * (19.6 / count)
            y = up * 6.9 * wide[1] * math.sqrt(max(0.04, 1 - (x / 11.9) ** 2))
            h = long * (0.62 + 0.38 * math.sqrt(max(0, 1 - (x / 11) ** 2))) * (0.86 if k % 2 else 1.0)
            root = (front @ vec(x, y, 0.5, 1))[:3]
            tip = (front @ vec(x * 0.86, y - up * h, -0.4, 1))[:3]
            belly = (front @ vec(x * 0.97, y - up * h * 0.5, 1.5, 1))[:3]
            bent(hull, [root, belly, tip], [(0, 1.0), (0.1, 1.02), (0.13, 0.80), (0.2, 0.92), (0.23, 0.72), (0.26, 0.62), (0.6, 0.45), (0.9, 0.17),
                    (1, 0.03)], 9,
                 codes=[SECONDARY, SECONDARY, SECONDARY, SECONDARY, BARE, BARE if k % 3 else PRIMARY, BARE, BARE], wear=[0.2, 0.8, 0.2, 0.8, 0.2, 0.3,
                 0.6, 1, 1], tone=0.4)  # fmt: skip
    # Brow over it, and a chin
    for y, code, w in ((7.4, PRIMARY, 13.0), (-8.6, SECONDARY, 11.5)):
        s = 1 if y > 0 else -1

        def lip(u, v, depth, y=y, w=w, s=s):
            return vec(u * w * (1 - 0.25 * v), y - s * 2.6 * u * u + s * (0.9 - depth) - s * v * 1.2, 62 + 12.8 * v - 5.0 * u * u)

        hide(hull, lip, [-1, -0.94, -0.5, 0, 0.5, 0.94, 1], [0, 0.08, 0.5, 0.92, 1], 1.9, code, BARE, SECONDARY, edge=1, tone=0.5)
        for u in np.linspace(-0.84, 0.84, 9):  # ridges on the lip, each with a bolt at its foot
            p = [lip(u, v, -0.12) for v in (0.2, 0.5, 0.8, 0.94)]
            bent(hull, p, [(0, 0.5), (0.15, 0.5), (0.18, 0.36), (0.8, 0.3), (1, 0.12)], 7, SECONDARY if code == PRIMARY else PRIMARY)
        for u in np.linspace(-0.76, 0.76, 8):
            m = look(lip(u, 0.13, -0.05), (0, s, 0), (0, 0, 1)) @ rotate("x", 90)
            stud(hull, m, 0.3)
    for s in (1, -1):
        for y, z, r, b in ((4.4, 61.8, 1.75, 1.30), (0.8, 59.0, 1.1, 1.55), (4.6, 57.0, 0.9, 1.45)):  # eyes, small for the size of it
            p, n = BODY.at(z, b if s > 0 else 9 - b)
            finekit.eyeball(hull, p[0] + n[0] * (1.4 + r * 0.3) + (0, y - 3.4, 0), n[0] + (0, 0, 0.6), r, STRIP, 0.95)
        # Barbels: conductors that taste the charge of the air
        for k, (y, x, long, r) in enumerate(((2.4, 15.5, 44, 1.05), (-3.0, 16.5, 52, 1.2), (-7.4, 11.5, 30, 0.8))):
            root = vec(s * x, y, 64 - 2 * k)
            if lean < 0:  # Gale: they trail along the flanks
                path = [root, root + (s * 7, 1.5 - 2.4 * k, 3), root + (s * 14, 2.0 - 4 * k, -long * 0.30), root + (s * 13, -1.5 - 4 * k,
                        -long * 0.72), root + (s * 9.5, 1.0 - 5 * k, -long * 1.05)]
                if k == 0:  # over the large eye, like a brow
                    path[1:4] = [path[1] + (0, 3.6, 0), path[2] + (-s * 1.5, 7.4, 0), path[3] + (0, 5.0, 0)]
            else:  # Surge: they reach ahead like feelers
                path = [root, root + (s * 6, 1.0 - 2.0 * k, 5), root + (s * 9.5, 1.5 - 3.4 * k, long * 0.30), root + (s * 8.0, -1.0 - 3.6 * k,
                        long * 0.52), root + (s * 3.6, 0.5 - 4.0 * k, long * 0.70)]
            section = [(0, r * 1.5), (0.02, r * 1.5), (0.022, r)]
            for j in range(24):  # wound like the string of an instrument
                f = 0.03 + 0.93 * j / 24
                q = r * (1 - 0.8 * f)
                section += [(f, q * 0.93), (f + 0.012, q * 1.09), (f + 0.024, q * 0.93)]
            bent(hull, path, [*section, (0.975, r * 0.14), (0.98, r * 0.42), (0.99, r * 0.46), (1, r * 0.1)], 9,
                    codes=[SECONDARY, SECONDARY] + [PRIMARY] * (len(section) - 2) + [BARE] * 3, wear=[0.4] * (len(section) + 4), tone=0.45,
                    up=(0.2, 1, 0.1), turn=16)
            lathe(hull, [(-2.4, r * 2.0), (-0.4, r * 2.2), (0.2, r * 2.6), (0.7, r * 2.6), (0.9, r * 2.1), (1.5, r * 1.9), (1.7, r * 1.3)],
                    look(root - vec(s * 0.6, 0, 0), path[1] - root), 16, codes=[SECONDARY, SECONDARY, BARE, SECONDARY, SECONDARY, RUBBER],
                    wear=[0, 0.4, 0.9, 0.9, 0.3, 0.9, 0], cap=(False, True))
            points = list(spline(path, np.linspace(0, 1, 40))[0])
            for share in (0.2, 0.34, 0.48, 0.62):
                sleeve(hull, points, share, r * (1 - 0.72 * share), 2.0, SECONDARY, STRIP if share in (0.34, 0.62) else None, 0.7, 7)
            insulator(hull, look(points[3], points[4] - points[3]), 0, 2.6, r * 1.9, 3, 16, 0.6)


def _facing(p, n):
    """Upright surface at a point that looks along `n`."""
    n = unit(vec(*n))
    side = unit(np.cross(UP, n))
    return Plane(matrix(vec(*p), side, n, np.cross(n, side)))


def mast(geo, lean):
    """The horn: a fork of two tines on an insulator, with a ball of charge between them. The outer
    tine is the longer one, so the pair closes the arc like two hands."""
    base = look((0, 5.0, 66), (0, 0.0, 1))
    insulator(geo, base, 0, 7.6, 6.8, 4, 26, 0.62, taper=0.84)
    lathe(geo, [(7.4, 4.0), (7.7, 6.4), (8.0, 7.2), (8.6, 7.5), (9.2, 7.5), (9.5, 7.1), (10.2, 7.1), (10.5, 7.6), (11.2, 7.6), (11.6, 7.0),
            (12.0, 6.0), (12.0, 3.6), (10.6, 3.0)], base, 28,
          codes=[SECONDARY, PRIMARY, PRIMARY, BARE, PRIMARY, RUBBER, PRIMARY, BARE, SECONDARY, SECONDARY, SECONDARY, RUBBER], wear=[0, 0.4, 0.8, 0.9,
          0.9, 0.3, 0.3, 0.9, 0.9, 0.8, 0.6, 0, 0], cap=(True, True))  # fmt: skip
    for k in range(16):
        stud(geo, base @ rotate("z", 22.5 * k) @ move(6.9, 0, 7.75) @ rotate("x", -90), 0.3, BARE, True)
    winding(geo, base, 11.9, 15.6, 3.2, 7, 22, PRIMARY)
    for z in (11.9, 15.6):
        lathe(geo, [(z - 0.25, 2.6), (z - 0.22, 3.9), (z + 0.22, 3.9), (z + 0.25, 2.6)], base, 22, SECONDARY, wear=[0, 0.8, 0.8, 0])
    for s, long in ((1, 1.0), (-1, 0.80)):
        back = lean * 1.2
        path = [vec(s * 5.2, 5.0, 76), vec(s * 10.4, 5.4, 80.5), vec(s * 11.6, 5.8 + back * 0.3, 80.5 + 7.5 * long), vec(s * 7.4, 6.2 + back,
                80.5 + 13.0 * long), vec(s * 3.0, 6.0 + back, 80.5 + 14.6 * long)]
        section = [(0, 2.5), (0.05, 2.5), (0.055, 2.15)]
        for k in range(17):  # rings of growth, closer towards the tip
            f = 0.07 + 0.78 * (k / 17) ** 0.9
            q = 2.2 * (1 - f**1.7) + 0.35
            section += [(f, q * 0.95), (f + 0.012, q * 1.06), (f + 0.026, q * 0.98)]
        bent(geo, path, [*section, (0.9, 0.55), (0.96, 0.30), (1.0, 0.04)], 14, codes=[SECONDARY, SECONDARY] + [PRIMARY] * (len(section) - 1) + [BARE,
                BARE], wear=[0.3] * (len(section) + 1) + [0.9, 1], tone=0.6, turn=8)
        points = list(spline(path, np.linspace(0, 1, 60))[0])
        for share, r in ((0.10, 2.35), (0.30, 2.1), (0.50, 1.75)):
            sleeve(geo, points, share, r, 1.9, SECONDARY, STRIP if share > 0.2 else None, 0.9, 10)
        for share, r in ((0.17, 2.9), (0.40, 2.5), (0.61, 1.9)):  # insulator rings
            k = int(share * 59)
            insulator(geo, look(points[k], points[k + 1] - points[k]), -0.8, 0.8, r, 2, 20, 0.72)
        bent(geo, [path[1] + (s * 0.8, 0, 0), path[1] + (s * 3.6, 3.4, 1.5), path[1] + (s * 3.8, 6.4, 1.5 + lean * 2), path[1] + (s * 3.2, 8.4,
                1.5 + lean * 4.4)],
             [(0, 1.5), (0.1, 1.45), (0.12, 1.12), (0.3, 1.0), (0.32, 1.15), (0.36, 1.12), (0.38, 0.88), (0.7, 0.5), (0.9, 0.22), (1, 0.03)], 11,
             codes=[SECONDARY, BARE, PRIMARY, SECONDARY, SECONDARY, SECONDARY, PRIMARY, PRIMARY, BARE], tone=0.4, up=(0.1, 0.3, 1), turn=10)
        # Lead that feeds the tine from the winding
        bent(geo, [vec(s * 3.0, 6.4, 78), vec(s * 6.0, 8.6, 78.2), vec(s * 9.6, 7.8, 80.6)], [(0, 0.55), (0.1, 0.55), (0.11, 0.36), (0.9, 0.36),
                (0.91, 0.6), (1, 0.6)], 9, codes=[BARE, BARE, RUBBER, BARE, BARE])
    ball = look((0, 5.4, 84.6), (0, 0, 1))
    spark(geo, ball, 3.4, HEART, 1.0, 22)
    ball_net(geo, ball, 3.62, 5, 0.17)
    torus(geo, ball, 0, 5.0, 0.55, 30, 12, SECONDARY, wear=0.6, inner=STRIP, emit=0.8)
    for k in range(12):  # segments of the ring, with points that lean over the ball
        turned = ball @ rotate("z", 30 * k)
        block(geo, (0.7, 1.5, 1.5), turned @ matrix(vec(5.05, 0, 0), vec(0, 1, 0), vec(1, 0, 0), vec(0, 0, 1)), 0.25, PRIMARY)
        if k % 2:
            bent(geo, [(turned @ vec(*v, 1))[:3] for v in ((5.3, 0, 0.6), (5.2, 0, 1.9), (4.2, 0, 2.7))], [(0, 0.3), (0.5, 0.2), (1, 0.02)], 7, BARE)
    for k in range(3):
        a = 2 * math.pi * k / 3 + 0.5
        d = vec(math.cos(a), math.sin(a), 0)
        bent(geo, [vec(0, 5.0, 80.4) + d * 2.2, vec(0, 5.1, 81.6) + d * 4.2, vec(0, 5.3, 83.6) + d * 5.0], [(0, 0.8), (0.2, 0.7), (0.22, 0.45),
                (0.8, 0.4), (0.82, 0.6), (1, 0.6)], 9, codes=[SECONDARY, SECONDARY, BARE, SECONDARY, SECONDARY])


def generator(geo, lean):
    """The coil: a tower of windings under two broad rings, tilted the way the ship leans."""
    m = look((0, 14.6, -12), (0, 1, 0.16 * lean), (0, 0, 1))
    at = lambda r, degrees, z: (m @ vec(math.cos(math.radians(degrees)) * r, math.sin(math.radians(degrees)) * r, z, 1))[:3]  # noqa: E731
    insulator(geo, m, 0.0, 5.2, 9.8, 4, 34, 0.66, taper=0.92)
    lathe(geo, [(4.6, 6.0), (4.9, 8.6), (5.2, 9.2), (5.5, 9.6), (6.0, 9.65), (6.3, 9.2), (6.5, 9.2), (6.8, 8.8), (7.0, 8.2), (7.0, 5.0)], m, 34,
            codes=[SECONDARY, PRIMARY, PRIMARY, BARE, PRIMARY, RUBBER, PRIMARY, SECONDARY, SECONDARY],
          wear=[0, 0.4, 0.8, 0.9, 0.9, 0.3, 0.8, 0.9, 0.6, 0], cap=(False, False))  # fmt: skip
    for k in range(24):
        stud(geo, m @ rotate("z", 15 * k + 7) @ move(8.9, 0, 6.3) @ rotate("x", 90), 0.3, BARE, True)
    lathe(geo, [(6.6, 4.0), (9, 3.5), (12, 4.2), (15, 3.5), (18, 4.4)], m, 20, HEART, emit=[1] * 5, cap=(False, False))
    for k in range(3):  # wires that climb round the core
        turn = np.linspace(0, 1.6, 26) + k / 3
        pipe(geo, [at(4.55, 360 * f, 7.0 + 11 * (f - k / 3) / 1.6) for f in turn], 0.2, 7, PRIMARY)
    # The winding: one wire of copper as thick as a man is tall, and the glow between its turns
    helix(geo, m, 7.6, 8.0, 17.1, 10.5, 0.40, PRIMARY, 9, 0.5, ends=1.6)
    helix(geo, m, 6.5, 8.4, 16.7, 9.5, 0.26, PRIMARY, 7, 0.75)
    for i in range(4):
        z, r = 8.9 + 2.35 * i, 5.75
        lathe(geo, [(z - 0.55, r - 0.3), (z - 0.3, r), (z + 0.3, r), (z + 0.55, r - 0.3)], m, 28, STRIP, emit=[0.3, 0.85, 0.85, 0.3], cap=(False, False))
    for k in range(6):  # posts with combs that hold the turns apart, on glazed feet
        a = 60 * k
        d, side = vec(math.cos(math.radians(a)), math.sin(math.radians(a)), 0), vec(-math.sin(math.radians(a)), math.cos(math.radians(a)), 0)
        lie = m @ matrix(d * 9.0 + (0, 0, 12.4), side, d, vec(0, 0, 1))
        block(geo, (1.25, 1.3, 11.4), lie, 0.3, SECONDARY, panel=0.16, rivet=0.13)
        for j in range(11):
            slab(geo, (1.0, 1.1, 0.34), lie @ move(0, -0.95, -4.4 + 0.867 * j), SECONDARY)
        for z in (7.0, 17.2):
            insulator(geo, m @ move(*(d * 9.0)), z - 0.2, z + 0.9, 1.15, 2, 14, 0.6)
    for k, (a, wide) in enumerate(((30, 1.5), (150, 1.5), (270, 1.5))):  # busbars from the foot to the ring on top
        d, side = vec(math.cos(math.radians(a)), math.sin(math.radians(a)), 0), vec(-math.sin(math.radians(a)), math.cos(math.radians(a)), 0)
        for x in (-0.42, 0.42):
            slab(geo, (0.26, wide, 12.6), m @ matrix(d * 9.7 + side * x + (0, 0, 12.6), side, d, vec(0, 0, 1)), PRIMARY)
        for z in (7.2, 12.6, 18.0):
            block(geo, (1.7, 1.9, 0.9), m @ matrix(d * 9.7 + (0, 0, z), side, d, vec(0, 0, 1)), 0.25, SECONDARY)
            stud(geo, m @ matrix(d * 10.7 + (0, 0, z), side, d, vec(0, 0, 1)), 0.24, BARE, True)
    # Two broad rings on top, cut into segments with light between them
    for z, r, tube in ((19.6, 10.6, 2.3), (24.0, 7.0, 1.6)):
        lathe(geo, [(z + math.sin(x) * tube * 0.86, r + math.cos(x) * tube * 0.86) for x in np.linspace(0, 2 * math.pi, 13)], m, 32, STRIP,
                emit=[0.55] * 13, cap=(False, False))
        count = 8 if r > 8 else 6
        for k in range(count):
            a0, a1 = 360 * k / count + 2.6, 360 * (k + 1) / count - 2.6

            def shell(u, v, depth, z=z, r=r, tube=tube, a0=a0, a1=a1):
                a = math.radians(a0 + (a1 - a0) * u)
                t = v * 2 * math.pi
                q = tube * 1.04 - depth
                return (m @ np.array([math.cos(a) * (r + math.cos(t) * q), math.sin(a) * (r + math.cos(t) * q), z + math.sin(t) * q, 1]))[:3]

            hide(geo, shell, np.linspace(0, 1, 6), np.linspace(-0.40, 0.40, 9), 0.5, PRIMARY if k % 2 else SECONDARY, BARE if k % 2 else PRIMARY,
                    HIDDEN, edge=1, tone=0.4 + 0.1 * (k % 3))
            for u in (0.14, 0.5, 0.86):  # ribs over the segment, with a bolt on each
                a = a0 + (a1 - a0) * u
                line = [(m @ rotate("z", a) @ vec(r + math.cos(t) * tube * 1.09, 0, z + math.sin(t) * tube * 1.09, 1))[:3] for t in np.linspace(-1.5, 2.2, 9)]
                pipe(geo, line, tube * 0.075, 6, SECONDARY if k % 2 else PRIMARY)
                stud(geo, m @ rotate("z", a) @ move(r + tube * 1.15, 0, z) @ rotate("z", -90), tube * 0.12, BARE, True)
    # Crown of points round the spark it feeds
    for k in range(5):
        a = 2 * math.pi * k / 5 + 0.3
        d = vec(math.cos(a), math.sin(a), 0)
        path = [(m @ np.array([*(d * r)[:2], z, 1]))[:3] for r, z in ((6.6, 24.6), (8.4, 28.0), (7.6, 30.6), (6.0, 32.4))]
        path[2], path[3] = path[2] + (0, 0, lean * 1.0), path[3] + (0, 0, lean * 2.4)
        bent(geo, path, [(0, 1.25), (0.08, 1.25), (0.1, 0.9), (0.2, 0.84), (0.22, 1.0), (0.26, 0.98), (0.28, 0.74), (0.6, 0.46), (0.9, 0.16),
                (0.93, 0.34), (0.97, 0.34), (1, 0.05)], 11,
             codes=[SECONDARY, BARE, PRIMARY, SECONDARY, SECONDARY, SECONDARY, PRIMARY, PRIMARY, BARE, BARE, BARE], tone=0.5, up=(0.3, 0.2, 1), turn=10)  # fmt: skip
    lathe(geo, [(18.0, 4.6), (18.8, 4.9), (19.2, 4.6), (21.4, 4.3), (21.8, 4.8), (22.4, 4.8), (22.8, 4.2), (24.6, 3.6)], m, 22,
            codes=[SECONDARY, SECONDARY, PRIMARY, SECONDARY, BARE, SECONDARY, SECONDARY], wear=[0, 0.9, 0.5, 0.2, 0.9, 0.9, 0.3, 0.2], cap=(False, False))
    insulator(geo, m, 24.4, 26.4, 3.9, 2, 22, 0.62)
    lathe(geo, [(27.6 + 1.7 * math.sin(x), 1.7 * math.cos(x)) for x in np.linspace(-1.1, math.pi / 2, 8)], m, 20, STRIP, emit=[0.45] * 5 + [0.6, 0.7,
            0.8], cap=(False, False))
    ball_net(geo, m @ move(0, 0, 27.6), 1.85, 5, 0.11)
    lathe(geo, [(26.0, 1.6), (26.2, 2.3), (26.7, 2.4), (27.0, 2.1), (27.0, 1.6)], m, 20, PRIMARY, wear=[0, 0.7, 0.9, 0.9, 0], cap=(False, False))
    # Terminals on the foot, with leads that go up to both ends of the winding
    for a in (75, 105, 255, 285):
        bushing(geo, m @ rotate("z", a) @ move(10.7, 0, 3.2), 0.85, 4.2, 3)
        high = 8.2 if a in (75, 255) else 17.0
        bent(geo, [at(10.7, a, 7.4), at(11.2, a + 6, 9.6), at(10.4, a + 14, high - 0.4), at(8.0, a + 20, high)], [(0, 0.5), (0.06, 0.5), (0.07, 0.3),
                (0.93, 0.3), (0.94, 0.48), (1, 0.48)], 8, codes=[BARE, BARE, RUBBER, BARE, BARE])
        block(geo, (2.4, 1.2, 2.4), m @ rotate("z", a) @ move(10.2, 0, 2.6) @ rotate("x", 90), 0.4, SECONDARY)


def fins(hull, seams, lean, rng):
    """Wings, back and tail: copper rays with iron webs. Gale lays them back, Surge puts them
    forward, and that is what tells the two apart in black."""
    for s in (1, -1):
        # Wings, as wide as the volume the simulation gives them
        roots = [(s * 14.5, 0.5, 9 - 11.5 * k) for k in range(5)]
        if lean < 0:
            tips = [(s * (38.5 - 1.2 * k), -1.0, -28 - 7.0 * k) for k in range(5)]
            bows = [(s * 3.0, 0.8, 5.5)] * 5
        else:
            tips = [(s * (37.5 - 2.0 * k), -1.0, 38 - 10.5 * k) for k in range(5)]
            bows = [(s * 3.0, 0.8, -5.5)] * 5
        fin(hull, roots, tips, bows, rng, seams, 1.25, 0.45, glow=0.32)
        # Shoulder that carries them: a long casting with a rail, and a ball joint for each ray
        beam = Loft([(-41, [(0.8, 1.2), (1.4, 0.7), (1.4, -0.7), (0.8, -1.2)]), (-34, [(2.6, 2.7), (3.9, 1.5), (3.9, -1.5), (2.6, -2.7)]),
                (4, [(3.0, 3.0), (4.5, 1.7), (4.5, -1.7), (3.0, -3.0)]), (12, [(1.0, 1.4), (1.8, 0.8), (1.8, -0.8), (1.0, -1.4)])],
                    bulge=(0.17, 0.03, 0.17, 0.03, 0.03), m=move(s * 14.6, 0.2, 0))  # fmt: skip
        member(hull, beam, SECONDARY, 0.5, 0.4, stations=9)
        for k in range(4):
            z = 3.2 - 11.5 * k
            casting(hull, beam, [(z - 3.9, 6.75), (z - 3.9, 8.6), (z + 3.9, 8.6), (z + 3.9, 6.75)], 0.35, PRIMARY if k % 2 else SECONDARY, 0.5,
                    radius=0.8, edge=0.14, border=0.35, sink=0.12, dome=0.15, base=-0.5, db=0.25, rivet=0.16, spacing=1.4, edges=(0, 2))
        for k in range(5):
            m = look((s * 15.5, 0.5, 9 - 11.5 * k), (s, 0, 0))
            lathe(hull, [(-1, 2.6), (2.2, 2.6), (2.4, 3.0), (3.1, 3.0), (3.3, 2.6), (3.6, 2.45), (4.2, 1.9), (4.6, 1.75), (4.8, 1.3)], m, 18,
                    codes=[PRIMARY, SECONDARY, SECONDARY, SECONDARY, RUBBER, BARE, BARE, RUBBER], wear=[0, 0.4, 0.9, 0.9, 0.6, 0.2, 0.5, 0.9, 0],
                    cap=(False, True))
            for j in range(8):
                stud(hull, m @ rotate("z", 45 * j) @ move(2.75, 0, 3.1) @ rotate("x", 90), 0.2, BARE, True)
        # Pelvic fins under the belly
        roots = [(s * 8.5, -10.5, 26 - 8 * k) for k in range(3)]
        tips = [(s * (19 - 1.6 * k), -20.0 + 1.2 * k, (0 if lean < 0 else 42) - 9 * k) for k in range(3)]
        fin(hull, roots, tips, [(s * 2.0, -1.2, 0)] * 3, rng, None, 0.8, 0.3, up=(s * 0.62, 0.78, 0))
        for x, y, z in roots:
            lathe(hull, [(-2, 1.9), (0.6, 1.8), (0.9, 1.4), (1.4, 1.2), (1.5, 0.8)], look((x, y, z), (s * 0.5, -1, 0)), 14, codes=[SECONDARY, PRIMARY,
                    SECONDARY, BARE], wear=[0, 0.7, 0.9, 0.9, 0], cap=(False, True))
    # Back fin behind the coil, higher on Surge
    side = (1, 0, 0)
    if lean < 0:
        roots = [(0, 11.5 - 0.5 * k, -30 - 8 * k) for k in range(5)]
        tips = [(0, 25 - 3.4 * k, -58 - 7.0 * k) for k in range(5)]
        bows = [(0, 3.4, 3.0)] * 5
    else:
        roots = [(0, 11.5 - 0.5 * k, -32 - 8 * k) for k in range(5)]
        tips = [(0, 33 - 4.6 * k, -22 - 11.0 * k) for k in range(5)]
        bows = [(0, 1.0, -4.0)] * 5
    fin(hull, roots, tips, bows, rng, seams, 1.1, 0.4, glow=0.32, up=side)
    for x, y, z in roots:
        top = float(BODY.points(np.array([float(z)]), np.array([9.5]))[0][1])
        lathe(hull, [(-1.5, 1.7), (0.9, 1.6), (1.1, 1.85), (1.5, 1.85), (1.7, 1.45), (2.2, 1.3), (2.3, 0.9)], look((x, top, z), UP, (0, 0, 1)), 16,
                codes=[SECONDARY, SECONDARY, PRIMARY, SECONDARY, SECONDARY, BARE], wear=[0, 0.4, 0.9, 0.9, 0.3, 0.9, 0], cap=(False, True))
    # Tail: two lobes that stand upright
    for s, k0 in ((1, 1.0), (-1, 0.74)):
        roots = [(0, s * (1.6 + 0.3 * k) + 0.8, -80 - 2.4 * k) for k in range(4)]
        if lean < 0:
            tips = [(0, s * (24 - 5.4 * k) * k0, -99 + 0.8 * k) for k in range(4)]
            bows = [(0, s * 2.5, 3.0)] * 4
        else:
            tips = [(0, s * (24 - 5.0 * k) * k0, -81 - 5.4 * k) for k in range(4)]
            bows = [(0, 0, -4.0)] * 4
        fin(hull, roots, tips, bows, rng, seams, 1.0, 0.35, glow=0.32, up=side)
    # Root of the tail: rings that shrink, and the rod at which the last charge leaves the ship
    tail = look((0, 1.0, -78), (0, 0, -1))
    for k in range(5):
        z, r = 1.6 + 2.6 * k, 5.4 - 0.72 * k
        lathe(hull, [(z - 0.7, r * 0.93), (z - 0.5, r * 1.06), (z + 0.5, r * 1.06), (z + 0.7, r * 0.93)], tail, 24, PRIMARY if k % 2 else SECONDARY,
                wear=[0, 0.8, 0.8, 0], cap=(False, False))
    lathe(hull, [(6, 2.2), (11.4, 1.9), (12.2, 1.5), (14.8, 1.0)], tail, 16, SECONDARY)
    insulator(hull, tail, 12.0, 14.6, 2.3, 3, 18, 0.6)
    bent(hull, [(0, 1.0, -92), (0, 1.2, -94.4), (0, 1.0, -96.6)], [(0, 0.7), (0.5, 0.5), (0.8, 0.2), (0.86, 0.5), (0.95, 0.5), (1, 0.1)], 10, BARE)


def details(hull, seams, lean, rng):
    for s in (1, -1):
        # Pylons of the engines
        for z in (-58, -71):
            wing = Loft([(4.5, [(1.7, 1.5), (2.5, 0.8), (2.5, -0.8), (1.7, -1.5)]), (12, [(1.4, 1.0), (2.2, 0.5), (2.2, -0.5), (1.4, -1.0)]),
                    (17.5, [(1.7, 1.3), (2.6, 0.7), (2.6, -0.7), (1.7, -1.3)])],
                        bulge=(0.17, 0.05, 0.17, 0.05, 0.05), m=look((0, 0, z), (s, 0, 0), UP))  # fmt: skip
            member(hull, wing, SECONDARY, 0.5, 0.25, stations=5)
            strap(hull, wing, [(11.4, b) for b in np.linspace(0, 8, 21)], 1.5, 0.35, PRIMARY, base=-0.3, step=0.6)
            strap(hull, wing, [(7.6, b) for b in np.linspace(5.6, 9.4, 11)], 0.9, 0.3, BARE, base=-0.3, step=0.6)
        for path, r, code in (([(8, 8, -40), (13, 8.4, -47), (19, 6.6, -53), (22, 5.4, -56)], 0.9, PRIMARY),
                ([(9, -7.6, -38), (14, -7.4, -46), (19, -5.8, -53), (21.5, -4.8, -56)], 0.7, RUBBER),
                ([(6.4, 9.2, -44), (12, 10.0, -52), (18.6, 8.2, -60), (22, 6.2, -63)], 0.5, RUBBER)):
            path = [vec(s * x, y, z) for x, y, z in path]
            bent(hull, path, [(0, r * 1.7), (0.06, r * 1.7), (0.065, r), (0.93, r), (0.935, r * 1.6), (1, r * 1.6)], 10, codes=[SECONDARY, SECONDARY,
                    code, SECONDARY, SECONDARY], wear=[0.3, 0.9, 0.2, 0.2, 0.9, 0.3], turn=9)
            points = list(spline(path, np.linspace(0, 1, 30))[0])
            for share in (0.35, 0.65):
                sleeve(hull, points, share, r, 1.3, SECONDARY)
        # Cables from the coil along the back to the horn, on glazed feet
        for off, r, code in ((0.0, 0.75, PRIMARY), (0.17, 0.42, RUBBER)):
            b = 0.55 + off if s > 0 else 8.45 - off
            path = [BODY.points(np.array([z]), np.array([b]))[0] + (0, 2.5, 0) for z in (-6, 1, 8, 15, 22, 29, 36, 43, 50, 60)]
            start = vec(s * 9.6, 14.7, -3.4) if not off else vec(s * 11.4, 14.6, -5.6)
            bent(hull, [start, *path, (s * (5.0 + 8 * off), 8.6, 67)], [(0, r * 1.5), (0.02, r * 1.5), (0.022, r), (0.98, r), (0.982, r * 1.5),
                    (1, r * 1.5)], 10, codes=[BARE, BARE, code, BARE, BARE], turn=7)
        for z in (15, 29, 43, 55):
            b = 0.62 if s > 0 else 8.38
            m = BODY.frame(float(z), b, 0.4)
            insulator(hull, m @ rotate("x", -90), -0.2, 1.1, 1.25, 2, 14, 0.66)
            block(hull, (3.7, 0.6, 1.7), m @ move(-s * 0.2, 1.3, 0), 0.3, SECONDARY)
            block(hull, (3.5, 0.45, 1.1), m @ move(-s * 0.2, 2.95, 0), 0.25, SECONDARY)
            for x in (-1.75, 1.45):
                stud(hull, m @ move(-s * 0.2 + x, 3.17, 0), 0.22, BARE, True)
        # Portholes: small lights in rows that say how large it is
        for bay, (front, back) in enumerate(zip(CUTS[1:-2], CUTS[2:-1])):
            if bay % 3 == 1:
                continue
            for j in range(4):
                for b in (1.60, 1.80):
                    if rng.random() < 0.3:
                        continue
                    b = b if s > 0 else 9 - b
                    z = float(cut((front + back) / 2 + 2.6 - 1.75 * j, b, lean))
                    m = look(*(q[0] for q in BODY.at(z, b)), (0, 0, 1)) @ move(0, 0, 1.45)
                    lathe(hull, [(-0.6, 0.62), (0.16, 0.60), (0.24, 0.50), (0.22, 0.40), (0.05, 0.36)], m, 10, codes=[SECONDARY, PRIMARY, PRIMARY,
                            RUBBER], wear=[0, 0.7, 0.9, 0.8, 0], cap=(False, False), squash=(1.35, 1))
                    lathe(seams, [(0.04, 0.37), (0.12, 0.2), (0.14, 0)], m, 10, STRIP,
                            emit=[0.2 * e for e in (0.7, 1.2, 1.5)] if rng.random() < 0.6 else [0.4, 0.5, 0.55], cap=(False, False), squash=(1.35, 1))
        # Gills behind the head: curved lids with the glow of the throat in them
        for k in range(5):
            z = 51.5 - 2.3 * k
            line = [(z + lean * 3.4 * math.sin(math.pi * f), (2.35 + 0.95 * f) if s > 0 else 9 - (2.35 + 0.95 * f)) for f in np.linspace(0, 1, 9)]
            strap(hull, BODY, line, 1.25, 1.9 - 0.12 * k, PRIMARY if k % 2 == 0 else SECONDARY, 0.5, base=-0.4, step=1.2)
            finekit.vein(hull, BODY, [(q + lean * 0.95, b) for q, b in line[1:-1]], 0.42, 0.3, 1.0, lips=None)
    # Foot of the coil: it stays when the coil is shot off
    seat = look((0, 12.0, -12), UP, (0, 0, 1))
    lathe(hull, [(-3, 14.4), (0.2, 13.8), (0.5, 14.1), (1.2, 14.0), (1.5, 13.4), (1.7, 12.6), (2.3, 12.2), (2.7, 11.6), (2.8, 10.6), (2.6, 10.1),
            (2.2, 9.9), (2.3, 8.4), (2.2, 0)], seat, 38,
          codes=[SECONDARY, SECONDARY, PRIMARY, PRIMARY, SECONDARY, SECONDARY, PRIMARY, BARE, SECONDARY, RUBBER, SECONDARY, MACHINERY],
          wear=[0, 0.3, 0.8, 0.9, 0.5, 0.2, 0.8, 1, 0.9, 0.6, 0, 0, 0], cap=(False, False), squash=(1, 1.18))  # fmt: skip
    lathe(hull, [(2.1, 3.6), (2.9, 3.4), (3.0, 2.8), (2.5, 2.5)], seat, 22, codes=[SECONDARY, BARE, RUBBER], wear=[0, 0.8, 0.9, 0], cap=(False, False))
    lathe(hull, [(2.4, 2.6), (2.6, 1.4), (2.65, 0)], seat, 18, STRIP, emit=[0.08, 0.14, 0.22], cap=(False, False))
    for k in range(9):  # sockets into which the coil was plugged
        a = 40 * k
        lathe(hull, [(2.2, 1.1), (2.8, 1.05), (3.0, 0.85), (2.9, 0.6), (2.3, 0.5)], seat @ rotate("z", a) @ move(7.2, 0, 0), 12,
                codes=[SECONDARY, BARE, BARE, RUBBER], wear=[0, 0.8, 1, 0.6, 0], cap=(False, True))
    for k in range(28):
        a = 2 * math.pi * k / 28
        stud(hull, seat @ move(math.cos(a) * 13.0, math.sin(a) * 13.0 * 1.18, 1.6) @ rotate("x", 90), 0.36, BARE, True, 0.7)
    for k in range(10):  # braces from the foot to the armour around it
        a = 2 * math.pi * (k + 0.5) / 10
        c, n = math.cos(a), math.sin(a)
        p, q = seat @ vec(c * 12.6, n * 12.6 * 1.18, 2.0, 1), seat @ vec(c * 16.4, n * 16.4 * 1.18, -2.2 - 2.4 * c * c, 1)
        bent(hull, [p[:3], (p * 0.45 + q * 0.55)[:3] + (0, 0.9, 0), q[:3]], [(0, 1.0), (0.2, 0.95), (0.8, 0.8), (1, 1.1)], 10,
                PRIMARY if k % 2 else SECONDARY, squash=0.6)
    # Socket of the horn
    lathe(hull, [(-4, 9.6), (0.2, 9.0), (0.5, 9.3), (1.1, 9.2), (1.4, 8.5), (2.0, 8.0), (2.3, 7.4), (2.2, 6.4), (1.6, 6.0), (0.6, 5.4), (0.4, 0)],
            look((0, 5.0, 64.6), (0, 0, 1)), 32, codes=[SECONDARY, SECONDARY, PRIMARY, SECONDARY, PRIMARY, BARE, SECONDARY, RUBBER, SECONDARY, MACHINERY],
          wear=[0, 0.4, 0.9, 0.9, 0.3, 0.7, 1, 0.9, 0.4, 0, 0], cap=(False, False))  # fmt: skip
    for k in range(18):
        stud(hull, look((0, 5.0, 64.6), (0, 0, 1)) @ rotate("z", 20 * k) @ move(8.75, 0, 1.25) @ rotate("x", 90), 0.32, BARE, True)
    # Gale and Surge each carry one large eye and a row of vents, on the side away from the twin
    p, n = BODY.at(47.0, 1.75)
    m = look(p[0] + n[0] * 0.6, n[0])
    lathe(hull, [(-1.5, 6.6), (0.6, 6.5), (0.8, 6.9), (1.5, 6.8), (1.8, 6.2), (2.0, 5.6), (1.7, 5.0), (0.6, 4.8)], m, 32, codes=[SECONDARY, SECONDARY,
            PRIMARY, PRIMARY, BARE, SECONDARY, RUBBER], wear=[0, 0.3, 0.9, 0.9, 0.7, 1, 0.8, 0], cap=(False, False))
    for k in range(14):
        stud(hull, m @ rotate("z", 360 / 14 * k) @ move(6.35, 0, 1.55) @ rotate("x", 90), 0.3, BARE, True)
    for k in range(9):  # lashes of copper that shade it
        a = math.radians(28 + 15.5 * k)
        d = vec(math.cos(a), math.sin(a), 0)
        bent(hull, [(m @ np.append(d * 5.6 + (0, 0, 1.6), 1))[:3], (m @ np.append(d * 6.4 + (0, 0, 3.6), 1))[:3],
                (m @ np.append(d * 5.2 + (0, 0, 5.4), 1))[:3]], [(0, 0.55), (0.15, 0.55), (0.18, 0.4), (0.7, 0.22), (1, 0.02)], 8,
                codes=[SECONDARY, SECONDARY, PRIMARY, BARE])
    finekit.eyeball(hull, (m @ vec(0, 0, 0.7, 1))[:3], n[0], 3.7, STRIP, 1.0)
    for k in range(4):
        z = 34 - 5.2 * k
        q, w = BODY.at(z, 1.7)
        frame = look(q[0] + w[0] * 1.2, w[0])
        torus(hull, frame, 0.5, 1.75, 0.45, 22, 10, PRIMARY, wear=0.5)
        torus(hull, frame, 0.35, 1.05, 0.2, 18, 8, SECONDARY, wear=0.5)
        lathe(hull, [(0.0, 1.55), (0.25, 1.0), (0.4, 0)], frame, 16, STRIP, emit=[0.1, 0.3, 0.6], cap=(False, False))
        for j in range(6):
            stud(hull, frame @ rotate("z", 60 * j) @ move(1.75, 0, 0.92) @ rotate("x", 90), 0.17)
            slab(hull, (0.18, 0.9, 0.2), frame @ rotate("z", 60 * j) @ move(0, 1.35, 0.42), SECONDARY)


def nacelle(geo, lean):
    """Right engine: a drum of copper rings, a fan in the intake, petals round a burning throat."""
    m = look((23, 0, -52), (0, 0, -1))  # its z axis runs aft
    lathe(geo, [(0.8, 0.6), (1.2, 5.4), (4.0, 6.6), (20, 6.8), (26, 5.8), (29.4, 5.2)], m, 24, codes=[RUBBER, MACHINERY, MACHINERY, MACHINERY,
            MACHINERY], cap=(True, False))
    lathe(geo, [(0.6, 5.0), (-1.6, 5.1), (-2.9, 5.5), (-3.3, 6.0), (-3.2, 6.5), (-2.4, 7.0), (-0.6, 7.5), (1.8, 7.7), (2.2, 8.0), (3.4, 8.05),
            (3.8, 7.8), (4.6, 7.8), (5.0, 7.0)], m, 32,
          codes=[RUBBER, HOT, SECONDARY, BARE, BARE, PRIMARY, PRIMARY, SECONDARY, BARE, SECONDARY, SECONDARY, SECONDARY], wear=[0, 0.2, 0.5, 0.9, 1,
          0.7, 0.2, 0.3, 0.9, 0.9, 0.4, 0.8, 0], cap=(False, False))  # fmt: skip
    for k in range(20):
        stud(geo, m @ rotate("z", 18 * k) @ move(8.0, 0, 2.8) @ rotate("z", -90), 0.24)
    # Intake: a glow behind the blades of a fan, a cone in the middle
    lathe(geo, [(0.4, 5.0), (0.2, 3.0), (0.1, 0)], m, 24, STRIP, emit=[0.12, 0.3, 0.5], cap=(False, False))
    lathe(geo, [(0.4, 1.7), (-1.0, 1.75), (-1.2, 1.5), (-2.2, 1.2), (-3.0, 0.6), (-3.3, 0)], m, 18, codes=[SECONDARY, BARE, PRIMARY, PRIMARY, BARE],
            wear=[0, 0.8, 0.4, 0.3, 0.6, 1], cap=(False, False))
    for k in range(16):
        turned = m @ rotate("z", 22.5 * k)
        blade = [(turned @ vec(r * math.cos(t), r * math.sin(t), z, 1))[:3] for r, t, z in ((1.6, 0, -0.75), (3.2, 0.14, -0.95), (4.95, 0.34, -1.1))]
        rear = [(turned @ vec(r * math.cos(t), r * math.sin(t), z, 1))[:3] for r, t, z in ((1.6, 0.20, 0.0), (3.2, 0.36, -0.25), (4.95, 0.50, -0.55))]
        isle = Geo.new_isle()
        a, b = geo.verts(blade, 0.9), geo.verts(rear, 0.4)
        c, d = (geo.verts([p + m[:3, 2] * 0.13 for p in side], 0.4) for side in (blade, rear))
        for one, two in ((a, b), (b, d), (d, c), (c, a)):
            geo.strip(one, two, BARE if k % 4 else PRIMARY, isle, 0.4, closed=False)
        geo.face((a[0], b[0], d[0], c[0]), BARE, isle)
        geo.face((a[-1], b[-1], d[-1], c[-1]), BARE, isle)
    # Two coils with a glowing gap between them, clamps over the wires, and a lead to each
    winding(geo, m, 5.8, 13.2, 6.95, 11, 30, PRIMARY)
    winding(geo, m, 18.4, 23.6, 6.6, 8, 30, PRIMARY, top=5.9)
    lathe(geo, [(13.2, 6.8), (13.4, 8.0), (13.7, 8.35), (14.6, 8.4), (14.9, 8.1), (15.2, 7.5), (15.5, 7.35), (16.1, 7.35), (16.4, 7.5), (16.7, 8.1),
            (17.0, 8.4), (17.9, 8.35), (18.2, 8.0), (18.4, 6.8)], m, 32,
          codes=[SECONDARY, SECONDARY, SECONDARY, SECONDARY, RUBBER, STRIP, STRIP, STRIP, RUBBER, SECONDARY, SECONDARY, SECONDARY, SECONDARY],
          wear=[0, 0.7, 0.9, 0.9, 0.8, 0, 0, 0, 0, 0.8, 0.9, 0.9, 0.7, 0],
          emit=[0, 0, 0, 0, 0, 0.4, 0.75, 0.75, 0.4, 0, 0, 0, 0, 0], cap=(False, False))  # fmt: skip
    for k in range(12):
        turned = m @ rotate("z", 30 * k)
        slab(geo, (2.6, 0.5, 0.8), turned @ matrix(vec(8.05, 0, 15.8), vec(0, 0, 1), vec(1, 0, 0), vec(0, -1, 0)), SECONDARY)
        for z in (14.15, 17.45):
            stud(geo, turned @ rotate("z", 15) @ move(8.36, 0, z) @ rotate("z", -90), 0.25)
        if k % 2 == 0:
            block(geo, (0.9, 0.7, 8.0), turned @ matrix(vec(7.55, 0, 9.5), vec(0, 1, 0), vec(1, 0, 0), vec(0, 0, 1)), 0.25, SECONDARY, panel=0.12, rivet=0.12)
            slab(geo, (0.7, 0.6, 5.6), turned @ matrix(vec(6.75, 0, 21.0), vec(0, 1, 0), unit(vec(1, 0, 0.13)), unit(vec(-0.13, 0, 1))), SECONDARY)
    # Nozzle: a hot ring, twelve petals that lap over one another, a second row inside, a flame holder
    lathe(geo, [(23.6, 6.4), (24.0, 6.9), (24.6, 7.0), (25.6, 6.9), (26.0, 6.4), (26.2, 5.9)], m, 32, codes=[SECONDARY, SECONDARY, BARE, SECONDARY,
            HOT], wear=[0, 0.7, 0.9, 0.9, 0.6, 0], cap=(False, False))
    for row, count, z0, z1, r0, r1, thick, code in ((0, 12, 25.6, 31.4, 6.65, 5.35, 0.42, HOT), (1, 12, 26.4, 30.6, 5.55, 4.55, 0.3, BARE)):
        for k in range(count):
            a0 = 360 / count * (k + 0.5 * row)

            def petal(u, v, depth, a0=a0, z0=z0, z1=z1, r0=r0, r1=r1, count=count):
                a = math.radians(a0 + 360 / count * 1.12 * (u - 0.5))
                q = r0 + (r1 - r0) * v**1.3 - depth + 0.22 * (u - 0.5) + 0.12 * math.cos((u - 0.5) * math.pi)
                return (m @ vec(math.cos(a) * q, math.sin(a) * q, z0 + (z1 - z0) * v * (1 - 0.10 * (2 * u - 1) ** 2), 1))[:3]

            hide(geo, petal, np.linspace(0, 1, 4), np.linspace(0, 1, 5), thick, code, HOT if row else BARE, HOT, edge=1, tone=0.35 + 0.15 * (k % 3))
            if row == 0:
                bent(geo, [petal(0.5, v, -0.12) for v in (0.05, 0.4, 0.75)], [(0, 0.34), (0.12, 0.34), (0.14, 0.2), (0.86, 0.17), (1, 0.05)], 7, SECONDARY)
    lathe(geo, [(25.8, 4.5), (26.3, 4.2), (27.0, 1.8), (26.8, 0)], m, 26, codes=[HIDDEN, ENGINE, ENGINE], emit=[0.2, 0.45, 0.9, 1.0], cap=(False, False))
    for r in (3.3, 1.7):
        lathe(geo, [(27.9, r - 0.22), (28.5, r), (27.9, r + 0.22), (27.75, r)], m, 26, HOT, wear=[0.3, 1, 0.3, 0], cap=(False, False), tone=0.8)
    for k in range(6):
        slab(geo, (0.22, 0.5, 3.9), m @ rotate("z", 60 * k) @ matrix(vec(2.5, 0, 27.9), vec(0, 1, 0), vec(0, 0, 1), vec(1, 0, 0)), HOT)
    for k in range(5):  # stabilisers, swept like the fins
        a = 2 * math.pi * k / 5 + 0.3
        d = vec(math.cos(a), math.sin(a), 0)
        root = vec(23, 0, -72) + d * 7.0
        path = [root + (0, 0, 5) - d * 0.6, root + d * 2.6 + (0, 0, 3.2 + lean * 0.8), root + d * 4.3 + (0, 0, 1 + lean * 4), root + d * 5.0 + (0, 0,
                lean * 8)]
        bent(geo, path, [(0, 1.5), (0.08, 1.5), (0.1, 1.1), (0.25, 1.0), (0.27, 1.16), (0.32, 1.14), (0.34, 0.86), (0.7, 0.46), (0.92, 0.16),
                (1, 0.03)], 11, codes=[SECONDARY, BARE, PRIMARY, SECONDARY, SECONDARY, SECONDARY, PRIMARY, PRIMARY, BARE], tone=0.4, up=(0.2, 0.3, 1),
                turn=10)
    # Junction box on top, with the bushings of both coils
    for z, a in ((9.5, 78), (9.5, 102), (21, 90)):
        bushing(geo, m @ rotate("z", -a) @ move(7.6 if z < 20 else 6.8, 0, z) @ rotate("y", 90), 0.5, 2.4, 2)


MODELS = {"boss_tempest_gale": -1, "boss_tempest_surge": 1}
wanted = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
for title in wanted or MODELS:
    twin(title, MODELS[title])
