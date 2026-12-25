"""Builds the Leviathan, the boss of chapter 2: a machine serpent of 620 m, crusted with ice.

    /Applications/Blender.app/Contents/MacOS/Blender --background --python art/scripts/boss_leviathan.py [-- name ...]

`boss_leviathan` is the head, `boss_leviathan_body` one link, used thirteen times, and
`boss_leviathan_tail` the end. The code hangs them 40 m apart on the path of the head, so they
have to close in a curve on their own. Every joint is a ball: a link carries the ball in front, at
its origin, and ends behind in a skirt of plates that is concentric with the ball of the next
link. Skirt and ball only slide over each other, up to 35 degrees. On the outer side of a
bend more of the ball comes out, with the light in it.

`joint` holds the light of the ball and `iris` the twelve shutters over it, which open when they
turn by 15 degrees about the long axis.
"""

import math
import os
import sys

import numpy as np

sys.dont_write_bytecode = True
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from alienkit import Sweep, Vessel, core, pores, rib, seam_light  # noqa: E402
from icekit import armour, big_plate, block, fin, icicle, rime, sail, tooth  # noqa: E402
from shipkit import (  # noqa: E402
    BARE, HEART, HIDDEN, MACHINERY, PRIMARY, RUBBER, SECONDARY, SHELL, SINEW, STRIP, Geo, Model, Surface, lathe, look, matrix, move,
    pipe, plate, rotate, unit, vec,
)  # fmt: skip

PITCH = 40.0
BALL = 15.0
SLOTS = 12


class Ball(Surface):
    """Sphere around a point on the z axis. a is the angle from +z, b that around the axis, in
    degrees: 0 is right, 90 is up."""

    eps = (0.05, 0.05)

    def __init__(self, radius, z=0.0):
        self.radius, self.z = radius, z

    def points(self, a, b):
        t, f = np.radians(a), np.radians(b)
        return np.stack([np.sin(t) * np.cos(f), np.sin(t) * np.sin(f), np.cos(t)], -1) * self.radius + (0, 0, self.z)

    def at(self, a, b):
        p = self.points(np.atleast_1d(np.asarray(a, float)), np.atleast_1d(np.asarray(b, float)))
        return p, unit(p - (0, 0, self.z))


def arc(a0, a1, count, radius, z=0.0):
    """(z, radius) of points on a ball, for `lathe`."""
    return [(z + radius * math.cos(t), radius * math.sin(t)) for t in np.radians(np.linspace(a0, a1, count))]


def polar(z, radius, degrees):
    return vec(math.cos(math.radians(degrees)) * radius, math.sin(math.radians(degrees)) * radius, z)


def ball_joint(model, a0=26, a1=119):
    """Front end of a link: bellows on the hull, lights and shutters as parts of their own."""
    hull = model.part("hull")
    folds, codes = [], []
    for i, a in enumerate(np.linspace(8, 122, 14)):
        folds.append((BALL - 0.9) * (1 if i % 2 else 0.965) * vec(math.cos(math.radians(a)), math.sin(math.radians(a))))
        codes.append(SINEW if i % 4 < 2 else MACHINERY)
    lathe(hull, [tuple(p) for p in folds], None, 20, codes=codes[:-1], cap=(True, True), tone=0.35)

    joint = model.part("joint")
    ball = Ball(BALL)
    turn = 360 / SLOTS
    for k in range(SLOTS):
        b = k * turn
        # Light between two ribs, hottest in the middle of the slot
        isle = Geo.new_isle()
        rows = []
        for a in np.linspace(a0, a1, 7):
            f = math.sin(math.pi * (a - a0 + 8) / (a1 - a0 + 16)) ** 0.7
            rows.append([joint.vert(ball.points(np.array([a]), np.array([b + d]))[0] * (1 + lift), 0, e * f) for d, lift, e in
                         ((-8.3, -0.02, 0.45), (0, -0.004, 1.0), (8.3, -0.02, 0.45))])  # fmt: skip
        for p, q in zip(rows, rows[1:]):
            for i in range(2):
                joint.face((p[i], q[i], q[i + 1], p[i + 1]), HEART, isle)
        for ring in (rows[0], rows[-1]):
            joint.face(ring, HIDDEN, isle)
        plate(joint, ball, [(a0 - 3, b + turn / 2 - 6.6), (a1 + 1, b + turn / 2 - 6.6), (a1 + 1, b + turn / 2 + 6.6), (a0 - 3, b + turn / 2 + 6.6)],
              [(0, -1.0, 0), (0, 0.10, 0.4), (0.25, 0.30, 0.6)], SHELL, da=31, tone=0.35)  # fmt: skip
    t = math.radians(74)  # a hoop across the slots
    lathe(joint, [(BALL * math.cos(t) - 0.5, BALL * math.sin(t) - 0.05), (BALL * math.cos(t), BALL * math.sin(t) + 0.24), (BALL * math.cos(t) + 0.5, BALL * math.sin(t) - 0.35)], None, 24, SECONDARY,
          wear=[0.6, 1, 0.6], cap=(False, False), tone=0.4)  # fmt: skip
    # The ring at the waist stays in sight, whatever the shutters do.
    lathe(joint, [(z, r + 0.05) for z, r in arc(119.5, 123.5, 3, BALL)], None, 36, STRIP, emit=[0.3, 0.7, 0.3], cap=(False, False))
    model.pivot("joint", (0, 0, 0))

    iris = model.part("iris")
    outer = Ball(BALL + 0.42)
    for k in range(SLOTS):
        b = k * turn
        w = 7.0
        outline = [(a0 - 4, b - w), (a1 - 9, b - w), (a1, b - w * 0.45), (a1, b + w * 0.45), (a1 - 9, b + w), (a0 - 4, b + w)]
        plate(iris, outer, outline, [(0, -0.12, 0), (0, 0.22, 0.6), (0.25, 0.42, 1)], SECONDARY,
              da=31, tone=0.3 + 0.4 * (k % 2))  # fmt: skip
    model.pivot("iris", (0, 0, 0))


