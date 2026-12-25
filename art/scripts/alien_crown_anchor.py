"""Builds the crown anchor of chapter 10: a ring around a captured gravity well, held by three fists.

    /Applications/Blender.app/Contents/MacOS/Blender --background --python art/scripts/alien_crown_anchor.py

The ring lies in the XY plane and is thin, so that the well in the middle is the star of the
picture: nothing reaches further in than 104 m from the axis, with open hands 96. Each clamp is a
hand that reaches in for the well. Shut it is a block of dark metal; open, four fingers spread along
the diagonals and the glowing palm lies bare, seen alike from the front and from behind.
Volumes: src/gameplay/enemies/CrownAnchor.ts.
"""

import math
import os
import sys

import numpy as np

sys.dont_write_bytecode = True
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from citadelkit import Face, lamps, tone  # noqa: E402
from crownkit import (  # noqa: E402
    BLACK, GOLD, LEAF, ball, bar, curve, flame, loft, ray, ringed, six, spin, sun, trim, turned, windows,
)  # fmt: skip
from shipkit import MACHINERY, plate, HEART, HOT, RUBBER, STRIP, Geo, Model, Surface, lathe, look, rotate, unit, vec  # noqa: E402

FRONT, UP = vec(0, 0, 1), vec(0, 1, 0)
R = 125.0


class Hoop(Surface):
    """Skin of the ring around the angle 0: a runs around its tube in degrees, from outside over the
    front, b along it in metres. The tube is a little deeper than it is thick."""

    eps = (0.2, 0.05)
    thick, deep = 6.4, 8.4

    def points(self, a, b):
        a, b = np.broadcast_arrays(np.atleast_1d(np.asarray(a, float)), np.atleast_1d(np.asarray(b, float)))
        t, u = np.radians(a), b / R
        r = R + np.cos(t) * self.thick
        return np.stack([np.sin(u) * r, np.cos(u) * r, np.sin(t) * self.deep], -1)

    def at(self, a, b):
        p, n = super().at(a, b)
        b = np.broadcast_to(np.atleast_1d(np.asarray(b, float)), (len(p),))
        middle = np.stack([np.sin(b / R) * R, np.cos(b / R) * R, 0 * b], -1)
        return p, n * np.sign(np.sum(n * (p - middle), -1, keepdims=True))


RING = Hoop()


def core(geo, w0, w1, steps, shrink=0.9, code=MACHINERY):
    rings = []
    for b in np.linspace(w0, w1, steps):
        p = RING.points(np.arange(10) * 36.0, np.full(10, b))
        middle = vec(math.sin(b / R) * R, math.cos(b / R) * R, 0)
        rings.append(middle + (p - middle) * shrink)
    loft(geo, rings, code, 0.4)


def span(geo, rng):
    """One of nine lengths of the ring, 40 degrees each: a street with houses on both sides."""
    w = R * math.radians(20)
    core(geo, -w - 0.4, w + 0.4, 7)
    sides = ((-31, 31), (39, 74), (106, 141), (149, 211), (219, 254), (286, 321))
    for a0, a1 in sides:
        n = 4
        for k in range(n):
            b0, b1 = -w + 2 * w * k / n, -w + 2 * w * (k + 1) / n
            code = GOLD if (a0 == 149 and k % 3 == 1) else BLACK
            plate(geo, RING, [(a0, b0 + 0.2), (a0, b1 - 0.2), (a1, b1 - 0.2), (a1, b0 + 0.2)], [(0, -1.4, 0), (0, 0.7, 0.7)], code, tone=tone(rng, 0.42), da=30 if a1 - a0 > 50 else None)
    for a in (35, 145, 215, 325):
        trim(geo, RING, [(a, b) for b in np.linspace(-w, w, 6)], 1.3, 1.5, LEAF, base=-0.6)
    # A line of light along the front and the back, and the windows beside it
    for a in (90, 270):
        for k in range(4):
            b0, b1 = -w + 2 * w * (k + 0.06) / 4, -w + 2 * w * (k + 0.94) / 4
            ray(geo, RING, [(a, b0), (a, (b0 + b1) / 2), (a, b1)], [0.8, 0.8, 0.8], [0.22, 0.32, 0.22], 0.15)
    for a in (50, 63, 117, 130, 230, 243, 297, 310):
        windows(geo, RING, rng, [a], np.arange(-w + 2, w - 1, 2.3), (0.8, 1.1), 0.9, 0.40, (0.15, 0.55), patch=3.4)
    # Yokes: hoops of gold with a short ray on the outside
    for b in (-w * 0.5, w * 0.5):
        if b < 0:
            trim(geo, RING, [(a, b) for a in range(0, 360, 36)], 3.0, 1.5, GOLD, base=-0.8, closed=True)
        m = look(vec(math.sin(b / R) * (R + 6.5), math.cos(b / R) * (R + 6.5), 0), vec(math.sin(b / R), math.cos(b / R), 0), FRONT)
        flame(geo, m, 15, 4.6, 2.4, False, LEAF, 0.6)
    for b, wavy in ((0, True),):
        m = look(vec(math.sin(b / R) * (R + 6.0), math.cos(b / R) * (R + 6.0), 0), vec(math.sin(b / R), math.cos(b / R), 0), FRONT)
        flame(geo, m, 9.5, 4.2, 2.0, wavy, LEAF, 0.6, 4)
    # Coils on the inside, that hold the well: they look at it
    for b in (-w * 0.75, w * 0.25):
        d = vec(math.sin(b / R), math.cos(b / R), 0)
        ringed(geo, look(d * (R - 5.6), -d, FRONT), [(-1, 3.4, BLACK), (2.0, 3.2, LEAF, 0.8), (2.4, 2.2, HOT, 0.6), (1.2, 1.8, STRIP, 0, 0.5), (1.5, 0, STRIP, 0, 0.8)], 8, 0.5)


