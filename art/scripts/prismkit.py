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
from shipkit import BARE, ENGINE, HIDDEN, LAMP, LENS, SHELL, STRIP, Geo, lathe, look, unit, vec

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


# --- stones for close views -------------------------------------------------------------------


def chipped(solid, rng, edges=0.5, corners=0.4, size=0.05, keep=None):
    """Breaks and grinds a convex stone where stones break first: `edges` and `corners` are the shares
    that lose a sliver, `size` how much of it, as a share of the stone. Every chip is a small facet with
    a light of its own. `keep(normal)` tells which sides stay whole."""
    rim = {}
    for k, loop in enumerate(solid.loops):
        for i, a in enumerate(loop):
            rim.setdefault((min(a, loop[i - 1]), max(a, loop[i - 1])), []).append(k)
    cuts = []
    for (a, b), pair in rim.items():
        if len(pair) != 2 or rng.random() > edges:
            continue
        n, m = solid.normals[pair[0]], solid.normals[pair[1]]
        if np.dot(n, m) > 0.985 or (keep is not None and (keep(n) or keep(m))):
            continue
        share = float(rng.uniform(0.3, 0.7))
        way = unit(n * share + m * (1 - share))
        p, q = solid.points[a], solid.points[b]
        # Never quite along the edge: a sliver that is wide at one end looks broken off, not machined.
        way = unit(way + unit(q - p) * float(rng.normal(0, 0.05)))
        cuts.append((p + (q - p) * float(rng.uniform(0.2, 0.8)) - way * solid.size * size * float(rng.uniform(0.25, 1.0)), way))
    for i, p in enumerate(solid.points):
        if rng.random() > corners:
            continue
        normals = [n for n, loop in zip(solid.normals, solid.loops) if i in loop]
        if keep is not None and any(keep(n) for n in normals):
            continue
        way = unit(np.sum(np.array(normals) * rng.uniform(0.5, 1.5, (len(normals), 1)), 0))
        cuts.append((p - way * solid.size * size * float(rng.uniform(0.5, 1.6)), way))
    for point, way in cuts:
        if np.max((solid.points - point) @ way) > solid.size * 1e-3:
            solid.cut(point, way)
    return solid


def _star(polygon, depth, n, rng):
    """Divides a facet as a cutter would: kites around a table, triangles between them. `depth` pushes
    the points of the star against `n`. Returns triangles and quads."""
    count = len(polygon)
    middle = polygon.mean(0) + (polygon[int(rng.integers(0, count))] - polygon.mean(0)) * float(rng.uniform(0, 0.18))
    halves = (polygon + np.roll(polygon, -1, 0)) / 2
    turn = float(rng.uniform(0.40, 0.60))
    table = middle + (halves - middle) * turn - n * depth
    knees = middle + (polygon - middle) * float(rng.uniform(0.66, 0.80)) - n * depth * 0.55
    out = []
    for i in range(count):
        j = (i + 1) % count
        out.append([table[i], table[j], middle - n * depth * 1.15])
        out.append([table[i], knees[j], table[j]])
        out.append([polygon[j], halves[j], knees[j], halves[i]])
        out.append([knees[i], halves[i], knees[j], table[i]])
    return [np.array(p) for p in out]


