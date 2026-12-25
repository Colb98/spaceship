"""Builds the civil ships that need protection: a container freighter and a tanker of 96 m.

    /Applications/Blender.app/Contents/MacOS/Blender --background --python art/scripts/ship_freighter.py [-- name ...]

Both share the hull: a bridge like that of a tug in front, a spine with racks, two engine pods.
`cargo_1` to `cargo_3` and `engine_l/r` are parts that burst one by one, so the racks and pylons
under them are finished. Volumes: src/gameplay/Freighter.ts.
"""

import math
import os
import sys

import numpy as np

sys.dont_write_bytecode = True
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from shipkit import (  # noqa: E402
    ACCENT, BARE, DECAL_ACCENT, DECAL_DARK, DECAL_LIGHT, ENGINE, FOIL, HIDDEN, HOT, LAMP, LENS, MACHINERY, PRIMARY, RUBBER, SECONDARY, SIGNAL,
    UPRIGHT, Geo, Loft, Model, Plane, Tube, box, decal, lathe, look, matrix, move, panel_grid, pipe, plate, port, prism, profile,
    rotate, seam, skin, slab, vec, vent,
)  # fmt: skip
from stationkit import Beam, dish, mast, quad, railing_lights, ring_light, strip_plate, windows  # noqa: E402

CARGO_Z = (16.0, -2.0, -20.0)
RACKS = (24.8, 7.0, -11.0, -28.8)


def both(geo, build):
    one = Geo()
    build(one)
    geo.add(one)
    geo.add(one.mirrored())


