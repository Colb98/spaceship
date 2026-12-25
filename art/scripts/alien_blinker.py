"""Builds the alien blinker: a ship cut into quarters that a rift holds together.

    /Applications/Blender.app/Contents/MacOS/Blender --background --python art/scripts/alien_blinker.py

An arrowhead of hewn black plates, sliced lengthwise and crosswise; the quarters have slipped
past each other and hover around a jagged tear of light. Splinters follow it. From the front it
is a broken diamond with a bright cross in the gaps, from above two half arrows that do not
meet. Zones: hull.
"""

import math
import os
import sys

import numpy as np

sys.dont_write_bytecode = True
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from alienkit import crystal, facet, hewn  # noqa: E402
from shipkit import (  # noqa: E402
    ENGINE, HORN, MACHINERY, SHELL, SINEW, STRIP, Geo, Model, Plane, matrix, plate, rotate, unit, vec,
)  # fmt: skip

model = Model("alien_blinker")
hull = model.part("hull")
rng = np.random.default_rng(88)


def shade():
    return float(np.clip(rng.normal(0.5, 0.24), 0, 1))


def plane_of(corners, outward):
    """Plane through a flat patch, and the patch in its (z, x) coordinates."""
    corners = [np.asarray(p, float) for p in corners]
    centre = sum(corners) / len(corners)
    n = unit(np.cross(corners[2] - corners[0], corners[1] - corners[0]))
    n = n if np.dot(n, outward) > 0 else -n
    z = unit(corners[0] - corners[-1] - n * np.dot(corners[0] - corners[-1], n))
    m = matrix(centre, np.cross(n, z), n, z)
    return Plane(m), [((p - centre) @ m[:3, 2], (p - centre) @ m[:3, 0]) for p in corners]


def shrink(polygon, k, slide=(0, 0)):
    c = np.mean(polygon, 0)
    return [tuple(c + (np.array(p) - c) * k + slide) for p in polygon]


# --- quarters -------------------------------------------------------------------------------

# z, width at the edge, height of the ridge, width at the ridge
SHAPE = np.array([(7.6, 0.06, 0.05, 0.02), (4.3, 0.90, 0.72, 0.10), (1.7, 1.38, 1.36, 0.20), (0.9, 2.15, 1.72, 0.26), (-2.6, 2.60, 1.62, 0.30), (-4.7, 1.95, 1.05, 0.24), (-6.6, 0.30, 0.18, 0.05)])[::-1]
# Each quarter is broken across as well: from, to, slant of the two breaks
PIECES = [(7.6, 4.35, 0.0, 0.5), (4.05, 1.25, 0.5, -0.35), (0.95, -1.55, -0.35, 0.45), (-1.85, -4.15, 0.45, -0.4), (-4.45, -6.6, -0.4, 0.0)]


def line(geo, points, normal, width, emit):
    """Crack of light on a flat face, thin at both ends."""
    n = unit(normal)
    count = len(points)
    half = [width / 2 * (0.25 + 0.75 * math.sin(math.pi * (i + 0.3) / (count - 0.4))) for i in range(count)]
    for i in range(count - 1):
        p, q = points[i], points[i + 1]
        side = np.cross(n, unit(q - p))
        facet(geo, [p - side * half[i] + n * 0.015, q - side * half[i + 1] + n * 0.015, q + side * half[i + 1] + n * 0.015, p + side * half[i] + n * 0.015], n, STRIP,
              Geo.new_isle(), [emit[i], emit[i + 1], emit[i + 1], emit[i]])  # fmt: skip


def section(z, k, slant):
    _, w, h, r = (np.interp(z, SHAPE[:, 0], SHAPE[:, i]) * (k if i else 1) for i in range(4))
    ring = np.array([(0, 0, z), (0, h, z), (r, h, z), (w * 0.62, h * 0.66, z), (w, 0.10 * k, z), (w * 0.94, 0, z)])
    ring[:, 2] += slant * ring[:, 0]
    return ring


