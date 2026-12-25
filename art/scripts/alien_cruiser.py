"""Builds the Cruiser of the Citadel Line: a warship of 264 m, a long blade with a tower near its stern.

    /Applications/Blender.app/Contents/MacOS/Blender --background --python art/scripts/alien_cruiser.py

Four outriggers carry the shield projectors away from the hull, three open casemates in each flank
the broadside, the hangar hangs under the belly, and the core lies on the spine between two lids.
Zones: src/gameplay/enemies/Cruiser.ts. Projectors, batteries and engines are modelled once.
Parts that code turns: `core_lid_r`, `core_lid_l`, `ring_1` to `ring_4`.
"""

import math
import os
import sys

import numpy as np

sys.dont_write_bytecode = True
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from citadelkit import (  # noqa: E402
    BLACK, BRONZE, Body, Face, armour, counted, crescent, decks_of_lamps, duct, fin, gem, greebles, hoop, lamps, louvres, lump, octagon, rect, slit, tone, tower, tray,
    window,
)  # fmt: skip
from shipkit import (  # noqa: E402
    BARE, ENGINE, HEART, HIDDEN, HOT, MACHINERY, RUBBER, SIGNAL, STRIP, Geo, Model, lathe, look, matrix, move, plate, rotate, slab, unit, vec,
)  # fmt: skip

model = Model("alien_cruiser")
hull = model.part("hull")
rng = np.random.default_rng(264)
UP, DOWN, AHEAD = vec(0, 1, 0), vec(0, -1, 0), vec(0, 0, 1)
BATTERY_Z = (52.0, 6.0, -40.0)
PROJECTOR_Z = (78.0, -66.0)
CORE = vec(0, 27, -14)


def both(build):
    """Builds the right side and its mirror image."""
    one = Geo()
    build(one)
    hull.add(one)
    hull.add(one.mirrored())


# --- hull -----------------------------------------------------------------------------------


def section(w, top, low, z):
    """Twelve corners: a deck, shoulders, an upright belt that carries the guns, a keel. Towards the
    bow the belt narrows to an edge."""
    edge_ = float(np.interp(z, (60, 118), (1.0, 0.12)))
    middle = -1.5 * (1 - edge_)
    right = [(w * 0.30, top), (w * (0.62 + 0.12 * edge_), top * 0.80), (w, middle + 6 * top / 19 * edge_), (w, middle - 9 * low / 20 * edge_), (w * 0.66, -low * 0.86), (w * 0.20, -low)]
    return [(x, y, z) for x, y in right] + [(-x, y, z) for x, y in right[::-1]]


STATIONS = ((-106, 19, 15, 15), (-98, 24, 18.5, 19), (-62, 25, 19, 20), (-14, 25, 19, 20), (29, 24.6, 18, 19), (70, 22.5, 15, 16.5), (96, 17.5, 11.0, 12.5), (117, 9.6, 6.6, 8.8), (131, 1.8, 2.0, 4.4))


def blade():
    body = Body([section(w, top, low, z) for z, w, top, low in STATIONS])
    body.core(hull, 0.9)
    for i in range(len(STATIONS) - 1):
        for k in range(12):
            face = body.face(i, k, AHEAD)
            side = min(k, 10 - k) if k < 11 else -1  # 0 shoulder, 1 upper flank, 2 belt, 3 lower flank, 4 keel, 5 bottom, -1 deck
            wide = float(np.ptp([p[1] for p in face.outline]))
            if wide < 0.8:
                plate(hull, face, face.outline, [(0, -0.6, 0), (0, 0.2, 0.6)], BLACK, tone=tone(rng))
                continue
            if side == 2:
                def gun(a, b, face=face):
                    z = face.spot(a, b)[2, 3]
                    return any(abs(z - q) < 11 for q in BATTERY_Z)

                armour(hull, face, rng, (7.6, 6.6), height=(0.3, 0.9), gap=0.18, bevel=0.2, base=-1.0, skip=gun, gone=0.05)
                continue
            cell = {-1: (13, 6), 0: (11, 7), 1: (12, 7), 3: (12, 9), 4: (13, 8), 5: (15, 9)}[side]
            armour(hull, face, rng, cell, height=(0.2, 0.9), gap=0.18, bevel=0.2, base=-1.0, merge=0.2, gone=0.03 if side > 2 else 0,
                   codes=((BLACK, 0.92), (BRONZE, 0.08)))  # fmt: skip
        # Bronze along the two edges of the belt: it draws the blade
        if i > 0:
            body.band(hull, [("up", i, k) for k in (2, 3, 8, 9)], 0.9, 0.55, rng=rng)
    # Lights: a long line under the shoulder, decks of windows above and below it
    for i in range(1, 7):
        for k in (1, 9):
            face = body.face(i, k, AHEAD)
            low, high = np.min(face.outline, 0), np.max(face.outline, 0)
            long = high[0] - low[0]
            wide = high[1] - low[1]
            sign = 1 if k == 9 else -1
            outward = [q for q in np.arange(-long / 2 + 3, long / 2 - 2, 2.1)]
            if i < 5:
                decks_of_lamps(hull, _turned(face), rng, [sign * (wide * 0.22), sign * (-wide * 0.16)], outward, (0.7, 0.8), 1.0, 0.5, patch=5)
            slit(hull, face, 0, sign * wide * 0.40, long - 1.6, 0.42, high=0.25, frame=0.3, over=0.8, emit=0.9)
        for k in (3, 7):
            face = body.face(i, k, AHEAD)
            low, high = np.min(face.outline, 0), np.max(face.outline, 0)
            if i < 6:
                decks_of_lamps(hull, _turned(face), rng, [-(high[1] - low[1]) * 0.1, (high[1] - low[1]) * 0.12], np.arange(low[0] + 3, high[0] - 2, 2.1), (0.7, 0.8), 1.0, 0.36, patch=4)
    return body