# --- a link ---------------------------------------------------------------------------------

BODY = Vessel(
    [
        (-7, 11.8, 11.8, 0), (-12, 11.2, 11.4, 0), (-18, 11.8, 12.0, 0), (-25, 12.7, 12.8, 0), (-31, 14.7, 14.7, 0), (-36, 16.3, 16.3, 0), (-41, 16.9, 16.9, 0),
        (-46, 16.6, 16.6, 0),
    ],
    square=2.0,
)  # fmt: skip


def pistons(geo, count, z0, r0, z1, r1, thick, rng, start=0.0):
    for k in range(count):
        t = start + 360 * k / count
        p, q = polar(z0, r0, t), polar(z1, r1, t + 4)
        d = unit(q - p)
        length = float(np.linalg.norm(q - p))
        m = look(p, d, unit(vec(p[0], p[1], 0.01)))
        lathe(geo, [(-0.6, thick * 1.1), (0.4, thick * 1.35), (length * 0.42, thick * 1.35), (length * 0.45, thick * 0.9), (length * 0.46, thick * 0.62), (length, thick * 0.62)],
              m, 8, codes=[SECONDARY, SECONDARY, SECONDARY, BARE, BARE], wear=[0, 1, 1, 1, 0, 0], cap=(True, False), tone=0.6)  # fmt: skip


