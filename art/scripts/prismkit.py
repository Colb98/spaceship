"""Cut crystal, on top of shipkit: the building blocks of Prism Expanse.

The hull shader does not refract, so refraction is baked into the geometry. `gem` takes a convex
stone and looks through every facet along its normal: the facets of the far side divide the near
one into cells, a ray through each corner is followed on its way inside, and what it meets there
becomes the light of that corner. Neighbouring cells differ sharply, as in a real cut stone, and
every facet shows another picture. Edges are ground off and catch light.

Faces are lights with a gradient (see docs/models.md, vertex colours): the engine channel for the
body of the crystal, because it runs from its own colour to white, and the lamp channel for the
second colour into which a prism splits its light. The strip channel stays free for what the game
switches: hearts, charges, warnings.
"""

import math

import bmesh
import numpy as np
from mathutils import Vector
from shipkit import ENGINE, LAMP, LENS, STRIP, Geo, look, unit, vec

# --- convex solids --------------------------------------------------------------------------


class Solid:
    """Convex polyhedron: `faces` are arrays of corners, counter-clockwise seen from outside."""

    def __init__(self, points, flat=1.0):
        bm = bmesh.new()
        for p in points:
            bm.verts.new(Vector(p))
        bmesh.ops.convex_hull(bm, input=bm.verts[:])
        inner = [v for v in bm.verts if not v.link_faces]
        bmesh.ops.delete(bm, geom=inner, context="VERTS")
        bmesh.ops.dissolve_limit(bm, angle_limit=math.radians(flat), verts=bm.verts[:], edges=bm.edges[:])
        bm.normal_update()
        self._read(bm)
        bm.free()

    def _read(self, bm):
        bm.verts.index_update()
        self.points = np.array([v.co for v in bm.verts], float)
        self.middle = self.points.mean(0)
        self.loops, self.normals = [], []
        for f in bm.faces:
            loop = [v.index for v in f.verts]
            p = self.points[loop]
            n = unit(np.sum([np.cross(p[i] - p[0], p[i + 1] - p[0]) for i in range(1, len(p) - 1)], 0))
            if np.dot(n, p.mean(0) - self.middle) < 0:
                loop, n = loop[::-1], -n
            self.loops.append(loop)
            self.normals.append(n)
        self.normals = np.array(self.normals)
        self.offsets = np.array([np.dot(n, self.points[loop].mean(0)) for n, loop in zip(self.normals, self.loops)])
        self.size = float(np.max(np.linalg.norm(self.points - self.middle, axis=1)))

    def cut(self, point, normal):
        """Takes away what lies beyond a plane."""
        bm = bmesh.new()
        verts = [bm.verts.new(Vector(p)) for p in self.points]
        for loop in self.loops:
            bm.faces.new([verts[i] for i in loop])
        geom = bm.verts[:] + bm.edges[:] + bm.faces[:]
        bmesh.ops.bisect_plane(bm, geom=geom, plane_co=Vector(point), plane_no=Vector(normal), clear_outer=True)
        edges = [e for e in bm.edges if len(e.link_faces) == 1]
        if edges:
            bmesh.ops.contextual_create(bm, geom=edges)
        bmesh.ops.remove_doubles(bm, verts=bm.verts[:], dist=self.size * 1e-4)
        self._read(bm)
        bm.free()
        return self

    def exits(self, origins, ways, skip):
        """For rays from inside: the face each one meets, and how far away it is."""
        speed = ways @ self.normals.T
        gap = self.offsets[None, :] - origins @ self.normals.T
        with np.errstate(divide="ignore", invalid="ignore"):
            t = np.where(speed > 1e-6, np.maximum(gap, 0) / speed, np.inf)
        t[np.arange(len(origins)), skip] = np.inf
        hit = np.argmin(t, 1)
        return hit, t[np.arange(len(origins)), hit]


def _clip(polygon, normal, offset):
    """Part of a planar polygon with dot(p, normal) <= offset."""
    out = []
    d = polygon @ normal - offset
    for i in range(len(polygon)):
        j = (i + 1) % len(polygon)
        if d[i] <= 0:
            out.append(polygon[i])
        if (d[i] < 0 < d[j]) or (d[j] < 0 < d[i]):
            out.append(polygon[i] + (polygon[j] - polygon[i]) * d[i] / (d[i] - d[j]))
    return np.array(out)


