"""Builds the crystals of chapter 5 that fly about on their own, and the mirrors.

    /Applications/Blender.app/Contents/MacOS/Blender --background --python art/scripts/prism_props.py [-- name ...]

Three of them carry rules of the game, so they share nothing: `prism_mirror` is a flat silver
plate in a frame made by people, `prism_echo` a white ball of cube corners, `prism_resonant` an
amber star. `prism_wall` is a dead end of clouded slabs, and `prism_warden_mirror` the six-sided
plate that circles the Prism Warden.
"""

import math
import os
import sys

import numpy as np

sys.dont_write_bytecode = True
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from forgekit import gear  # noqa: E402
from prismkit import (  # noqa: E402
    CLEAR, GROOVE, GROOVE_CODES, LYING_RIDGE, RIDGE, SHEEN, SQUARE, Solid, _clip, _put, _tidy, bipyramid, chipped, crust, druse, gem, grown, inset, jewel, obsidian, rail, scaled, shard,
    tablet,
)  # fmt: skip
from shipkit import (  # noqa: E402
    ACCENT, BARE, DECAL_DARK, ENGINE, LAMP, LENS, PRIMARY, RUBBER, SECONDARY, SIGNAL, STRIP, Curve, Geo, Model, Plane, box, decal, lathe, look, matrix, move, pipe, prism,
    rotate, slab, unit, vec,
)  # fmt: skip


def turned(rng, at=(0, 0, 0)):
    return move(*at) @ rotate("y", rng.uniform(0, 360)) @ rotate("x", rng.uniform(0, 360))


# --- the echo crystal -------------------------------------------------------------------------


def goldberg(frequency):
    """Cells of a ball tiled with hexagons (and twelve pentagons): (centre, corners in order)."""
    phi = (1 + math.sqrt(5)) / 2
    corners = [unit(vec(*p)) for p in ((-1, phi, 0), (1, phi, 0), (-1, -phi, 0), (1, -phi, 0), (0, -1, phi), (0, 1, phi), (0, -1, -phi), (0, 1, -phi), (phi, 0, -1), (phi, 0, 1), (-phi, 0, -1), (-phi, 0, 1))]
    sides = ((0, 11, 5), (0, 5, 1), (0, 1, 7), (0, 7, 10), (0, 10, 11), (1, 5, 9), (5, 11, 4), (11, 10, 2), (10, 7, 6), (7, 1, 8), (3, 9, 4), (3, 4, 2), (3, 2, 6), (3, 6, 8), (3, 8, 9), (4, 9, 5), (2, 4, 11),
             (6, 2, 10), (8, 6, 7), (9, 8, 1))  # fmt: skip
    ids, points, around = {}, [], {}

    def at(p):
        key = tuple(np.round(p, 5))
        if key not in ids:
            ids[key] = len(points)
            points.append(p)
        return ids[key]

    f = frequency
    for a, b, c in sides:
        grid = {(i, j): at(unit(corners[a] * (f - i - j) + corners[b] * i + corners[c] * j)) for i in range(f + 1) for j in range(f + 1 - i)}
        for (i, j) in grid:
            for tri in (((i, j), (i + 1, j), (i, j + 1)), ((i + 1, j), (i + 1, j + 1), (i, j + 1))):
                if all(t in grid for t in tri):
                    middle = unit(sum(points[grid[t]] for t in tri))
                    for t in tri:
                        around.setdefault(grid[t], []).append(middle)
    cells = []
    for k, ring in around.items():
        n = points[k]
        side = unit(np.cross(n, (0.01, 1, 0.02)))
        up = np.cross(side, n)
        ring.sort(key=lambda p: math.atan2(np.dot(p, up), np.dot(p, side)))
        cells.append((n, np.array(ring)))
    return cells


