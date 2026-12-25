"""Builds the Riftweaver, the boss of chapter 8: a spider two hundred metres across that weaves space.

    /Applications/Blender.app/Contents/MacOS/Blender --background --python art/scripts/boss_riftweaver.py

A small body in black shells behind a smooth mask without a mouth. Six thin legs stand around it
like the spokes of a wheel, each with a burning knee and a needle for a foot; between them hang
the first threads of a web. The loom sits at her back in a wreath of spinnerets, where nobody who
faces her can see it. Zones: src/gameplay/enemies/Riftweaver.ts.

Leg and web are modelled once and stand around the body six times (`Model.copy`).
"""

import math
import os
import sys

import numpy as np

sys.dont_write_bytecode = True
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from alienkit import Sweep, Vessel, band, core, rib, seam_light, shells, spike  # noqa: E402
from citadelkit import tone  # noqa: E402
from shipkit import (  # noqa: E402
    HEART, HIDDEN, HORN, LAMP, LENS, SHELL, SINEW, STRIP, Geo, Model, Surface, lathe, look, plate, rotate, unit, vec,
)  # fmt: skip

model = Model("boss_riftweaver")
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
    [(-50, 9.5, 9.5, 0), (-44, 13.5, 13.5, 0), (-36, 18.0, 18.0, 0), (-26, 19.5, 19.8, 0), (-16, 15.5, 16.0, 0), (-9, 13.6, 14.0, 0), (0, 17.0, 17.5, 0), (10, 20.0, 20.5, 0), (20, 20.4, 21.0, 0),
     (30, 17.5, 18.5, 0), (38, 12.0, 13.0, 0)],
    square=2.0,
)  # fmt: skip


def flesh():
    isle = Geo.new_isle()
    zs = [37, 30, 20, 10, 0, -9, -16, -26, -36, -44, -47]
    rings = [hull.verts(BODY.ring(z, 30, 0.955)) for z in zs]
    for one, two in zip(rings, rings[1:]):
        hull.strip(one, two, SINEW, isle, 0.4)
    hull.face(rings[0], SINEW, isle)
    hull.face(rings[-1], SINEW, isle)


def lamella(z0, z1, b0, b1, high, code=SHELL, rise=1.6, point=0.3, shade=None, bevel=0.45):
    """Long plate that lies along the body, starts under its neighbour and lifts at the rear."""
    middle, w = (b0 + b1) / 2, (b1 - b0) / 2
    cut = (z0 - z1) * point
    outline = [(z0, middle - w * 0.62), (z0, middle + w * 0.62), (z0 - cut * 0.6, b1), (z1 + cut, b1), (z1, middle + w * 0.16), (z1, middle - w * 0.16), (z1 + cut, b0), (z0 - cut * 0.6, b0)]
    plate(hull, BODY, outline, [(0, -1.4, 0), (0, high - bevel, 0.4), (bevel, high, 0.6)], code, tone=tone(rng) if shade is None else shade, da=5, db=1 / 40,
          lift=lambda a, _b: rise * np.clip((z0 - a) / (z0 - z1), 0, 1) ** 1.4)  # fmt: skip


def shell():
    # Three garments of long plates: collar, bodice, abdomen. Each hangs over the next.
    for z0, z1, count_, high, rise, shift in ((-28, -46.5, 14, 0.7, 1.3, 0.5), (-14, -33, 13, 0.9, 1.9, 0.0), (6, -13, 12, 0.8, 1.2, 0.5), (22, 2, 12, 1.0, 2.2, 0.0), (36, 17, 14, 0.9, 1.7, 0.5)):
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
    band(hull, BODY_RING(-10.5), 0, 1, 40, 1.0, emit=0.7)
    # Spine: blades that grow towards the abdomen, and two rows of thorns
    for z, h in ((14, 6), (6, 8), (-19, 11), (-26, 13), (-33, 11), (-39, 8)):
        y = BODY.points(np.array([z]), np.array([0.25]))[0][1]
        rib(hull, [(0, y - 1, z + 3), (0, y + h * 0.45, z + 0.5), (0, y + h * 0.85, z - 4.5), (0, y + h * 1.05, z - 12)], 0.8, 2.6, rng, breaks=3, count=8, up=(0, 0, 1), code=SHELL)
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