def _area(polygon):
    if len(polygon) < 3:
        return 0.0
    c = np.sum([np.cross(polygon[i] - polygon[0], polygon[i + 1] - polygon[0]) for i in range(1, len(polygon) - 1)], 0)
    return float(np.linalg.norm(c)) / 2


def _tidy(polygon, near):
    keep = []
    for p in polygon:
        if not keep or np.linalg.norm(p - keep[-1]) > near:
            keep.append(p)
    while len(keep) > 1 and np.linalg.norm(keep[0] - keep[-1]) <= near:
        keep.pop()
    return np.array(keep)


def _window(polygon, outline, way, size):
    """Part of a facet through which an outline behind it is seen, along the normal `way`."""
    seen = outline - way * np.sum((outline - polygon[0]) * way, 1, keepdims=True)
    centre = seen.mean(0)
    for i in range(len(seen)):
        a, b = seen[i], seen[(i + 1) % len(seen)]
        side = np.cross(b - a, way)
        if np.linalg.norm(side) < 1e-9:
            continue
        side = unit(side)
        if np.dot(centre - a, side) > 0:
            side = -side
        polygon = _clip(polygon, side, float(np.dot(a, side)))
        if len(polygon) < 3:
            return polygon
    return _tidy(polygon, size * 0.006)


# --- light ----------------------------------------------------------------------------------

# Where light comes from, for whoever looks through a stone: direction, narrowness, strength
SKY = (((0.35, 0.80, 0.30), 5.0, 1.0), ((-0.75, 0.10, -0.55), 7.0, 0.8), ((0.55, -0.45, -0.65), 9.0, 0.7), ((-0.25, -0.75, 0.55), 6.0, 0.55), ((0.85, 0.05, 0.50), 12.0, 0.8))


def _sky(ways, sky):
    total = np.zeros(len(ways))
    for d, narrow, strength in sky:
        total += strength * np.exp(narrow * (ways @ unit(vec(*d)) - 1))
    return total


class Cut:
    """How a stone is lit. `low` and `high` are the darkest and brightest light of a cell, `gamma`
    above 1 leaves more of it dark. `second` is the share of cells in the second colour, `rim`
    the light of the edges, `edge` their width in metres. `inner` is a point that glows inside,
    as (position, radius, strength). `depth` 2 also shows what the far facets mirror, which small
    stones do not need, and `plain` is the share of facets without cells. `veils` is the number of
    old fractures that run through the stone, bright on one side. Cells darker than `black` are
    plain black glass. `sink` is how deep the black ground under the cells lies, as a share of the
    size: stones that are pressed flat afterwards need more."""

    def __init__(self, low=0.02, high=0.85, gamma=2.6, second=0.14, rim=0.8, edge=0.05, bounces=3, inner=None, sky=SKY, body=ENGINE, other=LAMP, haze=1.6, least=0.004,
                 plain=0.0, depth=2, veils=2, black=0.05, sink=0.004):  # fmt: skip
        self.low, self.high, self.gamma, self.second, self.rim, self.edge = low, high, gamma, second, rim, edge
        self.bounces, self.inner, self.sky, self.body, self.other, self.haze = bounces, inner, sky, body, other, haze
        self.least, self.plain, self.depth = least, plain, depth
        self.veils, self.black, self.sink = veils, black, sink

    def but(self, **changes):
        out = Cut()
        out.__dict__.update(self.__dict__)
        out.__dict__.update(changes)
        return out


CLEAR = Cut()
# The dark shell of this fleet: black glass, light only in its ground edges
OBSIDIAN = Cut(low=0.0, high=0.24, gamma=2.2, second=0.0, rim=0.30, veils=1, black=0.10, depth=1, least=0.01)


def _put(geo, points, light, code, isle, out, tone=0.5):
    """Flat face with its own corners. The winding is kept, so it is set here."""
    points = list(points)
    light = list(np.broadcast_to(light, len(points)))
    n = np.zeros(3)
    for i in range(1, len(points) - 1):
        n = n + np.cross(points[i] - points[0], points[i + 1] - points[0])
    if np.dot(n, out) > 0:  # game space is left-handed, see shipkit.decal
        points, light = points[::-1], light[::-1]
    uv = ((0, 0),) * len(points) if code >= STRIP else None
    geo.face([geo.vert(p, 0, float(e)) for p, e in zip(points, light)], code, isle, tone, uv=uv, decal=0.0)


