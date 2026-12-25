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
from shipkit import (  # noqa: E402
    BARE, ENGINE, HEART, HIDDEN, HOT, LENS, MACHINERY, PRIMARY, RUBBER, SECONDARY, SHELL, STRIP, Geo, Loft, Model, Plane, box, lathe, look, matrix, move, panel_grid,
    pipe, plate, skin, unit, vec,
)  # fmt: skip
from stationkit import quad  # noqa: E402
from stormkit import fin, hide, horn, insulator, sleeve, spark, torus, winding  # noqa: E402

UP = (0, 1, 0)


def ring(w, top, low, y=0.0):
    """Right half of a section: back, shoulder, flank, flank below, belly."""
    return [(w * 0.30, y + top), (w * 0.78, y + top * 0.66), (w, y + top * 0.02), (w * 0.80, y - low * 0.62), (w * 0.30, y - low)]


BODY = Loft(
    [
        (-90, ring(1.6, 3.2, 2.8, 1.0)), (-76, ring(5.0, 6.4, 5.6, 0.6)), (-58, ring(9.4, 9.8, 8.6, 0.2)), (-36, ring(13.4, 13.6, 11.4)), (-12, ring(16.0, 15.6, 13.0)), (14, ring(17.4, 14.6, 13.2)),
        (36, ring(19.6, 12.8, 12.4)), (54, ring(20.6, 11.0, 11.4)), (66, ring(17.6, 8.6, 9.4)), (72.5, ring(12.0, 5.8, 6.8)),
    ],
    bulge=[0.05, 0.06, 0.05, 0.06, 0.03, 0.02],
)  # fmt: skip


def twin(name, lean):
    """`lean` is -1 for Gale, whose parts are swept back, and 1 for Surge."""
    model = Model(name)
    rng = np.random.default_rng(180)
    parts = {part: Geo() for part in ("hull", "seams", "horn", "coil")}
    hull, seams = parts["hull"], parts["seams"]
    armour(hull, seams, lean, rng)
    bow(hull, lean)
    mast(parts["horn"], lean)
    generator(parts["coil"], lean)
    fins(hull, seams, lean, rng)
    details(hull, seams, rng)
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


def armour(hull, seams, lean, rng):
    """Overlapping rings of plates like those of an armoured fish. The cuts run round the body in
    arrows that point the way the ship leans."""
    skin(hull, BODY, -1.7, [-89, -62, -34, -6, 22, 50, 66, 72], MACHINERY)
    slants = [0.0, 0.42, 1.0, 0.50, 0.10]
    cuts = [70.0, 58.0, 45.0, 32.0, 19.0, 6.0, -7.0, -20.0, -33.0, -46.0, -58.0, -70.0, -82.0]
    reach = 9.0

    def edge(z):
        # Arrow: the flank runs ahead of the back (Surge) or behind it (Gale); calm at both ends.
        k = float(np.clip((72 - abs(z + 6)) / 26, 0.15, 1.0))
        return [z + lean * reach * k * s for s in slants]

    lines = [edge(z) for z in cuts]

    def spec(bay, facet):
        k = min(facet, 9 - facet) if facet < 10 else 0
        if facet == 9 and bay in (6, 7):
            return None  # the coil stands there
        if bay == 0 and facet == 4:
            return None
        # Stripes of a tiger: whole arrows of the bright metal on flank and shoulder, a black back
        # with a bright ridge, and a black belly
        stripe = bay in (1, 4, 7, 10)
        copper = (stripe and k in (1, 2)) or (k == 0 and facet != 9 and bay % 3 == 2) or facet == 9
        code = PRIMARY if copper else SECONDARY
        tall = float(rng.uniform(0.7, 1.35)) + (0.4 if facet in (0, 8, 9) else 0)
        return {"code": code, "tone": float(np.clip(rng.normal(0.5, 0.2), 0, 1)), "db": 0.5 if facet != 9 else None, "support": 0,
                "rings": [(0.42, -1.4, 0), (0.42, tall * 0.7, 0.5), (0.78, tall, 1.0)], "codes": [SHELL, code]}  # fmt: skip

    panel_grid(hull, BODY, lines, range(10), spec, gap=0.42, da=None)
    # Light in every second gap, right round the body
    for i, line in enumerate(lines):
        if i in (0, len(lines) - 1):
            continue
        bright = 0.36 if i % 2 else 0.13
        isle = Geo.new_isle()
        rows = []
        for shift, e in ((-0.55, 0.25), (0.0, 1.0), (0.55, 0.25)):
            row = []
            for b in np.arange(0, 10, 0.5):
                k, f = int(b), b - int(b)
                fold = lambda n: line[n] if n < 5 else line[9 - n]  # noqa: E731, B023
                z = fold(k) * (1 - f) + fold((k + 1) % 10) * f
                p, n = BODY.at(z + shift, b)
                # Gaps on the belly stay darker: the light comes down from the coil.
                fade = 1.0 if p[0][1] > -3 else 0.45
                row.append(seams.vert(p[0] + n[0] * 0.12, 0, e * bright * fade))
            rows.append(row)
        for a, b in zip(rows, rows[1:]):
            seams.strip(a, b, STRIP, isle)
        seams.face(rows[0], HIDDEN, isle)
        seams.face(rows[-1], HIDDEN, isle)
    # Keel line of light along both flanks
    for facet, s in ((2, 1), (7, -1)):
        isle = Geo.new_isle()
        rows = []
        for z in np.linspace(60, -78, 24):
            b = facet + (0.12 if s > 0 else 0.88)
            p, n = BODY.at(z, b)
            rows.append([seams.vert(p[0] + n[0] * 1.55 + (0, d * 0.42, 0), 0, e * 0.34) for d, e in ((-1, 0.3), (0, 1), (1, 0.3))])
        for a, c in zip(rows, rows[1:]):
            for k in range(2):
                q = (a[k], a[k + 1], c[k + 1], c[k])
                if np.dot(np.cross(seams.v[q[1]] - seams.v[q[0]], seams.v[q[2]] - seams.v[q[0]]), (s, 0, 0)) > 0:
                    q = q[::-1]
                seams.face(q, STRIP, isle, 0.5, uv=((0, 0),) * 4, decal=0.0)


