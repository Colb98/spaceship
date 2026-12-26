"""Builds the Riftweaver, the boss of chapter 8: a spider two hundred metres across that weaves space.

    /Applications/Blender.app/Contents/MacOS/Blender --background --python art/scripts/boss_riftweaver.py

A small body in black shells behind a lacquered mask with fine ridges, under which her fangs fold.
Six thin legs stand around it like the spokes of a wheel, each with a burning knee and a needle for a
foot; between them hang the first threads of a web. The loom sits at her back in a wreath of
spinnerets, where nobody who faces her can see it. Zones: src/gameplay/enemies/Riftweaver.ts.

Leg and web are modelled once and stand around the body six times (`Model.copy`).
"""

import math
import os
import sys

import numpy as np

sys.dont_write_bytecode = True
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import finekit  # noqa: E402
from alienkit import Sweep, Vessel, band, cluster, core, rib, seam_light, shells, spike  # noqa: E402
from citadelkit import tone  # noqa: E402
from icekit import cord, folds, mail, through  # noqa: E402
from shipkit import (  # noqa: E402
    BARE, HEART, HIDDEN, HORN, LAMP, LENS, SECONDARY, SHELL, SINEW, STRIP, Curve, Geo, Model, Surface, _edge_distance, _inside, box,
    lathe, look, pipe, rotate, unit, vec,
)  # fmt: skip

model = Model("boss_riftweaver", fine=0.11)
hull = model.part("hull")
rng = np.random.default_rng(808)
LOOM = vec(0, 0, -52)


def polar(degrees, r, z):
    """Place around her axis: 0 degrees is up, clockwise seen from behind."""
    t = math.radians(degrees)
    return vec(math.sin(t) * r, math.cos(t) * r, z)


def count(label, geo, before={}):  # noqa: B006
    now = geo.triangles()
    print(f"    {label:<18}{now - before.get(id(geo), 0):>7}")
    before[id(geo)] = now


# --- body -----------------------------------------------------------------------------------

BODY = Vessel(
    [(-50, 9.5, 9.5, 0), (-44, 13.5, 13.5, 0), (-36, 18.0, 18.0, 0), (-26, 19.5, 19.8, 0), (-16, 15.5, 16.0, 0), (-9, 13.6, 14.0, 0),
    (0, 17.0, 17.5, 0), (10, 20.0, 20.5, 0), (20, 20.4, 21.0, 0),
     (30, 17.5, 18.5, 0), (38, 12.0, 13.0, 0)],
    square=2.0,
)  # fmt: skip


def flesh():
    isle = Geo.new_isle()
    zs = [37, 30, 20, 10, 0, -9, -16, -26, -36, -44]
    rings = [hull.verts(BODY.ring(z, 40, 0.955)) for z in zs]
    # A hollow behind the gland, in sight once that has burst
    rings += [hull.verts(BODY.ring(-44, 40, k) * (1, 1, 0) + (0, 0, z)) for z, k in ((-44.8, 0.88), (-43.6, 0.80), (-41.6, 0.82), (-40.4, 0.70),
          (-38.2, 0.71), (-37.2, 0.52), (-35.4, 0.50), (-34.6, 0.22))]  # fmt: skip
    for one, two in zip(rings, rings[1:]):
        hull.strip(one, two, SINEW, isle, 0.4)
    hull.face(rings[0], SINEW, isle)
    hull.face(rings[-1], SINEW, isle)
    for k in range(9):  # torn strands in it
        t = 40 * k + 12 * math.sin(k * 2.3)
        root, long = polar(t, 7.5, -36.5), 5.5 + 2.0 * math.sin(k * 1.7)
        rib(hull, [root, root * (0.96, 0.96, 1) + (0, 0, -long * 0.4), polar(t + 14, 6.6, -36.5 - long * 0.75), polar(t + 34, 6.0, -36.5 - long)],
              0.6, 0.5, rng, breaks=2, count=8, up=polar(t, 1, 0), code=SINEW, tip=1.0)  # fmt: skip


def lamella(z0, z1, b0, b1, high, code=SHELL, rise=1.6, point=0.3, shade=None):
    """Long plate that lies along the body, starts under its neighbour and lifts at the rear. A keel
    runs down its back, and its rim stands apart from the face by a groove."""
    middle, w = (b0 + b1) / 2, (b1 - b0) / 2
    cut = (z0 - z1) * point
    outline = [(z0, middle - w * 0.62), (z0, middle + w * 0.62), (z0 - cut * 0.6, b1), (z1 + cut, b1), (z1 + cut * 0.35, middle + w * 0.45),
          (z1, middle + w * 0.08), (z1, middle - w * 0.08),
               (z1 + cut * 0.35, middle - w * 0.45), (z1 + cut, b0), (z0 - cut * 0.6, b0)]  # fmt: skip
    mail(hull, BODY, outline, high * 0.9, code, rim=SHELL, groove=SINEW, tone=tone(rng) if shade is None else shade, bite=0.12, step=1.9, dome=0.35,
          keel=0.55, lip=0.42, deep=1.4, plain=z0 < -20 or z0 > 30,
         lift=lambda a, _b: rise * np.clip((z0 - a) / (z0 - z1), 0, 1) ** 1.4)  # fmt: skip


def shell():
    # Three garments of long plates: collar, bodice, abdomen. Each hangs over the next.
    for z0, z1, count_, high, rise, shift in ((-28, -46.5, 14, 0.7, 1.3, 0.5), (-14, -33, 13, 0.9, 1.9, 0.0), (6, -13, 12, 0.8, 1.2, 0.5),
          (22, 2, 12, 1.0, 2.2, 0.0), (36, 17, 14, 0.9, 1.7, 0.5)):
        for k in range(count_):
            middle = (k + shift) / count_
            w = 0.47 / count_
            long = float(rng.uniform(-1.2, 1.2))
            lamella(z0, z1 + long, middle - w, middle + w, high, rise=rise)
    # Light runs down between the plates of the abdomen, and in a ring at the waist
    for k in range(13):
        b = (k + 0.5) / 13
        if k % 2 == 0:
            seam_light(hull, BODY, [(z, b) for z in np.linspace(-15.5, -29, 8)], 0.8, 0.85, lift=0.55)
    for k in range(12):
        seam_light(hull, BODY, [(z, (k + 0.5) / 12) for z in np.linspace(18, 5, 7)], 0.55, 0.6, lift=0.7)
    band(hull, BODY_RING(-10.5), 0, 1, 64, 1.0, emit=0.7)
    # The waist: cords that turn the abdomen, over a bed of folds
    for k in range(26):
        b = (k + 0.3 * math.sin(k * 2.3)) / 26
        q = b + 0.012 * math.sin(k * 1.7)
        path = [BODY.points(np.array([z]), np.array([x]))[0] * (k_, k_, 1) for z, x, k_ in ((-5.5, b, 1.0), (-8.6, b * 0.6 + q * 0.4, 1.05),
              (-11.5, q, 1.05), (-15.0, q, 0.99))]  # fmt: skip
        cord(hull, path, 0.55 if k % 3 else 0.8, SINEW, waist=0.6)
    # Splinters of the rift: they have grown through the seams of the abdomen
    for k, (z, b, long) in enumerate(((-17.5, 1.5, 5.0), (-19.0, 4.5, 6.5), (-16.8, 7.5, 4.2), (-18.4, 9.5, 5.6), (-17.2, 11.5, 5.0),
          (3.4, 2.5, 4.6), (2.6, 5.5, 3.8), (3.8, 8.5, 4.4), (3.0, 11.5, 3.6))):
        p, n = (v[0] for v in BODY.at(np.array([z]), np.array([(b + 0.5) / 13])))
        cluster(hull, p + n * 0.4, n + (0, 0, -0.45), long, 0.75, rng, count=5, emit=(0.03, 0.34), lean=0.7)
    # Spine: blades that grow towards the abdomen, and two rows of thorns
    for z, h in ((14, 6), (6, 8), (-19, 11), (-26, 13), (-33, 11), (-39, 8)):
        y = BODY.points(np.array([z]), np.array([0.25]))[0][1]
        rib(hull, [(0, y - 1, z + 3), (0, y + h * 0.45, z + 0.5), (0, y + h * 0.85, z - 4.5), (0, y + h * 1.05, z - 12)], 0.8, 2.6, rng, breaks=3,
              count=8, up=(0, 0, 1), code=SHELL)  # fmt: skip
        for b in (0.15, 0.35, 0.62, 0.88):
            p, n = (v[0] for v in BODY.at(np.array([z - 2.0]), np.array([b])))
            spike(hull, p, p + n * h * 0.45 + (0, 0, -h * 0.8), 0.8, code=HORN, sides=5, bend=n * h * 0.12)


