"""Fortress architecture: building blocks of the Citadel Line (chapter 9), on top of shipkit.

Everything there is cut from sheer black slabs. Flat faces, set back in steps, carry large plates;
every outer edge wears a forged bronze band, so that the outline is drawn in warm metal even
against the dark. Light stands only in narrow upright slits, like the loopholes of a castle, and
in rows of small lamps that say how large a wall is.

A `Body` is a solid between rings of points. Its faces give a plane and an outline, which
`armour`, `slit`, `tray` and `lamps` work on.
"""

import math

import numpy as np
from shipkit import (
    BARE, HIDDEN, LAMP, MACHINERY, PRIMARY, RUBBER, SECONDARY, STRIP, Geo, Plane, lathe, look, matrix, move, plate, prism, slab, unit,
    vec,
)  # fmt: skip
from stationkit import quad

BRONZE, BLACK = PRIMARY, SECONDARY
UP = vec(0, 1, 0)


def tone(rng, middle=0.5, spread=0.22):
    return float(np.clip(rng.normal(middle, spread), 0, 1))


# --- polygons in the (a, b) coordinates of a plane ------------------------------------------


def clip(polygon, axis, limit, side):
    """The part of a convex polygon where coordinate `axis` is below (side 1) or above (-1) the limit."""
    out = []
    for i, p in enumerate(polygon):
        q = polygon[(i + 1) % len(polygon)]
        dp, dq = (p[axis] - limit) * side, (q[axis] - limit) * side
        if dp <= 0:
            out.append(p)
        if dp * dq < 0:
            t = dp / (dp - dq)
            out.append((p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t))
    return out


def window(polygon, a0, a1, b0, b1):
    for axis, limit, side in ((0, a1, 1), (0, a0, -1), (1, b1, 1), (1, b0, -1)):
        polygon = clip(polygon, axis, limit, side)
        if len(polygon) < 3:
            return []
    # Corners that nearly coincide would give plates with crossed bevels.
    out = []
    low, high = bounds(polygon)
    least = 0.03 * float(np.min(high - low))
    for p in polygon:
        if all(math.hypot(p[0] - q[0], p[1] - q[1]) > least for q in out):
            out.append(p)
    return out if len(out) > 2 else []


def area(polygon):
    return abs(sum(p[0] * q[1] - q[0] * p[1] for p, q in zip(polygon, [*polygon[1:], polygon[0]]))) / 2


def bounds(polygon):
    p = np.array(polygon)
    return p.min(0), p.max(0)


def rect(a0, a1, b0, b1):
    return [(a0, b0), (a1, b0), (a1, b1), (a0, b1)]


# --- faces ----------------------------------------------------------------------------------


class Face(Plane):
    """Plane of a flat patch, with its outline. a runs up (or forward where the patch lies flat),
    b to the side."""

    def __init__(self, corners, outward, up=None):
        corners = [np.asarray(p, float) for p in corners]
        centre = sum(corners) / len(corners)
        n = np.zeros(3)
        for p, q in zip(corners, [*corners[1:], corners[0]]):
            n += np.cross(p - centre, q - centre)
        n = unit(n)
        n = n if np.dot(n, outward) > 0 else -n
        guide = np.asarray(up, float) if up is not None else UP if abs(n[1]) < 0.9 else vec(0, 0, 1)
        z = unit(guide - n * np.dot(guide, n))
        super().__init__(matrix(centre, np.cross(n, z), n, z))
        self.outline = [self.flat(p) for p in corners]
        self.normal = n

    def flat(self, p):
        d = np.asarray(p, float) - self.m[:3, 3]
        return (float(d @ self.m[:3, 2]), float(d @ self.m[:3, 0]))

    def spot(self, a, b, lift=0.0):
        """4 x 4 matrix at a place on it: x along b, y outwards, z along a."""
        return self.m @ move(b, lift, a)

    def shrunk(self, margin):
        """Its outline, moved inwards by some metres."""
        p = np.array(self.outline)
        e0, e1 = unit(p - np.roll(p, 1, 0)), unit(np.roll(p, -1, 0) - p)
        s0, s1 = np.stack([-e0[:, 1], e0[:, 0]], -1), np.stack([-e1[:, 1], e1[:, 0]], -1)
        if np.sum((p.mean(0) - p) * (s0 + s1)) < 0:
            s0, s1 = -s0, -s1
        miter = s0 + s1
        miter = miter / np.maximum(np.sum(miter * miter, -1, keepdims=True) / 2, 0.25)
        return [tuple(q) for q in p + miter * margin]


