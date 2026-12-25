"""Builds the machines that stand on the plates of the Citadel Line, chapter 9.

    /Applications/Blender.app/Contents/MacOS/Blender --background --python art/scripts/citadel_guns.py [-- name ...]

`alien_turret`     gun tower: a squat drum, a turning house and two long barrels that cannot look down
`alien_siege_gun`  heavy gun: a cradle, one barrel, a loading coil under two shutters
`alien_projector`  slender mast with a crystal in a cage of rings
`alien_radar`      ribbed, open dish on a mast

The origin of each is its foot, +Y points away from the ground. Volumes: src/gameplay/enemies.
Parts that code turns are listed in docs/models.md.
"""

import math
import os
import sys

import numpy as np

sys.dont_write_bytecode = True
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from citadelkit import (  # noqa: E402
    BLACK, BRONZE, Body, Face, armour, block, bolts, crescent, duct, fin, gem, greebles, hoop, lamps, louvres, lump, octagon, rect, ring_of, sheet, slit, tone,
    tower, tray,
)  # fmt: skip
from forgekit import ram  # noqa: E402
from shipkit import (  # noqa: E402
    BARE, ENGINE, HEART, HIDDEN, HOT, LAMP, LENS, MACHINERY, RUBBER, SHELL, STRIP, Model, lathe, look, matrix, move, pipe, rotate, slab, unit, vec,
)  # fmt: skip

UP = vec(0, 1, 0)
STAND = look((0, 0, 0), (0, 1, 0), (0, 0, 1))  # z axis upwards


def profile_body(outline, x0, x1, shrink=0.0):
    """Body between two copies of a (z, y) outline at x0 and x1; the second one is smaller."""
    p = np.array(outline, float)
    c = p.mean(0)
    small = c + (p - c) * (1 - shrink)
    return Body([[(x0, y, z) for z, y in p], [(x1, y, z) for z, y in small]])


# --- gun tower ------------------------------------------------------------------------------