class BODY_RING:
    """Ring around the body for `band`."""

    def __init__(self, z):
        self.z = z

    def ring(self, a, count, scale=1.0):
        return BODY.ring(self.z + (a - 0.5) * 1.6, count, 0.985 * scale)


# --- mask -----------------------------------------------------------------------------------


def outline(t):
    """Edge of the mask for an angle from above (degrees): a leaf that ends in a point above and in
    a long chin below."""
    a = np.abs((np.asarray(t, float) + 180) % 360 - 180)
    return np.interp(a, [0, 9, 24, 45, 66, 88, 110, 132, 152, 168, 180], [28.5, 27.0, 26.2, 27.6, 29.2, 28.6, 25.6, 22.6, 22.2, 24.6, 28.5])


class Mask(Surface):
    """a is the distance from the middle as a share of the edge, b the angle from above."""

    eps = (2e-3, 0.2)

    def __init__(self, back=0.0):
        self.back = back

    def points(self, a, b):
        a, b = np.broadcast_arrays(np.atleast_1d(np.asarray(a, float)), np.atleast_1d(np.asarray(b, float)))
        r = a * outline(b)
        t = np.radians(b)
        x, y = np.sin(t) * r, np.cos(t) * r
        ridge = 1.6 * np.exp(-((x / 3.2) ** 2)) * np.clip(1 - a, 0, 1)  # a soft fold down the middle
        z = 52.5 - 12.5 * a**2.1 + ridge - 0.006 * np.abs(x) * np.clip(-y, 0, 30) - self.back
        return np.stack([x, y, z], -1)

    def at(self, a, b):
        _, n = super().at(np.maximum(a, 0.02), b)
        return self.points(a, b), n * np.where(n[:, 2:3] < 0, -1, 1)

    def spot(self, x, y):
        """(a, b) above a place in the plane."""
        b = math.degrees(math.atan2(x, y))
        return math.hypot(x, y) / float(outline(b)), b


class Face(Surface):
    """The same shield seen as a plane: a is the height y, b the place x to the right."""

    eps = (0.04, 0.04)

    def points(self, a, b):
        y, x = np.broadcast_arrays(np.atleast_1d(np.asarray(a, float)), np.atleast_1d(np.asarray(b, float)))
        turn = np.degrees(np.arctan2(x, y))
        return MASK.points(np.hypot(x, y) / outline(turn), turn)

    def at(self, a, b):
        p, n = super().at(a, b)
        return p, n * np.where(n[:, 2:3] < 0, -1, 1)


MASK = Mask()
FACE = Face()
# Where the plates of the mask part, for the right half: under the eyes, and over them
CHEEK_LINE = [(0.8, 6.0), (1.3, 1.0), (2.2, -4.0), (3.4, -7.8), (5.0, -11.0), (7.0, -14.0), (9.5, -16.5), (12.2, -18.3), (15.0, -19.5)]
BROW_LINE = [(2.0, 16.5), (5.0, 15.4), (8.0, 14.6), (11.5, 13.9), (15.0, 13.6), (18.5, 13.7), (22.0, 14.4), (24.6, 15.5), (27.0, 17.0)]


def rim_arc(share, start, stop, count_):
    """Places (x, y) along the edge of the mask, between two angles from above."""
    t = np.linspace(start, stop, count_)
    r = share * outline(t)
    return list(zip(np.sin(np.radians(t)) * r, np.cos(np.radians(t)) * r))


def beside(line, distance):
    """The line moved sideways, away from the middle of the face or upwards."""
    line = np.array(line, float)
    way = unit(np.gradient(line, axis=0))
    return line + np.stack([-way[:, 1], way[:, 0]], -1) * distance


def filigree(points, width=0.36, high=0.2, lift=0.0, code=HORN, s=1):
    """Fine ridge on the mask through (x, y) places, drawn out thin at both ends."""
    points = np.array(points, float)
    along = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(points, axis=0), axis=1))])
    count_ = int(np.clip(along[-1] / 0.8, 5, 60))
    place = Curve(along, points)(np.linspace(0, along[-1], count_))
    p, n = FACE.at(place[:, 1], place[:, 0] * s)
    side = np.cross(n, unit(np.gradient(p, axis=0)))
    thin = np.sin(np.linspace(0.06, math.pi - 0.06, count_)) ** 0.5
    isle = Geo.new_isle()
    rows = [hull.verts(p + side * (x * width * thin)[:, None] + n * (lift + y * thin)[:, None]) for x,
          y in ((-0.5, -0.12), (-0.22, high), (0.22, high), (0.5, -0.12))]  # fmt: skip
    for one, two in zip(rows, rows[1:]):
        for i in range(count_ - 1):
            q = (one[i], one[i + 1], two[i + 1], two[i])
            c = np.cross(hull.v[q[2]] - hull.v[q[0]], hull.v[q[3]] - hull.v[q[1]])
            hull.face(q[::-1] if np.dot(c, n[i]) > 0 else q, code, isle, 0.95, decal=0.0)


def ridges(guide, distances, region, margin, lift, s):
    """Family of ridges beside a guiding line, as far as they lie within a plate of the mask."""
    region = np.array(region, float)
    along = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(np.array(guide, float), axis=0), axis=1))])
    guide = Curve(along, np.array(guide, float))(np.linspace(-3, along[-1] + 6, 70))
    for k, distance in enumerate(distances):
        line = beside(guide, distance)
        inside = [_inside(region, q) and _edge_distance(region, q) > margin for q in line]
        run = line[inside]
        if len(run) > 5:
            filigree(run[(2 * k) % 3 :], lift=lift, high=0.24, s=s)


def mask():
    # A lacquered shield, folded back at the rim
    n = 96
    b = np.arange(n) * 360 / n
    isle = Geo.new_isle()
    middle = hull.vert(MASK.points(0.0, 0.0)[0])
    rings = [hull.verts(MASK.points(np.full(n, a), b)) for a in (0.06, 0.13, 0.2, 0.28, 0.36, 0.45, 0.54, 0.62, 0.70, 0.78, 0.84, 0.9, 0.965)]
    for k in range(n):
        hull.face((middle, rings[0][k], rings[0][(k + 1) % n]), LENS, isle, 0.35)
    for one, two in zip(rings, rings[1:]):
        hull.strip(one, two, LENS, isle, 0.35)
    rim = [hull.verts(p) for p in (MASK.points(np.full(n, 1.0), b) - (0, 0, 0.9), MASK.points(np.full(n, 0.985), b) - (0, 0, 2.6),
          MASK.points(np.full(n, 0.8), b) - (0, 0, 6.5), MASK.points(np.full(n, 0.4), b) - (0, 0, 9.0))]  # fmt: skip
    for i, (one, two) in enumerate(zip([rings[-1], *rim], rim)):
        hull.strip(one, two, SHELL if i < 1 else SINEW, isle, 0.35)
    hull.face(rim[-1], SINEW, isle)
    # Rim: two rows of horn scales that lie over each other, and a hairline of light inside them
    for row, (count_, a0, a1, tall, code) in enumerate(((36, 0.935, 1.075, -0.4, SHELL), (30, 0.915, 1.035, 0.35, HORN))):
        for k in range(count_):
            w = 360 / count_
            long = float(rng.uniform(-0.012, 0.018))
            finekit.shield(hull, MASK, a0, a1 + long, (k + 0.5 * row) * w - w * 0.50, (k + 0.5 * row) * w + w * 0.50, 0.075,
                  (k + 0.5 * row) * w + float(rng.uniform(-1, 1)), 0.42, tall, code, tone(rng), nu=6 + row, nv=5 + 2 * row)  # fmt: skip
    for k in range(18):  # what holds it: sinew from the collar to its back
        t = 20 * k + 6 * math.sin(k * 1.9)
        cord(hull, [polar(t, 13.5, 34), polar(t + 4, 17.5, 37.5), polar(t + 6, 18.5, 41.0)], 0.9, SINEW, waist=0.55)
    for s in (1, -1):
        half_mask(s)
    seam_light(hull, MASK, [MASK.spot(0.01, y) for y in np.linspace(-6, -24, 9)], 0.42, 0.7, lift=0.75)
    # A blade of horn down the middle of the forehead, parted by a line of light
    for s in (1, -1):
        mail(hull, FACE, [(25.5, 0.25 * s), (25.0, 1.3 * s), (17.0, 1.9 * s), (12.0, 1.5 * s), (8.0, 0.7 * s), (7.0, 0.25 * s)], 0.8, SHELL,
              rim=HORN, groove=SINEW, tone=0.7, bite=0, step=1.0, dome=0.2, lip=0.16, deep=0.6)  # fmt: skip
    seam_light(hull, FACE, [(y, 0.0) for y in np.linspace(24.5, 8.5, 8)], 0.36, 0.55, lift=0.35)