def _turned(face):
    """The same plane with a across it and b along it: rows of lamps run along the ship."""
    out = Face.__new__(Face)
    m = face.m
    out.m = matrix(m[:3, 3], m[:3, 2], m[:3, 1], -m[:3, 0])
    out.outline, out.normal = [(-b, a) for a, b in face.outline], face.normal
    return out


def prow():
    """The cutting edge: a sickle of bronze that stands upright, jaws beside it."""
    ram = Body([[(x * w, y, z) for x, y, z in ((1, 9.5, 108), (1, 6.0, 124), (0.15, 2.4, 136.5), (0.15, -5.0, 134), (1, -13.5, 122), (1, -15.5, 104))] for w in (-1.5, 1.5)])
    ram.core(hull, 0, BRONZE)
    for w, k in ((1, True), (-1, False)):
        f = ram.end(k, UP)
        lump(hull, f, 0, 0, (10, 12), 0.5, BLACK, 0.2)
        slit(hull, f, -0.5, 0, 0.7, 14, high=0.2, frame=0.3, over=0.5)

    def jaw(geo):
        # Mandibles: two sickles that reach past the ram and make a fork of the bow
        path = ((19.0, -1.6, 76, 3.6, 3.0), (21.5, -1.8, 94, 3.8, 2.8), (19.5, -2.2, 112, 3.4, 2.4), (13.6, -2.8, 128, 2.4, 1.8), (6.6, -3.4, 141, 0.3, 0.3))
        horn = Body([[(x + dx * w, y + dy * h, z + dx * w * 0.5) for dx, dy in ((0.2, 1), (1, 0.25), (1, -0.25), (0.2, -1), (-1, -0.5), (-1, 0.5))] for x, y, z, w, h in path])
        horn.core(geo, 0, BLACK)
        for i in range(4):
            for k in (0, 1, 2, 4):
                f = horn.face(i, k, AHEAD)
                size = np.max(f.outline, 0) - np.min(f.outline, 0)
                if k == 4:
                    if i in (1, 2):
                        slit(geo, f, 0, 0, size[0] * 0.8, 0.5, high=0.2, frame=0.3)
                    continue
                tight = window(f.shrunk(0.3), -99, 99, -99, 99)
                if tight:
                    plate(geo, f, tight, [(0, -0.3, 0), (0, 0.2, 0.6), (0.14, 0.34, 0.9)], BRONZE if k == 1 else BLACK, tone=tone(rng))
        for i, z in enumerate((97, 102, 107)):  # flak ports in the cheek
            lathe(geo, [(0, 0.9), (0.6, 0.9), (0.9, 0.7), (0.9, 0.5), (0.3, 0.45), (0.3, 0)], look((14.6 - i * 1.0, 5.2 - i * 0.6, z - 6), (0.7, 0.7, 0.3)), 8, codes=[BRONZE, BRONZE, BRONZE, RUBBER, ENGINE], wear=[0, 0.6, 0.6, 0.6, 0, 0], emit=[0, 0, 0, 0, 0.4, 0.6],
                  cap=(False, False))  # fmt: skip

    both(jaw)


def casemates():
    """Frames in the flank in which the batteries sit. They are finished when a gun is gone."""

    def one(geo):
        for z in BATTERY_Z:
            f = Face([(25.2, 9.5, z - 11), (25.2, 9.5, z + 11), (25.2, -12.5, z + 11), (25.2, -12.5, z - 11)], (1, 0, 0), UP)
            shape = [(-11, -7.5), (-7.5, -11), (7.5, -11), (11, -7.5), (11, 7.5), (7.5, 11), (-7.5, 11), (-11, 7.5)]
            tray(geo, f, shape, 2.2, 1.7, 5.2, BLACK, MACHINERY, base=-1)
            for p, q in zip(shape, [*shape[1:], shape[0]]):
                a, b = (np.array(p) + q) / 2 * 0.93
                turn = math.atan2(q[1] - p[1], q[0] - p[0])
                long = math.hypot(q[0] - p[0], q[1] - p[1]) * 0.7
                m = f.spot(a, b, 2.2)
                c, s = math.cos(turn), math.sin(turn)
                m = m @ matrix(vec(0, 0, 0), vec(-s * 0 + c, 0, -s), vec(0, 1, 0), vec(s, 0, c))
                slab(geo, (0.9, 0.7, long), m, BRONZE, 0.6)
            for a, b in ((-4, -4), (4, 4), (-4, 4), (4, -4)):  # torn mounts at the bottom
                lathe(geo, [(-0.5, 1.3), (1.6, 1.1), (1.8, 0.7), (1.8, 0)], _stand(f, a, b, -3.0), 8, HOT, wear=[0, 0.6, 0.8, 0], cap=(False, False))
            slit(geo, f, 0, 0, 5.0, 0.7, high=0.2, frame=0.3, over=-3.0, emit=0.35)
            for dz in (-12.8, 12.8):  # heavy ribs between the casemates
                rib = Body([[(x, y, z + dz + w) for x, y in ((24, 12.5), (27.2, 9), (28.6, 2), (28.2, -8), (24, -14))] for w in (-1.2, 1.2)])
                rib.core(geo, 0, BLACK)
                lump(geo, rib.face(0, 1, UP), 0, 0, (5.6, 1.5), 0.35, BRONZE, 0.15, 0.6)
                lump(geo, rib.face(0, 2, UP), 0, 0, (8.4, 1.5), 0.35, BRONZE, 0.15, 0.6)

    both(one)


