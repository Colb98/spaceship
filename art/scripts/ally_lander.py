"""Builds the landing ship that the player escorts in chapter 9: 92 m of honest human freight work.

    /Applications/Blender.app/Contents/MacOS/Blender --background --python art/scripts/ally_lander.py

Broad and blunt, with a ramp for a bow, a wheelhouse over it, two stub wings and an engine pod at
the end of each. White over graphite with amber bands, like the stations. Volumes:
src/chapters/09/landing.ts. The part `ramp` opens about its hinge at the lower edge.
"""

import math
import os
import sys

import numpy as np

sys.dont_write_bytecode = True
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from citadelkit import Body, Face, armour, counted, decks_of_lamps, duct, greebles, lamps, louvres, lump, rect, slit, tone, tray  # noqa: E402
from shipkit import (  # noqa: E402
    ACCENT, BARE, DECAL_ACCENT, DECAL_DARK, ENGINE, FOIL, HIDDEN, HOT, LAMP, LENS, MACHINERY, PRIMARY, RUBBER, SECONDARY, SIGNAL, STRIP, Geo, Model,
    decal, lathe, look, matrix, move, pipe, plate, slab, unit, vec,
)  # fmt: skip
from stationkit import dish, mast  # noqa: E402

model = Model("ally_lander")
hull = model.part("hull")
rng = np.random.default_rng(92)
UP, DOWN, AHEAD = vec(0, 1, 0), vec(0, -1, 0), vec(0, 0, 1)
WHITE = ((PRIMARY, 0.86), (SECONDARY, 0.08), (BARE, 0.06))
DARK = ((SECONDARY, 0.88), (BARE, 0.12))


def both(build, geo=None):
    one = Geo()
    build(one)
    (geo or hull).add(one)
    (geo or hull).add(one.mirrored())


def section(w, top, low, cut, z):
    """Eight corners of a chest: chamfered above, a flat belly below."""
    right = [(w - cut, top), (w, top - cut), (w, -low + cut * 0.6), (w - cut * 0.7, -low)]
    return [(x, y, z) for x, y in right] + [(-x, y, z) for x, y in right[::-1]]


def chest():
    zs = (-45, -40, -24, 4, 30, 37)
    body = Body([section(w, t, low, c, z) for z, w, t, low, c in zip(zs, (9.0, 11.8, 12.6, 12.8, 12.8, 12.4), (8.4, 10.8, 11.6, 11.8, 11.8, 11.6), (8.5, 11.0, 12.2, 12.4, 12.4, 12.2), (3.6, 4.4, 4.8, 4.8, 4.8, 4.8))])
    body.core(hull, 0.35)
    for i in range(len(zs) - 1):
        for k in range(8):
            f = body.face(i, k, AHEAD)
            low, high = np.min(f.outline, 0), np.max(f.outline, 0)
            flank, belly = k in (1, 5), k in (2, 3, 4)
            if flank and i == 3:
                continue  # the cargo door
            cell = (6.5, 6.2) if belly else (5.6, 6.5) if flank else (5.2, 4.6)
            armour(hull, f, rng, cell, codes=DARK if belly else WHITE, height=(0.12, 0.32), gap=0.07, bevel=0.07, base=-0.5, merge=0.25, gone=0.05 if belly else 0.0)
            if flank and i in (2, 4):
                m = _along(f)
                decks_of_lamps(hull, m, rng, (2.6, 0.2) if i == 2 else (2.6,), np.arange(low[0] + 1.6, high[0] - 1, 1.35), (0.62, 0.62), 0.4, 0.75, patch=6)
    # Two amber bands round the body, with neon in the seam
    for z, w, t, low in ((5.4, 12.8, 11.8, 12.4), (-23.0, 12.6, 11.6, 12.2)):
        ring = [np.array(p) for p in section(w + 0.35, t + 0.35, low + 0.35, 4.9, z)]
        for p, q in zip(ring, [*ring[1:], ring[0]]):
            middle, d = (p + q) / 2, q - p
            out = unit(middle * (1, 1, 0) - (0, -0.4, 0)) if abs(d[0]) > 0.1 and abs(d[1]) > 0.1 else unit(np.cross(d, AHEAD))
            out = out if np.dot(out, middle * (1, 1, 0)) > 0 else -out
            f = Face([p + AHEAD * 1.1, q + AHEAD * 1.1, q - AHEAD * 1.1, p - AHEAD * 1.1], out, AHEAD)
            plate(hull, f, f.outline, [(0, -0.6, 0), (0, 0.12, 0.6), (0.1, 0.22, 0.9)], ACCENT, tone=tone(rng))
            if middle[1] > -10:
                slit(hull, f, 0.0, 0, float(np.linalg.norm(d)) - 0.8, 0.22, across=True, high=0.1, frame=0.12, over=0.22, code=RUBBER)
    return body