def bridge(hull, rng):
    """Deck house of a tug: a slanted face with a band of windows, light under the brow."""
    house = Loft(
        [
            (24.5, [(4.5, 9.0), (7.2, 6.6), (7.2, -3.4), (4.2, -6.0)]), (31, [(5.0, 11.4), (7.9, 8.6), (7.9, -4.0), (4.6, -6.8)]), (38.0, [(4.8, 11.4), (7.7, 8.4), (7.4, -3.4), (4.2, -6.0)]),
            (41.2, [(4.2, 7.6), (6.4, 5.2), (6.0, -2.2), (3.4, -4.6)]), (43.4, [(3.2, 3.6), (4.6, 2.2), (4.4, -1.4), (2.6, -3.0)]),
        ],
    )  # fmt: skip
    skin(hull, house, -0.28, [24.6, 28, 31, 34.5, 38, 39.6, 41.2, 43.3], MACHINERY)

    def spec(bay, facet):
        code = PRIMARY if facet in (0, 6, 7) else SECONDARY if facet in (2, 3, 4) else (PRIMARY, ACCENT, PRIMARY, PRIMARY)[bay % 4]
        if bay == 1 and facet == 7:
            return None
        out = {"code": code, "height": 0.14 + 0.1 * rng.random(), "bevel": 0.05, "support": 0, "db": None, "tone": float(np.clip(rng.normal(0.5, 0.2), 0, 1))}
        if facet in (1, 5) and bay in (2, 3):
            out["split"] = 2
        return out

    panel_grid(hull, house, [seam(z, [0, 0, 0, 0]) for z in (43.2, 41.2, 38.0, 34.4, 30.6, 24.7)], range(8), spec, gap=0.07, da=None, db=None)
    # Windows: one band that wraps around the brow
    for facet, count in ((7, 7), (0, 2), (6, 2)):
        for k in range(count):
            b0, b1 = facet + (k + 0.12) / count, facet + (k + 0.88) / count
            plate(hull, house, [(38.35, b0), (40.9, b0), (40.9, b1), (38.35, b1)], [(0, -0.1, 0), (0, 0.42, 0.6), (0.06, 0.46, 1), (0.16, 0.44, 0.3), (0.2, 0.34, 0)], SECONDARY,
                  fill_code=LAMP, emit=float(rng.uniform(0.25, 0.65)))  # fmt: skip
    prism(hull, [(-2.2, -7.8), (1.4, -7.4), (2.6, -4.4), (2.6, 4.4), (1.4, 7.4), (-2.2, 7.8)], 0.8, move(0, 11.7, 37.4), 0.12, SECONDARY)
    for s in (1, -1):
        surface = Plane(matrix(vec(s * 7.9, 2.2, 33), vec(0, -s, 0), vec(s, 0, 0), vec(0, 0, 1)))
        windows(hull, surface, [(a, b) for a in np.arange(-5.5, 4.2, 1.1) for b in (-3.6, -2.4, 1.4)], rng, 0.62, 0.62, 0.32, 0.7)
        strip_plate(hull, surface, [(-7.6, -0.75), (5.2, -0.75), (5.2, -0.35), (-7.6, -0.35)], 0.42, 0.10)
        decal(hull, surface, -0.6, 3.4, 7.2, 3.6, "name", DECAL_DARK, turn=90 if s > 0 else -90, lift=0.34)
        decal(hull, surface, 6.0 - 1.4, 3.6, 2.0, 2.0, "emblem", DECAL_ACCENT, turn=90 if s > 0 else -90, lift=0.34)
        # Search lights and thrusters at the cheeks
        lathe(hull, [(-0.6, 0.62), (0.3, 0.75), (0.5, 0.7), (0.42, 0.6)], look((s * 5.4, -4.6, 41.6), (s * 0.1, -0.1, 1)), 12, SECONDARY, wear=[0, 1, 1, 0], cap=(True, False))
        lathe(hull, [(0.2, 0.6), (0.40, 0.56), (0.46, 0)], look((s * 5.4, -4.6, 41.6), (s * 0.1, -0.1, 1)), 12, LAMP, emit=[0.7, 0.8, 1], cap=(False, False))
        box(hull, (1.6, 2.2, 3.2), move(s * 8.3, -1.6, 28.4), 0.2, SECONDARY)
        for y in (0.7, -0.7):
            lathe(hull, [(0, 0.22), (0.55, 0.46), (0.55, 0.38), (0.15, 0.18)], look((s * 9.0, -1.6 + y, 28.4), (s, 0, 0)), 10, HOT, cap=(True, True))
    # Docking port in the nose, dish and masts on the roof
    lathe(hull, [(0, 2.3), (1.1, 2.3), (1.3, 2.1), (1.3, 1.5), (0.7, 1.35), (0.7, 0)], move(0, 0.3, 43.0), 20, codes=[SECONDARY, BARE, ACCENT, RUBBER, BARE], wear=[0, 1, 1, 1, 0, 0], cap=(False, False))
    box(hull, (5.4, 1.4, 6.4), move(0, 12.2, 30.4), 0.2, SECONDARY)
    dish(hull, (2.0, 15.2, 29.4), (0.3, 0.7, 0.7), 2.0)
    mast(hull, (-2.0, 12.8, 31.5), 6.5, 0.14, 3)
    mast(hull, (-1.0, 12.8, 28.6), 4.0, 0.10, 2)
    vent(hull, move(0, 9.6, 26.4) @ rotate("x", -14), 2.6, 6.2, 5, SECONDARY, BARE, height=0.3)
    for x in (-1.8, 1.8):
        lathe(hull, [(0, 0.2), (0.3, 0.2), (0.45, 0)], move(x, 12.1, 38.6) @ UPRIGHT, 8, SIGNAL, emit=[1, 1, 1], cap=(False, False))