def _stand(face, a, b, lift):
    f = face.m @ move(b, lift, a)
    return matrix(f[:3, 3], f[:3, 0], -f[:3, 2], f[:3, 1])


def outriggers():
    def one(geo):
        for z in PROJECTOR_Z:
            p, q = vec(20, 3.6, z), vec(47.6, 8.3, z)
            d = unit(q - p)
            up = np.cross(AHEAD, d)
            arm = Body([[c + AHEAD * a * w + up * b * h for a, b in ((0.5, 1), (1, 0.4), (1, -0.4), (0.5, -1), (-0.5, -1), (-1, -0.4), (-1, 0.4), (-0.5, 1))] for c, w, h in ((p, 6.4, 3.6), (p + d * 8, 4.4, 2.9), (p + d * 22, 3.2, 2.3), (q, 3.8, 2.7))])
            arm.core(geo, 0.1, BLACK)
            for i in range(3):
                for k in range(8):
                    f = arm.face(i, k, d)
                    size = np.max(f.outline, 0) - np.min(f.outline, 0)
                    if k in (7, 3):  # deck and belly of the arm
                        lump(geo, f, 0, 0, (size[0] - 0.5, size[1] * 0.8), 0.3, BRONZE if i == 1 else BLACK, 0.14, tone(rng))
                    elif k in (1, 5):
                        slit(geo, f, 0, 0, size[0] - 2.2, 0.4, high=0.2, frame=0.25)
                    else:
                        lump(geo, f, 0, 0, (size[0] - 0.4, size[1] * 0.8), 0.2, BLACK, 0.1, tone(rng))
            # A stay below and a pipe behind each arm
            for z1, r, code in ((-3.4, 0.7, BARE), (3.4, 0.5, BRONZE)):
                duct(geo, [(22, -8, z + z1 * 1.6), (33, 1.0, z + z1), (44, 5.6, z + z1 * 0.8)], r, 6, code)
            # Cup at the end: what stays when the projector is gone
            m = look(q, d, UP)
            lathe(geo, [(-1.6, 3.6), (-1.0, 4.4), (0.4, 4.6), (1.0, 4.0), (1.0, 2.8), (0.2, 2.4), (0.2, 0)], m, 14, codes=[BLACK, BRONZE, BRONZE, BLACK, HOT, HOT], wear=[0, 0.6, 0.6, 0.7, 0.6, 0, 0], cap=(False, False))
            fin(geo, [(x, y) for x, y in crescent(17, 3.2, 1.8)], 0.7, matrix(q + UP * 1.5 - d * 2.0, d * -1, AHEAD, UP) @ rotate("y", 0), BLACK, 0.15)

    both(one)


# --- superstructure -------------------------------------------------------------------------


