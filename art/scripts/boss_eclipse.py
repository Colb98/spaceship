"""Builds Eclipse, the last boss: a sun with a black disc in front of it.

    /Applications/Blender.app/Contents/MacOS/Blender --background --python art/scripts/boss_eclipse.py

From the front there is nothing but the disc, with rays of gold around its rim and six buds on
slender arms. From the side one sees what it hides: a barrel of six shells, black outside and gilded
inside, around a white heart in a lantern of golden ribs; behind it the stern, drawn out like the
handle of a mirror. It ends in a ring of fire around a black cone: a small eclipse of its own.

Volumes: src/gameplay/enemies/Eclipse.ts. Nearly everything is a sector of 60 degrees, drawn six
times. Windows are strips, not lamps, so that all of her goes dark when the main gun drinks.
Parts that code moves are listed in docs/models.md. boss_eclipse_hulk.py builds her wreck from the
same functions.
"""

import math
import os
import sys

import numpy as np

sys.dont_write_bytecode = True
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from citadelkit import Face, armour, hoop, lamps, lump, rect, slit, tone, window  # noqa: E402
from crownkit import (  # noqa: E402
    BLACK, DEGREE, GOLD, LEAF, Round, ball, bar, curve, flame, loft, ray, ringed, six, spin, studs, sun, trim, turned, windows,
)  # fmt: skip
from shipkit import MACHINERY, plate, ENGINE, HEART, HOT, RUBBER, STRIP, UPRIGHT, Geo, Model, lathe, look, matrix, move, rotate, unit, vec  # noqa: E402

UP, FRONT = vec(0, 1, 0), vec(0, 0, 1)
HEART_AT = vec(0, 0, -58)
RIM = 158.0

# --- surfaces, as (z, radius) profiles --------------------------------------------------------

FACE = Round([(85.6, 38), (85.2, 60), (84.4, 90), (83.2, 122), (81.6, 150)], DEGREE, (1, 0))
BACK = Round([(56.0, 151), (52.5, 128), (47.0, 104), (40.0, 82), (31.0, 62), (22.0, 50)], DEGREE, (-1, 0.2))
SHELL = Round([(49, 122), (32, 131), (4, 139), (-30, 144), (-68, 144), (-104, 138), (-134, 127), (-157, 114), (-173, 102)], 140, (0, 1))
STERN = Round([(-159, 95), (-168, 101), (-190, 101), (-212, 95), (-231, 80), (-246, 60), (-257, 42)], 95, (0, 1))
DISH = Round([(-161, 92), (-167, 72), (-171, 50), (-173, 26)], DEGREE, (1, -0.2))


# --- the disc ---------------------------------------------------------------------------------

LINES = ((0.0, 0), (-30.0, 1), (30.0, 1), (-15.0, 2), (15.0, 2), *((a, 3) for a in (-22.5, -7.5, 7.5, 22.5)))  # angle, rank
RADII = (38.0, 62.0, 90.0, 122.0, 150.0)  # rings of plates; a line of rank n begins at RADII[n]


def face_sector(geo, rng, gone=lambda _r, _b: False, gap=0.85):
    """The black face: plates like polished stone. The slots between them carry light when she drinks."""
    a_of = lambda r: FACE.length * (r - RADII[0]) / (RADII[-1] - RADII[0])  # noqa: E731  # nearly flat: metres of radius
    bed = Round([(z - 1.6, r) for z, r in FACE.profile], DEGREE, (1, 0))
    plate(geo, bed, [(0, -30), (bed.length, -30), (bed.length, 30), (0, 30)], [(0, -3.0, 0), (0, 0, 0)], RUBBER, db=5, da=40)
    for k, (r0, r1) in enumerate(zip(RADII, RADII[1:])):
        ranks = sorted(angle for angle, rank in LINES if rank <= max(k, 1))
        for b0, b1 in zip(ranks, ranks[1:]):
            if gone((r0 + r1) / 2, (b0 + b1) / 2):
                continue
            side = lambda r: math.degrees(gap / r)  # noqa: E731
            outline = [(a_of(r0) + 0.35, b0 + side(r0)), (a_of(r1) - 0.35, b0 + side(r1)), (a_of(r1) - 0.35, b1 - side(r1)), (a_of(r0) + 0.35, b1 - side(r0))]
            plate(geo, FACE, outline, [(0, -1.8, 0), (0, -0.4, 0), (0.45, 0, 0)], BLACK, codes=[RUBBER, RUBBER], db=3.75 if k > 1 else 5, tone=0.32 + 0.1 * float(rng.random()))


def channels(model):
    """Lines of light in the slots, from the rim to the eye: one part for each ring of plates. The rig
    lights them one after the other, from the outside to the inside."""
    a_of = lambda r: FACE.length * (r - RADII[0]) / (RADII[-1] - RADII[0])  # noqa: E731
    for k, (r0, r1) in enumerate(zip(RADII, RADII[1:])):
        geo = model.part(f"channel_{4 - k}")
        for turn in range(0, 360, 60):
            for angle, rank in LINES:
                if rank > k or angle == 30.0:
                    continue
                wide = 1.5 - 0.22 * rank
                first = 0.05 if rank == k and k else 1.0
                ray(geo, FACE, [(a_of(r0), angle + turn), (a_of((r0 + r1) / 2), angle + turn), (a_of(r1), angle + turn)], [wide * max(first, 0.3), wide * 0.95, wide], [0.75 * first, 0.85, 0.95], -0.55)
        # The arc that gathers the lines of this ring
        n = 72
        ray(geo, FACE, [(a_of(r0) - 0.05, 360 * i / n) for i in range(n + 1)], 0.75, 0.7, -0.5)


