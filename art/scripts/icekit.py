"""Ice and frost, on top of shipkit and alienkit.

Ice here is hewn, not round: blocks are cut by planes, and every edge is broken and white with
frost. It looks deep because of light that is painted into the corners: on alien surfaces the
wear channel is baked light (see docs/models.md), so thin edges and tips glow as if the sun came
through them.

In models for close views (`finekit.on()`) the same functions build curved plates with bitten rims and
a crust of ice, blades with broken edges, fangs that bend and icicles that have dripped.
"""

import math

import bmesh
import finekit
import numpy as np
import shipkit
from finekit import ripple
from mathutils import Vector
from shipkit import (
    HIDDEN, HORN, MACHINERY, PRIMARY, SECONDARY, SHELL, SINEW, Geo, Surface, lathe, look, plate, rotate, unit, vec,
)  # fmt: skip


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
    if finekit.on():
        _drip(geo, base, direction, length, radius, rng, glow)
        return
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
    if finekit.on():
        _splinter(geo, foot, tip, chord, thick, levels, sweep, glow, root, jag)
        return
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
    if finekit.on():
        _sheathed(geo, foot, tip, chord, thick, rng, metal)
        return
    axis = tip - foot
    side = unit(np.cross(axis, (0, 0, -1)))
    aft = vec(0, 0, -1)
    sail(geo, foot + axis * 0.1, tip, chord * 0.92, thick, rng)
    lean = axis * metal
    outline = [(0, -chord * 0.62), (0, chord * 0.52), (0.55, chord * 0.40), (0.78, chord * 0.10), (1.0, -chord * 0.10), (0.62, -chord * 0.42)]
    for s in (1, -1):
        up = side * s
        face = Skewed(foot + up * thick * 0.30, lean, aft, up)
        plate(geo, face, outline, [(0, -thick * 0.5, 0), (0, thick * 0.24, 0.6), (0.18, thick * 0.36, 1)], SHELL, fill_code=SECONDARY,
              tone=float(rng.uniform(0.3, 0.7)))  # fmt: skip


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
            outline = [(a0, low), (a0, high), (a1 - tip, high), (a1 - tip * 0.1, middle + width * 0.14), (a1 - tip * 0.1, middle - width * 0.14),
                  (a1 - tip, low)]  # fmt: skip
            up = math.sin(middle * 2 * math.pi)
            white = rng.random() < frost * (0.5 + up)
            tall = rise * float(rng.uniform(0.8, 1.2))
            if finekit.on():
                tip_at = middle + width * float(finekit.DICE.uniform(-0.05, 0.05))
                outline = [(a0, low), (a0, high), (a1 - tip, high), (a1 - tip * 0.35, tip_at + width * 0.28), (a1, tip_at),
                      (a1 - tip * 0.35, tip_at - width * 0.28), (a1 - tip, low)]  # fmt: skip
                mail(geo, surface, outline, thick * 1.5, PRIMARY if white else SECONDARY, tone=float(np.clip(rng.normal(0.5, 0.2), 0, 1)),
                      plain=True, dome=thick * 0.40, step=1.7,
                     under=SINEW if i == len(rows) - 2 else HIDDEN, deep=0.5 if i >= len(rows) - 3 else 1.2,
                     crust=0.5 * thick if white and finekit.DICE.random() < 0.5 else 0,
                     lift=lambda a, _b, a0=a0, a1=a1, tall=tall: tall * np.clip((a - a0) / (a1 - a0), 0, 1))  # fmt: skip
                continue
            plate(geo, surface, outline, [(0, -thick * 1.5, 0), (0, thick * 0.65, 0.4), (thick * 0.5, thick, 0.6), (thick * 1.1, thick, 0)], SHELL,
                  fill_code=PRIMARY if white else SECONDARY, tone=float(np.clip(rng.normal(0.5, 0.2), 0, 1)),
                  lift=lambda a, _b, a0=a0, a1=a1, tall=tall: tall * np.clip((a - a0) / (a1 - a0), 0, 1))  # fmt: skip


def big_plate(geo, surface, outline, height, code, edge=SHELL, tone=0.5, step=None, inset=0.7, lift=None):
    if finekit.on():
        mail(geo, surface, outline, height * 1.15, code, tone=tone, lift=lift, crust=height * 0.45 if code == PRIMARY else 0)
        return
    plate(geo, surface, outline, [(0, -1.2, 0), (0, height * 0.55, 0.5), (0.3, height, 0.8), (0.3 + inset, height, 0)], edge, fill_code=code,
          tone=tone, db=step, da=5.5 if step else None,
          lift=lift)  # fmt: skip


def tooth(geo, root, tip, radius, rng, bend=(0, 0, 0)):
    """Fang: a steel socket and a spike of ice."""
    root, tip = vec(*root), vec(*tip)
    if finekit.on():
        fang(geo, root, tip, radius, vec(*bend))
        return
    d = unit(tip - root)
    lathe(geo, [(-radius, radius * 1.1), (radius * 0.9, radius * 1.15), (radius * 1.3, radius * 0.9)], look(root, d, (0, 0, 1)), 7, SECONDARY,
          wear=[0, 1, 1], cap=(False, True))  # fmt: skip
    icicle(geo, root + d * radius, d + vec(*bend), float(np.linalg.norm(tip - root)) - radius, radius * 0.86, rng, 6, 0.95)


