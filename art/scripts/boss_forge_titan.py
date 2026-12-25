"""Builds the Forge Titan, the boss of chapter 3: a war factory of 350 m that walks.

    /Applications/Blender.app/Contents/MacOS/Blender --background --python art/scripts/boss_forge_titan.py

A blast furnace on legs. Four cracked plates of armour hide the furnace in its chest and the
joints of its shoulders; chimneys, downcomers and an ore elevator stand on its back; the right
hand is a magnetic hammer, the left one a ladle. Zones sit where src/gameplay/enemies/ForgeTitan.ts
has their volumes.

Parts that code turns: `leg_l/r` about the hips, `arm_r` and `hammer` together about the right
shoulder, `ladle` about its trunnions, `head` about the neck, `shutter_l/r` about their hinges
(100 degrees to open).
"""

import math
import os
import sys

import numpy as np

sys.dont_write_bytecode = True
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from alienkit import seam_light  # noqa: E402
from forgekit import (  # noqa: E402
    Sheet, cable, cast, chimney, claw, crust, drum, ember, gantry, gear, hoop, limb, molten, ram, section, windows,
)  # fmt: skip
from shipkit import (  # noqa: E402
    ACCENT, BARE, ENGINE, HEART, HIDDEN, HORN, HOT, LAMP, MACHINERY, PRIMARY, RUBBER, SECONDARY, SHELL, STRIP, Geo, Loft, Model, Plane, box,
    lathe, look, matrix, move, pipe, plate, prism, rotate, skin, slab, unit, vec, vent,
)  # fmt: skip
from stationkit import truss  # noqa: E402

model = Model("boss_forge_titan")
hull = model.part("hull")
rng = np.random.default_rng(350)
UP = (0, 1, 0)


def both(build, geo=None):
    """Builds the right side and its mirror image."""
    one = Geo()
    build(one)
    target = geo or hull
    target.add(one)
    target.add(one.mirrored())


def iron(share=0.35, open_=0.0, hot=0.06):
    def pick(_bay, _facet):
        r = rng.random()
        if r < open_:
            return None
        if r < open_ + hot:
            return HOT
        return PRIMARY if r < open_ + hot + share else SECONDARY

    return pick


# --- torso ----------------------------------------------------------------------------------

# Along its height, 0 at the waist (y -28): half width, front, back
TORSO = Loft(
    [
        (0, section(30, 14, 24, 8)), (14, section(36, 17, 27, 10)), (38, section(45, 21, 29, 12)), (74, section(51, 23, 30, 13)), (98, section(52, 21, 29, 13)),
        (110, section(45, 16, 25, 12)), (117, section(32, 11, 18, 9)),
    ],
    m=look((0, -28, -1), UP, (0, 0, 1)),
)  # fmt: skip


def torso():
    def pick(bay, facet):
        if facet == 7 and 2 <= bay <= 4:  # the furnace is there
            return None
        if facet == 7 and bay < 2:
            return {"code": (SECONDARY, PRIMARY)[bay], "split": 3}
        if facet in (0, 6) and bay in (2, 3):
            return {"code": SECONDARY, "lengthwise": 2}
        if facet == 3:
            return {"code": PRIMARY if (bay % 2) else SECONDARY, "split": 3}
        if facet in (1, 5) and bay in (2, 4):
            return {"code": PRIMARY, "split": 2, "lengthwise": 2}
        return iron(0.3, 0.05)(bay, facet)

    cast(hull, TORSO, [0.5, 11, 25, 45, 66, 84, 99, 110, 116.5], pick, rng, gap=0.5, height=1.7, bevel=0.5, inset=1.6, corner=3.2, da=9)
    for z in (11, 66, 99):
        ember(hull, TORSO, z, 1.6, 0.35, 0.6)
    # Belts of rivets and light around the body
    for h, w in ((25, 0.9), (84, 1.1)):
        ring = TORSO.points(np.full(33, h), np.linspace(0, 8, 33))
        for p, q in zip(ring, ring[1:]):
            middle, d = (p + q) / 2, q - p
            out = unit(middle * (1, 0, 1) - (0, 0, -4))
            long = float(np.linalg.norm(d))
            if long < 1 or (abs(middle[0]) < 34 and middle[2] > 10):
                continue
            m = matrix(middle + out * 0.9, unit(np.cross(out, d)), out, unit(d))
            box(hull, (4.2, 2.6, long), m, 0.5, SECONDARY)
            slab(hull, (w, 0.5, long * 0.8), m @ move(0, 1.25, 0), HOT)
    # Neck ring and shoulder yoke
    lathe(hull, [(84, 27), (88, 27), (89, 25), (91, 25), (91.5, 20), (95, 18)], look((0, 0, 0), UP, (0, 0, 1)), 24, codes=[SECONDARY, BARE, PRIMARY, HOT, SECONDARY], squash=(1, 0.86),
          wear=[0, 1, 1, 0.5, 0.5, 0], cap=(False, True))  # fmt: skip