def _along(face):
    """The same patch with rows that run along the ship."""
    return Face([face.spot(a, b)[:3, 3] for a, b in face.outline], face.normal, UP)


def flank(geo):
    """Cargo door as large as a house front, steps, handrails, the name of the ship."""
    f = Face([(12.8, 7.0, 6.8), (12.8, 7.0, 29.4), (12.8, -9.5, 29.4), (12.8, -9.5, 6.8)], (1, 0, 0), UP)
    plate(geo, f, f.outline, [(0, -1, 0), (0, -0.3, 0)], MACHINERY)
    tray(geo, f, rect(-7.7, 7.7, -10.9, 10.9), 0.5, 0.7, 0.55, SECONDARY, RUBBER, base=-0.6)
    for i in range(4):
        b = -7.6 + i * 5.07
        plate(geo, f, rect(-6.8, 6.8, b - 2.42, b + 2.42), [(0, -0.2, 0), (0, 0.18, 0.6), (0.12, 0.3, 0.9)], ACCENT if i in (0,) else PRIMARY, tone=tone(rng))
        for a in (-4.4, 0, 4.4):
            slab(geo, (4.0, 0.3, 0.42), f.spot(a, b, 0.42), SECONDARY)
    lamps(geo, f, rng, [(8.0, b) for b in np.arange(-9, 9.1, 3)], (1.2, 0.36), 1.0, (0.5, 0.8), lift=0.3)
    # Forward of it: name and number on smooth plates
    g = Face([(12.62, 6, 31), (12.55, 6, 36.4), (12.55, -6, 36.4), (12.62, -6, 31)], (1, 0, 0), UP)
    decal(geo, g, 0.5, 0, 3.6, 3.6, "02", DECAL_ACCENT, lift=0.42)
    h = Face([(12.7, 6, -22), (12.75, 6, 3), (12.75, -8, 3), (12.7, -8, -22)], (1, 0, 0), UP)
    decal(geo, h, -5.0, 6.0, 9.0, 4.5, "name", DECAL_DARK, lift=0.42)
    decal(geo, h, -5.2, -6.0, 5.0, 2.5, "rescue", DECAL_ACCENT, lift=0.42)
    for z in np.arange(-34, 3, 4.6):  # rungs and fenders
        lump(geo, h, 5.8, h.flat((12.7, 0, z))[1], (0.5, 1.6), 0.7, BARE, 0.08)
    for y, r, code in ((-9.6, 0.42, BARE), (-10.5, 0.3, ACCENT)):
        duct(geo, [(12.9, y, 30), (12.9, y, -30), (11.6, y + 0.8, -40)], r, 6, code)


