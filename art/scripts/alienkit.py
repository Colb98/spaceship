"""Shapes of the alien fleet, on top of shipkit.

Nothing on an alien ship is straight. Bodies and limbs are sweeps along curves, covered by
shells that overlap like the segments of a crustacean: each one starts under the lip of its
neighbour and flares over the next. Dark sinew shows between them and light leaks out.
"""

import math

import finekit
import numpy as np
import shipkit
from shipkit import (
    ENGINE, HEART, HIDDEN, HORN, LENS, MACHINERY, SHELL, SINEW, STRIP, Curve, Geo, Surface, lathe, look, plate, unit, vec,
)  # fmt: skip
from stationkit import quad


class Sweep(Surface):
    """Limb along a smooth path. a runs 0..1 from root to tip, b 0..1 around the section.

    `stations` lists (point, half width, half height). `keel` sharpens the section from an
    ellipse (1) to a blade with two edges (2 and more). `up` is the direction of the height.
    """

    eps = (1e-3, 1e-3)

    def __init__(self, stations, up=(0, 1, 0), keel=1.4, roll=0.0):
        self.path = np.array([s[0] for s in stations], float)
        self.size = np.array([[s[1], s[2]] for s in stations], float)
        steps = np.linalg.norm(np.diff(self.path, axis=0), axis=1)
        self.length = float(steps.sum())
        self.t = np.concatenate([[0], np.cumsum(steps)]) / self.length
        self.up, self.keel, self.roll = unit(up), keel, roll

    def _spline(self, values, a):
        """Catmull-Rom through the stations, clamped at the ends."""
        t = np.clip(a, 0, 1)
        i = np.clip(np.searchsorted(self.t, t, "right") - 1, 0, len(self.t) - 2)
        h = (self.t[i + 1] - self.t[i])[:, None]
        slope = np.gradient(values, self.t, axis=0)
        f = ((t - self.t[i])[:, None]) / h
        return (
            (2 * f**3 - 3 * f**2 + 1) * values[i] + (f**3 - 2 * f**2 + f) * h * slope[i]
            + (-2 * f**3 + 3 * f**2) * values[i + 1] + (f**3 - f**2) * h * slope[i + 1]
        )  # fmt: skip

    def centre(self, a):
        return self._spline(self.path, np.atleast_1d(np.asarray(a, float)))

    def axes(self, a):
        a = np.atleast_1d(np.asarray(a, float))
        tangent = unit(self.centre(np.minimum(a + 1e-3, 1)) - self.centre(np.maximum(a - 1e-3, 0)))
        side = unit(np.cross(np.tile(self.up, (len(a), 1)), tangent))
        up = np.cross(tangent, side)
        if self.roll:
            c, s = np.cos(np.radians(self.roll) * a)[:, None], np.sin(np.radians(self.roll) * a)[:, None]
            side, up = side * c + up * s, up * c - side * s
        return tangent, side, up

    def points(self, a, b, scale=1.0):
        a, b = np.atleast_1d(np.asarray(a, float)), np.atleast_1d(np.asarray(b, float))
        _, side, up = self.axes(a)
        size = np.maximum(self._spline(self.size, a), 0.004)
        angle = b * 2 * math.pi
        x = np.cos(angle)
        y = np.sign(np.sin(angle)) * np.abs(np.sin(angle)) ** self.keel
        return self.centre(a) + side * (x * size[:, 0] * scale)[:, None] + up * (y * size[:, 1] * scale)[:, None]

    def at(self, a, b):
        p, n = super().at(a, b)
        outward = p - self.centre(np.atleast_1d(np.asarray(a, float)))
        flip = np.sign(np.sum(n * outward, -1, keepdims=True))
        return p, n * np.where(flip == 0, 1, flip)

    def ring(self, a, count, scale=1.0):
        b = np.arange(count) / count
        return self.points(np.full(count, a), b, scale)