def half_mask(s):
    """Right (s = 1) or left half of the face: plates in layers, engraved ridges, eyes."""

    def layer(places, high, code=LENS, shade=0.5, crest=0.0):
        mail(hull, FACE, [(y, s * x) for x, y in places], high, code, rim=SHELL, groove=SINEW, tone=shade, bite=0.0, step=0.95, dome=0.18, lip=0.30,
              deep=0.7, keel=crest)  # fmt: skip

    seam_light(hull, MASK, [(0.895, s * t) for t in np.linspace(10, 172, 26)], 0.42, 0.8, lift=0.30)
    seam_light(hull, FACE, [(y, s * x) for x, y in [*CHEEK_LINE[:7], (10.0, -16.9)]], 0.36, 0.6, lift=0.55)
    seam_light(hull, FACE, [(y, s * x) for x, y in [*BROW_LINE[:6], (20.4, 14.0)]], 0.36, 0.6, lift=0.55)
    brow = [*[tuple(p) for p in beside(BROW_LINE, 0.62)[1:6]], *rim_arc(0.84, 52, 8, 10)]
    cheek = [*[tuple(p) for p in beside(CHEEK_LINE, 0.62)[3:7]], *rim_arc(0.84, 142, 101, 8), (21.0, -3.4), (17.5, -4.6), (12.0, -4.9), (7.6, -4.2)]
    chin = [(1.1, -8.5), *[tuple(p) for p in beside(CHEEK_LINE, -0.62)[4:7]], *rim_arc(0.84, 153, 176, 6)]
    for places, high in ((brow, 0.95), (cheek, 0.80), (chin, 0.70)):
        layer(places, high)
    # Ridges that follow the plates, as fine as the lines on a finger
    ridges(CHEEK_LINE, 1.5 + 1.05 * np.arange(18), cheek, 1.35, 0.80 * 1.14 + 0.13, s)
    ridges(CHEEK_LINE, -1.4 - 0.9 * np.arange(9), chin, 1.2, 0.70 * 1.14 + 0.13, s)
    for i in range(5):  # down the bridge between the eyes
        x = 1.5 + 0.55 * i
        filigree([(x + 0.4, 12.4 - 0.5 * i), (x, 9.5), (x + 0.1, 6.0), (x + 0.5, 2.5), (x + 1.0, -0.6 - 0.2 * i)], 0.24, 0.15, s=s)
    # Orbits around the large eye, with the marks of a compass between them
    for r, start, stop in ((4.7, 15, 345), (5.35, 60, 300), (6.0, 95, 262)):
        turn = np.radians(np.linspace(start, stop, 26))
        filigree([(14 - math.cos(t) * r, 6 + math.sin(t) * r) for t in turn], 0.24, 0.17, s=s)
    for k in range(28):
        t = math.radians(20 + 320 / 27 * k)
        a, b = 4.85, 5.2 if k % 4 else 5.75
        filigree([(14 - math.cos(t) * r, 6 + math.sin(t) * r) for r in np.linspace(a, b, 4)], 0.2, 0.15, s=s)
    script(brow, 0.95 * 1.14 + 0.22, s)
    # Two rows of eyes, the bolts come from the large pair
    for x, y, r in ((14, 6, 3.0), (5.0, 8.4, 1.5), (21.6, 8.8, 1.5), (7.4, 0.6, 1.2), (15.0, -1.6, 1.3), (21.8, 0.8, 1.0)):
        eye(s * x, y, r)


# Signs of her script, as strokes through (along, up) places; a stroke of one place is a dot. They hang
# on a common line at height 0 and are 1 high. Nobody has read them.
SIGNS = (
    (((-0.52, 0.56), (-0.42, 0.20), (0.0, 0.05), (0.42, 0.20), (0.52, 0.56)), ((-0.27, 0.54), (0.0, 0.32), (0.27, 0.54)), ((0.0, 0.66), (0.05, 1.26))),
    (((-0.36, -0.42), (-0.06, 0.20), (-0.04, 0.74), (0.26, 1.24)), ((0.24, 0.24),), ((0.40, 0.56),), ((-0.44, 0.66),)),
    (((-0.50, 0.02), (-0.16, 0.46), (-0.42, 0.94)), ((-0.14, 0.10), (0.18, 0.50), (-0.06, 0.88)), ((0.24, -0.34), (0.56, 0.42), (0.30, 1.20))),
    (((0.50, 0.02), (0.14, 0.52), (0.52, 1.10)), ((-0.12, 0.20),), ((-0.26, 0.52),), ((-0.12, 0.84),)),
    (((-0.60, 0.26), (0.0, 0.04), (0.60, 0.26)), ((-0.34, 0.38), (-0.42, 0.82)), ((0.0, 0.30), (0.06, 1.18)), ((0.36, 0.40), (0.26, 0.70))),
    (((-0.56, 0.96), (0.08, 0.98), (0.44, 0.54), (0.16, 0.06)), ((-0.46, 0.64), (-0.04, 0.60), (0.10, 0.34)), ((-0.36, 0.22),)),
    (((0.04, -0.38), (0.16, 0.42), (-0.10, 0.90), (-0.50, 0.98)), ((0.12, 0.50), (0.42, 0.62), (0.52, 1.02)), ((-0.34, 0.40),)),
)  # fmt: skip


def script(region, lift, s):
    """A line of signs in the panel over the brow. It follows the lower edge, the signs shrink where the
    panel gets narrow and stop where it has no room, and they shine half as bright as the lines around."""
    region, guide, margin = np.array(region, float), np.array(BROW_LINE, float), 1.05
    along = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(guide, axis=0), axis=1))])
    guide = Curve(along, guide)(np.linspace(0, along[-1], 240))
    step, line = along[-1] / 239, beside(guide, 2.2)
    up = unit(line - guide)

    def free(q):
        return _inside(region, q) and _edge_distance(region, q) > margin

    room = np.array([next((h for h in np.arange(3.2, 0, -0.1) if free(p) and free(p + n * h)), 0.0) for p, n in zip(line, up)])
    i, spans = 0, []
    while i < len(line):
        tall = 0.80 * room[i] * (0.82 + 0.18 * math.sin(len(spans) * 2.4 + 1.2))
        half = int(tall * 0.40 / step)
        if tall < 0.7 or i + 2 * half >= len(line) or room[i + 2 * half] < 0.65 * room[i]:
            i += 1
            continue
        for stroke in SIGNS[len(spans) % len(SIGNS)]:
            places = [line[int(np.clip(i + half + a * tall * 0.60 / step, 0, len(line) - 1))] + up[i + half] * v * tall for a, v in stroke]
            if len(places) > 1:
                finekit.vein(hull, FACE, [(y, s * x) for x, y in places], 0.07 * tall, 0.36, lift, lips=None)
                continue
            m, r = FACE.frame(places[0][1], s * places[0][0], lift), 0.05 * tall
            lathe(hull, [(-0.02, r), (r * 0.3, r * 0.7), (r * 0.4, 0)], look(m[:3, 3], m[:3, 1]), 8, STRIP, emit=[0.26, 0.34, 0.36], cap=(False, False))
        spans.append((i, i + 2 * half))
        i += 2 * half + max(int(tall * 0.28 / step), 1)
    path = line[np.linspace(spans[0][0], spans[-1][1], 12).astype(int)]  # what they hang on, a hair of light
    finekit.vein(hull, FACE, [(y, s * x) for x, y in path], 0.09, 0.16, lift, lips=None)


