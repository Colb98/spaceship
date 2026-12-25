"""Builds the repair yard: an open dry dock in front of a tall hub.

    /Applications/Blender.app/Contents/MacOS/Blender --background --python art/scripts/station_repair.py

Four hexagonal arches carry amber neon and work lights over a landing pad. Ships come in along
-Z through the arches, stop on the pad under four robot arms, and leave towards +Z. The hub
behind has the living quarters, a control tower that looks over the dock, and side girders with
workshops, containers and radiators.
"""

import math
import os
import sys

import numpy as np

sys.dont_write_bytecode = True
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from shipkit import (  # noqa: E402
    ACCENT, BARE, DECAL_ACCENT, DECAL_DARK, DECAL_LIGHT, ENGINE, LAMP, MACHINERY, PRIMARY, RUBBER, SECONDARY,
    SIGNAL, UPRIGHT, Geo, Model, Plane, Tube, box, decal, lathe, matrix, move, pipe, plate, port, prism,
    profile, rotate, slab, vec, vent,
)  # fmt: skip
from stationkit import (  # noqa: E402
    Beam, container, dish, drum, lid, mast, quad, radiator, railing_lights, ring_light, robot_arm,
    strip_plate, truss, windows,
)  # fmt: skip

model = Model("station_repair")
hull = model.part("hull")
rng = np.random.default_rng(21)
FLOOR = -13.0


def mirrored(build):
    """Builds the right side and adds its mirror image."""
    geo = Geo()
    build(geo)
    hull.add(geo)
    hull.add(geo.mirrored())


# --- landing pad ----------------------------------------------------------------------------


def pad():
    slab_shape = [(-6, -20), (4, -23), (82, -23), (92, -14), (92, 14), (82, 23), (4, 23), (-6, 20)]
    prism(hull, slab_shape, 4.0, move(0, FLOOR - 2.2, 0), 0.3, SECONDARY, side_code=MACHINERY)
    prism(hull, [(z * 0.94 + 2, x * 0.8) for z, x in slab_shape], 3.0, move(0, FLOOR - 5.4, 0), 0.4, MACHINERY)
    deck = Plane(move(0, FLOOR - 0.2, 0))
    # Deck plates around a round lift platform
    for i in range(6):
        for j in range(4):
            z0, x0 = 6 + i * 12.6, -20 + j * 10
            code = PRIMARY if j in (0, 3) else SECONDARY
            if 18 < z0 + 6 < 66 and -11 < x0 + 5 < 11:
                continue
            plate(hull, deck, [(z0 + 0.1, x0 + 0.1), (z0 + 12.5, x0 + 0.1), (z0 + 12.5, x0 + 9.9), (z0 + 0.1, x0 + 9.9)],
                  profile(0.16, 0.05, support=0), code, tone=float(rng.random()))  # fmt: skip
    m = move(0, FLOOR - 0.2, 42) @ UPRIGHT
    lathe(hull, [(-0.1, 9.9), (0.32, 9.9), (0.36, 9.8), (0.36, 8.9), (0.18, 8.8), (0.18, 8.3), (0.30, 8.2), (0.30, 0.0)], m, 48,
          codes=[SECONDARY, BARE, ACCENT, SECONDARY, RUBBER, SECONDARY, SECONDARY], cap=(False, False))  # fmt: skip
    lathe(hull, [(0.1, 8.75), (0.24, 8.72), (0.24, 8.40), (0.1, 8.37)], m, 48, 20, emit=[1, 1, 1, 1], cap=(False, False))
    top = Plane(move(0, FLOOR + 0.12, 42))
    decal(hull, top, 0.0, 0.0, 9.0, 4.5, "01", DECAL_ACCENT, turn=180, lift=0.02)
    for a in range(0, 360, 45):
        c, s = math.cos(math.radians(a)), math.sin(math.radians(a))
        quad(hull, top, 7.5 * c, 7.5 * s, 0.7, 0.7, LAMP, 0.9, 0.02)
    # Hazard border, guide lights along the approach
    for x in (-21.3, 21.3):
        for i in range(8):
            decal(hull, deck, 8 + i * 9.4, x, 9.2, 1.7, "hazard", DECAL_ACCENT, turn=90, lift=0.05)
        strip_plate(hull, deck, [(5, x - 1.45), (81, x - 1.45), (81, x - 0.95), (5, x - 0.95)], 0.30, 0.10)
    for z in (75, 68.5, 62):
        for x in (-5, 5):
            decal(hull, deck, z, x, 4.4, 2.2, "chevrons", DECAL_LIGHT, turn=180 + 90, lift=0.19)
    edge = Plane(matrix(vec(0, FLOOR - 2.2, 92.0), vec(1, 0, 0), vec(0, 0, 1), vec(0, -1, 0)))
    strip_plate(hull, edge, [(-0.5, -13), (0.3, -13), (0.3, 13), (-0.5, 13)], 0.35, 0.12)
    decal(hull, edge, 1.1, 0, 5.2, 1.4, "dock", DECAL_LIGHT, turn=180, lift=0.03)
    railing_lights(hull, deck, 10, 80, 18.6, 12)
    railing_lights(hull, deck, 10, 80, -18.6, 12)


