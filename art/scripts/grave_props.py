"""Builds the small machines of the old fleet that chapter 6 asks for, one file each.

    /Applications/Blender.app/Contents/MacOS/Blender --background --python art/scripts/grave_props.py [-- name ...]

`prop_black_box`, the load of 6-2, `prop_clamp`, which holds it and also jams the collectors,
`prop_recorder`, a log on a torn wall, `prop_fuel_cell`, and `prop_reactor`, bait and bomb of 6-3.
"""

import math
import os
import sys

import numpy as np

sys.dont_write_bytecode = True
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from shipkit import (  # noqa: E402
    ACCENT, BARE, DECAL_ACCENT, DECAL_DARK, DECAL_LIGHT, ENGINE, FOIL, HEART, HOT, LAMP, LENS, MACHINERY, PRIMARY, RUBBER, SECONDARY, SIGNAL, STRIP, Model,
    Plane, Surface, Tube, bolt, box, decal, lathe, light_strip, look, matrix, move, pipe, plate, port, prism, rotate, slab, unit, vec, vent,
)  # fmt: skip
from wreckkit import girder, lashing, patch, rivet, shade, sheet, tear, trailing  # noqa: E402

UP = (0, 1, 0)


class Ball(Surface):
    """Sphere: a is the height angle, b the angle around the axis, both in degrees."""

    eps = (0.05, 0.05)

    def __init__(self, radius, m=None):
        self.radius, self.m = radius, np.eye(4) if m is None else m

    def points(self, a, b):
        a, b = np.broadcast_arrays(np.atleast_1d(np.radians(a)), np.atleast_1d(np.radians(b)))
        local = np.stack([np.cos(a) * np.cos(b), np.sin(a), np.cos(a) * np.sin(b)], -1) * self.radius
        return local @ self.m[:3, :3].T + self.m[:3, 3]

    def at(self, a, b):
        p = self.points(a, b)
        return p, unit(p - self.m[:3, 3])


def finish(model, reach, spill=0.0, samples=64):
    for part, geo in model.parts.items():
        print(f"    {part:<16}{geo.triangles():>7}")
    model.finish(ao_distance=reach, ao_samples=samples, spill=spill)


def ring(geo, m, radius, thick, wide, code=SECONDARY, sides=24, edge=BARE):
    """Flat hoop around the z axis of `m`."""
    r, w = radius, wide / 2
    lathe(geo, [(-w, r - thick), (-w, r - thick * 0.2), (-w * 0.7, r), (w * 0.7, r), (w, r - thick * 0.2), (w, r - thick), (-w, r - thick)], m, sides, codes=[code, edge, code, edge, code, code], wear=[0, 1, 1, 1, 1, 0, 0], cap=(False, False))


def lamp(geo, m, size, code=SIGNAL, cage=True):
    """Lamp behind bars; z of `m` points outwards."""
    lathe(geo, [(-0.2 * size, 1.25 * size), (0.25 * size, 1.25 * size), (0.35 * size, 1.05 * size), (0.35 * size, 0.8 * size)], m, 10, codes=[SECONDARY, BARE, SECONDARY], wear=[0, 1, 1, 0], cap=(False, False))
    lathe(geo, [(0.2 * size, 0.8 * size), (0.9 * size, 0.75 * size), (1.35 * size, 0.4 * size), (1.45 * size, 0)], m, 10, code, emit=[1] * 4, cap=(False, False))
    for k in range(3 if cage else 0):
        t = math.pi * k / 3
        c, s = math.cos(t) * size, math.sin(t) * size
        pipe(geo, [(m @ np.array([*p, 1]))[:3] for p in ((c, s, 0.3 * size), (c * 0.95, s * 0.95, 1.1 * size), (0, 0, 1.75 * size), (-c * 0.95, -s * 0.95, 1.1 * size), (-c, -s, 0.3 * size))], 0.09 * size, 4, BARE)


