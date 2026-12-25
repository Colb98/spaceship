"""Builds what people have left or still run in chapters 5 and 7, one file each.

    /Applications/Blender.app/Contents/MacOS/Blender --background --python art/scripts/settlers.py [-- name ...]

`station_lighthouse`, the lamp of the first settlers, `prop_probe`, the lost Lumen,
`gas_collector`, a skimmer over the gas giant, and `prop_storm_gate`, a ring of the course through
the storm. Honest, patched machines: lattice, tanks, brass and signal paint.
"""

import math
import os
import sys

import numpy as np

sys.dont_write_bytecode = True
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from forgekit import Sheet, cable  # noqa: E402
from prismkit import CLEAR, druse  # noqa: E402
from shipkit import (  # noqa: E402
    ACCENT, BARE, DECAL_DARK, DECAL_LIGHT, ENGINE, FOIL, HOT, LAMP, LENS, MACHINERY, PRIMARY, RUBBER, SECONDARY, SIGNAL, STRIP, Geo, Model,
    Plane, Tube, box, decal, lathe, look, matrix, move, pipe, plate, port, prism, rotate, slab, unit, vec, vent,
)  # fmt: skip
from stationkit import Beam, dish, drum, mast, quad, radiator, ring_light, rotate_z, truss, windows  # noqa: E402

UP = (0, 1, 0)


def beacon(geo, m, size=0.8, code=SIGNAL):
    """Lamp on a socket; the z axis of `m` points outwards."""
    lathe(geo, [(-0.4 * size, size), (0.5 * size, size), (0.6 * size, 0.7 * size), (1.5 * size, 0.62 * size), (1.8 * size, 0)], m, 10, codes=[SECONDARY, BARE, code, code], wear=[0, 1, 0, 0, 0],
          emit=[0, 0, 1, 1, 1], cap=(False, False))  # fmt: skip


# --- lighthouse -------------------------------------------------------------------------------