# --- the hands ----------------------------------------------------------------------------------

PALM = vec(0, R, 0)
IN = vec(0, -1, 0)
HAND = look(PALM, IN, FRONT)  # z points at the well


def wrist(hull, m):
    """What stays when a hand has been torn off: a socket on the ring, with a sign on its back."""
    geo = Geo()
    ringed(geo, look(PALM + UP * 12.5, UP, FRONT), [(-15, 11.5, BLACK), (-9, 14.6, GOLD, 0.6), (-7, 15.2, GOLD, 0.8), (-5, 14.4, BLACK, 0.8), (0.5, 12.6, GOLD, 0.4), (1.8, 12.0, GOLD, 0.8), (1.8, 0, BLACK, 0.6)], 20, 0.5)
    sun(geo, look(PALM + UP * 15.0, UP, FRONT), 8.6, 8, 0.7, 16, 0.6, 0.35, thick=1.6)
    for s in (1, -1):  # brackets around the ring, on both sides of the hand
        for z in (1, -1):
            path = curve([(s * 13, R + 12, z * 5), (s * 20, R + 6, z * 9.5), (s * 24, R - 4, z * 8)], 5)
            bar(geo, path, (0, 0, z), 4.4, 2.0, BLACK, 0.45, base=-1.6, taper=np.linspace(1.15, 0.6, 5))
            bar(geo, path + vec(0, 0, z * 1.9), (0, 0, z), 1.5, 0.7, LEAF, base=-0.3, taper=np.linspace(1.1, 0.6, 5))
    # Torn mains under the hand, dimly alight
    ringed(geo, look(PALM - UP * 0.5, IN, FRONT), [(-3, 12.4, BLACK), (4.0, 11.6, GOLD, 0.6), (4.8, 10.8, HOT, 0.8), (2.0, 9.2, RUBBER), (1.4, 5.0, STRIP, 0, 0.1), (1.8, 0, STRIP, 0, 0.35)], 18, 0.45)
    hull.add(geo, m)


def clamp(model):
    """The palm: a ball of force behind a grate of gold."""
    geo = model.part("clamp_1")
    m = HAND
    ringed(geo, m, [(1.0, 11.2, BLACK), (3.4, 12.8, GOLD, 0.6), (5.2, 12.8, LEAF, 0.9), (6.2, 11.6, BLACK, 0.6), (4.6, 10.4, HOT, 0.3), (3.6, 9.6, RUBBER)], 16, 0.5)
    ball(geo, (m @ vec(0, 0, 10.2, 1))[:3], 10.6, HEART, 1.0, 18, 10)
    for k in range(4):
        # Claws of the grate, between the fingers
        t = math.radians(90 * k)
        d = vec(math.cos(t), math.sin(t), 0)
        path = curve([d * 12.0 + vec(0, 0, 4), d * 12.6 + vec(0, 0, 11), d * 9.4 + vec(0, 0, 18.4), d * 3.4 + vec(0, 0, 22.0)], 7)
        slope = unit(np.gradient(path, axis=0))
        out = unit(np.cross(np.cross(slope, vec(0, 0, 0) + np.cross(FRONT, d)), slope))
        out = out * np.sign(np.sum(out * (path - vec(0, 0, 10)), -1, keepdims=True))
        bit = Geo()
        bar(bit, path, out, 1.7, 1.3, LEAF, 0.6, base=-0.6, taper=np.linspace(1.1, 0.7, 7))
        geo.add(bit, m)
    model.pivot("clamp_1", PALM)