def link():
    model = Model("boss_leviathan_body")
    hull = model.part("hull")
    rng = np.random.default_rng(31)
    ball_joint(model)
    # The core folds back on itself at the rim of the skirt, so nothing is open from behind.
    lathe(hull, [(-7, 9.6), (-9, 10.6), (-14, 10.4), (-20, 11.0), (-27, 12.0), (-33, 14.8), (-37, 16.0), (-40.4, 16.5), (-40.6, 16.1), (-36, 15.5), (-32, 13.9), (-28, 9.0)],
          None, 28, codes=[MACHINERY] * 7 + [SINEW] * 4, cap=(True, True), tone=0.4)  # fmt: skip
    pistons(hull, 8, -7.5, 12.7, -18, 12.0, 0.62, rng, 10)
    for z, r in ((-10.6, 11.1), (-12.2, 11.1)):
        lathe(hull, [(z - 0.35, r - 0.6), (z - 0.3, r), (z + 0.3, r), (z + 0.35, r - 0.6)], None, 20, SECONDARY, wear=[0, 1, 1, 0], cap=(False, False), tone=0.6)

    # Armour: scales on back and flanks, broad scutes under the belly
    def on_belly(b):
        return 0.625 < b % 1 < 0.875

    armour(hull, BODY, [-14.5, -20.7, -26.9, -32.8, -38.4], 14, rng, on_belly)
    for i, z in enumerate((-14.0, -20.0, -26.0, -31.6, -36.8)):
        z1 = z - 7.0
        outline = [(z, 0.635), (z, 0.865), (z1 + 1.6, 0.862), (z1, 0.79), (z1, 0.71), (z1 + 1.6, 0.638)]
        plate(hull, BODY, outline, [(0, -0.8, 0), (0, 0.45, 0.6), (0.35, 0.8, 1), (1.2, 0.8, 0.2)], SECONDARY, codes=[SECONDARY, SECONDARY, SECONDARY], fill_code=PRIMARY if i % 2 else SECONDARY,
              db=1 / 28, tone=0.35 + 0.1 * i, lift=lambda a, _b, z=z, z1=z1: 0.8 * np.clip((z - a) / (z - z1), 0, 1))  # fmt: skip

    # Three rows of spines
    fin(hull, (0, 11.6, -21), (0, 28.5, -39), 15, 2.2, rng)
    fin(hull, (0, 15.0, -35), (0, 23.0, -44), 7, 1.4, rng)
    for s in (1, -1):
        for turn, z, reach, chord in ((14, -22, 11.0, 11), (52, -27, 8.0, 8)):
            d = vec(math.cos(math.radians(turn)) * s, math.sin(math.radians(turn)), 0)
            fin(hull, d * 11.9 + (0, 0, z), d * (11.6 + reach) + (0, 0, z - reach * 1.35), chord, 1.4, rng)
        # A line of light under the flank, from joint to joint
        seam_light(hull, BODY, [(z, -0.035 if s > 0 else 0.535) for z in np.linspace(-15, -39, 7)], 0.8, 0.6, lift=1.75)
        pores(hull, BODY, [(z, (b if s > 0 else 0.5 - b)) for z in np.arange(-16, -38, -3.4) for b in (0.105, -0.07)], rng, 0.55, lift=1.7, lit=0.6)
    rime(hull, BODY, [(-17, 0.20), (-31, 0.31)], rng, 2.0, 0.9)
    for k, t in enumerate((206, 224, 243, 262, 281, 303, 325)):
        p = polar(-40.2, 16.6, t)
        icicle(hull, p, (p[0] * 0.02, -1, -0.12), float(rng.uniform(2.2, 5.5)) * (0.6 + 0.4 * abs(math.sin(math.radians(t)))), 0.55, rng)
    model.point("smoke_joint", (0, 13, 0), (0, 1, 0))
    model.point("light_joint", (0, 0, 0), (0, 1, 0), 60)
    model.finish(ao_distance=7, ao_samples=64, spill=0.8)


# --- the head -------------------------------------------------------------------------------

SKULL = Vessel(
    [
        (-34, 16.4, 16.4, 0), (-28, 16.9, 16.9, 0), (-22, 17.3, 16.2, 0.2), (-12, 18.4, 14.8, 1.0), (-3, 17.6, 13.6, 2.0), (6, 15.4, 11.8, 3.2), (13, 13.0, 9.6, 4.4),
    ],
    square=2.5,
)  # fmt: skip
CORE = vec(0, -3, 25)


def head():
    model = Model("boss_leviathan")
    hull = model.part("hull")
    rng = np.random.default_rng(9)
    skull(hull, rng)
    upper_jaw(model.part("jaw_upper"), rng)
    model.pivot("jaw_upper", (0, 10, 2))
    for s, name in ((1, "jaw_r"), (-1, "jaw_l")):
        lower_jaw(model.part(name), s, rng)
        model.pivot(name, (s * 15.5, -7, 0))
    heart(model.part("core"), rng)
    model.pivot("core", CORE)
    model.point("muzzle_mouth", (0, -3, 42), (0, 0, 1), 9)
    model.point("light_core", CORE, (0, 0, 1), 110)
    model.point("smoke_core", CORE + (0, 6, 4), (0, 1, 0.4))
    model.point("smoke_hull", (0, 16, -10), (0, 1, 0))
    for name, geo in model.parts.items():
        print(f"    {name:<18}{geo.triangles():>7}")
    model.finish(ao_distance=9, ao_samples=64, spill=0.8)