def lighthouse():
    model = Model("station_lighthouse")
    hull = model.part("hull")
    rng = np.random.default_rng(1851)
    plain = np.eye(4)

    # Lamp house: a drum with the bands of a lighthouse
    breaks = [-14, -9, 3, 7, 19, 23, 35, 41, 47]

    def band(ring, sector):
        if ring in (2, 4, 6):
            return RUBBER if ring != 6 else SECONDARY
        if (ring * 5 + sector * 3) % 17 == 0:
            return SECONDARY  # a plate from another ship
        if (ring * 3 + sector * 7) % 41 == 0:
            return None
        return ACCENT if ring in (1, 5) else PRIMARY

    body = drum(hull, plain, lambda z: 26.5 - 5.5 * np.clip((-z - 6) / 8, 0, 1) ** 2, breaks, 18, band, rng, inset=0.6, gap=0.14, sides=36)
    for z in (5.0, 21.0):
        windows(hull, body, [(z + dz, b) for b in np.arange(3, 360, 6) for dz in (-0.9, 0.9)], rng, 0.9, 1.1, 0.26, 0.6)
    ring_light(hull, plain, 26.5, 44, 0.5, 40, 0.8)
    # Patches, welded on by whoever passed by
    for z, b, w, h, code in ((12, 40, 7, 6, PRIMARY), (27, 200, 9, 5, SECONDARY), (30, 118, 6, 8, HOT), (-3, 285, 8, 7, FOIL), (13, 330, 5, 9, HOT)):
        m = body.frame(z, b, 0.35) @ rotate("y", float(rng.uniform(-14, 14)))
        box(hull, (w, 0.35, h), m, 0.08, code, tone=float(rng.random()))
        for i in (-1, 1):
            for j in (-1, 1):
                lathe(hull, [(0, 0.28), (0.3, 0.2)], m @ move(i * w * 0.42, 0.15, j * h * 0.42) @ rotate("x", -90), 6, BARE, cap=(False, True))
    decal(hull, body, 28, 60, 12, 6, "03", DECAL_LIGHT, turn=0, lift=0.32, steps=(5, 1))
    decal(hull, body, 28, 240, 12, 6, "03", DECAL_LIGHT, turn=0, lift=0.32, steps=(5, 1))

    # Gallery around the lens, with a railing
    lathe(hull, [(46.5, 26), (47.4, 32.6), (48.2, 33.0), (48.8, 32.6), (48.8, 28.6)], plain, 40, codes=[SECONDARY, BARE, BARE, SECONDARY], wear=[0, 1, 1, 0, 0], cap=(False, False))
    for r, z in ((32.2, 50.6), (32.2, 52.2)):
        lathe(hull, [(z - 0.16, r - 0.16), (z - 0.16, r + 0.16), (z + 0.16, r + 0.16), (z + 0.16, r - 0.16), (z - 0.16, r - 0.16)], plain, 40, BARE, cap=(False, False))
    for k in range(20):
        t = 2 * math.pi * k / 20
        c, d = math.cos(t), math.sin(t)
        slab(hull, (0.3, 0.3, 3.8), move(c * 32.2, d * 32.2, 50.4), BARE)
        if k % 2 == 0:
            quad(hull, Plane(matrix(vec(c * 33.05, d * 33.05, 48.1), vec(-d, c, 0), vec(c, d, 0), vec(0, 0, 1))), 0, 0, 1.4, 0.7, LAMP, 0.7, 0.02)

    # Lantern: brass frame around a lens three storeys high
    lathe(hull, [(47, 27.6), (49, 28.4), (51, 28.4), (51.6, 27.4), (51.6, 25.6), (49, 25.0)], plain, 40, codes=[FOIL, FOIL, FOIL, FOIL, SECONDARY], wear=[0] * 6, cap=(False, False), tone=0.6)
    lathe(hull, [(61.5, 26.4), (62.0, 27.4), (63.6, 27.4), (64.2, 26.2), (63.4, 24.6)], plain, 40, codes=[FOIL, FOIL, FOIL, FOIL], cap=(False, False), tone=0.5)
    for k in range(10):  # posts of the lantern, and braces between them
        t = 2 * math.pi * (k + 0.5) / 10
        c, d = math.cos(t), math.sin(t)
        slab(hull, (1.3, 1.5, 12.5), matrix(vec(c * 27.0, d * 27.0, 57), vec(-d, c, 0), vec(c, d, 0), vec(0, 0, 1)), FOIL, tone=0.5)
        t1 = 2 * math.pi * (k + 1.5) / 10
        p, q = vec(c * 27.0, d * 27.0, 52), vec(math.cos(t1) * 27.0, math.sin(t1) * 27.0, 62)
        slab(hull, (0.5, 0.5, float(np.linalg.norm(q - p))), look((p + q) / 2, q - p, (c, d, 0)), FOIL, tone=0.3)
    light = model.part("fresnel")
    # Belt of prisms around the side of the lens
    lathe(light, [(51.5, 25.2), (52.2, 24.6), (53.4, 25.6), (53.5, 24.6), (55.2, 25.8), (55.3, 24.6), (57.4, 26.0), (57.5, 24.6), (59.4, 25.8), (59.5, 24.6), (61.4, 25.4), (61.6, 24.4)], plain, 40,
          codes=[LENS, ENGINE, LENS, ENGINE, LENS, ENGINE, LENS, ENGINE, LENS, ENGINE, LENS], emit=[0, 0.04, 0.18, 0.05, 0.22, 0.06, 0.26, 0.06, 0.22, 0.05, 0.18, 0], cap=(False, False))  # fmt: skip
    # Its face: rings of prisms around a bull's eye, each one a step
    section, codes, emit = [(62.6, 24.8)], [], [0.0]
    edges = [24.4, 21.4, 18.4, 15.4, 12.4, 9.4]
    for i, (r1, r0) in enumerate(zip(edges, edges[1:])):
        z = 62.8 + i * 1.15
        section += [(z, r1), (z + 2.7, r0 + 0.35)]
        codes += [LENS, ENGINE]
        emit += [0.04 + 0.02 * i, 0.20 + 0.05 * i]
    for t in np.linspace(0, 1, 6):
        section.append((68.0 + 8.4 * math.sin(t * math.pi / 2), 9.2 * math.cos(t * math.pi / 2)))
        codes.append(LENS if t == 0 else ENGINE)
        emit.append(0.16 + 0.84 * t**2)
    lathe(light, section, plain, 40, codes=codes, emit=emit, cap=(False, False))
    for k in range(5):  # brass bars that hold the rings
        t = 2 * math.pi * (k + 0.25) / 5
        p, q = vec(math.cos(t) * 24.8, math.sin(t) * 24.8, 65.3), vec(math.cos(t) * 9.4, math.sin(t) * 9.4, 70.8)
        slab(light, (0.55, 0.9, float(np.linalg.norm(q - p))), look((p + q) / 2, q - p, (0, 0, 1)), FOIL, tone=0.4)
    lathe(light, [(69.4, 9.2), (69.0, 10.2), (70.6, 10.3), (71.0, 9.3)], plain, 30, FOIL, cap=(False, False), tone=0.7)
    model.pivot("fresnel", (0, 0, 57))

    # Mast: lattice through the back of the drum, a keel below and a rig above
    for s, reach, bays in ((1, 58, 5), (-1, 62, 6)):
        w0 = 15.0
        corners = [(-1, -1), (1, -1), (1, 1), (-1, 1)]
        levels = np.linspace(22, reach, bays + 1)
        wide = [w0 * (1 - 0.55 * (y - 22) / (reach - 22)) / 2 for y in levels]
        at = lambda c, i, s=s, levels=levels, wide=wide: vec(c[0] * wide[i], s * levels[i], -8 + c[1] * wide[i])  # noqa: E731
        for c in corners:
            pipe(hull, [at(c, 0), at(c, bays)], 0.62, 6, PRIMARY if s > 0 else SECONDARY)
        for i in range(bays):
            for j in range(4):
                a, b = corners[j], corners[(j + 1) % 4]
                if (i + j) % 2:
                    a, b = b, a
                for p, q, r in ((at(a, i), at(b, i + 1), 0.34), (at(a, i + 1), at(b, i + 1), 0.4)):
                    slab(hull, (r * 2, r * 2, float(np.linalg.norm(q - p))), look((p + q) / 2, q - p, (0.2, 0.1, 0.97)), BARE if i % 2 else SECONDARY)
            if i % 2:  # decks with a cabin or a lamp
                box(hull, (wide[i] * 2.3, 0.5, wide[i] * 2.3), move(0, s * levels[i], -8), 0.1, SECONDARY)
    # Cabin of the keepers at the foot
    keep = look((0, -62, -8), (0, -1, 0), (0, 0, 1))
    cabin = drum(hull, keep, lambda z: 9.5 - 2.6 * np.clip((z - 9) / 5, 0, 1) ** 2, [-1, 3, 5, 9, 14], 12, lambda r, s: (ACCENT, RUBBER, PRIMARY, SECONDARY)[r] if (r * 5 + s) % 13 else HOT, rng, inset=0.4, sides=24)
    windows(hull, cabin, [(4.0, b) for b in np.arange(4, 360, 10)], rng, 1.0, 1.2, 0.28, 0.7)
    lathe(hull, [(13.6, 6.8), (14.6, 5.4), (15.0, 0)], keep, 20, SECONDARY, cap=(False, False))
    dish(hull, (8, -57, -2), (0.8, -0.2, 0.5), 4.6)
    # Top: beacon, aerials, a second small lamp that turned dark long ago
    lathe(hull, [(0, 5.2), (1.2, 5.2), (1.6, 4.4), (5.0, 3.6), (5.6, 2.2)], look((0, 57.5, -8), UP, (0, 0, 1)), 14, codes=[SECONDARY, BARE, PRIMARY, ACCENT], wear=[0, 1, 1, 0.4, 1], cap=(False, True))
    mast(hull, (0, 62.5, -8), 8.0, 0.42, 3)
    beacon(hull, look((0, 69.6, -8), UP), 0.75)
    for x, z in ((4.5, -12), (-4.8, -5)):
        mast(hull, (x, 58, z), 7.0, 0.22, 1)
    for s in (1, -1):  # stays from the mast to the ends of the wings
        pipe(hull, [(s * 2.4, 54, -11), (s * 41, 1.5, -38)], 0.16, 4, BARE)
        pipe(hull, [(s * 2.6, -56, -11), (s * 41, -1.5, -38)], 0.16, 4, BARE)

    # Engine house behind the drum, with the spar of the solar wings
    house = Beam((0, 0, -52), (0, 0, -12), 10.5, 9.0, chamfer=3.0)
    house.build(hull, 5, lambda bay, f: None if (bay * 3 + f) % 13 == 5 else ACCENT if bay == 1 and f in (0, 6, 7) else (PRIMARY, SECONDARY)[(bay + f) % 3 == 0], rng)
    lathe(hull, [(-55.0, 3.0), (-54.6, 6.0), (-52.0, 7.6)], plain, 16, codes=[SECONDARY, SECONDARY], wear=[1, 1, 0], cap=(True, False))
    vent(hull, matrix(vec(0, 9.4, -28), vec(1, 0, 0), vec(0, 1, 0), vec(0, 0, 1)), 12, 9, 8, SECONDARY, HOT, height=1.0)
    spar = Beam((-15, 0, -40), (15, 0, -40), 2.6, 2.6)
    spar.build(hull, 5, lambda bay, f: SECONDARY, rng)
    for s in (1, -1):
        truss(hull, (s * 14, 0, -40), (s * 45, 0, -40), 2.4, 7, 0.26, 0.14)
        for k, z in enumerate((-33.0, -47.0)):
            if s < 0 and k == 1:
                # One panel is torn: a stump, bent, with foil where cells are missing
                m = move(s * 24, 0.8, z) @ rotate("z", 9) @ rotate("y", 90)
                radiator(hull, m, 18, 11.5, 4)
                box(hull, (5, 0.5, 9), move(s * 36, 2.4, z) @ rotate("z", -16) @ rotate("y", 8), 0.08, FOIL)
                cable(hull, [(s * 33, 1, z), (s * 37, -1.5, z - 1), (s * 40, -4, z + 1)], 0.2, RUBBER, 5)
                continue
            radiator(hull, move(s * 30.5, 0, z) @ rotate("y", 90), 30, 11.5, 7, foil=False)
        beacon(hull, look((s * 45.6, 0, -40), (s, 0, 0)), 0.6, STRIP)
    for k, (x, y, z) in enumerate(((13, 6, -20), (-13, 7, -22), (12.5, -7, -22), (-12.5, -6, -18))):  # tanks
        lathe(hull, [(-5.6, 0.6), (-5.0, 2.2), (-3.8, 3.0), (3.8, 3.0), (5.0, 2.2), (5.6, 0.6)], move(x, y, z), 14, codes=[SECONDARY, PRIMARY, (PRIMARY, HOT, ACCENT, PRIMARY)[k], PRIMARY, SECONDARY], wear=[0, 0.5, 0.6, 0.6, 0.5, 0])
        slab(hull, (abs(x) * 0.5, 0.9, 1.6), move(x * 0.72, y * 0.85, z), SECONDARY)
    for x, y in ((9, 19), (-7, 20.5), (11, -18)):
        pipe(hull, [(x, y, -16), (x, y * 0.86, -21), (x * 0.8, y * 0.4, -24), (x * 0.8, y * 0.35, -36)], 0.8, 7, (BARE, HOT, RUBBER)[int(x) % 3], smooth=2)

    model.point("lens", (0, 0, 78), (0, 0, 1), 10)
    model.point("light_lens", (0, 0, 70), (0, 0, 1), 260)
    model.point("beacon_top", (0, 71, -8), UP, 1)
    model.point("beacon_wing_r", (46.6, 0, -40), (1, 0, 0), 0.6)
    model.point("beacon_wing_l", (-46.6, 0, -40), (-1, 0, 0), 0.6)
    model.point("smoke_hull_1", (0, 24, 20), UP)
    model.point("smoke_hull_2", (6, -30, -8), (0.4, -1, 0))
    model.finish(ao_distance=10, ao_samples=64)