# --- arches ---------------------------------------------------------------------------------


def arches():
    half = [(24.0, FLOOR - 3.0), (34.0, 2.0), (27.0, 19.0), (11.0, 27.0)]

    def beam_code(bay, facet):
        if facet in (0, 6, 7):
            return PRIMARY if bay != 1 else ACCENT
        return SECONDARY if facet != 3 else None

    for index, z in enumerate((6.0, 30.0, 54.0, 78.0)):
        geo = Geo()
        for i in range(3):
            (x0, y0), (x1, y1) = half[i], half[i + 1]
            out = vec(y1 - y0, -(x1 - x0), 0)
            out = out if out[0] > 0 else -out
            beam = Beam((x0, y0, z), (x1, y1, z), 2.3, 1.7, up=out).build(geo, 3, beam_code, rng)
            # Neon on the inner face, facing the ship, and on the outer edge for those who approach
            beam.strip(geo, 3, 1.4, beam.length - 1.4, 0.55)
            if index == 3:
                beam.strip(geo, 1, 1.8, beam.length - 1.8, 0.45, share=0.5)
                beam.strip(geo, 5, 1.8, beam.length - 1.8, 0.45, share=0.5)
        for x, y in half[1:]:
            box(geo, (4.2, 4.2, 5.4), move(x, y, z) @ rotate("z", 45 if x > 30 else 30), 0.5, SECONDARY)
            box(geo, (5.0, 1.6, 2.2), move(x, y, z) @ rotate("z", 45 if x > 30 else 30), 0.3, ACCENT)
        # Work lights
        for x, y, turn in ((29.2, 13.6, 142), (18.0, 22.0, 164)):
            lamp = move(x, y, z + 3.0) @ rotate("z", turn)
            box(geo, (2.4, 0.7, 1.2), lamp, 0.12, SECONDARY)
            quad(geo, Plane(lamp @ move(0, 0.36, 0)), 0, 0, 2.0, 0.8, LAMP, 0.95)
        hull.add(geo)
        hull.add(geo.mirrored())
        Beam((-11.5, 27.0, z), (11.5, 27.0, z), 2.3, 1.7).build(hull, 3, beam_code, rng).strip(hull, 3, 1.4, 21.6, 0.55)

    def rails(geo):
        for x, y, w in ((34.0, 2.0, 1.1), (27.0, 19.0, 0.9)):
            beam = Beam((x, y, 2.0), (x, y, 82.0), w, w, up=(1, 0.4, 0))
            beam.build(geo, 6, lambda bay, f: SECONDARY if f != 7 else PRIMARY, rng)
        truss(geo, (11.0, 27.0, 3.0), (11.0, 27.0, 81.0), 2.0, 13, 0.22, 0.12)
        for y in (-3.0, 4.6):
            pipe(geo, [(35.4, y, 4), (35.4, y, 80)], 0.35, 8, BARE)
        # Service galleries with lights between the arches
        for z0 in (18.0, 42.0, 66.0):
            box(geo, (3.4, 3.6, 15.0), move(37.6, 1.6, z0), 0.35, PRIMARY, tone=float(rng.random()))
            wall = Plane(matrix(vec(39.35, 1.6, z0), vec(0, -1, 0), vec(1, 0, 0), vec(0, 0, 1)))
            windows(geo, wall, [(a, b) for a in np.linspace(-6.4, 6.4, 15) for b in (-0.7, 0.8)], rng)
            inner = Plane(matrix(vec(35.85, 1.6, z0), vec(0, 1, 0), vec(-1, 0, 0), vec(0, 0, 1)))
            windows(geo, inner, [(a, 0.7) for a in np.linspace(-6.4, 6.4, 13)], rng, lit=0.9)

    mirrored(rails)
    # Travelling crane under the roof
    Beam((-11.0, 24.4, 46.0), (11.0, 24.4, 46.0), 1.3, 1.0).build(
        hull, 5, lambda bay, f: ACCENT if bay % 2 else SECONDARY, rng
    )
    box(hull, (4.4, 2.6, 4.0), move(3.0, 22.6, 46.0), 0.3, SECONDARY)
    pipe(hull, [(3.0, 21.4, 46), (3.0, 12.0, 46)], 0.16, 6, BARE)
    box(hull, (1.6, 1.4, 1.6), move(3.0, 11.6, 46), 0.2, ACCENT)