def skull(hull, rng):
    # Core, folded back at the skirt like that of a link, and in front around the throat
    isle = Geo.new_isle()
    n = 32
    rings = [hull.verts(p) for p in (
        SKULL.ring(12.5, n, 0.90), SKULL.ring(6, n, 0.955), SKULL.ring(-3, n, 0.965), SKULL.ring(-12, n, 0.965), SKULL.ring(-22, n, 0.965), SKULL.ring(-28.6, n, 0.975))]  # fmt: skip
    inside = [[polar(z, r, 360 * k / n) for k in range(n)] for z, r in ((-28.6, 16.05), (-24, 15.5), (-20, 13.9), (-17, 8.0))]
    rings += [hull.verts(p) for p in inside]
    for i, (p, q) in enumerate(zip(rings, rings[1:])):
        hull.strip(p, q, MACHINERY if i < 5 else SINEW, isle, 0.4)
    hull.face(rings[0], HIDDEN, isle)
    hull.face(rings[-1], SINEW, isle)
    # Throat: lips of steel, a gullet of rings with cold light at the bottom
    mouth = look((0, 0.6, 12.5), (0, -0.10, 1))
    lathe(hull, [(-3, 13.4), (0.4, 13.2), (1.6, 12.2), (1.2, 10.9), (-2, 10.6), (-2.4, 9.8), (-6, 9.6), (-6.4, 8.7), (-10, 8.4), (-10.4, 7.4), (-14, 7.0)], mouth, 28,
          codes=[SHELL, SHELL, SHELL, SINEW, SINEW, MACHINERY, SINEW, MACHINERY, SINEW, MACHINERY], squash=(1.0, 0.82), cap=(False, False), tone=0.4)  # fmt: skip
    lathe(hull, [(-15, 8), (-13.5, 7.2), (-13.2, 4), (-13.4, 0)], mouth, 20, codes=[HIDDEN, STRIP, STRIP], emit=[0.2, 0.25, 0.7, 0.9], squash=(1, 0.82), cap=(False, False))
    for z, r in ((-4.2, 9.9), (-8.2, 8.7)):
        lathe(hull, [(z - 0.3, r), (z, r - 0.35), (z + 0.3, r)], mouth, 28, STRIP, emit=[0.2, 0.55, 0.2], squash=(1, 0.82), cap=(False, False))
    for k in range(13):
        t = 2 * math.pi * k / 13
        out = vec(math.cos(t), math.sin(t) * 0.82, 0)
        root = (mouth @ np.array([out[0] * 11.6, out[1] * 11.6, 0.8, 1]))[:3]
        tooth(hull, root, root - out * 3.2 + (0, 0, 4.2), 0.7, rng)
    # Three arms that hold the core before the throat
    for t in (90, 210, 330):
        out = vec(math.cos(math.radians(t)), math.sin(math.radians(t)), 0)
        rib(hull, [vec(0, 0, 9) + out * 8, vec(0, -1, 14) + out * 11.5, CORE + out * 12.6 + (0, 0, -3), CORE + out * 11.6 + (0, 0, 5)], 1.7, 1.2, rng, breaks=4, count=8, up=out,
            code=SHELL, flare=0.14)  # fmt: skip

    def b(value, s):
        return value if s > 0 else 0.5 - value

    # Crown: three plates down the middle, each over the next
    for z0, z1, w0, w1, code in ((9.5, -5, 0.052, 0.072, PRIMARY), (-2, -16, 0.066, 0.078, SECONDARY), (-13, -26, 0.074, 0.06, PRIMARY)):
        outline = [(z0, 0.25 - w0 * 0.6), (z0, 0.25 + w0 * 0.6), (z0 - 3, 0.25 + w0), (z1 + 3, 0.25 + w1), (z1, 0.25 + w1 * 0.45), (z1, 0.25 - w1 * 0.45), (z1 + 3, 0.25 - w1), (z0 - 3, 0.25 - w0)]
        big_plate(hull, SKULL, outline, 1.1, code, step=1 / 32, tone=float(rng.uniform(0.4, 0.8)), lift=lambda a, _b, z0=z0, z1=z1: 1.3 * np.clip((z0 - a) / (z0 - z1), 0, 1))
    for s in (1, -1):
        # Brow, temple and cheek
        for zs, bs, code, high in (
            ((9, -6), (0.105, 0.185), SECONDARY, 1.5), ((-4.5, -18), (0.10, 0.168), PRIMARY, 1.3), ((7, -5), (0.02, 0.092), PRIMARY, 1.0),
            ((9, -3), (-0.10, 0.008), SECONDARY, 1.2), ((-20.5, -29.5), (0.10, 0.17), SECONDARY, 1.0),
        ):  # fmt: skip
            z0, z1 = zs
            b0, b1 = bs
            cut = (b1 - b0) * 0.3
            outline = [(z0, b(b0 + cut, s)), (z0, b(b1 - cut * 0.4, s)), (z0 - 2, b(b1, s)), (z1 + 3.4, b(b1, s)), (z1, b(b1 - cut, s)), (z1 + 0.8, b(b0, s)), (z0 - 3.6, b(b0, s))]
            big_plate(hull, SKULL, outline, high, code, step=1 / 32, tone=float(rng.uniform(0.3, 0.8)), lift=lambda a, _b, z0=z0, z1=z1: 0.9 * np.clip((z0 - a) / (z0 - z1), 0, 1))
        # Gills: slats with light behind them
        for k in range(5):
            z = -7.2 - k * 3.5
            path = [(z - 1.6 * abs(v), b(0.015 + v * 0.075, s)) for v in np.linspace(-1, 1, 7)]
            seam_light(hull, SKULL, path, 1.0, 0.75, lift=0.35)
            outline = [(z - 0.9 - 0.4, b(0.092, s)), (z - 0.9 + 1.2, b(0.015, s)), (z - 0.9 - 0.4, b(-0.062, s)), (z - 2.6, b(-0.066, s)), (z - 3.4 + 1.4, b(0.015, s)), (z - 2.6, b(0.096, s))]
            plate(hull, SKULL, outline, [(0, -0.6, 0), (0, 1.0, 0.5), (0.25, 1.35, 1)], SHELL, fill_code=SECONDARY, tone=0.45, db=1 / 40,
                  lift=lambda a, _b, z=z: 0.7 * np.clip((z - a) / 3, 0, 1))  # fmt: skip
        # Crown of horns that sweeps back over the neck
        for turn, z, reach, chord, thick in ((62, -14, 21, 11, 2.0), (36, -17, 24, 11, 2.0), (12, -21, 17, 9, 1.7), (-24, -20, 13, 8, 1.5)):
            d = vec(math.cos(math.radians(turn)) * s, math.sin(math.radians(turn)), 0)
            foot = SKULL.points(z, b(turn / 360, s), 0.97)[0]
            fin(hull, foot, foot + d * reach * 0.72 + (0, 0, -reach), chord, thick, rng, metal=0.36)
        # Hinge of the lower jaw
        hinge = look((s * 15.0, -7, 0), (s, 0, 0))
        lathe(hull, [(-3, 5.2), (1.4, 5.0), (2.0, 4.4), (2.0, 3.0), (3.4, 2.8), (3.7, 2.3), (3.7, 0)], hinge, 18, codes=[SECONDARY, BARE, SECONDARY, BARE, BARE, SECONDARY],
              wear=[0, 1, 1, 0, 1, 1, 0], cap=(False, False))  # fmt: skip
        pores(hull, SKULL, [(z, b(v, s)) for z in np.arange(4, -28, -3.0) for v in (0.097, 0.176)], rng, 0.5, lift=1.5, lit=0.55)
    # Skirt over the neck, scutes under the throat
    armour(hull, SKULL, [-15.5, -21.5, -26.6], 16, rng, lambda v: 0.10 < v % 1 < 0.40 or v % 1 > 0.92 or 0.58 < v % 1 or v % 1 < 0.08)
    for i, z in enumerate((6, -2, -10, -18)):
        z1 = z - 9.5
        outline = [(z, 0.655), (z, 0.845), (z1 + 2, 0.86), (z1, 0.79), (z1, 0.71), (z1 + 2, 0.64)]
        big_plate(hull, SKULL, outline, 0.9, PRIMARY if i % 2 else SECONDARY, step=1 / 32, tone=0.4 + 0.1 * i, lift=lambda a, _b, z=z, z1=z1: 0.9 * np.clip((z - a) / (z - z1), 0, 1))
    for v0, v1 in ((0.55, 0.64), (0.86, 0.95)):
        for z in (4, -5, -14, -22):
            outline = [(z, v0 + 0.006), (z, v1 - 0.006), (z - 7.5, v1 - 0.006), (z - 9, (v0 + v1) / 2), (z - 7.5, v0 + 0.006)]
            big_plate(hull, SKULL, outline, 0.7, SECONDARY, step=1 / 32, tone=float(rng.uniform(0.3, 0.7)), inset=0.4)
    fin(hull, (0, 15.5, -10), (0, 32, -33), 15, 2.4, rng)
    rime(hull, SKULL, [(2, 0.19), (-9, 0.31), (-20, 0.21), (-24, 0.33)], rng, 2.2, 1.3)
    for t in (214, 232, 251, 268, 287, 306, 322):
        p = polar(-28.4, 16.6, t)
        icicle(hull, p, (0, -1, -0.15), float(rng.uniform(3, 7)), 0.6, rng)


