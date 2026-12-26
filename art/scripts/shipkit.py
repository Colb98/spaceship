"""Hard-surface modelling kit for ships, bosses and stations.

Scripts describe a model in **game space** (x right, y up, z forward, metres), the space the
simulation uses. Only `Model.finish` knows about Blender's axes and about glTF.

The method: a body is a dark inner core covered by separate armour plates that follow its
surface, with real gaps between them. Plates have a height profile with bevels, so every edge
catches light, every gap has depth, and a burnt-through plate shows the core behind it.

    surfaces    Loft, Foil, Plane, Tube: functions from two parameters to a point and a normal
    builders    plate, skin, lathe, tube, prism, decal: add geometry to a Geo
    Model       collects the parts, bakes occlusion with Cycles, writes .blend and .glb

Vertex colours carry the per-model data of HullMaterial, see docs/models.md.
"""

import json
import math
import os
import struct
from concurrent.futures import ThreadPoolExecutor

import bmesh
import bpy
import numpy as np
from mathutils import Matrix, Vector
from mathutils.geometry import delaunay_2d_cdt

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))

# --- surface codes, shared with src/view/materials/HullMaterial.ts --------------------------

BARE, PRIMARY, SECONDARY, MACHINERY, ACCENT, RUBBER, HOT, DECAL_LIGHT, DECAL_DARK = range(9)
SHELL, SINEW, LENS, FOIL, DECAL_ACCENT, HORN = range(9, 15)
FINE = 0.0  # set by `Model(fine=...)`; the kits add detail when it is above 0
HIDDEN = -1  # closes a solid while normals are worked out; never exported
# Light channels are codes of faces built with emit > 0.
STRIP, ENGINE, LAMP, SIGNAL, HEART = range(20, 25)