def arms():
    def pair(geo):
        for z, out in ((27.0, 1), (58.0, -1)):
            box(geo, (5.0, 2.4, 5.0), move(17.5, FLOOR + 1.0, z), 0.4, SECONDARY)
            robot_arm(geo, (17.5, FLOOR + 3.0, z), (18.6, 3.5, z + out * 2), (11.5, 1.2, z + out * 7), (8.2, -3.2, z + out * 9),
                      1.5)  # fmt: skip
        for z in (36.0, 48.0):
            container(geo, move(19.2, FLOOR + 1.6, z), rng)

    mirrored(pair)


# --- hub ------------------------------------------------------------------------------------


def hub():
    m = move(0, 0, -42) @ UPRIGHT  # the local z axis points up
    breaks = [-30, -23, -21, -13, -5, -3, 5, 13, 15, 23, 29]

    def pick(ring, sector):
        if ring in (1, 4, 7):
            return RUBBER  # window bands
        if (ring * 7 + sector * 3) % 11 == 0:
            return None
        if ring in (3, 6) and sector % 6 == 0:
            return ACCENT
        return PRIMARY if ring in (3, 5, 6) else SECONDARY

    def radius(y):
        return 19.0 - 3.2 * np.clip((np.abs(y) - 14) / 15, 0, 1) ** 1.6

    body = drum(hull, m, radius, breaks, 24, pick, rng, sides=48)
    for ring in (1, 4, 7):
        y = (breaks[ring] + breaks[ring + 1]) / 2
        windows(hull, body, [(y + dy, b) for b in np.arange(1.5, 360, 3) for dy in (-0.42, 0.42)], rng, 0.5, 0.5, 0.24, 0.66)
    for y in (-13.0, 13.0):
        ring_light(hull, m, 19.0, y, 0.5, 48)
    ring_light(hull, m, 16.4, 27.2, 0.45, 48)
    # Lower reactor and upper tower
    drum(hull, move(0, 0, -42) @ UPRIGHT, 10.5, [-44, -41, -36, -31], 12, lambda r, s: (SECONDARY, None, PRIMARY)[r], rng, sides=24)
    ring_light(hull, m, 10.5, -36.5, 0.45, 24)
    lathe(hull, [(-47, 3), (-45.5, 6.5), (-44, 9.5)], m, 24, SECONDARY)
    drum(hull, m, 8.5, [29, 33, 35, 39], 12, lambda r, s: (SECONDARY, RUBBER, PRIMARY)[r], rng, sides=24)
    windows(hull, Tube(8.5, m), [(34, b) for b in np.arange(0, 360, 6)], rng, 0.55, 0.9, 0.24, 0.8)
    ring_light(hull, m, 8.5, 38.6, 0.4, 24)
    lid(hull, m, 29.0, 15.4, rng, boxes=9, sides=40)
    lid(hull, m, 39.0, 8.2, rng, boxes=4, sides=24)
    # Control tower: a wedge that looks over the dock
    prism(hull, [(-8, -6), (6, -8), (10, -5), (10, 5), (6, 8), (-8, 6)], 5.0, move(0, 24.5, -24), 0.5, PRIMARY, taper=1.4)
    face = Plane(matrix(vec(0, 24.6, -13.6), vec(1, 0, 0), vec(0, 0.27, 0.96), vec(0, -0.96, 0.27)))
    for i in range(5):
        quad(hull, face, 0.0, -3.6 + i * 1.8, 1.6, 1.3, LAMP, 0.5, 0.12)
    prism(hull, [(-6, -4), (4, -5.5), (7.5, -3), (7.5, 3), (4, 5.5), (-6, 4)], 1.6, move(0, 27.8, -24), 0.3, SECONDARY)
    dish(hull, (6.5, 43.5, -46), (0.6, 0.6, 0.6), 4.2)
    dish(hull, (-6.0, 42.0, -40), (-0.7, 0.35, 0.5), 3.0)
    mast(hull, (0, 38.5, -42), 7.0, 0.3)
    mast(hull, (4, 27.5, -28), 9.0, 0.18, 2)
    # Neck between hub and dock, big enough for a ship's hold
    neck = Beam((0, -7, -26), (0, -7, 7), 13, 8, chamfer=3.2)
    neck.build(hull, 5, lambda bay, f: PRIMARY if f in (0, 6, 7) and bay % 2 else SECONDARY, rng)
    gate = Plane(matrix(vec(0, -7, 7.2), vec(1, 0, 0), vec(0, 0, 1), vec(0, -1, 0)))
    plate(hull, gate, [(-5.2, -10), (4.6, -10), (4.6, 10), (-5.2, 10)], [(0, -0.2, 0), (0, 0.6, 0.7), (0.1, 0.7, 1), (1.0, 0.7, 0.6),
          (1.1, 0.1, 0)], ACCENT, fill_code=SECONDARY)  # fmt: skip
    for i in range(6):
        slab(hull, (17.4, 0.25, 0.35), gate.m @ move(0, 0.25, -3.6 + i * 1.45), BARE)
    strip_plate(hull, gate, [(-6.2, -10), (-5.6, -10), (-5.6, 10), (-6.2, 10)], 0.7, 0.12)
    for x in (-11.4, 11.4):
        decal(hull, gate, 0, x, 6.0, 1.6, "hazard", DECAL_ACCENT, turn=90, lift=0.22)
    sign = neck.loft
    decal(hull, sign, 27.5, 1.5, 8.0, 3.6, "repair", DECAL_DARK, turn=90, lift=0.24)
    decal(hull, sign, 27.5, 5.5, 8.0, 3.6, "repair", DECAL_DARK, turn=-90, lift=0.24)