# --- the lost probe ---------------------------------------------------------------------------


def probe():
    """The Lumen: a box in gold foil behind a cracked dish, one wing torn, crystal in the wounds."""
    model = Model("prop_probe")
    geo = model.part("hull")
    rng = np.random.default_rng(9)
    # Bus: six sides, foil and open bays
    for k in range(6):
        a = math.radians(60 * k + 30)
        out = vec(math.cos(a), math.sin(a), 0)
        side = vec(-out[1], out[0], 0)
        face = Plane(matrix(out * 2.0, side, out, vec(0, 0, 1)))
        code = (FOIL, PRIMARY, FOIL, None, FOIL, PRIMARY)[k]
        if code is None:  # a bay without its cover: boards and wires
            for i in range(4):
                box(geo, (1.5, 0.5, 0.5), face.m @ move(0, -0.25, -1.35 + 0.9 * i), 0.05, (SECONDARY, BARE)[i % 2])
            for i in range(3):
                x = -0.5 + 0.5 * i
                pipe(geo, [tuple((face.m @ np.array([x, 0.0, -1.2, 1]))[:3]), tuple((face.m @ np.array([x + 0.2, 1.2 + 0.4 * i, -0.4, 1]))[:3]), tuple((face.m @ np.array([x + 0.7, 1.7 + 0.5 * i, 0.8, 1]))[:3])], 0.05, 4, (RUBBER, ACCENT, BARE)[i], smooth=2)
            continue
        plate(geo, face, [(-2.0, -1.05), (2.0, -1.05), (2.0, 1.05), (-2.0, 1.05)], [(0, -0.3, 0), (0, 0.08, 0.6), (0.05, 0.12, 0.9)], code, da=0.8 if code == FOIL else None, db=0.7 if code == FOIL else None, tone=float(rng.random()),
              lift=(lambda u, v: 0.05 * np.sin(u * 7 + v * 5) + 0.05 * np.cos(v * 9)) if code == FOIL else None)  # fmt: skip
        if code == PRIMARY:
            decal(geo, face, 0.8, 0, 1.6, 0.8, "05" if k == 1 else "notes_a", DECAL_DARK, turn=90, lift=0.13)
            port(geo, face.frame(-1.1, 0, 0.1), 0.42, BARE, light=STRIP, depth=0.08)
    lathe(geo, [(-2.0, 1.85), (2.0, 1.85)], None, 6, MACHINERY, start=0)
    for z, s in ((2.05, 1), (-2.05, -1)):
        lathe(geo, [(z - s * 0.2, 2.25), (z, 2.3), (z + s * 0.12, 2.15), (z + s * 0.12, 0)], None, 6, codes=[SECONDARY, BARE, SECONDARY], wear=[0, 1, 1, 0], cap=(False, False))
    # Dish: a bowl of ribs with two gores missing
    m = look((0, 0.2, 2.6), (0.08, 0.10, 1))
    bowl = lambda r: 0.075 * r * r  # noqa: E731
    for k in range(12):
        if k in (4, 5):
            continue
        sag = 0.9 if k == 3 else 0.0  # one gore hangs loose
        isle = Geo.new_isle()
        tone = float(rng.uniform(0.3, 0.8))
        sides = []
        for depth in (0.06, 0.0):
            rows = []
            for r in (0.7, 2.0, 3.3, 4.5):
                row = []
                for t in np.radians(np.linspace(30 * k + 1.2, 30 * k + 28.8, 3)):
                    row.append(geo.vert((m @ np.array([math.cos(t) * r, math.sin(t) * r, 0.4 + bowl(r) - depth - sag * (r / 4.5) ** 3, 1]))[:3], 0.8 if r > 4 else 0.2))
                rows.append(row)
            sides.append(rows)
        for low, high in ((0, 1), (1, 2), (2, 3)):
            for i in range(2):
                for rows in sides:
                    geo.face((rows[low][i], rows[low][i + 1], rows[high][i + 1], rows[high][i]), PRIMARY, isle, tone)
        front, back = sides
        for ring_f, ring_b in ((front[0], back[0]), (front[3], back[3]), ([r[0] for r in front], [r[0] for r in back]), ([r[2] for r in front], [r[2] for r in back])):
            for i in range(len(ring_f) - 1):
                geo.face((ring_f[i], ring_f[i + 1], ring_b[i + 1], ring_b[i]), BARE, isle, tone)
    for k in range(12):
        t = math.radians(30 * k)
        pts = [(m @ np.array([math.cos(t) * r, math.sin(t) * r, 0.22 + bowl(r), 1]))[:3] for r in (0.4, 2.0, 3.4, 4.6)]
        pipe(geo, pts, 0.07, 4, BARE)
    lathe(geo, [(-0.5, 0.9), (0.3, 1.0), (0.6, 0.6)], m, 10, SECONDARY)
    feed = (m @ np.array([0, 0, 3.0, 1]))[:3]
    for t in (0.4, 2.5, 4.6):
        foot = (m @ np.array([math.cos(t) * 2.6, math.sin(t) * 2.6, 0.9, 1]))[:3]
        pipe(geo, [foot, feed], 0.06, 4, BARE)
    lathe(geo, [(-0.3, 0.3), (0.3, 0.42), (0.36, 0.0)], look(feed, -m[:3, 2]), 8, SECONDARY)
    # Wings: one whole, one torn off after two panels and bent
    for s in (1, -1):
        pipe(geo, [(s * 1.8, 0, -0.4), (s * 3.2, 0, -0.4)], 0.16, 6, BARE)
        for i in range(2 if s < 0 else 3):
            bend = (0, -8)[i] if s < 0 and i < 2 else 0
            m2 = move(s * (4.2 + 2.0 * i), -0.05 * i * i * (s < 0) * 5, -0.4) @ rotate("z", s * bend) @ rotate("x", 14 if s < 0 and i else 0)
            slab(geo, (1.9, 0.08, 3.4), m2, SECONDARY)
            for t in (1, -1):
                for a in range(3):
                    if rng.random() < (0.10 if s > 0 else 0.35):
                        continue
                    slab(geo, (0.82, 0.05, 0.98), m2 @ move(-0.45, t * 0.06, -1.1 + 1.1 * a), LENS, tone=0.4)
                    if rng.random() > 0.15:
                        slab(geo, (0.82, 0.05, 0.98), m2 @ move(0.45, t * 0.06, -1.1 + 1.1 * a), LENS, tone=0.6)
        if s < 0:
            cable(geo, [(-7.0, -0.4, 0.2), (-8.0, -1.0, 0.8), (-8.3, -2.2, 0.2)], 0.06, RUBBER, 4)
            slab(geo, (0.9, 0.06, 1.3), move(-8.4, -2.6, -0.6) @ rotate("z", 50) @ rotate("x", 30), LENS)
    # Tail: thruster, tank, magnetometer boom
    lathe(geo, [(-2.2, 1.2), (-3.0, 1.45), (-4.0, 1.3), (-4.5, 0.6)], None, 14, codes=[FOIL, FOIL, SECONDARY], wear=[0] * 4)
    lathe(geo, [(-4.4, 0.4), (-5.4, 0.75), (-5.4, 0.62), (-4.6, 0.3)], None, 12, HOT, cap=(False, True))
    truss(geo, (0.6, 1.8, -1.5), (2.4, 6.6, -4.4), 0.36, 9, 0.05, 0.03)
    box(geo, (0.7, 0.8, 0.7), look((2.5, 6.9, -4.6), (0.3, 0.8, -0.5)), 0.08, PRIMARY)
    beacon(geo, look((0.9, 2.1, 1.2), (0.4, 1, 0)), 0.22)
    # Violet crystal that grows out of the open bay and over the edge of the dish
    cut = CLEAR.but(edge=0.035, high=0.9, depth=1, second=0.2, veils=1)
    for p, d, long, r, n in (((-0.6, -2.0, -0.6), (-0.3, -1, 0.1), 3.0, 0.42, 5), ((-1.7, -1.2, 0.9), (-0.9, -0.6, 0.4), 2.0, 0.30, 4), ((-1.6, 2.6, 3.8), (-0.5, 0.7, 0.8), 1.7, 0.26, 4), ((1.2, -1.9, -1.6), (0.5, -1, -0.5), 1.8, 0.28, 3)):
        druse(geo, p, d, long, r, rng, n, cut)
    model.point("beacon_top", (1.0, 2.5, 1.2), (0.4, 1, 0), 0.4)
    model.point("smoke_hull", (-0.8, -2.2, 0), (0, -1, 0))
    model.finish(ao_distance=1.6, ao_samples=64)