class Blade(Surface):
    """Thin organic wing, fin or shell plate, given by its two edges.

    `stations` lists (leading edge, trailing edge, thickness[, camber]) from root to tip; the
    edges are smooth curves through them. a runs 0..1 from root to tip. b runs around the
    section: 0 is the leading edge, 0.25 the middle of the top, 0.5 the trailing edge, 0.75 the
    middle of the underside. `keel` above 1 sharpens the edges, `camber` lifts the middle.
    `ring` and `centre` make it a drop-in for Sweep in `core`, `shells` and `band`.
    """

    eps = (1e-3, 1e-3)

    def __init__(self, stations, up=(0, 1, 0), keel=1.25, front=0.25):
        stations = [(*s, 0.0) if len(s) == 3 else s for s in stations]
        middle = np.array([(vec(*s[0]) + vec(*s[1])) / 2 for s in stations])
        steps = np.linalg.norm(np.diff(middle, axis=0), axis=1)
        self.length = float(steps.sum())
        self.t = np.concatenate([[0], np.cumsum(steps)]) / self.length
        self.curve = Curve(self.t, np.array([[*s[0], *s[1], s[2], s[3]] for s in stations], float))
        self.up, self.keel, self.front = unit(up), keel, front

    def _frame(self, a):
        a = np.clip(np.atleast_1d(np.asarray(a, float)), 0, 1)
        row = self.curve(a)
        le, te = row[:, 0:3], row[:, 3:6]
        ahead, behind = self.curve(np.minimum(a + 2e-3, 1)), self.curve(np.maximum(a - 2e-3, 0))
        along = (ahead[:, 0:3] + ahead[:, 3:6] - behind[:, 0:3] - behind[:, 3:6]) / 2
        up = unit(np.cross(te - le, along))
        up = up * np.where(up @ self.up < 0, -1, 1)[:, None]
        return le, te, np.maximum(row[:, 6], 0.004), row[:, 7], up

    def centre(self, a):
        le, te, _, camber, up = self._frame(a)
        return (le + te) / 2 + up * camber[:, None]

    def points(self, a, b, scale=1.0):
        a, b = np.broadcast_arrays(np.atleast_1d(np.asarray(a, float)), np.atleast_1d(np.asarray(b, float)))
        le, te, thick, camber, up = self._frame(a)
        t = b * 2 * math.pi
        x, y = -np.cos(t) * scale, np.sin(t)
        lift = np.sign(y) * np.abs(y) ** self.keel * (1 - self.front * x) * thick / 2 * scale + camber * (1 - x * x)
        return (le + te) / 2 + (te - le) * (x / 2)[:, None] + up * lift[:, None]

    def at(self, a, b):
        p, n = super().at(a, b)
        *_, up = self._frame(np.broadcast_to(np.atleast_1d(np.asarray(a, float)), (len(p),)))
        side = np.sin(np.broadcast_to(np.atleast_1d(np.asarray(b, float)), (len(p),)) * 2 * math.pi)
        flip = np.sign(np.sum(n * up, -1) * np.where(side < 0, -1, 1))
        return p, n * np.where(flip == 0, 1, flip)[:, None]

    def ring(self, a, count, scale=1.0):
        return self.points(np.full(count, a), np.arange(count) / count, scale)


def blade(geo, surface, count=10, steps=6, code=SHELL, tone=0.5, a0=0.0, a1=1.0, scale=1.0):
    """Closed skin of a Blade or a Sweep: one smooth plate of shell."""
    isle = Geo.new_isle()
    rings = [geo.verts(surface.ring(float(a), count, scale)) for a in np.linspace(a0, a1, steps)]
    for i in range(len(rings) - 1):
        geo.strip(rings[i], rings[i + 1], code, isle, tone)
    geo.face(rings[0], code, isle, tone)
    geo.face(rings[-1], code, isle, tone)


def facet(geo, points, outward, code, isle, emit=0.0, tone=0.5):
    """Single flat face with its own corners and its own light, for cut crystal."""
    points = [np.asarray(p, float) for p in points]
    emit = [emit] * len(points) if np.isscalar(emit) else list(emit)
    n = np.cross(points[1] - points[0], points[2] - points[0])
    if np.dot(n, outward) > 0:  # game space is left-handed, see shipkit.decal
        points, emit = points[::-1], emit[::-1]
    uv = ((0, 0),) * len(points) if code >= STRIP else None
    geo.face([geo.vert(p, 0, e) for p, e in zip(points, emit)], code, isle, tone, uv=uv, decal=0.0)


