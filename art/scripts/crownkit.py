"""Court of the Null Crown (chapter 10), on top of shipkit and citadelkit.

Eclipse and her machines are round: surfaces of revolution under curved plates of black lacquer,
every edge drawn in old gold, light only in fine lines and in the windows of many storeys. Black
outside, gilded inside, like a shrine. The same sign returns in all sizes: a black disc in a ring
of gold with short rays around it.

Round things are built in sectors of 60 degrees around the angle 0 (straight up). `six` turns the
first one to its place and copies it five times. Angles run as in the simulation, x = sin, y = cos.

The second half is for models with `fine`, which are seen from close by: what a goldsmith and the
builder of a cathedral would add. Mouldings, hammered flames, scrolls, stones, pointed windows between
columns, leaves, statues. `bar` and `trim` get their moulded section by themselves there.
"""

import math
from contextlib import contextmanager

import finekit
import numpy as np
import shipkit
from citadelkit import lamps
from shipkit import (
    FOIL, HIDDEN, LENS, PRIMARY, RUBBER, SECONDARY, STRIP, UPRIGHT, Curve, Geo, Surface, lathe, look, matrix, pipe, plate, prism, rotate, unit, vec,
)  # fmt: skip

GOLD, BLACK, LEAF = PRIMARY, SECONDARY, FOIL
DEGREE = 180 / math.pi  # as the `ref` of a Round: its b runs in degrees


class Round(Surface):
    """Surface of revolution around z. a runs in metres along a profile of (z, radius), b around it, in
    metres at the radius `ref`. `outward` is a (z, radius) direction on the side where one stands."""

    eps = (0.02, 0.02)

    def __init__(self, profile, ref, outward=(0, 1), smooth=True):
        self.profile = np.array(profile, float)
        steps = np.linalg.norm(np.diff(self.profile, axis=0), axis=1)
        self.s = np.concatenate([[0], np.cumsum(steps)])
        self.length, self.ref = float(self.s[-1]), float(ref)
        self.curve = Curve(self.s, self.profile) if smooth else None
        d = self._slope(np.array([self.length / 2]))[0]
        self.side = 1.0 if -d[1] * outward[0] + d[0] * outward[1] > 0 else -1.0

    def zr(self, a):
        a = np.atleast_1d(np.asarray(a, float))
        if self.curve is not None:
            return self.curve(a)
        return np.stack([np.interp(a, self.s, self.profile[:, k]) for k in (0, 1)], -1)

    def _slope(self, a):
        a = np.clip(a, 0.03, self.length - 0.03)
        return unit(self.zr(a + 0.02) - self.zr(a - 0.02))

    def angle(self, a, b):
        return b / self.ref

    def points(self, a, b):
        a, b = np.broadcast_arrays(np.atleast_1d(np.asarray(a, float)), np.atleast_1d(np.asarray(b, float)))
        zr, t = self.zr(a), self.angle(a, b)
        return np.stack([np.sin(t) * zr[:, 1], np.cos(t) * zr[:, 1], zr[:, 0]], -1)

    def at(self, a, b):
        a, b = np.broadcast_arrays(np.atleast_1d(np.asarray(a, float)), np.atleast_1d(np.asarray(b, float)))
        d, t = self._slope(a), self.angle(a, b)
        nz, nr = -d[:, 1] * self.side, d[:, 0] * self.side
        return self.points(a, b), np.stack([np.sin(t) * nr, np.cos(t) * nr, nz], -1)

    def along(self, z):
        """Where the profile passes a z, for profiles that run one way."""
        a = np.linspace(0, self.length, 400)
        zs = self.zr(a)[:, 0]
        order = np.argsort(zs)
        return float(np.interp(z, zs[order], a[order]))

    def metres(self, a):
        """Metres of one unit of b at a."""
        return float(self.zr(a)[0, 1]) / self.ref


def spin(degrees):
    """Turns clockwise, in the way the angles of the simulation run."""
    return rotate("z", -degrees)


def turned(geo, m):
    geo.v = [m[:3, :3] @ p + m[:3, 3] for p in geo.v]
    return geo


def six(model, name, tail="", start=30.0, count=6):
    """Brings `<name>_1<tail>`, built around the angle 0, to its place and adds the other copies."""
    source = f"{name}_1{tail}"
    turned(model.parts[source], spin(start))
    if source in model.pivots:
        model.pivots[source] = spin(start)[:3, :3] @ model.pivots[source]
    for k in range(1, count):
        model.copy(f"{name}_{k + 1}{tail}", source, spin(360 / count * k))


# --- lines and bars -------------------------------------------------------------------------


def trim(geo, surface, path, width, high, code=GOLD, tone=0.55, base=-0.6, bevel=None, step=None, closed=False):
    """Forged bar that follows a line of (a, b) points over a surface: the gold along every edge."""
    path = np.array(path, float)
    if step:
        fine = [path[0]]
        for p, q in zip(path, path[1:]):
            n = max(1, int(np.ceil(np.max(np.abs(q - p) / step))))
            fine += [p + (q - p) * (i + 1) / n for i in range(n)]
        path = np.array(fine)
    p, n = surface.at(path[:, 0], path[:, 1])
    if finekit.on():
        sweep(geo, p, n, moulded(width, high, base, code != BLACK), code, tone, closed)
        return
    bar(geo, p, n, width, high, code, tone, base, bevel, closed)