def furnace_front():
    """Housing of the furnace, and the torn frame that the chest plates leave behind."""
    m = look((0, 34, 0), (0, 0, 1))
    lathe(hull, [(12, 29), (20, 30), (24, 29), (25, 27), (25, 24.4), (21, 23.4), (12, 22.5), (6, 22)], m, 36,
          codes=[SECONDARY, HOT, BARE, SECONDARY, HOT, MACHINERY, MACHINERY], wear=[0, 0.5, 1, 1, 1, 0, 0, 0], cap=(False, False), tone=0.6)  # fmt: skip
    for k in range(12):
        t = 2 * math.pi * (k + 0.5) / 12
        c, s = math.cos(t), math.sin(t)
        lathe(hull, [(19, 1.7), (25.6, 1.7), (26.2, 1.2)], m @ move(c * 27, s * 27, 0), 8, SECONDARY, wear=[0, 1, 1], cap=(False, True))

    def frame(geo):
        # Ribs of the breast that carry a plate: they end in stumps
        for (x0, y0, z0), (x1, y1, z1), w in (
            ((27, 66, 21), (49, 74, 22), 3.2), ((48, 76, 21), (52, 40, 22), 3.0), ((51, 42, 21), (45, 8, 18), 3.0), ((46, 9, 18), (22, 4, 20), 3.0), ((20, 5, 20), (5, 3, 22), 2.6),
            ((5, 74, 22), (28, 67, 22), 3.0),
        ):  # fmt: skip
            loft, long = limb((x0, y0, z0), (x1, y1, z1), [(0, w, w, w, 0.9), (1, w * 0.85, w * 0.85, w, 0.8)])
            skin(geo, loft, 0, 2, SECONDARY, tone=0.5)
            for k in range(3):
                box(geo, (w * 2.3, 1.2, 1.6), loft.m @ move(0, w, long * (0.2 + 0.3 * k)), 0.3, BARE)
        for x, y, turn in ((50, 56, 0.4), (49, 24, -0.2), (38, 76, 1.3), (34, 4, -1.2), (14, 72, 1.7)):
            # Mounts: a buffer on a stump, with torn iron around it that still glows
            p = vec(x, y, 24)
            lathe(geo, [(-6, 3.0), (3.5, 2.6), (4.0, 3.4), (6.0, 3.4), (6.6, 2.8)], look(p, (0.1, 0, 1)), 10, codes=[SECONDARY, SECONDARY, BARE, SECONDARY], wear=[0, 0.5, 1, 1, 1])
            for k in range(3):
                a = turn + k * 0.7
                q = p + vec(math.cos(a) * 5, math.sin(a) * 5, -1)
                tip = q + vec(math.cos(a) * 1.5, math.sin(a) * 1.5, 8 + 2 * k)
                prism(geo, [(0, -2.4), (6, -1.2), (10 - k, 0.8), (7, 1.6), (4, 2.6), (0, 2.4)], 0.8, look(q, tip - q, (math.sin(a), -math.cos(a), 0)), 0.2, HOT, tone=0.3 + 0.2 * k)
        for k, r in ((0, 2.4),):  # a blast pipe from the hips up into the furnace
            pipe(geo, [(10 + 7 * k, -13, 15), (12 + 8 * k, -10, 22), (13 + 8 * k, 0, 24), (12 + 6 * k, 8 + k, 24.5), (11 + 6 * k, 12 + k * 2, 20)], r, 10, (HOT, BARE)[k], smooth=2, tone=0.4)
            lathe(geo, [(-1, r), (-0.8, r * 1.4), (0.8, r * 1.4), (1, r)], look((12.7 + 8 * k, -4, 23.4), (0.1, 1, 0.2), (0, 0, 1)), 10, SECONDARY, wear=[0, 1, 1, 0], cap=(False, False))
        # Chute that spits out the cores, aimed at `mouth_l/r`
        chute = look((22, -10, 15), (-2, 18, 47))
        lathe(geo, [(-6, 9.6), (4, 9.8), (5, 11.0), (8, 11.0), (9, 9.7), (19, 9.2), (20, 10.6), (24.6, 10.6), (25.4, 9.8), (25.4, 8.6), (17, 8.2), (9, 7.8)], chute, 20,
              codes=[SECONDARY, SECONDARY, HOT, SECONDARY, PRIMARY, SECONDARY, SECONDARY, BARE, HOT, HOT, HOT], wear=[0, 0, 1, 1, 0, 0, 1, 1, 1, 1, 0.5, 0], cap=(False, False), tone=0.45)  # fmt: skip
        lathe(geo, [(10, 8.4), (11.5, 7.9), (12.6, 4.5), (12.8, 0)], chute, 18, codes=[HIDDEN, ENGINE, ENGINE], emit=[0.1, 0.14, 0.34, 0.48], cap=(False, False))
        ram(geo, (33, -14, 14), (30, -3, 34), 1.5)
        cable(geo, [(26, 58, 20), (34, 62, 26), (42, 56, 27), (50, 48, 22)], 1.3, HOT, 7)
        cable(geo, [(27, 20, 20), (34, 14, 26), (40, 16, 26), (47, 22, 20)], 1.1, MACHINERY, 7)
        windows(geo, Plane(matrix(vec(42, 40, 23.2), vec(1, 0, 0), vec(0, 0, 1), vec(0, -1, 0))), [(a, b) for a in np.arange(-22, 23, 4) for b in (-6, 0)], rng, 1.3, 0.5)

    both(frame)
    # Fire box
    fire = model.part("furnace")
    lathe(fire, [(12, 22.2), (21.4, 22.0), (22.0, 14), (22.8, 6), (23.0, 0)], m, 32, codes=[HIDDEN, ENGINE, HEART, HEART], emit=[0.4, 0.55, 1, 1, 1], cap=(False, False))
    for r, z in ((7.5, 28.2), (14.6, 26.0)):
        lathe(fire, [(z - 1, r - 0.9), (z - 1.3, r), (z - 1, r + 0.9), (z + 1, r + 0.8), (z + 1.6, r), (z + 1, r - 0.8), (z - 1, r - 0.9)], m, 28, HOT, wear=[0, 0, 0, 1, 1, 1, 0], cap=(False, False), tone=0.9)
    for k in range(12):
        t = 2 * math.pi * k / 12
        out = vec(math.cos(t), math.sin(t), 0)
        for r0, z0, r1, z1 in ((3 if k % 3 == 0 else 7.5, 29 if k % 3 == 0 else 28.2, 14.6, 26.2), (14.6, 26.2, 22.8, 21.8)):
            a, b = vec(0, 34, z0) + out * r0, vec(0, 34, z1) + out * r1
            slab(fire, (1.3, 2.2, float(np.linalg.norm(b - a))), look((a + b) / 2, b - a, (0, 0, 1)), HOT, tone=0.7)
    lathe(fire, [(26, 3.6), (29.2, 3.4), (30, 2.4), (30, 0)], m, 12, HOT, wear=[0, 1, 1, 0], cap=(False, False), tone=0.9)
    model.pivot("furnace", (0, 34, 34))
    # Doors: two halves of a dome with ribs, light between them
    for s, name in ((1, "shutter_r"), (-1, "shutter_l")):
        geo = model.part(name)

        def dome(a, b, s=s):  # a: angle down from the top, b: 0 at the seam, 1 at the hinge
            t, r = np.radians(a), 23.2 * np.sin(np.clip(b, 0, 1) * math.pi / 2) * 1.0
            x = s * (0.5 + r * np.sin(t))
            y = r * np.cos(t)
            return np.stack([x, 34 + y, 21 + 12.5 * np.sqrt(np.clip(1 - (r / 23.6) ** 2, 0, 1))], -1)

        shape = Sheet(dome, (0, 0, 1), (0.5, 0.01))
        for k in range(5):
            a0, a1 = 3 + k * 35, 3 + (k + 1) * 35 - 1.6
            a1 = min(a1, 177)
            plate(geo, shape, [(a0, 0.10), (a0, 0.97), (a1, 0.97), (a1, 0.10)], [(0, -1.6, 0), (0, 0.8, 0.6), (0.5, 1.3, 1)], (SECONDARY, HOT)[k % 2], da=11.7, db=0.22, tone=0.4 + 0.1 * k)
            seam_light(geo, shape, [(a0 - 0.8, b) for b in np.linspace(0.12, 0.94, 6)], 1.0, 0.8, lift=0.15)
        lathe(geo, [(-13, 1.8), (-12.5, 2.3), (12.5, 2.3), (13, 1.8)], look((s * 24.2, 34, 22), UP, (0, 0, 1)), 10, SECONDARY, wear=[1, 1, 1, 1])
        model.pivot(name, (s * 24.2, 34, 22))