def hewn(geo, rings, code=SHELL, codes=None, tones=None, shift=(0, 0, 0)):
    """Body with flat faces and hard edges between rings of points, like flint. `codes` and
    `tones` go with the sides of the ring. Returns the rings moved by `shift`."""
    rings = [np.array(r, float) + np.asarray(shift, float) for r in rings]
    count = len(rings[0])
    for i in range(count):
        j = (i + 1) % count
        isle = Geo.new_isle()
        for one, two in zip(rings, rings[1:]):
            middle = (one.mean(0) + two.mean(0)) / 2
            quad = [one[i], one[j], two[j], two[i]]
            facet(geo, quad, sum(quad) / 4 - middle, codes[i] if codes else code, isle, 0.0, tones[i] if tones else 0.5)
    for ring, other in ((rings[0], rings[1]), (rings[-1], rings[-2])):
        facet(geo, list(ring), ring.mean(0) - other.mean(0), code, Geo.new_isle(), 0.0, 0.5)
    return rings


def crystal(geo, base, tip, radius, rng, sides=6, light=STRIP, emit=(0.05, 0.5), taper=0.8, point=0.32, spread=0.6,
            foot=0.0):  # fmt: skip
    """Raw crystal: a prism with a skew point. Every face has its own light, dim at the root and
    bright at the tip, so that it reads as cut glass lit from inside."""
    base, tip = vec(*base), vec(*tip)
    axis = tip - base
    length = np.linalg.norm(axis)
    axis = axis / length
    side = unit(np.cross(axis, (0, 1, 0) if abs(axis[1]) < 0.9 else (1, 0, 0)))
    other = np.cross(axis, side)
    start = rng.uniform(0, 2 * math.pi)
    t = start + (np.arange(sides) + rng.uniform(-0.16, 0.16, sides)) * 2 * math.pi / sides
    around = np.cos(t)[:, None] * side + np.sin(t)[:, None] * other
    r = radius * rng.uniform(0.86, 1.12, sides)[:, None]
    neck = length * (1 - point) + rng.uniform(-0.10, 0.10, sides) * length * point
    low = base + axis * foot + around * r * 0.82
    high = base + axis * neck[:, None] + around * r * taper
    isle = Geo.new_isle()
    dim, bright = emit
    for i in range(sides):
        j = (i + 1) % sides
        out = around[i] + around[j]
        k = float(rng.uniform(1 - spread, 1))
        knee = dim + (bright - dim) * 0.62
        facet(geo, [low[i], low[j], high[j], high[i]], out, light, isle, [dim * k, dim * k, knee * k, knee * k])
        k = float(rng.uniform(1 - spread, 1))
        facet(geo, [high[i], high[j], tip], out + axis, light, isle, [knee * k, knee * k, bright * k])


def cluster(geo, base, outward, length, radius, rng, count=3, emit=(0.05, 0.45), lean=0.55, light=STRIP):
    """Druse: one long crystal with smaller ones that lean away from it."""
    base, outward = vec(*base), unit(vec(*outward))
    side = unit(np.cross(outward, (0, 1, 0) if abs(outward[1]) < 0.9 else (1, 0, 0)))
    other = np.cross(outward, side)
    turn = rng.uniform(0, 2 * math.pi)
    for i in range(count):
        k = 1.0 if i == 0 else float(rng.uniform(0.38, 0.68))
        t = turn + i * 2.4
        away = side * math.cos(t) + other * math.sin(t)
        way = unit(outward + away * (0.0 if i == 0 else lean * float(rng.uniform(0.7, 1.3))))
        start = base + away * radius * (0.0 if i == 0 else 0.95) - way * radius * 0.8
        crystal(geo, start, start + way * length * k, radius * (1.0 if i == 0 else 0.45 + 0.4 * k), rng, emit=(emit[0], emit[1] * (0.6 + 0.4 * k)), light=light)


def core(geo, sweep, count=10, steps=10, scale=0.86, code=SINEW, a0=0.0, a1=1.0):
    """The flesh under the shells."""
    isle = Geo.new_isle()
    rings = [geo.verts(sweep.ring(a, count, scale)) for a in np.linspace(a0, a1, steps)]
    for i in range(len(rings) - 1):
        geo.strip(rings[i], rings[i + 1], code, isle, 0.4)
    geo.face(rings[0], code, isle)
    geo.face(rings[-1], code, isle)