# --- gas collector ----------------------------------------------------------------------------


def collector():
    model = Model("gas_collector")
    hull = model.part("hull")
    rng = np.random.default_rng(130)
    centre = look((0, 18, 0), UP, (0, 0, 1))  # z of this frame is up, 0 the middle of the tank
    R = 24.6

    # Tank: a ball of gores between two caps
    def ball(z):
        return np.sqrt(np.clip(R * R - z * z, 1.0, None))

    shape = Tube(ball, centre)
    lathe(hull, [(R * math.sin(t) * 0.975, max(R * math.cos(t) * 0.975, 0.01)) for t in np.linspace(-math.pi / 2, math.pi / 2, 13)], centre, 32, MACHINERY, cap=(False, False))
    rows = [-21.5, -15.5, -6.5, 6.5, 15.5, 21.5]
    for i, (z0, z1) in enumerate(zip(rows, rows[1:])):
        n = 8 if i in (0, 4) else 16
        for k in range(n):
            w = 360 / n
            g = 0.7
            if n == 16 and k % 4 == 0:
                continue  # columns of lamps stand here
            code = PRIMARY if i != 2 else (ACCENT if k % 4 == 2 else PRIMARY)
            if rng.random() < 0.10:
                code = HOT if rng.random() < 0.4 else SECONDARY
            shift = 0.0 if n == 16 else 11.25
            plate(hull, shape, [(z0 + 0.14, k * w + g + shift), (z1 - 0.14, k * w + g + shift), (z1 - 0.14, (k + 1) * w - g + shift), (z0 + 0.14, (k + 1) * w - g + shift)], [(0, -0.4, 0), (0, 0.2, 0.7), (0.07, 0.27, 1)], code, da=4.3, db=11.25,
                  tone=float(np.clip(rng.normal(0.5, 0.2), 0, 1)))  # fmt: skip
    # Eight levels of lamps, four columns: the tank shows how full it is
    for level in range(8):
        lamps = model.part(f"level_{level + 1}")
        z0, z1 = -15.2 + level * 3.8 + 0.35, -15.2 + (level + 1) * 3.8 - 0.35
        for k in range(4):
            b = 90 * k + 11.25
            half = 4.6
            plate(hull, shape, [(z0 - 0.35, b - 10.5), (z1 + 0.35, b - 10.5), (z1 + 0.35, b + 10.5), (z0 - 0.35, b + 10.5)], [(0, -0.4, 0), (0, 0.5, 0.6), (0.12, 0.62, 0.8)], SECONDARY, db=10.5, tone=0.4)
            r = float(ball(np.array([max(abs(z0), abs(z1))]))[0])
            half = 4.4 * 57.3 / r / 2 * 1.35
            plate(lamps, shape, [(z0, b - half), (z1, b - half), (z1, b + half), (z0, b + half)], [(0, 0.3, 0), (0, 0.95, 0), (0.3, 1.1, 0)], RUBBER, fill_code=STRIP, emit=0.42, codes=[RUBBER, STRIP], db=half)
        model.pivot(f"level_{level + 1}", (0, 18, 0))
    # Walkway around the waist, pipes, caps
    for z, r in ((0.0, R + 2.6),):
        lathe(hull, [(z - 0.5, R - 0.4), (z - 0.4, r), (z + 0.1, r + 0.1), (z + 0.2, R - 0.4)], centre, 32, codes=[SECONDARY, BARE, SECONDARY], wear=[0, 1, 1, 0], cap=(False, False))
        for h in (1.3, 2.4):
            lathe(hull, [(z + h - 0.12, r - 0.2), (z + h - 0.12, r), (z + h + 0.12, r), (z + h + 0.12, r - 0.2), (z + h - 0.12, r - 0.2)], centre, 32, ACCENT, cap=(False, False))
        for k in range(16):
            t = 2 * math.pi * k / 16
            slab(hull, (0.22, 0.22, 2.4), centre @ move(math.cos(t) * (r - 0.1), math.sin(t) * (r - 0.1), z + 1.2), ACCENT)
    for s in (1, -1):
        cap_ = centre if s > 0 else look((0, 18, 0), (0, -1, 0), (0, 0, 1))
        lathe(hull, [(20.6, 13.0), (22.4, 13.2), (23.0, 12.4), (23.0, 10.4), (25.6, 9.8), (26.4, 8.8), (26.4, 6.0)], cap_, 24, codes=[SECONDARY, BARE, ACCENT, SECONDARY, BARE, SECONDARY], wear=[0, 1, 1, 0, 1, 1, 0], cap=(False, False))
        for k in range(6):
            t = 2 * math.pi * k / 6 + 0.3
            box(hull, (2.6, 2.0, 1.8), cap_ @ move(math.cos(t) * 11.6, math.sin(t) * 11.6, 23.6) @ rotate_z(t), 0.2, (SECONDARY, PRIMARY, BARE)[k % 3])

    # Mast above: a lattice like the top of an old ship, with yards and rigging
    truss(hull, (0, 43, 0), (0, 72, 0), 7.0, 7, 0.42, 0.2, up=(0, 0, 1))
    nest = look((0, 60, 0), UP, (0, 0, 1))
    lathe(hull, [(-1.6, 3.8), (-0.8, 7.0), (2.6, 7.6), (3.0, 7.2), (2.8, 6.6), (0, 6.4), (0, 0)], nest, 12, codes=[SECONDARY, PRIMARY, ACCENT, SECONDARY, SECONDARY, SECONDARY], wear=[0, 1, 1, 1, 0, 0, 0], cap=(True, False))
    for k in range(12):
        t = math.radians(30 * k + 15)
        quad(hull, Plane(nest @ matrix(vec(math.cos(t) * 7.1, math.sin(t) * 7.1, 0.9), vec(-math.sin(t), math.cos(t), 0), vec(math.cos(t), math.sin(t), 0.0), vec(0, 0, 1))), 0, 0, 1.7, 1.2, LAMP, 0.55, 0.12)
    for y, w in ((50, 22), (66.5, 15)):
        for d in ((1, 0, 0), (0, 0, 1)):
            reach = w if d[0] else w * 0.62
            a, b = -vec(*d) * reach + (0, y, 0), vec(*d) * reach + (0, y, 0)
            lathe(hull, [(0, 0.35), (reach * 0.7, 0.85), (reach * 1.3, 0.85), (reach * 2, 0.35)], look(a, b - a), 8, codes=[BARE, PRIMARY, BARE], wear=[1, 0.4, 0.4, 1])
            for end in (a, b):
                beacon(hull, look(end, end - vec(0, y, 0)), 0.55, STRIP if y > 60 else LAMP)
                pipe(hull, [end, unit(end - vec(0, y, 0)) * 24 + (0, 24.5 if y < 60 else 50.5, 0) * np.array([1, 1, 1]) if y < 60 else (0, 72.5, 0)], 0.12, 4, BARE)
    # Tether: this is what it hangs on
    lathe(hull, [(0, 4.4), (1.2, 4.6), (2.0, 4.0), (3.2, 2.4), (4.4, 2.2)], look((0, 71.5, 0), UP, (0, 0, 1)), 14, codes=[SECONDARY, BARE, ACCENT, SECONDARY], wear=[0, 1, 1, 1, 0], cap=(True, True))
    lathe(hull, [(-1.0, 2.7), (-0.6, 3.2), (0.6, 3.2), (1.0, 2.7), (1.0, 1.7), (-1.0, 1.7), (-1.0, 2.7)], look((0, 77.4, 0), (1, 0, 0)), 16, HOT, wear=[1] * 7, cap=(False, False))
    for k in range(3):
        t = 2 * math.pi * k / 3
        pipe(hull, [(math.cos(t) * 0.5, 79 + i * 0.75, math.sin(t) * 0.5) for i in range(2)], 0.5, 6, SECONDARY)

    # Pump house under the tank and the trunk down to the scoops
    house = Beam((0, -48, 0), (0, -8, 0), 8.4, 7.2, up=(0, 0, 1), chamfer=2.4)
    house.build(hull, 5, lambda bay, f: (ACCENT if bay == 1 else PRIMARY) if f in (1, 3, 5, 7) and (bay * 3 + f) % 7 else SECONDARY, rng)
    for f in (3, 7):
        windows(hull, house.loft, [(z, f + u) for z in np.arange(28, 38, 1.8) for u in (0.2, 0.4, 0.6, 0.8)], rng, 0.8, 0.9, 0.28, 0.6)
        decal(hull, house.loft, 20, f + 0.5, 9, 4.5, "fuel", DECAL_LIGHT, turn=0, lift=0.26)
    for s in (1, -1):
        for x, z in ((9.6, 3.6), (9.6, -3.6)):
            pipe(hull, [(s * 15, -4, z), (s * x, -10, z), (s * x, -30, z), (s * x, -38, z), (s * 15, -42, z * 0.6), (s * 20, -43, 0)], 1.25, 8, (HOT, BARE)[int(z > 0)], smooth=2)
        vent(hull, matrix(vec(s * 8.5, -22, 0), vec(0, 0, 1), vec(s, 0, 0), vec(0, 1, 0)), 9, 5, 6, SECONDARY, HOT, height=0.7)

    # Scoops: two long troughs on a spar, open to the wind in front, with streamers behind
    def scoop(geo):
        spar = Beam((4, -41.6, 8), (61, -41.6, 10), 1.7, 1.7, taper=0.7)
        spar.build(geo, 8, lambda bay, f: ACCENT if bay % 3 == 1 else PRIMARY if f in (0, 1, 7) else SECONDARY, rng)
        spar.strip(geo, 1, 3, 55, 0.45)
        rear = Beam((6, -42.2, -13), (56, -42.2, -11), 1.0, 1.0, taper=0.7)
        rear.build(geo, 5, lambda bay, f: SECONDARY, rng)

        def skin_(a, b, sag=0.0):  # a from front to back, b along the trough
            x = b
            k = 1 - 0.28 * np.clip((b - 8) / 54, 0, 1)
            z = 19.5 * k - a * 34 * k
            y = -44.0 - 6.2 * k * np.sin(np.clip(a, 0, 1) ** 0.8 * math.pi) ** 0.8 - 0.8 * a
            return np.stack([x, y, z], -1)

        trough = Sheet(lambda a, b: skin_(a, b), lambda p: np.tile((0, -1.0, 0), (len(p), 1)), (0.01, 0.05))
        inside = Sheet(lambda a, b: skin_(a, b) + (0, 0.35, 0), lambda p: np.tile((0, 1.0, 0), (len(p), 1)), (0.01, 0.05))
        for i in range(7):
            b0, b1 = 6 + i * 7.9, 6 + (i + 1) * 7.9
            for j, (a0, a1) in enumerate(((0.0, 0.32), (0.33, 0.66), (0.67, 0.98))):
                code = (PRIMARY, SECONDARY, PRIMARY)[j] if rng.random() > 0.15 else (HOT, ACCENT)[int(rng.integers(2))]
                plate(geo, trough, [(a0, b0 + 0.12), (a1, b0 + 0.12), (a1, b1 - 0.12), (a0, b1 - 0.12)], [(0, -0.2, 0), (0, 0.22, 0.7), (0.08, 0.3, 1)], code, da=0.165, tone=float(rng.random()))
            plate(geo, inside, [(0.0, b0), (0.98, b0), (0.98, b1), (0.0, b1)], [(0, -0.3, 0), (0, 0.0, 0)], MACHINERY, da=0.165)
            rib_ = [tuple(skin_(np.array([a]), np.array([b0]))[0] - (0, 0.5, 0)) for a in np.linspace(0, 1, 7)]
            pipe(geo, rib_, 0.42, 5, SECONDARY)
            pipe(geo, [tuple(skin_(np.array([0.02]), np.array([b0]))[0]), (b0, -42.0, 9)], 0.3, 5, BARE)
            pipe(geo, [tuple(skin_(np.array([0.98]), np.array([b0]))[0]), (b0, -42.2, -12)], 0.3, 5, BARE)
        # Lip in front: this is what cuts into the gas
        lip = [tuple(skin_(np.array([0.0]), np.array([b]))[0] + (0, -0.2, 0.4)) for b in np.linspace(5, 61.5, 9)]
        pipe(geo, lip, 0.75, 7, HOT)
        for b in np.linspace(12, 58, 7):  # collector pins, charged
            p = skin_(np.array([0.45]), np.array([b]))[0] + (0, 0.6, 0)
            lathe(geo, [(0, 0.6), (2.0, 0.45), (2.2, 0.75), (2.9, 0.7), (3.2, 0)], look(p, UP), 7, codes=[RUBBER, SECONDARY, STRIP, STRIP], emit=[0, 0, 0.7, 0.8, 0.8], cap=(False, False))
        # End plate and streamers
        prism(geo, [(21, 3), (12, -3), (-8, -5), (-18, -1), (-16, 6), (4, 8)], 0.9, matrix(vec(61.4, -45.5, 0), vec(0, 1, 0), vec(1, 0, 0), vec(0, 0, 1)), 0.2, ACCENT, side_code=SECONDARY)
        decal(geo, Plane(matrix(vec(61.9, -44.5, 0), vec(0, 1, 0), vec(1, 0, 0), vec(0, 0, 1))), 1, 0, 9, 4.5, "02", DECAL_DARK, turn=90, lift=0.03)
        for b in (14, 27, 40, 53):
            p = skin_(np.array([1.0]), np.array([b]))[0]
            pipe(geo, [tuple(p), tuple(p + (0.4, -0.8, -3)), tuple(p + (-0.3, -2.4, -6.0)), tuple(p + (0.2, -3.2, -8.5))], 0.32, 5, RUBBER, smooth=1)
        beacon(geo, look((61.6, -38.6, 8), UP), 0.6)

    one = Geo()
    scoop(one)
    hull.add(one)
    hull.add(one.mirrored())
    for s in (1, -1):  # stays from the tank to the scoops
        for z in (7, -9):
            pipe(hull, [(s * 17, 1.5, z * 0.9), (s * 48, -41, z)], 0.2, 4, BARE)
    model.point("beacon_top", (0, 80, 0), UP, 1)
    model.point("beacon_scoop_r", (61.6, -37.6, 8), UP, 0.8)
    model.point("beacon_scoop_l", (-61.6, -37.6, 8), UP, 0.8)
    model.point("light_tank", (0, 18, 34), (0, 0, 1), 120)
    model.point("smoke_hull_1", (0, 44, 0), UP)
    model.point("smoke_hull_2", (8, -20, 6), (1, 0, 0.5))
    for part, content in model.parts.items():
        print(f"    {part:<12}{content.triangles():>7}")
    model.finish(ao_distance=9, ao_samples=64)