def hips():
    waist = look((0, -28, 0), (0, -1, 0), (0, 0, 1))
    lathe(hull, [(-4, 27), (0, 27), (1, 24), (7, 23), (8, 25)], waist, 28, codes=[SECONDARY, HOT, MACHINERY, SECONDARY], wear=[0, 1, 0, 0, 1], cap=(False, False))
    gear(hull, waist @ move(0, 0, 3.6), 29, 4.4, 30, HOT, tone=0.3)
    hoop(hull, waist, 24, 6.6, 0.8, 1.2, 28, 0.7)
    pelvis, _ = limb((0, -31, -1), (0, -66, -1), [(0, 25, 19, 22, 7), (0.25, 34, 22, 25, 9), (0.72, 31, 21, 24, 9), (1, 15, 14, 15, 6)])

    def pick(bay, facet):
        if facet == 7:
            return {"code": (SECONDARY, PRIMARY, SECONDARY)[bay], "split": (1, 3, 1)[bay]}
        return iron(0.3)(bay, facet)

    cast(hull, pelvis, [0.5, 9, 23, 34.5], pick, rng, gap=0.5, height=1.5, bevel=0.45, inset=1.5, corner=2.5)
    vent(hull, matrix(vec(0, -49, 22), vec(1, 0, 0), vec(0, 0, 1), vec(0, -1, 0)), 12, 17, 7, SECONDARY, HOT, height=1.8)
    # An apron of chains and plates in front, like the guard of a smith
    for k in range(5):
        x = (k - 2) * 8.4
        prism(hull, [(-9, -3.6), (8, -3.6), (13 - abs(k - 2) * 2, 0), (8, 3.6), (-9, 3.6)], 1.8, matrix(vec(x, -72, 21 - abs(k - 2) * 1.2), vec(1, 0, 0), vec(0, 0.12, 1), vec(0, -1, 0.12)), 0.5,
              (PRIMARY, SECONDARY)[k % 2], tone=0.3 + 0.12 * k)  # fmt: skip
        lathe(hull, [(-3.9, 1.2), (3.9, 1.2)], look((x, -61, 22), (1, 0, 0)), 8, BARE)


# --- head -----------------------------------------------------------------------------------


def head():
    geo = model.part("head")
    skull = Loft(
        [
            (-12, [(8, 118), (15, 112), (15, 96), (9, 90)]), (0, [(12, 123), (19, 115), (19, 97), (11, 89)]), (13, [(12, 121), (19, 112), (18.5, 98), (11, 88)]),
            (22, [(9, 116), (16, 109), (17, 98), (10, 86)]), (27, [(7, 112), (12, 108), (13, 97), (8, 87)]),
        ],
    )  # fmt: skip

    def pick(bay, facet):
        if bay >= 2 and facet in (1, 5):
            return None
        return iron(0.4, 0, 0.0)(bay, facet)

    cast(geo, skull, [26.4, 20, 9, -2, -11.5], pick, rng, gap=0.35, height=1.1, bevel=0.35, inset=1.0, corner=1.8)
    lathe(geo, [(84, 13), (92, 12)], look((0, 0, 2), UP, (0, 0, 1)), 18, MACHINERY, cap=(False, False))
    # Brow: a heavy hood over the slit of the eyes
    prism(geo, [(-6, -20), (14, -21.5), (25, -15), (32, -5), (32, 5), (25, 15), (14, 21.5), (-6, 20)], 5.5, move(0, 116, 1) @ rotate("x", 9), 0.9, SECONDARY, taper=3.5, tone=0.6)
    prism(geo, [(-8, -10), (10, -11), (22, -4), (22, 4), (10, 11), (-8, 10)], 5, move(0, 121, 0) @ rotate("x", 10), 0.8, PRIMARY, taper=3, tone=0.4)
    for s in (1, -1):
        # Eye: one slit across the face, low in the middle
        outline = [(-0.2, 0.0), (1.5, 0.0), (3.6, s * 11.6), (3.0, s * 13.6), (1.2, s * 12.0)]
        face = Sheet(lambda a, b: np.stack([b, 106.6 + a, 28.2 - 0.30 * np.abs(b)], -1), (0, 0, 1))
        plate(geo, face, outline, [(0, -3, 0), (0, -0.4, 0)], RUBBER, fill_code=LAMP, emit=1.0, db=4)
        for low, high, code in ((3.4, 7.4, SECONDARY), (-4.4, -0.7, HOT)):  # lids
            lid = [(low, 0), (high, 0), (high + 2.2, s * 15), (low + (2.6 if low > 0 else 1.6), s * 15.4)]
            plate(geo, face, lid, [(0, -3, 0), (0, 1.8, 0.7), (0.5, 2.5, 1)], code, db=5, tone=0.5)
        # Jaw: grilles with fire behind them
        for k in range(5):
            y = 99 - k * 2.6
            face = Plane(matrix(vec(s * (17.2 - 0.5 * k), y, 17), vec(0, 1, 0), vec(s, 0, 0.18), vec(-s * 0.18, 0, 1)))
            plate(geo, face, [(-9, -0.8), (8, -0.8), (7, 0.5), (-9, 0.5)], [(0, -1.5, 0), (0, 1.5, 0.8), (0.25, 1.7, 1)], HOT, tone=0.5)
            plate(geo, face, [(-8.6, 0.6), (7, 0.6), (7, 1.7), (-8.6, 1.7)], [(0, -1.5, 0), (0, 0.1, 0)], RUBBER, fill_code=STRIP, emit=0.8)
        # Tusks: rams that carry the jaw plate, and a horn of pipes
        ram(geo, (s * 17, 103, 6), (s * 13, 87, 24), 1.5)
        for k in range(3):
            foot = vec(s * (12 + k * 3.4), 118 - k * 3.5, -4 - k * 2)
            tip = foot + (s * (6 + 3 * k), 22 - 5 * k, -13)
            loft, long = limb(foot, tip, [(0, 2.6, 2.6, 2.6, 1), (0.6, 2.0, 2.0, 2.0, 0.8), (1, 1.2, 1.2, 1.2, 0.5)])
            skin(geo, loft, 0, 3, SECONDARY, tone=0.5)
            lathe(geo, [(long - 1, 1.9), (long + 1.5, 1.8), (long + 1.6, 1.3), (long, 1.2), (long, 0)], look(foot, tip - foot), 8, codes=[HOT, HOT, HOT, ENGINE], emit=[0, 0, 0, 0.3, 0.6],
                  wear=[0, 1, 1, 0, 0], cap=(False, False))  # fmt: skip
        # Flak guns at the temples
        gun = look((s * 21.5, 111, 14), (-s * 0.02, 0.0, 1))
        box(geo, (6, 8, 13), move(s * 20.5, 110.5, 7), 1.0, SECONDARY)
        lathe(geo, [(-3, 2.6), (4, 2.4), (4.4, 1.7), (12, 1.45), (12.4, 2.0), (14.6, 2.0), (14.8, 1.2), (12, 1.0)], gun, 12,
              codes=[SECONDARY, BARE, SECONDARY, BARE, HOT, HOT, RUBBER], wear=[0, 1, 1, 0.3, 1, 1, 1, 0], cap=(False, True))  # fmt: skip
        drum(geo, look((s * 19, 104, 0), (s, 0, 0)), 6.5, 2.6, 16, SECONDARY, BARE, HOT, 6, light=STRIP)
    # Mouth: a grate over fire, under a heavy lip, with a jaw like the scoop of a digger
    face = Sheet(lambda a, b: np.stack([b, 95 + a, 29.5 - 0.034 * b * b], -1), (0, 0, 1))
    plate(geo, face, [(-6.5, -7.5), (4.5, -9), (4.5, 9), (-6.5, 7.5)], [(0, -4, 0), (0, 0, 0)], RUBBER, fill_code=ENGINE, emit=0.55, db=3)
    for k in range(7):
        x = (k - 3) * 2.75
        plate(geo, face, [(-7.4, x * 0.86 - 0.62), (5, x - 0.62), (5, x + 0.62), (-7.4, x * 0.86 + 0.62)], [(0, -1, 0), (0, 1.7, 0.7), (0.3, 2.2, 1)], HOT, tone=0.3 + 0.1 * (k % 3))
    plate(geo, face, [(4.2, -11), (6.6, -11.5), (6.6, 11.5), (4.2, 11)], [(0, -2, 0), (0, 2.6, 0.7), (0.4, 3.2, 1)], SECONDARY, db=4, tone=0.6)
    prism(geo, [(-6, -11), (6, -12), (11, -7), (13, -2.5), (13, 2.5), (11, 7), (6, 12), (-6, 11)], 5.5, move(0, 86.4, 18.5) @ rotate("x", -8), 0.9, SECONDARY, taper=-1.6, tone=0.5)
    for k in range(5):  # teeth of the scoop
        x = (k - 2) * 4.0
        loft, _ = limb((x, 88, 30.5 - abs(k - 2) * 1.6), (x * 0.96, 93.5, 32.8 - abs(k - 2) * 1.6), [(0, 1.4, 1.2, 1.2, 0.4), (1, 0.5, 0.4, 0.4, 0.1)])
        skin(geo, loft, 0, 2, BARE, tone=0.4)
    model.pivot("head", (0, 90, 2))
    model.point("muzzle_head", (0, 108, 33), (0, 0, 1), 3)


