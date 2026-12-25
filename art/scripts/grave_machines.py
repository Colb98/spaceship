"""Builds the large machines of the old fleet that the player wakes up in chapter 6, one file each.

    /Applications/Blender.app/Contents/MacOS/Blender --background --python art/scripts/grave_machines.py [-- name ...]

`prop_jump_gate`, `prop_turbine`, `prop_collector` and `prop_sentry`. All of their light is on the
strip channel, so that a machine without power is completely dark. Shapes: src/gameplay/Derelict.ts.
"""

import math
import os
import sys

import numpy as np

sys.dont_write_bytecode = True
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from forgekit import ram  # noqa: E402
from shipkit import (  # noqa: E402
    ACCENT, BARE, DECAL_ACCENT, DECAL_DARK, FOIL, HOT, LENS, MACHINERY, PRIMARY, RUBBER, SECONDARY, STRIP, Foil, Geo, Loft, Model, Plane, Tube, box,
    decal, lathe, look, matrix, move, pipe, plate, port, prism, rotate, seam, slab, vec, vent,
)  # fmt: skip
from stationkit import dish, quad, truss  # noqa: E402
from wreckkit import Hoop, armour, foil_body, girder, hoop_core, hoop_plates, hoop_rib, patch, shade, sheet, tear, trailing  # noqa: E402

UP = (0, 1, 0)


def finish(model, reach, samples=64):
    for part, geo in model.parts.items():
        print(f"    {part:<16}{geo.triangles():>7}")
    model.finish(ao_distance=reach, ao_samples=samples)


def section(outer, deep, cut):
    """Corners of a ring: outer face first, then round by the back and the inside to the front."""
    o, d, c = outer, deep, cut
    return [(o, d - c), (o, -d + c), (o - c, -d), (-o + c, -d), (-o, -d + c), (-o, d - c), (-o + c, d), (o - c, d)]


OUTER, OUTER_BACK, BACK, INNER_BACK, INNER, INNER_FRONT, FRONT, OUTER_FRONT = range(8)


def tube_light(geo, surface, outline, height=0.5, frame=0.35, emit=1.0, code=STRIP, da=None, frame_code=SECONDARY):
    """Glass over a lamp, in a steel frame, at the scale of machines."""
    plate(geo, surface, outline, [(0, -0.3, 0), (0, height, 1), (frame, height, 0.5), (frame + 0.05, height - 0.28, 0)], frame_code, fill_code=code, emit=emit, da=da)


def bracket(geo, hoop, angle, wide, thick, rng, code=PRIMARY):
    """Block clamped around the ring, with bolts, a ram and a hatch."""
    o = hoop.corners[:, 0].max()
    d = hoop.corners[:, 1].max()
    turn = rotate("z", angle)
    r = hoop.radius
    for s in (1, -1):
        box(geo, (o * 2 + thick * 2.2, wide, thick), turn @ move(r, 0, s * (d + thick * 0.35)), 0.22, code, tone=shade(rng, 0.45))
        for x in (o * 0.75, -o * 0.75):
            for y in (wide * 0.33, -wide * 0.33):
                lathe(geo, [(0, 0.75), (0.55, 0.55)], turn @ look((r + x, y, s * (d + thick * 0.82)), (0, 0, s)), 6, BARE, wear=[0.8, 1], cap=(False, True))
    box(geo, (thick, wide, d * 2 + thick), turn @ move(r + o + thick * 0.4, 0, 0), 0.22, SECONDARY)
    box(geo, (thick * 0.8, wide * 0.9, d * 2 + thick), turn @ move(r - o - thick * 0.3, 0, 0), 0.22, SECONDARY)
    return turn


# --- jump gate ------------------------------------------------------------------------------