def turret():
    model = Model("alien_turret")
    rng = np.random.default_rng(91)
    hull, house, guns = (model.part(n) for n in ("hull", "house", "barrels"))

    # A drum with battered walls between six buttresses
    drum = tower([(-0.6, ring_of(7.0, 12, 15)), (1.0, ring_of(6.9, 12, 15)), (6.4, ring_of(5.7, 12, 15)), (8.2, ring_of(6.6, 12, 15)), (9.0, ring_of(6.6, 12, 15))])
    drum.core(hull, 0.25)
    for k in range(12):
        face = drum.face(1, k)
        if k % 2 == 0:
            armour(hull, face, rng, (2.6, 4), height=(0.12, 0.3), gap=0.07, bevel=0.07)
            slit(hull, face, 0.35, 0, 3.0, 0.42, frame=0.24, high=0.22, over=0.3)
            lump(hull, drum.face(0, k), 0.05, 0, (1.3, 3.2), 0.25, BLACK, 0.1, tone(rng))
            bolts(hull, drum.face(0, k), [(0.05, -1.2), (0.05, 1.2)], 0.16, 0.16, lift=0.25)
            for b in (-1.35, 1.35):
                lamps(hull, face, rng, [(a, b * (1 - 0.03 * a)) for a in (-1.9, -1.3, 1.4)], (0.2, 0.3), 0.75, lift=0.36)
        crown = drum.face(3, k)
        lump(hull, crown, 0.0, 0, (1.9, 2.75), 0.55, BLACK, 0.14, tone(rng))
        lump(hull, crown, 0.98, 0, (0.5, 2.4), 0.72, BRONZE, 0.12, tone(rng, 0.6, 0.1))
        lump(hull, drum.face(2, k), 0, 0, (1.5, 2.3), 0.16, BRONZE if k % 2 else BLACK, 0.06, tone(rng))
    for k in range(6):
        t = math.radians(k * 60)
        out, side = vec(math.sin(t), 0, math.cos(t)), vec(math.cos(t), 0, -math.sin(t))
        wall = Body([[out * r + side * w * s + UP * y for r, y in ((5.0, -0.6), (8.6, -0.6), (8.3, 1.4), (6.7, 6.9), (5.0, 7.2))] for s, w in ((-1, 0.95), (1, 0.95))])
        wall.core(hull, 0.05, BLACK)
        for i in (1, 2, 3):
            face = wall.face(0, i, UP)
            lump(hull, face, 0, 0, (np.ptp([p[0] for p in face.outline]) - 0.25, 1.35), 0.2, BRONZE if i == 2 else BLACK, 0.08, tone(rng, 0.6, 0.1))
        # Feed pipes climb the drum beside every buttress
        for q, r in ((1.35, 0.2), (1.8, 0.13)):
            pipe(hull, [out * 7.0 + side * q + UP * 0.6, out * 6.5 + side * q + UP * 3.4, out * 5.95 + side * q + UP * 6.6], r, 6, BARE if q < 1.5 else BRONZE)
        foot = out * 8.5
        lathe(hull, [(-0.5, 0.75), (0.45, 0.75), (0.6, 0.6)], look(foot * (1, 0, 1), UP, out), 8, BLACK, wear=[0, 0.8, 1], cap=(False, True))
    lathe(hull, [(8.8, 5.9), (9.15, 5.8), (9.25, 5.4), (9.25, 0)], STAND, 24, codes=[BRONZE, BRONZE, MACHINERY], wear=[0, 1, 1, 0], cap=(False, False))
    lathe(hull, [(9.0, 5.95), (9.05, 6.25), (9.3, 6.25), (9.35, 5.95)], STAND, 24, codes=[RUBBER, STRIP, RUBBER], emit=[0, 0.8, 0.8, 0], cap=(False, False))

    # The house: two cheeks and a spine, open towards the top between them, so that the barrels
    # can rise to the zenith, and closed by a chin below, so that they cannot sink
    lathe(house, [(9.3, 5.2), (9.45, 5.5), (9.9, 5.5), (10.05, 5.2), (10.05, 0)], STAND, 24, codes=[BRONZE, BLACK, BRONZE, MACHINERY], wear=[0, 1, 1, 1, 0], cap=(True, False))
    cheek = [(-4.6, 9.8), (4.3, 9.8), (6.3, 11.3), (4.8, 14.0), (0.6, 15.8), (-4.6, 14.9)]
    for s in (1, -1):
        plateau = profile_body(cheek, s * 3.95, s * 5.6, 0.10)
        plateau.core(house, 0.12)
        side = plateau.end(True, UP)
        armour(house, side, rng, (2.6, 3.2), height=(0.18, 0.4), gap=0.07, bevel=0.09)
        slit(house, side, 0.25, 0.0, 3.8, 0.34, across=True, frame=0.2, high=0.2, over=0.4)
        greebles(house, side, rng, 5, (0.4, 1.3), (0.5, 0.7), rect(-2.4, -0.6, -3.0, 3.4), codes=(BLACK, BLACK, BRONZE))
        for k in range(6):
            face = plateau.face(0, k)
            size = np.ptp([p[0] for p in face.outline]), np.ptp([p[1] for p in face.outline])
            lump(house, face, 0, 0, (max(size[0] - 0.2, 0.3), max(size[1] - 0.2, 0.3)), 0.12, BLACK, 0.07, tone(rng))
            if k == 3:  # seen from above, three lines show where it is looking
                slit(house, face, 0, 0, 3.0, 0.22, high=0.14, over=0.12, frame=0.14) if size[0] > size[1] else slit(house, face, 0, 0, 3.0, 0.22, across=True, high=0.14, over=0.12, frame=0.14)
        plateau.band(house, [("around", 1, k) for k in range(6)], 0.34, 0.2, rng=rng)
        plateau.band(house, [("around", 0, k) for k in (1, 2, 3, 4)], 0.3, 0.16, rng=rng)
        # Sickles at the back, the mark of all their works
        fin(house, [(z * 1.0, x) for z, x in crescent(8.4, 2.6, 1.3)], 0.5, matrix(vec(s * 4.7, 14.4, -4.6), vec(0, 0.80, -0.6), vec(1, 0, 0), vec(0, 0.6, 0.80)), BRONZE, 0.12, shade=0.6)
    spine = profile_body([(-4.6, 9.8), (5.0, 9.8), (6.9, 11.0), (5.4, 13.9), (1.2, 16.2), (-3.2, 17.0), (-5.2, 14.6)], -1.35, 1.35)
    spine.core(house, 0.1)
    for k in range(1, 6):
        face = spine.face(0, k)
        size = np.ptp([p[0] for p in face.outline])
        lump(house, face, 0, 0, (size - 0.2, 2.3), 0.22, BLACK if k != 3 else SHELL, 0.1, tone(rng))
    ridge = spine.face(0, 4)
    slit(house, ridge, 0, 0, 3.4, 0.4, across=np.ptp([p[1] for p in ridge.outline]) > 2.8, high=0.18, over=0.22, frame=0.2)
    for s in (0, 1):
        spine.band(house, [("around", s, k) for k in range(1, 6)], 0.32, 0.26, rng=rng)
    eye = spine.face(0, 2)
    slit(house, eye, 0.1, 0, 1.9, 0.5, frame=0.24, high=0.2, over=0.22)
    lathe(house, [(0, 0.5), (1.8, 0.35), (1.9, 0.12), (4.2, 0.05)], look((0, 16.6, -2.6), UP, (0, 0, 1)), 6, BARE)
    # Bustle with coolers and drums of ammunition
    back = block(octagon(4.9, 1.9, 0.7, cz=-5.7), octagon(4.3, 1.4, 0.6, cz=-5.3), 9.9, 14.2)
    back.core(house, 0.15)
    for k in (2, 3, 4):
        armour(house, back.face(0, k), rng, (2.2, 2.6), height=(0.12, 0.25), gap=0.07, bevel=0.07)
    tail = back.face(0, 3)
    tray(house, tail, rect(-1.6, 1.5, -3.0, 3.0), 0.45, 0.3, 0.4, BRONZE, RUBBER)
    louvres(house, tail, (-1.25, 1.15, -2.65, 2.65), 6, 0.12, 0.5, BARE, 35)
    back.band(house, back.hoop(1), 0.28, 0.16, rng=rng)
    for s in (1, -1):
        lathe(house, [(-1.9, 1.0), (-1.75, 1.25), (-1.6, 1.25), (1.6, 1.25), (1.75, 1.25), (1.9, 1.0)], look((s * 4.9, 11.6, -5.0), (0, 1, 0.1), (0, 0, 1)), 12, BLACK, wear=[1, 1, 0, 0, 1, 1])
        lathe(house, [(-0.35, 1.33), (0.35, 1.33)], look((s * 4.9, 11.6, -5.0), (0, 1, 0.1), (0, 0, 1)), 12, BRONZE, wear=[1, 1])

    # Barrels, level; they turn about (0, 11, 0)
    lathe(guns, [(-3.85, 1.5), (-3.8, 2.1), (3.8, 2.1), (3.85, 1.5)], look((0, 11, 0), (1, 0, 0)), 16, BLACK, wear=[0, 0, 0, 0])
    for s in (1, -1):
        x = s * 2.65
        for q in (-1.05, 1.05):
            lathe(guns, [(-0.18, 2.1), (-0.15, 2.3), (0.15, 2.3), (0.18, 2.1)], look((x + q, 11, 0), (1, 0, 0)), 16, BRONZE, wear=[0, 1, 1, 0], cap=(False, False))
        sleeve = Body([[(x + px * k, 11 + py * k, z) for px, py in ((0.62, 1.12), (1.05, 0.62), (1.05, -0.62), (0.62, -1.05), (-0.62, -1.05), (-1.05, -0.62), (-1.05, 0.62), (-0.62, 1.12))] for z, k in ((-1.5, 0.95), (6.2, 1.0), (7.6, 0.72))])
        sleeve.core(guns, 0, BLACK)
        for k in (7, 0, 6):
            face = sleeve.face(0, k, (0, 0, 1))
            lump(guns, face, 2.6, 0, (3.0, 0.8 if k else 0.5), 0.16, BRONZE if k == 7 else BLACK, 0.06, tone(rng))
        for side in (1, 5):
            face = sleeve.face(0, side, (0, 0, 1))
            slit(guns, face, 2.7, 0, 1.9, 0.22, frame=0.16, high=0.16)
        bore = look((x, 11, 0), (0, 0, 1))
        section, codes, wear = [(7.2, 0.78)], [], [0]
        for i in range(3):
            z = 7.7 + i * 1.75
            section += [(z, 0.78 - i * 0.04), (z + 0.05, 0.98 - i * 0.04), (z + 0.5, 0.98 - i * 0.04), (z + 0.55, 0.74 - i * 0.04)]
            codes += [BLACK, BRONZE, BRONZE, BRONZE]
            wear += [0.3, 1, 1, 0.3]
        section += [(12.7, 0.66), (12.75, 0.92), (12.85, 0.98), (13.0, 0.98), (14.55, 1.06), (14.7, 1.06), (14.85, 0.96), (14.85, 0.62), (13.4, 0.5)]
        codes += [BLACK, BLACK, BLACK, BLACK, BLACK, BLACK, BARE, HOT, RUBBER]
        wear += [0, 0.5, 1, 0, 0, 1, 1, 0.3, 0]
        lathe(guns, section, bore, 12, codes=codes, wear=wear, cap=(False, True))
        lathe(guns, [(13.2, 0.55), (13.7, 0.5), (13.9, 0.0)], bore, 10, codes=[HIDDEN, ENGINE], emit=[0.3, 0.35, 0.8], cap=(False, False))
        for y in (1, -1):  # gas ports of the muzzle
            slab(guns, (0.5, 0.2, 1.1), bore @ move(0, y * 1.0, 13.7), RUBBER)
        # Recoil cylinder over the barrel
        lathe(guns, [(2.0, 0.3), (2.1, 0.42), (7.4, 0.42), (7.5, 0.24), (10.0, 0.24)], bore @ move(0, 1.35, 0), 8, codes=[BRONZE, BLACK, BRONZE, BARE], wear=[1, 1, 1, 0, 0])
        model.point(f"muzzle_{'r' if s > 0 else 'l'}", (x, 11, 15.0))
    for z in (4.2, 8.6):
        slab(guns, (5.0, 0.5, 0.7), move(0, 11.0, z), BLACK)
    for name in ("house", "barrels"):
        model.pivot(name, (0, 11, 0))
    model.point("smoke_hull", (0, 14, -2), UP, 2)
    finish(model, 3.0)


