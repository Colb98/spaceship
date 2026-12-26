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
import finekit  # noqa: E402
from alienkit import Sweep, Vessel, core, pores, rib, seam_light, shells  # noqa: E402
from icekit import armour, big_plate, block, cord, druse, fang, fin, folds, glaze, icicle, mail, rime, sail, tooth  # noqa: E402
from shipkit import (  # noqa: E402
    BARE, HEART, HIDDEN, MACHINERY, PRIMARY, RUBBER, SECONDARY, SHELL, SINEW, STRIP, Geo, Model, Surface, box, lathe, look, matrix, move,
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


def mirrored(value, s):
    """Angle around a body on the right side (s = 1) or on the left one."""
    return value if s > 0 else 0.5 - value


def rising(z0, z1, high):
    """Lift of a plate that lies on the next one behind it."""
    return lambda a, _b: high * np.clip((z0 - a) / (z0 - z1), 0, 1)


def ball_joint(model, a0=26, a1=119):
    """Front end of a link: bellows on the hull, lights and shutters as parts of their own."""
    hull = model.part("hull")
    section, codes, wear = [], [], []

    def ring(angle, radius, code, worn=0.0):
        t = math.radians(angle)
        section.append((math.cos(t) * radius, math.sin(t) * radius))
        codes.append(code)
        wear.append(worn)

    # Bellows with a steel hoop after every other fold. What the skirt always hides stays plain.
    for a in (6, 24, 42):
        ring(a, 13.6, SINEW)
    for i, a in enumerate(np.linspace(50, 114, 9)):
        if i % 3 == 2:
            for da, r, worn in ((-3.0, 13.2, 0), (-2.8, 13.95, 1), (2.8, 13.95, 1), (3.0, 13.2, 0)):
                ring(a + da, r, SECONDARY if da < 3 else MACHINERY, worn)
        else:
            for da, r in ((-3.4, 13.1), (-1.6, 13.85), (0.6, 14.05), (2.6, 13.6)):
                ring(a + da, r, SINEW)
    ring(122, 13.3, MACHINERY)
    lathe(hull, section, None, 30, codes=codes[:-1], wear=wear, cap=(True, True), tone=0.4)
    for k in range(9):  # frozen lines across the bellows
        t = 360 * (k + 0.3 * math.sin(k * 1.9)) / 9
        path = [Ball(14.0).points(np.array([a]), np.array([t + 2.5 * math.sin(a * 0.11 + k)]))[0] for a in np.linspace(48, 121, 7)]
        pipe(hull, path, 0.26 if k % 3 else 0.17, 7, (RUBBER, BARE, SINEW)[k % 3])
    for a in (66, 90):
        for k in range(12):
            p, n = (q[0] for q in Ball(13.9).at(a, 30 * k + 15))
            lathe(hull, [(-0.1, 0.34), (0.2, 0.34), (0.32, 0.2)], look(p, n, (0, 0, 1)), 7, BARE, wear=[0, 0.7, 1], cap=(False, True))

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
        for row in (rows[0], rows[-1]):
            joint.face(row, HIDDEN, isle)
        mid = b + turn / 2
        outline = [(a0 - 3, mid - 6.6), (a1 - 12, mid - 6.6), (a1 + 1, mid - 5.0), (a1 + 1, mid + 5.0), (a1 - 12, mid + 6.6), (a0 - 3, mid + 6.6)]
        mail(joint, ball, outline, 0.22, SECONDARY, rim=SHELL, tone=0.35, bite=0.08, dome=0.03, deep=1.0, lip=0.34, step=3.4, plain=True)
        for a in (58,) if k % 2 else (94,):  # threads of sinew over the fire
            path = [Ball(BALL + 0.02).points(np.array([a + 3.0 * math.sin(k * 2.1 + a) * (1 - (d / 8.5) ** 2)]),
                  np.array([b + d]))[0] for d in (-8.5, -4, 0, 4, 8.5)]  # fmt: skip
            pipe(joint, path, 0.13 + 0.05 * math.sin(a + k), 6, SINEW)
    for middle, high in ((74, 0.0), (117.6, -0.06)):  # hoops across the slots
        lathe(joint, arc(middle - 2.3, middle - 2.3, 1, BALL - 0.5) + arc(middle - 2.2, middle + 2.2, 4, BALL + 0.24 + high) + arc(middle + 2.3,
              middle + 2.3, 1, BALL - 0.5), None, 36, SECONDARY,
              wear=[0, 1, 0.3, 0.3, 1, 0], cap=(False, False), tone=0.4)  # fmt: skip
    # The ring at the waist stays in sight, whatever the shutters do.
    lathe(joint, [(z, r + 0.05) for z, r in arc(119.8, 123.2, 3, BALL)], None, 36, STRIP, emit=[0.3, 0.7, 0.3], cap=(False, False))
    lathe(joint, arc(123.2, 123.2, 1, BALL - 0.4) + arc(123.3, 125.6, 3, BALL + 0.3) + arc(125.8, 125.8, 1, BALL - 0.6), None, 36, SECONDARY,
          wear=[0, 1, 0.5, 1, 0], cap=(False, False), tone=0.5)  # fmt: skip
    model.pivot("joint", (0, 0, 0))

    iris = model.part("iris")
    outer = Ball(BALL + 0.42)
    for k in range(SLOTS):
        b = k * turn
        w = 7.0
        outline = [(a0 - 4, b - w), (a1 - 12, b - w), (a1 - 2, b - w * 0.55), (a1 - 2, b + w * 0.55), (a1 - 12, b + w), (a0 - 4, b + w)]
        mail(iris, outer, outline, 0.30, SECONDARY, rim=SHELL if k % 2 else SECONDARY, tone=0.3 + 0.4 * (k % 2), bite=0.10, dome=0.05, deep=0.12,
              lip=0.4, step=3.4, plain=True)  # fmt: skip
        p, n = (q[0] for q in Ball(BALL + 0.3).at(a1 - 3.5, b))  # the pin that turns it
        lathe(iris, [(-0.2, 0.75), (0.34, 0.75), (0.46, 0.62), (0.46, 0.34), (0.36, 0.28)], look(p, n, (0, 0, 1)), 12, BARE, wear=[0, 0.7, 1, 1, 0],
              cap=(False, True))  # fmt: skip
    model.pivot("iris", (0, 0, 0))


def socket(geo, z, low, wide, sides=44, rich=True):
    """The cup behind a skirt in which the ball of the next link turns. `z` is the middle of that ball.
    Nothing comes closer to it than `low` metres; `wide` is the angle of the rim from the bottom.
    Links hide it nearly always: without `rich` it has no small parts."""

    def bowl(angle, radius):
        t = math.radians(angle)
        return (z + math.cos(t) * radius, math.sin(t) * radius)

    # Floor and wall: rings of machinery with gaskets between them, a hub at the bottom
    section, codes, wear = [bowl(0.5, low + 0.9)], [], [0]
    for a0, a1, depth, code in ((0.5, 9, 0.9, SECONDARY), (9, 17, 0.35, SECONDARY), (17, 30, 1.5, MACHINERY), (30, 35, 0.30, RUBBER),
          (35, 52, 1.3, MACHINERY), (52, 57, 0.28, RUBBER), (57, 72, 0.9 if rich else 0.35, MACHINERY),
                                (72, 77, 0.15, RUBBER), (77, wide - 5, 0.55 if rich else 0.12, SECONDARY),
                                (wide - 5, wide, 0.08, RUBBER)):  # fmt: skip
        for a in np.linspace(a0 + 0.8, a1 - 0.3, 4 if a1 - a0 > 12 else 2):
            section.append(bowl(a, low + depth))
            codes.append(code)
            wear.append(1 if code == SECONDARY else 0.2)
    # A shell with a back, or nobody could tell which side of it is the inner one
    section += [bowl(a, low + 2.4) for a in np.linspace(wide, 0.5, 12)]
    codes += [HIDDEN] * 12
    wear += [0] * 12
    lathe(geo, section, None, sides, codes=codes, wear=wear, cap=(False, False), tone=0.4)
    for k in range(16):  # shoes that the ball glides on, with bolts
        t = 360 * (k + 0.5) / 16
        shoe = Ball(low + 0.95, z)
        plate(geo, shoe, [(37, t - 5.4), (37, t + 5.4), (50, t + 4.6), (50, t - 4.6)],
              [(0, 0.4, 0), (0, -0.55, 0.6), (0.18, -0.75, 1), (0.42, -0.75, 0)], SECONDARY, da=7 if rich else None, db=4 if rich else None,
              tone=0.3 + 0.4 * (k % 2))  # fmt: skip
        if not rich:
            continue
        if k % 2:
            plate(geo, shoe, [(18.5, t - 9), (18.5, t + 9), (28.5, t + 6.5), (28.5, t - 6.5)],
                  [(0, 0.4, 0), (0, 0.0, 0.6), (0.18, -0.2, 1), (0.42, -0.2, 0)], PRIMARY if k % 4 == 1 else SECONDARY, da=6, db=5)  # fmt: skip
        for a in (61, 68):
            p, n = (q[0] for q in shoe.at(a, t))
            lathe(geo, [(-0.1, 0.34), (0.3, 0.34), (0.42, 0.2)], look(p - n * 0.1, -n, (0, 0, 1)), 8, BARE, wear=[0, 0.7, 1], cap=(False, True))


# --- a link ---------------------------------------------------------------------------------

BODY = Vessel(
    [
        (-7, 11.8, 11.8, 0), (-12, 11.2, 11.4, 0), (-18, 11.8, 12.0, 0), (-25, 12.7, 12.8, 0), (-31, 14.7, 14.7, 0), (-36, 16.3, 16.3, 0),
        (-41, 16.9, 16.9, 0),
        (-46, 16.6, 16.6, 0),
    ],
    square=2.0,
)  # fmt: skip


def pistons(geo, count, z0, r0, z1, r1, thick, start=0.0):
    """Rams around the waist, each between two brackets, with a line that feeds it."""
    for k in range(count):
        t = start + 360 * k / count
        p, q = polar(z0, r0, t), polar(z1, r1, t + 4)
        d = unit(q - p)
        long = float(np.linalg.norm(q - p))
        out = unit(vec(p[0], p[1], 0.01))
        m = look(p, d, out)
        section = [(-0.5, thick * 1.0), (0.1, thick * 1.38), (0.7, thick * 1.38), (0.85, thick * 1.12), (long * 0.40, thick * 1.12),
              (long * 0.41, thick * 1.36), (long * 0.47, thick * 1.36), (long * 0.49, thick * 0.6),
                   (long, thick * 0.6)]  # fmt: skip
        lathe(geo, section, m, 11, codes=[SECONDARY] * 7 + [BARE], wear=[0, 1, 1, 0, 0, 1, 1, 0, 0], cap=(True, False), tone=0.6)
        for at, high in ((p - d * 0.4, 1.3), (q - d * 0.5, 1.0)):
            box(geo, (thick * 3.0, thick * 2.2, thick * 2.0), look(at - out * thick * 1.0, d, out), 0.12, SECONDARY, tone=0.35, taper=0.14 * high)
        a, b = polar(z0 - 0.4, r0 - 0.9, t + 14), polar(z1 - 1, r1 - 0.7, t + 24)
        pipe(geo, [a, (a + b) / 2 + out * 0.5 + (0, -0.4, 0), b], 0.24, 7, RUBBER if k % 2 else SINEW)


def link():
    model = Model("boss_leviathan_body", fine=0.17)
    hull = model.part("hull")
    rng = np.random.default_rng(31)
    ball_joint(model)
    lathe(hull, [(-7, 9.6), (-9, 10.6), (-10.2, 10.6), (-10.4, 11.3), (-11.4, 11.3), (-11.6, 10.6), (-12.6, 10.6), (-12.8, 11.4), (-13.6, 11.4),
          (-14, 10.4), (-20, 11.0), (-27, 12.0), (-33, 14.8), (-37, 16.0), (-40.6, 16.55), (-40.95, 16.4), (-40.9, 15.96)],
          None, 32, codes=[MACHINERY] * 3 + [SECONDARY] * 2 + [MACHINERY] * 2 + [SECONDARY] * 2 + [MACHINERY] * 5 + [SECONDARY] * 2,
          wear=[0, 0, 0, 1, 1, 0, 0, 1, 1, 0, 0, 0, 0, 0, 0.7, 1, 0], cap=(True, False), tone=0.4)  # fmt: skip
    socket(hull, -PITCH, 15.92, 93, sides=28, rich=False)
    pistons(hull, 8, -7.5, 12.7, -18, 12.0, 0.62, 10)

    # Armour: scales on back and flanks, broad scutes under the belly
    def on_belly(b):
        return 0.625 < b % 1 < 0.875

    armour(hull, BODY, [-14.5, -20.7, -26.9, -32.8, -38.4], 14, rng, on_belly)
    for i, z in enumerate((-14.0, -20.0, -26.0, -31.6, -36.8)):
        z1 = z - 7.0
        outline = [(z, 0.635), (z, 0.865), (z1 + 1.6, 0.862), (z1, 0.79), (z1, 0.71), (z1 + 1.6, 0.638)]
        mail(hull, BODY, outline, 0.8, PRIMARY if i % 2 else SECONDARY, tone=0.35 + 0.1 * i, deep=0.8, step=1.9, crust=0.4 if i % 2 else 0,
              lift=rising(z, z1, 0.8), plain=True)  # fmt: skip
    for i, z in enumerate((-12.6, -16.6, -40.0)):  # vertebrae, where no spine stands on them
        w = 0.040 if i < 2 else 0.05
        outline = [(z, 0.25 - w), (z, 0.25 + w), (z - 2.6, 0.25 + w * 1.4), (z - 4.0, 0.25 + w * 0.5), (z - 4.0, 0.25 - w * 0.5),
              (z - 2.6, 0.25 - w * 1.4)]  # fmt: skip
        mail(hull, BODY, outline, 1.2, PRIMARY if i % 2 else SECONDARY, tone=0.6, deep=1.2, step=1.2, dome=0.6, keel=0.9, plain=True,
              lift=rising(z, z - 4, 1.0))  # fmt: skip
    for s in (1, -1):  # ribs that grip the barrel between the rows of scales
        for z, scale in ((-19.4, 1.17), (-31.4, 1.13)):
            path = [BODY.points(z - 2.2 * t, mirrored(b, s), scale - 0.05 * abs(t - 0.4))[0] for t,
                  b in zip(np.linspace(0, 1, 6), (0.195, 0.13, 0.06, -0.01, -0.07, -0.115))]  # fmt: skip
            rib(hull, path, 0.95, 0.75, rng, breaks=3, count=8, up=(0, 0, 1), code=SHELL, flare=0.14, tip=0.8)

    # Three rows of spines. Their feet stay out of the socket, where the next ball turns.
    fin(hull, (0, 13.0, -21), (0, 28.5, -39), 15, 2.2, rng)
    fin(hull, (0, 16.4, -35), (0, 23.0, -44), 7, 1.4, rng)
    for s in (1, -1):
        for turn, z, foot, reach, chord in ((14, -22, 12.2, 11.0, 11), (52, -27, 14.0, 8.0, 8)):
            d = vec(math.cos(math.radians(turn)) * s, math.sin(math.radians(turn)), 0)
            fin(hull, d * foot + (0, 0, z), d * (11.6 + reach) + (0, 0, z - reach * 1.35), chord, 1.4, rng)
        # A line of light under the flank, from joint to joint
        seam_light(hull, BODY, [(z, -0.035 if s > 0 else 0.535) for z in np.linspace(-15, -39, 7)], 0.7, 0.6, lift=1.9)
        pores(hull, BODY, [(z, mirrored(b, s)) for z in np.arange(-16, -38, -3.4) for b in (0.105, -0.07)], rng, 0.5, lift=1.7, lit=0.5)
    rime(hull, BODY, [(-17, 0.17), (-31, 0.33)], rng, 0.89, 1.5)
    for t in (206, 224, 243, 262, 281, 303, 325):
        p = polar(-40.2, 16.6, t)
        icicle(hull, p, (p[0] * 0.02, -1, -0.12), float(rng.uniform(2.2, 5.5)) * (0.6 + 0.4 * abs(math.sin(math.radians(t)))), 0.55, rng)
    model.point("smoke_joint", (0, 13, 0), (0, 1, 0))
    model.point("light_joint", (0, 0, 0), (0, 1, 0), 60)
    for name, geo in model.parts.items():
        print(f"    {name:<18}{geo.triangles():>7}")
    model.finish(ao_distance=7, ao_samples=64, spill=0.8)


# --- the head -------------------------------------------------------------------------------

SKULL = Vessel(
    [
        (-34, 16.4, 16.4, 0), (-28, 16.9, 16.9, 0), (-22, 17.3, 16.2, 0.2), (-12, 18.4, 14.8, 1.0), (-3, 17.6, 13.6, 2.0), (6, 15.4, 11.8, 3.2),
        (13, 13.0, 9.6, 4.4),
    ],
    square=2.5,
)  # fmt: skip
CORE = vec(0, -3, 25)
MOUTH = look((0, 0.6, 12.5), (0, -0.10, 1))
GULLET = 0.82  # the throat is wider than high
NECK = -28.0  # where the first link has its ball


def head():
    model = Model("boss_leviathan", fine=0.06)
    hull = model.part("hull")
    rng = np.random.default_rng(9)
    skull(hull, rng)
    throat(hull, rng)
    for s in (1, -1):
        eye_socket(hull, s)
        hinge(hull, s)
    socket(hull, NECK, 15.9, 97)
    upper_jaw(model.part("jaw_upper"), rng)
    model.pivot("jaw_upper", (0, 10, 2))
    for s, name in ((1, "jaw_r"), (-1, "jaw_l")):
        lower_jaw(model.part(name), s, rng)
        model.pivot(name, (s * 15.5, -7, 0))
    heart(model.part("core"), rng)
    model.pivot("core", CORE)
    model.pivot("hull", (0, 5.477, -5.496))  # the middle it had before the tongue reached out in front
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
    n = 40
    lip = np.array([(MOUTH @ np.array([math.cos(t) * 12.9, math.sin(t) * 12.9 * GULLET, -1.6, 1.0]))[:3] for t in np.arange(n) * 2 * math.pi / n])
    rings = [hull.verts(p) for p in (
        lip, SKULL.ring(12.5, n, 0.90), SKULL.ring(6, n, 0.955), SKULL.ring(-3, n, 0.965), SKULL.ring(-12, n, 0.965), SKULL.ring(-22, n, 0.965),
        SKULL.ring(-28.6, n, 0.975))]  # fmt: skip
    rings += [hull.verts([polar(NECK - 0.6, 16.05, 360 * k / n) for k in range(n)])]
    for p, q in zip(rings, rings[1:]):
        hull.strip(p, q, MACHINERY, isle, 0.4)
    hull.face(rings[0], HIDDEN, isle)
    hull.face(rings[-1], HIDDEN, isle)

    # Crown: three plates down the middle, each over the next, with a spine of bone between them
    for z0, z1, w0, w1, code in ((9.5, -5, 0.052, 0.072, PRIMARY), (-2, -16, 0.066, 0.078, SECONDARY), (-13, -26, 0.074, 0.06, PRIMARY)):
        outline = [(z0, 0.25 - w0 * 0.6), (z0, 0.25 + w0 * 0.6), (z0 - 3, 0.25 + w0), (z1 + 3, 0.25 + w1), (z1, 0.25 + w1 * 0.45),
              (z1, 0.25 - w1 * 0.45), (z1 + 3, 0.25 - w1), (z0 - 3, 0.25 - w0)]  # fmt: skip
        big_plate(hull, SKULL, outline, 1.1, code, tone=float(rng.uniform(0.4, 0.8)), lift=rising(z0, z1, 1.3))
        for s in (1, -1):
            inner = [(z0 - 4.5, 0.25 + s * w0 * 0.30), (z0 - 4.5, 0.25 + s * w0 * 0.72), (z1 + 5, 0.25 + s * w1 * 0.74),
                  (z1 + 3, 0.25 + s * w1 * 0.55), (z1 + 3.4, 0.25 + s * w1 * 0.26)]  # fmt: skip
            mail(hull, SKULL, inner, 0.42, SECONDARY, tone=float(rng.uniform(0.4, 0.8)), bite=0.12, deep=0.4, step=0.8, lip=0.18,
                  lift=lambda a, b, z0=z0, z1=z1: 1.55 + rising(z0, z1, 1.3)(a, b))  # fmt: skip
    for s in (1, -1):
        # Brow, temple and cheek
        for zs, bs, code, high in (
            ((9, -6), (0.105, 0.185), SECONDARY, 1.5), ((-4.5, -18), (0.10, 0.168), PRIMARY, 1.3), ((-0.6, -7.4), (0.022, 0.094), PRIMARY, 0.9),
            ((9, -3), (-0.10, -0.012), SECONDARY, 1.2), ((-20.5, -29.5), (0.10, 0.17), SECONDARY, 1.0),
        ):  # fmt: skip
            z0, z1 = zs
            b0, b1 = bs
            cut = (b1 - b0) * 0.3
            outline = [(z0, b0 + cut), (z0, b1 - cut * 0.4), (z0 - 2, b1), (z1 + 3.4, b1), (z1, b1 - cut), (z1 + 0.8, b0), (z0 - 3.6, b0)]
            big_plate(hull, SKULL, [(z, mirrored(b, s)) for z, b in outline], high, code, tone=float(rng.uniform(0.3, 0.8)), lift=rising(z0, z1, 0.9))
        gills(hull, s)
        # Crown of horns that sweeps back over the neck
        for turn, z, reach, chord, thick in ((62, -14, 21, 11, 2.0), (36, -17, 24, 11, 2.0), (12, -21, 17, 9, 1.7), (-24, -20, 13, 8, 1.5)):
            d = vec(math.cos(math.radians(turn)) * s, math.sin(math.radians(turn)), 0)
            foot = SKULL.points(z, mirrored(turn / 360, s), 0.97)[0]
            fin(hull, foot, foot + d * reach * 0.72 + (0, 0, -reach), chord, thick, rng, metal=0.36)
        pores(hull, SKULL, [(z, mirrored(v, s)) for z in np.arange(4, -28, -3.0) for v in (0.097, 0.176)], rng, 0.5, lift=1.0, lit=0.55)
        # Between the plates: ducts that run aft, and fittings where a crew would have worked
        for v, r, z0, z1 in ((0.196, 0.42, 6, -26), (0.203, 0.26, 7, -24), (0.099, 0.36, 2, -21), (-0.106, 0.40, 4, -26), (-0.113, 0.24, 5, -25)):
            path = [SKULL.points(z, mirrored(v + 0.004 * math.sin(z * 0.4 + v * 60), s), 1.0)[0] for z in np.linspace(z0, z1, 9)]
            pipe(hull, path, r, 8, (RUBBER, BARE, SINEW)[int(r * 100) % 3], smooth=1)
        for z, v, w, long in ((-9.2, 0.126, 2.6, 3.6), (-12.8, 0.142, 2.0, 2.4), (-2.2, 0.148, 3.0, 2.6), (0.8, -0.062, 2.4, 3.2),
              (-24.6, 0.132, 2.2, 2.8)):
            finekit.dress(hull, SKULL, z, mirrored(v, s), w, long, 0.5, lift=(1.9, 2.0, 2.3, 1.75, 1.6)[int(abs(z)) % 5])
    # Skirt over the neck, scutes under the throat
    armour(hull, SKULL, [-15.5, -21.5, -26.6], 16, rng, lambda v: 0.10 < v % 1 < 0.40 or v % 1 > 0.92 or 0.58 < v % 1 or v % 1 < 0.08)
    for i, z in enumerate((6, -2, -10, -18)):
        z1 = z - 9.5
        outline = [(z, 0.655), (z, 0.845), (z1 + 2, 0.86), (z1, 0.79), (z1, 0.71), (z1 + 2, 0.64)]
        big_plate(hull, SKULL, outline, 0.9, PRIMARY if i % 2 else SECONDARY, tone=0.4 + 0.1 * i, lift=rising(z, z1, 0.9))
        # A keel down the middle, fittings on both sides of it, and lines that run from scute to scute
        mail(hull, SKULL, [(z - 1.2, 0.735), (z - 1.2, 0.765), (z1 + 2.4, 0.775), (z1 + 0.6, 0.752), (z1 + 0.6, 0.748), (z1 + 2.4, 0.725)], 0.7,
              SECONDARY, tone=0.6, bite=0.14, lip=0.2, deep=0.4, step=0.9, dome=0.5,
             crust=0.35, lift=lambda a, b, f=rising(z, z1, 0.9): 1.05 + f(a, b))  # fmt: skip
        for s in (1, -1):
            for dz, v, w, long in ((2.6, 0.034, 2.2, 2.6), (5.6, 0.040, 2.6, 2.2), (5.2, 0.070, 1.8, 2.8)):
                finekit.dress(hull, SKULL, z - dz, 0.75 + s * v, w, long, 0.45, lift=1.05 + 0.9 * dz / 9.5)
    for v0, v1 in ((0.55, 0.64), (0.86, 0.95)):
        for z in (4, -5, -14, -22):
            outline = [(z, v0 + 0.006), (z, v1 - 0.006), (z - 7.5, v1 - 0.006), (z - 9, (v0 + v1) / 2), (z - 7.5, v0 + 0.006)]
            big_plate(hull, SKULL, outline, 0.7, SECONDARY, tone=float(rng.uniform(0.3, 0.7)))
            wide = v1 - v0
            low, high = (0.16, 0.56) if v0 < 0.75 else (0.44, 0.84)
            inner = [(z - 1.4, v0 + wide * low), (z - 1.4, v0 + wide * high), (z - 5.6, v0 + wide * high), (z - 7.0, v0 + wide * (low + high) / 2),
                  (z - 6.4, v0 + wide * low)]  # fmt: skip
            mail(hull, SKULL, inner, 0.5, PRIMARY if z in (-5, -22) else SECONDARY, tone=0.55, bite=0.14, lip=0.2, deep=0.4, step=1.0, crust=0.3,
                  lift=lambda a, _b: 0.0 * a + 0.75)  # fmt: skip
            finekit.dress(hull, SKULL, z - 3.6, v0 + wide * (0.76 if v0 < 0.75 else 0.24), 2.2, 3.6, 0.45, lift=0.85)
    for v, r in ((0.668, 0.34), (0.676, 0.22), (0.832, 0.30), (0.826, 0.2)):
        path = [SKULL.points(z, v + 0.004 * math.sin(z * 0.5 + v * 90), 1.0)[0] + (0, -1.9 - 0.35 * math.sin(z * 0.66), 0) for z in np.linspace(5,
              -27, 14)]  # fmt: skip
        pipe(hull, path, r, 8, RUBBER if r > 0.25 else BARE, smooth=1)
    fin(hull, (0, 15.5, -10), (0, 32, -33), 15, 2.4, rng)
    rime(hull, SKULL, [(2, 0.19), (-9, 0.31), (-20, 0.21), (-24, 0.33)], rng, 2.0, 1.3)
    for t in (214, 232, 251, 268, 287, 306, 322):
        p = polar(-28.4, 16.6, t)
        icicle(hull, p, (0, -1, -0.15), float(rng.uniform(3, 7)), 0.6, rng)


def gills(hull, s):
    """Slats with cold light behind them, each a blade that stands off the skull at its rear edge."""
    for k in range(5):
        z = -8.6 - k * 3.5
        seam_light(hull, SKULL, [(z - 1.6 * abs(v), mirrored(0.015 + v * 0.075, s)) for v in np.linspace(-1, 1, 7)], 0.9, 0.7, lift=0.3)
        front = [(z - 0.2 - 1.6 * abs(v) ** 1.3, 0.015 + v * 0.082) for v in np.linspace(1, -1, 7)]
        rear = [(z - 2.3 - 1.4 * abs(v) ** 1.3, 0.015 + v * 0.082) for v in np.linspace(-1, 1, 7)]
        mail(hull, SKULL, [(a, mirrored(b, s)) for a, b in front + rear], 1.0, SECONDARY if k % 2 else PRIMARY, tone=0.4 + 0.08 * k, bite=0.16,
              lip=0.22, dome=0.12, step=1.3, crust=0.4,
             lift=lambda a, _b, z=z: 1.0 * np.clip((z - a) / 4, 0, 1))  # fmt: skip


def eye_socket(hull, s):
    """The eye under the brow: cold, slit, set deep in rings of steel and flesh."""
    p, n = (q[0] for q in SKULL.at(4.2, mirrored(0.050, s)))
    gaze = unit(vec(s * 0.80, 0.02, 0.60))
    m = look(p + n * 0.2, gaze)
    start = len(hull.v)
    lathe(hull, [(-2.4, 4.3), (-0.4, 4.7), (0.5, 4.55), (0.9, 4.1), (0.75, 3.75), (0.2, 3.6), (0.1, 3.3), (-1.6, 3.0)], m, 36,
          codes=[SECONDARY, SECONDARY, SECONDARY, SECONDARY, SECONDARY, MACHINERY, SINEW],
          wear=[0, 0.5, 1, 1, 0.7, 0, 0, 0], cap=(False, False), tone=0.55, squash=(1.0, 0.84))  # fmt: skip
    for i in range(start, len(hull.v)):  # drawn out to a corner behind, like the eye of a viper
        local = m[:3, :3].T @ (hull.v[i] - m[:3, 3])
        if local[0] * s > 0:
            hull.v[i] = hull.v[i] + m[:3, 0] * s * (local[0] * s) ** 2 * 0.045 + m[:3, 1] * local[0] * s * 0.10
    for k in range(9):  # muscles from the socket to the ball
        t = 2 * math.pi * (k + 0.3 * math.sin(k * 2.3)) / 9
        out = m[:3, 0] * math.cos(t) + m[:3, 1] * math.sin(t) * 0.84
        cord(hull, [m[:3, 3] + out * 3.55 + m[:3, 2] * 0.1, m[:3, 3] + out * 3.1 + m[:3, 2] * 0.35, m[:3, 3] + out * 2.6 + m[:3, 2] * 0.1], 0.32,
              waist=0.8, sides=8)  # fmt: skip
    finekit.eyeball(hull, p + n * 0.2 + gaze * 0.35, gaze, 2.45, STRIP, 0.42)
    for k in range(8):
        t = 2 * math.pi * (k + 0.5) / 8
        q = m[:3, 3] + m[:3, 0] * math.cos(t) * 4.25 + m[:3, 1] * math.sin(t) * 3.55 + m[:3, 2] * 0.62
        lathe(hull, [(-0.2, 0.26), (0.16, 0.26), (0.26, 0.16)], look(q, gaze), 8, BARE, wear=[0, 0.6, 1], cap=(False, True))
    # The brow shades it, and ice hangs from the brow
    brow = Sweep([(p + n * 0.3 + vec(-s * 0.6, 4.0, 5.4), 0.7, 0.9), (p + n * 1.5 + vec(0, 4.3, 2.4), 1.15, 1.3),
          (p + n * 1.9 + vec(0, 3.9, -1.2), 1.2, 1.35), (p + n * 1.2 + vec(0, 2.6, -5.0), 0.6, 0.8)], keel=0.9)  # fmt: skip
    core(hull, brow, 12, 8, 0.86, code=SECONDARY)
    for a0, a1 in ((0.02, 0.36), (0.33, 0.68), (0.65, 0.98)):
        outline = [(a0, mirrored(-0.14, s)), (a0, mirrored(0.33, s)), (a1, mirrored(0.33, s)), (a1, mirrored(-0.14, s))]
        mail(hull, brow, outline, 0.34, SECONDARY, tone=0.35 + a0 * 0.5, bite=0.10, step=0.6, lip=0.16, dome=0.08, deep=0.4, crust=0.22,
              lift=lambda a, _b, a1=a1: 0.3 * np.clip((a1 - a) / 0.35, 0, 1))  # fmt: skip
    for z, v in ((9.3, 0.018), (10.2, -0.012), (10.9, -0.046)):  # pits that feel warmth, along the lip
        finekit.lens(hull, SKULL, z, mirrored(v, s), 0.6, STRIP, 0.3, 0.15)


def hinge(hull, s):
    """What the lower jaw turns on: a drum with a toothed ring, bolted to the skull, and its hoses."""
    m = look((s * 15.0, -7, 0), (s, 0, 0))
    lathe(hull, [(-3, 5.4), (0.8, 5.3), (1.3, 5.0), (1.5, 4.5), (1.45, 3.9), (1.9, 3.7), (2.4, 3.2), (2.4, 2.6), (3.3, 2.5), (3.6, 2.2), (3.6, 1.2),
          (3.3, 1.05), (3.3, 0)], m, 32,
          codes=[SECONDARY, SECONDARY, SECONDARY, MACHINERY, SECONDARY, SECONDARY, SECONDARY, BARE, BARE, BARE, SECONDARY, SECONDARY],
          wear=[0, 0.6, 1, 0.6, 0, 0.6, 1, 0.3, 0.6, 1, 1, 0, 0],
          cap=(False, False))  # fmt: skip
    for k in range(26):  # teeth of the ring
        t = 2 * math.pi * k / 26
        out = m[:3, 0] * math.cos(t) + m[:3, 1] * math.sin(t)
        box(hull, (0.52, 0.9, 0.9), look(m[:3, 3] + out * 4.55 + m[:3, 2] * 1.25, out, m[:3, 2]), 0.12, BARE, tone=0.4, taper=0.08)
    for k in range(9):
        t = 2 * math.pi * k / 9
        q = m[:3, 3] + (m[:3, 0] * math.cos(t) + m[:3, 1] * math.sin(t)) * 2.95 + m[:3, 2] * 2.4
        lathe(hull, [(-0.1, 0.27), (0.22, 0.27), (0.32, 0.17)], look(q, (s, 0, 0)), 6, BARE, wear=[0, 0.7, 1], cap=(False, True))
    # Hoses and sinew that follow the hinge; all end close to its axis, where the jaw hardly moves
    for k, (a, b, r, code) in enumerate((((15.4, 1.2, -4.5), (16.4, -5.6, -0.9), 0.50, RUBBER), ((15.6, 0.2, -6.6), (16.4, -6.4, -1.3), 0.42, SINEW),
          ((15.4, -1.4, -8.0), (16.2, -7.4, -1.4), 0.5, RUBBER),
                                        ((12.6, 2.0, 9.0), (16.0, -5.8, 0.9), 0.62, SINEW), ((12.0, 0.0, 10.4), (16.0, -6.5, 1.3), 0.5, SINEW),
                                        ((11.6, -2.2, 11.0), (15.8, -7.3, 1.2), 0.56, SINEW))):  # fmt: skip
        a, b = vec(s * a[0], *a[1:]), vec(s * b[0], *b[1:])
        cord(hull, [a, a * 0.6 + b * 0.4 + vec(s * 1.5, -0.4 * (k % 3), 0), a * 0.25 + b * 0.75 + vec(s * 1.2, 0, 0), b], r, code,
              waist=0.55 if code == SINEW else 0.95, frost=0.25 if k > 2 else 0)  # fmt: skip


def throat(hull, rng):
    """The way down: steel lips, folds of muscle, two rows of fangs, and at the bottom vanes over a
    cold fire. Sinew and three arms carry the core before it."""

    def at(x, y, z):
        return (MOUTH @ np.array([x, y * GULLET, z, 1.0]))[:3]

    def ray(t):
        return vec(math.cos(t), math.sin(t) * GULLET, 0)

    lathe(hull, [(-3, 13.5), (-0.6, 13.6), (0.5, 13.3), (1.3, 12.7), (1.5, 12.2)], MOUTH, 48, SECONDARY, wear=[0, 0.6, 1, 0.8, 0],
          squash=(1.0, GULLET), cap=(False, False), tone=0.45)  # fmt: skip
    for k in range(14):  # clamps over the steel lip
        t = 2 * math.pi * (k + 0.5) / 14
        out = MOUTH[:3, :3] @ ray(t)
        q = at(math.cos(t) * 13.45, math.sin(t) * 13.45, -0.7)
        box(hull, (1.7, 0.7, 2.5), look(q, MOUTH[:3, 2], out) @ move(0, 0.1, 0), 0.14, SECONDARY, tone=0.35 + 0.3 * (k % 2), taper=0.12)
        for j in (-0.7, 0.5):
            lathe(hull, [(-0.1, 0.22), (0.3, 0.22), (0.38, 0.12)], look(q + unit(out) * 0.42 + MOUTH[:3, 2] * j, out), 7, BARE, wear=[0, 0.6, 1],
                  cap=(False, True))  # fmt: skip
    for t0, t1 in ((-2.75, -1.75), (-1.35, -0.5), (0.35, 1.2)):  # ice has crept over it

        def place(t, d, t0=t0, t1=t1):
            """The lip is a ring: d runs back over its round front."""
            turn, bow = t0 + (t1 - t0) * t, 1.35 - d / 1.7
            reach, z = 11.85 + 1.75 * np.cos(bow), -0.45 + 1.95 * np.sin(bow)
            p = np.stack([np.cos(turn) * reach, np.sin(turn) * reach * GULLET, z], -1) @ MOUTH[:3, :3].T + MOUTH[:3, 3]
            n = np.stack([np.cos(turn) * np.cos(bow), np.sin(turn) * np.cos(bow), np.sin(bow)], -1) @ MOUTH[:3, :3].T
            return p, unit(n)

        glaze(hull, place, 0.5, 2.2, drips=0.35)
    folds(hull, [(1.3, 12.4), (1.75, 11.9), (1.7, 11.3), (1.2, 10.85), (0.3, 10.7), (-0.8, 10.8), (-1.2, 11.2)], MOUTH, 56, squash=(1.0, GULLET),
          lobes=((13, 0.018), (6, 0.018)), drift=0.15)  # fmt: skip
    section, codes, glow = [], [], []
    for j in range(7):
        z, r = -0.9 - 1.95 * j, 10.7 - 0.52 * j
        lit = 0.5 if j in (2, 4) else 0.0
        section += [(z, r + 0.35), (z - 0.25, r - 0.15), (z - 0.7, r - 0.55), (z - 1.2, r - 0.5), (z - 1.6, r - 0.1), (z - 1.75, r + 0.4)]
        codes += [SINEW] * 5 + [STRIP if lit else MACHINERY]
        glow += [0, 0, 0, 0, 0, lit]
    glow = [max(g, glow[i - 1]) if i else g for i, g in enumerate(glow)]
    folds(hull, section, MOUTH, 48, codes=codes[:-1], emit=glow, squash=(1.0, GULLET), lobes=((7, 0.028), (12, 0.016)), drift=0.35)
    # Vanes that turn the breath, the fire behind them
    lathe(hull, [(-14.7, 7.6), (-14.3, 7.0), (-13.9, 4.0), (-13.7, 1.6), (-13.6, 0)], MOUTH, 32, codes=[STRIP] * 4, emit=[0.08, 0.14, 0.3, 0.6, 0.7],
          squash=(1, GULLET), cap=(False, False))  # fmt: skip
    for k in range(15):
        t = 2 * math.pi * k / 15
        path = [at(math.cos(t + w) * r, math.sin(t + w) * r, z) for r, w, z in ((7.8, 0.0, -13.0), (6.0, 0.16, -12.7), (4.2, 0.40, -12.6),
              (2.5, 0.80, -12.9))]  # fmt: skip
        vane = Sweep([(q, w, h) for q, w, h in zip(path, (0.95, 0.85, 0.62, 0.2), (0.34, 0.3, 0.24, 0.1))], up=(0, 0.1, -1), keel=1.1, roll=30)
        core(hull, vane, 10, 7, 1.0, code=SHELL)
    lathe(hull, [(-13.6, 2.5), (-12.4, 2.6), (-12.2, 2.35), (-12.5, 2.0), (-13.6, 1.9)], MOUTH, 24, SECONDARY, wear=[0, 1, 1, 0.5, 0],
          squash=(1, GULLET), cap=(False, False))  # fmt: skip
    for count, r, z, reach, lean, size in ((13, 11.6, 0.9, 3.4, 4.0, 0.72), (11, 10.0, -4.2, 3.0, 1.4, 0.5), (9, 9.0, -8.2, 2.4, 0.8, 0.42)):
        for k in range(count):
            out = ray(2 * math.pi * (k + 0.5 * (r < 11)) / count)
            root = (MOUTH @ np.array([*(out * r)[:2], z, 1.0]))[:3]
            fang(hull, root, root - out * reach + (0, 0, lean), size, vec(0, 0, 0.10))
    # Three arms that hold the core before the throat, each with a ram and a feed line
    for t in (90, 210, 330):
        out = vec(math.cos(math.radians(t)), math.sin(math.radians(t)), 0)
        across = np.cross(out, (0, 0, 1))
        path = [vec(0, 0, 9) + out * 8, vec(0, -1, 14) + out * 11.5, CORE + out * 12.6 + (0, 0, -3), CORE + out * 11.6 + (0, 0, 5)]
        arm = rib(hull, path, 1.7, 1.2, rng, breaks=6, count=12, up=out, code=SHELL, flare=0.12)
        for s in (1, -1):
            a, b = path[0] + across * s * 2.3 + (0, 0, 3), CORE + out * 11.9 + across * s * 1.9 + (0, 0, -3.5)
            cylinder(hull, a, b, 0.52)
            cord(hull, [path[0] + across * s * 3.6 + (0, 0, 2.0), (a + b) / 2 + across * s * 1.9 - out * 0.6,
                  CORE + out * 11.0 + across * s * 3.4 + (0, 0, -3.2)], 0.45, SINEW, waist=0.4, frost=0.15)  # fmt: skip
        for a in (0.42, 0.62):
            p, n = (q[0] for q in arm.at(a, 0.25))
            lathe(hull, [(-1.0, 1.0), (0.1, 1.05), (0.5, 0.85), (0.6, 0.45), (0.45, 0.3)], look(p, n, (0, 0, 1)), 16, SECONDARY,
                  wear=[0, 0.7, 1, 1, 0], cap=(False, True))  # fmt: skip
    for k in range(12):  # sinew from the lips to the cage: the core hangs in it as in a web
        t = math.radians(30 * k + 15)
        if min(abs((math.degrees(t) - x + 180) % 360 - 180) for x in (90, 210, 330)) < 20:
            continue
        a = at(math.cos(t) * 11.4, math.sin(t) * 11.4, 0.6)
        b = CORE + vec(math.cos(t + 0.10) * 9.4, math.sin(t + 0.10) * 9.4, -5.4)
        cord(hull, [a, a * 0.55 + b * 0.45 - ray(t) * 0.9, b], 0.42 + 0.12 * math.sin(k * 2.1), SINEW, waist=0.35, frost=0.12)
    # A tongue that parts before the core and passes under it on both sides
    for s in (1, -1):
        path = [at(s * 1.2, -7.6, -5), at(s * 2.0, -10.6, 0.5), vec(s * 6.2, -12.6, 17), vec(s * 10.6, -13.4, 25), vec(s * 8.4, -14.6, 34),
              vec(s * 5.4, -12.4, 40), vec(s * 6.4, -9.8, 43)]  # fmt: skip
        tongue = Sweep([(p, w, h) for p, w, h in zip(path, (1.9, 1.7, 1.0, 0.72, 0.55, 0.36, 0.06), (1.3, 1.2, 0.8, 0.62, 0.5, 0.34, 0.06))],
              keel=0.95)  # fmt: skip
        shells(hull, tongue, list(np.linspace(0, 1, 10)), count=12, flare=0.10, rng=rng, code=SINEW, lip=0.2)


def cylinder(geo, a, b, thick):
    """Hydraulic ram between two points: barrel with bands, gland, bright rod, eyes at both ends."""
    a, b = vec(*a), vec(*b)
    d = unit(b - a)
    long, r = float(np.linalg.norm(b - a)), thick
    section = [(0, r * 0.7), (r * 0.6, r * 1.2), (r * 1.0, r * 1.25), (r * 1.2, r), (long * 0.30, r), (long * 0.31, r * 1.14),
          (long * 0.34, r * 1.14), (long * 0.35, r), (long * 0.52, r), (long * 0.53, r * 1.22),
               (long * 0.57, r * 1.22), (long * 0.585, r * 0.95), (long * 0.60, r * 0.58), (long * 0.96, r * 0.58)]  # fmt: skip
    codes = [SECONDARY] * 11 + [BARE, BARE]
    m = look(a, d, (0, 1, 0) if abs(d[1]) < 0.9 else (0, 0, 1))
    lathe(geo, section, m, 14, codes=codes, wear=[0, 1, 1, 0, 0, 1, 1, 0, 0, 1, 1, 0.5, 0, 0], cap=(True, True), tone=0.55)
    for p in (a, b):
        lathe(geo, [(-r * 0.75, r * 0.9), (-r * 0.6, r * 1.15), (r * 0.6, r * 1.15), (r * 0.75, r * 0.9)], matrix(p, m[:3, 1], m[:3, 2], m[:3, 0]),
              14, SECONDARY, wear=[1, 0.7, 0.7, 1], cap=(True, True), tone=0.4)  # fmt: skip


def upper_jaw(geo, rng):
    """The ram: two armoured beams that meet in a prow of ice."""
    for s in (1, -1):
        beam = Sweep([((s * 10.5, 11.5, -3), 5.4, 5.0), ((s * 10.4, 13.6, 7), 5.8, 5.4), ((s * 9.2, 13.6, 18), 5.4, 5.2),
              ((s * 7.6, 12.4, 29), 4.8, 4.8), ((s * 5.6, 10.2, 38), 4.0, 4.2),
                      ((s * 3.4, 7.6, 44), 2.2, 2.6)], keel=0.86)  # fmt: skip
        core(geo, beam, 18, 14, 0.93, code=MACHINERY)
        shells(geo, beam, [0.80, 1.0], count=20, flare=0.0, rng=rng, code=SECONDARY)

        def lean(a0, a1, high=0.8):
            return lambda a, _b: high * np.clip((a0 - a) / (a0 - a1), 0, 1)

        for i, (a0, a1, b0, b1, code) in enumerate((
            (0.98, 0.74, 0.02, 0.24, PRIMARY), (0.76, 0.50, 0.01, 0.26, SECONDARY), (0.52, 0.26, 0.0, 0.27, PRIMARY),
            (0.28, 0.03, 0.01, 0.27, SECONDARY),
            (0.95, 0.66, -0.19, 0.0, SECONDARY), (0.68, 0.38, -0.20, -0.01, PRIMARY), (0.40, 0.08, -0.19, -0.01, SECONDARY),
            (0.90, 0.60, 0.29, 0.46, SECONDARY), (0.62, 0.30, 0.30, 0.47, SECONDARY), (0.32, 0.06, 0.30, 0.47, SECONDARY),
        )):  # fmt: skip
            cut = (a0 - a1) * 0.16
            middle = (b0 + b1) / 2
            outline = [(a0, b0 + 0.03), (a0, b1 - 0.03), (a0 - cut, b1), (a1 + cut * 1.6, b1), (a1, middle + 0.03), (a1, middle - 0.03),
                  (a1 + cut * 1.6, b0), (a0 - cut, b0)]  # fmt: skip
            mail(geo, beam, [(a, mirrored(b, s)) for a, b in outline], 1.05, code, tone=float(rng.uniform(0.3, 0.8)),
                  crust=0.5 if code == PRIMARY or i == 6 else 0, lift=lean(a0, a1), deep=0.9)  # fmt: skip
            if i in (1, 2, 5):  # a second layer, set back from the edge
                wide = b1 - b0
                inner = [(a0 - cut * 1.5, b0 + wide * 0.30), (a0 - cut * 1.5, b1 - wide * 0.24), (a1 + cut * 2.6, b1 - wide * 0.22),
                      (a1 + cut * 1.9, middle), (a1 + cut * 2.4, b0 + wide * 0.26)]  # fmt: skip
                mail(geo, beam, [(a, mirrored(b, s)) for a, b in inner], 0.5, code, tone=float(rng.uniform(0.3, 0.7)), bite=0.14, lip=0.24, deep=0.4,
                      step=0.9,
                     lift=lambda a, b, f=lean(a0, a1): 1.35 + f(a, b))  # fmt: skip
        for a, v, w, long in ((0.14, 0.10, 2.8, 3.4), (0.10, 0.19, 2.2, 2.6), (0.22, -0.09, 2.4, 3.6), (0.84, 0.13, 1.6, 2.2)):
            finekit.dress(geo, beam, a, mirrored(v, s), w, long, 0.5, lift=1.55)
        seam_light(geo, beam, [(a, mirrored(0.283, s)) for a in np.linspace(0.1, 0.9, 9)], 0.8, 0.6, lift=0.35)
        gum_line(geo, beam, np.linspace(0.18, 0.96, 26), mirrored(-0.235, s), 0.95)
        # Fangs, the longest in front
        for k, a in enumerate(np.linspace(0.30, 0.93, 7)):
            p = beam.points(np.array([a]), np.array([mirrored(-0.23, s)]))[0]
            long = (4.5, 6, 5, 8, 6.5, 12, 8)[k]
            tooth(geo, p + (0, 0.2, 0), p + (-s * long * 0.08, -long, long * 0.10), 0.55 + long * 0.07, rng, (0, 0, -0.12))
            if k < 6:  # a second row behind them
                q = beam.points(np.array([a + 0.05]), np.array([mirrored(-0.33, s)]))[0]
                fang(geo, q + (0, 0.2, 0), q + (-s * 0.4, -long * 0.42, -0.5), 0.34 + long * 0.03, vec(0, 0, -0.1))
        for a in (0.12, 0.36, 0.60):
            p = beam.points(np.array([a]), np.array([mirrored(0.10, s)]))[0]
            d = unit(p - beam.centre(a)[0])
            fin(geo, p - d * 0.6, p + d * 7.5 + (0, 0, -9), 6, 1.2, rng, metal=0.3)
        rime(geo, beam, [(0.44, mirrored(0.20, s)), (0.70, mirrored(0.06, s))], rng, 1.2, 1.4)
        # Shackle that ties the beam to the brow
        cylinder(geo, (s * 14.6, 9.4, -4.0), (s * 14.4, 9.2, 7.0), 0.7)
    palate(geo)
    prow(geo, rng)


def gum_line(geo, surface, along, around, size):
    """Ridge of flesh in which a row of teeth stands: it swells between them."""
    count = len(along)
    p, n = surface.at(np.asarray(along), np.full(count, around))
    side = unit(np.cross(n, unit(np.gradient(p, axis=0))))
    swell = size * (0.8 + 0.4 * finekit.ripple(count, 6)) * np.sin(np.linspace(0.12, math.pi - 0.12, count)) ** 0.4
    turn = np.linspace(0, 2 * math.pi, 10, endpoint=False)
    isle = Geo.new_isle()
    rings = [geo.verts(q + r * (np.cos(turn)[:, None] * u * 1.35 + np.sin(turn)[:, None] * w * 0.72)) for q, u, w, r in zip(p, side, n, swell)]
    for a, b in zip(rings, rings[1:]):
        geo.strip(a, b, SINEW, isle, 0.5)
    geo.face(rings[0], SINEW, isle)
    geo.face(rings[-1], SINEW, isle)


def palate(geo):
    """Roof of the mouth: struts between the beams, a ridged vault under them, cables above."""
    for z, w, y in ((2, 9, 13), (11, 8.6, 14.6), (20, 7.4, 14), (28, 6.2, 12.8)):
        m = matrix(vec(0, y, z), vec(1, 0, 0), vec(0, 1, 0), vec(0, 0, 1)) @ rotate("y", 90)
        section = [(-w, 1.45), (-w * 0.62, 1.45), (-w * 0.60, 1.75), (-w * 0.5, 1.75), (-w * 0.48, 1.2), (-w * 0.12, 1.2), (-w * 0.10, 1.9),
              (w * 0.10, 1.9), (w * 0.12, 1.2), (w * 0.48, 1.2), (w * 0.5, 1.75),
                   (w * 0.60, 1.75), (w * 0.62, 1.45), (w, 1.45)]  # fmt: skip
        lathe(geo, section, m, 16, codes=[BARE, SECONDARY, SECONDARY, SECONDARY, BARE, SECONDARY, SECONDARY, SECONDARY, BARE, SECONDARY, SECONDARY,
              SECONDARY, BARE],
              wear=[0, 0, 1, 1, 0, 0, 1, 1, 0, 0, 1, 1, 0, 0], cap=(False, False))  # fmt: skip
    for x, y, r in ((-1.6, 12.4, 0.62), (1.5, 12.7, 0.55), (0, 13.8, 0.7), (-2.9, 13.4, 0.4), (3.0, 13.1, 0.42)):
        path = [(x, y - 1.5, -2), (x, y + 1.6, 8), (x * 0.9, y + 1.4, 20), (x * 0.7, y - 0.6, 31), (x * 0.4, y - 3.5, 39)]
        pipe(geo, path, r, 9, (MACHINERY, SINEW, RUBBER, BARE)[int(abs(x) * 10) % 4], smooth=2)
    # The vault: ridges of flesh across, a seam down the middle
    lines, wide = np.linspace(3, 36, 67), np.linspace(-1, 1, 17)
    isle, rows = Geo.new_isle(), []
    for i, z in enumerate(lines):
        half = 7.6 - 0.10 * max(z - 12, 0)
        ridge = 0.42 * (0.5 + 0.5 * math.cos(2 * math.pi * i / 6)) * (1 - np.abs(wide) ** 3) - 0.35 * np.exp(-((wide / 0.07) ** 2))
        bow = z - 2.0 * (1 - np.abs(wide)) - 1.2
        y = 13.0 - 0.055 * max(z - 16, 0) ** 1.35 - 2.4 * np.abs(wide) ** 2.4 - ridge
        rows.append(geo.verts(np.stack([wide * half, y, bow], -1)))
    back = [geo.verts([geo.v[k] + (0, 0.7, 0) for k in row]) for row in (rows[0], rows[-1])]
    for a, b in zip(rows, rows[1:]):
        geo.strip(a, b, SINEW, isle, 0.55, closed=False)
    top = [back[0], *([geo.verts([geo.v[k] + (0, 0.7, 0) for k in row]) for row in rows[6:-1:6]]), back[1]]
    for a, b in zip(top, top[1:]):
        geo.strip(a, b, MACHINERY, isle, 0.4, closed=False)
    ends = [[row[0] for row in rows], [row[-1] for row in rows]]
    geo.face([*rows[0], *back[0][::-1]], SINEW, isle)
    geo.face([*rows[-1], *back[1][::-1]], SINEW, isle)
    for side, k in zip(ends, (0, -1)):
        geo.face([*side, *[row[k] for row in top][::-1]], SINEW, isle)
    for z in (9, 17, 25):  # what drips from it froze on the way down
        for x in (-3.6, 0.8, 4.2):
            icicle(geo, (x, 12.2 - 0.05 * z, z + x * 0.4), (0, -1, 0.04), 1.6 + 0.5 * math.sin(z + x), 0.30, finekit.DICE)


def prow(geo, rng):
    """The snout: steel over the ends of the beams, two breathing slits, and a ram of ice."""
    nose = Sweep([((0, 12.4, 29.5), 4.6, 2.9), ((0, 11.2, 36), 5.2, 3.6), ((0, 9.2, 41.5), 4.4, 3.5), ((0, 7.4, 45.5), 2.6, 2.4),
          ((0, 6.2, 48), 0.9, 1.0)], keel=0.95)  # fmt: skip
    core(geo, nose, 20, 12, 0.92, code=MACHINERY)
    shells(geo, nose, [0.70, 1.0], count=20, flare=0.0, rng=rng, code=SECONDARY)
    outline = [(0.94, 0.16), (0.97, 0.25), (0.94, 0.34), (0.55, 0.385), (0.16, 0.36), (0.10, 0.25), (0.16, 0.14), (0.55, 0.115)]
    mail(geo, nose, outline, 1.0, PRIMARY, tone=0.7, crust=0.45, lift=lambda a, _b: 0.7 * np.clip(1 - a, 0, 1), deep=0.8)
    mail(geo, nose, [(0.86, 0.22), (0.86, 0.28), (0.5, 0.31), (0.28, 0.29), (0.28, 0.21), (0.5, 0.19)], 0.5, SECONDARY, tone=0.5, bite=0.12, lip=0.2,
          deep=0.4, step=0.8, lift=lambda a, _b: 1.25 + 0.7 * np.clip(1 - a, 0, 1))  # fmt: skip
    for s in (1, -1):
        for a0, a1, b0, b1, code in ((0.96, 0.52, -0.05, 0.10, SECONDARY), (0.60, 0.12, -0.06, 0.09, PRIMARY), (0.93, 0.50, -0.20, -0.07, SECONDARY)):
            outline = [(a0, b0 + 0.03), (a0, b1 - 0.03), (a0 - 0.08, b1), (a1 + 0.12, b1), (a1, (b0 + b1) / 2), (a1 + 0.12, b0), (a0 - 0.08, b0)]
            mail(geo, nose, [(a, mirrored(b, s)) for a, b in outline], 0.8, code, tone=float(rng.uniform(0.3, 0.8)), crust=0.4,
                  lift=lambda a, _b, a0=a0: 0.5 * np.clip(a0 - a, 0, 1), deep=0.8)  # fmt: skip
        for a0, a1, b0, b1 in ((0.93, 0.55, -0.245, -0.205), (0.62, 0.22, -0.245, -0.075)):  # chin of the snout
            outline = [(a0, b0), (a0, b1 - 0.01), (a0 - 0.10, b1), (a1 + 0.10, b1), (a1, b1 - 0.03), (a1, b0)]
            mail(geo, nose, [(a, mirrored(b, s)) for a, b in outline], 0.7, SECONDARY, tone=float(rng.uniform(0.3, 0.6)), deep=0.6, bite=0.14)
        seam_light(geo, nose, [(a, mirrored(0.108 + 0.014 * math.sin(a * 9), s)) for a in np.linspace(0.62, 0.86, 7)], 0.55, 0.8, lift=0.6)
        sail(geo, (s * 2.0, 6.0, 42.0), (s * 3.4, 1.2, 47.5), 3.4, 1.3, rng, sweep=(0, -0.9, -0.6), levels=4)
        sail(geo, (s * 3.2, 9.6, 38.0), (s * 6.6, 11.6, 31.5), 3.6, 0.9, rng, sweep=(0, 0.3, -1), levels=3)
        finekit.dress(geo, nose, 0.30, mirrored(0.02, s), 1.6, 2.0, 0.4, lift=1.3)
    block(geo, move(0, 7.0, 43.2) @ rotate("x", 28), (2.6, 2.6, 3.4), finekit.DICE, 9, 26, 0.10, glow=0.85, deep=0.3, dark=0.3, low=vec(0, 0.5, -1))
    druse(geo, nose.frame(0.62, 0.25, 1.9), 1.5, rng)
    sail(geo, (0, 11, 38), (0, 16.5, 27), 7, 1.6, rng, sweep=(0, 0.2, -1))
    sail(geo, (0, 7, 42), (0, 1.5, 51), 5.5, 2.2, rng, sweep=(0, -1, -0.5), levels=4)


def lower_jaw(geo, s, rng):
    """One half of the lower jaw. It folds out to the side about its hinge."""
    jaw = Sweep([((s * 15.8, -7, 0), 3.4, 4.6), ((s * 18.8, -9.6, 8), 4.0, 5.4), ((s * 19.4, -12.2, 18), 3.9, 5.2),
          ((s * 16.0, -14.2, 28), 3.3, 4.6), ((s * 9.6, -14.6, 37), 2.6, 3.8),
                 ((s * 3.4, -12.6, 42.5), 0.9, 1.6)], keel=0.9)  # fmt: skip
    core(geo, jaw, 18, 16, 0.92, code=MACHINERY)

    def out(b):  # b = 0 looks away from the mouth on both sides
        return b if s > 0 else 0.5 - b

    for i, (a0, a1, b0, b1, code) in enumerate((
        (0.97, 0.74, -0.18, 0.17, PRIMARY), (0.77, 0.52, -0.20, 0.18, SECONDARY), (0.55, 0.30, -0.21, 0.19, PRIMARY),
        (0.33, 0.06, -0.20, 0.18, SECONDARY),
        (0.90, 0.62, 0.56, 0.77, SECONDARY), (0.64, 0.34, 0.56, 0.76, SECONDARY), (0.36, 0.10, 0.56, 0.76, SECONDARY),
    )):  # fmt: skip
        cut = (a0 - a1) * 0.16
        middle = (b0 + b1) / 2
        outline = [(a0, b0 + 0.04), (a0, b1 - 0.04), (a0 - cut, b1), (a1 + cut * 1.8, b1), (a1, middle + 0.05), (a1, middle - 0.05),
              (a1 + cut * 1.8, b0), (a0 - cut, b0)]  # fmt: skip

        def lean(a, _b, a0=a0, a1=a1):
            return 0.8 * np.clip((a0 - a) / (a0 - a1), 0, 1)

        mail(geo, jaw, [(a, out(b)) for a, b in outline], 0.95, code, tone=float(rng.uniform(0.3, 0.8)), crust=0.5 if i < 4 else 0.3, lift=lean,
              deep=0.7)  # fmt: skip
        if i < 4:  # a second layer along the lower edge of each cheek
            wide = b1 - b0
            for low, high in ((0.13, 0.36), (0.60, 0.88)) if i in (1, 3) else ((0.12, 0.34),):
                inner = [(a0 - cut * 1.2, b0 + wide * low + 0.03), (a0 - cut * 2.2, b0 + wide * high), (a1 + cut * 3.4, b0 + wide * high),
                      (a1 + cut * 2.0, b0 + wide * (low + high) / 2), (a1 + cut * 2.6, b0 + wide * low)]  # fmt: skip
                mail(geo, jaw, [(a, out(b)) for a, b in inner], 0.46, code, tone=float(rng.uniform(0.3, 0.7)), bite=0.14, lip=0.22, deep=0.4,
                      step=0.9,
                     lift=lambda a, b, f=lean: 1.2 + f(a, b))  # fmt: skip
    seam_light(geo, jaw, [(a, out(0.375)) for a in np.linspace(0.12, 0.9, 10)], 0.7, 0.6, lift=0.2)
    # Inside, which the camera passes: gums, ribs of steel, ducts, small plates
    gum_line(geo, jaw, np.linspace(0.18, 0.97, 28), out(0.28), 0.85)
    for k, a in enumerate(np.linspace(0.16, 0.90, 13)):
        path = [jaw.points(np.array([a + 0.006 * math.sin(b * 20)]), np.array([out(b)]), 0.99)[0] for b in (0.345, 0.42, 0.50, 0.575)]
        rib(geo, [*path], 0.42, 0.55, rng, breaks=2, count=9, up=(0, 0, 1), code=SHELL if k % 3 else SECONDARY, flare=0.06, tip=1.2)
    for v, r, code in ((0.445, 0.34, RUBBER), (0.475, 0.22, BARE), (0.525, 0.30, SINEW)):
        pipe(geo, [jaw.points(np.array([a]), np.array([out(v + 0.006 * math.sin(a * 21 + v * 50))]), 1.02)[0] for a in np.linspace(0.08, 0.93, 16)],
              r, 8, code, smooth=1)  # fmt: skip
    for a in (0.24, 0.44, 0.66):
        finekit.dress(geo, jaw, a, out(0.49), 1.7, 2.0, 0.4, lift=0.45, kinds=("hatch", "ribs", "vent"))
    for k, a in enumerate(np.linspace(0.30, 0.95, 7)):
        p = jaw.points(np.array([a]), np.array([out(0.28)]))[0]
        long = (4, 5.5, 5, 7, 5.5, 9, 6)[k]
        tooth(geo, p - (0, 0.2, 0), p + (-s * long * 0.25, long, long * 0.05), 0.5 + long * 0.07, rng)
        if k < 6:
            q = jaw.points(np.array([a + 0.046]), np.array([out(0.335)]))[0]
            fang(geo, q, q + (-s * 0.9, long * 0.36, -0.4), 0.30 + long * 0.03, vec(0, 0, -0.1))
    for a, long in ((0.30, 8), (0.52, 10), (0.74, 7)):
        p = jaw.points(np.array([a]), np.array([out(-0.10)]))[0]
        fin(geo, p, p + (s * long * 0.55, -long * 0.6, -long), 6, 1.2, rng, metal=0.3)
    for a in np.linspace(0.2, 0.9, 9):  # icicles under the chin
        p = jaw.points(np.array([a]), np.array([out(-0.215)]), 1.12)[0]
        icicle(geo, p, (0, -1, -0.1), float(finekit.DICE.uniform(1.2, 3.6)), 0.34, finekit.DICE)
    druse(geo, jaw.frame(0.955, out(0.02), 1.3), 1.0, rng)
    chin(geo, s, rng)
    # Hinge drum and the rams that shut the jaw
    drum = look((s * 15.8, -7, 0), (1, 0, 0))
    lathe(geo, [(-2.7, 3.3), (-2.6, 3.9), (-2.2, 4.3), (-0.9, 4.3), (-0.8, 4.0), (0.8, 4.0), (0.9, 4.3), (2.2, 4.3), (2.6, 3.9), (2.7, 3.3)], drum,
          28, codes=[SECONDARY] * 4 + [MACHINERY] + [SECONDARY] * 4,
          wear=[0, 1, 1, 1, 0, 0, 1, 1, 1, 0])  # fmt: skip
    cylinder(geo, (s * 17.0, -2.4, -1), jaw.points(np.array([0.36]), np.array([0.2]))[0], 1.3)
    cylinder(geo, (s * 14.2, -3.6, 0.5), jaw.points(np.array([0.30]), np.array([out(0.42)]), 1.05)[0], 0.8)


def chin(geo, s, rng):
    """End of a jaw: a cap of steel that locks into the other one, with a beak of ice."""
    tip = Sweep([((s * 6.4, -13.8, 39.6), 2.0, 2.8), ((s * 4.4, -13.1, 41.6), 1.9, 2.5), ((s * 2.7, -12.3, 43.2), 1.4, 1.8),
          ((s * 1.5, -11.7, 44.2), 0.5, 0.7)], keel=0.95)  # fmt: skip
    core(geo, tip, 18, 10, 0.96, code=MACHINERY)
    for a0, a1, b0, b1, code in ((0.02, 0.98, 0.02, 0.24, SECONDARY), (0.02, 0.98, -0.24, 0.0, PRIMARY), (0.05, 0.95, 0.27, 0.49, SECONDARY),
          (0.05, 0.95, 0.52, 0.73, SECONDARY)):
        outline = [(a0, b0), (a0, b1), (a1 - 0.25, b1), (a1, (b0 + b1) / 2 + 0.02), (a1, (b0 + b1) / 2 - 0.02), (a1 - 0.25, b0)]
        mail(geo, tip, [(a, mirrored(b, s)) for a, b in outline], 0.42, code, tone=float(rng.uniform(0.3, 0.7)), deep=0.4, bite=0.12, step=0.9,
              crust=0.22)  # fmt: skip
    for x, y, z, r in ((0.6, -8.4, 46.4, 0.42), (2.0, -9.2, 45.8, 0.36), (1.0, -14.6, 45.9, 0.34)):
        root = vec(s * (x + 1.6), -12.4 + (0.6 if y > -12 else -0.9), 42.6)
        fang(geo, root, vec(s * x, y, z - 1.6), r * 1.25, vec(0, 0, -0.08), gum=False)


def heart(geo, rng):
    """The core: plasma in a cage of rings, with frost on the metal. Sinew has grown around it."""
    m = look(CORE, (0, 0, 1))
    lathe(geo, [(-8.6 * math.cos(t), 8.6 * math.sin(t)) for t in np.linspace(0.03, math.pi - 0.03, 19)], m, 32, HEART, emit=[1] * 19,
          cap=(False, False))  # fmt: skip
    for k in range(22):  # tendrils that feel their way over it from behind
        turn, sway, start = 2 * math.pi * (k + rng.uniform(-0.3, 0.3)) / 22, rng.uniform(0.15, 0.45), rng.uniform(0, 6)
        stop = rng.uniform(0.0, 0.9) if k % 2 else rng.uniform(-0.3, 0.4)
        path = []
        for x in np.linspace(-1.2, stop, 9):
            t = turn + sway * math.sin(x * 2.6 + start)
            path.append(CORE + vec(math.cos(t) * math.cos(x), math.sin(t) * math.cos(x), math.sin(x)) * 8.7)
        size = np.linspace(1, 0.06, 9) ** 0.9 * (0.62 if k % 2 else 0.4)
        core(geo, Sweep([(p, w, w) for p, w in zip(path, size)], up=(0.1, 0.2, 1), keel=1.0), 9, 18, 1.0)
    for turn, r, w in ((0, 10.2, 1.0), (60, 10.6, 0.72), (120, 10.6, 0.72)):
        ring = m @ rotate("z", turn) @ rotate("x", 90 if turn else 0)
        section = [(-w, r - 0.5), (-w, r + 0.05), (-w * 0.72, r + 0.42), (-w * 0.42, r + 0.46), (-w * 0.32, r + 0.22), (w * 0.32, r + 0.22),
              (w * 0.42, r + 0.46), (w * 0.72, r + 0.42), (w, r + 0.05), (w, r - 0.5),
                   (w * 0.6, r - 0.85), (-w * 0.6, r - 0.85), (-w, r - 0.5)]  # fmt: skip
        lathe(geo, section, ring, 48, codes=[SECONDARY, SECONDARY, SECONDARY, SECONDARY, MACHINERY, SECONDARY, SECONDARY, SECONDARY, SECONDARY,
              SINEW, SINEW, SINEW], wear=[0, 0.7, 1, 1, 0, 0, 1, 1, 0.7, 0, 0, 0, 0],
              cap=(False, False), tone=0.5)  # fmt: skip
        for k in range(18):  # clamps along the ring
            t = 2 * math.pi * (k + 0.5) / 18
            out = ring[:3, 0] * math.cos(t) + ring[:3, 1] * math.sin(t)
            box(geo, (w * 1.5, 0.42, 0.62), look(CORE + out * (r + 0.40), np.cross(ring[:3, 2], out), out), 0.08, BARE if k % 3 else SECONDARY,
                  tone=0.5)  # fmt: skip
    for k in range(12):
        t = 2 * math.pi * k / 12
        out = vec(math.cos(t), math.sin(t), 0)
        lathe(geo, [(-0.9, 1.0), (0.2, 1.0), (0.42, 0.85), (0.42, 0.55), (0.62, 0.5), (0.7, 0.3)], look(CORE + out * 10.8, out, (0, 0, 1)), 12,
              codes=[SECONDARY, SECONDARY, SECONDARY, BARE, BARE],
              wear=[0, 0.7, 1, 0.5, 1, 1], cap=(False, True))  # fmt: skip
    for k in range(8):  # fingers that cup it from behind
        t = 2 * math.pi * (k + 0.5) / 8
        out = vec(math.cos(t), math.sin(t), 0)
        path = [CORE + out * 3.0 + (0, 0, -9.6), CORE + out * 7.0 + (0, 0, -7.0), CORE + out * 9.2 + (0, 0, -2.6), CORE + out * 9.1 + (0, 0, 1.6)]
        rib(geo, path, 0.62, 0.42, rng, breaks=4, count=9, up=out, code=SHELL, flare=0.10)
    for k in range(5):
        t = rng.uniform(0, 2 * math.pi)
        d = unit(vec(math.cos(t), math.sin(t), rng.uniform(-0.6, 0.6)))
        druse(geo, matrix(CORE + d * 10.7, unit(np.cross(d, (0, 0, 1))), d, unit(np.cross(unit(np.cross(d, (0, 0, 1))), d))), 0.62, rng, 0.9)


# --- the tail -------------------------------------------------------------------------------

END = Vessel([(-7, 11.8, 11.8, 0), (-12, 11.0, 11.3, 0), (-20, 9.0, 10.2, 0), (-29, 6.2, 8.4, 0), (-38, 3.8, 6.4, 0), (-46, 1.6, 3.6, 0)], square=2.0)


def tail():
    model = Model("boss_leviathan_tail", fine=0.12)
    hull = model.part("hull")
    rng = np.random.default_rng(17)
    ball_joint(model)
    isle = Geo.new_isle()
    rings = [hull.verts(END.ring(z, 28, 0.92)) for z in (-7, -10, -15, -22, -30, -38, -46)]
    for p, q in zip(rings, rings[1:]):
        hull.strip(p, q, MACHINERY, isle, 0.4)
    hull.face(rings[0], MACHINERY, isle)
    hull.face(rings[-1], MACHINERY, isle)
    for z in (-9.6, -11.8):
        lathe(hull, [(z + 0.6, 10.2), (z + 0.5, 11.2), (z - 0.5, 11.2), (z - 0.6, 10.2)], None, 36, SECONDARY, wear=[0, 1, 1, 0], cap=(False, False),
              tone=0.6)  # fmt: skip
    pistons(hull, 9, -7.5, 12.7, -17, 10.6, 0.6, 10)
    armour(hull, END, [-13.5, -19, -24.5, -30, -35.5, -41.5], 12, rng)
    for s in (1, -1):
        seam_light(hull, END, [(z, mirrored(0.0, s)) for z in np.linspace(-15, -42, 9)], 0.7, 0.6, lift=1.7)
        d = vec(math.cos(0.35) * s, math.sin(0.35), 0)
        fin(hull, d * 9.0 + (0, 0, -21), d * 18 + (0, 0, -36), 9, 1.3, rng)
        fin(hull, d * 6.5 * (1, -1, 1) + (0, 0, -28), d * 13 * (1, -1, 1) + (0, 0, -41), 7, 1.1, rng)
        for z, scale in ((-18.4, 1.17), (-26.6, 1.20), (-34.6, 1.26)):  # ribs, closer together towards the end
            path = [END.points(z - 2.4 * t, mirrored(b, s), scale - 0.05 * abs(t - 0.5))[0] for t,
                  b in zip(np.linspace(0, 1, 7), (0.215, 0.15, 0.08, 0.0, -0.08, -0.15, -0.20))]  # fmt: skip
            rib(hull, path, 0.85, 0.7, rng, breaks=4, count=9, up=(0, 0, 1), code=SHELL, flare=0.14, tip=0.8)
        # Tendons that swing the fluke, along the sides of the last links
        for y in (1, -1):
            path = [END.points(np.array([z]), np.array([mirrored(0.10 * y, s)]))[0] * (1.2, 1.16, 1) for z in (-22, -30)] + [vec(s * 2.6, y * 7.5,
                  -38), vec(s * 1.4, y * 12.0, -45)]  # fmt: skip
            cord(hull, path, 0.72, SINEW, waist=0.6, frost=0.12)
    # The body runs out in a rattle: rings that sit loosely in each other
    for z, r in ((-40.0, 3.7), (-43.2, 3.1), (-46.2, 2.5), (-49.0, 1.9), (-51.5, 1.3)):
        lathe(hull, [(z + 1.6, r * 0.5), (z + 0.8, r * 0.92), (z, r * 1.08), (z - 1.3, r * 1.12), (z - 2.0, r * 1.0), (z - 2.3, r * 0.78),
              (z - 2.0, r * 0.5)], None, 24, codes=[SHELL, SHELL, SHELL, SHELL, SINEW, SINEW],
              squash=(0.62, 1.12), tone=float(rng.uniform(0.35, 0.75)))  # fmt: skip
    fang(hull, vec(0, 0, -53.0), vec(0, 0.6, -58.5), 0.75, gum=False)
    # Two lobes of a fluke that stands upright, on arms of steel
    for y, tip, chord in ((1, (0, 24, -62), 17), (-1, (0, -20, -58), 15)):
        root, tip = vec(0, y * 4, -35), vec(*tip)
        path = [root + (0, 0, 9), root + (0, y * 5, 1), root * 0.45 + tip * 0.55 + (0, y * 1.5, 4), root * 0.12 + tip * 0.88 + (0, 0, 3.5)]
        arm = rib(hull, path, 1.6, 2.6, rng, breaks=7, count=12, up=(0, 0, 1), code=SHELL, flare=0.12)
        sail(hull, root + (0, 0, -3), tip, chord, 2.0, rng, levels=6, jag=0.2)
        for s in (1, -1):  # plates that clasp the ice, bolted through it
            face = Sweep([(root + (0, y * 2.0, -1), 1.55, 5.4), (root * 0.75 + tip * 0.25 + (0, y * 0.6, -1), 1.25, 5.2),
                  (root * 0.5 + tip * 0.5 + (0, 0, -0.5), 0.9, 3.4)], up=(0, 0, 1), keel=1.1)  # fmt: skip
            side = 0.0 if s * y > 0 else 0.5
            for a0, a1, b0, b1, code in ((0.0, 0.56, -0.20, 0.17, SECONDARY), (0.48, 0.98, -0.17, 0.10, PRIMARY)):
                outline = [(a0, side + b0), (a0, side + b1), (a1 - 0.12, side + b1), (a1, side + (b0 + b1) / 2), (a1 - 0.12, side + b0)]
                mail(hull, face, outline, 0.6, code, tone=float(rng.uniform(0.3, 0.7)), deep=0.6, step=1.6, crust=0.4, bite=0.2)
        for k in (0.25, 0.45, 0.65):
            p = root * (1 - k) + tip * k
            sail(hull, p + (0, 0, 2), p + (0, y * 3.0, -17 + 8 * k), 6, 1.2, rng, sweep=(0, y, 0.2), levels=3)
        for a in (0.3, 0.55, 0.78):
            p, n = (q[0] for q in arm.at(a, 0.25))
            druse(hull, matrix(p + n * 0.2, unit(np.cross(n, (1, 0, 0))), n, vec(1, 0, 0)), 0.8, rng)
    fin(hull, (0, 10.6, -18), (0, 24, -34), 12, 1.8, rng)
    fin(hull, (0, -9.6, -21), (0, -19, -35), 10, 1.5, rng)
    model.point("smoke_hull", (0, 10, -20), (0, 1, 0))
    model.finish(ao_distance=7, ao_samples=64, spill=0.8)


MODELS = {"boss_leviathan": head, "boss_leviathan_body": link, "boss_leviathan_tail": tail}
wanted = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else list(MODELS)
for name in wanted:
    MODELS[name]()