def rim(hull, light):
    """Forged ring around the disc, set with stones. Its groove holds the root of the corona."""
    ringed(hull, np.eye(4), [(80.6, 149.6, BLACK, 0), (82.6, 150.6, GOLD, 0.7), (83.6, 152.2, GOLD, 0.8), (83.4, 153.4, BLACK, 0.8), (81.9, 154.2, BLACK, 0.4), (81.9, 155.4, GOLD, 0.4),
                             (81.4, 156.6, GOLD, 0.8), (78.0, 158.6, BLACK, 0.7), (75.0, 159.0, RUBBER, 0.4), (74.4, 156.8, RUBBER)], 108, 0.55)  # fmt: skip
    ringed(hull, np.eye(4), [(65.6, 156.8, RUBBER), (65.0, 159.0, GOLD, 0.4), (62.6, 158.6, BLACK, 0.7), (57.6, 155.4, GOLD, 0.6), (55.4, 152.0, BLACK, 0.7), (55.4, 149.6, BLACK)], 108, 0.5)
    ringed(light, np.eye(4), [(74.4, 156.8, STRIP, 0, 0.7), (72.5, 157.7, STRIP, 0, 1), (67.5, 157.7, STRIP, 0, 1), (65.6, 156.8, STRIP, 0, 0.7)], 108)
    edge = Round([(81.9, 153.6), (81.9, 156.0)], DEGREE, (1, 0), smooth=False)
    studs(hull, edge, [(1.2, 2.5 + 5 * i) for i in range(72)], 0.95, 1.1)
    # Behind the rim a second line, that shines on the shells
    ringed(light, np.eye(4), [(55.2, 148.4, STRIP, 0, 0.5), (54.9, 146.6, STRIP, 0, 0.8), (54.6, 144.8, STRIP, 0, 0.5)], 72)


def rays_sector(geo):
    """Spears and tongues of flame between two arms, as on old pictures of the sun."""
    for i, angle in enumerate((-30.0, -23.2, -17.4, -11.6, 11.6, 17.4, 23.2)):
        s = 1 if angle > 0 else -1
        great = i == 0
        long = 50 if great else 22 if i in (3, 4) else 32 if i in (2, 5) else 27
        wavy = i in (1, 3, 4, 6)
        t = math.radians(angle)
        d = vec(math.sin(t), math.cos(t), -0.12)
        m = look(vec(math.sin(t) * 157.6, math.cos(t) * 157.6, 70), unit(d), FRONT)
        if s < 0 and wavy:
            m = m @ rotate("z", 180)  # the flames lean away from the middle on both sides
        flame(geo, m, long, 11.5 if great else 8.4 if not wavy else 9.6, 4.4 if great else 3.2, wavy, LEAF, 0.55 + 0.2 * (i % 2), 7)
        # A line of light along the spear
        if not wavy:
            top = m[:3, 1] * (1 if m[2, 1] > 0 else -1)
            p = np.array([m[:3, 3] + m[:3, 2] * long * x + top * 1.5 for x in (0.02, 0.72)])
            bar(geo, p + top * (0.7 if great else 0.1), top, 2.6 if great else 1.2, 0.35, BLACK, base=-0.3, taper=[1.4, 0.3])


def back_sector(geo, rng):
    """Back of the mirror: gilded plates under ribs that run out to the rim, sockets for the shells."""
    bed = Round([(z + 1.2, r) for z, r in BACK.profile], DEGREE, (-1, 0.2))
    plate(geo, bed, [(0, -30), (bed.length, -30), (bed.length, 30), (0, 30)], [(0, -4.0, 0), (0, 0, 0)], MACHINERY, da=26, db=7.5)
    cuts = [0.6, 24, 50, 76, BACK.length - 0.5]
    for i, (a0, a1) in enumerate(zip(cuts, cuts[1:])):
        n = (6, 4, 4, 2)[i]
        for k in range(n):
            b0, b1 = -28.2 + 56.4 * k / n, -28.2 + 56.4 * (k + 1) / n
            inner = [(a0 + 0.5, b0 + 0.35), (a1 - 0.5, b0 + 0.45), (a1 - 0.5, b1 - 0.45), (a0 + 0.5, b1 - 0.35)]
            code = LEAF if (i + k) % 3 == 0 else GOLD if (i + k) % 3 == 1 else BLACK
            plate(geo, BACK, inner, [(0, -1.2, 0), (0, 0.4, 0.7), (0.5, 0.9, 1)], code, db=7.5, tone=tone(rng))
        trim(geo, BACK, [(a0, -28), (a0, 28)], 1.6, 1.4, GOLD, step=7)
    for angle, wide, high in ((0, 7.5, 9.0), (-29.6, 5.0, 6.0)):
        # Ribs: tall at the hub, flat at the rim
        spots = np.linspace(4, BACK.length - 2, 7)
        p, n = BACK.at(spots, np.full(7, angle))
        bar(geo, p, n, wide, high, BLACK, 0.4, base=-1.5, taper=np.linspace(0.5, 1.0, 7))
        bar(geo, p + n * (high * np.linspace(0.5, 1.0, 7))[:, None], n, wide * 0.45, 1.0, GOLD, base=-0.5, taper=np.linspace(0.6, 1.0, 7))
    for b in (-15, 15):
        ray(geo, BACK, [(12, b), (48, b), (86, b)], [0.9, 1.1, 1.4], [0.3, 0.6, 0.9], 1.4)
        for a in (31, 40, 58, 66):
            lamps(geo, BACK, rng, [(a, b + d) for d in (-9, -6.5, -4, 4, 6.5, 9)], (1.4, 1.1), 0.75, (0.25, 0.8), 1.0, STRIP)
    # Clasps that held the shell: finished, and dimly lit, when it is gone
    for b in (-17, 17):
        m = BACK.frame(24.5, b)
        lathe(geo, [(-1, 5.4), (3.2, 5.0), (4.4, 4.2), (4.4, 2.8), (2.4, 2.4), (2.4, 0)], m @ UPRIGHT, 12, codes=[BLACK, GOLD, GOLD, HOT, STRIP], wear=[0, 0.6, 0.9, 0.7, 0, 0], emit=[0, 0, 0, 0, 0.3, 0.5], cap=(False, False))


def eye_socket(hull):
    """Collar around the eye, with room for the blades of the iris under it."""
    ringed(hull, np.eye(4), [(83.6, 42.4, GOLD, 0.6), (86.4, 41.6, GOLD, 0.8), (87.2, 40.2, BLACK, 0.8), (91.4, 34.5, BLACK, 0.2), (94.6, 28.0, GOLD, 0.5), (96.4, 26.2, GOLD, 0.8), (96.6, 24.4, GOLD, 0.8),
                             (95.4, 22.8, BLACK, 0.8), (93.2, 22.4, HOT, 0.3), (92.9, 23.2, BLACK)], 64, 0.5)  # fmt: skip
    slope = Round([(87.2, 40.2), (91.4, 34.5), (94.6, 28.0)], DEGREE, (1, 0.4), smooth=False)
    for i in range(24):  # hours on a dial
        trim(hull, slope, [(1.4, 15 * i), (slope.length - 1.6, 15 * i)], 0.9 if i % 4 else 1.8, 0.35, GOLD if i % 4 else LEAF)
    ringed(hull, np.eye(4), [(89.0, 41.5, BLACK), (89.0, 23.0, HOT), (84.0, 22.0, BLACK, 0.4), (78.0, 21.0, GOLD, 0.4), (77.0, 19.4, BLACK, 0.7), (71.0, 19.4, BLACK)], 40, 0.4)