def eye(x, y, r):
    """A black pearl set into the shield. The large ones look back through a slit; the small ones are
    wells with a light at the bottom."""
    a, b = MASK.spot(x, y)
    p, n = (v[0] for v in MASK.at(np.array([a]), np.array([b])))
    n = unit(n + vec(0, 0, 0.8))
    m = look(p, n)
    big = r > 2
    lathe(hull, [(-0.6 * r, 1.42 * r), (0.02 * r, 1.40 * r), (0.12 * r, 1.34 * r), (0.13 * r, 1.27 * r), (0.04 * r, 1.23 * r), (0.05 * r, 1.18 * r),
          (0.24 * r, 1.13 * r), (0.30 * r, 1.05 * r), (0.16 * r, 0.93 * r)], m,
          40 if big else 24, codes=[SHELL, SHELL, HORN, SINEW, SINEW, SHELL, HORN, SHELL], cap=(False, False), tone=0.7)  # fmt: skip
    if big:
        finekit.eyeball(hull, p - n * 0.10 * r, n, r * 0.92, LAMP, 0.75)
        for k in range(11):  # lashes of horn over the upper lid
            t = math.radians(12 + 15.6 * k)
            out = m[:3, 0] * math.cos(t) + m[:3, 1] * math.sin(t)
            spike(hull, p + out * r * 1.33, p + out * r * (1.62 + 0.10 * math.sin(k * 2.0)) + n * r * 0.42, r * 0.075, code=HORN, bend=n * r * 0.05)
        return
    # The ball, open in front; the well in it; a bead of light deep inside
    ball = [(r * 0.92 * math.sin(t) - 0.05 * r, r * 0.97 * math.cos(t)) for t in np.linspace(-0.2, 0.86, 6)]
    lathe(hull, [*ball, (r * 0.60, r * 0.52), (r * 0.30, r * 0.44)], m, 24, LENS, cap=(False, False))
    lathe(hull, [(r * 0.42, r * 0.475), (r * 0.10, r * 0.40), (-r * 0.02, r * 0.26)], m, 24, LAMP, emit=[0.10, 0.30, 0.62], cap=(False, False))
    lathe(hull, [(-r * 0.03, r * 0.27), (r * 0.10, r * 0.20), (r * 0.16, 0)], m, 14, LAMP, emit=[0.5, 0.95, 1.0], cap=(False, False))


def crown():
    """A halo of needles behind the mask, like the pins that hold a weaver's hair."""
    for k in range(13):
        turn = -96 + 16 * k
        long = 21 - 0.0011 * abs(turn) ** 2 + (3.0 if k % 2 == 0 else -3.5)
        foot, tip = polar(turn, 17, 31), polar(turn, 24 + long, 20 - long * 0.25)
        middle = polar(turn, 28, 31)
        needle = Sweep([(foot, 1.3, 1.6), (middle, 1.5, 1.0), (foot * 0.3 + tip * 0.7, 0.8, 0.5), (tip, 0.06, 0.05)], up=(0, 0, 1), keel=1.3)
        shells(hull, needle, [0.0, 0.22, 0.42, 1.0], count=10, flare=0.12, rng=rng, code=HORN if k % 2 else SHELL)
        if k % 2 == 0:
            seam_light(hull, needle, [(a, 0.25) for a in np.linspace(0.38, 0.85, 7)], 0.36, 0.8, lift=0.12)
        for a in (0.5, 0.62, 0.73):  # barbs along both edges
            for b in (0.0, 0.5):
                p = needle.points(np.array([a]), np.array([b]))[0]
                out = unit(p - needle.centre(a)[0])
                spike(hull, p - out * 0.2, p + out * 1.5 * (1.3 - a) + unit(tip - middle) * 1.3, 0.26, code=HORN)
        lathe(hull, [(-1.2, 2.4), (0.6, 2.3), (1.5, 1.9), (1.7, 1.5), (1.2, 1.2)], look(polar(turn, 18.6, 31), polar(turn, 1, 0.1), (0, 0, 1)), 18,
              codes=[SHELL, HORN, HORN, SINEW], cap=(False, False), tone=0.55)  # fmt: skip
    # Palps: two small arms under the chin that hold the end of a thread
    for s in (1, -1):
        path = [(s * 9, -13, 31), (s * 18, -22, 36), (s * 17.5, -32, 43), (s * 10, -38, 51), (s * 2.2, -36.5, 57)]
        arm = Sweep([(p, w, h) for p, (w, h) in zip(path, ((2.6, 2.4), (2.4, 2.2), (1.7, 1.6), (1.0, 1.0), (0.08, 0.08)))], up=(0, 1, 0.3), keel=1.15)
        core(hull, arm, 12, 12, 0.82)
        shells(hull, arm, [0.0, 0.26, 0.52, 0.76, 1.0], count=14, flare=0.16, rng=rng, glow=True)
        for a in np.linspace(0.56, 0.9, 8):
            p = arm.points(np.array([a]), np.array([0.25]))[0]
            spike(hull, p, p + (s * 0.6, 2.6 * (1.4 - a), 1.8), 0.32, code=HORN)
        for a, r in ((0.27, 2.5), (0.52, 1.9), (0.76, 1.2)):  # rings of horn at the joints, a cord across each
            c, way = arm.centre(a)[0], unit(arm.centre(a + 0.01)[0] - arm.centre(a - 0.01)[0])
            lathe(hull, [(-0.5 * r, r * 1.02), (-0.3 * r, r * 1.22), (0.1 * r, r * 1.24), (0.3 * r, r * 1.05)], look(c, way), 20, HORN,
                  cap=(False, False), tone=0.6)  # fmt: skip
            p, q = arm.points(np.array([a - 0.09, a + 0.09]), np.array([0.72, 0.72]))
            cord(hull, [p, (p + q) / 2 + unit((p + q) / 2 - c) * r * 0.35, q], r * 0.22, SINEW, waist=0.6)
        fangs(s)
    thread(hull, [(2.0, -36.4, 56.8), (1.3, -35.5, 57.4), (0.0, -35.1, 57.7), (-1.3, -35.5, 57.4), (-2.0, -36.4, 56.8)], 0.16, 1.0)


def fangs(s):
    """Under the chin: a fang on a thick base, folded like a pocket knife, and two feelers beside it."""
    base = Sweep([((s * 6.5, -15, 33), 3.0, 3.4), ((s * 7.6, -21.5, 37.5), 3.3, 3.8), ((s * 7.4, -27.0, 41.0), 2.6, 3.0),
          ((s * 6.8, -30.2, 43.0), 1.7, 2.0)], up=(0, 0.4, 1), keel=1.05)  # fmt: skip
    core(hull, base, 14, 8, 0.86)
    shells(hull, base, [0.0, 0.36, 0.68, 1.0], count=16, flare=0.12, rng=rng, end=False)
    knuckle = look((s * 6.7, -30.4, 43.4), (s, 0, 0))
    lathe(hull, [(-1.9, 0.9), (-1.8, 1.7), (-1.2, 2.0), (-0.9, 1.75), (0.9, 1.75), (1.2, 2.0), (1.8, 1.7), (1.9, 0.9)], knuckle, 22,
          codes=[HORN, HORN, HORN, SINEW, HORN, HORN, HORN], cap=(True, True), tone=0.65)  # fmt: skip
    path = [(s * 6.7, -30.4, 43.4), (s * 6.4, -34.6, 45.4), (s * 4.9, -38.0, 48.6), (s * 2.6, -39.0, 52.0), (s * 1.2, -38.0, 54.4)]
    hook = rib(hull, path, 1.25, 1.05, rng, breaks=4, count=12, up=(0, 0.5, 1), code=HORN, tip=0.5)
    seam_light(hull, hook, [(a, 0.25) for a in np.linspace(0.12, 0.62, 7)], 0.3, 0.7, lift=0.12)
    for a in np.linspace(0.25, 0.78, 8):  # a saw on its inner side
        p = hook.points(np.array([a]), np.array([0.5 if s > 0 else 0.0]))[0]
        spike(hull, p + (s * 0.1, 0, 0), p + (-s * 0.85 * (1.3 - a), 0.25, 0.5), 0.16, code=HORN)
    for k, (x, y, reach) in enumerate(((3.2, -19.0, 0.8), (11.6, -18.5, 1.0))):
        path = [(s * x, y, 36), (s * (x + 0.8), y - 6 * reach, 41), (s * (x + 0.2), y - 11 * reach, 46), (s * (x - 1.6), y - 13.5 * reach, 50.5 + k)]
        rib(hull, path, 0.72, 0.66, rng, breaks=6, count=9, up=(0, 0.4, 1), code=SHELL, tip=1.0, glow=k == 1)