def black_box():
    """Steel ball in a cage, orange once. The eye bolt (+Y) is where the cable goes."""
    model = Model("prop_black_box")
    geo = model.part("hull")
    rng = np.random.default_rng(1)
    ball = Ball(2.75)
    lathe(geo, [(2.6 * math.sin(x), 2.6 * math.cos(x)) for x in np.linspace(-math.pi / 2, math.pi / 2, 9)], look((0, 0, 0), UP, (0, 0, 1)), 18, MACHINERY)
    for row, (a0, a1) in enumerate(((-76, -48), (-45, -13), (13, 45), (48, 76))):
        n = 4 if row in (0, 3) else 8
        for k in range(n):
            w = 360 / n
            if (row, k) == (2, 5):
                continue
            outline = [(a0, k * w + 1.4), (a1, k * w + 1.4), (a1, (k + 1) * w - 1.4), (a0, (k + 1) * w - 1.4)]
            torn = (row, k) in ((2, 4), (1, 1))
            if torn:
                outline = tear(outline, {2: (4, 0, -9)}, rng)
            code = ACCENT if row in (1, 2) and k % 4 != 3 else PRIMARY
            plate(geo, ball, outline, sheet(0.10 * float(rng.uniform(0.8, 1.4)), -0.18, 0.03, 0.0), code, da=None if torn else 16, db=None if torn else 22.5, tone=shade(rng))
    # Waist: the drum with the recording, behind a row of small windows
    lathe(geo, [(-0.55, 2.66), (-0.5, 2.92), (-0.28, 2.92), (-0.28, 2.80), (0.28, 2.80), (0.28, 2.92), (0.5, 2.92), (0.55, 2.66)], look((0, 0, 0), UP, (0, 0, 1)), 28, codes=[SECONDARY, BARE, RUBBER, LENS, RUBBER, BARE, SECONDARY], wear=[0, 1, 1, 0, 0, 1, 1, 0], cap=(False, False))
    for k in range(16):
        if k % 5 == 3:
            continue
        t = 2 * math.pi * k / 16
        out = vec(math.cos(t), 0, math.sin(t))
        face = Plane(matrix(out * 2.80, np.cross(UP, out), out, vec(0, 1, 0)))
        light_strip(geo, face, -0.13, 0.13, -0.26, 0.26, code=LAMP, emit=0.28 + 0.35 * float(rng.random()), height=0.05, frame=0.03)
    # Cage: three hoops, one dented, bolted to rings at both poles
    for k in range(3):
        turn = 60 * k + 12
        flat = rotate("y", turn) @ (rotate("x", 5) if k == 1 else np.eye(4))
        ring(geo, flat, 3.72, 0.32, 0.52, PRIMARY if k == 1 else SECONDARY, 26)
        for a in (0, 180):
            foot = flat @ rotate("z", a)
            box(geo, (1.2, 0.5, 0.6), foot @ move(3.1, 0.0, 0), 0.05, BARE if k else HOT)
            bolt(geo, foot @ move(3.74, 0, 0) @ rotate("z", -90), 0.16, 0.10)
    for y in (3.2, -3.2):
        ring(geo, look((0, y, 0), UP, (0, 0, 1)), 1.7, 0.5, 0.36, SECONDARY, 16)
    # Eye bolt and shackle
    up = look((0, 3.2, 0), UP, (0, 0, 1))
    lathe(geo, [(-0.3, 1.0), (0.15, 1.0), (0.3, 0.8), (0.55, 0.42), (0.75, 0.36)], up, 12, codes=[SECONDARY, BARE, SECONDARY, BARE], wear=[0, 1, 1, 1, 0.4])
    eye = [(math.cos(t) * 0.62, 4.45 + math.sin(t) * 0.62, 0) for t in np.linspace(-math.pi / 2, 1.5 * math.pi, 13)]
    pipe(geo, eye, 0.17, 7, BARE)
    # Lamps on both sides and below: found in the dark from anywhere
    for at, way in (((3.35, 1.6, 1.4), (1, 0.45, 0.4)), ((-3.35, 1.6, -1.4), (-1, 0.45, -0.4)), ((0, -3.45, 0), (0, -1, 0))):
        lamp(geo, look(at, way, (0, 1, 0.1)), 0.36)
        pipe(geo, [vec(*at) * 0.98, vec(*at) * 0.80], 0.1, 5, BARE)
    decal(geo, ball, 29, 22, 2.3, 1.15, "danger", DECAL_DARK, turn=0, lift=0.13, steps=(4, 2))
    decal(geo, ball, -29, 202, 2.3, 1.15, "01", DECAL_LIGHT, turn=0, lift=0.13, steps=(4, 2))
    decal(geo, ball, 29, 200, 2.0, 1.0, "notes_a", DECAL_DARK, turn=0, lift=0.13, steps=(4, 2))
    patch(geo, Plane(matrix(vec(-1.9, 1.75, 1.0), unit(vec(0.5, 0, 0.87)), unit(vec(-0.69, 0.64, 0.36)), np.cross(unit(vec(0.5, 0, 0.87)), unit(vec(-0.69, 0.64, 0.36))))), 0, 0, 1.0, 0.8, 12, HOT, rng, 0.12, rivets=2, size=0.05)
    # What is left of the frame it was torn from
    for p, q in (((2.2, -2.5, 1.2), (3.4, -3.9, 1.9)), ((-1.9, -2.6, -1.6), (-2.7, -4.0, -2.0)), ((0.6, -2.9, -2.4), (0.9, -4.1, -3.2))):
        p, q = vec(*p), vec(*q)
        slab(geo, (0.34, 0.16, float(np.linalg.norm(q - p))), look((p + q) / 2, q - p), SECONDARY, 0.3)
    trailing(geo, (0.4, -3.0, -2.2), (0.1, -1, -0.5), 2.6, rng, 0.06)
    trailing(geo, (-2.2, -2.2, 0.8), (-0.4, -1, 0.1), 1.9, rng, 0.06, HOT)
    model.point("eye", (0, 5.0, 0), UP)
    model.point("beacon_lamp", (3.6, 1.8, 1.5), (1, 0.45, 0.4), 0.5)
    model.point("smoke_hull", (0, 2.6, 0), UP)
    finish(model, 1.4)