def rime(geo, surface, spots, rng, size=1.6, lift=0.4, glow=0.75):
    """Ice that has grown on armour: flat blocks half sunk into it."""
    for a, b in spots:
        if finekit.on():
            druse(geo, surface.frame(a, b, lift), size, rng, glow)
            continue
        m = surface.frame(a, b, lift + size * 0.12)
        s = size * float(rng.uniform(0.7, 1.4))
        block(geo, m @ rotate("y", rng.uniform(0, 360)) @ rotate("x", rng.uniform(-12, 12)),
              (s, s * float(rng.uniform(0.35, 0.6)), s * float(rng.uniform(0.8, 1.7))),
              rng, 5, 6, 0.07, glow=glow, low=vec(0, -1, 0))  # fmt: skip


# --- for close views ------------------------------------------------------------------------

RIME = np.random.default_rng(23)  # the dice of crusts and icicles: changing them must not move the armour


def waves(count, low=2, high=7):
    """Smooth noise from 0 to 1 around a closed line."""
    t = np.arange(count) * 2 * math.pi / count
    out = sum(np.sin(t * k + finekit.DICE.uniform(0, 7)) / math.sqrt(k) for k in range(low, high + 1))
    return np.clip(0.5 + out / 3.4, 0, 1)


def outline_of(points, count, times=2, share=0.22):
    """Closed outline with its corners cut, as `count` points at equal distances."""
    for _ in range(times):
        after = np.roll(points, -1, 0)
        points = np.stack([points + (after - points) * share, after - (after - points) * share], 1).reshape(-1, points.shape[1])
    ring = np.concatenate([points, points[:1]])
    along = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(ring, axis=0), axis=1))])
    at = np.linspace(0, along[-1], count, endpoint=False)
    return np.stack([np.interp(at, along, ring[:, k]) for k in range(ring.shape[1])], -1)