def wheelhouse():
    house = Body([[(x, y, z) for x, y in ((w - 2, t), (w, t - 2), (w, 8.8), (-w, 8.8), (-w, t - 2), (-w + 2, t))] for z, w, t in ((19, 7.0, 13.4), (22, 8.0, 15.2), (35.5, 8.0, 15.2), (40.6, 6.8, 11.6))])
    house.core(hull, 0.25)
    for i in range(3):
        for k in (0, 1, 3, 4, 5):
            f = house.face(i, k, AHEAD)
            armour(hull, f, rng, (5, 4.4), codes=WHITE, height=(0.12, 0.28), gap=0.06, bevel=0.06, base=-0.4)
    for i, k, count in ((2, 5, 6), (1, 1, 5), (1, 3, 5)):  # windows all round
        f = _along(house.face(i, k, AHEAD)) if i == 1 else house.face(i, k, UP)
        low, high = np.min(f.outline, 0), np.max(f.outline, 0)
        a = 0.4 if i == 1 else -0.3
        for q in range(count):
            b0, b1 = (low[1] * 0.8 + (high[1] - low[1]) * 0.8 * (q + d) / count for d in (0.07, 0.93))
            tray(hull, f, rect(a - 0.95, a + 0.95, b0, b1), 0.5, 0.18, 0.2, SECONDARY, LAMP, float(rng.uniform(0.3, 0.7)))
    lump(hull, Face([(6.8, 15.2, 21), (-6.8, 15.2, 21), (-6.8, 15.2, 37), (6.8, 15.2, 37)], UP, AHEAD), 0.4, 0, (15.6, 12.4), 0.7, SECONDARY, 0.2)
    dish(hull, (3.0, 18.2, 24.5), (0.3, 0.5, 0.8), 2.0)
    mast(hull, (-3.0, 15.8, 25), 6.0, 0.16, 3)
    for s in (1, -1):
        lathe(hull, [(0, 0.35), (0.5, 0.35), (0.8, 0)], look((s * 5.4, 15.9, 35.4), UP, AHEAD), 8, codes=[SECONDARY, SIGNAL], emit=[0, 0.8, 1], cap=(False, False))
        # Search lights at the brow
        lathe(hull, [(-0.9, 0.5), (0.2, 0.85), (0.5, 0.8), (0.4, 0.66)], look((s * 8.6, 11.0, 38.0), (s * 0.12, -0.12, 1)), 12, SECONDARY, wear=[0, 0.6, 1, 0], cap=(True, False))
        lathe(hull, [(0.2, 0.68), (0.42, 0.62), (0.5, 0)], look((s * 8.6, 11.0, 38.0), (s * 0.12, -0.12, 1)), 12, LAMP, emit=[0.7, 0.8, 1], cap=(False, False))