def bow(hull, lean):
    """Broad blunt head: a wide mouth with a grille of teeth, small eyes, barbels on both sides."""
    front = look((0, -1.0, 72.2), (0, -0.08, 1))
    wide = (1.62, 0.78)
    lathe(hull, [(-5, 9.6), (-1.0, 9.4), (0.8, 8.4), (1.0, 7.2), (-0.6, 6.4), (-6.0, 5.0)], front, 28, codes=[SECONDARY, PRIMARY, SECONDARY, RUBBER, MACHINERY], wear=[0, 0.6, 1, 0.8, 0, 0], cap=(False, False), squash=wide)
    lathe(hull, [(-6.2, 5.4), (-5.6, 4.6), (-5.2, 0)], front, 20, codes=[HIDDEN, ENGINE], emit=[0.1, 0.2, 0.75], cap=(False, False), squash=wide)
    for k in range(11):  # teeth of the grille
        x = (k - 5) * 1.95
        h = 5.4 * math.sqrt(max(0.05, 1 - (x / 11.4) ** 2))
        plate(hull, _facing((x, -1.0, 72.0), (0, 0, 1)), [(-h, -0.36), (h, -0.36), (h, 0.36), (-h, 0.36)], [(0, -2.4, 0), (0, -0.2, 0.6), (0.14, 0.1, 1)], BARE if k % 3 else PRIMARY, tone=0.4)
    # Brow over it, and a chin
    for y, code, w in ((7.4, PRIMARY, 13.0), (-8.6, SECONDARY, 11.5)):
        s = 1 if y > 0 else -1

        def lip(u, v, depth, y=y, w=w, s=s):
            return vec(u * w * (1 - 0.25 * v), y - s * 2.6 * u * u + s * (0.9 - depth) - s * v * 1.2, 62 + 12.8 * v - 5.0 * u * u)

        hide(hull, lip, [-1, -0.94, -0.5, 0, 0.5, 0.94, 1], [0, 0.08, 0.5, 0.92, 1], 1.9, code, BARE, SECONDARY, edge=1, tone=0.5)
    for s in (1, -1):
        for y, z, r in ((3.4, 63.5, 1.5), (0.8, 59.0, 1.0), (4.6, 57.5, 0.8)):  # eyes, small for the size of it
            p, n = BODY.at(z, 1.55 if s > 0 else 7.45)
            m = look(p[0] + n[0] * 0.8 + (0, y - 3.4, 0), n[0] + (0, 0, 0.6))
            lathe(hull, [(-1.2, r * 1.5), (0.4, r * 1.5), (0.7, r * 1.2), (0.3, r)], m, 12, codes=[SECONDARY, BARE, RUBBER], wear=[0, 1, 1, 0], cap=(False, False))
            lathe(hull, [(0.0, r), (0.5, r * 0.8), (0.8, 0)], m, 12, STRIP, emit=[0.4, 0.8, 1], cap=(False, False))
        # Barbels: conductors that taste the charge of the air
        for k, (y, x, long, r) in enumerate(((2.4, 15.5, 44, 1.05), (-3.0, 16.5, 52, 1.2), (-7.4, 11.5, 30, 0.8))):
            root = vec(s * x, y, 64 - 2 * k)
            if lean < 0:  # Gale: they trail along the flanks
                path = [root, root + (s * 7, 1.5 - 2.4 * k, 3), root + (s * 14, 2.0 - 4 * k, -long * 0.30), root + (s * 13, -1.5 - 4 * k, -long * 0.72), root + (s * 9.5, 1.0 - 5 * k, -long * 1.05)]
            else:  # Surge: they reach ahead like feelers
                path = [root, root + (s * 6, 1.0 - 2.0 * k, 5), root + (s * 9.5, 1.5 - 3.4 * k, long * 0.30), root + (s * 8.0, -1.0 - 3.6 * k, long * 0.52), root + (s * 3.6, 0.5 - 4.0 * k, long * 0.70)]
            points = horn(hull, path, [r, r * 0.95, r * 0.7, r * 0.45, r * 0.12], PRIMARY, 6, 0.45, (0.2, 1, 0.1), steps=2)
            lathe(hull, [(-2, r * 2.0), (0.8, r * 2.0), (1.4, r * 1.4)], look(root - vec(s * 0.6, 0, 0), path[1] - root), 10, codes=[SECONDARY, BARE], wear=[0, 1, 1], cap=(False, True))
            for share in (0.34, 0.62):
                sleeve(hull, points, share, r * (1 - 0.6 * share), 2.4, SECONDARY, STRIP, 0.7, 7)


