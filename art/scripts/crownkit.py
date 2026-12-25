"""Court of the Null Crown (chapter 10), on top of shipkit and citadelkit.

Eclipse and her machines are round: surfaces of revolution under curved plates of black lacquer,
every edge drawn in old gold, light only in fine lines and in the windows of many storeys. Black
outside, gilded inside, like a shrine. The same sign returns in all sizes: a black disc in a ring
of gold with short rays around it.

Round things are built in sectors of 60 degrees around the angle 0 (straight up). `six` turns the
first one to its place and copies it five times. Angles run as in the simulation, x = sin, y = cos.
"""

import math

import numpy as np
from citadelkit import lamps
from shipkit import FOIL, HIDDEN, PRIMARY, RUBBER, SECONDARY, STRIP, UPRIGHT, Curve, Geo, Surface, lathe, look, matrix, prism, rotate, unit, vec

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

    def points(self, a, b):
        a, b = np.broadcast_arrays(np.atleast_1d(np.asarray(a, float)), np.atleast_1d(np.asarray(b, float)))
        zr, t = self.zr(a), b / self.ref
        return np.stack([np.sin(t) * zr[:, 1], np.cos(t) * zr[:, 1], zr[:, 0]], -1)

    def at(self, a, b):
        a, b = np.broadcast_arrays(np.atleast_1d(np.asarray(a, float)), np.atleast_1d(np.asarray(b, float)))
        d, t = self._slope(a), b / self.ref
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
    bar(geo, p, n, width, high, code, tone, base, bevel, closed)


def bar(geo, points, normals, width, high, code=GOLD, tone=0.55, base=-0.6, bevel=None, closed=False, taper=None):
    """The same along any points in space; `normals` is the side it stands up to."""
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
    spots = np.array(spots, float)
    p, n = surface.at(spots[:, 0], spots[:, 1])
    p = p + n * lift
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
    rim = [(-0.10 * r, 1.0 * r), (0.06 * r, 1.0 * r), (0.12 * r, 0.95 * r), (0.12 * r, 0.88 * r), (0.05 * r, 0.85 * r), (0.05 * r, 0.80 * r), (0.09 * r, 0.78 * r)]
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
        outline = [(-w, -w), *((long * u, s - h) for u, s, h in zip(x, sway, half)), *((long * u, s + h) for u, s, h in zip(x[::-1], sway[::-1], half[::-1])), (-w, w)]
    prism(geo, outline, thick, m, min(thick, wide) * 0.22, code, tone=tone, taper=0.0)


def ball(geo, centre, radius, code, emit=1.0, sides=32, rings=17, squash=1.0):
    """Sphere, for hearts and orbs."""
    t = np.linspace(-math.pi / 2 + 0.03, math.pi / 2 - 0.03, rings)
    lathe(geo, [(radius * math.sin(x) * squash, radius * math.cos(x)) for x in t], look(centre, (0, 0, 1)), sides, code, emit=[emit] * rings, cap=(False, False))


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