MASK = Mask()


def mask():
    # One smooth lacquered shield, folded back at the rim
    n = 60
    b = np.arange(n) * 360 / n
    isle = Geo.new_isle()
    middle = hull.vert(MASK.points(0.0, 0.0)[0])
    rings = [hull.verts(MASK.points(np.full(n, a), b)) for a in (0.12, 0.28, 0.45, 0.62, 0.78, 0.9, 0.965)]
    for k in range(n):
        hull.face((middle, rings[0][k], rings[0][(k + 1) % n]), LENS, isle, 0.35)
    for one, two in zip(rings, rings[1:]):
        hull.strip(one, two, LENS, isle, 0.35)
    rim = [hull.verts(p) for p in (MASK.points(np.full(n, 1.0), b) - (0, 0, 0.9), MASK.points(np.full(n, 0.985), b) - (0, 0, 2.6), MASK.points(np.full(n, 0.8), b) - (0, 0, 6.5), MASK.points(np.full(n, 0.4), b) - (0, 0, 9.0))]
    for i, (one, two) in enumerate(zip([rings[-1], *rim], rim)):
        hull.strip(one, two, SHELL if i < 1 else SINEW, isle, 0.35)
    hull.face(rim[-1], SINEW, isle)
    # Rim of horn in scallops, and a hairline of light inside it
    for k in range(18):
        b0, b1 = k * 20 + 0.8, (k + 1) * 20 - 0.8
        plate(hull, MASK, [(0.93, b0 + 1.5), (0.93, b1 - 1.5), (1.0, b1), (1.045, (b0 + b1) / 2), (1.0, b0)], [(0, -1.8, 0), (0, 0.35, 0.5), (0.25, 0.6, 0.8)], HORN, tone=tone(rng), db=5)
    for s in (1, -1):
        seam_light(hull, MASK, [(0.895, s * t) for t in np.linspace(10, 172, 26)], 0.5, 0.8, lift=0.35)
        # Lines that part the shield like the wings of an insect
        curve = [(0.8, 6.0), (2.2, -4.0), (5.0, -11.0), (9.5, -16.5), (15.0, -19.5)]
        seam_light(hull, MASK, [MASK.spot(s * x, y) for x, y in curve], 0.4, 0.55, lift=0.4)
        curve = [(2.0, 16.5), (8.0, 14.6), (15.0, 13.6), (22.0, 14.4), (27.0, 17.0)]
        seam_light(hull, MASK, [MASK.spot(s * x, y) for x, y in curve], 0.4, 0.55, lift=0.4)
        # Two rows of eyes, the bolts come from the large pair
        for x, y, r in ((14, 6, 3.0), (5.0, 8.4, 1.5), (21.6, 8.8, 1.5), (7.4, 0.6, 1.2), (15.0, -1.6, 1.3), (21.8, 0.8, 1.0)):
            eye(s * x, y, r)
    seam_light(hull, MASK, [MASK.spot(0.01, y) for y in np.linspace(-6, -24, 9)], 0.5, 0.7, lift=0.4)


def eye(x, y, r):
    """A black pearl in a lid that is part of the shield, with a crescent of teal."""
    a, b = MASK.spot(x, y)
    p, n = (v[0] for v in MASK.at(np.array([a]), np.array([b])))
    n = unit(n + vec(0, 0, 0.8))
    m = look(p, n)
    lathe(hull, [(-0.6 * r, 1.25 * r), (0.10 * r, 1.22 * r), (0.26 * r, 1.05 * r), (0.12 * r, 0.93 * r)], m, 18, codes=[SHELL, SHELL, HORN], cap=(False, False), tone=0.7)
    ball = [(r * 0.9 * math.sin(t) - 0.1 * r, r * 0.95 * math.cos(t)) for t in np.linspace(-0.2, 1.25, 5)]
    lathe(hull, [*ball, (r * 0.80, 0.0)], m, 18, LENS, cap=(False, False))
    # No pupil that follows anybody: an upright slit in the large ones, a point in the others
    wide, tall = (0.15, 0.80) if r > 2 else (0.34, 0.34)
    isle = Geo.new_isle()
    rows = []
    for q in np.linspace(-1, 1, 7):
        half = wide * math.sqrt(max(1 - q * q, 0.02)) * r
        y0 = q * tall * r
        z0 = [r * 0.93 * math.sqrt(max(1 - (h * h + y0 * y0) / (r * r) * 0.95, 0.0)) - 0.02 * r for h in (half, 0)]
        rows.append([hull.vert((m @ np.array([h, y0, z, 1]))[:3], 0, e) for h, z, e in ((-half, z0[0], 0.6), (0, z0[1], 1.0), (half, z0[0], 0.6))])
    for one, two in zip(rows, rows[1:]):
        for i in range(2):
            q = (one[i], one[i + 1], two[i + 1], two[i])
            c = np.cross(hull.v[q[1]] - hull.v[q[0]], hull.v[q[2]] - hull.v[q[0]])
            hull.face(q[::-1] if np.dot(c, n) > 0 else q, LAMP, isle, 0.5, uv=((0, 0),) * 4, decal=0.0)