def clamp():
    """Docking clamp, 10 m, bent shut around whatever it caught last (+Z). `tether` is the strut to
    the black box: only shown where there is one."""
    model = Model("prop_clamp")
    geo = model.part("hull")
    rng = np.random.default_rng(8)
    # Yoke: a cast block with two rams
    prism(geo, [(-4.4, -1.5), (-4.0, -2.4), (-1.4, -2.7), (-0.4, -2.2), (-0.4, 2.2), (-1.4, 2.7), (-4.0, 2.4), (-4.4, 1.5)], 2.6, move(0, 0, 0), 0.18, PRIMARY, side_code=PRIMARY, tone=0.45)
    for s in (1, -1):
        face = Plane(move(0, s * 1.3, 0) @ (np.eye(4) if s > 0 else rotate("z", 180)))
        plate(geo, face, tear([(-3.9, -1.5), (-1.3, -1.7), (-1.3, 1.7), (-3.9, 1.5)], {1: (5, 0.5, 0)} if s > 0 else {}, rng), [(0, -0.05, 0), (0, 0.10, 0.8), (0.05, 0.16, 1)], SECONDARY, tone=0.5)
        decal(geo, face, -2.7, 0, 2.6, 1.1, "hazard", DECAL_ACCENT, turn=0, lift=0.18, steps=(1, 1))
        for x in (1.75, -1.75):
            lathe(geo, [(-0.2, 0.75), (0.28, 0.75), (0.36, 0.62), (0.36, 0.3), (0.5, 0.25), (0.5, 0)], look((x, s * 1.3, -0.9), (0, s, 0), (0, 0, 1)), 12, codes=[SECONDARY, BARE, HOT, BARE, BARE], wear=[0, 1, 1, 0.6, 1, 0])
            bolt(geo, move(x * 1.15, s * 1.3, -3.4) @ (np.eye(4) if s > 0 else rotate("z", 180)), 0.22, 0.2)
    lathe(geo, [(-5.2, 0.9), (-4.9, 1.2), (-4.3, 1.2)], np.eye(4), 12, codes=[HOT, SECONDARY], wear=[1, 1, 0], cap=(True, False))
    for x, y in ((0.7, 0.4), (-0.5, -0.6), (0.1, 0.8)):
        trailing(geo, (x, y, -5.0), (x * 0.3, -0.35, -1), 2.6 + x, rng, 0.08, (RUBBER, HOT)[y > 0.5])
    # A lamp that still warns
    lamp(geo, look((0, 1.5, -3.6), (0, 1, 0), (0, 0, 1)), 0.32)

    for s, side in ((1, "r"), (-1, "l")):
        jaw = model.part(f"jaw_{side}")
        bent = 0.0 if s > 0 else 0.55  # the left one has given way
        outer = [(-1.4, 1.35), (0.4, 3.6), (2.2, 4.3 + bent * 0.4), (3.8, 3.3 + bent), (5.0, 1.1 + bent), (5.1, 0.15)]
        inner = [(4.2, 0.35), (3.6, 1.6 + bent * 0.5), (2.2, 2.4 + bent * 0.3), (0.9, 2.1), (-0.3, 0.9)]
        polygon = [(z, s * x) for z, x in outer + inner]
        if s < 0:
            polygon = polygon[::-1]
        for y in (0.72, -0.72):  # two cheeks, webbed
            prism(jaw, polygon, 0.44, move(0, y, 0), 0.08, PRIMARY if s > 0 else ACCENT, side_code=SECONDARY, tone=0.4)
        for z, x in ((0.6, 2.9), (2.3, 3.35 + bent * 0.3), (3.9, 2.1 + bent)):
            box(jaw, (0.8, 1.0, 0.7), move(s * x, 0, z), 0.08, MACHINERY)
        for z, x in ((1.5, 2.28), (2.6, 2.3 + bent * 0.4), (3.6, 1.6 + bent * 0.5), (4.3, 0.5)):  # worn teeth
            lathe(jaw, [(-0.75, 0.24), (0.75, 0.24)], look((s * x, 0, z), UP, (0, 0, 1)), 7, BARE, wear=[1, 1])
        lathe(jaw, [(-1.05, 0.55), (-0.98, 0.72), (0.98, 0.72), (1.05, 0.55)], look((s * 1.75, 0, -0.9), UP, (0, 0, 1)), 12, codes=[BARE, SECONDARY, BARE], wear=[0.8, 1, 1, 0.8])
        pipe(jaw, [(s * 0.9, 0, -2.0), (s * 2.6, 0, 0.2)], 0.30, 8, SECONDARY)
        pipe(jaw, [(s * 2.2, 0, -0.3), (s * 3.2, 0, 1.1)], 0.18, 7, BARE)
        for y in (0.95, -0.95):
            face = Plane(move(0, y, 0) @ (np.eye(4) if y > 0 else rotate("z", 180)))
            flip = s if y > 0 else -s
            decal(jaw, face, 1.7, flip * 3.2, 1.3, 0.65, "chevrons", DECAL_ACCENT if s > 0 else DECAL_DARK, turn=90 * flip, lift=0.02)
        model.pivot(f"jaw_{side}", (s * 1.75, 0, -0.9))
    # Strut and two safety wires from the jaws to the cage of the box, 17.3 m away
    strut = model.part("tether")
    lathe(strut, [(2.6, 0.5), (2.8, 0.78), (4.6, 0.78), (4.8, 0.42), (8.4, 0.42), (8.5, 0.62), (9.0, 0.62), (9.1, 0.32), (13.2, 0.30), (13.3, 0.6), (13.9, 0.6), (14.0, 0.3)], np.eye(4), 10,
          codes=[SECONDARY, SECONDARY, BARE, PRIMARY, SECONDARY, ACCENT, SECONDARY, BARE, SECONDARY, HOT, SECONDARY], wear=[0, 1, 1, 0.3, 0.3, 1, 1, 0.2, 0.2, 1, 1, 0])  # fmt: skip
    for x, y in ((0.9, 0.7), (-0.8, -0.9)):
        pipe(strut, [(x * 1.6, y, 2.4), (x * 1.5, y * 1.5 - 0.5, 6.0), (x * 1.6, y * 1.5 - 0.6, 10.0), (x * 1.8, y * 1.8, 14.2)], 0.09, 5, RUBBER, smooth=1)
    lashing(strut, np.eye(4), 0.34, 11.0, 12.2, 5, 0.06, HOT, per_turn=8, rng=rng)
    model.pivot("tether", (0, 0, 0))
    model.point("smoke_hull", (0, 1.4, -2), UP)
    finish(model, 1.8)


