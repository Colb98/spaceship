"""Builds the fuel station: tanks around a mast inside a broken ring.

    /Applications/Blender.app/Contents/MacOS/Blender --background --python art/scripts/station_fuel.py

Six spherical tanks hang on a tall mast. A ring road runs round them and opens towards +Z, where
two pump arms reach over a small landing platform. Cyan-blue neon marks the tanks, the ring and
the way in. Nothing else in the game is built from spheres, so it is recognised at any distance.
"""

import math
import os
import sys

import numpy as np

sys.dont_write_bytecode = True
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from shipkit import (  # noqa: E402
    ACCENT, BARE, DECAL_DARK, DECAL_LIGHT, LAMP, MACHINERY, PRIMARY, RUBBER, SECONDARY, SIGNAL, UPRIGHT,
    Geo, Model, Plane, Tube, box, decal, lathe, look, matrix, move, pipe, plate, prism, profile, rotate,
    slab, vec,
)  # fmt: skip
from stationkit import (  # noqa: E402
    Beam, container, dish, drum, lid, mast, quad, radiator, railing_lights, ring_light, strip_plate,
    truss, windows,
)  # fmt: skip

model = Model("station_fuel")
hull = model.part("hull")
rng = np.random.default_rng(33)

RING = 68.0
MAST = move(0, 0, -8) @ UPRIGHT


def on_ring(degrees, radius=RING, y=0.0):
    """Point on the ring. 0 degrees is the opening at +Z."""
    t = math.radians(degrees)
    return vec(math.sin(t) * radius, y, math.cos(t) * radius - 8)


# --- mast -----------------------------------------------------------------------------------


def tower():
    breaks = [-46, -38, -30, -28, -20, -10, 0, 2, 12, 20, 22, 30, 38]

    def pick(ring, sector):
        if ring in (2, 6, 9):
            return RUBBER
        if (ring * 5 + sector * 2) % 9 == 0:
            return None
        return PRIMARY if ring in (1, 4, 5, 8, 10) else SECONDARY

    body = drum(hull, MAST, lambda y: 8.0 - 2.4 * np.clip((np.abs(y) - 26) / 16, 0, 1), breaks, 14, pick, rng, sides=28)
    for y in (-29, 1, 21):
        windows(hull, body, [(y + d, b) for b in np.arange(2, 360, 6) for d in (-0.45, 0.45)], rng, 0.5, 0.5, 0.24, 0.62)
    for y in (-37.5, -11, 12.5, 37.4):
        ring_light(hull, MAST, float(body.radius(np.array([y]))[0]), y, 0.45, 28)
    lid(hull, MAST, 38, 5.4, rng, sides=28, boxes=4)
    lid(hull, MAST, -46, 5.4, rng, sides=28, boxes=0, direction=-1)
    lathe(hull, [(-55, 0.2), (-53, 1.4), (-47.4, 1.8), (-47, 3.2)], MAST, 12, BARE)
    mast(hull, (0, 39.2, -8), 15.0, 0.42, 3)
    dish(hull, (4.4, 41.6, -5), (0.7, 0.5, 0.6), 3.2)
    dish(hull, (-4.6, 40.8, -10), (-0.8, 0.4, -0.2), 2.4)


# --- tanks ----------------------------------------------------------------------------------