def crown():
    """A halo of needles behind the mask, like the pins that hold a weaver's hair."""
    for k in range(13):
        turn = -96 + 16 * k
        long = 21 - 0.0011 * abs(turn) ** 2 + (3.0 if k % 2 == 0 else -3.5)
        foot, tip = polar(turn, 17, 31), polar(turn, 24 + long, 20 - long * 0.25)
        middle = polar(turn, 28, 31)
        needle = Sweep([(foot, 1.3, 1.6), (middle, 1.5, 1.0), (foot * 0.3 + tip * 0.7, 0.8, 0.5), (tip, 0.06, 0.05)], up=(0, 0, 1), keel=1.3)
        shells(hull, needle, [0.0, 0.42, 1.0], count=8, flare=0.12, rng=rng, code=HORN if k % 2 else SHELL, light=True)
        if k % 2 == 0:
            seam_light(hull, needle, [(a, 0.25) for a in np.linspace(0.38, 0.85, 7)], 0.45, 0.8, lift=0.15)
    # Palps: two small arms under the chin that hold the end of a thread
    for s in (1, -1):
        path = [(s * 9, -13, 31), (s * 18, -22, 36), (s * 17.5, -32, 43), (s * 10, -38, 51), (s * 2.2, -36.5, 57)]
        arm = Sweep([(p, w, h) for p, (w, h) in zip(path, ((2.6, 2.4), (2.4, 2.2), (1.7, 1.6), (1.0, 1.0), (0.08, 0.08)))], up=(0, 1, 0.3), keel=1.15)
        core(hull, arm, 9, 7, 0.82)
        shells(hull, arm, [0.0, 0.26, 0.52, 0.76, 1.0], count=11, flare=0.16, rng=rng, glow=True)
        for a in (0.62, 0.74, 0.86):
            p = arm.points(np.array([a]), np.array([0.25]))[0]
            spike(hull, p, p + (s * 0.6, 2.6, 1.8), 0.35, code=HORN, sides=5)
    thread(hull, [(2.0, -36.4, 56.8), (0.9, -35.2, 57.6), (-0.9, -35.2, 57.6), (-2.0, -36.4, 56.8)], 0.16, 1.0)


def thread(geo, points, radius, emit, sides=4, sag=None):
    """Strand of light."""
    points = [vec(*p) for p in points]
    isle = Geo.new_isle()
    rings = []
    for i, p in enumerate(points):
        d = unit(points[min(i + 1, len(points) - 1)] - points[max(i - 1, 0)])
        side = unit(np.cross(d, (0, 0, 1) if abs(d[2]) < 0.9 else (0, 1, 0)))
        other = np.cross(d, side)
        r = radius[i] if isinstance(radius, (list, tuple)) else radius
        e = emit[i] if isinstance(emit, (list, tuple)) else emit
        rings.append(geo.verts([p + r * (math.cos(t) * side + math.sin(t) * other) for t in np.arange(sides) * 2 * math.pi / sides], 0, e))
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
        m = look(polar(t, 15.5, 5.0), unit(d + vec(0, 0, 0.18)), (0, 0, 1))
        lathe(hull, [(-3, 7.4), (2.2, 7.0), (4.6, 5.9), (5.4, 4.8), (4.6, 4.0), (1.4, 3.4), (0.6, 0)], m, 16, codes=[SHELL, SHELL, HORN, HORN, SINEW, SINEW], cap=(False, False), tone=0.6)
        lathe(hull, [(1.2, 3.2), (1.5, 2.6), (1.5, 0)], m, 12, codes=[HIDDEN, STRIP], emit=[0.1, 0.18, 0.5], cap=(False, False))
        for q in (-1, 1):  # tendons from the collar to the joint
            rib(hull, [polar(t + q * 24, 18.5, 17), polar(t + q * 17, 22.5, 12), polar(t + q * 8, 21.8, 8.5)], 0.7, 0.6, rng, breaks=2, count=7, up=d, code=SINEW, tip=0.0)