def bar(geo, points, normals, width, high, code=GOLD, tone=0.55, base=-0.6, bevel=None, closed=False, taper=None):
    """The same along any points in space; `normals` is the side it stands up to."""
    if finekit.on():
        sweep(geo, points, normals, moulded(width, high, base, code != BLACK), code, tone, closed, taper, back=code)
        return
    p = np.array(points, float)
    n = np.broadcast_to(np.asarray(normals, float), p.shape)
    before, after = np.roll(p, 1, 0), np.roll(p, -1, 0)
    if not closed:
        before[0], after[-1] = p[0], p[-1]
    e0, e1 = unit(p - before), unit(after - p)
    if not closed:
        e0[0], e1[-1] = e1[0], e0[-1]
    along = unit(e0 + e1)
    side = unit(np.cross(n, along))
    # Corners keep the width of the bar.
    stretch = 1 / np.maximum(np.sum(along * e1, -1), 0.5)
    k = min(width, high) * 0.3 if bevel is None else bevel
    w = width / 2
    section = [(-w, base, 0.0), (-w, high - k, 0.7), (-w + k, high, 0.9), (w - k, high, 0.9), (w, high - k, 0.7), (w, base, 0.0)]
    isle = Geo.new_isle()
    scale = np.ones(len(p)) if taper is None else np.asarray(taper, float)
    rows = [geo.verts(p + side * (x * stretch * scale)[:, None] + n * (y * scale)[:, None], wear) for x, y, wear in section]
    count = len(p)
    for i in range(count if closed else count - 1):
        j = (i + 1) % count
        for one, two in zip(rows, rows[1:]):
            geo.face((one[i], one[j], two[j], two[i]), code, isle, tone, calm=one is rows[2])
        geo.face((rows[-1][i], rows[-1][j], rows[0][j], rows[0][i]), code, isle, tone)
    if not closed:
        for i in (0, count - 1):
            geo.face([r[i] for r in rows], code, isle, tone)


def ray(geo, surface, spots, widths, emit, lift=0.0, code=STRIP):
    """Flat line of light through (a, b) points. `widths` and `emit` go with the points."""
    p, n = raised(surface, np.array(spots, float), lift)
    along = unit(np.gradient(p, axis=0))
    side = np.cross(n, along) * (np.broadcast_to(widths, len(p)) / 2)[:, None]
    emit = np.broadcast_to(emit, len(p))
    isle = Geo.new_isle()
    left, right = ([geo.vert(q, 0, float(e)) for q, e in zip(p + s * side, emit)] for s in (-1, 1))
    for i in range(len(p) - 1):
        q = (left[i], left[i + 1], right[i + 1], right[i])
        if np.dot(np.cross(geo.v[q[1]] - geo.v[q[0]], geo.v[q[2]] - geo.v[q[0]]), n[i]) > 0:  # see shipkit.decal
            q = q[::-1]
        geo.face(q, code, isle, 0.5, uv=((0, 0),) * 4, decal=0.0)


def windows(geo, surface, rng, rows, columns, size, lift, share=0.42, emit=(0.25, 0.8), patch=4.5):
    """Windows of many storeys, lit in groups. Strips instead of lamps: when she drinks her own light,
    every window goes out."""
    for a in rows:
        wave = rng.uniform(0, 2 * math.pi, 2)
        level = float(rng.uniform(0.6, 1.25)) * share
        spots = []
        for i, b in enumerate(columns):
            busy = 0.5 + 0.3 * math.sin(i * 2 * math.pi / (patch * 2.3) + wave[0]) + 0.25 * math.sin(i * 2 * math.pi / (patch * 5.1) + wave[1])
            if busy > 1 - level + float(rng.uniform(-0.12, 0.12)):
                spots.append((a, b))
        lamps(geo, surface, rng, spots, size, 1.0, emit, lift, STRIP)


# --- the sign ---------------------------------------------------------------------------------


def sun(geo, m, radius, rays=16, light=0.8, sides=28, reach=0.55, dome=0.16, wavy=False, thick=None):
    """Black disc in a ring of gold with rays around it. The z axis of `m` looks outwards."""
    r = radius
    rim = [(-0.10 * r, 1.0 * r), (0.06 * r, 1.0 * r), (0.12 * r, 0.95 * r), (0.12 * r, 0.88 * r), (0.05 * r, 0.85 * r), (0.05 * r, 0.80 * r),
           (0.09 * r, 0.78 * r)]  # fmt: skip
    ball = [(0.09 * r + dome * r * (1 - x * x), 0.78 * r * x) for x in (0.72, 0.38, 0.0)]
    lathe(geo, rim + ball, m, sides, codes=[GOLD, GOLD, GOLD, GOLD, STRIP if light else RUBBER, BLACK, BLACK, BLACK, BLACK],
          wear=[0, 0.8, 0.8, 0.6, 0, 0, 0.5, 0, 0, 0], emit=[0, 0, 0, 0, light, light, 0, 0, 0, 0], cap=(False, False))  # fmt: skip
    for i in range(rays):
        t = 2 * math.pi * i / rays
        d = vec(math.cos(t), math.sin(t), 0)
        way = m[:3, :3] @ d
        at = matrix(m[:3, 3] + way * r * 0.98, m[:3, :3] @ vec(-d[1], d[0], 0), m[:3, 2], way)
        long = r * reach * (1.0 if i % 2 == 0 else 0.62)
        flame(geo, at, long, r * 0.13, r * 0.09 if thick is None else thick, wavy and i % 2 == 1)


def flame(geo, m, long, wide, thick, wavy=False, code=GOLD, tone=0.6, steps=5):
    """One ray of a sunburst along the z axis of `m`: a spear, or a tongue of flame."""
    w = wide / 2
    if not wavy:
        outline = [(-w, -w), (0, -w), (long, -w * 0.06), (long, w * 0.06), (0, w), (-w, w)]
    else:
        x = np.linspace(0, 1, steps + 1)
        sway = np.sin(x * 2 * math.pi * 1.1) * w * 0.95 * (0.35 + 0.65 * x)
        half = w * (1 - x) ** 0.7 + w * 0.05
        outline = [(-w, -w), *((long * u, s - h) for u, s, h in zip(x, sway, half)), *((long * u, s + h) for u, s, h in zip(x[::-1], sway[::-1], half[::-1])),
                   (-w, w)]  # fmt: skip
    prism(geo, outline, thick, m, min(thick, wide) * 0.22, code, tone=tone, taper=0.0)


def ball(geo, centre, radius, code, emit=1.0, sides=32, rings=17, squash=1.0):
    """Sphere, for hearts and orbs."""
    t = np.linspace(-math.pi / 2 + 0.03, math.pi / 2 - 0.03, rings)
    lathe(geo, [(radius * math.sin(x) * squash, radius * math.cos(x)) for x in t], look(centre, (0, 0, 1)), sides, code, emit=[emit] * rings,
          cap=(False, False))  # fmt: skip


def ringed(geo, m, rows, sides=32, tone=0.5, cap=(False, False)):
    """Lathe whose rows are (z, radius, code of the band that follows, wear, light)."""
    lathe(geo, [(z, r) for z, r, *_ in rows], m, sides, codes=[row[2] for row in rows[:-1]], wear=[row[3] if len(row) > 3 else 0.0 for row in rows],
          emit=[row[4] if len(row) > 4 else 0.0 for row in rows], cap=cap, tone=tone)  # fmt: skip