def tank(angle, y, radius):
    centre = on_ring(angle, 33.0, y)
    m = matrix(centre, vec(1, 0, 0), vec(0, 0, -1), vec(0, 1, 0)) @ np.eye(4)
    m = move(*centre) @ UPRIGHT
    r = radius

    def shape(z):
        return np.sqrt(np.maximum(r * r - np.asarray(z, float) ** 2, 0.05))

    lat = [-0.92, -0.62, -0.24, -0.10, 0.10, 0.24, 0.62, 0.92]

    def pick(ring, _sector):
        if ring in (2, 4):
            return SECONDARY
        if ring == 3:
            return ACCENT
        return PRIMARY

    surface = drum(hull, m, shape, [v * r for v in lat], 10, pick, rng, inset=0.45, gap=0.09, step=r * 0.31, sides=20, caps=True)
    for z in (-0.17, 0.17):
        ring_light(hull, m, float(shape(z * r)), z * r, 0.42, 28, proud=0.45)
    # Polar caps with valves
    for d in (1, -1):
        lathe(hull, [(d * r * 0.86, r * 0.40), (d * r * 0.98, r * 0.40), (d * r * 1.02, r * 0.34), (d * r * 1.02, r * 0.16), (d * r * 1.14, r * 0.13),
                     (d * r * 1.14, 0.0)], m, 20, codes=[SECONDARY, SECONDARY, SECONDARY, BARE, SECONDARY], wear=[0, 1, 1, 0, 1, 0],
              cap=(False, False))  # fmt: skip
    outward = math.degrees(math.atan2(-(centre[2] + 8), centre[0]))
    decal(hull, surface, 0.43 * r, outward, 9.0, 4.4, "fuel", DECAL_DARK, turn=0, lift=0.34, steps=(5, 3))
    # Saddle that holds the tank on the mast, and its feed lines
    inner = on_ring(angle, 6.5, y)
    near = on_ring(angle, 33.0 - r * 0.90, y)
    Beam(inner, near, 2.6, 2.2).build(hull, 3, lambda bay, f: SECONDARY if f % 2 else PRIMARY, rng)
    t = math.radians(angle)
    side = vec(math.cos(t), 0, -math.sin(t))
    for s in (-1, 1):
        a, b = inner + side * s * 3.4 + (0, 3, 0), near + side * s * 3.4 + (0, 3, 0)
        pipe(hull, [a, a * 0.5 + b * 0.5 + vec(0, 2.0, 0), b], 0.42, 8, BARE, smooth=1)
    outer_foot, ring_foot = on_ring(angle, 33.0 + r * 0.93, y), on_ring(angle, RING - 4.2, 0)
    truss(hull, outer_foot, ring_foot, 2.6, 5, 0.22, 0.13)


# --- ring -----------------------------------------------------------------------------------


def ring():
    start, stop, count = 38, 322, 12
    step = (stop - start) / count

    def pick(bay, facet):
        if facet in (0, 6, 7):
            return PRIMARY if bay != 2 else SECONDARY
        return SECONDARY if facet != 3 or bay % 2 else None

    for i in range(count):
        a, b = start + i * step, start + (i + 1) * step
        beam = Beam(on_ring(a), on_ring(b), 4.0, 3.4, chamfer=1.3).build(hull, 4, pick, rng)
        length = beam.length
        beam.strip(hull, 5, 1.6, length - 1.6, 0.5, share=0.5)  # inner side
        beam.strip(hull, 1, 1.6, length - 1.6, 0.4, share=0.22)
        if i % 3 != 1:
            windows(hull, beam.loft, [(z, 1 + s) for z in np.arange(2.5, length - 2.5, 0.95) for s in (0.55, 0.78)], rng, 0.45, 0.55, 0.24,
                    0.55)  # fmt: skip
        if i % 2:
            top = Plane(beam.m @ matrix(vec(0, 3.7, length / 2), vec(1, 0, 0), vec(0, 1, 0), vec(0, 0, 1)))
            box(hull, (4.4, 2.0, 9.0), top.m @ move(0, 0.8, 0), 0.4, SECONDARY)
            box(hull, (2.6, 1.2, 4.0), top.m @ move(0.4, 2.2, 1.6), 0.2, PRIMARY)
    # Joints
    for i in range(count + 1):
        angle = start + i * step
        t = math.radians(angle)
        joint = matrix(on_ring(angle), vec(math.sin(t), 0, math.cos(t)), vec(0, 1, 0), vec(-math.cos(t), 0, math.sin(t)))
        ends = i in (0, count)
        box(hull, (10.4, 9.0, 5.0 if ends else 3.4), joint, 0.8, ACCENT if ends else SECONDARY)
        if ends:
            face = joint @ move(0, 0, (-2.5 if i else 2.5))
            for y in (-2.4, 0, 2.4):
                sheet = Plane(face @ matrix(vec(0, y, 0), vec(1, 0, 0), vec(0, 0, -1 if i else 1), vec(0, 1 if i else -1, 0)))
                strip_plate(hull, sheet, [(-0.32, -4), (0.32, -4), (0.32, 4), (-0.32, 4)], 0.35, 0.1)
    # Radiators on the far side, opposite the entrance
    for angle in (150, 210):
        foot, end = on_ring(angle, RING + 4), on_ring(angle, RING + 12)
        truss(hull, foot, end, 2.0, 2, 0.24, 0.14)
        t = math.radians(angle)
        panel = matrix(end + vec(0, 0, 0), vec(0, 1, 0), vec(math.sin(t), 0, math.cos(t)), vec(math.cos(t), 0, -math.sin(t)))
        radiator(hull, panel, 34, 22, 8)
    for angle in (62, 298, 118, 242):
        for j in range(3):
            t = math.radians(angle + j * 3.2)
            at = matrix(on_ring(angle + j * 3.2, RING, -6.0), vec(math.cos(t), 0, -math.sin(t)), vec(0, 1, 0), vec(math.sin(t), 0, math.cos(t)))
            container(hull, at, rng, (2.8, 3.0, 7.0))