def _trace(solid, start, way, face, cut):
    """Light that a viewer finds at the end of rays that enter through `face`."""
    p, d = start.copy(), way.copy()
    here = np.full(len(p), face)
    far = np.zeros(len(p))
    near = np.zeros(len(p))
    for _ in range(cut.bounces):
        hit, t = solid.exits(p, d, here)
        t = np.where(np.isfinite(t), t, 0)
        if cut.inner is not None:
            c, r, strength = cut.inner
            along = np.clip(np.sum((c - p) * d, 1), 0, t)
            gap = np.linalg.norm(p + d * along[:, None] - c, axis=1)
            near += strength * np.exp(-((gap / r) ** 2)) * np.exp(-far / (solid.size * cut.haze))
        far += t
        p = p + d * t[:, None]
        n = solid.normals[hit]
        d = d - 2 * np.sum(d * n, 1, keepdims=True) * n
        here = hit
    return _sky(d, cut.sky) * np.exp(-far / (solid.size * cut.haze)) + near


def gem(geo, solid, rng, cut=CLEAR, skip=None, dark=0.0, fade=None):
    """Stone with baked refraction. `skip(normal, middle)` leaves out faces nobody can see. `dark`
    is the share of facets that are plain black glass. `fade(points)` scales the light."""
    isle = Geo.new_isle()
    w = cut.edge
    inset = {}
    cells, grounds = [], []
    fade = fade or (lambda p: np.ones(len(p)))
    for k, (loop, n) in enumerate(zip(solid.loops, solid.normals)):
        p = solid.points[loop]
        count = len(p)
        e = unit(np.roll(p, -1, 0) - p)
        inwards = np.cross(n, e)
        before = np.roll(inwards, 1, 0)
        miter = before + inwards
        miter = miter / np.maximum(np.sum(miter * miter, 1, keepdims=True) / 2, 0.25)
        reach = float(np.min(np.sum((p.mean(0) - p) * inwards, 1)))
        small = p + miter * min(w, reach * 0.45)
        for i in range(count):
            inset[(k, loop[i])] = small[i]
        middle = p.mean(0)
        if skip is not None and skip(n, middle):
            continue
        if rng.random() < dark:
            _put(geo, small, 0, LENS, isle, n)
            continue
        if _area(small) < cut.least * solid.size**2 * 3 or rng.random() < cut.plain:
            cells.append((small, n, k))
            continue
        # The far side, seen straight through this facet
        least = cut.least * solid.size**2 * 0.12
        found = 0
        for other, m in enumerate(solid.normals):
            if other == k or np.dot(m, n) > -0.03:
                continue
            piece = _window(small, solid.points[solid.loops[other]], n, solid.size)
            if _area(piece) < least:
                continue
            found += 1
            finer = []
            if cut.depth > 1 and _area(piece) > least * 14:
                # A mirror shows the stone behind it once more, turned over: the ray goes straight on.
                flat = 2 * solid.offsets[other]
                over = solid.points - (solid.points @ m * 2 - flat)[:, None] * m
                for third, q in enumerate(solid.normals):
                    if third == other or np.dot(q - 2 * np.dot(q, m) * m, n) > -0.03:
                        continue
                    part = _window(piece, over[solid.loops[third]], n, solid.size)
                    if _area(part) > least:
                        finer.append((part, n, k))
            cells += finer if len(finer) > 1 else [(piece, n, k)]
        if not found:
            cells.append((small, n, k))
            continue
        grounds.append((small, n, k))

    planes = []
    for _ in range(cut.veils):
        long = solid.points[np.argmax(np.linalg.norm(solid.points - solid.middle, axis=1))] - solid.middle
        way = unit(unit(long) + rng.normal(0, 0.55, 3))
        planes.append((solid.middle + unit(long) * float(rng.uniform(-0.55, 0.55)) * solid.size, way * float(rng.choice([-1, 1])), float(rng.uniform(0.35, 0.8))))
    for point, way, _ in planes:
        split = []
        for polygon, n, k in cells:
            halves = [_tidy(h, solid.size * 0.006) if len(h) else h for h in (_clip(polygon, way, float(way @ point)), _clip(polygon, -way, -float(way @ point)))]
            halves = [h for h in halves if _area(h) > cut.least * solid.size**2 * 0.05]
            split += [(h, n, k) for h in halves] if len(halves) == 2 else [(polygon, n, k)]
        cells = split

    # Black ground behind facets with a cell that was too small to keep
    kept = {}
    for polygon, _, k in cells:
        kept[k] = kept.get(k, 0.0) + _area(polygon)
    for small, n, k in grounds:
        if kept.get(k, 0.0) < _area(small) * 0.997:
            _put(geo, small - n * solid.size * cut.sink, 0, LENS, isle, n)

    # The light of all cells, brought to the wanted spread of dark and bright
    if cells:
        starts = np.concatenate([c[0] for c in cells])
        ways = np.concatenate([np.tile(-c[1], (len(c[0]), 1)) for c in cells])
        faces = np.concatenate([np.full(len(c[0]), c[2]) for c in cells])
        # A little off the normal: seen exactly straight, symmetric stones would show symmetric cells
        ways = unit(ways + 0.16 * unit(np.cross(ways, (0.31, 0.83, 0.45))))
        middles = np.concatenate([np.tile(c[0].mean(0), (len(c[0]), 1)) for c in cells])
        raw = np.zeros(len(starts))
        for k in range(len(solid.loops)):
            mine = faces == k
            if mine.any():
                # Slightly inside the cell, so that a corner sees what its cell sees.
                raw[mine] = _trace(solid, starts[mine] * 0.92 + middles[mine] * 0.08, ways[mine], k, cut)
        order = np.argsort(np.argsort(raw)) / max(len(raw) - 1, 1)
        light = cut.low + (cut.high - cut.low) * (0.35 * order + 0.65 * raw / max(raw.max(), 1e-9)) ** cut.gamma
        for point, way, strength in planes:
            gap = (starts * 0.98 + middles * 0.02 - point) @ way / solid.size
            light = light + strength * (0.25 + 0.75 * order) * np.where(gap > 0, np.exp(-gap * 7), 0)
        light = light * fade(starts)
        at = 0
        for polygon, n, _ in cells:
            mine = light[at : at + len(polygon)]
            at += len(polygon)
            code = cut.other if rng.random() < cut.second else cut.body
            if mine.max() < cut.black:
                code = LENS
            _put(geo, polygon, np.clip(mine, 0.0, 1), code, isle, n)

    # Ground edges: a strip between the insets of two faces, and a small facet at every corner
    if w <= 0:
        return
    at_edge, at_corner = {}, {}
    for k, loop in enumerate(solid.loops):
        for i, a in enumerate(loop):
            b = loop[(i + 1) % len(loop)]
            at_edge.setdefault((min(a, b), max(a, b)), []).append(k)
            at_corner.setdefault(a, []).append(k)
    for (a, b), pair in at_edge.items():
        if len(pair) != 2:
            continue
        f, g = pair
        out = solid.normals[f] + solid.normals[g]
        middle = (solid.points[a] + solid.points[b]) / 2
        if skip is not None and skip(solid.normals[f], middle) and skip(solid.normals[g], middle):
            continue
        quad = np.array([inset[(f, a)], inset[(f, b)], inset[(g, b)], inset[(g, a)]])
        sharp = 1 - max(0.0, float(np.dot(solid.normals[f], solid.normals[g])))
        # Blunt edges hardly show: lines of one strength everywhere would look like a wire frame.
        k = cut.rim * (0.08 + 0.92 * min(1.0, sharp * 1.5)) * float(rng.uniform(0.55, 1.15))
        ends = fade(np.array([solid.points[a], solid.points[b]]))
        flip = float(rng.uniform(0.35, 1.0)), float(rng.uniform(0.35, 1.0))
        _put(geo, quad, np.clip([k * ends[0] * flip[0], k * ends[1] * flip[1], k * ends[1] * flip[1], k * ends[0] * flip[0]], 0, 1), cut.body, isle, out)
    for a, ring in at_corner.items():
        if len(ring) < 3:
            continue
        out = unit(np.sum(solid.normals[ring], 0))
        side = unit(np.cross(out, (0.3, 0.9, 0.2)))
        other = np.cross(out, side)
        corners = [inset[(k, a)] for k in ring]
        centre = np.mean(corners, 0)
        corners.sort(key=lambda p: math.atan2(np.dot(p - centre, other), np.dot(p - centre, side)))
        if skip is not None and all(skip(solid.normals[k], solid.points[a]) for k in ring):
            continue
        blunt = min(float(np.dot(solid.normals[f], out)) for f in ring)
        k = min(1.0, cut.rim * 1.3 * min(1.0, 0.1 + 2.0 * (1 - blunt)) * float(fade(solid.points[a][None])[0]))
        _put(geo, corners, k, cut.body, isle, out)