def superstructure():
    # Stepped deckhouse from behind the core to the stern, the bridge tower on it
    house = tower([(17, octagon(13.5, 27, 5, cz=-66)), (23, octagon(12.5, 25, 5, cz=-66)), (24, octagon(10.8, 21, 4, cz=-65)), (28.5, octagon(10.2, 19.5, 4, cz=-64))])
    house.core(hull, 0.4)
    for i, cell in ((0, (6, 8)), (2, (5, 8))):
        for k in range(8):
            f = house.face(i, k, UP)
            armour(hull, f, rng, cell, height=(0.2, 0.6), gap=0.15, bevel=0.15, base=-0.7)
            wide = float(np.ptp([p[1] for p in f.outline]))
            if wide > 9:
                decks_of_lamps(hull, f, rng, (-1.2, 0.9), np.arange(-wide / 2 + 2, wide / 2 - 1.5, 1.9), (0.8, 0.8), 0.7, 0.55, patch=4)
    house.band(hull, house.hoop(1), 0.7, 0.35, rng=rng)
    for k in range(8):
        f = house.face(1, k, None)
        lump(hull, f, 0, 0, (1.2, float(np.ptp([p[1] for p in f.outline])) * 0.84) if abs(f.m[1, 2]) > 0.3 else (float(np.ptp([p[0] for p in f.outline])) * 0.84, float(np.ptp([p[1] for p in f.outline])) * 0.84), 0.25, BLACK, 0.1, tone(rng))
    armour(hull, house.end(True, AHEAD), rng, (6, 7), height=(0.1, 0.4), gap=0.14, bevel=0.12, base=-0.5)

    # Bridge: 20 x 32 x 30 at (0, 32, -58)
    top = tower([(27, octagon(8.6, 13.6, 3, cz=-58.5)), (38, octagon(7.0, 11.4, 2.6, cz=-59)), (39.4, octagon(10.0, 14.4, 4, cz=-57.4)), (44.2, octagon(10.0, 14.8, 4, cz=-57.4)), (46.4, octagon(7.4, 11.4, 3, cz=-59)), (48.6, octagon(4.4, 7.6, 2, cz=-60.5))])
    top.core(hull, 0.3)
    for k in range(8):
        f = top.face(0, k, UP)
        wide = float(np.ptp([p[1] for p in f.outline]))
        armour(hull, f, rng, (5.5, 7), height=(0.2, 0.5), gap=0.14, bevel=0.14, base=-0.5)
        if k in (1, 5):  # flanks
            for q in (-5.4, 0, 5.4):
                slit(hull, f, 0, q, 8.0, 0.6, high=0.25, frame=0.35, over=0.5)
        elif k in (3, 7):
            slit(hull, f, 0, 0, 8.4, 0.9, high=0.25, frame=0.4, over=0.5)
        f = top.face(2, k, UP)
        wide = float(np.ptp([p[1] for p in f.outline]))
        tray(hull, f, rect(-1.9, 1.7, -wide / 2 + 0.3, wide / 2 - 0.3), 0.5, 0.5, 0.45, BRONZE, RUBBER)
        lamps(hull, f, rng, [(a, b) for a in (-0.8, 0.7) for b in np.arange(-wide / 2 + 1.6, wide / 2 - 1.2, 1.5)], (1.1, 1.0), 0.85, (0.35, 0.9), lift=0.14)
        f = top.face(3, k, UP)
        lump(hull, f, 0, 0, (2.6, float(np.ptp([p[1] for p in f.outline])) * 0.86), 0.3, BLACK, 0.14, tone(rng))
        f = top.face(4, k, UP)
        lump(hull, f, 0, 0, (2.2, float(np.ptp([p[1] for p in f.outline])) * 0.8), 0.25, BLACK, 0.1, tone(rng))
    top.band(hull, top.hoop(3), 0.5, 0.28, rng=rng)
    for s in (1, -1):  # horns over the bridge
        fin(hull, [(z, x) for z, x in crescent(21, 8.6, 3.0)], 1.0, matrix(vec(s * 8.6, 44.4, -64), vec(0, 0.62, -0.78), vec(1, 0, 0), vec(0, 0.78, 0.62)), BRONZE, 0.22, shade=0.6)
        lathe(hull, [(0, 0.6), (6, 0.4), (14, 0.06)], look((s * 2.4, 48, -60), UP, AHEAD), 6, BLACK)
    lathe(hull, [(0, 1.5), (1.6, 1.5), (2.2, 0.9), (2.2, 0)], look((0, 48.4, -58), UP, AHEAD), 10, codes=[BLACK, BRONZE, SIGNAL], emit=[0, 0, 0.8, 1], wear=[0, 0.6, 0.6, 0], cap=(False, False))
    # Spine before the core: a rail with vents, and the guns that never fire at small fry
    rail = Body([[(x, y, z) for x, y in ((5.4, 16), (4.4, 20.4 - d), (-4.4, 20.4 - d), (-5.4, 16))] for z, d in ((4, 0), (46, 1.4), (74, 4.6))])
    rail.core(hull, 0.2)
    for i in range(2):
        armour(hull, rail.face(i, 1, AHEAD), rng, (7, 9), height=(0.2, 0.6), gap=0.15, bevel=0.15, base=-0.5)
        slit(hull, rail.face(i, 1, AHEAD), 0, 0, 24, 0.7, high=0.25, frame=0.4, over=0.5, emit=0.8)
        for k in (0, 2):
            armour(hull, rail.face(i, k, AHEAD), rng, (7, 4), height=(0.2, 0.4), gap=0.12, bevel=0.12, base=-0.5)
    for z, y in ((16, 20.4), (34, 19.8)):
        base = tower([(y - 1, octagon(5.4, 5.4, 1.8, cz=z)), (y + 1.4, octagon(5.0, 5.0, 1.7, cz=z)), (y + 4.4, octagon(3.4, 3.8, 1.2, cz=z - 0.6))])
        base.core(hull, 0, BLACK)
        for k in range(8):
            lump(hull, base.face(1, k, UP), 0, 0, (2.2, float(np.ptp([p[1] for p in base.face(1, k).outline])) * 0.72), 0.25, BRONZE if k % 4 == 3 else BLACK, 0.1, tone(rng))
        for x in (-1.6, 1.6):
            lathe(hull, [(0, 0.8), (4, 0.75), (4.2, 0.5), (11, 0.42), (11.2, 0.62), (13, 0.62), (13.1, 0.3)], look((x, y + 2.6, z + 1.6), (0, 0.10, 1)), 8, codes=[BLACK, BRONZE, BLACK, BRONZE, BLACK, RUBBER], wear=[0, 0.6, 0.6, 0, 0.7, 0.7, 0], cap=(False, True))