def shells(geo, sweep, breaks, count=12, flare=0.13, code=SHELL, rng=None, lip=0.05, tuck=0.06, glow=False,
           end=True, light=False):  # fmt: skip
    """Overlapping segments between the breaks, flaring towards the tip side of each one.
    `light` leaves out a ring where nobody comes close."""
    ridges = 0
    if finekit.on():
        ridges = 5 if code == HORN and sweep.size.max() > shipkit.FINE * 24 else 0
        light, count = False, max(count, 11 if ridges else 8)  # fewer sides would have corners, not a curve
    for i in range(len(breaks) - 1):
        a0, a1 = breaks[i], breaks[i + 1]
        span = a1 - a0
        isle = Geo.new_isle()
        shade = 0.5 if rng is None else float(np.clip(rng.normal(0.5, 0.2), 0, 1))
        last = end and i == len(breaks) - 2
        rows = [(a0 - tuck * span, 0.90), (a0 + 0.12 * span, 1.0), (a0 + 0.55 * span, 1.0 + flare * 0.55)]
        if light:
            del rows[1]
        if last:
            rows += [(a1, 0.9)] if light else [(a0 + 0.85 * span, 1.0), (a1, 0.9)]
        else:
            rows += [(a1 - lip * span, 1.0 + flare), (a1, 1.0 + flare * 0.8), (a1 - 0.10 * span, 0.92)]
        if finekit.on():
            rows = finekit.rows_between(sweep, rows, ridges=ridges) if last else [*finekit.rows_between(sweep, rows[:-1], ridges=ridges), rows[-1]]
        rings = [geo.verts(sweep.ring(float(np.clip(a, 0, 1)), count, s)) for a, s in rows]
        charts = finekit.wrap(geo, rings) if finekit.on() else None
        for j in range(len(rings) - 1):
            under = not last and j == len(rings) - 2
            geo.strip(rings[j], rings[j + 1], SINEW if under else code, isle, shade, uv=charts and (charts[j], charts[j + 1]))
        geo.face(rings[0], HIDDEN, isle)
        geo.face(rings[-1], code if last else HIDDEN, isle)
        # Light leaks out here and there; a ring at every joint would look like decoration.
        lit = 1.0 if rng is None else rng.uniform(0, 1)
        if glow and not last and lit > 0.4:
            band(geo, sweep, a1 - 0.02 * span, a1 + 0.05 * span, count, 0.99 if finekit.on() else 0.94, emit=0.25 + 0.6 * lit)


def band(geo, sweep, a0, a1, count, scale, code=STRIP, emit=0.8):
    """Glowing ring that shows in the gap between two shells."""
    isle = Geo.new_isle()
    first = geo.verts(sweep.ring(a0, count, scale), 0, emit)
    second = geo.verts(sweep.ring(a1, count, scale), 0, emit)
    geo.strip(first, second, code, isle)
    geo.face(first, HIDDEN, isle)
    geo.face(second, HIDDEN, isle)


def spike(geo, base, tip, radius, code=SHELL, sides=6, bend=(0, 0, 0), tone=0.6):
    """Thorn with a slight curve."""
    if finekit.on():
        finekit.thorn(geo, base, tip, radius, code, bend, tone)
        return
    base, tip = vec(*base), vec(*tip)
    middle = (base + tip) / 2 + vec(*bend)
    axis = unit(tip - base)
    side = unit(np.cross(axis, (0, 1, 0) if abs(axis[1]) < 0.9 else (1, 0, 0)))
    other = np.cross(axis, side)
    t = np.arange(sides) * 2 * math.pi / sides
    circle = np.cos(t)[:, None] * side + np.sin(t)[:, None] * other
    isle = Geo.new_isle()
    rings = [geo.verts(p + circle * r) for p, r in ((base, radius), (middle, radius * 0.58), (tip, radius * 0.03))]
    geo.strip(rings[0], rings[1], code, isle, tone)
    geo.strip(rings[1], rings[2], code, isle, tone)
    geo.face(rings[0], HIDDEN, isle)
    geo.face(rings[2], code, isle, tone)


