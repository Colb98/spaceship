"""Builds the wreck of Eclipse, from the same functions as the ship.

    /Applications/Blender.app/Contents/MacOS/Blender --background --python art/scripts/boss_eclipse_hulk.py

The shells are gone, the arms bent or torn off, the eye is put out, and the disc is in pieces like
black glass: every splinter still carries its part of the engraving, and light leaks through the cracks
between them. Where pieces are missing one looks into the frames behind the face. Parts that code moves:
`shard_a` to `shard_c` with `cracks_a` to `cracks_c` (three thirds of the disc, and the glow in them),
`tail` and `pod`. The rig burns them with `setDamage`, so small holes in the plates are not modelled.
"""

import math
import os
import sys

import numpy as np

sys.dont_write_bytecode = True
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from boss_eclipse import (  # noqa: E402
    BLADES, COLLAR, COLLAR_RIM, COUNTS, FLAMES, HEART_AT, LICKS, PANELS, PHASES, RADII, RIM_BACK, RIM_FRONT, arm, back_sector, flame_at, iris_blade,
    phase, pod, pommel, ring_at, spine_core, spine_sector,
    spire, stern_sector, throat,
)  # fmt: skip
from crownkit import (  # noqa: E402
    BLACK, DEGREE, GOLD, LEAF, Round, ball, band, bar, beads, chart, coil, curve, curved, loft, polished, ray, ringed, six, spin, sweep, thread, turned,
)  # fmt: skip
from shipkit import ENGINE, MACHINERY, BARE, HOT, RUBBER, STRIP, Geo, Model, Plane, Surface, look, matrix, move, pipe, plate, rotate, unit, vec  # noqa: E402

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
CELLS = []  # the others, with the third they belong to
EYE = 47.0  # radius within which the collar of the eye stood


def jagged(cell):
    """Edges as glass breaks. Neighbours share them, so the noise depends on the place alone."""
    out = []
    for p, q in zip(cell, [*cell[1:], cell[0]]):
        p, q = np.array(p), np.array(q)
        n = max(1, round(math.dist(p, q) / 4.5))
        for i in range(n):
            c = p + (q - p) * i / n
            if i:
                x, y = c
                c = c + np.array([math.sin(x * 1.31 + y * 0.77) + math.sin(x * 0.53 - y * 1.9),
                                 math.sin(x * 0.71 - y * 1.43) + math.sin(x * 2.1 + y * 0.39)]) * 0.55  # fmt: skip
            out.append(tuple(c))
    return out


def depth_in(polygon, points):
    """How far points lie inside of a polygon, in metres; negative outside."""
    a = np.array(polygon)
    b = np.roll(a, -1, 0)
    p = np.asarray(points, float)[:, None]
    d = b - a
    t = np.clip(np.sum((p - a) * d, -1) / np.maximum(np.sum(d * d, -1), 1e-9), 0, 1)
    away = np.min(np.linalg.norm(a + d * t[..., None] - p, axis=-1), 1)
    x, y = p[..., 0], p[..., 1]
    crossing = ((a[:, 1] > y) != (b[:, 1] > y)) & (x < (b[:, 0] - a[:, 0]) * (y - a[:, 1]) / np.where(b[:, 1] == a[:, 1], 1e-9, b[:, 1] - a[:, 1]) + a[:, 0])
    return np.where(crossing.sum(1) % 2 == 1, away, -away)


def edge_near(polygon, p):
    """The point on the outline of a polygon that is closest to p."""
    a = np.array(polygon)
    d = np.roll(a, -1, 0) - a
    t = np.clip(np.sum((p - a) * d, -1) / np.maximum(np.sum(d * d, -1), 1e-9), 0, 1)
    spots = a + d * t[:, None]
    return spots[np.argmin(np.linalg.norm(spots - p, axis=1))]


def pieces(polygon, line, margin):
    """The stretches of a line of (x, y) points that lie inside of a polygon."""
    keep = depth_in(polygon, line) > margin
    edges = np.flatnonzero(np.diff(np.concatenate([[0], keep.astype(int), [0]])))
    return [line[i:j] for i, j in zip(edges[::2], edges[1::2]) if j - i > 1]


