"""Builds the burning tank of chapter 10: a pressure tank on the back of a freighter that is about to burst.

    /Applications/Blender.app/Contents/MacOS/Blender --background --python art/scripts/burning_tank.py

A ball of radius 13 about the origin, on a cradle that ends where the racks of the ship begin (y -14).
It is the thing to shoot, so it is the only signal yellow thing on the ship, with a belt of hazard
stripes, and two torn seams with fire in them. The fires of the game start at `fire_1` to `fire_4`;
the places are repeated in src/view/hazards/CrownMachines.ts.
"""

import math
import os
import sys

import numpy as np

sys.dont_write_bytecode = True
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from crownkit import bar, loft, ringed  # noqa: E402
from shipkit import (  # noqa: E402
    ACCENT, BARE, DECAL_DARK, HOT, LAMP, MACHINERY, PRIMARY, RUBBER, SECONDARY, SIGNAL, STRIP, Geo, Model, Surface, box, decal, lathe, look, move, pipe, plate, slab, unit, vec,
)  # fmt: skip

UP = vec(0, 1, 0)
R = 12.6


class Shell(Surface):
    """Ball: a is the latitude, b the direction around it from the bow, clockwise from above; degrees."""

    eps = (0.05, 0.05)

    def __init__(self, radius):
        self.radius = radius

    def points(self, a, b):
        a, b = np.broadcast_arrays(np.atleast_1d(np.asarray(a, float)), np.atleast_1d(np.asarray(b, float)))
        t, u = np.radians(a), np.radians(b)
        return np.stack([np.sin(u) * np.cos(t), np.sin(t), np.cos(u) * np.cos(t)], -1) * self.radius

    def at(self, a, b):
        p = self.points(a, b)
        return p, unit(p)


BALL = Shell(R)

# Torn seams, as (latitude, direction, half width in degrees). They run where nobody can miss them.
CRACKS = (
    [(78, 60, 1), (64, 38, 3.0), (52, 58, 4.6), (38, 40, 6.2), (26, 55, 4.0), (12, 42, 2.2), (2, 52, 0.6)],
    [(74, 215, 1), (60, 238, 2.6), (47, 214, 5.0), (33, 236, 5.6), (20, 218, 3.0), (6, 230, 0.8)],
)
FIRES = ((50, 54), (32, 46), (50, 222), (30, 230))


def near_crack(a, b, reach=7.0):
    p = BALL.points(a, b)[0]
    for crack in CRACKS:
        fine = [np.array(crack[i]) * (1 - t) + np.array(crack[i + 1]) * t for i in range(len(crack) - 1) for t in (0, 0.33, 0.67)]
        for la, lb, half in fine:
            if np.linalg.norm(BALL.points(la, lb)[0] - p) < math.radians(half + reach) * R * 0.55:
                return True
    return False