# --- landing platform and pump arms ---------------------------------------------------------


def dock():
    y = -6.0
    outline = [(30, -8), (36, -13), (68, -13), (74, -8), (74, 8), (68, 13), (36, 13), (30, 8)]
    prism(hull, outline, 2.6, move(0, y - 1.5, 0), 0.3, SECONDARY, side_code=MACHINERY)
    prism(hull, [(z * 0.9 + 5, x * 0.75) for z, x in outline], 2.0, move(0, y - 3.6, 0), 0.3, MACHINERY)
    deck = Plane(move(0, y - 0.2, 0))
    for z0, z1 in ((37, 43.6), (64.4, 68)):
        for x0 in (-12.4, 0.1):
            plate(hull, deck, [(z0, x0), (z1, x0), (z1, x0 + 12.3), (z0, x0 + 12.3)], profile(0.16, 0.05, support=0), PRIMARY,
                  tone=float(rng.random()))  # fmt: skip
    m = move(0, y - 0.2, 54) @ UPRIGHT
    lathe(hull, [(-0.1, 9.6), (0.32, 9.6), (0.36, 9.5), (0.36, 8.7), (0.18, 8.6), (0.18, 8.1), (0.30, 8.0), (0.30, 0.0)], m, 44,
          codes=[SECONDARY, BARE, ACCENT, SECONDARY, RUBBER, SECONDARY, SECONDARY], cap=(False, False))  # fmt: skip
    lathe(hull, [(0.1, 8.55), (0.24, 8.52), (0.24, 8.20), (0.1, 8.17)], m, 44, 20, emit=[1, 1, 1, 1], cap=(False, False))
    top = Plane(move(0, y + 0.12, 54))
    decal(hull, top, 0, 0, 8.4, 4.2, "02", DECAL_LIGHT, turn=180, lift=0.02)
    for x in (-12.2, 12.2):
        strip_plate(hull, deck, [(37, x - 0.25), (68, x - 0.25), (68, x + 0.25), (37, x + 0.25)], 0.30, 0.10)
    railing_lights(hull, deck, 38, 67, 11.2, 7)
    railing_lights(hull, deck, 38, 67, -11.2, 7)
    edge = Plane(matrix(vec(0, y - 1.5, 74), vec(1, 0, 0), vec(0, 0, 1), vec(0, -1, 0)))
    strip_plate(hull, edge, [(-0.4, -7), (0.4, -7), (0.4, 7), (-0.4, 7)], 0.35, 0.12)
    # Bridge back to the mast
    bridge = Beam((0, y - 2, -2), (0, y - 2, 32), 3.4, 2.6, chamfer=1.0)
    bridge.build(hull, 6, lambda bay, f: PRIMARY if f in (0, 6, 7) else SECONDARY, rng)
    for facet in (1, 5):
        bridge.strip(hull, facet, 7, 33, 0.4)

    def pump(geo):
        # Tower beside the pad, boom over it, hose with a coupling
        base = vec(17.5, y - 1.5, 47)
        truss(geo, (12.5, y - 2, 47), (17.5, y - 2, 47), 2.4, 2, 0.26, 0.15)
        column = Beam(base + (0, -5, 0), base + (0, 15, 0), 2.3, 2.3, up=(0, 0, 1), chamfer=0.7)
        column.build(geo, 4, lambda bay, f: ACCENT if bay == 1 else PRIMARY if f % 2 else SECONDARY, rng)
        column.strip(geo, 7, 2, 18, 0.45)
        column.strip(geo, 3, 2, 18, 0.45)
        head = base + vec(0, 15.8, 0)
        lathe(geo, [(-2.0, 2.3), (-1.6, 2.7), (1.6, 2.7), (2.0, 2.3)], move(*head) @ UPRIGHT, 20, SECONDARY, wear=[0.8, 1, 1, 0.8])
        boom_end = vec(7.4, y + 10.0, 55.5)
        boom = Beam(head, boom_end, 1.3, 1.5, chamfer=0.4, taper=0.6)
        boom.build(geo, 4, lambda bay, f: PRIMARY if bay != 3 else ACCENT, rng)
        boom.strip(geo, 3, 1.5, boom.length - 1.0, 0.3)
        back = Beam(head, head * 2 - boom_end * 1.0 + (0, 0, 0), 1.3, 1.5, chamfer=0.4)
        del back
        counter = head + (head - boom_end) * 0.45
        Beam(head, counter, 1.2, 1.2, chamfer=0.4).build(geo, 2, lambda bay, f: SECONDARY, rng)
        box(geo, (3.6, 3.0, 3.6), move(*counter), 0.4, ACCENT)
        for offset in (-0.5, 0.5):
            pipe(geo, [boom_end + vec(offset, 0, 0), boom_end + vec(offset - 0.6, -2.4, 0.8), boom_end + vec(offset - 1.6, -4.4, 0.2),
                       boom_end + vec(offset - 2.0, -6.2, -0.8)], 0.24, 8, RUBBER, smooth=2)  # fmt: skip
        nozzle = look(boom_end + vec(-1.9, -6.4, -0.8), (-0.35, -1, -0.1), (0, 0, 1))
        lathe(geo, [(-0.6, 0.55), (0.0, 0.85), (0.9, 0.85), (1.0, 0.7), (1.0, 0.45), (0.5, 0.4)], nozzle, 14, BARE, wear=[0, 1, 1, 1, 0.5, 0],
              cap=(True, True))  # fmt: skip
        lathe(geo, [(0.38, 0.88), (0.38, 0.95), (0.55, 0.95), (0.55, 0.88)], nozzle, 14, codes=[RUBBER, 20, RUBBER], emit=[1, 1, 1, 1],
              cap=(False, False))  # fmt: skip
        # Feed lines from the bridge to the pump
        for d in (0, 0.9):
            pipe(geo, [(3.0, y - 3.0 - d, 26), (10 + d, y - 4.4 - d, 34), (17.5, y - 5.0 - d, 42), (17.5, y - 5.5 - d, 47)], 0.36, 8,
                 (BARE, ACCENT)[int(d > 0)], smooth=2)  # fmt: skip
        # Gate posts that mark the way in
        for z in (72.0, 60.0):
            post = Beam((15.5 + (72 - z) * 0.1, y - 8, z), (15.5 + (72 - z) * 0.1, y + 4, z), 0.6, 0.6, up=(0, 0, 1), chamfer=0.2)
            post.build(geo, 2, lambda bay, f: SECONDARY, rng, inset=0.1, gap=0.05)
            post.strip(geo, 7, 0.8, 11.2, 0.3)
            truss(geo, (12.4, y - 2, z), (15.5 + (72 - z) * 0.1, y - 2, z), 1.2, 2, 0.14, 0.08)

    geo = Geo()
    pump(geo)
    hull.add(geo)
    hull.add(geo.mirrored())


def signal(position, outward):
    lathe(hull, [(-0.5, 0.8), (0.1, 0.8), (0.3, 0.55), (0.8, 0.0)], look(position, outward, (0, 0, 1)), 10,
          codes=[SECONDARY, SECONDARY, SIGNAL], emit=[1, 1, 1, 1])  # fmt: skip


tower()
for i, angle in enumerate((62, 118, 180, 242, 298)):
    tank(angle, (13.0, -9.0, 9.0, -9.0, 13.0)[i], (13.5, 14.5, 15.5, 14.5, 13.5)[i])
ring()
dock()
model.point("dock", (0, -2.5, 54), (0, 0, 1))
for name, angle in (("r", 38), ("l", 322)):
    p = on_ring(angle, RING, 4.8)
    signal(p, (0, 1, 0))
    model.point(f"beacon_ring_{name}", p + (0, 0.6, 0), (0, 1, 0))
model.point("beacon_top", (0, 54.4, -8), (0, 1, 0))
model.point("beacon_bottom", (0, -55.2, -8), (0, -1, 0))
model.finish(ao_distance=14, ao_samples=64)