def spine(hull, rng):
    keel = Beam((0, 0, -31), (0, 0, 27), 4.4, 4.6, chamfer=1.5)
    keel.build(hull, 9, lambda bay, f: None if (bay * 3 + f) % 7 == 0 else (PRIMARY if f in (0, 6, 7) else SECONDARY), rng, inset=0.25, gap=0.08)
    for facet in (0, 6, 2, 4):
        keel.strip(hull, facet, 1.0, 57.0, 0.22, share=0.5)
    for x, y, r in ((2.9, 5.0, 0.42), (-2.9, 5.0, 0.42), (1.9, 5.25, 0.26), (-1.6, 5.2, 0.32), (3.4, -4.9, 0.5), (-3.4, -4.9, 0.5)):
        pipe(hull, [(x, y, -30), (x, y, 26)], r, 8, (BARE, HOT, ACCENT)[int(abs(x) * 10) % 3])
    walk = Plane(move(0, 4.8, 0))
    slab(hull, (1.8, 0.16, 56), move(0, 5.5, -2), BARE)
    railing_lights(hull, walk, -28, 25, 0.0, 14, 0.32, lift=0.82)
    # Racks across the spine: they stay when the load is gone
    for i, z in enumerate(RACKS):
        shape = [(-1.0, -13.8), (1.0, -13.8), (1.0, 13.8), (-1.0, 13.8)]
        for y, h in ((7.2, 0.9), (-10.8, 1.1)):
            prism(hull, shape, h, move(0, y, z), 0.14, SECONDARY)
        for x in (-13.4, -7.0, 7.0, 13.4):
            box(hull, (1.0, 18.4, 1.4), move(x, -1.8, z), 0.14, PRIMARY if abs(x) > 10 else SECONDARY)
            for y in (6.2, -9.6):
                box(hull, (1.7, 1.7, 1.9), move(x, y, z), 0.2, BARE)
        for s in (1, -1):
            pipe(hull, [(s * 4.2, 4.2, z), (s * 12.8, 6.6, z)], 0.4, 6, BARE)
            pipe(hull, [(s * 4.2, -4.2, z), (s * 12.8, -10.0, z)], 0.4, 6, BARE)
            edge = Plane(matrix(vec(s * 14.0, -1.8, z), vec(0, 0, -s), vec(s, 0, 0), vec(0, 1, 0)))
            strip_plate(hull, edge, [(-7.6, -0.22), (7.4, -0.22), (7.4, 0.22), (-7.6, 0.22)], 0.2, 0.08)
            top = Plane(move(s * 10.2, 7.66, z))
            decal(hull, top, 0, 0, 5.6, 1.3, "hazard", DECAL_ACCENT, turn=0, lift=0.03)
        # Latches that hold the containers, on both faces
        for x in (-10.2, 10.2):
            for y in (4.4, -7.8):
                slab(hull, (3.2, 0.5, 2.9), move(x, y, z), BARE)


def stern(hull, rng):
    block = Loft([(-41, [(3.4, 5.4), (6.0, 3.2), (6.0, -2.4), (3.4, -4.6)]), (-36, [(4.6, 7.0), (7.6, 4.4), (7.6, -3.6), (4.4, -6.2)]), (-29.6, [(4.6, 6.6), (7.2, 4.2), (7.2, -3.6), (4.4, -6.0)])])
    skin(hull, block, -0.25, [-40.9, -38, -36, -33, -29.7], MACHINERY)
    panel_grid(hull, block, [seam(z, [0] * 4) for z in (-29.8, -33.0, -36.0, -40.8)], range(8),
               lambda bay, f: {"code": PRIMARY if f in (0, 6, 7) else SECONDARY, "height": 0.2, "bevel": 0.05, "support": 0, "db": None, "tone": float(rng.uniform(0.3, 0.7))}, gap=0.08, da=None,
               db=None)  # fmt: skip
    aft = Plane(matrix(vec(0, 0.4, -41), vec(1, 0, 0), vec(0, 0, -1), vec(0, 1, 0)))
    vent(hull, aft.m @ move(0, 0.1, 2.0), 3.0, 7.0, 5, SECONDARY, HOT, height=0.4)
    decal(hull, aft, -2.0, 0, 6.4, 1.8, "chevrons", DECAL_ACCENT, turn=180, lift=0.08)
    for s in (1, -1):
        # Pylons with fuel lines: finished stumps when a pod is gone
        for z, w in ((-34.2, 2.0), (-38.6, 1.5)):
            pylon = Beam((s * 5.8, 2.2, z), (s * 8.4, 2.2, z), w, 1.5, chamfer=0.4)
            skin(hull, pylon.loft, 0, 2, SECONDARY)
        lathe(hull, [(-0.8, 2.6), (-0.4, 3.0), (0.2, 3.0), (0.4, 2.7), (0.4, 1.2), (0, 1.0), (0, 0)], look((s * 7.8, 2.2, -36.4), (s, 0, 0)), 16,
              codes=[SECONDARY, BARE, SECONDARY, HOT, RUBBER, MACHINERY], wear=[0, 1, 1, 1, 0.5, 0, 0], cap=(False, False))  # fmt: skip
        # Radiators above and below the stern
        for y, turn in ((9.6, 24), (-8.6, 156)):
            fin = move(s * 4.6, y * 0.8, -35.4) @ rotate("z", -s * turn) @ rotate("z", 90)
            prism(hull, [(-4.6, -1), (3.4, -1), (2.2, 6.2), (-4.6, 6.2)], 0.28, fin, 0.07, SECONDARY)
            for side in (1, -1):
                face = Plane(fin @ move(0, side * 0.14, 0) @ (np.eye(4) if side > 0 else rotate("z", 180)))
                for k in range(4):
                    plate(hull, face, [(-4.3 + k * 1.72, side * 0.2), (-4.3 + k * 1.72 + 1.6, side * 0.2), (-4.3 + k * 1.72 + 1.6 - (0.4 if k == 3 else 0), side * 5.8), (-4.3 + k * 1.72, side * 5.8)],
                          [(0, -0.02, 0), (0, 0.06, 0.5), (0.04, 0.09, 0.6)], LENS, tone=0.4 + 0.2 * (k % 2))  # fmt: skip