def curve(points, count):
    """Smooth path through points in space, evenly spaced."""
    p = np.array(points, float)
    s = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(p, axis=0), axis=1))])
    slope = np.gradient(p, s, axis=0)
    out = []
    for x in np.linspace(0, s[-1], count):
        i = int(np.clip(np.searchsorted(s, x, "right") - 1, 0, len(s) - 2))
        h = s[i + 1] - s[i]
        f = (x - s[i]) / h
        out.append((2 * f**3 - 3 * f**2 + 1) * p[i] + (f**3 - 2 * f**2 + f) * h * slope[i] + (-2 * f**3 + 3 * f**2) * p[i + 1] + (f**3 - f**2) * h * slope[i + 1])
    return np.array(out)


def loft(geo, rings, code=BLACK, tone=0.5, ends=(True, True), wear=0.0, codes=None):
    """Closed solid between rings of points."""
    isle = Geo.new_isle()
    loops = [geo.verts(r, wear) for r in rings]
    count = len(loops[0])
    for one, two in zip(loops, loops[1:]):
        for i in range(count):
            j = (i + 1) % count
            geo.face((one[i], one[j], two[j], two[i]), codes[i] if codes else code, isle, tone)
    geo.face(loops[0], code if ends[0] else HIDDEN, isle, tone)
    geo.face(loops[-1], code if ends[1] else HIDDEN, isle, tone)


def studs(geo, surface, spots, size, high, code=LEAF, tone=0.6):
    """Cut stones on an edge: pyramids with four faces."""
    for a, b in spots:
        m = surface.frame(a, b)
        lathe(geo, [(-0.1, size), (high * 0.35, size), (high, size * 0.15)], m @ UPRIGHT, 4, code, wear=[0, 0.8, 0.9], cap=(False, True), tone=tone)




# --- for close views: surfaces and lines --------------------------------------------------------

CALM = (-13.73, -16.74, 0.4)


@contextmanager
def polished(geo, codes=(GOLD, LEAF), reach=14.0):
    """For jewellery. What is built inside the block of the given codes keeps its texture coordinates
    within `CALM`, a spot of the panel textures without seams (centre and half size in metres): gold
    gets a hammered grain, but no hatches and rivets. The spot covers `reach` metres, then it runs back."""
    face, vertex = len(geo.f), len(geo.v)
    yield geo
    if len(geo.f) == face:
        return
    at = np.array(geo.v[vertex:]) @ np.array([(0.62, 0.31), (0.31, -0.72), (0.72, 0.62)]) / reach
    at = at - at.min(0)
    uv = np.array(CALM[:2]) + (np.abs(at % 2 - 1) * 2 - 1) * CALM[2]
    uv = [tuple(p) for p in uv.tolist()]
    for i in range(face, len(geo.f)):
        if geo.flat[i] is None and geo.code[i] in codes:
            geo.uv[i] = tuple(uv[j - vertex] for j in geo.f[i])


class Swirl(Round):
    """A Round whose lines of equal b wind around the axis: `turn(a)` is added to b. For blades like
    those of an iris."""

    def __init__(self, profile, ref, outward, turn):
        self.turn = turn
        super().__init__(profile, ref, outward)

    def angle(self, a, b):
        return (b + self.turn(a)) / self.ref


def scale_of(surface, a):
    """Metres of one unit of b along a surface at each a."""
    return surface.zr(a)[:, 1] / surface.ref if isinstance(surface, Round) else np.ones(np.shape(np.atleast_1d(a)))


def chart(surface, a, b, turn=0.0):
    """Function that takes shapes in metres around a place of a surface (x along a, y along b) to its
    (a, b) coordinates. `turn` in degrees."""
    c, s = math.cos(math.radians(turn)), math.sin(math.radians(turn))

    def place(x, y):
        x, y = np.broadcast_arrays(np.asarray(x, float), np.asarray(y, float))
        u = a + x * c - y * s
        return np.stack([u, b + (x * s + y * c) / scale_of(surface, u).reshape(u.shape)], -1)

    return place


def moulded(width, high, base, rich=True):
    """Section of a bar as (x, y, wear): gold has a roll between two hollows, black a channel."""
    w, size = width / 2, min(width, high - min(base, 0))
    if size < shipkit.FINE * 3:
        return [(-w, base, 0), (-w, high * 0.55, 0), (-w * 0.45, high, 0.3), (w * 0.45, high, 0.3), (w, high * 0.55, 0), (w, base, 0)]
    if rich and size < shipkit.FINE * 9:
        half = [(1.0, base, 0), (1.0, high * 0.42, 0.3), (0.60, high * 0.62, 0.2), (0.24, high, 0.4)]
    elif rich:
        half = [(1.0, base, 0), (1.0, high * 0.36, 0.3), (0.72, high * 0.46, 0), (0.52, high * 0.78, 0.2), (0.20, high, 0.4)]
    else:
        k = min(high * 0.3, w * 0.35)
        half = [(1.0, base, 0), (1.0, high - k, 0.7), (1.0 - k / w, high, 0.8), (0.46, high, 0.4), (0.36, high - min(k, high * 0.3) * 0.9, 0)]
    return [(-x * w, y, e) for x, y, e in half] + [(x * w, y, e) for x, y, e in half[::-1]]