def thread(geo, points, radius, emit, sides=5, soft=True):
    """Strand of light. `soft` lays a curve through the points."""
    points = np.array([vec(*p) for p in points])
    count_ = len(points)
    radius = np.broadcast_to(np.asarray(radius, float), count_)
    emit = np.broadcast_to(np.asarray(emit, float), count_)
    if soft and count_ > 2:
        along = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(points, axis=0), axis=1))])
        fine_ = np.linspace(0, along[-1], int(np.clip(along[-1] / 1.6, count_ * 2 + 1, 40)))
        points = through(along, points, fine_)
        radius, emit = np.interp(fine_, along, radius), np.interp(fine_, along, emit)
    isle = Geo.new_isle()
    rings, turn = [], np.arange(sides) * 2 * math.pi / sides
    way = unit(np.gradient(points, axis=0))
    side = unit(np.cross(way[0], (0, 0, 1) if abs(way[0][2]) < 0.9 else (0, 1, 0)))
    for p, d, r, e in zip(points, way, radius, emit):
        side = unit(side - d * np.dot(side, d))
        rings.append(geo.verts(p + r * (np.cos(turn)[:, None] * side + np.sin(turn)[:, None] * np.cross(d, side)), 0, e))
    for one, two in zip(rings, rings[1:]):
        geo.strip(one, two, STRIP, isle)
    geo.face(rings[0], STRIP, isle)
    geo.face(rings[-1], STRIP, isle)


# --- legs -----------------------------------------------------------------------------------


def leg_path(r, z, lean=0.0):
    """Place in the plane of the first leg."""
    return polar(30 + lean, r, z)


def sockets():
    """What stays at the body when a leg is torn off: a cup of horn with a dark, open joint."""
    for k in range(6):
        t = 30 + 60 * k
        d = polar(t, 1, 0)
        side = polar(t + 90, 1, 0)
        m = look(polar(t, 15.5, 5.0), unit(d + vec(0, 0, 0.18)), (0, 0, 1))
        lathe(hull, [(-3, 7.4), (1.6, 7.25), (2.2, 6.9), (2.5, 6.9), (4.4, 6.05), (4.9, 5.5), (5.4, 4.8), (5.1, 4.3)], m, 36,
              codes=[SHELL, SHELL, SINEW, SHELL, HORN, HORN, HORN], cap=(False, False), tone=0.6)  # fmt: skip
        folds(hull, [(5.1, 4.35), (4.5, 4.0), (4.1, 4.15), (3.5, 3.75), (3.0, 3.85), (2.4, 3.45), (1.9, 3.5), (1.4, 3.2), (0.9, 2.9), (0.6, 0.1)], m,
              30, lobes=((6, 0.03), (9, 0.02)))  # fmt: skip
        lathe(hull, [(1.0, 3.0), (1.35, 2.4), (1.15, 1.4), (1.5, 0.9), (1.7, 0)], m, 24, codes=[HIDDEN, STRIP, STRIP, STRIP],
              emit=[0.06, 0.10, 0.16, 0.4, 0.55], cap=(False, False))  # fmt: skip
        for j in range(12):  # teeth of horn around the cup
            q = 2 * math.pi * j / 12
            out = m[:3, 0] * math.cos(q) + m[:3, 1] * math.sin(q)
            c = m[:3, 3]
            spike(hull, c + out * 6.3 + m[:3, 2] * 3.4, c + out * 5.9 + m[:3, 2] * 6.7, 0.62, code=HORN, bend=out * 0.35)
        for q in (-1, 1):  # tendons from the collar to the joint
            rib(hull, [polar(t + q * 24, 18.5, 17), polar(t + q * 17, 22.5, 12), polar(t + q * 8, 21.8, 8.5)], 0.7, 0.6, rng, breaks=2, count=9,
                  up=d, code=SINEW, tip=0.0)  # fmt: skip
            for j, (turn, z) in enumerate(((21, -3.0), (13, -7.0), (17, 15.5))):
                far = polar(t + q * turn, 16.5, z)
                grip = math.radians((8, -42, 52)[j])
                near = m[:3, 3] + m[:3, 2] * 3.2 + (side * q * math.cos(grip) + m[:3, 1] * (1 if m[2, 1] > 0 else -1) * math.sin(grip)) * 6.2
                cord(hull, [far, (far + near) / 2 + d * 2.2 + side * q * 0.8, near], 0.62 - 0.1 * j, SINEW, waist=0.5)


def ram(geo, a, b, r):
    """Piston between two bones, black with a bright rod."""
    a, b = vec(*a), vec(*b)
    d = unit(b - a)
    long = float(np.linalg.norm(b - a))
    section = [(0, r * 0.6), (r * 0.5, r * 1.2), (r * 1.1, r * 1.2), (r * 1.4, r), (long * 0.50, r), (long * 0.52, r * 1.22),
          (long * 0.58, r * 1.22), (long * 0.60, r * 0.55), (long, r * 0.55)]  # fmt: skip
    lathe(geo, section, look(a, d, (0, 0, 1) if abs(d[2]) < 0.9 else (0, 1, 0)), 14, codes=[SECONDARY] * 7 + [BARE],
          wear=[0, 1, 1, 0, 0, 1, 1, 0, 0], cap=(True, True), tone=0.5)  # fmt: skip
    for p in (a, b):
        lathe(geo, [(-r * 0.9, r * 0.9), (-r * 0.7, r * 1.25), (r * 0.7, r * 1.25), (r * 0.9, r * 0.9)],
              look(p, np.cross(d, unit(np.cross(d, (0.3, 0.2, 1))))), 14, HORN, cap=(True, True), tone=0.6)  # fmt: skip