def engine(geo, s, rng):
    m = matrix(vec(s * 12, 2, 0), vec(1, 0, 0), vec(0, 1, 0), vec(0, 0, 1))
    shape = Tube(lambda z: 5.7 - 1.5 * np.clip((z + 34.5) / 5, 0, 1) ** 1.8 - 0.9 * np.clip((-42.5 - z) / 4, 0, 1), m)
    zs = [-46.6, -44, -42.5, -38, -34.5, -32.5, -30.4, -29.4]
    lathe(geo, [(z, float(shape.radius(np.array([z]))[0]) - 0.28) for z in zs], m, 28, MACHINERY, cap=(True, True))
    for ring, (z0, z1) in enumerate(((-46.4, -43.6), (-43.4, -39.4), (-39.2, -35.0), (-34.8, -30.4))):
        for k in range(10):
            code = (HOT, PRIMARY, ACCENT if k % 5 == 0 else PRIMARY, SECONDARY)[ring]
            if ring == 1 and k % 5 == 2:
                continue
            plate(geo, shape, [(z0, k * 36 + 0.8), (z1, k * 36 + 0.8), (z1, k * 36 + 35.2), (z0, k * 36 + 35.2)], profile(0.12 + 0.1 * rng.random(), 0.05, base=-0.3, support=0), code,
                  da=2.0, db=12, tone=float(np.clip(rng.normal(0.5, 0.2), 0, 1)))  # fmt: skip
    ring_light(geo, m, 5.7, -43.5, 0.24, 28)
    ring_light(geo, m, 5.65, -34.9, 0.24, 28)
    # Nozzle with a ring of vanes, burning gas inside
    lathe(geo, [(-46.2, 4.2), (-46.8, 4.7), (-50.4, 5.3), (-50.6, 5.1), (-50.4, 4.8), (-47.4, 3.7), (-45.8, 3.4)], m, 28, codes=[SECONDARY, HOT, BARE, BARE, HOT, HOT], wear=[0, 0.5, 1, 1, 1, 0, 0],
          cap=(False, False), tone=0.7)  # fmt: skip
    lathe(geo, [(-46.6, 3.9), (-47.4, 3.72), (-46.9, 1.9), (-46.8, 0)], m, 28, codes=[HIDDEN, ENGINE, ENGINE], emit=[0.4, 0.45, 0.9, 1], cap=(False, False))
    for k in range(12):
        t = 2 * math.pi * k / 12
        out = vec(math.cos(t), math.sin(t), 0)
        slab(geo, (0.22, 0.7, 3.8), matrix(vec(s * 12, 2, -48.6) + out * 5.25, np.cross(out, (0, 0, 1)), out, vec(0, 0, 1)), SECONDARY)
    lathe(geo, [(-29.6, 3.9), (-28.6, 3.3), (-28.2, 2.3), (-28.2, 1.4), (-28.9, 1.2), (-28.9, 0)], m, 24, codes=[SECONDARY, SECONDARY, BARE, RUBBER, LENS], wear=[0, 1, 1, 1, 0, 0], cap=(False, False))
    for angle in (90 - s * 62, 270 + s * 62):
        pod = shape.frame(-37, angle, 0.1)
        box(geo, (2.6, 1.6, 7.6), pod @ move(0, 0.4, 0), 0.24, SECONDARY)
        vent(geo, pod @ move(0, 1.2, 0.4), 4.0, 1.8, 6, SECONDARY, HOT, height=0.14)
    decal(geo, shape, -37.2, 90 - s * 90 if s > 0 else 180, 3.6, 1.8, "02" if s > 0 else "01", DECAL_DARK, turn=-90 if s > 0 else 90, lift=0.24, steps=(2, 2))
    lathe(geo, [(-1.6, 2.5), (1.6, 2.5)], look((s * 7.6, 2.2, -36.4), (1, 0, 0)), 12, SECONDARY)