# --- armour plates --------------------------------------------------------------------------


def breast(s):
    def at(y, x):
        return np.stack([x, y, 47 - 0.0046 * x * x - 5.0 * ((y - 40) / 32) ** 2], -1)

    return Sheet(at, (0, 0, 1))


def chest_plate(name, s):
    geo = model.part(name)
    shape = breast(s)

    def way(points):
        return [(y, s * x) for y, x in points]

    outline = way([(7, 12), (8, 36), (22, 52), (58, 54), (72, 45), (73, 16), (66, 3.4), (15, 3.4)])
    crust(geo, shape, outline, 15, rng, thick=2.2, bed=-5.5, gap=0.42, bevel=0.6, emit=0.55, step=12, rough=0.35, rim=0.8, codes=(HORN, HORN, SHELL, PRIMARY))
    # A forged border holds the pieces: bars along the edges, with bolts as big as a man
    ring = [np.array(p) for p in outline]
    for i, p in enumerate(ring):
        q = ring[(i + 1) % len(ring)]
        middle, d = (p + q) / 2, q - p
        inward = np.array([40, s * 27]) - middle
        n = np.array([-d[1], d[0]]) / np.linalg.norm(d)
        n = n if np.dot(n, inward) > 0 else -n
        e = 2.7
        plate(geo, shape, [tuple(p), tuple(q), tuple(q + n * e + (p - q) / np.linalg.norm(d) * 1.4), tuple(p + n * e + (q - p) / np.linalg.norm(d) * 1.4)],
              [(0, -4, 0), (0, 2.6, 0.6), (0.6, 3.3, 1)], SECONDARY, da=12, db=12, tone=float(rng.uniform(0.3, 0.7)))  # fmt: skip
        for k in range(max(1, int(np.linalg.norm(d) / 11))):
            at = p + (q - p) * (k + 0.5) / max(1, int(np.linalg.norm(d) / 11)) + n * 1.4
            m = shape.frame(at[0], at[1], 3.2)
            lathe(geo, [(0, 0.95), (0.7, 0.9), (0.95, 0.5)], m @ rotate("x", -90), 6, BARE, wear=[0, 1, 1], cap=(False, True))
    # One brace across, with a ridge that catches the light
    for a, b in ((way([(20, 8), (62, 44)])),):
        p, q = (shape.points(np.array([c[0]]), np.array([c[1]]))[0] + (0, 0, 2.6) for c in (a, b))
        loft, long = limb(p, q, [(0, 2.8, 1.8, 3, 1.0), (0.5, 3.4, 3.4, 3, 1.2), (1, 2.8, 1.8, 3, 1.0)])
        skin(geo, loft, 0, 3, SECONDARY, tone=0.65)
    model.point(f"smoke_{name}", (s * 28, 44, 48), (0, 0.5, 1), 6)