def upper_jaw(geo, rng):
    """The ram: two armoured beams that meet in a prow of ice."""
    for s in (1, -1):
        beam = Sweep([((s * 10.5, 11.5, -3), 5.4, 5.0), ((s * 10.4, 13.6, 7), 5.8, 5.4), ((s * 9.2, 13.6, 18), 5.4, 5.2), ((s * 7.6, 12.4, 29), 4.8, 4.8), ((s * 5.6, 10.2, 38), 4.0, 4.2),
                      ((s * 3.4, 7.6, 44), 2.2, 2.6)], keel=0.86)  # fmt: skip
        core(geo, beam, 12, 9, 0.93, code=MACHINERY)

        def upwards(b, s=s):
            return b if s > 0 else 0.5 - b

        for a0, a1, b0, b1, code in (
            (0.98, 0.74, 0.02, 0.24, PRIMARY), (0.76, 0.50, 0.01, 0.26, SECONDARY), (0.52, 0.26, 0.0, 0.27, PRIMARY), (0.28, 0.03, 0.01, 0.27, SECONDARY),
            (0.95, 0.66, -0.20, 0.0, SECONDARY), (0.68, 0.38, -0.21, -0.01, PRIMARY), (0.40, 0.08, -0.20, -0.01, SECONDARY),
            (0.90, 0.60, 0.28, 0.47, SECONDARY), (0.62, 0.30, 0.29, 0.48, SECONDARY), (0.32, 0.06, 0.29, 0.48, SECONDARY),
        ):  # fmt: skip
            cut = (a0 - a1) * 0.16
            outline = [(a0, upwards(b0 + 0.03)), (a0, upwards(b1 - 0.03)), (a0 - cut, upwards(b1)), (a1 + cut * 1.6, upwards(b1)), (a1, upwards((b0 + b1) / 2 + 0.03)), (a1, upwards((b0 + b1) / 2 - 0.03)),
                       (a1 + cut * 1.6, upwards(b0)), (a0 - cut, upwards(b0))]  # fmt: skip
            plate(geo, beam, outline, [(0, -0.8, 0), (0, 0.6, 0.5), (0.3, 0.95, 0.8), (0.8, 0.95, 0)], SHELL, fill_code=code, tone=float(rng.uniform(0.3, 0.8)), db=1 / 12,
                  lift=lambda a, _b, a0=a0, a1=a1: 0.8 * np.clip((a0 - a) / (a0 - a1), 0, 1))  # fmt: skip
        seam_light(geo, beam, [(a, upwards(0.275)) for a in np.linspace(0.1, 0.9, 9)], 0.8, 0.6, lift=0.5)
        # Fangs, the longest in front
        for k, a in enumerate(np.linspace(0.30, 0.93, 7)):
            p = beam.points(np.array([a]), np.array([upwards(-0.23)]))[0]
            long = (4.5, 6, 5, 8, 6.5, 12, 8)[k]
            tooth(geo, p + (0, 0.4, 0), p + (-s * long * 0.08, -long, long * 0.10), 0.55 + long * 0.07, rng, (0, 0, -0.12))
        for a in (0.12, 0.36, 0.60):
            p = beam.points(np.array([a]), np.array([upwards(0.10)]))[0]
            d = unit(p - beam.centre(a)[0])
            fin(geo, p - d * 0.6, p + d * 7.5 + (0, 0, -9), 6, 1.2, rng, metal=0.3)
    # What joins the beams: struts with a trunk of cables between them
    for z, w, y in ((2, 9, 13), (11, 8.6, 14.6), (20, 7.4, 14), (28, 6.2, 12.8)):
        m = matrix(vec(0, y, z), vec(1, 0, 0), vec(0, 1, 0), vec(0, 0, 1))
        lathe(geo, [(-w, 1.5), (-w * 0.5, 1.5), (-w * 0.45, 1.9), (w * 0.45, 1.9), (w * 0.5, 1.5), (w, 1.5)], m @ rotate("y", 90), 8, codes=[BARE, SECONDARY, SECONDARY, SECONDARY, BARE],
              wear=[0, 0, 1, 1, 0, 0], cap=(False, False))  # fmt: skip
    for x, y, r in ((-1.6, 12.4, 0.9), (1.5, 12.7, 0.8), (0, 13.8, 0.7)):
        pipe(geo, [(x, y - 1.5, -2), (x, y + 1.6, 8), (x * 0.9, y + 1.4, 20), (x * 0.7, y - 0.6, 31), (x * 0.4, y - 3.5, 39)], r, 6, (MACHINERY, SINEW, RUBBER)[int(x > 0) + int(x == 0) * 2], smooth=1)
    # Prow
    for at, size in (((0, 9.4, 40.5), (4.6, 3.6, 5.0)), ((2.4, 6.4, 42.5), (2.6, 3.2, 3.6)), ((-2.6, 7.0, 42.8), (2.8, 3.4, 3.0))):
        block(geo, move(*at) @ rotate("y", rng.uniform(-25, 25)) @ rotate("x", 24), size, rng, 5, 12, 0.10, glow=0.8, low=vec(0, 0, -1))
    sail(geo, (0, 11, 38), (0, 16.5, 27), 7, 1.6, rng, sweep=(0, 0.2, -1))
    sail(geo, (0, 7, 42), (0, 1.5, 51), 5.5, 2.2, rng, sweep=(0, -1, -0.5), levels=4)


