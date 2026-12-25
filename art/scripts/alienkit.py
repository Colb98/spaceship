"""Shapes of the alien fleet, on top of shipkit.

Nothing on an alien ship is straight. Bodies and limbs are sweeps along curves, covered by
shells that overlap like the segments of a crustacean: each one starts under the lip of its
neighbour and flares over the next. Dark sinew shows between them and light leaks out.
"""

import math

import numpy as np
from shipkit import (
    ENGINE, HIDDEN, LENS, MACHINERY, SHELL, SINEW, STRIP, Geo, Surface, lathe, look, unit, vec,
)  # fmt: skip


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


def core(geo, sweep, count=10, steps=10, scale=0.86, code=SINEW, a0=0.0, a1=1.0):
    """The flesh under the shells."""
    isle = Geo.new_isle()
    rings = [geo.verts(sweep.ring(a, count, scale)) for a in np.linspace(a0, a1, steps)]
    for i in range(len(rings) - 1):
        geo.strip(rings[i], rings[i + 1], code, isle, 0.4)
    geo.face(rings[0], code, isle)
    geo.face(rings[-1], code, isle)


def shells(geo, sweep, breaks, count=12, flare=0.13, code=SHELL, rng=None, lip=0.05, tuck=0.06, glow=False,
           end=True):  # fmt: skip
    """Overlapping segments between the breaks, flaring towards the tip side of each one."""
    for i in range(len(breaks) - 1):
        a0, a1 = breaks[i], breaks[i + 1]
        span = a1 - a0
        isle = Geo.new_isle()
        shade = 0.5 if rng is None else float(np.clip(rng.normal(0.5, 0.2), 0, 1))
        last = end and i == len(breaks) - 2
        rows = [(a0 - tuck * span, 0.90), (a0 + 0.12 * span, 1.0), (a0 + 0.55 * span, 1.0 + flare * 0.55)]
        if last:
            rows += [(a0 + 0.85 * span, 1.0), (a1, 0.9)]
        else:
            rows += [(a1 - lip * span, 1.0 + flare), (a1, 1.0 + flare * 0.8), (a1 - 0.10 * span, 0.92)]
        rings = [geo.verts(sweep.ring(float(np.clip(a, 0, 1)), count, s)) for a, s in rows]
        for j in range(len(rings) - 1):
            under = not last and j == len(rings) - 2
            geo.strip(rings[j], rings[j + 1], SINEW if under else code, isle, shade)
        geo.face(rings[0], HIDDEN, isle)
        geo.face(rings[-1], code if last else HIDDEN, isle)
        # Light leaks out here and there; a ring at every joint would look like decoration.
        lit = 1.0 if rng is None else rng.uniform(0, 1)
        if glow and not last and lit > 0.4:
            band(geo, sweep, a1 - 0.02 * span, a1 + 0.05 * span, count, 0.94, emit=0.25 + 0.6 * lit)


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
    m = look(position, forward)
    r = radius
    lathe(geo, [(-0.5 * r, 1.05 * r), (0.02 * r, 1.28 * r), (0.26 * r, 1.12 * r), (0.22 * r, 0.96 * r), (0.0, 0.94 * r)],
          m, sides, codes=[SHELL, SHELL, SINEW, SINEW], cap=(False, False), tone=0.7)  # fmt: skip
    ball = [(r * math.sin(x), r * 0.95 * math.cos(x)) for x in np.linspace(-0.3, 1.18, 5)]
    lathe(geo, [*ball, (r * 0.9, r * 0.42)], m, sides, LENS, cap=(False, False))
    lathe(geo, [(r * 0.2, r * 0.42), (r * 0.94, r * 0.42), (r * 1.0, r * 0.2), (r * 1.02, 0.0)], m, sides,
          codes=[HIDDEN, light, light], emit=[0.4, 0.5, emit, emit], cap=(False, False))  # fmt: skip


def maw(geo, position, aft, radius, petals=7, depth=1.0, sides=18, rng=None, plain=False):
    """Living nozzle: fleshy throat, glowing gullet and a ring of claws that close over it.
    `plain` uses single thorns for the claws of small ones."""
    m = look(position, aft)
    r = radius
    lathe(geo, [(-0.9 * r, 0.9 * r), (0.0, 1.0 * r), (0.35 * r, 0.93 * r), (0.38 * r, 0.80 * r), (-0.35 * r * depth, 0.62 * r)],
          m, sides, codes=[SINEW, SINEW, SINEW, MACHINERY], cap=(False, False))  # fmt: skip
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
                  bend=out * r * 0.42, sides=5)  # fmt: skip
            continue
        claw = Sweep(
            [
                (origin + out * r * 0.96 - along * r * 1.1, r * 0.30, r * 0.10),
                (origin + out * r * 1.20 - along * r * 0.2, r * 0.36, r * 0.13),
                (origin + out * r * 1.10 + along * r * 0.6, r * 0.24, r * 0.09),
                (origin + out * r * 0.74 + along * r * (1.25 + jitter * 2), r * 0.03, r * 0.02),
            ],
            up=out, keel=1.1,
        )  # fmt: skip
        shells(geo, claw, [0.0, 0.42, 1.0], count=8, flare=0.16, rng=rng)