def mail(geo, surface, outline, height, code=PRIMARY, rim=SECONDARY, tone=0.5, lift=None, bite=0.3, step=1.4, dome=0.22, keel=0.0, lip=None,
      groove=MACHINERY,
         deep=1.2, crust=0.0, plain=False, under=HIDDEN):  # fmt: skip
    """Armour that frost has worked on for ages: a curved plate with a rim of dark steel, a groove, and
    a domed face in it. The outline is worn and chipped, and `crust` (metres) lets ice grow over the
    lower part of its rim. `keel` raises a ridge down the middle. `plain` is for plates by the dozen,
    `under` the surface below for those that stick out over an edge."""
    dice = finekit.DICE
    corners = np.array(outline, float)
    middle, e = corners.mean(0)[None, :], 1e-3
    scale = np.array([np.linalg.norm(surface.points(middle[:, 0] + d * e, middle[:, 1] + k * e) - surface.points(middle[:, 0] - d * e,
          middle[:, 1] - k * e)) / (2 * e) for d, k in ((1, 0), (0, 1))])  # fmt: skip
    flat = corners * scale
    around = float(np.linalg.norm(flat - np.roll(flat, 1, 0), axis=1).sum())
    count = int(np.clip(around / step, 12 if plain else 14, 18 if plain else 60))
    flat = outline_of(flat, count, times=1, share=0.13)
    centre = flat.mean(0)
    axes = np.linalg.svd(flat - centre, full_matrices=False)[2]
    long, wide = np.abs((flat - centre) @ axes.T).max(0)
    spare = max(long - wide, 0) * 0.92
    way = centre + np.clip((flat - centre) @ axes[0], -spare, spare)[:, None] * axes[0] - flat
    reach = np.linalg.norm(way, axis=1)
    way = way / np.maximum(reach, 1e-9)[:, None]
    worn = bite * waves(count) ** 2
    if not plain:
        for _ in range(int(dice.integers(1, 4))):  # a piece has broken out of the edge
            worn[(dice.integers(count) + np.arange(dice.integers(1, 3))) % count] += bite * dice.uniform(0.9, 2.2)
    worn = np.minimum(worn, reach * 0.25)
    flat, reach = flat + way * worn[:, None], reach - worn
    h = height
    lip = float(np.clip(wide * 0.09, h * 0.2, h * 0.6)) if lip is None else lip
    if plain:
        rows = [(h * 0.2, -deep, 0, rim), (0, h * 0.55, 0.7, rim), (h * 0.22, h * 0.95, 1, rim), (h * 0.22 + lip, h, 0.4, groove),
              (h * 0.36 + lip, h * 0.7, 0, code), (h * 0.62 + lip, h * 1.1, 1, code)]  # fmt: skip
    else:
        rows = [(h * 0.25, -deep, 0, rim), (0, h * 0.08, 0.2, rim), (0, h * 0.66, 0.8, rim), (h * 0.18, h * 0.93, 1, rim),
              (h * 0.2 + lip, h, 0.5, rim), (h * 0.30 + lip, h * 0.62, 0, groove),
                (h * 0.52 + lip, h * 0.60, 0, code), (h * 0.60 + lip, h * 1.0, 0.8, code), (h * 0.78 + lip, h * 1.14, 1, code)]  # fmt: skip
    k = min(1.0, 0.62 * float(np.percentile(reach, 20)) / rows[-1][0])
    last = rows[-1][0] * k
    rows = [(inset * k + 0 * reach, high, wear, band) for inset, high, wear, band in rows]
    top = rows[-1][1]
    for f in (0.40, 0.80) if plain else (0.28, 0.58, 0.86):
        rows.append((last + (reach - last) * f, top + dome * (1 - (1 - f) ** 2), 0, code))
    isle, shift = Geo.new_isle(), dice.uniform(-8, 8, 2)
    loops, charts, places = [], [], []
    for i, (inset, high, wear, _) in enumerate(rows):
        q = flat + way * inset[:, None]
        a, b = q[:, 0] / scale[0], q[:, 1] / scale[1]
        p, n = surface.at(a, b)
        rise = 0 if lift is None or i == 0 else lift(a, b)
        if keel and i >= len(rows) - 3:
            rise = rise + keel * np.exp(-(((q - centre) @ axes[1]) / (wide * 0.22)) ** 2) * min(1, 0.5 + 0.5 * (i - len(rows) + 3))
        places.append((p + n * (high + rise)[:, None] if np.ndim(rise) else p + n * (high + rise), n))
        loops.append(geo.verts(places[-1][0], wear))
        charts.append(q - centre + shift)
    top_at = len(rows) - (2 if plain else 3)
    for i, (one, two) in enumerate(zip(loops, loops[1:])):
        for x in range(count):
            y = (x + 1) % count
            uv = (tuple(charts[i][x]), tuple(charts[i][y]), tuple(charts[i + 1][y]), tuple(charts[i + 1][x])) if i >= 3 else None
            geo.face((one[x], one[y], two[y], two[x]), rows[i][3], isle, tone, uv=uv, calm=i == top_at - 1)
    geo.face(loops[0], under, isle)
    geo.face(loops[-1], code, isle, tone, uv=tuple(tuple(c) for c in charts[-1]))
    if not crust:
        return
    out = unit(places[2][0] - places[-1][0])
    low = -out[:, 1] - 0.35 * out[:, 2] + 0.35 * waves(count)  # ice grows where water would run to
    run = max(int(count * dice.uniform(0.28, 0.5)), 4)
    first = int(np.argmax(low)) - run // 2
    for _ in range(3):  # it fills the chips in the edge and knows no corners
        flat, way = ((np.roll(v, 1, 0) + 2 * v + np.roll(v, -1, 0)) / 4 for v in (flat, way))
    kept = (1, 2, 3, 5) if plain else (2, 3, 4, 7, 8)  # and it fills the groove
    insets, highs = [float(rows[i][0][0]) for i in kept], [rows[max(i, kept[1])][1] for i in kept]

    def place(t, d):
        """Points on the plate, t along the crust and d metres in from the edge."""
        ring = np.arange(-2, run + 2)
        q, w = (through(ring, v[(first + ring) % count], t * (run - 1)) for v in (flat, way))
        q = q + w * d[:, None]
        a, b = q[:, 0] / scale[0], q[:, 1] / scale[1]
        p, n = surface.at(a, b)
        return p + n * (np.interp(d, insets, highs) + dome * 0.6 * (d > last) + (0 if lift is None else lift(a, b)))[:, None], n

    glaze(geo, place, crust, reach.min() * 0.8, drips=0.0 if plain else 0.38, plain=plain)