def leg():
    geo = model.part("leg_1")
    d = polar(30, 1, 0)
    side = polar(120, 1, 0)
    # Hip
    lathe(geo, [(4.2 * math.sin(t), 4.2 * math.cos(t)) for t in np.linspace(-1.3, 1.3, 8)], look(leg_path(20, 6), d), 14, SINEW)
    # Thigh: a long, slightly bowed beam in six sleeves, with a second bone under it
    thigh = Sweep([(leg_path(19, 5.2), 3.6, 3.8), (leg_path(25, 10.5), 3.9, 4.4), (leg_path(35, 16.8), 3.1, 3.6), (leg_path(46, 21.0), 2.5, 2.9), (leg_path(54, 22.8), 2.3, 2.7), (leg_path(59, 22.6), 2.8, 3.0)], up=(0, 0, 1), keel=1.12)
    core(geo, thigh, 12, 10, 0.80)
    shells(geo, thigh, [0.0, 0.17, 0.35, 0.53, 0.70, 0.86, 1.0], count=16, flare=0.15, rng=rng, glow=True, end=False)
    for b in (0.0, 0.5):
        seam_light(geo, thigh, [(a, b + (0.02 if b else -0.02)) for a in np.linspace(0.20, 0.84, 12)], 0.6, 0.85, lift=0.75)
    bone = [leg_path(21, 0.5), leg_path(29, 7.0), leg_path(41, 13.6), leg_path(52, 17.2), leg_path(58, 18.6)]
    rib(geo, bone, 1.1, 1.2, rng, breaks=5, count=9, up=(0, 0, 1), tip=0.0)
    for a, r, z in ((0.33, 32, 9.2), (0.55, 42, 13.8), (0.75, 50.5, 16.6)):
        p = thigh.points(np.array([a]), np.array([0.75]))[0]
        rib(geo, [p, (p + leg_path(r, z)) / 2 + d * 1.2, leg_path(r, z)], 0.6, 0.6, rng, breaks=2, count=6, up=d, code=SINEW, tip=0.0)
    for a in (0.24, 0.42, 0.60, 0.77):  # a crest of thorns on its back
        p = thigh.points(np.array([a]), np.array([0.25]))[0]
        spike(geo, p - (0, 0, 0.5), p + (0, 0, 4.6) + d * 3.4, 0.75, code=HORN, sides=6, bend=(0, 0, 0.6))

    # Knee: a burning joint between two cheeks of horn
    knee = leg_path(60, 22)
    axle = look(knee, side, d)
    lathe(geo, [(5.4 * math.sin(t), 5.4 * math.cos(t)) for t in np.linspace(-math.pi / 2 + 0.05, math.pi / 2 - 0.05, 11)], axle, 22, HEART, emit=[1.0] * 11, cap=(False, False))
    for s in (1, -1):
        lathe(geo, [(s * 2.6, 4.4), (s * 3.0, 6.2), (s * 4.2, 6.4), (s * 5.4, 5.2), (s * 6.0, 3.4), (s * 6.0, 1.6), (s * 5.2, 1.2)], axle, 20, codes=[SINEW, HORN, HORN, SHELL, SHELL, STRIP], emit=[0, 0, 0, 0, 0, 0.7, 0.9], cap=(False, False), tone=0.6)
    for q, (a, long) in enumerate(((78, 13), (52, 9), (104, 9.5), (26, 5.5), (130, 6))):  # fan of blades over the joint
        t = math.radians(a)
        out = d * math.cos(t) + vec(0, 0, 1) * math.sin(t)
        w = 1.4 if q == 0 else 1.0
        fan = Sweep([(knee + out * 4.6, w * 1.6, w * 0.6), (knee + out * 7.5, w * 1.7, w * 0.55), (knee + out * (6 + long * 0.75) + d * 0.8, w * 0.9, w * 0.35), (knee + out * (6 + long) + d * 2.0, 0.06, 0.05)], up=np.cross(out, side), keel=1.3)
        shells(geo, fan, [0.0, 0.45, 1.0], count=8, flare=0.12, rng=rng, code=SHELL if q else HORN, light=True)

    # Shin: a scythe that ends in a needle, with a line of light on its inner edge
    shin = Sweep([(leg_path(61.5, 21.4), 2.6, 3.2), (leg_path(67, 19.4), 2.7, 3.4), (leg_path(77, 13.6), 2.1, 2.7), (leg_path(88, 3.6), 1.5, 2.0), (leg_path(96, -6.4), 0.95, 1.3), (leg_path(101, -15.5), 0.5, 0.7), (leg_path(104.5, -26), 0.05, 0.06)], up=(0, 0, 1), keel=1.4)
    core(geo, shin, 10, 10, 0.80, a1=0.92)
    shells(geo, shin, [0.0, 0.16, 0.34, 0.52, 0.70, 0.85, 1.0], count=14, flare=0.13, rng=rng, glow=True, code=HORN)
    seam_light(geo, shin, [(a, 0.75) for a in np.linspace(0.10, 0.80, 14)], 0.8, 0.95, lift=0.35)
    for a in (0.26, 0.40, 0.54, 0.67, 0.78):
        p = shin.points(np.array([a]), np.array([0.25]))[0]
        spike(geo, p, p + d * 3.8 * (1.2 - a) + (0, 0, 2.6 * (1.2 - a)), 0.6 * (1.3 - a), code=SHELL, sides=5, bend=d * 0.4)
    # The eye of the needle: the thread runs through it
    eye_at = leg_path(98.5, -10.4)
    lathe(geo, [(-0.35, 1.7), (-0.3, 2.3), (0.3, 2.3), (0.35, 1.7), (-0.35, 1.7)], look(eye_at + d * 1.6 + (0, 0, 1.6), side), 16, HORN, cap=(False, False), tone=0.7)
    model.pivot("leg_1", (*leg_path(20, 6)[:2], 6))
    for k in range(1, 6):
        model.copy(f"leg_{k + 1}", "leg_1", rotate("z", -60 * k))