# --- siege gun ------------------------------------------------------------------------------


def siege_gun():
    model = Model("alien_siege_gun")
    rng = np.random.default_rng(65)
    hull, barrel, coil = (model.part(n) for n in ("hull", "barrel", "breech"))

    # Turntable on a star of feet
    base = tower([(-0.6, ring_of(11.4, 16)), (1.4, ring_of(11.2, 16)), (2.6, ring_of(9.8, 16)), (5.2, ring_of(9.2, 16))])
    base.core(hull, 0.2)
    for k in range(16):
        lump(hull, base.face(0, k), 0, 0, (1.6, 3.7), 0.3, BLACK, 0.12, tone(rng))
        lump(hull, base.face(2, k), 0.1, 0, (1.9, 3.1), 0.25, BLACK if k % 4 else BRONZE, 0.1, tone(rng))
        if k % 2:
            slit(hull, base.face(2, k), 0.1, 0, 0.3, 1.9, high=0.16, over=0.25, frame=0.18)
    base.band(hull, base.hoop(1), 0.5, 0.22, rng=rng)
    for k in range(4):
        t = math.radians(45 + k * 90)
        out, side = vec(math.sin(t), 0, math.cos(t)), vec(math.cos(t), 0, -math.sin(t))
        claw = Body([[out * r + side * w * s + UP * y for r, y, w in ((8.5, -0.6, 2.1), (14.6, -0.6, 1.3), (15.2, 1.0, 1.1), (12.4, 3.4, 1.7), (8.5, 5.0, 2.2))] for s in (-1, 1)])
        claw.core(hull, 0.1, BLACK)
        for i in (2, 3):
            face = claw.face(0, i, UP)
            size = np.ptp([p[0] for p in face.outline])
            lump(hull, face, 0, 0, (size - 0.4, 2.2), 0.25, (BLACK, BRONZE)[i - 2], 0.12, tone(rng, 0.6, 0.1))
        bolts(hull, claw.face(0, 3, UP), [(1.4, 0)], 0.5, 0.6)
    lathe(hull, [(5.0, 8.8), (5.3, 9.0), (6.4, 9.0), (6.6, 8.6), (6.6, 0)], STAND, 28, codes=[BRONZE, BLACK, BRONZE, MACHINERY], wear=[0, 0.6, 0.6, 0.6, 0], cap=(False, False))

    # Two cheeks carry the trunnions
    cheek = [(-13.5, 6.4), (9.5, 6.4), (10.6, 9.4), (5.4, 21.4), (1.8, 24.0), (-3.0, 24.0), (-6.6, 20.4), (-14.8, 9.8)]
    for s in (1, -1):
        wall = profile_body(cheek, s * 5.3, s * 8.7, 0.08)
        wall.core(hull, 0.2)
        side = wall.end(True, UP)
        armour(hull, side, rng, (4.2, 5.2), height=(0.25, 0.6), gap=0.1, bevel=0.14)
        for k in range(1, 8):
            face = wall.face(0, k)
            low, high = np.min(face.outline, 0), np.max(face.outline, 0)
            for b in ((low[1] + high[1]) / 2,):
                lump(hull, face, 0, b, (high[0] - low[0] - 0.3, high[1] - low[1] - 0.3), 0.2, BLACK, 0.1, tone(rng))
        wall.band(hull, [("around", 1, k) for k in range(8)], 0.55, 0.3, rng=rng)
        wall.band(hull, [("around", 0, k) for k in range(1, 8)], 0.45, 0.24, rng=rng)
        slit(hull, side, -3.6, 0.4 * s, 9.5, 0.55, across=True, frame=0.32, high=0.3, over=0.6)
        lamps(hull, side, rng, [(-5.2, b) for b in np.arange(-9, 9, 1.15)], (0.34, 0.5), 0.6, lift=0.68)
        greebles(hull, side, rng, 7, (0.8, 2.6), (0.8, 1.3), rect(-6.6, -4.4, -8, 8), codes=(BLACK, BLACK, BRONZE))
        # Trunnion: a shield boss with a ring of bolts
        axle = look((s * 8.8, 20.2, 1.0), (s, 0, 0), UP)
        lathe(hull, [(0, 4.1), (1.0, 4.1), (1.3, 3.8), (1.3, 3.1), (0.9, 2.9), (0.9, 2.2), (1.7, 1.9), (2.1, 1.3), (2.1, 0)], axle, 20, codes=[BLACK, BRONZE, BLACK, BLACK, STRIP, BLACK, BRONZE, BRONZE],
              wear=[0, 0.8, 1, 0.6, 0, 0, 1, 1, 0], emit=[0, 0, 0, 0, 0.8, 0.8, 0, 0, 0], cap=(False, False))  # fmt: skip
        for k in range(10):
            t = 2 * math.pi * k / 10
            lathe(hull, [(1.2, 0.26), (1.55, 0.26), (1.65, 0.15)], axle @ move(math.cos(t) * 3.45, math.sin(t) * 3.45, 0), 6, BARE, wear=[0, 1, 1], cap=(False, True))
        # Rams that raise the barrel, feed lines to the coil
        ram(hull, (s * 3.4, 7.0, 7.5), (s * 3.2, 16.0, 11.5), 0.85)
        for q, r in ((0, 0.55), (1.4, 0.4), (2.6, 0.3)):
            duct(hull, [(s * (6.4 - q * 0.5), 7.0, -12.5 - q * 0.6), (s * (6.2 - q * 0.5), 9.6 - q * 0.6, -17.5 - q * 0.9), (s * (4.4 - q * 0.4), 10.8 - q * 0.4, -19.0 - q)], r, 7, (BRONZE, BLACK, BARE)[int(q > 0) + int(q > 2)], collars=1)
        # Sickles over the shoulders
        fin(hull, [(z, x) for z, x in crescent(15, 4.6, 2.2)], 0.8, matrix(vec(s * 7.2, 23.4, -5.4), vec(0, 0.72, -0.69), vec(1, 0, 0), vec(0, 0.69, 0.72)), BRONZE, 0.2, shade=0.6)
    deck = Face([(-5.2, 6.6, -13), (5.2, 6.6, -13), (5.2, 6.6, 9), (-5.2, 6.6, 9)], UP)
    greebles(hull, deck, rng, 9, (1.5, 3.8), (0.6, 1.8), codes=(BLACK, MACHINERY, BRONZE))
    # Cradle under the coil: two hoops on struts
    axis = look((0, 21, -13), (0, 0, 1))
    for z, r in ((8.4, 8.2), (-9.4, 7.4)):
        hoop(hull, axis @ move(0, 0, z), r, 1.3, 1.5, 28, light=0.9)
        for s in (1, -1):
            foot = vec(s * 4.6, 6.6, -13 + z * 0.72)
            head = vec(s * r * 0.62, 21 - r * 0.72, -13 + z)
            strut = look((foot + head) / 2, head - foot, (0, 0, 1))
            slab(hull, (1.4, 1.1, float(np.linalg.norm(head - foot))), strut, BLACK)
            slab(hull, (0.7, 1.4, float(np.linalg.norm(head - foot)) * 0.7), strut, BRONZE)

    # The coil: white fire in the middle of five windings
    rows = [(-8.0, 3.4), (-6.6, 5.6), (-3.4, 6.5), (0, 6.9), (3.4, 6.5), (6.6, 5.6), (8.0, 3.4)]
    lathe(coil, rows, axis, 24, HEART, emit=[0.7, 0.9, 1, 1, 1, 0.9, 0.7], cap=(False, False))
    for z, r in ((-6.6, 6.5), (-3.3, 7.9), (0, 8.4), (3.3, 7.9), (6.6, 6.5)):
        lathe(coil, [(z - 0.75, r - 1.5), (z - 0.8, r - 0.5), (z - 0.5, r), (z + 0.5, r), (z + 0.8, r - 0.5), (z + 0.75, r - 1.5), (z - 0.75, r - 1.5)], axis, 28, codes=[BLACK, BRONZE, BRONZE, BRONZE, BLACK, BLACK],
              wear=[0, 1, 0.6, 0.6, 1, 0, 0], cap=(False, False), tone=0.6)  # fmt: skip
    for k in range(8):
        t = 2 * math.pi * (k + 0.5) / 8
        c, d = math.cos(t), math.sin(t)
        slab(coil, (0.5, 1.0, 14.6), matrix(vec(c * 7.6, 21 + d * 7.6, -13), vec(-d, c, 0), vec(c, d, 0), vec(0, 0, 1)), BLACK)
    for z, way in ((8.4, 1), (-8.6, -1)):
        lathe(coil, [(0, 5.0), (0.8, 4.8), (1.1, 4.2), (1.1, 2.6), (0.6, 2.4), (0.6, 0)], look((0, 21, -13 + z), (0, 0, way)), 20, codes=[BLACK, BRONZE, BLACK, RUBBER, STRIP], wear=[0, 0.8, 0.5, 0.8, 0, 0],
              emit=[0, 0, 0, 0, 0.12, 0.3], cap=(False, False))  # fmt: skip

    # Shutters: half a drum each, they roll down under the coil, one inside the other
    for s, name, r in ((1, "shutter_r", 9.9), (-1, "shutter_l", 9.2)):
        geo = model.part(name)
        sectors = 5
        for i in range(sectors):
            t0, t1 = (math.radians(-90 + 180 * (i + d) / sectors) for d in (0.0, 1.0))
            for z0, z1, k0, k1 in ((-8.2, -3.0, 0.86, 1.0), (-3.0, 3.0, 1.0, 1.0), (3.0, 7.6, 1.0, 0.9)):
                ps = [vec(s * math.cos(t) * r * k, 21 + math.sin(t) * r * k, -13 + z) for t, z, k in ((t0, z0, k0), (t0, z1, k1), (t1, z1, k1), (t1, z0, k0))]
                face = Face(ps, vec(s * math.cos((t0 + t1) / 2), math.sin((t0 + t1) / 2), 0), (0, 0, 1))
                code = BRONZE if (z0 == -3.0 and i % 2 == 0) else BLACK
                tray(geo, face, face.shrunk(0.05), 0.0, 0.45, 0.12, code, BLACK, base=-0.45, shade=tone(rng))
                if z0 == -3.0 and i % 2:
                    slit(geo, face, 0, 0, 3.0, 0.4, high=0.12, frame=0.22)
        for z in (-8.4, 7.8):
            k = 0.87 if z < 0 else 0.9
            loops = [[vec(s * math.cos(t) * r * k * q, 21 + math.sin(t) * r * k * q, -13 + z) for t in np.linspace(-math.pi / 2, math.pi / 2, 11)] for q in (0.90, 1.02)]
            sheet(geo, loops, 0.5, BRONZE)
        model.pivot(name, (0, 21, -13))

    # Barrel along its own axis, from the trunnions to the muzzle
    foot, tip = vec(0, 19.85, 1.0), vec(0, 23, 40)
    bore = look(foot, tip - foot)
    long = float(np.linalg.norm(tip - foot))
    lathe(barrel, [(-4.4, 2.8), (-4.4, 4.2), (-3.2, 4.6), (3.6, 4.6), (4.6, 4.2)], bore, 16, codes=[BLACK, BRONZE, BLACK, BRONZE], wear=[0, 1, 0.8, 0.8, 1])
    for k in range(5):
        lathe(barrel, [(-2.4 + k * 1.3, 4.5), (-2.4 + k * 1.3, 4.95), (-1.9 + k * 1.3, 4.95), (-1.9 + k * 1.3, 4.5)], bore, 16, BLACK, wear=[0, 1, 1, 0], cap=(False, False))

    def ring(z, r, squash=1.0):
        return [(bore @ np.array([math.cos(t) * r, math.sin(t) * r * squash, z, 1]))[:3] for t in math.pi / 8 + np.arange(8) * math.pi / 4]

    sleeve = Body([ring(4.0, 4.2), ring(17.0, 3.9), ring(18.2, 3.2)])
    sleeve.core(barrel, 0.25)
    for k in range(8):
        face = sleeve.face(0, k, (0, 0, 1))
        for i in range(3):
            if k == 1 and i < 3:
                continue
            lump(barrel, face, -4.25 + i * 4.25, 0, (3.9, 2.75), 0.3, BRONZE if (k in (0, 2) and i == 1) else BLACK, 0.14, tone(rng))
    sleeve.band(barrel, sleeve.hoop(1), 0.5, 0.35, rng=rng)
    top = sleeve.face(0, 1, (0, 0, 1))
    slit(barrel, top, 0, 0, 11.4, 0.6, high=0.3, over=0.3, frame=0.5)
    section, codes, wear = [(17.4, 2.7)], [], [0]
    for i in range(4):
        z = 18.8 + i * 3.7
        section += [(z, 2.65 - i * 0.1), (z + 0.1, 3.25 - i * 0.1), (z + 0.35, 3.35 - i * 0.1), (z + 1.0, 3.35 - i * 0.1), (z + 1.2, 3.2 - i * 0.1), (z + 1.3, 2.6 - i * 0.1)]
        codes += [BLACK, BRONZE, BRONZE, BRONZE, BRONZE, BRONZE]
        wear += [0, 0.8, 1, 1, 0.8, 0]
    section += [(33.2, 2.25), (33.3, 3.0), (33.6, 3.3)]
    codes += [BLACK, BLACK, BLACK]
    wear += [0, 0.6, 1]
    section += [(34.6, 3.3), (34.9, 3.0), (34.9, 1.9), (32.0, 1.6)]
    codes += [BLACK, BLACK, HOT, RUBBER]
    wear += [1, 1, 0.5, 0]
    lathe(barrel, section, bore, 20, codes=codes, wear=wear, cap=(False, True))
    lathe(barrel, [(32.2, 1.7), (33.2, 1.6), (33.8, 0)], bore, 16, codes=[HIDDEN, ENGINE], emit=[0.2, 0.35, 0.8], cap=(False, False))
    for k in range(4):  # jaws that guide the shot
        t = math.radians(45 + 90 * k)
        c, d = math.cos(t), math.sin(t)
        frame = bore @ matrix(vec(c * 2.9, d * 2.9, 0), vec(-d, c, 0), vec(c, d, 0), vec(0, 0, 1))
        jaw = Body([[(-0.85, -0.5, 32.0), (0.85, -0.5, 32.0), (0.65, -0.1, long + 0.4), (-0.65, -0.1, long + 0.4)], [(-0.6, 1.3, 33.0), (0.6, 1.3, 33.0), (0.35, 0.5, long), (-0.35, 0.5, long)]], frame)
        jaw.core(barrel, 0, BLACK)
        lump(barrel, jaw.end(True, (0, 0, 1)), 0, 0, (5.0, 0.6), 0.2, BRONZE, 0.08)
        inner = jaw.end(False, (0, 0, 1))
        slit(barrel, inner, 0.4, 0, 4.6, 0.36, high=0.1, frame=0.14)
    for s in (1, -1):  # recoil brakes along the barrel
        m = bore @ move(s * 4.7, -0.6, 0)
        lathe(barrel, [(-3.4, 0.5), (-3.2, 0.95), (12.6, 0.95), (12.8, 0.7), (13.0, 0.5), (24.4, 0.5)], m, 10, codes=[BRONZE, BLACK, BRONZE, BRONZE, BARE], wear=[1, 1, 1, 1, 0, 0])
        for z in (2, 9):
            lathe(barrel, [(z - 0.4, 1.12), (z + 0.4, 1.12)], m, 10, BRONZE, wear=[1, 1])
        slab(barrel, (2.4, 1.0, 1.2), bore @ move(s * 3.5, -0.6, 24.2), BLACK)
    model.pivot("barrel", (0, 20.2, 1.0))
    model.pivot("breech", (0, 21, -13))
    model.point("muzzle_barrel", (0, 23, 40.4), tip - foot, 3)
    model.point("light_breech", (0, 21, -13), UP, 60)
    model.point("smoke_breech", (0, 28, -14), UP, 4)
    model.point("smoke_hull", (0, 14, 4), UP, 3)
    finish(model, 7.0)