def container(geo, at, size, code, rng, name=None, s=1):
    """Freight container with ribbed walls, corner castings and doors."""
    x, y, z = size
    m = move(*at)
    tone = float(np.clip(rng.normal(0.5, 0.25), 0, 1))
    slab(geo, (x - 0.3, y - 0.3, z - 0.3), m, code, tone)
    for dx in (-1, 1):
        for dy in (-1, 1):
            slab(geo, (0.34, 0.34, z), m @ move(dx * (x / 2 - 0.17), dy * (y / 2 - 0.17), 0), code, tone)
    for dz in (-1, 1):
        slab(geo, (x, y, 0.34), m @ move(0, 0, dz * (z / 2 - 0.17)), code, tone)
        for dx in (-1, 1):
            for dy in (-1, 1):
                slab(geo, (0.5, 0.5, 0.42), m @ move(dx * (x / 2 - 0.2), dy * (y / 2 - 0.2), dz * (z / 2 - 0.14)), BARE)
    # Ribs only where somebody can see them: on the outer wall
    count = 11
    for k in range(count):
        dz = (k + 0.5) / count * (z - 1.0) - (z - 1.0) / 2
        slab(geo, (0.26, y - 0.7, (z - 1.0) / count * 0.5), m @ move(s * (x / 2 - 0.10), 0, dz), code, tone)
    if name:
        wall = Plane(m @ matrix(vec(s * (x / 2 + 0.04), 0, 0), vec(0, -s, 0), vec(s, 0, 0), vec(0, 0, 1)))
        plate(geo, wall, [(-2.6, -1.4), (2.6, -1.4), (2.6, 1.4), (-2.6, 1.4)], [(0, -0.2, 0), (0, 0.04, 0.5), (0.04, 0.07, 0.8)], code, tone=min(1, tone + 0.2))
        decal(geo, wall, 0, 0, 4.6, 2.3, name, DECAL_LIGHT if code == SECONDARY else DECAL_DARK, turn=90 if s > 0 else -90, lift=0.09)


def boxes(geo, z, index, rng):
    """One bay of containers: two stacks on each side of the spine, four high."""
    names = ["name", "bay", "03", "danger", "05", "07", "notes_a", "02"]
    codes = [PRIMARY, ACCENT, SECONDARY, PRIMARY, BARE, ACCENT, PRIMARY, SECONDARY]
    pick = 0
    for s in (1, -1):
        for row in range(4):
            y = -9.7 + row * 5.0
            for column, (x, w) in enumerate(((7.4, 3.9), (12.2, 5.4))):
                if row == 3 and column == 1 and (index + (s > 0)) % 2 == 0:
                    continue  # gaps in the stack
                pick += 1 + int(rng.integers(3))
                code = codes[pick % len(codes)]
                label = names[(pick + index) % len(names)] if column == 1 and rng.random() < 0.75 else None
                if row in (1, 2) and column == 0:
                    slab(geo, (w, 4.7, 15.4), move(s * x, y, z), code)
                    continue
                container(geo, (s * x, y, z), (w, 4.75, 15.4), code, rng, label, s)
        for dz in (-5.2, 5.2):  # lashing straps
            slab(geo, (0.22, 20.0, 0.7), move(s * 15.0, -2.2, z + dz), RUBBER)
        lamp = Plane(matrix(vec(s * 15.05, -12.3, z), vec(0, 1, 0), vec(s, 0, 0), vec(0, 0, 1)))
        quad(geo, lamp, 0, 0, 0.5, 3.0, LAMP, 0.7, 0.08)