# --- shapes ---------------------------------------------------------------------------------


def _frame(axis):
    axis = unit(axis)
    side = unit(np.cross(axis, (0, 1, 0) if abs(axis[1]) < 0.9 else (1, 0, 0)))
    return side, np.cross(axis, side)


def shard(base, tip, radius, rng, sides=6, taper=0.8, point=0.32, foot=0.75, skew=0.5, flat=1.0, turn=None, twist=0.0):
    """Natural crystal as a Solid: a prism with a skew point. `twist` turns the shoulder against
    the foot, in degrees: the facets then wind around it."""
    base, tip = vec(*base), vec(*tip)
    axis = tip - base
    long = float(np.linalg.norm(axis))
    axis = axis / long
    side, other = _frame(axis)
    start = rng.uniform(0, 6.28) if turn is None else math.radians(turn)
    t = start + (np.arange(sides) + rng.uniform(-0.18, 0.18, sides)) * 2 * math.pi / sides
    r = radius * rng.uniform(0.86, 1.12, sides)
    neck = long * (1 - point) + rng.uniform(-0.5, 0.5, sides) * long * point * skew

    def ring(at, size, shift=0.0):
        a = t + shift
        return base + axis * np.asarray(at).reshape(-1, 1) + (np.cos(a)[:, None] * side + np.sin(a)[:, None] * other * flat) * (r * size)[:, None]

    points = [*ring(np.zeros(sides), foot), *ring(neck, taper, math.radians(twist))]
    ridge = unit(side * rng.uniform(-1, 1) + other * rng.uniform(-1, 1)) * radius * 0.16
    points += [tip + ridge, tip - ridge - axis * long * point * 0.08]
    return Solid(points)