def glaze(geo, place, radius, limit, drips=0.0, glow=0.9, plain=False):
    """Rime that has grown over an edge and half melted: lobes that run out thin on the plate, a thick
    rolled lip that sags over the edge, icicles that flow out of it, beads of ice before it.

    `place(t, d)` gives points and normals of what it grows on: t runs 0..1 along the edge, d is the
    distance in metres from it, `limit` at the most. `drips` is the share of the lip with icicles."""
    small = plain or radius < 0.42
    t = np.linspace(0, 1, 60)
    way = np.linalg.norm(np.diff(place(t, 0 * t)[0], axis=0), axis=1)
    length = float(way.sum())
    count = int(np.clip(length / (radius * (1.0 if small else 0.45)), 8, 16 if small else 60))
    t = np.linspace(0, 1, count)

    def swell(wave, phase=None, across=0.0):
        """Smooth noise from 0 to 1 whose hills are about `wave` times `radius` long. The same `phase`
        with another `across` gives the neighbouring line of the same hills."""
        x = t * length / (radius * wave) * 2 * math.pi
        phase = RIME.uniform(0, 7, 3) if phase is None else phase
        return np.clip(0.5 + sum(np.sin(x * k + f + across * (3.1 - 2.4 * k)) / k for k, f in zip((0.55, 0.9, 1.4), phase)) / 4.2, 0, 1)

    ends = np.maximum(np.sin(math.pi * t), 0) ** 0.5
    wide = limit * np.tanh(radius * (0.7 + 3.2 * swell(8) ** 1.5) / limit) * ends + 0.02
    thick = radius * (0.55 + 0.65 * swell(6)) * ends**0.8 + 0.01
    lip = radius * (0.40 + 0.40 * swell(5)) * ends + 0.01
    hangs = []
    for x in np.arange(0.18, 0.84, radius * 1.5 / max(length, 0.1)):
        if RIME.random() < drips:
            x = float(np.clip(x + RIME.uniform(-0.3, 0.3) * radius / length, 0.16, 0.84))
            hangs.append((x, float(RIME.uniform(0.6, 1.0))))
            bump = np.exp(-(((t - x) * length / (radius * 0.75)) ** 2))  # it is thickest where it drips
            lip, thick = lip + radius * 0.22 * bump, thick + radius * 0.12 * bump
    edge, up = place(t, 0 * t)
    off = edge - place(t, 0 * t + radius * 0.5)[0]
    off = unit(off - up * np.sum(off * up, 1, keepdims=True))
    sag = np.clip(-0.35 * off[:, 1] + 0.75, 0, 1) * radius * (0.10 + 0.30 * swell(6)) * ends

    rows, light, hills, clouds = [], [], RIME.uniform(0, 7, 3), RIME.uniform(0, 7, 3)
    for f in (0, 0.30, 0.72) if small else (0, 0.09, 0.27, 0.52, 0.80):  # over the plate
        p, n = place(t, wide * (1 - f))
        lumps = 1 + 1.1 * (swell(4.5, hills, f) - 0.45) * math.sin(math.pi * f)
        rows.append(p + n * (thick * math.sin(f * math.pi / 2) ** 0.85 * lumps - (0.03 if f == 0 else 0))[:, None])
        light.append(0.78 - 0.48 * math.sin(f * math.pi / 2) ** 0.5 + 0.26 * (swell(5, clouds, 1.6 * f) - 0.5))
    roll = ((0.15, 1.0, 0), (0.85, 0.45, 0.6), (0.80, -0.50, 1), (0, -0.85, 0.7)) if small else (
        (0.05, 1.02, 0), (0.70, 0.74, 0.3), (1.0, 0.02, 0.9), (0.72, -0.72, 1), (0.0, -0.95, 0.5))  # fmt: skip
    for x, y, low in roll:  # and round the edge
        rows.append(edge + off * (x * lip)[:, None] + up * (y * thick)[:, None] - vec(0, 1, 0.1) * (low * sag)[:, None])
        light.append(0.32 + 0.60 * low + 0.24 * (swell(5, clouds, 1.6 + low) - 0.5))
    isle = Geo.new_isle()
    Geo.painted.add(isle)
    grid = []
    for row, level in zip(rows, light):
        start = len(geo.v)
        grid.append(geo.verts(row))
        geo.wear[start:] = list(np.clip(glow * level, 0.05, 1))
    across = np.cumsum([0, *(np.linalg.norm(two - one, axis=1).mean() for one, two in zip(rows, rows[1:]))]) + RIME.uniform(-8, 8)
    along = np.append(t, 1) * length + RIME.uniform(-8, 8)
    for i, (one, two) in enumerate(zip(grid, grid[1:])):
        geo.strip(one, two, HORN, isle, 0.95, closed=False, uv=((across[i], along), (across[i + 1], along)))
    geo.strip(grid[-1], grid[0], HIDDEN, isle, closed=False)  # what lies on the plate
    for end in (0, -1):
        geo.face([row[end] for row in grid], HIDDEN, isle)

    way = unit(np.gradient(edge, axis=0))
    for x, size in hangs:
        i = int(round(x * (count - 1)))
        if abs(way[i][1]) > 0.75 or off[i][1] > 0.4:  # no icicle hangs from a wall, or from what looks up
            continue
        base = rows[-3][i] * 0.5 + rows[-2][i] * 0.5 + vec(0, thick[i] * 0.30, 0)
        _drip(geo, base, (0.0, -1.0, -0.12), radius * size * RIME.uniform(2.0, 6.5), radius * size * RIME.uniform(0.26, 0.40), RIME, glow,
              foot=0.55 * min(lip[i], thick[i]), along=way[i], root=0.66)  # fmt: skip
    if plain:
        return
    for _ in range(int(RIME.integers(0, 2 if small else 4))):  # drops that froze on their way over the plate
        x = np.array([RIME.uniform(0.12, 0.88)])
        r = radius * RIME.uniform(0.12, 0.30)
        p, n = (v[0] for v in place(x, np.interp(x, t, wide) + radius * RIME.uniform(0.15, 0.9)))
        bead = [(-0.05, 1.0), (0.26, 0.86), (0.46, 0.44), (0.52, 0.0)]
        start = len(geo.v)
        drop = lathe(geo, [(h * r, w * r) for h, w in bead], look(p, n, (0.2, 0.3, 1)), 10, HORN, cap=(False, False),
                squash=(1, float(RIME.uniform(1.1, 2.0))), tone=0.95)
        Geo.painted.add(drop)
        geo.wear[start:] = list(np.repeat(glow * np.array([0.75, 0.5, 0.35, 0.3]), 10))


