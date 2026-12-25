"""Builds a plate of the fortress ring: 260 m square, smooth above, full of machinery below.

    /Applications/Blender.app/Contents/MacOS/Blender --background --python art/scripts/citadel_plate.py

Guns, dishes and projectors are set on it by the missions: anywhere on the deck (y 14), and on the
flat middle of the keel (y -34). Nothing on the deck is higher than half a metre. Everybody hides
under it, so the budget is spent there. Volumes: src/gameplay/FortPlate.ts.

One quarter is modelled and stands there four times; the keel is one half and its twin.
"""

import math
import os
import sys

import numpy as np

sys.dont_write_bytecode = True
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from citadelkit import (  # noqa: E402
    BLACK, BRONZE, Body, Face, armour, counted, duct, edge, greebles, lamps, louvres, lump, rect, slit, tank, tone, tray, window,
)  # fmt: skip
from shipkit import (  # noqa: E402
    BARE, HOT, MACHINERY, RUBBER, SIGNAL, STRIP, Model, lathe, look, move, plate, rotate, slab, unit, vec,
)  # fmt: skip

model = Model("alien_plate")
rng = np.random.default_rng(260)
UP, DOWN = vec(0, 1, 0), vec(0, -1, 0)
H = 130.0


def level(x0, x1, z0, z1, y, normal):
    return Face([(x0, y, z0), (x1, y, z0), (x1, y, z1), (x0, y, z1)], normal, (0, 0, 1))


def girder(geo, p, q, width, high, code=BLACK, flange=0.35):
    """Beam from p to q that hangs under the slab: a web between two flanges."""
    p, q = vec(*p), vec(*q)
    long = float(np.linalg.norm(q - p))
    m = look((p + q) / 2, q - p, UP)
    slab(geo, (width * 0.34, high, long), m, MACHINERY)
    slab(geo, (width, flange, long), m @ move(0, -high / 2, 0), code, tone(rng))
    count = max(1, round(long / 21))
    for i in range(count):
        z = long * ((i + 0.5) / count - 0.5)
        slab(geo, (width * 0.86, high * 0.92, 0.5), m @ move(0, 0, z), BLACK)