def _facing(p, n):
    """Upright surface at a point that looks along `n`."""
    n = unit(vec(*n))
    side = unit(np.cross(UP, n))
    return Plane(matrix(vec(*p), side, n, np.cross(n, side)))


def mast(geo, lean):
    """The horn: a fork of two tines on an insulator, with a ball of charge between them. The outer
    tine is the longer one, so the pair closes the arc like two hands."""
    base = look((0, 5.0, 66), (0, 0.0, 1))
    insulator(geo, base, 0, 8.4, 6.6, 3, 20, 0.60, taper=0.84)
    lathe(geo, [(7.6, 4.0), (8.6, 7.0), (10.4, 7.6), (11.8, 6.6), (12.0, 3.6), (10.6, 3.0)], base, 22, codes=[SECONDARY, PRIMARY, BARE, SECONDARY, RUBBER], wear=[0, 1, 1, 1, 0, 0], cap=(True, True))
    winding(geo, base, 12.0, 15.4, 3.1, 3, 18, PRIMARY)
    for s, long in ((1, 1.0), (-1, 0.80)):
        back = lean * 1.2
        path = [vec(s * 5.2, 5.0, 76), vec(s * 10.4, 5.4, 80.5), vec(s * 11.6, 5.8 + back * 0.3, 80.5 + 7.5 * long), vec(s * 7.4, 6.2 + back, 80.5 + 13.0 * long), vec(s * 3.0, 6.0 + back, 80.5 + 14.6 * long)]
        points = horn(geo, path, [2.2, 2.1, 1.6, 0.95, 0.22], PRIMARY, 9, 0.6, (0, 1, 0), 1.25)
        for share, r in ((0.12, 2.3), (0.34, 2.1), (0.56, 1.65)):
            sleeve(geo, points, share, r, 1.9, SECONDARY, STRIP if share > 0.2 else None, 0.9, 10)
        horn(geo, [path[1] + (s * 0.8, 0, 0), path[1] + (s * 3.6, 3.4, 1.5), path[1] + (s * 3.4, 8.2, 1.5 + lean * 4)], [1.1, 0.7, 0.08], PRIMARY, 6, 0.4, (0.1, 0.3, 1))
    ball = look((0, 5.4, 84.6), (0, 0, 1))
    spark(geo, ball, 3.4, HEART, 1.0, 18)
    torus(geo, ball, 0, 5.0, 0.55, 22, 6, SECONDARY, wear=0.6, inner=STRIP, emit=0.8)
    for k in range(3):
        a = 2 * math.pi * k / 3 + 0.5
        d = vec(math.cos(a), math.sin(a), 0)
        pipe(geo, [vec(0, 5.0, 80.6) + d * 2.4, vec(0, 5.3, 83) + d * 4.8], 0.4, 6, BARE)