def shoulder_plate(name, s):
    geo = model.part(name)

    def at(z, b):
        t = np.radians(b)
        k = 1 - 0.20 * (np.abs(z - 4) / 30) ** 2.2
        return np.stack([s * (72 + 25 * np.cos(t) * k), 62 + 31 * np.sin(t) * k, z], -1)

    shape = Sheet(at, lambda p: p - np.stack([np.full(len(p), s * 72.0), np.full(len(p), 60.0), p[:, 2]], -1), (0.05, 0.1))
    for z0, z1, b0, b1, seeds in ((-24, 3.0, 8, 148, 9), (5.0, 33, 4, 150, 9)):
        crust(geo, shape, [(z0, b0 + 8), (z0, b1 - 10), (z0 + 5, b1), (z1 - 5, b1), (z1, b1 - 10), (z1, b0 + 8), (z1 - 5, b0), (z0 + 5, b0)], seeds, rng, thick=2.2, bed=-4.5, gap=0.42,
              bevel=0.6, emit=0.55, step=14, rough=0.35, rim=0.8, codes=(HORN, HORN, SHELL, PRIMARY))  # fmt: skip
    # Spine of the plate and spikes on it
    ridge = [at(np.array([z]), np.array([86.0]))[0] for z in (-26, -12, 4, 20, 35)]
    for p, q in zip(ridge, ridge[1:]):
        loft, _ = limb(p, q, [(0, 3.4, 3.4, 2, 1.2), (1, 3.4, 3.4, 2, 1.2)], up=(0, 1, 0))
        skin(geo, loft, 0, 2, SECONDARY, tone=0.55)
    for z, h in ((-19, 9), (-4, 13), (12, 15), (27, 10)):
        p = at(np.array([float(z)]), np.array([80.0]))[0]
        loft, _ = limb(p, p + (s * h * 0.35, h, -2), [(0, 2.8, 4.4, 4.4, 1.2), (0.55, 1.8, 2.8, 2.8, 0.8), (1, 0.3, 0.4, 0.4, 0.1)])
        skin(geo, loft, 0, 3, HOT, tone=0.3)
    for z0, z1 in ((-26, -23), (33, 36)):
        plate(geo, shape, [(z0, 6), (z1, 6), (z1, 146), (z0, 146)], [(0, -4, 0), (0, 2.2, 0.6), (0.5, 2.8, 1)], SECONDARY, db=14, tone=0.5)
    # Walls that close the arch in front and behind, stepped like the inside of a vault
    for z, d in ((-25.5, -1), (35.0, 1)):
        for b0 in np.arange(12, 140, 26.0):
            t = np.linspace(b0, b0 + 24.5, 4)
            outer = [at(np.array([float(z)]), np.array([q]))[0] for q in t]
            hub = vec(s * 72, 60, z)
            inner = [hub + (p - hub) * 0.70 for p in outer]
            face = Plane(matrix(vec(0, 0, z), vec(d, 0, 0), vec(0, 0, d), vec(0, 1, 0)))
            ring = [(p[1], p[0] * d) for p in [*outer, *inner[::-1]]]
            plate(geo, face, ring, [(0.3, -3.5, 0), (0.3, 0.4, 0.6), (0.8, 0.9, 1)], (SECONDARY, HOT)[int(b0) % 4 == 0], tone=float(rng.uniform(0.3, 0.7)))
    model.point(f"smoke_{name}", (s * 76, 92, 4), (0, 1, 0), 6)


# --- arms -----------------------------------------------------------------------------------


def arm(geo, s, wrist):
    """Shoulder drum, upper arm, elbow and forearm, rams and cables."""
    shoulder, elbow, wrist = vec(s * 72, 57, 4), vec(s * 101, 20, 22), vec(*wrist)
    drum(geo, look(shoulder, (s, 0, 0)), 19, 17, 18, SECONDARY, BARE, HOT, 8, light=STRIP)
    gear(geo, look(shoulder + (s * 10, 0, 0), (s, 0, 0)), 21, 5, 26, HOT, tone=0.35)
    upper, long = limb(shoulder + (s * 6, -10, 3), elbow, [(0, 10, 11, 11, 4), (0.45, 12.5, 13, 13, 4.5), (1, 9, 10, 10, 3.5)])
    cast(geo, upper, [1, long * 0.36, long * 0.70, long - 1], iron(0.4), rng, gap=0.45, height=1.4, bevel=0.4, inset=1.2, corner=2.2)
    ember(geo, upper, long * 0.36, 1.3, 0.3, 0.6)
    drum(geo, look(elbow, (s, 0, 0.2)), 13, 13, 16, SECONDARY, BARE, HOT, 8, light=STRIP)
    lower, long = limb(elbow, wrist, [(0, 9, 9, 10, 3.5), (0.35, 13.5, 14, 13, 5), (0.8, 12, 12.5, 11.5, 4.5), (1, 9, 9, 9, 3.5)])
    cast(geo, lower, [2, long * 0.34, long * 0.62, long - 1], iron(0.4), rng, gap=0.45, height=1.6, bevel=0.45, inset=1.3, corner=2.4)
    for k in (0.34, 0.62):
        ember(geo, lower, long * k, 1.3, 0.3, 0.6)
    hoop(geo, lower.m, 11.4, long - 1.5, 0.9, 1.3, 20, 0.8)
    ram(geo, shoulder + (s * 4, -20, 14), elbow + (-s * 4, -6, 16), 2.6)
    ram(geo, shoulder + (s * 14, 0, -14), elbow + (s * 6, 6, -12), 2.4)
    ram(geo, elbow + (-s * 12, -10, 2), wrist + (-s * 9, -6, -8), 2.2)
    for k in range(3):
        cable(geo, [shoulder + (s * (2 + 3 * k), 14, -12), elbow + (s * (12 + k * 2), 22, -14), elbow + (s * (14 - k), 4, -8), elbow * 0.4 + wrist * 0.6 + (s * (9 + k), 11, 0)], 1.0, (RUBBER, MACHINERY, HOT)[k], 6)
    windows(geo, lower, [(z, f) for z in np.arange(6, long - 4, 4) for f in (1.5 if s > 0 else 5.5,)], rng, 1.1, 0.6, 2.4)