def shell(hull, rng):
    core = [(R - 1.0) * math.sin(t) for t in np.linspace(-1.5, 1.5, 15)]
    lathe(hull, [(y, math.sqrt(max((R - 1.0) ** 2 - y * y, 0.01))) for y in core], look((0, 0, 0), UP, (0, 0, 1)), 28, MACHINERY, tone=0.3)
    # Plates between the seams of the ball. Those over a crack have burst away.
    rows = ((-80, -58, 8), (-58, -34, 12), (-34, -11, 16), (11, 34, 16), (34, 58, 12), (58, 80, 8))
    for i, (a0, a1, n) in enumerate(rows):
        for k in range(n):
            b0, b1 = 360 * k / n, 360 * (k + 1) / n
            cells = [(a0, a1, b0, b1)]
            if any(near_crack(a, b) for a in np.linspace(a0, a1, 4) for b in np.linspace(b0, b1, 4)):
                mid_a, mid_b = (a0 + a1) / 2, (b0 + b1) / 2
                cells = [(a0, mid_a, b0, mid_b), (mid_a, a1, b0, mid_b), (a0, mid_a, mid_b, b1), (mid_a, a1, mid_b, b1)]
            for c0, c1, d0, d1 in cells:
                if near_crack((c0 + c1) / 2, (d0 + d1) / 2, 2.5):
                    continue
                g = 0.55
                code = ACCENT if i in (0, 1) else PRIMARY
                w = g / max(math.cos(math.radians((c0 + c1) / 2)), 0.2)
                plate(hull, BALL, [(c0 + g, d0 + w), (c1 - g, d0 + w), (c1 - g, d1 - w), (c0 + g, d1 - w)], [(0, -0.9, 0), (0, 0.2, 0.8), (0.12, 0.34, 1)], code, da=12, db=15, tone=float(np.clip(rng.normal(0.5, 0.2), 0, 1)))
    # Belt of hazard stripes around the middle, between two flanges
    n = 36
    for k in range(n):
        b0, b1, lean = 360 * k / n, 360 * (k + 1) / n, 7.0
        if near_crack(0, (b0 + b1) / 2, 0.5):
            continue
        plate(hull, BALL, [(-8.6, b0 - lean + 0.05), (8.6, b0 + lean + 0.05), (8.6, b1 + lean - 0.05), (-8.6, b1 - lean - 0.05)], [(0, -0.6, 0), (0, 0.52, 0.5)], PRIMARY if k % 2 else SECONDARY, da=9, tone=0.6 if k % 2 else 0.4)
    for lat in (-9.8, 9.8):
        y, r = R * math.sin(math.radians(lat)), R * math.cos(math.radians(lat))
        ringed(hull, look((0, y, 0), UP, (0, 0, 1)), [(-0.45, r - 0.6, SECONDARY), (-0.45, r + 0.75, BARE, 0.9), (0.45, r + 0.75, SECONDARY, 0.9), (0.45, r - 0.6, SECONDARY)], 36, 0.5)
        for k in range(24):
            t = math.radians(15 * k)
            d = vec(math.sin(t), 0, math.cos(t))
            slab(hull, (0.5, 1.3, 0.5), look(d * (r + 0.45) + UP * y, d, UP), BARE)
    for a, b, cell in ((40, 0, "danger"), (40, 120, "fuel"), (40, 180, "danger"), (40, 300, "fuel")):
        decal(hull, BALL, a, b, 7.0, 4.2, cell, DECAL_DARK, lift=0.42, steps=(6, 4))


def fires(hull, rng):
    """What glows in the torn seams, and the plating that has curled away from them."""
    inner = Shell(R - 0.7)
    for crack in CRACKS:
        isle = Geo.new_isle()
        c = np.array(crack, float)
        s = np.linspace(0, len(c) - 1, 25)
        spine = np.stack([np.interp(s, range(len(c)), c[:, k]) for k in range(3)], -1)
        rows = []
        for i, (la, lb, half) in enumerate(spine):
            jag = 1 + 0.45 * math.sin(i * 2.6) * (1 if i % 2 else -1)
            wide = half * 1.25 * jag / max(math.cos(math.radians(la)), 0.25)
            heat = min(1.0, 0.35 + half / 7)
            rows.append([hull.vert(inner.points(la, lb + wide * x)[0] + unit(inner.points(la, lb)[0]) * h, 0, heat * e) for x, h, e in ((-1, 0, 0.25), (0, 0.25, 1.0), (1, 0, 0.25))])
        for one, two in zip(rows, rows[1:]):
            for k in range(2):
                q = (one[k], one[k + 1], two[k + 1], two[k])
                middle = sum(hull.v[j] for j in q) / 4
                if np.dot(np.cross(hull.v[q[1]] - hull.v[q[0]], hull.v[q[2]] - hull.v[q[0]]), middle) > 0:  # see shipkit.decal
                    q = q[::-1]
                hull.face(q, STRIP, isle, 0.5, uv=((0, 0),) * 4, decal=0.0)
        for i in range(2, 23, 2):
            la, lb, half = spine[i]
            for side in (1, -1):
                if half < 1.4 or rng.random() < 0.2:
                    continue
                # A strip of plating bent outwards, burnt at the tip
                edge = lb + side * half * 1.35 / max(math.cos(math.radians(la)), 0.25)
                p, out = (x[0] for x in BALL.at(la, edge))
                away = unit(BALL.points(la, edge + side)[0] - p)
                along = np.cross(out, away)
                size, long = rng.uniform(0.7, 1.3), rng.uniform(1.4, 3.0)
                lift = rng.uniform(0.5, 1.3)
                ring = lambda x: [p + away * (1.4 - long * 0.35 * x) + out * (0.15 + lift * long * x**1.4) + along * w * size * (1 - 0.65 * x) + out * h for w, h in ((-1, 0), (1, 0), (1, 0.22), (-1, 0.22))]  # noqa: B023,E731
                loft(hull, [ring(0), ring(0.5), ring(1)], PRIMARY if rng.random() < 0.5 else HOT, 0.4, wear=0.8)