def tanks(geo, z, index, rng):
    """One bay of a tanker: two pressure tanks in foil, in cradles."""
    for s in (1, -1):
        at = vec(s * 9.0, -1.6, z)
        up = look(at, (0, 1, 0), (0, 0, 1))
        r = 7.6
        shape = Tube(lambda h: r * np.sqrt(np.clip(1 - np.clip((np.abs(h) - 2.0) / 7.4, 0, 1) ** 2, 0.0, 1)), up)
        ends = np.array([-9.3, -8.6, -7.4, -5.4, -3.6, -2.0, 0, 2.0, 3.6, 5.4, 7.4, 8.6, 9.3])
        lathe(geo, [(h, max(float(shape.radius(np.array([h]))[0]) - 0.16, 0.6)) for h in ends], up, 28, MACHINERY)
        for h0, h1, code in ((-8.4, -5.6, SECONDARY), (-5.4, -2.1, PRIMARY), (2.1, 5.4, PRIMARY), (5.6, 8.4, SECONDARY)):
            for k in range(8):
                plate(geo, shape, [(h0, k * 45 + 0.6), (h1, k * 45 + 0.6), (h1, k * 45 + 44.4), (h0, k * 45 + 44.4)], profile(0.12, 0.04, base=-0.2, support=0), FOIL if code == PRIMARY and k % 4 == 1 else code,
                      da=1.8, db=22.5, tone=float(np.clip(rng.normal(0.5, 0.2), 0, 1)))  # fmt: skip
        ring_light(geo, up, 7.6, 0.0, 0.26, 28)
        lathe(geo, [(-1.7, 7.4), (-1.6, 7.95), (-0.8, 7.95), (-0.7, 7.5), (0.7, 7.5), (0.8, 7.95), (1.6, 7.95), (1.7, 7.4)], up, 28,
              codes=[SECONDARY, SECONDARY, SECONDARY, None, SECONDARY, SECONDARY, SECONDARY], wear=[0, 1, 1, 0, 0, 1, 1, 0], cap=(False, False))  # fmt: skip
        for d in (1, -1):
            port(geo, look(at + (0, d * 9.2, 0), (0, d, 0), (0, 0, 1)) @ rotate("x", 90), 1.3, BARE, depth=0.3, height=0.5, sides=14)
            pipe(geo, [at + (0, d * 9.0, 0), at + (-s * 2.6, d * 10.0, 0), at + (-s * 5.4, d * 8.4, 0), at + (-s * 5.6, d * 6.4, 0)], 0.42, 8, HOT, smooth=1)
        decal(geo, shape, 3.7, 90 - 0 if s > 0 else 90, 5.0, 2.5, ("fuel", "danger", "fuel")[index], DECAL_DARK, turn=0, lift=0.18, steps=(5, 2))
        for dz in (-6.2, 6.2):
            box(geo, (2.0, 15.0, 1.0), move(s * 9.0, -1.8, z + dz * 1.17), 0.16, SECONDARY)
        # Valves and a lamp at the outer side
        box(geo, (1.2, 3.0, 2.6), move(s * 16.6, -1.6, z), 0.18, ACCENT)
        lathe(geo, [(0, 0.25), (0.25, 0.25), (0.4, 0)], look((s * 17.2, 0.6, z), (s, 0, 0)), 8, LAMP, emit=[1, 1, 1], cap=(False, False))


def build(name, load, seed):
    model = Model(name)
    rng = np.random.default_rng(seed)
    hull = model.part("hull")
    bridge(hull, rng)
    spine(hull, rng)
    stern(hull, rng)
    for i, z in enumerate(CARGO_Z):
        load(model.part(f"cargo_{i + 1}"), z, i, rng)
    for s, side in ((1, "r"), (-1, "l")):
        engine(model.part(f"engine_{side}"), s, rng)
        model.point(f"exhaust_{side}", (s * 12, 2, -50.4), (0, 0, -1), 4.2)
        model.point(f"smoke_engine_{side}", (s * 12, 8, -40), (0, 1, 0), 3)
        model.point(f"beacon_rack_{side}", (s * 14.4, 7.8, -28.8), (0, 1, 0))
    for i, z in enumerate(CARGO_Z):
        model.point(f"smoke_cargo_{i + 1}", (0, 8, z), (0, 1, 0), 4)
    model.point("beacon_bridge", (0, 19.2, 31.5), (0, 1, 0))
    model.point("beacon_stern", (0, 6.6, -40.5), (0, 0.4, -1))
    model.point("light_bridge", (0, 8, 50), (0, 0, 1), 40)
    model.point("smoke_hull", (0, 8, 20), (0, 1, 0), 4)
    for part, geo in model.parts.items():
        print(f"    {part:<18}{geo.triangles():>7}")
    model.finish(ao_distance=6, ao_samples=64)


MODELS = {"ship_freighter": (boxes, 96), "ship_tanker": (tanks, 97)}
wanted = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else list(MODELS)
for name in wanted:
    build(name, *MODELS[name])
