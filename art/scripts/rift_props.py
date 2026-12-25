"""Builds what holds the rifts of chapter 8 open.

    /Applications/Blender.app/Contents/MacOS/Blender --background --python art/scripts/rift_props.py [-- name ...]

`alien_anchor`  a stem of dark horn with three claws around an orb of folded space. The origin lies
                between the two, the stem reaches down to y -32. The claws stand open in the file.
`prop_portal`   the built ring of a portal, for a mouth of radius 1. Nothing reaches inside that.

Volumes: src/gameplay/enemies/RiftAnchor.ts, src/gameplay/PortalSystem.ts.
"""

import math
import os
import sys

import bmesh
import numpy as np

sys.dont_write_bytecode = True
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from alienkit import Sweep, core, rib, seam_light, shells, spike  # noqa: E402
from citadelkit import Body, Face, lump, sheet, slit, tone  # noqa: E402
from shipkit import (  # noqa: E402
    BARE, ENGINE, HEART, HIDDEN, HORN, LAMP, MACHINERY, PRIMARY, RUBBER, SECONDARY, SHELL, SINEW, STRIP, Geo, Model, Plane, lathe, look, matrix, plate, rotate, unit, vec,
)  # fmt: skip

UP = vec(0, 1, 0)
ORB = vec(0, 14, 0)
HINGE = (9.0, -6.0)  # distance from the axis, height


def around(degrees):
    """Directions away from the axis and along the circle, for an angle from +z towards +x."""
    t = math.radians(degrees)
    return vec(math.sin(t), 0, math.cos(t)), vec(math.cos(t), 0, -math.sin(t))