def leg():
    geo = model.part("leg_1")
    d = polar(30, 1, 0)
    side = polar(120, 1, 0)
    up = vec(0, 0, 1)
    # Hip: folds of sinew around the ball, a ring of horn, cords that swing the thigh
    hip = look(leg_path(20, 6), d)
    folds(geo, [(4.3 * math.sin(t) * (1 + 0.03 * math.sin(t * 16)), 4.3 * math.cos(t) * (1 + 0.045 * math.cos(t * 16))) for t in np.linspace(-1.35,
          1.25, 20)], hip, 26, lobes=((7, 0.02), (11, 0.015)))  # fmt: skip
    lathe(geo, [(0.4, 4.3), (0.7, 5.0), (1.5, 5.15), (2.0, 4.8), (2.2, 4.0)], look(leg_path(20.4, 6.4), unit(d + up * 0.7)), 30,
          codes=[SHELL, HORN, HORN, SINEW], cap=(False, False), tone=0.55)  # fmt: skip
    # Thigh: a long, slightly bowed beam in six sleeves, with a second bone under it
    thigh = Sweep([(leg_path(19, 5.2), 3.6, 3.8), (leg_path(25, 10.5), 3.9, 4.4), (leg_path(35, 16.8), 3.1, 3.6), (leg_path(46, 21.0), 2.5, 2.9),
          (leg_path(54, 22.8), 2.3, 2.7), (leg_path(59, 22.6), 2.8, 3.0)], up=(0, 0, 1), keel=1.12)  # fmt: skip
    core(geo, thigh, 14, 14, 0.80)
    breaks = [0.0, 0.17, 0.35, 0.53, 0.70, 0.86, 1.0]
    shells(geo, thigh, breaks, count=16, flare=0.15, rng=rng, glow=True, end=False)
    for a0, a1 in zip(breaks[1:-1], breaks[2:]):  # a second plate over the back of each sleeve
        for b in (0.13, 0.37):
            finekit.shield(geo, thigh, a0 + 0.012, a1 - 0.03, b - 0.085, b + 0.085, 0.05, b + (0.02 if b < 0.25 else -0.02), 0.34, 0.75, SHELL,
                  tone(rng), nu=7, nv=7)  # fmt: skip
    for b in (0.0, 0.5):
        seam_light(geo, thigh, [(a, b + (0.02 if b else -0.02)) for a in np.linspace(0.20, 0.84, 12)], 0.5, 0.85, lift=0.75)
    bone = [leg_path(21, 0.5), leg_path(29, 7.0), leg_path(41, 13.6), leg_path(52, 17.2), leg_path(58, 18.6)]
    rib(geo, bone, 1.1, 1.2, rng, breaks=5, count=11, up=(0, 0, 1), tip=0.0)
    for a, r, z in ((0.33, 32, 9.2), (0.55, 42, 13.8), (0.75, 50.5, 16.6)):
        p = thigh.points(np.array([a]), np.array([0.75]))[0]
        rib(geo, [p, (p + leg_path(r, z)) / 2 + d * 1.2, leg_path(r, z)], 0.6, 0.6, rng, breaks=2, count=8, up=d, code=SINEW, tip=0.0)
    for s in (1, -1):  # muscle between the two bones, and the rams that lift the shin
        for a, r, z in ((0.24, 34, 9.0), (0.42, 44, 13.6), (0.60, 52, 16.4)):
            p = thigh.points(np.array([a]), np.array([0.75 + 0.10 * s]))[0]
            q = leg_path(r, z) + side * s * 0.7
            cord(geo, [p, (p + q) / 2 + side * s * 0.5 + (0, 0, 0.6), q], 0.46, SINEW, waist=0.45)
        ram(geo, thigh.points(np.array([0.60]), np.array([0.75 + 0.16 * s]))[0] + side * s * 0.3, leg_path(63.5, 17.4) + side * s * 2.0, 0.62)
    for a in (0.24, 0.42, 0.60, 0.77):  # a crest of thorns on its back
        p = thigh.points(np.array([a]), np.array([0.25]))[0]
        spike(geo, p - (0, 0, 0.5), p + (0, 0, 4.6) + d * 3.4, 0.75, code=HORN, bend=(0, 0, 0.6))
        for s in (1, -1):
            q = thigh.points(np.array([a + 0.02]), np.array([0.25 + 0.05 * s]))[0]
            spike(geo, q, q + (0, 0, 2.0) + d * 1.6 + side * s * 0.7, 0.36, code=HORN, bend=(0, 0, 0.2))

    # Knee: a burning joint between two cheeks of horn, laced with sinew
    knee = leg_path(60, 22)
    axle = look(knee, side, d)
    lathe(geo, [(5.4 * math.sin(t), 5.4 * math.cos(t)) for t in np.linspace(-math.pi / 2 + 0.05, math.pi / 2 - 0.05, 15)], axle, 30, HEART,
          emit=[1.0] * 15, cap=(False, False))  # fmt: skip
    for s in (1, -1):
        section = [(2.3, 4.6), (2.6, 5.7), (3.0, 6.25), (3.4, 6.4), (3.7, 6.25), (3.8, 5.9), (4.1, 5.8), (4.6, 5.45), (4.7, 4.9), (4.55, 4.6),
              (5.0, 4.3), (5.7, 3.7), (6.0, 3.1), (6.05, 2.4), (5.8, 2.1), (5.5, 1.8)]  # fmt: skip
        codes = [SINEW, HORN, HORN, HORN, HORN, SINEW, SHELL, SHELL, SHELL, SINEW, SHELL, SHELL, SHELL, HORN, HORN]
        lathe(geo, [(s * z, r) for z, r in section], axle, 30, codes=codes, cap=(False, False), tone=0.6)
        lathe(geo, [(s * z, r) for z, r in ((5.35, 1.95), (5.5, 1.5), (5.45, 1.0), (5.75, 0.6), (5.8, 0))], axle, 20,
              codes=[HIDDEN, STRIP, STRIP, STRIP], emit=[0.3, 0.35, 0.5, 0.9, 1.0], cap=(False, False))  # fmt: skip
        for k in range(14):  # grips around the cheek
            t = 2 * math.pi * k / 14
            out = d * math.cos(t) + up * math.sin(t)
            box(geo, (0.7, 0.5, 1.5), look(knee + side * s * 5.35 + out * 4.05, out, side * s), 0.1, HORN, tone=0.45, taper=0.12)
    for t, r in ((-14, 0.42), (28, 0.36), (152, 0.36), (194, 0.42), (226, 0.5), (252, 0.44)):  # cords over the fire
        out = d * math.cos(math.radians(t)) + up * math.sin(math.radians(t))
        path = [knee + (out * math.cos(q) + side * math.sin(q)) * 5.75 for q in np.linspace(-0.62, 0.62, 5)]
        cord(geo, path, r, SINEW, waist=0.55)
    for q, (a, long) in enumerate(((78, 13), (52, 9), (104, 9.5), (26, 5.5), (130, 6))):  # fan of blades over the joint
        t = math.radians(a)
        out = d * math.cos(t) + up * math.sin(t)
        w = 1.4 if q == 0 else 1.0
        fan = Sweep([(knee + out * 4.6, w * 1.6, w * 0.6), (knee + out * 7.5, w * 1.7, w * 0.55), (knee + out * (6 + long * 0.75) + d * 0.8, w * 0.9,
              w * 0.35), (knee + out * (6 + long) + d * 2.0, 0.06, 0.05)], up=np.cross(out, side), keel=1.3)  # fmt: skip
        shells(geo, fan, [0.0, 0.30, 0.55, 1.0], count=12, flare=0.12, rng=rng, code=SHELL if q else HORN)
        for s in (1, -1):  # smaller ones flank each blade
            tip = knee + out * (6 + long * 0.55) + side * s * 2.6 + d * 0.8
            spike(geo, knee + out * 5.2 + side * s * 1.6, tip, 0.42, code=HORN, bend=out * 0.4)

    # Shin: a scythe that ends in a needle, with a line of light on its inner edge
    shin = Sweep([(leg_path(61.5, 21.4), 2.6, 3.2), (leg_path(67, 19.4), 2.7, 3.4), (leg_path(77, 13.6), 2.1, 2.7), (leg_path(88, 3.6), 1.5, 2.0),
          (leg_path(96, -6.4), 0.95, 1.3), (leg_path(101, -15.5), 0.5, 0.7), (leg_path(104.5, -26), 0.05, 0.06)], up=(0, 0, 1), keel=1.4)  # fmt: skip
    core(geo, shin, 12, 16, 0.80, a1=0.92)
    breaks = [0.0, 0.16, 0.34, 0.52, 0.70, 0.85, 1.0]
    shells(geo, shin, breaks, count=14, flare=0.13, rng=rng, glow=True, code=HORN)
    seam_light(geo, shin, [(a, 0.75) for a in np.linspace(0.10, 0.80, 14)], 0.6, 0.95, lift=0.35)
    for s in (0.0, 0.5):  # greaves of shell on both sides
        for a0, a1 in ((0.03, 0.18), (0.18, 0.36), (0.36, 0.53)):
            b = s + 0.0
            finekit.shield(geo, shin, a0, a1, b - 0.10, b + 0.10, 0.07, b, 0.32, 0.55, SHELL, tone(rng), nu=8, nv=7)
    for a in (0.26, 0.40, 0.54, 0.67, 0.78):
        p = shin.points(np.array([a]), np.array([0.25]))[0]
        spike(geo, p, p + d * 3.8 * (1.2 - a) + (0, 0, 2.6 * (1.2 - a)), 0.6 * (1.3 - a), code=SHELL, bend=d * 0.4)
    for k, a in enumerate(np.linspace(0.20, 0.84, 15)):  # teeth along the inner edge, on both sides of the light
        s = 1 if k % 2 else -1
        p, n = (v[0] for v in shin.at(np.array([a]), np.array([0.75 + 0.055 * s])))
        spike(geo, p - n * 0.1, p + n * 1.5 * (1.25 - a) + unit(leg_path(101, -15) - leg_path(77, 13)) * 0.9 * (1.3 - a), 0.30 * (1.35 - a),
              code=HORN)  # fmt: skip
    # Claw: two hooks spread behind the needle
    for s in (1, -1):
        foot = shin.centre(0.86)[0]
        path = [foot, foot + side * s * 1.7 + (0, 0, -1.6) + d * 0.4, foot + side * s * 2.5 + (0, 0, -4.6) + d * 1.2,
              foot + side * s * 1.6 + (0, 0, -7.4) + d * 2.4]  # fmt: skip
        rib(geo, path, 0.46, 0.55, rng, breaks=3, count=9, up=d, code=HORN, tip=0.6)
    knob = look(shin.centre(0.86)[0], unit(shin.centre(0.88)[0] - shin.centre(0.84)[0]))
    lathe(geo, [(-1.4, 0.75), (-0.9, 1.35), (-0.2, 1.5), (0.4, 1.3), (0.9, 0.7)], knob, 18, codes=[SHELL, SHELL, HORN, HORN], cap=(False, False),
          tone=0.6)  # fmt: skip
    # The eye of the needle: the thread runs through it
    eye_at = leg_path(98.5, -10.4)
    ring = look(eye_at + d * 1.6 + (0, 0, 1.6), side)
    lathe(geo, [(-0.35, 1.65), (-0.42, 2.0), (-0.3, 2.35), (0, 2.45), (0.3, 2.35), (0.42, 2.0), (0.35, 1.65), (0, 1.55), (-0.35, 1.65)], ring, 26,
          HORN, cap=(False, False), tone=0.7)  # fmt: skip
    thread(geo, [ring[:3, 3] - side * 3.0 + (0, 0, -3.4), ring[:3, 3] - side * 1.0 + (0, 0, -1.6), ring[:3, 3] + (0, 0, -1.3),
          ring[:3, 3] + side * 1.2 + (0, 0, -2.0), ring[:3, 3] + side * 2.6 + (0, 0, -5.0)], [0.05, 0.12, 0.14, 0.12, 0.04], 0.6)  # fmt: skip
    model.pivot("leg_1", (*leg_path(20, 6)[:2], 6))
    for k in range(1, 6):
        model.copy(f"leg_{k + 1}", "leg_1", rotate("z", -60 * k))