def echo():
    model = Model("prism_echo")
    geo = model.part("hull")
    rng = np.random.default_rng(48)
    ball = 47.0
    sun = unit(vec(0.35, 0.75, -0.55))
    for n, ring in goldberg(4):
        isle = Geo.new_isle()
        count = len(ring)
        rim = ring * ball
        middle = rim.mean(0)
        small = middle + (rim - middle) * 0.90
        small = small + n * 0.5  # the wall between two cells rounds off outwards
        spark = float(rng.choice([0.5, 0.8, 1.0, 1.6], p=[0.2, 0.35, 0.25, 0.2]))
        # The same light on every side of the ball: it looks at everybody alike.
        light = unit(unit(sun - n * np.dot(sun, n) + n * 0.02) * 0.62 + n * 0.5)
        for i in range(count):
            j = (i + 1) % count
            _put(geo, [rim[i], rim[j], small[j], small[i]], 0.42 * float(rng.uniform(0.6, 1.3)), ENGINE, isle, n)
        reach = float(np.mean(np.linalg.norm(small - middle, axis=1)))
        if count == 5:
            # Where the tiling does not close sits a clear stone.
            _put(geo, small - n * 0.6, 0, LENS, isle, n)
            stone = Solid([*(small * 0.99 - n * 0.4), *(middle + (small - middle) * 0.62 + n * 2.0), middle - n * 3, middle + n * 2.7])
            gem(geo, stone, rng, CLEAR.but(edge=0.18, low=0.1, high=0.9, second=0.4, veils=0, depth=1), skip=lambda q, _p, n=n: np.dot(q, n) < 0.05)
            continue
        # Corner of a cube, cut into the ball: every other corner of the cell lies halfway down.
        start = int(np.argmax(small[:, 1])) % 2
        apex = middle - n * reach * 1.25
        low = {i: small[i] - n * reach * 0.62 for i in range(count) if i % 2 == start}
        for i in range(count):
            j = (i + 1) % count
            a, b = (i, j) if i in low else (j, i)  # a is the low one
            wall = [small[a], small[b], low[a]]
            _put(geo, wall, [0.55 * spark, 0.55 * spark, 0.12], ENGINE, isle, middle - (small[a] + small[b]) / 2 + n * 0.1)
        for i in low:
            k, j = (i + 1) % count, (i + 2) % count
            quad = np.array([apex, low[i], small[k], low[j]])
            out = unit(np.cross(quad[1] - quad[0], quad[3] - quad[0]))
            out = out if np.dot(out, n) > 0 else -out
            lit = 0.02 + 1.05 * max(0.0, float(np.dot(out, light))) ** 1.5
            e = np.clip(np.array([0.30, 0.8, 1.25, 0.8]) * lit * spark, 0.0, 1)
            code = LENS if e.max() < 0.09 else LAMP if rng.random() < 0.16 else ENGINE
            _put(geo, quad, e, code, isle, n)
    model.finish(ao_distance=4, ao_samples=16)


# --- the resonant crystal ---------------------------------------------------------------------


def resonant():
    """A star that is about to burst: long amber spikes, black flaws, white-hot cracks between."""
    model = Model("prism_resonant")
    geo = model.part("hull")
    rng = np.random.default_rng(24)
    amber = CLEAR.but(low=0.0, high=0.85, gamma=2.0, second=0.30, rim=0.95, edge=0.16, veils=2, black=0.07, least=0.009)
    ways = []
    for i in range(17):  # evenly spread, then shaken
        y = 1 - 2 * (i + 0.5) / 17
        t = i * 2.39996
        ways.append(unit(vec(math.cos(t) * math.sqrt(1 - y * y), y, math.sin(t) * math.sqrt(1 - y * y)) + rng.normal(0, 0.16, 3)))
    for i, d in enumerate(ways):
        big = i % 2 == 0
        far = float(rng.uniform(21, 25)) if big else float(rng.uniform(14, 18))
        grown(geo, d * 2.0, d * far, float(rng.uniform(4.0, 5.2)) if big else float(rng.uniform(2.6, 3.4)), rng, amber if big else amber.but(depth=1, veils=1), sides=6 if big else 5, low=0.3,
              point=0.62 if i % 4 else 0.4, taper=0.72, foot=0.9)  # fmt: skip
        if big:
            side = unit(np.cross(d, (0.3, 0.8, 0.4)) + rng.normal(0, 0.4, 3))
            grown(geo, d * 5 + side, d * far * 0.6 + side * float(rng.uniform(5, 8)), 1.4, rng, amber.but(plain=1.0, edge=0.1), sides=5, point=0.6)
    # The knot in the middle: a cracked ball with white heat in its seams
    knot = bipyramid((0, 0, 0), (0.3, 1, 0.2), 8.4, 7.8, rng, 7, girdle=0.35, jitter=0.2)
    gem(geo, knot, rng, amber.but(body=STRIP, second=0.3, low=0.0, high=0.7, gamma=2.0, rim=0.8))
    model.finish(ao_distance=5, ao_samples=16)