def hammer():
    geo = model.part("arm_r")
    wrist = vec(110, -6, 54)
    arm(geo, 1, wrist)
    model.pivot("arm_r", (72, 57, 4))
    geo = model.part("hammer")
    middle, d = vec(112, -18, 74), unit(vec(0.02, -0.30, 0.95))
    m = look(middle, d)
    # Yoke, then a core with windings between heavy flanges, then the face
    lathe(geo, [(-25, 7), (-23.5, 10), (-17, 10.5), (-16, 14), (-15, 21), (-11, 22), (-10, 21), (-10, 15.5), (12, 15.5), (12, 21.5), (13, 23), (17, 23.5), (22, 21), (25.5, 17.5), (26, 15), (25, 13.5),
                (25.2, 0)], m, 32,
          codes=[SECONDARY, BARE, SECONDARY, SECONDARY, HOT, SECONDARY, SECONDARY, MACHINERY, SECONDARY, BARE, SECONDARY, HOT, HOT, BARE, HOT, HOT],
          wear=[0, 0.6, 1, 0, 1, 1, 1, 0, 0, 1, 1, 0.6, 1, 1, 1, 0.5, 0], cap=(True, False), tone=0.55)  # fmt: skip
    for i in range(5):  # windings of copper with light between them
        z = -7.4 + i * 4.2
        lathe(geo, [(z - 1.5, 15.2), (z - 1.4, 19.6), (z - 0.8, 20.6), (z + 0.8, 20.6), (z + 1.4, 19.6), (z + 1.5, 15.2)], m, 28, ACCENT if i % 2 else HOT, wear=[0, 0.5, 1, 1, 0.5, 0], cap=(False, False),
              tone=0.35 + 0.1 * i)  # fmt: skip
    for i in range(6):
        z = -9.5 + i * 4.2
        lathe(geo, [(z - 0.5, 16.6), (z, 17.0), (z + 0.5, 16.6)], m, 28, STRIP, emit=[0.2, 0.8, 0.2], cap=(False, False))
    for k in range(8):  # poles that span the coil
        t = 2 * math.pi * (k + 0.5) / 8
        out = vec(math.cos(t), math.sin(t), 0)
        box(geo, (5.2, 3.6, 27), m @ matrix(out * 21.4 + (0, 0, 1.0), np.cross(out, (0, 0, 1)), out, vec(0, 0, 1)), 0.7, SECONDARY if k % 2 else PRIMARY)
        box(geo, (2.4, 1.6, 9), m @ matrix(out * 23.4 + (0, 0, 1.0), np.cross(out, (0, 0, 1)), out, vec(0, 0, 1)), 0.4, HOT)
        prism(geo, [(0, -3.4), (5.5, -2.2), (5.5, 2.2), (0, 3.4)], 3.2, m @ matrix(out * 17.5 + (0, 0, 21.5), np.cross(out, (0, 0, 1)), unit(out + (0, 0, 0.5)), unit(vec(0, 0, 1) - out * 0.5)), 0.5, SECONDARY)
    face = Plane(m @ matrix(vec(0, 0, 25.4), vec(1, 0, 0), vec(0, 0, 1), vec(0, -1, 0)))
    ring = [(12.6 * math.sin(t), 12.6 * math.cos(t)) for t in np.arange(12) * 2 * math.pi / 12]
    crust(geo, face, ring, 7, rng, thick=1.2, bed=-1.0, gap=0.4, bevel=0.4, emit=0.8, rough=0.4, codes=(SHELL,))
    for x in (-1, 1):
        ram(geo, wrist + (x * 9, 2, -4), middle + d * -10 + (x * 14, 5, 0), 2.0)
    model.pivot("hammer", (72, 57, 4))
    model.point("muzzle_hammer", middle + d * 27, d, 13)
    model.point("smoke_hammer", middle + (0, 20, 0), UP, 6)


def ladle():
    geo = model.part("arm_l")
    wrist = vec(-110, 8, 50)
    arm(geo, -1, wrist)
    model.pivot("arm_l", (-72, 57, 4))
    axis = vec(-112, -4, 72)
    # Fork around the bucket
    for x in (-1, 1):
        a, b = wrist + (x * 6, 0, 3), axis + (x * 25.5, 0, 0)
        loft, long = limb(a, vec(b[0], a[1] * 0.6 + b[1] * 0.4, a[2] * 0.72 + b[2] * 0.28), [(0, 5, 5.5, 5.5, 2), (1, 4, 5, 5, 1.6)], up=UP)
        skin(geo, loft, 0, 2, SECONDARY)
        loft, long = limb(vec(b[0], a[1] * 0.6 + b[1] * 0.4, a[2] * 0.72 + b[2] * 0.28 - 3), b + (0, 0, 2), [(0, 3.6, 5.6, 5.6, 1.5), (1, 3.2, 4.2, 4.2, 1.2)], up=UP)
        skin(geo, loft, 0, 2, PRIMARY)
        drum(geo, look(b, (x, 0, 0)), 6.4, 3.4, 16, SECONDARY, BARE, HOT, 6)
    box(geo, (22, 12, 9), move(*(wrist + (0, 0, 1))), 1.6, SECONDARY)
    geo = model.part("ladle")
    m = look((-112, 0, 72), UP, (0, 0, 1))  # local z is up, 0 at the melt
    lathe(geo, [(-37, 0), (-37, 12), (-35, 15), (-24, 18.4), (-23.6, 19.6), (-20.4, 19.9), (-20, 18.9), (-8, 20.2), (-7.6, 21.4), (-2, 21.8), (-1.6, 20.8), (4, 21.4), (4.4, 23), (7.2, 23), (7.6, 21.6), (6, 19.4), (-1, 18.6)],
          m, 32, codes=[SECONDARY, SECONDARY, PRIMARY, BARE, SECONDARY, BARE, PRIMARY, BARE, SECONDARY, BARE, SECONDARY, SECONDARY, BARE, HOT, HOT, HOT],
          wear=[0, 0.8, 0.8, 0, 1, 1, 0, 0, 1, 1, 0, 0, 1, 1, 1, 1, 0], cap=(False, False), tone=0.5)  # fmt: skip
    molten(geo, m, 19, rng, 28, 1.0, 9, 0.8)
    for x in (-1, 1):
        lathe(geo, [(18, 5.2), (23, 5.0), (23.6, 3.8), (28, 3.6)], look(axis, (x, 0, 0)), 14, codes=[SECONDARY, BARE, HOT], wear=[0, 1, 1, 0])
        for z in (-9, 9):
            box(geo, (3, 32, 3.4), m @ move(x * 18.6, z * 0.9, -14) @ rotate("x", 90), 0.6, SECONDARY)
    # Lip: a spout in front, with metal that runs down from it
    lip = look((-112, 6.4, 91), (0, 0.16, 1), UP)
    prism(geo, [(-5, -7), (5, -5.4), (10, -3.2), (10, 3.2), (5, 5.4), (-5, 7)], 3.0, lip, 0.6, HOT, taper=0.6)
    for x0, long, w in ((0.0, 25, 3.2), (-5.5, 11, 1.3), (4.4, 17, 1.9), (11.5, 7, 1.2), (-12.5, 9, 1.5), (7.6, 9, 1.0)):
        def wall(a, b, x0=x0):
            r = 21.9 + a * 0.02 - np.clip(-a - 20, 0, 20) * 0.28
            t = np.arcsin(np.clip((x0 + b) / r, -1, 1))
            return np.stack([-112 + np.sin(t) * r, a, 72 + np.cos(t) * r], -1)

        run = Sheet(wall, (0, 0, 1))
        seam_light(geo, run, [(6 - long * k, 0.35 * math.sin(k * 4 + x0)) for k in np.linspace(0, 1, 7)], w, 0.8, lift=1.0, code=ENGINE)
    for k in range(9):  # crust that has grown over the rim
        t = 2 * math.pi * k / 9 + rng.uniform(-0.2, 0.2)
        at = m @ np.array([math.cos(t) * 21.6, math.sin(t) * 21.6, 7.2, 1])
        lathe(geo, [(-2.4, 1.6), (0.4, 1.9), (1.2, 0.9)], look(at[:3], UP, (math.cos(t), 0, math.sin(t))), 6, SHELL, cap=(False, True), squash=(1, 1.7), tone=float(rng.uniform(0.3, 0.7)))
    model.pivot("ladle", axis)
    model.point("muzzle_ladle", (-112, 6, 100), (0, 0, 1), 8)
    model.point("light_ladle", (-112, 22, 72), UP, 120)
    model.point("smoke_ladle", (-112, 12, 72), UP, 12)