def engraving():
    """The golden lines of the whole face, as (x, y) points with a width. See `face_blade`."""
    lines = []

    def add(path, wide):
        lines.append((BLADES.points(*np.array(path, float).T)[:, :2], wide))

    for k, count in enumerate(COUNTS):
        a0, a1 = ring_at(RADII[k] + 1.5), ring_at(RADII[k + 1] - 1.5)
        for i in range(6 * count):
            b, wide = 60 * i / count, 60 / count
            for off, broad in ((0.55, 0.9), (-0.55, 0.45)):  # the slot between two blades
                add([(a, b + off) for a in np.linspace(a0, a1, 9)], broad)
            middle = b + wide / 2
            if k in (0, 1):
                kind, size = ("f", 12.0) if k == 0 else ("s", 19.0)
                for flip in (1, -1) if k == 0 else (1,):
                    line = coil(kind, 22) * size * (1, flip)
                    add(chart(BLADES, (a0 + a1) / 2 - (5 if k == 0 else 0), middle, 8)(line[:, 0], line[:, 1]), 0.5)
            elif k == 2:
                add([(a, middle) for a in np.linspace(a0 + 5, a1 - 5, 6)], 0.6)
            else:
                x = np.linspace(0, 1, 8)
                for s in (1, -1):
                    y = s * 3.6 * (1 - x) ** 0.6 + np.sin(x * 7) * 1.4 * x
                    add(chart(BLADES, a0 + 2.6, middle)(x * 21, y), 0.42)
    for r in RADII[:4]:
        for off, wide in ((-1.3, 0.5), (1.3, 0.8)):
            add([(ring_at(r + off), b) for b in range(0, 361, 3)], wide)
    return lines


def splinter(geo, cell, push, tilt, middle, lines, tone):
    """One piece of the face: lacquer over layers of metal, with what is left of the ornament."""
    bit = Geo()
    outline = [(y, x) for x, y in cell]
    near = float(np.clip(push / 7, 0, 1))
    gap = 0.7 + 0.8 * near
    plate(bit, PLANE, outline, [(gap + 0.8, -7.0, 0), (gap + 0.3, -4.4, 0.2), (gap + 0.5, -4.0, 0.4), (gap, -2.2, 0.3), (gap, -0.5, 0.5),
          (gap + 0.6, 0, 0.5)], BLACK, codes=[MACHINERY, HOT, HOT, RUBBER, BLACK], tone=tone)  # fmt: skip
    for line, wide in lines:
        for part in pieces(cell, line, gap + 0.9):
            path = np.column_stack([part, np.full(len(part), 84.0)])
            sweep(bit, path, FRONT, [(-wide / 2, -0.1, 0), (0, 0.30, 0.2), (wide / 2, -0.1, 0)], LEAF if wide < 0.6 else GOLD, 0.55)
    c = vec(middle[0], middle[1], 84)
    turned(bit, move(0, 0, push) @ move(*c) @ tilt @ move(*-c))
    geo.add(bit)