DECAL_CELLS = {
    "number": (0, 0), "name": (1, 0), "danger": (2, 0), "no_step": (3, 0),
    "hazard": (0, 1), "chevrons": (1, 1), "emblem": (2, 1), "rescue": (3, 1),
    "notes_a": (0, 2), "notes_b": (1, 2), "notes_c": (2, 2), "notes_d": (3, 2),
    "solid": (0, 3), "dashes": (1, 3), "brackets": (2, 3), "dots": (3, 3),
    "dock": (0, 4), "fuel": (1, 4), "repair": (2, 4), "bay": (3, 4),
    **{f"{i + 1:02d}": (i % 4, 5 + i // 4) for i in range(8)},
}  # fmt: skip


# Lettering is stored enlarged, so that 16-bit coordinates still resolve its sheet.
DECAL_UV_SCALE = 16.0


def vec(*v):
    return np.array(v, float)


def unit(v):
    v = np.asarray(v, float)
    length = np.linalg.norm(v, axis=-1, keepdims=True)
    return v / np.maximum(length, 1e-12)


# --- surfaces -------------------------------------------------------------------------------


class Surface:
    """A mapping (a, b) -> point. `at` also returns unit normals pointing outwards."""

    eps = (1e-3, 1e-3)

    def points(self, a, b):
        raise NotImplementedError

    def sign(self, _a, _b):
        return 1.0

    def at(self, a, b):
        a, b = np.atleast_1d(np.asarray(a, float)), np.atleast_1d(np.asarray(b, float))
        ea, eb = self.eps
        p = self.points(a, b)
        da = self.points(a + ea, b) - self.points(a - ea, b)
        db = self.points(a, b + eb) - self.points(a, b - eb)
        return p, unit(np.cross(da, db)) * self.sign(a, b)

    def frame(self, a, b, height=0.0):
        """4 x 4 matrix at a point: x along b, y the normal, z along a."""
        p, n = self.at(a, b)
        p, n = p[0], n[0]
        ea = self.eps[0]
        z = self.points(np.array([a + ea]), np.array([b])) - self.points(np.array([a - ea]), np.array([b]))
        z = unit(z[0] - n * np.dot(z[0], n))
        return matrix(p + n * height, np.cross(n, z), n, z)


def matrix(origin, x, y, z):
    m = np.eye(4)
    m[:3, 0], m[:3, 1], m[:3, 2], m[:3, 3] = x, y, z, origin
    return m


def look(origin, forward, up=(0, 1, 0)):
    """Matrix whose z axis points along `forward`."""
    z = unit(forward)
    x = unit(np.cross(up, z))
    return matrix(vec(*origin), x, np.cross(z, x), z)


def move(x=0, y=0, z=0):
    m = np.eye(4)
    m[:3, 3] = (x, y, z)
    return m


def rotate(axis, degrees):
    c, s = math.cos(math.radians(degrees)), math.sin(math.radians(degrees))
    m = np.eye(4)
    i, j = {"x": (1, 2), "y": (2, 0), "z": (0, 1)}[axis]
    m[i, i], m[i, j], m[j, i], m[j, j] = c, -s, s, c
    return m


class Plane(Surface):
    """Flat surface: a runs along z, b along x of the matrix; the normal is its y axis."""

    def __init__(self, m):
        self.m = m

    def points(self, a, b):
        return self.m[:3, 3] + a[:, None] * self.m[:3, 2] + b[:, None] * self.m[:3, 0]

    def at(self, a, b):
        a, b = np.atleast_1d(np.asarray(a, float)), np.atleast_1d(np.asarray(b, float))
        return self.points(a, b), np.tile(self.m[:3, 1], (len(a), 1))


class Tube(Surface):
    """Surface of revolution around the z axis of `m`: a is z, b the angle in degrees."""

    eps = (1e-3, 0.05)

    def __init__(self, radius, m=None):
        self.radius = radius if callable(radius) else (lambda z: np.full_like(z, radius))
        self.m = np.eye(4) if m is None else m

    def points(self, a, b):
        t, r = np.radians(b), self.radius(a)
        local = np.stack([np.cos(t) * r, np.sin(t) * r, a], -1)
        return local @ self.m[:3, :3].T + self.m[:3, 3]

    def sign(self, a, b):
        return -1.0


class Curve:
    """Monotone cubic through (x, y) samples; y may have several columns."""

    def __init__(self, x, y):
        self.x, self.y = np.asarray(x, float), np.asarray(y, float)
        y2 = self.y if self.y.ndim > 1 else self.y[:, None]
        h = np.diff(self.x)[:, None]
        d = np.diff(y2, axis=0) / h
        m = np.zeros_like(y2)
        m[0], m[-1] = d[0], d[-1]
        for i in range(1, len(self.x) - 1):
            w1, w2 = 2 * h[i] + h[i - 1], h[i] + 2 * h[i - 1]
            same = d[i - 1] * d[i] > 0
            with np.errstate(divide="ignore", invalid="ignore"):
                m[i] = np.where(same, (w1 + w2) / (w1 / d[i - 1] + w2 / d[i]), 0)
        self.m, self.y2 = m, y2

    def __call__(self, x):
        x = np.asarray(x, float)
        i = np.clip(np.searchsorted(self.x, x, "right") - 1, 0, len(self.x) - 2)
        h = self.x[i + 1] - self.x[i]
        t = np.clip((x - self.x[i]) / h, 0, 1)
        outside = (x - self.x[i]) / h - t
        t, h2, o = t[..., None], h[..., None], outside[..., None]
        y = (
            (2 * t**3 - 3 * t**2 + 1) * self.y2[i] + (t**3 - 2 * t**2 + t) * h2 * self.m[i]
            + (-2 * t**3 + 3 * t**2) * self.y2[i + 1] + (t**3 - t**2) * h2 * self.m[i + 1]
        )  # fmt: skip
        y = y + o * h2 * np.where(o > 0, self.m[i + 1], self.m[i])
        return y if self.y.ndim > 1 else y[..., 0]


class Loft(Surface):
    """Body along z. Each station is (z, control points of the section).

    Control points run clockwise seen from behind (top, right, bottom, left) and form feature
    lines along the body; b = 3.5 is the middle of the facet between points 3 and 4. With
    `half`, only the right side is given and the left side is its mirror image: point i on
    the right is point 2K-1-i on the left. `bulge` rounds the facets outwards, as a share of
    their width: one value, or one per facet of the right side.
    """

    eps = (2e-3, 1e-3)

    def __init__(self, stations, half=True, bulge=0.0, m=None):
        stations = sorted(stations, key=lambda s: s[0])
        sections = []
        for _, points in stations:
            points = [tuple(p) for p in points]
            if half:
                points = points + [(-x, y) for x, y in reversed(points)]
            sections.append(points)
        self.k = len(sections[0])
        half_k = self.k // 2
        values = [bulge] * self.k if np.isscalar(bulge) else list(bulge)
        if half and len(values) == half_k:  # facets of the right side, the last one is the bottom
            values = values + values[-2::-1] + [values[0]]
        elif half and len(values) == half_k + 1:  # ... followed by the top facet
            values = values[:half_k] + values[half_k - 2 :: -1] + [values[half_k]]
        self.bulge = np.array(values, float)
        self.curve = Curve([s[0] for s in stations], np.array(sections, float).reshape(len(stations), -1))
        self.z0, self.z1 = stations[0][0], stations[-1][0]
        self.m = np.eye(4) if m is None else m

    def points(self, a, b):
        section = self.curve(a).reshape(len(a), self.k, 2)
        k = np.floor(b).astype(int)
        f = b - k
        row = np.arange(len(a))
        p, q = section[row, k % self.k], section[row, (k + 1) % self.k]
        d = q - p
        out = np.stack([-d[:, 1], d[:, 0]], -1)
        xy = p + d * f[:, None] + out * (4 * f * (1 - f) * self.bulge[k % self.k])[:, None]
        local = np.stack([xy[:, 0], xy[:, 1], a], -1)
        return local @ self.m[:3, :3].T + self.m[:3, 3]

    def at(self, a, b):
        # Feature lines are creases: keep both samples of the derivative on one side of them.
        a, b = np.atleast_1d(np.asarray(a, float)), np.atleast_1d(np.asarray(b, float))
        off = b - np.round(b)
        inner = np.where(np.abs(off) < 0.02, np.round(b) + np.where(off < 0, -0.02, 0.02), b)
        _, n = super().at(a, inner)
        return self.points(a, b), n


class Foil:
    """Wing or fin. Stations are (leading edge, trailing edge, thickness) in game space.

    `top` and `bottom` are surfaces with a = position along the span (0 to stations - 1) and
    b = chord (0 at the leading edge, 1 at the trailing edge). `up` tells which side is top.
    """

    def __init__(self, stations, up=(0, 1, 0), blunt=(0.18, 0.1)):
        self.data = np.array([[*le, *te, t, 0, 0] for le, te, t in stations], float)
        self.count = len(stations)
        self.up, self.blunt = unit(up), blunt
        self.top, self.bottom = _FoilSide(self, 1.0), _FoilSide(self, -1.0)

    def half_thickness(self, chord):
        front, back = self.blunt
        c = np.clip(chord, 0, 1)
        rise = 1 - (1 - np.clip(c / 0.34, 0, 1)) ** 2.0
        fall = 1 - np.clip((c - 0.42) / 0.58, 0, 1) ** 1.7
        return np.where(c < 0.38, front + (1 - front) * rise, back + (1 - back) * fall) * 0.5


class _FoilSide(Surface):
    eps = (2e-3, 2e-3)

    def __init__(self, foil, side):
        self.foil, self.side = foil, side

    def points(self, a, b):
        foil = self.foil
        i = np.clip(np.floor(a).astype(int), 0, foil.count - 2)
        f = (a - i)[:, None]
        row = foil.data[i] * (1 - f) + foil.data[i + 1] * f
        le, te, t = row[:, 0:3], row[:, 3:6], row[:, 6]
        h = foil.half_thickness(b) * t * self.side
        return le + (te - le) * b[:, None] + foil.up * h[:, None]

    def at(self, a, b):
        p, n = super().at(a, b)
        flip = np.sign(n @ self.foil.up) * self.side
        return p, n * np.where(flip == 0, 1, flip)[:, None]


# --- geometry container ---------------------------------------------------------------------


class Geo:
    """Triangles to be, in game space. Faces of one `isle` form one closed solid."""

    _isles = 0
    painted = set()  # solids whose wear on alien surfaces is light put there by hand: ice, embers

    def __init__(self):
        self.v, self.wear, self.emit = [], [], []
        self.f, self.code, self.tone, self.isle = [], [], [], []
        self.uv, self.flat, self.calm = [], [], []

    @staticmethod
    def new_isle():
        Geo._isles += 1
        return Geo._isles

    def vert(self, p, wear=0.0, emit=0.0):
        self.v.append(np.asarray(p, float))
        self.wear.append(wear)
        self.emit.append(emit)
        return len(self.v) - 1

    def verts(self, points, wear=0.0, emit=0.0):
        return [self.vert(p, wear, emit) for p in points]

    def face(self, indices, code, isle, tone=0.5, uv=None, decal=None, calm=False):
        """`decal` is the u of the middle of a decal: such faces keep the winding they have.
        `calm` faces show no wear although their corners belong to a worn edge."""
        self.f.append(tuple(indices))
        self.code.append(code)
        self.tone.append(tone)
        self.isle.append(isle)
        self.uv.append(uv)
        self.flat.append(decal)
        self.calm.append(calm)

    def strip(self, a, b, code, isle, tone=0.5, closed=True, uv=None):
        """Quads between two rings of vertices."""
        n = len(a)
        for i in range(n if closed else n - 1):
            j = (i + 1) % n
            quad_uv = None
            if uv is not None:
                (ua, va), (ub, vb) = uv
                quad_uv = ((ua, va[i]), (ua, va[i + 1]), (ub, vb[i + 1]), (ub, vb[i]))
            self.face((a[i], a[j], b[j], b[i]), code, isle, tone, quad_uv)

    def add(self, other, m=None):
        base = len(self.v)
        for p in other.v:
            self.v.append(p if m is None else m[:3, :3] @ p + m[:3, 3])
        self.wear += other.wear
        self.emit += other.emit
        renamed = {}
        for i in range(len(other.f)):
            isle = renamed.get(other.isle[i])
            if isle is None:
                isle = renamed[other.isle[i]] = Geo.new_isle()
                if other.isle[i] in Geo.painted:
                    Geo.painted.add(isle)
            self.face([base + j for j in other.f[i]], other.code[i], isle, other.tone[i], other.uv[i], other.flat[i],
                      other.calm[i])  # fmt: skip
        return self

    def mirrored(self):
        """Copy reflected to the other side of the ship. Lettering stays readable."""
        out = Geo()
        out.add(self)
        out.v = [p * (-1, 1, 1) for p in out.v]
        for i, middle in enumerate(out.flat):
            if middle is not None:
                out.f[i] = out.f[i][::-1]
                out.uv[i] = tuple((2 * middle - u, v) for u, v in out.uv[i][::-1])
        return out

    def triangles(self):
        return sum(len(f) - 2 for f, c in zip(self.f, self.code) if c != HIDDEN)


# --- builders -------------------------------------------------------------------------------


def profile(height, bevel=0.012, base=-0.05, support=0.035, gap=0.0):
    """Section of a plain plate: (inset, height, wear) from the foot to the top."""
    out = [(gap, base, 0.0), (gap, height - bevel, 0.75), (gap + bevel, height, 1.0)]
    if support:
        out.append((gap + bevel + support, height, 0.0))
    return out


def light_profile(height=0.03, frame=0.03, depth=0.02, gap=0.0):
    """Section of a light: a raised frame around a sunken glowing face."""
    return [
        (gap, -0.05, 0.0), (gap, height - 0.008, 0.6), (gap + 0.008, height, 0.8),
        (gap + frame, height, 0.4), (gap + frame + 0.005, height - depth, 0.0),
    ]  # fmt: skip


def _cross_splits(p, q, step, origin=0.0):
    """Parameters 0..1 where the segment p-q crosses multiples of the step."""
    if not step:
        return []
    lo, hi = min(p, q), max(p, q)
    if hi - lo < 1e-9:
        return []
    ks = np.arange(math.ceil((lo - origin) / step - 1e-6), math.floor((hi - origin) / step + 1e-6) + 1)
    ts = (ks * step + origin - p) / (q - p)
    return [t for t in ts if 1e-3 < t < 1 - 1e-3]


def plate(geo, surface, polygon, rings, code=PRIMARY, codes=None, tone=0.5, da=None, db=None,
          fill=True, emit=0.0, fill_code=None, lift=None):  # fmt: skip
    """Solid plate on a surface.

    `polygon` is the outline in (a, b); `rings` the section from foot to top, as made by
    `profile`; `codes` optionally gives the code of each band between rings; `da` and `db` are
    the steps in which the plate follows the curvature. `fill=False` leaves the top open: the
    caller closes it. `lift(a, b)` raises the plate by a height that varies over it, for scales
    that stand up at one end.
    """
    corners = np.array(polygon, float)
    outline, count = [], len(corners)
    for i in range(count):
        p, q = corners[i], corners[(i + 1) % count]
        ts = sorted({0.0, *_cross_splits(p[0], q[0], da), *_cross_splits(p[1], q[1], db)})
        kept = [ts[0]]
        for t in ts[1:]:
            if t - kept[-1] > 0.04:
                kept.append(t)
        outline += [p + (q - p) * t for t in kept]
    outline = np.array(outline)
    n = len(outline)

    # Creased surfaces: take normals from inside the plate, not across the crease.
    middle = outline.mean(0)
    inner = outline + (middle - outline) * 1e-3
    points = surface.points(outline[:, 0], outline[:, 1])
    _, normals = surface.at(inner[:, 0], inner[:, 1])

    before, after = np.roll(points, 1, 0), np.roll(points, -1, 0)
    e0, e1 = unit(points - before), unit(after - points)
    s0, s1 = unit(np.cross(normals, e0)), unit(np.cross(normals, e1))
    centre = points.mean(0)
    if np.sum((centre - points) * (s0 + s1)) < 0:
        s0, s1 = -s0, -s1
    miter = s0 + s1
    miter = miter / np.maximum(np.sum(miter * miter, -1, keepdims=True) / 2, 0.35)

    isle = Geo.new_isle()
    codes = codes or [code] * (len(rings) - 1)
    loops = []
    raised = np.zeros(n) if lift is None else lift(outline[:, 0], outline[:, 1])
    for i, (inset, height, wear) in enumerate(rings):
        # The foot stays down, so no gap opens under a raised edge.
        h = height + (raised if i else 0 * raised)
        loops.append(geo.verts(points + miter * inset + normals * h[:, None], wear))
    for i in range(len(rings) - 1):
        geo.strip(loops[i], loops[i + 1], codes[i], isle, tone)
    geo.face(loops[0], HIDDEN, isle)
    if not fill:
        return loops[-1], isle

    code = fill_code if fill_code is not None else code
    top_inset, top_height, top_wear = rings[-1]
    last = loops[-1]
    for i in last:
        geo.emit[i] = emit  # only read by faces with a light code
    grid = []
    if da or db:
        # Metres per parameter, so that the triangulation sees true shapes.
        c = middle[None, :]
        e = 1e-3
        ma = np.linalg.norm(surface.points(c[:, 0] + e, c[:, 1]) - surface.points(c[:, 0] - e, c[:, 1])) / (2 * e)
        mb = np.linalg.norm(surface.points(c[:, 0], c[:, 1] + e) - surface.points(c[:, 0], c[:, 1] - e)) / (2 * e)
        scale = np.array([ma, mb])
        lo, hi = outline.min(0), outline.max(0)
        span = hi - lo
        ka = _interior(lo[0], hi[0], da) if da else [middle[0]]
        kb = _interior(lo[1], hi[1], db) if db else [middle[1]]
        if (da and ka) or (db and kb):
            flat = outline * scale
            margin = top_inset + 0.35 * min(
                (da or span[0]) * ma, (db or span[1]) * mb, 4 * max(top_inset, 0.05)
            )
            for a in ka or [middle[0]]:
                for b in kb or [middle[1]]:
                    q = np.array([a, b]) * scale
                    if _inside(flat, q) and _edge_distance(flat, q) > margin:
                        grid.append((a, b))
    if not grid:
        geo.face(last, code, isle, tone, calm=top_wear > 0.5)
        return last, isle
    grid = np.array(grid)
    p, nrm = surface.at(grid[:, 0], grid[:, 1])
    rise = 0 if lift is None else lift(grid[:, 0], grid[:, 1])[:, None]
    inside = geo.verts(p + nrm * (top_height + rise), 0.0, emit)
    coords = [Vector(q) for q in np.concatenate([outline, grid]) * scale]
    result = delaunay_2d_cdt(coords, [], [list(range(n))], 1, 1e-7, True)
    ids = [o[0] if o else None for o in result[3]]
    lookup = last + inside
    for tri in result[2]:
        idx = [ids[i] for i in tri]
        if None not in idx:
            geo.face([lookup[i] for i in idx], code, isle, tone, calm=top_wear > 0.5)
    return last, isle


def _interior(lo, hi, step):
    ks = np.arange(math.ceil(lo / step - 1e-6), math.floor(hi / step + 1e-6) + 1)
    return [k * step for k in ks if lo + 1e-6 < k * step < hi - 1e-6]


def _inside(polygon, q):
    hit = False
    for i in range(len(polygon)):
        (x0, y0), (x1, y1) = polygon[i], polygon[i - 1]
        if (y0 > q[1]) != (y1 > q[1]) and q[0] < (x1 - x0) * (q[1] - y0) / (y1 - y0) + x0:
            hit = not hit
    return hit


def _edge_distance(polygon, q):
    a, b = polygon, np.roll(polygon, -1, 0)
    d = b - a
    t = np.clip(np.sum((q - a) * d, -1) / np.maximum(np.sum(d * d, -1), 1e-12), 0, 1)
    return np.min(np.linalg.norm(a + d * t[:, None] - q, axis=-1))


def cut_corners(polygon, cuts):
    """Chamfers corners. `cuts` maps a corner index to its size in (a, b)."""
    out = []
    n = len(polygon)
    for i, p in enumerate(polygon):
        p = np.array(p, float)
        if i not in cuts:
            out.append(p)
            continue
        ca, cb = cuts[i]
        for q in (polygon[i - 1], polygon[(i + 1) % n]):
            d = np.array(q, float) - p
            reach = max(abs(d[0]) / ca if ca else 0, abs(d[1]) / cb if cb else 0)
            out.append(p + d / max(reach, 1.0001))
    return [tuple(p) for p in out]


def skin(geo, loft, offset=0.0, stations=12, code=MACHINERY, z=None, sub=1, tone=0.4, caps=True,
         cap_code=None, facets=None):  # fmt: skip
    """The closed core of a loft, `offset` metres outside (or inside) its surface."""
    z0, z1 = z or (loft.z0, loft.z1)
    zs = np.linspace(z0, z1, stations) if np.isscalar(stations) else np.array(stations, float)
    bs = np.arange(loft.k * sub) / sub
    isle = Geo.new_isle()
    rings = []
    for zi in zs:
        a = np.full(len(bs), zi)
        p = loft.points(a, bs)
        _, n1 = loft.at(a, bs + 0.03)
        _, n0 = loft.at(a, bs - 0.03)
        n = n0 + n1
        n = n / np.maximum(np.sum(n * n, -1, keepdims=True) / 2, 0.5)
        rings.append(geo.verts(p + n * offset, 0.0))
    for i in range(len(rings) - 1):
        geo.strip(rings[i], rings[i + 1], code, isle, tone)
    if caps:
        geo.face(rings[0], cap_code if cap_code is not None else code, isle, tone)
        geo.face(rings[-1], cap_code if cap_code is not None else code, isle, tone)
    return rings


def lathe(geo, section, m=None, sides=24, code=BARE, codes=None, wear=None, emit=None, tone=0.5,
          cap=(True, True), squash=(1, 1), start=0.0):  # fmt: skip
    """Solid of revolution around z. `section` lists (z, radius) from one end to the other.

    Hollow shapes fold back: give the outer wall, the lip, then the inner wall. Bands whose
    code is None are left out.
    """
    isle = Geo.new_isle()
    m = np.eye(4) if m is None else m
    t = np.radians(start) + np.arange(sides) * 2 * math.pi / sides
    codes = codes or [code] * (len(section) - 1)
    rings, lengths, length = [], [], 0.0
    r_max = max(r for _, r in section)
    around = np.arange(sides + 1) * 2 * math.pi / sides * max(r_max, 0.05)
    for i, (z, r) in enumerate(section):
        if i:
            length += math.hypot(z - section[i - 1][0], r - section[i - 1][1])
        lengths.append(length)
        local = np.stack([np.cos(t) * r * squash[0], np.sin(t) * r * squash[1], np.full(sides, z)], -1)
        p = local @ m[:3, :3].T + m[:3, 3]
        rings.append(geo.verts(p, wear[i] if wear else 0.0, emit[i] if emit else 0.0))
    for i in range(len(rings) - 1):
        if codes[i] is None:
            continue
        geo.strip(rings[i], rings[i + 1], codes[i], isle, tone, uv=((lengths[i], around), (lengths[i + 1], around)))
    for ring, on, band in ((rings[0], cap[0], codes[0]), (rings[-1], cap[1], codes[-1])):
        geo.face(ring, band if on else HIDDEN, isle, tone)
    return isle


def pipe(geo, path, radius, sides=6, code=BARE, tone=0.5, smooth=0):
    """Round pipe along a list of points. `smooth` rounds the bends with that many steps."""
    path = [vec(*p) for p in path]
    sides = max(sides, 8) if FINE and sides > 4 else sides
    for _ in range(smooth):
        cut = [path[0]]
        for p, q in zip(path, path[1:]):
            cut += [p * 0.75 + q * 0.25, p * 0.25 + q * 0.75]
        path = [*cut, path[-1]]
    isle = Geo.new_isle()
    rings, lengths, length = [], [], 0.0
    side = None
    t = np.arange(sides) * 2 * math.pi / sides
    around = np.arange(sides + 1) * 2 * math.pi / sides * radius
    for i, p in enumerate(path):
        d = unit(path[min(i + 1, len(path) - 1)] - path[max(i - 1, 0)])
        if side is None:
            side = unit(np.cross(d, (0, 1, 0) if abs(d[1]) < 0.9 else (1, 0, 0)))
        side = unit(side - d * np.dot(side, d))
        other = np.cross(d, side)
        if i:
            length += np.linalg.norm(p - path[i - 1])
        lengths.append(length)
        rings.append(geo.verts(p + radius * (np.cos(t)[:, None] * side + np.sin(t)[:, None] * other), 0.2))
    for i in range(len(rings) - 1):
        geo.strip(rings[i], rings[i + 1], code, isle, tone, uv=((lengths[i], around), (lengths[i + 1], around)))
    geo.face(rings[0], code, isle, tone)
    geo.face(rings[-1], code, isle, tone)


def prism(geo, polygon, depth, m=None, bevel=0.015, code=PRIMARY, side_code=None, tone=0.5,
          taper=0.0, support=0.0):  # fmt: skip
    """Extrudes a (z, x) polygon along y, bevelled on both faces. `taper` narrows the top."""
    m = np.eye(4) if m is None else m
    p = np.array(polygon, float)
    e0, e1 = unit(p - np.roll(p, 1, 0)), unit(np.roll(p, -1, 0) - p)
    s0, s1 = np.stack([-e0[:, 1], e0[:, 0]], -1), np.stack([-e1[:, 1], e1[:, 0]], -1)
    area = np.sum(p[:, 0] * np.roll(p[:, 1], -1) - np.roll(p[:, 0], -1) * p[:, 1])
    if area < 0:
        s0, s1 = -s0, -s1
    miter = s0 + s1
    miter = miter / np.maximum(np.sum(miter * miter, -1, keepdims=True) / 2, 0.35)
    h = depth / 2
    rows = [(bevel, -h, 1.0), (0, -h + bevel, 0.8), (taper, h - bevel, 0.8), (taper + bevel, h, 1.0)]
    if support:
        rows = [(bevel + support, -h, 0.0), *rows, (taper + bevel + support, h, 0.0)]
    isle = Geo.new_isle()
    loops = []
    for inset, y, wear in rows:
        q = p + miter * inset
        local = np.stack([q[:, 1], np.full(len(q), y), q[:, 0]], -1)
        loops.append(geo.verts(local @ m[:3, :3].T + m[:3, 3], wear))
    for i in range(len(loops) - 1):
        middle = i == (len(loops) - 1) // 2
        geo.strip(loops[i], loops[i + 1], side_code if middle and side_code is not None else code, isle, tone)
    geo.face(loops[0], code, isle, tone, calm=True)
    geo.face(loops[-1], code, isle, tone, calm=True)


def slab(geo, size, m, code=BARE, tone=0.5):
    """Plain box without bevels, for blades and ribs too thin to show any."""
    x, y, z = (s / 2 for s in size)
    isle = Geo.new_isle()
    rings = []
    for h in (-y, y):
        corners = np.array([(-x, h, -z), (x, h, -z), (x, h, z), (-x, h, z)])
        rings.append(geo.verts(corners @ m[:3, :3].T + m[:3, 3], 0.3))
    geo.strip(rings[0], rings[1], code, isle, tone)
    geo.face(rings[0], code, isle, tone)
    geo.face(rings[1], code, isle, tone)


def box(geo, size, m=None, bevel=0.015, code=PRIMARY, side_code=None, tone=0.5, taper=0.0):
    """Bevelled box centred on the matrix; size is (x, y, z)."""
    x, y, z = size
    prism(geo, [(-z / 2, -x / 2), (z / 2, -x / 2), (z / 2, x / 2), (-z / 2, x / 2)], y, m, bevel, code,
          side_code, tone, taper)  # fmt: skip


def decal(geo, surface, a, b, width, height, cell, code=DECAL_LIGHT, turn=0.0, lift=0.004, steps=(1, 1),
          flip=False, trim=(0, 0, 1, 1)):  # fmt: skip
    """Lettering or marking that floats `lift` metres over a surface.

    The text runs along +b and its top points to +a, before `turn` (degrees). `trim` picks a
    part of the cell as (left, bottom, right, top).
    """
    column, row = DECAL_CELLS[cell]
    pad = 0.002
    u0, u1 = (column + trim[0]) / 4 + pad, (column + trim[2]) / 4 - pad
    v0, v1 = 1 - (row + 1 - trim[1]) / 8 + pad, 1 - (row + 1 - trim[3]) / 8 - pad
    if flip:
        u0, u1 = u1, u0
    e = surface.eps
    origin, normal = (r[0] for r in surface.at(a, b))
    da = (surface.points(np.array([a + e[0]]), np.array([b]))[0] - origin) / e[0]
    db = (surface.points(np.array([a]), np.array([b + e[1]]))[0] - origin) / e[1]
    ma, mb = np.linalg.norm(da), np.linalg.norm(db)
    # Seen from outside with +a up, +b may run to the left: then the text runs along -b.
    if np.dot(db, np.cross(da, -normal)) < 0:
        mb = -mb
    c, s = math.cos(math.radians(turn)), math.sin(math.radians(turn))
    nx, ny = steps
    rows = []
    isle = Geo.new_isle()
    for j in range(ny + 1):
        line = []
        for i in range(nx + 1):
            x, y = (i / nx - 0.5) * width, (j / ny - 0.5) * height
            p, n = surface.at(a + (x * s + y * c) / ma, b + (x * c - y * s) / mb)
            line.append(geo.vert(p[0] + n[0] * lift))
        rows.append(line)
    for j in range(ny):
        for i in range(nx):
            quad = (rows[j][i], rows[j + 1][i], rows[j + 1][i + 1], rows[j][i + 1])
            us = (u0 + (u1 - u0) * i / nx, u0 + (u1 - u0) * (i + 1) / nx)
            vs = (v0 + (v1 - v0) * j / ny, v0 + (v1 - v0) * (j + 1) / ny)
            uv = ((us[0], vs[0]), (us[0], vs[1]), (us[1], vs[1]), (us[1], vs[0]))
            p0, p1, p2 = (geo.v[k] for k in quad[:3])
            # Game space is left-handed: an outward face has its cross product inwards.
            if np.dot(np.cross(p1 - p0, p2 - p0), normal) > 0:
                quad, uv = quad[::-1], uv[::-1]
            geo.face(quad, code, isle, 0.5, uv, decal=(u0 + u1) / 2)


# --- details --------------------------------------------------------------------------------


def panel_grid(geo, loft, seams, facets, spec, gap=0.018, da=0.55, db=0.5):
    """Covers facets of a loft with plates between seams.

    A seam is a list with the z of the cut at every feature line, so cuts run round the body
    at an angle. `spec(bay, facet)` returns None for an opening, or a dict with `code` and
    optional `height`, `tone`, `cuts` (corner -> (dz, share)), `split` (plates across the
    facet), `rings`, `lengthwise` (plates along the bay).
    """
    for bay in range(len(seams) - 1):
        front, back = seams[bay], seams[bay + 1]
        for facet in facets:
            k, j = facet % loft.k, (facet + 1) % loft.k
            style = spec(bay, facet)
            if style is None:
                continue
            split, along = style.get("split", 1), style.get("lengthwise", 1)
            for s in range(split):
                for t in range(along):

                    def z_at(share, across):
                        f = front[_fold(k, loft)] * (1 - across) + front[_fold(j, loft)] * across
                        r = back[_fold(k, loft)] * (1 - across) + back[_fold(j, loft)] * across
                        return f * (1 - share) + r * share

                    s0, s1, t0, t1 = s / split, (s + 1) / split, t / along, (t + 1) / along
                    polygon = [(z_at(t0, s0), facet + s0), (z_at(t0, s1), facet + s1),
                               (z_at(t1, s1), facet + s1), (z_at(t1, s0), facet + s0)]  # fmt: skip
                    if "cuts" in style:
                        polygon = cut_corners(polygon, style["cuts"])
                    height = style.get("height", 0.03)
                    rings = style.get("rings") or profile(
                        height, bevel=style.get("bevel", 0.010), support=style.get("support", 0.035), gap=gap)  # fmt: skip
                    plate(geo, loft, polygon, rings, style["code"], tone=style.get("tone", 0.5),
                          da=da, db=style.get("db", db), codes=style.get("codes"), fill_code=style.get("fill_code"),
                          emit=style.get("emit", 0.0))  # fmt: skip


def _fold(k, loft):
    half = loft.k // 2
    return k if k < half else loft.k - 1 - k


def seam(z, slants, scale=1.0):
    """Cut around a body at z, moved by `slants` at each feature line of the right side."""
    return [z + s * scale for s in slants]


UPRIGHT = rotate("x", -90)  # turns the z axis of lathes to the normal of a surface frame


def vent(geo, m, length, width, slats=6, code=SECONDARY, slat_code=BARE, height=0.02, tilt=32, tone=0.5):
    """Louvred outlet: a raised frame, a dark throat and slanted blades."""
    base = Plane(m)
    outline = [(-length / 2, -width / 2), (length / 2, -width / 2), (length / 2, width / 2), (-length / 2, width / 2)]
    frame = 0.028
    plate(geo, base, outline, [(0, -0.05, 0), (0, height - 0.008, 0.7), (0.008, height, 1), (frame, height, 0.7),
          (frame + 0.004, height - 0.045, 0)], code, tone=tone, fill_code=RUBBER)  # fmt: skip
    inner = length - 2 * frame
    pitch = inner / slats
    for i in range(slats):
        z = -inner / 2 + pitch * (i + 0.5)
        blade = m @ move(0, height - 0.012, z) @ rotate("x", tilt)
        slab(geo, (width - 2 * frame, 0.006, pitch * 0.85), blade, slat_code, tone=0.4)


def bolt(geo, m, radius=0.02, height=0.012, code=BARE, sides=6):
    lathe(geo, [(-0.01, radius), (height * 0.6, radius), (height, radius * 0.7)], m @ UPRIGHT, sides, code,
          wear=[0, 0.6, 1], cap=(False, True))  # fmt: skip


def bolts(geo, surface, spots, height=0.0, radius=0.02, code=BARE):
    for a, b in spots:
        bolt(geo, surface.frame(a, b, height), radius, code=code)


def port(geo, m, radius, code=BARE, inner=RUBBER, depth=0.05, height=0.02, sides=16, light=None):
    """Round opening with a rim: filler caps, small nozzles, tubes, lamps."""
    lathe(geo, [(-0.03, radius), (height - 0.006, radius), (height, radius * 0.94), (height, radius * 0.8),
                (height - depth, radius * 0.72)], m @ UPRIGHT, sides,
          codes=[code, code, code, inner if light is None else code], wear=[0, 0.7, 1, 0.8, 0],
          cap=(False, light is None))  # fmt: skip
    if light is not None:
        disc = [(height - depth - 0.03, radius * 0.6), (height - depth, radius * 0.75), (height - depth + 0.012, 0.0)]
        lathe(geo, disc, m @ UPRIGHT, sides, light, emit=[0.6, 0.6, 1.0], cap=(False, False))


def light_strip(geo, surface, a0, a1, b0, b1, code=STRIP, emit=1.0, height=0.03, frame=0.02, frame_code=RUBBER,
                da=None, db=None, slant=0.0):  # fmt: skip
    """Neon strip: a dark frame around a sunken glowing face."""
    outline = [(a0, b0), (a1, b0), (a1 + slant, b1), (a0 + slant, b1)]
    plate(geo, surface, outline, light_profile(height, frame, depth=min(0.02, height * 0.7)), frame_code,
          da=da, db=db, emit=emit, fill_code=code)  # fmt: skip


def neon(geo, surface, a0, a1, b, width=0.05, height=0.04, code=STRIP, emit=1.0, frame=0.014, da=0.6):
    """Thin neon line along `a`, with its width in metres."""
    e = 1e-3
    middle = np.array([(a0 + a1) / 2])
    step = surface.points(middle, np.array([b + e])) - surface.points(middle, np.array([b - e]))
    half = (width / 2 + frame) / (np.linalg.norm(step) / (2 * e))
    light_strip(geo, surface, a0, a1, b - half, b + half, code, emit, height, frame, da=da)


# --- model ----------------------------------------------------------------------------------


def _blender(p):
    """Game space to Blender: nose to -Y, up +Z, right side -X."""
    p = np.asarray(p, float)
    return np.stack([-p[..., 0], -p[..., 2], p[..., 1]], -1)


_TO_BLENDER = np.array([[-1.0, 0, 0, 0], [0, 0, -1, 0], [0, 1, 0, 0], [0, 0, 0, 1]])  # as a matrix


class Model:
    """Parts and attachment points of one asset."""

    def __init__(self, name, fine=0.0):
        """`fine` is for models that are seen from close by: the largest error in metres that a curved
        face may have, see `_refine`. The kits then also build their shapes with more detail."""
        global FINE
        FINE = self.fine = fine
        self.name = name
        self.parts = {}
        self.glass = {}
        self.points = {}
        self.pivots = {}
        self.copies = {}

    def part(self, name):
        return self.parts.setdefault(name, Geo())

    def glass_part(self, name):
        """Geometry of a part that uses the glass material."""
        return self.glass.setdefault(name, Geo())

    def copy(self, name, source, m):
        """A part with the geometry of another one, moved and turned by a matrix. The file holds that
        geometry once and the game draws all copies in one call. No reflections: turn it instead."""
        self.copies[name] = (source, np.array(m, float))

    def pivot(self, name, position):
        """Point about which the game turns a part. The middle of its bounds by default."""
        self.pivots[name] = vec(*position)

    def point(self, name, position, outward=(0, 0, 1), radius=1.0):
        """Empty whose local -Y (Blender) or +Z (game) looks outwards."""
        self.points[name] = (vec(*position), unit(outward), radius)

    def finish(self, ao_distance=1.6, ao_samples=96, smooth=52.0, save_blend=True, spill=0.0, spill_from=None):
        """Bakes and writes the model. `spill` above 0 also bakes the light that the glowing faces
        throw on alien surfaces around them; it is the gain of that light. It takes the colour of the
        strips: where other lights have another colour, `spill_from` lists the codes that throw it.

        With DRAFT=1 in the environment the bake is coarse and no .blend is written: for looking at a
        shape while working on it, never for a commit."""
        if os.environ.get("DRAFT"):
            ao_samples, save_blend = 6, False
        records = []
        for kind, group in (("hull", self.parts), ("glass", self.glass)):
            for name, geo in group.items():
                record = _finish_mesh(geo, smooth)
                record.update(name=name, kind=kind)
                records.append(record)
        if spill:
            _bake_spill(records, spill, self.copies, spill_from)
        if self.fine:
            # The .blend holds the shape before it is divided: small, and the one to edit by hand.
            if save_blend:
                self._build_scene(records)
                self._save_blend()
            for record in records:
                _refine(record, self.fine)
        self._build_scene(records)
        _bake_occlusion(records, ao_distance, ao_samples)
        if save_blend and not self.fine:
            self._save_blend()
        size = self._write_glb(records)
        total = drawn = 0
        low, high = np.full(3, 1e9), np.full(3, -1e9)
        for r in records:
            count = len(r["tris"])
            total += count
            low, high = np.minimum(low, r["game"].min(0)), np.maximum(high, r["game"].max(0))
            twins = [m for source, m in self.copies.values() if source == r["name"]]
            drawn += count * (1 + len(twins))
            for m in twins:
                place = r["game"] @ m[:3, :3].T + m[:3, 3]
                low, high = np.minimum(low, place.min(0)), np.maximum(high, place.max(0))
            print(f"  {r['name']:<12}{r['kind']:<6}{count:>7} triangles" + (f" x {1 + len(twins)}" if twins else ""))
        extent = high - low
        print(f"{self.name}: {drawn} triangles{f' ({total} in the file)' if self.copies else ''}, {size / 1024:.0f} KB, "
              f"length {extent[2]:.2f} span {extent[0]:.2f} height {extent[1]:.2f}, "
              f"min {np.round(low, 2)} max {np.round(high, 2)}")  # fmt: skip

    def _build_scene(self, records):
        """Objects for all parts, their copies and the points, in an empty Blender file."""
        bpy.ops.wm.read_factory_settings(use_empty=True)
        root = bpy.data.objects.new(self.name, None)
        bpy.context.scene.collection.objects.link(root)
        for record in records:
            label = record["name"] if record["kind"] == "hull" else f"{record['name']}_glass"
            record["object"] = _blender_object(label, record, root)
        for name, (source, m) in self.copies.items():
            for r in records:
                if r["name"] == source:
                    twin = bpy.data.objects.new(name if r["kind"] == "hull" else f"{name}_glass", r["object"].data)
                    twin.parent = root
                    twin.matrix_local = Matrix((_TO_BLENDER @ m @ _TO_BLENDER.T).tolist())
                    twin.hide_render = r["kind"] == "glass"
                    bpy.context.scene.collection.objects.link(twin)
        for name, (position, outward, radius) in self.points.items():
            empty = bpy.data.objects.new(name, None)
            empty.empty_display_type = "SINGLE_ARROW"
            empty.location = Vector(_blender(position))
            empty.rotation_mode = "QUATERNION"
            empty.rotation_quaternion = Vector(_blender(outward)).to_track_quat("-Y", "Z")
            empty.scale = (radius,) * 3
            empty.parent = root
            bpy.context.scene.collection.objects.link(empty)

    def _save_blend(self):
        path = os.path.join(ROOT, "art", "blender", self.name + ".blend")
        os.makedirs(os.path.dirname(path), exist_ok=True)
        bpy.context.preferences.filepaths.save_version = 0
        bpy.ops.wm.save_as_mainfile(filepath=path, compress=True)

    def _pivot(self, name):
        if name not in self.pivots:
            return {}
        x, y, z = self.pivots[name]
        return {"pivot": [-float(x), float(y), float(z)]}  # in glTF space

    def _write_glb(self, records):
        """Compact glTF: 16-bit positions, normals, UVs and 8-bit colours (KHR_mesh_quantization)."""
        blob = bytearray()
        views, accessors, meshes, nodes = [], [], [], []

        def view(data, target):
            while len(blob) % 4:
                blob.append(0)
            views.append({"buffer": 0, "byteOffset": len(blob), "byteLength": data.nbytes, "target": target})
            blob.extend(data.tobytes())
            return len(views) - 1

        nodes.append({"name": self.name, "children": []})
        for name in dict.fromkeys(r["name"] for r in records):
            primitives = []
            mine = [r for r in records if r["name"] == name]
            low = np.min([r["game"].min(0) for r in mine], 0)
            high = np.max([r["game"].max(0) for r in mine], 0)
            centre, half = (low + high) / 2, max((high - low).max() / 2, 1e-3)
            # Parts that are nothing but lights have no texture coordinates.
            uv_scale = max(1e-3, *(float(np.abs(r["uvs"]).max()) for r in mine))
            for r in mine:
                corner = r["tris"].reshape(-1)
                position = np.round((r["game"][corner] - centre) / half * 32767).astype(np.int16)
                normal = np.round(r["normals"].reshape(-1, 3) * 127).astype(np.int8)
                uv = np.round(r["uvs"].reshape(-1, 2) / uv_scale * 32767).astype(np.int16)
                colour = np.round(np.clip(r["colours"].reshape(-1, 4), 0, 1) * 255).astype(np.uint8)
                key = np.concatenate([position, normal, uv, colour], 1).astype(np.int32)
                _, first, index = np.unique(key, axis=0, return_index=True, return_inverse=True)
                index = index.reshape(-1)
                # Order vertices by first use, for the GPU's vertex cache.
                order = np.argsort(first)
                rank = np.empty_like(order)
                rank[order] = np.arange(len(order))
                pick, index = first[order], rank[index]
                position, normal, uv, colour = position[pick], normal[pick], uv[pick], colour[pick]
                # glTF space is game space with x negated.
                position = np.pad(position * np.array([-1, 1, 1], np.int16), ((0, 0), (0, 1)))
                normal = np.pad(normal * np.array([-1, 1, 1], np.int8), ((0, 0), (0, 1)))
                count = len(position)
                base = len(accessors)
                accessors += [
                    {"bufferView": view(position.astype(np.int16), 34962), "componentType": 5122, "normalized": True,
                     "count": count, "type": "VEC3", "min": (position[:, :3].min(0) / 32767).tolist(),
                     "max": (position[:, :3].max(0) / 32767).tolist()},
                    {"bufferView": view(normal.astype(np.int8), 34962), "componentType": 5120, "normalized": True,
                     "count": count, "type": "VEC3"},
                    {"bufferView": view(uv, 34962), "componentType": 5122, "normalized": True, "count": count, "type": "VEC2"},
                    {"bufferView": view(colour, 34962), "componentType": 5121, "normalized": True, "count": count,
                     "type": "VEC4"},
                ]  # fmt: skip
                views[-4]["byteStride"], views[-3]["byteStride"] = 8, 4
                wide = count > 65535
                accessors.append({
                    "bufferView": view(index.astype(np.uint32 if wide else np.uint16), 34963),
                    "componentType": 5125 if wide else 5123, "count": len(index), "type": "SCALAR",
                })  # fmt: skip
                primitives.append({
                    "attributes": {"POSITION": base, "NORMAL": base + 1, "TEXCOORD_0": base + 2, "COLOR_0": base + 3},
                    "indices": base + 4, "material": 0 if r["kind"] == "hull" else 1,
                })  # fmt: skip
            meshes.append({"name": name, "primitives": primitives})
            for twin, (source, m) in self.copies.items():
                if source != name:
                    continue
                # An empty node: ModelLibrary places the geometry of the source there.
                x, y, z = m[:3, :3] @ self.pivots.get(name, centre) + m[:3, 3]
                nodes[0]["children"].append(len(nodes))
                nodes.append({"name": twin, "translation": [-float(x), float(y), float(z)],
                              "extras": {"copyOf": name, "turn": _quaternion(m[:3, :3])}})  # fmt: skip
            nodes[0]["children"].append(len(nodes))
            nodes.append({"name": name, "mesh": len(meshes) - 1, "scale": [float(half)] * 3,
                          "extras": {"uvScale": uv_scale, **self._pivot(name)},
                          "translation": [float(-centre[0]), float(centre[1]), float(centre[2])]})  # fmt: skip
        for name, (position, outward, radius) in self.points.items():
            q = _quaternion_from_z(np.array([-outward[0], outward[1], outward[2]]))
            nodes[0]["children"].append(len(nodes))
            nodes.append({"name": name, "translation": [-position[0], position[1], position[2]],
                          "rotation": q, "scale": [radius] * 3})  # fmt: skip
        while len(blob) % 4:
            blob.append(0)
        used = sorted({p["material"] for mesh in meshes for p in mesh["primitives"]})
        document = {
            "asset": {"version": "2.0", "generator": "spaceship shipkit"},
            "extensionsUsed": ["KHR_mesh_quantization"], "extensionsRequired": ["KHR_mesh_quantization"],
            "scene": 0, "scenes": [{"nodes": [0]}], "nodes": nodes, "meshes": meshes,
            "materials": [{"name": n} for n in ("hull", "glass")][: used[-1] + 1],
            "accessors": accessors, "bufferViews": views, "buffers": [{"byteLength": len(blob)}],
        }  # fmt: skip
        text = json.dumps(document, separators=(",", ":")).encode()
        text += b" " * (-len(text) % 4)
        path = os.path.join(ROOT, "assets", "models", self.name + ".glb")
        with open(path, "wb") as out:
            out.write(struct.pack("<III", 0x46546C67, 2, 12 + 8 + len(text) + 8 + len(blob)))
            out.write(struct.pack("<II", len(text), 0x4E4F534A) + text)
            out.write(struct.pack("<II", len(blob), 0x004E4942) + bytes(blob))
        return os.path.getsize(path)


def _quaternion_from_z(target):
    """Shortest rotation that takes +Z to the target, as glTF [x, y, z, w]."""
    z = np.array([0.0, 0.0, 1.0])
    d = float(np.dot(z, target))
    if d < -0.99999:
        return [0.0, 1.0, 0.0, 0.0]
    axis = np.cross(z, target)
    q = np.array([*axis, 1 + d])
    return [float(x) for x in q / np.linalg.norm(q)]


def _quaternion(r):
    """Rotation matrix in game space as [x, y, z, w]."""
    q = Matrix(r.tolist()).to_quaternion()
    return [round(float(v), 7) for v in (q.x, q.y, q.z, q.w)]


def _finish_mesh(geo, smooth):
    """Orients, triangulates, shades and unwraps a part. Works in Blender space."""
    bm = bmesh.new()
    layers = {
        "code": bm.faces.layers.int.new("code"), "tone": bm.faces.layers.float.new("tone"),
        "isle": bm.faces.layers.int.new("isle"), "own": bm.faces.layers.int.new("own_uv"),
        "calm": bm.faces.layers.int.new("calm"),
    }  # fmt: skip
    uv_layer = bm.loops.layers.uv.new("uv")
    verts = [bm.verts.new(Vector(p)) for p in _blender(np.array(geo.v))]
    index_of = {v: i for i, v in enumerate(verts)}
    closed = []
    for i, f in enumerate(geo.f):
        # Collapsed quads (poles, sharp tips) lose their repeated corners.
        keep, seen = [], []
        for c, j in enumerate(f):
            if all(np.abs(geo.v[j] - geo.v[k]).max() > 1e-6 for k in seen) and j not in seen:
                keep.append(c)
                seen.append(j)
        if len(keep) < 3:
            continue
        try:
            face = bm.faces.new([verts[f[c]] for c in keep])
        except ValueError:
            continue
        face[layers["code"]], face[layers["tone"]], face[layers["isle"]] = geo.code[i], geo.tone[i], geo.isle[i]
        face[layers["calm"]] = int(geo.calm[i])
        if geo.uv[i] is not None:
            face[layers["own"]] = 1
            for loop, c in zip(face.loops, keep):
                loop[uv_layer].uv = geo.uv[i][c]
        if geo.flat[i] is None:
            closed.append(face)
    bmesh.ops.recalc_face_normals(bm, faces=closed)
    _turn_out(closed, layers["isle"])
    bmesh.ops.delete(bm, geom=[f for f in bm.faces if f[layers["code"]] == HIDDEN], context="FACES_ONLY")
    bmesh.ops.triangulate(bm, faces=bm.faces[:], quad_method="BEAUTY", ngon_method="BEAUTY")
    bad = [f for f in bm.faces if f.calc_area() < 1e-9]
    bmesh.ops.delete(bm, geom=bad, context="FACES_ONLY")
    bm.faces.ensure_lookup_table()

    tris = np.array([[index_of[v] for v in f.verts] for f in bm.faces])
    code = np.array([f[layers["code"]] for f in bm.faces])
    tone = np.array([f[layers["tone"]] for f in bm.faces])
    isle = np.array([f[layers["isle"]] for f in bm.faces])
    own = np.array([f[layers["own"]] for f in bm.faces])
    calm = np.array([f[layers["calm"]] for f in bm.faces])
    uvs = np.array([[loop[uv_layer].uv[:] for loop in f.loops] for f in bm.faces])
    bm.free()

    position = _blender(np.array(geo.v))
    cross = np.cross(position[tris[:, 1]] - position[tris[:, 0]], position[tris[:, 2]] - position[tris[:, 0]])
    area = np.linalg.norm(cross, axis=1)
    # Slivers far from the origin have an area in single precision and none in double: they have
    # no normal, and the unwrapping would never get past them.
    solid = area > 1e-12
    tris, code, tone, isle, own, calm, uvs, cross, area = (x[solid] for x in (tris, code, tone, isle, own, calm, uvs, cross, area))
    face_normal = cross / np.maximum(area[:, None], 1e-15)
    normals = _corner_normals(tris, face_normal, area, isle, smooth)
    game = np.array(geo.v)
    _unwrap(game, tris, _from_blender(face_normal), area, isle, own, uvs)
    uvs[np.isin(code, (DECAL_LIGHT, DECAL_DARK, DECAL_ACCENT))] *= DECAL_UV_SCALE

    wear, emit = np.array(geo.wear), np.array(geo.emit)
    light = code >= STRIP
    packed = np.where(light, code - STRIP, code) * 16 + np.round(np.clip(tone, 0, 1) * 15)
    colours = np.zeros((len(tris), 3, 4))
    colours[..., 0] = 1
    colours[..., 1] = wear[tris] * (1 - calm[:, None])
    colours[..., 2] = (packed / 255)[:, None]
    # Lights below 5 % would read as painted surfaces: the material switches at 2 %.
    colours[..., 3] = np.where(light[:, None], np.clip(emit[tris], 0.05, 1), 0)
    return {
        "game": game, "position": position, "tris": tris, "uvs": uvs, "colours": colours,
        "normals": _from_blender(normals.reshape(-1, 3)).reshape(-1, 3, 3), "blender_normals": normals,
        "painted": np.isin(isle, list(Geo.painted)), "isle": isle,
    }  # fmt: skip


def _refine(record, fine, passes=4):
    """Divides faces until they follow the curve that their smooth shading only pretends.

    A ring of ten sides is shaded like a circle, but its outline shows the corners. Each edge gets
    the curve that fits the normals at its two ends; where it strays from the straight line by more
    than `fine` metres the edge is cut in the middle, and the new vertex goes onto the curve. Hard
    edges stay hard, yet bend along with the surfaces on both sides, so that rims become round. Flat
    faces have nothing to follow and stay as they are.
    """
    game, tris, normals = record["game"], record["tris"], record["normals"]
    uvs, colours = record["uvs"], record["colours"]
    for _ in range(passes):
        count = len(tris)
        start, end = tris, np.roll(tris, -1, 1)
        turned = start > end
        low, high = np.where(turned, end, start).reshape(-1), np.where(turned, start, end).reshape(-1)
        n_start, n_end = normals, np.roll(normals, -1, 1)
        n_low = np.where(turned[..., None], n_end, n_start).reshape(-1, 3)
        n_high = np.where(turned[..., None], n_start, n_end).reshape(-1, 3)
        _, first, edge = np.unique(low.astype(np.int64) * len(game) + high, return_index=True, return_inverse=True)
        edge = edge.reshape(-1)
        last = np.zeros(len(first), int)
        last[edge] = np.arange(len(edge))  # the other face at the edge, or the same one at a border
        a, b = game[low[first]], game[high[first]]
        chord = b - a
        length = np.maximum(np.linalg.norm(chord, axis=1), 1e-12)
        way = chord / length[:, None]
        t_a = _edge_way(n_low[first], n_low[last], way)
        t_b = _edge_way(n_high[first], n_high[last], way)
        cosine = np.clip((np.sum(t_a * way, 1) + np.sum(t_b * way, 1)) / 2, 0, 1)
        bow = (t_a - t_b) * (length / (4 * (1 + cosine)))[:, None]  # exact for the arc of a circle
        cut = np.linalg.norm(bow, axis=1) > fine
        if not cut.any():
            break
        fresh = np.full(len(first), -1)
        fresh[cut] = len(game) + np.arange(int(cut.sum()))
        game = np.concatenate([game, ((a + b) / 2 + bow)[cut]])
        along = unit(way * 1.5 - (t_a + t_b) * 0.25)[edge].reshape(count, 3, 3)
        between = unit(n_start + n_end)
        between = unit(between - along * np.sum(between * along, -1, keepdims=True))
        mid = fresh[edge].reshape(count, 3)  # new vertex on each side of each face, or -1

        # Every corner as (place, normal, uv, colour), first the three old ones, then the middles.
        place = np.concatenate([tris, mid], 1)
        shade = np.concatenate([normals, between], 1)
        chart = np.concatenate([uvs, (uvs + np.roll(uvs, -1, 1)) / 2], 1)
        paint = np.concatenate([colours, (colours + np.roll(colours, -1, 1)) / 2], 1)
        sides = (mid >= 0).sum(1)
        parts = [(np.nonzero(sides == 0)[0], ((0, 1, 2),))]
        for k in range(3):
            i, j = (k + 1) % 3, (k + 2) % 3
            parts.append((np.nonzero((sides == 1) & (mid[:, k] >= 0))[0], ((k, 3 + k, j), (3 + k, i, j))))
            # Two sides cut: the corner between them, and a quad divided along its shorter diagonal.
            two = np.nonzero((sides == 2) & (mid[:, k] < 0))[0]
            if len(two):
                one = np.linalg.norm(game[place[two, k]] - game[place[two, 3 + i]], axis=1)
                other = np.linalg.norm(game[place[two, i]] - game[place[two, 3 + j]], axis=1)
                near = one < other
                parts.append((two[near], ((3 + i, j, 3 + j), (k, i, 3 + i), (k, 3 + i, 3 + j))))
                parts.append((two[~near], ((3 + i, j, 3 + j), (k, i, 3 + j), (i, 3 + i, 3 + j))))
        parts.append((np.nonzero(sides == 3)[0], ((0, 3, 5), (3, 1, 4), (5, 4, 2), (3, 4, 5))))
        faces = np.concatenate([np.repeat(rows, len(cuts)) for rows, cuts in parts])
        corners = np.concatenate([np.tile(np.array(cuts), (len(rows), 1)) for rows, cuts in parts])
        tris, normals, uvs, colours = (x[faces[:, None], corners] for x in (place, shade, chart, paint))
        record["painted"] = record["painted"][faces]
    record.update(game=game, position=_blender(game), tris=tris, normals=normals, uvs=uvs, colours=colours,
                  blender_normals=_blender(normals))  # fmt: skip


def _edge_way(n1, n2, way):
    """Direction in which an edge leaves a vertex, from the normals of the faces on both sides. On a
    smooth surface it follows the surface, on a hard edge the line where the two surfaces meet."""
    mean = unit(n1 + n2)
    smooth = unit(way - mean * np.sum(way * mean, 1, keepdims=True))
    line = np.cross(n1, n2)
    size = np.linalg.norm(line, axis=1, keepdims=True)
    line = line / np.maximum(size, 1e-12)
    line = line * np.sign(np.sum(line * way, 1, keepdims=True))
    out = np.where(size > 0.2, line, smooth)
    # A corner where the edge ends is no curve: there it runs straight.
    return np.where(np.sum(out * way, 1, keepdims=True) > 0.6, out, way)


def _turn_out(faces, isle):
    """Blender guesses the outside of a solid from one far face; where bevels cross in a narrow
    corner it guesses wrong. A closed solid with negative volume is turned round."""
    volume, open_ones = {}, set()
    for face in faces:
        name = face[isle]
        corners = [loop.vert.co for loop in face.loops]
        volume[name] = volume.get(name, 0.0) + sum(corners[0].dot(p.cross(q)) for p, q in zip(corners[1:], corners[2:]))
        if any(len(edge.link_faces) != 2 for edge in face.edges):
            open_ones.add(name)
    for face in faces:
        if volume[face[isle]] < -1e-6 and face[isle] not in open_ones:
            face.normal_flip()


def _from_blender(p):
    return np.stack([-p[..., 0], p[..., 2], -p[..., 1]], -1)


def _corner_normals(tris, face_normal, area, isle, smooth):
    """Normals per corner: neighbours within the angle are averaged by area, so large faces
    stay flat and bevels take the bend."""
    count = len(tris)
    corner_vertex = tris.reshape(-1)
    corner_face = np.repeat(np.arange(count), 3)
    order = np.argsort(corner_vertex, kind="stable")
    sorted_vertex = corner_vertex[order]
    starts = np.searchsorted(sorted_vertex, np.arange(tris.max() + 2))
    limit = math.cos(math.radians(smooth))
    out = np.zeros((count * 3, 3))
    valence = starts[corner_vertex + 1] - starts[corner_vertex]
    for step in range(int(valence.max())):
        has = valence > step
        mine = np.nonzero(has)[0]
        other = corner_face[order[starts[corner_vertex[mine]] + step]]
        face = corner_face[mine]
        near = np.sum(face_normal[face] * face_normal[other], -1) >= limit
        near &= isle[face] == isle[other]
        out[mine[near]] += face_normal[other[near]] * area[other[near], None]
    return unit(out).reshape(count, 3, 3)


def _unwrap(game, tris, normals, area, isle, own, uvs):
    """Planar mapping in metres, per solid and per group of faces that look the same way.

    U runs forward along the ship, so grime streaks trail aft.
    """
    rng = np.random.default_rng(1)
    order = np.lexsort((-area, isle))
    bounds = np.nonzero(np.diff(isle[order], prepend=-1))[0].tolist() + [len(order)]
    for start, end in zip(bounds, bounds[1:]):
        faces = order[start:end]
        faces = faces[own[faces] == 0]
        shift = rng.uniform(-8, 8, 2)
        while len(faces):
            n = normals[faces[0]]
            close = normals[faces] @ n > 0.72
            group, faces = faces[close], faces[~close]
            axis = np.array([0.0, 0.0, 1.0]) if abs(n[2]) < 0.8 else np.array([1.0, 0.0, 0.0])
            u = unit(axis - n * np.dot(axis, n))
            v = np.cross(n, u)
            p = game[tris[group]]
            uvs[group] = np.stack([p @ u, p @ v], -1)
            # Near zero, coordinates keep their precision in 16 bits.
            uvs[group] += shift - np.round(uvs[group].reshape(-1, 2).mean(0))


def _blender_object(label, record, root):
    mesh = bpy.data.meshes.new(label)
    tris = record["tris"]
    mesh.from_pydata(record["position"].tolist(), [], tris.tolist())
    mesh.normals_split_custom_set(record["blender_normals"].reshape(-1, 3).tolist())
    mesh.uv_layers.new(name="uv").data.foreach_set("uv", record["uvs"].reshape(-1).astype(np.float32))
    layer = mesh.color_attributes.new("mask", "FLOAT_COLOR", "CORNER")
    layer.data.foreach_set("color", record["colours"].reshape(-1).astype(np.float32))
    occlusion = mesh.color_attributes.new("occlusion", "FLOAT_COLOR", "CORNER")
    mesh.color_attributes.active_color = occlusion
    material = bpy.data.materials.get("hull") or bpy.data.materials.new("hull")
    mesh.materials.append(material)
    obj = bpy.data.objects.new(label, mesh)
    obj.parent = root
    bpy.context.scene.collection.objects.link(obj)
    return obj


def _bake_occlusion(records, distance, samples):
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.device = "CPU"
    scene.cycles.samples = samples
    scene.world = bpy.data.worlds.new("world")
    scene.world.light_settings.distance = distance
    scene.render.bake.target = "VERTEX_COLORS"
    for r in records:
        r["object"].hide_render = r["kind"] == "glass"
    for r in records:
        if r["kind"] == "glass":
            continue
        bpy.ops.object.select_all(action="DESELECT")
        r["object"].select_set(True)
        bpy.context.view_layer.objects.active = r["object"]
        bpy.ops.object.bake(type="AO", target="VERTEX_COLORS")
        data = np.zeros(len(r["tris"]) * 3 * 4, np.float32)
        r["object"].data.color_attributes["occlusion"].data.foreach_get("color", data)
        ao = data.reshape(-1, 3, 4)[..., 0]
        # Corners that share a vertex and a normal must agree, or faces show their triangles.
        tris = r["tris"].reshape(-1)
        key = np.concatenate([tris[:, None], np.round(r["normals"].reshape(-1, 3) * 20).astype(int)], 1)
        _, inverse = np.unique(key, axis=0, return_inverse=True)
        inverse = inverse.reshape(-1)
        total = np.bincount(inverse, ao.reshape(-1))
        ao = (total / np.bincount(inverse))[inverse].reshape(-1, 3)
        r["colours"][..., 0] = np.clip(ao, 0, 1)
        mask = r["object"].data.color_attributes["mask"]
        mask.data.foreach_set("color", r["colours"].reshape(-1).astype(np.float32))


def _bake_spill(records, gain, copies, sources=None):
    """Light from glowing faces on the alien surfaces near them, without shadows, into G.

    Those surfaces show no wear, so the channel is free. Stored as a square root, which keeps
    the dark end smooth in 8 bits. Solids in `Geo.painted` keep the light they were given.
    """
    hull = [r for r in records if r["kind"] == "hull"]
    places, facing, power = [], [], []
    for r in hull:
        packed = np.round(r["colours"][:, 0, 2] * 255).astype(int)
        lit = r["colours"][..., 3].max(1) > 0.02
        if sources is not None:
            lit &= np.isin(packed // 16 + STRIP, sources)
        if not lit.any():
            continue
        corners = r["game"][r["tris"][lit]]
        cross = np.cross(corners[:, 1] - corners[:, 0], corners[:, 2] - corners[:, 0])
        area = np.linalg.norm(cross, axis=1) / 2
        # The plasma of a heart is dark in most places.
        strength = np.where(packed[lit] // 16 == HEART - STRIP, 0.35, 1.0)
        place, normal = corners.mean(1), r["normals"][lit].mean(1)
        shine = r["colours"][lit, :, 3].mean(1) * area * strength
        if FINE:
            # Small faces of one light that lie together shine as one, or this takes minutes.
            cell = np.concatenate([r["isle"][lit][:, None], np.floor(place / (FINE * (60 if os.environ.get("DRAFT") else 16))).astype(int)], 1)
            _, group = np.unique(cell, axis=0, return_inverse=True)
            group = group.reshape(-1)
            total = np.bincount(group, shine)
            share = shine / np.maximum(total[group], 1e-12)
            place, normal = (np.stack([np.bincount(group, x[:, k] * share) for k in range(3)], -1) for x in (place, normal))
            shine = total
        for m in (np.eye(4), *(m for source, m in copies.values() if source == r["name"])):
            places.append(place @ m[:3, :3].T + m[:3, 3])
            facing.append(normal @ m[:3, :3].T)
            power.append(shine)
    if not places:
        return
    places, facing, power = np.concatenate(places), unit(np.concatenate(facing)), np.concatenate(power)
    for r in hull:
        code = np.round(r["colours"][:, 0, 2] * 255).astype(int) // 16
        takes = np.isin(code, (SHELL, SINEW, HORN)) & (r["colours"][..., 3].max(1) < 0.02)
        by_hand = np.where(r["painted"][:, None], r["colours"][..., 1], 0)[takes]
        r["colours"][takes, :, 1] = by_hand
        corner = r["tris"][takes].reshape(-1)
        if not len(corner):
            continue
        point, normal = r["game"][corner], r["normals"][takes].reshape(-1, 3)
        key = np.concatenate([corner[:, None], np.round(normal * 16).astype(int)], 1)
        _, first, back = np.unique(key, axis=0, return_index=True, return_inverse=True)
        point, normal = point[first].astype(np.float32), normal[first].astype(np.float32)

        def light(part):
            total = np.zeros(len(part), np.float32)
            p, n = point[part], normal[part]
            for i in range(0, len(places), 64):
                d = places[i : i + 64][None].astype(np.float32) - p[:, None]
                square = np.sum(d * d, -1)
                inverse = 1 / np.sqrt(square + 1e-6)
                here = np.clip(np.einsum("ijk,ik->ij", d, n) * inverse, 0, 1)
                there = np.clip(-np.einsum("ijk,jk->ij", d, facing[i : i + 64].astype(np.float32)) * inverse, 0, 1)
                soft = square + power[i : i + 64][None].astype(np.float32) * 0.5
                total += np.sum(power[i : i + 64] * here * (0.25 + 0.75 * there) / (math.pi * soft), -1)
            return total

        with ThreadPoolExecutor(6) as pool:
            total = np.concatenate(list(pool.map(light, np.array_split(np.arange(len(first)), max(1, len(first) // 4000)))))
        glow = np.sqrt(np.clip(total * gain, 0, 1))
        r["colours"][takes, :, 1] = np.maximum(glow[back.reshape(-1)].reshape(-1, 3), by_hand)
