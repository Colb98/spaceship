"""Builds the wreck of Eclipse, from the same functions as the ship.

    /Applications/Blender.app/Contents/MacOS/Blender --background --python art/scripts/boss_eclipse_hulk.py

The shells are gone, the arms bent or torn off, the disc is in pieces like black glass, and light
leaks through the cracks. Parts that code moves: `shard_a` to `shard_c` with `cracks_a` to `cracks_c`
(three thirds of the disc, and the glow in them), `tail` and `pod`. The rig burns them with
`setDamage`, so the holes in the plates are not modelled.
"""

import math
import os
import sys

import numpy as np

sys.dont_write_bytecode = True
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from boss_eclipse import HEART_AT, PANELS, arm, back_sector, pod, pommel, spine_core, spine_sector, spire, stern_sector, thin, throat  # noqa: E402
from crownkit import BLACK, GOLD, LEAF, ball, bar, curve, flame, loft, six, spin, turned  # noqa: E402
from shipkit import MACHINERY, BARE, HOT, RUBBER, STRIP, Geo, Model, Plane, Surface, lathe, look, matrix, move, pipe, plate, rotate, unit, vec  # noqa: E402

FRONT = vec(0, 0, 1)
THIRDS = "abc"
IMPACT = np.array([18.0, 30.0])  # where the cracks run together

# The front of the disc as a plane: a is y, b is x
PLANE = Plane(matrix(vec(0, 0, 84.0), vec(1, 0, 0), FRONT, vec(0, 1, 0)))


