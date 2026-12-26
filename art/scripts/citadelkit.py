"""Fortress architecture: building blocks of the Citadel Line (chapter 9), on top of shipkit.

Everything there is cut from sheer black slabs. Flat faces, set back in steps, carry large plates;
every outer edge wears a forged bronze band, so that the outline is drawn in warm metal even
against the dark. Light stands only in narrow upright slits, like the loopholes of a castle, and
in rows of small lamps that say how large a wall is.

A `Body` is a solid between rings of points. Its faces give a plane and an outline, which
`armour`, `slit`, `tray` and `lamps` work on.

The last part, from `Elevation` on, is for buildings that are seen from close by: walls are drawn
like the front of a cathedral, with mouldings that run round the piers, pointed openings in steps,
storeys of lit rooms, corbels, casemates and masts.
"""

import math

import finekit
import numpy as np
import shipkit
from shipkit import (
    BARE, HIDDEN, HORN, LAMP, MACHINERY, PRIMARY, RUBBER, SECONDARY, STRIP, Geo, Plane, lathe, look, matrix, move, plate, prism, rotate, slab,
    unit, vec,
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

    def place(self, a, b, out=0.0):
        return self.spot(a, b, out)[:3, 3]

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


def solid(geo, faces, tone=0.5):
    """Adds a closed body whose faces, (corners, code, isle, calm), all run round the same way. Its sides may
    be isles of their own, which keeps the edges between them hard; the mesh builder can only find the
    outside of whole isles, so it is found here: in the left-handed space of the game the sum is negative."""
    volume = 0.0
    for corners, *_ in faces:
        p = [geo.v[i] - geo.v[faces[0][0][0]] for i in corners]
        volume += sum(float(np.dot(p[0], np.cross(q, r))) for q, r in zip(p[1:], p[2:]))
    for corners, code, isle, calm in faces:
        if code != HIDDEN:
            geo.face(corners[::-1] if volume > 0 else corners, code, isle, tone, decal=0.0, calm=calm)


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

    def core(self, geo, inset=0.3, code=MACHINERY, tone=0.4, ends=(True, True), crisp=False):
        """The dark solid under the plates. `crisp` keeps the edges between its sides hard: at corners of
        45 degrees they would be shaded as one, and bent into a barrel on fine models."""
        isle = Geo.new_isle()
        loops, faces = [], []
        for i, ring in enumerate(self.rings):
            c = ring.mean(0)
            size = np.linalg.norm(ring - c, axis=1).mean()
            axis = unit(self.rings[min(i + 1, len(self.rings) - 1)].mean(0) - self.rings[max(i - 1, 0)].mean(0))
            slide = axis * inset * (1 if i == 0 else -1 if i == len(self.rings) - 1 else 0)
            loops.append(geo.verts(c + (ring - c) * max(1 - inset * 1.2 / max(size, 1e-6), 0.05) + slide))
        if crisp:
            sides = [Geo.new_isle() for _ in range(self.count)]
            for one, two in zip(loops, loops[1:]):
                faces += [((one[k - 1], one[k], two[k], two[k - 1]), code, sides[k - 1], False) for k in range(self.count)]
            faces += [(loops[0][::-1], code if ends[0] else HIDDEN, isle, False), (loops[-1], code if ends[1] else HIDDEN, isle, False)]
            solid(geo, faces, tone)
            return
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


def duct(geo, points, radius, sides=8, code=BARE, collars=0, collar=BRONZE, shade=0.5, ends=False, least=0.0, seen=None):
    """Pipe with sharp mitred bends. `collars` is the number of flanges on each straight
    that is longer than `least`. With `seen` only the side that looks that way is built, see `front_only`."""
    points = [vec(*p) for p in points]
    straights = list(zip(points, points[1:]))
    if finekit.on():  # rounder, with elbows instead of mitres
        sides = max(sides, sides_for(radius))
        points = elbows(points, radius * 2.2)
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
        first = len(geo.f)
        geo.strip(rings[i], rings[i + 1], code, isle, shade, uv=((along[i], around), (along[i + 1], around)))
        if seen is not None:
            front_only(geo, first, look(points[i], points[i + 1] - points[i], (0.3, 0.9, 0.2)), seen)
    for ring in (rings[0], rings[-1]):
        geo.face(ring, code if ends else HIDDEN, isle, shade)
    for p, q in straights:
        long = float(np.linalg.norm(q - p))
        for k in range(collars if long > least else 0):
            z = long * (k + 0.5) / collars
            w = radius * 0.35
            first, frame = len(geo.f), look(p, q - p, (0.3, 0.9, 0.2))
            lathe(geo, [(z - w, radius * 0.95), (z - w, radius * 1.22), (z + w, radius * 1.22), (z + w, radius * 0.95)], frame, sides, collar,
                  wear=[0, 1, 1, 0], cap=(False, False), tone=shade)  # fmt: skip
            if seen is not None:
                front_only(geo, first, frame, seen)


def sides_for(radius, error=None):
    """Sides that a ring needs so that nobody sees its corners. `error` is how far they may stray from
    the circle, a third of what `fine` allows by default: small things have few triangles to save."""
    error = shipkit.FINE * 0.3 if error is None else error
    return int(np.clip(math.ceil(math.pi / math.acos(max(1 - error / max(radius, error * 1.01), -1))), 6, 40))


def front_only(geo, first, m, seen, limit=-0.5):
    """Of a round thing around the z axis of `m`, added since the face `first`, leaves out what is turned away
    from `seen`: half of a pipe in front of a wall is never looked at."""
    axis, origin = m[:3, 2], m[:3, 3]
    for i in range(first, len(geo.f)):
        r = np.mean([geo.v[k] for k in geo.f[i]], 0) - origin
        r = r - axis * np.dot(r, axis)
        long = np.linalg.norm(r)
        if long > 1e-3 and np.dot(r, seen) < limit * long:
            geo.code[i] = HIDDEN


def turned(geo, section, m, sides, seen=None, **more):
    """`lathe` with `front_only`."""
    first = len(geo.f)
    lathe(geo, section, m, sides, **more)
    if seen is not None:
        front_only(geo, first, m, seen)


def elbows(points, radius, steps=3):
    """Replaces the corners of a line by arcs."""
    out = [points[0]]
    for before, p, after in zip(points, points[1:], points[2:]):
        d0, d1 = p - before, after - p
        l0, l1 = np.linalg.norm(d0), np.linalg.norm(d1)
        d0, d1 = d0 / l0, d1 / l1
        turn = math.acos(float(np.clip(np.dot(d0, d1), -1, 1)))
        cut = min(radius * math.tan(min(turn, 2.6) / 2), 0.42 * l0, 0.42 * l1)
        if turn < 0.25 or cut < 1e-3:
            out.append(p)
            continue
        for t in np.linspace(0, 1, steps + 1):
            out.append((p - d0 * cut) * (1 - t) ** 2 + p * 2 * t * (1 - t) + (p + d1 * cut) * t * t)
    return [*out, points[-1]]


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


def tank(geo, m, half, radius, sides=8, straps=1, code=BLACK, seen=None):
    """Pressure tank along the z axis of `m`, in straps of bronze. `seen` as for `duct`, on fine models."""
    r = radius
    if finekit.on():
        _fine_tank(geo, m, half, r, max(sides, sides_for(r)), straps, code, seen)
        return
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


def _fine_tank(geo, m, half, r, sides, straps, code, seen):
    """The same tank with domed ends, a weld beside every strap and a flange on both poles."""
    dome = [(half - r * 0.62 * (1 - math.sin(t)), r * math.cos(t)) for t in np.linspace(0, 1.25, 3)]
    section, codes, wear = [(-z, x) for z, x in dome[::-1]], [code] * 2, [0.5, 0.1, 0.3]
    for i in range(straps):
        z, w = half * (2 * (i + 1) / (straps + 1) - 1), r * 0.16
        section += [(z - w, r), (z - w, r * 1.12), (z + w, r * 1.12), (z + w, r)]
        codes += [code, BRONZE, BRONZE, BRONZE]
        wear += [0, 0.6, 0.6, 0]
    section += dome
    codes += [code] * 3
    wear += [0.3, 0.1, 0.5]
    turned(geo, section, m, sides, seen, codes=codes, wear=wear)
    for s in (1, -1):
        cap = m if s > 0 else m @ matrix(vec(0, 0, 0), vec(1, 0, 0), vec(0, -1, 0), vec(0, 0, -1))
        z = half - r * 0.04
        lathe(geo, [(z - r * 0.2, r * 0.44), (z, r * 0.44), (z + r * 0.05, r * 0.4), (z + r * 0.05, 0)], cap, max(8, sides // 2), BRONZE,
              wear=[0, 0.6, 0.6, 0], cap=(False, False))  # fmt: skip


# --- architecture for close views -----------------------------------------------------------
#
# Everything here is placed on a plane by a, the height, and b, along the wall; `out` is how far it
# stands in front of it. Surfaces inside openings are HORN: rough, stone grey, and the only ones that
# take the baked light of the lamps beside them (`spill` of `Model.finish`).

STONE = HORN


def elevation(foot, out, up=UP):
    """The wall through `foot` that looks along `out`. With another `up` it may lie flat, as a roof."""
    n = unit(vec(*out))
    z = unit(vec(*up) - n * np.dot(up, n))
    return Elevation(matrix(vec(*foot), np.cross(n, z), n, z))


class Elevation(Plane):
    """Wall seen from the front, see `elevation`."""

    def moved(self, a=0.0, b=0.0, out=0.0):
        """The same wall with its foot elsewhere."""
        return Elevation(self.m @ move(b, out, a))

    def spot(self, a, b, out=0.0):
        """Matrix at a place on it: x along b, y outwards, z up."""
        return self.m @ move(b, out, a)

    def place(self, a, b, out=0.0):
        return self.m[:3, :3] @ vec(b, out, a) + self.m[:3, 3]

    def face(self, a0, a1, b0, b1, out=0.0, lean=0.0):
        """Flat patch of it for `armour` and the like. `lean` moves its upper edge back."""
        return Face([self.place(a0, b0, out), self.place(a0, b1, out), self.place(a1, b1, out - lean), self.place(a1, b0, out - lean)],
                    self.m[:3, 1], self.m[:3, 2])  # fmt: skip


def _miters(path, closed):
    """For each corner of a (b, out) line the way outwards that keeps offsets even."""
    p = np.array(path, float)
    if closed:
        e0, e1 = unit(p - np.roll(p, 1, 0)), unit(np.roll(p, -1, 0) - p)
    else:
        d = unit(np.diff(p, axis=0))
        e0, e1 = np.concatenate([d[:1], d]), np.concatenate([d, d[-1:]])
    m = np.stack([-e0[:, 1] - e1[:, 1], e0[:, 0] + e1[:, 0]], -1)
    return p, m / np.maximum(np.sum(m * m, -1, keepdims=True) / 2, 0.35)


def _facets(path, closed):
    """A number for each stretch of a line, the same for stretches that bend into one another by less than
    30 degrees: walls keep hard corners, round ones stay round."""
    way = unit(np.diff(np.concatenate([path, path[:1]]) if closed else path, axis=0))
    out = [Geo.new_isle()]
    for one, two in zip(way, way[1:]):
        out.append(out[-1] if np.dot(one, two) > 0.866 else Geo.new_isle())
    return out


def _points(plane, a, flat):
    """Points at the height a over the (b, out) corners."""
    return np.stack([flat[:, 0], flat[:, 1], np.full(len(flat), a)], -1) @ plane.m[:3, :3].T + plane.m[:3, 3]


def course(geo, plane, a, path, section, code=BLACK, codes=None, closed=False, cap=None, wear=0.5, shade=0.5, broad=1.4):
    """Moulding: `section` lists (up, out) from its foot to its top and is led along a `path` of
    (b, out) corners, so that it turns with the wall round piers. b grows along the path. It starts and
    ends inside the wall. `cap` is the code of its two ends. Bands wider than `broad` show no wear."""
    path, way = _miters(path, closed)
    isles = _facets(path, closed)
    rows = [geo.verts(_points(plane, a + up, path + way * out), wear) for up, out in section]
    count, faces = len(path), []
    for i, one in enumerate(rows):
        last = i == len(rows) - 1  # the band that closes it inside the wall
        two, band = rows[(i + 1) % len(rows)], HIDDEN if last else codes[i] if codes else code
        calm = not last and math.hypot(section[i + 1][0] - section[i][0], section[i + 1][1] - section[i][1]) > broad
        for k in range(count if closed else count - 1):
            j = (k + 1) % count
            faces.append(((one[k], one[j], two[j], two[k]), band, isles[k], calm))
    if not closed:
        end = code if cap is None else cap
        faces += [([row[0] for row in rows], end, isles[0], True), ([row[-1] for row in rows[::-1]], end, isles[-1], True)]
    solid(geo, faces, shade)


def pier(geo, plane, plan, levels, code=BLACK, codes=None, sides=None, wear=0.45, shade=0.5, top=True):
    """Shaft against a wall. `plan` is its (b, out) outline from the wall round to the wall again,
    `levels` list (a, grow) or (a, grow, set back) from the foot to the top. `codes` go by level,
    `sides` by the edges of the plan."""
    path, way = _miters(plan, False)
    way[[0, -1], 1] = 0
    isles = _facets(path, False)
    rows, faces, count = [], [], len(path)
    for level in levels:
        a, grow, back = (*level, 0.0)[:3]
        flat = path + way * grow
        flat[1:-1, 1] -= back
        rows.append(geo.verts(_points(plane, a, flat), wear))
    for i, (one, two) in enumerate(zip(rows, rows[1:])):
        calm = levels[i + 1][0] - levels[i][0] > 2.5
        for k in range(count):
            paint = HIDDEN if k == count - 1 else sides[k] if sides else codes[i] if codes else code
            faces.append(((one[k], one[(k + 1) % count], two[(k + 1) % count], two[k]), paint, isles[min(k, count - 2)], calm))
    faces += [(rows[0][::-1], HIDDEN, isles[0], True), (rows[-1], code if top else HIDDEN, Geo.new_isle(), True)]
    solid(geo, faces, shade)


def cut_plan(b, half, out, cut, deep):
    """Plan of a pier with cut corners, for `pier` and `course`."""
    return [(b - half, -deep), (b - half, out - cut), (b - half + cut, out), (b + half - cut, out), (b + half, out - cut), (b + half, -deep)]


def ogive(width, height, rise=None, steps=5, foot=0.0, b=0.0):
    """Outline (a, b) of a pointed opening, from one foot over the tip to the other."""
    w = width / 2
    rise = width * 0.87 if rise is None else rise
    c = (rise * rise - w * w) / (2 * w)
    spring, reach = foot + height - rise, c + w
    turn = np.linspace(0, math.acos(np.clip(c / reach, -1, 1)), steps + 1)
    side = [(spring + reach * math.sin(t), c - reach * math.cos(t)) for t in turn]
    left = [(foot, -w), *side[:-1], (foot + height, 0.0)]
    return [(x, b + y) for x, y in left] + [(x, b - y) for x, y in left[-2::-1]]


def pierced(geo, plane, a0, a1, b0, b1, opening, high=0.0, code=BLACK, out=0.0, base=-0.8, soft=0.2, shade=0.5):
    """Wall around an `ogive`: two plates that meet over its tip and leave it free."""
    tip = max(range(len(opening)), key=lambda i: opening[i][0])
    foot, middle = opening[0][0], opening[tip][1]
    for side, b in ((opening[: tip + 1], b0), (opening[tip:][::-1], b1)):
        shape = [(a0, b), (a1, b), (a1, middle), *side[::-1]]
        if a0 < foot - 0.05:
            shape += [(a0, side[0][1])]
        plate(geo, plane, shape, [(0, out + base, 0), (0, out + high - soft, 0.35), (soft * 0.6, out + high, 0.4)], code, tone=shade)
    if a0 < foot - 0.05:
        cladding(geo, plane, rect(a0, foot, opening[0][1], opening[-1][1]), high, code, base, out, soft, shade=shade)


def light_pier(geo, plane, b, half, out, back, foot, top, light, wide, emit=1.0, clasps=8, cut=0.9, groove=1.3, trim=BRONZE, code=BLACK, shade=0.45, bands=2):
    """Pier with a line of light in a groove down its front, held by clasps. `light` is its (a0, a1); the
    line is dark metal above and below."""
    w = wide / 2 + 0.35
    plan = [(b - half, -back), (b - half, out - cut), (b - half + cut, out), (b - w - 0.3, out), (b - w, out - groove), (b + w, out - groove),
            (b + w + 0.3, out), (b + half - cut, out), (b + half, out - cut), (b + half, -back)]  # fmt: skip
    pier(geo, plane, plan, [(foot, 0), (top, 0)], sides=[STONE, code, code, STONE, code, STONE, code, code, STONE], shade=shade)
    cuts = np.linspace(*light, clasps + 1)
    for a0, a1 in zip(cuts, cuts[1:]):
        glow(geo, plane, rect(a0 + 0.35, a1 - 0.35, b - wide / 2, b + wide / 2), out - groove + 0.15, emit, STRIP)
    broad = {round(i * clasps / max(bands, 1)) for i in range(bands + 1)}
    for i, a in enumerate(cuts):
        if i in broad:
            course(geo, plane, a, cut_plan(b, half, out, cut, back * 0.5), [(-0.8, -0.4), (-0.8, 0.2), (-0.45, 0.5), (0.45, 0.5), (0.8, 0.2), (0.8, -0.4)],
                   trim, cap=HIDDEN)  # fmt: skip
        else:
            post(geo, plane, a - 0.35, a + 0.35, b, 2 * w + 1.4, out - groove, out + 0.28, code)
    for a0, a1 in ((foot, light[0] - 1), (light[1] + 1, top)):
        if a1 - a0 > 3:
            cladding(geo, plane, rect(a0 + 0.5, a1 - 0.5, b - w - 0.8, b + w + 0.8), 0.35, code, out=out, base=-groove, soft=0.2, shade=shade + 0.1)


def arcade(geo, plane, a0, a1, b0, b1, pitch, deep, rng, code=BLACK, trim=BRONZE, out=0.0, lit=0.7, emit=(0.25, 0.7), thick=0.8, parapet=0.2):
    """Open gallery: pointed arches on round columns, a parapet, and lit doors in the wall behind."""
    count = max(1, round((b1 - b0) / pitch))
    step, high = (b1 - b0) / count, a1 - a0
    r = step * 0.09
    lining(geo, [plane.place(a, b, out - deep) for a, b in ((a0, b0), (a0, b1), (a1, b1), (a1, b0))], plane.m[:3, 1], STONE, (count * 2, 2))
    lining(geo, [plane.place(a1, b, o) for b, o in ((b0, out - deep), (b1, out - deep), (b1, out), (b0, out))], -plane.m[:3, 2], STONE, (count, 1))
    for i in range(count + 1):
        b = b0 + step * i
        if 0 < i < count:
            m = plane.spot(a0, b, out - r * 1.3) @ matrix(vec(0, 0, 0), vec(1, 0, 0), vec(0, 1, 0), vec(0, 0, 1))
            top = high * 0.56
            front = len(geo.f)
            lathe(geo, [(0, r * 1.5), (high * 0.06, r * 1.05), (top - high * 0.07, r * 0.9), (top - high * 0.02, r * 1.6), (top + 0.1, r * 1.6)], m, 8, code,
                  codes=[trim, code, trim, trim], wear=[0.4, 0.3, 0.2, 0.5, 0.5], cap=(False, False))  # fmt: skip
            front_only(geo, front, m, plane.m[:3, 1])
        if i == count:
            break
        middle, gap = b + step / 2, step - 2 * r
        hole = ogive(gap, high * 0.38, high * 0.36, 4, a0 + high * 0.54, middle)
        plate(geo, plane, [(a1, b), (a0 + high * 0.54, b), *hole, (a0 + high * 0.54, b + step), (a1, b + step)],
              [(0, out - thick, 0), (0, out - 0.12, 0.4), (0.1, out, 0.4)], code, codes=[STONE, trim if parapet else code], fill_code=code)  # fmt: skip
        if rng.random() < lit:
            level = float(rng.uniform(*emit))
            glow(geo, plane, ogive(gap * 0.5, high * 0.62, gap * 0.4, 2, a0 + 0.2, middle), out - deep + 0.1, (level, level * 0.6),
                 LAMP if rng.random() < 0.6 else STRIP)  # fmt: skip
    if parapet:
        course(geo, plane, a0, [(b0, out), (b1, out)], [(-0.2, -deep), (-0.2, 0.3), (0.1, 0.4), (0.4, 0.1), (high * parapet, 0.1),
                                                        (high * parapet + 0.15, 0.35), (high * parapet + 0.5, 0.35), (high * parapet + 0.5, -0.8)], code,
               codes=[code, trim, code, code, trim, trim, trim], cap=HIDDEN)  # fmt: skip


def spire(geo, plane, b, out, a, radius, high, code=BLACK, trim=BRONZE, sides=6):
    """Pinnacle on a pier: a small lantern under a steep roof with a finial."""
    r, h = radius, high
    m = plane.spot(a, b, out)
    lathe(geo, [(-0.6, r), (h * 0.10, r), (h * 0.12, r * 1.18), (h * 0.16, r * 1.18), (h * 0.18, r * 0.82), (h * 0.36, r * 0.82), (h * 0.38, r * 1.1),
                (h * 0.42, r * 1.1), (h * 0.44, r * 0.78), (h * 0.84, r * 0.16), (h * 0.865, r * 0.3), (h * 0.89, r * 0.1), (h, r * 0.03)],
          m, sides, codes=[code, trim, trim, trim, STONE, trim, trim, trim, code, trim, trim, BARE],
          wear=[0, 0.4, 0.6, 0.6, 0.3, 0.3, 0.6, 0.6, 0.4, 0.4, 0.6, 0.4, 0.4], cap=(False, False), start=180 / sides)  # fmt: skip


def recess(geo, plane, outline, orders, deep, code=BLACK, trim=BRONZE, floor=MACHINERY, emit=0.0, proud=0.35, out=0.0, inside=STONE, shade=0.5, edge=0.14):
    """Opening whose jambs go back in steps, as at the doors of cathedrals. `orders` list the
    (width, depth) of the steps from the outside inwards, `deep` is where its floor lies."""
    # Its foot lies below its floor: a solid that is more hole than wall would be turned inside out.
    rings, codes = [(0, out - deep - 0.4, 0), (0, out + proud - edge, 0.5), (edge, out + proud, 0.6)], [code, code]
    x, h = edge, out + proud
    for i, (wide, step) in enumerate(orders):
        paint = trim if i % 2 == 0 else code
        rings += [(x + wide - edge, h, 0.5), (x + wide, h - edge, 0.5)]
        codes += [paint, paint]
        x, h = x + wide, h - (step if i < len(orders) - 1 else h + deep - out)
        rings.append((x, h, 0.0))
        codes.append(inside)
    plate(geo, plane, outline, rings, code, codes=codes, fill_code=floor, emit=emit, tone=shade)
    return x


def cladding(geo, plane, outline, high, code=BLACK, base=-0.5, out=0.0, soft=0.25, layer=0.0, second=None, shade=0.5, rise=None):
    """Thick plate with a bevel as wide as `soft`. `layer` puts a second plate on it, that far from the edge, of
    the code `second` and `rise` metres high. The bevel is steep on purpose: where it is smoothed into the
    field, `fine` would bend large plates like pillows."""
    r, h = soft, out + high
    rings, codes = [(0, out + base, 0), (0, h - r, 0.5), (r * 0.5, h, 0.6)], [code, code]
    if layer:
        rise = r * 1.4 if rise is None else rise
        e = min(r, rise * 0.6)
        rings += [(layer, h, 0), (layer, h + rise - e, 0.45), (layer + e * 0.5, h + rise, 0.5)]
        codes += [code, code if second is None else second, code if second is None else second]
    plate(geo, plane, outline, rings, code, codes=codes, fill_code=codes[-1], tone=shade)


def post(geo, plane, a0, a1, b, wide, low, high, code=BLACK, shade=0.5, wear=0.3, ends=True):
    """Upright bar without a back: front, two sides and, with `ends`, foot and head. `low` and `high` are its `out`."""
    isle, w = Geo.new_isle(), wide / 2
    rows = [geo.verts([plane.place(a, b + x, y) for x, y in ((-w, low), (-w, high), (w, high), (w, low))], wear) for a in (a0, a1)]
    for k in range(3):
        geo.face((rows[0][k], rows[0][k + 1], rows[1][k + 1], rows[1][k]), code, isle, shade, calm=k != 1)
    geo.face((rows[0][3], rows[0][0], rows[1][0], rows[1][3]), HIDDEN, isle)
    for row in rows:
        geo.face(row, code if ends else HIDDEN, isle, shade, calm=True)


def bar(geo, plane, a, b0, b1, wide, low, high, code=BLACK, shade=0.5, wear=0.3, ends=True):
    """The same, lying level: `wide` is its height."""
    isle, w = Geo.new_isle(), wide / 2
    rows = [geo.verts([plane.place(a + x, b, y) for x, y in ((-w, low), (-w, high), (w, high), (w, low))], wear) for b in (b0, b1)]
    for k in range(3):
        geo.face((rows[0][k], rows[0][k + 1], rows[1][k + 1], rows[1][k]), code, isle, shade, calm=k != 1)
    geo.face((rows[0][3], rows[0][0], rows[1][0], rows[1][3]), HIDDEN, isle)
    for row in rows:
        geo.face(row, code if ends else HIDDEN, isle, shade, calm=True)


def shine(geo, corners, normal, level, code=LAMP):
    """Pane of light between corners that looks along `normal`; `level` is one strength or one for each."""
    corners = [np.asarray(p, float) for p in corners]
    levels = [level] * len(corners) if np.isscalar(level) else list(level)
    turn = sum(np.cross(p - corners[0], q - corners[0]) for p, q in zip(corners[1:], corners[2:]))
    order = range(len(corners)) if np.dot(turn, normal) < 0 else range(len(corners) - 1, -1, -1)  # left-handed, see shipkit.decal
    ids = [geo.vert(corners[i], 0.0, float(levels[i])) for i in order]
    geo.face(ids, code, Geo.new_isle(), 0.5, uv=((0, 0),) * len(ids), decal=0.0)


def glow(geo, plane, polygon, out, level, code=LAMP):
    """The same for an (a, b) outline on a wall. `level` may name the strength of its lower and its upper
    edge: rooms are brightest under their ceiling."""
    low, high = level if isinstance(level, tuple) else (level, level)
    a = np.array([p[0] for p in polygon])
    share = (a - a.min()) / max(float(np.ptp(a)), 1e-6)
    shine(geo, [plane.place(p[0], p[1], out) for p in polygon], plane.m[:3, 1], low + (high - low) * share, code)


def busy(rng, count, share, patch=4.5):
    """Which of `count` rooms in a row are lit: in groups, as where people are at work."""
    wave, level = rng.uniform(0, 2 * math.pi, 2), share * float(rng.uniform(0.75, 1.25))
    i = np.arange(count)
    hum = 0.5 + 0.5 * (np.sin(i * 2 * math.pi / (patch * 2.3) + wave[0]) * 0.6 + np.sin(i * 2 * math.pi / (patch * 5.1) + wave[1]) * 0.5)
    return hum > 1 - level + rng.uniform(-0.12, 0.12, count)


def rooms(geo, plane, rng, a, b0, b1, high, pitch, lit=0.6, emit=(0.2, 0.85), out=0.0, deep=1.3, proud=0.3, frame=0.55, thick=0.45, code=BLACK, trim=None,
          transom=True, warm=0.3):  # fmt: skip
    """A storey: rooms side by side behind the posts of one long window. Each has a brightness of its
    own, `warm` is the share of those with golden light. Fewer triangles than single windows, too."""
    h, e = high / 2, 0.12
    outline = [(a - h - frame, b0 - frame), (a + h + frame, b0 - frame), (a + h + frame, b1 + frame), (a - h - frame, b1 + frame)]
    trim = code if trim is None else trim
    plate(geo, plane, outline, [(0, out - deep - 0.2, 0), (0, out + proud - e, 0.5), (e, out + proud, 0.6), (frame, out + proud, 0.4),
                                (frame, out - deep, 0)], code,
          codes=[code, trim, trim, STONE], fill_code=RUBBER)  # fmt: skip
    count = max(1, int((b1 - b0) / pitch + 0.5))
    wide = (b1 - b0) / count
    for i, on in enumerate(busy(rng, count, lit)):
        b = b0 + wide * i
        if i:
            post(geo, plane, a - h, a + h, b, thick, out - deep, out + proud * 0.35, code, 0.45, ends=False)
        if on:
            level = float(rng.uniform(*emit))
            glow(geo, plane, rect(a - h + 0.1, a + h - 0.1, b + thick / 2, b + wide - thick / 2), out - deep + 0.06, (level * 0.4, level),
                 STRIP if rng.random() < warm else LAMP)  # fmt: skip
    if transom:
        bar(geo, plane, a - h * 0.35, b0, b1, thick * 0.6, out - deep, out - deep * 0.35, code, 0.4, ends=False)


def lancet(geo, plane, a, b, width, height, rng, lights=2, storey=4.0, orders=((0.7, 0.8), (0.6, 0.9)), deep=2.4, out=0.0, emit=(0.35, 0.85), light=STRIP,
           code=BLACK, trim=BRONZE,
           proud=0.4, bars=0.5, lit=1.0, steps=5, rise=None):  # fmt: skip
    """Tall pointed window with its foot at a: `lights` panes side by side, floors every `storey`
    metres that show how tall it is, and a stepped frame around it."""
    inset = recess(geo, plane, ogive(width, height, rise, steps, a, b), orders, deep, code, trim, RUBBER, proud=proud, out=out)
    tip = (width - 2 * inset) * 0.87 if rise is None else rise * (1 - 2 * inset / width)
    pane = ogive(width - 2 * inset, height - inset * 2.1, tip, steps, a + inset, b)
    top = a + height - inset
    floors = max(1, round((height - inset) / storey))
    cuts = np.linspace(a + inset, top, floors + 1)
    wide = (width - 2 * inset) / lights
    for i in range(floors):
        for k in range(lights):
            if rng.random() > lit:
                continue
            b0 = b - width / 2 + inset + wide * k
            shape = window(pane, cuts[i] + bars * 0.4, cuts[i + 1] - bars * 0.1, b0 + (bars / 2 if k else 0), b0 + wide - (bars / 2 if k < lights - 1 else 0))
            if shape:
                level = float(rng.uniform(*emit))
                glow(geo, plane, shape, out - deep + 0.08, (level * 0.55, level), light)
        if i and cuts[i] < top - tip * 0.8:
            bar(geo, plane, cuts[i], b - width / 2 + inset, b + width / 2 - inset, bars, out - deep, out - deep * 0.55, code, 0.4, ends=False)
    for k in range(1, lights):
        side = abs(k / lights - 0.5) * 2
        post(geo, plane, a + inset, top - tip * (0.25 + side) if side else top - bars, b - width / 2 + inset + wide * k, bars, out - deep, out - deep * 0.4,
             code, 0.5, ends=False)  # fmt: skip


def corbels(geo, plane, a, b0, b1, pitch, reach, high, wide, code=BLACK, out=0.0, trim=None, shade=0.5, arches=0.0, lights=None, rng=None):
    """Brackets under something that juts out; a is their upper end. `arches` above 0 closes the upper
    part between them with pointed arches of that thickness, as machicolations have. `lights` puts a
    lamp of that strength at the wall between them."""
    count = max(1, round((b1 - b0) / pitch))
    step = (b1 - b0) / count
    r, h = reach, high
    section = [(-h, -0.4), (-h, 0.14 * r), (-h * 0.62, 0.28 * r), (-h * 0.36, 0.56 * r), (-h * 0.24, 0.96 * r), (0, r), (0, -0.4)]
    for i in range(count + 1):
        b = b0 + step * i
        course(geo, plane, a, [(b - wide / 2, out), (b + wide / 2, out)], section, code if trim is None or i % 2 else trim, shade=shade, wear=0.4)
        if i == count:
            break
        middle, gap = b + step / 2, step - wide
        if arches:
            hole = ogive(gap, h * 0.52, h * 0.5, 3, a - h * 0.62, middle)
            shape = [(a, middle - gap / 2), *hole[1:-1], (a, middle + gap / 2)]
            plate(geo, plane, shape, [(0, out + r * 0.9 - arches, 0), (0, out + r * 0.9, 0.4)], code, tone=shade)
        if lights:
            glow(geo, plane, rect(a - h * 0.62, a - h * 0.4, middle - gap * 0.3, middle + gap * 0.3), out + 0.12,
                 lights if rng is None else lights * float(rng.uniform(0.6, 1.2)))  # fmt: skip


def battlement(geo, plane, a, b0, b1, pitch, high, out0, out1, code=BLACK, share=0.62, shade=0.5, trim=None):
    """Row of merlons with sloped caps on a parapet at the height a."""
    count = max(1, round((b1 - b0) / pitch))
    step = (b1 - b0) / count
    section = [(-0.3, out0), (-0.3, out1), (high * 0.72, out1), (high * 0.8, out1 + 0.12), (high, (out0 + out1) / 2), (high * 0.8, out0)]
    codes = [code, code, trim or code, trim or code, code]
    for i in range(count):
        b = b0 + step * (i + 0.5)
        course(geo, plane, a, [(b - step * share / 2, 0), (b + step * share / 2, 0)], section, code, codes, shade=shade)


def walkway(geo, plane, a, b0, b1, reach, out=0.0, pitch=5.0, code=BLACK, rail=1.5, light=None):
    """Gallery on brackets, with a railing of posts and two bars."""
    course(geo, plane, a, [(b0, out), (b1, out)], [(-0.75, -0.4), (-0.75, reach - 0.7), (-0.35, reach - 0.1), (-0.3, reach), (0.0, reach), (0.0, -0.4)], code)
    count = max(1, round((b1 - b0) / pitch))
    for i in range(count + 1):
        b = b0 + (b1 - b0) * i / count
        b = min(max(b, b0 + 0.3), b1 - 0.3)
        course(geo, plane, a - 0.75, [(b - 0.22, out), (b + 0.22, out)], [(-reach * 0.9, -0.3), (-reach * 0.8, 0.12), (-0.2, reach * 0.8), (0, reach * 0.8),
                                                                          (0, -0.3)], code, wear=0.3)  # fmt: skip
        post(geo, plane, a, a + rail, b, 0.22, out + reach - 0.4, out + reach - 0.18, BARE)
    for h, w in ((rail, 0.24), (rail * 0.55, 0.16)):
        bar(geo, plane, a + h, b0, b1, w, out + reach - 0.42, out + reach - 0.16, BARE)
    if light:
        glow(geo, plane, rect(a - 0.62, a - 0.45, b0 + 0.6, b1 - 0.6), out + reach - 0.42, light, STRIP)


def rod(geo, p, q, radius, code=BARE, sides=4, shade=0.5, end=None):
    """Plain strut without ends; `end` is its radius at q."""
    p, q = vec(*p), vec(*q)
    m = look(p, q - p, (0, 1, 0) if abs(unit(q - p)[1]) < 0.95 else (1, 0, 0))
    long = float(np.linalg.norm(q - p))
    lathe(geo, [(0, radius), (long, radius if end is None else end)], m, sides, code, wear=[0.25, 0.25], tone=shade, cap=(False, False),
          start=45 if sides == 4 else 0)  # fmt: skip


def lattice(geo, p, q, r0, r1, bays, thick, code=BARE, legs=3, shade=0.5):
    """Open mast from p to q: legs that lean together, rungs and diagonals. `r0` and `r1` are its radii."""
    p, q = vec(*p), vec(*q)
    m = look(p, q - p, (0, 0, 1))
    long = float(np.linalg.norm(q - p))
    turn = np.arange(legs) * 2 * math.pi / legs

    def knot(k, i):
        s = 1 - (1 - i / bays) ** 1.25
        r = r0 + (r1 - r0) * s
        return (m @ np.array([math.cos(turn[k % legs]) * r, math.sin(turn[k % legs]) * r, long * s, 1]))[:3]

    for k in range(legs):
        rod(geo, knot(k, 0), knot(k, bays), thick, code, 4, shade, thick * 0.6)
        for i in range(bays):
            slim = thick * (0.62 - 0.25 * i / bays)
            rod(geo, knot(k + i % 2, i), knot(k + 1 - i % 2, i + 1), slim, code, 3, shade)
            if i:
                rod(geo, knot(k, i), knot(k + 1, i), slim, code, 3, shade)
    return m


def saucer(geo, m, radius, code=BLACK, back=BARE, sides=18):
    """Dish antenna that looks along z of `m`, with ribs behind it and a feed on three legs."""
    r = radius
    lathe(geo, [(-0.42 * r, 0.10 * r), (-0.32 * r, 0.42 * r), (-0.10 * r, 0.78 * r), (0.16 * r, 1.0 * r), (0.20 * r, 0.99 * r), (0.18 * r, 0.95 * r),
                (-0.06 * r, 0.74 * r), (-0.26 * r, 0.40 * r), (-0.32 * r, 0)],
          m, sides, codes=[back, back, back, BRONZE, BRONZE, code, code, code], wear=[0, 0.1, 0.1, 0.6, 0.6, 0.2, 0, 0, 0], cap=(True, False))  # fmt: skip
    tip = (m @ np.array([0, 0, 0.55 * r, 1]))[:3]
    for k in range(3):
        t = 2 * math.pi * k / 3 + 0.4
        rod(geo, (m @ np.array([math.cos(t) * 0.72 * r, math.sin(t) * 0.72 * r, -0.06 * r, 1]))[:3], tip, 0.022 * r, BARE, 3)
    lathe(geo, [(0.42 * r, 0.05 * r), (0.46 * r, 0.09 * r), (0.62 * r, 0.09 * r), (0.66 * r, 0.03 * r)], m, 8, BRONZE, wear=[0.5] * 4)


def cable(geo, p, q, sag, radius, code=RUBBER, sides=6, steps=7, clamps=0, down=(0, -1, 0)):
    """Hose that hangs between two places."""
    p, q, down = vec(*p), vec(*q), vec(*down)
    t = np.linspace(0, 1, steps + 1)
    path = [p + (q - p) * x + down * sag * 4 * x * (1 - x) for x in t]
    shipkit.pipe(geo, path, radius, sides, code)
    for i in range(clamps):
        k = min(steps - 1, int(steps * (i + 1) / (clamps + 1)))
        d = path[k + 1] - path[k]
        lathe(geo, [(-radius * 0.6, radius * 1.35), (radius * 0.6, radius * 1.35)], look(path[k], d, (0.3, 0.9, 0.2)), 8, BRONZE, wear=[0.5, 0.5])


def windings(geo, m, radius, z0, z1, turns, thick, sides=16, code=BRONZE, groove=RUBBER, shade=0.5, seen=None):
    """Coil around the z axis of `m`: round turns side by side with dark joints."""
    step = (z1 - z0) / turns
    section, codes, wear = [(z0, radius)], [], [0]
    for i in range(turns):
        z = z0 + step * i
        section += [(z + step * 0.14, radius + thick * 0.75), (z + step * 0.5, radius + thick), (z + step * 0.86, radius + thick * 0.75), (z + step, radius)]
        codes += [groove, code, code, groove]
        wear += [0.2, 0.35, 0.2, 0]
    turned(geo, section, m, sides, seen, codes=codes, wear=wear, tone=shade)


def studs(geo, m, radius, count, size, high, code=BARE, start=0.0, sides=6):
    """Ring of bolt heads around the z axis of `m`; they look along it."""
    for k in range(count):
        t = 2 * math.pi * k / count + start
        lathe(geo, [(-high * 0.3, size), (high * 0.75, size), (high, size * 0.75)], m @ move(math.cos(t) * radius, math.sin(t) * radius, 0), sides, code,
              wear=[0, 0.5, 0.6], cap=(False, True))  # fmt: skip


def casemate(geo, plane, a, b, wide, high, out=0.0, reach=2.0, guns=2, code=BLACK, trim=BRONZE):
    """Gun port: a sloped hood over a dark slot, and barrels that look out of it."""
    x, h = wide / 2, high / 2
    outline = [(a - h, b - x), (a - h * 0.2, b - x * 1.12), (a + h, b - x * 0.8), (a + h, b + x * 0.8), (a - h * 0.2, b + x * 1.12), (a - h, b + x)]
    e = min(wide, high) * 0.05
    plate(geo, plane, outline, [(0, out - 1.8, 0), (0, out + 0.5, 0.5), (e, out + 0.5 + e, 0.6), (e * 5, out + 0.5 + e, 0.3), (e * 6, out + 0.2, 0),
                                (e * 7, out - 1.6, 0)], code,
          codes=[code, trim, trim, code, RUBBER], fill_code=RUBBER)  # fmt: skip
    # The hood
    r = reach
    course(geo, plane, a + h * 0.12, [(b - x * 0.86, out), (b + x * 0.86, out)],
           [(0, -0.4), (0, r * 0.86), (h * 0.1, r), (h * 0.24, r * 0.97), (h * 0.62, r * 0.55), (h * 0.8, 0.3), (h * 0.8, -0.4)], code, shade=0.55)  # fmt: skip
    for k in range(guns):
        q = b + (k - (guns - 1) / 2) * wide * 0.62 / max(guns - 1, 1) * (guns > 1)
        t = h * 0.17
        m = plane.spot(a - h * 0.28, q, out) @ matrix(vec(0, 0, 0), vec(1, 0, 0), vec(0, 0, -1), vec(0, 1, 0))
        lathe(geo, [(0.0, t * 1.5), (0.2, t), (r * 0.74, t * 0.9), (r * 0.76, t * 1.3), (r, t * 1.3), (r * 0.96, t * 0.7)], m, 8,
              codes=[trim, BARE, BARE, code, code], wear=[0.5, 0.4, 0.3, 0.6, 0.6, 0.4], cap=(False, False))  # fmt: skip
        lathe(geo, [(r * 0.95, t * 0.72), (r * 0.7, 0)], m, 6, RUBBER, cap=(False, False))


def handwheel(geo, m, radius, code=BRONZE, sides=12):
    """Valve wheel around the z axis of `m`."""
    r = radius
    lathe(geo, [(-0.08 * r, 0.9 * r), (0.0, 1.06 * r), (0.12 * r, 0.96 * r), (-0.08 * r, 0.9 * r)], m, sides, code, wear=[0.4] * 4, cap=(False, False))
    for k in range(3):
        slab(geo, (1.9 * r, 0.12 * r, 0.14 * r), m @ rotate("z", 60 * k), code)
    lathe(geo, [(-0.7 * r, 0.16 * r), (0.2 * r, 0.16 * r)], m, 6, BARE, wear=[0.3, 0.5])


def lining(geo, corners, inwards, code=STONE, steps=(1, 1), shade=0.5):
    """One face of a hall that is seen from the inside: four corners in a row and the way to the middle
    of the hall. `steps` divide it along its first and second edge, so that the light on it can fall off."""
    p = [np.asarray(q, float) for q in corners]
    isle = Geo.new_isle()
    n0, n1 = steps
    rows = [geo.verts([(p[0] * (1 - s) + p[1] * s) * (1 - t) + (p[3] * (1 - s) + p[2] * s) * t for s in np.linspace(0, 1, n0 + 1)]) for t in np.linspace(0, 1,
                                                                                                                                                         n1 + 1)]  # fmt: skip
    turned = np.dot(np.cross(p[1] - p[0], p[2] - p[0]), inwards) > 0
    for one, two in zip(rows, rows[1:]):
        for k in range(n0):
            q = (one[k], one[k + 1], two[k + 1], two[k])
            geo.face(q[::-1] if turned else q, code, isle, shade, decal=0.0)


def smoothed(geo):
    """Takes the folds of alien skin off the STONE of a part: all of it gets the texture of one even spot."""
    for i, code in enumerate(geo.code):
        if code == STONE and geo.uv[i] is None:
            geo.uv[i] = ((9.1, 6.1),) * len(geo.f[i])


def counted(geo, label, seen={}):  # noqa: B006
    """Prints what a part has grown by since the last call."""
    now = geo.triangles()
    print(f"    {label:<24}{now - seen.get(id(geo), 0):>7}")
    seen[id(geo)] = now