def eye(model):
    lens = model.part("eye")
    ringed(lens, np.eye(4), [(71.2, 19.6, ENGINE, 0, 0.35), (72.6, 16.5, ENGINE, 0, 0.5), (74.4, 11, ENGINE, 0, 0.75), (75.6, 5, ENGINE, 0, 1), (75.9, 0, ENGINE, 0, 1)], 40)


IRIS = 8
IRIS_TURN = 48.0  # degrees about the pivot that open it


def iris(model):
    """Eight blades that overlap like those of a camera. A pinhole of light stays in the middle."""
    geo = model.part("iris_1")
    pivot = 27.0

    def place(x, y, lift=0.0):
        # The blade falls off around the axis, so that its straight edge lies over the next one.
        turn = math.degrees(math.atan2(y, x)) if math.hypot(x, y) > 0.5 else 22.5
        turn = min(max(turn, -30), 100)
        return vec(y, x, 90.35 - 0.020 * (turn - 22.5) + lift)

    outline = [(27.5, 1.0), (14, 1.0), (4, 1.0), (1.2, 1.0), (-1.6, 3.6), (-1.6, 9.5), (2.0, 14.6), (8.0, 16.0), (18.0, 15.6), (27.5, 13.4)]
    top, low = [place(*p, 0.22) for p in outline], [place(*p, -0.22) for p in outline]
    loft(geo, [low, top], BLACK, 0.35, wear=0.25)
    bar(geo, [place(27.0, 1.5, 0.2), place(14, 1.5, 0.2), place(3, 1.5, 0.2)], FRONT, 0.8, 0.22, LEAF, base=-0.1, bevel=0.05)
    model.pivot("iris_1", (0, pivot, 90.35))
    six(model, "iris", start=0, count=IRIS)


# --- arms and generators ----------------------------------------------------------------------

ORB = vec(0, 205, 34)
STEM = unit(vec(0, 1, -0.30))  # the way an arm grows


def arm(geo, rng):
    """A spire like a gable: two struts that meet under the bud, a spine with a line of light between."""
    for s in (1, -1):
        path = curve([(s * 40, 149, 60), (s * 26, 160, 58), (s * 12, 172, 51), (s * 4.6, 183, 43)], 7)
        bar(geo, path, (0, 0.05, 1), 6.4, 3.4, BLACK, 0.45, base=-3.4, taper=np.linspace(1, 0.62, 7))
        for z in (3.5, -4.1):
            bar(geo, path + vec(0, 0, z) * np.linspace(1, 0.62, 7)[:, None], (0, 0, 1 if z > 0 else -1), 2.0, 0.7, GOLD, base=-0.4, taper=np.linspace(1, 0.6, 7))
    spine = curve([(0, 148, 64), (0, 162, 60), (0, 176, 50), (0, 190, 39.5)], 7)
    wide = np.linspace(8.6, 4.6, 7)
    deep = np.linspace(9.0, 4.4, 7)
    along = unit(np.gradient(spine, axis=0))
    out = unit(np.cross(along, vec(1, 0, 0)))
    out = out * np.sign(out[:, 2:3])
    rings = [[p + vec(x * w, 0, 0) + n * y * d for x, y in ((-1, 0.45), (-0.55, 1), (0.55, 1), (1, 0.45), (1, -0.45), (0.55, -1), (-0.55, -1), (-1, -0.45))] for p, n, w, d in zip(spine, out, wide, deep)]
    loft(geo, rings, BLACK, 0.4)
    for s in (1, -1):
        edge = np.array([p + n * d * s for p, n, d in zip(spine, out, deep)])
        for x in (-0.55, 0.55):
            bar(geo, edge + vec(1, 0, 0) * (x * wide)[:, None], out * s, 1.3, 0.5, GOLD, base=-0.4)
        face = Face([edge[0] - vec(3, 0, 0), edge[0] + vec(3, 0, 0), edge[-1] + vec(1.6, 0, 0), edge[-1] - vec(1.6, 0, 0)], out[3] * s, UP)
        line = [(face.flat(p + n * s * 0.4)) for p, n in zip(edge, out)]
        lift = [float((p + n * s * 0.4 - face.m[:3, 3]) @ face.normal) for p, n in zip(edge, out)]
        for i in range(0, 6, 2):
            q = [line[i], line[i + 1]]
            ray(geo, face, q, [2.0 - 0.12 * i, 1.85 - 0.12 * i], [0.5 + 0.06 * i, 0.55 + 0.06 * i], (lift[i] + lift[i + 1]) / 2 + 0.25)
    for s in (1, -1):  # rooms at the foot
        foot = Face([(s * 8.7, 150, 58), (s * 8.7, 150, 68), (s * 7.2, 166, 62), (s * 7.2, 166, 54)], (s, 0, 0), UP)
        lamps(geo, foot, rng, [(a, b) for a in (-5, -2.4, 0.2, 2.8) for b in (-2.4, 0, 2.4)], (1.0, 1.4), 0.7, (0.3, 0.9), 0.5, STRIP)
    # Cup that holds the bud: finished when it is gone
    m = look(ORB, STEM, FRONT)
    ringed(geo, m, [(-24, 4.2, BLACK), (-20.5, 6.6, GOLD, 0.6), (-19.6, 7.4, GOLD, 0.9), (-18.0, 7.4, BLACK, 0.9), (-16.6, 9.4, GOLD, 0.6), (-15.2, 10.4, GOLD, 0.8), (-14.0, 9.8, HOT, 0.8), (-15.6, 7.6, RUBBER),
                    (-17.0, 5.0, STRIP, 0, 0.15), (-16.8, 0, STRIP, 0, 0.5)], 18, 0.5)  # fmt: skip


def thin(geo, m, radius, wide, deep, sides, code=LEAF):
    """Golden hoop with four faces."""
    w = wide / 2
    ringed(geo, m, [(-w, radius - deep, code, 0.3), (-w, radius, code, 0.8), (w, radius, code, 0.8), (w, radius - deep, code, 0.3), (-w, radius - deep, code, 0.3)], sides, 0.6)