# --- gate of the course -----------------------------------------------------------------------


def gate():
    """Ring of ten members with a lamp in each. `lamps_blue` lies over `lamps_white`: hide
    the blue ones once the ship has passed."""
    model = Model("prop_storm_gate")
    hull = model.part("hull")
    blue, white = model.part("lamps_blue"), model.part("lamps_white")
    rng = np.random.default_rng(10)
    corner = lambda k: vec(math.cos(k * math.pi / 5) * 60, math.sin(k * math.pi / 5) * 60, 0)  # noqa: E731
    for k in range(10):
        p, q = corner(k), corner(k + 1)
        out = unit(p + q)
        way = unit(q - p)
        long = float(np.linalg.norm(q - p))
        beam = Beam(p + way * 2.2, q - way * 2.2, 1.7, 2.2, up=out)
        # Facet 7 looks away from the middle, 3 into the ring, 1 and 5 along the course
        beam.build(hull, 3, lambda bay, f, k=k: None if f in (2, 4) or (bay == 1 and f in (1, 5)) else ACCENT if bay != 1 and f in (0, 6, 7) and k % 2 else (PRIMARY, SECONDARY)[int(f in (2, 3, 4))], rng)
        middle = (p + q) / 2
        for s in (1, -1):
            face = matrix(middle + vec(0, 0, s * 1.7), way, vec(0, 0, s), out)
            box(hull, (10.6, 1.0, 3.0), face @ move(0, 0.1, 0), 0.2, SECONDARY)
            for part, code, lift in ((blue, STRIP, 0.80), (white, LAMP, 0.72)):
                plate(part, Plane(face), [(-0.95, -4.6), (0.95, -4.6), (0.95, 4.6), (-0.95, 4.6)], [(0, 0.3, 0), (0, lift, 0), (0.25, lift + 0.2, 0)], RUBBER, codes=[RUBBER, code], fill_code=code, emit=1.0)
            for x in (-3.0, 0.0, 3.0):  # guard bars over the lamp
                slab(hull, (0.35, 0.4, 2.7), face @ move(x, 1.15, 0), BARE)
        # The lamp also shines into the ring, where the ship goes through.
        inner = Plane(matrix(middle - out * 2.2, way, -out, vec(0, 0, 1)))
        for part, code, lift in ((blue, STRIP, 0.36), (white, LAMP, 0.28)):
            plate(part, inner, [(-0.6, -5.2), (0.6, -5.2), (0.6, 5.2), (-0.6, 5.2)], [(0, 0.0, 0), (0, lift, 0)], RUBBER, fill_code=code, emit=0.9)
        # Knots: a drum with a lightning rod that ends in copper, burnt by the last strikes
        d = unit(p)
        lathe(hull, [(-3.0, 2.6), (-2.6, 3.2), (-1.0, 3.3), (-0.8, 2.9), (0.8, 2.9), (1.0, 3.3), (2.6, 3.2), (3.0, 2.6)], look(p, (0, 0, 1)), 10, codes=[BARE, PRIMARY, BARE, RUBBER, BARE, PRIMARY, BARE], wear=[1, 1, 1, 0, 0, 1, 1, 1])
        rod = look(p + d * 2.6, d, (0, 0, 1))
        tall = 3.8 if k % 2 else 2.8
        lathe(hull, [(0, 1.2), (0.6, 1.2), (0.7, 0.7), (1.3, 0.7), (1.4, 1.1), (1.7, 1.1), (1.8, 0.6), (2.3, 0.5), (tall, 0.12)], rod, 6, codes=[SECONDARY, BARE, RUBBER, BARE, BARE, BARE, HOT, HOT], wear=[0, 1, 0, 0, 1, 1, 0, 0, 0], cap=(False, True))
    for k in (2, 7):
        middle = (corner(k) + corner(k + 1)) / 2
        out = unit(middle)
        box(hull, (5, 3, 3.6), matrix(middle + out * 3.4, vec(-out[1], out[0], 0), out, vec(0, 0, 1)), 0.4, SECONDARY)
    model.pivot("lamps_blue", (0, 0, 0))
    model.pivot("lamps_white", (0, 0, 0))
    model.finish(ao_distance=5, ao_samples=64)


MODELS = {"station_lighthouse": lighthouse, "prop_probe": probe, "gas_collector": collector, "prop_storm_gate": gate}
wanted = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else list(MODELS)
for name in wanted:
    MODELS[name]()