# --- side girders ---------------------------------------------------------------------------


def sides():
    def right(geo):
        truss(geo, (17, 3, -42), (88, 3, -42), 5.0, 12, 0.40, 0.20)
        for y in (4.4, 1.6):
            pipe(geo, [(18, y, -38.8), (86, y, -38.8)], 0.32, 8, BARE)
        # Workshop module in the middle of the girder
        block = Beam((38, 3, -42), (58, 3, -42), 7.0, 6.0, chamfer=2.0)
        block.build(geo, 4, lambda bay, f: PRIMARY if f in (0, 1, 5, 6, 7) and bay != 2 else SECONDARY, rng)
        for facet in (1, 5):
            windows(geo, block.loft, [(z, facet + s) for z in np.arange(1.6, 19, 1.05) for s in (0.2, 0.32, 0.68, 0.8)], rng,
                    0.5, 0.5, 0.26, 0.55)  # fmt: skip
            block.strip(geo, facet, 1.0, 19.0, 0.4, share=0.5)
        # Containers racked under the girder
        for i in range(4):
            for j in range(2):
                if rng.random() < 0.85:
                    container(geo, move(64.5 + i * 3.1, -2.2 - j * 3.1, -42) @ rotate("y", 0), rng)
        slab(geo, (13.5, 0.4, 7.0), move(69, -0.5, -42), SECONDARY)
        # Radiators hang at the end, like sails
        spine = Beam((86, 3, -58), (86, 3, -26), 1.8, 1.8)
        spine.build(geo, 5, lambda bay, f: ACCENT if bay == 2 else SECONDARY, rng)
        spine.strip(geo, 1, 1, 31, 0.4)
        for y in (17.5, -11.5):
            radiator(geo, move(86, y, -42) @ rotate("z", 90) @ rotate("x", 0), 30, 24, 7)
        model_point(geo, (88.5, 3, -42))
        # Bracing back to the hub
        pipe(geo, [(15, 20, -42), (48, 9.5, -42)], 0.45, 7, BARE)
        pipe(geo, [(15, -16, -42), (48, -3.5, -42)], 0.45, 7, BARE)

    mirrored(right)