def generator(model, rng):
    """The orb in the bud: caught light, in three golden hoops."""
    geo = model.part("generator_1")
    ball(geo, ORB, 13.0, HEART, 1.0, 18, 10)
    m = look(ORB, STEM, FRONT)
    ringed(geo, m, [(-14.6, 7.6, BLACK), (-13.6, 9.0, GOLD, 0.6), (-12.4, 8.6, GOLD, 0.8), (-12.6, 5.0, GOLD)], 16, 0.5)
    for turn in (0, 60, 120):
        thin(geo, m @ rotate("z", turn) @ rotate("x", 90), 14.6, 2.0, 1.2, 20)
    thin(geo, m, 15.2, 2.6, 1.5, 20)
    for k in range(6):
        t = math.radians(60 * k + 30)
        p = m @ vec(math.cos(t) * 15.0, math.sin(t) * 15.0, 0, 1)
        lathe(geo, [(-1.6, 1.8), (0.4, 2.2), (2.2, 1.2), (3.0, 0)], look(p[:3], p[:3] - ORB), 6, codes=[GOLD, STRIP, STRIP], wear=[0.6, 0, 0, 0], emit=[0, 0.6, 0.9, 1], cap=(False, False))
    model.pivot("generator_1", ORB)

    # Four petals. Shut they are the bud on the point of the crown, open a flower of light.
    petal = model.part("guard_1_a")
    profile = Round([(-13.5, 9.8), (-8, 15.4), (0, 18.4), (8, 17.4), (16, 12.6), (24, 7.2), (33, 3.4), (45, 0.7)], DEGREE, (0, 1))
    at = profile.along

    def half(z):
        return 43.2

    zs = [-13.5, -9, -3, 3, 9, 15, 22, 31, 44.6]
    outer, inner = [], []
    for z in zs:
        bs = np.linspace(-1, 1, 5) * half(z)
        p, n = profile.at(np.full(5, at(z)), bs)
        outer.append(p)
        inner.append(p - n * (1.5 if z < 20 else 0.4))
    skin = Geo()
    loft(skin, [np.concatenate([o, i[::-1]]) for o, i in zip(outer, inner)], codes=[BLACK] * 4 + [GOLD] + [LEAF] * 4 + [GOLD], tone=0.45)
    for s in (1, -1):
        trim(skin, profile, [(at(z), s * (half(z) - 2.4)) for z in (-13, -8, -1, 6, 14, 22)], 1.7, 0.7, LEAF, base=-0.3)
        for z0, z1 in ((-9, -3), (-0.5, 6), (8.5, 14)):
            ray(skin, profile, [(at(z0), s * 20), (at(z1), s * 20)], [1.1, 0.9], [0.3, 0.55], 0.35)
    trim(skin, profile, [(at(z), 0) for z in (-12, -3, 6, 16, 27)], 1.5, 0.9, LEAF, base=-0.3)
    turned(skin, m)
    petal.add(skin)
    model.pivot("guard_1_a", ORB + STEM * -13.0 + (m[:3, 1]) * 9.0)
    source = model.parts["guard_1_a"]
    turned(source, spin(30))
    model.pivots["guard_1_a"] = spin(30)[:3, :3] @ model.pivots["guard_1_a"]
    for k in range(6):
        axis = spin(30 + 60 * k) @ m
        for j, letter in enumerate("abcd"):
            if k or j:
                model.copy(f"guard_{k + 1}_{letter}", "guard_1_a", axis @ rotate("z", 90 * j) @ np.linalg.inv(spin(30) @ m))


# --- the shells -------------------------------------------------------------------------------

HALF = 66.4  # metres of half a shell at the radius of its surface: a slot of 10 m stays between two


def shell_half(a):
    """Half width of a shell: straight sides, and a pointed arch behind."""
    x = np.clip((np.asarray(a, float) - 142) / (SHELL.length - 142), 0, 1)
    return HALF * (1 - x**1.9) + 3.5 * x