def recorder():
    """Log of the ship: a wall box with a small screen, still on the piece of wall it was bolted to."""
    model = Model("prop_recorder")
    geo = model.part("hull")
    rng = np.random.default_rng(23)
    # The wall, ripped out of its frames. The box looks towards -Z, where people come from.
    wall = Plane(matrix(vec(0, 0, 1.1), vec(1, 0, 0), vec(0, 0, -1), vec(0, 1, 0)))
    back = Plane(matrix(vec(0, 0, 1.45), vec(-1, 0, 0), vec(0, 0, 1), vec(0, 1, 0)))
    edge = tear([(-2.9, -2.5), (2.6, -2.8), (2.9, 2.3), (-2.4, 2.7)], {0: (6, 0, 0.7), 1: (6, -0.7, 0), 2: (6, 0, -0.7), 3: (6, 0.6, 0)}, rng)
    plate(geo, wall, edge, [(0, -0.3, 0.8), (0, 0.0, 1)], SECONDARY, fill_code=MACHINERY)
    plate(geo, back, [(a, -b) for a, b in edge][::-1], [(0, -0.05, 0.8), (0, 0.0, 1)], SECONDARY)
    for a0, a1, b0, b1, code in ((-2.0, -0.2, -2.0, -0.75, PRIMARY), (0.0, 1.9, -2.1, -0.75, PRIMARY), (-1.9, 0.6, 0.85, 1.9, ACCENT), (0.8, 2.0, 0.8, 1.7, PRIMARY)):
        plate(geo, wall, tear([(a0, b0), (a1, b0), (a1, b1), (a0, b1)], {(3 if b0 < 0 else 1): (4, 0, 0.4 if b0 < 0 else -0.4)}, rng), sheet(0.09, -0.05, 0.02, 0.02), code, tone=shade(rng))
    for y in (-1.5, 0.2, 1.7):  # ribs behind it
        slab(geo, (4.6, 0.22, 0.4), move(float(rng.normal(0, 0.2)), y, 1.6), BARE, 0.3)
    # The box
    m = matrix(vec(0, 0, 0.2), vec(-1, 0, 0), vec(0, 1, 0), vec(0, 0, -1))  # its z looks at the reader
    prism(geo, [(-1.0, -1.25), (0.85, -1.25), (0.85, 1.25), (-1.0, 1.25)], 3.4, m, 0.10, PRIMARY, side_code=PRIMARY, tone=0.6)
    front = Plane(m @ matrix(vec(0, 0, 0.86), vec(1, 0, 0), vec(0, 0, 1), vec(0, -1, 0)) @ rotate("y", 180))
    plate(geo, front, [(-1.55, -1.1), (1.55, -1.1), (1.55, 1.1), (-1.55, 1.1)], [(0, -0.05, 0), (0, 0.06, 0.9), (0.04, 0.10, 1)], SECONDARY, tone=0.5)
    # Screen: lines of a log, with one pane cracked away
    plate(geo, front, [(-0.05, -0.85), (1.30, -0.85), (1.30, 0.85), (-0.05, 0.85)], [(0, 0.05, 0), (0, 0.18, 0.8), (0.05, 0.20, 1), (0.10, 0.13, 0)], BARE, fill_code=LENS)
    for i, (w, e) in enumerate(((1.15, 0.8), (0.8, 0.5), (1.25, 0.55), (0.95, 0.5), (0.5, 0.45), (1.1, 0.5), (0.3, 1.0))):
        light_strip(geo, front, 1.10 - i * 0.155, 1.16 - i * 0.155, 0.64 - w, 0.64, code=LAMP, emit=e, height=0.18, frame=0.004, frame_code=LENS)
    # Keys, a reel, a socket
    for i in range(3):
        for j in range(5):
            slab(geo, (0.15, 0.08, 0.12), front.m @ move(-0.72 + j * 0.24, 0.13, -0.32 - i * 0.22), (BARE, RUBBER)[(i * j) % 3 == 1])
    port(geo, front.m @ move(0.72, 0.10, -0.62), 0.30, BARE, inner=MACHINERY, depth=0.08, height=0.06, sides=12)
    decal(geo, front, -1.28, 0.1, 1.5, 0.3, "notes_b", DECAL_LIGHT, lift=0.11)
    side = Plane(move(1.25, 0, 0.2) @ rotate("z", -90))
    decal(geo, side, 0, 0.3, 1.1, 1.1, "emblem", DECAL_ACCENT, turn=90, lift=0.012, trim=(0.25, 0, 0.75, 1))
    vent(geo, side.m @ move(-1.0, 0.0, 0), 1.2, 0.7, 6, SECONDARY, BARE, height=0.04)
    for x in (1.05, -1.05):
        for y in (1.5, -1.5):
            rivet(geo, front.m @ move(x, 0.10, y), 0.07)
    # Its lamp stands on top on a stalk
    lathe(geo, [(0, 0.34), (0.2, 0.30), (0.25, 0.12), (0.75, 0.10)], look((0.55, 1.7, 0.1), UP, (0, 0, 1)), 10, codes=[SECONDARY, SECONDARY, BARE], wear=[0, 1, 1, 0.3])
    lamp(geo, look((0.55, 2.5, 0.1), UP, (0, 0, 1)), 0.34)
    pipe(geo, [(-0.7, 1.7, 0.2), (-0.8, 2.4, 0.4), (-1.3, 2.5, 0.9), (-1.5, 1.9, 1.1)], 0.10, 6, RUBBER, smooth=1)
    pipe(geo, [(0.6, -1.7, 0.3), (0.7, -2.3, 0.5), (1.2, -2.3, 0.9), (1.5, -1.8, 1.1)], 0.08, 6, HOT, smooth=1)
    for x, y, way in ((-2.2, 1.8, (-0.5, 0.3, 0.8)), (2.4, -1.6, (0.5, -0.6, 0.6)), (0.4, -2.6, (0, -1, 0.3))):
        trailing(geo, (x, y, 1.4), way, 1.6, rng, 0.06)
    model.point("beacon_lamp", (0.55, 3.0, 0.1), UP, 0.5)
    model.point("light_screen", (0, 0.7, -1.4), (0, 0, -1), 10)
    model.point("smoke_hull", (0, 1.6, 0), UP)
    finish(model, 1.2)