def jump_gate():
    """A ring for ships of the line, dead for a century. Six arcs of light run around the inside,
    and eight arms fold out of it when it charges."""
    model = Model("prop_jump_gate")
    geo = model.part("hull")
    rng = np.random.default_rng(75)
    hoop = Hoop(75, section(5.6, 5.4, 2.3))
    hoop_core(geo, hoop, 1.0, 48)
    cells = list(np.arange(0, 361, 15.0))
    bare = {(3, FRONT), (3, INNER_FRONT), (4, FRONT), (9, BACK), (14, OUTER), (14, OUTER_FRONT), (15, FRONT), (15, OUTER_FRONT), (15, OUTER), (16, OUTER), (20, BACK), (20, INNER_BACK), (21, INNER_FRONT)}

    def pick(i, facet):
        if (i, facet) in bare:
            return None
        if facet == INNER:
            return {"code": SECONDARY, "height": 0.15}
        if facet in (INNER_BACK, INNER_FRONT):
            return SECONDARY
        if facet in (OUTER_FRONT, OUTER_BACK) and i % 6 == 0:
            return ACCENT
        if (i, facet) in ((2, FRONT), (13, OUTER), (10, BACK), (22, FRONT)):
            return {"code": PRIMARY, "tear": {1: (4, -3.2, 0)}}
        return {"code": PRIMARY if (i * 7 + facet) % 11 else SECONDARY, "split": 2 if facet in (FRONT, BACK) and i % 3 == 1 else 1}

    hoop_plates(geo, hoop, cells, range(8), pick, rng, height=0.38, root=-1.05, gap=0.22, bevel=0.10, da=5, frame=(0.8, 0.7), plain=(OUTER, OUTER_BACK, OUTER_FRONT, INNER_BACK, INNER_FRONT, INNER))
    for i in range(24):
        hoop_rib(geo, hoop, 15.0 * i, 1.9 if i % 3 else 2.8, 0.75 if i % 3 else 1.15, SECONDARY if i % 3 else PRIMARY)
    # Windings behind the lost plates
    for a in np.arange(46.5, 74, 2.4):
        for face in (FRONT,):
            girder(geo, *hoop.at(np.full(3, a), np.linspace(face + 0.08, face + 0.92, 3)), 1.0, 0.7, 0.55, HOT if int(a) % 4 else BARE, 0.6)
    # Light around the inside, in six arcs that come on one after the other
    for k in range(6):
        arc = model.part(f"arc_{k + 1}")
        for j in range(4):
            a0 = 60 * k + 15 * j + 1.4
            for b0, b1 in ((INNER + 0.38, INNER + 0.62),):
                tube_light(arc, hoop, [(a0, b0), (a0 + 12.2, b0), (a0 + 12.2, b1), (a0, b1)], 0.95, 0.30, da=6.1)
            for facet in (FRONT, BACK):  # and small lamps on both faces, to be seen from afar
                tube_light(arc, hoop, [(a0 + 3.2, facet + 0.13), (a0 + 9.2, facet + 0.13), (a0 + 9.2, facet + 0.25), (a0 + 3.2, facet + 0.25)], 1.0, 0.2, 0.9)
        model.pivot(f"arc_{k + 1}", (0, 0, 0))
    # Arms: folded they lie across the inside of the ring
    for k in range(8):
        turn = rotate("z", 45 * k + 22.5)
        bracket(geo, hoop, 45 * k + 22.5, 7.0, 1.5, rng, ACCENT if k in (1, 5) else PRIMARY)
        for s in (1, -1):  # bearings of the hinge
            box(geo, (4.0, 1.2, 3.4), turn @ move(68.4, s * 2.3, 6.2), 0.18, SECONDARY)
        vane = Geo()
        arm(vane, rng, k)
        part = model.part(f"vane_{k + 1}")
        part.add(vane, turn)
        model.pivot(f"vane_{k + 1}", (turn @ np.array([67.6, 0, 6.6, 1]))[:3])
    # Tanks and pipes on the outside, a control room with dark windows at the bottom
    for a in (0, 90, 135, 180, 225, 315):
        for d in (-3.6, 3.6):
            at = rotate("z", a + d) @ move(82.0, 0, 0)
            lathe(geo, [(-3.4, 0.4), (-2.9, 1.4), (-2.0, 1.7), (2.0, 1.7), (2.9, 1.4), (3.4, 0.4)], at, 10, codes=[SECONDARY, PRIMARY, (HOT, PRIMARY, FOIL)[(a // 45) % 3], PRIMARY, SECONDARY], wear=[0, 0.6, 0.6, 0.6, 0.6, 0])
        slab(geo, (1.4, 9, 1.0), rotate("z", a) @ move(80.9, 0, 0), SECONDARY)
    for z, r in ((2.4, 0.45), (-1.2, 0.6), (-2.6, 0.35)):
        for a0, a1 in ((100, 128), (232, 262), (322, 352)):
            pipe(geo, [(math.cos(math.radians(a)) * 81.4, math.sin(math.radians(a)) * 81.4, z) for a in np.linspace(a0, a1, 7)], r, 6, (HOT, BARE, RUBBER)[int(r * 10) % 3])
    room = move(0, -83.6, 0)
    house = Loft([(-7.4, [(4.5, 2.6), (6.0, 1.2), (6.0, -1.8), (4.8, -3.0)]), (0, [(5.4, 3.0), (7.4, 1.6), (7.4, -2.2), (5.6, -3.6)]), (7.4, [(4.5, 2.6), (6.0, 1.2), (6.0, -1.8), (4.8, -3.0)])], m=room)
    armour(geo, house, [seam(z, [0] * 4) for z in (7.2, 2.6, -2.6, -7.2)], range(8), lambda bay, f: None if (bay, f) == (0, 1) else SECONDARY if f in (2, 3, 4) else PRIMARY, rng, inset=0.4, height=0.16, da=8, frame=(0.35, 0.35))
    for s in (1, -1):
        for z in np.arange(-6, 6.1, 1.5):
            face = Plane(house.frame(z, 1.5 if s > 0 else 5.5, 0.18))
            plate(geo, face, [(-0.5, -0.45), (0.5, -0.45), (0.5, 0.45), (-0.5, 0.45)], [(0, -0.1, 0), (0, 0.08, 0.8), (0.08, 0.1, 1), (0.12, 0.03, 0)], SECONDARY, fill_code=LENS)
    dish(geo, (4.0, -89.0, 1.0), (0.4, -1, 0.3), 3.0, PRIMARY)
    truss(geo, (-4, -87, 0), (-7, -94, 0), 1.6, 3, 0.22, 0.12)
    # Marks for pilots
    for a in (0, 180):
        decal(geo, hoop, a + 7.5, FRONT + 0.5, 9.0, 4.5, "chevrons", DECAL_ACCENT, turn=0, lift=0.55, steps=(3, 3))
        decal(geo, hoop, a + 97.5, FRONT + 0.5, 8.0, 4.0, "03", DECAL_DARK, turn=0, lift=0.55, steps=(3, 3))
        decal(geo, hoop, a + 7.5, BACK + 0.5, 9.0, 4.5, "chevrons", DECAL_ACCENT, turn=0, lift=0.55, steps=(3, 3))
        decal(geo, hoop, a + 52.5, OUTER + 0.5, 9.0, 3.4, "hazard", DECAL_ACCENT, turn=0, lift=0.55, steps=(3, 3))
    for a, long in ((226, 26), (232, 19), (300, 22), (52, 24), (58, 15)):
        c, s = math.cos(math.radians(a)), math.sin(math.radians(a))
        trailing(geo, (c * 70, s * 70, 4), (-c * 0.4, -s * 0.4 - 0.5, 0.5), long, rng, 0.35, (RUBBER, HOT)[int(long) % 2])
    model.point("light_gate", (0, 0, 0), (0, 0, 1), 200)
    model.point("beacon_top", (0, 83, 0), UP, 2)
    model.point("smoke_hull", (0, 82, 0), UP, 4)
    finish(model, 6.0)


def arm(geo, rng, k):
    """Emitter arm at angle 0, folded: from the hinge at the front edge back along the inner face."""
    loft = Loft([(-10.5, [(0.35, 0.5), (0.7, 0.2), (0.7, -0.4), (0.4, -0.6)]), (-7.0, [(0.9, 0.9), (1.5, 0.4), (1.5, -0.5), (0.9, -0.9)]), (2.0, [(1.3, 1.2), (2.1, 0.6), (2.1, -0.6), (1.3, -1.1)]), (6.4, [(1.1, 1.0), (1.8, 0.5), (1.8, -0.5), (1.1, -1.0)])],
                m=move(66.6, 0, 0) @ rotate("z", 90))  # fmt: skip
    armour(geo, loft, [seam(z, [0, 0.1, 0.1, 0]) for z in (6.2, 1.0, -10.3)], (0, 1, 3, 5, 6, 7),
           lambda bay, f: None if (bay * 5 + f + k) % 17 == 3 else (SECONDARY, PRIMARY)[bay] if f not in (2, 3, 4) else SECONDARY, rng, inset=0.28, height=0.12, da=20, frame=(0.4, 0.25))  # fmt: skip
    for facet in (7, 3):
        tube_light(geo, loft, [(1.8, facet + 0.40), (-9.4, facet + 0.32), (-9.4, facet + 0.68), (1.8, facet + 0.60)], 0.55, 0.12, 1.0)
    lathe(geo, [(-2.8, 0.7), (-2.6, 1.1), (2.6, 1.1), (2.8, 0.7)], look((67.6, 0, 6.6), (0, 1, 0), (0, 0, 1)), 10, codes=[BARE, SECONDARY, BARE], wear=[0.8, 1, 1, 0.8])
    # Emitter at the tip: three prongs around a lens
    tip = look((66.6, 0, -10.4), (0, 0, -1))
    lathe(geo, [(-0.2, 0.9), (0.5, 1.1), (0.9, 0.95), (0.9, 0.7)], tip, 10, codes=[SECONDARY, BARE, SECONDARY], wear=[0, 1, 1, 0], cap=(False, False))
    lathe(geo, [(0.6, 0.7), (1.0, 0.62), (1.5, 0.3), (1.6, 0)], tip, 10, STRIP, emit=[1] * 4, cap=(False, False))
    for i in range(3):
        t = 2 * math.pi * i / 3
        pipe(geo, [(tip @ np.array([math.cos(t) * r, math.sin(t) * r, z, 1]))[:3] for r, z in ((1.0, 0.4), (1.15, 1.4), (0.75, 2.6))], 0.16, 5, BARE)


# --- turbine --------------------------------------------------------------------------------


def turbine():
    """Housing and wheel. The blades sit at the rim: the middle, 80 m across, stays open."""
    model = Model("prop_turbine")
    geo = model.part("hull")
    stator = model.part("stator")
    rng = np.random.default_rng(62)
    hoop = Hoop(62, section(5.6, 5.6, 2.2))
    hoop_core(geo, hoop, 1.1, 40)
    cells = list(np.arange(0, 361, 18.0))
    open_cells = (3, 4, 12)

    def pick(i, facet):
        if i in open_cells and facet in (FRONT, INNER_FRONT, OUTER_FRONT, OUTER):
            return None if facet in (FRONT, OUTER) else {"code": SECONDARY, "height": 0.1}
        if (i, facet) in ((8, BACK), (17, BACK), (16, OUTER), (7, OUTER_BACK)):
            return None
        if facet == INNER:
            return {"code": BARE if i % 2 else SECONDARY, "height": 0.12}
        if facet in (INNER_FRONT, INNER_BACK):
            return SECONDARY
        if i in (2, 5, 11, 13) and facet == FRONT:
            return {"code": PRIMARY, "tear": {(1 if i in (2, 11) else 3): (4, -4.0 if i in (2, 11) else 4.0, 0)}}
        if facet in (FRONT, BACK) and i % 5 == 0:
            return ACCENT
        return {"code": PRIMARY, "split": 2 if facet in (FRONT, BACK) and i % 2 else 1}

    hoop_plates(geo, hoop, cells, range(8), pick, rng, height=0.38, root=-1.15, gap=0.2, bevel=0.10, da=6, frame=(0.7, 0.6), plain=(OUTER, OUTER_BACK, OUTER_FRONT, INNER_BACK, INNER_FRONT, INNER))
    for i in range(20):
        hoop_rib(geo, hoop, 18.0 * i, 1.8 if i % 5 else 3.0, 0.8 if i % 5 else 1.3, SECONDARY if i % 5 else PRIMARY)
    # Copper coils in the open cells, wound around iron
    for i in open_cells:
        for a in np.arange(i * 18 + 1.5, i * 18 + 17, 2.6):
            p, n = hoop.at(np.full(2, a), np.array([FRONT + 0.12, FRONT + 0.88]))
            girder(geo, p, n, 1.7, 1.6, -0.1, HOT, 0.55)
            for b in (0.2, 0.4, 0.6, 0.8):
                q, m = hoop.at(np.array([a - 0.95, a + 0.95]), np.full(2, FRONT + b))
                girder(geo, q, m, 0.45, 0.5, -0.4, FOIL, 0.4)
        # A curl of the old skin that still hangs on
        tear_plate = tear([(i * 18 + 2, FRONT + 0.1), (i * 18 + 9, FRONT + 0.1), (i * 18 + 9, FRONT + 0.9), (i * 18 + 2, FRONT + 0.9)], {1: (6, -4.0, 0)}, rng)
        plate(geo, hoop, tear_plate, [(0, 0.1, 0.5), (0, 0.42, 1)], PRIMARY, lift=lambda a, _b, i=i: 3.4 * np.clip((a - i * 18 - 2) / 7, 0, 1) ** 2)
    # Lamps that light up with the speed, on both sides of the inner edge
    for i in range(20):
        a0 = i * 18 + 3
        for facet in (INNER_FRONT, INNER_BACK):
            tube_light(stator, hoop, [(a0, facet + 0.32), (a0 + 12, facet + 0.32), (a0 + 12, facet + 0.68), (a0, facet + 0.68)], 1.0, 0.24, 0.9, da=6)
    model.pivot("stator", (0, 0, 0))
    # Three stumps of the arms that held it to the station, with cables that led there
    for k, a in enumerate((90, 210, 330)):
        turn = bracket(geo, hoop, a, 11, 1.6, rng, (PRIMARY, ACCENT, PRIMARY)[k])
        at = lambda *p, turn=turn: (turn @ np.array([*p, 1]))[:3]  # noqa: E731
        long = (9, 5.5, 12)[k]
        truss(geo, at(68, 0, 0), at(68 + long, float(rng.normal(0, 1)), float(rng.normal(0, 1))), 5.0, 3 + k, 0.5, 0.28, SECONDARY)
        for y, z in ((3.6, 2), (-3.4, -2.4), (3.0, -3)):
            trailing(geo, at(68, y, z), turn[:3, 0] + rng.normal(0, 0.35, 3), long * 1.5, rng, 0.4, (RUBBER, HOT)[int(y > 3.2)])
        for y in (4.2, -4.2):
            pipe(geo, [at(68.6, y, 0), at(71.5, y * 1.05, 0.4), at(73.0, y * 1.3, 1.4)], 0.8, 8, BARE, smooth=1)
    for a in (30, 150, 270):  # bearings of the wheel, on the inside
        turn = rotate("z", a)
        box(geo, (3.0, 9.0, 8.5), turn @ move(56.2, 0, 0), 0.3, ACCENT)
        vent(geo, turn @ move(0, 0, 0) @ matrix(vec(61, 0, 6.0), vec(0, 1, 0), vec(0, 0, 1), vec(1, 0, 0)), 5.0, 6.0, 6, SECONDARY, BARE, height=0.5)
    for a in (45, 225):
        decal(geo, hoop, a, FRONT + 0.5, 8.0, 4.0, "danger", DECAL_DARK, turn=0, lift=0.55, steps=(3, 3))
        decal(geo, hoop, a, BACK + 0.5, 8.0, 4.0, "danger", DECAL_DARK, turn=0, lift=0.55, steps=(3, 3))
        decal(geo, hoop, a + 54, OUTER + 0.5, 9.0, 3.0, "hazard", DECAL_ACCENT, turn=0, lift=0.55, steps=(3, 2))
    # Wheel: a rim, thirty blades that overlap like those of an old fan, and a band inside them that
    # has broken open. The gap and the painted blades show how fast it turns.
    wheel = model.part("wheel")
    rim = Hoop(53.2, section(1.5, 3.6, 0.7))
    hoop_core(wheel, rim, 0.0, 40, code=SECONDARY)
    for facet in (FRONT, BACK):
        for i in range(15):
            a0 = i * 24
            plate(wheel, rim, [(a0 + 0.8, facet + 0.05), (a0 + 23.2, facet + 0.05), (a0 + 23.2, facet + 0.95), (a0 + 0.8, facet + 0.95)], [(0, -0.1, 0), (0, 0.16, 0.9), (0.06, 0.22, 1)], ACCENT if i in (0, 1, 8) else BARE, da=8)
    band = Hoop(40.0, section(0.45, 2.0, 0.15))
    hoop_core(wheel, band, 0.0, 26, 4.0, 262.0, code=BARE)
    for i in range(8):
        a0 = 6 + i * 32
        plate(wheel, band, [(a0, INNER + 0.1), (a0 + 30, INNER + 0.1), (a0 + 30, INNER + 0.9), (a0, INNER + 0.9)], [(0, -0.1, 0), (0, 0.1, 0.9), (0.05, 0.14, 1)], ACCENT if i in (0, 4) else PRIMARY, da=10)
    count, lost, bent = 30, (23, 24, 26), (22, 28)
    for i in range(count):
        turn = rotate("z", (i + 0.5) * 360 / count)
        blade = Geo()
        box(blade, (1.6, 2.2, 6.2), move(51.4, 0, 0) @ rotate("x", -30), 0.16, SECONDARY)
        reach = 47.0 if i in lost else 40.4
        lean = 3.0 if i in bent else 0.0
        stations = []
        for x, chord, twist, thick in ((51.4, 7.4, 34, 0.95), (46.0, 8.4, 45, 0.62), (40.4, 7.0, 56, 0.30)):
            if x < reach - 0.1:
                x = reach
            t = math.radians(twist)
            d = vec(0, math.sin(t), math.cos(t)) * chord / 2
            off = vec(0, 0, lean * ((51.4 - x) / 11) ** 2)
            stations.append((vec(x, 0, 0) + off + d, vec(x, 0, 0) + off - d, thick))
            if x == reach:
                break
        foil = Foil(stations, up=(0, math.cos(math.radians(45)), -math.sin(math.radians(45))), blunt=(0.3, 0.12))
        painted = i % 15 == 0
        foil_body(blade, foil, 0, len(stations) - 1, 2 * (len(stations) - 1), ACCENT if painted else PRIMARY if i % 3 else HOT, chords=(0, 0.1, 0.45, 1))
        for surface in (foil.top, foil.bottom):  # worn steel along the leading edge
            last = len(stations) - 1
            plate(blade, surface, [(0.08, 0.02), (last - 0.03, 0.02), (last - 0.03, 0.16), (0.08, 0.16)], [(0, -0.02, 0), (0, 0.08, 1)], BARE, da=0.5)
        if i not in lost:  # a lamp at the tip: turning, they draw a ring of light
            for end, way in ((stations[-1][0], 1), (stations[-1][1], -1)):
                lathe(blade, [(-0.4, 0.5), (0.35, 0.6), (0.9, 0)], look(end + vec(-0.1, 0, way * 0.1), (-0.3, 0, way), UP), 6, codes=[SECONDARY, STRIP], emit=[1, 1, 1], cap=(False, False))
        wheel.add(blade, turn)
    model.pivot("wheel", (0, 0, 0))
    model.point("light_hub", (0, 0, 0), (0, 0, 1), 160)
    model.point("smoke_hull", (0, 66, 0), UP, 4)
    finish(model, 5.0)


# --- collector ------------------------------------------------------------------------------


def collector():
    """Mast with eight leaves of cells. In the file they stand open; the game folds them forward."""
    model = Model("prop_collector")
    geo = model.part("hull")
    rng = np.random.default_rng(48)
    m = look((0, 0, 0), UP, (0, 0, 1))
    shape = Tube(4.4, m)
    lathe(geo, [(-33.5, 3.2), (-32, 4.0), (32, 4.0), (33.5, 3.2)], m, 20, MACHINERY)
    breaks = [-32.5, -27, -20.5, -14, -7, -0.5, 6, 13, 20, 26.5, 32.5]
    for row, (z0, z1) in enumerate(zip(breaks, breaks[1:])):
        for k in range(8):
            if (row * 5 + k * 3) % 23 == 7:
                for z in np.linspace(z0 + 0.6, z1 - 0.6, 5):
                    girder(geo, *shape.at(np.full(4, z), np.linspace(k * 45 + 1, k * 45 + 44, 4)), 0.35, 0.35, 0.05, SECONDARY)
                continue
            code = ACCENT if row in (0, 9) else SECONDARY if (row + k) % 9 == 0 else PRIMARY
            cell = [(z0 + 0.12, k * 45 + 1.2), (z1 - 0.12, k * 45 + 1.2), (z1 - 0.12, k * 45 + 43.8), (z0 + 0.12, k * 45 + 43.8)]
            torn = (row, k) in ((2, 6), (6, 5), (8, 2))
            if torn:
                cell = tear(cell, {1: (4, -2.6, 0)}, rng)
            plate(geo, shape, cell, sheet(0.2 * float(rng.uniform(0.7, 1.4)), -0.45, 0.06, 0.0), code, db=None if torn else 15, tone=shade(rng))
    # Ends: an aerial and a lamp above, a torn foot below
    lathe(geo, [(32.4, 4.6), (33.2, 4.8), (34.0, 4.0), (34.6, 2.4), (36.4, 2.0), (36.8, 1.0)], m, 18, codes=[SECONDARY, BARE, PRIMARY, SECONDARY, BARE], wear=[0, 1, 1, 0.6, 1, 1])
    pipe(geo, [(0.8, 36, 0), (0.8, 41, 0)], 0.12, 5, BARE)
    lathe(geo, [(-32.4, 4.6), (-33.4, 4.9), (-34.2, 4.4), (-34.4, 3.0), (-33.6, 2.6)], m, 18, codes=[SECONDARY, BARE, SECONDARY, RUBBER], wear=[0, 1, 1, 1, 0], cap=(False, True))
    truss(geo, (0, -33, 0), (1.2, -40, -0.8), 3.2, 4, 0.34, 0.2, SECONDARY)
    for x, z, long in ((1.4, 1.0, 12), (-1.8, 0.4, 9), (0.4, -1.8, 15)):
        trailing(geo, (x, -34, z), (x * 0.2, -1, z * 0.2), long, rng, 0.3, (RUBBER, HOT)[int(long) % 2])
    # Back: battery blocks, a radiator, cables down the mast
    for y in (-22, -8, 8, 22):
        box(geo, (6.4, 6.0, 3.4), move(0, y, -5.6), 0.3, SECONDARY if y % 16 else HOT, tone=0.4)
        vent(geo, matrix(vec(0, y, -7.3), vec(1, 0, 0), vec(0, 0, -1), vec(0, 1, 0)), 4.4, 5.0, 6, SECONDARY, BARE, height=0.3)
    for x, code in ((2.3, RUBBER), (-2.5, HOT), (3.3, BARE)):
        pipe(geo, [(x, -30, -4.2), (x * 1.1, -14, -5.0), (x, 0, -4.4), (x * 1.15, 15, -5.0), (x, 30, -4.2)], 0.34, 6, code, smooth=1)
    lamp = model.part("charge")
    for i in range(10):  # column of lamps on the face of the mast: how full it is
        y = -15 + i * 3.4
        face = Plane(shape.frame(y, 90, 0.24))
        tube_light(lamp, face, [(-1.1, -0.8), (1.1, -0.8), (1.1, 0.8), (-1.1, 0.8)], 0.3, 0.18, 1.0)
    model.pivot("charge", (0, 0, 0))
    decal(geo, shape, 27.5 + 2, 90, 4.4, 2.2, "danger", DECAL_DARK, lift=0.32, steps=(4, 1))
    decal(geo, shape, -23.5, 90, 4.4, 4.4, "emblem", DECAL_ACCENT, lift=0.32, trim=(0.25, 0, 0.75, 1), steps=(4, 1))

    # Leaves: four on each side, 12.2 high and 19.4 wide, in a common frame at z 5
    for row, y in enumerate((19.5, 6.5, -6.5, -19.5)):
        for s, side in ((1, "r"), (-1, "l")):
            leaf = model.part(f"vane_{side}{row + 1}")
            panel(leaf, s, y, rng, (row * 2 + (s > 0)) % 8)
            model.pivot(f"vane_{side}{row + 1}", (s * 4.9, y, 4.2))
            for dy in (4.0, -4.0):  # hinges, and rams that push the leaves open
                box(geo, (2.4, 1.3, 2.6), move(s * 4.0, y + dy, 3.6), 0.18, SECONDARY)
                lathe(geo, [(-0.9, 0.5), (-0.8, 0.7), (0.8, 0.7), (0.9, 0.5)], look((s * 4.9, y + dy, 4.2), UP, (0, 0, 1)), 9, codes=[BARE, HOT, BARE], wear=[1, 1, 1, 1])
            ram(geo, (s * 3.6, y, -3.0), (s * 6.4, y, 1.6), 0.55, 0.6, 8)
    model.point("light_panel", (0, 0, 14), (0, 0, 1), 110)
    model.point("beacon_top", (0.8, 41, 0), UP, 1)
    model.point("smoke_hull", (0, 30, 0), UP, 3)
    finish(model, 4.0)


def panel(geo, s, y, rng, index):
    """One leaf: a steel frame, cells in front, ribs behind. Its cells are strips: dark glass until
    `setStripGlow` lights them."""
    x0, x1, h = 5.4, 24.0, 6.1
    middle = move(s * (x0 + x1) / 2, y, 5.0)
    wide = x1 - x0
    face = matrix(middle[:3, 3], vec(1, 0, 0), vec(0, 0, 1), vec(0, 1, 0))  # normal +Z, a up, b right
    prism(geo, [(-h, -wide / 2), (h, -wide / 2), (h, wide / 2 - 1.2), (h - 1.2, wide / 2), (-h + 1.2, wide / 2), (-h, wide / 2 - 1.2)] if s > 0 else [(-h, -wide / 2 + 1.2), (-h + 1.2, -wide / 2), (h - 1.2, -wide / 2), (h, -wide / 2 + 1.2), (h, wide / 2), (-h, wide / 2)],
          0.8, face, 0.14, SECONDARY)  # fmt: skip
    front = Plane(face @ move(0, 0.4, 0))
    columns, rows = 5, 3
    for i in range(rows):
        for j in range(columns):
            a0, a1 = -h + 0.5 + i * (2 * h - 0.7) / rows, -h + 0.3 + (i + 1) * (2 * h - 0.7) / rows
            b0, b1 = -wide / 2 + 0.6 + j * (wide - 1.0) / columns, -wide / 2 + 0.4 + (j + 1) * (wide - 1.0) / columns
            pick = (i * 5 + j * 3 + index * 7) % 29
            if pick == 4:  # a cell that is gone: the frame behind it
                slab(geo, (b1 - b0, 0.14, 0.3), front.m @ move((b0 + b1) / 2, 0.05, (a0 + a1) / 2), BARE)
                continue
            cell = [(a0, b0), (a1, b0), (a1, b1), (a0, b1)]
            if pick == 11:  # patched with a sheet of anything
                plate(geo, front, tear(cell, {1: (3, 0, -0.5)}, rng), [(0, -0.05, 0), (0, 0.16, 1)], HOT, tone=shade(rng))
                continue
            plate(geo, front, cell, [(0, -0.05, 0), (0, 0.14, 0.7), (0.05, 0.18, 0.8), (0.16, 0.18, 0.2)], BARE, fill_code=LENS)
            # Glass first; the light lies on it as a grid of thin lines and a dim field
            quad(geo, front, (a0 + a1) / 2, (b0 + b1) / 2, b1 - b0 - 0.9, a1 - a0 - 1.0, STRIP, 0.05, 0.21)
            for t in (0.0, 0.33, 0.67, 1.0):
                b = b0 + 0.45 + (b1 - b0 - 0.9) * t
                bright = float(rng.uniform(0.35, 0.7))
                quad(geo, front, (a0 + a1) / 2, b, 0.10, a1 - a0 - 0.8, STRIP, bright, 0.27)
            a = (a0 + a1) / 2
            quad(geo, front, a, (b0 + b1) / 2, b1 - b0 - 0.8, 0.10, STRIP, 0.4, 0.28)
    back = Plane(face @ rotate("z", 180) @ move(0, 0.4, 0))
    for j in range(3):  # ribs, cross brace and faded sheets on the shaded side
        b = -wide / 2 + wide * (j + 0.5) / 3
        plate(geo, back, tear([(-h + 0.4, b - 2.8), (h - 0.4, b - 2.8), (h - 0.4, b + 2.8), (-h + 0.4, b + 2.8)], {0: (4, 0.9, 0)} if (j + index) % 4 == 0 else {}, rng), sheet(0.16, -0.05, 0.05, 0.05), ACCENT if (j + index) % 7 == 0 else PRIMARY, tone=shade(rng))
        slab(geo, (0.5, 0.9, 2 * h), back.m @ move(b + 3.0, 0.4, 0), SECONDARY)
    slab(geo, (wide, 0.6, 0.6), back.m @ move(0, 0.7, 0), BARE, 0.3)
    decal(geo, back, 2.6, 0, 4.0, 2.0, f"{index % 8 + 1:02d}", DECAL_DARK, turn=0, lift=0.32)
    for dy in (4.0, -4.0):
        slab(geo, (1.8, 1.0, 0.7), move(s * 5.4, y + dy, 4.5), BARE)


# --- sentry gun -----------------------------------------------------------------------------


def sentry():
    """Station gun: a gun house on a column. The whole of it turns; six barrels spin in front."""
    model = Model("prop_sentry")
    geo = model.part("hull")
    rng = np.random.default_rng(900)
    house = Loft(
        [
            (-10.0, [(2.4, 3.4), (4.4, 1.8), (4.4, -2.4), (2.6, -4.0)]), (-7.0, [(3.4, 5.0), (6.0, 2.8), (6.0, -3.6), (3.6, -5.4)]), (0.0, [(4.0, 6.0), (7.0, 3.4), (7.0, -4.0), (4.2, -6.2)]),
            (4.0, [(3.6, 5.2), (6.2, 2.8), (6.2, -3.4), (3.8, -5.2)]), (7.0, [(2.4, 3.2), (4.2, 1.6), (4.2, -2.0), (2.6, -3.2)]),
        ]
    )  # fmt: skip

    def pick(bay, facet):
        if (bay, facet) in ((1, 1), (3, 0), (2, 6)):
            return None
        if facet in (2, 3, 4):
            return SECONDARY
        code = ACCENT if bay == 3 and facet in (7, 1, 5) else PRIMARY
        torn = {(2, 1): {0: (4, -1.2, 0)}, (0, 5): {2: (4, 0.9, 0)}, (3, 7): {2: (3, 0.7, 0)}}.get((bay, facet))
        return {"code": code, "tear": torn, "split": 2 if facet == 7 else 1}

    armour(geo, house, [seam(z, [0, 0.2, 0.2, 0]) for z in (6.7, 4.2, 0.6, -3.2, -6.8, -9.7)], range(8), pick, rng, inset=0.45, height=0.18, bevel=0.05, gap=0.06, da=4, frame=(0.32, 0.32))
    # Mantlet: a thick collar with the drive of the barrels
    m = np.eye(4)
    lathe(geo, [(5.6, 3.4), (6.6, 3.9), (8.0, 3.9), (8.4, 3.4), (8.4, 2.7), (7.6, 2.4), (7.6, 0)], m, 18, codes=[SECONDARY, PRIMARY, BARE, SECONDARY, RUBBER, MACHINERY], wear=[0, 1, 1, 1, 0.6, 0, 0], cap=(False, False))
    for k in range(6):
        t = 2 * math.pi * k / 6 + 0.5
        lathe(geo, [(0, 0.45), (0.3, 0.45), (0.4, 0.25)], move(math.cos(t) * 3.45, math.sin(t) * 3.45, 8.2), 6, BARE, wear=[0.4, 1, 1], cap=(False, True))
    barrels = model.part("barrels")
    lathe(barrels, [(7.0, 1.0), (13.6, 0.8), (13.8, 0.4)], m, 10, codes=[SECONDARY, BARE], wear=[0, 0.6, 1])
    for k in range(6):
        t = 2 * math.pi * k / 6
        at = move(math.cos(t) * 1.55, math.sin(t) * 1.55, 0)
        long = 14.0 if k != 4 else 12.9  # one is shorter: it has burst
        lathe(barrels, [(7.0, 0.52), (9.2, 0.52), (9.3, 0.40), (long - 1.2, 0.36), (long - 1.1, 0.50), (long, 0.46), (long, 0.28), (long - 0.9, 0.24)], at, 8, codes=[SECONDARY, BARE, HOT, BARE, BARE, BARE, RUBBER], wear=[0, 1, 0.4, 0.4, 1, 1, 1, 0], tone=0.35)
    for z in (9.8, 11.8):
        lathe(barrels, [(z - 0.35, 1.9), (z - 0.3, 2.2), (z + 0.3, 2.2), (z + 0.35, 1.9)], m, 16, codes=[SECONDARY, BARE, SECONDARY], wear=[0.6, 1, 1, 0.6])
    model.pivot("barrels", (0, 0, 10))
    # Shields left and right, one of them shot through, ammunition drums behind them
    for s in (1, -1):
        prism(geo, [(4.6, -5.4), (5.8, -2.0), (5.8, 3.4), (3.8, 5.6), (-4.6, 5.0), (-6.0, 2.2), (-5.4, -4.4)], 0.8, matrix(vec(s * 8.4, 0, 0), vec(0, 1, 0), vec(s, 0, 0), vec(0, 0, 1)), 0.14, PRIMARY, tone=0.6 if s > 0 else 0.35)
        wall = Plane(matrix(vec(s * 8.8, 0, 0), vec(0, -s, 0), vec(s, 0, 0), vec(0, 0, 1)))
        plate(geo, wall, [(4.6, -s * 2.6 - 0.9), (4.6, -s * 2.6 + 0.9), (-4.8, -s * 2.6 + 0.9), (-4.8, -s * 2.6 - 0.9)], sheet(0.14, -0.05, 0.04, 0.0), ACCENT, tone=shade(rng))
        decal(geo, wall, 0.4, s * 1.4, 5.0, 3.4, "04" if s > 0 else "02", DECAL_DARK, turn=90 if s > 0 else -90, lift=0.05)
        for z, y, r in ((2.6, 2.6, 0.62), (-1.2, -1.0, 0.42), (-3.2, 3.0, 0.5)) if s < 0 else ((3.6, 1.0, 0.36),):
            port(geo, wall.m @ move(y, 0, z), r, HOT, inner=RUBBER, depth=0.5, height=0.05, sides=8)
        for y in (3.4, -3.0):
            slab(geo, (2.2, 0.8, 1.4), move(s * 7.4, y, 0.4), SECONDARY)
        lathe(geo, [(-1.6, 1.0), (-1.4, 2.3), (1.4, 2.3), (1.6, 1.0)], look((s * 6.4, 1.2, -7.6), (s, 0, 0)), 14, codes=[SECONDARY, HOT, SECONDARY], wear=[0.6, 1, 1, 0.6])
        pipe(geo, [(s * 6.4, 3.2, -6.4), (s * 5.6, 4.6, -3.6), (s * 3.6, 4.4, 1.0), (s * 2.6, 2.6, 5.4)], 0.55, 6, RUBBER, smooth=1)
    # Head: a sensor eye that wakes with the power, aerial, vent
    lights = model.part("lights")
    box(geo, (3.4, 1.8, 3.4), move(-1.6, 6.8, 1.2), 0.2, SECONDARY)
    lathe(geo, [(-0.4, 1.0), (0.5, 1.1), (0.7, 0.95), (0.7, 0.7)], look((-1.6, 6.9, 2.9), (0, 0, 1)), 14, codes=[SECONDARY, BARE, SECONDARY], wear=[0, 1, 1, 0], cap=(False, False))
    lathe(lights, [(0.3, 0.75), (0.7, 0.62), (0.95, 0.3), (1.0, 0)], look((-1.6, 6.9, 2.9), (0, 0, 1)), 14, STRIP, emit=[1] * 4, cap=(False, False))
    pipe(geo, [(1.6, 5.6, -5), (1.6, 11.6, -6.2)], 0.12, 5, BARE)
    dish(geo, (2.4, 8.0, -2.4), (0.3, 0.5, 0.8), 1.6, PRIMARY)
    vent(geo, matrix(vec(0, 0.2, -10.1), vec(1, 0, 0), vec(0, 0, -1), vec(0, 1, 0)), 4.0, 5.2, 7, SECONDARY, HOT, height=0.4)
    for s in (1, -1):  # strips along the shoulders
        facet = 0 if s > 0 else 6
        tube_light(lights, house, [(5.8, facet + 0.40), (0.9, facet + 0.40), (0.9, facet + 0.60), (5.8, facet + 0.60)], 0.66, 0.14, 0.9)
        tube_light(lights, house, [(-3.5, facet + 0.40), (-9.0, facet + 0.40), (-9.0, facet + 0.60), (-3.5, facet + 0.60)], 0.66, 0.14, 0.9)
    lathe(lights, [(8.46, 3.18), (8.46, 2.98)], m, 24, STRIP, emit=[0.8, 0.8], cap=(False, False))
    model.pivot("lights", (0, 0, 0))
    # Column and foot
    up = look((0, 0, 0), UP, (0, 0, 1))
    lathe(geo, [(-24.0, 2.6), (-22.4, 3.0), (-15, 2.5), (-9.4, 2.9), (-8.6, 4.4), (-6.8, 4.8), (-5.6, 4.4)], up, 18, codes=[SECONDARY, MACHINERY, MACHINERY, SECONDARY, PRIMARY, BARE], wear=[0, 0, 0, 0.6, 1, 1, 0])
    for z0, z1 in ((-21.8, -18.2), (-17.8, -13.8), (-13.4, -9.8)):
        column = Tube(3.0, up)
        for k in range(6):
            if (int(-z0) + k) % 7 == 2:
                continue
            plate(geo, column, [(z0, k * 60 + 2), (z1, k * 60 + 2), (z1, k * 60 + 58), (z0, k * 60 + 58)], sheet(0.16, -0.35, 0.05, 0.0), ACCENT if z0 == -17.8 else PRIMARY, db=20, tone=shade(rng))
    for k in range(4):
        t = math.radians(90 * k + 45)
        c, s = math.cos(t), math.sin(t)
        ram(geo, (c * 2.6, -12.0, s * 2.6), (c * 5.8, -22.8, s * 5.8), 0.6, 0.55, 8)
        box(geo, (2.6, 1.0, 2.6), move(c * 6.0, -23.2, s * 6.0) @ rotate("y", math.degrees(-t)), 0.14, SECONDARY)
    deck = Plane(move(0, -23.6, 0))  # a piece of the deck came along when it broke away
    outline = [(math.cos(a) * 8.6 * k, math.sin(a) * 8.6 * k) for a, k in zip(np.arange(9) * 2 * math.pi / 9, rng.uniform(0.86, 1.1, 9))]
    outline = tear(outline, {i: (3, -0.9 * math.cos((i + 0.5) * 2 * math.pi / 9), -0.9 * math.sin((i + 0.5) * 2 * math.pi / 9)) for i in range(9)}, rng)
    plate(geo, deck, outline, [(0, -0.9, 0.8), (0, -0.05, 0.9), (0.08, 0.0, 1)], PRIMARY, tone=0.35)
    under = Plane(move(0, -24.4, 0) @ rotate("z", 180))
    plate(geo, under, [(a, -b) for a, b in outline][::-1], [(0, -0.1, 0.8), (0, 0, 1)], SECONDARY)
    for x, z in ((3.4, 1.0), (-2.6, -3.6), (0.8, 4.6), (-4.4, 2.2)):
        trailing(geo, (x, -24.4, z), (x * 0.1, -1, z * 0.1), 4.5 + x * 0.4, rng, 0.2, (RUBBER, HOT)[int(x > 0)])
        slab(geo, (0.5, 2.4, 0.4), move(x * 1.3, -25.2, z * 1.1) @ rotate("x", float(rng.normal(0, 14))), BARE, 0.3)
    patch(geo, house, 2.6, 7.5, 3.0, 2.4, 12, HOT, rng, 0.42, rivets=3, size=0.14)
    model.point("muzzle_gun", (0, 0, 14.2), (0, 0, 1))
    model.point("light_eye", (-1.6, 6.9, 5), (0, 0, 1), 30)
    model.point("smoke_hull", (0, 6, 0), UP, 2)
    finish(model, 3.0)


MODELS = {"prop_jump_gate": jump_gate, "prop_turbine": turbine, "prop_collector": collector, "prop_sentry": sentry}
if __name__ == "__main__":
    wanted = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else list(MODELS)
    for name in wanted:
        MODELS[name]()