def bipyramid(centre, axis, long, radius, rng, sides=6, girdle=0.22, jitter=0.08, top=1.0, turn=None, cap=0.0, twist=0.0):
    """Double-ended crystal around a point. `cap` cuts the tips off, as a share of the length."""
    centre, axis = vec(*centre), unit(vec(*axis))
    side, other = _frame(axis)
    start = rng.uniform(0, 6.28) if turn is None else math.radians(turn)
    t = start + (np.arange(sides) + rng.uniform(-0.5, 0.5, sides) * jitter) * 2 * math.pi / sides
    points = []
    for level, shift in ((girdle, 0.0), (-girdle, math.radians(twist))):
        r = radius * rng.uniform(1 - jitter, 1 + jitter, sides)
        points += [centre + axis * long * level * rng.uniform(1 - jitter, 1 + jitter) + side * math.cos(a + shift) * k + other * math.sin(a + shift) * k for a, k in zip(t, r)]
    solid = Solid([*points, centre + axis * long * top, centre - axis * long])
    if cap:
        solid.cut(centre + axis * long * (top - cap), axis)
        solid.cut(centre - axis * long * (1 - cap), -axis)
    return solid


def tablet(m, width, height, thick, rng, sides=6, bevel=0.35, jitter=0.12, lean=0.0):
    """Flat crystal in the x-y plane of `m`: slabs, plates, scales."""
    t = (np.arange(sides) + rng.uniform(-0.5, 0.5, sides) * jitter * 2) * 2 * math.pi / sides + math.pi / sides
    r = rng.uniform(1 - jitter, 1 + jitter, sides)
    points = []
    for z, k in ((-1, 1 - bevel * thick / min(width, height)), (0.25 + lean, 1.0), (1, 1 - bevel * thick / min(width, height))):
        for a, q in zip(t, r):
            points.append(m[:3, :3] @ vec(math.cos(a) * q * k * width / 2, math.sin(a) * q * k * height / 2, z * thick / 2) + m[:3, 3])
    return Solid(points)