def core_well():
    m = look(CORE, UP, AHEAD)
    lathe(hull, [(-9.5, 17.0), (-6.4, 16.8), (-4.4, 15.6), (-1.0, 14.8), (0.2, 14.4), (0.2, 13.5), (-1.6, 13.2), (-9.0, 11.0), (-10.0, 0)], m, 32, codes=[BLACK, BRONZE, BLACK, BRONZE, BRONZE, BLACK, MACHINERY, HOT],
          wear=[0, 0.6, 0.6, 0.6, 0.6, 0.6, 0, 0, 0], cap=(False, False), tone=0.5)  # fmt: skip
    for k in range(12):
        t = 2 * math.pi * (k + 0.5) / 12
        d = vec(math.cos(t), 0, math.sin(t))
        w = np.cross(UP, d)
        f = Face([CORE + d * 16.0 + UP * -5.2 + w * a for a in (-2.6, 2.6)] + [CORE + d * 14.95 + UP * -1.3 + w * a for a in (2.4, -2.4)], d + UP * 0.3, UP)
        if k % 3 == 0:
            slit(hull, f, 0, 0, 0.6, 3.4, high=0.25, frame=0.35)
        else:
            lump(hull, f, 0, 0, (3.0, 3.6), 0.35, BLACK, 0.14, tone(rng))
    core = model.part("core")
    R = 10.0
    lathe(core, [(R * math.sin(t), R * math.cos(t)) for t in np.linspace(-1.2, math.pi / 2 - 0.04, 13)], m, 28, HEART, emit=[1.0] * 13, cap=(False, False))
    axis = look(CORE, AHEAD, UP)
    for z in (-6.6, 0, 6.6):
        r = math.sqrt(R * R - z * z)
        hoop(core, axis @ move(0, 0, z), r + 0.9, 1.5, 1.4, 26, codes=(BRONZE, BLACK, BRONZE))
    model.pivot("core", CORE)
    # Lids: quarter shells that roll down beside the core into the well
    for s, name, r in ((1, "core_lid_r", 12.9), (-1, "core_lid_l", 12.1)):
        lid = model.part(name)

        def at(turn, along, r=r, s=s):
            """`turn` from above to the side in degrees, `along` from stern (0) to bow (180)."""
            t, a = math.radians(turn), math.radians(along)
            return CORE + vec(s * math.sin(t) * math.sin(a), math.cos(t) * math.sin(a), -math.cos(a)) * r

        for t0, t1 in ((1.0, 33), (33, 64), (64, 95)):
            for a0, a1 in ((14, 50), (50, 90), (90, 130), (130, 166)):
                ps = [at(t, a) for t, a in ((t0, a0), (t1, a0), (t1, a1), (t0, a1))]
                f = Face(ps, sum(ps) / 4 - CORE, at(t0, 90) - at(t1, 90))
                tray(lid, f, f.shrunk(0.18), 0.25, 0.6, 0.35, BLACK if (int(t0) + a0) % 4 else BRONZE, BLACK, base=-0.5, shade=tone(rng))
                if a0 in (50, 90):
                    slit(lid, f, 0, 0, 3.4, 0.5, high=0.12, frame=0.25, emit=0.8)
        for a in (14, 50, 90, 130, 166):
            path = [at(t, a, r + 0.2) for t in np.linspace(0, 96, 6)]
            for p, q in zip(path, path[1:]):
                slab(lid, (0.6, 0.6, float(np.linalg.norm(q - p)) + 0.1), look((p + q) / 2, q - p, (p + q) / 2 - CORE), BRONZE, 0.6)
        path = [at(0.6, a, r + 0.25) for a in np.linspace(12, 168, 9)]
        for p, q in zip(path, path[1:]):
            slab(lid, (0.9, 0.8, float(np.linalg.norm(q - p)) + 0.1), look((p + q) / 2, q - p, (p + q) / 2 - CORE), BRONZE, 0.6)
        model.pivot(name, CORE)


# --- belly and stern ------------------------------------------------------------------------


def belly():
    # Keel blades and a seat for the hangar that is closed when it is gone
    seat = tower([(-15, octagon(12.5, 17.5, 4, cz=26)), (-19.5, octagon(11, 16, 4, cz=26)), (-21.2, octagon(9.5, 14, 3.5, cz=26))])
    seat.core(hull, 0, BLACK)
    end = seat.end(True, AHEAD)
    tray(hull, end, rect(-10, 10, -6.5, 6.5), 0.4, 0.9, 1.2, BRONZE, HOT)
    greebles(hull, end, rng, 7, (2, 5), (0.3, 1.0), rect(-8, 8, -5, 5), codes=(HOT, MACHINERY, BARE))
    for z0, z1, h in ((-92, -34, 11), (56, 92, 6.5)):
        k = [(-0.0, z0), (-0.35, z0 + (z1 - z0) * 0.12), (-1.0, z0 + (z1 - z0) * 0.34), (-0.8, z0 + (z1 - z0) * 0.62), (0, z1)]
        keel = Body([[(w * s, -18.5 + a * h, z) for a, z in k] for s, w in ((-1, 1.6), (1, 1.6))])
        keel.core(hull, 0, BLACK)
        for up in (False, True):
            f = keel.end(up, UP)
            slit(hull, f, 0.2, 0, 0.6, (z1 - z0) * 0.4, high=0.25, frame=0.35, emit=0.8)
        for i in (1, 2, 3):
            f = keel.face(0, i, AHEAD)
            lump(hull, f, 0, 0, (float(np.ptp([p[0] for p in f.outline])) - 0.6, 2.4), 0.4, BRONZE, 0.18, 0.6)

    # Stern: a block that carries the engines, with a grate between them
    block = Body([[(x, y, z) for x, y in ((w, 9), (w, -9), (w - 5, -14), (-w + 5, -14), (-w, -9), (-w, 9), (-w + 6, 14), (w - 6, 14))] for z, w in ((-104, 25), (-109, 27), (-113, 25))])
    block.core(hull, 0.3, BLACK)
    for k in range(8):
        armour(hull, block.face(0, k, AHEAD), rng, (5, 7), height=(0.2, 0.6), gap=0.15, bevel=0.15, base=-0.6)
        lump(hull, block.face(1, k, AHEAD), 0, 0, (3.0, float(np.ptp([p[1] for p in block.face(1, k).outline])) - 0.8), 0.4, BRONZE if k % 2 else BLACK, 0.15, tone(rng))
    aft = block.end(True, UP)
    armour(hull, aft, rng, (7, 9), height=(0.1, 0.5), gap=0.15, bevel=0.15, base=-0.5, skip=lambda a, b: math.hypot(abs(b) - 19, a) < 8 or abs(b) < 4)
    tray(hull, aft, rect(-9.5, 9.5, -3.8, 3.8), 0.6, 0.7, 1.4, BRONZE, RUBBER)
    louvres(hull, aft, (-8.4, 8.4, -2.9, 2.9), 6, 1.1, 1.0, BARE, 30)
    for s in (1, -1):  # thrust frames that stay when an engine is gone
        lathe(hull, [(-0.5, 10.6), (0.8, 10.4), (1.2, 9.6), (0.6, 8.2), (-0.4, 6.0), (-0.4, 0)], look((s * 19, 0, -112.6), -AHEAD, UP), 20, codes=[BLACK, BRONZE, HOT, HOT, MACHINERY], wear=[0, 0.7, 0.7, 0.5, 0, 0], cap=(False, False))
        # Fins over and under the engines
        for up, h in ((1, 21), (-1, 16)):
            blade_ = Body([[(s * (22 + 0.33 * y) + w, up * (9 + y), z) for y, z in ((0, -78), (h * 0.5, -101), (h, -127), (h * 0.62, -121), (0, -108))] for w in (-0.8, 0.8)])
            blade_.core(hull, 0, BLACK)
            for i in (0, 1):
                f = blade_.face(0, i, AHEAD)
                lump(hull, f, 0, 0, (float(np.ptp([p[0] for p in f.outline])) - 0.5, 1.0), 0.35, BRONZE, 0.14, 0.6)
            f = blade_.end(s > 0, UP)
            slit(hull, f, 0, 0, 0.5, 12, high=0.2, frame=0.3)