def jewel(geo, glass, solid, rng, cut=CLEAR, front=None, back=None, relief=0.10, finer=0.05, fade=None, panes=0.4):
    """Stone with a real depth, for the ones that fill the screen: its outside is clear glass, and what
    shines are the far facets, seen from inside. They turn against each other when the camera moves, as
    in a cut stone. `front(n)` picks the faces that are glass and `back(n)` those that glow, all by
    default. `panes` is the share of the front that wears dark glass with reflections; the others are so
    clear that nothing is there. `relief` is how far the stars on the far side are cut into it, `finer` the area, as a share
    of the square of its size, above which a facet is divided once more."""
    isle = Geo.new_isle()
    fade = fade or (lambda p: np.ones(len(p)))
    w = cut.edge
    whole = [(solid.points[loop], n, k) for k, (loop, n) in enumerate(zip(solid.loops, solid.normals))]
    pieces = []
    for polygon, n, k in whole:
        if (front is None or front(n)) and rng.random() < panes:
            _put(glass, polygon + n * w * 0.12, 0, LENS, isle, n)
        if back is not None and not back(n):
            continue
        area = _area(polygon)
        if area < cut.least * solid.size**2:
            pieces.append((polygon, n, k))
            continue
        if area < cut.least * solid.size**2 * 3.5:  # a simple point, cut askew
            peak = polygon.mean(0) * 0.7 + polygon[int(rng.integers(0, len(polygon)))] * 0.3 - n * math.sqrt(area) * relief
            pieces += [(np.array([p, q, peak]), n, k) for p, q in zip(polygon, np.roll(polygon, -1, 0))]
            continue
        for piece in _star(polygon, math.sqrt(area) * relief * float(rng.uniform(0.4, 1.0)), n, rng):
            if _area(piece) > finer * solid.size**2:
                pieces += [(q, n, k) for q in _star(piece, math.sqrt(_area(piece)) * relief * 0.7, n, rng)]
            else:
                pieces.append((piece, n, k))
    if pieces:
        starts, ways, faces, light = [], [], [], []
        for polygon, n, k in pieces:
            own = np.cross(polygon[1] - polygon[0], polygon[2] - polygon[0])
            own = unit(own) * (1 if np.dot(own, n) > 0 else -1)
            # The eye looks straight at the facet; what it finds there is the way after the mirror.
            way = unit(n + 0.22 * unit(np.cross(n, (0.31, 0.83, 0.45))))
            starts.append(polygon * 0.94 + polygon.mean(0) * 0.06)
            ways.append(np.tile(way - 2 * np.dot(way, own) * own, (len(polygon), 1)))
            faces.append(np.full(len(polygon), k))
        starts, ways, faces = np.concatenate(starts), np.concatenate(ways), np.concatenate(faces)
        raw = np.zeros(len(starts))
        for k in range(len(solid.loops)):
            mine = faces == k
            if mine.any():
                raw[mine] = _trace(solid, starts[mine] - solid.normals[k] * solid.size * 1e-3, ways[mine], k, cut)
        order = np.argsort(np.argsort(raw)) / max(len(raw) - 1, 1)
        light = cut.low + (cut.high - cut.low) * (0.5 * order + 0.5 * raw / max(raw.max(), 1e-9)) ** cut.gamma
        light = light * fade(starts)
        at = 0
        for polygon, n, _ in pieces:
            mine = light[at : at + len(polygon)] * float(rng.uniform(0.55, 1.25))
            at += len(polygon)
            code = cut.other if rng.random() < cut.second else cut.body
            _put(geo, polygon, np.clip(mine, 0, 1), LENS if mine.max() < cut.black else code, isle, -n)
    if w > 0:
        _ground(geo, solid, rng, cut, isle, fade, front)


def _ground(geo, solid, rng, cut, isle, fade, front=None, piece=26):
    """Ground edges of a stone of glass: a bevel along every edge, in pieces of
    uneven strength, each about `piece` times as long as an edge is wide."""
    pairs = {}
    for k, loop in enumerate(solid.loops):
        for i, a in enumerate(loop):
            b = loop[(i + 1) % len(loop)]
            pairs.setdefault((min(a, b), max(a, b)), []).append(k)
    for (a, b), pair in pairs.items():
        if len(pair) != 2:
            continue
        n, m = solid.normals[pair[0]], solid.normals[pair[1]]
        if front is not None and not (front(n) or front(m)):
            continue
        p, q = solid.points[a], solid.points[b]
        out, way = unit(n + m), unit(q - p)
        sharp = 1 - float(np.dot(n, m))
        k = cut.rim * (0.10 + 0.90 * min(1.0, sharp * 1.4))
        wide = cut.edge * float(rng.uniform(0.4, 0.9)) * (0.45 + 0.55 * min(1.0, sharp * 1.4))
        s, t = np.cross(n, way), np.cross(m, way)
        s, t = s * (1 if np.dot(s, m) < 0 else -1), t * (1 if np.dot(t, n) < 0 else -1)
        steps = int(np.clip(np.linalg.norm(q - p) / (cut.edge * piece), 1, 5))
        places = np.linspace(0, 1, steps + 1)
        places[1:-1] += rng.uniform(-0.3, 0.3, steps - 1) / steps
        width = wide * rng.uniform(0.6, 1.25, steps + 1)
        shine = np.clip(k * rng.uniform(0.2, 1.3, steps + 1) ** 1.5 * fade(p + (q - p) * places[:, None]), 0, 1)
        line = p + (q - p) * places[:, None] + out * cut.edge * 0.14
        for i in range(steps):
            j = i + 1
            if max(shine[i], shine[j]) < 0.16:
                continue  # a dull edge is not seen in a clear stone; drawn, it would be a wire
            _put(geo, [line[i] + s * width[i], line[j] + s * width[j], line[j] + t * width[j], line[i] + t * width[i]], (shine[i], shine[j], shine[j], shine[i]), cut.body, isle, out)