SPOKES = (0.0, 0.27, 0.5, 0.73, 1.0)  # where the threads from the body cross those between the legs


def web():
    """Threads between the first leg and the second. Each hangs in a soft bow from spoke to spoke,
    and where strands cross they are tied: a knot, sometimes with a drop of light under it."""
    geo = model.part("web_1")
    dice = finekit.DICE

    def leg_z(r):
        return float(np.interp(r, [20, 35, 46, 60, 77, 88, 96, 101], [6, 13, 17, 18, 11, 1.5, -8, -16]))

    def place(r, k):
        """k runs from one leg to the other."""
        sag = 1 - 0.115 * math.sin(math.pi * k)
        i = int(np.clip(np.searchsorted(SPOKES, k, "right") - 1, 0, 3))
        f = (k - SPOKES[i]) / (SPOKES[i + 1] - SPOKES[i])
        sag *= 1 - 0.045 * 4 * f * (1 - f)
        a, b = polar(30, r, leg_z(r)), polar(90, r, leg_z(r))
        p = a * (1 - k) + b * k
        return p * (sag, sag, 1) - (0, 0, 2.2 * math.sin(math.pi * k) + 0.02 * r * 4 * f * (1 - f))

    # Strong at the legs, faint in the middle; the outer ones are still being drawn
    for r, k0, k1, thick, bright in ((25.5, 0, 1, 0.12, 0.3), (31, 0, 1, 0.20, 0.5), (35, 0, 1, 0.09, 0.26), (39, 0, 1, 0.14, 0.34),
          (43, 0, 1, 0.09, 0.24), (47, 0, 1, 0.14, 0.34), (56, 0, 1, 0.20, 0.42),
                                     (68, 0, 0.72, 0.15, 0.4), (68, 0.9, 1, 0.15, 0.4), (80, 0.62, 1, 0.15, 0.4), (80, 0, 0.16, 0.13, 0.4),
                                     (92, 0, 0.3, 0.13, 0.4)):  # fmt: skip
        whole = k0 == 0 and k1 == 1
        ks = np.linspace(k0, k1, max(9, round(32 * (k1 - k0)) + 1))
        if whole:
            glow = [max(0.06, bright * (1 - 0.92 * math.sin(math.pi * k) ** 0.6)) for k in ks]
        else:
            glow = [max(0.06, bright * abs((k1 if k0 == 0 else k0) - k) / (k1 - k0)) for k in ks]
        path = [place(r, k) for k in ks]
        if not whole:  # a loose end curls
            for i, k in enumerate(ks):
                w = abs(k - (k0 if k0 == 0 else k1)) / (k1 - k0)
                path[i] = path[i] + (vec(0, 0, -3.4) + polar(60, -2.4, 0)) * w**3
        thread(geo, path, np.linspace(thick, thick * 0.6, len(ks)) if k0 == 0 and not whole else thick, glow, sides=5 if thick > 0.12 else 4,
              soft=False)  # fmt: skip
    for k, r1 in ((0.27, 68), (0.5, 60), (0.73, 80)):
        thread(geo, [place(r, k) for r in np.linspace(22, r1, 9)], np.linspace(0.16, 0.07, 9), [0.5, 0.42, 0.34, 0.28, 0.22, 0.18, 0.14, 0.1, 0.06])
        for r in (31, 39, 47, 56):
            p = place(r, k)
            q = float(dice.uniform(0.34, 0.56))
            m = look(p, unit(p * (1, 1, 0)))
            lathe(geo, [(-q * 1.5, 0.05), (-q * 0.7, q * 0.40), (-q * 0.35, q * 0.36), (0, q * 0.62), (q * 0.35, q * 0.36), (q * 0.7, q * 0.40),
                  (q * 1.5, 0.05)], m, 9, STRIP, emit=[0.3, 0.6, 0.35, 0.8, 0.35, 0.6, 0.3],
                  cap=(False, False))  # fmt: skip
            if dice.random() < 0.55:  # a drop on a thread of its own
                long = float(dice.uniform(1.6, 4.2))
                end = p + vec(0, 0, -long) + unit(p * (1, 1, 0)) * -0.5
                thread(geo, [p, (p + end) / 2 + (0, 0, -0.1), end], 0.05, [0.3, 0.2, 0.25])
                lathe(geo, [(-0.42, 0.02), (-0.18, 0.17), (0.08, 0.22), (0.26, 0.12), (0.3, 0.0)], look(end, (0, 0, -1), (0, 1, 0)), 9, STRIP,
                      emit=[0.4, 0.7, 0.9, 0.9, 0.9], cap=(False, False))  # fmt: skip
    model.pivot("web_1", (0, 0, 6))
    for k in range(1, 6):
        model.copy(f"web_{k + 1}", "web_1", rotate("z", -60 * k))


# --- loom -----------------------------------------------------------------------------------