def sweep(geo, points, normals, section, code=GOLD, tone=0.55, closed=False, scale=None, codes=None, back=None):
    """Takes a section of (x aside, y up, wear) along a path. `scale` changes its size on the way: one
    number for each point, or two for aside and up. What stands free needs `back`, the code of the side
    that otherwise lies on a surface and is left out."""
    p = np.array(points, float)
    n = np.broadcast_to(np.asarray(normals, float), p.shape)
    before, after = np.roll(p, 1, 0), np.roll(p, -1, 0)
    if not closed:
        before[0], after[-1] = p[0], p[-1]
    e0, e1 = unit(p - before), unit(after - p)
    if not closed:
        e0[0], e1[-1] = e1[0], e0[-1]
    along = unit(e0 + e1)
    side = unit(np.cross(n, along))
    stretch = 1 / np.maximum(np.sum(along * e1, -1), 0.5)
    size = np.asarray(1.0 if scale is None else scale, float)
    size = size if size.ndim == 2 else np.stack([np.broadcast_to(size, len(p))] * 2, -1)
    isle = Geo.new_isle()
    rows = [geo.verts(p + side * (x * stretch * size[:, 0])[:, None] + n * (y * size[:, 1])[:, None], wear) for x, y, wear in section]
    count = len(p)
    for i in range(count if closed else count - 1):
        j = (i + 1) % count
        for k, (one, two) in enumerate(zip(rows, rows[1:])):
            geo.face((one[i], one[j], two[j], two[i]), codes[k] if codes else code, isle, tone)
        geo.face((rows[-1][i], rows[-1][j], rows[0][j], rows[0][i]), HIDDEN if back is None else back, isle, tone)
    if not closed:
        for i in (0, count - 1):
            geo.face([r[i] for r in rows], code, isle, tone)


def raised(surface, path, lift=0.0):
    """Points and normals along a path of (a, b), `lift` metres above the surface: a number, or a
    function of (a, b) as for `plate`."""
    path = np.asarray(path, float)
    p, n = surface.at(path[:, 0], path[:, 1])
    high = lift(path[:, 0], path[:, 1]) if callable(lift) else np.full(len(p), float(lift))
    return p + n * high[:, None], n


def thread(geo, surface, path, width, high, code=LEAF, tone=0.6, scale=None, closed=False, base=-0.05, lift=0.0, flat=0.0):
    """Inlaid wire: a ridge with two faces, so that one of them always catches some light. `flat` is
    the share of its width that is level, for what is only seen from straight ahead."""
    p, n = raised(surface, path, lift)
    w = width / 2
    top = [(-w * flat, high, 0.2), (w * flat, high, 0.2)] if flat else [(0, high, 0.2)]
    sweep(geo, p, n, [(-w, base, 0), *top, (w, base, 0)], code, tone, closed, scale)