# --- shield projector -----------------------------------------------------------------------


def projector():
    model = Model("alien_projector")
    rng = np.random.default_rng(32)
    hull = model.part("hull")
    base = tower([(-0.6, ring_of(5.6, 12, 15)), (1.0, ring_of(5.4, 12, 15)), (2.0, ring_of(4.0, 12, 15)), (3.4, ring_of(3.7, 12, 15))])
    base.core(hull, 0.15)
    for k in range(12):
        lump(hull, base.face(0, k), 0, 0, (1.2, 2.5), 0.2, BLACK, 0.08, tone(rng))
        lump(hull, base.face(1, k), 0, 0, (1.3, 1.9), 0.12, BLACK if k % 2 else BRONZE, 0.07, tone(rng))
    # Mast: a waisted column with rings of light, and three blades that wind up around it
    lathe(hull, [(3.2, 3.0), (4.4, 2.6), (7.0, 2.05), (7.1, 2.5), (7.7, 2.5), (7.8, 2.0), (8.2, 1.95), (8.3, 2.4), (8.9, 2.4), (9.0, 1.9), (12.6, 1.75), (12.7, 2.6), (13.6, 2.9), (14.6, 2.9), (15.0, 2.4), (15.5, 2.2), (15.7, 1.6), (15.4, 1.3), (15.4, 0)],
          STAND, 18, codes=[BLACK, BLACK, BRONZE, BRONZE, BRONZE, STRIP, BRONZE, BRONZE, BRONZE, BLACK, BRONZE, BLACK, BRONZE, BLACK, BRONZE, BRONZE, BLACK, STRIP],
          wear=[0, 0, 0, 0.6, 0.6, 0, 0, 0.6, 0.6, 0, 0, 0.6, 0.6, 0.4, 0.8, 0.6, 0.6, 0, 0], emit=[0, 0, 0, 0, 0, 0.9, 0.9, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0.5, 1], cap=(False, False), tone=0.55)  # fmt: skip
    for k in range(3):
        t0 = math.radians(120 * k)
        # Blade from the foot to the collar, twisted by a sixth of a turn
        inner, outer = [], []
        for y, r0, r1, turn in ((-0.6, 3.6, 7.9, 0), (1.2, 3.4, 7.4, 1), (4.0, 2.4, 5.2, 6), (8.0, 1.9, 3.9, 20), (12.0, 1.7, 3.6, 38), (15.2, 2.0, 4.4, 52)):
            t = t0 + math.radians(turn)
            d = vec(math.sin(t), 0, math.cos(t))
            inner.append(d * r0 + UP * y)
            outer.append(d * r1 + UP * y)
        sheet(hull, [inner, outer], 0.75, BLACK, tone(rng))
        for p, q in zip(outer, outer[1:]):
            slab(hull, (0.5, 1.05, float(np.linalg.norm(q - p)) + 0.1), look((p + q) / 2, q - p, np.cross(q - p, unit((p + q) * (1, 0, 1)))) @ rotate("z", 90), BRONZE, 0.6)
        for i in range(1, 5):
            p, q = outer[i], outer[i + 1]
            n = unit(np.cross(q - p, inner[i] - p))
            for side in (1, -1):
                f = Face([inner[i] * 0.55 + p * 0.45 + n * side * 0.4, p * 0.8 + inner[i] * 0.2 + n * side * 0.4, q * 0.8 + inner[i + 1] * 0.2 + n * side * 0.4, inner[i + 1] * 0.55 + q * 0.45 + n * side * 0.4], n * side, q - p)
                if i in (2, 3):
                    slit(hull, f, 0, 0, 2.4, 0.22, frame=0.13, high=0.1)
        # Prongs that carry the bearings of the rings
        t = t0 + math.radians(52)
        d, w = vec(math.sin(t), 0, math.cos(t)), vec(math.cos(t), 0, -math.sin(t))
        path = [(4.0, 14.2, 0.95), (7.4, 16.4, 0.9), (9.0, 20.0, 0.8), (9.2, 24.0, 0.75), (8.6, 27.4, 0.5), (7.2, 30.6, 0.08)]
        horn = Body([[d * (r + a * h) + w * b * h + UP * y for a, b in ((0.8, 0.45), (0.8, -0.45), (-0.6, -0.7), (-0.6, 0.7))] for r, y, h in path])
        horn.core(hull, 0, BLACK)
        for i in range(4):
            face = horn.face(i, 0)
            size = np.max(face.outline, 0) - np.min(face.outline, 0)
            lump(hull, face, 0, 0, (size[0] * 0.86, size[1] * 0.8), 0.14, BRONZE, 0.06, tone(rng, 0.6, 0.1))
        lathe(hull, [(-0.9, 0.7), (-0.8, 1.0), (0.3, 1.0), (0.5, 0.7), (0.5, 0)], look(d * 8.8 + UP * 24, -d, UP), 12, codes=[BRONZE, BLACK, BRONZE, STRIP], emit=[0, 0, 0, 0.8, 1], wear=[1, 1, 1, 1, 0], cap=(True, False))
        pipe(hull, [d * 5.6 + w * 1.4 + UP * 0.6, d * 3.6 + w * 1.5 + UP * 3.6, d * 2.6 + w * 0.9 + UP * 6.6], 0.2, 6, BARE, smooth=1)
    # The emitter: a cut stone, bright in its middle
    core = look((0, 24, 0), UP, (0, 0, 1))
    stone = model.part("crystal")
    # It hovers: nothing holds it but the rings, which turn freely around it
    gem(stone, core, [(-4.3, 0.0), (-2.3, 2.2), (-0.5, 3.2), (0.9, 3.0), (2.6, 1.9), (4.4, 0.0)], 9, emit=(0.04, 0.5), rng=rng)
    model.pivot("crystal", (0, 24, 0))
    # Rings, one inside the other
    for i, (radius, tilt) in enumerate(((7.7, rotate("x", 0)), (6.5, rotate("x", 58)), (5.3, rotate("y", 64)))):
        name = f"ring_{i + 1}"
        geo = model.part(name)
        m = move(0, 24, 0) @ tilt
        hoop(geo, m, radius, 0.95 - i * 0.1, 0.62, 36, light=0.95, codes=(BRONZE if i != 1 else BLACK, BLACK, BLACK))
        for k in range(6):
            t = 2 * math.pi * (k + 0.25) / 6
            c, s = math.cos(t), math.sin(t)
            f = m @ matrix(vec(c * (radius - 0.1), s * (radius - 0.1), 0), vec(-s, c, 0), vec(c, s, 0), vec(0, 0, 1))
            pod = Body([[(-0.75, -0.65, -0.72), (0.75, -0.65, -0.72), (0.75, -0.65, 0.72), (-0.75, -0.65, 0.72)], [(-0.5, 0.42, -0.5), (0.5, 0.42, -0.5), (0.5, 0.42, 0.5), (-0.5, 0.42, 0.5)]], f)
            pod.core(geo, 0, (BLACK, BRONZE, BLACK)[i])
        model.pivot(name, (0, 24, 0))
    model.point("light_crystal", (0, 24, 0), UP, 60)
    model.point("smoke_hull", (0, 17, 0), UP, 3)
    finish(model, 4.0)