# --- the wall ---------------------------------------------------------------------------------


def wall():
    """Slabs of black crystal, grown into each other like a jam of ice. Light ends here: what
    enters is lost, only edges and a few veins let any out."""
    model = Model("prism_wall")
    geo = model.part("hull")
    rng = np.random.default_rng(221)
    night = CLEAR.but(low=0.0, high=0.30, gamma=2.4, second=0.10, rim=0.6, edge=0.6, veils=2, black=0.085, depth=1, least=0.010, sink=0.02)
    # What closes the wall: broad tables, layer on layer
    for x, y, z, w, h, turn, thick in ((-22, 14, 0, 176, 168, 12, 13), (34, -22, 0, 150, 156, -20, 13), (-30, 22, 8, 112, 104, 4, 5), (44, -34, -8, 92, 100, -31, 5), (-16, 30, 11.5, 66, 60, 16, 4), (50, -26, 8, 66, 84, 11, 5), (-40, -10, -8, 92, 76, 25, 5)):
        gem(geo, tablet(move(x, y, z) @ rotate("z", turn), w, h, thick, rng, 7 if w > 120 else 6, bevel=0.6, jitter=0.12), rng, night.but(high=0.2))
    # Blades across it, long and flat, pointed at both ends, in front and behind
    blades = [
        (-112, -70, 50, 112, 52, 11), (108, -88, -22, 108, 60, 10), (-112, 44, 70, -58, 46, 13), (-26, -112, 52, 80, 50, 12), (112, 34, -58, 84, 44, 11), (110, -48, -92, -52, 50, 12), (-72, 108, 18, -102, 44, 11),
        (72, 112, 92, -78, 42, 10), (-110, -24, 54, 40, 42, 14), (-98, 82, 100, 70, 40, 10),
    ]  # fmt: skip
    for i, (x0, y0, x1, y1, w, thick) in enumerate(blades):
        s = 1 if i % 2 else -1
        z = s * (6.5 + 1.0 * (i // 2))
        a, b = vec(x0, y0, z - s * 5), vec(x1, y1, z + s * float(rng.uniform(1, 5)))
        way = unit(b - a)
        long = float(np.linalg.norm(b - a))
        one = Geo()
        gem(one, bipyramid((0, 0, 0), (0, 0, 1), long / 2, w / 2, rng, 6, girdle=float(rng.uniform(0.42, 0.62)), jitter=0.16, turn=float(rng.uniform(-8, 8))), rng, night)
        one.v = [p * vec(1, thick / w, 1) for p in one.v]
        geo.add(one, matrix((a + b) / 2, np.cross((0, 0, 1), way), vec(0, 0, 1), way))
    for x, y, s, long in ((30, 20, 1, 34), (-38, 22, -1, 30), (-20, -34, 1, 40), (40, -26, -1, 32), (74, 40, 1, 24), (-74, -20, 1, 26), (-66, 40, -1, 24), (2, 66, 1, 26), (10, -76, -1, 28)):
        druse(geo, (x, y, s * 8), (x * 0.005 + rng.uniform(-0.5, 0.5), y * 0.005 + rng.uniform(-0.5, 0.5), s * 0.8), long, long * 0.18, rng, 3, night.but(high=0.8, edge=0.3, black=0.05, sink=0.004, veils=1), big=1)
    model.finish(ao_distance=22, ao_samples=16)


# --- the turning mirror -----------------------------------------------------------------------


def ringed(radius, sides, turn=0.0):
    t = np.radians(turn) + np.arange(sides) * 2 * math.pi / sides
    return np.stack([np.cos(t) * radius, np.sin(t) * radius], -1)


def sheen(geo, outline, z, s, bands, angle, rng, code=ENGINE):
    """Polished plate in the plane z, facing `s`: bands of light lie across it, as on every
    drawing of a mirror. `bands` lists (place, light) along the direction `angle`."""
    way = vec(math.cos(math.radians(angle)) * s, math.sin(math.radians(angle)), 0)
    polygon = np.array([vec(x, y, z) for x, y in outline])
    isle = Geo.new_isle()
    for (a, la), (b, lb) in zip(bands, bands[1:]):
        if b - a < 1e-3:
            continue
        piece = _clip(_clip(polygon, way, b), -way, -a)
        if len(piece) < 3:
            continue
        piece = _tidy(piece, 1e-3)
        share = np.clip((piece @ way - a) / (b - a), 0, 1)
        drop = 1 - 0.35 * np.clip((piece @ vec(way[1], -way[0], 0)) / 40 + 0.5, 0, 1)
        _put(geo, piece, (la + (lb - la) * share) * drop, code, isle, vec(0, 0, s))


def mirror():
    """Silver plate on trunnions, 62 m across. Shots on its yellow paddles turn it."""
    model = Model("prism_mirror")
    geo = model.part("hull")
    rng = np.random.default_rng(31)
    plain = np.eye(4)
    bands = [(-40, 0.20), (-17, 0.34), (-17, 0.80), (-9, 0.98), (-9, 0.42), (-2, 0.55), (-2, 0.92), (0.5, 1.0), (0.5, 0.36), (13, 0.14), (13, 0.46), (40, 0.24)]
    glass = ringed(22.6, 8, 22.5)
    for s in (1, -1):
        sheen(geo, glass, s * 1.0, s, bands, 28, rng)
        _put(geo, [vec(x, y, s * 0.9) for x, y in glass], 0.3, ENGINE, Geo.new_isle(), vec(0, 0, s))
    # Frame of the plate: bevelled steel with clamps
    lathe(geo, [(-1.0, 22.2), (-1.9, 22.8), (-1.9, 24.6), (-1.2, 25.4), (1.2, 25.4), (1.9, 24.6), (1.9, 22.8), (1.0, 22.2)], plain, 8, codes=[SECONDARY, PRIMARY, PRIMARY, SECONDARY, PRIMARY, PRIMARY, SECONDARY],
          wear=[0, 1, 1, 0.5, 0.5, 1, 1, 0], cap=(False, False), start=22.5)  # fmt: skip
    for k in range(8):
        t = math.radians(45 * k)
        m = matrix(vec(math.cos(t) * 22.2, math.sin(t) * 22.2, 0), vec(-math.sin(t), math.cos(t), 0), vec(0, 0, 1), vec(math.cos(t), math.sin(t), 0))
        for s in (1, -1):
            box(geo, (3.4, 0.8, 4.2), m @ move(0, s * 1.8, 0.2), 0.16, SECONDARY)
    # Ring with a notch for every rest position
    gear(geo, plain, 30.6, 2.6, 60, BARE, inner=0.925, tone=0.4)
    for s in (1, -1):
        lathe(geo, [(s * 0.9, 29.0), (s * 1.3, 29.3), (s * 3.0, 29.0), (s * 3.4, 28.6), (s * 3.4, 27.4), (s * 3.0, 27.0), (0, 27.0)], plain, 40, codes=[SECONDARY, PRIMARY, BARE, PRIMARY, SECONDARY, SECONDARY], wear=[0, 1, 1, 1, 1, 1, 0],
              cap=(False, False))  # fmt: skip
        for k in range(20):  # painted scale on the ring
            t = math.radians(18 * k + 9)
            face = Plane(matrix(vec(math.cos(t) * 28.0, math.sin(t) * 28.0, s * 3.4), vec(-math.sin(t), math.cos(t), 0) * s, vec(0, 0, s), vec(math.cos(t), math.sin(t), 0)))
            slab(geo, (0.22 if k % 5 else 0.6, 0.12, 0.9), face.m, SECONDARY)
    for s in (1, -1):
        # Trunnions above and below: motor housing, shaft, warning lamp
        m = look((0, s * 24.4, 0), (0, s, 0), (0, 0, 1))
        lathe(geo, [(-0.4, 2.0), (0.4, 2.6), (2.0, 2.6), (2.3, 1.7), (3.0, 1.7), (3.2, 3.3), (5.6, 3.3), (6.2, 2.7), (6.6, 1.2)], m, 16, codes=[SECONDARY, SECONDARY, BARE, BARE, SECONDARY, PRIMARY, SECONDARY, ACCENT],
              wear=[0, 1, 1, 0, 0, 1, 1, 1, 1], cap=(False, True))  # fmt: skip
        box(geo, (9.0, 3.6, 5.8), move(0, s * 28.6, 0), 0.4, PRIMARY)
        for x in (-4.6, 4.6):
            box(geo, (1.2, 2.6, 4.4), move(x, s * 28.6, 0), 0.2, SECONDARY)
        lathe(geo, [(6.5, 0.6), (6.9, 0.6), (7.2, 0.0)], m, 8, codes=[SECONDARY, SIGNAL], emit=[1, 1, 1], cap=(False, False))
        # Paddles left and right: this is what to shoot at
        prism(geo, [(-8.6, 24.4), (8.6, 24.4), (6.6, 30.6), (-6.6, 30.6)], 1.7, matrix(vec(0, 0, 0), vec(s, 0, 0), vec(0, 0, 1), vec(0, 1, 0)), 0.3, ACCENT, side_code=SECONDARY)
        for z in (1, -1):
            face = Plane(matrix(vec(s * 27.6, 0, z * 0.86), vec(s, 0, 0), vec(0, 0, z), vec(0, 1, 0)))
            decal(geo, face, 0, 0, 12.6, 4.6, "hazard", DECAL_DARK, turn=90, lift=0.03)
            for y in (-7.0, 7.0):
                lathe(geo, [(-0.2, 0.9), (0.5, 0.9), (0.7, 0.6), (0.45, 0.5), (0.5, 0.0)], look((s * 26.4, y, z * 0.85), (0, 0, z)), 10, codes=[SECONDARY, BARE, SECONDARY, STRIP], wear=[0, 1, 1, 0, 0], emit=[0, 0, 0, 1, 1],
                      cap=(False, False))  # fmt: skip
            pipe(geo, [(s * 21, z * 13.5, z * 2.4), (s * 25.5, z * 12.5, z * 3.2), (s * 26.0, z * 9.4, z * 2.0)], 0.26, 5, RUBBER, smooth=1)
    for k in range(4):  # struts between plate and ring
        t = math.radians(45 + 90 * k)
        c, d = math.cos(t), math.sin(t)
        slab(geo, (1.2, 1.4, 4.0), look((c * 26.2, d * 26.2, 0), (c, d, 0), (0, 0, 1)), SECONDARY)
    model.finish(ao_distance=5, ao_samples=64)


# --- mirror of the Warden ---------------------------------------------------------------------


def warden_mirror():
    """Six-sided plate, polished on both sides, in a rim of black glass: a rosette of clear stones between
    dark rails. The three rings of light `glow_1` (at the rim) to `glow_3` (in the middle) are embers at
    rest and come on one after the other while a beam bends on the plate."""
    model = Model("prism_warden_mirror", fine=0.05)
    geo, glass = model.part("hull"), model.glass_part("hull")
    rng = np.random.default_rng(6)
    cut = CLEAR.but(edge=0.10, low=0.0, high=0.95, gamma=1.7, second=0.16, rim=0.9, black=0.03, least=0.015)
    small = cut.but(edge=0.06, depth=1, veils=0, plain=0.6)

    def hexagon(r, z=0.0, turn=0.0):
        return np.array([vec(x, y, z) for x, y in ringed(r, 6, turn)])

    def top(p):
        """Height of the plate over its middle plane: a low dome."""
        return 2.45 - 1.45 * (math.hypot(p[0], p[1]) / 25.0) ** 1.6

    def inlay(outline, s, deep, panes, finer):
        """Clear stone let into the plate. It is cut at full depth and pressed flat, for the sparkle."""
        flat = 0.22
        outline = np.array(outline)
        middle = outline.mean(0)
        points = [p + (0, 0, top(p) / flat * s) for p in outline]
        for k, lift in ((0.82, 0.22), (0.50, 0.34)):
            points += [middle + (p - middle) * k + (0, 0, (top(middle + (p - middle) * k) + lift) / flat * s) for p in outline]
        for k, down in ((0.80, 0.55), (0.42, 0.95), (0.12, 1.05)):
            points += [middle + (p - middle) * k + (0, 0, (top(p) - deep * down) / flat * s) for p in outline]
        stone = chipped(Solid(points, 1.5), rng, 0.4, 0.35, 0.02, keep=lambda n: n[2] * s < 0.05)
        one, pane = Geo(), Geo()
        jewel(one, pane, stone, rng, cut, front=lambda n: n[2] * s > -0.02, back=lambda n: n[2] * s < 0.02, panes=panes, finer=finer)
        for part, home in ((one, geo), (pane, glass)):
            part.v = [p * vec(1, 1, flat) for p in part.v]
            home.add(part)

    inner, middle, outer = hexagon(7.0), hexagon(13.8), hexagon(23.4)
    wide, narrow = hexagon(8.4), hexagon(15.4)
    for s in (1, -1):
        _put(geo, hexagon(25.2, 0.02 * s), 0, LENS, Geo.new_isle(), vec(0, 0, s))
        inlay(inner, s, 2.2, 0.0, 0.03)
        for i in range(6):
            j = (i + 1) % 6
            # The middle ring has one stone on each side, the outer one a large stone between two kites
            a, b, c, d = wide[i], wide[j], middle[j], middle[i]
            inlay([a * 0.97 + b * 0.03, b * 0.97 + a * 0.03, c * 0.97 + d * 0.03, d * 0.97 + c * 0.03], s, 1.8, 0.35, 0.05)
            a, b, c, d = narrow[i], narrow[j], outer[j], outer[i]
            inlay([a * 0.88 + b * 0.12, b * 0.88 + a * 0.12, c * 0.72 + d * 0.28, c * 0.5 + d * 0.5 + unit(c + d) * 0.4, d * 0.72 + c * 0.28], s, 1.3, 0.35, 0.05)
            last = outer[i - 1]
            inlay([a * 1.0, a * 0.90 + b * 0.10, d * 0.76 + c * 0.24, d, d * 0.76 + last * 0.24, a * 0.90 + narrow[i - 1] * 0.10], s, 1.2, 0.2, 0.08)
        # Rails between the stones: rings under the light, spokes, and struts beside the kites
        up = vec(0, 0, s)
        lie = lambda p, q, n=2, z=0.05: np.array([p + (q - p) * t + up * (top(p + (q - p) * t) + z) for t in np.linspace(0, 1, n)])  # noqa: B023, E731
        for r, w in ((7.6, 0.62), (14.6, 0.62), (24.2, 0.80)):
            ring = hexagon(r)
            for i in range(6):
                rail(geo, lie(ring[i], ring[(i + 1) % 6], 5), scaled(RIDGE, w * 1.5, 0.36), up, LENS, LYING_RIDGE, emit=0.05)
        for i in range(6):
            j = (i + 1) % 6
            rail(geo, lie(wide[i], middle[i], 4), scaled(RIDGE, 0.42, 0.40), up, LENS, LYING_RIDGE, emit=0.05)
            rail(geo, lie(narrow[i] * 0.89 + narrow[j] * 0.11, outer[i] * 0.74 + outer[j] * 0.26, 4), scaled(RIDGE, 0.36, 0.36), up, LENS, LYING_RIDGE, emit=0.05)
            rail(geo, lie(narrow[j] * 0.89 + narrow[i] * 0.11, outer[j] * 0.74 + outer[i] * 0.26, 4), scaled(RIDGE, 0.36, 0.36), up, LENS, LYING_RIDGE, emit=0.05)
            for ring, r in ((hexagon(7.6), 0.62), (hexagon(14.6), 0.72)):
                inset(geo, look(ring[i] + up * (top(ring[i]) + 0.42), up, ring[i]), r, rng, small.but(second=0.0), prongs=6)
    # Rings of light: a thin hexagon with a ridge, a finer one inside it, and darts that point inwards
    for part, r, w in (("glow_1", 24.2, 0.42), ("glow_2", 14.6, 0.40), ("glow_3", 7.6, 0.50)):
        ring = model.part(part)
        for s in (1, -1):
            isle, up = Geo.new_isle(), vec(0, 0, s)
            z = top(vec(r, 0)) + 0.42
            for q, k, high, e in ((r, w, 0.30, 0.17), (r - w - 0.55, w * 0.32, 0.12, 0.13)):
                rows = [hexagon(q + k, z * s), hexagon(q, (z + high) * s), hexagon(q - k, (z + 0.06) * s)]
                for i in range(6):
                    j = (i + 1) % 6
                    _put(ring, [rows[0][i], rows[0][j], rows[1][j], rows[1][i]], (0.05, 0.05, e, e), STRIP, isle, up)
                    _put(ring, [rows[1][i], rows[1][j], rows[2][j], rows[2][i]], (e, e, 0.05, 0.05), STRIP, isle, up)
            for i in range(6):
                for turn, long, thick in ((0, 5.0, 0.30), (15, 1.6, 0.14), (30, 3.2, 0.26), (45, 1.6, 0.14)):
                    d = unit(hexagon(1.0, 0, turn)[i])
                    side = vec(-d[1], d[0], 0)
                    reach = (r - w - 1.0) * {0: 1.0, 15: 0.8966, 30: 0.8660, 45: 0.8966}[turn]
                    a, b = d * reach, d * (reach - long)
                    ha, hb = top(a) + 0.42, top(b) + 0.42
                    knee = a * 0.75 + b * 0.25
                    for f in (1, -1):  # a ridge along each dart
                        _put(ring, [a + up * ha, knee + side * thick * f + up * ha, b + up * hb], (0.08, 0.05, 0.05), STRIP, isle, up + side * f)
                        _put(ring, [a + up * ha, b + up * hb, knee + up * (ha + thick * 0.6)], (0.10, 0.05, 0.16), STRIP, isle, up + side * f * 0.2)
        model.pivot(part, (0, 0, 0))
    # Rim: six hewn arms; each grips one corner and points along the next side, so it has a turn
    corner = hexagon(26.4)
    for i in range(6):
        a, b = corner[i], corner[(i + 1) % 6]
        d, out = unit(b - a), unit(a + b)
        path = [a - d * 1.5 + out * 0.3, a + d * 4.5 + out * 0.5, a + d * 10 + out * 0.6, a + d * 16 - out * 0.1, b - d * 3.4 - out * 0.9]
        sizes = [(1.6, 3.1), (1.8, 3.5), (1.75, 3.3), (1.2, 2.3), (0.30, 0.7)]  # across the rim, along z
        for (p, (w0, h0)), (q, (w1, h1)) in zip(zip(path, sizes), zip(path[1:], sizes[1:])):
            way = unit(q - p)
            over = np.cross(vec(0, 0, 1), way)
            over = over if np.dot(over, out) > 0 else -over
            points = []
            for t, k in ((0.0, 0.84), (0.10, 1.0), (0.90, 1.0), (1.0, 0.84)):
                w, h = w0 + (w1 - w0) * t, h0 + (h1 - h0) * t
                points += [p + (q - p) * t + over * x * w * k + vec(0, 0, y * h * k) for x, y in ((1.0, 0.0), (0.72, 0.55), (-0.25, 1.0), (-0.85, 0.72), (-0.85, -0.72), (-0.25, -1.0), (0.72, -0.55))]
            obsidian(geo, chipped(Solid(points, 4.0), rng, 0.45, 0.4, 0.035), rng, edge=0.09, rim=0.8, finer=0.06)
        for k in (1, 2, 3):  # bands around the joints
            (w, h), way = sizes[k], unit(path[k + 1] - path[k - 1])
            lathe(geo, [(-0.42, 0.92), (-0.32, 1.04), (0.0, 1.09), (0.32, 1.04), (0.42, 0.92)], look(path[k], way, (0, 0, 1)), 10, LENS, cap=(False, False), squash=(w * 1.02, h * 1.0))
        back = [p + unit(p) * w * 0.98 for p, (w, _) in zip(path, sizes)]
        rail(geo, np.array(back[:4]), scaled(GROOVE, 0.24, 0.20), out, LENS, GROOVE_CODES, size=(1.0, 1.0, 0.9, 0.6), emit=rng.uniform(0.15, 0.8, 4))
        for s in (1, -1):
            up = vec(0, 0, s)
            # Claws over the edge of the plate: a strong one at the corner, lighter ones along the arm
            for foot, tip, w in ((a * 1.02, a * 0.80 + d * 1.2, 0.62), (a + d * 7.2, (a + d * 7.6) - out * 4.0, 0.42), (a + d * 13.0, (a + d * 13.6) - out * 3.4, 0.36)):
                rise = up * (top(foot) + 1.5)
                bow = np.array([foot + up * 1.2, foot * 0.72 + tip * 0.28 + rise * 1.12, foot * 0.35 + tip * 0.65 + rise * 1.14, tip + up * (top(tip) + 0.35)])
                rail(geo, Curve((0, 0.35, 0.7, 1), bow)(np.linspace(0, 1, 9)), scaled(SQUARE, w, w * 1.1), up, LENS, SHEEN, size=np.linspace(1.15, 0.12, 9) ** 0.7, emit=0.05)
            inset(geo, look(a * 1.005 + d * 1.9 + up * 3.15, up + unit(a) * 0.22, d), 1.15, rng, small.but(second=0.5), prongs=6, light=1.1)
            for t, r in ((4.9, 0.62), (8.4, 0.48), (12.2, 0.40)):
                inset(geo, look(a + d * t + out * 0.2 + up * (3.25 - 0.075 * t), up + out * 0.25, d), r, rng, small.but(second=0.0), prongs=4)
        foot, tip = a * 0.99 - d * 0.5, a * 1.045 + unit(a) * 2.2 - d * 4.6
        gem(geo, chipped(shard(foot, tip, 0.95, rng, 6, point=0.6), rng, 0.6, 0.4, 0.03), rng, small.but(plain=0.0, edge=0.05))
        crust(geo, a * 1.0 - d * 1.5 + unit(a) * 0.5, unit(a) - d * 1.4, 0.9, 2.4, 0.34, 12, rng, small, lean=0.9)
        crust(geo, path[2] + out * 1.4, out + d * 0.4, 0.7, 1.6, 0.26, 8, rng, small, lean=0.8, along=d * 1.6)
    model.finish(ao_distance=4, ao_samples=16)


MODELS = {"prism_echo": echo, "prism_resonant": resonant, "prism_wall": wall, "prism_mirror": mirror, "prism_warden_mirror": warden_mirror}
wanted = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else list(MODELS)
for name in wanted:
    MODELS[name]()