def fuel_cell():
    """Tank in a lifting frame, 14 m. Gauges on all four sides: it has to be found in the dark."""
    model = Model("prop_fuel_cell")
    geo = model.part("hull")
    gauge = model.part("gauge")
    rng = np.random.default_rng(60)
    r = 2.45
    outline = lambda z: np.sqrt(np.clip(1 - np.clip((np.abs(z) - 4.2) / 1.9, 0, 1) ** 2, 0, 1))  # noqa: E731
    shape = Tube(lambda z: r * outline(z))
    zs = [-6.05, -5.7, -5.1, -4.2, -1.4, 1.4, 4.2, 5.1, 5.7, 6.05]
    lathe(geo, [(z, max(r * float(outline(np.array([z]))[0]) - 0.14, 0.15)) for z in zs], np.eye(4), 24, MACHINERY)
    for band, (z0, z1) in enumerate(((-5.5, -4.1), (-3.9, -1.5), (-1.3, 1.3), (1.5, 3.9), (4.1, 5.5))):
        for k in range(8):
            if (band, k) == (1, 6):
                continue
            code = (SECONDARY, PRIMARY, ACCENT, PRIMARY, SECONDARY)[band]
            torn = (band, k) in ((1, 5), (3, 2))
            cell = [(z0, k * 45 + 1.2), (z1, k * 45 + 1.2), (z1, k * 45 + 43.8), (z0, k * 45 + 43.8)]
            if torn:
                cell = tear(cell, {2: (4, 0, -12)}, rng)
            plate(geo, shape, cell, sheet(0.09 * float(rng.uniform(0.8, 1.4)), -0.15, 0.03, 0.0), FOIL if (band, k) in ((3, 6), (1, 1)) else code, da=0.7 if band in (0, 4) else None, db=None if torn else 15, tone=shade(rng))
    # Gauges: eight cells each, in a dark channel between the plates
    for angle in (45, 135, 225, 315):
        plate(geo, shape, [(-3.9, angle - 7), (3.9, angle - 7), (3.9, angle + 7), (-3.9, angle + 7)], [(0, 0.05, 0), (0, 0.22, 0.8), (0.05, 0.25, 1), (0.10, 0.25, 0.4), (0.12, 0.16, 0)], SECONDARY, fill_code=RUBBER)
        for i in range(8):
            z = -3.35 + i * 0.96
            face = Plane(shape.frame(z, angle, 0.165))
            light_strip(gauge, face, -0.38, 0.38, -0.13, 0.13, code=STRIP, emit=0.55 + 0.45 * i / 7, height=0.05, frame=0.012)
    # Frame
    for x, y in ((1, 1), (1, -1), (-1, 1), (-1, -1)):
        box(geo, (0.42, 0.42, 13.2), move(x * 2.95, y * 2.95, 0), 0.06, ACCENT if (x, y) == (1, 1) else PRIMARY, tone=0.35)
        for z in (-6.7, 6.7):
            box(geo, (0.8, 0.8, 0.7), move(x * 2.95, y * 2.95, z), 0.10, SECONDARY)
            port(geo, move(x * 2.95, y * 2.95, z) @ rotate("x", 90 if z > 0 else -90) @ move(0, 0.35, 0), 0.24, BARE, inner=RUBBER, depth=0.1, height=0.03, sides=8)
    for z in (-6.4, -2.6, 2.6, 6.4):
        for a in range(4):
            if (z, a) == (2.6, 1):  # one strut has been cut away
                continue
            box(geo, (5.6, 0.34, 0.34), rotate("z", 90 * a) @ move(0, 2.95, z), 0.05, SECONDARY)
    for z in (-6.2, 6.2):
        for a in (45, -45):
            slab(geo, (7.0, 0.22, 0.2), move(0, 0, z) @ rotate("z", a), BARE)
    ring(geo, move(0, 0, -4.05), 2.72, 0.3, 0.4, BARE, 24)
    ring(geo, move(0, 0, 4.05), 2.72, 0.3, 0.4, BARE, 24)
    # Valve at one end, coupling at the other
    for z, s in ((6.0, 1), (-6.0, -1)):
        m = look((0, 0, z), (0, 0, s))
        lathe(geo, [(-0.3, 1.0), (0.2, 1.0), (0.3, 0.85), (0.3, 0.55), (0.9, 0.5), (1.0, 0.7), (1.25, 0.7), (1.3, 0.5), (1.1, 0.4), (1.1, 0)], m, 14, codes=[SECONDARY, BARE, HOT, BARE, SECONDARY, ACCENT, BARE, RUBBER, MACHINERY], wear=[0, 1, 1, 0.5, 0.3, 1, 1, 1, 0, 0])
    pipe(geo, [(0.7, 0.8, 6.2), (1.5, 1.6, 6.5), (2.1, 1.9, 5.4), (2.2, 1.8, 3.9)], 0.16, 7, HOT, smooth=1)
    pipe(geo, [(-0.6, -0.9, -6.2), (-1.4, -1.6, -6.5), (-2.0, -1.9, -5.3), (-2.2, -1.8, -3.8)], 0.14, 7, BARE, smooth=1)
    for t in range(4):
        m = look((0.0, 0, 7.25), (0, 0, 1)) @ rotate("z", 45 * t)
        slab(geo, (1.5, 0.10, 0.10), m, ACCENT)
    decal(geo, shape, 0.0, 90, 2.4, 1.2, "fuel", DECAL_DARK, turn=90, lift=0.13, steps=(2, 3))
    decal(geo, shape, 0.0, 270, 2.4, 1.2, "fuel", DECAL_DARK, turn=-90, lift=0.13, steps=(2, 3))
    decal(geo, shape, 0.0, 0, 2.2, 1.1, "danger", DECAL_DARK, turn=90, lift=0.13, steps=(2, 3))
    decal(geo, shape, 0.0, 180, 2.2, 1.1, "danger", DECAL_DARK, turn=-90, lift=0.13, steps=(2, 3))
    for s in (1, -1):
        beam = Plane(move(0, s * 3.17, 0) @ (np.eye(4) if s > 0 else rotate("z", 180)))
        for x in (2.95, -2.95):
            decal(geo, beam, 0, x, 3.6, 0.36, "hazard", DECAL_DARK, turn=90, lift=0.01, steps=(1, 1))
    trailing(geo, (2.9, -3.0, -6.8), (0.2, -0.5, -1), 3.0, rng, 0.09)
    model.pivot("gauge", (0, 0, 0))
    model.point("light_gauge", (0, 3.4, 0), UP, 18)
    model.point("smoke_hull", (0, 2.6, 2), UP)
    finish(model, 1.6)