# --- zones ----------------------------------------------------------------------------------


def hangar():
    geo = model.part("hangar")
    # A belly pod with a gate in front and one below
    pod = Body([[(x * w, -14 - y * h, z) for x, y in ((0.86, 0), (1, 0.35), (1, 0.7), (0.62, 1), (-0.62, 1), (-1, 0.7), (-1, 0.35), (-0.86, 0))] for z, w, h in ((8, 6.5, 14), (12, 10.5, 21.5), (36, 11.5, 23), (41, 10.0, 21))])
    pod.core(geo, 0.4)
    for i in range(3):
        for k in range(7):
            f = pod.face(i, k, AHEAD)
            if i == 1 and k == 3:
                continue
            armour(geo, f, rng, (8, 8), height=(0.2, 0.7), gap=0.15, bevel=0.16, base=-0.6)
            if i == 1 and k in (1, 5):
                decks_of_lamps(geo, _turned(f), rng, (-1.6, 0.4, 2.2), np.arange(-10, 10.5, 1.8), (0.8, 0.8), 0.85, 0.6, patch=4)
    pod.band(geo, [("around", 2, k) for k in (0, 1, 2, 3, 4, 5, 6)] + [("up", 1, k) for k in (2, 5)], 0.7, 0.35, rng=rng)
    front = pod.end(True, UP)
    gate = [front.flat((x, y, 41)) for x, y in ((6.6, -18), (8, -21), (8, -29), (5, -33.4), (-5, -33.4), (-8, -29), (-8, -21), (-6.6, -18))]
    tray(geo, front, gate, 0.8, 1.0, 3.2, BRONZE, RUBBER)
    for y in (-20.6, -24.2, -27.8, -31.4):  # decks inside, lit from their backs
        slab(geo, (13.2, 0.45, 2.4), move(0, y, 39.6), BLACK)
        a, b = front.flat((0, y + 1.7, 41))
        lamps(geo, front, rng, [(a, b + q) for q in np.arange(-5.4, 5.5, 1.8)], (1.3, 0.9), 0.9, (0.4, 1), lift=-2.2)
    under = pod.face(1, 3, AHEAD)
    tray(geo, under, rect(-10.4, 10.4, -5.6, 5.6), 0.5, 0.9, 1.6, BRONZE, RUBBER)
    for s in (1, -1):
        slit(geo, under, 0, s * 3.9, 18, 0.5, high=0.1, frame=0.2, over=-0.9, code=RUBBER)
    for a in (-7.5, -2.5, 2.5, 7.5):
        for s in (1, -1):
            ps = [(a - 1.4, s * 0.4), (a - 0.6, s * 0.4), (a + 1.4, s * 2.8), (a + 0.6, s * 2.8)]
            plate(geo, under, ps, [(0, -1.4, 0), (0, -0.8, 0)], RUBBER, fill_code=STRIP, emit=0.7)
    model.pivot("hangar", (0, -24, 26))