def phantom(geo, solid, rng, cut, share, shift=(0, 0, 0), light=0.5, isle=None):
    """The outline of a younger crystal inside a clear one: it stopped growing for a while, and dust
    settled on its faces."""
    small = Solid(solid.middle + (solid.points - solid.middle) * share + vec(*shift))
    _ground(geo, small, rng, cut.but(edge=cut.edge * 0.55, rim=cut.rim * light), isle or Geo.new_isle(), lambda p: np.ones(len(p)))


def needles(geo, centre, axis, long, rng, count=9, light=0.9, spread=0.35, thick=0.05):
    """Needles that a clear stone has grown around: a sheaf of straight threads, bright at one end."""
    axis = unit(vec(*axis))
    for _ in range(count):
        way = unit(axis + rng.normal(0, spread, 3))
        half = long * float(rng.uniform(0.25, 0.6))
        middle = vec(*centre) + rng.normal(0, long * 0.10, 3)
        side, other = _frame(way)
        k = light * float(rng.uniform(0.25, 1.0))
        a, b = middle - way * half, middle + way * half
        isle = Geo.new_isle()
        for i in range(3):
            d, e = (side * math.cos(t) + other * math.sin(t) for t in (2.1 * i, 2.1 * (i + 1)))
            _put(geo, [a + d * thick, a + e * thick, b], (k * 0.1, k * 0.1, k), ENGINE, isle, d + e)


def cleavage(geo, centre, normal, radius, rng, light=0.7, code=ENGINE):
    """Flat break inside a clear stone, which mirrors the light on one of its sides."""
    side, other = _frame(unit(vec(*normal)))
    count = int(rng.integers(4, 7))
    t = np.sort(rng.uniform(0, 6.28, count) * 0.35 + np.arange(count) * 6.28 / count)
    points = [vec(*centre) + (side * math.cos(a) * 1.5 + other * math.sin(a)) * radius * float(rng.uniform(0.6, 1.0)) for a in t]
    shine = light * np.clip(np.cos(t - t[0]), 0, 1) ** 1.5
    isle = Geo.new_isle()
    for s in (1, -1):
        _put(geo, points, shine, code, isle, unit(vec(*normal)) * s)


def flake(rng, count, light=0.17):
    """Light of the corners of one flake of black glass, and its surface: most of them only mirror."""
    e = light * rng.random() ** 6 * rng.uniform(0.2, 1.3, count)
    return e, LENS if e.max() < 0.05 else ENGINE


def _flakes(polygon, n, relief, rng):
    """Breaks a face of black glass into a few large flakes around points that stand out a little. A long
    face breaks across first."""
    middle = polygon.mean(0)
    spread = polygon - middle
    way = unit(np.linalg.svd(spread, full_matrices=False)[2][0])
    long, wide = np.ptp(spread @ way), np.ptp(spread @ np.cross(way, n))
    parts = [polygon]
    if long > wide * 1.8:
        skew = unit(way + np.cross(way, n) * float(rng.uniform(-0.5, 0.5)))
        at = float(skew @ (middle + way * long * float(rng.uniform(-0.12, 0.12))))
        parts = [part for part in (_clip(polygon, skew, at), _clip(polygon, -skew, -at)) if len(part) > 2]
    out = []
    for part in parts:
        peak = part.mean(0) + (part[int(rng.integers(0, len(part)))] - part.mean(0)) * float(rng.uniform(0.1, 0.5)) + n * math.sqrt(_area(part)) * relief
        out += [np.array([p, q, peak]) for p, q in zip(part, np.roll(part, -1, 0))]
    return out