def bow():
    """The bow is a door: cheeks at both sides, a lit hold behind it."""
    foot = -11.6

    def cheek(geo):
        side = Body([[(x, y, z) for y, z in ((9.4, 36.5), (9.0, 41.4), (4.0, 45.6), (-9.0, 41.0), (-12.0, 37.6), (-12.0, 36.5))] for x in (8.6, 12.4)])
        side.core(geo, 0.15)
        f = side.end(True, UP)
        armour(geo, f, rng, (6, 5), codes=WHITE, height=(0.12, 0.3), gap=0.07, bevel=0.07, base=-0.4)
        for i in range(5):
            f = side.face(0, i, UP)
            low, high = np.min(f.outline, 0), np.max(f.outline, 0)
            lump(geo, f, 0, 0, (high[0] - low[0] - 0.2, high[1] - low[1] - 0.2), 0.2, ACCENT if i in (1, 2) else SECONDARY, 0.08, tone(rng))
        for z, y in ((43.6, 6.0), (43.0, -3.0)):
            slit(geo, Face([(12.6, y - 1, z - 1), (12.6, y - 1, z + 1), (12.6, y + 1, z + 1), (12.6, y + 1, z - 1)], (1, 0, 0), UP), 0, 0, 3.0, 0.3, high=0.2, frame=0.15, over=0.25, code=RUBBER)
        # Rams that lower the ramp
        lathe(geo, [(0, 0.5), (0.2, 0.7), (6.5, 0.7), (6.6, 0.42), (11.5, 0.42)], look((8.0, 6.2, 37.6), vec(0, -14.6, 1.2), (1, 0, 0)), 8, codes=[SECONDARY, SECONDARY, ACCENT, BARE], wear=[0, 0.6, 0.6, 0, 0])

    both(cheek)
    # Hold: a floor, a lit ceiling and the inner gate, seen when the ramp is down
    for ps, n in (([(-8.6, foot + 0.8, 40.4), (8.6, foot + 0.8, 40.4), (8.6, foot + 0.8, 37), (-8.6, foot + 0.8, 37)], UP), ([(-8.6, 6.4, 43), (8.6, 6.4, 43), (8.6, 6.4, 37), (-8.6, 6.4, 37)], DOWN)):
        f = Face(ps, n, AHEAD)
        plate(hull, f, f.outline, [(0, -0.4, 0), (0, 0, 0.3)], SECONDARY)
        if n is DOWN:
            lamps(hull, f, rng, [(a, b) for a in (-1.4, 1.4) for b in (-6, -2, 2, 6)], (2.6, 0.6), 1, (0.7, 1), lift=0.1)
    gate = Face([(-8.6, foot + 0.8, 37.5), (8.6, foot + 0.8, 37.5), (8.6, 6.4, 37.5), (-8.6, 6.4, 37.5)], AHEAD, UP)
    tray(hull, gate, gate.shrunk(0.2), 0.5, 1.2, 0.3, ACCENT, SECONDARY)
    for b in (-5.2, -1.75, 1.75, 5.2):
        lump(hull, gate, -0.6, b, (13.5, 3.2), 0.5, PRIMARY, 0.12, tone(rng))
    for b in (-7.2, 7.2):
        slit(hull, gate, 0, b, 13, 0.35, high=0.2, frame=0.15, over=0.4, code=RUBBER)
    lamps(hull, gate, rng, [(7.2, b) for b in (-5, -2.5, 0, 2.5, 5)], (1.4, 0.7), 1, (0.7, 1), lift=0.3)

    brow = Body([[(x, y, z) for y, z in ((9.6, 36.5), (9.4, 41.6), (7.4, 44.0), (6.4, 43.0), (6.4, 36.5))] for x in (-8.7, 8.7)])
    brow.core(hull, 0.1)
    lump(hull, brow.face(0, 1, UP), 0, 0, (2.6, 16.6), 0.25, ACCENT, 0.1)
    armour(hull, brow.face(0, 0, AHEAD), rng, (5, 5), codes=WHITE, height=(0.1, 0.25), gap=0.07, bevel=0.07)

    ramp = model.part("ramp")
    leaf = Body([[(x, y, z) for y, z in ((6.8, 45.0), (foot, 40.6), (foot, 39.4), (6.8, 43.6))] for x in (-8.3, 8.3)])
    leaf.core(ramp, 0.05, SECONDARY)
    face = leaf.face(0, 0, UP)
    for i, a in enumerate((-7.2, -2.4, 2.4, 7.2)):
        plate(ramp, face, rect(a - 2.25, a + 2.25, -8.0, 8.0), [(0, -0.3, 0), (0, 0.22, 0.6), (0.14, 0.36, 0.9)], PRIMARY if i % 3 else ACCENT, tone=tone(rng))
    for b in (-6.4, -2.1, 2.1, 6.4):
        slab(ramp, (0.7, 0.9, 18.0), face.spot(0, b, 0.5), SECONDARY)
    decal(ramp, face, 6.9, 0, 12.0, 3.2, "chevrons", DECAL_DARK, lift=0.40)
    decal(ramp, face, 0.1, 0, 3.2, 3.2, "emblem", DECAL_ACCENT, lift=0.40)
    decal(ramp, face, -7.2, 0, 11.0, 2.8, "hazard", DECAL_DARK, lift=0.40)
    inner = leaf.face(0, 2, UP)
    louvres(ramp, inner, (-8.5, 8.5, -7.4, 7.4), 9, 0.3, 0.3, BARE)
    lathe(ramp, [(-8.2, 0.5), (-8.0, 0.75), (8.0, 0.75), (8.2, 0.5)], look((0, foot + 0.1, 39.9), (1, 0, 0), UP), 10, BARE, wear=[0.6, 0.5, 0.5, 0.6])
    model.pivot("ramp", (0, foot + 0.1, 39.9))