def _drip(geo, base, direction, length, radius, rng, glow, foot=None, along=None, root=0.25):
    """Icicle for close views: it flows out of what it hangs from in a round fillet of `foot` metres
    (longer in the direction `along`), swells where water froze on its way, and ends in a bright tip.
    `root` is the light at its foot."""
    base, direction = vec(*base), unit(vec(*direction))
    if along is None:
        side = unit(np.cross(direction, (0.3, 1, 0.2) if abs(direction[1]) < 0.9 else (1, 0.2, 0)))
    else:
        side = unit(along - direction * np.dot(along, direction))
    other = np.cross(direction, side)
    big = radius > max(0.3, shipkit.FINE * 5)
    sides, foot = 9 if big else 7, radius * 0.6 if foot is None else foot
    base = base - direction * foot * (0.7 if along is None else 0)
    bent = np.array([0, 0.45, 0.95]) if big or along is not None else np.array([0, 0.8])
    k = np.concatenate([foot * (1 - np.cos(bent)) / length, np.array([0.18, 0.34, 0.52, 0.70, 0.86, 1]) if big else np.array([0.3, 0.55, 0.8, 1])])
    k = np.maximum.accumulate(k)
    flare = np.concatenate([foot * (1 - np.sin(bent)), np.zeros(len(k) - len(bent))])
    turn = np.arange(sides) * 2 * math.pi / sides + (rng.uniform(0, 1) if along is None else 0)
    bend = (side * rng.uniform(-1, 1) + other * rng.uniform(-1, 1)) * length * 0.05
    size = radius * np.maximum((1 - k) ** 0.75 * (1 + 0.30 * (ripple(len(k), 3, int(RIME.integers(1 << 30))) - 0.5)), 0.03)
    isle = Geo.new_isle()
    Geo.painted.add(isle)
    rings = []
    for x, r, more in zip(k, size, flare):
        lump = 1 + 0.07 * np.sin(turn * 3 + x * 9)
        u, v = r * lump + more * (1.0 if along is None else 1.7), r * lump + more * (1.0 if along is None else 0.55)
        start = len(geo.v)
        rings.append(geo.verts(base + direction * length * x + bend * x * x + (np.cos(turn) * u)[:, None] * side + (np.sin(turn) * v)[:, None] * other))
        geo.wear[start:] = list(np.clip(glow * (root + (1 - root) * x**1.2) * RIME.uniform(0.88, 1.08, sides), 0, 1))
    for one, two in zip(rings, rings[1:]):
        geo.strip(one, two, HORN, isle, 0.9)
    geo.face(rings[0], HIDDEN, isle)
    geo.face(rings[-1], HORN, isle)