def eye(geo, position, forward, radius, light=STRIP, emit=1.0, sides=16):
    """Lidded eye: a shell rim, a black ball and a slit of light."""
    if finekit.on():
        finekit.eyeball(geo, position, forward, radius, light, emit)
        return
    m = look(position, forward)
    r = radius
    lathe(geo, [(-0.5 * r, 1.05 * r), (0.02 * r, 1.28 * r), (0.26 * r, 1.12 * r), (0.22 * r, 0.96 * r), (0.0, 0.94 * r)],
          m, sides, codes=[SHELL, SHELL, SINEW, SINEW], cap=(False, False), tone=0.7)  # fmt: skip
    ball = [(r * math.sin(x), r * 0.95 * math.cos(x)) for x in np.linspace(-0.3, 1.18, 5)]
    lathe(geo, [*ball, (r * 0.9, r * 0.42)], m, sides, LENS, cap=(False, False))
    lathe(geo, [(r * 0.2, r * 0.42), (r * 0.94, r * 0.42), (r * 1.0, r * 0.2), (r * 1.02, 0.0)], m, sides,
          codes=[HIDDEN, light, light], emit=[0.4, 0.5, emit, emit], cap=(False, False))  # fmt: skip


def maw(geo, position, aft, radius, petals=7, depth=1.0, sides=18, rng=None, plain=False,
        throat=MACHINERY, claws=SHELL, reach=1.0, light=False):  # fmt: skip
    """Living nozzle: fleshy throat, glowing gullet and a ring of claws that close over it.
    `plain` uses single thorns for the claws of small ones."""
    m = look(position, aft)
    r = radius
    lathe(geo, [(-0.9 * r, 0.9 * r), (0.0, 1.0 * r), (0.35 * r, 0.93 * r), (0.38 * r, 0.80 * r), (-0.35 * r * depth, 0.62 * r)],
          m, sides, codes=[SINEW, SINEW, SINEW, throat], cap=(False, False))  # fmt: skip
    lathe(geo, [(-1.2 * r, 0.7 * r), (-0.30 * r * depth, 0.72 * r), (-0.20 * r, 0.45 * r), (-0.24 * r, 0.0)], m, sides,
          codes=[HIDDEN, ENGINE, ENGINE], emit=[0.1, 0.12, 0.6, 1.0], cap=(False, False))  # fmt: skip
    for i in range(petals):
        jitter = 0 if rng is None else rng.uniform(-0.12, 0.12)
        t = 2 * math.pi * i / petals + jitter
        out = m[:3, 0] * math.cos(t) + m[:3, 1] * math.sin(t)
        along = m[:3, 2]
        origin = m[:3, 3]
        if plain:
            spike(geo, origin + out * r * 0.92 - along * r * 0.8, origin + out * r * 0.85 + along * r * 1.3, r * 0.34,
                  code=claws, bend=out * r * 0.42, sides=5)  # fmt: skip
            continue
        claw = Sweep(
            [
                (origin + out * r * 0.96 - along * r * 1.1, r * 0.30, r * 0.10),
                (origin + out * r * 1.20 - along * r * 0.2, r * 0.36, r * 0.13),
                (origin + out * r * 1.10 + along * r * 0.6 * reach, r * 0.24, r * 0.09),
                (origin + out * r * (1 - 0.26 * reach) + along * r * (1.25 + jitter * 2) * reach, r * 0.03, r * 0.02),
            ],
            up=out, keel=1.1,
        )  # fmt: skip
        shells(geo, claw, [0.0, 0.42, 1.0], count=8, flare=0.16, rng=rng, code=claws, light=light)


def scales(geo, surface, rows, around, rng, thick=0.5, rise=0.9, b0=0.0, b1=1.0, point=0.45, code=SHELL,
           skip=None, step=None, lights=0.0, bevel=None):  # fmt: skip
    """Armour of overlapping scales, laid like tiles: rows run along a, every other one is
    shifted by half a scale, and each scale starts under the tips of the row before.

    `skip(row, a, b)` returns True where there should be none. `lights` is the share of scales
    with a glowing pore under the tip. `around` may be a function of the row.
    """
    bevel = thick * 0.35 if bevel is None else bevel
    closed = abs(b1 - b0 - 1) < 1e-6
    for i in range(len(rows) - 1):
        start, stop = rows[i], rows[i + 1]
        span = stop - start
        count = around(i) if callable(around) else around
        width = (b1 - b0) / count
        for j in range(count + (0 if closed or i % 2 == 0 else 1)):
            middle = b0 + width * (j + (0.5 if i % 2 == 0 else 0.0))
            low, high = middle - width * 0.485, middle + width * 0.485
            if not closed:
                low, high = max(low, b0), min(high, b1)
            if high - low < width * 0.3 or (skip and skip(i, (start + stop) / 2, middle)):
                continue
            tip = float(rng.uniform(0.85, 1.15)) * point * span
            a0, a1 = start - span * 0.22, stop + tip * 0.35
            outline = [(a0, low), (a0, high), (a1 - tip, high), (a1, middle + width * rng.uniform(-0.06, 0.06)), (a1 - tip, low)]
            tall = rise * float(rng.uniform(0.75, 1.25))
            t = float(rng.uniform(0.6, 1.4)) * thick
            shade = float(np.clip(rng.normal(0.5, 0.22), 0, 1))
            if finekit.on():
                grid = {} if thick > shipkit.FINE * 4 else {"nu": 6, "nv": 5}
                finekit.shield(geo, surface, a0, a1, low, high, tip, outline[3][1], t, tall, code, shade, **grid)
            else:
                plate(geo, surface, outline, [(0, -thick * 1.5, 0), (0, t - bevel, 0.4), (bevel, t, 0.6)], code, tone=shade, db=step,
                      lift=lambda a, _b, a0=a0, a1=a1, tall=tall: tall * np.clip((a - a0) / (a1 - a0), 0, 1))  # fmt: skip
            if rng.random() < lights:
                quad(geo, surface, a1 + span * 0.10, middle, thick * 1.5, thick * 0.7, STRIP, float(rng.uniform(0.3, 0.9)), thick * 0.4)