def quarter(sx, sy, k, shift, roll, yaw=0.0):
    """One slice of the ship in five pieces. The cut faces show its insides and cracks of light."""
    geo = Geo()
    for number, (z0, z1, slant0, slant1) in enumerate(PIECES):
        inner = [z for z in SHAPE[::-1, 0] if z1 + 0.35 < z < z0 - 0.35]
        zs = [z0, *inner, z1]
        slants = np.interp(zs, [z1, z0], [slant1, slant0])
        drift = rng.uniform(-0.09, 0.09, 3) + (0.06, 0.06, 0)
        rings = hewn(geo, [section(z, k, t) for z, t in zip(zs, slants)], codes=[SINEW, SHELL, SHELL, SHELL, HORN, SINEW],
                     tones=[0.4, 0.6, shade(), shade(), 0.35, 0.4], shift=drift)  # fmt: skip
        # Machinery inside: what a hole in the plates shows
        heart = np.array(rings).mean((0, 1))
        hewn(geo, [heart + (r - heart) * (0.80, 0.80, 0.93) for r in rings], code=MACHINERY)
        # Light behind the breaks between the pieces
        for ring, other in ((rings[0], rings[1]), (rings[-1], rings[-2])):
            c = ring.mean(0)
            out = unit(c - other.mean(0))
            facet(geo, [c + (p - c) * 0.72 + out * 0.02 for p in ring], out, STRIP, Geo.new_isle(), 0.22)
        # Two layers of plates on the outer faces, cut at a slant like splintered stone
        for side in (2, 3):
            for i in range(len(rings) - 1):
                p = [rings[i][side], rings[i][side + 1], rings[i + 1][side + 1], rings[i + 1][side]]
                face, polygon = plane_of(p, (0.6, 0.8, 0))
                area = abs(sum(a[0] * b[1] - b[0] * a[1] for a, b in zip(polygon, polygon[1:] + polygon[:1]))) / 2
                if area < 0.22:
                    continue
                q = [np.array(c) for c in shrink(polygon, 0.90)]
                turn = (i + side + number) % 2
                cut = 0.38
                if turn:
                    outline = [q[0], q[1] + (q[0] - q[1]) * cut, q[1] + (q[2] - q[1]) * cut, q[2], q[3] + (q[2] - q[3]) * cut, q[3] + (q[0] - q[3]) * cut]
                else:
                    outline = [q[0] + (q[3] - q[0]) * cut, q[0] + (q[1] - q[0]) * cut, q[1], q[2] + (q[1] - q[2]) * cut, q[2] + (q[3] - q[2]) * cut, q[3]]
                tall = 0.06 + 0.05 * turn
                plate(geo, face, outline, [(0, -0.10, 0), (0, tall - 0.03, 0.4), (0.035, tall, 0.6)], SHELL, tone=shade())
                if area > 0.8:
                    blade = [q[turn], (q[turn] + q[turn + 1]) / 2, q[(turn + 2) % 4], (q[(turn + 2) % 4] + q[(turn + 3) % 4]) / 2]
                    plate(geo, face, shrink(blade, 0.66), [(0, 0, 0), (0, tall + 0.04, 0.4), (0.03, tall + 0.07, 0.6)], SHELL, tone=shade())
        # Cracks run through the two cut faces and fork now and then
        for use, normal in ((1, (-1, 0, 0)), (0, (0, -1, 0))):

            def at(z, share, use=use, z0=z0, z1=z1, slant0=slant0, slant1=slant1, drift=drift):
                q = np.interp(z, SHAPE[:, 0], SHAPE[:, 2 if use else 1]) * k * share
                return (vec(0, q, z) if use else vec(q, 0, z + np.interp(z, [z1, z0], [slant1, slant0]) * q)) + drift

            share, z, points = 0.45 + rng.uniform(-0.15, 0.15), z0 - 0.08, []
            while z > z1 + 0.08:
                points.append((z, share))
                z -= float(rng.uniform(0.12, 0.55))
                share = float(np.clip(share + rng.normal(0, 0.10), 0.14, 0.84))
            points.append((z1 + 0.08, share))
            line(geo, [at(*p) for p in points], normal, 0.055, [float(rng.uniform(0.25, 0.9)) for _ in points])
            for z, share in points[1:-1]:
                if rng.random() < 0.55:
                    way = 1 if share < 0.5 else -1
                    fork = [(z, share), (z - 0.16, share + way * 0.10), (z - 0.42, share + way * 0.17), (z - 0.55, share + way * 0.31)]
                    line(geo, [at(max(a, z1 + 0.05), float(np.clip(b, 0.06, 0.92))) for a, b in fork], normal, 0.035, [0.5, 0.35, 0.2, 0.06])
    m = rotate("z", roll) @ rotate("y", yaw)
    flip = np.array([sx, sy, 1.0])
    geo.v = [flip * (m[:3, :3] @ p + shift) for p in geo.v]
    if sx * sy < 0:  # mirrored once: turn the faces that keep their winding
        for i, middle in enumerate(geo.flat):
            if middle is not None:
                geo.f[i] = geo.f[i][::-1]
    hull.add(geo)


quarter(1, 1, 1.0, (0.42, 0.34, 1.0), 4, 3)
quarter(-1, 1, 0.96, (0.48, 0.42, -1.0), -3, -2)
quarter(1, -1, 0.86, (0.46, 0.46, -1.7), 6, 2)
quarter(-1, -1, 0.90, (0.40, 0.36, 0.5), -4, 4)

# --- outriggers: four hewn blades that hover off the edges -----------------------------------