def shell(geo, rng):
    """One sixth of the barrel: a shield of black plates, gilded inside, whose thick edges hold rooms."""
    S = SHELL
    end = S.length
    rows = [0.8, 14, 32, 52, 74, 96, 118, 142, 160, 176, 190, 202, end - 1.0]
    thick = lambda a: 25 + 10 * math.sin(min(a / 150, 1) * math.pi * 0.62) if a < 150 else 34 - 26 * ((a - 150) / (end - 150)) ** 1.2  # noqa: E731
    outer, inner = [], []
    for a in rows:
        bs = np.linspace(-1, 1, 9) * float(shell_half(a))
        p, n = S.at(np.full(9, a), bs)
        outer.append(p - n * 1.4)
        inner.append(p - vec(1, 1, 0) * unit(p * vec(1, 1, 0)) * thick(a))
    loft(geo, [np.concatenate([o, i[::-1]]) for o, i in zip(outer, inner)], codes=[MACHINERY] * 8 + [BLACK] + [GOLD] * 8 + [BLACK], tone=0.42, ends=(True, True))

    # Outside: three lames of plates on either side of a spine
    border = [(a, float(shell_half(a))) for a in rows]
    outline = [(rows[0], 1.0), *border, (end - 1.0, 1.0)]
    tiers = ((3, 66), (71, 138), (143, end - 6))
    for a0, a1 in tiers:
        for s in (1, -1):
            shape = [(a, s * max(b - 3.6, 9.0)) for a, b in border if a0 < a < a1]
            shape = [(a0, s * 9.0), (a0, s * (float(shell_half(a0)) - 3.6)), *shape, (a1, s * max(float(shell_half(a1)) - 3.6, 9.0)), (a1, s * 9.0)]
            if a1 > 180:
                shape = shape[:-2] + [(a1 - 14, s * 9.0)]
            armour(geo, S, rng, (21, 20), window(shape, a0, a1, -80, 80), ((BLACK, 1.0),), (0.7, 1.7), bevel=0.45, gap=0.35, base=-1.6, merge=0.25, gone=0.0, shade=0.42, spread=0.3)
    trim(geo, S, [*border, *[(a, -b) for a, b in border[::-1]]], 4.4, 2.6, LEAF, base=-2.0)
    trim(geo, S, [(1.6, -HALF + 2), (1.6, HALF - 2)], 3.6, 2.6, GOLD, base=-2, step=17)
    for a in (68.5, 140.5):
        trim(geo, S, [(a, -HALF + 3), (a, -9)], 3.4, 2.4, GOLD, base=-2, step=15)
        trim(geo, S, [(a, 9), (a, HALF - 3)], 3.4, 2.4, GOLD, base=-2, step=15)
        for s in (1, -1):
            slit(geo, S, a + 4.0, s * 39, 52, 1.0, across=True, high=0.6, frame=0.6, over=0.5, emit=0.75, code=BLACK)
    # Spine, a keel that ends in the point
    trim(geo, S, [(3, 0), (40, 0), (68, 0)], 11.0, 4.0, BLACK, 0.4, base=-2, bevel=2.2)
    trim(geo, S, [(141, 0), (168, 0), (190, 0), (208, 0), (end - 3, 0)], 11.0, 4.0, BLACK, 0.4, base=-2, bevel=2.2)
    for a0, a1 in ((6, 66), (146, 214)):
        trim(geo, S, [(a0, 0), (a1, 0)], 1.8, 5.0, GOLD, base=2.5, step=18)
        for s in (1, -1):
            slit(geo, S, (a0 + a1) / 2, s * 7.2, a1 - a0 - 6, 1.0, high=0.6, frame=0.5, over=0.9, emit=0.9, code=BLACK)
    # The sign in the middle of the shield
    m = S.frame(104.5, 0, 0.6) @ UPRIGHT
    sun(geo, m, 17.5, 16, 0.9, 32, 0.62, 0.2, thick=1.8)
    # Windows: they say that this is not armour but a city
    for a0, a1 in tiers[:2]:
        rows_ = np.arange(a0 + 7, a1 - 4, 6.4)
        for s in (1, -1):
            windows(geo, S, rng, rows_, s * np.arange(29, HALF - 6, 3.2), (1.2, 1.6), 1.85, 0.40, patch=3.5)

    # Inside: gold leaf between ribs. It throws the light of the heart back.
    I = Round([(p[4][2], float(np.hypot(p[4][0], p[4][1]))) for p in inner], 110, (0, -1), smooth=False)
    width = lambda a: float(np.interp(a, I.s, [float(shell_half(r)) * 110 / 140 for r in rows]))  # noqa: E731
    cuts = [2, 38, 80, 122, 162]
    for i, (a0, a1) in enumerate(zip(cuts, cuts[1:])):
        for k in range(4):
            u0, u1 = (k / 4 * 2 - 1), ((k + 1) / 4 * 2 - 1)
            w0, w1 = width(a0) - 3, width(a1) - 3
            plate(geo, I, [(a0 + 0.8, u0 * w0 + 0.7), (a1 - 0.8, u0 * w1 + 0.7), (a1 - 0.8, u1 * w1 - 0.7), (a0 + 0.8, u1 * w0 - 0.7)], [(0, -1, 0), (0, 0.4, 0.6), (0.6, 1.0, 0.9)], LEAF, tone=tone(rng))
        trim(geo, I, [(a1, -width(a1) + 2), (a1, width(a1) - 2)], 3.0, 3.4, BLACK, base=-1, step=14)

    # The thick edges on both sides: decks between ribs
    for s in (1, -1):
        for i in range(7):
            o0, o1 = outer[i][8 if s > 0 else 0], outer[i + 1][8 if s > 0 else 0]
            n0, n1 = inner[i][8 if s > 0 else 0], inner[i + 1][8 if s > 0 else 0]
            f = Face([o0, o1, n1, n0], vec(s, 0, 0), vec(0, 1, 0))
            long, deep = np.max(np.abs([p[1] for p in f.outline])) * 2, np.max(np.abs([p[0] for p in f.outline])) * 2
            for a in (-deep * 0.22, deep * 0.12):
                windows(geo, f, rng, [a - 2.0, a + 2.0], np.arange(-long / 2 + 3, long / 2 - 2, 3.0), (1.1, 1.5), 0.15, 0.62, patch=2.6)
            middle, inward = (o0 + n0) / 2, unit(n0 - o0)
            size = float(np.linalg.norm(n0 - o0))
            bar(geo, [middle - inward * size * 0.46, middle + inward * size * 0.46], f.normal, 2.2, 1.5, BLACK if i % 2 else GOLD, base=-0.5)


# --- the lantern around the heart ----------------------------------------------------------------


def lantern(hull, rng, broken=lambda _k: False):
    """What carries the load behind the shells: ribs from the back of the disc to the stern."""
    for k in range(12):
        if broken(k):
            continue
        t = math.radians(30 * k + 15)
        d, w = vec(math.sin(t), math.cos(t), 0), vec(math.cos(t), -math.sin(t), 0)
        profile = curve([(50, 0, 26), (62, 0, 4), (69.5, 0, -28), (71, 0, -58), (69.5, 0, -92), (63, 0, -132), (56, 0, -174)], 13)
        path = np.array([d * p[0] + FRONT * p[2] for p in profile])
        slope = unit(np.gradient(path, axis=0))
        out = unit(np.cross(w, slope))
        out = out * np.sign(np.sum(out * d, -1, keepdims=True))
        bar(hull, path, out, 2.6, 2.4, LEAF if k % 2 else GOLD, 0.6, base=-2.0, taper=1 + 0.5 * np.abs(np.linspace(-1, 1, 13)) ** 2)
        ringed(hull, look(path[-1] - slope[-1] * 4.0, slope[-1]), [(-4, 5.4, BLACK), (0.5, 5.4, GOLD, 0.6), (2.0, 4.6, GOLD, 0.8), (2.0, 2.0, GOLD, 0.6)], 10, 0.5)
        for i in (4, 8):  # clasps
            lathe(hull, [(-2.2, 3.4), (-1.2, 4.0), (1.2, 4.0), (2.2, 3.4)], look(path[i], slope[i]), 6, BLACK, wear=[0.4, 0.8, 0.8, 0.4])