class Body:
    """Solid between rings of points that all have the same number of corners."""

    def __init__(self, rings, m=None):
        self.rings = [np.array(r, float) for r in rings]
        if m is not None:
            self.rings = [r @ m[:3, :3].T + m[:3, 3] for r in self.rings]
        self.count = len(self.rings[0])
        self.turn = m

    def corners(self, segment, side):
        one, two = self.rings[segment], self.rings[segment + 1]
        j = (side + 1) % self.count
        return [one[side], one[j], two[j], two[side]]

    def face(self, segment, side, up=None):
        c = self.corners(segment, side)
        middle = (self.rings[segment].mean(0) + self.rings[segment + 1].mean(0)) / 2
        return Face(c, sum(c) / 4 - middle, up)

    def end(self, top=True, up=None):
        ring, other = (self.rings[-1], self.rings[-2]) if top else (self.rings[0], self.rings[1])
        return Face(list(ring), ring.mean(0) - other.mean(0), up)

    def faces(self, segment, up=None):
        return [self.face(segment, k, up) for k in range(self.count)]

    def core(self, geo, inset=0.3, code=MACHINERY, tone=0.4, ends=(True, True)):
        """The dark solid under the plates."""
        isle = Geo.new_isle()
        loops = []
        for i, ring in enumerate(self.rings):
            c = ring.mean(0)
            size = np.linalg.norm(ring - c, axis=1).mean()
            axis = unit(self.rings[min(i + 1, len(self.rings) - 1)].mean(0) - self.rings[max(i - 1, 0)].mean(0))
            slide = axis * inset * (1 if i == 0 else -1 if i == len(self.rings) - 1 else 0)
            loops.append(geo.verts(c + (ring - c) * max(1 - inset * 1.2 / max(size, 1e-6), 0.05) + slide))
        for one, two in zip(loops, loops[1:]):
            geo.strip(one, two, code, isle, tone)
        geo.face(loops[0], code if ends[0] else HIDDEN, isle, tone)
        geo.face(loops[-1], code if ends[1] else HIDDEN, isle, tone)

    def band(self, geo, edges, width, high, code=BRONZE, rng=None, shade=0.55):
        """Forged bands over some of its edges. An edge is ("up", segment, side) for the one between
        side - 1 and side, or ("around", ring, side) for the one between the points of a ring."""
        for kind, i, k in edges:
            if kind == "up":
                p, q = self.rings[i][k], self.rings[i + 1][k]
                n1, n2 = self.face(i, (k - 1) % self.count).normal, self.face(i, k).normal
            else:
                p, q = self.rings[i][k], self.rings[i][(k + 1) % self.count]
                n1 = self.face(i - 1, k).normal if i > 0 else self.end(False).normal
                n2 = self.face(i, k).normal if i < len(self.rings) - 1 else self.end(True).normal
            edge(geo, p, q, n1, n2, width, high, code, shade if rng is None else tone(rng, shade, 0.15))

    def upright(self, segment=0):
        return [("up", segment, k) for k in range(self.count)]

    def hoop(self, ring):
        return [("around", ring, k) for k in range(self.count)]


def block(foot, roof, y0, y1, m=None):
    """Body that stands upright. `foot` and `roof` list (x, z) corners."""
    return Body([[(x, y0, z) for x, z in foot], [(x, y1, z) for x, z in roof]], m)