# --- legs -----------------------------------------------------------------------------------


def leg(name, s):
    geo = model.part(name)
    hip, knee, ankle = vec(s * 32, -56, 0), vec(s * 45, -104, 9), vec(s * 53, -152, 3)
    drum(geo, look(hip + (s * 3, 0, 0), (s, 0, 0)), 17, 14, 18, SECONDARY, BARE, HOT, 8, light=STRIP)
    thigh, long = limb(hip + (s * 1, -6, 0), knee, [(0, 13, 14, 14, 5), (0.4, 16, 17, 17, 6), (0.85, 12.5, 13, 13, 5), (1, 11, 11, 11, 4)])
    cast(geo, thigh, [1, long * 0.32, long * 0.64, long - 2], iron(0.4), rng, gap=0.5, height=1.8, bevel=0.5, inset=1.5, corner=3)
    ember(geo, thigh, long * 0.32, 1.4, 0.35, 0.6)
    ember(geo, thigh, long * 0.64, 1.4, 0.35, 0.6)
    drum(geo, look(knee, (s, 0, 0)), 15.5, 14.5, 16, SECONDARY, BARE, HOT, 8, light=STRIP)
    # Knee cap
    prism(geo, [(-17, -7), (-6, -12), (10, -10), (19, -4), (19, 4), (10, 10), (-6, 12), (-17, 7)], 5, matrix(knee + (0, 1, 17), vec(1, 0, 0), vec(0, 0.1, 1), vec(0, 1, -0.1)), 1.0, PRIMARY, taper=2.6, tone=0.55)
    prism(geo, [(-9, -4), (2, -6), (12, -2), (12, 2), (2, 6), (-9, 4)], 4, matrix(knee + (0, 1, 20.6), vec(1, 0, 0), vec(0, 0.1, 1), vec(0, 1, -0.1)), 0.8, HOT, taper=1.6, tone=0.35)
    shin, long = limb(knee, ankle, [(0, 11, 11, 11, 4), (0.3, 17, 18, 19, 6), (0.62, 18.5, 18, 21, 7), (0.92, 15, 15, 15, 5), (1, 14, 14, 14, 5)])

    def pick(bay, facet):
        if facet == 3 and bay in (1, 2):
            return None  # rams in the calf
        if facet == 7 and bay == 2:
            return {"code": SECONDARY, "split": 2}
        return iron(0.35)(bay, facet)

    cast(geo, shin, [3, long * 0.26, long * 0.52, long * 0.78, long - 0.5], pick, rng, gap=0.5, height=2.0, bevel=0.5, inset=1.7, corner=3.4)
    for k in (0.26, 0.78):
        ember(geo, shin, long * k, 1.4, 0.35, 0.6)
    for x in (-6, 6):
        ram(geo, knee + (x, -4, -15), ankle + (x, 6, -19), 2.8, 0.55)
    for x in (-9, 9):
        ram(geo, hip + (s * 4 + x, -20, -16), knee + (x, 2, -15), 2.4, 0.5)
    vent(geo, matrix(knee * 0.42 + ankle * 0.58 + (s * 17.6, 0, 0), vec(0, 0, -s), vec(s, 0.02, 0), vec(0, -1, 0)), 16, 13, 7, SECONDARY, HOT, height=2.6)
    hoop(geo, look(ankle + (0, 9, 0), (0, -1, 0), (0, 0, 1)), 16.5, 0, 0.9, 1.4, 22, 0.8)
    # Foot: a magnet between claws
    base = look(ankle, (0, -1, 0), (0, 0, 1))
    lathe(geo, [(-2, 13), (4, 15), (6, 19), (10, 20), (11, 18), (11, 14.5), (15, 14), (19, 13.4), (20, 11), (20.4, 0)], base, 26,
          codes=[SECONDARY, SECONDARY, SECONDARY, HOT, SECONDARY, MACHINERY, ACCENT, BARE, SECONDARY], wear=[0, 0.4, 1, 1, 1, 0, 0.4, 1, 1, 0], cap=(False, False), tone=0.5)  # fmt: skip
    for z in (13.2, 17.2):
        lathe(geo, [(z - 0.7, 14.5), (z, 14.9), (z + 0.7, 14.3)], base, 26, STRIP, emit=[0.2, 0.9, 0.2], cap=(False, False))
    for k, t in enumerate((90, 90 + 52, 90 - 52, 270 - 34, 270 + 34)):
        c, d = math.cos(math.radians(t)), math.sin(math.radians(t))
        out = vec(c, 0, d)
        far = (1.12, 1.0, 1.0, 0.86, 0.86)[k]
        foot = ankle + (0, -6, 0)
        claw(geo, [foot + out * 15, foot + out * 27 * far + (0, 3.5, 0), foot + out * 37 * far + (0, -6, 0), foot + out * 41 * far + (0, -18.5, 0)], [(5.4, 5.2), (5.0, 4.8), (3.6, 3.6), (0.7, 0.7)], up=UP)
        ram(geo, ankle + out * 13 + (0, 8, 0), foot + out * 26 * far + (0, 6, 0), 1.6)
        prism(geo, [(-7, -4.6), (5, -4.2), (8, 0), (5, 4.2), (-7, 4.6)], 2.6, matrix(foot + out * 23 * far + (0, 7.6, 0), np.cross(UP, out), unit(vec(-c * 0.1, 1, -d * 0.1)), out), 0.6, (PRIMARY, SECONDARY)[k % 2], taper=1.2)
    model.pivot(name, hip)


# --- back: chimneys, downcomers, the elevator for ore -----------------------------------------