def model_point(geo, position):
    lathe(geo, [(-0.5, 0.8), (0.1, 0.8), (0.3, 0.55), (0.8, 0.0)], matrix(vec(*position), vec(0, 1, 0), vec(0, 0, 1), vec(1, 0, 0)),
          10, codes=[SECONDARY, SECONDARY, SIGNAL], emit=[1, 1, 1, 1])  # fmt: skip


# --- stern ----------------------------------------------------------------------------------


def stern():
    body = Beam((0, -2, -98), (0, -2, -58), 9, 8, chamfer=3, taper=1.15)
    body.build(hull, 6, lambda bay, f: None if bay == 2 else PRIMARY if f in (0, 6, 7) else SECONDARY, rng)
    # Main thrusters keep the yard in place
    aft = Plane(matrix(vec(0, -2, -98), vec(1, 0, 0), vec(0, 0, -1), vec(0, 1, 0)))
    plate(hull, aft, [(-6, -5), (-3, -8), (3, -8), (6, -5), (6, 5), (3, 8), (-3, 8), (-6, 5)],
          [(0, -0.4, 0), (0, 0.7, 0.7), (0.1, 0.8, 1), (1.0, 0.8, 0.5), (1.2, 0.2, 0)], PRIMARY, fill_code=SECONDARY)  # fmt: skip
    for x in (-3.4, 3.4):
        port(hull, aft.m @ move(x, 0.2, 0), 2.5, SECONDARY, depth=1.4, height=2.2, sides=24, light=ENGINE)
    for x in (-13, 13):
        lid(hull, matrix(vec(x, -4, -96), vec(1, 0, 0), vec(0, 1, 0), vec(0, 0, 1)), 0, 4.0, rng, boxes=0, sides=20, direction=-1)
        shape = drum(hull, matrix(vec(x, -4, -96), vec(1, 0, 0), vec(0, 1, 0), vec(0, 0, 1)), lambda z: 5.4 - 1.6 * np.clip(np.abs(z - 16) / 16 - 0.7, 0, 1) * 2,
                     [0, 5, 16, 27, 32], 10, lambda r, s: (SECONDARY, PRIMARY, PRIMARY, SECONDARY)[r], rng, sides=20)  # fmt: skip
        ring_light(hull, matrix(vec(x, -4, -96), vec(1, 0, 0), vec(0, 1, 0), vec(0, 0, 1)), 5.4, 16, 0.4, 20)
        decal(hull, shape, 21.5, 90 if x > 0 else 90, 4.4, 2.2, "02" if x > 0 else "03", DECAL_DARK, turn=0, lift=0.26)
        box(hull, (6, 1.4, 3.0), move(x * 0.5, -4, -72), 0.2, SECONDARY)
        box(hull, (6, 1.4, 3.0), move(x * 0.5, -4, -88), 0.2, SECONDARY)
    vent(hull, move(0, 7.2 * 0 + 6.2, -80), 14, 8, 12, SECONDARY, BARE, height=0.3)


pad()
arches()
arms()
hub()
sides()
stern()
model.point("dock", (0, -9.5, 42), (0, 0, 1))
model.point("beacon_pad_r", (21, FLOOR + 0.5, 90), (0, 1, 0))
model.point("beacon_pad_l", (-21, FLOOR + 0.5, 90), (0, 1, 0))
model.point("beacon_side_r", (89.3, 3, -42), (1, 0, 0))
model.point("beacon_side_l", (-89.3, 3, -42), (-1, 0, 0))
model.point("beacon_top", (0, 45.6, -42), (0, 1, 0))
model.finish(ao_distance=16, ao_samples=64)