def tower(sections, m=None):
    """Body of several storeys: (y, [(x, z), ...]) from the foot to the roof."""
    return Body([[(x, y, z) for x, z in points] for y, points in sections], m)


def octagon(x, z, cut, cx=0.0, cz=0.0):
    """Corners of a rectangle with half sizes x and z and cut corners, as (x, z)."""
    return [(cx + px, cz + pz) for px, pz in ((x - cut, z), (x, z - cut), (x, -z + cut), (x - cut, -z), (-x + cut, -z), (-x, -z + cut), (-x, z - cut), (-x + cut, z))]


def ring_of(radius, sides, start=0.0, squash=1.0):
    return [(math.sin(t) * radius, math.cos(t) * radius * squash) for t in math.radians(start) + np.arange(sides) * 2 * math.pi / sides]


def edge(geo, p, q, n1, n2, width, high, code=BRONZE, shade=0.55, over=0.0, bevel=0.5):
    """Band of metal folded over the edge from p to q between two faces with normals n1 and n2."""
    p, q = np.asarray(p, float), np.asarray(q, float)
    d = q - p
    long = np.linalg.norm(d)
    if long < 1e-6 or np.dot(n1, n2) > 0.995:
        return
    d = d / long
    p, q = p - d * over, q + d * over
    # Directions along each face away from the edge
    w1, w2 = np.cross(d, n1), np.cross(d, n2)
    w1 = w1 if np.dot(w1, n2) < 0 else -w1
    w2 = w2 if np.dot(w2, n1) < 0 else -w2
    ridge = unit(n1 + n2)
    lift = high / max(np.dot(ridge, n1), 0.3)
    k = min(high * bevel * 2, width * 0.4)
    section = [
        (w1 * width - n1 * high * 1.6, 0.0), (w1 * width + n1 * high, 0.8),
        (ridge * lift + w1 * k, 0.8), (ridge * lift + w2 * k, 0.8),
        (w2 * width + n2 * high, 0.8), (w2 * width - n2 * high * 1.6, 0.0),
    ]  # fmt: skip
    isle = Geo.new_isle()
    loops = [[geo.vert(end + s, w) for s, w in section] for end in (p, q)]
    for i in range(len(section) - 1):
        geo.face((loops[0][i], loops[0][i + 1], loops[1][i + 1], loops[1][i]), code, isle, shade, calm=i in (1, 3))
    geo.face((loops[0][-1], loops[0][0], loops[1][0], loops[1][-1]), HIDDEN, isle)
    for loop in loops:
        geo.face(loop, code, isle, shade, calm=True)


# --- what faces carry -----------------------------------------------------------------------


def armour(geo, face, rng, cell, polygon=None, codes=((BLACK, 1.0),), height=(0.2, 0.45), bevel=0.1, gap=0.1, base=-0.4, jitter=0.14,
           merge=0.18, gone=0.0, skip=None, shade=0.5, spread=0.22, plain=False):  # fmt: skip
    """Plates in staggered rows over a flat outline. `cell` is their size along a and b, `gone` the
    share of openings that show the machinery, `skip(a, b)` keeps places free. `plain` plates have no
    bevel, for decks that are only seen at a flat angle: half the triangles."""
    polygon = polygon or face.outline
    (a_low, _), (a_high, _) = bounds(polygon)
    names, weights = [c for c, _ in codes], np.cumsum([w for _, w in codes])
    rows = max(1, round((a_high - a_low) / cell[0]))
    cuts = np.linspace(a_low, a_high, rows + 1)
    cuts[1:-1] += rng.uniform(-jitter, jitter, rows - 1) * cell[0]
    for i in range(rows):
        row = window(polygon, cuts[i], cuts[i + 1], -1e6, 1e6)
        if not row:
            continue
        (_, b_low), (_, b_high) = bounds(row)
        columns = max(1, round((b_high - b_low) / cell[1]))
        at = np.linspace(b_low, b_high, columns + 1)
        if columns > 1:
            at[1:-1] += rng.uniform(-jitter, jitter, columns - 1) * cell[1] + (0.25 if i % 2 else -0.25) * cell[1] * (columns > 2)
        j = 0
        while j < columns:
            wide = 2 if j + 1 < columns and rng.random() < merge else 1
            cell_shape = window(row, cuts[i], cuts[i + 1], at[j], at[j + wide])
            j += wide
            if not cell_shape or area(cell_shape) < 0.04 * cell[0] * cell[1]:
                continue
            middle = np.mean(cell_shape, 0)
            if rng.random() < gone or (skip and skip(*middle)):
                continue
            code = names[min(int(np.searchsorted(weights, rng.random() * weights[-1])), len(names) - 1)]
            h = float(rng.uniform(*height))
            rings = [(gap, base, 0.0), (gap, h, 0.8)] if plain else [(gap, base, 0.0), (gap, h - bevel, 0.75), (gap + bevel, h, 1.0)]
            plate(geo, face, cell_shape, rings, code, tone=tone(rng, shade, spread))