def quarter():
    geo = model.part("quarter_1")
    # Rim: a chamfered block along both outer sides, black over a bronze belt
    for turn in (np.eye(4), rotate("y", 90) @ np.diag([-1.0, 1, 1, 1])):  # the second is the mirror image along the diagonal
        def at(x, y, z, turn=turn):
            return turn[:3, :3] @ vec(x, y, z)

        out = at(1, 0, 0)
        # Faces of the rim from the deck to the underside; it stands from z 0 to the corner
        section = [(125.5, 14.0), (130.0, 9.5), (130.0, -8.0), (126.0, -14.0)]
        for i, ((x0, y0), (x1, y1)) in enumerate(zip(section, section[1:])):
            c0, c1 = x0, x1
            face = Face([at(x0, y0, 0), at(x0, y0, c0), at(x1, y1, c1), at(x1, y1, 0)], out + UP * (0.9, 0, -0.9)[i], UP)
            plate(geo, face, face.outline, [(0, -2.2, 0), (0, -0.35, 0)], MACHINERY)
            if i == 1:
                armour(geo, face, rng, (9, 32), height=(0.0, 0.45), gap=0.22, base=-0.6, merge=0.1, plain=True)
                middle = [face.flat(at(130, 0, z)) for z in np.arange(4, 126, 4.1)]
                for a in (4.6, 2.6):
                    lamps(geo, face, rng, [(a, b) for _, b in middle], (0.7, 0.9), 0.5, lift=0.55)
                for z in (32, 95):
                    a, b = face.flat(at(130, 0, z))
                    slit(geo, face, a - 1.0, b, 11.0, 1.1, high=0.5, frame=0.7, over=0.45)
            else:
                armour(geo, face, rng, (7, 42), height=(0.0, 0.3), gap=0.2, base=-0.6, plain=True)
        # Belts on the two upper edges
        n1, n2 = unit(UP), unit(out + UP)
        for (x, y), a, b in ((section[0], n1, n2), (section[1], n2, out)):
            for z0, z1 in ((0.6, 64), (65, x - 1.5)):
                edge(geo, at(x, y, z0), at(x, y, z1), a, b, 1.1, 0.4, BRONZE, tone(rng, 0.55, 0.15))
    counted(geo, "rim")
    # Corner post with a lamp
    post = Body([[(H + a - 6, y, H + b - 6) for a, b in ((6.6, 6.6), (6.6, -3.0), (-3.0, 6.6))] for y in (-9.5, 11.0)])
    post.core(geo, 0, BRONZE)
    lathe(geo, [(0, 0.8), (1.0, 0.8), (1.5, 0.0)], look((H - 5.5, 13.0, H - 5.5), UP, (0, 0, 1)), 8, codes=[BLACK, SIGNAL], emit=[0, 0.8, 1], cap=(False, False))

    # Deck: wide slabs with narrow joints, a round socket for a gun in the corner
    deck = level(0, 125.5, 0, 125.5, 14.0, UP)
    plate(geo, deck, deck.outline, [(0, -2.0, 0), (0, -0.4, 0)], MACHINERY)
    socket = vec(85, 14, 85)

    def free(a, b, deck=deck):
        p = deck.spot(a, b)[:3, 3]
        return max(abs(p[0]), abs(p[2])) < 27 or math.hypot(p[0] - socket[0], p[2] - socket[2]) < 23

    armour(geo, deck, rng, (15.6, 25), height=(-0.05, 0.22), gap=0.25, base=-0.8, merge=0.3, skip=free, plain=True)
    ring = look(socket, UP, (0, 0, 1))
    lathe(geo, [(-0.6, 25.5), (0.45, 24.9), (0.45, 22.2), (0.3, 22.0), (0.3, 21.2), (0.45, 21.0), (0.45, 0)], ring, 28, codes=[BRONZE, BRONZE, BLACK, STRIP, BLACK, BLACK],
          wear=[0, 0.6, 0.6, 0, 0, 0.6, 0.2], emit=[0, 0, 0, 0.38, 0.38, 0, 0], cap=(False, False))  # fmt: skip
    # Channels of light that lead from the middle to the sockets, and hatches beside them
    for x, z, turn in ((57, 32, 0), (32, 57, 1)):
        a, b = deck.flat((x, 14, z))
        slit(geo, deck, a, b, 34 if turn else 1.3, 1.3 if turn else 34, high=0.12, frame=0.5, over=0.2, emit=0.4) if turn else slit(geo, deck, a, b, 34, 1.3, across=True, high=0.12, frame=0.5, over=0.2, emit=0.4)
    for x, z in ((108, 34), (34, 110)):
        a, b = deck.flat((x, 14, z))
        tray(geo, deck, rect(a - 3.4, a + 3.4, b - 3.4, b + 3.4), 0.45, 0.8, 0.5, BRONZE, MACHINERY)
        lamps(geo, deck, rng, [(a + q, b + r) for q in (-1.5, 1.5) for r in (-1.5, 1.5)], (0.7, 0.7), 0.8, lift=0.1)

    counted(geo, "deck")
    # Underside: coffers between girders. A pipe or a tank lies in every one of them.
    under = level(0, 126, 0, 126, -9.6, DOWN)
    plate(geo, under, under.outline, [(0, -1.0, 0), (0, 0, 0)], MACHINERY)

    def taken(x, z):
        return (x < 47 and z < 89) or (x < 89 and z < 47)

    bays = (47, 73, 99, 126)
    for x in bays[:-1]:
        girder(geo, (x, -12.0, 0 if x > 80 else 47), (x, -12.0, 125.5), 2.6, 4.6)
        girder(geo, (0 if x > 80 else 47, -12.1, x), (125.5, -12.1, x), 2.2, 4.2)
    counted(geo, "girders")
    edges = [0, 24, *bays]
    for i in range(len(edges) - 1):
        for j in range(len(edges) - 1):
            x0, x1, z0, z1 = edges[i], edges[i + 1], edges[j], edges[j + 1]
            x, z, w, d = (x0 + x1) / 2, (z0 + z1) / 2, x1 - x0 - 3.6, z1 - z0 - 3.6
            if taken(x, z):
                continue
            a, b = under.flat((x, -9.6, z))
            kind = (i * 3 + j * 5 + (i > j)) % 6
            if kind in (0, 3):  # lit hatch
                tray(geo, under, rect(a - d * 0.36, a + d * 0.36, b - w * 0.36, b + w * 0.36), 1.3, 0.9, 1.0, BLACK if kind else BRONZE, RUBBER)
                lamps(geo, under, rng, [(a + d * q, b + w * r) for q in (-0.22, 0, 0.22) for r in (-0.2, 0, 0.2)], (w * 0.15, d * 0.06), 0.8, (0.4, 1), lift=0.4)
            elif kind in (1, 4):  # pressure tank in straps
                across = kind == 1
                tank(geo, look((x, -11.6, z), (1, 0, 0) if across else (0, 0, 1), UP), (w if across else d) * 0.46, 2.9, 8, 1)
            elif kind == 2:
                greebles(geo, under, rng, 4, (3.5, 8.0), (1.0, 3.2), rect(a - d / 2, a + d / 2, b - w / 2, b + w / 2), codes=(BLACK, MACHINERY, BRONZE, BLACK))
            else:
                tray(geo, under, rect(a - d * 0.42, a + d * 0.42, b - w * 0.42, b + w * 0.42), 1.0, 0.8, 0.9, BLACK, RUBBER)
                louvres(geo, under, (a - d * 0.34, a + d * 0.34, b - w * 0.34, b + w * 0.34), 4, 0.9, 1.6, BLACK)
    counted(geo, "coffers")
    # Mains that run all the way round, and feeders to the keel
    for r, off, code in ((1.25, 98, BRONZE), (0.8, 101.2, BARE)):
        duct(geo, [(0, -14.2, off), (off - 9, -14.2, off), (off, -14.2, off - 9), (off, -14.2, 0)], r, 6, code, collars=1, least=30)
    for x, z, dx, dz in ((57, 97, 0, -1), (97, 57, -1, 0)):
        duct(geo, [(x, -14.0, z), (x + dx * 6, -15.0, z + dz * 6), (x + dx * 7, -15.0, z + dz * 7)], 1.0, 6, HOT, ends=True)