def loom():
    heart = model.part("loom")
    m = look(LOOM, (0, 0, -1))
    R = 12.6
    lathe(heart, [(R * math.sin(t), R * math.cos(t)) for t in np.linspace(-1.25, math.pi / 2 - 0.03, 20)], m, 40, HEART, emit=[1.0] * 20,
          cap=(False, False))  # fmt: skip
    for k in range(10):  # veins over the gland, each with a branch
        for branch in (0, 1):
            t0, path = 36 * k + 9, []
            stop = 1.42 if not branch else 0.95
            for j, q in enumerate(np.linspace(0.02 if not branch else 0.42, stop, 11)):
                u = j / 10
                t = math.radians(t0 + 9 * math.sin((q * 4.6) * 1.0 + k) + branch * (13 if k % 2 else -13) * u)
                lift = 1.015 + 0.012 * math.sin(u * math.pi)
                path.append((m @ np.array([math.cos(t) * math.cos(q) * R * lift, math.sin(t) * math.cos(q) * R * lift, math.sin(q) * R * lift,
                      1]))[:3])  # fmt: skip
            size = (0.62 if not branch else 0.36) * np.linspace(1, 0.12, 11) ** 0.7
            vein = Sweep([(p, w, w * 0.8) for p, w in zip(path, size)], up=(0, 0.01, -1), keel=1.0)
            shells(heart, vein, [0.0, 0.3, 0.6, 1.0] if not branch else [0.0, 1.0], count=9, flare=0.14, rng=rng, code=HORN if not branch else SINEW)
    model.pivot("loom", LOOM)

    # Collar of the abdomen: a gum of folds that holds the gland
    back = look((0, 0, 0), (0, 0, -1))
    lathe(hull, [(38.5, 15.8), (41.0, 16.7), (43.4, 16.7), (44.6, 16.1), (44.9, 15.5)], back, 48, codes=[SHELL, SHELL, HORN, HORN],
          cap=(False, False), tone=0.6)  # fmt: skip
    folds(hull, [(44.9, 15.55), (45.6, 15.0), (45.4, 14.4), (45.9, 13.9), (45.6, 13.3), (45.7, 12.9), (44.6, 12.4), (41, 12.0)], back, 60,
          lobes=((20, 0.012), (9, 0.012)), drift=0.2)  # fmt: skip
    # The frame: a hoop of horn wound with thread, and a rail of light in it
    lathe(hull, [(48.6, 24.4), (48.25, 25.0), (48.2, 25.7), (48.6, 26.4), (49.3, 26.75), (50.3, 26.75), (51.0, 26.4), (51.4, 25.7), (51.35, 25.0),
          (51.0, 24.4), (48.6, 24.4)], back, 96,
          codes=[SINEW, SHELL, SHELL, HORN, HORN, HORN, SHELL, SHELL, SINEW, STRIP], emit=[0.5, 0, 0, 0, 0, 0, 0, 0, 0, 0.5, 0.5],
          cap=(False, False), tone=0.5)  # fmt: skip
    lathe(hull, [(46.6, 19.7), (46.3, 20.2), (46.6, 20.7), (47.2, 20.7), (47.5, 20.2), (47.2, 19.7), (46.6, 19.7)], back, 84,
          codes=[SHELL, SHELL, HORN, HORN, SHELL, SHELL], cap=(False, False), tone=0.55)  # fmt: skip
    for k in range(60):  # windings on the hoop, in bundles
        if k % 6 in (2, 3):
            continue
        t = 6 * k + 0.9 * math.sin(k * 2.1)
        hoop = [(24.25, -48.4), (25.7, -47.95), (26.95, -48.9), (26.95, -50.7), (25.7, -51.65), (24.25, -51.2)]
        pipe(hull, [polar(t + 0.35 * j, r, z) for j, (r, z) in enumerate([*hoop, hoop[0]])], 0.2, 6, SINEW if k % 3 else HORN)
    spokes = 10
    for k in range(spokes):
        t = 360 / spokes * k
        # Spinneret: a finger that holds the frame and bends over the gland
        path = [(polar(t, 14.5, -37), 2.3, 1.8), (polar(t, 21.0, -41.5), 2.4, 1.7), (polar(t, 25.4, -49.5), 2.0, 1.4),
              (polar(t, 23.0, -59.5), 1.4, 1.0), (polar(t, 15.8, -67.5), 0.8, 0.6), (polar(t, 9.5, -70.5), 0.1, 0.08)]  # fmt: skip
        finger = Sweep(path, up=polar(t, 1, -0.2), keel=1.15)
        core(hull, finger, 10, 12, 0.8)
        shells(hull, finger, [0.0, 0.2, 0.42, 0.62, 0.82, 1.0], count=12, flare=0.16, rng=rng, code=HORN if k % 2 else SHELL, glow=k % 2 == 0)
        across = polar(t + 90, 1, 0)
        for a in (0.42, 0.62, 0.82):  # knuckles
            c, way = finger.centre(a)[0], unit(finger.centre(a + 0.01)[0] - finger.centre(a - 0.01)[0])
            r = float(np.interp(a, [0.3, 0.6, 0.85], [2.1, 1.35, 0.72]))
            lathe(hull, [(-r * 0.4, r * 0.95), (-r * 0.2, r * 1.2), (r * 0.15, r * 1.2), (r * 0.35, r * 0.98)], look(c, way), 18, HORN,
                  cap=(False, False), tone=0.55)  # fmt: skip
        for a in np.linspace(0.52, 0.86, 4):  # combs that sort the threads
            for s in (1, -1):
                p = finger.points(np.array([a]), np.array([0.75]))[0] + across * s * 0.35
                inward = unit(vec(0, 0, -56) - p)
                spike(hull, p, p + inward * 1.6 * (1.3 - a) + across * s * 0.5, 0.17, code=HORN)
        for s in (1, -1):
            p, q = finger.centre(0.10)[0] + across * s * 2.0, finger.centre(0.36)[0] + across * s * 1.7
            cord(hull, [p, (p + q) / 2 + polar(t, -2.2, 0) + across * s * 0.6, q], 0.62, SINEW, waist=0.5)
        # Warp: threads from the frame to the next fingertips
        tip = polar(t, 9.8, -70.2)
        thread(hull, [tip, polar(t + 6, 7.6, -71.4), polar(t + 15, 4.8, -72.0), polar(t + 24, 1.0, -72.4)], [0.2, 0.18, 0.16, 0.12], 0.9)
        for q in (0.17, 0.33, 0.5, 0.67, 0.83):
            a, main = t + 36 * q, q in (0.33, 0.67)
            thread(hull, [polar(a, 24.6, -50), polar(a + 0.8, 22.4, -48.9), polar(a, 20.4, -47.8), polar(a - 0.8, 18.0, -46.8),
                  polar(a, 15.8, -45.4)], 0.14 if main else 0.08, 0.6 if main else 0.35)  # fmt: skip
            if main:  # a bobbin on the thread
                lathe(hull, [(-0.9, 0.18), (-0.8, 0.52), (-0.6, 0.52), (-0.5, 0.3), (0.5, 0.3), (0.6, 0.52), (0.8, 0.52), (0.9, 0.18)],
                      look(polar(a + 0.6, 22.0, -48.7), polar(a, 1, -0.45)), 14,
                      codes=[HORN, HORN, HORN, STRIP, HORN, HORN, HORN], emit=[0, 0, 0, 0.55, 0.55, 0, 0, 0], tone=0.6)  # fmt: skip
        # A gland at the foot of each pair of fingers, from which the silk comes
        g = t + 18
        nozzle = look(polar(g, 18.4, -42.6), unit(polar(g, 0.35, -1)))
        lathe(hull, [(-2.5, 2.2), (-0.6, 2.35), (0.8, 2.0), (1.7, 1.45), (2.6, 1.15), (3.3, 0.95), (3.5, 0.7), (3.2, 0.5)], nozzle, 22,
              codes=[SINEW, SHELL, SHELL, SINEW, SHELL, HORN, HORN], cap=(False, False), tone=0.5)  # fmt: skip
        lathe(hull, [(3.15, 0.55), (3.45, 0.4), (3.6, 0)], nozzle, 12, STRIP, emit=[0.4, 0.8, 1], cap=(False, False))
        thread(hull, [(nozzle @ np.array([0, 0, 3.5, 1]))[:3], polar(g + 1.5, 21.2, -47.4), polar(g, 24.4, -50.2)], [0.12, 0.09, 0.1],
              [0.8, 0.5, 0.6])  # fmt: skip
    lathe(hull, [(-1.6, 0.05), (-0.9, 0.75), (0, 1.3), (0.9, 0.75), (1.6, 0.05)], look((0, 0, -72.4), (0, 0, 1)), 16, STRIP, emit=[1] * 5,
          cap=(False, False))  # fmt: skip


flesh()
shell()
count("body", hull)
mask()
count("mask", hull)
crown()
count("crown and palps", hull)
sockets()
count("sockets", hull)
leg()
count("leg", model.part("leg_1"))
web()
count("web", model.part("web_1"))
loom()
count("loom frame", hull)
count("loom", model.part("loom"))

for i, s in ((0, -1), (1, 1)):
    model.point(f"muzzle_eye_{'lr'[i]}", (s * 14, 6, 53), (0, 0, 1), 3)
model.point("muzzle_loom", (0, 0, -74), (0, 0, -1), 4)
model.point("light_loom", (0, 0, -62), (0, 0, -1), 160)
model.point("smoke_loom", (0, 12, -56), (0, 1, -0.4), 5)
for k in range(6):
    model.point(f"smoke_leg_{k + 1}", polar(30 + 60 * k, 24, 9), polar(30 + 60 * k, 1, 0), 4)
model.point("smoke_hull", (0, 20, 4), (0, 1, 0), 5)
model.finish(ao_distance=9, ao_samples=int(os.environ.get("AO", 64)), spill=1.0)