def tray(geo, face, polygon, high=0.4, frame=0.5, deep=0.8, code=BRONZE, floor=RUBBER, emit=0.0, base=-0.5, shade=0.55, inner=None):
    """Raised frame around a sunken floor: niches, hatches, loopholes. The floor may be a light."""
    b = max(high * 0.25, frame * 0.12)
    plate(geo, face, polygon, [(0, base, 0), (0, high - b, 0.6), (b, high, 0.8), (frame, high, 0.25), (frame + b * 0.5, high - deep, 0.0)], code,
          codes=[code, code, code, inner if inner is not None else code], fill_code=floor, emit=emit, tone=shade)  # fmt: skip


def slit(geo, face, a, b, long, wide, across=False, high=0.3, frame=0.35, over=0.0, emit=1.0, light=STRIP, code=BRONZE, taper=0.0, shade=0.5):
    """Upright loophole of light in a frame. `across` lays it flat, `taper` narrows its foot, `over` is
    the height of the plates around it: the light has to stand above them."""
    h, w = long / 2, wide / 2
    outline = [(-h, -w * (1 - taper)), (h, -w), (h, w), (-h, w * (1 - taper))]
    if across:
        outline = [(y, x) for x, y in outline]
    tray(geo, face, [(a + x, b + y) for x, y in _grown(outline, frame)], over + high, frame, high * 0.75, code, light, emit, shade=shade)


def _grown(outline, by):
    p = np.array(outline)
    c = p.mean(0)
    return [tuple(q) for q in p + np.sign(p - c) * by]


def lamps(geo, face, rng, spots, size=(0.5, 0.8), lit=0.7, emit=(0.25, 0.8), lift=0.1, code=LAMP):
    """Windows: single bright faces, some of them dark. `size` is their width and height."""
    for a, b in spots:
        if rng.random() < lit:
            quad(geo, face, a, b, size[0], size[1], code, float(rng.uniform(*emit)), lift)


def decks_of_lamps(geo, face, rng, rows, columns, size, lift, share=0.42, emit=(0.3, 0.9), patch=4.5, code=LAMP):
    """Windows of many storeys. They are lit in groups, as where people are at work, and whole
    stretches lie dark; an even scatter would look like stars. `patch` is the length of a group."""
    for a in rows:
        wave = rng.uniform(0, 2 * math.pi, 3)
        level = float(rng.uniform(0.6, 1.25)) * share
        for i, b in enumerate(columns):
            busy = 0.5 + 0.5 * (math.sin(i * 2 * math.pi / (patch * 2.3) + wave[0]) * 0.6 + math.sin(i * 2 * math.pi / (patch * 5.1) + wave[1]) * 0.5)
            if busy > 1 - level + float(rng.uniform(-0.12, 0.12)):
                quad(geo, face, a, b, size[0], size[1], code, float(rng.uniform(*emit)), lift)