def fang(geo, root, tip, radius, bend=(0, 0, 0), gum=True):
    """Fang of ice that bends like the tooth of a snake: keeled in front and behind, grooved at the
    foot, clouded inside. It stands in a gum of sinew within a steel socket."""
    dice = finekit.DICE
    d = unit(tip - root)
    long = float(np.linalg.norm(tip - root))
    side = unit(np.cross(d, (1, 0, 0) if abs(d[0]) < 0.8 else (0, 0, 1)))
    side = unit(np.cross(side, d)) if abs(side[2]) < 0.5 else side
    big = radius > 0.62
    k = np.concatenate([[0, 0.05], np.linspace(0.12, 0.92, 9 if big else 6), [0.97, 1]])
    curve = side * long * 0.10 * (1 if side[2] > 0 else -1) + vec(*bend) * long * 0.5
    path = root + d * (radius * 0.4 + (long - radius * 0.4) * k)[:, None] + curve * (4 * k * (1 - k) * 0.8)[:, None]
    size = radius * np.maximum((1 - k**1.35) ** 0.85 * (0.96 - 0.1 * np.exp(-((k / 0.08) ** 2))), 0.025)
    way = unit(np.gradient(path, axis=0))
    sides = 14 if big else 10
    turn = np.arange(sides) * 2 * math.pi / sides
    cloud = finekit.DICE.uniform(0.75, 1.1, sides)
    isle = Geo.new_isle()
    Geo.painted.add(isle)
    rings = []
    for x, p, w, r in zip(k, path, way, size):
        u = unit(side - w * np.dot(side, w))
        v = np.cross(w, u)
        blade = 1 + 0.16 * np.cos(2 * turn) + 0.05 * np.cos(7 * turn) * (1 - x) ** 2
        start = len(geo.v)
        rings.append(geo.verts(p + r * ((np.cos(turn) * blade)[:, None] * u + (np.sin(turn) * blade * 0.92)[:, None] * v)))
        geo.wear[start:] = list(np.clip((0.12 + 0.86 * x**1.5) * cloud * (0.8 + 0.3 * np.abs(np.cos(turn)) ** 3), 0, 1))
    for one, two in zip(rings, rings[1:]):
        geo.strip(one, two, HORN, isle, 0.9)
    geo.face(rings[0], HIDDEN, isle)
    geo.face(rings[-1], HORN, isle)
    m = look(root, d, (0, 0, 1) if abs(d[2]) < 0.9 else (0, 1, 0))
    if gum:
        start = len(geo.v)
        r = radius
        lathe(geo, [(-r * 0.9, r * 1.5), (-r * 0.1, r * 1.72), (r * 0.45, r * 1.55), (r * 0.85, r * 1.2), (r * 1.0, r * 0.98), (r * 0.55, r * 0.86)],
              m, 16 if big else 11, SINEW, cap=(False, False), tone=0.5)  # fmt: skip
        swell = finekit.DICE.uniform(0, 7)
        for i in range(start, len(geo.v)):  # folds that rise and fall around the tooth
            local = m[:3, :3].T @ (geo.v[i] - root)
            t = math.atan2(local[1], local[0])
            lump = 0.10 * math.sin(5 * t + swell) + 0.06 * math.sin(3 * t + 2 * swell)
            geo.v[i] = geo.v[i] + m[:3, :3] @ vec(local[0] * lump, local[1] * lump, r * lump * 1.6)
    if not big:
        return
    lathe(geo, [(-radius * 1.4, radius * 1.65), (-radius * 0.35, radius * 2.0), (-radius * 0.1, radius * 1.98), (0, radius * 1.86),
          (-radius * 0.05, radius * 1.6)], m, 16, SECONDARY,
          wear=[0, 0.6, 1, 1, 0], cap=(False, False), tone=float(dice.uniform(0.3, 0.7)))  # fmt: skip


def _splinter(geo, foot, tip, chord, thick, levels, sweep, glow, root, jag):
    """Blade of ice for close views. Its faces are flat and many, the back edge has broken off in
    steps, and a thin bevel along both edges carries the light."""
    dice = finekit.DICE
    foot, tip, sweep = vec(*foot), vec(*tip), unit(vec(*sweep))
    axis = tip - foot
    side = unit(np.cross(axis, sweep))
    rows = int(np.clip(levels * 2 + 2, 6, 13 if np.linalg.norm(axis) > 18 else 8))
    k = np.linspace(0, 1, rows + 1)
    k[1:-1] += dice.uniform(-0.28, 0.28, rows - 1) / rows
    whole = chord * (1 - k) ** 0.8
    shift = chord * 0.18 * np.sin(math.pi * k)
    front = shift - whole / 2 * (1 + dice.uniform(-0.05, 0.05, rows + 1))
    back = shift + whole / 2
    hold = 0.0
    for i in range(1, rows):  # a step in the edge, then it grows out again
        hold = dice.uniform(0.6, 1.5) * jag * 1.6 if dice.random() < 0.45 else hold * 0.45
        back[i] -= whole[i] * hold
    fat = thick / 2 * (1 - k) ** 0.7 * (1 + dice.uniform(-0.12, 0.12, rows + 1))
    light = root + (glow - root) * k**1.4
    across = np.array([0.0, 0.08, 0.34, 0.52, 0.74, 0.92, 1.0])
    high = np.array([0.0, 0.36, 0.82, 1.0, 0.70, 0.32, 0.0])
    bright = np.array([1.0, 0.80, 0.50, 0.78, 0.46, 0.80, 1.0])
    isle = Geo.new_isle()
    Geo.painted.add(isle)
    lines = front[:, None] + (back - front)[:, None] * across
    lines[1:-1, 2:5] += whole[1:-1, None] * dice.uniform(-0.06, 0.06, (rows - 1, 3))
    middle = foot + axis * k[:, None]
    for s in (1, -1):
        up = fat[:, None] * high * (1 + dice.uniform(-0.16, 0.16, (rows + 1, 7)) * (high > 0))
        grid = middle[:, None] + sweep * lines[..., None] + side * s * up[..., None]
        clear = dice.uniform(0.82, 1.12, 6)  # one long face down the blade is clouded, the next one clear
        for i in range(rows):
            crack = float(dice.uniform(0.90, 1.08))
            for j in range(6):
                points = [grid[i, j], grid[i + 1, j], grid[i + 1, j + 1], grid[i, j + 1]]
                level = [light[i] * bright[j], light[i + 1] * bright[j], light[i + 1] * bright[j + 1], light[i] * bright[j + 1]]
                ids = [geo.vert(p, float(np.clip(g * clear[j] * crack, 0, 1))) for p, g in zip(points, level)]
                a, b, c = (geo.v[x] for x in (ids[0], ids[1] if i < rows - 1 else ids[2], ids[3]))
                if np.dot(np.cross(b - a, c - a), side * s) > 0:  # see shipkit.decal
                    ids = ids[::-1]
                geo.face(ids, HORN, isle, float(np.clip(0.95 * clear[j], 0, 1)), decal=0.0)