def finger(model, rng):
    """One of four fingers around the diagonal 0: three joints that close to the corner of a block."""
    geo = Geo()
    # Section across: a quarter of a rounded square that tapers to the fingertips
    rows = ((-3.5, 15.6, 1.0), (3, 17.6, 1.0), (11, 18.2, 1.0), (12, 18.0, 1.0), (19.5, 15.0, 0.93), (20.5, 14.2, 0.9), (26.5, 6.6, 0.70), (28.6, 2.0, 0.5))

    def section(z, r, share):
        """Outer corner of the block, then back along the inside."""
        w = r * 0.985 * share
        half = [(-w, 0.12 * r), (-w * 0.93, 0.55 * r), (-w * 0.34, r), (w * 0.34, r), (w * 0.93, 0.55 * r), (w, 0.12 * r)]
        deep = 0.70
        inner = [(x * deep * 0.95, max(y * deep, 0.10 * r)) for x, y in half[::-1]]
        return [vec(x, y, z) for x, y in half + inner]

    skins = [BLACK, BLACK, BLACK, BLACK, BLACK, GOLD, LEAF, LEAF, LEAF, LEAF, LEAF, GOLD]
    for i, j in ((0, 2), (3, 4), (5, 7)):  # phalanges, with dark joints between them
        part = [section(*rows[k]) for k in range(i, j + 1)]
        loft(geo, part, codes=skins, tone=0.42, wear=0.12)
        for k in (j,) if i else (i, j):
            z, r, share = rows[k]
            ring = np.array(section(z, r * 1.01, share)[:6])
            if r > 5:
                bar(geo, ring, FRONT if k == j else -FRONT, 1.6, 0.5, LEAF, 0.6, base=-0.6)
        # Raised plate on the back of each joint, with a slot of light
        z0, r0, _ = rows[i]
        z1, r1, _ = rows[j]
        f = Face([(-r0 * 0.30, r0, z0 + 0.8), (r0 * 0.30, r0, z0 + 0.8), (r1 * 0.30, r1, z1 - 0.8), (-r1 * 0.30, r1, z1 - 0.8)], UP, FRONT)
        size = np.max(f.outline, 0) - np.min(f.outline, 0)
        plate(geo, f, f.shrunk(0.6), [(0, -0.6, 0), (0, 0.7, 0.7), (0.5, 1.1, 1)], BLACK, tone=0.5)
        ray(geo, f, [(-size[0] * 0.3, 0), (0, 0), (size[0] * 0.3, 0)], [1.0, 1.0, 0.8], [0.5, 0.8, 0.5], 1.2)
        if j < 7:
            for s in (1, -1):
                x0, y0, x1, y1 = s * r0 * 0.915, r0 * 0.55, s * r0 * 0.335, r0
                g = Face([(x0, y0, z0 + 1), (x1, y1, z0 + 1), (x1 * r1 / r0, y1 * r1 / r0, z1 - 1), (x0 * r1 / r0, y0 * r1 / r0, z1 - 1)], (s, 1, 0), FRONT)
                lamps(geo, g, rng, [(a, b) for a in np.arange(-size[0] / 2 + 2, size[0] / 2 - 1.5, 2.2) for b in (-2.4, 0, 2.4)], (0.8, 1.1), 0.5, (0.2, 0.7), 0.15, STRIP)
    for z, r in ((11.5, 15.4), (20.0, 12.2)):
        lathe(geo, [(-r * 0.62, 1.5), (-r * 0.5, 2.0), (r * 0.5, 2.0), (r * 0.62, 1.5)], look((0, r * 0.93, z), (1, 0, 0), UP), 8, HOT, wear=[0.4, 0.8, 0.8, 0.4])
    turned(geo, HAND @ rotate("z", 45))
    model.part("finger_1_a").add(geo)
    d = (HAND @ rotate("z", 45))[:3, 1]
    model.pivot("finger_1_a", PALM + d * 14.0 + IN * 1.0)
    for k in range(3):
        for j, letter in enumerate("abcd"):
            if k or j:
                model.copy(f"finger_{k + 1}_{letter}", "finger_1_a", spin(120 * k) @ HAND @ rotate("z", 90 * j) @ np.linalg.inv(HAND))


def main():
    model = Model("alien_crown_anchor")
    rng = np.random.default_rng(1012)
    hull = model.part("hull")
    span(model.part("span_1"), rng)
    six(model, "span", start=0, count=9)
    for k in range(3):
        wrist(hull, spin(120 * k))
    clamp(model)
    six(model, "clamp", start=0, count=3)
    finger(model, rng)
    for k in range(3):
        t = math.radians(120 * k)
        d = vec(math.sin(t), math.cos(t), 0)
        model.point(f"muzzle_{k + 1}", d * R + FRONT * 22, FRONT, 3)
        model.point(f"smoke_clamp_{k + 1}", d * (R - 4), -d, 5)
    model.point("light_well", (0, 0, 0), FRONT, 200)
    model.pivot("hull", (0, 0, 0))
    for name, geo in model.parts.items():
        n = 1 + sum(1 for source, _ in model.copies.values() if source == name)
        print(f"    {name:<16}{geo.triangles():>7} x {n:<3}{n * geo.triangles():>8}")
    model.finish(ao_distance=14, ao_samples=int(os.environ.get("AO", 64)))


if __name__ == "__main__":
    main()