def outrigger(points, thick, across):
    """Flint blade: outline points in order, a ridge along the middle of both faces."""
    points = [vec(*p) for p in points]
    centre = sum(points) / len(points)
    up = unit(across)
    ridge = [centre + (points[0] - centre) * 0.45, centre + (points[len(points) // 2] - centre) * 0.45]
    isle = Geo.new_isle()
    n = len(points)
    for s in (1, -1):
        top = [r + up * s * thick / 2 for r in ridge]
        nearest = [0 if np.linalg.norm(p - ridge[0]) < np.linalg.norm(p - ridge[1]) else 1 for p in points]
        for i in range(n):
            j = (i + 1) % n
            t = shade()
            facet(hull, [points[i], points[j], top[nearest[i]]], up * s, SHELL, isle, tone=t)
            if nearest[i] != nearest[j]:
                facet(hull, [points[j], top[nearest[j]], top[nearest[i]]], up * s, SHELL, isle, tone=t)
    # Light along the inner edge, where it broke off
    a, b = points[-1], points[0]
    side = unit(centre - (a + b) / 2)
    for s in (1, -1):
        q = [a + up * s * 0.03, b + up * s * 0.03, b + side * 0.10 + up * s * thick * 0.12, a + side * 0.10 + up * s * thick * 0.12]
        facet(hull, q, up * s, STRIP, Geo.new_isle(), [0.6, 1.0, 0.4, 0.3])


for sx, sy, dz, k in ((1, 1, 0.4, 1.0), (-1, 1, -1.5, 0.9), (1, -1, -2.2, 0.8), (-1, -1, 0.0, 0.92)):
    pts = [(2.35, 0.75, 2.2), (3.25, 1.35, 0.3), (4.15, 2.05, -2.6), (4.30, 2.20, -4.9), (3.45, 1.60, -3.2), (2.75, 0.95, -1.6)]
    pts = [(sx * (2.5 + (x - 2.5) * k + 0.25), sy * (y * k + 0.15), z * k + dz) for x, y, z in pts]
    outrigger(pts, 0.42 * k, (-sx * 0.55, sy * 0.83, 0))
    # A splinter of the same blade, a little further out
    outrigger([(p[0] * 0.55 + sx * 1.35, p[1] * 0.55 + sy * 0.95, p[2] * 0.42 - 3.0) for p in pts], 0.2 * k, (-sx * 0.55, sy * 0.83, 0))

# --- the rift --------------------------------------------------------------------------------

# A torn sheet of light in the gap: spikes of different length around a white middle
for normal, tall, long in (((1, 0, 0), 1.0, 1.0), ((0, 1, 0), 1.15, 0.72)):
    n = vec(*normal)
    u = vec(0, 1, 0) if normal[0] else vec(1, 0, 0)
    count = 22
    ring = []
    for i in range(count):
        t = 2 * math.pi * i / count
        far = 1.0 if i % 2 == 0 else float(rng.uniform(0.42, 0.66))
        far *= float(rng.uniform(0.75, 1.1))
        ring.append(u * math.sin(t) * 1.75 * far * tall + vec(0, 0, 1) * math.cos(t) * 5.6 * far * long)
    isle = Geo.new_isle()
    for s in (1, -1):
        middle = n * s * 0.05
        for i in range(count):
            a, b = ring[i], ring[(i + 1) % count]
            inner_a, inner_b = a * 0.45 + n * s * 0.04, b * 0.45 + n * s * 0.04
            facet(hull, [middle, inner_a, inner_b], n * s, STRIP, isle, [1.0, 0.55, 0.55])
            facet(hull, [inner_a, a, b, inner_b], n * s, STRIP, isle, [0.55, 0.05, 0.05, 0.55])
# The knot in the middle: a double crystal
for s in (1, -1):
    crystal(hull, (0, 0, -0.1 * s), (0, 0, 2.5 * s), 0.42, rng, sides=6, light=STRIP, emit=(0.9, 0.35), taper=0.72, point=0.6, spread=0.5)

# Splinters: hewn slivers that circle the rift, and a trail of them behind
for i in range(9):
    t = 2.4 * i
    z = 2.9 - i * 0.62
    r = 0.95 + 0.25 * math.sin(i * 1.7)
    p = vec(math.cos(t) * r * 0.55, math.sin(t) * r, z)
    crystal(hull, p, p + vec(math.cos(t) * 0.12, math.sin(t) * 0.12, 0.55 + 0.3 * (i % 3)), 0.09, rng, sides=4, emit=(0.1, 0.6))
for x, y, z, long, r in ((0.25, 0.30, -6.6, 1.5, 0.34), (-0.42, -0.18, -7.0, 1.1, 0.26), (0.10, -0.55, -7.9, 0.9, 0.20), (-0.18, 0.52, -8.3, 0.7, 0.15)):
    sliver = []
    for f, w in ((0.0, 0.12), (0.35, 1.0), (0.7, 0.75), (1.0, 0.05)):
        sliver.append([(x + r * w * math.cos(a) * 0.6, y + r * w * math.sin(a), z - long * f) for a in np.radians((10, 95, 170, 265))])
    hewn(hull, sliver, tones=[shade() for _ in range(4)])
# Jet: a burning lozenge at the end of the tear
for s in (1, -1):
    crystal(hull, (0, 0, -5.55), (0, 0, -5.55 - 0.75 * s), 0.34, rng, sides=5, light=ENGINE, emit=(1.0, 0.5), point=0.7, spread=0.3)

model.point("muzzle_nose", (0, 0, 6.0), (0, 0, 1))
model.point("exhaust_tail", (0, 0, -6.0), (0, 0, -1), 0.45)
model.point("smoke_hull", (0.3, 0.9, -0.5), (0, 1, 0))
model.finish(ao_distance=1.4, spill=1.2)