def orbits(model):
    """Rings of an orrery, that turn about the heart. Each one carries a stone."""
    for i, (radius, wide, deep) in enumerate(((62.5, 3.4, 2.0), (56.0, 2.8, 1.8), (50.0, 2.2, 1.6))):
        geo = model.part(f"orbit_{i + 1}")
        c = move(*HEART_AT)
        hoop(geo, c, radius, wide, deep, 50, (LEAF, BLACK, LEAF), shade=0.6)
        for k in range(12):  # teeth, as on the scale of an instrument
            m = c @ rotate("z", 30 * k) @ move(radius, 0, 0)
            lump_at = m @ matrix(vec(0, 0, 0), vec(0, 1, 0), vec(1, 0, 0), vec(0, 0, 1))
            f = Face([(lump_at @ vec(x, 0, z, 1))[:3] for x, z in ((-0.5, -1), (0.5, -1), (0.5, 1), (-0.5, 1))], (m[:3, 0]))
            lump(geo, f, 0, 0, (1.0, 1.4), 0.8 if k % 3 else 1.8, GOLD, 0.1)
        for turn, size in ((90, 3.6 - 0.5 * i), (270, 2.4)):
            p = (c @ rotate("z", turn) @ vec(radius - deep / 2, 0, 0, 1))[:3]
            ball(geo, p, size, LEAF if size < 3 else BLACK, 0, 14, 8)
            thin(geo, look(p, (c @ rotate("z", turn))[:3, 1]), size + 0.9, 0.9, 0.7, 16)
        model.pivot(f"orbit_{i + 1}", HEART_AT)


def throat(hull):
    """Breech of the great gun: a horn of rings that opens towards the heart."""
    ringed(hull, np.eye(4), [(24, 52, MACHINERY), (17, 49, GOLD, 0.5), (15, 50, GOLD, 0.8), (13, 49, BLACK, 0.8), (10, 42, BLACK, 0.2), (5, 38, GOLD, 0.5), (3, 39, GOLD, 0.8), (1, 38, BLACK, 0.8), (-2, 33, GOLD, 0.4),
                             (-5, 34.5, LEAF, 0.9), (-6, 32.5, LEAF, 0.9), (0, 27, LEAF, 0), (9, 20, HOT, 0), (20, 14, ENGINE, 0, 0.5), (22, 0, ENGINE, 0, 1)], 48, 0.5)  # fmt: skip


def spire(hull):
    """What feeds the heart from behind: a needle in the middle of the gilded dish."""
    ringed(hull, np.eye(4), [(-173.4, 27.5, GOLD, 0.6), (-170.0, 26.4, LEAF, 0.8), (-168.6, 23.8, BLACK, 0.8), (-174.0, 20.0, BLACK), (-176, 16.0, STRIP, 0, 0.3), (-175.4, 13.4, STRIP, 0, 0.6), (-175.0, 11.0, BLACK),
                             (-158.0, 7.4, GOLD, 0.3), (-155.8, 7.8, LEAF, 0.8), (-153.6, 6.6, BLACK, 0.8), (-138.0, 3.2, LEAF, 0.4), (-124.0, 0.0, LEAF, 0.6)], 30, 0.45)  # fmt: skip


# --- stern --------------------------------------------------------------------------------------


def stern_sector(geo, rng):
    """The keep behind the heart: a gilded dish in front, storeys behind, and buttresses in line with
    the slots between the shells."""
    S = STERN
    bed = Round([(z, r - 1.5) for z, r in S.profile], S.ref, (0, 1))
    w = math.radians(30) * S.ref
    plate(geo, bed, [(0, -w), (bed.length, -w), (bed.length, w), (0, w)], [(0, -6.0, 0), (0, 0, 0)], MACHINERY, da=18, db=12.5)
    dish_bed = Round([(z - 1.4, r) for z, r in DISH.profile], DEGREE, (1, -0.2))
    plate(geo, dish_bed, [(0, -30), (dish_bed.length, -30), (dish_bed.length, 30), (0, 30)], [(0, -3, 0), (0, 0, 0)], MACHINERY, da=24, db=10)
    for a0, a1, n in ((0.8, 22.5, 4), (23.5, 45, 2), (46, DISH.length - 0.5, 1)):
        for k in range(n):
            b0, b1 = -30 + 60 * k / n, -30 + 60 * (k + 1) / n
            plate(geo, DISH, [(a0, b0 + 0.4), (a1, b0 + 0.6), (a1, b1 - 0.6), (a0, b1 - 0.4)], [(0, -1, 0), (0, 0.4, 0.6), (0.5, 0.8, 0.9)], LEAF if k % 2 == 0 else GOLD, db=10, tone=tone(rng))
    trim(geo, S, [(2.2, -w), (2.2, w)], 4.6, 3.0, GOLD, base=-2, step=12.5)
    trim(geo, S, [(48, -w), (48, w)], 3.6, 2.6, GOLD, base=-2, step=12.5)
    trim(geo, S, [(76, -w), (76, w)], 3.0, 2.4, GOLD, base=-2, step=16.7)
    trim(geo, S, [(S.length - 3, -w), (S.length - 3, w)], 3.4, 3.2, GOLD, base=-2, step=16.7)
    for a0, a1, cell in ((5, 45.5, (20, 13)), (50.5, 74, (12, 15)), (78, S.length - 5, (12, 16))):
        k = S.metres((a0 + a1) / 2)
        armour(geo, S, rng, cell, rect(a0, a1, -w + 4.5 / k, w - 4.5 / k), ((BLACK, 1.0),), (0.5, 1.5), bevel=0.4, gap=0.3, base=-1.5, gone=0.0, shade=0.42, spread=0.3)
    for a in (14, 21, 28, 35):
        windows(geo, S, rng, [a], np.arange(-w + 8, w - 7, 2.7), (1.2, 1.5), 1.6, 0.55, patch=3.4)
    for a in (56, 62, 68):
        windows(geo, S, rng, [a], np.arange(-w + 9, w - 8, 3.1), (1.2, 1.5), 1.6, 0.5, patch=3)
    # A tall window like that of a church, in line with the shell before it
    for b, long in ((-6.5, 26), (0, 32), (6.5, 26)):
        slit(geo, S, 25 + (long - 26) / 2, b, long, 1.5, high=0.5, frame=1.2, over=1.6, emit=0.55, code=GOLD, taper=0.0)
    # Buttress at the edge of the sector
    t = math.radians(-30)
    d, side = vec(math.sin(t), math.cos(t), 0), vec(math.cos(t), -math.sin(t), 0)
    outline = curve([(97, 0, -152), (111, 0, -172), (114, 0, -192), (106, 0, -216), (88, 0, -236), (64, 0, -254), (42, 0, -272)], 13)
    path = np.array([d * p[0] + FRONT * p[2] for p in outline])
    slope = unit(np.gradient(path, axis=0))
    out = unit(np.cross(side, slope))
    out = out * np.sign(np.sum(out * d, -1, keepdims=True) + 1e-9)
    bar(geo, path, out, 6.0, 1.0, BLACK, 0.4, base=-16, bevel=0.8, taper=np.concatenate([np.linspace(0.6, 1, 4), np.ones(5), np.linspace(1, 0.7, 4)]))
    bar(geo, path + out, out, 2.6, 1.2, GOLD, base=-0.6)
    for s in (1, -1):
        for i in range(2, 9, 2):
            p, q = path[i] - out[i] * 5, path[i + 2] - out[i + 2] * 5
            f = Face([p + out[i] * 2, q + out[i + 2] * 2, q - out[i + 2] * 2, p - out[i] * 2], side * s, d)
            lamps(geo, f, rng, [(0, b) for b in np.linspace(-6, 6, 4)], (1.1, 1.7), 0.8, (0.3, 0.9), 3.05, STRIP)