# --- radar ----------------------------------------------------------------------------------


def radar():
    model = Model("alien_radar")
    rng = np.random.default_rng(24)
    hull, yoke, dish = (model.part(n) for n in ("hull", "yoke", "dish"))
    base = tower([(-0.6, octagon(7.4, 7.4, 2.4)), (1.4, octagon(7.2, 7.2, 2.4)), (2.4, octagon(5.6, 5.6, 1.9)), (4.6, octagon(5.2, 5.2, 1.8)), (5.4, octagon(3.9, 3.9, 1.4)), (15.2, octagon(2.9, 2.9, 1.0))])
    base.core(hull, 0.2)
    for k in range(8):
        for i, size in ((0, 1.5), (2, 1.8)):
            face = base.face(i, k)
            width = float(np.ptp([p[1] for p in face.outline]))
            lump(hull, face, 0, 0, (size, width - 0.5), 0.25, BLACK, 0.1, tone(rng))
        for i, size in ((1, 1.2), (3, 1.0)):
            face = base.face(i, k)
            lump(hull, face, 0, 0, (size, float(np.ptp([p[1] for p in face.outline])) - 1.0), 0.15, BLACK, 0.08, tone(rng))
        shaft = base.face(4, k)
        armour(hull, shaft, rng, (3.3, 6), height=(0.1, 0.25), gap=0.06, bevel=0.06)
        if k % 2 == 0:
            slit(hull, shaft, 0.4, 0, 6.6, 0.4, frame=0.26, high=0.18, over=0.25)
            lamps(hull, base.face(2, k), rng, [(0.4, b) for b in np.arange(-2.4, 2.5, 0.8)], (0.32, 0.45), 0.75, lift=0.3)
    base.band(hull, base.hoop(1) + base.hoop(3), 0.4, 0.2, rng=rng)
    for k in range(4):  # flying buttresses
        t = math.radians(45 + 90 * k)
        out, side = vec(math.sin(t), 0, math.cos(t)), vec(math.cos(t), 0, -math.sin(t))
        rib = Body([[out * r + side * w * s + UP * y for r, y, w in ((7.2, -0.6, 0.8), (10.4, -0.6, 0.8), (10.2, 1.2, 0.8), (6.0, 7.6, 0.6), (3.6, 13.4, 0.5), (3.0, 13.0, 0.5), (4.8, 6.4, 0.6))] for s in (-1, 1)])
        rib.core(hull, 0, BLACK)
        for i in (2, 3):
            face = rib.face(0, i, UP)
            size = float(np.ptp([p[0] for p in face.outline]))
            lump(hull, face, 0, 0, (size - 0.2, 0.95), 0.2, BRONZE, 0.08, tone(rng, 0.6, 0.1))
        pipe(hull, [out * 5.9 + side * 1.6 + UP * 1.6, out * 4.9 + side * 1.4 + UP * 5.2, out * 3.6 + side * 1.0 + UP * 9, out * 3.1 + side * 0.9 + UP * 15.0], 0.22, 6, BARE)
    # Platform under the bearing
    lathe(hull, [(14.6, 3.0), (15.4, 4.9), (15.7, 5.1), (16.2, 5.1), (16.3, 4.8), (16.3, 3.6), (17.6, 3.4), (17.9, 3.0), (17.9, 0)], STAND, 24, codes=[BLACK, BRONZE, BRONZE, BRONZE, MACHINERY, BLACK, BRONZE, MACHINERY],
          wear=[0, 0.5, 0.6, 0.6, 0.5, 0, 0.5, 0.7, 0], cap=(False, False))  # fmt: skip
    for k in range(12):
        t = 2 * math.pi * k / 12
        lathe(hull, [(16.2, 0.16), (17.1, 0.16), (17.3, 0.0)], STAND @ move(math.cos(t) * 4.85, math.sin(t) * 4.85, 0), 5, codes=[BLACK, LAMP], emit=[0, 0.6, 0.9], cap=(False, False))

    # Fork behind the dish
    lathe(yoke, [(17.9, 3.3), (18.3, 3.5), (19.3, 3.5), (19.7, 3.0), (19.7, 0)], STAND, 20, codes=[BRONZE, BLACK, BRONZE, BLACK], wear=[0, 0.5, 0.5, 0.7, 0], cap=(True, False))
    for s in (1, -1):
        arm = Body([[(s * x + dx, y + dy, z + dz) for dx, dy, dz in ((0.75, 0, w), (0.75, 0, -w), (-0.75, 0, -w), (-0.75, 0, w))] for x, y, z, w in ((2.0, 18.4, -1.6, 1.5), (3.8, 20.4, -4.4, 1.6), (4.1, 23.0, -5.2, 1.5), (4.1, 26.4, -4.4, 1.3), (4.1, 27.6, -4.2, 0.8))])
        arm.core(yoke, 0, BLACK)
        for i in range(4):
            face = arm.face(i, 0 if s > 0 else 2)
            size = float(np.ptp([p[0] for p in face.outline]))
            lump(yoke, face, 0, 0, (size - 0.2, 1.9), 0.2, BRONZE if i == 1 else BLACK, 0.08, tone(rng))
        arm.band(yoke, [("up", i, k) for i in range(3) for k in range(4)], 0.2, 0.1, rng=rng)
        lathe(yoke, [(-0.2, 1.5), (0.8, 1.5), (1.0, 1.2), (1.0, 0.7), (1.3, 0.5), (1.3, 0)], look((s * 4.7, 26, -4.4), (s, 0, 0), UP), 14, codes=[BRONZE, BRONZE, BLACK, STRIP, BLACK], emit=[0, 0, 0, 0.8, 0.8, 0], wear=[0, 1, 1, 0, 1, 0],
              cap=(False, False))  # fmt: skip

    # The dish: ribs like those of an umbrella, hoops across them, open between
    head = look((0, 26, 0), (0, 0, 1))
    R, DEEP = 12.0, 5.6

    def bowl(r):
        return -4.0 + DEEP * (r / R) ** 2

    ribs = 18
    for k in range(ribs):
        t = 2 * math.pi * (k + 0.5) / ribs
        c, s = math.cos(t), math.sin(t)
        m = head @ matrix(vec(0, 0, 0), vec(-s, c, 0), vec(c, s, 0), vec(0, 0, 1))
        front = [(bowl(r), r) for r in (1.6, 4, 6.5, 9, 11, 12.4)]
        back = [(z - h, r) for (z, r), h in zip(front, (1.7, 1.5, 1.2, 0.95, 0.7, 0.35))]
        rows = [[(m @ np.array([0, r, z, 1]))[:3] for z, r in line] for line in (front, back)]
        sheet(dish, rows, 0.26, BRONZE if k % 3 == 0 else BLACK, tone(rng))
        if k % 3 == 0:  # light along every third rib
            for (z0, r0), (z1, r1) in zip(front[1:], front[2:]):
                p, q = ((m @ np.array([0, r, z + 0.02, 1]))[:3] for z, r in ((z0, r0), (z1, r1)))
                f = Face([p + m[:3, 0] * 0.1, p - m[:3, 0] * 0.1, q - m[:3, 0] * 0.1, q + m[:3, 0] * 0.1], head[:3, 2], q - p)
                slit(dish, f, 0, 0, float(np.linalg.norm(q - p)) - 0.4, 0.16, frame=0.1, high=0.08)
    for r, w in ((4.2, 0.24), (6.6, 0.24), (9.0, 0.28)):
        z = bowl(r)
        lathe(dish, [(z - 0.5, r - w), (z - 0.5, r + w), (z + 0.06, r + w), (z + 0.06, r - w), (z - 0.5, r - w)], head, 36, BLACK, wear=[0.3, 0.3, 1, 1, 0.3], cap=(False, False))
    z = bowl(12.0)
    lathe(dish, [(z - 0.75, 11.6), (z - 0.75, 12.2), (z - 0.2, 12.5), (z + 0.35, 12.3), (z + 0.35, 11.8), (z - 0.75, 11.6)], head, 36, codes=[BLACK, BRONZE, BRONZE, BRONZE, BLACK], wear=[0.3, 0.5, 0.6, 0.6, 0.5, 0.3], cap=(False, False))
    lathe(dish, [(z + 0.2, 11.45), (z + 0.48, 11.5), (z + 0.48, 11.8), (z + 0.2, 11.85)], head, 36, codes=[RUBBER, STRIP, RUBBER], emit=[0, 0.85, 0.85, 0], cap=(False, False))
    back = bowl(9.0) - 0.9
    lathe(dish, [(back + 0.4, 8.6), (back - 0.1, 8.7), (back - 0.1, 9.3), (back + 0.4, 9.4)], head, 36, codes=[BLACK, STRIP, BLACK], emit=[0, 0.7, 0.7, 0], cap=(False, False))
    for k in range(ribs):  # reflector sheets between the ribs, with gaps
        t0, t1 = (2 * math.pi * (k + 0.5 + d) / ribs for d in (0.06, 0.94))
        for i, (r0, r1) in enumerate(((1.9, 3.9), (4.5, 6.3), (6.9, 8.7), (9.35, 11.6))):
            if (k + i * 5) % 7 == 0 and i:
                continue
            rows = [[(head @ np.array([math.cos(t) * r, math.sin(t) * r, bowl(r) - 0.12, 1]))[:3] for t in (t0, (t0 + t1) / 2, t1)] for r in (r0, r1)]
            sheet(dish, rows, 0.08, (LENS, BLACK, LENS, BRONZE)[i], tone(rng, 0.4, 0.15))
    # Hub, drive and counterweight behind, the horn in front
    lathe(dish, [(-7.4, 1.4), (-7.2, 2.2), (-5.6, 2.5), (-5.0, 2.2), (-3.6, 2.0), (-3.3, 1.5), (-3.3, 0)], head, 18, codes=[BLACK, BLACK, BRONZE, BLACK, BRONZE, RUBBER], wear=[0.6, 0.5, 0.6, 0, 0.5, 0.8, 0], cap=(True, False))
    lathe(dish, [(-3.5, 0.75), (-3.5, 0.75)], look((0, 26, -4.4), (1, 0, 0)), 10, BLACK)
    for s in (1, -1):
        lathe(dish, [(0, 0.9), (4.0, 0.9)], look((0, 26, -4.4), (s, 0, 0)), 12, BARE)
    for y in (1.2, -1.2):
        slab(dish, (1.2, 0.8, 3.0), move(0, 26 + y * 1.4, -8.2), BLACK)
    tip = vec(0, 26, 6.6)
    for k in range(3):
        t = math.radians(90 + 120 * k)
        foot = (head @ np.array([math.cos(t) * 9.0, math.sin(t) * 9.0, bowl(9.0), 1]))[:3]
        pipe(dish, [foot, tip + (0, 0, -0.4)], 0.17, 6, BRONZE)
    lathe(dish, [(-1.3, 0.35), (-1.0, 1.0), (0.4, 1.25), (0.7, 1.05), (0.7, 0.0)], look(tip, (0, 0, 1)), 14, codes=[BLACK, BLACK, BRONZE, BLACK], wear=[0, 1, 1, 1, 0], cap=(True, False))
    lathe(dish, [(1.0, 0.95), (1.5, 0.8), (1.9, 0)], look(tip, (0, 0, -1)), 14, codes=[ENGINE, ENGINE], emit=[0.5, 0.8, 1], cap=(False, False))
    for s in (1, -1):  # crest behind the rim
        fin(dish, [(z, x) for z, x in crescent(17, 4.0, 1.5)], 0.45, matrix(vec(s * 2.2, 31.0, -4.6), vec(0, 0.86, -0.5), vec(1, 0, 0), vec(0, 0.5, 0.86)), BLACK, 0.12)
    model.pivot("yoke", (0, 26, 0))
    model.pivot("dish", (0, 26, 0))
    model.point("muzzle_beam", (0, 26, 1.0), (0, 0, 1), 11)
    model.point("smoke_hull", (0, 16, 0), UP, 3)
    finish(model, 4.0)


def finish(model, distance, **more):
    for name, geo in model.parts.items():
        print(f"    {name:<16}{geo.triangles():>7}")
    model.finish(ao_distance=distance, ao_samples=int(os.environ.get("AO", 64)), **more)


MODELS = {"alien_turret": turret, "alien_siege_gun": siege_gun, "alien_projector": projector, "alien_radar": radar}
wanted = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else list(MODELS)
for name in wanted:
    MODELS[name]()