def battery():
    """A drum in a yoke with two long guns, looking out of the right flank."""
    geo = model.part("battery_4")
    at = vec(33, -2, BATTERY_Z[0])
    m = look(at, (1, 0, 0), UP)
    lathe(geo, [(-9, 7.2), (-4, 7.8), (-3.4, 8.6), (-1.0, 8.6), (-0.4, 8.0), (-0.4, 6.0)], m, 20, codes=[BLACK, BRONZE, BLACK, BRONZE, BLACK], wear=[0, 0.5, 0.6, 0.6, 0.6, 0], cap=(True, True))
    house = Body([[(m @ np.array([x * w, y * h, z, 1]))[:3] for x, y in ((0.5, 1), (1, 0.45), (1, -0.45), (0.5, -1), (-0.5, -1), (-1, -0.45), (-1, 0.45), (-0.5, 1))] for z, w, h in ((-1.4, 7.4, 6.8), (3.4, 7.0, 6.2), (7.2, 4.6, 3.8))])
    house.core(geo, 0.15)
    for i in range(2):
        for k in range(8):
            f = house.face(i, k, (1, 0, 0))
            size = np.max(f.outline, 0) - np.min(f.outline, 0)
            lump(geo, f, 0, 0, (size[0] - 0.4, size[1] * 0.84), 0.35, BRONZE if (i == 1 and k in (3, 7)) else BLACK, 0.15, tone(rng))
            if i == 0 and k in (1, 5):
                slit(geo, f, 0, 0, 0.5, 3.6, high=0.15, frame=0.25, over=0.35)
    house.band(geo, house.hoop(1), 0.4, 0.22, rng=rng)
    front = house.end(True, UP)
    tray(geo, front, front.shrunk(0.2), 0.4, 0.5, 0.5, BLACK, RUBBER)
    for s in (1, -1):
        bore = m @ move(s * 2.7, 0, 0)
        section_, codes, wear = [(5.0, 1.5)], [], [0]
        for i in range(3):
            z = 7.4 + i * 2.2
            section_ += [(z, 1.25 - i * 0.08), (z + 0.1, 1.6 - i * 0.08), (z + 0.7, 1.6 - i * 0.08), (z + 0.8, 1.15 - i * 0.08)]
            codes += [BLACK, BRONZE, BRONZE, BRONZE]
            wear += [0, 0.6, 0.6, 0]
        section_ += [(15.6, 0.95), (15.8, 1.45), (18.4, 1.55), (18.7, 1.35), (18.7, 0.85), (16.6, 0.7)]
        codes += [BLACK, BLACK, BLACK, BRONZE, HOT, RUBBER]
        wear += [0, 0.6, 0.4, 0.7, 0.5, 0]
        lathe(geo, section_, bore, 12, codes=codes, wear=wear, cap=(False, True))
        lathe(geo, [(16.4, 0.8), (17.2, 0.72), (17.5, 0)], bore, 10, codes=[HIDDEN, STRIP], emit=[0.2, 0.3, 0.6], cap=(False, False))
    model.pivot("battery_4", at)
    for i, z in enumerate(BATTERY_Z[1:]):
        model.copy(f"battery_{5 + i}", "battery_4", move(0, 0, z - BATTERY_Z[0]))
    for i, z in enumerate(BATTERY_Z):
        model.copy(f"battery_{1 + i}", "battery_4", move(0, 0, z) @ rotate("y", 180) @ move(0, 0, -BATTERY_Z[0]))


def projector():
    """A cut stone in two hoops, held by a claw that sits in the cup of the outrigger."""
    at = vec(56, 10, PROJECTOR_Z[0])
    geo = model.part("projector_2")
    m = look(at, UP, AHEAD)
    gem(geo, m, [(-6.2, 0), (-3.4, 3.4), (0, 4.6), (3.4, 3.4), (6.2, 0)], 9, emit=(0.05, 0.45), rng=rng)
    hoop(geo, look(at, AHEAD, UP), 8.6, 1.5, 1.0, 30, light=0.9)
    for y in (-1, 1):  # bearings above and below, blades that point fore and aft
        lathe(geo, [(-1.4, 1.0), (-1.0, 1.8), (0.6, 1.8), (1.2, 1.0), (3.2, 0.1)], look(at + UP * y * 8.0, UP * y, AHEAD), 10, codes=[BRONZE, BLACK, BRONZE, BLACK], wear=[0.5, 0.6, 0.6, 0.6, 0])
    for s in (1, -1):
        dart = Body([[at + vec(x, y, s * z) for x, z in ((-1.0, 7.4), (1.0, 7.4), (0.25, 15.5), (-0.25, 15.5))] for y in (-1.6, 1.6)])
        dart.core(geo, 0, BLACK)
        for up in (False, True):
            lump(geo, dart.end(up, AHEAD), 0, 0, (5, 0.9), 0.3, BRONZE, 0.12, 0.6)
    # The foot is the same on both sides, so that one model serves all four arms
    for s in (1, -1):
        foot = Body([[at + vec(s * x, y * h, z * w) for y, z in ((1, 0.5), (0.5, 1), (-0.5, 1), (-1, 0.5), (-1, -0.5), (-0.5, -1), (0.5, -1), (1, -0.5))] for x, h, w in ((9.4, 2.6, 2.6), (7.4, 3.4, 3.4), (5.2, 1.4, 1.4))])
        foot.core(geo, 0, BLACK)
        for k in (7, 3):
            lump(geo, foot.face(0, k, (1, 0, 0)), 0, 0, (1.6, 2.2), 0.25, BRONZE, 0.1, 0.6)
    model.pivot("projector_2", at)
    ring = model.part("ring_2")
    hoop(ring, m @ rotate("x", 28), 7.0, 1.1, 0.7, 28, light=0.95, codes=(BLACK, BLACK, BLACK))
    for k in range(4):
        t = math.pi / 2 * k
        f = m @ rotate("x", 28) @ matrix(vec(math.cos(t) * 6.9, math.sin(t) * 6.9, 0), vec(-math.sin(t), math.cos(t), 0), vec(math.cos(t), math.sin(t), 0), AHEAD)
        pod = Body([[(-0.9, -0.6, -0.9), (0.9, -0.6, -0.9), (0.9, -0.6, 0.9), (-0.9, -0.6, 0.9)], [(-0.5, 0.6, -0.5), (0.5, 0.6, -0.5), (0.5, 0.6, 0.5), (-0.5, 0.6, 0.5)]], f)
        pod.core(ring, 0, BRONZE)
    model.pivot("ring_2", at)
    for i, (x, z) in ((1, (-56, 78.0)), (3, (-56, -66.0)), (4, (56, -66.0))):
        for name in ("projector", "ring"):
            model.copy(f"{name}_{i}", f"{name}_2", move(x - 56, 0, z - PROJECTOR_Z[0]))