def spine_core(hull, z0=-256.0, z1=-440.0, rings=(-262, -296, -338, -384, -424)):
    """The handle: a dark shaft in hoops of gold, thin where a hand would hold it."""
    zs = [z0 + 4, *(z for z in (-276, -303, -330, -360, -390, -415) if z1 < z < z0), z1]
    lathe(hull, [(z, float(np.interp(-z, (252, 276, 330, 390, 440), (27, 23, 20, 21, 25)))) for z in zs], np.eye(4), 24, MACHINERY, cap=(True, True))
    for z in rings:
        r = SPINE_AT(z) + 1.5
        ringed(hull, np.eye(4), [(z + 7, r - 9, BLACK), (z + 5.4, r - 1.6, GOLD, 0.6), (z + 4.2, r, GOLD, 0.8), (z + 2.4, r, BLACK, 0.8), (z + 0.8, r - 1, RUBBER, 0, 0), (z + 0.6, r - 1, STRIP, 0, 0.6),
                                 (z - 0.6, r - 1, RUBBER, 0, 0.6), (z - 0.8, r - 1, BLACK, 0, 0), (z - 2.4, r, GOLD, 0.8), (z - 4.2, r, GOLD, 0.8), (z - 5.4, r - 1.6, BLACK, 0.6), (z - 7, r - 9, BLACK)], 26, 0.55)  # fmt: skip


SPINE = Round([(-256, 41), (-268, 35), (-296, 31.5), (-338, 28), (-384, 30.5), (-424, 36.5), (-438, 38)], 32, (0, 1))


def SPINE_AT(z):  # noqa: N802
    return float(SPINE.zr(SPINE.along(z))[0, 1])


PANELS = ((-268, -290), (-302, -332), (-344, -378), (-390, -418))


def spine_sector(geo, rng, panels=PANELS):
    """One sixth of the handle: a golden rib over two panels of lit storeys."""
    S = SPINE
    w = math.radians(30) * S.ref
    for z0, z1 in panels:
        a0, a1 = S.along(z0), S.along(z1)
        for s in (1, -1):
            b0, b1 = sorted((s * 4.2, s * (w - 0.7)))
            sunk = Round([(z, r - 4.0) for z, r in S.profile], S.ref, (0, 1))
            plate(geo, sunk, [(a0, b0), (a1, b0), (a1, b1), (a0, b1)], [(0, -6, 0), (0, 0.6, 0.6), (0.6, 1.1, 0.9)], BLACK, tone=tone(rng, 0.42), da=12)
            k = max(2, int((a1 - a0) / 3.6))
            windows(geo, sunk, rng, np.linspace(a0 + 3, a1 - 3, k), s * np.arange(6.4, w - 2, 2.4), (0.9, 1.3), 1.25, 0.62, patch=2.0)
        middle = (a0 + a1) / 2
        trim(geo, S, [(a0 - 4, 0), (a0 + (a1 - a0) * 0.25, 0), (middle, 0), (a0 + (a1 - a0) * 0.75, 0), (a1 + 4, 0)], 5.0, 1.2, BLACK, 0.4, base=-7, bevel=1.0)
        trim(geo, S, [(a0 - 4, 0), (middle, 0), (a1 + 4, 0)], 1.8, 2.2, GOLD, base=-0.5, step=14)


def pommel(hull, model):
    """Main engine: a ring of fire around a black cone."""
    ringed(hull, np.eye(4), [(-430, 34, BLACK), (-438, 40, GOLD, 0.6), (-441, 41.5, GOLD, 0.8), (-444, 41, BLACK, 0.8), (-456, 37.5, GOLD, 0.4), (-460, 36.4, GOLD, 0.8), (-461.5, 34.6, HOT, 0.9), (-452, 32.6, HOT), (-446, 31.6, RUBBER)], 48, 0.5)
    ringed(hull, np.eye(4), [(-444, 21, BLACK), (-452, 21.5, GOLD, 0.4), (-454, 21.8, GOLD, 0.8), (-456, 21, BLACK, 0.8), (-466, 13, BLACK, 0.1), (-474, 5.4, GOLD, 0.2), (-476, 5.2, LEAF, 0.8), (-484, 0, LEAF, 0.6)], 32, 0.4)
    ringed(hull, np.eye(4), [(-447.5, 32.6, ENGINE, 0, 0.35), (-449, 27, ENGINE, 0, 1), (-447.5, 20.8, ENGINE, 0, 0.35)], 48)
    for k in range(12):  # vanes over the ring of fire
        t = math.radians(30 * k)
        d = vec(math.sin(t), math.cos(t), 0)
        bar(hull, [d * 20.5 + FRONT * -451, d * 33.6 + FRONT * -451], (0, 0, -1), 1.6, 5.5, GOLD if k % 2 else BLACK, base=-1)
    edge = Round([(-444, 41), (-456, 37.5)], DEGREE, (0, 1), smooth=False)
    for k in range(24):
        trim(hull, edge, [(1.0, 15 * k), (11.2, 15 * k)], 1.3 if k % 3 else 2.4, 0.5, GOLD)
    model.point("nozzle_main", (0, 0, -455), (0, 0, -1), 27)