def obsidian(geo, solid, rng, light=0.17, relief=0.10, edge=0.12, rim=0.6, finer=0.22, skip=None):
    """Block of black glass: every side is knapped into a star of flat flakes that catch a little violet,
    each in its own way, and its edges are ground."""
    isle = Geo.new_isle()
    for loop, n in zip(solid.loops, solid.normals):
        polygon = solid.points[loop]
        if skip is not None and skip(n, polygon.mean(0)):
            continue
        area = _area(polygon)
        pieces = _flakes(polygon, n, relief, rng) if area > finer * solid.size**2 else [polygon]
        for piece in pieces:
            _put(geo, piece, *flake(rng, len(piece), light), isle, n)
    if edge > 0:
        front = None if skip is None else (lambda n: not skip(n, solid.middle))
        _ground(geo, solid, rng, OBSIDIAN.but(edge=edge, rim=rim), isle, lambda p: np.ones(len(p)), front, 60)


def rail(geo, path, section, up=(0, 1, 0), code=SHELL, codes=None, size=None, emit=0.0, tone=0.5, ends=True):
    """Moulded bar along a path. `section` lists its (side, up) corners in metres, `codes` the surface of
    each side that starts at a corner, `size` scales the section from point to point. Sides with a light
    code shine with `emit`, which may differ from point to point."""
    path = np.array(path, float)
    count = len(path)
    ups = np.broadcast_to(np.asarray(up, float), (count, 3))
    size = np.broadcast_to(1.0 if size is None else size, count)
    emit = np.broadcast_to(emit, count)
    way = unit(np.gradient(path, axis=0))
    side = unit(np.cross(ups, way))
    high = np.cross(way, side)
    isle, rings = Geo.new_isle(), []
    for i in range(count):
        ring = [path[i] + (side[i] * x + high[i] * y) * size[i] for x, y in section]
        rings.append(geo.verts(ring, 0.5, float(emit[i])))
    codes = codes or [code] * len(section)
    for a, b in zip(rings, rings[1:]):
        for k in range(len(section)):
            j = (k + 1) % len(section)
            geo.face((a[k], a[j], b[j], b[k]), codes[k], isle, tone)
    for ring in (rings[0], rings[-1]):
        geo.face(ring, code if ends else HIDDEN, isle, tone)


# Sections of rails: a slim ridge, a square on its edge, and a channel with a line of light in it.
# Black glass needs one side with a little light of its own, or nobody sees it in front of the night.
RIDGE = ((-0.50, -1.0), (0.50, -1.0), (0.66, 0.0), (0.0, 0.9), (-0.66, 0.0))
SQUARE = ((0.0, -1.0), (1.0, 0.0), (0.0, 1.0), (-1.0, 0.0))
SHEEN = (LENS, ENGINE, LENS, LENS)
# The same for rails that lie on something: what faces the ground is left out
LYING_RIDGE = (HIDDEN, LENS, ENGINE, LENS, LENS)
LYING_SQUARE = (HIDDEN, ENGINE, LENS, HIDDEN)
GROOVE = ((-1.0, -1.0), (1.0, -1.0), (1.0, 0.7), (0.62, 1.0), (0.34, 0.35), (-0.34, 0.35), (-0.62, 1.0), (-1.0, 0.7))
GROOVE_CODES = (LENS, LENS, LENS, LENS, ENGINE, LENS, LENS, LENS)


def scaled(section, x, y):
    return [(a * x, b * y) for a, b in section]