def pores(geo, surface, spots, rng, size=0.4, code=STRIP, lift=0.1, lit=0.7, emit=(0.2, 0.8)):
    """Small lights in the skin: what windows are on a station. They give a hull its size."""
    for a, b in spots:
        if rng.random() < lit:
            wide, level = size * rng.uniform(0.6, 1.6), float(rng.uniform(*emit))
            if finekit.on():
                finekit.lens(geo, surface, a, b, (size + wide) * 0.5, code, level, lift)
            else:
                quad(geo, surface, a, b, size, wide, code, level, lift)


def organ(geo, surface, a, b, size, code=STRIP, emit=0.6, lift=0.0, sides=8, long=1.4):
    """Light organ in soft skin: a lens of light in a lip of flesh, drawn out along the body."""
    m = surface.frame(a, b, lift)
    m = np.stack([m[:, 0], m[:, 2], m[:, 1], m[:, 3]], 1)  # z outwards, y along the body
    lathe(geo, [(-size * 0.3, size * 1.35), (size * 0.16, size * 1.12), (size * 0.10, size * 0.88)], m, sides, SINEW, cap=(False, False), squash=(1, long))
    lathe(geo, [(-size * 0.2, size * 0.92), (size * 0.12, size * 0.84), (size * 0.32, 0.0)], m, sides, codes=[HIDDEN, code], emit=[emit * 0.4, emit * 0.5, emit],
          cap=(False, False), squash=(1, long))  # fmt: skip


def rib(geo, path, width, height, rng, breaks=4, count=9, up=(0, 0, 1), flare=0.10, glow=False, tip=0.25, keel=1.1,
        code=HORN):  # fmt: skip
    """Curved horn of even thickness that ends in a point: ribs, claws, tusks."""
    n = len(path)
    stations = []
    for i, p in enumerate(path):
        t = i / (n - 1)
        k = 1.0 if t < 0.55 else 1 - (1 - 0.06) * ((t - 0.55) / 0.45) ** (1 + tip * 2)
        stations.append((p, width * k, height * k))
    sweep = Sweep(stations, up=up, keel=keel)
    shells(geo, sweep, list(np.linspace(0, 1, breaks + 1)), count=count, flare=flare, rng=rng, glow=glow, code=code, light=True)
    return sweep


def seam_light(geo, surface, points, width, emit=0.8, lift=0.15, code=STRIP):
    """Glowing line that follows a surface through (a, b) points: light from inside, between
    two rows of armour."""
    if finekit.on():
        finekit.vein(geo, surface, points, width, emit, lift, code)
        return
    isle = Geo.new_isle()
    points = np.array(points, float)
    p, n = surface.at(points[:, 0], points[:, 1])
    p = p + n * lift
    along = unit(np.gradient(p, axis=0))
    side = np.cross(n, along)
    t = np.linspace(-1, 1, len(p))
    half = (width / 2 * (1 - 0.75 * np.abs(t) ** 3))[:, None]
    rows = [geo.verts(p - side * half, 0, emit * 0.6), geo.verts(p + n * width * 0.12, 0, emit), geo.verts(p + side * half, 0, emit * 0.6)]
    for a, b in zip(rows, rows[1:]):
        for i in range(len(p) - 1):
            q = (a[i], a[i + 1], b[i + 1], b[i])
            c = np.cross(geo.v[q[1]] - geo.v[q[0]], geo.v[q[2]] - geo.v[q[0]])
            if np.dot(c, n[i]) > 0:  # game space is left-handed, see shipkit.decal
                q = q[::-1]
            geo.face(q, code, isle, 0.5, uv=((0, 0),) * 4, decal=0.0)