def web():
    """Threads between the first leg and the second. They sag towards the middle, and little knots
    of light hang where the strands cross."""
    geo = model.part("web_1")

    def leg_z(r):
        return float(np.interp(r, [20, 35, 46, 60, 77, 88, 96, 101], [6, 13, 17, 18, 11, 1.5, -8, -16]))

    def place(r, k):
        """k runs from one leg to the other."""
        sag = 1 - 0.115 * math.sin(math.pi * k)
        a, b = polar(30, r, leg_z(r)), polar(90, r, leg_z(r))
        p = a * (1 - k) + b * k
        return p * (sag, sag, 1) - (0, 0, 2.2 * math.sin(math.pi * k))

    # Strong at the legs, faint in the middle; the outer ones are still being drawn
    for r, k0, k1, thick, bright in ((31, 0, 1, 0.20, 0.5), (39, 0, 1, 0.14, 0.34), (47, 0, 1, 0.14, 0.34), (56, 0, 1, 0.20, 0.42), (68, 0, 0.72, 0.15, 0.4), (68, 0.9, 1, 0.15, 0.4), (80, 0.62, 1, 0.15, 0.4), (80, 0, 0.16, 0.13, 0.4), (92, 0, 0.3, 0.13, 0.4)):
        ks = np.linspace(k0, k1, max(3, round(8 * (k1 - k0)) + 1))
        thread(geo, [place(r, k) for k in ks], thick, [max(0.06, bright * (1 - 0.92 * math.sin(math.pi * k) ** 0.6) if k0 == 0 and k1 == 1 else bright * abs((k1 if k0 == 0 else k0) - k) / (k1 - k0)) for k in ks])
    for k, r1 in ((0.27, 68), (0.5, 60), (0.73, 80)):
        thread(geo, [place(r, k) for r in np.linspace(25, r1, 7)], 0.13, [0.45, 0.32, 0.24, 0.2, 0.16, 0.1, 0.06])
        for r in (39, 47, 56):
            if rng.random() < 0.7:
                p = place(r, k)
                q = float(rng.uniform(0.35, 0.6))
                lathe(geo, [(-q, 0.01), (0, q * 0.62), (q, 0.01)], look(p, unit(p * (1, 1, 0))), 5, STRIP, emit=[0.8, 0.8, 0.8], cap=(False, False))
    model.pivot("web_1", (0, 0, 6))
    for k in range(1, 6):
        model.copy(f"web_{k + 1}", "web_1", rotate("z", -60 * k))