def lump(geo, face, a, b, size, high, code=BLACK, bevel=None, shade=0.5, base=-0.2, cut=0.0):
    """Box on a face: `size` along a and b."""
    x, y = size[0] / 2, size[1] / 2
    outline = [(a - x, b - y), (a + x, b - y), (a + x, b + y), (a - x, b + y)]
    if cut:
        outline = [(a - x + cut, b - y), (a + x - cut, b - y), (a + x, b - y + cut), (a + x, b + y - cut), (a + x - cut, b + y), (a - x + cut, b + y), (a - x, b + y - cut), (a - x, b - y + cut)]
    bevel = min(size) * 0.08 if bevel is None else bevel
    plate(geo, face, outline, [(0, base, 0), (0, high - bevel, 0.8), (bevel, high, 1.0)], code, tone=shade)


def greebles(geo, face, rng, count, size, high, polygon=None, codes=(BLACK, BLACK, BRONZE, BARE), margin=0.0):
    """Machinery boxes strewn over a face, larger ones first."""
    polygon = polygon or face.outline
    low, top = bounds(polygon)
    placed = []
    for i in range(count):
        k = 1 - 0.65 * i / max(count, 1)
        s = (float(rng.uniform(*size)) * k, float(rng.uniform(*size)) * k)
        for _ in range(6):
            a, b = rng.uniform(low[0] + s[0] / 2 + margin, max(top[0] - s[0] / 2 - margin, low[0] + s[0] / 2 + margin + 1e-3)), rng.uniform(low[1] + s[1] / 2 + margin, max(top[1] - s[1] / 2 - margin, low[1] + s[1] / 2 + margin + 1e-3))
            if all(abs(a - p) > (s[0] + u) / 2 * 0.9 or abs(b - q) > (s[1] + v) / 2 * 0.9 for p, q, u, v in placed):
                break
        placed.append((a, b, *s))
        lump(geo, face, a, b, s, float(rng.uniform(*high)) * (0.5 + 0.5 * k), codes[int(rng.integers(len(codes)))], shade=tone(rng), cut=min(s) * 0.2 if rng.random() < 0.3 else 0)


def louvres(geo, face, polygon_box, count, thick, high, code=BARE, tilt=0.0, shade=0.45):
    """Parallel blades across a rectangle (a0, a1, b0, b1)."""
    a0, a1, b0, b1 = polygon_box
    for i in range(count):
        a = a0 + (a1 - a0) * (i + 0.5) / count
        m = face.spot(a, (b0 + b1) / 2, high * 0.5)
        if tilt:
            c, s = math.cos(math.radians(tilt)), math.sin(math.radians(tilt))
            r = np.eye(4)
            r[1, 1], r[1, 2], r[2, 1], r[2, 2] = c, -s, s, c
            m = m @ r
        slab(geo, (b1 - b0, high, thick), m, code, shade)


def duct(geo, points, radius, sides=8, code=BARE, collars=0, collar=BRONZE, shade=0.5, ends=False, least=0.0):
    """Pipe with sharp mitred bends. `collars` is the number of flanges on each straight
    that is longer than `least`."""
    points = [vec(*p) for p in points]
    isle = Geo.new_isle()
    rings = []
    d0 = unit(points[1] - points[0])
    side = unit(np.cross(d0, (0, 1, 0) if abs(d0[1]) < 0.9 else (1, 0, 0)))
    t = np.arange(sides) * 2 * math.pi / sides
    along, length = [0.0], 0.0
    for i, p in enumerate(points):
        before = unit(p - points[i - 1]) if i else d0
        after = unit(points[i + 1] - p) if i + 1 < len(points) else before
        other = np.cross(before, side)
        circle = np.cos(t)[:, None] * side * radius + np.sin(t)[:, None] * other * radius
        n = unit(before + after)
        # Slide each point along the pipe onto the plane that halves the bend.
        slide = -(circle @ n) / max(np.dot(before, n), 0.2)
        rings.append(geo.verts(p + circle + slide[:, None] * before, 0.0))
        if i + 1 < len(points):
            side = unit(side - after * np.dot(side, after)) if np.linalg.norm(side - after * np.dot(side, after)) > 0.2 else unit(np.cross(after, other))
            length += float(np.linalg.norm(points[i + 1] - p))
            along.append(length)
    around = np.arange(sides + 1) * 2 * math.pi / sides * radius
    for i in range(len(rings) - 1):
        geo.strip(rings[i], rings[i + 1], code, isle, shade, uv=((along[i], around), (along[i + 1], around)))
    for ring in (rings[0], rings[-1]):
        geo.face(ring, code if ends else HIDDEN, isle, shade)
    for p, q in zip(points, points[1:]):
        long = float(np.linalg.norm(q - p))
        for k in range(collars if long > least else 0):
            z = long * (k + 0.5) / collars
            w = radius * 0.35
            lathe(geo, [(z - w, radius * 0.95), (z - w, radius * 1.22), (z + w, radius * 1.22), (z + w, radius * 0.95)], look(p, q - p, (0.3, 0.9, 0.2)), sides, collar,
                  wear=[0, 1, 1, 0], cap=(False, False), tone=shade)  # fmt: skip