def generator(geo, lean):
    """The coil: a tower of windings under two broad rings, tilted the way the ship leans."""
    m = look((0, 14.6, -12), (0, 1, 0.16 * lean), (0, 0, 1))
    insulator(geo, m, 0.0, 5.4, 9.6, 3, 20, 0.66, taper=0.92)
    lathe(geo, [(4.8, 6.0), (5.4, 9.0), (6.6, 9.2), (7.0, 8.4), (7.0, 5.0)], m, 24, codes=[SECONDARY, PRIMARY, BARE, SECONDARY], wear=[0, 1, 1, 0.6, 0], cap=(False, False))
    lathe(geo, [(6.6, 4.0), (9, 3.5), (12, 4.2), (15, 3.5), (18, 4.4)], m, 16, HEART, emit=[1] * 5, cap=(False, False))
    for i, (z, r, tube) in enumerate(((8.8, 8.0, 1.05), (11.2, 7.4, 1.0), (13.6, 7.0, 1.0), (16.0, 7.0, 1.0))):
        torus(geo, m, z, r, tube, 22, 7, PRIMARY, tone=0.35 + 0.1 * i, inner=STRIP, emit=0.85)
    for k in range(6):
        a = 2 * math.pi * k / 6
        d, side = vec(math.cos(a), math.sin(a), 0), vec(-math.sin(a), math.cos(a), 0)
        box(geo, (1.3, 2.0, 12.0), m @ matrix(d * 8.9 + (0, 0, 12.2), side, d, vec(0, 0, 1)), 0.25, SECONDARY)
    # Two broad rings on top, cut into segments with light between them
    for z, r, tube in ((19.6, 10.6, 2.3), (24.0, 7.0, 1.6)):
        torus(geo, m, z, r, tube * 0.86, 24, 8, STRIP, wear=0)
        for face, code in zip(geo.f[-24 * 8 - 2 :], geo.code[-24 * 8 - 2 :]):
            if code == STRIP:
                for v in face:
                    geo.emit[v] = 0.55
        count = 8 if r > 8 else 6
        for k in range(count):
            a0, a1 = 360 * k / count + 3.0, 360 * (k + 1) / count - 3.0

            def shell(u, v, depth, z=z, r=r, tube=tube, a0=a0, a1=a1):
                a = math.radians(a0 + (a1 - a0) * u)
                t = v * 2 * math.pi
                q = tube * 1.04 - depth
                return (m @ np.array([math.cos(a) * (r + math.cos(t) * q), math.sin(a) * (r + math.cos(t) * q), z + math.sin(t) * q, 1]))[:3]

            hide(geo, shell, np.linspace(0, 1, 4), np.linspace(-0.40, 0.40, 7), 0.5, PRIMARY if k % 2 else SECONDARY, BARE, SECONDARY, tone=0.4 + 0.1 * (k % 3))
    # Crown of points, and the spark it feeds
    for k in range(5):
        a = 2 * math.pi * k / 5 + 0.3
        d = vec(math.cos(a), math.sin(a), 0)
        path = [(m @ np.array([*(d * r)[:2], z, 1]))[:3] for r, z in ((6.6, 24.6), (8.4, 28.0), (6.0, 32.4))]
        horn(geo, [path[0], path[1], path[2] + (0, 0, lean * 2.4)], [0.8, 0.6, 0.08], PRIMARY, 6, 0.5, (0.3, 0.2, 1))
    lathe(geo, [(18.0, 4.6), (22.0, 4.2), (25.4, 3.0), (26.6, 0)], m, 16, codes=[SECONDARY, SECONDARY, STRIP], emit=[0, 0, 0.8, 1], cap=(False, False))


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
        box(hull, (9, 5.4, 52), move(s * 14.6, 0.2, -14), 1.1, SECONDARY)
        for k in range(5):
            m = look((s * 15.5, 0.5, 9 - 11.5 * k), (s, 0, 0))
            lathe(hull, [(-1, 2.5), (3.4, 2.4), (4.0, 1.8)], m, 12, codes=[PRIMARY, BARE], wear=[0, 1, 1], cap=(False, True))
        # Pelvic fins under the belly
        roots = [(s * 8.5, -10.5, 26 - 8 * k) for k in range(3)]
        tips = [(s * (19 - 1.6 * k), -20.0 + 1.2 * k, (0 if lean < 0 else 42) - 9 * k) for k in range(3)]
        fin(hull, roots, tips, [(s * 2.0, -1.2, 0)] * 3, rng, None, 0.8, 0.3, up=(s * 0.62, 0.78, 0))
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