def lower_jaw(geo, s, rng):
    """One half of the lower jaw. It folds out to the side about its hinge."""
    jaw = Sweep([((s * 15.8, -7, 0), 3.4, 4.6), ((s * 18.8, -9.6, 8), 4.0, 5.4), ((s * 19.4, -12.2, 18), 3.9, 5.2), ((s * 16.0, -14.2, 28), 3.3, 4.6), ((s * 9.6, -14.6, 37), 2.6, 3.8),
                 ((s * 3.4, -12.6, 42.5), 0.9, 1.6)], keel=0.9)  # fmt: skip
    core(geo, jaw, 12, 10, 0.92, code=MACHINERY)

    def out(b):  # b = 0 looks away from the mouth on both sides
        return b if s > 0 else 0.5 - b

    for a0, a1, b0, b1, code in (
        (0.97, 0.74, -0.18, 0.17, PRIMARY), (0.77, 0.52, -0.20, 0.18, SECONDARY), (0.55, 0.30, -0.21, 0.19, PRIMARY), (0.33, 0.06, -0.20, 0.18, SECONDARY),
        (0.90, 0.62, 0.55, 0.78, SECONDARY), (0.64, 0.34, 0.55, 0.77, SECONDARY), (0.36, 0.10, 0.55, 0.77, SECONDARY),
    ):  # fmt: skip
        cut = (a0 - a1) * 0.16
        middle = (b0 + b1) / 2
        outline = [(a0, out(b0 + 0.04)), (a0, out(b1 - 0.04)), (a0 - cut, out(b1)), (a1 + cut * 1.8, out(b1)), (a1, out(middle + 0.05)), (a1, out(middle - 0.05)), (a1 + cut * 1.8, out(b0)), (a0 - cut, out(b0))]
        plate(geo, jaw, outline, [(0, -0.6, 0), (0, 0.5, 0.5), (0.28, 0.85, 0.8), (0.7, 0.85, 0)], SHELL, fill_code=code, tone=float(rng.uniform(0.3, 0.8)), db=1 / 12,
              lift=lambda a, _b, a0=a0, a1=a1: 0.8 * np.clip((a0 - a) / (a0 - a1), 0, 1))  # fmt: skip
    seam_light(geo, jaw, [(a, out(0.36)) for a in np.linspace(0.12, 0.9, 10)], 0.8, 0.6, lift=0.5)
    for k, a in enumerate(np.linspace(0.30, 0.95, 7)):
        p = jaw.points(np.array([a]), np.array([out(0.28)]))[0]
        long = (4, 5.5, 5, 7, 5.5, 9, 6)[k]
        tooth(geo, p - (0, 0.4, 0), p + (-s * long * 0.25, long, long * 0.05), 0.5 + long * 0.07, rng)
    for a, long in ((0.30, 8), (0.52, 10), (0.74, 7)):
        p = jaw.points(np.array([a]), np.array([out(-0.10)]))[0]
        fin(geo, p, p + (s * long * 0.55, -long * 0.6, -long), 6, 1.2, rng, metal=0.3)
    # Hinge drum and the ram that shuts the jaw
    lathe(geo, [(-2.6, 3.9), (-2.2, 4.3), (2.2, 4.3), (2.6, 3.9)], look((s * 15.8, -7, 0), (1, 0, 0)), 16, SECONDARY, wear=[1, 1, 1, 1])
    a, b = vec(s * 17.0, -2.4, -1), jaw.points(np.array([0.36]), np.array([0.2]))[0]
    d = unit(b - a)
    long = float(np.linalg.norm(b - a))
    lathe(geo, [(0, 1.3), (0.3, 1.5), (long * 0.5, 1.5), (long * 0.52, 0.8), (long, 0.8)], look(a, d), 10, codes=[SECONDARY, SECONDARY, SECONDARY, BARE], wear=[0, 1, 1, 0, 0])