def fin(geo, outline, thick, m, code=BLACK, bevel=0.1, taper=0.0, shade=0.5):
    """Flat blade: a (z, x) outline in the plane of `m`, bevelled on both faces."""
    prism(geo, outline, thick, m, bevel, code, tone=shade, taper=taper)


def crescent(span, reach, thick, tip=0.08, steps=7, start=-1.0, stop=1.0):
    """Outline of a sickle: horns `span` apart that rise `reach` over the middle, `thick` there."""
    t = np.linspace(start, stop, steps)
    low = [(reach * x * x, span / 2 * x) for x in t]
    high = [(reach * x * x * (1 - tip) + thick * (1 - x * x) ** 0.8 + 0.001 * i, span / 2 * x * 0.93) for i, x in enumerate(t)]
    return low + high[::-1][1:-1]


def bolts(geo, face, spots, radius=0.2, high=0.15, code=BARE, sides=6, lift=0.0):
    for a, b in spots:
        lathe(geo, [(-0.05, radius), (high * 0.7, radius), (high, radius * 0.7)], upright(face.m, a, b, lift), sides, code, wear=[0, 1, 1], cap=(False, True))


def upright(m, a=0.0, b=0.0, lift=0.0):
    """Frame of a lathe that stands on a face: its z axis is the normal."""
    f = m @ move(b, lift, a)
    return matrix(f[:3, 3], f[:3, 0], -f[:3, 2], f[:3, 1])


def hoop(geo, m, radius, wide, deep, sides=32, codes=(BRONZE, BLACK, BRONZE), light=0.0, shade=0.5):
    """Ring around the z axis of `m` with a square section: `wide` along the axis, `deep` inwards.
    `light` sinks a glowing line into its inner side."""
    r, w, k = radius, wide / 2, min(wide, deep) * 0.16
    inner = r - deep
    section = [(-w, inner + k), (-w, r - k), (-w + k, r), (w - k, r), (w, r - k), (w, inner + k), (w - k, inner)]
    paint, wear = [codes[1], codes[0], codes[0], codes[0], codes[1], codes[2]], [0.3, 0.5, 0.5, 0.5, 0.5, 0.3, 0.3]
    emit = [0] * 7
    if light:
        section += [(w * 0.45, inner), (w * 0.40, inner + k * 0.5), (-w * 0.40, inner + k * 0.5), (-w * 0.45, inner)]
        paint += [codes[2], RUBBER, STRIP, RUBBER]
        wear += [0, 0, 0, 0]
        emit += [0, light, light, 0]
    section += [(-w + k, inner), (-w, inner + k)]
    paint += [codes[2], codes[2]]
    wear += [0.3, 0.3]
    emit += [0, 0]
    lathe(geo, section, m, sides, codes=paint, wear=wear, emit=emit, cap=(False, False), tone=shade)