def coil(kind="s", count=26, tight=1.35):
    """Line of a scroll as (x, y), of length 1 from end to end along x. "c" winds up on one side,
    "s" on both sides in turn, "f" is a tendril that winds up at its end only."""
    u = np.linspace(-1, 1, count) if kind != "f" else np.linspace(0, 1, count)
    s = np.sign(u) * (1 - (1 - np.abs(u)) ** 1.6)  # more points where it winds
    bend = {"c": lambda t: np.abs(t) ** 3.2, "s": lambda t: np.sign(t) * np.abs(t) ** 2.6, "f": lambda t: t**2.4}[kind](s)
    heading = np.concatenate([[0], np.cumsum((bend[1:] + bend[:-1]) / 2 * np.diff(s))]) * tight * 2 * math.pi * 3.2
    way = np.stack([np.cos(heading), np.sin(heading)], -1)
    p = np.concatenate([[(0, 0)], np.cumsum((way[1:] + way[:-1]) / 2 * np.diff(s)[:, None], 0)])
    if kind == "f":
        return p / np.max(np.abs(p))
    p = p - p.mean(0)
    axis = p[-1] - p[0] if kind == "s" else way[count // 2]
    c, d = unit(axis)
    p = p @ np.array([(c, -d), (d, c)])
    return p / np.ptp(p[:, 0])


def scroll(geo, surface, a, b, size, turn=0.0, kind="s", flip=False, width=0.4, high=0.25, code=LEAF, tone=0.6, tight=1.5, count=26, lift=0.0, flat=0.0):
    """Scrollwork laid into a surface. `size` is its length in metres."""
    line = coil(kind, count, tight) * size * (1, -1 if flip else 1)
    path = chart(surface, a, b, turn)(line[:, 0], line[:, 1])
    t = np.linspace(-1, 1, count) if kind != "f" else np.linspace(0, 1, count)
    thread(geo, surface, path, width, high, code, tone, 1.15 - 0.75 * np.abs(t) ** 1.5, lift=lift, flat=flat)


# --- for close views: solids --------------------------------------------------------------------


def curved(geo, grid, thick, out, code=BLACK, inner=None, edge=None, tone=0.5, wear=0.0, paint=None):
    """Curved plate under a sheet of points (rows x columns x 3). `out` is about the way it faces,
    `thick` may differ from point to point, `paint(row)` gives rows of the outside a code of their own."""
    g = np.asarray(grid, float)
    n = unit(np.cross(np.gradient(g, axis=0), np.gradient(g, axis=1)))
    n = n * (1.0 if np.sum(n * out) > 0 else -1.0)
    low = g - n * np.broadcast_to(np.asarray(thick, float), g.shape[:2])[..., None]
    isle = Geo.new_isle()
    top, under = ([geo.verts(row, w) for row in sheet] for sheet, w in ((g, wear), (low, 0.0)))
    for i, (one, two) in enumerate(zip(top, top[1:])):
        geo.strip(one, two, paint(i) if paint else code, isle, tone, closed=False)
    for one, two in zip(under, under[1:]):
        geo.strip(one, two, code if inner is None else inner, isle, tone, closed=False)
    rim = lambda s: [*s[0], *(row[-1] for row in s[1:]), *s[-1][-2::-1], *(row[0] for row in s[-2:0:-1])]  # noqa: E731
    geo.strip(rim(top), rim(under), code if edge is None else edge, isle, tone)


def tongue(geo, m, long, wide, thick, sway=0.0, lean=0.0, code=LEAF, tone=0.55, steps=12, core=None, twist=0.0, phase=0.0, until=1.0):
    """Flame hammered out of a bar, along the z axis of `m`: a ridge on both faces, hollow between the
    ridge and the edge, tapering to nothing. `sway` is how far it swings aside, `lean` how far it bends
    towards -y at the tip, both as shares of its length. `core` paints the hollows, `until` breaks it off
    at that share of its length."""
    x = np.linspace(0, 1, steps + 1) ** 0.9 * until
    line = np.stack([np.sin(x * 2 * math.pi * 1.12 + phase) * sway * long * (0.30 + 0.70 * x), -lean * long * x**2.2, long * x], -1)
    line[:, 0] -= line[0, 0]
    along = unit(np.gradient(line, axis=0))
    side = unit(np.cross(vec(0, 1, 0), along))
    up = np.cross(along, side)
    turn = np.radians(twist) * x
    side, up = side * np.cos(turn)[:, None] + up * np.sin(turn)[:, None], up * np.cos(turn)[:, None] - side * np.sin(turn)[:, None]
    belly = 0.72 + 0.40 * np.sin(np.clip(x * 1.9, 0, 1) * math.pi) if sway else np.ones(steps + 1)
    half = wide / 2 * np.maximum((1 - x) ** 0.72 * belly, 0.02)
    ridge = thick / 2 * np.maximum((1 - x) ** 0.6, 0.03)
    isle, loops = Geo.new_isle(), []
    section = ((1, 0), (0.40, 0.36), (0, 1), (-0.40, 0.36), (-1, 0), (-0.40, -0.36), (0, -1), (0.40, -0.36))
    for i in range(steps + 1):
        ring = np.array([line[i] + side[i] * u * half[i] + up[i] * v * ridge[i] for u, v in section])
        loops.append(geo.verts(ring @ m[:3, :3].T + m[:3, 3], 0.2))
    for one, two in zip(loops, loops[1:]):
        for k in range(8):
            j = (k + 1) % 8
            geo.face((one[k], one[j], two[j], two[k]), code if core is None or k in (1, 2, 5, 6) else core, isle, tone)
    geo.face(loops[0], HIDDEN, isle)
    geo.face(loops[-1], code, isle, tone)


def leaf(geo, m, long, wide, thick, curl=1.2, code=LEAF, tone=0.55, lobes=3, rows=7, inner=None):
    """Leaf of acanthus. It grows along the z axis of `m` and curls towards y."""
    t = np.linspace(0, 1, rows)
    angle = curl * t**1.7
    step = np.stack([np.sin(angle), np.cos(angle)], -1) * long / (rows - 1)
    spine = np.concatenate([[(0, 0)], np.cumsum((step[1:] + step[:-1]) / 2, 0)])
    half = wide / 2 * np.maximum(np.sin(math.pi * np.clip(t * 0.93 + 0.07, 0, 1) ** 0.72), 0.03) * (1 + 0.16 * np.cos(t * lobes * 2 * math.pi))
    v = np.array([-1, -0.35, 0.35, 1])
    grid = np.zeros((rows, 4, 3))
    for i in range(rows):
        hollow = 0.34 * half[i] * np.abs(v) ** 1.4
        up, along = vec(0, math.cos(angle[i]), -math.sin(angle[i])), vec(0, spine[i, 0], spine[i, 1])
        grid[i] = along + vec(1, 0, 0) * (v * half[i])[:, None] + up * hollow[:, None]
    curved(geo, grid @ m[:3, :3].T + m[:3, 3], thick, m[:3, 1], code, inner, tone=tone)


def beads(geo, surface, spots, size, code=LEAF, tone=0.6, sides=8, high=0.75, lift=0.0):
    """Row of round studs."""
    for a, b in spots:
        lathe(geo, [(-0.1, size), (size * high * 0.55, size * 0.82), (size * high, 0.0)], surface.frame(a, b, lift) @ UPRIGHT, sides, code,
              cap=(False, False), tone=tone)  # fmt: skip


def rope(geo, m, radius, thick, turns, code=LEAF, tone=0.6, steps=5, sides=6):
    """Ring of twisted rope around the z axis of `m`: two strands that wind `turns` times."""
    isle, loops = Geo.new_isle(), []
    around = np.arange(sides) * 2 * math.pi / sides
    count = turns * steps
    for i in range(count):
        t = 2 * math.pi * i / count
        r = thick * (0.84 + 0.20 * np.cos(2 * around - turns * t))
        ring = np.stack([np.sin(t) * (radius + r * np.cos(around)), np.cos(t) * (radius + r * np.cos(around)), r * np.sin(around)], -1)
        loops.append(geo.verts(ring @ m[:3, :3].T + m[:3, 3], 0.2))
    for one, two in zip(loops, [*loops[1:], loops[0]]):
        geo.strip(one, two, code, isle, tone)


def jewel(geo, m, size, light=0.0, code=LEAF, stone=LENS, sides=8, squash=(1, 1), high=1.0):
    """Stone in a golden bezel, on a frame whose y axis looks outwards. `light` glows deep in it."""
    r = size
    lathe(geo, [(-0.2 * r, 1.45 * r), (0.30 * r, 1.42 * r), (0.50 * r, 1.18 * r), (0.26 * r, 0.98 * r)], m @ UPRIGHT, sides + 2, code,
          cap=(False, False), squash=squash, tone=0.6)  # fmt: skip
    if light:
        lathe(geo, [(0.26 * r, 1.0 * r), (0.70 * r * high, 0.70 * r), (0.9 * r * high, 0)], m @ UPRIGHT, sides, STRIP,
              emit=[light * 0.3, light * 0.7, light], cap=(False, False), squash=squash)  # fmt: skip
        return
    lathe(geo, [(0.26 * r, 1.0 * r), (0.70 * r * high, 0.66 * r), (0.84 * r * high, 0)], m @ UPRIGHT, sides, stone, cap=(False, False), squash=squash)


def lancet(geo, surface, a, b, high, wide, emit=0.6, turn=0.0, lift=0.0, frame=GOLD, proud=0.45, deep=0.35, tone=0.5, border=0.24, bend=False):
    """Window with a pointed arch in a moulded frame; without `emit` its glass is dark. The point looks
    along a, or where `turn` takes it. (a, b) is the middle of its sill. `lift` is the height of the wall,
    a number or a function as for `plate`; `bend` lets a tall one follow a curved wall."""
    w, f = wide / 2, wide * border
    x, y = (0, 0, 0.56, 0.83, 1.0, 0.83, 0.56), (-1, 1, 1, 0.60, 0, -0.60, -1)
    outline = chart(surface, a, b, turn)(np.array(x) * high, np.array(y) * w)
    base, rise = (0.0, lift) if callable(lift) else (lift, None)
    top = base + proud
    rings = [(0, base - 0.4, 0), (0, top - f * 0.4, 0.3), (f * 0.5, top, 0.4), (f * 1.1, top - deep - f * 0.5, 0)]
    glass = STRIP if emit else LENS
    if not bend:
        plate(geo, surface, outline, rings, frame, tone=tone, fill_code=glass, emit=emit, lift=rise)
        return
    loop, isle = plate(geo, surface, outline, rings, frame, tone=tone, lift=rise, da=high / 3, fill=False)
    geo.face(loop, HIDDEN, isle)
    x = np.linspace(0, 1, 6)
    path = chart(surface, a, b, turn)(x * (high - f * 2.4) + f, np.zeros(6))
    depth = top - deep - f * 0.4
    height = (lambda u, v: lift(u, v) + depth) if callable(lift) else depth
    ray(geo, surface, path, np.interp(x, (0, 0.55, 0.83, 1), (1, 1, 0.6, 0.02)) * (w - f) * 2, emit, height, glass)


def busy(rng, count, share, patch=4.5):
    """Which of `count` windows in a row are lit: groups, as where people are at work."""
    wave = rng.uniform(0, 2 * math.pi, 2)
    i = np.arange(count)
    level = 0.5 + 0.3 * np.sin(i * 2 * math.pi / (patch * 2.3) + wave[0]) + 0.25 * np.sin(i * 2 * math.pi / (patch * 5.1) + wave[1])
    return level > 1 - share * rng.uniform(0.7, 1.2) + rng.uniform(-0.12, 0.12, count)


def arcade(geo, surface, rng, a, b0, b1, high, pitch, lift=0.0, share=0.5, emit=(0.07, 0.24), turn=0.0, shafts=GOLD, wall=BLACK, every=1, patch=4.5, deep=1.2):
    """Storey with pointed windows between slender columns, set back under a cornice. It runs along b
    from b0 to b1; `a` is the line of its sills."""
    k = float(scale_of(surface, a)[0])
    count = max(1, round((b1 - b0) * k / pitch))
    s = -1 if turn == 180 else 1
    lo, hi = sorted((a - s * pitch * 0.25, a + s * (high + pitch * 0.35)))
    plate(geo, surface, [(lo, b0), (hi, b0), (hi, b1), (lo, b1)], [(0, lift - deep - 0.6, 0), (0, lift - deep, 0)], wall, db=9 / k, tone=0.3)
    at = np.linspace(b0, b1, count + 1)
    lit = busy(rng, count, share, patch)
    for i in range(count):
        lancet(geo, surface, a, (at[i] + at[i + 1]) / 2, high, pitch * 0.62, float(rng.uniform(*emit)) if lit[i] else 0, turn, lift - deep, wall, 0.55, 0.12,
               0.4, 0.16)  # fmt: skip
    w = pitch * 0.11
    for b in at[::every]:
        path = chart(surface, a, b, turn)(np.array([-0.2 * pitch, high * 1.02]), np.zeros(2))
        p, n = surface.at(path[:, 0], path[:, 1])
        sweep(geo, p + n * (lift - deep), n, [(-w, 0, 0), (-w, deep * 0.6, 0.2), (0, deep * 0.95, 0.4), (w, deep * 0.6, 0.2), (w, 0, 0)], shafts, 0.55)


def band(geo, m, radius, wide, deep, sides=32, code=LEAF, tone=0.6):
    """Hoop around the z axis of `m` with a ridge on its outside."""
    w, r = wide / 2, radius
    ringed(geo, m, [(-w, r - deep, code), (-w, r - deep * 0.25, code, 0.2), (-w * 0.55, r, code), (0, r + deep * 0.18, code, 0.2), (w * 0.55, r, code),
           (w, r - deep * 0.25, code, 0.2), (w, r - deep, code),
                    (-w, r - deep, code)], sides, tone)  # fmt: skip


def panes(geo, surface, rng, rows, columns, size, lift, share=0.5, emit=(0.25, 0.8), patch=4.5):
    """Small panes of light in rows along b, lit in groups: `rows` are places along a, `columns` along b,
    `size` is metres along a and b. They hang free, for a niche or a dark window behind them."""
    for a in rows:
        lit = busy(rng, len(columns), share, patch)
        for b, on in zip(columns, lit):
            if on:
                ray(geo, surface, [(a - size[0] / 2, b), (a + size[0] / 2, b)], size[1], float(rng.uniform(*emit)), lift)


def minster(geo, surface, rng, a, b, high, wide, columns=2, pane=2.4, turn=0.0, lift=0.0, share=0.75, emit=(0.25, 0.75), frame=GOLD, proud=0.7, tone=0.5):
    """Tall window of a cathedral: dark glass in a pointed frame, with many panes of which some are lit,
    a mullion and a rose of light in its head. It tells how large the wall is."""
    lancet(geo, surface, a, b, high, wide, 0, turn, lift, frame, proud, 0.55, tone, 0.13, bend=high > 14)
    where = chart(surface, a, b, turn)
    clear = wide * 0.74
    rows = max(2, int(high * 0.68 / pane))
    for i in range(rows):
        lit = busy(rng, columns, share + 0.1, 2.0)
        for j in range(columns):
            if not lit[j] and rng.random() < 0.6:
                continue
            x, y = high * 0.05 + (i + 0.5) * high * 0.68 / rows, ((j + 0.5) / columns - 0.5) * clear
            half = high * 0.68 / rows * 0.36
            ray(geo, surface, where(np.array((x - half, x + half)), np.array((y, y))), clear / columns * 0.68, float(rng.uniform(*emit)), lift + 0.22)
    p = where(np.array((high * 0.835,)), np.zeros(1))[0]
    lathe(geo, [(0.0, wide * 0.20), (0.30, wide * 0.15), (0.36, 0)], surface.frame(*p, lift + 0.1) @ UPRIGHT, 8, STRIP, emit=[emit[0], emit[1], emit[1]],
          cap=(False, False))  # fmt: skip


def lame(geo, surface, a0, a1, b0, b1, rise=1.2, dome=0.5, point=0.0, high=0.8, tone=0.42, da=11.0, db=None, wire=0.55):
    """Plate of armour that lies over the next one like the scales of a gauntlet: low at a0, raised by
    `rise` at a1, domed across. `point` metres draw its free edge out to a gothic arch; `wire` is the
    golden line along that edge."""
    k = float(scale_of(surface, (a0 + a1) / 2)[0])
    middle, half = (b0 + b1) / 2, (b1 - b0) / 2
    if point:
        rear = [(a1 - point, b1), (a1 - point * 0.42, middle + half * 0.68), (a1 - point * 0.12, middle + half * 0.30), (a1, middle),
                (a1 - point * 0.12, middle - half * 0.30),
                (a1 - point * 0.42, middle - half * 0.68), (a1 - point, b0)]  # fmt: skip
    else:
        rear = [(a1, b1), (a1, b0)]
    lift = lambda a, b: rise * np.clip((np.asarray(a) - a0) / (a1 - a0), 0, 1) ** 1.4 + dome * (1 - np.clip(np.abs(np.asarray(b) - middle) / half, 0, 1) ** 2)  # noqa: E731
    rings = [(0, -1.4, 0), (0, high - 0.5, 0.5), (0.65, high, 0.6)]
    plate(geo, surface, [(a0, b0), (a0, b1), *rear], rings, BLACK, da=da, db=db or 12 / k, tone=tone, lift=lift)
    if wire:
        ends = rear if point else [(a1, b1), (a1, middle), (a1, b0)]
        inner = [(a - 1.5, middle + (b - middle) * (1 - 1.4 / (half * k))) for a, b in ends]
        thread(geo, surface, inner, wire, 0.32, GOLD, lift=lambda a, b: lift(a, b) + high)


def crockets(geo, points, normals, size, code=GOLD, steps=5):
    """Hooks of leaves along a ridge, as on the spires of cathedrals. They lean the way the points run."""
    p, n = np.asarray(points, float), np.asarray(normals, float)
    way = unit(np.gradient(p, axis=0))
    for q, up, along in zip(p, np.broadcast_to(n, p.shape), way):
        up = unit(up - along * np.dot(up, along))
        side = np.cross(up, along)
        tongue(geo, matrix(q, side, unit(along * 0.6 - up * 0.8), unit(up * 0.6 + along * 0.8)), size * 1.7, size * 0.75, size * 0.6, 0.0, -0.38, code, 0.55,
               steps)  # fmt: skip


def finial(geo, m, high, size, code=LEAF, sides=8):
    """Turned point on top of something, along the z axis of `m`."""
    r = size
    lathe(geo, [(-0.05 * high, 0.95 * r), (0.04 * high, 0.95 * r), (0.11 * high, 0.42 * r), (0.20 * high, 0.88 * r), (0.29 * high, 0.94 * r),
          (0.41 * high, 0.34 * r), (0.45 * high, 0.50 * r),
                (0.49 * high, 0.28 * r), (high, 0.02 * r)], m, sides, code, cap=(False, True), tone=0.55)  # fmt: skip


def herald(geo, m, high, robe=BLACK, gold=LEAF, wings=True):
    """Statue of a robed figure with a halo, as they stand on her walls. y of `m` is up, z where it looks."""
    h, sides = high, 10
    t = np.arange(sides) * 2 * math.pi / sides
    turn = m @ rotate("x", -90)  # the figure grows along z
    isle, loops = Geo.new_isle(), []
    for z, r, folds, deep in ((0.02, 0.170, 0.30, 0.9), (0.16, 0.135, 0.24, 0.9), (0.40, 0.104, 0.12, 0.8), (0.57, 0.088, 0.0, 0.7), (0.70, 0.116, 0.0, 0.6),
                              (0.765, 0.110, 0.0, 0.55),
                              (0.80, 0.036, 0.0, 1.0)):  # fmt: skip
        ring = r * h * (1 + folds * np.cos(t * 5))
        loops.append(geo.verts(np.stack([np.cos(t) * ring, np.sin(t) * ring * deep, np.full(sides, z * h)], -1) @ turn[:3, :3].T + turn[:3, 3], 0.3))
    for one, two in zip(loops, loops[1:]):
        geo.strip(one, two, robe, isle, 0.55)
    geo.face(loops[0], HIDDEN, isle)
    geo.face(loops[-1], robe, isle)
    at = lambda x, y, z: (m @ np.array([x * h, y * h, z * h, 1]))[:3]  # noqa: E731
    lathe(geo, [(0, 0.19 * h), (0.02 * h, 0.19 * h), (0.035 * h, 0.17 * h)], turn, 8, gold, cap=(False, True), tone=0.5)
    # Head under a tall crown, and the disc behind it
    lathe(geo, [(0.785 * h, 0.030 * h), (0.825 * h, 0.046 * h), (0.872 * h, 0.040 * h)], turn, 8, robe, cap=(False, False))
    lathe(geo, [(0.866 * h, 0.042 * h), (0.880 * h, 0.050 * h), (1.0 * h, 0.004 * h)], turn, 8, gold, cap=(False, False))
    halo = look(at(0, 0.845, -0.05), m[:3, 2], m[:3, 1])
    lathe(geo, [(-0.006 * h, 0.105 * h), (0, 0.128 * h), (0.006 * h, 0.105 * h), (-0.006 * h, 0.105 * h)], halo, 16, gold, cap=(False, False))
    for k in range(8):
        a, b, c = ((halo @ rotate("z", 45 * k + 22.5) @ np.array([x * h, y * h, 0, 1]))[:3] for x, y in ((0.12, -0.014), (0.21, 0), (0.12, 0.014)))
        loft(geo, [[a, b, c], [p + m[:3, 2] * 0.008 * h for p in (a, b, c)]], gold)
    # Both hands on a staff that carries the same sign
    pipe(geo, [at(0, 0.0, 0.15), at(0, 1.08, 0.13)], 0.012 * h, 6, gold)
    lathe(geo, [(-0.01 * h, 0.034 * h), (0.0, 0.046 * h), (0.01 * h, 0.034 * h), (0.012 * h, 0)], look(at(0, 1.10, 0.13), m[:3, 2], m[:3, 1]), 10, gold,
          cap=(True, False))  # fmt: skip
    for s in (1, -1):
        pipe(geo, [at(s * 0.105, 0.735, 0.0), at(s * 0.12, 0.60, 0.06), at(s * 0.02, 0.62 + 0.03 * s, 0.14)], 0.026 * h, 6, robe, smooth=1)
        if wings:
            # Folded wings: two long feathers on each side
            for i, (reach, tip, width) in enumerate(((0.20, 0.12, 0.12), (0.27, 0.34, 0.10))):
                rows = [[(s * (0.03 + 0.4 * reach * u + v * width * (1 - 0.7 * u)), 0.74 + 0.16 * math.sin(u * 2.6) - (0.74 - tip) * u**1.5,
                        -0.07 - 0.02 * i - 0.03 * u) for v in (-0.5, 0.5)] for u in (0, 0.3, 0.65, 1)]  # fmt: skip
                curved(geo, np.array([[at(*q) for q in row] for row in rows]), 0.012 * h, -m[:3, 2], gold if i else robe, tone=0.5)


def vanes(geo, m, r0, r1, count, chord, twist, thick, code=GOLD, lean=0.35, steps=5, tone=0.5, start=0.0):
    """Blades of a turbine around the z axis of `m`: `twist` is their angle in degrees at the hub and at
    the tip, `lean` sweeps them round."""
    for k in range(count):
        rows = []
        for u in np.linspace(0, 1, steps):
            t = math.radians(start + 360 * k / count) + lean * u**1.5
            r, angle = r0 + (r1 - r0) * u, math.radians(twist[0] + (twist[1] - twist[0]) * u)
            d, w = vec(math.sin(t), math.cos(t), 0), vec(math.cos(t), -math.sin(t), 0)
            along, across = w * math.cos(angle) + vec(0, 0, 1) * math.sin(angle), w * -math.sin(angle) + vec(0, 0, 1) * math.cos(angle)
            c = chord * (0.75 + 0.35 * u)
            rows.append([d * r + along * c * x + across * thick * y for x, y in ((-0.5, 0), (-0.15, 0.5), (0.5, 0.06), (0.5, -0.06), (-0.15, -0.3))])
        loft(geo, np.array(rows) @ m[:3, :3].T + m[:3, 3], code, tone, wear=0.2)


def feathers(geo, profile, count, thick, code=BLACK, inner=None, edge=LEAF, lap=0.10, rows=6, keel=LEAF, tone=0.45, start=0.0, sharp=0.0):
    """Flaps of a nozzle that overlap like the petals of a flower, along a (z, radius) profile. Every
    second one lies `thick` further out. `sharp` draws their ends out to points, in metres."""
    P = Round(profile, DEGREE, (0, 1))
    wide = 180 / count
    for k in range(count):
        b = start + 360 * k / count
        grid = []
        for u in np.linspace(0, 1, rows):
            v = np.linspace(-1, 1, 5)
            a = P.length * u + sharp * (u**3) * (1 - np.abs(v) ** 1.5) - sharp * (u**3) * 0.5
            p, n = P.at(np.clip(a, 0, P.length + sharp), b + v * wide * (1 + (lap if k % 2 else 0.02)))
            grid.append(p + n * (thick * (1.2 if k % 2 else 0) + 0.25 * thick * (1 - v**2))[:, None])
        out = P.at(P.length / 2, b)[1][0]
        curved(geo, np.array(grid), thick, out, code, inner, edge, tone)
        if keel is not None and k % 2:
            u = np.linspace(0.06, 0.94, 4)
            p, n = P.at(P.length * u, np.full(4, b))
            sweep(geo, p + n * thick * 1.42, n, [(-thick * 0.8, -0.2, 0), (0, thick * 0.6, 0.3), (thick * 0.8, -0.2, 0)], keel, 0.6)


def emblem(geo, m, radius, rays=16, light=0.8, reach=0.6, sides=26, blades=7, dome=0.10):
    """The sign of the court for close views: a black disc of overlapping blades, a line of light around
    it, a golden rim, and flames. The z axis of `m` looks outwards."""
    r = radius
    ringed(geo, m, [(-0.12 * r, 1.02 * r, BLACK), (0.02 * r, 1.02 * r, GOLD, 0.2), (0.05 * r, 0.985 * r, GOLD), (0.10 * r, 0.955 * r, GOLD, 0.2),
           (0.125 * r, 0.925 * r, GOLD, 0.2), (0.10 * r, 0.895 * r, GOLD),
                    (0.03 * r, 0.868 * r, STRIP if light else RUBBER, 0, light), (0.03 * r, 0.815 * r, GOLD, 0, light), (0.085 * r, 0.785 * r, GOLD, 0.2),
                    (0.06 * r, 0.755 * r, BLACK), (0.05 * r + dome * r * 0.75, 0.38 * r, BLACK),
                    (0.05 * r + dome * r, 0, BLACK)], sides, 0.5)  # fmt: skip
    face = Round([(0.075 * r, 0.735 * r), (0.055 * r + dome * r * 0.75, 0.38 * r), (0.055 * r + dome * r, 0.10 * r)], DEGREE, (1, 0))
    local = Geo()
    for k in range(blades):
        # Each blade is raised at one edge and dives under the next one.
        b0, b1 = 360 * k / blades, 360 * (k + 1.12) / blades
        grid = []
        for a in np.linspace(0, face.length, 5):
            p, n = face.at(np.full(3, a), 62 * (a / face.length) ** 1.3 + np.linspace(b0, b1, 3))
            grid.append(p + n * (np.linspace(0.03, 0.0, 3) * r)[:, None])
        curved(local, np.array(grid), 0.02 * r, vec(0, 0, 1), BLACK, tone=0.35 + 0.1 * (k % 3))
        sweep(local, [row[0] for row in grid], (0, 0, 1), [(-0.014 * r, -0.01 * r, 0), (0, 0.016 * r, 0.3), (0.014 * r, -0.01 * r, 0)], GOLD, 0.6,
              scale=np.linspace(1, 0.5, 5))  # fmt: skip
    jewel(local, matrix(vec(0, 0, 0.05 * r + dome * r), vec(1, 0, 0), vec(0, 0, 1), vec(0, 1, 0)), 0.085 * r, light * 0.7, GOLD)
    geo.add(local, m)
    for i in range(rays):
        t = 2 * math.pi * i / rays
        way = m[:3, :3] @ vec(math.cos(t), math.sin(t), 0)
        at = matrix(m[:3, 3] + way * r * 0.98 + m[:3, 2] * 0.02 * r, m[:3, :3] @ vec(-math.sin(t), math.cos(t), 0), m[:3, 2], way)
        tongue(geo, at, r * reach * (1.0 if i % 2 == 0 else 0.62), r * 0.17, r * 0.12, 0.09 if i % 2 else 0.0, 0.0, GOLD, 0.55, 5 if i % 2 else 2)