class Vessel(Surface):
    """Body along z with a rounded-box section, for hulls and for the tunnels inside them.

    `stations` lists (z, half width, half height, middle y). `square` is 2 for an ellipse and
    grows towards a box. a is z itself, b runs 0..1 around: 0 right, 0.25 top, 0.5 left. With
    `inside` the normals look inwards.
    """

    eps = (0.05, 1e-3)

    def __init__(self, stations, square=3.2, inside=False):
        stations = sorted(stations)
        self.curve = Curve([s[0] for s in stations], np.array([s[1:] for s in stations], float))
        self.square, self.inside = square, inside
        self.z0, self.z1 = stations[0][0], stations[-1][0]

    def points(self, a, b, scale=1.0):
        a, b = np.atleast_1d(np.asarray(a, float)), np.atleast_1d(np.asarray(b, float))
        a, b = np.broadcast_arrays(a, b)
        size = self.curve(np.clip(a, self.z0, self.z1))
        t = b * 2 * math.pi
        c, s, n = np.cos(t), np.sin(t), self.square
        r = (np.abs(c) ** n + np.abs(s) ** n) ** (-1 / n) * scale
        return np.stack([c * r * size[:, 0], s * r * size[:, 1] + size[:, 2], a], -1)

    def at(self, a, b):
        p, n = super().at(a, b)
        a = np.broadcast_to(np.atleast_1d(np.asarray(a, float)), (len(p),))
        middle = np.stack([np.zeros(len(p)), self.curve(np.clip(a, self.z0, self.z1))[:, 2], a], -1)
        out = p - middle
        flip = np.sign(np.sum(n * out, -1, keepdims=True)) * (-1 if self.inside else 1)
        return p, n * np.where(flip == 0, 1, flip)

    def ring(self, z, count, scale=1.0):
        return self.points(np.full(count, float(z)), np.arange(count) / count, scale)


def sac(geo, centre, outward, radius, rng, claws=6, sides=18, stretch=1.15, light=HEART, emit=1.0, grip=0.95,
        fine=False):  # fmt: skip
    """Glowing egg held by horn claws in a fleshy cup. Without `fine` the claws are plain thorns."""
    m = look(centre, outward, (0, 1, 0) if abs(unit(outward)[1]) < 0.9 else (0, 0, 1))
    r = radius
    lathe(geo, [(r * stretch * math.sin(x), r * math.cos(x)) for x in np.linspace(-0.75, math.pi / 2, max(5, sides // 3))], m, sides, light,
          emit=[emit] * max(5, sides // 3), cap=(False, False))  # fmt: skip
    lathe(geo, [(-1.05 * r, 0.75 * r), (-0.55 * r, 1.16 * r), (-0.22 * r, 1.20 * r), (-0.12 * r, 1.02 * r)], m, sides,
          codes=[SHELL, SINEW, SINEW], cap=(False, False), tone=0.6)  # fmt: skip
    for i in range(claws):
        t = 2 * math.pi * (i + rng.uniform(-0.15, 0.15)) / claws
        out = m[:3, 0] * math.cos(t) + m[:3, 1] * math.sin(t)
        c, along = m[:3, 3], m[:3, 2]
        if not fine:
            spike(geo, c + out * r * 1.12 - along * r * 0.3, c + out * r * 0.35 + along * r * 1.35, r * 0.2, code=HORN,
                  bend=out * r * 0.62 + along * r * 0.1, sides=4)  # fmt: skip
            continue
        rib(geo, [c + out * r * 1.10 - along * r * 0.75, c + out * r * 1.22 + along * r * 0.1, c + out * r * grip + along * r * 0.85,
                  c + out * r * grip * 0.45 + along * r * (1.25 + rng.uniform(-0.1, 0.1))], r * 0.14, r * 0.10, rng, breaks=3, count=7, up=out)