def heart(geo, rng):
    """The core: plasma in a cage of rings, with frost on the metal."""
    m = look(CORE, (0, 0, 1))
    lathe(geo, [(-8.6 * math.cos(t), 8.6 * math.sin(t)) for t in np.linspace(0.03, math.pi - 0.03, 13)], m, 24, HEART, emit=[1] * 13, cap=(False, False))
    for turn, r, w in ((0, 10.2, 1.1), (60, 10.6, 0.9), (120, 10.6, 0.9)):
        ring = m @ rotate("z", turn) @ rotate("x", 90 if turn else 0) @ (rotate("y", 0))
        lathe(geo, [(-w, r - 0.4), (-w * 0.8, r + 0.5), (w * 0.8, r + 0.5), (w, r - 0.4), (w * 0.6, r - 0.9), (-w * 0.6, r - 0.9), (-w, r - 0.4)], ring, 32,
              codes=[SHELL, SECONDARY, SHELL, SINEW, SINEW, SINEW], wear=[0, 1, 1, 0, 0, 0, 0], cap=(False, False), tone=0.5)  # fmt: skip
    for k in range(12):
        t = 2 * math.pi * k / 12
        lathe(geo, [(-0.9, 1.0), (0.4, 1.0), (0.7, 0.6)], look(CORE + vec(math.cos(t), math.sin(t), 0) * 10.8, (math.cos(t), math.sin(t), 0), (0, 0, 1)), 6, BARE, wear=[0, 1, 1], cap=(False, True))
    for k in range(5):
        t = rng.uniform(0, 2 * math.pi)
        d = unit(vec(math.cos(t), math.sin(t), rng.uniform(-0.6, 0.6)))
        block(geo, look(CORE + d * 11, d, (0, 0, 1)), (1.0, 1.3, 0.9), rng, 4, 5, 0.06, glow=0.9)