def wing(geo):
    """Stub wing with fuel in it, legs folded into its underside, an engine at the tip."""
    body = Body([[(x, y, z) for y, z in ((0.6 - d, f - 3), (-3.0, f), (-6.6 + d, f - 3), (-7.4 + d, b + 5), (-4.0, b), (0.2 - d, b + 5))] for x, f, b, d in ((11.5, 10.5, -27, -0.9), (19, 8.0, -25.5, 0.2), (23.5, 6.4, -24, 0.6))])
    body.core(geo, 0.2)
    for i in range(2):
        for k in range(6):
            f = body.face(i, k, AHEAD)
            under = k in (1, 2, 3)
            armour(geo, f, rng, (5.8, 5), codes=DARK if under else WHITE, height=(0.12, 0.28), gap=0.07, bevel=0.07, base=-0.4, merge=0.2)
    top = body.face(0, 5, AHEAD)
    decal(geo, top, 3.0, 0, 5.4, 5.4, "02", DECAL_DARK, lift=0.36)
    decal(geo, top, 12.0, 0, 5.6, 1.6, "hazard", DECAL_ACCENT, lift=0.36)
    tray(geo, top, rect(-13, -5, -2.6, 2.6), 0.5, 0.35, 0.35, SECONDARY, RUBBER)
    louvres(geo, top, (-12.5, -5.5, -2.1, 2.1), 6, 0.6, 0.4, BARE, 30)
    # Landing leg folded under the wing
    leg = body.face(0, 2, AHEAD)
    tray(geo, leg, rect(-9, 9, -2.4, 2.4), 0.4, 0.4, 0.8, SECONDARY, MACHINERY)
    slab(geo, (1.1, 1.0, 13), leg.spot(0, 0, 0.2), BARE)
    lump(geo, leg, -6.4, 0, (4.0, 3.6), 0.9, SECONDARY, 0.2)

    # Engine pod
    m = matrix(vec(26, -3.4, -8), vec(1, 0, 0), UP, AHEAD)
    lathe(geo, [(-14.4, 4.0), (-14, 4.7), (6, 4.9), (13, 4.2), (16.4, 3.2)], m, 20, MACHINERY, cap=(True, True), tone=0.4)
    for i, (z0, r0, z1, r1, code) in enumerate(((-15.6, 4.7, -8.6, 5.25, SECONDARY), (-8.2, 5.3, -0.4, 5.4, PRIMARY), (0.0, 5.4, 7.4, 5.2, PRIMARY), (7.8, 5.15, 14.6, 3.9, ACCENT))):
        n = 8
        for k in range(n):
            t0, t1 = (2 * math.pi * (k + d) / n for d in (0.02, 0.98))
            tm = (t0 + t1) / 2
            ps = [(m @ np.array([math.cos(t) * r, math.sin(t) * r, z, 1]))[:3] for t, r, z in ((t0, r0, z0), (tm, r0 * 1.0, z0), (t1, r0, z0), (t1, r1, z1), (tm, r1, z1), (t0, r1, z1))]
            # Two facets per plate keep the pod round
            for q in ((ps[0], ps[1], ps[4], ps[5]), (ps[1], ps[2], ps[3], ps[4])):
                f = Face(list(q), sum(q) / 4 - m[:3, 3] - AHEAD * ((z0 + z1) / 2), AHEAD)
                plate(geo, f, f.outline, [(0, -0.4, 0), (0, 0.1, 0.5), (0.07, 0.18, 0.8)], code if (k + i) % 5 else SECONDARY, tone=0.35 + 0.3 * ((k * 7 + i * 3) % 5) / 5)
    lathe(geo, [(-8.7, 5.2), (-8.7, 5.62), (-8.1, 5.62), (-8.1, 5.2)], m, 24, codes=[RUBBER, STRIP, RUBBER], emit=[0, 0.9, 0.9, 0], cap=(False, False))
    lathe(geo, [(-15.4, 4.4), (-16.2, 4.9), (-18.8, 5.1), (-19.2, 4.8), (-18.6, 4.4), (-15.2, 3.4), (-14.8, 3.0)], m, 24, codes=[SECONDARY, HOT, BARE, BARE, HOT, HOT], wear=[0, 0.6, 1, 1, 1, 0, 0], cap=(False, False), tone=0.7)
    lathe(geo, [(-14.6, 3.5), (-15.9, 3.5), (-15.5, 1.7), (-15.4, 0)], m, 20, codes=[HIDDEN, ENGINE, ENGINE], emit=[0.35, 0.4, 0.8, 1], cap=(False, False))
    lathe(geo, [(15.2, 3.6), (16.4, 3.4), (16.9, 2.9), (16.9, 2.3), (15.6, 2.0), (15.6, 0)], m, 20, codes=[SECONDARY, BARE, BARE, RUBBER, LENS], wear=[0, 0.8, 1, 1, 0, 0], cap=(False, False))
    for k in range(5):
        t = 2 * math.pi * k / 5
        slab(geo, (0.25, 2.2, 0.9), m @ matrix(vec(math.cos(t) * 1.4, math.sin(t) * 1.4, 16.2), vec(-math.sin(t), math.cos(t), 0), vec(math.cos(t), math.sin(t), 0), AHEAD), BARE)
    for y in (1, -1):  # bracing struts between wing and pod, thruster block outside
        pipe(geo, [(20, -3.4 + y * 3.0, 4), (23.8, -3.4 + y * 3.8, 5)], 0.45, 6, BARE)
    box_at = m @ move(4.9, 0, 3.6)
    for y in (1.0, -1.0):
        lathe(geo, [(0, 0.35), (0.9, 0.7), (0.9, 0.55), (0.3, 0.3)], look((box_at @ np.array([0.4, y, 0, 1]))[:3], (1, y * 0.4, 0)), 8, HOT, cap=(True, True))