def details(hull, seams, rng):
    # Pylons of the engines
    for s in (1, -1):
        for z in (-58, -71):
            box(hull, (15, 2.2, 5.0), move(s * 14.0, 0.0, z), 0.5, SECONDARY)
            box(hull, (5, 3.2, 3.0), move(s * 12.0, 0.0, z), 0.4, PRIMARY)
        pipe(hull, [(s * 8, 8, -40), (s * 13, 8.4, -47), (s * 19, 6.6, -53), (s * 22, 5.4, -56)], 0.9, 7, PRIMARY, smooth=2)
        pipe(hull, [(s * 9, -7.6, -38), (s * 14, -7.4, -46), (s * 19, -5.8, -53), (s * 21.5, -4.8, -56)], 0.7, 7, RUBBER, smooth=2)
        # Cables of copper from the coil along the back to the horn
        path = [BODY.points(np.array([z]), np.array([0.55 if s > 0 else 8.45]))[0] + (0, 1.7, 0) for z in (-6, 8, 22, 36, 50, 60)]
        pipe(hull, [(s * 7.0, 17.4, -8), *path, (s * 5.0, 8.0, 67)], 0.75, 7, PRIMARY, smooth=1)
        for z in (15, 29, 43):
            p = BODY.points(np.array([float(z)]), np.array([0.55 if s > 0 else 8.45]))[0] + (0, 1.6, 0)
            box(hull, (3.4, 2.2, 1.7), move(*p), 0.3, SECONDARY)
        # Portholes: small lights that say how large it is
        for z in np.arange(50, -50, -3.1):
            for b in (1.42, 1.62):
                if rng.random() < 0.42:
                    quad(seams, BODY, float(z), b if s > 0 else 9 - b, 0.55, 0.9, STRIP, float(rng.uniform(0.12, 0.4)), 1.5)
    # Foot of the coil: it stays when the coil is shot off
    seat = look((0, 12.0, -12), UP, (0, 0, 1))
    lathe(hull, [(-3, 14.0), (0.6, 13.2), (1.8, 12.0), (2.6, 11.6), (2.8, 10.2), (1.4, 8.4), (1.2, 0)], seat, 26, codes=[SECONDARY, SECONDARY, PRIMARY, BARE, SECONDARY, MACHINERY], wear=[0, 0.6, 1, 1, 0.8, 0, 0], cap=(False, False), squash=(1, 1.18))
    lathe(hull, [(1.0, 5.2), (1.9, 4.6), (2.1, 0)], seat, 14, STRIP, emit=[0.1, 0.25, 0.5], cap=(False, False))
    for k in range(8):
        a = 2 * math.pi * k / 8
        lathe(hull, [(1.4, 0.9), (3.4, 0.9), (3.8, 0.6)], seat @ move(math.cos(a) * 11.0, math.sin(a) * 13.0, 0), 7, BARE, wear=[0, 1, 1], cap=(False, True))
    # Socket of the horn
    lathe(hull, [(-4, 9.4), (1.2, 8.6), (2.2, 7.6), (2.0, 6.0), (0.6, 5.2), (0.4, 0)], look((0, 5.0, 64.6), (0, 0, 1)), 22, codes=[SECONDARY, PRIMARY, BARE, SECONDARY, MACHINERY], wear=[0, 0.5, 1, 1, 0, 0], cap=(False, False))
    # Gale and Surge each carry one large eye and a row of vents, on the side away from the twin
    p, n = BODY.at(47.0, 1.75)
    m = look(p[0] + n[0] * 0.6, n[0])
    lathe(hull, [(-1.5, 6.2), (1.0, 6.0), (1.7, 5.2), (1.4, 4.4), (0.2, 4.0)], m, 22, codes=[SECONDARY, PRIMARY, BARE, RUBBER], wear=[0, 0.8, 1, 1, 0], cap=(False, False))
    lathe(hull, [(0.0, 4.1), (0.7, 3.4), (1.0, 2.0)], m, 20, codes=[LENS, LENS], cap=(False, False))
    lathe(hull, [(0.9, 2.1), (1.4, 1.2), (1.5, 0)], m, 14, STRIP, emit=[0.4, 0.9, 1], cap=(False, False))
    for k in range(4):
        z = 34 - 5.2 * k
        q, w = BODY.at(z, 1.7)
        frame = look(q[0] + w[0] * 0.9, w[0])
        torus(hull, frame, 0.4, 1.7, 0.45, 14, 6, PRIMARY, wear=0.5)
        lathe(hull, [(0.0, 1.5), (0.3, 1.0), (0.4, 0)], frame, 12, STRIP, emit=[0.1, 0.3, 0.6], cap=(False, False))