def third_of(x, y):
    return THIRDS[int((math.degrees(math.atan2(x, y)) % 360) // 120)]


def nearer(polygon, p, q):
    """The part of a polygon that lies closer to p than to q."""
    d, middle = q - p, (p + q) / 2
    out = []
    side = [float((np.array(c) - middle) @ d) for c in polygon]
    for i, c in enumerate(polygon):
        j = (i + 1) % len(polygon)
        if side[i] <= 0:
            out.append(tuple(c))
        if side[i] * side[j] < 0:
            t = side[i] / (side[i] - side[j])
            out.append(tuple(np.array(c) + (np.array(polygon[j]) - np.array(c)) * t))
    return out


def splinters(rng):
    """Cells of the broken face: small ones around the impact, slabs as large as ships at the rim."""
    seeds = [IMPACT.copy()]
    for ring, count, jitter in ((24, 6, 6), (52, 9, 10), (88, 11, 14), (126, 13, 14)):
        for k in range(count):
            t = 2 * math.pi * (k + rng.uniform(-0.3, 0.3)) / count
            r = ring + rng.uniform(-jitter, jitter)
            p = IMPACT * (1 - ring / 170) + np.array([math.sin(t), math.cos(t)]) * r
            if np.linalg.norm(p) < 147:
                seeds.append(p)
    rim = [(math.sin(t) * 150, math.cos(t) * 150) for t in np.arange(64) * 2 * math.pi / 64]
    for i, p in enumerate(seeds):
        cell = list(rim)
        for j, q in enumerate(seeds):
            if i != j and len(cell) > 2:
                cell = nearer(cell, p, q)
        # Corners that nearly coincide would cross the bevels.
        kept = []
        for c in cell:
            if all(math.dist(c, k) > 1.6 for k in kept):
                kept.append(c)
        if len(kept) > 2:
            yield p, kept


LOST = []  # cells of the face that are gone, as outlines in (x, y)


def inside(polygon, x, y):
    hit = False
    for (x0, y0), (x1, y1) in zip(polygon, [*polygon[1:], polygon[0]]):
        if (y0 > y) != (y1 > y) and x < (x1 - x0) * (y - y0) / (y1 - y0) + x0:
            hit = not hit
    return hit


def face(model, rng):
    for p, cell in splinters(rng):
        geo = model.part(f"shard_{third_of(*p)}")
        far = float(np.linalg.norm(p - IMPACT))
        if rng.random() < 0.1 and 40 < far < 150:
            # Gone: one looks at bent girders over cold machinery
            LOST.append(cell)
            for _ in range(5):
                a, b = (np.array(cell[int(rng.integers(len(cell)))]) * 0.75 + p * 0.25 for _ in range(2))
                if math.dist(a, b) < 8:
                    continue
                ends = [vec(*a, 80.5), vec(*((a + b) / 2 + rng.uniform(-3, 3, 2)), 82.5 + rng.uniform(0, 6)), vec(*b, 80.5)]
                bar(geo, curve(ends, 5), FRONT, rng.uniform(1.4, 2.6), 1.2, (BLACK, HOT, GOLD)[int(rng.integers(3))], base=-1)
            continue
        # The splinters lean and have been pushed out, most of all near the impact.
        push = 7.5 * math.exp(-far / 45) + rng.uniform(-0.6, 1.2)
        tilt = rotate("x", rng.uniform(-1, 1) * 9 * math.exp(-far / 60)) @ rotate("y", rng.uniform(-1, 1) * 9 * math.exp(-far / 60))
        bit = Geo()
        gap = 0.75 + 1.1 * math.exp(-far / 50)
        outline = [(y, x) for x, y in cell]
        plate(bit, PLANE, outline, [(gap, -6.5, 0), (gap, -0.5, 0.5), (gap + 0.6, 0, 0.6)], BLACK, codes=[RUBBER, BLACK], tone=float(rng.uniform(0.2, 0.5)))
        c = vec(p[0], p[1], 84)
        turned(bit, move(0, 0, push) @ move(*c) @ tilt @ move(*-c))
        geo.add(bit)


def glow(model, rng):
    """The bed under the splinters is still burning: brightest at the impact, in patches elsewhere."""
    phase = rng.uniform(0, 6.28, 6)

    def heat(x, y):
        far = math.dist((x, y), IMPACT)
        patch = 0.5 + 0.5 * math.sin(x * 0.045 + phase[0]) * math.sin(y * 0.052 + phase[1]) + 0.3 * math.sin((x + y) * 0.11 + phase[2])
        return float(np.clip(0.95 * math.exp(-far / 55) + 0.5 * patch * math.exp(-far / 190), 0.05, 1))

    for i, letter in enumerate(THIRDS):
        geo = model.part(f"cracks_{letter}")
        isle = Geo.new_isle()
        radii, turns = np.linspace(8, 147, 13), np.radians(np.linspace(120 * i, 120 * (i + 1), 21))
        rows = [[geo.vert((math.sin(t) * r, math.cos(t) * r, 78.6), 0, heat(math.sin(t) * r, math.cos(t) * r)) for t in turns] for r in radii]
        for one, two in zip(rows, rows[1:]):
            for k in range(len(turns) - 1):
                q = (one[k], two[k], two[k + 1], one[k + 1])
                if np.cross(geo.v[q[1]] - geo.v[q[0]], geo.v[q[2]] - geo.v[q[0]])[2] > 0:  # see shipkit.decal
                    q = q[::-1]
                x, y = np.mean([geo.v[c][:2] for c in q], 0)
                if any(inside(cell, x, y) for cell in LOST):
                    m = matrix(vec(0, 0, 77.5), vec(1, 0, 0), FRONT, vec(0, 1, 0))
                    plate(model.part(f"shard_{letter}"), Plane(m), [(geo.v[c][1], geo.v[c][0]) for c in q], [(0, -1, 0), (0, 0, 0)], MACHINERY)
                    continue
                geo.face(q, STRIP, isle, 0.5, uv=((0, 0),) * 4, decal=0.0)


RIM = [(82.6, 150.4), (83.8, 153.0), (81.0, 157.0), (74.0, 159.0), (62.0, 159.0), (56.0, 154.0), (56.0, 149.4), (77.0, 149.4)]


def rim(geo, middle, rng):
    """What is left of the golden ring along one sector, and of the rays on it."""
    for start, stop in ((-29.4, -9), (-7.5, 9), (11, 29)):
        if rng.random() < 0.22:
            continue
        away, lean = rng.uniform(-1.5, 3.0), rng.uniform(-2.0, 2.0)
        rings = []
        for t in np.radians(middle + np.linspace(start + rng.uniform(0, 2), stop - rng.uniform(0, 2), 6)):
            rings.append([(math.sin(t) * (r + away), math.cos(t) * (r + away), z + lean) for z, r in RIM])
        loft(geo, rings, GOLD, 0.5, wear=0.4, codes=[GOLD, LEAF, GOLD, BLACK, GOLD, BLACK, MACHINERY, MACHINERY])
    for i, angle in enumerate((-30.0, -23.2, -17.4, -11.6, 11.6, 17.4, 23.2)):
        if rng.random() < 0.34:
            continue
        t = math.radians(middle + angle)
        d = vec(math.sin(t), math.cos(t), rng.uniform(-0.75, 0.35))
        side = vec(math.cos(t), -math.sin(t), 0) * rng.uniform(-0.35, 0.35)
        m = look(vec(math.sin(t) * 157, math.cos(t) * 157, 69), unit(d + side), FRONT)
        long = (50 if i == 0 else 26) * rng.uniform(0.35, 1.0)
        flame(geo, m, long, 10.5 if i == 0 else 8.8, 3.4, i % 2 == 1, LEAF, 0.5, 6)


def torn(geo, m, radius, rng, count=9, long=9.0, code=MACHINERY):
    """Ragged edge around a break: strips of plating bent outwards, and cables. z of `m` looks out."""
    for k in range(count):
        t = 2 * math.pi * (k + rng.uniform(-0.3, 0.3)) / count
        d, w = vec(math.cos(t), math.sin(t), 0), vec(-math.sin(t), math.cos(t), 0)
        size, flare, reach = rng.uniform(1.4, 3.4), rng.uniform(-0.2, 0.7), long * rng.uniform(0.35, 1.0)
        rows = [[d * (radius + flare * reach * x * x) + w * s * size * (1 - 0.75 * x) + vec(0, 0, reach * x - 1.5) + d * h for s, h in ((-1, 0), (1, 0), (1, 0.7), (-1, 0.7))] for x in (0, 0.5, 1)]
        bit = Geo()
        loft(bit, rows, (HOT, code, BLACK)[k % 3], float(rng.uniform(0.3, 0.7)), wear=0.5)
        geo.add(bit, m)
    for _ in range(4):
        t, r = rng.uniform(0, 6.28), radius * rng.uniform(0.2, 0.75)
        a = vec(math.cos(t) * r, math.sin(t) * r, -2)
        path = [a, a + vec(0, 0, long * 0.6), a + vec(rng.uniform(-6, 6), rng.uniform(-6, 6), long * rng.uniform(1.0, 1.7))]
        bit = Geo()
        pipe(bit, path, rng.uniform(0.35, 0.8), 5, (HOT, BARE, RUBBER)[int(rng.integers(3))], smooth=1)
        geo.add(bit, m)


def arms(model, rng):
    """One arm still stands, three are bent, two have been torn off with their buds."""
    fates = {0: ("x", 34), 1: None, 2: ("x", -38), 3: ("z", 26), 4: None, 5: ("x", 5)}
    for k, fate in fates.items():
        middle = 30 + 60 * k
        geo = model.part(f"shard_{THIRDS[k // 2]}")
        bit = Geo()
        if fate is None:
            for s in (1, -1):
                path = curve([(s * 40, 149, 60), (s * 30, 158, 58), (s * 22, 165, 60 + s * 5)], 5)
                bar(bit, path, (0, 0.05, 1), 6.0, 3.4, BLACK, 0.45, base=-3.4, taper=np.linspace(1, 0.4, 5))
            loft(bit, [[(x, y, z) for x, z in ((-8, 55), (8, 55), (8, 72), (-8, 72))] for y in (146, 156)], BLACK, 0.4)
            torn(bit, look((0, 155, 63), (0, 1, -0.2), FRONT), 6.5, rng, 8, 13)
        else:
            arm(bit, rng)
            axis, degrees = fate
            root = vec(0, 150, 62)
            # Bent, not turned: the further out, the more it gives way.
            for i, p in enumerate(bit.v):
                x = float(np.clip((p[1] - 150) / 42, 0, 1.4))
                bit.v[i] = (move(*root) @ rotate(axis, degrees * x) @ move(*-root) @ vec(*p, 1))[:3]
        geo.add(turned(bit, spin(middle)))


def lantern(hull, rng):
    """Half of the ribs hold, the others end in the air."""
    stubs = {1: 0.42, 4: 0.30, 5: 0.55, 8: 0.36, 9: 0.62}
    for k in range(12):
        t = math.radians(30 * k + 15)
        d, w = vec(math.sin(t), math.cos(t), 0), vec(math.cos(t), -math.sin(t), 0)
        spots = [(50, 26), (62, 4), (69.5, -28), (71, -58), (69.5, -92), (63, -132), (56, -174)]
        for front in (True, False) if k in stubs else (True,):
            n = 13
            path = np.array([d * p[0] + FRONT * p[2] for p in curve([(r, 0, z) for r, z in spots], n)])
            if k in stubs:
                count = max(4, int(n * (stubs[k] if front else 0.85 - stubs[k])))
                path = path[:count] if front else path[-count:][::-1]
                bend = np.linspace(0, 1, count) ** 2
                path = path + d * (bend * rng.uniform(8, 26))[:, None] + w * (bend * rng.uniform(-16, 16))[:, None]
            slope = unit(np.gradient(path, axis=0))
            out = unit(np.cross(w, slope))
            out = out * np.sign(np.sum(out * d, -1, keepdims=True))
            size = 1 - 0.55 * np.linspace(0, 1, len(path)) ** 3 if k in stubs else None
            bar(hull, path, out, 2.8, 2.5, LEAF if k % 2 else GOLD, 0.55, base=-2.0, taper=size)
    # Rings of the orrery, bent like wire
    for radius, turn, tilt, start, stop in ((62, 20, 64, 30, 250), (55, 80, 35, 160, 330)):
        m = move(*HEART_AT) @ rotate("y", turn) @ rotate("x", tilt)
        s = np.radians(np.linspace(start, stop, 22))
        warp = 1 + 0.16 * np.sin(s * 2.3)
        path = np.stack([np.cos(s) * radius * warp, np.sin(s) * radius * warp, 7 * np.sin(s * 3)], -1)
        path = path @ m[:3, :3].T + m[:3, 3]
        bar(hull, path, m[:3, 2], 2.2, 2.6, LEAF, 0.6, base=-0.4)


class Sphere(Surface):
    """Ball around a point: a is the latitude, b the longitude, in degrees."""

    eps = (0.05, 0.05)

    def __init__(self, radius, centre):
        self.radius, self.centre = radius, centre

    def points(self, a, b):
        a, b = np.broadcast_arrays(np.atleast_1d(np.asarray(a, float)), np.atleast_1d(np.asarray(b, float)))
        t, u = np.radians(a), np.radians(b)
        return self.centre + np.stack([np.sin(u) * np.cos(t), np.sin(t), np.cos(u) * np.cos(t)], -1) * self.radius

    def at(self, a, b):
        p = self.points(a, b)
        return p, unit(p - self.centre)


def heart(model, rng):
    """It has fallen in on itself: a husk with embers in its cracks."""
    geo = model.part("core")
    ball(geo, HEART_AT, 23.6, STRIP, 0.75, 26, 14)
    # Crust in thick, warped slabs. The gaps between them are all that is left of a star.
    skin = Sphere(24.0, HEART_AT)
    cuts = [-90, -58, -34, -11, 13, 37, 60, 90]
    for i, (a0, a1) in enumerate(zip(cuts, cuts[1:])):
        count = max(4, round(11 * math.cos(math.radians((a0 + a1) / 2))))
        turn = rng.uniform(0, 360)
        edges = turn + (np.arange(count) + rng.uniform(-0.22, 0.22, count)) * 360 / count
        for k in range(count):
            b0, b1 = edges[k], edges[(k + 1) % count] + (360 if k == count - 1 else 0)
            lean = rng.uniform(-5, 5, 4)
            low, high = max(a0, -88), min(a1, 88)
            outline = [(low + lean[0] * 0.4, b0 + lean[0]), (high + lean[1] * 0.4, b0 + lean[1]), (high + lean[2] * 0.4, b1 + lean[2]), (low + lean[3] * 0.4, b1 + lean[3])]
            gap, high_ = float(rng.uniform(0.35, 1.1)), float(rng.uniform(1.0, 3.4))
            plate(geo, skin, outline, [(gap, -1.0, 0), (gap + 0.2, high_ - 0.6, 0.3), (gap + 1.0, high_, 0.4)], (MACHINERY, HOT, RUBBER)[int(rng.integers(3))], da=14, db=18, tone=float(rng.uniform(0.2, 0.7)))
    hull = model.part("hull")
    for k in range(9):  # crust that has broken off
        d = unit(rng.normal(size=3))
        at = HEART_AT + d * rng.uniform(29, 40)
        size = rng.uniform(3, 8)
        lathe(hull, [(-size * 0.4, size * 0.7), (0, size), (size * 0.5, size * 0.5)], look(at, unit(rng.normal(size=3))), 6, MACHINERY if k % 2 else HOT, cap=(True, True))


BREAK = vec(0, 0, -340)


def tail(model, rng):
    """The handle is broken where it is thinnest. The end with the engines hangs on its cables."""
    geo = Geo()
    spine_core(geo, -342, -440, (-384, -424))
    sector = Geo()
    spine_sector(sector, rng, PANELS[2:])
    for k in range(6):
        geo.add(sector, spin(60 * k))
    pommel(geo, model)
    pod(geo, rng)
    torn(geo, look((0, 0, -341), FRONT), 20, rng, 14, 17)
    # Stump of the other pylon
    loft(geo, [[(-20, y, z) for y, z in ((-5, -340), (5, -340), (4, -388), (-4, -388))], [(-33, y, z) for y, z in ((-4, -346), (4, -344), (3, -376), (-3, -384))]], BLACK, 0.4)
    torn(geo, look((-32, 0, -362), (-1, 0, 0.1), FRONT), 6, rng, 7, 10)
    hang = move(*(BREAK + vec(9, -13, -13))) @ rotate("x", -15) @ rotate("y", 11) @ rotate("z", 14) @ move(*-BREAK)
    model.part("tail").add(turned(geo, hang))
    model.pivot("tail", BREAK + vec(9, -13, -13))
    model.points.pop("nozzle_main", None)

    hull = model.part("hull")
    torn(hull, look((0, 0, -338), -FRONT), 21, rng, 14, 15)
    for k in range(6):  # cables that still hold it
        t = 2 * math.pi * k / 6 + 0.4
        a = vec(math.cos(t) * 12, math.sin(t) * 12, -334)
        b = (hang @ vec(math.cos(t) * 11, math.sin(t) * 11, -346, 1))[:3]
        sag = vec(rng.uniform(-9, 9), rng.uniform(-9, 9), 0)
        pipe(hull, curve([a, (a + b) / 2 + sag, b], 7), rng.uniform(0.5, 1.1), 5, (HOT, RUBBER, BARE)[k % 3])


def lost_pod(model, rng):
    """The left engine drifts beside her."""
    geo = Geo()
    pod(geo, rng)
    turned(geo, rotate("z", 180))
    at = vec(-74, 0, -372)
    model.part("pod").add(turned(geo, move(-108, 22, -352) @ rotate("y", 28) @ rotate("x", 19) @ move(*-at)))


def main():
    model = Model("boss_eclipse_hulk")
    rng = np.random.default_rng(1011)
    hull = model.part("hull")
    face(model, rng)
    glow(model, rng)
    for k in range(6):
        shard = model.part(f"shard_{THIRDS[k // 2]}")
        rim(shard, 30 + 60 * k, rng)
        bit = Geo()
        back_sector(bit, rng)
        shard.add(turned(bit, spin(30 + 60 * k)))
    arms(model, rng)
    lantern(hull, rng)
    throat(hull)
    spire(hull)
    thin(hull, move(0, 0, 60), 44, 10, 6, 24, MACHINERY)
    heart(model, rng)
    stern_sector(model.part("stern_1"), rng)
    six(model, "stern")
    spine_core(hull, -256, -338, (-262, -296))
    spine_sector(model.part("spine_1"), rng, PANELS[:2])
    six(model, "spine")
    tail(model, rng)
    lost_pod(model, rng)
    model.point("light_core", HEART_AT, FRONT, 200)
    model.point("smoke_hull", (0, 40, -210), (0, 1, 0), 10)
    model.pivot("hull", (0, 0, 0))
    for name, geo in model.parts.items():
        n = 1 + sum(1 for source, _ in model.copies.values() if source == name)
        print(f"    {name:<16}{geo.triangles():>7} x {n:<3}{n * geo.triangles():>8}")
    model.finish(ao_distance=30, ao_samples=int(os.environ.get("AO", 64)))


if __name__ == "__main__":
    main()