def back_and_belly():
    # Roof: radiators on both sides of a gangway, a docking hatch
    roof = Face([(8, 11.7, -38), (-8, 11.7, -38), (-8, 11.8, 18), (8, 11.8, 18)], UP, AHEAD)
    for s in (1, -1):
        for a in (-17, -7, 3):
            tray(hull, roof, rect(a - 4.4, a + 4.4, s * 4.4 - 2.6, s * 4.4 + 2.6), 0.75, 0.3, 0.3, SECONDARY, LENS)
            for q in (-2.2, 0, 2.2):
                slab(hull, (5.0, 0.16, 0.16), roof.spot(a + q, s * 4.4, 0.62), BARE)
    lump(hull, roof, -7, 0, (34, 1.5), 0.55, SECONDARY, 0.1)
    lamps(hull, roof, rng, [(a, 0) for a in np.arange(-22, 9, 3.6)], (0.4, 0.4), 1, (0.7, 1), lift=0.62)
    lathe(hull, [(0, 3.2), (1.6, 3.0), (1.9, 2.7), (1.9, 2.0), (1.4, 1.8), (1.4, 0)], look((0, 11.8, 12), UP, AHEAD), 18, codes=[SECONDARY, ACCENT, BARE, RUBBER, BARE], wear=[0, 0.8, 1, 1, 0, 0], cap=(False, False))
    greebles(hull, roof, rng, 9, (1.2, 3.4), (0.4, 1.5), rect(-27.5, -22.5, -6, 6), codes=(SECONDARY, PRIMARY, BARE, ACCENT))
    # Belly: two rows of feet, tanks between them
    under = Face([(8, -12.2, -30), (-8, -12.2, -30), (-8, -12.4, 32), (8, -12.4, 32)], DOWN, AHEAD)
    for s in (1, -1):
        for a in (-22, 20):
            tray(hull, under, rect(a - 5, a + 5, s * 5.4 - 2.2, s * 5.4 + 2.2), 0.5, 0.4, 0.9, SECONDARY, MACHINERY)
            lump(hull, under, a, s * 5.4, (6.4, 3.0), 0.7, ACCENT, 0.2)
    for x, y in ((0, 0), (3.6, 0.4), (-3.6, 0.4)):
        m = look((x, -12.6 + y, 0), AHEAD, UP)
        lathe(hull, [(-13, 0.5), (-12, 1.5), (12, 1.5), (13, 0.5)], m, 10, FOIL if x == 0 else PRIMARY, wear=[0.4, 0.3, 0.3, 0.4])
    # Stern: thrusters, a door, lamps
    aft = Face([(7.5, 7.4, -45), (-7.5, 7.4, -45), (-7.5, -7.4, -45), (7.5, -7.4, -45)], -AHEAD, UP)
    armour(hull, aft, rng, (5, 5), codes=DARK, height=(0.12, 0.3), gap=0.07, bevel=0.07, base=-0.4)
    for s in (1, -1):
        for y in (3.4, -3.6):
            m = look((s * 4.4, y, -45), -AHEAD, UP)
            lathe(hull, [(0, 1.4), (0.6, 1.9), (2.2, 2.3), (2.4, 2.1), (2.2, 1.9), (0.7, 1.2)], m, 16, codes=[SECONDARY, HOT, BARE, BARE, HOT], wear=[0, 0.6, 1, 1, 0.6, 0], cap=(False, False))
            lathe(hull, [(0.2, 1.5), (0.9, 1.5), (0.8, 0.8), (0.85, 0)], m, 14, codes=[HIDDEN, ENGINE, ENGINE], emit=[0.2, 0.25, 0.5, 0.8], cap=(False, False))
        fin_ = Body([[(s * (9.6 + 0.35 * y) + w, 9 + y, z) for y, z in ((-1, -22), (7.4, -37), (7.4, -44), (-1, -43))] for w in (-0.4, 0.4)])
        fin_.core(hull, 0, PRIMARY)
        f = fin_.end(s > 0, UP)
        lump(hull, f, 2.6, -5 if s > 0 else 5, (2.2, 6), 0.12, ACCENT, 0.05)
        lathe(hull, [(0, 0.35), (0.5, 0.35), (0.8, 0)], look((s * 12.2, 16.5, -41), UP, AHEAD), 8, codes=[SECONDARY, SIGNAL], emit=[0, 0.8, 1], cap=(False, False))


chest()
counted(hull, "chest")
both(flank)
counted(hull, "flanks")
wheelhouse()
counted(hull, "wheelhouse")
bow()
counted(hull, "bow")
both(wing)
counted(hull, "wings")
back_and_belly()
counted(hull, "roof, belly, stern")
for s, side in ((1, "r"), (-1, "l")):
    model.point(f"exhaust_{side}", (s * 26, -3.4, -27), -AHEAD, 3.6)
    model.point(f"smoke_engine_{side}", (s * 26, 2.4, -14), UP, 3)
    model.point(f"beacon_fin_{side}", (s * 12.2, 17.4, -41), UP)
    model.point(f"light_bow_{side}", (s * 8.6, 11, 39), (0, -0.12, 1), 60)
model.point("smoke_hull", (0, 13, -10), UP, 4)
model.finish(ao_distance=5, ao_samples=int(os.environ.get("AO", 64)))