def _sheathed(geo, foot, tip, chord, thick, rng, metal):
    """Spine for close views: layers of steel fold around the foot of the blade, and small crystals
    have grown out of the gap."""
    dice = finekit.DICE
    axis = tip - foot
    long = float(np.linalg.norm(axis))
    aft = vec(0, 0, -1)
    _splinter(geo, foot + axis * 0.1, tip, chord * 0.92, thick, 5, (0, 0, -1), 1.0, 0.22, 0.16)
    sheath = Cuff(foot, axis * metal * 1.25, aft, [(0, thick * 0.95, chord * 0.58), (0.3, thick * 0.80, chord * 0.46),
          (0.65, thick * 0.58, chord * 0.31), (1, thick * 0.36, chord * 0.17)])  # fmt: skip
    for s in (0.0, 0.5):
        for a0, a1, b0, b1, code in ((0.0, 0.66, -0.225, 0.215, SECONDARY),
              (0.36, 0.99, -0.19, 0.15, PRIMARY if dice.random() < 0.35 else SECONDARY))[: 1 if long < 16 else 2]:
            if s:
                b0, b1 = -b1, -b0
            middle = (b0 + b1) / 2
            outline = [(a0, s + b0), (a0, s + b1), (a1 - 0.40, s + b1), (a1 - 0.12, s + middle + 0.07), (a1, s + middle + 0.02),
                  (a1, s + middle - 0.02), (a1 - 0.12, s + middle - 0.07), (a1 - 0.40, s + b0)]  # fmt: skip
            mail(geo, sheath, outline, thick * 0.26, code, tone=float(dice.uniform(0.3, 0.7)), plain=long < 32, dome=thick * 0.10, bite=thick * 0.10,
                  deep=thick * 0.5, step=max(0.8, chord * 0.12),
                 crust=thick * 0.14 if a0 else 0, lift=lambda a, _b, k=0.22 if a0 else 0.10: thick * k * a)  # fmt: skip
    for _ in range(3 if long < 14 else 5):
        x = float(dice.uniform(0.2, 0.95)) * metal
        s = 1 if dice.random() < 0.5 else -1
        side = unit(np.cross(axis, aft)) * s
        p = foot + axis * x + aft * chord * float(dice.uniform(-0.35, 0.35)) + side * thick * 0.35
        way = unit(axis / long + side * float(dice.uniform(0.3, 0.9)) + aft * float(dice.uniform(-0.3, 0.5)))
        spear(geo, p, p + way * long * float(dice.uniform(0.10, 0.22)), thick * float(dice.uniform(0.13, 0.26)), dice, sides=6, glow=0.8)


class Cuff(Surface):
    """Sheath around the foot of a blade: a runs 0..1 along `axis`, b around it. Its sections lie along
    `aft`, whatever the lean of the blade, so that it ends flush with the hull it stands on.
    `stations` lists (a, half thickness, half chord)."""

    def __init__(self, foot, axis, aft, stations):
        self.foot, self.axis, self.aft = foot, axis, aft
        self.side = unit(np.cross(axis, aft))
        self.curve = shipkit.Curve([x[0] for x in stations], np.array([x[1:] for x in stations], float))

    def points(self, a, b):
        size, t = self.curve(np.clip(a, 0, 1)), b * 2 * math.pi
        along = np.sign(np.sin(t)) * np.abs(np.sin(t)) ** 1.15
        return self.foot + a[:, None] * self.axis + (along * size[:, 1])[:, None] * self.aft + (np.cos(t) * size[:, 0])[:, None] * self.side

    def at(self, a, b):
        a, b = np.atleast_1d(np.asarray(a, float)), np.atleast_1d(np.asarray(b, float))
        p, n = super().at(a, b)
        out = np.cos(b * 2 * math.pi)[:, None] * self.side + np.sin(b * 2 * math.pi)[:, None] * self.aft
        return p, n * np.where(np.sum(n * out, -1, keepdims=True) < 0, -1, 1)