def pointed(p, q, up, high, steps=6):
    """Gothic arch from p to q: two arcs that meet in a point, `high` metres up."""
    p, q, up = vec(*p), vec(*q), unit(vec(*up))
    top = (p + q) / 2 + up * high
    out = []
    for a, b in ((p, top), (q, top)):
        t = np.linspace(0, 1, steps)
        knee = a + up * high * 0.72 + (b - a - up * np.dot(b - a, up)) * 0.10
        out.append(a * ((1 - t) ** 2)[:, None] + knee * (2 * t * (1 - t))[:, None] + b * (t**2)[:, None])
    return out


def inset(geo, m, radius, rng, cut=CLEAR, prongs=4, sides=8, code=BARE, light=1.0):
    """Small cut stone in a bezel, as a jeweller sets it. It looks along the z axis of `m`."""
    r = radius
    lathe(geo, [(-0.5 * r, 1.08 * r), (-0.06 * r, 1.36 * r), (0.24 * r, 1.24 * r), (0.12 * r, 0.96 * r)], m, 9, code, wear=[0, 1, 1, 0], cap=(False, False))
    place = lambda x, y, z: m[:3, :3] @ vec(x * r, y * r, z * r) + m[:3, 3]  # noqa: E731
    turn = float(rng.uniform(0, 6.28))
    ring = lambda k, z, shift: [place(math.cos(turn + (i + shift) * 2 * math.pi / sides) * k, math.sin(turn + (i + shift) * 2 * math.pi / sides) * k, z) for i in range(sides)]  # noqa: E731
    table, belt = ring(0.52, 0.46, 0), ring(1.0, 0.10, 0.5)
    isle, axis = Geo.new_isle(), m[:3, 2]
    code = lambda: cut.other if rng.random() < cut.second else cut.body  # noqa: E731
    _put(geo, table, np.clip(light * rng.uniform(0.1, 0.8, sides), 0, 1), code(), isle, axis)
    for i in range(sides):
        a, b, c, d = table[i], table[(i + 1) % sides], belt[i], belt[i - 1]
        k, f = light * rng.random(2) ** 1.4
        _put(geo, [a, b, c], np.clip((k, k, k * 0.3), 0, 1), code(), isle, axis)
        _put(geo, [d, a, c], np.clip((f * 0.4, f, f * 0.4), 0, 1), code(), isle, axis)
    for k in range(prongs):
        a = 2 * math.pi * (k + 0.5) / prongs
        d = m[:3, 0] * math.cos(a) + m[:3, 1] * math.sin(a)
        rail(geo, [m[:3, 3] + d * r * 1.34, m[:3, 3] + (d * 1.12 + axis * 0.52) * r, m[:3, 3] + (d * 0.66 + axis * 0.50) * r], scaled(SQUARE, r * 0.17, r * 0.12), axis, BARE, size=(1.2, 1.0, 0.5))


def crust(geo, base, outward, spread, long, radius, count, rng, cut=CLEAR, lean=0.5, along=None):
    """Druse of many small crystals on a patch: no cells, no ground edges, so that hundreds of them cost
    little. `along` stretches the patch in one direction."""
    base, outward = vec(*base), unit(vec(*outward))
    side, other = _frame(outward)
    plain = cut.but(edge=0.0, plain=1.0, veils=0)
    for _ in range(count):
        a, k = rng.uniform(0, 6.28), math.sqrt(rng.random())
        away = side * math.cos(a) + other * math.sin(a)
        foot = base + away * k * spread + (0 if along is None else vec(*along) * float(rng.uniform(-1, 1)))
        way = unit(outward + away * lean * k + rng.normal(0, 0.22, 3))
        size = float(rng.uniform(0.35, 1.0)) * (1.15 - 0.5 * k)
        start = foot - way * radius * 0.9
        stone = shard(start, start + way * long * size, radius * (0.45 + 0.55 * size), rng, int(rng.integers(5, 7)), point=0.4)
        gem(geo, stone, rng, plain, skip=lambda n, p, way=way: np.dot(n, way) < -0.6, fade=_rising(start, way, long * size, 0.15))


def squashed(geo, build, scale, m=None):
    """Builds stones at full depth and presses them flat: thin plates keep the sparkle of thick
    ones. `scale` is (x, y, z)."""
    one = Geo()
    build(one)
    one.v = [p * vec(*scale) for p in one.v]
    geo.add(one, m)