def engine():
    geo = model.part("engine_r")
    m = look((19, 0, -120), -AHEAD, UP)
    lathe(geo, [(-8.5, 8.0), (-7.4, 11.4), (-1, 12.4), (5, 12.2), (9.6, 10.6)], m, 24, MACHINERY, cap=(True, False), tone=0.4)
    for i, (z0, r0, z1, r1) in enumerate(((-7.8, 11.4, -2.6, 12.8), (-2.2, 12.9, 3.6, 12.9), (4.0, 12.8, 9.8, 11.4))):
        for k in range(12):
            t0, t1 = (2 * math.pi * (k + d) / 12 for d in (0.02, 0.98))
            ps = [(m @ np.array([math.cos(t) * r, math.sin(t) * r, z, 1]))[:3] for t, r, z in ((t0, r0, z0), (t1, r0, z0), (t1, r1, z1), (t0, r1, z1))]
            f = Face(ps, sum(ps) / 4 - m[:3, 3], AHEAD)
            plate(geo, f, f.outline, [(0.05, -0.8, 0), (0.05, 0.25, 0.6), (0.25, 0.45, 0.9)], BRONZE if i == 1 and k % 3 == 0 else BLACK, tone=tone(rng))
            if i == 1 and k % 3 == 1:
                slit(geo, f, 0, 0, 4.2, 0.6, high=0.2, frame=0.3, over=0.45)
    lathe(geo, [(8.6, 11.0), (9.2, 11.9), (11.2, 12.0), (13.4, 11.2), (13.8, 10.4), (13.2, 9.6), (9.4, 8.6), (6.6, 7.8)], m, 28, codes=[BRONZE, BLACK, HOT, HOT, HOT, HOT, MACHINERY], wear=[0, 0.6, 0.6, 0.4, 0.8, 0.6, 0, 0], cap=(False, False))
    lathe(geo, [(6.8, 8.4), (7.4, 7.4), (8.4, 4.0), (8.7, 0)], m, 24, codes=[ENGINE] * 3, emit=[0.12, 0.2, 0.42, 0.85], cap=(False, False))
    for k in range(6):  # vanes in the nozzle and claws over it
        t = 2 * math.pi * (k + 0.5) / 6
        c, s = math.cos(t), math.sin(t)
        f = m @ matrix(vec(c * 12.2, s * 12.2, 0), vec(-s, c, 0), vec(c, s, 0), vec(0, 0, 1))
        claw = Body([[(-1.8, -0.6, 2), (1.8, -0.6, 2), (1.3, -1.2, 15), (-1.3, -1.2, 15)], [(-1.3, 1.5, 3.4), (1.3, 1.5, 3.4), (0.7, 0.2, 14.4), (-0.7, 0.2, 14.4)]], f)
        claw.core(geo, 0, BLACK)
        lump(geo, claw.end(True, -AHEAD), 0, 0, (8.4, 1.4), 0.3, BRONZE, 0.12, 0.6)
        slab(geo, (0.5, 7.0, 2.2), m @ matrix(vec(c * 5.0, s * 5.0, 9.6), vec(-s, c, 0), vec(c, s, 0), vec(0, 0, 1)), HOT)
    model.pivot("engine_r", (19, 0, -120))
    model.copy("engine_l", "engine_r", move(-38, 0, 0))


blade()
counted(hull, "blade")
prow()
counted(hull, "prow")
casemates()
counted(hull, "casemates")
outriggers()
counted(hull, "outriggers")
superstructure()
counted(hull, "superstructure")
core_well()
counted(hull, "core well")
belly()
counted(hull, "belly and stern")
hangar()
battery()
projector()
engine()

for s, side in ((1, "r"), (-1, "l")):
    model.point(f"exhaust_{side}", (s * 19, 0, -133), -AHEAD, 8.5)
    model.point(f"smoke_engine_{side}", (s * 19, 12, -118), UP, 4)
for i in range(6):
    s, z = (-1 if i < 3 else 1), BATTERY_Z[i % 3]
    model.point(f"muzzle_battery_{i + 1}", (s * 52, -2, z), (s, 0, 0), 2)
    model.point(f"smoke_battery_{i + 1}", (s * 30, 4, z), (s, 0.6, 0), 4)
for i, (x, z) in enumerate(((-56, 78), (56, 78), (-56, -66), (56, -66))):
    model.point(f"smoke_projector_{i + 1}", (math.copysign(48, x), 10, z), UP, 3)
model.point("light_core", CORE, UP, 90)
model.point("smoke_core", CORE + (0, 8, 0), UP, 5)
model.point("hangar_exit", (0, -62, 40), (0, -1, 0.3), 12)
model.point("smoke_hangar", (0, -20, 30), DOWN, 5)
model.point("beacon_bridge", (0, 51, -58), UP, 2)
model.point("smoke_hull_1", (0, 20, 50), UP, 4)
model.point("smoke_hull_2", (0, 20, -92), UP, 4)
for name, geo in model.parts.items():
    print(f"    {name:<16}{geo.triangles():>7}")
model.finish(ao_distance=10, ao_samples=int(os.environ.get("AO", 64)))