def nacelle(geo, lean):
    """Right engine: a drum of copper rings, intake in front, burning throat behind."""
    m = look((23, 0, -52), (0, 0, -1))  # its z axis runs aft
    lathe(geo, [(-1.0, 1.2), (-0.4, 3.4), (1.2, 5.4), (4.0, 6.6), (20, 6.8), (26, 5.8), (29.4, 5.2)], m, 18, codes=[RUBBER, MACHINERY, MACHINERY, MACHINERY, MACHINERY, MACHINERY], cap=(True, False))
    lathe(geo, [(-3.0, 3.0), (-3.4, 4.2), (-2.0, 6.4), (2.0, 7.6), (4.6, 7.8), (5.0, 7.0)], m, 18, codes=[SECONDARY, BARE, PRIMARY, SECONDARY, SECONDARY], wear=[0.5, 1, 1, 0.3, 1, 0], cap=(False, False))
    lathe(geo, [(-2.6, 3.2), (-1.4, 2.4), (-1.0, 0)], m, 16, STRIP, emit=[0.1, 0.3, 0.55], cap=(False, False))
    for k in range(8):
        a = 2 * math.pi * k / 8
        box(geo, (0.5, 3.6, 2.4), m @ matrix(vec(math.cos(a) * 4.0, math.sin(a) * 4.0, -1.8), vec(-math.sin(a), math.cos(a), 0), vec(math.cos(a), math.sin(a), 0), vec(0, 0, 1)), 0.12, BARE)
    winding(geo, m, 6.0, 13.0, 6.9, 5, 18, PRIMARY)
    lathe(geo, [(13.4, 6.8), (13.6, 8.2), (15.0, 8.4), (15.4, 7.4), (16.2, 7.4), (16.6, 8.4), (18.0, 8.2), (18.2, 6.8)], m, 18, codes=[SECONDARY, SECONDARY, SECONDARY, STRIP, SECONDARY, SECONDARY, SECONDARY], wear=[0, 1, 1, 0, 0, 1, 1, 0],
          emit=[0, 0, 0, 0.7, 0.7, 0, 0, 0], cap=(False, False))  # fmt: skip
    winding(geo, m, 18.6, 23.4, 6.5, 3, 18, PRIMARY, top=5.8)
    lathe(geo, [(24, 6.6), (27, 6.4), (31, 5.6), (31.4, 5.0), (30.8, 4.6), (26, 4.2)], m, 18, codes=[SECONDARY, HOT, BARE, HOT, HOT], wear=[0, 0.4, 0.6, 1, 0, 0], cap=(False, False))
    lathe(geo, [(25.6, 4.6), (26.4, 4.0), (27.0, 1.6), (26.6, 0)], m, 18, codes=[HIDDEN, ENGINE, ENGINE], emit=[0.2, 0.4, 0.9, 1.0], cap=(False, False))
    for k in range(5):  # stabilisers, swept like the fins
        a = 2 * math.pi * k / 5 + 0.3
        d = vec(math.cos(a), math.sin(a), 0)
        root = vec(23, 0, -72) + d * 7.0
        horn(geo, [root + (0, 0, 5), root + d * 3.2 + (0, 0, 2 + lean * 1.5), root + d * 5.0 + (0, 0, lean * 8)], [1.0, 0.7, 0.08], PRIMARY, 6, 0.4, (0.2, 0.3, 1))


MODELS = {"boss_tempest_gale": -1, "boss_tempest_surge": 1}
wanted = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else list(MODELS)
for title in wanted:
    twin(title, MODELS[title])