def brilliant(centre, axis, size, sides=8, crown=0.42, pavilion=0.9, table=0.55, turn=0.0):
    """Round cut of a jeweller: a table and a crown towards `axis`, a deep pavilion behind."""
    centre, axis = vec(*centre), unit(vec(*axis))
    side, other = _frame(axis)
    points = []
    for z, r, shift in ((crown, table, 0.0), (crown * 0.55, 0.84, 0.5), (0.02, 1.0, 0.25), (0.02, 1.0, 0.75), (-0.06, 1.0, 0.25), (-0.06, 1.0, 0.75), (-pavilion * 0.62, 0.46, 0.5), (-pavilion, 0.06, 0.0)):
        for k in range(sides):
            a = math.radians(turn) + (k + shift) * 2 * math.pi / sides
            points.append(centre + size * (axis * z + (side * math.cos(a) + other * math.sin(a)) * r))
    return Solid(points, 2.0)


def druse(geo, base, outward, long, radius, rng, count=4, cut=CLEAR, lean=0.6, sides=6, dark=0.0, big=2, sink=0.8):
    """Group of crystals that grow out of one spot; only the first `big` ones get cells."""
    base, outward = vec(*base), unit(vec(*outward))
    side, other = _frame(outward)
    turn = rng.uniform(0, 6.28)
    for i in range(count):
        k = 1.0 if i == 0 else float(rng.uniform(0.36, 0.72))
        a = turn + i * 2.4
        away = side * math.cos(a) + other * math.sin(a)
        way = unit(outward + away * (0.0 if i == 0 else lean * float(rng.uniform(0.6, 1.3))))
        start = base + away * radius * (0.0 if i == 0 else 0.95) - way * radius * sink
        thick = radius * (1.0 if i == 0 else 0.42 + 0.35 * k)
        stone = shard(start, start + way * long * k, thick, rng, sides if i < big else 5)
        gem(geo, stone, rng, cut if i < big else cut.but(plain=1.0), skip=lambda n, p, way=way, start=start: np.dot(n, way) < -0.6, dark=dark, fade=_rising(start, way, long * k))


def _rising(foot, way, long, low=0.35):
    """Light that grows from the foot of a crystal to its tip."""
    return lambda p: low + (1.15 - low) * np.clip((np.asarray(p) - foot) @ way / long, 0, 1) ** 1.2


def grown(geo, base, tip, radius, rng, cut=CLEAR, sides=6, dark=0.0, low=0.35, **shape):
    """One crystal with a dim foot and a bright tip."""
    base, tip = vec(*base), vec(*tip)
    way = unit(tip - base)
    gem(geo, shard(base, tip, radius, rng, sides, **shape), rng, cut, skip=lambda n, p: np.dot(n, way) < -0.6, dark=dark, fade=_rising(base, way, float(np.linalg.norm(tip - base)), low))



def bar(geo, path, sizes, rng, cut=OBSIDIAN, sides=5, up=(0, 1, 0), turn=0.0):
    """Limb of straight, hewn members along a path; `sizes` lists (half width, half height)."""
    path = [vec(*p) for p in path]
    for i, (p, q) in enumerate(zip(path, path[1:])):
        d = unit(q - p)
        m = look(p, d, up)
        long = float(np.linalg.norm(q - p))
        points = []
        for z, (w, h), k in ((-min(sizes[i]) * 0.25, sizes[i], 0.82), (long * 0.10, sizes[i], 1.0), (long * 0.92, sizes[i + 1], 1.0), (long + min(sizes[i + 1]) * 0.25, sizes[i + 1], 0.8)):
            for j in range(sides):
                a = math.radians(turn) + (j + rng.uniform(-0.12, 0.12)) * 2 * math.pi / sides
                points.append((m @ np.array([math.cos(a) * w * k, math.sin(a) * h * k, z, 1]))[:3])
        gem(geo, Solid(points, 0.5), rng, cut)


def squashed(geo, build, scale, m=None):
    """Builds stones at full depth and presses them flat: thin plates keep the sparkle of thick
    ones. `scale` is (x, y, z)."""
    one = Geo()
    build(one)
    one.v = [p * vec(*scale) for p in one.v]
    geo.add(one, m)