def back():
    def right(geo):
        foot, top = (28, 74, -26), (28, 172, -31)
        m, long = chimney(geo, foot, top, 9.4, rng, bands=6, sides=20)
        hoop(geo, m, 9.2, long * 0.46, 0.9, 1.3, 20, 0.8)
        hoop(geo, m, 8.8, long * 0.80, 0.9, 1.3, 20, 0.8)
        box(geo, (27, 14, 25), move(28, 77, -27), 2.2, SECONDARY)
        # Downcomer: from the top of the furnace over the shoulder into the scrubber
        pipe(geo, [(9, 96, -12), (11, 116, -14), (18, 128, -16), (36, 126, -20), (47, 110, -27), (49, 92, -31), (48, 72, -33)], 4.4, 12, HOT, smooth=2, tone=0.35)
        for p, d in (((10.4, 110, -13.6), (0.15, 1, -0.1)), ((26, 126.4, -18), (1, -0.05, -0.2)), ((48.4, 97, -30), (0.1, -1, -0.2))):
            lathe(geo, [(-1.6, 4.4), (-1.4, 5.6), (1.4, 5.6), (1.6, 4.4)], look(p, d, (0.2, 0.1, 1)), 14, SECONDARY, wear=[0, 1, 1, 0], cap=(False, False))
        # Scrubber: a tall tank at the corner of the back
        tank = look((48, 26, -33), UP, (0, 0, 1))
        lathe(geo, [(-6, 4), (0, 9.4), (2, 10), (16, 10), (16.4, 10.8), (19, 10.8), (19.4, 10), (38, 10), (40, 9.2), (46, 4)], tank, 20,
              codes=[SECONDARY, SECONDARY, PRIMARY, BARE, SECONDARY, BARE, PRIMARY, SECONDARY, SECONDARY], wear=[0, 0.5, 0.4, 0, 1, 1, 0, 0.4, 0.6, 0], tone=0.45)  # fmt: skip
        hoop(geo, tank, 9.8, 28, 0.8, 1.2, 20, 0.7)
        pipe(geo, [(48, 21, -33), (47, 8, -34), (38, -2, -30), (30, -8, -24)], 3.0, 10, HOT, smooth=2, tone=0.5)
        # Slag taps at the flank: chutes with metal that runs out of the body
        for y, k in ((-6, 1.0), (14, 0.8)):
            m = matrix(vec(42 + 5 * (y > 0), y, 4), vec(0, 0, -1), vec(0.35, 1, 0), vec(1, -0.35, 0))
            m[:3, :3] = np.stack([unit(m[:3, i]) for i in range(3)], 1)
            prism(geo, [(-6, -4 * k), (8, -3.4 * k), (8, 3.4 * k), (-6, 4 * k)], 2.2, m, 0.5, SECONDARY)
            for x in (-1, 1):
                slab(geo, (0.9, 2.4, 14), m @ move(x * 3.4 * k, 1.8, 1), HOT)
            face = Plane(m @ move(0, 1.3, 0))
            seam_light(geo, face, [(a, 0.3 * math.sin(a)) for a in np.linspace(-6, 8.5, 6)], 3.6 * k, 1.0, lift=0.1, code=ENGINE)
        gantry(geo, (52, 60, -14), (52, 60, -36), 3.4, lamps=3)
        windows(geo, TORSO, [(z, f) for z in np.arange(30, 82, 5.5) for f in (1.25, 1.42, 1.72)], rng, 1.5, 0.55, 2.2)
        windows(geo, TORSO, [(z, f) for z in np.arange(8, 100, 6) for f in (2.62, 3.06)], rng, 1.3, 0.45, 2.2)

    both(right)
    truss(hull, (-22, 146, -30), (22, 146, -30), 4.0, 6, 0.5, 0.3)
    truss(hull, (-20, 112, -28), (20, 112, -28), 4.6, 6, 0.5, 0.3)
    # Elevator: buckets of ore on their way from the hip to the throat of the furnace
    foot, top = vec(30, -58, -36), vec(-7, 104, -40)
    way = unit(top - foot)
    long = float(np.linalg.norm(top - foot))
    m = look(foot, way, (0, 0, -1))
    for x in (-6.5, 6.5):
        slab(hull, (1.8, 4.6, long), m @ move(x, 0, long / 2), SECONDARY)
        slab(hull, (0.7, 0.9, long), m @ move(x, 3.0, long / 2), BARE)
    for k in range(18):
        z = long * (k + 0.5) / 18
        slab(hull, (13, 0.8, 1.0), m @ move(0, -2.0, z), BARE)
        lathe(hull, [(-6.2, 1.1), (6.2, 1.1)], m @ move(0, 0.4, z) @ rotate("y", 90), 7, HOT)
    slab(hull, (10.4, 0.5, long), m @ move(0, 1.7, long / 2), RUBBER)
    for k in range(12):
        z = long * (k + 0.35) / 12
        at = m @ move(0, 2.2, z)
        prism(hull, [(-3.4, -4.6), (3.0, -4.6), (4.2, 4.6), (-3.4, 4.6)], 4.2, at @ rotate("y", 0) @ move(0, 1.6, 0), 0.5, (PRIMARY, SECONDARY)[k % 2], taper=-0.9)
        if k % 3 != 1:
            lathe(hull, [(0, 3.6), (1.6, 3.0), (2.4, 1.2)], at @ move(0, 3.4, 0) @ rotate("x", -90), 6, SHELL if k % 2 else STRIP, emit=[0.5, 0.7, 0.9], cap=(False, True))
    for z in (0.0, long):
        lathe(hull, [(-8.4, 5.4), (-8, 6), (8, 6), (8.4, 5.4)], m @ move(0, 0, z) @ rotate("y", 90), 18, SECONDARY, wear=[1, 1, 1, 1])
    for z, y in ((0.30, 14), (0.55, 10), (0.82, 14)):
        p = foot + way * long * z
        for x in (-5, 5):
            pipe(hull, [p + (x, 0, 2), p + (x * 0.8, 4, y)], 1.0, 6, SECONDARY)
    # Hopper on top, half full of glowing ore
    hop = look((-6, 98, -28), UP, (0, 0, 1))
    lathe(hull, [(-9, 7), (0, 8), (9, 13.6), (12, 13.8), (12.2, 12.6), (8, 11.6)], hop, 14, codes=[SECONDARY, PRIMARY, BARE, SECONDARY, HOT], wear=[0, 0.5, 1, 1, 1, 0], cap=(True, False))
    molten(hull, hop @ move(0, 0, 9), 11.8, rng, 14, 0.75, 6, 1.0)


torso()
furnace_front()
hips()
back()
head()
chest_plate("plate_1", -1)
chest_plate("plate_2", 1)
shoulder_plate("plate_3", -1)
shoulder_plate("plate_4", 1)
hammer()
ladle()
leg("leg_r", 1)
leg("leg_l", -1)
for side, name in ((1, "r"), (-1, "l")):
    model.point(f"smoke_chimney_{name}", (side * 28, 172, -31), UP, 9)
    model.point(f"mouth_{name}", (side * 20, 8, 62), (0, 0, 1), 8)
model.point("light_furnace", (0, 34, 46), (0, 0, 1), 220)
model.point("smoke_furnace", (0, 44, 34), (0, 0.4, 1), 12)
model.point("smoke_hull_1", (40, 86, -10), UP, 8)
model.point("smoke_hull_2", (-42, 70, -30), (0, 0.6, -1), 8)
for name, geo in model.parts.items():
    print(f"    {name:<18}{geo.triangles():>7}")
model.finish(ao_distance=26, ao_samples=48, spill=0.8)