# --- the tail -------------------------------------------------------------------------------

END = Vessel([(-7, 11.8, 11.8, 0), (-12, 11.0, 11.3, 0), (-20, 9.0, 10.2, 0), (-29, 6.2, 8.4, 0), (-38, 3.8, 6.4, 0), (-46, 1.6, 3.6, 0)], square=2.0)


def tail():
    model = Model("boss_leviathan_tail")
    hull = model.part("hull")
    rng = np.random.default_rng(17)
    ball_joint(model)
    isle = Geo.new_isle()
    rings = [hull.verts(END.ring(z, 20, 0.92)) for z in (-7, -10, -15, -22, -30, -38, -46)]
    for p, q in zip(rings, rings[1:]):
        hull.strip(p, q, MACHINERY, isle, 0.4)
    hull.face(rings[0], MACHINERY, isle)
    hull.face(rings[-1], MACHINERY, isle)
    pistons(hull, 9, -7.5, 12.7, -17, 10.6, 0.6, rng, 10)
    armour(hull, END, [-13.5, -19, -24.5, -30, -35.5, -41.5], 12, rng)
    for s in (1, -1):
        seam_light(hull, END, [(z, 0.0 if s > 0 else 0.5) for z in np.linspace(-15, -42, 9)], 0.8, 0.6, lift=1.5)
        d = vec(math.cos(0.35) * s, math.sin(0.35), 0)
        fin(hull, d * 9.0 + (0, 0, -21), d * 18 + (0, 0, -36), 9, 1.3, rng)
        fin(hull, d * 6.5 * (1, -1, 1) + (0, 0, -28), d * 13 * (1, -1, 1) + (0, 0, -41), 7, 1.1, rng)
    # Two lobes of a fluke that stands upright, on arms of steel
    for y, tip, chord in ((1, (0, 24, -62), 17), (-1, (0, -20, -58), 15)):
        root, tip = vec(0, y * 4, -35), vec(*tip)
        rib(hull, [root + (0, 0, 9), root + (0, y * 5, 1), root * 0.45 + tip * 0.55 + (0, y * 1.5, 4), root * 0.12 + tip * 0.88 + (0, 0, 3.5)], 1.6, 2.6, rng, breaks=6, count=9, up=(0, 0, 1),
            code=SHELL, flare=0.12)  # fmt: skip
        sail(hull, root + (0, 0, -3), tip, chord, 2.0, rng, levels=6, jag=0.2)
        for k in (0.25, 0.45, 0.65):
            p = root * (1 - k) + tip * k
            sail(hull, p + (0, 0, 2), p + (0, y * 3.0, -17 + 8 * k), 6, 1.2, rng, sweep=(0, y, 0.2), levels=3)
    fin(hull, (0, 10.6, -18), (0, 24, -34), 12, 1.8, rng)
    fin(hull, (0, -9.6, -21), (0, -19, -35), 10, 1.5, rng)
    model.point("smoke_hull", (0, 10, -20), (0, 1, 0))
    model.finish(ao_distance=7, ao_samples=64, spill=0.8)


MODELS = {"boss_leviathan": head, "boss_leviathan_body": link, "boss_leviathan_tail": tail}
wanted = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else list(MODELS)
for name in wanted:
    MODELS[name]()