def druse(geo, m, size, rng, glow=0.8):
    """Ice that has grown on armour: a cracked lump, crystals that lean out of it, crumbs around it."""
    dice = finekit.DICE
    place = lambda x, y, z: (m @ np.array([x, y, z, 1.0]))[:3]  # noqa: E731
    long, small = size * float(rng.uniform(0.8, 1.3)), size < 0.9
    block(geo, m @ rotate("y", rng.uniform(0, 360)) @ rotate("x", rng.uniform(-10, 10)), (size, size * 0.42, long), dice, 6 if small else 9,
          8 if small else 18, 0.05, glow=glow, deep=0.42, dark=0.25, low=vec(0, -1, 0))  # fmt: skip
    for _ in range(int(dice.integers(3, 6))):
        t = dice.uniform(0, 2 * math.pi)
        r = size * dice.uniform(0.35, 1.05)
        foot = place(math.cos(t) * r, -size * 0.15, math.sin(t) * r)
        top = place(math.cos(t) * r * 1.35, size * dice.uniform(0.5, 1.25), math.sin(t) * r * 1.35 - size * 0.3)
        spear(geo, foot, top, size * dice.uniform(0.14, 0.28), dice, sides=6, glow=glow, root=0.25, clear=0.3)
    for _ in range(0 if small else int(dice.integers(3, 6))):
        t, r, s = dice.uniform(0, 2 * math.pi), size * dice.uniform(1.0, 1.7), size * dice.uniform(0.12, 0.26)
        block(geo, matrix_at(m, math.cos(t) * r, 0.0, math.sin(t) * r) @ rotate("y", dice.uniform(0, 360)), (s, s * 0.6, s * 1.3), dice, 4, 4, 0.02,
              glow=glow, deep=0.4, dark=0.2,
              low=vec(0, -1, 0))  # fmt: skip


def matrix_at(m, x, y, z):
    out = m.copy()
    out[:3, 3] = (m @ np.array([x, y, z, 1.0]))[:3]
    return out


def cord(geo, points, thick, code=SINEW, tone=0.5, waist=0.45, sides=8, steps=None, frost=0.0):
    """Sinew between two bones: broad where it holds on, thin in the middle, its line a curve through
    the points. `frost` is the share of its length from which icicles hang."""
    points = np.array(points, float)
    along = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(points, axis=0), axis=1))])
    count = steps or int(np.clip(along[-1] / (thick * 2.8), 7, 22))
    sides = max(sides, 11) if thick > 0.42 else sides
    t = np.linspace(0, 1, count)
    path = through(along / along[-1], points, t)
    size = thick * (waist + (1 - waist) * np.abs(2 * t - 1) ** 2.4) * (0.9 + 0.2 * ripple(count, 3))
    way = unit(np.gradient(path, axis=0))
    side = unit(np.cross(way[0], (0, 1, 0) if abs(way[0][1]) < 0.9 else (1, 0, 0)))
    turn = np.arange(sides) * 2 * math.pi / sides
    isle, rings = Geo.new_isle(), []
    for k, (p, d, r) in enumerate(zip(path, way, size)):
        side = unit(side - d * np.dot(side, d))
        strand = 1 + 0.10 * np.sin(3 * turn + k * 0.35)  # fibres that wind around each other
        rings.append(geo.verts(p + r * ((np.cos(turn) * strand)[:, None] * side + (np.sin(turn) * strand)[:, None] * np.cross(d, side))))
    charts = finekit.wrap(geo, rings)
    for k in range(count - 1):
        geo.strip(rings[k], rings[k + 1], code, isle, tone, uv=(charts[k], charts[k + 1]))
    geo.face(rings[0], HIDDEN, isle)
    geo.face(rings[-1], HIDDEN, isle)
    for k in range(1, count - 1):
        if finekit.DICE.random() < frost:
            _drip(geo, path[k] - (0, size[k] * 0.6, 0), (0, -1, -0.1), thick * finekit.DICE.uniform(1.5, 5), min(size[k] * 0.7, thick * 0.45),
                  finekit.DICE, 0.8)  # fmt: skip


def through(knots, values, at):
    """Catmull-Rom through the values at the knots."""
    slope = np.gradient(values, knots, axis=0)
    i = np.clip(np.searchsorted(knots, at, "right") - 1, 0, len(knots) - 2)
    h = (knots[i + 1] - knots[i])[:, None]
    f = (at - knots[i])[:, None] / h
    here = (2 * f**3 - 3 * f**2 + 1) * values[i] + (f**3 - 2 * f**2 + f) * h * slope[i]
    return here + (-2 * f**3 + 3 * f**2) * values[i + 1] + (f**3 - f**2) * h * slope[i + 1]


def folds(geo, section, m=None, sides=40, codes=None, code=SINEW, emit=None, wear=None, squash=(1, 1), lobes=((9, 0.03), (5, 0.03)), tone=0.45,
      drift=0.5):
    """Lathe of flesh: a gullet or a gum, whose rings are never quite round. `lobes` lists
    (count, depth) of the waves around it, which wander by `drift` from ring to ring."""
    start = len(geo.v)
    lathe(geo, section, None, sides, code, codes=codes, emit=emit, wear=wear, cap=(False, False), tone=tone)
    phase = [finekit.DICE.uniform(0, 7) for _ in lobes]
    m = np.eye(4) if m is None else m
    turn = np.arange(sides) * 2 * math.pi / sides
    for j in range(len(section)):
        swell = 1 + sum(depth * np.sin(n * turn + f + drift * j * math.sin(n + j * 0.7)) for (n, depth), f in zip(lobes, phase))
        for i in range(sides):
            x, y, z = geo.v[start + j * sides + i]
            geo.v[start + j * sides + i] = m[:3, :3] @ vec(x * swell[i] * squash[0], y * swell[i] * squash[1], z) + m[:3, 3]