def frames(geo, cell, rng):
    """What lies open where a piece is gone: a pit with walls, girders in rings and spokes, some of them
    snapped, pipes, and cables that hang across it."""
    outline = [(y, x) for x, y in cell]
    pit = Plane(matrix(vec(0, 0, 64), vec(1, 0, 0), FRONT, vec(0, 1, 0)))
    plate(geo, pit, outline, [(-1.6, -1, 0), (-1.6, 13.6, 0.4), (-0.4, 13.6, 0.4), (-0.2, 0.2, 0)], MACHINERY, tone=0.4)
    centre = np.mean(cell, 0)
    r, t = np.linalg.norm(centre), math.atan2(*centre)
    beam = [(-0.9, 0, 0), (-0.9, 0.35, 0.3), (-0.22, 0.45, 0), (-0.22, 1.9, 0), (-0.9, 2.0, 0.3), (-0.9, 2.35, 0.5), (0.9, 2.35, 0.5), (0.9, 2.0, 0.3),
            (0.22, 1.9, 0), (0.22, 0.45, 0), (0.9, 0.35, 0.3), (0.9, 0, 0)]  # fmt: skip
    turns, radii = np.linspace(t - 0.6, t + 0.6, 60), np.linspace(max(r - 40, 5), r + 40, 40)
    girders = [(np.column_stack([np.sin(turns) * q, np.cos(turns) * q]), 72.0, 1.0) for q in np.arange(20, 150, 9.5)]
    girders += [(np.column_stack([math.sin(u) * radii, math.cos(u) * radii]), 74.4, 0.8) for u in np.radians(np.arange(0, 360, 7.5))]
    for line, z, size in girders:
        for part in pieces(cell, line, -0.4):
            if len(part) < 4:
                continue
            part = part[:: max(1, len(part) // 9)]
            path = np.column_stack([part, np.full(len(part), z)])
            if rng.random() < 0.35:  # snapped, and bent outwards
                keep = max(3, int(len(path) * rng.uniform(0.45, 0.8)))
                path = path[:keep] if rng.random() < 0.5 else path[::-1][:keep]
                path = path + (np.linspace(0, 1, keep) ** 2)[:, None] * vec(rng.uniform(-3, 3), rng.uniform(-3, 3), rng.uniform(3, 11))
            sweep(geo, path, FRONT, beam, (MACHINERY, HOT, BLACK)[int(rng.integers(3))], 0.5, scale=size, back=MACHINERY)
    for _ in range(9):  # seams that still burn
        p = centre + rng.normal(size=2) * r * 0.10
        if depth_in(cell, [p])[0] > 3:
            way = rng.normal(size=2)
            way = way / np.linalg.norm(way) * rng.uniform(1.0, 2.8)
            ray(geo, pit, [(p[1] + way[1] * x, p[0] + way[0] * x) for x in (-1, -0.3, 0.4, 1)], np.array((0.1, 0.7, 0.5, 0.1)) * rng.uniform(0.6, 1.4),
                rng.uniform(0.1, 0.5), 0.4)  # fmt: skip
    for i in range(7):
        a, b = (np.array(cell[int(rng.integers(len(cell)))]) for _ in range(2))
        if math.dist(a, b) < 9:
            continue
        low, sag = rng.uniform(68, 78), rng.uniform(-7, 7, 2)
        ends = [vec(*a, low), vec(*(a * 0.7 + b * 0.3 + sag * 0.6), low + 2.5), vec(*(a * 0.35 + b * 0.65 + sag), low + rng.uniform(1, 7)), vec(*b, low)]
        pipe(geo, curve(ends, 11), rng.uniform(0.28, 0.75), 8, (RUBBER, HOT, BARE)[i % 3])


def face(model, rng):
    lines = engraving()
    for p, corners in splinters(rng):
        geo = model.part(f"shard_{third_of(*p)}")
        far, out = float(np.linalg.norm(p - IMPACT)), float(np.linalg.norm(p))
        cell = jagged(corners)
        CELLS.append((third_of(*p), cell))
        if depth_in(cell, [(0.0, 0.0)])[0] > 0:  # the pupil: fire, and nothing before it but the blades
            continue
        if out > EYE + 10 and rng.random() < 0.13 and 40 < far < 150:
            LOST.append(CELLS.pop()[1])
            frames(geo, cell, rng)
            continue
        # The splinters lean and have been pushed out, most of all near the impact.
        calm = 0.12 if out < EYE + 8 else 1.0  # those under the collar lie still
        push = (7.5 * math.exp(-far / 45) + rng.uniform(-0.6, 1.2)) * calm
        lean = 9 * math.exp(-far / 60) * calm
        tilt = rotate("x", rng.uniform(-1, 1) * lean) @ rotate("y", rng.uniform(-1, 1) * lean)
        splinter(geo, cell, push, tilt, p, lines, float(rng.uniform(0.2, 0.5)))
    # Chips that hang in front of the impact
    for _ in range(46):
        t, r = rng.uniform(0, 2 * math.pi), 48 * rng.random() ** 0.7
        spot = vec(IMPACT[0] + math.sin(t) * r, IMPACT[1] + math.cos(t) * r, 93 + rng.uniform(0, 16) * math.exp(-r / 40))
        size, count = float(rng.uniform(0.8, 3.4)) * (1.2 - r / 80), int(rng.integers(4, 7))
        turns = np.sort(rng.uniform(0, 2 * math.pi, count))
        flat = np.column_stack([np.cos(turns), np.sin(turns)]) * size * rng.uniform(0.6, 1.2, count)[:, None]
        m = look(spot, unit(rng.normal(size=3) + vec(0, 0, 1.2)))
        rings = [np.column_stack([flat * k, np.full(count, z)]) @ m[:3, :3].T + m[:3, 3] for k, z in ((0.85, -0.28 * size), (1.0, 0.0), (0.9, 0.12 * size))]
        loft(model.part(f"shard_{third_of(*spot[:2])}"), rings, (BLACK, BLACK, GOLD)[int(rng.integers(3))], float(rng.uniform(0.3, 0.6)), wear=0.4)


def put_out(model, rng):
    """The eye: the collar in pieces, thrown up where the blow fell, and blades that no longer close."""
    dial = Round(COLLAR, DEGREE, (1, 0.6))
    inner = [(z - 1.6 if i else z, r + (0.6 if r < 30 else 0)) for i, (z, r, *_) in enumerate(COLLAR_RIM)]
    for start, stop in ((62, 117), (123, 151), (155, 178), (183, 236), (243, 297), (303, 331), (336, 358), (2, 10)):
        geo = model.part(f"shard_{THIRDS[start // 120]}")
        bit = Geo()
        turns = np.radians(np.linspace(start, stop, max(3, int((stop - start) / 5) + 1)))
        section = [(z, r) for z, r, *_ in COLLAR_RIM] + inner[::-1]
        codes = [row[2] for row in COLLAR_RIM] + [HOT] + [MACHINERY] * (len(inner) - 1) + [HOT]
        with polished(bit, reach=6.0):
            loft(bit, [[(math.sin(t) * r, math.cos(t) * r, z) for z, r in section] for t in turns], HOT, 0.5, codes=codes)
            for i in range(PHASES):
                b = (-30 * i) % 360
                if start + 5 < b < stop - 5:
                    phase(bit, dial, b, i)
            for row in (1.9, 7.55):
                thread(bit, dial, [(row, math.degrees(t)) for t in turns[0] + (turns[-1] - turns[0]) * np.linspace(0.02, 0.98, len(turns) * 2)], 0.26, 0.2,
                       LEAF)  # fmt: skip
            beads(bit, dial, [(8.4, b) for b in range(start + 3, stop - 2, 7)], 0.4, LEAF)
        middle = math.radians((start + stop) / 2)
        blow = math.exp(-abs(math.remainder(middle - math.atan2(*IMPACT), 2 * math.pi)) * 1.1)
        c = vec(math.sin(middle) * 34, math.cos(middle) * 34, 86)
        axis = rotate("x", rng.uniform(-8, 8) - 26 * blow) @ rotate("y", rng.uniform(-8, 8) + 20 * blow)
        geo.add(turned(bit, move(rng.uniform(-1, 1) + 7 * blow, rng.uniform(-1, 1) + 9 * blow, 1.0 + 11 * blow) @ move(*c) @ axis @ move(*-c)))
    for k in (1, 2, 4, 5, 7):
        bit = Geo()
        iris_blade(bit)
        # Bent about the hinge at its root, further towards the tip
        bend, twist = rng.uniform(-6, 24), rng.uniform(-40, -8)
        for i, p in enumerate(bit.v):
            x = float(np.clip((27 - p[1]) / 30, 0, 1.3))
            bit.v[i] = (move(0, 27, 89.4) @ rotate("x", -bend * x * x) @ rotate("z", twist) @ move(0, -27, -89.4) @ vec(*p, 1))[:3] + vec(0, 0, 0.35 * k)
        model.part(f"shard_{THIRDS[(45 * k) // 120]}").add(turned(bit, spin(45 * k)))


def glow(model, rng):
    """The bed under the splinters is still burning: brightest at the impact and in the pupil, in patches
    and veins elsewhere."""
    phase = rng.uniform(0, 6.28, 6)

    def heat(x, y):
        far, eye = math.dist((x, y), IMPACT), math.hypot(x, y)
        patch = 0.5 + 0.5 * math.sin(x * 0.045 + phase[0]) * math.sin(y * 0.052 + phase[1]) + 0.3 * math.sin((x + y) * 0.11 + phase[2])
        vein = math.sin(x * 0.31 + 2.2 * math.sin(y * 0.17 + phase[3])) * math.sin(y * 0.27 + 2.0 * math.sin(x * 0.19 + phase[4]))
        light = 0.95 * math.exp(-far / 55) + 0.5 * patch * math.exp(-far / 190) + 0.4 * math.exp(-((eye / 16) ** 2))
        return float(np.clip(light * (0.80 + 0.30 * vein), 0.05, 1))

    radii, turns = np.concatenate([[0.4], np.linspace(6, 147, 25)]), np.radians(np.arange(0, 360, 3))
    bed = np.array([[(math.sin(t) * r, math.cos(t) * r) for t in turns] for r in radii]).reshape(-1, 2)
    gone = np.zeros(len(bed), bool)
    for cell in LOST:  # it ends at the edge of a pit
        inside = depth_in(cell, bed) > 0
        gone |= inside
        for j in np.flatnonzero(inside):
            bed[j] = edge_near(cell, bed[j])
    count = len(turns)
    quads = np.array([(j * count + k, (j + 1) * count + k, (j + 1) * count + (k + 1) % count,
                     j * count + (k + 1) % count) for j in range(len(radii) - 1) for k in range(count)])  # fmt: skip
    quads = quads[~gone[quads].all(1)]
    middles = bed[quads].mean(1)
    # Each patch goes with the splinter over it: the thirds drift apart, and nothing may lie bare.
    owner = np.array([third_of(*p) for p in middles])
    for letter, cell in CELLS:
        owner[depth_in(cell, middles) > 0] = letter
    for letter in THIRDS:
        geo = model.part(f"cracks_{letter}")
        isle = Geo.new_isle()
        mine = quads[owner == letter]
        place = {j: geo.vert((*bed[j], 78.6), 0, heat(*bed[j])) for j in np.unique(mine)}
        for quad in mine:
            q = [place[j] for j in quad]
            if np.cross(geo.v[q[1]] - geo.v[q[0]], geo.v[q[2]] - geo.v[q[0]])[2] > 0:  # see shipkit.decal
                q = q[::-1]
            geo.face(q, STRIP, isle, 0.5, uv=((0, 0),) * 4, decal=0.0)


RIM = [*RIM_FRONT, *RIM_BACK]


def rim(geo, middle, rng):
    """What is left of the golden ring along one sector: lengths of it, twisted where they broke off, and
    some of the flames on them."""
    for start, stop in ((-29.4, -9), (-7.5, 9), (11, 29)):
        if rng.random() < 0.22:
            continue
        away, lean = rng.uniform(-1.5, 3.0), rng.uniform(-2.0, 2.0)
        curl = rng.uniform(-9, 14, 2)  # how far the two ends are bent out of the ring
        rings, wide = [], np.linspace(start + rng.uniform(0, 2), stop - rng.uniform(0, 2), 10)
        for t, x in zip(np.radians(middle + wide), np.linspace(-1, 1, 10)):
            bent = max(0, abs(x) - 0.35) ** 2 * float(curl[0 if x < 0 else 1])
            roll = math.radians(bent * 2.2)
            ring = []
            for z, r in ((row[0], row[1]) for row in RIM):
                dz, dr = z - 70, r - 155
                ring.append(((155 + away + bent + dr * math.cos(roll) - dz * math.sin(roll)),
                            70 + lean + bent * 0.4 + dz * math.cos(roll) + dr * math.sin(roll)))  # fmt: skip
            rings.append([(math.sin(t) * r, math.cos(t) * r, z) for r, z in ring])
        codes = [row[2] for row in RIM]
        codes[len(RIM_FRONT) - 1], codes[-1] = MACHINERY, MACHINERY
        loft(geo, rings, HOT, 0.5, wear=0.2, codes=codes)
        # Strips of plating that stick out of the broken ends
        for end, step in ((0, -1), (-1, 1)):
            ring = np.array(rings[end])
            way = unit(np.mean(rings[end], 0) - np.mean(rings[end + (1 if end == 0 else -1)], 0))
            for _ in range(5):
                i = int(rng.integers(0, len(RIM) - 4))
                foot, long = ring[i : i + 4 : 3], rng.uniform(3, 9)
                side = unit(rng.normal(size=3))
                rows = [foot + (way * long * x + side * long * 0.35 * x * x) + (foot.mean(0) - foot) * 0.75 * x for x in (-0.1, 0.35, 0.7, 1.0)]
                curved(geo, rows, 0.35, unit(foot.mean(0) - ring.mean(0)), (GOLD, BLACK, GOLD)[i % 3], MACHINERY, BARE, 0.5)
    for i, angle in enumerate((*FLAMES, *LICKS)):
        if rng.random() < (0.30 if i < len(FLAMES) else 0.5):
            continue
        great, small = i == 0, i >= len(FLAMES)
        bit = Geo()
        # Snapped at half their length, or bent
        until = float(rng.uniform(0.3, 0.85)) if rng.random() < 0.55 else 1.0
        if small:
            flame_at(bit, 0, rng.uniform(9, 14), 4.4, 2.8, 0.13 * (1 if angle > 0 else -1), z=66.8, r=157.8, lean=0.3, steps=8, until=until)
        else:
            sway = 0.0 if i in (0, 2, 5) else 0.115 * (1 if angle > 0 else -1)
            flame_at(bit, 0, 50 if great else 30, 10.4 if great else 8.4, 6.0 if great else 4.8, sway, steps=12, core=GOLD if sway else BLACK,
                     code=LEAF if sway else GOLD, until=until)  # fmt: skip
        root = vec(0, 157, 69)
        turned(bit, spin(middle + angle) @ move(*root) @ rotate("x", rng.uniform(-38, 18)) @ rotate("z", rng.uniform(-18, 18)) @ move(*-root))
        geo.add(bit)


def torn(geo, m, radius, rng, count=9, long=9.0, code=MACHINERY, floors=0, ember=0.35):
    """Ragged end of something round: strips of plating bent outwards, frames, floors of the decks behind
    them, cables, and embers deep inside. z of `m` looks out."""
    bit = Geo()
    for k in range(count):
        t = 2 * math.pi * (k + rng.uniform(-0.3, 0.3)) / count
        size, flare, reach = rng.uniform(0.5, 1.15) * math.pi / count, rng.uniform(-0.25, 0.75), long * rng.uniform(0.35, 1.0)
        rows = []
        for x in (0.0, 0.3, 0.6, 0.85, 1.0):
            r = radius + flare * reach * x**2.2
            # The outline of the tear is different on both sides of a strip.
            low, high = -size * (1 - 0.5 * x - 0.3 * x * math.sin(k * 7.1 + x * 9)), size * (1 - 0.6 * x + 0.25 * x * math.sin(k * 3.3 + x * 11))
            rows.append([(math.cos(t + a) * r, math.sin(t + a) * r, reach * x - 1.5) for a in np.linspace(low, high, 4)])
        out = vec(math.cos(t), math.sin(t), 0)
        curved(bit, rows, 0.045 * radius, out, (BLACK, code, BLACK)[k % 3], MACHINERY, BARE, float(rng.uniform(0.3, 0.7)), wear=0.3)
        if k % 2:  # a frame between two strips
            u = t + math.pi / count
            d = vec(math.cos(u), math.sin(u), 0)
            tip = long * rng.uniform(0.3, 1.1)
            path = curve([d * radius * 0.9 + vec(0, 0, -3), d * radius * 0.92 + vec(0, 0, tip * 0.5), d * radius * rng.uniform(0.7, 1.25) + vec(0, 0, tip)], 5)
            sweep(bit, path, d, [(-0.5, -0.7, 0), (-0.5, -0.4, 0.3), (-0.15, -0.3, 0), (-0.15, 0.3, 0), (-0.5, 0.4, 0.3), (0.5, 0.4, 0.3), (0.15, 0.3, 0),
                  (0.15, -0.3, 0), (0.5, -0.4, 0.3), (0.5, -0.7, 0)], MACHINERY, 0.5, scale=radius * 0.075, back=MACHINERY)  # fmt: skip
    for i in range(floors):  # plates across it, eaten away on one side
        z, start = -1.0 - i * 5.0, rng.uniform(0, 6.28)
        turns = np.linspace(start, start + 4.6, 16)
        hole = radius * (0.35 + 0.2 * np.array([math.sin(j * 2.1 + i) * math.sin(j * 0.9) for j in range(16)]))
        curved(bit, [[(math.cos(t) * r, math.sin(t) * r, z) for r in np.linspace(h, radius * 0.95, 3)] for t, h in zip(turns, hole)], 0.6, FRONT,
               MACHINERY if i % 2 else BLACK, HOT, HOT, 0.45)  # fmt: skip
    if ember:
        deep = -1.0 - floors * 5.0
        ringed(bit, np.eye(4), [(deep - 1, radius * 0.96, RUBBER), (deep, radius * 0.94, STRIP, 0, ember * 0.2), (deep + 0.4, radius * 0.6, STRIP, 0, ember),
               (deep, radius * 0.25, STRIP, 0, ember * 0.6), (deep, 0, STRIP, 0, ember * 0.3)], 18)  # fmt: skip
    for i in range(6 if radius > 4 else 0):
        t, r = rng.uniform(0, 6.28), radius * rng.uniform(0.25, 0.8)
        a = vec(math.cos(t) * r, math.sin(t) * r, -3)
        end = a + vec(rng.uniform(-7, 7), rng.uniform(-7, 7), long * rng.uniform(1.0, 1.8))
        path = curve([a, a + vec(0, 0, long * 0.5), (a + end) / 2 + vec(rng.uniform(-4, 4), rng.uniform(-4, 4), long * 0.3), end], 10)
        thick = rng.uniform(0.3, 0.75)
        pipe(bit, path, thick, 8, (RUBBER, HOT, RUBBER)[i % 3])
        for j in range(3):  # frayed
            pipe(bit, [end, end + unit(path[-1] - path[-2] + rng.normal(size=3) * 0.45) * rng.uniform(1.5, 4)], thick * 0.28, 4, BARE)
    geo.add(bit, m)


def dying(geo):
    """Engines that have gone out: what is left in them flickers with the windows."""
    for i, code in enumerate(geo.code):
        if code == ENGINE:
            geo.code[i] = STRIP
            for j in geo.f[i]:
                geo.emit[j] = min(geo.emit[j], 0.3)
    return geo


def arms(model, rng):
    """One arm still stands, three are bent, two have been torn off with their buds."""
    fates = {0: ("x", 34), 1: None, 2: ("x", -38), 3: ("z", 26), 4: None, 5: ("x", 5)}
    for k, fate in fates.items():
        middle = 30 + 60 * k
        geo = model.part(f"shard_{THIRDS[k // 2]}")
        bit = Geo()
        if fate is None:
            for s in (1, -1):
                path = curve([(s * 40, 149, 60), (s * 30, 158, 58), (s * 22, 165, 60 + s * 5), (s * 19, 171, 63 + s * 9)], 8)
                bar(bit, path, (0, 0.05, 1), 6.0, 3.4, BLACK, 0.45, base=-3.4, taper=np.linspace(1, 0.35, 8))
                for z in (3.4, -3.4):
                    bar(bit, path[:6] + vec(0, 0, z), (0, 0, 1 if z > 0 else -1), 2.0, 1.0, GOLD, base=-0.4, taper=np.linspace(1, 0.6, 6))
                torn(bit, look(path[-2], path[-1] - path[-2]), 2.2, rng, 5, 5, ember=0)
            corners = ((-1, 0.45), (-0.55, 1), (0.55, 1), (1, 0.45), (1, -0.45), (0.55, -1), (-0.55, -1), (-1, -0.45))
            for z0, z1, grow, code in ((146, 156, 0, BLACK), (149, 151, 0.8, GOLD), (155, 156.4, 0.7, HOT)):
                loft(bit, [[(x * (8.6 + grow), y, 63.5 + w * (9 + grow)) for x, w in corners] for y in (z0, z1)], code, 0.4)
            torn(bit, look((0, 156, 63), (0, 1, -0.2), FRONT), 7.6, rng, 10, 13, floors=2, ember=0.5)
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
            n = 16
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
            bar(hull, path, out, 2.8, 2.6, LEAF if k % 2 else GOLD, 0.55, base=-2.0, taper=size)
            for i in (4, 9):  # clasps
                if i < len(path) - 1:
                    ringed(hull, look(path[i], slope[i]), [(-2.6, 2.7, GOLD), (-1.8, 3.6, GOLD, 0.2), (-0.8, 3.0, BLACK), (0.8, 3.0, GOLD),
                           (1.8, 3.6, GOLD, 0.2), (2.6, 2.7, GOLD)], 10, 0.5)  # fmt: skip
            if k in stubs:
                torn(hull, look(path[-1], slope[-1]), 1.7, rng, 5, 4, ember=0)
    # Hoops around the ribs, and pipes between them, that have lost their hold
    for z, radius, start, stop in ((-28, 73, 200, 385), (-92, 73, 95, 250)):
        s = np.radians(np.linspace(start, stop, 26))
        loose = np.clip(np.abs(np.linspace(-1, 1, 26)) - 0.45, 0, 1) ** 2
        path = np.stack([np.sin(s) * (radius + 60 * loose), np.cos(s) * (radius + 60 * loose), z + 34 * loose * np.sign(np.linspace(-1, 1, 26))], -1)
        bar(hull, path, unit(path * vec(1, 1, 0)), 2.2, 1.4, GOLD, base=-0.6)
    for k in (1, 4, 7, 9, 11):
        t = math.radians(30 * k)
        d, w = vec(math.sin(t), math.cos(t), 0), vec(math.cos(t), -math.sin(t), 0)
        for spots in ([(62, 34), (84, 8), (89, -40), (84 + k, -70)], [(72, -168), (80, -140), (86, -110), (100 - k, -88)]):
            path = curve([d * r + FRONT * z + w * (6 * i if i == 3 else 0) for i, (r, z) in enumerate(spots)], 10)
            pipe(hull, path, 1.5, 8, RUBBER)
            torn(hull, look(path[-1], path[-1] - path[-2]), 1.5, rng, 5, 4, ember=0)
    # Rings of the orrery, bent like wire
    for radius, turn, tilt, start, stop in ((62, 20, 64, 30, 250), (55, 80, 35, 160, 330)):
        m = move(*HEART_AT) @ rotate("y", turn) @ rotate("x", tilt)
        s = np.radians(np.linspace(start, stop, 40))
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
        u = np.radians(b)
        # Its courses wave, or the crust would look laid by a mason.
        a = a + np.cos(np.radians(a)) * (10 * np.sin(2 * u + 1) + 6 * np.sin(3 * u + a * 0.05))
        t = np.radians(a)
        return self.centre + np.stack([np.sin(u) * np.cos(t), np.sin(t), np.cos(u) * np.cos(t)], -1) * self.radius

    def at(self, a, b):
        p = self.points(a, b)
        return p, unit(p - self.centre)


def heart(model, rng):
    """It has fallen in on itself: a husk with embers in its cracks."""
    geo = model.part("core")
    ball(geo, HEART_AT, 23.6, STRIP, 0.75, 32, 18)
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
            outline = [(low + lean[0] * 0.4, b0 + lean[0]), (high + lean[1] * 0.4, b0 + lean[1]), (high + lean[2] * 0.4, b1 + lean[2]),
                       (low + lean[3] * 0.4, b1 + lean[3])]  # fmt: skip
            outline = [tuple(np.array(p) + (np.array(q) - p) * f + (rng.uniform(-1.6, 1.6, 2) if f else 0)) for p,
                       q in zip(outline, [*outline[1:], outline[0]]) for f in (0, 0.33, 0.67)]  # fmt: skip
            gap, high_ = float(rng.uniform(0.35, 1.1)), float(rng.uniform(1.0, 3.4))
            code = (MACHINERY, HOT, RUBBER)[int(rng.integers(3))]
            plate(geo, skin, outline, [(gap, -1.0, 0), (gap + 0.3, high_ * 0.5, 0.3), (gap + 0.1, high_ - 0.5, 0.4), (gap + 0.9, high_, 0.4)], code,
                  codes=[HOT, code, code], da=8, db=11, tone=float(rng.uniform(0.2, 0.7)))  # fmt: skip
    hull = model.part("hull")
    for k in range(26):  # crust that has broken off
        d = unit(rng.normal(size=3))
        at = HEART_AT + d * rng.uniform(29, 46)
        size = rng.uniform(1.2, 7.5) * (1 if k < 9 else 0.5)
        m = look(at, unit(rng.normal(size=3)))
        turns = np.arange(8) * math.pi / 4
        rings = []
        for z, r in ((-0.45, 0.45), (-0.25, 0.9), (0.05, 1.0), (0.32, 0.75), (0.45, 0.3)):
            ring = np.stack([np.cos(turns) * r, np.sin(turns) * r, np.full(8, z)], -1) * size * rng.uniform(0.78, 1.15, 8)[:, None]
            rings.append(ring @ m[:3, :3].T + m[:3, 3])
        loft(hull, rings, MACHINERY if k % 2 else HOT, 0.5, wear=0.2)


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
    torn(geo, look((0, 0, -341), FRONT), 20.5, rng, 18, 18, floors=3, ember=0.6)
    # Stump of the other pylon
    loft(geo, [[(-20, y, z) for y, z in ((-5, -340), (5, -340), (4, -388), (-4, -388))], [(-33, y, z) for y,
         z in ((-4, -346), (4, -344), (3, -376), (-3, -384))]], BLACK, 0.4)  # fmt: skip
    torn(geo, look((-32, 0, -362), (-1, 0, 0.1), FRONT), 5, rng, 9, 10, floors=1)
    dying(geo)
    hang = move(*(BREAK + vec(9, -13, -13))) @ rotate("x", -15) @ rotate("y", 11) @ rotate("z", 14) @ move(*-BREAK)
    model.part("tail").add(turned(geo, hang))
    model.pivot("tail", BREAK + vec(9, -13, -13))
    model.points.pop("nozzle_main", None)

    hull = model.part("hull")
    torn(hull, look((0, 0, -338), -FRONT), 21.5, rng, 18, 16, floors=3, ember=0.6)
    for k in range(6):  # cables that still hold it
        t = 2 * math.pi * k / 6 + 0.4
        a = vec(math.cos(t) * 12, math.sin(t) * 12, -334)
        b = (hang @ vec(math.cos(t) * 11, math.sin(t) * 11, -346, 1))[:3]
        sag = vec(rng.uniform(-9, 9), rng.uniform(-9, 9), 0)
        pipe(hull, curve([a, (a * 2 + b) / 3 + sag, (a + b * 2) / 3 + sag * 0.8, b], 14), rng.uniform(0.5, 1.1), 8, (HOT, RUBBER, RUBBER)[k % 3])


def lost_pod(model, rng):
    """The left engine drifts beside her."""
    geo = Geo()
    pod(geo, rng)
    turned(dying(geo), rotate("z", 180))
    at = vec(-74, 0, -372)
    model.part("pod").add(turned(geo, move(-108, 22, -352) @ rotate("y", 28) @ rotate("x", 19) @ move(*-at)))


# What the loose pieces turn about: the middles of the first version of the wreck
SEATS = {
    "shard_a": (80.4777, 52.5824, 53.6183), "shard_b": (0.9913, -91.1639, 50.0067), "shard_c": (-76.6131, 33.7075, 52.4235),
    "cracks_a": (73.5, 35.143, 78.6), "cracks_b": (0, -75.5, 78.6), "cracks_c": (-73.5, 33.153, 78.6),
    "core": (0.2884, 0.2292, -58.5197), "stern_1": (42.0291, 64.5861, -212.1643), "spine_1": (13.6986, 21.3765, -298.6704),
    "pod": (-91.5517, 22.4094, -353.0759),
}  # fmt: skip


def main():
    model = Model("boss_eclipse_hulk", fine=0.35)
    rng = np.random.default_rng(1011)
    hull = model.part("hull")
    face(model, rng)
    put_out(model, rng)
    glow(model, rng)
    for k in range(6):
        shard = model.part(f"shard_{THIRDS[k // 2]}")
        with polished(shard):
            rim(shard, 30 + 60 * k, rng)
        bit = Geo()
        back_sector(bit, rng)
        shard.add(turned(bit, spin(30 + 60 * k)))
    arms(model, rng)
    with polished(hull):
        lantern(hull, rng)
    throat(hull)
    dying(hull)
    spire(hull)
    band(hull, move(0, 0, 60), 44, 10, 6, 32, MACHINERY)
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
    for name, seat in SEATS.items():
        model.pivot(name, seat)
    for name, geo in model.parts.items():
        n = 1 + sum(1 for source, _ in model.copies.values() if source == name)
        print(f"    {name:<16}{geo.triangles():>7} x {n:<3}{n * geo.triangles():>8}")
    model.finish(ao_distance=30, ao_samples=int(os.environ.get("AO", 64)))


if __name__ == "__main__":
    main()