def reactor():
    """Heart of a wreck, 32 m: a ball in a cracked shield. Five petals of it move when it burns."""
    model = Model("prop_reactor")
    geo = model.part("hull")
    core = model.part("core")
    rng = np.random.default_rng(235)
    up = look((0, 0, 0), UP, (0, 0, 1))
    # Core: fuel rods around a ball of embers. `flare` is the white fire, only there while it burns
    ball_of = lambda r: [(r * math.sin(x), r * math.cos(x)) for x in np.linspace(-math.pi / 2, math.pi / 2, 9)]  # noqa: E731
    lathe(core, ball_of(6.6), up, 20, HEART, emit=[1] * 9, cap=(False, False))
    flare = model.part("flare")
    lathe(flare, ball_of(6.9), up, 20, ENGINE, emit=[0.5, 0.7, 0.85, 0.95, 1, 0.95, 0.85, 0.7, 0.5], cap=(False, False))
    model.pivot("flare", (0, 0, 0))
    for k in range(10):
        t = 2 * math.pi * k / 10
        bend = [(math.cos(t) * 7.6 * math.cos(x), 7.6 * math.sin(x), math.sin(t) * 7.6 * math.cos(x)) for x in np.linspace(-1.15, 1.15, 7)]
        pipe(core, bend, 0.55, 6, SECONDARY)
        lit = [vec(*p) + unit(vec(*p)) * 0.42 for p in bend]
        pipe(core, lit, 0.24, 4, STRIP)
    for i in range(len(core.emit)):  # the rods are pipes: give them light, uneven like embers
        if core.emit[i] == 0:
            core.emit[i] = 0.75
    # Caps at the poles with torn pipes, and the frame that carries the petals
    for s in (1, -1):
        m = look((0, s * 9.5, 0), (0, s, 0), (0, 0, 1))
        lathe(geo, [(-1.6, 6.0), (0.6, 6.6), (1.6, 6.4), (2.4, 5.2), (3.4, 4.8), (3.6, 4.2), (4.6, 3.9), (4.9, 3.2), (4.9, 2.4), (3.6, 2.1), (3.6, 0)], m, 22, codes=[SECONDARY, BARE, PRIMARY, SECONDARY, BARE, PRIMARY, BARE, SECONDARY, RUBBER, MACHINERY], wear=[0, 1, 1, 0.6, 1, 1, 0.8, 1, 1, 0, 0])
        for k in range(10):
            t = 2 * math.pi * k / 10
            bolt(geo, m @ move(math.cos(t) * 5.8, math.sin(t) * 5.8, 2.0) @ rotate("x", 90), 0.32, 0.3)
        for k in range(5):
            t = 2 * math.pi * k / 5 + 0.3
            c, d = math.cos(t), math.sin(t)
            long = float(rng.uniform(1.5, 4.2))
            path = [(m @ np.array([*p, 1]))[:3] for p in ((c * 3.4, d * 3.4, 1.4), (c * 4.4, d * 4.4, 3.4), (c * 4.8, d * 4.8, 3.6 + long * 0.5), (c * 5.4, d * 5.0, 3.6 + long))]
            pipe(geo, path, 0.55, 8, (HOT, BARE, PRIMARY, HOT, SECONDARY)[k], smooth=1)
            lathe(geo, [(-0.2, 0.62), (0.15, 0.68), (0.15, 0.42), (-0.1, 0.38)], look(path[-1], path[-1] - path[-2]), 8, BARE, wear=[1, 1, 1, 0], cap=(False, False))
        for k in range(3):
            t = 2 * math.pi * k / 3 + 1.2
            trailing(geo, (m @ np.array([math.cos(t) * 3, math.sin(t) * 3, 4.6, 1]))[:3], m[:3, 2] + m[:3, 0] * math.cos(t) * 0.7, 7.0, rng, 0.16, (RUBBER, HOT)[k % 2])
    for k in range(7):  # posts between the caps, behind the gaps of the shield
        t = 2 * math.pi * (k + 0.5) / 7
        bend = [(math.cos(t) * 9.6 * math.cos(x), 9.6 * math.sin(x), math.sin(t) * 9.6 * math.cos(x)) for x in np.linspace(-1.0, 1.0, 6)]
        pipe(geo, bend, 0.42, 6, BARE if k % 2 else SECONDARY)
    lathe(geo, [(-0.7, 10.0), (-0.7, 10.7), (0.7, 10.7), (0.7, 10.0), (-0.7, 10.0)], up, 28, SECONDARY, wear=[0.6, 1, 1, 0.6, 0.6], cap=(False, False))

    # Shield: seven petals of ribbed armour. Five are left, two of them cracked
    ball = Ball(13.6)
    inner = Ball(12.7)
    for k in range(7):
        if k in (2, 5):
            continue
        petal = model.part(f"shell_{(0, 1, 0, 2, 3, 0, 4)[k] + 1}")
        w = 360 / 7
        b0, b1 = k * w + 1.6, (k + 1) * w - 1.6
        cracked = {1: {2: (7, 0, -14)}, 6: {1: (6, -26, 0)}}.get(k, {})
        outline = [(-52, b0), (52, b0), (52, b1), (-52, b1)]
        outline = tear(outline, cracked, rng) if cracked else outline
        plate(petal, ball, outline, [(0, -0.95, 0.5), (0, -0.05, 0.8), (0.1, 0.0, 1)], SECONDARY, da=17, db=13)
        # The hollow side is seen when it opens
        plate(petal, Hollow(12.7), outline, [(0, -0.1, 0), (0, 0.0, 0.5)], HOT, da=17, db=13, tone=0.7)
        rows = [(-50, -27), (-25, -1), (1, 25), (27, 50)]
        for i, (a0, a1) in enumerate(rows):
            if cracked and (k, i) in ((1, 1), (6, 3)):
                continue
            for j in range(2):
                c0, c1 = b0 + 1.0 + j * (b1 - b0 - 1.0) / 2, b0 + (j + 1) * (b1 - b0 - 1.0) / 2
                edges = {}
                if cracked and k == 1 and j == 1:
                    edges = {2: (3, 0, -7)}
                if cracked and k == 6 and i == 2:
                    edges = {1: (4, -11, 0)}
                cell = tear([(a0, c0), (a1, c0), (a1, c1), (a0, c1)], edges, rng)
                code = ACCENT if i in (1, 2) and j == 0 and k in (0, 4) else PRIMARY
                plate(petal, ball, cell, sheet(0.5 * float(rng.uniform(0.7, 1.2)), -0.1, 0.10, 0.0), code, da=None if edges else 13, db=None if edges else 12, tone=shade(rng))
        for i in range(4):  # cooling ribs that run around it
            a = (-38, -13, 13, 38)[i]
            if cracked and (k, i) in ((1, 1), (6, 3)):
                continue
            stop = b1 - 1.5 - (10 if k == 1 else 0)
            bs = np.linspace(b0 + 1.5, stop, 6)
            for da in (-4.5, 0, 4.5):
                p = ball.points(np.full(6, a + da), bs)
                fin_ring(petal, p, unit(p), 0.34, 1.25)
        # Hinge at the lower end
        t = math.radians((b0 + b1) / 2)
        foot = vec(math.cos(t), 0, math.sin(t)) * 8.4 + (0, -10.6, 0)
        lathe(petal, [(-1.5, 0.6), (-1.4, 0.85), (1.4, 0.85), (1.5, 0.6)], look(foot, (-math.sin(t), 0, math.cos(t))), 9, codes=[BARE, SECONDARY, BARE], wear=[1, 1, 1, 1])
        model.pivot(f"shell_{(0, 1, 0, 2, 3, 0, 4)[k] + 1}", foot)
    model.pivot("core", (0, 0, 0))
    model.point("light_core", (0, 0, 0), UP, 120)
    model.point("smoke_core", (0, 10, 0), UP, 3)
    model.point("smoke_hull", (6, 9, 4), UP, 3)
    finish(model, 5.0)


class Hollow(Ball):
    def at(self, a, b):
        p, n = super().at(a, b)
        return p, -n


def fin_ring(geo, points, normals, wide, tall):
    girder(geo, points + normals * tall, normals, wide, tall + 0.2, 0.0, PRIMARY, 0.4)


MODELS = {"prop_black_box": black_box, "prop_clamp": clamp, "prop_recorder": recorder, "prop_fuel_cell": fuel_cell, "prop_reactor": reactor}
if __name__ == "__main__":
    wanted = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else list(MODELS)
    for name in wanted:
        MODELS[name]()