def keel():
    hull = model.part("hull")
    # Middle of the deck: one large socket, half of it here
    deck = level(-27, 27, 0, 27, 14.0, UP)
    plate(hull, deck, deck.outline, [(0, -2.0, 0), (0, -0.4, 0)], MACHINERY)
    for r0, r1, high, code, glow, steps in ((26.6, 22.4, 0.25, BLACK, 0, 8), (22.1, 20.4, 0.4, BRONZE, 0, 8), (20.1, 19.3, 0.2, STRIP, 0.4, 8), (19.0, 10.4, 0.28, BLACK, 0, 8), (10.1, 0.5, 0.1, BLACK, 0, 4)):
        for k in range(steps):
            t0, t1 = (math.radians((k + d) * 180 / steps + (0.35, -0.35)[int(d)] - 90) for d in (0, 1))
            ps = [deck.flat(vec(math.sin(t) * r, 14, math.cos(t) * r)) for r, t in ((r0, t0), (r0, (t0 + t1) / 2), (r0, t1), (r1, t1), (r1, (t0 + t1) / 2), (r1, t0))]
            if glow:
                plate(hull, deck, ps, [(0, -0.4, 0), (0, high, 0)], RUBBER, fill_code=STRIP, emit=glow)
            else:
                plate(hull, deck, ps, [(0, -0.6, 0), (0, high, 0.8)], code, tone=tone(rng))
    # Corner pieces between the round socket and the quarters
    for s in (1, -1):
        ps = [deck.flat((s * x, 14, z)) for x, z in ((26.6, 26.6), (26.6, 4.0), (21.5, 16.8), (12.0, 24.5), (4.0, 26.6))]
        plate(hull, deck, ps, [(0.2, -0.6, 0), (0.2, 0.12, 0.8)], BLACK, tone=tone(rng))

    counted(hull, "socket")
    # What the quarters leave open beside the keel
    for s in (1, -1):
        gap = Face([(s * 46, -9.6, 0), (s * 89, -9.6, 0), (s * 89, -9.6, 47), (s * 46, -9.6, 47)], DOWN, (0, 0, 1))
        plate(hull, gap, gap.outline, [(0, -1.0, 0), (0, 0, 0)], MACHINERY)
        for z in (15.5, 31.5):
            girder(hull, (s * 46, -12.0, z), (s * 89, -12.0, z), 2.6, 4.6)
        for i, z in enumerate((7.5, 23.5, 39)):
            a, b = gap.flat((s * 67.5, -9.6, z))
            if (i + (s > 0)) % 2:
                tray(hull, gap, rect(a - 5, a + 5, b - 15, b + 15), 1.4, 1.0, 1.1, BRONZE, RUBBER)
                lamps(hull, gap, rng, [(a + q, b + r) for q in (-2.2, 2.2) for r in np.arange(-11, 12, 5.5)], (3.2, 1.4), 0.75, (0.4, 1), lift=0.45)
            else:
                tank(hull, look((s * 67.5, -11.6, z), (1, 0, 0), UP), 18, 3.4, 8, 1)
        # Mains that pass under the girders into the keel
        for z, r, code in ((11.5, 1.3, BRONZE), (28.5, 1.6, BLACK)):
            duct(hull, [(s * 98, -14.4, z), (s * 60, -14.4, z), (s * 52, -18.5, z), (s * 45, -18.5, z)], r, 6, code, collars=1, least=20)

    counted(hull, "beside the keel")
    # Keel: the hull of a ship, with ribs, rows of windows and a flat bottom
    body = Body([[(46, -13.5, z0), (46, -26, z0), (38, -34, z0), (-38, -34, z0), (-46, -26, z0), (-46, -13.5, z0)] for z0 in (0, 78)] + [[(38, -13.5, 88), (38, -24, 88), (31, -30, 88), (-31, -30, 88), (-38, -24, 88), (-38, -13.5, 88)]])
    body.core(hull, 0.7)
    for k in (0, 1, 3, 4, 2):
        face = body.face(0, k, (0, 0, 1))
        long = 78.0
        ribs = [6.5 + 13 * i - long / 2 for i in range(6)]  # the bays between them are 10 m long
        width = float(np.ptp([p[1] for p in face.outline]))
        for i, a in enumerate(ribs):  # ribs with a bronze shoe
            if k in (0, 4) or (k != 2 and i % 2):
                lump(hull, face, a, 0, (2.2, width + 0.6), 1.6, BLACK if i % 2 else BRONZE, 0.4, tone(rng))
            # There are no ribs across the bottom: its plates lie edge to edge.
            low, high = (a - 6.5, a + 6.5) if k == 2 else (a + 1.2, a + 11.8)
            cell = window(face.outline, low, high, -99, 99)
            if not cell:
                continue
            if k in (0, 4):
                sign = 1 if k == 0 else -1
                if i % 3 == 1:  # machinery behind an open bay
                    tray(hull, face, rect(a + 1.4, a + 11.6, -5.4, 5.4), 0.9, 0.8, 1.2, BLACK, MACHINERY)
                    for q in (4.6, 8.4):
                        slab(hull, (10.0, 1.1, 1.2), face.spot(a + q, 0, 0.3), BARE)
                else:
                    armour(hull, face, rng, (10.6, 6.2), cell, height=(0.4, 0.8), gap=0.2, bevel=0.2, base=-0.7)
                    lamps(hull, face, rng, [(a + 6.5 + q, sign * r) for q in np.arange(-4.2, 4.3, 1.7) for r in (2.6, 0.4)], (0.9, 0.7), 0.62, lift=0.95)
            elif k in (1, 3):
                armour(hull, face, rng, (10.6, 14), cell, height=(0.4, 0.8), gap=0.25, bevel=0.2, base=-0.7)
                slit(hull, face, a + 6.5, 0, 8.0, 0.8, high=0.35, frame=0.5, over=0.75)
            else:
                armour(hull, face, rng, (13, 26), cell, height=(0.0, 0.5), gap=0.25, base=-0.7, plain=True)
                if i in (3, 5):
                    for r in (-24, 24):
                        slit(hull, face, a, r, 1.0, 12, high=0.3, frame=0.5, over=0.5)
    bottom = body.face(0, 2, (0, 0, 1))
    t = np.linspace(-90, 90, 9)
    for r0, r1, high, code in ((14.5, 12.4, 1.0, BRONZE), (12.4, 0.6, 0.65, BLACK)):
        for i in range(4):
            ps = [bottom.flat(vec(math.sin(math.radians(q)) * r, -34, math.cos(math.radians(q)) * r)) for r, q in ((r0, t[2 * i] + 0.6), (r0, t[2 * i + 1]), (r0, t[2 * i + 2] - 0.6), (r1, t[2 * i + 2] - 0.6), (r1, t[2 * i + 1]), (r1, t[2 * i] + 0.6))]
            plate(hull, bottom, ps, [(0, -0.7, 0), (0, high, 0.8)], code, tone=tone(rng))
    body.band(hull, [("up", 0, k) for k in (2, 3)] + [("up", 1, k) for k in (1, 2, 3, 4)] + [("around", 1, k) for k in (0, 1, 2, 3, 4)] + [("around", 2, k) for k in (0, 1, 2, 3, 4)], 1.0, 0.7, rng=rng)
    # Stern of the keel: a vent with fire far behind it, lamps around
    end = body.end(True, UP)
    tray(hull, end, [(4.4, -24), (-4.6, -24), (-7.0, -19), (-7.0, 19), (-4.6, 24), (4.4, 24)], 1.0, 1.1, 1.4, BRONZE, RUBBER)
    for k in range(7):
        b = (k - 3) * 6.2
        slab(hull, (0.9, 1.5, 9.4), end.spot(-1.0, b, 0.2), BLACK)
        if k < 6:
            slit(hull, end, -1.0, b + 3.1, 6.6, 0.9, high=0.1, frame=0.2, emit=0.7, code=RUBBER)
    lamps(hull, end, rng, [(6.4, b) for b in np.arange(-33, 34, 3.0)], (1.3, 0.9), 0.75, lift=0.2)
    for k in (0, 1, 2, 3, 4):
        armour(hull, body.face(1, k, (0, 0, 1)), rng, (9, 14), height=(0.3, 0.7), gap=0.2, bevel=0.2, base=-0.7)
    # Cradles of pipes along the shoulder of the keel
    for s in (1, -1):
        for y, r, code in ((-15.6, 0.9, BARE), (-17.8, 0.65, BRONZE)):
            duct(hull, [(s * 47.8, y, 0), (s * 47.8, y, 76)], r, 6, code)


quarter()
for k in (1, 2, 3):
    model.copy(f"quarter_{k + 1}", "quarter_1", rotate("y", 90 * k))
keel()
model.copy("hull_b", "hull", rotate("y", 180))
counted(model.part("hull"), "keel")
model.pivot("hull", (0, 0, 0))
for i, (x, z) in enumerate(((60, 7.5), (-60, -7.5), (0, 90), (0, -90))):
    model.point(f"light_{i + 1}", (x, -20, z), DOWN, 60)
for name, geo in model.parts.items():
    print(f"    {name:<16}{geo.triangles():>7}")
model.finish(ao_distance=14, ao_samples=int(os.environ.get("AO", 64)))