def gem(geo, m, rows, sides=8, light=STRIP, emit=(0.25, 0.9), rng=None, twist=0.0):
    """Cut crystal around the z axis of `m`: `rows` lists (z, radius). Every facet has its own light."""
    from alienkit import facet

    loops = []
    for i, (z, r) in enumerate(rows):
        t = (np.arange(sides) + (0.5 if i % 2 else 0.0) + twist * i) * 2 * math.pi / sides
        p = np.stack([np.cos(t) * r, np.sin(t) * r, np.full(sides, z)], -1)
        loops.append(p @ m[:3, :3].T + m[:3, 3])
    middle = np.mean(loops, (0, 1))
    isle = Geo.new_isle()
    dim, bright = emit
    for i, (one, two) in enumerate(zip(loops, loops[1:])):
        for k in range(sides):
            n = (k + 1) % sides
            # Rings are turned by half a facet against each other, so the faces are triangles.
            for tri in ((one[k], one[n], two[k]), (two[k], two[n], one[n])) if i % 2 == 0 else ((one[k], one[n], two[n]), (two[k], two[n], one[k])):
                if np.linalg.norm(np.cross(tri[1] - tri[0], tri[2] - tri[0])) < 1e-6:
                    continue
                low = dim if rng is None else float(rng.uniform(dim, bright))
                facet(geo, list(tri), sum(tri) / 3 - middle, light, isle, [low * 0.7, low, min(1, low * 1.25)])


def sheet(geo, rows, thick, code=BLACK, shade=0.5, outward=None):
    """Curved plate of even thickness through rows of points."""
    rows = [np.array(r, float) for r in rows]
    count, width = len(rows), len(rows[0])
    grid = np.array(rows)
    along, across = np.gradient(grid, axis=0), np.gradient(grid, axis=1)
    n = unit(np.cross(along, across))
    if outward is not None:
        way = grid - np.asarray(outward, float)
        n = n * np.sign(np.sum(n * way, -1, keepdims=True) + 1e-9)
    isle = Geo.new_isle()
    top = [geo.verts(r + d * thick / 2, 0) for r, d in zip(grid, n)]
    low = [geo.verts(r - d * thick / 2, 0) for r, d in zip(grid, n)]
    for i in range(count - 1):
        for j in range(width - 1):
            geo.face((top[i][j], top[i][j + 1], top[i + 1][j + 1], top[i + 1][j]), code, isle, shade)
            geo.face((low[i][j], low[i][j + 1], low[i + 1][j + 1], low[i + 1][j]), code, isle, shade)
    for i in range(count - 1):
        for j in (0, width - 1):
            geo.face((top[i][j], top[i + 1][j], low[i + 1][j], low[i][j]), code, isle, shade)
    for j in range(width - 1):
        for i in (0, count - 1):
            geo.face((top[i][j], top[i][j + 1], low[i][j + 1], low[i][j]), code, isle, shade)


def tank(geo, m, half, radius, sides=8, straps=1, code=BLACK):
    """Pressure tank along the z axis of `m`, in straps of bronze."""
    r = radius
    section, codes, wear = [(-half, r * 0.35), (-half + r * 0.7, r)], [code], [0.4, 0.4]
    for i in range(straps):
        z = half * (2 * (i + 1) / (straps + 1) - 1)
        w = r * 0.16
        section += [(z - w, r), (z - w, r * 1.12), (z + w, r * 1.12), (z + w, r)]
        codes += [code, BRONZE, BRONZE, BRONZE]
        wear += [0, 0.7, 0.7, 0]
    section += [(half - r * 0.7, r), (half, r * 0.35)]
    codes += [code, code]
    wear += [0.4, 0.4]
    lathe(geo, section, m, sides, codes=codes, wear=wear)


def counted(geo, label, seen={}):  # noqa: B006
    """Prints what a part has grown by since the last call."""
    now = geo.triangles()
    print(f"    {label:<24}{now - seen.get(id(geo), 0):>7}")
    seen[id(geo)] = now