def pod(geo, rng):
    """Engine beside the handle, on a swept pylon. Built on the right side."""
    c = vec(74, 0, 0)
    m = move(*c)
    shape = Round([(-322, 9.0), (-328, 14.5), (-345, 17.0), (-385, 17.0), (-408, 15.0), (-420, 13.6)], 16, (0, 1))
    lathe(geo, [(z, r - 1.0) for z, r in [tuple(shape.zr(a)[0]) for a in np.linspace(0, shape.length, 9)]], m, 24, MACHINERY, cap=(True, False))
    local = Geo()
    around = 2 * math.pi * 16
    for i, (z0, z1) in enumerate(((-329, -346), (-349, -381), (-384, -406))):
        a0, a1 = shape.along(z0), shape.along(z1)
        n = 12
        for k in range(n):
            b0, b1 = around * k / n + 0.35, around * (k + 1) / n - 0.35
            plate(local, shape, [(a0, b0), (a1, b0), (a1, b1), (a0, b1)], [(0, -1, 0), (0, 0.4, 0.7), (0.4, 0.8, 0.9)], GOLD if (i == 1 and k % 3 == 0) else BLACK, tone=tone(rng, 0.42))
        if i == 1:
            windows(local, shape, rng, np.linspace(a0 + 3, a1 - 3, 8), [around * (k + 0.5) / n + d for k in range(n) if k % 3 for d in (-1.8, 1.8)], (0.9, 1.3), 0.95, 0.6, patch=2)
    for z, r in ((-327.6, 15.0), (-347.5, 18.2), (-382.5, 18.2), (-407, 16.4)):
        ringed(local, np.eye(4), [(z + 2.4, r - 2, GOLD), (z + 1.6, r, GOLD, 0.8), (z - 1.6, r, GOLD, 0.8), (z - 2.4, r - 2, GOLD)], 24, 0.6)
    sun(local, look((0, 0, -321.5), (0, 0, 1)), 9.0, 12, 0.8, 20, 0.5, 0.35)
    ringed(local, np.eye(4), [(-406, 14.5, BLACK), (-420, 14.4, GOLD, 0.3), (-424, 13.8, GOLD, 0.8), (-425, 12.4, HOT, 0.9), (-418, 11.6, HOT), (-414, 11.2, RUBBER)], 28, 0.5)
    ringed(local, np.eye(4), [(-413, 6.2, BLACK), (-421, 6.0, GOLD, 0.6), (-423, 5.6, BLACK, 0.8), (-430, 0, BLACK, 0.4)], 16, 0.4)
    ringed(local, np.eye(4), [(-415, 11.6, ENGINE, 0, 0.35), (-416, 9, ENGINE, 0, 1), (-415, 6.0, ENGINE, 0, 0.35)], 28)
    geo.add(local, m)
    # Pylon: a blade that sweeps forward, with a line of light in it
    ring = lambda x, z0, z1, h: [(x, h * 0.3, z0), (x, h, z0 - (z0 - z1) * 0.25), (x, h * 0.8, z0 - (z0 - z1) * 0.7), (x, 0, z1), (x, -h * 0.8, z0 - (z0 - z1) * 0.7), (x, -h, z0 - (z0 - z1) * 0.25), (x, -h * 0.3, z0)]  # noqa: E731
    loft(geo, [ring(20, -326, -392, 5.0), ring(38, -338, -388, 3.6), ring(60, -350, -386, 3.4)], BLACK, 0.42)
    for s in (1, -1):
        bar(geo, [(20, s * 5.0, -342.5), (38, s * 3.6, -350.5), (60, s * 3.4, -359)], (0, s, 0), 2.2, 0.8, GOLD)
        f = Face([(24, s * 4.6, -354), (56, s * 3.2, -364), (56, s * 2.9, -372), (24, s * 4.2, -366)], (0, s, 0), FRONT)
        ray(geo, f, [f.flat((25, s * 4.6, -360)), f.flat((40, s * 3.6, -364)), f.flat((56, s * 3.1, -368))], [1.2, 1.2, 1.2], [0.5, 0.8, 0.9], 0.45)
        lamps(geo, f, rng, [f.flat((x, 0, -356 - (x - 24) * 0.28)) for x in np.arange(28, 54, 3.2)], (1.1, 1.0), 0.75, (0.3, 0.8), 0.5, STRIP)


# --- all of it ------------------------------------------------------------------------------------


def heart(model):
    ball(model.part("core"), HEART_AT, 40.0, HEART, 1.0, 48, 25)
    model.pivot("core", HEART_AT)


def points(model):
    model.point("muzzle_main", (0, 0, 97), FRONT, 20)
    model.point("light_core", HEART_AT, FRONT, 300)
    for k in range(6):
        t = math.radians(30 + 60 * k)
        d = vec(math.sin(t), math.cos(t), 0)
        model.point(f"smoke_generator_{k + 1}", d * 187 + FRONT * 40, d, 8)
    model.point("smoke_core", (0, 0, -16), FRONT, 10)
    model.point("smoke_hull_1", (0, 84, -214), UP, 8)
    model.point("smoke_hull_2", (0, -34, -300), -UP, 8)
    for s, name in ((1, "r"), (-1, "l")):
        model.point(f"nozzle_{name}", (s * 74, 0, -421), (0, 0, -1), 10.5)


def main():
    model = Model("boss_eclipse")
    rng = np.random.default_rng(1010)
    hull = model.part("hull")
    face_sector(model.part("face_1"), rng)
    six(model, "face")
    channels(model)
    rim(hull, model.part("corona"))
    rays_sector(model.part("rays_1"))
    six(model, "rays")
    back_sector(model.part("back_1"), rng)
    six(model, "back")
    eye_socket(hull)
    eye(model)
    iris(model)
    arm(model.part("arm_1"), rng)
    six(model, "arm")
    generator(model, rng)
    six(model, "generator")
    shell(model.part("shell_1"), rng)
    six(model, "shell")
    lantern(hull, rng)
    throat(hull)
    spire(hull)
    orbits(model)
    heart(model)
    stern_sector(model.part("stern_1"), rng)
    six(model, "stern")
    spine_core(hull)
    spine_sector(model.part("spine_1"), rng)
    six(model, "spine")
    pommel(hull, model)
    pod(model.part("pod_1"), rng)
    model.copy("pod_2", "pod_1", rotate("z", 180))
    points(model)
    model.pivot("hull", (0, 0, 0))
    for name, geo in model.parts.items():
        n = 1 + sum(1 for source, _ in model.copies.values() if source == name)
        print(f"    {name:<16}{geo.triangles():>7} x {n:<3}{n * geo.triangles():>8}")
    model.finish(ao_distance=30, ao_samples=int(os.environ.get("AO", 64)))


if __name__ == "__main__":
    main()