def anchor():
    model = Model("alien_anchor")
    rng = np.random.default_rng(814)
    hull = model.part("hull")

    # Stem: grown in rings, with light in the joints, on talons that grip whatever is there
    stem = Sweep([((0, -29, 0), 3.4, 3.4), ((0, -25, 0), 5.4, 5.4), ((0, -19, 0), 5.8, 5.8), ((0, -12.5, 0), 5.0, 5.0), ((0, -8, 0), 6.6, 6.6), ((0, -4.6, 0), 8.8, 8.8)], up=(0, 0, 1), keel=1.0)
    core(hull, stem, 16, 9, 0.88, code=SINEW)
    shells(hull, stem, [0.02, 0.2, 0.38, 0.55, 0.72, 0.9], count=18, flare=0.15, rng=rng, glow=True, end=False)
    for k in range(9):  # sinews that wind up the stem, thick as a man
        t0 = 40 * k
        path = [d * r + UP * y for y, r, turn in ((-27, 5.3, 0), (-21, 6.9, 22), (-14, 6.4, 46), (-8.4, 7.4, 66), (-4.8, 9.4, 78)) for d, _ in (around(t0 + turn),)]
        rib(hull, path, 0.55 if k % 3 else 0.95, 0.5 if k % 3 else 0.8, rng, breaks=4, count=7, up=path[2] * (1, 0, 1), code=HORN if k % 3 == 0 else SHELL, tip=0.0)
    for k in range(5):
        d, _ = around(72 * k + 20)
        rib(hull, [d * 3.6 + UP * -23.5, d * 8.6 + UP * -23.0, d * 12.2 + UP * -27.4, d * 11.6 + UP * -32.4], 1.7, 1.5, rng, breaks=4, count=9, up=UP, flare=0.14)
    spike(hull, (0, -28, 0), (0, -34, 0), 3.0, code=HORN, sides=8)

    # Calyx under the orb: a black bowl whose cracks lead the light upwards
    lathe(hull, [(-6.2, 8.4), (-4.6, 10.4), (-3.2, 10.9), (-2.4, 10.3), (-2.2, 9.2), (-3.4, 6.4), (-4.2, 0)], look((0, 0, 0), UP, (0, 0, 1)), 30, codes=[SHELL, HORN, HORN, SINEW, SINEW, SINEW], cap=(False, False), tone=0.55)
    lathe(hull, [(-3.6, 6.2), (-3.2, 5.8), (-2.9, 3.0), (-2.7, 0)], look((0, 0, 0), UP, (0, 0, 1)), 24, codes=[HIDDEN, STRIP, STRIP], emit=[0.05, 0.06, 0.12, 0.3], cap=(False, False))
    for k in range(15):  # thorns between the hinges
        if k % 5 == 0:
            continue
        d, w = around(24 * k)
        tall = 7.0 if k % 5 in (1, 4) else 10.5
        rib(hull, [d * 9.8 + UP * -4.4, d * 11.6 + UP * (-3.4 + tall * 0.35), d * 11.2 + UP * (-3.4 + tall * 0.72), d * 9.9 + UP * (-3.4 + tall)], 0.85, 0.6, rng, breaks=3, count=7, up=d)
    for k in range(3):  # sockets of the claws
        d, w = around(120 * k)
        m = look(d * HINGE[0] + UP * HINGE[1], w, d)
        lathe(hull, [(-4.0, 1.5), (-3.8, 2.5), (-2.6, 2.7), (-2.5, 2.2), (2.5, 2.2), (2.6, 2.7), (3.8, 2.5), (4.0, 1.5)], m, 14, codes=[HORN, SHELL, SHELL, SINEW, SHELL, SHELL, HORN], cap=(True, True), tone=0.6)

    # Claw: a finger of overlapping shells, two thinner ones beside it, light on the inner side
    claw = model.part("claw_1")
    lean = math.radians(20)  # how far it stands open in the file

    def at(r, y, turn=0.0, off=0.0):
        """Place on the claw as it lies when closed, moved to where it stands open."""
        d, _ = around(turn)
        p = d * r + UP * y
        q = p - vec(0, HINGE[1], HINGE[0])
        c, s = math.cos(lean), math.sin(lean)
        return vec(q[0] + off, HINGE[1] + q[1] * c - q[2] * s, HINGE[0] + q[1] * s + q[2] * c)

    spine = [(9.0, -6.4), (13.0, -1.0), (14.2, 7.0), (13.4, 15.5), (10.2, 22.5), (5.6, 27.4), (1.4, 30.0)]
    sizes = [(2.3, 2.2), (3.6, 2.1), (3.9, 1.9), (3.6, 1.7), (2.9, 1.4), (1.8, 1.0), (0.25, 0.2)]
    finger = Sweep([(at(r, y), w, h) for (r, y), (w, h) in zip(spine, sizes)], up=(0, 0.2, 1), keel=1.15)
    core(claw, finger, 12, 9, 0.84)
    shells(claw, finger, [0.0, 0.17, 0.34, 0.51, 0.67, 0.83, 1.0], count=14, flare=0.16, rng=rng, glow=True)
    seam_light(claw, finger, [(a, 0.75) for a in np.linspace(0.10, 0.93, 14)], 1.1, 0.95, lift=0.35)
    for s in (1, -1):
        side = [(9.4, -4.4, 8), (12.4, 1.5, 28), (12.8, 9.0, 39), (11.4, 17.0, 42), (7.9, 23.6, 43), (3.4, 27.8, 46)]
        path = [at(r, y, s * turn) for r, y, turn in side]
        blade = Sweep([(p, w, h) for p, (w, h) in zip(path, ((1.5, 1.6), (2.0, 1.2), (2.2, 1.0), (1.9, 0.9), (1.3, 0.7), (0.15, 0.12)))], up=(s * 0.35, 0.2, 1), keel=1.35)
        shells(claw, blade, [0.0, 0.25, 0.48, 0.72, 1.0], count=10, flare=0.18, rng=rng, code=HORN, light=True)
        seam_light(claw, blade, [(a, 0.75) for a in np.linspace(0.15, 0.85, 9)], 0.5, 0.7, lift=0.2)
        for i, a in enumerate((0.3, 0.44, 0.58, 0.72)):  # barbs that close the gap to the finger
            p = blade.points(np.array([a]), np.array([0.0 if s < 0 else 0.5]))[0]
            q = finger.points(np.array([a + 0.06]), np.array([0.5 if s < 0 else 0.0]))[0]
            spike(claw, p, p + (q - p) * 0.82, 0.55, code=HORN, sides=5, bend=(0, 0.5, 0.4))
            o = blade.points(np.array([a]), np.array([0.5 if s < 0 else 0.0]))[0]
            spike(claw, o, o + (o - p) * (0.7 - 0.08 * i) + UP * 2.2, 0.5, code=HORN, sides=5, bend=(0, 0.3, 0.3))
    # Skin between the fingers, tight as a sail: closed, it leaves only slits
    for s in (1, -1):
        rows = []
        for r, y, turn in ((10.2, -4.0, 7), (12.0, 1.5, 25), (12.4, 6.0, 33), (12.1, 11.5, 37), (10.9, 17.5, 38), (8.4, 22.5, 36), (5.4, 25.6, 30)):
            rows.append([at(r - 0.5 * math.sin(math.pi * k), y + 1.6 * math.sin(math.pi * k), s * turn * k) for k in np.linspace(0, 1, 5)])
        sheet(claw, rows, 0.3, SINEW)
    for a, h in ((0.2, 5.0), (0.37, 6.0), (0.54, 5.0), (0.70, 3.4)):  # thorns on its back
        p, n = (v[0] for v in finger.at(a, 0.25))
        spike(claw, p - n * 0.8, p + n * h * 0.55 + UP * h, 1.0, code=HORN, sides=6, bend=n * h * 0.22)
    lathe(claw, [(-2.4, 1.6), (-2.3, 2.9), (2.3, 2.9), (2.4, 1.6)], look((0, HINGE[1], HINGE[0]), (1, 0, 0), UP), 14, SHELL, tone=0.5)
    model.pivot("claw_1", (0, HINGE[1], HINGE[0]))
    for k in (1, 2):
        model.copy(f"claw_{k + 1}", "claw_1", rotate("y", 120 * k))

    # The orb: plasma under splinters of a sky that does not fit together any more
    orb = model.part("core")
    m = look(ORB, UP, (0, 0, 1))
    R = 8.1
    lathe(orb, [(R * math.sin(t), R * math.cos(t)) for t in np.linspace(-math.pi / 2 + 0.03, math.pi / 2 - 0.03, 15)], m, 30, HEART, emit=[1.0] * 15, cap=(False, False))
    bm = bmesh.new()
    bmesh.ops.create_icosphere(bm, subdivisions=2, radius=1.0)
    faces = [np.array([v.co[:] for v in f.verts]) for f in bm.faces]
    bm.free()
    for tri in faces:
        if rng.random() > 0.42:
            continue
        c = unit(tri.mean(0))
        k, high = float(rng.uniform(0.62, 0.92)), float(rng.uniform(8.35, 9.0))
        tilt = rng.normal(0, 0.06, 3)
        ps = [ORB + unit(c + (p - c) * k + tilt * np.linalg.norm(p - c)) * high for p in tri]
        f = Face(ps, c)
        plate(orb, f, f.outline, [(0, -0.3, 0), (0, 0.0, 0.4), (0.12, 0.12, 0.6)], SHELL, tone=tone(rng))
    model.pivot("core", ORB)
    model.point("muzzle_orb", ORB, UP, 9)
    model.point("light_core", ORB, UP, 90)
    model.point("smoke_core", ORB + UP * 9, UP, 4)
    model.point("smoke_hull", (0, -10, 7), (0, 0.3, 1), 3)
    finish(model, 6.0, spill=1.1)