def cradle(hull, rng):
    """Four feet that end on the racks of the ship, a collar under the tank, and its torn feeds."""
    ringed(hull, look((0, -9.4, 0), UP, (0, 0, 1)), [(-1.0, 7.4, SECONDARY), (-1.0, 9.6, BARE, 0.9), (0.9, 10.1, SECONDARY, 0.9), (0.9, 8.4, SECONDARY)], 24, 0.45)
    for sx in (1, -1):
        for sz in (1, -1):
            path = np.array([(sx * 6.4, -9.2, sz * 6.4), (sx * 8.4, -11.4, sz * 8.2), (sx * 9.4, -14.4, sz * 9.0)])
            bar(hull, path, unit((sx, 0.4, sz)), 2.0, 0.9, ACCENT, base=-0.9)
            box(hull, (4.2, 0.8, 4.2), move(sx * 9.4, -14.0, sz * 9.0), 0.15, SECONDARY)
            lathe(hull, [(0, 0.55), (1.6, 0.55), (1.9, 0.3)], look((sx * 9.4, -13.6, sz * 9.0), UP), 8, BARE, wear=[0, 0.8, 1])
        slab(hull, (1.2, 0.9, 18.4), move(sx * 9.4, -13.2, 0), SECONDARY)
    # Neck with a valve, a burnt relief pipe and two lamps that say it all
    top = look((0, R - 0.4, 0), UP, (0, 0, 1))
    ringed(hull, top, [(-0.4, 3.0, SECONDARY), (0.7, 3.0, BARE, 0.9), (1.0, 2.7, ACCENT, 0.9), (1.0, 1.7, BARE, 0.5), (2.3, 1.5, SECONDARY, 0.8), (2.6, 1.2, HOT, 0.8), (2.6, 0, HOT)], 18, 0.5)
    pipe(hull, [(0, 14.4, 0), (0, 15.8, 0), (1.8, 16.6, -1.0), (4.8, 16.0, -2.6), (5.6, 14.2, -3.0)], 0.5, 8, HOT, smooth=1)
    for t in (0.6, 2.7, 4.8):
        d = vec(math.cos(t), 0, math.sin(t))
        lathe(hull, [(0, 0.4), (0.8, 0.4), (1.1, 0)], look(d * 2.3 + UP * (R + 0.4), d + UP, (0.1, 0, 1)), 8, SIGNAL, emit=[1, 1, 1], cap=(False, False))
    for s in (1, -1):
        pipe(hull, [(s * 3.0, -12.0, 4.0), (s * 5.4, -13.2, 7.0), (s * 5.8, -13.6, 11.0)], 0.75, 8, BARE, smooth=1)
        pipe(hull, [(s * 3.4, -12.2, -3.0), (s * 5.0, -13.4, -7.0), (s * 7.5, -11.0, -11.4), (s * 8.8, -8.8, -12.6)], 0.6, 8, HOT, smooth=1)
        # A gauge box on each side: nearly full, and still rising
        m = look((s * 13.7, -4.2, 0), (s, -0.25, 0), UP)
        box(hull, (3.6, 2.2, 1.4), m, 0.15, SECONDARY)
        for k in range(5):
            slab(hull, (0.42, 1.3, 0.3), m @ move(-1.3 + 0.65 * k, 0, 0.75), RUBBER)
            lathe(hull, [(0, 0.28), (0.12, 0.28), (0.2, 0)], m @ move(-1.3 + 0.65 * k, 0.3, 0.9), 6, LAMP, emit=[1, 1, 1], cap=(False, False))


def main():
    model = Model("burning_tank")
    rng = np.random.default_rng(1013)
    hull = model.part("hull")
    shell(hull, rng)
    fires(hull, rng)
    cradle(hull, rng)
    for i, (a, b) in enumerate(FIRES):
        p, n = (x[0] for x in BALL.at(a, b))
        model.point(f"fire_{i + 1}", p, n, 2)
        print(f"    fire_{i + 1} {np.round(p, 1)}")
    model.point("smoke_hull", (0, 13, 0), UP, 4)
    model.pivot("hull", (0, 0, 0))
    model.finish(ao_distance=4, ao_samples=int(os.environ.get("AO", 96)))


if __name__ == "__main__":
    main()