# --- loom -----------------------------------------------------------------------------------


def loom():
    heart = model.part("loom")
    m = look(LOOM, (0, 0, -1))
    R = 12.6
    lathe(heart, [(R * math.sin(t), R * math.cos(t)) for t in np.linspace(-1.25, math.pi / 2 - 0.03, 16)], m, 34, HEART, emit=[1.0] * 16, cap=(False, False))
    for k in range(10):  # veins over the gland
        path = []
        t0 = 36 * k + 9
        for j, q in enumerate(np.linspace(0.02, 1.42, 7)):
            t = math.radians(t0 + 9 * math.sin(j * 1.7 + k))
            path.append((m @ np.array([math.cos(t) * math.cos(q) * R * 1.02, math.sin(t) * math.cos(q) * R * 1.02, math.sin(q) * R * 1.02, 1]))[:3])
        rib(heart, path, 0.55, 0.4, rng, breaks=4, count=6, up=(0, 0.01, -1), flare=0.2)
    model.pivot("loom", LOOM)

    # Collar of the abdomen and the frame of the loom: two hoops of horn, warp threads between them
    lathe(hull, [(39, 15.8), (43, 16.4), (45.2, 15.4), (45.6, 13.6), (44.6, 12.6), (41, 12.0)], look((0, 0, 0), (0, 0, -1)), 36, codes=[SHELL, HORN, HORN, SINEW, SINEW], cap=(False, False), tone=0.6)
    lathe(hull, [(48.6, 24.4), (48.2, 25.6), (49.0, 26.6), (50.6, 26.6), (51.4, 25.6), (51.0, 24.4), (48.6, 24.4)], look((0, 0, 0), (0, 0, -1)), 60, codes=[SINEW, SHELL, HORN, SHELL, SINEW, STRIP], emit=[0.6, 0, 0, 0, 0, 0.6, 0.6], cap=(False, False), tone=0.5)
    spokes = 10
    for k in range(spokes):
        t = 360 / spokes * k
        # Spinneret: a finger that holds the frame and bends over the gland
        path = [(polar(t, 14.5, -37), 2.3, 1.8), (polar(t, 21.0, -41.5), 2.4, 1.7), (polar(t, 25.4, -49.5), 2.0, 1.4), (polar(t, 23.0, -59.5), 1.4, 1.0), (polar(t, 15.8, -67.5), 0.8, 0.6), (polar(t, 9.5, -70.5), 0.1, 0.08)]
        finger = Sweep(path, up=polar(t, 1, -0.2), keel=1.15)
        core(hull, finger, 8, 7, 0.8)
        shells(hull, finger, [0.0, 0.2, 0.42, 0.62, 0.82, 1.0], count=10, flare=0.16, rng=rng, code=HORN if k % 2 else SHELL, light=True, glow=k % 2 == 0)
        # Warp: threads from the frame to the next fingertips
        tip = polar(t, 9.8, -70.2)
        thread(hull, [tip, polar(t + 12, 5.0, -71.6), polar(t + 24, 1.0, -72.4)], [0.2, 0.16, 0.12], 0.9)
        for q in (0.33, 0.67):
            a = t + 36 * q
            thread(hull, [polar(a, 24.6, -50), polar(a, 20.4, -49.0), polar(a, 15.8, -45.4)], 0.14, 0.6)
    lathe(hull, [(-1.6, 0.05), (0, 1.3), (1.6, 0.05)], look((0, 0, -72.4), (0, 0, 1)), 8, STRIP, emit=[1, 1, 1], cap=(False, False))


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