# --- portal ---------------------------------------------------------------------------------

MOUTH = 42.0  # metres of the largest ring in use; the file is scaled down to radius 1


def arc_body(r0, r1, half, a0, a1, steps, taper=0.0, chamfer=0.9):
    """Piece of a ring between two angles, as rings of an eight-sided section."""
    rings = []
    for i in range(steps + 1):
        t = math.radians(a0 + (a1 - a0) * i / steps)
        k = 1 - taper * (1 if i in (0, steps) else 0)
        middle, deep = (r0 + r1) / 2, (r1 - r0) / 2 * k
        h, c = half * k, chamfer
        section = [(middle + deep, h - c), (middle + deep - c, h), (middle - deep + c, h), (middle - deep, h - c), (middle - deep, -h + c), (middle - deep + c, -h), (middle + deep - c, -h), (middle + deep, -h + c)]
        rings.append([(math.sin(t) * r, math.cos(t) * r, z) for r, z in section])
    return Body(rings)


def portal():
    model = Model("prop_portal")
    rng = np.random.default_rng(42)
    hull, rotor = model.part("hull"), model.part("rotor")
    face_on = look((0, 0, 0), (0, 0, 1))

    # Spine of the ring: old metal around a groove of light that looks at the mouth
    lathe(hull, [(-1.0, 43.6), (-1.5, 44.2), (-1.5, 46.0), (-0.9, 46.6), (0.9, 46.6), (1.5, 46.0), (1.5, 44.2), (1.0, 43.6)], face_on, 72, codes=[SECONDARY, SECONDARY, SECONDARY, MACHINERY, SECONDARY, SECONDARY, SECONDARY],
          wear=[0.6, 0.6, 0.4, 0, 0, 0.4, 0.6, 0.6], cap=(False, False), tone=0.4)  # fmt: skip
    lathe(hull, [(-0.95, 43.7), (-0.75, 43.45), (0.75, 43.45), (0.95, 43.7)], face_on, 72, codes=[RUBBER, STRIP, RUBBER], emit=[0, 0.75, 0.75, 0], cap=(False, False))

    # Armour: fifteen segments between three keystones, no two worn alike
    count, gap = 18, 1.1
    for k in range(count):
        a0, a1 = k * 20 + gap - 10, (k + 1) * 20 - gap - 10
        if k % 6 == 0:
            continue
        broken = k in (5, 14)
        if broken:  # a corner has come off
            a1 -= 7.5
        piece = arc_body(44.4, 48.6 if k % 2 else 47.8, 2.5 if k % 2 else 2.2, a0, a1, 3, 0.10)
        piece.core(hull, 0, SECONDARY, tone(rng, 0.4))
        for i in range(3):
            for side in (0, 1, 5, 6, 7):
                f = piece.face(i, side)
                size = np.max(f.outline, 0) - np.min(f.outline, 0)
                if side in (1, 5) and rng.random() < 0.85:
                    outline = f.shrunk(0.22)
                    plate(hull, f, outline, [(0, -0.2, 0), (0, 0.10, 0.6), (0.12, 0.2, 0.9)], PRIMARY if rng.random() < 0.7 else BARE, tone=tone(rng))
                elif side == 7 and rng.random() < 0.7:
                    lump(hull, f, 0, 0, (size[0] * 0.8, size[1] * 0.62), 0.3, PRIMARY, 0.1, tone(rng))
        for way in (1, -1):  # carved lines of light, a sign on every other segment
            z = 2.5 if k % 2 else 2.2
            flat = Plane(matrix(vec(0, 0, way * z), vec(1, 0, 0), vec(0, 0, way), vec(0, 1, 0)))
            t = math.radians((a0 + a1) / 2)
            m = flat.m @ matrix(vec(math.sin(t) * 46.4, 0.24, math.cos(t) * 46.4), vec(math.cos(t), 0, -math.sin(t)), UP, vec(math.sin(t), 0, math.cos(t)))
            glyph(hull, m, rng, k)
    # Keystones: hooks that grip the edge of the mouth from outside
    for k in range(3):
        turn = rotate("z", -120 * k)
        stone = Body([[(x * w, y, z * d) for x, z in ((-1, 1), (1, 1), (1.18, 0.5), (1.18, -0.5), (1, -1), (-1, -1), (-1.18, -0.5), (-1.18, 0.5))] for y, w, d in ((43.4, 4.6, 2.6), (45.2, 6.2, 3.6), (48.8, 5.6, 3.4), (51.4, 2.6, 2.2), (54.6, 0.5, 0.4))], turn)
        stone.core(hull, 0, SECONDARY)
        for i in range(3):
            for side in range(8):
                f = stone.face(i, side)
                if side in (0, 4) or i > 0:
                    size = np.max(f.outline, 0) - np.min(f.outline, 0)
                    if min(size) > 1.0:
                        plate(hull, f, f.shrunk(0.25), [(0, -0.2, 0), (0, 0.15, 0.6), (0.15, 0.28, 0.9)], PRIMARY if side in (0, 4) else SECONDARY, tone=tone(rng))
        for side in (0, 4):
            f = stone.face(1, side)
            slit(hull, f, 0.0, 0, 2.6, 0.7, high=0.2, over=0.28, frame=0.3, code=BARE, light=LAMP, emit=0.9)
        stone.band(hull, [("around", i, side) for i in (1, 2) for side in range(8)], 0.35, 0.22, code=BARE, rng=rng)
        for s in (1, -1):  # claws along the rim
            pts = [(s * 5.0, 47.2, 0), (s * 11.0, 50.6, 0), (s * 17.0, 50.0, 0), (s * 22.0, 47.4, 0)]
            pts = [turn[:3, :3] @ vec(*p) for p in pts]
            blade = Sweep([(p, w, h) for p, (w, h) in zip(pts, ((1.2, 1.7), (1.0, 1.4), (0.8, 1.0), (0.1, 0.12)))], up=unit(turn[:3, :3] @ vec(0, 1, 0)), keel=1.2)
            shells(hull, blade, [0.0, 0.33, 0.66, 1.0], count=8, flare=0.14, rng=rng, code=SHELL, light=True)
    # Braces across the back of the spine
    for k in range(36):
        t = math.radians(k * 10 + 5)
        d = vec(math.sin(t), math.cos(t), 0)
        f = Face([d * 46.6 + vec(math.cos(t) * a, -math.sin(t) * a, z) for a, z in ((-0.5, -1.3), (0.5, -1.3), (0.5, 1.3), (-0.5, 1.3))], d, (0, 0, 1))
        lump(hull, f, 0, 0, (2.4, 0.9), 0.55, BARE if k % 3 == 0 else SECONDARY, 0.12, tone(rng))

    # Rotor: a thin hoop of light in dashes, the only thing that ever moves
    for k in range(24):
        a0, a1 = k * 15 + 1.0, k * 15 + (12.0 if k % 4 else 8.0)
        for r0, r1, half, code, e in ((42.45, 43.1, 0.55, SECONDARY, 0), (42.40, 42.55, 0.3, ENGINE, 0.8)):
            isle = Geo.new_isle()
            loops = []
            for a in np.linspace(a0 + (0.5 if e else 0), a1 - (0.5 if e else 0), 4):
                t = math.radians(a)
                loops.append(rotor.verts([(math.sin(t) * r, math.cos(t) * r, z) for r, z in ((r0, -half), (r0, half), (r1, half), (r1, -half))], 0 if e else 0.5, e))
            for one, two in zip(loops, loops[1:]):
                rotor.strip(one, two, code, isle, 0.5)
            rotor.face(loops[0], code, isle)
            rotor.face(loops[-1], code, isle)
    model.pivot("rotor", (0, 0, 0))
    for k in range(3):
        t = math.radians(120 * k)
        model.point(f"beacon_{k + 1}", vec(math.sin(t), math.cos(t), 0) * 54.8 / MOUTH, vec(math.sin(t), math.cos(t), 0), 2 / MOUTH)
    for geo in model.parts.values():
        geo.v = [p / MOUTH for p in geo.v]
        geo.uv = [None if uv is None else tuple((u / MOUTH, v / MOUTH) for u, v in uv) for uv in geo.uv]
    finish(model, 4.0 / MOUTH, spill=1.0)


def glyph(geo, m, rng, seed):
    """Sign cut into the metal: strokes of light on a grid, never the same twice."""
    face = Plane(m)
    strokes = [(-1.1, -2.4, 0, 1.9), (0.0, 0.0, 1, 3.4), (1.0, 2.2, 0, 1.6), (0.9, -1.2, 1, 1.5), (-1.0, 1.6, 1, 1.8)]
    for i, (a, b, across, long) in enumerate(strokes):
        if (seed * 7 + i * 3) % 5 < 2:
            continue
        x, y = (0.13, long / 2) if across else (long / 2 * 0.6, 0.13)
        plate(geo, face, [(a - x, b - y), (a + x, b - y), (a + x, b + y), (a - x, b + y)], [(0, -0.2, 0), (0, 0.06, 0)], RUBBER, fill_code=STRIP, emit=float(rng.uniform(0.35, 0.8)))


def finish(model, distance, **more):
    for name, geo in model.parts.items():
        print(f"    {name:<16}{geo.triangles():>7}")
    model.finish(ao_distance=distance, ao_samples=int(os.environ.get("AO", 64)), **more)


MODELS = {"alien_anchor": anchor, "prop_portal": portal}
wanted = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else list(MODELS)
for name in wanted:
    MODELS[name]()
