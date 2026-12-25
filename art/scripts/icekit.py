"""Ice and frost, on top of shipkit and alienkit.

Ice here is hewn, not round: blocks are cut by planes, and every edge is broken and white with
frost. It looks deep because of light that is painted into the corners: on alien surfaces the
wear channel is baked light (see docs/models.md), so thin edges and tips glow as if the sun came
through them.
"""

import math

import bmesh
import numpy as np
from mathutils import Vector
from shipkit import HORN, PRIMARY, SECONDARY, SHELL, Geo, Surface, lathe, look, plate, rotate, unit, vec


def _slice(bm, point, normal):
    """Takes away what lies beyond a plane and closes the cut."""
    geom = bm.verts[:] + bm.edges[:] + bm.faces[:]
    bmesh.ops.bisect_plane(bm, geom=geom, plane_co=Vector(point), plane_no=Vector(normal), clear_outer=True)
    edges = [e for e in bm.edges if len(e.link_faces) == 1]
    if edges:
        bmesh.ops.contextual_create(bm, geom=edges)


def _hew(rng, size, cuts, chips):
    """Convex block: a box of `size`, cut by random planes, then with its edges broken off
    unevenly, as a hammer would leave them."""
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=2.0)
    for v in bm.verts:
        v.co = Vector(np.array(v.co) * size)
    for _ in range(cuts):
        n = unit(rng.normal(0, 1, 3))
        reach = float(np.linalg.norm(n * size)) * float(rng.uniform(0.50, 0.86))
        _slice(bm, n * reach, n)
    small = float(np.min(size))
    for _ in range(chips):
        bm.edges.ensure_lookup_table()
        long = sorted(bm.edges, key=lambda e: -e.calc_length())[: max(3, len(bm.edges) // 2)]
        edge = long[int(rng.integers(len(long)))]
        if len(edge.link_faces) != 2:
            continue
        one, two = (np.array(f.normal) for f in edge.link_faces)
        k = float(rng.uniform(0.25, 0.75))
        n = unit(one * k + two * (1 - k) + rng.normal(0, 0.10, 3))
        middle = np.array((edge.verts[0].co + edge.verts[1].co) / 2)
        _slice(bm, middle - n * small * float(rng.uniform(0.02, 0.16)), n)
    bmesh.ops.dissolve_degenerate(bm, dist=small * 0.05, edges=bm.edges[:])
    bm.normal_update()
    return bm


def block(geo, m, size, rng, cuts=6, chips=16, bevel=0.10, glow=0.8, deep=0.10, dark=0.45, low=None, bright=1.0):
    """Block of ice. `glow` is the light in its thin places, `deep` that in the middle of its
    faces. `dark` is the share of faces that are clear and dark, the others are cloudy. `low`
    is a direction (in the space of `m`) in which the block is buried: no light there."""
    size = np.asarray(size, float)
    bm = _hew(rng, size, cuts, chips)
    made = bmesh.ops.bevel(bm, geom=bm.edges[:], offset=bevel, segments=1, profile=0.5, affect="EDGES", clamp_overlap=True)
    rims = set(made["faces"])
    bm.normal_update()
    points = np.array([v.co for v in bm.verts])
    far = np.percentile(np.linalg.norm(points, axis=1), 95)
    isle = Geo.new_isle()
    Geo.painted.add(isle)

    def light(p):
        k = min(1.0, float(np.linalg.norm(p)) / far) ** 3
        if low is not None:
            k *= float(np.clip(0.5 - 0.7 * np.dot(p, low) / far, 0, 1))
        return k

    def put(p, g):
        return geo.vert(m[:3, :3] @ p + m[:3, 3], min(1.0, g * bright))

    def add(ids, code, shade, outward):
        # Faces share no corners, so that each has its own light: their winding is set by hand.
        a, b, c = (geo.v[i] for i in ids[:3])
        if np.dot(np.cross(b - a, c - a), m[:3, :3] @ outward) > 0:  # see shipkit.decal
            ids = ids[::-1]
        geo.face(ids, code, isle, shade, decal=0.0)

    for f in bm.faces:
        corners = [np.array(v.co) for v in f.verts]
        if f in rims:
            add([put(p, glow * (0.15 + 0.6 * light(p))) for p in corners], HORN, 1.0, np.array(f.normal))
            continue
        code = SHELL if rng.random() < dark else HORN
        shade = float(rng.uniform(0.2, 0.9))
        middle = np.mean(corners, 0)
        # A ring of vertices inside the face keeps the light at its rim.
        outer = [put(p, glow * 0.8 * light(p) * float(rng.uniform(0.5, 1.1))) for p in corners]
        reach = float(rng.uniform(0.45, 0.72))
        inside = [put(middle + (p - middle) * reach, deep * (0.6 + 0.8 * light(p))) for p in corners]
        for i in range(len(corners)):
            j = (i + 1) % len(corners)
            add([outer[i], outer[j], inside[j], inside[i]], code, shade, np.array(f.normal))
        add(inside, code, shade, np.array(f.normal))
    bm.free()


def icicle(geo, base, direction, length, radius, rng, sides=5, glow=0.7):
    """Icicle: clear at the root, bright at the tip, never quite straight."""
    base, direction = vec(*base), unit(vec(*direction))
    side = unit(np.cross(direction, (0.3, 1, 0.2) if abs(direction[1]) < 0.9 else (1, 0.2, 0)))
    other = np.cross(direction, side)
    t = np.arange(sides) * 2 * math.pi / sides + rng.uniform(0, 1)
    around = np.cos(t)[:, None] * side + np.sin(t)[:, None] * other
    bend = (side * rng.uniform(-1, 1) + other * rng.uniform(-1, 1)) * length * 0.05
    isle = Geo.new_isle()
    Geo.painted.add(isle)
    rows = ((0.0, 1.0, 0.1), (0.35, 0.62, 0.3), (0.7, 0.30, 0.6), (1.0, 0.03, 1.0))
    rings = [geo.verts(base + direction * length * k + bend * k * k + around * radius * r, glow * g) for k, r, g in rows]
    for a, b in zip(rings, rings[1:]):
        geo.strip(a, b, HORN, isle, 0.8)
    geo.face(rings[0], HORN, isle)
    geo.face(rings[-1], HORN, isle)


def sail(geo, foot, tip, chord, thick, rng, levels=5, sweep=(0, 0, -1), glow=1.0, root=0.22, jag=0.16):
    """Blade of clear ice that grows out of metal: a ridge down the middle, edges broken in
    steps, dark at the root and full of light at the tip. `chord` lies along `sweep`."""
    foot, tip, sweep = vec(*foot), vec(*tip), unit(vec(*sweep))
    axis = tip - foot
    side = unit(np.cross(axis, sweep))
    isle = Geo.new_isle()
    Geo.painted.add(isle)
    rows = []
    for i, k in enumerate(np.linspace(0, 1, levels + 1)):
        wide = chord * (1 - k) ** 0.8 * (1 if i in (0, levels) else 1 + rng.uniform(-jag, jag))
        shift = chord * 0.18 * math.sin(math.pi * k) + (0 if i in (0, levels) else rng.uniform(-jag, jag) * wide * 0.4)
        middle = foot + axis * (k if i in (0, levels) else k + rng.uniform(-0.3, 0.3) / levels)
        fat = thick / 2 * (1 - k) ** 0.7
        light = root + (glow - root) * k**1.4
        ridge = middle + sweep * (shift + wide * rng.uniform(-0.12, 0.12))
        rows.append((middle + sweep * (shift - wide / 2), ridge, middle + sweep * (shift + wide / 2), fat, light))
    for one, two in zip(rows, rows[1:]):
        for s in (1, -1):
            m0, m1 = one[1] + side * one[3] * s, two[1] + side * two[3] * s
            dim, bright = one[4] * 0.7, two[4] * 0.75
            code = SHELL if rng.random() < 0.4 else HORN
            for e0, e1 in ((one[0], two[0]), (one[2], two[2])):
                k = float(rng.uniform(0.7, 1.15))
                points = [(e0, one[4]), (e1, two[4]), (m1, bright * k), (m0, dim * k)]
                if np.linalg.norm(e1 - m1) < 0.02:
                    points.pop(1)
                ids = [geo.vert(p, min(1.0, g)) for p, g in points]
                a, b, c = (geo.v[j] for j in ids[:3])
                if np.dot(np.cross(b - a, c - a), side * s) > 0:
                    ids = ids[::-1]
                geo.face(ids, code, isle, float(rng.uniform(0.5, 1.0)), decal=0.0)


def spear(geo, base, tip, radius, rng, sides=6, glow=0.95, root=0.12, taper=0.74, point=0.34, clear=0.55, flat=1.0):
    """Crystal of clear ice: a prism with a skew point, dark at the foot and bright at the tip.
    `flat` below 1 presses it, so that it looks like a splinter."""
    base, tip = vec(*base), vec(*tip)
    axis = tip - base
    length = float(np.linalg.norm(axis))
    axis = axis / length
    side = unit(np.cross(axis, (0, 1, 0) if abs(axis[1]) < 0.9 else (1, 0, 0)))
    other = np.cross(axis, side)
    t = rng.uniform(0, 6) + (np.arange(sides) + rng.uniform(-0.2, 0.2, sides)) * 2 * math.pi / sides
    around = np.cos(t)[:, None] * side + np.sin(t)[:, None] * other * flat
    r = radius * rng.uniform(0.84, 1.14, sides)[:, None]
    neck = length * (1 - point) + rng.uniform(-0.5, 0.5, sides) * length * point * 0.5
    low = base + around * r * 0.86
    high = base + axis * neck[:, None] + around * r * taper
    isle = Geo.new_isle()
    Geo.painted.add(isle)

    def add(points, light, out):
        code = SHELL if rng.random() < clear else HORN
        k = float(rng.uniform(0.65, 1.1))
        ids = [geo.vert(p, min(1.0, g * k)) for p, g in zip(points, light)]
        a, b, c = (geo.v[i] for i in ids[:3])
        if np.dot(np.cross(b - a, c - a), out) > 0:
            ids = ids[::-1]
        geo.face(ids, code, isle, float(rng.uniform(0.35, 1.0)), decal=0.0)

    knee = root + (glow - root) * 0.55
    for i in range(sides):
        j = (i + 1) % sides
        out = around[i] + around[j]
        add([low[i], low[j], high[j], high[i]], [root, root, knee, knee], out)
        add([high[i], high[j], tip], [knee, knee, glow], out + axis)


# --- armour of the cold fleet: steel under rime ----------------------------------------------


class Skewed(Surface):
    """Flat surface with any two axes: a runs along `u`, b along `v`."""

    def __init__(self, origin, u, v, normal):
        self.o, self.u, self.v, self.n = origin, u, v, normal

    def points(self, a, b):
        return self.o + a[:, None] * self.u + b[:, None] * self.v

    def at(self, a, b):
        a, b = np.atleast_1d(np.asarray(a, float)), np.atleast_1d(np.asarray(b, float))
        return self.points(a, b), np.tile(self.n, (len(a), 1))


def fin(geo, foot, tip, chord, thick, rng, metal=0.42):
    """Spine of the back: a socket of two steel plates, and a blade of ice that grew out of it."""
    foot, tip = vec(*foot), vec(*tip)
    axis = tip - foot
    side = unit(np.cross(axis, (0, 0, -1)))
    aft = vec(0, 0, -1)
    sail(geo, foot + axis * 0.1, tip, chord * 0.92, thick, rng)
    lean = axis * metal
    outline = [(0, -chord * 0.62), (0, chord * 0.52), (0.55, chord * 0.40), (0.78, chord * 0.10), (1.0, -chord * 0.10), (0.62, -chord * 0.42)]
    for s in (1, -1):
        up = side * s
        face = Skewed(foot + up * thick * 0.30, lean, aft, up)
        plate(geo, face, outline, [(0, -thick * 0.5, 0), (0, thick * 0.24, 0.6), (0.18, thick * 0.36, 1)], SHELL, fill_code=SECONDARY, tone=float(rng.uniform(0.3, 0.7)))


def armour(geo, surface, rows, around, rng, skip=None, thick=0.55, rise=0.8, frost=0.55):
    """Scales of steel, laid like tiles. The rims are shell, which takes the light of the joints;
    the backs that look up are white with frost."""
    for i in range(len(rows) - 1):
        start, stop = rows[i], rows[i + 1]
        span = stop - start
        width = 1 / around
        for j in range(around):
            middle = width * (j + (0.5 if i % 2 == 0 else 0.0))
            if skip and skip(middle):
                continue
            low, high = middle - width * 0.485, middle + width * 0.485
            tip = 0.42 * span * float(rng.uniform(0.85, 1.15))
            a0, a1 = start - span * 0.2, stop + tip * 0.35
            outline = [(a0, low), (a0, high), (a1 - tip, high), (a1 - tip * 0.1, middle + width * 0.14), (a1 - tip * 0.1, middle - width * 0.14), (a1 - tip, low)]
            up = math.sin(middle * 2 * math.pi)
            white = rng.random() < frost * (0.5 + up)
            tall = rise * float(rng.uniform(0.8, 1.2))
            plate(geo, surface, outline, [(0, -thick * 1.5, 0), (0, thick * 0.65, 0.4), (thick * 0.5, thick, 0.6), (thick * 1.1, thick, 0)], SHELL,
                  fill_code=PRIMARY if white else SECONDARY, tone=float(np.clip(rng.normal(0.5, 0.2), 0, 1)),
                  lift=lambda a, _b, a0=a0, a1=a1, tall=tall: tall * np.clip((a - a0) / (a1 - a0), 0, 1))  # fmt: skip


def big_plate(geo, surface, outline, height, code, edge=SHELL, tone=0.5, step=None, inset=0.7, lift=None):
    plate(geo, surface, outline, [(0, -1.2, 0), (0, height * 0.55, 0.5), (0.3, height, 0.8), (0.3 + inset, height, 0)], edge, fill_code=code, tone=tone, db=step, da=5.5 if step else None,
          lift=lift)  # fmt: skip


def tooth(geo, root, tip, radius, rng, bend=(0, 0, 0)):
    """Fang: a steel socket and a spike of ice."""
    root, tip = vec(*root), vec(*tip)
    d = unit(tip - root)
    lathe(geo, [(-radius, radius * 1.1), (radius * 0.9, radius * 1.15), (radius * 1.3, radius * 0.9)], look(root, d, (0, 0, 1)), 7, SECONDARY, wear=[0, 1, 1], cap=(False, True))
    icicle(geo, root + d * radius, d + vec(*bend), float(np.linalg.norm(tip - root)) - radius, radius * 0.86, rng, 6, 0.95)


def rime(geo, surface, spots, rng, size=1.6, lift=0.4, glow=0.75):
    """Ice that has grown on armour: flat blocks half sunk into it."""
    for a, b in spots:
        m = surface.frame(a, b, lift + size * 0.12)
        s = size * float(rng.uniform(0.7, 1.4))
        block(geo, m @ rotate("y", rng.uniform(0, 360)) @ rotate("x", rng.uniform(-12, 12)), (s, s * float(rng.uniform(0.35, 0.6)), s * float(rng.uniform(0.8, 1.7))),
              rng, 5, 6, 0.07, glow=glow, low=vec(0, -1, 0))  # fmt: skip
